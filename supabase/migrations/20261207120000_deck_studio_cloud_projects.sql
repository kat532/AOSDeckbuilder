-- AOS Deck Studio: cloud project storage (owner request, 7 Dec 2026).
--
-- Additive only: two new tables, one trigger function and the Deck Studio API functions. Nothing existing is changed.
-- Uses the AOS staff accounts (20261207110000_deck_studio_staff_base.sql, the same definitions as the AOS website
-- project): public.staff_profiles (role owner / admin / estimator / sales / viewer, active flag), has_any_role(), is_staff().
--
-- Who can do what (enforced here by row-level security, never by the browser):
--   sales            : create projects; see and edit their own.
--   estimator        : see every project; create production revisions; edit their own.
--   owner, admin     : see and edit every project; restore deleted projects.
--   viewer, inactive : nothing.
-- History rows (deck_project_versions) can be added but never changed or deleted through the API.

-- ---------------------------------------------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------------------------------------------
create table public.deck_projects (
  id             uuid primary key default gen_random_uuid(),
  name           text not null check (char_length(name) between 1 and 120),
  customer_name  text check (customer_name is null or char_length(customer_name) <= 120),
  site_address   text check (site_address is null or char_length(site_address) <= 240),
  owner_id       uuid not null default auth.uid() references auth.users (id),
  kind           text not null default 'sales' check (kind in ('sales', 'production')),
  parent_id      uuid references public.deck_projects (id),
  crm_project_id uuid, -- id of the matching AOS CRM project, once Deck Studio is linked to the CRM (no foreign key: separate project)
  design         jsonb not null check (jsonb_typeof(design) = 'object'),
  meta           jsonb not null default '{}'::jsonb check (jsonb_typeof(meta) = 'object'),
  version        integer not null default 1 check (version >= 1),
  created_at     timestamptz not null default now(),
  created_by     uuid not null default auth.uid() references auth.users (id),
  updated_at     timestamptz not null default now(),
  updated_by     uuid not null default auth.uid() references auth.users (id),
  deleted_at     timestamptz,
  deleted_by     uuid references auth.users (id),
  -- id of the project in the browser it was uploaded from, so the same browser project is never uploaded twice
  legacy_id      text check (legacy_id is null or char_length(legacy_id) <= 80),
  constraint deck_projects_design_size check (pg_column_size(design) < 4000000)
);
comment on table public.deck_projects is 'AOS Deck Studio projects: the current design of each deck project. History is in deck_project_versions.';
create unique index deck_projects_owner_legacy on public.deck_projects (owner_id, legacy_id) where legacy_id is not null;
create index deck_projects_owner_updated on public.deck_projects (owner_id, updated_at desc);
create index deck_projects_updated on public.deck_projects (updated_at desc);
create index deck_projects_parent on public.deck_projects (parent_id) where parent_id is not null;

create table public.deck_project_versions (
  id          bigint generated always as identity primary key,
  project_id  uuid not null references public.deck_projects (id) on delete cascade,
  version     integer not null,
  name        text not null,
  design      jsonb not null,
  meta        jsonb not null default '{}'::jsonb,
  save_kind   text not null check (save_kind in ('create', 'manual', 'auto', 'restore', 'upload', 'revision')),
  saved_at    timestamptz not null default now(),
  saved_by    uuid not null default auth.uid() references auth.users (id),
  unique (project_id, version)
);
comment on table public.deck_project_versions is 'AOS Deck Studio project history: every manual save, autosave checkpoints (at most one per 10 minutes), restores, uploads and revisions. Append-only through the API.';
create index deck_project_versions_project on public.deck_project_versions (project_id, version desc);

-- ---------------------------------------------------------------------------------------------------------------
-- Integrity: whoever writes, the version always goes up by one, the editor and time are recorded, and the creator,
-- creation time, kind and parent cannot be rewritten. Only owner / admin can reassign a project.
-- ---------------------------------------------------------------------------------------------------------------
create function public.deck_projects_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.version := 1; new.created_at := now(); new.updated_at := now();
    new.created_by := auth.uid(); new.updated_by := auth.uid(); new.deleted_at := null; new.deleted_by := null;
    return new;
  end if;
  new.id := old.id; new.created_at := old.created_at; new.created_by := old.created_by;
  new.kind := old.kind; new.parent_id := old.parent_id; new.legacy_id := old.legacy_id;
  new.version := old.version + 1; new.updated_at := now(); new.updated_by := auth.uid();
  if new.owner_id is distinct from old.owner_id and not public.has_any_role(array['owner', 'admin']::public.staff_role[]) then
    raise exception 'Only the owner can reassign a deck project' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger deck_projects_guard before insert or update on public.deck_projects
  for each row execute function public.deck_projects_guard();

