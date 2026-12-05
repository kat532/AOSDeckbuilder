'use strict';
// Final overhang & fascia corrections (owner construction standards, 5 Dec 2026):
//  1. No picture frame = no overhang: the 1.5 in. overhang applies ONLY where picture-frame decking is installed; an
//     unframed edge's decking stops flush with the outside face of the rim.
//  2. Landings follow the same rule: a picture-framed landing overhangs its rim faces by 1.5 in. on its open sides and far
//     edge (not where the upper flight arrives); an unframed landing has no overhang.
//  3. Fascia is a nominal 12 in. board (the selected collection's fascia, manufacturer actual width and thickness; otherwise
//     nominal 1x12 lumber, 3/4 x 11-1/4 in.), on the rim face, directly beneath the decking (framed or not), covering the rim, ripped to the
//     framing depth (nothing below the framing) and never past the finished picture-frame edge.
// Structure (deck and landing size, framing, posts, footings, stairs, railings) is compared with 648bbb8 part by part.
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { loadEngine, ROOT } = require('./engine');
const { designs } = require('./baseline/designs');

const W = loadEngine(), core = W.DeckCore;
const load = (rev) => { const f = path.join(os.tmpdir(), `aos-final-${rev}-${process.pid}.html`); fs.writeFileSync(f, execFileSync('git', ['show', `${rev}:index.html`], { cwd: ROOT, maxBuffer: 1 << 26 })); const e = loadEngine(f); fs.unlinkSync(f); return e; };
const PREV = load('648bbb8'), ORIG = load('124aa7d');
const CAT = JSON.parse(fs.readFileSync(path.join(ROOT, 'catalog', 'aos-product-catalog.json'), 'utf8'));
const ALL = designs(W);
const make = (E, d) => JSON.parse(JSON.stringify(E.DeckCore.make(E.DeckCore.sanitize(structuredClone(d)))));
const OVER = 1.5 / 12, FT = 1 / 12, T0 = core.FASCIA_DEFAULT.thicknessIn / 12;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const FINISH = /^(field-board|picture-frame|divider-board|fascia|landing-board|landing-frame|landing-fascia)$/;
// Railing span optimization (owner, 5 Dec 2026): railing parts follow the new per-run post spacing (tests/rail-span.test.js).
const struct = (m) => m.parts.filter(p => !FINISH.test(p.kind) && p.group !== 'rail').map(({ id, ...p }) => p);
const rimDepth = (m) => m.parts.find(p => p.kind === 'rim-joist').h;

// Landing variants: straight, turned left and right; no frame, single, double; two heights.
const BASE = ALL['b3-showcase'];
const LANDINGS = [];
for (const bc of [0, 1, 2]) for (const turn of ['straight', 'left', 'right']) for (const height of [6, 9])
  LANDINGS.push([`landing bc${bc} ${turn} h${height}`, { ...BASE, borderCount: bc, height, staircases: BASE.staircases.map(s => ({ ...s, landing: { ...s.landing, turn } })) }]);
for (const [n, d] of Object.entries(ALL)) if ((d.staircases || []).some(s => s.landing)) LANDINGS.push([n, d]);
const SHAPES = Object.entries(ALL).concat([['no-border L', { ...ALL['L-24x18'], borderCount: 0 }], ['no-border cut-corner', { ...ALL['cut-corner'], borderCount: 0 }], ['no-border U', { ...ALL['U-32x22'], borderCount: 0 }], ['double-frame angled', { ...ALL['free-hexagon'], borderCount: 2 }]]);

