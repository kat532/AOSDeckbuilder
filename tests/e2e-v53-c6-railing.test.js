'use strict';
// V5.3 C6 Step 7 — Railing appearance and finish selection (WIP1 removal confirmation is in e2e-v53-c6.test.js).
const test = require('node:test');
const H = require('./c6-helpers');
const { assert, CORE, ALL, VIEWPORTS, openDesign, step, intent, colors, click, saveFile, reopen, undo, redo, model, canon, without } = H;
const h = H.harness(test);
// V5.3 C7 release fixes B2 (owner, 12 Nov 2026): Westbury display names Tuscany C10 and Black/Bronze/White Fine
// Texture; the stored railStyle/railColor values are unchanged (asserted below through the intent and saved file).

const STYLES = ['Westbury Tuscany', 'No rail product selected'];
const RAIL_NAMES = [...Object.keys(CORE.RAILS), ...STYLES];
const RAIL_KINDS = ['railing-post', 'post-cap', 'top-rail', 'bottom-rail', 'baluster', 'stair-rail-post', 'stair-top-rail', 'stair-bottom-rail', 'stair-baluster'];
const STAIR = (id, edge, offset, rails) => ({ id, edge, width: 4, offset, rails });
// Railed edges 1,2,3; two stairs on edge 2 with different stair-rail sides; Edge 3 (index 2) has a custom color.
const DESIGN = { shape: 'rectangle', width: 20, depth: 14, height: 5, houseEdges: [0], railEdges: [1, 2, 3], railStyle: 'Westbury Tuscany', railColor: 'Bronze',
  railOverrides: { 2: { railColor: 'White' } }, staircases: [STAIR('a', 2, -5, { left: true, right: true }), STAIR('b', 2, 5, { left: false, right: true })] };
const sanitize = (d) => JSON.parse(JSON.stringify(CORE.sanitize(structuredClone(d))));
const hexes = (...names) => [...new Set(names.map(n => CORE.RAILS[n]))].sort();

// Railing system improvements (owner, 5 Dec 2026): the Railing style panel saves catalog railing products (catalogRailing:
// deck-wide product, per-edge and per-stair customizations); the earlier concept product/color controls are removed. These
// tests keep the C6 guarantees for that flow: only the railing selection changes, per-edge choices stay per edge, repeated
// switching, undo/redo, 2D = 3D, save/reopen, readable finish card and touch targets.
const W = { b: 'westbury--black-fine-texture', z: 'westbury--bronze-fine-texture', w: 'westbury--white-fine-texture' };
const fin = (I, k) => (k === 'all' ? I.catalogRailing.finishId : (I.catalogRailing.edges[k] || I.catalogRailing).finishId);
function assertOnlyRailingChanged(before, after, msg) {
  const keys = ['railStyle', 'railColor', 'railOverrides', 'perimeter', 'catalogRailing'];
  assert.deepEqual(without(after, keys), without(before, keys), `${msg}: railing edges, stairs (incl. stair rails), shape and decking unchanged`);
  const mb = model(before), ma = model(after);
  assert.deepEqual(ma.parts.filter(p => p.group !== 'rail').map(p => without(p, ['id'])), mb.parts.filter(p => p.group !== 'rail').map(p => without(p, ['id'])), `${msg}: everything but the railing unchanged`);
}
async function toFinish(page) { await step(page, 5); await click(page, '#stepContent [data-path="railTab"][data-value="finish"]'); }
const target = async (page, v) => { if (!(await page.locator(`#stepContent [data-action="rail-target"][data-edge="${v}"]`).count())) await click(page, '#stepContent [data-action="rail-target-menu"]'); return click(page, `#stepContent [data-action="rail-target"][data-edge="${v}"]`); };
const card = (page) => page.locator('#stepContent .rail-current').textContent();
const finish = (page, id) => click(page, `#stepContent [data-rail-finish="${id}"]`);

