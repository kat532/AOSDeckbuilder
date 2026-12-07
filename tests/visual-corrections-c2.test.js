'use strict';
// Owner visual corrections C2 (4 Dec 2026): decking lines and lightweight textures. Render-only checks run in Node on the
// real renderer module (window.Deck3D.buildGeometry / woodInfo) and the real appearance module; the engine guard
// (tests/v53-engine-unchanged.test.js) proves the model itself is unchanged.
//  Causes fixed: (1) grain in world x/z (stripes ~4 in. apart beating against 5.5 in. boards, crossing boards laid the
//  other way); (2) a world-grid "knot" term painting 5x7 in. blocks across boards; (3) per-PIECE shade variation, so the
//  triangle-clipped pieces of one board got different tones (diagonal patches); (4) coincident side walls at those
//  triangle cuts (faint diagonal lines); (5) joist tops lit in full sun through the board gaps.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { loadEngine, ROOT } = require('./engine');
const { designs } = require('./baseline/designs');

const W = loadEngine(), core = W.DeckCore, R = W.Deck3D;
const CAT = JSON.parse(fs.readFileSync(path.join(ROOT, 'catalog', 'aos-product-catalog.json'), 'utf8'));
const HTML = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const ALL = designs(W);
const V = '2026-11-11.1';
const withHook = (fn) => { W.DeckAppearance = W.AOSAppearance.create(CAT); try { return fn(W.DeckAppearance); } finally { delete W.DeckAppearance; } };
const PRODUCTS = {
  trex: { libraryVersion: V, brandId: 'trex', lineId: 'trex-transcend', colorId: 'trex-transcend--spiced-rum', frameColorId: 'trex-transcend--tiki-torch' },
  pvc: { libraryVersion: V, brandId: 'timbertech', lineId: 'timbertech-harvest', colorId: 'timbertech-harvest--kona' },
  treated: { libraryVersion: V, brandId: 'treated-wood', lineId: 'aos-treated-brown', colorId: 'aos-treated-brown--brown-treated' },
};
const STRIDE = 12; // pos3 normal3 color3 uv2 mat1
function verts(data) { const out = []; for (let i = 0; i < data.length; i += STRIDE) out.push({ p: [data[i], data[i + 1], data[i + 2]], n: [data[i + 3], data[i + 4], data[i + 5]], c: [data[i + 6], data[i + 7], data[i + 8]], uv: [data[i + 9], data[i + 10]], mat: data[i + 11] }); return out; }

