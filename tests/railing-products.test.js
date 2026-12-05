'use strict';
// Railing system improvements (owner, 5 Dec 2026): selected railing products are DRAWN as that product on the one railing
// layout. Engine-level checks with the real presentation hook (DeckAppearance.railProfile from the product library):
//  - the layout never moves (post positions, railing LF, every non-railing part); designs without a product are unchanged;
//  - each system's distinctive features: Tuscany square/round 3/4 in. balusters and its rail sizes; Westbury separate post
//    and baluster finishes; RDI Avalon styles (balusters, cable, rod); AOS wood T-top/standard caps, 2x4 rails, 2x2 face-
//    mounted or between-rail balusters, round aluminum balusters, continuous cap or flat/pyramid post caps, the separate
//    1-1/2 in. stair handrail; glass, mesh and cable families;
//  - openings stay within 3-3/4 in. clear; infill ends inside its rails; per-edge and per-stair choices stay separate.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { loadEngine, ROOT } = require('./engine');
const { designs } = require('./baseline/designs');
const { RAIL_LINE } = require('./rail-inset');

const W = loadEngine(), core = W.DeckCore;
const CAT = JSON.parse(fs.readFileSync(path.join(ROOT, 'catalog', 'aos-product-catalog.json'), 'utf8'));
const ALL = designs(W);
const V = CAT.libraryVersion;
const R = (brandId, systemId, modelId, finishId, x = {}) => ({ libraryVersion: V, brandId, systemId, modelId, finishId, edges: {}, stairs: {}, ...x });
const withHook = (fn) => { W.DeckAppearance = W.AOSAppearance.create(CAT); try { return fn(W.DeckAppearance); } finally { delete W.DeckAppearance; } };
const make = (d) => JSON.parse(JSON.stringify(core.make(core.sanitize(structuredClone(d)))));
const D = ALL['multi-stair'], L = ALL['b3-showcase'];
const posts = (m) => m.parts.filter(p => /^(railing-post|stair-rail-post)$/.test(p.kind)).map(p => [+p.x.toFixed(6), +p.z.toFixed(6)]);
const nonRail = (m) => m.parts.filter(p => p.group !== 'rail').map(({ id, ...p }) => p);
const I = (x) => x / 12;
const TUSCANY = R('westbury', 'westbury-tuscany', 'westbury-tuscany--c10', 'westbury--black-fine-texture');
const hexOf = (id) => { for (const b of CAT.railing) if (b.finishes[id]) return b.finishes[id].look.hex; };

function everySelectable() {
  const out = [];
  for (const b of CAT.railing) for (const s of b.systems) if (s.selectable) for (const m of s.models) {
    const finish = s.finishIds.find(f => b.id !== 'aos-wood-railing' || b.finishes[f].group === 'lumber');
    if (finish) out.push([`${s.id} / ${m.id}`, R(b.id, s.id, m.id, finish)]);
  }
  return out;
}

test('railing products: every selectable system/model is drawn from a product profile; railing LF and all other parts unchanged (posts follow the product span)', () => withHook((A) => {
  const base = { deck: make(D), landing: make(L) };
  let n = 0;
  for (const [name, r] of everySelectable()) {
    assert.ok(A.railProfile({ catalogRailing: r }, null), `${name}: has a product profile (not the generic railing)`);
    for (const [key, d] of [['deck', D], ['landing', L]]) {
      const m = make({ ...d, catalogRailing: r }), b = base[key];
      // Railing span optimization (owner, 5 Dec 2026): posts are spaced by the PRODUCT's span. Westbury shares the AOS-default
      // span (6 ft clear, 2-1/2 in. posts), so its posts are exactly the default layout; RDI and AOS wood re-space per run.
      if (r.brandId === 'westbury') assert.deepEqual(posts(m), posts(b), `${name} (${key}): Westbury posts = the default layout`);
      assert.deepEqual(nonRail(m), nonRail(b), `${name} (${key}): everything but the railing unchanged`);
      assert.deepEqual([m.stats.deckRailLF, m.stats.stairRailLF, m.stats.totalRailLF], [b.stats.deckRailLF, b.stats.stairRailLF, b.stats.totalRailLF], `${name}: railing LF unchanged`);
      assert.deepEqual(m.alerts, b.alerts, `${name}: alerts unchanged`);
      const infill = m.parts.filter(p => /(baluster|rail-cable|rail-rod|glass-panel|mesh-panel|mesh-wire|infill-panel|lattice-bar)$/.test(p.kind));
      assert.ok(infill.length > 20, `${name}: infill drawn`);
      n++;
    }
  }
  assert.ok(n > 40, `${n} product builds`);
}));

