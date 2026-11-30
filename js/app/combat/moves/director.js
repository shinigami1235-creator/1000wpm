// Combat.MovesDirector: picks and chains Combat.Moves from what the typing does (API in js/app/combat/moves.js).
// Gid: "It doesn't even have to coincide completely with the typing. Like 3 correct words is a 3 hit combo."
//   clean words in a row     a string: each word is the next hit (slash, backslash, then a finisher), N words = N hits
//   a long word, a crit, a set   a heavy move: hammer overhead, spear thrust, a tackle or a spin
//   a typo or a wrong word   the typer stumbles, and the other side's next word within 1.6 s punishes it with a tackle
//   both strike at once      a clash: the blades meet in the middle and both are thrown back (both hits still count)
//   a word finished while the other side's strike is coming   the answer: a guard, a parry or a dodge (the hit still
//                            lands, so the dodge is clipped), then this word's own strike as the counter
//   the word that ends a round  a heavy finisher at full power (w.finisher)
//   a spell                  the summon gesture, then the spell's own effect (fire), timed so its hits land on time
//   a rules block            a parry: the blow is thrown off, no reaction
//   between strings          the pair circles, backs off, and now and then crosses to the other end of the arena
// Fairness: moves never change a number or a time; a reaction never cancels the fighter's own strike, and a heavy
// reaction (knockback, launch) plays at most once every 1.4 s per fighter, so a faster typist can't keep the slower
// one pinned in hit reactions. Every choice is a hash of (seed, side, that side's word count), so both screens of a
// network duel pick the same moves from the same event stream.
(function () {
  const C = (window.Combat = window.Combat || {});
  function hash(str) { let h = 2166136261 >>> 0; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995) >>> 0; h ^= h >>> 15; return (h >>> 0) / 4294967296; }

  const STRINGS = [
    ['slash', 'backslash', 'uppercut'],
    ['slash', 'backslash', 'spin'],
    ['backslash', 'slash', 'thrust'],
    ['flurry', 'slash', 'spin'],
  ];
  const HEAVY = ['overhead', 'thrust', 'tackle', 'spin'];
  const FINISH = ['overhead', 'uppercut', 'spin', 'tackle'];
  const ANSWERS = ['guard', 'parry', 'hop', 'backstep', 'sidestep'];
  const SHAPE = tier => (tier >= 3 ? 'lance' : tier >= 2 ? 'disc' : 'bolt');

  function create(kit, o = {}) {
    const seed = String(o.seed || 'duel');
    const S = [0, 1].map(() => ({ n: 0, streak: 0, lastAt: -9, str: null, pos: 0, open: -9, heavyAt: -9, strikes: [], ranged: false, strings: 0 }));
    let clashAt = -9, crossAt = -9;
    const due = [];
    const now = () => kit.time();
    const later = (at, fn) => due.push({ at, fn });
    const R = (side, n, salt) => hash(`${seed}:${side}:${n}:${salt}`);

    // a strike on side `to` landing at `at` (kit time): remembered so the other side can answer it
    function remember(from, at, move) { const s = S[from]; s.strikes = s.strikes.filter(x => x.at > now() - 0.2); const x = { at, move, guarded: false, parried: false }; s.strikes.push(x); return x; }

    function word(side, w = {}) {
      const s = S[side], o2 = S[1 - side], t = now();
      const at = Math.max(0.08, w.at == null ? 0.38 : w.at), land = t + at;
      s.n++;
      const r = R(side, s.n, 'w');
      const gap = t - s.lastAt; s.lastAt = t;
      if (w.clean === false) s.streak = 0;
      s.streak = gap < 1.6 ? s.streak + 1 : 1;
      let name = null, power = Math.min(1, 0.35 + (w.tier || 0) * 0.15 + (w.crit ? 0.3 : 0));
      const mine = remember(side, land, '');
      // both striking at once: a clash (at most one every 4 s)
      const theirs = o2.strikes.find(x => Math.abs(x.at - land) < 0.14 && !x.clash);
      if (theirs && t - clashAt > 4 && !kit.fighters[1 - side].hurt) {
        clashAt = t; theirs.clash = mine.clash = true;
        kit.play(1 - side, 'clash', { at: theirs.at - t, power: 0.8, onContact: theirs.onContact });
        name = 'clash'; power = 0.8;
      }
      // their strike is coming and lands before ours: guard it, then counter
      const incoming = !name && o2.strikes.find(x => x.at > t + 0.06 && x.at < land - 0.05 && !x.guarded && !x.clash);
      if (incoming) {
        incoming.guarded = true;
        // a guard, a parry, or a dodge that is clipped anyway (in Clash every unblocked hit lands)
        const ans = ANSWERS[Math.floor(R(side, s.n, 'g') * ANSWERS.length)];
        incoming.dodged = ['hop', 'backstep', 'sidestep'].includes(ans);
        kit.play(side, ans, { at: Math.max(0.08, incoming.at - t - (incoming.dodged ? 0.1 : 0)) });
        // the counter leaves once the guard has taken the blow
        const counter = pickStrike(side, w, r);
        later(incoming.at + 0.02, () => kit.play(side, counter, { at: Math.max(0.1, land - now()), power, onContact: w.onContact }));
        mine.move = counter;
        s.str = null;
        return mine;
      }
      // the word that ends the round: a heavy finisher at full power
      if (!name && w.finisher) { name = FINISH[Math.floor(R(side, s.n, 'f') * FINISH.length)]; power = 1; s.str = null; s.pos = 0; }
      if (!name && t < s.open && t - (s.tackleAt || -9) > 3) { name = 'tackle'; s.open = -9; s.tackleAt = t; power = Math.max(power, 0.8); }
      if (!name) name = pickStrike(side, w, r);
      mine.move = name;
      mine.onContact = w.onContact;
      const isMelee = kit.MOVES[name].range > 0;
      kit.range(isMelee ? 0.15 : 0.7);
      kit.play(side, name, { at, power, onContact: w.onContact });
      // the stage between strings: circle away, back off, now and then cross over
      if (s.pos === 0 && s.str === null) betweenStrings(side, r);
      return mine;
    }

    function pickStrike(side, w, r) {
      const s = S[side], t = now();
      // a long word, a crit, a set, or every sixth clean word in a row: the summoned heavies get their turn
      const heavy = (w.long || w.crit || w.set || (w.letters || 0) >= 8 || (s.streak > 0 && s.streak % 6 === 0)) && t - s.heavyAt > 1.6;
      if (heavy) { s.heavyAt = t; s.str = null; s.pos = 0; return HEAVY[Math.floor(R(side, s.n, 'h') * HEAVY.length)]; }
      // very fast words: a shot keeps up where a dash-in can't (a melee move needs about 0.3 s)
      const fast = t - (s.prevAt || -9) < 0.28; s.prevAt = t;
      if (!s.str || s.streak === 1 || s.pos >= s.str.length) {
        s.strings++;
        s.ranged = R(side, s.strings, 'r') < 0.28;
        s.str = s.ranged ? null : STRINGS[Math.floor(R(side, s.strings, 's') * STRINGS.length)];
        s.pos = 0;
      }
      if (s.ranged || fast) { const k = SHAPE(w.tier || 0); return fast && (w.tier || 0) < 2 ? (R(side, s.n, 'v') < 0.5 ? 'volley' : 'bolt') : k; }
      const m = s.str[s.pos++];
      if (s.pos >= s.str.length) { s.str = null; s.pos = 0; later(now() + 0.75, () => betweenStrings(side, r)); }
      return m;
    }

    function betweenStrings(side, r) {
      const t = now();
      kit.orbit((r < 0.5 ? -1 : 1) * (0.45 + r * 0.35));
      kit.range(0.35 + r * 0.5);
      // wander the pair's middle somewhere new on the floor
      const a = R(side, S[side].n, 'm') * Math.PI * 2, d = R(side, S[side].n, 'd') * 4.5;
      kit.wander(Math.cos(a) * d, Math.sin(a) * d);
      if (r > 0.72 && t - crossAt > 6) { crossAt = t; kit.cross(1.0); }
    }

    // a slip: a stumble (at most one a second), and every other one leaves an opening the other side punishes
    function typo(side, wrong) {
      const s = S[side], t = now(); s.streak = 0; s.str = null; s.pos = 0; s.slips = (s.slips || 0) + 1;
      if (!kit.busy(side) && t - (s.stumbleAt || -9) > 1) { s.stumbleAt = t; kit.play(side, 'stumble', {}); }
      if (wrong || s.slips % 2 === 0) S[1 - side].open = t + 1.6;
    }
    function miss(side) { typo(side, true); }

    // a spell: the gesture, then fire() so the effect leaves as the gesture pushes out; at: s to its first hit
    function cast(side, c = {}) {
      const at = c.at == null ? 0.8 : c.at;
      const g = Math.max(0.12, Math.min(0.5, at - 0.25));
      S[side].str = null;
      kit.play(side, 'gesture', { at: g, power: 1, onContact: () => { if (c.fire) c.fire(); } });
    }
    // the rules blocked a hit on side: parry it at the moment it lands
    function block(side, b = {}) {
      const x = S[1 - side].strikes.filter(y => y.at > now() - 0.05).sort((p, q) => p.at - q.at)[0];
      if (x) x.parried = true;
      kit.play(side, 'parry', { at: Math.max(0.08, b.at == null ? (x ? x.at - now() : 0.15) : b.at) });
    }
    // an unanswered hit landed on side: power 0..1; how: the move that hit (picks the reaction)
    function hurt(side, h = {}) {
      const s = S[side], t = now(), p = h.power == null ? 0.5 : h.power;
      const x = S[1 - side].strikes.find(y => Math.abs(y.at - t) < 0.2);
      if (x && x.parried) return;
      if (x && x.dodged) { kit.hurt(side, 'flinch', { power: 0.5 }); return; }
      if (x && x.guarded) { kit.hurt(side, 'guardhit', { power: 0.6 + p * 0.4 }); return; }
      const mv = h.move || (x && x.move) || '';
      const big = t - s.heavyHitAt > 1.4 || s.heavyHitAt == null;
      if (big && (mv === 'uppercut' || (mv === 'overhead' && p > 0.8))) { s.heavyHitAt = t; kit.hurt(side, 'launch', { power: 0.8 + p * 0.3 }); }
      else if (big && (mv === 'tackle' || mv === 'overhead' || mv === 'spin' || p > 0.85)) { s.heavyHitAt = t; kit.hurt(side, 'knockback', { power: 0.6 + p * 0.5 }); }
      else if (p > 0.45 || mv === 'thrust' || mv === 'lance') kit.hurt(side, 'stagger', { power: 0.5 + p * 0.5 });
      else kit.hurt(side, 'flinch', { power: 0.6 + p * 0.6 });
    }
    function ko() { S.forEach(s => { s.str = null; s.pos = 0; s.streak = 0; }); }
    function reset() { S.forEach(s => Object.assign(s, { slips: 0, tackleAt: -9, stumbleAt: -9, streak: 0, lastAt: -9, str: null, pos: 0, open: -9, heavyAt: -9, strikes: [], heavyHitAt: undefined })); due.length = 0; }
    function update() { const t = now(); for (let k = 0; k < due.length; k++) if (due[k].at <= t) { const d = due.splice(k--, 1)[0]; try { d.fn(); } catch (e) { console.error('moves director', e); } } }
    return { word, typo, miss, cast, block, hurt, ko, reset, update, state: () => S };
  }
  C.MovesDirector = { create, STRINGS, HEAVY };
})();
