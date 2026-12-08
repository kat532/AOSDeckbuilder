// ===== AOS cloud: sign-in and project storage (owner request, 7 Dec 2026) =====
// Source of truth for the block between the aos-cloud-ui markers in index.html (inlined by scripts/build-cloud.js).
// Runs inside the app's main closure, so it uses the app's own state, toast(), loadDesign() and project functions.
//
// Off unless AOS_CLOUD_CONFIG has a project URL and its public (publishable) key: then Deck Studio works exactly as
// before (projects in this browser). On: staff sign in with their AOS login; projects are saved to the AOS Supabase
// project, where row-level security decides who sees and changes what. No secret is ever in this file.
// The AOS Deck Studio Supabase project (aos-deck-studio). The key is the public "publishable" key, made to be in browser
// code: it identifies the project and grants nothing by itself. Who may do what is decided by each person's sign-in.
const AOS_CLOUD_CONFIG = { url: 'https://doavvefoasyqktvcxkfx.supabase.co', key: 'sb_publishable_KBY4Plugt8IlnAiz-yo0Zw_b1c4wIFM' };
const cloudCfg = (() => {
  // Automated test browsers never touch the real AOS cloud; cloud tests supply their own stand-in (__AOS_CLOUD_TEST).
  const t = window.__AOS_CLOUD_TEST;
  if (!(t && typeof t === 'object') && navigator.webdriver) return null;
  const c = t && typeof t === 'object' ? t : AOS_CLOUD_CONFIG;
  return c && c.url && c.key && window.supabase && typeof window.supabase.createClient === 'function' ? c : null;
})();
const cloud = {
  on: Boolean(cloudCfg), client: null, me: null, user: null, mode: null, scope: 'mine', view: 'list', historyFor: null,
  versions: null, gate: null, ready: null, resolveReady: null, outboxTimer: null, localCount: 0, team: null, busy: false,
};
cloud.ready = new Promise((res) => { cloud.resolveReady = res; });
const isUuid = (s) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(s || ''));
const OUTBOX = 'aosDeckStudio.cloudOutbox';
const STAFF_ROLE_NAMES = { owner: 'Owner', admin: 'Admin', estimator: 'Estimator', sales: 'Sales', viewer: 'No access' };

// Errors: DS403 not allowed, DS404 not found, DS409 changed elsewhere, DS410 deleted, 'offline' no connection,
// 'auth' sign-in expired.
function cloudErr(error) {
  const e = Error(error?.message || 'Cloud error');
  const msg = String(error?.message || '') + ' ' + String(error?.details || '');
  e.code = error?.code || ((!error?.status || error?.status === 0) && /fetch|network|load failed|connection|timed out/i.test(msg) ? 'offline' : '');
  if (error?.status === 401 || /jwt|refresh token/i.test(msg) && !e.code) e.code = 'auth';
  if (e.code === 'PGRST301') e.code = 'auth';
  e.details = error?.details || null;
  return e;
}
async function cloudRpc(fn, args = {}) {
  let res;
  try { res = await cloud.client.rpc(fn, args); } catch (err) { const e = Error(String(err?.message || err)); e.code = 'offline'; throw e; }
  if (res.error) throw cloudErr({ ...res.error, status: res.status });
  return res.data;
}
const recMeta = (rec) => ({ app: rec.app, appVersion: rec.appVersion, schemaVersion: rec.schemaVersion, areaSqFt: rec.areaSqFt, plannerVersion: rec.plannerVersion, framingSignature: rec.framingSignature });
const rowToRec = (r) => ({ id: r.id, name: r.name, updated: r.updated_at, created: r.created_at, areaSqFt: Number(r.area_sq_ft ?? r.meta?.areaSqFt) || 0,
  owner: r.owner_name || null, ownerId: r.owner_id, customer: r.customer_name || null, kind: r.kind, parentId: r.parent_id || null,
  parentName: r.parent_name || null, version: r.version, deletedAt: r.deleted_at || null, cloud: true });

// The cloud back end of the app's project store (list / get / put / remove, as the browser store).
const cloudStore = {
  kind: 'cloud',
  async list() {
    const rows = await cloudRpc('deck_list_projects', { p_scope: cloud.me?.sees_all && cloud.scope === 'all' ? 'all' : 'mine', p_deleted: cloud.view === 'deleted' });
    return rows.map(rowToRec);
  },
  async get(id) {
    const d = await cloudRpc('deck_get_project', { p_id: id });
    return { ...rowToRec(d), ...(d.meta || {}), design: d.design, meta: d.meta, canEdit: d.can_edit !== false };
  },
  // Create (id not yet a cloud id) or update. Updates are based on the version this computer last saw.
  async put(rec, save = 'manual') {
    const isNew = !isUuid(rec.id);
    let base = 0;
    if (!isNew) base = rec.id === state.projectId && state.cloudVersion ? state.cloudVersion : (await cloudRpc('deck_get_project', { p_id: rec.id })).version;
    const r = await cloudRpc('deck_save_project', { p_id: isNew ? null : rec.id, p_base_version: base, p_name: rec.name, p_design: rec.design, p_meta: recMeta(rec), p_save: save });
    if (rec.id === state.projectId || (isNew && rec.id === state.projectId)) { state.projectId = r.id; state.cloudVersion = r.version; }
    return r;
  },
  async remove(id) { await cloudRpc('deck_set_deleted', { p_id: id, p_deleted: true }); },
};