test('final 1: the 1.5 in. overhang only where a picture frame is installed; unframed edges are flush with the rim face (straight, angled, inside and outside corners)', () => {
  let framed = 0, flush = 0;
  for (const [name, d] of SHAPES) {
    const m = make(W, d), q = m.intent;
    for (const e of m.geometry.edges) {
      if (q.houseEdges.includes(e.i)) continue;
      const out = (p) => dot([p[0] - e.a[0], p[1] - e.a[1]], e.n) + core.RIM_FACE_INSET;
      const al = (p) => dot([p[0] - e.a[0], p[1] - e.a[1]], e.t);
      const pts = m.parts.filter(p => (q.borderCount ? p.kind === 'picture-frame' && p.frameEdge === e.i : p.kind === 'field-board') && p.footprint).flatMap(p => p.footprint).filter(v => (q.borderCount ? al(v) > -.2 && al(v) < e.len + .2 : al(v) > .01 && al(v) < e.len - .01) && Math.abs(out(v)) < .5);
      assert.ok(pts.length, `${name} edge ${e.i}`);
      const reach = Math.max(...pts.map(out));
      if (q.borderCount) { assert.ok(Math.abs(reach - OVER) < 1e-6, `${name} edge ${e.i}: framed edge ${(reach * 12).toFixed(3)} in. past the rim face`); framed++; }
      else { assert.ok(Math.abs(reach) < 1e-6, `${name} edge ${e.i}: unframed edge flush with the rim face (${(reach * 12).toFixed(3)} in.)`); flush++; }
    }
  }
  assert.ok(framed > 80 && flush > 10, `${framed} framed, ${flush} unframed edges`);
});

test('final 1: decks without a picture frame no longer carry overhang quantities (field LF below both 648bbb8 and 124aa7d); framed decks unchanged from 648bbb8', () => {
  for (const [name, d] of SHAPES) {
    const a = make(PREV, d), b = make(W, d), o = make(ORIG, d);
    if (b.intent.borderCount) assert.deepEqual(b.materials.decking, a.materials.decking, `${name}: framed deck decking takeoff unchanged`);
    else { assert.ok(b.materials.decking.field.lf < a.materials.decking.field.lf && b.materials.decking.field.lf < o.materials.decking.field.lf, `${name}: ${o.materials.decking.field.lf} / ${a.materials.decking.field.lf} -> ${b.materials.decking.field.lf}`); }
  }
});

test('final 3: fascia — nominal 12 in. board on the rim face, directly beneath the decking, covering the rim, nothing below the framing, never past the finished edge; mitered; stops at stair openings', () => {
  for (const [name, d] of SHAPES) {
    const m = make(W, d), q = m.intent, H = q.height, jd = rimDepth(m), fr = q.borderCount > 0;
    const fas = m.parts.filter(p => p.kind === 'fascia');
    for (const f of fas) {
      const e = m.geometry.edges[+f.connect.split('-')[1]], out = (p) => dot([p[0] - e.a[0], p[1] - e.a[1]], e.n) + core.RIM_FACE_INSET;
      const o = f.footprint.map(out), top = f.y + f.h / 2, bot = f.y - f.h / 2;
      assert.ok(Math.abs(Math.min(...o)) < 1e-6, `${name}: back on the rim face`);
      assert.ok(Math.abs(Math.max(...o) - T0) < 1e-6, `${name}: nominal 1x12 thickness (3/4 in.)`);
      if (fr) assert.ok(Math.max(...o) < OVER, `${name}: behind the finished picture-frame edge`);
      assert.ok(top <= H - FT && top > H - FT - .01, `${name}: directly beneath the decking`);
      assert.ok(bot >= H - FT - jd - 1e-6, `${name}: nothing below the framing`);
      assert.ok(f.h <= core.FASCIA_DEFAULT.widthIn / 12 + 1e-9, `${name}: within the 11-1/4 in. board`);
      assert.ok(f.h >= Math.min(core.FASCIA_DEFAULT.widthIn / 12, jd) - .005, `${name}: covers the rim (ripped to ${(f.h * 12).toFixed(2)} in.)`);
    }
    const F = m.materials.fascia;
    assert.equal(F.runs, fas.length + m.parts.filter(p => p.kind === 'landing-fascia').length); assert.equal(F.profile.id, 'nominal-1x12');
    assert.ok(Math.abs(F.deckLF - fas.reduce((t, f) => { const e = m.geometry.edges[+f.connect.split('-')[1]], v = f.footprint.map(p => dot(p, e.t)); return t + Math.max(...v) - Math.min(...v); }, 0)) < .02, `${name}: fascia LF from the drawn runs`);
    assert.ok(F.boards12ft >= Math.ceil(F.lf / 12), `${name}: 12 ft boards`);
  }
});

