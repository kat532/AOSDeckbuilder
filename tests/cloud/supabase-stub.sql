-- Test stand-in for the parts of AOS's existing Supabase project that the Deck Studio migration relies on.
-- Copied from the live definitions (read 7 Dec 2026): staff_role, staff_profiles, owner_allowlist, has_any_role(),
-- is_staff(), handle_new_login(); plus the Supabase basics (roles, auth.users, auth.uid(), auth.jwt()).
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
grant usage on schema auth to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;

create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text unique,
  encrypted_password text,
  email_confirmed_at timestamptz,
  last_sign_in_at timestamptz,
  raw_user_meta_data jsonb default '{}'::jsonb,
  created_at timestamptz default now()
);
create function auth.uid() returns uuid language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''), (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'))::uuid
$$;
create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
$$;
grant execute on function auth.uid(), auth.jwt() to anon, authenticated, service_role;

create table public.projects (id uuid primary key default gen_random_uuid(), summary text);

create type public.staff_role as enum ('owner', 'admin', 'estimator', 'sales', 'viewer');
create table public.staff_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  role public.staff_role not null default 'viewer',
  active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.staff_profiles enable row level security;
create table public.owner_allowlist (email text primary key, full_name text);
alter table public.owner_allowlist enable row level security;

create function public.has_any_role(allowed public.staff_role[]) returns boolean
language sql stable security definer set search_path to '' as $$
  select coalesce((select p.role = any (allowed) from public.staff_profiles p where p.user_id = (select auth.uid()) and p.active), false);
$$;
create function public.is_staff() returns boolean
language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.staff_profiles p where p.user_id = (select auth.uid()) and p.active);
$$;
create policy staff_profiles_select on public.staff_profiles for select to authenticated
  using ((user_id = (select auth.uid())) or public.has_any_role(array['owner'::public.staff_role, 'admin'::public.staff_role]));
create policy staff_profiles_update on public.staff_profiles for update to authenticated
  using (public.has_any_role(array['owner'::public.staff_role])) with check (public.has_any_role(array['owner'::public.staff_role]));
grant select, insert, update, delete on public.staff_profiles to authenticated;
grant select on public.projects to authenticated;

create function public.handle_new_login() returns trigger
language plpgsql security definer set search_path to '' as $$
declare is_owner boolean;
begin
  is_owner := new.email_confirmed_at is not null
    and exists (select 1 from public.owner_allowlist a where a.email = lower(new.email));
  insert into public.staff_profiles (user_id, full_name, role, active)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', new.email),
          case when is_owner then 'owner'::public.staff_role else 'viewer'::public.staff_role end, is_owner);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_login();

-- Supabase grants new public functions to anon and authenticated by default.
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