// ---- Offline outbox: work that could not reach the cloud is kept on this computer and uploaded later. ----
const outbox = {
  read() { try { const v = JSON.parse(localStorage.getItem(OUTBOX) || '{}'); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; } },
  write(m) { try { localStorage.setItem(OUTBOX, JSON.stringify(m)); return true; } catch (e) { return false; } },
  put(key, entry) { const m = this.read(); m[key] = { ...entry, user: cloud.user?.id || null, at: new Date().toISOString() }; return this.write(m); },
  drop(...keys) { const m = this.read(); keys.forEach((k) => delete m[k]); this.write(m); },
  mine() { return Object.entries(this.read()).filter(([, v]) => v && v.user === cloud.user?.id); },
};
function scheduleOutbox() { clearTimeout(cloud.outboxTimer); if (outbox.mine().length) cloud.outboxTimer = setTimeout(flushOutbox, 15000); }
async function flushOutbox() {
  clearTimeout(cloud.outboxTimer);
  if (cloud.mode !== 'cloud') return;
  for (const [key, e] of outbox.mine()) {
    const isNew = !isUuid(e.rec.id);
    try {
      const r = await cloudRpc('deck_save_project', { p_id: isNew ? null : e.rec.id, p_base_version: isNew ? 0 : e.base, p_name: e.rec.name, p_design: e.rec.design, p_meta: recMeta(e.rec), p_save: e.explicit ? 'manual' : 'auto' });
      outbox.drop(key);
      if (state.projectId === e.rec.id) { state.projectId = r.id; state.cloudVersion = r.version; if (state.saveState?.status === 'offline') markSave('saved', 'cloud', r.updated_at); }
    } catch (err) {
      if (err.code === 'offline' || err.code === 'auth') { scheduleOutbox(); return; }
      if (err.code === 'DS409' || err.code === 'DS410' || err.code === 'DS403' || err.code === 'DS404') {
        // Never lose offline work: if the cloud copy moved on meanwhile, keep this work as a separate copy.
        try {
          const name = `${e.rec.name} (offline changes)`.slice(0, 120);
          const r = await cloudRpc('deck_save_project', { p_id: null, p_base_version: 0, p_name: name, p_design: { ...e.rec.design, project: name }, p_meta: recMeta(e.rec), p_save: 'manual' });
          outbox.drop(key);
          if (state.projectId === e.rec.id) { state.projectId = r.id; state.cloudVersion = r.version; state.intent.project = name; $('projectName').value = name; markSave('saved', 'cloud', r.updated_at); }
          toast(`“${e.rec.name}” changed elsewhere while you were offline. Your offline work is saved as “${name}”.`);
        } catch (e2) { scheduleOutbox(); return; }
      }
    }
  }
  renderRecent();
}

// ---- Saving the open project to the cloud (called by saveProject). ----
async function cloudSaveOpen(rec, explicit) {
  if (state.cloudReadOnly && isUuid(rec.id)) return { readonly: true };
  const isNew = !isUuid(rec.id);
  try {
    const r = await cloudRpc('deck_save_project', { p_id: isNew ? null : rec.id, p_base_version: isNew ? 0 : (state.cloudVersion || 0), p_name: rec.name, p_design: rec.design, p_meta: recMeta(rec), p_save: explicit ? 'manual' : 'auto' });
    if (state.projectId === rec.id) { state.projectId = r.id; state.cloudVersion = r.version; }
    outbox.drop(rec.id, r.id);
    return { ok: true, id: r.id, at: r.updated_at };
  } catch (e) {
    if (e.code === 'offline' || e.code === 'auth' || !e.code) {
      const ok = outbox.put(rec.id, { rec, base: state.cloudVersion || 0, explicit });
      scheduleOutbox();
      if (e.code === 'auth') cloudShowGate('expired');
      return ok ? { offline: true } : { error: e };
    }
    if (e.code === 'DS409') return { conflict: e };
    if (e.code === 'DS403') return { readonly: true };
    if (e.code === 'DS410' || e.code === 'DS404') return { gone: e.code };
    return { error: e };
  }
}
function cloudSaveResult(r, rec, explicit) {
  if (r.ok) { state.savedSnapshot = JSON.stringify(rec.design); state.savedRecord = { ...rec, id: r.id }; markSave('saved', 'cloud', r.at); if (explicit) toast(`Saved “${rec.name}” to AOS cloud.`); renderRecent(); return true; }
  if (r.offline) { state.savedSnapshot = JSON.stringify(rec.design); markSave('offline', 'cloud'); if (explicit) toast('No connection right now: saved on this computer. It uploads to AOS cloud automatically.'); return true; }
  if (r.conflict) { state.cloudConflict = true; markSave('conflict', 'cloud'); cloudConflictDialog(rec, r.conflict); return false; }
  if (r.readonly) { markSave('readonly', 'cloud'); if (explicit) cloudReadOnlyDialog(rec); return false; }
  if (r.gone) { markSave('error', 'cloud'); cloudGoneDialog(rec, r.gone); return false; }
  markSave('error', 'cloud'); if (explicit) toast('Not saved to AOS cloud. Try again, or use Projects › Download current to keep a copy.'); return false;
}
async function cloudSaveAsCopy(rec, suffix) {
  const name = `${rec.name} (${suffix})`.slice(0, 120), design = { ...structuredClone(state.intent), project: name };
  try {
    const r = await cloudRpc('deck_save_project', { p_id: null, p_base_version: 0, p_name: name, p_design: design, p_meta: recMeta(rec), p_save: 'manual' });
    state.projectId = r.id; state.cloudVersion = r.version; state.cloudReadOnly = false; state.cloudConflict = false; state.cloudOwner = null;
    state.intent = { ...state.intent, project: name }; $('projectName').value = name;
    state.savedSnapshot = JSON.stringify(state.intent); markSave('saved', 'cloud', r.updated_at); updateHeader(); renderPanel(); renderRecent();
    toast(`Saved as your own copy, “${name}”.`); return true;
  } catch (e) { toast('Could not save the copy. Check the connection and try again.'); return false; }
}

