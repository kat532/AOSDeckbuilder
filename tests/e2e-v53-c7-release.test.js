'use strict';
// V5.3 C7 release fixes (owner "Final C7 Repair Authorization", 12 Nov 2026), in the app:
//   B1 concept decking names (no manufacturer), legacy selections kept and marked internally;
//   B2 Westbury Tuscany C10 / Fine Texture names, stored values and railing geometry unchanged;
//   B4 internal confirmation before a customer PDF or concept file when warnings are open, concept-only 3D image
//      when the framing is not valid, streamlined flow for clean designs;
//   S1 stair warnings on the Stairs step; S2 one-time framing-recalculated notice and planner version in saves;
//   S3 one 3D refit when a staircase is added, gains a landing/turn or gets much longer; none while orbiting.
const test = require('node:test');
const { execFileSync } = require('child_process');
const { pathToFileURL } = require('url');
const H = require('./c6-helpers');
const { assert, fs, os, path, ROOT, SHOTS, ALL, VIEWPORTS, openDesign, step, intent, settle, saveFile, model } = H;
const L = require('./c7-release');
const h = H.harness(test);

const R = { shape: 'rectangle', width: 20, depth: 14, houseEdges: [0], railEdges: [1, 2, 3] };
const S = (o) => ({ id: 's', edge: 2, width: 3, offset: 0, rails: { left: true, right: true }, ...o });
const owner = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'owner-irregular-deck.json'), 'utf8')).design;
const FLARED = require('./c7-irregular-shapes')(owner)['flared 22.5° sides'];
const rf = (page) => page.evaluate(() => window.AOSDeckStudioTest.releaseFixes());
const panel = (page) => page.locator('#stepContent').innerText();
// B1 as clarified by the owner (4 Dec 2026): real manufacturer names are allowed inside the product-selection
// interface (the catalog picker, [data-catalog]) and once a verified product is selected. The concept selection
// itself must never present a concept color as a manufacturer product, so the rest of the step is checked.
const conceptText = (page) => page.evaluate(() => { const c = document.getElementById('stepContent').cloneNode(true); c.querySelectorAll('[data-catalog]').forEach((n) => n.remove()); return c.textContent; });
const stepBtn = (page, name) => page.locator('#stepdots [data-step]', { hasText: name }).first();
const R1_HTML = path.join(os.tmpdir(), `aos-rf-r1-${process.pid}.html`), R1_APP = pathToFileURL(R1_HTML).href;
test.before(() => fs.writeFileSync(R1_HTML, execFileSync('git', ['show', '01f16df:index.html'], { cwd: ROOT })));
test.after(() => fs.rmSync(R1_HTML, { force: true }));
async function pdfDoc(page) { await page.waitForFunction(() => !document.getElementById('pdfDownloadBtn').disabled, null, { timeout: 60000 }); return (await page.evaluate(() => window.AOSDeckStudioTest.pdf())).doc; }
const pdfAllText = (doc) => doc.pages.flatMap(p => p.texts).join('\n');
// Red "NOT BUILDABLE" members (#c62828) in a JPEG data URL, counted in the page.
async function redPixels(page, url) {
  return page.evaluate(async (u) => { const img = new Image(); await new Promise(r => { img.onload = r; img.src = u; }); const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 170 && d[i + 1] < 70 && d[i + 2] < 70) n++; return n; }, url);
}