test('railing products: without a selected product (and without the hook) the railing is the original one', () => {
  for (const [name, d] of Object.entries(ALL)) {
    const plain = make(d), hooked = withHook(() => make(d));
    assert.deepEqual(hooked.parts.filter(p => p.group === 'rail'), plain.parts.filter(p => p.group === 'rail'), name);
  }
});

test('Westbury Tuscany: 3/4 in. square (C10) or round (C101) balusters, Tuscany rail sizes, 36 in. top; separate post and baluster finishes', () => withHook(() => {
  const H = D.height;
  for (const [model, shape] of [['westbury-tuscany--c10', undefined], ['westbury-tuscany--c101', 'round']]) {
    const m = make({ ...D, catalogRailing: { ...TUSCANY, modelId: model } });
    const bal = m.parts.filter(p => p.kind === 'baluster');
    assert.ok(bal.every(b => Math.abs(b.w - I(.75)) < 1e-9 && b.shape === shape), `${model}: 3/4 in. ${shape || 'square'} balusters`);
    const top = m.parts.filter(p => p.kind === 'top-rail');
    assert.ok(top.every(t => Math.abs(t.d - I(1.75)) < 1e-9 && Math.abs(t.h - I(1.375)) < 1e-9 && Math.abs(t.y + t.h / 2 - (H + 3)) < 1e-9), 'top rail 1-3/4 x 1-3/8 in., top at 36 in.');
    assert.ok(m.parts.filter(p => p.kind === 'bottom-rail').every(t => Math.abs(t.h - I(1.25)) < 1e-9), 'bottom rail 1-1/4 in.');
  }
  const two = make({ ...D, catalogRailing: { ...TUSCANY, postFinishId: 'westbury--white-fine-texture', infillFinishId: 'westbury--bronze-fine-texture' } });
  assert.ok(two.parts.filter(p => p.kind === 'railing-post').every(p => p.color === hexOf('westbury--white-fine-texture')), 'posts in their own finish');
  assert.ok(two.parts.filter(p => p.kind === 'top-rail').every(p => p.color === hexOf('westbury--black-fine-texture')), 'rails keep the main finish');
  assert.ok(two.parts.filter(p => p.kind === 'baluster').every(p => p.color === hexOf('westbury--bronze-fine-texture')), 'balusters in their own finish');
}));

test('picket and wood infill: at most 3-3/4 in. clear between balusters and posts; each baluster ends inside its rails', () => withHook(() => {
  for (const r of [TUSCANY, R('rdi-railing', 'rdi-avalon', 'rdi-avalon--square-balusters', 'rdi--matte-black'), R('aos-wood-railing', 'aos-wood-railing', 'aos-wood-railing--ttop-wood', 'aos-wood--brown-treated'), R('aos-wood-railing', 'aos-wood-railing', 'aos-wood-railing--std-alum', 'aos-wood--brown-treated')]) {
    const m = make({ ...D, catalogRailing: r });
    for (const T of m.parts.filter(p => p.kind === 'top-rail')) {
      const d = [Math.cos(T.yaw), -Math.sin(T.yaw)], nr = [-d[1], d[0]], s = (p) => (p.x - T.x) * d[0] + (p.z - T.z) * d[1], off = (p) => Math.abs((p.x - T.x) * nr[0] + (p.z - T.z) * nr[1]);
      const ps = m.parts.filter(p => p.kind === 'railing-post' && off(p) < .06 && Math.abs(s(p)) <= T.w / 2 + .06).sort((a, b) => s(a) - s(b));
      const bs = m.parts.filter(p => p.kind === 'baluster' && off(p) < .2 && Math.abs(s(p)) <= T.w / 2).sort((a, b) => s(a) - s(b));
      if (ps.length < 2) continue;
      const edges = [s(ps[0]) + ps[0].w / 2, ...bs.flatMap(b => [s(b) - b.w / 2, s(b) + b.w / 2]), s(ps[1]) - ps[1].w / 2];
      for (let i = 0; i + 1 < edges.length; i += 2) assert.ok(edges[i + 1] - edges[i] <= I(3.75) + 1e-6, `${r.systemId}: clear opening ${((edges[i + 1] - edges[i]) * 12).toFixed(2)} in.`);
      const B = m.parts.find(p => p.kind === 'bottom-rail' && off(p) < .06 && Math.abs(s(p)) < .06);
      for (const b of bs) { assert.ok(b.y + b.h / 2 <= T.y + T.h / 2 + 1e-6, 'top end inside/below the top rail'); assert.ok(b.y - b.h / 2 >= B.y - B.h / 2 - 1e-6, 'bottom end on the bottom rail'); }
    }
  }
}));

