// One fighter's combat state: combo, accuracy, spell offers, statuses and damage.
// A mode makes one per player and feeds it what the player typed. It never sends
// damage itself; it returns numbers and emits events, and the mode decides where
// the damage goes (a boss, another player, a raid target).
//
//   const me = Combat.create({ rng, offerMs, offerAt, offerSize, spells });
//   me.key(ok)                          every key press, for accuracy
//   me.word({ letters, clean, ms, useCrit })  a typed word that hit -> { amount, mult, tier, combo, pierce, crit }
//                                       letters 0 counts a word toward the combo without damage (a block word)
//   me.miss(reason)                     a wrong word or a typo -> one combo floor down (quantum split can save it)
//   me.hurt(kind)                       an attack reached the player -> { blocked } (safe mode blocks it), then
//                                       { kept: true } with hitBreak off (the mode deals Combat.HIT_KEPT_DMG times the damage)
//                                       or two floors down; { blocked, reorient } in the lead-in to the selector
//   hitBreak: false                     a hit leaves the combo alone (World Boss, Boss Rush, Superboss pass Combat.myHitBreak())
//   me.cast(text, { clean, shield })    typed a spell word -> null if no such offer, { fizzled } on a typo, or a cast
//   me.matchOffer(prefix)               the offered spell whose word starts with prefix
//   me.tick(now)                        ends statuses and offers on time
//   earn: true (World Boss, Gid 27 Nov 2026): a combo milestone earns one spell instead of opening an
//   offer. It's picked at random, leaning toward the stronger ones the more accurate you've been
//   (spellEarned { spell, combo }); the page puts its words into your line and it waits there until you
//   type it: clean casts it, a typo fizzles it. me.earned() lists the spells waiting.
//   select: true (World Boss, Superboss, Boss Rush; Gid 30 Nov 2026): reaching combo 10, 25, 50, 75 or 100
//   opens a choice of that tier's specials instead (Combat.Specials, specials.js). The mode pauses and
//   shows them (selector.js); me.pick(word) casts one (no fizzle: a typo there just needs retyping),
//   me.skip(reason) closes it and keeps the combo. Casting a 100 special puts the combo back to 0.
//   Events: select { combo, tier, name, color, spells, cards }, selectEnd { reason, spell }.
//   The lead-in (Art via Gid, 3 Dec 2026): a combo point first gives SELECT_LEAD ms to finish the word and look up
//   (selectSoon { combo, ms }). The fight runs on, but nothing can hurt the player: me.hurt() comes back
//   { blocked, reorient } and me.reorienting() is true for the mode's own timers. Then the cards open.
//   opts.holdSelect() true (a boss's big attack winding up or landing) keeps a point waiting; it opens
//   through the lead-in the moment the hold ends (me.tick()), or with me.releaseSelect().
//   rule: 'forgiving' | 'strict' | 'perfect' (Combat.RULES, combo.js), strict if left out. Forgiving
//   counts every word that hit as clean; perfect breaks the combo to 0 on the first wrong key of a word.
//   me.status(name), me.consume(name), me.statuses(), me.state(), me.reset(), me.debug
//   me.on(event, fn)                    events: hit combo tierUp tierDown spellOffer offerEnd spellCast fizzle miss ward guard status perk
//
// CTRL perks (js/app/combat/perks.js, CTRL.md) come in through opts, and only boss modes pass them:
//   perks: { division, rank }   the player's division and its rank (1 to 3)
//   targetHp: () => 0..1        the target's health left, for the Hunter
//   teamMult: () => n           a party's Architect bonus for everyone in it
window.Combat = window.Combat || {};
Combat.create = function create(opts = {}) {
  const bus = opts.bus || Combat.Bus();
  const P = Combat.Perks;
  const perks = P && opts.perks && P.byId(opts.perks.division) ? opts.perks : null;
  const combo = Combat.Combo({ tiers: perks ? P.tiers(opts.tiers || Combat.TIERS, perks) : opts.tiers, floors: opts.floors });
  const guardMs = perks ? P.guardMs(perks) : 0;
  const teamMult = () => (opts.teamMult ? opts.teamMult() : 1);
  let guardAt = -Infinity, hunting = false;
  const D = Combat.Damage;
  const now = opts.now || (() => performance.now());
  const rng = opts.rng || Math.random;
  const OFFER_MS = opts.offerMs || 15000;
  // combo points that open an offer: 10, 25, 50, then every 25
  const offerAt = opts.offerAt || (n => n === 10 || n === 25 || n === 50 || (n > 50 && n % 25 === 0));
  const offerSize = opts.offerSize || (n => (n < 25 ? 2 : 3));
  const allowed = opts.spells ? new Set(opts.spells) : null;
  const KEYS = 60, RECENT = 8;
  // the combo rule (Combat.RULES in combo.js): opts.rule, strict if none. Pages pass Combat.myRule()
  // for the player's own fighter; duels and bots leave it out.
  const rule = Combat.ruleOf(opts.rule);
  const hitBreak = opts.hitBreak !== false;
  // soft: how much of the combo tier's multiplier over x1 counts (Combat.ruleSoft, 1 = all of it)
  const soft = opts.soft > 0 ? opts.soft : 1;

  let keys = [], recent = [], statuses = {}, offer = null, lastWordAt = 0, earned = [], broke = false;
  const SEL = opts.select && Combat.Specials ? Combat.Specials : null;
  let pending = null;
  // heldSel: the highest combo point a hold kept back. lead: the lead-in running { n, until }
  let heldSel = 0, lead = null;
  const SELECT_LEAD = opts.selectLead != null ? opts.selectLead : 1200;
  const held = () => !!(opts.holdSelect && opts.holdSelect());

  function acc() { return keys.length ? keys.reduce((a, b) => a + b, 0) / keys.length : 1; }
  function key(ok) {
    keys.push(ok ? 1 : 0); if (keys.length > KEYS) keys.shift();
    // perfect: the first wrong key in a word breaks the combo there and then; the word itself costs nothing more
    if (!ok && rule === 'perfect' && !broke) { slip('typo'); broke = true; }
  }

  // ---------- statuses ----------
  function status(name) {
    const s = statuses[name];
    if (!s) return null;
    if (s.until && now() >= s.until) { end(name); return null; }
    return s;
  }
  function start(name, o) {
    statuses[name] = { name, at: now(), until: o.ms ? now() + o.ms : 0, charges: o.charges || 0, mult: o.mult || 1, pierce: !!o.pierce, ms: o.ms || 0 };
    bus.emit('status', { name, on: true, ...statuses[name] });
  }
  function end(name) {
    if (!statuses[name]) return;
    delete statuses[name];
    bus.emit('status', { name, on: false });
  }
  function consume(name) {
    const s = status(name);
    if (!s) return false;
    if (s.charges) { s.charges--; if (s.charges <= 0) end(name); else bus.emit('status', { name, on: true, ...s }); }
    return true;
  }
  function statusMult() {
    let m = 1;
    for (const k in statuses) { const s = status(k); if (s && s.mult > 1) m *= s.mult; }
    return m;
  }
  const pierce = () => Object.keys(statuses).some(k => { const s = status(k); return s && s.pierce; });

  // ---------- offers ----------
  function pool(maxRarity) {
    return Combat.SPELLS().filter(s => s.rarity <= maxRarity && !s.selectOnly && (!allowed || allowed.has(s.id))
      && !(s.effect.status && status(s.effect.status)));
  }
  function makeOffer(n) {
    const maxR = n >= 100 && n % 100 === 0 ? 4 : n >= 50 ? 3 : n >= 25 ? 2 : 1;
    const size = offerSize(n);
    const all = pool(maxR).filter(s => s.rarity < 4 || maxR === 4);
    const out = [], letters = new Set();
    const take = s => { out.push(s); letters.add(s.word[0]); };
    const top = all.filter(s => s.rarity === maxR);
    if (top.length) take(top[Math.floor(rng() * top.length)]);
    // the rest lean toward the highest rarities on offer
    for (let tries = 0; out.length < size && tries < 60; tries++) {
      const s = all[Math.floor(rng() * all.length)];
      if (!s || out.includes(s) || letters.has(s.word[0]) || s.rarity === 4) continue;
      if (rng() > 0.35 + 0.65 * (s.rarity / maxR)) continue;
      take(s);
    }
    if (!out.length) return null;
    offer = { combo: n, at: now(), until: now() + OFFER_MS, spells: out.map(s => s.id) };
    bus.emit('spellOffer', { ...offer, spells: out });
    return offer;
  }
  // one spell for reaching combo n: the higher your accuracy, the more the draw leans to the rare ones
  function earnSpell(n) {
    const maxR = n >= 100 && n % 100 === 0 ? 4 : n >= 50 ? 3 : n >= 25 ? 2 : 1;
    const all = pool(maxR).filter(s => s.rarity < 4 || maxR === 4);
    if (!all.length) return null;
    const k = Math.max(0, (acc() - 0.8) * 15);   // 80% accuracy: every spell equal; 100%: weight rarity cubed
    const w = all.map(s => Math.pow(s.rarity, k)), tot = w.reduce((a, b) => a + b, 0);
    let r = rng() * tot, s = all[all.length - 1];
    for (let i = 0; i < all.length; i++) { r -= w[i]; if (r <= 0) { s = all[i]; break; } }
    earned.push(s.id); if (earned.length > 3) earned.shift();
    bus.emit('spellEarned', { spell: s, combo: n });
    return s;
  }
  function closeOffer(reason) {
    if (!offer) return;
    const o = offer; offer = null;
    bus.emit('offerEnd', { ...o, reason });
  }
  function matchOffer(prefix) {
    if (!offer || !prefix) return null;
    for (const id of offer.spells) { const s = Combat.spell(id); if (s.word.startsWith(prefix)) return s; }
    return null;
  }

  // ---------- combo ----------
  function after(r, reason) {
    const st = combo.state();
    bus.emit('combo', { ...st, from: r.from, reason });
    if (r.up) bus.emit('tierUp', { tier: r.tier, name: st.name, combo: r.combo });
    if (r.down) bus.emit('tierDown', { tier: r.tier, name: st.name, combo: r.combo, from: r.from, reason });
    // a frenzy's double step can pass a point, so every point crossed counts (a debug jump opens none)
    if (SEL) { if (r.combo > r.from && reason !== 'debug') for (let n = r.from + 1; n <= r.combo; n++) if (SEL.isPoint(n)) { openSelect(n); break; } }
    else if (r.combo > r.from && offerAt(r.combo)) { if (opts.earn) earnSpell(r.combo); else makeOffer(r.combo); }
    return st;
  }

  // ---------- the specials selector ----------
  function openSelect(n, force, leadDone) {
    if (pending) return null;
    if (!force && held()) { heldSel = Math.max(heldSel, n); lead = null; return null; }
    // the lead-in first; a later point reached inside it joins it
    if (!force && !leadDone && SELECT_LEAD > 0) {
      if (lead) { lead.n = Math.max(lead.n, n); return null; }
      if (!SEL.tierFor(n)) return null;
      lead = { n, until: now() + SELECT_LEAD };
      bus.emit('selectSoon', { combo: n, ms: SELECT_LEAD });
      return null;
    }
    lead = null;
    const tier = SEL.tierFor(n);
    if (!tier) return null;
    // a buff that's already running isn't offered again
    const list = force ? force.map(id => Combat.spell(id)).filter(Boolean) : SEL.choices(tier, { allowed, rng, skip: s => !!(s.effect.status && !s.hits.length && status(s.effect.status)) });
    if (!list.length) return null;
    pending = { combo: n, tier: tier.at, spells: list.map(s => s.id), at: now() };
    bus.emit('select', { combo: n, tier: tier.at, index: SEL.tierIndex(tier), name: tier.name, color: tier.color, cine: !!tier.cine,
      spells: list, cards: list.map(SEL.card) });
    return pending;
  }
  function pick(text, { shield = false } = {}) {
    const s = Combat.spellByWord(text);
    if (!pending || !s || !pending.spells.includes(s.id)) return null;
    const p = pending; pending = null;
    const out = fire(s, shield, true);
    out.combo = combo.state().combo; out.tier = p.tier;
    if (s.sel && 'cast' in s.sel) out.sound = s.sel.cast;
    if (s.sel && 'strike' in s.sel) out.strike = s.sel.strike;
    out.effect = Object.assign({}, out.effect, { tier: p.tier });   // the effects dress a cast up by its tier
    bus.emit('selectEnd', { reason: 'pick', spell: s, tier: p.tier });
    bus.emit('spellCast', out);
    // a 100 special spends the whole combo (Gid, 30 Nov 2026)
    if (p.tier >= SEL.TOP.at) { after(combo.break(), 'spent'); out.combo = 0; }
    return out;
  }
  function skip(reason = 'skip') {
    if (!pending) return;
    const p = pending; pending = null;
    bus.emit('selectEnd', { reason, tier: p.tier });
  }
  function slip(reason) {
    // perfect: the wrong key already broke the combo for this word
    if (rule === 'perfect' && broke) { broke = false; return combo.state(); }
    // Frenzy (Gid, 28 Nov 2026): one miss ends it
    if (status('frenzy')) end('frenzy');
    // Combo shield: until its timer runs out a typo or a wrong word keeps the combo, it just adds nothing
    if (status('cshield') && reason !== 'hurt') { bus.emit('guard', { reason, left: 0, shield: true }); return combo.state(); }
    if (consume('split')) { bus.emit('guard', { reason, left: status('split') ? status('split').charges : 0 }); return combo.state(); }
    // Sentinel: one slip every so often keeps the combo
    if (guardMs && reason !== 'hurt' && combo.state().combo > 0 && now() - guardAt >= guardMs) {
      guardAt = now();
      bus.emit('perk', { id: 'sentinel', name: 'Unbreakable' });
      return combo.state();
    }
    const r = rule === 'perfect' ? combo.break() : combo.drop();
    const st = after(r, reason);
    bus.emit('miss', { reason, combo: r.combo, from: r.from, tier: r.tier });
    return st;
  }

  // a word that hit. clean: no wrong key was pressed while typing it
  function word({ letters = 0, clean = true, ms = 0, useCrit = true } = {}) {
    let st;
    // forgiving: a word that hit was sent right, so any wrong key in it was fixed
    if (rule === 'forgiving') clean = true;
    if (clean) {
      let r = combo.add();
      // in a frenzy each clean word counts twice for the combo
      if (status('frenzy')) { const r2 = combo.add(); r = { ...r2, from: r.from, up: r.up || r2.up }; }
      st = after(r, 'word');
    }
    else st = slip('typo');
    broke = false;
    const wpm = ms > 0 && letters ? (letters + 1) / 5 / (ms / 60000) : 0;
    const hp = opts.targetHp ? opts.targetHp() : null;
    const perkMult = (perks ? P.word(perks, { wpm, clean, acc: acc(), targetHp: hp }) : 1) * teamMult();
    if (perks && perks.division === 'hunter' && letters) {
      const on = hp != null && hp < 0.3;
      if (on && !hunting) bus.emit('perk', { id: 'hunter', name: 'Execution' });
      hunting = on;
    }
    const d = D.word({ letters, tierMult: 1 + (st.mult - 1) * soft, acc: acc(), wpm, statusMult: statusMult(), perkMult });
    if (letters) {
      recent.push(d.amount); if (recent.length > RECENT) recent.shift();
      bus.emit('hit', { kind: 'word', letters, amount: d.amount, mult: d.mult, tier: st.tier, combo: st.combo });
    }
    lastWordAt = now();
    let crit = false;
    const cs = status('crits');
    if (cs && letters && useCrit) { crit = true; consume('crits'); }
    return { amount: d.amount, mult: d.mult, parts: d.parts, tier: st.tier, combo: st.combo, pierce: pierce(), crit };
  }
  function miss(reason = 'miss') { const st = slip(reason); broke = false; return st; }
  function hurt(kind = 'hit') {
    if (lead) { bus.emit('reorient', { kind }); return { blocked: true, reorient: true }; }
    if (consume('ward')) { bus.emit('ward', { kind }); return { blocked: true }; }
    if (status('stunned-target')) return { blocked: true };
    if (!hitBreak) return { blocked: false, kept: true };
    // an unblocked hit drops the combo two floors (99 -> 50), not to 0 (Gid, 28 Nov 2026)
    const r = combo.hit();
    after(r, 'hurt');
    if (r.from > 0) bus.emit('miss', { reason: 'hurt', combo: r.combo, from: r.from, tier: r.tier });
    return { blocked: false };
  }

  // ---------- casting ----------
  function cast(text, { clean = true, shield = false } = {}) {
    const s = Combat.spellByWord(text);
    const fromEarned = !!s && earned.includes(s.id);
    if (!fromEarned && (!offer || !s || !offer.spells.includes(s.id))) return null;
    if (fromEarned) earned.splice(earned.indexOf(s.id), 1);
    if (!clean) {
      bus.emit('fizzle', { spell: s });
      slip('fizzle'); broke = false;
      return { fizzled: true, spell: s };
    }
    broke = false;
    if (!fromEarned) closeOffer('cast');
    const out = fire(s, shield);
    const st = after(combo.add(), 'cast');
    out.combo = st.combo;
    bus.emit('spellCast', out);
    return out;
  }
  // a spell goes off: its statuses start and its hits are worked out
  function fire(s, shield, sel = false) {
    const e = s.effect;
    if (e.status) start(e.status, e);
    if (e.crits) start('crits', { charges: e.crits, ms: 20000 });
    if (e.debuff === 'stun') start('stunned-target', { ms: e.ms });
    if (e.debuff === 'freeze') start('frozen-target', { ms: e.ms });
    if (e.cleanse) bus.emit('status', { name: 'cleanse', on: true });
    const sm = statusMult() * (perks ? P.spell(perks) : 1) * teamMult();
    const hits = Combat.hitsFor(s, { recent }, sel).map(h => {
      const d = D.spell(h.power, { acc: acc(), statusMult: sm, vsShield: e.vsShield || 1, shield });
      return { at: h.at, power: h.power, amount: d.amount, mult: d.mult };
    });
    const total = hits.reduce((a, h) => a + h.amount, 0);
    return { spell: s, hits, total, effect: e, pierce: !!e.pierce || pierce(), combo: 0, sound: s.id, strike: s.strike };
  }

  function tick() {
    for (const k in statuses) status(k);
    if (offer && now() >= offer.until) closeOffer('time');
    if (SEL && !pending) {
      if (lead && held()) { heldSel = Math.max(heldSel, lead.n); lead = null; }
      if (lead && now() >= lead.until) openSelect(lead.n, false, true);
      else if (heldSel && !lead && !held()) releaseSelect();
    }
  }
  // opens the combo point a hold kept back, through the lead-in
  function releaseSelect() {
    const n = heldSel; heldSel = 0;
    return n && !pending && !lead && SEL ? openSelect(n) : null;
  }
  function reset() {
    combo.reset(); keys = []; recent = []; offer = null; earned = []; broke = false; pending = null; lead = null; heldSel = 0;
    for (const k in statuses) end(k);
    statuses = {};
  }
  function state() {
    const c = combo.state();
    const list = Object.keys(statuses).map(status).filter(Boolean);
    return { ...c, acc: acc(), offer: offer && { ...offer, left: Math.max(0, offer.until - now()) }, statuses: list, mult: statusMult(), select: pending && { ...pending } };
  }

  return {
    bus, on: bus.on, off: bus.off,
    key, word, miss, hurt, cast, matchOffer, tick, reset, state, pick, skip,
    selection: () => pending && { ...pending },
    releaseSelect,
    reorienting: () => !!lead,
    hitBreak,
    status, consume, statuses: () => Object.keys(statuses).map(status).filter(Boolean), start, end,
    // a paused fight moves its timed statuses and the open spell offer on, so a pause doesn't eat them
    shift(ms) { for (const k in statuses) if (statuses[k].until) statuses[k].until += ms; if (offer) offer.until += ms; if (lead) lead.until += ms; },
    offer: () => offer && { ...offer, left: Math.max(0, offer.until - now()) },
    earned: () => earned.slice(),
    closeOffer,
    acc,
    rule,
    tiers: combo.tiers,
    debug: {
      setCombo: n => after(combo.set(n), 'debug'),
      // opens the selector for combo n as if it had just been reached
      select: (n, ids) => { combo.set(n); pending = null; lead = null; return openSelect(n, ids, true); },
      // the same through the lead-in, as a real combo point
      soon: (n, ms) => { combo.set(n); pending = null; lead = null; openSelect(n); if (lead && ms) lead.until = now() + ms; return !!lead; },
      // casts a special as if it had just been picked from its tier's cards, with no pause
      special: id => { const s = Combat.spell(id); if (!s || !SEL) return null; pending = { combo: combo.state().combo, tier: SEL.tierOf(id) || 10, spells: [id], at: now() }; return pick(s.word); },
      offer: ids => { offer = { combo: combo.state().combo, at: now(), until: now() + OFFER_MS, spells: ids }; bus.emit('spellOffer', { ...offer, spells: ids.map(Combat.spell) }); },
    },
  };
};
