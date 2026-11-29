// The stagger before the finish phrase (Gid, 29 Nov 2026): at 0 HP the fight pauses for about 1.5 s with
// status 'stagger', keys do nothing, then the finish phrase starts with its usual window and rules.
//   node tools/superboss/stagger_test.js
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..', '..');
let clock = 0;
const ctx = { console, Math, JSON, Set, Map, Array, Object, Number, String, performance: { now: () => clock } };
ctx.window = ctx; ctx.globalThis = ctx;
vm.createContext(ctx);
for (const f of ['js/wordbank-common.js', 'js/wordbank.js', 'js/app/combat/bus.js', 'js/app/combat/spells.js', 'js/app/combat/combo.js',
  'js/app/combat/damage.js', 'js/app/combat/engine.js', 'js/app/combat/inline.js', 'js/app/rewards-config.js', 'js/app/sb-data.js', 'js/app/sb-fight.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
}
let fails = 0;
const ok = (c, what) => { if (!c) { fails++; console.log('FAIL', what); } else console.log('ok  ', what); };
const run = ms => { const end = clock + ms; while (clock < end) { clock += 10; f.tick(); } };

let f;
for (const boss of ['hydra', 'compiler', 'leviathan']) for (const inline of [false, true]) {
  clock = 0;
  f = ctx.SuperFight.create({ boss, dial: 'typemaster', now: () => clock, rng: () => 0.42, inline: inline ? { flow: () => null } : null });
  const ev = [];
  f.on('*', (n, d) => ev.push([n, d, clock]));
  f.start(); run(3200);
  const tag = `${boss}${inline ? ' inline' : ''}:`;
  // type a little so there's a combo and a word in progress
  const s0 = f.state(), w = (s0.stack[0] || (s0.targets[0] && s0.targets[0].word) || 'abc');
  for (const ch of w.slice(0, 2)) f.char(ch);
  f.debug.combo(12);
  const before = f.state();
  f.debug.hp(0.0001);   // 1 HP left
  // one word that lands kills it: use the debug path the page uses
  f.debug.finish();
  const s1 = f.state();
  ok(s1.status === 'stagger', `${tag} 0 HP staggers (${s1.status})`);
  ok(s1.stagger && s1.stagger.total >= 1000 && s1.stagger.total <= 2000, `${tag} the stagger lasts 1 to 2 s (${s1.stagger && s1.stagger.total})`);
  ok(!s1.finish, `${tag} no finish phrase yet`);
  ok(s1.typed === '', `${tag} the word in progress is cleared`);
  const st = ev.find(e => e[0] === 'stagger');
  ok(st && st[1].ms === s1.stagger.total, `${tag} event stagger { ms }`);
  ok(!ev.some(e => e[0] === 'finish'), `${tag} no finish event during the stagger`);
  // keys do nothing
  const keysBefore = f.result().keys, comboBefore = s1.art.combo, accBefore = s1.art.acc;
  const n0 = ev.length;
  for (const ch of 'xqzj kv') f.char(ch);
  f.back(); f.back(true);
  const s2 = f.state();
  ok(f.result().keys === keysBefore, `${tag} keys aren't counted`);
  ok(s2.art.combo === comboBefore, `${tag} combo unchanged (${comboBefore} -> ${s2.art.combo})`);
  ok(s2.art.acc === accBefore, `${tag} no error counted`);
  ok(s2.typed === '', `${tag} no word progress`);
  ok(s2.hp === 0, `${tag} no damage or heal`);
  ok(!ev.slice(n0).some(e => ['key', 'hit', 'miss', 'comboDrop', 'hurt'].includes(e[0])), `${tag} no key, hit, miss or hurt events`);
  ok(f.support('fog', 'x').ok === false, `${tag} chaos is off`);
  // then the finish
  run(s1.stagger.total + 50);
  const s3 = f.state();
  ok(s3.status === 'finish' && s3.finish, `${tag} the finish phrase starts after the stagger`);
  const fe = ev.find(e => e[0] === 'finish');
  ok(fe && fe[2] - st[2] >= s1.stagger.total, `${tag} finish comes ${fe && fe[2] - st[2]} ms after stagger`);
  ok(s3.finish && s3.finish.total === fe[1].ms && s3.finish.left > s3.finish.total - 100, `${tag} the finish window is whole`);
  // a slow finish still fails and heals to 12%
  run(s3.finish.total + 50);
  const s4 = f.state();
  ok(s4.status === 'fight' && Math.abs(s4.hp / s4.maxHp - 0.12) < 0.01, `${tag} too slow heals it to 12% (${(s4.hp / s4.maxHp).toFixed(3)})`);
  // and the second time it is typed in time and wins
  f.debug.finish(); run(1600);
  const p = f.state().finish.phrase;
  for (const ch of p) f.char(ch);
  ok(f.status === 'won', `${tag} typing the phrase wins`);
  void before;
}
console.log(fails ? `${fails} failed` : 'all passed');
process.exit(fails ? 1 : 0);
