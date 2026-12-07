'use strict';
// Step 8 Privacy & Screens (owner, 5-6 Dec 2026), in the browser. Optional step right after Railings with "Skip for now".
// No edge list: James taps a railing, a Privacy Rail section or a privacy divider in the 2D plan or the 3D view and the
// panel shows its settings. RDI Privacy Rail replaces a level railing (never stairs) after he confirms, and may be the guard
// within RDI's evaluation. Screen designs are one set of cards used both as Privacy Rail infill (3x6 + adapter kit) and in
// freestanding privacy dividers (RDI Horizontal Frame Kit: move, rotate, size by whole panels, collisions warned).
const test = require('node:test');
const { assert, harness, openDesign, step, intent, settle, saveFile, reopen } = require('./c6-helpers');

const h = harness(test);
// Privacy Screen Cleanup (owner, 6 Dec 2026): decorative screens are hidden from customers until verified. The tests for those
// options stay, running with every option on (test-only switch), so the options can come back without losing coverage.
const allOptions = async (page) => { await page.addInitScript(() => { window.__AOS_OFFER_ALL_PRIVACY = true; }); await page.reload(); await page.waitForFunction(() => window.DeckCore && window.AOSDeckStudioTest); };
const LOW = { shape: 'rectangle', width: 16, depth: 12, height: 2, houseEdges: [0], ledgerEdges: [0], railEdges: [1, 2, 3],
  staircases: [{ id: 's', edge: 2, width: 4, offset: 4, enabled: true, rails: { left: true, right: true } }] };
const pick = async (page, sel) => { const l = page.locator(`#stepContent ${sel}`); assert.equal(await l.count(), 1, sel); await l.click(); await settle(page); };
const kinds = (page) => page.evaluate(() => { const C = window.DeckCore, m = C.make(C.sanitize(structuredClone(window.AOSDeckStudioTest.intent()))), c = {};
  for (const p of m.parts) if (/^(privacy|screen)-|railing-post/.test(p.kind)) c[p.kind] = (c[p.kind] || 0) + 1; return c; });
const toScreen = (page, x, z) => page.evaluate(([a, b]) => window.AOSDeckStudioTest.toScreen(a, b), [x, z]);
const tapPlan = async (page, x, z) => { await page.mouse.click(...await toScreen(page, x, z)); await settle(page); };
const head = async (page) => (await page.locator('#stepContent .pv-head').count()) ? (await page.locator('#stepContent .pv-head').innerText()).replace(/\s+/g, ' ') : '';
const screenGeo = (page) => page.evaluate(() => { const C = window.DeckCore, m = C.make(C.sanitize(structuredClone(window.AOSDeckStudioTest.intent())));
  return (m.geometry.screens || []).map((g) => ({ id: g.id, c: g.c, angle: g.angle, W: g.W, ok: g.ok, placed: g.placed, problems: g.problems })); });

test('privacy step: after Railings, nothing selected or listed by default, Skip for now moves on to Accessories', async () => {
  const { page, errors } = await h.newPage();
  await openDesign(page, LOW);
  await step(page, 5); await page.locator('#nextBtn').click(); await settle(page);
  assert.equal(await page.locator('#stepTitle').innerText(), 'Privacy & Screens');
  assert.equal(await page.locator('#progressText').innerText(), 'Step 8 of 11');
  assert.equal((await intent(page)).privacy, undefined);
  assert.equal(await page.locator('#stepContent [data-action="privacy-edge"]').count(), 0, 'no edge list');
  assert.equal(await page.locator('#stepContent [data-action="privacy-divider-add"]').count(), 0, 'freestanding dividers are not offered for launch');
  await pick(page, '[data-action="privacy-skip"]');
  assert.equal(await page.locator('#stepTitle').innerText(), 'Accessories, Gates & Lighting'); // Step 9 follows since 6 Dec 2026
  assert.equal((await intent(page)).privacy, undefined, 'skipping adds nothing');
  assert.deepEqual(errors, []);
});

