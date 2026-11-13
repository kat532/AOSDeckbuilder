'use strict';
// V5.3 C7 owner UX corrections (12 Nov 2026), in the app:
//   1  Cut Corner is a visible tool in Shape & Size with its own mode, highlighted corner pins, 45°/22.5°, live
//      preview with labelled cutbacks, Apply and Cancel; existing cuts are listed to edit, resize or remove.
//   2  The 2D cut-size handles change only the proposed cut (never the deck corner), win over vertex dragging while
//      a cut is edited, work with mouse and touch, and nothing changes until Apply; Cancel restores exactly.
//   3/4 Warnings are split into "Fix in Design" (only where a working editor exists: each opens the right step,
//      highlights the place in 2D and clears itself once resolved) and "AOS Production Review — Not Editable in
//      Sales Designer" (no Fix button). The PDF confirmation shows both categories and still needs an explicit choice.
const test = require('node:test');
const H = require('./c6-helpers');
const { assert, fs, os, path, ROOT, SHOTS, VIEWPORTS, openDesign, step, intent, settle, saveFile, model } = H;
const { throughPdfCheck } = require('./c7-release');
const h = H.harness(test);

const R = { shape: 'rectangle', width: 20, depth: 14, houseEdges: [0], railEdges: [1, 2, 3] };
const ux = (page) => page.evaluate(() => window.AOSDeckStudioTest.ux());
const edges = (page) => page.evaluate(() => window.AOSDeckStudioTest.edges());
const scr = (page, p) => page.evaluate(([x, z]) => window.AOSDeckStudioTest.toScreen(x, z), p);
const panel = (page) => page.locator('#stepContent').innerText();
const points = async (page) => (await edges(page)).map(e => e.a.map(v => Math.round(v * 1e6) / 1e6));
async function tapAt(page, p) { const s = await scr(page, p); await page.mouse.click(s[0], s[1]); await page.waitForTimeout(250); }
async function mouseDrag(page, from, to, steps = 8) { await page.mouse.move(from[0], from[1]); await page.mouse.down(); for (let i = 1; i <= steps; i++) await page.mouse.move(from[0] + (to[0] - from[0]) * i / steps, from[1] + (to[1] - from[1]) * i / steps); await page.mouse.up(); await page.waitForTimeout(250); }
async function touchDrag(page, from, to, steps = 8) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: from[0], y: from[1] }] });
  for (let i = 1; i <= steps; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from[0] + (to[0] - from[0]) * i / steps, y: from[1] + (to[1] - from[1]) * i / steps }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(300); await cdp.detach();
}
const ftin = (t) => { const m = /(\d+)′\s*(\d+)″/.exec(t); return m ? Number(m[1]) + Number(m[2]) / 12 : NaN; };

// ---------------- 1. Cut Corner tool ----------------
test('Cut Corner: visible in Shape & Size; mode highlights the corners; "Select the corner you want to cut."; Cancel changes nothing', async () => {
  const { ctx, page, errors } = await h.newPage();
  await openDesign(page, { ...R, height: 3 }); await step(page, 0);
  const btn = page.locator('#stepContent [data-action="cut-corner-mode"]');
  assert.equal(await btn.isVisible(), true, 'Cut Corner button visible without tapping a corner'); assert.match(await btn.innerText(), /Cut Corner/);
  const before = JSON.stringify(await intent(page));
  await btn.click(); await page.waitForTimeout(200);
  let u = await ux(page); assert.equal(u.cutMode, true); assert.deepEqual(u.cutCandidates, [0, 1, 2, 3], 'all four corners can be cut');
  assert.match(await page.locator('#stepContent .cut-instruction').innerText(), /^Select the corner you want to cut\.$/);
  await page.screenshot({ path: path.join(SHOTS, 'ux-1-cut-mode.png') });
  // A drag in cut mode does not move a corner; a tap away from a corner keeps the mode.
  const P = await points(page), c2 = await scr(page, P[2]);
  await mouseDrag(page, c2, [c2[0] + 60, c2[1] + 40]); assert.deepEqual(await points(page), P, 'no corner moved while choosing');
  const mid = await scr(page, [(P[0][0] + P[2][0]) / 2, (P[0][1] + P[2][1]) / 2]); await page.mouse.click(mid[0], mid[1]); await page.waitForTimeout(200);
  assert.equal((await ux(page)).cutMode, true); assert.equal((await ux(page)).selectedCorner, null);
  // Choose a corner: angle choice, preview, labelled cutbacks, Apply and Cancel.
  await tapAt(page, P[2]); u = await ux(page);
  assert.equal(u.selectedCorner, 2); assert.ok(u.cornerPreview, 'live preview');
  const t = await panel(page);
  assert.match(t, /SELECTED · CORNER 3 · CUT CORNER/i); assert.match(t, /45°/); assert.match(t, /22\.5°/); assert.match(t, /measured back from the original corner along edge \d/); assert.match(t, /Diagonal cut line .* \(not the cut size\)/);
  assert.equal(await page.locator('#stepContent [data-action="apply-corner"]').isEnabled(), true); assert.equal(await page.locator('#stepContent [data-action="cancel-corner"]').innerText(), 'Cancel');
  await page.screenshot({ path: path.join(SHOTS, 'ux-1-cut-preview.png') });
  await page.locator('#stepContent [data-action="cancel-corner"]').click(); await page.waitForTimeout(200);
  assert.equal(JSON.stringify(await intent(page)), before, 'Cancel: exact original design'); u = await ux(page); assert.equal(u.cutMode, false); assert.equal(u.cornerPreview, null);
  assert.deepEqual(errors, []); await ctx.close();
});

