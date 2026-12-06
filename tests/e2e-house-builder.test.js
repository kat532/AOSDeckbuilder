'use strict';
// House Builder (owner, 6 Dec 2026) in the browser: House & roof tab (Quick House extensions + stories, Full House
// Outline + roof), doors/windows by floor on any built wall, trim/roof colors, 2D plan + 3D, save/reopen.
const test = require('node:test');
const { assert, harness, openDesign, step, intent, settle, saveFile, reopen } = require('./c6-helpers');

const h = harness(test);
const D = { shape: 'rectangle', width: 16, depth: 12, height: 9, houseEdges: [0], ledgerEdges: [0], railEdges: [1, 2, 3], supportMode: 'ledger',
  staircases: [{ id: 's', edge: 2, width: 4, offset: 3, enabled: true, rails: { left: true, right: true } }], openings: [{ id: 'o1', type: 'patio', edge: 0, offset: -2, width: 6, height: 6.6667 }] };
const pick = async (page, sel) => { const l = page.locator(`#stepContent ${sel}`).first(); assert.ok(await l.count(), sel); await l.click(); await settle(page); };
const fill = async (page, sel, v) => { const l = page.locator(`#stepContent ${sel}`).first(); await l.fill(v); await l.dispatchEvent('change'); await settle(page); };
const statuses = (page) => page.evaluate(() => { const C = window.DeckCore; return C.make(C.sanitize(structuredClone(window.AOSDeckStudioTest.intent()))).geometry.openings.map(o => o.status); });
const deckSig = (page) => page.evaluate(() => { const C = window.DeckCore, m = C.make(C.sanitize(structuredClone(window.AOSDeckStudioTest.intent()))); return m.parts.filter(p => p.group !== 'context' && p.group !== 'site').length + ':' + JSON.stringify(m.geometry.poly); });

test('Quick House: extend the wall, 2 stories, lower / main / upper openings stacked on the deck wall', async () => {
  const { page, errors } = await h.newPage();
  await openDesign(page, D); await step(page, 1); const deck0 = await deckSig(page);
  await pick(page, '[data-path="houseTab"][data-value="shape"]');
  assert.equal(await page.locator('#stepContent [data-action="house-mode"]').count(), 2);
  await fill(page, 'input[data-house-ext="0"][data-side="0"]', '8'); await fill(page, 'input[data-house-ext="0"][data-side="1"]', '12');
  await pick(page, '[data-action="house-stories"][data-value="2"]');
  assert.deepEqual((await intent(page)).house, { mode: 'quick', ext: { 0: [8, 12] }, stories: 2 });
  await pick(page, '[data-path="houseTab"][data-value="walls"]');
  for (const [lv, t] of [['lower', 'patio'], ['upper', 'window'], ['main', 'window']]) { await pick(page, `[data-action="opening-level-add"][data-value="${lv}"]`); await pick(page, `[data-action="opening-add"][data-value="${t}"]`); }
  const q = await intent(page); assert.deepEqual(q.openings.map(o => o.level || 'main'), ['main', 'lower', 'upper', 'main']);
  assert.deepEqual(await statuses(page), ['ok', 'ok', 'ok', 'ok']);
  assert.equal(await deckSig(page), deck0, 'the deck is unchanged');
  // a lower-level opening that would run into the deck framing is refused with a reason
  await pick(page, '[data-action="opening-prev"]'); await pick(page, '[data-action="opening-prev"]'); // the lower patio
  await fill(page, 'input[data-opening-field="height"]', '8 4');
  assert.ok((await intent(page)).openings.find(o => o.level === 'lower').height < 8.2, 'not made taller than the lower level allows');
  await page.locator('#mode3d').click(); await settle(page);
  assert.deepEqual(errors, []);
});

test('Full House Outline: L-shape with a hip roof, a window on the wing, colors; 2D/3D; save and reopen', async () => {
  const { page, errors } = await h.newPage();
  await openDesign(page, D); await step(page, 1); const deck0 = await deckSig(page);
  await pick(page, '[data-path="houseTab"][data-value="shape"]');
  await pick(page, '[data-action="house-mode"][data-value="full"]');
  await pick(page, '[data-action="house-shape"][data-value="L-right"]');
  await pick(page, '[data-action="roof-type"][data-value="hip"]'); await pick(page, '[data-action="roof-pitch"][data-value="8"]');
  const hs = (await intent(page)).house; assert.equal(hs.mode, 'full'); assert.equal(hs.shape, 'L-right'); assert.deepEqual(hs.roof, { type: 'hip', pitch: 8, overhang: 1 });
  assert.ok(hs.ext[0][1] >= 14, 'the wing starts past the deck');
  const al = await page.evaluate(() => { const C = window.DeckCore; return C.make(C.sanitize(structuredClone(window.AOSDeckStudioTest.intent()))).alerts.map(a => a.code).filter(c => /^house-/.test(c || '')); });
  assert.deepEqual(al, []);
  await pick(page, '[data-path="houseTab"][data-value="look"]');
  await pick(page, '[data-path="house.trim"][data-value="Black"]'); await pick(page, '[data-path="house.roofColor"][data-value="Weathered Wood"]');
  await pick(page, '[data-path="houseTab"][data-value="walls"]');
  const wf = await page.evaluate(() => [...document.querySelectorAll('#stepContent [data-action="opening-wall"]')].find(b => /Wing front/.test(b.textContent))?.dataset.value);
  assert.ok(wf !== undefined, 'outline walls are offered by name');
  await pick(page, `[data-action="opening-wall"][data-value="${wf}"]`); await pick(page, '[data-action="opening-add"][data-value="window"]');
  const q = await intent(page); assert.equal(q.openings.at(-1).wall, 'wing-front');
  assert.ok((await statuses(page)).every(s => s === 'ok'));
  assert.equal(await deckSig(page), deck0, 'the deck is unchanged');
  const parts = await page.evaluate(() => { const C = window.DeckCore, m = C.make(C.sanitize(structuredClone(window.AOSDeckStudioTest.intent()))); return { roof: m.parts.filter(p => p.kind === 'house-roof' && p.mesh).length, trim: m.parts.find(p => p.kind === 'house-trim')?.color, roofColor: m.parts.find(p => p.kind === 'house-roof')?.color }; });
  assert.ok(parts.roof > 0); assert.equal(parts.trim, '#2b2d30'); assert.equal(parts.roofColor, '#6e6256');
  await page.locator('#mode2d').click(); await settle(page); await page.locator('#mode3d').click(); await settle(page);
  await page.locator('#cameraNightBtn').click(); await settle(page); await page.locator('#cameraNightBtn').click(); await settle(page);
  const before = await intent(page); const file = await saveFile(page); const r = await reopen(h, file.file);
  const after = await intent(r.page); assert.deepEqual(after.house, before.house); assert.deepEqual(after.openings, before.openings);
  assert.deepEqual(errors, []);
});