test('[all options on: hidden for launch, kept for later] Privacy Rail: tap an edge on the plan, confirm, choose height/infill/screen design and color; stairs refused; back to railing; save/reopen', async () => {
  const { page, errors } = await h.newPage(); await allOptions(page);
  await openDesign(page, LOW); await step(page, 9);
  const before = await kinds(page), railEdges = (await intent(page)).railEdges;
  await pick(page, '[data-action="privacy-add-mode"]');
  assert.match(await page.locator('#stepContent').innerText(), /Tap a level railing section/);
  await tapPlan(page, -6, 12);
  assert.match(await page.locator('#toast').innerText(), /stairs/i, 'stair edge refused in placement mode');
  await tapPlan(page, 8, 6);
  assert.match(await head(page), /Edge 2 .* Standard railing/);
  assert.equal((await intent(page)).privacy, undefined, 'nothing changes until an assembly is chosen (PS-Q03)');
  await pick(page, '[data-action="privacy-assembly"][data-value="half-42"]');
  assert.equal(await page.locator('#stepContent [data-action="privacy-edge-design"]').count(), 8, 'all eight designs shown');
  assert.equal(await page.locator('#stepContent .pv-needs-frame').count(), 4, '2x4-only designs say they need the Screen Frame');
  await pick(page, '[data-action="privacy-edge-design"][data-value="Sanibel"]');
  assert.equal(await page.locator('#stepContent [data-pv-panel-color]').count(), 1, 'Sanibel 3x6: Black only');
  await pick(page, '[data-pv-panel-color="Black"]');
  const r = (await intent(page)).privacy.rail[1];
  assert.deepEqual([r.configurationId, r.screenPanelId, r.screenColor], ['half-42-screen', 'rdi-screen--sanibel-3x6', 'Black']);
  assert.deepEqual((await intent(page)).railEdges, railEdges, 'railing selection kept');
  const k = await kinds(page); assert.ok(k['privacy-screen'] > 0); assert.ok(k['railing-post'] < before['railing-post']);
  const file = await saveFile(page), re = await reopen(h, file.file);
  assert.deepEqual((await intent(re.page)).privacy, (await intent(page)).privacy);
  await pick(page, '[data-action="privacy-edge-remove"]');
  assert.equal((await kinds(page))['railing-post'], before['railing-post'], 'standard railing restored');
  assert.deepEqual(errors, []); assert.deepEqual(re.errors, []);
});

test('[all options on: hidden for launch, kept for later] 3D view: tapping a railing selects its edge; tapping a privacy divider selects it', async () => {
  const { page, errors } = await h.newPage(); await allOptions(page);
  await openDesign(page, { ...LOW, height: 4 }); await step(page, 9);
  await pick(page, '[data-action="privacy-divider-add"]');
  await pick(page, '[data-action="pv-deselect"]');
  await page.locator('#mode3d').click(); await settle(page);
  const box = await page.locator('#glCanvas').boundingBox();
  const at = async (x, y, z) => { const p = await page.evaluate(([a, b, c]) => window.AOSDeckStudioTest.project3d(a, b, c), [x, y, z]); await page.mouse.click(box.x + p[0] * box.width, box.y + p[1] * box.height); await settle(page); };
  const [g] = await screenGeo(page);
  await at(g.c[0], 4 + 3.5, g.c[1]);
  assert.match(await head(page), /Privacy divider 1/);
  await pick(page, '[data-action="pv-deselect"]');
  await at(7.85, 4 + 2.6, 3.5);
  assert.match(await head(page), /Edge 2/);
  assert.deepEqual(errors, []);
});

