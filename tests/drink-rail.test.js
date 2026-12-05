'use strict';
// Drink rail (owner, 5 Dec 2026): Standard rail / Drink rail in Step 7. Offered only where the product library records a
// manufacturer drink-rail route (Westbury Drink Rail Adapter; RDI Avalon Oberon, Bella Premier and Elevation deck-board
// adapters, Finyl Line Deck Top; AOS wood T-top 2x6 cap), on level railings only. Cap: matching decking, border or a
// contrasting color from the same decking collection; the AOS wood T-top's 2x6 cap IS the drink rail (no extra board).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { loadEngine, ROOT } = require('./engine');
const { designs } = require('./baseline/designs');

const W = loadEngine(), core = W.DeckCore;
const CAT = JSON.parse(fs.readFileSync(path.join(ROOT, 'catalog', 'aos-product-catalog.json'), 'utf8')), V = CAT.libraryVersion;
const R = (brandId, systemId, modelId, finishId, x = {}) => ({ libraryVersion: V, brandId, systemId, modelId, finishId, edges: {}, stairs: {}, ...x });
const TUS = R('westbury', 'westbury-tuscany', 'westbury-tuscany--c10', 'westbury--black-fine-texture');
const AVA = R('rdi-railing', 'rdi-avalon', 'rdi-avalon--square-balusters', 'rdi--matte-black');
const WOOD = R('aos-wood-railing', 'aos-wood-railing', 'aos-wood-railing--ttop-alum', 'aos-wood--brown-treated');
const withHook = (fn) => { W.DeckAppearance = W.AOSAppearance.create(CAT); try { return fn(W.DeckAppearance); } finally { delete W.DeckAppearance; } };
const make = (d) => JSON.parse(JSON.stringify(core.make(core.sanitize(structuredClone(d)))));
const D = designs(W)['multi-stair'], L = designs(W)['b3-showcase'];
const sys = (id) => CAT.railing.flatMap(b => b.systems).find(s => s.id === id);

test('library: drink-rail routes recorded per system as manufacturer data, with status; none invented', () => {
  const has = CAT.railing.flatMap(b => b.systems).filter(s => s.drinkRail && s.drinkRail.kind !== 'none').map(s => [s.id, s.drinkRail.kind, s.drinkRail.status]);
  assert.deepEqual(has.map(x => x[0]).sort(), ['aos-wood-railing', 'rdi-avalon', 'rdi-bella-premier', 'rdi-elevation', 'rdi-finyl-line', 'westbury-bella-cavo', 'westbury-riviera', 'westbury-tuscany', 'westbury-verticable']);
  assert.equal(sys('westbury-tuscany').drinkRail.status, 'verified'); assert.equal(sys('westbury-bella-cavo').drinkRail.status, 'supplier-confirm');
  assert.deepEqual(sys('westbury-tuscany').drinkRail.lengthsIn, [74, 98]); assert.equal(sys('westbury-tuscany').drinkRail.widthIn, 3.25);
  assert.deepEqual(sys('rdi-avalon').drinkRail.finishIds, ['rdi--matte-black'], 'Oberon: Matte Black only');
  for (const id of ['westbury-veranda', 'westbury-sorrento', 'westbury-montego', 'rdi-overlook', 'rdi-transform', 'rdi-fusion', 'rdi-endurance', 'rdi-excalibur']) assert.equal(sys(id).drinkRail.kind, 'none', id);
});

