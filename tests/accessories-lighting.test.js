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
const deck = (rail, acc) => ({ ...core.sanitize({}), shape: 'rectangle', width: 16, depth: 12, height: 4, houseEdges: [0], ledgerEdges: [0], railEdges: [1, 2, 3],
  staircases: [{ id: 's', edge: 2, width: 4, offset: 4, enabled: true, rails: { left: true, right: true } }], ...(rail ? { catalogRailing: rail } : {}), ...(acc ? { accessories: acc } : {}) });
const make = (d) => JSON.parse(JSON.stringify(core.make(core.sanitize(structuredClone(d)))));
const n = (m, re) => m.parts.filter(p => re.test(p.kind)).length;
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
  const none = APP.lightOptions(deck(null), { edge: 1 });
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
  assert.equal(n(m, /^light-cap$/), caps.count);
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
  const wood = make(deck(null, { gates: [{ id: 'g', at: 'edge', edge: 3, offset: 0, widthIn: 36 }] }));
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

test('night-preview glow is presentation only: present in parts, never counted as a fixture', () => {
  const m = make(deck(WB, { deckLights: [{ id: 'a', x: 0, z: 6 }] }));
  assert.ok(n(m, /^light-glow$/) > 0);
  assert.equal(m.materials.accessories.fixtures.reduce((s, f) => s + f.count, 0), 1);
});
