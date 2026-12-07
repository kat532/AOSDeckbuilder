'use strict';
// Deck Studio cloud storage: the database rules themselves (owner request, 7 Dec 2026). Runs the real migration on real
// Postgres (PGlite) with row-level security enforced, signed in as different AOS staff.
const test = require('node:test');
const assert = require('node:assert/strict');
const { makeDb, addUser, as, rpc } = require('./cloud/db');

const D = (name = 'Smith deck', w = 16) => ({ project: name, shape: 'rectangle', width: w, depth: 12, height: 4 });
const code = async (p) => { try { await p; } catch (e) { return e.code || e.message; } return 'no error'; };

let db, owner, james, sue, est, viewer, inactive;
test.before(async () => {
  db = await makeDb();
  owner = await addUser(db, { email: 'Andrew@aos.example', name: 'Andrew', role: 'owner' });
  james = await addUser(db, { email: 'james@aos.example', name: 'James', role: 'sales' });
  sue = await addUser(db, { email: 'sue@aos.example', name: 'Sue', role: 'sales' });
  est = await addUser(db, { email: 'eve@aos.example', name: 'Eve', role: 'estimator' });
  viewer = await addUser(db, { email: 'vic@aos.example', name: 'Vic', role: 'viewer' });
  inactive = await addUser(db, { email: 'new@aos.example', name: 'New person', role: null });
});

test('whoami: roles map to what each person may do in Deck Studio', async () => {
  const w = async (u) => { const r = await rpc(db, u, 'deck_whoami'); return [r.role, r.can_design, r.sees_all, r.edits_all, r.manages_staff]; };
  assert.deepEqual(await w(owner), ['owner', true, true, true, true]);
  assert.deepEqual(await w(james), ['sales', true, false, false, false]);
  assert.deepEqual(await w(est), ['estimator', true, true, false, false]);
  assert.deepEqual(await w(viewer), ['viewer', false, false, false, false]);
  assert.deepEqual(await w(inactive), ['viewer', false, false, false, false]);
  assert.equal((await rpc(db, james, 'deck_whoami')).email, 'james@aos.example');
});

test('sales: create, list, open and save own projects; other sales reps cannot see them; the owner sees and edits all', async () => {
  const a = await rpc(db, james, 'deck_save_project', { p_id: null, p_base_version: 0, p_name: 'Smith deck', p_design: D(), p_meta: { areaSqFt: 192 }, p_save: 'manual', p_customer_name: 'Pat Smith' });
  assert.equal(a.version, 1);
  const mine = await rpc(db, james, 'deck_list_projects', { p_scope: 'mine' });
  assert.ok(mine.some((r) => r.id === a.id && r.name === 'Smith deck' && r.customer_name === 'Pat Smith' && Number(r.area_sq_ft) === 192));
  assert.ok(!(await rpc(db, sue, 'deck_list_projects', { p_scope: 'all' })).some((r) => r.id === a.id), 'another rep cannot list it');
  assert.equal(await code(rpc(db, sue, 'deck_get_project', { p_id: a.id })), 'DS404', 'another rep cannot open it');
  assert.equal(await code(rpc(db, sue, 'deck_save_project', { p_id: a.id, p_base_version: 1, p_name: 'x', p_design: D('x') })), 'DS404');
  // the owner sees it with James's name and can edit it
  const all = await rpc(db, owner, 'deck_list_projects', { p_scope: 'all' });
  assert.equal(all.find((r) => r.id === a.id).owner_name, 'James');
  const g = await rpc(db, owner, 'deck_get_project', { p_id: a.id });
  assert.deepEqual([g.name, g.can_edit, g.design.width], ['Smith deck', true, 16]);
  const s = await rpc(db, owner, 'deck_save_project', { p_id: a.id, p_base_version: 1, p_name: 'Smith deck', p_design: D('Smith deck', 18), p_save: 'manual' });
  assert.equal(s.version, 2);
  const back = await rpc(db, james, 'deck_get_project', { p_id: a.id });
  assert.deepEqual([back.design.width, back.version, back.owner_id], [18, 2, james.id], 'James reopens the owner\'s edit; still his project');
  // the estimator sees everything but edits only their own
  assert.equal((await rpc(db, est, 'deck_get_project', { p_id: a.id })).can_edit, false);
  assert.equal(await code(rpc(db, est, 'deck_save_project', { p_id: a.id, p_base_version: 2, p_name: 'x', p_design: D('x') })), 'DS403');
});

