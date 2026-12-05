'use strict';
// Owner visual corrections C5 (4 Dec 2026): concrete footings drawn as round piers (formed-tube look) instead of square
// pads; posts that bear on them get a small galvanized post base. Render-only: the engine's footing and post parts
// (count, size, depth, elevation, position, materials) are unchanged — checked against the 124aa7d engine.
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { loadEngine, ROOT } = require('./engine');
const { designs } = require('./baseline/designs');

const W = loadEngine(), core = W.DeckCore, R = W.Deck3D;
const tmp = path.join(os.tmpdir(), `aos-vc5-before-${process.pid}.html`);
fs.writeFileSync(tmp, execFileSync('git', ['show', '124aa7d:index.html'], { cwd: ROOT, maxBuffer: 1 << 26 }));
const B = loadEngine(tmp); fs.unlinkSync(tmp);
const ALL = designs(W);
const FOOT = /^(footing-concept|stair-support-footing|landing-footing)$/;
const make = (E, d) => JSON.parse(JSON.stringify(E.DeckCore.make(E.DeckCore.sanitize(structuredClone(d)))));
const STRIDE = 12;
const pts = (data) => { const o = []; for (let i = 0; i < data.length; i += STRIDE) o.push([data[i], data[i + 1], data[i + 2], data[i + 4]]); return o; };
const designsWithFootings = () => {
  const out = Object.entries(ALL).filter(([, d]) => make(W, d).parts.some(p => FOOT.test(p.kind)));
  // stair support footings (deck over 8 ft) and landing footings
  out.push(['tall stair supports', { ...ALL['multi-stair'], height: 9.5 }]);
  return out;
};

test('C5: every footing is drawn as a round pier of the footing\'s own size (diameter = its width) and its own top/bottom elevations', () => {
  let n = 0;
  for (const [name, d] of designsWithFootings()) {
    for (const f of make(W, d).parts.filter(p => FOOT.test(p.kind))) {
      const v = pts(R.buildGeometry([f])), r = f.w / 2;
      const side = v.filter(q => Math.abs(q[3]) < .5);
      assert.ok(side.length >= 24 * 6, `${name}: ${f.kind} is a many-sided round pier`);
      for (const q of side) assert.ok(Math.abs(Math.hypot(q[0] - f.x, q[2] - f.z) - r) < 1e-4, `${name}: side on the circle of diameter ${f.w}`);
      const ys = v.map(q => q[1]);
      assert.ok(Math.abs(Math.max(...ys) - (f.y + f.h / 2)) < 1e-4 && Math.abs(Math.min(...ys) - (f.y - f.h / 2)) < 1e-4, `${name}: top and bottom elevations unchanged`);
      assert.ok(f.y + f.h / 2 > 0, `${name}: a small section shows above grade`);
      n++;
    }
  }
  assert.ok(n > 20, `${n} footings`);
});

test('C5: posts on footings are centered on them and get a post base between pier top and post; footing and post parts, counts and materials unchanged', () => {
  for (const [name, d] of designsWithFootings()) {
    const a = make(B, d), b = make(W, d);
    const pick = m => m.parts.filter(p => FOOT.test(p.kind) || /^(post-6x6|landing-post|stair-support-post)$/.test(p.kind)).map(p => ({ ...p, id: 0 }));
    assert.deepEqual(pick(b), pick(a), `${name}: footings and posts identical to 124aa7d`);
    assert.deepEqual(b.materials.framing ?? null, a.materials.framing ?? null, `${name}: framing materials`);
    for (const k of Object.keys(a.counts).filter(k => /footing|post/i.test(k) && !/^rail/.test(k))) assert.deepEqual(b.counts[k], a.counts[k], `${name}: ${k}`);
    const feet = b.parts.filter(p => FOOT.test(p.kind));
    for (const post of b.parts.filter(p => /^(post-6x6|landing-post|stair-support-post)$/.test(p.kind))) {
      const f = feet.find(x => Math.hypot(x.x - post.x, x.z - post.z) < 1e-6);
      if (!f) continue;
      const base = R.postBaseParts(post);
      assert.equal(base.length, 3, `${name}: post base drawn (plate and two straps)`);
      const geo = pts(R.buildGeometry(base));
      assert.ok(Math.abs(Math.min(...geo.map(q => q[1])) - (f.y + f.h / 2)) < 1e-6, `${name}: post base sits on the pier top`);
      assert.ok(Math.max(...geo.map(q => Math.hypot(q[0] - post.x, q[2] - post.z))) < f.w / 2, `${name}: post base within the pier`);
      assert.equal(pts(R.buildGeometry([post])).length, 36, `${name}: the post member itself is unchanged`);
    }
  }
});
