// Railing span optimization (owner, 5 Dec 2026): "intelligently optimize post spacing for each individual side of the deck
// ... the fewest practical posts, with evenly spaced railing sections on each straight, uninterrupted run." The railing
// outputs of the build submitted for owner review are pinned in tests/baseline/rail-span-2026-12-05.json
// (scripts/record-rail-span.js); tests/rail-span.test.js checks the rule itself. Earlier railing pins (R1 inset, Gate C)
// keep their history in git; their railing LF, lines and run ends are still checked against R1 in stairs-rails-c7c.test.js.
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { RAIL_ALERT } = require('./rail-inset');
const isRail = (p) => p.group === 'rail';
const sha = (v) => crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');
function spanRecord(m) {
  return { railParts: sha(m.parts.filter(isRail).map(({ id, ...p }) => p)), railPartCount: m.parts.filter(isRail).length,
    counts: { railPosts: m.counts.railPosts, balusters: m.counts.balusters, railSupports: m.counts.railSupports, railSections: m.counts.railSections },
    stats: { deckRailLF: m.stats.deckRailLF, stairRailLF: m.stats.stairRailLF, totalRailLF: m.stats.totalRailLF },
    alerts: m.alerts.filter(a => RAIL_ALERT.test(a.message)).map(a => a.message), railing: m.materials.railing || null };
}
const FILE = path.join(__dirname, 'baseline', 'rail-span-2026-12-05.json');
const spanPins = () => JSON.parse(fs.readFileSync(FILE, 'utf8'));
module.exports = { spanRecord, spanPins, FILE };