test('C2: the wood shader uses board-local coordinates; the world-grid knot blocks and world-x/z grain are gone', () => {
  assert.doesNotMatch(HTML, /hash\(floor\(v_uv\*vec2\(2\.2,1\.7\)\)\)/, 'world-grid knot term removed');
  assert.doesNotMatch(HTML, /sin\(v_uv\.y\*18\.0 \+ sin\(v_uv\.x\*1\.7\)/, 'world-z grain removed');
  assert.match(HTML, /board-local/i);
});

test('C2: every clipped piece of one physical board shares its axis, across extent and seed; boards in a course are separated only by real gaps', () => {
  for (const name of ['multi-stair', 'L-24x18', 'U-32x22', 'diagonal-boards', 'double-border-dividers', 'cut-corner']) {
    if (!ALL[name]) continue;
    const m = core.make(core.sanitize(ALL[name])), info = R.woodInfo(m, m.parts);
    const field = m.parts.filter(p => p.kind === 'field-board');
    assert.ok(field.length > 10, name);
    const byCourse = new Map();
    for (const p of field) { const i = info.get(p); assert.ok(i, `${name}: ${p.id} has board info`); if (!byCourse.has(p.courseId)) byCourse.set(p.courseId, []); byCourse.get(p.courseId).push([p, i]); }
    for (const [course, list] of byCourse) {
      const i0 = list[0][1];
      for (const [, i] of list) { assert.deepEqual(i.axis, i0.axis); assert.equal(i.c0, i0.c0, `${name} course ${course}: one across extent`); }
      // pieces that touch along the board belong to the same board (same seed and tone)
      const sorted = list.map(([p, i]) => { const a = p.footprint.map(v => v[0] * i.axis[0] + v[1] * i.axis[1]); return { i, a0: Math.min(...a), a1: Math.max(...a) }; }).sort((x, y) => x.a0 - y.a0);
      let end = -Infinity, prev = null;
      for (const s of sorted) { if (prev && s.a0 <= end + .01) { assert.equal(s.i.seed, prev.i.seed, `${name} course ${course}: touching pieces share a seed`); assert.equal(s.i.h, prev.i.h); } end = Math.max(end, s.a1); prev = s; }
    }
    // frame boards: one board per edge and course
    for (const p of m.parts.filter(q => q.kind === 'picture-frame')) { const i = info.get(p), e = m.geometry.edges[p.frameEdge].t, l = Math.hypot(...e); assert.ok(Math.abs(i.axis[0] - e[0] / l) < 1e-9 && Math.abs(i.axis[1] - e[1] / l) < 1e-9, 'frame grain runs along its edge'); }
  }
});

test('C2: wood UVs are (along, 4*seed + across 0..1) and continuous across piece cuts; deterministic; positions unchanged', () => withHook(() => {
  const m = core.make(core.sanitize({ ...ALL['multi-stair'], catalogDecking: PRODUCTS.trex })), parts = m.parts.filter(p => p.kind === 'field-board');
  const a = R.buildGeometry(parts), b = R.buildGeometry(parts);
  assert.deepEqual([...a], [...b], 'deterministic');
  for (const v of verts(a)) { const seed = Math.floor(v.uv[1] / 4), cn = v.uv[1] - seed * 4; assert.ok(seed >= 0 && seed < 8); assert.ok(cn >= -1e-6 && cn <= 1 + 1e-6, 'across within the board'); assert.ok(v.mat >= 0 && v.mat < .5, 'still the wood material'); }
  // every top vertex lies on the part's own footprint (no geometry moved): compare top-face xz with footprints
  const tops = verts(a).filter(v => v.n[1] > .5);
  const pts = parts.flatMap(p => p.footprint);
  for (const v of tops) assert.ok(pts.some(q => Math.abs(q[0] - v.p[0]) < 1e-4 && Math.abs(q[1] - v.p[2]) < 1e-4), 'top vertices are footprint corners');
}));

test('C2: collection character from the library material — smooth PVC, composite, variegated, treated lumber; neutral when nothing is chosen', () => withHook((A) => {
  const style = (colorId) => { for (const br of CAT.decking) for (const l of br.lines) for (const c of l.colors) if (c.id === colorId) return A.style({ kind: 'field-board', color: c.look.hex }); };
  assert.equal(style('timbertech-harvest--kona'), 1, 'advanced PVC: smooth');
  assert.equal(style('trex-select--saddle'), 2, 'composite');
  assert.equal(style('trex-transcend--spiced-rum'), 3, 'variegated composite (high variegation)');
  assert.equal(style('aos-treated-brown--brown-treated'), 4, 'pressure-treated lumber');
  assert.equal(A.style({ kind: 'field-board', color: A.NEUTRAL }), 5, 'neutral surface');
  assert.equal(A.style({ kind: 'field-board', color: core.PALETTES['Brown Oak'] }), null, 'concept/legacy colors keep the default');
  for (const br of CAT.decking) for (const l of br.lines) for (const c of l.colors) {
    const part = { kind: 'field-board', color: c.look.hex, x: 0, y: 0, z: 0 };
    const variants = new Set([0, .3, .6, .9].map(h => A.shade(part, h)));
    assert.ok(variants.size >= 2 && variants.size <= 4, `${c.id}: 2-4 variants`);
    assert.equal(A.shade(part, .3), A.shade(part, .3), 'deterministic');
    const base = [1, 3, 5].map(i => parseInt(c.look.hex.slice(i, i + 2), 16));
    for (const v of variants) { const rgb = [1, 3, 5].map(i => parseInt(v.slice(i, i + 2), 16)); assert.ok(Math.max(...rgb.map((x, i) => Math.abs(x - base[i]))) <= 24, `${c.id}: subtle variation (${v} vs ${c.look.hex})`); }
  }
}));

test('C2: material values per style are encoded on decking, frames, fascia, stairs and landings; framing lumber keeps the default', () => withHook(() => {
  for (const [key, want] of [['pvc', 1], ['trex', 3], ['treated', 4]]) {
    const m = core.make(core.sanitize({ ...ALL['multi-stair'], catalogDecking: PRODUCTS[key] }));
    for (const kind of ['field-board', 'picture-frame', 'stair-tread', 'stair-riser', 'fascia']) {
      const ps = m.parts.filter(p => p.kind === kind); assert.ok(ps.length, kind);
      const mats = new Set(verts(R.buildGeometry(ps)).map(v => Math.round(v.mat / .08)));
      if (kind === 'field-board') assert.deepEqual([...mats], [want], `${key} ${kind}`);
      else assert.ok([...mats].every(s => s >= 1 && s <= 4), `${key} ${kind}: product style`);
    }
    const joists = m.parts.filter(p => p.kind === 'joist');
    assert.deepEqual([...new Set(verts(R.buildGeometry(joists)).map(v => v.mat))], [0], 'framing lumber: default');
  }
}));

test('C2: performance — geometry for the largest baseline designs builds quickly (no texture images)', () => withHook(() => {
  // Counts embedded images. The vendored Supabase client (AOS cloud, 7 Dec 2026) mentions "data:image/" in its own
  // content-type handling; it is not an image, so that block is left out of the count.
  const imgs = (h) => (h.replace(/<!-- supabase-js:begin -->[\s\S]*?<!-- supabase-js:end -->/, '').match(/data:image\//g) || []).length;
  const before = require('child_process').execFileSync('git', ['show', '124aa7d:index.html'], { cwd: ROOT, maxBuffer: 1 << 26 }).toString();
  assert.equal(imgs(HTML), imgs(before), 'no texture images added (procedural only)');
  let worst = 0;
  for (const [name, d] of Object.entries(ALL)) {
    const m = core.make(core.sanitize({ ...d, catalogDecking: PRODUCTS.trex }));
    const t0 = process.hrtime.bigint(); R.woodInfo(m, m.parts); R.buildGeometry(m.parts); const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    worst = Math.max(worst, ms); assert.ok(ms < 1500, `${name}: ${ms.toFixed(0)} ms`);
  }
  console.log(`# worst geometry build ${worst.toFixed(0)} ms`);
}));