test('[all options on: hidden for launch, kept for later] privacy divider: add (clear spot), one design card per pattern with size choice, drag, rotate, exact entry, collisions warned', async () => {
  const { page, errors } = await h.newPage(); await allOptions(page);
  await openDesign(page, { ...LOW, height: 4 }); await step(page, 9);
  await pick(page, '[data-action="privacy-divider-add"]');
  let [g] = await screenGeo(page);
  assert.ok(g.placed && g.ok, 'lands clear of railings and stairs');
  assert.equal(await page.locator('#stepContent [data-action="privacy-divider-design"]').count(), 8, 'eight designs, no duplicates per size');
  await pick(page, '[data-action="privacy-divider-design"][data-value="Sanibel"]');
  assert.equal(await page.locator('#stepContent [data-action="privacy-divider-size"]').count(), 2, 'Sanibel comes in 2x4 and 3x6');
  await pick(page, '[data-action="privacy-divider-size"][data-value="3x6"]');
  await pick(page, '[data-pv-screen-color="Black"]');
  let sc = (await intent(page)).privacy.screens[0];
  assert.deepEqual([sc.panelId, sc.color, sc.rows], ['rdi-screen--sanibel-3x6', 'Black', 2]);
  const from = await toScreen(page, ...g.c), to = await toScreen(page, 0, 6);
  await page.mouse.move(...from); await page.mouse.down(); await page.mouse.move(...to, { steps: 8 }); await page.mouse.up(); await settle(page);
  [g] = await screenGeo(page); assert.ok(Math.hypot(g.c[0], g.c[1] - 6) < .1, `moved to ${g.c}`);
  assert.match(await head(page), /Privacy divider 1/, 'still selected after the drag');
  await page.locator('#stepContent input[data-screen-field="angle"]').fill('0'); await page.locator('#stepContent input[data-screen-field="angle"]').press('Enter'); await settle(page);
  await pick(page, '[data-action="privacy-screen-runs"][data-value="2"]');
  [g] = await screenGeo(page); assert.ok(Math.abs(g.W - (2 * 68 + 6) / 12) < 1e-6, 'two whole 3x6 panels wide');
  await pick(page, '[data-action="privacy-screen-runs"][data-value="4"]');
  [g] = await screenGeo(page); assert.ok(Math.abs(g.W - (2 * 68 + 6) / 12) < 1e-6, 'four bays would leave the deck: refused');
  await pick(page, '[data-action="privacy-screen-rotate"][data-value="90"]');
  [g] = await screenGeo(page); assert.ok([90, 270].includes(Math.round(g.angle)));
  const before = g;
  await page.locator('#stepContent input[data-screen-field="x"]').fill('30 0'); await page.locator('#stepContent input[data-screen-field="x"]').press('Enter'); await settle(page);
  [g] = await screenGeo(page); assert.deepEqual(g.c, before.c, 'an off-deck position is refused');
  await pick(page, '[data-action="privacy-screen-runs"][data-value="1"]');
  [g] = await screenGeo(page);
  const f2 = await toScreen(page, ...g.c), t2 = await toScreen(page, -4, 10.4);
  await page.mouse.move(...f2); await page.mouse.down(); await page.mouse.move(...t2, { steps: 8 }); await page.mouse.up(); await settle(page);
  [g] = await screenGeo(page); assert.equal(g.ok, false); assert.match(g.problems.join(), /stairs/);
  await pick(page, '[data-action="privacy-screen-snap"]');
  [g] = await screenGeo(page); assert.equal(g.ok, true, String(g.problems));
  await pick(page, '[data-action="privacy-screen-duplicate"]');
  const both = await screenGeo(page); assert.equal(both.length, 2); assert.ok(both.every((x) => x.ok), JSON.stringify(both.map((x) => x.problems)));
  sc = (await intent(page)).privacy.screens[1]; assert.equal(sc.panelId, 'rdi-screen--sanibel-3x6', 'duplicate keeps the design');
  assert.deepEqual(errors, []);
});