test('no access: viewers, people not yet given access and signed-out visitors can do nothing', async () => {
  for (const u of [viewer, inactive]) {
    assert.equal(await code(rpc(db, u, 'deck_save_project', { p_id: null, p_base_version: 0, p_name: 'x', p_design: D('x') })), 'DS403');
    assert.equal((await rpc(db, u, 'deck_list_projects', { p_scope: 'all' })).length, 0);
  }
  assert.equal(await code(rpc(db, null, 'deck_list_projects', { p_scope: 'all' })), '42501', 'anon: permission denied');
  assert.equal(await code(rpc(db, null, 'deck_whoami')), '42501');
  assert.equal(await code(as(db, null, (tx) => tx.query('select * from public.deck_projects'))), '42501');
});

test('no lost work: a save based on an older version is refused (DS409) and says who changed it; nothing is overwritten', async () => {
  const a = await rpc(db, james, 'deck_save_project', { p_id: null, p_base_version: 0, p_name: 'Lake deck', p_design: D('Lake deck') });
  await rpc(db, james, 'deck_save_project', { p_id: a.id, p_base_version: 1, p_name: 'Lake deck', p_design: D('Lake deck', 20) }); // computer A
  let err = null; try { await rpc(db, owner, 'deck_save_project', { p_id: a.id, p_base_version: 1, p_name: 'Lake deck', p_design: D('Lake deck', 10) }); } catch (e) { err = e; } // computer B, stale
  assert.equal(err.code, 'DS409');
  assert.deepEqual(JSON.parse(err.detail).version, 2); assert.equal(JSON.parse(err.detail).updated_by, 'James');
  assert.equal((await rpc(db, james, 'deck_get_project', { p_id: a.id })).design.width, 20, 'the newer save is untouched');
});

test('history: create, every manual save, autosave checkpoints at most every 10 minutes; restore makes a new version', async () => {
  const a = await rpc(db, james, 'deck_save_project', { p_id: null, p_base_version: 0, p_name: 'Hist', p_design: D('Hist', 10) });
  let v = 1;
  for (const w of [11, 12, 13]) v = (await rpc(db, james, 'deck_save_project', { p_id: a.id, p_base_version: v, p_name: 'Hist', p_design: D('Hist', w), p_save: 'auto' })).version;
  assert.equal(v, 4);
  let h = await rpc(db, james, 'deck_list_versions', { p_id: a.id });
  assert.deepEqual(h.map((x) => [x.version, x.save_kind]), [[1, 'create']], 'autosaves within 10 minutes of a checkpoint add no history row');
  await db.query("update public.deck_project_versions set saved_at = now() - interval '11 minutes' where project_id = $1", [a.id]);
  v = (await rpc(db, james, 'deck_save_project', { p_id: a.id, p_base_version: v, p_name: 'Hist', p_design: D('Hist', 14), p_save: 'auto' })).version;
  v = (await rpc(db, james, 'deck_save_project', { p_id: a.id, p_base_version: v, p_name: 'Hist v2', p_design: D('Hist v2', 15), p_save: 'manual' })).version;
  h = await rpc(db, james, 'deck_list_versions', { p_id: a.id });
  assert.deepEqual(h.map((x) => [x.version, x.save_kind, x.saved_by_name]), [[6, 'manual', 'James'], [5, 'auto', 'James'], [1, 'create', 'James']]);
  assert.equal((await rpc(db, james, 'deck_get_version', { p_id: a.id, p_version: 1 })).design.width, 10);
  const r = await rpc(db, james, 'deck_restore_version', { p_id: a.id, p_version: 1, p_base_version: v });
  assert.deepEqual([r.version, r.restored_from], [7, 1]);
  const now = await rpc(db, james, 'deck_get_project', { p_id: a.id });
  assert.deepEqual([now.design.width, now.name], [10, 'Hist']);
  assert.equal((await rpc(db, james, 'deck_list_versions', { p_id: a.id }))[0].save_kind, 'restore');
  assert.equal((await rpc(db, james, 'deck_list_versions', { p_id: a.id })).length, 4, 'nothing removed from history');
});