-- ---------------------------------------------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------------------------------------------
alter table public.deck_projects enable row level security;
alter table public.deck_project_versions enable row level security;

create policy deck_projects_select on public.deck_projects for select to authenticated using (
  (owner_id = (select auth.uid()) and public.has_any_role(array['owner', 'admin', 'estimator', 'sales']::public.staff_role[]))
  or public.has_any_role(array['owner', 'admin', 'estimator']::public.staff_role[]));

create policy deck_projects_insert on public.deck_projects for insert to authenticated with check (
  owner_id = (select auth.uid())
  and public.has_any_role(array['owner', 'admin', 'estimator', 'sales']::public.staff_role[])
  and (kind = 'sales' or public.has_any_role(array['owner', 'admin', 'estimator']::public.staff_role[])));

create policy deck_projects_update on public.deck_projects for update to authenticated using (
  (owner_id = (select auth.uid()) and public.has_any_role(array['owner', 'admin', 'estimator', 'sales']::public.staff_role[]))
  or public.has_any_role(array['owner', 'admin']::public.staff_role[]))
with check (
  (owner_id = (select auth.uid()) and public.has_any_role(array['owner', 'admin', 'estimator', 'sales']::public.staff_role[]))
  or public.has_any_role(array['owner', 'admin']::public.staff_role[]));
-- No delete policy: projects are soft-deleted (deleted_at) and can be restored.

create policy deck_project_versions_select on public.deck_project_versions for select to authenticated using (
  exists (select 1 from public.deck_projects p where p.id = project_id));

create policy deck_project_versions_insert on public.deck_project_versions for insert to authenticated with check (
  saved_by = (select auth.uid())
  and exists (select 1 from public.deck_projects p where p.id = project_id and (
    (p.owner_id = (select auth.uid()) and public.has_any_role(array['owner', 'admin', 'estimator', 'sales']::public.staff_role[]))
    or public.has_any_role(array['owner', 'admin']::public.staff_role[]))));
-- No update or delete policy: history cannot be rewritten through the API.

revoke all on public.deck_projects, public.deck_project_versions from anon, authenticated;
grant select, insert, update on public.deck_projects to authenticated;
grant select, insert on public.deck_project_versions to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Deck Studio API. Every function runs as the signed-in user (security invoker), so the rules above always apply.
-- Errors the app understands: DS403 not allowed, DS404 not found, DS409 changed elsewhere, DS410 deleted.
-- ---------------------------------------------------------------------------------------------------------------

-- A colleague's display name (and nothing else), for "edited by" and "changed by" lines. Staff only.
create function public.deck_staff_name(p_user uuid) returns text
language sql stable security definer set search_path = '' as $$
  select p.full_name from public.staff_profiles p where p.user_id = p_user and public.is_staff();
$$;

-- Who is signed in, and what they may do in Deck Studio.
create function public.deck_whoami() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'user_id', auth.uid(),
    'email', (select auth.jwt()) ->> 'email',
    'full_name', p.full_name,
    'role', p.role,
    'active', coalesce(p.active, false),
    'can_design', coalesce(p.active and p.role in ('owner', 'admin', 'estimator', 'sales'), false),
    'sees_all', coalesce(p.active and p.role in ('owner', 'admin', 'estimator'), false),
    'edits_all', coalesce(p.active and p.role in ('owner', 'admin'), false),
    'manages_staff', coalesce(p.active and p.role = 'owner', false))
  from (select 1) one left join public.staff_profiles p on p.user_id = auth.uid();
$$;

-- Project list (no designs). scope 'mine' = my projects; 'all' = every project I may see. deleted = the bin.
create function public.deck_list_projects(p_scope text default 'mine', p_deleted boolean default false)
returns table (id uuid, name text, customer_name text, site_address text, kind text, parent_id uuid, parent_name text,
  owner_id uuid, owner_name text, version integer, created_at timestamptz, updated_at timestamptz, updated_by_name text,
  area_sq_ft numeric, deleted_at timestamptz, legacy_id text)
