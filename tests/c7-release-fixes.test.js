// V5.3 C7 release fixes (owner "Final C7 Repair Authorization", 12 Nov 2026), checked without a browser:
//   - the repairs are presentation/UI only: for every fixture and baseline design the engine output (parts,
//     geometry, counts, alerts, stats) is identical to the approved Gate C3 build (a8dd69f);
//   - stored product IDs and defaults are unchanged (B1/B2 change display names only);
//   - the app's display maps are exactly the approved labels, and no customer label names a manufacturer for
//     the unverified decking (B1) or uses the old railing names (B2);
//   - the B3 cut-corner proposal attributes every golden difference to an approved build and leaves the golden
//     untouched (the golden is re-recorded only after owner approval).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const { loadEngine, snapshot, ROOT } = require('./engine');
const { fixtures } = require('./fixtures');
const { designs } = require('./baseline/designs');
const L = require('./c7-release');

const C3 = 'a8dd69f74b44b7210bc45d7adfdbfad0788a3087';
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const win = loadEngine(), core = win.DeckCore;
const tmp = path.join(os.tmpdir(), `aos-rf-c3-${process.pid}.html`);
fs.writeFileSync(tmp, execFileSync('git', ['show', `${C3}:index.html`], { cwd: ROOT }));
const c3 = loadEngine(tmp).DeckCore; fs.unlinkSync(tmp);
const plain = (v) => JSON.parse(JSON.stringify(v));

test('release fixes change no engine output: every fixture and baseline design equals the approved Gate C3 build', () => {
  const all = { ...fixtures(win), ...Object.fromEntries(Object.entries(designs(win)).map(([k, v]) => [`design:${k}`, v])) };
  assert.ok(Object.keys(all).length > 30);
  for (const [name, raw] of Object.entries(all)) {
    const a = plain(core.make(core.sanitize(raw))), b = plain(c3.make(c3.sanitize(raw)));
    assert.deepEqual(a.parts, b.parts, `${name}: parts (geometry, colors, labels)`);
    assert.deepEqual(a.counts, b.counts, `${name}: counts`); assert.deepEqual(a.alerts, b.alerts, `${name}: alerts`);
    assert.deepEqual(a.stats, b.stats, `${name}: stats`); assert.deepEqual(a.geometry, b.geometry, `${name}: geometry`);
  }
});

test('B1/B2: stored product IDs, palettes and defaults are unchanged', () => {
  assert.deepEqual(plain(core.PALETTES), plain(c3.PALETTES)); assert.deepEqual(plain(core.RAILS), plain(c3.RAILS));
  assert.deepEqual(plain(core.baseIntent()), plain(c3.baseIntent()));
  const q = core.baseIntent();
  assert.equal(q.collection, 'TimberTech Terrain'); assert.equal(q.decking, 'Brown Oak'); assert.equal(q.border, 'Stone Ash');
  assert.equal(q.railStyle, 'Westbury Tuscany'); assert.equal(q.railColor, 'Textured Black');
  // A saved design with the other collection and colors still sanitizes to the same stored values.
  const legacy = { shape: 'rectangle', width: 16, depth: 12, collection: 'TimberTech Advanced PVC', decking: 'Silver Maple', border: 'Rustic Elm', railStyle: 'Westbury Tuscany', railColor: 'Bronze', railEdges: [1, 2], railOverrides: { 1: { railColor: 'White' } } };
  const s = core.sanitize(legacy);
  for (const k of ['collection', 'decking', 'border', 'railStyle', 'railColor']) assert.equal(s[k], legacy[k], k);
  assert.deepEqual(plain(s.railOverrides), { 1: { railColor: 'White' } });
  assert.deepEqual(plain(s), plain(c3.sanitize(legacy)));
});

