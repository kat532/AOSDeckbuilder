'use strict';
// V5.3 C7 release-candidate corrections (owner, 13 Nov 2026), in the app:
//   1. Switching a ≈100 sq ft cut-corner deck between Dropped and Flush beams no longer multiplies beams and posts:
//      Flush gets one angled flush header along the cut; the Framing step, 2D and 3D show the same members.
//   2. New staircases default to 4′0″ with both railings on; a stair never shrinks silently to fit an edge;
//      saved stairs keep their widths.
const test = require('node:test');
const H = require('./c6-helpers');
const { assert, fs, os, path, openDesign, step, intent, settle, saveFile, model } = H;
const h = H.harness(test);

const N = (w, d, pts) => pts.map(([x, z]) => [x / w, z / d]);
const CUT = { shape: 'free', width: 12, depth: 9, height: 3, houseEdges: [0], railEdges: [1, 2, 3, 4], points: N(12, 9, [[0, 0], [12, 0], [12, 6], [9, 9], [0, 9]]) };
const members = (m) => ({ beams: m.parts.filter(p => p.kind === 'dropped-beam').length, posts: m.parts.filter(p => p.kind === 'post-6x6').length, footings: m.parts.filter(p => p.kind === 'footing-concept').length });

test('Dropped ↔ Flush on a ≈100 sq ft cut-corner deck: same lean support, counts = members drawn in 2D and 3D, no red members', async () => {
  const { ctx, page, errors } = await h.newPage();
  await openDesign(page, CUT); await step(page, 6);
  const seen = {};
  for (const style of ['dropped', 'flush', 'dropped', 'flush']) {
    await page.locator(`#stepContent [data-path="beamStyle"][data-value="${style}"]`).click(); await settle(page);
    const q = await intent(page), m = model(q); assert.equal(q.beamStyle, style);
    const mem = members(m); assert.deepEqual({ beams: m.counts.beams, posts: m.counts.posts, footings: m.counts.footings }, mem, `${style}: displayed quantities = members`);
    assert.equal(m.parts.filter(p => p.structuralFault).length, 0, `${style}: nothing marked NOT BUILDABLE`); assert.equal(m.stats.unresolvedJoistRuns, 0);
    const v = await page.evaluate(() => window.AOSDeckStudioTest.framingView());
    assert.equal(v.plan['dropped-beam'], mem.beams, `${style}: 2D beams`); assert.equal(v.plan['post-6x6'], mem.posts, `${style}: 2D posts`);
    await page.locator('#mode3d').click(); await page.waitForTimeout(300); await page.locator('#structureToggle').click(); await page.waitForTimeout(400);
    const v3 = await page.evaluate(() => window.AOSDeckStudioTest.framingView());
    assert.equal(v3.view3d['dropped-beam'], mem.beams, `${style}: 3D beams`); assert.equal(v3.view3d['post-6x6'], mem.posts, `${style}: 3D posts`);
    await page.locator('#structureToggle').click(); await page.waitForTimeout(200); await page.locator('#mode2d').click(); await page.waitForTimeout(200); await step(page, 6);
    if (seen[style]) assert.deepEqual(mem, seen[style], `${style}: switching back gives the same members (no accumulation)`); seen[style] = mem;
  }
  assert.deepEqual(seen.flush, { beams: 2, posts: 3, footings: 3 }, 'flush: perimeter header + one angled header on 3 posts');
  assert.deepEqual(seen.dropped, { beams: 2, posts: 3, footings: 3 });
  await page.screenshot({ path: path.join(H.SHOTS, 'rc-flush-cut-corner.png') });
  assert.deepEqual(errors, []); await ctx.close();
});

test('New stairs: Add staircase and tapping an edge both make 4′0″ stairs with both railings; saved stairs keep their width', async () => {
  const { ctx, page, errors } = await h.newPage();
  await openDesign(page, { shape: 'rectangle', width: 16, depth: 12, height: 4, houseEdges: [0], railEdges: [1, 2, 3], staircases: [{ id: 'old', edge: 1, width: 3, offset: 0, rails: { left: true, right: false } }] });
  await step(page, 2);
  await page.locator('#stepContent [data-action="stair-add"]').click(); await settle(page);
  let I = await intent(page); assert.equal(I.staircases.length, 2); const n = I.staircases[1];
  assert.equal(n.width, 4); assert.deepEqual(n.rails, { left: true, right: true });
  assert.deepEqual(I.staircases[0], { ...I.staircases[0], width: 3, rails: { left: true, right: false } }, 'the saved 3′ stair is untouched');
  const { file } = await saveFile(page); const r = await H.reopen(h, file);
  assert.deepEqual((await intent(r.page)).staircases.map(s => s.width), [3, 4], 'widths survive save/reopen'); await r.ctx.close();
  assert.deepEqual(errors, []); await ctx.close();
});

test('A 4′ stair never shrinks to fit: short edges are refused with a message; a 4′ edge takes it flush', async () => {
  const { ctx, page, errors } = await h.newPage();
  // Every non-house edge is 3′6″ except one 4′ edge (a narrow 3.5 × 3.5 bump with a 4 ft side).
  const pts = [[0, 0], [12, 0], [12, 3.5], [8.5, 3.5], [8.5, 7.5], [5, 7.5], [5, 3.5], [0, 3.5]];
  await openDesign(page, { shape: 'free', width: 12, depth: 7.5, height: 3, houseEdges: [0], railEdges: [], points: N(12, 7.5, pts) }); await step(page, 2);
  const es = await page.evaluate(() => window.AOSDeckStudioTest.edges());
  const short = es.find(e => Math.abs(e.len - 3.5) < .01 && e.i !== 0);
  const tap = async (e) => { const p = await page.evaluate(([x, z]) => window.AOSDeckStudioTest.toScreen(x, z), e.mid); await page.mouse.click(p[0], p[1]); await settle(page); };
  await tap(short);
  assert.equal((await intent(page)).staircases.length, 0, 'no stair on a 3′6″ edge'); assert.match(await page.locator('#toast').innerText(), /too short/);
  const four = es.find(e => Math.abs(e.len - 4) < .01);
  await tap(four); const I = await intent(page);
  assert.equal(I.staircases.length, 1); assert.equal(I.staircases[0].width, 4, 'not resized'); assert.equal(I.staircases[0].offset, 0, 'flush on the 4′ edge');
  assert.deepEqual(errors, []); await ctx.close();
});
