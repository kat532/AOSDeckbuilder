'use strict';
// House Builder Final Corrections (owner, 6 Dec 2026): drawing recognises every deck edge (follows an L deck around its
// corners, carries on in line past it), a clear "tap to close" target, exact wall lengths typed on the plan, a deck edge
// used as a drawing reference keeps its ledger/framing/railing (flagged for review only), the freestanding explanation.
const test = require('node:test');
const { assert, harness, openDesign, step, intent, settle, saveFile, reopen, undo } = require('./c6-helpers');

const h = harness(test);
// L deck: the house sits in the notch against edges 3 and 4; edge 2 (railed) is in line with the house's back corner.
const LD = { shape: 'L', width: 20, depth: 16, height: 9, houseEdges: [3, 4], ledgerEdges: [3, 4], railEdges: [0, 1, 2, 5], supportMode: 'ledger' };
const pick = async (page, sel) => { const l = page.locator(`#stepContent ${sel}`).first(); assert.ok(await l.count(), sel); await l.click(); await settle(page); };
const scr = (page, x, z) => page.evaluate(([x, z]) => window.AOSDeckStudioTest.toScreen(x, z), [x, z]);
const tapW = async (page, x, z) => { const p = await scr(page, x, z); await page.mouse.move(p[0], p[1]); await page.mouse.click(p[0], p[1]); await settle(page); };
const outline = async (page) => ((await intent(page)).house?.outline || []).map(p => p.map(v => +v.toFixed(2)));
const deckSig = (page) => page.evaluate(() => { const C = window.DeckCore, q = C.sanitize(structuredClone(window.AOSDeckStudioTest.intent())), m = C.make(q);
  return JSON.stringify([q.houseEdges, q.ledgerEdges, q.railEdges, q.supportMode, m.parts.filter(p => p.group !== 'context' && p.group !== 'site').map(p => [p.kind, p.x.toFixed(3), p.z.toFixed(3), p.w.toFixed(3)].join()).sort(), m.materials]); });
const alerts = (page) => page.evaluate(() => { const C = window.DeckCore; return C.make(C.sanitize(structuredClone(window.AOSDeckStudioTest.intent()))).alerts.map(a => a.code).filter(c => /^house-/.test(c || '')); });