// The UI display maps, read straight from index.html.
function uiMaps() {
  const pick = (n) => { const m = new RegExp(`const ${n}=(\\{[^;]*\\});`).exec(html); assert.ok(m, `${n} in index.html`); return vm.runInNewContext(`(${m[1]})`); };
  return { DECK_MATERIAL_LABEL: pick('DECK_MATERIAL_LABEL'), DECK_MATERIAL_SHORT: pick('DECK_MATERIAL_SHORT'), DECK_COLOR_LABEL: pick('DECK_COLOR_LABEL'), RAIL_STYLE_LABEL: pick('RAIL_STYLE_LABEL'), RAIL_COLOR_LABEL: pick('RAIL_COLOR_LABEL'), RAIL_FINISH_TO_CONFIRM: pick('RAIL_FINISH_TO_CONFIRM') };
}
test('B1/B2: the app shows exactly the approved display names, for every stored value', () => {
  const m = uiMaps();
  for (const k of ['DECK_MATERIAL_LABEL', 'DECK_MATERIAL_SHORT', 'DECK_COLOR_LABEL', 'RAIL_STYLE_LABEL', 'RAIL_COLOR_LABEL']) assert.deepEqual(plain(m[k]), L[k], k);
  assert.deepEqual(Object.keys(m.DECK_COLOR_LABEL).sort(), Object.keys(core.PALETTES).sort(), 'every decking color has a concept name');
  assert.deepEqual(Object.keys(m.RAIL_COLOR_LABEL).sort(), Object.keys(core.RAILS).sort(), 'every railing finish has a name');
  for (const v of Object.values(m.DECK_MATERIAL_LABEL)) assert.match(v, /^Concept /);
  for (const v of [...Object.values(m.DECK_MATERIAL_LABEL), ...Object.values(m.DECK_MATERIAL_SHORT), ...Object.values(m.DECK_COLOR_LABEL)]) assert.doesNotMatch(v, L.LEGACY_CUSTOMER_TEXT, `B1: no manufacturer or legacy product name in "${v}"`);
  assert.equal(m.RAIL_STYLE_LABEL['Westbury Tuscany'], 'Westbury Tuscany C10');
  assert.deepEqual(Object.values(m.RAIL_COLOR_LABEL).sort(), ['Black Fine Texture', 'Bronze Fine Texture', 'White Fine Texture']);
  // B2: only the finish verified for Tuscany (Black Fine Texture, W02) is shown without an internal confirmation flag.
  assert.deepEqual(plain(m.RAIL_FINISH_TO_CONFIRM), { Bronze: true, White: true });
});
test('B1/B2: customer outputs no longer print the stored names directly', () => {
  const pdfSel = /function pdfSelections\(q,m\)\{[\s\S]*?\n return rows;\}/.exec(html)[0];
  const rvSel = /function reviewSelections\(q,m\)\{[\s\S]*?\n return rows\.join\(''\);\}/.exec(html)[0];
  const rvRail = /function reviewRailing\(q\)\{[\s\S]*?<small>On \$\{where\}<\/small>`;\}/.exec(html)[0];
  const concept = /function exportConcept\(\)\{[\s\S]*?offerFile\(`\$\{filename\(\)\}_AOS_Concept\.html`/.exec(html)[0];
  for (const [label, src] of [['PDF selections', pdfSel], ['Review selections', rvSel], ['Review railing', rvRail], ['concept file', concept]]) {
    assert.doesNotMatch(src, /\$\{(esc\()?q\.(collection|decking|border|railStyle|railColor)\)?\}/, `${label}: stored names are not printed raw`);
    assert.doesNotMatch(src, /\$\{(esc\()?f\.(railStyle|railColor)\)?\}/, `${label}: stored railing finish not printed raw`);
  }
  assert.doesNotMatch(html, /Manufacturer · \$\{esc\(ci\.brand\)\}/, 'B1: the Decking step no longer names TimberTech');
});

test('B1/B2: release labels helper maps older-build PDF lines exactly and only the selection lines', () => {
  assert.equal(L.releaseLine('TimberTech Terrain · Brown Oak'), 'Concept composite decking · Warm Brown');
  assert.equal(L.releaseLine('TimberTech Advanced PVC · Silver Maple'), 'Concept PVC decking · Silver Gray');
  assert.equal(L.releaseLine('Double · Stone Ash'), 'Double · Ash Gray'); assert.equal(L.releaseLine('2 rows · Rustic Elm'), '2 rows · Dark Brown');
  assert.equal(L.releaseLine('Westbury Tuscany · Textured Black'), 'Westbury Tuscany C10 · Black Fine Texture');
  assert.equal(L.releaseLine('Edge 2: White'), 'Edge 2: White Fine Texture'); assert.equal(L.releaseLine('Edge 3: Westbury Tuscany · Bronze'), 'Edge 3: Westbury Tuscany C10 · Bronze Fine Texture');
  for (const t of ['Lap siding · Light Gray', 'Deck sq ft', 'On 3 deck edges + stairs', 'White']) assert.equal(L.releaseLine(t), t);
  assert.deepEqual(L.pdfTextsWithReleaseLabels(['Decking', 'TimberTech Terrain · Brown Oak', 'Horizontal boards']), ['Decking', 'Concept composite decking · Warm Brown', L.CONCEPT_SUB, 'Horizontal boards']);
});

test('B3: the cut-corner proposal attributes every golden difference to an approved build; the golden is untouched', () => {
  const g = path.join(ROOT, 'tests', 'golden', 'cut-corner.json'), sha = () => crypto.createHash('sha256').update(fs.readFileSync(g)).digest('hex');
  const before = sha();
  execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'propose-cut-corner-golden.js')], { cwd: ROOT, stdio: 'pipe' });
  assert.equal(sha(), before, 'proposal script does not write the golden');
  assert.equal(execFileSync('git', ['diff', '--stat', C3, '--', 'tests/golden'], { cwd: ROOT }).toString(), '', 'no golden changed since Gate C3');
  const p = JSON.parse(fs.readFileSync(path.join(ROOT, 'test-results', 'cut-corner-golden-proposal.json'), 'utf8'));
  assert.deepEqual(p.problems, []); assert.equal(p.checks.goldenIsAc2e683Output, true); assert.equal(p.checks.thisBuildEqualsApprovedC3, true);
  for (const [k, v] of Object.entries(p.checks.structuralTargetsKept)) assert.equal(v.same, true, `structural target kept: ${k}`);
  assert.equal(p.keyValues.unresolvedJoistRuns['C7 release fixes (this build)'], 0, 'every corner joist bears');
  const approved = new Set(['6d788ec', 'bd8d529', 'd404af5', '01f16df', 'dcff7d0', 'a8dd69f']);
  for (const d of p.differences) assert.ok(approved.has(d.decidedBy), `${d.key} decided by an approved build (${d.decidedBy})`);
  assert.deepEqual(p.proposedModel, snapshot(win, fixtures(win)['cut-corner']));
});