language sql stable security invoker set search_path = '' as $$
  select d.id, d.name, d.customer_name, d.site_address, d.kind, d.parent_id, par.name, d.owner_id, public.deck_staff_name(d.owner_id),
    d.version, d.created_at, d.updated_at, public.deck_staff_name(d.updated_by), nullif(d.meta ->> 'areaSqFt', '')::numeric, d.deleted_at, d.legacy_id
  from public.deck_projects d
  left join public.deck_projects par on par.id = d.parent_id
  where (p_scope = 'all' or d.owner_id = auth.uid())
    and (d.deleted_at is not null) = coalesce(p_deleted, false)
  order by coalesce(d.deleted_at, d.updated_at) desc
  limit 2000;
$$;

-- One project with its current design.
create function public.deck_get_project(p_id uuid) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare r public.deck_projects; owner_name text;
begin
  select * into r from public.deck_projects where id = p_id;
  if not found then raise exception 'Deck project not found' using errcode = 'DS404'; end if;
  owner_name := public.deck_staff_name(r.owner_id);
  return jsonb_build_object('id', r.id, 'name', r.name, 'customer_name', r.customer_name, 'site_address', r.site_address,
    'owner_id', r.owner_id, 'owner_name', owner_name, 'kind', r.kind, 'parent_id', r.parent_id, 'design', r.design, 'meta', r.meta,
    'version', r.version, 'created_at', r.created_at, 'updated_at', r.updated_at, 'deleted_at', r.deleted_at,
    'can_edit', (r.owner_id = auth.uid() and public.has_any_role(array['owner', 'admin', 'estimator', 'sales']::public.staff_role[]))
      or public.has_any_role(array['owner', 'admin']::public.staff_role[]));
end $$;

-- Save. p_id null = a new project. p_base_version = the version this save started from: if the project has changed
-- since (another computer, another person), nothing is written and DS409 says so. p_save 'auto' keeps a history
-- checkpoint at most every 10 minutes; 'manual' always does.
create function public.deck_save_project(p_id uuid, p_base_version integer, p_name text, p_design jsonb,
  p_meta jsonb default '{}'::jsonb, p_save text default 'auto', p_customer_name text default null,
  p_site_address text default null, p_legacy_id text default null)
returns jsonb
language plpgsql volatile security invoker set search_path = '' as $$
declare r public.deck_projects; last_at timestamptz; checkpoint boolean; kind text;
begin
  if p_save not in ('auto', 'manual', 'upload') then raise exception 'Unknown save kind' using errcode = '22023'; end if;
  if p_design is null or jsonb_typeof(p_design) <> 'object' then raise exception 'A design is required' using errcode = '22023'; end if;
  if p_id is null then
    if p_legacy_id is not null then
      select * into r from public.deck_projects where owner_id = auth.uid() and legacy_id = p_legacy_id;
      if found then
        return jsonb_build_object('id', r.id, 'version', r.version, 'updated_at', r.updated_at, 'existing', true);
      end if;
    end if;
    begin
      insert into public.deck_projects (name, customer_name, site_address, owner_id, design, meta, legacy_id)
      values (left(coalesce(nullif(trim(p_name), ''), 'Untitled deck'), 120), p_customer_name, p_site_address, auth.uid(),
        p_design, coalesce(p_meta, '{}'::jsonb), p_legacy_id)
      returning * into r;
    exception when insufficient_privilege then
      raise exception 'Your account cannot save Deck Studio projects' using errcode = 'DS403';
    end;
    kind := case when p_save = 'upload' then 'upload' else 'create' end;
    insert into public.deck_project_versions (project_id, version, name, design, meta, save_kind)
    values (r.id, r.version, r.name, r.design, r.meta, kind);
    return jsonb_build_object('id', r.id, 'version', r.version, 'updated_at', r.updated_at, 'checkpoint', true);
  end if;

  select * into r from public.deck_projects where id = p_id for update;
  if not found then
    if exists (select 1 from public.deck_projects where id = p_id) then
      raise exception 'You can open this project but not change it' using errcode = 'DS403';
    end if;
    raise exception 'Deck project not found' using errcode = 'DS404';
  end if;
  if r.deleted_at is not null then raise exception 'This project was deleted' using errcode = 'DS410'; end if;
  if r.version <> p_base_version then
    raise exception 'This project was changed elsewhere' using errcode = 'DS409',
      detail = jsonb_build_object('version', r.version, 'updated_at', r.updated_at,
        'updated_by', public.deck_staff_name(r.updated_by))::text;
  end if;
  update public.deck_projects set name = left(coalesce(nullif(trim(p_name), ''), r.name), 120),
    design = p_design, meta = coalesce(p_meta, '{}'::jsonb),
    customer_name = coalesce(p_customer_name, r.customer_name), site_address = coalesce(p_site_address, r.site_address)
  where id = p_id returning * into r;
  if not found then raise exception 'You cannot edit this project' using errcode = 'DS403'; end if;
  select max(saved_at) into last_at from public.deck_project_versions where project_id = r.id;
  checkpoint := p_save <> 'auto' or last_at is null or last_at < now() - interval '10 minutes';
  if checkpoint then
    insert into public.deck_project_versions (project_id, version, name, design, meta, save_kind)
    values (r.id, r.version, r.name, r.design, r.meta, p_save);
  end if;
  return jsonb_build_object('id', r.id, 'version', r.version, 'updated_at', r.updated_at, 'checkpoint', checkpoint);
