// TermKit: the parts every Terminal mode view shares (the World Boss in term-boss.js, the Superbosses in
// term-sb.js). Text helpers, the ASCII portrait with its damage and special effects, the operation log, the
// traffic graph and the combo tier row. Nothing here flashes more than twice a second or moves the screen.
//   TermKit.art(preEl, data)        data from TermArt (term-art.js): { lines, red }
//     .state                        { frac, phase, weak, dead, jolt (until, ms clock) }; change it, then paint
//                                   and, for a boss that needs them (Sovereign Protocol): hide (a mask in the data, such
//                                   as 'sword', whose cells go blank), drop (rows the picture sits lower: knocked down),
//                                   hot (the glow cells in alert red), dim (the glow cells unlit), over ({ key, draw }:
//                                   a drawing held over the picture until it is cleared, redrawn when key changes)
//     .fx(kind, ms)  .paint(t)  .fit()  .set(data)   kind: a name below, or a function u -> cells
//     .kick(power, label)           a hit knocks it back: 1 a raid hit, 2 your payload or a crit, 3 a stagger or armour off.
//                                   It also sparks where it lands (cracks at 2, falling debris at 3) and label ('-900')
//                                   floats up from there
//     .windup(ms)  .strike()        it pulls back with its glow lit for ms, then lunges (strike() early ends it)
//     .hold(on)                     stops the motion (the game paused)
//   The portrait moves (Art, 4 Dec 2026: "moving a bit more", "react more whenever it gets attacked"): it drifts round
//   a slow oval inside its panel, quicker each phase, and its glow breathes. It is motion and no flashes, so it runs
//   with Reduce flashing on; with the OS's reduced motion it holds still and a hit only shifts it one cell.
//   TermKit.log(olEl)               .line(tag, text, cls, time)  .trim()
//   TermKit.net(canvas, label)      .add(dmg, mine)  .paint()   damage a second, the last 90 s
//   TermKit.tiers(el, state)        the five combo tiers from Combat.TIERS, state { combo, tier }
window.TermKit = (() => {
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmt = n => Math.round(n).toLocaleString('en-US');
  const pad = (n, w) => String(n).padStart(w, '0');
  const clock = d => `${pad(d.getHours(), 2)}:${pad(d.getMinutes(), 2)}:${pad(d.getSeconds(), 2)}`;
  const snake = s => String(s).toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '');
  const file = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  // a bar drawn in text: n cells, f filled
  const tbar = (f, n) => { const k = Math.max(0, Math.min(n, Math.round(f * n))); return '█'.repeat(k) + '░'.repeat(n - k); };
  const on = () => !!(window.TypeOpts && TypeOpts.get('display') === 'terminal');

  // the special each spell draws over the portrait
  const FX_OF = { 'binary-rain': 'rain', 'data-spike': 'spike', 'glitch-blade': 'slash', 'electro-storm': 'bolt', 'neon-nova': 'ring', 'packet-storm': 'ring', 'echo-pulse': 'spike',
    'cryo-lock': 'lock', 'safe-mode': 'frame', 'combo-shield': 'frame', 'hyper-thread': 'scan', 'system-purge': 'scan', frenzy: 'scan', 'void-sphere': 'ring', 'kernel-panic': 'lock', 'root-access': 'scan', 'quantum-split': 'frame' };

  // ---------- the ASCII portrait ----------
  const still = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const DRIFT = [8, 7, 6, 5, 4];   // seconds a lap of the oval takes, by phase
  function art(pre, data) {
    const moves = !still() && !!pre.animate;
    if (moves) pre.classList.add('wbt-live');
    let lap = -1, kickAt = 0, wind = null, windT = 0;
    const play = (frames, o) => { try { return pre.animate(frames, { composite: 'add', ...o }); } catch (e) { return null; } };
    function kick(power = 1, label) {
      const t = performance.now();
      spark(power, label, t);
      st.jolt = Math.max(st.jolt, t + 120 + 60 * power);
      paint(t); setTimeout(() => paint(), 140 + 60 * power);
      if (!moves || (power < 2 && t - kickAt < 450)) return;
      kickAt = t;
      const x = 2 + 2.5 * power;
      play([{ transform: 'none' }, { transform: `translateX(${x}%) scale(${1 - 0.02 * power}) rotate(${0.7 * power}deg)`, offset: 0.25 },
        { transform: `translateX(${-x * 0.25}%)`, offset: 0.65 }, { transform: 'none' }], { duration: 260 + 90 * power, easing: 'ease-out' });
    }
    // ---- hit sparks (Gid, 4 Dec 2026: "add some visual effects to the bosses hit") ----
    // a star where it lands, a ring of strokes, then dots flying out; your big hits leave red cracks, a stagger
    // drops debris. Never more than about two small ones a second, and drawn at 12 frames a second while any is live.
    const sparks = [];
    let sparkAt = 0, sparkT = 0;
    const RING1 = [[-1, -2, '\\'], [-1, 0, '|'], [-1, 2, '/'], [0, -2, '-'], [0, 2, '-'], [1, -2, '/'], [1, 0, '|'], [1, 2, '\\']];
    function spark(power, label, t) {
      if (!order || !order.length || st.dead > 0) return;
      if (power < 2 && t - sparkAt < 450) return;
      sparkAt = t;
      // a cell on the body, from the part of the shuffle that damage wears away last
      const k = order[order.length - 1 - ((Math.random() * order.length * 0.6) | 0)], r = (k / AW) | 0, c = k % AW;
      const sp = { r, c, t0: t, ms: 320 + 160 * power, p: power, crack: [], debris: [] };
      if (power >= 2) { let rr = r, cc = c; for (let i = 0; i < 2 + 2 * power; i++) { rr += ((i * 7 + c) % 3) - 1; cc += (i % 2 ? 1 : -1) * (1 + (i % 3 === 0)); sp.crack.push([rr, cc, i % 2 ? '#' : '%']); } }
      if (power >= 3) for (let i = 0; i < 6; i++) sp.debris.push([c - 5 + i * 2, ',.\'`;:'[i]]);
      sparks.push(sp);
      if (sparks.length > 5) sparks.shift();
      if (label) float(label, r, c, power);
      if (!sparkT) sparkLoop();
    }
    function sparkLoop() { sparkT = setTimeout(() => { sparkT = 0; paint(); if (sparks.length) sparkLoop(); }, 80); }
    function sparkCells(t, g, red) {
      const o = [];
      const put = (r, c, ch) => { if (r >= 0 && r < AH && c >= 0 && c < AW) (o[r] ||= [])[c] = ch; };
      for (let i = sparks.length - 1; i >= 0; i--) {
        const sp = sparks[i], u = (t - sp.t0) / sp.ms;
        // the cracks stay a little longer than the spark, in the boss's red
        if (u >= 1.8) { sparks.splice(i, 1); continue; }
        for (const [r, c, ch] of sp.crack) if (r >= 0 && r < AH && c >= 0 && c < AW && u < 1.8) { g[r][c] = ch; red[r][c] = true; }
        if (u >= 1) continue;
        const { r, c, p } = sp, w = p >= 2 ? 2 : 1;
        if (u < 0.25) { put(r, c, '*'); if (p >= 2) { put(r, c - 1, '<'); put(r, c + 1, '>'); } }
        else if (u < 0.55) for (const [dr, dc, ch] of RING1) put(r + dr * w, c + dc * w, ch);
        else for (const [dr, dc] of RING1) put(r + dr * (w + 1), c + dc * (w + 1), p >= 2 ? '*' : '.');
        for (const [dc, ch] of sp.debris) put(r + Math.round(u * 6), dc, ch);
      }
      return o;
    }
    // the damage number: rises from the hit and fades (a still fade with reduced motion)
    function float(label, r, c, power) {
      const box = pre.parentNode; if (!box || !AW) return;
      if (box.querySelectorAll('.wbt-dmg').length >= 4) return;
      const el = document.createElement('span');
      el.className = 'wbt-dmg' + (power >= 2 ? ' big' : '');
      el.textContent = label;
      el.style.left = (pre.offsetLeft + ((c + 0.5) / AW) * pre.offsetWidth).toFixed(0) + 'px';
      el.style.top = (pre.offsetTop + (r / AH) * pre.offsetHeight).toFixed(0) + 'px';
      box.append(el);
      setTimeout(() => el.remove(), 900);
    }
    const PULL = 'translateY(-3%) scale(1.06)';
    function windup(ms) {
      if (!(ms > 0)) return;
      strike(true);
      st.hot = true; paint();
      if (moves) wind = play([{ transform: 'none' }, { transform: PULL }], { duration: ms, easing: 'ease-in', fill: 'forwards' });
      windT = setTimeout(() => strike(), ms);
    }
    function strike(quiet) {
      clearTimeout(windT);
      const was = !!wind || st.hot;
      if (wind) { wind.cancel(); wind = null; }
      if (!was) return;
      st.hot = false; paint();
      if (!quiet && moves) play([{ transform: PULL }, { transform: 'translateY(2%) scale(1.12)', offset: 0.3 }, { transform: 'none' }], { duration: 420, easing: 'ease-out' });
    }
    function hold(on) {
      pre.style.animationPlayState = on ? 'paused' : '';
      for (const a of pre.getAnimations ? pre.getAnimations() : []) if (a.playState !== 'finished') on ? a.pause() : a.play();
    }
    let ART, AH, AW, order;
    const GLYPH = '01#/\\<>{}[]=+*';
    const st = { frac: 1, phase: 0, weak: false, dead: 0, jolt: 0, hide: null, drop: 0, hot: false, dim: false, over: null };
    let fxNow = null, key = '';
    function set(d) {
      ART = d || { lines: ['[ no portrait ]'], red: ['0'] };
      AH = ART.lines.length; AW = Math.max(...ART.lines.map(l => l.length));
      // a fixed shuffle of the cells, so damage and the death erase the same cells every time
      order = [];
      for (let r = 0; r < AH; r++) for (let c = 0; c < AW; c++) if ((ART.lines[r][c] || ' ') !== ' ') order.push(r * AW + c);
      let seed = 1234567;
      const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
      key = ''; fit();
    }
    function grid() {
      const g = ART.lines.map(l => l.padEnd(AW).split(''));
      const red = ART.red.map(l => l.padEnd(AW, '0').split('').map(x => x === '1'));
      // HP lost wears the shell away: up to 30% of its cells by the end, the rest go at the death
      const wear = Math.floor(order.length * 0.3 * (1 - st.frac));
      const dead = Math.floor(order.length * st.dead);
      for (let i = 0; i < Math.max(wear, dead); i++) { const k = order[i], r = (k / AW) | 0, c = k % AW; g[r][c] = i < dead ? ' ' : (i % 3 ? '.' : ' '); red[r][c] = false; }
      // each phase corrupts a few more cells into code
      const bad = Math.floor(order.length * 0.015 * st.phase);
      for (let i = 0; i < bad; i++) { const k = order[order.length - 1 - i], r = (k / AW) | 0, c = k % AW; if (g[r][c] !== ' ') g[r][c] = GLYPH[(k * 7) % GLYPH.length]; }
      // a part taken away (Sovereign Protocol's sword when he is disarmed)
      const m = st.hide && ART[st.hide];
      if (m) for (let r = 0; r < AH; r++) for (let c = 0; c < AW; c++) if ((m[r] || '')[c] === '1') { g[r][c] = ' '; red[r][c] = false; }
      // sitting lower (knocked down): the top rows empty, the bottom ones off the panel
      const dn = Math.max(0, Math.min(AH - 1, st.drop | 0));
      if (dn) { for (let r = AH - 1; r >= 0; r--) { g[r] = r >= dn ? g[r - dn] : Array(AW).fill(' '); red[r] = r >= dn ? red[r - dn] : Array(AW).fill(false); } }
      return { g, red };
    }
    // a special's short effect over the portrait: one drawing, about a second, at 8 frames a second
    const FX = {
      rain: u => { const o = []; for (let c = 1; c < AW; c += 3) { const r0 = Math.floor((u * 1.4 - ((c * 37) % 11) / 22) * AH); for (let k = 0; k < 4; k++) { const r = r0 - k; if (r >= 0 && r < AH) (o[r] ||= [])[c] = (c + k) % 2 ? '1' : '0'; } } return o; },
      spike: u => { const o = [], hgt = Math.floor(Math.min(1, u * 2) * AH * 0.8); for (let c = 4; c < AW; c += 6) for (let k = 0; k < hgt - ((c * 13) % 7); k++) (o[AH - 1 - k] ||= [])[c] = k === hgt - 1 - ((c * 13) % 7) ? '^' : '|'; return o; },
      slash: u => { const o = [], d = Math.floor(u * (AW + AH)); for (let r = 0; r < AH; r++) for (let w = 0; w < 3; w++) { const c = d - (AH - r) + w; if (c >= 0 && c < AW) (o[r] ||= [])[c] = '/'; } return o; },
      bolt: u => { const o = []; let c = Math.floor(AW / 2); const end = Math.floor(Math.min(1, u * 1.6) * AH); for (let r = 0; r < end; r++) { c += ((r * 7) % 3) - 1; (o[r] ||= [])[c] = r % 2 ? '/' : '\\'; } return o; },
      ring: u => { const o = [], cx = AW / 2, cy = AH / 2, R = u * Math.max(AW * 0.6, AH); for (let r = 0; r < AH; r++) for (let c = 0; c < AW; c++) { const d = Math.hypot((c - cx) * 0.6, r - cy); if (Math.abs(d - R * 0.6) < 0.7) (o[r] ||= [])[c] = '*'; } return o; },
      scan: u => { const o = [], r = Math.floor(u * AH); if (r < AH) { o[r] = []; for (let c = 0; c < AW; c++) o[r][c] = '='; } return o; },
      frame: u => { const o = [], k = Math.floor((1 - u) * 3); for (let r = k; r < AH - k; r++) { (o[r] ||= [])[k] = '['; o[r][AW - 1 - k] = ']'; } return o; },
      lock: u => { const o = [], cy = Math.floor(AH / 2), cx = Math.floor(AW / 2), s = Math.max(2, Math.floor((1 - u) * 8) + 2); for (let c = cx - s * 2; c <= cx + s * 2; c++) { (o[cy - s] ||= [])[c] = '-'; (o[cy + s] ||= [])[c] = '-'; } for (let r = cy - s; r <= cy + s; r++) { (o[r] ||= [])[cx - s * 2] = '|'; o[r][cx + s * 2] = '|'; } return o; },
      // a finisher: a cross cut through the middle, then the halves part
      cross: u => { const o = []; for (let r = 0; r < AH; r++) { const c1 = Math.round((r / AH) * AW), c2 = AW - 1 - c1; if (u > r / AH * 0.6) { (o[r] ||= [])[c1] = '\\'; o[r][c2] = '/'; } } if (u > 0.6) for (let c = 0; c < AW; c++) if (c % 2) (o[Math.floor(AH / 2)] ||= [])[c] = '-'; return o; },
    };
    function fx(kind, ms = 1100) { fxNow = { draw: typeof kind === 'function' ? kind : FX[kind] || FX.scan, t0: performance.now(), ms }; }
    function paint(t = performance.now()) {
      const { g, red } = grid();
      let hot = null;
      const sp = sparks.length ? sparkCells(t, g, red) : null;
      if (fxNow) { const u = (t - fxNow.t0) / fxNow.ms; if (u >= 1) fxNow = null; else hot = fxNow.draw(u, AW, AH); }
      // a held drawing under the short effect
      if (st.over) { const o = st.over.cells || (st.over.cells = st.over.draw(AW, AH)); if (hot) for (const r in o) for (const c in o[r]) { hot[r] ||= []; if (hot[r][c] == null) hot[r][c] = o[r][c]; } else hot = o; }
      if (sp) { if (!hot) hot = []; else if (hot === (st.over && st.over.cells)) hot = hot.map(x => x && x.slice()); for (const r in sp) for (const c in sp[r]) { hot[r] ||= []; hot[r][c] = sp[r][c]; } }
      // a hit knocks it back: the whole picture shifts one cell for a moment
      const jolt = t < st.jolt ? 1 : 0;
      const k = (fxNow ? 'fx' + Math.floor(t / 120) : '') + (sp ? 's' + Math.floor(t / 80) : '') + (st.over ? 'o' + st.over.key : '') + st.frac.toFixed(3) + st.phase + st.weak + st.dead.toFixed(2) + jolt + st.hide + st.drop + st.hot + st.dim;
      if (k === key) return;
      key = k;
      if (moves) {
        const l = DRIFT[Math.min(DRIFT.length - 1, st.phase | 0)];
        if (l !== lap) { lap = l; pre.style.setProperty('--drift', l + 's'); }
        pre.style.animationPlayState = st.dead > 0 ? 'paused' : '';
      }
      let html = '';
      for (let r = 0; r < AH; r++) {
        let line = '', run = '', cls = '';
        const flush = () => { if (run) line += cls ? `<b class="${cls}">${esc(run)}</b>` : esc(run); run = ''; };
        for (let c = 0; c < AW; c++) {
          const cc = c - jolt, ch = cc >= 0 ? g[r][cc] : ' ';
          const h = hot && hot[r] && hot[r][c];
          const kk = h ? 'x' : cc >= 0 && red[r][cc] && !st.dim ? (st.hot ? 'h' : st.weak ? 'w' : 'r') : '';
          if (kk !== cls) { flush(); cls = kk; }
          run += h || ch;
        }
        flush();
        html += line + '\n';
      }
      pre.innerHTML = html;
    }
    // the biggest cells that fit the panel
    function fit() {
      const box = pre.parentNode; if (!box || !AW) return;
      const w = box.clientWidth - 10, h = box.clientHeight - 10;
      // 0.86 of the panel when it moves, so the oval and a knock-back stay inside it
      const fs = Math.max(3, Math.min(w / (AW * 0.602), h / AH) * (moves ? 0.86 : 1));
      pre.style.fontSize = fs.toFixed(2) + 'px';
      key = '';
    }
    set(data);
    return { state: st, fx, paint, fit, set, kick, windup, strike, hold, size: () => ({ w: AW, h: AH }) };
  }

  // ---------- the operation log: newest at the bottom, whole lines only ----------
  function log(ol, max = 60) {
    function trim() { while (ol.children.length > 1 && ol.scrollHeight > ol.clientHeight + 1) ol.firstElementChild.remove(); }
    function line(tag, text, cls, time) {
      const li = document.createElement('li');
      li.className = cls || '';
      li.innerHTML = `<time>${esc(time || clock(new Date()))}</time><b>[${esc(tag)}]</b><span>${esc(text)}</span>`;
      ol.append(li);
      while (ol.children.length > max) ol.firstElementChild.remove();
      trim();
    }
    return { line, trim };
  }

  // ---------- the traffic graph: damage a second ----------
  function net(cv, label) {
    const traffic = [];
    let bucket = { all: 0, mine: 0 }, at = performance.now();
    function add(d, mine) { bucket.all += d; if (mine) bucket.mine += d; }
    function paint() {
      const t = performance.now();
      while (t - at >= 1000) { traffic.push(bucket); bucket = { all: 0, mine: 0 }; at += 1000; if (traffic.length > 90) traffic.shift(); }
      const box = cv.parentNode; if (!box || !box.clientWidth) return;
      const h3 = box.querySelector('h3'), sub = box.querySelector('.wbt-sub');
      const W = Math.max(40, box.clientWidth - 18), H = Math.max(24, box.clientHeight - (h3 ? h3.offsetHeight + 5 : 0) - (sub ? sub.offsetHeight : 0) - 22);
      const dpr = Math.min(2, devicePixelRatio || 1);
      if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = W + 'px'; cv.style.height = H + 'px'; }
      const g = cv.getContext('2d');
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, W, H);
      const bw = 4, gap = 2, N = Math.floor(W / (bw + gap)), list = traffic.slice(-N);
      const peak = Math.max(1, ...traffic.map(x => x.all));
      // the console colour (the Terminal colour option, else the theme's accent), as r,g,b
      const acc = (getComputedStyle(document.documentElement).getPropertyValue('--term-acc').trim() || (window.Theme ? Theme.hex('accent') : '#39ff88')).replace('#', '');
      const rgb = [0, 2, 4].map(i => parseInt(acc.length === 3 ? acc[i / 2] + acc[i / 2] : acc.slice(i, i + 2), 16) || 0).join(',');
      const hi = rgb.split(',').map(v => Math.round(+v + (255 - v) * 0.75)).join(',');
      g.fillStyle = `rgba(${rgb},.10)`;
      for (let k = 1; k < 4; k++) g.fillRect(0, Math.round(H * k / 4), W, 1);
      for (let i = 0; i < list.length; i++) {
        const x = W - (list.length - i) * (bw + gap), h = Math.max(1, Math.round(H * list[i].all / peak)), hy = Math.round(H * list[i].mine / peak);
        // stacked cells, the way the mockup's graph reads
        for (let y = 0; y < h; y += 3) { g.fillStyle = y < hy ? `rgb(${hi})` : `rgba(${rgb},.62)`; g.fillRect(x, H - y - 2, bw, 2); }
      }
      if (label) {
        const cur = list.length ? list[list.length - 1].all : 0;
        const nt = `now ${fmt(cur)}/s  peak ${fmt(peak)}/s  ${label} <b>${fmt(list.reduce((a, x) => a + x.mine, 0))}</b>`;
        const n = box.querySelector('.wbt-sub');
        if (n && n._h !== nt) { n._h = nt; n.innerHTML = nt; }
      }
    }
    return { add, paint };
  }

  // ---------- the combo tiers: [1] 10 PULSE x1.5 ... [5] 200 ZERO_LIMIT x8 ----------
  function tiers(el, c) {
    if (!c || !window.Combat) return;
    const T = Combat.TIERS;
    const html = `<div class="wbt-combo"><span>COMBO</span><b>${c.combo}</b><em>${c.tier ? `x${T[c.tier].mult}` : 'x1'}</em></div>` + T.slice(1).map((x, i) => {
      const k = i + 1, cur = c.tier === k, done = c.tier > k, nextUp = c.tier === k - 1;
      const prog = nextUp ? Math.max(0, Math.min(1, (c.combo - T[k - 1].at) / Math.max(1, x.at - T[k - 1].at))) : done || cur ? 1 : 0;
      return `<div class="wbt-tier${cur ? ' on' : ''}${done ? ' done' : ''}"><small>[${k}]</small><b>${x.at}</b><span>${esc(snake(x.name))}</span><em>x${x.mult}</em>${done || cur ? '<s class="wbt-ok" aria-label="reached">✓</s>' : ''}<i><i style="width:${(prog * 100).toFixed(0)}%"></i></i></div>`;
    }).join('');
    if (el._h !== html) { el._h = html; el.innerHTML = html; }
  }

  // the alert row's warning sign
  const WARN_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 L22 20 H2 Z"/><path d="M12 9 V14 M12 16.5 V17.5"/></svg>';

  // ---------- your status: level, clearance and EXP to the next level (the reference mockup Gid sent, 4 Dec 2026) ----------
  const ME_HTML = '<section class="wbt-p wbt-me"><h3>// YOUR STATUS</h3><div class="wbt-me-b" data-t="me"></div></section>';
  function me(el) {
    if (!el || !window.WPM || !WPM.levelInfo) return;
    const lv = WPM.levelInfo(), cl = window.Ops && Ops.clearance ? Ops.clearance() : null, p = WPM.profile ? WPM.profile() : {};
    const f = lv.next ? lv.into / lv.next : 0;
    const html = `<div class="wbt-row"><span>${esc((p.name || 'operator').toLowerCase())}</span><b>LV ${lv.level}</b></div>` +
      `<div class="wbt-sub">${esc(cl ? `${cl.cl} ${cl.name}`.toUpperCase() : 'OPERATOR')}</div>` +
      `<div class="wbt-bar"><i style="width:${(100 * f).toFixed(1)}%"></i></div><div class="wbt-sub">EXP ${fmt(lv.into)} / ${fmt(lv.next)}</div>`;
    if (el._h !== html) { el._h = html; el.innerHTML = html; }
  }

  return { esc, fmt, pad, clock, snake, file, tbar, on, FX_OF, WARN_SVG, art, log, net, tiers, me, ME_HTML };
})();