// ---------------- 2. Cut-size handles ----------------
test('Cut handles (mouse, 45°): dragging changes only the proposed size and its labels; the corner never moves; Apply commits; undo/redo', async () => {
  const { ctx, page, errors } = await h.newPage();
  await openDesign(page, { ...R, height: 3 }); await step(page, 0);
  const before = JSON.stringify(await intent(page)), P = await points(page);
  await page.locator('#stepContent [data-action="cut-corner-mode"]').click(); await tapAt(page, P[2]);
  let u = await ux(page); const s0 = u.cornerSize, A = u.handles.a, cp = u.cornerPreview;
  // Drag handle "a" 1.5 ft farther from the corner, along its edge.
  const target = await scr(page, [cp.base[0] + cp.toA[0] * (s0 + 1.5), cp.base[1] + cp.toA[1] * (s0 + 1.5)]);
  await page.mouse.move(A[0], A[1]); await page.mouse.down();
  for (let i = 1; i <= 6; i++) { await page.mouse.move(A[0] + (target[0] - A[0]) * i / 6, A[1] + (target[1] - A[1]) * i / 6);
    assert.equal(JSON.stringify(await intent(page)), before, 'during the drag the design is untouched'); }
  // The field shows the live value while dragging.
  const live = await page.locator('#cornerSizeInput').inputValue(); await page.mouse.up(); await page.waitForTimeout(250);
  u = await ux(page); assert.ok(Math.abs(u.cornerSize - (s0 + 1.5)) < 0.09, `size follows the handle (${u.cornerSize})`); assert.ok(Math.abs(ftin(live) - u.cornerSize) < 0.09);
  assert.deepEqual(await points(page), P, 'the original deck corner did not move'); assert.equal(JSON.stringify(await intent(page)), before, 'nothing committed before Apply');
  const ro = await page.locator('#stepContent [data-corner-readout]').innerText();
  assert.ok(Math.abs(ftin(/Cut size ([^—]+)/.exec(ro)[1]) - u.cornerSize) < 0.01); assert.ok(Math.abs(ftin(/Other side: ([^b]+)back/.exec(ro)[1]) - u.cornerPreview.sizeB) < 0.01);
  assert.ok(Math.abs(u.cornerPreview.sizeA - u.cornerPreview.sizeB) < 0.01, '45° on a square corner: equal cutbacks');
  await page.screenshot({ path: path.join(SHOTS, 'ux-2-handle-dragged.png') });
  await page.locator('#stepContent [data-action="apply-corner"]').click(); await settle(page);
  const after = await edges(page), q = await intent(page);
  assert.equal(after.length, 5); assert.ok(after.some(e => Math.abs(e.len - Math.SQRT2 * u.cornerSize) < 0.02), 'cut diagonal = size × √2');
  assert.equal(q.bevels.length, 1); assert.ok(Math.abs(q.bevels[0].size - u.cornerSize) < 1e-6); assert.equal(q.bevels[0].angle, 45);
  // Adjoining edges keep their directions.
  const dir = (e) => [Math.round(e.t[0] * 1e6) / 1e6, Math.round(e.t[1] * 1e6) / 1e6];
  for (const e of after.filter(e => Math.abs(e.len - Math.SQRT2 * u.cornerSize) > 0.02)) assert.ok([[1, 0], [-1, 0], [0, 1], [0, -1]].some(d => Math.abs(d[0] - dir(e)[0]) + Math.abs(d[1] - dir(e)[1]) < 1e-5), 'square edges stay square');
  await page.keyboard.press('Control+z'); await settle(page); assert.equal(JSON.stringify((await intent(page)).bevels), '[]', 'undo removes the cut'); assert.deepEqual(await points(page), P);
  await page.keyboard.press('Control+y'); await settle(page); assert.equal((await intent(page)).bevels.length, 1, 'redo restores it');
  assert.deepEqual(errors, []); await ctx.close();
});

