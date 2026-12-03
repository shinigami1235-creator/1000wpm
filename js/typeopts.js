// Typing options (Gid and Art, 30 Nov 2026): the combo rule, the word lists, the word effects and
// the Monkeytype-style display settings, saved per device as 'wpm-typing'. The settings page is
// js/app/settings.js (#/settings). Loaded on every page right after js/core.js.
//
//   TypeOpts.get(id), TypeOpts.set(id, value), TypeOpts.all()
//   TypeOpts.rule()                  'forgiving' | 'strict' | 'perfect' (Combat.RULES)
//   TypeOpts.clean(clean, ok)        whether a sent word counts as clean under the player's rule
//   TypeOpts.lists(mode)             the word lists turned on for a fight mode ('boss', 'rush', 'superboss'); party and
//                                    duel words come from the server's seed, the same for everyone
//   TypeOpts.setList(mode, id, on)
//   TypeOpts.themes(mode)            WordBank themes for that mode's own word stack
//   TypeOpts.pick(mode, opts)        WordBank.pick with those themes, multi-word entries split into words
//   TypeOpts.stream(mode, opts)      the same as an endless supply: { next(n), set(opts) }
//   TypeOpts.fx()                    the word effects turned on ([] with the switch off)
//   TypeOpts.fxRate()                chance a word gets an effect away from boss moves
//   TypeOpts.calm()                  Reduce flashing (shared with Breach, on unless turned off) or the OS setting
//   TypeOpts.typo(box)               a new wrong letter on screen: the error sound and flash, if on
//   TypeOpts.on(fn)                  called with (id, value) after every change
// Display settings apply as data-to-* attributes on <html>, styled in css/typeopts.css.
window.TypeOpts = (() => {
  const KEY = 'wpm-typing', CALM_KEY = 'wpm-breach-settings';

  // ---------- the settings, in page order ----------
  // Each: id, group, name, line (one short sentence for the page), values [[value, label]], def
  const GROUPS = [
    { id: 'rule', name: 'Combo rule' },
    { id: 'lists', name: 'Word lists' },
    { id: 'fx', name: 'Word effects' },
    { id: 'typing', name: 'Typing' },
    { id: 'look', name: 'Look' },
    { id: 'graphics', name: 'Graphics' },
    { id: 'sound', name: 'Sound and flashing' },
  ];
  const VOLS = Array.from({ length: 11 }, (_, i) => [String(i * 10), String(i * 10)]);   // 0 to 100 in 10s
  const OPTS = [
    { id: 'rule', group: 'rule', name: 'Combo rule', def: 'forgiving',
      values: [['forgiving', 'Forgiving'], ['strict', 'Strict'], ['perfect', 'Perfect']],
      lines: {
        forgiving: 'A wrong letter you fix with backspace costs nothing. Only a word sent wrong drops your combo a floor.',
        strict: 'Any wrong key in a word drops your combo a floor when you send it, even if you fixed it.',
        perfect: 'The first wrong key breaks your combo to 0 straight away, with no floors to catch it.',
      },
      line: 'Every rule ranks on its own board. Duels always play Strict.' },
    // Art via Gid, 3 Dec 2026: off by default; Combat.HIT_KEPT_DMG and Combat.HIT_BREAK_SCORE in combo.js
    { id: 'hitBreak', group: 'rule', name: 'Hits drop your combo', def: 'off', values: [['off', 'Off'], ['on', 'On']],
      line: 'On, a boss hit you didn\'t block drops your combo two floors and the run pays x1.10. Off, your combo stays and the hit does 50% more damage. World Boss, Boss Rush and Superboss.' },
    { id: 'fx', group: 'fx', name: 'Word effects', def: 'on', values: [['on', 'On'], ['off', 'Off']],
      line: 'Now and then a word ahead is fogged, flipped or glitched, and typing it clean deals bonus damage.' },
    { id: 'fxRate', group: 'fx', name: 'How often', def: 'normal', values: [['rare', '1 in 40'], ['normal', '1 in 25'], ['often', '1 in 15']],
      line: 'One word in this many gets an effect. Boss moves add their own on top.' },
    { id: 'backspace', group: 'typing', name: 'Backspace', def: 'on', values: [['on', 'On'], ['off', 'Off']],
      line: 'With it off every word goes as you typed it.' },
    { id: 'typo', group: 'typing', name: 'Wrong letters', def: 'red', values: [['red', 'Red'], ['below', 'Show what I typed'], ['hide', 'Hide']],
      line: 'Show what I typed puts your wrong key under the letter. Hide shows no mistakes until the word is sent.' },
    { id: 'extra', group: 'typing', name: 'Extra letters', def: 'show', values: [['show', 'Show'], ['hide', 'Hide']],
      line: 'Letters typed past the end of a word.' },
    { id: 'typed', group: 'typing', name: 'Typed words', def: 'keep', values: [['keep', 'Keep'], ['fade', 'Fade'], ['hide', 'Hide']],
      line: 'The words you already sent on the line above.' },
    // Gid, 4 Dec 2026: "maybe give options to have 2 lines only, present and next. or even just the current line only"
    { id: 'lines', group: 'typing', name: 'Word lines', def: '3', values: [['3', '3 lines'], ['2', '2 lines'], ['1', '1 line']],
      line: '2 lines shows the line you\'re on and the next one. 1 line shows only the line you\'re on. The arena gets the room.' },
    { id: 'caps', group: 'typing', name: 'Caps Lock warning', def: 'on', values: [['on', 'On'], ['off', 'Off']],
      line: 'Shows CAPS LOCK over the words while it is on.' },
    { id: 'caret', group: 'look', name: 'Caret', def: 'line', values: [['line', 'Line'], ['block', 'Block'], ['under', 'Underline'], ['off', 'Off']] },
    { id: 'size', group: 'look', name: 'Word size', def: 'm', values: [['s', 'Small'], ['m', 'Normal'], ['l', 'Large'], ['xl', 'Huge']] },
    { id: 'font', group: 'look', name: 'Font', def: 'mono', values: [['mono', 'JetBrains Mono'], ['term', 'Share Tech Mono'], ['sans', 'Chakra Petch']] },
    // Art, 1 Dec 2026: the World Boss as an ops console. Same fight, same rewards; only the look changes
    { id: 'display', group: 'look', name: 'Display mode', def: 'combat', values: [['combat', 'Combat'], ['terminal', 'Terminal']],
      line: 'Terminal shows the World Boss and the Superbosses as text panels, bars and a live log, with no 3D, camera moves or explosions. It runs on any laptop. F2 switches it in a fight.' },
    // Gid, 3 Dec 2026: Terminal mode stayed green on a black theme. Theme follows the site colours; the rest pick one
    { id: 'termColor', group: 'look', name: 'Terminal colour', def: 'theme', values: [['theme', 'Theme'], ['green', 'Green'], ['lime', 'Lime'], ['cyan', 'Cyan'], ['blue', 'Blue'], ['amber', 'Amber'], ['white', 'White'], ['purple', 'Purple']],
      line: 'The text and line colour of Terminal mode. Theme uses the colour of your site theme.' },
    // Gid, 4 Dec 2026: pin the 3D quality instead of letting it adapt. AdaptiveQuality (js/room/aq.js) reads gfx() below
    { id: 'gfx', group: 'graphics', name: 'Graphics', def: 'auto', values: [['auto', 'Auto'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High']],
      line: 'Auto drops the resolution and the extras when frames run slow and brings them back when they don\'t. Low, Medium and High stay where you put them. Low suits a laptop with no graphics card.' },
    // the site's sound switch (TT.soundOn, the speaker button in the menu), and a volume for each kind of sound (Gid, 4 Dec 2026)
    { id: 'sound', group: 'sound', name: 'Sound', def: 'on', values: [['on', 'On'], ['off', 'Off']],
      line: 'Every sound on the site. The speaker button in the menu does the same.' },
    { id: 'volMusic', group: 'sound', name: 'Music', def: '100', range: true, values: VOLS, line: 'The fight music and the 100-combo cutscenes.' },
    { id: 'volFx', group: 'sound', name: 'Effects', def: '100', range: true, values: VOLS, line: 'Shots, hits, spells, blocks, alerts and key clicks.' },
    { id: 'volVoice', group: 'sound', name: 'Voices', def: '100', range: true, values: VOLS, line: 'Boss roars and the crowd.' },
    { id: 'clicks', group: 'sound', name: 'Key sounds', def: 'on', values: [['on', 'On'], ['off', 'Off']],
      line: 'The click of your keyboard on every key.' },
    { id: 'errSound', group: 'sound', name: 'Sound on a wrong key', def: 'off', values: [['on', 'On'], ['off', 'Off']] },
    { id: 'errFlash', group: 'sound', name: 'Flash on a wrong key', def: 'off', values: [['on', 'On'], ['off', 'Off']],
      line: 'The word line shakes red. With Reduce flashing on it only turns red.' },
    { id: 'calm', group: 'sound', name: 'Reduce flashing', def: 'on', values: [['on', 'On'], ['off', 'Off']],
      line: 'Softer flashes in every fight. Effects that flicker slow to a fade.' },
  ];

  // ---------- word lists ----------
  // basic is always on. Each list names the WordBank themes it adds; count is filled from WordBank.
  const LISTS = [
    { id: 'basic', name: 'Basic 200', line: 'The 200 most used English words.', themes: ['basic'], fixed: true },
    { id: 'band1', name: 'Common 1k', line: 'The 1,000 most used words.', themes: ['band1'], band: true },
    { id: 'band2', name: 'Common 2.5k', line: 'Words 1,001 to 2,500.', themes: ['band2'], band: true },
    { id: 'band3', name: 'Common 4.5k', line: 'Words 2,501 to 4,500.', themes: ['band3'], band: true },
    { id: 'band4', name: 'Common 6.5k', line: 'Words 4,501 to 6,500.', themes: ['band4'], band: true },
    { id: 'band5', name: 'Common 8k', line: 'Words 6,501 to 8,000.', themes: ['band5'], band: true },
    { id: 'long', name: 'Long words', line: '9 to 14 letters.', themes: ['long'] },
    { id: 'hard', name: 'Hard spelling', line: 'Words people misspell, like necessary and rhythm.', themes: ['hard'] },
    { id: 'packs', name: 'Themed packs', line: 'Cyber, keyboards, gaming, space, music and 6 more.', themes: ['cyber', 'keyboards', 'gaming', 'nature', 'food', 'space', 'city', 'music', 'science', 'mythic', 'verbs'] },
    { id: 'phrases', name: 'Phrases', line: 'Two to four words that go together.', themes: ['phrases'], multi: true },
    { id: 'punctuation', name: 'Punctuation', line: 'Brackets, quotes, commas and symbols.', themes: ['punctuation'], multi: true, drill: true },
    { id: 'numbers', name: 'Numbers', line: 'Digits, times and scores.', themes: ['numbers'], multi: true, drill: true },
    { id: 'quotes', name: 'Sentences', line: 'Whole sentences with capitals and full stops.', themes: ['quotes'], multi: true, drill: true },
  ];
  // the fight modes with their own word stack, and the lists each starts with.
  // drills: false where the mode's stack takes lowercase letters only (the Superboss)
  const MODES = [
    { id: 'boss', name: 'World Boss', def: ['basic'] },
    { id: 'rush', name: 'Boss Rush', def: ['basic'] },
    // Art's reels use the 1,000 most common words, so his stream fight starts with them on
    { id: 'superboss', name: 'Superboss', def: ['basic', 'band1'], drills: false },
  ];

  // ---------- word effects ----------
  // id, name, line for the page, bonus: extra damage on a word with it typed clean
  const FX = [
    { id: 'crossed', name: 'Crossed out', line: 'A red line through the word.', bonus: 0.2 },
    { id: 'fog', name: 'Fog', line: 'The word blurs behind haze.', bonus: 0.3 },
    { id: 'flicker', name: 'Flicker', line: 'The word fades in and out.', bonus: 0.3 },
    { id: 'drift', name: 'Drift', line: 'The word sways off the line.', bonus: 0.2 },
    { id: 'scramble', name: 'Scrambled', line: 'Its letters land scrambled and sort themselves out before you reach it.', bonus: 0.3 },
    { id: 'redacted', name: 'Redacted', line: 'A black bar covers it until it is the next word.', bonus: 0.4 },
    { id: 'mirror', name: 'Mirrored', line: 'The word reads backwards.', bonus: 0.5 },
    { id: 'upside', name: 'Upside down', line: 'The word is flipped top to bottom.', bonus: 0.5 },
    { id: 'vanish', name: 'Vanishing', line: 'It fades out as you start typing it, so you finish from memory.', bonus: 0.6 },
    // boss: only Sovereign Protocol's weapons bring these, never the random rolls (js/app/combat/wordfx.js)
    { id: 'slice', name: 'Sliced', line: 'When you reach it, a sword cut takes off half the word: the top or bottom (+40%) or the left or right (+60%).', bonus: 0.6, boss: true },
    { id: 'gap', name: 'Knocked out', line: 'A blade knocks one letter out, so you type the letter that fits.', bonus: 0.5, boss: true },
  ];
  const RATES = { rare: 1 / 40, normal: 1 / 25, often: 1 / 15 };

  // ---------- store ----------
  const DEF = {};
  for (const o of OPTS) DEF[o.id] = o.def;
  let S = {};
  try { S = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { S = {}; }
  const valid = (id, v) => { const o = OPTS.find(x => x.id === id); return !o || o.values.some(x => x[0] === v); };
  function get(id) {
    if (id === 'calm') return calmSaved() ? 'on' : 'off';
    if (id === 'sound') return !window.TT || TT.soundOn() ? 'on' : 'off';
    const v = S[id];
    return v !== undefined && valid(id, v) ? v : DEF[id];
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
  const subs = new Set();
  function emit(id, v) { for (const f of subs) { try { f(id, v); } catch (e) { console.warn(e); } } }
  function set(id, v) {
    if (id === 'calm') {
      // Reduce flashing lives in the Breach settings, where every fight already reads it
      let b = {};
      try { b = JSON.parse(localStorage.getItem(CALM_KEY) || '{}') || {}; } catch (e) {}
      b.reduceFlash = v === 'on';
      try { localStorage.setItem(CALM_KEY, JSON.stringify(b)); } catch (e) {}
    } else if (id === 'sound') {
      // the same switch as the speaker button: TT keeps it, and every engine follows the event
      if (!window.TT || (v !== 'on' && v !== 'off')) return;
      TT.setSound(v === 'on');
      dispatchEvent(new CustomEvent('wpm-sound', { detail: { on: v === 'on' } }));
    } else { if (!valid(id, v)) return; S[id] = v; save(); }
    apply(); emit(id, v);
  }
  function calmSaved() { try { const b = JSON.parse(localStorage.getItem(CALM_KEY) || '{}'); return b.reduceFlash !== false; } catch (e) { return true; } }
  const osCalm = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

  // ---------- rule ----------
  const rule = () => get('rule');
  const clean = (c, ok) => (window.Combat && Combat.wordClean ? Combat.wordClean(rule(), c, ok) : (rule() === 'forgiving' ? !!ok : !!c && ok !== false));

  // ---------- lists ----------
  const modeOf = m => MODES.find(x => x.id === m) || MODES[0];
  function lists(m) {
    const mode = modeOf(m), saved = S.lists && S.lists[mode.id];
    const on = Array.isArray(saved) ? saved.filter(id => LISTS.some(l => l.id === id)) : mode.def.slice();
    if (!on.includes('basic')) on.unshift('basic');
    return mode.drills === false ? on.filter(id => !LISTS.find(l => l.id === id).drill) : on;
  }
  function setList(m, id, on) {
    const l = LISTS.find(x => x.id === id);
    if (!l || l.fixed) return;
    const cur = new Set(lists(m));
    if (on) cur.add(id); else cur.delete(id);
    S.lists = { ...(S.lists || {}), [modeOf(m).id]: LISTS.map(x => x.id).filter(x => cur.has(x)) };
    save(); emit('lists', m);
  }
  // Basic and the common bands come up three times as often as an extra list, so turning on one
  // pack makes it about a quarter of your words instead of half.
  function themes(m) {
    const out = [];
    for (const id of lists(m)) {
      const l = LISTS.find(x => x.id === id);
      // weights in elevenths, so the 11 packs share one list's weight
      const w = l.fixed || l.band ? 33 : l.themes.length > 1 ? 1 : 11;
      for (const t of l.themes) for (let i = 0; i < w; i++) out.push(t);
    }
    return out;
  }
  // WordBank.pick for a mode's stack: multi-word entries come back as their words in order
  function pick(m, o = {}) {
    if (!window.WordBank) return [];
    const th = themes(m);
    const got = WordBank.pick({ ...o, theme: th.length ? th : 'basic' });
    if (o.split === false) return got;
    const out = [];
    for (const w of got) for (const p of String(w).split(/\s+/)) if (p) out.push(p);
    return out;
  }

  // an endless supply for a word stack, like WordBank.stream: { next(n), set(opts) }
  function stream(m, opts = {}) {
    let o = { ...opts };
    return { next: (n = 1) => pick(m, { ...o, count: n }), set(x) { o = { ...o, ...x }; }, opts: () => ({ ...o }) };
  }

  // the line on a results card: the rule, the accuracy behind Forgiving's share and the multiplier
  const RULE_NAME = { forgiving: 'Forgiving', strict: 'Strict', perfect: 'Perfect' };
  function scoreLine(r, acc, hb = false) {
    r = window.Combat && Combat.ruleOf ? Combat.ruleOf(r) : r;
    const k = window.Combat && Combat.ruleScore ? Combat.ruleScore(r, acc) : 1;
    const a = acc > 1 ? Math.round(acc) : Math.round(acc * 100);
    // hb: Hits drop your combo, for the modes that use it (left out: the player's own setting is not shown)
    const h = hb && window.Combat && Combat.hitScore ? Combat.hitScore(true) : 1;
    return `${RULE_NAME[r] || r}${r === 'forgiving' ? ` at ${a}% accuracy` : ''}${h > 1 ? ', hits drop your combo' : ''}: score, coins and XP x${(k * h).toFixed(2)}`;
  }

  // ---------- effects ----------
  // effects that start switched off (Art via Gid, 3 Dec 2026: Upside down; Gid, 4 Dec: Mirrored); S.fxOn lists the ones a player turned on
  const FX_DEF_OFF = new Set(['upside', 'mirror']);   // Gid, 4 Dec 2026: Mirrored off too ("they annoy me")
  function fxOn(id) { return FX_DEF_OFF.has(id) ? !!(S.fxOn && S.fxOn.includes(id)) : !(S.fxOff && S.fxOff.includes(id)); }
  function setFx(id, on) {
    const key = FX_DEF_OFF.has(id) ? 'fxOn' : 'fxOff', list = new Set(S[key] || []);
    if (on === (key === 'fxOn')) list.add(id); else list.delete(id);
    S[key] = [...list]; save(); emit('fxOne', id);
  }
  const fx = () => (get('fx') === 'on' ? FX.filter(f => fxOn(f.id)).map(f => f.id) : []);
  const fxRate = () => RATES[get('fxRate')] || RATES.normal;

  // ---------- display ----------
  const root = document.documentElement;
  // Terminal mode's one colour (css/terminal.css mixes its lines, dim text and backgrounds from it)
  const TERM = { green: '#39ff88', lime: '#8cff58', cyan: '#1ee0f0', blue: '#5cc8ff', amber: '#ffb000', white: '#e8f0f2', purple: '#b48cff' };
  function apply() {
    for (const id of ['backspace', 'typo', 'extra', 'typed', 'caret', 'size', 'font', 'errFlash', 'caps', 'lines']) root.setAttribute('data-to-' + id.toLowerCase(), get(id));
    const tc = TERM[get('termColor')];
    if (tc) { root.style.setProperty('--term-acc', tc); root.style.setProperty('--term-acc-rgb', [1, 3, 5].map(i => parseInt(tc.slice(i, i + 2), 16)).join(',')); }
    else { root.style.removeProperty('--term-acc'); root.style.removeProperty('--term-acc-rgb'); }
    root.toggleAttribute('data-term-acc', !!tc);
    root.toggleAttribute('data-to-calm', calm());
    if (window.WPMAudio && WPMAudio.mix) WPMAudio.mix({ music: get('volMusic'), fx: get('volFx'), voice: get('volVoice') });
    if (window.AdaptiveQuality && AdaptiveQuality.repin) AdaptiveQuality.repin();
  }
  // the Graphics setting as AdaptiveQuality takes it: null for Auto, else the resolution scale and detail it holds
  const GFX = { low: { level: 'low', scale: 0.6, detail: 0.4 }, medium: { level: 'medium', scale: 0.8, detail: 0.65 }, high: { level: 'high', scale: 1, detail: 1 } };
  const gfx = () => GFX[get('gfx')] || null;
  const calm = () => calmSaved() || osCalm();

  // a new wrong letter in a word line or a typing box
  let ac = null, lastTypo = 0;
  function typo(box) {
    const t = performance.now();
    if (t - lastTypo < 60) return;
    lastTypo = t;
    if (get('errFlash') === 'on' && box) {
      // on the box that holds the line, since the word line itself is redrawn on every key
      box.classList.remove('to-err'); void box.offsetWidth; box.classList.add('to-err');
      clearTimeout(box.__toErr); box.__toErr = setTimeout(() => box.classList.remove('to-err'), 400);
    }
    if (get('errSound') === 'on' && window.TT && TT.soundOn && TT.soundOn()) buzz();
  }
  // a short low buzz, quieter than the key click
  function buzz() {
    try {
      ac ||= (window.WPMAudio ? WPMAudio.ctx() : new (window.AudioContext || window.webkitAudioContext)());
      if (ac.state === 'suspended') ac.resume();
      const t = ac.currentTime, o = ac.createOscillator(), f = ac.createBiquadFilter(), g = ac.createGain();
      o.type = 'square'; o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(95, t + 0.09);
      f.type = 'lowpass'; f.frequency.value = 900;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.09, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
      o.connect(f).connect(g).connect(WPMAudio.out(ac, 'fx')); o.start(t); o.stop(t + 0.12);
    } catch (e) { /* no audio */ }
  }

  // a word effect landing ahead in the line: short and quiet, one voice per family, on the site's sound switch
  //   fog: a low hiss swelling in    crossed: a pen scratch    scramble, flicker, redacted: digital chirps
  //   drift, mirror, upside: a soft rising tone    vanish: a high shimmer    slice: a blade swish    gap: a metal clink
  const FX_VOICE = { fog: 'hiss', crossed: 'scratch', scramble: 'chirp', flicker: 'chirp', redacted: 'chirp', drift: 'whoop', mirror: 'whoop', upside: 'whoop', vanish: 'shimmer', slice: 'swish', gap: 'clink' };
  let noiseBuf = null;
  function fxSound(id) {
    if (!(window.TT && TT.soundOn && TT.soundOn())) return;
    try {
      ac ||= (window.WPMAudio ? WPMAudio.ctx() : new (window.AudioContext || window.webkitAudioContext)());
      if (ac.state === 'suspended') ac.resume();
      const t = ac.currentTime, v = FX_VOICE[id] || 'chirp', out = ac.createGain();
      out.gain.value = 0.55; out.connect(WPMAudio.out(ac, 'fx'));
      const env = (g, a, peak, d) => { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); };
      const noise = () => {
        if (!noiseBuf || noiseBuf.sampleRate !== ac.sampleRate) { noiseBuf = ac.createBuffer(1, ac.sampleRate * 0.6, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
        const s = ac.createBufferSource(); s.buffer = noiseBuf; return s;
      };
      if (v === 'swish') {
        const s = noise(), f = ac.createBiquadFilter(), g = ac.createGain();
        f.type = 'bandpass'; f.Q.value = 2.2; f.frequency.setValueAtTime(5200, t); f.frequency.exponentialRampToValueAtTime(900, t + 0.18);
        env(g, 0.02, 0.11, 0.17);
        s.connect(f).connect(g).connect(out); s.start(t); s.stop(t + 0.3);
      } else if (v === 'clink') {
        for (const [fq, d, pk] of [[2350, 0.22, 0.05], [3720, 0.14, 0.03]]) {
          const o = ac.createOscillator(), g = ac.createGain();
          o.type = 'triangle'; o.frequency.setValueAtTime(fq, t); env(g, 0.004, pk, d);
          o.connect(g).connect(out); o.start(t); o.stop(t + d + 0.05);
        }
      } else if (v === 'hiss' || v === 'scratch') {
        const s = noise(), f = ac.createBiquadFilter(), g = ac.createGain();
        f.type = v === 'hiss' ? 'lowpass' : 'bandpass';
        f.frequency.setValueAtTime(v === 'hiss' ? 500 : 2600, t); f.frequency.exponentialRampToValueAtTime(v === 'hiss' ? 1400 : 4200, t + 0.25); f.Q.value = v === 'hiss' ? 0.7 : 3;
        env(g, v === 'hiss' ? 0.14 : 0.01, v === 'hiss' ? 0.09 : 0.12, v === 'hiss' ? 0.32 : 0.14);
        s.connect(f).connect(g).connect(out); s.start(t); s.stop(t + 0.5);
      } else if (v === 'chirp') {
        for (let i = 0; i < 4; i++) {
          const o = ac.createOscillator(), g = ac.createGain(), at = t + i * 0.035;
          o.type = 'square'; o.frequency.setValueAtTime(900 + Math.random() * 2200, at);
          g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.035, at + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.03);
          o.connect(g).connect(out); o.start(at); o.stop(at + 0.04);
        }
      } else {
        const o = ac.createOscillator(), g = ac.createGain();
        o.type = 'sine';
        if (v === 'whoop') { o.frequency.setValueAtTime(280, t); o.frequency.exponentialRampToValueAtTime(620, t + 0.22); env(g, 0.03, 0.08, 0.24); }
        else { o.frequency.setValueAtTime(1760, t); o.frequency.exponentialRampToValueAtTime(2640, t + 0.3); env(g, 0.02, 0.05, 0.36); }
        o.connect(g).connect(out); o.start(t); o.stop(t + 0.45);
      }
    } catch (e) { /* no audio */ }
  }

  apply();
  // F2 switches the Display mode inside a fight that has both views (the World Boss, the Superbosses and a Superboss
  // Outbreak); the page swaps its view on the change and the fight runs on
  addEventListener('keydown', e => {
    if (e.key !== 'F2' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    const r = window.Router && Router.current ? Router.current() : '';
    if (r !== 'boss' && r !== 'superboss' && !(r === 'outbreak' && document.querySelector('.ob-sbpage'))) return;
    e.preventDefault();
    set('display', get('display') === 'terminal' ? 'combat' : 'terminal');
  }, true);
  if (window.matchMedia) { try { matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', apply); } catch (e) {} }
  addEventListener('storage', e => { if (e.key === KEY) { try { S = JSON.parse(e.newValue || '{}') || {}; } catch (x) {} apply(); } });

  return {
    GROUPS, OPTS, LISTS, MODES, FX, RATES,
    get, set, all: () => Object.fromEntries(OPTS.map(o => [o.id, get(o.id)])),
    rule, clean, scoreLine, lists, setList, themes, pick, stream,
    fx, fxOn, setFx, fxRate, fxInfo: id => FX.find(f => f.id === id),
    calm, typo, apply, fxSound, gfx, GFX,
    noBack: () => get('backspace') === 'off',
    on(fn) { subs.add(fn); return () => subs.delete(fn); },
    reset() { S = {}; save(); set('calm', 'on'); apply(); emit('reset'); },
  };
})();
