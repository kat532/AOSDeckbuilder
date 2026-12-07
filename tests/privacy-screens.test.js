'use strict';
// Step 8 Privacy & Screens (owner, 5 Dec 2026). Optional: nothing by default. RDI Privacy Rail may replace a standard
// railing section on a level, non-house, non-stair deck edge — also as the guard on an elevated deck, within RDI's PE
// evaluation (4/8/2026): panel height limits, 30 in. clear posts for full height, 2x8 blocking, posts up to 15 ft above
// grade (owner correction, 5 Dec 2026). RDI Freestyle decorative screens are separate: freestanding Horizontal Frame Kits
// placed, rotated and sized by whole panels, with collisions warned. Removing privacy restores the original railing.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { loadEngine, ROOT } = require('./engine');
const { designs } = require('./baseline/designs');

const W = loadEngine(), core = W.DeckCore;
const CAT = JSON.parse(fs.readFileSync(path.join(ROOT, 'catalog', 'aos-product-catalog.json'), 'utf8'));
const withHook = (fn) => { W.DeckAppearance = W.AOSAppearance.create(CAT); try { return fn(); } finally { delete W.DeckAppearance; } };
const make = (d) => JSON.parse(JSON.stringify(core.make(core.sanitize(structuredClone(d)))));
const count = (m, re) => m.parts.filter(p => re.test(p.kind)).length;
const codes = (m) => m.alerts.map(a => a.code).filter(c => /^privacy/.test(c || ''));
const deck = (h, privacy, x = {}) => ({ ...core.sanitize({}), shape: 'rectangle', width: 16, depth: 12, height: h, houseEdges: [0], ledgerEdges: [0], railEdges: [1, 2, 3],
  staircases: [{ id: 's', edge: 2, width: 4, offset: 4, enabled: true, rails: { left: true, right: true } }], ...(privacy ? { privacy } : {}), ...x });
const FULL = { configurationId: 'full-solid', frameFinishId: 'rdi-privacy--matte-black', infillFinishId: 'rdi-privacy-infill--coastal-cedar' };
const LEGACY = { id: 'a', edge: 3, offset: 0, setback: 1, panelId: 'rdi-screen--boardwalk-2x4', color: 'Black', panels: 3 };
const SCR = (x = {}) => ({ id: 'a', cx: 0, cz: 6, angle: 0, panelId: 'rdi-screen--boardwalk-2x4', color: 'Black', rows: 3, runs: 1, ...x });
const conflicts = (m) => m.alerts.filter(a => a.code === 'privacy-screen-collision').map(a => a.message);

test('library: Privacy Rail guard evaluation from the RDI PE report; Freestyle frame kits from the 2026 catalog', () => {
  const P = CAT.privacy, g = P.privacyRail.guardEvaluation;
  assert.equal(P.privacyRail.isGuard, 'verified-conditional');
  assert.deepEqual(g.src, ['rdi-privacy-pe-2026', 'rdi-privacy-install']);
  assert.deepEqual([g.loads.topRailPointLb, g.loads.topRailPlf, g.maxPanelHeightIn.half, g.maxPanelHeightIn.full, g.wind.maxHeightAboveGradeFt], [200, 50, 42, 72, 15]);
  assert.deepEqual(g.maxClearSpacingByPanelHeightIn.map(r => r.clearIn), [64, 50, 38, 30]);
  assert.deepEqual(P.privacyRail.configurations.map(c => c.id), ['full-solid', 'full-screen-top', 'full-screen-bottom', 'half-42', 'half-36', 'half-42-screen', 'half-36-screen']);
  assert.deepEqual(P.privacyRail.screenInfill.panelIds, ['rdi-screen--boardwalk-3x6', 'rdi-screen--sanibel-3x6', 'rdi-screen--river-rock-3x6', 'rdi-screen--optic-3x6']);
  assert.equal(P.freestyle.isGuard, 'not-assumed', 'decorative screens are never guards');
  assert.match(P.freestyle.layout.orientation, /stacked/);
  assert.equal(P.freestyle.frames.find(f => f.id === 'fs-frame-2x4-kit').maxPanelsStacked, 3);
  assert.equal(P.freestyle.frames.find(f => f.id === 'fs-frame-3x6-kit').maxPanelsStacked, 2);
  assert.equal(P.freestyle.panels.length, 10);
});

