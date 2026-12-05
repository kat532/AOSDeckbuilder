'use strict';
// Railing selection improvements (owner, 5 Dec 2026): a visual railing picker for consultations.
//  - three featured systems + "Other systems" (every other supported family); Westbury codes that differ only by
//    square/round balusters (or mesh opening) are ONE design with a simple option, only where Westbury offers it;
//  - every design, option and color James can pick changes the 3D railing (or is labeled approximate);
//  - whole-deck and per-edge/per-stair choices stay independent; saved model IDs reopen on the right design.
const test = require('node:test');
const { assert, ALL, harness, openDesign, step, intent, settle, saveFile, reopen } = require('./c6-helpers');

const h = harness(test);
const railTarget = async (page, v) => { const sel = `#stepContent [data-action="rail-target"][data-edge="${v}"]`; if (!(await page.locator(sel).count())) await page.locator('#stepContent [data-action="rail-target-menu"]').click(); await page.locator(sel).click(); };
const pick = async (page, sel) => { const l = page.locator(sel); assert.equal(await l.count(), 1, sel); await l.click(); await settle(page); };
const styleTab = async (page) => { await step(page, 5); await pick(page, '[data-path="railTab"][data-value="finish"]'); };
// The railing exactly as the 3D view builds it in the app (product hook installed), per kind, with colors.
const rail3d = (page) => page.evaluate(() => { const C = window.DeckCore, m = C.make(C.sanitize(structuredClone(window.AOSDeckStudioTest.intent())));
  return JSON.stringify(m.parts.filter((p) => p.group === 'rail').map(({ id, ...p }) => p)); });
const kinds = async (page) => { const c = {}; for (const p of JSON.parse(await rail3d(page))) c[p.kind] = (c[p.kind] || 0) + 1; return c; };
const sel = async (page) => { const r = (await intent(page)).catalogRailing; return r && [r.systemId, r.modelId, r.finishId].join(' '); };

test('railing selection: featured systems + Other systems; Riviera shows 6 designs (not 12) with Square/Round; options only where Westbury offers them', async () => {
  const { page, errors } = await h.newPage();
  await openDesign(page, ALL['multi-stair']);
  await styleTab(page);
  assert.deepEqual(await page.locator('[data-rail-brand]').evaluateAll((l) => l.map((b) => b.dataset.railBrand)), ['westbury', 'rdi-railing', 'aos-wood-railing'], 'brand cards');
  assert.equal(await page.locator('[data-rail-brand="westbury"].selected').count(), 1, 'AOS default selected');
  assert.equal(await page.locator('[data-rail-system]').count(), 0, 'collections stay collapsed (current one summarized) until asked for');
  assert.match(await page.locator('[data-action="rail-more"]').innerText(), /Tuscany/);
  // Tuscany: one design, Square/Round option (C10/C101).
  assert.equal(await page.locator('[data-rail-design]').count(), 0);
  assert.deepEqual(await page.locator('[data-rail-model]').evaluateAll((l) => l.map((b) => b.dataset.railModel)), ['westbury-tuscany--c10', 'westbury-tuscany--c101']);
  await pick(page, '[data-action="rail-more"]');
  const others = await page.locator('[data-rail-system]').evaluateAll((l) => l.map((b) => [b.dataset.railSystem, b.disabled]));
  assert.deepEqual(others.map((x) => x[0]).sort(), ['westbury-bella-cavo', 'westbury-montego', 'westbury-riviera', 'westbury-sorrento', 'westbury-tuscany', 'westbury-veranda', 'westbury-verticable'], 'every Westbury collection, organized under Westbury');
  assert.deepEqual(others.find((x) => x[0] === 'westbury-montego'), ['westbury-montego', true], 'Montego listed but held (owner W04)');
  await pick(page, '[data-rail-system="westbury-riviera"]');
  assert.deepEqual(await page.locator('[data-rail-design]').evaluateAll((l) => l.map((b) => b.dataset.railDesign)), ['riviera', 'riviera-r', 'riviera-i', 'riviera-ii', 'riviera-iii', 'riviera-iv']);
  assert.equal(await page.locator('[data-rail-model]').count(), 2, 'Square / Round');
  // Families without interchangeable balusters show no Square/Round option.
  for (const s of ['westbury-verticable', 'westbury-bella-cavo', 'westbury-veranda']) {
    await pick(page, '[data-action="rail-more"]'); await pick(page, `[data-rail-system="${s}"]`);
    assert.equal(await page.locator('[data-rail-model]').count(), 0, `${s}: no Square/Round option`);
  }
  await pick(page, '[data-action="rail-more"]'); await pick(page, '[data-rail-system="westbury-sorrento"]');
  assert.deepEqual(await page.locator('[data-rail-model]').evaluateAll((l) => l.map((b) => b.innerText.split('\n')[0])), ['2-3/8 in. mesh', '3-5/8 in. mesh'], 'Sorrento: mesh opening option');
  assert.deepEqual(errors, []);
});

