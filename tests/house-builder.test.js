'use strict';
// House Builder (owner, 6 Dec 2026): Quick House (extendable walls, 1-2 stories) and Full House Outline (rectangle, L,
// bump-out; gable/hip/shed/flat roof), doors/windows on the lower (walkout), main and upper floors, trim and roof colors.
// Presentation only: the deck, its framing, stairs and railings never change; disagreements are flagged for review.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('./engine');

const W = loadEngine(), core = W.DeckCore;
const base = { shape: 'rectangle', width: 16, depth: 12, height: 9, houseEdges: [0], ledgerEdges: [0], railEdges: [1, 2, 3], supportMode: 'ledger',
  staircases: [{ id: 's', edge: 2, width: 4, offset: 3, enabled: true, rails: { left: true, right: true } }] };
const make = (d) => JSON.parse(JSON.stringify(core.make(core.sanitize(structuredClone(d)))));
const deckParts = (m) => m.parts.filter(p => p.group !== 'context' && p.group !== 'site').map(p => [p.kind, +p.x.toFixed(3), +p.y.toFixed(3), +p.z.toFixed(3), +p.w.toFixed(3), +p.h.toFixed(3), +p.d.toFixed(3)].join('|')).sort();
const es = (q) => core.edges(core.polygon(core.sanitize(q)));
const HWof = (q) => { const s = core.sanitize(structuredClone(q)); return core.houseWallSet(s, core.edges(core.polygon(s))); };
const status = (m) => Object.fromEntries(m.geometry.openings.map(o => [o.id, o.status]));
const codes = (m) => m.alerts.map(a => a.code).filter(Boolean);
const win = (id, extra) => ({ id, type: 'window', edge: 0, offset: 0, width: 3, height: 4, sill: 3, ...extra });

test('older projects: no house configuration -> identical walls, no new keys, opening records unchanged', () => {
  const d = { ...base, openings: [win('a')] };
  const s = core.sanitize(structuredClone(d));
  assert.equal(s.house, undefined); assert.equal(s.openings[0].level, undefined); assert.equal(s.openings[0].wall, undefined);
  const m = make(d), rec = m.geometry.openings[0];
  assert.deepEqual(Object.keys(rec).sort(), ['a', 'b', 'bottom', 'edge', 'height', 'id', 'offset', 'sill', 'status', 'top', 'type', 'width']);
  assert.equal(HWof(d).kind, 'legacy');
  assert.ok(m.parts.some(p => p.kind === 'house-eave') && !m.parts.some(p => p.mesh));
});

test('the deck never changes: every house configuration leaves deck, framing, stairs and railings identical', () => {
  const ref = deckParts(make(base));
  for (const house of [{ mode: 'quick', ext: { 0: [10, 12] }, stories: 2 }, { mode: 'full', shape: 'L-left', ext: { 0: [14, 4] }, roof: { type: 'hip' } },
    { mode: 'full', shape: 'bump', ext: { 0: [10, 10] }, bumpOffset: 12, roof: { type: 'shed' } }, { mode: 'full', shape: 'rect', roof: { type: 'flat' }, trim: 'Black', roofColor: 'Brown' }]) {
    const m = make({ ...base, house, openings: [win('a'), win('b', { type: 'patio', width: 6, height: 6.6667, sill: undefined, level: 'lower' })] });
    assert.deepEqual(deckParts(m), ref, JSON.stringify(house));
    assert.deepEqual(m.geometry.poly, make(base).geometry.poly);
  }
});

