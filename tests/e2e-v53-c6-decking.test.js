'use strict';
// V5.3 C6 Step 6 — Decking Selection: clear current choice, and switching collection or color
// never changes anything else in the design (proved by engine-model comparison).
const test = require('node:test');
const H = require('./c6-helpers');
const { assert, CORE, ALL, VIEWPORTS, openDesign, step, intent, colors, click, saveFile, reopen, undo, redo, model, canon, without } = H;
const h = H.harness(test);
// V5.3 C7 release fixes B1 (owner, 12 Nov 2026): decking is shown as concept materials and colors with no manufacturer
// name; the stored collection/color values are unchanged. Approved display names: tests/c7-release.js.
const L = require('./c7-release');

const COLLECTIONS = ['TimberTech Terrain', 'TimberTech Advanced PVC'];
const NAMES = Object.keys(CORE.PALETTES);
const FINISH_NAMES = [...NAMES, ...COLLECTIONS, 'Terrain', 'Advanced PVC'];

const STAIR = (id, edge, offset, rails = { left: true, right: true }) => ({ id, edge, width: 4, offset, rails });
const CASES = {
  // Rectangle with a turned landing, doors/windows and two concrete surfaces.
  rectangle: ALL['b3-showcase'],
  // L-shape, diagonal boards, double picture frame, double dividers, frame on house walls, landing.
  'L-shape': ALL['b2-diagonal-double-frame-dividers'],
  // Angled corner cut with two staircases and custom divider positions.
  angled: { ...ALL['cut-corner'], height: 5, borderCount: 1, dividerMode: 'single', dividerPositions: [0.4], staircases: [STAIR('a', 1, 0), STAIR('b', 2, 2, { left: true, right: false })] },
  // U-shape with two staircases and a custom railing finish on one edge.
  'U-shape': { ...ALL['b2-vertical-u'], railColor: 'Bronze', railOverrides: { 2: { railColor: 'White' } } },
};

const sanitize = (d) => JSON.parse(JSON.stringify(CORE.sanitize(structuredClone(d))));
// Everything except the decking choice fields must be identical; the model may differ only in those names/colors.
function assertOnlyDeckingChanged(before, after, changed, msg) {
  const keys = ['collection', 'decking', 'border'];
  assert.deepEqual(without(after, keys), without(before, keys), `${msg}: no other design field changes`);
  for (const k of keys) if (!changed.includes(k)) assert.equal(after[k], before[k], `${msg}: ${k} unchanged`);
  const strip = (m) => ({ ...m, intent: without(m.intent, ['catalogDecking']) });
  const mb = strip(model(before)), ma = strip(model(after));
  assert.equal(ma.parts.length, mb.parts.length, `${msg}: same number of parts`);
  assert.deepEqual(canon(ma, FINISH_NAMES, [CORE.PALETTES]), canon(mb, FINISH_NAMES, [CORE.PALETTES]), `${msg}: geometry, framing, stairs, railings, surfaces and materials identical apart from the decking names/colors`);
}
// Owner visual corrections C1 (4 Dec 2026): the concept preview controls are removed from the sales UI; decking is chosen
// only as manufacturer → collection → color. These tests keep the C6 guarantees (a decking change touches nothing else,
// returning restores the design, undo/redo, 2D = 3D, save/reopen, touch targets) for that product flow. Historical
// concept projects (no catalogDecking key) keep their saved concept names and colors: checked at the end.
const CAT = JSON.parse(H.fs.readFileSync(H.path.join(H.ROOT, 'catalog', 'aos-product-catalog.json'), 'utf8'));
const LINE = (id) => { for (const b of CAT.decking) for (const l of b.lines) if (l.id === id) return { brand: b, line: l }; throw Error(id); };
const PRODUCTS = [['trex', 'trex-transcend'], ['timbertech', 'timbertech-vintage'], ['moistureshield', 'moistureshield-meridian'], ['deckorators', 'deckorators-voyage']];
const hexOf = (colorId) => { for (const b of CAT.decking) for (const l of b.lines) for (const c of l.colors) if (c.id === colorId) return c.look.hex; throw Error(colorId); };
async function pick(page, brandId, lineId, colorId) {
  await click(page, `#stepContent [data-catalog-brand="${brandId}"]`);
  await click(page, `#stepContent [data-catalog-line="${lineId}"]`);
  await click(page, `#stepContent [data-catalog-color="${colorId}"]`);
}
// Everything except the decking product selection must be identical, and so must the engine model.
function assertOnlyProductChanged(before, after, msg) {
  assert.deepEqual(without(after, ['catalogDecking']), without(before, ['catalogDecking']), `${msg}: no other design field changes`);
  const strip = (m) => ({ ...m, intent: without(m.intent, ['catalogDecking']) });
  const mb = strip(model(before)), ma = strip(model(after));
  assert.equal(ma.parts.length, mb.parts.length, `${msg}: same number of parts`);
  assert.deepEqual(canon(ma, FINISH_NAMES, [CORE.PALETTES]), canon(mb, FINISH_NAMES, [CORE.PALETTES]), `${msg}: geometry, framing, stairs, railings, surfaces and materials identical`);
}
async function toFinish(page, tab = 'field') { await step(page, 4); await click(page, `#stepContent [data-path="finishTab"][data-value="${tab}"]`); }