test('L deck with two house edges: the outline follows the deck, runs on past it, closes on the green ring; the deck never changes', async () => {
  const { page, errors } = await h.newPage();
  await openDesign(page, LD); await step(page, 1); const before = await deckSig(page);
  await pick(page, '[data-path="houseTab"][data-value="shape"]');
  assert.match(await page.locator('#stepContent').innerText(), /edge 4, edge 5/);
  assert.match(await page.locator('#stepContent').innerText(), /never changes the deck: its ledger, framing, stairs and railings/i);
  await pick(page, '[data-action="house-draw"]');
  const seed = await page.evaluate(() => window.AOSDeckStudioTest.houseDrawPts());
  // in line with deck edge 5 past the deck, around the back, then onto the line of railed edge 3 (no gap)
  await tapW(page, -19.8, 9.6); await tapW(page, -20.2, 30.3); await tapW(page, 14.2, 29.8); await tapW(page, 13.9, 16.4);
  // hovering the first corner shows the close target
  const f = await scr(page, -1.43, 16); await page.mouse.move(f[0] + 3, f[1] + 2); await settle(page);
  await page.mouse.click(f[0] + 3, f[1] + 2); await settle(page);
  const P = await outline(page);
  assert.equal(P.length, 6, JSON.stringify(P));
  const E = await page.evaluate(() => { const C = window.DeckCore, q = C.sanitize(structuredClone(window.AOSDeckStudioTest.intent())); return C.edges(C.polygon(q)).map(e => ({ a: e.a, b: e.b })); });
  const zLine = (i) => E[i].a[1];
  // starts on both deck house edges, continues exactly on the line of edge 5 past the deck, ends exactly on railed edge 3's line
  assert.deepEqual(P.slice(0, 3).map(p => p.map(v => +v.toFixed(1))), [E[3].a, E[4].a, E[4].b].map(p => p.map(v => +v.toFixed(1))).map((p, i) => i === 2 ? P[2].map(v => +v.toFixed(1)) : p));
  assert.ok(Math.abs(P[2][1] - zLine(4)) < .01 && P[2][0] < -19 && P[2][0] > -21, 'in line with deck edge 5, past the deck');
  assert.ok(Math.abs(P[5][1] - zLine(2)) < .01 && P[5][0] > 13.5 && P[5][0] < 14.5, 'on the line of deck edge 3: no gap');
  for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; assert.ok(Math.abs(p[0] - q[0]) < .01 || Math.abs(p[1] - q[1]) < .01, 'square walls'); }
  assert.equal(await deckSig(page), before, 'deck, house edges, ledgers, railings and quantities unchanged');
  assert.deepEqual(await alerts(page), ['house-wall-on-railing'], 'the railed deck edge along the house is flagged for review, not changed');
  assert.equal(seed.length, 3, 'drawing starts from both deck house edges (green)');
  // wall lengths are editable on the plan: tap the back wall's label and type 40 ft
  const box = await page.evaluate(() => window.AOSDeckStudioTest.houseDimBoxes());
  const P0 = await outline(page), zmax = Math.max(...P0.map(p => p[1])), back = P0.findIndex((p, i) => { const q = P0[(i + 1) % P0.length]; return Math.abs(p[1] - zmax) < .02 && Math.abs(q[1] - zmax) < .02; });
  assert.ok(back >= 0);
  const bb = box.find(x => x.i === back); assert.ok(bb, 'a length label on every wall');
  const rect = await page.locator('#planCanvas').boundingBox(); await page.mouse.click(rect.x + bb.x + bb.w / 2, rect.y + bb.y + bb.h / 2); await settle(page);
  const inp = page.locator('#stepContent input[data-house-len]'); assert.equal(await inp.count(), 1, 'length field for the tapped wall');
  await inp.fill("40'"); await inp.press('Enter'); await settle(page);
  const P1 = await outline(page), a = P1[back], b2 = P1[(back + 1) % P1.length];
  assert.equal(+Math.hypot(b2[0] - a[0], b2[1] - a[1]).toFixed(2), 40, JSON.stringify(P1));
  assert.equal(await deckSig(page), before, 'still unchanged after a length edit');
  // an impossible length is refused and nothing changes
  const k = JSON.stringify(P1), xmax = Math.max(...P1.map(p => p[0])), sideIdx = P1.findIndex((p, i) => { const q = P1[(i + 1) % P1.length]; return Math.abs(p[0] - xmax) < .02 && Math.abs(q[0] - xmax) < .02; });
  await page.evaluate((i) => window.AOSDeckStudioTest.selectHouseWall(i), sideIdx); await settle(page);
  await page.locator('#stepContent input[data-house-len]').fill('6"'); await page.locator('#stepContent [data-action="house-wall-length"]').click(); await settle(page);
  assert.equal(JSON.stringify(await outline(page)), k);
  // 3D renders; save and reopen keep the house
  await page.locator('#mode3d').click(); await settle(page);
  const A = await intent(page); const file = await saveFile(page); const r = await reopen(h, file.file); const B = await intent(r.page);
  assert.deepEqual(B.house, A.house); assert.deepEqual(errors, []);
});

test('freestanding deck: House & roof explains that the red + edges attach the house, and links to them', async () => {
  const { page, errors } = await h.newPage();
  await openDesign(page, { ...LD, houseEdges: [], ledgerEdges: [], railEdges: [0, 1, 2, 3, 4, 5], supportMode: 'posts' }); await step(page, 1);
  await pick(page, '[data-path="houseTab"][data-value="shape"]');
  assert.match(await page.locator('#stepContent').innerText(), /mark where the deck meets the house/i);
  await pick(page, '[data-action="house-go-walls"]');
  assert.match(await page.locator('#stepContent').innerText(), /These edges attach the deck to the house/);
  assert.deepEqual(errors, []);
});

