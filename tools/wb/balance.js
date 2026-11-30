// tools/wb/balance.js: what the stages change in the World Boss's numbers, phase by phase, against the rules before
// them (git show <ref>:js/app/boss-rules.js). There is no full-fight simulator for the raid, so this runs both rules
// files over 30 minutes of each phase on the shared clock and counts what reaches a raider:
//   blocks/min     block attacks (crash, slab throw, beams...): the slab throw replaces some kinds, never adds one
//   lost s         seconds of each phase with no typing: the first attack's lead and, at 50% and 25%, the cutscene
//   climbs/min     chances to climb (a charged punch or a laser), and the climb's damage bonus at 40, 90 and 150 wpm
// A raider's letters a minute = wpm x 5 (a word is 5 letters with its space in wpm, and a space deals nothing, so
// x 5 x 5/6 lands); the bonus is 6 words x 20% x the average 5.2 letters of a stack word, per climb taken.
//   node tools/wb/balance.js [ref]      (ref defaults to f6da4ac, the branch before the stages' rules)
const fs = require('fs'), path = require('path'), { execSync } = require('child_process');
const ROOT = path.join(__dirname, '..', '..');
function load(src) {
  const win = {}; const fn = new Function('window', 'Combat', src + '\nreturn window.WorldBossRules;');
  return fn(win, undefined);
}
const ref = process.argv[2] || 'f6da4ac';
const OLD = load(execSync(`git -C ${ROOT} show ${ref}:js/app/boss-rules.js`).toString());
const NEW = load(fs.readFileSync(path.join(ROOT, 'js/app/boss-rules.js'), 'utf8'));
const MIN = 30, LET = 5.2;
function run(R, p) {
  const s = { bossId: 'balance-' + p, startedAt: 0, phase: p, phaseAt: [0, 0, 0, 0, 0], training: false, hp: 1, maxHp: 1 };
  const seen = new Map(), end = MIN * 60000;
  for (let t = 0; t < end; t += 250) for (const e of R.eventsAt(s, t)) if (!seen.has(e.id)) seen.set(e.id, e);
  const ev = [...seen.values()];
  const block = ev.filter(e => e.type === 'slam').length, kinds = {};
  ev.filter(e => e.type === 'slam').forEach(e => { kinds[e.kind] = (kinds[e.kind] || 0) + 1; });
  const big = ev.filter(e => e.type === 'charge' || (e.type === 'slam' && e.kind === 'laser')).length;
  const lead = (p ? R.PHASES[p].lead || R.LEAD : R.FIRST_LEAD);
  const lost = (R.TRANSITION && R.TRANSITION.phases.includes(p) ? R.TRANSITION.ms + R.TRANSITION.count : (p ? 1200 : 0)) / 1000;
  return { blocks: block / MIN, big: big / MIN, kinds, lead: lead / 1000, lost, volleys: ev.filter(e => e.type === 'volley').length / MIN };
}
const rows = [];
for (let p = 0; p < 5; p++) {
  const o = run(OLD, p), n = run(NEW, p);
  const bonus = wpm => { const lpm = wpm * 5 * 5 / 6; return 100 * (n.big * NEW.CLIMB.words * (NEW.CLIMB.mult - 1) * LET) / lpm; };
  rows.push({ phase: NEW.PHASES[p].name, 'blocks/min old': +o.blocks.toFixed(2), 'blocks/min new': +n.blocks.toFixed(2), 'volleys/min old': +o.volleys.toFixed(2), 'volleys/min new': +n.volleys.toFixed(2),
    'first attack s old': o.lead, 'first attack s new': n.lead, 'no typing s new': n.lost, 'climbs/min': +n.big.toFixed(2),
    'climb bonus 40wpm %': +bonus(40).toFixed(1), '90wpm %': +bonus(90).toFixed(1), '150wpm %': +bonus(150).toFixed(1), 'slab throws/min': +((n.kinds.toss || 0) / MIN).toFixed(2) });
}
console.table(rows);
// a phase's typing time at a typical raid (10 minutes a phase): the cutscene's share of it
console.log('Cutscene typing pause per transition: %d s (%s%% of a 10-minute phase)', (NEW.TRANSITION.ms + NEW.TRANSITION.count) / 1000, (100 * (NEW.TRANSITION.ms + NEW.TRANSITION.count) / 600000).toFixed(1));
console.log('Roof collapse (Kernel panic): first step %d s in, then every %d s, %d steps', NEW.COLLAPSE.after / 1000, NEW.COLLAPSE.every / 1000, NEW.COLLAPSE.steps);
// the same attacks for every raider: the schedule must still be a pure function of the state
const s = { bossId: 'x', startedAt: 0, phase: 3, phaseAt: [0, 0, 0, 0] };
const a = JSON.stringify(NEW.eventsAt(s, 90000)), b = JSON.stringify(NEW.eventsAt(s, 90000));
console.log('schedule repeatable:', a === b);