test('3D: adapter + deck-board cap on level railings only (never on stair flights); posts stop under the board without caps', () => withHook(() => {
  const plain = make({ ...D, catalogRailing: TUS }), m = make({ ...D, catalogRailing: { ...TUS, drinkRail: 'field' } });
  const ad = m.parts.filter(p => p.kind === 'drink-rail-adapter'), cap = m.parts.filter(p => p.kind === 'drink-rail-cap'), H = D.height;
  assert.ok(ad.length > 5, 'one adapter per level section');
  assert.ok(cap.length >= 3 && cap.length < ad.length && cap.every(p => p.footprint && p.footprint.length === 4), 'one continuous board per straight run (cut-to-shape outline)');
  assert.ok(ad.every(p => Math.abs(p.h - .5 / 12) < 1e-9 && Math.abs(p.d - 3.25 / 12) < 1e-9 && Math.abs(p.y - p.h / 2 - (H + 3)) < 1e-9), 'Westbury adapter 3-1/4 x 1/2 in. on the 36 in. top rail');
  assert.ok(cap.every(p => Math.abs(p.d - 5.5 / 12) < 1e-9 && Math.abs(p.y - p.h / 2 - (H + 3 + .5 / 12)) < 1e-9), '5-1/2 in. deck board on the adapter');
  const field = m.parts.find(p => p.kind === 'field-board').color;
  assert.ok(cap.every(p => p.color === field), 'cap matches the decking');
  assert.ok(m.parts.filter(p => /^stair-(top-rail|baluster)/.test(p.kind)).length > 10 && !m.parts.some(p => /drink/.test(p.kind) && p.rz), 'nothing on the sloped stair flights');
  assert.deepEqual(m.parts.filter(p => p.group !== 'rail').map(({ id, ...p }) => p), plain.parts.filter(p => p.group !== 'rail').map(({ id, ...p }) => p), 'everything but the railing unchanged');
  assert.equal(m.counts.railPosts, plain.counts.railPosts, 'same posts'); assert.deepEqual(m.stats.totalRailLF, plain.stats.totalRailLF);
  // Posts under a board stop beneath it; stair posts are never covered: they stand above the board with a cap (owner, 5 Dec 2026).
  const inside = (pt, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, zi] = poly[i], [xj, zj] = poly[j]; if ((zi > pt[1]) !== (zj > pt[1]) && pt[0] < (xj - xi) * (pt[1] - zi) / (zj - zi) + xi) c = !c; } return c; };
  const stairPosts = m.parts.filter(p => p.kind === 'stair-rail-post' || (p.kind === 'railing-post' && m.parts.some(s => s.kind === 'stair-rail-post' && Math.hypot(s.x - p.x, s.z - p.z) < 6) && m.parts.filter(t => t.kind === 'stair-top-rail').some(t => { const d = [Math.cos(t.yaw), -Math.sin(t.yaw)], sv = (p.x - t.x) * d[0] + (p.z - t.z) * d[1], off = Math.abs(-(p.x - t.x) * d[1] + (p.z - t.z) * d[0]); return off < .06 && Math.abs(Math.abs(sv) - t.w * Math.cos(t.rz) / 2) < .1; })));
  assert.ok(stairPosts.length > 4);
  for (const c of cap) for (const p of m.parts.filter(p => p.kind === 'railing-post' && inside([p.x, p.z], c.footprint))) {
    assert.ok(!stairPosts.includes(p), 'no board over a stair post'); assert.ok(p.y + p.h / 2 <= c.y - c.h / 2 + 1e-6, 'post stops under the board'); }
  for (const p of stairPosts.filter(p => p.kind === 'railing-post')) assert.ok(m.parts.some(c => c.kind === 'post-cap' && Math.hypot(c.x - p.x, c.z - p.z) < .02 && c.y > (cap[0].y + cap[0].h / 2)), 'stair post capped above the board');
  // no two boards overlap (convex quads: separating-axis test with a small tolerance)
  const sep = (A, B) => { for (const P of [A, B]) for (let i = 0; i < 4; i++) { const a = P[i], b = P[(i + 1) % 4], n = [b[1] - a[1], a[0] - b[0]], pr = Q => Q.map(v => v[0] * n[0] + v[1] * n[1]); const pa = pr(A), pb = pr(B), L = Math.hypot(...n); if (Math.max(...pa) <= Math.min(...pb) + 1e-6 * L || Math.max(...pb) <= Math.min(...pa) + 1e-6 * L) return true; } return false; };
  for (let i = 0; i < cap.length; i++) for (let j = i + 1; j < cap.length; j++) assert.ok(sep(cap[i].footprint, cap[j].footprint), 'boards meet without overlapping');
  const frame = make({ ...D, catalogRailing: { ...TUS, drinkRail: 'frame' } }), pf = frame.parts.find(p => p.kind === 'picture-frame').color;
  assert.ok(frame.parts.filter(p => p.kind === 'drink-rail-cap').every(p => p.color === pf), 'cap can match the border');
}));

