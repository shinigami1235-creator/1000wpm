// The Outbreak layer on top of the two fight engines (OUTBREAKS.md), with no DOM so node runs it too
// (tools/outbreaks/balance.js). The pages (js/app/outbreaks.js, js/app/rush/page.js) use it the same way.
//
//   OutbreakFight.setup({ boss, wpm, units, frac, first, dyn })  -> setup for one fight:
//     { engine, solo, max, start, ref, base, pace(k, n) ... }    solo: your solo HP; max/start: the boss's HP now in your
//                                                                 units (the world's solo HPs times yours)
//   OutbreakFight.rushPlan(s)       a Boss Rush plan for a small outbreak (RushFight.create({ plan, maxHp, startHp, ref }))
//   OutbreakFight.rushPace(plan, s, k, n)   the pace knobs at multiplier k with n operators in the fight
//   OutbreakFight.sbOpts(s, dyn, n) the SuperFight.create options for a medium outbreak (tune, HP, block words)
//   OutbreakFight.team({ crew, solo, at0, cap })  the other operators: tick(t) -> { hits: [{ name, amount }], grow }
//   OutbreakFight.sampler()         your last 20 s for the dynamic pace: word(n letters, ok), key(ok), hit(), read(t, hp)
window.OutbreakFight = (() => {
  const D = () => window.OutbreakData;
  const hpScale = k => (typeof Combat !== 'undefined' && Combat.hpScale ? Combat.hpScale(k) : 1);

  function setup(o) {
    const X = D(), b = X.boss(o.boss), size = X.SIZES[b.size];
    const wpm = o.wpm || 60;
    const solo = X.soloHp(b, wpm);
    // the world counts in solo HPs; your fight shows them in yours. Joining a fight someone is in adds 70% of a solo HP
    // times the share left, so the bar holds still and you take on what's left of your part
    const units = o.units != null ? o.units : 1, frac = o.frac != null ? o.frac : 1;
    const addU = o.first ? 0 : X.N.joinShare;
    const maxU = units + addU, nowU = frac * units + addU * frac;
    const base = X.basePace(b, wpm);
    return { boss: b, size: b.size, engine: size.engine, wpm, solo, base, maxU, nowU, max: Math.round(maxU * solo), start: Math.max(1, Math.round(nowU * solo)), targetMin: X.targetMin(b) };
  }

  // ---------- Boss Rush: a small outbreak ----------
  function rushPlan(s) {
    const RD = window.RushData, b = RD.ROSTER.find(x => x.id === s.boss.id);
    const i = RD.ROSTER.indexOf(b);
    const knobs = RushDirector.knobs(s.base, b, 1);
    // the usual rush fight for the same player at the starting pace: every share-of-HP number is a share of it
    s.ref = Math.round(knobs.hp * hpScale('rush'));
    knobs.hp = Math.round(s.max / hpScale('rush'));
    // the fight enrages at 2.2 times T: here past the target time, not after 75 s
    knobs.T = s.targetMin * 60;
    const plan = { n: 1, slot: { n: 1, i, mark: 1, boss: b, title: b.name }, boss: b, mark: 1, twists: [], S: s.base, knobs, floor: null, help: null, boost: null, retry: false, why: ['outbreak'], outbreak: true };
    plan.base = { ...knobs };
    rushPace(plan, s, 1, 1);
    return plan;
  }
  // the pace at multiplier k: the knobs of a faster speed for the attacks, the windows and the words, never the HP
  function rushPace(plan, s, k, n) {
    const X = D(), kn = RushDirector.knobs(s.base * Math.max(1, k), plan.boss, 1), K = plan.knobs;
    K.interval = kn.interval; K.react = kn.react; K.typo = kn.typo; K.diff = kn.diff; K.minLen = kn.minLen; K.maxLen = kn.maxLen;
    K.perChar = Math.round(kn.perChar * X.blockK(n));
    K.counters = Math.max(1, Math.min(5, kn.counters + X.blockExtra(n)));
    plan.S = Math.round(s.base * Math.max(1, k) * 10) / 10;
    return K;
  }

  // ---------- Superboss: a medium outbreak ----------
  function sbOpts(s, dyn, n) {
    const X = D(), B = window.SuperData.boss(s.boss.id);
    s.ref = Math.round(s.base * 26 * B.hpK * hpScale('superboss'));
    return {
      boss: s.boss.id, tune: window.SuperData.tuneLive(s.base, () => (dyn ? dyn.k() : 1), { max: 180, name: 'Outbreak' }),
      maxHp: s.max, startHp: s.start, ref: s.ref,
      // it enrages at the end of the target time and a half: a long fight, not the stream's four and a half minutes
      enrageS: Math.round(s.targetMin * 60 * 1.5),
      blockExtra: () => Math.max(0, X.blockExtra(n())), blockK: () => X.blockK(n()),
    };
  }

  // ---------- the other operators ----------
  // crew: OutbreakNet.crew(gid). at0: the world time you joined. Each tick(t) (t: the world time as your fight sees it,
  // held while your fight is held) returns the damage each one dealt since the last tick, in your HP, and the HP to grow
  // by for each who joined since.
  function team(o) {
    const X = D(), crew = o.crew.map(c => ({ ...c, dmg: 0 }));
    let last = o.at0;
    const here = (c, t) => c.join <= t && t < Math.min(c.leave, c.until);
    // what each had dealt before you came, for the ranking
    for (const c of crew) c.before = Math.max(0, c.rate * (Math.min(o.at0, c.leave, c.until) - c.join)) * o.solo;
    function tick(t) {
      const hits = [];
      let grow = 0;
      for (const c of crew) {
        if (c.join > last && c.join <= t && c.join < c.until) grow += X.N.joinShare;
        const a = Math.max(last, c.join), z = Math.min(t, c.leave, c.until);
        if (z > a) { const amount = c.rate * (z - a) * o.solo; c.dmg += amount; hits.push({ name: c.name, amount }); }
      }
      last = Math.max(last, t);
      return { hits, grow: grow * o.solo };
    }
    const present = t => crew.filter(c => here(c, t));
    // everyone who fought while you were in, and before, for the ranking and the shares
    const rows = () => crew.filter(c => c.dmg > 0 || (c.before > 0 && c.leave > o.at0)).map(c => ({ name: c.name, wpm: c.wpm, dmg: c.before + c.dmg, here: false }));
    return { tick, present, rows, crew };
  }

  // ---------- your last 20 s, for the dynamic pace ----------
  function sampler(win = 20000) {
    let ev = [];
    const push = e => { ev.push(e); if (ev.length > 600) ev = ev.slice(-400); };
    return {
      word: (t, letters, ok) => push({ t, k: 'w', n: letters + 1, ok }),
      key: (t, ok) => push({ t, k: 'k', ok }),
      hit: t => push({ t, k: 'h' }),
      read(t) {
        ev = ev.filter(e => t - e.t < win);
        const keys = ev.filter(e => e.k === 'k'), good = keys.filter(e => e.ok).length;
        const letters = ev.filter(e => e.k === 'w' && e.ok).reduce((a, e) => a + e.n, 0);
        const span = Math.min(win, Math.max(5000, t - (ev.length ? ev[0].t : t)));
        return { wpm: letters / 5 / (span / 60000), acc: keys.length ? good / keys.length : 1, keys: keys.length, hits: ev.filter(e => e.k === 'h').length };
      },
    };
  }

  return { setup, rushPlan, rushPace, sbOpts, team, sampler };
})();
