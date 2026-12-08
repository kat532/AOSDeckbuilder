# AOS Deck Studio — December 7 Beta Backlog (post-cloud-release)

Status: **recorded, not started.** Nothing here is implemented in the cloud release (`v5.3/cloud-accounts`). Work
starts in the next development cycle, on its own branch, after the cloud release is live and stable.

## Source (preserved as given)

- Testers: Andrew (owner) and James (sales), together, 7 Dec 2026.
- Project: **Show**. Beta export: `Show_AOS_Beta_Feedback_202612071454.json`. Reported app version: `5.3-c5`.
- Overall ease-of-use rating: **3 out of 5**.
- The export file itself has not been supplied yet. Attach it to the project (or the repository, under
  `docs/beta-feedback/`) so the design it describes can be reopened exactly.

Original feedback, verbatim:

> **BF-01 — Stair lighting**
> The stair riser lights did not visibly illuminate as expected. Investigate the lighting selection, configuration and 3D rendering.
>
> **BF-02 — House Builder geometry**
> We couldn't successfully close a free-drawn house outline when the deck connected to two house edges and included an inside corner.
> Review closure, snapping and inside-corner handling.
>
> **BF-03 — Direct 3D door and window editing**
> James wants to select doors and windows in the 3D view and reposition them directly, including moving them between eligible exterior walls when appropriate.
>
> **BF-04 — Selection highlighting**
> When editing a railing or other component, the selected item should visibly highlight in both the 2D and 3D views so it's obvious what we're modifying.
>
> **BF-05 — Improved snapping**
> Add better snapping and alignment guides for direct 3D editing of railings, stairs, doors and windows.
>
> **Additional observation:** We questioned whether an older build was loading because of RDI decorative privacy screens. These may have been preserved from an older saved design. Verify the build/version before treating this as a defect.

## Triage

| ID | Item | Type | Priority | Size | Depends on |
|---|---|---|---|---|---|
| BF-02 | House Builder: free-drawn outline will not close (deck on two house edges, inside corner) | **Bug** | **P1** — blocks a real job layout | S–M | Reproduce from the *Show* export |
| BF-01 | Stair riser lights not visibly lit | **Bug (to confirm)** — may be a usability issue | **P1** | S | *Show* export; same build check as the observation |
| BF-04 | Selected item highlighted in 2D and 3D | **Usability improvement** | **P2** | M | — (2D highlight can ship alone; 3D part shares BF-03's selection layer) |
| BF-03 | Select and move doors and windows directly in 3D, including onto another eligible wall | **Feature request** | **P3** | L | 3D selection layer (from BF-04), BF-05 snapping |
| BF-05 | Snapping and alignment guides for direct 3D editing (railings, stairs, doors, windows) | **Feature request** | **P3** (with BF-03) | M–L | 3D selection layer; built together with BF-03 |
| OBS-1 | RDI decorative privacy screens appeared — older build? | **Verify first, not a defect yet** | P1 check (minutes) | XS | Build label (now shown in the account menu) |

Suggested order: OBS-1 check → BF-02 → BF-01 → BF-04 (2D, then 3D) → BF-03 + BF-05 together.

## Notes for each item (first look at the code, nothing changed)

**OBS-1 — build check.**
- Every build before the cloud release reported itself as `5.3-c5`, so the version in the export cannot tell builds apart.
- The privacy cleanup (commit `5fe9783`, 6 Dec) hides decorative and unverified RDI screens from the menus. But by design it does not silently remove a screen already saved in a design; it flags it instead.
- So decorative screens on *Show* mean one of two things: either the Cloudflare beta (which predates the cleanup) was in use, or *Show* was saved with them earlier. Both are expected behaviour.
- From the cloud release on, the build is labelled `5.3-cloud1` and shown in the account menu, so this is a one-glance check.

**BF-01 — riser lights.**
- Lights are drawn as emissive (self-lit) surfaces: "unlit by day, glowing at night", and Night preview dims the scene (Step 9 decision, 6 Dec).
- In the normal daytime 3D view a riser light is meant to look like an unlit fixture. That matches "did not visibly illuminate".
- First steps:
  - open *Show* in Night preview;
  - confirm the riser lights were actually added to the stairs (not only chosen in the catalog);
  - check that the riser mount is placed on the riser face and not hidden behind the tread nosing.
- **If the cause is discoverability:** the fix may be a clearer "see it at night" cue.
- **If they don't glow at night either:** it's a rendering bug.

**BF-02 — house outline closure.**
- Free drawing starts from the house walls that touch the deck (the "seed") and closes when a tap lands near the first point.
- With the deck on two house edges, the seed is an L-shaped chain, and the corner between them is an inside corner of the house.
- Likely areas:
  - closing back onto the seed's first point versus its last point;
  - the snap tolerance at the inside corner;
  - orthogonal closure modes rejecting the shape (the "path crosses itself" check).
- Needs the *Show* geometry to reproduce. Then add a regression test for "deck on two house edges with an inside corner".

**BF-04 — selection highlight.**
- 2D already tracks the selected edge, corner and accessory target. A consistent highlight style across railings, stairs, gates and screens is mostly presentation.
- 3D has no object picking today. Highlighting the same item in 3D needs a mapping from model parts back to the selected component. That mapping is also the foundation for BF-03 and BF-05.

**BF-03 / BF-05 — direct 3D editing with snapping.**
- **New capability:** 3D selection (picking), drag handles constrained to a wall plane, and snapping to wall ends, openings, stud spacing and other components.
- **Moving a door between walls:** requires the wall-eligibility rules from the House Builder (exterior walls only, no overlap with the ledger or other openings, minimum distances from corners).
- **Size:** the largest item here. Plan it as its own checkpoint with phone and tablet testing, because touch-dragging in 3D has to coexist with orbiting the view.

## Guardrails

- No change to logins, cloud saving, or the database for any of these items.
- Each item ships behind the existing tests, plus new focused tests, plus the full regression.
- The *Show* design is the reference case for BF-01, BF-02 and OBS-1.