test('[all options on: hidden for launch, kept for later] screen infill on a section: a 2x4-only design switches the section to the RDI Screen Frame (inside the guard railing); size, finish and height', async () => {
  const { page, errors } = await h.newPage(); await allOptions(page);
  await openDesign(page, { ...LOW, height: 4 }); await step(page, 9);
  await pick(page, '[data-action="privacy-add-mode"]');
  await tapPlan(page, 8, 6);
  await pick(page, '[data-action="privacy-assembly"][data-value="half-42"]');
  await pick(page, '[data-action="privacy-edge-design"][data-value="Morse"]');
  let r = (await intent(page)).privacy.rail[1];
  assert.deepEqual([r.assembly, r.panelId], ['frame', 'rdi-screen--morse-2x4']);
  assert.match(await page.locator('#toast').innerText(), /Screen Frame/);
  await pick(page, '[data-pv-frame-color="White"]');
  await pick(page, '[data-action="privacy-frame-rows"][data-value="2"]');
  await pick(page, '[data-action="privacy-edge-design"][data-value="Boardwalk"]');
  assert.equal(await page.locator('#stepContent [data-action="privacy-frame-size"]').count(), 2);
  await pick(page, '[data-action="privacy-frame-size"][data-value="3x6"]');
  r = (await intent(page)).privacy.rail[1];
  assert.deepEqual([r.panelId, r.color, r.rows], ['rdi-screen--boardwalk-3x6', 'White', 2]);
  const k = await kinds(page); assert.ok(k['screen-panel'] > 0); assert.ok(k['railing-post'] > 0, 'guard railing kept');
  await pick(page, '[data-action="privacy-assembly"][data-value="full"]');
  r = (await intent(page)).privacy.rail[1];
  assert.deepEqual([r.configurationId, r.screenPanelId], ['full-screen-top', 'rdi-screen--boardwalk-3x6']);
  assert.deepEqual(errors, []);
});

test('launch offering: Privacy Rail full 72 / half 42 / half 36 with vinyl boards only; no screen designs, Screen Frame or dividers', async () => {
  const { page, errors } = await h.newPage();
  await openDesign(page, { ...LOW, height: 9 }); await step(page, 9);
  assert.doesNotMatch(await page.locator('#stepContent').innerText(), /decorative screen/i);
  await pick(page, '[data-action="privacy-add-mode"]');
  await tapPlan(page, -6, 12); assert.match(await page.locator('#toast').innerText(), /stairs/i, 'stairs still refused');
  await tapPlan(page, 8, 6);
  const cards = await page.locator('#stepContent [data-action="privacy-assembly"]').evaluateAll(b => b.map(x => x.dataset.value));
  assert.deepEqual(cards, ['full', 'half-42', 'half-36'], 'three Privacy Rail heights; no Screen Frame');
  for (const [v, id] of [['half-42', 'half-42'], ['full', 'full-solid'], ['half-36', 'half-36']]) {
    await pick(page, `[data-action="privacy-assembly"][data-value="${v}"]`);
    assert.equal((await intent(page)).privacy.rail[1].configurationId, id);
    for (const sel of ['[data-action="privacy-edge-design"]', '[data-action="privacy-infill-type"]', '[data-pv-panel-color]', '[data-action="privacy-divider-add"]'])
      assert.equal(await page.locator(`#stepContent ${sel}`).count(), 0, `${v}: no ${sel}`);
    const k = await kinds(page); assert.ok(k['privacy-board'] > 0 && !k['privacy-screen'] && !k['screen-panel'], JSON.stringify(k));
  }
  // finishes stay: frame and infill board colors
  assert.ok(await page.locator('#stepContent [data-pv-frame]').count() > 1); assert.ok(await page.locator('#stepContent [data-pv-infill]').count() > 1);
  await page.locator('#stepContent [data-pv-infill]').nth(1).click(); await settle(page);
  // quantities shown match the drawing
  const q = await page.evaluate(() => { const C = window.DeckCore, m = C.make(C.sanitize(structuredClone(window.AOSDeckStudioTest.intent()))), r = m.materials.privacy.rail[0];
    return { posts: r.posts.end + r.posts.mid + r.posts.corner, drawn: m.parts.filter(p => p.kind === 'privacy-post').length, boards: r.infillBoards, drawnBoards: m.parts.filter(p => p.kind === 'privacy-board').length,
      flags: m.alerts.filter(a => a.code === 'privacy-unavailable').length }; });
  assert.deepEqual([q.posts, q.boards, q.flags], [q.drawn, q.drawnBoards, 0]);
  assert.match(await page.locator('#stepContent').innerText(), /\d+ posts · \d+ infill boards/);
  // 3D renders it; save/reopen keeps it; back to standard railing
  await page.locator('#mode3d').click(); await settle(page);
  const A = await intent(page), file = await saveFile(page), re = await reopen(h, file.file); assert.deepEqual((await intent(re.page)).privacy, A.privacy);
  await page.locator('#mode2d').click(); await settle(page);
  await pick(page, '[data-action="privacy-edge-remove"]'); assert.equal(Object.keys((await intent(page)).privacy?.rail || {}).length, 0);
  assert.deepEqual(errors, []); assert.deepEqual(re.errors, []);
});

