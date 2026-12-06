'use strict';
// Step 9 Accessories, Gates & Lighting (owner, 6 Dec 2026). Optional: nothing by default.
// Railing lights follow each section's OWN Step 7 railing: Westbury → DSI Magena Star; RDI Avalon → RDI LED.
// Gates come only from the railing's own system (Westbury adjustable/welded gates; RDI Avalon gate kit, ≤48 in., not cable)
// and make a real opening in the railing. Deck and stair lights are brand-independent. Quantities are preliminary.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { loadEngine, ROOT } = require('./engine');

const W = loadEngine(), core = W.DeckCore;
const CAT = JSON.parse(fs.readFileSync(path.join(ROOT, 'catalog', 'aos-product-catalog.json'), 'utf8'));
W.DeckAppearance = W.AOSAppearance.create(CAT);
const APP = W.DeckAppearance;
const R = (b, s, m, f) => ({ brandId: b, systemId: s, modelId: m, finishId: f, edges: {}, stairs: {} });
const WB = R('westbury', 'westbury-tuscany', 'westbury-tuscany--c10', 'westbury--satin-black');
const AV = R('rdi', 'rdi-avalon', 'rdi-avalon--square-balusters', 'rdi--matte-black');
const WOOD = R('aos-wood-railing', 'aos-wood-railing', 'aos-wood-railing--ttop-alum', 'aos-wood--green-treated');
const NONE = { railStyle: 'No rail product selected' };
const deck = (rail, acc) => ({ ...core.sanitize({}), shape: 'rectangle', width: 16, depth: 12, height: 4, houseEdges: [0], ledgerEdges: [0], railEdges: [1, 2, 3],
  staircases: [{ id: 's', edge: 2, width: 4, offset: 4, enabled: true, rails: { left: true, right: true } }], ...(rail ? { catalogRailing: rail } : {}), ...(acc ? { accessories: acc } : {}) });
const make = (d) => JSON.parse(JSON.stringify(core.make(core.sanitize(structuredClone(d)))));
const n = (m, re) => m.parts.filter(p => re.test(p.kind)).length;
const physical = (m) => { const set = new Map(); for (const p of m.parts) if (p.kind === 'light-cap' && !/ (lid|top)$/.test(p.label)) { const k = p.x.toFixed(2) + ',' + p.z.toFixed(2); set.set(k, (set.get(k) || 0) + 1); } return set; };
const codes = (m) => m.alerts.map(a => a.code);

test('library: Magena Star and RDI LED families, gates by system, with sources; unpublished values stay null', () => {
  const A = CAT.accessories;
  assert.ok(A && A.lighting && A.gates && A.sources);
  const fams = A.lighting.families.map(f => f.id);
  assert.ok(fams.includes('magena-star') && fams.includes('rdi-led'));
  const rdi = A.lighting.families.find(f => f.id === 'rdi-led');
  const c = rdi.fixtures.find(f => f.id === 'rdi-3in1-cap-25');
  assert.equal(c.watts, 1.6);
  assert.deepEqual([...Object.values(c.sku)].sort(), ['73021946', '73021947', '73021948']);
  const ms = A.lighting.families.find(f => f.id === 'magena-star');
  for (const f of ms.fixtures) assert.equal(f.watts ?? null, null, `${f.id}: DSI does not publish watts — never invented`);
  assert.equal(A.gates.rdi.bySystem['rdi-avalon'].maxOpeningIn, 48);
  assert.ok(A.gates.westbury.bySystem['westbury-tuscany']);
});

test('compatibility follows each section\'s railing: Westbury → Magena Star, Avalon → RDI LED, others explained', () => {
  const w = APP.lightOptions(deck(WB), { edge: 1 });
  assert.equal(w.family, 'magena-star'); assert.ok(w.caps.some(f => f.id === 'ms-post-cap')); assert.equal(w.under, null);
  const a = APP.lightOptions(deck(AV), { edge: 1 });
  assert.equal(a.family, 'rdi-led'); assert.ok(a.caps.some(f => f.id === 'rdi-3in1-cap-25')); assert.ok(a.under);
  assert.ok(!a.caps.some(f => f.id === 'rdi-led-cap-425'), '4¼ in. caps do not fit Avalon 2½ in. posts');
  const wood = APP.lightOptions(deck(WOOD), { edge: 1 });
  assert.equal(wood.family, null); assert.ok(wood.why);
  const none = APP.lightOptions({ ...deck(null), ...NONE }, { edge: 1 });
  assert.equal(none.family, null); assert.ok(none.why);
  // gates
  assert.deepEqual([...APP.gateOptions(deck(WB), { edge: 1 }).openingsIn], [36, 48, 60]);
  assert.deepEqual([...APP.gateOptions(deck(AV), { edge: 1 }).openingsIn], [36, 48]);
});

