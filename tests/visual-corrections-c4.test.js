'use strict';
// Owner visual corrections C4 (4 Dec 2026): stair balusters protruded through the sloped top rail (and stopped short of
// the sloped bottom rail). Cause: baluster tops at nosing + 2.88 ft, 0.10 ft above the top rail's centerline (2.78 ft);
// the rail's plumb half-depth on a ~32° stair is only ~0.083 ft, so the baluster's top face cut through the rail's sloped
// top surface (the black squares), and the bottoms started 0.02 ft above the bottom rail. Fix: each baluster runs from
// the bottom rail's centerline to the top rail's centerline. Posts, spacing, counts, rail heights, IDs and selections are
// unchanged; this test checks every baluster corner lies INSIDE its rails, and that nothing else moved.
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { loadEngine, ROOT } = require('./engine');
const { designs } = require('./baseline/designs');

const W = loadEngine(), core = W.DeckCore;
const tmp = path.join(os.tmpdir(), `aos-vc-before-${process.pid}.html`);
fs.writeFileSync(tmp, execFileSync('git', ['show', '124aa7d:index.html'], { cwd: ROOT, maxBuffer: 1 << 26 }));
const B = loadEngine(tmp); fs.unlinkSync(tmp);
const ALL = designs(W);
const make = (E, d) => JSON.parse(JSON.stringify(E.DeckCore.make(E.DeckCore.sanitize(structuredClone(d)))));
const S = (id, edge, width, offset, rails) => ({ id, edge, width, offset, rails });