for (const [name, design] of Object.entries(CASES)) {
  test(`C6 decking: ${name} — manufacturer, collection, color and accent changes touch nothing else; returning restores the exact design`, async () => {
    assert.ok(design, `fixture ${name}`);
    const { ctx, page, errors } = await h.newPage();
    await openDesign(page, design); await toFinish(page);
    const I0 = await intent(page), M0 = model(I0);
    assert.deepEqual(I0, sanitize(design), 'loaded design is the fixture');
    // 1) a product from each manufacturer, every selectable color of the first collection, repeatedly
    let I;
    for (const [brandId, lineId] of PRODUCTS) {
      const { line } = LINE(lineId), cols = line.colors.filter(c => c.selectable).map(c => c.id);
      for (const c of brandId === 'trex' ? [...cols, cols[0], cols.at(-1)] : [cols[0]]) {
        await pick(page, brandId, lineId, c);
        I = await intent(page); assert.equal(I.catalogDecking.colorId, c); assert.equal(I.catalogDecking.lineId, lineId); assert.equal(I.catalogDecking.brandId, brandId);
        assertOnlyProductChanged(I0, I, `${lineId} / ${c}`);
      }
    }
    // 2) accent (picture frame) color from the same collection
    await toFinish(page, 'accent');
    const { line } = LINE('deckorators-voyage'), other = line.colors.filter(c => c.selectable).find(c => c.id !== I.catalogDecking.colorId);
    await click(page, `#stepContent [data-deck-role="frame|${other.id}"]`);
    I = await intent(page); assert.equal(I.catalogDecking.frameColorId, other.id); assertOnlyProductChanged(I0, I, 'accent color');
    const Ilast = I;
    // 3) clear the product: no product is selected; nothing else changed and no concept color is chosen
    await toFinish(page, 'field');
    await page.locator('#stepContent [data-action="catalog-clear"]').click();
    assert.equal(await page.locator('#dividerConfirmAccept').innerText(), 'Clear Product');
    await page.locator('#dividerConfirmAccept').click(); await H.settle(page);
    I = await intent(page); assert.deepEqual(I.catalogDecking, {}, 'cleared: nothing selected'); assertOnlyProductChanged(I0, I, 'cleared');
    assert.equal(I.decking, I0.decking); assert.equal(I.border, I0.border); assert.equal(I.collection, I0.collection);
    // 4) Undo back to the accent choice and Redo forward again
    await undo(page);
    assert.deepEqual(await intent(page), Ilast, 'undo returns to the accent choice');
    await redo(page);
    assert.deepEqual((await intent(page)).catalogDecking, {}, 'redo clears again');
    // 5) undo everything: the original design and its identical model
    for (let k = 0; k < 40 && JSON.stringify(await intent(page)) !== JSON.stringify(I0); k++) await undo(page);
    I = await intent(page); assert.deepEqual(I, I0, 'undo restores the original design'); assert.deepEqual(model(I), M0, 'and the identical model');
    assert.deepEqual(errors, []); await ctx.close();
  });
}