// ---------------- B1 / B2 ----------------
test('B1/B2: Decking and Railing steps show concept decking and Westbury Tuscany C10 names; stored IDs are written unchanged', async () => {
  const { ctx, page, errors } = await h.newPage();
  await openDesign(page, { ...R, height: 5, staircases: [S({})] });
  await step(page, 4); let t = await panel(page);
  // Owner visual corrections C1 (4 Dec 2026): the concept preview controls are removed. A design saved with a concept color
  // (this fixture has no catalogDecking) shows that saved color by its approved concept name, marked as from an earlier version.
  assert.match(t, /Concept composite decking · Warm Brown/); assert.match(t, /saved concept color \(earlier version\)/i);
  assert.doesNotMatch(t, /Decking material \(concept\)|5 concept colors|Concept preview/i, 'no concept controls');
  assert.equal(await page.locator('#stepContent [data-path="decking"], #stepContent [data-path="collection"], #stepContent .concept-controls').count(), 0);
  assert.doesNotMatch(await conceptText(page), L.LEGACY_CUSTOMER_TEXT, 'no manufacturer or legacy product name outside the product picker');
  assert.match(t, /saved with a concept decking color from an earlier version/, 'the product picker is offered with nothing preselected');
  assert.equal(await page.locator('#stepContent [data-catalog="decking"] [data-catalog-brand]').count(), 5, 'brand names only inside the product picker');
  assert.equal(await page.locator('#stepContent [data-catalog="decking"] .cat-option.selected, #stepContent [data-catalog="decking"] .cat-chip.selected').count(), 0, 'no brand, collection or color preselected');
  let q = await intent(page); assert.equal(q.collection, 'TimberTech Terrain'); assert.equal(q.decking, 'Brown Oak', 'stored value unchanged'); assert.equal(q.catalogDecking, undefined);
  await page.screenshot({ path: path.join(SHOTS, 'rf-b1-decking-step.png') });
  await step(page, 5); await page.locator('#stepContent [data-path="railTab"][data-value="finish"]').click(); await page.waitForTimeout(150);
  // Railing system improvements (5 Dec 2026): the Railing style panel names the mapped catalog product (Westbury Tuscany C10
  // with the saved finish shown by its Westbury name) and saves a choice as a catalog railing; legacy stored values stay.
  t = await panel(page); assert.match(t, /Westbury Tuscany C10 · Black Fine Texture/); assert.match(t, /Railing style/i); assert.doesNotMatch(t, /Textured Black|Westbury Tuscany ·/);
  for (const [id, shown] of [['westbury--black-fine-texture', 'Black Fine Texture'], ['westbury--bronze-fine-texture', 'Bronze Fine Texture'], ['westbury--white-fine-texture', 'White Fine Texture']]) assert.match(await page.locator(`#stepContent [data-rail-finish="${id}"]`).innerText(), new RegExp(shown));
  const before = await page.evaluate(() => window.AOSDeckStudioTest.colors());
  await page.locator('#stepContent [data-rail-finish="westbury--bronze-fine-texture"]').click(); await settle(page);
  q = await intent(page); assert.equal(q.catalogRailing.finishId, 'westbury--bronze-fine-texture'); assert.equal(q.railStyle, 'Westbury Tuscany');
  assert.match(await panel(page), /Westbury Tuscany C10 · Bronze Fine Texture/);
  await page.screenshot({ path: path.join(SHOTS, 'rf-b2-railing-step.png') });
  const { data } = await saveFile(page);
  for (const [k, v] of [['collection', 'TimberTech Terrain'], ['decking', 'Brown Oak'], ['border', 'Stone Ash'], ['railStyle', 'Westbury Tuscany'], ['railColor', 'Textured Black']]) assert.equal(data.design[k], v, `saved ${k}`);
  assert.equal(data.design.catalogRailing.finishId, 'westbury--bronze-fine-texture', 'the railing choice is saved as the Westbury product');
  assert.equal(data.design.catalogDecking, undefined, 'no decking product written');
  // The railing layout is the engine's (tests/c7-release-fixes.test.js); the drawn railing follows the selected product.
  const after = await page.evaluate(() => window.AOSDeckStudioTest.colors());
  assert.notDeepEqual(after, before); assert.deepEqual(errors, []); await ctx.close();
});

