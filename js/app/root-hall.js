// The World Boss arena: the Root Server Hall (Gid, 3 Dec 2026: "make each level different and unique...
// Let environment be interactive with bosses and bots using it"). Plan: claude/stormtyper-arenas-plan.md.
//
// Rows of server racks run out from the boss like aisles, cable trenches carry pulses of data in to
// him, and cooling towers stand at the back of the hall. The fight uses them:
//   topple(at)          a blow that lands near a row knocks it over like dominoes
//   cover(points, til)  racks rise out of the floor in front of a squad that blocks, and shake when it holds
//   pop(at, n)          floor plates burst up round a big impact and tumble
//   throwPlate(a, b, s) the boss tears a floor plate up and throws it (phase 4 volleys)
//   vent(k)             the cooling towers blow steam; they vent harder as the fight heats up
//   view(fn)            a cutscene's camera: fn(x, z) true sinks the rack standing there, fast; view(null) gives the
//                       hall back to the game camera
//   prop(kind)          one free-standing 'rack' or 'tower' in the hall's look, for a cutscene to move about
//                       (js/app/combat/cine/team/syntax-wb.js): { group, glow, dispose } or null before the models load
// The arena turns under the camera (boss3d orbit), so the racks live in the turning floor group and
// any rack that would stand between the camera and the fight sinks into the floor until the view moves on.
//
// The two models are stand-ins (assets/arenas/hall/server-rack.glb, cooling-tower.glb). A Meshy model
// can replace either file as long as it keeps a mesh named "body" and one named "glow". Budget: a rack
// is drawn about 40 times, so keep it under 800 triangles; a tower under 2.5K.
(function () {
  'use strict';
  const ROWS = 12, PER = 6, COVER = 6, PLATES = 10, TOWERS = 5, STEAM = 48;

  function create(THREE, o) {
    const { env, scene, pal } = o;
    const reduce = !!o.reduce, camZf = typeof o.camZ === 'function' ? o.camZ : () => o.camZ || 30;
    const burst = o.burst || (() => {});
    const keep = o.keep || (x => x);
    const V = THREE.Vector3, M4 = THREE.Matrix4;
    const rnd = (a, b) => a + Math.random() * (b - a);
    const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
    const smooth = x => x * x * (3 - 2 * x);
    let detail = 1, phase = 0, ventK = 0.1, ventBoost = 0, charge = 0, loaded = false;

    // ---------- racks: twelve rows of six, plus a few for cover ----------
    const racks = [];
    for (let r = 0; r < ROWS; r++) {
      const a = (r / ROWS) * Math.PI * 2 + Math.PI / ROWS, r0 = r % 2 ? 17.5 : 16;
      for (let k = 0; k < PER; k++) {
        const rr = r0 + k * 1.04;
        racks.push({ row: r, k, x: Math.sin(a) * rr, z: Math.cos(a) * rr, yaw: a - Math.PI / 2, rise: 1, tip: 0, tipAt: -1, tipTo: 0, sparked: false, seed: Math.random() * 6.28, cover: false });
      }
    }
    const rowDown = new Float32Array(ROWS).fill(-1);   // when a toppled row comes back
    for (let i = 0; i < COVER; i++) racks.push({ cover: true, on: false, x: 0, z: 0, yaw: 0, rise: 0, tip: 0, until: 0, shake: -9, seed: Math.random() * 6.28 });
    const N = racks.length;
    // the arena's look: dark bodies with glowing edges (boss3d's block shader), a little light from above,
    // and the far ones sinking into the dark. Edges come from the model's own box, so a Meshy rack gets them too.
    const outlineMat = (colK, inst) => keep(new THREE.ShaderMaterial({
      uniforms: { uCol: { value: pal.a.clone() }, uMin: { value: new V(-0.5, 0, -0.5) }, uMax: { value: new V(0.5, 1, 0.5) }, uW: { value: 0.035 }, uK: { value: colK }, uFar: { value: 95 }, uRib: { value: 0 } },
      vertexShader: `attribute float aK; varying vec3 vP; varying vec3 vN; varying float vD; varying float vK;
        void main(){
          vP = position; vK = ${inst ? 'aK' : '1.0'};
          mat4 m = modelMatrix * instanceMatrix;
          vN = normalize(mat3(m) * normal);
          vec4 mv = viewMatrix * m * vec4(position, 1.0); vD = -mv.z;
          gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform vec3 uCol; uniform vec3 uMin; uniform vec3 uMax; uniform float uW; uniform float uK; uniform float uFar; uniform float uRib;
        varying vec3 vP; varying vec3 vN; varying float vD; varying float vK;
        void main(){
          vec3 a = min(vP - uMin, uMax - vP);
          vec3 e = 1.0 - smoothstep(0.0, uW, a);
          float edge = max(max(e.x * e.y, e.x * e.z), e.y * e.z);
          // towers: thin ribs round the shell and rings up it, like the floor grid
          if (uRib > 0.0) {
            float ang = atan(vP.z, vP.x) / 6.2832 * uRib;
            float fw = fwidth(ang) * 1.5, fy = fwidth(vP.y / 2.25) * 1.5;
            float rib = smoothstep(1.0 - 0.08 - fw, 1.0 - 0.08 + fw, abs(fract(ang) - 0.5) * 2.0);
            float ring = smoothstep(1.0 - 0.06 - fy, 1.0 - 0.06 + fy, abs(fract(vP.y / 2.25) - 0.5) * 2.0);
            edge = max(rib, ring) * 0.6;
          }
          float lit = 0.35 + 0.65 * max(0.0, dot(vN, normalize(vec3(-0.35, 0.85, 0.4))));
          vec3 c = vec3(0.012, 0.018, 0.022) * lit * 2.2 + uCol * edge * uK * vK;
          c = mix(c, vec3(0.0, 0.004, 0.004), smoothstep(uFar * 0.45, uFar, vD));
          gl_FragColor = vec4(c, 1.0); }`,
      side: THREE.DoubleSide,
    }));
    const bodyMat = outlineMat(0.9, true);
    const glowMat = keep(new THREE.MeshBasicMaterial({ color: pal.a.clone() }));
    let rackBody = null, rackGlow = null, propGeo = null, viewFn = null;
    const rackK = new Float32Array(N).fill(1);

    // ---------- cable trenches: lines in the floor along the aisles, with data running in to the boss ----------
    const TR = ROWS, trPos = [], trR = [];
    for (let i = 0; i < TR; i++) {
      const a = (i / TR) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a), px = c * 0.09, pz = -s * 0.09;
      const r0 = 7.4, r1 = 56;
      for (const [r, u] of [[r0, 0], [r1, 1]]) for (const sg of [-1, 1]) { trPos.push(s * r + px * sg, 0.03, c * r + pz * sg); trR.push(u); }
    }
    const trGeo = keep(new THREE.BufferGeometry());
    trGeo.setAttribute('position', new THREE.Float32BufferAttribute(trPos, 3));
    trGeo.setAttribute('aR', new THREE.Float32BufferAttribute(trR, 1));
    const trIdx = []; for (let i = 0; i < TR; i++) { const b = i * 4; trIdx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); }
    trGeo.setIndex(trIdx);
    const trMat = keep(new THREE.ShaderMaterial({
      uniforms: { uT: { value: 0 }, uCol: { value: pal.a.clone() }, uK: { value: 0.5 }, uFlash: { value: 0 } },
      vertexShader: 'attribute float aR; varying float vR; void main(){ vR = aR; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform float uT; uniform vec3 uCol; uniform float uK; uniform float uFlash; varying float vR;
        void main(){
          float d = vR * 9.0 + uT;
          float p = smoothstep(0.82, 1.0, fract(d)) ;
          float fade = 1.0 - smoothstep(0.55, 1.0, vR);
          float a = (0.16 + p * 0.9 * uK) * fade + uFlash * (1.0 - vR);
          gl_FragColor = vec4(uCol * a, 1.0);
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    const trench = new THREE.Mesh(trGeo, trMat); trench.renderOrder = 1; env.add(trench);
    let trT = 0, trFlash = 0;

    // ---------- cooling towers at the back of the hall, and their steam ----------
    const towerAt = [], towerMat = outlineMat(0.55, false);
    for (let i = 0; i < TOWERS; i++) { const a = (i / TOWERS) * Math.PI * 2 + 0.31; towerAt.push({ a, x: Math.sin(a) * 47, z: Math.cos(a) * 47, s: i % 2 ? 0.95 : 0.8 }); }
    let towerBody = null, towerGlow = null;
    const SN = TOWERS * STEAM, stPos = new Float32Array(SN * 3), stLife = new Float32Array(SN), stV = new Float32Array(SN * 3);
    stLife.fill(1);
    const stGeo = keep(new THREE.BufferGeometry());
    stGeo.setAttribute('position', new THREE.BufferAttribute(stPos, 3).setUsage(THREE.DynamicDrawUsage));
    stGeo.setAttribute('aLife', new THREE.BufferAttribute(stLife, 1).setUsage(THREE.DynamicDrawUsage));
    const stMat = keep(new THREE.ShaderMaterial({
      uniforms: { uCol: { value: new THREE.Color('#6d7f86') }, uPx: { value: (o.pixelRatio || 1) * 340 } },
      vertexShader: `attribute float aLife; varying float vL; uniform float uPx;
        void main(){ vL = aLife; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = uPx * (1.5 + aLife * 5.0) / -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform vec3 uCol; varying float vL;
        void main(){ vec2 q = gl_PointCoord - 0.5; float r = dot(q,q) * 4.0; if (r > 1.0) discard;
          float a = (1.0 - r) * (1.0 - r) * smoothstep(0.0, 0.15, vL) * (1.0 - vL) * 0.22; gl_FragColor = vec4(uCol, a); }`,
      transparent: true, depthWrite: false, fog: false,
    }));
    const steam = new THREE.Points(stGeo, stMat); steam.frustumCulled = false; env.add(steam);
    let stNext = 0;

    // ---------- floor plates the boss tears up ----------
    const plGeo = keep(new THREE.BoxGeometry(2.3, 0.24, 2.3));
    const plMat = keep(new THREE.ShaderMaterial({
      uniforms: { uCol: { value: pal.a.clone() } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform vec3 uCol; varying vec2 vUv;
        void main(){ vec2 d = min(vUv, 1.0 - vUv); float e = 1.0 - smoothstep(0.0, 0.06, min(d.x, d.y));
          gl_FragColor = vec4(vec3(0.01, 0.016, 0.018) + uCol * e * 1.1, 1.0); }`,
    }));
    const plates = new THREE.InstancedMesh(plGeo, plMat, PLATES); plates.frustumCulled = false; plates.count = 0; scene.add(plates);
    const pl = Array.from({ length: PLATES }, () => ({ on: false, p: new V(), v: new V(), q: new THREE.Quaternion(), w: new V(), t0: 0, landed: 0, kind: 0, a: new V(), b: new V(), dur: 1, hit: false }));

    // ---------- loading the models ----------
    // a Meshy model comes as one mesh with no names: it's the body, and the glow is just the outline
    const geoOf = (root, name) => {
      let g = null, any = null;
      root.updateMatrixWorld(true);
      root.traverse(n => {
        if (!n.isMesh) return;
        if (!any) any = n;
        if (!g && (n.name === name || (n.parent && n.parent.name === name))) { g = n.geometry.clone(); g.applyMatrix4(n.matrixWorld); }
      });
      if (!g && name === 'body' && any) { g = any.geometry.clone(); g.applyMatrix4(any.matrixWorld); }
      if (!g && name === 'glow') { g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([], 3)); }
      return g ? keep(g) : null;
    };
    const base = o.base || 'assets/arenas/hall/';
    const ready = Promise.all([import('three/addons/loaders/GLTFLoader.js'), import('three/addons/libs/meshopt_decoder.module.js')])
      .then(([{ GLTFLoader }, { MeshoptDecoder }]) => {
        const L = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
        return Promise.all(['server-rack.glb', 'cooling-tower.glb'].map(f => L.loadAsync(base + f)));
      })
      .then(([rack, tower]) => {
        if (dead) return;
        const rg = geoOf(rack.scene, 'body'); rg.computeBoundingBox();
        bodyMat.uniforms.uMin.value.copy(rg.boundingBox.min); bodyMat.uniforms.uMax.value.copy(rg.boundingBox.max);
        rg.setAttribute('aK', new THREE.InstancedBufferAttribute(rackK, 1).setUsage(THREE.DynamicDrawUsage));
        rackBody = new THREE.InstancedMesh(rg, bodyMat, N);
        rackGlow = new THREE.InstancedMesh(geoOf(rack.scene, 'glow'), glowMat, N);
        rackGlow.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(N * 3).fill(1), 3);
        for (const m of [rackBody, rackGlow]) { m.frustumCulled = false; m.count = 0; env.add(m); }
        towerMat.uniforms.uRib.value = 28;
        towerBody = new THREE.InstancedMesh(geoOf(tower.scene, 'body'), towerMat, TOWERS);
        towerGlow = new THREE.InstancedMesh(geoOf(tower.scene, 'glow'), glowMat, TOWERS);
        const m = new M4(), q = new THREE.Quaternion(), s = new V();
        towerAt.forEach((w, i) => { m.compose(new V(w.x, 0, w.z), q, s.setScalar(w.s)); towerBody.setMatrixAt(i, m); towerGlow.setMatrixAt(i, m); });
        for (const t of [towerBody, towerGlow]) { t.frustumCulled = false; env.add(t); }
        propGeo = { rack: [rg, rackGlow.geometry], tower: [towerBody.geometry, towerGlow.geometry] };
        loaded = true;
      })
      .catch(e => console.warn('root hall: models did not load', e));

    // ---------- helpers ----------
    // the floor turns: world <-> floor coordinates
    const toWorld = (x, z, out) => { const a = env.rotation.y, c = Math.cos(a), s = Math.sin(a); return out.set(x * c + z * s, 0, -x * s + z * c); };
    const toFloor = (p, out) => { const a = -env.rotation.y, c = Math.cos(a), s = Math.sin(a); return out.set(p.x * c + p.z * s, 0, -p.x * s + p.z * c); };
    // the stretch of floor between the camera and the fight, where a standing rack would block the view
    const inView = (wx, wz, cz) => wz > 3 && wz < cz + 4 && Math.abs(wx) < (cz - wz) * 0.75 + 4;
    const w1 = new V(), w2 = new V();
    const mA = new M4(), mB = new M4(), mP = new M4(), mQ = new M4(), mR = new M4();
    const gcol = new THREE.Color();

    // ---------- interactions ----------
    // a blow near a row: the nearest row the camera can see topples outward like dominoes
    function topple(at, t) {
      if (!loaded) return false;
      toFloor(at, w1);
      const aim = Math.atan2(w1.x, w1.z);
      let best = -1, bd = 9;
      for (let r = 0; r < ROWS; r++) {
        if (rowDown[r] > 0) continue;
        const first = racks[r * PER];
        if (first.rise < 0.95) continue;
        const a = (r / ROWS) * Math.PI * 2 + Math.PI / ROWS;
        let d = Math.abs(Math.atan2(Math.sin(a - aim), Math.cos(a - aim)));
        if (d < bd) { bd = d; best = r; }
      }
      if (best < 0 || bd > 1.3) return false;
      for (let k = 0; k < PER; k++) {
        const rk = racks[best * PER + k];
        rk.tipAt = t + k * 0.14; rk.tipTo = k === PER - 1 ? Math.PI / 2 : 1.22; rk.sparked = false;
      }
      rowDown[best] = t + 14;
      return true;
    }
    // racks rise in front of a squad that blocks; coverHit makes them shake as the blow lands on the barrier
    function cover(points, until, t) {
      if (!loaded) return;
      let i = 0;
      for (const rk of racks) if (rk.cover) {
        const p = points[i++];
        if (!p) { if (rk.on && rk.until > t) rk.until = t; continue; }
        toFloor(p, w1);
        rk.on = true; rk.x = w1.x; rk.z = w1.z; rk.yaw = Math.atan2(-w1.x, -w1.z); rk.until = until; rk.rise = Math.min(rk.rise, 0.0); rk.shake = -9;
      }
    }
    function coverHit(t) { for (const rk of racks) if (rk.cover && rk.on) rk.shake = t; }
    // floor plates burst up round an impact and tumble
    function pop(at, n, t) {
      for (let k = 0; k < n; k++) {
        const p = pl.find(x => !x.on); if (!p) return;
        const a = rnd(0, Math.PI * 2), r = rnd(1.5, 4.5);
        p.on = true; p.kind = 0; p.t0 = t; p.landed = 0;
        p.p.set(at.x + Math.sin(a) * r, 0.12, at.z + Math.cos(a) * r);
        p.v.set(Math.sin(a) * rnd(2, 5), rnd(6, 11), Math.cos(a) * rnd(2, 5));
        p.q.identity(); p.w.set(rnd(-6, 6), rnd(-2, 2), rnd(-6, 6));
      }
    }
    // the boss tears a plate out of the floor below its hand and throws it at the raid
    function throwPlate(from, to, dur, t) {
      const p = pl.find(x => !x.on); if (!p) return;
      p.on = true; p.kind = 1; p.t0 = t; p.dur = Math.max(0.6, dur); p.hit = false;
      p.a.copy(from); p.b.copy(to);
      p.p.set(from.x, 0.12, from.z); p.q.identity(); p.w.set(rnd(-3, 3), rnd(-1, 1), rnd(-3, 3));
      burst(w1.set(from.x, 0.3, from.z), 30, 10, pal.a, 1.2, 6);
    }
    function vent(k) { ventBoost = Math.max(ventBoost, k); }
    function flash(k) { trFlash = Math.max(trFlash, k); }

    // ---------- the frame ----------
    const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), e3 = new THREE.Euler(), one = new V(1, 1, 1);
    function frame(t, dt, s) {
      if (s) { if (s.phase !== undefined) phase = s.phase; if (s.charge !== undefined) charge = s.charge; }
      glowMat.color.copy(pal.a).multiplyScalar(1.35);
      bodyMat.uniforms.uCol.value.copy(pal.a); towerMat.uniforms.uCol.value.copy(pal.b).multiplyScalar(1.6);
      trMat.uniforms.uCol.value.copy(pal.a);
      plMat.uniforms.uCol.value.copy(pal.a).multiplyScalar(1.2);
      // data runs in faster while it charges
      trT += dt * (0.22 + charge * 1.4) * (reduce ? 0.3 : 1);
      trMat.uniforms.uT.value = trT;
      trMat.uniforms.uK.value = 0.45 + charge * 0.55;
      trFlash = Math.max(0, trFlash - dt * 1.6); trMat.uniforms.uFlash.value = trFlash * 0.6;

      if (loaded) {
        let n = 0; const cz = camZf();
        for (let r = 0; r < ROWS; r++) if (rowDown[r] > 0 && t > rowDown[r]) {
          // a toppled row sinks away and rises again standing (the hall puts itself back)
          for (let k = 0; k < PER; k++) racks[r * PER + k].reset = t;
          rowDown[r] = -1;
        }
        for (let i = 0; i < N; i++) {
          const rk = racks[i];
          let want;
          if (rk.cover) want = rk.on && t < rk.until ? 1 : 0;
          else { toWorld(rk.x, rk.z, w1); want = (viewFn ? viewFn(w1.x, w1.z) : inView(w1.x, w1.z, cz)) ? 0 : 1; }
          if (rk.reset !== undefined) {
            // sink, put upright, rise
            want = 0;
            if (rk.rise <= 0.01) { rk.tip = 0; rk.tipAt = -1; rk.reset = undefined; }
          }
          const rate = rk.cover ? (want ? 3.2 : 2) : viewFn ? 14 : 1.6;
          rk.rise += clamp(want - rk.rise, -dt * rate, dt * rate);
          if (rk.cover && rk.rise <= 0.001 && t > rk.until) rk.on = false;
          // toppling: each rack falls once the one before it has hit it
          if (rk.tipAt > 0 && t > rk.tipAt) {
            const u = clamp((t - rk.tipAt) / 0.55, 0, 1);
            const fall = u < 1 ? u * u : 1;
            const bounce = u >= 1 ? Math.sin(clamp((t - rk.tipAt - 0.55) / 0.3, 0, 1) * Math.PI) * 0.05 * Math.exp(-(t - rk.tipAt - 0.55) * 3) : 0;
            rk.tip = rk.tipTo * fall - bounce;
            if (u >= 1 && !rk.sparked) {
              rk.sparked = true;
              const rr = Math.hypot(rk.x, rk.z) + 2.2;
              toWorld(rk.x / (rr - 2.2) * rr, rk.z / (rr - 2.2) * rr, w2).setY(0.8);
              if (rk.rise > 0.5) burst(w2, 14, 7, pal.a, 1.1, 4);
            }
          }
          if (rk.rise < 0.005) continue;
          // the matrix: stand at its spot, tip about its outer bottom edge, sink into the floor
          const y = -(1 - smooth(rk.rise)) * 2.75;
          let roll = -rk.tip;
          if (rk.cover && t - rk.shake < 0.5) roll += Math.sin((t - rk.shake) * 34) * 0.06 * (1 - (t - rk.shake) / 0.5);
          mA.makeTranslation(rk.x, y, rk.z);
          mB.makeRotationY(rk.yaw);
          mP.makeTranslation(0.5, 0, 0); mQ.makeRotationZ(roll); mR.makeTranslation(-0.5, 0, 0);
          mA.multiply(mB).multiply(mP).multiply(mQ).multiply(mR);
          rackBody.setMatrixAt(n, mA); rackGlow.setMatrixAt(n, mA);
          // lights: a slow pulse along the row; dark once it's down; bright on cover just as it rises
          let k = 0.75 + 0.25 * Math.sin(t * 0.9 + rk.seed + (rk.k || 0) * 0.7);
          if (rk.tip > 0.3) k = 0.12 + 0.1 * Math.max(0, Math.sin(t * 1.7 + rk.seed));
          if (rk.cover) k = 1 + (t - rk.shake < 0.4 ? 0.8 * (1 - (t - rk.shake) / 0.4) : 0);
          gcol.setScalar(k); rackGlow.setColorAt(n, gcol); rackK[n] = rk.tip > 0.3 ? 0.25 : rk.cover ? k : 0.85;
          n++;
        }
        rackBody.count = rackGlow.count = n;
        rackBody.instanceMatrix.needsUpdate = rackGlow.instanceMatrix.needsUpdate = true;
        rackGlow.instanceColor.needsUpdate = true; rackBody.geometry.attributes.aK.needsUpdate = true;
      }

      // steam: a trickle early on, a steady plume once it overheats (phase 2 on), and a burst on cue
      ventK = [0.08, 0.15, 0.55, 0.8, 1][Math.min(4, phase)] || 0.1;
      ventBoost = Math.max(0, ventBoost - dt * 0.35);
      const rate = (ventK + ventBoost * 2.5) * (detail > 0.5 ? 1 : 0) * (reduce ? 0.3 : 1);
      stNext -= dt * rate * 70;
      for (let i = 0; i < SN; i++) {
        if (stLife[i] >= 1) {
          if (stNext > 0) continue;
          stNext += 1;
          const w = towerAt[Math.floor(i / STEAM)];
          const top = 18 * w.s, rr = 3.6 * w.s;
          const a = rnd(0, Math.PI * 2), r = rnd(0, rr);
          stPos.set([w.x + Math.sin(a) * r, top, w.z + Math.cos(a) * r], i * 3);
          stV.set([rnd(-0.6, 0.6), rnd(2.5, 4.5) * (1 + ventBoost), rnd(-0.6, 0.6)], i * 3);
          stLife[i] = 0;
          continue;
        }
        stLife[i] = Math.min(1, stLife[i] + dt / 4.2);
        const k = i * 3;
        stPos[k] += stV[k] * dt + 0.4 * dt; stPos[k + 1] += stV[k + 1] * dt; stPos[k + 2] += stV[k + 2] * dt;
        stV[k + 1] *= 1 - dt * 0.25;
      }
      if (stNext > 4) stNext = 4;
      stGeo.attributes.position.needsUpdate = true; stGeo.attributes.aLife.needsUpdate = true;
      stMat.uniforms.uCol.value.copy(pal.a).lerp(gcol.set('#7b8a90'), 0.75);

      // plates
      let pn = 0;
      for (const p of pl) {
        if (!p.on) continue;
        const age = t - p.t0;
        if (p.kind === 0) {
          if (p.landed === 0) {
            p.v.y -= 24 * dt; p.p.addScaledVector(p.v, dt);
            e3.set(p.w.x * dt, p.w.y * dt, p.w.z * dt); qa.setFromEuler(e3); p.q.multiply(qa);
            if (p.p.y < 0.12 && p.v.y < 0) {
              if (Math.abs(p.v.y) > 4) { p.v.y *= -0.3; p.v.x *= 0.5; p.v.z *= 0.5; p.w.multiplyScalar(0.4); burst(w1.copy(p.p).setY(0.2), 6, 4, pal.a, 1, 2); }
              else { p.landed = t; p.p.y = 0.12; e3.setFromQuaternion(p.q); qb.setFromEuler(e3.set(0, e3.y, 0)); p.q.slerp(qb, 0.6); }
            }
          } else if (t - p.landed > 2.2) p.p.y -= dt * 0.8;
          if (age > 5.5) { p.on = false; continue; }
        } else {
          const u = age / p.dur;
          if (u >= 1) {
            if (!p.hit) { p.hit = true; burst(p.b, 40, 14, pal.a, 1.4, 6); burst(p.b, 20, 10, w1.set(1, 1, 1), 1.2, 4); }
            p.on = false; continue;
          }
          // a third of the time to tear it up and lift it to the hand, the rest to throw it
          if (u < 0.33) { const k = smooth(u / 0.33); p.p.set(p.a.x, 0.12 + (p.a.y - 0.12) * k, p.a.z); e3.set(0.8 * k, 0.4 * k, 0.3 * k); p.q.setFromEuler(e3); }
          else { const k = (u - 0.33) / 0.67; p.p.lerpVectors(p.a, p.b, k); p.p.y += Math.sin(k * Math.PI) * 2.5; e3.set(p.w.x * dt * 3, p.w.y * dt * 3, p.w.z * dt * 3); qa.setFromEuler(e3); p.q.multiply(qa); }
        }
        mA.compose(p.p, p.q, one); plates.setMatrixAt(pn++, mA);
      }
      plates.count = pn; plates.instanceMatrix.needsUpdate = true;
    }

    function reset() {
      for (const rk of racks) { rk.tip = 0; rk.tipAt = -1; rk.reset = undefined; if (rk.cover) { rk.on = false; rk.rise = 0; } }
      rowDown.fill(-1);
      for (const p of pl) p.on = false;
      ventBoost = 0;
    }
    // one rack or tower on its own: the same models and shader, as a one-instance mesh (the shader reads the instance
    // matrix), under a group the caller moves. Its glow material is its own, so a cutscene can tint or dim it
    function prop(kind) {
      if (!propGeo || !propGeo[kind]) return null;
      const [bg, gg] = propGeo[kind];
      const body = bg.clone();
      if (kind === 'rack') body.setAttribute('aK', new THREE.InstancedBufferAttribute(new Float32Array([1]), 1));
      const bm = kind === 'rack' ? bodyMat : towerMat;
      const gm = new THREE.MeshBasicMaterial({ color: (kind === 'rack' ? pal.a : pal.b).clone().multiplyScalar(kind === 'rack' ? 1 : 1.6) });
      const group = new THREE.Group(), id = new M4();
      const mb = new THREE.InstancedMesh(body, bm, 1), mg = new THREE.InstancedMesh(gg, gm, 1);
      for (const m of [mb, mg]) { m.setMatrixAt(0, id); m.frustumCulled = false; group.add(m); }
      return { group, glow: gm, dispose() { if (group.parent) group.parent.remove(group); body.dispose(); gm.dispose(); } };
    }
    function view(fn) { viewFn = typeof fn === 'function' ? fn : null; }
    function setDetail(d) { detail = d; steam.visible = d > 0.5; if (towerGlow) towerGlow.visible = d > 0.4; }
    let dead = false;
    function dispose() { dead = true; for (const m of [trench, steam, plates, rackBody, rackGlow, towerBody, towerGlow]) if (m && m.parent) m.parent.remove(m); }
    function info() {
      return { loaded, camZ: camZf(), sunk: racks.filter(r => !r.cover && r.rise < 0.5).length, up: racks.filter(r => !r.cover && r.rise > 0.5).length, down: racks.filter(r => r.tip > 0.3).length, cover: racks.filter(r => r.cover && r.on).length,
        plates: pl.filter(p => p.on).length, steam: Array.from(stLife).filter(x => x < 1).length };
    }
    return { ready, frame, topple, cover, coverHit, pop, throwPlate, vent, flash, reset, detail: setDetail, dispose, info, prop, view };
  }
  window.RootHall = { create };
})();