test('default: no privacy anywhere; legacy saved designs produce identical output with the hook installed', () => withHook(() => {
  for (const [name, d] of Object.entries(designs(W))) {
    const m = make(d);
    assert.equal(count(m, /^(privacy|screen)-/), 0, name);
    assert.deepEqual(codes(m), [], name);
    assert.equal(m.materials.privacy, undefined, name);
  }
  assert.equal(core.sanitize({}).privacy, undefined, 'new projects start with no privacy products');
}));

test('Privacy Rail replaces the railing on a low deck; full height at max. 30 in. clear; blocking counted; railing restored on removal', () => withHook(() => {
  const plain = make(deck(2)), withPv = make(deck(2, { rail: { 1: FULL } }));
  const r = withPv.materials.privacy.rail[0];
  assert.ok(r.clearSpacingIn <= 30 + 1e-6 && r.maxClearSpacingIn === 30, `full-height clear spacing ${r.clearSpacingIn}`);
  assert.equal(count(withPv, /^privacy-post$/), r.posts.end + r.posts.mid + r.posts.corner);
  assert.equal(r.infillBoards, r.modules * 11);
  assert.deepEqual(r.blocking, { blocks2x8: (r.posts.end + r.posts.mid) * 2, screwsMin: (r.posts.end + r.posts.mid) * 6 });
  assert.equal(r.usedAsGuard, false);
  assert.ok(withPv.stats.deckRailLF < plain.stats.deckRailLF - 10, 'edge 2 railing LF removed from the railing takeoff');
  assert.equal(r.frame, 'Matte Black'); assert.equal(r.infill, 'Coastal Cedar');
  const half = make(deck(2, { rail: { 1: { ...FULL, configurationId: 'half-42' } } })).materials.privacy.rail[0];
  assert.ok(half.clearSpacingIn <= 64 && half.clearSpacingIn > 30, 'half height uses the 64 in. spacing');
  const saved = core.sanitize(deck(2, { rail: { 1: FULL } }));
  assert.deepEqual([...saved.railEdges], [1, 2, 3]);
  assert.deepEqual(make({ ...saved, privacy: undefined }).parts, plain.parts);
}));

test('elevated decks: Privacy Rail serves as the guard (48 in. and 8 ft) with a review warning; railing replaced', () => withHook(() => {
  for (const h of [4, 8]) for (const id of ['full-solid', 'half-42', 'half-36', 'full-screen-top']) {
    const m = make(deck(h, { rail: { 1: { ...FULL, configurationId: id } } })), plainH = make(deck(h));
    assert.ok(count(m, /^privacy-post$/) > 0, `${h} ft ${id} placed`);
    assert.ok(codes(m).includes('privacy-guard-review'), `${h} ft ${id} guard review`);
    assert.ok(!codes(m).includes('privacy-guard-required'));
    assert.equal(m.materials.privacy.rail[0].usedAsGuard, true);
    assert.ok(m.stats.deckRailLF < plainH.stats.deckRailLF - 10, 'the railing on that edge is replaced');
  }
  const bottom = make(deck(4, { rail: { 1: { ...FULL, configurationId: 'full-screen-bottom' } } }));
  assert.ok(codes(bottom).includes('privacy-guard-infill'), 'decorative panel inside the guard zone: 4 in. sphere check');
  assert.ok(!codes(make(deck(4, { rail: { 1: { ...FULL, configurationId: 'full-screen-top' } } }))).includes('privacy-guard-infill'));
  assert.ok(codes(make(deck(2, { rail: { 1: FULL } }))).includes('privacy-wind-review'));
}));

