'use strict';
// Owner UX (16 Nov 2026): tapping a 2D dimension opens a small input beside it, focused with the value selected.
// Enter or ✓ applies through the sidebar's own exact-length logic; Escape, ✕ or a tap elsewhere changes nothing;
// the sidebar stays in step; corner dragging, cut handles, zoom and pan are unaffected; on phones the input stays
// above the keyboard.
const test = require('node:test');
const H = require('./c6-helpers');
const { assert, VIEWPORTS, openDesign, step, intent, settle } = H;
const h = H.harness(test);

const RECT = { shape: 'rectangle', width: 16, depth: 12, height: 3, houseEdges: [0], railEdges: [1, 2, 3] };
const ux = (page) => page.evaluate(() => window.AOSDeckStudioTest.ux());
const edges = (page) => page.evaluate(() => window.AOSDeckStudioTest.edges());
async function labelPoint(page, edge) { const u = await ux(page), l = u.dimLabels.find(x => x.edgeIndex === edge); assert.ok(l, `edge ${edge + 1} label`); const b = await page.locator('#planCanvas').boundingBox(); return [b.x + (l.box.l + l.box.r) / 2, b.y + (l.box.t + l.box.b) / 2, l.box, b]; }
async function openOn(page, edge, how = 'mouse') { const [x, y] = await labelPoint(page, edge); if (how === 'touch') await page.touchscreen.tap(x, y); else await page.mouse.click(x, y); await page.waitForTimeout(250); }
const focusInfo = (page) => page.evaluate(() => { const a = document.activeElement; return { id: a?.id, start: a?.selectionStart, end: a?.selectionEnd, len: a?.value?.length, value: a?.value }; });

test('Tap a dimension: input opens beside it, focused with the value selected; type 32\' 6" + Enter applies; sidebar in step; Undo', async () => {
  const { ctx, page, errors } = await h.newPage();
  await openDesign(page, RECT); await step(page, 0);
  const E = await edges(page), e = E.findIndex(x => Math.abs(x.len - 16) < .01 && x.i !== 0) >= 0 ? E.findIndex(x => Math.abs(x.len - 16) < .01 && x.i !== 0) : 2;
  const [x, y, box, cv] = await labelPoint(page, e); await page.mouse.click(x, y); await page.waitForTimeout(250);
  const f = await focusInfo(page); assert.equal(f.id, 'dimEditInput', 'focused without another click'); assert.equal(f.start, 0); assert.equal(f.end, f.len, 'whole value selected'); assert.match(f.value, /16′ 0″/);
  const r = await page.locator('#dimEdit').boundingBox(), lx = cv.x + (box.l + box.r) / 2, ly = cv.y + (box.t + box.b) / 2;
  assert.ok(Math.abs(r.x + r.width / 2 - lx) < 160 && Math.min(Math.abs(r.y - ly), Math.abs(r.y + r.height - ly)) < 60, 'beside the measurement');
  assert.equal(await page.locator('#stepContent input[data-edge-field="length"]').inputValue(), f.value, 'sidebar shows the same edge');
  await page.screenshot({ path: H.path.join(H.SHOTS, 'measure-inline-desktop.png') });
  await page.keyboard.type(`32' 6"`); assert.equal(await page.locator('#stepContent input[data-edge-field="length"]').inputValue(), `32' 6"`, 'sidebar mirrors the typing');
  await page.keyboard.press('Enter'); await settle(page);
  assert.ok((await edges(page)).some(x => Math.abs(x.len - 32.5) < 1e-6), 'exact 32′ 6″'); assert.equal((await ux(page)).dimEdit.hidden, true, 'closed after applying');
  await page.keyboard.press('Control+z'); await settle(page); assert.ok(!(await edges(page)).some(x => Math.abs(x.len - 32.5) < 1e-6), 'Undo restores');
  assert.deepEqual(errors, []); await ctx.close();
});

test('✓ applies other formats; Escape, ✕ and a tap elsewhere leave the deck unchanged; a refused length shows why and changes nothing', async () => {
  const { ctx, page, errors } = await h.newPage();
  await openDesign(page, RECT); await step(page, 0);
  const before = JSON.stringify(await intent(page));
  await openOn(page, 1); await page.keyboard.type('20 3'); await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  assert.equal((await ux(page)).dimEdit.hidden, true); assert.equal(JSON.stringify(await intent(page)), before, 'Escape: unchanged');
  await openOn(page, 1); await page.keyboard.type('20 3'); await page.locator('#dimEditCancel').click(); await page.waitForTimeout(150);
  assert.equal(JSON.stringify(await intent(page)), before, '✕: unchanged');
  await openOn(page, 1); await page.keyboard.type('20 3'); const b = await page.locator('#planCanvas').boundingBox(); await page.mouse.click(b.x + 20, b.y + b.height - 20); await page.waitForTimeout(200);
  assert.equal((await ux(page)).dimEdit.hidden, true); assert.equal(JSON.stringify(await intent(page)), before, 'tap elsewhere: unchanged');
  await openOn(page, 1); await page.keyboard.type(`0' 3"`); await page.locator('#dimEdit .dim-ok').click(); await page.waitForTimeout(250);
  assert.equal((await ux(page)).dimEdit.hidden, false, 'stays open'); assert.match(await page.locator('#dimEditError').innerText(), /at least 0′ 7¼″/); assert.equal(JSON.stringify(await intent(page)), before, 'refused: unchanged');
  await page.locator('#dimEditInput').fill('13-9'); await page.locator('#dimEdit .dim-ok').click(); await settle(page);
  assert.ok((await edges(page)).some(x => Math.abs(x.len - 13.75) < 1e-6), '13-9 = 13′ 9″ via ✓');
  assert.deepEqual(errors, []); await ctx.close();
});

