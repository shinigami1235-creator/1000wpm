// Duo: what every team-up cutscene shares (js/app/combat/teamup.js). Two actors, your bot and the helper who called it,
// the boss, and a handful of effects built on CineKit. The other helpers sit the cutscene out.
//
//   const D = Duo.cast(ctx, S)
//   D.you, D.mate          { g, bot, col (its glow, hex), hov, home (where its body was), body(out) }
//   D.put(a, p, look, lean)    the actor's body at p, facing look (a point), leaning forward by lean (radians)
//   D.fly(a, from, to, u, arc, look)   on the way from one point to another, u 0..1 eased, arc lifts the middle
//   D.beam(a, b, col, w, k)    a beam for this frame: a coloured body and a thin hot core
//   D.charge(at, col, k, r)    light drawn in toward a point (k 0..1 how far along)
//   D.hit(at, col, size, o)    an impact: rings, a flare, sparks, shake; o: { react, power, ring }
//   D.trail(a, col, v)         a streak behind a moving actor (v its velocity)
//   D.faces(youKind, mateKind) faces on both screens ('smug', 'content', 'worried', 'snap', ...)
//   D.mid(out)                 the middle of the boss's body; D.top(out) its head
// Plus the frame's anchors: D.B (floor under the boss), D.H (its height), D.dir (boss toward you), D.side.
//
// Motion (Gid, 4 Dec 2026: "why are they static. like powerpoint presentations just moving to the screen"):
//   D.run(update, dispose)     wraps a team-up's update: each frame starts and ends the motion layer below
//   put() keeps each bot's velocity: it banks into turns and side slips, pitches into its speed and eases back upright
//   D.go(u)                    a move's timing with weight: a pull back first, a fast middle, an overshoot that settles
//   D.act(a, name, u, side)    the bot's body in one of its fighter poses for this frame (BotFighter.pose: 'charge',
//                              'attack', 'combo', 'spell', 'move:spin', 'move:slash', 'move:beam', 'hurt:knock', ...);
//                              a bot not posed in a frame plays its own idle (blinks, bob, thrusters)
//   D.cheer(a)                 the bot's victory move, once
//   D.shots(list)              S.cam.shots with life in every shot: a slow push in and a handheld drift (under 1 Hz)
// Flicker (same day, "there was flickering in the camera"): a glow or a ring drawn again every frame used to be a new
// short-lived particle each frame, and the kit's ten rings were stolen in turns. They are held lights now (glow, halo).
window.Duo = (() => {
  const HI = '#f4fbff';
  function hexOf(THREE, c, fb) {
    if (!c) return fb;
    const col = new THREE.Color(c);
    return '#' + col.multiplyScalar(1 / Math.max(1e-3, col.r, col.g, col.b)).getHexString();
  }
  function cast(ctx, S) {
    const THREE = ctx.THREE, V = THREE.Vector3, F = S.F, kit = S.kit;
    const v1 = new V(), v2 = new V(), v3 = new V();
    function actor(u, fb) {
      const g = u && u.group;
      if (g) S.hold(g);
      const bot = S.botOf(u);
      const col = hexOf(THREE, bot && bot.glowMat ? bot.glowMat.color : (u && u.color) || null, fb);
      const hov = g ? S.lift(g) : 2;
      // its size (the biggest side of its box), so the shots can frame it the same whatever the arena's scale
      let size = 2.4;
      if (g) { const b = new THREE.Box3(), bb = new THREE.Box3(); g.updateMatrixWorld(true); g.traverse(o => { if (o.isMesh && o.geometry && o.visible) { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); bb.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld); b.union(bb); } }); if (!b.isEmpty()) { const v = b.getSize(new V()); size = Math.max(1, Math.min(6, Math.max(v.x, v.y, v.z))); } }
      const home = g ? g.position.clone().setY(g.position.y + hov) : new V();
      const f = u && u.bot && u.bot.pose ? u.bot : null;   // the BotFighter (poses, idle, victory)
      return { u, g, bot, f, col, hov, size, home, p: home.clone(), vel: new V(), seen: false, yaw: g ? g.rotation.y : 0, roll: 0, pitch: 0, turn: 0, posed: false, cheered: false,
        body: out => out.copy(g ? g.position : home).setY((g ? g.position.y : home.y - hov) + hov) };
    }
    const you = actor(ctx.caster, '#3ee6ff');
    const mate = actor(ctx.partner, '#ffb020');
    // the arena keeps updating its bots while the fight is held, on a near-zero step: the bot reads its speed from that
    // step and its loose parts (a hat, ears, a dish) whipped about every other frame. For the cutscene only Duo drives
    // the two bots, and the fight's own moves (shots, dodges, blocks) can't reach them
    const held = [];
    for (const a of [you, mate]) if (a.f) {
      a.upd = a.f.update.bind(a.f);
      for (const key of ['update', 'attack', 'dodge', 'block', 'miss', 'spell', 'typo', 'hit', 'key', 'hold', 'move', 'hurt', 'boost'])
        if (typeof a.f[key] === 'function') { held.push([a.f, key, a.f[key], Object.prototype.hasOwnProperty.call(a.f, key)]); a.f[key] = () => {}; }
    }
    if (!ctx.partner) { mate.home.copy(you.home).addScaledVector(F.side, 5); mate.p.copy(mate.home); }
    // two of the same colour read as one: the helper's glow is pushed off yours if they're close
    {
      const h = c => { const x = {}; new THREE.Color(c).getHSL(x); return x.h * 360; }, d = Math.abs(h(mate.col) - h(you.col));
      const sat = c => { const x = {}; new THREE.Color(c).getHSL(x); return x.s; };
      // a white or grey helper would draw white beams, which read as a white-out: it plays in a colour instead
      if (Math.min(d, 360 - d) < 45 || sat(mate.col) < 0.35) mate.col = h(you.col) > 150 && h(you.col) < 260 ? '#ffb020' : '#3ee6ff';
    }
    // the others sit it out, put back when it ends
    const others = (ctx.others || []).concat((ctx.allies || []).map(a => a && a.group)).filter(g => g && g !== you.g && g !== mate.g);
    for (const g of others) S.hold(g);
    // each frame: the others away, the two actors shown (an arena may put every bot off its stage for a cutscene) and
    // their hex shields down (a block frozen with the fight would hang a shield bubble on the bot all film long)
    const shields = [you, mate].map(a => a.u && a.u.bot && a.u.bot.shield).filter(Boolean);
    for (const sh of shields) S.hold(sh);
    // red warning marks the fight left on the floor or round a bot (a sight, a target ring frozen with the fight): a team-up
    // only plays with no attack coming, so any still showing are stale
    const stale = [];
    {
      const own = new Set(); for (const g of [you.g, mate.g, ctx.boss && ctx.boss.group]) if (g) g.traverse(o => own.add(o));
      ctx.scene.traverse(o => {
        if (own.has(o) || !(o.isMesh || o.isSprite || o.isLine) || !o.visible || !o.material || o.name === 'cine') return;
        const M = o.material, U = M.uniforms || {}, c = M.color || (U.uC && U.uC.value) || (U.uColor && U.uColor.value) || (U.color && U.color.value);
        if (!c || c.r === undefined) return;
        // red, lit or see-through: a warning mark, not part of the set
        if (!(c.r > 0.6 && c.r > 1.6 * c.g && c.r > 1.4 * c.b && (M.transparent || M.blending === THREE.AdditiveBlending))) return;
        let p = o.parent, inCine = false; while (p) { if (p.name === 'cine') inCine = true; p = p.parent; } if (inCine) return;
        S.hold(o); stale.push(o);
      });
    }
    function hideOthers() { for (const o of stale) o.visible = false; for (const g of others) g.visible = false; if (you.g) you.g.visible = true; if (mate.g) mate.g.visible = true; for (const sh of shields) sh.visible = false; }

    let DT = 1 / 60, T = 0;
    const pv = new V();
    const wrapA = x => Math.atan2(Math.sin(x), Math.cos(x));
    function put(a, p, look, lean = 0) {
      // (its own scratch vector: fly() hands put() Duo's v1 as p)
      if (a.seen && DT > 0) { pv.subVectors(p, a.p).divideScalar(DT); if (isFinite(pv.x + pv.y + pv.z)) a.vel.lerp(pv, 1 - Math.exp(-DT * 14)); }
      a.p.copy(p); a.seen = true;
      if (!a.g) return;
      a.g.position.copy(p).setY(p.y - a.hov);
      const yaw = look ? Math.atan2(look.x - p.x, look.z - p.z) : a.yaw;
      const dy = wrapA(yaw - a.yaw); a.yaw = yaw;
      a.turn += ((DT > 0 ? dy / DT : 0) - a.turn) * (1 - Math.exp(-DT * 6));
      // bank into the turn and into a side slip; pitch into the speed it's flying at (a bot leans the way a drone does)
      const fx = Math.sin(yaw), fz = Math.cos(yaw), fwd = a.vel.x * fx + a.vel.z * fz, lat = a.vel.x * fz - a.vel.z * fx;
      const sc = 1 / Math.max(1, bs * 0.5);
      const rollT = S.clamp(-a.turn * 0.1 - lat * 0.045 * sc, -0.75, 0.75), pitchT = S.clamp(fwd * 0.03 * sc, -0.35, 0.6) + lean;
      const kk = 1 - Math.exp(-DT * 7);
      a.roll += (rollT - a.roll) * kk; a.pitch += (pitchT - a.pitch) * kk;
      a.g.rotation.set(a.pitch, yaw, a.roll, 'YXZ');
    }
    // a move with weight: a pull back to -6%, a fast middle to 106%, then it settles
    function go(u) {
      u = S.clamp(u, 0, 1);
      if (u < 0.16) return -0.06 * Math.sin(Math.PI / 2 * u / 0.16);
      if (u < 0.74) { const x = (u - 0.16) / 0.58; return -0.06 + 1.12 * (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2); }
      const x = (u - 0.74) / 0.26; return 1.06 - 0.06 * (1 - Math.pow(1 - x, 3));
    }
    // a duel move carries the bot across the duel's gap (8 to 14 units): here the team-up moves the bot, so the pose keeps
    // its turns, leans and squash but only a short step of that travel
    function act(a, name, u, side = 1) {
      if (!a.f) return;
      try { a.f.pose(name, S.clamp(u, 0, 1), { side }); a.posed = true; } catch (e) { return; }
      const bg = a.f.bot && a.f.bot.group; if (bg) { bg.position.x = S.clamp(bg.position.x, -0.5, 0.5); bg.position.z = S.clamp(bg.position.z, -0.6, 0.8); }
    }
    function cheer(a) { if (a.f && !a.cheered && a.f.victory) { a.cheered = true; try { a.f.victory(); } catch (e) {} } }
    // ---------- held lights (no flicker) ----------
    const root = new THREE.Group(); root.name = 'cine'; ctx.scene.add(root);
    const gMats = [], glows = [], halos = [];
    let gi = 0, hi = 0;
    const haloGeo = new THREE.PlaneGeometry(2, 2);
    // its own soft round glow (a sprite with no map is a hard white square)
    const gcv = document.createElement('canvas'); gcv.width = gcv.height = 64;
    { const c2 = gcv.getContext('2d'), gr = c2.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,.45)'); gr.addColorStop(0.6, 'rgba(255,255,255,.08)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); c2.fillStyle = gr; c2.fillRect(0, 0, 64, 64); }
    const glowMap = new THREE.CanvasTexture(gcv);
    const HALO_FS = 'uniform vec3 uC; uniform float uA; uniform float uW; varying vec2 vUv; void main(){ float r = length(vUv - 0.5) * 2.0; float a = smoothstep(1.0 - uW, 1.0 - uW * 0.4, r) * smoothstep(1.0, 0.96, r) + smoothstep(1.0 - uW * 3.0, 1.0, r) * step(r, 1.0) * 0.25; gl_FragColor = vec4(uC * a * uA, 1.0); }';
    function glow(at, col, size, k = 1) {
      let s = glows[gi];
      if (!s) { const m = new THREE.SpriteMaterial({ map: glowMap, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false }); gMats.push(m); s = new THREE.Sprite(m); s.renderOrder = 8; root.add(s); glows.push(s); }
      gi++; s.visible = true; s.position.copy(at); s.scale.setScalar(size); s.material.color.set(col).multiplyScalar(0.6 * k); return s;
    }
    function halo(at, nrm, col, r, w = 0.1, a = 0.9) {
      let m = halos[hi];
      if (!m) { const mat = new THREE.ShaderMaterial({ uniforms: { uC: { value: new THREE.Color() }, uA: { value: 1 }, uW: { value: 0.1 } }, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: HALO_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }); gMats.push(mat); m = new THREE.Mesh(haloGeo, mat); m.renderOrder = 9; root.add(m); halos.push(m); }
      hi++; m.visible = true; m.position.copy(at); m.scale.setScalar(Math.max(0.01, r));
      if (nrm) m.quaternion.setFromUnitVectors(v3.set(0, 0, 1), nrm); else m.quaternion.copy(ctx.camera.quaternion);
      m.material.uniforms.uC.value.set(col); m.material.uniforms.uW.value = w; m.material.uniforms.uA.value = a; return m;
    }
    // a glow or ring the team-ups draw every frame (a life under 0.1 s) becomes a held light instead of a new particle each frame
    const kFlare = kit.flare, kRing = kit.ring;
    kit.flare = (at, col, size, life = 0.3, k = 1) => (life < 0.1 ? glow(at, col, size, k) : kFlare(at, col, size, life, k));
    kit.ring = (at, nrm, col, r0, r1, life = 0.8, w = 0.12, fin = 0) => (life < 0.1 ? halo(at, nrm, col, r1, w) : kRing(at, nrm, col, r0, r1, life, w, fin));
    // ---------- the arena's set pieces out of the way ----------
    // (Gid's notes on Pincer and Lockdown: a tower in the foreground blocked the shot.) A piece of the arena's set that
    // stands between the camera and a bot or the boss is hidden for that frame; the rest of the skyline stays. Checked
    // on the camera's own pose for the frame, so a cut never shows the piece for one frame first.
    const props = (ctx.props ? ctx.props() : []) || [], propWas = props.map(g => g.visible);
    const pBox = new THREE.Box3(), pSph = new THREE.Sphere(), pv2 = new V(), pv3 = new V();
    function blocks(cam, to, sph) {
      pv2.subVectors(to, cam); const L = pv2.length(); if (L < 1e-3) return false; pv2.divideScalar(L);
      const s = pv3.subVectors(sph.center, cam).dot(pv2);
      if (s < 0 || s > L - sph.radius * 0.3) return false;
      return pv3.copy(cam).addScaledVector(pv2, s).distanceTo(sph.center) < sph.radius * 0.95;
    }
    function clearView(o) {
      for (let i = 0; i < props.length; i++) {
        const g = props[i]; if (!propWas[i]) continue;
        g.visible = true; pBox.setFromObject(g); pBox.getBoundingSphere(pSph);
        const inside = pSph.center.distanceTo(o.pos) < pSph.radius;
        g.visible = !(inside || blocks(o.pos, you.p, pSph) || blocks(o.pos, mate.p, pSph) || blocks(o.pos, F.core, pSph) || blocks(o.pos, o.look, pSph));
      }
    }
    // ---------- shots with life ----------
    function shots(list) {
      S.cam.shots(list.map((sh, i) => ({ ...sh, pose: (u, t, o) => {
        sh.pose(u, t, o);
        clearView(o);
        // never right on top of a bot: its thruster and glow fill the lens (a yellow blob in the review cut). The camera
        // backs off along its line of sight until both bots are at least 1.8 of their size away
        for (const a of [you, mate]) { const d0 = o.pos.distanceTo(a.p), min = bs * 1.8; if (d0 < min) { v2.subVectors(o.pos, o.look).normalize(); o.pos.addScaledVector(v2, min - d0); } }
        if (sh.still) return;
        o.fov *= 1 - (sh.push ?? 0.07) * S.smooth(u);
        const d = o.pos.distanceTo(o.look);
        v2.subVectors(o.look, o.pos).normalize(); v3.crossVectors(v2, F.up).normalize();
        const k = (sh.drift ?? 1) * d;
        o.pos.addScaledVector(v3, Math.sin(t * 0.9 + i * 1.7) * 0.012 * k).addScaledVector(F.up, Math.sin(t * 0.63 + i * 2.3) * 0.008 * k);
      } })));
    }
    function run(update, dispose) {
      return {
        update(t, dt) {
          DT = dt || 1 / 60; T = t;
          for (const s of glows) s.visible = false; for (const m of halos) m.visible = false; gi = hi = 0;
          you.posed = mate.posed = false;
          hideOthers();
          update(t, dt);
          // a bot nobody posed this frame plays its own idle
          for (const a of [you, mate]) if (a.upd && !a.posed && dt > 0) try { a.upd(dt); } catch (e) {}
          // after the bots drew themselves: shields down, and the thruster a steady flame (it flickers at 6 Hz in a fight)
          for (const sh of shields) sh.visible = false;
          for (const a of [you, mate]) { const ps = a.bot && a.bot.parts; if (ps && ps.exhaust) { ps.exhaust.scale.set(1, 0.95, 1); if (ps.exMat) ps.exMat.opacity = 0.36; } }
        },
        dispose() { try { if (dispose) dispose(); } catch (e) {} props.forEach((g, i) => { g.visible = propWas[i]; }); for (const [o, key, f, own] of held) { if (own) o[key] = f; else delete o[key]; } kit.flare = kFlare; kit.ring = kRing; ctx.scene.remove(root); gMats.forEach(m => m.dispose()); haloGeo.dispose(); glowMap.dispose(); },
      };
    }
    function fly(a, from, to, u, arc = 0, look = null, lean = 0.25) {
      v1.lerpVectors(from, to, u); v1.y += Math.sin(Math.PI * u) * arc;
      put(a, v1, look || to, lean * Math.sin(Math.PI * Math.min(1, u * 1.2)));
    }
    function beam(a, b, col, w = 0.5, k = 1) {
      if (k <= 0) return;
      kit.seg(a, b, w, col, 0.85 * k);
      kit.seg(a, b, w * 0.28, HI, 1.1 * k);
    }
    function charge(at, col, k, r = 3) {
      if (k <= 0 || k >= 1) return;
      if (Math.random() < 0.7) {
        v2.randomDirection().multiplyScalar(r * (0.7 + 0.3 * Math.random()));
        v3.copy(v2).multiplyScalar(-2.2);
        kit.spawn('glow', v1.copy(at).add(v2), v3, Math.random() < 0.25 ? HI : col, 0.12 + 0.2 * k, 0.45, { a: 0.9 });
      }
    }
    function hit(at, col, size = 6, o = {}) {
      kit.flare(at, col, size * 0.9, 0.5, 1.1);
      kit.ring(at, null, HI, size * 0.1, size * 1.1, 0.55, 0.08);
      if (o.ring !== false) kit.ring(v1.copy(at).setY(Math.max(0.15, F.B.y + 0.15)), F.up, col, size * 0.2, size * 1.8, 0.9, 0.06);
      const n = Math.round(60 * (S.calm ? 0.6 : 1) * Math.min(1.5, size / 6));
      for (let i = 0; i < n; i++) kit.spawn('glow', at, v2.randomDirection().multiplyScalar(6 + Math.random() * 12), Math.random() < 0.3 ? HI : col, 0.15 + Math.random() * 0.3, 0.9, { drag: 1.6, grav: 4 });
      S.shake(o.shake ?? 0.8);
      if (o.flash !== false) S.flash(col, o.flashK ?? 0.6);
      if (o.react && ctx.boss && ctx.boss.react) try { ctx.boss.react(o.react, o.power || 800); } catch (e) {}
    }
    function trail(a, col, vel) {
      if (vel.lengthSq() < 1) return;
      // a short streak left where it was, drifting back a little (not flung: a flung one smears into a blade across the frame)
      kit.line(a.p, v1.copy(vel).setLength(-1.5), col, Math.min(1.6, 0.4 + vel.length() * 0.04), 0.07, 0.18, { a: 0.75 });
    }
    function faces(y, m) { if (you.bot && y) S.faceOf(you.bot, y); if (mate.bot && m) S.faceOf(mate.bot, m); }
    const mid = out => out.copy(F.core);
    const top = out => (ctx.boss && ctx.boss.top ? ctx.boss.top(out) : out.copy(F.core).setY(F.core.y + F.H * 0.3));
    // a point beside the boss: d along dir (toward you), s to the side, u up from the floor
    const at = (d, s, u, out = new V()) => S.at(F.B, d, s, u, out);
    const bs = Math.max(you.size, mate.size);   // the bots' size: close shots are this many times it away
    // a two-shot looking back at the pair from the boss's side; where the boss stands close behind it (Boss Rush) the camera
    // can't go that far without ending up inside the boss, so it swings round to the side instead
    const _m = new V();
    function two(mid, k, o, up = 0.5) {
      const want = bs * 4.4 * k, d = Math.min(want, F.dist * 0.42);   // wide enough for a victory move's flare
      o.pos.copy(mid).addScaledVector(F.dir, -d).addScaledVector(F.side, (want - d) * 0.9).addScaledVector(F.up, bs * up);
      o.look.copy(mid); o.fov = 42;
    }
    return { you, mate, bs, two, go, act, cheer, shots, run, glow, halo, put, fly, beam, charge, hit, trail, faces, mid, top, at, hideOthers, B: F.B, H: F.H, dir: F.dir, side: F.side, up: F.up, core: F.core, HI };
  }
  return { cast, HI };
})();
