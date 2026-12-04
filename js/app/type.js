// #/type: the typing test. Modes words, time, quote and custom, with live stats,
// a live wpm chart and a result that shows the coins and XP the run earned.
Router.register('type', (() => {
  const QUOTES = [
    'The best way to type faster is to type slowly at first. Speed comes once your fingers stop guessing where the keys are.',
    'Rain started a little after six so the market packed up early. By seven the street was empty except for one man selling umbrellas.',
    'Keep your wrists off the desk and let your fingers rest on the home row. Every key you need is one short reach from there.',
    'She left the window open all night and woke up to find the cat asleep on her keyboard. It had typed four pages of the letter j.',
    'A good warm up is two easy minutes of common words. After that your hands are loose and your first real test is usually your best.',
    'The bus was late again so he walked the last two stops. It was faster anyway and he found a coin on the bridge.',
    'Switches decide how a keyboard feels. Linear switches go straight down, tactile ones have a bump and clicky ones make a sharp sound.',
    'Look at the screen instead of your hands. It feels slower for a week and then it feels like you never typed any other way.',
    'He typed one word for every follower he had. On the first day that was eleven words and on the last day it was twenty five thousand.',
  ];
  const SECS = [15, 30, 60, 120], COUNTS = [25, 50, 100];

  let el, tt, keys, iv = 0, stopKey = null, onResize = null;
  let opt, running, ended, startT, samples, lastQuote = '', hist, raws, ks;

  const modeKey = () => opt.mode === 'time' ? `time-${opt.secs}` : opt.mode === 'words' ? `words-${opt.count}` : opt.mode;

  // the WPM needle beside the live number: the far right of the dial is Art's top speed
  const GAUGE = `<svg class="wpm-gauge" viewBox="0 0 64 38" aria-hidden="true">
      <path class="g-arc" d="M6 34 A26 26 0 0 1 58 34"/>
      <path class="g-art" d="M54.5 28.4 L58.6 26.6"/>
      <path class="g-needle" data-needle d="M32 34 L32 11"/>
      <circle class="g-hub" cx="32" cy="34" r="3"/>
    </svg>`;
  let gauge = null;

  function mount(root) {
    el = root;
    opt = { mode: 'time', secs: 60, count: 50, caps: 1, ...TT.store.get('wpm-type-opts', {}), wset: TT.wordset() };
    el.innerHTML = `
      <h1 class="sr-only">Typing test</h1>
      <div class="type-top">
        <div class="panel type-opts">
          <div class="row"><span class="label">Mode</span>
            <div class="seg" data-g="mode" role="group" aria-label="Mode">
              <button type="button" data-v="words">Words</button><button type="button" data-v="time">Time</button>
              <button type="button" data-v="quote">Quote</button><button type="button" data-v="custom">Custom</button>
            </div>
          </div>
          <div class="row" data-row="secs"><span class="label">Duration</span>
            <div class="seg" data-g="secs" role="group" aria-label="Duration">${SECS.map(s => `<button type="button" data-v="${s}">${s}s</button>`).join('')}</div>
          </div>
          <div class="row" data-row="count"><span class="label">Words</span>
            <div class="seg" data-g="count" role="group" aria-label="Word count">${COUNTS.map(s => `<button type="button" data-v="${s}">${s}</button>`).join('')}</div>
          </div>
          <div class="row" data-row="wset"><span class="label">Word set</span>
            <div class="seg" data-g="wset" role="group" aria-label="Word set"><button type="button" data-v="basic">Basic 200</button><button type="button" data-v="1k">Common 1k</button><button type="button" data-v="big">Expanded</button></div>
          </div>
          <div class="row" data-row="none"><span class="label">Length</span><span class="dim" data-k="len"></span></div>
          <div class="row" data-row="caps"><span class="label">Capitals</span>
            <div class="seg" data-g="caps" role="group" aria-label="Capitals"><button type="button" data-v="1">On</button><button type="button" data-v="0">Off</button></div>
          </div>
          ${window.Focus ? `<div class="row"><span class="label">Focus</span>
            <div class="seg" data-focus role="group" aria-label="Focus mode"><button type="button" data-v="on">On</button><button type="button" data-v="off">Off</button></div>
          </div>` : ''}
        </div>
      </div>

      <div class="type-stats">
        <div class="panel hot statrow">
          <div><span class="label">&gt; WPM</span><div class="wpm-read"><b class="big" data-k="wpm">0</b>${GAUGE}</div></div>
          <div><span class="label">Accuracy</span><b class="mid" data-k="acc">100%</b></div>
          <div><span class="label">Correct</span><b class="mid" data-k="ok">0</b></div>
          <div><span class="label">Incorrect</span><b class="mid red" data-k="bad">0</b></div>
          <div><span class="label">Time</span><b class="mid time" data-k="time">0:00</b></div>
        </div>
      </div>

      <div class="panel hot type-text">
        <div class="type-prog" aria-hidden="true"><i data-k="bar"></i></div>
        <span class="type-run" data-k="run"></span>
        <div data-k="stage"></div>
        <div class="type-help" data-k="help"></div>
      </div>

      <div class="type-bottom">
        <div class="panel">
          <div class="ph">&gt; LIVE STATS<span class="meta">WPM EACH SECOND</span></div>
          <div class="chart-wrap">
            <canvas class="chart" data-k="chart"></canvas>
            <div class="side-nums">
              <div><span class="label">Peak wpm</span><b class="mid" data-k="peak">0</b></div>
              <div><span class="label">Avg wpm</span><b class="mid" data-k="avg">0</b></div>
            </div>
          </div>
        </div>
        <div class="panel">
          <div class="ph">&gt; RECORDS</div>
          <dl class="kv" data-k="records"></dl>
        </div>
      </div>`;

    const q = k => el.querySelector(`[data-k="${k}"]`);
    el.q = q;
    const fs = el.querySelector('[data-focus]');
    if (fs) fs.addEventListener('click', ev => {
      const b = ev.target.closest('button'); if (!b) return;
      Focus.setEnabled(b.dataset.v === 'on');
      paintOpts();
      if (keys) keys.focus();
    });
    el.querySelectorAll('.seg[data-g]').forEach(g => g.addEventListener('click', ev => {
      const b = ev.target.closest('button'); if (!b) return;
      const k = g.dataset.g;
      opt[k] = k === 'mode' || k === 'wset' ? b.dataset.v : +b.dataset.v;
      if (k === 'wset') TT.setWordset(opt.wset);
      TT.store.set('wpm-type-opts', opt);
      reset();
      if (keys) keys.focus();
    }));

    // Typing anywhere with nothing focused goes to the test.
    stopKey = e => {
      const a = document.activeElement;
      if (a && a !== document.body && a.id !== 'view') return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1 || !keys) return;
      e.preventDefault();
      keys.focus();
      keys.el.dispatchEvent(new KeyboardEvent('keydown', { key: e.key, bubbles: true, cancelable: true }));
    };
    document.addEventListener('keydown', stopKey);
    onResize = () => { if (tt && !ended) { tt.invalidate(); tt.place(tt.caret, tt.pos); scroll(); } drawChart(); };
    addEventListener('resize', onResize);
    reset();
    document.fonts.ready.then(() => { if (el && tt && !running && !ended) reset(); });
  }

  function textFor() {
    if (opt.mode === 'time') return TT.testWords(Math.max(120, opt.secs * 4.5), opt.wset).join(' ');
    if (opt.mode === 'words') return TT.testWords(opt.count, opt.wset).join(' ');
    if (opt.mode === 'quote') {
      // the free typing passages (short and medium) once they have loaded, the few quotes above until then
      const P = window.PASSAGES;
      const list = P ? P.LIST.filter(x => x.len === 'short' || x.len === 'medium').map(x => x.text) : QUOTES;
      if (!P && window.Lazy) Lazy.need('passages').then(() => { if (el && opt.mode === 'quote' && !running && !ended) reset(); }).catch(() => {});
      let i; do { i = Math.floor(Math.random() * list.length); } while (list[i] === lastQuote && list.length > 1);
      lastQuote = list[i];
      return opt.caps ? list[i] : list[i].toLowerCase();
    }
    return TT.store.get('wpm-custom-text', '');
  }

  function paintOpts() {
    el.querySelectorAll('.seg[data-g]').forEach(g => g.querySelectorAll('button').forEach(b => {
      b.setAttribute('aria-pressed', String(opt[g.dataset.g]) === b.dataset.v);
    }));
    el.querySelector('[data-row="secs"]').hidden = opt.mode !== 'time';
    el.querySelector('[data-row="count"]').hidden = opt.mode !== 'words';
    el.querySelector('[data-row="wset"]').hidden = opt.mode !== 'time' && opt.mode !== 'words';
    el.querySelector('[data-row="none"]').hidden = opt.mode === 'time' || opt.mode === 'words';
    el.querySelector('[data-row="caps"]').hidden = opt.mode !== 'quote';
    el.querySelectorAll('[data-focus] button').forEach(b => b.setAttribute('aria-pressed', (b.dataset.v === 'on') === Focus.enabled()));
    el.q('len').textContent = opt.mode === 'quote' ? 'One passage from a book or a speech' : 'Your own text';
    const n = WPM.sessions().length + 1;
    el.q('run').textContent = `Run ${n}`;
  }

  function paintRecords() {
    const best = WPM.best()[modeKey()];
    const st = WPM.stats();
    el.q('records').innerHTML = `
      <dt>Your best, ${UI.esc(UI.modeName(modeKey()))}</dt><dd class="green">${best ? best + ' wpm' : 'none yet'}</dd>
      <dt>Your best, any mode</dt><dd>${st.bestWpm ? st.bestWpm + ' wpm' : 'none yet'}</dd>
      <dt>Art's best</dt><dd class="cyan">${TT.ART_WPM} wpm</dd>
      <dt>Runs on this device</dt><dd>${UI.fmt(st.sessions)}</dd>`;
  }

  function reset() {
    clearInterval(iv);
    stopTab();
    if (window.Focus) Focus.end();
    running = false; ended = false; startT = 0; UI.play('type', false); samples = []; hist = []; raws = []; ks = {};
    paintOpts(); paintRecords();
    const stage = el.q('stage');
    stage.innerHTML = '';
    keys = null; tt = null;
    const text = textFor().replace(/\s+/g, ' ').trim();
    if (opt.mode === 'custom' && !text) return customForm(stage);
    const win = UI.el(`<div class="type-window typebox idle" tabindex="-1"><div class="focus-note"><span class="fn-key">CLICK HERE OR PRESS ANY KEY TO TYPE</span><span class="fn-tap">TAP HERE TO TYPE</span></div></div>`);
    stage.append(win);
    tt = new TT.TypeText(win);
    tt.set(text);
    keys = TT.captureKeys(win, {
      label: 'Typing test',
      onChar(ch) {
        if (ended) return;
        if (!running) start();
        win.classList.remove('idle');
        const want = tt.text[tt.pos];
        const ok = tt.input(ch);
        if (want !== undefined && ok !== null) noteKey(want, ok);
        if (ok === false) flashCaret();
        else if (ok && ch === ' ') cleanWord(tt.spans[tt.pos - 1]);
        TT.click(ch === ' ');
        scroll();
        if (tt.done()) finish();
        else live();
      },
      onBack(word) { if (running) { word ? tt.backWord() : tt.back(); scroll(); live(); } },
      onKey(k) { if (k === 'Tab' || k === 'Escape') reset(); },
    });
    // a phone has no Tab key, so it gets the button instead
    const touch = !matchMedia('(pointer: fine)').matches;
    el.q('help').innerHTML = (opt.mode === 'time' ? 'The timer starts on your first key. ' : '') +
      (touch ? '<button class="btn out sm" type="button" data-k="again">Start over</button>' : 'Press <kbd>Tab</kbd> to start over.') +
      (opt.mode === 'custom' ? ' <button class="btn out sm" type="button" data-k="edit">Change text</button>' : '');
    if (touch) el.q('again').addEventListener('click', () => reset());
    const edit = el.q('edit');
    if (edit) edit.addEventListener('click', () => { TT.store.set('wpm-custom-text', ''); reset(); });
    hudMount();
    live();
    drawChart();
    if (matchMedia('(pointer: fine)').matches) keys.focus();
  }

  function customForm(stage) {
    const f = UI.el(`<form class="custom-box">
      <label class="label" for="custom-text">Paste or type the text you want to practise</label>
      <textarea id="custom-text" class="field" maxlength="5000" spellcheck="false"></textarea>
      <div><button class="btn" type="submit">Start</button></div>
    </form>`);
    stage.append(f);
    el.q('help').textContent = 'Line breaks become spaces.';
    f.addEventListener('submit', ev => {
      ev.preventDefault();
      const t = f.querySelector('textarea').value.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim();
      if (!t) return;
      TT.store.set('wpm-custom-text', t);
      reset();
    });
    live();
    drawChart();
  }

  function start() {
    running = true; UI.play('type', true);
    startT = performance.now();
    let lastSample = startT;
    hist = [{ t: startT, c: 0, k: 0 }];
    iv = setInterval(() => {
      const now = performance.now();
      if (now - lastSample >= 1000) {
        lastSample += 1000;
        const prev = hist[hist.length - 1];
        hist.push({ t: now, c: tt.correct, k: tt.typed });
        raws.push(((tt.typed - prev.k) / 5) / ((now - prev.t) / 60000 || 1));
        const back = hist[Math.max(0, hist.length - 3)];
        const w = Math.round(((tt.correct - back.c) / 5) / ((now - back.t) / 60000 || 1));
        samples.push(Math.max(0, w));
        drawChart();
      }
      if (opt.mode === 'time' && now - startT >= opt.secs * 1000) finish();
      else live();
    }, 100);
  }

  function elapsed() { return running ? performance.now() - startT : 0; }

  // ---------- small feedback, kept quiet so the text stays easy to read ----------
  // a wrong key turns the caret red for a moment
  let caretT = 0;
  function flashCaret() {
    if (!tt) return;
    const c = tt.caret;
    c.classList.add('err'); clearTimeout(caretT);
    caretT = setTimeout(() => c.classList.remove('err'), 160);
  }
  // a word finished with no mistakes gets a short line under it
  function cleanWord(space) {
    const w = space && space.parentNode;
    if (!w || ![...w.children].every(s => s.classList.contains('ok'))) return;
    w.classList.remove('wclean'); void w.offsetWidth; w.classList.add('wclean');
  }
  // a soft two-note chime at the end, three notes on a new best
  let ac = null;
  function chime(best) {
    if (!TT.soundOn()) return;
    try {
      ac ||= new (window.AudioContext || window.webkitAudioContext)();
      if (ac.state === 'suspended') ac.resume();
      const notes = best ? [659, 784, 988] : [587, 880];
      notes.forEach((f, i) => {
        const t = ac.currentTime + i * 0.11, o = ac.createOscillator(), g = ac.createGain();
        o.type = 'sine'; o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.06, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
        o.connect(g).connect(ac.destination); o.start(t); o.stop(t + 0.55);
      });
    } catch (e) {}
  }
  // the result number counts up from 0
  function countUp(node, to) {
    if (!node || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t0 = performance.now(), dur = 650;
    const step = now => {
      if (!node.isConnected) return;
      const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      node.textContent = Math.round(to * e);
      if (k < 1) requestAnimationFrame(step);
    };
    node.textContent = '0';
    requestAnimationFrame(step);
  }

  function needle(v) {
    if (!gauge && window.Motion) gauge = Motion.gauge(el.querySelector('.wpm-gauge'), TT.ART_WPM);
    if (gauge) gauge.set(v);
  }

  function live() {
    if (!tt) {
      needle(0);
      ['wpm', 'ok', 'bad'].forEach(k => el.q(k).textContent = '0');
      el.q('acc').textContent = '100%';
      el.q('time').textContent = '0:00';
      return paintProgress(0);
    }
    const ms = elapsed();
    el.q('wpm').textContent = running ? tt.wpm() : 0;
    needle(running ? tt.wpm() : 0);
    el.q('acc').textContent = tt.accuracy() + '%';
    el.q('ok').textContent = UI.fmt(tt.correct);
    el.q('bad').textContent = UI.fmt(tt.errors);
    el.q('time').textContent = opt.mode === 'time' ? `${UI.clock(ms / 1000)} / ${UI.clock(opt.secs)}` : UI.clock(ms / 1000);
    paintProgress(opt.mode === 'time' ? ms / (opt.secs * 1000) : tt.pos / tt.spans.length);
    hudLive(ms);
  }

  // ---------- the focus HUD (Gid, 4 Dec 2026, from Art's Stormtyper video frame) ----------
  // While focus mode hides the page, a CTRL Network frame shows around the words: operator and mission chips on
  // top, the words or time left over the text, and along the bottom the clean-word combo, a live speedometer
  // and the accuracy. The speedometer reads the last two seconds, so it moves with the typing while the result's
  // wpm is the whole run's. css/focus-hud.css; it shows only under html.focus-typing.
  let hud = null, spd = [], shown = 0, hudRaf = 0, comboWas = 0;
  const SEGS = 24;
  function hudMount() {
    if (hud) hud.remove();
    const prof = WPM.profile(), id = window.Ops && Ops.number ? Ops.number() : '';
    const mode = UI.modeName(modeKey());
    hud = UI.el(`<div class="fhud" aria-hidden="true">
      <div class="fh-top">
        <div class="fh-chip fh-op"><svg viewBox="0 0 2001 2428"><use href="#i-ctrl"/></svg><div><b>Operator // ${UI.esc(prof.name || 'Guest')}</b><span>ID: ${UI.esc(String(id).replace('#', ''))}</span></div></div>
        <div class="fh-brand"><b>Stormtyper</b><span>CTRL Network</span></div>
        <div class="fh-chip fh-mis"><div><b>Mission : Typing test</b><span>Mode : ${UI.esc(mode)}</span></div><i class="fh-sig"><i></i><i></i><i></i><i></i><i></i></i></div>
      </div>
      <svg class="fh-globe" viewBox="0 0 1200 320" preserveAspectRatio="xMidYMax slice">
        <defs><pattern id="fh-dots" width="9" height="9" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.3"/></pattern>
          <clipPath id="fh-earth"><circle cx="600" cy="1060" r="900"/></clipPath>
          <radialGradient id="fh-glow" cx="50%" cy="100%" r="70%"><stop offset="0" stop-opacity=".2"/><stop offset="1" stop-opacity="0"/></radialGradient></defs>
        <rect width="1200" height="320" fill="url(#fh-glow)"/>
        <g clip-path="url(#fh-earth)"><rect class="fh-dot" width="1200" height="320" fill="url(#fh-dots)"/>
          <path class="fh-grid" d="M0 250 Q600 120 1200 250M0 300 Q600 200 1200 300M300 320 Q420 170 600 160M900 320 Q780 170 600 160"/></g>
        <circle class="fh-rim" cx="600" cy="1060" r="900"/>
        <path class="fh-arc" d="M250 250 Q420 70 640 200"/><path class="fh-arc b" d="M640 200 Q820 60 990 230"/><path class="fh-arc c" d="M120 300 Q250 170 380 230"/>
        <circle class="fh-pin" cx="640" cy="200" r="4"/><circle class="fh-pin" cx="250" cy="250" r="3"/><circle class="fh-pin" cx="990" cy="230" r="3"/>
      </svg>
      <div class="fh-count"><b data-h="count">0</b></div>
      <div class="fh-bot">
        <div class="fh-box fh-combo"><span>Combo</span><b data-h="combo">x0</b></div>
        <div class="fh-box fh-speed"><div class="fh-num"><b data-h="wpm">0</b><span>wpm</span></div>
          <div class="fh-segs">${Array.from({ length: SEGS }, () => '<i></i>').join('')}<em data-h="best"></em></div></div>
        <div class="fh-box fh-acc"><span>Accuracy</span><b data-h="acc">100%</b></div>
      </div>
    </div>`);
    el.append(hud);
    spd = []; shown = 0; comboWas = 0;
    // the personal best for this mode marks the bar
    const best = WPM.best()[modeKey()], b = hud.querySelector('[data-h="best"]');
    if (best) { b.style.left = Math.min(100, best / scaleMax() * 100) + '%'; b.title = 'Your best'; } else b.remove();
  }
  const scaleMax = () => Math.max(160, Math.ceil(((WPM.best()[modeKey()] || 0) * 1.25) / 20) * 20);
  function hudLive(ms) {
    if (!hud || !tt) return;
    const now = performance.now();
    if (running) { spd.push({ t: now, c: tt.correct }); while (spd.length > 2 && now - spd[0].t > 2000) spd.shift(); }
    const q = k => hud.querySelector(`[data-h="${k}"]`);
    // the counter sits just over the words, wherever focus mode left them on the screen
    const box = el.querySelector('.type-window');
    if (box) hud.querySelector('.fh-count').style.top = Math.max(84, box.getBoundingClientRect().top - 74) + 'px';
    // words done over the total, or the seconds left in a timed test
    const words = tt.text.split(' ').length, done = tt.text.slice(0, tt.pos).split(' ').length - 1;
    q('count').innerHTML = opt.mode === 'time' ? UI.clock(Math.max(0, opt.secs - ms / 1000)) : `${done}<i>/</i>${words}`;
    q('acc').textContent = tt.accuracy() + '%';
    // clean words in a row, counted back from the last finished word
    const ws = [...tt.el.querySelectorAll('.w')];
    let combo = 0;
    for (let i = done - 1; i >= 0 && ws[i]; i--) {
      if ([...ws[i].children].filter(s => !s.classList.contains('sp')).every(s => s.classList.contains('ok'))) combo++; else break;
    }
    const c = q('combo');
    c.textContent = 'x' + combo;
    if (combo > comboWas) { c.classList.remove('up'); void c.offsetWidth; c.classList.add('up'); }
    comboWas = combo;
    if (!hudRaf && running) hudRaf = requestAnimationFrame(hudTick);
  }
  // the needle eases toward the speed of the last two seconds
  function hudTick() {
    hudRaf = 0;
    if (!hud || !tt) return;
    const a = spd[0], b = spd[spd.length - 1];
    const target = running && a && b && b.t - a.t > 300 ? ((b.c - a.c) / 5) / ((b.t - a.t) / 60000) : (running ? tt.wpm() : 0);
    shown += (target - shown) * 0.12;
    const v = Math.max(0, Math.round(shown));
    hud.querySelector('[data-h="wpm"]').textContent = v;
    const lit = Math.round(Math.min(1, shown / scaleMax()) * SEGS), best = WPM.best()[modeKey()] || Infinity;
    hud.querySelectorAll('.fh-segs i').forEach((s, i) => { s.classList.toggle('on', i < lit); s.classList.toggle('hot', i < lit && (i + 1) / SEGS * scaleMax() > best); });
    if (running || Math.abs(target - shown) > 0.5) hudRaf = requestAnimationFrame(hudTick);
  }

  function paintProgress(f) {
    f = Math.max(0, Math.min(1, f));
    el.q('bar').style.width = (f * 100).toFixed(1) + '%';
  }

  function drawChart() {
    if (!el) return;
    UI.lineChart(el.q('chart'), samples, {
      labels: samples.map((_, i) => `${i + 1}s`),
      min: samples.length ? undefined : 0,
      empty: 'The chart starts on your first key',
      tag: samples.length ? `${samples[samples.length - 1]} WPM` : '',
    });
    const peak = samples.length ? Math.max(...samples) : 0;
    const avg = samples.length ? Math.round(samples.reduce((a, b) => a + b, 0) / samples.length) : 0;
    el.q('peak').textContent = peak;
    el.q('avg').textContent = avg;
  }

  // Keep the caret on the second line once the first line is done.
  function scroll() {
    const p = tt.xy(tt.pos);
    const lh = tt.lineH();
    const row = Math.floor((p.y + p.h / 2) / lh);
    tt.el.style.transform = `translateY(${-Math.max(0, row - 1) * lh}px)`;
  }

  function finish() {
    if (ended) return;
    clearInterval(iv);
    const now = performance.now();
    const ms = opt.mode === 'time' ? opt.secs * 1000 : now - startT;
    if (opt.mode === 'time') hist.push({ t: now, c: tt.correct, k: tt.typed });
    running = false; ended = true; UI.play('type', false);
    if (window.Focus) Focus.end();
    const wpm = Math.round((tt.correct / 5) / (ms / 60000));
    const raw = Math.round((tt.typed / 5) / (ms / 60000));
    const acc = tt.accuracy();
    const cons = consistency(raws);
    const fixed = codeRepaired();
    // the run's typing style (js/app/play-style.js), and its badge the first time
    const style = window.PlayStyle ? PlayStyle.read({ wpm, raw, acc, cons, raws, samples, ms }) : null;
    const freshStyle = style ? PlayStyle.earn(style.id) : false;
    const key = modeKey();
    const prevBest = WPM.best()[key];
    const weak = weakest(ks);
    const r = WPM.record({ mode: key, wpm, raw, acc, cons, correct: tt.correct, keys: tt.typed, ms: Math.round(ms), keyStats: ks });
    WPM.track('type_test', { mode: key, wpm, acc, correct: tt.correct, ms: Math.round(ms) });
    el.q('wpm').textContent = wpm;
    needle(wpm);
    el.q('time').textContent = UI.clock(ms / 1000) + (opt.mode === 'time' ? ` / ${UI.clock(opt.secs)}` : '');
    paintProgress(1);
    drawChart();
    paintRecords();
    const ART = TT.ART_WPM;
    const pct = Math.round((wpm / ART) * 100);
    const vsArt = wpm >= ART
      ? `You beat Art's ${ART} wpm by ${wpm - ART}.`
      : `You typed ${pct}% of Art's ${ART} wpm, ${ART - wpm} wpm short.`;
    const pb = r.newBest && prevBest > 0;
    const myBest = Math.max(wpm, prevBest || 0), scale = Math.max(ART, myBest) * 1.08;
    const at = v => (Math.min(1, v / scale) * 100).toFixed(1) + '%';
    el.q('stage').innerHTML = `
      ${pb ? `<p class="pb-banner" role="status"><b>New personal best</b><span>${wpm} wpm, up from ${prevBest} in ${UI.esc(UI.modeName(key))}</span></p>` : ''}
      <div class="result" aria-live="polite">
        <div><div class="big">${wpm}</div><div class="unit">WPM, ${UI.esc(UI.modeName(key).toUpperCase())}</div></div>
        <div class="result-grid">
          <div class="stat"><span class="label">Raw wpm</span><b class="mid">${raw}</b></div>
          <div class="stat"><span class="label">Accuracy</span><b class="mid">${acc}%</b></div>
          <div class="stat"><span class="label">Consistency</span><b class="mid">${cons == null ? '<span class="dim">n/a</span>' : cons + '%'}</b></div>
          <div class="stat" title="Words typed with no mistake. Every one repairs a piece of Keyspace's code."><span class="label">Code repaired</span><b class="mid cyan">${UI.fmt(fixed)} <small>${fixed === 1 ? 'word' : 'words'}</small></b></div>
          ${style ? PlayStyle.result(style, freshStyle) : ''}
          <div class="stat"><span class="label">Coins</span><b class="mid gold">+${r.coins}</b></div>
          <div class="stat"><span class="label">XP</span><b class="mid green">+${r.xp}</b></div>
          <div class="stat weak-keys"><span class="label">Weakest keys</span>${weak.length
            ? `<span class="wk-list">${weak.map(w => `<span class="wk"><kbd>${UI.esc(keyLabel(w.k))}</kbd> ${w.bad} of ${w.n} missed</span>`).join('')}</span>`
            : '<span class="dim">No missed keys</span>'}</div>
          <p class="result-note">${vsArt}${r.newBest && !pb ? ` <span class="new">First ${UI.esc(UI.modeName(key))} run.</span>` : ''}</p>
          <div class="vs-bar" aria-hidden="true">
            <i class="vs-fill" style="--w:${at(wpm)}"></i>
            ${prevBest > 0 && !pb && Math.abs(prevBest - wpm) > scale * 0.1 && Math.abs(prevBest - ART) > scale * 0.14 ? `<span class="vs-mk best" style="left:${at(prevBest)}"><b>Your best ${prevBest}</b></span>` : ''}
            <span class="vs-mk you" style="left:${at(wpm)}"><b>${wpm}</b></span>
            <span class="vs-mk art" style="left:${at(ART)}"><b>Art ${ART}</b></span>
          </div>
        </div>
      </div>`;
    el.q('stage').querySelectorAll('.result-grid > *').forEach((n, i) => n.style.setProperty('--i', i));
    countUp(el.q('stage').querySelector('.result .big'), wpm);
    chime(pb);
    el.q('help').innerHTML = (matchMedia('(pointer: fine)').matches ? 'Press <kbd>Tab</kbd> or the button to start over. ' : '') + '<button class="btn out sm" type="button" data-k="again">Start over</button>';
    el.q('again').addEventListener('click', () => reset());
    // keep Tab working after the text is gone
    const tab = e => { if (e.key === 'Tab' && ended) { e.preventDefault(); document.removeEventListener('keydown', tab); reset(); } };
    document.addEventListener('keydown', tab);
    stopTab = () => document.removeEventListener('keydown', tab);
  }
  let stopTab = () => {};

  // The run in the game's terms (Gid, 4 Dec 2026: in place of the Vs Art stat). Every word typed right repairs
  // a piece of Keyspace's code (Art's welcome line), so this counts the words typed with no mistake.
  function codeRepaired() {
    let n = 0;
    tt.el.querySelectorAll('.w').forEach(w => {
      const L = [...w.children].filter(s => !s.classList.contains('sp'));
      if (L.length && L.every(s => s.classList.contains('ok'))) n++;
    });
    return n;
  }
  // per-key results for this run, keyed by the character the text asked for
  function noteKey(want, ok) {
    const k = want === ' ' ? ' ' : want.toLowerCase();
    const t = (ks[k] ||= [0, 0]);
    t[ok ? 0 : 1]++;
  }
  // up to three keys with misses, most missed first
  function weakest(map) {
    return Object.entries(map).filter(([, [, bad]]) => bad > 0)
      .map(([k, [ok, bad]]) => ({ k, bad, n: ok + bad, rate: bad / (ok + bad) }))
      .sort((a, b) => b.bad - a.bad || b.rate - a.rate).slice(0, 3);
  }
  const keyLabel = k => k === ' ' ? 'space' : k;
  // How steady the raw speed was from second to second, 0 to 100. Same curve as
  // Monkeytype: 100 * (1 - tanh(cv + cv^3/3 + cv^5/5)), cv = spread / mean.
  function consistency(a) {
    if (!a || a.length < 3) return null;
    const m = a.reduce((x, y) => x + y, 0) / a.length;
    if (!m) return 0;
    const cv = Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length) / m;
    return Math.max(0, Math.round(100 * (1 - Math.tanh(cv + cv ** 3 / 3 + cv ** 5 / 5))));
  }

  function unmount() {
    clearInterval(iv);
    stopTab();
    if (window.Focus) Focus.end();
    document.removeEventListener('keydown', stopKey);
    removeEventListener('resize', onResize);
    if (gauge) gauge.destroy();
    cancelAnimationFrame(hudRaf); hudRaf = 0;
    if (hud) hud.remove();
    el = null; tt = null; keys = null; gauge = null; hud = null;
  }

  return { title: 'Type', mount, unmount };
})());