test('history cannot be rewritten or erased; projects cannot be hard-deleted; the version and authorship cannot be faked', async () => {
  const a = await rpc(db, james, 'deck_save_project', { p_id: null, p_base_version: 0, p_name: 'Guard', p_design: D('Guard') });
  const upd = await code(as(db, james, (tx) => tx.query("update public.deck_project_versions set name = 'hacked' where project_id = $1", [a.id])));
  const del = await code(as(db, owner, (tx) => tx.query('delete from public.deck_project_versions where project_id = $1', [a.id])));
  const delp = await code(as(db, owner, (tx) => tx.query('delete from public.deck_projects where id = $1', [a.id])));
  assert.equal(upd, '42501'); assert.equal(del, '42501'); assert.equal(delp, '42501');
  assert.equal((await rpc(db, owner, 'deck_list_versions', { p_id: a.id }))[0].name, 'Guard');
  // a direct table write still bumps the version and records the editor; created_by / kind cannot be rewritten
  await as(db, james, (tx) => tx.query("update public.deck_projects set version = 99, created_by = $2, kind = 'production', name = 'Guard 2' where id = $1", [a.id, owner.id]));
  const row = (await db.query('select version, created_by, kind, updated_by, name from public.deck_projects where id = $1', [a.id])).rows[0];
  assert.deepEqual([row.version, row.created_by, row.kind, row.updated_by, row.name], [2, james.id, 'sales', james.id, 'Guard 2']);
  // sales cannot hand a project to someone else; the owner can
  assert.equal(await code(as(db, james, (tx) => tx.query('update public.deck_projects set owner_id = $2 where id = $1', [a.id, sue.id]))), '42501');
  await as(db, owner, (tx) => tx.query('update public.deck_projects set owner_id = $2 where id = $1', [a.id, sue.id]));
  assert.ok((await rpc(db, sue, 'deck_list_projects', { p_scope: 'mine' })).some((r) => r.id === a.id));
  // nobody can write history in someone else's name
  assert.equal(await code(as(db, sue, (tx) => tx.query("insert into public.deck_project_versions (project_id, version, name, design, save_kind, saved_by) values ($1, 50, 'x', '{}', 'manual', $2)", [a.id, james.id]))), '42501');
});

test('Recently deleted: delete hides a project, it can be restored, and it cannot be saved while deleted', async () => {
  const a = await rpc(db, james, 'deck_save_project', { p_id: null, p_base_version: 0, p_name: 'Bin', p_design: D('Bin') });
  const d = await rpc(db, james, 'deck_set_deleted', { p_id: a.id, p_deleted: true });
  assert.ok(d.deleted_at);
  assert.ok(!(await rpc(db, james, 'deck_list_projects', { p_scope: 'mine' })).some((r) => r.id === a.id));
  assert.ok((await rpc(db, james, 'deck_list_projects', { p_scope: 'mine', p_deleted: true })).some((r) => r.id === a.id));
  assert.equal(await code(rpc(db, james, 'deck_save_project', { p_id: a.id, p_base_version: d.version, p_name: 'Bin', p_design: D('Bin') })), 'DS410');
  await rpc(db, james, 'deck_set_deleted', { p_id: a.id, p_deleted: false });
  assert.ok((await rpc(db, james, 'deck_list_projects', { p_scope: 'mine' })).some((r) => r.id === a.id));
  assert.equal(await code(rpc(db, sue, 'deck_set_deleted', { p_id: a.id, p_deleted: true })), 'DS403', 'another rep cannot delete it');
});