test('ledger on a deck edge the drawn house runs along: only on an explicit choice (Framing), it becomes a fastened house wall', async () => {
  const { page, errors } = await h.newPage();
  const house = { mode: 'full', outline: [[-1.4286, 16], [-1.4286, 9.2857], [-19.9, 9.2857], [-19.9, 30.5], [14.1, 30.5], [14.1, 16]] };
  await openDesign(page, { ...LD, house }); await step(page, 1);
  await pick(page, '[data-path="houseTab"][data-value="shape"]');
  assert.match(await page.locator('#stepContent').innerText(), /Another deck edge sits against the house: edge 3/, 'the unfastened edge is pointed out where the house is drawn');
  assert.equal(await page.locator('#stepContent [data-action="house-fasten"]').count(), 1);
  await step(page, 6);
  let q = await intent(page); assert.deepEqual([q.houseEdges, q.ledgerEdges, q.railEdges].map(x => [...x]), [[3, 4], [3, 4], [0, 1, 2, 5]], 'drawing alone changed nothing');
  assert.match(await page.locator('#stepContent').innerText(), /along the drawn house/i);
  await pick(page, '[data-action="ledger-toggle"][data-edge="2"]');
  q = await intent(page);
  assert.ok(q.houseEdges.includes(2) && q.ledgerEdges.includes(2) && !q.railEdges.includes(2), JSON.stringify([q.houseEdges, q.ledgerEdges, q.railEdges]));
  assert.deepEqual(await alerts(page), [], 'no review left: the edge is now a house wall on the outline');
  // and it can be taken off again like any house wall's ledger
  await pick(page, '[data-action="ledger-toggle"][data-edge="2"]');
  q = await intent(page); assert.ok(q.houseEdges.includes(2) && !q.ledgerEdges.includes(2));
  // the House & roof prompt fastens in one tap too (fresh project)
  const p2 = (await h.newPage()).page; await openDesign(p2, { ...LD, house }); await step(p2, 1);
  await pick(p2, '[data-path="houseTab"][data-value="shape"]'); await pick(p2, '[data-action="house-fasten"]');
  const q2 = await intent(p2); assert.ok(q2.houseEdges.includes(2) && q2.ledgerEdges.includes(2) && !q2.railEdges.includes(2));
  assert.equal(await p2.locator('#stepContent [data-action="house-fasten"]').count(), 0, 'prompt gone once fastened');
  assert.deepEqual(errors, []);
});

test('brick siding draws a brick pattern in 3D (not a flat colour), near and at the default house distance', async () => {
  const { page, errors } = await h.newPage();
  await openDesign(page, { shape: 'rectangle', width: 16, depth: 12, height: 9, houseEdges: [0], ledgerEdges: [0], railEdges: [1, 2, 3], supportMode: 'ledger', siding: 'brick', house: { mode: 'full', outline: [[-20, 0], [20, 0], [20, -28], [-20, -28]] } });
  await page.locator('#mode3d').click(); await settle(page);
  const spread = async (fx = .78, fy = .22) => { const b64 = (await page.locator('#glCanvas').screenshot()).toString('base64');
    return page.evaluate(async ([b64, fx, fy]) => { const img = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob()), c = new OffscreenCanvas(img.width, img.height), x = c.getContext('2d'); x.drawImage(img, 0, 0);
      // a patch of wall above and to the right of the deck
      const d = x.getImageData(Math.round(img.width * fx), Math.round(img.height * fy), 40, 30).data, L = []; for (let k = 0; k < d.length; k += 4) L.push(.299 * d[k] + .587 * d[k + 1] + .114 * d[k + 2]);
      const m = L.reduce((a, v) => a + v, 0) / L.length; return Math.sqrt(L.reduce((a, v) => a + (v - m) ** 2, 0) / L.length); }, [b64, fx, fy]); };
  await page.evaluate(() => window.AOSDeckStudioTest.setCamera([0, 8, -2], 25, .5, .25)); await settle(page);
  const near = await spread();
  await page.evaluate(() => window.AOSDeckStudioTest.setCamera([0, 8, -2], 55, .5, .25)); await settle(page);
  const mid = await spread(.74, .52);
  assert.ok(near > 6 && mid > 4, `brick texture visible (luminance spread near ${near.toFixed(1)}, mid ${mid.toFixed(1)})`);
  assert.deepEqual(errors, []);
});