test('final 3: the selected collection\'s fascia (manufacturer actual width and thickness) is used; nominal 1x12 otherwise', () => {
  const d = ALL['multi-stair'];
  const want = { 'trex-transcend': [11.375, .56], 'timbertech-vintage': [11.75, .5], 'timbertech-terrain': [11.95, .575], 'moistureshield-meridian': [11.25, .67], 'deckorators-voyage': [11.25, .4375], 'deckorators-vista': [11.25, .5] };
  W.DeckAppearance = W.AOSAppearance.create(CAT);
  try {
    for (const b of CAT.decking) for (const l of b.lines) {
      const c = l.colors.find(x => x.selectable); if (!c || !l.selectable) continue;
      const m = make(W, { ...d, catalogDecking: { libraryVersion: CAT.libraryVersion, brandId: b.id, lineId: l.id, colorId: c.id } });
      const F = m.materials.fascia, fas = m.parts.filter(p => p.kind === 'fascia');
      if (want[l.id]) assert.deepEqual([F.profile.actualWidthIn, F.profile.actualThicknessIn], want[l.id], l.id);
      if (l.fasciaProfile) { assert.equal(F.profile.id, l.fasciaProfile.id); assert.equal(F.profile.basis, 'manufacturer'); }
      else assert.equal(F.profile.id, 'nominal-1x12', `${l.id}: no listed fascia -> nominal 1x12`);
      const e = m.geometry.edges[+fas[0].connect.split('-')[1]], o = fas[0].footprint.map(p => dot([p[0] - e.a[0], p[1] - e.a[1]], e.n) + core.RIM_FACE_INSET);
      assert.ok(Math.abs(Math.max(...o) - F.profile.actualThicknessIn / 12) < 1e-6, `${l.id}: drawn thickness`);
      const shape = (x) => struct(x).map(({ color, ...p }) => p);
      assert.deepEqual(shape(m), shape(make(W, d)), `${l.id}: a product choice changes no structure (colors only)`);
      assert.deepEqual(m.materials.decking, make(W, d).materials.decking, `${l.id}: decking takeoff independent of product`);
    }
  } finally { delete W.DeckAppearance; }
});

function landingRects(m) {
  return m.geometry.stairs.filter(s => s.landing).map(s => {
    const L = s.landing, loc = (p) => [dot([p[0] - s.base[0], p[1] - s.base[1]], s.tt), dot([p[0] - s.base[0], p[1] - s.base[1]], s.nn) - L.v0];
    return { s, L, loc, X: L.width / 2, D: L.depth };
  });
}
test('final 2: picture-framed landings overhang their rim faces by 1.5 in. (open sides and far edge; none where the upper flight arrives); unframed landings are flush', () => {
  let n = 0;
  for (const [name, d] of LANDINGS) {
    const m = make(W, d), bc = m.intent.borderCount, ov = bc ? OVER : 0;
    for (const R of landingRects(m)) {
      const mine = (p) => p.footprint && p.footprint.every(v => { const [x, y] = R.loc(v); return Math.abs(x) < R.X + .5 && y > -.5 && y < R.D + .5; });
      const finish = m.parts.filter(p => /^landing-(board|frame)$/.test(p.kind) && mine(p)).flatMap(p => p.footprint.map(R.loc));
      assert.ok(finish.length, name);
      const xs = finish.map(p => p[0]), ys = finish.map(p => p[1]);
      assert.ok(Math.abs(Math.max(...xs) - (R.X + ov)) < 1e-6 && Math.abs(Math.min(...xs) + (R.X + ov)) < 1e-6, `${name}: sides ${ov ? '1.5 in. past' : 'flush with'} the rim faces`);
      assert.ok(Math.abs(Math.max(...ys) - (R.D + ov)) < 1e-6, `${name}: far edge ${ov ? '1.5 in. past' : 'flush with'} its header face`);
      assert.ok(Math.abs(Math.min(...ys)) < 1e-6, `${name}: no overhang where the upper flight arrives`);
      // fascia: back on the landing rim faces, under the decking, within the 2x8 framing, never past the finished edge
      const lf = m.parts.filter(p => p.kind === 'landing-fascia' && mine(p));
      assert.ok(lf.length >= 2, `${name}: landing fascia`);
      const E = R.L.elevation, jd = 7.25 / 12;
      for (const f of lf) {
        const pts = f.footprint.map(R.loc), top = f.y + f.h / 2, bot = f.y - f.h / 2;
        const outward = pts.map(([x, y]) => Math.max(Math.abs(x) - R.X, y - R.D));
        assert.ok(Math.abs(Math.min(...outward)) < 1e-6 && Math.abs(Math.max(...outward) - T0) < 1e-6, `${name}: on the rim face, 3/4 in. thick`);
        if (bc) assert.ok(T0 < ov, `${name}: fascia behind the finished landing edge`);
        assert.ok(top <= E - FT && top > E - FT - .01, `${name}: directly beneath the landing decking`);
        assert.ok(bot >= E - FT - jd - 1e-6, `${name}: nothing below the landing framing`);
      }
      // no fascia across the face the lower flight leaves from
      const turn = R.s.turnSign || 0, W2 = R.s.width / 2;
      for (const f of lf) for (const [x, y] of f.footprint.map(R.loc)) {
        if (!turn && y > R.D - 1e-6) assert.ok(Math.abs(x) >= W2 - 1e-6, `${name}: fascia stops at the lower flight`);
      }
      n++;
    }
    // structure unchanged: landing size, landing framing, posts, footings, stairs, railings
    assert.deepEqual(struct(m), struct(make(PREV, d)), `${name}: everything but the decking surface identical to 648bbb8`);
    assert.deepEqual(m.alerts, make(PREV, d).alerts, `${name}: alerts`);
  }
  assert.ok(n >= 18, `${n} landings`);
});

