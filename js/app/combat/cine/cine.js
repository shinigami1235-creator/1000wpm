// Cine: the 100-combo cutscenes (Gid, 30 Nov 2026: "The 100th is the most special. If reached ... the whole
// game for everyone pauses and everyone gets to see the cutscene"). Each special is a short film, 8 to 14 s,
// told in the fight's own scene with its own camera, effects and music, then the fight carries on exactly
// where it stopped.
//
//   Cine.register(id, { id, name, word, tier: 100, power, hits: [{ at, power }], len, run(ctx, S) })
//   Cine.list()            -> [{ id, name, word, power, hits, len, ready }]   ready: approved for the game
//   Cine.play(id, ctx)     -> Promise, resolves when the cutscene has ended and the camera and HUD are back
//   Cine.active()          -> the id playing, or null
//
// ctx is what a mode's scene.cineCtx() returns (boss3d.js, sb-scene.js, rush/scene.js):
//   THREE, scene, camera, host (the stage element), canvas, composer, fx (Combat.FX)
//   begin({ world, frame(dt), raid(positions) }) / end()   the scene holds its world still (world 0) and calls
//                                                         frame(real dt) just before it renders
//   boss: { group, height, pos(out), top(out), base(out), pose(list), react(kind, power, extra) }
//   caster: { group, bot, pos(out), yaw(a) }    the caster's bot (BotKit actor) and its world position
//   allies: [{ pos(out), place(v), bot? }]       other players' or squad bots
//   audio: { ac(), on(), duck(k, secs) }
//   quality() 0..1, calm (Reduce flashing, the site default), reduce (OS reduced motion), expand (fill the window)
//   pauseGame(on) optional, from the caller: holds the rules' clocks (the page's game-guard pause)
//
// run(ctx, S) returns { update(t, dt), dispose() }; S is the stage this file gives every special:
//   S.cam.shots([...])  the camera: a list of shots { at, len, cut, pose(u, t, out) }; a cut snaps, else it glides
//   S.shake(k)          moderate shake on top of the shot, capped at about 1% of the frame
//   S.grade             the cutscene's post pass (letterbox, vignette, tint, darkening, lens, split, flash)
//   S.flash(col, k)     a coloured flash through one gate: never white, 2 a second at most, softer with Reduce flashing
//   S.kit               pooled effects (js/app/combat/cine/kit.js)
//   S.music             the cue's audio out (js/app/combat/cine/score.js)
//   S.faceOf(bot, kind) a pixel face drawn on a bot's screen for the cutscene: 'smug', 'confused', 'scared'
//   S.lerp, S.ease, S.smooth, S.clamp, S.k(t, a, b) 0..1 between two times
window.Cine = (() => {
  const defs = new Map();
  let active = null;
  const listeners = new Set();
  // tests: Cine.manual = true holds the clock; Cine.step(secs) advances it in fixed steps of 1/60 s
  const dbg = { manual: false, queue: 0, last: null };

  // ready: Gid has approved it for the game (2 Dec 2026: Doom). The 100 tier offers only ready ones; the tools see them all
  function register(id, def) { defs.set(id, { tier: 100, ready: false, ...def, id }); }
  function list() { return [...defs.values()].map(d => ({ id: d.id, name: d.name, word: d.word, power: d.power, hits: d.hits.map(h => ({ ...h })), len: d.len, ready: !!d.ready, line: d.line, color: d.color, tier: d.tier })); }

  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const smooth = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
  const ease = x => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
  const easeIn = x => Math.pow(clamp(x, 0, 1), 3);
  const k = (t, a, b) => clamp((t - a) / (b - a), 0, 1);
  const lerp = (a, b, u) => a + (b - a) * u;

  function readCalm() {
    try { return JSON.parse(localStorage.getItem('wpm-breach-settings') || '{}').reduceFlash !== false; } catch (e) { return true; }
  }

  // ---------- the camera: authored shots, cut or glide ----------
  function camRig(THREE, camera, reduce) {
    const V = THREE.Vector3;
    let list = [], cur = -1, from = null, blendT = 0;
    const o = { pos: new V(), look: new V(), fov: 40, roll: 0 }, p = { pos: new V(), look: new V(), fov: 40, roll: 0 };
    const was = { pos: new V(), look: new V(), fov: 40, roll: 0 }, fw = new V();
    let shakeK = 0, shakeT = 0;
    function shots(L) { list = L.map(s => ({ blend: 0.6, ...s })); cur = -1; }
    function at(t) { let i = 0; for (let j = 0; j < list.length; j++) if (t >= list[j].at) i = j; return i; }
    function update(t, dt) {
      if (!list.length) return;
      const i = at(t), s = list[i];
      const u = clamp((t - s.at) / s.len, 0, 1);
      o.fov = 40; o.roll = 0;
      s.pose(u, t, o);
      if (i !== cur) {
        // a new shot: a hard cut, or a glide from where the camera was (the director's rule: no jump cuts, no whips)
        if (cur >= 0 && !s.cut) { from = { pos: p.pos.clone(), look: p.look.clone(), fov: p.fov, roll: p.roll }; blendT = 0; }
        else from = null;
        cur = i;
      }
      if (from && !reduce) {
        blendT += dt;
        const b = smooth(blendT / s.blend);
        p.pos.lerpVectors(from.pos, o.pos, b); p.look.lerpVectors(from.look, o.look, b);
        p.fov = lerp(from.fov, o.fov, b); p.roll = lerp(from.roll, o.roll, b);
        if (b >= 1) from = null;
      } else { p.pos.copy(o.pos); p.look.copy(o.look); p.fov = o.fov; p.roll = o.roll; }
      shakeT += dt; shakeK *= Math.exp(-dt * 3.2);
    }
    function apply() {
      if (cur < 0) return;
      camera.position.copy(p.pos);
      // shake: moved along the view's own axes, at most about 1% of the frame
      const d = p.pos.distanceTo(p.look), amp = Math.min(shakeK, 1) * d * Math.tan(THREE.MathUtils.degToRad(p.fov / 2)) * 0.02 * (reduce ? 0.15 : 1);
      camera.lookAt(p.look);
      // slow and eased (Gid, doom_v2: the old 6-10 Hz shake jittered every edge from frame to frame at 24 fps): 2-3 Hz sways
      if (amp > 1e-4) { camera.translateX((Math.sin(shakeT * 15.1) + 0.5 * Math.sin(shakeT * 9.7 + 2)) * amp * 0.8); camera.translateY((Math.sin(shakeT * 12.6 + 1) + 0.4 * Math.sin(shakeT * 18.2)) * amp * 0.7); }
      if (p.roll) camera.rotateZ(p.roll);
      if (Math.abs(camera.fov - p.fov) > 0.001) { camera.fov = p.fov; camera.updateProjectionMatrix(); }
      camera.updateMatrixWorld();   // so what the special projects this frame (HUD callouts, the lens) uses this pose
    }
    return {
      shots, update, apply, now: p, index: () => cur,
      shake: k2 => { shakeK = Math.max(shakeK, k2); },
      save() { was.pos.copy(camera.position); camera.getWorldDirection(fw); was.look.copy(camera.position).add(fw); was.fov = camera.fov; was.q = camera.quaternion.clone(); was.up = camera.up.clone(); },
      restore() { camera.position.copy(was.pos); camera.up.copy(was.up); camera.quaternion.copy(was.q); camera.fov = was.fov; camera.updateProjectionMatrix(); },
    };
  }

  // ---------- the grade: one post pass at the end of the scene's composer ----------
  // letterbox bars (2.39:1), a vignette, darkening, a colour tint, a lens (pulls the image toward a point on screen,
  // for the black hole), a split (the image torn along a line, for Zero Day), grain and a coloured flash.
  const GRADE_FS = `uniform sampler2D tDiffuse; uniform float uBars, uVig, uDark, uTintK, uLensR, uLensK, uSplitK, uFlash, uTime, uGrain, uSat, uAspect, uChroma;
    uniform vec3 uTint, uFlashC; uniform vec2 uLens, uSplitA, uSplitN; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      vec2 uv = vUv;
      // lens: pixels near the point are pulled in toward it, so the background seems to bend round the hole
      // the bend only happens round the hole, not across it, so the black disc keeps its shape
      if (uLensK > 0.0) {
        vec2 d = (uv - uLens) * vec2(uAspect, 1.0); float r = length(d);
        float pull = uLensK * uLensR * uLensR / max(r, uLensR) * smoothstep(uLensR * 1.15, uLensR * 1.8, r) * (1.0 - smoothstep(uLensR * 3.0, uLensR * 6.0, r));
        uv -= normalize(d + 1e-5) / vec2(uAspect, 1.0) * pull;
      }
      // split: the side of the line the normal points to slides along the line
      float side = 0.0;
      if (uSplitK > 0.0) { side = step(0.0, dot((uv - uSplitA) * vec2(uAspect, 1.0), uSplitN)); vec2 along = vec2(-uSplitN.y, uSplitN.x) / vec2(uAspect, 1.0); uv += along * uSplitK * (side * 2.0 - 1.0); }
      vec2 q0 = uv - 0.5;
      float ca = uChroma * length(q0);
      vec3 c = vec3(texture2D(tDiffuse, uv + q0 * ca).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - q0 * ca).b);
      if (uSplitK > 0.0) { float sd = abs(dot((vUv - uSplitA) * vec2(uAspect, 1.0), uSplitN)); c += uTint * smoothstep(0.012, 0.0, sd) * min(1.0, uSplitK * 40.0) * 1.4; }
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      c = mix(vec3(l), c, uSat);
      // crisp (Gid, 1 Dec 2026: "I prefer crisper, more contrast colors"): deeper blacks and a firmer midtone
      c = max(c - 0.02, 0.0) * 1.02; c = clamp((c - 0.5) * 1.12 + 0.5, 0.0, 1.0);
      c = mix(c, c * uTint * 1.6, uTintK);
      vec2 q = vUv - 0.5;
      c *= 1.0 - uDark * (0.55 + 0.45 * smoothstep(0.1, 0.6, length(q)));
      c *= 1.0 - smoothstep(0.35, 0.9, length(q * vec2(1.0, 1.2))) * uVig;
      c += uFlashC * uFlash;
      c += (h(vUv * 911.0 + uTime) - 0.5) * uGrain;
      float bar = step(0.5 - uBars * 0.5, abs(vUv.y - 0.5));
      gl_FragColor = vec4(mix(c, vec3(0.0), bar), 1.0);
    }`;
  function gradePass(THREE, Pass) {
    const U = {
      tDiffuse: { value: null }, uBars: { value: 0 }, uVig: { value: 0.35 }, uDark: { value: 0 }, uTint: { value: new THREE.Color(1, 1, 1) }, uTintK: { value: 0 },
      uLens: { value: new THREE.Vector2(0.5, 0.5) }, uLensR: { value: 0.05 }, uLensK: { value: 0 }, uSplitA: { value: new THREE.Vector2(0.5, 0.5) }, uSplitN: { value: new THREE.Vector2(1, 0) },
      uSplitK: { value: 0 }, uFlash: { value: 0 }, uFlashC: { value: new THREE.Color(0, 0, 0) }, uTime: { value: 0 }, uGrain: { value: 0.0 }, uSat: { value: 1.12 }, uAspect: { value: 1.78 }, uChroma: { value: 0.004 },
    };
    const pass = new Pass({ uniforms: U, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: GRADE_FS });
    return { pass, U };
  }

  // ---------- faces drawn on a bot's 32 x 20 pixel screen ----------
  const FACES = {
    // half-lidded eyes with a flat top, one brow raised: the look of someone who knew how this ends
    smug: (g, col) => { g.fillStyle = col; for (const [x0, lift] of [[6, 0], [18, 1]]) { for (let x = 0; x < 8; x++) { g.fillRect(x0 + x, 9 + lift, 1, 3 - (x === 0 || x === 7 ? 1 : 0)); } g.fillRect(x0 + 1, 6 - lift + (x0 > 10 ? 0 : 1), 6, 1); } },
    confused: (g, col) => { g.fillStyle = col; for (let y = 6; y < 13; y++) for (let x = 7; x < 13; x++) if (Math.hypot(x - 9.5, y - 9.5) < 3) g.fillRect(x, y, 1, 1); g.fillRect(19, 10, 6, 2); const q = ['.###.', '#...#', '...#.', '..#..', '.....', '..#..']; q.forEach((r, y) => [...r].forEach((ch, x) => { if (ch === '#') g.fillRect(26 + x, 1 + y, 1, 1); })); },
    scared: (g, col) => { g.fillStyle = col; for (const x0 of [6, 18]) for (let y = 4; y < 14; y++) for (let x = 0; x < 8; x++) { const d = Math.hypot(x - 3.5, y - 8.5); if (d < 4 && d > 2.2) g.fillRect(x0 + x, y, 1, 1); } g.fillRect(9, 8, 2, 2); g.fillRect(21, 8, 2, 2); },
    // dizzy faces for after a knock (Gid: cute and disoriented, mixed so they don't match): X_X with a wavy mouth,
    // spiral eyes with a wobble, and one of each
    dizzyX: (g, col) => { g.fillStyle = col; for (const x0 of [7, 19]) for (let d = 0; d < 6; d++) { g.fillRect(x0 + d, 5 + d, 1, 1); g.fillRect(x0 + 5 - d, 5 + d, 1, 1); g.fillRect(x0 + d + 1, 5 + d, 1, 1); g.fillRect(x0 + 6 - d, 5 + d, 1, 1); } for (let x = 0; x < 12; x++) g.fillRect(10 + x, 15 + Math.round(Math.sin(x * 1.3)), 1, 1); },
    dizzySpiral: (g, col) => { g.fillStyle = col; for (const [cx, cy] of [[10, 8.5], [22, 8.5]]) for (let a = 0; a < 15; a += 0.25) { const r = a * 0.3; g.fillRect(Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r), 1, 1); } for (let x = 0; x < 10; x++) g.fillRect(11 + x, 16 + (x % 4 < 2 ? 0 : 1), 1, 1); },
    dizzyMix: (g, col) => { g.fillStyle = col; for (let d = 0; d < 6; d++) { g.fillRect(7 + d, 5 + d, 2, 1); g.fillRect(12 - d, 5 + d, 2, 1); } for (let a = 0; a < 15; a += 0.25) { const r = a * 0.3; g.fillRect(Math.round(22 + Math.cos(a) * r), Math.round(8.5 + Math.sin(a) * r), 1, 1); } for (let x = 0; x < 6; x++) g.fillRect(13 + x, 15 + Math.round(Math.abs(Math.sin(x)) ), 1, 1); g.fillRect(14, 17, 4, 1); },
    // worried: round eyes under brows that rise toward the middle, and a wobbly mouth
    worried: (g, col) => { g.fillStyle = col; for (const [x0, dir] of [[6, 1], [18, -1]]) { for (let y = 7; y < 13; y++) for (let x = 0; x < 8; x++) { const d = Math.hypot(x - 3.5, y - 9.5); if (d < 2.6) g.fillRect(x0 + x, y, 1, 1); } for (let x = 0; x < 8; x++) g.fillRect(x0 + x, 2 + Math.round((dir > 0 ? 7 - x : x) * 0.45), 1, 2); } for (let x = 0; x < 10; x++) g.fillRect(11 + x, 16 + (x % 4 < 2 ? 0 : 1), 1, 1); },
    // eyes closed in two happy arcs and a small smile: pleased with itself, not worried at all
    content: (g, col) => { g.fillStyle = col; for (const x0 of [6, 18]) for (let x = 0; x < 8; x++) { const y = 9 - Math.round(2.2 - Math.abs(x - 3.5) * 0.6); g.fillRect(x0 + x, y, 1, 2); } for (let x = 0; x < 8; x++) g.fillRect(12 + x, 15 + (x === 0 || x === 7 ? -1 : 0), 1, 1); },
    snap: (g, col) => { g.fillStyle = col; for (const x0 of [6, 18]) for (let x = 0; x < 8; x++) { const y = 8 + Math.round(Math.abs(x - 3.5) * -0.6 + 2); g.fillRect(x0 + x, y, 1, 2); } },
  };
  function screenOf(bot) {
    let found = null;
    if (bot && bot.group) bot.group.traverse(m => { const map = m.material && m.material.map; if (!found && map && map.image && map.image.width === 32 && map.image.height === 20) found = map; });
    return found;
  }
  // while a cutscene runs, a bot's screen shows a canvas of ours: the bot's own update redraws its canvas (a blink,
  // its resting face) and would wipe the face we drew; its own canvas goes back when the cutscene ends
  const faceSwaps = [];
  function faceUnswap() { for (const x of faceSwaps.splice(0)) { x.tex.image = x.img; delete x.tex._cineCv; delete x.tex._cineKind; x.tex.needsUpdate = true; } }
  function faceOf(bot, kind) {
    const tex = screenOf(bot); if (!tex) return false;
    const col = bot._cineFaceCol || (bot._cineFaceCol = pickCol(tex.image.getContext('2d')));
    if (!tex._cineCv) { const cv = document.createElement('canvas'); cv.width = 32; cv.height = 20; tex._cineCv = cv; faceSwaps.push({ tex, img: tex.image }); tex.image = cv; }
    // drawn and uploaded only when the face changes, not every frame
    if (tex._cineKind === kind) return true;
    tex._cineKind = kind;
    const g = tex._cineCv.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, 32, 20);
    (FACES[kind] || FACES.smug)(g, col);
    tex.needsUpdate = true;
    return true;
  }
  // the bot's own face colour: the brightest pixel on its screen now
  function pickCol(g) {
    const d = g.getImageData(0, 0, 32, 20).data; let best = 0, bi = 0;
    for (let i = 0; i < d.length; i += 4) { const s = d[i] + d[i + 1] + d[i + 2]; if (s > best) { best = s; bi = i; } }
    return best > 60 ? `rgb(${d[bi]},${d[bi + 1]},${d[bi + 2]})` : '#bff8ff';
  }

  // ---------- the stage: fill the window, letterbox, HUD away ----------
  function stage(raw) {
    const host = raw.host, hidden = [], saved = {};
    function hud(on) {
      if (!host) return;
      if (!on) {
        const els = [...host.children].filter(e => e !== raw.canvas && e.tagName !== 'CANVAS' && !e.classList.contains('cine-hud')).concat(raw.hudExtra || []);
        for (const e of els) { hidden.push([e, e.style.visibility, e.style.opacity, e.style.transition]); e.style.transition = 'opacity .25s'; e.style.opacity = '0'; }
        setTimeout(() => { for (const [e] of hidden) if (e.style.opacity === '0') e.style.visibility = 'hidden'; }, 260);
      } else {
        for (const [e, vis, op, tr] of hidden) { e.style.visibility = vis; e.style.opacity = op; e.style.transition = tr; }
        hidden.length = 0;
      }
    }
    // what the fight puts up after the cutscene began (a face-off's title card and meter) goes away too
    function hudRefresh() {
      if (!host || !hidden.length) return;
      for (const e of host.children) if (e !== raw.canvas && e.tagName !== 'CANVAS' && !e.classList.contains('cine-hud') && !hidden.some(h => h[0] === e)) { hidden.push([e, e.style.visibility, e.style.opacity, e.style.transition]); e.style.opacity = '0'; e.style.visibility = 'hidden'; }
    }
    function expand(on) {
      if (!host || !raw.expand) return;
      // the site's top bar stays on screen above the cutscene (Gid, 4 Dec: "the menu header disappears during world
      // boss ... keep it"): pinned to the top over the fight, and the cutscene fills the window below it
      const bar = document.querySelector('header.top');
      if (on) {
        for (const k of ['position', 'inset', 'zIndex', 'background', 'width', 'height', 'maxWidth', 'maxHeight', 'margin', 'borderRadius']) saved[k] = host.style[k];
        const bh = bar ? bar.offsetHeight : 0;
        if (bar) { saved.bar = [bar.style.position, bar.style.top, bar.style.left, bar.style.right, bar.style.zIndex, bar.style.transform]; Object.assign(bar.style, { position: 'fixed', top: '0', left: '0', right: '0', zIndex: '81', transform: 'none' }); }
        Object.assign(host.style, { position: 'fixed', inset: `${bh}px 0 0 0`, zIndex: '80', background: '#000', width: '100vw', height: `calc(100vh - ${bh}px)`, maxWidth: 'none', maxHeight: 'none', margin: '0', borderRadius: '0' });
        window.dispatchEvent(new Event('resize'));
      } else {
        if (bar && saved.bar) { const [p, t, l, r, z, tf] = saved.bar; Object.assign(bar.style, { position: p, top: t, left: l, right: r, zIndex: z, transform: tf }); saved.bar = null; }
        const { bar: _b, ...rest } = saved;
        Object.assign(host.style, rest);
        window.dispatchEvent(new Event('resize'));
      }
    }
    return { hud, expand, hudRefresh };
  }

  // ---------- play ----------
  function play(id, raw) {
    const def = defs.get(id);
    if (!def || !raw || !raw.THREE || !raw.scene) return Promise.resolve(false);
    if (active) return Promise.resolve(false);
    // a team-up opens on its cut-in, the two operators' faces (team/cutin.js); the film starts under its wipe
    if (def.tier === 'team' && window.TeamCutin && !raw.cutIn) { let went = false; active = id; return TeamCutin.play(def, raw, () => { went = true; active = null; return play(id, { ...raw, cutIn: true }); }).finally(() => { if (!went && active === id) active = null; }); }
    const THREE = raw.THREE;
    const calm = raw.calm ?? readCalm(), reduce = !!raw.reduce;
    const ctx = { ...raw, calm, reduce, quality: raw.quality || (() => 1) };
    active = id;
    listeners.forEach(f => { try { f('start', id); } catch (e) {} });
    if (raw.pauseGame) try { raw.pauseGame(true); } catch (e) {}
    const st = stage(raw);
    const cam = camRig(THREE, raw.camera, reduce);
    cam.save();
    const savedEnv = { bg: raw.scene.background && raw.scene.background.isColor ? raw.scene.background.clone() : null, fog: raw.scene.fog ? raw.scene.fog.color.clone() : null, fogNear: raw.scene.fog && raw.scene.fog.near, fogFar: raw.scene.fog && raw.scene.fog.far, fogD: raw.scene.fog && raw.scene.fog.density };
    // the grade pass goes on the end of the scene's composer, after its own post
    let grade = null;
    if (raw.composer && raw.ShaderPass) { grade = gradePass(THREE, raw.ShaderPass); raw.composer.addPass(grade.pass); }
    // the scene's bloom is held well down for the cutscene, so glow stays on the true lights and the edges stay sharp
    const bloom = raw.composer && raw.composer.passes.find(p => p.strength !== undefined && p.radius !== undefined && p.threshold !== undefined);
    const bloomWas = bloom ? { s: bloom.strength, r: bloom.radius, th: bloom.threshold, sw: bloom.highPassUniforms ? bloom.highPassUniforms.smoothWidth.value : null } : null;
    if (bloom) { bloom.strength *= 0.5; bloom.radius = Math.min(bloom.radius, 0.25); bloom.threshold = Math.max(bloom.threshold, 0.85);
      // a soft knee: with the stock hard edge a sprite crossing the threshold pops in and out of the bloom from frame to frame (flicker)
      if (bloom.highPassUniforms && bloom.highPassUniforms.smoothWidth) bloom.highPassUniforms.smoothWidth.value = 0.35; }
    const kit = window.CineKit ? CineKit.create(THREE, raw.scene, raw.camera, { calm, reduce, quality: ctx.quality, renderer: raw.renderer }) : null;
    // the score: on the mode's own audio context, else straight on the site's one (Gid, 5 Dec 2026: Doom played silent in
    // his Leviathan outbreak on stormtyper.com, the fight music ducked under nothing). Why it failed goes to the console and,
    // for the owners' accounts, to a toast after the fight
    let music = null, why = '';
    try { music = window.CineScore ? CineScore.open(raw.audio) : null; if (!music) why = window.CineScore ? (raw.audio ? 'the fight gave no sound' : 'no sound in this mode') : 'the score script is missing'; }
    catch (e) { why = 'opening the score failed: ' + (e && e.message); }
    if (!music && window.CineScore && window.WPMAudio && !(window.TT && TT.soundOn && !TT.soundOn())) {
      try { music = CineScore.open({ ac: () => WPMAudio.ctx() }); if (music && music.ac.state !== 'running') music.ac.resume().catch(() => {}); } catch (e) { why += '; the site sound failed too: ' + (e && e.message); }
    }
    // the flash gate: a coloured lift of the frame, never white, at most 2 a second
    let flashK = 0, flashAt = [];
    const flashC = new THREE.Color();
    function flash(col, k2 = 1) {
      const now = T;
      flashAt = flashAt.filter(x => now - x < 1);
      if (flashAt.length >= 2) return;
      flashAt.push(now);
      flashC.set(col);
      // no full-white frame: the colour keeps its hue and the lift tops out well under white
      const hsl = {}; flashC.getHSL(hsl); flashC.setHSL(hsl.h, Math.max(0.55, hsl.s), Math.min(0.5, hsl.l));
      flashK = Math.max(flashK, (calm ? 0.28 : 0.5) * k2);
    }
    let T = 0;
    const S = {
      THREE, kit, music, cam, calm, reduce, def,
      grade: grade ? grade.U : null,
      shake: k2 => cam.shake(k2 * (calm ? 0.7 : 1)),
      flash, faceOf, clamp, smooth, ease, easeIn, k, lerp,
      bars: 0, dip: 0,
    };
    // where everything stands when the cutscene starts (the fight holds still, so this stays true):
    // B the floor under the boss, H its height, C the caster, dir from the boss toward the caster on the floor,
    // side to the caster's right as it faces the boss
    const V = THREE.Vector3, F = { B: new V(), H: 16, C: new V(), dir: new V(0, 0, 1), side: new V(1, 0, 0), up: new V(0, 1, 0), core: new V() };
    if (raw.boss) { raw.boss.base(F.B); raw.boss.pos(F.core); F.H = raw.boss.height || 16; }
    if (raw.caster) raw.caster.pos(F.C);
    F.dir.set(F.C.x - F.B.x, 0, F.C.z - F.B.z); if (F.dir.lengthSq() < 1e-4) F.dir.set(0, 0, 1); F.dir.normalize();
    F.side.set(-F.dir.z, 0, F.dir.x);
    F.dist = Math.hypot(F.C.x - F.B.x, F.C.z - F.B.z);
    // blocking: where the fight froze, a raid stands right in the boss's reach, too close for any shot to hold
    // both. For the cutscene the caster steps out to about 0.85 of the boss's height from it, its squad spreads
    // round it and the flanks keep their places relative to it; everyone is back at their posts when it ends.
    let allies = raw.allies || [], caster = raw.caster;
    if (raw.stage && caster && caster.place) {
      const want = Math.max(F.dist, F.H * 0.85), C0 = F.C.clone();
      F.C.copy(F.B).addScaledVector(F.dir, want).setY(C0.y);
      caster = { ...caster, pos: out => out.copy(F.C) };
      caster.place(F.C);
      // the caster's own squad stands well off to its sides, so a close shot of the caster has it alone
      let near = 0;
      allies = allies.map(a => {
        const o = a.pos(new V()), off = o.clone().sub(C0); off.y = 0;
        let at;
        if (off.length() < 5) { const s = near++ % 2 ? -1 : 1, r = 4.6 + 2.2 * Math.floor((near - 1) / 2); at = F.C.clone().addScaledVector(F.side, s * r).addScaledVector(F.dir, 0.8 + 0.6 * Math.floor((near - 1) / 2)).setY(o.y); }
        else at = F.C.clone().add(off).setY(o.y);
        // nobody stands within 4.5 of the caster: it gets its close shots to itself
        const dd = at.clone().sub(F.C).setY(0); if (dd.length() < 4.5) { if (dd.lengthSq() < 1e-4) dd.copy(F.side); at.addScaledVector(dd.normalize(), 4.5 - Math.hypot(at.x - F.C.x, at.z - F.C.z)); }
        a.place(at);
        return { ...a, pos: out => out.copy(at) };
      });
      // a team-up's partner (js/app/combat/teamup.js) stands beside the caster, and both bots are there from the first
      // frame (the scene moves them to their new places only on its next frame, and a team-up reads where they stand now)
      if (raw.partner) {
        const pg = raw.partner.group, at = F.C.clone().addScaledVector(F.side, 5.5).addScaledVector(F.dir, 0.6);
        if (pg) at.y = pg.position.y;
        if (raw.partner.place) raw.partner.place(at);
        if (pg) pg.position.set(at.x, pg.position.y, at.z);
        ctx.partner = { ...raw.partner, pos: out => out.copy(at) };
      }
      if (raw.caster.group) raw.caster.group.position.set(F.C.x, raw.caster.group.position.y, F.C.z);
      F.dist = want;
    }
    ctx.caster = caster; ctx.allies = allies;
    if (raw.quiet) try { raw.quiet(); } catch (e) {}
    S.F = F;
    dbg.F = { B: F.B.toArray().map(x => +x.toFixed(2)), C: F.C.toArray().map(x => +x.toFixed(2)), H: +F.H.toFixed(2), core: F.core.toArray().map(x => +x.toFixed(2)), dist: +F.dist.toFixed(2), allies: (raw.allies || []).length };
    // a point from the frame: along dir, side and up from a base
    S.at = (base, d, s, u, out = new V()) => out.copy(base).addScaledVector(F.dir, d).addScaledVector(F.side, s).addScaledVector(F.up, u);
    // transforms the cutscene changes are put back as they were when it ends
    const saved = [];
    S.hold = o => { if (o && !saved.some(x => x.o === o)) saved.push({ o, p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone(), v: o.visible }); return o; };
    for (const o of raw.hide || []) if (o) { S.hold(o); o.visible = false; }
    // a bot's own particles (hearts, sparks, fireworks) froze with the fight: put them away for the cutscene
    for (const u of [raw.caster, ...(raw.allies || [])]) if (u && u.group) u.group.traverse(o => { if (o.isPoints && o.visible) { S.hold(o); o.visible = false; } });
    // a bot's emotes turn its body inside its group (a spin, a flip, a dance) and would show its back to a shot that
    // turned it to face the camera: during the cutscene its body keeps its heading and only small tilts
    const exhausts = [], bodies = [], actorGroups = [raw.caster, ...(raw.allies || [])].map(u => u && u.group).filter(Boolean);
    for (const u of [raw.caster, ...(raw.allies || [])]) { const bot = u && u.bot ? (u.bot.bot || u.bot) : null, b = bot && bot.body; if (b && b.isObject3D) { S.hold(b); bodies.push(b); } const ex = bot && bot.parts && bot.parts.exhaust; if (ex) { S.hold(ex); exhausts.push(bot.parts); } }
    // the fight's own events keep landing on the bots while a cutscene plays (a boss slam's hit, a cast, a dodge). Their
    // clocks are held, so a hit froze the bot tilted with its glow lit toward white for the rest of the film: Gid's
    // flicker at 0.7 s in Doom. What was in flight is cleared and new ones are ignored until the cutscene ends.
    const muted = [];
    for (const u of [raw.caster, ...(raw.allies || [])]) {
      const a = u && u.bot; if (!a) continue;
      const bot = a.bot || a;
      // a dodge, brace or cast lunge already under way froze mid-move too (its clock holds): the actor's clock jumps far past
      // it, which ends them all at once
      try { if (typeof a.at === 'function' && a.bot) a.at('idle', 1e5); if (bot.hit) bot.hit(new THREE.Vector3(1, 0, 0), -1e9); if (bot.emote) bot.emote('wave', -1e9); } catch (e) {}
      for (const [o, keys] of [[a, ['once', 'emote']], [bot, ['hit', 'emote', 'fire']]]) for (const key of keys) {
        if (typeof o[key] !== 'function' || muted.some(m => m.o === o && m.key === key)) continue;
        muted.push({ o, key, f: o[key], own: Object.prototype.hasOwnProperty.call(o, key) }); o[key] = () => {};
      }
    }
    S.col = new THREE.Color();   // a scratch colour (a Vector3 in Color.lerp gives NaN, which blacked out Ice Age's fog)
    S.botOf = u => (u && u.bot ? (u.bot.bot || u.bot) : null);
    // the scene's own lights, tinted and dimmed or brightened (no light is added: a new light would recompile
    // every lit material mid-scene); light(col, mix, gain) each frame, put back at the end
    const lights = [];
    raw.scene.traverse(o => { if (o.isLight) lights.push({ o, c: o.color.clone(), i: o.intensity, g: o.groundColor ? o.groundColor.clone() : null }); });
    S.light = (col, mix, gain = 1) => { const c = new THREE.Color(col); for (const L of lights) { L.o.color.copy(L.c).lerp(c, mix); L.o.intensity = L.i * gain; if (L.g) L.o.groundColor.copy(L.g).lerp(c, mix * 0.6); } };
    // turn a bot's group to face a point (the camera, the boss), on the floor plane
    S.face = (group, p, k2 = 1) => { if (!group) return; const a = Math.atan2(p.x - group.position.x, p.z - group.position.z); group.rotation.set(0, lerp(group.rotation.y, a, k2), 0); };
    // a staged set (Gid, 1 Dec 2026: Doom plays as a fixed mini-film, not in the live arena): everything in the
    // scene is put away except the actors given, the scene's lights, the kit and the special's own set pieces;
    // it stays put away every frame and comes back when the cutscene ends
    const offSet = []; let setWalk = null, setCount = -1;
    S.stageSet = keep => {
      // a boss's parts that hang off its body but live outside its group (Sovereign's sword, wheel and cape) stay with it
      const K = new Set(keep.concat(raw.boss && raw.boss.parts && keep.includes(raw.boss.group) ? raw.boss.parts : []).filter(Boolean));
      setWalk = () => { setCount = raw.scene.children.length; walk(raw.scene); };
      const holds = o => { let f = false; o.traverse(x => { if (!f && x !== o && (K.has(x) || x.isLight)) f = true; }); return f; };
      const walk = node => { for (const o of node.children) { if (K.has(o) || o.isLight || o.isCamera || o.name === 'cine' || offSet.includes(o)) continue; if (holds(o)) walk(o); else { S.hold(o); offSet.push(o); o.visible = false; } } };
      walk(raw.scene); setCount = raw.scene.children.length;
    };
    // how far a group's visible body sits above its origin (a bot's model hovers well above where it stands), so a
    // mark can place the body itself; measured once, from its meshes only
    S.lift = g => { if (!g) return 0; const b = new THREE.Box3(), bb = new THREE.Box3(); g.updateMatrixWorld(true); g.traverse(o => { if (o.isMesh && o.geometry) { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); bb.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld); b.union(bb); } }); return b.isEmpty() ? 0 : (b.min.y + b.max.y) / 2 - g.position.y; };
    let special = null;
    try { special = def.run(ctx, S); } catch (e) { console.error(e); }
    let done = false, resolveP;
    const promise = new Promise(r => { resolveP = r; });
    const tail = 0.6;   // bars and HUD come back over the last 0.6 s
    st.hud(false);
    st.expand(true);
    let scored = false;
    if (music && def.score) { try { music.cue(def.score, 0); scored = true; } catch (e) { why += (why ? '; ' : '') + 'the cue failed: ' + (e && e.message); console.error(e); } }
    if (music && music.ac && music.ac.state !== 'running') why += (why ? '; ' : '') + 'the sound was ' + music.ac.state;
    // the fight music carries on under the cutscene at its own level (Gid, 5 Dec 2026)
    // a score that ran but made no sound is reported too, with the context's details
    if (scored && music.level) setTimeout(() => { const db = music.level(); if (db < -70) { const w = `the score made no sound (${music.ac.state}, ${music.ac.sampleRate} Hz, ${music.via})`; Cine.lastAudio.why = w; console.warn('[cine] ' + (def.name || id) + ' sound:', w); document.dispatchEvent(new CustomEvent('cine-audio', { detail: { name: def.name || id, why: w, scored: false } })); } }, 2500);
    Cine.lastAudio = { id, scored, why, ctx: music && music.ac ? music.ac.state : 'none', at: new Date().toISOString() };
    if (why && def.score) { console.warn('[cine] ' + (def.name || id) + ' sound:', why); document.dispatchEvent(new CustomEvent('cine-audio', { detail: { name: def.name || id, why, scored } })); }
    try { if (raw.renderer) raw.renderer.compile(raw.scene, raw.camera); } catch (e) {}

    let frameDt = 0;   // how far the cutscene's clock moved last frame (what the scene runs its own world on, see begin())
    function frame(rdt) {
      if (done) return;
      if (!dbg.manual) { frameDt = Math.min(0.1, rdt); tick(frameDt); return; }
      // the held clock moves by exactly what was asked, in steps of 1/60 s or less
      const q = dbg.queue; dbg.queue = 0;
      const n = q > 0 ? Math.max(1, Math.ceil(q * 60 - 1e-6)) : 0;
      frameDt = q;
      if (!n) tick(0);
      for (let i = 0; i < n && !done; i++) tick(q / n);
    }
    function tick(dt) {
      T += dt;
      // some of what was put away is switched back on by the scene every frame (its lightning, its rings)
      for (const o of raw.hide || []) if (o) o.visible = false;
      const L = def.len / 1000;
      if (T >= L) { finish(); return; }
      if (kit) kit.update(T, dt);
      // the boss stands at rest unless the special poses it: a fight frozen mid-swing would leave it lunging into every shot
      if (raw.boss && raw.boss.pose) try { raw.boss.pose([]); } catch (e) {}
      // the shot camera first: the special reads where the camera is (bots face it, billboards turn to it) and
      // which shot is on, and the game's own camera moved it since the last frame
      cam.update(T, dt);
      cam.apply();
      S.dip = 0;
      try { if (special && special.update) special.update(T, dt); } catch (e) { console.error(e); }
      // S.dip darkens the frame (0..0.9) through the pass itself. NOTE: ShaderPass clones a plain uniforms object, so
      // grade.U (what S.grade hands the specials) never reaches the pass: letterbox, tint, vignette, darkening and the flash
      // have been inert in every recording so far. Left as is, since every approved board was shot that way (see NEXT.md).
      if (grade && grade.pass.uniforms && grade.pass.uniforms.uDark) grade.pass.uniforms.uDark.value = clamp(S.dip, 0, 0.9);
      if (setWalk && raw.scene.children.length !== setCount) setWalk();
      for (const o of offSet) o.visible = false;
      st.hudRefresh();
      // a bot's own particles and sprites (trails, emote hearts) keep spawning during the cutscene: put them away each frame
      for (const g of actorGroups) g.traverse(o => { if ((o.isPoints || o.isSprite) && o.visible) { S.hold(o); o.visible = false; } });
      // a bot's exhaust flame flickers at 6 Hz in the game; in a cutscene it holds a steady length
      for (const ps of exhausts) { ps.exhaust.scale.set(1, 0.95, 1); if (ps.exMat) ps.exMat.opacity = 0.36; }
      for (const b of bodies) b.rotation.set(clamp(b.rotation.x, -0.1, 0.1), 0, clamp(b.rotation.z, -0.1, 0.1));   // idle sway only; a lean frozen with the fight's clock stays out
      if (kit) kit.flush();
      if (grade) {
        const U = grade.U;
        // 2.39:1 bars in over 0.4 s at the start and out over the last 0.6 s
        const aspect = raw.camera.aspect || 1.78, want = Math.max(0, 1 - aspect / 2.39);
        U.uBars.value = want * smooth(T / 0.4) * (1 - smooth((T - (L - tail)) / tail));
        U.uAspect.value = aspect; U.uTime.value = T;
        flashK *= Math.exp(-dt * 7); U.uFlash.value = flashK; U.uFlashC.value.copy(flashC);
      }
      dbg.last = { t: +T.toFixed(3), shot: cam.index(), cam: raw.camera.position.toArray().map(x => +x.toFixed(2)), F: dbg.F };
      // tests: which way the caster faces the camera (1 toward it, -1 its back)
      const cgp = raw.caster && raw.caster.group;
      if (cgp) { raw.camera.updateMatrixWorld(); const sp = F.C.clone().project(raw.camera); dbg.last.casterNdc = [+sp.x.toFixed(2), +sp.y.toFixed(2), sp.z < 1 ? 1 : 0]; }
      if (cgp) { const fw = new THREE.Vector3(0, 0, 1).applyQuaternion(cgp.getWorldQuaternion(new THREE.Quaternion())), to = raw.camera.position.clone().sub(cgp.getWorldPosition(new THREE.Vector3())).normalize(); dbg.last.face = +fw.dot(to).toFixed(2); }
    }
    function finish() {
      if (done) return;
      done = true;
      try { if (special && special.dispose) special.dispose(); } catch (e) { console.error(e); }
      for (const x of saved) { x.o.position.copy(x.p); x.o.quaternion.copy(x.q); x.o.scale.copy(x.s); x.o.visible = x.v; }
      for (const m of muted) { if (m.own) m.o[m.key] = m.f; else delete m.o[m.key]; }
      for (const L of lights) { L.o.color.copy(L.c); L.o.intensity = L.i; if (L.g) L.o.groundColor.copy(L.g); }
      if (kit) kit.dispose();
      if (bloom) { bloom.strength = bloomWas.s; bloom.radius = bloomWas.r; bloom.threshold = bloomWas.th; if (bloomWas.sw != null) bloom.highPassUniforms.smoothWidth.value = bloomWas.sw; }
      if (grade) { raw.composer.removePass(grade.pass); grade.pass.material.dispose(); if (grade.pass.fsQuad) grade.pass.fsQuad.dispose(); }
      if (music) music.close();
      if (savedEnv.bg && raw.scene.background && raw.scene.background.isColor) raw.scene.background.copy(savedEnv.bg);
      if (savedEnv.fog && raw.scene.fog) { raw.scene.fog.color.copy(savedEnv.fog); if (savedEnv.fogNear != null) { raw.scene.fog.near = savedEnv.fogNear; raw.scene.fog.far = savedEnv.fogFar; } if (savedEnv.fogD != null) raw.scene.fog.density = savedEnv.fogD; }
      if (raw.caster && raw.caster.bot) { const b = raw.caster.bot.bot || raw.caster.bot; if (b.face) { b.face('blink'); } }
      (raw.allies || []).forEach(a => { if (a.bot) { const b = a.bot.bot || a.bot; if (b.face) b.face('blink'); } });
      raw.end();
      cam.restore();
      faceUnswap();
      st.expand(false);
      st.hud(true);
      if (raw.pauseGame) try { raw.pauseGame(false); } catch (e) {}
      active = null;
      listeners.forEach(f => { try { f('end', id); } catch (e) {} });
      resolveP(true);
    }
    // now(): the cutscene's clock; the scene runs its own animations on it while the cutscene plays (in a recording the
    // clock is stepped, and a scene animating on real time would be sampled at random phases: flicker)
    // world: how fast the arena's own world runs while the cutscene plays. 0 for the 100-combo cutscenes (the fight
    // freezes). A team-up runs it at full speed (Gid, 4 Dec 2026: "the bosses should be moving in the actual game with
    // recoil and reacting right?"): the fight's clock is held by the page, so nothing new comes at you, but the boss
    // breathes, flinches and staggers. dt(d): the arena's step, on the cutscene's own clock (a recording steps it)
    const world = def.world || 0;
    raw.begin({ world, dt: d => (world ? world * (dbg.manual ? frameDt : d) : 0), frame, now: () => T, raid: positions => { if (special && special.raid) special.raid(positions, T); } });
    S.stop = finish;
    current = { finish, def, S };
    return promise;
  }
  let current = null;

  return {
    register, list, play,
    active: () => active,
    has: id => defs.has(id),
    on: fn => { listeners.add(fn); return () => listeners.delete(fn); },
    stop: () => { if (current) current.finish(); },
    // tests and the lab: hold the clock and step it, so a still of the same moment renders the same every time
    get manual() { return dbg.manual; }, set manual(v) { dbg.manual = !!v; },
    step: secs => { dbg.queue += secs; },
    state: () => dbg.last,
    faceOf, FACES,
  };
})();