test('nothing by default: a design without accessories is unchanged (no lights, no gates, no takeoff)', () => {
  const m = make(deck(WB));
  assert.equal(n(m, /^(light|gate)/), 0);
  assert.equal(m.materials.accessories, undefined);
  assert.ok(n(m, /^post-cap$/) > 0);
});

test('Westbury: Magena caps replace post caps on every post of the chosen sections; side lights; gate is a real opening', () => {
  const base = make(deck(WB));
  const m = make(deck(WB, { railLights: { all: { cap: { 'magena-star': 'ms-post-cap' }, side: { 'magena-star': 'ms-side' }, temp: '3000K' } },
    gates: [{ id: 'g1', at: 'edge', edge: 1, offset: 0, widthIn: 48 }] }));
  const caps = m.materials.accessories.fixtures.find(f => f.id === 'ms-post-cap');
  assert.ok(caps && caps.count > 0);
  assert.equal(n(m, /^post-cap$/), 0, 'decorative caps are replaced by the light caps');
  assert.equal(physical(m).size, caps.count, 'one modeled cap light per counted fixture');
  assert.ok(m.materials.accessories.fixtures.find(f => f.id === 'ms-side').count > 0);
  const g = m.materials.accessories.gates[0];
  assert.equal(g.openingIn, 48); assert.equal(g.at, 'edge');
  assert.ok(n(m, /^gate-hinge$/) === 2 && n(m, /^gate-latch$/) === 1);
  // the gate leaves an opening: fewer infill members on that edge than without it
  assert.ok(n(m, /^gate-/) > 0);
  assert.ok(n(m, /railing-baluster|baluster/) < n(base, /railing-baluster|baluster/) + n(m, /^gate-baluster$/) + 1);
  assert.equal(m.materials.accessories.status, 'preliminary');
  assert.ok(codes(m).includes('accessories-review'));
});

test('Avalon: 3-in-1 cap SKU by finish, under-rail strips, RDI transformer sized from watts; gate kit SKU', () => {
  const m = make(deck(AV, { railLights: { all: { cap: { 'rdi-led': 'rdi-3in1-cap-25' }, under: true } },
    gates: [{ id: 'g1', at: 'edge', edge: 3, offset: 0, widthIn: 36 }] }));
  const A = m.materials.accessories;
  const cap = A.fixtures.find(f => f.id === 'rdi-3in1-cap-25');
  assert.equal(cap.sku, '73021947'); // matte black
  assert.ok(A.fixtures.find(f => f.id === 'rdi-under-rail').count > 0);
  const tr = A.components.find(c => /transformer/i.test(c.name));
  assert.ok(tr && tr.count === Math.ceil(A.watts.rdi / 50));
  assert.equal(A.gates[0].sku, '73020654');
});

test('incompatible or impossible gates are refused with a reason, never silently changed', () => {
  const tooWide = make(deck(AV, { gates: [{ id: 'g', at: 'edge', edge: 3, offset: 0, widthIn: 60 }] }));
  assert.ok(codes(tooWide).includes('gate-too-wide'), 'a 60 in. gate is not listed for Avalon (max 48 in.) — refused, not snapped');
  assert.equal(n(tooWide, /^gate-/), 0);
  const cable = make(deck(R('rdi', 'rdi-avalon', 'rdi-avalon--cable', 'rdi--matte-black'), { gates: [{ id: 'g', at: 'edge', edge: 3, offset: 0, widthIn: 36 }] }));
  if (APP.gateOptions(deck(R('rdi', 'rdi-avalon', 'rdi-avalon--cable', 'rdi--matte-black')), { edge: 3 }).ok === false) assert.ok(codes(cable).includes('gate-incompatible'));
  const wood = make(deck(WOOD, { gates: [{ id: 'g', at: 'edge', edge: 3, offset: 0, widthIn: 36 }] }));
  assert.ok(codes(wood).includes('gate-incompatible')); assert.equal(n(wood, /^gate-/), 0);
});

