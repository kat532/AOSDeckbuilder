// AOS Deck Studio: staff login administration. Supabase Edge Function (Deno).
// The rules are in logic.js. This file only connects them to Supabase. SUPABASE_URL, SUPABASE_ANON_KEY and
// SUPABASE_SERVICE_ROLE_KEY are provided by Supabase to every Edge Function; nothing secret is stored in the repository.
import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import { handle } from './logic.js';

const URL_ = Deno.env.get('SUPABASE_URL')!;
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const admin = createClient(URL_, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const deps = {
  async caller(token: string) {
    const { data, error } = await admin.auth.getUser(token);
    return error || !data.user ? null : { id: data.user.id, email: data.user.email };
  },
  async whoami(token: string) {
    const asCaller = createClient(URL_, ANON, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } });
    const { data, error } = await asCaller.rpc('deck_whoami');
    return error ? null : data;
  },
  async findUserByEmail(email: string) {
    const { data, error } = await admin.rpc('deck_staff_find_user', { p_email: email });
    if (error) throw error;
    return data ? { id: data } : null;
  },
  async createUser({ email, password, fullName }: { email: string; password: string; fullName: string }) {
    const { data, error } = await admin.auth.admin.createUser({
      email, password, email_confirm: true, user_metadata: { full_name: fullName, must_change_password: true },
    });
    if (error) throw error;
    return { id: data.user.id };
  },
  async setPassword(userId: string, password: string) {
    const { data: got } = await admin.auth.admin.getUserById(userId);
    const meta = { ...(got?.user?.user_metadata || {}), must_change_password: true };
    const { error } = await admin.auth.admin.updateUserById(userId, { password, user_metadata: meta });
    if (error) throw error;
  },
  async consumeBootstrap(code: string) {
    const { data, error } = await admin.rpc('deck_bootstrap_consume', { p_code: code });
    if (error) throw error;
    return data;
  },
  async permitSignup(email: string) {
    const { error } = await admin.rpc('deck_signup_permit', { p_email: email });
    if (error) throw error;
  },
  async setProfile(userId: string, { role, active, fullName }: { role: string; active: boolean; fullName: string }) {
    const { error } = await admin.from('staff_profiles').update({ role, active, full_name: fullName, updated_at: new Date().toISOString() }).eq('user_id', userId);
    if (error) throw error;
  },
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return new Response(JSON.stringify({ error: 'POST only' }), { status: 405, headers: { ...CORS, 'Content-Type': 'application/json' } });
  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  let body = null;
  try { body = await req.json(); } catch { /* handled below */ }
  try {
    const out = await handle({ token, body }, deps);
    return new Response(JSON.stringify(out.body), { status: out.status, headers: { ...CORS, 'Content-Type': 'application/json' } });
  } catch (e) {
    console.error('deck-staff-admin', e);
    return new Response(JSON.stringify({ error: 'The login could not be changed. Try again.' }), { status: 500, headers: { ...CORS, 'Content-Type': 'application/json' } });
  }
});