test('Cut handles (touch, phone, 22.5°): asymmetric cutbacks shown; the other handle drives the same cut; Apply', async () => {
  const { ctx, page, errors, press } = await h.newPage(VIEWPORTS.phone);
  await openDesign(page, { ...R, height: 3 }); await step(page, 0);
  const P = await points(page), before = JSON.stringify(await intent(page));
  const b = page.locator('#stepContent [data-action="cut-corner-mode"]'); await b.scrollIntoViewIfNeeded(); await press(b);
  const c = await scr(page, P[1]); await page.touchscreen.tap(c[0], c[1]); await page.waitForTimeout(300);
  assert.equal((await ux(page)).selectedCorner, 1);
  await press(page.locator('#stepContent [data-action="corner-angle"][data-value="22.5"]')); await page.waitForTimeout(200);
  let u = await ux(page); const r0 = u.cornerPreview.ratio;
  assert.ok(Math.abs(u.cornerPreview.sizeA - u.cornerPreview.sizeB) > 0.2, '22.5°: two different cutbacks');
  const ro = await page.locator('#stepContent [data-corner-readout]').innerText(); assert.match(ro, /Cut size/); assert.match(ro, /Other side: /);
  // Touch-drag handle "b" outward; the size is driven through the cut angle.
  const cp = u.cornerPreview, sB = cp.sizeB, to = await scr(page, [cp.base[0] + cp.toB[0] * (sB + 1), cp.base[1] + cp.toB[1] * (sB + 1)]);
  await touchDrag(page, u.handles.b, to);
  u = await ux(page); assert.ok(Math.abs(u.cornerPreview.sizeB - (sB + 1)) < 0.12, `touch drag moved the cutback (${u.cornerPreview.sizeB})`); assert.ok(Math.abs(u.cornerPreview.ratio - r0) < 1e-6, 'angle kept');
  assert.deepEqual(await points(page), P, 'corner not moved by touch'); assert.equal(JSON.stringify(await intent(page)), before);
  await page.screenshot({ path: path.join(SHOTS, 'ux-2-phone-22-5.png') });
  await press(page.locator('#stepContent [data-action="apply-corner"]')); await settle(page);
  const q = await intent(page); assert.equal(q.bevels.length, 1); assert.equal(q.bevels[0].angle, 22.5);
  const e = await edges(page); const L = e.map(x => x.len);
  assert.ok(L.some(l => Math.abs(l - (14 - u.cornerPreview.sizeA)) < 0.02) || L.some(l => Math.abs(l - (20 - u.cornerPreview.sizeA)) < 0.02), 'edge A shortened by the cut size');
  assert.deepEqual(errors, []); await ctx.close();
});