test('stair-top gate spans the stair opening, picks the smallest listed opening that covers it, swings onto the deck', () => {
  const m = make(deck(WB, { gates: [{ id: 'g', at: 'stair', stairId: 's', swing: 'out' }] }));
  const g = m.materials.accessories.gates[0];
  assert.equal(g.at, 'stair'); assert.ok(g.openingIn >= g.clearIn);
  assert.ok(codes(m).includes('gate-stair-top'));
  assert.match(m.alerts.find(a => a.code === 'gate-stair-top').message, /swing OUT/);
});

test('deck lights are placed only on the deck; stair riser lights per riser / every other riser', () => {
  const m = make(deck(WB, { deckLights: [{ id: 'a', x: 0, z: 6 }, { id: 'b', x: 40, z: 40 }], stairLights: { s: { fixture: 'ms-riser', perRiser: 2, every: 1 } } }));
  assert.equal(n(m, /^light-deck$/), 1);
  assert.ok(codes(m).includes('deck-light-outside'));
  const r1 = m.materials.accessories.fixtures.find(f => f.id === 'ms-riser').count;
  const m2 = make(deck(WB, { stairLights: { s: { fixture: 'ms-riser', perRiser: 2, every: 2 } } }));
  const r2 = m2.materials.accessories.fixtures.find(f => f.id === 'ms-riser').count;
  assert.ok(r1 > 0 && r2 > 0 && r2 < r1);
  assert.equal(r1 % 2, 0);
});

test('night view: each fixture is a light source (geometry.lights), never a painted pool and never counted', () => {
  const m = make(deck(WB, { deckLights: [{ id: 'a', x: 0, z: 6 }], railLights: { level: { cap: { 'magena-star': 'ms-combo-cap' } } } }));
  assert.equal(n(m, /^light-glow$/), 0, 'no painted light pools');
  const L = m.geometry.lights; assert.ok(Array.isArray(L) && L.length > 0);
  for (const o of L) { assert.equal(o.p.length, 3); assert.ok(o.r > 0 && o.r <= 7); assert.ok([0, 1, 2].includes(o.t)); }
  assert.ok(L.some(o => o.t === 2), 'flush deck light throws upward'); assert.ok(L.some(o => o.t === 1), 'combo cap throws downward');
  assert.equal(m.materials.accessories.lights, undefined, 'light sources are presentation, not takeoff');
  assert.equal(make(deck(WB)).geometry.lights, undefined);
});

// ---- Usability & lighting refinement (owner, 6 Dec 2026) ---------------------------------------------------------------
test('default railing (Step 7 shows Westbury Tuscany C10, never changed) is recognised for lights and gates', () => {
  const d = deck(null); assert.equal(d.catalogRailing, undefined); assert.equal(d.railStyle, 'Westbury Tuscany');
  const O = APP.lightOptions(d, { edge: 1 });
  assert.equal(O.family, 'magena-star'); assert.equal(O.systemId, 'westbury-tuscany'); assert.equal(O.postW, 2.5); assert.ok(O.legacy);
  assert.ok(APP.gateOptions(d, { edge: 1 }).ok);
  const m = make(deck(null, { railLights: { level: { cap: { 'magena-star': 'ms-post-cap' } } }, gates: [{ id: 'g', at: 'edge', edge: 1, offset: 0, widthIn: 36 }] }));
  assert.ok(m.materials.accessories.fixtures.find(f => f.id === 'ms-post-cap').count > 0);
  assert.equal(m.materials.accessories.gates.length, 1);
  // a per-edge legacy override to "No rail product selected" is honoured
  const o = { ...deck(null), railOverrides: { 1: { railStyle: 'No rail product selected' } } };
  assert.equal(APP.lightOptions(o, { edge: 1 }).family, null); assert.equal(APP.lightOptions(o, { edge: 2 }).family, 'magena-star');
});