test('a house wall covering only part of a deck edge: "Fasten that part" adds a corner, ledger on that part, railing stays on the rest', async () => {
  const { page, errors } = await h.newPage();
  const D2 = { shape: 'rectangle', width: 16, depth: 12, height: 9, houseEdges: [0], ledgerEdges: [0], railEdges: [1, 2, 3], supportMode: 'ledger', house: { mode: 'full', outline: [[-8, 0], [8, 0], [8, -20], [-30, -20], [-30, 5], [-8, 5]] } };
  // the house wall at the left runs along the first 5 ft of deck edge 4 (12 ft long)
  await openDesign(page, D2); await step(page, 1);
  const area = () => page.evaluate(() => { const C = window.DeckCore, p = C.polygon(C.sanitize(structuredClone(window.AOSDeckStudioTest.intent()))); let a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; } return +(Math.abs(a) / 2).toFixed(3); });
  const a0 = await area();
  await pick(page, '[data-path="houseTab"][data-value="shape"]');
  assert.match(await page.locator('#stepContent').innerText(), /covers part of a deck edge/i);
  assert.match(await page.locator('#stepContent').innerText(), /5′ 0″ of 12′ 0″/);
  await pick(page, '[data-action="house-fasten-part"][data-edge="3"]');
  const q = await intent(page), C = await page.evaluate(() => { const C = window.DeckCore, q = C.sanitize(structuredClone(window.AOSDeckStudioTest.intent())); return C.edges(C.polygon(q)).map(e => ({ i: e.i, a: e.a.map(v => +v.toFixed(2)), b: e.b.map(v => +v.toFixed(2)), len: +e.len.toFixed(2) })); });
  assert.equal(C.length, 5, 'one corner added on the deck edge');
  assert.equal(await area(), a0, 'the deck size and shape are unchanged');
  const part = C.find(e => Math.abs(e.len - 5) < .01 && e.a[0] === -8 && e.b[0] === -8), rest = C.find(e => Math.abs(e.len - 7) < .01 && e.a[0] === -8);
  assert.ok(part && rest, JSON.stringify(C));
  assert.ok(q.houseEdges.includes(part.i) && q.ledgerEdges.includes(part.i) && !q.railEdges.includes(part.i), 'the part against the house is fastened');
  assert.ok(q.railEdges.includes(rest.i) && !q.houseEdges.includes(rest.i), 'the rest keeps its railing');
  assert.deepEqual(await alerts(page), []);
  assert.equal(await page.locator('#stepContent [data-action="house-fasten-part"]').count(), 0);
  // one undo puts everything back
  await page.keyboard.press('Control+z'); await settle(page);
  const back = await intent(page); assert.deepEqual([[...back.houseEdges], [...back.railEdges]], [[0], [1, 2, 3]]);
  // Framing: tapping the partly-covered edge on the plan does the same
  await step(page, 6);
  const mid = await page.evaluate(() => window.AOSDeckStudioTest.toScreen(-8, 9.5)); await page.mouse.click(mid[0], mid[1]); await settle(page);
  const q3 = await intent(page); assert.equal(q3.houseEdges.length, 2, JSON.stringify(q3.houseEdges)); assert.equal(q3.ledgerEdges.length, 2);
  assert.deepEqual(errors, []);
});

