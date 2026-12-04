// #/boss: the world boss. Every correctly typed word deals one point of damage
// per letter. The boss attacks on a schedule every raider shares
// (WorldBossRules), and the words those attacks carry show in their own slot
// above the word stack: block, send back or destroy. The fight runs through
// window.WorldBossNet (LocalDemo for now).
// The combat layer (js/app/combat/, COMBAT.md) runs the combo, the spells and the
// damage multipliers: clean words build a combo whose tiers upgrade the shot, and
// combo 10, 25, 50, then every 25, offer spell words to cast. The word stack comes
// from js/wordbank.js.
Router.register('boss', (() => {
  // the rules, the boss and the audio are read in mount, so the order the scripts load in never matters
  let R, B, A, NAME, TIPS;
  const BANNER = [
    '',
    'It now puts up firewalls and throws packets at you.',
    'It now spawns bugs that heal it.',
    'Blocks now light two words.',
    'It attacks twice as often now.',
  ];
  const tipsFor = name => ({
    slam: 'Type the red lit word before its timer runs out to block.',
    phrase: 'Type both lit words to block.',
    volley: 'Type the green lit word to send a packet back for triple damage.',
    shield: 'Your hits go into the firewall until the raid breaks it. The kernel opens when it breaks.',
    adds: `Type the purple lit words to delete bugs before they heal ${name}.`,
    weak: 'The kernel is open and your hits deal double damage.',
    weak3: 'The kernel is open and your hits deal triple damage.',
    stagger: `Six clean words within 4.5 s stagger ${name}, and your next 3 hits deal double damage.`,
    start: 'Type the highlighted word and press Space. Each word deals one damage per letter.',
    combo: 'Words with no typo raise your combo and make your shots bigger. A typo drops it to the last floor: 99 to 75, 30 to 25.',
    spell: 'Type a spell\'s lit words with no typo to cast it.',
    orb: 'Every word charges your orb. It fires after six words or when you stop typing.',
    charge: `Keep typing to break ${name}'s charge before it lands.`,
    laser: 'Type the red lit words before the laser fires.',
  });
  // integrity a charged punch takes from everyone when the raid doesn't break it: two of your four pips
  const CHARGE_DMG = 50;
  const KIND = { block: 'Block', return: 'Send back', add: 'Debug', dodge: 'Dodge', cover: 'Cover', heal: 'Heal', revive: 'Revive' };
  // the word row's order: your own dodge first, then saving squadmates, then the raid's attacks
  const ORDER = { dodge: 0, revive: 1, cover: 1, block: 2, assist: 2.5, return: 3, heal: 4, add: 5 };
  // attacks on you show as a red phrase in your own word line, late enough to be a scare and early
  // enough for your speed (The Typing of the Dead, Gid 26 Nov 2026); the rest stay as corner chips
  const THREAT = new Set(['block', 'dodge']);
  // integrity shows as four pips of 25: an attack that reaches you takes one (half with the team
  // firewall at 50), a packet takes 8
  const slamDmg = () => 25, PACKET_DMG = 8;
  // a hit that kept your combo (Hits drop your combo off) does Combat.HIT_KEPT_DMG times the damage
  const keptK = r => (r && r.kept && window.Combat && Combat.HIT_KEPT_DMG) || 1;
  // a hit in the lead-in to the specials selector misses you; the line says why
  const safeLine = what => `Your special was coming up, so the ${what} missed you`;
  // the selector waits through a big attack (Art via Gid, 3 Dec 2026): the face-off, the charge and the laser, from
  // 1.5 s before one starts until 0.8 s after it lands
  function bigSoon() {
    if (!st || st.defeatedAt) return false;
    if (foE) return true;
    const t = now();
    return R.eventsAt(st, t + 1500, 1000).some(e => (e.type === 'faceoff' || e.type === 'charge' || (e.type === 'slam' && e.kind === 'laser'))
      && t <= (e.hit || e.end) + (grace[e.id] || 0) + 800);
  }
  const STREAK_N = 6, STREAK_MS = 4500, STAGGER_CD = 8000, CRITS = 3, JAM_MS = 5000, ACTIVE_MS = 20000, LOCK_MS = 1200;
  const DMG_MILESTONES = [0.001, 0.0025, 0.005, 0.01, 0.02, 0.05];
  const BLOCK_MILESTONES = [1, 5, 10, 25, 50];

  let el, scene, offs = [], timers = [], keys = null;
  // the raid's shield (Art, 27 Nov 2026): each raider locks their own segment with their block words,
  // then covers teammates who haven't locked theirs; every segment locked is a full team block
  let coveredMe = {}, myCovers = {};
  let st = null;
  let stack = [], hist = [], typed = '', target = null, clean = true, combo = 0, best = 0;
  // Gid, 27 Nov 2026: one line of words and nothing else to type. A block, a dodge, a packet, a bug,
  // a squad call or an earned spell turns the next free words of your line into its own words, tagged
  // (tags[i] goes with stack[i]); typing them in order does the thing. A tag whose moment has passed
  // just drops off and the word counts as a normal hit, so nothing vanishes under you.
  let tags = [], inLine = new Set(), runs = {}, assistN = {};
  // Gid, 27 Nov 2026 (after playing it): specials only take over words past the middle line
  // (WordFlow.far), never the ones you're about to type. To make that reachable, attacks on the shared
  // clock are seen coming: their words go into the line early (soon), and words typed before the
  // attack opens wait armed and fire the moment it does
  let soon = [], soonAt = 0, armed = new Map(), liveCps = 0, lastWordAt = 0, spared = new Set();
  let sess = null, recorded = false, feed = [], others = [], lastOther = 0, lastNum = 0, lastStage = -1, lastPhase = -1;
  let mech = [], mechKey = '', sent = new Set(), done = new Set(), mine = new Set(), warned = {};
  let wordTimes = [], staggerAt = 0, critLeft = 0, jamUntil = 0, lockUntil = 0, lastKeyAt = 0, weakWas = false, shieldWas = false;
  let tipQ = [], tipUntil = 0, seenTips = new Set(), miles = new Set(), downTimer = 0, feedDirty = false;
  let labels = new Map(), misses = [], gone = new Map();
  // the combat layer: this player's combo and spells, the sounds, the word stack's source
  let squad = null, squadOffs = [], tier = 3;
  // cps: your letters a second, for the counter phrase's window; setN words make one set, about 4 s of typing
  let cps = 3, setN = 6, setCount = 0, threatOn = false, threatId = null, threatAt = 0, boomWant = false, livesKey = '', livesHp = -1;
  let me = null, cSnd = null, words = null, spellT = [], wordT0 = 0, grace = {}, frostMs = 0, castDmg = {}, avoid = new Set(), comboShown = false;
  const STACK_DIFF = [[1, 4], [2, 4], [2, 5], [3, 5], [3, 6]];
  // word effects (js/app/combat/wordfx.js): which ones each phase leans to, and the attacks that bring
  // their own (effect, words). Memory leak makes words vanish; the code rain scrambles them.
  const FX_MOOD = [{}, { crossed: 3, flicker: 2 }, { vanish: 4, fog: 2 }, { scramble: 3, redacted: 2 }, { flicker: 3, redacted: 3, scramble: 2 }];
  const FX_MOVE = { scan: ['fog', 3], rain: ['scramble', 3], grab: ['vanish', 2], quake: ['drift', 3], laser: ['flicker', 3], charge: ['redacted', 2] };
  let wfx = null;
  // a small +% over the word line when an effect word lands clean
  function fxPop(k) {
    const box = q('queue'); if (!box) return;
    const b = document.createElement('b'); b.className = 'wfx-pop'; b.textContent = `+${Math.round((k - 1) * 100)}%`;
    box.append(b); setTimeout(() => b.remove(), 900);
  }
  const cSfx = (n, a) => { if (cSnd) cSnd.play(n, a); };
  const tr = (...a) => { if (window._wbLog) window._wbLog.push([Math.round(now() % 1e6), ...a]); };
  const later = (ms, fn) => { const id = setTimeout(() => { spellT = spellT.filter(x => x !== id); fn(); }, ms); spellT.push(id); };

  const q = k => el && el.querySelector(`[data-k="${k}"]`);
  const fmt = UI.fmt, esc = UI.esc;
  const pct = (a, b) => b ? (100 * a / b) : 0;
  const share = (a, b) => { const p = pct(a, b); return p > 0 && p < 0.01 ? '<0.01%' : (p > 0 && p < 1 ? p.toFixed(2) : p.toFixed(1)) + '%'; };
  const now = () => WorldBossNet.now();
  const active = () => now() - lastKeyAt < ACTIVE_MS;
  const sfx = (n, a) => A.play(n, a);

  function newSession() {
    sess = { keys: 0, good: 0, letters: 0, words: 0, missed: 0, first: 0, last: 0, active: 0, blocks: 0, fails: 0, returns: 0, adds: 0, dmg: 0, casts: 0, spells: [], covers: 0, at: performance.now() };
    recorded = false;
  }
  // ---------- the squad (js/app/boss-squad.js) ----------
  // your typing speed sets the size of your block and dodge words and of the word stack
  function myWpm() { try { const s = WPM.stats(); return s.avgWpm || 35; } catch (e) { return 35; } }
  const DODGE = [[2, 4], [3, 5], [4, 6], [5, 7]];
  function makeSquad() {
    squadOffs.forEach(f => f()); squadOffs = [];
    if (squad) squad.destroy();
    squad = null;
    if (!window.BossSquad) return;
    const d = WorldBossNet.demo();
    tier = R.tierOf(myWpm());
    cps = Math.max(1.5, myWpm() * 5 / 60);
    setN = Math.max(4, Math.min(14, Math.round(myWpm() / 60 * 4)));
    const div = window.Ops && Ops.division();
    squad = BossSquad.create({
      now, demo: d, raiders: d && d.raiders ? d.raiders() : [],
      me: { name: WPM.profile().name, division: div ? div.id : null, recruit: !!(window.Ops && Ops.clearance().i === 0) },
      dodgeWord: () => TT.wordOfLength(...DODGE[tier]),
      hold: (a, b) => !!(st && R.faceoffsNear(st, a).some(f => f.start < b && f.end > a)),
      reach: () => reachMs(),
    });
    if (words && tier < 3) words.set({ maxLen: [5, 6, 7][tier] });
    // the squad mates stand beside you in the scene, each with a look of their own
    const opId = m => (m.you ? 'you' : m.demoId || m.id);
    if (scene && window.Operator) scene.crew(squad.members().filter(m => !m.you).map(m => ({ id: opId(m), preset: Operator.random(m.name) })));
    const name = m => (m.you ? 'you' : m.name);
    squadOffs.push(
      squad.on('lock', e => { if (scene && !(st && st.defeatedAt)) scene.lock(opId(e.who), e.until - now()); if (!el || (st && st.defeatedAt)) return; if (e.who.you) { sfx('warn'); pop('LOCKED ON', 'red'); pushFeed({ text: `${NAME} is aiming at you. Type the dodge word`, cls: 'alert' }); } }),
      squad.on('dodge', e => { if (scene) scene.act(opId(e.who), 'dodge'); if (!el || !e.who.you) return; sfx('blockOk'); pop('DODGED', 'cyan'); }),
      squad.on('covered', e => { if (scene) scene.act(opId(e.who), 'covered', opId(e.by)); if (!el) return; if (e.by.you) { sfx('blockOk'); pop('COVERED', 'cyan'); } pushFeed({ text: `${e.by.you ? 'You' : e.by.name} covered ${name(e.who)}`, cls: e.by.you || e.who.you ? 'you' : '' }); }),
      squad.on('hit', e => {
        if (scene) scene.act(opId(e.who), 'hit');
        if (!el || !e.who.you) return;
        if (e.dmg >= 12) smear();
        if (e.shielded) pushFeed({ text: 'Recruit shield: you stay up at 1 integrity until CL-02', cls: 'you' });
      }),
      squad.on('down', e => { if (scene) scene.act(opId(e.who), 'down'); if (!el) return; pushFeed({ text: e.who.you ? "You're down. Each word you type brings you back a second sooner" : `${e.who.name} is down. Type ${e.who.handle} to revive them`, cls: 'alert' }); if (e.who.you) { sfx('blockFail'); typed = ''; target = null; renderQueue(); } }),
      squad.on('revive', e => { if (scene) { scene.act(opId(e.who), 'up'); if (e.by) scene.act(opId(e.by), 'revive'); } if (!el) return; if (e.by && e.by.you) { sfx('blockOk'); pop('REVIVED', 'green'); } pushFeed({ text: `${e.by.you ? 'You' : e.by.name} revived ${name(e.who)}`, cls: e.by.you || e.who.you ? 'you' : '' }); }),
      squad.on('up', e => { if (scene) scene.act(opId(e.who), 'up'); if (el && e.who.you) pushFeed({ text: "You're back up", cls: 'you' }); }),
      squad.on('heal', e => { if (scene) scene.act(opId(e.by), 'heal'); if (!el) return; if (e.by.you) pop(`+${e.amount}`, 'green'); else if (e.who.you) pushFeed({ text: `${e.by.name} healed you for ${e.amount}`, cls: 'you' }); }),
    );
    squadOffs.push(squad.on('hit', e => batHit(e)));   // battery: a hit on your bot costs charge
  }

  function resetFight() {
    coveredMe = {}; myCovers = {}; tags = []; inLine = new Set(); runs = {}; assistN = {};
    newSession();
    feed = []; hist = []; trace = []; typed = ''; target = null; combo = 0; best = 0; clean = true; lastStage = -1; lastPhase = -1;
    flow = null; foE = null; foSaved = null; foShown = null; foPow = 0; if (foHud) foHud.hide();
    mech = []; mechKey = ''; sent = new Set(); done = new Set(); mine = new Set(); warned = {};
    soon = []; soonAt = 0; armed = new Map(); liveCps = 0; lastWordAt = 0; spared = new Set();
    setCount = 0; threatOn = false; threatId = null; boomWant = false; livesKey = ''; livesHp = -1;
    wordTimes = []; staggerAt = 0; critLeft = 0; jamUntil = 0; lockUntil = 0; weakWas = false; shieldWas = false; miles = new Set();
    spellT.forEach(clearTimeout); spellT = []; grace = {}; frostMs = 0; castDmg = {}; avoid = new Set(); comboShown = false;
    if (me) me.reset();
    makeSquad();
  }

  // The cover Art designed: the boss and your operator before the fight starts.
  // Join (or Enter) builds the fight in the same root.
  // #/boss/training is the training raid for new operators (Gid, 25 Nov 2026): a weak Syntax Error
  // with three slow squadmates and the first three phases, every tip shown as its part of the
  // fight comes up, and a division suggestion at the end (WorldBossNet.Training).
  let started = false, coverOff = null, training = false;
  const NPH = () => (training ? 3 : R.PHASES.length);
  function mount(root, params) {
    TT.useWeaponSound();
    el = root; started = false;
    training = !!(params && params[0] === 'training');
    WorldBossNet.use(training ? WorldBossNet.Training : WorldBossNet.LocalDemo);
    R = window.WorldBossRules; B = R.BOSS; A = window.BossAudio; NAME = B.name;
    const fmt0 = n => n.toLocaleString('en-US');
    if (training) { cover(true); return; }
    cover(false);
  }
  function cover(tr) {
    const fmt0 = n => n.toLocaleString('en-US');
    el.innerHTML = `
      <section class="wb-cover" aria-labelledby="wb-cover-h">
        <div class="wb-cover-art" aria-hidden="true">
          <img class="wb-cover-boss" src="assets/boss/syntax-error.webp" alt="" width="724" height="900" decoding="async">
          <img class="wb-cover-op" src="assets/boss/operator-back.webp" alt="" width="486" height="900" decoding="async">
        </div>
        <div class="wb-cover-text">
          <small>${tr ? 'Training raid' : 'World boss'}</small>
          <h1 id="wb-cover-h">${esc(NAME)}</h1>
          <p>${tr ? `A short practice fight against a weaker ${esc(NAME)} with three squadmates. Tips explain each attack as it comes. At the end you get a division suggested from how you typed.`
            : 'Everyone online fights this boss together. Each word you type deals one damage per letter and the red words block its attacks.'}</p>
          <dl>
            <div><dt>HP</dt><dd>${fmt0(tr ? 3000 : B.maxHp)}</dd></div>
            <div><dt>Phases</dt><dd>${NPH()}</dd></div>
          </dl>
          <ol class="wb-cover-phases">${R.PHASES.slice(0, NPH()).map(ph => `<li>${esc(ph.name)}</li>`).join('')}</ol>
          ${tr ? '' : '<div class="wb-bat" data-k="bat"></div>'}
          <div class="wb-cover-live" data-k="clive" hidden>
            <span class="wb-cover-tag">Raid in progress</span>
            <span class="wb-cover-ph" data-k="cph"></span>
            <i class="wb-cover-hp"><i data-k="chp"></i></i>
            <span class="wb-cover-n" data-k="cn"></span>
          </div>
          <button class="btn" type="button" data-k="join">${tr ? 'Start training' : 'Join the raid'} <kbd>Enter</kbd></button>
          ${tr ? '<a class="wb-cover-alt" href="#/boss">Skip to the real raid</a>' : '<a class="wb-cover-alt" href="#/boss/training">First time? Try the training raid</a>'}
        </div>
      </section>`;
    const go = () => { if (started || !el || !batCanJoin()) return; coverOff(); if (window.Typemaster) Typemaster.hide(); A.unlock(); begin(); };   // battery: a bot under repair can't join
    const key = e => { if (e.key === 'Enter' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); go(); } };
    const btn = el.querySelector('[data-k="join"]');
    btn.addEventListener('click', go);
    document.addEventListener('keydown', key);
    coverOff = () => document.removeEventListener('keydown', key);
    if (matchMedia('(pointer: fine)').matches) btn.focus({ preventScroll: true });
    if (!tr) batCoverWire();   // battery: the raid bot, its cell and the switcher
    // the training cover, the first time: Art, the Typemaster, on what the boss is and what to type first (js/app/typemaster.js)
    let tmOff = true;
    try { tmOff = !tr || !!localStorage.getItem('wpm-tm-boss'); } catch (e) {}
    if (!tmOff && window.Lazy) {
      const cov = el.querySelector('.wb-cover');
      Lazy.need('typemaster').then(() => { if (cov.isConnected && !started) Typemaster.show('boss', [
        { text: `That's ${NAME}, the biggest corruption in Keyspace. It's too big for any one typist to repair and that's why CTRL sends every operator it has against it.`, anim: 'idle', once: 'cast' },
        { text: "When it winds up an attack, a word in your line lights up red. Type it before the timer runs out and your bot blocks the hit.", anim: 'proud' },
      ], { hold: 30000, phoneTop: true }); }).catch(() => {});
    }
    // the arena's files load while the cover is up, so Enter goes straight in
    if (window.Lazy && !(window.TypeOpts && TypeOpts.get('display') === 'terminal')) {
      Lazy.need('boss').catch(() => {});
      // the squad line-up's operators (js/app/lineup.js) load now too, so it can play when you join
      Lazy.need('lineup').then(() => Lineup.warm(Lineup.crowd)).catch(() => {});
    }
    // Art's attack state: when a fight is already running, the cover shows it live
    if (!tr) WorldBossNet.peek().then(p => {
      if (!el || started || !p || p.defeatedAt || p.hp >= p.maxHp) return;
      const cov = el.querySelector('.wb-cover'); if (!cov) return;
      cov.classList.add('live');
      q('clive').hidden = false;
      q('cph').textContent = `Phase ${p.phase + 1} of ${R.PHASES.length}: ${R.PHASES[p.phase].name}`;
      q('chp').style.width = (100 * p.hp / p.maxHp).toFixed(1) + '%';
      q('cn').textContent = `${fmt0(Math.ceil(p.hp))} HP left, ${p.raiders} operators fighting`;
    }).catch(() => {});
  }

  function begin() {
    started = true;
    TIPS = tipsFor(NAME);
    if (window.Combat && Combat.create) {
      // CTRL division perks count here (js/app/ops.js); duels never pass them
      // combo 10, 25, 50, 75 and 100 open the specials selector (Gid, 30 Nov 2026; COMBAT.md "Specials")
      me = Combat.create({ select: true, rule: Combat.myRule ? Combat.myRule() : 'strict', soft: Combat.ruleSoft ? Combat.ruleSoft('boss', Combat.myRule()) : 1, perks: window.Ops ? Ops.perks() : null, targetHp: () => (st && st.maxHp ? st.hp / st.maxHp : null),
        hitBreak: Combat.myHitBreak ? Combat.myHitBreak() : true, holdSelect: () => bigSoon() });
      cSnd = Combat.Audio.create({ ctx: () => A.out().ac, out: () => A.out().bus, on: () => A.on });
      wireCombat();
      wireSpecials();
    }
    // your own words come from the word lists in the typing options (Basic 200 unless you turn more on)
    words = window.WordBank ? (window.TypeOpts ? TypeOpts.stream('boss', { difficulty: STACK_DIFF[0] }) : WordBank.stream({ theme: 'mix', difficulty: STACK_DIFF[0] })) : null;
    wfx = window.WordFX ? WordFX.create({ busy: i => !!tags[i] }) : null;
    if (wfx) wfx.mood(FX_MOOD[0]);
    resetFight();
    try { seenTips = new Set(training ? [] : JSON.parse(localStorage.getItem('wpm-boss-tips') || '[]')); } catch (e) { seenTips = new Set(); }
    stack = moreWords(80); tags = []; inLine = new Set(); runs = {}; assistN = {};
    // One centred column: HP, the arena, the attack slots, the word stack and a slim
    // strip with your numbers. The scoreboard, the live feed and the rest of your
    // stats sit in a drawer that Tab or the Scoreboard button opens.
    el.innerHTML = `
      <div class="wb" data-k="wb">
        <section class="boss-hpbox" aria-label="Boss HP" data-k="hpbox">
          <div class="wb-hp-row">
            <h1 class="wb-name">${esc(NAME)}</h1>
            <span class="boss-state" data-k="state"></span>
            <span class="wb-phase" data-k="phase"></span>
            <span class="wb-hpnum"><b data-k="hp">0</b><span class="wb-left"><span data-k="left">0%</span> left</span></span>
          </div>
          <div class="boss-bar" role="meter" aria-label="Boss HP" aria-valuemin="0" aria-valuemax="${B.maxHp}" data-k="meter">
            <i class="lag" data-k="lag"></i><i data-k="fill"></i><em class="wb-shieldbar" data-k="sbar" hidden></em>
            ${R.PHASES.slice(1, NPH()).map(ph => `<s style="left:${ph.at * 100}%"></s>`).join('')}
          </div>
          <div class="wb-team" data-k="team" title="Blocks, packets sent back and bugs deleted fill it. 50: boss attacks do half damage to operators. 75: every hit x1.2. 100: root access, x1.5 hits through the firewall for 10 s.">
            <span class="wb-team-l">Team firewall</span>
            <span class="wb-team-bar" role="meter" aria-label="Team firewall" aria-valuemin="0" aria-valuemax="100" data-k="tmeter"><i data-k="tfill"></i><s style="left:50%"></s><s style="left:75%"></s></span>
            <span class="wb-team-n" data-k="tnum">0%</span>
            <span class="wb-team-b" data-k="tbuff"></span>
          </div>
        </section>
        <section class="boss-stage" data-k="stage" aria-label="The boss">
          <div class="kb-loading" data-k="loading">Loading</div>
          <div class="wb-tint" data-k="tint" aria-hidden="true"></div>
          <div class="wb-shieldbar" data-k="shield" hidden><span class="wd-cells" data-k="dcells"></span><b data-k="dcount"></b></div>
          <div class="wb-smear" data-k="smear" aria-hidden="true"></div>
          <div class="wb-break" data-k="brk" hidden><span>Break the charge</span><div class="wb-break-bar"><i data-k="brkfill"></i></div><b data-k="brkt"></b></div>
          <div class="wb-lbox" data-k="lbox" aria-hidden="true"></div>
          <div class="wb-lives" data-k="lives" role="img" aria-label="Integrity"></div>
          <div class="wb-hbat" data-k="hbat" role="img" hidden></div>
          <div class="wb-labels" data-k="labels" aria-hidden="true"></div>
          <div class="wb-ntags" data-k="ntags" aria-hidden="true"></div>
          <ol class="wb-cards" data-k="cards" aria-label="Raid feed"></ol>
          <div class="dmg-layer" data-k="nums" aria-hidden="true"></div>
          <div class="wb-status">
            <span class="wb-flag shield" data-k="shield" hidden></span>
            <span class="wb-flag weak" data-k="weak" hidden></span>
            <span class="wb-me" data-k="mestat"></span>
          </div>
          <ol class="wb-mini" data-k="mini" aria-label="Top raiders"></ol>
          <div class="wb-combo" data-k="cbox" data-t="0" hidden aria-live="off">
            <b data-k="cnum">0</b>
            <span class="wb-combo-l"><span data-k="cmult">Combo</span><em data-k="ctier">Bolt</em></span>
            <i class="wb-cbar"><i data-k="cbar"></i><small data-k="cnext"></small></i>
          </div>
          <div class="wb-level" data-k="level" hidden aria-live="polite"></div>
          <p class="wb-tip" data-k="tip" aria-live="polite"></p>
          <div class="wb-pop" data-k="pop" aria-hidden="true"></div>
          <div class="wb-banner" data-k="banner" hidden></div>
          <div class="boss-down" data-k="down" hidden></div>
          <div class="wb-youdown" data-k="youdown" hidden></div>
        </section>
        <section class="boss-type" aria-label="Your word stack">
          <div class="wb-mech" data-k="mechrow"><div class="wb-chips" data-k="chips"></div></div>

          <div class="typebox boss-words" data-k="box" tabindex="-1">
            <div class="boss-queue" data-k="queue"></div>
            <div class="focus-note"><span class="fn-key">Click here or press any key to type</span><span class="fn-tap">Tap here to type</span></div>
          </div>
          <div class="wb-gauge" data-k="track"></div>
          <div class="wb-over" data-k="over"><button class="btn" type="button" data-k="again">${training ? 'Train again' : 'New demo boss'}</button>${training ? '<a class="btn out" href="#/boss">Join the real raid</a>' : ''}</div>
        </section>
        <section class="wb-squad" data-k="squad" aria-label="Your squad"></section>
        <div class="wb-strip">
          <span class="wb-stat mine"><b data-k="s-dmg">0</b> damage</span>
          <span class="wb-stat"><b data-k="s-rank">-</b><span data-k="s-of"></span></span>
          <span class="wb-stat"><b data-k="s-wpm">0</b> wpm</span>
          <span class="wb-stat"><b data-k="s-blocks">0</b> blocked</span>
          <button class="wb-boardbtn" type="button" data-k="boardbtn" aria-expanded="false" aria-controls="wb-drawer">Scoreboard <kbd>Tab</kbd></button>
          <button class="wb-boardbtn wb-howbtn" type="button" data-k="howbtn" aria-controls="wb-guide">How to play</button>
        </div>
        <p class="wb-demo" data-k="demo">The other raiders are bots until the server is live.
          <span class="wb-skip" data-k="skip"${window.Dev && Dev.on() ? '' : ' hidden'}>Skip to phase ${[2, 3, 4, 5].map(n => `<button type="button" data-p="${n - 1}">${n}</button>`).join('')}</span></p>
      </div>
      <aside class="wb-drawer" id="wb-drawer" data-k="drawer" aria-label="Scoreboard" inert>
        <div class="wb-dhead">
          <h2>Scoreboard</h2><span data-k="count"></span>
          <button class="wb-x" type="button" data-k="close" aria-label="Close the scoreboard"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 2l8 8M10 2l-8 8"/></svg></button>
        </div>
        <section class="boss-you">
          <h3>You</h3>
          <div class="wb-you">
            <div><span>Damage</span><b class="green" data-k="mydmg">0</b></div>
            <div><span>Rank</span><b data-k="rank">-</b></div>
            <div><span>wpm</span><b data-k="wpm">0</b></div>
            <div><span>Accuracy</span><b data-k="acc">100%</b></div>
            <div><span>Combo</span><b data-k="combo">0</b></div>
            <div><span>Best combo</span><b data-k="best">0</b></div>
            <div><span>Blocks</span><b data-k="blocks">0</b></div>
            <div><span>Packets sent back</span><b data-k="returns">0</b></div>
            <div><span>Bugs deleted</span><b data-k="adds">0</b></div>
          </div>
        </section>
        <section>
          <h3>Damage</h3>
          <table class="boss-board"><thead><tr><th>#</th><th>Operator</th><th class="r">Damage</th><th class="r">Blocks</th><th class="r">Share</th></tr></thead><tbody data-k="board"></tbody></table>
        </section>
        <section class="wb-chat" data-k="chat">
          <div class="wb-chat-tabs" role="tablist" aria-label="Chat">
            <button type="button" role="tab" data-tab="global" aria-selected="true">Global<i data-k="u-global"></i></button>
            <button type="button" role="tab" data-tab="team" aria-selected="false">Team<i data-k="u-team"></i></button>
            <button type="button" role="tab" data-tab="system" aria-selected="false">System</button>
          </div>
          <ol class="wb-chat-log" data-k="clog" aria-live="polite"></ol>
          <ol class="boss-feed" data-k="feed" hidden></ol>
          <form class="wb-chat-say" data-k="say">
            <input data-k="sayin" maxlength="140" autocomplete="off" spellcheck="false" placeholder="Say something to the raid" aria-label="Chat message">
            <button class="btn out" type="submit">Send</button>
          </form>
          <p class="wb-chat-why" data-k="saywhy" aria-live="polite"></p>
        </section>
      </aside>`;

    renderQueue();
    tip('start');
    mountView();

    offs.push(WorldBossNet.onState(onState));
    offs.push(WorldBossNet.onHit(onHit));
    offs.push(WorldBossNet.onEvent(onEvent));
    const joined = WorldBossNet.connect({ id: 'you', name: WPM.profile().name }).then(s => { makeSquad(); onState(s, true); return s; });

    q('skip').addEventListener('click', e => {
      const b = e.target.closest('button[data-p]');
      const d = WorldBossNet.demo();
      if (b && d) { d.jumpTo(+b.dataset.p); if (keys) keys.focus(); }
    });
    q('again').addEventListener('click', again);
    q('boardbtn').addEventListener('click', () => { drawer(); if (keys) keys.focus(); });
    el.insertAdjacentHTML('beforeend', guideHtml());
    q('howbtn').addEventListener('click', () => guide());
    q('guidex').addEventListener('click', () => guide(false));
    guide(innerWidth >= 1600 && !termOn() && TT.store.get('wpm-wb-guide') !== 'closed', true);   // Terminal mode fills the width
    // leaving mid-fight asks first, Esc opens the menu, and ending shows the result (js/app/game-guard.js)
    GameGuard.start({
      name: training ? 'training' : 'raid',
      live: () => !!(started && sess && sess.keys > 0 && !(st && st.defeatedAt)),
      esc: () => !q('drawer').classList.contains('open'),
      guide: () => guide(true),
      end: () => { const r = record(false, false, true); return summary(r); },
      after: () => Router.reload(),
    });
    wireChat();
    q('close').addEventListener('click', () => { drawer(false); if (keys) keys.focus(); });
    q('drawer').addEventListener('keydown', e => { if (e.key === 'Escape') { drawer(false); if (keys) keys.focus(); } });

    const box = q('box');
    keys = TT.captureKeys(box, {
      label: 'Type the words to attack the boss. Tab opens the scoreboard.',
      onChar, onBack,
      onKey(k) {
        if (k === 'Enter') submit();
        else if (k === 'Tab') drawer();
        else if (k === 'Escape') drawer(false);
      },
    });
    if (matchMedia('(pointer: fine)').matches) keys.focus();
    lineup(joined, () => countdown());
    const forward = e => {
      A.unlock();
      const a = document.activeElement;
      if (a && a !== document.body && a.id !== 'view') return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return;
      e.preventDefault();
      keys.focus();
      // the stack can't take focus (hidden at the end of a fight): sending the key on would come back here
      if (document.activeElement !== keys.el) return;
      keys.el.dispatchEvent(new KeyboardEvent('keydown', { key: e.key, bubbles: true, cancelable: true }));
    };
    document.addEventListener('keydown', forward);
    offs.push(() => document.removeEventListener('keydown', forward));
    const unlock = () => A.unlock();
    el.addEventListener('pointerdown', unlock);
    const snd = e => { A.setOn(!!(e.detail && e.detail.on)); if (st && !st.defeatedAt && e.detail.on) A.phase(st.phase); };
    addEventListener('wpm-sound', snd);
    offs.push(() => removeEventListener('wpm-sound', snd));
    A.setOn(TT.soundOn());
    const leave = () => { record(!!(st && st.defeatedAt)); payOwed(); };
    addEventListener('pagehide', leave);
    offs.push(() => removeEventListener('pagehide', leave));
    if (window.TypeOpts) offs.push(TypeOpts.on(id => { if (id === 'display' || id === 'reset') swapView(); }));
    timers.push(setInterval(paintFeed, 300));
    timers.push(setInterval(tick, 100));
    debugHook();
    batBegin(); batHook();   // battery
  }

  // ---------- the view: the 3D arena (boss3d.js) or Terminal mode (term-boss.js) ----------
  // Display mode in the typing options (Art, 1 Dec 2026). Both take the same calls; the fight never
  // knows which one is drawing it. A view whose files haven't loaded yet loads them first.
  const termOn = () => !!(window.TypeOpts && TypeOpts.get('display') === 'terminal');
  function mountView() {
    const term = termOn(), S = term ? window.TermScene : window.BossScene;
    if (!S) { Lazy.need(term ? 'term' : 'boss').then(() => { if (el && started && !scene) mountView(); }).catch(() => {}); return; }
    scene = S.mount(q('stage'), { onImpact, onFrame: placeLabels, onBoom: boom, bossId: 'syntax', peek: termPeek, hold: () => lining,
      onMenace: k => { if (k === 'stomp') sfx('stomp'); else if (k !== 'lean' && k !== 'taunt') sfx('swipe'); },
      onSfx: (n, a) => sfx(n, a),
      onGuard: kind => cSfx(kind === 'dodge' ? 'whiff' : 'parry') });
    scene.ready.then(ok => { const l = q('loading'); if (ok && l) l.remove(); })
      .catch(() => { const l = q('loading'); if (l) l.textContent = "The boss can't load without an internet connection."; });
    syncView();
  }
  // F2 (js/typeopts.js) or the typing options switch the view mid-fight: the old one goes, the new one is
  // told where the fight is (HP, phase, firewall, kernel, squad), and the fight never stops
  function swapView() {
    if (!el || !started) return;
    if (scene && !!scene.terminal === termOn()) return;
    if (scene) { scene.dispose(); scene = null; }
    for (const n of labels.values()) n.style.visibility = 'hidden';
    mountView();
  }
  function syncView() {
    if (!scene || !st) return;
    scene.setPhase(st.phase || 0, true);
    scene.setFrac(st.hp / st.maxHp, true);
    scene.setShield(st.shield ? st.shield.hp / st.shield.max : null);
    scene.setWeak(weakWas);
    if (squad && window.Operator) scene.crew(squad.members().filter(m => !m.you).map(m => ({ id: m.demoId || m.id, preset: Operator.random(m.name) })));
    if (st.defeatedAt) scene.defeat(true);
  }
  // what Terminal mode reads to fill its panels (read only, 4 times a second)
  function termPeek() {
    if (!el) return null;
    const min = sess ? sess.active / 60000 : 0;
    return {
      st, feed, mech, now: now(), name: NAME, nph: NPH(), phases: R.PHASES, attackName: R.ATTACK_NAME, team: st && st.team,
      squad: squad ? squad.members() : null, combat: me ? me.state() : null,
      next: st && !st.defeatedAt && !mech.length && !st.brk ? R.nextEventAt(st, now()) - now() : null,
      wpm: min > 0.05 ? Math.round(((sess.letters + sess.words) / 5) / min) : 0,
      acc: sess && sess.keys ? Math.round(100 * sess.good / sess.keys) : 100,
      bat: batId && BAT() ? BAT().pct(BAT().info(batId)) : null,
    };
  }

  // ---------- the squad line-up before the countdown (js/app/lineup.js, Gid 4 Dec 2026) ----------
  // Your squad's operators in a row with their bots, then a push in on yours and a cut to the arena. Only when their
  // models loaded behind the cover, once per raid per visit, never in Terminal mode; keys wait through it as they do
  // through the count, and the arena's opening shot waits for it.
  let lining = false;
  function lineup(joined, go) {
    const L = window.Lineup;
    if (!L || termOn() || !L.allowed() || !window.Operator || !window.BotKit) { go(); return; }
    lining = true;
    const done = () => { lining = false; if (el) go(); };
    Promise.race([joined, new Promise(r => setTimeout(r, 400))]).then(s => {
      if (!el) return;
      const ops = squad ? squad.members().slice(0, 4).map(m => ({
        you: !!m.you, name: m.name,
        preset: m.you ? Operator.mine() : Operator.random(m.name),
        bot: m.you ? BotKit.mine(window.Battery && Battery.raidBotId ? Battery.raidBotId() : undefined) : BotKit.random(m.demoId || m.id),
      })) : [];
      if (!s || !ops.length || !L.ready(ops.map(o => o.preset)) || !L.once('boss:' + (training ? 'training' + Date.now() : s.bossId))) { done(); return; }
      L.squad(q('stage'), ops).then(done);
    }).catch(done);
  }

  // ---------- the 3-second countdown after Join ----------
  // Keys wait until it ends; attacks can't hurt you either, since they only land on an active typist.
  let readyAt = 0;
  function countdown(onGo) {
    readyAt = Math.max(readyAt, performance.now() + 3000);
    if (onGo) timers.push(setTimeout(() => { if (el) onGo(); }, 2550));
    const stage = q('stage'); if (!stage) return;
    const c = document.createElement('div');
    c.className = 'wb-count'; c.setAttribute('aria-live', 'assertive');
    stage.append(c);
    let n = 3;
    const step = () => {
      if (!el || !c.isConnected) return;
      c.textContent = n > 0 ? String(n) : 'GO';
      c.classList.remove('tick'); void c.offsetWidth; c.classList.add('tick');
      sfx(n > 0 ? 'warn' : 'shieldBreak');
      if (n-- > 0) timers.push(setTimeout(step, 1000));
      else timers.push(setTimeout(() => c.remove(), 650));
    };
    step();
  }
  const counting = () => lining || performance.now() < readyAt;

  // ---------- typing ----------
  // A word goes to the first attack slot it matches, otherwise to the stack.
  function wordOf(t) { return t && t.kind ? t.word : stack[0]; }
  // the spells on offer, as typing targets
  function spellTargets() {
    const o = me && me.offer();
    if (!o) return [];
    return o.spells.map(id => { const sp = Combat.spell(id); return { kind: 'spell', id: 'spell:' + id, word: sp.word, spell: sp, due: o.until, total: o.until - o.at }; });
  }
  // A special word (attack, packet, bug or spell) that leaves while you're typing it stays your
  // target as long as your letters still match it, so finishing it isn't counted as typos; the
  // space then clears it as TOO LATE without spending the stack word or the combo.
  function retarget() { target = { stack: true }; }
  function onChar(ch) {
    if (!st || st.defeatedAt || counting() || teamOn) return;
    if (batKey()) return;   // battery: resets the idle clock; nothing to type once your bot is out
    const t = performance.now();
    lastKeyAt = now();
    if (now() < lockUntil) return;
    if (!sess.first) sess.first = t;
    else if (t - sess.last < 5000) sess.active += t - sess.last;
    sess.last = t;
    if (ch === ' ') { if (typed) submit(); return; }
    sess.keys++;
    if (!typed) wordT0 = t;
    typed += ch;
    retarget();
    const w = stack[0];
    const good = typed.length <= w.length && ch === w[typed.length - 1];
    if (good) sess.good++;
    else clean = false;
    if (me) me.key(good);
    TT.click(false);
    renderQueue();
  }
  function onBack(whole) {
    if (teamOn) return;
    if (batKey()) return;   // battery
    if (!typed) return;
    typed = whole ? '' : typed.slice(0, -1);
    if (!typed) target = null; else retarget();
    renderQueue();
    paintChips(true);
  }
  function submit() {
    if (!typed || !st || st.defeatedAt || batOut) return;
    if (foSaved && tags[0] && tags[0].kind === 'resist') { foSubmit(); return; }
    sess.keys++;                      // the space
    const t = now();
    syncTags();
    const word = stack.shift(), tag = tags.shift() || null;
    // the combo rule from the typing options: under Forgiving a word sent right is clean
    const ok = typed === word, wasClean = window.TypeOpts ? TypeOpts.clean(clean, ok) : clean;
    // a word with an effect on it (js/app/combat/wordfx.js) typed clean hits harder
    const fx = wfx ? wfx.shift() : null, fxK = wfx && ok ? wfx.bonus(fx, wasClean) : 1;
    if (tag) { tagged(word, tag, ok, wasClean, t, fxK); after(word, ok, tag.kind); return; }
    if (ok && squad && squad.down()) {
      // down: clean words bring you back sooner and deal no damage
      sess.good++; sess.letters += word.length; sess.words++;
      if (wasClean) squad.cleanWord();
      TT.click(true);
    } else if (ok) {
      hitWord(word, wasClean, t, fxK);
    } else {
      sess.missed++;
      if (me) me.miss('wrong'); else combo = 0;
      misses.push({ typed, word });
    }
    after(word, ok, null);
  }
  // ---------- the beam face-off (WorldBossRules.FACEOFF, Gid 28 Nov 2026) ----------
  // The boss breaks off and charges; through the charge and the clash your word line becomes the resistance
  // words (the same twelve for everyone, in order), each right one adding power to the raid's beam and each
  // wrong one taking half a word off. The power is counted and the result decided by the server
  // (WorldBossNet.sendResist, state.fo, the 'faceoff' event), so every raider sees the same clash.
  let foE = null, foHud = null, foSaved = null, foShown = null, foPow = 0, foMine = { ok: 0, bad: 0 }, foNext = 0;
  function foWords(e, n) { const out = []; for (let i = 0; i < n; i++) out.push(e.words[(foNext + i) % e.words.length]); foNext += n; return out; }
  function foTag(i) { return { kind: 'resist', src: foE.id, color: '#5ce8ff', label: i === 0 ? 'RESIST' : '', part: 0, of: 1 }; }
  // the word you're in the middle of stays at the front, so nothing changes under your fingers (Gid, 27 Nov)
  function foSwap(on) {
    const mid = typed ? stack[0] : null;
    if (on) { foSaved = { stack: stack.slice(mid ? 1 : 0), tags: tags.slice(mid ? 1 : 0) }; foNext = 0; const w = foWords(foE, 30); stack = mid ? [mid, ...w] : w; tags = stack.map((x, i) => (mid && i === 0 ? null : foTag(i - (mid ? 1 : 0)))); }
    else { stack = mid ? [mid, ...foSaved.stack] : foSaved.stack; tags = mid ? [null, ...foSaved.tags] : foSaved.tags; foSaved = null; }
    if (!mid) { typed = ''; target = null; clean = true; }
    if (wfx) wfx.clear();
    const box = q('queue'); if (box) box.innerHTML = '';
    flow = null; renderQueue();
  }
  function foSubmit() {
    const word = stack.shift(); tags.shift();
    const ok = typed === word, e = foE;
    sess.keys++;
    if (ok) { foMine.ok++; sess.good++; sess.letters += word.length; sess.words++; TT.click(true); cSfx('blip'); if (scene) { scene.act('you', 'type'); scene.faceoffPower(foPow / Math.max(1, (st.fo && st.fo.need) || 1), true); } sfx('foWord', Math.min(1.4, foPow / Math.max(1, (st.fo && st.fo.need) || 1))); }
    else { foMine.bad++; sess.missed++; misses.push({ typed, word }); TT.click(false); }
    if (e) WorldBossNet.sendResist(e.id, typed).then(r => { if (r && r.power != null && foE === e) foPow = Math.max(foPow, r.power); }).catch(() => {});
    if (flow) flow.push(word, typed, ok, 'resist');
    typed = ''; target = null; clean = true;
    if (stack.length < 16) { const more = foWords(e, 20); stack.push(...more); more.forEach(() => tags.push(foTag(1))); }
    renderQueue(); paintYou();
  }
  function foTick(t, isDown) {
    // the scene hears of it 0.6 s early, so the camera's first shot is up as the boss breaks off
    if (scene && st && !st.defeatedAt) { const soon = R.faceoffsNear(st, t).find(f => f.start > t && f.start - t < 600); if (soon) scene.event(soon, t); }
    const e = st && !st.defeatedAt ? R.faceoffAt(st, t) : null;
    if (e && foShown !== e.id) {
      foShown = e.id; foE = e; foPow = 0; foMine = { ok: 0, bad: 0 };
      if (!foHud && window.FaceoffHud) foHud = FaceoffHud.create(q('stage'));
      if (foHud) foHud.show();
      A.faceoff('start', (e.end - t) / 1000, Math.max(0, t - e.start) / 1000);
      pushFeed({ sys: true, text: `${NAME} broke off and is charging its cannon. Type the resistance words` });
    }
    if (!foE) return;
    const live = st.fo && st.fo.id === foE.id ? st.fo : null;
    if (live) foPow = live.win !== null ? live.power : Math.max(foPow, live.power);
    const need = (live && live.need) || R.resistNeed(st.raiders.length, st.phase);
    const ph = t < foE.charge ? 'gather' : t < foE.clash ? 'charge' : t < foE.resolve ? 'clash' : t < foE.end ? 'resolve' : null;
    // your line is the resistance words from the charge until it resolves
    if (!foSaved && (ph === 'charge' || ph === 'clash')) foSwap(true);
    if (foSaved && ph !== 'charge' && ph !== 'clash') foSwap(false);
    if (scene) scene.faceoffPower(foPow / need);
    const u = ph === 'charge' ? (t - foE.charge) / (foE.clash - foE.charge) : ph === 'clash' ? (t - foE.clash) / (foE.resolve - foE.clash) : ph === 'resolve' ? (t - foE.resolve) / (foE.end - foE.resolve) : 0;
    if (foHud) foHud.update({ phase: ph, u, power: foPow, need, left: (foE.clash - t) / 1000, you: foMine.ok, raiders: live ? live.raiders : 0 });
    A.faceoffSet(ph, foPow / need, u);
    if (!ph) { foE = null; if (foHud) foHud.hide(); A.faceoff('end'); }
  }
  function foResult(e) {
    if (scene) scene.faceoffResult(e.win, e.margin);
    if (foHud) foHud.result(e.win, { dmg: e.dmg, margin: e.margin });
    A.faceoff('resolve', e.win);
    const pct = Math.round(e.power / Math.max(0.1, e.need) * 100);
    if (e.win) {
      pushFeed({ text: `The raid broke ${NAME}'s beam at ${pct}% power. ${fmt(e.dmg)} damage, kernel open for ${R.WEAK_MS / 1000}s`, cls: 'shield' });
      card({ who: 'The raid', what: `broke the beam (${pct}%)`, color: '#3ee6ff' });
    } else {
      // everyone takes a hit, the way a raid attack that wasn't blocked does
      pushFeed({ text: `${NAME}'s beam overpowered the raid at ${pct}% power`, cls: 'alert' });
      const t = now(), isDown = !!(squad && squad.down()), dmg = Math.round(R.FACEOFF.LOSE_DMG * R.teamGuard(st, t));
      if (squad) squad.raidHit(dmg, t);
      if (active() && !isDown) {
        const r = me ? me.hurt('slam') : { blocked: false };
        if (r.blocked) { sfx('impact', true); pop(r.reorient ? 'SAFE' : 'BLOCKED', 'cyan'); if (r.reorient) pushFeed({ text: safeLine('beam'), cls: 'you' }); }
        else { sess.fails++; if (squad) squad.hitMe(Math.round(dmg * keptK(r)), t); flashTint(); pop('HIT', 'red'); }
      }
    }
  }
  // a word typed right: its damage, the combo and the knock-back every set of words
  function hitWord(word, clean, t, fxK = 1) {
      sess.good++;
      sess.letters += word.length;
      sess.words++;
      if (me) {
        // the combat layer sets the multiplier and the shot from the combo tier, accuracy, speed and buffs
        const w = me.word({ letters: word.length, clean, ms: performance.now() - wordT0, useCrit: critLeft <= 0 });
        const crit = critLeft > 0 ? (critLeft--, true) : w.crit;
        const col = me.status('hyper') ? '#ffb066' : me.status('root') ? '#ffc46b' : null;
        WorldBossNet.sendDamage(word.length, { crit, jam: t < jamUntil, mult: w.mult * fxK, tier: w.tier, pierce: w.pierce, color: col });
        if (fxK > 1) { wfx.addBonus(w.amount * (fxK - 1)); fxPop(fxK); }
        cSfx('blip');
        if (scene) scene.act('you', 'type');
      } else {
        combo = clean ? combo + 1 : 0;
        best = Math.max(best, combo);
        const crit = critLeft > 0;
        if (crit) critLeft--;
        WorldBossNet.sendDamage(word.length, { crit, jam: t < jamUntil });
      }
      TT.click(true);
      streak(t);
      // every set of words (about 4 s of your typing) knocks the boss back and moves it
      if (++setCount >= setN) { setCount = 0; if (scene) scene.setHit(clean ? 1 : 0.7); sfx('crit'); }
      milestone('combo', combo);
      if (combo && combo % 5 === 0) WPM.track('combo', { n: combo, mode: 'boss' });
  }
  // the common end of every word: history, the flow, a fresh line
  function after(word, ok, kind) {
    const tw = performance.now();
    if (lastWordAt && tw - lastWordAt < 4000) { const c = 1000 * (word.length + 1) / (tw - lastWordAt); liveCps = liveCps ? liveCps * 0.75 + c * 0.25 : c; }
    lastWordAt = tw;
    hist.push({ word, ok });
    if (hist.length > 3) hist.shift();
    if (flow) flow.push(word, typed, ok, kind || false);
    typed = ''; target = null; clean = true;
    if (stack.length < 40 && !foSaved) stack.push(...moreWords(60));
    tick(); renderQueue(); paintYou();
  }
  // a tagged word. A spell or a block can be a few words: each one has to be right, and the last one
  // fires it (a typo anywhere fizzles the spell or breaks the block). The rest fire on their own word.
  function tagged(word, tag, ok, wasClean, t, fxK = 1) {
    // a lit word is still one of your words: it hits like any other, then does its thing
    const hit = () => { if (squad && squad.down()) { sess.good++; if (wasClean) squad.cleanWord(); } else hitWord(word, wasClean, t, fxK); };
    const m = tag.src ? mech.find(x => x.id === tag.src) : null;
    if (tag.of > 1) {
      const r = runs[tag.src] ||= { ok: true };
      r.ok = r.ok && ok && (tag.kind !== 'spell' || wasClean);
      if (tag.part < tag.of - 1) { if (ok) hit(); else missWord(word); return; }
      delete runs[tag.src];
      ok = r.ok;
    }
    if (tag.kind === 'spell') { if (ok) hit(); else missWord(word); castSpell(tag.spell, ok && wasClean); return; }
    if (tag.kind === 'team') { if (ok) hit(); else missWord(word); if (team) { if (ok) team.typed(tag.src); else team.missed(tag.src); } return; }
    if (!ok) { missWord(word); return; }
    hit();
    if (tag.kind === 'assist') {
      if (t < tag.ev.start + R.COVER_AFTER) { armed.set(tag.src, tag); pop('COVER READY', 'cyan'); sfx('blockOk'); return; }
      assist(tag, t); return;
    }
    if (m && t < m.due) { act(m, t); return; }
    // typed before its attack opened: it waits and fires the moment the attack does
    const f = !m && soon.find(x => x.id === tag.src);
    if (f) {
      armed.set(f.id, f);
      streak(t);
      sfx('blockOk');
      pop(f.kind === 'block' ? 'SHIELD READY' : 'READY', 'cyan');
    }
  }
  function countWord(c) {
    sess.good++;
    if (me) me.word({ letters: 0, clean: c });
    else { combo = c ? combo + 1 : 0; best = Math.max(best, combo); }
  }
  function missWord(word) {
    sess.missed++;
    if (me) me.miss('wrong'); else combo = 0;
    misses.push({ typed, word });
    TT.click(true);
  }
  // what a tagged word does once it's typed in time
  function act(m, t) {
    streak(t);
    mine.add(m.id);
    if (m.who && squad) {
      const r = squad.act(m, t);
      if (r && r.kind === 'ready') { sfx('blockOk'); pop('DODGE READY', 'cyan'); }
    } else if (m.kind === 'block') {
      sess.blocks++;
      WorldBossNet.sendBlock(m.id, m.word, { grace: grace[m.id] || 0, tier });
      if (scene) scene.block(m.id);
      A.uncut();
      sfx('blockOk');
      pop('BLOCKED', 'cyan');
      pushFeed({ text: `You blocked the ${R.ATTACK_NAME[m.ev.kind]}`, cls: 'you' });
      milestone('blocks', sess.blocks);
    } else if (m.kind === 'return') {
      sess.returns++;
      WorldBossNet.sendReturn(m.id, m.word);
      if (scene) scene.returnShot(m.id);
      sfx('returned');
      pop('SENT BACK', 'cyan');
    } else if (m.kind === 'add') {
      sess.adds++;
      WorldBossNet.sendAddKill(m.id, m.word);
      if (scene) scene.killAdd(m.id, true);
      sfx('addKill');
    }
  }
  // a cover word: the server locks whichever teammate's segment is still open; if none is, the word
  // still counted as yours and that's all
  function assist(tag, t) {
    assistN[tag.ev.id] = (assistN[tag.ev.id] || 0) + 1;
    WorldBossNet.sendCover(tag.ev.id, tag.k, tag.word).then(r => {
      if (!el || !r || !r.ok) return;
      sess.covers++;
      myCovers[tag.ev.id] = (myCovers[tag.ev.id] || 0) + 1;
      sfx('blockOk');
      pop('COVERED', 'cyan');
      pushFeed({ text: `You covered ${r.name}`, cls: 'you' });
    });
  }

  // ---------- the line ----------
  function syncTags() { while (tags.length < stack.length) tags.push(null); if (tags.length > stack.length) tags.length = stack.length; }
  // Gid, 27 Nov 2026 (second pass): a special never changes a word. It highlights a run of n words
  // already in your line, at least two ahead of the one you're on, in its colour with a label and a
  // timer; typing those words right in time does the thing. The words stay what they were, so your
  // streak and your plan for the line never break.
  const NEAR = 2;
  const who = m => (m.who && m.who.handle ? ' ' + m.who.handle.toUpperCase() : '');
  const LABEL = m => ({ block: 'BLOCK', dodge: 'DODGE', return: 'SEND BACK', add: 'BUG', assist: 'COVER', heal: 'HEAL' + who(m), revive: 'REVIVE' + who(m), cover: 'COVER' + who(m) })[m.kind] || '';
  // Gid, 28 Nov 2026: lit words came one after another and the raid got dizzying. Each special keeps
  // about GAP_S seconds of plain words (at your speed) clear on both sides; a block or a packet that
  // can't get a spot in time is spared, the same as one you can't reach.
  const GAP_S = 3.5;
  const gapWords = () => Math.max(4, Math.round(GAP_S * speed() / 6));
  function place(n, tag, from = NEAR, gap = 0) {
    if (foSaved) return -1;          // the face-off's words own the line
    if (stack.length < 40) stack.push(...moreWords(60));
    syncTags();
    for (let i = Math.max(NEAR, from); i + n <= stack.length; i++) {
      let free = true;
      for (let j = -gap; j < n + gap; j++) if (i + j >= 0 && tags[i + j]) { free = false; break; }
      if (!free) continue;
      for (let j = 0; j < n; j++) tags[i + j] = { ...tag, part: j, of: n };
      return i;
    }
    return -1;
  }
  // your speed right now in letters a second: the last few words, leaning on your usual speed
  function speed() { return 0.9 * Math.max(1.2, liveCps ? 0.8 * liveCps + 0.2 * cps : cps); }
  // ms until you reach the first word a special may take
  function reachMs(at) {
    const n = at == null ? WordFlow.far(flow) : at;
    let L = typed ? Math.max(0, (stack[0] || '').length - typed.length) : (stack[0] || '').length;
    for (let i = 1; i < n && i < stack.length; i++) L += stack[i].length + 1;
    return 1000 * (L + 1) / speed();
  }
  // the attacks coming in the next 20 s on the shared clock, before they start: a block's words and
  // each packet's word, with when they open and when you'd ideally reach them
  const SOON_MS = 20000;
  function foresee(t) {
    if (t - soonAt < 250) return;
    soonAt = t;
    const seen = new Map();
    for (let x = t + 250; x <= t + SOON_MS; x += 500)
      for (const e of R.eventsAt(st, x, 0)) if (!seen.has(e.id) && (e.type === 'slam' || e.type === 'volley')) seen.set(e.id, e);
    const out = [];
    for (const e of seen.values()) {
      if (e.type === 'slam' && e.start > t) {
        const due = e.hit + (grace[e.id] || 0);
        out.push({ kind: 'block', id: e.id, word: R.blockWord(e, tier), opens: e.start, due, total: due - e.start, ev: e, arrive: e.start + 0.35 * (e.hit - e.start) });
      }
      if (e.type === 'volley') for (const sh of e.shots) if (sh.launch > t) out.push({ kind: 'return', id: sh.id, word: sh.word, opens: sh.launch, due: sh.arrive, total: sh.arrive - sh.launch, arrive: sh.launch + 0.3 * (sh.arrive - sh.launch) });
    }
    soon = out;
  }
  // each frame: new attacks, packets, bugs and squad calls take over words past the middle line;
  // ones that are over drop their tags
  function syncLine(t, isDown) {
    syncTags();
    if (st && !st.defeatedAt && !isDown) foresee(t); else soon = [];
    const live = new Map([...soon, ...mech].map(m => [m.id, m]));
    for (let i = 1; i < tags.length; i++) {
      const g = tags[i]; if (!g || g.kind === 'spell' || g.kind === 'team') continue;
      const m = live.get(g.src);
      // a cover word placed behind your block waits while the block is still to type
      if (!m && g.kind === 'assist' && g.ev && (live.has(g.ev.id) || armed.has(g.ev.id))) continue;
      if (!m && armed.has(g.src)) continue;
      if (!m) { tags[i] = null; if (runs[g.src]) delete runs[g.src]; continue; }
      g.due = m.due; g.total = m.total; g.soon = !!(m.opens && m.opens > t);
    }
    // words typed early fire as their attack opens
    for (const [id, a] of armed) {
      if (a.kind === 'assist') { if (t >= a.ev.start + R.COVER_AFTER) { armed.delete(id); assist(a, t); } else if (t >= a.due) armed.delete(id); continue; }
      const m = mech.find(x => x.id === id);
      if (m) { armed.delete(id); act(m, t); }
      else if (t >= a.due) armed.delete(id);
    }
    if (isDown) return;
    const far = NEAR, toFar = reachMs(far);
    for (const m of [...mech, ...soon]) {
      if (inLine.has(m.id) || mine.has(m.id) || armed.has(m.id)) continue;
      // one still to come goes in once it's within a line or so of your reach, at the word you'd get to
      // about as it opens (typed early, it waits armed); anything already open goes in at the first free
      // word past the middle line
      const coming = m.opens && m.opens > t;
      if (coming && m.arrive - t > toFar + 9000) continue;
      const typeMs = 1000 * (m.word.length + 1) / speed();
      let at = far;
      if (coming) while (at < 40 && reachMs(at + 1) < m.arrive - t && reachMs(at + 1) + typeMs < m.due - t - 400) at++;
      // out of reach at your speed (you just joined, or it's still the opening line): an attack isn't
      // aimed at you, so no words and no hit; anything else just isn't offered
      if (m.due && t + reachMs(at) + typeMs > m.due) { if (m.sticky) continue; if (m.kind === 'block' || m.kind === 'return') spared.add(m.id); inLine.add(m.id); tr('spared', m.kind, m.id, Math.round(toFar), Math.round(m.due - t)); continue; }
      const tag = { kind: m.kind, src: m.id, due: m.due, total: m.total, ev: m.ev, k: m.k, word: m.word, soon: !!(m.opens && m.opens > t) };
      const nw = m.word.split(' ').length, at0 = at;
      at = place(nw, { ...tag, label: LABEL(m) }, at, gapWords());
      // a lock-on can't be spared (the boss is aiming at you), so it goes in without the gap
      if (m.kind === 'dodge' && at >= 0 && m.due && t + reachMs(at) + typeMs > m.due) { for (let j = 0; j < nw; j++) tags[at + j] = null; at = place(nw, { ...tag, label: LABEL(m) }, at0); }
      // pushed back past the others it can't be typed in time: spare it instead
      if (at >= 0 && m.due && t + reachMs(at) + typeMs > m.due) {
        for (let j = 0; j < nw; j++) tags[at + j] = null;
        if (m.kind === 'block' || m.kind === 'return') spared.add(m.id);
        inLine.add(m.id); tr('spared-gap', m.kind, m.id); continue;
      }
      tr('placed', m.kind, m.id, at, Math.round(toFar), Math.round(m.due - t));
      if (at >= 0) {
        inLine.add(m.id);
        if (m.kind === 'block') {
          // your first cover word goes straight after your block words, so it's already waiting there
          const id = `a:${m.ev.id}:0`, cw = R.coverWord(m.ev, 'you#0');
          if (!inLine.has(id) && place(1, { kind: 'assist', src: id, ev: m.ev, k: 0, word: cw, due: m.due, total: m.total, label: 'COVER' }, at + m.word.split(' ').length) >= 0) inLine.add(id);
        }
      }
    }
  }
  // six quick words in a row stagger the boss and the next three hits crit
  function streak(t) {
    wordTimes.push(t);
    while (wordTimes.length && t - wordTimes[0] > STREAK_MS) wordTimes.shift();
    if (wordTimes.length >= STREAK_N && combo >= STREAK_N && t - staggerAt > STAGGER_CD) {
      staggerAt = t; critLeft = CRITS; wordTimes = [];
      if (scene) scene.stagger();
      sfx('stagger');
      pop('STAGGER', 'white');
      pushFeed({ text: `You staggered ${NAME}`, cls: 'you' });
      tip('stagger');
    }
  }

  // ---------- combat: combo, spells and the word stack ----------
  function moreWords(n) {
    if (!words) return TT.randomWords(n);
    // a stack word that is also the first word of an offered spell would make Space ambiguous
    return words.next(n + 4).filter(w => !avoid.has(w)).slice(0, n);
  }
  function wireCombat() {
    me.on('combo', c => { combo = c.combo; best = Math.max(best, c.best); paintCombo(c.reason === 'hurt' || c.reason === 'typo' || c.reason === 'wrong' || c.reason === 'fizzle', c.reason); });
    me.on('tierUp', e => {
      if (!el) return;
      cSfx('tierUp', e.tier);
      levelUp(e.tier);
      pushFeed({ text: `${e.name} at combo ${e.combo}: x${Combat.TIERS[e.tier].mult} damage`, cls: 'mile' });
      tip('combo');
      const b = q('cbox'); if (b) { b.classList.remove('up'); void b.offsetWidth; b.classList.add('up'); }
    });
    me.on('miss', e => { if (el && e.from >= 10) cSfx('break'); });
    // a combo milestone earns a spell: its words go a few words ahead in your line and wait there
    me.on('spellEarned', e => {
      if (!el) return;
      const sp = e.spell;
      if (place(sp.word.split(' ').length, { kind: 'spell', src: 'spell:' + sp.id + ':' + performance.now().toFixed(0), spell: sp, color: sp.color, label: sp.word.toUpperCase() }, NEAR + 1, gapWords()) < 0) return;
      cSfx('offer');
      tip('spell');
      pushFeed({ text: `Combo ${e.combo}: ${sp.word}`, cls: 'mile' });
      renderQueue();
    });
    me.on('offerEnd', () => {
      if (!el) return;
      if (target && target.kind === 'spell' && !target.gone) {
        if (typed && target.word.startsWith(typed)) target = { ...target, gone: true }; else { target = null; typed = ''; }
        renderQueue();
      }
      paintChips(true);
    });
    me.on('ward', () => { cSfx('ward'); if (scene) scene.fxEvent('ward'); });
    me.on('perk', e => { if (!el) return; pop(e.name.toUpperCase(), 'white'); pushFeed({ text: e.id === 'sentinel' ? 'Unbreakable kept your combo' : 'Execution: it is below 30% HP', cls: 'you' }); });
    me.on('guard', g => { if (!el) return; cSfx('guard'); if (scene && !g.shield) scene.fxEvent('guard'); pop('COMBO KEPT', 'white'); pushFeed({ text: `${g.shield ? 'Combo shield' : 'Quantum split'} kept your combo`, cls: 'you' }); });
    me.on('status', e => { if (!e.on && scene && ['ward', 'hyper', 'root', 'split', 'cshield', 'frenzy'].includes(e.name)) scene.aura(e.name, false); if (el && st) paintMe(now()); });
  }
  // a spell word typed in full: cast it, or fizzle on a typo
  function castSpell(sp, ok) {
    const r = me.cast(sp.word, { clean: ok, shield: !!(st && st.shield) });
    if (!r) return;
    if (r.fizzled) {
      sess.missed++;
      cSfx('fizzle');
      if (scene) scene.fizzle(sp.id);
      pop('FIZZLED', 'red');
      pushFeed({ text: `${sp.word} fizzled on a typo`, cls: 'alert' });
      return;
    }
    runCast(sp, r);
  }
  // a spell goes off: from a spell word, or picked in the specials selector
  function runCast(sp, r) {
    sess.good++; sess.casts++; sess.spells.push(sp.id);   // the recap names them
    if (window.WPM && WPM.track) WPM.track('spell_cast', { spell: sp.id, mode: 'boss' });
    const e = r.effect, t = now();
    if (!r.cineDone) cSfx(r.sound || sp.id);
    if (r.tier && !r.cineDone) cSfx('tierCast', Combat.Specials.tierIndex(r.tier));
    if (sp.rarity >= 3 && !r.cineDone) A.duck(0.75, 1.2);   // Gid, 5 Dec 2026: the music halved for 3 s after every big special read as the sound dropping out
    if (scene && !r.cineDone) scene.cast(sp.id, { hits: r.hits, effect: e });
    pop(sp.word, 'spell');
    if (sp.rarity >= 3) document.dispatchEvent(new CustomEvent('buddy', { detail: 'fast' }));
    if (e.cleanse) jamUntil = 0;
    if (e.heal && squad) later(600, () => { if (squad) squad.healMe(e.heal); });
    if (e.debuff === 'freeze') freezeNext(e.ms);
    if (e.returnShots) returnAll();
    castDmg[sp.id] = 0;
    const last = r.hits.length - 1;
    r.hits.forEach((h, i) => later(h.at, () => {
      if (!el || !st || st.defeatedAt) return;
      WorldBossNet.sendDamage(h.amount, { kind: 'spell', spell: sp.id, pierce: r.pierce, jam: now() < jamUntil });
      if (r.strike) cSfx(r.strike, h.power);
      if (i === 0 && e.clearAdds) clearAdds();
      if (i === last) later(300, () => { if (el) pushFeed({ text: `Your ${sp.word} dealt ${fmt(castDmg[sp.id] || 0)}`, cls: 'you' }); });
    }));
    if (!r.hits.length) pushFeed({ text: `You cast ${sp.word}`, cls: 'you' });
    streak(t);
    paintMe(t);
  }
  // ---------- the specials selector (js/app/combat/selector.js) ----------
  // Reaching a tier pauses only you (Gid, 30 Nov 2026): your line and your attack timers stop and
  // nothing can hit you while you choose; the raid fights on. An attack winding up on you keeps the
  // wind-up it had left, so the pause never dodges anything.
  let spx = null, selAt = 0, selLast = 0, selQ = [];
  function wireSpecials() {
    if (!window.Combat || !Combat.Selector || !me) return;
    spx = Combat.Selector.flow({
      me, host: () => q('stage'), sfx: cSfx, shield: () => !!(st && st.shield),
      note: () => 'Only you are paused. The raid fights on.',
      pause: (on, info) => selPause(on, info),
      cast: r => { if (el && st && !st.defeatedAt) runCast(r.spell, r); },
      cine: r => playCine(r),
    });
  }
  function selPause(on) {
    if (on) { selAt = now(); selLast = selAt; selQ = []; if (A.duck) A.duck(0.8, 1.2); return; }
    if (!selAt) return;
    const t = now(), d = t - selAt;
    if (st) for (const e of R.eventsAt(st, t, 60000)) {
      if (e.type === 'slam' && !done.has(e.id) && e.hit + (grace[e.id] || 0) > selAt) grace[e.id] = (grace[e.id] || 0) + d;
      if (e.type === 'volley') for (const x of e.shots) if (!done.has(x.id) && x.arrive + (grace[x.id] || 0) > selAt) grace[x.id] = (grace[x.id] || 0) + d;
    }
    if (me) me.shift(d);
    if (jamUntil > selAt) jamUntil += d;
    selQ.forEach(([ms, fn]) => later(ms, fn)); selQ = [];
    selAt = 0;
    lastKeyAt = performance.now();
    tick(); renderQueue();
  }
  // while you choose, the squad goes on round you; a lock-on at you waits with you
  function selHold(t) {
    const dt = t - selLast; selLast = t;
    const y = squad && squad.me && squad.me();
    if (y && y.lockUntil) { y.lockAt += dt; y.lockUntil += dt; }
    if (squad && !st.defeatedAt && !batOut) squad.tick(t, st.phase || 0);
  }
  // a 100 special: its cutscene (js/app/combat/cine/), then the countdown. The first one you cast in a phase
  // holds the whole raid (WorldBossNet.sendCine, NET.md "cine"); a second one that phase plays for you alone
  const COUNT_MS = 3 * 700 + 350;
  async function playCine(r) {
    const C = Combat.Specials.cine(), id = r.spell.id;
    const meta = (C.list() || []).find(x => x.id === id) || {};
    let g = { group: false };
    try { g = await WorldBossNet.sendCine({ spell: id, ms: meta.len || 8000 }); } catch (e) {}
    pushFeed({ text: g.group ? `You cast ${r.spell.word}. The raid holds for it` : `You cast ${r.spell.word}`, cls: 'you' });
    const ctx = Object.assign({}, scene && scene.cineCtx ? scene.cineCtx() : {}, { mode: 'boss', spell: id, hits: r.hits, group: !!g.group,
      fallback: x => { if (scene) scene.cast(x, { hits: r.hits, effect: r.effect }); } });
    await Promise.resolve(C.play(id, ctx)).catch(() => null);
    // a raid hold ends for everyone at once: wait for its countdown to start
    if (g.group && g.until) { const wait = g.until - COUNT_MS - Date.now(); if (wait > 0) await new Promise(res => setTimeout(res, wait)); }
  }
  // ---------- team-ups (js/app/combat/teamup.js; Gid, 4 Dec 2026) ----------
  // One of your squad mates calls one now and then: its word lights orange in your line, the mate types its side, and
  // when you've both typed it a film plays of your two bots on Syntax Error. Like the specials picker it holds only you:
  // your line and the attacks at you wait (selPause), the raid fights on. Then the boss takes the hit, as a spell of yours.
  // Damage is half a Doom (power 1200 against Doom's 2400): a raid boss has a raid's HP, so the Outbreaks' 5% of its HP
  // would be far too much here.
  const TEAM_POWER = 1200;
  let team = null, teamOn = false;
  const mateId = m => m.demoId || m.id;
  function makeTeam() {
    if (team || !window.TeamUp || !squad || !scene || !scene.teamCtx) return;
    team = TeamUp.create({
      boss: 'syntax-wb', now,
      helpers: () => {
        const on = new Set((scene && scene.mates ? scene.mates() : []).map(x => x.id));
        return squad ? squad.members().filter(m => !m.you && !m.down && on.has(mateId(m))).map(m => ({ name: m.name, id: mateId(m), wpm: TeamUp.wpmOf(m.name) })) : [];
      },
      free: () => teamFree(),
      light: c => {
        const src = 'team:' + c.id.replace(/^team:/, '') + ':' + Math.round(now());
        const at = place(1, { kind: 'team', src, color: c.color, label: c.name.toUpperCase(), due: now() + c.ms, total: c.ms }, NEAR + 1, gapWords());
        if (at < 0) return null;
        renderQueue();
        return src;
      },
      dark: id => { for (let i = 0; i < tags.length; i++) if (tags[i] && tags[i].src === id) tags[i] = null; renderQueue(); },
      play: c => playTeam(c),
      host: () => q('stage'),
      sfx: n => { const m = { teamCall: 'offer', teamYou: 'selKey', teamMate: 'selKey', teamGo: 'sting', teamMiss: 'fizzle' }[n]; if (m) cSfx(m); },
    });
  }
  // a call may start: you're in the fight and up, nothing is held, no face-off is near, the boss isn't locked on to you
  // and nothing aimed at you lands in the next 2.5 s. The raid's attacks overlap almost all the time (in the last phase
  // there's hardly ever a 2 s gap), so a raid call can't wait for a quiet moment the way an Outbreak's does; the film
  // holds you instead, as the specials picker does: every attack at you waits for you, the raid fights on.
  function teamFree() {
    if (!st || st.defeatedAt || batOut || selAt || watching || teamOn || foE || foSaved || (window.Cine && Cine.active())) return false;
    if (squad && squad.down()) return false;
    const t = now(), y = squad && squad.me && squad.me();
    if (y && y.lockUntil && y.lockUntil > t - 500) return false;
    if (mech.some(m => m.kind === 'dodge' || (m.due && m.due - t < 2500))) return false;
    if (soon.some(m => m.opens <= t + 2500 && m.due - t < 2500)) return false;
    if (R.faceoffsNear && R.faceoffsNear(st, t).some(f => f.start - t < 20000 && f.end > t)) return false;
    return true;
  }
  async function playTeam(c) {
    if (!window.Cine || !scene || !scene.teamCtx || !st || st.defeatedAt) return null;
    const m = squad ? squad.members().find(x => x.name === c.helper.name) : null;
    teamOn = true; selPause(true);
    typed = ''; target = null; renderQueue();
    pushFeed({ text: `${c.helper.name} and you: ${c.def.name}`, cls: 'you' });
    const ctx = Object.assign({}, scene.teamCtx(m ? mateId(m) : null), { mode: 'boss' });
    await Promise.resolve(Cine.play(c.cine, ctx)).catch(() => null);
    selPause(false); teamOn = false;
    if (!el || !st || st.defeatedAt) return null;
    const acc = me && me.state ? (me.state().acc ?? 1) : 1;
    const pw = c.def.wbPower || TEAM_POWER, d = Combat.Damage ? Combat.Damage.spell(pw, { acc }) : { amount: pw };
    WorldBossNet.sendDamage(d.amount, { kind: 'spell', spell: 'team:' + c.id, pierce: true });
    later(300, () => { if (el) pushFeed({ text: `${c.def.name} with ${c.helper.name} dealt ${fmt(d.amount)}`, cls: 'you' }); });
    return null;
  }
  // another raider's cutscene holds the raid: your keys stop, you watch it, then 3, 2, 1 with everyone
  let watching = null;
  function watchCine(e) {
    if (watching || !el) return;
    const t0 = performance.now(), block = ev => { if (ev.ctrlKey || ev.metaKey || ev.altKey) return; ev.preventDefault(); ev.stopImmediatePropagation(); };
    window.addEventListener('keydown', block, true);
    const sp = Combat.spell(e.spell), name = sp ? sp.word : 'a special';
    const cap = document.createElement('div'); cap.className = 'spx-watch';
    cap.innerHTML = `<b>${esc(e.name || 'A raider')}</b> cast <em>${esc(name)}</em><span>The raid holds for it</span>`;
    const host = q('stage'); if (host) host.appendChild(cap);
    watching = { block, cap };
    pushFeed({ text: `${e.name || 'A raider'} cast ${name}. The raid holds for it`, cls: 'mile' });
    const C = Combat.Specials.cine();
    if (!C.stub && scene && scene.cineCtx) Promise.resolve(C.play(e.spell, Object.assign({}, scene.cineCtx(e.by), { mode: 'boss', spell: e.spell, spectate: true, by: e.name }))).catch(() => {});
    const until = e.until || (Date.now() + (e.ms || 8000));
    later(Math.max(0, until - COUNT_MS - Date.now()), () => { if (cap) cap.remove(); if (spx) spx.sel.countdown({ name: '', color: '#ffb020', index: 5 }); });
    later(Math.max(0, until - Date.now()) + 50, () => {
      window.removeEventListener('keydown', block, true);
      if (cap) cap.remove();
      if (me) me.shift(performance.now() - t0);
      watching = null;
    });
  }
  // cryo lock: the attack winding up now, or the next one, waits longer for you
  function freezeNext(ms) {
    const m = mech.find(x => x.kind === 'block' && !grace[x.id]);
    if (m) { grace[m.id] = ms; if (scene) scene.freezeAttack(m.id); }
    else frostMs = ms;
    tick();
  }
  // neon nova: every live bug goes
  function clearAdds() {
    for (const m of mech.filter(x => x.kind === 'add')) {
      mine.add(m.id); sess.adds++;
      WorldBossNet.sendAddKill(m.id, m.word);
      if (scene) scene.killAdd(m.id, true);
    }
    tick();
  }
  // packet storm: every packet in the air goes back
  function returnAll() {
    for (const m of mech.filter(x => x.kind === 'return')) {
      mine.add(m.id); sess.returns++;
      WorldBossNet.sendReturn(m.id, m.word);
      if (scene) scene.returnShot(m.id);
    }
    tick();
  }
  // Art's combo levels: the level's colour runs through the combo box, the word block and the track
  const tierCol = t => (Combat.TIERS[t] && Combat.TIERS[t].color) || null;
  function levelUp(t) {
    const L = q('level'); if (!L) return;
    const T = Combat.TIERS[t];
    L.style.setProperty('--tc', T.color);
    L.innerHTML = `<small>Combo ${T.at}</small><b>${esc(T.name.toUpperCase())} PROTOCOL ACTIVATED</b><span>x${T.mult} damage</span>`;
    L.dataset.t = t;
    L.hidden = false; L.classList.remove('go'); void L.offsetWidth; L.classList.add('go');
    clearTimeout(levelUp.t); levelUp.t = setTimeout(() => { L.hidden = true; }, 1900);
    if (t >= Combat.TIERS.length - 1 && scene && scene.wave) scene.wave(1.5);   // ZERO LIMIT bends the whole screen
  }
  // the combo charge gauge under the words (js/app/combat/gauge.js), on the player's own tiers
  let gauge = null;
  function paintTrack(c, reason) {
    const tr = q('track'); if (!tr || !Combat.Gauge) return;
    if (!gauge || gauge.el.parentNode !== tr) { tr.textContent = ''; gauge = Combat.Gauge(tr, { tiers: me && me.tiers }); }
    gauge.set(c.combo, reason);
  }
  function paintCombo(drop, reason) {
    const box = q('cbox'); if (!box || !me) return;
    const c = me.state();
    if (c.combo > 0) comboShown = true;
    box.hidden = !comboShown;
    q('cnum').textContent = c.combo;
    q('ctier').textContent = c.name;
    q('cmult').textContent = c.tier ? `x${Combat.TIERS[c.tier].mult} damage` : 'Combo';
    box.dataset.t = c.tier;
    const col = tierCol(c.tier);
    for (const n of [box, q('box')]) if (n) { if (col) n.style.setProperty('--tc', col); else n.style.removeProperty('--tc'); n.dataset.t = c.tier; }
    paintTrack(c, reason);
    q('cbar').style.width = (100 * Math.min(1, c.progress)).toFixed(1) + '%';
    q('cnext').textContent = c.next ? c.next : '';
    if (drop) { box.classList.remove('drop'); void box.offsetWidth; box.classList.add('drop'); }
  }

  // the words as a block of lines, Monkeytype style (js/app/wordflow.js): typed words stay on their
  // line, the current word is marked, and it waits dimmed while you type an attack word or a spell
  function renderQueue() {
    const box = q('queue'); if (!box) return;
    if (!flow) flow = WordFlow.create(box, { lines: 3 });
    // the special words are in the line itself, styled by what they do, each run with its own timer
    syncTags();
    const t = now();
    // a word whose attack hasn't opened yet has no timer: it's coming, and you can already type it
    const tg = tags.slice(0, 51).map(g => g && { kind: g.kind, color: g.color, first: g.part === 0, last: g.part === g.of - 1, soon: !!g.soon, label: g.part === 0 ? g.label : '',
      ms: g.total && g.due && !g.soon ? g.total : 0, el: g.total && g.due && !g.soon ? Math.max(0, g.total - (g.due - t)) : 0 });
    if (wfx && !foSaved) wfx.tick(stack);
    flow.render({ cur: stack[0], typed, mine: true, next: stack.slice(1, 51), tags: tg, fx: wfx && !foSaved ? wfx.view(stack) : null });
    if (me && q('track') && (!gauge || gauge.el.parentNode !== q('track'))) paintTrack(me.state());
    q('combo').textContent = combo;
    q('box').classList.toggle('locked', now() < lockUntil);
  }
  let flow = null;
  function lettersHtml(word, t, caret) {
    let s = '';
    for (let i = 0; i < word.length; i++) {
      const a = t[i], c = word[i];
      const ch = c === ' ' ? '&nbsp;' : esc(c);
      if (a === undefined) s += `<span class="c${caret && i === t.length ? ' at' : ''}">${ch}</span>`;
      else s += `<span class="c ${a === c ? 'ok' : 'bad'}">${ch}</span>`;
    }
    return s;
  }

  // ---------- the raid's shield ----------
  // a strip on the arena while a block attack winds up: one cell per raider, lit as each segment locks
  const hashOf = str => { let h = 2166136261; for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619); return h >>> 0; };
  let shieldFor = null;
  function renderShield(t) {
    // the raid shield's cells; q('shield') also matches the firewall flag, so look for the cells themselves
    const box = el && el.querySelector('.wb-shieldbar[data-k="shield"]'), cells = q('dcells'); if (!box || !cells) return;
    const e = st && !st.defeatedAt ? R.eventsAt(st, t, 0).find(x => x.type === 'slam' && t >= x.start && t < x.hit + (grace[x.id] || 0) + 900) : null;
    if (!e) { if (!box.hidden) box.hidden = true; shieldFor = null; return; }
    box.hidden = false;
    if (shieldFor !== e.id) {
      shieldFor = e.id;
      cells.innerHTML = st.raiders.map(r => `<i data-r="${esc(r.id)}"${r.you ? ' class="me"' : ''}></i>`).join('');
    }
    const L = (st.locked && st.locked[e.id]) || {};
    let n = 0;
    for (const c of cells.children) { const k = !!L[c.dataset.r]; c.classList.toggle('on', k); if (k) n++; }
    q('dcount').textContent = `${n} of ${st.raiders.length} blocked`;
  }
  // every segment locked: the whole raid blocked it
  function teamBlock(e) {
    const b = q('banner');
    b.hidden = false;
    b.innerHTML = `<div class="in team"><b>${e.of} blocked the attack.</b></div>`;
    b.classList.remove('go'); void b.offsetWidth; b.classList.add('go');
    clearTimeout(b._t); b._t = setTimeout(() => { b.hidden = true; }, 2200);
    sfx('shieldUp');
  }

  // ---------- attacks on the shared clock ----------
  function tick() {
    if (!el || !st) return;
    batTick();   // battery: drain, low warnings, the idle clock
    if (chg && performance.now() - chg.last > CHARGE_IDLE) releaseCharge();
    const t = now();
    if (selAt) { selHold(t); return; }
    if (watching) return;
    if (!team) makeTeam();
    if (team) team.update();
    if (me) me.tick();
    if (squad && !st.defeatedAt && !batOut) squad.tick(t, st.phase || 0);
    const isDown = !!(squad && squad.down()) || !!batOut;   // battery: once your bot is out, nothing reaches you
    const evs = R.eventsAt(st, t, 800 + Math.max(0, ...Object.values(grace)));
    const list = squad ? squad.targets(t) : [];
    for (const e of evs) {
      if (!sent.has(e.id)) {
        sent.add(e.id);
        if (e.type === 'slam' && frostMs) { grace[e.id] = frostMs; frostMs = 0; if (scene) scene.freezeAttack(e.id); }
        if (scene) scene.event(e, t);
        // some attacks bring a word effect with them, landing 3 words ahead of you
        const mv = FX_MOVE[e.kind] || FX_MOVE[e.type];
        if (mv && wfx && !isDown && !foSaved && e.start >= t - 400 && wfx.burst(mv[0], mv[1], stack)) renderQueue();
        if (e.type === 'charge' && !isDown) {
          sfx('charge', (e.hit - t) / 1000); tip('charge'); pop('BREAK IT', 'amber');
          const toHit = (e.hit - t) / 1000;
          if (toHit > 1) A.cut(toHit - 0.9, 0.9);
        }
        if (e.type === 'slam') {
          sfx('windup', Math.min(2.5, (e.hit - t) / 1000)); tip(e.kind === 'laser' ? 'laser' : R.PHASES[st.phase].phrase ? 'phrase' : 'slam');
          // the music drops out for the last 0.9 s before the hit and slams back on it
          const toHit = (e.hit + (grace[e.id] || 0) - t) / 1000;
          if (toHit > 0.2 && !isDown) A.cut(Math.max(0, toHit - 0.9), Math.min(0.9, toHit));
        }
        if (e.type === 'volley') tip('volley');
        if (e.type === 'adds') tip('adds');
      }
      if (e.type === 'slam') {
        // cryo lock gives you extra time on one attack
        const due = e.hit + (grace[e.id] || 0);
        const bw = R.blockWord(e, tier), win = winMs(bw);
        const L = (st.locked && st.locked[e.id]) || {};
        if (L.you && !mine.has(e.id) && !coveredMe[e.id]) {
          // a teammate locked your segment for you
          coveredMe[e.id] = L.you;
          if (scene) scene.block(e.id);
        }
        const safe = mine.has(e.id) || !!coveredMe[e.id];
        // the block words take over the next words in your line as the wind-up starts
        if (t < due && !safe && !isDown && t >= e.start) list.push({ kind: 'block', id: e.id, word: bw, due, total: due - e.start, ev: e });
        // once yours is locked, up to two cover words follow: each locks a teammate who hasn't locked theirs
        const k = assistN[e.id] || 0;
        if (t < due - 300 && safe && !isDown && k < 2 && st.raiders.some(r => !r.you && !L[r.id]))
          list.push({ kind: 'assist', id: `a:${e.id}:${k}`, word: R.coverWord(e, 'you#' + k), due, total: due - e.start - R.COVER_AFTER, ev: e, k });
        if (t >= due && !done.has(e.id)) {
          done.add(e.id);
          if (squad) squad.raidHit(Math.round(slamDmg(st.phase || 0) * R.teamGuard(st, now())), t);
          if (mine.has(e.id)) sfx('impact', true);
          else if (coveredMe[e.id]) { sfx('impact', true); pop('COVERED', 'cyan'); }
          else if (spared.has(e.id)) sfx('impact', false);
          else if (active() && !isDown) {
            const stunned = me && me.status('stunned-target');
            const r = me ? me.hurt('slam') : { blocked: false };
            if (r.blocked) {
              sfx('impact', true);
              pop(r.reorient ? 'SAFE' : stunned ? 'MISSED' : 'BLOCKED', 'cyan');
              pushFeed({ text: r.reorient ? safeLine(R.ATTACK_NAME[e.kind]) : stunned ? `The ${R.ATTACK_NAME[e.kind]} missed you during kernel panic` : `Safe mode blocked the ${R.ATTACK_NAME[e.kind]}`, cls: 'you' });
            } else {
              if (!(me && me.status('purge'))) jamUntil = t + JAM_MS;
              if (!me) combo = 0;
              sess.fails++; tr('hit', e.id, inLine.has(e.id), armed.has(e.id), stack.slice(0, 20).map((w, i) => tags[i] && tags[i].src === e.id ? i : -1).filter(i => i >= 0).join(','));
              if (squad) squad.hitMe(Math.round(slamDmg(st.phase || 0) * R.teamGuard(st, now()) * keptK(r)), t);
              if (scene) scene.hurt();
              flashTint();
              sfx('blockFail');
              pop('HIT', 'red');
              pushFeed({ text: me && me.status('purge') ? `The ${R.ATTACK_NAME[e.kind]} hit you` : `The ${R.ATTACK_NAME[e.kind]} hit you and halved your damage for 5s`, cls: 'alert' });
            }
          } else sfx('impact', false);
        }
      } else if (e.type === 'volley') {
        for (const s of e.shots) {
          const arrive = s.arrive + (grace[s.id] || 0);
          if (t >= s.launch && t < arrive && !mine.has(s.id) && !isDown) list.push({ kind: 'return', id: s.id, word: s.word, due: arrive, total: arrive - s.launch });
          if (t >= s.launch && !sent.has('l:' + s.id)) { sent.add('l:' + s.id); if (t < s.launch + 600) sfx('launch'); }
          if (t >= arrive && !done.has(s.id)) {
            done.add(s.id);
            if (!mine.has(s.id) && !spared.has(s.id) && active() && !isDown) {
              const had = combo;
              const r = me ? me.hurt('packet') : { blocked: false };
              if (r.reorient) pop('SAFE', 'cyan');
              if (!r.blocked) {
                if (squad) squad.hitMe(Math.round(PACKET_DMG * R.teamGuard(st, now()) * keptK(r)), t);
                if (had > 0 && !r.kept) pushFeed({ text: 'A packet hit you and broke your combo', cls: 'alert' });
                if (!me) combo = 0;
                if (scene) scene.hurt();
                sfx('projHit');
              }
            }
          }
        }
      } else if (e.type === 'adds') {
        for (const a of e.adds) {
          const live = t >= a.spawn && t < a.until && !st.addsDown[a.id] && !mine.has(a.id);
          if (live && !isDown) list.push({ kind: 'add', id: a.id, word: a.word, due: a.until, total: R.ADD_LIFE });
          if (st.addsDown[a.id] && !done.has('k:' + a.id)) { done.add('k:' + a.id); if (!mine.has(a.id) && scene) scene.killAdd(a.id, false); }
        }
      }
    }
    // a lock-on at you is picked early enough for its dodge word to sit past your middle line (boss-squad.js)
    list.sort((a, b) => ORDER[a.kind] - ORDER[b.kind] || a.due - b.due);
    if (gone.size > 40) gone.clear();
    mech = list;
    if (!foSaved) syncLine(t, isDown);
    foTick(t, isDown);
    renderShield(t);
    if (st.brk) { const n = q('brkt'); if (n) { const left = Math.max(0, (st.brk.hit - t) / 1000); n.textContent = left.toFixed(1) + 's'; } }
    const th = mech.find(m => THREAT.has(m.kind));
    if (!!th !== threatOn) { threatOn = !!th; A.threat(threatOn); }
    if ((th ? th.id : null) !== threatId) { threatId = th ? th.id : null; threatAt = t; renderQueue(); }

    // weak point and shield
    const weak = R.weakMult(st, t) > 1 && !st.defeatedAt;
    if (weak !== weakWas) {
      weakWas = weak;
      if (scene) scene.setWeak(weak);
      if (weak) { sfx('weakOpen'); if (!foE) pop(`KERNEL OPEN x${st.weak.mult}`, 'amber'); tip(st.weak.mult > 2 ? 'weak3' : 'weak'); }   // a face-off's result line says it
    }
    const wf = q('weak');
    wf.hidden = !weak;
    if (weak) {
      const html = `Kernel open x${st.weak.mult} <b>${Math.ceil((st.weak.until - t) / 1000)}s</b>`;
      if (wf.innerHTML !== html) wf.innerHTML = html;
    }
    if (now() >= lockUntil && q('box').classList.contains('locked')) renderQueue();
    paintChips(false);
    paintMe(t);
    paintSquad(t);
    paintTip(t);
  }

  function paintChips(force) {
    const row = q('chips'); if (!row || !st) return;
    const t = now();
    // everything typable is in your line now, so this row only says when the next attack comes
    const spells = [], max = 0, rest = [], show = [];
    const key = mech.length + (st.brk ? 'b' : '') + ':' + show.map(m => m.id).join('|') + '#' + spells.map(x => x.id).join('|') + '#' + (target && target.kind ? target.id + ':' + typed : '');
    if (force || key !== mechKey) {
      mechKey = key;
      let html = '';
      if (!show.length) {
        const nx = st.defeatedAt || mech.length || st.brk ? null : R.nextEventAt(st, t);
        html = nx ? `<span class="wb-next">Next attack in <b data-k="nexts">${Math.max(0, Math.ceil((nx - t) / 1000))}s</b></span>` : '';
      } else {
        html = show.map((m, i) => {
          const on = target && target.kind && target.id === m.id;
          return `<span class="wb-chip ${m.kind}${i === 0 ? ' first' : ''}${on ? ' on' : ''}${grace[m.id] ? ' frozen' : ''}" data-id="${esc(m.id)}">
            <small>${grace[m.id] ? `Block +${Math.round(grace[m.id] / 1000)}s` : KIND[m.kind]}</small><span class="w">${lettersHtml(m.word, on ? typed : '', on)}</span>
            <i class="bar"><i></i></i><em class="secs"></em></span>`;
        }).join('') + (rest.length > max ? `<span class="wb-more">+${rest.length - max}</span>` : '');
      }
      // the spells on offer sit after the attacks, in their own group
      if (spells.length) {
        html += `<span class="wb-spells" aria-label="Spells">` + spells.map(x => {
          const on = target && target.kind === 'spell' && target.id === x.id;
          return `<span class="wb-chip spell r${x.spell.rarity}${on ? ' on' : ''}" data-id="${esc(x.id)}" style="--sc:${x.spell.color}">
            <small>${esc(x.spell.label)}</small><span class="w">${lettersHtml(x.word, on ? typed : '', on)}</span>
            <i class="bar"><i></i></i><em class="secs"></em></span>`;
        }).join('') + `</span>`;
      }
      row.innerHTML = html;
      paintLabels();
    }
    if (spells.length) {
      const pn = performance.now();
      for (const x of spells) {
        const c = row.querySelector(`[data-id="${CSS.escape(x.id)}"]`);
        if (!c) continue;
        const left = Math.max(0, x.due - pn);
        c.querySelector('.bar i').style.width = (100 * left / x.total).toFixed(1) + '%';
        c.querySelector('.secs').textContent = Math.ceil(left / 1000) + 's';
        c.classList.toggle('late', left < 4000);
      }
    }
    if (!show.length) {
      const n = row.querySelector('[data-k="nexts"]');
      const nx = st.defeatedAt || mech.length || st.brk ? null : R.nextEventAt(st, t);
      if (n && nx) n.textContent = Math.max(0, Math.ceil((nx - t) / 1000)) + 's';
    }
    for (const m of show) {
      const c = row.querySelector(`[data-id="${CSS.escape(m.id)}"]`);
      if (!c) continue;
      const left = Math.max(0, m.due - t);
      c.querySelector('.bar i').style.width = (100 * left / m.total).toFixed(1) + '%';
      c.querySelector('.secs').textContent = Math.ceil(left / 1000) + 's';   // whole seconds: tenths ticking pulled the eye off the words
      c.classList.toggle('late', m.kind !== 'add' && left < 1500);
    }
  }
  function paintMe(t) {
    const box = q('mestat'); if (!box) return;
    const bits = [];
    if (t < jamUntil) bits.push(`<span class="wb-flag jam">Damage halved <b>${Math.ceil((jamUntil - t) / 1000)}s</b></span>`);
    const crits = critLeft + ((me && me.status('crits') && me.status('crits').charges) || 0);
    if (crits > 0) bits.push(`<span class="wb-flag crit">Crit x2 on the next <b>${crits}</b> ${crits === 1 ? 'hit' : 'hits'}</span>`);
    if (me) {
      const pn = performance.now();
      for (const x of me.statuses()) {
        const left = x.until ? Math.max(0, Math.ceil((x.until - pn) / 1000)) + 's' : '';
        const f = {
          ward: 'Safe mode', hyper: `Hyper thread x2 <b>${left}</b>`, root: `Root access x2 <b>${left}</b>`,
          split: `Quantum split <b>${x.charges}</b>`, cshield: `Combo shield <b>${left}</b>`, frenzy: `Frenzy x3 <b>${left}</b>`, purge: `Purge <b>${left}</b>`, 'stunned-target': `Kernel panic <b>${left}</b>`,
        }[x.name];
        if (f) bits.push(`<span class="wb-flag buff ${x.name}">${f}</span>`);
      }
      if (frostMs || Object.keys(grace).some(id => !done.has(id) && !mine.has(id))) bits.push(`<span class="wb-flag buff cryo">Cryo lock</span>`);
    }
    const html = bits.join('');
    if (box.innerHTML !== html) box.innerHTML = html;
  }

  // ---------- the squad cards ----------
  // Art, 4 Dec 2026: "make it look better, more gaming like". Each raider gets a card with their bot's portrait in
  // their division's colour, the division patch, a segmented health bar whose lost part drains behind it, and a red
  // flash when they take a hit. The cards are built once and updated in place so the bars can animate.
  const DIVN = id => (window.Combat && Combat.Perks && Combat.Perks.byId(id) ? Combat.Perks.byId(id).name : 'No division');
  const DIVC = { striker: '#ff9a3d', precision: '#3ee6ff', hunter: '#ff4d6d', sentinel: '#ffd23d', ghost: '#b48cff', architect: '#39ff88' };
  const botOf = m => { try { return m.you ? (window.Battery && Battery.raidBotId ? Battery.raidBotId() : BotKit.mine().id) : BotKit.random(m.demoId || m.id).id; } catch (e) { return 'pixel'; } };
  let squadKey = '', squadIds = '';
  const sqPrev = new Map();
  function squadCards(box, ms) {
    sqPrev.clear();
    box.innerHTML = `<h2 class="wb-sqh">Squad</h2>` + ms.map(m => `
      <div class="wb-op${m.you ? ' you' : ''}" data-op="${esc(m.id)}" style="--dc:${DIVC[m.division] || 'var(--ink-3)'}">
        <div class="wb-oppic"><img src="assets/room/items/pet-${esc(botOf(m))}.webp" alt="" decoding="async">${m.you ? '<span class="wb-optag">You</span>' : ''}</div>
        <div class="wb-opbody">
          <div class="wb-opn"><b>${m.you ? 'You' : esc(m.name)}</b><span class="wb-opdiv">${window.OpsUI && m.division ? OpsUI.patch(m.division, 15) : ''}${esc(DIVN(m.division))}</span></div>
          <div class="wb-ophp"><i class="g"></i><i class="f"></i></div>
          <div class="wb-ops"><span class="st"></span>${m.you ? '' : `<kbd title="Type this to revive them">${esc(m.handle)}</kbd>`}</div>
        </div>
      </div>`).join('');
  }
  function paintSquad(t) {
    const box = q('squad'); if (!box || !squad) return;
    const ms = squad.members();
    const ids = ms.map(m => m.id).join(',');
    if (ids !== squadIds || !box.querySelector('.wb-op')) { squadIds = ids; squadKey = ''; squadCards(box, ms); }
    const key = ms.map(m => [m.hp, m.down, m.lockUntil ? Math.ceil((m.lockUntil - t) / 500) : 0, m.down ? Math.ceil((m.downUntil - t) / 1000) : 0].join(',')).join('|') + (batOut ? 'out' : '');
    if (key !== squadKey) {
      squadKey = key;
      for (const m of ms) {
        const card = box.querySelector(`[data-op="${CSS.escape(m.id)}"]`); if (!card) continue;
        const pct = Math.max(0, Math.round(100 * m.hp / m.max)), was = sqPrev.has(m.id) ? sqPrev.get(m.id) : pct;
        sqPrev.set(m.id, pct);
        const out = m.you && batOut;
        const state = out ? 'Out of the raid'   // battery
          : m.down ? `Down ${Math.max(0, Math.ceil((m.downUntil - t) / 1000))}s`
          : m.lockUntil ? `Locked on ${Math.max(0, (m.lockUntil - t) / 1000).toFixed(1)}s`
          : m.you && m.recruit ? 'Recruit shield' : `${m.hp} / ${m.max}`;
        card.classList.toggle('down', !!m.down); card.classList.toggle('locked', !!m.lockUntil && !m.down);
        card.classList.toggle('low', pct < 35 && !m.down); card.classList.toggle('out', !!out);
        const f = card.querySelector('.f'), g = card.querySelector('.g');
        f.style.width = pct + '%';
        // the lost part stays lit for a moment and drains after it; a heal fills both at once
        if (pct >= was) { g.style.transition = 'none'; g.style.width = pct + '%'; void g.offsetWidth; g.style.transition = ''; }
        else {
          g.style.width = pct + '%';
          card.classList.remove('hit'); void card.offsetWidth; card.classList.add('hit');
        }
        const st = card.querySelector('.st');
        if (st.textContent !== state) st.textContent = state;
      }
    }
    paintLives();
    const me2 = squad.me(), yd = q('youdown');
    if (me2.down) {
      yd.hidden = false;
      const html = `<b>You're down</b><span>Back in ${Math.max(0, Math.ceil((me2.downUntil - t) / 1000))}s. Each word you type takes a second off. A squadmate can also revive you.</span>`;
      if (yd.innerHTML !== html) yd.innerHTML = html;
    } else if (!yd.hidden) { yd.hidden = true; yd.innerHTML = ''; }
  }

  // ---------- labels over the 3D scene ----------
  function paintLabels() {
    const layer = q('labels'); if (!layer) return;
    const want = new Map();
    for (const m of mech) if (!THREAT.has(m.kind)) want.set(m.id, m);
    for (const [id, n] of labels) if (!want.has(id)) { n.remove(); labels.delete(id); }
    for (const [id, m] of want) {
      let n = labels.get(id);
      if (!n) {
        n = document.createElement('span');
        n.className = 'wb-label ' + m.kind;
        n.dataset.key = m.kind === 'block' ? 'head' : m.kind === 'return' ? 'shot:' + id : 'add:' + id;
        layer.append(n); labels.set(id, n);
      }
      const on = target && target.kind && target.id === id;
      const html = lettersHtml(m.word, on ? typed : '', on);
      if (n._h !== html) { n._h = html; n.innerHTML = html; n._w = 0; }
    }
  }
  const pt = { x: 0, y: 0 }, placed = [];
  function placeLabels() {
    if (!scene) return;
    placeTags();
    placed.length = 0;
    if (!labels.size) return;
    const W = q('stage').clientWidth;
    for (const n of labels.values()) {
      const p = scene.screen(n.dataset.key, pt);
      if (!p) { n.style.visibility = 'hidden'; continue; }
      if (!n._w) { n._w = n.offsetWidth; n._hh = n.offsetHeight; }
      // labels sit above their anchor and step up past any label they would cover
      let x = Math.max(4, Math.min(W - n._w - 4, p.x - n._w / 2)), y = Math.max(4, p.y - n._hh * (n.classList.contains('block') ? 1 : 1.5));
      for (let k = 0; k < 4; k++) {
        const hit = placed.find(r => x < r.x + r.w + 4 && x + n._w + 4 > r.x && y < r.y + r.h + 3 && y + n._hh + 3 > r.y);
        if (!hit) break;
        y = hit.y - n._hh - 4;
      }
      placed.push({ x, y, w: n._w, h: n._hh });
      n.style.visibility = '';
      n.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    }
  }

  // ---------- state from the net ----------
  function onState(s, first) {
    if (!el) return;
    const wasDown = st && st.defeatedAt;
    st = s;
    traceState(s);
    const f = s.hp / s.maxHp;
    q('hp').innerHTML = `${fmt(Math.ceil(s.hp))}<small> / ${fmt(s.maxHp)} HP</small>`;
    q('fill').style.width = (100 * f) + '%';
    // the HP just lost shows amber for half a second, then drains (the bar in The Typing of the Dead)
    const lag = q('lag');
    if (first || parseFloat(lag.style.width || '100') < 100 * f) { lag.style.transition = 'none'; lag.style.width = (100 * f) + '%'; void lag.offsetWidth; lag.style.transition = ''; }
    else lag.style.width = (100 * f) + '%';
    paintTeam(s);
    q('meter').setAttribute('aria-valuenow', Math.ceil(s.hp));
    q('left').textContent = (f > 0 && f < 0.01 ? (100 * f).toFixed(2) : (100 * f).toFixed(1)) + '%';
    const ph = s.phase || 0;
    q('state').textContent = s.defeatedAt ? 'Down' : R.PHASES[ph].name;
    q('state').dataset.s = s.defeatedAt ? 5 : ph + 1;
    q('phase').textContent = `Phase ${ph + 1} of ${NPH()}`;
    q('phase').dataset.p = ph;
    q('demo').hidden = !s.demo || training;
    el.querySelectorAll('[data-p]').forEach(b => { if (b.tagName === 'BUTTON') b.disabled = +b.dataset.p <= ph || !!s.defeatedAt; });
    // shield over the HP bar
    {
      const bk = q('brk');
      if (s.brk && !s.defeatedAt) { bk.hidden = false; q('brkfill').style.width = (100 * Math.max(0, s.brk.hp) / s.brk.max) + '%'; }
      else bk.hidden = true;
    }
    const sb = q('sbar'), sf = q('shield');
    if (s.shield) {
      sb.hidden = false; sb.style.width = (100 * f) + '%'; sb.style.setProperty('--s', s.shield.hp / s.shield.max);
      sf.hidden = false; sf.innerHTML = `Firewall <b>${fmt(s.shield.hp)}</b><small> / ${fmt(s.shield.max)}</small>`;
    } else { sb.hidden = true; sf.hidden = true; }
    if (scene) {
      scene.setFrac(f, first || lastStage < 0);
      scene.setShield(s.shield ? s.shield.hp / s.shield.max : null);
    }
    if (!!s.shield !== shieldWas) { shieldWas = !!s.shield; if (s.shield && !first) tip('shield'); }
    lastStage = [0.75, 0.5, 0.25, 0.1].filter(t => f <= t).length;
    if (ph !== lastPhase) {
      const fresh = lastPhase < 0 || first;
      if (!fresh && ph > lastPhase) transition(ph);
      else { if (scene) scene.setPhase(ph, true); }
      if (!s.defeatedAt) A.phase(ph);
      if (words) words.set({ difficulty: STACK_DIFF[ph] || STACK_DIFF[0] });
      if (wfx) wfx.mood(FX_MOOD[ph] || {});
      lastPhase = ph;
      sent = new Set(); done = new Set(); mine = new Set(); warned = {};
    }
    q('count').textContent = `${s.raiders.length} raiders`;
    paintBoard();
    paintYou();
    if (s.defeatedAt && !wasDown) down(first);
  }

  function transition(ph) {
    lockUntil = now() + LOCK_MS;
    if (target && target.kind) { typed = ''; target = null; }
    if (R.ARMOUR_PHASES.includes(ph)) armourBreak(ph);
    else { if (scene) scene.setPhase(ph, false); sfx('roar'); }
    document.dispatchEvent(new CustomEvent('buddy', { detail: 'phase' }));
    const b = q('banner');
    b.hidden = false;
    b.innerHTML = `<div class="in"><small>Phase ${ph + 1} of ${NPH()}</small><b>${esc(R.PHASES[ph].name)}</b>${BANNER[ph] ? `<span>${esc(BANNER[ph])}</span>` : ''}</div>`;
    b.classList.remove('go'); void b.offsetWidth; b.classList.add('go');
    clearTimeout(b._t); b._t = setTimeout(() => { b.hidden = true; }, 2800);
    pushFeed({ sys: true, text: `Phase ${ph + 1}: ${R.PHASES[ph].name}` });
    renderQueue();
    setTimeout(renderQueue, LOCK_MS + 30);
  }

  // 50% and 25%: the armour breaks off instead of a roar (Gid, 26 Nov 2026: "rather pieces of the
  // armor fall off thus starting the next phase"). The plates fly as HP crosses the line
  // (scene.setFrac); the boss is thrown back with the music cut for 1.2 s, then it roars into the
  // new phase as the music slams back.
  function armourBreak(ph) {
    if (scene) scene.react('break');
    sfx('shieldBreak'); sfx('stagger');
    A.cut(0, 1.2);
    timers.push(setTimeout(() => { if (!el) return; if (scene) scene.setPhase(ph, false); sfx('roar'); }, 1200));
  }

  function onHit(h) {
    if (!el) return;
    const t = performance.now();
    if (h.you) {
      sess.dmg += h.dmg;
      if (!training) WPM.track('boss_hit', { dmg: h.dmg, kind: h.kind || 'word', crit: !!h.crit });   // training counts toward nothing
      if (h.kind === 'spell') castDmg[h.spell] = (castDmg[h.spell] || 0) + h.dmg;
      if (h.kind === 'spell') { if (scene) scene.hit(h); else onImpact(h, null, null); milestone('dmg', meDamage()); return; }
      if (h.kind === 'return') pushFeed({ text: `You sent back a packet for ${h.dmg}`, cls: 'you' });
      else if (h.kind === 'block') pushFeed({ text: `You hit back for ${h.dmg}`, cls: 'you' });
      else if (h.kind === 'add') pushFeed({ text: `You deleted a bug and hit for ${h.dmg}`, cls: 'you' });
      else pushFeed(h);
      if (!h.kind || h.kind === 'word') chargeWord(h);
      else if (scene) scene.hit(h); else onImpact(h, null, null);
      milestone('dmg', meDamage());
    } else {
      if (scene) scene.hit(h);
      if ((h.tier >= 3 || h.crit) && h.kind === 'word') bigHit(h);
      others.push(h); if (others.length > 60) others.shift();
      if (t - lastOther > 900) { lastOther = t; pushFeed(others[Math.floor(Math.random() * others.length)]); others = []; }
    }
  }
  // ---------- raid chat: Global, Team (your squad) and System (the raid's events) ----------
  // Lines go through ChatRules (js/net/chat-rules.js), the same check as Open Port. Until the
  // server is live the other raiders' lines are simulated and labelled as such in the demo note.
  const chat = { global: [], team: [], tab: 'global', unread: { global: 0, team: 0 }, recent: [], lastAt: null };
  const SIM_GLOBAL = ['block the crash!!', 'kernel open, go go', 'who broke the firewall?', 'nice meltdown', 'gg so far', 'my combo keeps dying lol',
    'zero limit on me, watch', 'type the packets back', 'bugs on the left', 'phase 3 already?', 'firewall soon, stack blocks', 'lets get root access',
    'first raid, this is wild', 'anyone from manila?', 'cebu here', 'bkk here', 'sentinels cover pls', 'heal me architect'];
  const SIM_TEAM = ['im on blocks', 'ill heal', 'cover me', 'got your back', 'nice one', 'revive pls', 'stay on the core', 'save a spell for the shield'];
  function chatLine(tab, who, text, you) {
    const L = chat[tab]; L.push({ who, text, you, at: Date.now() }); if (L.length > 80) L.shift();
    if (tab !== chat.tab || !q('drawer').classList.contains('open')) { chat.unread[tab]++; paintUnread(); }
    if (tab === chat.tab) paintChat();
  }
  function paintUnread() {
    for (const k of ['global', 'team']) { const u = q('u-' + k); if (u) u.textContent = chat.unread[k] ? ` ${Math.min(99, chat.unread[k])}` : ''; }
    const b = q('boardbtn'); if (b) b.dataset.unread = chat.unread.global + chat.unread.team ? '1' : '';
  }
  function paintChat() {
    const log = q('clog'); if (!log) return;
    log.innerHTML = chat[chat.tab].slice(-40).map(m => `<li class="${m.you ? 'you' : ''}"><b>${esc(m.you ? 'You' : m.who)}</b> ${esc(m.text)}</li>`).join('');
    log.scrollTop = log.scrollHeight;
  }
  function chatTab(tab) {
    chat.tab = tab;
    el.querySelectorAll('.wb-chat-tabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === tab));
    const sys = tab === 'system';
    q('clog').hidden = sys; q('feed').hidden = !sys; q('say').hidden = sys; q('saywhy').textContent = '';
    if (!sys) { chat.unread[tab] = 0; paintUnread(); paintChat(); } else paintFeed(true);
  }
  function wireChat() {
    el.querySelector('.wb-chat-tabs').addEventListener('click', e => { const b = e.target.closest('button[data-tab]'); if (b) chatTab(b.dataset.tab); });
    q('say').addEventListener('submit', e => {
      e.preventDefault();
      const inp = q('sayin'), why = q('saywhy');
      const r = window.ChatRules ? ChatRules.check(inp.value, { recent: chat.recent, lastAt: chat.lastAt }) : { ok: !!inp.value.trim(), text: inp.value.trim(), why: '' };
      if (!r.ok) { why.textContent = r.why || ''; return; }
      why.textContent = ''; inp.value = '';
      chat.lastAt = Date.now(); chat.recent.push({ text: r.text, at: chat.lastAt }); if (chat.recent.length > 5) chat.recent.shift();
      chatLine(chat.tab, 'You', r.text, true);
      // a simulated raider answers now and then
      if (Math.random() < 0.45) setTimeout(() => { if (el) simSay(chat.tab, ['lol', 'gg', 'true', 'focus the core', 'hi', 'same', 'nice'][Math.floor(Math.random() * 7)]); }, 1500 + Math.random() * 2500);
    });
    q('sayin').addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); e.target.blur(); if (keys) keys.focus(); } });
    timers.push(setInterval(() => { if (el && st && !st.defeatedAt && Math.random() < 0.55) simSay('global'); }, 7000));
    timers.push(setInterval(() => { if (el && st && !st.defeatedAt && Math.random() < 0.3) simSay('team'); }, 11000));
  }
  function simSay(tab, text) {
    let who;
    if (tab === 'team') { const ms = squad ? squad.members().filter(m => !m.you) : []; if (!ms.length) return; who = ms[Math.floor(Math.random() * ms.length)].name; }
    else { const rs = st ? st.raiders.filter(r => !r.you) : []; if (!rs.length) return; who = rs[Math.floor(Math.random() * rs.length)].name; }
    const pool = tab === 'team' ? SIM_TEAM : SIM_GLOBAL;
    chatLine(tab, who, text || pool[Math.floor(Math.random() * pool.length)], false);
  }

  // ---------- the team firewall (WorldBossRules.TEAM) ----------
  function paintTeam(s) {
    const T = s.team || { fw: 0, rootUntil: 0 }, t = now(), root = T.rootUntil > t;
    const fw = root ? 100 : T.fw;
    q('tfill').style.width = fw.toFixed(1) + '%';
    q('tmeter').setAttribute('aria-valuenow', Math.round(fw));
    q('tnum').textContent = root ? Math.ceil((T.rootUntil - t) / 1000) + 's' : Math.floor(T.fw) + '%';
    const on = root ? 'root' : T.fw >= 75 ? 'overclock' : T.fw >= 50 ? 'hardened' : '';
    const box = q('team');
    if (box.dataset.on !== on) {
      box.dataset.on = on;
      const tr = R.TEAM.tiers.find(x => x.id === on);
      q('tbuff').textContent = tr ? (on === 'hardened' ? 'Hardened: half damage to operators' : on === 'overclock' ? 'Hardened + Overclocked x1.2' : 'ROOT ACCESS x1.5') : '';
    }
  }

  // ---------- the team damage graph ----------
  // Every 5 s the raid's total and yours are noted; the result screen draws them as damage
  // per 15 s, the raid's bars with your part inside each one.
  let trace = [];
  function traceState(s) {
    const t = performance.now(), last = trace[trace.length - 1];
    if (last && t - last.t < 5000 && !s.defeatedAt) return;
    const mine = s.raiders.find(r => r.you);
    trace.push({ t, raid: s.raiders.reduce((a, r) => a + r.damage, 0), you: mine ? mine.damage : 0 });
    if (trace.length > 2000) trace = trace.slice(-2000);
  }
  function damageGraph() {
    if (trace.length < 3) return '';
    const W = 15000, t0 = trace[0].t, n = Math.max(1, Math.ceil((trace[trace.length - 1].t - t0) / W));
    const at = (t, k) => { let v = trace[0][k]; for (const p of trace) { if (p.t > t) break; v = p[k]; } return v; };
    const bins = Array.from({ length: n }, (_, i) => {
      const a = t0 + i * W, b = a + W;
      return { raid: Math.max(0, at(b, 'raid') - at(a, 'raid')), you: Math.max(0, at(b, 'you') - at(a, 'you')) };
    });
    const top = Math.max(1, ...bins.map(b => b.raid));
    const bw = 600 / n, H = 120;
    const bars = bins.map((b, i) => {
      const x = (i * bw + bw * 0.12).toFixed(1), w = (bw * 0.76).toFixed(1);
      const hr = (H * b.raid / top).toFixed(1), hy = (H * b.you / top).toFixed(1);
      return `<rect class="r" x="${x}" y="${(H - hr).toFixed(1)}" width="${w}" height="${hr}"><title>${fmt(b.raid)} raid damage, ${fmt(b.you)} yours</title></rect>` +
        `<rect class="y" x="${x}" y="${(H - hy).toFixed(1)}" width="${w}" height="${hy}"/>`;
    }).join('');
    const mins = Math.ceil(n * W / 60000);
    return `<figure class="wb-graph">
      <figcaption><span>Team damage every 15 s</span><span class="k"><i class="r"></i>Raid <i class="y"></i>You</span></figcaption>
      <svg viewBox="0 0 600 ${H}" preserveAspectRatio="none" role="img" aria-label="Raid damage per 15 seconds, peak ${fmt(top)}">${bars}</svg>
      <div class="ax"><span>0:00</span><span>${mins}:00</span></div>
    </figure>`;
  }

  // ---------- the raid around you ----------
  // A raider's big hit (combo tier 3 or more, or a crit) puts their name over them in the crowd
  // in their tier's colour, and the biggest ones get a card in the feed over the arena.
  const ntags = new Map();
  let lastTag = 0, lastCard = 0;
  function tierOf(t) { return Combat.TIERS[Math.max(0, Math.min(t | 0, Combat.TIERS.length - 1))]; }
  function bigHit(h) {
    const t = performance.now(), T = tierOf(h.tier);
    if (t - lastTag > 450 && ntags.size < 4 && !ntags.has(h.id)) {
      lastTag = t;
      const n = document.createElement('span');
      n.className = 'wb-ntag'; n.style.setProperty('--tc', T.color || 'var(--accent)');
      n.innerHTML = `${esc(h.name)} <b>${fmt(h.dmg)}</b>`;
      q('ntags').append(n);
      ntags.set(h.id, { n, until: t + 1400 });
    }
    if (h.tier >= 4 && t - lastCard > 1600) {
      lastCard = t;
      card({ who: h.name, what: `${T.name.toUpperCase()} hit`, dmg: h.dmg, color: T.color });
    }
  }
  // the feed cards over the arena: the four latest raid moments, each for 4 s
  function card(c) {
    const box = q('cards'); if (!box) return;
    const li = document.createElement('li');
    li.style.setProperty('--tc', c.color || 'var(--accent)');
    li.innerHTML = `<b>${esc(c.who)}</b><span>${esc(c.what)}</span>${c.dmg ? `<em>${fmt(c.dmg)}</em>` : ''}`;
    box.prepend(li);
    while (box.children.length > 4) box.lastChild.remove();
    setTimeout(() => li.classList.add('out'), 3600);
    setTimeout(() => li.remove(), 4000);
  }
  function placeTags() {
    if (!ntags.size || !scene) return;
    const t = performance.now(), W = q('stage').clientWidth;
    for (const [id, x] of ntags) {
      if (t > x.until) { x.n.remove(); ntags.delete(id); continue; }
      const p = scene.screen('raider:' + id, pt);
      if (!p) { x.n.style.visibility = 'hidden'; continue; }
      const w = x.n.offsetWidth;
      x.n.style.visibility = '';
      x.n.style.transform = `translate(${Math.max(4, Math.min(W - w - 4, p.x - w / 2)).toFixed(1)}px, ${(p.y - 24).toFixed(1)}px)`;
    }
  }

  // ---------- the charge ----------
  // Your words power up an orb that fires as one attack. Each word is still sent on its own, so the
  // scores stay exact; only the picture waits. The orb grows with every word and fires after CHARGE_N
  // words or a CHARGE_IDLE pause, and lands as one number with the words' damage added up.
  const CHARGE_N = 6, CHARGE_IDLE = 1500;
  let chg = null;
  function chargeWord(h) {
    chg ||= { n: 0, dmg: 0, letters: 0, tier: 0, crit: false, weak: false, shield: false, color: null, last: 0 };
    chg.n++; chg.dmg += h.dmg; chg.letters += h.letters || 0; chg.tier = Math.max(chg.tier, h.tier || 0);
    chg.crit ||= !!h.crit; chg.weak ||= !!h.weak; chg.shield ||= !!h.shield; chg.color = h.color || chg.color;
    chg.last = performance.now();
    if (chg.n === 1) tip('orb');
    if (scene) { scene.feed(); scene.charge(Math.min(1, chg.n / CHARGE_N), chg.tier); }
    if (chg.n >= CHARGE_N) releaseCharge();
  }
  function releaseCharge() {
    const c = chg; chg = null;
    if (!c || !el) return;
    const power = Math.min(1, c.n / CHARGE_N);
    const h = { you: true, kind: 'word', dmg: c.dmg, letters: c.letters, tier: c.tier, crit: c.crit, weak: c.weak, shield: c.shield, color: c.color, words: c.n };
    cSfx('shot' + Math.max(1, Math.min(4, c.tier + (power >= 1 ? 1 : 0))));
    if (power >= 1 && c.tier >= 3) cSfx('boom');
    if (scene) scene.release(c.tier, power, (x, y) => onImpact(h, x, y), h); else onImpact(h, null, null);
  }

  // a bolt landed: the number and the sound go where and when it hits
  function onImpact(h, x, y) {
    if (!el) return;
    if (h.you) {
      if (h.kind === 'spell') { number(h, x, y); return; }
      if (h.shield) sfx('shieldHit');
      else if (h.weak) sfx('weak');
      else if (h.crit || h.kind === 'block' || h.kind === 'return') sfx('crit');
      else sfx('hit', combo);
      number(h, x, y);
    } else {
      if (h.shield) sfx('shieldHit');
      else if (Math.random() < 0.3) sfx('raid');
      const t = performance.now();
      if (t - lastNum > 160) { lastNum = t; number(h, x, y); }
    }
  }

  function onEvent(e) {
    if (!el) return;
    if (e.type === 'shieldUp') { sfx('shieldUp'); pushFeed({ sys: true, text: `${NAME} put up a firewall` }); }
    if (e.type === 'shieldBreak') {
      sfx('shieldBreak'); pop('FIREWALL DOWN', 'cyan');
      pushFeed({ text: `${e.you ? 'You' : e.by} broke the firewall`, cls: e.you ? 'you' : 'shield' });
      card({ who: e.you ? 'You' : e.by, what: 'broke the firewall', color: '#3ee6ff' });
    }
    if (e.type === 'adds') { sfx('addSpawn'); pushFeed({ sys: true, text: `${NAME} spawned ${e.n} bugs` }); }
    if (e.type === 'addDown') pushFeed({ text: `${e.you ? 'You' : e.by} deleted a bug`, cls: e.you ? 'you' : 'add' });
    if (e.type === 'broken') {
      if (scene) scene.breakCharge(e.id);
      A.uncut(); sfx('shieldBreak'); sfx('stagger');
      pop('BROKEN', 'cyan');
      pushFeed({ text: `${e.you ? 'You' : e.by} broke the ${R.ATTACK_NAME.charge}. Kernel open for ${R.WEAK_MS / 1000}s`, cls: e.you ? 'you' : 'shield' });
      card({ who: e.you ? 'You' : e.by, what: `broke the ${R.ATTACK_NAME.charge}`, color: '#3ee6ff' });
    }
    if (e.type === 'cine' && !e.you) { watchCine(e); return; }
    if (e.type === 'impact' && e.kind === 'charge') {
      // it lands on you once your pause is over, after the wind-up you had left
      if (selAt) { selQ.push([now() - selAt, () => onEvent(e)]); return; }
      pushFeed({ text: `The ${R.ATTACK_NAME.charge} hit the raid`, cls: 'alert' });
      const t = now(), isDown = !!(squad && squad.down());
      const dmg = Math.round(CHARGE_DMG * R.teamGuard(st, t));
      if (squad) squad.raidHit(dmg, t);
      if (active() && !isDown) {
        const r = me ? me.hurt('slam') : { blocked: false };
        if (r.blocked) { sfx('impact', true); pop(r.reorient ? 'SAFE' : 'BLOCKED', 'cyan'); if (r.reorient) pushFeed({ text: safeLine(R.ATTACK_NAME.charge), cls: 'you' }); }
        else {
          if (!(me && me.status('purge'))) jamUntil = t + JAM_MS;
          if (!me) combo = 0;
          sess.fails++;
          if (squad) squad.hitMe(Math.round(dmg * keptK(r)), t);
          if (scene) scene.hurt();
          flashTint(); sfx('blockFail'); sfx('impact', false); pop('HIT', 'red');
        }
      }
      return;
    }
    if (e.type === 'impact') {
      pushFeed({ text: `${e.blocks} of ${e.of} raiders blocked the ${R.ATTACK_NAME[e.kind]}${e.stun ? `. Kernel open for ${R.WEAK_MS / 1000}s` : ''}`, cls: e.stun ? 'shield' : 'alert' });
      if (e.full) teamBlock(e);
      else if (e.stun) card({ who: `${e.blocks} of ${e.of}`, what: `blocked the ${R.ATTACK_NAME[e.kind]}`, color: '#3ee6ff' });
      if (myCovers[e.id]) pushFeed({ text: `You covered ${myCovers[e.id]} ${myCovers[e.id] === 1 ? 'teammate' : 'teammates'}`, cls: 'you' });
    }
    if (e.type === 'covered') pushFeed({ text: `${e.by} covered you`, cls: 'shield' });
    if (e.type === 'faceoff') foResult(e);
    if (e.type === 'team' && e.up) {
      const tr = R.TEAM.tiers.find(x => x.id === e.tier);
      if (tr) {
        pushFeed({ sys: true, text: `Team firewall ${tr.at}%: ${tr.name}. ${tr.text}` });
        card({ who: `Team ${tr.at}%`, what: tr.name, color: e.tier === 'root' ? '#ffd23d' : '#3ee6ff' });
        if (e.tier === 'root') { pop('ROOT ACCESS', 'amber'); sfx('shieldBreak'); simSay('global', 'ROOT ACCESS lets gooo'); }
        else sfx('shieldUp');
      }
    }
    if (e.type === 'defeat') pushFeed({ sys: true, text: `${NAME} is down. Last hit by ${e.you ? 'you' : e.by}` });
  }

  function number(h, x, y) {
    const layer = q('nums'); if (!layer) return;
    if (x === null || x === undefined) {
      const stg = q('stage');
      x = stg.clientWidth * (0.42 + Math.random() * 0.16); y = stg.clientHeight * (0.35 + Math.random() * 0.2);
    }
    const s = document.createElement('span');
    const big = h.crit || h.weak || h.kind === 'block' || h.kind === 'return' || (h.kind === 'spell' && h.dmg >= 60) || h.tier >= 3;
    s.className = 'dmg' + (h.you ? ' you' : '') + (h.you && big ? ' big' : '') + (h.shield ? ' sh' : '') + (h.kind === 'return' && h.you ? ' ret' : '') + (h.kind === 'spell' && h.you ? ' spell' : '') + (h.you && h.dmg >= 300 ? ' huge' : '');
    const tag = h.weak ? ` x${st && st.weak ? st.weak.mult : 2}` : h.crit ? ' crit' : '';
    s.textContent = '-' + h.dmg + (h.you ? tag : '');
    s.style.left = (x + (Math.random() - 0.5) * 70) + 'px';
    s.style.top = (y + (Math.random() - 0.5) * 44) + 'px';
    layer.append(s);
    while (layer.children.length > 28) layer.firstElementChild.remove();
    setTimeout(() => s.remove(), 1200);
  }
  let popT = 0;
  // Big callouts (the kernel opening, the firewall going down, a stagger, a lock-on) stay up
  // for 2 seconds and small ones (HIT, BLOCKED, +25) can't replace them, so they get read.
  const MAJOR = /^(KERNEL OPEN|FIREWALL DOWN|STAGGER|LOCKED ON|EXECUTION|UNBREAKABLE|BREAK IT|BROKEN)/;
  let popHold = 0;
  function pop(text, cls) {
    const p = q('pop'); if (!p) return;
    const t = performance.now(), major = MAJOR.test(text);
    if (t - popT < 350 && !major) return;
    if (!major && t < popHold) return;
    popT = t; popHold = major ? t + 1800 : 0;
    p.className = 'wb-pop ' + cls + (major ? ' long' : '');
    p.textContent = text;
    void p.offsetWidth; p.classList.add('go');
  }
  // the counter phrase's window: its letters at your speed, x1.3, plus 0.6 s to see it
  function winMs(word) { return Math.round((word.length / cps) * 1300 + 600); }
  // an attack that reached you: an orange smear across the arena for under half a second
  let smearT = 0;
  function smear() {
    const n = q('smear'); if (!n) return;
    const t = performance.now();
    if (t - smearT < 500) return;
    smearT = t;
    n.classList.remove('go'); void n.offsetWidth; n.classList.add('go');
  }
  // your integrity as four pips, bottom left of the arena; a pip you lose cracks and falls
  function paintLives() {
    const box = q('lives'); if (!box || !squad) return;
    const m = squad.me(), per = m.max / 4;
    const key = m.hp + (m.down ? 'd' : '');
    if (key === livesKey) return;
    const before = livesHp; livesKey = key; livesHp = m.hp;
    const lostPip = before > m.hp ? Math.floor((before - 0.01) / per) : -1;
    box.innerHTML = [0, 1, 2, 3].map(i => {
      const f = Math.max(0, Math.min(1, (m.hp - i * per) / per));
      return `<i class="${f <= 0 ? 'out' : ''}${i === lostPip && f < 1 ? ' lost' : ''}" style="--f:${f.toFixed(2)}"></i>`;
    }).join('');
    box.setAttribute('aria-label', `Integrity ${Math.ceil(m.hp / per)} of 4`);
  }
  let tintT = 0;
  function flashTint() {
    const n = q('tint'); if (!n) return;
    const t = performance.now();
    if (t - tintT < 400) return;
    tintT = t;
    n.classList.remove('go'); void n.offsetWidth; n.classList.add('go');
  }
  function tip(id) {
    if (seenTips.has(id) || tipQ.includes(id)) return;
    tipQ.push(id);
  }
  function paintTip(t) {
    const n = q('tip'); if (!n) return;
    if (t < tipUntil) return;
    const id = tipQ.shift();
    if (!id) { if (n.textContent) { n.textContent = ''; n.classList.remove('on'); } return; }
    seenTips.add(id);
    if (!training) try { localStorage.setItem('wpm-boss-tips', JSON.stringify([...seenTips])); } catch (e) {}
    n.textContent = TIPS[id];
    n.classList.add('on');
    tipUntil = t + 6500;
  }

  function meDamage() { const me = st && st.raiders.find(r => r.you); return me ? me.damage : 0; }
  function milestone(kind, v) {
    if (kind === 'dmg') {
      for (const m of DMG_MILESTONES) {
        const k = 'd' + m;
        if (v >= m * B.maxHp && !miles.has(k)) {
          miles.add(k);
          pushFeed({ text: `You've dealt ${+(m * 100).toFixed(2)}% of ${NAME}'s HP`, cls: 'mile' });
          sfx('milestone');
        }
      }
    } else if (kind === 'blocks') {
      if (BLOCK_MILESTONES.includes(v) && v > 1 && !miles.has('b' + v)) { miles.add('b' + v); pushFeed({ text: `You blocked ${v} attacks`, cls: 'mile' }); sfx('milestone'); }
    }
  }

  function pushFeed(h) {
    const t = new Date();
    feed.unshift({ ...h, time: t.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) });
    if (feed.length > 30) feed.length = 30;
    feedDirty = true;
  }
  function paintFeed(force) {
    if ((!feedDirty && force !== true) || !el) return;
    feedDirty = false;
    q('feed').innerHTML = feed.slice(0, 10).map(h => {
      const tm = `<span class="t">[${h.time}]</span> `;
      if (h.sys) return `<li class="sys">${tm}${esc(h.text)}</li>`;
      if (h.text) return `<li class="${h.cls || ''}">${tm}${esc(h.text)}</li>`;
      const tag = h.weak ? ` x${st && st.weak ? st.weak.mult : 2}` : h.crit ? ' crit' : '';
      return `<li class="${h.you ? 'you' : ''}">${tm}${esc(h.you ? 'You' : h.name)} hit ${h.shield ? 'the firewall ' : ''}for <b>${h.dmg}</b>${h.you ? tag : ''}</li>`;
    }).join('');
  }

  // a share is the part of all the raid's damage so far, so the whole board adds up to 100%
  function raidTotal() { return st.raiders.reduce((a, r) => a + r.damage, 0); }
  function rows(list, max, cols = 5) {
    const me = st.raiders.findIndex(r => r.you);
    const total = raidTotal();
    const top = list.slice(0, max).map((r, i) => [r, i]);
    if (me >= max) top.push(null, [st.raiders[me], me]);
    return top.map(x => {
      if (!x) return `<tr class="gap"><td colspan="${cols}">…</td></tr>`;
      const [r, i] = x;
      return `<tr class="${r.you ? 'you' : ''}"><td class="rank ${i < 3 ? 'top' : ''}">${i + 1}</td>
        <td class="who">${window.Avatar ? Avatar.img(r.you ? Avatar.mine() : Avatar.bot(r.name), 48, 20) : r.you ? `<img src="${UI.avatar(WPM.profile().avatar, 48)}" alt="" width="20" height="20">` : ''}${esc(r.name)}${r.you ? ' <span class="tag">You</span>' : ''}</td>
        <td class="r num">${fmt(r.damage)}</td><td class="r num dim">${fmt(r.blocks || 0)}</td><td class="r num dim">${share(r.damage, total)}</td></tr>`;
    }).join('');
  }
  function paintBoard() {
    q('board').innerHTML = rows(st.raiders, 10);
    // the corner board in the arena: the top three and you
    const me = st.raiders.findIndex(r => r.you);
    const list = st.raiders.slice(0, 3).map((r, i) => [r, i]);
    if (me >= 3) list.push([st.raiders[me], me]);
    q('mini').innerHTML = list.map(([r, i]) => `<li class="${i < 3 ? 'top' : ''}${r.you ? ' you' : ''}"><span class="r">${i + 1}</span><span class="n">${r.you ? 'You' : esc(r.name)}</span><b>${fmt(r.damage)}</b></li>`).join('');
  }
  // the scoreboard drawer: no argument toggles it
  function drawer(open) {
    const d = q('drawer'); if (!d) return;
    const on = open === undefined ? !d.classList.contains('open') : !!open;
    d.classList.toggle('open', on);
    d.inert = !on;
    q('boardbtn').setAttribute('aria-expanded', on);
    if (on) { if (chat.tab === 'system') paintFeed(true); else { chat.unread[chat.tab] = 0; paintUnread(); paintChat(); } }
  }

  function paintYou() {
    if (!st || !el) return;
    const i = st.raiders.findIndex(r => r.you);
    const me = st.raiders[i];
    const dmg = fmt(me ? me.damage : 0), ranked = me && me.damage;
    q('mydmg').textContent = dmg;
    q('rank').innerHTML = ranked ? `#${i + 1}<small> of ${st.raiders.length}</small>` : '-';
    const min = sess.active / 60000;
    const wpm = min > 0.05 ? Math.round(((sess.letters + sess.words) / 5) / min) : 0;
    q('wpm').textContent = wpm;
    q('acc').textContent = (sess.keys ? Math.round(100 * sess.good / sess.keys) : 100) + '%';
    q('blocks').textContent = sess.blocks;
    q('returns').textContent = sess.returns;
    q('adds').textContent = sess.adds;
    q('best').textContent = best;
    // the slim strip under the stack
    q('s-dmg').textContent = dmg;
    q('s-rank').textContent = ranked ? `#${i + 1}` : '-';
    q('s-of').textContent = ranked ? ` of ${st.raiders.length}` : ' rank';
    q('s-wpm').textContent = wpm;
    q('s-blocks').textContent = sess.blocks;
  }

  // ---------- defeat ----------
  function down(instant) {
    mech = []; target = null; typed = '';
    { const b = q('banner'); clearTimeout(b._t); b.hidden = true; }
    spellT.forEach(clearTimeout); spellT = [];
    if (me) me.closeOffer('down');
    el.querySelector('.boss-type').classList.add('is-done');
    paintChips(true); renderQueue();
    for (const n of labels.values()) n.remove();
    labels.clear();
    if (scene) { scene.setWeak(false); scene.defeat(instant); }
    // the last word: the music stops dead, the picture goes letterbox and slow, and the sound
    // comes back as the boss blows apart (Magician and Emperor in The Typing of the Dead)
    // the scene's death runs about 2.3 s before it blows (boss3d.js calls onBoom); this is the fallback
    if (!instant) { A.silence(); boomWant = true; q('lbox').classList.add('on'); timers.push(setTimeout(boom, 2700)); }
    else A.stop();
    if (!instant) document.dispatchEvent(new CustomEvent('buddy', { detail: 'boss-kill' }));
    clearTimeout(downTimer);
    downTimer = setTimeout(() => showResult(instant), instant ? 0 : 5000);
  }
  function boom() {
    if (!boomWant || !el) return;
    boomWant = false;
    sfx('defeat'); A.victory();
  }
  // The rewards are recorded when the result opens rather than at the kill, and
  // the block bonus follows a little later, so the site toasts don't all land at once.
  function showResult(instant) {
    if (!el) return;
    const r = record(true, true);
    const me = st.raiders.findIndex(x => x.you);
    const mineR = st.raiders[me];
    const mvp = st.raiders[0];
    const lastYou = !!(mineR && st.lastHit && st.lastHit === mineR.name);
    const who = (you, name) => (you ? 'You' : esc(name));
    let line = '';
    if (st.lastHit && mvp && (lastYou ? mvp.you : !mvp.you && st.lastHit === mvp.name)) {
      line = `${who(lastYou, st.lastHit)} landed the last hit and dealt the most damage with ${fmt(mvp.damage)}.`;
    } else {
      if (st.lastHit) line += `${who(lastYou, st.lastHit)} landed the last hit. `;
      if (mvp) line += `${who(mvp.you, mvp.name)} dealt the most damage with ${fmt(mvp.damage)}.`;
    }
    // being in the raid at the kill earns boss card 001; its back names this kill's top damage dealer (js/app/cards.js)
    if (sess && sess.words > 0 && !training && mvp && window.Lazy) {
      const top = mvp.you ? WPM.profile().name : mvp.name;
      Lazy.need('page:collection').then(() => window.Cards && Cards.earn('001', top)).catch(err => console.warn(err));
    }
    const box = q('down');
    box.hidden = false;
    q('stage').classList.add('is-down');
    const bonus = r ? r.bonus : 0;
    box.innerHTML = `
      <div class="boss-down-in" data-k="result">
        ${GameGuard.opHtml(true)}
        <h2>${esc(NAME)} is down</h2>
        <p class="wb-res-line">${line}</p>
        <div class="wb-res-main">
          <div><span>Your damage</span><b class="green">${fmt(mineR ? mineR.damage : 0)}</b></div>
          <div><span>Share</span><b>${share(mineR ? mineR.damage : 0, raidTotal())}</b></div>
          <div><span>Rank</span><b>#${me + 1}<small> of ${st.raiders.length}</small></b></div>
          ${r ? `<div><span>Coins</span><b class="gold">+${fmt(r.coins + bonus)}</b></div>
          <div><span>XP</span><b>+${fmt(r.xp + r.bonusXp)}</b></div>` : ''}
        </div>
        ${recapHtml()}
        <div class="wb-res-share">${GameGuard.shareHtml(shareLine(mineR ? mineR.damage : sess.dmg, true))}</div>
        ${r && bonus ? `<p class="wb-bonus">Coins include ${[
          r.blockCoins ? `${r.blockCoins} for ${sess.blocks} ${sess.blocks === 1 ? 'block' : 'blocks'}` : '',
          r.killCoins ? `${r.killCoins} for being there at the end` : '',
          r.squadCoins ? `${r.squadCoins} for saves and heals` : '',
        ].filter(Boolean).join(' and ')}.</p>` : ''}
        ${training ? trainedHtml() : ''}
        ${damageGraph()}
        <table class="boss-board"><thead><tr><th>#</th><th>Operator</th><th class="r">Damage</th><th class="r">Blocks</th><th class="r">Share</th></tr></thead><tbody>${rows(st.raiders, 3)}</tbody></table>
        ${squadTable()}
      </div>`;
    GameGuard.wire(box, shareLine(mineR ? mineR.damage : sess.dmg, true));
    if (instant) q('again').focus({ preventScroll: true });
    requestAnimationFrame(showWhole);
    GameGuard.operator(box);   // your operator in its win pose, right of the result (Gid, 4 Dec 2026)
  }
  // the fight recap (Gid, 4 Dec 2026): words and accuracy, blocks made and missed, dodges, the specials by name
  function recapHtml() {
    const sq = squad ? squad.stats() : null, acc = sess.keys ? Math.min(100, Math.round(100 * sess.good / sess.keys)) : 100;
    const sp = window.Combat && Combat.castLine ? Combat.castLine(sess.spells) : '';
    return `<div class="wb-res-more">
          <span><b>${fmt(sess.words)}</b> words at ${acc}%</span>
          <span><b>${best}</b> best combo</span>
          <span><b>${sess.blocks}</b> blocked, <b>${sess.fails}</b> missed</span>
          ${sq ? `<span><b>${sq.dodges}</b> ${sq.dodges === 1 ? 'dodge' : 'dodges'}</span>` : ''}
          <span><b>${sess.returns}</b> sent back</span>
          <span><b>${sess.adds}</b> bugs deleted</span>
        </div>
        <p class="wb-res-sp"><span>Specials</span>${sp ? esc(sp) : 'None cast'}</p>`;
  }
  // After the training raid: the division the site suggests from how you typed, and where to pick it
  function trainedHtml() {
    try { localStorage.setItem('wpm-boss-trained', '1'); } catch (e) {}
    const sug = window.Ops && Ops.suggest(), d = sug && window.Ops && Ops.division();
    const P = window.Combat && Combat.Perks, name = sug && P && P.byId(sug.id) ? P.byId(sug.id).name : sug && sug.id;
    if (!sug) return '';
    return `<div class="wb-trained">
      <h3>Training done</h3>
      <p>${d ? `You're in the ${esc(d.name)} division.` : `Suggested division: <b>${esc(name || sug.id)}</b>.`} ${esc(sug.why || '')}</p>
      <a class="btn out sm" href="#/profile">${d ? 'Divisions' : 'Pick a division'}</a>
    </div>`;
  }
  // the squad's damage, saves and heals, with the top guard and top medic called out
  function squadTable() {
    if (!squad) return '';
    const sq = squad.stats();
    const dmgOf = m => { const r = st.raiders.find(x => (m.you ? x.you : x.id === m.demoId)); return r ? r.damage : 0; };
    const rows = sq.members.map(m => ({ ...m, dmg: dmgOf(m) }));
    const top = k => { const b = rows.slice().sort((a, c) => c[k] - a[k])[0]; return b && b[k] > 0 ? b : null; };
    const g = top('saves'), h = top('heals'), d = top('dmg');
    const call = [d && `Top damage: ${d.you ? 'you' : esc(d.name)}`, g && `Top guard: ${g.you ? 'you' : esc(g.name)}`, h && `Top medic: ${h.you ? 'you' : esc(h.name)}`].filter(Boolean);
    return `<h3 class="wb-sqres">Your squad</h3>
      ${call.length ? `<p class="wb-sqcall">${call.join('. ')}.</p>` : ''}
      <table class="boss-board wb-sqtable"><thead><tr><th>Operator</th><th class="hide-sm">Division</th><th class="r">Damage</th><th class="r">Saves</th><th class="r">Heals</th></tr></thead>
      <tbody>${rows.map(m => `<tr class="${m.you ? 'you' : ''}"><td>${m.you ? 'You' : esc(m.name)}</td><td class="hide-sm">${esc(DIVN(m.division))}</td><td class="r">${fmt(m.dmg)}</td><td class="r">${m.saves}</td><td class="r">${fmt(m.heals)}</td></tr>`).join('')}</tbody></table>
      <p class="wb-sqline">You went down ${sq.downs} ${sq.downs === 1 ? 'time' : 'times'}, dodged ${sq.dodges} lock-${sq.dodges === 1 ? 'on' : 'ons'} and saved squadmates ${sq.saves} ${sq.saves === 1 ? 'time' : 'times'}.</p>`;
  }
  // The result and the New demo boss button below it must both be on screen.
  // If they aren't, the page scrolls the top of the fight, or the result itself
  // on a phone, to just under the site header.
  function showWhole() {
    if (!el) return;
    const res = q('result'), btn = q('over');
    if (!res || !btn) return;
    const head = document.querySelector('header.top');
    const hb = head ? Math.max(0, head.getBoundingClientRect().bottom) : 0;   // the fight strip scrolls away
    const top = res.getBoundingClientRect().top, bottom = btn.getBoundingClientRect().bottom;
    if (top >= hb && bottom <= innerHeight) return;
    const hp = Math.min(q('hpbox').getBoundingClientRect().top, q('stage').getBoundingClientRect().top);
    const to = bottom - (hp - hb - 8) <= innerHeight ? hp : top;
    const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    scrollTo({ top: scrollY + to - hb - 8, behavior: smooth ? 'smooth' : 'auto' });
  }
  function again() {
    clearTimeout(downTimer);
    if (st && st.defeatedAt && !recorded) record(true);
    const box = q('down');
    box.hidden = true; box.innerHTML = '';
    q('stage').classList.remove('is-down');
    q('lbox').classList.remove('on');
    el.querySelector('.boss-type').classList.remove('is-done');
    resetFight();
    if (scene) scene.revive();
    WorldBossNet.newBoss().then(s => onState(s, true));
    renderQueue();
    if (keys) keys.focus();
  }

  // One WPM.record per session: when the boss falls or when the player leaves.
  // Blocks earn 3 coins and 6 XP each (up to 60 coins) and being there at the end earns 20 coins.
  // With spaced set, the block bonus coins and XP follow 1.6s apart.
  let owed = [], owedT = [];
  function record(atKill, spaced, quiet) {
    if (recorded || !sess || !sess.keys) return null;
    recorded = true;
    const min = Math.max(sess.active, 1000) / 60000;
    const r = WPM.record({
      mode: training ? 'boss-training' : 'world-boss',
      rule: me ? me.rule : 'strict', fxWords: wfx ? wfx.stats().clean : 0,
      scoreK: (Combat.ruleScore ? Combat.ruleScore(me ? me.rule : 'strict', sess.good / sess.keys) : 1) * (Combat.hitScore && me ? Combat.hitScore(me.hitBreak) : 1),
      wpm: Math.round(((sess.letters + sess.words) / 5) / min),
      acc: Math.round(100 * sess.good / sess.keys),
      correct: sess.letters + sess.words,
      keys: sess.keys,
      ms: Math.round(Math.max(sess.active, 1000)),
      score: Math.round(sess.dmg || sess.letters),
    });
    if (atKill && sess.words > 0 && !training) WPM.track('boss_win', { dmg: Math.round(sess.dmg || 0) });
    r.blockCoins = Math.min(60, sess.blocks * 3);
    r.killCoins = atKill && sess.words > 0 && !training ? 20 : 0;
    // saving squadmates pays like blocking: 3 a save and 1 for every 10 integrity healed, up to 60
    const sq = squad ? squad.stats() : null;
    r.squadCoins = sq ? Math.min(60, sq.saves * 3 + Math.floor(sq.heals / 10)) : 0;
    r.bonus = r.blockCoins + r.killCoins + r.squadCoins;
    r.bonusXp = sess.blocks * 6;
    const give = [];
    if (r.bonus) give.push(() => WPM.addCoins(r.bonus, 'world boss'));
    if (r.bonusXp) give.push(() => WPM.addXP(r.bonusXp));
    if (spaced) {
      give.forEach((f, i) => {
        owed.push(f);
        owedT.push(setTimeout(() => { owed = owed.filter(x => x !== f); f(); }, 1600 * (i + 1)));
      });
    } else give.forEach(f => f());
    if (!atKill && !quiet && window.Toast) Toast('t-level', `${UI.icon('bolt', 'green')}<span>World boss: <b>${fmt(sess.dmg || sess.letters)}</b> damage, <b>+${r.xp + r.bonusXp}</b> XP</span>`, 4500);
    return r;
  }
  // ---------- the result when you end the raid yourself (Gid, 28 Nov 2026) ----------
  function shareLine(dmg, kill) {
    const t = UI.clock((performance.now() - sess.at) / 1000);
    return kill ? `${NAME} is down. I dealt ${fmt(Math.round(dmg))} damage with a ${best} combo on Stormtyper. Can you beat it?`
      : `I dealt ${fmt(Math.round(dmg))} damage to ${NAME} in ${t} with a ${best} combo on Stormtyper. Can you beat it?`;
  }
  function summary(r) {
    if (!sess) return null;
    const min = Math.max(sess.active, 1000) / 60000;
    const sq = squad ? squad.stats() : null;
    const left = st ? Math.max(0, 100 * st.hp / st.maxHp) : 0;
    return {
      label: training ? 'TRAINING OVER' : 'RAID OVER',
      title: `You left the ${training ? 'training raid' : 'raid'}`,
      sub: st ? `${NAME}, phase ${st.phase + 1} of ${NPH()}: ${R.PHASES[st.phase].name}, ${left < 1 ? left.toFixed(2) : left.toFixed(1)}% HP left` : NAME,
      stats: [
        ['Time played', UI.clock((performance.now() - sess.at) / 1000)],
        ['Damage dealt', Math.round(sess.dmg || sess.letters)],
        ['Words typed right', sess.words],
        ['wpm', sess.keys ? Math.round(((sess.letters + sess.words) / 5) / min) : 0],
        ['Accuracy', sess.keys ? Math.round(100 * sess.good / sess.keys) + '%' : '-'],
        ['Best combo', best],
        ['Blocks', sess.blocks],
        ['Covers', sess.covers],
        ['Sent back', sess.returns],
        ['Bugs deleted', sess.adds],
        ['Spells cast', sess.casts],
        sq ? ['Saves and heals', `${sq.saves}<small>${fmt(sq.heals)} healed</small>`] : null,
      ],
      xp: r ? r.xp + (r.bonusXp || 0) : 0,
      coins: r ? r.coins + (r.bonus || 0) : 0,
      rule: me && sess.keys && window.TypeOpts ? TypeOpts.scoreLine(me.rule, sess.good / sess.keys, me.hitBreak) : '',
      share: shareLine(sess.dmg || sess.letters, false),
      op: 'left',   // you left with the boss still up: your operator standing, not beaten
    };
  }

  // ---------- How to play: the empty space left of the column (Gid, 28 Nov 2026) ----------
  function guide(on, first) {
    const g = q('guide'); if (!g) return;
    const open = on === undefined ? g.hidden : !!on;
    g.hidden = !open;
    q('howbtn').setAttribute('aria-expanded', open);
    // on a wide screen the choice sticks; on a narrow one the guide covers the fight, so it's never saved
    if (!first && innerWidth >= 1600) TT.store.set('wpm-wb-guide', open ? 'open' : 'closed');
    if (!open && keys) keys.focus();
  }
  function guideHtml() {
    const lit = (cls, word, what) => `<li><span class="fw ${cls} gd-w">${word}</span><span>${what}</span></li>`;
    const tiers = Combat && Combat.TIERS ? Combat.TIERS : null;
    return `<aside class="wb-guide" id="wb-guide" data-k="guide" aria-label="How to play" hidden>
      <h2>How to play <button class="wb-guide-x" type="button" data-k="guidex" aria-label="Close How to play">&times;</button></h2>
      <p>Type the highlighted word and press Space. Each word deals one damage per letter. Everyone online hits the same boss.</p>
      <h3>Combo</h3>
      <p>Every word with no typo adds one to your combo. Higher combos multiply your damage. A typo or a wrong word drops it to the floor below: 0, 10, 25, 50, 75, 100, 150, 200. A hit you don't block keeps your combo but does 50% more damage, unless you turn on Hits drop your combo in Typing options: then it drops two floors and the run pays x1.10.</p>
      <ul class="gd-tiers">${(tiers || [[10, 'Pulse', 1.5], [25, 'Surge', 2], [50, 'Overdrive', 3], [100, 'Meltdown', 5], [200, 'Zero limit', 8]].map(x => ({ at: x[0], name: x[1], mult: x[2] })))
        .filter(t => t.at > 0).map(t => `<li><b>${t.at}</b><span>${esc(t.name)}</span><i>x${t.mult}</i></li>`).join('')}</ul>
      <h3>Lit words</h3>
      <p>Some words in your line light up. Their colour says what typing them does.</p>
      <ul class="gd-key">
        ${lit('t-block', 'block', 'An attack aimed at you. Type it before its timer runs out.')}
        ${lit('t-dodge', 'dodge', 'A lock-on. Type it to step out of the way.')}
        ${lit('t-assist', 'cover', "After you block, blocks the same attack for a teammate.")}
        ${lit('t-return', 'return', 'Sends a packet back for triple damage.')}
        ${lit('t-add', 'debug', `Deletes a bug before it heals ${esc(NAME)}.`)}
        ${lit('t-heal', 'heal', 'Heals, covers or revives a squadmate.')}
      </ul>
      <h3>Specials</h3>
      <p>Combo 10, 25, 50, 75 and 100 stop your typing and show that tier's specials. Type a name to cast it, or press Esc to skip. You have 10 seconds. Only you are paused, the raid fights on, and an attack coming at you keeps the time it had left.</p>
      <ul>
        <li><b>10</b>: data spike, safe mode, binary rain, echo pulse, cryo lock.</li>
        <li><b>25</b>: electro storm, glitch blade, packet storm, neon nova, hyper thread, system purge, combo shield, frenzy mode.</li>
        <li><b>Combo shield</b>: for 10 seconds a typo adds nothing to your combo and doesn't break it.</li>
        <li><b>Frenzy mode</b>: for 8 seconds your hits deal triple damage and clean words count twice for your combo. One miss ends it.</li>
        <li><b>100</b>: a cutscene that stops the whole raid, once each phase. Casting it puts your combo back to 0.</li>
      </ul>
      <h3>Play better</h3>
      <ul>
        <li>Type accurately before you type fast, since one typo costs a whole combo level.</li>
        <li>Type red words first, since a hit that lands takes a quarter of your integrity.</li>
        <li>Six clean words within 4.5 s stagger ${esc(NAME)}, and your next 3 hits deal double damage.</li>
        <li>While the kernel is open your hits deal double damage, or triple in Kernel panic.</li>
      </ul>
      <p class="gd-esc"><kbd>Esc</kbd> opens the menu, where you can end the raid. <kbd>Tab</kbd> opens the scoreboard.</p>
    </aside>`;
  }

  // pays a bonus still waiting on its timer, when the page goes away first
  function payOwed() {
    owedT.forEach(clearTimeout); owedT = [];
    const list = owed; owed = [];
    list.forEach(f => f());
  }

  // =====================================================================================================
  // ---------- battery (imp/battery, Art and Gid 28-29 Nov 2026; js/app/battery.js) ----------
  // Your bot's battery drains while you raid and with each hit you take. At 0% it flies out of the raid
  // and goes under repair. Typing nothing for 45 s (pauses, menus, the scoreboard, the countdown and the
  // result don't count) brings a 10 s warning while the boss locks on; then it shoots the bot out and the
  // battery drops to 0. Training raids, Art's account and streamer mode have neither. The cover shows the
  // raid bot's battery and lets you switch to a charged bot. This block is the only battery code in boss.js
  // apart from one-line calls marked "battery" in cover, begin, the key handlers, tick, makeSquad and unmount.
  // =====================================================================================================
  let batId = null, batLast = 0, batHud = '', idleT = null, idleEl = null, aimEl = null, idleSec = -1;
  let batOut = null, outEl = null, batT = 0, autoJoin = false, batHold = false;
  const BAT = () => window.Battery || null;
  const botName = id => (window.BotKit && BotKit.BOTS[id] ? BotKit.BOTS[id].name : 'Your bot');
  // the bot buttons on the cover and the lockout: a cell and the % or the repair countdown on each
  function botBtns(sel, only) {
    const Bt = BAT();
    return Object.keys(BotKit.BOTS).filter(b => BotKit.ownsBot(b) && (!only || only(b))).map(b => {
      const j = Bt.info(b);
      return `<button type="button" data-rbot="${b}" class="${b === sel ? 'on' : ''}${j.locked ? ' rep' : ''}" aria-pressed="${b === sel}"><b>${esc(botName(b))}</b>${Bt.cell(j, 'bat-sm')}<span data-bat-short="${b}">${esc(Bt.short(j))}</span></button>`;
    }).join('');
  }
  // ---- the cover ----
  function batCover() {
    const Bt = BAT(), box = q('bat'), join = q('join');
    if (!Bt || !box || !window.BotKit) return;
    const id = Bt.raidBotId(), i = Bt.info(id);
    if (i.exempt) {
      box.innerHTML = `<div class="wb-bat-me">Raiding with <b>${esc(botName(id))}</b><span class="wb-bat-pct">${esc(Bt.exText())}</span></div>`;
      join.disabled = false; return;
    }
    box.innerHTML = `<div class="wb-bat-me">Raiding with <b>${esc(botName(id))}</b>${Bt.cell(i, 'bat-lg')}<span class="wb-bat-pct" data-bat-line="${id}">${esc(Bt.status(i))}</span></div>
      ${window.Ops && Ops.bots().length > 1 ? `<div class="wb-bots" role="group" aria-label="Raid with" data-k="rbots">${botBtns(id)}</div>` : ''}
      ${i.locked ? Bt.panel(id) : ''}`;
    join.disabled = i.locked;
  }
  function batCoverWire() {
    const Bt = BAT(), box = q('bat');
    if (!Bt || !box) return;
    box.addEventListener('click', e => {
      const b = e.target.closest('[data-rbot]'); if (!b) return;
      Bt.setRaidBot(b.dataset.rbot); batCover(); TT.click(true);
      const j = q('join'); if (j && !j.disabled && matchMedia('(pointer: fine)').matches) j.focus({ preventScroll: true });
    });
    Bt.wire(box, () => { batCover(); sfx('blockOk'); });
    clearInterval(batT);
    batT = setInterval(() => { if (!el || started) return clearInterval(batT); if (Bt.refresh(q('bat'))) batCover(); }, 1000);
    batCover();
    // Rejoin after a lockout: straight back in with the bot just picked or repaired
    if (autoJoin) { autoJoin = false; if (!q('join').disabled) setTimeout(() => { const j = q('join'); if (j && !started) j.click(); }, 50); }
  }
  const batCanJoin = () => { const Bt = BAT(); return !Bt || !window.BotKit || !Bt.info(Bt.raidBotId()).locked; };
  // ---- the raid ----
  function batBegin() {
    const Bt = BAT();
    batOut = null; idleSec = -1; batHud = ''; batLast = performance.now();
    batId = Bt && !training && !Bt.exempt() && window.BotKit ? Bt.raidBotId() : null;
    if (batId) Bt.start(batId);
    idleT = Bt && !training && !Bt.exempt() ? Bt.idle() : null;
    batPaint(true);
  }
  // any key: the idle clock starts over, and a warning in progress is dodged
  function batKey() {
    if (batOut) return true;
    if (idleT && idleT.key()) { idleWarn(false); if (scene) scene.act('you', 'dodge'); }
    return false;
  }
  function batTick() {
    const pn = performance.now(), dt = Math.min(5000, pn - batLast); batLast = pn;   // a stall of up to 5 s still counts; longer gaps (sleep, a frozen tab) don't
    // the lockout, on the game clock: the screen shuts down first (GameGuard.shutdown), then the lockout card
    if (batOut) {
      if (!outEl && !batOut.sd && pn >= batOut.showAt) {
        batOut.sd = true; record(false); payOwed();
        const idle = batOut.why === 'idle';
        GameGuard.shutdown({ first: idle ? 'SYSTEM CRITICAL' : 'POWER CELL DEPLETED', boot: [idle ? '> bot recovered to the hangar' : '> bot docked in the hangar to charge'] })
          .then(() => { if (el && batOut) outShow(); });
      }
      return;
    }
    if (!BAT() || !started || batHold) return;
    // raid time: not the countdown, the result, a hidden tab or the Esc menu
    const live = !counting() && st && !st.defeatedAt && !document.hidden && !(window.GameGuard && GameGuard.open());
    if (batId && live) {
      const r = BAT().drain(dt);
      if (r && r.empty) { eject('battery'); return; }
      if (r && r.warn) batWarn(r.warn);
    }
    if (idleT) {
      const d = q('drawer'), r = idleT.step(dt, live && !selAt && !(d && d.classList.contains('open')), !!foE);
      if (r === 'warn') idleWarn(true);
      else if (r === 'knock') { eject('idle'); return; }
      if (idleT.state() === 'warn') idlePaint();
    }
    batPaint(false);
  }
  // a hit that reached your bot costs charge (squad 'hit' events for you)
  function batHit(e) {
    if (!batId || batOut || !e.who.you || e.shielded) return;
    const r = BAT().hit();
    if (r && r.empty) eject('battery');
    else if (r && r.warn) batWarn(r.warn);
    batPaint(false);
  }
  // the compact cell beside the integrity pips
  function batPaint(force) {
    const n = q('hbat'); if (!n) return;
    if (!batId) { n.hidden = true; return; }
    const i = BAT().info(batId), pc = BAT().pct(i), k = `${pc}${i.low}${i.crit}`;
    if (!force && k === batHud) return;
    batHud = k; n.hidden = false;
    n.classList.toggle('low', i.low && !i.crit); n.classList.toggle('crit', i.crit);
    const say = n.querySelector('.wb-hbat-say');
    n.innerHTML = `${BAT().cell(i, 'bat-sm')}<span>${pc}%</span>`;
    if (say) n.append(say); else n.insertAdjacentHTML('beforeend', '<span class="wb-hbat-say" aria-live="polite"></span>');
    n.setAttribute('aria-label', `Battery ${pc}%`);
  }
  function batWarn(w) {
    const n = q('hbat'), i = BAT().info(batId), mins = Math.max(1, Math.round(i.minutes));
    const text = w <= 0.05 ? `Battery ${Math.round(w * 100)}%: about ${mins} min` : `Battery low: ${Math.round(w * 100)}%`;
    batPaint(true);
    if (n) { const s = n.querySelector('.wb-hbat-say'); s.textContent = text; n.classList.add('say'); clearTimeout(n._t); n._t = setTimeout(() => n.classList.remove('say'), 4000); }
    pushFeed({ text: `${botName(batId)}'s battery is at ${Math.round(w * 100)}%. About ${mins} min of raiding left`, cls: 'alert' });
    batSfx(w <= 0.05 ? 'crit' : 'low');
  }
  // ---- the idle warning: a lock-on band at the top of the arena and a reticle on your bot ----
  function idleWarn(on) {
    if (!on) { if (idleEl) idleEl.remove(); if (aimEl) aimEl.remove(); idleEl = aimEl = null; idleSec = -1; return; }
    const stage = q('stage'); if (!stage) return;
    idleWarn(false);
    const ms = idleT.left();
    idleEl = document.createElement('div'); idleEl.className = 'wb-idle'; idleEl.setAttribute('role', 'alert');
    idleEl.innerHTML = `<b>Idle: the boss is locking on</b><em>${Math.ceil(ms / 1000)}</em><i><i style="width:100%"></i></i><span>Type to stay in the raid</span>`;
    aimEl = document.createElement('div'); aimEl.className = 'wb-idle-aim'; aimEl.setAttribute('aria-hidden', 'true');
    stage.append(idleEl, aimEl);
    if (scene) scene.lock('you', ms);
    sfx('warn'); sfx('windup', Math.min(2.5, ms / 1000));
    pushFeed({ text: `${NAME} is locking on to ${botName(batId)}. Type to stay in the raid`, cls: 'alert' });
    idlePaint();
  }
  const aimV = { x: 0, y: 0 };
  function idlePaint() {
    if (!idleEl) return;
    const ms = idleT.left(), s = Math.ceil(ms / 1000), total = BAT().TUNE.idleWarnMs;
    const em = idleEl.querySelector('em'); if (em.textContent !== String(s)) em.textContent = String(s);
    idleEl.querySelector('i i').style.width = (100 * ms / total).toFixed(1) + '%';
    if (s !== idleSec) { idleSec = s; if (s <= 3 && s > 0) sfx('warn'); }
    const p = scene && scene.screen('you', aimV);
    if (aimEl) { aimEl.hidden = !p; if (p) { aimEl.style.left = p.x + 'px'; aimEl.style.top = p.y + 'px'; } }
  }
  // ---- leaving the raid: the battery ran out (why 'battery') or the boss shot you out (why 'idle') ----
  function eject(why) {
    if (batOut) return;
    const ranFor = sess ? Math.round((performance.now() - sess.at) / 60000) : 0;
    batOut = { why, ranFor, showAt: performance.now() + (why === 'idle' ? 2200 : 3000) };
    idleWarn(false);
    if (batId) { if (why === 'idle') BAT().knockout(batId); else BAT().stop(); }
    if (WorldBossNet.sendLeave) WorldBossNet.sendLeave({ reason: why });
    tr('eject', why);
    // no more typing: the stack closes like at the end of a fight
    mech = []; target = null; typed = ''; soon = [];
    spellT.forEach(clearTimeout); spellT = [];
    if (me) me.closeOffer('out');
    el.querySelector('.boss-type').classList.add('is-done', 'bat-out');   // no "New demo boss" for a bot that's out
    q('stage').classList.add('bat-out');
    const hb = q('hbat'); if (hb) { hb.classList.remove('say'); clearTimeout(hb._t); }   // an old low-battery callout goes
    paintChips(true); renderQueue();
    for (const n of labels.values()) n.remove();
    labels.clear();
    if (scene && scene.eject) scene.eject(why === 'idle' ? 'knock' : 'drain');
    if (why === 'idle') { sfx('blockFail'); sfx('impact', false); flashTint(); pop('KNOCKED OUT', 'red'); }
    else { batSfx('down'); setTimeout(() => batSfx('lift'), 1000); pop('BATTERY EMPTY', 'red'); }
    pushFeed({ text: why === 'idle' ? `${NAME} shot ${botName(batId)} out of the raid` : `${botName(batId)} ran out of charge and left the raid`, cls: 'alert' });
    batPaint(true);
    GameGuard.stop();
  }
  function outShow() {
    const Bt = BAT(); if (!el || !batOut || !Bt) return;
    if (!outEl) { outEl = document.createElement('div'); outEl.className = 'wb-out'; outEl.setAttribute('role', 'dialog'); outEl.setAttribute('aria-modal', 'true'); outEl.setAttribute('aria-labelledby', 'wb-out-h'); el.append(outEl); outWire(); }
    const id = batId, i = Bt.info(id), nm = esc(botName(id));
    const others = Object.keys(BotKit.BOTS).filter(b => b !== id && BotKit.ownsBot(b) && !Bt.info(b).locked);
    outEl.innerHTML = `<div class="wb-out-card">
      <small>${batOut.why === 'idle' ? 'Knocked out for idling' : 'Battery empty'}</small>
      <h2 id="wb-out-h">${nm} left the raid</h2>
      <p>${batOut.why === 'idle' ? `No keys for ${Math.round((Bt.TUNE.idleMs + Bt.TUNE.idleWarnMs) / 1000)} seconds, so ${esc(NAME)} shot ${nm} out. Its battery is at 0%.` : `${nm} ran out of charge${batOut.ranFor ? ` after ${batOut.ranFor} min` : ''}.`}</p>
      ${Bt.panel(id, { big: true })}
      ${i.locked ? '' : `<div class="wb-out-row"><button type="button" class="btn" data-k="rejoin">Rejoin with ${nm}</button></div>`}
      ${others.length ? `<div class="wb-out-alt"><span class="label">Raid with another bot</span><div class="wb-bots" data-k="obots">${botBtns(null, b => others.includes(b))}</div></div>` : ''}
      <div class="wb-out-row"><a class="btn out" href="#/hangar">Hangar</a><a class="btn out" href="#/play">Other modes</a></div>
    </div>`;
    const f = outEl.querySelector('[data-k="rejoin"]') || outEl.querySelector('[data-bat-ad]:not([disabled])') || outEl.querySelector('[data-bat-rush]');
    if (f && matchMedia('(pointer: fine)').matches) f.focus({ preventScroll: true });
  }
  function outWire() {
    const Bt = BAT();
    Bt.wire(outEl, () => { sfx('blockOk'); outShow(); });
    outEl.addEventListener('click', e => {
      const b = e.target.closest('[data-rbot]');
      if (b) Bt.setRaidBot(b.dataset.rbot);
      if (b || e.target.closest('[data-k="rejoin"]')) { autoJoin = true; Router.reload(); }
    });
    timers.push(setInterval(() => { if (outEl && Bt.refresh(outEl)) outShow(); }, 1000));
  }
  function batEnd() {
    clearInterval(batT); batT = 0;
    if (batId && BAT() && !batOut) BAT().stop();
    idleWarn(false);
    batId = null; idleT = null; outEl = null; batOut = null;
  }
  // sounds made here, through the boss's effects bus: a low-battery chirp, a power-down and the thrusters
  function batSfx(kind) {
    if (!A || !A.on || !A.out) return;
    let o; try { o = A.out(); } catch (e) { return; }
    const ac = o && o.ac, bus = o && o.bus; if (!ac || !bus) return;
    const t = ac.currentTime + 0.01, g = ac.createGain(); g.connect(bus); g.gain.value = 0;
    const tone = (type, f0, f1, at, len, vol) => {
      const os = ac.createOscillator(), v = ac.createGain(); os.type = type;
      os.frequency.setValueAtTime(f0, at); if (f1 !== f0) os.frequency.exponentialRampToValueAtTime(f1, at + len);
      v.gain.setValueAtTime(0, at); v.gain.linearRampToValueAtTime(vol, at + 0.008); v.gain.setValueAtTime(vol, at + len * 0.7); v.gain.exponentialRampToValueAtTime(0.0001, at + len);
      os.connect(v).connect(g); os.start(at); os.stop(at + len + 0.05);
    };
    g.gain.setValueAtTime(1, t);
    if (kind === 'low') { tone('square', 988, 988, t, 0.09, 0.05); tone('square', 740, 740, t + 0.13, 0.12, 0.05); }
    else if (kind === 'crit') { for (let k = 0; k < 3; k++) tone('square', 740, 740, t + k * 0.11, 0.07, 0.055); }
    else if (kind === 'down') {
      // the power failing: a falling whine through a closing filter, with a stutter
      const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(5000, t); lp.frequency.exponentialRampToValueAtTime(180, t + 1.2);
      lp.connect(g); g.disconnect(); g.connect(bus);
      const os = ac.createOscillator(), v = ac.createGain(); os.type = 'sawtooth';
      os.frequency.setValueAtTime(620, t); os.frequency.exponentialRampToValueAtTime(48, t + 1.2);
      v.gain.setValueAtTime(0.0001, t); v.gain.exponentialRampToValueAtTime(0.09, t + 0.03);
      for (let k = 1; k < 6; k++) v.gain.setValueAtTime(k % 2 ? 0.02 : 0.08, t + 0.12 * k + 0.2);
      v.gain.exponentialRampToValueAtTime(0.0001, t + 1.25);
      os.connect(v).connect(lp); os.start(t); os.stop(t + 1.3);
    } else if (kind === 'lift') {
      // thrusters: filtered noise that swells and climbs away
      const len = 1.6, buf = ac.createBuffer(1, Math.floor(ac.sampleRate * len), ac.sampleRate), d = buf.getChannelData(0);
      for (let k = 0; k < d.length; k++) d[k] = Math.random() * 2 - 1;
      const src = ac.createBufferSource(); src.buffer = buf;
      const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.4; bp.frequency.setValueAtTime(300, t); bp.frequency.exponentialRampToValueAtTime(2400, t + len);
      const v = ac.createGain(); v.gain.setValueAtTime(0.0001, t); v.gain.exponentialRampToValueAtTime(0.11, t + 0.35); v.gain.exponentialRampToValueAtTime(0.0001, t + len);
      src.connect(bp).connect(v).connect(g); src.start(t); src.stop(t + len);
    }
    setTimeout(() => { try { g.disconnect(); } catch (e) {} }, 2200);
  }
  // tests: window._wb.bat
  function batHook() {
    if (!window._wb) return;
    window._wb.bat = {
      id: () => batId, info: () => batId && BAT().info(batId), out: () => batOut && { ...batOut },
      idle: () => idleT && { state: idleT.state(), ms: idleT.idleMs(), left: idleT.left() },
      // move the idle clock on, as if nothing was typed for ms
      hold: on => { batHold = !!on; },   // stops the drain and the idle clock (captures)
      idleFor: ms => { if (idleT) { const r = idleT.step(ms, true, false); if (r === 'warn') idleWarn(true); if (r === 'knock') eject('idle'); } },
      drain: ms => { if (!batId) return null; const r = BAT().drain(ms); if (r && r.empty) eject('battery'); else if (r && r.warn) batWarn(r.warn); batPaint(true); return r; },
      eject,
    };
  }

  function debugHook() {
    window._wb = {
      squad: () => squad,
      sceneCtl: () => scene,
      state: () => st,
      phase: () => st && st.phase,
      mech: () => mech.map(m => ({ kind: m.kind, id: m.id, word: m.word, due: m.due - now() })),
      stack: () => stack[0],
      line: n => stack.slice(0, n || 6),
      soon: () => soon.map(m => ({ kind: m.kind, id: m.id, word: m.word, opens: m.opens - now(), arrive: m.arrive - now(), placed: inLine.has(m.id) })),
      far: () => ({ far: WordFlow.far(flow), reach: reachMs(), speed: speed(), armed: [...armed.keys()] }),
      sess: () => ({ ...sess }),
      feed: () => feed.map(f => f.text),
      typed: () => typed,
      me: () => ({ ...sess, combo, best, critLeft, jam: Math.max(0, jamUntil - now()), lock: Math.max(0, lockUntil - now()) }),
      scene: () => scene && scene.info(),
      events: () => (st ? R.eventsAt(st, now()) : []),
      next: () => (st ? R.nextEventAt(st, now()) - now() : null),
      setFrac: f => { const d = WorldBossNet.demo(); if (d) d.setFrac(f); },
      jump: p => { const d = WorldBossNet.demo(); if (d) d.jumpTo(p); },
      simScale: x => { const d = WorldBossNet.demo(); if (d) d.simScale(x); },
      renderFx: (n, a, s) => A.renderFx(n, a, s),
      feed: () => feed.slice(0, 12).map(f => f.text || `${f.name} hit for ${f.dmg}`),
      misses: () => misses.slice(-20),
      combat: () => me && me.state(),
      setCombo: n => me && me.debug.setCombo(n),
      // word effects: put effect id on word i of your line (stills and tests), or read the counts
      wfx: (i, id) => { if (wfx) { while (i > 0 && tags[i]) i++; if (id) wfx.debugPut(i, id, stack); else wfx.clear(); renderQueue(); } return wfx && wfx.items().map(x => ({ pos: x.pos, id: x.id })); },
      fxStats: () => wfx && wfx.stats(),
      tagAt: i => !!tags[i],
      type: str => { for (const c of str) onChar(c); },
      slip: () => me && me.miss('typo'),     // a typo: one combo floor down
      hurtMe: () => me && me.hurt('test'),   // an unblocked hit: two floors down with Hits drop your combo on
      offer: ids => me && me.debug.offer(ids),
      // opens the specials selector for combo n (10, 25, 50, 75, 100); spx().type(name) picks
      select: (n, ids) => me && me.debug.select(n, ids),
      leadIn: (n, ms) => me && me.debug.soon(n, ms),   // combo n through the lead-in (ms: a longer one for stills)
      special: id => { const r = me && me.debug.special(id); if (r) runCast(r.spell, r); return !!r; },
      spx: () => spx && spx.sel,
      paused: () => !!selAt,
      team: () => { if (!team) makeTeam(); return team; },   // team-ups: state(), force(id, helper), mateNow()
      teamFree: () => teamFree(),
      teamHold: on => { if (on) { teamOn = true; selPause(true); } else { selPause(false); teamOn = false; } },   // tools: the hold a team-up's film plays under
      // casts a spell as if it had been offered and typed cleanly
      cast: id => { const sp = Combat.spell(id); if (!sp || !me) return false; me.debug.offer([id]); typed = ''; target = null; castSpell(sp, true); return true; },
      // a fizzle of it, as if typed with a typo; how picks the block or dodge ('shield' | 'swat' | 'dodge')
      fizzle: (id, how) => { const sp = Combat.spell(id); if (!sp || !scene) return false; cSfx('fizzle'); scene.fizzle(id, how); return true; },
      spells: () => Combat.SPELLS().map(x => x.id),
      fx: () => { const i = scene && scene.info(); return i && i.fx; },
      pause: on => scene && scene.pause(on),
      // the beam face-off: start one in ms, and what it's doing
      faceoff: (ms, focus) => { const d = WorldBossNet.demo(); return d && d.faceoffIn ? d.faceoffIn(ms || 0, focus) : null; },
      fo: () => ({ e: foE && { id: foE.id, start: foE.start - now(), charge: foE.charge - now(), clash: foE.clash - now(), resolve: foE.resolve - now(), end: foE.end - now(), words: foE.words },
        power: foPow, mine: { ...foMine }, swapped: !!foSaved, live: st && st.fo, scene: scene && scene.foInfo && scene.foInfo(), line: stack.slice(0, 6) }),
    };
  }

  function unmount() {
    batEnd();   // battery: the raid stops draining and the bot starts recharging
    GameGuard.stop();
    if (coverOff) { coverOff(); coverOff = null; }
    if (window.Typemaster) Typemaster.hide();
    if (!started) { el = null; WorldBossNet.use(WorldBossNet.LocalDemo); return; }
    started = false;
    record(!!(st && st.defeatedAt));
    payOwed();
    spellT.forEach(clearTimeout); spellT = [];
    if (spx) { spx.off(); spx = null; } selAt = 0;
    if (team) { team.dispose(); team = null; } teamOn = false;
    if (me) me.bus.clear();
    me = null; cSnd = null; words = null; chg = null;
    squadOffs.forEach(f => f()); squadOffs = [];
    if (squad) { squad.destroy(); squad = null; }
    offs.forEach(f => f()); offs = [];
    timers.forEach(clearInterval); timers = [];
    clearTimeout(downTimer);
    WorldBossNet.disconnect();
    WorldBossNet.use(WorldBossNet.LocalDemo);
    A.stop();
    if (scene) scene.dispose();
    labels.clear();
    delete window._wb;
    scene = null; keys = null; el = null; st = null;
  }

  // #/boss and #/boss/training are the same page, so moving between them mounts it again
  function update(params) { const root = el; if (!root) return; unmount(); root.innerHTML = ''; mount(root, params); }

  return { title: 'World boss', mount, unmount, update };
})());