test('limits: never on stairs or house walls; beyond the 15 ft evaluated height it is not placed', () => withHook(() => {
  for (const h of [2, 6]) {
    const stair = make(deck(h, { rail: { 2: FULL } }));
    assert.ok(codes(stair).includes('privacy-stair-edge')); assert.equal(count(stair, /^privacy-post$/), 0);
  }
  const house = make(deck(2, { rail: { 0: FULL } }));
  assert.ok(codes(house).includes('privacy-edge-invalid')); assert.equal(count(house, /^privacy-post$/), 0);
  const tall = make(deck(16, { rail: { 1: FULL } })), plainTall = make(deck(16));
  assert.ok(codes(tall).includes('privacy-outside-evaluation'));
  assert.equal(count(tall, /^privacy-/), 0);
  assert.equal(tall.stats.deckRailLF, plainTall.stats.deckRailLF, 'guard railing stays in place');
  assert.equal(core.privacyGuardCheck(14, { heightIn: 72, label: 'x' }, { guardVerified: true, guard: CAT.privacy.privacyRail.guardEvaluation }).ok, true);
  assert.equal(core.privacyGuardCheck(4, { heightIn: 72, label: 'x' }, { guardVerified: false, guard: null }).code, 'privacy-guard-required', 'no evaluation in the library → refused');
}));

test('mixing: privacy edges share one corner post; next to standard railing there is no doubled post', () => withHook(() => {
  const adj = make(deck(2, { rail: { 1: FULL, 2: FULL } }, { staircases: [] }));
  assert.equal(adj.materials.privacy.rail.reduce((n, r) => n + r.posts.corner, 0), 1);
  for (const m of [adj, make(deck(4, { rail: { 1: FULL } })), make(deck(2, { rail: { 1: FULL, 3: { ...FULL, configurationId: 'half-42' } } }, { staircases: [] }))]) {
    const rp = m.parts.filter(p => /railing-post/.test(p.kind)), pp = m.parts.filter(p => p.kind === 'privacy-post');
    for (const a of pp) for (const b of rp) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) >= (b.w + Math.min(a.w, a.d)) / 2, `privacy post at ${a.x},${a.z} clears railing post`);
  }
}));

test('legacy freestanding screens: Horizontal Frame Kit, panels stacked landscape; size changes by whole panels; line post kits; takeoff', () => withHook(() => {
  const m = make(deck(2, { screens: [SCR({ rows: 3, runs: 2 })] })), s = m.materials.privacy.screens[0], g = m.geometry.screens[0];
  assert.equal(count(m, /^screen-post$/), 3, 'two end posts + one line post');
  assert.deepEqual([s.rows, s.runs, s.panels, s.linePostKits, s.frameKit.sku, s.linePostKit.sku, s.panelSku], [3, 2, 6, 1, '73050431', '73050432', '73042822']);
  assert.ok(Math.abs(g.W - (2 * 47.88 + 3 * 2) / 12) < 1e-6, 'width = whole panels + 2 in. posts');
  assert.ok(Math.abs(g.Ht - (4 + 3 * 23.88 + 4 * 1.5) / 12) < 1e-6, 'height = stacked panels + channels + gap');
  const big = make(deck(2, { screens: [SCR({ panelId: 'rdi-screen--optic-3x6', rows: 3, runs: 1 })] })).materials.privacy.screens[0];
  assert.equal(big.rows, 2, '3x6 frame holds two panels at most'); assert.equal(big.frameKit.sku, '73050434');
  assert.ok(codes(make(deck(2, { screens: [SCR({ color: null })] }))).includes('privacy-screen-color'));
}));

test('patterns: each Decorative Screen Panel is a cut sheet (solid bands minus the cut pattern), inside the panel, deterministic', () => {
  const sigs = new Set();
  for (const P of CAT.privacy.freestyle.panels) {
    const S = core.screenSheet(P.name, P.size, null, P.cut), L = Math.max(...P.actualIn.slice(0, 2)), H = Math.min(...P.actualIn.slice(0, 2));
    assert.equal(S, core.screenSheet(P.name, P.size, null, P.cut), 'cached');
    // free-form designs use the product cut layout modeled from RDI's catalog drawing (owner, 6 Dec 2026: accuracy first)
    if (['Sprig', 'Sanibel', 'Freesia', 'River Rock'].includes(P.name)) { assert.ok(P.cut && P.cut.rows >= 100, `${P.name} ${P.size} has a cut layout`); assert.equal(S.source, 'cut-layout'); } assert.ok(Math.abs(S.W - L) < .2 && Math.abs(S.H - H) < .2, `${P.name} size`);
    assert.ok(S.quads.length > 50 && S.holes > 10, `${P.name} has a real pattern`);
    let area = 0;
    for (const q of S.quads) { for (let k = 0; k < 8; k += 2) assert.ok(Math.abs(q[k]) <= S.W / 2 + 1e-6 && Math.abs(q[k + 1]) <= S.H / 2 + 1e-6);
      area += ((q[2] - q[0]) + (q[4] - q[6])) / 2 * (q[5] - q[1]); }
    const fill = area / (S.W * S.H); assert.ok(fill > .3 && fill < .9, `${P.name} ${P.size} solid fraction ${fill.toFixed(2)}`);
    sigs.add(`${S.quads.length}:${S.holes}`);
    const cropped = core.screenSheet(P.name, P.size, [30, S.H], P.cut); assert.ok(cropped.quads.every((q) => Math.abs(q[0]) <= 15 + 1e-6 && Math.abs(q[2]) <= 15 + 1e-6), 'trim crops, never stretches');
  }
  assert.equal(sigs.size, 10, 'every pattern differs');
});

