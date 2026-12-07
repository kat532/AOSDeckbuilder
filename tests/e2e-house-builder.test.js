'use strict';
// House Builder, simplified (owner, 6 Dec 2026): draw the house outline on the plan starting from the deck's house wall
// (auto-attached), close it, edit corners/walls on the plan, automatic gable roof with a ridge-direction choice, stories,
// doors/windows by floor on walls near the deck, colors; 2D/3D; save/reopen. The deck never changes.
const test = require('node:test');
const { assert, harness, openDesign, step, intent, settle, saveFile, reopen } = require('./c6-helpers');

const h = harness(test);
const D = { shape: 'rectangle', width: 16, depth: 12, height: 9, houseEdges: [0], ledgerEdges: [0], railEdges: [1, 2, 3], supportMode: 'ledger',
  staircases: [{ id: 's', edge: 2, width: 4, offset: 3, enabled: true, rails: { left: true, right: true } }], openings: [{ id: 'o1', type: 'patio', edge: 0, offset: -2, width: 6, height: 6.6667 }] };
const pick = async (page, sel) => { const l = page.locator(`#stepContent ${sel}`).first(); assert.ok(await l.count(), sel); await l.click(); await settle(page); };
const model = (page) => page.evaluate(() => { const C = window.DeckCore, m = C.make(C.sanitize(structuredClone(window.AOSDeckStudioTest.intent()))); return { st: m.geometry.openings.map(o => o.status), house: m.alerts.map(a => a.code).filter(c => /^house-/.test(c || '')), deck: m.parts.filter(p => p.group !== 'context' && p.group !== 'site').length + ':' + JSON.stringify(m.geometry.poly), ridges: m.geometry.houseModel?.ridges || null, roof: m.parts.filter(p => p.kind === 'house-roof').length }; });
const screenUV = (page, u, v) => page.evaluate(([u, v]) => { const C = window.DeckCore, q = C.sanitize(structuredClone(window.AOSDeckStudioTest.intent())), F = C.houseFrame(q, C.edges(C.polygon(q))), w = F.toW(u, v); return window.AOSDeckStudioTest.toScreen(w[0], w[1]); }, [u, v]);
const uvOutline = (page) => page.evaluate(() => { const C = window.DeckCore, q = window.AOSDeckStudioTest.intent(), F = C.houseFrame(q, C.edges(C.polygon(q))); return (q.house?.outline || []).map(p => F.toUV(p).map(x => +x.toFixed(2))); });
const tapUV = async (page, u, v) => { const p = await screenUV(page, u, v); await page.mouse.move(p[0], p[1]); await page.mouse.click(p[0], p[1]); await settle(page); };
const dragUV = async (page, a, b) => { const p = await screenUV(page, ...a), q = await screenUV(page, ...b); await page.mouse.move(...p); await page.mouse.down(); await page.mouse.move((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, { steps: 4 }); await page.mouse.move(...q, { steps: 4 }); await page.mouse.up(); await settle(page); };

test('no outline: the house is the wall behind the deck; stories and lower / main / upper openings still work', async () => {
  const { page, errors } = await h.newPage();
  await openDesign(page, D); await step(page, 1); const deck0 = (await model(page)).deck;
  await pick(page, '[data-path="houseTab"][data-value="shape"]');
  assert.equal(await page.locator('#stepContent [data-action="house-draw"]').count(), 1);
  for (const gone of ['house-mode', 'house-shape', 'roof-type', 'roof-pitch', 'roof-overhang']) assert.equal(await page.locator(`#stepContent [data-action="${gone}"]`).count(), 0, `${gone} removed`);
  assert.equal(await page.locator('#stepContent input[data-house-field], #stepContent input[data-house-ext]').count(), 0, 'no dimension fields');
  await pick(page, '[data-action="house-stories"][data-value="2"]');
  await pick(page, '[data-path="houseTab"][data-value="walls"]');
  for (const [lv, t] of [['lower', 'patio'], ['upper', 'window'], ['main', 'window']]) { await pick(page, `[data-action="opening-level-add"][data-value="${lv}"]`); await pick(page, `[data-action="opening-add"][data-value="${t}"]`); }
  const m = await model(page); assert.deepEqual(m.st, ['ok', 'ok', 'ok', 'ok']); assert.equal(m.deck, deck0);
  assert.deepEqual(errors, []);
});

test('draw the house from the deck wall, close it, edit it on the plan, choose the ridge; openings near the deck; save/reopen', async () => {
  const { page, errors } = await h.newPage();
  await openDesign(page, D); await step(page, 1); const deck0 = (await model(page)).deck;
  await pick(page, '[data-path="houseTab"][data-value="shape"]'); await pick(page, '[data-action="house-draw"]');
  assert.match(await page.locator('#stepContent').innerText(), /house edge of the deck is already in place/i);
  // continue along the deck wall line past the deck (snaps onto the line), around the back, a wing toward the yard, close
  for (const [u, v] of [[16.3, .3], [16, 28.3], [-22.4, 28], [-22, -11.8], [-12, -12], [-12, .2]]) await tapUV(page, u, v);
  await tapUV(page, -8, 0); // the first corner closes it
  let q = await intent(page); assert.equal(q.house.mode, 'full'); assert.equal(q.house.outline.length, 6);
  assert.deepEqual(await uvOutline(page), [[16.5, 0], [16.5, 28.5], [-22.5, 28.5], [-22.5, -12], [-12, -12], [-12, 0]], 'snapped square, on the deck wall line, 6 in. grid');
  let m = await model(page); assert.deepEqual(m.house, []); assert.equal(m.deck, deck0, 'the deck is unchanged'); assert.equal(m.ridges.length, 2); assert.ok(m.roof > 0);
  // corner drag keeps the walls square: the back wall moves as a whole
  await dragUV(page, [16.5, 28.5], [16.5, 32.5]);
  assert.deepEqual((await uvOutline(page)).slice(1, 3), [[16.5, 32.5], [-22.5, 32.5]]);
  // a wall drag moves the whole wall
  await dragUV(page, [-22.5, 10], [-24.5, 10]);
  assert.deepEqual((await uvOutline(page)).slice(2, 4), [[-24.5, 32.5], [-24.5, -12]]);
  // an edit that would cover the deck / pull the house off it is refused and nothing changes
  const before = JSON.stringify((await intent(page)).house);
  await dragUV(page, [16.5, 0], [16.5, -8]);
  assert.equal(JSON.stringify((await intent(page)).house), before);
  // ridge direction
  await pick(page, '[data-action="roof-ridge"][data-value="across"]'); assert.equal((await intent(page)).house.ridge, 'across');
  // doors/windows only on walls on, touching or near the deck
  await pick(page, '[data-path="houseTab"][data-value="walls"]');
  const walls = await page.evaluate(() => [...document.querySelectorAll('#stepContent [data-action="opening-wall"]')].map(b => b.textContent));
  assert.ok(walls.includes('Deck wall') && !walls.some(w => /^Back wall/.test(w)), walls.join(' | '));
  await pick(page, '[data-action="opening-level-add"][data-value="lower"]'); await pick(page, '[data-action="opening-add"][data-value="patio"]');
  q = await intent(page); assert.equal(q.openings.at(-1).edge, 0, 'added to the deck wall by default'); assert.equal(q.openings.at(-1).level, 'lower');
  // the wing wall beside the deck faces it (offered); the wing's front, 4 ft off to the side, does not (not offered)
  const offered = await page.evaluate(() => [...document.querySelectorAll('#stepContent [data-action="opening-wall"]')].map(b => [b.textContent, b.dataset.value]));
  assert.ok(!offered.some(([t]) => /^Front wall/.test(t)), offered.join(' | '));
  const fw = offered.find(([t]) => !/^Deck wall/.test(t))?.[1]; assert.ok(fw !== undefined, offered.join(' | '));
  await pick(page, '[data-action="opening-level-add"][data-value="main"]'); await pick(page, `[data-action="opening-wall"][data-value="${fw}"]`); await pick(page, '[data-action="opening-add"][data-value="window"]');
  q = await intent(page); assert.ok(Array.isArray(q.openings.at(-1).at), 'placed on a drawn wall by position');
  m = await model(page); assert.ok(m.st.every(s => s === 'ok')); assert.equal(m.deck, deck0);
  await page.locator('#mode3d').click(); await settle(page); await page.locator('#cameraNightBtn').click(); await settle(page); await page.locator('#cameraNightBtn').click(); await settle(page);
  const A = await intent(page); const file = await saveFile(page); const r = await reopen(h, file.file); const B = await intent(r.page);
  assert.deepEqual(B.house, A.house); assert.deepEqual(B.openings, A.openings);
  assert.deepEqual(errors, []);
});
