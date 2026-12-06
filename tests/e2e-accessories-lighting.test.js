'use strict';
// Step 9 Accessories, Gates & Lighting (owner, 6 Dec 2026), in the browser. Optional, after Privacy & Screens, nothing by
// default, prominent "Skip for now". Railing lights follow each section's own railing (Westbury → Magena Star, RDI Avalon →
// RDI LED); gates match the railing system and open the railing; recessed deck lights placed by tap/drag or evenly around
// the border; stair riser lights; 2D/3D with a simple Night preview; preliminary quantities.
const test = require('node:test');
const { assert, harness, openDesign, step, intent, settle, saveFile, reopen } = require('./c6-helpers');

const h = harness(test);
const WB = { brandId: 'westbury', systemId: 'westbury-tuscany', modelId: 'westbury-tuscany--c10', finishId: 'westbury--satin-black', edges: {}, stairs: {} };
const D = { shape: 'rectangle', width: 20, depth: 14, height: 4, houseEdges: [0], ledgerEdges: [0], railEdges: [1, 2, 3], borderCount: 1,
  staircases: [{ id: 's', edge: 2, width: 4, offset: 5, enabled: true, rails: { left: true, right: true } }], catalogRailing: WB };
const pick = async (page, sel) => { const l = page.locator(`#stepContent ${sel}`).first(); assert.ok(await l.count(), sel); await l.click(); await settle(page); };
const tapPlan = async (page, x, z) => { await page.mouse.click(...await page.evaluate(([a, b]) => window.AOSDeckStudioTest.toScreen(a, b), [x, z])); await settle(page); };
const take = (page) => page.evaluate(() => { const C = window.DeckCore, m = C.make(C.sanitize(structuredClone(window.AOSDeckStudioTest.intent()))), A = m.materials.accessories;
  return A ? { f: Object.fromEntries(A.fixtures.map(f => [f.id, f.count])), g: A.gates.map(g => [g.at, g.openingIn]) } : null; });

test('accessories step: after Privacy, nothing by default; Skip for now moves on to Patio', async () => {
  const { page, errors } = await h.newPage();
  await openDesign(page, D);
  await step(page, 9); await page.locator('#nextBtn').click(); await settle(page);
  assert.equal(await page.locator('#stepTitle').innerText(), 'Accessories, Gates & Lighting');
  assert.equal(await page.locator('#progressText').innerText(), 'Step 9 of 11');
  assert.equal((await intent(page)).accessories, undefined);
  assert.equal(await page.locator('#stepContent [data-action="acc-mode"]').count(), 4);
  await pick(page, '[data-action="acc-skip"]');
  assert.equal(await page.locator('#stepTitle').innerText(), 'Patio & Walkway');
  assert.equal((await intent(page)).accessories, undefined, 'skipping adds nothing');
  assert.deepEqual(errors, []);
});

test('railing lights, gates, deck lights, stair lights; night preview; quantities; save and reopen', async () => {
  const { page, errors } = await h.newPage();
  await openDesign(page, D); await step(page, 10);
  // railing lights: only Magena Star is offered for Westbury
  await pick(page, '[data-action="acc-mode"][data-value="rail"]');
  assert.equal(await page.locator('#stepContent [data-action="acc-rail-cap"][data-value^="rdi-"]').count(), 0, 'no RDI caps on Westbury');
  await pick(page, '[data-action="acc-rail-cap"][data-value="ms-post-cap"]');
  await pick(page, '[data-action="acc-rail-temp"][data-value="3000K"]');
  let t = await take(page); assert.ok(t.f['ms-post-cap'] > 0);
  // gates: tap the right railing, then the stairs
  await pick(page, '[data-action="acc-mode"][data-value=""]'); await pick(page, '[data-action="acc-mode"][data-value="gate"]');
  await tapPlan(page, 10, 7); await tapPlan(page, -3, 15.5);
  t = await take(page); assert.deepEqual(t.g, [['edge', 36], ['stair', 48]]);
  assert.equal(await page.locator('#stepContent [data-action="acc-gate-width"]').count(), 0, 'stair gate size comes from the stair opening');
  await pick(page, '[data-action="acc-gate-pick"]'); // Gate 1 (edge)
  await pick(page, '[data-action="acc-gate-width"][data-value="48"]');
  t = await take(page); assert.deepEqual(t.g, [['edge', 48], ['stair', 48]]);
  // deck lights: evenly around the border, then one by tap
  await pick(page, '[data-action="acc-mode"][data-value=""]'); await pick(page, '[data-action="acc-mode"][data-value="deck"]');
  await pick(page, '[data-action="acc-deck-border"][data-value="6"]');
  const nBorder = (await intent(page)).accessories.deckLights.length; assert.ok(nBorder > 0);
  await tapPlan(page, 0, 7); assert.equal((await intent(page)).accessories.deckLights.length, nBorder + 1);
  // stair lights
  await pick(page, '[data-action="acc-mode"][data-value=""]'); await pick(page, '[data-action="acc-mode"][data-value="stair"]');
  await pick(page, '[data-action="acc-stair-fixture"][data-value="ms-riser"]'); await pick(page, '[data-action="acc-stair-per"][data-value="2"]');
  t = await take(page); assert.ok(t.f['ms-riser'] > 0 && t.f['ms-riser'] % 2 === 0); assert.equal(t.f['rdi-flush-deck'], nBorder + 1);
  // 3D + night preview
  await page.locator('#mode3d').click(); await settle(page);
  await pick(page, '[data-action="acc-night"]');
  assert.ok(await page.evaluate(() => document.body.classList.contains('night-view')));
  await pick(page, '[data-action="acc-night"]');
  assert.ok(!(await page.evaluate(() => document.body.classList.contains('night-view'))));
  // save / reopen keeps everything
  const before = (await intent(page)).accessories;
  const file = await saveFile(page); const r = await reopen(h, file.file);
  assert.deepEqual((await intent(r.page)).accessories, before);
  assert.deepEqual(errors, []);
});