test('Privacy Rail screen infill: 3x6 panel per section via the adapter kit — full top/bottom, half sections; pattern, color, SKUs', () => withHook(() => {
  const rail = (c, x = {}) => make(deck(4, { rail: { 1: { ...FULL, configurationId: c, screenPanelId: 'rdi-screen--river-rock-3x6', screenColor: 'Black', ...x } } }));
  for (const c of ['full-screen-top', 'full-screen-bottom', 'half-42-screen', 'half-36-screen']) {
    const m = rail(c), r = m.materials.privacy.rail[0], panels = m.parts.filter((p) => p.kind === 'privacy-screen');
    assert.equal(panels.length, r.modules, `${c}: one panel per section`);
    assert.ok(panels.every((p) => p.sheet && p.sheet.quads.length > 20 && p.color === panels[0].color), `${c}: drawn as the cut pattern`);
    assert.deepEqual([r.screenPanel.pattern, r.screenPanel.color, r.screenPanel.sku, r.screenPanel.adapterSku, r.decorativePanels, r.panelAdapters], ['River Rock', 'Black', '73045667', '73044015', r.modules, r.modules]);
    assert.ok(codes(m).includes('privacy-guard-review'), `${c}: guard use flagged for review`);
  }
  assert.equal(rail('half-42-screen').materials.privacy.rail[0].infillBoards, 0, 'half section: the panel is the infill');
  assert.ok(codes(rail('half-42-screen')).includes('privacy-guard-infill'), 'panel in the guard zone: 4 in. sphere check');
  assert.ok(!codes(rail('full-screen-top')).includes('privacy-guard-infill'));
  assert.ok(codes(rail('full-screen-top')).includes('privacy-screen-trim'), 'full height at 30 in. clear trims the 68 in. panel');
  assert.ok(codes(rail('half-42-screen', { screenColor: null })).includes('privacy-screen-color'), 'no preselected color (D-05)');
  const white = rail('half-42-screen', { screenPanelId: 'rdi-screen--boardwalk-3x6', screenColor: 'White' }).materials.privacy.rail[0].screenPanel;
  assert.deepEqual([white.pattern, white.sku], ['Boardwalk', '73045664']);
  const wrong = rail('half-42-screen', { screenPanelId: 'rdi-screen--sanibel-2x4' }).materials.privacy.rail[0].screenPanel;
  assert.equal(wrong.pattern, 'Boardwalk', 'only 3x6 panels fit the adapter kit');
  assert.ok(codes(make(deck(4, { rail: { 2: { ...FULL, configurationId: 'half-42-screen' } } }))).includes('privacy-stair-edge'), 'never on stairs');
}));

