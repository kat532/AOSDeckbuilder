-- AOS Deck Studio: closed sign-ups, owner backup and keep-awake check (owner request, 7 Dec 2026).
--
-- 1. Sign-ups are closed in the database itself: a new login can only be created when Deck Studio's staff function
--    (deck-staff-admin, which runs with the service key inside Supabase) has approved that exact email moments before.
--    A public sign-up request, or any other route that creates a login, is refused. This holds even if the
--    "Allow new users to sign up" switch in the Supabase dashboard is left on.
-- 2. deck_export_all: one call that returns every project the caller may see, including deleted ones and, on request,
--    the full history. Deck Studio uses it for the owner's "Back up all projects" file.
-- 3. deck_ping: a harmless public check that only answers "ok". The weekly keep-awake job calls it so the free
--    Supabase project is not paused for inactivity.

create table public.deck_signup_allow (
  email      text primary key check (email = lower(email)),
  created_at timestamptz not null default now()
);
comment on table public.deck_signup_allow is 'Short-lived approvals written by the deck-staff-admin function just before it creates a login. Nobody else can read or write it.';
alter table public.deck_signup_allow enable row level security;
revoke all on public.deck_signup_allow from anon, authenticated;

create function public.deck_signup_permit(p_email text) returns void
language sql security definer set search_path = '' as $$
  insert into public.deck_signup_allow (email) values (lower(trim(p_email)))
  on conflict (email) do update set created_at = now();
$$;
revoke execute on function public.deck_signup_permit(text) from public, anon, authenticated;
grant execute on function public.deck_signup_permit(text) to service_role;

create function public.deck_block_unapproved_signup() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.deck_signup_allow where created_at < now() - interval '10 minutes';
  if exists (select 1 from public.deck_signup_allow where email = lower(new.email)) then
    delete from public.deck_signup_allow where email = lower(new.email);
    return new;
  end if;
  raise exception 'Sign-ups are closed. Ask the AOS owner for a Deck Studio login.' using errcode = 'DS403';
end $$;
revoke execute on function public.deck_block_unapproved_signup() from public, anon, authenticated;
create trigger deck_block_unapproved_signup before insert on auth.users
  for each row execute function public.deck_block_unapproved_signup();

-- Everything the caller may see, for a backup file. Row-level security decides what that is: the owner gets every
-- project; a salesperson gets their own.
create function public.deck_export_all(p_history boolean default false) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'exported_at', now(),
    'projects', coalesce(jsonb_agg(jsonb_build_object(
      'id', d.id, 'name', d.name, 'customer_name', d.customer_name, 'site_address', d.site_address, 'kind', d.kind,
      'parent_id', d.parent_id, 'owner_name', public.deck_staff_name(d.owner_id), 'version', d.version,
      'created_at', d.created_at, 'updated_at', d.updated_at, 'deleted_at', d.deleted_at, 'design', d.design, 'meta', d.meta,
      'history', case when p_history then (
        select coalesce(jsonb_agg(jsonb_build_object('version', v.version, 'name', v.name, 'save_kind', v.save_kind,
          'saved_at', v.saved_at, 'saved_by', public.deck_staff_name(v.saved_by), 'design', v.design, 'meta', v.meta)
          order by v.version), '[]'::jsonb)
        from public.deck_project_versions v where v.project_id = d.id) end)
      order by d.updated_at desc), '[]'::jsonb))
  from public.deck_projects d
  where public.is_staff();
$$;
revoke execute on function public.deck_export_all(boolean) from public, anon;
grant execute on function public.deck_export_all(boolean) to authenticated;

create function public.deck_ping() returns text
language sql stable security invoker set search_path = '' as $$ select 'ok'::text $$;
revoke execute on function public.deck_ping() from public;
grant execute on function public.deck_ping() to anon, authenticated;
