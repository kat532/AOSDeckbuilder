'use strict';
// Step 8 Privacy & Screens (owner, 5 Dec 2026), in the browser: optional step right after Railings with "Skip for now";
// Privacy Rail replaces a standard railing section only after James confirms, never on stairs, never where a guard is
// required; decorative screens are separate; "Back to standard railing" restores the original railing; saves reopen.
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
  await pick(page, '[data-action="privacy-config"][data-value="full-solid"]');
  await pick(page, '[data-pv-infill="rdi-privacy-infill--coastal-cedar"]');
  const pv = (await intent(page)).privacy.rail[1];
  assert.equal(pv.configurationId, 'full-solid'); assert.equal(pv.infillFinishId, 'rdi-privacy-infill--coastal-cedar');
  assert.deepEqual((await intent(page)).railEdges, railEdges, 'railing selection kept for switching back');
  const after = await kinds(page);
  assert.equal(after['privacy-post'], 4); assert.equal(after['privacy-board'], 33);
  assert.ok(after['railing-post'] < before['railing-post']);
  // Decorative screen, then save and reopen.
  await pick(page, '[data-action="privacy-tab"][data-value="screens"]');
  await pick(page, '[data-action="privacy-screen-add"]');
  await pick(page, '[data-pv-screen-color="Black"]');
  assert.equal((await intent(page)).privacy.screens.length, 1);
  const file = await saveFile(page);
  const r = await reopen(h, file.file);
  assert.deepEqual((await intent(r.page)).privacy, await intent(page).then((q) => q.privacy));
  assert.deepEqual(await kinds(r.page), await kinds(page));
  // Back to standard railing restores the original railing exactly.
  await pick(page, '[data-action="privacy-tab"][data-value="rail"]');
  await pick(page, '[data-action="privacy-edge-remove"]');
  assert.equal((await kinds(page))['railing-post'], before['railing-post']);
  assert.deepEqual(errors, []); assert.deepEqual(r.errors, []);
});

test('privacy step: on a guard-required deck (48 in.) every edge is disabled with the reason; screens still allowed', async () => {
  const { page, errors } = await h.newPage();
  await openDesign(page, { ...LOW, height: 4 }); await step(page, 9);
  const edges = page.locator('#stepContent [data-action="privacy-edge"]');
  for (let k = 0; k < await edges.count(); k++) assert.ok(await edges.nth(k).isDisabled());
  assert.match(await page.locator('#stepContent').innerText(), /guard/i);
  await pick(page, '[data-action="privacy-tab"][data-value="screens"]');
  await pick(page, '[data-action="privacy-screen-add"]');
  assert.equal((await kinds(page))['screen-panel'] > 0, true);
  assert.deepEqual(errors, []);
});
