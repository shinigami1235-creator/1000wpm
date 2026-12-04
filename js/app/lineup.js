// Lineup: the operator moment before a fight starts (Gid, 4 Dec 2026). Your operator takes control of your bot.
//   World Boss and Outbreaks: the squad stands in a row (you in the middle, at most 4), each with its bot hovering over
//   it, then the camera pushes in on your bot and it cuts to the fight. About 2.5 s.
//   Duels: the two operators face each other across a line with their names and MMR, then it cuts to the bots. 2 s.
// Both play over the arena before its countdown, only with the models already loaded (a fight never waits for them),
// never on Low graphics, with reduced motion or with Data Saver on, and any key or click skips them. The shaders compile
// before the first frame; if that takes over 1.2 s the fight starts without it.
//
//   Lineup.warm(presets)          start loading the lite bodies and hair for these presets (Lineup.crowd() covers
//                                 you and anyone seeded with Operator.random)
//   Lineup.ready(presets)         true when every one is loaded and the line-up is allowed here
//   Lineup.squad(host, ops)       -> Promise, resolved at the cut. ops: [{ preset, bot: { id, look }, name, you }]
//   Lineup.faceoff(host, sides)   -> Promise. sides: [{ preset, bot, name, mmr, color, you }] left then right
//   Lineup.presetOf(player, mine) a duel player's operator preset
//   Lineup.once(key)              true the first time a key is asked for this visit (a fight start, not a rejoin)
window.Lineup = (() => {
  const CSS = `
  .lu { position: absolute; inset: 0; z-index: 40; overflow: hidden; background: #030506; opacity: 0; transition: opacity .16s linear; cursor: pointer; }
  .lu.on { opacity: 1; }
  .lu.out { opacity: 0; transition-duration: .12s; pointer-events: none; }
  .lu-box { position: absolute; inset: 0; }
  .lu-box canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
  .lu-tags span { position: absolute; left: 0; top: 0; transform: translate(-50%, 0); white-space: nowrap; pointer-events: none;
    font: 600 12px/1 var(--f-mono); letter-spacing: .08em; text-transform: uppercase; color: #e9eef0; text-shadow: 0 1px 2px #000; transition: opacity .2s; }
  .lu-tags span.you { color: var(--accent); }
  .lu-tags.off span { opacity: 0; }
  .lu-skip { position: absolute; right: 12px; top: 10px; font: 500 11px/1 var(--f-mono); letter-spacing: .06em; color: rgba(233,238,240,.45); pointer-events: none; }
  .lu-vs { position: absolute; left: 50%; top: 0; bottom: 0; width: 2px; margin-left: -1px; background: var(--accent); box-shadow: 0 0 12px var(--accent); transform: scaleY(0); animation: luLine .35s .05s cubic-bezier(.2,.9,.2,1) forwards; }
  .lu-vs b { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); padding: 8px 6px; background: #030506;
    font: 800 clamp(20px, 2.6vw, 34px)/1 var(--f-label, var(--f-head)); letter-spacing: .1em; color: #f4f7f8; }
  .lu-side { position: absolute; bottom: 7%; max-width: 40%; display: grid; gap: 6px; opacity: 0; animation: luIn .3s .15s ease-out forwards; }
  .lu-side.l { left: 5%; text-align: left; } .lu-side.r { right: 5%; text-align: right; }
  .lu-side b { font: 800 clamp(18px, 2.4vw, 30px)/1.05 var(--f-label, var(--f-head)); letter-spacing: .06em; text-transform: uppercase; color: #f4f7f8;
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-shadow: 0 2px 6px #000; }
  .lu-side span { font: 600 13px/1 var(--f-mono); letter-spacing: .06em; color: rgba(233,238,240,.75); }
  .lu-side i { display: block; height: 3px; width: 56px; background: var(--c); box-shadow: 0 0 10px var(--c); }
  .lu-side.r i { justify-self: end; }
  @keyframes luLine { to { transform: scaleY(1); } }
  @keyframes luIn { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }`;
  let styled = false;
  const test = { u: null, cap: 0 };   // tests: hold the line-up at u seconds; cap: how long it may take to start (ms)
  function style() {
    if (styled) return;
    styled = true;
    document.head.append(Object.assign(document.createElement('style'), { textContent: CSS }));
  }
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const low = () => { try { const g = window.TypeOpts && TypeOpts.gfx && TypeOpts.gfx(); return !!(g && g.level === 'low'); } catch (e) { return false; } };
  // Data Saver on: no extra models for a moment of show
  const saver = () => !!(navigator.connection && navigator.connection.saveData);
  const allowed = () => !reduce() && !low() && !saver() && !!window.WebGLRenderingContext;
  // the resolution it starts at (Gid, 4 Dec 2026: the squad line-up ran at 52 to 56 fps on Intel UHD Graphics).
  // Medium pins 0.8 of full; on Auto it takes the scale the World Boss arena settled on for this computer
  // (AdaptiveQuality's 'wpm-wb.q': level, scale, detail), so a machine the arena had to turn down starts lower here too.
  const MAX_DPR = 1.25, MIN_DPR = 0.6;
  function startDpr() {
    let k = 1;
    try {
      const g = window.TypeOpts && TypeOpts.gfx && TypeOpts.gfx();
      if (g) k = g.scale; else { const q = (localStorage.getItem('wpm-wb.q') || '').split(','); if (+q[1]) k = +q[1]; }
    } catch (e) {}
    return Math.max(MIN_DPR, Math.min(MAX_DPR, devicePixelRatio) * Math.min(1, k));
  }

  // ---------- loading ----------
  const got = new Set(), going = new Map();
  const clean = p => Operator.clean(JSON.parse(JSON.stringify(p)));
  const keyOf = P => P.base + ':' + ((P.hair && P.hair.style) || '');
  function warm(presets) {
    if (!allowed()) return Promise.resolve(false);
    return Lazy.need('operator').then(() => import('three')).then(T => Promise.all((typeof presets === 'function' ? presets() : presets).filter(Boolean).map(p => {
      const P = clean(p), k = keyOf(P);
      if (got.has(k)) return true;
      if (!going.has(k)) going.set(k, Operator.loadModels(T, 'lite', [P.base], P.hair && P.hair.style).then(() => { got.add(k); }));
      return going.get(k);
    }))).then(() => true).catch(e => { console.warn('lineup', e); return false; });
  }
  // you, and the two bodies Operator.random draws everyone else from (each with its default hair)
  const crowd = () => (window.Operator ? [Operator.mine(), Operator.defaults('male'), Operator.defaults('female')] : []);
  const ready = presets => allowed() && !!(window.Operator && window.OpStage && window.BotKit) && presets.every(p => p && got.has(keyOf(clean(p))));
  // a duel player's operator: yours, the one their match data carries, or the same seeded look as their avatar
  const presetOf = (p, mine) => (mine ? Operator.mine() : p && p.op ? p.op : Operator.random(p && p.art ? 'art' : (p && (p.id || p.name)) || 'x'));
  const seen = new Set();
  function once(key) { if (seen.has(key)) return false; seen.add(key); return true; }

  // ---------- the shared overlay: mount, skip, cut ----------
  // build(st) adds the bots and returns frame(u, ms) (u: seconds since the overlay showed); len: when it cuts
  function overlay(host, html, ops, len, build) {
    style();
    return new Promise(done => {
      const root = document.createElement('div');
      root.className = 'lu'; root.setAttribute('aria-hidden', 'true');
      root.innerHTML = `<div class="lu-box"></div>${html}<span class="lu-skip">Any key to skip</span>`;
      host.append(root);
      let over = false, st = null, frame = null, t0 = 0;
      // the governor: every 8 frames over 18 ms on average, the resolution drops a fifth, down to MIN_DPR.
      // The first 8 frames after it shows are skipped, since they run slow on every machine while it fades in.
      let dpr = startDpr(), n = 0, sum = 0, skip = 8;
      const govern = dt => {
        if (!dt || dpr <= MIN_DPR) return;
        if (skip > 0) { skip--; return; }
        n++; sum += dt;
        if (n < 8) return;
        if (sum / n > 0.018) { dpr = Math.max(MIN_DPR, dpr * 0.8); st.dpr(dpr); }
        n = 0; sum = 0;
      };
      const timers = [];
      const cut = () => {
        if (over) return;
        over = true;
        removeEventListener('keydown', onKey, true);
        timers.forEach(clearTimeout);
        root.classList.add('out');
        setTimeout(() => { if (st) st.dispose(); root.remove(); }, 160);
        done();
      };
      // any key skips, and goes no further: it isn't typed and doesn't open a menu
      const onKey = e => { if (!root.isConnected) { cut(); return; } e.preventDefault(); e.stopImmediatePropagation(); cut(); };
      addEventListener('keydown', onKey, true);
      root.addEventListener('pointerdown', e => { e.preventDefault(); cut(); });
      // the stage takes a moment to start (a renderer, the shaders); past that the fight just starts
      let shown = false;
      timers.push(setTimeout(() => { if (!shown) { test.late = (test.late || 0) + 1; cut(); } }, test.cap || 1200));
      OpStage.mount(root.firstElementChild, {
        ops, lite: true, fov: 30, yaw: 0, wait: true, maxDpr: dpr,
        onFrame: (dt, s) => {
          if (!frame || over) return;
          if (!shown) { frame(0, 0, s); return; }   // the unseen first frame, posed as the line-up opens
          const u = test.u != null ? test.u : (performance.now() - t0) / 1000;
          frame(u, dt, s);
          govern(dt);
          test.dpr = dpr;
          if (test.rec) test.rec.push([performance.now(), s.renderer.info.render.calls, s.renderer.info.render.triangles]);
          if (u >= len) cut();
        },
      }).then(s => {
        if (over) { s.dispose(); return null; }
        st = s;
        frame = build(s, root);
        // its shaders compile before the first frame (off the main thread where the browser can), so it never opens on a hitch
        return s.compile();
      }).then(() => {
        if (over || !st) return;
        shown = true;
        t0 = performance.now();
        st.go();
        root.classList.add('on');
        // a hidden tab draws nothing: the cut still comes on time
        if (test.u == null) timers.push(setTimeout(cut, len * 1000 + 600));
      }).catch(e => { console.warn('lineup', e); cut(); });
    });
  }
  // a bot from BotKit at its owner's shoulder
  function botAt(s, b, x, y, z, k = 0.2, turn = 0) {
    const TH = s.three;
    const a = BotKit.actor(TH, b.id, b.look || {}, { hover: 0 });
    a.group.scale.setScalar(k); a.group.position.set(x, y, z); a.group.rotation.y = turn;
    a.play('idle'); s.scene.add(a.group);
    return a;
  }
  // a dark floor with the theme's grid on it, fading out toward the back
  function floor(s) {
    const T = s.three, col = window.Theme ? Theme.hex('accent') : '#39ff88';
    const g = new T.GridHelper(24, 96, col, col);
    g.material.transparent = true; g.material.opacity = 0.16; g.material.depthWrite = false; g.position.y = 0.001;
    s.scene.add(g);
    return col;
  }
  const ease = x => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
  const easeIn = x => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * x);

  // ---------- the squad line-up ----------
  // where each stands, evenly spaced: you in the middle (of four, the inner left) and a step forward, the others back a little
  const SPOTS = { 1: [[0, 0.2]], 2: [[-0.48, 0.2], [0.48, -0.08]], 3: [[0, 0.2], [-0.95, -0.08], [0.95, -0.08]],
    4: [[-0.47, 0.2], [-1.4, -0.12], [0.47, -0.08], [1.4, -0.12]] };
  const LEN = 2.5, PUSH = 1.65;
  function squad(host, list) {
    const you = list.find(o => o.you) || list[0];
    const rest = list.filter(o => o !== you).slice(0, 3);
    const at = SPOTS[rest.length + 1];
    const row = [you, ...rest].map((o, i) => ({ ...o, x: at[i][0], z: at[i][1] }));
    const ops = row.map((o, i) => ({ preset: o.preset, anim: o.you ? 'type' : i % 2 ? 'idle' : 'type', x: o.x, z: o.z, rot: -o.x * 0.12, t: 0.4 + i * 0.9 }));
    const tags = `<div class="lu-tags">${row.map(o => `<span class="${o.you ? 'you' : ''}">${esc(o.you ? 'You' : o.name)}</span>`).join('')}</div>`;
    return overlay(host, tags, ops, LEN, (s, root) => {
      floor(s);
      const T = s.three, cam = s.camera;
      const bots = row.map((o, i) => {
        // over the head and a little to the side, clear of the next one's
        const h = s.ops[i].height(), side = i % 2 ? -1 : 1;
        o.bp = new T.Vector3(o.x + side * 0.2, h + 0.3, o.z + 0.05);
        return o.bot ? botAt(s, o.bot, o.bp.x, o.bp.y, o.bp.z, 0.16, -side * 0.2) : null;
      });
      const spans = [...root.querySelectorAll('.lu-tags span')], tagBox = root.querySelector('.lu-tags');
      const v = new T.Vector3(), look = new T.Vector3(), pos = new T.Vector3(), endP = new T.Vector3(), endL = new T.Vector3();
      let x0 = Infinity, x1 = -Infinity;
      for (const o of row) { x0 = Math.min(x0, o.x - 0.45, o.bp.x - 0.32); x1 = Math.max(x1, o.x + 0.45, o.bp.x + 0.32); }
      const yb = row[0].bp;
      return (u, dt) => {
        bots.forEach((b, i) => { if (b) { if (i === 0 && u > PUSH - 0.2) b.play('type'); b.update(dt); } });
        // the wide shot fits the row and its bots, easing in a little; then the push to your bot
        const fov = cam.fov * Math.PI / 360, hh = 1.14, hw = (x1 - x0) / 2 / cam.aspect;
        const d = Math.max(hh, hw) / Math.tan(fov) * 1.04 * (1.08 - 0.06 * ease(u / PUSH));
        const cx = (x0 + x1) / 2 + 0.15 * (1 - u / LEN);
        pos.set(cx, 1.3, 0.1 + d); look.set(cx, 1.1, 0);
        const k = easeIn((u - PUSH) / (LEN - PUSH));
        if (k > 0) {
          endL.copy(yb); endP.set(yb.x + 0.12, yb.y + 0.03, yb.z + 0.62);
          pos.lerp(endP, k); look.lerp(endL, Math.min(1, k * 1.4));
        }
        cam.position.copy(pos); cam.lookAt(look); cam.updateProjectionMatrix();
        tagBox.classList.toggle('off', u > PUSH);
        const W = s.canvas.clientWidth, H = s.canvas.clientHeight;
        row.forEach((o, i) => { v.set(o.x, 0, o.z).project(cam); spans[i].style.transform = `translate(${((v.x + 1) / 2 * W).toFixed(1)}px, ${Math.min(H - 34, (1 - v.y) / 2 * H + 8).toFixed(1)}px) translateX(-50%)`; });
      };
    });
  }

  // ---------- the duel face-off ----------
  const FLEN = 2;
  function faceoff(host, sides) {
    const ops = sides.map((o, i) => ({ preset: o.preset, anim: 'type', x: i ? 0.58 : -0.58, z: 0, rot: i ? -0.62 : 0.62, t: 0.3 + i * 1.3 }));
    const acc = window.Theme ? Theme.hex('accent') : '#39ff88';
    const html = `<div class="lu-vs"><b>VS</b></div>${sides.map((o, i) => `<div class="lu-side ${i ? 'r' : 'l'}" style="--c:${esc(o.color || acc)}"><i></i><b>${esc(o.name)}</b><span>${esc(o.mmr)} MMR</span></div>`).join('')}`;
    return overlay(host, html, ops, FLEN, s => {
      floor(s);
      const cam = s.camera;
      // each bot at its operator's outer shoulder, turned toward the other side; framed from the knees up
      const bots = sides.map((o, i) => { const h = s.ops[i].height(), sx = i ? 1 : -1; return o.bot ? botAt(s, o.bot, sx * 1.0, h - 0.06, 0.1, 0.17, -sx * 0.6) : null; });
      return (u, dt) => {
        bots.forEach(b => { if (b) b.update(dt); });
        const fov = cam.fov * Math.PI / 360, hh = 0.8, hw = 1.4 / cam.aspect;
        const d = Math.max(hh, hw) / Math.tan(fov) * (1.1 - 0.1 * ease(u / FLEN));
        cam.position.set(0, 1.34, d); cam.lookAt(0, 1.22, 0); cam.updateProjectionMatrix();
      };
    });
  }

  return { warm, ready, crowd, presetOf, squad, faceoff, once, allowed, test };
})();