// ---- Dialogs ----
function cloudDialog({ title, html, buttons, wide = false }) {
  const box = $('cloudDialog');
  box.querySelector('.aos-confirm-panel').classList.toggle('wide', wide);
  $('cloudDialogTitle').textContent = title;
  $('cloudDialogBody').innerHTML = html;
  const row = $('cloudDialogButtons');
  row.className = `aos-confirm-buttons${buttons.length === 3 ? ' three' : ''}${buttons.length === 1 ? ' one' : ''}`;
  row.innerHTML = buttons.map((b, i) => `<button type="button" class="${b.cls || 'cancel'}" data-i="${i}">${esc(b.label)}</button>`).join('');
  row.onclick = async (e) => { const b = e.target.closest('button'); if (!b) return; const fn = buttons[+b.dataset.i].run; if (buttons[+b.dataset.i].keep !== true) closeCloudDialog(); await fn?.(); };
  box.hidden = false; row.querySelector('button')?.focus();
}
function closeCloudDialog() { $('cloudDialog').hidden = true; }
function cloudConflictDialog(rec, e) {
  let who = ''; try { const d = JSON.parse(e.details || '{}'); who = `${d.updated_by ? ` by ${d.updated_by}` : ''}${d.updated_at ? ` at ${new Date(d.updated_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : ''}`; } catch (x) { /* no detail */ }
  cloudDialog({ title: 'Changed on another computer',
    html: `<p>This project was changed on another computer${esc(who)}. Your latest changes are not saved yet, and nothing has been overwritten.</p>`,
    buttons: [
      { label: 'Save mine as a copy', cls: 'primary', run: () => cloudSaveAsCopy(rec, 'my changes') },
      { label: 'Open the latest', cls: 'cancel', run: async () => { await cloudKeepLocalRecovery(rec); state.cloudConflict = false; state.savedSnapshot = JSON.stringify(state.intent); await openProject(rec.id); } },
    ] });
}
// Before discarding local changes in favour of the cloud copy, keep them in this browser so they can still be found.
async function cloudKeepLocalRecovery(rec) {
  try { const name = `${rec.name} (unsaved changes ${new Date().toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })})`; await localProjects.put({ ...rec, id: newProjectId(), name, design: { ...rec.design, project: name }, recovery: true }); } catch (e) { /* storage blocked */ }
}
function cloudReadOnlyDialog(rec) {
  cloudDialog({ title: 'View only',
    html: `<p>You can look at “${esc(rec.name)}”${state.cloudOwner ? ` (${esc(state.cloudOwner)}'s project)` : ''} but not change it. Save your changes as your own copy?</p>`,
    buttons: [{ label: 'Save as my copy', cls: 'primary', run: () => cloudSaveAsCopy(rec, 'copy') }, { label: 'Keep viewing', cls: 'cancel' }] });
}
function cloudGoneDialog(rec, code) {
  cloudDialog({ title: code === 'DS410' ? 'Project was deleted' : 'Project not found',
    html: `<p>“${esc(rec.name)}” ${code === 'DS410' ? 'was moved to Recently deleted on another computer' : 'is no longer available to you'}. Your changes are not lost: save them as a new project.</p>`,
    buttons: [{ label: 'Save as new project', cls: 'primary', run: () => cloudSaveAsCopy(rec, 'restored') }, { label: 'Not now', cls: 'cancel' }] });
}

// ---- Sign-in screen ----
function cloudShowGate(kind, extra = '') {
  cloud.gate = kind;
  const g = $('cloudGate'); g.hidden = false;
  const p = g.querySelector('.cloud-gate-panel');
  const head = '<div class="cloud-brand"><b>AOS</b> HOME SOLUTIONS <span>Deck Studio</span></div>';
  if (kind === 'loading') p.innerHTML = `${head}<p class="cloud-note">Checking your sign-in…</p>`;
  else if (kind === 'signin' || kind === 'expired') p.innerHTML = `${head}<h2>${kind === 'expired' ? 'Sign in again' : 'Sign in'}</h2>
    ${kind === 'expired' ? '<p class="cloud-note">Your sign-in expired. Your work is kept on this computer and uploads once you sign in.</p>' : '<p class="cloud-note">Use your AOS staff login. Your projects are saved to AOS cloud and open on any computer you sign in on.</p>'}
    <form id="cloudSignIn" novalidate><label>Email<input id="cloudEmail" type="email" autocomplete="username" required></label>
    <label>Password<input id="cloudPassword" type="password" autocomplete="current-password" required></label>
    <p class="cloud-error" id="cloudError" role="alert">${esc(extra)}</p><button type="submit" class="cloud-primary">Sign in</button></form>
    <p class="cloud-help">Forgot your password, or need a login? Ask the AOS owner to reset it or create one in Deck Studio › Team.</p>
    <button type="button" class="cloud-link" data-cloud="local">No internet? Work on this computer only</button>`;
  else if (kind === 'newpassword') p.innerHTML = `${head}<h2>Choose your password</h2><p class="cloud-note">You signed in with a temporary password. Choose your own (at least 10 characters).</p>
    <form id="cloudNewPw" novalidate><label>New password<input id="cloudPw1" type="password" autocomplete="new-password" minlength="10" required></label>
    <label>Type it again<input id="cloudPw2" type="password" autocomplete="new-password" minlength="10" required></label>
    <p class="cloud-error" id="cloudError" role="alert">${esc(extra)}</p><button type="submit" class="cloud-primary">Save password</button></form>
    <button type="button" class="cloud-link" data-cloud="signout">Sign out</button>`;
  else if (kind === 'noaccess') p.innerHTML = `${head}<h2>No Deck Studio access yet</h2><p class="cloud-note">You are signed in as <b>${esc(cloud.user?.email || '')}</b>, but this login has not been given Deck Studio access. Ask the AOS owner to give you access in Deck Studio › Team, then sign in again.</p>
    <button type="button" class="cloud-primary" data-cloud="recheck">Check again</button><button type="button" class="cloud-link" data-cloud="signout">Sign out</button>`;
  else if (kind === 'unavailable') p.innerHTML = `${head}<h2>AOS cloud is not reachable</h2><p class="cloud-note">${esc(extra || 'Deck Studio could not reach AOS cloud.')}</p>
    <button type="button" class="cloud-primary" data-cloud="retry">Try again</button><button type="button" class="cloud-link" data-cloud="local">Work on this computer only</button>`;
  setTimeout(() => g.querySelector('input,button')?.focus(), 30);
}
function cloudHideGate() { cloud.gate = null; $('cloudGate').hidden = true; }

async function cloudEnter(session) {
  cloud.user = session.user;
  let me;
  try { me = await cloudRpc('deck_whoami'); }
  catch (e) {
    if (e.code === 'auth') { await cloud.client.auth.signOut({ scope: 'local' }).catch(() => {}); cloudShowGate('signin', 'Please sign in again.'); return; }
    if (e.code === 'PGRST202' || /deck_whoami/.test(e.message)) { cloudShowGate('unavailable', 'AOS cloud is not set up for Deck Studio yet. Work on this computer for now.'); return; }
    cloudShowGate('unavailable', 'Deck Studio could not reach AOS cloud. Check the internet connection.'); return;
  }
  cloud.me = me;
  if (!me.can_design) { cloudShowGate('noaccess'); return; }
  if (session.user?.user_metadata?.must_change_password) { cloudShowGate('newpassword'); return; }
  cloud.mode = 'cloud'; cloud.scope = 'mine'; cloud.view = 'list';
  projectStore.use(cloudStore); cloud.resolveReady(cloudStore);
  cloudHideGate(); cloudAccountChip(); renderRecent(); flushOutbox();
  try { const local = (await localProjects.list()).filter((r) => r && r.id && r.design && !r.cloudId && !r.recovery); cloud.localCount = local.length; } catch (e) { cloud.localCount = 0; }
  toast(`Signed in as ${me.full_name || me.email}. Your work saves to AOS cloud automatically.${cloud.localCount ? ` Optional: ${cloud.localCount} older project${cloud.localCount > 1 ? 's' : ''} from before sign-in ${cloud.localCount > 1 ? 'are' : 'is'} still only in this browser; import ${cloud.localCount > 1 ? 'them' : 'it'} once from Projects.` : ''}${cloudBackupDue() ? ' Reminder: download a backup of all projects from your account menu.' : ''}`);
}
function cloudUseLocal() {
  cloud.mode = 'local'; projectStore.use(localProjects); cloud.resolveReady(localProjects); cloudHideGate(); cloudAccountChip(); renderRecent();
  toast('Working on this computer only. Sign in later to save to AOS cloud.');
}
async function cloudSignOut() {
  await flushSave().catch(() => {});
  if (outbox.mine().length) await flushOutbox();
  const pending = outbox.mine().length;
  cloud.mode = null;
  await cloud.client.auth.signOut().catch(() => {});
  cloud.me = null; cloud.user = null; cloud.team = null;
  cloud.ready = new Promise((res) => { cloud.resolveReady = res; }); projectStore.use(null);
  startNewPlan(); cloudAccountChip();
  cloudShowGate('signin', pending ? `${pending} change${pending > 1 ? 's are' : ' is'} kept on this computer and will upload when you sign in again.` : '');
}

function cloudAccountChip() {
  const b = $('accountBtn'); if (!b) return;
  b.hidden = !cloud.on;
  document.body.classList.toggle('cloud-signed-in', Boolean(cloud.on));
  if (!cloud.on) return;
  if (cloud.mode === 'cloud') { const n = cloud.me?.full_name || cloud.user?.email || 'Account'; b.innerHTML = `<span class="acct-dot">${esc(n.trim().slice(0, 1).toUpperCase())}</span><span class="acct-name">${esc(n.split(' ')[0])}</span>`; b.title = `Signed in as ${n} (${STAFF_ROLE_NAMES[cloud.me?.role] || ''})`; }
  else { b.innerHTML = '<span class="acct-dot off">!</span><span class="acct-name">Sign in</span>'; b.title = 'Not signed in: projects are saved on this computer only'; }
}
function cloudAccountMenu() {
  if (cloud.mode !== 'cloud') { cloudShowGate('signin'); return; }
  const me = cloud.me || {};
  cloudDialog({ title: me.full_name || 'Your account',
    html: `${state.saveState?.where === 'cloud' && $('saveStatus')?.textContent ? `<p class="cloud-save-line">This project: ${esc($('saveStatus').textContent.replace(/^· /, ''))}</p>` : ''}<p>${esc(cloud.user?.email || '')} · ${esc(STAFF_ROLE_NAMES[me.role] || '')}<br>Projects are saved to AOS cloud.${me.sees_all ? ' You can see every AOS deck project.' : ' You see your own projects.'}</p>
      <div class="cloud-menu">${me.manages_staff ? '<button type="button" data-cloud="team">Team and logins</button>' : ''}<button type="button" data-cloud="backup">${me.sees_all ? 'Back up all AOS projects' : 'Back up my projects'} (optional download)</button><button type="button" data-cloud="restore">Restore from a backup file…</button><button type="button" data-cloud="password">Change password</button><button type="button" data-cloud="signout">Sign out</button></div>
      <p class="cloud-backup-note${cloudBackupDue() ? ' due' : ''}">${esc(cloudBackupLine())}</p>
      <p class="cloud-backup-note">Deck Studio version ${esc(typeof APP_VERSION === 'string' ? APP_VERSION : '')}</p>`,
    buttons: [{ label: 'Close', cls: 'cancel' }] });
}
function cloudPasswordDialog() {
  cloudDialog({ title: 'Change password',
    html: '<form class="cloud-form" id="cloudChangePw"><label>New password<input id="cloudPw1" type="password" autocomplete="new-password" minlength="10"></label><label>Type it again<input id="cloudPw2" type="password" autocomplete="new-password" minlength="10"></label><p class="cloud-error" id="cloudError"></p></form>',
    buttons: [{ label: 'Save password', cls: 'primary', keep: true, run: () => cloudSetPassword(false) }, { label: 'Cancel', cls: 'cancel' }] });
}
async function cloudSetPassword(fromGate) {
  const a = $('cloudPw1').value, b = $('cloudPw2').value, err = $('cloudError');
  if (a.length < 10) { err.textContent = 'Use at least 10 characters.'; return; }
  if (a !== b) { err.textContent = 'The two passwords are different.'; return; }
  const { data, error } = await cloud.client.auth.updateUser({ password: a, data: { must_change_password: false } });
  if (error) { err.textContent = /same|different from the old/i.test(error.message) ? 'Choose a password you have not used here before.' : `Not changed: ${error.message}`; return; }
  if (fromGate) { const { data: s } = await cloud.client.auth.getSession(); await cloudEnter({ ...(s.session || {}), user: data.user }); }
  else { closeCloudDialog(); toast('Password changed.'); }
}

// ---- Team (owner): who has access, roles, new logins, password resets ----
async function cloudTeamDialog(note = '') {
  let team = [];
  try { team = await cloudRpc('deck_staff_list'); } catch (e) { toast('Could not load the team. Check the connection.'); return; }
  cloud.team = team;
  const roleSel = (t) => `<select data-team-role="${esc(t.user_id)}" ${t.user_id === cloud.user?.id ? 'disabled' : ''}>${['sales', 'estimator', 'admin', 'owner', 'viewer'].map((r) => `<option value="${r}" ${t.role === r ? 'selected' : ''}>${STAFF_ROLE_NAMES[r]}</option>`).join('')}</select>`;
  cloudDialog({ title: 'Team and logins', wide: true,
    html: `${note ? `<p class="cloud-ok">${esc(note)}</p>` : ''}<div class="team-list">${team.map((t) => `<div class="team-row" data-user="${esc(t.user_id)}"><div><b>${esc(t.full_name || t.email)}</b><span>${esc(t.email)}${t.last_sign_in_at ? ` · last signed in ${esc(whenText(t.last_sign_in_at))}` : ' · never signed in'}</span></div>
      ${roleSel(t)}<label class="team-active"><input type="checkbox" data-team-active="${esc(t.user_id)}" ${t.active ? 'checked' : ''} ${t.user_id === cloud.user?.id ? 'disabled' : ''}> Access</label>
      ${t.user_id === cloud.user?.id ? '<span class="team-you">You</span>' : `<button type="button" data-team-reset="${esc(t.user_id)}">Reset password</button>`}</div>`).join('')}</div>
      <form class="cloud-form team-add" id="teamAdd"><p class="team-add-title">Add a staff login</p>
      <label>Name<input id="teamName" autocomplete="off"></label><label>Email<input id="teamEmail" type="email" autocomplete="off"></label>
      <label>Role<select id="teamRole"><option value="sales">Sales</option><option value="estimator">Estimator</option><option value="admin">Admin</option></select></label>
      <label>Temporary password<input id="teamPw" autocomplete="off" value="${esc(cloudTempPassword())}"></label>
      <p class="cloud-help">Give the person this temporary password. They choose their own the first time they sign in.</p>
      <p class="cloud-error" id="cloudError"></p><button type="button" class="cloud-primary" data-cloud="team-add">Create login</button></form>`,
    buttons: [{ label: 'Done', cls: 'cancel' }] });
}
function cloudTempPassword() {
  const words = ['cedar', 'maple', 'birch', 'stone', 'river', 'harbor', 'summit', 'prairie', 'granite', 'willow', 'meadow', 'timber'];
  const a = new Uint32Array(3); crypto.getRandomValues(a);
  return `${words[a[0] % words.length]}-${words[a[1] % words.length]}-${1000 + (a[2] % 9000)}`;
}
async function cloudStaffFn(body) {
  const { data, error } = await cloud.client.functions.invoke('deck-staff-admin', { body });
  if (error) { let msg = 'The login could not be changed.'; try { msg = (await error.context.json()).error || msg; } catch (e) { /* no body */ } throw Error(msg); }
  return data;
}

// ---- Projects dialog in cloud mode ----
function cloudProjectsHtml(rows) {
  const me = cloud.me || {};
  const tabs = `<div class="cloud-tabs" role="tablist"><button type="button" data-cloud="scope-mine" class="${cloud.view === 'list' && cloud.scope === 'mine' ? 'on' : ''}">My projects</button>${me.sees_all ? `<button type="button" data-cloud="scope-all" class="${cloud.view === 'list' && cloud.scope === 'all' ? 'on' : ''}">All AOS projects</button>` : ''}<button type="button" data-cloud="view-deleted" class="${cloud.view === 'deleted' ? 'on' : ''}">Recently deleted</button></div>`;
  if (cloud.view === 'history') return cloudHistoryHtml();
  const upload = cloud.localCount && cloud.view === 'list' ? `<div class="cloud-upload"><span><b>One-time import (optional).</b> ${cloud.localCount} older project${cloud.localCount > 1 ? 's' : ''} saved in this browser before sign-in ${cloud.localCount > 1 ? 'are' : 'is'} not in AOS cloud yet. New and opened projects already save to AOS cloud automatically.</span><button type="button" class="primary" data-cloud="upload-local">Import to AOS cloud</button></div>` : '';
  const body = rows.length ? rows.map((r) => cloudRowHtml(r)).join('') : `<p class="projects-empty">${cloud.view === 'deleted' ? 'Nothing deleted.' : 'No projects yet. Projects save automatically once you choose a shape.'}</p>`;
  return tabs + upload + body;
}
function cloudRowHtml(r) {
  const current = r.id === state.projectId, del = state.pendingDelete === r.id, me = cloud.me || {};
  const sub = [r.customer, cloud.scope === 'all' && r.owner ? r.owner : null, r.areaSqFt ? `${r.areaSqFt} sq ft` : null,
    r.deletedAt ? `Deleted ${whenText(r.deletedAt)}` : `Edited ${whenText(r.updated)}`].filter(Boolean).map(esc).join(' · ');
  const badge = r.kind === 'production' ? `<em class="pr-badge">Production${r.parentName ? ` · from ${esc(r.parentName)}` : ''}</em>` : '';
  let actions;
  if (cloud.view === 'deleted') actions = `<button type="button" class="primary" data-action="cloud-undelete">Restore</button>`;
  else if (del) actions = `<span class="pr-confirm">Move to Recently deleted?</span><button type="button" class="danger" data-action="project-delete-yes">Delete</button><button type="button" data-action="project-delete-no">Keep</button>`;
  else actions = `<button type="button" class="primary" data-action="project-open" ${current ? 'disabled' : ''}>Open</button><button type="button" data-action="cloud-history">History</button><button type="button" data-action="project-duplicate">Duplicate</button>${me.sees_all && r.kind !== 'production' ? '<button type="button" data-action="cloud-revision" title="Start a production revision; the sales design stays as it is">Production copy</button>' : ''}<button type="button" data-action="project-delete" ${current ? 'disabled title="Open another project before deleting this one"' : ''}>Delete</button>`;
  return `<div class="project-row${current ? ' current' : ''}" data-id="${esc(r.id)}"><div class="pr-main"><b>${esc(r.name)}</b>${badge}<span>${sub}${current ? ' · <em>Open now</em>' : ''}</span></div><div class="pr-actions">${actions}</div></div>`;
}
function cloudHistoryHtml() {
  const v = cloud.versions || [], kind = { create: 'Created', manual: 'Saved', auto: 'Autosave', restore: 'Restored', upload: 'Uploaded', revision: 'Production copy' };
  return `<div class="cloud-tabs"><button type="button" data-cloud="history-back">← Projects</button></div><p class="cloud-history-title">History of <b>${esc(cloud.historyFor?.name || '')}</b>. Every Save project, and an autosave checkpoint at least every 10 minutes, is kept. Restoring makes a new version; nothing is erased.</p>
    ${v.map((x, i) => `<div class="project-row" data-version="${x.version}"><div class="pr-main"><b>Version ${x.version} · ${kind[x.save_kind] || x.save_kind}</b><span>${esc(new Date(x.saved_at).toLocaleString([], { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }))}${x.saved_by_name ? ` · ${esc(x.saved_by_name)}` : ''}${x.area_sq_ft ? ` · ${Number(x.area_sq_ft)} sq ft` : ''}</span></div>
    <div class="pr-actions"><button type="button" class="primary" data-action="cloud-restore-version">Restore</button><button type="button" data-action="cloud-open-version">Open as copy</button></div></div>`).join('') || '<p class="projects-empty">No history yet.</p>'}`;
}
async function cloudProjectsAction(act, id, b) {
  if (act === 'cloud-history') {
    try { cloud.versions = await cloudRpc('deck_list_versions', { p_id: id }); } catch (e) { toast('Could not load the history.'); return true; }
    cloud.historyFor = { id, name: b.closest('.project-row')?.querySelector('b')?.textContent || '' }; cloud.view = 'history'; renderProjects(); return true;
  }
  if (act === 'cloud-restore-version' || act === 'cloud-open-version') {
    const ver = Number(b.closest('[data-version]').dataset.version), pid = cloud.historyFor.id;
    if (act === 'cloud-restore-version') {
      await flushSave();
      try {
        const cur = await cloudRpc('deck_get_project', { p_id: pid });
        await cloudRpc('deck_restore_version', { p_id: pid, p_version: ver, p_base_version: cur.version });
        toast(`Version ${ver} restored as the latest version.`);
        cloud.versions = await cloudRpc('deck_list_versions', { p_id: pid });
        if (state.projectId === pid) { await openProject(pid); return true; }
        renderProjects();
      } catch (e) { toast(e.code === 'DS403' ? 'You cannot change this project.' : e.code === 'DS409' ? 'It changed again just now. Open History again.' : 'Could not restore that version.'); }
      return true;
    }
    try {
      const v = await cloudRpc('deck_get_version', { p_id: pid, p_version: ver });
      await flushSave();
      const name = `${v.name} (version ${ver})`.slice(0, 90);
      loadDesign(v.design, { name }); state.cloudVersion = null; state.cloudReadOnly = false; state.cloudOwner = null; renderPanel(); closeProjects(); saveProject(false);
      toast(`Opened version ${ver} as a new project, “${name}”.`);
    } catch (e) { toast('Could not open that version.'); }
    return true;
  }
  if (act === 'cloud-undelete') {
    try { await cloudRpc('deck_set_deleted', { p_id: id, p_deleted: false }); toast('Project restored.'); } catch (e) { toast('Could not restore it.'); }
    renderProjects(); renderRecent(); return true;
  }
  if (act === 'cloud-revision') {
    try { const r = await cloudRpc('deck_create_revision', { p_source: id }); toast(`Production copy created: “${r.name}”. The sales design is unchanged.`); cloud.scope = 'all'; } catch (e) { toast(e.code === 'DS403' ? 'Only the owner or an estimator can create production copies.' : 'Could not create the production copy.'); }
    renderProjects(); return true;
  }
  return false;
}
async function cloudUploadLocal() {
  let rows = [];
  try { rows = (await localProjects.list()).filter((r) => r && r.id && r.design && !r.cloudId && !r.recovery); } catch (e) { toast('This browser is blocking storage.'); return; }
  let done = 0, failed = 0;
  for (const r of rows) {
    try {
      const res = await cloudRpc('deck_save_project', { p_id: null, p_base_version: 0, p_name: r.name, p_design: r.design, p_meta: recMeta(r), p_save: 'upload', p_legacy_id: String(r.id).slice(0, 80) });
      await localProjects.put({ ...r, cloudId: res.id }); done++;
    } catch (e) { failed++; }
  }
  cloud.localCount = failed;
  toast(failed ? `Uploaded ${done}; ${failed} could not be uploaded. Try again later.` : `Uploaded ${done} project${done === 1 ? '' : 's'} to AOS cloud. The copies in this browser are kept.`);
  renderProjects(); renderRecent();
}
// ---- Backup and restore ----
// A backup is one .json file with every project the person may see (the owner: every AOS project, deleted ones and
// full history included). Restore puts back any project from that file that is missing from AOS cloud; projects that
// are still there are left alone, and restoring the same file twice adds nothing twice.
const BACKUP_DAYS = 30;
const cloudBackupKey = () => `aosDeckStudio.lastBackup.${cloud.user?.id || ''}`;
function cloudLastBackup() { try { return Number(localStorage.getItem(cloudBackupKey())) || 0; } catch (e) { return 0; } }
function cloudBackupDue() { return Boolean(cloud.me?.sees_all) && Date.now() - cloudLastBackup() > BACKUP_DAYS * 864e5; }
function cloudBackupLine() {
  const t = cloudLastBackup();
  const why = 'Projects save to AOS cloud automatically. A backup is an extra copy for your own files. ';
  return why + cloudBackupWhen(t);
}
function cloudBackupWhen(t) {
  if (!t) return `No backup downloaded on this computer yet.${cloud.me?.sees_all ? ' Download one about once a month and keep it with your business files.' : ''}`;
  const d = Math.floor((Date.now() - t) / 864e5);
  return `Last backup from this computer: ${d === 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`}.${d > BACKUP_DAYS ? ' Time for a new one.' : ''}`;
}
async function cloudDownloadAll() {
  toast('Preparing the backup…');
  try {
    const out = await cloudRpc('deck_export_all', { p_history: true });
    const projects = (out.projects || []).map((p) => ({ id: p.id, name: p.name, owner: p.owner_name, customer: p.customer_name, site: p.site_address, kind: p.kind,
      parent_id: p.parent_id, version: p.version, created: p.created_at, updated: p.updated_at, deleted: p.deleted_at, design: p.design, meta: p.meta, history: p.history || [] }));
    const ok = await offerFile(`AOS_Deck_Studio_backup_${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify({ app: 'AOS Deck Studio', kind: 'backup', format: 1, exportedAt: out.exported_at || new Date().toISOString(), exportedBy: cloud.user?.email, projects }, null, 1), 'application/json');
    if (ok !== false) { try { localStorage.setItem(cloudBackupKey(), String(Date.now())); } catch (e) { /* storage blocked */ } }
  } catch (e) { toast('Could not make the backup. Check the connection and try again.'); }
}
function cloudPickBackup() {
  let inp = $('cloudRestoreInput');
  if (!inp) {
    document.body.insertAdjacentHTML('beforeend', '<input id="cloudRestoreInput" type="file" accept=".json,application/json" hidden>');
    inp = $('cloudRestoreInput');
    inp.addEventListener('change', async () => { const f = inp.files?.[0]; inp.value = ''; if (f) await cloudRestoreBackup(await f.text()); });
  }
  inp.click();
}
async function cloudRestoreBackup(text) {
  let data; try { data = JSON.parse(text); } catch (e) { toast('That file is not a Deck Studio backup.'); return { restored: 0, kept: 0, failed: 0 }; }
  const rows = Array.isArray(data?.projects) ? data.projects.filter((p) => p && p.design && typeof p.design === 'object') : null;
  if (!rows || data.kind !== 'backup') { toast('That file is not a Deck Studio backup. To open a single deck file, use Projects › Open file.'); return { restored: 0, kept: 0, failed: 0 }; }
  let restored = 0, kept = 0, failed = 0;
  toast(`Checking ${rows.length} project${rows.length === 1 ? '' : 's'} in the backup…`);
  for (const p of rows) {
    try {
      if (p.id) { try { await cloudRpc('deck_get_project', { p_id: p.id }); kept++; continue; } catch (e) { if (e.code !== 'DS404' && e.code !== '22P02') throw e; } }
      const name = String(p.name || p.design.project || 'Restored deck').slice(0, 120);
      const res = await cloudRpc('deck_save_project', { p_id: null, p_base_version: 0, p_name: name, p_design: { ...p.design, project: name }, p_meta: p.meta && typeof p.meta === 'object' ? p.meta : {},
        p_save: 'upload', p_legacy_id: `backup:${String(p.id || name)}`.slice(0, 80) });
      if (res.existing) kept++; else restored++;
    } catch (e) { failed++; }
  }
  toast(`${restored ? `Restored ${restored} project${restored === 1 ? '' : 's'}.` : 'Nothing needed restoring.'}${kept ? ` ${kept} already in AOS cloud and left as they are.` : ''}${failed ? ` ${failed} could not be restored.` : ''}`);
  if ($('projectsDialog')?.open) renderProjects();
  renderRecent();
  return { restored, kept, failed };
}

// ---- Wiring ----
function cloudStyles() {
  const s = document.createElement('style');
  s.textContent = `.cloud-gate{position:fixed;inset:0;z-index:1200;background:#17212d;display:flex;align-items:center;justify-content:center;padding:18px}.cloud-gate[hidden]{display:none!important}
.cloud-gate-panel{width:min(400px,100%);background:#fff;border-radius:16px;padding:26px;box-shadow:0 24px 60px #0007;color:#17212d}
.cloud-brand{font-size:13px;letter-spacing:.06em;color:#526171;margin-bottom:16px}.cloud-brand b{color:#c32e3c}.cloud-brand span{display:block;font-size:20px;letter-spacing:0;color:#17212d;font-weight:800;margin-top:2px}
.cloud-gate-panel h2{font-size:19px;margin:0 0 8px}.cloud-note,.cloud-help{font-size:13px;line-height:1.55;color:#526171;margin:0 0 14px}.cloud-help{font-size:12px;margin:12px 0 0}
.cloud-gate-panel label,.cloud-form label{display:block;font-size:12px;font-weight:700;color:#334557;margin:0 0 10px}.cloud-gate-panel input,.cloud-form input,.cloud-form select{display:block;width:100%;margin-top:5px;min-height:44px;border:1px solid #cfd7de;border-radius:9px;padding:9px 11px;font-size:15px;box-sizing:border-box}
.cloud-primary{width:100%;min-height:48px;border:0;border-radius:10px;background:#c32e3c;color:#fff;font-weight:800;font-size:14px;cursor:pointer;margin-top:4px}.cloud-link{display:block;margin:14px auto 0;background:none;border:0;color:#526171;text-decoration:underline;font-size:12px;cursor:pointer;min-height:36px}
.cloud-error{color:#b3261e;font-size:12px;min-height:16px;margin:0 0 6px}.cloud-ok{color:#1f7a4d;font-size:13px;font-weight:700}
.acctbtn{display:inline-flex;align-items:center;gap:7px;background:#ffffff12;border:1px solid #ffffff3d;color:#fff;border-radius:999px;padding:5px 11px 5px 5px;cursor:pointer;min-height:40px;font-weight:700;font-size:12px}.acctbtn[hidden]{display:none}.acct-dot{width:28px;height:28px;border-radius:50%;background:#c32e3c;display:inline-flex;align-items:center;justify-content:center;font-weight:800}.acct-dot.off{background:#b07d12}
.savestatus.offline{color:#f0c36b}.savestatus.conflict,.savestatus.readonly{color:#f3a3aa}
.cloud-tabs{display:flex;gap:6px;flex-wrap:wrap}.cloud-tabs button{min-height:36px;border:1px solid #d9e0e5;background:#f5f7f8;border-radius:999px;padding:6px 12px;font-size:12px;font-weight:700;cursor:pointer}.cloud-tabs button.on{background:#253746;color:#fff;border-color:#253746}
.cloud-backup-note{font-size:12px;color:#526171;margin:10px 0 0}.cloud-backup-note.due{color:#8a5a00;font-weight:700}
.cloud-upload{display:flex;align-items:center;gap:10px;justify-content:space-between;background:#fff7e6;border:1px solid #f1d39a;border-radius:10px;padding:10px 12px;font-size:12px}.cloud-upload button{min-height:38px;border-radius:8px;border:0;background:#253746;color:#fff;font-weight:800;padding:6px 12px;cursor:pointer}
.pr-badge{display:inline-block;margin-left:6px;font-style:normal;font-size:10px;font-weight:800;background:#e8eef4;color:#334557;border-radius:999px;padding:2px 7px}.cloud-history-title{font-size:12px;color:#526171;margin:0}
.aos-confirm-panel.wide{width:min(640px,100%);max-height:92vh;overflow:auto}.aos-confirm-buttons.one{grid-template-columns:1fr}.cloud-menu{display:grid;gap:8px;margin-top:8px}.cloud-menu button{min-height:44px;border:1px solid #d9e0e5;background:#f5f7f8;border-radius:9px;font-weight:700;cursor:pointer}
.team-list{display:grid;gap:8px;margin-bottom:14px}.team-row{display:grid;grid-template-columns:1fr auto auto auto;gap:8px;align-items:center;border:1px solid #e3e8ec;border-radius:10px;padding:8px 10px}.team-row b{display:block;font-size:13px}.team-row span{font-size:11px;color:#6b7a88}.team-row select{min-height:36px;border:1px solid #cfd7de;border-radius:8px}.team-row button{min-height:36px;border:1px solid #d9e0e5;background:#f5f7f8;border-radius:8px;font-size:11px;font-weight:700;cursor:pointer}.team-active{font-size:12px;white-space:nowrap}.team-you{font-size:11px;font-weight:800;color:#526171}
.team-add{border-top:1px solid #e3e8ec;padding-top:12px}.team-add-title{font-weight:800;font-size:14px;margin:0 0 8px}.acct-dot{position:relative}.acctbtn[data-save] .acct-dot::after{content:'';position:absolute;right:-3px;bottom:-3px;width:11px;height:11px;border-radius:50%;border:2px solid #253746;background:#c6d1de}
.acctbtn[data-save=saved] .acct-dot::after{background:#5fc28f}.acctbtn[data-save=offline] .acct-dot::after{background:#f0c36b}.acctbtn[data-save=error] .acct-dot::after,.acctbtn[data-save=conflict] .acct-dot::after{background:#ff5c6a}.acctbtn[data-save=readonly] .acct-dot::after{background:#9fb0c2}
.cloud-save-line{font-weight:700;margin:0 0 8px}
@media(max-width:600px){.team-row{grid-template-columns:1fr 1fr}.acct-name{display:none}.acctbtn{padding:0;border:0;background:none;min-height:40px;min-width:40px;justify-content:center}}
@media(max-width:440px){body.cloud-signed-in .brand .brandtext{display:none}}`;
  document.head.appendChild(s);
}
function cloudMarkup() {
  document.body.insertAdjacentHTML('beforeend', `<div class="cloud-gate" id="cloudGate" hidden><div class="cloud-gate-panel" role="dialog" aria-modal="true" aria-label="Sign in to AOS Deck Studio"></div></div>
<div class="aos-confirm" id="cloudDialog" role="dialog" aria-modal="true" aria-labelledby="cloudDialogTitle" hidden><div class="aos-confirm-panel"><h2 id="cloudDialogTitle"></h2><div id="cloudDialogBody"></div><div id="cloudDialogButtons" class="aos-confirm-buttons"></div></div></div>`);
  const btn = document.createElement('button');
  btn.id = 'accountBtn'; btn.type = 'button'; btn.className = 'acctbtn'; btn.hidden = true;
  document.querySelector('.header-actions')?.prepend(btn);
  btn.onclick = cloudAccountMenu;
  const gate = $('cloudGate');
  gate.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (cloud.busy) return;
    if (e.target.id === 'cloudSignIn') {
      const email = $('cloudEmail').value.trim(), password = $('cloudPassword').value;
      if (!email || !password) { $('cloudError').textContent = 'Enter your email and password.'; return; }
      cloud.busy = true; $('cloudError').textContent = 'Signing in…';
      let res; try { res = await cloud.client.auth.signInWithPassword({ email, password }); } catch (x) { res = { error: { message: 'network' } }; }
      cloud.busy = false;
      if (res.error) { $('cloudError').textContent = /invalid login|credentials/i.test(res.error.message) ? 'That email and password do not match an AOS login.' : /network|fetch/i.test(res.error.message) ? 'Cannot reach AOS cloud. Check the internet connection.' : res.error.message; return; }
      await cloudEnter(res.data.session);
    }
    if (e.target.id === 'cloudNewPw') { cloud.busy = true; await cloudSetPassword(true); cloud.busy = false; }
  });
  gate.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-cloud]'); if (!b) return;
    const a = b.dataset.cloud;
    if (a === 'local') cloudUseLocal();
    else if (a === 'signout') cloudSignOut();
    else if (a === 'recheck' || a === 'retry') { cloudShowGate('loading'); const { data } = await cloud.client.auth.getSession(); if (data.session) await cloudEnter(data.session); else cloudShowGate('signin'); }
  });
  $('cloudDialog').addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.cloud === 'signout') { closeCloudDialog(); cloudSignOut(); }
    else if (b.dataset.cloud === 'password') cloudPasswordDialog();
    else if (b.dataset.cloud === 'backup') { closeCloudDialog(); await cloudDownloadAll(); }
    else if (b.dataset.cloud === 'restore') { closeCloudDialog(); cloudPickBackup(); }
    else if (b.dataset.cloud === 'team') cloudTeamDialog();
    else if (b.dataset.cloud === 'team-add') {
      const err = $('cloudError'); err.textContent = 'Creating…';
      try {
        const r = await cloudStaffFn({ action: 'create', fullName: $('teamName').value, email: $('teamEmail').value, role: $('teamRole').value, password: $('teamPw').value });
        cloudTeamDialog(`Login created for ${r.email}. Give them the temporary password; they choose their own at first sign-in.`);
      } catch (x) { err.textContent = x.message; }
    } else if (b.dataset.teamReset) {
      const pw = cloudTempPassword(), row = b.closest('.team-row'), who = row.querySelector('b').textContent;
      try { await cloudStaffFn({ action: 'reset', userId: b.dataset.teamReset, password: pw }); cloudTeamDialog(`Temporary password for ${who}: ${pw} — they choose a new one at sign-in.`); }
      catch (x) { toast(x.message); }
    }
  });
  $('cloudDialog').addEventListener('change', async (e) => {
    const id = e.target.dataset.teamRole || e.target.dataset.teamActive; if (!id) return;
    const row = e.target.closest('.team-row'), role = row.querySelector('select').value, active = row.querySelector('input[type=checkbox]').checked;
    try { await cloudRpc('deck_staff_set', { p_user: id, p_role: role, p_active: active }); toast(`${row.querySelector('b').textContent}: ${active ? STAFF_ROLE_NAMES[role] : 'no access'}.`); }
    catch (x) { toast(x.code === 'DS403' ? x.message : 'Could not change access.'); cloudTeamDialog(); }
  });
  $('projectsDialog').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-cloud]'); if (!b || cloud.mode !== 'cloud') return;
    const a = b.dataset.cloud;
    if (a === 'scope-mine' || a === 'scope-all') { cloud.scope = a === 'scope-all' ? 'all' : 'mine'; cloud.view = 'list'; }
    else if (a === 'view-deleted') cloud.view = 'deleted';
    else if (a === 'history-back') cloud.view = 'list';
    else if (a === 'upload-local') { b.disabled = true; await cloudUploadLocal(); return; }
    else if (a === 'download-all') { await cloudDownloadAll(); return; }
    state.pendingDelete = null; renderProjects();
  });
  window.addEventListener('online', () => { if (cloud.mode === 'cloud') flushOutbox(); });
}
async function cloudStart() {
  if (!cloud.on) return;
  cloudStyles(); cloudMarkup();
  cloud.client = window.supabase.createClient(cloudCfg.url, cloudCfg.key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'aosDeckStudio.auth' } });
  cloud.client.auth.onAuthStateChange((event) => { if (event === 'SIGNED_OUT' && cloud.mode === 'cloud') { cloud.mode = null; cloudShowGate('expired'); } });
  cloudShowGate('loading');
  let session = null;
  try { session = (await cloud.client.auth.getSession()).data.session; } catch (e) { session = null; }
  if (session) await cloudEnter(session); else cloudShowGate('signin');
  const dl = document.querySelector('#projectsDialog .projects-actions');
  if (dl && !dl.querySelector('[data-cloud="download-all"]')) dl.insertAdjacentHTML('beforeend', '<button type="button" data-cloud="download-all" hidden>Download a backup (optional)</button>');
}