end $$;

-- History of one project (no designs).
create function public.deck_list_versions(p_id uuid)
returns table (version integer, name text, save_kind text, saved_at timestamptz, saved_by_name text, area_sq_ft numeric)
language sql stable security invoker set search_path = '' as $$
  select v.version, v.name, v.save_kind, v.saved_at, public.deck_staff_name(v.saved_by), nullif(v.meta ->> 'areaSqFt', '')::numeric
  from public.deck_project_versions v
  where v.project_id = p_id order by v.version desc limit 500;
$$;

-- One saved version's design (to look at, open as a copy, or restore).
create function public.deck_get_version(p_id uuid, p_version integer) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare v public.deck_project_versions;
begin
  select * into v from public.deck_project_versions where project_id = p_id and version = p_version;
  if not found then raise exception 'Version not found' using errcode = 'DS404'; end if;
  return jsonb_build_object('version', v.version, 'name', v.name, 'design', v.design, 'meta', v.meta, 'saved_at', v.saved_at, 'save_kind', v.save_kind);
end $$;

-- Restore an earlier version. It becomes a new version; nothing is lost.
create function public.deck_restore_version(p_id uuid, p_version integer, p_base_version integer) returns jsonb
language plpgsql volatile security invoker set search_path = '' as $$
declare v public.deck_project_versions; r public.deck_projects;
begin
  select * into v from public.deck_project_versions where project_id = p_id and version = p_version;
  if not found then raise exception 'Version not found' using errcode = 'DS404'; end if;
  select * into r from public.deck_projects where id = p_id for update;
  if not found then raise exception 'You can open this project but not change it' using errcode = 'DS403'; end if;
  if r.deleted_at is not null then raise exception 'This project was deleted' using errcode = 'DS410'; end if;
  if r.version <> p_base_version then raise exception 'This project was changed elsewhere' using errcode = 'DS409'; end if;
  update public.deck_projects set design = v.design, meta = v.meta, name = v.name where id = p_id returning * into r;
  if not found then raise exception 'You cannot edit this project' using errcode = 'DS403'; end if;
  insert into public.deck_project_versions (project_id, version, name, design, meta, save_kind)
  values (r.id, r.version, r.name, r.design, r.meta, 'restore');
  return jsonb_build_object('id', r.id, 'version', r.version, 'updated_at', r.updated_at, 'restored_from', p_version);
end $$;

-- Move to / back from "Recently deleted". Nothing is erased.
create function public.deck_set_deleted(p_id uuid, p_deleted boolean) returns jsonb
language plpgsql volatile security invoker set search_path = '' as $$
declare r public.deck_projects;
begin
  update public.deck_projects set deleted_at = case when p_deleted then now() end,
    deleted_by = case when p_deleted then auth.uid() end
  where id = p_id returning * into r;
  if not found then raise exception 'You cannot change this project' using errcode = 'DS403'; end if;
  return jsonb_build_object('id', r.id, 'version', r.version, 'deleted_at', r.deleted_at);
end $$;

