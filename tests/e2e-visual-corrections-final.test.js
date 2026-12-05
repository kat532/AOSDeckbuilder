'use strict';
// Final overhang & fascia corrections (5 Dec 2026), in the app: the selected collection's 12 in. fascia is drawn with its
// manufacturer thickness; 2D and 3D agree on main decks and landings; the internal review lists the fascia takeoff; decks
// without a picture frame report no overhang; saved product selections are preserved through save and reopen.
const test = require('node:test');
const H = require('./c6-helpers');
const { assert, ALL, openDesign, step, intent, colors, saveFile, reopen } = H;
const h = H.harness(test);
const V = '2026-11-11.1';
const TREX = { libraryVersion: V, brandId: 'trex', lineId: 'trex-transcend', colorId: 'trex-transcend--spiced-rum', frameColorId: 'trex-transcend--tiki-torch' };
const inApp = (page) => page.evaluate(() => { const q = window.AOSDeckStudioTest.intent(), m = window.DeckCore.make(window.DeckCore.sanitize(q)); return { fascia: m.materials.fascia, parts: m.parts.filter(p => /fascia|landing-(board|frame)/.test(p.kind)).map(p => ({ kind: p.kind, h: p.h, y: p.y, footprint: p.footprint })), edges: m.geometry.edges, H: m.intent.height }; });
const materials = async (page) => {
  await step(page, 7);
  await page.locator('#stepContent [data-path="reviewMode"][data-value="internal"]').click(); await page.waitForTimeout(150);
  await page.locator('#stepContent [data-path="reviewTab"][data-value="materials"]').click(); await page.waitForTimeout(150);
  return page.locator('#stepContent').innerText();
};

test('final: picture-framed deck and landing with a Trex product — 12 in. Trex fascia (11-3/8 x 0.56 in.), 2D = 3D, review takeoff, save/reopen keeps the product', async () => {
  const { ctx, page, errors } = await h.newPage();
  await openDesign(page, { ...ALL['b3-showcase'], catalogDecking: TREX });
  const m = await inApp(page);
  assert.equal(m.fascia.profile.id, 'trex-fascia-1x12'); assert.equal(m.fascia.profile.actualWidthIn, 11.375); assert.equal(m.fascia.profile.actualThicknessIn, .56);
  assert.ok(m.fascia.landingLF > 0 && m.fascia.deckLF > 0);
  assert.ok(m.parts.filter(p => p.kind === 'fascia').every(p => p.y + p.h / 2 <= m.H - 1 / 12), 'deck fascia beneath the framed decking');
  await page.locator('#mode3d').first().click(); await page.waitForTimeout(500);
  const c = await colors(page);
  for (const k of ['fascia', 'landing-board', 'landing-frame', 'field-board', 'picture-frame']) if (c.plan[k]) assert.deepEqual(c.view3d[k], c.plan[k], `${k}: 3D = 2D`);
  const t = await materials(page);
  assert.match(t, /Fascia/); assert.match(t, /11\.375 in\. x 0\.56 in\. manufacturer fascia/); assert.match(t, /1\.5 in\. picture-frame overhang past the rim face/); assert.match(t, /Landing fascia \(included\)/);
  const I = await intent(page); const { file } = await saveFile(page);
  const r = await reopen(h, file);
  assert.deepEqual(await r.page.evaluate(() => window.AOSDeckStudioTest.intent().catalogDecking), I.catalogDecking, 'product selection preserved');
  assert.deepEqual([...errors, ...r.errors], []); await ctx.close(); await r.ctx.close();
});

test('final: a deck without a picture frame — no overhang, nominal 1x12 fascia directly beneath the decking, review says so', async () => {
  const { ctx, page, errors } = await h.newPage();
  await openDesign(page, ALL['no-border']);
  const m = await inApp(page);
  assert.equal(m.fascia.profile.id, 'nominal-1x12');
  assert.match(m.fascia.overhang, /^none/);
  for (const p of m.parts.filter(x => x.kind === 'fascia')) assert.ok(p.y + p.h / 2 <= m.H - 1 / 12 && p.y + p.h / 2 > m.H - 1 / 12 - .01, 'fascia directly beneath the decking');
  const t = await materials(page);
  assert.match(t, /none: no picture frame, decking flush with the rim face/); assert.match(t, /Nominal 1x12 \(3\/4 x 11-1\/4 in\.\)/);
  assert.deepEqual(errors, []); await ctx.close();
});
