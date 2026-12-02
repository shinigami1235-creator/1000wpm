// Doom (100-combo special), a fixed mini-film on its own staged set (Gid, 1 Dec 2026): the live arena is put away
// and the same marks, choreography and cameras play every time; only the looks swap in (the boss's current phase
// model, the caster's own bot, the bots of its squad). Timed to Gid's reference: the reactions get as much time as
// the effect. Round 6 (Gid's notes on doom_v1): the orb is born in front of the caster where it can be seen and rises
// into the sky; no lens bend; every bubble holds its bot; a held shot inside the hole; it collapses to a point, one
// twinkle, and an explosion launches everyone back out.
//
// Beats (seconds): 0 the core glows, 1.0 the orb gathers in front of the caster (content), 2.5 it rises into the sky,
// 3.4 the bystanders look at each other, then at us (4.5), worried, 5.6 the boss sees it grow, 7.2 the hole opens and
// pulls, 9.6 bubbles and skids, 11.6 the drag (the bots go in from 11.7), 14.4 inside the hole, 16.4 it collapses to a
// point, 17.0 a single twinkle, 17.25 it explodes and launches everyone out, 17.85 the boss lands, the bubbles bounce
// and pop, 18.4 the caster, content, to 20.0.
(() => {
  const RED = '#ff2a3c', HOT = '#ffd9c0', SHIELDS = ['#5fe8ff', '#8cff58', '#ffb020'];
  // round 7 (Gid on doom_v2): a slower collapse 16.4-17.6, a held point to 18.1, a twinkle at 18.1, the explosion building
  // 18.4-19.9, the launch at 19.9, the landing at 20.5, the final pose held to 23.0
  const DRAIN = [12.0, 12.4, 12.8, 13.2, 13.6, 14.0], IN0 = 14.4, IN1 = 16.4, PT = 17.6, TW = 18.1, BUILD = 18.4, BOOM = 19.9, LAND = 20.5, END = 23.0;
  const SHIELD_AT = [9.7, 10.35, 11.0], SUCK_AT = [11.7, 12.0, 12.3], SPIT_AT = [BOOM + 0.02, BOOM + 0.1, BOOM + 0.18], POP_AT = [LAND + 0.75, LAND + 0.95, LAND + 1.15];
  Cine.register('doom', {
    name: 'Doom', word: 'doom', ready: true, color: '#ff2a3c', line: 'A black hole swallows it, then blows it apart.', power: 2400, len: END * 1000, score: 'doom',
    // the drain grinds at it six times, then the explosion and the landing take the rest
    hits: [...DRAIN.map(t => ({ at: Math.round(t * 1000), power: 80 })), { at: Math.round(LAND * 1000), power: 1920 }],
    run(ctx, S) {
      const THREE = ctx.THREE, V = THREE.Vector3, kit = S.kit, F = S.F, { k, ease, smooth, easeIn, lerp } = S;
      const H = F.H;
      // ---------- the set: fixed marks round the origin, the boss up the -z axis, the bots facing it ----------
      const cy = Math.max(2, F.C.y);
      const D = Math.max(15, H * 0.92);
      const P = (x, y, z) => new V(x, y, z);
      const C = P(0, cy, 0), BM = P(0, 0, -D), CORE = P(0, F.core.y, -D);
      const AM = [P(-3.2, cy, 0.6), P(3.2, cy, 0.6), P(-5.6, cy, -1.2)];
      const AL = [P(-3.8, cy, -3.6), P(3.9, cy, -3.0), P(-7.2, cy, -4.6)];
      // the orb is born in front of the caster, above its shoulder, then rises to where it opens over the set
      const ORB0 = P(0.9, cy + 1.9, 1.0), HOLE_F = P(H * 0.7, H * 1.15, -D - H * 0.5), HOLE = HOLE_F.clone();
      // inside the hole: a place of its own far above the set, closed in by a dark red swirling sphere
      const INSIDE = P(0, 320, -D);
      const R = H * 0.2;
      const own = [];
      const mk = x => (own.push(x), x);
      const root = new THREE.Group(); ctx.scene.add(root);

      // ---------- the hole: a black core, a hot rim, a disk seen nearly edge-on and a long streak ----------
      const core = new THREE.Mesh(mk(new THREE.SphereGeometry(1, 48, 24)), mk(new THREE.MeshBasicMaterial({ color: 0x000000, fog: false })));
      core.renderOrder = 5; root.add(core);
      const bill = (fs, u) => { const m = new THREE.Mesh(mk(new THREE.PlaneGeometry(2, 2)), mk(new THREE.ShaderMaterial({ uniforms: u, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: fs, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }))); m.renderOrder = 6; root.add(m); return m; };
      const rimU = { uK: { value: 0 }, uT: { value: 0 }, uHot: { value: 0 } };
      // the photon ring: white-hot at the edge of the black, red glow falling off outside it
      const rim = bill(`uniform float uK, uT, uHot; varying vec2 vUv;
        void main(){ float r = length(vUv - 0.5) * 2.0 * 3.0; float a = atan(vUv.y - 0.5, vUv.x - 0.5);
          // a hairline edge lands on different pixels each frame and twinkles: never under about a pixel, dimmer by as much
          float w = max(1.0 / 14.0, fwidth(r) * 0.9);
          float edge = exp(-pow((r - 1.02) / w, 2.0)) * (1.0 / 14.0) / w * (0.85 + 0.15 * sin(a * 7.0 + uT * 1.2));
          float glow = exp(-(r - 1.0) * 1.8) * step(1.0, r) * 0.55 + exp(-(r - 1.0) * 6.0) * step(1.0, r) * 0.6;
          vec3 c = mix(vec3(1.0, 0.42, 0.36) * 1.5, vec3(1.0, 0.92, 0.85) * 2.2, uHot) * edge + vec3(1.0, 0.1, 0.13) * glow * (0.6 + 0.4 * uHot);
          gl_FragColor = vec4(c * uK * step(0.98, r) * smoothstep(3.0, 2.2, r), 1.0); }`, rimU);
      const diskU = { uK: { value: 0 }, uT: { value: 0 }, uHot: { value: 0 } };
      const disk = new THREE.Mesh(mk(new THREE.RingGeometry(1.15, 3.6, 96, 1)), mk(new THREE.ShaderMaterial({ uniforms: diskU,
        vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform float uK, uT, uHot; varying vec2 vP;
          float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
          float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
          void main(){ float r = length(vP); float a = atan(vP.y, vP.x);
            float sw = a + uT * (2.2 / r) + r * 1.4, sw2 = a + uT * (0.6 / r) + r * 1.4;
            float bands = n(vec2(sw * 3.0, r * 4.0)) * 0.6 + n(vec2(sw2 * 9.0, r * 11.0)) * 0.4;
            float u = (r - 1.15) / (3.6 - 1.15);
            vec3 c = mix(mix(vec3(1.0, 0.45, 0.36) * 1.5, vec3(1.0, 0.85, 0.7) * 2.0, uHot), vec3(1.0, 0.12, 0.1), smoothstep(0.0, 0.35, u)); c = mix(c, vec3(0.35, 0.02, 0.03), smoothstep(0.35, 1.0, u));
            float al = (0.35 + bands * 0.9) * smoothstep(1.0, 0.0, u) * smoothstep(0.0, 0.04, u);
            gl_FragColor = vec4(c * al * uK, 1.0); }`,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false })));
      disk.renderOrder = 6; root.add(disk);
      // the streak across it: the disk seen edge-on, the way the reference cuts a white line through the black
      const streakU = { uK: { value: 0 }, uHot: { value: 0 } };
      const streak = bill(`uniform float uK, uHot; varying vec2 vUv; void main(){ vec2 p = vUv - 0.5; float w = max(1.0 / 60.0, fwidth(p.y) * 0.9); float a = exp(-pow(p.y / w, 2.0)) * (1.0 / 60.0) / w * smoothstep(0.5, 0.0, abs(p.x)) ; float g = exp(-pow(p.y * 14.0, 2.0)) * smoothstep(0.5, 0.05, abs(p.x)) * 0.35;
        gl_FragColor = vec4((mix(vec3(1.0, 0.45, 0.4) * 1.4, vec3(1.0, 0.9, 0.85) * 1.8, uHot) * a + vec3(1.0, 0.12, 0.12) * g) * uK, 1.0); }`, streakU);
      // the first thing anyone sees: a tiny red four-point glint
      const sc = document.createElement('canvas'); sc.width = sc.height = 128;
      { const g = sc.getContext('2d'); const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.12, 'rgba(255,255,255,.6)'); gr.addColorStop(0.4, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
        g.fillStyle = '#fff'; for (const [w, h] of [[128, 3], [3, 128]]) { const lg = g.createLinearGradient(64 - w / 2, 64 - h / 2, 64 + w / 2, 64 + h / 2); lg.addColorStop(0, 'rgba(255,255,255,0)'); lg.addColorStop(0.5, 'rgba(255,255,255,1)'); lg.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = lg; g.fillRect(64 - w / 2, 64 - h / 2, w, h); } }
      const star = new THREE.Sprite(mk(new THREE.SpriteMaterial({ map: mk(new THREE.CanvasTexture(sc)), color: new THREE.Color(RED).multiplyScalar(2), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false })));
      star.renderOrder = 7; root.add(star);

      // the set's floor: the arena's grid, crisp, fading out into the dark, with a ring of wire pillars far off
      const floorU = { uC: { value: new THREE.Color('#1f8a4c') } };
      const floor = new THREE.Mesh(mk(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2)), mk(new THREE.ShaderMaterial({ uniforms: floorU, extensions: { derivatives: true },
        vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
        fragmentShader: `uniform vec3 uC; varying vec3 vW;
          void main(){ vec2 q = vW.xz / 2.5; vec2 g = abs(fract(q - 0.5) - 0.5) / fwidth(q); float l = 1.0 - min(min(g.x, g.y), 1.0);
            float r = length(vW.xz - vec2(0.0, -8.0)); float fade = smoothstep(95.0, 18.0, r);
            gl_FragColor = vec4(vec3(0.004, 0.007, 0.006) + uC * l * 0.55 * fade, 1.0); }`, fog: false })));
      floor.renderOrder = -2; root.add(floor);
      { const pts = [], e = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), a = e.attributes.position;
        for (let i = 0; i < 34; i++) {
          const ang = i / 34 * Math.PI * 2 + (i % 3) * 0.05, r = 48 + (i * 37 % 23), w = 2 + (i * 13 % 3), h = 3 + (i * 29 % 9);
          for (let j = 0; j < a.count; j++) pts.push(Math.cos(ang) * r + a.getX(j) * w, (a.getY(j) + 0.5) * h, -8 + Math.sin(ang) * r + a.getZ(j) * w);
        }
        e.dispose();
        const pg = mk(new THREE.BufferGeometry()); pg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
        root.add(new THREE.LineSegments(pg, mk(new THREE.LineBasicMaterial({ color: '#2bd46a', transparent: true, opacity: 0.5, fog: false })))); }
      // bubble shields: whole spheres of hex light round each bystander
      const bubMat = col => mk(new THREE.ShaderMaterial({
        uniforms: { uC: { value: new THREE.Color(col) }, uK: { value: 0 }, uT: { value: 0 } },
        vertexShader: 'varying vec3 vN; varying vec3 vV; varying vec3 vP; void main(){ vP = position; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
        fragmentShader: `uniform vec3 uC; uniform float uK, uT; varying vec3 vN; varying vec3 vV; varying vec3 vP;
          float hex(vec2 p){ p.x *= 1.1547; p.y += mod(floor(p.x), 2.0) * 0.5; p = abs(fract(p) - 0.5); return abs(max(p.x * 1.5 + p.y, p.y * 2.0) - 1.0); }
          void main(){ float fr = pow(max(0.0, 1.0 - abs(dot(vN, vV))), 2.2); float e = smoothstep(0.08, 0.0, hex(vec2(atan(vP.z, vP.x) * 3.0, vP.y * 3.2)));
            gl_FragColor = vec4(uC * (0.03 + fr * 0.95 + e * 0.18 * fr + e * 0.06) * uK, 1.0); }`,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }));
      const bubGeo = mk(new THREE.SphereGeometry(1, 32, 16));
      const bubs = SHIELDS.map(c => { const m = new THREE.Mesh(bubGeo, bubMat(c)); m.visible = false; m.renderOrder = 8; root.add(m); return m; });
      // the inside of the hole: a sphere seen from within, dark red, streaked and swirling round the far end
      const inU = { uT: { value: 0 } };
      const inner = new THREE.Mesh(mk(new THREE.SphereGeometry(70, 48, 32)), mk(new THREE.ShaderMaterial({ uniforms: inU, side: THREE.BackSide,
        vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform float uT; varying vec3 vD;
          float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
          float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
          void main(){ float z = vD.z, a = atan(vD.y, vD.x);
            float depth = acos(clamp(-z, -1.0, 1.0)) / 3.1416;           // 0 at the far end, 1 behind us
            float sw = a * 2.0 + log(depth + 0.05) * 5.0 - uT * 1.6;
            float b = n(vec2(sw * 2.0, depth * 9.0 - uT * 2.0)) * 0.6 + n(vec2(sw * 6.0, depth * 25.0 - uT * 3.0)) * 0.4;
            float streak = smoothstep(0.62, 0.8, b);
            vec3 c = mix(vec3(0.02, 0.0, 0.004), vec3(0.32, 0.01, 0.03), smoothstep(0.25, 0.75, b));
            c += vec3(1.0, 0.16, 0.12) * streak * 0.55 * (1.0 - depth * 0.6);
            c += vec3(1.0, 0.5, 0.4) * smoothstep(0.08, 0.0, depth) * 0.6;   // the throat at the far end
            gl_FragColor = vec4(c, 1.0); }`, fog: false })));
      inner.position.copy(INSIDE); inner.rotation.y = Math.PI; inner.visible = false; root.add(inner);

      // ---------- who's who: the caster and the two or three bots of its squad nearest it (bots with a model of
      // their own: a crowd slot has none, and its bubble would be empty) ----------
      const caster = ctx.caster, cg = caster && caster.group, cbot = S.botOf(caster);
      if (cg) S.hold(cg);
      const cgS = cg ? cg.scale.clone() : null;
      const allies = (ctx.allies || []).filter(a => a.slot !== (caster && caster.slot) && a.group && S.botOf(a)).map(a => ({ a, d: a.pos(new V()).distanceTo(F.C) })).sort((x, y) => x.d - y.d).slice(0, 3).map(x => x.a);
      allies.forEach(a => S.hold(a.group));
      const boss = ctx.boss, bg = boss && boss.group;
      if (bg) S.hold(bg);
      const bossR = bg ? bg.rotation.clone() : null, bones = boss && boss.bones;
      const bossS = bg ? bg.scale.clone() : new V(1, 1, 1);
      const yaw0 = bossR ? bossR.y - Math.atan2(F.dir.x, F.dir.z) : 0;
      const liftC = S.lift(cg), liftA = allies.map(a => S.lift(a.group));
      // each bubble sits on its bot's body, measured in the bot's own frame once (the centre of its meshes) and carried
      // through every turn and tumble, so bot and bubble always move as one (Gid on doom_v2: bubbles were drifting off)
      const bodyC = allies.map(a => { const g = a.group, b3 = new THREE.Box3(), bb = new THREE.Box3(); g.updateMatrixWorld(true);
        g.traverse(o => { if (o.isMesh && o.geometry) { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); bb.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld); b3.union(bb); } });
        const c = b3.isEmpty() ? g.position.clone() : b3.getCenter(new V()); const sz = b3.isEmpty() ? 1.2 : b3.getSize(new V()).length() * 0.5;
        return { local: g.worldToLocal(c.clone()), r: Math.max(1.4, sz * 1.08) }; });
      S.stageSet([root, cg, bg, ...allies.map(a => a.group)]);
      F.C.copy(C);   // (the debug read-out of where the caster is on screen)
      if (ctx.scene.background && ctx.scene.background.isColor) ctx.scene.background.setRGB(0.004, 0.006, 0.008);
      if (ctx.scene.fog && ctx.scene.fog.isFog) { ctx.scene.fog.near = 80; ctx.scene.fog.far = 220; ctx.scene.fog.color.setRGB(0.004, 0.006, 0.008); }
      if (S.grade) S.grade.uLensK.value = 0;   // no lens bend in Doom (Gid: it flickered like a lens passing through)
      const camPos = ctx.camera.position;
      const v1 = new V(), v2 = new V(), v3 = new V(), v4 = new V();
      const toHole = AM.map(p => new V().subVectors(HOLE_F, p).setY(0).normalize());
      // where the orb is: born at ORB0, rising along an arc to HOLE_F from 2.5 to 5.9
      function holeAt(t, out) {
        const u = smooth(k(t, 2.5, 5.9));
        out.lerpVectors(ORB0, HOLE_F, u); out.y += Math.sin(u * Math.PI) * H * 0.25;
        if (t < 2.5) out.y += Math.sin(t * 2.4) * 0.06;
        return out;
      }

      // ---------- the shots (fixed: the same every time) ----------
      const RISE0 = holeAt(2.5, new V()); const RISE_D = new V().subVectors(HOLE_F, RISE0).setY(0).normalize();
      S.cam.shots([
        // 0 the caster's core glows: close, from the boss's side
        { at: 0, len: 1.0, cut: 1, pose: (u, t, o) => { o.pos.set(0.9, cy + 0.3, -2.4 + u * 0.15); o.look.set(0.05, cy + 0.05, 0); o.fov = 34; } },
        // 1 the orb gathers above its shoulder, large in frame; the caster, content, below it
        { at: 1.0, len: 1.5, cut: 1, pose: (u, t, o) => { o.pos.set(1.7, cy - 0.2, 4.15); o.look.lerpVectors(C, ORB0, 0.55); o.fov = 46; } },   // held still: a slow dolly made the boss's thin neon lines crawl from pixel to pixel
        // 2 it rises: low beside the caster, tilting up after it as it climbs into the sky over the boss
        // (round 8: from behind its path, so it climbs away from us and the camera only tilts; from the side the camera panned
        // 35 degrees in 0.9 s and the boss's thin neon lines strobed as they slid past)
        { at: 2.5, len: 0.9, cut: 1, pose: (u, t, o) => { o.pos.copy(RISE0).addScaledVector(RISE_D, -4.2); o.pos.y = cy - 0.5; o.look.copy(holeAt(t, v4)); o.fov = 52 + 4 * u; } },
        // 3 the bystanders look at each other, then straight at us, worried; the caster between them, pleased
        { at: 3.4, len: 2.2, cut: 1, pose: (u, t, o) => { o.pos.set(-1.1, cy + 0.35, 6.6 - u * 0.5); o.look.set(-1.1, cy + 0.15, 0); o.fov = 50; } },
        // 4 the boss sees it arrive and grow: low and off to its side, its head and the orb in one frame
        { at: 5.6, len: 1.6, cut: 1, pose: (u, t, o) => { o.pos.set(H * 0.75, H * 0.1, -D + H * 0.55); o.look.lerpVectors(CORE, HOLE_F, 0.42 + 0.05 * u); o.fov = 56; } },
        // 5 wide: the hole opens over the set and the pull starts
        { at: 7.2, len: 2.4, cut: 1, pose: (u, t, o) => { o.pos.set(-H * 0.8, H * 0.32, H * 0.7 - u * 1.5); o.look.set(H * 0.2, H * 0.55, -D * 0.75); o.fov = 58; } },
        // 6-8 quick cuts: each bot throws up its bubble and skids back toward the hole
        { at: 9.6, len: 0.65, cut: 1, pose: (u, t, o) => { o.pos.copy(AM[0]).add(v1.set(-1.6, 0.6, 7.0)); o.look.copy(AM[0]).add(v1.set(0, 0.2, -1.2 * u)); o.fov = 40; } },
        { at: 10.25, len: 0.65, cut: 1, pose: (u, t, o) => { o.pos.copy(AM[1]).add(v1.set(1.6, 0.6, 7.0)); o.look.copy(AM[1]).add(v1.set(0, 0.2, -1.2 * u)); o.fov = 40; } },
        { at: 10.9, len: 0.7, cut: 1, pose: (u, t, o) => { o.pos.set(-1.5, cy + 1.2, 11.5); o.look.set(-1.8, cy + 1.0 + u, -1.5); o.fov = 54; } },
        // 9 the boss dragged up and drained, the bubbles flying in past it
        { at: 11.6, len: 1.4, cut: 1, pose: (u, t, o) => { o.pos.set(H * 0.95, H * 0.12, H * 0.35); o.look.lerpVectors(CORE, HOLE_F, 0.35 + 0.25 * u); o.fov = 56; } },
        // 10 into the hole, close
        { at: 13.0, len: 1.4, cut: 1, pose: (u, t, o) => { o.pos.set(H * 0.15, H * 0.7, -D * 0.15); o.look.copy(HOLE_F).lerp(CORE, 0.1 * (1 - u)); o.fov = 44 - u * 5; } },
        // 11 inside: the boss and the bubbled bots tumbling in the dark red, a slow roll
        { at: IN0, len: IN1 - IN0, cut: 1, pose: (u, t, o) => { o.pos.copy(INSIDE).add(v1.set(Math.sin(u * 0.8) * 3, 3 - u * 2, 27 - u * 3)); o.look.copy(INSIDE); o.fov = 52; o.roll = 0.12 + u * 0.3; } },
        // 12 outside again: it collapses in on itself to a point, and one twinkle
        { at: IN1, len: BUILD - IN1, cut: 1, pose: (u, t, o) => { o.pos.copy(HOLE_F).add(v1.set(-H * 0.85, -H * 0.3, H * 0.95)); o.look.copy(HOLE_F); o.fov = 44 - 6 * smooth(u); } },
        // 13 the explosion builds at the point: slowly closer
        { at: BUILD, len: BOOM - BUILD, cut: 1, pose: (u, t, o) => { o.pos.copy(HOLE_F).add(v1.set(-H * 0.85, -H * 0.3, H * 0.95)).lerp(HOLE_F, 0.12 * ease(u)); o.look.copy(HOLE_F); o.fov = 40; } },
        // 14 the explosion launches everyone out at us and down
        { at: BOOM, len: LAND - BOOM, cut: 1, pose: (u, t, o) => { o.pos.copy(HOLE_F).add(v1.set(-H * 1.0, -H * 0.45, H * 1.15)); o.look.lerpVectors(HOLE_F, CORE, 0.25 + 0.45 * u); o.fov = 54; } },
        // 15 it lands: wide and low
        { at: LAND, len: 0.55, cut: 1, pose: (u, t, o) => { o.pos.set(-H * 0.75, H * 0.12, H * 0.45); o.look.set(0, H * 0.4, -D * 0.8); o.fov = 54; } },
        // 16 the caster in front, proud; the bots popping out of their bubbles behind it, dizzy, the boss reeling (held)
        { at: LAND + 0.55, len: END - LAND - 0.55, cut: 1, pose: (u, t, o) => { o.pos.set(1.5, cy + 0.4, 3.8 + 0.3 * u); o.look.set(-0.8, cy + 1.4, -6); o.fov = 52; } },
      ]);

      // ---------- frame ----------
      let trailN = 0, glowF = null, boomed = false, landed = false, twinkled = false, buildF = null, buildH = null;
      const popped = [false, false, false];
      // where bystander i is, whether it (and its bubble) shows, and how much of its bubble
      function botAt(i, t, pull, out) {
        const sAt = SHIELD_AT[i], su = SUCK_AT[i], sp = SPIT_AT[i];
        let bub = smooth(k(t, sAt, sAt + 0.25)), vis = true, spin = 0;   // up over 0.25 s: in 0.12 s it lit a close shot like a flash
        if (t < su) {
          const skid = pull * (0.5 + 1.1 * ease(k(t, sAt, sAt + 0.5)));
          out.copy(AM[i]).addScaledVector(toHole[i], 1.4 * skid); out.x += Math.sin(t * 14 + i) * 0.05 * pull;
          // during the orb's birth they stand back and wide, out of its shot; they come to their marks while it rises
          const back = t < 3.4 ? 1 : 0; out.x *= 1 + 0.6 * back; out.z -= 3 * back;
        } else if (t < IN0) {
          // dragged off its feet and up into the hole, still in its bubble
          const u = k(t, su, su + 2.0);
          v4.copy(AM[i]).addScaledVector(toHole[i], 1.4 * 1.6); out.lerpVectors(v4, HOLE_F, easeIn(u)); out.y += Math.sin(u * Math.PI) * 3;
          spin = u * 9; vis = u < 0.97;
        } else if (t < IN1) {
          // inside: tumbling round the boss
          const a = i * 2.1 + t * 0.9, rr = 9 + 1.5 * Math.sin(t * 1.3 + i);
          out.copy(INSIDE).add(v4.set(Math.cos(a) * rr, Math.sin(a * 1.3 + i) * 4, Math.sin(a) * rr * 0.6 + 2));
          spin = t * 3 + i;
        } else if (t < sp) { vis = false; out.copy(HOLE_F); }
        else {
          const u = k(t, sp, sp + 0.65), land = sp + 0.65;
          out.lerpVectors(HOLE_F, AL[i], u < 1 ? u : 1); out.y += Math.sin(Math.min(1, u) * Math.PI) * 4;
          if (t > land) out.y += Math.abs(Math.sin((t - land) * 9)) * 1.1 * Math.exp(-(t - land) * 3.5);
          spin = (1 - Math.min(1, u)) * 6;
          bub = 1 - k(t, POP_AT[i], POP_AT[i] + 0.15);
        }
        return { bub, vis, spin };
      }
      function update(t, dt) {
        const shot = S.cam.index();
        holeAt(t, HOLE);
        const inside = t >= IN0 && t < IN1;
        inner.visible = inside; inU.uT.value = t;
        // the orb's size: born 1.0 to 2.1, smaller as it rises away, opening from 5.9 to 8.6, collapsing to a point 16.4 to 17.05
        const rBirth = 0.5 * smooth(k(t, 1.0, 2.2));
        const rArr = lerp(rBirth, R * 0.07, smooth(k(t, 2.5, 5.9)));
        const open = easeIn(k(t, 5.9, 8.6)), col = smooth(k(t, IN1, PT));
        const r = lerp(rArr, R, open) * (1 + 0.05 * Math.sin(t * 3) * k(t, 8.6, 9.0)) * (1 - col * 0.995);
        const on = t > 1.0 && t < PT && !inside;
        // the disk's band is there from its birth and grows with it (Gid on doom_v2)
        core.visible = rim.visible = disk.visible = streak.visible = on && r > 0.02;
        core.position.copy(HOLE); core.scale.setScalar(r);
        rim.position.copy(HOLE); rim.scale.setScalar(r * 3); rim.quaternion.copy(ctx.camera.quaternion);
        const hot = smooth(k(t, 2.6, 5.0)), near = lerp(0.6, 1, hot);
        rimU.uK.value = smooth(k(t, 1.1, 2.0)); rimU.uT.value = t; rimU.uHot.value = diskU.uHot.value = streakU.uHot.value = hot;
        disk.position.copy(HOLE); disk.scale.setScalar(r); diskU.uK.value = (0.75 * smooth(k(t, 1.2, 2.2)) * near + 0.25 * k(t, 6.4, 8.2)) * (1 - k(t, 17.2, PT)); diskU.uT.value = t;
        v2.copy(camPos).sub(HOLE).normalize();
        disk.quaternion.setFromUnitVectors(v3.set(0, 0, 1), v1.copy(F.up).addScaledVector(v2, 0.35).normalize());
        streak.position.copy(HOLE); streak.quaternion.copy(ctx.camera.quaternion); streak.rotateZ(-0.18);
        streak.scale.set(r * 6.5, r * 6.5, 1); streakU.uK.value = 0.75 * smooth(k(t, 1.3, 2.3)) * lerp(0.5, 1, hot) * (1 - k(t, 17.1, 17.5));
        // the glint marks it while it is small and far (the boss's shot), then one twinkle where it collapsed
        const pt = (t > 4.4 && t < 7 ? k(t, 4.4, 4.8) * (1 - k(t, 6.4, 7.0)) : 0) + (t > PT - 0.05 && t < TW ? 0.75 : 0) + (t >= TW && t < BUILD ? 0.75 + Math.sin(k(t, TW, BUILD) * Math.PI) * 1.1 : 0);
        star.visible = pt > 0.01; star.position.copy(HOLE);
        star.scale.setScalar((t < 8 ? 1.0 : 3.2) * pt * (camPos.distanceTo(HOLE) / 30)); if (t >= TW && t < BUILD) star.material.rotation = k(t, TW, BUILD) * 0.8;
        star.material.opacity = Math.min(1, pt);
        if (!twinkled && t >= TW) { twinkled = true; kit.ring(HOLE_F, null, HOT, 0.3, H * 0.25, 0.2, 0.05); }

        // the explosion builds at the point for 1.5 s: a hot core swelling, rays reaching out, the ground starting to shake
        if (t >= BUILD && t < BOOM) {
          const b = k(t, BUILD, BOOM), e = easeIn(b);
          if (!buildF) { buildF = kit.flare(HOLE_F, RED, 1, 1, 1); buildF.hold = true; buildH = kit.flare(HOLE_F, HOT, 1, 1, 1); buildH.hold = true; }
          buildF.m.visible = buildH.m.visible = true;
          buildF.m.scale.setScalar(H * (0.06 + 0.5 * e) * (1 + 0.04 * Math.sin(t * 15))); buildF.m.material.opacity = 0.5 + 0.4 * b;
          buildH.m.scale.setScalar(H * (0.02 + 0.16 * e)); buildH.m.material.opacity = 0.4 + 0.5 * b;
          if (dt > 0) for (let i = 0; i < 1 + 5 * b; i++) { v2.randomDirection(); kit.line(v1.copy(HOLE_F).addScaledVector(v2, H * 0.04), v2.multiplyScalar(6 + 26 * b), Math.random() < 0.4 ? HOT : RED, 0.25 + 0.4 * b, 0.05 + 0.08 * b, 0.35, { a: 0.85 }); }
          if (dt > 0 && Math.random() < 0.5 * b) kit.ring(HOLE_F, null, RED, H * (0.5 - 0.3 * b), 0.05, 0.35, 0.06);
          S.shake(0.25 + 0.6 * e);
        } else if (buildF && t >= BOOM) { buildF.hold = buildH.hold = false; buildF.m.visible = buildH.m.visible = false; buildF = null; }
        // the birth: red light and dark motes gathering into it from round the caster
        // (round 8, Gid: flicker at 1-2 s: they flew 3 units a second past a camera 3.4 units away, some right past the lens)
        if (t > 1.0 && t < 2.4 && dt > 0) {
          v3.copy(camPos).sub(HOLE).normalize();
          for (let i = 0; i < 2; i++) {
            v2.randomDirection(); const d = v2.dot(v3); if (d > 0) v2.addScaledVector(v3, -2 * d);
            v2.multiplyScalar(1.5 + Math.random() * 1.0); v1.copy(HOLE).add(v2);
            if (i) kit.spawn('glow', v1, v2.multiplyScalar(-0.8), Math.random() < 0.3 ? HOT : RED, 0.09 + Math.random() * 0.05, 1.15, { a: 0.6, fadeIn: 0.35 });
            else kit.line(v1, v2.multiplyScalar(-0.95), '#ff5a64', 0.14, 0.03, 0.95, { a: 0.45, fadeIn: 0.3 });
          }
        }
        // a thin red trail behind it as it rises
        if (t > 2.5 && t < 5.9 && dt > 0 && (trailN = (trailN + 1) % 2) === 0) { holeAt(t - 0.12, v3); kit.spawn('glow', v1.copy(v3).add(v2.randomDirection().multiplyScalar(r * 0.4)), v2.set(0, -0.6, 0), RED, Math.max(0.09, r * 0.35), 0.9, { a: 0.35, fadeIn: 0.3 }); }

        // the sky and the grade go red as it opens (crisp: a small glow, a light tint)
        const red = k(t, 6.0, 8.6) * (1 - k(t, BOOM, LAND + 1.5));
        kit.sky.k = red * 0.95; kit.sky.top.set('#060102'); kit.sky.horizon.set('#1c0306'); kit.sky.glow.set(RED).multiplyScalar(0.4 * open * open * (1 - col));
        kit.sky.glowDir.copy(HOLE).sub(camPos).normalize(); kit.sky.glowW = 0.09; kit.sky.cloud = 0.7; kit.sky.cloudC.set('#1e0306');
        floorU.uC.value.set('#1f8a4c').lerp(S.col.set('#8a1f2c'), red);
        if (S.grade) {
          const G = S.grade;
          G.uTint.value.set('#ff5a64'); G.uTintK.value = red * 0.12 + (inside ? 0.1 : 0);
          G.uDark.value = red * 0.15 + (t > IN1 && t < BOOM ? 0.25 * k(t, IN1, PT) : 0);
          G.uVig.value = 0.42 + red * 0.2 + (inside ? 0.15 : 0);
          G.uLensK.value = 0;
          G.uSat.value = 1.12 - 0.08 * red;
        }
        S.light(RED, inside ? 0.7 : 0.35 * red, inside ? 0.85 : 1 - 0.2 * red);
        // the cut from the dark sky of the rise to the lit bystanders comes up out of the dark over a quarter second (a hard
        // cut onto a much brighter shot reads as a flicker)
        // (the same at 13.0, into the lit hole, and at 21.05, onto the lit end shot)
        S.dip = 0;
        for (const [c0, dk] of [[3.4, 0.6], [13.0, 0.45], [LAND + 0.55, 0.6]]) if (t >= c0 && t < c0 + 0.3) S.dip = Math.max(S.dip, dk * (1 - smooth(k(t, c0, c0 + 0.3))));

        // ---------- the pull ----------
        const pull = k(t, 8.0, 9.0) * (1 - k(t, 14.2, 14.4));
        kit.attract.on = t > 7.8 && t < IN0; kit.attract.at.copy(HOLE);
        kit.attract.k = 28 * pull; kit.attract.swirl = 3 * pull; kit.attract.kill = r * 1.1 + 0.4;
        if (pull > 0.02 && dt > 0) {
          const n = Math.ceil(7 * pull * (kit.quality() < 0.7 ? 0.5 : 1));
          for (let i = 0; i < n; i++) {
            const a = Math.random() * Math.PI * 2, rr = 6 + Math.random() * 26;
            v1.set(Math.cos(a) * rr, 0.3 + Math.random() * 3, -D * 0.5 + Math.sin(a) * rr);
            if (i % 3 === 0) kit.spawn('dust', v1, v2.set(0, 1.5, 0), Math.random() < 0.5 ? '#1c1418' : '#3a2025', 0.5 + Math.random() * 0.5, 3, { pull: 1, a: 0.7, fadeIn: 0.3 });
            else if (i % 3 === 1) kit.line(v1, v2.set(0, 3, 0), Math.random() < 0.3 ? HOT : '#ff6f78', 0.12, 0.08, 2.5, { pull: 1, a: 0.45 });
            else kit.spawn('glow', v1, v2.set(0, 2, 0), RED, 0.3 + Math.random() * 0.25, 2.5, { pull: 1, a: 0.55, fadeIn: 0.3 });
          }
          if (Math.random() < pull * 0.15) { const a = Math.random() * 6.28, rr = 4 + Math.random() * 12; const d = kit.rock(v1.set(Math.cos(a) * rr, 0.5, -D * 0.6 + Math.sin(a) * rr), v2.set(0, 6, 0), 0.25 + Math.random() * 0.5, 4, 0.2); d.pullTo = HOLE; d.pullK = 140; }
        }
        // inside: red streaks wheeling round past the camera
        if (inside && dt > 0) for (let i = 0; i < 2; i++) { const a = Math.random() * 6.28, rr = 12 + Math.random() * 22; v1.copy(INSIDE).add(v2.set(Math.cos(a) * rr, Math.sin(a) * rr, (Math.random() - 0.5) * 30)); kit.line(v1, v2.set(-Math.sin(a), Math.cos(a), -0.6).multiplyScalar(9 + Math.random() * 5), Math.random() < 0.3 ? HOT : RED, 0.25, 0.1, 1.0, { a: 0.5 }); }
        S.shake(pull * 0.2 + (t > 11.6 && t < IN0 ? 0.12 : 0) + (inside ? 0.08 : 0));

        // ---------- the caster: content, unbothered ----------
        if (cg) {
          cg.position.copy(C); cg.position.y += Math.sin(t * 1.6) * 0.04 - liftC;
          if (caster.place) caster.place(cg.position);
          if (t < 1.0) S.face(cg, BM, 1);
          else if (shot === 1 || shot === 3 || shot === 16) S.face(cg, v1.set(camPos.x, cy, camPos.z), 1);   // turned at the cut: a half turn in 0.4 s on screen smeared its face
          else S.face(cg, HOLE_F, 1);
          if (t < 1.4) { v1.set(camPos.x, C.y, camPos.z).sub(C).setY(0).normalize().multiplyScalar(0.9).add(C); v1.y -= 0.45; if (!glowF) { glowF = kit.flare(v1, RED, 0.2, 1, 1); glowF.hold = true; } glowF.m.position.copy(v1); glowF.m.scale.setScalar(0.15 + 0.55 * smooth(k(t, 0, 0.9))); glowF.m.material.opacity = smooth(k(t, 0, 0.3)) * (1 - smooth(k(t, 0.7, 0.98))); glowF.m.visible = t < 0.99; }
          else if (glowF) { glowF.m.visible = false; glowF.hold = false; }
          cg.rotation.z = t > 3.4 && t < 5.6 ? Math.sin((t - 3.4) * 4) * 0.06 : 0;
          // proud at the end: a little lift, chest out (a touch bigger), a slow bob
          { const pr = ease(k(t, LAND + 0.6, LAND + 1.1)); cg.position.y += 0.3 * pr + Math.sin(t * 2.2) * 0.05 * pr; cg.scale.copy(cgS).multiplyScalar(1 + 0.07 * pr); cg.rotation.x = -0.12 * pr; }
          if (cbot) S.faceOf(cbot, t < 1.0 ? 'smug' : 'content');
        }

        // ---------- the bystanders: each always inside its own bubble once it is up ----------
        allies.forEach((a, i) => {
          if (i > 2) return;
          const st = botAt(i, t, pull, v1);
          a.group.visible = st.vis;
          const other = i === 0 ? AM[1] : AM[0];
          if (t < 3.4) S.face(a.group, t > 2.5 ? HOLE : v2.set(0, cy, -D), 1);
          else if (t < 5.6) {
            // at each other, then a snap round to look straight at us
            if (t < 4.5) S.face(a.group, other, 1);
            else S.face(a.group, v2.set(camPos.x, cy, camPos.z), ease(k(t, 4.5, 4.72)));
            a.group.rotation.z = Math.sin(t * 9 + i) * 0.04 * k(t, 4.7, 4.9);
            a.group.rotation.x = t > 4.7 ? -0.12 : 0;
          } else if (t < SHIELD_AT[i]) S.face(a.group, HOLE, 1);
          else S.face(a.group, v2.set(camPos.x, cy, camPos.z), 1);
          if (st.spin) { a.group.rotation.x += st.spin * 0.9; a.group.rotation.z += st.spin * 0.5; }
          else if (t > SHIELD_AT[i] && t < IN0) a.group.rotation.x = -0.35 * pull + Math.sin(t * 12 + i) * 0.05 * pull;
          if (t > POP_AT[i]) a.group.rotation.z = Math.sin((t - POP_AT[i]) * 6) * 0.15 * Math.exp(-(t - POP_AT[i]) * 1.2);
          // put it so that its body's centre is at v1, whatever its rotation
          a.group.updateMatrix(); v4.copy(bodyC[i].local).applyQuaternion(a.group.quaternion).multiply(a.group.scale);
          a.group.position.copy(v1).sub(v4); a.place(a.group.position);
          const b = S.botOf(a);
          if (b) S.faceOf(b, t < 3.4 ? 'confused' : t < 9.6 ? 'worried' : t < IN1 ? 'scared' : t < BOOM ? 'confused' : ['dizzyX', 'dizzySpiral', 'dizzyMix'][i % 3]);
          // little stars circling its head once it's out, until the end
          if (t > SPIT_AT[i] + 0.3 && st.vis && dt > 0) for (let j = 0; j < 3; j++) { const a = t * 4 + j * 2.09 + i; v2.copy(v1).add(v4.set(Math.cos(a) * 0.9, 1.25 + 0.1 * Math.sin(a * 2), Math.sin(a) * 0.9)); kit.spawn('glow', v2, v4.set(0, 0, 0), j % 2 ? '#ffe27a' : '#fff3b0', 0.22, 0.05, { glyph: 13, a: 0.95 }); }
          const m = bubs[i];
          m.visible = st.bub > 0.01 && st.vis; m.position.copy(v1); m.scale.setScalar(bodyC[i].r * (1 + 0.3 * k(t, POP_AT[i], POP_AT[i] + 0.15)));
          m.rotation.y = t * 2 + st.spin; m.rotation.x = st.spin * 0.6;
          m.material.uniforms.uK.value = st.bub * (0.85 + 0.15 * Math.sin(t * 9 + i)); m.material.uniforms.uT.value = t;
          if (st.bub > 0.5 && pull > 0.3 && t < SUCK_AT[i] && dt > 0 && Math.random() < 0.5) { v3.copy(v1).setY(Math.max(0.1, v1.y - 1.6)); kit.line(v3, v2.copy(toHole[i]).multiplyScalar(-(4 + Math.random() * 3)).setY(1.5), '#ffd08a', 0.05, 0.03, 0.35, { a: 0.9, grav: 8 }); }
          if (!popped[i] && t >= POP_AT[i]) { popped[i] = true; kit.ring(v1, null, SHIELDS[i], 1.7, 2.8, 0.25, 0.08); for (let j = 0; j < 16; j++) kit.spawn('glow', v1, v2.randomDirection().multiplyScalar(5), SHIELDS[i], 0.12, 0.4, { drag: 2 }); }
        });
        for (let i = allies.length; i < 3; i++) bubs[i].visible = false;

        // ---------- the boss: looks up, dragged and drained in, tumbling inside, launched out, staggered ----------
        if (bg) {
          const up = k(t, 5.9, 6.9), lift = easeIn(k(t, 11.6, 14.3)), sp = k(t, BOOM, LAND);
          const list = [];
          // braced, one forearm over its face, not both arms up (Gid, 2 Dec); a small recoil shudder at about 1.6 Hz
          if (t > 8.5 && t < IN1) list.push(['cineBrace', (inside ? 0.7 : 0.9 * pull) * (0.92 + 0.08 * Math.sin(t * 10))]);
          if (t >= BOOM) list.push(['reel', Math.min(1, k(t, LAND - 0.1, LAND + 0.2)) * (1 - 0.35 * k(t, LAND + 1, END))]);
          if (list.length && boss.pose) boss.pose(list);
          if (bones && bones.head && t < 11.6) bones.head.rotation.x -= 0.5 * up;
          const yaw = yaw0 + 0.35 * up;
          v2.subVectors(HOLE_F, BM).setY(0).normalize();
          if (t < IN0) {
            bg.visible = t < 14.3;
            bg.position.copy(BM).addScaledVector(v2, 1.2 * pull).addScaledVector(F.up, 1.0 * pull);
            bg.position.lerp(v1.copy(HOLE_F).addScaledVector(F.up, -F.core.y * 0.4), lift);
            const sq = 1 - 0.92 * lift;
            bg.scale.set(bossS.x * sq * (1 - 0.25 * lift), bossS.y * sq * (1 + 0.6 * lift), bossS.z * sq * (1 - 0.25 * lift));
            if (bossR) { bg.rotation.copy(bossR); bg.rotation.y = yaw + lift * 3.5 + Math.sin(t * 11) * 0.02 * pull; bg.rotation.z += lift * 0.6; }
          } else if (inside) {
            // tumbling slowly in the middle of the dark
            bg.visible = true; bg.scale.copy(bossS).multiplyScalar(0.42);
            bg.position.copy(INSIDE).add(v1.set(0, -F.core.y * 0.42 * 0.5, -2));
            if (bossR) { bg.rotation.copy(bossR); bg.rotation.x = (t - IN0) * 0.9; bg.rotation.y = yaw0 + (t - IN0) * 0.6; bg.rotation.z = Math.sin(t * 1.4) * 0.4; }
          } else if (t < BOOM) bg.visible = false;
          else {
            bg.visible = true;
            const e = ease(sp);
            bg.position.lerpVectors(v1.copy(HOLE_F).addScaledVector(F.up, -F.core.y * 0.4), BM, sp < 1 ? sp * (0.7 + 0.3 * sp) : 1);
            bg.scale.copy(bossS).multiplyScalar(0.8 + 0.2 * e);
            const st = t - LAND, wob = st > 0 ? Math.sin(st * 7) * Math.exp(-st * 1.6) : 0;
            if (bossR) { bg.rotation.copy(bossR); bg.rotation.y = yaw0 + (1 - e) * 2.5; bg.rotation.x += 0.16 * k(t, LAND, LAND + 0.2) * (1 - 0.5 * k(t, LAND + 1, END)) + wob * 0.08; bg.rotation.z += wob * 0.1; }
            bg.position.y -= st > 0 && st < 0.25 ? Math.sin(st / 0.25 * Math.PI) * 0.8 : 0;
          }
        }
        // the drain: streams of red from the boss into the hole
        if (t > 11.6 && t < 14.3 && dt > 0 && bg) for (let i = 0; i < 2; i++) { v1.copy(bg.position).add(v2.set((Math.random() - 0.5) * 6, F.core.y * 0.5 * bg.scale.y / Math.max(0.01, bossS.y) + (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4)); kit.line(v1, v2.subVectors(HOLE_F, v1).multiplyScalar(1.1), Math.random() < 0.3 ? HOT : RED, 0.3, 0.14, 0.8, { a: 0.6 }); }

        // ---------- the collapse, the twinkle, the explosion ----------
        if (t > IN1 && t < PT && dt > 0) for (let i = 0; i < 6; i++) { v1.copy(HOLE_F).add(v2.randomDirection().multiplyScalar(R * 2.5)); kit.line(v1, v3.subVectors(HOLE_F, v1).multiplyScalar(4), HOT, 0.1, 0.05, 0.25, { a: 0.8 }); }
        if (!boomed && t >= BOOM) {
          boomed = true;
          S.flash(RED, 0.6); S.shake(1.1);
          kit.flare(HOLE_F, RED, H * 0.6, 0.5, 0.9); kit.flare(HOLE_F, HOT, H * 0.2, 0.25, 0.8);
          kit.ring(HOLE_F, null, HOT, 0.5, H * 0.7, 0.5, 0.05); kit.ring(HOLE_F, null, RED, 0.5, H * 0.9, 0.7, 0.07);
          for (let i = 0; i < 160; i++) { v2.randomDirection().multiplyScalar(12 + Math.random() * 22); kit.spawn('glow', HOLE_F, v2, Math.random() < 0.25 ? HOT : RED, 0.2 + Math.random() * 0.35, 1.2 + Math.random(), { drag: 1.2, grav: 3 }); }
          for (let i = 0; i < 30; i++) { v2.randomDirection().multiplyScalar(6 + Math.random() * 8); kit.spawn('dust', HOLE_F, v2, '#2a0a10', 2 + Math.random() * 2, 1.8, { drag: 1.4, grow: 2, a: 0.5 }); }
        }
        if (!landed && t >= LAND) {
          landed = true;
          S.shake(1.3);
          kit.ring(v1.copy(BM).setY(0.2), F.up, RED, 1, H * 2.0, 1.2, 0.06); kit.ring(v1, F.up, HOT, 1, H * 1.3, 0.8, 0.1);
          for (let i = 0; i < 36; i++) { v2.randomDirection(); v2.y = Math.abs(v2.y) * 0.4; kit.rock(v1.copy(BM).setY(1), v2.multiplyScalar(8 + Math.random() * 12), 0.25 + Math.random() * 0.6, 2.5, 0.7, 16); }
          for (let i = 0; i < 26; i++) { v2.randomDirection(); v2.y = Math.abs(v2.y) * 0.3; kit.spawn('dust', v1.copy(BM).setY(1).addScaledVector(v2, 2), v2.multiplyScalar(6), '#2a1418', 2.5 + Math.random() * 2, 2.6, { drag: 1.3, grow: 1.8, a: 0.55 }); }
          if (boss && boss.react) boss.react('break', 1920);
        }
        // scorched: smoke and embers rising off it after it lands
        if (t > LAND && dt > 0 && bg) for (let i = 0; i < 3; i++) {
          v1.copy(CORE).add(v2.set((Math.random() - 0.5) * H * 0.4, (Math.random() - 0.5) * H * 0.5, (Math.random() - 0.5) * H * 0.2));
          if (i === 0) kit.spawn('dust', v1, v2.set(0, 1.5 + Math.random(), 0), '#1a1214', 1.2 + Math.random(), 2.4, { grow: 2, a: 0.45, drag: 0.4 });
          else kit.spawn('glow', v1, v2.set((Math.random() - 0.5), 1 + Math.random() * 2, 0), Math.random() < 0.5 ? '#ff6a4a' : RED, 0.1, 1.6, { a: 0.8 });
        }
      }
      return {
        update,
        dispose() { ctx.scene.remove(root); own.forEach(x => x.dispose && x.dispose()); },
      };
    },
  });
})();
