'use strict';
// AOS cloud sign-in and project storage (owner request, 7 Dec 2026), end to end in the browser against a local
// stand-in for Supabase that runs the real database rules (tests/cloud/fake-supabase.js). Each "computer" is a separate
// browser profile (its own local storage), so cross-device behaviour is real.
const test = require('node:test');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { pathToFileURL } = require('url');
const { assert, harness, openDesign, settle } = require('./c6-helpers');
const { startFake } = require('./cloud/fake-supabase');

const APP = pathToFileURL(path.join(__dirname, '..', 'index.html')).href;
const h = harness(test);
let fake, owner, james, sue, eve;
test.before(async () => {
  fake = await startFake();
  owner = await fake.addUser({ email: 'andrew@aos.example', name: 'Andrew', role: 'owner', password: 'owner-password-1' });
  james = await fake.addUser({ email: 'james@aos.example', name: 'James', role: 'sales', password: 'james-password-1' });
  sue = await fake.addUser({ email: 'sue@aos.example', name: 'Sue', role: 'sales', password: 'sue-password-12' });
  eve = await fake.addUser({ email: 'eve@aos.example', name: 'Eve', role: 'estimator', password: 'eve-password-12' });
});
test.after(async () => { await fake?.close(); });

const DECK = (name, w = 16) => ({ project: name, shape: 'rectangle', width: w, depth: 12, height: 4, houseEdges: [0], ledgerEdges: [0], railEdges: [1, 2, 3], supportMode: 'ledger' });
// A computer: its own browser profile, with Deck Studio pointed at the stand-in cloud.
async function computer(seed) {
  const ctx = await h.browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true }), page = await ctx.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_|net::/.test(m.text())) errors.push(m.text()); });
  await ctx.addInitScript(([url, seedJson]) => { window.__AOS_CLOUD_TEST = { url, key: 'test-publishable-key' }; if (seedJson && !localStorage.getItem('aosDeckStudio.projects.v1')) localStorage.setItem('aosDeckStudio.projects.v1', seedJson); }, [fake.url, seed ? JSON.stringify(seed) : null]);
  await page.goto(APP); await page.waitForFunction(() => window.AOSDeckStudioTest && window.AOSDeckStudioTest.cloud().gate !== 'loading');
  return { ctx, page, errors };
}
const cloudState = (page) => page.evaluate(() => window.AOSDeckStudioTest.cloud());
async function signIn(page, user, password = user.password) {
  await page.locator('#cloudEmail').fill(user.email); await page.locator('#cloudPassword').fill(password);
  await page.locator('#cloudSignIn button[type=submit]').click();
  await page.waitForFunction(() => { const c = window.AOSDeckStudioTest.cloud(); return c.mode === 'cloud' || (c.gate && c.gate !== 'signin' && c.gate !== 'loading') || document.getElementById('cloudError')?.textContent.trim() && !/Signing in/.test(document.getElementById('cloudError').textContent); });
}
const waitSaved = (page) => page.waitForFunction(() => { const c = window.AOSDeckStudioTest.cloud(); return c.status === 'saved' && /^[0-9a-f-]{36}$/.test(c.projectId || ''); }, null, { timeout: 15000 });
async function rename(page, name) { await page.locator('#projectName').fill(name); await page.locator('#projectName').press('Enter'); await page.locator('#projectName').blur(); await page.waitForTimeout(150); }
const serverProject = async (id) => (await fake.db.query('select name, version, owner_id, design, kind, parent_id, deleted_at from public.deck_projects where id = $1', [id])).rows[0];
const versions = async (id) => (await fake.db.query('select version, save_kind from public.deck_project_versions where project_id = $1 order by version', [id])).rows.map((r) => [r.version, r.save_kind]);
async function openProjectsList(page) { await page.locator('#openBtn').click(); await page.waitForFunction(() => !/Loading/.test(document.getElementById('projectsList').textContent)); }
async function openRow(page, name) { await openProjectsList(page); await page.locator('#projectsList .project-row', { hasText: name }).first().locator('[data-action="project-open"]').click(); await settle(page); }

