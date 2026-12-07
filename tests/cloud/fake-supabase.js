'use strict';
// A local stand-in for Supabase, for the browser tests. It speaks the same HTTP the official supabase-js client uses:
//   /auth/v1/token (password and refresh_token grants), /auth/v1/user (GET, PUT), /auth/v1/logout,
//   /rest/v1/rpc/<function> (runs the REAL Deck Studio SQL functions on PGlite, as the signed-in user, with RLS),
//   /functions/v1/deck-staff-admin (runs the REAL staff-login rules in supabase/functions/deck-staff-admin/logic.js).
// Test controls: offline mode (every request fails), request log, direct database access.
const http = require('http');
const crypto = require('crypto');
const path = require('path');
const { pathToFileURL } = require('url');
const { makeDb, addUser, rpc, ROOT } = require('./db');

const SECRET = 'fake-supabase-test-secret';
const b64u = (b) => Buffer.from(b).toString('base64url');
function sign(payload) {
  const h = b64u(JSON.stringify({ alg: 'HS256', typ: 'JWT' })), p = b64u(JSON.stringify(payload));
  return `${h}.${p}.${b64u(crypto.createHmac('sha256', SECRET).update(`${h}.${p}`).digest())}`;
}
function verify(tok) {
  const [h, p, s] = String(tok || '').split('.');
  if (!s || b64u(crypto.createHmac('sha256', SECRET).update(`${h}.${p}`).digest()) !== s) return null;
  const c = JSON.parse(Buffer.from(p, 'base64url').toString());
  return c.exp * 1000 > Date.now() ? c : null;
}