// Owner (6 Dec 2026, f0aa2d6 report): partial attachment worked on one side only. Cause: after the second split, the
// edge remap copied a fastened piece's house wall / ledger onto every edge on the same line (its railed neighbour too).
// Both sides, both orders, rectangle / L / T, with stairs, undo and save/reopen.
for (const [shape, W, D0, stairEdge, cover] of [['rectangle', 16, 12, 2, 5], ['L', 20, 16, 2, 5], ['T', 20, 16, 4, 4]]) for (const order of ['left-first', 'right-first']) {
  test(`partial house attachment, ${shape} deck, ${order}: both sides split, fastened and railed the same way`, async () => {
    const { page, errors } = await h.newPage(), hw = W / 2;
    const design = { shape, width: W, depth: D0, height: 9, houseEdges: [0], ledgerEdges: [0], supportMode: 'ledger', staircases: [{ id: 's', edge: stairEdge, width: 4, offset: 0, enabled: true, rails: { left: true, right: true } }],
      house: { mode: 'full', outline: [[-hw - 20, cover], [-hw, cover], [-hw, 0], [hw, 0], [hw, cover], [hw + 20, cover], [hw + 20, -20], [-hw - 20, -20]] } };
    await openDesign(page, design); await step(page, 1); await pick(page, '[data-path="houseTab"][data-value="shape"]');
    const snap = () => page.evaluate(() => { const C = window.DeckCore, q = C.sanitize(structuredClone(window.AOSDeckStudioTest.intent())), p = C.polygon(q), es = C.edges(p), m = C.make(q);
      let a = 0; for (let i = 0; i < p.length; i++) { const r = p[(i + 1) % p.length]; a += p[i][0] * r[1] - r[0] * p[i][1]; }
      const E = (i) => ({ x: +es[i].mid[0].toFixed(2), z0: +Math.min(es[i].a[1], es[i].b[1]).toFixed(2), z1: +Math.max(es[i].a[1], es[i].b[1]).toFixed(2), vertical: Math.abs(es[i].t[0]) < 1e-6 });
      return { area: +(Math.abs(a) / 2).toFixed(3), house: q.houseEdges.map(E), ledger: q.ledgerEdges.map(E), railSides: q.railEdges.map(E).filter(e => e.vertical && Math.abs(Math.abs(e.x) - window.__hw) < .01),
        stairs: q.staircases.map(s => { const e = es[s.edge]; return [+e.mid[0].toFixed(2), +e.mid[1].toFixed(2), s.width, +s.offset.toFixed(2)]; }),
        posts: m.parts.filter(x => x.kind === 'railing-post').map(x => [+x.x.toFixed(2), +x.z.toFixed(2)]), codes: m.alerts.map(x => x.code).filter(c => /^house-/.test(c || '')) }; });
    await page.evaluate((hw) => { window.__hw = hw; }, hw);
    const before = await snap(), saved0 = JSON.stringify(await intent(page));
    const fasten = async (side) => { const ds = await page.evaluate(() => { const C = window.DeckCore, q = C.sanitize(structuredClone(window.AOSDeckStudioTest.intent())), es = C.edges(C.polygon(q));
      return [...document.querySelectorAll('#stepContent [data-action="house-fasten-part"]')].map(b => ({ edge: +b.dataset.edge, x: es[+b.dataset.edge].mid[0] })); });
      const d = ds.find(x => (side === 'left' ? x.x < 0 : x.x > 0)); assert.ok(d, `${side} part offered: ${JSON.stringify(ds)}`);
      await pick(page, `[data-action="house-fasten-part"][data-edge="${d.edge}"]`); };
    const sides = order === 'left-first' ? ['left', 'right'] : ['right', 'left'];
    await fasten(sides[0]); await fasten(sides[1]);
    const s = await snap();
    assert.equal(s.area, before.area, 'deck size and shape unchanged');
    assert.deepEqual(s.stairs, before.stairs, 'stairs unchanged');
    const sideHouse = s.house.filter(e => e.vertical).sort((a, b) => a.x - b.x);
    assert.deepEqual(sideHouse, [{ x: -hw, z0: 0, z1: cover, vertical: true }, { x: hw, z0: 0, z1: cover, vertical: true }], 'exactly the covered part of each side is a house wall');
    assert.deepEqual(s.ledger.filter(e => e.vertical).sort((a, b) => a.x - b.x), sideHouse, 'ledger only on those parts');
    assert.deepEqual(s.railSides.sort((a, b) => a.x - b.x).map(e => [e.x, e.z0]), [[-hw, cover], [hw, cover]], 'the rest of each side keeps its railing, starting at the house wall');
    // railing posts on the two sides mirror each other, and the first post on each side stands at the house corner
    const side = (sg) => s.posts.filter(p => Math.abs(Math.abs(p[0]) - (hw - .23)) < .05 && Math.sign(p[0]) === sg).map(p => p[1]).sort((a, b) => a - b);
    if (shape !== 'L') assert.deepEqual(side(-1), side(1), 'left and right posts mirror'); // an L deck's left side is shorter
    for (const sg of [-1, 1]) assert.ok(Math.abs(side(sg)[0] - cover) < .01, `first ${sg < 0 ? 'left' : 'right'} post at the house corner (z=${cover}): ${side(sg)}`);
    assert.ok(s.posts.every(p => !(Math.abs(Math.abs(p[0]) - (hw - .23)) < .05 && p[1] < cover - .01)), 'no railing post along the house wall');
    assert.deepEqual(s.codes, [], 'no house review left');
    // save / reopen keeps it; undo twice returns the original exactly
    const A = await intent(page), file = await saveFile(page), r = await reopen(h, file.file); assert.deepEqual(await intent(r.page), A);
    await undo(page); await undo(page); assert.equal(JSON.stringify(await intent(page)), saved0, 'two undos restore the original');
    assert.deepEqual(errors, []);
  });
}
