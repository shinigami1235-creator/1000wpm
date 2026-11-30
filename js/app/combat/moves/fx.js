// Combat.MovesFx: the pooled pieces Combat.Moves draws (js/app/combat/moves.js has the API; read that).
// Everything here is made once when the kit is created and reused, so a fight builds nothing mid-round:
//   weapons    sword, hammer, spear, blades: code-made meshes in two materials each (dark metal, glowing edge),
//              one set per fighter. They materialise hilt to tip behind a bright cut line and dissolve tip to hilt
//   trails     one dynamic mesh for every swing arc and projectile tail (16 ribbons of 14 segments)
//   shots      bolt, disc, lance: three instanced meshes (volley fires bolts), each with a halo point
//   sparks     one line-segment cloud (streaks) and one point cloud (glow dots, flashes): 2 draw calls
//   rings      shockwaves and dust rings: one instanced mesh
//   sigils     a rune circle per fighter for the cast gesture, and one on the floor under it
// Low quality (o.quality 0) halves the sparks and drops the trails' glow pass.
(function () {
  const C = (window.Combat = window.Combat || {});
  const TAU = Math.PI * 2;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

  // a tiny merge (positions and normals only) so the weapons need no addons
  function merge(THREE, list) {
    const P = [], N = [];
    for (const g0 of list) {
      const g = g0.index ? g0.toNonIndexed() : g0;
      if (!g.attributes.normal) g.computeVertexNormals();
      P.push(...g.attributes.position.array); N.push(...g.attributes.normal.array);
      if (g !== g0) g.dispose(); g0.dispose();
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    out.computeBoundingSphere();
    return out;
  }
  const lathe = (THREE, pts, seg, sx = 1, sz = 1) => { const g = new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg); g.scale(sx, 1, sz); return g; };
  const at = (g, x, y, z, rx = 0, ry = 0, rz = 0) => { if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); if (rz) g.rotateZ(rz); g.translate(x, y, z); return g; };

  // Each weapon points along +y from its grip at the origin. len: the reach from the grip to the tip.
  // metal: the hilt and haft (lit metal), edge: the energy parts drawn additive in the fighter's colour, a blade of
  // light around a brighter core (Gid: the light blade is gripped like a sword, hilt in the hand)
  const WEAPONS = {
    sword: { len: 3.3, build(T) {
      const metal = merge(T, [
        at(new T.CylinderGeometry(0.07, 0.08, 0.55, 8), 0, -0.16, 0),                // grip
        at(new T.SphereGeometry(0.12, 10, 8), 0, -0.47, 0),                           // pommel
        at(new T.BoxGeometry(0.78, 0.1, 0.18), 0, 0.16, 0),                           // guard
        at(new T.BoxGeometry(0.14, 0.2, 0.22), 0.42, 0.2, 0, 0, 0, 0.5), at(new T.BoxGeometry(0.14, 0.2, 0.22), -0.42, 0.2, 0, 0, 0, -0.5),
        at(new T.CylinderGeometry(0.1, 0.12, 0.12, 6), 0, 0.27, 0),                  // the emitter the blade grows from
      ]);
      const edge = merge(T, [
        at(lathe(T, [[0, 0], [0.12, 0.08], [0.1, 2.4], [0, 3.0]], 4, 1, 0.22), 0, 0.3, 0, 0, Math.PI / 4, 0),   // the core
        at(lathe(T, [[0, 0], [0.24, 0.1], [0.2, 2.4], [0, 3.15]], 4, 1, 0.12), 0, 0.27, 0, 0, Math.PI / 4, 0),  // the glow round it
        at(new T.BoxGeometry(0.7, 0.04, 0.2), 0, 0.16, 0),
      ]);
      return { metal, edge };
    } },
    hammer: { len: 3.0, build(T) {
      const metal = merge(T, [
        at(new T.CylinderGeometry(0.08, 0.09, 2.7, 8), 0, 0.8, 0),
        at(new T.SphereGeometry(0.13, 8, 6), 0, -0.58, 0),
        at(new T.BoxGeometry(0.95, 0.85, 1.6), 0, 2.45, 0),
        at(new T.BoxGeometry(0.75, 0.65, 0.2), 0, 2.45, 0.88), at(new T.BoxGeometry(0.75, 0.65, 0.2), 0, 2.45, -0.88),
        at(new T.BoxGeometry(0.5, 0.4, 0.18), 0, 2.45, 1.05), at(new T.BoxGeometry(0.5, 0.4, 0.18), 0, 2.45, -1.05),
      ]);
      const edge = merge(T, [
        at(new T.BoxGeometry(0.97, 0.04, 1.62), 0, 2.16, 0), at(new T.BoxGeometry(0.97, 0.04, 1.62), 0, 2.74, 0),
        at(new T.BoxGeometry(0.3, 0.2, 0.06), 0, 2.45, 1.15), at(new T.BoxGeometry(0.3, 0.2, 0.06), 0, 2.45, -1.15),
        at(new T.CylinderGeometry(0.11, 0.11, 0.08, 8), 0, 0.3, 0), at(new T.CylinderGeometry(0.11, 0.11, 0.08, 8), 0, 1.6, 0),
      ]);
      return { metal, edge };
    } },
    spear: { len: 4.1, build(T) {
      const metal = merge(T, [
        at(new T.CylinderGeometry(0.06, 0.07, 3.5, 8), 0, 1.0, 0),
        at(new T.CylinderGeometry(0.12, 0.09, 0.22, 8), 0, 2.82, 0),
        at(new T.ConeGeometry(0.09, 0.26, 8), 0, -0.86, 0, Math.PI),
      ]);
      const edge = merge(T, [
        at(lathe(T, [[0, 0], [0.24, 0.26], [0.15, 0.8], [0, 1.2]], 4, 1, 0.2), 0, 2.92, 0, 0, Math.PI / 4, 0),
        at(lathe(T, [[0, 0], [0.34, 0.28], [0.22, 0.8], [0, 1.32]], 4, 1, 0.1), 0, 2.88, 0, 0, Math.PI / 4, 0),
        at(new T.TorusGeometry(0.12, 0.03, 4, 12), 0, 2.7, 0, Math.PI / 2),
      ]);
      return { metal, edge };
    } },
    // twin blades: two short curved knives, one at each side of the fighter (the kit mirrors the second)
    blades: { len: 1.9, twin: true, build(T) {
      const metal = merge(T, [
        at(new T.CylinderGeometry(0.06, 0.07, 0.4, 8), 0, -0.08, 0),
        at(new T.BoxGeometry(0.42, 0.07, 0.14), 0, 0.16, 0),
      ]);
      const edge = merge(T, [
        at(lathe(T, [[0, 0], [0.13, 0.06], [0.16, 0.8], [0.06, 1.4], [0, 1.55]], 4, 1, 0.22), 0.02, 0.19, 0, 0, Math.PI / 4, -0.12),
        at(lathe(T, [[0, 0], [0.22, 0.06], [0.25, 0.8], [0.1, 1.45], [0, 1.66]], 4, 1, 0.1), 0.02, 0.17, 0, 0, Math.PI / 4, -0.12),
      ]);
      return { metal, edge };
    } },
  };

  // the dissolve: a cut line along the weapon's length (object y), ragged with a little cell noise, glowing where it cuts
  const DISSOLVE_DECL = 'uniform float uCut; uniform float uDir; uniform vec3 uEdgeCol; varying vec3 vObj;';
  const CUT = `float nz = fract(sin(dot(floor(vObj * 14.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453) * 0.16;
    float cy = uDir > 0.0 ? vObj.y : -vObj.y;
    float cc = uDir > 0.0 ? uCut : -uCut;
    if (cy > cc + nz) discard;
    float rim = smoothstep(0.22, 0.0, cc + nz - cy);`;
  function dissolve(m, edgeCol, additive) {
    m.userData.u = { uCut: { value: 9 }, uDir: { value: 1 }, uEdgeCol: { value: edgeCol } };
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, m.userData.u);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + DISSOLVE_DECL);
      if (additive) sh.fragmentShader = sh.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\n' + CUT + '\ngl_FragColor.rgb += uEdgeCol * rim * 2.0;');
      else sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + CUT + '\ntotalEmissiveRadiance += uEdgeCol * rim * 3.0;');
    };
    m.customProgramCacheKey = () => 'moves-dissolve-' + (additive ? 'a' : 'm');
    return m;
  }

  function create(THREE, scene, o = {}) {
    const V = THREE.Vector3, keep = [], own = x => (keep.push(x), x);
    const root = new THREE.Group(); root.name = 'moves-fx'; scene.add(root);
    const q = o.quality == null ? 2 : o.quality;
    const camera = o.camera;
    const WHITE = new THREE.Color('#ffffff');
    const tmp = new V(), tmp2 = new V(), tmp3 = new V(), m4 = new THREE.Matrix4(), qt = new THREE.Quaternion(), sc = new V();

    // ---------- weapons ----------
    const geos = {};
    for (const k in WEAPONS) { const g = WEAPONS[k].build(THREE); geos[k] = { metal: own(g.metal), edge: own(g.edge) }; }
    function weaponSet(col) {
      const set = {};
      for (const k in WEAPONS) {
        const W = WEAPONS[k], n = W.twin ? 2 : 1, parts = [];
        const metalMat = own(dissolve(new THREE.MeshStandardMaterial({ color: '#a3aeb6', metalness: 0.4, roughness: 0.38, emissive: col.clone().multiplyScalar(0.06) }), col.clone().lerp(WHITE, 0.4), false));
        const edgeMat = own(dissolve(new THREE.MeshBasicMaterial({ color: col.clone().lerp(WHITE, 0.35).multiplyScalar(1.25), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), col.clone().lerp(WHITE, 0.5), true));
        for (let j = 0; j < n; j++) {
          const g = new THREE.Group(); g.visible = false;
          g.add(new THREE.Mesh(geos[k].metal, metalMat), new THREE.Mesh(geos[k].edge, edgeMat));
          root.add(g); parts.push(g);
        }
        set[k] = { kind: k, W, parts, mats: [metalMat, edgeMat], cut: -1, state: 'off', t: 0, base: [new V(), new V()], tip: [new V(), new V()] };
      }
      return set;
    }
    const sets = (o.colors || ['#8cff58', '#f29d30']).map(c => weaponSet(new THREE.Color(c)));
    // where a weapon is: grip (world), blade direction (world unit), its spin about the blade
    function placeWeapon(side, kind, j, grip, dir, roll = 0) {
      const w = sets[side][kind], g = w.parts[j];
      g.position.copy(grip);
      qt.setFromUnitVectors(tmp.set(0, 1, 0), dir);
      if (roll) g.quaternion.setFromAxisAngle(dir, roll).multiply(qt); else g.quaternion.copy(qt);
      w.base[j].copy(grip).addScaledVector(dir, w.W.len * 0.8);
      w.tip[j].copy(grip).addScaledVector(dir, w.W.len);
    }
    // summon: it materialises hilt to tip in about 0.16 s; dismiss: it dissolves tip to hilt in 0.3 s
    function summon(side, kind) {
      const set = sets[side];
      for (const k in set) if (k !== kind && set[k].state !== 'off') dismiss(side, k, true);
      const w = set[kind];
      if (w.state === 'on' || w.state === 'in') return false;
      w.state = 'in'; w.t = 0; w.flare = null; w.parts.forEach(g => { g.visible = true; });
      w.mats.forEach(m => { m.userData.u.uDir.value = 1; m.userData.u.uCut.value = -0.6; });
      return true;
    }
    function dismiss(side, kind, fast) {
      const w = sets[side][kind];
      if (w.state === 'off' || w.state === 'out') return;
      w.state = 'out'; w.t = fast ? 0.2 : 0;
    }
    function active(side) { for (const k in sets[side]) if (sets[side][k].state === 'on' || sets[side][k].state === 'in') return k; return null; }
    function drawWeapons(dt) {
      for (let s = 0; s < sets.length; s++) for (const k in sets[s]) {
        const w = sets[s][k];
        if (w.state === 'off') continue;
        w.t += dt;
        const L = w.W.len + 0.4;
        if (w.state === 'in') {
          const u = clamp(w.t / 0.24, 0, 1);
          w.mats.forEach(m => { m.userData.u.uCut.value = -0.5 + u * (L + 0.6); });
          for (const g of w.parts) {
            const cutAt = tmp3.copy(g.position).addScaledVector(tmp2.set(0, 1, 0).applyQuaternion(g.quaternion), clamp(-0.5 + u * (L + 0.6), 0, w.W.len));
            if (!w.flare) { w.flare = dot(g.position, w.mats[1].color.clone().lerp(WHITE, 0.5), 2.6, 0.32, 0.8); ring(g.position, camera ? tmp.subVectors(camera.position, g.position) : tmp.set(0, 0, 1), w.mats[1].color, 1.6, 0.3); }
            if (Math.random() < dt * 40) dot(cutAt, w.mats[1].color.clone().lerp(WHITE, 0.6), 0.9, 0.12, 0.6);
          }
          if (u >= 1) w.flare = null;
          if (Math.random() < dt * 140) for (const g of w.parts) spark(tmp.copy(g.position).addScaledVector(tmp2.set(0, 1, 0).applyQuaternion(g.quaternion), u * w.W.len), w.mats[1].color, 1.6, 0.25, 0.4);
          if (u >= 1) w.state = 'on';
        } else if (w.state === 'out') {
          const u = clamp(w.t / 0.3, 0, 1);
          w.mats.forEach(m => { m.userData.u.uCut.value = L * (1 - u) - 0.5; });
          if (Math.random() < dt * 60) for (const g of w.parts) spark(tmp.copy(g.position).addScaledVector(tmp2.set(0, 1, 0).applyQuaternion(g.quaternion), (1 - u) * w.W.len), w.mats[1].color, 1.2, 0.2, 0.5);
          if (u >= 1) { w.state = 'off'; w.parts.forEach(g => { g.visible = false; }); }
        }
      }
    }

    // ---------- ribbons: swing arcs (a sheet from the blade's base to its tip) and projectile tails ----------
    const RN = 16, SEG = 14;
    const rPos = new Float32Array(RN * SEG * 2 * 3), rCol = new Float32Array(RN * SEG * 2 * 4), rIdx = [];
    for (let r = 0; r < RN; r++) for (let s = 0; s < SEG - 1; s++) { const a = (r * SEG + s) * 2; rIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const rGeo = own(new THREE.BufferGeometry());
    rGeo.setAttribute('position', new THREE.BufferAttribute(rPos, 3).setUsage(THREE.DynamicDrawUsage));
    rGeo.setAttribute('color', new THREE.BufferAttribute(rCol, 4).setUsage(THREE.DynamicDrawUsage));
    rGeo.setIndex(rIdx);
    const rMat = own(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false }));
    const ribbonMesh = new THREE.Mesh(rGeo, rMat); ribbonMesh.frustumCulled = false; ribbonMesh.renderOrder = 7; root.add(ribbonMesh);
    const ribbons = Array.from({ length: RN }, () => ({ on: false, a: Array.from({ length: SEG }, () => new V()), b: Array.from({ length: SEG }, () => new V()), age: new Float32Array(SEG), n: 0, life: 0.22, col: new THREE.Color(), k: 1, feed: null, flat: false, w: 0.2, fade: 0 }));
    let rI = 0;
    // feed(aOut, bOut) -> false to stop feeding; flat: a camera-facing tail of width w through points a (b ignored)
    function ribbon(col, feed, o2 = {}) {
      const R = ribbons[rI = (rI + 1) % RN];
      R.on = true; R.n = 0; R.col.copy(col); R.k = o2.k || 1; R.life = o2.life || 0.2; R.feed = feed; R.flat = !!o2.flat; R.w = o2.w || 0.2; R.fade = 0;
      return R;
    }
    const _cv = new V();
    let ribbonsLive = true;
    function drawRibbons(dt) {
      const any = ribbons.some(R => R.on);
      ribbonMesh.visible = any;
      if (!any && !ribbonsLive) return;
      ribbonsLive = any;
      for (let r = 0; r < RN; r++) {
        const R = ribbons[r], base = r * SEG * 2;
        if (R.on) {
          for (let s = 0; s < R.n; s++) R.age[s] += dt;
          if (R.feed) {
            // push a new sample to the front
            for (let s = Math.min(R.n, SEG - 1); s > 0; s--) { R.a[s].copy(R.a[s - 1]); R.b[s].copy(R.b[s - 1]); R.age[s] = R.age[s - 1]; }
            const keepOn = R.feed(R.a[0], R.b[0]);
            R.age[0] = 0; R.n = Math.min(SEG, R.n + 1);
            if (keepOn === false) R.feed = null;
          }
          if (!R.feed) { R.fade += dt; if (R.fade > R.life + 0.05) R.on = false; }
        }
        for (let s = 0; s < SEG; s++) {
          const v = (base + s * 2) * 3, c = (base + s * 2) * 4;
          if (!R.on || s >= R.n) { rCol[c + 3] = rCol[c + 7] = 0; rPos.fill(0, v, v + 6); continue; }
          const k = clamp(1 - R.age[s] / R.life, 0, 1) * R.k * (1 - s / SEG);
          if (R.flat) {
            // a tail facing the camera: offset each sample sideways by the width
            const p = R.a[s], nx = R.a[Math.min(R.n - 1, s + 1)];
            tmp.subVectors(s ? R.a[s - 1] : p, nx); if (tmp.lengthSq() < 1e-8) tmp.set(1, 0, 0);
            _cv.subVectors(camera ? camera.position : tmp2.set(0, 5, 20), p);
            tmp2.crossVectors(tmp, _cv).normalize().multiplyScalar(R.w * (1 - s / SEG) * 0.5);
            rPos[v] = p.x + tmp2.x; rPos[v + 1] = p.y + tmp2.y; rPos[v + 2] = p.z + tmp2.z;
            rPos[v + 3] = p.x - tmp2.x; rPos[v + 4] = p.y - tmp2.y; rPos[v + 5] = p.z - tmp2.z;
          } else {
            rPos[v] = R.a[s].x; rPos[v + 1] = R.a[s].y; rPos[v + 2] = R.a[s].z;
            rPos[v + 3] = R.b[s].x; rPos[v + 4] = R.b[s].y; rPos[v + 5] = R.b[s].z;
          }
          // the edge (b, the tip) burns white-hot, the inside of the arc stays in the colour
          // a swing arc: the colour deep inside, white-hot along the tip's path, bright enough to bloom
          const hot = R.flat ? 0.5 : 0, B = R.flat ? 1 : 1.3;
          rCol[c] = (R.col.r * (1 - hot) + hot) * k * B; rCol[c + 1] = (R.col.g * (1 - hot) + hot) * k * B; rCol[c + 2] = (R.col.b * (1 - hot) + hot) * k * B; rCol[c + 3] = k * (R.flat ? 1 : 0.7);
          const e = R.flat ? 0.5 : 0.3, B2 = R.flat ? 1.4 : 2.0;
          rCol[c + 4] = (R.col.r * (1 - e) + e) * k * B2; rCol[c + 5] = (R.col.g * (1 - e) + e) * k * B2; rCol[c + 6] = (R.col.b * (1 - e) + e) * k * B2; rCol[c + 7] = Math.min(1, k);
        }
      }
      rGeo.attributes.position.needsUpdate = true; rGeo.attributes.color.needsUpdate = true;
    }

    // ---------- sparks: streaks (line segments) and glow dots (points), one draw call each ----------
    const SN = q ? 320 : 160;
    const sPos = new Float32Array(SN * 6), sCol = new Float32Array(SN * 6);
    const sGeo = own(new THREE.BufferGeometry());
    sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3).setUsage(THREE.DynamicDrawUsage));
    sGeo.setAttribute('color', new THREE.BufferAttribute(sCol, 3).setUsage(THREE.DynamicDrawUsage));
    const sLines = new THREE.LineSegments(sGeo, own(new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false })));
    sLines.frustumCulled = false; sLines.renderOrder = 8; root.add(sLines);
    const S = Array.from({ length: SN }, () => ({ p: new V(), v: new V(), life: 0, max: 1, col: new THREE.Color(), len: 0.06, grav: 9 }));
    let sI = 0;
    function spark(p, col, speed = 6, len = 0.06, life = 0.45, dir = null, spread = 1, grav = 9) {
      const s = S[sI = (sI + 1) % SN];
      s.p.copy(p);
      s.v.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1).normalize();
      if (dir) s.v.multiplyScalar(spread).add(dir).normalize();
      s.v.multiplyScalar(speed * (0.4 + Math.random() * 0.8));
      s.life = s.max = life * (0.6 + Math.random() * 0.6); s.col.copy(col); s.len = len; s.grav = grav;
    }
    const DN = q ? 96 : 48;
    const dPos = new Float32Array(DN * 3), dCol = new Float32Array(DN * 3), dSize = new Float32Array(DN);
    const dGeo = own(new THREE.BufferGeometry());
    dGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3).setUsage(THREE.DynamicDrawUsage));
    dGeo.setAttribute('color', new THREE.BufferAttribute(dCol, 3).setUsage(THREE.DynamicDrawUsage));
    dGeo.setAttribute('size', new THREE.BufferAttribute(dSize, 1).setUsage(THREE.DynamicDrawUsage));
    const dMat = own(new THREE.ShaderMaterial({
      uniforms: { uPx: { value: 600 } },
      vertexShader: 'attribute float size; attribute vec3 color; varying vec3 vC; uniform float uPx; void main(){ vC = color; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = size * uPx / max(0.5, -mv.z); }',
      fragmentShader: 'varying vec3 vC; void main(){ vec2 d = gl_PointCoord - 0.5; float r = length(d) * 2.0; float a = pow(max(0.0, 1.0 - r), 2.2); gl_FragColor = vec4(vC * a, 1.0); }',
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    }));
    const dots = new THREE.Points(dGeo, dMat); dots.frustumCulled = false; dots.renderOrder = 8; root.add(dots);
    const D = Array.from({ length: DN }, () => ({ p: new V(), v: new V(), life: 0, max: 1, col: new THREE.Color(), size: 1, grow: 0, follow: null }));
    let dI = 0;
    // a glow dot: size in world units (about its diameter), grow: how much it swells over its life
    function dot(p, col, size = 1, life = 0.2, grow = 0.5, v = null, follow = null) {
      const d = D[dI = (dI + 1) % DN];
      d.p.copy(p); if (v) d.v.copy(v); else d.v.set(0, 0, 0);
      d.life = d.max = life; d.col.copy(col); d.size = size; d.grow = grow; d.follow = follow;
      return d;
    }
    let sparksLive = true, dotsLive = true;
    function drawSparks(dt) {
      const anyS = S.some(s => s.life > 0), anyD = D.some(d => d.life > 0);
      sLines.visible = anyS; dots.visible = anyD;
      if (anyS || sparksLive) {
      sparksLive = anyS;
      for (let i = 0; i < SN; i++) {
        const s = S[i], v = i * 6;
        if (s.life <= 0) { sCol.fill(0, v, v + 6); continue; }
        s.life -= dt; s.v.y -= s.grav * dt; s.v.multiplyScalar(1 - dt * 2);
        s.p.addScaledVector(s.v, dt);
        const k = clamp(s.life / s.max, 0, 1);
        // a streak along its velocity: brightest at its head
        sPos[v] = s.p.x; sPos[v + 1] = s.p.y; sPos[v + 2] = s.p.z;
        sPos[v + 3] = s.p.x - s.v.x * s.len; sPos[v + 4] = s.p.y - s.v.y * s.len; sPos[v + 5] = s.p.z - s.v.z * s.len;
        const h = k * 2.2;
        sCol[v] = (s.col.r * 0.6 + 0.4) * h; sCol[v + 1] = (s.col.g * 0.6 + 0.4) * h; sCol[v + 2] = (s.col.b * 0.6 + 0.4) * h;
        sCol[v + 3] = s.col.r * h * 0.3; sCol[v + 4] = s.col.g * h * 0.3; sCol[v + 5] = s.col.b * h * 0.3;
      }
      sGeo.attributes.position.needsUpdate = true; sGeo.attributes.color.needsUpdate = true;
      }
      if (!anyD && !dotsLive) return;
      dotsLive = anyD;
      for (let i = 0; i < DN; i++) {
        const d = D[i], v = i * 3;
        if (d.life <= 0) { dSize[i] = 0; continue; }
        d.life -= dt;
        if (d.follow) d.follow(d.p); else d.p.addScaledVector(d.v, dt);
        const u = 1 - clamp(d.life / d.max, 0, 1);
        dPos[v] = d.p.x; dPos[v + 1] = d.p.y; dPos[v + 2] = d.p.z;
        const k = (1 - u) * (1 - u);
        dCol[v] = d.col.r * k; dCol[v + 1] = d.col.g * k; dCol[v + 2] = d.col.b * k;
        dSize[i] = d.size * (1 + d.grow * u);
      }
      dGeo.attributes.position.needsUpdate = true; dGeo.attributes.color.needsUpdate = true; dGeo.attributes.size.needsUpdate = true;
      if (o.pixelHeight) dMat.uniforms.uPx.value = o.pixelHeight() * 0.62;
    }

    // ---------- rings: shockwaves (in any plane) ----------
    const RGN = 10;
    const ringGeo = own(new THREE.RingGeometry(0.86, 1, 48));
    const ringMesh = new THREE.InstancedMesh(ringGeo, own(new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false })), RGN);
    ringMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); ringMesh.frustumCulled = false; ringMesh.renderOrder = 6;
    for (let i = 0; i < RGN; i++) { ringMesh.setMatrixAt(i, m4.makeScale(0, 0, 0)); ringMesh.setColorAt(i, WHITE); }
    root.add(ringMesh);
    const RG = Array.from({ length: RGN }, () => ({ p: new V(), n: new V(0, 1, 0), t: 9, life: 0.4, r: 2, col: new THREE.Color() }));
    let gI = 0;
    function ring(p, normal, col, r = 2.5, life = 0.4) { const g = RG[gI = (gI + 1) % RGN]; g.p.copy(p); g.n.copy(normal).normalize(); g.col.copy(col); g.r = r; g.life = life; g.t = 0; }
    const _rc = new THREE.Color();
    function drawRings(dt) {
      const any = RG.some(g => g.t < g.life); ringMesh.visible = any; if (!any) return;
      for (let i = 0; i < RGN; i++) {
        const g = RG[i];
        if (g.t >= g.life) { ringMesh.setMatrixAt(i, m4.makeScale(0, 0, 0)); continue; }
        g.t += dt; const u = clamp(g.t / g.life, 0, 1), e = 1 - Math.pow(1 - u, 3);
        qt.setFromUnitVectors(tmp.set(0, 0, 1), g.n);
        const s = 0.2 + g.r * e;
        ringMesh.setMatrixAt(i, m4.compose(g.p, qt, sc.set(s, s, s)));
        ringMesh.setColorAt(i, _rc.copy(g.col).multiplyScalar(1.8 * (1 - u) * (1 - u)));
      }
      ringMesh.instanceMatrix.needsUpdate = true; if (ringMesh.instanceColor) ringMesh.instanceColor.needsUpdate = true;
    }

    // ---------- shots: bolt, disc, lance (instanced), each with a halo dot and a tail ribbon ----------
    const boltGeo = own(new THREE.OctahedronGeometry(1, 0)); boltGeo.scale(0.24, 0.24, 0.7);
    // the disc: a toothed ring blade
    const discGeo = (() => {
      const sh = new THREE.Shape(), N = 10;
      for (let i = 0; i <= N * 2; i++) { const a = i / (N * 2) * TAU, r = i % 2 ? 0.46 : 0.6; const x = Math.cos(a) * r, y = Math.sin(a) * r; if (i) sh.lineTo(x, y); else sh.moveTo(x, y); }
      const hole = new THREE.Path(); hole.absarc(0, 0, 0.26, 0, TAU, true); sh.holes.push(hole);
      const g = new THREE.ExtrudeGeometry(sh, { depth: 0.05, bevelEnabled: false }); g.translate(0, 0, -0.025); return own(g);
    })();
    const lanceGeo = own(new THREE.ConeGeometry(0.17, 2.6, 6, 1)); lanceGeo.rotateX(Math.PI / 2);   // points along +z
    const shotMat = () => own(new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }));
    const SHAPES = { bolt: { geo: boltGeo, n: 24 }, disc: { geo: discGeo, n: 6 }, lance: { geo: lanceGeo, n: 6 } };
    for (const k in SHAPES) {
      const sh = SHAPES[k];
      sh.mesh = new THREE.InstancedMesh(sh.geo, shotMat(), sh.n); sh.mesh.frustumCulled = false; sh.mesh.renderOrder = 8;
      sh.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      for (let i = 0; i < sh.n; i++) { sh.mesh.setMatrixAt(i, m4.makeScale(0, 0, 0)); sh.mesh.setColorAt(i, WHITE); }
      sh.list = Array.from({ length: sh.n }, () => ({ on: false, t: 0, dur: 0.3, a: new V(), b: new V(), c: new V(), p: new V(), prev: new V(), col: new THREE.Color(), size: 1, to: null, land: null, spin: 0, halo: null, tail: null }));
      sh.i = 0; root.add(sh.mesh);
    }
    // a shot from a to (target() each frame, or b), on a curve bent by bend, landing in dur seconds
    function shot(kind, a, target, dur, col, o2 = {}) {
      const sh = SHAPES[kind], P = sh.list[sh.i = (sh.i + 1) % sh.n];
      if (P.on && P.land) { const f = P.land; P.land = null; f(); }
      P.on = true; P.t = -(o2.delay || 0); P.dur = Math.max(0.08, dur); P.a.copy(a); P.to = typeof target === 'function' ? target : null;
      P.b.copy(typeof target === 'function' ? target(tmp3) : target);
      P.c.lerpVectors(P.a, P.b, 0.5).add(o2.bend || tmp.set(0, 0.6, 0));
      P.p.copy(a); P.prev.copy(a); P.col.copy(col); P.size = o2.size || 1; P.land = o2.land || null; P.spin = 0; P.kind = kind;
      P.halo = null; P.tail = null;
      return P;
    }
    const _up = new V();
    const bez = (out, a, c, b, u) => { const v = 1 - u; return out.set(v * v * a.x + 2 * v * u * c.x + u * u * b.x, v * v * a.y + 2 * v * u * c.y + u * u * b.y, v * v * a.z + 2 * v * u * c.z + u * u * b.z); };
    function drawShots(dt) {
      for (const k in SHAPES) {
        const sh = SHAPES[k];
        const any = sh.list.some(P => P.on); sh.mesh.visible = any; if (!any) continue;
        for (let i = 0; i < sh.n; i++) {
          const P = sh.list[i];
          if (!P.on) { sh.mesh.setMatrixAt(i, m4.makeScale(0, 0, 0)); continue; }
          P.t += dt;
          if (P.t < 0) { sh.mesh.setMatrixAt(i, m4.makeScale(0, 0, 0)); continue; }
          if (!P.tail) {
            const PP = P;
            P.tail = ribbon(P.col, out => { out.copy(PP.p); return PP.on; }, { flat: true, w: (k === 'lance' ? 0.4 : k === 'disc' ? 0.35 : 0.3) * P.size, life: k === 'lance' ? 0.09 : 0.06, k: 0.9 });
            P.halo = dot(P.p, P.col.clone().lerp(WHITE, 0.25), (k === 'disc' ? 1.5 : k === 'lance' ? 1.3 : 1.0) * P.size, P.dur + 0.05, 0, null, out => out.copy(PP.p));
          }
          if (P.to) P.to(P.b);
          const u = clamp(P.t / P.dur, 0, 1), e = k === 'lance' ? u * u * (0.6 + 0.4 * u) : u;
          P.prev.copy(P.p); bez(P.p, P.a, P.c, P.b, e);
          tmp.subVectors(P.p, P.prev); if (tmp.lengthSq() < 1e-8) tmp.subVectors(P.b, P.a);
          tmp.normalize();
          if (k === 'disc') {
            // flies nearly flat, spinning hard about its own axis
            P.spin += dt * 26;
            // its face turned toward the camera, so it reads as a disc and never as a line
            if (camera) tmp3.subVectors(camera.position, P.p).normalize().multiplyScalar(0.9).add(_up.set(0, 0.5, 0)).addScaledVector(tmp, 0.2).normalize(); else tmp3.set(0, 1, 0);
            qt.setFromUnitVectors(tmp2.set(0, 0, 1), tmp3);
            qt.multiply(new THREE.Quaternion().setFromAxisAngle(tmp2.set(0, 0, 1), P.spin));
          } else qt.setFromUnitVectors(tmp2.set(0, 0, 1), tmp);
          const s = P.size * (k === 'bolt' ? 1 + 0.3 * Math.sin(P.t * 60) : 1) * Math.min(1, u * 6 + 0.3);
          sh.mesh.setMatrixAt(i, m4.compose(P.p, qt, sc.set(s, s, s * (k === 'bolt' ? 1 + u : 1))));
          sh.mesh.setColorAt(i, _rc.copy(P.col).lerp(WHITE, 0.45).multiplyScalar(1.6));
          if (u >= 1) { P.on = false; if (P.halo) P.halo.life = 0; const f = P.land; P.land = null; if (f) f(P.p); }
        }
        sh.mesh.instanceMatrix.needsUpdate = true; if (sh.mesh.instanceColor) sh.mesh.instanceColor.needsUpdate = true;
      }
    }

    // ---------- sigils: the cast gesture's rune circle in front of the caster, and one on the floor ----------
    const runeCv = document.createElement('canvas'); runeCv.width = runeCv.height = 256;
    {
      const c = runeCv.getContext('2d'), R = 128;
      c.strokeStyle = '#fff'; c.fillStyle = '#fff'; c.lineWidth = 5; c.shadowColor = '#fff'; c.shadowBlur = 6;
      c.beginPath(); c.arc(R, R, 118, 0, TAU); c.stroke();
      c.lineWidth = 2.5; c.beginPath(); c.arc(R, R, 100, 0, TAU); c.stroke(); c.beginPath(); c.arc(R, R, 52, 0, TAU); c.stroke();
      // a hexagram and ticks with glyph marks between the rings
      c.lineWidth = 3;
      for (const off of [0, Math.PI / 3]) { c.beginPath(); for (let k = 0; k <= 3; k++) { const a = off + k * TAU / 3 - Math.PI / 2; c.lineTo(R + Math.cos(a) * 98, R + Math.sin(a) * 98); } c.stroke(); }
      c.font = '700 18px monospace'; c.textAlign = 'center'; c.textBaseline = 'middle';
      const G = '01{}<>#/*=;:$%&';
      for (let k = 0; k < 24; k++) { const a = k / 24 * TAU; c.save(); c.translate(R + Math.cos(a) * 109, R + Math.sin(a) * 109); c.rotate(a + Math.PI / 2); c.fillText(G[k % G.length], 0, 0); c.restore(); }
    }
    const runeTex = own(new THREE.CanvasTexture(runeCv));
    const sigilGeo = own(new THREE.PlaneGeometry(1, 1));
    const sigils = [0, 1].map(() => {
      const mk = () => { const m = new THREE.Mesh(sigilGeo, own(new THREE.MeshBasicMaterial({ map: runeTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false }))); m.visible = false; m.renderOrder = 6; root.add(m); return m; };
      return { front: mk(), floor: mk(), t: 9, len: 0.6, col: new THREE.Color(), at: new V(), dir: new V(), foot: new V() };
    });
    // the gesture's circle: at (centre), dir (the way it faces), foot (the floor point under the caster), len (s)
    function sigil(side, at, dir, foot, col, len = 0.6) { const S = sigils[side]; S.t = 0; S.len = len; S.col.copy(col); S.at.copy(at); S.dir.copy(dir); S.foot.copy(foot); }
    function moveSigil(side, at, dir, foot) { const S = sigils[side]; S.at.copy(at); S.dir.copy(dir); S.foot.copy(foot); }
    function drawSigils(dt) {
      for (const S of sigils) {
        if (S.t > S.len + 0.3) { S.front.visible = S.floor.visible = false; continue; }
        S.t += dt;
        const u = S.t / S.len, grow = 1 - Math.pow(1 - clamp(u * 1.6, 0, 1), 3), fade = u > 1 ? 1 - (S.t - S.len) / 0.3 : 1;
        S.front.visible = S.floor.visible = fade > 0;
        S.front.position.copy(S.at); S.front.lookAt(tmp.copy(S.at).add(S.dir)); S.front.rotateZ(S.t * 2.2);
        S.front.scale.setScalar(0.4 + 2.1 * grow * (1 + 0.25 * Math.max(0, u - 1)));
        S.front.material.color.copy(S.col).lerp(WHITE, 0.3).multiplyScalar(2.4 * fade);
        S.floor.position.copy(S.foot); S.floor.position.y += 0.03; S.floor.rotation.set(-Math.PI / 2, 0, -S.t * 1.4);
        S.floor.scale.setScalar(0.6 + 3.2 * grow);
        S.floor.material.color.copy(S.col).multiplyScalar(1.1 * fade);
      }
    }

    // ---------- impacts: built from the pieces above ----------
    // kind: 'slash' (sparks thrown along the cut), 'blunt' (a heavy ring and dust), 'pierce' (a spray out the back), 'clash' (both colours)
    function impact(p, col, power = 1, dir = null, kind = 'slash', col2 = null) {
      const n = Math.round((q ? 14 : 7) * (0.6 + power));
      for (let i = 0; i < n; i++) spark(p, i % 3 === 0 ? WHITE : col, 5 + power * 4, 0.05, 0.4 + power * 0.1, dir, kind === 'pierce' ? 0.5 : 1.1);
      if (col2) for (let i = 0; i < n; i++) spark(p, col2, 5 + power * 4, 0.05, 0.45, dir ? tmp.copy(dir).negate() : null, 1.1);
      dot(p, WHITE, 0.5 + power * 0.35, 0.07, 0.8);
      dot(p, col2 ? _rc.copy(col).lerp(col2, 0.5) : col, 0.9 + power * 0.6, 0.16, 0.7);
      if (camera) ring(p, tmp.subVectors(camera.position, p), col2 ? WHITE : col, 0.5 + power * 0.7, 0.16);
      if (kind === 'blunt' && power > 1.3) ring(tmp2.copy(p).setY(o.floor || 0).add(tmp.set(0, 0.06, 0)), tmp.set(0, 1, 0), col, 2.6 + power * 1.4, 0.45);
    }

    function update(dt) { drawWeapons(dt); drawRibbons(dt); drawSparks(dt); drawRings(dt); drawShots(dt); drawSigils(dt); }
    function clear() {
      sets.forEach(set => { for (const k in set) { set[k].state = 'off'; set[k].parts.forEach(g => { g.visible = false; }); } });
      ribbons.forEach(R => { R.on = false; R.n = 0; R.feed = null; });
      S.forEach(s => { s.life = 0; }); D.forEach(d => { d.life = 0; }); RG.forEach(g => { g.t = 9; });
      for (const k in SHAPES) SHAPES[k].list.forEach(P => { P.on = false; P.land = null; });
      sigils.forEach(s => { s.t = 9; });
      update(0);
    }
    function dispose() { scene.remove(root); keep.forEach(x => { try { x.dispose(); } catch (e) {} }); }
    return { root, sets, placeWeapon, summon, dismiss, active, ribbon, spark, dot, ring, shot, sigil, moveSigil, impact, update, clear, dispose, WEAPONS,
      textures: [runeTex], info: () => ({ sparks: S.filter(s => s.life > 0).length, dots: D.filter(d => d.life > 0).length, ribbons: ribbons.filter(r => r.on).length }) };
  }
  C.MovesFx = { create, WEAPONS };
})();
