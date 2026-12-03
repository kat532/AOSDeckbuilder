'use strict';
// Internal beta (owner, 16 Nov 2026): Finish Beta Test in Review & Present saves the complete design and the
// tester's feedback in ONE JSON file that reopens in Deck Studio exactly; feedback stays internal.
const test = require('node:test');
const H = require('./c6-helpers');
const { assert, fs, os, path, VIEWPORTS, openDesign, step, intent, settle, model } = H;
const { throughPdfCheck } = require('./c7-release');
const h = H.harness(test);

const DESIGN = { ...H.ALL['b3-showcase'], project: 'Beta Smith deck' };
async function download(page, act) { const [d] = await Promise.all([page.waitForEvent('download'), act()]); const f = path.join(os.tmpdir(), `beta-${Date.now()}-${d.suggestedFilename()}`); await d.saveAs(f); return { file: f, name: d.suggestedFilename(), data: JSON.parse(fs.readFileSync(f, 'utf8')) }; }

test('Finish Beta Test: visible in Review; compact form with project filled in; checks; one file with design + feedback; clear confirmation', async () => {
  const { ctx, page, errors } = await h.newPage();
  await openDesign(page, DESIGN); await step(page, 7);
  const btn = page.locator('#stepContent [data-action="beta-finish"]'); assert.equal(await btn.isVisible(), true, 'customer mode'); assert.equal(await btn.innerText(), 'Finish Beta Test');
  await page.locator('#stepContent [data-path="reviewMode"][data-value="internal"]').click(); await page.waitForTimeout(150);
  assert.equal(await page.locator('#stepContent [data-action="beta-finish"]').count(), 1, 'internal mode');
  await page.locator('#stepContent [data-action="beta-finish"]').click(); await page.locator('#betaDialog').waitFor();
  assert.equal(await page.locator('#betaProject').inputValue(), 'Beta Smith deck', 'project name filled in'); assert.equal(await page.locator('#betaProject').getAttribute('readonly'), '');
  // Cancel / Escape: nothing downloaded.
  let downloads = 0; page.on('download', () => downloads++);
  await page.locator('#betaCancel').click(); assert.equal(await page.locator('#betaDialog').isVisible(), false);
  await page.locator('#stepContent [data-action="beta-finish"]').click(); await page.keyboard.press('Escape'); assert.equal(await page.locator('#betaDialog').isVisible(), false); assert.equal(downloads, 0);
  // Missing fields are named; nothing is saved.
  await page.locator('#stepContent [data-action="beta-finish"]').click(); await page.locator('#betaSave').click();
  assert.match(await page.locator('#betaError').innerText(), /tester name/); await page.locator('#betaTester').fill('Pat Tester'); await page.locator('#betaSave').click();
  assert.match(await page.locator('#betaError').innerText(), /rating/); await page.locator('#betaDialog .beta-rating label').nth(3).click(); await page.locator('#betaSave').click();
  assert.match(await page.locator('#betaError').innerText(), /feedback/); assert.equal(downloads, 0);
  const text = 'Cut Corner was easy.\nStair width field was confusing; "Apply" hidden on phone?';
  await page.locator('#betaText').fill(text);
  await page.screenshot({ path: path.join(H.SHOTS, 'beta-form-desktop.png') });
  const q = await intent(page), m = model(q), t0 = Date.now();
  const { name, data } = await download(page, () => page.locator('#betaSave').click());
  assert.match(name, /^Beta_Smith_deck_AOS_Beta_Feedback_\d{12}\.json$/);
  assert.deepEqual(data.design, JSON.parse(JSON.stringify(q)), 'complete design');
  assert.equal(data.componentModel.length, m.parts.length); assert.deepEqual(data.counts, JSON.parse(JSON.stringify(m.counts)));
  const fb = data.betaFeedback; assert.equal(fb.tester, 'Pat Tester'); assert.equal(fb.feedback, text); assert.equal(fb.easeOfUse, 4); assert.equal(fb.project, 'Beta Smith deck');
  assert.ok(Math.abs(Date.parse(fb.submittedAt) - t0) < 60000, 'date/time'); assert.equal(fb.appVersion, data.version); assert.equal(fb.plannerVersion, data.plannerVersion);
  const done = await page.locator('#betaDone').innerText();
  assert.match(done, /Beta file downloaded: Beta_Smith_deck_AOS_Beta_Feedback_/); assert.match(done, /has not been sent automatically/i); assert.match(done, /send this file to AOS/i);
  assert.doesNotMatch(done, /submitted|sent to AOS\b(?! \()/i, 'does not claim it was submitted');
  await page.locator('#betaClose').click(); assert.equal(await page.locator('#betaDialog').isVisible(), false);
  // Next time the tester name is remembered (this browser), the feedback box starts empty.
  await page.locator('#stepContent [data-action="beta-finish"]').click(); assert.equal(await page.locator('#betaTester').inputValue(), 'Pat Tester'); assert.equal(await page.locator('#betaText').inputValue(), ''); await page.keyboard.press('Escape');
  assert.deepEqual(errors, []); await ctx.close();
});

test('Beta file reopens the exact design with its feedback (internal only); customer Review and PDF never show feedback; normal save unchanged', async () => {
  const { ctx, page, errors } = await h.newPage();
  await openDesign(page, DESIGN); await step(page, 7);
  // Normal design file: same record as before (no feedback fields).
  const plain = await download(page, () => page.locator('#stepContent [data-action="download-json"]').click());
  assert.deepEqual(Object.keys(plain.data).sort(), ['alerts', 'application', 'componentModel', 'counts', 'date', 'design', 'framingSignature', 'plannerVersion', 'projectId', 'schemaVersion', 'structuralStatus', 'version']);
  await page.locator('#stepContent [data-action="beta-finish"]').click(); await page.locator('#betaTester').fill('Jamie');
  await page.locator('#betaDialog .beta-rating label').nth(1).click(); await page.locator('#betaText').fill('SECRET-FEEDBACK-123: railing picker unclear');
  const beta = await download(page, () => page.locator('#betaSave').click()); await page.locator('#betaClose').click(); await ctx.close();
  const r = await H.reopen(h, beta.file);
  assert.deepEqual(await intent(r.page), JSON.parse(JSON.stringify(beta.data.design)), 'exact design reproduced (shape, dimensions, framing selections, stairs, railings, products)');
  assert.equal(JSON.stringify(model(await intent(r.page)).counts), JSON.stringify(beta.data.counts), 'same quantities');
  assert.equal((await r.page.evaluate(() => window.AOSDeckStudioTest.beta())).loaded.feedback, 'SECRET-FEEDBACK-123: railing picker unclear');
  await step(r.page, 7); assert.doesNotMatch(await r.page.locator('#stepContent').innerText(), /SECRET-FEEDBACK|Jamie/, 'not in the customer Review');
  await r.page.locator('#stepContent [data-path="reviewMode"][data-value="internal"]').click(); await r.page.waitForTimeout(150);
  const sec = await r.page.locator('#stepContent [data-section="beta-feedback"]').innerText();
  assert.match(sec, /Jamie/); assert.match(sec, /2 \/ 5/); assert.match(sec, /SECRET-FEEDBACK-123: railing picker unclear/);
  await r.page.locator('#stepContent [data-path="reviewMode"][data-value="customer"]').click(); await r.page.waitForTimeout(100);
  await r.page.locator('#stepContent [data-action="pdf-preview"]').click(); await throughPdfCheck(r.page);
  await r.page.waitForFunction(() => !document.getElementById('pdfDownloadBtn').disabled, null, { timeout: 60000 });
  const txt = (await r.page.evaluate(() => window.AOSDeckStudioTest.pdf())).doc.pages.flatMap(p => p.texts).join('\n');
  assert.doesNotMatch(txt, /SECRET-FEEDBACK|Jamie|beta test|tester|ease of use/i, 'feedback never in the customer PDF');
  // An older file without feedback still opens normally.
  const old = path.join(os.tmpdir(), `beta-old-${Date.now()}.json`); fs.writeFileSync(old, JSON.stringify({ application: 'AOS Deck Studio V5.0', version: '5.0', design: { shape: 'rectangle', width: 16, depth: 12, height: 3 } }));
  await r.page.locator('#fileInput').setInputFiles(old); await settle(r.page);
  assert.equal((await r.page.evaluate(() => window.AOSDeckStudioTest.beta())).loaded, null); assert.equal((await intent(r.page)).width, 16);
  assert.deepEqual([...errors, ...r.errors], []); await r.ctx.close();
});

test('Finish Beta Test form fits phone and tablet; rating and buttons are finger-sized', async () => {
  for (const vp of ['phone', 'tablet']) {
    const size = VIEWPORTS[vp], { ctx, page, errors, press } = await h.newPage(size);
    await openDesign(page, DESIGN); await step(page, 7);
    const b = page.locator('#stepContent [data-action="beta-finish"]'); await b.scrollIntoViewIfNeeded(); await press(b); await page.locator('#betaDialog').waitFor();
    for (const sel of ['#betaTester', '#betaText', '#betaDialog .beta-rating label >> nth=4', '#betaCancel', '#betaSave']) {
      const el = page.locator(sel); await el.scrollIntoViewIfNeeded(); const r = await el.boundingBox();
      assert.ok(r && r.x >= 0 && r.x + r.width <= size.width + 1 && r.height >= 36, `${vp}: ${sel} on screen and large enough`);
    }
    await page.screenshot({ path: path.join(H.SHOTS, `beta-form-${vp}.png`) });
    await page.keyboard.press('Escape'); assert.deepEqual(errors, []); await ctx.close();
  }
});

test('Live beta footer: on Review the Finish button reads Finish Beta Test and opens the beta form (no PDF, no download)', async () => {
  const { ctx, page, errors } = await h.newPage();
  await openDesign(page, DESIGN); await step(page, 7);
  let downloads = 0; page.on('download', () => downloads++);
  assert.equal((await page.locator('#nextBtn').innerText()).replace(/\s+/g, ' ').trim(), 'Finish Beta Test ✓');
  await page.locator('#nextBtn').click(); await page.locator('#betaDialog').waitFor();
  assert.equal(await page.locator('#betaProject').inputValue(), 'Beta Smith deck'); assert.equal(await page.locator('#pdfPreview').isVisible(), false);
  await page.keyboard.press('Escape'); assert.equal(await page.locator('#betaDialog').isVisible(), false); assert.equal(downloads, 0);
  await step(page, 6); assert.match((await page.locator('#nextBtn').innerText()).replace(/\s+/g, ' '), /^Next /, 'other steps keep Next');
  assert.deepEqual(errors, []); await ctx.close();
});
