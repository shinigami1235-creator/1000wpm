// Doom (100-combo special): a tiny cast, a red point in the sky, confusion, then a black hole that drags the
// arena in. The caster snaps, the hole collapses to a point, a beat of silence, and a shockwave throws the boss
// out broken while debris rains down. After the reference Gid gave (doom.mp4): the power is in the understatement,
// then an escalation nothing stops; the ending is ours.
//
// Beats (seconds): 0 the flick, 1.4 the red point and the raid's confusion, 3.4 it grows, 5.6 the pull,
// 8.75 the snap, 9.15 the collapse, 9.8 the shockwave, 11.3 calm.
(() => {
  const RED = '#ff2a3c', DEEP = '#7a0612', HOT = '#ffd9c0';
  const PULL = [6.0, 6.5, 7.0, 7.5, 8.0, 8.5];
  Cine.register('doom', {
    name: 'Doom', word: 'doom', power: 2400, len: 12600, score: 'doom',
    // the pull grinds at it six times, then the shockwave lands the rest
    hits: [...PULL.map(t => ({ at: Math.round(t * 1000), power: 80 })), { at: 9800, power: 1920 }],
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

      // ---------- the shots ----------
      const look = new V();
      S.cam.shots([
        // the flick: the caster three-quarter front, the boss's legs dark behind it, a slow push
        { at: 0, len: 1.4, cut: 1, pose: (u, t, o) => { S.at(C, 5.0 - u * 0.5, 1.9, 0.35, o.pos); S.at(C, 0, 0.35, 0.3, o.look); o.fov = 32; } },
        // the red point: back with the raid, the boss and the sky over it
        { at: 1.4, len: 2.0, cut: 1, pose: (u, t, o) => { S.at(C, 17 - u * 1.5, 3.5, 3.0, o.pos); o.look.lerpVectors(F.core, HOLE, 0.52); o.fov = 46; } },
        // it grows: low and far out front, looking up past the boss
        { at: 3.4, len: 1.2, cut: 1, pose: (u, t, o) => { S.at(B, H * 1.6, H * 0.35, 1.4, o.pos); o.look.copy(HOLE).lerp(F.core, 0.3); o.fov = 40 - u * 3; } },
        // the boss looks up at it
        { at: 4.6, len: 1.0, cut: 1, pose: (u, t, o) => { S.at(B, H * 0.85, H * 0.42, H * 0.4 - u * 0.4, o.pos); o.look.lerpVectors(F.core, HOLE, 0.5); o.look.y += 1; o.fov = 42; } },
        // the pull, wide: the raid, the boss and the hole in one frame
        { at: 5.6, len: 1.7, cut: 1, pose: (u, t, o) => { S.at(B, H * 2.4 - u * 1.5, H * 0.75, H * 0.2, o.pos); S.at(B, -H * 0.05, 0, H * 0.82, o.look); o.fov = 54; } },
        // low in front of the caster, looking up past it: calm while the rest is torn toward the hole
        { at: 7.3, len: 1.45, cut: 1, pose: (u, t, o) => { S.at(C, 3.6, 1.9, 0, o.pos); o.pos.y = C.y - 0.5; o.look.copy(C).lerp(HOLE, 0.27 + u * 0.02).addScaledVector(F.side, -1.2); o.fov = 52; } },
        // the snap
        { at: 8.75, len: 0.4, cut: 1, pose: (u, t, o) => { S.at(C, 3.2, 0.7, 0.25, o.pos); S.at(C, 0, 0.05, 0.3, o.look); o.fov = 26; } },
        // the collapse, in silence
        { at: 9.15, len: 0.65, cut: 1, pose: (u, t, o) => { S.at(B, H * 1.4, H * 0.3, H * 0.95, o.pos); o.look.copy(HOLE); o.fov = 32; } },
        // the shockwave, wide and low
        { at: 9.8, len: 1.5, cut: 1, pose: (u, t, o) => { S.at(B, H * 2.3 + u * 2, H * 0.55, H * 0.12, o.pos); S.at(B, 0, 0, H * 0.75, o.look); o.fov = 56; } },
        // calm: behind the caster, a slow crane up as the sky clears
        { at: 11.3, len: 1.3, cut: 1, pose: (u, t, o) => { S.at(C, 5.5, 1.8, 0.4 + u * 1.0, o.pos); o.look.lerpVectors(C, F.core, 0.42); o.look.y = C.y + 2.5 + u; o.fov = 46; } },
      ]);

      // ---------- frame ----------
      let lastShot = -1, snapped = false, blasted = false, flick = false;
      function holeScreen(r) {
        if (!S.grade) return;
        v1.copy(HOLE).project(ctx.camera);
        const behind = v1.z > 1;
        S.grade.uLens.value.set(v1.x * 0.5 + 0.5, v1.y * 0.5 + 0.5);
        const d = camPos.distanceTo(HOLE), th = Math.tan(THREE.MathUtils.degToRad(ctx.camera.fov / 2));
        S.grade.uLensR.value = r / (d * th) * 0.5;
        return !behind;
      }
      function update(t, dt) {
        const shot = S.cam.index();
        // the hole's size: a point at 1.4, grows from 3.4 to 5.6, holds and swells a little, collapses 9.15 to 9.6
        const grow = easeIn(k(t, 3.3, 5.6)), col = k(t, 9.15, 9.62);
        const r = R * (0.02 + 0.98 * grow) * (1 + 0.06 * Math.sin(t * 3) * k(t, 5.6, 6)) * (1 - easeIn(col) * 0.995);
        const on = t > 1.3 && t < 9.8;
        core.visible = rim.visible = disk.visible = streak.visible = on && grow > 0.02;
        core.position.copy(HOLE); core.scale.setScalar(r);
        rim.position.copy(HOLE); rim.scale.setScalar(r * 3); rim.quaternion.copy(ctx.camera.quaternion);
        rimU.uK.value = k(t, 3.4, 4.2); rimU.uT.value = t;
        disk.position.copy(HOLE); disk.scale.setScalar(r); diskU.uK.value = k(t, 4.0, 5.4) * (1 - k(t, 9.2, 9.6)); diskU.uT.value = t;
        // the disk lies almost edge-on to the raid's view, tipped toward the camera a little
        v2.copy(camPos).sub(HOLE).normalize();
        disk.quaternion.setFromUnitVectors(new V(0, 0, 1), v3.copy(F.up).addScaledVector(v2, 0.35).normalize());
        streak.position.copy(HOLE); streak.quaternion.copy(ctx.camera.quaternion); streak.rotateZ(-0.18);
        streak.scale.set(r * 6.5, r * 6.5, 1); streakU.uK.value = 0.75 * k(t, 4.4, 5.6) * (1 - k(t, 9.1, 9.5));
        // the glint: there before anything, and the bright point the hole collapses into
        const pt = (t > 1.3 && t < 4.6 ? 1 - k(t, 3.8, 4.6) : 0) + (t > 9.4 && t < 9.95 ? k(t, 9.4, 9.6) * (1 - k(t, 9.8, 9.95)) : 0);
        star.visible = pt > 0.01;
        star.scale.setScalar((t < 5 ? 1.6 + 0.5 * Math.sin(t * 9) * (S.calm ? 0.3 : 1) : 4.5) * pt * (camPos.distanceTo(HOLE) / 30));
        star.material.opacity = pt;

        // the sky and the grade go red with it
        const red = k(t, 3.6, 6) * (1 - k(t, 10.6, 12.2));
        kit.sky.k = red * 0.95; kit.sky.top.set('#060102'); kit.sky.horizon.set('#1c0306'); kit.sky.glow.set(RED).multiplyScalar(0.8 * grow * grow * (1 - k(t, 9.2, 9.6)));
        kit.sky.glowDir.copy(HOLE).sub(camPos).normalize(); kit.sky.glowW = 0.16; kit.sky.cloud = 0.7; kit.sky.cloudC.set('#1e0306');
        if (S.grade) {
          const G = S.grade;
          G.uTint.value.set('#ff5a64'); G.uTintK.value = red * 0.22;
          G.uDark.value = 0.12 * k(t, 1.3, 2) + red * 0.18 + (t > 9.15 && t < 9.8 ? 0.35 : 0);
          G.uVig.value = 0.45 + red * 0.25;
          const vis = holeScreen(r);
          G.uLensK.value = vis && on ? 0.6 * grow * (1 - easeIn(col)) : 0;
          G.uSat.value = 1.12 - 0.1 * red;
        }
        if (ctx.scene.background && ctx.scene.background.isColor) ctx.scene.background.lerp(S.col.setRGB(0.06, 0.004, 0.01), 0.1 * red);

        // ---------- the pull ----------
        const pull = k(t, 5.4, 6.4) * (1 - k(t, 8.9, 9.15));
        kit.attract.on = t > 5 && t < 9.7; kit.attract.at.copy(HOLE);
        kit.attract.k = 50 * pull + (t > 9.15 && t < 9.7 ? 120 : 0); kit.attract.swirl = 5 * pull; kit.attract.kill = r * 1.1 + 0.4;
        if (pull > 0.02 && dt > 0) {
          const n = Math.ceil(30 * pull * (kit.quality() < 0.7 ? 0.5 : 1));
          for (let i = 0; i < n; i++) {
            const a = Math.random() * Math.PI * 2, rr = 6 + Math.random() * 30;
            v1.set(B.x + Math.cos(a) * rr, 0.3 + Math.random() * 3, B.z + Math.sin(a) * rr);
            if (i % 3 === 0) kit.spawn('dust', v1, v2.set(0, 2, 0), Math.random() < 0.5 ? '#1c1418' : '#3a2025', 0.25 + Math.random() * 0.4, 3, { pull: 1, a: 0.85 });
            else if (i % 3 === 1) kit.line(v1, v2.set(0, 4, 0), Math.random() < 0.3 ? HOT : '#ff6f78', 0.06, 0.04 + Math.random() * 0.05, 2.5, { pull: 1, a: 0.6 });
            else kit.spawn('glow', v1, v2.set(0, 3, 0), RED, 0.12 + Math.random() * 0.15, 2.5, { pull: 1, a: 0.8 });
          }
          if (Math.random() < pull * 0.5) { const a = Math.random() * 6.28, rr = 4 + Math.random() * 14; const d = kit.rock(v1.set(B.x + Math.cos(a) * rr, 0.5, B.z + Math.sin(a) * rr), v2.set(0, 6, 0), 0.25 + Math.random() * 0.6, 4, 0); d.pullTo = HOLE; d.pullK = 140; }
          // wind streaks across the view, toward the hole
          for (let i = 0; i < 4 * pull; i++) { v1.copy(camPos).add(v2.set((Math.random() - 0.5) * 30, (Math.random() - 0.2) * 12, (Math.random() - 0.5) * 30)); kit.line(v1, v2.subVectors(HOLE, v1).normalize().multiplyScalar(30 + Math.random() * 20), '#ffd0d4', 0.12, 0.03, 0.7, { a: 0.35 }); }
        }
        S.shake(pull * 0.5 + (t > 7.3 && t < 8.75 ? 0.3 : 0));

        // ---------- the caster: smug, unbothered ----------
        if (cg) {
          const cp = cg.position;
          if (shot === 0 || shot === 5 || shot === 6) S.face(cg, camPos, 1);
          else S.face(cg, F.core, 1);
          // the flick at 0.25: a sharp little tilt, and a red spark
          const fl = t - 0.25, tilt = fl > 0 && fl < 0.4 ? Math.sin(fl / 0.4 * Math.PI) * 0.35 : 0;
          const sn = t - 8.88, snap = sn > 0 && sn < 0.3 ? Math.sin(sn / 0.3 * Math.PI) * 0.45 : 0;
          cg.rotation.z = -tilt + snap; cg.rotation.x = -0.05;
          if (!flick && t > 0.25) { flick = true; S.at(C, 0.6, 0.55, 0.2, v1); kit.flare(v1, RED, 0.45, 0.5, 1.4); kit.ring(v1, null, RED, 0.02, 0.5, 0.45, 0.2); for (let i = 0; i < 10; i++) kit.spawn('glow', v1, v2.set(Math.random() - 0.5, Math.random() * 1.2, Math.random() - 0.5), RED, 0.08, 0.6, { drag: 2 }); }
          if (!snapped && t > 8.9) { snapped = true; S.at(C, 0.35, 0.55, 0.3, v1); kit.flare(v1, RED, 0.35, 0.3, 1.5); kit.ring(v1, null, '#ff8a93', 0.02, 0.45, 0.35, 0.2); }
          if (cbot) S.faceOf(cbot, t > 8.85 && t < 9.4 ? 'snap' : 'smug');
          // it stays where it is: the one thing the pull doesn't touch
          cg.position.y += Math.sin(t * 1.6) * 0.04;
        }
        // ---------- the raid: confused, then dragged ----------
        allies.forEach((a, i) => {
          const h0 = home[i];
          const sway = Math.sin(t * 7 + i * 1.7) * 0.25 * pull;
          v1.copy(h0).lerp(HOLE, 0.07 * pull + 0.03 * pull * Math.sin(t * 2 + i)); v1.y += sway + pull * 0.8;
          if (t > 9.8) { v1.copy(h0).addScaledVector(v2.subVectors(h0, HOLE).setY(0).normalize(), 1.2 * Math.sin(k(t, 9.8, 10.6) * Math.PI)); }
          a.place(v1);
          const b = S.botOf(a);
          if (b) S.faceOf(b, t < 3.6 ? 'confused' : t < 9.8 ? 'scared' : 'confused');
          if (a.group && t > 1.6 && t < 3.6) { a.group.rotation.y += Math.sin((t - 1.6) * 3 + i) * 0.5; a.group.rotation.z = 0.25 * Math.sin(i * 2.1 + 1); }
          if (a.group && pull > 0) { a.group.rotation.z = Math.sin(t * 9 + i) * 0.3 * pull; a.group.rotation.x = -0.4 * pull; }
        });

        // ---------- the boss: looks up, is dragged, is thrown ----------
        if (bg) {
          const up = k(t, 1.8, 3.0), thrown = t > 9.8 ? Math.sin(k(t, 9.8, 11.6) * Math.PI * 0.5) : 0;
          const list = [];
          if (pull > 0.01) list.push(['raise', 0.75 * pull]);
          if (thrown > 0) list.push(['reel', Math.min(1, k(t, 9.8, 10.1)) * (1 - 0.3 * k(t, 11, 12.4))]);
          if (list.length && boss.pose) boss.pose(list);
          if (bones && bones.head) bones.head.rotation.x -= 0.5 * up * (1 - thrown);
          bg.position.copy(bossP).addScaledVector(towardHole, 1.6 * pull).addScaledVector(F.up, 1.4 * pull)
            .addScaledVector(F.dir, -4.5 * ease(k(t, 9.8, 10.5)) * (1 - 0.2 * k(t, 11, 12.6)));
          bg.position.y -= 1.2 * ease(k(t, 9.8, 10.4));
          if (bossR) { bg.rotation.copy(bossR); bg.rotateOnWorldAxis(v1.set(towardHole.z, 0, -towardHole.x), -0.12 * pull + 0.22 * thrown); bg.rotation.y += Math.sin(t * 11) * 0.02 * pull; }
        }

        // ---------- the collapse and the blast ----------
        if (t > 9.15 && t < 9.7 && dt > 0) for (let i = 0; i < 6; i++) { v1.copy(HOLE).add(v2.randomDirection().multiplyScalar(R * 2.5)); kit.line(v1, v3.subVectors(HOLE, v1).multiplyScalar(4), HOT, 0.1, 0.05, 0.25, { a: 0.8 }); }
        if (!blasted && t >= 9.8) {
          blasted = true;
          S.flash(RED, 1);
          S.shake(1.2);
          kit.ring(HOLE, null, HOT, 0.5, H * 1.3, 1.1, 0.06);
          kit.ring(HOLE, null, RED, 0.5, H * 1.9, 1.6, 0.12);
          kit.ring(v1.copy(B).setY(0.2), F.up, RED, 1, H * 3, 1.4, 0.05);
          kit.flare(HOLE, RED, H * 1.2, 0.9, 1.2); kit.flare(HOLE, HOT, H * 0.35, 0.35, 1.2);
          for (let i = 0; i < 260; i++) { v2.randomDirection().multiplyScalar(15 + Math.random() * 30); kit.spawn('glow', HOLE, v2, Math.random() < 0.25 ? HOT : RED, 0.2 + Math.random() * 0.4, 1.5 + Math.random(), { drag: 1.2, grav: 3 }); }
          for (let i = 0; i < 45; i++) { v2.randomDirection().multiplyScalar(10 + Math.random() * 18); v2.y = Math.abs(v2.y) * 0.4; if (v2.dot(F.dir) > 0) v2.addScaledVector(F.dir, -2 * v2.dot(F.dir)); kit.rock(v1.copy(HOLE).addScaledVector(v2, 0.05), v2, 0.25 + Math.random() * 0.9, 3 + Math.random(), Math.random(), 14); }
          for (let i = 0; i < 40; i++) { v1.copy(F.core).add(v2.randomDirection().multiplyScalar(3)); kit.spawn('dust', v1, v2.multiplyScalar(4).setY(Math.random() * 4), '#2a1418', 2 + Math.random() * 2, 2.4, { drag: 1.5, grow: 1.5, a: 0.55 }); }
          if (boss && boss.react) boss.react('break', 1920);
        }
        // debris keeps raining for a moment
        if (t > 10.0 && t < 11.6 && dt > 0 && Math.random() < 0.6) { S.at(B, -Math.random() * 14, (Math.random() - 0.5) * 36, 26 + Math.random() * 8, v1); kit.rock(v1, v2.set(0, -12, 0), 0.2 + Math.random() * 0.5, 3, 0.6 + Math.random() * 0.4, 18); }
        // calm: embers drift up
        if (t > 10.5 && dt > 0 && Math.random() < 0.8) { v1.set(B.x + (Math.random() - 0.5) * 30, 0.3, B.z + (Math.random() - 0.5) * 20); kit.spawn('glow', v1, v2.set(0, 1 + Math.random() * 2, 0), '#ff6a4a', 0.1, 2.5, { a: 0.7 }); }
        lastShot = shot;
      }
      return {
        update,
        dispose() { ctx.scene.remove(root); own.forEach(x => x.dispose && x.dispose()); },
      };
    },
  });
})();
