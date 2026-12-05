'use strict';
// Owner visual corrections C3 (4 Dec 2026): picture-frame overhang over the fascia.
// Updated by the final overhang & fascia corrections (5 Dec 2026, owner construction standards): the 1.5 in. overhang
// applies ONLY where a picture frame is installed (unframed edges are flush with the rim face), and the fascia is a nominal
// 12 in. board (thickness from tests/visual-corrections-final.test.js). Landings: see that file.
//  - The finished decking edge (picture frame, or the field boards on an edge with no frame) is exactly 1.5 in. beyond the
//    OUTSIDE FACE OF THE STRUCTURAL FRAMING (rim) on every exposed edge. The rim face was already 0.035 ft (0.42 in.)
//    inside the drawn outline and the frame 0.008 ft inside it (0.32 in. existing overhang); that existing overhang is
//    accounted for, not added to: the finished edge moves out 1.08 in. past the drawn outline.
//  - The fascia's back is on the rim face, its top just under the decking: it is tucked under the overhang and never
//    projects past the finished edge. Corners are mitered; it stops at stair openings (the top riser is the face there).
//  - The footprint, rim, joists, beams, posts, stairs and railings do not move (compared with the 124aa7d engine).
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { loadEngine, ROOT } = require('./engine');
const { designs } = require('./baseline/designs');

const W = loadEngine(), core = W.DeckCore;
const tmp = path.join(os.tmpdir(), `aos-vc3-before-${process.pid}.html`);
fs.writeFileSync(tmp, execFileSync('git', ['show', '124aa7d:index.html'], { cwd: ROOT, maxBuffer: 1 << 26 }));
const B = loadEngine(tmp); fs.unlinkSync(tmp);
const ALL = designs(W);
const make = (E, d) => JSON.parse(JSON.stringify(E.DeckCore.make(E.DeckCore.sanitize(structuredClone(d)))));
const OVER = 1.5 / 12, FT = 1 / 12;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const out = (e, p) => dot([p[0] - e.a[0], p[1] - e.a[1]], e.n) + core.RIM_FACE_INSET; // outward distance from the rim face
const along = (e, p) => dot([p[0] - e.a[0], p[1] - e.a[1]], e.t);
const FINISH = /^(field-board|picture-frame|divider-board|fascia|landing-board|landing-frame|landing-fascia)$/;
// Extra cases: angled cut corner, inside corners (L, U, T), free shape, no frame, double frame, stairs on edges.
const CASES = Object.entries(ALL);

test('C3: the overhang is one constant (1.5 in.) measured from the rim face', () => {
  assert.equal(core.FRAME_OVERHANG_IN, 1.5); assert.equal(core.RIM_FACE_INSET, .035);
});

test('C3: every exposed edge — the finished edge (frame, or field boards with no frame) is exactly 1.5 in. past the rim face', () => {
  let edgesChecked = 0;
  for (const [name, d] of CASES) {
    const m = make(W, d), q = m.intent, es = m.geometry.edges;
    for (const e of es) {
      if (q.houseEdges.includes(e.i)) continue;
      const rim = m.parts.find(p => p.kind === 'rim-joist' && p.footprint && p.footprint.every(v => Math.abs(out(e, v) - (out(e, v) > -.06 ? 0 : out(e, v))) < 1e-6 || out(e, v) < 0) && p.footprint.some(v => Math.abs(out(e, v)) < 1e-6) && p.footprint.every(v => along(e, v) > -1 && along(e, v) < e.len + 1));
      assert.ok(rim, `${name} edge ${e.i}: rim on this edge`);
      assert.ok(Math.max(...rim.footprint.map(v => out(e, v))) < 1e-6, `${name} edge ${e.i}: rim outside face is the reference (0)`);
      const kind = q.borderCount ? 'picture-frame' : 'field-board';
      const pieces = m.parts.filter(p => p.kind === kind && (kind === 'field-board' || p.frameEdge === e.i) && p.footprint);
      const pts = pieces.flatMap(p => p.footprint).filter(v => along(e, v) > -.2 && along(e, v) < e.len + .2);
      assert.ok(pts.length, `${name} edge ${e.i}: finished boards on this edge`);
      const reach = Math.max(...pts.map(v => out(e, v)));
      const want = q.borderCount ? OVER : 0; // final corrections: no picture frame = no overhang
      if (!q.borderCount) continue; // unframed edges: tests/visual-corrections-final.test.js (sampled away from corners)
      assert.ok(Math.abs(reach - want) < 1e-6, `${name} edge ${e.i}: finished edge ${(reach * 12).toFixed(3)} in. past the rim face (want ${want * 12})`);
      edgesChecked++;
    }
  }
  assert.ok(edgesChecked > 80, `${edgesChecked} edges`);
});