test('C6 decking: the panel names the selected manufacturer product and marks the active color; colors are labeled approximate; no concept controls', async () => {
  const { ctx, page, errors } = await h.newPage();
  await openDesign(page, CASES.rectangle); await toFinish(page);
  assert.equal(await page.locator('#stepContent [data-path="decking"], #stepContent [data-path="collection"], #stepContent [data-path="border"], #stepContent .concept-controls').count(), 0, 'no concept preview controls');
  for (const [brandId, lineId] of PRODUCTS) {
    const { brand, line } = LINE(lineId);
    for (const c of line.colors.filter(x => x.selectable).slice(0, 2)) {
      await pick(page, brandId, lineId, c.id);
      const card = page.locator('#stepContent .finish-current');
      assert.equal(await card.count(), 1, 'one current-selection summary');
      const t = await card.innerText();
      assert.ok(t.includes(`${brand.name} · ${line.name} · ${c.name}`), `${lineId} / ${c.id}: product named`);
      const sel = page.locator('#stepContent [data-catalog-color].selected');
      assert.equal(await sel.count(), 1); assert.equal(await sel.getAttribute('data-catalog-color'), c.id); assert.equal(await sel.getAttribute('aria-pressed'), 'true');
      const paint = await card.locator('.finish-chip').first().evaluate(e => getComputedStyle(e).backgroundColor);
      assert.equal(paint, `rgb(${[1, 3, 5].map(i => parseInt(c.look.hex.slice(i, i + 2), 16)).join(', ')})`, 'summary chip shows the approximate product color');
    }
  }
  assert.match(await page.locator('#stepContent').innerText(), /approximate/i, 'colors are labeled approximate');
  await toFinish(page, 'accent');
  const t = await page.locator('#stepContent .finish-current').innerText();
  assert.match(t, /Picture frame/i); assert.doesNotMatch(t, L.LEGACY_CUSTOMER_TEXT);
  assert.deepEqual(errors, []); await ctx.close();
});

test('C6 decking: 2D and 3D draw the chosen product field and accent colors; part counts agree', async () => {
  const { ctx, page, errors } = await h.newPage();
  await openDesign(page, CASES['L-shape']); await toFinish(page);
  for (const [brandId, lineId] of PRODUCTS.slice(0, 3)) {
    const cols = LINE(lineId).line.colors.filter(c => c.selectable), field = cols[0].id, accent = cols[1].id;
    await toFinish(page, 'field'); await pick(page, brandId, lineId, field);
    await toFinish(page, 'accent');
    for (const role of ['frame', 'divider', 'fascia']) await click(page, `#stepContent [data-deck-role="${role}|${accent}"]`);
    await page.locator('#mode3d').first().click(); await page.waitForTimeout(400);
    const c = await colors(page);
    assert.deepEqual(c.view3d, c.plan, `${lineId}: 3D draws the same parts and colors as 2D`);
    assert.deepEqual(c.plan['field-board'].colors, [hexOf(field)]);
    for (const k of ['picture-frame', 'divider-board', 'fascia']) assert.deepEqual(c.plan[k].colors, [hexOf(accent)], `${k} uses the accent color`);
    assert.ok(c.plan['field-board'].count > 0 && c.plan['picture-frame'].count > 0 && c.plan['divider-board'].count > 0);
    await page.locator('#mode2d').first().click(); await page.waitForTimeout(200);
  }
  assert.deepEqual(errors, []); await ctx.close();
});