test('production revision: owner or estimator copies a sales design into a linked production project; the sales design is untouched', async () => {
  const a = await rpc(db, james, 'deck_save_project', { p_id: null, p_base_version: 0, p_name: 'Oak deck', p_design: D('Oak deck', 22), p_customer_name: 'Oak family' });
  const before = await rpc(db, james, 'deck_get_project', { p_id: a.id });
  assert.equal(await code(rpc(db, james, 'deck_create_revision', { p_source: a.id })), 'DS403', 'sales cannot');
  const r = await rpc(db, owner, 'deck_create_revision', { p_source: a.id });
  assert.equal(r.name, 'Oak deck — production');
  const p = await rpc(db, owner, 'deck_get_project', { p_id: r.id });
  assert.deepEqual([p.kind, p.parent_id, p.owner_id, p.customer_name, p.design.width, p.design.project], ['production', a.id, owner.id, 'Oak family', 22, 'Oak deck — production']);
  await rpc(db, owner, 'deck_save_project', { p_id: r.id, p_base_version: 1, p_name: p.name, p_design: { ...p.design, width: 24 }, p_save: 'manual' });
  const after = await rpc(db, james, 'deck_get_project', { p_id: a.id });
  assert.deepEqual([after.version, after.design.width], [before.version, 22], 'the sales design is unchanged');
  assert.ok(!(await rpc(db, james, 'deck_list_projects', { p_scope: 'all' })).some((x) => x.id === r.id), 'the production copy is the owner\'s, not visible to sales');
  const list = await rpc(db, owner, 'deck_list_projects', { p_scope: 'all' });
  assert.equal(list.find((x) => x.id === r.id).parent_name, 'Oak deck');
  assert.equal((await rpc(db, est, 'deck_create_revision', { p_source: a.id })).name, 'Oak deck — production');
});

test('uploading browser projects: the same browser project is uploaded once per person', async () => {
  const u1 = await rpc(db, james, 'deck_save_project', { p_id: null, p_base_version: 0, p_name: 'Old', p_design: D('Old'), p_save: 'upload', p_legacy_id: 'p-abc123' });
  const u2 = await rpc(db, james, 'deck_save_project', { p_id: null, p_base_version: 0, p_name: 'Old', p_design: D('Old'), p_save: 'upload', p_legacy_id: 'p-abc123' });
  assert.equal(u2.id, u1.id); assert.equal(u2.existing, true);
  assert.equal((await rpc(db, james, 'deck_list_versions', { p_id: u1.id }))[0].save_kind, 'upload');
  const u3 = await rpc(db, sue, 'deck_save_project', { p_id: null, p_base_version: 0, p_name: 'Old', p_design: D('Old'), p_save: 'upload', p_legacy_id: 'p-abc123' });
  assert.notEqual(u3.id, u1.id, 'a different person uploading the same browser id gets their own copy');
});

test('team: only the owner lists staff and sets roles; new sign-ups have no access until given it; the owner cannot lock themselves out', async () => {
  assert.equal(await code(rpc(db, james, 'deck_staff_list')), 'DS403');
  assert.equal(await code(rpc(db, james, 'deck_staff_set', { p_user: inactive.id, p_role: 'sales', p_active: true })), 'DS403');
  const team = await rpc(db, owner, 'deck_staff_list');
  assert.deepEqual(team.find((t) => t.user_id === inactive.id) && [team.find((t) => t.user_id === inactive.id).email, team.find((t) => t.user_id === inactive.id).active], ['new@aos.example', false]);
  await rpc(db, owner, 'deck_staff_set', { p_user: inactive.id, p_role: 'sales', p_active: true });
  assert.equal((await rpc(db, inactive, 'deck_whoami')).can_design, true, 'now a sales rep');
  assert.ok((await rpc(db, inactive, 'deck_save_project', { p_id: null, p_base_version: 0, p_name: 'First', p_design: D('First') })).id);
  assert.equal(await code(rpc(db, owner, 'deck_staff_set', { p_user: owner.id, p_role: 'sales', p_active: true })), 'DS403');
  assert.equal(await code(rpc(db, owner, 'deck_staff_set', { p_user: owner.id, p_role: 'owner', p_active: false })), 'DS403');
  await rpc(db, owner, 'deck_staff_set', { p_user: inactive.id, p_role: 'sales', p_active: false });
  assert.equal((await rpc(db, inactive, 'deck_list_projects', { p_scope: 'mine' })).length, 0, 'access removed: their projects stay, but they cannot see them');
  assert.ok((await rpc(db, owner, 'deck_list_projects', { p_scope: 'all' })).some((r) => r.name === 'First'), 'the owner still has them');
});

