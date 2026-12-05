'use strict';
// Step 8 Privacy & Screens (owner, 5 Dec 2026). Optional: nothing by default. RDI Privacy Rail may replace a standard
// railing section on a level, non-house, non-stair deck edge, and only where no guard is required unless the library marks
// it verified for guard use (it is 'not-assumed'). RDI Freestyle decorative screens are separate, freestanding on the deck.
// The railing selection is never rewritten, so removing privacy restores the original railing exactly.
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
const SCREEN = { id: 'a', edge: 3, offset: 0, setback: 1, panelId: 'rdi-screen--boardwalk-2x4', color: 'Black', panels: 3 };

test('library: Privacy Rail is not assumed to be a guard; five configurations; Freestyle 2x4 and 3x6 panels with SKUs', () => {
  const P = CAT.privacy;
  assert.equal(P.privacyRail.isGuard, 'not-assumed');
  assert.deepEqual(P.privacyRail.configurations.map(c => c.id), ['full-solid', 'full-screen-top', 'full-screen-bottom', 'half-42', 'half-36']);
  assert.equal(P.freestyle.panels.length, 10);
  assert.ok(P.freestyle.panels.every(p => /-(2x4|3x6)$/.test(p.id)));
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

test('Privacy Rail replaces the standard railing on an eligible low-deck edge; railing selection untouched; removing it restores the railing', () => withHook(() => {
  const plain = make(deck(2)), withPv = make(deck(2, { rail: { 1: FULL } }));
  assert.equal(count(withPv, /^privacy-post$/), 4); assert.equal(count(withPv, /^privacy-rail$/), 6); assert.equal(count(withPv, /^privacy-board$/), 33);
  assert.ok(withPv.stats.deckRailLF < plain.stats.deckRailLF - 10, 'edge 2 railing LF removed from the railing takeoff');
  assert.ok(count(withPv, /railing-post/) < count(plain, /railing-post/), 'fewer railing posts on the replaced edge');
  const r = withPv.materials.privacy.rail[0];
  assert.equal(withPv.materials.privacy.status, 'preliminary');
  assert.deepEqual([r.edge, r.modules, r.railKits, r.infillBoards, r.infillPacks, r.replacesRailing, r.heightIn], [1, 3, 3, 33, 6, true, 72]);
  assert.equal(r.frame, 'Matte Black'); assert.equal(r.infill, 'Coastal Cedar');
  // Saved project keeps the railing selection; removing privacy gives back the exact same railing.
  const saved = core.sanitize(deck(2, { rail: { 1: FULL } }));
  assert.deepEqual([...saved.railEdges], [1, 2, 3]);
  const back = make({ ...saved, privacy: undefined });
  assert.deepEqual(back.parts, plain.parts);
}));

test('Privacy Rail is refused on stair edges, house edges and guard-required decks — railing kept, alert raised', () => withHook(() => {
  const stair = make(deck(2, { rail: { 2: FULL } }));
  assert.ok(codes(stair).includes('privacy-stair-edge')); assert.equal(count(stair, /^privacy-post$/), 0);
  const house = make(deck(2, { rail: { 0: FULL } }));
  assert.ok(codes(house).includes('privacy-edge-invalid')); assert.equal(count(house, /^privacy-post$/), 0);
  const high = make(deck(4, { rail: { 1: FULL } })), plainHigh = make(deck(4));
  assert.ok(codes(high).includes('privacy-guard-required'));
  assert.equal(count(high, /^privacy-/), 0);
  assert.equal(high.stats.deckRailLF, plainHigh.stats.deckRailLF, 'guard railing stays in place');
  assert.deepEqual(high.materials.privacy?.rail ?? [], []);
}));

test('mixing: privacy edges share one corner post; next to standard railing there is no doubled post (the privacy end post abuts the railing post with a ¼ in. gap)', () => withHook(() => {
  const two = make(deck(2, { rail: { 1: FULL, 3: { ...FULL, configurationId: 'half-42' } } }, { staircases: [] }));
  const posts = two.parts.filter(p => p.kind === 'privacy-post');
  const rails = two.materials.privacy.rail;
  assert.equal(rails.length, 2);
  const corner = rails.reduce((n, r) => n + r.posts.corner, 0);
  assert.ok(corner <= 1, 'at most one corner post between edges 2 and 4 (they do not meet: 0)');
  // Edges 2 and 3 meet at a corner: one shared corner post.
  const adj = make(deck(2, { rail: { 1: FULL, 2: FULL } }, { staircases: [] }));
  assert.equal(adj.materials.privacy.rail.reduce((n, r) => n + r.posts.corner, 0), 1);
  // No privacy post sits on top of a railing post.
  for (const m of [two, adj, make(deck(2, { rail: { 1: FULL } }))]) {
    const rp = m.parts.filter(p => /railing-post/.test(p.kind)), pp = m.parts.filter(p => p.kind === 'privacy-post');
    for (const a of pp) for (const b of rp) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) >= (b.w + Math.min(a.w, a.d)) / 2, `privacy post at ${a.x},${a.z} clears railing post`);
  }
  assert.ok(posts.length >= 4);
}));

test('configurations: half heights and decorative screen inserts', () => withHook(() => {
  const by = (id) => make(deck(2, { rail: { 1: { ...FULL, configurationId: id } } })).materials.privacy.rail[0];
  assert.equal(by('half-42').heightIn, 42); assert.equal(by('half-36').heightIn, 36);
  const top = by('full-screen-top');
  assert.equal(top.decorativePanels, top.modules); assert.ok(top.infillBoards < by('full-solid').infillBoards);
}));

test('decorative screens: freestanding inside the deck, counted with frame kit and panel SKU; color required; outside refused', () => withHook(() => {
  const m = make(deck(2, { screens: [SCREEN] }));
  assert.equal(count(m, /^screen-panel$/), 3); assert.equal(count(m, /^screen-post$/), 4);
  const s = m.materials.privacy.screens[0];
  assert.deepEqual([s.pattern, s.size, s.panels, s.frameKit.id, s.panelSku], ['Boardwalk', '2x4', 3, 'fs-frame-2x4-kit', '73042822']);
  assert.ok(codes(make(deck(2, { screens: [{ ...SCREEN, color: null }] }))).includes('privacy-screen-color'));
  const far = make(deck(2, { screens: [{ ...SCREEN, offset: 40 }] }));
  assert.ok(codes(far).includes('privacy-screen-outside')); assert.equal(count(far, /^screen-/), 0);
  // Screens also on a guard-required deck: they never replace the railing.
  const high = make(deck(4, { screens: [SCREEN] }));
  assert.equal(count(high, /^screen-panel$/), 3); assert.equal(high.stats.deckRailLF, make(deck(4)).stats.deckRailLF);
}));

test('review acknowledgement only changes the wording of the technical-review alert', () => withHook(() => {
  const a = make(deck(2, { rail: { 1: FULL } })), b = make(deck(2, { rail: { 1: FULL }, reviewAck: true }));
  const msg = (m) => m.alerts.find(x => x.code === 'privacy-technical-review').message;
  assert.doesNotMatch(msg(a), /acknowledged/); assert.match(msg(b), /acknowledged by James/);
  assert.deepEqual(a.parts, b.parts);
}));

test('without the presentation hook the engine ignores privacy (structure-only consumers unchanged)', () => {
  const m = make(deck(2, { rail: { 1: FULL }, screens: [SCREEN] }));
  assert.equal(count(m, /^(privacy|screen)-/), 0);
});
