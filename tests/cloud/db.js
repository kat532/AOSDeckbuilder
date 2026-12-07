'use strict';
// PGlite (real Postgres, in process) loaded with a stand-in of AOS's Supabase schema and the Deck Studio migration.
// Used by the database tests and by the fake Supabase server for the browser tests.
const fs = require('fs');
const path = require('path');
const { PGlite } = require('@electric-sql/pglite');

const ROOT = path.join(__dirname, '..', '..');
const STUB = fs.readFileSync(path.join(__dirname, 'supabase-stub.sql'), 'utf8');
const MIGRATIONS = fs.readdirSync(path.join(ROOT, 'supabase', 'migrations')).filter((f) => f.endsWith('.sql')).sort()
  .map((f) => fs.readFileSync(path.join(ROOT, 'supabase', 'migrations', f), 'utf8'));

async function makeDb() {
  const db = new PGlite();
  await db.exec(STUB);
  for (const m of MIGRATIONS) await db.exec(m);
  return db;
}

// A staff account as Supabase would hold it. role null = signed up but never given access (inactive viewer).
async function addUser(db, { email, name, role = 'sales', active = true, password = 'correct horse battery 1' }) {
  await db.query('select public.deck_signup_permit($1)', [email]); // sign-ups are closed: approve this test login first
  const r = await db.query(`insert into auth.users (email, encrypted_password, email_confirmed_at, raw_user_meta_data)
    values ($1, $2, now(), $3) returning id`, [email.toLowerCase(), password, JSON.stringify({ full_name: name })]);
  const id = r.rows[0].id;
  if (role) await db.query('update public.staff_profiles set role = $2, active = $3 where user_id = $1', [id, role, active]);
  else await db.query("update public.staff_profiles set role = 'viewer', active = false where user_id = $1", [id]);
  return { id, email: email.toLowerCase(), name, role, password };
}

// Run fn as a signed-in user (role authenticated, JWT claims set), or as anon when user is null, in one transaction.
async function as(db, user, fn) {
  return db.transaction(async (tx) => {
    await tx.exec(`set local role ${user ? 'authenticated' : 'anon'}`);
    await tx.query("select set_config('request.jwt.claims', $1, true)",
      [JSON.stringify(user ? { sub: user.id, email: user.email, role: 'authenticated' } : { role: 'anon' })]);
    return fn(tx);
  });
}

const TABLE_FUNCS = new Set(['deck_list_projects', 'deck_list_versions', 'deck_staff_list']);
// Call a Deck Studio API function the way PostgREST does (named arguments). Returns the jsonb value or the rows.
async function rpc(db, user, name, args = {}) {
  if (!/^[a-z_]+$/.test(name)) throw Error('bad function name');
  const keys = Object.keys(args).filter((k) => /^[a-z_]+$/.test(k));
  const vals = keys.map((k) => (args[k] !== null && typeof args[k] === 'object' ? JSON.stringify(args[k]) : args[k]));
  const sql = `select * from public.${name}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')})`;
  return as(db, user, async (tx) => {
    const r = await tx.query(sql, vals);
    return TABLE_FUNCS.has(name) ? r.rows : r.rows[0] ? Object.values(r.rows[0])[0] : null;
  });
}

module.exports = { makeDb, addUser, as, rpc, ROOT };