test('sign-in: the app asks for an AOS login first; a wrong password is refused clearly; the right one opens Deck Studio', async () => {
  const { page, ctx, errors } = await computer();
  assert.equal((await cloudState(page)).gate, 'signin');
  assert.ok(await page.locator('#cloudGate').isVisible());
  await signIn(page, james, 'wrong-password-99');
  assert.match(await page.locator('#cloudError').innerText(), /do not match an AOS login/);
  assert.equal((await cloudState(page)).mode, null);
  await signIn(page, james);
  const c = await cloudState(page);
  assert.deepEqual([c.mode, c.me.role, c.me.full_name], ['cloud', 'sales', 'James']);
  assert.ok(!(await page.locator('#cloudGate').isVisible()));
  assert.match(await page.locator('#accountBtn').innerText(), /James/);
  // the browser holds only the public key and the user's own session; nothing secret is in the page
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.doesNotMatch(html, /sb_secret_[A-Za-z0-9]/, 'no Supabase secret key');
  for (const jwt of html.match(/eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g) || []) {
    const claims = JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString());
    assert.notEqual(claims.role, 'service_role', 'no service-role key in the page');
  }
  assert.deepEqual(errors, []); await ctx.close();
});

test('James: designs, autosaves and saves to AOS cloud; reopens on another computer; continues after reloading (app update)', async () => {
  const A = await computer(); await signIn(A.page, james);
  await openDesign(A.page, DECK('Smith deck'));
  await waitSaved(A.page);
  const id = (await cloudState(A.page)).projectId;
  let row = await serverProject(id);
  assert.deepEqual([row.name, row.owner_id, row.design.width], ['Smith deck', james.id, 16]);
  assert.match(await A.page.locator('#saveStatus').innerText(), /Saved/);
  assert.match(await A.page.locator('#saveStatus').getAttribute('title'), /AOS cloud/);
  await rename(A.page, 'Smith deck – front yard');
  await A.page.locator('#saveBtn').click(); await A.page.waitForFunction((v) => window.AOSDeckStudioTest.cloud().version > v, row.version);
  assert.deepEqual((await versions(id)).at(-1)[1], 'manual', 'Save project keeps a named version');
  // computer B: same login, different browser profile
  const B = await computer(); await signIn(B.page, james);
  await openRow(B.page, 'Smith deck – front yard');
  assert.equal((await B.page.evaluate(() => window.AOSDeckStudioTest.intent())).project, 'Smith deck – front yard');
  assert.equal((await cloudState(B.page)).projectId, id);
  // a reload (as after an app update) keeps the sign-in
  await A.page.reload(); await A.page.waitForFunction(() => window.AOSDeckStudioTest.cloud().gate !== 'loading');
  assert.equal((await cloudState(A.page)).mode, 'cloud', 'still signed in after reload');
  await openRow(A.page, 'Smith deck – front yard');
  assert.equal((await A.page.evaluate(() => window.AOSDeckStudioTest.intent())).width, 16);
  assert.deepEqual([...A.errors, ...B.errors], []);
  await A.ctx.close(); await B.ctx.close();
});

test('no overwritten work: an edit made on a stale copy is stopped; "Save mine as a copy" keeps both versions', async () => {
  const A = await computer(); await signIn(A.page, james);
  await openDesign(A.page, DECK('Lake deck')); await waitSaved(A.page);
  const id = (await cloudState(A.page)).projectId;
  const B = await computer(); await signIn(B.page, james); await openRow(B.page, 'Lake deck');
  await rename(B.page, 'Lake deck (B)'); await waitSaved(B.page);
  await B.page.waitForFunction(() => window.AOSDeckStudioTest.cloud().version === 2);
  await rename(A.page, 'Lake deck (A)'); // A still holds version 1
  await A.page.waitForFunction(() => window.AOSDeckStudioTest.cloud().conflict === true, null, { timeout: 10000 });
  assert.match(await A.page.locator('#cloudDialog').innerText(), /Changed on another computer[\s\S]*by James[\s\S]*nothing has been overwritten/);
  assert.match(await A.page.locator('#saveStatus').innerText(), /changed elsewhere/);
  assert.equal((await serverProject(id)).name, 'Lake deck (B)', 'B\'s save is intact');
  await A.page.locator('#cloudDialogButtons button', { hasText: 'Save mine as a copy' }).click();
  await A.page.waitForFunction((pid) => { const c = window.AOSDeckStudioTest.cloud(); return c.projectId !== pid && c.status === 'saved'; }, id);
  const copy = await serverProject((await cloudState(A.page)).projectId);
  assert.equal(copy.name, 'Lake deck (A) (my changes)');
  assert.equal((await serverProject(id)).name, 'Lake deck (B)');
  assert.deepEqual([...A.errors, ...B.errors], []); await A.ctx.close(); await B.ctx.close();
});

