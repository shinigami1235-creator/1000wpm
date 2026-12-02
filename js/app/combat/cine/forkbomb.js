// Fork Bomb (100-combo special, our own): the caster types the oldest joke in a shell, :(){ :|:& };: , and forks.
// Two of it, four, eight, on up to a sky full of copies of the same smug bot. They ring the boss, every orb
// charges, the original snaps and they all fire at once; then the copies exit back into the one that started it.
//
// Beats (seconds): 0 the line, 1.2 the forks double (2 to 128), 4.0 the ring closes over the boss, 6.0 silence and
// the snap, 6.4 the volley, 8.6 they come home, 10.0 calm.
(() => {
  const CYAN = '#3ee6ff', HI = '#e8fbff';
  const VOLLEY = [6.45, 6.7, 6.95, 7.2, 7.45, 7.7, 7.95];
  Cine.register('forkbomb', {
    name: 'Fork Bomb', word: 'fork bomb', power: 2400, len: 11600, score: 'forkbomb',
    hits: [...VOLLEY.map(t => ({ at: Math.round(t * 1000), power: 200 })), { at: 8200, power: 1000 }],
    run(ctx, S) {
      const THREE = ctx.THREE, V = THREE.Vector3, kit = S.kit, F = S.F, { k, ease, smooth, easeIn } = S;
      const H = F.H, B = F.B, C = F.C;
      const own = [], mk = x => (own.push(x), x);
      const root = new THREE.Group(); ctx.scene.add(root);
      const v1 = new V(), v2 = new V(), v3 = new V();
      const camPos = ctx.camera.position;
      const caster = ctx.caster, cg = caster && caster.group, cbot = S.botOf(caster);
      if (cg) S.hold(cg);
      // the copies are placed by their group's origin, which sits under the bot (BotKit hovers it above its group)
      const CO = new V();
      const col = new THREE.Color(cbot && cbot.glowMat ? cbot.glowMat.color : CYAN);
      const glowHex = '#' + col.clone().multiplyScalar(1 / Math.max(1, col.r, col.g, col.b)).getHexString();

      // ---------- the copies: every mesh of the caster's bot, instanced ----------
      const N = kit.quality() < 0.7 ? 64 : 128;
      const parts = [];
      if (cg) {
        cg.updateMatrixWorld(true);
        const inv = new THREE.Matrix4().copy(cg.matrixWorld).invert();
        cg.traverse(m => {
          if (!m.isMesh || m.isInstancedMesh || m.isSkinnedMesh || !m.visible || parts.length > 80) return;
          const im = new THREE.InstancedMesh(m.geometry, m.material, N); im.count = 0; im.frustumCulled = false;
          im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
          root.add(im); parts.push({ im, rel: new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld) });
        });
      }
      // where each copy goes: a dome of rings over the boss, nearest first
      const slots = [];
      for (let i = 0; i < N; i++) {
        const ring = Math.floor(Math.sqrt(i / 2)), inRing = i - 2 * ring * ring, nIn = 4 * ring + 2;
        const a = (inRing / nIn) * Math.PI * 2 + ring * 0.7, r = H * (0.75 + 0.09 * ring);
        slots.push(new V(B.x + Math.cos(a) * r, H * (0.3 + 0.13 * ring) + Math.sin(a * 3) * 1.5, B.z + Math.sin(a) * r * 0.9));
      }
      // a copy is born at 1.2 + 0.35 * log2(i + 1): the doubling
      const born = slots.map((_, i) => 1.2 + 0.36 * Math.floor(Math.log2(i + 1)));
      const parent = slots.map((_, i) => (i === 0 ? -1 : Math.floor((i - 1) / 2)));
      const pos = slots.map(() => new V()), M = new THREE.Matrix4(), TM = new THREE.Matrix4(), Q = new THREE.Quaternion(), SC = new V(1, 1, 1), E = new THREE.Euler();

      // the shell line, typed in the air beside the caster
      const tc = document.createElement('canvas'); tc.width = 512; tc.height = 96;
      const tg = tc.getContext('2d'), ttex = mk(new THREE.CanvasTexture(tc));
      const term = new THREE.Sprite(mk(new THREE.SpriteMaterial({ map: ttex, color: col.clone().multiplyScalar(1.4), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false })));
      term.renderOrder = 9; root.add(term);
      const LINE = ':(){ :|:& };:';
      let typed = -1;

      const hov = (window.BotKit && BotKit.HOVER ? BotKit.HOVER : 2.3) * 0.78;
      CO.copy(C).setY(C.y - hov);
      const allies = (ctx.allies || []).filter(a => a.slot !== (caster && caster.slot));
      const home = allies.map(a => a.pos(new V()));
      allies.forEach(a => { if (a.group) S.hold(a.group); });
      const boss = ctx.boss, bg = boss && boss.group, bones = boss && boss.bones;
      if (bg) S.hold(bg);
      const bossP = bg ? bg.position.clone() : new V(), bossR = bg ? bg.rotation.clone() : null;

      S.cam.shots([
        { at: 0, len: 1.2, cut: 1, pose: (u, t, o) => { S.at(C, 4.4 - u * 0.4, 1.6, 0.3, o.pos); S.at(C, 0, 0.5, 0.35, o.look); o.fov = 32; } },
        // the forks: a pull back as they multiply round the caster
        { at: 1.2, len: 1.6, cut: 1, pose: (u, t, o) => { S.at(C, 7 + 6 * ease(u), 3, 1.5 + 2 * u, o.pos); S.at(C, -2 * u, 0, 1.5 + 2.5 * u, o.look); o.fov = 46; } },
        // the sky fills: low, looking up past the boss at the swarm
        { at: 2.8, len: 1.4, cut: 1, pose: (u, t, o) => { S.at(B, H * 1.4, H * 0.45, 1.5, o.pos); S.at(B, 0, 0, H * (0.8 + 0.25 * u), o.look); o.fov = 58; } },
        // the ring closes: high and wide
        { at: 4.2, len: 1.8, cut: 1, pose: (u, t, o) => { S.at(B, H * 2.2 - u * 3, H * 0.9, H * 0.95, o.pos); S.at(B, 0, 0, H * 0.45, o.look); o.fov = 56; } },
        // the snap
        { at: 6.0, len: 0.45, cut: 1, pose: (u, t, o) => { S.at(C, 3.0, 0.8, 0.25, o.pos); S.at(C, 0, 0.1, 0.25, o.look); o.fov = 30; } },
        // the volley
        { at: 6.45, len: 1.9, cut: 1, pose: (u, t, o) => { S.at(B, H * 1.9 + u * 2, H * 0.7, H * 0.3, o.pos); S.at(B, 0, 0, H * 0.6, o.look); o.fov = 56; } },
        // they come home; calm
        { at: 8.35, len: 3.25, cut: 1, pose: (u, t, o) => { S.at(C, 6.5, 2.4, 0.8 + u * 1.2, o.pos); o.look.lerpVectors(C, F.core, 0.55); o.look.y = 3 + u * 2; o.fov = 46; } },
      ]);

      let snapped = false, vi = 0, last = 0;
      function update(t, dt) {
        const shot = S.cam.index();
        // the shell line
        const n = Math.min(LINE.length, Math.floor(k(t, 0.15, 1.0) * LINE.length));
        if (n !== typed) { typed = n; tg.clearRect(0, 0, 512, 96); tg.font = 'bold 44px monospace'; tg.fillStyle = '#fff'; tg.textBaseline = 'middle'; tg.fillText(LINE.slice(0, n), 16, 48); ttex.needsUpdate = true; }
        term.visible = t < 1.9; S.at(C, 0.5, 1.3, 1.0, term.position); term.scale.set(2.6, 0.5, 1); term.material.opacity = 1 - k(t, 1.3, 1.9);
        // ---------- the copies ----------
        const home2 = k(t, 8.6, 9.6);   // they exit, back into the caster
        let alive = 0;
        for (let i = 0; i < N; i++) {
          const b = born[i];
          if (t < b || home2 >= 1) continue;
          const from = parent[i] < 0 ? CO : pos[parent[i]];
          const u = ease(k(t, b, b + 0.9));
          pos[i].lerpVectors(from, slots[i], u);
          if (t < b + 0.9) pos[i].y += Math.sin(u * Math.PI) * 1.5;
          pos[i].y += Math.sin(t * 2 + i) * 0.15;
          if (home2 > 0) pos[i].lerp(CO, easeIn(k(home2, i / N * 0.4, i / N * 0.4 + 0.6)));
          v1.subVectors(F.core, pos[i]);
          E.set(0, Math.atan2(v1.x, v1.z), 0, 'YXZ'); Q.setFromEuler(E);
          // the volley: each one kicks back as it fires
          const kick = t > 6.4 && t < 8.4 ? Math.max(0, Math.sin((t - 6.4 - (i % 7) * 0.25) * 12)) * 0.25 : 0;
          v2.copy(pos[i]).addScaledVector(v1.normalize(), -kick);
          SC.setScalar(Math.min(1, k(t, b, b + 0.15) * 1.2));
          M.compose(v2, Q, SC);
          for (const p of parts) p.im.setMatrixAt(alive, TM.multiplyMatrices(M, p.rel));
          // a pop of light as it splits off
          if (dt > 0 && t - dt < b && t >= b) { kit.ring(from, null, glowHex, 0.1, 1.6, 0.4, 0.15); kit.flare(from, glowHex, 1.4, 0.3, 1.2); }
          // its orb charges over the boss
          if (t > 4.6 && t < 6.45 && dt > 0 && Math.random() < 0.25) kit.spawn('glow', v3.copy(pos[i]).addScaledVector(v1, 0.9).setY(pos[i].y + 2.0), null, glowHex, 0.25 + 0.4 * k(t, 4.6, 6.4), 0.25, { a: 0.9 });
          alive++;
        }
        for (const p of parts) { p.im.count = alive; p.im.instanceMatrix.needsUpdate = true; }
        // the volley: lines from every copy into the boss, in waves
        if (t > 6.4 && t < 8.35) {
          for (let i = 0; i < alive; i++) {
            const ph = (t - 6.4 - (i % 7) * 0.25);
            if (ph < 0 || ph > 0.22) continue;
            v1.copy(pos[i]).setY(pos[i].y + 1.9); v2.copy(F.core).add(v3.set(Math.sin(i * 7.1) * 2, Math.cos(i * 3.3) * 3, Math.sin(i * 2.3) * 1.5));
            kit.seg(v1, v2, 0.14, glowHex, 1.2 * (1 - ph / 0.22)); kit.seg(v1, v2, 0.04, HI, 1.6 * (1 - ph / 0.22));
          }
        }
        while (vi < VOLLEY.length && t >= VOLLEY[vi]) {
          S.shake(0.5 + vi * 0.06);
          for (let j = 0; j < 40; j++) kit.spawn('glow', v1.copy(F.core).add(v2.randomDirection().multiplyScalar(3)), v3.randomDirection().multiplyScalar(10 + Math.random() * 10), Math.random() < 0.3 ? HI : glowHex, 0.2 + Math.random() * 0.3, 0.8, { drag: 1.5, glyph: Math.random() < 0.3 ? 1 + (j % 2) : 0 });
          kit.flare(F.core, glowHex, H * 0.5, 0.25, 1.0);
          vi++;
        }
        if (t >= 8.2 && last < 8.2) {
          S.flash(glowHex, 1); S.shake(1.2);
          kit.ring(F.core, null, HI, 1, H * 1.3, 0.8, 0.06); kit.ring(v1.copy(B).setY(0.2), F.up, glowHex, 1, H * 2.4, 1.3, 0.08);
          kit.flare(F.core, glowHex, H * 1.2, 0.8, 1.1);
          for (let j = 0; j < 160; j++) kit.spawn('glow', F.core, v2.randomDirection().multiplyScalar(14 + Math.random() * 18), Math.random() < 0.3 ? HI : glowHex, 0.2 + Math.random() * 0.4, 1.4, { drag: 1.2, grav: 3 });
          if (boss && boss.react) boss.react('break', 1000);
        }
        // they come home in streaks
        if (home2 > 0 && home2 < 1 && dt > 0) for (let i = 0; i < 6; i++) { const j = Math.floor(Math.random() * N); v1.copy(pos[j]).setY(pos[j].y + 1.5); kit.line(v1, v2.subVectors(C, v1).multiplyScalar(2.5), glowHex, 0.08, 0.06, 0.4, { a: 0.8 }); }
        if (t >= 9.6 && last < 9.6) { kit.flare(C, glowHex, 4, 0.6, 1.4); kit.ring(C, null, HI, 0.2, 3, 0.5, 0.15); }
        last = t;
        // ---------- the caster ----------
        if (cg) {
          if (shot === 0 || shot === 4 || (shot === 6 && t > 10)) S.face(cg, camPos); else S.face(cg, F.core);
          cg.position.y += Math.sin(t * 1.5) * 0.04;
          const sn = t - 6.1, snap = sn > 0 && sn < 0.3 ? Math.sin(sn / 0.3 * Math.PI) * 0.45 : 0;
          cg.rotation.z = snap;
          if (!snapped && t > 6.1) { snapped = true; S.at(C, 0.35, 0.55, 0.3, v1); kit.flare(v1, glowHex, 0.35, 0.3, 1.5); kit.ring(v1, null, HI, 0.02, 0.45, 0.35, 0.2); }
          if (cbot) S.faceOf(cbot, t > 6.05 && t < 6.5 ? 'snap' : 'smug');
        }
        // the raid looks up at the swarm, then cheers it on
        allies.forEach((a, i) => { a.place(home[i]); const b = S.botOf(a); if (b) S.faceOf(b, t < 4 ? 'confused' : t < 8.2 ? 'scared' : 'smug'); if (a.group) { S.face(a.group, F.core); a.group.rotation.x = -0.35 * k(t, 2, 3) * (1 - k(t, 9, 10)); } });
        // the boss looks round at what's surrounding it, then takes the volley
        if (bg) {
          const list = [];
          if (t > 6.4) list.push(['reel', 0.5 * k(t, 6.4, 6.6) + 0.5 * k(t, 8.2, 8.4)]);
          if (list.length && boss.pose) boss.pose(list);
          if (bones && bones.head) { bones.head.rotation.y += Math.sin((t - 3) * 1.6) * 0.5 * k(t, 3, 4) * (1 - k(t, 6, 6.4)); bones.head.rotation.x -= 0.3 * k(t, 3, 4) * (1 - k(t, 6, 6.4)); }
          bg.position.copy(bossP).addScaledVector(F.dir, -2.5 * ease(k(t, 8.2, 8.8)));
          if (bossR) { bg.rotation.copy(bossR); bg.rotation.x += 0.15 * k(t, 8.2, 8.6) * (1 - 0.5 * k(t, 10, 11.6)) + (t > 6.4 && t < 8.2 ? Math.sin(t * 40) * 0.01 : 0); }
        }
        if (S.grade) { S.grade.uDark.value = 0.15 * k(t, 2.8, 4) * (1 - k(t, 8.2, 9)); S.grade.uVig.value = 0.45; }
      }
      return { update, dispose() { ctx.scene.remove(root); for (const p of parts) p.im.dispose(); own.forEach(x => x.dispose && x.dispose()); } };
    },
  });
})();
