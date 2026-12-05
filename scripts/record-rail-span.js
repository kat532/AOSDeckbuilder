// Railing span optimization (owner, 5 Dec 2026): records the railing outputs of the current build for owner review
// (tests/rail-span.js). Run only when the owner-requested railing layout changes.
'use strict';
const fs = require('fs');
const { loadEngine, snapshot } = require('../tests/engine');
const { designs } = require('../tests/baseline/designs');
const { fixtures } = require('../tests/fixtures');
const { snapshotRail } = require('../tests/rail-inset');
const { spanRecord, FILE } = require('../tests/rail-span');
const cur = loadEngine(), out = { note: 'Railing span optimization (owner, 5 Dec 2026): railing outputs of the build submitted for owner review. Each design: rail parts sha256 (no ids), railing counts, LF, alerts and the railing takeoff; each fixture: the rail snapshot.', designs: {}, snapshots: {} };
for (const [name, raw] of Object.entries(fixtures(cur))) out.snapshots[name] = snapshotRail(snapshot(cur, raw));
for (const [name, raw] of Object.entries(designs(cur))) out.designs[name] = spanRecord(JSON.parse(JSON.stringify(cur.DeckCore.make(cur.DeckCore.sanitize(raw)))));
fs.writeFileSync(FILE, JSON.stringify(out, null, 1) + '\n');
console.log('recorded', Object.keys(out.designs).length, 'designs,', Object.keys(out.snapshots).length, 'fixtures');