test('input checks: oversized names are trimmed, empty names become "Untitled deck", a design must be an object', async () => {
  const a = await rpc(db, james, 'deck_save_project', { p_id: null, p_base_version: 0, p_name: '   ', p_design: D('') });
  assert.equal((await rpc(db, james, 'deck_get_project', { p_id: a.id })).name, 'Untitled deck');
  const b = await rpc(db, james, 'deck_save_project', { p_id: null, p_base_version: 0, p_name: 'x'.repeat(300), p_design: D('x') });
  assert.equal((await rpc(db, james, 'deck_get_project', { p_id: b.id })).name.length, 120);
  assert.equal(await code(rpc(db, james, 'deck_save_project', { p_id: null, p_base_version: 0, p_name: 'x', p_design: [1, 2] })), '22023');
});

test('the staff-login lookup is for the server only: signed-in staff and visitors cannot call it', async () => {
  assert.equal(await code(rpc(db, owner, 'deck_staff_find_user', { p_email: 'james@aos.example' })), '42501');
  assert.equal(await code(rpc(db, null, 'deck_staff_find_user', { p_email: 'james@aos.example' })), '42501');
  const r = await db.transaction(async (tx) => { await tx.exec('set local role service_role'); return tx.query("select public.deck_staff_find_user(' JAMES@aos.example ') id"); });
  assert.equal(r.rows[0].id, james.id);
});

test('names: staff see a colleague\'s name on "edited by" and "changed by" lines (name only); visitors see nothing', async () => {
  const a = await rpc(db, james, 'deck_save_project', { p_id: null, p_base_version: 0, p_name: 'Names', p_design: D('Names') });
  await rpc(db, owner, 'deck_save_project', { p_id: a.id, p_base_version: 1, p_name: 'Names', p_design: D('Names', 20) });
  const row = (await rpc(db, james, 'deck_list_projects', { p_scope: 'mine' })).find((r) => r.id === a.id);
  assert.equal(row.updated_by_name, 'Andrew');
  let err; try { await rpc(db, james, 'deck_save_project', { p_id: a.id, p_base_version: 1, p_name: 'Names', p_design: D('Names') }); } catch (e) { err = e; }
  assert.equal(JSON.parse(err.detail).updated_by, 'Andrew');
  assert.equal(await rpc(db, inactive, 'deck_staff_name', { p_user: owner.id }), null, 'someone without access learns nothing');
  assert.equal(await code(rpc(db, null, 'deck_staff_name', { p_user: owner.id })), '42501');
});

test('first-login setup codes: only the server can read or use them; each works once and expires after a day', async () => {
  await db.query("insert into public.deck_bootstrap (code, email, full_name, role) values ($1, 'first@aos.example', 'First', 'owner'), ($2, 'old@aos.example', 'Old', 'sales')", ['c'.repeat(40), 'o'.repeat(40)]);
  await db.query("update public.deck_bootstrap set created_at = now() - interval '2 days' where email = 'old@aos.example'");
  assert.equal(await code(as(db, owner, (tx) => tx.query('select * from public.deck_bootstrap'))), '42501');
  assert.equal(await code(rpc(db, owner, 'deck_bootstrap_consume', { p_code: 'c'.repeat(40) })), '42501');
  assert.equal(await code(rpc(db, null, 'deck_bootstrap_consume', { p_code: 'c'.repeat(40) })), '42501');
  const use = (c) => db.transaction(async (tx) => { await tx.exec('set local role service_role'); return (await tx.query('select public.deck_bootstrap_consume($1) b', [c])).rows[0].b; });
  assert.deepEqual(await use('c'.repeat(40)), { email: 'first@aos.example', full_name: 'First', role: 'owner' });
  assert.equal(await use('c'.repeat(40)), null, 'single use');
  assert.equal(await use('o'.repeat(40)), null, 'expired after a day');
  assert.equal(await code(db.query("insert into public.deck_bootstrap (code, email, full_name, role) values ('short', 'x', 'x', 'sales')")), '23514', 'codes are long');
});

