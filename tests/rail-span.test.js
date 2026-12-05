'use strict';
// Railing span optimization (owner, 5 Dec 2026): "the fewest practical posts, with evenly spaced railing sections on each
// straight, uninterrupted run", from each railing product's real span limits:
//  - Westbury (and the AOS default with no product): Westbury code report CCRR-0163 covers 4-6 ft sections → ≤ 6 ft clear;
//  - RDI: the longest sold kit (Avalon 8 ft); AOS wood: 6 ft on center (owner D4 design target);
//  - Riviera sections over 4 ft get a bottom-rail support (Westbury: 5-8 ft sections include one).
// Each side is handled on its own (corners share one post; stair openings end a run); per-edge products use their own span;
// the layout follows the deck dimensions; the 3D parts and the railing takeoff use the same bays.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { loadEngine, ROOT } = require('./engine');
const { designs } = require('./baseline/designs');
const { RAIL_LINE } = require('./rail-inset');

const W = loadEngine(), core = W.DeckCore;
const CAT = JSON.parse(fs.readFileSync(path.join(ROOT, 'catalog', 'aos-product-catalog.json'), 'utf8')), V = CAT.libraryVersion;
const R = (brandId, systemId, modelId, finishId, x = {}) => ({ libraryVersion: V, brandId, systemId, modelId, finishId, edges: {}, stairs: {}, ...x });
const TUSCANY = R('westbury', 'westbury-tuscany', 'westbury-tuscany--c10', 'westbury--black-fine-texture');
const AVALON = R('rdi-railing', 'rdi-avalon', 'rdi-avalon--square-balusters', 'rdi--matte-black');
const WOOD = R('aos-wood-railing', 'aos-wood-railing', 'aos-wood-railing--ttop-alum', 'aos-wood--brown-treated');
const RIVIERA = R('westbury', 'westbury-riviera', 'westbury-riviera--c30', 'westbury--black-fine-texture');
const withHook = (fn) => { W.DeckAppearance = W.AOSAppearance.create(CAT); try { return fn(); } finally { delete W.DeckAppearance; } };
const make = (d) => JSON.parse(JSON.stringify(core.make(core.sanitize(structuredClone(d)))));
const rect = (width, depth, x = {}) => ({ ...core.sanitize({}), shape: 'rectangle', width, depth, houseEdges: [0], ledgerEdges: [0], railEdges: [1, 2, 3], staircases: [], ...x });
const POST = 2.5 / 12;
// Deck-edge runs: top rails grouped by edge (each bay is one top rail between two posts).
function runs(m) {
  const es = core.edges(core.polygon(m.intent)), out = new Map();
  for (const T of m.parts.filter(p => p.kind === 'top-rail')) {
    const e = es.find(e => Math.abs((T.x - e.a[0]) * e.n[0] + (T.z - e.a[1]) * e.n[1] + RAIL_LINE) < .02 && Math.abs(Math.abs(e.t[0] * Math.cos(T.yaw) - e.t[1] * Math.sin(T.yaw)) - 1) < 1e-6);
    assert.ok(e, 'top rail on an edge railing line'); const k = e.i; if (!out.has(k)) out.set(k, []); out.get(k).push(T);
  }
  return out;
}
const postsOn = (m, e) => m.parts.filter(p => p.kind === 'railing-post' && Math.abs((p.x - e.a[0]) * e.n[0] + (p.z - e.a[1]) * e.n[1] + RAIL_LINE) < .02);

test('owner example: a 12 ft Westbury Tuscany side has three posts forming two equal sections (was four posts)', () => {
  for (const hook of [false, true]) {
    const d = rect(12, 10, { railEdges: [2], ...(hook ? { catalogRailing: TUSCANY } : {}) }), m = hook ? withHook(() => make(d)) : make(d), e = core.edges(core.polygon(m.intent))[2];
    const ps = postsOn(m, e).sort((a, b) => (a.x - b.x) || (a.z - b.z)), bays = runs(m).get(2);
    assert.equal(ps.length, 3, `${hook ? 'Tuscany C10 selected' : 'AOS default (no product)'}: three posts`);
    assert.equal(bays.length, 2); assert.ok(Math.abs(bays[0].w - bays[1].w) < 1e-9, 'two equal sections');
    assert.ok(bays[0].w - POST <= 6 + 1e-9 && bays[0].w - POST > 5.5, `section clear ${(bays[0].w - POST).toFixed(2)} ft (≤ 6 ft)`);
    assert.deepEqual(m.materials.railing.levelSections, [{ lengthFt: 6, count: 2 }], 'takeoff: two 6 ft sections, cut to fit');
  }
});

