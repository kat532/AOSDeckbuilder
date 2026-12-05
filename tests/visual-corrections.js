// Owner visual corrections (owner request, 4 Dec 2026). The comparison guards (V5.0 goldens, V5.2 equivalence, d404af5,
// R1 and release-candidate records, release fixes) keep comparing EVERYTHING else exactly. This helper removes exactly the
// outputs the owner asked to change, mirroring tests/rail-inset.js, tests/c7-framing.js and tests/c7-gate-c.js:
//   C3 picture-frame overhang (tests/visual-corrections-c3.test.js checks the new geometry):
//     - the finished decking surface: field boards, picture-frame boards, divider boards and fascia (their parts, the
//       decking materials takeoff, the board/frame/divider counts and the board-course statistics). The finished edge now
//       sits 1.5 in. past the rim face, so these boards are longer/shifted and courses can be added; everything under
//       them (rim, joists, blocking, beams, posts, footings), the stairs and the railings must stay identical.
//   C4 stair balusters (tests/visual-corrections-c4.test.js): the y/h of sloped-flight balusters (connect 'stair-guard');
//     their positions, count and every rail and post stay identical.
//   Final overhang & fascia corrections (5 Dec 2026; tests/visual-corrections-final.test.js): the overhang applies only
//     with a picture frame (unframed decks: decking flush with the rim face), picture-framed landings get the same 1.5 in.
//     overhang, and fascia is a nominal 12 in. board ripped to the framing depth. So the landing decking surface (landing
//     field/frame/fascia parts and the landing decking takeoff) and the new fascia takeoff (materials.fascia) are excepted
//     as well; landing size, framing, posts, footings, stairs and railings stay identical.
//   C1, C2 and C5 do not change the engine model (presentation only).
//   Railing span optimization (owner, 5 Dec 2026; tests/rail-span.test.js checks the new layout): each straight railing run
//     gets the fewest evenly spaced posts its railing product allows, so railing posts, caps, rail and baluster parts,
//     bottom-rail supports, the railing counts (posts, balusters, supports, sections) and the railing takeoff
//     (materials.railing) change. Railing lines, run ends, corners, stair openings and railing LF stay identical (checked
//     there); everything that is not railing stays identical here.
'use strict';
const SPAN_COUNTS = ['railPosts', 'balusters', 'railSupports', 'railSections'], isRailPart = (p) => p.group === 'rail' || p.kind === 'rail-support';
const RAIL_SPAN_KINDS = new Set(['railing-post', 'post-cap', 'top-rail', 'bottom-rail', 'baluster', 'stair-top-rail', 'stair-bottom-rail', 'stair-baluster', 'stair-rail-post', 'rail-support']);
const C3_KINDS = new Set(['field-board', 'picture-frame', 'divider-board', 'fascia', 'landing-board', 'landing-frame', 'landing-fascia']);
const C3_COUNTS = ['fieldBoards', 'borderBoards', 'dividers', 'landingFieldBoards', 'landingFrameBoards', 'landingFieldLF', 'landingFrameLF', 'landingFieldOrderLF', 'landingFrameOrderLF', 'landingFascia'];
const C3_STATS = ['boardCourseWidthsFt', 'boardCourseCount', 'boardCoverageFt', 'boardCourses', 'estimatedPhysicalFieldBoards', 'fieldBoardFragments', 'partCount'];
const drop = (o, keys) => Object.fromEntries(Object.entries(o || {}).filter(([k]) => !keys.includes(k)));
const c4 = (p) => (p.kind === 'stair-baluster' && p.connect === 'stair-guard' ? { ...p, y: 0, h: 0 } : p);
// Full model (plain JSON).
function withoutVisualCorrections(m) {
  const o = JSON.parse(JSON.stringify(m));
  if (o.parts) o.parts = o.parts.filter(p => !C3_KINDS.has(p.kind) && !isRailPart(p)).map(({ id, ...p }) => c4(p));
  if (o.counts) o.counts = drop(o.counts, [...C3_COUNTS, ...SPAN_COUNTS]);
  if (o.stats) o.stats = drop(o.stats, C3_STATS);
  if (o.materials) o.materials = drop(o.materials, ['decking', 'fascia', 'railing']);
  if (o.stats && Array.isArray(o.stats.landings)) o.stats.landings = o.stats.landings.map(l => drop(l, ['decking']));
  const g = o.geometry;
  if (g) { if (g.stair && g.stair.landing) g.stair = { ...g.stair, landing: drop(g.stair.landing, ['decking']) }; if (Array.isArray(g.stairs)) g.stairs = g.stairs.map(st => (st && st.landing ? { ...st, landing: drop(st.landing, ['decking']) } : st)); }
  return o;
}
// engine.js snapshot() form.
function snapshotWithoutVisualCorrections(s) {
  const o = JSON.parse(JSON.stringify(s)); let n = 0;
  for (const k of Object.keys(o.partsByKind || {})) if (C3_KINDS.has(k) || RAIL_SPAN_KINDS.has(k)) { n += o.partsByKind[k]; delete o.partsByKind[k]; }
  if (typeof o.partCount === 'number') o.partCount -= n;
  if (o.counts) o.counts = drop(o.counts, [...C3_COUNTS, ...SPAN_COUNTS]);
  if (o.stats) o.stats = drop(o.stats, C3_STATS);
  if (o.materials) o.materials = drop(o.materials, ['decking', 'fascia', 'railing']);
  if (o.stats && Array.isArray(o.stats.landings)) o.stats.landings = o.stats.landings.map(l => drop(l, ['decking']));
  for (const key of ['parts', 'partList']) if (Array.isArray(o[key])) o[key] = o[key].filter(p => !C3_KINDS.has(p.kind) && !RAIL_SPAN_KINDS.has(p.kind)).map(c4);
  return o;
}
module.exports = { withoutVisualCorrections, snapshotWithoutVisualCorrections, C3_KINDS, C3_COUNTS, C3_STATS };