test('railing selection: every design, option and color picked in the panel changes the 3D railing', async () => {
  const { page, errors } = await h.newPage();
  await openDesign(page, ALL['multi-stair']);
  await styleTab(page);
  let prev = await rail3d(page);
  const changes = async (selector, what) => { await pick(page, selector); const now = await rail3d(page); assert.notEqual(now, prev, `${what}: the 3D railing changes`); prev = now; };
  await changes('[data-rail-model="westbury-tuscany--c101"]', 'Tuscany round balusters');
  await changes('[data-rail-finish="westbury--bronze-fine-texture"]', 'Tuscany bronze');
  assert.equal(await page.locator('[data-action="rail-two-tone"]').getAttribute('aria-expanded'), 'false');
  assert.match(await page.locator('[data-action="rail-all-colors"]').innerText(), /Show all 12 colors/);
  await pick(page, '[data-action="rail-two-tone"]');
  await changes('[data-rail-opt="postFinish|westbury--white-fine-texture"]', 'post color');
  await changes('[data-rail-opt="infillFinish|westbury--black-fine-texture"]', 'baluster color');
  assert.match(await page.locator('#stepContent').innerText(), /supplier verification required/i, 'separate baluster color flagged (owner 5 Dec 2026)');
  await pick(page, '[data-rail-opt="postFinish|same"]'); await pick(page, '[data-rail-opt="infillFinish|same"]'); prev = await rail3d(page);
  await pick(page, '[data-action="rail-more"]');
  await changes('[data-rail-system="westbury-riviera"]', 'Riviera');
  assert.match(await sel(page), /westbury-riviera--c301 /, 'round balusters carried over to Riviera');
  for (const d of ['riviera-r', 'riviera-i', 'riviera-ii', 'riviera-iii', 'riviera-iv', 'riviera']) await changes(`[data-rail-design="${d}"]`, d);
  await changes('[data-rail-model="westbury-riviera--c30"]', 'Riviera square');
  assert.ok((await kinds(page))['mid-rail'] > 5);
  await pick(page, '[data-rail-design="riviera-r"]'); assert.ok((await kinds(page))['rail-ring'] > 50, 'Riviera R rings'); prev = await rail3d(page);
  await pick(page, '[data-action="rail-more"]'); await changes('[data-rail-system="westbury-bella-cavo"]', 'Bella Cavo');
  await changes('[data-rail-design="westbury-bella-cavo--c91"]', 'Bella Cavo two-rail');
  assert.ok((await kinds(page))['bottom-rail'] > 5, 'C91 has a bottom rail');
  await changes('[data-rail-design="westbury-bella-cavo--c90"]', 'Bella Cavo one-rail');
  assert.equal((await kinds(page))['bottom-rail'] || 0, 0, 'C90: top rail only (Westbury)');
  await pick(page, '[data-action="rail-more"]'); await changes('[data-rail-system="westbury-sorrento"]', 'Sorrento');
  await changes('[data-rail-model="westbury-sorrento--c61"]', 'Sorrento 3-5/8 in. mesh');
  await changes('[data-rail-brand="rdi-railing"]', 'RDI Avalon');
  for (const d of ['rdi-avalon--square-balusters-2-to-3', 'rdi-avalon--cable-rail', 'rdi-avalon--horizontal-rod-matte-bla', 'rdi-avalon--square-balusters']) await changes(`[data-rail-design="${d}"]`, d);
  await changes('[data-rail-finish="rdi--white"]', 'Avalon white');
  await pick(page, '[data-action="rail-advanced"]'); await pick(page, '[data-rail-opt="topRail|pellinore"]');
  assert.equal((await intent(page)).catalogRailing.topRail, 'pellinore');
  assert.match(await page.locator('#stepContent').innerText(), /same approximate rail profile/, 'top rail profile: honestly approximate');
  await pick(page, '[data-action="rail-more"]'); await pick(page, '[data-rail-system="rdi-finyl-line"]'); await pick(page, '[data-rail-finish="rdi--white"]'); prev = await rail3d(page);
  for (const d of ['rdi-finyl-line--turned-balusters', 'rdi-finyl-line--chippendale-panel', 'rdi-finyl-line--freeport-panel', 'rdi-finyl-line--3x6-decorative-screen-pa', 'rdi-finyl-line--black-round-aluminum-bal']) await changes(`[data-rail-design="${d}"]`, d);
  await changes('[data-rail-brand="aos-wood-railing"]', 'AOS wood');
  await changes('[data-rail-opt="woodTop|std"]', 'standard top');
  await changes('[data-rail-opt="woodInfill|wood"]', '2x2 wood balusters');
  await pick(page, '[data-action="rail-advanced"]'); await changes('[data-rail-opt="balusterMount|between"]', 'between rails');
  await changes('[data-rail-opt="postTop|pyramid"]', 'pyramid caps');
  await changes('[data-rail-opt="postTop|flat"]', 'flat caps');
  await changes('[data-rail-finish="aos-wood--green-treated"]', 'green treated lumber');
  assert.deepEqual(errors, []);
});