test('Cut handles win over vertex dragging; normal corner dragging still works outside cut editing; inside corner fills the notch', async () => {
  const { ctx, page, errors } = await h.newPage();
  await openDesign(page, { shape: 'L', width: 24, depth: 18, height: 3, houseEdges: [], railEdges: [] }); await step(page, 0);
  const P = await points(page);
  const inner = P.findIndex((p, i) => { const a = P[(i - 1 + P.length) % P.length], b = P[(i + 1) % P.length]; return (p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0]) < 0; });
  await page.locator('#stepContent [data-action="cut-corner-mode"]').click(); await tapAt(page, P[inner]);
  let u = await ux(page); assert.equal(u.cornerPreview.inside, true); assert.match(await panel(page), /Inside · fills notch/);
  // Set a small cut so handle "a" sits close to the corner pin: the handle still wins.
  await page.locator('#cornerSizeInput').fill(`0' 9"`); await page.locator('#cornerSizeInput').dispatchEvent('change'); await page.waitForTimeout(200);
  u = await ux(page); const a = u.handles.a, out = [a[0] + u.cornerPreview.toA[0] * 30, a[1] + u.cornerPreview.toA[1] * 30];
  await mouseDrag(page, a, out); assert.deepEqual(await points(page), P, 'no vertex moved'); assert.ok((await ux(page)).cornerSize > 0.76, 'size changed instead');
  await page.locator('#stepContent [data-action="apply-corner"]').click(); await settle(page);
  assert.equal((await intent(page)).bevels[0].inside, true, 'inside corner: notch filled');
  // Outside cut editing, dragging a corner reshapes the deck as before.
  await page.locator('#stepContent [data-action="cancel-corner"]').click().catch(() => {}); await page.waitForTimeout(150);
  const Q = await points(page), far = Q.reduce((b, p, i) => (p[0] + p[1] > Q[b][0] + Q[b][1] ? i : b), 0), s = await scr(page, Q[far]);
  await mouseDrag(page, s, [s[0] + 40, s[1]]); await settle(page);
  assert.notDeepEqual(await points(page), Q, 'normal corner drag still moves the corner');
  assert.deepEqual(errors, []); await ctx.close();
});

test('Existing cuts: listed with Edit / Remove; resize by handle with Cancel (no change) and Update; Remove restores the corner; save/reopen', async () => {
  const { ctx, page, errors } = await h.newPage();
  await openDesign(page, { ...R, height: 3 }); await step(page, 0); const P = await points(page);
  await page.locator('#stepContent [data-action="cut-corner-mode"]').click(); await tapAt(page, P[2]);
  await page.locator('#cornerSizeInput').fill(`2' 0"`); await page.locator('#cornerSizeInput').dispatchEvent('change'); await page.locator('#stepContent [data-action="apply-corner"]').click(); await settle(page);
  await page.locator('#stepContent [data-action="cancel-corner"]').click(); await page.waitForTimeout(150);
  const row = page.locator('#stepContent [data-panel="cut-list"] .cut-row'); assert.equal(await row.count(), 1); assert.match(await row.innerText(), /Cut 1 · 45° · 2′ 0″ back/);
  const withCut = JSON.stringify(await intent(page));
  await row.locator('[data-action="cut-edit"]').click(); await page.waitForTimeout(200); assert.match(await panel(page), /SELECTED · CUT 1 · EDIT/i);
  let u = await ux(page); const cp = u.cornerPreview, to = await scr(page, [cp.base[0] + cp.toA[0] * 3.5, cp.base[1] + cp.toA[1] * 3.5]);
  await mouseDrag(page, u.handles.a, to); u = await ux(page); assert.ok(Math.abs(u.cornerSize - 3.5) < 0.09);
  assert.equal(JSON.stringify(await intent(page)), withCut, 'existing cut unchanged until Update');
  await page.locator('#stepContent [data-action="cancel-corner"]').click(); await page.waitForTimeout(150); assert.equal(JSON.stringify(await intent(page)), withCut, 'Cancel restores exactly');
  await row.locator('[data-action="cut-edit"]').click(); await page.waitForTimeout(150); u = await ux(page);
  await mouseDrag(page, u.handles.a, await scr(page, [u.cornerPreview.base[0] + u.cornerPreview.toA[0] * 3, u.cornerPreview.base[1] + u.cornerPreview.toA[1] * 3]));
  await page.locator('#stepContent [data-action="apply-corner"]').click(); await settle(page);
  assert.ok(Math.abs((await intent(page)).bevels[0].size - 3) < 0.09, 'Update resized the existing cut');
  const { file } = await saveFile(page); const r = await H.reopen(h, file); await step(r.page, 0);
  assert.match(await r.page.locator('#stepContent [data-panel="cut-list"]').innerText(), /Cut 1 · 45° · 3′ 0″ back/, 'cut survives save and reopen');
  await r.page.locator('#stepContent [data-action="cut-remove"]').click(); await settle(r.page);
  assert.deepEqual(await points(r.page), P, 'Remove: original corner restored'); assert.equal((await intent(r.page)).bevels.length, 0);
  assert.deepEqual(errors, []); assert.deepEqual(r.errors, []); await r.ctx.close(); await ctx.close();
});