test('privacy and roles: Sue cannot see James\'s projects; the owner sees all, edits James\'s design, and James sees the change; an estimator gets view only', async () => {
  const J = await computer(); await signIn(J.page, james);
  await openDesign(J.page, DECK('Private deck', 14)); await waitSaved(J.page);
  const id = (await cloudState(J.page)).projectId;
  const S = await computer(); await signIn(S.page, sue); await openProjectsList(S.page);
  assert.doesNotMatch(await S.page.locator('#projectsList').innerText(), /Private deck|Smith deck/);
  assert.equal(await S.page.locator('#projectsList [data-cloud="scope-all"]').count(), 0, 'sales has no "All AOS projects"');
  const O = await computer(); await signIn(O.page, owner); await openProjectsList(O.page);
  await O.page.locator('#projectsList [data-cloud="scope-all"]').click(); await O.page.waitForTimeout(300);
  const rowText = await O.page.locator('#projectsList .project-row', { hasText: 'Private deck' }).innerText();
  assert.match(rowText, /James/);
  await O.page.locator('#projectsList .project-row', { hasText: 'Private deck' }).locator('[data-action="project-open"]').click(); await settle(O.page);
  assert.equal((await cloudState(O.page)).readOnly, false, 'the owner can edit');
  await rename(O.page, 'Private deck (reviewed)'); await waitSaved(O.page);
  await O.page.waitForFunction(() => window.AOSDeckStudioTest.cloud().version === 2);
  const row = await serverProject(id);
  assert.deepEqual([row.name, row.owner_id], ['Private deck (reviewed)', james.id], 'still James\'s project');
  // James still had the old copy open: his next change would be stopped as "changed on another computer". He reloads.
  await J.page.reload(); await J.page.waitForFunction(() => window.AOSDeckStudioTest.cloud().mode === 'cloud');
  await openRow(J.page, 'Private deck (reviewed)');
  assert.equal((await J.page.evaluate(() => window.AOSDeckStudioTest.intent())).project, 'Private deck (reviewed)');
  // production copy: a linked new project; the sales design is unchanged
  await openProjectsList(O.page); await O.page.locator('#projectsList [data-cloud="scope-all"]').click(); await O.page.waitForTimeout(300);
  await O.page.locator('#projectsList .project-row', { hasText: 'Private deck (reviewed)' }).first().locator('[data-action="cloud-revision"]').click();
  await O.page.waitForFunction(() => /Production · from Private deck \(reviewed\)/.test(document.getElementById('projectsList').textContent));
  assert.equal((await serverProject(id)).version, 2, 'sales design untouched');
  // estimator: sees it, opens it view-only; Save offers a copy
  const E = await computer(); await signIn(E.page, eve); await openProjectsList(E.page);
  await E.page.locator('#projectsList [data-cloud="scope-all"]').click(); await E.page.waitForTimeout(300);
  await E.page.locator('#projectsList .project-row', { hasText: 'Private deck (reviewed)' }).filter({ hasNotText: '— production' }).first().locator('[data-action="project-open"]').click(); await settle(E.page);
  assert.equal((await cloudState(E.page)).readOnly, true);
  assert.match(await E.page.locator('#saveStatus').innerText(), /View only/);
  await rename(E.page, 'Estimator idea');
  assert.equal((await serverProject(id)).name, 'Private deck (reviewed)', 'view only: nothing saved over James\'s design');
  await E.page.locator('#saveBtn').click();
  assert.match(await E.page.locator('#cloudDialog').innerText(), /View only[\s\S]*Save your changes as your own copy/);
  await E.page.locator('#cloudDialogButtons button', { hasText: 'Save as my copy' }).click();
  await E.page.waitForFunction(() => window.AOSDeckStudioTest.cloud().readOnly === false && window.AOSDeckStudioTest.cloud().status === 'saved');
  assert.equal((await serverProject((await cloudState(E.page)).projectId)).owner_id, eve.id);
  for (const c of [J, S, O, E]) { assert.deepEqual(c.errors, []); await c.ctx.close(); }
});