test('saved project with hidden decorative options: opens unchanged, flagged; switched or removed only by choice', async () => {
  const { page, errors } = await h.newPage();
  const saved = { rail: { 1: { configurationId: 'half-42-screen', screenPanelId: 'rdi-screen--sanibel-3x6', screenColor: 'Black', frameFinishId: 'rdi-privacy--matte-black', infillFinishId: 'rdi-privacy-infill--white' },
    3: { assembly: 'frame', panelId: 'rdi-screen--morse-2x4', color: 'Black', rows: 3 } }, screens: [{ id: 'd1', cx: 0, cz: 5, angle: 0, panelId: 'rdi-screen--sprig-2x4', color: 'Black', rows: 2, runs: 1 }] };
  await openDesign(page, { ...LOW, height: 4, privacy: saved }); await step(page, 9);
  assert.deepEqual((await intent(page)).privacy, saved, 'opened exactly as saved');
  const k0 = await kinds(page); assert.ok(k0['privacy-screen'] > 0 && k0['screen-panel'] > 0, 'still drawn as saved');
  const txt = await page.locator('#stepContent').innerText();
  assert.ok((txt.match(/not offered/gi) || []).length >= 3, txt);
  // decorative Privacy Rail -> vinyl boards at the same height (only on a tap)
  await pick(page, '[data-action="privacy-edge"][data-edge="1"]');
  assert.match(await page.locator('#stepContent').innerText(), /Not offered right now/);
  await pick(page, '[data-action="privacy-infill-type"][data-value="boards"]');
  assert.equal((await intent(page)).privacy.rail[1].configurationId, 'half-42');
  await pick(page, '[data-action="pv-deselect"]');
  // Screen Frame -> a Privacy Rail height
  await pick(page, '[data-action="privacy-edge"][data-edge="3"]');
  assert.match(await page.locator('#stepContent').innerText(), /Not offered right now/);
  assert.equal(await page.locator('#stepContent [data-action="privacy-frame-rows"]').count(), 0, 'no editing of a hidden option');
  await pick(page, '[data-action="privacy-assembly"][data-value="half-42"]');
  const r3 = (await intent(page)).privacy.rail[3]; assert.deepEqual([r3.configurationId, r3.assembly, r3.screenPanelId], ['half-42', undefined, undefined]);
  await pick(page, '[data-action="pv-deselect"]');
  // freestanding divider -> remove
  await pick(page, '[data-action="privacy-divider-pick"][data-value="d1"]');
  assert.equal(await page.locator('#stepContent [data-action="privacy-divider-design"]').count(), 0);
  await pick(page, '[data-action="privacy-screen-remove"][data-value="d1"]');
  const m = await page.evaluate(() => { const C = window.DeckCore; return C.make(C.sanitize(structuredClone(window.AOSDeckStudioTest.intent()))).alerts.map(a => a.code); });
  assert.ok(!m.includes('privacy-unavailable'), 'flag cleared once everything is switched or removed');
  assert.deepEqual(errors, []);
});

test('saved project with a hidden option shows the flag on Review', async () => {
  const { page, errors } = await h.newPage();
  await openDesign(page, { ...LOW, height: 4, privacy: { rail: { 1: { configurationId: 'full-screen-top', screenPanelId: 'rdi-screen--optic-3x6', screenColor: 'Black' } } } });
  await step(page, 7); await settle(page); // Review & Present
  assert.doesNotMatch(await page.locator('#stepContent').innerText(), /Not offered right now/, 'the customer view shows no internal flags');
  await page.locator('#stepContent [data-path="reviewMode"][data-value="internal"]').click(); await settle(page);
  if (await page.locator('#stepContent [data-path="reviewTab"][data-value="framing"]').count()) { await page.locator('#stepContent [data-path="reviewTab"][data-value="framing"]').click(); await settle(page); }
  assert.match(await page.locator('#stepContent').innerText(), /Not offered right now: Privacy Rail with a decorative screen panel/);
  assert.deepEqual(errors, []);
});