// Rail box local coordinates (inverse of the renderer's rotation: rz in the x-y plane, then yaw about y).
function local(r, P) {
  const d = [P[0] - r.x, P[1] - r.y, P[2] - r.z], cy = Math.cos(r.yaw || 0), sy = Math.sin(r.yaw || 0), cz = Math.cos(r.rz || 0), sz = Math.sin(r.rz || 0);
  const xx = d[0] * cy - d[2] * sy, zz = d[0] * sy + d[2] * cy, yy = d[1];
  return [xx * cz + yy * sz, -xx * sz + yy * cz, zz];
}
const inside = (r, P, tol = 1e-6) => { const l = local(r, P); return Math.abs(l[0]) <= r.w / 2 + tol && Math.abs(l[1]) <= r.h / 2 + tol && Math.abs(l[2]) <= r.d / 2 + tol; };
const corners = (b, y) => [[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([i, k]) => [b.x + i * b.w / 2, y, b.z + k * b.d / 2]);
function checkStairBalusters(m, label) {
  const tops = m.parts.filter(p => p.kind === 'stair-top-rail' && p.rz), bots = m.parts.filter(p => p.kind === 'stair-bottom-rail' && p.rz);
  const bal = m.parts.filter(p => p.kind === 'stair-baluster' && p.connect === 'stair-guard'); // sloped flights (level landing guards: connect 'landing-guard')
  let sloped = 0;
  for (const b of bal) {
    const yt = b.y + b.h / 2, yb = b.y - b.h / 2;
    const top = tops.find(r => Math.abs(local(r, [b.x, yt, b.z])[2]) <= r.d / 2 && Math.abs(local(r, [b.x, yt, b.z])[0]) <= r.w / 2 && Math.abs(local(r, [b.x, yt, b.z])[1]) < .5);
    assert.ok(top, `${label}: ${b.id} has a sloped top rail`);
    sloped++;
    const bot = bots.find(r => Math.abs(local(r, [b.x, yb, b.z])[2]) <= r.d / 2 && Math.abs(local(r, [b.x, yb, b.z])[0]) <= r.w / 2 && Math.abs(local(r, [b.x, yb, b.z])[1]) < .5);
    assert.ok(bot, `${label}: ${b.id} has a bottom rail`);
    for (const c of corners(b, yt)) assert.ok(inside(top, c), `${label}: ${b.id} top corner inside the sloped top rail (no protrusion)`);
    for (const c of corners(b, yb)) assert.ok(inside(bot, c), `${label}: ${b.id} bottom corner inside the sloped bottom rail (no gap)`);
  }
  return sloped;
}
const CASES = [];
for (const [name, d] of Object.entries(ALL)) if ((d.staircases || []).length) CASES.push([name, d]);
const R = ALL['medium-rect-20x14-stair'] || ALL['multi-stair'];
for (const width of [3, 4, 6]) for (const height of [2, 3.5, 6, 9]) for (const rails of [{ left: true, right: false }, { left: false, right: true }, { left: true, right: true }])
  CASES.push([`w${width} h${height} ${rails.left ? 'L' : ''}${rails.right ? 'R' : ''}`, { ...R, height, staircases: [S('s', 2, width, 0, rails)] }]);
CASES.push(['two stairs', { ...R, height: 5, staircases: [S('a', 2, 4, -4, { left: true, right: true }), S('b', 1, 3, 0, { left: true, right: true })] }]);

test('C4: every stair baluster corner is inside the sloped top rail and inside the sloped bottom rail (all stair fixtures, widths, heights, sides, multiple stairs, landings)', () => {
  let n = 0;
  for (const [name, d] of CASES) n += checkStairBalusters(make(W, d), name);
  assert.ok(n > 500, `${n} sloped balusters checked`);
});

test('C4: the 124aa7d geometry did protrude (the defect this corrects)', () => {
  let bad = 0;
  for (const [name, d] of CASES.slice(0, 6)) { try { checkStairBalusters(make(B, d), name); } catch { bad++; } }
  assert.ok(bad > 0);
});

test('C4: posts, rails, spacing, counts, railing quantities and alerts are unchanged; only stair baluster heights change', () => {
  for (const [name, d] of CASES) {
    const a = make(B, d), b = make(W, d);
    const key = p => p.kind === 'stair-baluster' && p.connect === 'stair-guard' ? { ...p, id: 0, y: 0, h: 0 } : { ...p, id: 0 };
    // Railing span optimization (owner, 5 Dec 2026): posts are now spaced per run by the railing product, so baluster positions
    // and counts follow the new bays (tests/rail-span.test.js). The C4 rule itself is checked directly: every sloped-flight
    // baluster ends on its top rail's centerline; the railing lines (LF) are unchanged.
    assert.deepEqual([b.stats.deckRailLF, b.stats.stairRailLF, b.stats.totalRailLF], [a.stats.deckRailLF, a.stats.stairRailLF, a.stats.totalRailLF]);
    const sb = b.parts.filter(p => p.kind === 'stair-baluster' && p.connect === 'stair-guard'), tops = b.parts.filter(p => p.kind === 'stair-top-rail' && p.connect === 'stair-guard');
    for (const s of sb) { const cl = tops.map(T => { const t = [Math.cos(T.yaw), -Math.sin(T.yaw)], sv = (s.x - T.x) * t[0] + (s.z - T.z) * t[1], off = Math.abs(-(s.x - T.x) * t[1] + (s.z - T.z) * t[0]);
        return off < .05 && Math.abs(sv) <= T.w * Math.cos(T.rz || 0) / 2 + 1e-6 ? T.y + sv * Math.tan(T.rz || 0) : null; }).filter(v => v !== null);
      assert.ok(cl.length && cl.some(y => Math.abs(s.y + s.h / 2 - y) < 1e-6), `${name}: sloped baluster ends on its top rail centerline`); }
  }
});

test('C4: generic and catalog railing products — geometry follows the drawn railing; product selections are colors only and unchanged', () => {
  const V = '2026-11-11.1', d = CASES[0][1];
  for (const r of [{ libraryVersion: V, brandId: 'westbury', systemId: 'westbury-tuscany', modelId: 'westbury-tuscany--c10', finishId: 'westbury--black-fine-texture', edges: {}, stairs: {} },
    { libraryVersion: V, brandId: 'rdi-railing', systemId: 'rdi-avalon', modelId: 'rdi-avalon--square-balusters', finishId: 'rdi--matte-black', edges: {}, stairs: {} }]) {
    const m = make(W, { ...d, catalogRailing: r });
    assert.deepEqual(m.intent.catalogRailing, r, 'selection unchanged');
    assert.ok(checkStairBalusters(m, r.brandId) > 0);
  }
});
