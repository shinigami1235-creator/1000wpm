// TeamUp (Gid, 4 Dec 2026): a combo attack with one helper. "There would be a notification to type a special word and
// if the helper also types it, they perform a cutscene for just the 2 of them on the boss. Generic ones applied to all
// the bosses, but also a few specific ones with boss feedback."
//
// How it plays: now and then a helper calls a team-up. A card names the helper and the move, and two words in your
// line light up in the team-up colour (the same as every special: nothing is added to the line, words already in it
// light up). The helper types its side at its own speed and the card shows how far it got. When both of you have
// typed it, the fight holds and the cutscene plays: your bot, that helper and the boss, nobody else. Then the fight
// carries on where it stopped and the boss takes the hit. A helper can fumble it; then nothing happens and the card
// says so.
//
//   TeamUp.register(id, def)    a team-up's cutscene: def as for Cine.register plus { boss: null | ['hydra', ...] }
//                               (null: any boss). Registered with Cine as 'team:<id>'
//   TeamUp.list(boss)           the ones that can play on this boss, its own first
//   TeamUp.create(o)            the caller for one fight:
//     o.boss                    the boss id (hydra, compiler, leviathan, sovereign, syntax-wb, or a Boss Rush titan id)
//     o.now()                   ms, the fight's own clock (held while the fight is paused)
//     o.helpers()               [{ name, wpm, color }] the helpers in the fight now
//     o.free()                  true when a call may start: the fight is on, nothing is coming at you in the next few
//                               seconds, no special picker is open and no cutscene is playing
//     o.light(call)             light the call's words in your line; returns an id, or null if there's no room
//     o.dark(id)                put them out (the call ended)
//     o.play(call)              both typed it: hold the fight, play the cutscene; returns a Promise
//     o.host()                  the element the card goes in (the arena)
//     o.sfx(name)               optional
//   T.update()                  each frame
//   T.typed(id)                 your side is done (the page calls this when the lit words were typed right)
//   T.missed(id)                you typed it wrong or it went past
//   T.state()  T.force(id, helperName)  T.dispose()
window.TeamUp = (() => {
  const defs = new Map();
  const RULES = {
    firstAt: 35000,          // the first call, ms into the fight
    gap: [55000, 85000],     // between calls
    window: 11000,           // how long a call stays up
    fumble: 0.12,            // the share of calls a helper fumbles
    react: [500, 1500],      // before the helper starts typing
    own: 2 / 3,              // on a boss with team-ups of its own, the share of calls that are its own
    color: '#ff8a3d',
  };
  function register(id, def) {
    defs.set(id, { boss: null, ...def, id });
    if (window.Cine) Cine.register('team:' + id, { score: 'team:' + id, world: 1, ...def, tier: 'team', ready: true });   // world 1: the boss keeps moving and reacting
  }
  const list = boss => [...defs.values()].filter(d => !d.boss || d.boss.includes(boss)).sort((a, b) => (b.boss ? 1 : 0) - (a.boss ? 1 : 0));
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // a helper's typing speed when the fight doesn't say: steady per name, 70 to 115 wpm
  const wpmOf = name => { let h = 7; for (const ch of String(name)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return 70 + (h % 46); };

  function create(o) {
    const rnd = (a, b) => a + Math.random() * (b - a);
    const now = () => o.now();
    let nextAt = null, call = null, card = null, done = 0;
    const used = new Set();
    if (window.TeamCutin) TeamCutin.prep();   // your face for the cut-in (cine/team/cutin.js), rendered before the fight
    // the helpers' faces too, one at a time in a quiet moment, so a call never renders one mid-fight
    // (Gid, 4 Dec 2026: it rendered when the helper called the move, about 11 s before the cut-in needed it)
    const faced = new Set();
    let faceAt = 0;
    function faceNext(t, quiet) {
      if (!window.TeamCutin || t < faceAt || faced.size >= 12) return;
      const h = ((o.helpers && o.helpers()) || []).find(x => x && x.name && !faced.has(x.name));
      if (!h) { faceAt = t + 2000; return; }
      if (!quiet) return;
      faced.add(h.name); faceAt = t + 1500;
      TeamCutin.prep(h.name);
    }
    try { ((o.helpers && o.helpers()) || []).forEach(h => { if (h && h.name && window.TeamCutin) { faced.add(h.name); TeamCutin.prep(h.name); } }); } catch (e) {}
    // the next move: a boss's own most of the time, none twice until all have played
    function pick() {
      const all = list(o.boss), own = all.filter(d => d.boss), gen = all.filter(d => !d.boss);
      const fresh = L => { const f = L.filter(d => !used.has(d.id)); if (!f.length) L.forEach(d => used.delete(d.id)); return f.length ? f : L; };
      const pool = own.length && (Math.random() < RULES.own || !gen.length) ? fresh(own) : fresh(gen.length ? gen : own);
      if (!pool.length) return null;
      const d = pool[Math.floor(Math.random() * pool.length)];
      used.add(d.id);
      return d;
    }
    function start(def, who) {
      const t = now();
      const helper = { name: who.name, color: who.color || '#7fd8ff', wpm: who.wpm || wpmOf(who.name) };
      // the helper's side: it reacts, then types the move's word at its speed; now and then it fumbles part way
      const letters = def.word.length, cps = helper.wpm * 5 / 60 * rnd(0.85, 1.1);
      const startAt = t + rnd(...RULES.react), fumble = Math.random() < RULES.fumble ? rnd(0.35, 0.8) : 0;
      call = { def, helper, born: t, due: t + RULES.window, startAt, endAt: startAt + 1000 * letters / cps, fumble, you: false, mate: false, out: false, lit: null };
      call.lit = o.light ? o.light({ id: 'team:' + def.id, name: def.name, word: def.word, color: RULES.color, ms: RULES.window, helper: helper.name }) : null;
      if (o.light && call.lit == null) { call = null; return false; }
      paint(true);
      if (window.TeamCutin && !faced.has(helper.name)) { faced.add(helper.name); TeamCutin.prep(helper.name); }   // only if faceNext hadn't got to them
      sfx('teamCall');
      return true;
    }
    function sfx(n) { try { if (o.sfx) o.sfx(n); } catch (e) {} }
    function end(how) {
      if (!call) return;
      const c = call; call = null;
      if (o.dark && c.lit != null) o.dark(c.lit);
      nextAt = now() + rnd(...RULES.gap) * (how === 'played' ? 1 : 0.6);
      if (how !== 'played') { paintEnd(c, how); sfx('teamMiss'); }
      else hide();
    }
    // ---------- the card ----------
    function host() { try { return o.host && o.host(); } catch (e) { return null; } }
    function paint(fresh) {
      const h = host(); if (!h || !call) return;
      if (fresh || !card || !card.isConnected) {
        if (card) card.remove();
        card = document.createElement('div');
        card.className = 'tu-card';
        card.setAttribute('role', 'status');
        card.style.setProperty('--tc', RULES.color);
        card.style.setProperty('--hc', call.helper.color);
        card.innerHTML = `<p class="tu-top"><b class="tu-who">${esc(call.helper.name)}</b> wants to team up</p>
          <p class="tu-move">${esc(call.def.name)}</p>
          <p class="tu-how">Type the orange word</p>
          <div class="tu-bars"><span class="tu-bar you"><i></i><em>You</em></span><span class="tu-bar mate"><i></i><em>${esc(call.helper.name)}</em></span></div>
          <span class="tu-time"><i></i></span>`;
        h.append(card);
        requestAnimationFrame(() => card && card.classList.add('in'));
      }
      const t = now(), c = call;
      const mk = c.mate ? 1 : c.fumble && t >= c.startAt + c.fumble * (c.endAt - c.startAt) ? c.fumble : Math.max(0, Math.min(1, (t - c.startAt) / (c.endAt - c.startAt)));
      card.querySelector('.tu-bar.you i').style.transform = `scaleX(${c.you ? 1 : 0})`;
      card.querySelector('.tu-bar.mate i').style.transform = `scaleX(${mk})`;
      card.querySelector('.tu-bar.you').classList.toggle('ok', c.you);
      card.querySelector('.tu-bar.mate').classList.toggle('ok', c.mate);
      card.querySelector('.tu-time i').style.transform = `scaleX(${Math.max(0, (c.due - t) / RULES.window)})`;
    }
    function paintEnd(c, how) {
      if (!card) return;
      const p = card.querySelector('.tu-how');
      if (p) p.textContent = how === 'fumble' ? `${c.helper.name} missed it` : how === 'missed' ? 'Missed' : 'Out of time';
      card.classList.add('off');
      const el = card; card = null;
      setTimeout(() => el.remove(), 1400);
    }
    function hide() { if (!card) return; const el = card; card = null; el.classList.add('go'); setTimeout(() => el.remove(), 500); }

    function update() {
      const t = now();
      if (nextAt == null) nextAt = t + RULES.firstAt;
      if (!call) {
        faceNext(t, !(o.free) || o.free());
        if (t >= nextAt) {
          const hs = (o.helpers && o.helpers()) || [];
          if (!hs.length || !(o.free && o.free())) { nextAt = t + 2000; return; }
          const def = pick();
          if (!def || !start(def, hs[Math.floor(Math.random() * hs.length)])) nextAt = t + 3000;
        }
        return;
      }
      const c = call;
      if (!c.mate && !c.fumble && t >= c.endAt) { c.mate = true; sfx('teamMate'); }
      if (c.fumble && !c.out && t >= c.startAt + c.fumble * (c.endAt - c.startAt) + 900) { c.out = true; }
      if (c.you && c.mate) return go();
      // your side done and the helper fumbled: over. Out of time: over
      if (c.out && (c.you || t >= c.endAt)) return end('fumble');
      if (t >= c.due) return end(c.you ? 'fumble' : 'time');
      paint(false);
    }
    function go() {
      const c = call;
      paint(false);
      if (card) card.classList.add('both');
      sfx('teamGo');
      call = null;
      if (o.dark && c.lit != null) o.dark(c.lit);
      done++;
      setTimeout(() => {
        hide();
        Promise.resolve(o.play ? o.play({ id: c.def.id, cine: 'team:' + c.def.id, def: c.def, helper: c.helper }) : null).catch(() => null)
          .then(() => { nextAt = now() + rnd(...RULES.gap); });
      }, 450);
      nextAt = Infinity;
    }
    return {
      update,
      typed(id) { if (call && (id == null || id === call.lit || id === 'team:' + call.def.id)) { call.you = true; sfx('teamYou'); if (call.mate) go(); } },
      missed(id) { if (call && (id == null || id === call.lit || id === 'team:' + call.def.id)) end('missed'); },
      state: () => ({ next: nextAt == null ? null : Math.round(nextAt - now()), done, call: call ? { id: call.def.id, helper: call.helper.name, you: call.you, mate: call.mate, fumble: call.fumble, left: Math.round(call.due - now()) } : null }),
      // tests: a call now, with this team-up and helper (both optional)
      force(id, who) {
        if (call) end('time');
        const hs = (o.helpers && o.helpers()) || [];
        const h = (who && hs.find(x => x.name === who)) || hs[0] || { name: who || 'helper' };
        const def = (id && defs.get(id)) || pick();
        if (def) { const r = start(def, h); if (call) call.fumble = 0; return r; }
        return false;
      },
      // tests: the helper's side now
      mateNow() { if (call) { call.fumble = 0; call.mate = true; } },
      dispose() { if (call && o.dark && call.lit != null) o.dark(call.lit); call = null; if (card) card.remove(); card = null; },
    };
  }
  return { register, list, create, RULES, defs, wpmOf };
})();
