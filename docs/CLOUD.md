# AOS Deck Studio: logins and cloud projects

Deck Studio stays a single `index.html` served by the Cloudflare Worker. Logins and project storage use a dedicated
Supabase project, **aos-deck-studio** (`doavvefoasyqktvcxkfx`, Free plan, us-east-2). The AOS website's Supabase project
is separate and untouched. There is no other server.

## How it fits together

| Piece | Where | What it holds |
|---|---|---|
| `index.html` | Cloudflare Worker | The app, the pinned Supabase client (`vendor/supabase-js-2.120.0.umd.js`, MIT), the cloud module (`scripts/cloud-ui.js`) and the **public** project URL and publishable key (`AOS_CLOUD_CONFIG`). The publishable key is designed to be in browser code: it names the project and grants nothing by itself. Nothing secret is in the page. |
| `supabase/migrations/2026120711…14…sql` | Supabase database | Staff roles, `deck_projects`, `deck_project_versions`, row-level security, the `deck_*` functions, one-time setup codes, the closed sign-up rule, backup export and the keep-awake check. |
| `supabase/functions/deck-staff-admin` | Supabase Edge Function | Owner-only "create login" and "reset password". The service key is supplied by Supabase at run time and never leaves Supabase. Deployed with JWT checking off at the gateway, because the function checks the caller itself. |
| `.github/workflows/keep-cloud-awake.yml` | GitHub Actions | A daily "are you there?" call so the Free project is not paused. Runs once merged into `main`. |

After editing `scripts/cloud-ui.js`, or updating the vendored client, run `node scripts/build-cloud.js`.
`node scripts/build-cloud.js --check` (run by the tests) fails if `index.html` is out of date.

Automated test browsers (Playwright, `navigator.webdriver`) never connect to the real project: the app runs as
"this computer only" unless a test supplies its own stand-in (`window.__AOS_CLOUD_TEST`). Test runs cannot touch real data.

## Who can do what

These rules are enforced by the database, never by the browser.

| Role (`staff_profiles.role`, active) | Deck Studio |
|---|---|
| owner | Every project: open, edit, history, restore, production copies, full backup. Team and logins. |
| admin | Every project: open, edit, history, restore, production copies, full backup. |
| estimator | Sees every project; edits their own; production copies. Other people's projects open view-only ("Save as my copy"). |
| sales | Creates projects; sees and edits only their own. |
| viewer, or inactive | No access. Sees "No Deck Studio access yet". |

**Sign-ups are closed.** A login can be created only by the `deck-staff-admin` function. It approves that one email in
`deck_signup_allow` moments before creating the login, and a database trigger on `auth.users` refuses every other new
login. This holds even if the dashboard's "Allow new users to sign up" switch is on. For tidiness, switch it off anyway:
Supabase dashboard › aos-deck-studio › Authentication › Sign In / Providers. Note that the dashboard's own "Add user"
button is refused too, which is intended: add people from Deck Studio's Team panel.

## Saving and recovery

- **Autosave:** about 2.5 s after a change. The header shows "Saved 2:41 PM" (to AOS cloud), "Saving…", "Offline — saved on this computer", "Not saved — changed elsewhere" or "View only".
- **Save project:** always records a named version.
- **No silent overwrite:** every save carries the version it was based on. If the project changed elsewhere, the save is refused and Deck Studio offers "Save mine as a copy" or "Open the latest". When choosing "Open the latest", your changes are first kept in this browser as a recovery copy. Deleting and restoring also move the version on, so an old open copy cannot overwrite them.
- **Offline:** changes wait in this browser (`aosDeckStudio.cloudOutbox`) and upload when the connection returns.
  - If the cloud copy changed meanwhile, the offline work is saved as "… (offline changes)", so nothing is lost.
- **History:** the first save, every Save project, and an autosave checkpoint at most every 10 minutes. Projects › History › Restore makes the old version the newest one; nothing is erased. History rows cannot be changed or deleted from the app.
- **Deleting:** a project moves to Recently deleted and can be restored. There is no hard delete from the app.
- **Production copies:** the owner (or an estimator) makes a linked production copy of a sales design. The sales design is never changed by it.

