'use strict';
// Step 9 Accessories, Gates & Lighting (owner, 6 Dec 2026), in the browser. Optional, after Privacy & Screens, nothing by
// default, prominent "Skip for now". Railing lights follow each section's own railing (Westbury → Magena Star, RDI Avalon →
// RDI LED); gates match the railing system and open the railing; recessed deck lights placed by tap/drag or evenly around
// the border; stair riser lights; 2D/3D with a simple Night preview; preliminary quantities.
const test = require('node:test');
const { assert, harness, openDesign, step, intent, settle, saveFile, reopen } = require('./c6-helpers');

const h = harness(test);
const WB = { brandId: 'westbury', systemId: 'westbury-tuscany', modelId: 'westbury-tuscany--c10', finishId: 'westbury--satin-black', edges: {}, stairs: {} };
const DEF = { shape: 'rectangle', width: 20, depth: 14, height: 4, houseEdges: [0], ledgerEdges: [0], railEdges: [1, 2, 3], borderCount: 1,
  staircases: [{ id: 's', edge: 2, width: 4, offset: 5, enabled: true, rails: { left: true, right: true } }] }; // Step 7 default railing, never changed
const D = { shape: 'rectangle', width: 20, depth: 14, height: 4, houseEdges: [0], ledgerEdges: [0], railEdges: [1, 2, 3], borderCount: 1,
  staircases: [{ id: 's', edge: 2, width: 4, offset: 5, enabled: true, rails: { left: true, right: true } }], catalogRailing: WB };
const pick = async (page, sel) => { const l = page.locator(`#stepContent ${sel}`).first(); assert.ok(await l.count(), sel); await l.click(); await settle(page); };
const tapPlan = async (page, x, z) => { await page.mouse.click(...await page.evaluate(([a, b]) => window.AOSDeckStudioTest.toScreen(a, b), [x, z])); await settle(page); };
const take = (page) => page.evaluate(() => { const C = window.DeckCore, m = C.make(C.sanitize(structuredClone(window.AOSDeckStudioTest.intent()))), A = m.materials.accessories;
  return A ? { f: Object.fromEntries(A.fixtures.map(f => [f.id, f.count])), g: A.gates.map(g => [g.at, g.openingIn]) } : null; });

test('Step 9 opens to a compact four-category menu; Next skips; inside a category the bottom button returns to the menu', async () => {
  const { page, errors } = await h.newPage();
  await openDesign(page, D);
  await step(page, 9); await page.locator('#nextBtn').click(); await settle(page);
  assert.equal(await page.locator('#stepTitle').innerText(), 'Accessories, Gates & Lighting');
  assert.equal(await page.locator('#progressText').innerText(), 'Step 9 of 11');
  assert.equal((await intent(page)).accessories, undefined);
  assert.equal(await page.locator('#stepContent [data-action="acc-mode"]').count(), 4);
  assert.equal(await page.locator('#stepContent [data-action="acc-skip"], #stepContent [data-action="acc-night"], #stepContent .pv-skip').count(), 0, 'no skip card, no Day/Night in the panel');
  assert.match(await page.locator('#nextBtn').innerText(), /Patio & Walkway/);
  await pick(page, '[data-action="acc-mode"][data-value="gate"]');
  assert.match(await page.locator('#nextBtn').innerText(), /Accessories menu/);
  assert.equal(await page.locator('#stepContent .linkish:has-text("Done")').count(), 0, 'no small Done link');
  await page.locator('#nextBtn').click(); await settle(page);
  assert.equal(await page.locator('#stepTitle').innerText(), 'Accessories, Gates & Lighting', 'returned to the menu, still on Step 9');
  assert.equal(await page.locator('#stepContent [data-action="acc-mode"]').count(), 4);
  await page.locator('#nextBtn').click(); await settle(page);
  assert.equal(await page.locator('#stepTitle').innerText(), 'Patio & Walkway');
  assert.equal((await intent(page)).accessories, undefined, 'skipping adds nothing');
  assert.deepEqual(errors, []);
});