test('offline: work is kept on this computer with a clear status and uploads by itself when the connection returns', async () => {
  const A = await computer(); await signIn(A.page, james);
  await openDesign(A.page, DECK('Cabin deck')); await waitSaved(A.page);
  const id = (await cloudState(A.page)).projectId;
  fake.setOffline(true);
  await rename(A.page, 'Cabin deck – offline edit');
  await A.page.waitForFunction(() => window.AOSDeckStudioTest.cloud().status === 'offline', null, { timeout: 15000 });
  assert.match(await A.page.locator('#saveStatus').innerText(), /Offline — saved on this computer/);
  assert.equal((await cloudState(A.page)).outbox, 1);
  assert.equal((await serverProject(id)).name, 'Cabin deck');
  fake.setOffline(false);
  await A.page.evaluate(() => window.dispatchEvent(new Event('online')));
  await A.page.waitForFunction(() => window.AOSDeckStudioTest.cloud().outbox === 0 && window.AOSDeckStudioTest.cloud().status === 'saved', null, { timeout: 15000 });
  assert.equal((await serverProject(id)).name, 'Cabin deck – offline edit');
  await A.ctx.close();
});

test('history and recovery: every save is a version; restore brings an old one back as a new version; deleted projects can be restored', async () => {
  const A = await computer(); await signIn(A.page, james);
  await openDesign(A.page, DECK('Hist deck')); await waitSaved(A.page);
  const id = (await cloudState(A.page)).projectId;
  await rename(A.page, 'Hist deck v2'); await A.page.locator('#saveBtn').click(); await A.page.waitForFunction(() => window.AOSDeckStudioTest.cloud().version >= 2);
  await openProjectsList(A.page);
  await A.page.locator('#projectsList .project-row', { hasText: 'Hist deck v2' }).locator('[data-action="cloud-history"]').click();
  await A.page.waitForFunction(() => /History of/.test(document.getElementById('projectsList').textContent));
  assert.match(await A.page.locator('#projectsList').innerText(), /Version 1 · Created[\s\S]*/);
  await A.page.locator('#projectsList [data-version="1"] [data-action="cloud-restore-version"]').click();
  await A.page.waitForFunction(() => window.AOSDeckStudioTest.intent()?.project === 'Hist deck');
  const v = await versions(id);
  assert.deepEqual(v.at(-1)[1], 'restore'); assert.ok(v.length >= 3, 'nothing erased');
  // delete -> Recently deleted -> restore
  await openDesign(A.page, DECK('Other deck')); await waitSaved(A.page);
  await openProjectsList(A.page);
  const row = A.page.locator('#projectsList .project-row', { hasText: 'Hist deck' }).first();
  await row.locator('[data-action="project-delete"]').click();
  await A.page.locator('#projectsList [data-action="project-delete-yes"]').click(); await A.page.waitForTimeout(300);
  assert.ok((await serverProject(id)).deleted_at, 'soft-deleted, not erased');
  await A.page.locator('#projectsList [data-cloud="view-deleted"]').click(); await A.page.waitForTimeout(300);
  await A.page.locator('#projectsList .project-row', { hasText: 'Hist deck' }).locator('[data-action="cloud-undelete"]').click(); await A.page.waitForTimeout(300);
  assert.equal((await serverProject(id)).deleted_at, null);
  assert.deepEqual(A.errors, []); await A.ctx.close();
});

test('existing work: projects saved in this browser before sign-in are offered for upload once and kept locally; old files still open', async () => {
  const old = { 'p-old1': { id: 'p-old1', name: 'Garage deck', created: '2026-11-02T10:00:00Z', updated: '2026-11-02T11:00:00Z', app: 'AOS Deck Studio', appVersion: '5.2', areaSqFt: 160, design: DECK('Garage deck', 10) } };
  const A = await computer(old); await signIn(A.page, james);
  assert.equal((await cloudState(A.page)).localCount, 1);
  await openProjectsList(A.page);
  assert.match(await A.page.locator('#projectsList').innerText(), /One-time import \(optional\)\. 1 older project saved in this browser before sign-in is not in AOS cloud yet\. New and opened projects already save to AOS cloud automatically\./);
  await A.page.locator('#projectsList [data-cloud="upload-local"]').click();
  await A.page.waitForFunction(() => /Garage deck/.test(document.getElementById('projectsList').textContent) && !/not in AOS cloud yet/.test(document.getElementById('projectsList').textContent));
  const r = (await fake.db.query("select id, legacy_id, owner_id from public.deck_projects where legacy_id = 'p-old1'")).rows;
  assert.equal(r.length, 1); assert.equal(r[0].owner_id, james.id);
  const local = await A.page.evaluate(() => JSON.parse(localStorage.getItem('aosDeckStudio.projects.v1')));
  assert.equal(local['p-old1'].cloudId, r[0].id, 'the browser copy is kept and remembered as uploaded');
  // a V5.0-era design file opens and saves to the cloud as a new project
  const f = path.join(os.tmpdir(), `aos-cloud-old-${Date.now()}.json`);
  fs.writeFileSync(f, JSON.stringify({ app: 'AOS Deck Studio', version: '5.0', design: { project: 'V5 file deck', shape: 'rectangle', width: 12, depth: 10, height: 3 } }));
  await A.page.keyboard.press('Escape');
  await A.page.locator('#fileInput').setInputFiles(f); await settle(A.page); await waitSaved(A.page);
  assert.equal((await serverProject((await cloudState(A.page)).projectId)).name, 'V5 file deck');
  assert.deepEqual(A.errors, []); await A.ctx.close();
});

