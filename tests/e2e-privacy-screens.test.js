'use strict';
// Step 8 Privacy & Screens (owner, 5 Dec 2026), in the browser: optional step right after Railings with "Skip for now";
// Privacy Rail replaces a standard railing section only after James confirms, never on stairs; on an elevated deck it may
// serve as the guard within RDI's evaluation (review flagged). Infill is vinyl boards or an RDI 3x6 Decorative Screen
// Panel (pattern + color). Freestanding screens are no longer offered. "Back to standard railing" restores the railing.
const test = require('node:test');
const { assert, harness, openDesign, step, intent, settle, saveFile, reopen } = require('./c6-helpers');

const h = harness(test);
const LOW = { shape: 'rectangle', width: 16, depth: 12, height: 2, houseEdges: [0], ledgerEdges: [0], railEdges: [1, 2, 3],
  staircases: [{ id: 's', edge: 2, width: 4, offset: 4, enabled: true, rails: { left: true, right: true } }] };
const pick = async (page, sel) => { const l = page.locator(`#stepContent ${sel}`); assert.equal(await l.count(), 1, sel); await l.click(); await settle(page); };
const kinds = (page) => page.evaluate(() => { const C = window.DeckCore, m = C.make(C.sanitize(structuredClone(window.AOSDeckStudioTest.intent()))), c = {};
  for (const p of m.parts) if (/^(privacy|screen)-|railing-post/.test(p.kind)) c[p.kind] = (c[p.kind] || 0) + 1; return c; });

test('privacy step: after Railings, nothing selected by default, Skip for now moves on to Patio', async () => {
  const { page, errors } = await h.newPage();
  await openDesign(page, LOW);
  await step(page, 5); await page.locator('#nextBtn').click(); await settle(page);
  assert.equal(await page.locator('#stepTitle').innerText(), 'Privacy & Screens');
  assert.equal(await page.locator('#progressText').innerText(), 'Step 8 of 10');
  assert.equal((await intent(page)).privacy, undefined);
  assert.equal(await page.locator('#stepContent .selected[data-action="privacy-edge"]').count(), 0);
  await pick(page, '[data-action="privacy-skip"]');
  assert.equal(await page.locator('#stepTitle').innerText(), 'Patio & Walkway');
  assert.equal((await intent(page)).privacy, undefined, 'skipping adds nothing');
  assert.deepEqual(errors, []);
});

test('privacy step: Privacy Rail replaces a confirmed edge, stair edge disabled, finishes chosen, back to railing restores it, save/reopen', async () => {
  const { page, errors } = await h.newPage();
  await openDesign(page, LOW); await step(page, 9);
  const before = await kinds(page), railEdges = (await intent(page)).railEdges;
  assert.ok(await page.locator('#stepContent [data-action="privacy-edge"][data-edge="2"]').isDisabled(), 'stair edge cannot take Privacy Rail');
  // Keep Railing leaves everything alone.
  await pick(page, '[data-action="privacy-edge"][data-edge="1"]');
  assert.ok(await page.locator('#dividerConfirm').isVisible());
  await page.locator('#dividerConfirmCancel').click(); await settle(page);
  assert.equal((await intent(page)).privacy, undefined);
  // Use Privacy Rail.
  await pick(page, '[data-action="privacy-edge"][data-edge="1"]');
  await page.locator('#dividerConfirmAccept').click(); await settle(page);
  await pick(page, '[data-action="privacy-height"][data-value="full"]');
  assert.equal((await intent(page)).privacy.rail[1].configurationId, 'full-solid', 'full height starts with vinyl boards');
  await pick(page, '[data-pv-infill="rdi-privacy-infill--coastal-cedar"]');
  const pv = (await intent(page)).privacy.rail[1];
  assert.equal(pv.configurationId, 'full-solid'); assert.equal(pv.infillFinishId, 'rdi-privacy-infill--coastal-cedar');
  assert.deepEqual((await intent(page)).railEdges, railEdges, 'railing selection kept for switching back');
  const after = await kinds(page);
  assert.equal(after['privacy-post'], 6); assert.equal(after['privacy-board'], 55); // full height: posts at max. 30 in. clear (RDI wind table)
  assert.ok(after['railing-post'] < before['railing-post']);
  // Save and reopen.
  const file = await saveFile(page);
  const r = await reopen(h, file.file);
  assert.deepEqual((await intent(r.page)).privacy, await intent(page).then((q) => q.privacy));
  assert.deepEqual(await kinds(r.page), await kinds(page));
  // Back to standard railing restores the original railing exactly.
  await pick(page, '[data-action="privacy-edge-remove"]');
  assert.equal((await kinds(page))['railing-post'], before['railing-post']);
  assert.deepEqual(errors, []); assert.deepEqual(r.errors, []);
});