test('legacy freestanding screens: collisions with railing, stairs, doors and other screens are warned; off the deck is not placed', () => withHook(() => {
  assert.deepEqual(conflicts(make(deck(4, { screens: [SCR()] }))), []);
  assert.match(conflicts(make(deck(4, { screens: [SCR({ cx: 7.7, angle: 90, rows: 2 })] }))).join(), /railing on edge 2/);
  assert.match(conflicts(make(deck(4, { screens: [SCR({ cx: -4, cz: 10.8 })] }))).join(), /blocks the stairs on edge 3/);
  assert.match(conflicts(make(deck(4, { screens: [SCR(), SCR({ id: 'b', cx: 1, angle: 90 })] }))).join(), /overlaps another screen/);
  const door = make(deck(4, { screens: [SCR({ cz: 1.2 })] }, { openings: [{ id: 'd', type: 'door', edge: 0, offset: 0, width: 3, height: 6.67 }] }));
  assert.match(conflicts(door).join(), /door|house/);
  const off = make(deck(4, { screens: [SCR({ cx: 7, angle: 0 })] }));
  assert.ok(codes(off).includes('privacy-screen-outside')); assert.equal(count(off, /^screen-/), 0);
  // on the guard-required deck screens never replace the railing
  assert.equal(make(deck(4, { screens: [SCR()] })).stats.deckRailLF, make(deck(4)).stats.deckRailLF);
}));

test('screens: older saves (edge/offset/setback/panels) still load and place', () => withHook(() => {
  const m = make(deck(2, { screens: [LEGACY] })), s = m.materials.privacy.screens[0];
  assert.equal(count(m, /^screen-post$/), 2); assert.equal(s.rows, 3);
  assert.equal(m.geometry.screens[0].angle, 270, 'square to edge 4');
}));

test('review acknowledgement only changes the wording of the technical-review alert', () => withHook(() => {
  const a = make(deck(2, { rail: { 1: FULL } })), b = make(deck(2, { rail: { 1: FULL }, reviewAck: true }));
  const msg = (m) => m.alerts.find(x => x.code === 'privacy-technical-review').message;
  assert.doesNotMatch(msg(a), /acknowledged/); assert.match(msg(b), /acknowledged by James/);
  assert.deepEqual(a.parts, b.parts);
}));

test('without the presentation hook the engine ignores privacy (structure-only consumers unchanged)', () => {
  const m = make(deck(2, { rail: { 1: FULL }, screens: [SCR()] }));
  assert.equal(count(m, /^(privacy|screen)-/), 0);
});

test('Screen Frame on a railing edge: any design, whole panels centred; inside the railing where a guard is required, replaces it on a low deck; never on stairs', () => withHook(() => {
  const F = (h, edge, x) => make(deck(h, { rail: { [edge]: { assembly: 'frame', panelId: 'rdi-screen--aztek-2x4', color: 'Black', rows: 2, ...x } } }));
  const guard = F(4, 1), plain4 = make(deck(4)), s = guard.materials.privacy.screens[0];
  assert.deepEqual([s.edge, s.pattern, s.size, s.rows, s.keepsRailing, s.replacesRailing], [1, 'Aztek', '2x4', 2, true, false]);
  assert.ok(s.runs >= 1 && s.openEachEndIn >= 0, 'whole panels, centred');
  assert.equal(guard.stats.deckRailLF, plain4.stats.deckRailLF, 'the railing stays as the guard');
  assert.ok(codes(guard).includes('privacy-frame-inside'));
  assert.ok(guard.parts.filter((p) => /^screen-/.test(p.kind)).every((p) => p.pvEdge === 1), 'tagged to its edge for selection');
  const low = F(2, 1), plain2 = make(deck(2));
  assert.ok(low.stats.deckRailLF < plain2.stats.deckRailLF - 10, 'replaces the railing on a low deck');
  assert.ok(codes(low).includes('privacy-frame-replace'));
  assert.ok(codes(F(4, 2)).includes('privacy-stair-edge')); assert.equal(count(F(4, 2), /^screen-/), 0);
  const big = F(4, 3, { panelId: 'rdi-screen--river-rock-3x6', rows: 3 }).materials.privacy.screens[0];
  assert.deepEqual([big.size, big.rows, big.frameKit.sku], ['3x6', 2, '73050434'], '3x6 frame holds two panels');
  // every design is reachable on an edge through one of the two assemblies
  for (const P of CAT.privacy.freestyle.panels) assert.ok(count(F(4, 1, { panelId: P.id, color: P.colors[0] }), /^screen-panel$/) > 0, P.id);
}));