async function startFake({ tokenSeconds = 3600 } = {}) {
  const db = await makeDb();
  const logic = await import(pathToFileURL(path.join(ROOT, 'supabase', 'functions', 'deck-staff-admin', 'logic.js')).href);
  const refresh = new Map(); // refresh token -> user id
  const state = { offline: false, log: [], tokenSeconds };

  const userRow = async (id) => (await db.query('select id, email, raw_user_meta_data meta, created_at, last_sign_in_at from auth.users where id = $1', [id])).rows[0];
  const userJson = (u) => ({ id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, email_confirmed_at: new Date().toISOString(),
    app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: u.meta || {}, created_at: u.created_at, updated_at: new Date().toISOString() });
  async function session(id) {
    const u = await userRow(id), now = Math.floor(Date.now() / 1000), rt = crypto.randomBytes(16).toString('hex');
    refresh.set(rt, id);
    await db.query('update auth.users set last_sign_in_at = now() where id = $1', [id]);
    return { access_token: sign({ sub: id, email: u.email, role: 'authenticated', aud: 'authenticated', iat: now, exp: now + state.tokenSeconds, session_id: rt.slice(0, 8) }),
      token_type: 'bearer', expires_in: state.tokenSeconds, expires_at: now + state.tokenSeconds, refresh_token: rt, user: userJson(u) };
  }
  const caller = (req) => { const c = verify((req.headers.authorization || '').replace(/^Bearer\s+/i, '')); return c && c.sub ? { id: c.sub, email: c.email } : null; };

  const server = http.createServer(async (req, res) => {
    const send = (status, body) => {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, prefer, accept-profile, content-profile, x-supabase-api-version, x-retry-count',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS' });
      res.end(body === undefined ? '' : JSON.stringify(body));
    };
    if (req.method === 'OPTIONS') return send(204);
    const url = new URL(req.url, 'http://x');
    let raw = ''; for await (const ch of req) raw += ch;
    const body = raw ? JSON.parse(raw) : {};
    state.log.push({ method: req.method, path: url.pathname, user: caller(req)?.email || null, fn: url.pathname.split('/').pop() });
    if (state.offline) { req.socket.destroy(); return; }
    try {
      if (url.pathname === '/auth/v1/token') {
        const grant = url.searchParams.get('grant_type');
        if (grant === 'password') {
          const r = await db.query('select id, encrypted_password from auth.users where email = lower($1)', [String(body.email || '')]);
          if (!r.rows[0] || r.rows[0].encrypted_password !== body.password) return send(400, { code: 'invalid_credentials', error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
          return send(200, await session(r.rows[0].id));
        }
        if (grant === 'refresh_token') {
          const id = refresh.get(body.refresh_token);
          if (!id) return send(400, { code: 'refresh_token_not_found', error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token: Refresh Token Not Found' });
          refresh.delete(body.refresh_token);
          return send(200, await session(id));
        }
        return send(400, { msg: 'unsupported grant' });
      }
      if (url.pathname === '/auth/v1/user') {
        const me = caller(req); if (!me) return send(401, { code: 'bad_jwt', msg: 'invalid JWT' });
        if (req.method === 'PUT') {
          if (body.password) {
            const bad = logic.passwordProblem(body.password); if (bad) return send(422, { code: 'weak_password', msg: bad });
            await db.query('update auth.users set encrypted_password = $2 where id = $1', [me.id, body.password]);
          }
          if (body.data) await db.query('update auth.users set raw_user_meta_data = coalesce(raw_user_meta_data, \'{}\') || $2::jsonb where id = $1', [me.id, JSON.stringify(body.data)]);
        }
        return send(200, userJson(await userRow(me.id)));
      }
      if (url.pathname === '/auth/v1/logout') { for (const [k, v] of refresh) if (v === caller(req)?.id) refresh.delete(k); return send(204); }
      if (url.pathname.startsWith('/rest/v1/rpc/')) {
        const fn = url.pathname.slice('/rest/v1/rpc/'.length);
        if (!/^deck_[a-z_]+$/.test(fn)) return send(404, { code: 'PGRST202', message: 'function not found' });
        const me = caller(req);
        if ((req.headers.authorization || '').startsWith('Bearer ey') && !me) return send(401, { code: 'PGRST301', message: 'JWT expired' });
        try { return send(200, await rpc(db, me, fn, body)); }
        catch (e) { return send(e.code === '42501' ? (me ? 403 : 401) : 400, { code: e.code || 'XX000', message: e.message, details: e.detail || null, hint: null }); }
      }
      if (url.pathname === '/functions/v1/deck-staff-admin') {
        const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
        const deps = {
          caller: async (t) => { const c = verify(t); return c ? { id: c.sub, email: c.email } : null; },
          whoami: async (t) => { const c = verify(t); return c ? rpc(db, { id: c.sub, email: c.email }, 'deck_whoami') : null; },
          findUserByEmail: async (email) => { const r = await db.query('select id from auth.users where lower(email) = lower($1)', [email]); return r.rows[0] || null; },
          createUser: async ({ email, password, fullName }) => ({ id: (await db.query("insert into auth.users (email, encrypted_password, email_confirmed_at, raw_user_meta_data) values ($1, $2, now(), $3) returning id", [email, password, JSON.stringify({ full_name: fullName, must_change_password: true })])).rows[0].id }),
          setPassword: async (id, pw) => { await db.query("update auth.users set encrypted_password = $2, raw_user_meta_data = coalesce(raw_user_meta_data, '{}') || '{\"must_change_password\": true}' where id = $1", [id, pw]); },
          permitSignup: async (email) => { await db.transaction(async (tx) => { await tx.exec('set local role service_role'); await tx.query('select public.deck_signup_permit($1)', [email]); }); },
          consumeBootstrap: async (code) => (await db.transaction(async (tx) => { await tx.exec('set local role service_role'); return (await tx.query('select public.deck_bootstrap_consume($1) b', [code])).rows[0].b; })),
          setProfile: async (id, { role, active, fullName }) => { await db.query('update public.staff_profiles set role = $2, active = $3, full_name = $4 where user_id = $1', [id, role, active, fullName]); },
        };
        const out = await logic.handle({ token, body }, deps);
        return send(out.status, out.body);
      }
      return send(404, { message: 'not found' });
    } catch (e) { return send(500, { message: String(e.message || e) }); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}`;
  return {
    url, db, state,
    addUser: (o) => addUser(db, o),
    rpcAs: (user, fn, args) => rpc(db, user, fn, args),
    setOffline: (v) => { state.offline = v; },
    close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(r); }),
  };
}

module.exports = { startFake };