test('railing selection: per-edge and per-stair picks change only that section; saved model IDs reopen on the right design and option', async () => {
  const { page, errors } = await h.newPage();
  await openDesign(page, ALL['multi-stair']);
  await styleTab(page);
  const q0 = await intent(page), [e1, e2] = q0.railEdges, st = q0.staircases[0].id;
  await railTarget(page, `${e1}`);
  await pick(page, '[data-action="rail-more"]'); await pick(page, '[data-rail-system="westbury-riviera"]');
  await pick(page, '[data-rail-design="riviera-iii"]'); await pick(page, '[data-rail-model="westbury-riviera--c331"]');
  await railTarget(page, `stair:${st}`);
  await pick(page, '[data-rail-brand="aos-wood-railing"]');
  const r = (await intent(page)).catalogRailing;
  assert.equal(r.systemId, 'westbury-tuscany', 'the whole-deck railing is unchanged');
  assert.equal(r.edges[e1].modelId, 'westbury-riviera--c331'); assert.equal(r.edges[e2], undefined, 'other edges untouched');
  assert.equal(r.stairs[st].systemId, 'aos-wood-railing');
  assert.deepEqual(Object.keys(r.stairs), [st]);
  const saved = await saveFile(page), re = await reopen(h, saved.file);
  assert.deepEqual((await intent(re.page)).catalogRailing, r, 'saved IDs unchanged');
  await styleTab(re.page); await railTarget(re.page, `${e1}`);
  assert.equal(await re.page.locator('[data-rail-design="riviera-iii"].selected').count(), 1, 'reopens on Riviera III');
  assert.equal(await re.page.locator('[data-rail-model="westbury-riviera--c331"].selected').count(), 1, 'with Round selected');
  assert.deepEqual(errors, []); assert.deepEqual(re.errors, []);
});

test('railing selection: compact section selector; tapping a stair badge or edge number on the plan picks that section; single-section editing is unmistakable', async () => {
  const { page, errors } = await h.newPage();
  await openDesign(page, ALL['multi-stair']);
  await styleTab(page);
  assert.equal(await page.locator('#stepContent [data-action="rail-target"]').count(), 0, 'no chip per edge and stair');
  assert.equal(await page.locator('#stepContent .rail-section-name').innerText(), 'All railings');
  const q = await intent(page), st = q.staircases[0];
  const pt = await page.evaluate((id) => { const C = window.DeckCore, i = window.AOSDeckStudioTest.intent(), k = i.staircases.findIndex((s) => s.id === id), g = C.make(C.sanitize(structuredClone(i))).geometry.stairs[k];
    return window.AOSDeckStudioTest.toScreen(g.base[0] + g.nn[0] * g.run * .55, g.base[1] + g.nn[1] * g.run * .55); }, st.id);
  await page.mouse.click(pt.x ?? pt[0], pt.y ?? pt[1]); await settle(page);
  assert.equal(await page.locator('#stepContent .rail-section-name').innerText(), 'Stair 1 only');
  assert.equal(await page.locator('#stepContent .rail-section.single').count(), 1);
  assert.match(await page.locator('#stepContent .rail-section-warn').innerText(), /apply only to Stair 1/);
  await pick(page, '[data-rail-brand="aos-wood-railing"]');
  const r = (await intent(page)).catalogRailing;
  assert.equal(r.systemId, 'westbury-tuscany'); assert.deepEqual(Object.keys(r.stairs), [st.id]); assert.deepEqual(r.edges, {});
  await pick(page, '[data-action="rail-target-all"]');
  assert.equal(await page.locator('#stepContent .rail-section-name').innerText(), 'All railings');
  assert.match(await page.locator('[data-action="rail-target-menu"]').innerText(), /1 custom section/);
  assert.deepEqual(errors, []);
});