test('C6 decking: a product selection persists through save and reopen; materials and quantities unchanged', async () => {
  const { ctx, page, errors } = await h.newPage();
  await openDesign(page, CASES.angled); await toFinish(page);
  const I0 = await intent(page);
  await pick(page, 'timbertech', 'timbertech-vintage', 'timbertech-vintage--coastline');
  await toFinish(page, 'accent'); await click(page, '#stepContent [data-deck-role="frame|timbertech-vintage--cypress"]');
  const I1 = await intent(page), { file, data } = await saveFile(page);
  assert.equal(data.schemaVersion, 6, 'saved as schema 6');
  assert.equal(data.design.catalogDecking.colorId, 'timbertech-vintage--coastline'); assert.equal(data.design.catalogDecking.frameColorId, 'timbertech-vintage--cypress');
  assert.equal(data.design.collection, I0.collection); assert.equal(data.design.decking, I0.decking); assert.equal(data.design.border, I0.border);
  const r = await reopen(h, file);
  const I2 = await r.page.evaluate(() => window.AOSDeckStudioTest.intent());
  assert.deepEqual(I2, I1, 'reopened design is identical');
  assert.deepEqual(canon(model(I2).materials, FINISH_NAMES, [CORE.PALETTES]), canon(model(I0).materials, FINISH_NAMES, [CORE.PALETTES]), 'board, frame, divider, fascia and stair quantities are unchanged');
  assert.deepEqual([...errors, ...r.errors], []); await ctx.close(); await r.ctx.close();
});

for (const vp of ['tablet', 'phone']) {
  test(`C6 decking: ${vp} — summary visible, product options tappable, no sideways scroll`, async () => {
    const { ctx, page, errors, press } = await h.newPage(VIEWPORTS[vp]);
    await openDesign(page, CASES.rectangle); await step(page, 4);
    await click(page, '#stepContent [data-catalog-brand="trex"]', press);
    await click(page, '#stepContent [data-catalog-line="trex-transcend"]', press);
    await click(page, '#stepContent [data-catalog-color="trex-transcend--spiced-rum"]', press);
    assert.equal((await intent(page)).catalogDecking.colorId, 'trex-transcend--spiced-rum');
    assert.equal(await page.locator('#stepContent .finish-current').isVisible(), true);
    for (const b of await page.locator('#stepContent [data-catalog-color]').all()) { const box = await b.boundingBox(); assert.ok(box.height >= 44 && box.width >= 44, 'color touch target'); }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no horizontal page scroll');
    await page.screenshot({ path: H.path.join(H.SHOTS, `c6-step6-decking-${vp}.png`) });
    assert.deepEqual(errors, []); await ctx.close();
  });
}

test('C1 owner correction: a historical concept design (no catalogDecking) opens with its saved concept colors unchanged and no concept controls', async () => {
  const { ctx, page, errors } = await h.newPage();
  const design = { ...CASES.rectangle, decking: 'Sandy Birch', border: 'Rustic Elm', collection: 'TimberTech Advanced PVC' };
  delete design.catalogDecking;
  await openDesign(page, design); await toFinish(page);
  const I = await intent(page);
  assert.equal(I.catalogDecking, undefined, 'no product is invented'); assert.equal(I.decking, 'Sandy Birch'); assert.equal(I.border, 'Rustic Elm'); assert.equal(I.collection, 'TimberTech Advanced PVC');
  const t = await page.locator('#stepContent .finish-current').innerText();
  assert.ok(t.includes(L.DECK_COLOR_LABEL['Sandy Birch']), 'saved concept color named'); assert.match(t, /earlier version/i); assert.doesNotMatch(t, L.LEGACY_CUSTOMER_TEXT);
  assert.equal(await page.locator('#stepContent [data-path="decking"], #stepContent [data-path="collection"], #stepContent .concept-controls').count(), 0, 'no concept controls');
  const c = await colors(page);
  assert.deepEqual(c.plan['field-board'].colors, [CORE.PALETTES['Sandy Birch']], 'drawn in its saved concept color');
  assert.deepEqual(c.plan['picture-frame'].colors, [CORE.PALETTES['Rustic Elm']]);
  await toFinish(page, 'accent');
  assert.equal(await page.locator('#stepContent [data-path="border"]').count(), 0);
  assert.match(await page.locator('#stepContent').innerText(), /Choose a decking product on the Main decking tab first/);
  assert.deepEqual(await intent(page), I, 'viewing changes nothing');
  assert.deepEqual(errors, []); await ctx.close();
});