test('B1/B2: customer Review, PDF and concept file use the approved names; Internal lists the legacy selections for confirmation', async () => {
  const { ctx, page, errors } = await h.newPage();
  const design = { ...ALL['rails-custom-finish'], collection: 'TimberTech Advanced PVC', decking: 'Sandy Birch', border: 'Rustic Elm' };
  await openDesign(page, design);
  await step(page, 7); const cust = await panel(page);
  assert.match(cust, /Concept PVC decking · Sand/); assert.match(cust, /Concept color · product confirmed by AOS/); assert.match(cust, /Westbury Tuscany C10 · /);
  assert.doesNotMatch(cust, L.LEGACY_CUSTOMER_TEXT, 'customer Review shows no manufacturer or legacy names');
  assert.doesNotMatch(cust, /Product confirmation|legacy/i, 'internal product notes are not in the customer view');
  await page.locator('#stepContent [data-path="reviewMode"][data-value="internal"]').click(); await page.waitForTimeout(150);
  const sec = await page.locator('#stepContent [data-section="product-confirmation"]').innerText();
  assert.match(sec, /Saved selection “TimberTech Advanced PVC · Sandy Birch” is a legacy name, not a verified product\/color; requires product confirmation/);
  assert.match(sec, /Saved selection “Rustic Elm” is a legacy name/);
  const fx = await rf(page), rails = fx.productConfirmation.filter(i => i.key === 'rail-finish');
  const used = new Set([design.railColor, ...Object.values(design.railOverrides || {}).map(o => o.railColor)]);
  assert.equal(rails.length > 0, [...used].some(c => c === 'Bronze' || c === 'White'), 'Bronze/White Fine Texture flagged for confirmation only when used');
  await page.screenshot({ path: path.join(SHOTS, 'rf-b1-review-internal-confirmation.png') });
  await page.locator('#stepContent [data-path="reviewMode"][data-value="customer"]').click(); await page.waitForTimeout(150);
  await page.locator('#stepContent [data-action="pdf-preview"]').click(); await L.throughPdfCheck(page);
  const doc = await pdfDoc(page), txt = pdfAllText(doc);
  assert.match(txt, /Concept PVC decking · Sand/); assert.match(txt, /Westbury Tuscany C10 · /); assert.doesNotMatch(txt, L.LEGACY_CUSTOMER_TEXT, 'PDF: no manufacturer or legacy names');
  assert.doesNotMatch(txt, /legacy|requires product confirmation|not yet verified/i, 'PDF: no internal product notes');
  assert.match(txt, /Preliminary design concept for discussion only/, 'disclaimer kept');
  await page.locator('#pdfCloseBtn').click();
  const [dl] = await Promise.all([page.waitForEvent('download'), (async () => { await page.locator('#stepContent [data-action="export-concept"]').click(); await L.throughPdfCheck(page); })()]);
  const f = path.join(os.tmpdir(), `rf-concept-${Date.now()}.html`); await dl.saveAs(f); const conceptHtml = fs.readFileSync(f, 'utf8').replace(/data:image\/[a-z]+;base64,[A-Za-z0-9+/=]+/g, '');
  assert.match(conceptHtml, /Concept PVC decking · Sand \(concept color; product confirmed by AOS\)/); assert.match(conceptHtml, /Westbury Tuscany C10 · /);
  assert.doesNotMatch(conceptHtml, L.LEGACY_CUSTOMER_TEXT, 'concept file: no manufacturer or legacy names');
  assert.deepEqual(errors, []); await ctx.close();
});

test('C1 owner correction: a new plan starts with no decking product — neutral surface and the "no product selected" message; nothing preselected', async () => {
  for (const vp of [undefined, H.VIEWPORTS.phone]) {
    const { ctx, page, errors } = await h.newPage(vp);
    await page.locator('#newPlanName').fill('C1 new plan'); await page.locator('[data-shape="rectangle"]').first().click(); await settle(page);
    let q = await intent(page); assert.deepEqual(q.catalogDecking, {}, 'no product chosen');
    assert.equal(await page.locator('#deckNote').isHidden(), false, 'viewport message present');
    assert.match(await page.locator('#deckNote').textContent(), /No decking product selected — choose a manufacturer, collection, and color\./);
    const c = await page.evaluate(() => window.AOSDeckStudioTest.colors());
    for (const k of ['field-board', 'picture-frame', 'fascia']) if (c.plan[k]) assert.deepEqual(c.plan[k].colors, ['#b5b0a7'], `${k}: neutral surface`);
    await step(page, 4); const t = await panel(page);
    assert.match(t, /No decking product selected — choose a manufacturer, collection, and color\./);
    assert.equal(await page.locator('#stepContent .concept-controls, #stepContent [data-path="decking"]').count(), 0, 'no concept controls');
    assert.equal(await page.locator('#stepContent [data-catalog="decking"] .selected').count(), 0, 'nothing preselected');
    assert.doesNotMatch(await conceptText(page), L.LEGACY_CUSTOMER_TEXT);
    await step(page, 7); const rv = await panel(page); assert.match(rv, /No decking product selected/); assert.doesNotMatch(rv, /Concept (composite|PVC) decking/);
    await page.locator('#stepContent [data-path="reviewMode"][data-value="internal"]').click(); await page.waitForTimeout(150);
    assert.match(await page.locator('#stepContent [data-section="product-confirmation"]').innerText(), /No decking product selected — choose a manufacturer, collection, and color\./);
    if (!vp) { // save/reopen through the desktop project menu
      const { data, file } = await saveFile(page); assert.deepEqual(data.design.catalogDecking, {}, 'saved as not selected');
      const r = await H.reopen(h, file); assert.deepEqual((await intent(r.page)).catalogDecking, {}, 'reopens as not selected');
      assert.deepEqual(r.errors, []); await r.ctx.close();
    }
    assert.deepEqual(errors, []); await ctx.close();
  }
});