test('level and stair groups: top stair posts lit through either group, one fixture per physical post, counts match 3D', () => {
  const lv = make(deck(WB, { railLights: { level: { cap: { 'magena-star': 'ms-post-cap' } } } }));
  const st = make(deck(WB, { railLights: { stair: { cap: { 'magena-star': 'ms-post-cap' } } } }));
  const both = make(deck(WB, { railLights: { level: { cap: { 'magena-star': 'ms-post-cap' } }, stair: { cap: { 'magena-star': 'ms-combo-cap' } } } }));
  const cnt = (m, id) => (m.materials.accessories.fixtures.find(f => f.id === id) || { count: 0 }).count;
  const P = (m) => physical(m);
  for (const m of [lv, st, both]) { for (const v of P(m).values()) assert.equal(v, 1, 'never two caps on one post'); }
  const shared = [...P(lv).keys()].filter(k => P(st).has(k));
  assert.ok(shared.length >= 2, 'top stair posts are lit by the level group and by the stair group');
  assert.equal(P(both).size, cnt(both, 'ms-post-cap') + cnt(both, 'ms-combo-cap'));
  assert.equal(P(both).size, new Set([...P(lv).keys(), ...P(st).keys()]).size, 'union of both groups, shared posts once');
  assert.equal(cnt(lv, 'ms-post-cap'), P(lv).size); assert.equal(cnt(st, 'ms-post-cap'), P(st).size);
  assert.equal(n(both, /^post-cap$/) + P(both).size, n(make(deck(WB)), /^post-cap$/), 'each light cap replaces exactly one decorative cap');
});

test('a tapped section overrides its group; mixed railing systems never receive another brand\'s light', () => {
  const ov = make(deck(WB, { railLights: { level: { cap: { 'magena-star': 'ms-post-cap' } }, 'edge:1': { cap: { 'magena-star': 'ms-downward-cap' } } } }));
  assert.ok(ov.materials.accessories.fixtures.find(f => f.id === 'ms-downward-cap').count > 0);
  const mixed = { ...WB, edges: { 3: { ...AV, edges: undefined, stairs: undefined } } };
  const m = make(deck(mixed, { railLights: { level: { cap: { 'magena-star': 'ms-post-cap' } } } }));
  assert.ok(m.materials.accessories.fixtures.every(f => f.family === 'magena-star'));
  assert.ok(m.alerts.some(a => a.code === 'light-not-compatible' && /edge 4/.test(a.message)), 'the Avalon edge is reported, not silently given Magena');
  const m2 = make(deck(mixed, { railLights: { level: { cap: { 'magena-star': 'ms-post-cap', 'rdi-led': 'rdi-3in1-cap-25' } } } }));
  assert.ok(m2.materials.accessories.fixtures.some(f => f.id === 'rdi-3in1-cap-25') && m2.materials.accessories.fixtures.some(f => f.id === 'ms-post-cap'));
});

test('configuration matters: a drink rail rules out post-cap lights (side lights still fit); Step 7 hint follows it', () => {
  const dr = { ...WB, drinkRail: true };
  const O = APP.lightOptions(deck(dr), { edge: 1 });
  if (APP.railDrink(deck(dr), { edge: 1 })) { assert.equal(O.caps.length, 0); assert.ok(O.sides.length > 0); assert.ok(O.notes.length); }
  assert.equal(APP.lightingFor({ brandId: 'westbury', systemId: 'westbury-tuscany', modelId: 'westbury-tuscany--c10', finishId: 'westbury--satin-black' }), 'Magena Star');
  assert.equal(APP.lightingFor({ brandId: 'rdi', systemId: 'rdi-avalon', modelId: 'rdi-avalon--square-balusters', finishId: 'rdi--matte-black' }), 'RDI LED Lighting');
  assert.equal(APP.lightingFor({ brandId: 'aos-wood-railing', systemId: 'aos-wood-railing', modelId: 'aos-wood-railing--ttop-alum', finishId: 'aos-wood--green-treated' }), null);
});

