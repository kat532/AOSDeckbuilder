-- AOS Deck Studio: live check against the real aos-deck-studio Supabase project (owner request, 7 Dec 2026).
--
-- Runs inside the project's database and calls the project's own public endpoints (Auth sign-in, the database API and
-- the staff function) exactly as the Deck Studio app does, signed in as the real staff logins. Each check is recorded
-- in a results table. Every project it creates is named "LIVE TEST" and is soft-deleted at the end.
--
-- Placeholders filled in at run time and never committed with values: {{URL}} {{KEY}} (public publishable key)
-- {{ANDREW_EMAIL}} {{ANDREW_PW}} {{JAMES_EMAIL}} {{JAMES_PW}} {{RUN}}. The passwords used are short-lived test
-- passwords that are replaced as soon as the check has run.
create extension if not exists http with schema extensions;

create temp table live_results (n serial, area text, check_name text, ok boolean, detail text);

create function pg_temp.call(p_method text, p_path text, p_token text, p_body jsonb) returns jsonb
language plpgsql as $$
declare r extensions.http_response; hs extensions.http_header[];
begin
  hs := array[extensions.http_header('apikey', '{{KEY}}')];
  if p_token is not null then hs := hs || extensions.http_header('Authorization', 'Bearer ' || p_token); end if;
  select * into r from extensions.http((p_method, '{{URL}}' || p_path, hs, 'application/json', coalesce(p_body::text, ''))::extensions.http_request);
  return jsonb_build_object('status', r.status, 'body',
    case when r.content ~ '^\s*[\[{"]' or r.content ~ '^\s*-?[0-9]' or r.content ~ '^\s*(true|false|null)\s*$' then r.content::jsonb else to_jsonb(r.content) end);
end $$;

create function pg_temp.rpc(p_token text, p_fn text, p_args jsonb default '{}') returns jsonb
language sql as $$ select pg_temp.call('POST', '/rest/v1/rpc/' || p_fn, p_token, p_args) $$;

create function pg_temp.login(p_email text, p_pw text) returns jsonb
language sql as $$ select pg_temp.call('POST', '/auth/v1/token?grant_type=password', null, jsonb_build_object('email', p_email, 'password', p_pw)) $$;

create function pg_temp.ok(p_area text, p_name text, p_cond boolean, p_detail text default null) returns void
language sql as $$ insert into live_results (area, check_name, ok, detail) values (p_area, p_name, coalesce(p_cond, false), p_detail) $$;

do $$
declare
  r jsonb; a_tok text; j_tok text; j_tok2 text; pid uuid; rev uuid; v int; ids jsonb; stranger text := 'walk-in-{{RUN}}@example.com';
  design jsonb := jsonb_build_object('project', 'LIVE TEST {{RUN}} Smith deck', 'shape', 'rectangle', 'width', 16, 'depth', 12, 'height', 4);