test('team: the owner creates a login (no email needed); the person sets their own password at first sign-in; access can be removed', async () => {
  const O = await computer(); await signIn(O.page, owner);
  await O.page.locator('#accountBtn').click();
  await O.page.locator('#cloudDialog [data-cloud="team"]').click();
  await O.page.waitForFunction(() => /Team and logins/.test(document.getElementById('cloudDialog').textContent) && /james@aos.example/.test(document.getElementById('cloudDialog').textContent));
  await O.page.locator('#teamName').fill('Nora Newhire'); await O.page.locator('#teamEmail').fill('nora@aos.example');
  await O.page.locator('#teamPw').fill('temporary-pass-77');
  await O.page.locator('#cloudDialog [data-cloud="team-add"]').click();
  await O.page.waitForFunction(() => /Login created for nora@aos.example/.test(document.getElementById('cloudDialog').textContent));
  // Nora's first sign-in: she must choose her own password, then she is in as Sales
  const N = await computer(); await signIn(N.page, { email: 'nora@aos.example' }, 'temporary-pass-77');
  assert.equal((await cloudState(N.page)).gate, 'newpassword');
  await N.page.locator('#cloudPw1').fill('nora-own-password'); await N.page.locator('#cloudPw2').fill('nora-own-password');
  await N.page.locator('#cloudNewPw button[type=submit]').click();
  await N.page.waitForFunction(() => window.AOSDeckStudioTest.cloud().mode === 'cloud');
  assert.equal((await cloudState(N.page)).me.role, 'sales');
  // sales cannot open the Team panel
  await N.page.locator('#accountBtn').click();
  assert.equal(await N.page.locator('#cloudDialog [data-cloud="team"]').count(), 0);
  await N.page.keyboard.press('Escape');
  // the owner removes Nora's access: her next start shows "No Deck Studio access yet"
  await O.page.locator('#cloudDialog .team-row', { hasText: 'nora@aos.example' }).locator('input[type=checkbox]').uncheck();
  await O.page.waitForTimeout(400);
  await N.page.reload(); await N.page.waitForFunction(() => window.AOSDeckStudioTest.cloud().gate && window.AOSDeckStudioTest.cloud().gate !== 'loading');
  assert.equal((await cloudState(N.page)).gate, 'noaccess');
  // the owner cannot remove their own access
  assert.ok(await O.page.locator('#cloudDialog .team-row', { hasText: 'andrew@aos.example' }).locator('input[type=checkbox]').isDisabled());
  assert.deepEqual([...O.errors, ...N.errors], []); await O.ctx.close(); await N.ctx.close();
});

test('sign out, and working without the cloud: "this computer only" keeps the old behaviour; signing out returns to the sign-in screen', async () => {
  const A = await computer();
  await A.page.locator('#cloudGate [data-cloud="local"]').click();
  assert.equal((await cloudState(A.page)).mode, 'local');
  await openDesign(A.page, DECK('Field visit deck'));
  await A.page.waitForFunction(() => window.AOSDeckStudioTest.cloud().status === 'saved');
  assert.equal((await cloudState(A.page)).where, 'browser');
  assert.equal((await fake.db.query("select count(*)::int n from public.deck_projects where name = 'Field visit deck'")).rows[0].n, 0, 'not uploaded without sign-in');
  // later, sign in on the same computer: the field-visit project is offered for upload
  await A.page.locator('#accountBtn').click();
  await signIn(A.page, james);
  assert.ok((await cloudState(A.page)).localCount >= 1);
  await A.page.locator('#accountBtn').click(); await A.page.locator('#cloudDialog [data-cloud="signout"]').click();
  await A.page.waitForFunction(() => window.AOSDeckStudioTest.cloud().gate === 'signin');
  assert.equal(await A.page.evaluate(() => window.AOSDeckStudioTest.intent()), null, 'the open project is closed on sign-out');
  assert.deepEqual(A.errors, []); await A.ctx.close();
});

