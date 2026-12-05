// V5.3 C7 owner UX corrections (12 Nov 2026): the control inventory after R1 (tests/baseline/r1-expected.js) plus
// exactly these owner-requested additions. Everything else must still match R1.
//   1. Shape & Size (every state that shows the shape tools): a visible ✂ Cut Corner button.
//   2. Fix in Design: the census design has one open stair side (stair "b", right side) needing a guard, so its
//      Fix in Design button appears where design checks are shown: Framing & Ledger, the Stairs step with that
//      stair selected, and Review › Internal (above the Materials / Framing tabs).
//   3. Internal beta (owner, 16 Nov 2026): Finish Beta Test in Review & Present (customer and internal views).
//   4. Product library v1.2 (owner, 4 Dec 2026): the decking brand picker on Decking Selection › Main decking adds one
//      button per manufacturer category (Deckorators, MoistureShield, TimberTech, green/brown treated, Trex). Collection
//      and color buttons appear only after a brand is chosen, so the census design shows just these five.
// Owner-approved REMOVALS (owner visual corrections C1, 4 Dec 2026): the "Concept preview (no product selected)" controls
// are removed from the sales UI — the two concept materials and five concept colors on Main decking, and the five concept
// accent colors on Border / stair accent. Each removed control must exist in the R1 inventory (guarded below), so a removal
// can never hide an unrelated missing control.
'use strict';
const { expectedR1 } = require('./r1-expected');
const BRANDS = ['deckorators', 'moistureshield', 'timbertech', 'treated-wood', 'trex'].map(id => `button data-catalog-brand=${id}`);
const CUT = 'button data-action=cut-corner-mode', FIX = 'button data-action=fix-design data-check=stair-guard-b-right', BETA = 'button data-action=beta-finish';
// Railing system improvements (owner, 5 Dec 2026): the Railing style tab is one simple panel for every design: stair targets,
// three featured systems (Westbury Tuscany, RDI Avalon, AOS wood), the system's styles, AOS stock colors (all colors on
// request), and Westbury two-tone on request. The earlier concept product/finish controls are owner-approved removals.
// Railing selection improvements (5 Dec 2026): a compact "Editing" section selector replaces the chip for every edge and stair
// (the chips open from "Change section"); brand cards replace the featured-system cards; collections are one expandable control.
const RAIL_NEW = ['button data-action=rail-target-menu'].concat(
  ['westbury', 'rdi-railing', 'aos-wood-railing'].map(v => `button data-rail-brand=${v}`),
  ['westbury-tuscany--c10', 'westbury-tuscany--c101'].map(v => `button data-rail-model=${v}`),
  ['white-fine-texture', 'bronze-fine-texture', 'black-fine-texture'].map(v => `button data-rail-finish=westbury--${v}`),
  ['button data-action=rail-more', 'button data-action=rail-all-colors', 'button data-action=rail-two-tone'],
  // CCRR-0530 heavy top rail option for Tuscany C10 (owner, 5 Dec 2026)
  ['button data-rail-opt=topRail|standard', 'button data-rail-opt=topRail|heavy'],
  // Drink rail (owner, 5 Dec 2026): Standard rail / Drink rail cards first
  ['button data-rail-type=standard', 'button data-rail-type=drink']);
const RAIL_TARGET_CHIPS = ['1', '2', '3', 'all'].map(v => `button data-action=rail-target data-edge=${v}`);
const RAIL_OLD = ['button data-path=railStyle data-value=Westbury Tuscany', 'button data-path=railStyle data-value=No rail product selected',
  ...['Textured Black', 'Bronze', 'White'].map(v => `button data-path=railColor data-value=${v}`)];
const ADD = {
  '7 Railings · finish, all edges': RAIL_NEW, '7 Railings · finish, custom edge': [...RAIL_NEW, 'button data-action=rail-target-all'],
  '6 Decking Selection · Main decking': BRANDS,
  '1 Shape & Size': [CUT], '1 Shape & Size · edge selected': [CUT], '1 Shape & Size · corner selected': [CUT], '1 Shape & Size · opened from Review': [CUT],
  '3 Framing & Ledger': [FIX], '4 Stairs · second stair': [FIX], '9 Review & Present': [BETA], '9 Review & Present · Internal · Materials': [FIX, BETA], '9 Review & Present · Internal · Framing': [FIX, BETA],
};
const CONCEPT_COLORS = ['Brown Oak', 'Rustic Elm', 'Sandy Birch', 'Silver Maple', 'Stone Ash'];
const REMOVE = {
  '7 Railings · finish, all edges': [...RAIL_OLD, ...RAIL_TARGET_CHIPS], '7 Railings · finish, custom edge': [...RAIL_OLD, ...RAIL_TARGET_CHIPS],
  '6 Decking Selection · Main decking': [...['TimberTech Terrain', 'TimberTech Advanced PVC'].map(v => `button data-path=collection data-value=${v}`), ...CONCEPT_COLORS.map(v => `button data-path=decking data-value=${v}`)],
  '6 Decking Selection · Border / stair accent': CONCEPT_COLORS.map(v => `button data-path=border data-value=${v}`),
};
function expectedUX(base) {
  const r1 = expectedR1(base), states = {};
  for (const [name, list] of Object.entries(r1.states)) {
    const add = ADD[name] || [];
    for (const k of add) if (list.some(c => c.key === k)) throw new Error(`${name} already had ${k}`);
    const remove = REMOVE[name] || [];
    for (const k of remove) if (!list.some(c => c.key === k)) throw new Error(`${name} has no ${k} to remove`);
    states[name] = [...list.filter(c => !remove.includes(c.key)), ...add.map(key => ({ key, hidden: false }))];
  }
  for (const name of Object.keys(REMOVE)) if (!states[name]) throw new Error(`R1 inventory has no state ${name}`);
  for (const name of Object.keys(ADD)) if (!states[name]) throw new Error(`R1 inventory has no state ${name}`);
  return { chrome: r1.chrome, states };
}
module.exports = { expectedUX, REMOVE };