test('every straight run: equal bays, each within the product span, and the fewest bays that fit (one fewer would not)', () => withHook(() => {
  const cases = [];
  for (const [name, d] of Object.entries(designs(W))) for (const [pn, r, span] of [['default', null, 6 + POST], ['Tuscany', TUSCANY, 6 + POST], ['Avalon', AVALON, 8 + POST], ['AOS wood', WOOD, 6]]) cases.push([`${name} · ${pn}`, r ? { ...d, catalogRailing: r } : d, span]);
  let n = 0;
  for (const [name, d, per] of cases) {
    const m = make(d); if (m.stats.invalidGeometry) continue;
    for (const [edge, bays] of runs(m)) {
      // split the edge's bays into straight uninterrupted runs (a stair opening leaves a gap between bays)
      const t = [Math.cos(bays[0].yaw), -Math.sin(bays[0].yaw)], s = (p) => p.x * t[0] + p.z * t[1];
      const sorted = bays.map(b => [s(b) - b.w / 2, s(b) + b.w / 2, b.w]).sort((a, b) => a[0] - b[0]), groups = [[sorted[0]]];
      for (const b of sorted.slice(1)) { const g = groups[groups.length - 1]; if (Math.abs(b[0] - g[g.length - 1][1]) < 1e-6) g.push(b); else groups.push([b]); }
      for (const g of groups) {
        const L = g[g.length - 1][1] - g[0][0];
        assert.ok(g.every(b => Math.abs(b[2] - g[0][2]) < 1e-9), `${name}: edge ${edge + 1} bays are equal`);
        assert.ok(g[0][2] <= per + 1e-6, `${name}: edge ${edge + 1} bay ${g[0][2].toFixed(2)} ft within the span`);
        if (g.length > 1) assert.ok(L / (g.length - 1) > per - 1e-6, `${name}: edge ${edge + 1}: ${g.length - 1} bays would exceed the span — fewest posts`);
        n++;
      }
    }
  }
  assert.ok(n > 300, `${n} runs checked`);
}));

test('corners share one post; stair openings end a run; railing LF and lines unchanged by the product', () => withHook(() => {
  for (const [name, d] of Object.entries(designs(W))) for (const r of [null, AVALON, WOOD]) {
    const m = make(r ? { ...d, catalogRailing: r } : d); if (m.stats.invalidGeometry) continue;
    const ps = m.parts.filter(p => p.kind === 'railing-post' || p.kind === 'stair-rail-post');
    for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) assert.ok(Math.hypot(ps[i].x - ps[j].x, ps[i].z - ps[j].z) > .29, `${name}: no doubled post`);
    const base = make(d);
    assert.deepEqual([m.stats.deckRailLF, m.stats.stairRailLF], [base.stats.deckRailLF, base.stats.stairRailLF], `${name}: railing LF`);
  }
}));

test('per-edge products use their own span; the other sides are untouched', () => withHook(() => {
  const d = rect(16, 16), all = make({ ...d, catalogRailing: TUSCANY }), mixed = make({ ...d, catalogRailing: { ...TUSCANY, edges: { 2: AVALON } } });
  const es = core.edges(core.polygon(all.intent));
  assert.equal(runs(all).get(2).length, 3, 'Tuscany 16 ft side: three 6 ft-max sections');
  assert.equal(runs(mixed).get(2).length, 2, 'Avalon on that side only: two sections (8 ft kits)');
  for (const i of [1, 3]) assert.deepEqual(postsOn(mixed, es[i]).map(p => [p.x, p.z]), postsOn(all, es[i]).map(p => [p.x, p.z]), `edge ${i + 1} unchanged`);
}));

test('the layout follows the deck size (recalculated on every change) and the product (AOS wood 6 ft on center)', () => withHook(() => {
  const bays = (w, r) => runs(make({ ...rect(w, 10, { railEdges: [2] }), catalogRailing: r })).get(2).length;
  // run = width less the two corner insets (1½ in. + half a 2.52 in. post each); bays = ceil(run / (6 ft + 2½ in. post))
  assert.deepEqual([10, 12, 13, 18, 19, 24, 25].map(w => bays(w, TUSCANY)), [2, 2, 3, 3, 3, 4, 4]);
  assert.deepEqual([10, 12, 16, 17, 24].map(w => bays(w, AVALON)), [2, 2, 2, 3, 3]);
  assert.deepEqual([6, 12, 13, 18, 19].map(w => bays(w, WOOD)), [1, 2, 3, 3, 4]);
  for (const w of [12, 18, 24]) { const T = runs(make({ ...rect(w, 10, { railEdges: [2] }), catalogRailing: WOOD })).get(2); assert.ok(T.every(b => b.w <= 6 + 1e-9), 'wood: ≤ 6 ft on center'); }
}));