test('default railing works without reselecting it; level + stair groups; menu shows what is set; quantities; save and reopen', async () => {
  const { page, errors } = await h.newPage();
  await openDesign(page, DEF); assert.equal((await intent(page)).catalogRailing, undefined);
  // Step 7 cards carry the lighting hint where matching lights exist
  await step(page, 5); const tab = page.locator('#stepContent button:has-text("Railing style")'); if (await tab.count()) { await tab.first().click(); await settle(page); }
  assert.ok(await page.locator('#stepContent .rail-lit').count() > 0, 'lighting icon on compatible railing cards');
  await step(page, 10);
  await pick(page, '[data-action="acc-mode"][data-value="rail"]');
  assert.equal(await page.locator('#stepContent [data-action="acc-target"]').count(), 2, 'two group choices, no per-edge list');
  await pick(page, '[data-action="acc-rail-cap"][data-value="ms-post-cap"]');
  await pick(page, '[data-action="acc-target"][data-value="stair"]');
  await pick(page, '[data-action="acc-rail-cap"][data-value="ms-combo-cap"]');
  let t = await take(page); assert.ok(t.f['ms-post-cap'] > 0 && t.f['ms-combo-cap'] > 0);
  const lit = await page.evaluate(() => { const C = window.DeckCore, m = C.make(C.sanitize(structuredClone(window.AOSDeckStudioTest.intent()))); const s = new Set(); for (const p of m.parts) if (p.kind === 'light-cap' && !/ (lid|top)$/.test(p.label)) s.add(p.x.toFixed(2) + ',' + p.z.toFixed(2)); return s.size; });
  assert.equal(lit, t.f['ms-post-cap'] + t.f['ms-combo-cap'], '3D and quantities agree, one per post');
  // tap one section in the plan to customise it
  await page.locator('#mode2d').click(); await settle(page);
  await tapPlan(page, 10, 7);
  assert.ok(await page.locator('#stepContent .acc-section').count(), 'tapped section shown');
  await page.locator('#nextBtn').click(); await settle(page);
  assert.match(await page.locator('#stepContent [data-action="acc-mode"][data-value="rail"]').innerText(), /✓/);
  // gates: tap the right railing, then the stairs
  await pick(page, '[data-action="acc-mode"][data-value="gate"]');
  await tapPlan(page, 10, 7);
  assert.equal((await intent(page)).accessories.gates.length, 0, 'tapping only shows the options');
  assert.match(await page.locator('#stepContent').innerText(), /Westbury Tuscany gates[\s\S]*Black Fine Texture/);
  await pick(page, '[data-action="acc-gate-add"][data-value="36"]');
  await tapPlan(page, -3, 15.5); await pick(page, '[data-action="acc-gate-add"]');
  t = await take(page); assert.deepEqual(t.g, [['edge', 36], ['stair', 48]]);
  await page.locator('#nextBtn').click(); await settle(page);
  // deck lights + stair lights
  await pick(page, '[data-action="acc-mode"][data-value="deck"]'); await pick(page, '[data-action="acc-deck-border"][data-value="6"]');
  const nBorder = (await intent(page)).accessories.deckLights.length; assert.ok(nBorder > 0);
  await tapPlan(page, 0, 7); assert.equal((await intent(page)).accessories.deckLights.length, nBorder + 1);
  await page.locator('#nextBtn').click(); await settle(page);
  await pick(page, '[data-action="acc-mode"][data-value="stair"]');
  await pick(page, '[data-action="acc-stair-fixture"][data-value="ms-riser"]'); await pick(page, '[data-action="acc-stair-per"][data-value="2"]');
  t = await take(page); assert.ok(t.f['ms-riser'] > 0 && t.f['ms-riser'] % 2 === 0); assert.equal(t.f['rdi-flush-deck'], nBorder + 1);
  await page.locator('#nextBtn').click(); await settle(page);
  assert.equal(await page.locator('#stepContent .rail-card.acc-set').count(), 4, 'all four categories show as set');
  const before = (await intent(page)).accessories;
  const file = await saveFile(page); const r = await reopen(h, file.file);
  assert.deepEqual((await intent(r.page)).accessories, before);
  assert.deepEqual(errors, []);
});

test('Day/Night lives in the 3D toolbar on every step; view mode is kept when moving between steps', async () => {
  const { page, errors } = await h.newPage();
  await openDesign(page, D); await step(page, 1);
  await page.locator('#mode3d').click(); await settle(page);
  assert.ok(await page.locator('#cameraNightBtn').isVisible());
  await page.locator('#cameraNightBtn').click(); await settle(page);
  assert.ok(await page.evaluate(() => document.body.classList.contains('night-view') && window.renderer3d ? true : document.body.classList.contains('night-view')));
  assert.equal(await page.locator('#cameraNightBtn').getAttribute('aria-pressed'), 'true');
  for (const s of [2, 3, 5, 9, 10]) { await step(page, s); assert.ok(await page.locator('#glCanvas').isVisible(), `3D kept on step ${s}`); }
  await step(page, 8); assert.ok(await page.locator('#planCanvas').isVisible(), 'Patio & Walkway still edits in the 2D plan');
  assert.ok(await page.evaluate(() => document.body.classList.contains('night-view')), 'night kept across steps');
  await page.locator('#mode3d').click(); await settle(page); await page.locator('#cameraNightBtn').click(); await settle(page);
  assert.ok(!(await page.evaluate(() => document.body.classList.contains('night-view'))));
  await page.locator('#mode2d').click(); await step(page, 4); assert.ok(await page.locator('#planCanvas').isVisible(), '2D kept on Decking');
  assert.deepEqual(errors, []);
});