test('backup and restore: the owner downloads every project (with history) in one file; restore puts back only what is missing', async () => {
  const J = await computer(); await signIn(J.page, james);
  await openDesign(J.page, DECK('Backup Smith deck', 18)); await waitSaved(J.page);
  const jid = (await cloudState(J.page)).projectId;
  const O = await computer(); await signIn(O.page, owner);
  await O.page.locator('#accountBtn').click();
  assert.match(await O.page.locator('#cloudDialog').innerText(), /Back up all AOS projects[\s\S]*Restore from a backup file[\s\S]*No backup downloaded on this computer yet/);
  const [dl] = await Promise.all([O.page.waitForEvent('download'), O.page.locator('#cloudDialog [data-cloud="backup"]').click()]);
  assert.match(dl.suggestedFilename(), /^AOS_Deck_Studio_backup_\d{4}-\d{2}-\d{2}\.json$/);
  const file = path.join(os.tmpdir(), `aos-backup-${Date.now()}.json`); await dl.saveAs(file);
  const backup = JSON.parse(fs.readFileSync(file, 'utf8'));
  const total = (await fake.db.query('select count(*)::int n from public.deck_projects')).rows[0].n;
  assert.equal(backup.kind, 'backup'); assert.equal(backup.projects.length, total, 'every AOS project, including other people\'s and deleted ones');
  const mine = backup.projects.find((p) => p.id === jid);
  assert.deepEqual([mine.name, mine.owner, mine.design.width], ['Backup Smith deck', 'James', 18]);
  assert.ok(mine.history.length >= 1 && mine.history.every((v) => v.design && v.version), 'history travels with the backup');
  await O.page.locator('#accountBtn').click();
  assert.match(await O.page.locator('#cloudDialog').innerText(), /Last backup from this computer: today/);
  await O.page.locator('#cloudDialog [data-cloud="cancel"], #cloudDialog button:has-text("Close")').first().click();

  // Disaster: James's project disappears from the cloud. Restoring the backup brings back exactly that one.
  await fake.db.query('delete from public.deck_projects where id = $1', [jid]);
  const [chooser] = await Promise.all([O.page.waitForEvent('filechooser'), O.page.evaluate(() => { document.getElementById('accountBtn').click(); })
    .then(() => O.page.locator('#cloudDialog [data-cloud="restore"]').click())]);
  await chooser.setFiles(file);
  await O.page.waitForFunction(() => /Restored 1 project\./.test(document.getElementById('toast')?.textContent || ''), null, { timeout: 15000 });
  if (total > 1) assert.match(await O.page.locator('#toast').innerText(), new RegExp(`Restored 1 project\\. ${total - 1} already in AOS cloud and left as they are`));
  const back = (await fake.db.query("select name, design from public.deck_projects where legacy_id = $1", [`backup:${jid}`])).rows;
  assert.equal(back.length, 1); assert.deepEqual([back[0].name, back[0].design.width], ['Backup Smith deck', 18]);
  // Restoring the same file again adds nothing
  const n = (await fake.db.query('select count(*)::int n from public.deck_projects')).rows[0].n;
  assert.deepEqual(await O.page.evaluate((t) => window.AOSDeckStudioTest.restoreBackup(t), fs.readFileSync(file, 'utf8')), { restored: 0, kept: total, failed: 0 });
  assert.equal((await fake.db.query('select count(*)::int n from public.deck_projects')).rows[0].n, n);
  // A single deck file is not a backup
  assert.deepEqual(await O.page.evaluate(() => window.AOSDeckStudioTest.restoreBackup(JSON.stringify({ width: 12, depth: 10 }))), { restored: 0, kept: 0, failed: 0 });
  assert.deepEqual([...J.errors, ...O.errors], []); fs.rmSync(file, { force: true }); await J.ctx.close(); await O.ctx.close();
});