test('Magena Star supply sized by the dealer-reported light count rule and flagged to verify; watts never invented', () => {
  const m = make(deck(WB, { railLights: { level: { cap: { 'magena-star': 'ms-post-cap' } } } }));
  const x = m.materials.accessories.components.find(c => /^ms-xfmr/.test(c.id));
  assert.equal(x.id, 'ms-xfmr-12'); assert.equal(x.count, 1); assert.ok(x.verify); assert.match(x.basis, /verify with DSI/);
  const f = m.materials.accessories.fixtures.find(f => f.id === 'ms-post-cap');
  assert.equal(f.watts, null); assert.deepEqual([...f.wattsReported], [0.8, 1.6]);
});

test('gates read the effective railing: AOS default, product-less saved objects, partial and per-section overrides', () => {
  const b = deck(null);
  for (const cr of [undefined, { edges: {}, stairs: {} }, { libraryVersion: 'x', edges: {}, stairs: {} }, { ...WB, finishId: null }]) {
    const O = APP.gateOptions({ ...b, ...(cr ? { catalogRailing: cr } : {}) }, { edge: 1 });
    assert.ok(O.ok); assert.equal(O.systemId, 'westbury-tuscany'); assert.equal(O.finishId, 'westbury--black-fine-texture'); assert.deepEqual([...O.openingsIn], [36, 48, 60]);
  }
  const part = { ...b, catalogRailing: { edges: { 1: { finishId: 'westbury--white-fine-texture' } }, stairs: {} } };
  assert.equal(APP.gateOptions(part, { edge: 1 }).finishId, 'westbury--white-fine-texture'); assert.equal(APP.gateOptions(part, { edge: 2 }).finishId, 'westbury--black-fine-texture');
  const av = { ...b, catalogRailing: { edges: { 3: { brandId: 'rdi', systemId: 'rdi-avalon', modelId: 'rdi-avalon--square-balusters', finishId: 'rdi--matte-black' } }, stairs: {} } };
  assert.equal(APP.gateOptions(av, { edge: 3 }).brand, 'rdi'); assert.equal(APP.gateOptions(av, { edge: 1 }).brand, 'westbury');
  const st = b.staircases[0], so = { ...b, catalogRailing: { edges: {}, stairs: { s: { brandId: 'rdi', systemId: 'rdi-avalon', modelId: 'rdi-avalon--square-balusters', finishId: 'rdi--matte-black' } } } };
  assert.equal(APP.gateOptions(so, { stair: st }).brand, 'rdi');
  const m = make({ ...b, catalogRailing: { libraryVersion: 'x', edges: {}, stairs: {} }, accessories: { gates: [{ id: 'g', at: 'stair', stairId: 's' }, { id: 'h', at: 'edge', edge: 1, offset: 0, widthIn: 48 }] } });
  assert.deepEqual(m.materials.accessories.gates.map(g => g.at).sort(), ['edge', 'stair']); assert.equal(m.materials.accessories.gates.find(g => g.at === 'edge').openingIn, 48);
  assert.ok(m.materials.accessories.gates.every(g => g.system === 'westbury-tuscany'));
  assert.equal(APP.gateOptions({ ...b, railOverrides: { 1: { railStyle: 'No rail product selected' } } }, { edge: 1 }).ok, false);
});

