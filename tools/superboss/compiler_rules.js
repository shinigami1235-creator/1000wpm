// The Compiler's pressure attacks, checked in node against simulated typists (29 Nov 2026):
//   node tools/superboss/compiler_rules.js [runs]
// For every dial and a bot at 110%, 100%, 85% and 70% of the dial's speed, on the one line (the streamer page) and off it:
// how often the wall trap is broken (and how fast) or crushes the bot, and how many tubes are dodged.
// Fails (exit 1) if a typist at the dial's speed escapes under 85% of walls, or one at 85% of it under 40%,
// or one at 110% breaks out with more than 60% of the window left (so fast typists don't trivialise it).
// The free rows (no one line, the viewer's simulated stream) are printed but not judged: SuperBot pays a full
// reaction for every brick there, which a person reading a row of words doesn't.
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..', '..');
let clock = 0;
const ctx = { console, Math, JSON, Set, Map, Array, Object, Number, String, performance: { now: () => clock } };
ctx.window = ctx; ctx.globalThis = ctx;
vm.createContext(ctx);
for (const f of ['js/wordbank-common.js', 'js/wordbank.js', 'js/app/combat/bus.js', 'js/app/combat/spells.js', 'js/app/combat/combo.js',
  'js/app/combat/damage.js', 'js/app/combat/engine.js', 'js/app/combat/inline.js', 'js/app/rewards-config.js', 'js/app/sb-data.js', 'js/app/sb-fight.js', 'js/app/sb-bot.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
}
function rngOf(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function run(dial, wpm, seed, inline) {
  clock = 0;
  const rng = rngOf(seed);
  const f = ctx.SuperFight.create({ boss: 'compiler', dial, now: () => clock, rng, inline: inline ? { flow: () => null } : null });
  const bot = ctx.SuperBot.create({ state: f.state, char: f.char, back: f.back, now: () => clock }, { wpm, acc: 0.985, rng, react: 300 });
  const o = { walls: 0, broke: 0, crushed: 0, leftK: [], tubes: 0, tubeHit: 0, crash: 0, crashHit: 0, won: false, ms: 0 };
  let wallAt = 0, wallMs = 0;
  f.on('windup', e => { if (e.kind === 'wall') { o.walls++; wallAt = clock; wallMs = e.ms; } if (e.kind === 'crash') o.crash++; });
  f.on('attack', e => {
    if (e.kind === 'tube') { o.tubes++; if (e.hit) o.tubeHit++; }
    if (e.kind === 'wall' && e.broke) { o.broke++; o.leftK.push(1 - (clock - wallAt) / wallMs); }
    if (e.kind === 'wall' && e.crushed) o.crushed++;
  });
  f.on('blockFail', e => { if (e.attack === 'crash') o.crashHit++; });
  f.start();
  // keep Art alive so every phase plays: the check is about the attacks, not the win
  while (clock < 420000 && (f.status === 'countdown' || f.status === 'fight' || f.status === 'finish')) {
    clock += 10; f.tick(); bot.step();
    if (f.status === 'fight' && f.state().art.hp < 40) f.debug.artHp(100);
  }
  o.won = f.status === 'won'; o.ms = f.result().ms;
  return o;
}
const runs = +(process.argv[2] || 4);
let bad = 0;
const pct = (a, b) => (b ? Math.round(100 * a / b) : 0);
for (const inline of [true, false]) for (const d of ctx.SuperData.DIALS) {
  for (const k of [1.1, 1.0, 0.85, 0.7]) {
    const wpm = Math.round(d.wpm * k);
    const s = { walls: 0, broke: 0, crushed: 0, leftK: [], tubes: 0, tubeHit: 0, crash: 0, crashHit: 0 };
    for (let i = 0; i < runs; i++) { const o = run(d.id, wpm, 500 + i * 131, inline); for (const key of Object.keys(s)) s[key] = Array.isArray(s[key]) ? s[key].concat(o[key]) : s[key] + o[key]; }
    const esc = pct(s.broke, s.walls), lk = s.leftK.length ? s.leftK.reduce((a, b) => a + b, 0) / s.leftK.length : 0;
    let flag = '';
    if (k === 1.0 && esc < 85) flag = '  << dial typist escapes too rarely';
    if (k === 0.85 && esc < 40) flag = '  << slower typist cannot escape';
    if (k === 1.1 && lk > 0.6) flag = '  << too easy for fast typists';
    if (flag && inline) bad++;
    console.log(`${inline ? 'line ' : 'free '} ${d.id.padEnd(10)} ${String(wpm).padStart(3)} wpm  walls ${String(s.walls).padStart(3)} broke ${String(esc).padStart(3)}% (window left ${Math.round(lk * 100)}%)` +
      `  tubes ${String(s.tubes).padStart(3)} dodged ${String(100 - pct(s.tubeHit, s.tubes)).padStart(3)}%  crash blocked ${String(100 - pct(s.crashHit, s.crash)).padStart(3)}%${flag}`);
  }
}
process.exit(bad ? 1 : 0);
