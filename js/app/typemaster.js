// Sybil, CTRL's main operator, the guide in Keyspace (Gid, 5 Dec 2026: she greets newcomers and welcomes them to CTRL;
// the Typemaster, Art, is a figure from CTRL's past whose whereabouts are unknown). She shows as a 3D operator in a small "transmission" panel in the bottom-right corner, with his
// name and his line typed out, in a few places where the site already explains something to a new player:
//   home     after the way in (js/app/entry.js), the first time on a device
//   academy  lesson 1 of the academy (js/app/learn.js); he cheers when the player passes it
//   boss     the training raid's cover (js/app/boss.js); he goes when the training starts
// Each place shows once per device (localStorage 'wpm-tm-<place>'). The panel never takes focus or keys, the
// close button or a route change removes it, and it leaves by itself a while after the last line.
// Graphics Low or prefers-reduced-motion: his portrait (Avatar.thumb) and the whole line at once.
//
//   Typemaster.seen('home')                          true when that place has shown already
//   Typemaster.show('home', [{ text, anim, once }], { hold, at, phoneTop })   anim: idle, proud, cheer...; once: 'cast'
//   Typemaster.react('cheer', 'Passed.')             a gesture and a line on the panel that is up, if any
//   Typemaster.hide()
window.Typemaster = (() => {
  // her look until the Sybil model is made (Gid, 5 Dec 2026): the female base in a black CTRL uniform with green
  // light, long hair, a black keyboard, hands on hips to win
  const PRESET = {
    v: 1, base: 'female',
    colors: { skin: '#d9b39a', hair: '#141012', jacket: '#0e1110', shirt: '#121614', pants: '#0b0d0c', boots: '#141716', gloves: '#0f1211',
      straps: '#1f3a2a', beanie: '#1c1c20', scarf: '#141417', glow: '#39ff88' },
    acc: { beanie: false, visor: false, scarf: false, mask: false, wrist: true, pouches: false, harness: true },
    kb: { style: 'slab', color: '#39ff88' },
    tint: { color: '#1e2a24', k: 0.6 },
    body: { height: 0.3, build: 0 }, face: {}, skinTone: '', hair: { style: 'wave', streak: '#39ff88' },
    celebrate: 'proud',
  };
  const NAME = 'Sybil', TITLE = 'Main Operator';
  // the welcome's button icons: a page of news, and a double chevron to go
  const ICON = {
    doc: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h9l4 4v14H6z M15 3v4h4 M9 11h7 M9 14.5h7 M9 18h5" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>',
    go: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 6l6 6-6 6 M12 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
  };
  const KEY = p => 'wpm-tm-' + p;
  const CPS = 38;                       // letters a second as his line types out
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return '1'; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
  };
  const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const low = () => !!(window.TypeOpts && TypeOpts.get('gfx') === 'low');
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  let cur = null;

  function seen(place) { return !!store.get(KEY(place)); }

  async function show(place, steps, o = {}) {
    if (seen(place) && !o.force) return null;
    if (!o.force) store.set(KEY(place), '1');
    hide(true);
    const still = reduce() || low();
    const el = document.createElement('aside');
    el.className = 'tm' + (still ? ' still' : '') + (o.phoneTop ? ' ptop' : '') + (o.big ? ' big' : '');   // phoneTop: under the header on a phone, off the page's button
    el.setAttribute('aria-label', `${NAME}, ${TITLE}`);
    // big: the home welcome in the style of Art's mock-up (Gid, 5 Dec 2026): her figure large on the left, a heading,
    // one paragraph a line, then a question and buttons (o.title, o.ask, o.actions [{ label, href, icon }])
    if (o.big) el.innerHTML = `
      <div class="tm-frame" aria-hidden="true"></div><div class="tm-hatch" aria-hidden="true"></div>
      <div class="tm-view" aria-hidden="true"><div class="tm-scan"></div></div>
      <div class="tm-body">
        <header class="tm-head"><span class="tm-tag">Incoming transmission // CTRL</span><button type="button" class="tm-x" aria-label="Close">&times;</button></header>
        <div class="tm-id"><svg class="tm-mark" aria-hidden="true"><use href="#i-ctrl"/></svg><p class="tm-name"><b>Operator ${NAME}</b><span>${TITLE} // CTRL</span></p></div>
        ${o.title ? `<h2 class="tm-title">${esc(o.title)}</h2>` : ''}
        <div class="tm-line" aria-hidden="true"></div>
        <div class="tm-end">${o.ask ? `<p class="tm-ask">${esc(o.ask)}</p>` : ''}${(o.actions || []).length ? `<div class="tm-acts">${o.actions.map((a, i) => `<a class="btn${i ? ' out' : ''}" href="${esc(a.href)}">${ICON[a.icon] || ''}${esc(a.label)}</a>`).join('')}</div>` : ''}</div>
        <p class="sr-only" aria-live="polite"></p>
      </div>`;
    else el.innerHTML = `
      <div class="tm-view" aria-hidden="true"><div class="tm-scan"></div></div>
      <div class="tm-body">
        <header class="tm-head"><span class="tm-tag">Transmission</span><button type="button" class="tm-x" aria-label="Close">&times;</button></header>
        <p class="tm-name"><b>${NAME}</b><span>${TITLE}</span></p>
        <p class="tm-line" aria-hidden="true"></p>
        <p class="sr-only" aria-live="polite"></p>
      </div>`;
    // o.at: a page box to sit in at its top right, beside the text he goes with, when it has the room (o.atMin px)
    if (o.at && o.at.clientWidth >= (o.atMin || 1080)) {
      el.classList.add('at'); if (getComputedStyle(o.at).position === 'static') o.at.style.position = 'relative'; o.at.append(el);
    } else document.body.append(el);
    const R = cur = { big: !!o.big, place, el, stage: null, steps: [], i: 0, typed: 0, raf: 0, timer: 0, hold: o.hold ?? (o.big ? Infinity : 9000), still, dead: false, route: window.Router && Router.current() };
    // the close button takes the click without taking the focus from the typing box
    const x = el.querySelector('.tm-x');
    x.addEventListener('pointerdown', e => e.preventDefault());
    x.addEventListener('click', () => hide());
    requestAnimationFrame(() => el.classList.add('on'));
    // he holds still while the player types, so his drawing never takes frames from the typing
    R.onKey = () => {
      if (!R.stage) return;
      if (!R.paused) { R.paused = true; R.stage.pause(true); }
      clearTimeout(R.resume); R.resume = setTimeout(() => { if (R.stage && !R.dead) { R.paused = false; R.stage.pause(false); } }, 1500);
    };
    document.addEventListener('keydown', R.onKey, { capture: true, passive: true });
    const view = el.querySelector('.tm-view');
    // the line starts straight away; he joins it once his model has loaded, in the gesture of the line he's on
    say(steps);
    if (still) portrait(view);
    else {
      try {
        await Lazy.need('operator');
        if (R.dead) return R;
        const stage = await OpStage.mount(view, { ops: [{ preset: PRESET, anim: 'idle', rot: o.big ? 0.18 : 0.3, t: 0.6 }], frame: o.big ? 'thigh' : 'waist', span: o.big ? 0.36 : 0.3, headroom: o.big ? 0.04 : 0.14, live: true, fps: 30, yaw: 0.1, fov: 24, maxDpr: o.big ? 1.5 : 1.25 });
        if (R.dead) { stage.dispose(); return R; }
        R.stage = stage; view.classList.add('live');
        const s = R.steps[Math.min(R.i, R.steps.length - 1)];
        if (s) gesture(s.anim, s.once);
      } catch (e) { console.warn('Typemaster', e); portrait(view); }
    }
    return R;
  }
  function portrait(view) {
    if (!window.Avatar) return;
    Avatar.thumb({ me: PRESET }, cur && cur.big ? 320 : 160).then(url => {
      if (!url || !view.isConnected) return;
      const img = new Image(); img.src = url; img.alt = ''; img.className = 'tm-pic'; view.prepend(img);
    }).catch(() => {});
  }

  // his lines, one after the other, each with its gesture
  function say(steps) {
    const R = cur; if (!R) return;
    R.steps = (Array.isArray(steps) ? steps : [steps]).map(s => (typeof s === 'string' ? { text: s } : s));
    R.i = 0; R.typed = 0;
    clearTimeout(R.timer);
    const line = R.el.querySelector('.tm-line'), sr = R.el.querySelector('[aria-live]');
    sr.textContent = R.steps.map(s => s.text).join(' ');
    line.innerHTML = '';
    if (R.still) {
      line.innerHTML = R.steps.map(s => `<span${R.big ? ' class="tm-p"' : ''}>${esc(s.text)}</span>`).join(' ');
      const last = R.steps[R.steps.length - 1]; if (last && last.anim) gesture(last.anim);
      return done();
    }
    next();
  }
  function gesture(anim, once) {
    const R = cur; if (!R || !R.stage) return;
    if (anim) R.stage.play(0, anim);
    if (once) R.stage.play(0, once);
  }
  function next() {
    const R = cur; if (!R || R.dead) return;
    const s = R.steps[R.i];
    if (!s) return done();
    gesture(s.anim, s.once);
    const line = R.el.querySelector('.tm-line');
    const span = document.createElement('span'); if (R.big) span.className = 'tm-p'; line.append(span, document.createTextNode(' '));
    const caret = R.el.querySelector('.tm-caret') || Object.assign(document.createElement('i'), { className: 'tm-caret' });
    let t0 = performance.now();
    const tick = now => {
      if (R.dead) return;
      const n = Math.min(s.text.length, Math.floor((now - t0) / 1000 * CPS));
      span.textContent = s.text.slice(0, n); span.after(caret);
      if (n < s.text.length) { R.raf = requestAnimationFrame(tick); return; }
      R.i++;
      R.timer = setTimeout(next, R.i < R.steps.length ? 650 : 0);
    };
    R.raf = requestAnimationFrame(tick);
  }
  function done() {
    const R = cur; if (!R) return;
    R.el.classList.add('done');
    clearTimeout(R.timer);
    // shown all at once, the line gets the time it would have taken to type out on top
    const extra = R.still ? R.steps.reduce((a, x) => a + x.text.length, 0) / CPS * 1000 : 0;
    if (R.hold !== Infinity) R.timer = setTimeout(() => { if (cur === R) hide(); }, R.hold + extra);
  }
  // a gesture and a new line on the panel that is up (a pass in the academy)
  function react(anim, text, o = {}) {
    const R = cur; if (!R || R.dead) return false;
    cancelAnimationFrame(R.raf); clearTimeout(R.timer);
    if (R.stage && R.paused) { clearTimeout(R.resume); R.paused = false; R.stage.pause(false); }
    R.el.classList.remove('done');
    if (o.hold !== undefined) R.hold = o.hold;
    if (text) say([{ text, anim, once: o.once }]); else { gesture(anim, o.once); done(); }
    return true;
  }
  function hide(now) {
    const R = cur; if (!R) return;
    cur = null; R.dead = true;
    cancelAnimationFrame(R.raf); clearTimeout(R.timer); clearTimeout(R.resume);
    document.removeEventListener('keydown', R.onKey, { capture: true });
    const gone = () => { if (R.stage) R.stage.dispose(); R.el.remove(); };
    if (now || R.still) return gone();
    R.el.classList.remove('on'); R.el.classList.add('out');
    setTimeout(gone, 260);
  }
  // a new page takes him away (a page that changes inside itself, such as the academy, calls hide())
  addEventListener('wpm-route', e => { if (cur && e.detail && e.detail.name !== cur.route) hide(); });

  return { PRESET, NAME, seen, show, react, hide, active: () => !!cur,
    // for tests: the time one draw of his stage takes, in ms
    drawMs(n = 20) { const st = cur && cur.stage; if (!st) return null; const t = performance.now(); for (let i = 0; i < n; i++) st.render(); return +((performance.now() - t) / n).toFixed(2); } };
})();