## Backups on the Free plan

The Free plan has no downloadable database backups, so Deck Studio makes its own:

- **Back up:** Account menu › "Back up all AOS projects" (the owner and admins get every project, deleted ones and full history included; others get their own). It downloads one `AOS_Deck_Studio_backup_YYYY-MM-DD.json` file. Keep it with the business files. The account menu shows when this computer last made a backup, and the owner gets a reminder at sign-in once it is more than 30 days old.
- **Restore:** Account menu › "Restore from a backup file…". Every project in the file that is missing from AOS cloud is put back with its latest design. Projects still in the cloud are left exactly as they are, and restoring the same file twice adds nothing twice. Restored projects belong to whoever restores them. The owner can then make them available as needed.
- A single deck design still downloads and opens as before (Projects › Download current / Open file…).

Upgrading to Supabase Pro (about $25 a month) would add daily backups kept 7 days and remove pausing. It isn't needed to start.

## Inactivity on the Free plan

Supabase pauses a Free project after about a week with too little activity. It emails the project owner about a week
before. Data is kept, and a paused project can be resumed with one click for 90 days.

- **Prevention:** the daily keep-awake job (`.github/workflows/keep-cloud-awake.yml`) calls `deck_ping`, which reads and changes nothing. Everyday use of Deck Studio also counts. GitHub stops scheduled jobs in a public repository after 60 days without commits, and emails first. Re-enable it from the Actions tab.
- **If it ever pauses:** Deck Studio shows "AOS cloud is not reachable" with "Work on this computer only", so work can continue and uploads later. To resume: supabase.com/dashboard › aos-deck-studio › Resume project (a few minutes).

## Existing projects

- After signing in, Deck Studio offers to upload the projects saved in that browser (Projects › Upload).
- Each browser project is uploaded once per person. The browser copy is kept and marked as uploaded.
- "Work on this computer only" (on the sign-in screen) keeps the old browser-only behaviour, for site visits without internet. Sign in later to upload.

## Common tasks

- **Add a person:** the owner opens Account › Team and logins › Add a staff login, then gives the person the temporary password. They choose their own at first sign-in. No email is sent.
- **Forgotten password:** Team and logins › Reset password shows a new temporary password on the owner's screen.
- **Remove access:** untick Access, or set the role to "No access". Their projects stay, and the owner still sees them.
- **Turn the cloud off:** set `AOS_CLOUD_CONFIG` to empty strings and rebuild. Deck Studio then saves in the browser as before.

## Tests

- **`tests/cloud-db.test.js`:** the migrations on real Postgres (PGlite) with row-level security. Covers:
  - roles and privacy;
  - conflicts;
  - history;
  - the deleted bin;
  - production copies;
  - uploads;
  - team management and name visibility;
  - setup codes;
  - closed sign-ups;
  - backup export.
- **`tests/cloud-staff-admin.test.js`:** the staff-login rules and the build check.
- **`tests/e2e-cloud.test.js`:** the browser end to end, against `tests/cloud/fake-supabase.js`. That is a local stand-in speaking Supabase's HTTP, running the real SQL and the real staff-login rules. It covers:
  - sign-in;
  - cross-computer reopening;
  - reload persistence;
  - conflicts;
  - roles and privacy;
  - offline upload;
  - history and restore;
  - the deleted bin;
  - uploading browser projects and old files;
  - team logins with first-sign-in password change;
  - sign out;
  - "this computer only";
  - backup and restore;
  - the test-browser safety switch.
- **`tests/live/live-check.sql`:** the live check against the real project. It signs in as the real logins (with short-lived test passwords, replaced afterwards) and checks, over Supabase's public endpoints:
  - sign-in and closed sign-up;
  - roles;
  - save, sign out and reopen;
  - the owner's access;
  - conflict protection;
  - history;
  - recovery;
  - backup;
  - keep-awake.

  Last run 7 Dec 2026: 41 of 41 checks passed. One expectation was corrected: delete and restore move the version on.
