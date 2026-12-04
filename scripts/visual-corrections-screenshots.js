#!/usr/bin/env node
// Owner visual corrections (4 Dec 2026): before/after screenshots from the real app (review aid; not a test).
//   CHROME_PATH=... node scripts/visual-corrections-screenshots.js <app.html> <outdir> <before|after>
// The 3D camera is set through the renderer instance the app creates (captured read-only by an init script);
// nothing in the app is changed for the screenshots.
'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const { pathToFileURL } = require('url');
const { chromium } = require('playwright-core');
const { loadEngine } = require('../tests/engine');
const { designs } = require('../tests/baseline/designs');
const [html, out, tag] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const ALL = designs(loadEngine());
const V = '2026-11-11.1';
const deck = (brandId, lineId, colorId, frame) => ({ libraryVersion: V, brandId, lineId, colorId, ...(frame ? { frameColorId: frame } : {}) });
const rail = (brandId, systemId, modelId, finishId, extra = {}) => ({ libraryVersion: V, brandId, systemId, modelId, finishId, edges: {}, stairs: {}, ...extra });
const P = {
  trex: deck('trex', 'trex-transcend', 'trex-transcend--spiced-rum', 'trex-transcend--tiki-torch'),
  tt: deck('timbertech', 'timbertech-vintage', 'timbertech-vintage--coastline', 'timbertech-vintage--english-walnut'),
  ms: deck('moistureshield', 'moistureshield-meridian', 'moistureshield-meridian--citadel', 'moistureshield-meridian--mariner'),
  dk: deck('deckorators', 'deckorators-voyage', 'deckorators-voyage--costa', 'deckorators-voyage--khaya'),
  treated: deck('treated-wood', 'aos-treated-brown', 'aos-treated-brown--brown-treated'),
};
const R = {
  westburyBronze: rail('westbury', 'westbury-tuscany', 'westbury-tuscany--c10', 'westbury--bronze-fine-texture'),
  westburyBlack: rail('westbury', 'westbury-tuscany', 'westbury-tuscany--c10', 'westbury--black-fine-texture'),
  rdiBlack: rail('rdi-railing', 'rdi-avalon', 'rdi-avalon--square-balusters', 'rdi--matte-black'),
};
const INIT = () => {
  let C;
  Object.defineProperty(window, 'Deck3D', { configurable: true, get: () => C, set(v) {
    C = v; const d = v.prototype.draw;
    v.prototype.draw = function (...a) { window.__r3 = this; return d.apply(this, a); };
  } });
};
async function open(browser, design, viewport) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, ...(viewport.width < 600 ? { isMobile: true, hasTouch: true } : {}) });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.addInitScript(INIT);
  await page.goto(pathToFileURL(path.resolve(html)).href);
  await page.waitForFunction(() => window.DeckCore && window.AOSDeckStudioTest);
  if (design) {
    const f = path.join(os.tmpdir(), `aos-vc-${Date.now()}-${Math.random().toString(36).slice(2)}.json`);
    fs.writeFileSync(f, JSON.stringify({ design }));
    await page.locator('#fileInput').setInputFiles(f);
    await page.waitForFunction(() => window.AOSDeckStudioTest.framingStatus() === 'current');
  }
  await page.evaluate(() => document.getElementById('toast')?.classList.remove('show'));
  return { ctx, page, errors };
}
async function to3d(page) { await page.locator('#mode3d').click(); await page.waitForTimeout(700); }
// cam: {az, el, r, t:[x,y,z]} or a function of the model returning one.
async function cam(page, c) {
  await page.evaluate((c) => {
    const r = window.__r3; let v = c;
    if (c.corner !== undefined) {
      const poly = r.model.geometry.poly, n = poly.length, i = c.corner, p = poly[i], a = poly[(i + n - 1) % n], b = poly[(i + 1) % n];
      const area = poly.reduce((s, q, k) => s + q[0] * poly[(k + 1) % n][1] - poly[(k + 1) % n][0] * q[1], 0);
      const u = (x, y) => { const l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
      const t1 = u(p[0] - a[0], p[1] - a[1]), t2 = u(b[0] - p[0], b[1] - p[1]);
      // outward normals of the two edges (sign from polygon orientation); view along their bisector
      const s = area > 0 ? 1 : -1, n1 = [t1[1] * s, -t1[0] * s], n2 = [t2[1] * s, -t2[0] * s], m = u(n1[0] + n2[0], n1[1] + n2[1]);
      const H = r.model.intent.height;
      v = { t: [p[0], H + (c.dy ?? -.35), p[1]], az: Math.atan2(m[0], m[1]) + (c.daz || 0), el: c.el, r: c.r };
    }
    r.target = v.t; r.az = v.az; r.el = v.el; r.radius = v.r; r.draw();
  }, c);
  await page.waitForTimeout(250);
}
async function shot(page, name) { await page.locator('#viewport').screenshot({ path: path.join(out, `${tag}-${name}.png`) }); }
const withP = (base, d, r) => ({ ...structuredClone(base), ...(d ? { catalogDecking: d } : {}), ...(r ? { catalogRailing: r } : {}) });
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const desk = { width: 1440, height: 900 }, phone = { width: 390, height: 844 };
  const MS = ALL['multi-stair'];
  const notes = [];
  // 1. Decking selection panel: a new plan (nothing chosen) and a project with a product.
  for (const [vp, label] of [[desk, 'desktop'], [phone, 'mobile']]) {
    const { ctx, page, errors } = await open(browser, null, vp);
    await page.locator('#newPlanName').fill('Visual corrections review'); await page.locator('[data-shape="rectangle"]').first().click(); await page.waitForTimeout(600);
    await page.locator('#stepdots [data-step="4"]').click().catch(() => {}); await page.waitForTimeout(600);
    await page.evaluate(() => document.getElementById('toast')?.classList.remove('show'));
    await page.screenshot({ path: path.join(out, `${tag}-01-decking-panel-new-plan-${label}.png`) });
    if (label === 'desktop') { await page.locator('#mode3d').click(); await page.waitForTimeout(700); await page.screenshot({ path: path.join(out, `${tag}-01b-new-plan-3d-${label}.png`) }); }
    notes.push(...errors); await ctx.close();
  }
  for (const [vp, label] of [[desk, 'desktop'], [phone, 'mobile']]) {
    const { ctx, page, errors } = await open(browser, withP(ALL['multi-stair'], P.trex, R.westburyBlack), vp);
    await page.locator('#stepdots [data-step="4"]').click().catch(() => {}); await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(out, `${tag}-01c-decking-panel-product-${label}.png`) });
    const hist = await open(browser, ALL['multi-stair'], vp);
    await hist.page.locator('#stepdots [data-step="4"]').click().catch(() => {}); await hist.page.waitForTimeout(600);
    await hist.page.screenshot({ path: path.join(out, `${tag}-01d-decking-panel-saved-concept-project-${label}.png`) });
    notes.push(...errors, ...hist.errors); await ctx.close(); await hist.ctx.close();
  }
  // 2. Deck from above and at an angle, three manufacturers + treated.
  for (const [k, d, r] of [['trex', P.trex, R.westburyBlack], ['timbertech', P.tt, R.westburyBronze], ['moistureshield', P.ms, R.westburyBlack], ['deckorators', P.dk, R.rdiBlack], ['treated', P.treated, null]]) {
    const { ctx, page, errors } = await open(browser, withP(MS, d, r), desk); await to3d(page);
    if (k === 'trex') await page.screenshot({ path: path.join(out, `${tag}-00-desktop-overview-trex.png`) });
    await cam(page, { t: [0, 6, 8], az: 0, el: 1.35, r: 36 }); await shot(page, `02-top-${k}`);
    await cam(page, { t: [3, 6, 9], az: .55, el: .42, r: 13 }); await shot(page, `03-angle-${k}`);
    notes.push(...errors); await ctx.close();
  }
  // 3. Picture-frame overhang and fascia: corners (outside), from below and at deck level; stair opening.
  {
    const { ctx, page, errors } = await open(browser, withP(MS, P.trex, R.westburyBlack), desk); await to3d(page);
    const poly = await page.evaluate(() => window.__r3.model.geometry.poly);
    const corner = poly.findIndex((p) => p[0] > 14 && p[1] > 15);
    await cam(page, { corner, el: -.22, r: 3.2 }); await shot(page, '04-frame-fascia-corner-below');
    await cam(page, { corner, el: .05, r: 2.6, daz: .5 }); await shot(page, '05-frame-fascia-corner-outside');
    await cam(page, { t: [15.1, 5.45, 10.4], az: Math.PI / 2 + .6, el: -.06, r: 3.4 }); await shot(page, '06-stair-opening-fascia-side');
    await cam(page, { t: [8.3, 5.45, 16.1], az: .5, el: -.06, r: 3.0 }); await shot(page, '07-stair-opening-fascia-front');
    // 4. Stair railing close-up (sloped top rail, balusters), both a Westbury and an RDI rail.
    await cam(page, { t: [7.8, 4.6, 19.6], az: Math.PI / 2, el: .12, r: 4.2 }); await shot(page, '08-stair-rail-westbury');
    await cam(page, { t: [7.8, 6.0, 18.2], az: Math.PI / 2 + .35, el: .3, r: 1.5 }); await shot(page, '09-stair-rail-westbury-closeup');
    // 5. Footings.
    await cam(page, { t: [-14, .5, 14], az: .35, el: .22, r: 4.5 }); await shot(page, '10-footing');
    await cam(page, { t: [-6, 1.4, 12], az: .2, el: .12, r: 13 }); await shot(page, '11-footings-row');
    notes.push(...errors); await ctx.close();
  }
  {
    const { ctx, page, errors } = await open(browser, withP(MS, P.dk, R.rdiBlack), desk); await to3d(page);
    await cam(page, { t: [7.8, 6.0, 18.2], az: Math.PI / 2 + .35, el: .3, r: 1.5 }); await shot(page, '12-stair-rail-rdi-closeup');
    notes.push(...errors); await ctx.close();
  }
  // L / U shapes: inside and outside corners, with a picture frame.
  for (const name of ['L-24x18', 'U-32x22']) {
    if (!ALL[name]) continue;
    const { ctx, page, errors } = await open(browser, withP(ALL[name], P.tt, null), desk); await to3d(page);
    const poly = await page.evaluate(() => window.__r3.model.geometry.poly);
    const n = poly.length, area = poly.reduce((s, q, k) => s + q[0] * poly[(k + 1) % n][1] - poly[(k + 1) % n][0] * q[1], 0);
    const concave = poly.findIndex((p, i) => { const a = poly[(i + n - 1) % n], b = poly[(i + 1) % n]; const z = (p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0]); return z * area < 0; });
    if (concave >= 0) { await cam(page, { corner: concave, el: -.1, r: 3.6 }); await shot(page, `13-${name}-inside-corner`); }
    await cam(page, { t: [0, 4, 9], az: .6, el: .5, r: 30 }); await shot(page, `14-${name}-overview`);
    notes.push(...errors); await ctx.close();
  }
  // Mobile 3D.
  {
    const { ctx, page, errors } = await open(browser, withP(MS, P.tt, R.westburyBronze), phone);
    await page.locator('#mode3d').click().catch(() => {}); await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(out, `${tag}-15-mobile-3d.png`) });
    notes.push(...errors); await ctx.close();
  }
  await browser.close();
  if (notes.length) console.log('page errors:', notes);
  console.log('screenshots written to', out);
})();
