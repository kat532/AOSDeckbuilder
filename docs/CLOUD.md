# AOS Deck Studio: logins and cloud projects

Deck Studio stays a single `index.html` served by the Cloudflare Worker. Logins and project storage use AOS's existing
Supabase project (the same staff accounts as the rest of the AOS system). There is no other server.

## How it fits together

| Piece | Where | What it holds |
|---|---|---|
| `index.html` | Cloudflare Worker | The app, the pinned Supabase client (`vendor/supabase-js-2.120.0.umd.js`, MIT), the cloud module (`scripts/cloud-ui.js`) and the **public** project URL and publishable key (`AOS_CLOUD_CONFIG`). Nothing secret. |
| `supabase/migrations/20261207120000_deck_studio_cloud_projects.sql` | Supabase database | `deck_projects`, `deck_project_versions`, row-level security and the `deck_*` functions. Additive: no existing table is changed. |
| `supabase/functions/deck-staff-admin` | Supabase Edge Function | Owner-only "create login" and "reset password". The service key is supplied by Supabase at run time and never leaves Supabase. |

After editing `scripts/cloud-ui.js`, or updating the vendored client, run `node scripts/build-cloud.js`.
`node scripts/build-cloud.js --check` (run by the tests) fails if `index.html` is out of date.

## Who can do what

These rules are enforced by the database, never by the browser.

| Role (`staff_profiles.role`, active) | Deck Studio |
|---|---|
| owner | Every project: open, edit, history, restore, production copies. Team and logins. |
| admin | Every project: open, edit, history, restore, production copies. |
| estimator | Sees every project; edits their own; production copies. Other people's projects open view-only ("Save as my copy"). |
| sales | Creates projects; sees and edits only their own. |
| viewer, or inactive | No access. Sees "No Deck Studio access yet". |

## Saving and recovery

- **Autosave:** about 2.5 s after a change. The header shows "Saved 2:41 PM" (to AOS cloud), "Saving…", "Offline — saved on this computer", "Not saved — changed elsewhere" or "View only".
- **Save project:** always records a named version.
- **No silent overwrite:** every save carries the version it was based on. If the project changed elsewhere, the save is refused and Deck Studio offers "Save mine as a copy" or "Open the latest". When choosing "Open the latest", your changes are first kept in this browser as a recovery copy.
- **Offline:** changes wait in this browser (`aosDeckStudio.cloudOutbox`) and upload when the connection returns.
  - If the cloud copy changed meanwhile, the offline work is saved as "… (offline changes)", so nothing is lost.
- **History:** every Save project, plus an autosave checkpoint at least every 10 minutes. Projects › History › Restore makes the old version the newest one; nothing is erased. History rows cannot be changed or deleted from the app.
- **Deleting:** a project moves to Recently deleted and can be restored. There is no hard delete from the app.
- **Exports:** Projects › Download all (.json) exports every project you can see. "Open file…" still opens any `.json` design file.
- **Database backups:** Supabase Pro takes daily backups, kept 7 days. The Free plan has none, and pauses after a week without use.

## Existing projects

- After signing in, Deck Studio offers to upload the projects saved in that browser (Projects › Upload).
- Each browser project is uploaded once per person. The browser copy is kept and marked as uploaded.
- "Work on this computer only" (on the sign-in screen) keeps the old browser-only behaviour, for site visits without internet. Sign in later to upload.

## Common tasks

- **Add a person:** the owner opens Account › Team and logins › Add a staff login, then gives the person the temporary password. They choose their own at first sign-in. No email is sent.
- **Forgotten password:** Team and logins › Reset password shows a new temporary password.
- **Remove access:** untick Access, or set the role to "No access". Their projects stay, and the owner still sees them.
- **Turn the cloud off:** set `AOS_CLOUD_CONFIG` to empty strings and rebuild. Deck Studio then saves in the browser as before.

## Tests

- **`tests/cloud-db.test.js`:** the migration on real Postgres (PGlite) with row-level security. Covers:
  - roles;
  - privacy;
  - conflicts;
  - history;
  - the deleted bin;
  - production copies;
  - uploads;
  - team management;
  - name visibility.
- **`tests/cloud-staff-admin.test.js`:** the staff-login rules and the build check.
- **`tests/e2e-cloud.test.js`:** the browser end to end, against `tests/cloud/fake-supabase.js`. That is a local stand-in speaking Supabase's HTTP, running the real SQL and the real staff-login rules. It covers:
  - sign-in;
  - cross-computer reopening;
  - reload persistence;
  - conflict handling;
  - roles and privacy;
  - offline upload;
  - history and restore;
  - the deleted bin;
  - uploading existing browser projects;
  - old files;
  - team logins with first-sign-in password change;
  - sign out;
  - "this computer only".
