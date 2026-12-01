// Doom (100-combo special), a fixed mini-film on its own staged set (Gid, 1 Dec 2026): the live arena is put away
// and the same marks, choreography and cameras play every time; only the looks swap in (the boss's current phase
// model, the caster's own bot, the bots of its squad). Timed to Gid's reference: the reactions get as much time as
// the effect. The caster's core glows and it turns to us, content; a black dot hangs in the sky. The bystander bots
// look at each other, then straight at the camera, worried. The boss sees the dot grow; it opens into a hole and
// pulls. Each bot throws up its own bubble shield, skids, and gets sucked into the hole with the boss, still in its
// bubble (which is why they come to no harm). The hole collapses and spits everyone back out: the bots unhurt in
// their bubbles, the boss scorched and staggered. Then it cuts back to the live fight, where the boss is staggered.
// Doom is a special, not a finisher: the fight goes on with a big chunk of its HP gone.
//
// Beats (seconds): 0 the core glows, 1.0 the turn and the smile, the dot, 2.3 the worried looks (at each other,
// then at us from 3.5), 5.0 the boss sees it grow, 7.3 the hole opens and pulls, 10.5 bubbles and skids,
// 12.4 the bots go in, 12.5 to 16.3 the boss is dragged and drained in, 16.5 the collapse, 17.0 spat out,
// 17.6 the boss lands, 17.7 the bubbles bounce down and pop, 18.1 the caster, content, to 20.0.
(() => {
  const RED = '#ff2a3c', HOT = '#ffd9c0', SHIELDS = ['#5fe8ff', '#8cff58', '#ffb020'];
  const DRAIN = [13.0, 13.6, 14.2, 14.8, 15.4, 16.0];
  const SHIELD_AT = [10.6, 11.25, 11.85], SUCK_AT = [12.4, 12.9, 13.4], SPIT_AT = [17.05, 17.17, 17.29], POP_AT = [18.55, 18.75, 18.95];
  Cine.register('doom', {
    name: 'Doom', word: 'doom', power: 2400, len: 20000, score: 'doom',
    // the drain grinds at it six times, then the spit and the landing take the rest
    hits: [...DRAIN.map(t => ({ at: Math.round(t * 1000), power: 80 })), { at: 17600, power: 1920 }],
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
      const HOLE = P(H * 0.7, H * 1.15, -D - H * 0.5);
      const R = H * 0.2;
      const own = [];
      const mk = x => (own.push(x), x);
      const root = new THREE.Group(); ctx.scene.add(root);

      // ---------- the hole: a black core, a hot rim, a disk seen nearly edge-on and a long streak ----------
      const core = new THREE.Mesh(mk(new THREE.SphereGeometry(1, 48, 24)), mk(new THREE.MeshBasicMaterial({ color: 0x000000, fog: false })));
      core.renderOrder = 5; root.add(core);
      const bill = (fs, u) => { const m = new THREE.Mesh(mk(new THREE.PlaneGeometry(2, 2)), mk(new THREE.ShaderMaterial({ uniforms: u, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: fs, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }))); m.renderOrder = 6; root.add(m); return m; };
      const rimU = { uK: { value: 0 }, uT: { value: 0 } };
      // the photon ring: white-hot at the edge of the black, red glow falling off outside it
      const rim = bill(`uniform float uK, uT; varying vec2 vUv;
        void main(){ float r = length(vUv - 0.5) * 2.0 * 3.0; float a = atan(vUv.y - 0.5, vUv.x - 0.5);
          float edge = exp(-pow((r - 1.02) * 14.0, 2.0)) * (0.85 + 0.15 * sin(a * 7.0 + uT * 3.0));
          float glow = exp(-(r - 1.0) * 1.8) * step(1.0, r) * 0.55 + exp(-(r - 1.0) * 6.0) * step(1.0, r) * 0.6;
          vec3 c = vec3(1.0, 0.92, 0.85) * edge * 2.2 + vec3(1.0, 0.1, 0.13) * glow;
          gl_FragColor = vec4(c * uK * step(0.98, r), 1.0); }`, rimU);
      const diskU = { uK: { value: 0 }, uT: { value: 0 } };
      const disk = new THREE.Mesh(mk(new THREE.RingGeometry(1.15, 3.6, 96, 1)), mk(new THREE.ShaderMaterial({ uniforms: diskU,
        vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform float uK, uT; varying vec2 vP;
          float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
          float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
          void main(){ float r = length(vP); float a = atan(vP.y, vP.x);
            float sw = a + uT * (2.2 / r) + r * 1.4;
            float bands = n(vec2(sw * 3.0, r * 4.0)) * 0.6 + n(vec2(sw * 9.0, r * 11.0)) * 0.4;
            float u = (r - 1.15) / (3.6 - 1.15);
            vec3 c = mix(vec3(1.0, 0.85, 0.7) * 2.0, vec3(1.0, 0.12, 0.1), smoothstep(0.0, 0.35, u)); c = mix(c, vec3(0.35, 0.02, 0.03), smoothstep(0.35, 1.0, u));
            float al = (0.35 + bands * 0.9) * smoothstep(1.0, 0.0, u) * smoothstep(0.0, 0.04, u);
            gl_FragColor = vec4(c * al * uK, 1.0); }`,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false })));
      disk.renderOrder = 6; root.add(disk);
      // the streak across it: the disk seen edge-on, the way the reference cuts a white line through the black
      const streakU = { uK: { value: 0 } };
      const streak = bill(`uniform float uK; varying vec2 vUv; void main(){ vec2 p = vUv - 0.5; float a = exp(-pow(p.y * 60.0, 2.0)) * smoothstep(0.5, 0.0, abs(p.x)) ; float g = exp(-pow(p.y * 14.0, 2.0)) * smoothstep(0.5, 0.05, abs(p.x)) * 0.35;
        gl_FragColor = vec4((vec3(1.0, 0.9, 0.85) * a * 1.8 + vec3(1.0, 0.12, 0.12) * g) * uK, 1.0); }`, streakU);
      // the first thing anyone sees: a tiny red four-point glint
      const sc = document.createElement('canvas'); sc.width = sc.height = 128;
      { const g = sc.getContext('2d'); const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.12, 'rgba(255,255,255,.6)'); gr.addColorStop(0.4, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
        g.fillStyle = '#fff'; for (const [w, h] of [[128, 3], [3, 128]]) { const lg = g.createLinearGradient(64 - w / 2, 64 - h / 2, 64 + w / 2, 64 + h / 2); lg.addColorStop(0, 'rgba(255,255,255,0)'); lg.addColorStop(0.5, 'rgba(255,255,255,1)'); lg.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = lg; g.fillRect(64 - w / 2, 64 - h / 2, w, h); } }
      const star = new THREE.Sprite(mk(new THREE.SpriteMaterial({ map: mk(new THREE.CanvasTexture(sc)), color: new THREE.Color(RED).multiplyScalar(2), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false })));
      star.renderOrder = 7; star.position.copy(HOLE); root.add(star);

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
          void main(){ float fr = pow(1.0 - abs(dot(vN, vV)), 2.2); float e = smoothstep(0.08, 0.0, hex(vec2(atan(vP.z, vP.x) * 3.0, vP.y * 3.2)));
            gl_FragColor = vec4(uC * (0.03 + fr * 0.95 + e * 0.18 * fr + e * 0.06) * uK, 1.0); }`,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }));
      const bubGeo = mk(new THREE.SphereGeometry(1, 32, 16));
      const bubs = SHIELDS.map(c => { const m = new THREE.Mesh(bubGeo, bubMat(c)); m.visible = false; m.renderOrder = 8; root.add(m); return m; });

      // ---------- who's who: the caster and the two or three bots of its squad nearest it ----------
      const caster = ctx.caster, cg = caster && caster.group, cbot = S.botOf(caster);
      if (cg) S.hold(cg);
      const allies = (ctx.allies || []).filter(a => a.slot !== (caster && caster.slot)).map(a => ({ a, d: a.pos(new V()).distanceTo(F.C) })).sort((x, y) => x.d - y.d).slice(0, 3).map(x => x.a);
      allies.forEach(a => { if (a.group) S.hold(a.group); });
      const boss = ctx.boss, bg = boss && boss.group;
      if (bg) S.hold(bg);
      const bossR = bg ? bg.rotation.clone() : null, bones = boss && boss.bones;
      const bossS = bg ? bg.scale.clone() : new V(1, 1, 1);
      // the boss faces down the set toward the bots (+z)
      const yaw0 = bossR ? bossR.y - Math.atan2(F.dir.x, F.dir.z) : 0;
      const liftC = S.lift(cg), liftA = allies.map(a => S.lift(a.group));
      S.stageSet([root, cg, bg, ...allies.map(a => a.group)]);
      F.C.copy(C);   // (the debug read-out of where the caster is on screen)
      if (ctx.scene.background && ctx.scene.background.isColor) ctx.scene.background.setRGB(0.004, 0.006, 0.008);
      // the set is small and close: push the arena's fog back so the boss and the hole stay crisp (put back at the end)
      if (ctx.scene.fog && ctx.scene.fog.isFog) { ctx.scene.fog.near = 80; ctx.scene.fog.far = 220; ctx.scene.fog.color.setRGB(0.004, 0.006, 0.008); }
      const camPos = ctx.camera.position;
      const v1 = new V(), v2 = new V(), v3 = new V(), v4 = new V();
      const toHole = AM.map(p => new V().subVectors(HOLE, p).setY(0).normalize());

      // ---------- the shots (fixed: the same every time) ----------
      S.cam.shots([
        // the caster's core glows: close, from the boss's side, the empty set behind it
        { at: 0, len: 1.0, cut: 1, pose: (u, t, o) => { o.pos.set(0.9, cy + 0.3, -2.4 + u * 0.15); o.look.set(0.05, cy + 0.05, 0); o.fov = 34; } },
        // it turns to us, content; the boss looms behind it and the black dot hangs in the sky
        { at: 1.0, len: 1.3, cut: 1, pose: (u, t, o) => { o.pos.set(1.3, cy - 0.7, 4.0); o.look.lerpVectors(C, HOLE, 0.18); o.fov = 44; } },
        // the bystanders look at each other, then straight at us, worried; the caster between them, pleased
        { at: 2.3, len: 2.7, cut: 1, pose: (u, t, o) => { o.pos.set(-1.1, cy + 0.35, 6.6 - u * 0.5); o.look.set(-1.1, cy + 0.15, 0); o.fov = 50; } },
        // the boss sees the dot grow: low and off to its side, its head and the dot in one frame
        { at: 5.0, len: 2.3, cut: 1, pose: (u, t, o) => { o.pos.set(H * 0.75, H * 0.1, -D + H * 0.55); o.look.lerpVectors(CORE, HOLE, 0.42 + 0.05 * u); o.fov = 56; } },
        // wide: the hole opens over the set and the pull starts
        { at: 7.3, len: 3.2, cut: 1, pose: (u, t, o) => { o.pos.set(-H * 0.8, H * 0.32, H * 0.7 - u * 1.5); o.look.set(H * 0.2, H * 0.55, -D * 0.75); o.fov = 58; } },
        // quick cuts: each bot throws up its bubble and skids back toward the hole
        { at: 10.5, len: 0.65, cut: 1, pose: (u, t, o) => { o.pos.copy(AM[0]).add(v1.set(-1.6, 0.6, 7.0)); o.look.copy(AM[0]).add(v1.set(0, 0.2, -1.2 * u)); o.fov = 40; } },
        { at: 11.15, len: 0.65, cut: 1, pose: (u, t, o) => { o.pos.copy(AM[1]).add(v1.set(1.6, 0.6, 7.0)); o.look.copy(AM[1]).add(v1.set(0, 0.2, -1.2 * u)); o.fov = 40; } },
        { at: 11.8, len: 0.7, cut: 1, pose: (u, t, o) => { o.pos.set(-1.5, cy + 1.2, 11.5); o.look.set(-1.8, cy + 1.0 + u, -1.5); o.fov = 54; } },
        // the boss dragged up and drained, the bubbles flying in past it
        { at: 12.5, len: 2.0, cut: 1, pose: (u, t, o) => { o.pos.set(H * 0.95, H * 0.12, H * 0.35); o.look.lerpVectors(CORE, HOLE, 0.35 + 0.25 * u); o.fov = 56; } },
        { at: 14.5, len: 2.0, cut: 1, pose: (u, t, o) => { o.pos.set(H * 0.15, H * 0.7, -D * 0.15); o.look.copy(HOLE).lerp(CORE, 0.1 * (1 - u)); o.fov = 42 - u * 4; } },
        // the collapse and the spit: the boss shoots out of the shrinking hole, the bubbles after it
        { at: 16.5, len: 0.45, cut: 1, pose: (u, t, o) => { o.pos.set(-H * 0.6, H * 0.4, H * 0.55); o.look.copy(HOLE); o.fov = 50; } },
        // the spit, close: the boss shoots out of the shrinking hole at us and down, the ring snapping shut behind it
        { at: 16.95, len: 0.65, cut: 1, pose: (u, t, o) => { o.pos.copy(HOLE).add(v1.set(-H * 0.75, -H * 0.45, H * 0.85)); o.look.lerpVectors(HOLE, CORE, 0.25 + 0.45 * u); o.fov = 52; } },
        // it lands: wide and low
        { at: 17.6, len: 0.5, cut: 1, pose: (u, t, o) => { o.pos.set(-H * 0.75, H * 0.12, H * 0.45); o.look.set(0, H * 0.4, -D * 0.8); o.fov = 54; } },
        // the caster in front, content; the bots popping out of their bubbles behind it, the boss reeling
        { at: 18.1, len: 1.9, cut: 1, pose: (u, t, o) => { o.pos.set(1.5, cy + 0.4, 3.8 + 0.3 * u); o.look.set(-0.8, cy + 1.4, -6); o.fov = 52; } },
      ]);

      // ---------- frame ----------
      let glowF = null, spat = false, landed = false, collapsed = false;
      const popped = [false, false, false];
      function holeScreen(r) {
        if (!S.grade) return false;
        v1.copy(HOLE).project(ctx.camera);
        S.grade.uLens.value.set(v1.x * 0.5 + 0.5, v1.y * 0.5 + 0.5);
        const d = camPos.distanceTo(HOLE), th = Math.tan(THREE.MathUtils.degToRad(ctx.camera.fov / 2));
        S.grade.uLensR.value = r / (d * th) * 0.5;
        return v1.z < 1;
      }
      // where bystander i is, and how much of its bubble shows
      function botAt(i, t, pull, out) {
        const sAt = SHIELD_AT[i], su = SUCK_AT[i], sp = SPIT_AT[i];
        const skid = pull * (0.5 + 1.1 * ease(k(t, sAt, sAt + 0.5)));
        out.copy(AM[i]).addScaledVector(toHole[i], 1.4 * skid);
        out.x += Math.sin(t * 38 + i) * 0.05 * pull;
        let bub = ease(k(t, sAt, sAt + 0.12)), vis = true, spin = 0;
        if (t >= su && t < sp) {
          const u = k(t, su, su + 2.2);
          v4.copy(out); out.lerpVectors(v4, HOLE, easeIn(u)); out.y += Math.sin(u * Math.PI) * 3;
          spin = u * 9; vis = u < 0.97;
          if (u > 0.85) bub *= 1 - k(u, 0.85, 0.97);
        } else if (t >= sp) {
          const u = k(t, sp, sp + 0.65), land = sp + 0.65;
          out.lerpVectors(HOLE, AL[i], u < 1 ? u : 1); out.y += Math.sin(Math.min(1, u) * Math.PI) * 4;
          if (t > land) out.y += Math.abs(Math.sin((t - land) * 9)) * 1.1 * Math.exp(-(t - land) * 3.5);
          spin = (1 - Math.min(1, u)) * 6;
          bub = 1 - k(t, POP_AT[i], POP_AT[i] + 0.15);
        }
        return { bub, vis, spin };
      }
      function update(t, dt) {
        const shot = S.cam.index();
        // the hole: a dot from 1.6, growing from 5.0, full at 9.0, shrinking 16.5 to 17.0, snapping shut 17.05 to 17.25
        const grow = 0.012 + 0.05 * k(t, 1.6, 5.0) + 0.938 * easeIn(k(t, 5.0, 9.0)), col = k(t, 16.5, 17.0), snapC = k(t, 17.05, 17.25);
        const r = R * grow * (1 + 0.05 * Math.sin(t * 3) * k(t, 9, 9.5)) * (1 - 0.55 * ease(col)) * (1 - easeIn(snapC) * 0.995);
        const on = t > 1.5 && t < 17.26;
        core.visible = rim.visible = disk.visible = streak.visible = on && grow > 0.03;
        core.position.copy(HOLE); core.scale.setScalar(r);
        rim.position.copy(HOLE); rim.scale.setScalar(r * 3); rim.quaternion.copy(ctx.camera.quaternion);
        rimU.uK.value = k(t, 5.4, 6.4); rimU.uT.value = t;
        disk.position.copy(HOLE); disk.scale.setScalar(r); diskU.uK.value = k(t, 6.5, 8.5) * (1 - k(t, 16.5, 16.9)); diskU.uT.value = t;
        v2.copy(camPos).sub(HOLE).normalize();
        disk.quaternion.setFromUnitVectors(v3.set(0, 0, 1), v1.copy(F.up).addScaledVector(v2, 0.35).normalize());
        streak.position.copy(HOLE); streak.quaternion.copy(ctx.camera.quaternion); streak.rotateZ(-0.18);
        streak.scale.set(r * 6.5, r * 6.5, 1); streakU.uK.value = 0.75 * k(t, 7.3, 8.8) * (1 - k(t, 16.4, 16.8));
        const pt = (t > 1.5 && t < 7 ? k(t, 1.5, 1.9) * (1 - k(t, 6.2, 7.0)) : 0) + (t > 17.15 && t < 17.45 ? k(t, 17.15, 17.25) * (1 - k(t, 17.3, 17.45)) : 0);
        star.visible = pt > 0.01;
        star.scale.setScalar((t < 8 ? 1.2 + 0.3 * Math.sin(t * 7) * (S.calm ? 0.3 : 1) : 4) * pt * (camPos.distanceTo(HOLE) / 30));
        star.material.opacity = pt;

        // the sky and the grade go red as it opens (kept crisp: a small glow, a light tint)
        const red = k(t, 6.0, 9.0) * (1 - k(t, 17.0, 19.0));
        kit.sky.k = red * 0.95; kit.sky.top.set('#060102'); kit.sky.horizon.set('#1c0306'); kit.sky.glow.set(RED).multiplyScalar(0.4 * grow * grow * (1 - col));
        kit.sky.glowDir.copy(HOLE).sub(camPos).normalize(); kit.sky.glowW = 0.09; kit.sky.cloud = 0.7; kit.sky.cloudC.set('#1e0306');
        floorU.uC.value.set('#1f8a4c').lerp(S.col.set('#8a1f2c'), red);
        if (S.grade) {
          const G = S.grade;
          G.uTint.value.set('#ff5a64'); G.uTintK.value = red * 0.12;
          G.uDark.value = red * 0.15 + (t > 16.5 && t < 17.0 ? 0.3 : 0);
          G.uVig.value = 0.42 + red * 0.2;
          const vis = holeScreen(r);
          G.uLensK.value = vis && on ? 0.3 * k(t, 6, 9) * (1 - ease(col)) : 0;
          G.uSat.value = 1.12 - 0.08 * red;
        }
        S.light(RED, 0.35 * red, 1 - 0.2 * red);

        // ---------- the pull ----------
        const pull = k(t, 8.8, 9.8) * (1 - k(t, 16.3, 16.6));
        kit.attract.on = t > 8.5 && t < 17.0; kit.attract.at.copy(HOLE);
        kit.attract.k = 50 * pull + (t > 16.3 && t < 17 ? 120 : 0); kit.attract.swirl = 5 * pull; kit.attract.kill = r * 1.1 + 0.4;
        if (pull > 0.02 && dt > 0) {
          const n = Math.ceil(22 * pull * (kit.quality() < 0.7 ? 0.5 : 1));
          for (let i = 0; i < n; i++) {
            const a = Math.random() * Math.PI * 2, rr = 6 + Math.random() * 26;
            v1.set(Math.cos(a) * rr, 0.3 + Math.random() * 3, -D * 0.5 + Math.sin(a) * rr);
            if (i % 3 === 0) kit.spawn('dust', v1, v2.set(0, 2, 0), Math.random() < 0.5 ? '#1c1418' : '#3a2025', 0.25 + Math.random() * 0.4, 3, { pull: 1, a: 0.85 });
            else if (i % 3 === 1) kit.line(v1, v2.set(0, 4, 0), Math.random() < 0.3 ? HOT : '#ff6f78', 0.06, 0.04 + Math.random() * 0.05, 2.5, { pull: 1, a: 0.6 });
            else kit.spawn('glow', v1, v2.set(0, 3, 0), RED, 0.12 + Math.random() * 0.15, 2.5, { pull: 1, a: 0.8 });
          }
          if (Math.random() < pull * 0.35) { const a = Math.random() * 6.28, rr = 4 + Math.random() * 12; const d = kit.rock(v1.set(Math.cos(a) * rr, 0.5, -D * 0.6 + Math.sin(a) * rr), v2.set(0, 6, 0), 0.25 + Math.random() * 0.5, 4, 0.2); d.pullTo = HOLE; d.pullK = 140; }
        }
        S.shake(pull * 0.35 + (t > 12.5 && t < 16.4 ? 0.2 : 0));

        // ---------- the caster: content, unbothered ----------
        if (cg) {
          cg.position.copy(C); cg.position.y += Math.sin(t * 1.6) * 0.04 - liftC;
          if (caster.place) caster.place(cg.position);
          // shot 0 it faces the boss; from 1.0 it turns to us and stays turned (but watches the hole in the wides)
          if (t < 1.0) S.face(cg, BM, 1);
          else if (shot === 4 || (shot >= 8 && shot <= 12)) S.face(cg, HOLE, 1);
          else S.face(cg, v1.set(camPos.x, cy, camPos.z), t < 1.4 ? ease(k(t, 1.0, 1.4)) : 1);
          if (t < 1.4) { v1.set(camPos.x, C.y, camPos.z).sub(C).setY(0).normalize().multiplyScalar(0.9).add(C); v1.y -= 0.45; if (!glowF) { glowF = kit.flare(v1, RED, 0.2, 1, 1); glowF.hold = true; } glowF.m.position.copy(v1); glowF.m.scale.setScalar(0.15 + 0.55 * ease(k(t, 0, 0.9))); glowF.m.material.opacity = 1 - k(t, 1.0, 1.4); }
          else if (glowF) { glowF.m.visible = false; glowF.hold = false; }
          cg.rotation.z = t > 2.3 && t < 5 ? Math.sin((t - 2.3) * 4) * 0.06 : 0;
          if (cbot) S.faceOf(cbot, t < 1.0 ? 'smug' : 'content');
        }

        // ---------- the bystanders ----------
        allies.forEach((a, i) => {
          if (i > 2) return;
          const st = botAt(i, t, pull, v1);
          a.place(v3.copy(v1).setY(v1.y - liftA[i]));
          if (a.group) {
            a.group.position.copy(v3); a.group.visible = st.vis;
            const other = i === 0 ? AM[1] : AM[0];
            if (t < 2.3) S.face(a.group, v2.set(0, cy, -D), 1);
            else if (t < 5.0) {
              // at each other, a nervous glance, then a snap round to look straight at us
              if (t < 3.5) S.face(a.group, other, 1);
              else S.face(a.group, v2.set(camPos.x, cy, camPos.z), ease(k(t, 3.5, 3.72)));
              a.group.rotation.z = Math.sin(t * 17 + i) * 0.04 * k(t, 3.7, 3.9);
              a.group.rotation.x = t > 3.7 ? -0.12 : 0;
            } else if (t < SHIELD_AT[i]) S.face(a.group, HOLE, 1);
            else S.face(a.group, v2.set(camPos.x, cy, camPos.z), 1);
            if (st.spin) { a.group.rotation.x += st.spin * 0.9; a.group.rotation.z += st.spin * 0.5; }
            else if (t > SHIELD_AT[i] && t < 16.5) a.group.rotation.x = -0.35 * pull + Math.sin(t * 22 + i) * 0.06 * pull;
            if (t > POP_AT[i]) a.group.rotation.z = Math.sin((t - POP_AT[i]) * 6) * 0.15 * Math.exp(-(t - POP_AT[i]) * 1.2);
          }
          const b = S.botOf(a);
          if (b) S.faceOf(b, t < 2.3 ? 'confused' : t < 10.5 ? 'worried' : t < 16.5 ? 'scared' : 'confused');
          const m = bubs[i];
          m.visible = st.bub > 0.01 && st.vis; m.position.copy(v1); m.scale.setScalar(1.7 * (1 + 0.3 * k(t, POP_AT[i], POP_AT[i] + 0.15)));
          m.rotation.y = t * 2 + st.spin; m.rotation.x = st.spin * 0.6;
          m.material.uniforms.uK.value = st.bub * (0.85 + 0.15 * Math.sin(t * 9 + i)); m.material.uniforms.uT.value = t;
          // sparks off its feet while it skids
          if (st.bub > 0.5 && pull > 0.3 && t < SUCK_AT[i] && dt > 0 && Math.random() < 0.5) { v3.copy(v1).setY(Math.max(0.1, v1.y - 1.6)); kit.line(v3, v2.copy(toHole[i]).multiplyScalar(-(4 + Math.random() * 3)).setY(1.5), '#ffd08a', 0.05, 0.03, 0.35, { a: 0.9, grav: 8 }); }
          if (!popped[i] && t >= POP_AT[i]) { popped[i] = true; kit.ring(v1, null, SHIELDS[i], 1.7, 2.8, 0.25, 0.08); for (let j = 0; j < 16; j++) kit.spawn('glow', v1, v2.randomDirection().multiplyScalar(5), SHIELDS[i], 0.12, 0.4, { drag: 2 }); }
        });

        // ---------- the boss: looks up, dragged and drained in, spat out, staggered ----------
        if (bg) {
          const up = k(t, 5.2, 6.2);
          const lift = easeIn(k(t, 12.5, 16.2));
          const sp = k(t, 17.0, 17.6);
          const list = [];
          if (t > 9 && t < 17) list.push(['raise', 0.8 * pull]);
          if (t >= 17) list.push(['reel', Math.min(1, k(t, 17.5, 17.8)) * (1 - 0.35 * k(t, 18.5, 20))]);
          if (list.length && boss.pose) boss.pose(list);
          if (bones && bones.head && t < 12.5) bones.head.rotation.x -= 0.5 * up;
          const yaw = yaw0 + 0.35 * up * (t < 17 ? 1 : 0);
          v2.subVectors(HOLE, BM).setY(0).normalize();
          if (t < 17) {
            bg.position.copy(BM).addScaledVector(v2, 1.2 * pull).addScaledVector(F.up, 1.0 * pull);
            bg.position.lerp(v1.copy(HOLE).addScaledVector(F.up, -F.core.y * 0.4), lift);
            const sq = 1 - 0.92 * lift;
            bg.scale.set(bossS.x * sq * (1 - 0.25 * lift), bossS.y * sq * (1 + 0.6 * lift), bossS.z * sq * (1 - 0.25 * lift));
            bg.visible = t < 16.35;
            if (bossR) { bg.rotation.copy(bossR); bg.rotation.y = yaw + lift * 3.5 + Math.sin(t * 11) * 0.02 * pull; bg.rotation.z += lift * 0.6; }
          } else {
            bg.visible = true;
            const e = ease(sp);
            bg.position.lerpVectors(v1.copy(HOLE).addScaledVector(F.up, -F.core.y * 0.4), BM, sp < 1 ? sp * (0.7 + 0.3 * sp) : 1);
            bg.scale.copy(bossS).multiplyScalar(0.8 + 0.2 * e);
            const st = t - 17.6, wob = st > 0 ? Math.sin(st * 7) * Math.exp(-st * 1.6) : 0;
            if (bossR) { bg.rotation.copy(bossR); bg.rotation.y = yaw0 + (1 - e) * 2.5; bg.rotation.x += 0.16 * k(t, 17.6, 17.8) * (1 - 0.5 * k(t, 18.5, 20)) + wob * 0.08; bg.rotation.z += wob * 0.1; }
            bg.position.y -= st > 0 && st < 0.25 ? Math.sin(st / 0.25 * Math.PI) * 0.8 : 0;
          }
        }
        // the drain: streams of red from the boss into the hole
        if (t > 12.5 && t < 16.3 && dt > 0 && bg) for (let i = 0; i < 5; i++) { v1.copy(bg.position).add(v2.set((Math.random() - 0.5) * 6, F.core.y * 0.5 * bg.scale.y / Math.max(0.01, bossS.y) + (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4)); kit.line(v1, v2.subVectors(HOLE, v1).multiplyScalar(1.6), Math.random() < 0.3 ? HOT : RED, 0.2, 0.08, 0.5, { a: 0.8 }); }

        // ---------- the collapse and the spit ----------
        if (t > 16.4 && t < 17.0 && dt > 0) for (let i = 0; i < 6; i++) { v1.copy(HOLE).add(v2.randomDirection().multiplyScalar(R * 2.5)); kit.line(v1, v3.subVectors(HOLE, v1).multiplyScalar(4), HOT, 0.1, 0.05, 0.25, { a: 0.8 }); }
        if (!collapsed && t >= 17.25) { collapsed = true; kit.flare(HOLE, RED, H * 0.25, 0.3, 1.0); kit.ring(HOLE, null, HOT, H * 0.4, 0.05, 0.2, 0.08); S.shake(0.4); }
        if (!spat && t >= 17.0) {
          spat = true;
          S.flash(RED, 0.6); S.shake(0.9);
          kit.ring(HOLE, null, HOT, 0.5, H * 0.8, 0.6, 0.06);
          for (let i = 0; i < 120; i++) { v2.randomDirection().multiplyScalar(10 + Math.random() * 20); kit.spawn('glow', HOLE, v2, Math.random() < 0.25 ? HOT : RED, 0.2 + Math.random() * 0.3, 1.2 + Math.random(), { drag: 1.2, grav: 3 }); }
        }
        if (!landed && t >= 17.6) {
          landed = true;
          S.shake(1.3);
          kit.ring(v1.copy(BM).setY(0.2), F.up, RED, 1, H * 2.0, 1.2, 0.06); kit.ring(v1, F.up, HOT, 1, H * 1.3, 0.8, 0.1);
          for (let i = 0; i < 36; i++) { v2.randomDirection(); v2.y = Math.abs(v2.y) * 0.4; kit.rock(v1.copy(BM).setY(1), v2.multiplyScalar(8 + Math.random() * 12), 0.25 + Math.random() * 0.6, 2.5, 0.7, 16); }
          for (let i = 0; i < 26; i++) { v2.randomDirection(); v2.y = Math.abs(v2.y) * 0.3; kit.spawn('dust', v1.copy(BM).setY(1).addScaledVector(v2, 2), v2.multiplyScalar(6), '#2a1418', 2.5 + Math.random() * 2, 2.6, { drag: 1.3, grow: 1.8, a: 0.55 }); }
          if (boss && boss.react) boss.react('break', 1920);
        }
        // scorched: smoke and embers rising off it after it lands
        if (t > 17.6 && dt > 0 && bg) for (let i = 0; i < 3; i++) {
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