test('C3: fascia is on the rim face, under the decking, never past the finished edge; mitered corners; stops at stair openings', () => {
  for (const [name, d] of CASES) {
    const m = make(W, d), q = m.intent, es = m.geometry.edges, H = q.height;
    const fas = m.parts.filter(p => p.kind === 'fascia');
    for (const e of es) {
      const own = fas.filter(p => p.connect === `fascia-${e.i}`);
      if (q.houseEdges.includes(e.i)) { assert.equal(own.length, 0, `${name}: no fascia on a house wall`); continue; }
      assert.ok(own.length >= 1, `${name} edge ${e.i}: fascia present`);
      for (const f of own) {
        const o = f.footprint.map(v => out(e, v));
        assert.ok(Math.abs(Math.min(...o)) < 1e-6, `${name} edge ${e.i}: fascia back on the rim face`);
        assert.ok(Math.abs(Math.max(...o) - core.FASCIA_DEFAULT.thicknessIn / 12) < 1e-6, `${name} edge ${e.i}: fascia thickness`);
        if (q.borderCount) { assert.ok(Math.max(...o) < OVER, `${name} edge ${e.i}: fascia face behind the finished edge`); assert.ok(f.y + f.h / 2 <= H - FT, `${name} edge ${e.i}: fascia top under the decking (tucked under the overhang)`); }
        else assert.ok(f.y + f.h / 2 <= H - FT, `${name} edge ${e.i}: unframed: fascia directly beneath the decking`);
        for (const st of q.staircases.filter(s => s.edge === e.i)) {
          const mid = e.len / 2 + st.offset, inStair = f.footprint.filter(v => Math.abs(out(e, v)) < 1e-6).map(v => along(e, v));
          assert.ok(Math.max(...inStair) <= mid - st.width / 2 + 1e-6 || Math.min(...inStair) >= mid + st.width / 2 - 1e-6, `${name} edge ${e.i}: fascia stops at the stair opening`);
        }
      }
    }
    // Mitered corners: at a corner between two exposed edges the two fascia boards share their outer and inner corner points.
    for (const e of es) {
      const n = es[(e.i + 1) % es.length];
      if (q.houseEdges.includes(e.i) || q.houseEdges.includes(n.i)) continue;
      const A = fas.filter(p => p.connect === `fascia-${e.i}`).flatMap(p => p.footprint), C = fas.filter(p => p.connect === `fascia-${n.i}`).flatMap(p => p.footprint);
      const shared = A.filter(a => C.some(c => Math.hypot(a[0] - c[0], a[1] - c[1]) < 1e-6));
      if (q.staircases.some(s => (s.edge === e.i && Math.abs(e.len / 2 + s.offset + s.width / 2 - e.len) < .01) || (s.edge === n.i && Math.abs(n.len / 2 + s.offset - s.width / 2) < .01))) continue;
      assert.ok(shared.length >= 2, `${name}: corner ${e.i}/${n.i} mitered (no gap, no overlap)`);
    }
  }
});

test('C3: footprint, framing, posts, footings, stairs and railings are unchanged; board width, gap, orientation and divider rows unchanged', () => {
  for (const [name, d] of CASES) {
    const a = make(B, d), b = make(W, d);
    const key = p => ({ ...p, id: 0, ...(p.kind === 'stair-baluster' && p.connect === 'stair-guard' ? { y: 0, h: 0 } : {}) }); // C4 changes stair baluster heights only
    // Railing span optimization (owner, 5 Dec 2026): railing parts follow the new per-run post spacing (tests/rail-span.test.js).
    const keep = m => m.parts.filter(p => !FINISH.test(p.kind) && p.group !== 'rail').map(key);
    assert.deepEqual(keep(b), keep(a), `${name}: every non-decking part identical (framing, posts, footings, stairs, railings, house, site)`);
    assert.deepEqual(b.geometry.poly, a.geometry.poly, `${name}: footprint`);
    assert.deepEqual(b.geometry.boardAxis, a.geometry.boardAxis, `${name}: board orientation`);
    assert.deepEqual(b.geometry.dividerRows, a.geometry.dividerRows, `${name}: divider positions`);
    assert.deepEqual(b.alerts, a.alerts, `${name}: alerts`);
    assert.deepEqual(b.intent, a.intent, `${name}: saved design unchanged`);
    assert.deepEqual(b.materials.framing ?? null, a.materials.framing ?? null, `${name}: framing materials`);
    const fw = b.parts.filter(p => p.kind === 'picture-frame').length;
    assert.ok(!a.intent.borderCount || fw > 0);
    // course widths: full boards stay 5.36 in.; pitch (board + 3/16 in. gap) unchanged
    const W0 = a.stats.boardCourseWidthsFt || [], W1 = b.stats.boardCourseWidthsFt || [];
    const full = w => Math.abs(w - 5.36 / 12) < 1e-9;
    assert.ok(W1.filter(full).length >= W0.filter(full).length, `${name}: full-width courses kept`);
  }
});

test('C3: quantity effect is limited to the decking surface that now reaches the overhang (reported, not hidden)', () => {
  const rows = [];
  for (const [name, d] of CASES) {
    const a = make(B, d), b = make(W, d);
    const fa = a.materials.decking?.field?.lf, fb = b.materials.decking?.field?.lf;
    if (fa && fb && b.intent.borderCount) { assert.ok(fb >= fa && fb <= fa * 1.08, `${name}: field LF ${fa} -> ${fb}`); rows.push(fb / fa - 1); }
    else if (fa && fb) assert.ok(fb < fa, `${name}: no picture frame, no overhang: field LF ${fa} -> ${fb}`);
    assert.ok(Math.abs(b.counts.fieldBoards - a.counts.fieldBoards) <= 2, `${name}: field boards ${a.counts.fieldBoards} -> ${b.counts.fieldBoards}`);
  }
  console.log(`# field LF change: max +${(Math.max(...rows) * 100).toFixed(1)}%`);
});