test('privacy step: on a 48 in. deck Privacy Rail can replace the guard (review flagged); stairs still refused', async () => {
  const { page, errors } = await h.newPage();
  await openDesign(page, { ...LOW, height: 4 }); await step(page, 9);
  assert.ok(await page.locator('#stepContent [data-action="privacy-edge"][data-edge="2"]').isDisabled(), 'stair edge');
  assert.ok(!(await page.locator('#stepContent [data-action="privacy-edge"][data-edge="1"]').isDisabled()));
  assert.match(await page.locator('#stepContent [data-action="privacy-edge"][data-edge="1"]').innerText(), /guard · review/);
  await pick(page, '[data-action="privacy-edge"][data-edge="1"]');
  await page.locator('#dividerConfirmAccept').click(); await settle(page);
  await pick(page, '[data-action="privacy-height"][data-value="half-42"]');
  const k = await kinds(page);
  assert.ok(k['privacy-post'] > 0);
  assert.match(await page.locator('#stepContent').innerText(), /used as the deck guard/);
  assert.deepEqual(errors, []);
});

test('screen infill: choose a screen panel as the Privacy Rail infill — pattern cards, color, half and full sections; no freestanding screens', async () => {
  const { page, errors } = await h.newPage();
  await openDesign(page, { ...LOW, height: 4 }); await step(page, 9);
  assert.equal(await page.locator('#stepContent [data-action="privacy-tab"]').count(), 0, 'no separate screens option');
  await pick(page, '[data-action="privacy-edge"][data-edge="1"]');
  await page.locator('#dividerConfirmAccept').click(); await settle(page);
  await pick(page, '[data-action="privacy-height"][data-value="half-42"]');
  await pick(page, '[data-action="privacy-infill-type"][data-value="screen"]');
  assert.equal(await page.locator('#stepContent [data-action="privacy-screen-pattern"]').count(), 4, 'the four 3x6 patterns');
  assert.equal(await page.locator('#stepContent [data-action="privacy-screen-pattern"] svg path').count(), 4, 'pattern cards drawn from the cut pattern');
  await pick(page, '[data-action="privacy-screen-pattern"][data-value="rdi-screen--sanibel-3x6"]');
  assert.equal(await page.locator('#stepContent [data-pv-panel-color]').count(), 1, 'Sanibel 3x6 is sold in Black only');
  assert.match(await page.locator('#stepContent').innerText(), /Choose a panel color/);
  await pick(page, '[data-pv-panel-color="Black"]');
  let r = (await intent(page)).privacy.rail[1];
  assert.deepEqual([r.configurationId, r.screenPanelId, r.screenColor], ['half-42-screen', 'rdi-screen--sanibel-3x6', 'Black']);
  assert.equal(await page.locator('#stepContent [data-pv-infill]').count(), 0, 'no board colors when the panel is the whole infill');
  let k = await kinds(page); assert.ok(k['privacy-screen'] > 0); assert.equal(k['privacy-board'] || 0, 0);
  // full height keeps the pattern and puts the panel on top of the boards
  await pick(page, '[data-action="privacy-height"][data-value="full"]');
  r = (await intent(page)).privacy.rail[1]; assert.equal(r.configurationId, 'full-screen-top'); assert.equal(r.screenPanelId, 'rdi-screen--sanibel-3x6');
  await pick(page, '[data-action="privacy-infill-type"][data-value="screen-bottom"]');
  assert.equal((await intent(page)).privacy.rail[1].configurationId, 'full-screen-bottom');
  k = await kinds(page); assert.ok(k['privacy-screen'] > 0 && k['privacy-board'] > 0);
  await pick(page, '[data-action="privacy-infill-type"][data-value="boards"]');
  k = await kinds(page); assert.equal(k['privacy-screen'] || 0, 0);
  assert.deepEqual(errors, []);
});
