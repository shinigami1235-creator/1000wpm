// Specials: what a combo buys in the boss modes (Gid, 30 Nov 2026). Data and rules only, no DOM,
// so node tools and a server can load it. The selector UI is js/app/combat/selector.js.
//
// Reaching combo 10, 25, 50, 75 or 100 in the World Boss, the Superboss or Boss Rush pauses the
// typing safely and offers that tier's specials as cards. Type one name to cast it, then a 3-2-1
// countdown and the fight goes on. Every tier has its own set, and each looks and sounds bigger
// than the one below. Past 100, every 25 offers the 100 set again (you get there by skipping 100).
// Casting a 100 special plays its cutscene (js/app/combat/cine/) and puts the combo back to 0.
// Duels keep their inline offers and never use this.
//
//   Combat.Specials.TIERS             [{ at, key, name, color, ids, cine? }]
//   Combat.Specials.isPoint(n)        does reaching combo n open the selector
//   Combat.Specials.tierFor(n)        the tier a select point offers (125 -> the 100 tier)
//   Combat.Specials.choices(tier, { allowed, rng })   up to SHOW spells, in a stable order
//   Combat.Specials.card(spell)       { name, line, dmg } for its card
//   Combat.Specials.cine()            the cutscene runner: window.Cine once it has loaded, else a stub
//   Combat.Specials.RULES             the selector's timings (COMBAT.md, "Specials")
window.Combat = window.Combat || {};
(function () {
  const RULES = {
    pickMs: 10000,      // time to choose; it runs out as a skip and the combo stays
    countMs: 700,       // each of 3, 2, 1
    goMs: 350,          // GO, then the fight runs again
    show: 5,            // cards at most
  };
  // Art's level colours run through the tiers (COMBAT.md). 75 sits between Overdrive and Meltdown.
  const TIERS = [
    { at: 10, key: 'pulse', name: 'Pulse', color: '#2fe07a',
      ids: ['data-spike', 'safe-mode', 'binary-rain', 'echo-pulse', 'cryo-lock'] },
    { at: 25, key: 'surge', name: 'Surge', color: '#38b6ff',
      ids: ['electro-storm', 'glitch-blade', 'packet-storm', 'neon-nova', 'hyper-thread', 'system-purge'] },
    // 50 and 75 hold today's epic spells until their own sets are built
    { at: 50, key: 'overdrive', name: 'Overdrive', color: '#a35bff',
      ids: ['void-sphere', 'kernel-panic', 'root-access', 'quantum-split', 'combo-shield'] },
    { at: 75, key: 'critical', name: 'Critical', color: '#ff7a3d',
      ids: ['void-sphere', 'kernel-panic', 'root-access', 'quantum-split', 'frenzy'] },
    { at: 100, key: 'meltdown', name: 'Meltdown', color: '#ffb020', cine: true, ids: [] },
  ];
  const TOP = TIERS[TIERS.length - 1];
  const isPoint = n => TIERS.some(t => t.at === n) || (n > TOP.at && n % 25 === 0);
  const tierFor = n => { let t = null; for (const x of TIERS) if (n >= x.at) t = x; return n > TOP.at ? TOP : t; };
  const tierIndex = t => TIERS.indexOf(typeof t === 'number' ? tierFor(t) : t) + 1;   // 1 for 10 ... 5 for 100 (a tier or its combo)

  // ---------- the 100 tier: cutscenes ----------
  // js/app/combat/cine/ (another file set) gives window.Cine = { list(), play(id, ctx) }. Until it has
  // loaded, this stub stands in: one 100 special, Zero Day, played as its spell effect.
  const STUB = {
    stub: true,
    list: () => [{ id: 'zero-day', name: 'Zero Day', word: 'zero day', damage: 1500, line: 'The screen goes dark and a lance of code splits the target.' }],
    play: (id, ctx = {}) => new Promise(res => {
      try { if (ctx.fallback) ctx.fallback(id); } catch (e) {}
      setTimeout(() => res({ hits: null }), 2600);
    }),
  };
  const cine = () => (typeof window !== 'undefined' && window.Cine && window.Cine.play && window.Cine.list ? window.Cine : STUB);
  // each cutscene is a spell in the registry too, so the engine casts it like any other
  function syncCine() {
    if (!Combat.registerSpell) return [];
    const out = [];
    for (const c of cine().list() || []) {
      if (c.ready === false) continue;   // a cutscene Gid hasn't approved yet stays out of the game
      if (c.tier === 'team') continue;   // a team-up is called by a helper (js/app/combat/teamup.js), never picked at 100
      let s = Combat.spell(c.id);
      if (!s) {
        const hits = c.hits && c.hits.length ? c.hits.map(h => ({ at: h.at, power: h.power })) : [{ at: c.at || 2000, power: c.damage || 1500 }];
        s = Combat.registerSpell({ id: c.id, word: c.word, rarity: 4, label: 'Cutscene', color: c.color || '#ffb020', strike: 'ultimate',
          text: c.line || c.name, hits, effect: { pierce: true, break: true }, selectOnly: true, cine: true });
      }
      s.cine = true;
      out.push(s);
    }
    TOP.ids = out.map(s => s.id);
    return out;
  }

  // the cards to show: the whole set when it fits, else SHOW of them at random, kept in set order
  function choices(tier, o = {}) {
    if (tier === TOP || tier.cine) syncCine();
    const rng = o.rng || Math.random;
    let list = tier.ids.map(id => Combat.spell(id)).filter(s => s && (s.cine || !o.allowed || o.allowed.has(s.id)));   // a mode's spell list predates the cutscenes, which register on first use
    if (o.skip) list = list.filter(s => !o.skip(s));
    if (list.length > RULES.show) {
      const keep = new Set();
      const pool = list.slice();
      while (keep.size < RULES.show) keep.add(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
      list = list.filter(s => keep.has(s));
    }
    return list;
  }

  // what a card says: a short line in Gid's voice and the base damage (before your accuracy and buffs)
  const LINES = {
    'data-spike': 'Three crystal spikes burst up under it.',
    'safe-mode': 'A shield stops the next attack on you.',
    'binary-rain': 'Heals a fifth of your HP.',
    'echo-pulse': 'Your last 8 words hit again.',
    'cryo-lock': 'Freezes it. Its next attack waits 5 s more.',
    'electro-storm': 'A storm over it. Lightning strikes 7 times.',
    'glitch-blade': 'A blade cuts space open. The crack blows up.',
    'packet-storm': '16 packets dive in. Packets at you go back.',
    'neon-nova': 'A neon blast. Deletes every bug.',
    'hyper-thread': 'Your hits deal double for 8 s.',
    'system-purge': 'Clears your debuffs and keeps them off 6 s.',
    'void-sphere': 'A black hole pulls it in and collapses.',
    'kernel-panic': 'Stuns it 4 s. Your next 6 hits crit.',
    'root-access': 'x2 damage through shields for 6 s.',
    'quantum-split': 'Your next 2 typos keep the combo.',
    'combo-shield': 'Typos keep your combo for 10 s.',
    frenzy: 'x3 damage for 8 s. A miss ends it.',
    'zero-day': 'The screen goes dark. A lance splits it.',
  };
  function card(s) {
    const pow = ((s.sel && s.sel.hits) || s.hits || []).reduce((a, h) => a + h.power, 0);
    return { id: s.id, name: s.word, line: LINES[s.id] || s.text, dmg: s.plan ? 'x8 words' : pow ? String(pow) : '', color: s.color };
  }

  // the tier a special belongs to (its first set), 0 if none
  const tierOf = id => { const t = TIERS.find(x => x.ids.includes(id)); return t ? t.at : 0; };
  Combat.Specials = { RULES, TIERS, TOP, isPoint, tierFor, tierIndex, tierOf, choices, card, cine, syncCine, STUB };
})();
