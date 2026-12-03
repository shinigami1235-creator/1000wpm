// The Outbreak world, simulated (OUTBREAKS.md). There is no server yet, so every browser works out the same
// outbreaks from the clock: each day's schedule of outbreaks, their bosses, places and simulated operators all come
// from a random generator seeded by the day, the lane and the outbreak's number in it (the World Boss
// seeds its face-offs the same way, js/app/boss-rules.js). No DOM; node runs it (tools/outbreaks/balance.js).
//
//   OutbreakSim.at(t, kills)       live outbreak groups at time t: [group] (a full outbreak has a second group)
//   OutbreakSim.find(gid, t, kills)  one group by id, live or not
//   OutbreakSim.recent(t, ms, kills) groups that broke out in the last ms
//   OutbreakSim.view(g, t)         where a group stands at t: { frac, count, present: [op], full, dead, left (ms) }
//   OutbreakSim.make(spec)         one outbreak from a spec, for tests and forced spawns
//   kills: { gid: ms } kills this browser saw itself (OutbreakNet keeps them); a group dies there instead
//
// ids: o<day, base 36>.<lane>.<n>, and .2 on the end for a full outbreak's second fight; test spawns are ot<n>
// A group: { gid, id, copy, boss, name, size, place, start, end, killAt, hp/max per step, ops: [op] }
// An op:   { name, wpm, skill, join, leave, rate }   rate is solo HPs per ms; units(op, t) is what it dealt by t
window.OutbreakSim = (() => {
  const D = () => window.OutbreakData;
  function hash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function rng(key) {
    let a = hash(key);
    return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  // simulated handles: the Superboss's viewers (SuperData.HANDLES) when that file is loaded. A name is picked by a hash
  // of the operator's key, never from the outbreak's generator, so pages with and without the list get the same numbers.
  const FALLBACK = 'nova_k keycap_kid pixelrat m1ss_typo linearfan tactile_tom qwerty_queen thockwave sprintkey bytebean clackattack homerow_hero lofi_lena ghostkeys zeroping mintswitch inkline kbd_kai'.split(' ');
  const handles = () => (window.SuperData && SuperData.HANDLES) || FALLBACK;
  const lerp = (a, b, k) => a + (b - a) * k;

  // ---------- one outbreak ----------
  // spec: { key, lane, day, n, start, until (latest end), prev, boss?, place?, pop? (operators already in at start), kills }
  function make(spec) {
    const X = D(), N = X.N, r = rng(spec.key);
    const R = (a, b) => a + r() * (b - a);
    // the boss: weighted, never the one this lane just had nor one live anywhere else when it breaks out (avoid)
    let b = spec.boss ? X.boss(spec.boss) : null;
    if (!b) {
      let pool = X.live().filter(x => (!spec.prev || x.id !== spec.prev.boss) && !(spec.avoid || []).includes(x.id));
      if (!pool.length) pool = X.live();
      let w = r() * pool.reduce((a, x) => a + x.w, 0);
      b = pool.find(x => (w -= x.w) < 0) || pool[0];
    } else r();
    // the place: this lane's share of the cities, never the one it just had
    let p = spec.place ? X.place(spec.place) : null;
    if (!p) {
      const mine = X.PLACES.filter((x, i) => spec.lane >= X.N.lanes || i % N.lanes === spec.lane).filter(x => !spec.prev || x.name !== spec.prev.place.name);
      p = mine[Math.floor(r() * mine.length)];
    } else r();
    const start = spec.start, end = Math.min(start + N.lifeMs, spec.until || Infinity);
    const tMs = X.targetMin(b) * X.MIN;
    // the operators who come, in order
    const ops = [];
    const add = (join, i) => {
      const skill = R(N.skill[0], N.skill[1]);
      const h = handles();
      ops.push({ i, key: spec.key + ':' + i, name: h[hash(spec.key + ':' + i) % h.length], wpm: Math.round(lerp(N.wpm[0], N.wpm[1], Math.pow(r(), 1.3))),
        skill, join, stay: R(N.stayMin[0], N.stayMin[1]) * X.MIN, rate: skill / tMs, g: -1, leave: 0 });
    };
    // a test spawn with a population: they came over the 4 minutes before
    for (let i = 0; i < (spec.pop || 0); i++) add(start + (i / Math.max(1, spec.pop)) * 4 * X.MIN * 0.9, ops.length);
    let at = start + (spec.pop ? 4 * X.MIN : R(N.firstMin[0], N.firstMin[1]) * X.MIN);
    while (at < end && ops.length < 120) {
      add(at, ops.length);
      const mean = lerp(N.arriveMin[1], N.arriveMin[0], X.busy(at)) / (b.size === 'medium' ? N.mediumK : 1);
      at += -Math.log(1 - r() * 0.999) * mean * X.MIN;
    }
    const sim = run({ ops, start, end, id: spec.id, kills: spec.kills || {} });
    const groups = sim.groups.map((g, gi) => ({
      gid: gi ? spec.id + '.2' : spec.id, id: spec.id, copy: gi, boss: b.id, name: b.name, size: b.size, place: p, lane: spec.lane, test: !!spec.test,
      start: gi ? g.t0 : spec.start, end: g.killAt != null ? g.killAt : end, lifeEnd: end, killAt: g.killAt, local: g.local,
      t0: g.t0, step: N.stepMs, hp: g.hp, max: g.max, count: g.count, ops: ops.filter(o => o.g === gi), joined0: g.joined0,
    }));
    return { id: spec.id, key: spec.key, lane: spec.lane, boss: b.id, place: p, start: spec.start, end: Math.max(...groups.map(g => g.end)), groups };
  }

  // the steps: operators join (the main fight until it's full, then a second fight), deal damage, leave or win
  function run(o) {
    const X = D(), N = X.N, step = N.stepMs;
    const groups = [];
    const group = t0 => { const g = { t0, hp: [], max: [], count: [], cur: 1, curMax: 1, joined: 0, joined0: 0, killAt: null, local: false, n: 0 }; groups.push(g); return g; };
    const main = group(o.start);
    let next = 0;
    const ops = o.ops;
    for (let t = o.start; t <= o.end + 1; t += step) {
      // arrivals up to t: the main fight until it's full, then a second fight of the same outbreak
      while (next < ops.length && ops[next].join <= t) {
        const op = ops[next++];
        const present = g => ops.filter(x => x.g === groups.indexOf(g) && x.join <= t && x.leave > t).length;
        let g = null;
        if (main.killAt == null && present(main) < N.cap) g = main;
        else if (main.killAt == null) { g = groups[1] || group(t); if (g.killAt != null || present(g) >= N.cap) g = null; }
        else if (groups[1] && groups[1].killAt == null && present(groups[1]) < N.cap) g = groups[1];
        if (!g) { op.g = -2; continue; }
        const gi = groups.indexOf(g);
        if (g.joined > 0) { const k = g.cur / g.curMax; g.curMax += N.joinShare; g.cur += N.joinShare * k; }
        g.joined++;
        op.g = gi; op.leave = Math.min(op.join + op.stay, o.end);
      }
      for (let gi = 0; gi < groups.length; gi++) {
        const g = groups[gi];
        const idx = Math.round((t - g.t0) / step);
        if (g.killAt == null) {
          const lk = o.kills[gi ? o.id + '.2' : o.id];
          let n = 0;
          for (const op of ops) if (op.g === gi && op.join <= t && op.leave > t) { n++; g.cur -= op.rate * Math.min(step, t - op.join); }
          g.n = n;
          if (g.cur <= 0 || (lk != null && lk <= t)) {
            g.killAt = lk != null && lk <= t ? lk : t; g.local = lk != null && lk <= t; g.cur = Math.max(0, g.cur);
            for (const op of ops) if (op.g === gi && op.leave > g.killAt) op.leave = Math.max(op.join, g.killAt);
          }
        }
        if (idx >= 0) { g.hp[idx] = g.killAt != null && g.killAt <= t ? 0 : g.cur; g.max[idx] = g.curMax; g.count[idx] = g.killAt != null && g.killAt <= t ? 0 : g.n; }
      }
      if (groups.every(g => g.killAt != null)) break;
    }
    return { groups };
  }
  const units = (op, t) => Math.max(0, op.rate * (Math.min(t, op.leave) - op.join));

  // ---------- the day's schedule ----------
  // All five lanes are worked out together, one Keyspace day at a time (from 06:00 Bangkok time, the quietest hour),
  // in the order outbreaks break out: each new one takes a boss nobody else is fighting at that moment, and its
  // lane's next one breaks out a little after it ends. An outbreak still live at 06:00 ends there.
  const cache = new Map();
  const dayOf = t => Math.floor((t - D().N.dayOffMs) / D().N.dayMs);
  function day(d, kills = {}) {
    const X = D(), N = X.N;
    const d36 = d.toString(36), pre = `o${d36}.`;
    const kk = Object.keys(kills).filter(k => k.startsWith(pre)).sort().map(k => k + '@' + kills[k]).join(',');
    const key = d + ':' + kk;
    if (cache.has(key)) return cache.get(key);
    const from = d * N.dayMs + N.dayOffMs, until = from + N.dayMs;
    const r = rng(`day:${d}`);
    const next = Array.from({ length: N.lanes }, (_, L) => from + r() * 0.5 * X.MIN + L * 1000), n = new Array(N.lanes).fill(0), prev = new Array(N.lanes).fill(null);
    const out = [];
    for (let guard = 0; guard < 600; guard++) {
      let L = -1;
      for (let i = 0; i < N.lanes; i++) if (next[i] < until - 10 * X.MIN && (L < 0 || next[i] < next[L])) L = i;
      if (L < 0) break;
      const t = next[L];
      if (!X.laneOpen(L, t)) { next[L] = t + 5 * X.MIN; continue; }
      const avoid = out.filter(o => o.start <= t && o.end > t).map(o => o.boss);
      const id = `${pre}${L}.${n[L]}`;
      const ob = make({ key: `ob:${d}:${L}:${n[L]}`, id, lane: L, day: d, n: n[L], start: t, until, prev: prev[L], kills, avoid });
      out.push(ob); prev[L] = ob; n[L]++;
      next[L] = ob.end + lerp(N.gapMs[0], N.gapMs[1], rng(`gap:${id}`)());
    }
    if (cache.size > 12) cache.delete(cache.keys().next().value);
    cache.set(key, out);
    return out;
  }
  // every outbreak touching time t
  const obsAt = (t, kills) => day(dayOf(t), kills).filter(x => x.start <= t && x.end > t);
  function at(t, kills = {}, extra = []) {
    const out = [];
    for (const ob of obsAt(t, kills).concat(extra)) for (const g of ob.groups) if (g.start <= t && g.end > t) out.push(g);
    return out;
  }
  function recent(t, ms, kills = {}, extra = []) { return at(t, kills, extra).filter(g => g.start > t - ms); }
  // a group by id: the day it broke out on is in its id
  function find(gid, t, kills = {}, extra = []) {
    for (const ob of extra) for (const g of ob.groups) if (g.gid === gid) return g;
    const m = /^o([0-9a-z]+)\.(\d)\.(\d+)(\.2)?$/.exec(gid || '');
    if (!m) return null;
    const id = gid.replace(/\.2$/, '');
    const ob = day(parseInt(m[1], 36), kills).find(x => x.id === id);
    return ob ? ob.groups.find(g => g.gid === gid) || null : null;
  }
  function view(g, t) {
    const i = Math.max(0, Math.min(g.hp.length - 1, Math.floor((t - g.t0) / g.step)));
    const hp = g.hp[i] != null ? g.hp[i] : 1, max = g.max[i] || 1;
    const dead = g.killAt != null && g.killAt <= t;
    const present = dead ? [] : g.ops.filter(o => o.join <= t && o.leave > t);
    return {
      gid: g.gid, frac: dead ? 0 : Math.max(0, hp / max), hp, max, count: present.length, present, dead, full: present.length >= D().N.cap,
      left: Math.max(0, g.lifeEnd - t), joined: g.ops.filter(o => o.join <= t).length,
    };
  }

  return { make, at, find, recent, view, units, day, dayOf, hash, rng, run };
})();
