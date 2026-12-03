// What the Outbreak pages ask the world (OUTBREAKS.md). Today it answers from the simulation in this browser
// (js/net/outbreak-sim.js) plus what this browser did itself; a server replaces the inside of this file and nothing
// else changes. NET.md and OUTBREAKS.md list the messages a server would send.
//
//   OutbreakNet.now()                the world clock (Date.now() plus the test skip)
//   OutbreakNet.list()               live outbreak fights: [row]
//   OutbreakNet.get(gid)             one fight, live or over: row or null
//   OutbreakNet.crew(gid)            the simulated operators of a fight, with when they join and leave: [op]
//   OutbreakNet.join(gid)            you join: -> { row, first } (first: nobody had joined, so no HP is added for you)
//   OutbreakNet.report(gid, units)   the solo HPs of damage you have dealt so far (the map's bar takes it off)
//   OutbreakNet.kill(gid, at)        you saw it die: the next outbreak in its lane comes after it
//   OutbreakNet.on('spawn', fn)      a new outbreak broke out: fn(row); -> off
//   OutbreakNet.test                 spawn(boss, place, { pop, ageMin }), pop(gid, n), skip(ms), clear()
//
// row: { gid, boss, name, size, place: { name, cc, lon, lat }, copy, start, end, frac, count, full, left, dead, ops:
//        [names fighting], test, local }
window.OutbreakNet = (() => {
  const S = () => window.OutbreakSim;
  const KEY = 'wpm-outbreaks';   // { kills: { gid: ms }, mine: { gid: { units, add, at } }, tests: [spec], skew }
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null') || {}; } catch (e) { return {}; } };
  let st = { kills: {}, mine: {}, tests: [], skew: 0, ...read() };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };
  const now = () => Date.now() + (st.skew || 0);

  // kills and your own damage older than a day can't touch the schedule any more
  (function prune() {
    const t = now(), keep = o => Object.fromEntries(Object.entries(o).filter(([, v]) => t - (typeof v === 'number' ? v : v.at || 0) < 86400000));
    st.kills = keep(st.kills || {}); st.mine = keep(st.mine || {});
    st.tests = (st.tests || []).filter(x => t - x.start < 2 * 3600000);
  })();

  // test spawns live in this browser only
  let tests = [], testKey = '';
  function testObs() {
    const k = JSON.stringify([st.tests, st.kills]);
    if (k !== testKey) {
      testKey = k;
      tests = st.tests.map(x => S().make({ ...x, kills: st.kills }));
    }
    return tests;
  }
  function row(g, t) {
    const v = S().view(g, t);
    let frac = v.frac;
    // what you did yourself: your join added HP, your damage took it off
    const m = st.mine[g.gid];
    if (m && !v.dead) frac = Math.max(0.002, (v.hp + (m.add || 0) - (m.units || 0)) / (v.max + (m.grow || 0)));
    const you = !!m && !v.dead && t - (m.at || 0) < 10000;
    return {
      gid: g.gid, id: g.id, boss: g.boss, name: g.name, size: g.size, place: g.place, copy: g.copy, lane: g.lane, start: g.start, end: g.end, lifeEnd: g.lifeEnd,
      frac, count: v.count + (you ? 1 : 0), full: v.count >= window.OutbreakData.N.cap, left: v.left, dead: v.dead || t >= g.end, local: !!g.local, test: !!g.test,
      ops: v.present.map(o => o.name), hp: v.hp, max: v.max, joined: v.joined,
    };
  }
  function list() { const t = now(); return S().at(t, st.kills, testObs()).map(g => row(g, t)).sort((a, b) => a.start - b.start); }
  function get(gid) { const t = now(), g = S().find(gid, t, st.kills, testObs()); return g ? row(g, t) : null; }
  function crew(gid) { const g = S().find(gid, now(), st.kills, testObs()); return g ? g.ops.map(o => ({ name: o.name, wpm: o.wpm, join: o.join, leave: o.join + o.stay, until: g.lifeEnd, rate: o.rate, key: o.key })) : []; }
  function join(gid) {
    const t = now(), g = S().find(gid, t, st.kills, testObs());
    if (!g) return null;
    const r = row(g, t);
    const first = r.joined === 0 && !st.mine[gid];
    const share = window.OutbreakData.N.joinShare;
    st.mine[gid] = { units: (st.mine[gid] && st.mine[gid].units) || 0, add: first ? 0 : share * r.frac, grow: first ? 0 : share, at: t };
    save();
    return { row: r, first };
  }
  function report(gid, units) { const m = st.mine[gid]; if (!m) return; m.units = units; m.at = now(); save(); }
  function kill(gid, at = now()) { st.kills[gid] = at; save(); }
  function leave(gid) { const m = st.mine[gid]; if (m) { m.at = 0; save(); } }

  // ---------- events: a poll once a second while anyone listens ----------
  const subs = new Set();
  let timer = 0, seen = null;
  function poll() {
    const rows = list(), ids = new Set(rows.map(r => r.gid));
    if (seen) for (const r of rows) if (!seen.has(r.gid) && !r.copy) subs.forEach(f => { try { f(r); } catch (e) { console.error(e); } });
    seen = ids;
  }
  function on(ev, fn) {
    if (ev !== 'spawn') return () => {};
    subs.add(fn);
    if (!timer) { seen = new Set(list().map(r => r.gid)); timer = setInterval(poll, 1000); }
    return () => { subs.delete(fn); if (!subs.size) { clearInterval(timer); timer = 0; seen = null; } };
  }

  // ---------- test switches ----------
  let tn = 0;
  const test = {
    // a boss breaking out now (place: a city name from OutbreakData.PLACES; pop: operators already fighting, who came
    // over the last 4 minutes; ageMin: minutes since it broke out)
    spawn(bossId, placeName, o = {}) {
      const D = window.OutbreakData, b = D.boss(bossId) || D.boss('king');
      const p = D.place(placeName) || D.PLACES[Math.floor(Math.random() * D.PLACES.length)];
      const id = 'ot' + (Date.now() % 1e7).toString(36) + (tn++);
      const age = o.ageMin != null ? o.ageMin : o.pop ? 4 : 0;
      st.tests.push({ key: 'test:' + id, id, lane: 9, start: now() - age * 60000, boss: b.id, place: p.name, pop: o.pop || 0, test: true });
      save();
      return id;
    },
    // n simulated operators fighting it now
    pop(gid, n) {
      const x = st.tests.find(y => y.id === gid);
      if (!x) return false;
      x.pop = n; x.start = Math.min(x.start, now() - 4 * 60000); save(); return true;
    },
    skip(ms) { st.skew = (st.skew || 0) + ms; save(); return now(); },
    clear() { st = { kills: {}, mine: {}, tests: [], skew: 0 }; save(); testKey = ''; },
    state: () => JSON.parse(JSON.stringify(st)),
  };

  return { now, list, get, crew, join, report, kill, leave, on, test };
})();