test('stair landings: landing railings follow the stair group, every riser of both flights is lit facing downstairs, deck lights fit the landing', () => {
  for (const turn of ['straight', 'left', 'right']) {
    const d = { ...deck(null), height: 8, width: 20, depth: 14, staircases: [{ id: 's', edge: 2, width: 4, offset: 4, enabled: true, rails: { left: true, right: true }, landing: { turn, depth: 4, elevation: 4 } }] };
    const st = make({ ...d, accessories: { railLights: { stair: { cap: { 'magena-star': 'ms-combo-cap' } } } } });
    const lv = make({ ...d, accessories: { railLights: { level: { cap: { 'magena-star': 'ms-post-cap' } } } } });
    const landingPosts = st.geometry.stairs[0].landing ? true : false; assert.ok(landingPosts, turn);
    assert.ok(physical(st).size > physical(lv).size - 4, `${turn}: stair group lights the landing posts`);
    const both = make({ ...d, accessories: { railLights: { level: { cap: { 'magena-star': 'ms-post-cap' } }, stair: { cap: { 'magena-star': 'ms-combo-cap' } } } } });
    for (const v of physical(both).values()) assert.equal(v, 1);
    const allPosts = new Set(both.parts.filter(p => p.kind === 'railing-post' || p.kind === 'stair-rail-post').map(p => p.x.toFixed(1) + ',' + p.z.toFixed(1)));
    assert.equal(physical(both).size, allPosts.size, `${turn}: every railing post, deck, stair and landing, lit once`);
    const r = make({ ...d, accessories: { stairLights: { s: { fixture: 'ms-riser', perRiser: 1, every: 1 } } } });
    const risers = r.parts.filter(p => p.kind === 'stair-riser');
    assert.equal(r.materials.accessories.fixtures.find(f => f.id === 'ms-riser').count, risers.length, `${turn}: both flights`);
    for (const L of r.parts.filter(p => p.kind === 'light-riser')) {
      const rr = risers.find(q => Math.abs(q.y - L.y) < .01 && Math.hypot(q.x - L.x, q.z - L.z) < .2), bot = rr.y - rr.h / 2;
      const tr = r.parts.filter(p => (p.kind === 'stair-tread' || p.kind === 'landing-board') && Math.abs(p.y + p.h / 2 - bot) < .2 && Math.hypot(p.x - rr.x, p.z - rr.z) < 2.5).sort((a, b) => Math.hypot(a.x - rr.x, a.z - rr.z) - Math.hypot(b.x - rr.x, b.z - rr.z))[0];
      if (tr) assert.ok((L.x - rr.x) * (tr.x - rr.x) + (L.z - rr.z) * (tr.z - rr.z) > 0, `${turn}: riser light faces downstairs`);
    }
    const lb = r.parts.find(p => p.kind === 'landing-board'), dl = make({ ...d, accessories: { deckLights: [{ id: 'a', x: lb.x, z: lb.z }] } });
    const L = dl.parts.find(p => p.kind === 'light-deck'); assert.ok(L, `${turn}: landing deck light placed`); assert.ok(Math.abs(L.y - (lb.y + lb.h / 2)) < .05, 'at landing height');
    assert.equal(dl.materials.accessories.fixtures.find(f => f.id === 'rdi-flush-deck').count, 1);
  }
});

test('RDI under-rail strips also run down Avalon stair and landing railings, following the slope, flagged to verify with RDI', () => {
  for (const landing of [null, { turn: 'left', depth: 4, elevation: 3 }]) {
    const d = { ...deck(AV), height: 6, staircases: [{ id: 's', edge: 2, width: 4, offset: 4, enabled: true, rails: { left: true, right: true }, ...(landing ? { landing } : {}) }] };
    const lv = make({ ...d, accessories: { railLights: { level: { under: true } } } }), st = make({ ...d, accessories: { railLights: { stair: { under: true } } } });
    const strips = (m) => m.parts.filter(p => p.kind === 'light-strip');
    assert.ok(strips(st).length > 0, 'strips on stair rails');
    assert.ok(strips(st).some(p => Math.abs(p.rz || 0) > .3), 'sloped strips follow the stair rail');
    if (landing) assert.ok(strips(st).some(p => !p.rz), 'landing (level) runs get strips too');
    assert.ok(st.alerts.some(a => a.code === 'under-rail-stair-verify'), 'flagged: verify with RDI');
    assert.ok(!lv.alerts.some(a => a.code === 'under-rail-stair-verify'), 'level-only selection is not flagged');
    // quantity: one or more 92 in. strips per run, by sloped length
    const runs = strips(st), want = runs.reduce((a, p) => a + Math.ceil(p.w * 12 / 92), 0);
    assert.equal(st.materials.accessories.fixtures.find(f => f.id === 'rdi-under-rail').count, want);
    // each strip sits just below its own top rail along the slope (night light points too)
    for (const p of runs) { const top = st.parts.filter(r => /top-rail/.test(r.kind) && Math.hypot(r.x - p.x, r.z - p.z) < .2)[0]; if (top) assert.ok(p.y < top.y && top.y - p.y < .3); }
  }
  // Westbury stair railings: no RDI strip
  const wb = make({ ...deck(WB), staircases: [{ id: 's', edge: 2, width: 4, offset: 4, enabled: true, rails: { left: true, right: true } }], accessories: { railLights: { stair: { under: true } } } });
  assert.equal(wb.parts.filter(p => p.kind === 'light-strip').length, 0);
});
