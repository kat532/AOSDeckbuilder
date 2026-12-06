'use strict';
// Step 8 Privacy & Screens (owner, 5 Dec 2026), in the browser: optional step right after Railings with "Skip for now";
// Privacy Rail replaces a standard railing section only after James confirms, never on stairs; on an elevated deck it may
// serve as the guard within RDI's evaluation (review flagged). Decorative screens are separate: drag, rotate, exact entry,
// sized by whole panels, collisions warned. "Back to standard railing" restores the original railing; saves reopen.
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
  assert.equal(after['privacy-post'], 6); assert.equal(after['privacy-board'], 55); // full height: posts at max. 30 in. clear (RDI wind table)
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

test('privacy step: on a 48 in. deck Privacy Rail can replace the guard (review flagged); stairs still refused', async () => {
  const { page, errors } = await h.newPage();
  await openDesign(page, { ...LOW, height: 4 }); await step(page, 9);
  assert.ok(await page.locator('#stepContent [data-action="privacy-edge"][data-edge="2"]').isDisabled(), 'stair edge');
  assert.ok(!(await page.locator('#stepContent [data-action="privacy-edge"][data-edge="1"]').isDisabled()));
  assert.match(await page.locator('#stepContent [data-action="privacy-edge"][data-edge="1"]').innerText(), /guard · review/);
  await pick(page, '[data-action="privacy-edge"][data-edge="1"]');
  await page.locator('#dividerConfirmAccept').click(); await settle(page);
  await pick(page, '[data-action="privacy-config"][data-value="half-42"]');
  const k = await kinds(page);
  assert.ok(k['privacy-post'] > 0);
  assert.match(await page.locator('#stepContent').innerText(), /used as the deck guard/);
  assert.deepEqual(errors, []);
});

const screenGeo = (page) => page.evaluate(() => { const C = window.DeckCore, m = C.make(C.sanitize(structuredClone(window.AOSDeckStudioTest.intent())));
  return m.geometry.screens.map((g) => ({ id: g.id, c: g.c, angle: g.angle, W: g.W, ok: g.ok, placed: g.placed, problems: g.problems })); });
const toScreen = (page, x, z) => page.evaluate(([a, b]) => window.AOSDeckStudioTest.toScreen(a, b), [x, z]);

test('decorative screens: add (clear spot), drag on the plan, rotate by handle, exact entry, sizes by whole panels, collisions warned', async () => {
  const { page, errors } = await h.newPage();
  await openDesign(page, { ...LOW, height: 4 }); await step(page, 9);
  await pick(page, '[data-action="privacy-tab"][data-value="screens"]');
  await pick(page, '[data-action="privacy-screen-add"]');
  let [g] = await screenGeo(page);
  assert.ok(g.placed && g.ok, 'new screen lands clear of railings and stairs');
  await pick(page, '[data-pv-screen-color="Black"]');
  await pick(page, '[data-action="privacy-screen-panel"][data-value="rdi-screen--sanibel-2x4"]');
  await pick(page, '[data-action="privacy-screen-runs"][data-value="2"]');
  [g] = await screenGeo(page); assert.ok(Math.abs(g.W - (2 * 47.88 + 6) / 12) < 1e-6, 'two whole panels wide');
  // drag to the middle of the deck
  const from = await toScreen(page, ...g.c), to = await toScreen(page, 0, 6.5);
  await page.mouse.move(...from); await page.mouse.down(); await page.mouse.move(...to, { steps: 8 }); await page.mouse.up(); await settle(page);
  [g] = await screenGeo(page); assert.ok(Math.hypot(g.c[0], g.c[1] - 6.5) < .1, `moved to ${g.c}`);
  // rotate with the handle to vertical
  await pick(page, '[data-action="privacy-screen-rotate"][data-value="90"]');
  [g] = await screenGeo(page); assert.ok([90, 270].includes(Math.round(g.angle)), `angle ${g.angle}`);
  // exact entry that would leave the deck is refused
  const before = g;
  await page.locator('#stepContent input[data-screen-field="x"]').fill('30 0'); await page.locator('#stepContent input[data-screen-field="x"]').press('Enter'); await settle(page);
  [g] = await screenGeo(page); assert.deepEqual(g.c, before.c);
  // drag into the stair opening: warned in red, saved with a conflict
  const f2 = await toScreen(page, ...g.c), t2 = await toScreen(page, -4, 10.4);
  await page.mouse.move(...f2); await page.mouse.down(); await page.mouse.move(...t2, { steps: 8 }); await page.mouse.up(); await settle(page);
  [g] = await screenGeo(page); assert.equal(g.ok, false); assert.match(g.problems.join(), /stairs/);
  assert.match(await page.locator('#stepContent').innerText(), /Conflict/);
  // snap to the nearest edge slides it clear
  await pick(page, '[data-action="privacy-screen-snap"]');
  [g] = await screenGeo(page); assert.equal(g.ok, true, String(g.problems));
  // a second screen finds its own clear spot
  await pick(page, '[data-action="privacy-screen-add"]');
  const both = await screenGeo(page); assert.equal(both.length, 2); assert.ok(both.every((x) => x.ok), JSON.stringify(both.map((x) => x.problems)));
  assert.deepEqual(errors, []);
});
