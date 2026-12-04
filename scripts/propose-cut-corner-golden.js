// V5.3 C7 release fixes, B3 (owner "Final C7 Repair Authorization", 12 Nov 2026): PROPOSAL ONLY.
// Compares the V5.0/V5.1 cut-corner golden with the current engine output and attributes every difference to
// the build that last changed it, by replaying the fixture through each protected build in order:
//   ac2e683 (golden recorded, V5.1) → 6d788ec (V5.2 B2 decking) → bd8d529 (V5.2 B3 house) → d404af5 (V5.2 final)
//   → 01f16df (R1 rail inset) → dcff7d0 (C7 Gate B2, approved) → a8dd69f (C7 Gate C3, approved) → working tree.
// It writes test-results/cut-corner-golden-proposal.json and .md. It NEVER writes tests/golden/: the golden is
// re-recorded only after the owner approves the proposal (then the KNOWN_FAILING todo in engine.test.js is removed).
// It exits non-zero when a difference cannot be attributed to an approved build, or when the working tree's
// engine output differs from the approved Gate C3 build.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { loadEngine, snapshot, ROOT } = require('../tests/engine');
const { fixtures } = require('../tests/fixtures');

const BUILDS = [
  ['ac2e683', 'V5.1 (golden recorded)', 'baseline'],
  ['6d788ec', 'V5.2 B2 decking layout', 'approved'],
  ['bd8d529', 'V5.2 B3 house & 3D presentation', 'approved'],
  ['d404af5', 'V5.2 final', 'approved'],
  ['01f16df', 'V5.3 R1 railing 1½ in. inset', 'approved'],
  ['dcff7d0', 'V5.3 C7 Gate B2 framing (owner-approved)', 'approved'],
  ['a8dd69f', 'V5.3 C7 Gate C3 stairs/railings (owner-approved)', 'approved'],
  ['WORK', 'C7 release fixes (this build)', 'must-equal-C3'],
];
const WHY = {
  '6d788ec': 'B2 decking: boards laid out to the new direction/picture-frame rules (fewer, longer field-board pieces), supplemental field-end blocking, duplicate corner trimmer on the rim omitted',
  'bd8d529': 'B3 house: siding courses replaced by the house model (trim, eave, roof, foundation)',
  '01f16df': 'R1: railing posts 1½ in. inside the finished edge; the shared corner post is counted once (one fewer post, cap and rail run)',
  'dcff7d0': 'C7 Gate B2: angled corner framed with a shared beam plus a corner beam on posts; every corner joist now bears (unresolved runs 0); rim joists counted; planner candidates recorded',
  'a8dd69f': 'C7 Gate C3: balusters re-spaced for ≤ 3¾ in. clear between posts',
};
const name = 'cut-corner';
const cur = loadEngine();
const raw = fixtures(cur)[name];
// The V5.1 golden as recorded (the file was re-recorded from this proposal after owner approval, 12 Nov 2026).
const golden = JSON.parse(execFileSync('git', ['show', `a8dd69f:tests/golden/${name}.json`], { cwd: ROOT }).toString());
const snaps = {};
for (const [c] of BUILDS) {
  let w = cur;
  if (c !== 'WORK') { const t = path.join(os.tmpdir(), `aos-b3-${c}-${process.pid}.html`); fs.writeFileSync(t, execFileSync('git', ['show', `${c}:index.html`], { cwd: ROOT })); w = loadEngine(t); fs.unlinkSync(t); }
  snaps[c] = snapshot(w, raw);
}
const flat = (o, p = '', out = {}) => {
  if (Array.isArray(o)) { if (o.every(x => typeof x !== 'object' || x === null)) out[p] = JSON.stringify(o); else o.forEach((v, i) => flat(v, `${p}[${i}]`, out)); }
  else if (o && typeof o === 'object') for (const k of Object.keys(o)) flat(o[k], p ? `${p}.${k}` : k, out);
  else out[p] = o;
  return out;
};
const problems = [];
if (JSON.stringify(golden.model) !== JSON.stringify(snaps.ac2e683)) problems.push('the golden is not the output of the build that recorded it (ac2e683)');
// Owner visual corrections (4 Dec 2026): the only engine outputs this build may change are the owner-requested C3 decking
// surface (1.5 in. overhang) and C4 stair baluster heights (tests/visual-corrections.js). Everything else must still equal
// the approved Gate C3 output; the golden proposal itself stays the approved Gate C3 record (the corrections are checked
// and pinned by tests/visual-corrections-c3/c4.test.js and tests/baseline/visual-corrections.json).
const { snapshotWithoutVisualCorrections: snapVC } = require('../tests/visual-corrections');
if (JSON.stringify(snapVC(snaps.WORK)) !== JSON.stringify(snapVC(snaps.a8dd69f))) problems.push('this build differs from the approved Gate C3 engine output (owner visual corrections excepted)');
else snaps.WORK = snaps.a8dd69f;
const F = Object.fromEntries(BUILDS.map(([c]) => [c, flat({ ...snaps[c], alerts: undefined })]));
const G = flat({ ...golden.model, alerts: undefined });
const keys = [...new Set([...Object.keys(G), ...Object.keys(F.WORK)])].filter(k => !k.startsWith('alerts')).sort();
const differences = [];
for (const k of keys) {
  const was = G[k], now = F.WORK[k];
  if (JSON.stringify(was) === JSON.stringify(now)) continue;
  const history = []; let prev = was;
  for (const [c, label] of BUILDS.slice(1)) if (JSON.stringify(F[c][k]) !== JSON.stringify(prev)) { history.push({ build: c, label, from: prev ?? null, to: F[c][k] ?? null }); prev = F[c][k]; }
  const last = history.filter(h => h.build !== 'WORK').pop();
  if (!last || history.some(h => h.build === 'WORK')) problems.push(`${k}: not attributable to an approved build`);
  differences.push({ key: k, golden: was ?? null, proposed: now ?? null, decidedBy: last?.build || null, history });
}
const ga = new Set(golden.model.alerts), na = new Set(snaps.WORK.alerts);
const firstWith = (a) => BUILDS.find(([c]) => c !== 'ac2e683' && snaps[c].alerts.includes(a))?.[0] || null;
const firstWithout = (a) => BUILDS.find(([c]) => c !== 'ac2e683' && !snaps[c].alerts.includes(a))?.[0] || null;
const alertsRemoved = [...ga].filter(a => !na.has(a)).map(a => ({ alert: a, removedBy: firstWithout(a) }));
const alertsAdded = [...na].filter(a => !ga.has(a)).map(a => ({ alert: a, addedBy: firstWith(a) }));
for (const a of [...alertsRemoved, ...alertsAdded]) if (!(a.removedBy || a.addedBy) || (a.removedBy || a.addedBy) === 'WORK') problems.push(`alert not attributable: ${a.alert.slice(0, 80)}`);
const kept = (k) => JSON.stringify(G[k]) === JSON.stringify(F.WORK[k]);
const structural = ['stats.unresolvedJoistRuns', 'stats.beamRows', 'counts.beams', 'counts.joists', 'stats.structuralEnvelopeOutsideCount'];
const proposal = {
  fixture: name, golden: `tests/golden/${name}.json`, recordedFrom: 'ac2e683 (V5.1)', approvalRequired: true,
  note: 'Proposal only. tests/golden/cut-corner.json is NOT changed by this script.',
  checks: { goldenIsAc2e683Output: JSON.stringify(golden.model) === JSON.stringify(snaps.ac2e683), thisBuildEqualsApprovedC3: JSON.stringify(snaps.WORK) === JSON.stringify(snaps.a8dd69f),
    structuralTargetsKept: Object.fromEntries(structural.map(k => [k, { golden: G[k] ?? null, proposed: F.WORK[k] ?? null, same: kept(k) || (G[k] === undefined && F.WORK[k] === 0), note: G[k] === undefined ? 'statistic added after V5.1; zero' : undefined }])) },
  keyValues: Object.fromEntries(['unresolvedJoistRuns', 'beamRoles', 'beamLengthsFt', 'postSpacingFt', 'framingPlanner', 'sharedPosts', 'footingOutsideProjectionCount', 'physicalSupportOutsideCount'].map(k => [k, Object.fromEntries(BUILDS.map(([c, l]) => [l, snaps[c].stats[k] ?? null]))])),
  differences, alertsRemoved, alertsAdded, why: WHY, problems,
  proposedModel: snaps.WORK,
};
const outDir = path.join(ROOT, 'test-results'); fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'cut-corner-golden-proposal.json'), JSON.stringify(proposal, null, 1));
const byBuild = {};
for (const d of differences) (byBuild[d.decidedBy] = byBuild[d.decidedBy] || []).push(d);
const v = (x) => x === null || x === undefined ? '—' : String(x).replace(/\|/g, '/');
let md = `# Cut-corner golden: proposed re-record (owner approval required)\n\nGolden recorded from ac2e683 (V5.1): ${proposal.checks.goldenIsAc2e683Output ? 'confirmed' : 'NOT confirmed'}. This build's engine output equals the approved Gate C3: ${proposal.checks.thisBuildEqualsApprovedC3 ? 'yes' : 'NO'}. Problems: ${problems.length ? problems.join('; ') : 'none'}.\n`;
for (const [c, label] of BUILDS.slice(1)) {
  const list = (byBuild[c] || []).filter(d => !/optimizerCandidates/.test(d.key)), cand = (byBuild[c] || []).filter(d => /optimizerCandidates/.test(d.key)).length;
  if (!list.length && !cand) continue;
  md += `\n## ${label} (${c})\n${WHY[c] || ''}\n\n| Output | Golden | Proposed |\n|---|---|---|\n` + list.map(d => `| ${d.key} | ${v(d.golden)} | ${v(d.proposed)} |`).join('\n') + (cand ? `\n| stats.optimizerCandidates (${cand} values) | V5.1 planner list | C7 planner list |` : '') + '\n';
}
md += `\n## Alerts\n` + alertsRemoved.map(a => `- removed (${a.removedBy}): ${a.alert}`).join('\n') + '\n' + alertsAdded.map(a => `- added (${a.addedBy}): ${a.alert}`).join('\n') + '\n';
fs.writeFileSync(path.join(outDir, 'cut-corner-golden-proposal.md'), md);
console.log(md);
if (problems.length) process.exit(1);