test('saved project with a product-less railing object: gates offer the AOS default railing; under-rail is a product card', async () => {
  const { page, errors } = await h.newPage();
  await openDesign(page, { ...DEF, catalogRailing: { libraryVersion: '2026-11-11.1', edges: {}, stairs: {} } }); await step(page, 10);
  await page.locator('#mode2d').click(); await settle(page);
  await pick(page, '[data-action="acc-mode"][data-value="gate"]');
  await tapPlan(page, -10, 7);
  assert.equal(await page.locator('#stepContent [data-action="acc-gate-add"]').count(), 3, 'Westbury 36/48/60 offered');
  await pick(page, '[data-action="acc-gate-cancel"]'); assert.equal((await intent(page)).accessories, undefined, 'cancel adds nothing');
  // RDI Avalon: under-rail as a selectable card, combinable with a cap
  await openDesign(page, { ...DEF, catalogRailing: { brandId: 'rdi', systemId: 'rdi-avalon', modelId: 'rdi-avalon--square-balusters', finishId: 'rdi--matte-black', edges: {}, stairs: {} } }); await step(page, 10);
  await pick(page, '[data-action="acc-mode"][data-value="rail"]');
  assert.equal(await page.locator('#stepContent input[type=checkbox]').count(), 0, 'no checkbox');
  await pick(page, '[data-action="acc-rail-cap"][data-value="rdi-3in1-cap-25"]');
  await pick(page, '[data-action="acc-rail-under-card"][data-value="rdi-under-rail"]');
  let t = await take(page); assert.ok(t.f['rdi-3in1-cap-25'] > 0 && t.f['rdi-under-rail'] > 0, 'cap and under-rail together');
  await pick(page, '[data-action="acc-target"][data-value="stair"]');
  assert.equal(await page.locator('#stepContent [data-action="acc-rail-under-card"]').count(), 2, 'offered for stair railings too (owner, 6 Dec 2026)');
  assert.match(await page.locator('#stepContent').innerText(), /verify with RDI/);
  await pick(page, '[data-action="acc-target"][data-value="level"]');
  await pick(page, '[data-action="acc-rail-under-card"][data-value=""]');
  t = await take(page); assert.ok(!t.f['rdi-under-rail'] && t.f['rdi-3in1-cap-25'] > 0);
  assert.deepEqual(errors, []);
});

test('border deck lights: set in from the railing, two at every outside corner (one per side), none at the corner post', async () => {
  const { page, errors } = await h.newPage();
  await openDesign(page, { ...DEF, staircases: [] }); await step(page, 10);
  await pick(page, '[data-action="acc-mode"][data-value="deck"]'); await pick(page, '[data-action="acc-deck-border"][data-value="6"]');
  const L = (await intent(page)).accessories.deckLights; // 20 x 14 deck, house on edge 0 (z = 0)
  for (const d of L) { assert.ok(Math.abs(d.x) <= 10 - .74 && d.z <= 14 - .74 && d.z >= .74, 'at least 9 in. in from the deck edge'); }
  for (const [cx, cz] of [[10, 14], [-10, 14]]) {
    const near = L.filter(d => Math.hypot(d.x - cx, d.z - cz) < 3.6);
    assert.equal(near.length, 2, 'two lights at the corner');
    const [a, b] = near.map(d => Math.hypot(d.x - cx, d.z - cz)); assert.ok(Math.abs(a - b) < .01, 'balanced');
    assert.ok(Math.min(a, b) > 1.5, 'clear of the corner post');
    assert.ok(near.some(d => Math.abs(Math.abs(d.x) - 9.25) < .01) && near.some(d => Math.abs(d.z - 13.25) < .01), 'one on each side');
  }
  const before = L.length; await pick(page, '[data-action="acc-deck-border"][data-value="6"]');
  assert.equal((await intent(page)).accessories.deckLights.length, before, 're-running the border replaces the earlier layout');
  const t = await take(page); assert.equal(t.f['rdi-flush-deck'], before, 'quantities follow the layout');
  const lights = await page.evaluate(() => { const C = window.DeckCore, m = C.make(C.sanitize(structuredClone(window.AOSDeckStudioTest.intent()))); return m.geometry.lights.filter(o => o.t === 2).length; });
  assert.equal(lights, before, 'night preview light at every deck light');
  assert.deepEqual(errors, []);
});