test('AOS wood railing (owner D4): T-top 2x6 or standard 2x4 cap at 36 in., vertical 2x4 rails, 3 in. bottom gap, 2x2 face-mounted or between, aluminum between, post-top choices, stair handrail', () => withHook(() => {
  const H = D.height, wood = (model, x = {}) => make({ ...D, catalogRailing: R('aos-wood-railing', 'aos-wood-railing', model, 'aos-wood--brown-treated', x) });
  for (const [model, capW] of [['aos-wood-railing--ttop-wood', 5.5], ['aos-wood-railing--std-wood', 3.5]]) {
    const m = wood(model), caps = m.parts.filter(p => p.kind === 'rail-cap');
    assert.ok(caps.length && caps.every(c => Math.abs(c.d - I(capW)) < 1e-9 && Math.abs(c.h - I(1.5)) < 1e-9 && Math.abs(c.y + c.h / 2 - (H + 3)) < 1e-9), `${model}: ${capW} in. flat cap, top at 36 in.`);
    assert.ok(m.parts.filter(p => p.kind === 'top-rail').every(t => Math.abs(t.h - I(3.5)) < 1e-9 && Math.abs(t.d - I(1.5)) < 1e-9 && Math.abs(t.y + t.h / 2 - (H + 3 - I(1.5))) < 1e-9), 'vertical 2x4 upper rail directly under the cap');
    assert.ok(m.parts.filter(p => p.kind === 'bottom-rail').every(t => Math.abs(t.y - t.h / 2 - (H + I(3))) < 1e-9), 'lower 2x4 3 in. above the decking');
    const rp = m.parts.filter(p => p.kind === 'railing-post'), under = rp.filter(p => Math.abs(p.y + p.h / 2 - (H + 3 - I(1.5))) < 1e-6);
    // Stair corrections (owner, 5 Dec 2026): posts end under the continuous cap, except the stair end posts, which stand 3 in.
    // above the caps that terminate against them (D4 Q7) and carry a flat wood post cap.
    const capped = m.parts.filter(p => p.kind === 'post-cap');
    assert.ok(rp.every(p => Math.abs(p.w - I(3.5)) < 1e-9 && (Math.abs(p.y + p.h / 2 - (H + 3 - I(1.5))) < 1e-6 || (p.y + p.h / 2 > H + 3 + I(2.9) && capped.some(c => Math.hypot(c.x - p.x, c.z - p.z) < .02)))), '4x4 posts end under the cap, or rise above it with a post cap at a stair');
    assert.ok(under.length > rp.length / 2, 'deck posts end directly under the continuous cap');
    assert.ok(m.parts.filter(p => p.kind === 'post-cap').every(c => /\(stair post\)/.test(c.label) && m.parts.some(p => /rail-post$|railing-post/.test(p.kind) && Math.hypot(c.x - p.x, c.z - p.z) < .02 && Math.abs(c.y - c.h / 2 - (p.y + p.h / 2)) < 1e-6)), 'continuous cap: post caps only on the exposed stair end posts, seated on them');
    const bal = m.parts.filter(p => p.kind === 'baluster');
    assert.ok(bal.every(b => Math.abs(b.w - I(1.5)) < 1e-9 && b.mat === 'wood'), '2x2 wood balusters');
    const between = wood(model, { balusterMount: 'between' }).parts.filter(p => p.kind === 'baluster');
    assert.ok(Math.abs(bal[0].h - between[0].h) > I(3), 'face-mounted 2x2 spans the rails; between-rail 2x2 sits between them');
    const sh = m.parts.filter(p => p.kind === 'stair-handrail');
    assert.ok(sh.length && sh.every(h => h.shape === 'round' && Math.abs(h.d - I(1.5)) < 1e-9 && h.color === '#26272a'), 'separate 1-1/2 in. round satin-black stair handrail');
    assert.ok(m.parts.filter(p => p.kind === 'handrail-bracket').length >= sh.length * 2, 'stand-off brackets at the stair posts');
  }
  const al = wood('aos-wood-railing--ttop-alum');
  assert.ok(al.parts.filter(p => p.kind === 'baluster').every(b => b.shape === 'round' && b.color === '#1d1d1f'), 'round black aluminum balusters');
  for (const [top, n] of [['flat', 'flat'], ['pyramid', 'pyramid']]) {
    const m = wood('aos-wood-railing--ttop-wood', { postTop: top }), caps = m.parts.filter(p => p.kind === 'post-cap');
    assert.ok(caps.length >= m.counts.railPosts - 2 && caps.every(c => n === 'pyramid' ? c.shape === 'pyramid' : !c.shape), `${top} post caps on exposed posts`);
    assert.ok(m.parts.filter(p => p.kind === 'railing-post').every(p => p.y + p.h / 2 > H + 3), 'exposed posts rise above the cap');
  }
}));

