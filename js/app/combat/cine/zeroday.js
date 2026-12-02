// Zero Day (100-combo special), today's Ultimate rebuilt as a cutscene: the screen goes dark but for the caster,
// lit red from below, typing the exploit. A pillar of code climbs out of it into the sky, a seam of red light opens
// over the boss and target rings lock round it. A beat of silence; a lance of code falls through it and the whole
// picture splits along the cut, then slowly knits back together.
//
// Beats (seconds): 0 dark, the terminal line, 1.2 the upload climbs, 3.0 the seam opens, 4.2 the lock,
// 5.2 silence, 5.8 the lance and the split, 7.3 the cut burns, the light comes back.
(() => {
  const RED = '#ff2e44', HI = '#ffe0e4', DEEP = '#7a0a16';
  Cine.register('zeroday', {
    name: 'Zero Day', word: 'zero day', power: 2000, pierce: true, len: 10400, score: 'zeroday',
    hits: [{ at: 5800, power: 2000 }],
    run(ctx, S) {
      const THREE = ctx.THREE, V = THREE.Vector3, kit = S.kit, F = S.F, { k, ease, smooth, easeIn } = S;
      const H = F.H, B = F.B, C = F.C;
      const own = [], mk = x => (own.push(x), x);
      const root = new THREE.Group(); ctx.scene.add(root);
      const v1 = new V(), v2 = new V(), v3 = new V(), v4 = new V();
      const camPos = ctx.camera.position;
      const SEAM = S.at(B, 0, 0, H * 1.9), FOOT = new V(B.x, 0.05, B.z);

      // the terminal line the caster types, hanging in the air beside it
      const tc = document.createElement('canvas'); tc.width = 512; tc.height = 96;
      const tg = tc.getContext('2d'), ttex = mk(new THREE.CanvasTexture(tc));
      const term = new THREE.Sprite(mk(new THREE.SpriteMaterial({ map: ttex, color: new THREE.Color(RED).multiplyScalar(1.6), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false })));
      term.renderOrder = 9; root.add(term);
      const LINE = '> exec zero_day';
      let typed = -1;
      function drawTerm(n, blink) {
        tg.clearRect(0, 0, 512, 96); tg.font = 'bold 40px monospace'; tg.fillStyle = '#fff'; tg.textBaseline = 'middle';
        const s = LINE.slice(0, n); tg.fillText(s, 16, 48);
        if (blink) tg.fillRect(16 + tg.measureText(s).width + 4, 30, 20, 38);
        ttex.needsUpdate = true;
      }
      // the seam in the sky and the lance: tall billboards that turn to face the camera round their own axis
      const beamMat = (u) => mk(new THREE.ShaderMaterial({ uniforms: u, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform float uK, uT, uW; varying vec2 vUv;
          float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
          void main(){ float x = abs(vUv.x - 0.5) * 2.0;
            float core = exp(-pow(x / max(0.001, uW * 0.18), 2.0)), glow = exp(-x / max(0.001, uW * 0.6)) * 0.5;
            float rain = step(0.55, h(vec2(floor(vUv.x * 40.0), floor(vUv.y * 60.0 + uT * 30.0)))) * smoothstep(1.0, 0.2, x) * 0.5;
            vec3 c = vec3(1.0, 0.88, 0.9) * core * 1.8 + vec3(1.0, 0.12, 0.18) * (glow + rain);
            gl_FragColor = vec4(c * uK, 1.0); }`, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }));
      const seamU = { uK: { value: 0 }, uT: { value: 0 }, uW: { value: 0.3 } }, lanceU = { uK: { value: 0 }, uT: { value: 0 }, uW: { value: 1 } }, cutU = { uK: { value: 0 }, uT: { value: 0 }, uW: { value: 0.15 } };
      const plane = mk(new THREE.PlaneGeometry(1, 1));
      const seam = new THREE.Mesh(plane, beamMat(seamU)), lance = new THREE.Mesh(plane, beamMat(lanceU)), cut = new THREE.Mesh(plane, beamMat(cutU));
      for (const m of [seam, lance, cut]) { m.renderOrder = 8; m.visible = false; root.add(m); }
      function standUp(m, a, b, w) {
        m.position.lerpVectors(a, b, 0.5);
        v1.subVectors(b, a); const L = v1.length(); v1.normalize();
        v2.subVectors(camPos, m.position); v3.crossVectors(v1, v2).normalize(); v2.crossVectors(v3, v1).normalize();
        m.matrix.makeBasis(v3, v1, v2); m.quaternion.setFromRotationMatrix(m.matrix);
        m.scale.set(w, L, 1);
      }

      // ---------- who's who ----------
      const caster = ctx.caster, cg = caster && caster.group, cbot = S.botOf(caster);
      if (cg) S.hold(cg);
      const allies = (ctx.allies || []).filter(a => a.slot !== (caster && caster.slot));
      const home = allies.map(a => a.pos(new V()));
      allies.forEach(a => { if (a.group) S.hold(a.group); });
      const boss = ctx.boss, bg = boss && boss.group;
      if (bg) S.hold(bg);
      const bossP = bg ? bg.position.clone() : new V(), bossR = bg ? bg.rotation.clone() : null;
      const arcPts = Array.from({ length: 24 }, () => new V());

      S.cam.shots([
        // dark: the caster alone, lit from below, typing
        { at: 0, len: 1.2, cut: 1, pose: (u, t, o) => { S.at(C, 4.4 - u * 0.4, 1.4, 0.25, o.pos); S.at(C, 0, 0.45, 0.25, o.look); o.fov = 32; } },
        // the upload: tilt up with the pillar, then along the arc to the boss's sky
        { at: 1.2, len: 1.8, cut: 1, pose: (u, t, o) => { S.at(C, 7, -2.5, 0.8, o.pos); v4.copy(C).setY(C.y + 2 + 12 * ease(u * 1.4)); o.look.copy(v4).lerp(SEAM, smooth((u - 0.45) / 0.55) * 0.8); o.fov = 52; } },
        // the seam opens over the boss
        { at: 3.0, len: 1.2, cut: 1, pose: (u, t, o) => { S.at(C, 17, 3.5, 4.5, o.pos); S.at(B, 0, 0, H * 1.05 + u, o.look); o.fov = 50; } },
        // the lock: low by its feet, the rings closing round it
        { at: 4.2, len: 1.0, cut: 1, pose: (u, t, o) => { S.at(B, H * 1.3, H * 0.5, 1.6, o.pos); o.look.copy(F.core); o.look.y *= 0.8; o.fov = 50 - u * 4; } },
        // silence: the caster's eyes
        { at: 5.2, len: 0.6, cut: 1, pose: (u, t, o) => { S.at(C, 2.7 - u * 0.25, 0.35, 0.18, o.pos); S.at(C, 0, 0.05, 0.22, o.look); o.fov = 30; } },
        // the lance, wide
        { at: 5.8, len: 1.5, cut: 1, pose: (u, t, o) => { S.at(B, H * 1.9 + u * 1.5, H * 0.45, H * 0.32, o.pos); S.at(B, 0, 0, H * 0.75, o.look); o.fov = 54; } },
        // the cut burns; the light comes back; behind the caster
        { at: 7.3, len: 3.1, cut: 1, pose: (u, t, o) => { S.at(C, 5.5, -2.4, 0.6 + u * 1.4, o.pos); o.look.lerpVectors(C, F.core, 0.72); o.look.y = 3 + u; o.fov = 44; } },
      ]);

      let struck = false, opened = false;
      function update(t, dt) {
        const shot = S.cam.index();
        seamU.uT.value = lanceU.uT.value = cutU.uT.value = t;
        // ---------- dark, then the light comes back ----------
        const dark = k(t, 0, 0.35) * (1 - k(t, 7.4, 9.6));
        if (S.grade) {
          const G = S.grade;
          G.uDark.value = 0.78 * dark * (shot === 0 ? 1 : 0.75) - (t > 5.8 && t < 6.4 ? 0.3 * (1 - k(t, 5.8, 6.4)) : 0);
          G.uVig.value = 0.5 + 0.3 * dark;
          G.uSat.value = 1.12 - 0.25 * dark;
          G.uTint.value.set(RED); G.uTintK.value = 0.12 * dark;
          // the split: the picture torn along the lance, then knitting back
          const sp = t > 5.8 ? (1 - smooth(k(t, 6.6, 9.4))) : 0;
          if (sp > 0.001) {
            v1.copy(SEAM).project(ctx.camera); v2.copy(FOOT).project(ctx.camera);
            const a = ctx.camera.aspect;
            v3.set((v2.x - v1.x) * a, v2.y - v1.y, 0).normalize();
            G.uSplitA.value.set(v2.x * 0.5 + 0.5, v2.y * 0.5 + 0.5);
            G.uSplitN.value.set(-v3.y, v3.x);
            G.uSplitK.value = 0.022 * sp * (S.calm ? 0.7 : 1) * (1 + 0.15 * Math.sin(t * 40) * (S.calm ? 0 : 1));
          } else G.uSplitK.value = 0;
          G.uChroma.value = 0.004 + (t > 5.8 ? 0.01 * (1 - k(t, 5.8, 7.5)) : 0);
        }
        kit.sky.k = dark * 0.95; kit.sky.top.set('#020102'); kit.sky.horizon.set('#0c0204'); kit.sky.cloud = 0.4; kit.sky.cloudC.set('#160307');
        kit.sky.glow.set(RED).multiplyScalar(0.6 * k(t, 3.0, 4.0) * (1 - k(t, 7, 9))); kit.sky.glowDir.copy(SEAM).sub(camPos).normalize(); kit.sky.glowW = 0.12;
        S.light(RED, 0.6 * dark, 1 - 0.65 * dark + (t > 5.8 && t < 7 ? 1.2 * (1 - k(t, 5.8, 7)) : 0));
        if (ctx.scene.background && ctx.scene.background.isColor) ctx.scene.background.lerp(S.col.setRGB(0.005, 0, 0.002), 0.12 * dark);

        // ---------- the caster types it ----------
        const n = Math.min(LINE.length, Math.floor(k(t, 0.15, 1.0) * LINE.length));
        if (n !== typed || shot === 0) { typed = n; drawTerm(n, Math.floor(t * 4) % 2 === 0); }
        term.visible = t < 2.2;
        S.at(C, 0.4, 1.05, 0.75, term.position); term.scale.set(1.5, 0.28, 1); term.material.opacity = 1 - k(t, 1.6, 2.2);
        if (cg) {
          if (shot === 0 || shot === 4) S.face(cg, camPos); else S.face(cg, t > 7.3 ? F.core : SEAM);
          cg.position.y += Math.sin(t * 1.5) * 0.04;
          if (cbot) { if (t > 1.0 && t < 7.4) cbot.face('code'); else S.faceOf(cbot, 'smug'); }
          // the red light from below
          if (t < 7.5 && dt > 0 && Math.random() < 0.6) kit.spawn('glow', S.at(C, (Math.random() - 0.5) * 1.6, (Math.random() - 0.5) * 1.6, -1.6, v1), v2.set(0, 1.2, 0), RED, 0.1, 0.9, { glyph: 1 + Math.floor(Math.random() * 2), a: 0.9 });
          if (t > 0.05 && t < 7.5) { S.at(C, 0, 0, -2.1, v1); v1.y = 0.1; kit.flare(v1, RED, 2.2, 0.05, 0.5); }
        }
        // ---------- the upload: a pillar out of the caster, then an arc over to the seam ----------
        if (t > 1.2 && t < 3.6) {
          const up = ease(k(t, 1.2, 1.8)), go = k(t, 1.7, 2.8), fade = 1 - k(t, 3.0, 3.6);
          S.at(C, 0, 0, 0.4, v1); v2.copy(v1).setY(v1.y + 12 * up);
          kit.seg(v1, v2, 0.9, DEEP, 0.4 * fade); kit.seg(v1, v2, 0.3, RED, 0.9 * fade); kit.seg(v1, v2, 0.08, HI, 1.5 * fade);
          if (go > 0) {
            const tail = Math.max(0, go - 0.5);
            for (let i = 0; i < arcPts.length; i++) { const s2 = tail + (go - tail) * i / (arcPts.length - 1); arcPts[i].lerpVectors(v2, SEAM, s2); arcPts[i].y += Math.sin(s2 * Math.PI) * 9; }
            for (let i = 1; i < arcPts.length; i++) { kit.seg(arcPts[i - 1], arcPts[i], 0.6, RED, 0.5 * fade); kit.seg(arcPts[i - 1], arcPts[i], 0.15, HI, 1.2 * fade); }
            if (dt > 0) for (let i = 0; i < 4; i++) kit.spawn('glow', arcPts[arcPts.length - 1], v3.randomDirection().multiplyScalar(3), Math.random() < 0.3 ? HI : RED, 0.5, 0.8, { glyph: 1 + Math.floor(Math.random() * 10), drag: 1.5 });
          }
          if (dt > 0) for (let i = 0; i < 5; i++) { v3.copy(v1).lerp(v2, Math.random()); kit.spawn('glow', v3, v4.set(0, 6 + Math.random() * 6, 0), Math.random() < 0.3 ? HI : RED, 0.35, 0.7, { glyph: 1 + Math.floor(Math.random() * 3) }); }
        }
        // ---------- the seam opens and rains code ----------
        const so = ease(k(t, 2.8, 3.6)) * (1 - k(t, 7.0, 8.6));
        seam.visible = so > 0.01;
        if (seam.visible) { standUp(seam, v1.copy(SEAM).setY(SEAM.y - H * 0.6 * so), v2.copy(SEAM).setY(SEAM.y + H * 0.9 * so), 6 + 2 * k(t, 4.2, 5.6)); seamU.uK.value = so * (0.7 + 0.3 * k(t, 4.2, 5.7)); seamU.uW.value = 0.2 + 0.25 * k(t, 4.4, 5.7); }
        if (!opened && t > 3.0) { opened = true; kit.flare(SEAM, RED, H * 0.8, 0.8, 1.2); S.shake(0.3); }
        if (dt > 0 && so > 0.3 && t < 5.8) for (let i = 0; i < 6; i++) { v1.copy(SEAM).add(v2.set((Math.random() - 0.5) * H * 1.2, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * H * 0.6)); kit.spawn('glow', v1, v3.set(0, -(14 + Math.random() * 10), 0), Math.random() < 0.2 ? HI : RED, 0.55 + Math.random() * 0.4, 1.6, { glyph: 1 + Math.floor(Math.random() * 10), a: 0.9 }); }
        // ---------- the lock: rings round the boss, closing in ----------
        const lock = k(t, 3.9, 5.6) * (1 - k(t, 5.8, 6.1));
        if (lock > 0) {
          for (let r = 0; r < 3; r++) {
            const rr = H * (0.9 - 0.25 * r) * (1 - 0.45 * ease(lock)), y = 0.12 + r * H * 0.28 * ease(lock), spin = t * (r % 2 ? -1.2 : 0.9);
            for (let i = 0; i < 40; i++) { const a0 = spin + i / 40 * Math.PI * 2, a1 = spin + (i + 0.62) / 40 * Math.PI * 2; v1.set(B.x + Math.cos(a0) * rr, y, B.z + Math.sin(a0) * rr); v2.set(B.x + Math.cos(a1) * rr, y, B.z + Math.sin(a1) * rr); kit.seg(v1, v2, 0.14 + 0.06 * r, i % 10 < 7 ? RED : HI, 1.1 * lock); }
          }
          // the crosshair on its core
          const s2 = 3.5 * (1.4 - 0.4 * ease(lock));
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { v1.copy(F.core).addScaledVector(F.side, dx * s2).addScaledVector(F.up, dy * s2); v2.copy(F.core).addScaledVector(F.side, dx * s2 * 0.45).addScaledVector(F.up, dy * s2 * 0.45); kit.seg(v1, v2, 0.12, RED, 1.4 * lock); }
        }
        // ---------- the lance ----------
        const lz = k(t, 5.78, 5.92) * (1 - k(t, 6.3, 7.4));
        lance.visible = lz > 0.01;
        if (lance.visible) { standUp(lance, FOOT, v1.copy(SEAM).setY(SEAM.y + H), H * 0.5 * (0.4 + 0.6 * lz) * (1 + 0.6 * (1 - k(t, 5.8, 6.1)))); lanceU.uK.value = lz * 1.4; lanceU.uW.value = 0.35 + 0.65 * (1 - k(t, 5.8, 6.6)); }
        if (!struck && t >= 5.8) {
          struck = true;
          S.flash(RED, 1); S.shake(1.4);
          kit.ring(v1.copy(FOOT).setY(0.2), F.up, HI, 0.5, H * 2.2, 0.9, 0.05); kit.ring(v1, F.up, RED, 0.5, H * 3.2, 1.6, 0.1);
          kit.flare(F.core, RED, H * 1.3, 0.7, 1.2); kit.flare(F.core, HI, H * 0.4, 0.3, 1.2);
          for (let i = 0; i < 280; i++) { v2.randomDirection().multiplyScalar(14 + Math.random() * 24); kit.spawn('glow', v1.copy(F.core).setY(Math.random() * H), v2, Math.random() < 0.3 ? HI : RED, 0.25 + Math.random() * 0.4, 1.2 + Math.random(), { drag: 1.1, glyph: Math.random() < 0.5 ? 1 + Math.floor(Math.random() * 10) : 0 }); }
          for (let i = 0; i < 40; i++) { v2.randomDirection(); v2.y = Math.abs(v2.y); v2.multiplyScalar(10 + Math.random() * 14); kit.rock(v1.copy(FOOT).setY(1), v2, 0.3 + Math.random() * 0.7, 2.6, 0.9, 16); }
          for (let i = 0; i < 30; i++) { v2.randomDirection(); v2.y = Math.abs(v2.y) * 0.4; kit.spawn('dust', v1.copy(FOOT).setY(1), v2.multiplyScalar(6), '#1c0a0d', 3 + Math.random() * 2, 2.6, { drag: 1.3, grow: 2, a: 0.55 }); }
          if (boss && boss.react) boss.react('break', 2000);
        }
        // the cut through the boss: a burning seam that fades as the picture knits
        const cz = k(t, 5.85, 6.0) * (1 - k(t, 8.4, 10.2));
        cut.visible = cz > 0.01 && bg;
        if (cut.visible) { standUp(cut, v1.copy(FOOT), v2.copy(F.core).setY(H * 1.05), 1.6); cutU.uK.value = cz * (0.8 + 0.2 * Math.sin(t * 17)); }
        if (dt > 0 && cz > 0.2 && Math.random() < 0.9) { v1.copy(FOOT).setY(Math.random() * H); kit.spawn('glow', v1, v2.set((Math.random() - 0.5) * 2, 1 + Math.random() * 2, (Math.random() - 0.5) * 2), Math.random() < 0.5 ? RED : '#ff8a5a', 0.15, 1.4, { drag: 0.5 }); }
        // ---------- the raid backs off ----------
        allies.forEach((a, i) => {
          const back = k(t, 3.3, 4.4);
          v1.copy(home[i]).addScaledVector(v2.subVectors(home[i], B).setY(0).normalize(), 1.2 * back); v1.y -= 0.2 * back;
          if (t > 5.8) v1.addScaledVector(v2, 0.6 * Math.sin(k(t, 5.8, 6.6) * Math.PI));
          a.place(v1);
          const b = S.botOf(a); if (b) S.faceOf(b, t < 3.3 ? 'confused' : 'scared');
          if (a.group) S.face(a.group, F.core);
        });
        // ---------- the boss: locked still, then cut and thrown ----------
        if (bg) {
          const hit = t > 5.8;
          if (hit && boss.pose) boss.pose([['reel', Math.min(1, k(t, 5.8, 6.0)) * (1 - 0.4 * k(t, 8, 10.4))]]);
          bg.position.copy(bossP).addScaledVector(F.dir, -2.5 * ease(k(t, 5.8, 6.4)));
          bg.position.y -= 1.0 * ease(k(t, 5.8, 6.3)) * (1 - 0.5 * k(t, 8, 10.4));
          if (bossR) { bg.rotation.copy(bossR); bg.rotation.y += (t > 4.2 && t < 5.8 ? Math.sin(t * 60) * 0.006 : 0); bg.rotation.x += hit ? 0.18 * ease(k(t, 5.8, 6.2)) * (1 - 0.5 * k(t, 8, 10.4)) : 0; }
        }
      }
      return { update, dispose() { ctx.scene.remove(root); own.forEach(x => x.dispose && x.dispose()); } };
    },
  });
})();
