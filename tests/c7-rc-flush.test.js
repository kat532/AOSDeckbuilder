// V5.3 C7 release-candidate correction (owner, 13 Nov 2026): "Dropped Beam is duplicating beams and posts".
// Root cause: with FLUSH beams, decks with a cut corner never got a C7 layout. The R1 flush planner grouped joist
// ends only within 0.025 ft, so along a cut edge every corner joist got its own short local-support beam, post and
// footing (all outside the outline, drawn red). The fix gives flush decks one angled flush header at the corner
// joist ends (joined to the R1 perimeter header), with the flush end-bearing check measuring the header's real
// crossing width; dropped-beam framing is unchanged.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { loadEngine, ROOT } = require('./engine');
const { fixtures } = require('./fixtures');
const { designs } = require('./baseline/designs');

const RC = 'cb9d10f';
const tmp = path.join(require('os').tmpdir(), `aos-rc-${process.pid}.html`);
fs.writeFileSync(tmp, execFileSync('git', ['show', `${RC}:index.html`], { cwd: ROOT }));
const old = loadEngine(tmp).DeckCore; fs.unlinkSync(tmp);
const win = loadEngine(), core = win.DeckCore;
// Owner visual corrections (4 Dec 2026): the C3 decking-surface overhang and C4 stair-baluster heights are excepted;
// tests/visual-corrections-c3/c4.test.js check them and tests/baseline/visual-corrections.json pins them.
const { withoutVisualCorrections: VC, snapshotWithoutVisualCorrections: snapVC } = require('./visual-corrections');
const S = (m) => JSON.stringify(VC(m));
const N = (w, d, pts) => pts.map(([x, z]) => [x / w, z / d]);
const CUT = {
  '12x9 45° cut (≈104 sq ft)': [12, 9, [[0, 0], [12, 0], [12, 6], [9, 9], [0, 9]]],
  '10x10 45° cut (≈96 sq ft)': [10, 10, [[0, 0], [10, 0], [10, 7], [7, 10], [0, 10]]],
  '13x9 22.5° cut (≈107 sq ft)': [13, 9, [[0, 0], [13, 0], [13, 5], [8, 9], [0, 9]]],
  '11x10 two cuts': [11, 10, [[0, 0], [11, 0], [11, 6], [8, 9], [3, 10], [0, 10]]],
  '12x10 two cuts': [12, 10, [[0, 0], [12, 0], [12, 7], [9, 10], [2, 10], [0, 8]]],
};
const make = (E, [w, d, p], o) => E.make(E.sanitize({ shape: 'free', width: w, depth: d, height: 3, houseEdges: [0], railEdges: [], points: N(w, d, p), ...o }));
const physical = (m) => ({ beams: m.parts.filter(p => p.kind === 'dropped-beam').length, posts: m.parts.filter(p => p.kind === 'post-6x6').length, footings: m.parts.filter(p => p.kind === 'footing-concept').length });

for (const [name, D] of Object.entries(CUT)) for (const h of [3, 6]) {
  test(`flush on ${name}, ${h} ft: one angled flush header, no per-joist stubs, valid layout; counts = physical members`, () => {
    const was = make(old, D, { beamStyle: 'flush', height: h }), m = make(core, D, { beamStyle: 'flush', height: h }), dr = make(core, D, { beamStyle: 'dropped', height: h });
    // Before: the R1 fallback with local-support stubs (the reported duplication).
    assert.ok(was.framing.structuralReviewRequired && (was.framing.planner === 'legacy-bearing-repair' || was.stats.beamRoles['local-support']), 'reproduces the old fallback');
    // After: a valid C7 layout, every joist bearing, nothing red, no stub beams.
    assert.equal(m.framing.selection, 'c7-best-valid'); assert.equal(m.framing.structuralReviewRequired, false);
    assert.equal(m.stats.unresolvedJoistRuns, 0); assert.equal(m.parts.filter(p => p.structuralFault).length, 0);
    assert.ok(!m.stats.beamRoles['local-support'], 'no local-support stub beams'); assert.ok(m.stats.beamRoles['corner-beam'] >= 1, 'angled flush header(s) along the cut');
    assert.ok(m.parts.filter(p => p.kind === 'dropped-beam').every(p => /flush/.test(p.label)), 'every beam is a flush beam');
    // Displayed quantities equal the physical members; no two posts overlap.
    const ph = physical(m); assert.deepEqual({ beams: m.counts.beams, posts: m.counts.posts, footings: m.counts.footings }, ph);
    const P = m.parts.filter(p => p.kind === 'post-6x6'); for (let i = 0; i < P.length; i++) for (let k = i + 1; k < P.length; k++) assert.ok(Math.hypot(P[i].x - P[k].x, P[i].z - P[k].z) > .9, 'no doubled posts');
    // Never more members than the old fallback, and in line with dropped beams on the same deck.
    assert.ok(ph.beams < physical(was).beams && ph.posts <= physical(was).posts, `${JSON.stringify(physical(was))} -> ${JSON.stringify(ph)}`);
    assert.ok(ph.beams <= physical(dr).beams + 1 && ph.posts <= physical(dr).posts + 1, `flush ${JSON.stringify(ph)} vs dropped ${JSON.stringify(physical(dr))}`);
    // Safeguards stay: production-review notes for the angled header connection are still raised.
    assert.ok(m.alerts.some(a => /angled corner beam|connection/i.test(a.message)), 'connection review note kept');
  });
}

test('dropped beams: every fixture, baseline design and the owner deck are identical to the release candidate', () => {
  const all = { ...fixtures(win), ...designs(win), owner: JSON.parse(fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'owner-irregular-deck.json'), 'utf8')).design };
  for (const [name, q] of Object.entries(all)) {
    const a = S(core.make({ ...q, beamStyle: q.beamStyle || 'dropped' })), b = S(old.make({ ...q, beamStyle: q.beamStyle || 'dropped' }));
    if ((q.beamStyle || 'dropped') === 'dropped') assert.equal(a, b, name);
  }
  for (const D of Object.values(CUT)) assert.equal(S(make(core, D, { beamStyle: 'dropped' })), S(make(old, D, { beamStyle: 'dropped' })), 'dropped cut-corner decks unchanged');
});

test('flush decks with no angled edge are unchanged (square headers keep the exact R1 flush rule)', () => {
  for (const q of [{ shape: 'rectangle', width: 16, depth: 12 }, { shape: 'L', width: 24, depth: 18 }, { shape: 'U', width: 28, depth: 18 }, { shape: 'T', width: 24, depth: 16 }])
    for (const extra of [{}, { houseEdges: [], supportMode: 'freestanding' }]) {
      const d = { ...q, height: 4, beamStyle: 'flush', ...extra };
      assert.equal(S(core.make(core.sanitize(d))), S(old.make(old.sanitize(d))), JSON.stringify(d));
    }
});
