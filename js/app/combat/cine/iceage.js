// Ice Age (100-combo special): the caster breathes out and an icy wind crosses the arena. Frost creeps over the
// floor (Poly Haven snow), crystals climb the boss from the ground up until it stands frozen in a shell of ice,
// the raid shivers under the snow, everything goes still; the caster taps the air, cracks of light run through the
// ice and the frozen boss shatters.
//
// Beats (seconds): 0 the breath, 1.4 the wind and the frost on the floor, 3.6 the boss freezes from below,
// 6.2 the frozen statue, 7.6 the tap, 8.6 the cracks, 9.6 the shatter, 11.0 snow settles.
(() => {
  const ICE = '#9fe4ff', COLD = '#4aa8ff', WHITE = '#e8f6ff', DEEP = '#1a4a7a';
  const FROST = [3.8, 4.4, 5.0, 5.6, 6.2, 6.8];
  Cine.register('iceage', {
    name: 'Ice Age', word: 'ice age', power: 2400, len: 12400, score: 'iceage',
    hits: [...FROST.map(t => ({ at: Math.round(t * 1000), power: 60 })), { at: 9600, power: 2040 }],
    run(ctx, S) {
      const THREE = ctx.THREE, V = THREE.Vector3, kit = S.kit, F = S.F, { k, ease, smooth, easeIn } = S;
      const H = F.H, B = F.B, C = F.C;
      const own = [], mk = x => (own.push(x), x);
      const root = new THREE.Group(); ctx.scene.add(root);
      const v1 = new V(), v2 = new V(), v3 = new V(), v4 = new V();
      const camPos = ctx.camera.position;

      // ---------- the frost on the floor: Poly Haven snow, spreading out from the caster ----------
      const snow = kit.tex('snow'), snowN = kit.tex('snowN');
      const frostU = { uMap: { value: snow }, uNor: { value: snowN }, uO: { value: new V(C.x, 0, C.z) }, uO2: { value: new V(B.x, 0, B.z) }, uR: { value: 0 }, uR2: { value: 0 }, uT: { value: 0 }, uCam: { value: new V() }, uFade: { value: 1 } };
      const frost = new THREE.Mesh(mk(new THREE.PlaneGeometry(140, 140)), mk(new THREE.ShaderMaterial({ uniforms: frostU,
        vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
        fragmentShader: `uniform sampler2D uMap, uNor; uniform vec3 uO, uO2, uCam; uniform float uR, uR2, uT, uFade; varying vec3 vW;
          float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
          float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
          void main(){
            vec2 p = vW.xz;
            float edgeN = n(p * 0.35) * 5.0 + n(p * 1.4) * 1.6;
            float d1 = length(p - uO.xz) - edgeN, d2 = length(p - uO2.xz) - edgeN;
            float m = max(smoothstep(uR, uR - 3.0, d1), smoothstep(uR2, uR2 - 3.0, d2));
            // frost ferns at the edge: a bright feathered line just ahead of the white
            float fern = max(smoothstep(2.0, 0.0, abs(d1 - uR + 1.0)), smoothstep(2.0, 0.0, abs(d2 - uR2 + 1.0))) * (0.5 + 0.5 * n(p * 6.0));
            vec3 alb = texture2D(uMap, p * 0.18).rgb;
            vec3 nr = texture2D(uNor, p * 0.18).rgb * 2.0 - 1.0;
            float lit = 0.6 + 0.4 * clamp(dot(normalize(vec3(nr.x, nr.z, -nr.y)), normalize(vec3(-0.4, 1.0, 0.3))), 0.0, 1.0);
            vec3 c = alb * vec3(0.78, 0.9, 1.05) * lit * 0.9;
            // glints that catch the light
            float gl = step(0.996, h(floor(p * 24.0))) * (0.5 + 0.5 * sin(uT * 4.0 + h(floor(p * 24.0)) * 30.0));
            c += vec3(0.8, 0.95, 1.0) * gl * 1.4;
            c = mix(c, vec3(0.35, 0.7, 1.0), fern * 0.6);
            float far = length(p - uCam.xz);
            float a = max(m * 0.94, fern * 0.7) * smoothstep(75.0, 35.0, far) * uFade;
            gl_FragColor = vec4(c, a);
          }`,
        transparent: true, depthWrite: false, fog: false })));
      frost.rotation.x = -Math.PI / 2; frost.position.set(B.x, 0.035, B.z); frost.renderOrder = 2; root.add(frost);

      // ---------- where the ice grows on the boss: points on its surface, from the ground up ----------
      const boss = ctx.boss, bg = boss && boss.group, bones = boss && boss.bones;
      if (bg) S.hold(bg);
      const bossP = bg ? bg.position.clone() : new V(), bossR = bg ? bg.rotation.clone() : null;
      const pts = [];
      if (bg) {
        bg.updateMatrixWorld(true);
        const meshes = []; let total = 0;
        bg.traverse(m => { if (m.isMesh && m.geometry && m.geometry.attributes.position && m.visible !== false && !(m.material && m.material.transparent && m.material.opacity < 0.3)) { meshes.push(m); total += m.isInstancedMesh ? m.count * 8 : m.geometry.attributes.position.count; } });
        const want = 300, im = new THREE.Matrix4(), nm = new THREE.Matrix3();
        for (const m of meshes) {
          const pa = m.geometry.attributes.position, na = m.geometry.attributes.normal;
          const share = Math.max(1, Math.round(want * (m.isInstancedMesh ? m.count * 8 : pa.count) / Math.max(1, total)));
          for (let i = 0; i < share; i++) {
            const vi = Math.floor(Math.random() * pa.count);
            const p = new V().fromBufferAttribute(pa, vi), n = na ? new V().fromBufferAttribute(na, vi) : new V(0, 1, 0);
            if (m.isInstancedMesh) { m.getMatrixAt(Math.floor(Math.random() * m.count), im); p.applyMatrix4(im); n.transformDirection(im); }
            p.applyMatrix4(m.matrixWorld); n.transformDirection(m.matrixWorld);
            pts.push({ p, n: n.normalize(), len: 0.6 + Math.random() * 1.6, r: 0.25 + Math.random() * 0.45, spin: Math.random() * 6, v: new V(), w: Math.random() * 6 - 3, crack: Math.random() });
          }
        }
      }
      // the ground freezes before the head, so the climb reads
      let lo = Infinity, hi = -Infinity;
      for (const q of pts) { lo = Math.min(lo, q.p.y); hi = Math.max(hi, q.p.y); }
      for (const q of pts) q.h = (q.p.y - lo) / Math.max(1, hi - lo);
      // a ring of crystals on the floor round the boss and round each of the raid
      const ground = [];
      for (let i = 0; i < 46; i++) { const a = Math.random() * Math.PI * 2, r = H * (0.15 + Math.random() * 0.4); ground.push({ p: new V(B.x + Math.cos(a) * r, 0, B.z + Math.sin(a) * r), n: v1.set(Math.cos(a) * 0.5, 1, Math.sin(a) * 0.5).normalize().clone(), len: 1 + Math.random() * 2.6, r: 0.3 + Math.random() * 0.5, spin: Math.random() * 6, h: 0, v: new V(), w: Math.random() * 6 - 3, crack: Math.random() }); }

      // ---------- who's who ----------
      const caster = ctx.caster, cg = caster && caster.group, cbot = S.botOf(caster);
      if (cg) S.hold(cg);
      const allies = (ctx.allies || []).filter(a => a.slot !== (caster && caster.slot));
      const home = allies.map(a => a.pos(new V()));
      allies.forEach(a => { if (a.group) S.hold(a.group); });
      const allyIce = home.map(p => Array.from({ length: 4 }, () => ({ o: new V((Math.random() - 0.5) * 1.4, -0.9 - Math.random() * 0.4, (Math.random() - 0.5) * 1.4), len: 0.4 + Math.random() * 0.5, spin: Math.random() * 6 })));
      const wind = v4.subVectors(B, C).setY(0).normalize().clone();

      // ---------- shots ----------
      S.cam.shots([
        // the breath: close in front of the caster
        { at: 0, len: 1.4, cut: 1, pose: (u, t, o) => { S.at(C, 3.0 - u * 0.3, -1.3, 0.1, o.pos); S.at(C, 0, -0.1, 0.25, o.look); o.fov = 34; } },
        // the wind: low over the floor, the frost running out ahead of us toward the boss
        { at: 1.4, len: 2.2, cut: 1, pose: (u, t, o) => { S.at(C, 2.5 - u * 3, 2.6, 0.7, o.pos); o.look.lerpVectors(C, F.core, 0.55 + u * 0.1); o.look.y = 2 + u * 3; o.fov = 50; } },
        // the boss freezes from its base up
        { at: 3.6, len: 1.3, cut: 1, pose: (u, t, o) => { S.at(B, H * 0.75, H * 0.35, H * 0.12, o.pos); o.look.copy(F.core); o.look.y = lo + (hi - lo) * (0.2 + 0.35 * u); o.fov = 46; } },
        // the arena whitens, the raid shivers
        { at: 4.9, len: 1.3, cut: 1, pose: (u, t, o) => { S.at(B, H * 2.0 - u * 1.5, -H * 0.7, H * 0.38, o.pos); S.at(B, H * 0.15, 0, H * 0.55, o.look); o.fov = 54; } },
        // the statue: a slow drift round it from low down
        { at: 6.2, len: 1.4, cut: 1, pose: (u, t, o) => { const a = -0.5 + u * 0.35; o.pos.copy(B).addScaledVector(F.dir, Math.cos(a) * H * 1.05).addScaledVector(F.side, Math.sin(a) * H * 1.05).setY(1.4); o.look.copy(F.core); o.look.y = lo + (hi - lo) * 0.62; o.fov = 46; } },
        // the tap: the caster to camera
        { at: 7.6, len: 1.0, cut: 1, pose: (u, t, o) => { S.at(C, 2.3, 0.9, 0.2, o.pos); S.at(C, 0, 0.1, 0.25, o.look); o.fov = 32; } },
        // cracks of light through the ice
        { at: 8.6, len: 1.0, cut: 1, pose: (u, t, o) => { S.at(B, H * 0.6, -H * 0.18, H * 0.55, o.pos); o.look.copy(F.core); o.look.y = lo + (hi - lo) * 0.7; o.fov = 40 - u * 4; } },
        // the shatter
        { at: 9.6, len: 1.4, cut: 1, pose: (u, t, o) => { S.at(B, H * 1.9 + u * 1.5, H * 0.6, H * 0.35, o.pos); o.look.copy(F.core); o.look.y = (lo + hi) * 0.5; o.fov = 52; } },
        // snow settles behind the caster
        { at: 11.0, len: 1.4, cut: 1, pose: (u, t, o) => { S.at(C, 4.0, -2.0, 0.6 + u * 0.8, o.pos); o.look.lerpVectors(C, F.core, 0.7); o.look.y = 3; o.fov = 44; } },
      ]);

      let shattered = false, breathed = false, tapped = false, cracks = 0, iced = false;
      function update(t, dt) {
        const shot = S.cam.index();
        frostU.uT.value = t; frostU.uCam.value.copy(camPos);
        // the frost: from the caster out to the boss, then over the whole arena; it thaws at the end
        frostU.uR.value = 1 + 70 * easeIn(k(t, 0.8, 5.5)) * 0.6 + 40 * k(t, 0.8, 5.5) * 0.4;
        frostU.uR2.value = H * 0.9 * ease(k(t, 3.0, 5.0));
        frostU.uFade.value = 1 - k(t, 11.2, 12.4);
        // ---------- the cold: light, sky and grade turn blue-white ----------
        const cold = k(t, 0.6, 4.0) * (1 - k(t, 11.0, 12.4));
        kit.sky.k = cold * 0.9; kit.sky.top.set('#0c1a2a'); kit.sky.horizon.set('#5a7890'); kit.sky.cloud = 0.9; kit.sky.cloudC.set('#8aa4bc');
        kit.sky.glow.set('#bfe8ff').multiplyScalar(0.25); kit.sky.glowDir.set(0, 1, 0); kit.sky.glowW = 0.6;
        S.light(ICE, 0.7 * cold, 1 + 0.25 * cold);
        if (S.grade) {
          const G = S.grade;
          G.uTint.value.set('#a8d8ff'); G.uTintK.value = 0.28 * cold;
          G.uSat.value = 1.12 - 0.2 * cold * (1 - k(t, 9.6, 10.2) * 0.5);
          G.uDark.value = (t > 8.6 && t < 9.6 ? 0.18 * k(t, 8.6, 9.0) : 0);
          G.uVig.value = 0.45;
        }
        if (ctx.scene.background && ctx.scene.background.isColor) ctx.scene.background.lerp(S.col.setRGB(0.12, 0.16, 0.2), 0.08 * cold);
        if (ctx.scene.fog && ctx.scene.fog.color) ctx.scene.fog.color.lerp(S.col.setRGB(0.35, 0.45, 0.55), 0.1 * cold);
        // ---------- the wind and the snow ----------
        const gust = k(t, 1.2, 2.2) * (1 - k(t, 6.0, 7.4)) + 0.25 * k(t, 9.6, 10.0) * (1 - k(t, 11, 12.4));
        kit.wind.copy(wind).multiplyScalar(22 * gust).add(v1.copy(F.side).multiplyScalar(4 * gust)); kit.wind.y = -1;
        if (dt > 0) {
          const n = Math.ceil((10 + 40 * gust) * (kit.quality() < 0.7 ? 0.5 : 1));
          for (let i = 0; i < n; i++) {
            v1.copy(camPos).add(v2.set((Math.random() - 0.5) * 50, (Math.random() - 0.3) * 18, (Math.random() - 0.5) * 50)); v1.y = Math.max(0.3, v1.y);
            if (i % 2) kit.spawn('dust', v1, v2.copy(kit.wind).add(v3.set(0, -2, 0)), WHITE, 0.05 + Math.random() * 0.12, 2.5, { wind: 1, a: 0.85, fadeIn: 0.2 });
            else if (gust > 0.1) kit.line(v1, v2.copy(kit.wind).multiplyScalar(1.6), '#dff4ff', 0.06, 0.03, 0.9, { wind: 0.5, a: 0.25 * gust });
          }
          // low drifting snow along the floor
          for (let i = 0; i < 6 * gust; i++) { v1.copy(C).lerp(B, Math.random()).add(v2.set((Math.random() - 0.5) * 30, 0.2, (Math.random() - 0.5) * 30)); kit.spawn('dust', v1, v2.copy(kit.wind).multiplyScalar(0.8), '#cfe6f5', 1.2 + Math.random() * 1.5, 2, { wind: 0.7, grow: 1.5, a: 0.18, fadeIn: 0.4 }); }
        }
        // ---------- the breath ----------
        if (cg) {
          const breath = k(t, 0.3, 0.6) * (1 - k(t, 1.3, 1.9));
          if (dt > 0 && breath > 0) for (let i = 0; i < 8 * breath; i++) {
            S.at(C, 0.6, 0, 0.1, v1);
            v2.subVectors(F.core, C).setY(0).normalize().multiplyScalar(-1);   // toward the camera side, out of its face
            v2.copy(wind).multiplyScalar(6 + Math.random() * 6).add(v3.set((Math.random() - 0.5) * 3, Math.random() * 1.5, (Math.random() - 0.5) * 3));
            kit.spawn('dust', v1, v2, Math.random() < 0.5 ? '#dff4ff' : '#a9d8ff', 0.6 + Math.random() * 0.8, 1.6, { drag: 0.8, grow: 3, a: 0.35, fadeIn: 0.1 });
            if (i % 2) kit.spawn('glow', v1, v2.multiplyScalar(1.2), ICE, 0.08, 1.2, { drag: 0.5, glyph: 12 });
          }
          if (!breathed && t > 0.3) { breathed = true; S.at(C, 0, 0, 0.05, v1); kit.ring(v1, F.up, ICE, 0.3, 5, 1.2, 0.1); kit.ring(v1, F.up, WHITE, 0.2, 3, 0.8, 0.15); }
          if (shot === 0 || shot === 5) S.face(cg, camPos); else S.face(cg, F.core);
          cg.position.y += Math.sin(t * 1.3) * 0.05;
          if (cbot) S.faceOf(cbot, t > 7.9 && t < 8.3 ? 'snap' : 'smug');
          // the tap: a little dip and a point of ice light
          const tp = t - 7.95, dip = tp > 0 && tp < 0.35 ? Math.sin(tp / 0.35 * Math.PI) * 0.3 : 0;
          cg.rotation.x = dip;
          if (!tapped && t > 7.95) { tapped = true; S.at(C, 0.5, 0.4, 0.3, v1); kit.flare(v1, ICE, 1.2, 0.5, 1.4); kit.ring(v1, null, WHITE, 0.05, 1.6, 0.5, 0.15); }
        }
        // ---------- the raid: shivering under the snow ----------
        allies.forEach((a, i) => {
          const shiver = k(t, 2.5, 4) * (1 - k(t, 9.6, 10.5));
          v1.copy(home[i]); v1.x += Math.sin(t * 40 + i * 3) * 0.04 * shiver; v1.y -= 0.3 * shiver;
          a.place(v1);
          const b = S.botOf(a); if (b) S.faceOf(b, t < 2.5 ? 'confused' : 'scared');
          if (a.group) { S.face(a.group, F.core); a.group.rotation.x = 0.2 * shiver; }
          // a little ice on each of them
          const ice = ease(k(t, 3.5 + i * 0.07, 5.5 + i * 0.07)) * (1 - k(t, 10.6, 11.6));
          for (const s of allyIce[i]) kit.shard(v2.copy(home[i]).add(s.o).setY(Math.max(0, home[i].y - 1.6)), F.up, s.len, 0.12, ice, 0, s.spin);
        });
        // ---------- the boss freezes from below, then shatters ----------
        const climb = k(t, 3.5, 6.6);   // the frost line climbs from its base to its head over 3 s
        if (bg) {
          const list = [];
          if (t > 3.5 && t < 9.6) list.push(['raise', 0.3 * k(t, 3.5, 4.5)]);
          if (t > 9.6) list.push(['reel', Math.min(1, k(t, 9.6, 9.9)) * (1 - 0.4 * k(t, 11, 12.4))]);
          if (list.length && boss.pose) boss.pose(list);
          // it fights the ice, slower and slower, then stands still
          const fight = k(t, 3.5, 4.0) * (1 - k(t, 5.4, 6.4));
          if (bossR) { bg.rotation.copy(bossR); bg.rotation.y += Math.sin(t * 9) * 0.03 * fight; bg.rotation.x += t > 9.6 ? 0.22 * ease(k(t, 9.6, 10.2)) * (1 - 0.4 * k(t, 11, 12.4)) : 0; }
          bg.position.copy(bossP).addScaledVector(F.dir, -3 * ease(k(t, 9.6, 10.3)));
          if (!iced && t >= 3.6) { iced = true; if (boss.react) boss.react('freeze', 9000); }
        }
        const crackK = k(t, 8.6, 9.55);
        for (const q of pts.concat(ground)) {
          if (!shattered) {
            const g = ease(k(climb, q.h - 0.08, q.h + 0.12));
            const glow = crackK > 0 ? Math.max(0, Math.sin((crackK * 3 - q.crack) * Math.PI)) * 2.5 * crackK : 0;
            v1.copy(q.p).addScaledVector(q.n, -0.15);
            kit.shard(v1, v2.copy(q.n).add(v3.set(0, 0.35, 0)), q.len * (q.h === 0 ? 1.4 : 1), q.r, g, glow, q.spin);
          } else if (q.v.lengthSq() > 0) {
            q.v.y -= 22 * dt; q.p.addScaledVector(q.v, dt); q.spin += q.w * dt;
            if (q.p.y < 0.1) { q.p.y = 0.1; q.v.multiplyScalar(0.3); q.v.y = Math.abs(q.v.y) * 0.3; }
            const fade = 1 - k(t, 10.6, 12.0);
            kit.shard(q.p, v2.copy(q.v).normalize().lengthSq() ? v2 : F.up, q.len * 0.8, q.r * 0.8, fade, 0.4 * fade, q.spin);
          }
        }
        // the cracks: three sounds and a spray of glints each
        while (cracks < 3 && t > [8.7, 9.1, 9.35][cracks]) { cracks++; S.shake(0.25 * cracks); for (let i = 0; i < 20; i++) { const q = pts[Math.floor(Math.random() * pts.length)]; if (q) kit.spawn('glow', q.p, v2.randomDirection().multiplyScalar(2), WHITE, 0.15, 0.5, { drag: 2 }); } }
        if (!shattered && t >= 9.6) {
          shattered = true;
          S.flash('#7ec8ff', 1); S.shake(1.1);
          for (const q of pts.concat(ground)) { q.v.subVectors(q.p, F.core).setY(0).normalize().multiplyScalar(8 + Math.random() * 16); q.v.y = 4 + Math.random() * 10; }
          kit.ring(v1.copy(F.core), null, WHITE, 1, H * 1.6, 0.8, 0.06); kit.ring(v2.copy(B).setY(0.3), F.up, ICE, 1, H * 2.6, 1.3, 0.08);
          kit.flare(F.core, ICE, H * 1.1, 0.7, 1.0);
          for (let i = 0; i < 200; i++) { v2.randomDirection().multiplyScalar(8 + Math.random() * 20); kit.spawn('glow', F.core, v2, Math.random() < 0.4 ? WHITE : ICE, 0.12 + Math.random() * 0.25, 1.2 + Math.random(), { drag: 1.4, grav: 5, glyph: Math.random() < 0.3 ? 14 : 0 }); }
          for (let i = 0; i < 50; i++) { v1.copy(F.core).add(v3.randomDirection().multiplyScalar(H * 0.25)); v2.copy(v3).multiplyScalar(6 + Math.random() * 6); kit.spawn('dust', v1, v2, '#e6f4ff', 2.5 + Math.random() * 2.5, 2.6, { drag: 1.5, grow: 2, a: 0.5 }); }
          if (boss && boss.react) boss.react('break', 2040);
        }
        // after: a soft fall of snow
        if (dt > 0 && t > 10.2) for (let i = 0; i < 6; i++) { v1.copy(camPos).add(v2.set((Math.random() - 0.5) * 40, 6 + Math.random() * 10, (Math.random() - 0.5) * 40)); kit.spawn('dust', v1, v2.set(0.5, -1.5 - Math.random(), 0), WHITE, 0.06 + Math.random() * 0.08, 5, { a: 0.8, fadeIn: 0.5 }); }
      }
      return { update, dispose() { ctx.scene.remove(root); own.forEach(x => x.dispose && x.dispose()); } };
    },
  });
})();
