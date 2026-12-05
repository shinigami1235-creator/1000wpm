// SuperBots (28 Nov 2026): the bots in a Superboss fight, drawn for sb-scene.js. Gid: "the bots do battle with
// the boss, so I need them inside", and "Art just types. The audience watches a performance." Typing decides
// everything; this only shows it:
//   Art's bot   never stands still. It flits round its side of the arena between beats, closer in and wider the
//               faster Art types, and hangs back when he slows. Every finished word fires a shot and jinks it aside;
//               a block typed in time braces the hex shield and then weaves past the attack (ducks a lunge, hops a
//               sweep, rolls off a beam, threads a volley); a hit knocks it back across the arena with sparks.
//               Its power shows: a glow, a ring and embers grow with the combo tier, and a new tier flares.
//   drops       a viewer's support item falls into the arena with the viewer's name on it, and the bot flies to it,
//               weaving on the way; the item works when the bot grabs it (sb-fight.js times the trip, 1 to 4 s)
//   allies      the viewer's own bot flies in beside Art's with the drop, hands the item over with a stream of
//               light when it's picked up, fights for a while with shots in the item's colour and flies off
//               (4 at most, lite bots, so frame time holds)
//   the crowd   distant bots circling behind the boss, more as the hype meter fills
// Purely visual: no rule here changes.
//   const B = SuperBots.create(THREE, scene, K, { artPos, fx, host, focus(out), target(out, i), sfx(name, arg), reduce })
//   B.art              Art's BotFighter (or null)
//   B.aim(out)         the middle of Art's bot: attacks that land on Art aim here
//   B.shieldAt(out)    where a blocked attack stops: in front of the bot, toward the boss
//   B.muzzle(out)      where Art's shots and spells leave
//   B.yaw()            the way the bot faces (radians)
//   B.subject(out)     a smoothed point on Art's bot, for the camera
//   B.chase()          { to: V3, left } while the bot is on its way to a drop, else null
//   B.power()          0..1, how charged the bot is (the combo tier)
//   B.event(n, d, snap)    B.update(t, dt, { snap, threatIn, dead, lost, finishing })    B.info()   B.clear()   B.dispose()
//
// Runs (29 Nov 2026, Gid: "the bot can sometimes do some attacks via the side and back as well"): between attacks the
// bot sometimes flies a run round the boss on a ring (o.ring()), fires from the flank or from behind, and comes home.
// Faster, cleaner typing means more runs and deeper ones (behind it rather than the flank). A run starts only when no
// attack at Art lands within 4.6 s and breaks off for home when one is 2.8 s away; a block still weaves wherever the
// bot is. o.onRun({ side, deep, len }) asks the camera for the run shot; if the director turns it down (o.camShot()),
// the run stays on the near flank, where the game shot can see it. A boss with model.botLane (the Compiler) or
// model.botRuns === false gets no runs of its own.
//
//   B.orbit({ dir, secs, radius, lift, arc, fire })   for a boss: send Art's bot round the boss on a circle
//                dir 1 or -1 (1 goes toward +x first), secs the time for the arc, radius from the boss's focus
//                (default o.ring()), lift the height of the bot (default its own), arc in radians (default a whole
//                circle, 2 pi), fire: it shoots at the boss on the way (default true). Returns secs.
//                It leaves its lane or patch for the trip and flies home after. B.orbit(null) calls it off.
//   B.goTo({ x, z, lift } | null)   for a boss: hold the bot at a world point (it flies there on a spring) until null
//   Boss models reach both through ctx.bot (sb-scene.js): ctx.bot.orbit(o), ctx.bot.goTo(p).
//
// The finisher (sb-scene.js runs the script): B.finisher(true) hands the bot to the script and B.finMove(spec) plays
// one move: { move, to, end, side, len, stand, face, color, sheath, swing } (sheath: the blade goes away with this move; swing on a slash: a real stroke in place, see finFrame). Moves: dash (to a point short of to), blast (charge,
// then a beam into to), tackle (rams to and bounces off), blade (draws a blade of light from a gauntlet on its right
// side, held out and forward), ready (winds the blade up over its right shoulder), slash (through to and out to end,
// the blade cutting down across its front from upper right to lower left, a trail of light behind it), behind and land (fly or drop to to, facing away from the boss), turn (round to face the
// boss), strike (the stock finisher: dash in and a big shot), victory (to its spot and the victory pose), rise, ride (along
// sp.path(u, out), a world point: the Leviathan's spine run) and plunge (blade first down into to, and stays).
// The Leviathan's finisher (1 Dec 2026) adds: evade (roll aside), hop (up over a sweep), kick (coil, spinning drive, contact,
// bounce), leap (an arc onto a point), stab (wind-up overhead, drive down, hold), drag (run along sp.path with the blade dragged
// behind), flip (a backflip arc to a point), flick (the blade swung across and snapped out, drops off it) and hold (facing the
// camera, blade low at its right). Contact moments call o.onHit(kind). B.bladeTip(out) is the blade's tip.
// to and end are world points (the scene resolves anchor keys). face: 'cam' (with yawOff, radians) turns the bot to the
// camera for a pose; face: 'boss' keeps it on the boss; yawNow: true faces that way at once instead of turning. B.finisher(false) gives the bot back.
window.SuperBots = (() => {
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const rnd = (a, b) => a + Math.random() * (b - a);
  const sm = u => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
  const ITEM = { shield: '#f2c230', heal: '#39ff88', overclock: '#ff8a3d', slowmo: '#9fd8ff', hype: '#ffd84a', mate: '#8fd4ff' };
  // the bot's patch of the arena (world units): Art's side, well clear of every boss
  const ZONE = { x: 7.5, zNear: 10.8, zFar: 18.6, lo: 0.5, hi: 3.0 };
  // where drops land (spot from the rules picks one; the scene skips a spot right under the bot)
  const SPOTS = [[-6.4, 12.4], [6.3, 12.0], [-4.6, 17.6], [5.0, 17.8], [-1.6, 11.2], [2.6, 15.4]];
  // ally posts beside Art, in his frame: across (+ is his right), up, back
  const POSTS = [[-3.9, 0.8, 1.6], [3.7, 1.5, 1.0], [-6.6, 2.3, 3.0], [6.4, 2.8, 2.6]];
  const CAP = 4;
  // how each kind of attack is dodged when the block word is in: a weave
  const WEAVE_V = { lunge: 'lunge3', volley: 'thread', wave: 'leap', beam: 'roll', skim: 'leap', alt: 'none' };
  const WEAVE = { bite: 'duck', lunge: 'duck', breach: 'leap', sweep: 'leap', coil: 'leap', burrow: 'roll', slam: 'leap', overflow: 'roll', breath: 'roll', laser: 'roll', beam: 'roll', combo: 'none', surge: 'leap', jet: 'roll', bomb: 'thread', spit: 'thread', packet: 'thread' };

  function create(THREE, scene, K, o) {
    const V = THREE.Vector3, C = (h, k = 1) => new THREE.Color(h).multiplyScalar(k);
    const T3 = o.three || THREE;
    const art = o.artPos;
    const keep = [], own = x => (keep.push(x), x);
    const v1 = new V(), v2 = new V(), v3 = new V(), fwd = new V(), right = new V(), foc = new V();
    let t = 0;

    // ---------- Art's bot ----------
    let bot = null;
    if (window.BotFighter && window.BotKit) {
      try {
        const b = BotKit.random('art');
        // (1 Dec 2026, Gid: the heart circles round its face are "weirdly placed or shaped") Art's seed gives the pulse orb, whose
        // sparks are heart sprites ringed round the head; the plain core orb's are round glows
        bot = BotFighter.create(T3, b.id, { ...b.look, color: '#3ee6ff', name: 'Art', orb: b.look.orb === 'pulse' ? 'core' : b.look.orb }, { gap: 8, scale: 1.15, lite: true, roam: true, shieldK: 0.7 });
        scene.add(bot.group);
      } catch (e) { bot = null; }
    }
    // the flight: a spring toward a goal that keeps moving
    const M = { p: new V(art.x, 0, art.z), v: new V(), lift: 1.4, liftV: 0, goal: new V(art.x, 0, art.z), goalLift: 1.4, nextAt: 0, side: 1, yaw: Math.PI, sway: Math.random() * 10 };
    const cam = { p: new V(art.x, 4, art.z), v: new V() };   // the camera's smoothed subject
    const variants = {};   // the look each boss attack takes this time (sb-hydra.js tells it)
    let wpm = 0, combo = 0, tier = 0, keys = 0, mode = 'flit', chase = null, holdUntil = 0, weaveQ = null, lastBlockT = -9;
    let pin = null;   // test hook: hold the bot at a world point (pin({ x, lift, z }), null to let go)
    let path = null, runAt = 8, fireAt = 0, goal2 = null;   // a run, an orbit or a boss's goTo (see the top)
    let fin = null;   // the finisher: { mv } the move playing, the bot under the script's control
    const bodyAt = out => (bot ? bot.bot.body.getWorldPosition(out) : out.set(M.p.x, M.lift + 2.3, M.p.z));
    function faceVecs(yaw) { fwd.set(Math.sin(yaw), 0, Math.cos(yaw)); right.set(-fwd.z, 0, fwd.x); }

    // a new spot to flit to: nearer and wider when Art types fast, crossing over most of the time
    function pickGoal() {
      const s = window.BotFighter ? BotFighter.stanceOf(wpm) : 1;
      if (Math.random() < 0.72) M.side = -M.side;
      const ln = o.lane && o.lane();
      M.goal.x = ln ? (ln[0] + ln[1]) / 2 + M.side * rnd(0.3, (ln[1] - ln[0]) / 2) : M.side * rnd(1.2, 2.6 + s * 1.3);
      M.goal.z = ZONE.zFar - 1.3 - s * 1.6 + rnd(-1.4, 1.4);
      M.goalLift = rnd(0.7, 1.9) + s * 0.25 + o.liftK();
      M.nextAt = t + rnd(1.0, 2.1) / (0.85 + s * 0.18);
    }
    pickGoal();
    // a jink: a quick push through the air
    const jink = (x, z, up = 0) => { M.v.x += x; M.v.z += z; M.liftV += up; };

    // ---------- runs and orbits round the boss ----------
    const ringR = () => Math.max(16, o.ring ? o.ring() : 20);
    const angOf = (x, z) => Math.atan2(x - foc.x, z - foc.z);
    const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
    function startPath(p) {
      o.focus(foc);
      path = { ...p, t0: t, a0: angOf(M.p.x, M.p.z), d0: Math.max(6, Math.hypot(M.p.x - foc.x, M.p.z - foc.z)), lift0: M.lift };
      if (p.kind === 'run') path.a1 = p.side * p.deep;
      fireAt = t + 0.3;
      return path;
    }
    function startRun(q) {
      const side = M.p.x >= foc.x ? 1 : -1;
      // deeper (behind it) when the typing is fast and clean, the flank otherwise
      const behind = q > 0.55 && Math.random() < 0.35 + (q - 0.55) * 1.3;
      const deep = behind ? rnd(2.35, 2.7) : rnd(1.15, 1.45);
      const out = 0.8 + deep * 0.12, dwell = 1.1 + q * 0.9, back = 0.85 + deep * 0.1;
      startPath({ kind: 'run', side, deep, r: ringR(), lift: 1.6 + deep * 0.55 + o.liftK(), out, dwell, back, fire: 0.5 - 0.22 * q });
      if (o.onRun) o.onRun({ side, deep, len: out + dwell + back });
      if (o.sfx) o.sfx('whoosh', 1.3);
    }
    // where the path puts the bot now: [x, z, lift], or null when it's over
    function pathAt(e, out) {
      const P = path;
      if (P.kind === 'orbit') {
        if (e >= P.secs) return null;
        const u = e / P.secs, k = Math.min(1, e / 0.6);
        const a = P.a0 + P.dir * P.arc * (u - Math.sin(u * Math.PI * 2) / (Math.PI * 2));   // eased at both ends
        const r = P.d0 + (P.r - P.d0) * sm(k);
        out[0] = foc.x + Math.sin(a) * r; out[1] = foc.z + Math.cos(a) * r; out[2] = P.lift0 + (P.lift - P.lift0) * sm(k);
        return out;
      }
      // a run: out round the ring, a dwell firing, then home
      const tb = P.backAt != null ? P.backAt : P.out + P.dwell;
      let a, r, l;
      if (e < tb) {
        const u = Math.min(1, e / P.out);
        a = P.a0 + (P.a1 - P.a0) * sm(u) + (e > P.out ? Math.sin((e - P.out) * 1.7) * 0.06 * P.side : 0);
        r = P.d0 + (P.r - P.d0) * sm(Math.min(1, u * 1.6));
        l = P.lift0 + (P.lift - P.lift0) * sm(u) + (e > P.out ? Math.sin((e - P.out) * 2.3) * 0.3 : 0);
        P.aNow = a; P.rNow = r; P.lNow = l;
      } else {
        if (P.aB == null) { P.aB = P.aNow; P.rB = P.rNow; P.lB = P.lNow; P.aH = angOf(M.goal.x, M.goal.z); P.dH = Math.hypot(M.goal.x - foc.x, M.goal.z - foc.z); }
        const u = (e - tb) / P.back;
        if (u >= 1) return null;
        a = P.aB + wrap(P.aH - P.aB) * sm(u);
        r = P.rB + (P.dH - P.rB) * sm(Math.max(0, u * 1.4 - 0.4));
        l = P.lB + (M.goalLift - P.lB) * sm(u);
      }
      out[0] = foc.x + Math.sin(a) * r; out[1] = foc.z + Math.cos(a) * r; out[2] = l;
      return out;
    }
    // a shot at the boss from wherever the bot is on its run (the typed words fire their own as well)
    function pathShot(k) {
      if (!bot || !o.fx || (o.quiet && o.quiet())) return;
      bot.attack(Math.min(2, Math.max(0, tier - 1)));
      const from = bot.muzzle(new V()), jit = new V(rnd(-1.2, 1.2), rnd(-0.8, 1.4), rnd(-1, 1));
      setTimeout(() => { if (o.fx) o.fx.shot(Math.max(1, Math.min(3, tier)), from, out => o.target(out, k).add(jit), at => K.fx.burst(at, 12, '#7ff0ff', { speed: 7, g: 4, life: 0.4, size: 0.26 }), { color: '#3ee6ff', flash: 0.5, dur: 0.22 }); }, 75);
    }
    const ringPath = [0, 0, 0];

    // ---------- the finisher's moves (sb-scene.js plays the script) ----------
    let bodyH = 2.3;
    // the blade of light (29 Nov 2026, Gid: "sword hilt looks like its on top? also maybe side of the body right side
    // instead of head? i also cant see it as clearly"): a gauntlet on the bot's right side grips the hilt and the blade
    // points out and forward from it. A white-hot core, a cyan glow round it and a soft glow ribbon that always faces
    // the camera give it a clear silhouette on any background; a swing leaves a ribbon of light along its arc.
    // Its local frame: +y runs from the grip up the blade, the grip at the origin.
    const BL = 6.2;
    const blade = (() => {
      const g = new THREE.Group(); g.visible = false;
      const coreM = own(new THREE.MeshBasicMaterial({ color: C('#f4fdff', 2.0), toneMapped: false }));
      const glowM = own(new THREE.MeshBasicMaterial({ color: C('#3ee6ff', 1.3), transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      const innerM = own(new THREE.MeshBasicMaterial({ color: C('#7ff0ff', 1.6), transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      const metal = own(new THREE.MeshStandardMaterial({ color: '#202a34', metalness: 0.85, roughness: 0.32, emissive: C('#3ee6ff'), emissiveIntensity: 0.25 }));
      const dark = own(new THREE.MeshStandardMaterial({ color: '#10161c', metalness: 0.6, roughness: 0.55 }));
      const lit = own(new THREE.MeshBasicMaterial({ color: C('#7ff0ff', 2.4), toneMapped: false }));
      const len = new THREE.Group(); len.position.y = 0.62;
      // the blade (30 Nov 2026, Gid: "more detailed"): a flat six-sided white core tapering to the point, an inner cyan
      // layer and a soft outer sheath round it, a bright line down each edge and glowing marks down the middle of the flat
      const flat = (r0, r1, h, seg, z) => own(new THREE.CylinderGeometry(r1, r0, h, seg).scale(1, 1, z).translate(0, h / 2, 0));
      const core = new THREE.Mesh(flat(0.09, 0.05, BL, 6, 0.35), coreM);
      const inner = new THREE.Mesh(flat(0.17, 0.1, BL + 0.05, 8, 0.45), innerM);
      const sheath = new THREE.Mesh(flat(0.3, 0.2, BL + 0.15, 10, 0.5), glowM);
      const tip = new THREE.Mesh(own(new THREE.ConeGeometry(0.13, 0.95, 6).scale(1, 1, 0.35).translate(0, BL + 0.47, 0)), coreM);
      const tipGlow = new THREE.Mesh(own(new THREE.ConeGeometry(0.26, 1.2, 8).scale(1, 1, 0.5).translate(0, BL + 0.55, 0)), glowM);
      const edges = [-1, 1].map(sd => { const e = new THREE.Mesh(own(new THREE.BoxGeometry(0.022, BL * 0.96, 0.03).translate(0, BL * 0.48, 0)), coreM); e.position.x = sd * 0.135; e.rotation.z = -sd * 0.006; return e; });
      const runes = new THREE.Group();
      for (let i = 0; i < 9; i++) for (const sd of [-1, 1]) { const m = new THREE.Mesh(own(new THREE.BoxGeometry(i % 3 === 1 ? 0.09 : 0.05, 0.2, 0.02)), lit); m.position.set(0, 0.55 + i * 0.6, sd * 0.07); runes.add(m); }
      sheath.renderOrder = 6; inner.renderOrder = 6; tipGlow.renderOrder = 6;
      len.add(core, inner, sheath, tip, tipGlow, ...edges, runes);
      // the hilt: a wrapped grip, a swept guard with an emitter at each prong, a spiked pommel; the gauntlet's fist round
      // the grip with plated fingers over it, a lit knuckle line and a ring at its wrist
      const grip = new THREE.Mesh(own(new THREE.CylinderGeometry(0.1, 0.11, 0.95, 10)), dark);
      const wraps = [-0.32, -0.12, 0.08, 0.28].map(y => { const w = new THREE.Mesh(own(new THREE.TorusGeometry(0.112, 0.022, 4, 14)), metal); w.rotation.x = Math.PI / 2; w.position.y = y; return w; });
      const guard = new THREE.Mesh(own(new THREE.BoxGeometry(0.5, 0.16, 0.28).translate(0, 0.52, 0)), metal);
      const prongs = [-1, 1].map(sd => { const m = new THREE.Mesh(own(new THREE.BoxGeometry(0.42, 0.1, 0.2).translate(sd * 0.21, 0, 0)), metal); m.position.set(sd * 0.22, 0.55, 0); m.rotation.z = sd * 0.45; return m; });
      const emA = new THREE.Mesh(own(new THREE.BoxGeometry(0.12, 0.18, 0.24)), lit); emA.position.set(0.56, 0.75, 0); emA.rotation.z = 0.45;
      const emB = emA.clone(); emB.position.x = -0.56; emB.rotation.z = -0.45;
      const collar = new THREE.Mesh(own(new THREE.CylinderGeometry(0.16, 0.12, 0.14, 8)), lit); collar.position.y = 0.66;
      const pommel = new THREE.Mesh(own(new THREE.OctahedronGeometry(0.17, 0)), lit); pommel.position.y = -0.58; pommel.scale.set(1, 1.5, 1);
      const fist = new THREE.Mesh(own(new THREE.BoxGeometry(0.46, 0.42, 0.44)), metal); fist.position.set(0, -0.05, -0.04);
      const fingers = [0.13, -0.02, -0.17].map(y => { const f = new THREE.Mesh(own(new THREE.BoxGeometry(0.42, 0.12, 0.16)), metal); f.position.set(0, y, 0.23); return f; });
      const knuckle = new THREE.Mesh(own(new THREE.BoxGeometry(0.46, 0.05, 0.05)), lit); knuckle.position.set(0, 0.2, 0.31);
      const wrist = new THREE.Mesh(own(new THREE.TorusGeometry(0.27, 0.045, 6, 20)), lit); wrist.position.set(0, -0.05, -0.3); wrist.rotation.x = 0;
      const hand = new THREE.Group(); hand.add(fist, ...fingers, knuckle, wrist);
      g.add(len, grip, ...wraps, guard, ...prongs, emA, emB, collar, pommel, hand);
      // the glow ribbon: a soft band along the blade turned to the camera every frame (scene root, world space)
      const cv = document.createElement('canvas'); cv.width = 64; cv.height = 8;
      { const c2 = cv.getContext('2d'), gr = c2.createLinearGradient(0, 0, 64, 0); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.3, 'rgba(255,255,255,.28)'); gr.addColorStop(0.46, 'rgba(255,255,255,1)'); gr.addColorStop(0.54, 'rgba(255,255,255,1)'); gr.addColorStop(0.7, 'rgba(255,255,255,.28)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); c2.fillStyle = gr; c2.fillRect(0, 0, 64, 8); }
      const ribM = own(new THREE.MeshBasicMaterial({ map: own(new THREE.CanvasTexture(cv)), color: C('#5feaff', 1.0), transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false }));
      const rib = new THREE.Mesh(own(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0)), ribM); rib.visible = false; rib.renderOrder = 7; rib.frustumCulled = false;
      // the swing's trail (stage 2, 30 Nov 2026, Gid: the trail was "only a thin bright line"): the area the blade sweeps,
      // from a quarter of the way up it to just past the point, N samples by five rows. A shader draws it as a slash: a
      // white-hot core along the point's path, a cyan glow round it, a soft blue edge toward the hilt; thick at the blade,
      // thinning to the point's line down the tail, and the tail breaking up into specks (sparks leave it too). It ages on
      // its own clock (bladeFrame), so slow motion never leaves it hanging as a sheet.
      const N = 40, R3 = 5, ROWS = [0.25, 0.5, 0.74, 0.93, 1.05], RV = [0, 0.3, 0.6, 0.86, 1];
      const tp = new Float32Array(N * R3 * 3), tu = new Float32Array(N * R3 * 2), idx = [];
      for (let i = 0; i < N - 1; i++) for (let r = 0; r < R3 - 1; r++) { const a2 = i * R3 + r, b2 = a2 + R3; idx.push(a2, a2 + 1, b2, a2 + 1, b2 + 1, b2); }
      const tg = own(new THREE.BufferGeometry());
      tg.setAttribute('position', new THREE.BufferAttribute(tp, 3)); tg.setAttribute('uv', new THREE.BufferAttribute(tu, 2)); tg.setIndex(idx);
      const trailM = own(new THREE.ShaderMaterial({
        uniforms: { uT: { value: 0 }, uK: { value: 1 } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform float uT; uniform float uK; varying vec2 vUv;
          float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float n21(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }
          void main(){
            float age = vUv.x, y = vUv.y;
            if (age >= 1.0) discard;
            // the crescent: the full width at the blade, narrowing to the point's path down the tail
            float inner = 0.8 * pow(age, 0.75);
            float body = smoothstep(inner, inner + 0.14, y) * (1.0 - smoothstep(0.9, 1.0, y));
            float core = exp(-pow((y - 0.87) / 0.035, 2.0)), glow = exp(-pow((y - 0.8) / 0.13, 2.0)), soft = smoothstep(inner, 0.85, y);
            float fade = pow(1.0 - age, 1.5);
            // the tail dissolves into specks
            float n = n21(vec2(age * 16.0 - uT * 3.0, y * 5.0)) * 0.6 + n21(vec2(age * 44.0 + uT, y * 14.0)) * 0.4;
            float keep = smoothstep(age * 1.3 - 0.3, age * 1.3 - 0.12, n);
            vec3 c = vec3(1.7, 1.75, 1.7) * core * (1.0 - 0.55 * age) + vec3(0.1, 0.62, 1.0) * glow * 0.8 + vec3(0.03, 0.14, 0.5) * soft * 0.28;
            gl_FragColor = vec4(c * body * fade * keep * uK, 1.0); }`,
        transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      }));
      const trailMesh = new THREE.Mesh(tg, trailM); trailMesh.visible = false; trailMesh.frustumCulled = false; trailMesh.renderOrder = 7;
      scene.add(g, rib, trailMesh);
      return { g, len, hand, glowM, innerM, coreM, rib, ribM, trail: { mesh: trailMesh, mat: trailM, geo: tg, tp, tu, N, R3, ROWS, RV, s: [] } };
    })();
    const tipW = new V();
    let bladeK = 0, bladeTo = 0, swing = 0;
    function finStart() {
      fin = { mv: null, yaw: M.yaw };
      path = null; chase = null; mode = 'fin'; weaveQ = null;
      // the finisher has the stage to itself (Gid, 30 Nov 2026: a viewer's item showed in the sword shot): the viewers'
      // bots and the items still on the floor go at once (the finisher opens on a cut), and the crowd stays away until
      // the victory pose
      for (const a of allies.slice()) drop1(a);
      for (const dp of drops.slice()) removeDrop(dp);
      // (1 Dec 2026, Gid: the circles round its face are "weirdly placed") the last word's sparks would sit in their slots round
      // the orb, in front of the face, for the whole finisher: drop them, and no new ones while the script has the bot
      if (bot) bot.clear();
      if (bot) { bot.group.rotation.order = 'YXZ'; bot.group.rotation.x = 0; bot.group.position.set(M.p.x, Math.max(-1.2, M.lift), M.p.z); bot.group.updateMatrixWorld(true); bodyH = bodyAt(v3).y - M.lift; }
    }
    function finMove(sp) {
      if (!fin) finStart();
      const mv = { ...sp, t0: t, len: sp.len || 0.6, from: new V(M.p.x, M.lift, M.p.z), done: false, hit: false, frames: 0 };
      const to = sp.to ? sp.to.clone() : null;
      if (to) { mv.to = to; mv.toL = to.y - bodyH; }
      if (sp.end) { mv.end = sp.end.clone(); mv.endL = sp.end.y - bodyH; }
      fin.mv = mv;
      const m = sp.move;
      if (!bot) return;
      if (m === 'blast') { bot.move('charge', { len: mv.len * 0.62 }); if (o.sfx) o.sfx('finCharge', mv.len * 0.62); }
      if (m === 'blade') { bladeTo = 1; bot.move('charge', { len: mv.len }); if (o.sfx) o.sfx('bladeOn'); }
      if (m === 'dash' || m === 'tackle' || m === 'behind') { if (o.sfx) o.sfx('whoosh', 1.6); }
      if (m === 'tackle') bot.move('spin', { len: mv.len * 0.9 });
      // a slash with swing (the Hydra's stroke) runs on from wherever the blade was and draws the bot's blade; a plain
      // slash (the Compiler's cuts, with its own cursor sword) moves the bot only, from the guard
      if (m === 'slash') { bot.move('slash', { len: Math.max(0.5, mv.len), side: sp.side || 1 }); if (sp.swing) { mv.s0 = swing; bladeTo = 1; } else swing = 0; }
      if (m === 'ready') { mv.s0 = swing; bladeTo = 1; }
      if (m === 'victory' || sp.sheath) { bladeTo = 0; }
      if (m === 'crouch') bot.move('duck', { len: mv.len + 0.1 });
      if (m === 'strike') { if (o.sfx) o.sfx('whoosh', 1.6); }
      if (m === 'ride') { bot.move('pass', { len: mv.len }); mv.s0 = swing; bladeTo = 1; }
      if (m === 'plunge') { mv.s0 = swing; bladeTo = 1; }
      // (1 Dec 2026) the Leviathan's finisher moves: evade, hop, kick, leap, stab, drag, flip, flick, hold
      fin.pitch = 0; if (!sp.keepBlade) fin.bp = null;
      if (sp.look) mv.look = typeof sp.look === 'function' ? sp.look(new V()) : sp.look.clone();
      mv.up = !!sp.up;
      if (m === 'evade') { bot.dodge(sp.side || 1); if (o.sfx) o.sfx('whoosh', 1.3); }
      if (m === 'hop') { bot.move('leap', { len: mv.len }); if (o.sfx) o.sfx('whoosh', 1.1); }
      // a spinning kick: the body whirls into it (the slam's own rise would lift it off the target)
      if (m === 'kick') { mv.spun = false; if (o.sfx) o.sfx('whoosh', 1.5); }
      if (m === 'leap') { bot.move('leap', { len: mv.len * 0.8 }); bladeTo = sp.blade ?? bladeTo; if (o.sfx) o.sfx('whoosh', 1.2); }
      if (m === 'stab' || m === 'drag' || m === 'flip' || m === 'flick' || m === 'hold') { bladeTo = 1; fin.bp = { hand: [0, 0, 0], dir: [0, 0, 1], k: 1 }; }
      if (m === 'drag') bot.move('pass', { len: mv.len });
      if (m === 'flip' && o.sfx) o.sfx('whoosh', 1.4);
    }
    const lerp3 = (a, b, u, out) => out.set(a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u, a.z + (b.z - a.z) * u);
    const fp = new V(), fq = new V(), fr = new V();
    // a stroke in a given plane (1 Dec 2026, Gid: "the slice motion is horizontal while the cut effect is oblique"): the
    // slash's plane() gives { a, b }: a the way the blade points as it crosses to (in the plane, out from the bot), b the
    // way its point travels there (in the plane, at right angles to a). The bot stands on the plane, reach back from to
    // along a; the blade turns in the plane about the bot's middle from 110 degrees back (wound up against b) to 80 past,
    // fast, so the trail, the cut and the cut-in's slash all lie on the one line. u: 0 to 0.3 the quick wind-up as it closes
    // in, 0.3 to 0.5 the stroke (crossing to at about 0.41), 0.5 to 0.72 the follow-through held, then off to end
    const PL = { a: new V(), b: new V(), d: new V() };
    function swingInPlane(mv, u, F, at) {
      if (!mv.P) {
        const P = mv.plane(), R = bot ? bot.bot.body.getWorldScale(v2).x * 1.05 : 1.2;
        mv.P = { a: P.a.clone().normalize(), b: P.b.clone().normalize() };
        mv.S = mv.to.clone().addScaledVector(mv.P.a, -(1.15 * R + 0.62 + 0.55 * BL)); mv.S.y -= bodyH;
        mv.yaw0 = Math.atan2(mv.P.a.x, mv.P.a.z);
      }
      const S = mv.S, T0 = 110 * Math.PI / 180, T1 = -80 * Math.PI / 180;
      let th = T0, k = 1;
      if (u < 0.3) { const e = sm(u / 0.3); at(F.x + (S.x - F.x) * e, F.y + (S.y - F.y) * e, F.z + (S.z - F.z) * e); k = e; swing = mv.s0 + (0.16 - mv.s0) * e; if (Math.random() < 0.6) trail(1.4); }
      else if (u < 0.5) { const w = sm((u - 0.3) / 0.2); th = T0 + (T1 - T0) * w; at(S.x, S.y, S.z); swing = 0.16 + 0.84 * w; }
      else if (u < 0.72) { th = T1; at(S.x, S.y, S.z); swing = 1; }
      else { th = T1; const e = Math.pow((u - 0.72) / 0.28, 1.8); at(S.x + (mv.end.x - S.x) * e, S.y + (mv.endL - S.y) * e, S.z + (mv.end.z - S.z) * e); swing = 1; k = Math.max(0, 1 - e * 3); if (Math.random() < 0.8) trail(1.6); }
      // the blade: cos th along a, against b when th > 0 (wound up), with b past the crossing
      mv.bladeDir = (mv.bladeDir || new V()).copy(mv.P.a).multiplyScalar(Math.cos(th)).addScaledVector(mv.P.b, -Math.sin(th)).normalize();
      mv.bladeK = k;
      // the body turns with the stroke: into the wind-up, through the cut
      mv.twist = -0.35 * th / (Math.PI / 2);
    }
    // the finisher's frame: sets M.p, M.lift and the yaw from the move playing
    function finFrame(dt) {
      const mv = fin.mv;
      let face = 'boss';
      // (30 Nov 2026) a held frame for storyboard stills: B.finPose(o)
      if (fin.still) { const S = fin.still; M.p.x = S.p[0]; M.p.z = S.p[2]; M.lift = S.p[1] - bodyH; M.v.set(0, 0, 0); swing = S.swing ?? swing; return 'fixed'; }
      if (!mv) { M.lift += Math.sin(t * 2) * 0.004; return face; }
      const u = clamp((t - mv.t0) / mv.len, 0, 1), m = mv.move;
      const F = mv.from, at = (x, l, z) => { M.v.set((x - M.p.x) / Math.max(dt, 1e-3), 0, (z - M.p.z) / Math.max(dt, 1e-3)); M.p.x = x; M.p.z = z; M.lift = l; };
      if (m === 'dash' || m === 'strike') {
        // to a point short of the target, on the side it comes from, with a hop in the middle
        fq.copy(mv.to).sub(fr.set(F.x, mv.toL + bodyH, F.z)); const L = fq.length() || 1;
        const stand = mv.stand != null ? mv.stand : 3.6, k = Math.max(0, L - stand) / L;
        const e = m === 'strike' ? sm(Math.min(1, u / 0.6)) : mv.snap ? 1 - Math.pow(1 - u, 3) : sm(u);   // snap: an explosive launch
        at(F.x + fq.x * k * e, F.y + (mv.toL - F.y) * e + Math.sin(e * Math.PI) * 1.2, F.z + fq.z * k * e);
        if (u < 0.95 && Math.random() < 0.7) trail(1);
        if (m === 'strike' && u >= 0.6 && !mv.hit) { mv.hit = true; bot && bot.attack(3); if (o.fx) o.fx.shot(4, bot ? bot.muzzle(new V()) : bodyAt(new V()), out => out.copy(mv.to), () => {}, { color: '#bff6ff', flash: 1, dur: 0.16 }); }
        face = m === 'dash' && u < 0.8 ? 'travel' : 'to';
      } else if (m === 'blast') {
        // mv.track(out) keeps the aim on a target that moves (a head swaying); mv.beam.travel: the beam's head takes that
        // many seconds to reach it, and the impact lands when it does (1 Dec 2026, Gid: the beam missed the head and it
        // was over too fast to follow)
        if (mv.track && !mv.landed) mv.track(mv.to);
        at(F.x + Math.sin(t * 30) * 0.03 * u, F.y + 0.4 * sm(u), F.z);
        if (u < 0.62 && Math.random() < 0.8) K.fx.suck(bot ? bot.muzzle(fr) : bodyAt(fr), 3.2, 3, '#bff6ff', 0.35, 0.24);
        if (u >= 0.62 && !mv.hit) {
          mv.hit = true; faceVecs(M.yaw);
          const from = bot ? bot.muzzle(new V()) : bodyAt(new V());
          // mv.beam { w, k } scales the beam's width and its impact (the Hydra's is thin and dim enough to see the head)
          const bw = mv.beam ? mv.beam.w : 1, tr = mv.beam && mv.beam.travel ? mv.beam.travel : 0;
          const follow = tr ? (f2, t2) => { if (bot) bot.muzzle(f2); if (mv.track && !mv.landed) mv.track(t2); else t2.copy(mv.to); } : null;
          K.fx.beam(from, mv.to, '#bff6ff', 0.9 * bw, 0.5 + tr, { grow: tr || 0.05, follow });
          K.fx.beam(from, mv.to, '#3ee6ff', 1.8 * bw, 0.42 + tr, { grow: tr || 0.05, follow });
          bot && bot.attack(3);
          jink(-fwd.x * (tr ? 1.2 : 3), -fwd.z * (tr ? 1.2 : 3), 0.5);
          mv.landAt = t + tr;
        }
        if (mv.landAt != null && t >= mv.landAt && !mv.landed) {
          mv.landed = true;
          const bk = mv.beam ? mv.beam.k : 1;
          K.fx.burst(mv.to, Math.round(55 * bk), '#bff6ff', { speed: 16, g: 6, life: 0.8, size: 0.3 });
          if (!mv.beam || mv.beam.ring !== false) K.fx.shock(mv.to, C('#3ee6ff'), 0.5, 5, 0.45, { flat: false, face: cam.p, k: bk });
          K.fx.light(mv.to, '#9feaff', 50 * bk, 8);
        }
        face = 'to';
      } else if (m === 'tackle') {
        // accelerates in, rams, bounces off
        fq.copy(mv.to).sub(fr.set(F.x, mv.toL + bodyH, F.z));
        if (u < 0.7) { const e = Math.pow(u / 0.7, 2.2); at(F.x + fq.x * e * 0.94, F.y + (mv.toL - F.y) * e, F.z + fq.z * e * 0.94); if (Math.random() < 0.8) trail(1.4); }
        else {
          if (!mv.hit) {
            mv.hit = true;
            K.fx.burst(mv.to, 70, '#ffe7a8', { speed: 14, g: 8, life: 0.7, size: 0.36 });
            K.fx.burst(mv.to, 30, '#ffffff', { speed: 20, g: 4, life: 0.3, size: 0.26 });
            K.fx.shock(mv.to, C('#ffd88a'), 0.5, 7, 0.5, { flat: false, face: cam.p });
            K.fx.light(mv.to, '#ffd88a', 70, 6);
          }
          const e = 1 - Math.pow(1 - (u - 0.7) / 0.3, 3);
          at(F.x + fq.x * (0.94 - 0.35 * e), F.y + (mv.toL - F.y) + 1.4 * e, F.z + fq.z * (0.94 - 0.35 * e));
        }
        face = 'to';
      } else if (m === 'blade') {
        at(F.x, F.y + 0.3 * sm(u) + Math.sin(t * 3) * 0.05, F.z);
        face = mv.to ? 'to' : 'boss';
      } else if (m === 'slash' && mv.swing) {
        // a sword stroke you can read (1 Dec 2026, Gid: "I did not notice any slashing motion. It looked like it flew past
        // the neck only"): it closes in with the blade still drawn back over its right shoulder, stops where the middle of
        // the blade will cross to, and swings in place, the body turning against the wind-up through the cut, the blade
        // crossing to at u 0.4. It holds the follow-through low on its left, then flies off to end
        if (!mv.S) {
          const R = bot ? bot.bot.body.getWorldScale(v2).x * 1.05 : 1.2;
          mv.D = new V(mv.to.x - F.x, 0, mv.to.z - F.z).normalize(); mv.yaw0 = Math.atan2(mv.D.x, mv.D.z);
          // at the middle of the stroke the blade points straight ahead from the hand (KEYS 0.4): stand so its middle is on to
          mv.S = mv.to.clone().addScaledVector(mv.D, -(1.15 * R + 0.62 + 0.55 * BL)).addScaledVector(v3.set(-mv.D.z, 0, mv.D.x), -0.45 * R);
          mv.S.y = mv.to.y - 0.1 * R - bodyH; mv.out = 0;
        }
        const S = mv.S;
        if (mv.plane && !mv.P && !mv.plane()) mv.plane = null;
        if (mv.plane) { swingInPlane(mv, u, F, at); face = u < 0.72 ? 'swing' : 'travel'; }
        else if (u < 0.28) { const e = sm(u / 0.28); at(F.x + (S.x - F.x) * e, F.y + (S.y - F.y) * e, F.z + (S.z - F.z) * e); swing = mv.s0 + (0.16 - mv.s0) * e; if (Math.random() < 0.6) trail(1.4); }
        else if (u < 0.62) { const w = (u - 0.28) / 0.34; at(S.x + mv.D.x * 0.5 * w, S.y - 0.3 * Math.sin(w * Math.PI), S.z + mv.D.z * 0.5 * w); swing = 0.16 + 0.84 * sm(w); }
        else if (u < 0.74) { at(S.x + mv.D.x * 0.5, S.y, S.z + mv.D.z * 0.5); swing = 1; }
        else { const e = Math.pow((u - 0.74) / 0.26, 1.8); fp.set(S.x + mv.D.x * 0.5, S.y, S.z + mv.D.z * 0.5); at(fp.x + (mv.end.x - fp.x) * e, fp.y + (mv.endL - fp.y) * e, fp.z + (mv.end.z - fp.z) * e); swing = 1; if (Math.random() < 0.8) trail(1.6); }
        // the body turns right into the wind-up and swings left through the cut (decreasing yaw turns it right)
        if (!mv.plane) { mv.twist = swing < 0.4 ? -0.6 * (0.4 - swing) / 0.24 : 0.8 * Math.min(1, (swing - 0.4) / 0.6); face = u < 0.74 ? 'swing' : 'travel'; }
      } else if (m === 'slash') {
        // a curve from where it is, by the cut, out to the far side
        // (the plain slash is the Compiler's, kept as in its approved v10: the curve's middle control point is to itself)
        const e = Math.pow(u, 0.75), a = 1 - e;
        fp.set(F.x, F.y + bodyH, F.z);
        fq.set(a * a * fp.x + 2 * a * e * mv.to.x + e * e * mv.end.x, a * a * fp.y + 2 * a * e * mv.to.y + e * e * mv.end.y, a * a * fp.z + 2 * a * e * mv.to.z + e * e * mv.end.z);
        at(fq.x, fq.y - bodyH, fq.z);
        swing = sm(u);
        for (let i = 0; i < 3; i++) trail(2.2);
        face = 'travel';
      } else if (m === 'ready') {
        // the wind-up: the blade drawn back over the right shoulder, the bot sinking into it
        at(F.x, F.y - 0.25 * sm(u), F.z);
        swing = mv.s0 + (0.18 - mv.s0) * sm(u);
        // a glint runs to the point as the wind-up tops out: the beat before the cut
        if (u >= 0.78 && !mv.hit) { mv.hit = true; K.fx.spark(tipW, v2.set(0, 0, 0), C('#ffffff', 3), { size: 1.9, end: 0.2, life: 0.4, drag: 0 }); K.fx.spark(tipW, v2.set(0, 0, 0), C('#7ff0ff', 2), { size: 3.2, end: 0.5, life: 0.5, drag: 0 }); }
        face = mv.to ? 'to' : 'boss';
      } else if (m === 'behind' || m === 'land') {
        const e = 1 - Math.pow(1 - u, 3);
        lerp3(fr.set(F.x, F.y, F.z), fq.set(mv.to.x, mv.toL, mv.to.z), e, fp);
        at(fp.x, fp.y + (m === 'behind' ? Math.sin(e * Math.PI) * 0.8 : 0), fp.z);
        if (u >= 0.98 && !mv.hit) { mv.hit = true; K.fx.burst(v3.set(M.p.x, 0.3, M.p.z), 34, '#9fdcff', { speed: 6, up: 2, g: 8, life: 0.7, size: 0.32, floor: 0.1 }); K.fx.shock(v3.set(M.p.x, 0.12, M.p.z), C('#9fdcff'), 0.4, 4.5, 0.5); }
        face = 'away';
      } else if (m === 'turn') {
        at(F.x, F.y + Math.sin(u * Math.PI) * 0.3, F.z);
        face = 'turn';
      } else if (m === 'victory') {
        const e = sm(Math.min(1, u / 0.6));
        at(F.x + (mv.to.x - F.x) * e, F.y + (mv.toL - F.y) * e, F.z + (mv.to.z - F.z) * e);
        if (u >= 0.6 && !mv.hit) { mv.hit = true; if (!mv.still) { bot && bot.victory(); allies.forEach(a => a.f.victory()); } }
        face = 'cam';
      } else if (m === 'crouch') {
        // the wind-up before a jump: down and held there, a squash of anticipation
        at(F.x, F.y - 0.55 * sm(Math.min(1, u / 0.3)), F.z);
      } else if (m === 'push') {
        // a push to a point, no hop (the Compiler's push up the beam)
        const e = mv.accel ? 0.3 * u + 0.7 * u * u * u : sm(u);   // accel: steady at first, faster and faster to the end
        lerp3(fr.set(F.x, F.y, F.z), fq.set(mv.to.x, mv.toL, mv.to.z), e, fp); at(fp.x, fp.y, fp.z);
        face = 'to';
      } else if (m === 'rise') {
        at(F.x, F.y + 3 * sm(u), F.z);
      } else if (m === 'ride' && mv.path) {
        // (the Leviathan's finisher) along a path the boss gives, mv.path(u, out) a world point for the bot's middle:
        // the run down its spine
        mv.path(u, fq); at(fq.x, fq.y - bodyH, fq.z);
        // the blade held out and forward from its right side, low along the back as it runs
        swing = mv.s0 + (0 - mv.s0) * sm(u / 0.15);
        for (let i = 0; i < 2; i++) trail(1.6);
        face = 'travel';
      } else if (m === 'plunge') {
        // (the Leviathan's finisher) drives down into to, the blade coming over its right shoulder and down in front
        const e = Math.pow(u, 2.4);
        at(F.x + (mv.to.x - F.x) * e, F.y + (mv.toL - F.y) * e, F.z + (mv.to.z - F.z) * e);
        swing = u < 0.35 ? mv.s0 + (0.18 - mv.s0) * sm(u / 0.35) : 0.18 + 0.44 * sm((u - 0.35) / 0.65); trail(1.8);
        face = 'to';
      } else if (m === 'evade') {
        // a roll aside, out of the jaws' way
        const e = 1 - Math.pow(1 - u, 2.5);
        at(F.x + (mv.to.x - F.x) * e, F.y + (mv.toL - F.y) * e + Math.sin(e * Math.PI) * 0.5, F.z + (mv.to.z - F.z) * e);
        face = mv.look ? 'look' : 'boss';
      } else if (m === 'hop') {
        // up and over whatever sweeps under it, tucked at the top
        const h = mv.peak ?? 3.6, e = Math.sin(Math.PI * Math.min(1, u * 1.05));
        at(F.x + (mv.to ? (mv.to.x - F.x) * sm(u) : 0), F.y + h * e + (mv.to ? (mv.toL - F.y) * sm(u) : 0), F.z + (mv.to ? (mv.to.z - F.z) * sm(u) : 0));
        face = mv.look ? 'look' : 'boss';
      } else if (m === 'kick') {
        // a coil back, then a drive into the target with the whole body, contact, and a bounce off it
        fq.copy(mv.to).sub(fr.set(F.x, mv.toL + bodyH, F.z));
        if (u < 0.22) { const e = sm(u / 0.22); at(F.x - fq.x * 0.08 * e, F.y + 0.5 * e, F.z - fq.z * 0.08 * e); }
        else if (u < 0.5) { if (!mv.spun) { mv.spun = true; bot && bot.move('spin', { len: mv.len * 0.5 }); } const e = Math.pow((u - 0.22) / 0.28, 1.8); at(F.x + fq.x * (-0.08 + 1.0 * e), F.y + 0.5 + (mv.toL - F.y - 0.5) * e, F.z + fq.z * (-0.08 + 1.0 * e)); trail(1.4); }
        else {
          if (!mv.hit) { mv.hit = true; K.fx.burst(mv.to, 46, '#ffd88a', { speed: 13, g: 8, life: 0.55, size: 0.3 }); K.fx.shock(mv.to, C('#ffb85a'), 0.5, 5, 0.4, { flat: false, face: cam.p, w: 0.15 }); K.fx.light(mv.to, '#ffb85a', 35, 6); if (o.sfx) o.sfx('finTackle'); if (o.onHit) o.onHit('kick'); }
          const e = 1 - Math.pow(1 - (u - 0.5) / 0.5, 3);
          at(F.x + fq.x * (0.92 - 0.45 * e), F.y + (mv.toL - F.y) + 2.2 * Math.sin(e * Math.PI * 0.8), F.z + fq.z * (0.92 - 0.45 * e));
        }
        face = 'to';
      } else if (m === 'leap') {
        // an arc to a point, landing with its weight: a squash and a puff where it lands
        const e = sm(u), h = mv.peak ?? 4;
        at(F.x + (mv.to.x - F.x) * e, F.y + (mv.toL - F.y) * e + h * Math.sin(Math.PI * u), F.z + (mv.to.z - F.z) * e);
        if (u >= 0.98 && !mv.hit) { mv.hit = true; bot && bot.move('duck', { len: 0.35 }); K.fx.burst(v3.set(M.p.x, M.lift + bodyH - 1, M.p.z), 18, '#3ee6ff', { speed: 5, up: 2, g: 8, life: 0.5, size: 0.25 }); if (o.sfx) o.sfx('levClang'); }
        face = mv.look ? 'look' : 'to';
      } else if (m === 'stab') {
        // the wind-up: it rises with the blade raised over its right shoulder, point down; then drives it down into to with
        // its whole body pitching into the blow, and holds there, crouched over it, the blade buried
        const P = fin.bp;
        if (u < 0.45) { const e = sm(u / 0.45); at(F.x + (mv.to.x - F.x) * 0.3 * e, F.y + 1.6 * e, F.z + (mv.to.z - F.z) * 0.3 * e);
          bpK(P, [0.1, 0.9, 0.5], [0.8, 0.35, 0.45], [-0.15, 0.75, 1.45], [0.35, 0.1, -1], e); fin.pitch = -0.35 * e; }
        else if (u < 0.6) { const e = Math.pow((u - 0.45) / 0.15, 2); at(F.x + (mv.to.x - F.x) * (0.3 + 0.7 * e), F.y + 1.6 + (mv.toL - F.y - 1.6) * e, F.z + (mv.to.z - F.z) * (0.3 + 0.7 * e));
          bpK(P, [-0.15, 0.75, 1.45], [0.35, 0.1, -1], [0.75, 0.65, -0.7], [0.15, 0.05, -1], e); fin.pitch = -0.35 + 0.85 * e; trail(1.6); }
        else { if (!mv.hit) { mv.hit = true; if (o.onHit) o.onHit('stab'); }
          const e = sm((u - 0.6) / 0.4); at(mv.to.x, mv.toL - 0.1 * e, mv.to.z); bpK(P, [0.75, 0.65, -0.7], [0.15, 0.05, -1], [0.75, 0.65, -0.75], [0.15, 0.05, -1], 1); fin.pitch = 0.5 - 0.15 * e; }
        face = mv.look ? 'look' : 'boss';
      } else if (m === 'drag' && mv.path) {
        // the run to the tail with the blade dragged behind it through the back, low and at its right side
        mv.path(u, fq); at(fq.x, fq.y - bodyH, fq.z);
        // up: the blade held raised and back off its right side, clear of the body (a run, not yet a cut)
        if (mv.up) { bpK(fin.bp, [-0.15, 1.15, 0.45], [-0.55, 0.3, 0.78], [-0.15, 1.15, 0.45], [-0.55, 0.3, 0.78], 1); fin.pitch = 0.22; }
        else { bpK(fin.bp, [-0.35, 1.15, -0.2], [-0.7, 0.25, -0.65], [-0.35, 1.15, -0.2], [-0.7, 0.25, -0.65], 1); fin.pitch = 0.32; }
        trail(1.2);
        face = 'travel';
      } else if (m === 'flip') {
        // pulls the blade free and backflips off: a high arc, one full turn backwards, landing facing the camera
        const e = sm(u), h = mv.peak ?? 6;
        at(F.x + (mv.to.x - F.x) * e, F.y + (mv.toL - F.y) * e + h * Math.sin(Math.PI * u), F.z + (mv.to.z - F.z) * e);
        fin.pitch = -Math.PI * 2 * sm(clamp((u - 0.08) / 0.8, 0, 1));
        bpK(fin.bp, [0.2, 1.2, 0.2], [-0.2, 0.4, 0.9], [0.3, 1.25, -0.2], [0.35, 0.45, -0.8], sm(u));
        if (u > 0.1 && u < 0.9) trail(1.3);
        if (u >= 0.98 && !mv.hit) { mv.hit = true; bot && bot.move('duck', { len: 0.45 }); K.fx.burst(v3.set(M.p.x, 0.3, M.p.z), 22, '#3ee6ff', { speed: 6, up: 2, g: 9, life: 0.6, size: 0.25, floor: 0.1 }); K.fx.shock(v3.set(M.p.x, 0.12, M.p.z), C('#3ee6ff', 0.7), 0.4, 4, 0.45, { w: 0.12 }); if (o.sfx) o.sfx('finImpact'); if (o.onHit) o.onHit('land'); }
        face = 'cam';
      } else if (m === 'flick') {
        // the flick: the blade swung across the body to the left, then snapped out to the right and held; the drops fly
        // off its edge at the snap
        at(F.x, F.y + 0.25 * sm(u), F.z);
        const P = fin.bp;
        if (u < 0.4) bpK(P, [0.3, 1.25, -0.2], [0.35, 0.45, -0.8], [0.7, -0.4, 0.35], [0.45, -0.8, 0.4], sm(u / 0.4));
        else if (u < 0.55) bpK(P, [0.7, -0.4, 0.35], [0.45, -0.8, 0.4], [0.35, 1.35, -0.1], [0.2, 0.9, -0.4], sm((u - 0.4) / 0.15));
        else bpK(P, [0.35, 1.35, -0.1], [0.2, 0.9, -0.4], [0.3, 1.25, -0.35], [0.3, 0.45, -0.85], sm((u - 0.55) / 0.45));
        if (u > 0.4 && u < 0.6) trail(0.8);
        if (u >= 0.5 && !mv.hit) { mv.hit = true; if (o.onHit) o.onHit('flick'); }
        face = 'cam';
      } else if (m === 'hold') {
        // standing over it all, facing the camera, the blade low at its right side
        at(F.x, F.y + Math.sin(t * 1.6) * 0.06, F.z);
        bpK(fin.bp, [0.3, 1.25, -0.35], [0.3, 0.45, -0.85], [0.3, 1.25, -0.35], [0.3, 0.45, -0.85], 1);
        face = 'cam';
      }
      // a move can say which way the bot ends up facing (face: 'cam', turned yawOff off the camera, for a pose)
      return mv.face || face;
    }
    // the blade's own pose between two keys (hand and direction in the bot's frame: forward, right, up)
    function bpK(P, h0, d0, h1, d1, e) { for (let i = 0; i < 3; i++) { P.hand[i] = h0[i] + (h1[i] - h0[i]) * e; P.dir[i] = d0[i] + (d1[i] - d0[i]) * e; } P.k = 1; }
    // a streak of light left behind the bot as it flies
    function trail(k) { bodyAt(v3); K.fx.spark(v3.add(v2.set(rnd(-0.5, 0.5), rnd(-0.5, 0.5), rnd(-0.5, 0.5))), v2.set(0, 0, 0), C('#7ff0ff', 1.2 * k), { size: 0.3 * k, end: 0.02, life: 0.35, drag: 0 }); }
    // the blade's pose in the bot's frame (f forward, r its right, u up), from the swing (0 guard, 1 the follow-through):
    // the guard holds it out and forward off the right side, tipped up; the slash winds it up over the right shoulder,
    // cuts down across the front from upper right to lower left, and holds the follow-through low on the left
    const KEYS = [
      // [swing, hand (f, r, u) in bot radii, blade direction (f, r, u)]
      [0.0, [0.35, 1.25, -0.15], [0.8, 0.35, 0.45]],
      [0.18, [-0.25, 1.2, 0.55], [-0.35, 0.45, 0.8]],
      [0.4, [1.15, 0.45, 0.1], [0.92, 0.05, -0.05]],
      [0.62, [0.6, -1.05, -0.4], [0.35, -0.75, -0.55]],
      [1.0, [0.55, -1.1, -0.45], [0.3, -0.75, -0.58]],
    ];
    const bq = new THREE.Quaternion(), bq2 = new THREE.Quaternion(), bU = new V(0, 1, 0), bD = new V(), bH = new V(), bT = new V(), bB = new V(), bW = new V();
    const keyVec = (k, out) => out.set(0, 0, 0).addScaledVector(fwd, k[0]).addScaledVector(right, k[1]).addScaledVector(bU, k[2]);
    let lastSwing = 0, swingAt = -9, trT = 0, trReal = 0;
    function bladeFrame(dt) {
      bladeK += (bladeTo - bladeK) * Math.min(1, dt * (bladeTo > bladeK ? 3.2 : 5));
      const on = bladeK > 0.02 && !!bot;
      blade.g.visible = blade.rib.visible = on;
      if (!on) { blade.trail.mesh.visible = false; blade.trail.s.length = 0; return; }
      faceVecs(M.yaw);
      // body world position and radius (the hand sits just off its shell)
      bodyAt(v3);
      const R = bot ? bot.bot.body.getWorldScale(v2).x * 1.05 : 1.2;
      // the swing between its keys: the hand on a smooth path, the blade turning on the shortest arc between key directions
      let i = 0; while (i < KEYS.length - 2 && swing > KEYS[i + 1][0]) i++;
      const A = KEYS[i], B2 = KEYS[i + 1], k = sm((swing - A[0]) / (B2[0] - A[0]));
      keyVec(A[1], bH); keyVec(B2[1], v2); bH.lerp(v2, k);
      // the hand swings round the body, never through it (between keys a straight lerp dipped into the shell)
      if (bH.length() < 1.15) bH.setLength(1.15);
      bH.multiplyScalar(R);
      keyVec(A[2], bD).normalize(); keyVec(B2[2], v2).normalize();
      bq.setFromUnitVectors(bU, bD); bq2.setFromUnitVectors(bU, v2); bq.slerp(bq2, k);
      // a stroke in a plane (swingInPlane) takes over the hand and the blade
      const pm = fin && fin.mv && fin.mv.bladeDir && fin.mv.move === 'slash' ? fin.mv : null;
      if (pm && pm.bladeK > 0) { v2.copy(pm.bladeDir).multiplyScalar(1.15 * R); bH.lerp(v2, pm.bladeK); bq2.setFromUnitVectors(bU, pm.bladeDir); bq.slerp(bq2, pm.bladeK); }
      // a pose of its own instead of the swing (fin.bp: { hand: [f, r, u], dir: [f, r, u], k }), and the bot's pitch in a flip
      if (fin && fin.bp && fin.bp.k > 0) { const P = fin.bp; keyVec(P.hand, v2).multiplyScalar(R); bH.lerp(v2, P.k); keyVec(P.dir, v2).normalize(); bq2.setFromUnitVectors(bU, v2); bq.slerp(bq2, P.k); }
      if (fin && fin.pitch) { bq2.setFromAxisAngle(v2.copy(right).negate(), fin.pitch); bH.applyQuaternion(bq2); bq.premultiply(bq2); }
      blade.g.position.copy(v3).add(bH);
      // roll the edge into the cut: the flat of the blade faces the bot's side, the edge leads the swing
      blade.g.quaternion.copy(bq);
      blade.hand.scale.setScalar(Math.min(1, bladeK * 2));
      const grow = sm(Math.max(0, bladeK * 1.25 - 0.25));
      blade.len.scale.set(1, Math.max(0.02, grow), 1);
      const strike = swing > 0.15 && swing < 0.7 ? 1 : 0;
      blade.glowM.opacity = (0.4 + Math.sin(t * 23) * 0.06 + strike * 0.25) * Math.min(1, grow * 1.5);
      blade.innerM.opacity = (0.65 + strike * 0.3) * Math.min(1, grow * 1.5);
      // the ribbon along the blade, turned to the camera
      bB.set(0, 0.62, 0).applyQuaternion(bq).add(blade.g.position);
      bT.set(0, 0.62 + BL * grow + 0.6, 0).applyQuaternion(bq).add(blade.g.position);
      bW.copy(bT).sub(bB); const Ln = bW.length(); bW.divideScalar(Ln || 1);
      const cp = o.camPos ? o.camPos() : v2.set(0, 5, 40);
      v2.copy(cp).sub(bB).normalize(); v1.crossVectors(bW, v2).normalize(); v2.crossVectors(v1, bW);
      // a band about as wide on screen near or far: close up it would smear over the frame
      const wid = (0.55 + strike * 0.25) * clamp(cp.distanceTo(bB) * 0.12, 0.6, 2.4);
      blade.rib.matrixAutoUpdate = false;
      blade.rib.matrix.makeBasis(v1.multiplyScalar(wid), bW.clone().multiplyScalar(Ln), v2).setPosition(bB);
      blade.rib.matrixWorldNeedsUpdate = true;
      // end on, the ribbon would smear over the frame: it fades as the blade points at the camera
      blade.ribM.opacity = (0.42 + strike * 0.2) * Math.min(1, grow * 1.5) * sm((1 - Math.abs(bW.dot(v2.copy(cp).sub(bB).normalize()))) * 2.5);
      // sparks shed along the edge, more while it grows in
      if (Math.random() < dt * (20 + 40 * (1 - grow)) * bladeK) { K.fx.spark(v1.copy(bB).lerp(bT, Math.random()), v2.set(rnd(-0.4, 0.4), rnd(0.2, 1.4), rnd(-0.4, 0.4)), C('#bff6ff', 1.6), { size: 0.2, end: 0.02, life: 0.45, drag: 1 }); }
      // the swing's trail: sampled while the blade moves, each sample the blade's line (hilt end bB, point bT) at that
      // moment; only the cut leaves one (swing past the wind-up), not drawing the blade back. Its clock holds still in a
      // hitstop or freeze frame, and in slow motion runs at no less than three quarters of real time, so the slash
      // holds in the cut-in and is gone half a second into the slow-motion hold (Gid: the "pale sheet")
      if (Math.abs(swing - lastSwing) > 1e-4) swingAt = t;
      lastSwing = swing;
      const rn = performance.now() / 1000, rd = trReal ? clamp(rn - trReal, 0, 0.1) : 0; trReal = rn;
      trT += dt > 0 ? Math.max(dt, rd * 0.75) : 0;
      const tr = blade.trail, now = trT, TL = 0.38;
      if (t - swingAt < 0.05 && grow > 0.5 && swing > 0.22) {
        const last = tr.s[0];
        if (!last || last.b.distanceToSquared(bT) > 1e-4) { tr.s.unshift({ a: bB.clone(), b: bT.clone(), t: now }); if (tr.s.length > tr.N) tr.s.pop(); }
      }
      while (tr.s.length && now - tr.s[tr.s.length - 1].t > TL) tr.s.pop();
      tr.mesh.visible = tr.s.length > 1;
      if (tr.mesh.visible) {
        tr.mat.uniforms.uT.value = now;
        for (let j = 0; j < tr.N; j++) {
          const s2 = tr.s[Math.min(j, tr.s.length - 1)], age = j < tr.s.length ? clamp((now - s2.t) / TL, 0, 1) : 1;
          for (let r = 0; r < tr.R3; r++) {
            const o = j * tr.R3 + r; v1.copy(s2.a).lerp(s2.b, tr.ROWS[r]);
            tr.tp[o * 3] = v1.x; tr.tp[o * 3 + 1] = v1.y; tr.tp[o * 3 + 2] = v1.z; tr.tu[o * 2] = age; tr.tu[o * 2 + 1] = tr.RV[r];
          }
        }
        tr.geo.attributes.position.needsUpdate = tr.geo.attributes.uv.needsUpdate = true;
        // the tail comes apart in sparks (about a hundred a second while the clock runs)
        for (let k = dt > 0 ? Math.round(rd * 180) : 0; k > 0; k--) {
          const s2 = tr.s[(Math.random() * tr.s.length) | 0], age = (now - s2.t) / TL;
          if (age < 0.3 || Math.random() > 0.55) continue;
          v1.copy(s2.a).lerp(s2.b, rnd(0.78, 0.98));
          K.fx.spark(v1, v2.set(rnd(-1, 1), rnd(-0.4, 1.2), rnd(-1, 1)), C(Math.random() < 0.4 ? '#ffffff' : '#7ff0ff', 1.8), { size: rnd(0.12, 0.24), end: 0.01, life: rnd(0.25, 0.5), drag: 1.5 });
        }
      }
      tipW.copy(bT);
    }

    // ---------- the power aura: a glow, a ring and embers that grow with the combo tier ----------
    const glowCv = document.createElement('canvas'); glowCv.width = glowCv.height = 64;
    { const c = glowCv.getContext('2d'), g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(255,255,255,.35)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); }
    const glowTex = own(new THREE.CanvasTexture(glowCv));
    const aura = new THREE.Sprite(own(new THREE.SpriteMaterial({ map: glowTex, color: C('#3ee6ff'), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0, fog: false })));
    aura.renderOrder = 5; scene.add(aura);
    const ringMat = own(new THREE.MeshBasicMaterial({ color: C('#3ee6ff', 2), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    const ringGeo = own(new THREE.TorusGeometry(1.75, 0.035, 6, 64));
    const rings = [0, 1].map(i => { const m = new THREE.Mesh(ringGeo, ringMat); m.visible = false; scene.add(m); return m; });
    let pow = 0, powTo = 0, flareAt = -9;
    // the bot's shell is read against the dark arena by the glow behind it (no extra light: one more light in every lit
    // material cost about a tenth of the frame in the software renderer)

    // ---------- drops: the item on the floor ----------
    const dropGeo = own(new THREE.CylinderGeometry(0.62, 0.62, 1.1, 6));
    const capGeo = own(new THREE.CylinderGeometry(0.72, 0.72, 0.16, 6));
    const beaconGeo = own(new THREE.CylinderGeometry(0.22, 0.9, 16, 12, 1, true).translate(0, 8, 0));
    const beaconMat = () => (new THREE.ShaderMaterial({
      uniforms: { uC: { value: new THREE.Color() }, uA: { value: 0 }, uT: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 uC; uniform float uA; uniform float uT; varying vec2 vUv; void main(){ float a = pow(1.0 - vUv.y, 2.2) * (0.6 + 0.4 * sin(vUv.y * 40.0 - uT * 9.0)); gl_FragColor = vec4(uC * a * uA, 1.0); }',
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    }));
    const drops = [];   // { n, item, name, at, spot: V3, g, core, beacon, t0, ms, got, label }
    function makeDrop(d) {
      const col = ITEM[d.id] || '#f2c230';
      const g = new THREE.Group();
      // per-drop materials are disposed with the drop (removeDrop), not kept to the end of the fight
      const core = new THREE.Mesh(dropGeo, new THREE.MeshStandardMaterial({ color: '#141a1f', emissive: C(col), emissiveIntensity: 1.4, metalness: 0.6, roughness: 0.3 }));
      const capM = new THREE.MeshBasicMaterial({ color: C(col, 2.2), toneMapped: false });
      const c1 = new THREE.Mesh(capGeo, capM), c2 = new THREE.Mesh(capGeo, capM); c1.position.y = 0.62; c2.position.y = -0.62;
      const halo = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: C(col, 2), transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      halo.rotation.x = Math.PI / 2; halo.scale.setScalar(0.75);
      const beacon = new THREE.Mesh(beaconGeo, beaconMat()); beacon.material.uniforms.uC.value.copy(C(col));
      g.add(core, c1, c2, halo);
      scene.add(g, beacon);
      return { g, core, halo, beacon, mats: [core.material, capM, halo.material, beacon.material] };
    }
    function spotFor(i) {
      for (let k = 0; k < SPOTS.length; k++) {
        const s = SPOTS[(i + k) % SPOTS.length].slice(), ln = o.lane && o.lane();
        if (ln) s[0] = clamp(s[0] * 0.4 + (ln[0] + ln[1]) / 2, ln[0] - 1.5, ln[1] + 1.5);
        if (Math.hypot(s[0] - M.p.x, s[1] - M.p.z) > 4.5) return new V(s[0], 0, s[1]);
      }
      return new V(SPOTS[i % SPOTS.length][0], 0, SPOTS[i % SPOTS.length][1]);
    }
    function removeDrop(dp) { scene.remove(dp.g, dp.beacon); dp.mats.forEach(m => m.dispose()); if (dp.label) dp.label.remove(); const i = drops.indexOf(dp); if (i >= 0) drops.splice(i, 1); }

    // ---------- allies: the viewers' bots ----------
    const allies = [];   // { f, name, item, col, slot, state, at, p, v, lift, shotAt, keyAt, keyN, leaveAt, label }
    function spawnAlly(name, item) {
      if (!window.BotFighter || !window.BotKit) return null;
      const live = allies.filter(a => a.state !== 'out' && (a.item === 'mate') === (item === 'mate'));
      if (live.length >= CAP) leave(live[0]);
      // never more than 6 bots in all: the oldest on its way out goes at once (items can come faster than bots fly off)
      while (allies.length >= CAP + 2) { const a = allies.find(x => x.state === 'out') || allies[0]; drop1(a); }
      const used = new Set(allies.filter(a => a.state !== 'out').map(a => a.slot));
      let slot = 0; while (used.has(slot) && slot < POSTS.length - 1) slot++;
      let f;
      // an Outbreak's helpers fly their own bots (Gid, 4 Dec 2026: "Draw the bots as long as no lag"): a lite BotFighter with
      // its fixed parts merged (BotKit bake), about 15 draws each. RaidHelp.kit's instanced stand-ins stay for past 6.
      try {
        if (item === 'mate' && H && allies.filter(x => x.item === 'mate' && x.state !== 'out').length >= 6 && (HK ||= RaidHelp.kit(THREE, scene, 6))) { f = HK.make(name, BotKit.random(name).look.color || ITEM.mate, 0.95); if (!f) return null; }
        else if (item === 'mate') { const b = BotKit.random(name); f = BotFighter.create(T3, b.id, b.look, { gap: 8, scale: 0.95, lite: true, roam: true }); f.colour = b.look.color || ITEM.mate; }
        else { const b = BotKit.random(name); f = BotFighter.create(T3, b.id, { ...b.look, color: ITEM[item] || '#f2c230' }, { gap: 8, scale: 0.86, lite: true, roam: true }); }
      } catch (e) { return null; }
      const sd = POSTS[slot][0] < 0 ? -1 : 1;
      faceVecs(M.yaw);
      // down out of the sky on its side of Art
      const p = new V().copy(M.p).addScaledVector(right, sd * 12).addScaledVector(fwd, 3); p.y = 17;
      f.group.position.copy(p);
      scene.add(f.group);
      const a = { f, name, item, col: (item === 'mate' && f.colour) || ITEM[item] || '#f2c230', slot, state: 'in', at: t, p, from: p.clone(), v: new V(), shotAt: t + 1.6, keyAt: t + 0.8, keyN: 0, leaveAt: t + 12, label: label(name, ITEM[item]) };
      allies.push(a);
      return a;
    }
    function drop1(a) { if (H) H.drop(a.name); scene.remove(a.f.group); a.f.dispose(); if (a.label) a.label.remove(); if (a.say) a.say.remove(); allies.splice(allies.indexOf(a), 1); }
    function leave(a) { if (a.state === 'out') return; if (H && a.mate) { H.drop(a.name); a.v.set(0, 0, 0); a.p.copy(a.f.group.position); } a.state = 'out'; a.at = t; }
    const postOf = (a, out) => {
      const P = POSTS[a.slot]; faceVecs(M.yaw);
      out.copy(M.p).addScaledVector(right, P[0]).addScaledVector(fwd, -P[2]);
      out.y = M.lift + P[1] + Math.sin(t * 1.3 + a.slot * 2) * 0.35;
      out.x += Math.sin(t * 0.9 + a.slot) * 0.7; out.z += Math.cos(t * 0.7 + a.slot * 1.7) * 0.5;
      return out;
    };
    // an ally's shot at the boss, in the item's colour
    function allyShot(a) {
      const tier = a.item === 'overclock' ? 2 : 1;
      a.f.attack(tier - 1);
      const from = a.f.muzzle(new V());
      const jit = new V(rnd(-1.6, 1.6), rnd(-1, 1.6), rnd(-1, 1));
      const k = a.slot;
      setTimeout(() => {
        if (!o.fx) return;
        o.fx.shot(tier, from, out => o.target(out, k).add(jit), at => {
          if (a.item === 'slowmo') K.fx.shock(at, C(a.col), 0.3, 3.2, 0.5, { flat: false, face: cam.p });
          else K.fx.burst(at, a.item === 'hype' ? 22 : 12, a.col, { speed: 7, g: 4, life: 0.45, size: 0.26 });
        }, { color: a.col, flash: 0.55, dur: 0.2 });
        if (o.sfx) o.sfx('ally');
      }, 75);
    }
    // the hand-over: a stream of light in the item's colour from the ally into Art's bot
    function handOver(a) {
      const from = a.f.muzzle(new V()), to = bodyAt(new V());
      for (let i = 0; i < 40; i++) {
        v1.lerpVectors(from, to, Math.random() * 0.3).add(v2.set(rnd(-0.4, 0.4), rnd(-0.4, 0.4), rnd(-0.4, 0.4)));
        K.fx.spark(v1, new V(), C(a.col, 1.4), { size: rnd(0.2, 0.38), end: 0.08, life: rnd(0.35, 0.7), drag: 0, to: to.clone() });
      }
      a.f.attack(0);
    }

    // ---------- the raid (3 Dec 2026): an Outbreak's helpers take part (js/app/raid-help.js) ----------
    // The boss turns on them, they dodge, take hits and fly back, brace in a line with Art's bot before a big attack,
    // volley with its shots and team up with it. Art's bot keeps its own shots, blocks and the finisher.
    let opsN = 1, boostUntil = 0;
    const SND = { helperHit: 'hit', volley: 'ally', relay: 'powerup', whoosh: 'whoosh' };
    const H = window.RaidHelp && !window.__noRaid ? RaidHelp.create(THREE, scene, {   // window.__noRaid: the helpers as before (benches)
      boss: () => (o.boss ? o.boss() : 'titan'),
      focus: out => o.focus(out),
      target: (out, i) => o.target(out, i),
      from: (kind, owner, out) => (o.from ? o.from(kind, owner, out) : o.focus(out)),
      artBase: out => out.set(M.p.x, M.lift, M.p.z),
      art: out => bodyAt(out),
      artMuzzle: out => (bot ? bot.muzzle(out) : bodyAt(out)),
      shot: (tier, from, to, land, opt) => { if (o.fx) o.fx.shot(tier, from, to, land, { flash: 0.5, ...opt }); else land(to(new V())); },
      burst: (at, n, c, x) => K.fx.burst(at, n, c, x),
      gather: (at, c) => K.fx.suck(at, 1.4, 6, c, 0.35, 0.16),
      glance: o.glance, phase: o.phase, cam: o.cam,
      sfx: n => { if (o.sfx && SND[n]) o.sfx(SND[n], n === 'relay' ? 3 : 1); },
      // the launch: a helper throws Art's bot up, and it may fly higher than its patch for a moment
      launch: k => { if (!bot || fin) return; boostUntil = t + 1.4; M.liftV += 13 * k; bot.move('leap', { len: 0.6 }); flareAt = t; },
      flare: () => { flareAt = t; },
    }) : null;
    let HK = null;   // the helpers' instanced bots, made when the first one flies in (none in a stream)

    // ---------- names: small labels over the drops and the allies, kept off the HUD ----------
    const layer = document.createElement('div'); layer.className = 'sb-allies'; layer.setAttribute('aria-hidden', 'true');
    if (o.host) o.host.append(layer);
    function label(name, col) { const e = document.createElement('span'); e.className = 'sb-ally'; e.textContent = name; e.style.setProperty('--c', col || '#f2c230'); layer.append(e); return e; }
    let hud = [], hudAt = -9;
    function hudRects() {
      if (!o.host) return [];
      const r0 = o.host.getBoundingClientRect();
      return [...o.host.querySelectorAll('.sb-type, .sb-top, .sb-artbox, .sb-ticker, .sb-dps, .sb-alerts > *, .sb-banner:not([hidden]), .sb-code:not([hidden]), .ob-team, .ob-leave')]
        .map(e => e.getBoundingClientRect()).filter(r => r.width > 0).map(r => ({ x0: r.left - r0.left - 6, y0: r.top - r0.top - 6, x1: r.right - r0.left + 6, y1: r.bottom - r0.top + 6 }));
    }
    // lift: pixels above that point (a helper's quick-chat line sits over its name)
    // more: extra rects to keep clear of (a quick-chat line keeps off the lit words on the boss too)
    function place(el, world, cam3, lift = 0, more = null) {
      if (!el || !o.host) return;
      v3.copy(world).project(cam3);
      const w = o.host.clientWidth, h = o.host.clientHeight, x = (v3.x * 0.5 + 0.5) * w, y = (-v3.y * 0.5 + 0.5) * h - lift;
      const lw = el.offsetWidth || 60, lh = el.offsetHeight || 18;
      const hit = r => x + lw / 2 > r.x0 && x - lw / 2 < r.x1 && y > r.y0 && y - lh < r.y1;
      const off = v3.z > 1 || x - lw / 2 < 0 || x + lw / 2 > w || y - lh < h * 0.13 || y > h || hud.some(hit) || (more && more.some(hit));
      el.style.opacity = off ? 0 : '';
      if (!off) el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
    }

    // ---------- the crowd: distant bots circling behind the boss ----------
    const CROWD = 12;
    let crowd = null;
    try { if (window.BotKit && BotKit.crowd) { crowd = BotKit.crowd(THREE, CROWD); crowd.meshes.forEach(m => { m.count = CROWD; scene.add(m); }); } } catch (e) { crowd = null; }
    const crowdSeed = Array.from({ length: CROWD }, (_, i) => ({ a: i / CROWD * Math.PI * 2 + rnd(-0.2, 0.2), r: rnd(24, 34), y: rnd(9, 16), w: rnd(0.1, 0.18) * (i % 3 ? 1 : -1), c: new THREE.Color(['#8cff58', '#5cc8ff', '#ffb000', '#b48cff', '#ff7ad9', '#3effc8'][i % 6]).multiplyScalar(2.2) }));
    if (crowd) crowdSeed.forEach((s, i) => crowd.meshes[2].setColorAt(i, s.c));
    let crowdN = 4;
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new V(), up = new V(0, 1, 0);
    function updateCrowd(snap) {
      if (!crowd) return;
      const away = !!fin && !!fin.crowdAway && !(fin.mv && fin.mv.move === 'victory');
      crowd.meshes.forEach(m => { m.visible = !away; });
      if (away) return;
      const hype = snap && snap.hype ? clamp(snap.hype.n / Math.max(1, snap.hype.goal), 0, 1) : 0;
      const want = snap && (snap.status === 'fight' || snap.status === 'stagger' || snap.status === 'finish') ? Math.round(4 + hype * 8) : snap && snap.status === 'won' ? CROWD : 4;
      crowdN += clamp(want - crowdN, -0.02, 0.02);
      o.focus(v2);
      // a crowd bot that drifts close to a camera inside the ring (a finisher shot) shrinks away, so it never fills the frame
      const cpos = o.camPos ? o.camPos() : null;
      crowdSeed.forEach((s, i) => {
        const a = s.a + t * s.w, on = i < crowdN ? 1 : clamp(1 - (i - crowdN), 0, 1);
        v1.set(v2.x + Math.cos(a) * s.r, s.y + Math.sin(t * 0.8 + i) * 0.8, v2.z - 10 + Math.sin(a) * s.r * 0.42);
        q.setFromAxisAngle(up, Math.atan2(-Math.sin(a) * Math.sign(s.w), 0.42 * Math.cos(a) * Math.sign(s.w)));
        sc.setScalar(0.7 * on * (cpos ? clamp((v1.distanceTo(cpos) - 11) / 9, 0, 1) : 1));
        m4.compose(v1.setY(v1.y - 2.3 * 0.7), q, sc);
        crowd.meshes.forEach(m => m.setMatrixAt(i, m4));
      });
      crowd.meshes.forEach(m => { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; });
    }

    // ---------- an Outbreak's other operators (OUTBREAKS.md) ----------
    // event mates { list: [{ name }] }: their bots hold the ally posts for as long as they're in the fight (4 at most);
    // event teamHit { who }: that one's damage landed, so it fires
    function syncMates(list) {
      opsN = list.length + 1;
      const want = list.slice(0, CAP).map(x => x.name);
      for (const a of allies) if (a.mate && a.state !== 'out' && !want.includes(a.name)) leave(a);
      for (const name of want) {
        if (allies.some(a => a.mate && a.name === name && a.state !== 'out')) continue;
        const a = spawnAlly(name, 'mate');
        if (a) { a.mate = true; a.leaveAt = Infinity; a.shotAt = Infinity; }
      }
    }

    // ---------- events ----------
    let offStage = false;
    function event(n, d = {}, snap) {
      if (n === 'mates' && !fin) syncMates(d.list || []);
      if (H && n !== 'key' && n !== 'mates') H.event(n, d);
      // the Hydra's open neck and the Leviathan's weak point are openings: a team-up beam
      if (H && ((n === 'neck' && d.on) || n === 'weakOpen')) H.event('opening');
      if (n === 'teamHit' && d.who && !fin && !offStage) { const a = allies.find(x => x.mate && x.name === d.who && x.state === 'fight'); if (a && (!H || H.free(a.name))) allyShot(a); }
      if (n === 'key' && bot && !fin) { if (d.good) { keys++; bot.key(d.finish ? 1 : keys / (keys + 4)); } else { bot.typo(); jink(rnd(-1, 1) * 1.5, 1.5); } }
      if (n === 'hit' && bot && d.src !== 'spell' && d.src !== 'sever' && !(o.quiet && o.quiet())) {
        bot.attack(clamp((d.tier || 1) - 1, 0, 3)); keys = 0;
        // every word jinks the bot: a flit to the side, a little forward on big hits
        if (mode !== 'chase') { faceVecs(M.yaw); const s = Math.random() < 0.5 ? -1 : 1; jink(right.x * s * 3.2, right.z * s * 3.2 + (d.crit ? -1.5 : 0), rnd(-0.6, 1)); }
        if ((d.tier || 1) >= 4 || d.crit) flareAt = t;
      }
      if (n === 'cast' && bot) { bot.spell(); keys = 0; M.liftV += 2.4; }
      if (n === 'hurt' && bot) {
        // knocked back across the arena: harder for heavy hits, sparks off the bot
        const heavy = d.amount >= 12;
        o.focus(v1); v2.set(M.p.x - v1.x, 0, M.p.z - v1.z).normalize();
        const k = heavy ? 11 : d.amount >= 6 ? 6.5 : 3.5;
        jink(v2.x * k + rnd(-3, 3), v2.z * k, heavy ? -2.5 : -1);
        bot.hit(new V(0, 0, -1), heavy ? 1.3 : 0.7);
        bodyAt(v3);
        K.fx.burst(v3, heavy ? 46 : 18, '#ff6b78', { speed: heavy ? 15 : 9, g: 9, life: 0.6, size: 0.3 });
        K.fx.burst(v3, heavy ? 22 : 8, '#ffffff', { speed: heavy ? 18 : 11, g: 6, life: 0.3, size: 0.2 });
        holdUntil = t + (heavy ? 0.9 : 0.4);
      }
      if ((n === 'miss' || n === 'comboDrop') && bot) { o.focus(v1); v2.set(M.p.x - v1.x, 0, M.p.z - v1.z).normalize(); jink(v2.x * 2.6, v2.z * 2.6, -0.5); if (n === 'comboDrop' && pow > 0.2) { bodyAt(v3); K.fx.burst(v3, 30, '#3ee6ff', { speed: 6, g: 3, life: 0.5, size: 0.25 }); } }
      if (n === 'block' && bot) {
        // braced in the hex shield, then weaves past the attack
        bot.block(); lastBlockT = t;
        const tg = snap && snap.targets && snap.targets.find(x => x.id === d.id);
        weaveQ = { at: t + 0.16, kind: WEAVE_V[variants[d.attack]] || WEAVE[d.attack] || 'roll', early: tg && tg.total ? tg.left / tg.total : 0.5 };
      }
      if (n === 'shielded' && bot) bot.block();
      if (n === 'tier' && bot && d.tier > tier) { flareAt = t; bodyAt(v3); K.fx.shock(v3, C('#3ee6ff'), 0.5, 3.4, 0.45, { flat: false, face: cam.p, w: 0.25 }); K.fx.burst(v3, 40, '#bff6ff', { speed: 8, g: 1, life: 0.6, size: 0.28 }); if (o.sfx) o.sfx('powerup', d.tier); }
      if (n === 'win' && bot && !fin) { bot.victory(); allies.forEach(a => a.f.victory()); }
      if (n === 'lose' && bot) { bot.ko(); allies.forEach(leave); }
      if (n === 'go' || n === 'countdown') { if (bot) { bot.rise(); bot.clear(); } path = null; goal2 = null; runAt = t + 8; }
      // a viewer's item drops into the arena, and the viewer's bot flies in with it
      if (n === 'drop' && d.kind === 'support' && !fin) {
        const a = spawnAlly(d.buyer, d.id);
        if (d.ms > 0) {
          const spot = spotFor(d.spot || 0), vis = makeDrop(d);
          const dp = { n: d.drop, item: d.id, name: d.buyer, spot, t0: t, ms: d.ms / 1000, got: false, ally: a, ...vis, label: label(d.buyer, ITEM[d.id]) };
          dp.g.position.copy(spot).setY(16); dp.beacon.position.copy(spot);
          drops.push(dp);
          // the bot sets off for it: the rules time the trip, so it lands on the pickup
          chase = { dp, from: M.p.clone(), t0: t, len: Math.max(0.35, dp.ms - 0.12), side: Math.random() < 0.5 ? -1 : 1 };
          mode = 'chase';
        }
      }
      if (n === 'support' && d.drop) {
        const dp = drops.find(x => x.n === d.drop);
        if (dp) {
          v1.copy(dp.g.position);
          K.fx.burst(v1, 34, ITEM[dp.item] || '#f2c230', { speed: 9, g: 4, life: 0.6, size: 0.26 });
          K.fx.shock(v2.copy(dp.spot).setY(0.12), C(ITEM[dp.item] || '#f2c230'), 0.5, 7, 0.55);
          K.fx.light(v1, ITEM[dp.item] || '#f2c230', 30, 6);
          if (dp.ally && dp.ally.state !== 'out') { handOver(dp.ally); dp.ally.leaveAt = t + 9; }
          removeDrop(dp);
        }
        if (chase && chase.dp === dp) { chase = null; mode = 'flit'; M.nextAt = t + 0.5; }
        flareAt = t;
      }
    }

    // ---------- the frame ----------
    function update(time, dt, c = {}) {
      t = time;
      const snap = c.snap;
      if (snap && snap.art) { wpm = snap.art.wpm || 0; combo = snap.art.combo || 0; tier = snap.art.tier || 0; }
      if (bot) bot.setWpm(wpm);
      const fight = snap && (snap.status === 'fight' || snap.status === 'stagger' || snap.status === 'finish');
      o.focus(foc); v1.copy(foc);
      // ---------- where the bot wants to be ----------
      let w = 3.0, gx = M.goal.x, gz = M.goal.z, gl = M.goalLift;
      const threat = c.threatIn != null && c.threatIn < 1.6;
      // a run round the boss: quality of Art's typing (speed and accuracy) decides how often and how deep
      const acc = snap && snap.art && snap.art.acc != null ? snap.art.acc : 1;
      const q = clamp((wpm - 50) / 110, 0, 1) * Math.pow(acc, 6);
      const runsOK = !(o.lane && o.lane()) && !(o.runs && o.runs() === false);
      if (!fin && !pin && !chase && !path && runsOK && snap && snap.status === 'fight' && !c.finishing && t >= runAt && (c.threatIn == null || c.threatIn > 4.6) && q > 0.15) {
        startRun(q);
        runAt = t + rnd(9, 14) - q * 4;
      }
      if (path && path.kind === 'run') {
        const e = t - path.t0;
        // an attack at Art is coming: break off for home
        if (path.backAt == null && c.threatIn != null && c.threatIn < 2.8 && e < path.out + path.dwell) { pathAt(e, ringPath); path.backAt = e; path.back = 0.75; }
        // the camera director turned the run shot down: keep to the near flank, where the game shot sees it
        if (!path.capped && e > 0.4 && o.camShot && o.camShot() !== 'run') { path.capped = true; path.a1 = path.side * Math.min(Math.abs(path.a1), 0.72); }
        if (snap && snap.status !== 'fight') { path = null; }
      }
      let freeFly = false;
      if (fin) { /* the finisher sets the position itself, below */ }
      else if (pin) { gx = pin.x; gz = pin.z; gl = pin.lift; w = 9; }
      else if (path && pathAt(t - path.t0, ringPath)) {
        gx = ringPath[0]; gz = ringPath[1]; gl = ringPath[2]; w = 6.5; freeFly = true;
        // a few shots from the flank or from behind while it's out there
        const e = t - path.t0, firing = path.kind === 'orbit' ? path.fire !== false : (e > path.out * 0.7 && e < (path.backAt != null ? path.backAt : path.out + path.dwell));
        if (firing && !offStage && t >= fireAt) { pathShot(Math.floor(Math.random() * 3)); fireAt = t + (path.fire === true || path.fire == null ? 0.4 : path.fire) * rnd(0.8, 1.2); }
      }
      else if (goal2) { gx = goal2.x; gz = goal2.z; gl = goal2.lift != null ? goal2.lift : M.goalLift; w = 4; freeFly = true; }
      else if (c.lost) { gl = -1.4; w = 2; }
      else if (c.dead) { gx = o.lane && o.lane() ? (o.lane()[0] + o.lane()[1]) / 2 : 0; gz = 13.5; gl = 1.6 + o.liftK(); w = 1.6; }
      else if (c.finishing) { gx = Math.sin(t * 0.7) * 1.2 + (o.lane && o.lane() ? (o.lane()[0] + o.lane()[1]) / 2 : 0); gz = 12.2; gl = 1.5 + o.liftK(); w = 2.2; }
      else if (chase) {
        // the drop chase: along a curve to the item, weaving, arriving as the rules hand it over
        const u = clamp((t - chase.t0) / chase.len, 0, 1), e = sm(u);
        faceVecs(M.yaw);
        gx = chase.from.x + (chase.dp.spot.x - chase.from.x) * e;
        gz = chase.from.z + (chase.dp.spot.z - chase.from.z) * e;
        const bow = Math.sin(u * Math.PI) * 2.2 * chase.side + Math.sin(u * Math.PI * 3) * 0.6;
        v2.set(chase.dp.spot.z - chase.from.z, 0, -(chase.dp.spot.x - chase.from.x)).normalize();
        gx += v2.x * bow; gz += v2.z * bow;
        gl = 0.25 + Math.sin(u * Math.PI) * 1.3;
        w = 7;
      } else {
        if (path) path = null;   // a path that just ended: home from here
        if (t >= M.nextAt && t >= holdUntil) pickGoal();
        // never still: a sway on top of the goal, wider the faster he types
        const s = window.BotFighter ? BotFighter.stanceOf(wpm) : 1, k = (threat ? 0.45 : 1) * (0.6 + s * 0.2) * (o.lane && o.lane() ? 0.6 : 1);
        gx += Math.sin(t * 1.15 + M.sway) * 1.1 * k + Math.sin(t * 2.7) * 0.35 * k;
        gz += Math.sin(t * 0.83 + M.sway * 2) * 0.8 * k;
        gl += Math.sin(t * 1.6 + M.sway) * 0.45 * k;
        w = threat ? 2.2 : 3.0;
      }
      // a queued weave past an attack that was blocked
      if (weaveQ && t >= weaveQ.at && bot) {
        const sd = Math.random() < 0.5 ? -1 : 1, k = weaveQ.kind;
        faceVecs(M.yaw);
        if (k === 'none') { /* the boss times this dodge itself (weave(kind, side)) */ }
        // (5 Dec 2026, the Hydra's bite combo) one sidestep to a given side, timed by the boss to each bite
        else if (k === 'side') { const s2 = weaveQ.side || sd; bot.dodge(s2); jink(right.x * s2 * 6.5, right.z * s2 * 6.5, rnd(-0.5, 1.5)); }
        else if (k === 'duck') { bot.move('duck', { len: 0.42 }); jink(right.x * sd * 4, right.z * sd * 4, -3); }
        else if (k === 'leap') { bot.move('leap', { len: 0.5 }); jink(right.x * sd * 2, right.z * sd * 2, 5); }
        else if (k === 'thread') { bot.move('sidestep', { len: 0.34, side: sd }); jink(right.x * sd * 6, right.z * sd * 6, 1.5); weaveQ = { at: t + 0.28, kind: 'thread2', side: -sd }; }
        else if (k === 'lunge3') { bot.move('duck', { len: 0.4 }); jink(right.x * sd * 3, right.z * sd * 3, -3.5); weaveQ = { at: t + 0.2, kind: 'roll2', side: -sd }; }
        else if (k === 'roll2') { bot.dodge(weaveQ.side); jink(right.x * weaveQ.side * 8, right.z * weaveQ.side * 8, 2.5); weaveQ = { at: t + 0.22, kind: 'thread2', side: sd }; }
        else if (k === 'thread2') { bot.move('sidestep', { len: 0.34, side: weaveQ.side }); jink(right.x * weaveQ.side * 7, right.z * weaveQ.side * 7, -1); }
        else { bot.dodge(sd); jink(right.x * sd * 7.5, right.z * sd * 7.5, sd > 0 ? 2 : -1); }
        if (o.sfx) o.sfx('whoosh', 1);
        if (!weaveQ || weaveQ.at <= t) weaveQ = null;
      }
      let face = 'boss';
      if (fin) face = finFrame(dt);
      else {
        // the spring (slightly loose, so a jink overshoots and settles)
        const z = 0.82;
        M.v.x += ((gx - M.p.x) * w * w - 2 * z * w * M.v.x) * dt;
        M.v.z += ((gz - M.p.z) * w * w - 2 * z * w * M.v.z) * dt;
        M.liftV += ((gl - M.lift) * w * w - 2 * z * w * M.liftV) * dt;
        M.p.x += M.v.x * dt; M.p.z += M.v.z * dt; M.lift += M.liftV * dt;
        // the push off the stream overlays (the chat and camera slot): the scene says which way is clear
        if (o.clear) { const cl = o.clear(); if (cl) { M.v.x += cl.x * dt; M.v.z += cl.z * dt; if (!path && !goal2 && !chase) { M.goal.x += cl.x * dt * 0.5; M.goal.z += cl.z * dt * 0.5; } } }
        // the walls of its patch: soft, so a knock-back slides along them (not while it's out on a run or an orbit)
        const ln = o.lane && o.lane(), xl = ln ? ln[0] - 1.5 : -ZONE.x, xh = ln ? ln[1] + 1.5 : ZONE.x;
        if (!pin && !freeFly && (M.p.x < xl || M.p.x > xh)) { M.p.x = clamp(M.p.x, xl, xh); M.v.x *= -0.3; }
        if (pin || freeFly) { /* a pinned bot or one on a run may be anywhere */ }
        else if (M.p.z < ZONE.zNear) { M.p.z = ZONE.zNear; M.v.z = Math.abs(M.v.z) * 0.3; }
        if (!freeFly && M.p.z > ZONE.zFar) { M.p.z = ZONE.zFar; M.v.z = -Math.abs(M.v.z) * 0.3; }
        if (!c.lost && !pin) M.lift = clamp(M.lift, ZONE.lo - (chase ? 0.4 : 0), ZONE.hi + (freeFly ? 4 : 1) + (t < boostUntil ? 5 : 0) + o.liftK());
      }
      art.set(M.p.x, 0.9, M.p.z);
      // it faces the boss, turning smoothly (the finisher may point it along its flight, at its target or away)
      let yawTo = Math.atan2(foc.x - M.p.x, foc.z - M.p.z), turnK = fin ? 14 : 6;   // in the finisher it stays locked on the boss   // foc: v1 may be reused by the calls above
      if (face === 'travel' && M.v.x * M.v.x + M.v.z * M.v.z > 4) { yawTo = Math.atan2(M.v.x, M.v.z); turnK = 14; }
      else if (face === 'to' && fin.mv && fin.mv.to) { yawTo = Math.atan2(fin.mv.to.x - M.p.x, fin.mv.to.z - M.p.z); turnK = 10; }
      else if (face === 'away') { yawTo = Math.atan2(M.p.x - foc.x, M.p.z - foc.z); turnK = 8; }
      else if (face === 'swing' && fin.mv) { yawTo = fin.mv.yaw0 + (fin.mv.twist || 0); turnK = 26; }
      else if (face === 'turn') turnK = 4;
      else if (face === 'fixed') { yawTo = fin.still.yaw; turnK = 1e3; }
      else if (face === 'look' && fin.mv && fin.mv.look) { yawTo = Math.atan2(fin.mv.look.x - M.p.x, fin.mv.look.z - M.p.z); turnK = 10; }
      else if (face === 'cam' && o.camPos) { const mv = fin && fin.mv; if (mv && mv.face && !mv.camAt && t - mv.t0 > 0.1) mv.camAt = o.camPos().clone(); const cp = (mv && mv.face && mv.camAt) || o.camPos(); yawTo = Math.atan2(cp.x - M.p.x, cp.z - M.p.z) + ((fin && fin.mv && fin.mv.yawOff) || 0); turnK = fin && fin.mv && fin.mv.face ? 7 : 4; }
      // a finisher move with yawNow faces its way at once, on the frame after the camera cut it comes with, so the bot is never
      // seen turning (Gid, 1 Dec 2026: it spun round on camera)
      if (fin && fin.mv && fin.mv.yawNow && !fin.mv.snapped && ++fin.mv.frames >= 2) { fin.mv.snapped = true; M.yaw = yawTo; }
      let dy = yawTo - M.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      M.yaw += dy * Math.min(1, dt * turnK);
      if (bot) {
        bot.group.position.set(M.p.x, Math.max(-1.2, M.lift), M.p.z); bot.group.rotation.y = M.yaw;
        // a flip turns the bot round its middle, not round its feet
        const pt = fin ? (fin.pitch || 0) : 0; bot.group.rotation.x = pt;
        if (pt) { const zf = -bodyH * Math.sin(pt); bot.group.position.x += Math.sin(M.yaw) * zf; bot.group.position.z += Math.cos(M.yaw) * zf; bot.group.position.y += bodyH * (1 - Math.cos(pt)); }
        bot.update(dt);
        bot.group.visible = !offStage;
      }
      for (const a2 of allies) a2.f.group.visible = !offStage;
      for (const dp of drops) { dp.g.visible = !offStage; if (dp.beacon) dp.beacon.visible = !offStage; }
      bladeFrame(dt);
      bodyAt(v2);
      // the camera's subject trails the bot a little, so the frame breathes instead of locking on
      const cw = 2.6;
      cam.v.addScaledVector(v3.copy(v2).sub(cam.p), cw * cw * dt).addScaledVector(cam.v, -2 * cw * dt);
      cam.p.addScaledVector(cam.v, dt);

      // ---------- the power aura ----------
      powTo = fight ? clamp(tier / 3, 0, 1) * (0.55 + 0.45 * clamp(combo / 60, 0, 1)) : 0;
      pow += (powTo - pow) * Math.min(1, dt * 3);
      const fl = Math.max(0, 1 - (t - flareAt) / 0.5);
      aura.position.copy(v2);
      // (kept faint: a soft glow round the bot read as haze, 1 Dec 2026)
      aura.material.opacity = clamp(0.06 + pow * 0.13 + fl * 0.3, 0, 0.45) * (c.lost ? 0 : 1);
      aura.material.color.copy(C('#3ee6ff')).lerp(new THREE.Color(1, 1, 1), clamp(pow * 0.25 + fl * 0.3, 0, 1));
      aura.scale.setScalar(2.8 + pow * 1.5 + fl * 1.6 + Math.sin(t * 9) * 0.12 * pow);
      aura.visible = aura.material.opacity > 0.01 && !offStage;
      ringMat.opacity = clamp((pow - 0.3) * 1.2 + fl * 0.4, 0, 0.85);
      rings.forEach((r, i) => {
        r.visible = ringMat.opacity > 0.01 && !offStage;
        if (!r.visible) return;
        r.position.copy(v2);
        r.rotation.set(Math.PI / 2 + Math.sin(t * 1.3 + i * 2) * 0.5, t * (i ? -2.1 : 1.7), Math.cos(t * 1.1 + i) * 0.4);
        r.scale.setScalar(1 + pow * 0.35 + i * 0.18 + fl * 0.5);
      });
      if (pow > 0.6 && Math.random() < dt * 30 * pow) K.fx.spark(v3.copy(v2).add(v1.set(rnd(-1, 1), rnd(-1, 0.5), rnd(-1, 1))), v1.set(rnd(-0.3, 0.3), rnd(2.5, 4.5), rnd(-0.3, 0.3)), C(pow > 0.9 ? '#ffffff' : '#7ff0ff', 1.4), { size: 0.22, end: 0.04, life: 0.7, drag: 1 });

      // ---------- drops ----------
      for (const dp of drops.slice()) {
        const u = clamp((t - dp.t0) / 0.55, 0, 1);
        const y = 16 - 14.2 * u * u;
        dp.g.position.set(dp.spot.x, u < 1 ? y : 1.8 + Math.sin(t * 3 + dp.n) * 0.18, dp.spot.z);
        dp.g.rotation.y = t * 2.2;
        dp.halo.rotation.z = t * 3; dp.halo.scale.setScalar(0.75 + Math.sin(t * 6) * 0.06);
        dp.beacon.material.uniforms.uA.value = u < 1 ? u * 0.6 : 0.6 + Math.sin(t * 5) * 0.15; dp.beacon.material.uniforms.uT.value = t;
        if (u >= 1 && !dp.landed) { dp.landed = true; K.fx.shock(v1.copy(dp.spot).setY(0.12), C(ITEM[dp.item] || '#f2c230'), 0.4, 4.5, 0.5); K.fx.burst(v1.setY(0.5), 20, ITEM[dp.item] || '#f2c230', { speed: 6, up: 2, g: 8, life: 0.6, size: 0.25 }); }
        // a fight that ended clears what is left on the floor
        if (t - dp.t0 > dp.ms + 3) removeDrop(dp);
      }

      // ---------- allies ----------
      if (H) H.update(t, dt, { fight: !offStage && !fin && snap && snap.status === 'fight', threatIn: c.threatIn, n: opsN, camPos: o.camPos && o.camPos() });
      for (const a of allies.slice()) {
        const f = a.f;
        if (a.state === 'in') {
          // a swoop in: fast, then easing into its post
          const u = clamp((t - a.at) / 1.3, 0, 1), e = 1 - Math.pow(1 - u, 3);
          postOf(a, v1); v3.copy(a.p);
          a.p.lerpVectors(a.from, v1, e); a.p.y += Math.sin(u * Math.PI) * 2.5;
          a.v.copy(a.p).sub(v3).divideScalar(Math.max(1e-3, dt));
          if (u >= 1) { a.state = 'fight'; a.v.set(0, 0, 0); if (H && a.mate) { a.f.group.position.copy(a.p); H.add(a.name, f, a.col); } }
          f.group.position.copy(a.p);
        } else if (a.state === 'fight') {
          // a helper in the raid is moved by RaidHelp (its post, its dodges, knocks and the group moves)
          if (H && H.has(a.name)) a.p.copy(f.group.position);
          else {
            postOf(a, v1);
            a.v.addScaledVector(v3.copy(v1).sub(a.p), 9 * dt).multiplyScalar(Math.max(0, 1 - 4 * dt));
            a.p.addScaledVector(a.v, dt);
            f.group.position.copy(a.p);
          }
          // it types too: its orb fills, then a shot
          if (fight && t >= a.keyAt) { a.keyN++; f.key(clamp(a.keyN / 5, 0, 1)); a.keyAt = t + rnd(0.1, 0.2); }
          // (1 Dec 2026, Gid: a white streak over Art's bot read as its sword appearing and vanishing) no ally shots while the
          // finish phrase is typed: the next blade on screen is Art's, summoned once, in the finisher
          if (fight && !offStage && snap.status !== 'finish' && t >= a.shotAt && !(o.quiet && o.quiet())) { allyShot(a); a.keyN = 0; a.shotAt = t + (a.item === 'overclock' ? rnd(0.7, 1.1) : rnd(1.1, 1.8)); a.keyAt = t + 0.3; }
          if (t >= a.leaveAt || (snap && snap.status === 'lost')) leave(a);
        } else {
          // off and away: up and out the side it came in
          const u = (t - a.at) / 1.2;
          faceVecs(M.yaw);
          a.v.addScaledVector(right, (POSTS[a.slot][0] < 0 ? -1 : 1) * 22 * dt).add(v3.set(0, 30 * dt, 0)).addScaledVector(fwd, 6 * dt);
          a.p.addScaledVector(a.v, dt); f.group.position.copy(a.p);
          if (u >= 1) { drop1(a); continue; }
        }
        // allies face the boss when fighting, their way of travel otherwise
        if (!(H && H.has(a.name))) {
          const ay = a.state === 'fight' ? Math.atan2(foc.x - a.p.x, foc.z - a.p.z) : Math.atan2(a.v.x, a.v.z) || M.yaw;
          let dd = ay - f.group.rotation.y; dd = Math.atan2(Math.sin(dd), Math.cos(dd));
          f.group.rotation.y += dd * Math.min(1, dt * 5);
        }
        f.update(dt);
      }
      updateCrowd(snap);
      if (HK) HK.frame(dt);
    }
    // labels need the camera after it moves for the frame
    function labels(cam3) {
      if (t - hudAt > 0.5) { hud = hudRects(); hudAt = t; }
      for (const dp of drops) place(dp.label, v1.copy(dp.g.position).setY(dp.g.position.y + 1.4), cam3);
      for (const a of allies) place(a.label, a.f.bot.body.getWorldPosition(v1).setY(v1.y + 1.5), cam3);
      // a helper's quick-chat line (RaidHelp.line, Gid 4 Dec 2026) over its name, in the same tag, never over the HUD
      let lit = null;
      if (H) for (const a of allies) {
        const txt = a.mate ? H.line(a.name) : '';
        if (!txt) { if (a.say) a.say.hidden = true; continue; }
        if (!a.say) { a.say = label('', a.col); a.say.classList.add('sb-say'); }
        if (a.say.textContent !== txt) { a.say.textContent = txt; a.say.classList.remove('sb-say-in'); void a.say.offsetWidth; a.say.classList.add('sb-say-in'); }
        a.say.hidden = false;
        if (!lit) { const r0 = o.host.getBoundingClientRect(); lit = [...o.host.querySelectorAll('.sb-labels > *')].map(e => e.getBoundingClientRect()).filter(r => r.width > 0).map(r => ({ x0: r.left - r0.left - 4, y0: r.top - r0.top - 4, x1: r.right - r0.left + 4, y1: r.bottom - r0.top + 4 })); }
        place(a.say, a.f.bot.body.getWorldPosition(v1).setY(v1.y + 1.5), cam3, (a.label && a.label.offsetHeight || 18) + 4, lit);
      }
      if (H && o.host) H.keepClear(cam3, hud, o.host.clientWidth, o.host.clientHeight, Math.min(0.1, t - (labelT || t))); labelT = t;
    }
    let labelT = 0;

    function clear() {
      if (H) H.clear();
      for (const dp of drops.slice()) removeDrop(dp);
      for (const a of allies.splice(0)) { scene.remove(a.f.group); a.f.dispose(); if (a.label) a.label.remove(); if (a.say) a.say.remove(); }
      chase = null; mode = 'flit'; weaveQ = null;
      path = null; goal2 = null; fin = null; bladeTo = 0; bladeK = 0; blade.g.visible = blade.rib.visible = blade.trail.mesh.visible = false; blade.trail.s.length = 0; swing = 0;
    }
    function dispose() {
      clear();
      if (bot) { scene.remove(bot.group); bot.dispose(); bot = null; }
      scene.remove(aura, ...rings, blade.g, blade.rib, blade.trail.mesh);
      if (crowd) { crowd.meshes.forEach(m => scene.remove(m)); crowd.dispose(); }
      layer.remove();
      if (H) H.dispose();
      if (HK) HK.dispose();
      keep.forEach(x => x.dispose && x.dispose());
    }
    return {
      get art() { return bot; },
      raid: H,
      aim: out => bodyAt(out),
      // a blocked attack stops a little in front of the bot, toward the boss
      shieldAt: out => { bodyAt(out); faceVecs(M.yaw); return out.addScaledVector(fwd, 3.2).setY(out.y - 0.4); },
      muzzle: out => (bot ? bot.muzzle(out) : out.set(M.p.x, M.lift + 3, M.p.z)),
      yaw: () => M.yaw,
      // the game shot's subject: kept to the front of the arena, so a run round the boss doesn't swing the camera after it
      subject: out => { out.copy(cam.p); if (!fin) { out.x = clamp(out.x, -11, 11); out.z = Math.max(out.z, ZONE.zNear - 1); } return out; },
      chase: () => (chase ? { to: chase.dp.spot, left: chase.len - (t - chase.t0) } : null),
      power: () => pow,
      orbit: p => { if (!p) { if (path && path.kind === 'orbit') path = null; return 0; } o.focus(foc); const secs = p.secs || 3;
        startPath({ kind: 'orbit', dir: p.dir < 0 ? -1 : 1, secs, r: p.radius || ringR(), lift: p.lift != null ? p.lift : M.lift, arc: p.arc != null ? p.arc : Math.PI * 2, fire: p.fire !== false });
        return secs; },
      goTo: p => { goal2 = p ? { x: p.x, z: p.z, lift: p.lift } : null; },
      // out of its patch: on a run, an orbit, a boss's goTo or the finisher (the camera keeps it in the frame then)
      away: () => !!(path || goal2 || fin),
      // opt.crowd false (the Compiler's script): the hype crowd stays away from the finisher until the victory pose
      finisher: (on, opt) => { if (on) { finStart(); fin.crowdAway = !!(opt && opt.crowd === false); } else { fin = null; mode = 'flit'; bladeTo = 0; swing = 0; } },
      run: (q = 0.9) => { o.focus(foc); startRun(q); },   // test hook: a run now
      // the tip of the light blade (world), for effects off it: the finisher's flick throws drops of light from here
      bladeTip: out => out.set(0, 0.62 + BL * Math.max(0.02, sm(Math.max(0, bladeK * 1.25 - 0.25))) + 0.4, 0).applyQuaternion(blade.g.quaternion).add(blade.g.position),
      finMove, path: () => (path ? { kind: path.kind, side: path.side, deep: path.deep, capped: !!path.capped, back: path.backAt != null } : null),
      // a held frame for storyboard stills (30 Nov 2026): { p: [x, y, z] the bot's middle, yaw, swing, blade 0..1, pitch,
      // bp (a blade pose, see bladeFrame), body: a BotFighter still ('move:duck', 'move:leap', ...) at u }; null lets go
      finPose: q2 => { if (!q2) { if (fin) fin.still = null; return; } if (!fin) finStart(); fin.still = q2; fin.pitch = q2.pitch || 0; fin.bp = q2.bp || null; bladeTo = bladeK = q2.blade ?? 1; if (q2.swing != null) swing = q2.swing; if (bot && q2.body) bot.pose(q2.body, q2.u ?? 0.5); },
      // a boss's hold mid-fight (Sovereign Protocol's Clash, 2 Dec 2026): a held pose like finPose, but the viewers' bots and items
      // stay, and hold(null) gives the bot back. weave(kind) dodges now, the way a blocked attack does ('roll', 'duck', 'leap', 'thread')
      hold: q2 => {
        if (!q2) { if (fin && fin.hold) { fin = null; mode = 'flit'; bladeTo = 0; swing = 0; M.nextAt = t + 0.4; } return; }
        if (!fin) { fin = { mv: null, yaw: M.yaw, hold: true }; path = null; mode = 'fin'; weaveQ = null; if (bot) { bot.group.rotation.order = 'YXZ'; bot.group.rotation.x = 0; bot.group.updateMatrixWorld(true); bodyH = bodyAt(v3).y - M.lift; } }
        if (!fin.hold) return;
        fin.still = q2; fin.pitch = q2.pitch || 0; fin.bp = q2.bp || null; bladeTo = q2.blade ?? 1; if (q2.swing != null) swing = q2.swing; if (bot && q2.body) bot.pose(q2.body, q2.u ?? 0.5);
      },
      // a team-up's partner (js/app/combat/teamup.js): the helpers flying a full bot now
      mates: () => allies.filter(a => a.item === 'mate' && a.state !== 'out' && a.f && a.f.group && !a.f.inst).map(a => ({ name: a.name, color: a.col, f: a.f })),
      weave: (kind, side) => { if (!fin) weaveQ = { at: t + 0.02, kind: kind || 'roll', side }; },
      // a boss cutscene mid-fight (Sovereign Protocol's phase changes): every bot and item off the stage until it ends
      offStage: on => { offStage = !!on; },
      pin: p => { pin = p; if (p) { M.p.set(p.x, 0, p.z); M.lift = p.lift; M.v.set(0, 0, 0); M.liftV = 0; } },
      event, update, labels, clear, dispose, variant: (attack, v) => { variants[attack] = v; },
      info: () => ({ variants: { ...variants }, mode, path: path ? path.kind + (path.side ? (path.side > 0 ? '+' : '-') + (path.deep || 0).toFixed(1) : '') : null, fin: fin && fin.mv ? fin.mv.move : null, p: [+M.p.x.toFixed(2), +M.lift.toFixed(2), +M.p.z.toFixed(2)], pow: +pow.toFixed(2), allies: allies.map(a => ({ name: a.name, item: a.item, state: a.state })), raid: H ? H.info() : null, drops: drops.map(d => d.item), crowd: Math.round(crowdN) }),
    };
  }
  return { create, ITEM };
})();