-- Production revision: a new project linked to the sales design it came from. The sales design is not touched.
create function public.deck_create_revision(p_source uuid, p_name text default null) returns jsonb
language plpgsql volatile security invoker set search_path = '' as $$
declare s public.deck_projects; r public.deck_projects;
begin
  if not public.has_any_role(array['owner', 'admin', 'estimator']::public.staff_role[]) then
    raise exception 'Only the owner or an estimator can create production revisions' using errcode = 'DS403';
  end if;
  select * into s from public.deck_projects where id = p_source;
  if not found then raise exception 'Deck project not found' using errcode = 'DS404'; end if;
  insert into public.deck_projects (name, customer_name, site_address, owner_id, kind, parent_id, crm_project_id, design, meta)
  values (left(coalesce(nullif(trim(p_name), ''), s.name || ' — production'), 120), s.customer_name, s.site_address,
    auth.uid(), 'production', s.id, s.crm_project_id,
    jsonb_set(s.design, '{project}', to_jsonb(left(coalesce(nullif(trim(p_name), ''), s.name || ' — production'), 120))), s.meta)
  returning * into r;
  insert into public.deck_project_versions (project_id, version, name, design, meta, save_kind)
  values (r.id, r.version, r.name, r.design, r.meta, 'revision');
  return jsonb_build_object('id', r.id, 'version', r.version, 'parent_id', s.id, 'name', r.name);
end $$;

-- Staff list for the owner's Team panel (names, roles, sign-in emails). Needs auth.users, so it runs with definer
-- rights, and it refuses anyone who is not an active owner.
create function public.deck_staff_list()
returns table (user_id uuid, email text, full_name text, role public.staff_role, active boolean, last_sign_in_at timestamptz, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.has_any_role(array['owner']::public.staff_role[]) then
    raise exception 'Only the owner can see the team' using errcode = 'DS403';
  end if;
  return query select p.user_id, u.email::text, p.full_name, p.role, p.active, u.last_sign_in_at, p.created_at
    from public.staff_profiles p join auth.users u on u.id = p.user_id order by p.active desc, p.full_name;
end $$;
revoke execute on function public.deck_staff_list() from public, anon;
grant execute on function public.deck_staff_list() to authenticated;

-- Owner sets a staff member's role and access. An owner cannot lock themselves out.
create function public.deck_staff_set(p_user uuid, p_role public.staff_role, p_active boolean) returns jsonb
language plpgsql volatile security invoker set search_path = '' as $$
declare r public.staff_profiles;
begin
  if not public.has_any_role(array['owner']::public.staff_role[]) then
    raise exception 'Only the owner can change staff access' using errcode = 'DS403';
  end if;
  if p_user = auth.uid() and (p_role <> 'owner' or not p_active) then
    raise exception 'You cannot remove your own owner access' using errcode = 'DS403';
  end if;
  update public.staff_profiles set role = p_role, active = p_active, updated_at = now() where user_id = p_user returning * into r;
  if not found then raise exception 'Staff member not found' using errcode = 'DS404'; end if;
  return jsonb_build_object('user_id', r.user_id, 'role', r.role, 'active', r.active);
end $$;

-- Used only by the deck-staff-admin Edge Function (service role) to refuse a duplicate login. Not callable from the app.
create function public.deck_staff_find_user(p_email text) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from auth.users where lower(email) = lower(trim(p_email)) limit 1;
$$;
revoke execute on function public.deck_staff_find_user(text) from public, anon, authenticated;
grant execute on function public.deck_staff_find_user(text) to service_role;

revoke execute on function public.deck_staff_name(uuid) from public, anon;
grant execute on function public.deck_staff_name(uuid) to authenticated;
revoke execute on function public.deck_whoami(), public.deck_list_projects(text, boolean), public.deck_get_project(uuid),
  public.deck_save_project(uuid, integer, text, jsonb, jsonb, text, text, text, text), public.deck_list_versions(uuid),
  public.deck_get_version(uuid, integer), public.deck_restore_version(uuid, integer, integer), public.deck_set_deleted(uuid, boolean),
  public.deck_create_revision(uuid, text), public.deck_staff_set(uuid, public.staff_role, boolean), public.deck_projects_guard()
  from public, anon;
grant execute on function public.deck_whoami(), public.deck_list_projects(text, boolean), public.deck_get_project(uuid),
  public.deck_save_project(uuid, integer, text, jsonb, jsonb, text, text, text, text), public.deck_list_versions(uuid),
  public.deck_get_version(uuid, integer), public.deck_restore_version(uuid, integer, integer), public.deck_set_deleted(uuid, boolean),
  public.deck_create_revision(uuid, text), public.deck_staff_set(uuid, public.staff_role, boolean)
  to authenticated;