begin
  -- Sign-in
  r := pg_temp.login('{{ANDREW_EMAIL}}', 'not-the-password-{{RUN}}');
  perform pg_temp.ok('Sign-in', 'Wrong password is refused', (r->>'status')::int = 400 and r->'body'->>'access_token' is null, r->'body'->>'error_code');
  r := pg_temp.login('{{JAMES_EMAIL}}', 'not-the-password-{{RUN}}');
  perform pg_temp.ok('Sign-in', 'Wrong password is refused (James)', (r->>'status')::int = 400 and r->'body'->>'access_token' is null, r->'body'->>'error_code');
  r := pg_temp.login('nobody-{{RUN}}@example.com', 'whatever-password-1');
  perform pg_temp.ok('Sign-in', 'Unknown email is refused', (r->>'status')::int = 400, r->'body'->>'error_code');
  r := pg_temp.login('{{ANDREW_EMAIL}}', '{{ANDREW_PW}}'); a_tok := r->'body'->>'access_token';
  perform pg_temp.ok('Sign-in', 'Andrew signs in', a_tok is not null, r->>'status');
  r := pg_temp.login('{{JAMES_EMAIL}}', '{{JAMES_PW}}'); j_tok := r->'body'->>'access_token';
  perform pg_temp.ok('Sign-in', 'James signs in', j_tok is not null, r->>'status');

  r := pg_temp.call('POST', '/auth/v1/signup', null, jsonb_build_object('email', stranger, 'password', 'walk-in-password-1'));
  perform pg_temp.ok('Sign-up', 'A public sign-up is refused', (r->>'status')::int >= 400, (r->>'status') || ' ' || coalesce(r->'body'->>'error_code', r->'body'->>'msg', ''));
  perform pg_temp.ok('Sign-up', 'No login was created for it', not exists (select 1 from auth.users where email = stranger));

  -- Roles
  r := pg_temp.rpc(a_tok, 'deck_whoami')->'body';
  perform pg_temp.ok('Roles', 'Andrew is the owner: sees all, edits all, manages staff',
    r->>'role' = 'owner' and (r->>'sees_all')::bool and (r->>'edits_all')::bool and (r->>'manages_staff')::bool, r->>'role');
  r := pg_temp.rpc(j_tok, 'deck_whoami')->'body';
  perform pg_temp.ok('Roles', 'James is sales: designs, sees only his own, cannot manage staff',
    r->>'role' = 'sales' and (r->>'can_design')::bool and not (r->>'sees_all')::bool and not (r->>'manages_staff')::bool, r->>'role');
  r := pg_temp.rpc(null, 'deck_list_projects', '{"p_scope":"all"}');
  perform pg_temp.ok('Roles', 'Signed-out visitors cannot list projects', (r->>'status')::int >= 400, r->>'status');
  r := pg_temp.rpc(null, 'deck_export_all');
  perform pg_temp.ok('Roles', 'Signed-out visitors cannot export projects', (r->>'status')::int >= 400, r->>'status');
  r := pg_temp.rpc(j_tok, 'deck_staff_list');
  perform pg_temp.ok('Roles', 'James cannot open the staff list', r->'body'->>'code' = 'DS403', r->'body'->>'code');
  r := pg_temp.call('POST', '/functions/v1/deck-staff-admin', j_tok, '{"action":"create","email":"x-{{RUN}}@example.com","fullName":"X","role":"sales","password":"some-password-123"}');
  perform pg_temp.ok('Roles', 'James cannot create logins', (r->>'status')::int = 403, r->'body'->>'error');
  r := pg_temp.call('POST', '/functions/v1/deck-staff-admin', null, '{"action":"bootstrap","code":"0000000000000000000000000000000000000000","password":"some-password-123"}');
  perform pg_temp.ok('Roles', 'Setup codes cannot be guessed', (r->>'status')::int = 403, r->'body'->>'error');
  r := pg_temp.rpc(a_tok, 'deck_staff_list');
  perform pg_temp.ok('Roles', 'Andrew sees the team (Andrew and James)', (r->>'status')::int = 200 and jsonb_array_length(r->'body') >= 2, jsonb_array_length(r->'body')::text);

  -- James: save, close, reopen
  r := pg_temp.rpc(j_tok, 'deck_save_project', jsonb_build_object('p_id', null, 'p_base_version', 0, 'p_name', 'LIVE TEST {{RUN}} Smith deck', 'p_design', design, 'p_meta', '{}'::jsonb, 'p_save', 'manual'));
  pid := (r->'body'->>'id')::uuid;
  perform pg_temp.ok('James saves', 'New project saved (version 1)', pid is not null and (r->'body'->>'version')::int = 1, r->>'status');
  r := pg_temp.rpc(j_tok, 'deck_save_project', jsonb_build_object('p_id', pid, 'p_base_version', 1, 'p_name', 'LIVE TEST {{RUN}} Smith deck', 'p_design', design || '{"width":18}', 'p_meta', '{}'::jsonb, 'p_save', 'manual'));
  perform pg_temp.ok('James saves', 'Edit saved (version 2)', (r->'body'->>'version')::int = 2, r->>'status');
  r := pg_temp.rpc(j_tok, 'deck_save_project', jsonb_build_object('p_id', pid, 'p_base_version', 2, 'p_name', 'LIVE TEST {{RUN}} Smith deck', 'p_design', design || '{"width":18,"depth":13}', 'p_meta', '{}'::jsonb, 'p_save', 'auto'));
  perform pg_temp.ok('James saves', 'Autosave saved (version 3)', (r->'body'->>'version')::int = 3, r->>'status');
  -- Signs out, then signs in again (a new session, as on another computer) and reopens it
  perform pg_temp.call('POST', '/auth/v1/logout', j_tok, null);
  r := pg_temp.login('{{JAMES_EMAIL}}', '{{JAMES_PW}}'); j_tok := r->'body'->>'access_token';
  r := pg_temp.rpc(j_tok, 'deck_list_projects', '{"p_scope":"mine"}');
  perform pg_temp.ok('James reopens', 'His project is in his list after signing in again', exists (select 1 from jsonb_array_elements(r->'body') e where (e->>'id')::uuid = pid), null);
  r := pg_temp.rpc(j_tok, 'deck_get_project', jsonb_build_object('p_id', pid))->'body';
  perform pg_temp.ok('James reopens', 'It reopens exactly as last saved (version 3, 18 x 13)',
    (r->>'version')::int = 3 and (r->'design'->>'width')::int = 18 and (r->'design'->>'depth')::int = 13 and (r->>'can_edit')::bool, r->>'version');

  -- Andrew: sees and opens James's project; cannot overwrite it by accident
  r := pg_temp.rpc(a_tok, 'deck_list_projects', '{"p_scope":"all"}');
  perform pg_temp.ok('Andrew', 'James''s project is in Andrew''s "All projects" list',
    exists (select 1 from jsonb_array_elements(r->'body') e where (e->>'id')::uuid = pid and e->>'owner_name' = 'James'), null);
  r := pg_temp.rpc(a_tok, 'deck_get_project', jsonb_build_object('p_id', pid))->'body';
  perform pg_temp.ok('Andrew', 'Andrew opens it (same design, owner James)', (r->'design'->>'width')::int = 18 and r->>'owner_name' = 'James', r->>'owner_name');
  r := pg_temp.rpc(a_tok, 'deck_save_project', jsonb_build_object('p_id', pid, 'p_base_version', 2, 'p_name', 'x', 'p_design', design || '{"width":30}', 'p_meta', '{}'::jsonb, 'p_save', 'manual'));
  perform pg_temp.ok('No overwrites', 'A save from an older copy is refused (changed elsewhere)', r->'body'->>'code' = 'DS409', r->'body'->>'code');
  r := pg_temp.rpc(a_tok, 'deck_create_revision', jsonb_build_object('p_source', pid));
  rev := (r->'body'->>'id')::uuid;
  perform pg_temp.ok('Andrew', 'Andrew makes a production copy linked to James''s design', rev is not null and (r->'body'->>'parent_id')::uuid = pid, r->'body'->>'name');
  r := pg_temp.rpc(a_tok, 'deck_save_project', jsonb_build_object('p_id', rev, 'p_base_version', 1, 'p_name', 'LIVE TEST {{RUN}} Smith deck — production', 'p_design', design || '{"width":20}', 'p_meta', '{}'::jsonb, 'p_save', 'manual'));
  perform pg_temp.ok('Andrew', 'Andrew edits the production copy', (r->'body'->>'version')::int = 2, r->>'status');
  r := pg_temp.rpc(j_tok, 'deck_get_project', jsonb_build_object('p_id', pid))->'body';
  perform pg_temp.ok('No overwrites', 'James''s design is untouched (still version 3, 18 wide)', (r->>'version')::int = 3 and (r->'design'->>'width')::int = 18, r->>'version');
  r := pg_temp.rpc(j_tok, 'deck_get_project', jsonb_build_object('p_id', rev));
  perform pg_temp.ok('Roles', 'James cannot open Andrew''s production copy', r->'body'->>'code' = 'DS404', r->'body'->>'code');

  -- Two computers, one project
  r := pg_temp.login('{{JAMES_EMAIL}}', '{{JAMES_PW}}'); j_tok2 := r->'body'->>'access_token';
  r := pg_temp.rpc(j_tok, 'deck_save_project', jsonb_build_object('p_id', pid, 'p_base_version', 3, 'p_name', 'LIVE TEST {{RUN}} Smith deck', 'p_design', design || '{"width":19}', 'p_meta', '{}'::jsonb, 'p_save', 'manual'));
  perform pg_temp.ok('No overwrites', 'Computer A saves (version 4)', (r->'body'->>'version')::int = 4, r->>'status');
  r := pg_temp.rpc(j_tok2, 'deck_save_project', jsonb_build_object('p_id', pid, 'p_base_version', 3, 'p_name', 'LIVE TEST {{RUN}} Smith deck', 'p_design', design || '{"width":25}', 'p_meta', '{}'::jsonb, 'p_save', 'auto'));
  perform pg_temp.ok('No overwrites', 'Computer B, still on version 3, is stopped and told who changed it',
    r->'body'->>'code' = 'DS409' and r->'body'->>'details' like '%James%', r->'body'->>'code');

  -- History and recovery
  r := pg_temp.rpc(j_tok, 'deck_list_versions', jsonb_build_object('p_id', pid));
  perform pg_temp.ok('History', 'History keeps the first save and every manual save (versions 1, 2 and 4)',
    (select array_agg((e->>'version')::int) from jsonb_array_elements(r->'body') e) @> array[1,2,4],
    (select string_agg(e->>'version' || ' ' || (e->>'save_kind'), ', ' order by (e->>'version')::int) from jsonb_array_elements(r->'body') e));
  r := pg_temp.rpc(j_tok, 'deck_get_version', jsonb_build_object('p_id', pid, 'p_version', 1))->'body';
  perform pg_temp.ok('History', 'An old version opens with its own design (16 wide)', (r->'design'->>'width')::int = 16, null);
  r := pg_temp.rpc(j_tok, 'deck_restore_version', jsonb_build_object('p_id', pid, 'p_version', 1, 'p_base_version', 4));
  perform pg_temp.ok('History', 'Restoring version 1 makes a new version 5; nothing is erased', (r->'body'->>'version')::int = 5, r->>'status');
  r := pg_temp.rpc(j_tok, 'deck_get_project', jsonb_build_object('p_id', pid))->'body';
  perform pg_temp.ok('History', 'The restored design is current (16 wide)', (r->'design'->>'width')::int = 16 and (r->>'version')::int = 5, null);
  r := pg_temp.rpc(j_tok, 'deck_set_deleted', jsonb_build_object('p_id', pid, 'p_deleted', true));
  perform pg_temp.ok('Recovery', 'James deletes it', r->'body'->>'deleted_at' is not null, r->>'status');
  r := pg_temp.rpc(a_tok, 'deck_list_projects', '{"p_scope":"all","p_deleted":true}');
  perform pg_temp.ok('Recovery', 'It is in Recently deleted', exists (select 1 from jsonb_array_elements(r->'body') e where (e->>'id')::uuid = pid), null);
  r := pg_temp.rpc(j_tok, 'deck_save_project', jsonb_build_object('p_id', pid, 'p_base_version', 5, 'p_name', 'x', 'p_design', design, 'p_meta', '{}'::jsonb, 'p_save', 'auto'));
  perform pg_temp.ok('Recovery', 'A deleted project cannot be saved over', r->'body'->>'code' = 'DS410', r->'body'->>'code');
  r := pg_temp.rpc(a_tok, 'deck_set_deleted', jsonb_build_object('p_id', pid, 'p_deleted', false));
  perform pg_temp.ok('Recovery', 'Andrew restores it', (r->>'status')::int = 200 and r->'body'->>'deleted_at' is null, r->>'status');
  r := pg_temp.rpc(j_tok, 'deck_get_project', jsonb_build_object('p_id', pid))->'body';
  -- Deleting and restoring each count as a change (the version moves on), so an older open copy cannot overwrite them
  perform pg_temp.ok('Recovery', 'It is back for James: same design, newer version', (r->>'version')::int > 5 and r->>'deleted_at' is null and (r->'design'->>'width')::int = 16, r->>'version');

  -- Backup
  r := pg_temp.rpc(a_tok, 'deck_export_all', '{"p_history":true}')->'body';
  perform pg_temp.ok('Backup', 'Andrew''s backup holds every project with full history',
    exists (select 1 from jsonb_array_elements(r->'projects') e where (e->>'id')::uuid = pid and jsonb_array_length(e->'history') >= 4)
    and exists (select 1 from jsonb_array_elements(r->'projects') e where (e->>'id')::uuid = rev), jsonb_array_length(r->'projects')::text);
  r := pg_temp.rpc(j_tok, 'deck_export_all')->'body';
  perform pg_temp.ok('Backup', 'James''s backup holds only his own projects',
    exists (select 1 from jsonb_array_elements(r->'projects') e where (e->>'id')::uuid = pid)
    and not exists (select 1 from jsonb_array_elements(r->'projects') e where (e->>'id')::uuid = rev), null);
  r := pg_temp.rpc(null, 'deck_ping');
  perform pg_temp.ok('Keep-awake', 'The keep-awake check answers', r->>'body' = 'ok', r->>'status');

  -- Tidy up: the test projects go to Recently deleted; the test sessions are signed out
  perform pg_temp.rpc(a_tok, 'deck_set_deleted', jsonb_build_object('p_id', rev, 'p_deleted', true));
  perform pg_temp.rpc(j_tok, 'deck_set_deleted', jsonb_build_object('p_id', pid, 'p_deleted', true));
  perform pg_temp.call('POST', '/auth/v1/logout', a_tok, null);
  perform pg_temp.call('POST', '/auth/v1/logout', j_tok, null);
  perform pg_temp.call('POST', '/auth/v1/logout', j_tok2, null);
end $$;

select area, check_name, ok, detail from live_results order by n;