// Privacy Screen Cleanup (owner, 6 Dec 2026): customers are offered Privacy Rail full 72 / half 42 / half 36 with vinyl
// boards only. Decorative screens (Privacy Rail screen infill, the edge Screen Frame, freestanding dividers) are hidden until
// verified; their manufacturer data stays in the library, and a saved selection is kept as saved and flagged for review.
test('launch availability: only the three Privacy Rail board configurations are offered; manufacturer data is kept', () => {
  const AV = CAT.privacy.availability;
  assert.deepEqual(AV.offered, { privacyRailConfigurations: ['full-solid', 'half-42', 'half-36'], screenFrame: false, freestandingDividers: false });
  assert.equal(AV.status, 'owner-approved');
  // nothing removed from the manufacturer data
  assert.equal(CAT.privacy.privacyRail.configurations.length, 7);
  assert.equal(CAT.privacy.freestyle.panels.length, 10);
  assert.deepEqual(CAT.privacy.privacyRail.screenInfill.panelIds.length, 4);
  assert.ok(CAT.privacy.freestyle.frames.some(f => f.sku === '73050431') && CAT.privacy.freestyle.frames.some(f => f.sku === '73050434'));
  const lib = JSON.parse(fs.readFileSync(path.join(ROOT, 'catalog', 'library-v1.2', 'rdi-privacy.json'), 'utf8'));
  assert.equal(lib.systems.find(s => s.id === 'rdi-privacy-rail').configurations.length, 7);
  assert.equal(lib.systems.find(s => s.id === 'rdi-freestyle-screens').panels.length, 10);
});

test('launch availability: offered Privacy Rail is not flagged; quantities match what is drawn at every height', () => {
  for (const cfg of ['full-solid', 'half-42', 'half-36']) for (const h of [2, 9]) withHook(() => {
    const m = make(deck(h, { rail: { 1: { configurationId: cfg }, 3: { configurationId: cfg } } }));
    assert.ok(!codes(m).includes('privacy-unavailable'), `${cfg} @${h}: offered`);
    const R = m.materials.privacy.rail, sum = (f) => R.reduce((a, r) => a + f(r), 0);
    assert.equal(count(m, /^privacy-post$/), sum(r => r.posts.end + r.posts.mid + r.posts.corner), `${cfg} @${h}: posts`);
    assert.equal(count(m, /^privacy-board$/), sum(r => r.infillBoards), `${cfg} @${h}: infill boards`);
    assert.equal(count(m, /^privacy-rail$/), 2 * sum(r => r.railKits), `${cfg} @${h}: rail kits (top + bottom rail each)`);
    assert.equal(count(m, /^privacy-screen$|^screen-/), 0, 'no decorative panels');
    const top = Math.max(...m.parts.filter(p => /^privacy-/.test(p.kind)).map(p => p.y + p.h / 2));
    assert.ok(top <= h + (cfg === 'full-solid' ? 6 : 3.5) + .01, `${cfg} @${h}: nothing above the Privacy Rail (${top})`);
  });
});

test('launch availability: saved decorative selections are kept exactly as saved and flagged for review, never replaced', () => {
  const saved = { rail: { 1: { configurationId: 'half-42-screen', screenPanelId: 'rdi-screen--sanibel-3x6', screenColor: 'Black' }, 3: { assembly: 'frame', panelId: 'rdi-screen--morse-2x4', color: 'Black', rows: 3 } },
    screens: [SCR({ id: 'd1', cz: 5 })] };
  withHook(() => {
    const d = deck(4, saved), m = make(d);
    assert.deepEqual(core.sanitize(structuredClone(d)).privacy, saved, 'the saved selection itself is untouched');
    assert.ok(count(m, /^privacy-screen$/) > 0 && count(m, /^screen-panel$/) > 0, 'still drawn as saved');
    assert.ok(m.materials.privacy.rail.some(r => r.configurationId === 'half-42-screen') && m.materials.privacy.screens.length === 2, 'still counted as saved');
    const a = m.alerts.find(x => x.code === 'privacy-unavailable');
    assert.ok(a && a.level === 'review', 'flagged for review');
    assert.deepEqual(a.items.map(x => [x.kind, x.edge ?? x.id]), [['rail-screen', 1], ['frame', 3], ['divider', 'd1']]);
    assert.match(a.message, /Not offered right now/); assert.match(a.message, /kept in this project exactly as saved/);
  });
});
