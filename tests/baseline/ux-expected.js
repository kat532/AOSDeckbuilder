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
'use strict';
const { expectedR1 } = require('./r1-expected');
const BRANDS = ['deckorators', 'moistureshield', 'timbertech', 'treated-wood', 'trex'].map(id => `button data-catalog-brand=${id}`);
const CUT = 'button data-action=cut-corner-mode', FIX = 'button data-action=fix-design data-check=stair-guard-b-right', BETA = 'button data-action=beta-finish';
const ADD = {
  '6 Decking Selection · Main decking': BRANDS,
  '1 Shape & Size': [CUT], '1 Shape & Size · edge selected': [CUT], '1 Shape & Size · corner selected': [CUT], '1 Shape & Size · opened from Review': [CUT],
  '3 Framing & Ledger': [FIX], '4 Stairs · second stair': [FIX], '9 Review & Present': [BETA], '9 Review & Present · Internal · Materials': [FIX, BETA], '9 Review & Present · Internal · Framing': [FIX, BETA],
};
function expectedUX(base) {
  const r1 = expectedR1(base), states = {};
  for (const [name, list] of Object.entries(r1.states)) {
    const add = ADD[name] || [];
    for (const k of add) if (list.some(c => c.key === k)) throw new Error(`${name} already had ${k}`);
    states[name] = [...list, ...add.map(key => ({ key, hidden: false }))];
  }
  for (const name of Object.keys(ADD)) if (!states[name]) throw new Error(`R1 inventory has no state ${name}`);
  return { chrome: r1.chrome, states };
}
module.exports = { expectedUX };