test('C6 railing: global product and color changes; per-edge custom finish; repeated switching; Undo/Redo', async () => {
  const { ctx, page, errors } = await h.newPage();
  await openDesign(page, DESIGN); await toFinish(page);
  const I0 = await intent(page); assert.deepEqual(I0, sanitize(DESIGN));
  assert.match(await card(page), /All railings/); assert.match(await card(page), /Westbury Tuscany C10 · Bronze Fine Texture/);
  // Per-edge: give Edge 2 (index 1) its own color; Edge 3's saved custom White is carried into the catalog selection.
  await target(page, 1);
  assert.match(await card(page), /Edge 2 only/);
  await finish(page, W.b);
  let I = await intent(page);
  assert.equal(fin(I, 1), W.b); assert.equal(fin(I, 2), W.w, 'saved custom White kept'); assert.equal(fin(I, 'all'), W.z, 'deck-wide color unchanged by an edge choice');
  assert.match(await card(page), /Edge 2 only · custom/); assert.match(await card(page), /Black Fine Texture/);
  assertOnlyRailingChanged(I0, I, 'per-edge color');
  const Iedge = I;
  for (const c of [W.w, W.z, W.b, W.w, W.b]) { await finish(page, c); I = await intent(page); assert.equal(fin(I, 1), c); assert.equal(fin(I, 2), W.w); assert.equal(fin(I, 3), W.z); }
  assert.deepEqual(I, Iedge);
  // Per-edge product change (round balusters) on Edge 2 only.
  await click(page, '#stepContent [data-rail-model="westbury-tuscany--c101"]');
  I = await intent(page); assert.equal(I.catalogRailing.edges[1].modelId, 'westbury-tuscany--c101'); assert.equal(I.catalogRailing.modelId, 'westbury-tuscany--c10');
  // Deck-wide color with custom edges: Westbury asks (owner W14); Apply to All replaces them.
  await target(page, 'all'); await finish(page, W.w);
  assert.match(await page.locator('#dividerConfirmMessage').innerText(), /2 edges or stairs have its own railing/);
  await page.locator('#dividerConfirmAccept').click(); await H.settle(page);
  I = await intent(page); assert.equal(fin(I, 'all'), W.w); assert.deepEqual(I.catalogRailing.edges, {});
  assertOnlyRailingChanged(I0, I, 'global color');
  await undo(page); assert.equal((await intent(page)).catalogRailing.edges[1].modelId, 'westbury-tuscany--c101', 'undo restores per-edge customizations');
  await redo(page); assert.deepEqual((await intent(page)).catalogRailing.edges, {});
  while (!(await page.locator('#undoBtn').isDisabled())) await undo(page);
  assert.deepEqual(await intent(page), I0, 'undo all the way returns to the opened design');
  assert.deepEqual(errors, []); await ctx.close();
});

test('C6 railing: custom edges survive a deck-wide change when James keeps them; the other system changes only the chosen section', async () => {
  const { ctx, page, errors } = await h.newPage();
  await openDesign(page, DESIGN); await toFinish(page);
  await target(page, 1); await click(page, '#stepContent [data-rail-brand="rdi-railing"]');
  let I = await intent(page); assert.equal(I.catalogRailing.edges[1].systemId, 'rdi-avalon'); assert.equal(I.catalogRailing.systemId, 'westbury-tuscany', 'only Edge 2 changed system');
  await target(page, 'all'); await finish(page, W.b);
  await page.locator('#dividerConfirmCancel').click(); await H.settle(page); // Keep Custom
  I = await intent(page);
  assert.equal(fin(I, 'all'), W.b); assert.equal(I.catalogRailing.edges[1].systemId, 'rdi-avalon', 'RDI edge kept'); assert.equal(fin(I, 2), W.w, 'White edge kept');
  // A staircase can be customized on its own.
  await target(page, 'stair:b'); await click(page, '#stepContent [data-rail-brand="aos-wood-railing"]');
  I = await intent(page); assert.equal(I.catalogRailing.stairs.b.systemId, 'aos-wood-railing'); assert.equal(I.catalogRailing.stairs.a, undefined, 'the other stair is untouched');
  assert.deepEqual(errors, []); await ctx.close();
});