test('staff base: a new login is an inactive viewer; an allowlisted owner email becomes an active owner when confirmed', async () => {
  await db.query("select public.deck_signup_permit('andrew@aoshomesolutions.com'), public.deck_signup_permit('stranger@example.com')");
  const r = await db.query("insert into auth.users (email, email_confirmed_at) values ('andrew@aoshomesolutions.com', null) returning id");
  const id = r.rows[0].id;
  let p = (await db.query('select role, active from public.staff_profiles where user_id = $1', [id])).rows[0];
  assert.deepEqual([p.role, p.active], ['viewer', false], 'unconfirmed: no access yet');
  await db.query('update auth.users set email_confirmed_at = now() where id = $1', [id]);
  p = (await db.query('select role, active from public.staff_profiles where user_id = $1', [id])).rows[0];
  assert.deepEqual([p.role, p.active], ['owner', true]);
  const s = await db.query("insert into auth.users (email, email_confirmed_at) values ('stranger@example.com', now()) returning id");
  p = (await db.query('select role, active from public.staff_profiles where user_id = $1', [s.rows[0].id])).rows[0];
  assert.deepEqual([p.role, p.active], ['viewer', false]);
  assert.equal(await code(as(db, james, (tx) => tx.query('select * from public.owner_allowlist'))), '42501', 'the allowlist is not readable from the app');
});

test('closed sign-ups: a login can only be created right after the staff function approves that email, once', async () => {
  const mk = (e) => db.query('insert into auth.users (email, email_confirmed_at) values ($1, now()) returning id', [e]);
  assert.equal(await code(mk('walk-in@example.com')), 'DS403', 'a public sign-up is refused');
  for (const who of [null, james, owner]) assert.equal(await code(rpc(db, who, 'deck_signup_permit', { p_email: 'walk-in@example.com' })), '42501', 'only the server can approve');
  assert.equal(await code(as(db, owner, (tx) => tx.query('select * from public.deck_signup_allow'))), '42501');
  await db.query("select public.deck_signup_permit(' Hired@AOS.example ')");
  assert.equal(await code(mk('hired@aos.example')), 'no error', 'approved email: created');
  await db.query("select public.deck_signup_permit('second@aos.example')");
  assert.equal(await code(mk('second@aos.example')), 'no error');
  assert.equal(await code(mk('Hired2@aos.example')), 'DS403', 'an approval is for one email only');
  assert.equal((await db.query('select count(*)::int n from public.deck_signup_allow')).rows[0].n, 0, 'approvals are used up');
  await db.query("select public.deck_signup_permit('late@aos.example')");
  await db.query("update public.deck_signup_allow set created_at = now() - interval '11 minutes'");
  assert.equal(await code(mk('late@aos.example')), 'DS403', 'an approval expires after 10 minutes');
});

test('backup: the owner exports every project (deleted ones and history included); sales export their own; visitors nothing', async () => {
  const a = await rpc(db, james, 'deck_save_project', { p_id: null, p_base_version: 0, p_name: 'Backup test', p_design: D('Backup test'), p_meta: {}, p_save: 'manual' });
  await rpc(db, james, 'deck_save_project', { p_id: a.id, p_base_version: a.version, p_name: 'Backup test', p_design: D('Backup test', 20), p_meta: {}, p_save: 'manual' });
  const all = await rpc(db, owner, 'deck_export_all', { p_history: true });
  const mine = await rpc(db, sue, 'deck_export_all', { p_history: false });
  const ids = (x) => x.projects.map((p) => p.id);
  const total = (await db.query('select count(*)::int n from public.deck_projects')).rows[0].n;
  assert.equal(all.projects.length, total, 'owner: every project, including deleted ones');
  const row = all.projects.find((p) => p.id === a.id);
  assert.equal(row.design.width, 20); assert.equal(row.owner_name, 'James');
  assert.deepEqual(row.history.map((h) => h.version), [1, 2]); assert.equal(row.history[0].design.width, 16);
  assert.ok(!ids(mine).includes(a.id), 'another salesperson does not get James\'s project');
  assert.ok(mine.projects.every((p) => p.history === null), 'history only when asked');
  assert.equal(await code(rpc(db, null, 'deck_export_all', {})), '42501');
  assert.equal((await rpc(db, inactive, 'deck_export_all', {})).projects.length, 0);
  assert.equal(await rpc(db, null, 'deck_ping', {}), 'ok', 'the keep-awake check answers anyone, and reveals nothing');
});