test('RDI Avalon styles, cable, rod, glass and mesh families: their own infill; Avalon 2-1/2 in. posts', () => withHook(() => {
  const k = (r) => { const m = make({ ...D, catalogRailing: r }), c = {}; for (const p of m.parts) c[p.kind] = (c[p.kind] || 0) + 1; return { m, c }; };
  let x = k(R('rdi-railing', 'rdi-avalon', 'rdi-avalon--square-balusters', 'rdi--matte-black'));
  assert.ok(x.m.parts.filter(p => p.kind === 'railing-post').every(p => Math.abs(p.w - I(2.5)) < 1e-9), 'Avalon 2-1/2 in. posts');
  x = k(R('rdi-railing', 'rdi-avalon', 'rdi-avalon--cable-rail', 'rdi--matte-black')); assert.ok(x.c['rail-cable'] > 20 && !x.c.baluster, 'Avalon cable: cables, no balusters');
  x = k(R('rdi-railing', 'rdi-avalon', 'rdi-avalon--horizontal-rod-matte-bla', 'rdi--matte-black')); assert.ok(x.c['rail-rod'] > 20 && !x.c.baluster, 'Avalon horizontal rod');
  x = k(R('rdi-railing', 'rdi-avalon', 'rdi-avalon--square-balusters-2-to-3', 'rdi--matte-black')); assert.ok(x.c['mid-rail'] > 5, 'Avalon 2-to-3 rail adapter: a mid rail');
  x = k(R('westbury', 'westbury-veranda', 'westbury-veranda--c70', 'westbury--satin-black')); assert.ok(x.c['glass-panel'] > 5 && x.m.parts.filter(p => p.kind === 'glass-panel').every(p => p.mat === 'glass'), 'Veranda glass panels');
  x = k(R('westbury', 'westbury-bella-cavo', 'westbury-bella-cavo--c90', 'westbury--satin-black')); assert.ok(x.c['rail-cable'] > 20, 'Bella Cavo cables');
  x = k(R('westbury', 'westbury-riviera', 'westbury-riviera--c30', 'westbury--satin-black')); assert.ok(x.c['mid-rail'] > 5, 'Riviera third rail');
  x = k(R('rdi-railing', 'rdi-overlook', 'rdi-overlook--square-balusters', 'rdi--white')); assert.ok(x.c['rail-cap'] > 5, 'Overlook T-top board');
}));

test('per-edge and per-stair railings stay separate: changing one section leaves every other section exactly as it was', () => withHook(() => {
  const m0 = make({ ...D, catalogRailing: TUSCANY });
  const e = m0.intent.railEdges[0], st = D.staircases[0].id;
  const mixed = make({ ...D, catalogRailing: { ...TUSCANY, edges: { [e]: R('aos-wood-railing', 'aos-wood-railing', 'aos-wood-railing--ttop-wood', 'aos-wood--brown-treated') }, stairs: { [st]: R('rdi-railing', 'rdi-avalon', 'rdi-avalon--square-balusters', 'rdi--matte-bronze') } } });
  assert.ok(mixed.parts.some(p => p.kind === 'rail-cap'), 'the wood edge has its cap');
  assert.ok(mixed.parts.filter(p => /^stair-/.test(p.kind) && p.color === hexOf('rdi--matte-bronze')).length > 10, 'the customized stair is RDI');
  // Deck edges that were not customized are drawn exactly as before (their top rails, bottom rails and balusters).
  const edgeParts = (m, idx) => { const es = core.edges(core.polygon(m.intent)), ed = es[idx]; return m.parts.filter(p => /^(top-rail|bottom-rail|baluster)$/.test(p.kind) && Math.abs((p.x - ed.a[0]) * ed.n[0] + (p.z - ed.a[1]) * ed.n[1] + RAIL_LINE) < .2 && (p.x - ed.a[0]) * ed.t[0] + (p.z - ed.a[1]) * ed.t[1] > .5 && (p.x - ed.a[0]) * ed.t[0] + (p.z - ed.a[1]) * ed.t[1] < ed.len - .5).map(({ id, ...p }) => p); };
  for (const other of m0.intent.railEdges.filter(i => i !== e)) { const x = edgeParts(m0, other); assert.ok(x.length > 5, `edge ${other}: parts found`); assert.deepEqual(edgeParts(mixed, other), x, `edge ${other} unchanged`); }
}));