// ---------------- 3/4. Design checks ----------------
const ALLOWED_FIX = ['guard', 'clearance', 'stair-under', 'opening', 'surface', 'outline', 'ledger'];
test('Design checks: every warning is classified; Fix in Design only for editable items; production items have no Fix button', async () => {
  const { ctx, page, errors } = await h.newPage();
  const cases = [{ ...R, height: 7, staircases: [{ id: 's', edge: 2, width: 3, offset: 0, rails: { left: true, right: true } }] },
    { ...R, height: 5, railEdges: [1, 3], staircases: [{ id: 's', edge: 2, width: 3, offset: 0, rails: { left: false, right: true } }] },
    require('./c7-irregular-shapes')(JSON.parse(fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'owner-irregular-deck.json'), 'utf8')).design)['flared 22.5° sides'],
    ...Object.values(H.ALL).slice(0, 12)];
  for (const d of cases) {
    await openDesign(page, d); const u = await ux(page), m = model(await intent(page));
    const covered = new Set(u.checks.flatMap(c => c.alerts)); m.alerts.forEach((a, i) => { if (a.level !== 'info') assert.ok(covered.has(i), `alert classified: ${a.message.slice(0, 60)}`); });
    for (const c of u.checks) {
      if (c.cat === 'fix') assert.ok(ALLOWED_FIX.includes(c.key), `${c.title}: only editable items are Fix in Design`);
      const codes = c.alerts.map(i => m.alerts[i].code);
      if (codes.some(x => ['stair-stringer-span', 'stair-handrail-required', 'framing-structural-review', 'framing-faults-marked', 'rim-support', 'stair-stringer-support', 'stair-intermediate-support', 'rail-post-mounting'].includes(x))) assert.equal(c.cat, 'aos', `${c.title} is AOS production review`);
    }
    await step(page, 7); await page.locator('#stepContent [data-path="reviewMode"][data-value="internal"]').click(); await page.locator('#stepContent [data-path="reviewTab"][data-value="framing"]').click(); await page.waitForTimeout(120);
    const sec = page.locator('#stepContent [data-section="design-check"]');
    assert.equal(await sec.locator('[data-category="fix"] [data-action="fix-design"]').count(), u.checks.filter(c => c.cat === 'fix').length, 'one Fix button per editable item');
    assert.equal(await sec.locator('[data-category="aos"] [data-action="fix-design"]').count(), 0, 'no Fix button on production items');
    if (u.checks.some(c => c.cat === 'aos')) assert.match(await sec.locator('[data-category="aos"] h4').innerText(), /AOS Production Review — Not Editable in Sales Designer/);
    // Nothing hidden: the word-for-word review list is still complete.
    assert.equal(await page.locator('#stepContent .rv-issues li').count(), m.alerts.length);
    assert.doesNotMatch(await (async () => { await page.locator('#stepContent [data-path="reviewMode"][data-value="customer"]').click(); await page.waitForTimeout(80); return panel(page); })(), /Fix in Design|AOS Production Review/, 'nothing in the customer view');
  }
  await page.screenshot({ path: path.join(SHOTS, 'ux-3-review-design-check.png') });
  assert.deepEqual(errors, []); await ctx.close();
});