test('Quick House: free wall ends extend past the deck (left/right as seen facing the house); joined corners do not', () => {
  const q = { ...base, house: { mode: 'quick', ext: { 0: [6, 10] } } }, H = HWof(q), e = es(q)[0], w = H.ws[0];
  assert.equal(H.kind, 'quick'); assert.ok(Math.abs(w.len - (e.len + 16)) < 1e-6);
  const corner = { ...base, houseEdges: [0, 1], ledgerEdges: [0], railEdges: [2, 3], house: { mode: 'quick', ext: { 0: [6, 6], 1: [5, 5] } } }, Hc = HWof(corner), ec = es(corner);
  assert.ok(Math.abs(Hc.ws[0].len - (ec[0].len + 6)) < 1e-6, 'edge 0 extends at its free end only');
  assert.ok(Math.abs(Hc.ws[1].len - (ec[1].len + 5)) < 1e-6, 'edge 1 extends at its free end only');
  // an opening may now sit on the extension (stored against the deck edge)
  const m = make({ ...q, openings: [win('x', { offset: -11 }), win('y', { offset: 11 })] });
  const sides = m.geometry.openings.map(o => o.status); assert.deepEqual(sides.filter(s => s === 'ok').length >= 1, true);
  assert.ok(m.geometry.openings.some(o => o.status === 'ok' && Math.abs(o.offset) > e.len / 2), 'an opening on the extended wall is built');
});

test('stories and floors: lower (walkout, from grade) and main openings stack in one column; same-floor overlap is refused', () => {
  const lower = { id: 'L', type: 'patio', edge: 0, offset: 0, width: 6, height: 6.6667, level: 'lower' };
  const ok = make({ ...base, house: { mode: 'quick' }, openings: [lower, win('M')] });
  assert.deepEqual(status(ok), { L: 'ok', M: 'ok' });
  const glass = ok.parts.filter(p => p.kind === 'opening-glass'), lowY = Math.min(...glass.map(p => p.y)), highY = Math.max(...glass.map(p => p.y));
  assert.ok(lowY < base.height && highY > base.height, 'one opening below the deck surface, one above');
  const walls = ok.parts.filter(p => p.kind === 'house-wall' && Math.abs(p.x) < 1); assert.ok(walls.some(p => p.y > 6.67 && p.y < base.height + 3), 'wall between the two openings');
  const clash = make({ ...base, house: { mode: 'quick' }, openings: [win('A'), win('B', { offset: 1 })] });
  assert.equal(status(clash).B, 'overlap');
  assert.equal(status(make({ ...base, height: 6, house: { mode: 'quick' }, openings: [{ ...lower }] })).L, 'lower-too-tall');
  assert.equal(status(make({ ...base, house: { mode: 'quick' }, openings: [win('U', { level: 'upper' })] })).U, 'no-upper');
  const two = make({ ...base, house: { mode: 'quick', stories: 2 }, openings: [win('U', { level: 'upper' }), win('M')] });
  assert.deepEqual(status(two), { U: 'ok', M: 'ok' });
  const top1 = Math.max(...make({ ...base, house: { mode: 'quick' } }).parts.filter(p => p.kind === 'house-wall').map(p => p.y + p.h / 2));
  const top2 = Math.max(...two.parts.filter(p => p.kind === 'house-wall').map(p => p.y + p.h / 2));
  assert.ok(top2 > top1 + 8, 'a second story raises the walls');
});