test('railing products: profile fidelity is reported honestly (manufacturer / AOS / approximate)', () => withHook((A) => {
  const rows = [];
  for (const [name, r] of everySelectable()) { const P = A.railProfile({ catalogRailing: r }, null); rows.push([name, P.fidelity]); assert.ok(['manufacturer', 'aos', 'approximate'].includes(P.fidelity)); assert.ok(P.dims.length > 20, `${name}: describes what is drawn`); }
  assert.equal(A.railProfile({ catalogRailing: TUSCANY }, null).fidelity, 'manufacturer');
  assert.equal(A.railProfile({ catalogRailing: R('aos-wood-railing', 'aos-wood-railing', 'aos-wood-railing--ttop-wood', 'aos-wood--brown-treated') }, null).fidelity, 'aos');
  console.log('# approximate: ' + rows.filter(r => r[1] === 'approximate').map(r => r[0].split(' / ')[0]).filter((v, i, a) => a.indexOf(v) === i).join(', '));
}));

test('railing selection (5 Dec 2026): Riviera designs, Bella Cavo C90/C91, Sorrento mesh sizes are drawn differently; product stair rails 36 in. above the nosing', () => withHook(() => {
  const WB = (sys, m) => make({ ...D, catalogRailing: R('westbury', sys, m, 'westbury--black-fine-texture') });
  const H = D.height, deckBal = (m) => m.parts.filter(p => p.kind === 'baluster'), tall = (m) => { const b = deckBal(m), mx = Math.max(...b.map(p => p.h)); return b.filter(p => p.h > mx - 1e-6).length / b.length; };
  assert.equal(tall(WB('westbury-riviera', 'westbury-riviera--c31')), 1, 'Riviera I: all balusters to the top rail');
  const c30 = WB('westbury-riviera', 'westbury-riviera--c30'), short = deckBal(c30);
  assert.ok(short.every(b => b.y + b.h / 2 < H + 3 - I(5)), 'Riviera C30: balusters stop at the mid rail');
  for (const [m, f] of [['c32', 1 / 2], ['c33', 1 / 3], ['c34', 1 / 4]]) assert.ok(Math.abs(tall(WB('westbury-riviera', 'westbury-riviera--' + m)) - f) < .12, `${m}: about ${f} of the balusters reach the top rail`);
  assert.ok(WB('westbury-riviera', 'westbury-riviera--c30r').parts.some(p => p.kind === 'rail-ring'), 'Riviera R rings');
  assert.ok(!c30.parts.some(p => p.kind === 'rail-ring'));
  const c90 = WB('westbury-bella-cavo', 'westbury-bella-cavo--c90'), c91 = WB('westbury-bella-cavo', 'westbury-bella-cavo--c91');
  assert.equal(c90.parts.filter(p => /bottom-rail$/.test(p.kind)).length, 0, 'C90 top rail only'); assert.ok(c91.parts.filter(p => p.kind === 'bottom-rail').length > 5, 'C91 top and bottom rail');
  const wires = (m) => m.parts.filter(p => /mesh-wire$/.test(p.kind)).length, m60 = wires(WB('westbury-sorrento', 'westbury-sorrento--c60')), m61 = wires(WB('westbury-sorrento', 'westbury-sorrento--c61'));
  assert.ok(m60 > m61 * 1.3, `2-3/8 in. mesh has more wires (${m60}) than 3-5/8 in. (${m61})`);
  // Owner 5 Dec 2026: 36 in. preferred stair railing height (top of rail above the nosing line) for product railings.
  const t = make({ ...D, catalogRailing: TUSCANY }), plain = make(D), st = (m) => m.parts.filter(p => p.kind === 'stair-top-rail');
  for (const [a, b] of st(t).map((p, i) => [p, st(plain)[i]])) assert.ok(Math.abs((a.y + a.h / (2 * Math.cos(a.rz || 0))) - (b.y + b.h / (2 * Math.cos(b.rz || 0))) - (3 - 2.85)) < .02 || a.y > b.y, 'product stair rail raised to 36 in.');
}));