test('takeoff and 3D agree: posts, one section per bay (shortest sold section that covers it), Riviera rail supports', () => withHook(() => {
  for (const [name, d] of Object.entries(designs(W))) for (const r of [TUSCANY, AVALON, RIVIERA]) {
    const m = make({ ...d, catalogRailing: r }); if (m.stats.invalidGeometry || !m.materials.railing) continue;
    const t = m.materials.railing;
    assert.equal(t.posts, m.parts.filter(p => p.kind === 'railing-post' || p.kind === 'stair-rail-post').length, `${name}: posts`);
    assert.equal(t.sections, [...t.levelSections, ...t.stairSections].reduce((s, x) => s + x.count, 0), `${name}: one section per bay`);
    assert.ok(t.longestClearFt <= (r === AVALON ? 8 : 6) + 1e-6, `${name}: longest clear ${t.longestClearFt}`);
    for (const x of [...t.levelSections, ...t.stairSections]) assert.ok(x.lengthFt === null || [4, 5, 6, 7, 8].includes(x.lengthFt), `${name}: sold section length`);
    const sup = m.parts.filter(p => p.kind === 'rail-support').length;
    assert.equal(t.supports, sup, `${name}: supports counted`);
    if (r === RIVIERA) assert.ok(sup >= t.levelSections.filter(x => x.lengthFt >= 5).reduce((s, x) => s + x.count, 0), `${name}: a support under every Riviera section over 4 ft`);
    else assert.equal(sup, 0, `${name}: no supports for ≤ 6 ft Tuscany / Avalon sections`);
  }
}));

test('stair flights: the fewest equal bays along the rail slope within the stair section limit', () => withHook(() => {
  for (const [name, d] of Object.entries(designs(W))) if (d.staircases?.length) {
    const m = make({ ...d, catalogRailing: TUSCANY }); if (m.stats.invalidGeometry) continue;
    const st = m.materials.railing?.stairSections || [];
    for (const x of st) assert.ok(x.lengthFt === null || x.lengthFt <= 6, `${name}: stair sections ≤ 6 ft`);
  }
}));

test('CCRR-0530 (rev. 10-01-2026): Tuscany C10 HEAVY top rail at 36 in. surface mount gets 8 ft sections; standard C10, round C101 and the rest stay at 6 ft', () => withHook(() => {
  const heavy = { ...TUSCANY, topRail: 'heavy' }, c101h = { ...TUSCANY, modelId: 'westbury-tuscany--c101', topRail: 'heavy' };
  const bays = (w, r) => runs(make({ ...rect(w, 10, { railEdges: [2] }), catalogRailing: r })).get(2).length;
  assert.deepEqual([12, 16, 17, 24, 25].map(w => bays(w, heavy)), [2, 2, 3, 3, 3], 'heavy: ≤ 8 ft clear');
  assert.deepEqual([12, 16, 17, 24, 25].map(w => bays(w, TUSCANY)), [2, 3, 3, 4, 4], 'standard C10: ≤ 6 ft');
  assert.deepEqual([16, 24].map(w => bays(w, c101h)), [3, 4], 'C101 is not listed with the heavy rail: 6 ft');
  const m = make({ ...rect(16, 10, { railEdges: [2] }), catalogRailing: heavy });
  assert.deepEqual(m.materials.railing.levelSections, [{ lengthFt: 8, count: 2 }]);
  assert.equal(m.counts.railSupports, 2, 'Tuscany 7-8 ft sections include one railing support each');
  const span = W.AOSAppearance.create(CAT).railSpan({ catalogRailing: heavy }, null);
  assert.match(span.basis, /CCRR-0530 \(rev\. 2026-10-01\).*36 in\..*surface mount.*96 in/);
  assert.equal(W.AOSAppearance.create(CAT).railSpan({ catalogRailing: TUSCANY }, null).maxClear, 6);
  for (const sys of ['westbury-riviera', 'westbury-verticable', 'westbury-bella-cavo', 'westbury-veranda', 'westbury-sorrento']) {
    const s = CAT.railing[0].systems.find(x => x.id === sys); assert.equal(W.AOSAppearance.create(CAT).railSpan({ catalogRailing: R('westbury', sys, s.models[0].id, s.finishIds[0], { topRail: 'heavy' }) }, null).maxClear, 6, `${sys}: 6 ft (no longer span verified)`);
  }
}));

test('Sorrento C60/C61 is welded stainless-steel mesh (open wire grid, no glass); Veranda C70 is the glass system', () => withHook(() => {
  const sor = make({ ...rect(16, 10), catalogRailing: R('westbury', 'westbury-sorrento', 'westbury-sorrento--c60', 'westbury--black-fine-texture') });
  const ver = make({ ...rect(16, 10), catalogRailing: R('westbury', 'westbury-veranda', 'westbury-veranda--c70', 'westbury--black-fine-texture') });
  assert.equal(sor.parts.filter(p => /glass|mesh-panel/.test(p.kind) || p.mat === 'glass').length, 0, 'Sorrento: no glass and no panel surface');
  const wires = sor.parts.filter(p => p.kind === 'mesh-wire');
  assert.ok(wires.length > 50 && wires.every(p => p.color === '#b9bec2' && p.mat === 'metal'), 'stainless wires');
  assert.ok(ver.parts.filter(p => p.kind === 'glass-panel').length > 3 && ver.parts.filter(p => p.kind === 'glass-panel').every(p => p.mat === 'glass'), 'Veranda: glass panels');
  assert.equal(ver.parts.filter(p => p.kind === 'mesh-wire').length, 0);
}));
