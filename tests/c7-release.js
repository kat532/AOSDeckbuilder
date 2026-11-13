// V5.3 C7 release fixes (owner "Final C7 Repair Authorization", 12 Nov 2026). Shared by the focused tests and by
// the older comparison guards, which keep comparing EVERYTHING else exactly.
//
// B1/B2 display names. The STORED values in designs and saved files are unchanged (checked by the focused tests);
// only what is shown on screen, in the customer PDF and in the concept file changes:
//   B1 decking: no manufacturer is named and the colors are shown as concept colors (not verified products);
//   B2 railing: the owner's Westbury names (W01 Tuscany C10, W02 Fine Texture finishes).
// B4: a customer PDF requested for a design with unresolved warnings first shows an internal confirmation.
'use strict';
const assert = require('node:assert/strict');

const DECK_MATERIAL_LABEL = { 'TimberTech Terrain': 'Concept composite decking', 'TimberTech Advanced PVC': 'Concept PVC decking' };
const DECK_MATERIAL_SHORT = { 'TimberTech Terrain': 'Composite (concept)', 'TimberTech Advanced PVC': 'PVC (concept)' };
const DECK_COLOR_LABEL = { 'Brown Oak': 'Warm Brown', 'Rustic Elm': 'Dark Brown', 'Sandy Birch': 'Sand', 'Silver Maple': 'Silver Gray', 'Stone Ash': 'Ash Gray' };
const RAIL_STYLE_LABEL = { 'Westbury Tuscany': 'Westbury Tuscany C10', 'No rail product selected': 'No rail product selected' };
const RAIL_COLOR_LABEL = { 'Textured Black': 'Black Fine Texture', Bronze: 'Bronze Fine Texture', White: 'White Fine Texture' };
const CONCEPT_SUB = 'Concept color · product confirmed by AOS';
// Wording that must never appear in a customer view any more (B1): manufacturer names and the legacy names.
const LEGACY_CUSTOMER_TEXT = /TimberTech|Terrain|Advanced PVC|Brown Oak|Rustic Elm|Sandy Birch|Silver Maple|Stone Ash|Textured Black/;

const deck = (v) => DECK_COLOR_LABEL[v] || v;
// The approved B1/B2 display text for one line of an OLDER build's customer PDF selections (exact line forms only).
function releaseLine(t) {
  let m;
  if ((m = /^(TimberTech Terrain|TimberTech Advanced PVC) · (.+)$/.exec(t))) return `${DECK_MATERIAL_LABEL[m[1]]} · ${deck(m[2])}`;
  if ((m = /^(Single|Double) · (.+)$/.exec(t))) return `${m[1]} · ${deck(m[2])}`;
  if ((m = /^(\d+ rows?) · (.+)$/.exec(t))) return `${m[1]} · ${deck(m[2])}`;
  if ((m = /^(Westbury Tuscany|No rail product selected) · (.+)$/.exec(t))) return `${RAIL_STYLE_LABEL[m[1]]} · ${RAIL_COLOR_LABEL[m[2]] || m[2]}`;
  if ((m = /^Edge (\d+): (?:(Westbury Tuscany|No rail product selected) · )?(Textured Black|Bronze|White)$/.exec(t))) return `Edge ${m[1]}: ${m[2] ? RAIL_STYLE_LABEL[m[2]] + ' · ' : ''}${RAIL_COLOR_LABEL[m[3]]}`;
  return t;
}
// An older build's PDF text list with the approved labels: every line is mapped by releaseLine, and the one new
// line (the concept-color note) is inserted under the Decking selection. Nothing else may differ.
function pdfTextsWithReleaseLabels(texts) {
  const out = [];
  for (const t of texts) { const r = releaseLine(t); out.push(r); if (r !== t && /^Concept (composite|PVC) decking · /.test(r)) out.push(CONCEPT_SUB); }
  return out;
}
function pdfWithReleaseLabels(sum) {
  const o = JSON.parse(JSON.stringify(sum));
  for (const p of o.pages || []) p.texts = pdfTextsWithReleaseLabels(p.texts || []);
  return o;
}
// B4: after a customer PDF (or concept file) is requested in THIS build, the internal check appears exactly when the
// design has unresolved warnings; the test confirms it lists that number and then continues explicitly.
// Older builds have no such check (no releaseFixes hook) and are left alone.
async function throughPdfCheck(page) {
  const rf = await page.evaluate(() => window.AOSDeckStudioTest.releaseFixes ? window.AOSDeckStudioTest.releaseFixes() : null);
  if (!rf) return null;
  if (rf.issues.total) {
    await page.locator('#pdfConfirm').waitFor({ state: 'visible', timeout: 15000 });
    assert.match(await page.locator('#pdfConfirmTitle').innerText(), new RegExp(`^${rf.issues.total} unresolved design warning`));
    await page.locator('#pdfConfirmGo').click();
  } else assert.equal(await page.locator('#pdfConfirm').isVisible(), false, 'no warnings: the streamlined PDF flow is unchanged');
  return rf.issues;
}
module.exports = { DECK_MATERIAL_LABEL, DECK_MATERIAL_SHORT, DECK_COLOR_LABEL, RAIL_STYLE_LABEL, RAIL_COLOR_LABEL, CONCEPT_SUB, LEGACY_CUSTOMER_TEXT, releaseLine, pdfTextsWithReleaseLabels, pdfWithReleaseLabels, throughPdfCheck };