test('B1/B2: a V5.0-era file with legacy names reopens with identical selections, shown with the approved names', async () => {
  const legacy = { application: 'AOS Deck Studio V5.0', version: '5.0', design: { shape: 'rectangle', width: 16, depth: 12, height: 4, houseEdges: [0], railEdges: [1, 2, 3], collection: 'TimberTech Advanced PVC', decking: 'Rustic Elm', border: 'Silver Maple', railStyle: 'Westbury Tuscany', railColor: 'White' } };
  const f = path.join(os.tmpdir(), `rf-legacy-${Date.now()}.json`); fs.writeFileSync(f, JSON.stringify(legacy));
  const r = await H.reopen(h, f); const q = await intent(r.page);
  for (const k of ['collection', 'decking', 'border', 'railStyle', 'railColor']) assert.equal(q[k], legacy.design[k], k);
  await step(r.page, 7); const t = await panel(r.page);
  assert.match(t, /Concept PVC decking · Dark Brown/); assert.match(t, /Single · Silver Gray/); assert.match(t, /Westbury Tuscany C10 · White Fine Texture/);
  await r.page.locator('#stepContent [data-path="reviewMode"][data-value="internal"]').click(); await r.page.waitForTimeout(150);
  assert.match(await r.page.locator('#stepContent [data-section="product-confirmation"]').innerText(), /White Fine Texture is an AOS stock finish; availability for this model and section type is not yet verified/);
  assert.deepEqual(r.errors, []); await r.ctx.close();
});

// ---------------- B4 ----------------
test('B4: a clean design keeps the streamlined PDF flow (no confirmation, normal finished 3D view)', async () => {
  const { ctx, page, errors } = await h.newPage();
  await openDesign(page, { ...R, height: 2.5, railEdges: [] }); await step(page, 7);
  assert.equal((await rf(page)).issues.total, 0);
  await page.locator('#stepContent [data-action="pdf-preview"]').click(); await page.waitForTimeout(200);
  assert.equal(await page.locator('#pdfConfirm').isVisible(), false); const doc = await pdfDoc(page);
  assert.equal(doc.conceptView, undefined); assert.equal(doc.images.view3d.audit.concept, false); assert.ok(doc.images.view3d.audit.structureShown > 0, 'finished view keeps the posts/beams under the deck');
  assert.match(pdfAllText(doc), /Finished 3D view of the proposed deck/);
  assert.deepEqual(errors, []); await ctx.close();
});

