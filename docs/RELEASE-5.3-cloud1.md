# AOS Deck Studio 5.3-cloud1 — Cloudflare release plan

Status: **ready for owner approval. Not merged, not deployed.** Full regression on `839a3fe`: **848 of 848 passed**, 0 failed (7 Dec 2026).

## What is being released

| | |
|---|---|
| Branch | `v5.3/cloud-accounts` (GitHub `kat532/AOSDeckbuilder`) |
| App build | commit `839a3fe` (`index.html`, label `5.3-cloud1`, shown in the account menu) |
| `index.html` SHA-256 | `88f45ad4c7d9dbc313576d3fd762f69405315bb5cf6fe846275410412ec11b0f` (1,562,327 bytes) |
| Worker | existing `sweet-dawn-8523` (`https://sweet-dawn-8523.andrew-8b7.workers.dev`) — no new Worker, no Cloudflare security setup |
| Cloud | Supabase project `aos-deck-studio` (`doavvefoasyqktvcxkfx`), Free plan — already live and tested |

The release contains everything since the live beta (Dec 3 "Beta Visible Finish"):
- Step 9 lighting and accessories;
- railing, drink rail and privacy work, including the privacy cleanup `5fe9783`;
- the House Builder and its final corrections (through `d56e6ea`);
- logins and cloud saving.

## Untouched

- The AOS website and its Supabase project (`aos-home-solutions-staging`): never modified; it was only read once, during design.
- `main` on GitHub: not merged.
- Cloudflare: no change yet.

## Deploying (after approval)

1. **Keep the current live version for rollback.**
   - Cloudflare keeps previous Worker versions automatically.
   - Also save the live page (open the Worker URL › Save page as… › `live-before-cloud1.html`).
2. **Publish `index.html` from commit `839a3fe` to `sweet-dawn-8523`,** in the same way the Dec 3 beta was published. Either:
   - Andrew uploads it in the Cloudflare dashboard; or
   - Claude does it in Andrew's signed-in Cloudflare dashboard through the browser on his computer, with him watching.
3. **Merge** `v5.3/cloud-accounts` into `main` (a pull request), so the daily keep-awake job starts.

## Smoke test right after deploying (about 10 minutes)

1. Open the Worker URL in a private window: the AOS sign-in screen appears.
2. **Version:** the account menu shows "Deck Studio version 5.3-cloud1".
3. **Andrew:**
   - signs in;
   - opens "Test Log in";
   - changes something: the header shows "Saved to AOS cloud …";
   - closes the browser and reopens: the change is there.
4. **James** (first sign-in with his temporary password):
   - is asked to choose his own password;
   - creates "Smith test";
   - sees only his own projects.
5. **Andrew** sees "Smith test" under All AOS projects. He makes a Production copy and edits it; James's version is unchanged.
6. A wrong password is refused.

## Rollback (if anything is wrong)

- **App:** Cloudflare dashboard › Workers & Pages › `sweet-dawn-8523` › Deployments › choose the deployment before 5.3-cloud1 › Rollback. This takes effect in seconds. Alternatively, upload `live-before-cloud1.html` again.
- **Cloud data is not affected by a rollback.** Projects saved to AOS cloud stay there and reappear when 5.3-cloud1 is published again. The old beta saves only in each browser. If a design is needed while rolled back, first download it from 5.3-cloud1 (Projects › Download current, or Account › Back up all AOS projects); the old beta can open that file with Open file….
- **To switch the cloud off but keep the new build:** set `AOS_CLOUD_CONFIG` to empty strings, rebuild and publish. Everything then saves in the browser as before.
- **Nothing in Supabase needs undoing** for an app rollback.

## Known limits of this release

- **Free plan:** no Supabase-side backups (use Account › Back up). The project pauses after about a week of no use (the keep-awake job runs from `main`; resume is one click in the dashboard).
- **Supabase dashboard:** "Allow new users to sign up" can be switched off for tidiness. Sign-ups are already refused by the database.
- The December 7 beta items (BF-01 to BF-05) are not in this release: see `docs/BACKLOG-beta-2026-12-07.md`.
