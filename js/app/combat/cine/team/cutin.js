// TeamCutin (Gid, 4 Dec 2026: team-up cut-ins): when a team-up fires, both operators' faces flash in before the
// two-bot cutscene. Two slanted panels slide in from opposite sides, yours from the left and the helper's from the
// right, the move's name slams in across the middle, speed lines run, a flash, then the card slides off to the right,
// leaning, behind a lit edge, and the film is under it.
// DOM and CSS only (css/cutin.css), over the arena's canvas; the faces are Avatar.thumb portraits rendered ahead
// of time, so nothing loads while it plays. A face that isn't ready yet leaves its panel with the name only.
//
// Timing: Cine.play (cine.js) runs this first for any 'team:' cutscene, with the fight already held by the page.
// It holds the screen for 0.85 s, then starts the film under its wipe, which clears over the film's first 0.25 s
// (the letterbox bars are still coming in then). So a team-up holds the fight 0.85 s longer than its film.
// Reduced motion: no slides, lines, flash or wipe; the card fades in, holds and fades out over the same time.
//
//   TeamCutin.prep(helperName)        portraits ahead of time: yours always, the helper's when named (TeamUp calls
//                                     this when a fight's caller is made and when a helper calls a move)
//   TeamCutin.play(def, raw, film)    shows the cut-in over raw.host, calls film() at the wipe; resolves to film()'s
//                                     result (false if the page went away first)
//   TeamCutin.HOLD, TeamCutin.WIPE    ms before the film starts, ms the wipe takes after that
//   TeamCutin.skip()                  tests: on to the film now
window.TeamCutin = (() => {
  const HOLD = 850, WIPE = 250;
  const faces = new Map();
  let wake = null;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // portraits about 480 px across at most, whatever the screen's density (a bigger one costs a longer read-back mid-fight)
  const SIZE = 320, SHOW = () => Math.min(320, Math.round(480 / Math.max(1, Math.min(3, window.devicePixelRatio || 1))));
  function face(key, look) {
    if (faces.has(key)) return faces.get(key);
    const e = { url: null, p: Promise.resolve(null) };
    faces.set(key, e);
    // decoded ahead too, so putting the card up costs no image decode
    if (window.Avatar && look) e.p = Avatar.thumb(look, SIZE, SHOW()).then(u => { if (u) { e.img = new Image(); e.img.src = u; return e.img.decode().catch(() => null).then(() => (e.url = u)); } return null; }).catch(() => null);
    return e;
  }
  const mine = () => face('me', window.Avatar ? Avatar.mine() : null);
  const theirs = name => face('bot:' + name, window.Avatar ? Avatar.bot(name) : null);
  function prep(name) {
    try { mine(); if (name) theirs(name); } catch (e) {}
  }
  function myName() { try { return (window.WPM && WPM.profile().name) || 'You'; } catch (e) { return 'You'; } }

  function panel(side, name, url, still) {
    return `<div class="tcut-p ${side}${url ? '' : ' noface'}"><div class="tcut-in">
      ${still ? '' : `<span class="tcut-sl">${lines(7)}</span>`}
      ${url ? `<img class="tcut-face" src="${url}" alt="">` : ''}
      <b class="tcut-name">${esc(name)}</b>
    </div></div>`;
  }
  function lines(n) {
    let s = '';
    for (let i = 0; i < n; i++) {
      const top = (i / n) * 100 + Math.random() * (100 / n), w = 12 + Math.random() * 30, d = Math.random() * 0.25, len = 0.28 + Math.random() * 0.22;
      s += `<i style="top:${top.toFixed(1)}%;width:${w.toFixed(0)}%;animation-delay:${d.toFixed(2)}s;animation-duration:${len.toFixed(2)}s"></i>`;
    }
    return s;
  }

  // the cut-in's own sound (Gid, 4 Dec 2026: it was silent): an air whoosh as the panels slide in and a shorter,
  // brighter one on the wipe into the film. Made here on the site's one AudioContext, at the Effects volume.
  function whoosh(len, from, to, gain) {
    try {
      if (!window.WPMAudio || !window.TT || !TT.soundOn()) return;
      const ac = WPMAudio.ctx(); if (ac.state === 'suspended') ac.resume();
      const t = ac.currentTime + 0.01, n = Math.ceil(ac.sampleRate * len), buf = ac.createBuffer(1, n, ac.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      const src = ac.createBufferSource(); src.buffer = buf;
      const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.4;
      bp.frequency.setValueAtTime(from, t); bp.frequency.exponentialRampToValueAtTime(to, t + len);
      const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + len * 0.35); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      src.connect(bp).connect(g).connect(WPMAudio.out(ac, 'fx'));
      src.start(t); src.stop(t + len + 0.02);
    } catch (e) {}
  }

  async function play(def, raw, film) {
    const run = () => { try { return film(); } catch (e) { console.error(e); return Promise.resolve(false); } };
    const host = raw && raw.host;
    if (!host || !host.isConnected) return run();
    const mateName = (raw.partner && raw.partner.name) || '';
    const you = mine(), mate = mateName ? theirs(mateName) : { url: null, p: Promise.resolve(null) };
    // a portrait already in Avatar's cache resolves in a tick; one still rendering is left out
    await Promise.race([Promise.all([you.p, mate.p]), new Promise(r => setTimeout(r, 40))]);
    const reduce = !!raw.reduce || matchMedia('(prefers-reduced-motion: reduce)').matches;
    const el = document.createElement('div');
    // Reduce flashing (on unless turned off, as Cine reads it) keeps the flash soft
    let calm = raw.calm;
    if (calm == null) try { calm = JSON.parse(localStorage.getItem('wpm-breach-settings') || '{}').reduceFlash !== false; } catch (e) { calm = true; }
    el.className = 'tcut cine-hud' + (reduce ? ' rm' : '') + (calm ? ' calm' : '');
    el.setAttribute('aria-hidden', 'true');
    // .tcut-all is wider than the screen so the wipe (it slides off to the right, leaning) never shows its far edges
    el.innerHTML = `<div class="tcut-all"><div class="tcut-dim"></div>${reduce ? '' : '<div class="tcut-edge"></div>'}<div class="tcut-box">
      ${panel('a', myName(), you.url, reduce)}
      ${panel('b', mateName || 'Helper', mate.url, reduce)}
      <div class="tcut-band"><span class="tcut-tag">Team up</span><b class="tcut-move">${esc(def.name || '')}</b></div>
      ${reduce ? '' : '<div class="tcut-flash"></div>'}</div></div>`;
    // over the arena; a film that fills the window (raw.expand) gets a cut-in that fills it too
    if (raw.expand || getComputedStyle(host).position === 'static') {
      const r = raw.expand ? { left: 0, top: 0, width: innerWidth, height: innerHeight } : host.getBoundingClientRect();
      Object.assign(el.style, { position: 'fixed', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
      document.body.append(el);
    } else host.append(el);
    whoosh(0.42, 380, 2600, 0.5);
    TeamCutin.last = { at: performance.now(), you: !!you.url, mate: !!mate.url, name: def.name, mateName };
    await new Promise(r => { const tm = setTimeout(r, TeamCutin.HOLD); wake = () => { clearTimeout(tm); r(); }; });   // (tests lengthen it for stills)
    wake = null;
    if (!host.isConnected) { el.remove(); return false; }
    // the film sets up first (a heavy, blocking step), then the wipe runs over its first frames
    const p = run();
    whoosh(0.26, 1800, 500, 0.35);
    requestAnimationFrame(() => { el.classList.add('out'); setTimeout(() => el.remove(), TeamCutin.WIPE + 80); });
    return p;
  }
  // tests: on to the film now
  function skip() { if (wake) wake(); }
  return { prep, play, skip, HOLD, WIPE, faces, last: null };
})();