test('final 2: landing picture-frame corners are mitered and the far fascia corners meet; landing railing posts still stand on the landing surface', () => {
  for (const [name, d] of LANDINGS.filter(([, x]) => x.borderCount)) {
    const m = make(W, d);
    for (const R of landingRects(m)) {
      const mine = (p) => p.footprint && p.footprint.every(v => { const [x, y] = R.loc(v); return Math.abs(x) < R.X + .5 && y > -.5 && y < R.D + .5; });
      const frames = m.parts.filter(p => p.kind === 'landing-frame' && mine(p));
      const corner = [R.X + OVER, R.D + OVER];
      assert.ok(frames.filter(f => f.footprint.map(R.loc).some(([x, y]) => Math.hypot(Math.abs(x) - corner[0], y - corner[1]) < 1e-6)).length >= 3, `${name}: both far corners mitered (side, far and side boards meet there)`);
      const lf = m.parts.filter(p => p.kind === 'landing-fascia' && mine(p)).map(f => f.footprint.map(R.loc));
      const T = R.X + T0, Dz = R.D + T0;
      const at = (pt) => lf.filter(fp => fp.some(([x, y]) => Math.hypot(x - pt[0], y - pt[1]) < 1e-6)).length;
      assert.ok(at([T, Dz]) + at([-T, Dz]) >= 2, `${name}: far fascia corners mitered`);
      const posts = m.parts.filter(p => /landing.*post|railing-post/.test(p.kind)).map(p => R.loc([p.x, p.z])).filter(([x, y]) => Math.abs(x) < R.X + .3 && y > -.1 && y < R.D + .3);
      for (const [x, y] of posts) assert.ok(Math.abs(x) <= R.X + OVER && y <= R.D + OVER, `${name}: railing post on the landing`);
    }
  }
});

test('final: quantity summary (reported in the delivery)', () => {
  const rows = [];
  for (const [name, d] of SHAPES.concat(LANDINGS.slice(0, 3))) {
    const a = make(PREV, d), b = make(W, d);
    rows.push([name, b.intent.borderCount, a.materials.decking.field.lf, b.materials.decking.field.lf, a.counts.landingFieldLF ?? '', b.counts.landingFieldLF ?? '', b.materials.fascia.lf, b.materials.fascia.boards12ft]);
  }
  assert.ok(rows.length > 30);
  console.log('# ' + JSON.stringify(rows.slice(0, 3)));
});
