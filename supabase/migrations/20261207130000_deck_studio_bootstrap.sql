-- AOS Deck Studio: one-time setup of the first logins in a new project (7 Dec 2026).
--
-- A new project has no owner yet, so nobody can use Team and logins. A setup code row is inserted here by the
-- developer (through the database, never through the app); the deck-staff-admin function accepts that code ONCE to
-- create the listed login with Supabase's admin API, and the row is deleted as it is used. Only the service role
-- (inside Supabase) can read or use the codes.
create table public.deck_bootstrap (
  code       text primary key check (char_length(code) >= 32),
  email      text not null,
  full_name  text not null,
  role       public.staff_role not null,
  created_at timestamptz not null default now()
);
comment on table public.deck_bootstrap is 'Single-use setup codes for the first Deck Studio logins. Service role only; rows are deleted when used.';
alter table public.deck_bootstrap enable row level security;
revoke all on public.deck_bootstrap from anon, authenticated;

create function public.deck_bootstrap_consume(p_code text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r public.deck_bootstrap;
begin
  delete from public.deck_bootstrap where code = p_code and created_at > now() - interval '1 day' returning * into r;
  if not found then return null; end if;
  return jsonb_build_object('email', r.email, 'full_name', r.full_name, 'role', r.role);
end $$;
revoke execute on function public.deck_bootstrap_consume(text) from public, anon, authenticated;
grant execute on function public.deck_bootstrap_consume(text) to service_role;
