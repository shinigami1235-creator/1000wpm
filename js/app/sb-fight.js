// The Superboss fight engine. It holds the rules and nothing else: no DOM, no three.js and
// no sound, and it reads time only from opts.now, so the same code runs on the streamer's page,
// in a node balance test and later on a server. SUPERBOSS.md describes the rules.
//
//   const f = SuperFight.create({ boss: 'hydra', dial: 'typemaster', now, rng });
//   f.start()                  a 3 second countdown, then the fight
//   f.char(ch), f.back(whole)  typing; space or Enter sends a word
//   f.tick()                   call 10 to 60 times a second
//   f.support(id, buyer)       a viewer's item -> { ok, reason }
//   f.state()                  a snapshot, the stream's fight.state message (SUPERBOSS.md)
//   f.result()                 the numbers for the results card
//   f.on(name, fn)             events, listed in SUPERBOSS.md
//   f.debug                    test hooks: phase(n), hp(frac), finish(ms), enrage(), artHp(n), combo(n), offer(ids), crowd()
//
// At 0 HP the boss staggers (Gid, 29 Nov 2026: "give a 1 to 2 second pause like 'It's weakened! Finish it Off!' where typing
// anything doesn't do anything"): status 'stagger' for STAGGER_MS, event stagger { ms }. Keys do nothing in it (no combo
// change, no damage, no error, no progress). Then status 'finish' and event finish { phrase, ms } as before.
//
// opts.inline = {} turns on the one line (Gid, 27 Nov 2026; js/app/combat/inline.js): Art types only
// his stack. Blocks, packets, weak points, bug fixes, the crowd spell and earned spells light up stack
// words two or more ahead, and typing a lit word right in time does the thing. The words never change.
// The Hydra keeps its stack on, and each stack word belongs to a head: typing it hits that head.
// state().line has the tags.
//
// Every typeable thing is a target: { id, kind, word, due }. Kinds, in the order a shared
// first letter is matched: finish, block, packet, decoy, weak, crowd, fix, spell, head, stack.
window.SuperFight = (() => {
  const PRIO = { finish: 0, block: 1, packet: 2, decoy: 3, weak: 3, crowd: 4, team: 4, fix: 5, spell: 6, head: 7, stack: 8 };
  const OK = /^[a-z]+$/;
  const BAD = new Set(['anal']);
  const STAGGER_MS = 1500;
  const FALLBACK = 'signal vector kernel packet socket buffer thread router switch matrix binary cipher module script daemon portal'.split(' ');

  function create(o = {}) {
    const S = window.SuperData;
    const now = o.now || (() => performance.now());
    const rng = o.rng || Math.random;
    const B = S.boss(o.boss);
    // o.tune: a tune object in place of a dial's (SuperData.tuneLive, an Outbreak's pace that moves with the player)
    const T = o.tune || S.tune(o.dial);
    const R = S.R();
    const bus = Combat.Bus();
    // bigUntil: a long wind-up (1.5 s or more) and the second after it lands hold the specials selector back
    let bigUntil = 0, selHold = null;
    const emit = (n, p = {}) => { if (n === 'windup' && p.ms >= 1500) bigUntil = Math.max(bigUntil, now() + p.ms + 1000); return bus.emit(n, p); };
    // the streamer has no HP to heal here, so Binary rain stays out of the offers
    const IL = o.inline && window.InlineLine ? InlineLine.create({ flow: o.inline.flow, cps: () => Math.max(T.wpm * 0.8, wpmNow()) * 5 / 60 }) : null;
    // o.rule: the streamer's combo rule from the typing options (Combat.RULES), strict if none
    const RULE = Combat.ruleOf ? Combat.ruleOf(o.rule) : 'strict';
    // opts.select: combo tiers open the specials selector (Gid, 30 Nov 2026; COMBAT.md "Specials"). The page
    // holds the fight's clock while Art chooses and hands the pick back with f.pickCast(result)
    // o.hitBreak: Hits drop your combo (typing options); the balance tools leave it out and keep the two-floor drop
    const me = Combat.create({ now, rng, rule: RULE, soft: Combat.ruleSoft ? Combat.ruleSoft('superboss', RULE) : 1, earn: !!IL && !o.select, select: !!o.select, spells: Combat.SPELLS().map(s => s.id).filter(id => id !== 'binary-rain'),
      hitBreak: o.hitBreak != null ? !!o.hitBreak : true,
      // a boss module can hold the specials selector back too (mod.holdSelect)
      // (a module's own hold replaces the wind-up rule: Sovereign Protocol's slashes run long but aren't his big moves)
      holdSelect: () => (selHold ? !!selHold() : now() < bigUntil) });
    // An Outbreak (OUTBREAKS.md) sets the HP (o.maxHp, o.startHp; it grows as operators join), the enrage time and o.ref,
    // the HP of a usual fight, which every share-of-HP number (a cut head, a counter, the finish heal) is a share of
    let maxHp = o.maxHp ? Math.round(o.maxHp) : Math.round(T.wpm * 26 * B.hpK * (typeof Combat !== 'undefined' && Combat.hpScale ? Combat.hpScale('superboss') : 1));   // Combat.HP_SCALE: Art's combo levels hit harder
    const ref = o.ref || maxHp, enrageS = o.enrageS || B.enrageS;
    const ART_MAX = 100;

    let hp = o.startHp ? Math.max(1, Math.min(maxHp, Math.round(o.startHp))) : maxHp, phase = 1, status = 'ready', t0 = 0, endAt = 0, enraged = false, lastTick = 0;
    const art = { hp: ART_MAX, max: ART_MAX };
    let targets = [], stack = [], stackOn = B.id !== 'hydra' || !!IL;
    let stackOwn = [], earned = [], modRef = null;   // the one line: which head owns each stack word (Hydra), spells earned into the line
    let typed = '', cur = null, clean = true, wordT0 = 0, idN = 0;
    let sched = [];
    const sup = { shield: 0, overUntil: 0, slowUntil: 0, healAt: -1e9 };
    let drops = [], dropN = 0;   // support items on the arena floor, waiting for Art's bot
    const chaos = { fogUntil: 0, speedUntil: 0, lastEnd: -1e9, perPhase: [0, 0, 0, 0], live: '' };
    const hypeGoal = R.hypeGoal || 300, hypeK = R.hypeItemK || 3;
    let hype = 0, finish = null, usedPhrases = [], stagger = null;
    const stats = { keys: 0, good: 0, letters: 0, words: 0, missed: 0, casts: 0, spells: [], blocks: 0, fails: 0, dodges: 0, dmg: 0, taken: 0, support: [], chaos: 0, hits: 0, crits: 0 };

    const t = () => now();
    const fightMs = () => Math.max(0, (endAt || t()) - t0);
    const slowK = () => (t() < sup.slowUntil ? 1.2 : 1) * (t() < chaos.speedUntil ? 0.85 : 1);
    const enrageK = () => (enraged ? 0.6 : 1);
    const win = (n, slack) => Math.round(T.ms(n, slack) * slowK());
    const gap = ms => T.gap(ms) * enrageK();
    const later = (ms, fn) => sched.push({ at: t() + ms, fn });

    // ---------- words ----------
    function first() {
      const s = new Set();
      for (const x of typeables()) if (x.word) s.add(x.word[0]);
      return s;
    }
    function pick(theme, len = [3, 9], avoid = first(), diff = T.diff) {
      if (window.WordBank) {
        for (let k = 0; k < 4; k++) {
          const w = WordBank.pick({ count: 6, theme, difficulty: diff, minLen: len[0], maxLen: len[1], avoidFirstLetters: k < 3 ? avoid : [], rng });
          const g = w.find(x => OK.test(x) && !BAD.has(x) && !avoid.has(x[0])) || (k === 3 && w.find(x => OK.test(x) && !BAD.has(x)));
          if (g) return g;
        }
      }
      const f = FALLBACK.filter(x => !avoid.has(x[0]));
      return (f.length ? f : FALLBACK)[Math.floor(rng() * (f.length || FALLBACK.length))];
    }
    function phrase(avoid = first()) {
      const a = pick(['common', 'cyber'], [3, 6], avoid);
      return a + ' ' + pick(['common', 'cyber'], [3, 6], new Set());
    }
    const STACK_THEME = B.id === 'compiler' ? ['cyber', 'common'] : B.id === 'hydra' ? ['cyber'] : B.id === 'sovereign' ? ['common', 'cyber'] : ['mix'];
    function refill() {
      while (stack.length < (IL ? 36 : 8)) {
        const avoid = stack.length && !IL ? new Set() : IL ? new Set() : first();
        const own = IL && modRef && modRef.owner ? modRef.owner() : null;
        const h = own && B.heads ? B.heads.find(x => x.id === own) : null;
        stack.push(h ? pick(h.theme, h.len, new Set()) : pick(STACK_THEME, [3, 9], avoid));
        stackOwn.push(own);
      }
    }
    // o.onShift(clean): the page's word effects move on with the line and return the bonus for the word sent
    function shiftStack(clean = false) { const fk = o.onShift ? o.onShift(clean) : 1; stack.shift(); stackOwn.shift(); if (IL) IL.shift(); refill(); fixStack(); return fk; }
    // a stack word may not share a first letter with a live target, so the first key picks one
    // (with the one line only the front word can be typed, so nothing to fix)
    function fixStack() {
      if (!stack.length || IL) return;
      const live = new Set(targets.map(x => x.word[0]).concat(spellTargets().map(x => x.word[0])));
      if (!live.has(stack[0][0])) return;
      const j = stack.findIndex((w, i) => i > 0 && !live.has(w[0]));
      if (j > 0) [stack[0], stack[j]] = [stack[j], stack[0]];
      else stack[0] = pick(STACK_THEME, [3, 9], live);
    }

    // ---------- targets ----------
    function addTarget(kind, word, ms, extra = {}) {
      const at = t();
      // an Outbreak's block words (o.blockExtra: more words with more operators, o.blockK: a tighter window alone)
      if (kind === 'block' && isFinite(ms)) {
        const n = o.blockExtra ? o.blockExtra() : 0;
        if (n > 0) {
          const more = [];
          for (let i = 0; i < n; i++) more.push(pick(['common', 'cyber'], [3, 6], new Set([word[0], ...more.map(x => x[0])])));
          word = word + ' ' + more.join(' ');
          ms += win(more.join(' ').length + 1, 1.5);
          // (3 Dec 2026) the line says why it's longer: the squad blocks this one together (raid-help.js lines the bots up)
          if (!extra.tag) extra = { ...extra, tag: 'SQUAD BLOCK' };
        }
        if (o.blockK) ms = Math.round(ms * o.blockK());
      }
      if (IL && isFinite(ms) && kind !== 'crowd' && kind !== 'head' && kind !== 'decoy' && kind !== 'fix') ms += IL.reach(stack);
      const tg = { id: kind[0] + (++idN), kind, word, born: at, due: ms === Infinity ? Infinity : at + ms, total: ms, ...extra };
      targets.push(tg);
      if (stackOn && cur !== 'stack') fixStack();
      emit('target', pub(tg));
      return tg;
    }
    function drop(id) { targets = targets.filter(x => x.id !== id); if (cur === id) { cur = null; } }
    const get = id => targets.find(x => x.id === id);
    function spellTargets() {
      const of = me.offer();
      if (!of || status !== 'fight') return [];
      return of.spells.map(id => { const sp = Combat.spell(id); return { id: 'spell:' + id, kind: 'spell', word: sp.word, spell: id, due: of.until, total: of.until - of.at, born: of.at }; });
    }
    // the one line: what goes in it, in order
    const LINE_KINDS = new Set(['block', 'packet', 'weak', 'fix', 'crowd', 'team']);
    const LABEL = { block: 'BLOCK', packet: 'SEND BACK', weak: 'WEAK POINT', fix: 'FIX', crowd: 'CROWD SPELL', team: 'TEAM UP' };
    const lineList = () => [...targets.filter(x => LINE_KINDS.has(x.kind)).map(x => ({ ...x, n: x.word.split(' ').length, label: LABEL[x.kind] })),
      ...earned.map(e => ({ ...e, n: e.word.split(' ').length, label: e.word.toUpperCase() }))].map(x => (x.tag ? { ...x, label: x.tag } : x));
    function typeables() {
      if (IL && status === 'fight') return stack.length ? [{ id: 'stack', kind: 'stack', word: stack[0], due: Infinity }] : [];
      const out = status === 'finish' && finish ? [{ id: 'finish', kind: 'finish', word: finish.phrase, due: finish.due }] : [...targets, ...spellTargets()];
      if (status === 'fight' && stackOn && stack.length) out.push({ id: 'stack', kind: 'stack', word: stack[0], due: Infinity });
      return out;
    }
    const wordOf = id => { const x = typeables().find(y => y.id === id); return x ? x.word : null; };
    function retarget() {
      const w = cur && wordOf(cur);
      if (w && w.startsWith(typed)) return;
      const m = typeables().filter(x => x.word.startsWith(typed)).sort((a, b) => PRIO[a.kind] - PRIO[b.kind] || a.due - b.due)[0];
      if (m) cur = m.id;
      else if (!w) cur = null;
    }
    const pub = x => ({ id: x.id, kind: x.kind, word: x.word, left: x.due === Infinity ? null : Math.max(0, Math.round(x.due - t())), total: x.total === Infinity ? null : x.total, owner: x.owner, attack: x.attack, slot: x.slot, spell: x.spell, line: x.line });

    // ---------- typing ----------
    function char(ch) {
      if (status !== 'fight' && status !== 'finish') return;
      if (me.selection()) return;
      const at = t();
      if (status === 'finish') {
        if (typed.length >= finish.phrase.length) return;
        if (!typed) wordT0 = at;
        typed += ch;
        stats.keys++;
        const good = finish.phrase[typed.length - 1] === ch;
        if (good) stats.good++; else clean = false;
        me.key(good);
        emit('key', { good, finish: true });
        if (typed === finish.phrase) winFight();
        return;
      }
      if (ch === ' ') {
        const w = cur && wordOf(cur);
        if (w && typed && w.startsWith(typed + ' ')) { typed += ' '; stats.keys++; stats.good++; return; }
        if (typed) submit();
        return;
      }
      stats.keys++;
      if (!typed) { wordT0 = at; clean = true; if (IL) IL.hold(); }
      typed += ch;
      retarget();
      const w = cur && wordOf(cur);
      const good = !!w && typed.length <= w.length && w[typed.length - 1] === ch;
      if (good) stats.good++; else clean = false;
      me.key(good);
      emit('key', { good });
      if (mod.key) mod.key(good, ch);
    }
    function back(whole) {
      if (!typed) return;
      typed = whole ? '' : typed.slice(0, -1);
      if (status === 'finish') return;
      if (IL && !typed) IL.release();
      if (!typed) cur = null; else retarget();
    }
    function submit() {
      if (!typed || status !== 'fight') return;
      const all = typeables();
      const exact = all.filter(x => x.word === typed).sort((a, b) => PRIO[a.kind] - PRIO[b.kind] || a.due - b.due)[0];
      const tg = IL ? all[0] : exact || (cur && all.find(x => x.id === cur));
      const text = typed, wasClean = Combat.wordClean ? Combat.wordClean(RULE, clean, !!tg && tg.word === text) : clean;
      stats.keys++;
      typed = ''; cur = null; clean = true;
      // a lit stack word: every word of the run typed right, and the last one fires its special
      if (IL && tg && tg.kind === 'stack') {
        const h = IL.view(stack).head;
        if (h) {
          const it = h.item;
          it.ok = it.ok && tg.word === text && (it.kind !== 'spell' || wasClean);
          if (h.last) {
            IL.done(it.id);
            if (it.ok) { stats.good++; return fireLit(it, text, wasClean); }
            if (it.kind === 'spell') earned = earned.filter(e => e.id !== it.id);
            if (it.kind === 'team') { drop(it.id); emit('teamMiss', { id: it.id }); }
          }
        }
      }
      if (!tg || tg.word !== text) {
        if (tg && tg.kind === 'spell' && tg.word.length === text.length) return castSpell(tg, false);
        stats.missed++;
        me.miss('wrong');
        emit('miss', { typed: text, word: tg ? tg.word : null });
        if (tg && tg.kind === 'stack') shiftStack();
        return;
      }
      stats.good++;
      switch (tg.kind) {
        case 'spell': return castSpell(tg, wasClean);
        case 'crowd': return castCrowd(tg);
        case 'stack': return hitStack(text, wasClean);
        case 'block': {
          me.word({ letters: 0, clean: wasClean });
          drop(tg.id);
          stats.blocks++;
          emit('block', { id: tg.id, attack: tg.attack, owner: tg.owner });
          if (mod.blocked) mod.blocked(tg);
          return;
        }
        case 'team': { drop(tg.id); emit('teamTyped', { id: tg.id }); return; }
        case 'decoy': {
          drop(tg.id); if (tg.pair) drop(tg.pair);
          me.miss('decoy');
          hurtArt(8, 'decoy');
          emit('decoy', { id: tg.id });
          return;
        }
        default: return mod.typed && mod.typed(tg, text, wasClean);
      }
    }
    function fireLit(it, text, wasClean) {
      if (it.kind === 'spell') {
        const sp = earned.find(e => e.id === it.id);
        earned = earned.filter(e => e.id !== it.id);
        hitStack(text, wasClean);
        if (sp) castSpell(sp, true);
        return;
      }
      const x = get(it.id);
      if (!x) return hitStack(text, wasClean);   // its moment passed: a plain word
      shiftStack();
      if (x.kind === 'block') { me.word({ letters: 0, clean: wasClean }); drop(x.id); stats.blocks++; emit('block', { id: x.id, attack: x.attack, owner: x.owner }); if (mod.blocked) mod.blocked(x); return; }
      if (x.kind === 'crowd') return castCrowd(x);
      if (x.kind === 'team') { drop(x.id); emit('teamTyped', { id: x.id }); return; }
      return mod.typed && mod.typed(x, text, wasClean);
    }
    // damage for a typed word from the combat layer: tier, accuracy, speed and spell buffs
    function wordHit(letters, wasClean) {
      const w = me.word({ letters, clean: wasClean, ms: t() - wordT0 });
      stats.words++; stats.letters += letters;
      return { amount: w.amount * (t() < sup.overUntil ? 1.5 : 1), tier: w.tier, crit: w.crit, mult: w.mult, combo: w.combo };
    }
    function hitStack(text, wasClean) {
      const own = stackOwn[0];
      const fk = shiftStack(wasClean);
      // the Hydra's line: a word that belongs to a head hits that head
      if (own && mod.typed) { const h = targets.find(x => x.kind === 'head' && x.owner === own); if (h) return mod.typed(h, text, wasClean); }
      const x = wordHit(text.length, wasClean);
      const k = mod.stackK ? mod.stackK() : 1;
      deal(x.amount * k * fk * (x.crit ? 2 : 1), { src: 'word', word: text, tier: x.tier, crit: x.crit || k > 1, at: mod.stackAt ? mod.stackAt() : 'body' });
    }

    // ---------- damage ----------
    function deal(amount, info = {}) {
      if (status !== 'fight' || amount <= 0) return 0;
      amount = Math.max(1, Math.round(amount));
      hp = Math.max(0, hp - amount);
      stats.dmg += amount; stats.hits++;
      if (info.src === 'dodge') stats.dodges++;   // a DODGE word typed (the recap)
      if (info.crit) stats.crits++;
      emit('hit', { amount, ...info, hp, frac: hp / maxHp });
      checkPhase();
      if (hp <= 0) startStagger();
      return amount;
    }
    function heal(amount) { hp = Math.min(maxHp, hp + Math.round(amount)); }
    // an attack that reached Art: support shield, then safe mode, then the hit, which breaks the combo
    function hurtArt(amount, src) {
      if (status !== 'fight') return false;
      if (sup.shield > 0) { sup.shield--; emit('shielded', { src }); return false; }
      const r = me.hurt(src);
      if (r.blocked) { emit('warded', { src, reorient: !!r.reorient }); return false; }
      // the combo stayed (Hits drop your combo off), so the hit lands harder
      return chip(r.kept && Combat.HIT_KEPT_DMG ? amount * Combat.HIT_KEPT_DMG : amount, src);
    }
    // damage that skips the shields and keeps the combo (packets, fixing out of order)
    function chip(amount, src) {
      if (status !== 'fight') return false;
      // the lead-in to the specials selector: a boss's timer that runs out does nothing (fixing out of order is Art's own)
      if (src !== 'order' && me.reorienting && me.reorienting()) { emit('warded', { src, reorient: true }); return false; }
      amount = Math.round(amount * (enraged ? 1.5 : 1));
      art.hp = Math.max(0, art.hp - amount);
      stats.taken += amount;
      emit('hurt', { amount, src, hp: art.hp });
      if (src !== 'packet' && src !== 'order' && src !== 'bite') stats.fails++;
      if (art.hp <= 0) loseFight();
      return true;
    }

    // ---------- phases, enrage, finish ----------
    function checkPhase() {
      const f = hp / maxHp;
      if (phase === 1 && f <= 2 / 3) setPhase(2);
      if (phase === 2 && f <= 1 / 3) setPhase(3);
    }
    function setPhase(n) {
      phase = n;
      // attacks winding up when the phase breaks are called off; the banner gets 2.5 seconds
      for (const x of targets.filter(x => ['block', 'packet', 'weak', 'decoy'].includes(x.kind))) drop(x.id);
      if (mod.phase) mod.phase(n);
      emit('phase', { n, line: B.phases[n - 1] });
    }
    // the boss is down: a pause to reorient, then the finish phrase (finishMs: a test's own window for it)
    function startStagger(finishMs) {
      status = 'stagger'; phase = 3; hp = 0;
      targets = []; cur = null; typed = ''; clean = true;
      if (IL) IL.release();
      me.closeOffer('finish');
      stagger = { due: t() + STAGGER_MS, total: STAGGER_MS, finishMs };
      emit('stagger', { ms: STAGGER_MS });
    }
    function startFinish(msOver) {
      status = 'finish'; phase = 3; stagger = null;
      targets = []; cur = 'finish'; typed = ''; clean = true;
      const left = B.finish.filter(p => !usedPhrases.includes(p));
      const p = (left.length ? left : B.finish)[Math.floor(rng() * (left.length || B.finish.length))];
      usedPhrases.push(p);
      const ms = msOver || T.ms(p.length, 1.7) + 1500;
      finish = { phrase: p, due: t() + ms, total: ms };
      emit('finish', { phrase: p, ms });
    }
    function finishFail() {
      status = 'fight';
      hp = Math.round(Math.min(maxHp, ref) * 0.12);
      finish = null; typed = ''; cur = null; clean = true;
      if (mod.resume) mod.resume();
      emit('finishFail', { hp });
      chip(10, 'finish');
    }
    function winFight() {
      flushDrops();
      status = 'won'; endAt = t(); hp = 0;
      finish = null; stagger = null; typed = ''; targets = [];
      emit('win', result());
    }
    function loseFight() {
      flushDrops();
      status = 'lost'; endAt = t();
      finish = null; stagger = null; typed = ''; targets = [];
      me.closeOffer('lost');
      emit('lose', result());
    }

    // ---------- spells ----------
    function castSpell(tg, ok) {
      const r = me.cast(tg.word, { clean: ok });
      if (!r) return;
      if (r.fizzled) { stats.missed++; emit('fizzle', { spell: tg.spell }); return; }
      runCast(r.spell, r.hits, r.effect, false);
    }
    function runCast(sp, hits, e, crowd, x = null) {
      stats.casts++; stats.spells.push(sp.id);
      emit('cast', { spell: sp.id, word: sp.word, rarity: sp.rarity, hits: hits.map(h => ({ at: h.at, amount: h.amount, power: h.power })), effect: e, crowd, ...(x ? { sound: x.sound, strike: x.strike, tier: x.tier, cine: !!x.cineDone } : {}) });
      const over = t() < sup.overUntil ? 1.5 : 1;
      hits.forEach((h, i) => later(h.at, () => deal(h.amount * over, { src: 'spell', spell: sp.id, i, last: i === hits.length - 1, at: mod.spellAt ? mod.spellAt() : 'body', crit: sp.rarity >= 3 && i === hits.length - 1, ...(x ? { strike: x.strike } : {}) })));
      if (e.debuff === 'freeze') for (const x of targets) if (x.kind === 'block' || x.kind === 'packet') { x.due += e.ms; x.total += e.ms; }
      if (e.cleanse) { chaos.fogUntil = 0; chaos.speedUntil = 0; emit('cleanse', {}); }
      if (e.clearAdds && mod.clearAdds) mod.clearAdds();
      if (e.returnShots && mod.returnShots) mod.returnShots();
    }
    function castCrowd(tg) {
      drop(tg.id);
      const sp = Combat.spell(tg.spell);
      const acc = me.acc();
      const hits = Combat.hitsFor(sp, { recent: [] }).map(h => ({ at: h.at, power: h.power, amount: Combat.Damage.spell(h.power, { acc }).amount }));
      const e = sp.effect || {};
      if (e.status) me.start(e.status, e);
      runCast(sp, hits, e, true);
    }
    me.on('tierUp', e => emit('tier', { up: true, ...e }));
    me.on('miss', e => emit('comboDrop', e));
    me.on('spellEarned', e => { if (IL) earned.push({ id: 'spell:' + e.spell.id + ':' + (++idN), kind: 'spell', word: e.spell.word, spell: e.spell.id, due: Infinity, total: null }); });
    me.on('spellOffer', o2 => { if (stackOn) fixStack(); emit('offer', { spells: o2.spells.map(s => s.id), until: o2.until }); });
    me.on('offerEnd', e => emit('offerEnd', { reason: e.reason }));
    me.on('select', e => emit('select', { combo: e.combo, tier: e.tier, spells: e.spells.map(s => s.id) }));
    let lastSel = null;   // the last pick, for the viewers' cards (state().art.picked)
    me.on('selectEnd', e => { lastSel = { reason: e.reason, spell: e.spell ? e.spell.id : null, at: t() }; emit('selectEnd', { reason: e.reason, tier: e.tier, spell: lastSel.spell }); });
    me.on('ward', () => emit('ward', {}));
    me.on('guard', () => emit('guard', {}));
    me.on('status', e => emit('status', { name: e.name, on: e.on }));

    // ---------- support and chaos ----------
    function chaosBlock() {
      const at = t();
      if (status === 'finish' || status === 'stagger') return 'Chaos is off during the finish.';
      if (status !== 'fight') return 'The fight is not running.';
      if (at - t0 < S.CHAOS.quietStartMs) return 'Chaos opens 8 seconds into the fight.';
      if (art.hp / art.max < S.CHAOS.minArtHp) return 'Art is under 30% HP.';
      if (at < chaos.fogUntil || at < chaos.speedUntil) return 'Another chaos item is running.';
      if (at - chaos.lastEnd < S.CHAOS.gapMs) return 'Chaos is cooling down.';
      if (chaos.perPhase[phase] >= S.CHAOS.perPhase) return 'Two chaos items already hit this phase.';
      return null;
    }
    function support(id, buyer = 'viewer', opts = {}) {
      const it = S.item(id);
      if (!it) return { ok: false, reason: 'No such item.' };
      if (status !== 'fight' && status !== 'finish' && status !== 'stagger' && status !== 'countdown') return { ok: false, reason: 'The fight is over.' };
      const at = t(), price = S.price(id);
      if (it.kind === 'chaos') {
        const why = chaosBlock();
        if (why) return { ok: false, reason: why };
        chaos.perPhase[phase]++; stats.chaos++;
        if (id === 'fog') { chaos.fogUntil = at + 5000; chaos.lastEnd = at + 5000; chaos.live = 'fog'; }
        if (id === 'speed') { chaos.speedUntil = at + 8000; chaos.lastEnd = at + 8000; chaos.live = 'speed'; }
        if (id === 'shuffle') { chaos.lastEnd = at; shuffle(); }
        const rec = { id, kind: it.kind, buyer, price, at: fightMs(), you: !!opts.you };
        stats.support.push(rec);
        emit('support', rec);
        return { ok: true };
      }
      // a support item drops into the arena and Art's bot flies to it; it works when the bot picks it up
      // (Gid, 28 Nov 2026: "they drop in the actual arena and Art's bot makes its way to it ... only then does it
      // activate"). The trip takes 1 to 4 s, shorter the faster and cleaner Art is typing. The checks run now, so
      // the coins are spent on an item that always lands; a fight that ends first applies it at once.
      if (id === 'shield' && sup.shield + drops.filter(x => x.id === 'shield').length >= 2) return { ok: false, reason: 'Art already has 2 shields.' };
      if (id === 'heal') {
        if (at - sup.healAt < 8000) return { ok: false, reason: 'A heal landed in the last 8 seconds.' };
        if (art.hp >= art.max) return { ok: false, reason: 'Art is at full HP.' };
        sup.healAt = at;
      }
      const q = Math.min(1, wpmNow() / 160) * Math.pow(stats.keys ? stats.good / stats.keys : 1, 3);
      const ms = status === 'fight' || status === 'finish' || status === 'stagger' ? Math.round(4000 - 3000 * q) : 0;
      const d = { n: ++dropN, id, kind: it.kind, buyer, price, you: !!opts.you, due: at + ms };
      drops.push(d);
      emit('drop', { drop: d.n, id, kind: it.kind, buyer, price, you: d.you, ms, spot: d.n % 6 });
      if (!ms) pickup(d);
      return { ok: true };
    }
    function pickup(d, end) {
      drops = drops.filter(x => x !== d);
      const at = t(), id = d.id;
      if (end) { const rec = { id, kind: d.kind, buyer: d.buyer, price: d.price, at: fightMs(), you: d.you, drop: d.n, late: true }; stats.support.push(rec); emit('support', rec); return; }
      if (id === 'shield') sup.shield = Math.min(2, sup.shield + 1);
      if (id === 'overclock') sup.overUntil = at + 10000;
      if (id === 'heal') art.hp = Math.min(art.max, art.hp + art.max * 0.05);
      if (id === 'slowmo') {
        if (at >= sup.slowUntil) for (const x of targets) if (x.kind === 'block' || x.kind === 'packet') { const l = x.due - at; x.due += l * 0.2; x.total += l * 0.2; }
        sup.slowUntil = at + 10000;
      }
      const rec = { id, kind: d.kind, buyer: d.buyer, price: d.price, at: fightMs(), you: d.you, drop: d.n };
      stats.support.push(rec);
      emit('support', rec);
      hype += d.price * (id === 'hype' ? hypeK : 1);
      if (hype >= hypeGoal) { hype = 0; crowdSpell(); }
    }
    // items still on the floor when the fight ends count as sent (the result card and support_sent), with nothing left to help
    function flushDrops() { for (const d of drops.slice()) pickup(d, true); }
    function shuffle() {
      if (mod.shuffle && mod.shuffle()) { emit('shuffle', {}); return; }
      if (!stack.length) return;
      const i = cur === 'stack' && typed ? 1 : 0;
      const avoid = i === 0 ? new Set(targets.map(x => x.word[0])) : new Set();
      stack[i] = pick(STACK_THEME, [5, 9], avoid, [T.diff[0] + 1, T.diff[1] + 2]);
      emit('shuffle', {});
    }
    function crowdSpell() {
      const pool = Combat.SPELLS().filter(s => s.rarity >= 2 && s.rarity <= 3 && s.hits.length);
      const live = first();
      const ok = pool.filter(s => !live.has(s.word[0]));
      const sp = (ok.length ? ok : pool)[Math.floor(rng() * (ok.length || pool.length))];
      if (status === 'fight') addTarget('crowd', sp.word, 15000, { spell: sp.id });
      emit('hype', { full: true, spell: sp.id });
    }

    // ---------- boss mechanics ----------
    const F = { T, B, me, rng, now: t, emit, addTarget, drop, get, deal, heal, hurtArt, chip, wordHit, pick, phrase, win, gap, later, first,
      get phase() { return phase; }, get hp() { return hp; }, get maxHp() { return ref; }, get targets() { return targets; }, get typed() { return typed; }, get cur() { return cur; },
      setStack(on) { if (IL) on = true; stackOn = on; if (on) { refill(); fixStack(); } else if (cur === 'stack') { cur = null; typed = ''; } },
      lead: () => (IL ? IL.reach(stack) : 0), inline: !!IL,
      lit: id => (IL ? IL.has(id) : true),   // the one line: is this target's word still lit (false once it was typed wrong)
      stunned: () => !!me.status('stunned-target'),
    };
    const mod = (MODS[B.id] || MODS.hydra)(F);
    if (mod.holdSelect) selHold = mod.holdSelect;
    modRef = mod;

    // ---------- clock ----------
    function start() {
      if (status !== 'ready') return;
      status = 'countdown'; t0 = t() + 3000;
      if (stackOn) refill();
      emit('countdown', { ms: 3000 });
    }
    function tick() {
      const at = t();
      const dt = lastTick ? Math.min(0.25, (at - lastTick) / 1000) : 0;
      lastTick = at;
      me.tick();
      if (status === 'countdown' && at >= t0) { status = 'fight'; if (mod.init) mod.init(); if (stackOn) { refill(); fixStack(); } emit('go', {}); if (hp < maxHp) checkPhase(); }
      if (status === 'stagger' && at >= stagger.due) startFinish(stagger.finishMs);
      if (status === 'finish' && finish && at >= finish.due) finishFail();
      if (status === 'fight' || status === 'finish' || status === 'stagger') for (const d of drops.filter(x => x.due <= at)) pickup(d);
      if (status !== 'fight') return;
      if (!enraged && at - t0 >= enrageS * 1000) { enraged = true; emit('enrage', {}); }
      if (chaos.live === 'fog' && at >= chaos.fogUntil) { chaos.live = ''; emit('chaosEnd', { id: 'fog' }); }
      if (chaos.live === 'speed' && at >= chaos.speedUntil) { chaos.live = ''; emit('chaosEnd', { id: 'speed' }); }
      for (const x of targets.filter(x => x.due <= at)) {
        drop(x.id);
        if (x.kind === 'block') { emit('blockFail', { id: x.id, attack: x.attack, owner: x.owner }); hurtArt(x.dmg || 12, x.attack || 'attack'); }
        else if (x.kind === 'crowd') emit('crowdGone', {});
        else if (x.kind === 'team') emit('teamMiss', { id: x.id });
        else if (mod.expire) mod.expire(x);
        if (status !== 'fight') return;
      }
      if (cur && cur !== 'stack' && cur !== 'finish' && !wordOf(cur)) { cur = null; if (typed) retarget(); }
      const due = sched.filter(s => s.at <= at);
      if (due.length) { sched = sched.filter(s => s.at > at); due.forEach(s => s.fn()); }
      if (status === 'fight' && mod.tick) mod.tick(at, dt);
      if (IL && status === 'fight') IL.sync(lineList(), stack);
    }
    // the line for the page and the stream: the specials' tags, and each Hydra word's head
    function lineSnap() {
      if (!IL || status !== 'fight') return null;
      const v = IL.view(stack, t());
      const tags = v.tags.map((g, i) => { if (g) return g; const own = stackOwn[i]; return own ? { kind: 'head', own, first: true, last: true } : null; });
      return { cur: v.cur, next: v.next, tags, head: v.head ? { id: v.head.item.id, kind: v.head.item.kind } : null };
    }

    // ---------- reading ----------
    function state() {
      const at = t(), c = me.state();
      const tg = typeables().filter(x => x.kind !== 'stack' && x.kind !== 'finish').map(pub);
      return {
        v: 1, t: Math.round(fightMs()), status, boss: B.id, dial: T.id, dialName: T.name, dialWpm: T.wpm, phase, hp, maxHp,
        enrageIn: status === 'countdown' ? enrageS * 1000 : Math.round(enrageS * 1000 - fightMs()), enraged,
        countdown: status === 'countdown' ? Math.max(0, Math.round(t0 - at)) : 0,
        art: {
          hp: Math.round(art.hp), max: art.max, combo: c.combo, best: c.best, tier: c.tier, tierName: c.name, next: c.next, progress: +c.progress.toFixed(3),
          acc: +(stats.keys ? stats.good / stats.keys : 1).toFixed(3), wpm: wpmNow(),
          shield: sup.shield, over: Math.max(0, Math.round(sup.overUntil - at)), slow: Math.max(0, Math.round(sup.slowUntil - at)),
          buffs: c.statuses.map(s => ({ name: s.name, left: s.until ? Math.max(0, Math.round(s.until - at)) : null, charges: s.charges || 0 })),
          // the specials selector while Art chooses, and what he chose (viewers draw the cards read only)
          select: c.select ? { combo: c.select.combo, tier: c.select.tier, spells: c.select.spells.slice() } : null,
          picked: lastSel && at - lastSel.at < 4000 ? { spell: lastSel.spell, reason: lastSel.reason } : null,
        },
        typed, cur, stack: stackOn ? stack.slice(0, 6) : [], targets: tg, line: lineSnap(),
        finish: finish ? { phrase: finish.phrase, left: Math.max(0, Math.round(finish.due - at)), total: finish.total } : null,
        stagger: stagger ? { left: Math.max(0, Math.round(stagger.due - at)), total: stagger.total } : null,
        chaos: { fog: Math.max(0, Math.round(chaos.fogUntil - at)), speed: Math.max(0, Math.round(chaos.speedUntil - at)), block: chaosBlock() },
        hype: { n: Math.round(hype), goal: hypeGoal },
        b: mod.snap ? mod.snap(at) : null,
      };
    }
    function wpmNow() {
      const ms = fightMs();
      return ms > 2000 ? Math.round(stats.good / 5 / (ms / 60000)) : 0;
    }
    function result() {
      const by = {};
      for (const s of stats.support) { const b = (by[s.buyer] ||= { name: s.buyer, coins: 0, items: 0, you: false }); b.coins += s.price; b.items++; b.you ||= s.you; }
      const top = Object.values(by).sort((a, b) => b.coins - a.coins || b.items - a.items).slice(0, 3);
      const sup2 = stats.support.filter(s => s.kind === 'support');
      return {
        boss: B.id, bossName: B.name, dial: T.id, dialName: T.name, won: status === 'won', ms: Math.round(fightMs()), phase,
        wpm: wpmNow(), acc: stats.keys ? Math.round(1000 * stats.good / stats.keys) / 10 : 0, keys: stats.keys, correct: stats.good,
        bestCombo: me.state().best, words: stats.words, casts: stats.casts, spells: [...stats.spells], dmg: stats.dmg, taken: stats.taken, blocks: stats.blocks, fails: stats.fails, dodges: stats.dodges,
        support: sup2.length, supportCoins: sup2.reduce((a, s) => a + s.price, 0), chaos: stats.chaos, top, hpLeft: hp,
      };
    }

    // An Outbreak's other operators (OUTBREAKS.md): their damage lands on the same HP and never counts as yours (event
    // teamHit, not hit), and each one who joins grows the HP by add, raising what's left by the same share
    function team(amount, who = '') {
      if (status !== 'fight' || !(amount > 0)) return 0;
      amount = Math.min(hp, Math.max(1, Math.round(amount)));
      hp = Math.max(0, hp - amount);
      emit('teamHit', { amount, who, hp, frac: hp / maxHp });
      checkPhase();
      if (hp <= 0) startStagger();
      return amount;
    }
    function grow(add) {
      if (!(add > 0) || status === 'won' || status === 'lost') return;
      const k = hp / maxHp;
      maxHp = Math.round(maxHp + add); hp = Math.round(hp + add * k);
    }

    return {
      start, tick, char, back, support, state, result, on: bus.on, off: bus.off, team, grow,
      // a team-up (js/app/combat/teamup.js): its lit word, putting it out, and its hit once the cutscene has played
      teamCall: (word, ms, extra) => (status === 'fight' ? addTarget('team', word, ms, extra) : null),
      teamDrop: id => drop(id),
      teamHit: (amount, info) => deal(amount, { src: 'team', crit: true, ...info }),
      pickCast: r => { if (r && (status === 'fight' || status === 'finish')) runCast(r.spell, r.hits, r.effect, false, r); },
      get status() { return status; }, boss: B, tune: T, me,
      debug: {
        phase: n => { if (status !== 'fight') return; const f = n === 2 ? 0.66 : n === 3 ? 0.33 : 1; hp = Math.floor(maxHp * f) - 1; checkPhase(); },
        hp: f => { hp = Math.max(1, Math.round(maxHp * f)); checkPhase(); },
        // the boss to 0 HP: the stagger, then the finish phrase (ms: its window, for screenshots)
        finish: ms => { if (status === 'fight') { hp = 0; phase = 3; startStagger(ms); } },
        enrage: () => { t0 = t() - enrageS * 1000; },
        artHp: n => { art.hp = n; },
        combo: n => me.debug.setCombo(n),
        offer: ids => me.debug.offer(ids),
        crowd: () => crowdSpell(),
        sched: () => sched.length,
      },
    };
  }

  // ---------- the three bosses ----------
  const MODS = {
    // Kernel Hydra: three heads, each with its own word stream. Typing a head's word hits it and
    // the body. A head left alone for 2.5 s heals. A cut head grows back. All three down opens
    // the neck: core words for 5 s at triple damage.
    hydra(F) {
      const { T, B } = F;
      const AVG = { fork: 4, root: 7, patch: 6 }, WORDS = { fork: 5, root: 7, patch: 6 };
      const heads = B.heads.map((h, i) => ({ ...h, i, max: 1, hp: 1, up: true, downUntil: 0, lastHit: 0, tid: null, word: '' }));
      const REGROW = [0, 9000, 7500, 6000], REGEN = [0, 0.08, 0.1, 0.13];
      let neckUntil = 0, nextBite = 0, nextBig = 0, nextMend = 0, biteWarn = false, mendAt = 0;
      const head = id => heads.find(h => h.id === id);
      // (5 Dec 2026, Gid: "each one has a different element. fire electric water") Root breathes fire, Fork lightning and
      // Patch water. The big attacks come one at a time from a list per phase (window.__hydraAtk picks one, for clips):
      //   breath  one head's element at Art's bot, the heads taking turns. Block it
      //   combo   alternating bites, three to five, the bot dodging side to side. Block it and the bot counters the last head
      //   lunge   a head skims in low over the water. Block it and the bot hops over it and counters that head
      //   storm   (2 heads on) every head breathes its element one after another. Block it
      //   slam    (phase 2 on) the hull rises and drops a wave, or every head lunges
      //   clash   (phase 3, all three on) the heads charge together and breathe on one point while Art's bot fires back: a
      //           push like Sovereign Protocol's Clash, every right key pushing Art's side. Won, the beams blow back into
      //           the heads for a big hit; lost, a big hit on Art
      const ELEM = { root: 'fire', fork: 'shock', patch: 'water' };
      const soft = n => Math.round(n * (T.wpm < 100 ? 0.7 : 1));
      const DMG = { breath: [0, 14, 16, 18], storm: [0, 15, 17, 19], combo: [0, 10, 12, 13], lunge: [0, 11, 12, 13], slam: [0, 10, 10, 12] };
      const ORDER = [[], ['breath', 'combo', 'lunge', 'breath', 'combo'], ['breath', 'combo', 'slam', 'storm', 'lunge', 'combo'], ['storm', 'combo', 'breath', 'lunge', 'slam', 'combo', 'breath']];
      const CLASH_IN = 1800, CLASH_MS = 5500, CLASH_GAP = 32000;
      const letterRate = () => T.cps * ((typeof window !== 'undefined' && window.__clashK) || 0.7);
      let bigTurn = 0, breathTurn = 0, nextClash = Infinity, clash = null, biter = null, biteN = 0;
      const blockLive = () => F.targets.some(x => x.kind === 'block');
      const holdAll = until => { nextBig = Math.max(nextBig, until); nextBite = Math.max(nextBite, until); nextMend = Math.max(nextMend, until); biteWarn = false; };
      function bigAttack(at) {
        const up = ['root', 'fork', 'patch'].map(head).filter(h => h.up), p = F.phase;
        if (!up.length) { nextBig = at + 1500; return; }
        const L = ORDER[p];
        let kind = (typeof window !== 'undefined' && window.__hydraAtk) || L[bigTurn++ % L.length];
        if (kind === 'storm' && up.length < 2) kind = 'breath';
        if (kind === 'slam' && p < 2) kind = 'combo';
        if (kind === 'breath') {
          const h = up[breathTurn++ % up.length];
          const w = p >= 3 ? F.phrase() : F.pick(['cyber', 'common'], [4, 8]);
          const ms = F.win(w.length, 1.7) + 400;
          F.addTarget('block', w, ms, { owner: h.id, attack: 'breath', dmg: soft(DMG.breath[p]) });
          F.emit('windup', { kind: 'breath', owner: h.id, el: ELEM[h.id], ms });
          nextBig = at + ms + F.gap([0, 6000, 5300, 4600][p]);
        } else if (kind === 'storm') {
          const ids = up.map(h => h.id), w = F.phrase(), ms = F.win(w.length, 1.7) + 900;
          F.addTarget('block', w, ms, { owner: 'body', attack: 'storm', dmg: soft(DMG.storm[p]) });
          F.emit('windup', { kind: 'storm', heads: ids, els: ids.map(id => ELEM[id]), ms });
          nextBig = at + ms + F.gap([0, 6800, 6200, 5400][p]);
        } else if (kind === 'combo') {
          const n = [0, 3, 4, 5][p], seq = Array.from({ length: n }, (_, i) => up[i % up.length].id);
          const w = F.pick(['cyber', 'common'], [5, 9]), ms = F.win(w.length, 1.6) + 700;
          F.addTarget('block', w, ms, { owner: 'body', attack: 'combo', dmg: soft(DMG.combo[p]), seq });
          F.emit('windup', { kind: 'combo', seq, ms });
          nextBig = at + ms + 1400 + F.gap([0, 5600, 4900, 4200][p]);
        } else if (kind === 'lunge') {
          const h = up[Math.floor(F.rng() * up.length)];
          const w = F.pick(['cyber', 'common'], [4, 7]), ms = F.win(w.length, 1.6) + 600;
          F.addTarget('block', w, ms, { owner: h.id, attack: 'lunge', dmg: soft(DMG.lunge[p]) });
          F.emit('windup', { kind: 'lunge', owner: h.id, ms });
          nextBig = at + ms + F.gap([0, 5700, 5000, 4400][p]);
        } else {
          // the tidal slam: the hull rises and drops, and a wave rolls at Art, or every head lunges
          const w = F.pick(['cyber', 'common'], [5, 8]);
          const ms = F.win(w.length, 1.7) + 1100;
          F.addTarget('block', w, ms, { owner: 'body', attack: 'slam', dmg: soft(DMG.slam[p]) });
          F.emit('windup', { kind: 'slam', owner: 'body', ms });
          nextBig = at + ms + F.gap([0, 6400, 6400, 5600][p]) * (T.wpm < 100 ? 1.3 : 1);
        }
        nextBite = Math.max(nextBite, nextBig - F.gap(3500));
      }
      function startClash(at) {
        clash = { at, live: at + CLASH_IN, due: at + CLASH_IN + CLASH_MS, pos: 0, last: at + CLASH_IN, total: CLASH_MS, stage: 1 };
        F.emit('windup', { kind: 'clash', ms: CLASH_IN, len: CLASH_MS, heads: ['root', 'fork', 'patch'].filter(id => head(id).up) });
        holdAll(clash.due + 3000);
      }
      function clashTick(at) {
        const c = clash;
        if (at < c.live) return;
        const dt = Math.min(0.25, (at - c.last) / 1000); c.last = at;
        c.pos -= dt / 2;
        if (typeof window !== 'undefined' && window.__clashPush) c.pos += dt * window.__clashPush;
        if (c.pos <= -1 || c.pos >= 1 || at >= c.due) endClash(at, c.pos >= 0);
      }
      function endClash(at, won) {
        const c = clash; clash = null;
        if (won) F.deal(F.maxHp * 0.035, { src: 'clash', at: 'core', crit: true });
        else F.hurtArt(soft(18), 'clash');
        F.emit('attack', { kind: 'clash', won, pos: +c.pos.toFixed(3) });
        holdAll(at + (won ? 4200 : 2600));
        nextClash = at + F.gap(CLASH_GAP);
      }
      // (5 Dec 2026, Gid: "1 head phase 1, phase 2 another appears, and phase 3 is 3") Root fights alone in phase 1, Fork
      // grows out of its socket at phase 2 and Patch breaks out of the hull at phase 3. window.__hydraAllHeads keeps all three
      const ARRIVE = { root: 1, fork: 2, patch: 3 };
      const present = h => (typeof window !== 'undefined' && window.__hydraAllHeads) || F.phase >= ARRIVE[h.id];
      // in the one line a head can't be picked to focus on, so heads are a little smaller there
      const size = h => Math.round(WORDS[h.id] * AVG[h.id] * 1.6 * (1 + 0.15 * (F.phase - 1)) * (T.wpm / 150 * 0.5 + 0.5) * (F.inline ? 0.8 : 1));
      function newWord(h) {
        if (h.tid) F.drop(h.tid);
        h.word = F.pick(h.theme, h.len);
        h.tid = F.addTarget('head', h.word, Infinity, { owner: h.id }).id;
      }
      function sever(h) {
        h.up = false; h.hp = 0; h.downUntil = F.now() + F.gap(REGROW[F.phase]) / (F.phase > 1 ? 1 : 1);
        if (h.tid) { F.drop(h.tid); h.tid = null; }
        // cutting a head stops its attack
        for (const x of F.targets.filter(x => x.owner === h.id && x.kind === 'block')) { F.drop(x.id); F.emit('cancel', { id: x.id, attack: x.attack, owner: x.owner }); }
        F.emit('sever', { head: h.id });
        F.deal(F.maxHp * 0.015, { src: 'sever', at: 'head:' + h.id, crit: true });
        if (heads.every(x => !x.up) && !neckUntil) {
          neckUntil = F.now() + 5000;
          F.setStack(true);
          F.emit('neck', { on: true, ms: 5000 });
        }
      }
      function regrow(h, frac) {
        h.max = size(h); h.up = true; h.hp = Math.round(h.max * frac); h.lastHit = F.now();
        newWord(h);
        F.emit('regrow', { head: h.id, frac });
      }
      return {
        init() {
          const at = F.now();
          heads.forEach(h => { h.max = size(h); if (present(h)) { h.hp = h.max; h.lastHit = at; newWord(h); } else { h.up = false; h.hp = 0; h.absent = true; h.downUntil = Infinity; } });
          nextBite = at + F.gap(4500); nextBig = at + F.gap(6500); nextMend = at + F.gap(7000);
        },
        typed(tg, text, ok) {
          const h = head(tg.owner);
          if (!h || !h.up) return;
          const x = F.wordHit(text.length, ok);
          const amt = x.amount * (x.crit ? 2 : 1);
          h.hp -= amt; h.lastHit = F.now();
          F.deal(amt, { src: 'head', word: text, tier: x.tier, crit: x.crit, at: 'head:' + h.id, head: h.id });
          if (F.hp <= 0) return;
          if (h.hp <= 0) sever(h); else newWord(h);
        },
        tick(at, dt) {
          for (const h of heads) {
            if (!h.up && !h.absent && !neckUntil && at >= h.downUntil) regrow(h, 1);
            if (h.up && at - h.lastHit > 2500 && h.hp < h.max) h.hp = Math.min(h.max, h.hp + h.max * REGEN[F.phase] * dt);
          }
          if (neckUntil && at >= neckUntil) {
            neckUntil = 0; F.setStack(false);
            F.emit('neck', { on: false });
            heads.forEach(h => { if (!h.up && !h.absent) regrow(h, 1); });
          }
          if (clash) { clashTick(at); return; }
          if (neckUntil || F.stunned()) { nextBite = Math.max(nextBite, at + 900); nextBig = Math.max(nextBig, at + 900); return; }
          const patch = head('patch');
          // a bite on a timer from the heads in turn (Fork first when it's on); a 0.9 s warning gives time to finish cutting it
          if (!biteWarn && at >= nextBite - 900) {
            const up = ['fork', 'root', 'patch'].map(head).filter(h => h.up);
            if (up.length) { biter = up[biteN++ % up.length]; biteWarn = true; F.emit('windup', { kind: 'bite', owner: biter.id, ms: 900 }); }
          }
          if (at >= nextBite) {
            // a bite chips HP and keeps the combo; only cutting the head stops it
            if (biteWarn && biter && biter.up) { F.emit('attack', { kind: 'bite', owner: biter.id }); F.chip([0, 3, 4, 5][F.phase], 'bite'); }
            biteWarn = false; nextBite = at + F.gap([0, 6500, 5500, 4500][F.phase]);
          }
          // Patch mends the other heads, and from phase 2 puts cut heads back on
          if (!mendAt && at >= nextMend && patch.up) { mendAt = at + 1200; F.emit('windup', { kind: 'mend', owner: 'patch', ms: 1200 }); }
          if (mendAt && at >= mendAt) {
            mendAt = 0; nextMend = at + F.gap([0, 7500, 6500, 6000][F.phase]);
            if (patch.up) {
              heads.forEach(h => { if (h.up && h !== patch) h.hp = Math.min(h.max, h.hp + h.max * 0.25); });
              F.heal(F.maxHp * 0.006);
              if (F.phase >= 2) heads.forEach(h => { if (!h.up && !h.absent && !neckUntil) regrow(h, 0.5); });
              F.emit('attack', { kind: 'mend', owner: 'patch' });
            }
          } else if (!patch.up && at >= nextMend) nextMend = at + 1500;
          // the big attacks, one block at a time; the Clash when all three heads are on in phase 3
          if (F.phase >= 3 && at >= nextClash && !blockLive() && ['root', 'fork', 'patch'].every(id => head(id).up)) startClash(at);
          else if (at >= nextBig && !blockLive() && !mendAt) bigAttack(at);
        },
        phase(n) { const at = F.now();
          // the heads that come with this phase
          for (const h of heads) if (h.absent && present(h)) { h.absent = false; h.downUntil = 0; if (!neckUntil) regrow(h, 1); F.emit('emerge', { head: h.id }); } nextBig = Math.max(nextBig, at + 3500); nextBite = Math.max(nextBite, at + 3000); nextMend = Math.max(nextMend, at + 3000); biteWarn = false; mendAt = 0; bigTurn = 0; if (n >= 3) nextClash = at + F.gap(12000); heads.forEach(h => { const k = h.hp / h.max; h.max = size(h); h.hp = Math.round(h.max * k); }); },
        resume() { const at = F.now(); if (neckUntil) { neckUntil = 0; F.setStack(false); } heads.forEach(h => { if (!h.absent) regrow(h, 0.6); }); nextBig = at + 3000; nextBite = at + 2500; nextMend = at + 3000; if (clash) clash = null; if (F.phase >= 3) nextClash = at + F.gap(12000); },
        // a blocked wave crashes back into the hull: a counter hit, and Fork loses its next bite's timing
        blocked(x) {
          if (x.attack === 'slam') { F.deal(F.maxHp * 0.025, { src: 'counter', at: 'core', crit: true }); nextBite = Math.max(nextBite, F.now() + 2500); biteWarn = false; }
          // a dodged combo or lunge: the bot turns on the head that bit last
          if (x.attack === 'combo' || x.attack === 'lunge') {
            const id = x.attack === 'lunge' ? x.owner : x.seq && x.seq[x.seq.length - 1], h = id && head(id);
            if (h && h.up) { const amt = F.maxHp * 0.011; h.hp -= amt; F.deal(amt, { src: 'counter', at: 'head:' + h.id, crit: true, head: h.id }); if (h.hp <= 0 && F.hp > 0) sever(h); }
            nextBite = Math.max(nextBite, F.now() + 2000); biteWarn = false;
          }
        },
        key(good) {
          const c = clash;
          if (!c || F.now() < c.live) return;
          c.pos += good ? 1 / (letterRate() * 2) : -2 / (letterRate() * 2);
          if (c.pos >= 1) endClash(F.now(), true);
        },
        stackK: () => 3,
        stackAt: () => 'core',
        spellAt: () => 'core',
        clearAdds() { const h = heads.filter(x => x.up).sort((a, b) => a.hp - b.hp)[0]; if (h) sever(h); },
        shuffle() {
          const up = heads.filter(h => h.up && h.tid !== F.cur);
          if (!up.length) return false;
          const h = up[Math.floor(F.rng() * up.length)];
          if (h.tid) F.drop(h.tid);
          h.word = F.pick(h.theme, [h.len[0] + 1, h.len[1] + 2], F.first(), [T.diff[0] + 1, T.diff[1] + 2]);
          h.tid = F.addTarget('head', h.word, Infinity, { owner: h.id }).id;
          return true;
        },
        // the one line: who owns the next stack word. Heads that are up take turns, so each one keeps
        // taking hits; with every head down (the neck open) the words belong to no one and hit x3
        owner() {
          const up = heads.filter(h => h.up);
          if (!up.length) return null;
          // most words go to the head worth cutting first (Fork stops the bites; from phase 2 Patch,
          // since it reattaches heads), the rest to the others so they still take some hits
          const order = F.phase >= 2 ? ['patch', 'fork', 'root'] : ['fork', 'root', 'patch'];
          const first = order.map(head).find(h => h && h.up);
          if (first && F.rng() < 0.65) return first.id;
          return up[Math.floor(F.rng() * up.length)].id;
        },
        snap(at) {
          return {
            heads: heads.map(h => ({ id: h.id, name: h.name, role: h.role, hp: Math.max(0, Math.round(h.hp)), max: h.max, up: h.up, absent: !!h.absent, tid: h.tid, regrowIn: h.up ? 0 : Math.max(0, Math.round((neckUntil || h.downUntil) - at)) })),
            neck: neckUntil ? Math.max(0, Math.round(neckUntil - at)) : 0,
            bite: Math.max(0, Math.round(nextBite - at)), mend: mendAt ? Math.max(0, Math.round(mendAt - at)) : 0,
            clash: clash ? { pos: +clash.pos.toFixed(3), live: at >= clash.live, left: Math.max(0, Math.round(clash.due - at)), total: clash.total, stage: 1 } : null,
          };
        },
      };
    },

    // The Compiler: writes code lines with a bug in each. Type the fixed word before the line
    // compiles. Fixing the oldest line first doubles the damage; any other order costs 3 HP.
    // Gid, 29 Nov 2026: "it feels too slow. I want to see more dodging and more aggressive attacks". On top of the
    // lines, the overflow, the segfault and the fork bomb (all on shorter gaps now) it has two pressure attacks:
    //   tube slam (all phases)  the boss charges while coolant tubes drop round the arena one after another. Each tube
    //                           is a DODGE word; typing it in time keeps Art's bot ahead of that tube, a late or
    //                           mistyped one clips it for a small chip. The charge then lands as a block word.
    //   wall trap (phase 2 on)  firewall walls rise round Art's bot and close in. A fixed number of BREAK words (the
    //                           same on every dial) in a window sized for the dial's typist; every one typed hits the
    //                           wall, the last breaks out with a counter hit. Out of time: the walls crush the bot.
    // Both use packet targets, so they light words on the one line and the camera holds off while they run.
    compiler(F) {
      const { T, B } = F;
      const TWO = ['{w}.send({w2});', 'if ({w}) {w2}();', 'const {w} = {w2}(cfg);', 'return {w} + {w2};', '{w}.merge({w2});', 'emit({w}, {w2});'];
      const slowDial = T.wpm < 100;   // Casual and Normal hit softer, the same way the Hydra's slam does
      const soft = n => Math.round(n * (slowDial ? 0.7 : 1));
      let lines = [], nextLine = 0, nextOverflow = 0, nextLaser = Infinity, nextBomb = Infinity, nextTubes = Infinity, nextWall = Infinity, nextGrab = Infinity, lid = 0;
      let tubes = null, wall = null;
      const busy = () => !!(tubes || wall);
      const attackLive = () => F.targets.some(x => x.kind === 'block' || x.kind === 'packet');
      // the other attacks wait until a pressure attack is over
      const holdAll = until => { nextOverflow = Math.max(nextOverflow, until); nextLaser = Math.max(nextLaser, until); nextGrab = Math.max(nextGrab, until); nextBomb = Math.max(nextBomb, until); nextLine = Math.max(nextLine, until - 1200); };
      function mutate(w) {
        for (let k = 0; k < 12; k++) {
          const r = F.rng(), n = w.length;
          let out;
          if (r < 0.45) { const i = 1 + Math.floor(F.rng() * (n - 2)); out = w.slice(0, i) + w[i + 1] + w[i] + w.slice(i + 2); }
          else if (r < 0.75) { const i = 1 + Math.floor(F.rng() * (n - 1)); out = w.slice(0, i) + w.slice(i + 1); }
          else { const i = 1 + Math.floor(F.rng() * (n - 1)); out = w.slice(0, i) + w[i] + w.slice(i); }
          if (out !== w) return out;
        }
        return w + w[w.length - 1];
      }
      function spawn() {
        const at = F.now();
        const two = F.phase >= 2 && F.rng() < 0.4;
        const tpl = two ? TWO[Math.floor(F.rng() * TWO.length)] : B.lines[Math.floor(F.rng() * B.lines.length)];
        const avoid = F.first();
        const good = [F.pick(['cyber', 'common'], [5, 9], avoid)];
        if (two) good.push(F.pick(['cyber', 'common'], [4, 7], new Set([...avoid, good[0][0]])));
        const letters = good.reduce((a, w) => a + w.length, 0);
        const lastDue = lines.filter(l => l.state === 'live').reduce((m, l) => Math.max(m, l.due), 0);
        const ms = F.win(letters, 1.9) + F.gap([0, 2800, 2200, 1700][F.phase]) + F.lead();
        const due = Math.max(at + ms, lastDue + 700);
        const line = { id: 'L' + (++lid), tpl, fixes: good.map(g => ({ good: g, bad: mutate(g), done: false })), k: 0, born: at, due, total: due - at, state: 'live', endAt: 0, tid: null };
        lines.push(line);
        line.tid = F.addTarget('fix', good[0], due - at, { owner: line.id, line: line.id }).id;
        F.emit('line', { id: line.id });
      }
      function oldest() { return lines.filter(l => l.state === 'live').sort((a, b) => a.born - b.born)[0]; }
      function done(line, how) { line.state = how; line.endAt = F.now(); if (line.tid) F.drop(line.tid); line.tid = null; }

      // ---------- tube slam ----------
      // a tube every `every` ms: the time a typist at the dial's speed needs for a 6 letter word, with a little slack
      function startTubes(at) {
        const n = [0, 5, 6, 7][F.phase], every = F.win(6, 1.2);
        tubes = { n, every, i: 0, nextAt: at + 900, crash: false, sides: [] };
        F.emit('windup', { kind: 'tubes', ms: 900 + n * every, n, every });
        holdAll(at + 900 + n * every + 2500);
      }
      function tubeTick(at) {
        if (tubes.i < tubes.n && at >= tubes.nextAt) {
          const w = F.pick(['common', 'cyber'], [3, 6]);
          const side = F.rng() < 0.5 ? -1 : 1;
          F.addTarget('packet', w, F.win(w.length, 1.6) + 300, { attack: 'tube', tag: 'DODGE', i: tubes.i, side });
          tubes.i++; tubes.nextAt = at + tubes.every;
        }
        // the charge lands once the last tube is out: a block word
        if (tubes.i >= tubes.n && !tubes.crash && at >= tubes.nextAt - tubes.every * 0.5) {
          tubes.crash = true;
          const w = F.phase >= 3 ? F.phrase() : F.pick(['cyber', 'common'], [4, 8]);
          const ms = F.win(w.length, 1.7) + 600;
          F.addTarget('block', w, ms, { owner: 'tower', attack: 'crash', dmg: soft([0, 10, 12, 13][F.phase]) });
          F.emit('windup', { kind: 'crash', owner: 'tower', ms });
        }
        if (tubes.crash && !F.targets.some(x => x.attack === 'tube' || x.attack === 'crash')) {
          tubes = null;
          holdAll(at + 1800);
          nextTubes = at + F.gap([0, 24000, 22000, 19000][F.phase]);
        }
      }
      function tubeDone(tg, hit) {
        F.drop(tg.id);
        F.emit('attack', { kind: 'tube', id: tg.id, i: tg.i, side: tg.side, hit });
        if (hit) F.chip(soft([0, 3, 4, 4][F.phase]), 'tube');
      }

      // ---------- wall trap ----------
      const NEED = [0, 0, 4, 5];
      // the wall's clock: its bricks' (Slow mo and a freeze push them back together)
      const wallDue = () => { let m = Infinity; for (const id of wall.bricks.keys()) { const x = F.get(id); if (x) m = Math.min(m, x.due); } return m === Infinity ? wall.due : m; };
      function brick(w) {
        const due = wall.bricks.size ? wallDue() : wall.due, total = wall.total + (due - wall.due);
        const tg = F.addTarget('packet', w || F.pick(['common', 'cyber'], [4, 6]), Math.max(300, due - F.now()), { attack: 'wall', tag: 'BREAK' });
        tg.due = due; tg.total = total;   // every brick shares the wall's clock (the one line adds its reach to each)
        wall.bricks.set(tg.id, { seen: false });
      }
      function startWall(at) {
        const need = NEED[F.phase];
        // the window: react, then `need` words of 6 letters and a space at the dial's speed, times 1.5, and a
        // moment to read each word
        const ms = F.win(need * 7, 1.5) + need * 250 + F.lead();
        wall = { need, left: need, due: at + ms, total: ms, bricks: new Map(), at };
        for (let i = 0; i < need; i++) brick();
        // the code stops while Art is trapped: live lines wait out the wall
        for (const l of lines.filter(l => l.state === 'live')) { l.due += ms; const tg = l.tid && F.get(l.tid); if (tg) { tg.due += ms; tg.total += ms; } }
        F.emit('windup', { kind: 'wall', ms, need });
        holdAll(at + ms + 2200);
      }
      function endWall(how) {
        for (const id of wall.bricks.keys()) F.drop(id);
        const at = F.now();
        F.emit('attack', { kind: 'wall', [how]: true, left: wall.left, need: wall.need });
        if (how === 'broke') F.deal(F.maxHp * 0.02, { src: 'counter', at: 'core', crit: true });
        if (how === 'crushed') F.hurtArt(soft([0, 0, 14, 16][F.phase]), 'wall');
        wall = null;
        holdAll(at + 1800);
        nextWall = at + F.gap([0, 0, 20000, 17000][F.phase]);
      }
      function wallTick() {
        // the one line: a brick typed wrong goes dark, so light another (Art never needs more than `left`)
        if (!F.inline) return;
        for (const [id, b] of wall.bricks) {
          if (F.lit(id)) b.seen = true;
          else if (b.seen) { F.drop(id); wall.bricks.delete(id); }
        }
        while (wall.bricks.size < wall.left) brick();
      }

      return {
        init() { const at = F.now(); nextLine = at + 1200; nextOverflow = at + F.gap(9000); nextTubes = at + F.gap(20000); },
        typed(tg, text, ok) {
          if (tg.kind === 'packet' && tg.attack === 'tube') {   // a tube: typed in time, the bot is clear of it
            const x = F.wordHit(text.length, ok);
            F.deal(x.amount * (x.crit ? 2 : 1), { src: 'tube', word: text, tier: x.tier, crit: x.crit, at: 'core' });
            if (F.get(tg.id)) tubeDone(tg, false);
            return;
          }
          if (tg.kind === 'packet' && tg.attack === 'wall') {   // a brick: the word hits the wall
            if (!wall || !wall.bricks.has(tg.id)) { F.drop(tg.id); return; }
            const x = F.wordHit(text.length, ok);
            F.drop(tg.id); wall.bricks.delete(tg.id); wall.left--;
            F.deal(x.amount * (x.crit ? 2 : 1), { src: 'wall', word: text, tier: x.tier, crit: x.crit, at: 'wall' });
            if (!wall) return;   // the hit ended the phase or the fight
            F.emit('attack', { kind: 'wall', brick: true, left: wall.left, need: wall.need });
            if (wall.left <= 0) endWall('broke');
            return;
          }
          if (tg.kind === 'packet') {   // a fork bomb process: kill it before it reaches Art
            const x = F.wordHit(text.length, ok);
            F.drop(tg.id);
            F.deal(x.amount * 3 * (x.crit ? 2 : 1), { src: 'packet', word: text, tier: x.tier, crit: x.crit, at: 'core' });
            F.emit('packet', { returned: true, id: tg.id });
            return;
          }
          const line = lines.find(l => l.id === tg.owner);
          if (!line || line.state !== 'live') return;
          const inOrder = line === oldest();
          const x = F.wordHit(text.length, ok);
          F.deal(x.amount * (inOrder ? 2 : 1) * (x.crit ? 2 : 1), { src: 'fix', word: text, tier: x.tier, crit: x.crit || inOrder, at: 'line:' + line.id, line: line.id });
          if (!inOrder) { F.me.miss('order'); F.emit('order', { line: line.id }); F.chip(3, 'order'); }
          line.fixes[line.k].done = true; line.k++;
          F.drop(tg.id); line.tid = null;
          if (line.k < line.fixes.length && F.inline) line.due = Math.max(line.due, F.now() + F.lead() + F.win(line.fixes[line.k].good.length, 1.2));
          if (line.k < line.fixes.length) line.tid = F.addTarget('fix', line.fixes[line.k].good, Math.max(300, line.due - F.now()), { owner: line.id, line: line.id }).id;
          else { done(line, 'fixed'); F.emit('fix', { line: line.id, inOrder }); }
        },
        expire(x) {
          if (x.kind === 'packet' && x.attack === 'tube') return tubeDone(x, true);
          if (x.kind === 'packet' && x.attack === 'wall') { if (wall && wall.bricks.has(x.id)) endWall('crushed'); return; }
          if (x.kind === 'packet') { F.emit('packet', { returned: false, id: x.id }); F.chip(4, 'packet'); return; }
          if (x.kind !== 'fix') return;
          const line = lines.find(l => l.id === x.owner);
          if (!line || line.state !== 'live') return;
          done(line, 'compiled');
          F.emit('compile', { line: line.id });
          F.hurtArt([0, 9, 11, 13][F.phase], 'compile');
        },
        tick(at) {
          lines = lines.filter(l => l.state === 'live' || at - l.endAt < 1400).slice(-8);
          if (wall) wallTick();
          if (tubes) tubeTick(at);
          if (F.stunned()) { nextLine = Math.max(nextLine, at + 400); return; }
          if (!wall && at >= nextLine && lines.filter(l => l.state === 'live').length < 5) {
            spawn();
            if (F.phase >= 3 && F.rng() < 0.3) spawn();
            nextLine = at + F.gap([0, 3900, 3400, 2900][F.phase]);
          }
          // test hook for recordings: window.__sbForce = 'tubes' or 'wall' starts that attack as soon as it can
          if (typeof window !== 'undefined' && window.__sbForce && !busy() && !attackLive()) { const k = window.__sbForce; window.__sbForce = null; if (k === 'wall' && F.phase >= 2) return startWall(at); if (k === 'tubes') return startTubes(at); if (k === 'grab') nextGrab = 0; }
          if (busy()) return;
          // the pressure attacks start only with nothing else at Art in the air
          if (F.phase >= 2 && at >= nextWall && !attackLive()) return startWall(at);
          if (at >= nextTubes && !attackLive()) return startTubes(at);
          if (at >= nextOverflow && !F.targets.some(x => x.attack === 'overflow')) {
            const w = F.phase >= 3 ? F.phrase() : F.pick(['cyber', 'common'], [4, 8]);
            const ms = F.win(w.length, 1.7) + 400;
            F.addTarget('block', w, ms, { owner: 'tower', attack: 'overflow', dmg: [0, 14, 15, 16][F.phase] });
            F.emit('windup', { kind: 'overflow', ms });
            nextOverflow = at + ms + F.gap([0, 10500, 9000, 7500][F.phase]);
            nextLaser = Math.max(nextLaser, at + ms + 2200);
            nextTubes = Math.max(nextTubes, at + ms + 2500); nextWall = Math.max(nextWall, at + ms + 2500);
          }
          // segfault (phase 2 on): the eye sweeps a laser across the floor. Block it
          if (F.phase >= 2 && at >= nextLaser && !F.targets.some(x => x.kind === 'block')) {
            const w = F.pick(['cyber', 'common'], [5, 8]);
            const ms = F.win(w.length, 1.7) + 700;
            F.addTarget('block', w, ms, { owner: 'eye', attack: 'laser', dmg: [0, 10, 10, 12][F.phase] });
            F.emit('windup', { kind: 'laser', owner: 'eye', ms });
            nextLaser = at + ms + F.gap([0, 11000, 11000, 9500][F.phase]);
            nextOverflow = Math.max(nextOverflow, at + ms + 2200); nextGrab = Math.max(nextGrab, at + ms + 2200);
            nextTubes = Math.max(nextTubes, at + ms + 2500); nextWall = Math.max(nextWall, at + ms + 2500);
          }
          // the grab (5 Dec 2026, phase 2 on): an arm draws back, the eye locks on the bot and the claw lunges. Block it
          if (F.phase >= 2 && at >= nextGrab && !F.targets.some(x => x.kind === 'block')) {
            const w = F.pick(['cyber', 'common'], [5, 8]);
            const ms = F.win(w.length, 1.7) + 700;
            F.addTarget('block', w, ms, { owner: 'arm', attack: 'grab', dmg: soft([0, 0, 8, 9][F.phase]) });
            F.emit('windup', { kind: 'grab', owner: 'arm', ms, side: F.rng() < 0.5 ? -1 : 1 });
            nextGrab = at + ms + F.gap([0, 0, 17000, 14000][F.phase]);
            nextLaser = Math.max(nextLaser, at + ms + 2200); nextOverflow = Math.max(nextOverflow, at + ms + 2200);
            nextTubes = Math.max(nextTubes, at + ms + 2500); nextWall = Math.max(nextWall, at + ms + 2500);
          }
          // fork bomb (phase 3): two processes fly at Art. Type each one to kill it
          if (F.phase >= 3 && at >= nextBomb && !F.targets.some(x => x.kind === 'packet')) {
            for (let i = 0; i < 2; i++) { const w = F.pick(['common'], [3, 5]); F.addTarget('packet', w, F.win(w.length, 1.6) + 900 + i * 600, { i, attack: 'fork', tag: 'KILL' }); }
            F.emit('windup', { kind: 'bomb', n: 2 });
            nextBomb = at + F.gap(10500);
          }
        },
        phase(n) {
          const at = F.now();
          // the phase break drops the targets of a running tube slam or wall trap (sb-fight.js setPhase)
          tubes = null; wall = null;
          nextLine = Math.max(nextLine, at + 2500); nextOverflow = Math.max(nextOverflow, at + 4000);
          if (n >= 2) { nextLaser = at + F.gap(n === 2 ? 7000 : 9000); nextWall = at + F.gap(n === 2 ? 12000 : 8000); nextGrab = at + F.gap(n === 2 ? 10000 : 6000); }
          nextTubes = Math.max(nextTubes, at + F.gap(n === 2 ? 22000 : 15000));
          if (n >= 3) nextBomb = at + F.gap(5000);
        },
        resume() { const at = F.now(); lines = []; tubes = null; wall = null; nextLine = at + 1200; nextOverflow = at + 4000; nextLaser = at + 8000; nextBomb = at + 6000; nextTubes = at + 10000; nextWall = at + 14000; nextGrab = at + 11000; },
        stackAt: () => 'core',
        spellAt: () => 'core',
        clearAdds() {
          for (const l of lines.filter(l => l.state === 'live')) { done(l, 'fixed'); F.emit('fix', { line: l.id, inOrder: true, auto: true }); }
          for (const x of F.targets.filter(x => x.kind === 'packet' && x.attack === 'tube')) tubeDone(x, false);
          if (wall) endWall('broke');
          for (const x of F.targets.filter(x => x.kind === 'packet')) { F.drop(x.id); F.emit('packet', { returned: true, id: x.id, auto: true }); }
        },
        snap(at) {
          return {
            lines: lines.map(l => {
              const tg = l.tid && F.get(l.tid), due = tg ? tg.due : l.due;
              return { id: l.id, tpl: l.tpl, fixes: l.fixes.map(f => ({ bad: f.bad, good: T.hint ? f.good : null, done: f.done })), k: l.k, left: Math.max(0, Math.round(due - at)), total: tg ? tg.total : l.total, state: l.state, tid: l.tid };
            }),
            hint: T.hint,
            wall: wall ? { need: wall.need, left: wall.left, ms: Math.max(0, Math.round(wallDue() - at)), total: Math.round(wall.total + wallDue() - wall.due) } : null,
            tubes: tubes ? { i: tubes.i, n: tubes.n, every: tubes.every } : null,
          };
        },
      };
    },

    // Sovereign Protocol (Gid, 2 Dec 2026): an armoured knight with a sword and a ring of firewall panels.
    //   regular attacks  block words: a downward slash, a sideways sweep and a panel strike (the panels fly in).
    //                    From phase 2 the slash and the sweep cut 2 words ahead in half (Sliced, js/app/combat/wordfx.js);
    //                    in phase 3 two blades come through portals as DODGE words and knock a letter out of 2 words.
    //   specials         every 30 s he charges for 2 s, then (in turn):
    //     Panel volley   panels (wheel segments in phase 3) fly at Art's bot one after another, each a DODGE word.
    //                    Missed: 3 HP (4 from phase 2), the combo stays. 5, 6, then 6 panels.
    //     Blade rain     (phase 3) 5 blades through the portals, DODGE words, 4 HP each when missed. A dodged blade
    //                    sticks in the floor; the Clash comes straight after.
    //     Crown          (phase 3; Gid, 3 Dec 2026) the panels become a ring of 6 swords over his head and he throws them one
    //                    at a time, each a SHOOT word: typed, Art's bot shoots it down; missed, 4 HP.
    //     Clash         (phase 2 on) he comes down with an overhead slash and the bot meets it. For 6 s every right
    //                    letter Art types pushes the blades toward him and he pushes back at the dial's speed (15% faster
    //                    in phase 3; a wrong key gives him two letters). Each blade in the floor starts it 8% Art's way,
    //                    none starts it 10% his way. Art wins: 3% of his HP and he is down for 4 s, taking double from
    //                    the line. He wins: Art's bot is knocked down for 9 HP (11 in phase 3) and the combo drops.
    //   The windup events carry the word effect to bring (fx, fxN, cut), so only this boss brings Sliced and Knocked out.
    sovereign(F) {
      const { T } = F;
      const slowDial = T.wpm < 100;
      const soft = n => Math.round(n * (slowDial ? 0.7 : 1));
      const SPECIAL_MS = 30000, CHARGE_MS = 2000, CLASH_MS = 6000, CLASH_IN = 1600, KNOCK_MS = 4000, CLASH2_IN = 1500, CLASH2_MS = 3500;
      const DMG = { slash: 11, sweep: 11, panels: 10 };
      // the Clash's scale: he pushes at 70% of the dial's letter rate (what a typist at the dial's speed keeps up mid-line, set
      // against the balance bots: one at 110% of the dial wins most Clashes, one at 70% loses them all)
      const letterRate = () => T.cps * ((typeof window !== 'undefined' && window.__clashK) || 0.7);
      let nextAtk = 0, nextBlades = Infinity, nextSpecial = 0, turn = 0, knocked = 0;
      let volley = null, clash = null, charge = null, crown = null, selAfter = 0;
      const busy = () => !!(volley || clash || charge || crown);
      const attackLive = () => F.targets.some(x => x.kind === 'block' || x.kind === 'packet');
      const holdAll = until => { nextAtk = Math.max(nextAtk, until); nextBlades = Math.max(nextBlades, until); };
      // the order of specials in each phase
      const ORDER = [[], ['volley'], ['volley', 'clash'], ['volley', 'rain', 'crown']];
      function startCharge(at) {
        const list = ORDER[F.phase], kind = list[turn++ % list.length];
        charge = { kind, due: at + CHARGE_MS };
        F.emit('windup', { kind: 'charge', special: kind, ms: CHARGE_MS });
        holdAll(at + CHARGE_MS + 1500);
      }
      function startVolley(at, rain) {
        const n = rain ? 5 : [0, 5, 6, 6][F.phase], every = F.win(6, rain ? 1.3 : 1.2);
        volley = { rain, n, every, i: 0, nextAt: at + 700, lodged: 0, hits: 0 };
        F.emit('windup', rain ? { kind: 'rain', ms: 700 + n * every, n, every, fx: 'gap', fxN: 3 } : { kind: 'volley', ms: 700 + n * every, n, every, wheel: F.phase >= 3 });
        holdAll(at + 700 + n * every + 2500);
      }
      function volleyTick(at) {
        const v = volley;
        if (v.i < v.n && at >= v.nextAt) {
          const w = F.pick(['common', 'cyber'], [3, 6]);
          const side = F.rng() < 0.5 ? -1 : 1;
          F.addTarget('packet', w, F.win(w.length, 1.6) + 300, { attack: v.rain ? 'blade' : 'panel', tag: 'DODGE', i: v.i, side });
          v.i++; v.nextAt = at + v.every;
        }
        if (v.i >= v.n && !F.targets.some(x => x.attack === 'panel' || x.attack === 'blade')) {
          const was = v; volley = null;
          F.emit('attack', { kind: was.rain ? 'rainEnd' : 'volleyEnd', lodged: was.lodged, hits: was.hits });
          if (was.rain) startClash(F.now(), was.lodged);
          else { holdAll(at + 1800); nextSpecial = at + SPECIAL_MS; selAfter = Math.max(selAfter, at + 800); }
        }
      }
      function dodged(tg, hit) {
        if (tg.attack === 'crown') return crownDone(tg, hit);
        F.drop(tg.id);
        const blade = tg.attack === 'blade' || tg.attack === 'portal';
        if (volley) { if (hit) volley.hits++; else if (tg.attack === 'blade') volley.lodged++; }
        F.emit('attack', { kind: blade ? 'blade' : 'panel', id: tg.id, i: tg.i, side: tg.side, hit, rain: tg.attack === 'blade' });
        if (hit) F.chip(soft(blade ? 4 : [0, 3, 4, 4][F.phase]), blade ? 'blade' : 'panel');
      }
      // ---------- the Crown (phase 3) ----------
      // Gid, 3 Dec 2026: his panels fly up and become a ring of swords over his head, then he throws them at Art's bot
      // one at a time. Each sword is a SHOOT word: typed in time, the bot shoots it down; missed, it lands for 4 HP (3 on
      // the slow dials). Set against Blade rain: 6 swords instead of 5 at the same spacing, and each window 200 ms
      // longer, since the first half second of a throw is the sword leaving the ring. sb-sovereign-crown.js draws it.
      const CROWN_N = 6, CROWN_FORM = 1700;
      function startCrown(at) {
        const every = F.win(6, 1.3);
        crown = { n: CROWN_N, every, i: 0, nextAt: at + CROWN_FORM, hits: 0 };
        F.emit('windup', { kind: 'crown', ms: CROWN_FORM + CROWN_N * every, n: CROWN_N, every, form: CROWN_FORM });
        holdAll(at + CROWN_FORM + CROWN_N * every + 2500);
      }
      function crownTick(at) {
        const c = crown;
        if (c.i < c.n && at >= c.nextAt) {
          const w = F.pick(['common', 'cyber'], [3, 6]);
          F.addTarget('packet', w, F.win(w.length, 1.6) + 500, { attack: 'crown', tag: 'SHOOT', i: c.i, pin: true });
          c.i++; c.nextAt = at + c.every;
        }
        if (c.i >= c.n && !F.targets.some(x => x.attack === 'crown')) {
          crown = null;
          F.emit('attack', { kind: 'crownEnd', hits: c.hits });
          holdAll(at + 1800); nextSpecial = at + SPECIAL_MS; selAfter = Math.max(selAfter, at + 800);
        }
      }
      function crownDone(tg, hit) {
        F.drop(tg.id);
        if (crown && hit) crown.hits++;
        F.emit('attack', { kind: 'crownSword', id: tg.id, i: tg.i, hit });
        if (hit) F.chip(soft(4), 'crown');
      }
      // ---------- the Clash ----------
      function startClash(at, lodged = -1) {
        const lead = lodged < 0 ? 0 : lodged > 0 ? 0.08 * lodged : -0.1;
        // phase 3 (Gid, 3 Dec 2026, the double Clash): out-type him once and he breaks off, drives his sword through a portal
        // and it comes down at the bot from behind; a second, shorter lock to win (window.__clashDouble forces it, for clips)
        const double = F.phase >= 3 || (typeof window !== 'undefined' && !!window.__clashDouble);
        clash = { at, live: at + CLASH_IN, due: at + CLASH_IN + CLASH_MS, pos: lead, lodged: Math.max(0, lodged), last: at + CLASH_IN, over: false, stage: 1, double, total: CLASH_MS };
        F.emit('windup', { kind: 'clash', ms: CLASH_IN, len: CLASH_MS, lead, lodged: clash.lodged });
        holdAll(clash.due + 3000);
      }
      const bossK = () => (F.phase >= 3 ? 1.15 : 1);
      function clashTick(at) {
        const c = clash;
        if (at < c.live) return;
        // the boss pushes all the time: the dial's letter rate, over a 2 s span from the middle to his side
        const dt = Math.min(0.25, (at - c.last) / 1000); c.last = at;
        c.pos -= dt / 2 * bossK();
        // test hook for clips: window.__clashPush = n adds Art's push at n per second, as if he were typing
        if (typeof window !== 'undefined' && window.__clashPush) c.pos += dt * window.__clashPush;
        if (c.pos <= -1 || c.pos >= 1 || at >= c.due) {
          if (c.pos >= 0 && c.double && c.stage === 1) return turnClash(at);
          endClash(at, c.pos >= 0);
        }
      }
      // the second lock: he starts it a little ahead, and it's shorter
      function turnClash(at) {
        const c = clash;
        c.stage = 2; c.live = at + CLASH2_IN; c.due = c.live + CLASH2_MS; c.last = c.live; c.pos = -0.2; c.total = CLASH2_MS;
        F.emit('attack', { kind: 'clashTurn', ms: CLASH2_IN, len: CLASH2_MS, pos: c.pos });
        holdAll(c.due + 3000);
      }
      function endClash(at, won) {
        const c = clash; clash = null;
        // a combo point reached in the Clash opens its selector once the knockdown or the bots' fall has played
        const hold = won ? 4200 : 3000;   // a won Clash: until his sword is back in his hand
        selAfter = at + hold; F.later(hold, () => { if (F.me.releaseSelect) F.me.releaseSelect(); });
        // winning both locks of the double Clash knocks him down for longer and hurts more; losing the second hurts more
        const two = c.stage === 2, knockMs = KNOCK_MS * (two ? 1.5 : 1);
        if (won) { knocked = at + knockMs; F.deal(F.maxHp * (two ? 0.05 : 0.03), { src: 'clash', at: 'core', crit: true }); }
        else F.hurtArt(soft(two ? 14 : F.phase >= 3 ? 11 : 9), 'clash');
        F.emit('attack', { kind: 'clash', won, pos: +c.pos.toFixed(3), stage: c.stage });
        holdAll(at + (won ? knockMs + 2000 : 2200));   // he gets up over about 2 s after the knockdown
        nextSpecial = at + SPECIAL_MS;
      }
      // ---------- regular attacks ----------
      function attack(at) {
        const p = F.phase, r = F.rng();
        // test hook for clips: window.__sbAtk = 'slash', 'sweep' or 'panels' picks his next attacks
        const kind = (typeof window !== 'undefined' && window.__sbAtk) || (r < 0.38 ? 'slash' : r < 0.7 ? 'sweep' : 'panels');
        const two = p >= 3 && kind !== 'panels' && F.rng() < 0.5;
        const w = two ? F.phrase() : F.pick(['cyber', 'common'], [4, 8]);
        const ms = F.win(w.length, 1.6) + (kind === 'panels' ? 700 : 450);
        F.addTarget('block', w, ms, { owner: 'knight', attack: kind, dmg: soft(DMG[kind] + (p >= 3 ? 1 : 0)) });
        const cuts = p >= 2 && kind !== 'panels';
        F.emit('windup', { kind, ms, fx: cuts ? 'slice' : null, fxN: 2, cut: kind === 'slash' ? 'v' : 'h' });
        nextAtk = at + ms + F.gap([0, 6800, 5900, 5200][p]);
      }
      function blades(at) {
        for (let i = 0; i < 2; i++) { const w = F.pick(['common'], [3, 5]); F.addTarget('packet', w, F.win(w.length, 1.6) + 800 + i * 600, { i, attack: 'portal', tag: 'DODGE' }); }
        F.emit('windup', { kind: 'portals', n: 2, fx: 'gap', fxN: 2 });
        nextBlades = at + F.gap(11000);
      }

      return {
        init() { const at = F.now(); nextAtk = at + F.gap(5000); nextSpecial = at + SPECIAL_MS; },
        // the specials cards wait through his big moves (Art via Gid, 3 Dec 2026): the charge, the volley or rain, the
        // Crown from its forming to its last sword and 0.8 s after, the Clash and its knockdown, and the 1.5 s before a
        // charge is due
        holdSelect: () => busy() || F.now() < selAfter || nextSpecial - F.now() < 1500,
        key(good) {
          const c = clash;
          if (!c || F.now() < c.live) return;
          c.pos += good ? 1 / (letterRate() * 2) : -2 / (letterRate() * 2);
          // the double Clash turns at the first lock's win instead of ending (the timed path in clashTick does the same)
          if (c.pos >= 1) { if (c.double && c.stage === 1) turnClash(F.now()); else endClash(F.now(), true); }
        },
        typed(tg, text, ok) {
          if (tg.kind !== 'packet') return;
          const x = F.wordHit(text.length, ok);
          // a Crown sword: the word's shot flies at the sword, not at him (sb-sovereign.js worldOf 'crown:<id>')
          if (tg.attack === 'crown') { F.deal(x.amount * (x.crit ? 2 : 1), { src: 'dodge', word: text, tier: x.tier, crit: x.crit, at: 'crown:' + tg.id }); if (F.get(tg.id)) dodged(tg, false); return; }
          F.deal(x.amount * (x.crit ? 2 : 1), { src: 'dodge', word: text, tier: x.tier, crit: x.crit, at: 'core' });
          if (F.get(tg.id)) dodged(tg, false);
        },
        expire(x) { if (x.kind === 'packet') dodged(x, true); },
        // on his knees after a lost Clash, the line hits him twice as hard
        stackK: () => (F.now() < knocked ? 2 : 1),
        tick(at) {
          if (clash) return clashTick(at);
          if (volley) return volleyTick(at);
          if (crown) return crownTick(at);
          if (charge) {
            if (at < charge.due) return;
            const k = charge.kind; charge = null;
            if (k === 'crown') return startCrown(at);
            if (k === 'volley') return startVolley(at, false);
            if (k === 'rain') return startVolley(at, true);
            return startClash(at);
          }
          if (at < knocked || F.stunned()) return;
          // test hook for clips: window.__sbForce = 'volley', 'rain', 'clash' or 'charge' starts that special as soon as it can
          // ('crown' too, in phase 3)
          if (typeof window !== 'undefined' && window.__sbForce && !attackLive()) {
            const k = window.__sbForce; window.__sbForce = null;
            if (k === 'crown' && F.phase >= 3) return startCrown(at);
            if (k === 'volley') return startVolley(at, false);
            if (k === 'rain') return startVolley(at, true);
            if (k === 'clash') return startClash(at);
            if (k === 'charge') return startCharge(at);   // the charge into whichever special comes next
          }
          if (at >= nextSpecial && !attackLive()) return startCharge(at);
          if (at >= nextAtk && !F.targets.some(x => x.kind === 'block')) attack(at);
          if (F.phase >= 3 && at >= nextBlades && !F.targets.some(x => x.kind === 'packet')) blades(at);
        },
        phase(n) {
          const at = F.now();
          volley = null; clash = null; charge = null; knocked = 0; turn = 0;
          crown = null;
          nextAtk = Math.max(nextAtk, at + 3000);
          nextSpecial = Math.max(nextSpecial, at + 12000);
          if (n >= 3) nextBlades = at + F.gap(6000);
        },
        resume() { const at = F.now(); volley = null; clash = null; charge = null; crown = null; nextAtk = at + 3000; nextSpecial = Math.max(nextSpecial, at + 8000); if (F.phase >= 3) nextBlades = at + 6000; },
        stackAt: () => 'core',
        spellAt: () => 'core',
        clearAdds() { for (const x of F.targets.filter(x => x.kind === 'packet')) dodged(x, false); },
        snap(at) {
          return {
            clash: clash ? { pos: +clash.pos.toFixed(3), live: at >= clash.live, left: Math.max(0, Math.round(clash.due - at)), total: clash.total, lodged: clash.lodged, stage: clash.stage } : null,
            charge: charge ? { kind: charge.kind, left: Math.max(0, Math.round(charge.due - at)) } : null,
            volley: volley ? { rain: volley.rain, i: volley.i, n: volley.n, lodged: volley.lodged } : null,
            knocked: Math.max(0, Math.round(knocked - at)),
          };
        },
      };
    },

    // Packet Leviathan: a weak point word shows on the segment facing you for a split second.
    // It lunges (block word), spits packets (send them back) and from phase 2 shows a red decoy.
    leviathan(F) {
      const { T } = F;
      let nextWeak = 0, nextLunge = 0, nextSpit = 0, dive = 0, pend = null, burId = null, holdCut = 0;
      const DMG = { lunge: 10, breach: 11, leap: 12, twister: 12, sweep: 11, coil: 11, burrow: 11, storm: 12, vortex: 13, jet: 10, surge: 11 };
      // (5 Dec 2026, Gid: "the leviathan needs a face off and more attacks") the water jet (phase 1 on): it rears and
      // sweeps a jet across the bots; the surge (phase 2 on): it races in just under the surface behind a wall of water
      // and bursts up at the bot, which jumps it; the face-off (phase 3): it rears and breathes on the bot, which fires
      // back, every right key pushing Art's side (as the Hydra's and Sovereign Protocol's Clash). Won, the beam goes back
      // down its throat for 3.5% of its HP; lost, 18 damage
      const CLASH_IN = 1800, CLASH_MS = 5500, CLASH_GAP = 34000;
      const letterRate = () => T.cps * ((typeof window !== 'undefined' && window.__clashK) || 0.7);
      let clash = null, nextClash = Infinity;
      const holdAll = until => { nextLunge = Math.max(nextLunge, until); nextSpit = Math.max(nextSpit, until); nextWeak = Math.max(nextWeak, until - 2000); };
      function startClash(at) {
        clash = { at, live: at + CLASH_IN, due: at + CLASH_IN + CLASH_MS, pos: 0, last: at + CLASH_IN, total: CLASH_MS };
        F.emit('windup', { kind: 'clash', ms: CLASH_IN, len: CLASH_MS });
        holdAll(clash.due + 3000);
      }
      function endClash(at, won) {
        const c = clash; clash = null;
        if (won) F.deal(F.maxHp * 0.035, { src: 'clash', at: 'head', crit: true });
        else F.hurtArt(Math.round(18 * (T.wpm < 100 ? 0.7 : 1)), 'clash');
        F.emit('attack', { kind: 'clash', won, pos: +c.pos.toFixed(3) });
        holdAll(at + (won ? 4200 : 2600));
        nextClash = at + F.gap(CLASH_GAP);
      }
      // the burrow strike (1 Dec 2026): it dives for BURROW_DIVE ms first, and its block word only comes up with the flash
      // under Art's bot, so a fast typist can't block it before the tell and every dial gets the same window to react
      const BURROW_DIVE = 1500;
      return {
        init() { const at = F.now(); nextWeak = at + 1800; nextLunge = at + F.gap(6500); nextSpit = at + F.gap(6500); },
        typed(tg, text, ok) {
          const x = F.wordHit(text.length, ok);
          if (tg.kind === 'weak') {
            F.drop(tg.id); if (tg.pair) F.drop(tg.pair);
            F.deal(x.amount * 3.5, { src: 'weak', word: text, tier: x.tier, crit: true, at: 'seg:front' });
            F.emit('weak', { hit: true, id: tg.id });
          } else if (tg.kind === 'packet') {
            F.drop(tg.id);
            F.deal(x.amount * 3 * (x.crit ? 2 : 1), { src: 'packet', word: text, tier: x.tier, crit: x.crit, at: 'head' });
            F.emit('packet', { returned: true, id: tg.id });
          }
        },
        expire(x) {
          if (x.kind === 'weak') { if (x.pair) F.drop(x.pair); F.emit('weak', { hit: false, id: x.id }); }
          if (x.kind === 'packet') { F.emit('packet', { returned: false, id: x.id }); F.chip(4, 'packet'); }
        },
        tick(at) {
          if (clash) {
            if (at >= clash.live) {
              const dt = Math.min(0.25, (at - clash.last) / 1000); clash.last = at; clash.pos -= dt / 2;
              if (typeof window !== 'undefined' && window.__clashPush) clash.pos += dt * window.__clashPush;
              if (clash.pos <= -1 || clash.pos >= 1 || at >= clash.due) endClash(at, clash.pos >= 0);
            }
            return;
          }
          if (F.stunned()) { nextWeak = Math.max(nextWeak, at + 300); return; }
          if (F.phase >= 3 && at >= nextClash && !pend && !F.targets.some(x => x.kind === 'block')) { startClash(at); return; }
          if (at >= nextWeak && !F.targets.some(x => x.kind === 'weak')) {
            const w = F.pick(['mix'], F.phase >= 3 ? [4, 6] : [4, 7]);
            const ms = F.win(w.length, [0, 1.25, 1.15, 1.05][F.phase]) + 250;
            const weak = F.addTarget('weak', w, ms, { slot: 'front' });
            if (F.phase >= 2 && F.rng() < 0.55) {
              const d = F.addTarget('decoy', F.pick(['mix'], [4, 7]), ms, { slot: 'far', pair: weak.id });
              weak.pair = d.id;
            }
            F.emit('weakOpen', { id: weak.id, ms });
            nextWeak = at + ms + F.gap([0, 2300, 2000, 1700][F.phase]);
          }
          if (pend && at >= pend.at) { burId = F.addTarget('block', pend.w, pend.ms, { owner: 'serpent', attack: 'burrow', dmg: pend.dmg }).id; pend = null; }
          // once it is answered (or not) the burst plays out in the game shot: no cutaway for 1.3 s
          if (burId && !F.targets.some(x => x.id === burId)) { burId = null; holdCut = at + 1300; }
          if (at >= nextLunge && !pend && !F.targets.some(x => x.kind === 'block')) {
            // (29 Nov 2026, Gid: more intensity) it attacks more often and each hit is lighter, so the damage over a
            // fight stays close to before. Phase 1: the strike. Phase 2 on: the breach, the tail sweep and the coil too;
            // in phase 3 the sweep and the coil take a two-word block
            const r = F.rng(), p = F.phase;
            // (1 Dec 2026) from phase 2 the burrow strike takes a share as well
            // (5 Dec 2026, Gid) the leap: it springs out of the sea in a high arc and comes down on the bots
            // (5 Dec 2026, Gid) and the water tornado: the bot has to get clear of it or be thrown
            let kind = p < 2 ? (r < 0.4 ? 'jet' : 'lunge') : r < 0.11 ? 'breach' : r < 0.24 ? 'leap' : r < 0.36 ? 'twister' : r < 0.47 ? 'sweep' : r < 0.58 ? 'coil' : r < 0.7 ? 'burrow' : r < 0.8 ? 'jet' : r < 0.91 ? 'surge' : 'lunge';
            // (5 Dec 2026) phase 3: it calls lightning down on Art about one attack in four
            if (p >= 3) { const r3 = F.rng(); if (r3 < 0.22) kind = 'storm'; else if (r3 < 0.42) kind = 'vortex'; }
            // test hook for review clips: window.__levSeq = ['sweep', 'coil'] picks the next attacks in turn
            const seq = typeof window !== 'undefined' && window.__levSeq;
            if (seq && seq.length) kind = seq.shift();
            const two = p >= 3 && (kind === 'sweep' || kind === 'coil' || kind === 'storm' || kind === 'vortex');
            const w = two ? F.phrase() : F.pick(['cyber', 'common'], [4, 8]);
            const ms = F.win(w.length, 1.6) + (kind === 'breach' || kind === 'leap' || kind === 'twister' || kind === 'coil' || kind === 'burrow' || kind === 'storm' || kind === 'vortex' || kind === 'surge' ? 1000 : kind === 'jet' ? 700 : 500);
            if (kind === 'burrow') {
              pend = { at: at + BURROW_DIVE, w, ms, dmg: DMG.burrow };
              dive = at + BURROW_DIVE + ms;
              F.emit('windup', { kind, ms: BURROW_DIVE + ms, dive: BURROW_DIVE });
              nextLunge = at + BURROW_DIVE + ms + F.gap([0, 7900, 6600, 5600][p]);
            } else {
              F.addTarget('block', w, ms, { owner: 'serpent', attack: kind, dmg: DMG[kind] + (two ? 1 : 0) });
              dive = at + ms;
              F.emit('windup', { kind, ms });
              nextLunge = at + ms + F.gap([0, 7900, 6600, 5600][p]);
            }
          }
          if (at >= nextSpit && !F.targets.some(x => x.kind === 'packet')) {
            const n = [0, 2, 3, 3][F.phase];
            for (let i = 0; i < n; i++) {
              const w = F.pick(['common'], [3, 5]);
              F.addTarget('packet', w, F.win(w.length, 1.6) + 600 + i * 500, { i });
            }
            F.emit('windup', { kind: 'spit', n });
            nextSpit = at + F.gap([0, 9000, 8000, 7000][F.phase]);
          }
        },
        phase(n) { const at = F.now(); pend = null; dive = 0; burId = null; nextWeak = Math.max(nextWeak, at + 2500); nextLunge = Math.max(nextLunge, at + 4500); nextSpit = Math.max(nextSpit, at + 3500); if (n >= 3) nextClash = at + F.gap(14000); },
        resume() { const at = F.now(); pend = null; nextWeak = at + 1500; nextLunge = at + 4000; nextSpit = at + 3000; clash = null; if (F.phase >= 3) nextClash = at + F.gap(14000); },
        key(good) {
          const c = clash;
          if (!c || F.now() < c.live) return;
          c.pos += good ? 1 / (letterRate() * 2) : -2 / (letterRate() * 2);
          if (c.pos >= 1) endClash(F.now(), true);
        },
        spellAt: () => 'seg:front',
        stackAt: () => 'body',
        returnShots() { for (const x of F.targets.filter(x => x.kind === 'packet')) { F.drop(x.id); F.emit('packet', { returned: true, id: x.id, auto: true }); F.deal(30, { src: 'packet', at: 'head' }); } },
        clearAdds() { this.returnShots(); },
        // dive: ms to the burrow strike landing while it is still under, before its word is up (the camera holds off cutaways)
        snap(at) { return { dive: pend && dive > at ? Math.round(dive - at) : holdCut > at ? Math.round(holdCut - at) : 0, clash: clash ? { pos: +clash.pos.toFixed(3), live: at >= clash.live, left: Math.max(0, Math.round(clash.due - at)), total: clash.total, stage: 1 } : null }; },
      };
    },
  };

  return { create, PRIO };
})();