test('safety: an automated test browser never connects to the real AOS cloud; the app works as before (this computer only)', async () => {
  const ctx = await h.browser.newContext(), page = await ctx.newPage();
  const hits = []; page.on('request', (r) => { if (/supabase\.co/.test(r.url())) hits.push(r.url()); });
  await page.goto(APP); await page.waitForFunction(() => window.AOSDeckStudioTest);
  const c = await cloudState(page);
  assert.equal(c.on, false); assert.ok(!(await page.locator('#cloudGate').isVisible().catch(() => false)));
  assert.deepEqual(hits, []);
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /url: 'https:\/\/doavvefoasyqktvcxkfx\.supabase\.co', key: 'sb_publishable_/, 'the real build is connected to the aos-deck-studio project with its public key');
  await ctx.close();
});

test('clear saving: the header says "Saved to AOS cloud"; sign-in says saving is automatic; import and backup are marked optional; the build is labelled', async () => {
  const old = { 'p-old2': { id: 'p-old2', name: 'Porch deck', created: '2026-11-02T10:00:00Z', updated: '2026-11-02T11:00:00Z', app: 'AOS Deck Studio', appVersion: '5.2', areaSqFt: 100, design: DECK('Porch deck', 10) } };
  const A = await computer(old); await signIn(A.page, owner);
  assert.match(await A.page.locator('#toast').innerText(), /Your work saves to AOS cloud automatically\. Optional: 1 older project from before sign-in is still only in this browser; import it once from Projects\./);
  await openDesign(A.page, DECK('Status deck', 14)); await waitSaved(A.page);
  const st = A.page.locator('#saveStatus');
  assert.match(await st.innerText(), /^· Saved to AOS cloud \d{1,2}:\d{2}/);
  assert.match(await st.getAttribute('title'), /Changes save automatically; there is nothing else to do\./);
  if (process.env.AOS_SHOTS) await A.page.screenshot({ path: path.join(process.env.AOS_SHOTS, 'desktop-status.png'), clip: { x: 0, y: 0, width: 1440, height: 70 } });
  await A.page.locator('#accountBtn').click();
  const menu = await A.page.locator('#cloudDialog').innerText();
  assert.match(menu, /Back up all AOS projects \(optional download\)/);
  assert.match(menu, /Projects save to AOS cloud automatically\. A backup is an extra copy for your own files\./);
  assert.match(menu, /Deck Studio version 5\.3-cloud1/);
  assert.deepEqual(A.errors, []); await A.ctx.close();
});

test('clear saving on a phone: "Saved to AOS cloud" fits the header without pushing the plan name off screen', async () => {
  const A = await computer(); await A.page.setViewportSize({ width: 390, height: 844 });
  await signIn(A.page, james); await openDesign(A.page, DECK('Phone status deck', 12)); await waitSaved(A.page);
  const box = await A.page.evaluate(() => { const r = (id) => document.getElementById(id).getBoundingClientRect(); return { st: r('saveStatus'), name: r('projectName'), vw: innerWidth, sw: document.documentElement.scrollWidth }; });
  assert.ok(box.st.right <= box.vw + 0.5 && box.name.right <= box.vw + 0.5 && box.sw <= box.vw + 1, JSON.stringify(box));
  assert.equal(await A.page.locator('#accountBtn').getAttribute('data-save'), 'saved', 'on a phone the account button carries the save status');
  assert.match(await A.page.locator('#accountBtn').getAttribute('aria-label'), /This project: Saved to AOS cloud \d/);
  const brand = await A.page.evaluate(() => { const vis = [...document.querySelectorAll('.brand *')].filter((e) => e.getBoundingClientRect().width > 0 && getComputedStyle(e).visibility !== 'hidden'); const a = document.getElementById('accountBtn').getBoundingClientRect(); return { brandRight: Math.max(...vis.map((e) => e.getBoundingClientRect().right)), acctLeft: a.left }; });
  assert.ok(brand.acctLeft >= brand.brandRight - 1, `the account button does not cover the logo: ${JSON.stringify(brand)}`);
  if (process.env.AOS_SHOTS) await A.page.screenshot({ path: path.join(process.env.AOS_SHOTS, 'phone-status.png'), clip: { x: 0, y: 0, width: 390, height: 70 } });
  await A.page.locator('#accountBtn').click();
  assert.match(await A.page.locator('#cloudDialog').innerText(), /This project: Saved to AOS cloud \d/);
  await A.ctx.close();
});
