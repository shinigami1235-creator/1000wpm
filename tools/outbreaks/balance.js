// Outbreak balance check (OUTBREAKS.md): runs whole outbreak fights in node with the real fight engines, word bank and
// combat layer, a simulated typist and, if asked, simulated teammates, and prints the kill times.
//   node tools/outbreaks/balance.js              the table: 60 and 100 wpm, a small and a medium outbreak, alone and with 3
//   node tools/outbreaks/balance.js 3 king       3 runs each, one boss (a small one by id, or hydra, compiler, leviathan)
//   DYN=0 turns the dynamic pace off; FAST=1 runs one seed per row
// Exits 1 if a solo kill lands far outside the size's target time (8 to 18 min small, 14 to 28 min medium).
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..', '..');
let clock = 0;
const ctx = { console, Math, JSON, Set, Map, Array, Object, Number, String, Date, performance: { now: () => clock }, setTimeout: () => 0, clearTimeout: () => {} };
ctx.window = ctx; ctx.globalThis = ctx;
vm.createContext(ctx);
for (const f of ['js/wordbank-common.js', 'js/wordbank.js', 'js/app/combat/bus.js', 'js/app/combat/spells.js', 'js/app/combat/combo.js',
  'js/app/combat/damage.js', 'js/app/combat/engine.js', 'js/app/combat/specials.js', 'js/app/combat/inline.js', 'js/app/rewards-config.js',
  'js/app/sb-data.js', 'js/app/sb-fight.js', 'js/app/sb-bot.js', 'js/app/rush/data.js', 'js/app/rush/director.js', 'js/app/rush/fight.js',
  'js/app/outbreak-data.js', 'js/net/outbreak-sim.js', 'js/app/outbreak-fight.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
}
const { Combat, WordBank, RushFight, SuperFight, SuperBot, OutbreakData: X, OutbreakFight: OF } = ctx;
function rngOf(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const DYN = process.env.DYN !== '0';
const MIN = 60000;
const avg = a => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);

// mates: the other operators' skills, in the fight when you join, staying to the end
function crewOf(mates, s) { return mates.map((k, i) => ({ name: 'mate' + i, wpm: 80, join: -1, leave: Infinity, until: Infinity, rate: k / (s.targetMin * MIN) })); }

// ---------- a small outbreak: the Boss Rush fight and a typist (the same player as tools/rush/sim.js) ----------
// frac: the share of HP left when you join (1: you all start together)
function rushFight(bossId, wpm, seed, mates = [], frac = 1) {
  clock = 0;
  const rng = rngOf(seed);
  const n = mates.length + 1;
  const s = OF.setup({ boss: bossId, wpm, units: mates.length ? 1 + X.N.joinShare * (mates.length - 1) : 1, frac, first: !mates.length });
  const plan = OF.rushPlan(s);
  const me = Combat.create({ now: () => clock, rng, select: true });
  const f = RushFight.create({ plan, me, now: () => clock, rng, pick: o => WordBank.pick({ ...o, rng }), maxHp: s.max, startHp: s.start, ref: s.ref });
  const team = OF.team({ crew: crewOf(mates, s), solo: s.solo, at0: 0 });
  const dyn = X.Dyn.create({ on: DYN }), smp = OF.sampler();
  f.start(0);
  const bot = { wpm, acc: wpm >= 90 ? 0.975 : 0.965, react: wpm >= 90 ? 450 : 650, know: 0.85 };
  const msChar = 12000 / bot.wpm;
  let busy = 0, cur = null, seen = '', turnAt = 0, hurts = 0, teamT = 0;
  const lv = [];
  while (clock < 45 * MIN && (f.phase === 'intro' || f.phase === 'fight')) {
    clock += 25;
    f.tick(clock);
    if (f.phase !== 'fight') continue;
    if (clock - teamT >= 1000) { teamT = clock; const r = team.tick(clock); for (const h of r.hits) f.team(h.amount, clock, h.name); if (r.grow) f.grow(r.grow); if (f.phase !== 'fight') break; }
    const st = f.state(clock);
    if (st.player.hp < 45) f.debug.player.hp = 100;   // a typist who gets low takes a breather (the page has no heal; this keeps the clock honest)
    const h2 = f.summary().hurts; if (h2 > hurts) { for (let i = hurts; i < h2; i++) smp.hit(clock); hurts = h2; }
    if (dyn.step({ t: clock, ...smp.read(clock), hp: st.player.hp / 100, pace: plan.S })) OF.rushPace(plan, s, dyn.k(), n);
    if (clock % 1000 === 0) { lv.push(dyn.n()); }
    const key = st.action ? st.action.type + st.action.start : '';
    if (key !== seen) { seen = key; turnAt = clock + bot.react; }
    const sel = me.selection();
    if (sel) { const r = me.pick(Combat.spell(sel.spells[Math.floor(rng() * sel.spells.length)]).word); if (r) f.cast(r, clock); }
    if (clock < busy) continue;
    if (cur) {
      f.submit(cur.text, { clean: cur.clean, ms: cur.ms, target: cur.target, t: clock });
      smp.word(clock, cur.word.length, cur.text === cur.word);
      cur = null;
    }
    const chips = f.chips(clock);
    let c = null;
    if (clock >= turnAt) {
      c = chips.find(x => x.kind === 'block') || chips.find(x => x.kind === 'answer' && (rng() < bot.know ? x.right : !x.right))
        || chips.find(x => x.kind === 'fix') || chips.find(x => x.kind === 'speaker' && x.next) || chips.find(x => x.kind === 'packet') || chips.find(x => x.kind === 'gift');
      if (!c) {
        const sig = chips.filter(x => ['popup', 'sign', 'mute', 'page', 'byte'].includes(x.kind)).sort((a, b) => (a.due || a.born + 9000) - (b.due || b.born + 9000));
        const open = chips.filter(x => x.kind === 'popup' || x.kind === 'mute').length;
        if (sig.length && (sig[0].due || open >= 2 || st.volume > 0.5)) c = sig[0];
      }
    }
    let word, target = null;
    if (c) { word = c.word; target = c.id; }
    else if (rng() < 0.2 && chips.find(x => x.kind === 'weak')) { const w = chips.find(x => x.kind === 'weak'); word = w.word; target = w.id; }
    else word = f.stack()[0];
    if (!word) continue;
    let clean = true, extra = 0, text = word;
    for (const ch of word) { const ok = rng() < bot.acc; f.key(ok); smp.key(clock, ok); if (!ok) { clean = false; extra += 2; f.key(true); } }
    if (!clean && rng() < 0.2) text = word.slice(0, -1) + (word.endsWith('x') ? 'y' : 'x');
    busy = clock + (word.length + extra + 1) * msChar * (0.85 + rng() * 0.3);
    cur = { text, word, clean, ms: busy - clock, target };
  }
  const sum = f.summary();
  return { won: sum.won, min: sum.secs / 60, mine: Math.min(1, sum.dmg / s.max), level: avg(lv), peak: Math.max(1, ...lv), max: s.max };
}

// ---------- a medium outbreak: the Superboss fight and its bot ----------
function sbFight(bossId, wpm, seed, mates = [], frac = 1) {
  clock = 0;
  const rng = rngOf(seed);
  const n = mates.length + 1;
  const s = OF.setup({ boss: bossId, wpm, units: mates.length ? 1 + X.N.joinShare * (mates.length - 1) : 1, frac, first: !mates.length });
  const dyn = X.Dyn.create({ on: DYN }), smp = OF.sampler();
  const o = OF.sbOpts(s, dyn, () => n);
  const f = SuperFight.create({ ...o, now: () => clock, rng, inline: { flow: () => null }, select: true });
  const team = OF.team({ crew: crewOf(mates, s), solo: s.solo, at0: 0 });
  const bot = SuperBot.create({ state: f.state, char: f.char, back: f.back, now: () => clock }, { wpm, acc: wpm >= 90 ? 0.975 : 0.965, rng, react: wpm >= 90 ? 350 : 500 });
  let hurts = 0, teamT = 0, keys = 0, good = 0;
  const lv = [];
  f.on('hurt', () => smp.hit(clock));
  f.on('key', d => smp.key(clock, d.good));
  f.on('hit', d => { if (d.word) smp.word(clock, d.word.length, true); });
  f.start();
  while (clock < 45 * MIN && ['countdown', 'fight', 'stagger', 'finish'].includes(f.status)) {
    const sel = f.me.selection();
    if (sel) { const r = f.me.pick(Combat.spell(sel.spells[Math.floor(rng() * sel.spells.length)]).word); if (r) f.pickCast(r); }
    clock += 10; f.tick(); bot.step();
    if (f.status !== 'fight') continue;
    if (clock - teamT >= 1000) { teamT = clock; const r = team.tick(clock); for (const h of r.hits) f.team(h.amount, h.name); if (r.grow) f.grow(r.grow); }
    const st = f.state();
    if (st.art.hp < 45) f.debug.artHp(100);   // see rushFight
    dyn.step({ t: clock, ...smp.read(clock), hp: st.art.hp / 100, pace: o.tune.wpm });
    if (clock % 1000 === 0) lv.push(dyn.n());
  }
  void hurts; void keys; void good;
  const r = f.result();
  return { won: r.won, min: r.ms / MIN, mine: Math.min(1, r.dmg / s.max), level: avg(lv), peak: Math.max(1, ...lv), max: s.max };
}

const runs = +(process.argv[2] || (process.env.FAST ? 1 : 2));
const only = process.argv[3];
const fmt = m => { const t = Math.round(m * 60); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
let bad = 0;
const rows = [];
for (const [bossId, kind] of only ? only.split(',').map(b => [b, X.boss(b).size]) : [['king', 'small'], ['brute', 'small'], ['hydra', 'medium'], ['leviathan', 'medium']]) {
  // alone; with 3 others (simulated operators average 0.8 of a solo in the target time) all starting at full HP; and
  // joining 3 others when it's at half
  for (const wpm of [60, 100]) for (const [mates, frac] of process.env.SOLO ? [[[], 1]] : [[[], 1], [[0.8, 0.8, 0.8], 1], [[0.8, 0.8, 0.8], 0.5]]) {
    const res = [];
    for (let i = 0; i < runs; i++) res.push((kind === 'small' ? rushFight : sbFight)(bossId, wpm, 1000 + i * 131 + wpm, mates, frac));
    const won = res.filter(r => r.won);
    const min = avg(won.map(r => r.min));
    const line = `${X.boss(bossId).name.padEnd(18)} ${kind.padEnd(6)} ${String(wpm).padStart(3)} wpm ${mates.length ? (frac < 1 ? '+3, at 50%' : '+3 mates  ') : 'solo      '}  won ${won.length}/${runs}  kill ${won.length ? fmt(min) : '-'}  your share ${(100 * avg(res.map(r => r.mine))).toFixed(0)}%  pace level ${avg(res.map(r => r.level)).toFixed(1)} (peak ${Math.max(...res.map(r => r.peak))})  HP ${res[0].max}${process.env.CAL ? `  rate ${Math.round(res[0].max / Math.max(0.1, min))}/min` : ''}`;
    console.log(line);
    rows.push({ bossId, kind, wpm, mates: mates.length, won: won.length, runs, min });
    const t = X.SIZES[kind].targetMin;
    if (!mates.length && (won.length < runs || min < t * 0.66 || min > t * 1.45)) { bad++; console.log('  OFF TARGET: the target is', t, 'min'); }
  }
}
if (bad) { console.log(`${bad} rows off target`); process.exit(1); }
console.log('all solo kills inside the target band');
