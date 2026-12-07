-- AOS Deck Studio: staff accounts for the dedicated Supabase project "aos-deck-studio" (owner decision, 7 Dec 2026).
--
-- The same definitions as the AOS website project (aos-home-solutions-staging, read 7 Dec 2026), so the two can be
-- joined later without changing Deck Studio: staff_role, staff_profiles, owner_allowlist, has_any_role(), is_staff(),
-- a new login becomes an inactive viewer unless its email is on the owner allowlist (then an active owner).

create type public.staff_role as enum ('owner', 'admin', 'estimator', 'sales', 'viewer');

create table public.staff_profiles (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  full_name  text,
  role       public.staff_role not null default 'viewer',
  active     boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.staff_profiles is 'AOS staff: role and whether the account has access. Changed only by an owner.';
alter table public.staff_profiles enable row level security;

create table public.owner_allowlist (email text primary key, full_name text);
comment on table public.owner_allowlist is 'Emails that become active owners when they sign in. Service role only.';
alter table public.owner_allowlist enable row level security;
insert into public.owner_allowlist (email, full_name) values ('andrew@aoshomesolutions.com', 'Andrew');

create function public.has_any_role(allowed public.staff_role[]) returns boolean
language sql stable security definer set search_path to '' as $$
  select coalesce((select p.role = any (allowed) from public.staff_profiles p where p.user_id = (select auth.uid()) and p.active), false);
$$;
create function public.is_staff() returns boolean
language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.staff_profiles p where p.user_id = (select auth.uid()) and p.active);
$$;
revoke execute on function public.has_any_role(public.staff_role[]), public.is_staff() from public, anon;
grant execute on function public.has_any_role(public.staff_role[]), public.is_staff() to authenticated, service_role;

create policy staff_profiles_select on public.staff_profiles for select to authenticated
  using ((user_id = (select auth.uid())) or public.has_any_role(array['owner'::public.staff_role, 'admin'::public.staff_role]));
create policy staff_profiles_update on public.staff_profiles for update to authenticated
  using (public.has_any_role(array['owner'::public.staff_role])) with check (public.has_any_role(array['owner'::public.staff_role]));
revoke all on public.staff_profiles, public.owner_allowlist from anon, authenticated;
grant select, update on public.staff_profiles to authenticated;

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

create function public.activate_allowlisted_owner() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if new.email_confirmed_at is not null and exists (select 1 from public.owner_allowlist a where a.email = lower(new.email)) then
    update public.staff_profiles set role = 'owner', active = true where user_id = new.id;
  end if;
  return new;
end $$;
create trigger on_auth_user_confirmed after update of email_confirmed_at on auth.users for each row execute function public.activate_allowlisted_owner();
revoke execute on function public.handle_new_login(), public.activate_allowlisted_owner() from public, anon, authenticated;
