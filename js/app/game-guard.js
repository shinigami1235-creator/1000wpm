// A fight in progress holds on to the player (Gid, 28 Nov 2026):
//   - a menu link, the back button or a typed address asks "End the fight?" first, and closing the tab
//     gets the browser's own leave prompt
//   - Esc opens a menu: Resume, How to play (when the page has a guide) and End fight. Fights that can
//     stop the clock pause while it's open; the live raid can't, and the menu says so
//   - ending a fight, however it ends, shows the result: time, damage, words, the fight's own counts,
//     XP and coins, with share buttons
//
//   GameGuard.start({
//     name: 'raid',                       // "End the raid?"
//     live: () => bool,                   // false: nothing to guard right now (not typing yet, result showing)
//     pause: on => {},                    // optional; without it the menu says the fight keeps going
//     end: leaving => summary | null,     // records the fight and returns what the result shows
//     after: () => {},                    // what the page does after End fight from the Esc menu
//     guide: () => {},                    // optional: opens the page's How to play panel
//     esc: () => bool,                    // optional: false lets the page keep this Esc (a drawer is open)
//   })
//   GameGuard.stop()                      the page left the fight on its own (a result screen, unmount)
//   GameGuard.result(summary)             the result window on its own
//   GameGuard.shareHtml(text) + GameGuard.wire(root, text)   share buttons for a page's own result screen
//   GameGuard.opHtml(won, cls) + GameGuard.operator(root)    your operator on a page's own result screen
//
// summary: { label, title, sub, stats: [[name, value]], xp, coins, share, op: 'win' | 'lose' | 'left' (optional, your operator;
//   'left' is for leaving a fight that's still going: standing, not kneeling) }
window.GameGuard = (() => {
  let g = null, dlg = null, mode = '', paused = false;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const fmt = n => (typeof n === 'number' ? Math.round(n).toLocaleString('en-US') : n);
  const live = () => !!(g && (!g.live || g.live()));
  const site = () => 'https://' + (window.SITE_URL || '10000wpm.com') + '/';

  function start(o) {
    stop();
    g = o;
    Router.guard(want => { if (!live()) return true; ask(want); return false; });
    addEventListener('beforeunload', unload);
    document.addEventListener('click', link, true);
  }
  function stop() {
    if (!g) return;
    if (mode === 'ask' || mode === 'menu') close();
    g = null;
    Router.guard(null);
    removeEventListener('beforeunload', unload);
    document.removeEventListener('click', link, true);
  }
  function unload(e) { if (live()) { e.preventDefault(); e.returnValue = ''; } }
  // menu links are caught before the address changes, so the history keeps no extra entry
  function link(e) {
    const a = e.target.closest && e.target.closest('a[href^="#/"]');
    if (!a || a.target === '_blank' || e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;
    if (!live() || a.getAttribute('href') === location.hash) return;
    e.preventDefault(); e.stopPropagation();
    ask(a.getAttribute('href'));
  }

  // ---------- the window ----------
  function box() {
    if (dlg) return dlg;
    dlg = document.createElement('dialog');
    dlg.className = 'gg';
    dlg.setAttribute('aria-labelledby', 'gg-h');
    document.body.append(dlg);
    dlg.addEventListener('cancel', e => { e.preventDefault(); back(); });
    dlg.addEventListener('click', e => {
      const b = e.target.closest('[data-gg]');
      if (!b) { if (e.target === dlg && mode !== 'result') back(); return; }
      const k = b.dataset.gg;
      if (k === 'stay' || k === 'resume') back();
      else if (k === 'end') finish(dlg.dataset.want || '');
      else if (k === 'guide') { const o = g; back(); if (o && o.guide) o.guide(); }
      else if (k === 'done') close();
    });
    return dlg;
  }
  function show(m, html, focus) {
    const d = box();
    mode = m;
    d.innerHTML = html;
    d.dataset.mode = m;
    if (!d.open) d.showModal();
    const f = d.querySelector(focus || '[data-gg]');
    if (f) f.focus();
  }
  function close() {
    if (mode === 'result') opDrop();
    mode = '';
    if (dlg && dlg.open) dlg.close();
    if (dlg) delete dlg.dataset.want;
  }
  // Esc, the backdrop, Keep fighting and Resume: back to the fight
  function back() {
    if (mode === 'result') { close(); return; }
    close();
    if (paused && g && g.pause) g.pause(false);
    paused = false;
    // the page's typing box takes the keys again
    const ta = document.querySelector('#view .sr-input');
    if (ta) ta.focus({ preventScroll: true });
  }
  function hold() { if (g && g.pause && !paused) { paused = true; g.pause(true); } }
  const keepsGoing = () => (g.pause ? '' : `<p class="gg-note">The ${esc(g.name || 'fight')} keeps going while this is open.</p>`);

  function ask(want) {
    if (!g) return;
    hold();
    show('ask', `
      <h2 id="gg-h">End the ${esc(g.name || 'fight')}?</h2>
      <p>You keep the damage, XP and credits you have so far and see your result.</p>
      ${keepsGoing()}
      <div class="gg-row"><button class="btn out" type="button" data-gg="stay">Keep fighting</button><button class="btn" type="button" data-gg="end">End ${esc(g.name || 'fight')}</button></div>`);
    dlg.dataset.want = want || '';
  }
  function menu() {
    hold();
    show('menu', `
      <h2 id="gg-h">${g.pause ? 'Paused' : 'Menu'}</h2>
      ${keepsGoing()}
      <div class="gg-col">
        <button class="btn" type="button" data-gg="resume">Resume <kbd>Esc</kbd></button>
        ${g.guide ? '<button class="btn out" type="button" data-gg="guide">How to play</button>' : ''}
        <button class="btn out gg-end" type="button" data-gg="end">End ${esc(g.name || 'fight')}</button>
      </div>`);
  }
  function finish(want) {
    const o = g;
    close();
    paused = false;
    if (!o) return;
    let sum = null;
    try { sum = o.end(!!want); } catch (e) { console.error(e); }
    stop();
    if (want) Router.leave(want);
    else if (o.after) o.after();
    if (sum) result(sum);
  }

  // ---------- the result ----------
  function result(s) {
    const rows = (s.stats || []).filter(r => r && r[1] !== undefined && r[1] !== null);
    show('result', `${s.op ? opHtml(s.op === 'left' ? 'left' : s.op === 'win', 'gg-op') : ''}
      <span class="gg-label"><svg class="gg-mark" viewBox="0 0 2001 2428" aria-hidden="true"><use href="#i-ctrl"/></svg>// ${esc(s.label || 'RESULT')}</span>
      <h2 id="gg-h">${esc(s.title || 'Fight over')}</h2>
      ${s.sub ? `<p class="gg-sub">${esc(s.sub)}</p>` : ''}
      <dl class="gg-stats">${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${typeof v === 'number' ? fmt(v) : v}</dd></div>`).join('')}</dl>
      ${s.xp || s.coins ? `<p class="gg-gain">${window.UI && UI.coin ? UI.coin() : ''}<span><b>+${fmt(s.coins || 0)}</b> credits and <b>+${fmt(s.xp || 0)}</b> XP</span></p>` : ''}
      ${s.rule ? `<p class="gg-rule">${esc(s.rule)}</p>` : ''}
      ${s.share ? shareHtml(s.share) : ''}
      <div class="gg-row"><button class="btn" type="button" data-gg="done">Done <kbd>Esc</kbd></button></div>`, '[data-gg="done"]');
    if (s.share) wire(dlg, s.share);
    if (s.op) operator(dlg);
  }

  // ---------- your operator on a result screen (Gid, 4 Dec 2026) ----------
  // opHtml(won) goes in the result's markup and operator(root) fills it once the result is on screen: your own operator
  // (Operator.mine()) in its win pose or down on its knees, on a lite body, still on the Low graphics setting. It loads
  // only then, never during a fight, and fades in. CSS hides it on narrow screens (css/site.css, .res-op) and it never
  // shows in Terminal mode. One at a time: it goes when its result is hidden or removed.
  let opCur = null, opT = 0;
  // frame: 'waist' for a small box (the win pose from the hips up); a loss always shows the whole body on its knees
  const opHtml = (won, cls = '', frame = '') => `<div class="res-op ${cls}" data-res-op="${won === 'left' ? 'left' : won ? 'win' : 'lose'}"${frame ? ` data-frame="${frame}"` : ''} aria-hidden="true"></div>`;
  const shown = n => n.isConnected && n.getClientRects().length > 0;
  function opDrop() {
    clearInterval(opT); opT = 0;
    const p = opCur; opCur = null;
    if (p) p.then(st => st && st.dispose());
  }
  function operator(root) {
    const host = root && root.querySelector('[data-res-op]');
    if (!host || host.dataset.on) return;
    host.dataset.on = '1';
    if (window.TypeOpts && TypeOpts.get('display') === 'terminal') { host.remove(); return; }
    if (!shown(host) || !window.Lazy) return;   // hidden on a narrow screen
    opDrop();
    const won = host.dataset.resOp === 'win', left = host.dataset.resOp === 'left';
    const g = window.TypeOpts && TypeOpts.gfx ? TypeOpts.gfx() : null;
    const p = (async () => {
      await Lazy.need('operator');
      if (!host.isConnected) return null;
      const st = await OpStage.mount(host, {
        ops: [{ preset: Operator.mine(), anim: won ? 'celebrate' : left ? 'idle' : 'defeat', rot: won || left ? 0.25 : 0.45, t: 0.5 }],   // left of the stats, turned toward them (Gid, 5 Dec 2026)
        frame: won || left ? host.dataset.frame || 'full' : 'kneel', shadow: true, still: !!(g && g.level === 'low'), fps: 30, maxDpr: 1.25,
      });
      if (!host.isConnected) { st.dispose(); return null; }
      requestAnimationFrame(() => host.classList.add('on'));
      return st;
    })().catch(e => { console.warn('result operator', e); return null; });
    opCur = p;
    opT = setInterval(() => { if (opCur === p && !shown(host)) opDrop(); }, 1000);
  }

  // ---------- share ----------
  function shareHtml(text) {
    const url = site(), t = encodeURIComponent(text), u = encodeURIComponent(url);
    return `<div class="gg-share">
      <span>Share your result</span>
      ${navigator.share ? '<button class="btn sm" type="button" data-share="native">Share</button>' : ''}
      <a class="btn out sm" href="https://x.com/intent/post?text=${t}&url=${u}" target="_blank" rel="noopener noreferrer">X</a>
      <a class="btn out sm" href="https://www.facebook.com/sharer/sharer.php?u=${u}" target="_blank" rel="noopener noreferrer">Facebook</a>
      <button class="btn out sm" type="button" data-share="copy">Copy</button>
      ${window.ShareCard ? '<button class="btn out sm" type="button" data-share="image">Image</button>' : ''}
    </div>`;
  }
  function wire(root, text) {
    root.querySelectorAll('[data-share]').forEach(b => b.addEventListener('click', async () => {
      const full = `${text} ${site()}`;
      if (b.dataset.share === 'native') { try { await navigator.share({ title: 'Stormtyper', text, url: site() }); } catch (e) {} return; }
      // the result as a picture with the CTRL logo (js/app/share-card.js)
      if (b.dataset.share === 'image') { const r = await ShareCard.save(text); if (r === 'saved') { b.textContent = 'Saved'; setTimeout(() => { b.textContent = 'Image'; }, 1800); } return; }
      try { await navigator.clipboard.writeText(full); b.textContent = 'Copied'; } catch (e) { b.textContent = "Can't copy"; }
      setTimeout(() => { b.textContent = 'Copy'; }, 1800);
    }));
  }

  // ---------- keys ----------
  // capture phase on window, so the fight's own key handlers never see a key meant for the window
  addEventListener('keydown', e => {
    if (dlg && dlg.open) {
      e.stopPropagation();
      if (e.key === 'Escape') { e.preventDefault(); back(); }
      return;
    }
    if (e.key !== 'Escape' || e.repeat || !live()) return;
    const a = document.activeElement;
    if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && !a.classList.contains('sr-input')) return;
    if (g.esc && !g.esc()) return;
    e.preventDefault(); e.stopPropagation();
    menu();
  }, true);

  // an End button on the page: asks first while there's something to lose
  function confirm() { if (!g) return; if (live()) ask(''); else finish(''); }

  // ---------- losing the link: the screen shuts down (Gid, 4 Dec 2026) ----------
  // When your bot goes down you lose your connection to it, so instead of a window popping up the whole screen dies:
  //   1. the first line (SYSTEM CRITICAL, or POWER CELL DEPLETED when the battery ran out) in red over the fight,
  //      the picture jerking sideways two or three times and a falling tone
  //   2. CONNECTION TERMINATED, then an old TV switching off: black closes in from the top and bottom to a white
  //      line, the line closes to a dot, the dot goes out
  //   3. a moment of black, then boot lines typed out, and the overlay fades off the result underneath
  // About 6.5 s the first time in a visit and 4.5 s after that (Gid: 3.5 s was too short to take in); any key or
  // click skips it after the first second
  // and the key goes nowhere else. Reduce flashing drops the jerks; reduced motion only fades to black and back.
  //   GameGuard.shutdown({ first: 'POWER CELL DEPLETED', boot: ['charging in the hangar'] }) -> Promise, resolved
  //   as the result should appear
  let shutSeen = false;
  function shutdown(o = {}) {
    const calm = (() => { try { return !!(window.TypeOpts && TypeOpts.calm && TypeOpts.calm()); } catch (e) { return true; } })();
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const long = !shutSeen; shutSeen = true;
    const k = long ? 1 : 0.7;                     // after the first one in a visit each step runs a bit quicker
    const T = { red: 1700 * k, cut: 1000 * k, black: 1100 * k, boot: 2600 * k, out: 400 };
    const boot = ['> rebooting link...', ...(o.boot || ['> operator handshake ... OK']), '> loading report'];
    const root = document.createElement('div');
    root.className = 'sd' + (calm ? ' calm' : '') + (still ? ' still' : '');
    root.setAttribute('role', 'alert');
    root.innerHTML = `<i class="sd-tint"></i><i class="sd-bar t"></i><i class="sd-bar b"></i><i class="sd-bar l"></i><i class="sd-bar r"></i><i class="sd-line"></i>
      <p class="sd-msg"><b>${esc(o.first || 'SYSTEM CRITICAL')}</b><span>CONNECTION TERMINATED</span></p><pre class="sd-boot" aria-hidden="true"></pre>`;
    root.style.setProperty('--cut', T.cut + 'ms');
    document.body.append(root);
    const view = document.getElementById('view');
    return new Promise(done => {
      const t0 = performance.now(), timers = [], at = (ms, f) => timers.push(setTimeout(f, ms));
      let over = false;
      const finish = () => {
        if (over) return; over = true;
        timers.forEach(clearTimeout); removeEventListener('keydown', onKey, true); root.removeEventListener('pointerdown', onPtr);
        if (view) view.classList.remove('sd-jolt');
        done();
        root.classList.add('out');
        setTimeout(() => root.remove(), T.out + 40);
      };
      const skip = () => { if (performance.now() - t0 > 1000) finish(); };
      const onKey = e => { e.preventDefault(); e.stopImmediatePropagation(); skip(); };
      const onPtr = e => { e.preventDefault(); skip(); };
      addEventListener('keydown', onKey, true); root.addEventListener('pointerdown', onPtr);
      tone(long);
      requestAnimationFrame(() => root.classList.add('on'));
      // the picture jerks sideways two or three times (not with Reduce flashing)
      if (!calm && !still && view) [80, 260, 430, 900].forEach((ms, i) => at(ms * k, () => { view.style.setProperty('--sdx', `${[-14, 9, -5, 11][i]}px`); view.classList.remove('sd-jolt'); void view.offsetWidth; view.classList.add('sd-jolt'); }));
      at(T.red * 0.45, () => root.classList.add('term'));
      at(T.red, () => root.classList.add('cut'));                        // the TV switching off
      at(T.red + T.cut, () => root.classList.add('dark'));
      const b0 = T.red + T.cut + T.black, pre = root.querySelector('.sd-boot');
      // the boot lines type out a letter at a time, each line with a short pause before the next
      const per = T.boot / boot.length;
      boot.forEach((l, i) => {
        const t1 = b0 + per * i, step = Math.min(28, (per * 0.7) / l.length);
        at(t1, () => { if (i) pre.textContent += '\n'; });
        for (let c = 0; c < l.length; c++) at(t1 + step * (c + 1), () => { pre.textContent += l[c]; });
      });
      at(b0 + T.boot + 300 * k, finish);
    });
  }
  // a falling tone and a click as the picture goes, quiet, only with the site's sound on
  function tone(long) {
    let on = true; try { on = !window.TT || !TT.soundOn || TT.soundOn(); } catch (e) {}
    if (!on) return;
    try {
      const C = window.__sdAudio || (window.__sdAudio = new (window.AudioContext || window.webkitAudioContext)());
      if (C.state === 'suspended') C.resume();
      const t = C.currentTime, len = long ? 1.1 : 0.55;
      const o = C.createOscillator(), g = C.createGain();
      o.type = 'sawtooth'; o.frequency.setValueAtTime(420, t); o.frequency.exponentialRampToValueAtTime(38, t + len);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.09, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      const f = C.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(2400, t); f.frequency.exponentialRampToValueAtTime(200, t + len);
      o.connect(f).connect(g).connect(C.destination); o.start(t); o.stop(t + len + 0.05);
      // the click of the tube going off
      const n = C.createBufferSource(), buf = C.createBuffer(1, C.sampleRate * 0.06, C.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
      const ng = C.createGain(); ng.gain.value = 0.12; n.buffer = buf; n.connect(ng).connect(C.destination); n.start(t + len * 0.6);
    } catch (e) {}
  }

  return { start, stop, confirm, result, shareHtml, wire, opHtml, operator, shutdown, active: () => live(), open: () => !!(dlg && dlg.open) };
})();
