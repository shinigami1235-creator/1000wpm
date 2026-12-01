// Showdown's spells, drawn for the duel arena (Gid, 28 Nov 2026, after playing Showdown: "The glitch blade and other
// effects aren't flashy enough. Fix that. Make them visually appealing and you get to see them with that oomph and hit.")
// The shared spell effects (combat/fx3d.js) are sized for the World Boss, so in the duel they came out a quarter of the
// size, washed into pink and violet blobs by the bloom. Showdown now draws its own version of each spell, sized to the
// bots, every one told in the same beats:
//   wind-up    a beat of charge on the caster: its colour gathers into the orb with streaks and sparks, a rising whine
//   travel     a big clear shape on the way (a crescent, a lance, a bolt from the sky, a black hole)
//   impact     one impact frame (the whole arena inverted or blown white for 2 frames), 60 to 130 ms of hitstop, a punch
//              in and a shake sized by the spell's power, the target thrown, a ring on the floor, sparks and debris
//              that stay a while, a layered sound (a crack, a body and a tail, js/app/duel-sfx.js)
// Colours stay saturated with a white core only in the middle of each shape, so the bloom doesn't wash them to white.
// Everything is pooled (instanced strips, sprites, boxes, crystals and panels); nothing is made while a spell plays.
//
//   const sx = DuelSpellFx.create(THREE, scene, camera, api)
//   api: chest(i, out), head(i, out), feet(i, out), muzzle(i, out), bf(i), side(i) (+1 left, -1 right), axis() -> { a, n }
//        land(i)                one hit's share of the damage shows on side i (Showdown's number)
//        hurt(i, name, o)       the bot's reaction (bot-fighter.js HURTS), react(i, kind, power) the arena's (freeze, stun)
//        juice: { stop(ms), shake(k), punch(k), frame(kind), light(k) }   frame: 'white' | 'invert'
//        sfx(name, k, side), floor (the y of the stage), reduce
//   sx.cast(id, from, { od })   -> { hits: [seconds after now], len, wind, cam }   plays the spell; api.land at each hit
//   sx.SPEC[id]                 the timing and the camera for each spell
//   sx.charge(from, col, len)   a wind-up alone (a fizzle starts like a real spell)
//   sx.crack(from, col)         the wind-up breaking: the charge splits, red sparks spray
//   sx.update(dt)  sx.clear()  sx.dispose()  sx.info()
window.DuelSpellFx = (() => {
  // the spells Showdown can cast, each: wind (s), hits (s after the cast starts), len (s), the damage share per hit, the
  // camera's look at the landing (low: under the target looking up, sky: wide and low for bolts from above, wide: both
  // the black hole and the target), and the hit's power for the juice (0..1)
  const SPEC = {
    'data-spike': { wind: 0.45, hits: [0.74, 0.88, 1.04], share: [0.25, 0.3, 0.45], power: [0.35, 0.45, 0.8], len: 1.75, cam: 'low' },
    // Glitch Blade and Cryo lock run on the specials' timing since 1 Dec 2026 (the slash, then the crack's blast;
    // the bolt landing, then the cage): the damage shares are the same
    'glitch-blade': { wind: 0.45, hits: [1.07, 2.4], share: [0.4, 0.6], power: [0.6, 0.95], len: 3.3, cam: 'low' },
    'cryo-lock': { wind: 0.45, hits: [1.05, 1.85], share: [0.45, 0.55], power: [0.55, 0.9], len: 2.5, cam: 'low' },
    'electro-storm': { wind: 0.42, hits: [0.78, 1.0, 1.2, 1.38, 1.55, 1.72, 2.02], share: [0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.4], power: [0.3, 0.3, 0.3, 0.35, 0.35, 0.4, 1], len: 2.65, cam: 'sky' },
    'packet-storm': { wind: 0.45, hits: Array.from({ length: 16 }, (_, i) => 0.98 + i * 0.055), share: null, power: null, len: 2.35, cam: 'low' },
    'neon-nova': { wind: 0.5, hits: [1.02], share: [1], power: [1], len: 1.85, cam: 'low' },
    'system-purge': { wind: 0.45, hits: [0.92], share: [1], power: [0.75], len: 1.6, cam: 'low' },
    'void-sphere': { wind: 0.55, hits: [1.05, 1.27, 1.49, 1.71, 1.93, 2.15, 2.5], share: [0.05, 0.05, 0.05, 0.05, 0.05, 0.05, 0.7], power: [0.2, 0.2, 0.2, 0.25, 0.25, 0.3, 1], len: 3.15, cam: 'wide' },
    'kernel-panic': { wind: 0.45, hits: [0.64, 1.32], share: [0.35, 0.65], power: [0.55, 0.95], len: 2.0, cam: 'low' },
    'root-access': { wind: 0.45, hits: [0.96], share: [1], power: [0.8], len: 1.75, cam: 'sky' },
  };
  SPEC['packet-storm'].share = SPEC['packet-storm'].hits.map(() => 1 / 16);
  SPEC['packet-storm'].power = SPEC['packet-storm'].hits.map((_, i) => (i === 15 ? 0.85 : 0.15));
  const COL = {
    'data-spike': '#39ff88', 'glitch-blade': '#ff3fe6', 'cryo-lock': '#7fdcff', 'electro-storm': '#7cc8ff', 'packet-storm': '#28e0ff',
    'neon-nova': '#ff3fcf', 'system-purge': '#a8ff3c', 'void-sphere': '#a45cff', 'kernel-panic': '#2f6bff', 'root-access': '#ffb43c',
  };

  function create(THREE, scene, camera, api) {
    const V = THREE.Vector3, Col = THREE.Color;
    const reduce = !!api.reduce;
    const rnd = (a, b) => a + Math.random() * (b - a);
    const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
    const ease = x => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
    const easeIn = x => Math.pow(clamp(x, 0, 1), 2);
    const sm = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
    const backOut = x => { x = clamp(x, 0, 1); const c = 1.9; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };
    const C = hex => new Col(hex);
    const WHITE = C('#ffffff'), RED = C('#ff4d5e'), OD = C('#a35bff');
    const keep = [];
    const own = x => (keep.push(x), x);
    const root = new THREE.Group(); root.name = 'sd-spellfx'; scene.add(root);
    const UP = new V(0, 1, 0);

    // ---------- strips: camera-facing ribbons with a hot middle and soft edges, rebuilt every frame ----------
    const SN = 1400;
    const stripMat = own(new THREE.ShaderMaterial({
      vertexShader: `varying vec2 vUv; varying vec3 vC;
        void main(){ vUv = uv; vC = instanceColor; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec2 vUv; varying vec3 vC;
        void main(){ float d = min(1.0, abs(vUv.y - 0.5) * 2.0); float a = pow(max(0.0, 1.0 - d), 1.8); float core = smoothstep(0.42, 0.0, d);
          float m = max(max(vC.r, vC.g), vC.b);
          gl_FragColor = vec4(vC * a + core * (vC * 0.35 + vec3(m * 0.3)), 1.0); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    }));
    const strips = new THREE.InstancedMesh(own(new THREE.PlaneGeometry(1, 1)), stripMat, SN);
    strips.instanceMatrix.setUsage(THREE.DynamicDrawUsage); strips.setColorAt(0, new Col()); strips.instanceColor.setUsage(THREE.DynamicDrawUsage);
    strips.frustumCulled = false; strips.count = 0; strips.renderOrder = 9; root.add(strips);
    let nS = 0;
    const _m = new THREE.Matrix4(), _x = new V(), _y = new V(), _z = new V(), _mid = new V(), _c = new Col();
    function strip(a, b, w, col, k = 1) {
      if (nS >= SN || k <= 0.004 || w <= 0.001) return;
      _x.subVectors(b, a); const L = _x.length(); if (L < 1e-4) return;
      _mid.addVectors(a, b).multiplyScalar(0.5);
      _z.subVectors(camera.position, _mid);
      _y.crossVectors(_x, _z); const ly = _y.length(); if (ly < 1e-6) return;
      _y.multiplyScalar(w / ly);
      _z.crossVectors(_x, _y).normalize();
      // a little longer than the gap so the joints of a polyline overlap
      const ext = 1 + Math.min(0.5, w * 0.5 / L);
      _m.set(_x.x * ext, _y.x, _z.x, _mid.x, _x.y * ext, _y.y, _z.y, _mid.y, _x.z * ext, _y.z, _z.z, _mid.z, 0, 0, 0, 1);
      strips.setMatrixAt(nS, _m); strips.setColorAt(nS, _c.copy(col).multiplyScalar(k)); nS++;
    }
    function poly(pts, n, w, col, k = 1, taper = 0) {
      for (let i = 0; i < n - 1; i++) { const f = taper ? 1 - taper * Math.abs(i / (n - 2 || 1) * 2 - 1) : 1; strip(pts[i], pts[i + 1], w * f, col, k); }
    }
    // a circle (or an arc of it) round c in the plane with normal nrm
    const _cu = new V(), _cv = new V(), _p0 = new V(), _p1 = new V();
    function circle(c, nrm, r, w, col, k = 1, n = 40, rot = 0, arc = 1) {
      _cu.copy(Math.abs(nrm.y) > 0.9 ? _x.set(1, 0, 0) : UP).cross(nrm).normalize(); _cv.copy(nrm).cross(_cu).normalize();
      const m = Math.max(3, Math.round(n * arc));
      for (let i = 0; i < m; i++) {
        const a0 = rot + i / n * Math.PI * 2, a1 = rot + (i + 1) / n * Math.PI * 2;
        _p0.copy(c).addScaledVector(_cu, Math.cos(a0) * r).addScaledVector(_cv, Math.sin(a0) * r);
        _p1.copy(c).addScaledVector(_cu, Math.cos(a1) * r).addScaledVector(_cv, Math.sin(a1) * r);
        strip(_p0, _p1, w, col, k);
      }
    }

    // ---------- sprites: billboards from an atlas (glow, star, ring, hex, pixel, shard, bracket, snowflake) ----------
    const atlas = document.createElement('canvas'); atlas.width = 512; atlas.height = 256;
    {
      const g = atlas.getContext('2d');
      const cell = (i, draw) => { g.save(); g.translate((i % 4) * 128 + 64, Math.floor(i / 4) * 128 + 64); draw(); g.restore(); };
      cell(0, () => { const r = g.createRadialGradient(0, 0, 0, 0, 0, 62); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.2, 'rgba(255,255,255,.6)'); r.addColorStop(0.5, 'rgba(255,255,255,.14)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(-64, -64, 128, 128); });
      cell(1, () => {
        const r = g.createRadialGradient(0, 0, 0, 0, 0, 40); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.3, 'rgba(255,255,255,.35)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(-64, -64, 128, 128);
        g.globalCompositeOperation = 'lighter';
        for (const [w, h, rot] of [[124, 5, 0], [5, 124, 0], [70, 3, 0.785], [3, 70, 0.785]]) { const lg = g.createRadialGradient(0, 0, 0, 0, 0, Math.max(w, h) / 2); lg.addColorStop(0, 'rgba(255,255,255,1)'); lg.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = lg; g.save(); g.rotate(rot); g.fillRect(-w / 2, -h / 2, w, h); g.restore(); }
      });
      cell(2, () => { g.strokeStyle = '#fff'; g.lineWidth = 7; g.shadowColor = '#fff'; g.shadowBlur = 10; g.beginPath(); g.arc(0, 0, 50, 0, Math.PI * 2); g.stroke(); });
      cell(3, () => { g.strokeStyle = '#fff'; g.lineWidth = 8; g.shadowColor = '#fff'; g.shadowBlur = 8; g.beginPath(); for (let i = 0; i <= 6; i++) { const a = i * Math.PI / 3 + Math.PI / 6; g.lineTo(Math.cos(a) * 44, Math.sin(a) * 44); } g.stroke(); });
      cell(4, () => { g.fillStyle = '#fff'; g.shadowColor = '#fff'; g.shadowBlur = 12; g.fillRect(-26, -26, 52, 52); });
      cell(5, () => { g.fillStyle = '#fff'; g.shadowColor = '#fff'; g.shadowBlur = 8; g.beginPath(); g.moveTo(0, -56); g.lineTo(18, 8); g.lineTo(0, 56); g.lineTo(-14, 4); g.closePath(); g.fill(); });
      cell(6, () => { g.fillStyle = '#fff'; g.shadowColor = '#fff'; g.shadowBlur = 8; g.font = 'bold 92px monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('{', -18, 4); g.fillText('}', 22, 4); });
      cell(7, () => { g.strokeStyle = '#fff'; g.lineWidth = 7; g.lineCap = 'round'; g.shadowColor = '#fff'; g.shadowBlur = 8; for (let i = 0; i < 3; i++) { g.save(); g.rotate(i * Math.PI / 3); g.beginPath(); g.moveTo(0, -48); g.lineTo(0, 48); for (const s of [-1, 1]) { g.moveTo(0, s * 28); g.lineTo(14, s * 40); g.moveTo(0, s * 28); g.lineTo(-14, s * 40); } g.stroke(); g.restore(); } });
    }
    const atlasTex = own(new THREE.CanvasTexture(atlas));
    const T = { glow: 0, star: 1, ring: 2, hex: 3, pixel: 4, shard: 5, brace: 6, flake: 7 };
    const QN = 1600;
    const qGeo = own(new THREE.InstancedBufferGeometry());
    qGeo.index = new THREE.PlaneGeometry(1, 1).index;
    { const pg = new THREE.PlaneGeometry(1, 1); qGeo.setAttribute('position', pg.getAttribute('position')); qGeo.setAttribute('uv', pg.getAttribute('uv')); qGeo.index = pg.index; }
    const qPos = new Float32Array(QN * 3), qCol = new Float32Array(QN * 3), qSz = new Float32Array(QN * 2), qRot = new Float32Array(QN), qCell = new Float32Array(QN);
    const ia = (arr, n) => new THREE.InstancedBufferAttribute(arr, n).setUsage(THREE.DynamicDrawUsage);
    qGeo.setAttribute('aPos', ia(qPos, 3)); qGeo.setAttribute('aCol', ia(qCol, 3)); qGeo.setAttribute('aSz', ia(qSz, 2)); qGeo.setAttribute('aRot', ia(qRot, 1)); qGeo.setAttribute('aCell', ia(qCell, 1));
    qGeo.instanceCount = 0;
    const qMat = own(new THREE.ShaderMaterial({
      uniforms: { uAtlas: { value: atlasTex } },
      vertexShader: `attribute vec3 aPos; attribute vec3 aCol; attribute vec2 aSz; attribute float aRot; attribute float aCell; varying vec2 vUv; varying vec3 vC;
        void main(){ vC = aCol; float cx = mod(aCell, 4.0), cy = floor(aCell / 4.0); vUv = vec2((uv.x + cx) / 4.0, (uv.y + 1.0 - cy) / 2.0);
          vec4 mv = modelViewMatrix * vec4(aPos, 1.0); float c = cos(aRot), s = sin(aRot); vec2 p = position.xy * aSz;
          mv.xy += vec2(p.x * c - p.y * s, p.x * s + p.y * c); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform sampler2D uAtlas; varying vec2 vUv; varying vec3 vC;
        void main(){ vec4 t = texture2D(uAtlas, vUv); if (t.a < 0.01) discard; gl_FragColor = vec4(vC * t.a, 1.0); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    }));
    const quads = new THREE.Mesh(qGeo, qMat); quads.frustumCulled = false; quads.renderOrder = 10; root.add(quads);
    let nQ = 0;
    function quad(at, size, col, k = 1, cell = 0, rot = 0, sy = size) {
      if (nQ >= QN || k <= 0.004) return;
      const j = nQ * 3;
      qPos[j] = at.x; qPos[j + 1] = at.y; qPos[j + 2] = at.z;
      qCol[j] = col.r * k; qCol[j + 1] = col.g * k; qCol[j + 2] = col.b * k;
      qSz[nQ * 2] = size; qSz[nQ * 2 + 1] = sy; qRot[nQ] = rot; qCell[nQ] = cell; nQ++;
    }
    // particles: pooled, drawn as quads
    const PN = 900;
    const pP = new Float32Array(PN * 3), pV = new Float32Array(PN * 3), pC = new Float32Array(PN * 3), pL = new Float32Array(PN), pM = new Float32Array(PN);
    const pS = new Float32Array(PN), pR = new Float32Array(PN), pW = new Float32Array(PN), pG = new Float32Array(PN), pD = new Float32Array(PN), pCell = new Uint8Array(PN), pGrow = new Float32Array(PN), pFloor = new Uint8Array(PN);
    let pI = 0;
    const _v = new V();
    function spark(at, vel, col, size, life, cell = 0, o = {}) {
      const i = pI = (pI + 1) % PN, j = i * 3;
      pP[j] = at.x; pP[j + 1] = at.y; pP[j + 2] = at.z; pV[j] = vel.x; pV[j + 1] = vel.y; pV[j + 2] = vel.z;
      pC[j] = col.r; pC[j + 1] = col.g; pC[j + 2] = col.b; pL[i] = pM[i] = life; pS[i] = size; pR[i] = o.rot ?? rnd(0, 6.28); pW[i] = o.spin ?? 0;
      pG[i] = o.grav ?? 0; pD[i] = o.drag ?? 1.5; pCell[i] = cell; pGrow[i] = o.grow ?? 0; pFloor[i] = o.floor ? 1 : 0;
    }
    function burst(at, n, speed, col, size, life, cell = 0, o = {}) {
      if (reduce) n = Math.ceil(n / 3);
      for (let k = 0; k < n; k++) {
        _v.set(rnd(-1, 1), rnd(-1, 1) * (o.flat ? 0.25 : 1) + (o.up || 0), rnd(-1, 1));
        if (o.dir) _v.addScaledVector(o.dir, o.dirK ?? 1);
        _v.normalize().multiplyScalar(speed * rnd(0.3, 1));
        spark(at, _v, o.mix && Math.random() < 0.35 ? o.mix : col, size * rnd(0.6, 1.3), life * rnd(0.6, 1.25), cell, o);
      }
    }

    // ---------- boxes: lit cubes for torn pixels, packets, ice chunks and data blocks, with physics ----------
    const BN = 140;
    const boxMat = own(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.35, metalness: 0.2, emissive: '#ffffff', emissiveIntensity: 0.55 }));
    boxMat.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  #ifdef USE_COLOR\n  totalEmissiveRadiance *= vColor;\n  #endif'); };
    const boxes = new THREE.InstancedMesh(own(new THREE.BoxGeometry(1, 1, 1)), boxMat, BN);
    boxes.instanceMatrix.setUsage(THREE.DynamicDrawUsage); boxes.setColorAt(0, new Col()); boxes.frustumCulled = false; boxes.count = 0; root.add(boxes);
    const bx = Array.from({ length: BN }, () => ({ p: new V(), v: new V(), r: new V(), w: new V(), s: 0.2, life: 0, max: 1, col: new Col(), k: 1, grav: 9, bounce: 0.35, stretch: 1 }));
    let bI = 0;
    function box(at, vel, size, col, life, o = {}) {
      const b = bx[bI = (bI + 1) % BN];
      b.p.copy(at); b.v.copy(vel); b.r.set(rnd(0, 6), rnd(0, 6), rnd(0, 6)); b.w.set(rnd(-9, 9), rnd(-9, 9), rnd(-9, 9)).multiplyScalar(o.spin ?? 1);
      b.s = size; b.life = b.max = life; b.col.copy(col); b.k = o.k ?? 1; b.grav = o.grav ?? 9; b.bounce = o.bounce ?? 0.35; b.stretch = o.stretch || 1;
      return b;
    }
    const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _sc = new V();

    // ---------- crystals: faceted lit cones for ice and data spikes, rebuilt every frame ----------
    const CN = 80;
    const cryGeo = own(new THREE.ConeGeometry(1, 1, 5, 1)); cryGeo.translate(0, 0.5, 0);
    const cryMat = own(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.08, metalness: 0.3, flatShading: true, transparent: true, opacity: 0.9, emissive: '#ffffff', emissiveIntensity: 0.6 }));
    cryMat.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  #ifdef USE_COLOR\n  totalEmissiveRadiance *= vColor;\n  #endif'); };
    const crys = new THREE.InstancedMesh(cryGeo, cryMat, CN);
    crys.instanceMatrix.setUsage(THREE.DynamicDrawUsage); crys.setColorAt(0, new Col()); crys.frustumCulled = false; crys.count = 0; crys.renderOrder = 4; root.add(crys);
    let nC = 0;
    const _cq = new THREE.Quaternion(), _cs = new V(), _cd = new V();
    function crystal(base, dir, len, r, col, k = 1, spin = 0) {
      if (nC >= CN || len < 0.01 || r < 0.005) return;
      _cq.setFromUnitVectors(UP, _cd.copy(dir).normalize()); _cq.multiply(_q.setFromAxisAngle(UP, spin));
      _m.compose(base, _cq, _cs.set(r, len, r));
      crys.setMatrixAt(nC, _m); crys.setColorAt(nC, _c.copy(col).multiplyScalar(k)); nC++;
    }

    // ---------- the blue screen: panels with a crash screen on them, whole or in shards ----------
    const bsCv = document.createElement('canvas'); bsCv.width = 256; bsCv.height = 160;
    {
      const g = bsCv.getContext('2d');
      g.fillStyle = '#0a2fd8'; g.fillRect(0, 0, 256, 160);
      g.fillStyle = '#ffffff'; g.font = 'bold 44px monospace'; g.fillText(':(', 14, 52);
      g.font = '13px monospace';
      ['YOUR BOT RAN INTO A PROBLEM', 'KERNEL_PANIC 0x0000DEAD', 'stop code: TYPE_FASTER', '', 'collecting error info... 0%'].forEach((l, i) => g.fillText(l, 14, 80 + i * 16));
      g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = 3; g.strokeRect(2, 2, 252, 156);
    }
    const bsTex = own(new THREE.CanvasTexture(bsCv)); bsTex.colorSpace = THREE.SRGBColorSpace;
    const PAN = 64;
    const panMat = own(new THREE.MeshBasicMaterial({ map: bsTex, color: '#ffffff', side: THREE.DoubleSide, transparent: true, opacity: 0.92, depthWrite: false, fog: false }));
    const pans = new THREE.InstancedMesh(own(new THREE.PlaneGeometry(1, 0.625)), panMat, PAN);
    pans.instanceMatrix.setUsage(THREE.DynamicDrawUsage); pans.setColorAt(0, new Col()); pans.frustumCulled = false; pans.count = 0; pans.renderOrder = 8; root.add(pans);
    let nP = 0;
    const _o3 = new THREE.Object3D();
    function panel(at, look, w, col, k = 1, roll = 0) {
      if (nP >= PAN || w < 0.01) return;
      _o3.position.copy(at); _o3.lookAt(look); _o3.rotateZ(roll); _o3.scale.set(w, w, w); _o3.updateMatrix();
      pans.setMatrixAt(nP, _o3.matrix); pans.setColorAt(nP, _c.copy(col).multiplyScalar(k)); nP++;
    }
    const shards = Array.from({ length: 48 }, () => ({ p: new V(), v: new V(), r: new V(), w: new V(), s: 0.3, life: 0, max: 1 }));
    let shI = 0;

    // ---------- the black hole ----------
    const holeCore = new THREE.Mesh(own(new THREE.SphereGeometry(1, 32, 20)), own(new THREE.MeshBasicMaterial({ color: '#000000', fog: false })));
    holeCore.visible = false; holeCore.renderOrder = 3; root.add(holeCore);
    const diskMat = own(new THREE.ShaderMaterial({
      uniforms: { uT: { value: 0 }, uAmt: { value: 0 }, uA: { value: new Col('#b46bff') }, uB: { value: new Col('#ff7ae0') } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float uT; uniform float uAmt; uniform vec3 uA; uniform vec3 uB; varying vec2 vUv;
        void main(){ vec2 q = vUv - 0.5; float r = length(q) * 2.0; float a = atan(q.y, q.x);
          float band = smoothstep(0.36, 0.44, r) * (1.0 - smoothstep(0.62, 1.0, r));
          float sw = 0.45 + 0.55 * pow(0.5 + 0.5 * sin(a * 3.0 - uT * 9.0 + r * 16.0), 2.0);
          float hot = smoothstep(0.55, 0.4, r);
          vec3 c = mix(uB, uA, smoothstep(0.45, 0.85, r)) * (1.0 + hot * 0.9);
          float k = band * sw * uAmt; gl_FragColor = vec4(c * k * 1.3, k); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    }));
    const disk = new THREE.Mesh(own(new THREE.PlaneGeometry(2, 2)), diskMat); disk.visible = false; disk.renderOrder = 4; root.add(disk);

    // ---------- running spells ----------
    const live = [];
    const tA = new V(), tB = new V(), tC = new V(), tD = new V(), tE = new V(), tF = new V(), tG = new V(), tH = new V();
    const ax = () => api.axis();
    const pa = Array.from({ length: 40 }, () => new V()), pb = Array.from({ length: 40 }, () => new V()), pc = Array.from({ length: 40 }, () => new V());
    // a jagged bolt from a to b in n segments into out
    function jag(a, b, n, sway, out) {
      _x.subVectors(b, a); const L = _x.length();
      _y.copy(Math.abs(_x.y / (L || 1)) > 0.9 ? tH.set(1, 0, 0) : UP).cross(_x).normalize(); _z.copy(_x).cross(_y).normalize();
      let side = Math.random() < 0.5 ? 1 : -1;
      for (let i = 0; i <= n; i++) {
        const t = i / n, s = Math.sqrt(Math.sin(t * Math.PI)) * sway * L * (i && i < n ? 1 : 0);
        if (Math.random() < 0.7) side = -side;
        out[i].copy(a).addScaledVector(_x, t + (i && i < n ? rnd(-0.25, 0.25) / n : 0)).addScaledVector(_y, side * s * rnd(0.35, 1)).addScaledVector(_z, rnd(-1, 1) * s * 0.5);
      }
      return out;
    }
    // a bolt: wide glow, body, white core, thickest on its first frames, then thinner and breaking up
    function bolt(pts, n, w, col, u) {
      const k = u < 0.12 ? 1.25 : 1 - (u - 0.12) * 0.9, wk = u < 0.12 ? 1.4 : 1 - u * 0.55;
      for (let i = 0; i < n - 1; i++) {
        if (u > 0.55 && (i * 7 + Math.floor(u * 40)) % 3 === 0) continue;
        const bend = 1 + 0.5 * Math.abs(Math.sin(i * 2.3));
        strip(pts[i], pts[i + 1], w * 5 * wk * bend, col, 0.22 * k);
        strip(pts[i], pts[i + 1], w * 1.9 * wk * bend, col, 0.9 * k);
        strip(pts[i], pts[i + 1], w * 0.7 * wk, WHITE, 1.3 * k);
      }
    }

    // ---------- the hit: everything that sells it, sized by power 0..1 ----------
    // impact frame, hitstop, punch-in, shake, the target's reaction, a ring on the floor, sparks, embers that stay
    function sell(E, p, o = {}) {
      const to = E.to, at = api.chest(to, tA.clone()), away = E.dir;
      const col = o.col || E.col;
      if (!reduce) {
        if (p >= 0.55 && !o.noFrame) api.juice.frame(o.frame || (p >= 0.9 ? 'invert' : 'white'));
        api.juice.stop(Math.round(40 + 90 * p));
        api.juice.shake(0.12 + 0.55 * p);
        api.juice.punch(0.25 + 0.75 * p);
      }
      api.juice.light(2 + 6 * p);
      // the hot point of contact
      flash(at, col, 1 + 1.8 * p, 0.1 + 0.08 * p);
      flash(at, WHITE, 0.7 + 1.1 * p, 0.06);
      starAt(at, col, 1.6 + 3.2 * p, 0.14 + 0.08 * p);
      // sparks flung away from the caster, a few hot embers that hang in the air and fall
      burst(at, Math.round(14 + 40 * p), 7 + 9 * p, col, 0.16 + 0.1 * p, 0.45 + 0.3 * p, T.shard, { dir: tB.copy(ax().a).multiplyScalar(away).setY(0.3), dirK: 1.1, drag: 2.2, grav: 4, mix: WHITE, spin: 8 });
      burst(at, Math.round(4 + 12 * p), 3 + 3 * p, col, 0.08, 1.4 + p, T.glow, { up: 0.4, drag: 1.2, grav: 1.5 });
      // the ring on the floor under the target
      if (p >= 0.3) groundRing(to, col, 1.6 + 3.4 * p, 0.45 + 0.25 * p, 0.12 + 0.12 * p);
      if (p >= 0.75) after(E, 0.06, () => groundRing(to, WHITE, 2.4 + 4 * p, 0.5, 0.08));
      if (o.od || E.od) after(E, 0.09, () => { groundRing(to, OD, 2.6 + 3.6 * p, 0.6, 0.14); starAt(api.chest(to, tA), OD, 2.4 + 2 * p, 0.2); });
      api.sfx(o.sound || 'sdHeavy', 0.35 + 0.65 * p, to);
    }
    const flashes = [];
    function flash(at, col, size, life, cell = T.glow) { flashes.push({ p: at.clone(), col: col.clone(), size, life, t: 0, cell, rot: rnd(0, 6.28) }); if (flashes.length > 40) flashes.shift(); }
    function starAt(at, col, size, life) { flash(at, col, size, life, T.star); }
    const rings = [];
    function groundRing(i, col, r, life, w) { const p = api.feet(i, new V()); p.y = api.floor + 0.04; rings.push({ p, col: col.clone(), r, life, w, t: 0, nrm: UP }); }
    function airRing(at, nrm, col, r0, r, life, w) { rings.push({ p: at.clone(), col: col.clone(), r, r0, life, w, t: 0, nrm: nrm.clone() }); }
    function after(E, s, fn) { E.due.push({ at: E.t + s, fn }); }

    // ---------- the wind-up: the caster gathers the spell in its colour ----------
    function windUp(E, dt) {
      const W = E.spec.wind, u = E.t / W;
      if (u > 1.15) return;
      const m = api.muzzle(E.from, tA), col = E.col, g = ease(Math.min(1, u));
      // the orb swelling, a turning star over it, and a ring that closes on it
      if (u <= 1) {
        quad(m, 0.5 + 1.6 * g, col, 0.9, T.glow);
        quad(m, 0.25 + 0.8 * g, WHITE, 0.8 * g, T.glow);
        quad(m, 0.6 + 2.2 * g, col, 0.55 * g, T.star, E.t * 3);
        circle(m, tB.subVectors(camera.position, m).normalize(), (1.8 - 1.4 * g), 0.05 + 0.05 * g, col, 1.4 * g, 32, E.t * 5, 0.75);
        // streaks drawn in from all round toward the muzzle, faster as it fills
        const nn = reduce ? 2 : 6;
        for (let k = 0; k < nn; k++) {
          const s = E.seed[k], ph = (E.t * (1.6 + g * 2.4) + s.o) % 1;
          tC.copy(s.d).multiplyScalar(2.6 * (1 - ph) + 0.25).add(m);
          tD.copy(s.d).multiplyScalar(2.6 * (1 - ph) * 0.55 + 0.2).add(m);
          strip(tC, tD, 0.05 + 0.05 * g, k % 3 ? col : WHITE, (0.5 + g) * Math.sin(ph * Math.PI));
        }
        if (Math.random() < dt * 40) { tB.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize(); tC.copy(m).addScaledVector(tB, rnd(1.4, 2.2)); spark(tC, tB.multiplyScalar(-rnd(4, 6)), Math.random() < 0.3 ? WHITE : col, 0.12, 0.32, T.glow, { drag: 0 }); }
        // the cast circle at the feet: two rings turning opposite ways, ticks round the rim
        const f = api.feet(E.from, tE); f.y = api.floor + 0.05;
        circle(f, UP, 1.6 + 0.3 * g, 0.06, col, 1.1 * g, 48, E.t * 1.4, Math.min(1, u * 1.6));
        circle(f, UP, 1.25, 0.035, WHITE, 0.8 * g, 48, -E.t * 2.2, Math.min(1, u * 1.6));
        if (E.od) circle(f, UP, 2.1 + 0.2 * Math.sin(E.t * 12), 0.08, OD, 1.3 * g, 48, E.t * 2);
      } else {
        // the release: a flash at the muzzle as the spell leaves
        const k = 1 - (u - 1) / 0.15;
        quad(m, 2.6 * k + 1, WHITE, k, T.star, 0.3);
      }
      if (!E.released && u >= 1) { E.released = true; flash(m, col, 3, 0.18); flash(m, WHITE, 1.4, 0.1); api.sfx('sdRelease', 0.8, E.from); api.juice.light(3); }
    }

    // ---------- each spell's shape ----------
    const SP = {};

    // the glitch blade: a big split-colour crescent thrown with afterimages, a cut across the target with digital
    // tear lines, then a second, heavier cut the other way
    const PINK = C('#ff3fe6'), CYAN = C('#2ee8ff');
    SP['glitch-blade'] = {
      start(E) { E.cuts = []; E.tears = []; },
      hit(E, k) {
        const second = k === 1;
        E.cuts.push({ t: 0, roll: second ? -0.75 : 0.8, r: second ? 2.9 : 2.4, big: second });
        // tear lines: thin bright bars across the target, offset like a bad signal
        for (let i = 0; i < (second ? 20 : 12); i++) E.tears.push({ t: -i * 0.008, y: rnd(-1.6, 1.8), x: rnd(-1.6, 1.6), w: rnd(1.6, 5), h: rnd(0.05, 0.17), col: [PINK, CYAN, PINK, WHITE][i % 4], life: rnd(0.3, 0.6) });
        const c = api.chest(E.to, tA);
        // pixels torn off the cut, falling and bouncing on the floor
        for (let i = 0; i < (second ? 22 : 12); i++) box(tB.copy(c).add(tC.set(rnd(-1, 1), rnd(-1, 1.2), rnd(-0.5, 0.8))), tD.set(E.dir * rnd(1, 5), rnd(1, 6), rnd(-1, 3)), rnd(0.08, 0.22), i % 3 === 0 ? CYAN : i % 3 === 1 ? PINK : WHITE, rnd(1.2, 2.2), { k: 1.2 });
        sell(E, E.spec.power[k], { frame: second ? 'invert' : 'white', sound: second ? 'sdSlash2' : 'sdSlash' });
        api.hurt(E.to, second ? 'knock' : 'spinout', { k: second ? 1.4 : 1, side: second ? 1 : -1 });
      },
      draw(E, dt) {
        const W = E.spec.wind, h0 = E.spec.hits[0];
        const c = api.chest(E.to, tA), { a, n } = ax();
        // the throw: the crescent flies from the muzzle to the target, growing, with RGB-split afterimages behind it
        if (E.t > W && E.t < h0 + 0.03) {
          const src = api.muzzle(E.from, tB);
          for (let g = 4; g >= 0; g--) {
            const u = clamp((E.t - W - g * 0.022) / (h0 - W), 0, 1); if (u <= 0) continue;
            tC.lerpVectors(src, c, easeIn(u) * 0.75 + u * 0.25); tC.y += Math.sin(u * Math.PI) * 0.6;
            const R = 0.7 + 1.5 * u, gk = g ? 0.5 / g : 1;
            crescent(tC, a, n, R, -0.5, g ? 0 : 1, g ? PINK : null, gk, 0.75);
          }
        }
        // the cuts
        for (const ct of E.cuts) {
          ct.t += dt;
          const draw = ease(ct.t / 0.07), k = ct.t < 0.18 ? 1 : 1 - (ct.t - 0.18) / 0.35;
          if (k <= 0) continue;
          crescentCut(c, a, n, ct.r, ct.roll, draw, k, ct.big);
        }
        // the tear lines
        for (const tr of E.tears) {
          tr.t += dt; if (tr.t < 0 || tr.t > tr.life) continue;
          const k = 1 - tr.t / tr.life, jit = Math.random() < 0.3 ? rnd(-0.3, 0.3) : 0;
          tG.subVectors(camera.position, c).normalize(); _cu.copy(UP).cross(tG).normalize();
          tD.copy(c).addScaledVector(_cu, tr.x + jit - tr.w / 2).add(tE.set(0, tr.y, 0)).addScaledVector(tG, 1.2);
          tF.copy(tD).addScaledVector(_cu, tr.w);
          strip(tD, tF, tr.h, tr.col, (tr.col === WHITE ? 0.9 : 1.5) * k * (Math.random() < 0.15 ? 0.2 : 1));
        }
      },
    };
    // a crescent at c in the plane facing the camera, opening toward +a; split: RGB copies offset sideways
    function crescent(c, a, n, R, roll, split, tint, k, sweep = 0.75) {
      tD.subVectors(camera.position, c).normalize();
      _cu.copy(UP).cross(tD).normalize(); _cv.copy(tD).cross(_cu).normalize();
      const cr = Math.cos(roll), sr = Math.sin(roll), N = 14;
      const layers = split ? [[PINK, -0.11, 0.8], [CYAN, 0.11, 0.8], [WHITE, 0, 1.2]] : [[tint || PINK, 0, 0.8]];
      for (const [col, off, kk] of layers) {
        for (let i = 0; i <= N; i++) {
          const ang = -sweep * Math.PI / 2 + sweep * Math.PI * i / N, x = Math.cos(ang) * R * 0.55, y = Math.sin(ang) * R;
          pa[i].copy(c).addScaledVector(_cu, (x * cr - y * sr) + off).addScaledVector(_cv, x * sr + y * cr);
        }
        for (let i = 0; i < N; i++) { const w = Math.sin(Math.PI * (i + 0.5) / N); strip(pa[i], pa[i + 1], (col === WHITE ? 0.12 : 0.34) * w * R * 0.8, col, kk * k); }
      }
    }
    // the cut across the target: a long arc drawn fast, in three colours that drift apart, with a wide faint smear
    function crescentCut(c, a, n, R, roll, draw, k, big) {
      tD.subVectors(camera.position, c).normalize();
      _cu.copy(UP).cross(tD).normalize(); _cv.copy(tD).cross(_cu).normalize();
      const cr = Math.cos(roll), sr = Math.sin(roll), N = 24, sweep = 2.2;
      const split = 0.08 + (1 - k) * 0.35;
      const m = Math.max(1, Math.round(N * draw));
      for (const [col, off, w0, kk] of [[PINK, -split, 0.44, 1.25], [CYAN, split, 0.36, 1.1], [WHITE, 0, 0.07, 1.2]]) {
        for (let i = 0; i <= m; i++) {
          const ang = 2.4 - sweep * i / N, x = Math.cos(ang) * R - R * 0.15, y = Math.sin(ang) * R - R * 0.55;
          pa[i].copy(c).addScaledVector(_cu, x * cr - y * sr + off).addScaledVector(_cv, (x * sr + y * cr) + off * 0.4).addScaledVector(tD, 0.9);
        }
        for (let i = 0; i < m; i++) { const w = Math.sin(Math.PI * (i + 0.5) / N); strip(pa[i], pa[i + 1], w0 * w * (big ? 1.35 : 1), col, kk * k); }
      }
      // the leading edge flares as it's drawn
      if (draw < 1) { quad(pa[m], big ? 2.2 : 1.6, WHITE, 1, T.star, 0.4); quad(pa[m], 1.2, PINK, 0.9, T.glow); }
      // the smear: the same cut, wide and faint, a beat behind
      if (draw >= 1) for (let i = 0; i < N; i++) strip(pa[i], pa[i + 1], 0.75 * Math.sin(Math.PI * (i + 0.5) / N), PINK, 0.13 * k);
    }

    // the cryo lock: an ice lance, then big crystals burst out round the bot and lock it in; it shatters at the end
    const ICE = C('#7fdcff'), ICE_HI = C('#e8fbff'), ICE_DEEP = C('#2e9fff');
    SP['cryo-lock'] = {
      start(E) { E.cry = Array.from({ length: 16 }, (_, i) => { const az = i / 16 * Math.PI * 2 + rnd(-0.2, 0.2), el = rnd(-0.6, 0.85); return { d: new V(Math.cos(az) * Math.cos(el), Math.sin(el) + 0.25, Math.sin(az) * Math.cos(el)).normalize(), len: rnd(1.5, 2.7), r: rnd(0.34, 0.56), d0: Math.abs(el) * 0.06 + rnd(0, 0.05), spin: rnd(0, 6), off: rnd(0.1, 0.35) }; }); },
      hit(E, k) {
        const c = api.chest(E.to, tA);
        if (k === 0) {
          E.iceAt = E.t;
          api.react(E.to, 'freeze', (E.spec.hits[1] - E.spec.hits[0] + 0.1) * 1000);
          api.hurt(E.to, 'stiff', { k: 1 });
          burst(c, 40, 8, ICE, 0.16, 0.7, T.flake, { mix: ICE_HI, drag: 2.5, spin: 4 });
          airRing(c, tB.subVectors(camera.position, c).normalize(), ICE_HI, 0.4, 3.2, 0.35, 0.12);
          sell(E, E.spec.power[0], { sound: 'sdIce', frame: 'white' });
        } else {
          E.broke = E.t;
          // the shatter: every crystal breaks into chunks that fly out and fall
          for (const q of E.cry) {
            tB.copy(c).addScaledVector(q.d, q.off + q.len * 0.5);
            for (let j = 0; j < 2; j++) box(tB, tC.copy(q.d).multiplyScalar(rnd(4, 9)).add(tD.set(rnd(-1, 1), rnd(1, 4), rnd(-1, 1))), rnd(0.14, 0.3), j ? ICE : ICE_DEEP, rnd(1, 1.6), { k: 0.9, stretch: 1.6 });
          }
          burst(c, 50, 11, ICE, 0.2, 0.8, T.shard, { mix: ICE_HI, drag: 1.8, grav: 6, spin: 10 });
          burst(c, 18, 4, ICE, 0.12, 1.4, T.flake, { drag: 1, grav: 0.8, spin: 3 });
          sell(E, E.spec.power[1], { sound: 'sdShatter', frame: 'invert', col: ICE_HI });
          api.hurt(E.to, 'knock', { k: 1.3, side: 1 });
        }
      },
      draw(E, dt) {
        const W = E.spec.wind, h0 = E.spec.hits[0], c = api.chest(E.to, tA);
        // the lance: a long crystal flying point first, frost trailing it
        if (E.t > W && E.t < h0) {
          const u = (E.t - W) / (h0 - W), src = api.muzzle(E.from, tB);
          tC.lerpVectors(src, c, easeIn(u) * 0.7 + u * 0.3); tC.y += Math.sin(u * Math.PI) * 0.8;
          tD.subVectors(c, src).normalize();
          crystal(tE.copy(tC).addScaledVector(tD, -1.4), tD, 1.8, 0.2, ICE, 1.2);
          strip(tE, tC, 0.9, ICE, 0.35); strip(tE.copy(tC).addScaledVector(tD, -3), tC, 0.25, ICE_HI, 0.8);
          quad(tC, 1.4, ICE, 0.9, T.glow); quad(tC, 1.2, WHITE, 0.8, T.star, E.t * 8);
          if (Math.random() < dt * 60) spark(tC, tF.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)), ICE_HI, 0.14, 0.5, T.flake, { drag: 2, spin: 3 });
        }
        // the lock: crystals grow out of the body and stay till the shatter
        if (E.iceAt !== undefined && E.broke === undefined) {
          const tt = E.t - E.iceAt;
          for (const q of E.cry) {
            const g = backOut((tt - q.d0) / 0.16);
            if (g <= 0) continue;
            tB.copy(c).addScaledVector(q.d, q.off);
            const shimmer = 0.85 + 0.15 * Math.sin(E.t * 7 + q.spin);
            crystal(tB, q.d, q.len * g, q.r * Math.min(1, g), ICE_DEEP, shimmer * 1.1, q.spin);
            tD.copy(tB).addScaledVector(q.d, q.len * g);
            strip(tB, tD, q.r * 0.18, ICE_HI, 0.4 * shimmer);
          }
          // a cold shell round it and frost drifting off
          quad(c, 4.4, ICE_DEEP, 0.18 + 0.05 * Math.sin(E.t * 4), T.glow);
          circle(c, tB.subVectors(camera.position, c).normalize(), 2.0, 0.05, ICE_HI, 0.6, 40, E.t * 0.6);
          if (Math.random() < dt * 30) spark(tE.copy(c).add(tF.set(rnd(-1.5, 1.5), rnd(-1.5, 1.5), rnd(-0.5, 1))), tG.set(rnd(-0.3, 0.3), rnd(-0.6, 0), rnd(-0.3, 0.3)), ICE_HI, 0.1, 1.2, T.flake, { drag: 0.5, spin: 2 });
          // a beat before the shatter: cracks run over the crystals
          const left = E.spec.hits[1] - E.t;
          if (left < 0.28) for (let i = 0; i < 6; i++) { const q = E.cry[(i * 5 + Math.floor(E.t * 30)) % E.cry.length]; tB.copy(c).addScaledVector(q.d, q.off + 0.2); jag(tB, tD.copy(tB).addScaledVector(q.d, q.len * 0.8), 4, 0.25, pb); poly(pb, 5, 0.05, WHITE, 1.4 * (1 - left / 0.28)); }
        }
      },
    };

    // the electro storm: a call into the sky, a cloud over the target, bolts from the sky with arcs crawling over
    // the body, and a last bolt that hits the floor and chains out
    const ZAP = C('#7cc8ff'), ZAP_HI = C('#e6f6ff'), CLOUD = C('#3a4a66');
    SP['electro-storm'] = {
      start(E) { E.bolts = []; },
      hit(E, k) {
        const last = k === E.spec.hits.length - 1, c = api.chest(E.to, tA), top = api.head(E.to, tB);
        const sky = new V(top.x + rnd(-1.6, 1.6), 12.5, top.z + rnd(-1, 1.2));
        const to = last ? api.feet(E.to, new V()).setY(api.floor + 0.05) : c.clone().add(tC.set(rnd(-0.4, 0.4), rnd(-0.2, 0.6), 0.3));
        E.bolts.push({ a: sky, b: to, t: 0, life: last ? 0.45 : 0.26, w: last ? 0.32 : 0.17, re: 0, pts: Array.from({ length: 19 }, () => new V()), fk: [Array.from({ length: 7 }, () => new V()), Array.from({ length: 7 }, () => new V())] });
        // chain arcs from where it struck: over the body, then out to the floor round it
        const nArc = last ? 6 : 2;
        let from = to.clone();
        for (let j = 0; j < nArc; j++) {
          const b = last ? api.feet(E.to, new V()).add(tC.set(Math.cos(j * 1.1 + 0.4) * rnd(2, 3.6), 0, Math.sin(j * 1.1 + 0.4) * rnd(1.4, 2.6))).setY(api.floor + 0.05) : c.clone().add(tC.set(rnd(-1, 1), rnd(-1, 1), rnd(0.2, 0.8)));
          E.bolts.push({ a: last ? to.clone() : from, b, t: -j * 0.035, life: 0.24, w: 0.075, re: 0, pts: Array.from({ length: 9 }, () => new V()), fk: [], arc: true });
          if (!last) from = b;
        }
        flash(sky, ZAP, 4, 0.2);
        api.react(E.to, 'stun', last ? 900 : 260);
        if (last) { sell(E, 1, { sound: 'sdThunderBig', frame: 'invert' }); api.hurt(E.to, 'launch', { k: 1.1 }); burst(to, 30, 9, ZAP_HI, 0.14, 0.4, T.shard, { up: 1, grav: 8, mix: ZAP }); }
        else { sell(E, E.spec.power[k], { sound: 'sdThunder', noFrame: true }); api.hurt(E.to, 'jolt', { k: 0.8, side: k % 2 ? 1 : -1 }); }
      },
      draw(E, dt) {
        const W = E.spec.wind, top = api.head(E.to, tA);
        // the call: a crackling arc from the caster up into the sky over the target
        if (E.t > W - 0.1 && E.t < W + 0.3) {
          const u = (E.t - W + 0.1) / 0.4, src = api.muzzle(E.from, tB);
          E.callRe = (E.callRe || 0) - dt;
          if (E.callRe <= 0) { E.callRe = 0.045; tC.set((src.x + top.x) / 2, 13, (src.z + top.z) / 2); jag(src, tC, 14, 0.12, pc); }
          bolt(pc, 15, 0.08, ZAP, u);
        }
        // the cloud: dark, turning, lit from inside
        if (E.t > W && E.t < E.spec.hits[E.spec.hits.length - 1] + 0.4) {
          const g = ease((E.t - W) / 0.35), fade = clamp((E.spec.hits[E.spec.hits.length - 1] + 0.4 - E.t) / 0.3, 0, 1);
          if (Math.random() < dt * 28) api.smoke(tB.set(top.x + rnd(-3.5, 3.5) * g, 11.5 + rnd(-0.6, 0.6), top.z + rnd(-1.5, 1.5)), 1, 0.6, { size: rnd(3, 4.5), life: 1.2, op: 0.55, col: '#28324a' });
          if (Math.random() < dt * 9) flash(tB.set(top.x + rnd(-3, 3), 11.6, top.z + rnd(-1, 1)), ZAP, rnd(2.5, 4.5), 0.12);
          circle(tB.set(top.x, 11.2, top.z), UP, 3.6 * g, 0.06, ZAP, 0.5 * g * fade, 48, E.t * 0.8);
          // the cloud's mass, lit faintly blue from inside so it reads against the dark roof
          for (let q = 0; q < 5; q++) { const s2 = E.seed[q]; quad(tB.set(top.x + s2.d.x * 3.2 * g, 11.4 + s2.d.y * 0.5, top.z + s2.d.z), 5.5 * g, ZAP, (0.1 + 0.05 * Math.sin(E.t * 9 + q)) * fade, T.glow); }
        }
        for (let i = E.bolts.length - 1; i >= 0; i--) {
          const B = E.bolts[i];
          B.t += dt; B.re -= dt;
          if (B.t > B.life) { E.bolts.splice(i, 1); continue; }
          if (B.t < 0) continue;
          if (B.re <= 0) {
            B.re = 0.045; jag(B.a, B.b, B.pts.length - 1, B.arc ? 0.2 : 0.1, B.pts);
            for (const f of B.fk) { const s = B.pts[3 + Math.floor(Math.random() * 10)]; jag(s, tC.copy(s).add(tD.set(rnd(-2.2, 2.2), rnd(-3, -1.2), rnd(-1, 1))), 6, 0.25, f); }
          }
          const u = B.t / B.life;
          bolt(B.pts, B.pts.length, B.w, ZAP, u);
          for (const f of B.fk) bolt(f, 7, B.w * 0.45, ZAP, u);
          if (!B.arc && u < 0.2) { quad(B.b, 3.4, ZAP, 1, T.star, rnd(0, 1)); quad(B.b, 2, WHITE, 1, T.glow); }
          if (B.arc && u < 0.3) quad(B.b, 0.9, ZAP_HI, 1, T.star, rnd(0, 1));
        }
      },
    };

    // the void sphere: a black hole thrown in front of the target that pulls it in, shrinks to a point and blows
    const VIO = C('#a45cff'), VPINK = C('#ff6ad8'), VHI = C('#efe2ff');
    SP['void-sphere'] = {
      start(E) { E.at = new V(); E.r = 0; },
      hit(E, k) {
        const last = k === E.spec.hits.length - 1;
        if (!last) { api.hurt(E.to, 'pulled', { k: 0.8 + k * 0.08 }); api.juice.shake(0.08 + k * 0.02); api.sfx('pull', 0.5, E.to); return; }
        E.boom = E.t;
        holeCore.visible = false; disk.visible = false;
        burst(E.at, 160, 16, VIO, 0.2, 1.1, T.glow, { mix: VPINK, drag: 1.6 });
        burst(E.at, 60, 12, VHI, 0.22, 0.7, T.shard, { drag: 2, spin: 10 });
        for (let i = 0; i < 18; i++) box(E.at, tB.set(rnd(-1, 1), rnd(-0.4, 1), rnd(-1, 1)).normalize().multiplyScalar(rnd(5, 11)), rnd(0.12, 0.3), i % 2 ? VIO : VPINK, rnd(1.2, 2.2), { k: 1.3 });
        airRing(E.at, tB.subVectors(camera.position, E.at).normalize(), VHI, 0.3, 7, 0.55, 0.22);
        airRing(E.at, UP, VIO, 0.3, 9, 0.7, 0.16);
        flash(E.at, VHI, 5.5, 0.14); starAt(E.at, VPINK, 10, 0.26);
        api.smoke(E.at, 10, 3, { size: 2.6, life: 1.6, op: 0.45, col: '#2a1640' });
        sell(E, 1, { sound: 'sdCollapse', frame: 'invert' });
        api.hurt(E.to, 'launch', { k: 1.3 });
      },
      draw(E, dt) {
        const W = E.spec.wind, c = api.chest(E.to, tA), src = api.muzzle(E.from, tB), { a } = ax();
        const coll = E.spec.hits[E.spec.hits.length - 1];
        if (E.boom !== undefined || E.t < W) return;
        // where it stops: just in front of the target, a little above
        tC.copy(c).addScaledVector(a, -E.dir * 2.3).add(tD.set(0, 0.5, 0.4));
        const fly = clamp((E.t - W) / 0.42, 0, 1);
        E.at.lerpVectors(src, tC, ease(fly)); E.at.y += Math.sin(fly * Math.PI) * 0.8;
        // it grows while it pulls, then a beat before the collapse it shrinks to a point
        const grow = fly < 1 ? 0.25 + 0.25 * fly : 0.5 + 0.75 * ease((E.t - W - 0.42) / (coll - W - 0.8));
        const shrink = E.t > coll - 0.16 ? clamp((coll - E.t) / 0.16, 0.03, 1) : 1;
        E.r = grow * shrink;
        holeCore.visible = true; disk.visible = true;
        holeCore.position.copy(E.at); holeCore.scale.setScalar(Math.max(0.01, E.r));
        disk.position.copy(E.at); disk.lookAt(camera.position); disk.rotateX(-1.05); disk.rotateZ(E.t * 0.6);
        disk.scale.setScalar(Math.max(0.01, E.r * 3.2));
        diskMat.uniforms.uAmt.value = fly < 1 ? 0.6 : 1.1; diskMat.uniforms.uT.value = E.t;
        // the lensing ring and a rim of light hugging the black core
        tD.subVectors(camera.position, E.at).normalize();
        circle(E.at, tD, E.r * 1.12, 0.05 + E.r * 0.06, VHI, 1.3, 40, E.t * 4);
        circle(E.at, tD, E.r * (1.9 + 0.15 * Math.sin(E.t * 18)), 0.03, VIO, 0.7, 40, -E.t * 2, 0.7);
        quad(E.at, E.r * 6, VIO, 0.35, T.glow);
        if (fly >= 1) {
          // matter streaming in: streaks spiralling to the core from a wide ring
          for (let k2 = 0; k2 < (reduce ? 3 : 9); k2++) {
            const s = E.seed[k2 % E.seed.length], ph = (E.t * 1.4 + s.o + k2 * 0.13) % 1, ang = s.o * 6.28 + ph * 2.4;
            const rr = (1 - ph) * 4.5 + E.r;
            tE.copy(E.at).add(tF.set(Math.cos(ang) * rr, s.d.y * rr * 0.5, Math.sin(ang) * rr * 0.6));
            tG.copy(E.at).add(tF.set(Math.cos(ang + 0.35) * rr * 0.78, s.d.y * rr * 0.4, Math.sin(ang + 0.35) * rr * 0.47));
            strip(tE, tG, 0.07, k2 % 3 ? VIO : VPINK, 1.2 * Math.sin(ph * Math.PI));
          }
          if (Math.random() < dt * 30) { const ang = rnd(0, 6.28), rr = rnd(3, 5); tE.copy(E.at).add(tF.set(Math.cos(ang) * rr, rnd(-1.5, 1.5), Math.sin(ang) * rr * 0.6)); spark(tE, tF.set(-Math.sin(ang) * 4 - Math.cos(ang) * 3, 0, Math.cos(ang) * 3 - Math.sin(ang) * 2), Math.random() < 0.3 ? VHI : VIO, 0.14, 0.7, T.glow, { drag: 0 }); }
          // a thread of matter pulled off the target into the hole
          tE.copy(c); jag(tE, E.at, 8, 0.08, pb); poly(pb, 9, 0.06, VPINK, 0.6 + 0.4 * Math.sin(E.t * 20));
        }
        // the beat before: everything snaps in toward the point
        if (E.t > coll - 0.16) { const u = (E.t - coll + 0.16) / 0.16; circle(E.at, tD, 5 * (1 - u) + 0.2, 0.12, VHI, 1.5 * u, 48, 0); }
      },
      end(E) { holeCore.visible = false; disk.visible = false; },
    };

    // the kernel panic: a glitch bolt, then the target freezes in a blue-screen cage that bursts into shards
    const KBLUE = C('#2f6bff'), KPALE = C('#cfe0ff'), KWARN = C('#ffd24a');
    SP['kernel-panic'] = {
      start(E) { E.pan = Array.from({ length: 7 }, (_, i) => ({ az: -1.2 + i / 6 * 2.4, y: rnd(-1.3, 2), w: rnd(1.6, 2.2), roll: rnd(-0.2, 0.2), d: i * 0.025 })); },
      hit(E, k) {
        const c = api.chest(E.to, tA);
        if (k === 0) {
          E.lockAt = E.t;
          api.react(E.to, 'stun', (E.spec.hits[1] - E.spec.hits[0] + 0.15) * 1000);
          api.hurt(E.to, 'stiff', { k: 1 });
          burst(c, 26, 7, KPALE, 0.32, 0.8, T.brace, { mix: KBLUE, drag: 2.2, spin: 3 });
          sell(E, E.spec.power[0], { sound: 'sdPanic', frame: 'white', col: KBLUE });
        } else {
          E.crash = E.t;
          // the blue screen shatters: shards with the crash screen on them fly out and tumble
          tD.subVectors(camera.position, c).normalize();
          for (let i = 0; i < 40; i++) {
            const s = shards[shI = (shI + 1) % shards.length];
            s.p.copy(c).add(tE.set(rnd(-1.6, 1.6), rnd(-1.2, 1.8), rnd(-0.3, 0.6)));
            s.v.subVectors(s.p, c).normalize().multiplyScalar(rnd(5, 11)).add(tE.set(0, rnd(1, 4), 0)).addScaledVector(tD, rnd(0, 3));
            s.r.set(rnd(0, 6), rnd(0, 6), rnd(0, 6)); s.w.set(rnd(-12, 12), rnd(-12, 12), rnd(-12, 12)); s.s = rnd(0.25, 0.6); s.life = s.max = rnd(0.9, 1.5);
          }
          burst(c, 50, 12, KBLUE, 0.2, 0.8, T.pixel, { mix: KPALE, drag: 2, spin: 6 });
          burst(c, 12, 6, KWARN, 0.5, 0.9, T.brace, { drag: 2.5, up: 0.4 });
          sell(E, E.spec.power[1], { sound: 'sdCrash', frame: 'invert', col: KBLUE });
          api.hurt(E.to, 'crumple', { k: 1.2 });
        }
      },
      draw(E, dt) {
        const W = E.spec.wind, h0 = E.spec.hits[0], c = api.chest(E.to, tA);
        // the bolt: a stuttering bracket that jumps along its path rather than flying smoothly
        if (E.t > W && E.t < h0) {
          const u = (E.t - W) / (h0 - W), q = Math.floor(u * 6) / 6 + (Math.random() < 0.3 ? 0.04 : 0), src = api.muzzle(E.from, tB);
          tC.lerpVectors(src, c, q);
          quad(tC, 1.5, KBLUE, 1, T.brace, 0); quad(tC, 1.1, KPALE, 0.9, T.brace, 0); quad(tC, 2.6, KBLUE, 0.6, T.glow);
          tE.lerpVectors(src, c, Math.max(0, q - 0.3)); strip(tE, tC, 0.18, KBLUE, 0.9); strip(tE, tC, 0.05, WHITE, 1.2);
        }
        // the freeze: blue-screen panels snap round the frozen bot, scanlines over it, an error mark circling
        if (E.lockAt !== undefined && E.crash === undefined) {
          const tt = E.t - E.lockAt, { a, n } = ax();
          for (const p of E.pan) {
            const g = backOut((tt - p.d) / 0.09);
            if (g <= 0) continue;
            tB.copy(c).addScaledVector(a, Math.sin(p.az) * 2.1).addScaledVector(n, Math.cos(p.az) * 1.3).add(tE.set(Math.random() < 0.08 ? rnd(-0.15, 0.15) : 0, p.y, 0));
            panel(tB, tC.copy(c).setY(tB.y).addScaledVector(n, 4), p.w * g, WHITE, Math.random() < 0.05 ? 0.4 : 1, p.roll);
          }
          for (let i = 0; i < 9; i++) { const y = c.y - 1.6 + ((i / 9 + tt * 1.4) % 1) * 3.4; tB.copy(c).setY(y).addScaledVector(a, -2.4).addScaledVector(n, 1.4); tC.copy(tB).addScaledVector(a, 4.8); strip(tB, tC, 0.04, KPALE, 0.45); }
          const top = api.head(E.to, tD);
          for (let i = 0; i < 3; i++) { const ang = E.t * 3.2 + i * 2.09; quad(tE.set(top.x + Math.cos(ang) * 1.3, top.y + 0.7, top.z + Math.sin(ang) * 0.8), 0.7, KWARN, 1, T.brace, 0); }
          // a beat before the crash: the cage flickers and glitches harder
          if (E.spec.hits[1] - E.t < 0.2 && Math.random() < 0.5) quad(c, 5, KBLUE, 0.4, T.glow);
        }
      },
    };

    // the data spike: a line of light runs along the floor, then three crystal spikes burst up under the target
    const DATA = C('#39ff88'), DATA_HI = C('#d8ffe8');
    SP['data-spike'] = {
      start(E) { E.spikes = []; },
      hit(E, k) {
        const f = api.feet(E.to, new V()), { a, n } = ax(), last = k === 2;
        const base = f.clone().addScaledVector(a, [-0.9, 0.7, 0][k] * E.dir).addScaledVector(n, [0.5, -0.4, 0.15][k]).setY(api.floor);
        const dir = api.chest(E.to, tB).sub(base).normalize().lerp(UP, last ? 0.3 : 0.55).normalize();
        E.spikes.push({ base, dir, t: 0, len: last ? 4.2 : 2.6, r: last ? 0.5 : 0.32 });
        for (let i = 0; i < 8; i++) box(base, tC.set(rnd(-3, 3), rnd(3, 7), rnd(-3, 3)), rnd(0.1, 0.2), i % 2 ? DATA : DATA_HI, rnd(0.8, 1.4), { k: 0.9 });
        api.smoke(base, 4, 1.6, { size: 1.4, life: 1, op: 0.35 });
        sell(E, E.spec.power[k], { sound: last ? 'sdSpikeBig' : 'sdSpike', frame: last ? 'invert' : 'white', noFrame: !last });
        api.hurt(E.to, last ? 'launch' : 'jolt', { k: last ? 1.2 : 0.8, side: k ? 1 : -1 });
      },
      draw(E, dt) {
        const W = E.spec.wind, h0 = E.spec.hits[0];
        // the run along the floor from the caster's feet to the target's, glyphs kicked up behind it
        if (E.t > W && E.t < h0 + 0.1) {
          const u = clamp((E.t - W) / (h0 - W), 0, 1), a0 = api.feet(E.from, tB).setY(api.floor + 0.06), b0 = api.feet(E.to, tC).setY(api.floor + 0.06);
          tD.lerpVectors(a0, b0, ease(u)); tE.lerpVectors(a0, b0, Math.max(0, ease(u) - 0.35));
          strip(tE, tD, 0.5, DATA, 0.5); strip(tE, tD, 0.14, DATA_HI, 1.2);
          quad(tD, 1.4, DATA, 0.9, T.glow); quad(tD, 1.6, DATA_HI, 0.8, T.star, E.t * 9);
          if (Math.random() < dt * 40) spark(tD, tF.set(rnd(-1, 1), rnd(2, 5), rnd(-1, 1)), DATA, 0.18, 0.5, T.pixel, { grav: 8, spin: 6 });
        }
        for (const s of E.spikes) {
          s.t += dt;
          const g = backOut(s.t / 0.09), out = s.t > 0.9 ? clamp((s.t - 0.9) / 0.35, 0, 1) : 0;
          if (out >= 1) continue;
          const L = s.len * g * (1 - out * 0.9);
          crystal(s.base, s.dir, L, s.r * (1 - out * 0.5), DATA, 1);
          for (const [dx, dz, f] of [[0.35, 0.2, 0.55], [-0.3, 0.25, 0.45], [0.05, -0.35, 0.5]]) crystal(tB.copy(s.base).add(tC.set(dx, 0, dz)), tD.copy(s.dir).add(tE.set(dx, 0, dz)).normalize(), L * f, s.r * 0.55, DATA, 0.85);
          strip(s.base, tB.copy(s.base).addScaledVector(s.dir, L), s.r * 0.6, DATA_HI, 0.5 * (1 - out));
          if (s.t < 0.15) { quad(s.base, 3, DATA, 1 - s.t / 0.15, T.glow); circle(tB.copy(s.base).setY(api.floor + 0.05), UP, 0.5 + s.t * 14, 0.1, DATA, 1.4 * (1 - s.t / 0.15), 32); }
        }
      },
    };

    // the packet storm: glowing packets fan out from the caster, circle the target, then dive in one after another
    const PKT = C('#28e0ff'), PKT_HI = C('#e6fdff');
    SP['packet-storm'] = {
      start(E) { E.pk = Array.from({ length: 16 }, (_, i) => ({ a: i / 16 * Math.PI * 2, y: rnd(-1, 1.6), r: rnd(2.3, 3.2), p: new V(), prev: new V(), done: false, dive: -1, from: new V() })); },
      hit(E, k) {
        const p = E.pk[k]; if (!p) return;
        p.done = true;
        const c = api.chest(E.to, tA).add(tB.set(rnd(-0.5, 0.5), rnd(-0.5, 0.5), 0.3));
        flash(c, PKT, 1.4, 0.1); quad(c, 1.6, PKT_HI, 1, T.star, rnd(0, 1));
        burst(c, 6, 6, PKT_HI, 0.12, 0.35, T.pixel, { mix: PKT, drag: 2, spin: 6 });
        if (k === 15) { sell(E, 0.85, { sound: 'sdPacketBig', frame: 'white' }); api.hurt(E.to, 'spinout', { k: 1.2 }); }
        else { if (k % 3 === 0) api.hurt(E.to, 'jolt', { k: 0.5, side: k % 2 ? 1 : -1 }); api.juice.stop(25); api.juice.shake(0.08); api.sfx('sdPacket', 0.5, E.to); }
      },
      draw(E, dt) {
        const W = E.spec.wind, c = api.chest(E.to, tA), src = api.muzzle(E.from, tB);
        if (E.t < W) return;
        for (let i = 0; i < E.pk.length; i++) {
          const p = E.pk[i]; if (p.done) continue;
          p.prev.copy(p.p);
          const dive = E.spec.hits[i] - 0.09;
          tC.set(c.x + Math.cos(p.a + E.t * 3.4) * p.r, c.y + p.y + Math.sin(E.t * 5 + p.a) * 0.3, c.z + Math.sin(p.a + E.t * 3.4) * p.r * 0.6);
          if (E.t >= dive) { if (p.dive < 0) { p.dive = E.t; p.from.copy(p.p); } p.p.lerpVectors(p.from, c, easeIn((E.t - p.dive) / 0.09)); }
          else { const u = clamp((E.t - W - i * 0.012) / 0.4, 0, 1); p.p.lerpVectors(src, tC, ease(u)); p.p.y += Math.sin(u * Math.PI) * 1.5; }
          quad(p.p, 0.34, i % 4 ? PKT : PKT_HI, 1.5, T.pixel, E.t * 5 + i);
          quad(p.p, 0.9, PKT, 0.7, T.glow);
          if (p.prev.lengthSq()) strip(p.prev, p.p, 0.12, PKT, 0.9);
        }
      },
    };

    // the neon nova: a comet into the target, a star that pulls everything in, then the blast
    const NOVA = C('#ff3fcf'), NOVA_HI = C('#ffd6f6');
    SP['neon-nova'] = {
      start(E) {},
      hit(E) {
        const c = api.chest(E.to, tA);
        E.boom = E.t; E.at = c.clone();
        burst(c, 120, 18, NOVA, 0.2, 0.9, T.star, { mix: NOVA_HI, drag: 1.8, spin: 4 });
        burst(c, 40, 8, NOVA_HI, 0.1, 1.6, T.glow, { drag: 1.4, grav: 1 });
        flash(c, NOVA_HI, 9, 0.22); starAt(c, NOVA, 12, 0.3);
        api.smoke(c, 8, 2.5, { size: 2.2, life: 1.4, op: 0.35, col: '#3a1030' });
        sell(E, 1, { sound: 'sdNova', frame: 'invert' });
        api.hurt(E.to, 'launch', { k: 1.25 });
      },
      draw(E, dt) {
        const W = E.spec.wind, h = E.spec.hits[0], c = api.chest(E.to, tA);
        if (E.t > W && E.t < W + 0.25) {
          const u = (E.t - W) / 0.25, src = api.muzzle(E.from, tB);
          tC.lerpVectors(src, c, easeIn(u)); tC.y += Math.sin(u * Math.PI) * 1.2;
          tE.lerpVectors(src, c, Math.max(0, easeIn(u) - 0.3)); strip(tE, tC, 0.5, NOVA, 0.6); strip(tE, tC, 0.14, NOVA_HI, 1.2);
          quad(tC, 1.6, NOVA, 1, T.glow); quad(tC, 1.8, WHITE, 0.9, T.star, E.t * 6);
        }
        // the star: streaks pulled in from all round, a ring closing on it, its core swelling
        if (E.t > W + 0.25 && E.t < h) {
          const g = (E.t - W - 0.25) / (h - W - 0.25);
          tD.subVectors(camera.position, c).normalize();
          circle(c, tD, 4.2 - 3.4 * g, 0.1, NOVA, 1.4 * g, 48, E.t * 3);
          circle(c, tD, 3 - 2.4 * g, 0.04, NOVA_HI, 1.2 * g, 48, -E.t * 4);
          quad(c, 1 + 2 * g, NOVA, 1, T.glow); quad(c, 0.6 + 1.6 * g, WHITE, 0.9, T.star, E.t * 2);
          for (let k2 = 0; k2 < (reduce ? 3 : 8); k2++) { const s = E.seed[k2], ph = (E.t * 2.6 + s.o) % 1; tE.copy(c).addScaledVector(s.d, 5 * (1 - ph) + 0.4); tF.copy(c).addScaledVector(s.d, 3.4 * (1 - ph) + 0.3); strip(tE, tF, 0.06, k2 % 2 ? NOVA_HI : NOVA, 1.3 * Math.sin(ph * Math.PI)); }
        }
        // the blast: rings thrown out at three tilts, radial streaks in the first instant
        if (E.boom !== undefined) {
          const u = (E.t - E.boom) / 0.6;
          if (u < 1) {
            tD.subVectors(camera.position, E.at).normalize();
            circle(E.at, tD, 0.5 + ease(u) * 7, 0.3 * (1 - u), NOVA, 1.6 * (1 - u), 56, u);
            circle(E.at, tE.set(0.3, 1, 0.2).normalize(), 0.5 + ease(u) * 8, 0.16 * (1 - u), NOVA_HI, 1.2 * (1 - u), 56, -u);
            circle(E.at, tE.set(-0.5, 0.4, 0.6).normalize(), 0.5 + ease(u) * 6, 0.12 * (1 - u), NOVA, 1.2 * (1 - u), 56, u * 2);
            if (u < 0.3) for (let i = 0; i < 18; i++) { const s = E.seed[i % E.seed.length]; tE.copy(E.at).addScaledVector(s.d, 1 + u * 22); tF.copy(E.at).addScaledVector(s.d, 2.6 + u * 32); strip(tE, tF, 0.12, i % 2 ? NOVA_HI : NOVA, 1.4 * (1 - u / 0.3)); }
          }
        }
      },
    };

    // the system purge: a wall of green scan light runs across the floor and through the target
    const PURGE = C('#a8ff3c'), PURGE_HI = C('#f0ffd9');
    SP['system-purge'] = {
      start(E) {},
      hit(E) {
        const c = api.chest(E.to, tA);
        burst(c, 40, 8, PURGE, 0.36, 0.8, T.hex, { mix: PURGE_HI, drag: 2, spin: 2 });
        burst(c, 20, 6, PURGE_HI, 0.12, 1.3, T.pixel, { drag: 1.2, grav: 2, spin: 6 });
        sell(E, E.spec.power[0], { sound: 'sdPurge', frame: 'white' });
        api.hurt(E.to, 'knock', { k: 1.2 });
      },
      draw(E, dt) {
        const W = E.spec.wind, h = E.spec.hits[0];
        if (E.t < W) return;
        const u = (E.t - W) / (h - W), k = u < 1 ? 1 : clamp(1 - (u - 1) / 0.6, 0, 1);
        if (k <= 0) return;
        const a0 = api.feet(E.from, tB), b0 = api.feet(E.to, tC), { n } = ax();
        tD.lerpVectors(a0, b0, Math.min(1.6, ease(Math.min(1, u)) + Math.max(0, u - 1) * 0.6)).setY(api.floor);
        const H = 5.2, half = 3.2;
        // the wall: a faint sheet, a bright top and base, vertical scan bars and the grid it leaves on the floor
        for (let i = 0; i <= 8; i++) { const y = api.floor + 0.05 + i / 8 * H; tE.copy(tD).setY(y).addScaledVector(n, -half); tF.copy(tD).setY(y).addScaledVector(n, half); strip(tE, tF, i === 0 || i === 8 ? 0.14 : 0.04, i === 0 || i === 8 ? PURGE_HI : PURGE, (i === 0 || i === 8 ? 1.4 : 0.55) * k); }
        for (let i = -4; i <= 4; i++) { tE.copy(tD).setY(api.floor).addScaledVector(n, i / 4 * half); tF.copy(tE).setY(api.floor + H); strip(tE, tF, 0.05, PURGE, 0.5 * k); }
        quad(tE.copy(tD).setY(api.floor + H / 2), 7, PURGE, 0.18 * k, T.glow, 0, 9);
        for (let i = -3; i <= 3; i++) { tE.copy(a0).setY(api.floor + 0.04).addScaledVector(n, i * 0.9); tF.copy(tD).setY(api.floor + 0.04).addScaledVector(n, i * 0.9); strip(tE, tF, 0.04, PURGE, 0.5 * k); }
        if (Math.random() < dt * 50) spark(tE.copy(tD).setY(api.floor + rnd(0, H)).addScaledVector(n, rnd(-half, half)), tF.set(rnd(-0.5, 0.5), rnd(1, 3), 0), Math.random() < 0.3 ? PURGE_HI : PURGE, 0.2, 0.6, T.hex, { drag: 1, spin: 2 });
      },
    };

    // the root access: a key flies in, three lock rings close round the target and clamp, a pillar from the sky
    const ROOT = C('#ffb43c'), ROOT_HI = C('#fff0d0');
    SP['root-access'] = {
      start(E) {},
      hit(E) {
        const c = api.chest(E.to, tA);
        E.lock = E.t;
        burst(c, 50, 10, ROOT, 0.22, 0.8, T.shard, { mix: ROOT_HI, drag: 2, spin: 8 });
        for (let i = 0; i < 10; i++) box(c, tB.set(rnd(-4, 4), rnd(2, 7), rnd(-2, 4)), rnd(0.1, 0.2), ROOT, rnd(1, 1.8), { k: 1 });
        sell(E, E.spec.power[0], { sound: 'sdRoot', frame: 'white' });
        api.hurt(E.to, 'crumple', { k: 1.1 });
      },
      draw(E, dt) {
        const W = E.spec.wind, h = E.spec.hits[0], c = api.chest(E.to, tA);
        if (E.t > W && E.t < W + 0.25) {
          const u = (E.t - W) / 0.25, src = api.muzzle(E.from, tB);
          tC.lerpVectors(src, c, easeIn(u)); tC.y += Math.sin(u * Math.PI) * 1;
          tE.lerpVectors(src, c, Math.max(0, easeIn(u) - 0.3)); strip(tE, tC, 0.4, ROOT, 0.6); strip(tE, tC, 0.1, ROOT_HI, 1.2);
          quad(tC, 1.5, ROOT, 1, T.glow); quad(tC, 1.6, ROOT_HI, 0.9, T.star, E.t * 7);
        }
        // the lock: three rings at different tilts closing to clamp on the body, ticking round
        if (E.t > W + 0.2) {
          const g = ease((E.t - W - 0.2) / (h - W - 0.2)), k = E.lock !== undefined ? clamp(1 - (E.t - E.lock - 0.5) / 0.3, 0, 1) : 1;
          if (k > 0) for (const [nx, ny, nz, i] of [[0, 1, 0, 0], [1, 0.3, 0.4, 1], [-0.6, 0.4, 0.7, 2]]) {
            tD.set(nx, ny, nz).normalize();
            const r = 3.6 - 2.1 * g;
            circle(c, tD, r, 0.11, ROOT, 1.3 * k, 40, E.t * (i % 2 ? 3 : -3), 0.8);
            circle(c, tD, r * 1.08, 0.03, ROOT_HI, 1 * k, 40, -E.t * 2);
          }
        }
        // the pillar: a shaft of light from the sky through the target, thick on the clamp and narrowing
        if (E.lock !== undefined) {
          const u = (E.t - E.lock) / 0.55;
          if (u < 1) { tB.copy(c).setY(14); tC.copy(c).setY(api.floor); const w = 1.6 * (1 - u) + 0.2; strip(tB, tC, w * 2.2, ROOT, 0.35 * (1 - u)); strip(tB, tC, w, ROOT, 0.9 * (1 - u)); strip(tB, tC, w * 0.3, WHITE, 1.3 * (1 - u)); }
        }
      },
    };

    // ---------- the cast ----------
    // Gid, 1 Dec 2026: duels get the specials' new looks. The spells rebuilt for the boss modes are drawn by
    // Combat.FX (combat/fx3d.js) at the bots' size through api.fx(id, from, hits ms); Showdown keeps its own wind-up,
    // its timing, its camera and the juice of each hit. The target's reactions land the damage shares (duel3d.js
    // spellHit). Void sphere, kernel panic and root access are still drawn here until their tier is rebuilt.
    const NEW_LOOK = new Set(['data-spike', 'glitch-blade', 'cryo-lock', 'electro-storm', 'packet-storm', 'neon-nova', 'system-purge']);
    function castNew(id, from, spec, o) {
      const E = { id, spec: { wind: spec.wind, hits: [], len: spec.len }, sp: { start() {}, hit() {}, draw() {} }, from, to: 1 - from, dir: api.side(from), col: C(COL[id]), od: !!o.od, t: 0, k: 0, due: [], released: false,
        seed: Array.from({ length: 12 }, () => ({ d: new V(rnd(-1, 1), rnd(-1, 1), rnd(-0.6, 1)).normalize(), o: Math.random() })) };
      E.due.push({ at: spec.wind, fn: () => api.fx(id, from, spec.hits.map(h => Math.max(0, Math.round((h - spec.wind) * 1000)))) });
      spec.hits.forEach((h, k) => E.due.push({ at: h + 0.01, fn: () => {
        if (reduce) return;
        const p = spec.power ? spec.power[k] : 0.15;
        if (p >= 0.25) api.juice.stop(40 + 80 * p);
        api.juice.shake(0.1 + 0.45 * p); api.juice.punch(0.15 + 0.6 * p); api.juice.light(1.5 + 3 * p);
        if (p >= 0.9) api.juice.frame(k % 2 ? 'invert' : 'white');
      } }));
      live.push(E);
      api.sfx('sdWind', 0.9, from);
      if (E.od) api.sfx('odTier', 1, from);
      return { hits: spec.hits.slice(), wind: spec.wind, len: spec.len, cam: spec.cam, share: spec.share };
    }
    function cast(id, from, o = {}) {
      const spec = SPEC[id], sp = SP[id];
      if (!spec || !sp) return null;
      if (NEW_LOOK.has(id) && api.fx) return castNew(id, from, spec, o);
      const E = { id, spec, sp, from, to: 1 - from, dir: api.side(from), col: C(COL[id]), od: !!o.od, t: 0, k: 0, due: [], released: false,
        seed: Array.from({ length: 12 }, () => ({ d: new V(rnd(-1, 1), rnd(-1, 1), rnd(-0.6, 1)).normalize(), o: Math.random() })) };
      sp.start(E);
      live.push(E);
      api.sfx('sdWind', 0.9, from);
      if (E.od) api.sfx('odTier', 1, from);
      return { hits: spec.hits.slice(), wind: spec.wind, len: spec.len, cam: spec.cam, share: spec.share };
    }
    // a wind-up on its own, for a fizzle: it starts like a real spell, then breaks
    function charge(from, col, len = 0.42) {
      const E = { id: 'charge', spec: { wind: len, hits: [], len: len + 0.2 }, sp: { start() {}, hit() {}, draw() {} }, from, to: 1 - from, dir: api.side(from), col: col.clone(), t: 0, k: 0, due: [], released: true,
        seed: Array.from({ length: 12 }, () => ({ d: new V(rnd(-1, 1), rnd(-1, 1), rnd(-0.6, 1)).normalize(), o: Math.random() })) };
      live.push(E);
      return E;
    }
    // the charge breaking: cracks run through the orb, red sparks spray, a pop of grey smoke
    function crack(from, col) {
      const m = api.muzzle(from, new V());
      flash(m, RED, 2.4, 0.14); flash(m, col, 2, 0.1);
      burst(m, 26, 6, RED, 0.16, 0.5, T.shard, { mix: col, drag: 2.5, grav: 6, spin: 10 });
      burst(m, 10, 3, col, 0.2, 0.6, T.pixel, { grav: 5, spin: 8 });
      for (let i = 0; i < 6; i++) box(m, tB.set(rnd(-2, 2), rnd(1, 4), rnd(-2, 2)), rnd(0.06, 0.14), i % 2 ? RED : col, rnd(0.6, 1), { k: 0.8 });
      api.smoke(m, 5, 1, { size: 1.1, life: 0.9, op: 0.4 });
      cracks.push({ at: m, t: 0, col: col.clone() });
    }
    const cracks = [];
    // a fizzle's way out, with some style: speed lines streaking past a bot that slips it, or the flash of a parry
    const whooshes = [];
    function dodge(i, side) { whooshes.push({ i, side, t: 0, at: api.chest(i, new V()) }); api.sfx('dodge', 0.8, i); }
    function parry(i, at, col) {
      flash(at, col, 2.6, 0.16); starAt(at, WHITE, 3.2, 0.14);
      burst(at, 30, 9, col, 0.16, 0.5, T.shard, { mix: WHITE, drag: 2.5, grav: 5, spin: 8 });
      airRing(at, tB.copy(ax().a).multiplyScalar(api.side(i)), col, 0.3, 2.4, 0.3, 0.1);
      groundRing(i, col, 2.6, 0.4, 0.1);
      if (!reduce) { api.juice.frame('white'); api.juice.stop(70); api.juice.shake(0.3); api.juice.punch(0.5); }
    }

    function update(dt) {
      nS = 0; nQ = 0; nC = 0; nP = 0;
      for (let i = live.length - 1; i >= 0; i--) {
        const E = live[i];
        E.t += dt;
        for (let k = 0; k < E.due.length; k++) if (E.due[k].at <= E.t) { const d = E.due.splice(k--, 1)[0]; try { d.fn(); } catch (err) { console.error(err); } }
        while (E.k < E.spec.hits.length && E.t >= E.spec.hits[E.k]) {
          const k = E.k++;
          try { E.sp.hit(E, k); } catch (err) { console.error('spell hit', err); }
          api.land(E.to);
        }
        try { windUp(E, dt); E.sp.draw(E, dt); } catch (err) { console.error('spell draw', err); }
        if (E.t > E.spec.len && !E.due.length) { if (E.sp.end) E.sp.end(E); live.splice(i, 1); }
      }
      for (let i = whooshes.length - 1; i >= 0; i--) {
        const w = whooshes[i]; w.t += dt; if (w.t > 0.35) { whooshes.splice(i, 1); continue; }
        const k = 1 - w.t / 0.35, c = api.chest(w.i, tB), { a, n } = ax();
        for (let j = 0; j < 7; j++) {
          const y = (j / 6 - 0.5) * 2.2, off = (j % 2 ? 0.4 : -0.2) + w.t * 6;
          tC.copy(c).add(tD.set(0, y, 0)).addScaledVector(n, -w.side * (0.6 + off * 0.3)).addScaledVector(a, -api.side(w.i) * (1.2 + j % 3 * 0.4));
          tE.copy(tC).addScaledVector(a, api.side(w.i) * (2.6 + j % 2));
          strip(tC, tE, 0.05 + 0.03 * (j % 2), WHITE, 0.8 * k);
        }
        // the ghost it leaves behind where it stood
        quad(w.at, 2.4, WHITE, 0.25 * k, T.glow);
        circle(w.at, tD.subVectors(camera.position, w.at).normalize(), 1.2 + w.t * 2, 0.04, WHITE, 0.7 * k, 32);
      }
      for (let i = cracks.length - 1; i >= 0; i--) {
        const K = cracks[i]; K.t += dt; if (K.t > 0.3) { cracks.splice(i, 1); continue; }
        const k = 1 - K.t / 0.3;
        for (let j = 0; j < 5; j++) { tB.set(Math.cos(j * 1.26), Math.sin(j * 1.26), 0.3).normalize(); jag(K.at, tC.copy(K.at).addScaledVector(tB, 0.9 + K.t * 3), 4, 0.3, pb); poly(pb, 5, 0.04, j % 2 ? RED : WHITE, 1.4 * k); }
      }
      // flashes, stars and rings
      for (let i = flashes.length - 1; i >= 0; i--) {
        const f = flashes[i]; f.t += dt; const u = f.t / f.life;
        if (u >= 1) { flashes.splice(i, 1); continue; }
        quad(f.p, f.size * (0.7 + 0.5 * ease(u)), f.col, (1 - u) * (1 - u) * 1.3, f.cell, f.rot);
      }
      for (let i = rings.length - 1; i >= 0; i--) {
        const R = rings[i]; R.t += dt; const u = R.t / R.life;
        if (u >= 1) { rings.splice(i, 1); continue; }
        const r = (R.r0 || 0.3) + (R.r - (R.r0 || 0.3)) * ease(u);
        circle(R.p, R.nrm, r, R.w * (1 - u * 0.6), R.col, 1.5 * (1 - u), 56, u);
        if (u < 0.5) circle(R.p, R.nrm, r * 0.86, R.w * 0.35, WHITE, 1.2 * (1 - u * 2), 56, -u);
      }
      // particles
      for (let i = 0; i < PN; i++) {
        if (pL[i] <= 0) continue;
        pL[i] -= dt; if (pL[i] <= 0) continue;
        const j = i * 3, d = Math.max(0, 1 - pD[i] * dt);
        pV[j] *= d; pV[j + 1] = pV[j + 1] * d - pG[i] * dt; pV[j + 2] *= d;
        pP[j] += pV[j] * dt; pP[j + 1] += pV[j + 1] * dt; pP[j + 2] += pV[j + 2] * dt;
        if (pP[j + 1] < api.floor + 0.05) { pP[j + 1] = api.floor + 0.05; pV[j + 1] *= -0.3; }
        pR[i] += pW[i] * dt;
        const u = pL[i] / pM[i], f = u > 0.7 ? 1 : u / 0.7;
        if (nQ >= QN) continue;
        qPos[nQ * 3] = pP[j]; qPos[nQ * 3 + 1] = pP[j + 1]; qPos[nQ * 3 + 2] = pP[j + 2];
        qCol[nQ * 3] = pC[j] * f * 1.15; qCol[nQ * 3 + 1] = pC[j + 1] * f * 1.15; qCol[nQ * 3 + 2] = pC[j + 2] * f * 1.15;
        const s = pS[i] * (pGrow[i] ? 1 + (1 - u) * pGrow[i] : 0.5 + 0.5 * u);
        qSz[nQ * 2] = s; qSz[nQ * 2 + 1] = s; qRot[nQ] = pR[i]; qCell[nQ] = pCell[i]; nQ++;
      }
      // boxes
      let nB = 0;
      for (const b of bx) {
        if (b.life <= 0) continue;
        b.life -= dt; if (b.life <= 0) continue;
        b.v.y -= b.grav * dt; b.p.addScaledVector(b.v, dt);
        if (b.p.y < api.floor + b.s * 0.5) { b.p.y = api.floor + b.s * 0.5; b.v.y = Math.abs(b.v.y) * b.bounce; b.v.x *= 0.7; b.v.z *= 0.7; b.w.multiplyScalar(0.6); }
        b.r.addScaledVector(b.w, dt);
        const u = b.life / b.max, s = b.s * Math.min(1, u * 4);
        _q.setFromEuler(_e.set(b.r.x, b.r.y, b.r.z));
        _m.compose(b.p, _q, _sc.set(s, s, s * b.stretch));
        boxes.setMatrixAt(nB, _m); boxes.setColorAt(nB, _c.copy(b.col).multiplyScalar(b.k * (0.4 + 0.6 * u))); nB++;
      }
      boxes.count = nB; if (nB || boxes.userData.n) { boxes.instanceMatrix.needsUpdate = true; boxes.instanceColor.needsUpdate = true; } boxes.userData.n = nB;
      // blue-screen shards
      for (const s of shards) {
        if (s.life <= 0) continue;
        s.life -= dt; if (s.life <= 0) continue;
        s.v.y -= 9 * dt; s.p.addScaledVector(s.v, dt); s.r.addScaledVector(s.w, dt);
        if (s.p.y < api.floor + 0.05) { s.p.y = api.floor + 0.05; s.v.multiplyScalar(0.4); s.v.y = Math.abs(s.v.y); }
        if (nP >= PAN) continue;
        _q.setFromEuler(_e.set(s.r.x, s.r.y, s.r.z));
        const sc = s.s * Math.min(1, s.life / s.max * 3);
        _m.compose(s.p, _q, _sc.set(sc, sc, sc));
        pans.setMatrixAt(nP, _m); pans.setColorAt(nP, _c.setRGB(1, 1, 1)); nP++;
      }
      strips.count = nS; if (nS || strips.userData.n) { strips.instanceMatrix.needsUpdate = true; strips.instanceColor.needsUpdate = true; } strips.userData.n = nS;
      crys.count = nC; if (nC || crys.userData.n) { crys.instanceMatrix.needsUpdate = true; crys.instanceColor.needsUpdate = true; } crys.userData.n = nC;
      pans.count = nP; if (nP || pans.userData.n) { pans.instanceMatrix.needsUpdate = true; pans.instanceColor.needsUpdate = true; } pans.userData.n = nP;
      qGeo.instanceCount = nQ;
      if (nQ) for (const k of ['aPos', 'aCol', 'aSz', 'aRot', 'aCell']) qGeo.attributes[k].needsUpdate = true;
    }

    function clear() {
      for (const E of live) if (E.sp.end) E.sp.end(E);
      live.length = 0; flashes.length = 0; rings.length = 0; cracks.length = 0; whooshes.length = 0;
      pL.fill(0); bx.forEach(b => { b.life = 0; }); shards.forEach(s => { s.life = 0; });
      holeCore.visible = false; disk.visible = false;
      update(0);
    }
    function dispose() { clear(); scene.remove(root); keep.forEach(x => { try { x.dispose(); } catch (e) {} }); }
    // every pooled mesh drawn once with something in it, so the first spell doesn't compile a shader mid-fight
    function warm() {
      const at = api.chest(1, new V());
      strip(at, tB.copy(at).add(tC.set(1, 1, 0)), 0.2, WHITE); quad(at, 1, WHITE); crystal(at, UP, 1, 0.2, WHITE); panel(at, camera.position, 1, WHITE);
      box(at, tC.set(0, 0, 0), 0.2, WHITE, 0.05); holeCore.visible = disk.visible = true; holeCore.position.copy(at); disk.position.copy(at);
      strips.count = nS; qGeo.instanceCount = nQ; crys.count = nC; pans.count = nP;
      for (const m of [strips, crys, pans]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
      for (const k of ['aPos', 'aCol', 'aSz', 'aRot', 'aCell']) qGeo.attributes[k].needsUpdate = true;
    }
    function info() { return { live: live.map(E => E.id + ':' + E.t.toFixed(2)), strips: nS, quads: nQ, crystals: nC, panels: nP, boxes: boxes.count }; }
    return { cast, charge, crack, dodge, parry, update, clear, dispose, warm, info, SPEC, COL, NEW_LOOK, busy: () => live.length > 0 };
  }
  return { create, SPEC, COL };
})();
