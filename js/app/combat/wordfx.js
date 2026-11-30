// Word effects (Gid, 30 Nov 2026): now and then a word ahead in your line gets fogged, crossed out,
// flipped, scrambled and so on. The word itself never changes. An effect lands on a word when it is
// 3 or 4 words ahead of the one you're on and stays the same until you've sent it; Vanishing is the
// one that moves while you type, fading the word out once you start it. A word with an effect typed
// clean deals bonus damage (TypeOpts.FX bonus). Players pick the effects in the typing options.
//
//   const W = WordFX.create({ rng, now, busy: i => bool })   busy: words that are lit for a special
//   W.tick(base)          once per paint: rolls the word reaching 4 ahead (base: the words, current first)
//   W.burst(id, n, why)   a boss move: the next n free words from 3 ahead get effect id. Returns how many
//   W.mood(weights)       leans the random effects, like { vanish: 3 } for the World Boss's memory leak
//   W.view(base)          [fx | null] by index for WordFlow.render({ fx })
//   W.shift()             the line moved on one word: returns the effect the sent word had, or null
//   W.bonus(f, clean)     the damage multiplier for a sent word with effect f, counted in W.stats()
//   W.clear()             drop every effect (the line was swapped out)
//   W.stats()             { seen, clean, bonusDmg }   W.addBonus(dmg) counts extra damage dealt
//
// Rates: one word in 25 by default ('How often' in the options: 40, 25 or 15), never two within 5 words of
// each other, never on the word you're on or the next two. A burst covers 2 to 4 words and the bursts
// are at least 12 s apart. Reduce flashing and reduced motion are handled in css/typeopts.css.
window.WordFX = (() => {
  const LAND = [3, 4], GAP = 5, BURST_GAP = 12000;
  const GLYPHS = '#%&@$?!<>/{}[]=+*01';
  function create(o = {}) {
    const rng = o.rng || Math.random, now = o.now || (() => performance.now());
    const busy = o.busy || (() => false);
    let items = [], front = LAND[1], last = -99, lastId = '', lastBurst = -1e9, weights = {};
    let stats = { seen: 0, clean: 0, bonusDmg: 0 }, quiet = false;
    const enabled = () => (window.TypeOpts ? TypeOpts.fx() : []);
    const rate = () => (window.TypeOpts ? TypeOpts.fxRate() : 1 / 25);
    const at = i => items.find(x => x.pos === i);
    // a, I, an, to: too short for an effect to mean anything
    const short = w => !w || w.length < 3;
    function pickId() {
      const on = enabled();
      if (!on.length) return null;
      const pool = on.filter(id => id !== lastId);
      const list = pool.length ? pool : on;
      const w = list.map(id => weights[id] || 1), tot = w.reduce((a, b) => a + b, 0);
      let r = rng() * tot;
      for (let i = 0; i < list.length; i++) { r -= w[i]; if (r <= 0) return list[i]; }
      return list[list.length - 1];
    }
    function put(i, id, base) {
      const word = base && base[i] || '';
      let g = '';
      for (let k = 0; k < word.length; k++) g += GLYPHS[Math.floor(rng() * GLYPHS.length)];
      items.push({ pos: i, id, at: now(), word, glyphs: g, openAt: 0, goAt: 0 });
      last = i; lastId = id;
      if (window.TypeOpts && TypeOpts.fxSound && !quiet) TypeOpts.fxSound(id);
    }
    // roll each word once as it reaches 4 ahead (or 3, if two went at once)
    function tick(base = []) {
      const on = enabled();
      // a word that gets lit for a special later takes the special's look instead (never the word you're on)
      items = items.filter(x => x.pos <= 0 || !busy(x.pos));
      while (front <= LAND[1]) {
        const i = front++;
        if (i < LAND[0] || i >= base.length || !on.length) continue;
        if (at(i) || busy(i) || i - last < GAP || short(base[i])) continue;
        if (rng() < rate()) { const id = pickId(); if (id) put(i, id, base); }
      }
    }
    function burst(id, n = 3, base = []) {
      if (!enabled().includes(id) || now() - lastBurst < BURST_GAP) return 0;
      let got = 0;
      for (let i = LAND[0]; got < n && i < Math.min(base.length, LAND[0] + n + 4); i++) {
        if (at(i) || busy(i) || short(base[i])) continue;
        quiet = got > 0; put(i, id, base); got++;   // one sound for the whole burst
      }
      quiet = false;
      if (got) { lastBurst = now(); front = Math.max(front, last + 1); }
      return got;
    }
    function view(base = []) {
      const t = now();
      return base.slice(0, 51).map((w, i) => {
        const x = at(i);
        if (!x) return null;
        if (x.id === 'redacted' && i <= 1 && !x.openAt) x.openAt = t;
        return { id: x.id, el: t - x.at, open: !!x.openAt, oel: x.openAt ? t - x.openAt : 0,
          settled: i <= 2 || t - x.at > 500 + 90 * x.word.length, glyphs: x.glyphs, item: x };
      });
    }
    function shift() {
      const sent = at(0) || null;
      items = items.filter(x => x.pos > 0);
      for (const x of items) x.pos--;
      front = Math.max(LAND[0], front - 1); last--;
      if (sent) stats.seen++;
      return sent;
    }
    function bonus(f, clean) {
      if (!f || !clean) return 1;
      const info = window.TypeOpts && TypeOpts.fxInfo(f.id);
      stats.clean++;
      return 1 + (info ? info.bonus : 0);
    }
    return {
      tick, burst, view, shift, bonus,
      mood(w) { weights = { ...(w || {}) }; },
      clear() { items = []; front = LAND[0]; last = -99; },
      has: i => !!at(i),
      addBonus(d) { stats.bonusDmg += d || 0; },
      stats: () => ({ ...stats }),
      items: () => items.slice(),
      // tests and stills: put an effect on word i now
      debugPut(i, id, base) { items = items.filter(x => x.pos !== i); put(i, id, base); },
    };
  }
  return { create };
})();