test('C6 railing: 3D draws each edge and stair railing in its finish; 2D and 3D agree; save and reopen keep everything', async () => {
  const { ctx, page, errors } = await h.newPage();
  await openDesign(page, DESIGN); await toFinish(page);
  await target(page, 1); await finish(page, W.b);
  const I1 = await intent(page);
  await page.locator('#mode3d').click(); await page.waitForTimeout(500);
  const c = await colors(page);
  assert.deepEqual(c.view3d, c.plan, '3D receives the same railing parts and colors as the plan model');
  const hx = (id) => H.CATALOG_RAIL_HEX(id);
  assert.deepEqual(c.view3d['top-rail'].colors, [hx(W.z), hx(W.b), hx(W.w)].sort(), 'three deck-edge finishes drawn');
  for (const k of ['stair-top-rail', 'stair-baluster', 'stair-rail-post']) assert.deepEqual(c.view3d[k].colors, [hx(W.w)], `${k} follows Edge 3`);
  await page.screenshot({ path: H.path.join(H.SHOTS, 'c6-step7-rail-3d.png') });
  const { file, data } = await saveFile(page);
  assert.equal(data.design.catalogRailing.edges[1].finishId, W.b); assert.equal(data.design.catalogRailing.edges[2].finishId, W.w);
  const r = await reopen(h, file);
  assert.deepEqual(await r.page.evaluate(() => window.AOSDeckStudioTest.intent()), I1);
  assert.deepEqual([...errors, ...r.errors], []); await ctx.close(); await r.ctx.close();
});

test('C6 railing: Remove deck rails (WIP1) still confirms, mentions custom finishes, and keeps stair railings', async () => {
  const { ctx, page, errors } = await h.newPage();
  await openDesign(page, DESIGN); await step(page, 5);
  const I0 = await intent(page);
  await click(page, '#stepContent [data-action="rails-none"]');
  assert.match(await page.locator('#dividerConfirmMessage').innerText(), /all 3 deck edges\. Custom finishes on 1 edge are cleared too\. Stair railings/);
  await page.locator('#dividerConfirmCancel').click(); assert.deepEqual(await intent(page), I0);
  await click(page, '#stepContent [data-action="rails-none"]'); await page.locator('#dividerConfirmAccept').click(); await H.settle(page);
  const I = await intent(page);
  assert.deepEqual(I.railEdges, []); assert.deepEqual(I.staircases, I0.staircases, 'stair railings unchanged');
  assert.equal(I.railStyle, I0.railStyle); assert.equal(I.railColor, I0.railColor);
  assert.deepEqual(errors, []); await ctx.close();
});

for (const vp of ['desktop', 'tablet', 'phone']) {
  test(`C6 railing: ${vp} — finish card, approximate preview label, tappable swatches, no sideways scroll`, async () => {
    const { ctx, page, errors, press } = await h.newPage(VIEWPORTS[vp]);
    await openDesign(page, DESIGN); await step(page, 5);
    await click(page, '#stepContent [data-path="railTab"][data-value="finish"]', press);
    await click(page, `#stepContent [data-rail-finish="${W.w}"]`, press);
    if (await page.locator('#dividerConfirm').isVisible()) { await page.locator('#dividerConfirmAccept').click(); await H.settle(page); }
    assert.equal(await page.locator('#stepContent .rail-current').isVisible(), true);
    assert.equal(await page.locator('#stepContent .rail-current svg.rail-preview').count(), 1);
    const fill = await page.locator('#stepContent .rail-current svg.rail-preview rect').first().getAttribute('fill');
    assert.equal(fill, H.CATALOG_RAIL_HEX(W.w), 'preview uses the catalog color');
    const sel = page.locator('#stepContent [data-rail-finish][aria-pressed="true"]');
    assert.equal(await sel.count(), 1); assert.equal(await sel.getAttribute('data-rail-finish'), W.w);
    for (const b of await page.locator('#stepContent [data-rail-finish], #stepContent [data-rail-brand], #stepContent [data-rail-model]').all()) { const box = await b.boundingBox(); assert.ok(box.height >= 44, 'touch target'); }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    await page.screenshot({ path: H.path.join(H.SHOTS, `c6-step7-railing-${vp}.png`) });
    assert.deepEqual(errors, []); await ctx.close();
  });
}
