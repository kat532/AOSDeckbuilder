// Records the owner visual corrections baselines (run only for the owner-requested change, 4 Dec 2026):
//  - d404af5: sha256 of every baseline design's engine output from the protected d404af5 build itself, with the
//    railing (R1), C7 framing, Gate C and owner-visual-correction (C3 decking surface, C4 stair baluster heights)
//    outputs removed exactly as tests/v53-engine-unchanged.test.js removes them from the current build;
//  - pins: the C3/C4 and final-correction outputs of the current build (deck and landing decking surface parts, counts,
//    statistics and takeoffs; fascia takeoff; stair baluster heights), so any later change to them is caught.
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const { execFileSync } = require('child_process');
const { loadEngine, ROOT } = require('../tests/engine');
const { designs } = require('../tests/baseline/designs');
const { withoutRailInset } = require('../tests/rail-inset');
const { withoutC7 } = require('../tests/c7-framing');
const { withoutGateC } = require('../tests/c7-gate-c');
const { withoutVisualCorrections, C3_KINDS, C3_COUNTS, C3_STATS } = require('../tests/visual-corrections');
const canon = (m) => JSON.stringify({ intent: m.intent, parts: m.parts, counts: m.counts, materials: m.materials, alerts: m.alerts, stats: m.stats, geometry: m.geometry });
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const plain = (v) => JSON.parse(JSON.stringify(v));
const chain = (m) => withoutVisualCorrections(withoutGateC(withoutC7(withoutRailInset(m))));
function vcRecord(m) {
  return {
    decking: sha(JSON.stringify({ parts: m.parts.filter(p => C3_KINDS.has(p.kind)).map(({ id, ...p }) => p), materials: m.materials.decking || null, landings: (m.stats.landings || []).map(l => l.decking || null) })),
    fasciaTakeoff: m.materials.fascia || null,
    counts: Object.fromEntries(C3_COUNTS.filter(k => m.counts[k] !== undefined).map(k => [k, m.counts[k]])),
    stats: Object.fromEntries(C3_STATS.filter(k => k in m.stats && k !== 'partCount').map(k => [k, m.stats[k]])),
    fascia: m.parts.filter(p => p.kind === 'fascia').length,
    stairBalusters: sha(JSON.stringify(m.parts.filter(p => p.kind === 'stair-baluster' && p.connect === 'stair-guard').map(p => [p.x, p.z, p.y, p.h]))),
  };
}
if (require.main === module) {
  const tmp = path.join(os.tmpdir(), `aos-vc-d404af5-${process.pid}.html`);
  fs.writeFileSync(tmp, execFileSync('git', ['show', 'd404af5:index.html'], { cwd: ROOT, maxBuffer: 1 << 26 }));
  const old = loadEngine(tmp); fs.unlinkSync(tmp);
  const cur = loadEngine();
  const out = { note: 'Owner visual corrections (4 Dec 2026). d404af5: protected build, railing/C7/Gate C/visual-correction outputs removed. pins: C3 decking surface and C4 stair baluster outputs of the current build.', d404af5: {}, pins: {} };
  for (const [name, raw] of Object.entries(designs(old))) out.d404af5[name] = sha(canon(chain(plain(old.DeckCore.make(old.DeckCore.sanitize(raw))))));
  for (const [name, raw] of Object.entries(designs(cur))) out.pins[name] = vcRecord(plain(cur.DeckCore.make(cur.DeckCore.sanitize(raw))));
  fs.writeFileSync(path.join(ROOT, 'tests/baseline/visual-corrections.json'), JSON.stringify(out, null, 1) + '\n');
  console.log('recorded', Object.keys(out.d404af5).length, 'designs');
}
module.exports = { vcRecord, chain, canon, sha };