test('RDI Avalon Oberon (no adapter, board on the drink top rail); Bella Premier / Elevation adapters; landings are level and get it too', () => withHook(() => {
  const a = make({ ...L, catalogRailing: { ...AVA, drinkRail: 'field' } });
  assert.equal(a.parts.filter(p => p.kind === 'drink-rail-adapter').length, 0, 'Oberon: no adapter');
  assert.ok(a.parts.filter(p => p.kind === 'drink-rail-cap').length > 3);
  assert.ok(a.parts.some(p => p.kind === 'drink-rail-cap' && p.connect === 'landing-guard'), 'level landing guards get the drink rail');
  const g = a.materials.railing.drinkRail[0];
  assert.equal(g.kind, 'top-rail'); assert.ok(g.pieces.every(x => [72, 96].includes(x.lengthIn)), 'Oberon 6/8 ft top rails');
  for (const [s, m] of [['rdi-bella-premier', 'rdi-bella-premier--square-balusters'], ['rdi-elevation', sys('rdi-elevation').models[0].id]]) {
    const x = make({ ...D, catalogRailing: R('rdi-railing', s, m, sys(s).finishIds[0], { drinkRail: 'field' }) });
    assert.ok(x.parts.filter(p => p.kind === 'drink-rail-adapter').length > 3, `${s}: deck board adapter`);
    const t = x.materials.railing.drinkRail[0]; assert.ok(t.pieces.every(p => p.kits >= Math.ceil(p.count / 2)), `${s}: adapters packed 2 per kit`);
  }
}));

test('AOS wood: the T-top 2x6 cap IS the drink rail — a deck-board cap replaces it, nothing is added; Standard (2x4) is not a drink rail', () => withHook(() => {
  const plain = make({ ...D, catalogRailing: WOOD }), lumber = make({ ...D, catalogRailing: { ...WOOD, drinkRail: 'lumber' } }), board = make({ ...D, catalogRailing: { ...WOOD, drinkRail: 'field' } });
  const caps = (m) => m.parts.filter(p => /rail-cap$/.test(p.kind)).map(({ id, color, label, ...p }) => p);
  assert.deepEqual(caps(board), caps(plain), 'same caps, same size and count (one-for-one)'); assert.deepEqual(caps(lumber), caps(plain));
  assert.equal(board.parts.filter(p => /drink/.test(p.kind)).length, 0, 'no adapter and no extra board');
  const field = board.parts.find(p => p.kind === 'field-board').color;
  assert.ok(board.parts.filter(p => p.kind === 'rail-cap').every(p => p.color === field), 'level caps are the deck board');
  assert.ok(board.parts.filter(p => p.kind === 'stair-rail-cap').every(p => p.color !== field), 'stair caps stay the 2x6 lumber');
  const tb = board.materials.railing.drinkRail[0], tl = lumber.materials.railing.drinkRail[0];
  assert.ok(tb.replaces2x6 && tb.capBoard.lf > 10 && /replaces/.test(tb.capBoard.note)); assert.equal(tl.capBoard, null, 'lumber cap: no extra board');
  const std = make({ ...D, catalogRailing: { ...WOOD, modelId: 'aos-wood-railing--std-alum', drinkRail: 'field' } });
  assert.equal(std.materials.railing.drinkRail, undefined, 'standard 2x4 top: no drink rail');
}));

test('per-section configurations; systems without a route ignore a stray drink setting; designs without one unchanged', () => withHook(() => {
  const e = make(D).intent.railEdges[0];
  const m = make({ ...D, catalogRailing: { ...TUS, edges: { [e]: { ...TUS, drinkRail: 'field' } } } });
  const g = m.materials.railing.drinkRail[0], bays = m.materials.railing.levelSections.reduce((s, x) => s + x.count, 0);
  assert.ok(g.sections > 0 && g.sections < bays, 'only the chosen edge');
  const v = make({ ...D, catalogRailing: R('westbury', 'westbury-veranda', 'westbury-veranda--c70', 'westbury--black-fine-texture', { drinkRail: 'field' }) });
  assert.equal(v.parts.filter(p => /drink/.test(p.kind)).length, 0); assert.equal(v.materials.railing.drinkRail, undefined);
  for (const [name, d] of Object.entries(designs(W))) { const a = make(d); assert.equal(a.materials.railing?.drinkRail, undefined, name); }
}));