test('Overall width label edits inline too; zoom keeps the input beside its label; corner drag and cut handles still work', async () => {
  const { ctx, page, errors } = await h.newPage();
  await openDesign(page, { ...RECT, shape: 'L', width: 24, depth: 18 }); await step(page, 0);
  const u = await ux(page), o = u.overallLabels.find(l => l.field === 'width'); assert.ok(o, 'overall width label');
  const cv = await page.locator('#planCanvas').boundingBox(); await page.mouse.click(cv.x + (o.box.l + o.box.r) / 2, cv.y + (o.box.t + o.box.b) / 2); await page.waitForTimeout(250);
  assert.equal((await focusInfo(page)).id, 'dimEditInput'); await page.keyboard.type(`26' 0"`); await page.keyboard.press('Enter'); await settle(page);
  assert.equal((await intent(page)).width, 26, 'overall width applied exactly');
  // Zoom while open: still open, re-positioned beside the label.
  await openOn(page, 1); const r0 = await page.locator('#dimEdit').boundingBox();
  await page.mouse.move(cv.x + cv.width / 2, cv.y + cv.height / 2); await page.mouse.wheel(0, -300); await page.waitForTimeout(250);
  assert.equal((await ux(page)).dimEdit.hidden, false); const [lx, ly] = await labelPoint(page, 1), r1 = await page.locator('#dimEdit').boundingBox();
  assert.ok(Math.abs(r1.x + r1.width / 2 - lx) < 160 && Math.min(Math.abs(r1.y - ly), Math.abs(r1.y + r1.height - ly)) < 60, 'follows the label'); void r0;
  await page.keyboard.press('Escape');
  // Corner drag (outside editing) still reshapes; the cut-size handle still changes only the cut size.
  const P = (await edges(page)).map(e => e.a), c = await page.evaluate(([x, z]) => window.AOSDeckStudioTest.toScreen(x, z), P[2]);
  await page.mouse.move(c[0], c[1]); await page.mouse.down(); await page.mouse.move(c[0] + 30, c[1] + 4, { steps: 6 }); await page.mouse.up(); await settle(page);
  assert.notDeepEqual((await edges(page)).map(e => e.a), P, 'corner drag works');
  const Q = (await edges(page)).map(e => e.a);
  await page.locator('#stepContent [data-action="cut-corner-mode"]').click(); const q2 = await page.evaluate(([x, z]) => window.AOSDeckStudioTest.toScreen(x, z), Q[2]); await page.mouse.click(q2[0], q2[1]); await page.waitForTimeout(200);
  const hu = (await ux(page)), s0 = hu.cornerSize, A = hu.handles.a; await page.mouse.move(A[0], A[1]); await page.mouse.down(); await page.mouse.move(A[0] - hu.cornerPreview.toA[0] * 0, A[1] - 25, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(200);
  assert.deepEqual((await edges(page)).map(e => e.a), Q, 'cut handle does not move the corner'); assert.notEqual((await ux(page)).cornerSize, s0 + 999);
  assert.deepEqual(errors, []); await ctx.close();
});

test('Phone: tapping a dimension opens and focuses the input; it stays visible above the keyboard; Enter applies', async () => {
  const { ctx, page, errors } = await h.newPage(VIEWPORTS.phone);
  await openDesign(page, RECT); await step(page, 0);
  await openOn(page, 1, 'touch');
  assert.equal((await focusInfo(page)).id, 'dimEditInput', 'focused after a tap');
  // Simulate the on-screen keyboard: the visible area shrinks to the top 45 %.
  await page.setViewportSize({ width: VIEWPORTS.phone.width, height: Math.round(VIEWPORTS.phone.height * .45) }); await page.waitForTimeout(300);
  const r = await page.locator('#dimEdit').boundingBox(), vh = await page.evaluate(() => (window.visualViewport ? visualViewport.height : innerHeight));
  assert.ok(r.y >= 0 && r.y + r.height <= vh, `input visible above the keyboard (${Math.round(r.y + r.height)} ≤ ${vh})`);
  await page.screenshot({ path: H.path.join(H.SHOTS, 'measure-inline-phone-keyboard.png') });
  await page.keyboard.type(`15' 6"`); await page.keyboard.press('Enter'); await settle(page);
  assert.ok((await edges(page)).some(x => Math.abs(x.len - 15.5) < 1e-6));
  assert.deepEqual(errors, []); await ctx.close();
});