test('railing selection: Tuscany C10 Heavy top rail (CCRR-0530) changes the post layout and takeoff; round C101 has no Heavy option', async () => {
  const { page, errors } = await h.newPage();
  await openDesign(page, ALL['multi-stair']);
  await styleTab(page);
  const posts = () => page.evaluate(() => { const C = window.DeckCore, m = C.make(C.sanitize(structuredClone(window.AOSDeckStudioTest.intent()))); return [m.counts.railPosts, m.counts.railSupports, m.materials.railing.longestClearFt]; });
  const before = await posts();
  await pick(page, '[data-rail-opt="topRail|heavy"]');
  assert.equal((await intent(page)).catalogRailing.topRail, 'heavy');
  const after = await posts();
  assert.ok(after[0] < before[0], `fewer posts with 8 ft heavy sections (${before[0]} → ${after[0]})`);
  assert.ok(after[2] > 6 && after[2] <= 8, 'longest clear span over 6 ft, within 8 ft'); assert.ok(after[1] > 0, 'railing supports for 7-8 ft sections');
  assert.match(await page.locator('#stepContent').innerText(), /CCRR-0530|Heavy top rail/);
  await pick(page, '[data-rail-model="westbury-tuscany--c101"]');
  assert.equal((await intent(page)).catalogRailing.topRail, undefined, 'heavy dropped for C101');
  assert.equal(await page.locator('[data-rail-opt="topRail|heavy"]').count(), 0, 'no Heavy option on C101');
  assert.deepEqual(await posts(), before, 'back to the 6 ft layout');
  assert.deepEqual(errors, []);
});

test('drink rail: Standard / Drink rail cards first; Drink shows only compatible collections, cap chips, the 3D board and the takeoff; never on stairs; per-section', async () => {
  const { page, errors } = await h.newPage();
  await openDesign(page, ALL['multi-stair']);
  await styleTab(page);
  assert.deepEqual(await page.locator('[data-rail-type]').evaluateAll((l) => l.map((b) => b.dataset.railType)), ['standard', 'drink']);
  assert.equal(await page.locator('[data-rail-type="standard"].selected').count(), 1, 'Standard rail by default');
  await pick(page, '[data-rail-type="drink"]');
  let r = (await intent(page)).catalogRailing; assert.equal(r.drinkRail, 'field', 'cap matches the decking by default'); assert.equal(r.systemId, 'westbury-tuscany');
  assert.ok((await kinds(page))['drink-rail-cap'] > 5, '3D drink rail board');
  await pick(page, '[data-action="rail-more"]');
  assert.deepEqual(await page.locator('[data-rail-system]').evaluateAll((l) => l.map((b) => b.dataset.railSystem).sort()), ['westbury-bella-cavo', 'westbury-riviera', 'westbury-tuscany', 'westbury-verticable'], 'only Westbury collections with a drink-rail adapter');
  assert.match(await page.locator('#stepContent').innerText(), /without a manufacturer drink-rail option/);
  await pick(page, '[data-rail-system="westbury-bella-cavo"]');
  assert.match(await page.locator('#stepContent').innerText(), /Supplier confirmation required/);
  await pick(page, '[data-rail-opt="drinkRail|frame"]'); assert.equal((await intent(page)).catalogRailing.drinkRail, 'frame');
  await pick(page, '[data-rail-brand="rdi-railing"]');
  r = (await intent(page)).catalogRailing; assert.deepEqual([r.systemId, r.finishId, r.drinkRail], ['rdi-avalon', 'rdi--matte-black', 'frame'], 'Avalon Oberon, Matte Black');
  assert.deepEqual(await page.locator('[data-rail-finish]').evaluateAll((l) => l.map((b) => b.dataset.railFinish)), ['rdi--matte-black'], 'Oberon finish only');
  await pick(page, '[data-rail-brand="aos-wood-railing"]');
  assert.equal(await page.locator('[data-rail-opt="woodTop|std"]').count(), 0, 'wood drink rail: T-top only');
  assert.equal(await page.locator('[data-rail-opt="drinkRail|lumber"]').count(), 1, '2x6 lumber cap option');
  // stairs: drink rail is not offered
  const st = (await intent(page)).staircases[0].id;
  await railTarget(page, `stair:${st}`);
  assert.equal(await page.locator('[data-rail-type="drink"]').isDisabled(), true, 'Drink rail disabled on a staircase');
  await pick(page, '[data-action="rail-target-all"]');
  await pick(page, '[data-rail-type="standard"]'); assert.equal((await intent(page)).catalogRailing.drinkRail, undefined);
  // per-section: one edge only
  const e = (await intent(page)).railEdges[0];
  await railTarget(page, String(e)); await pick(page, '[data-rail-type="drink"]');
  r = (await intent(page)).catalogRailing; assert.equal(r.drinkRail, undefined, 'whole deck stays standard'); assert.ok(r.edges[e].drinkRail, 'that edge is a drink rail');
  // review takeoff
  await step(page, 7); await pick(page, '[data-path="reviewMode"][data-value="internal"]');
  assert.match(await page.locator('#stepContent [data-row^="rail-drink"]').first().innerText(), /Drink rail[\s\S]*section/);
  assert.deepEqual(errors, []);
});
