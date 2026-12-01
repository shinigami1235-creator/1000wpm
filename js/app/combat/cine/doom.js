// Doom (100-combo special), timed to Gid's reference (1 Dec 2026: the reactions get as much time as the effect).
// The caster's core glows and it smiles; a black dot hangs in the sky. The other bots look at each other, worried, while
// the caster looks content. The boss notices the dot growing; it opens into a hole over the arena and the pull starts.
// Quick cuts: each bot throws up its own little shield and skids (played for laughs). The boss is dragged up and
// drained into the hole, then the hole collapses and spits it back out whole, scorched and staggered: Doom is a
// special, not a finisher, so the fight goes on with a big chunk of its HP gone.
//
// Beats (seconds): 0 the core glows, 1.0 the smile and the dot, 2.3 the worried looks, 5.0 the boss sees it grow,
// 7.3 the hole opens and pulls, 10.5 shields and skids, 12.5 the drag and drain, 16.5 the collapse, 17.0 spat out,
// 17.6 it lands, staggered, 20.0 back to the fight.
(() => {
  const RED = '#ff2a3c', DEEP = '#7a0612', HOT = '#ffd9c0', SHIELDS = ['#5fe8ff', '#8cff58', '#ffb020', '#c58bff'];
  const DRAIN = [13.0, 13.6, 14.2, 14.8, 15.4, 16.0];
  Cine.register('doom', {
    name: 'Doom', word: 'doom', power: 2400, len: 20000, score: 'doom',
    // the drain grinds at it six times, then the spit and the landing take the rest
    hits: [...DRAIN.map(t => ({ at: Math.round(t * 1000), power: 80 })), { at: 17600, power: 1920 }],
    run(ctx, S) {
      const THREE = ctx.THREE, V = THREE.Vector3, kit = S.kit, F = S.F, { k, ease, smooth, easeIn, lerp } = S;
      const H = F.H, B = F.B, C = F.C;
      const HOLE = S.at(B, -H * 0.3, H * 0.12, H * 1.5);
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

      // ---------- who's who ----------
      const caster = ctx.caster, cg = caster && caster.group, cbot = S.botOf(caster);
      if (cg) S.hold(cg);
      const allies = (ctx.allies || []).filter(a => a.slot !== (caster && caster.slot));
      const home = allies.map(a => a.pos(new V()));
      allies.forEach(a => { if (a.group) S.hold(a.group); });
      const boss = ctx.boss, bg = boss && boss.group;
      if (bg) S.hold(bg);
      const bossP = bg ? bg.position.clone() : new V(), bossR = bg ? bg.rotation.clone() : null;
      const bones = boss && boss.bones;
      const camPos = ctx.camera.position;
      const towardHole = new V().subVectors(HOLE, B).setY(0).normalize();
      const v1 = new V(), v2 = new V(), v3 = new V();
      // the two nearest bots, one each side of the caster, play the worried pair
      const pair = allies.map((a, i) => ({ a, i, d: home[i].distanceTo(C), s: Math.sign(v1.subVectors(home[i], C).dot(F.side)) || 1 })).sort((x, y) => x.d - y.d);
      const L1 = pair.find(p => p.s < 0) || pair[0], L2 = pair.find(p => p.s > 0 && p !== L1) || pair[1];
      const mate = p => (p ? home[p.i] : C);
      const bossS = bg ? bg.scale.clone() : new V(1, 1, 1);

      // ---------- the shots ----------
      S.cam.shots([
        // the caster's core glows: close, three-quarter front
        { at: 0, len: 1.0, cut: 1, pose: (u, t, o) => { S.at(C, 1.9 - u * 0.15, 0.7, 0.15, o.pos); S.at(C, 0, 0.1, 0.2, o.look); o.fov = 32; } },
        // its content little smile, low, the black dot just over its shoulder in the sky
        { at: 1.0, len: 1.3, cut: 1, pose: (u, t, o) => { S.at(C, 3.4, 1.5, -0.6, o.pos); o.look.copy(C).lerp(HOLE, 0.12 + u * 0.02); o.look.y = C.y + 1.0; o.fov = 40; } },
        // the other bots look at each other, worried; the caster between them looks pleased (held 2.7 s)
        { at: 2.3, len: 2.7, cut: 1, pose: (u, t, o) => { S.at(C, 7.6 - u * 0.5, 0.2, 0.55, o.pos); S.at(C, -0.5, 0, 0.35, o.look); o.fov = 52; } },
        // the boss notices the dot growing: low by its feet, looking up past its head
        { at: 5.0, len: 2.3, cut: 1, pose: (u, t, o) => { S.at(B, H * 0.7, -H * 1.1, H * 0.15, o.pos); o.look.lerpVectors(F.core, HOLE, 0.5 + 0.05 * u); o.fov = 50; } },
        // wide: the hole opens over the arena and the pull starts
        { at: 7.3, len: 3.2, cut: 1, pose: (u, t, o) => { S.at(B, H * 2.6 - u * 2, H * 0.7, H * 0.4, o.pos); S.at(B, -H * 0.05, 0, H * 0.88, o.look); o.fov = 56; } },
        // quick cuts: each bot throws up its own little shield and skids
        { at: 10.5, len: 0.65, cut: 1, pose: (u, t, o) => { v1.copy(mate(L1)); o.pos.copy(v1).addScaledVector(F.dir, 5.6).addScaledVector(F.side, -1.6).setY(v1.y + 0.5); o.look.copy(v1).addScaledVector(F.dir, -1.5 * u); o.fov = 38; } },
        { at: 11.15, len: 0.65, cut: 1, pose: (u, t, o) => { v1.copy(mate(L2)); o.pos.copy(v1).addScaledVector(F.dir, 5.6).addScaledVector(F.side, 1.6).setY(v1.y + 0.5); o.look.copy(v1).addScaledVector(F.dir, -1.5 * u); o.fov = 38; } },
        { at: 11.8, len: 0.7, cut: 1, pose: (u, t, o) => { S.at(C, 12, 0, 2.5, o.pos); S.at(C, -2, 0, 1.2, o.look); o.fov = 58; } },
        // the boss dragged up and drained into the hole
        { at: 12.5, len: 2.0, cut: 1, pose: (u, t, o) => { S.at(B, H * 2.1, -H * 0.2 + 0 * u, H * 0.12, o.pos); o.look.lerpVectors(F.core, HOLE, 0.45 + 0.2 * u); o.fov = 54; } },
        { at: 14.5, len: 2.0, cut: 1, pose: (u, t, o) => { S.at(B, H * 1.5, H * 0.5, H * 1.1, o.pos); o.look.copy(HOLE).lerp(F.core, 0.15 * (1 - u)); o.fov = 40 - u * 4; } },
        // the collapse, then the spit: wide and low, the boss slams back down
        { at: 16.5, len: 1.6, cut: 1, pose: (u, t, o) => { S.at(B, H * 1.9, H * 0.55, H * 0.45, o.pos); o.look.lerpVectors(HOLE, F.core, 0.15 + 0.6 * smooth((u - 0.3) / 0.55)); o.fov = 54; } },
        // it staggers, smoking; the caster in the foreground, content
        { at: 18.1, len: 1.9, cut: 1, pose: (u, t, o) => { S.at(C, 3.0, 1.5, 0.4 + u * 0.25, o.pos); o.look.lerpVectors(C, F.core, 0.3); o.look.y = C.y + 1.6; o.fov = 50; } },
      ]);

      // ---------- frame ----------
      let glowF = null, spat = false, landed = false, collapsed = false, lastSkid = -1;
      function holeScreen(r) {
        if (!S.grade) return false;
        v1.copy(HOLE).project(ctx.camera);
        S.grade.uLens.value.set(v1.x * 0.5 + 0.5, v1.y * 0.5 + 0.5);
        const d = camPos.distanceTo(HOLE), th = Math.tan(THREE.MathUtils.degToRad(ctx.camera.fov / 2));
        S.grade.uLensR.value = r / (d * th) * 0.5;
        return v1.z < 1;
      }
      function update(t, dt) {
        const shot = S.cam.index();
        // the hole: a dot from 1.6, growing from 5.0, full at 9.0, collapsing 16.5 to 17.0
        const grow = 0.012 + 0.05 * k(t, 1.6, 5.0) + 0.938 * easeIn(k(t, 5.0, 9.0)), col = k(t, 16.5, 17.0), snapC = k(t, 17.05, 17.25);
        const r = R * grow * (1 + 0.05 * Math.sin(t * 3) * k(t, 9, 9.5)) * (1 - 0.55 * ease(col)) * (1 - easeIn(snapC) * 0.995);
        const on = t > 1.5 && t < 17.26;
        core.visible = rim.visible = disk.visible = streak.visible = on && grow > 0.03;
        core.position.copy(HOLE); core.scale.setScalar(r);
        rim.position.copy(HOLE); rim.scale.setScalar(r * 3); rim.quaternion.copy(ctx.camera.quaternion);
        rimU.uK.value = k(t, 5.4, 6.4); rimU.uT.value = t;
        disk.position.copy(HOLE); disk.scale.setScalar(r); diskU.uK.value = k(t, 6.5, 8.5) * (1 - k(t, 16.5, 16.9)); diskU.uT.value = t;
        v2.copy(camPos).sub(HOLE).normalize();
        disk.quaternion.setFromUnitVectors(new V(0, 0, 1), v3.copy(F.up).addScaledVector(v2, 0.35).normalize());
        streak.position.copy(HOLE); streak.quaternion.copy(ctx.camera.quaternion); streak.rotateZ(-0.18);
        streak.scale.set(r * 6.5, r * 6.5, 1); streakU.uK.value = 0.75 * k(t, 7.3, 8.8) * (1 - k(t, 16.4, 16.8));
        // the dot: a small dark point ringed in red, and the bright point the hole collapses into
        const pt = (t > 1.5 && t < 7 ? k(t, 1.5, 1.9) * (1 - k(t, 6.2, 7.0)) : 0) + (t > 17.15 && t < 17.45 ? k(t, 17.15, 17.25) * (1 - k(t, 17.3, 17.45)) : 0);
        star.visible = pt > 0.01;
        star.scale.setScalar((t < 8 ? 1.2 + 0.3 * Math.sin(t * 7) * (S.calm ? 0.3 : 1) : 4) * pt * (camPos.distanceTo(HOLE) / 30));
        star.material.opacity = pt;

        // the sky and the grade go red as it opens
        const red = k(t, 6.0, 9.0) * (1 - k(t, 17.0, 19.0));
        kit.sky.k = red * 0.95; kit.sky.top.set('#060102'); kit.sky.horizon.set('#1c0306'); kit.sky.glow.set(RED).multiplyScalar(0.4 * grow * grow * (1 - col));
        kit.sky.glowDir.copy(HOLE).sub(camPos).normalize(); kit.sky.glowW = 0.09; kit.sky.cloud = 0.7; kit.sky.cloudC.set('#1e0306');
        if (S.grade) {
          const G = S.grade;
          G.uTint.value.set('#ff5a64'); G.uTintK.value = red * 0.12;
          G.uDark.value = 0.1 * k(t, 1.0, 2.0) + red * 0.18 + (t > 16.5 && t < 17.0 ? 0.35 : 0);
          G.uVig.value = 0.45 + red * 0.25;
          const vis = holeScreen(r);
          G.uLensK.value = vis && on ? 0.3 * k(t, 6, 9) * (1 - ease(col)) : 0;
          G.uSat.value = 1.12 - 0.1 * red;
        }
        if (ctx.scene.background && ctx.scene.background.isColor) ctx.scene.background.lerp(S.col.setRGB(0.06, 0.004, 0.01), 0.1 * red);

        // ---------- the pull ----------
        const pull = k(t, 8.8, 9.8) * (1 - k(t, 16.3, 16.6));
        kit.attract.on = t > 8.5 && t < 17.0; kit.attract.at.copy(HOLE);
        kit.attract.k = 50 * pull + (t > 16.3 && t < 17 ? 120 : 0); kit.attract.swirl = 5 * pull; kit.attract.kill = r * 1.1 + 0.4;
        if (pull > 0.02 && dt > 0) {
          const n = Math.ceil(26 * pull * (kit.quality() < 0.7 ? 0.5 : 1));
          for (let i = 0; i < n; i++) {
            const a = Math.random() * Math.PI * 2, rr = 6 + Math.random() * 30;
            v1.set(B.x + Math.cos(a) * rr, 0.3 + Math.random() * 3, B.z + Math.sin(a) * rr);
            if (i % 3 === 0) kit.spawn('dust', v1, v2.set(0, 2, 0), Math.random() < 0.5 ? '#1c1418' : '#3a2025', 0.25 + Math.random() * 0.4, 3, { pull: 1, a: 0.85 });
            else if (i % 3 === 1) kit.line(v1, v2.set(0, 4, 0), Math.random() < 0.3 ? HOT : '#ff6f78', 0.06, 0.04 + Math.random() * 0.05, 2.5, { pull: 1, a: 0.6 });
            else kit.spawn('glow', v1, v2.set(0, 3, 0), RED, 0.12 + Math.random() * 0.15, 2.5, { pull: 1, a: 0.8 });
          }
          if (Math.random() < pull * 0.4) { const a = Math.random() * 6.28, rr = 4 + Math.random() * 14; const d = kit.rock(v1.set(B.x + Math.cos(a) * rr, 0.5, B.z + Math.sin(a) * rr), v2.set(0, 6, 0), 0.25 + Math.random() * 0.5, 4, 0.2); d.pullTo = HOLE; d.pullK = 140; }
          for (let i = 0; i < 3 * pull; i++) { v1.copy(camPos).add(v2.set((Math.random() - 0.5) * 30, (Math.random() - 0.2) * 12, (Math.random() - 0.5) * 30)); kit.line(v1, v2.subVectors(HOLE, v1).normalize().multiplyScalar(30 + Math.random() * 20), '#ffd0d4', 0.12, 0.03, 0.7, { a: 0.3 }); }
        }
        S.shake(pull * 0.4 + (t > 12.5 && t < 16.4 ? 0.25 : 0));

        // ---------- the caster: content, unbothered ----------
        if (cg) {
          if (shot <= 2 || shot === 11) S.face(cg, camPos, 1); else S.face(cg, HOLE, 1);
          cg.position.y += Math.sin(t * 1.6) * 0.04;
          // its core glows over the first second, then settles
          if (t < 1.4) { S.at(C, 0.45, 0, 0.05, v1); if (!glowF) { glowF = kit.flare(v1, RED, 0.2, 1, 1); glowF.hold = true; } glowF.m.position.copy(v1); glowF.m.scale.setScalar(0.15 + 0.5 * ease(k(t, 0, 0.9))); glowF.m.material.opacity = 1 - k(t, 1.0, 1.4); }
          else if (glowF) { glowF.m.visible = false; glowF.hold = false; }
          // a small, pleased bob as it watches the others worry
          cg.rotation.z = t > 2.3 && t < 5 ? Math.sin((t - 2.3) * 4) * 0.06 : 0;
          if (cbot) S.faceOf(cbot, t > 1.0 && t < 5.0 ? 'content' : 'smug');
        }
        // ---------- the raid: worried looks, then a shield each and a skid ----------
        allies.forEach((a, i) => {
          const h0 = home[i], isPair = (L1 && i === L1.i) || (L2 && i === L2.i);
          const other = L1 && i === L1.i ? mate(L2) : mate(L1);
          // the shield goes up on the bot's own beat in the quick cuts (the pair first, the rest at 11.8)
          const sAt = L1 && i === L1.i ? 10.6 : L2 && i === L2.i ? 11.25 : 11.85 + (i % 4) * 0.04;
          const sh = ease(k(t, sAt, sAt + 0.12)) * (1 - k(t, 16.3, 16.8));
          // the skid: dragged a little toward the hole, juddering, held back by its shield
          const skid = pull * (0.6 + 0.6 * ease(k(t, sAt, sAt + 0.5))) + (t > 17 && t < 17.8 ? -0.6 * Math.sin(k(t, 17, 17.8) * Math.PI) : 0);
          v1.copy(h0).addScaledVector(v2.subVectors(HOLE, h0).setY(0).normalize(), 1.6 * skid);
          v1.x += Math.sin(t * 38 + i) * 0.05 * pull; v1.y = h0.y - 0.35 * sh;
          a.place(v1);
          const b = S.botOf(a);
          if (b) S.faceOf(b, t < 2.3 ? 'confused' : t < 5 ? 'worried' : t < 17 ? 'scared' : 'confused');
          if (a.group) {
            if (t > 2.3 && t < 5 && isPair) {
              // turn to the other one, back to the sky, and to the other again
              // a three-quarter turn to the other one (so the worried face still reads), a quick glance up, and back
              const up = (t > 3.3 && t < 3.75) || (t > 4.4 && t < 4.75);
              v3.lerpVectors(camPos, other, 0.5);
              S.face(a.group, up ? v2.lerpVectors(camPos, HOLE, 0.5) : v3, 1);
              a.group.rotation.x = up ? -0.25 : 0;
            } else S.face(a.group, HOLE, 1);
            // leaning back against the pull behind its shield
            if (sh > 0) { a.group.rotation.x = 0.35 * sh * pull; a.group.rotation.z = Math.sin(t * 22 + i) * 0.08 * pull; }
          }
          if (i < 4 && sh > 0.01) kit.dome(i, v2.copy(v1).setY(Math.max(0, h0.y - 2.2)), 1.5, SHIELDS[i % 4], sh * (0.8 + 0.2 * Math.sin(t * 9 + i)), pull * 0.3);
          // sparks off its feet while it skids
          if (sh > 0.5 && pull > 0.3 && dt > 0 && Math.random() < 0.6) { v3.copy(v1).setY(0.1); kit.line(v3, v2.subVectors(v1, HOLE).setY(0).normalize().multiplyScalar(4 + Math.random() * 3).setY(1.5), '#ffd08a', 0.05, 0.03, 0.35, { a: 0.9, grav: 8 }); }
        });

        // ---------- the boss: looks up, dragged and drained in, spat out, staggered ----------
        if (bg) {
          const up = k(t, 5.2, 6.2);
          const lift = easeIn(k(t, 12.5, 16.2));          // up into the hole
          const sp = k(t, 17.0, 17.6);                    // the flight back down
          const list = [];
          if (t > 9 && t < 17) list.push(['raise', 0.8 * pull]);
          if (t >= 17) list.push(['reel', Math.min(1, k(t, 17.5, 17.8)) * (1 - 0.35 * k(t, 18.5, 20))]);
          if (list.length && boss.pose) boss.pose(list);
          if (bones && bones.head && t < 12.5) bones.head.rotation.x -= 0.5 * up;
          if (t < 17) {
            bg.position.copy(bossP).addScaledVector(towardHole, 1.2 * pull).addScaledVector(F.up, 1.0 * pull);
            bg.position.lerp(v1.copy(HOLE).addScaledVector(F.up, -F.core.y * 0.4), lift);
            // stretched toward the hole and shrinking into it
            const sq = 1 - 0.92 * lift;
            bg.scale.set(bossS.x * sq * (1 - 0.25 * lift), bossS.y * sq * (1 + 0.6 * lift), bossS.z * sq * (1 - 0.25 * lift));
            bg.visible = t < 16.35;
            if (bossR) { bg.rotation.copy(bossR); bg.rotation.y += lift * 3.5 + Math.sin(t * 11) * 0.02 * pull; bg.rotation.z += lift * 0.6; }
          } else {
            // spat out: from the hole back down to its spot, tumbling once, whole again
            bg.visible = true;
            const e = ease(sp);
            bg.position.lerpVectors(v1.copy(HOLE).addScaledVector(F.up, -F.core.y * 0.4), bossP, sp < 1 ? sp * (0.7 + 0.3 * sp) : 1);
            bg.scale.copy(bossS).multiplyScalar(0.8 + 0.2 * e);
            const st = t - 17.6, wob = st > 0 ? Math.sin(st * 7) * Math.exp(-st * 1.6) : 0;
            if (bossR) { bg.rotation.copy(bossR); bg.rotation.y += (1 - e) * 2.5; bg.rotation.x += 0.16 * k(t, 17.6, 17.8) * (1 - 0.5 * k(t, 18.5, 20)) + wob * 0.08; bg.rotation.z += wob * 0.1; }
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
          S.flash(RED, 0.7); S.shake(0.9);
          kit.ring(HOLE, null, HOT, 0.5, H * 1.0, 0.8, 0.06); kit.ring(HOLE, null, RED, 0.5, H * 1.5, 1.2, 0.1);
          for (let i = 0; i < 140; i++) { v2.randomDirection().multiplyScalar(10 + Math.random() * 20); kit.spawn('glow', HOLE, v2, Math.random() < 0.25 ? HOT : RED, 0.2 + Math.random() * 0.3, 1.2 + Math.random(), { drag: 1.2, grav: 3 }); }
        }
        if (!landed && t >= 17.6) {
          landed = true;
          S.shake(1.3);
          kit.ring(v1.copy(B).setY(0.2), F.up, RED, 1, H * 2.2, 1.2, 0.06); kit.ring(v1, F.up, HOT, 1, H * 1.4, 0.8, 0.1);
          for (let i = 0; i < 40; i++) { v2.randomDirection(); v2.y = Math.abs(v2.y) * 0.4; if (v2.dot(F.dir) > 0) v2.addScaledVector(F.dir, -2 * v2.dot(F.dir)); kit.rock(v1.copy(B).setY(1), v2.multiplyScalar(8 + Math.random() * 12), 0.25 + Math.random() * 0.6, 2.5, 0.7, 16); }
          for (let i = 0; i < 30; i++) { v2.randomDirection(); v2.y = Math.abs(v2.y) * 0.3; kit.spawn('dust', v1.copy(B).setY(1).addScaledVector(v2, 2), v2.multiplyScalar(6), '#2a1418', 2.5 + Math.random() * 2, 2.6, { drag: 1.3, grow: 1.8, a: 0.55 }); }
          if (boss && boss.react) boss.react('break', 1920);
        }
        // scorched: smoke and embers rising off it after it lands
        if (t > 17.6 && dt > 0 && bg) for (let i = 0; i < 3; i++) {
          v1.copy(F.core).add(v2.set((Math.random() - 0.5) * H * 0.4, (Math.random() - 0.5) * H * 0.5, (Math.random() - 0.5) * H * 0.2));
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