const B4_CASES = [
  ['stair span + handrail', { ...R, height: 7, staircases: [S({})] }, { stair: 1, handrail: 1 }],
  ['missing guards (deck edge and stair side)', { ...R, height: 5, railEdges: [1, 3], staircases: [S({ rails: { left: false, right: true } })] }, { guard: 2, handrail: 1, stair: 1 }],
  ['missing handrail only', { ...R, height: 2.5, railEdges: [], staircases: [S({ rails: { left: false, right: false } })] }, { handrail: 1 }],
  ['invalid fallback framing (red members)', FLARED, { framing: null }],
];
for (const [name, design, expect] of B4_CASES) {
  test(`B4: ${name} — internal confirmation lists the open warnings; Return goes back to review; nothing is dismissed`, async () => {
    const { ctx, page, errors } = await h.newPage();
    await openDesign(page, design); await step(page, 7);
    const fx = await rf(page), m = model(await intent(page)), warn = m.alerts.filter(a => a.level === 'warning');
    assert.equal(fx.issues.total, warn.length, 'every current warning is counted'); assert.ok(warn.length > 0);
    const types = Object.fromEntries(fx.issues.types.map(t => [t.key, t.count]));
    for (const [k, n] of Object.entries(expect)) n === null ? assert.ok(types[k] > 0, `${k} listed`) : assert.equal(types[k], n, `${k} count`);
    assert.equal(fx.issues.types.reduce((s, t) => s + t.count, 0), warn.length);
    // Request 1: Return to design review. No PDF is made; Review › Internal › Framing lists the items.
    await page.locator('#stepContent [data-action="pdf-preview"]').click(); await page.locator('#pdfConfirm').waitFor();
    const box = await page.locator('#pdfConfirm').innerText();
    assert.match(box, /AOS internal · not shown to the customer/i); assert.match(box, new RegExp(`${warn.length} unresolved design warning`));
    assert.match(box, /does not approve the design or clear these warnings/); assert.equal(await page.locator('#pdfPreview').isVisible(), false, 'nothing is generated before the choice');
    // C7 UX corrections: the confirmation lists every open warning under Fix in Design or AOS Production Review.
    assert.equal(fx.issues.fix.length + fx.issues.aos.length, warn.length, 'every warning in exactly one category');
    for (const i of [...fx.issues.fix, ...fx.issues.aos]) assert.ok(box.includes(`${i.title} — ${i.where}`), `listed: ${i.title}`);
    if (fx.issues.fix.length) assert.match(box, new RegExp(`Fix in Design \\(${fx.issues.fix.length}\\)`)); if (fx.issues.aos.length) assert.match(box, new RegExp(`AOS Production Review — Not Editable in Sales Designer \\(${fx.issues.aos.length}\\)`));
    if (name.startsWith('stair')) await page.screenshot({ path: path.join(SHOTS, 'rf-b4-confirmation-desktop.png') });
    await page.locator('#pdfConfirmBack').click(); await page.waitForTimeout(250);
    assert.equal(await page.locator('#pdfConfirm').isVisible(), false); assert.equal(await page.locator('#pdfPreview').isVisible(), false);
    assert.equal((await page.evaluate(() => window.AOSDeckStudioTest.pdf())).doc, null, 'no PDF document was built');
    assert.equal(await page.locator('#stepContent [data-section="review-items"]').count(), 1, 'back on Review › Internal › Framing with the open items');
    assert.equal((await model(await intent(page))).alerts.filter(a => a.level === 'warning').length, warn.length, 'warnings unchanged');
    // Request 2: asked again — acknowledgement is not remembered; Escape also returns. (Live beta 9aa2933: the
    // footer Finish opens the beta form, so the second PDF request also comes from Review › Preview customer PDF.)
    await page.locator('#stepContent [data-action="pdf-preview"]').click(); await page.locator('#pdfConfirm').waitFor(); await page.keyboard.press('Escape'); await page.waitForTimeout(150);
    assert.equal(await page.locator('#pdfConfirm').isVisible(), false); assert.equal(await page.locator('#pdfPreview').isVisible(), false);
    // Request 3: explicit Continue makes the preliminary concept PDF with no internal warning text.
    await page.locator('#stepContent [data-action="pdf-preview"]').click(); await page.locator('#pdfConfirm').waitFor(); await page.locator('#pdfConfirmGo').click();
    const doc = await pdfDoc(page), txt = pdfAllText(doc);
    assert.equal((await rf(page)).pdfConfirm.shown, 3, 'the check ran on every request');
    assert.doesNotMatch(txt, /Structural Review|NOT BUILDABLE|handrail|guard|warning|review required/i, 'no internal warning text in the customer PDF');
    assert.match(txt, /Preliminary design concept for discussion only/, 'disclaimer kept');
    const red = await redPixels(page, doc.images.view3d.url);
    if (name.startsWith('invalid')) {
      assert.ok(m.parts.some(p => p.structuralFault), 'this design has NOT BUILDABLE members');
      assert.equal(doc.conceptView, true); assert.deepEqual(doc.images.view3d.audit, { concept: true, faultedShown: 0, structureShown: 0 }, 'concept-only view: no framing and no red member drawn, nothing recolored');
      assert.match(txt, /Finished concept view; support structure not shown\. AOS designs and verifies it before construction\./);
      assert.equal(red, 0, 'no red member in the customer image');
      await page.screenshot({ path: path.join(SHOTS, 'rf-b4-pdf-concept-view.png') });
      // The editor's own view is restored: framing (with the red members) is still there for James.
      await page.locator('#pdfCloseBtn').click(); await step(page, 6);
      assert.ok((await page.evaluate(() => window.AOSDeckStudioTest.framingGeometry())).plan.some(b => b.red), 'Framing step still shows the red members');
      // Concept file: same check and the same concept-only image.
      await step(page, 7);
      const [dl] = await Promise.all([page.waitForEvent('download'), (async () => { await page.locator('#stepContent [data-action="export-concept"]').click(); await page.locator('#pdfConfirm').waitFor(); assert.match(await page.locator('#pdfConfirmGo').innerText(), /concept file/); await page.locator('#pdfConfirmGo').click(); })()]);
      await dl.path(); assert.deepEqual((await rf(page)).lastConceptExport, { concept: true, faultedShown: 0 });
    } else { assert.equal(doc.conceptView, undefined); assert.equal(doc.images.view3d.audit.concept, false); }
    assert.deepEqual(errors, []); await ctx.close();
  });
}

test('B4: the confirmation fits and works on phone and tablet', async () => {
  for (const [vp, size] of [['phone', VIEWPORTS.phone], ['tablet', VIEWPORTS.tablet]]) {
    const { ctx, page, errors, press } = await h.newPage(size);
    await openDesign(page, { ...R, height: 7, staircases: [S({})] }); await step(page, 7);
    const b = page.locator('#stepContent [data-action="pdf-preview"]'); await b.scrollIntoViewIfNeeded(); await press(b); await page.locator('#pdfConfirm').waitFor();
    for (const sel of ['#pdfConfirmBack', '#pdfConfirmGo']) { const r = await page.locator(sel).boundingBox(); assert.ok(r && r.x >= 0 && r.x + r.width <= size.width && r.y >= 0 && r.y + r.height <= size.height && r.height >= 36, `${vp}: ${sel} on screen and large enough`); }
    await page.screenshot({ path: path.join(SHOTS, `rf-b4-confirmation-${vp}.png`) });
    await press(page.locator('#pdfConfirmGo')); await pdfDoc(page);
    assert.deepEqual(errors, []); await ctx.close();
  }
});

