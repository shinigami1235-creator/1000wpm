// Shared pieces: word lists, key capture, the typing text renderer and key sounds.
// One AudioContext for the site (Gid, 4 Dec 2026: the sound crackled "like static radio"): the key clicks, the typing
// options' sounds and the boss music each opened their own, and three output streams at once crackle on some Windows laptops.
// The volume sliders (Gid, 4 Dec 2026: Music, Effects, Voices in the typing options' Sound section) live here too:
//   WPMAudio.knob(ctx, kind)   a new gain at that kind's volume, kept in step as the slider moves ('music' | 'fx' | 'voice')
//   WPMAudio.out(ctx, kind)    one such gain per context and kind, wired to the speakers: where an engine used ctx.destination
//   WPMAudio.mix({ music, fx, voice })   the sliders, 0 to 100 (js/typeopts.js calls it on load and on every change)
//   WPMAudio.kind(name)        'voice' for a sound that is a voice (a boss's roar, a crowd cheering), else 'fx'
// An offline render (the loudness checks, the review videos' audio) always gets 1, so its levels stay what they measure.
window.WPMAudio = (() => {
  let ac = null;
  const vol = { music: 1, fx: 1, voice: 1 }, knobs = new Set(), outs = new Map();
  // a slider's 0 to 100 as a gain, on a squared curve so 50 sounds like half as loud (about -12 dB), not barely quieter
  const gainOf = v => { v = Math.max(0, Math.min(100, +v)); return isNaN(v) ? 1 : (v / 100) * (v / 100); };
  const offline = c => typeof OfflineAudioContext !== 'undefined' && c instanceof OfflineAudioContext;
  function knob(c, kind = 'fx') {
    const g = c.createGain();
    if (offline(c)) return g;
    g.gain.value = vol[kind] ?? 1; g.__kind = kind; knobs.add(g);
    return g;
  }
  function out(c, kind = 'fx') {
    if (offline(c)) return c.destination;
    let o = outs.get(c);
    if (!o) { o = {}; outs.set(c, o); }
    if (!o[kind]) { o[kind] = knob(c, kind); o[kind].connect(c.destination); }
    return o[kind];
  }
  function mix(v = {}) {
    for (const k of Object.keys(vol)) if (v[k] != null) vol[k] = gainOf(v[k]);
    for (const g of knobs) {
      const c = g.context;
      if (c.state === 'closed') { knobs.delete(g); outs.delete(c); continue; }
      try { g.gain.setTargetAtTime(vol[g.__kind] ?? 1, c.currentTime, 0.03); } catch (e) { g.gain.value = vol[g.__kind] ?? 1; }
    }
  }
  const VOICES = new Set(['roar', 'glitchRoar', 'titanRoar', 'levRoar', 'svRoar', 'cheer', 'ooh', 'gasp', 'crowd']);
  return {
    ctx() { if (!ac || ac.state === 'closed') ac = new (window.AudioContext || window.webkitAudioContext)(); return ac; }, has: () => !!ac,
    knob, out, mix, vol: k => vol[k] ?? 1, kind: name => (VOICES.has(name) ? 'voice' : 'fx'),
    knobs: () => [...knobs].map(g => [g.__kind, +g.gain.value.toFixed(3)]),   // tests
  };
})();
window.TT = (() => {
  const COMMON = `the be to of and a in that have it for not on with he as you do at this but his by from they we say her she or an will my one all would there their what so up out if about who get which go me when make can like time no just him know take people into year your good some could them see other than then now look only come its over think also back after use two how our work first well way even new want because any these give day most us great hand high keep last long little own point right same seem small tell turn under part place case week group number world school still home every never start city play run while next open fast type word speed tap key board switch press light sound clean plan stop face hold move live real need help line read lead give show both side late body early water light house river music stone power money story young night paper party learn cover heart sleep watch quick drive green field plant world short black white clear later round sound order south north early given least whole space found every along voice stand class focus judge brave chair dream glass happy laugh metal music piece proud quiet rapid shape sharp shift smile solid sweet table thumb touch trick value whale wheel yield`.split(/\s+/);
  const KEYB = `keycap switch gasket linear tactile thock clack spacebar stabilizer lube magnetic actuation trigger polling latency backspace hotswap acrylic aluminum layout knob modifier keystroke typing sprint monkeytype warmup ghost accuracy combo wrist finger rhythm desk mat cable wireless dongle`.split(/\s+/);
  const ALL = [...new Set([...COMMON, ...KEYB])].filter(w => /^[a-z]+$/.test(w));
  const byLen = {};
  for (const w of ALL) (byLen[w.length] ||= []).push(w);

  const pick = a => a[Math.floor(Math.random() * a.length)];

  // Big lists from words.js when loaded. Each list is dealt from a shuffled bag
  // so a word only comes back after the whole list has gone by.
  const BIG = window.WORDS || { common: ALL, long: ALL.filter(w => w.length >= 8) };
  const pool = {};
  for (const w of [...BIG.common, ...BIG.long, ...KEYB]) (pool[w.length] ||= new Set()).add(w);
  const bags = {};
  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  function deal(key, src) {
    if (!bags[key] || !bags[key].length) bags[key] = shuffle([...src]);
    return bags[key].pop();
  }
  // n words, with roughly longShare of them 8 letters or more
  function randomWords(n, longShare = 0.18) {
    const out = [];
    while (out.length < n) {
      const w = Math.random() < longShare ? deal('long', BIG.long) : deal('common', BIG.common);
      if (w !== out[out.length - 1]) out.push(w);
    }
    return out;
  }
  // The typing test and races draw from the player's word set, out of the word bank (js/wordbank.js):
  //   'basic'  the 200 most used English words, the default
  //   '1k'     the 1,000 most used words (the bank's first band)
  //   'big'    the site's own expanded list (randomWords above)
  // Each word is picked at random from the list, never the same word twice in a row.
  // The old Monkeytype sets ('mt', 'mt1k', saved before 1 Dec 2026) map to the first two.
  const WORDSETS = { basic: 'basic', '1k': 'band1' };
  const OLD_SETS = { mt: 'basic', mt1k: '1k' };
  const wordset = () => { let v = store.get('wpm-wordset', 'basic'); v = OLD_SETS[v] || v; return v in WORDSETS || v === 'big' ? v : 'basic'; };
  const setWordset = v => store.set('wpm-wordset', v);
  function testWords(n, set = wordset()) {
    set = OLD_SETS[set] || set;
    const list = WORDSETS[set] && window.WordBank && WordBank.list(WORDSETS[set]);
    if (!list || !list.length) return randomWords(n);
    const out = [];
    while (out.length < n) {
      const w = list[Math.floor(Math.random() * list.length)];
      if (w !== out[out.length - 1]) out.push(w);
    }
    return out;
  }
  function wordOfLength(min, max) {
    const src = [];
    for (let l = min; l <= max; l++) if (pool[l]) src.push(...pool[l]);
    return deal(`len${min}-${max}`, src);
  }

  // ---- key capture ----
  // A hidden textarea inside a focusable box catches the keys. Desktop keys come
  // through keydown and phone keys through input since Android sends "Unidentified".
  const SENT = '##';
  function captureKeys(box, { onChar, onBack, onKey, label }) {
    const ta = document.createElement('textarea');
    ta.className = 'sr-input';
    ta.setAttribute('autocapitalize', 'off');
    ta.setAttribute('autocomplete', 'off');
    ta.setAttribute('autocorrect', 'off');
    ta.setAttribute('spellcheck', 'false');
    ta.setAttribute('aria-label', label || 'Type here');
    ta.value = SENT;
    box.appendChild(ta);
    box.addEventListener('pointerdown', e => {
      if (e.target.closest('button, a')) return;
      setTimeout(() => ta.focus({ preventScroll: true }), 0);
    });
    ta.addEventListener('focus', () => box.classList.add('focused'));
    ta.addEventListener('blur', () => box.classList.remove('focused'));
    // typing options (js/typeopts.js): Backspace off sends every word as typed; Caps Lock shows a warning
    const TO = window.TypeOpts;
    const back = whole => { if (TO && TO.noBack()) return; onBack && onBack(whole); };
    let capsEl = null;
    const caps = e => {
      const on = !!(TO && TO.get('caps') === 'on' && e.getModifierState && e.getModifierState('CapsLock'));
      if (on && !capsEl) { capsEl = document.createElement('b'); capsEl.className = 'caps-warn'; capsEl.textContent = 'CAPS LOCK'; capsEl.setAttribute('role', 'status'); }
      if (capsEl) { if (on && !capsEl.isConnected) box.appendChild(capsEl); else if (!on && capsEl.isConnected) capsEl.remove(); }
    };
    ta.addEventListener('keydown', e => {
      caps(e);
      if (e.ctrlKey || e.metaKey || e.altKey) {
        if (e.key === 'Backspace') { e.preventDefault(); back(true); }
        return;
      }
      if (e.key === 'Unidentified' || e.isComposing) return;
      if (e.key.length === 1) { e.preventDefault(); onChar(e.key); }
      else if (e.key === 'Backspace') { e.preventDefault(); back(false); }
      else if (e.key === 'Tab' || e.key === 'Enter' || e.key === 'Escape') {
        e.preventDefault(); onKey && onKey(e.key);
      }
    });
    ta.addEventListener('input', () => {
      const v = ta.value;
      if (v.length < SENT.length) back(false);
      else for (const ch of v.slice(SENT.length)) ch === '\n' ? onKey && onKey('Enter') : onChar(ch);
      ta.value = SENT;
    });
    return { focus: () => ta.focus({ preventScroll: true }), el: ta };
  }

  // ---- typing text ----
  // Letter positions are measured once per text and reused: reading a letter's position right
  // after marking it ok or bad made the browser lay the whole passage out again on every key.
  // Marking only changes colour and underline, so the positions hold until the text, the box's
  // size or the font changes.
  const geoRO = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(es => { for (const e of es) if (e.target.__tt) e.target.__tt.geo = null; }) : null;
  const live = new Set();
  if (document.fonts) document.fonts.addEventListener('loadingdone', () => { for (const t of live) t.geo = null; });
  class TypeText {
    constructor(host) {
      this.host = host;
      this.el = document.createElement('div');
      this.el.className = 'typetext';
      this.caret = document.createElement('div');
      this.caret.className = 'caret';
      this.ghost = document.createElement('div');
      this.ghost.className = 'ghost';
      this.ghost.hidden = true;
      host.appendChild(this.el);
      this.el.append(this.caret, this.ghost);
      this.geo = null;
      this.el.__tt = this;
      if (window.Motion) Motion.attach(this.el);
      if (geoRO) geoRO.observe(this.el);
      live.add(this);
    }
    // every letter's box in one pass, which is one layout
    measure() {
      const n = this.spans.length, g = { x: new Float32Array(n), y: new Float32Array(n), w: new Float32Array(n), h: new Float32Array(n) };
      for (let i = 0; i < n; i++) { const s = this.spans[i]; g.x[i] = s.offsetLeft; g.y[i] = s.offsetTop; g.w[i] = s.offsetWidth; g.h[i] = s.offsetHeight; }
      this.geo = g; this.lh = 0;
      return g;
    }
    invalidate() { this.geo = null; this.lh = 0; }
    // the text's line height, read once per layout
    lineH() { if (!this.lh || !this.geo) this.lh = parseFloat(getComputedStyle(this.el).lineHeight) || 40; return this.lh; }
    set(text) {
      this.text = text;
      this.pos = 0;
      this.correct = 0;
      this.typed = 0;
      this.errors = 0;
      this.startT = 0;
      this.times = [];      // ms after start for each char, the ghost replays these
      this.el.querySelectorAll('.w').forEach(n => n.remove());
      this.spans = [];
      let word = null;
      const frag = document.createDocumentFragment();
      for (const ch of text) {
        if (!word) { word = document.createElement('span'); word.className = 'w'; frag.appendChild(word); }
        const s = document.createElement('span');
        s.className = 'c' + (ch === ' ' ? ' sp' : '');
        s.textContent = ch;
        word.appendChild(s);
        this.spans.push(s);
        if (ch === ' ') word = null;
      }
      this.el.insertBefore(frag, this.caret);
      this.geo = null;
      this.place(this.caret, 0);
      this.ghost.hidden = true;
    }
    // x,y of the left edge of char i, relative to the text box
    xy(i) {
      const last = this.spans.length - 1;
      if (last < 0) return { x: 0, y: 0, h: 20 };
      if (!this.el.isConnected) { live.delete(this); return { x: 0, y: 0, h: 20 }; }
      live.add(this);
      const g = this.geo || this.measure();
      const k = Math.min(i, last);
      const x = i > last ? g.x[k] + g.w[k] : g.x[k];
      return { x, y: g.y[k], h: g.h[k] || 20, w: g.w[k] };
    }
    place(node, i) {
      const p = this.xy(i);
      node.style.left = (p.x - 1) + 'px';
      node.style.top = (p.y + p.h * 0.12) + 'px';
      node.style.height = (p.h * 0.76) + 'px';
    }
    input(ch, now = performance.now()) {
      if (this.pos >= this.spans.length) return null;
      if (!this.startT) this.startT = now;
      const want = this.text[this.pos];
      const ok = ch === want;
      const s = this.spans[this.pos];
      s.classList.remove('demo');
      s.classList.add(ok ? 'ok' : 'bad');
      if (window.Motion) Motion.letter(s, ok);
      if (!ok) { s.dataset.t = ch === ' ' ? '_' : ch; if (window.TypeOpts) TypeOpts.typo(this.el); }
      this.typed++;
      if (ok) this.correct++; else this.errors++;
      this.times[this.pos] = now - this.startT;
      this.pos++;
      this.place(this.caret, this.pos);
      return ok;
    }
    back() {
      if (this.pos === 0) return;
      this.pos--;
      const s = this.spans[this.pos];
      if (s.classList.contains('ok')) this.correct--;
      s.classList.remove('ok', 'bad');
      delete s.dataset.t;
      this.place(this.caret, this.pos);
    }
    backWord() {
      do { this.back(); } while (this.pos > 0 && this.text[this.pos - 1] !== ' ');
    }
    done() { return this.pos >= this.spans.length; }
    wpm(now = performance.now()) {
      if (!this.startT) return 0;
      const min = (now - this.startT) / 60000;
      return min > 0.01 ? Math.round((this.correct / 5) / min) : 0;
    }
    accuracy() { return this.typed ? Math.round(100 * (this.typed - this.errors) / this.typed) : 100; }
    showGhost(i, name) {
      this.ghost.hidden = false;
      if (name) this.ghost.dataset.name = name;
      this.place(this.ghost, i);
    }
  }

  // Delay for each letter at a given wpm. The delays vary like a real typist's
  // and add up to the exact pace.
  function paceTimes(text, wpm) {
    const per = 60000 / (wpm * 5);
    const raw = [...text].map((ch, i) => {
      let d = per * (0.55 + Math.random() * 0.9);
      if (ch === ' ') d *= 1.25;
      if (i > 0 && text[i - 1] === text[i]) d *= 1.2;
      return d;
    });
    const sum = raw.reduce((a, b) => a + b, 0);
    const k = (per * text.length) / sum;
    let t = 0;
    return raw.map(d => (t += d * k));
  }

  // ---- key sounds ----
  // Each key sound is a short burst of filtered noise with a low knock under it.
  // Each board sets its own profile.
  let ac = null;
  let on = true;
  try { on = localStorage.getItem('wpm-sound') !== 'off'; } catch (e) {}
  const PROFILES = {
    thock:  { lp: 1100, knock: 150, kGain: .55, nGain: .35, len: .05 },
    creamy: { lp: 1600, knock: 210, kGain: .4,  nGain: .35, len: .045 },
    clack:  { lp: 4200, knock: 320, kGain: .25, nGain: .5,  len: .035 },
    marble: { lp: 2600, knock: 520, kGain: .35, nGain: .4,  len: .03 },
    // the operator keyboards (useWeaponSound): a sharp click with a metal ping, and a crackle
    clicky: { lp: 5200, knock: 380, kGain: .22, nGain: .55, len: .03, ping: 3400 },
    spark:  { lp: 3000, knock: 260, kGain: .35, nGain: .4,  len: .035, zap: true },
  };
  let profile = PROFILES.creamy;
  const clickBufs = new Map();
  function setProfile(name) { profile = PROFILES[name] || PROFILES.creamy; }
  function click(big = false, up = false) {
    if (!on || (window.TypeOpts && TypeOpts.get('clicks') === 'off')) return;
    try {
      ac ||= WPMAudio.ctx();
      if (ac.state === 'suspended') ac.resume();
      const t = ac.currentTime;
      const p = profile;
      const vary = 0.92 + Math.random() * 0.16;
      const len = p.len * (big ? 1.6 : 1) * (up ? 0.6 : 1);
      // four noise bursts per length, made once and reused, so typing makes no garbage
      const bk = Math.round(len * 1e4);
      let set = clickBufs.get(bk);
      if (!set) {
        set = Array.from({ length: 4 }, () => {
          const b = ac.createBuffer(1, Math.ceil(ac.sampleRate * len), ac.sampleRate), d = b.getChannelData(0);
          for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
          return b;
        });
        clickBufs.set(bk, set);
      }
      const src = ac.createBufferSource(); src.buffer = set[Math.floor(Math.random() * set.length)];
      const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = p.lp * vary * (up ? 1.4 : 1);
      const g = ac.createGain(); g.gain.value = p.nGain * (up ? 0.4 : 1) * 0.6;
      src.connect(f).connect(g).connect(WPMAudio.out(ac, 'fx'));
      src.start(t);
      if (!up) {
        const o = ac.createOscillator();
        o.frequency.setValueAtTime(p.knock * vary * (big ? 0.75 : 1), t);
        o.frequency.exponentialRampToValueAtTime(p.knock * 0.6, t + 0.04);
        const og = ac.createGain();
        og.gain.setValueAtTime(p.kGain * 0.5, t);
        og.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
        o.connect(og).connect(WPMAudio.out(ac, 'fx'));
        o.start(t); o.stop(t + 0.07);
        if (p.ping) {
          // the click jacket's ping
          const pg = ac.createOscillator(), pgg = ac.createGain();
          pg.type = 'square'; pg.frequency.value = p.ping * vary;
          pgg.gain.setValueAtTime(0.035, t); pgg.gain.exponentialRampToValueAtTime(0.001, t + 0.018);
          pg.connect(pgg).connect(WPMAudio.out(ac, 'fx')); pg.start(t); pg.stop(t + 0.02);
        }
        if (p.zap && Math.random() < 0.6) {
          // a short electric crackle on most keys
          const z = ac.createOscillator(), zf = ac.createBiquadFilter(), zg = ac.createGain();
          z.type = 'sawtooth'; z.frequency.setValueAtTime(1600 + Math.random() * 900, t); z.frequency.exponentialRampToValueAtTime(420, t + 0.035);
          zf.type = 'bandpass'; zf.frequency.value = 2200; zf.Q.value = 3;
          zg.gain.setValueAtTime(0.05, t); zg.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
          z.connect(zf).connect(zg).connect(WPMAudio.out(ac, 'fx')); z.start(t); z.stop(t + 0.045);
        }
      }
    } catch (e) { /* no audio */ }
  }
  // In fights the key sound comes from the operator's keyboard, its weapon (Gid, 25 Nov 2026).
  // With no style given it reads the saved operator; a board that isn't owned sounds like the Slab.
  const KB_SOUND = { slab: 'thock', compact: 'clicky', split: 'creamy', arc: 'spark' };
  function useWeaponSound(style) {
    if (!style && window.SfxBank) SfxBank.load();   // fight pages: the recorded lasers and explosions
    if (!style) {
      const p = store.get('wpm-operator', null);
      style = p && p.kb && p.kb.style;
      if (style && style !== 'slab' && window.WPM && !WPM.owns('kb-' + style)) style = 'slab';
    }
    setProfile(KB_SOUND[style] || (window.KbShots && KbShots.valid(style) ? KbShots.keySound(style) : 'thock'));
  }
  function setSound(v) {
    on = v;
    try { localStorage.setItem('wpm-sound', v ? 'on' : 'off'); } catch (e) {}
  }

  // ---- the 3, 2, 1, GO before a game (Gid, 28 Nov 2026: every game shows when to start) ----
  // Puts a big count over stage, beeps each number, calls onGo at GO and returns a cancel function.
  function countdown(stage, onGo, { from = 3, step = 1000 } = {}) {
    const c = document.createElement('div');
    c.className = 'count3'; c.setAttribute('aria-live', 'assertive');
    if (getComputedStyle(stage).position === 'static') stage.style.position = 'relative';
    stage.append(c);
    let n = from, timer = 0, dead = false;
    const beep = go => {
      if (!on) return;
      try {
        ac ||= WPMAudio.ctx();
        if (ac.state === 'suspended') ac.resume();
        const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
        o.type = 'square'; o.frequency.value = go ? 988 : 659;
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.07, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + (go ? 0.35 : 0.12));
        o.connect(g).connect(WPMAudio.out(ac, 'fx')); o.start(t); o.stop(t + 0.4);
      } catch (e) {}
    };
    const tick = () => {
      if (dead) return;
      c.textContent = n > 0 ? String(n) : 'GO';
      c.classList.toggle('go', n <= 0);
      c.classList.remove('tick'); void c.offsetWidth; c.classList.add('tick');
      beep(n <= 0);
      if (n <= 0) { if (onGo) onGo(); timer = setTimeout(() => c.remove(), 700); return; }
      n--; timer = setTimeout(tick, step);
    };
    tick();
    return () => { dead = true; clearTimeout(timer); c.remove(); };
  }

  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  };

  return { randomWords, testWords, wordset, setWordset, wordOfLength, pick, shuffle, captureKeys, TypeText, paceTimes, click, setProfile, useWeaponSound, setSound, soundOn: () => on, store, countdown, ART_WPM: 204 };
})();
