'use strict';
// AOS cloud: the staff-login rules (supabase/functions/deck-staff-admin/logic.js) and the build check that index.html
// carries the current cloud module and the pinned Supabase client.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { execFileSync } = require('child_process');
const { pathToFileURL } = require('url');

const ROOT = path.join(__dirname, '..');
const load = () => import(pathToFileURL(path.join(ROOT, 'supabase', 'functions', 'deck-staff-admin', 'logic.js')).href);

function deps({ manages = true, existing = [] } = {}) {
  const calls = [];
  return { calls, d: {
    caller: async (t) => (t === 'good' ? { id: 'owner-1', email: 'andrew@aos.example' } : null),
    whoami: async () => ({ manages_staff: manages }),
    findUserByEmail: async (e) => (existing.includes(e) ? { id: 'x' } : null),
    permitSignup: async (e) => { calls.push(['permit', e]); },
    createUser: async (u) => { calls.push(['create', u]); return { id: 'new-1' }; },
    setPassword: async (id, pw) => { calls.push(['password', id, pw]); },
    setProfile: async (id, p) => { calls.push(['profile', id, p]); },
  } };
}

test('staff logins: only a signed-in owner may create or reset; inputs are checked; owners cannot be created here', async () => {
  const { handle, passwordProblem } = await load();
  assert.equal((await handle({ token: '', body: {} }, deps().d)).status, 401);
  assert.equal((await handle({ token: 'expired', body: {} }, deps().d)).status, 401);
  assert.equal((await handle({ token: 'good', body: { action: 'create' } }, deps({ manages: false }).d)).status, 403);
  const ok = { action: 'create', email: ' James@AOS.example ', fullName: 'James', role: 'sales', password: 'cedar-maple-4821' };
  const a = deps(); const r = await handle({ token: 'good', body: ok }, a.d);
  assert.equal(r.status, 200); assert.equal(r.body.email, 'james@aos.example');
  assert.deepEqual(a.calls.map((c) => c[0]), ['permit', 'create', 'profile'], 'the email is approved just before its login is created');
  assert.deepEqual(a.calls[0][1], 'james@aos.example');
  assert.deepEqual(a.calls[2][2], { role: 'sales', active: true, fullName: 'James' });
  for (const [body, status, msg] of [
    [{ ...ok, email: 'nope' }, 400, /valid email/], [{ ...ok, fullName: ' ' }, 400, /name/], [{ ...ok, role: 'owner' }, 400, /Owners are added by AOS/],
    [{ ...ok, password: 'short' }, 400, /at least 10/], [{ ...ok, password: 'aaaaaaaaaaaa' }, 400, /less predictable/]]) {
    const out = await handle({ token: 'good', body }, deps().d);
    assert.equal(out.status, status); assert.match(out.body.error, msg);
  }
  assert.equal((await handle({ token: 'good', body: ok }, deps({ existing: ['james@aos.example'] }).d)).status, 409, 'no duplicate logins');
  const b = deps(); assert.equal((await handle({ token: 'good', body: { action: 'reset', userId: 'u-2', password: 'river-stone-1234' } }, b.d)).status, 200);
  assert.deepEqual(b.calls[0], ['password', 'u-2', 'river-stone-1234']);
  assert.equal((await handle({ token: 'good', body: { action: 'reset', userId: 'owner-1', password: 'river-stone-1234' } }, deps().d)).status, 400, 'own password is changed from the account menu');
  assert.equal((await handle({ token: 'good', body: { action: 'drop-tables' } }, deps().d)).status, 400);
  assert.equal(passwordProblem('x'.repeat(80)), 'Use at most 72 characters.');
});

test('first-login setup: a valid single-use code creates exactly the listed login; anything else is refused', async () => {
  const { handle } = await load();
  const mk = (row) => { const x = deps(); x.d.consumeBootstrap = async (c) => (c === 'k'.repeat(40) ? row : null); return x; };
  const row = { email: 'Andrew@AOSHomeSolutions.com', full_name: 'Andrew', role: 'owner' };
  let x = mk(row); let r = await handle({ token: '', body: { action: 'bootstrap', code: 'k'.repeat(40), password: 'cedar-maple-4821' } }, x.d);
  assert.equal(r.status, 200); assert.equal(r.body.email, 'andrew@aoshomesolutions.com');
  assert.deepEqual(x.calls.map((c) => c[0]), ['permit', 'create', 'profile']); assert.deepEqual(x.calls[2][2], { role: 'owner', active: true, fullName: 'Andrew' });
  for (const body of [{ action: 'bootstrap', code: 'short', password: 'cedar-maple-4821' }, { action: 'bootstrap', code: 'w'.repeat(40), password: 'cedar-maple-4821' }]) {
    x = mk(row); r = await handle({ token: '', body }, x.d); assert.equal(r.status, 403); assert.equal(x.calls.length, 0);
  }
  x = mk(row); r = await handle({ token: '', body: { action: 'bootstrap', code: 'k'.repeat(40), password: 'short' } }, x.d); assert.equal(r.status, 400); assert.equal(x.calls.length, 0);
});

test('build: index.html carries the current cloud module and the pinned, checksummed Supabase client; cloud is off until configured', () => {
  execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'build-cloud.js'), '--check'], { stdio: 'pipe' });
  const html = require('fs').readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.match(html, /@supabase\/supabase-js 2\.120\.0 \| MIT License/);
  assert.match(html, /const AOS_CLOUD_CONFIG = \{ url: '[^']*', key: '[^']*' \};/);
  assert.doesNotMatch(html, /sb_secret_[A-Za-z0-9]/);
});