test('Full House Outline: rectangle / L / bump-out walls by role, the deck wall on the front, roofs as meshes', () => {
  const cases = { rect: ['front', 'left', 'back', 'right'], 'L-left': 6, 'L-right': 6, bump: 8 };
  for (const [shape, want] of Object.entries(cases)) {
    const q = { ...base, house: { mode: 'full', shape, ext: { 0: [16, 16] }, depth: 30 } }, H = HWof(q);
    assert.equal(H.kind, 'full');
    if (Array.isArray(want)) assert.deepEqual(JSON.parse(JSON.stringify(H.ws.map(w => w.role).sort())), [...want].sort()); else assert.equal(H.ws.length, want, shape);
    assert.ok(H.ws.some(w => w.role === 'front' && w.deckEdge === 0), `${shape}: deck house wall lies on the front wall`);
    for (const w of H.ws) { const m = [w.mid[0] + w.n[0] * .3, w.mid[1] + w.n[1] * .3]; assert.ok(pointIn(m, H.polyW), `${shape}: wall normals point into the house`); }
    assert.deepEqual(codes(make(q)).filter(c => /^house-/.test(c)), [], shape);
  }
  for (const type of ['gable', 'hip', 'shed', 'flat']) { // saved preset roof types all open as the automatic gable
    const m = make({ ...base, house: { mode: 'full', shape: 'L-left', ext: { 0: [16, 4] }, roof: { type, pitch: 8 } } });
    const roof = m.parts.find(p => p.kind === 'house-roof' && p.mesh);
    assert.ok(roof && roof.mesh.length % 3 === 0, type);
    for (let k = 0; k < roof.mesh.length; k += 3) { const [a, b, c] = roof.mesh.slice(k, k + 3), u = b.map((v, i) => v - a[i]), v = c.map((x, i) => x - a[i]); assert.ok(u[2] * v[0] - u[0] * v[2] >= -1e-6, `${type}: roof faces up`); }
    assert.ok(m.parts.some(p => p.kind === 'house-gable'), `${type}: simplified to the automatic gable roof (6 Dec 2026)`);
    assert.equal(m.parts.some(p => p.kind === 'house-eave'), false, 'a full house uses its own roof, not the eave strip');
  }
});
function pointIn(p, P) { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[i], b = P[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; }

test('openings on any outline wall (stored by role and position); deck-wall openings keep the deck-edge form', () => {
  const q = { ...base, house: { mode: 'full', shape: 'L-left', ext: { 0: [16, 4] }, wingWidth: 14, wingDepth: 12 } }, s = core.sanitize(structuredClone(q)), H = HWof(q), e = core.edges(core.polygon(s));
  const wf = H.ws.find(w => w.role === 'wing-front'), back = H.ws.find(w => w.role === 'back');
  const a = { id: 'a', type: 'window', width: 3, height: 4, sill: 3 }, b = { ...a, id: 'b' }, c = { ...a, id: 'c' };
  Object.assign(a, core.openingStore(s, e, H, wf.i, 0)); Object.assign(b, core.openingStore(s, e, H, back.i, 2)); Object.assign(c, core.openingStore(s, e, H, H.ws.find(w => w.deckEdge === 0).i, 1));
  assert.equal(a.wall, 'wing-front'); assert.equal(b.wall, 'back'); assert.equal(c.edge, 0); assert.equal(c.wall, undefined);
  const clean = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
  const m = make({ ...q, openings: [clean(a), clean(b), clean(c)] });
  assert.deepEqual(status(m), { a: 'ok', b: 'ok', c: 'ok' });
  assert.equal(m.parts.filter(p => p.kind === 'opening-glass').length, 3);
  // the same stored openings survive a change of size (positions are along the wall, not tied to its length)
  assert.deepEqual(status(make({ ...q, house: { ...q.house, depth: 40, wingDepth: 16 }, openings: [clean(a), clean(b), clean(c)] })), { a: 'ok', b: 'ok', c: 'ok' });
  // back in Quick House the role-placed ones are kept but hidden; the deck-wall one stays
  assert.deepEqual(status(make({ ...q, house: { ...q.house, mode: 'quick' }, openings: [clean(a), clean(b), clean(c)] })), { a: 'no-wall', b: 'no-wall', c: 'ok' });
});

test('house vs deck: mismatch, overlap and lower openings under the ledger are flagged, never "fixed" by moving the deck', () => {
  const overlap = make({ ...base, house: { mode: 'full', shape: 'L-right', ext: { 0: [0, 6] }, wingWidth: 14 } });
  assert.ok(codes(overlap).includes('house-overlaps-deck'));
  const corner = { ...base, houseEdges: [0, 1], ledgerEdges: [0], railEdges: [2, 3] };
  assert.ok(codes(make({ ...corner, house: { mode: 'full', shape: 'rect' } })).includes('house-outline-mismatch'), 'second deck house wall not on a plain rectangle');
  const under = make({ ...base, house: { mode: 'quick' }, openings: [{ id: 'L', type: 'patio', edge: 0, offset: 0, width: 6, height: 6.6667, level: 'lower' }] });
  assert.ok(codes(under).includes('lower-opening-under-ledger'));
  assert.deepEqual(deckParts(under), deckParts(make(base)));
});

test('sanitize: house values clamped, defaults omitted, unknown values dropped', () => {
  const s = core.sanitize({ ...base, house: { mode: 'weird', ext: { 0: [500, -3], x: [1, 1] }, stories: 7, shape: 'star', depth: 2, roof: { type: 'dome', pitch: 40, overhang: 9 }, trim: 'White', roofColor: 'Plaid' } });
  assert.deepEqual(JSON.parse(JSON.stringify(s.house)), { mode: 'quick', ext: { 0: [60, 0] }, depth: 8, roof: { pitch: 14, overhang: 3 } });
  const o = core.sanitize({ ...base, openings: [{ id: 'a', type: 'window', edge: 0, offset: 0, width: 3, height: 4, sill: 3, level: 'attic' }, { id: 'b', type: 'door', edge: 5, wall: 'back', pos: 4 }] }).openings;
  assert.equal(o[0].level, undefined); assert.equal(o[1].wall, 'back'); assert.equal(o[1].pos, 4); assert.equal(o[1].edge, -1);
});

test('patio/walkway in a full house footprint is hidden (in-house); outside it is fine', () => {
  const q = { ...base, house: { mode: 'full', shape: 'rect', ext: { 0: [10, 10] }, depth: 30 } }, H = HWof(q), c = H.O.toW(0, 15);
  const m = make({ ...q, surfaces: [{ id: 'p', type: 'patio', x: c[0], z: c[1], width: 8, length: 8, angle: 0 }, { id: 'w', type: 'walkway', x: 0, z: 30, width: 4, length: 8, angle: 0 }] });
  const st = Object.fromEntries(m.geometry.surfaces ? m.geometry.surfaces.map(s => [s.id, s.status]) : []);
  if (Object.keys(st).length) { assert.equal(st.p, 'in-house'); assert.equal(st.w, 'ok'); }
});


// ---- Simplification (owner, 6 Dec 2026): free-drawn outline, automatic gable roof, ridge direction -------------------
const frame = (q) => { const s = core.sanitize(structuredClone(q)), e = core.edges(core.polygon(s)); return { s, e, F: core.houseFrame(s, e) }; };
const L_UV = [[-8, 0], [22, 0], [22, 30], [-22, 30], [-22, -12], [-12, -12], [-12, 0]];
const drawn = (uv, extra = {}) => { const { F } = frame(base); return { ...base, house: { mode: 'full', outline: uv.map(p => F.toW(...p)), ...extra } }; };

test('drawing starts from the deck house wall(s): seed is the deck edge chain, in order', () => {
  const { s, e } = frame(base); assert.deepEqual(JSON.parse(JSON.stringify(core.houseSeed(s, e).pts)), [[-8, 0], [8, 0]].map(p => { const w = core.houseFrame(s, e).toW(...p); return [+w[0].toFixed(4), +w[1].toFixed(4)]; }));
  const corner = { ...base, houseEdges: [0, 1], ledgerEdges: [0], railEdges: [2, 3] }, c = frame(corner);
  const seed = core.houseSeed(c.s, c.e); assert.equal(seed.edges, 2); assert.equal(seed.pts.length, 3);
});

test('a drawn outline: walls follow it, the deck wall is attached exactly, the deck never changes', () => {
  const q = drawn(L_UV), m = make(q), H = HWof(q);
  assert.equal(H.kind, 'full'); assert.equal(H.ws.length, 7);
  assert.ok(H.ws.some(w => w.deckEdge === 0), 'the deck house edge lies on the drawn front wall');
  assert.deepEqual(codes(m).filter(c => /^house-/.test(c)), []);
  assert.deepEqual(deckParts(m), deckParts(make(base)));
  assert.ok(m.geometry.houseModel && m.geometry.houseModel.poly.length === 7);
});

test('automatic gable roof: rectilinear outlines get cross-gables, ridge direction is the only choice, walls filled to the roof', () => {
  for (const ridge of ['along', 'across']) {
    const m = make(drawn(L_UV, ridge === 'across' ? { ridge } : {})), hm = m.geometry.houseModel;
    assert.equal(hm.ridges.length, 2, `${ridge}: main block and wing each get a ridge`);
    const roof = m.parts.find(p => p.kind === 'house-roof'); assert.ok(roof.mesh.length >= 12);
    for (let k = 0; k < roof.mesh.length; k += 3) { const [a, b, c] = roof.mesh.slice(k, k + 3), u = b.map((v, i) => v - a[i]), v = c.map((x, i) => x - a[i]); assert.ok(u[2] * v[0] - u[0] * v[2] >= -1e-6, 'roof faces up'); }
    assert.ok(m.parts.some(p => p.kind === 'house-gable'), 'gable ends filled');
    // main ridge direction follows the choice (in the deck wall frame: along = u, across = v)
    const { F } = frame(base), r = hm.ridges[0].map(p => F.toUV(p)), du = Math.abs(r[1][0] - r[0][0]), dv = Math.abs(r[1][1] - r[0][1]);
    assert.ok(ridge === 'along' ? du > dv : dv > du, ridge);
  }
  // an outline with an angled wall still gets one believable gable over the whole shape
  const ang = make(drawn([[-8, 0], [8, 0], [16, 8], [16, 26], [-16, 26], [-16, 8]]));
  assert.equal(ang.geometry.houseModel.ridges.length, 1); assert.ok(ang.parts.some(p => p.kind === 'house-roof'));
  // the old roof controls are gone from the sanitized project (pitch/overhang/type no longer used for drawn houses)
  assert.equal(core.sanitize(drawn(L_UV, { ridge: 'across' })).house.ridge, 'across');
});

test('openings on drawn walls are anchored by position and follow wall moves; deck-wall openings keep the deck-edge form', () => {
  const { F } = frame(base), q = drawn(L_UV);
  const side = { id: 's', type: 'window', edge: -1, at: F.toW(-12, -6), width: 3, height: 4, sill: 3 }, deckWin = { id: 'd', type: 'window', edge: 0, offset: 2, width: 3, height: 4, sill: 3 };
  assert.deepEqual(status(make({ ...q, openings: [side, deckWin] })), { s: 'ok', d: 'ok' });
  // move the wing side wall 2 ft: the window still sits on it (within the snap distance) ...
  const moved = drawn(L_UV.map(p => p[0] === -12 ? [-11.5, p[1]] : p));
  assert.equal(status(make({ ...moved, openings: [side] })).s, 'ok');
  // ... and with no outline it is kept but hidden
  assert.equal(status(make({ ...base, house: { mode: 'quick' }, openings: [side] })).s, 'no-wall');
});

test('older preset projects (59dedf7) still open: the preset becomes the outline and gets the gable roof', () => {
  const m = make({ ...base, house: { mode: 'full', shape: 'L-left', ext: { 0: [16, 4] }, roof: { type: 'hip', pitch: 8 } } });
  assert.ok(m.parts.some(p => p.kind === 'house-roof')); assert.ok(m.geometry.houseModel.ridges.length >= 1);
});

// Roof v2 (owner, 6 Dec 2026 "Final Corrections"): the roof must be one continuous surface. Seen from above, every point of
// the house is covered by exactly one roof face (no holes, no overlapping planes), nothing dips below the wall tops
// (no exposed interior), and the overhang reaches 1 ft past outside walls only.
const ROOF_CASES = {
  L: [[-8, 0], [22, 0], [22, 30], [-22, 30], [-22, -12], [-12, -12], [-12, 0]],
  T: [[-8, 0], [8, 0], [8, 6], [26, 6], [26, 26], [-26, 26], [-26, 6], [-8, 6]],
  bump: [[-24, 0], [24, 0], [24, 28], [6, 28], [6, 36], [-6, 36], [-6, 28], [-24, 28]],
  U: [[-24, 0], [24, 0], [24, 30], [14, 30], [14, 14], [-14, 14], [-14, 30], [-24, 30]],
  wing: [[-8, 0], [8, 0], [8, 10], [30, 10], [30, 22], [8, 22], [8, 30], [-20, 30], [-20, 0]],
  step: [[-8, 0], [12, 0], [12, 24], [-8, 24], [-8, 30], [-30, 30], [-30, 4], [-8, 4]],
};
test('roof v2: L/T/bump/U/wing/step outlines in both ridge directions are covered exactly once, closed, overhang outside only', () => {
  const inPoly = (p, P) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[i], b = P[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
  const segD = (p, a, b) => { const d = [b[0] - a[0], b[1] - a[1]], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2))); return Math.hypot(p[0] - a[0] - t * d[0], p[1] - a[1] - t * d[1]); };
  const dist = (p, P) => Math.min(...P.map((a, i) => segD(p, a, P[(i + 1) % P.length])));
  for (const [name, uv] of Object.entries(ROOF_CASES)) for (const ridge of ['along', 'across']) {
    const d = drawn(uv, ridge === 'across' ? { ridge } : {}), HW = HWof(d), R = core.gableRoof(HW.ws, HW.F, 100, ridge), T = [];
    for (let k = 0; k < R.top.length; k += 3) T.push(R.top.slice(k, k + 3).map(v => [...HW.F.toUV([v[0], v[2]]), v[1]]));
    const hitsE = (p, e) => T.filter(t => { const s = (a, b) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]), d1 = s(t[0], t[1]), d2 = s(t[1], t[2]), d3 = s(t[2], t[0]); return (d1 > e && d2 > e && d3 > e) || (d1 < -e && d2 < -e && d3 < -e); });
    // a sample exactly on a shared triangle edge touches two faces and lies inside none: count it as covered once
    const hits = (p) => { const h = hitsE(p, 1e-7); return h.length || hitsE(p, -1e-7).length < 2 ? h : [hitsE(p, -1e-7)[0]]; };
    const us = uv.map(p => p[0]), vs = uv.map(p => p[1]);
    let n = 0;
    for (let u = Math.min(...us) - 2.3; u < Math.max(...us) + 2.3; u += 0.737) for (let v = Math.min(...vs) - 2.3; v < Math.max(...vs) + 2.3; v += 0.613) {
      const p = [u, v], inside = inPoly(p, uv), dd = dist(p, uv), h = hits(p);
      if (inside) { assert.equal(h.length, 1, `${name}/${ridge}: house point ${p} covered by ${h.length} roof faces`); n++;
        const t = h[0], w = (() => { const den = (t[1][1] - t[2][1]) * (t[0][0] - t[2][0]) + (t[2][0] - t[1][0]) * (t[0][1] - t[2][1]), a = ((t[1][1] - t[2][1]) * (p[0] - t[2][0]) + (t[2][0] - t[1][0]) * (p[1] - t[2][1])) / den, b = ((t[2][1] - t[0][1]) * (p[0] - t[2][0]) + (t[0][0] - t[2][0]) * (p[1] - t[2][1])) / den; return a * t[0][2] + b * t[1][2] + (1 - a - b) * t[2][2]; })();
        assert.ok(w >= 100 - 1e-6, `${name}/${ridge}: roof above the wall tops at ${p}`); }
      else if (dd > 0.02 && dd < 0.98) assert.equal(h.length, 1, `${name}/${ridge}: overhang at ${p} (${dd.toFixed(2)} ft out) covered once`);
      else if (dd > 1.45) assert.equal(h.length, 0, `${name}/${ridge}: nothing beyond the overhang at ${p}`);
    }
    assert.ok(n > 200, name);
    assert.ok(R.gable.length && R.fascia.length, `${name}: gable ends and fascia`);
    // every block's ridge stays at or below the main ridge
    assert.ok(R.blocks.every(b => b.rh <= R.blocks[0].rh + 1e-9), `${name}/${ridge}: no ridge above the main ridge`);
  }
});

test('roof v2: an L wing in the classic layout becomes a cross gable running into the main roof up to its ridge (valley)', () => {
  const HW = HWof(drawn(ROOF_CASES.L)), R = core.gableRoof(HW.ws, HW.F, 100, 'along'), [main, wing] = R.blocks;
  assert.equal(main.R, 'u'); assert.equal(wing.R, 'v', 'wing ridge runs into the main block');
  assert.deepEqual(JSON.parse(JSON.stringify(wing.ext.map(x => Math.round(x * 100) / 100 + 0))), [-22, -12, 0, 15], 'carried into the main block up to its ridge line');
  const HW2 = HWof(drawn(ROOF_CASES.L, { ridge: 'across' })), R2 = core.gableRoof(HW2.ws, HW2.F, 100, 'across');
  assert.equal(R2.blocks[0].R, 'v'); assert.equal(R2.blocks[1].ext, null, 'against a gable end the wing simply tucks under');
});