// ---------------- S1 ----------------
test('S1: the Stairs step shows concise internal stair warnings; the 8 ft support rule is unchanged; none in the customer view', async () => {
  const { ctx, page, errors } = await h.newPage();
  const cases = [
    [7, {}, ['span', 'handrail', 'clearance'], 0],
    [4, { width: 4 }, ['handrail'], 0],
    [8, { width: 4 }, ['span', 'handrail'], 0],
    [8 + 1 / 12, { width: 4 }, ['handrail', 'supports'], 1],
    [5, { rails: { left: false, right: true } }, ['span', 'handrail', 'guard', 'clearance'], 0],
  ];
  for (const [ht, o, keys, supports] of cases) {
    await openDesign(page, { ...R, height: ht, staircases: [S(o)] });
    const m = model(await intent(page));
    assert.equal(m.parts.filter(p => p.kind === 'stair-stringer-support').length > 0, supports > 0, `${ht} ft: supports generated only above 8′0″`);
    await stepBtn(page, 'Stairs').click(); await page.waitForTimeout(250);
    const note = page.locator('#stepContent [data-note="stair-review"]');
    // C7 UX corrections: the same lines, now grouped as Fix in Design (guard, clearance) then AOS Production Review.
    assert.deepEqual((await note.locator('li').evaluateAll(l => l.map(x => x.dataset.item))).sort(), [...keys].sort(), `${ht} ft stair notes`);
    for (const k of keys) assert.equal(await note.locator(`li[data-item="${k}"] [data-action="fix-design"]`).count(), ['guard', 'clearance'].includes(k) ? 1 : 0, `${ht} ft ${k}: Fix button only where editable`);
    const t = await note.innerText();
    if (keys.includes('span')) assert.match(t, /Structural Review Required — stringer span/);
    if (keys.includes('handrail')) assert.match(t, /Required handrail not verified/);
    if (keys.includes('clearance')) assert.match(t, /Stair clearance requires review/);
    if (ht === 7) await page.screenshot({ path: path.join(SHOTS, 'rf-s1-stairs-step-warnings.png') });
    // Still in Framing and Review › Internal; not in the customer Review.
    await stepBtn(page, 'Framing').click(); await page.waitForTimeout(250);
    if (keys.includes('span')) assert.match(await panel(page), /stairs: Structural Review Required — stringer span/);
    await step(page, 7); const cust = await panel(page);
    assert.doesNotMatch(cust, /AOS internal|Structural Review|handrail|clearance requires/i);
    await page.locator('#stepContent [data-path="reviewMode"][data-value="internal"]').click(); await page.locator('#stepContent [data-path="reviewTab"][data-value="framing"]').click(); await page.waitForTimeout(150);
    const intl = await panel(page);
    if (keys.includes('span')) assert.match(intl, /Stair stringer span/); if (keys.includes('handrail')) assert.match(intl, /continuous graspable handrail/);
  }
  // Two stairs on different edges: each shows its own notes.
  await openDesign(page, { ...R, height: 5, staircases: [S({ id: 'a', offset: -4 }), S({ id: 'b', edge: 1, width: 4 })] });
  const notes = (await rf(page)).stairNotes; assert.equal(notes.length, 2); for (const n of notes) assert.deepEqual(n.map(x => x.key).slice(0, 2), ['span', 'handrail']);
  assert.deepEqual(errors, []); await ctx.close();
});

// ---------------- S2 ----------------
async function r1SavedFile(design) {
  const p = await h.newPage(); await p.page.goto(R1_APP); await p.page.waitForFunction(() => window.DeckCore && window.AOSDeckStudioTest);
  await openDesign(p.page, design); const out = await saveFile(p.page); await p.ctx.close(); return out;
}
const NOTICE = 'Framing recalculated using current AOS rules. Review the updated framing before construction planning.';
test('S2: new saves record the planner version; a file saved by this build reopens with no notice and the same design', async () => {
  const { ctx, page, errors } = await h.newPage();
  await openDesign(page, FLARED); const { file, data } = await saveFile(page);
  assert.equal(data.plannerVersion, 'aos-framing-5.3-c7'); assert.match(data.framingSignature, /^\d+:[0-9a-f]{8}$/);
  assert.equal(data.framingSignature, (await rf(page)).framingSignature); await ctx.close();
  const r = await H.reopen(h, file); assert.equal((await rf(r.page)).framingNotice, null); assert.equal(await r.page.locator('[data-note="framing-recalc"]').count(), 0);
  assert.deepEqual(await intent(r.page), JSON.parse(JSON.stringify(data.design)));
  assert.deepEqual(r.errors, []); assert.deepEqual(errors, []); await r.ctx.close();
});

