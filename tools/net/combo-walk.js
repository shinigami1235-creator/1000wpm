// The combo walk behind Combat.HP_SCALE.boss: the mean combo multiplier a raider holds over a
// session, from combo 0, for the floor rule (Combat.COMBO_FLOORS) against the tier rule it replaced
// on 28 Nov 2026 (a typo dropped to the start of the tier below, an unblocked hit to 0).
// Each word is clean with chance p; every 30 words a block comes and 15% of them are missed.
// The specials (30 Nov 2026): a raider who casts a 100 special drops to 0 (rule 'spend'), one who
// skips it keeps the combo. The last table is the multiplier with every 100 spent against the floors alone.
// The forgiving rule (30 Nov 2026) counts a word clean when it's sent right, so only the typos you don't fix
// drop the combo: with fix share f, a strict clean rate p becomes 1 - (1 - p) * (1 - f).
// node tools/net/combo-walk.js
const load = require('./load');
const { Combat } = load();
const T = Combat.TIERS;
const rng = s => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
function session(p, rule, N, runs = 3000, m = x => x) {
  let sum = 0;
  for (let k = 0; k < runs; k++) {
    const r = rng(k * 977 + 3), c = Combat.Combo();
    const typo = () => { if (rule !== 'tiers') return c.drop(); const t = c.tierOf(c.state().combo); c.set(t ? T[t - 1].at : 0); };
    const hurt = () => (rule !== 'tiers' ? c.hit() : c.break());
    for (let i = 0; i < N; i++) {
      if (r() < p) { c.add(); if (rule === 'spend' && c.state().combo >= 100) c.break(); } else typo();
      if (i % 30 === 29 && r() < 0.15) hurt();
      sum += m(T[c.state().tier].mult);
    }
  }
  return sum / runs / N;
}
for (const N of [150, 300, 600]) {
  console.log(`session of ${N} words`);
  for (const p of [0.85, 0.9, 0.93, 0.95, 0.97, 0.99]) {
    const a = session(p, 'tiers', N), b = session(p, 'floors', N);
    console.log(`  ${Math.round(p * 100)}% clean words: tier rule x${a.toFixed(2)}, floors x${b.toFixed(2)}, ratio ${(b / a).toFixed(2)}`);
  }
}
// strict against forgiving, both on the floors, for a typist who fixes 80% (or 60%) of their typos. Forgiving's
// tiers count for less (Combat.RULE_SOFT.forgiving.boss), so the 95% typist deals the same either way.
const soft = Combat.ruleSoft('boss', 'forgiving'), sm = x => 1 + (x - 1) * soft;
for (const N of [300, 600]) {
  console.log(`session of ${N} words: strict against forgiving (tiers x${soft} over x1)`);
  for (const p of [0.85, 0.9, 0.93, 0.95, 0.97]) {
    const a = session(p, 'floors', N);
    const f8 = session(1 - (1 - p) * 0.2, 'floors', N, 3000, sm), f6 = session(1 - (1 - p) * 0.4, 'floors', N, 3000, sm);
    console.log(`  ${Math.round(p * 100)}% clean words: strict x${a.toFixed(2)}, forgiving x${f8.toFixed(2)} (80% fixed, ${(f8 / a).toFixed(2)}x) x${f6.toFixed(2)} (60% fixed, ${(f6 / a).toFixed(2)}x)`);
  }
}
console.log('a 100 special spent every time it comes up (the combo back to 0) against the floors alone');
for (const N of [300, 600]) for (const p of [0.93, 0.95, 0.97, 0.99]) {
  const b = session(p, 'floors', N), c = session(p, 'spend', N);
  console.log(`  ${N} words, ${Math.round(p * 100)}% clean: floors x${b.toFixed(2)}, spent at 100 x${c.toFixed(2)}, ratio ${(c / b).toFixed(2)}`);
}
