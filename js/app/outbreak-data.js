// Outbreaks (Gid and Art, 3 Dec 2026; OUTBREAKS.md): smaller raid bosses that break out at spots on the Keyspace map
// where it is being corrupted. Beating one repairs that spot. Each can be beaten alone in 10 to 20 minutes, or faster
// with others. This file holds the numbers and the pure rules, with no DOM, so node runs them
// (tools/outbreaks/balance.js) and a server can use the same file later:
//   ROSTER, SIZES, PLACES      which bosses break out, how big they are and where
//   N                          the schedule, the population and the HP rules
//   soloHp(size, wpm)          the HP one operator at that speed clears in the size's target time
//   wpmOf()                    the player's recent speed (WPM.stats().avgWpm), or 60
//   Dyn.create(o)              the dynamic pace: a level from 0 (the starting pace, never lower) to 1
//   payout(rows, size)         the coin and XP shares of a kill
//   SOVEREIGN                  the hook for the fourth Superboss, see below
window.OutbreakData = (() => {
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

  // ---------- sizes ----------
  // engine: 'rush' runs the Boss Rush fight and scene for that boss (js/app/rush/), 'sb' the Superboss fight and
  // scene (js/app/sb-*.js). targetMin: minutes one operator at their own speed needs to finish it alone.
  // rate (on each boss): [damage a minute a 60 wpm typist deals it over a long fight, with specials, blocks, stuns and
  // the dynamic pace; how that grows with speed]: damage a minute = rate[0] x (wpm / 60) ^ rate[1]. Faster typists
  // climb the combo tiers sooner, so damage grows faster than speed. Measured by tools/outbreaks/balance.js (CAL=1).
  const SIZES = {
    small: { id: 'small', name: 'Small', targetMin: 12, engine: 'rush', rate: [3000, 1.65] },
    medium: { id: 'medium', name: 'Medium', targetMin: 20, engine: 'sb', rate: [550, 1.8] },
  };

  // ---------- the bosses ----------
  // w: how often it is picked. The Boss Rush titans are most of the small ones; the Breach chapter bosses come now
  // and then. Syntax Error stays the World Boss and never breaks out.
  const ROSTER = [
    { id: 'siege', name: 'Siege Titan', size: 'small', w: 3, rate: [2296, 1.28] },
    { id: 'warden', name: 'Firewall Warden', size: 'small', w: 3, rate: [3534, 1.65] },
    { id: 'colossus', name: 'Data Colossus', size: 'small', w: 3, rate: [4101, 1.36] },
    { id: 'king', name: 'Kernel King', size: 'small', w: 3, rate: [3005, 1.68] },
    { id: 'half', name: 'Half-Compiled', size: 'small', w: 3, rate: [3531, 1.73] },
    { id: 'brute', name: 'Overclocked Brute', size: 'small', w: 3, rate: [2549, 1.95] },
    { id: 'jackpot', name: 'The Jackpot', size: 'small', w: 1, rate: [2748, 1.77] },
    { id: 'sign', name: 'The Signboard', size: 'small', w: 1, rate: [2164, 1.6] },
    { id: 'announcer', name: 'The Announcer', size: 'small', w: 1, rate: [2909, 1.64] },
    { id: 'press', name: 'The Press', size: 'small', w: 1, rate: [2953, 1.65] },
    { id: 'correction', name: 'The Correction', size: 'small', w: 1, rate: [3722, 1.66] },
    { id: 'hydra', name: 'Kernel Hydra', size: 'medium', w: 3, rate: [641, 2.0] },
    { id: 'compiler', name: 'The Compiler', size: 'medium', w: 3, rate: [365, 1.39] },
    { id: 'leviathan', name: 'Packet Leviathan', size: 'medium', w: 3, rate: [551, 1.87] },
    // SOVEREIGN: Sovereign Protocol, the fourth Superboss, lives on its own branch. When that branch merges (its
    // SuperData.BOSSES entry and its sb-*.js model), set on to true. It then breaks out rarely, as a medium outbreak
    // with its own target time; nothing else here needs to change. Kept off so every browser sees the same schedule.
    { id: 'sovereign', name: 'Sovereign Protocol', size: 'medium', w: 0.6, rare: true, targetMin: 22, rate: [550, 1.8], on: false },
  ];
  const SOVEREIGN = ROSTER.find(b => b.id === 'sovereign');
  const boss = id => ROSTER.find(b => b.id === id) || null;
  const live = () => ROSTER.filter(b => b.on !== false);
  const sizeOf = b => SIZES[(typeof b === 'string' ? boss(b) : b).size];
  const targetMin = b => { const x = typeof b === 'string' ? boss(b) : b; return x.targetMin || SIZES[x.size].targetMin; };

  // ---------- where ----------
  // Cities with a country code; each lane of the schedule (see N.lanes) breaks out in its own share of them,
  // so two live outbreaks never sit on the same spot.
  const PLACES = [
    { name: 'Manila', cc: 'PH', lon: 121.0, lat: 14.6 }, { name: 'Bangkok', cc: 'TH', lon: 100.5, lat: 13.8 },
    { name: 'Jakarta', cc: 'ID', lon: 106.8, lat: -6.2 }, { name: 'Tokyo', cc: 'JP', lon: 139.7, lat: 35.7 },
    { name: 'Seoul', cc: 'KR', lon: 127.0, lat: 37.6 }, { name: 'Sydney', cc: 'AU', lon: 151.2, lat: -33.9 },
    { name: 'Mumbai', cc: 'IN', lon: 72.9, lat: 19.1 }, { name: 'Dubai', cc: 'AE', lon: 55.3, lat: 25.2 },
    { name: 'Istanbul', cc: 'TR', lon: 29.0, lat: 41.0 }, { name: 'Berlin', cc: 'DE', lon: 13.4, lat: 52.5 },
    { name: 'London', cc: 'GB', lon: -0.1, lat: 51.5 }, { name: 'Madrid', cc: 'ES', lon: -3.7, lat: 40.4 },
    { name: 'Lagos', cc: 'NG', lon: 3.4, lat: 6.5 }, { name: 'Nairobi', cc: 'KE', lon: 36.8, lat: -1.3 },
    { name: 'Cairo', cc: 'EG', lon: 31.2, lat: 30.0 }, { name: 'Sao Paulo', cc: 'BR', lon: -46.6, lat: -23.5 },
    { name: 'Mexico City', cc: 'MX', lon: -99.1, lat: 19.4 }, { name: 'Los Angeles', cc: 'US', lon: -118.2, lat: 34.1 },
    { name: 'New York', cc: 'US', lon: -74.0, lat: 40.7 }, { name: 'Toronto', cc: 'CA', lon: -79.4, lat: 43.7 },
    { name: 'Buenos Aires', cc: 'AR', lon: -58.4, lat: -34.6 }, { name: 'Lima', cc: 'PE', lon: -77.0, lat: -12.0 },
    { name: 'Bogota', cc: 'CO', lon: -74.1, lat: 4.7 }, { name: 'Cape Town', cc: 'ZA', lon: 18.4, lat: -33.9 },
    { name: 'Ho Chi Minh City', cc: 'VN', lon: 106.7, lat: 10.8 }, { name: 'Kuala Lumpur', cc: 'MY', lon: 101.7, lat: 3.1 },
    { name: 'Taipei', cc: 'TW', lon: 121.6, lat: 25.0 }, { name: 'Singapore', cc: 'SG', lon: 103.8, lat: 1.35 },
    { name: 'Paris', cc: 'FR', lon: 2.35, lat: 48.9 }, { name: 'Stockholm', cc: 'SE', lon: 18.1, lat: 59.3 },
  ];
  const place = name => PLACES.find(p => p.name === name) || null;

  // ---------- the schedule and the population ----------
  const MIN = 60000;
  const N = {
    // 3 to 5 live at a time: five lanes, each with one outbreak at a time. Lanes 0 to 2 always run; lane 3 starts new
    // ones from 12:00 to 02:00 Bangkok time and lane 4 from 17:00 to 01:00, the busy hours.
    lanes: 5,
    laneHours: [null, null, null, [12, 26], [17, 25]],
    lifeMs: 60 * MIN,               // an outbreak lasts an hour unless it's beaten first
    gapMs: [0.3 * MIN, 1 * MIN],    // then the next one in its lane breaks out this long after
    dayMs: 24 * 3600000,            // the schedule is worked out a day at a time, so it never runs from launch
    dayOffMs: 23 * 3600000,         // days start at 23:00 UTC, 06:00 in Bangkok, when only lanes 0 to 2 run
    stepMs: 5000,                   // the simulation's step
    cap: 10,                        // operators in one fight; the 11th opens a second fight of the same outbreak
    joinShare: 0.4,                 // each operator after the first adds 40% of a solo HP, times the share left (Gid, 3 Dec 2026: was 0.7)
    // simulated operators: one arrives every arriveMin minutes on average (busy to quiet hours, a medium outbreak a
    // little more often), stays stayMin minutes, and deals a solo HP in its target time times skill
    arriveMin: [3, 10], mediumK: 1.25,
    stayMin: [5, 15],
    skill: [0.5, 1.1],
    firstMin: [0.5, 5],
    wpm: [38, 128],
  };
  // Bangkok hour, since most players are in Southeast Asia (js/app/activity.js does the same); 1 at 21:00, 0 at 09:00
  const bkkHour = t => ((t / 36e5 + 7) % 24 + 24) % 24;
  const busy = t => 0.5 + 0.5 * Math.cos((bkkHour(t) - 21) / 24 * Math.PI * 2);
  function laneOpen(L, t) {
    const w = N.laneHours[L];
    if (!w) return true;
    const h = bkkHour(t);
    return (h >= w[0] && h < w[1]) || (h + 24 >= w[0] && h + 24 < w[1]);
  }

  // ---------- HP ----------
  // A solo outbreak is sized to the player: the HP they clear in the target time at their own speed.
  function soloHp(b, wpm) {
    const x = typeof b === 'string' ? boss(b) : b, r = x.rate || SIZES[x.size].rate;
    return Math.round(r[0] * Math.pow(clamp(wpm || 60, 20, 220) / 60, r[1]) * targetMin(x) / 10) * 10;
  }
  // the player's recent speed: the average of their last 20 runs (WPM.stats), or 60 with none yet
  function wpmOf() {
    if (typeof window !== 'undefined' && window.__obWpm) return clamp(window.__obWpm, 20, 220);   // tests: _ob.wpm(n)
    try { const s = window.WPM && WPM.stats(); return s && s.avgWpm ? clamp(s.avgWpm, 20, 220) : 60; } catch (e) { return 60; }
  }
  // the starting pace, toned down: a titan fight is sized for 70% of your speed (30 to 70 wpm), a Superbosses' windows for
  // 80% of it (45 to 90 wpm, Casual to Normal; they're tuned for Art's 200)
  const basePace = (b, wpm) => (sizeOf(b).engine === 'rush' ? clamp(Math.round(wpm * 0.7), 30, 70) : clamp(Math.round(wpm * 0.8), 45, 90));

  // ---------- teamwork ----------
  // block words: one more for every 3 operators past the first; alone one fewer (at least one) and a window 10% tighter
  const blockExtra = n => (n <= 1 ? -1 : Math.floor((n - 1) / 3));
  const blockK = n => (n <= 1 ? 0.9 : 1);
  // the battery drains at the World Boss rate, a quarter slower with 3 or more operators in the fight
  const drainK = n => (n >= 3 ? 0.75 : 1);

  // ---------- the dynamic pace ----------
  // Every 5 s it looks at the last 20 s: fast clean typing with no hits raises the level, a few hits, low accuracy or
  // low integrity lower it, anything else lets it creep up slowly. It never goes under 0, the starting pace. k() is the
  // multiplier on the pace: 1 at level 0, up to 1.8 at level 1.
  const DYN = { stepMs: 5000, windowMs: 20000, up: 0.07, creep: 0.012, down: 0.05, fastK: 1.1, goodAcc: 0.95, badAcc: 0.86, lowHp: 0.35, maxK: 0.8, levels: 6 };
  const Dyn = {
    create(o = {}) {
      let L = 0, at = 0, why = 'start';
      const on = o.on !== false;
      const log = [];
      const k = () => 1 + DYN.maxK * L;
      return {
        k, on,
        level: () => L,
        // 1 to 6
        n: () => 1 + Math.min(DYN.levels - 1, Math.floor(L * (DYN.levels - 1) + 1e-6)),
        why: () => why,
        log: () => log.slice(),
        set(v) { L = clamp(v, 0, 1); },
        // s: { t, wpm (last 20 s), acc 0..1 (last 20 s), hits (last 20 s), hp 0..1, pace (wpm the fight asks for now) }
        step(s) {
          if (!on || s.t - at < DYN.stepMs) return false;
          at = s.t;
          const before = L;
          if (s.hits >= 2 || (s.keys > 10 && s.acc < DYN.badAcc) || s.hp < DYN.lowHp) { L = Math.max(0, L - DYN.down); why = 'ease'; }
          else if (s.hits === 0 && s.acc >= DYN.goodAcc && s.wpm >= s.pace * DYN.fastK) { L = Math.min(1, L + DYN.up); why = 'up'; }
          else if (s.hits <= 1) { L = Math.min(1, L + DYN.creep); why = 'creep'; }
          else why = 'hold';
          if (L !== before) { log.push({ t: s.t, L: +L.toFixed(3), why, wpm: Math.round(s.wpm), acc: +s.acc.toFixed(3), hits: s.hits }); if (log.length > 200) log.shift(); }
          return L !== before;
        },
      };
    },
  };

  // ---------- rewards ----------
  // rows: [{ name, dmg, you }] for everyone who fought. A share of the pool goes to everyone at 5% of the damage or more,
  // by their share of that damage; the top 3 get 50%, 30% and 20% more. The pool grows 15% for each other operator who
  // made the cut, up to double: a group kill pays more in all.
  function payout(rows, size, R = (window.REWARDS && REWARDS.outbreak) || null) {
    R = R || { pool: { small: { coins: 120, xp: 80 }, medium: { coins: 240, xp: 150 } }, minShare: 0.05, top: [0.5, 0.3, 0.2], group: { per: 0.15, max: 1 } };
    const pool = R.pool[size] || R.pool.small;
    const total = rows.reduce((a, r) => a + Math.max(0, r.dmg), 0) || 1;
    const ranked = rows.map(r => ({ ...r, share: Math.max(0, r.dmg) / total })).sort((a, b) => b.dmg - a.dmg);
    const ok = ranked.filter(r => r.share >= R.minShare);
    const okTotal = ok.reduce((a, r) => a + r.share, 0) || 1;
    const groupK = 1 + Math.min(R.group.max, R.group.per * Math.max(0, ok.length - 1));
    ranked.forEach((r, i) => {
      r.rank = i + 1;
      r.paid = r.share >= R.minShare;
      const top = i < R.top.length ? 1 + R.top[i] : 1;
      r.coins = r.paid ? Math.round(pool.coins * groupK * (r.share / okTotal) * top) : 0;
      r.xp = r.paid ? Math.max(10, Math.round(pool.xp * groupK * (r.share / okTotal) * top)) : 0;
      r.bonus = r.paid && i < R.top.length ? R.top[i] : 0;
    });
    return { rows: ranked, groupK, pool };
  }

  return { SIZES, ROSTER, SOVEREIGN, boss, live, sizeOf, targetMin, PLACES, place, N, MIN, bkkHour, busy, laneOpen, soloHp, wpmOf, basePace, blockExtra, blockK, drainK, DYN, Dyn, payout, clamp };
})();