test('S2: R1 files — unchanged framing shows nothing; recalculated framing shows the notice once; the design is never changed', async () => {
  // Rectangle with no stairs: the framing is the same in R1 and now.
  const same = await r1SavedFile({ ...R, height: 4 });
  let r = await H.reopen(h, same.file); assert.equal((await rf(r.page)).framingNotice, null, 'R1 file with the same framing: no notice');
  assert.deepEqual(await intent(r.page), JSON.parse(JSON.stringify(same.data.design))); await r.ctx.close();
  // Angled deck reframed by C7 and a 10 ft stair that now gets supports.
  for (const [label, design] of [['angled deck', FLARED], ['10 ft stair', { ...R, height: 10, staircases: [S({ width: 4 })] }]]) {
    const old = await r1SavedFile(design);
    r = await H.reopen(h, old.file);
    const n = r.page.locator('[data-note="framing-recalc"]'); assert.equal(await n.count(), 1, `${label}: notice shown`);
    assert.match(await n.innerText(), new RegExp(NOTICE.replace(/\./g, '\\.')));
    assert.deepEqual((await rf(r.page)).framingNotice, { unrecorded: false, savedVersion: null });
    const q = await intent(r.page);
    assert.deepEqual(q, JSON.parse(JSON.stringify(old.data.design)), `${label}: shape, dimensions, products, stairs, landings, railings and options preserved`);
    if (label === 'angled deck') await r.page.screenshot({ path: path.join(SHOTS, 'rf-s2-framing-notice.png') });
    // Visible across editing steps, hidden in the customer Review, dismissed with OK.
    await step(r.page, 4); assert.equal(await n.count(), 1); await step(r.page, 7); assert.equal(await n.count(), 0, 'not in the customer view');
    await r.page.locator('#stepContent [data-path="reviewMode"][data-value="internal"]').click(); await r.page.waitForTimeout(100); assert.equal(await n.count(), 1);
    await r.page.locator('[data-action="framing-notice-ok"]').click(); await r.page.waitForTimeout(100); assert.equal(await n.count(), 0);
    // The same file opened again in this browser: not repeated.
    await r.page.locator('#fileInput').setInputFiles(old.file); await settle(r.page);
    assert.equal((await rf(r.page)).framingNotice, null, `${label}: not shown again`); assert.deepEqual(r.errors, []); await r.ctx.close();
  }
});

test('S2: a browser project saved by R1 (no framing record) gets the notice once; re-saved by this build it records the planner version', async () => {
  const { ctx, page, errors } = await h.newPage();
  await page.goto(R1_APP); await page.waitForFunction(() => window.DeckCore && window.AOSDeckStudioTest);
  await openDesign(page, { ...ALL['b3-showcase'], project: 'R1 browser project' }); await page.waitForTimeout(1500);
  const rec = await page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('aosDeckStudio.projects.v1') || '{}')).find(r => r.name === 'R1 browser project'));
  assert.ok(rec && !rec.plannerVersion && !rec.framingSignature, 'the R1 record has no framing record');
  await page.goto(H.ROOT && pathToFileURL(path.join(ROOT, 'index.html')).href); await page.waitForFunction(() => window.DeckCore && window.AOSDeckStudioTest);
  await page.locator('#recentProjects .recent-item', { hasText: 'R1 browser project' }).click(); await settle(page);
  assert.deepEqual((await rf(page)).framingNotice, { unrecorded: true, savedVersion: null });
  assert.match(await page.locator('[data-note="framing-recalc"]').innerText(), /Saved before framing versions were recorded/);
  assert.deepEqual(await intent(page), JSON.parse(JSON.stringify(rec.design)), 'design reopened unchanged');
  const stored = await page.evaluate((id) => JSON.parse(localStorage.getItem('aosDeckStudio.projects.v1'))[id].design, rec.id);
  assert.deepEqual(stored, rec.design, 'opening does not rewrite the saved design');
  await page.reload(); await page.waitForFunction(() => window.DeckCore && window.AOSDeckStudioTest);
  await page.locator('#recentProjects .recent-item', { hasText: 'R1 browser project' }).click(); await settle(page);
  assert.equal((await rf(page)).framingNotice, null, 'not repeated when nothing changed');
  await page.locator('#saveBtn').click(); await page.waitForTimeout(600);
  const re = await page.evaluate((id) => JSON.parse(localStorage.getItem('aosDeckStudio.projects.v1'))[id], rec.id);
  assert.equal(re.plannerVersion, 'aos-framing-5.3-c7'); assert.equal(re.framingSignature, (await rf(page)).framingSignature); assert.deepEqual(re.design, rec.design);
  assert.deepEqual(errors, []); await ctx.close();
});

