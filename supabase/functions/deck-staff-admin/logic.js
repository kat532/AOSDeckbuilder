// AOS Deck Studio: staff login administration (owner request, 7 Dec 2026).
//
// The owner creates a staff login with a temporary password, or resets a forgotten one, from Deck Studio's Team panel.
// No email is needed. The person must choose their own password at first sign-in.
//
// This file holds the rules only. index.ts wires it to Supabase with the service key, which stays inside Supabase
// and never reaches a browser. The same rules run in the offline tests (tests/cloud/fake-supabase.js).
//
// deps = {
//   caller(token)                    -> { id, email } of the signed-in caller, or null
//   whoami(token)                    -> deck_whoami() result for that caller (role checks happen in the database)
//   findUserByEmail(email)           -> { id } or null
//   createUser({ email, password, fullName })  -> { id }
//   setPassword(userId, password)
//   setProfile(userId, { role, active, fullName })
//   consumeBootstrap(code)           -> { email, full_name, role } once for a valid setup code, else null
//   permitSignup(email)              -> approve that one email for the next few minutes (sign-ups are otherwise closed)
// }
export const ROLES = ['owner', 'admin', 'estimator', 'sales', 'viewer'];
export const MIN_PASSWORD = 10;

export function passwordProblem(pw) {
  if (typeof pw !== 'string' || pw.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters.`;
  if (pw.length > 72) return 'Use at most 72 characters.';
  if (/^(.)\1+$/.test(pw)) return 'Choose a less predictable password.';
  return null;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function handle({ token, body }, deps) {
  const fail = (status, error) => ({ status, body: { error } });
  // One-time setup of the first logins in a new project: a single-use code that only exists inside the database.
  if (body && body.action === 'bootstrap') {
    const code = String(body.code || '');
    if (code.length < 32) return fail(403, 'Not allowed.');
    const bad = passwordProblem(body.password);
    if (bad) return fail(400, `Temporary password: ${bad}`);
    const b = await deps.consumeBootstrap(code);
    if (!b) return fail(403, 'Not allowed.');
    const email = String(b.email).trim().toLowerCase();
    if (await deps.findUserByEmail(email)) return fail(409, 'That email already has a login.');
    await deps.permitSignup(email);
    const u = await deps.createUser({ email, password: body.password, fullName: b.full_name });
    await deps.setProfile(u.id, { role: b.role, active: true, fullName: b.full_name });
    return { status: 200, body: { ok: true, user_id: u.id, email, role: b.role } };
  }
  if (!token) return fail(401, 'Sign in first.');
  const me = await deps.caller(token);
  if (!me) return fail(401, 'Your sign-in has expired. Sign in again.');
  const who = await deps.whoami(token);
  if (!who || !who.manages_staff) return fail(403, 'Only the owner can manage staff logins.');
  const action = body && body.action;

  if (action === 'create') {
    const email = String(body.email || '').trim().toLowerCase(), fullName = String(body.fullName || '').trim().slice(0, 80);
    const role = body.role || 'sales';
    if (!EMAIL.test(email)) return fail(400, 'Enter a valid email address.');
    if (!fullName) return fail(400, 'Enter the person\'s name.');
    if (!ROLES.includes(role) || role === 'owner') return fail(400, 'Choose sales, estimator, admin or viewer. Owners are added by AOS.');
    const bad = passwordProblem(body.password);
    if (bad) return fail(400, `Temporary password: ${bad}`);
    if (await deps.findUserByEmail(email)) return fail(409, 'That email already has a login. Use Reset password, or give them access in the list.');
    await deps.permitSignup(email);
    const u = await deps.createUser({ email, password: body.password, fullName });
    await deps.setProfile(u.id, { role, active: true, fullName });
    return { status: 200, body: { ok: true, user_id: u.id, email, role } };
  }

  if (action === 'reset') {
    const userId = String(body.userId || '');
    if (!userId) return fail(400, 'Choose a staff member.');
    if (userId === me.id) return fail(400, 'Change your own password from your account menu.');
    const bad = passwordProblem(body.password);
    if (bad) return fail(400, `Temporary password: ${bad}`);
    await deps.setPassword(userId, body.password);
    return { status: 200, body: { ok: true, user_id: userId } };
  }

  return fail(400, 'Unknown action.');
}