// Each Fix in Design action leads to a working correction with the existing controls, and the warning clears.
const FIXES = [
  ['deck edge guard', { ...R, height: 5, railEdges: [1, 3] }, 'guard-required', 5, async (page) => { const e = (await edges(page))[2]; await tapAt(page, [e.a[0] * .8 + e.b[0] * .2, e.a[1] * .8 + e.b[1] * .2]); }],
  ['stair side guard', { ...R, height: 5, staircases: [{ id: 's', edge: 2, width: 3, offset: 0, rails: { left: false, right: true } }] }, 'stair-guard-s-left', 2, async (page) => { const b = page.locator('#stepContent .fix-focus[data-action="stair-rail"]'); assert.equal(await b.count(), 1, 'the left rail button is highlighted'); await b.click(); }],
  ['stair clear width', { ...R, height: 3, staircases: [{ id: 's', edge: 2, width: 3, offset: 0, rails: { left: true, right: true } }] }, 'stair-width-s', 2, async (page) => { const f = page.locator('#stepContent .fix-focus input[data-stair-field="width"]'); assert.equal(await f.count(), 1, 'the width field is highlighted'); const t = (await ux(page)).fixTarget; await f.fill(`${Math.floor(t.minFt)}' ${Math.round((t.minFt % 1) * 12)}"`); await f.dispatchEvent('change'); }],
  ['stair under the deck', { shape: 'L', width: 24, depth: 18, height: 9, houseEdges: [], railEdges: [], staircases: [{ id: 's', edge: 3, width: 4, offset: 0, rails: { left: true, right: true }, landing: { elevation: 4.5, width: 4, depth: 4, turn: 'right' } }] }, 'stair-under-s', 2, async (page) => { await page.locator('#stepContent [data-action="stair-turn"][data-value="left"]').first().click(); }],
  ['door that does not fit', { ...R, height: 3, openings: [{ id: 'o1', type: 'door', edge: 0, offset: 9.5, width: 4 }] }, 'opening-o1', 1, async (page) => { await page.locator('#stepContent [data-action="opening-remove"]').click(); }],
  ['patio into the house', { ...R, height: 3, surfaces: [{ id: 'p1', type: 'patio', x: 10, z: -3, width: 10, length: 8, angle: 0 }] }, 'surface-p1', 8, async (page) => { await page.locator('#stepContent [data-action="surface-remove"]').click(); }],
  ['no ledger on the house wall', { ...R, height: 3, supportMode: 'ledger', ledgerEdges: [] }, 'no-ledger', 6, async (page) => { await page.locator('#stepContent [data-action="ledger-toggle"][data-edge="0"]').click(); }],
  ['invalid outline', { shape: 'free', width: 10, depth: 10, points: [[0, 0], [1, 1], [1, 0], [0, 1]], height: 3, houseEdges: [], railEdges: [] }, 'outline', 0, async (page) => { await page.locator('#stepContent [data-action="choose-shape"]').click(); await page.locator('#shapeOverlay [data-shape="rectangle"]').click(); const ok = page.locator('#dividerConfirmAccept'); if (await ok.isVisible().catch(() => false)) await ok.click(); }],
];
for (const [name, design, id, wantStep, fixIt] of FIXES) {
  test(`Fix in Design works: ${name} — opens the right step, highlights it in 2D, the existing control fixes it, the warning clears`, async () => {
    const { ctx, page, errors } = await h.newPage();
    if (design.shape === 'free' && design.points) { // an invalid outline never reaches "framing current": open the file directly
      const f = path.join(os.tmpdir(), `ux-bad-${Date.now()}.json`); fs.writeFileSync(f, JSON.stringify({ application: 'test', design }));
      await page.locator('#fileInput').setInputFiles(f); await page.waitForFunction(() => window.AOSDeckStudioTest.framingStatus() === 'invalid', null, { timeout: 20000 }); await page.waitForTimeout(300);
    } else await openDesign(page, design);
    // Every other step is locked while the outline is invalid, so that item's Fix button is on Shape & Size itself.
    const where = id === 'outline' ? 'shape-checks' : 'design-check';
    if (id !== 'outline') { await step(page, 7); await page.locator('#stepContent [data-path="reviewMode"][data-value="internal"]').click(); await page.waitForTimeout(150); }
    assert.ok((await ux(page)).checks.some(c => c.id === id && c.cat === 'fix'), `${id} reported as Fix in Design`);
    await page.locator(`#stepContent [data-section="${where}"] [data-action="fix-design"][data-check="${id}"]`).click(); await page.waitForTimeout(350);
    const t = (await ux(page)).fixTarget; assert.equal(t.id, id); assert.equal(t.step, wantStep);
    assert.equal((await ux(page)).step, wantStep, 'opened the correct step');
    assert.equal(await page.locator('#stepContent [data-note="fix-target"]').count(), 1, 'the panel says what to fix and where');
    if (id !== 'outline') assert.equal(await page.locator('#stepContent [data-action="return-review"]').count(), 1, 'a way back to Review');
    await page.screenshot({ path: path.join(SHOTS, `ux-4-fix-${name.replace(/\W+/g, '-')}.png`) });
    await fixIt(page); await settle(page);
    const u = await ux(page); assert.equal(u.fixTarget, null, 'highlight cleared once resolved'); assert.ok(!u.checks.some(c => c.id === id), 'the warning is gone after recalculation');
    assert.deepEqual(errors, []); await ctx.close();
  });
}