// ---------------- S3 ----------------
test('S3: 3D refits once when a stair is added, gains a landing/turn or much longer; never while orbiting', async () => {
  const { ctx, page, errors } = await h.newPage();
  const to3d = async () => { await page.locator('#mode3d').click(); await page.waitForTimeout(300); };
  const to2d = async () => { await page.locator('#mode2d').click(); await page.waitForTimeout(150); };
  for (const [label, ht, landing] of [['standard 4 ft', 4, null], ['8 ft', 8, null], ['10 ft', 10, null], ['10 ft turning landing', 10, 'left']]) {
    await openDesign(page, { ...R, height: ht }); await to3d(); const n0 = (await rf(page)).stairRefits;
    await to2d(); await stepBtn(page, 'Stairs').click(); await page.waitForTimeout(200);
    await page.locator('#stepContent [data-action="stair-add"]').first().click(); await settle(page);
    let fx = await rf(page); assert.equal(fx.stairRefits, n0 + 1, `${label}: one refit for the new stair`);
    if (landing) { await page.locator('#stepContent [data-action="stair-landing"]').first().click(); await settle(page);
      await page.locator(`#stepContent [data-action="stair-turn"][data-value="${landing}"]`).first().click(); await settle(page);
      assert.equal((await rf(page)).stairRefits, n0 + 3, `${label}: one refit for the landing and one for the turn`); }
    await to3d(); fx = await rf(page); assert.deepEqual(fx.stairsOnScreen, fx.stairsOnScreen.map(() => true), `${label}: every stair inside the 3D view`);
    await page.screenshot({ path: path.join(SHOTS, `rf-s3-3d-${label.replace(/\W+/g, '-')}.png`) });
  }
  // Multiple stairs: a second stair refits once and both stay in view.
  await openDesign(page, { ...R, height: 6, staircases: [S({})] }); const m0 = (await rf(page)).stairRefits;
  await stepBtn(page, 'Stairs').click(); await page.waitForTimeout(200); await page.locator('#stepContent [data-action="stair-add"]').first().click(); await settle(page);
  assert.equal((await rf(page)).stairRefits, m0 + 1); await to3d(); let fx = await rf(page); assert.equal(fx.stairsOnScreen.length, 2); assert.ok(fx.stairsOnScreen.every(Boolean), 'both stairs in view');
  // Orbit: the camera moves with the user and no refit happens; a later edit that does not add/lengthen a stair keeps the user's view.
  const box = await page.locator('#glCanvas').boundingBox(), cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const c0 = await page.evaluate(() => window.AOSDeckStudioTest.camera()), n1 = (await rf(page)).stairRefits;
  await page.mouse.move(cx, cy); await page.mouse.down(); for (let i = 1; i <= 6; i++) await page.mouse.move(cx + i * 25, cy + i * 6); await page.mouse.up(); await page.waitForTimeout(200);
  const c1 = await page.evaluate(() => window.AOSDeckStudioTest.camera());
  assert.ok(Math.abs(c1.az - c0.az) > 0.05, 'the user orbit moved the camera'); assert.equal((await rf(page)).stairRefits, n1, 'no refit while orbiting');
  await to2d(); await stepBtn(page, 'Stairs').click(); await page.waitForTimeout(150);
  const w = page.locator('#stepContent input[data-stair-field="width"]'); await w.fill('3′ 6″'); await w.dispatchEvent('change'); await settle(page);
  await to3d(); const c2 = await page.evaluate(() => window.AOSDeckStudioTest.camera());
  assert.equal((await rf(page)).stairRefits, n1, 'a width change does not refit'); assert.deepEqual([c2.az, c2.el, c2.radius], [c1.az, c1.el, c1.radius], 'user camera kept');
  // Framing-only mode and the under-deck camera still work after a refit.
  await page.locator('#structureToggle').click(); await page.waitForTimeout(300);
  assert.equal((await page.evaluate(() => window.AOSDeckStudioTest.camera())).showStructure, true); assert.ok((await page.evaluate(() => window.AOSDeckStudioTest.framingView())).view3d.joist > 0);
  await page.locator('#structureToggle').click(); await page.waitForTimeout(200);
  assert.deepEqual(errors, []); await ctx.close();
});