test('PDF confirmation shows the two categories and still requires an explicit choice; Stairs step shows Fix buttons only for editable lines', async () => {
  const { ctx, page, errors } = await h.newPage();
  await openDesign(page, { ...R, height: 5, railEdges: [1, 3], staircases: [{ id: 's', edge: 2, width: 3, offset: 0, rails: { left: false, right: true } }] });
  await H.step(page, 2); const sr = page.locator('#stepContent [data-note="stair-review"]');
  assert.equal(await sr.locator('[data-category="fix"]').count(), 1); assert.equal(await sr.locator('[data-category="aos"]').count(), 1);
  assert.match(await sr.innerText(), /AOS Production Review — Not Editable in Sales Designer/i);
  for (const k of ['span', 'handrail']) assert.equal(await sr.locator(`li[data-item="${k}"] [data-action="fix-design"]`).count(), 0, `${k}: no Fix button`);
  for (const k of ['guard', 'clearance']) assert.equal(await sr.locator(`li[data-item="${k}"] [data-action="fix-design"]`).count(), 1, `${k}: Fix button`);
  await page.screenshot({ path: path.join(SHOTS, 'ux-3-stairs-step-categories.png') });
  await H.step(page, 6); const fc = page.locator('#stepContent [data-section="framing-checks"]');
  assert.equal(await fc.locator('[data-category="fix"] [data-action="fix-design"]').count(), (await ux(page)).checks.filter(c => c.cat === 'fix' && c.level === 'warning').length, 'Framing step: Fix buttons for the editable warnings');
  assert.equal(await fc.locator('[data-category="aos"] [data-action="fix-design"]').count(), 0, 'Framing step: no Fix button on production items');
  await step(page, 7); await page.locator('#stepContent [data-action="pdf-preview"]').click(); await page.locator('#pdfConfirm').waitFor();
  const box = await page.locator('#pdfConfirm').innerText(), iss = (await page.evaluate(() => window.AOSDeckStudioTest.releaseFixes())).issues;
  assert.match(box, /Fix in Design \(\d+\)/); assert.match(box, /AOS Production Review — Not Editable in Sales Designer \(\d+\)/);
  assert.equal(iss.fix.length + iss.aos.length, iss.total, 'every open warning is in one category'); assert.ok(iss.fix.length >= 2 && iss.aos.length >= 2);
  await page.screenshot({ path: path.join(SHOTS, 'ux-4-pdf-confirmation-categories.png') });
  assert.equal(await page.locator('#pdfPreview').isVisible(), false, 'no PDF until a choice is made');
  await page.locator('#pdfConfirmBack').click(); await page.waitForTimeout(200);
  assert.equal(await page.locator('#stepContent [data-section="design-check"]').count(), 1, 'Return lands on the design check');
  await page.locator('#stepContent [data-action="pdf-preview"]').click(); await throughPdfCheck(page);
  await page.waitForFunction(() => !document.getElementById('pdfDownloadBtn').disabled, null, { timeout: 60000 });
  assert.doesNotMatch((await page.evaluate(() => window.AOSDeckStudioTest.pdf())).doc.pages.flatMap(p => p.texts).join('\n'), /Fix in Design|Production Review|guard|handrail/i, 'customer PDF unchanged in content');
  assert.deepEqual(errors, []); await ctx.close();
});
