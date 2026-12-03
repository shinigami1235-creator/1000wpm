// Combat effects in three.js: the basic attack for each combo tier and one effect
// per spell. A mode with a three.js scene creates one and calls update every frame.
//
//   const fx = Combat.FX.create(THREE, scene, camera, {
//     glowTex,                 optional soft round texture for flares
//     pixelHeight: () => px,   the canvas height in pixels, for particle sizes
//     calm, reduce,            fewer flashes, less movement
//     juice: { shake(k), stop(ms), glitch(k, secs), dim(k, secs), tint(hex, k), wave(worldPos, k), canFlash() },
//   });
//   fx.shot(tier, from, to(out), onLand, { color })        a basic attack; to() is read every frame so it follows a moving target
//   fx.cast(spellId, { caster, target, hits, effect })      hits come from engine.cast() so the effect lands with the damage
//   fx.fizzle(spellId, { caster, target, how })             a spell lost to a typo: it still flies and the target blocks or dodges it
//                                                            (how: 'shield' | 'swat' | 'dodge', or left out to take turns); see "fizzles"
//   fx.aura(name, on, { caster, target })                    'ward' | 'hyper' | 'split' | 'root' while a status lasts
//   fx.event('ward' | 'guard', { caster })                   safe mode used up, a quantum split copy lost
//   fx.charge(at, level, tier)                               the charge orb: words feed it, level 0..1; level 0 hides it
//   fx.feed(from, at, kb)                                    a typed word's spark flying into the orb
//   fx.release(tier, power, from, to(out), onLand, kb)       the orb winds up and fires one attack sized by power 0..1
//   kb (also opt.kb on shot): the shooter's keyboard, any id in KbShots (js/app/kb-shots.js); see "keyboard signatures"
//   fx.update(dt)  fx.clear()  fx.dispose()  fx.info()
//
// caster and target are small adapters, so the same effect can hit a boss or another player:
//   caster: { pos(out) }   where the spell starts
//   target: { pos(out) centre, top(out) highest point, base(out) floor under it, size (about 6 for the world boss, 1 for a player),
//             react(kind, power, extra) }   kinds: flinch, stagger, break, stun, freeze, pull, flash,
//             block (extra { at, how: 'shield' | 'swat', side }) and dodge (extra { side: -1 | 1 }) for a fizzle
// Everything is pooled: one instanced mesh of glowing boxes for lines and shapes, one
// point cloud for particles and glyphs, 24 flares and three shells.
window.Combat = window.Combat || {};
Combat.FX = (() => {
  function create(THREE, scene, camera, o = {}) {
    const V = THREE.Vector3;
    const J = o.juice || {};
    const calm = !!o.calm, reduce = !!o.reduce;
    const juice = (k, ...a) => { try { if (J[k]) J[k](...a); } catch (e) {} };
    const canFlash = () => (J.canFlash ? J.canFlash() : true);
    const rnd = (a, b) => a + Math.random() * (b - a);
    const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
    const ease = x => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
    const easeIn = x => Math.pow(clamp(x, 0, 1), 2);
    const C = (hex, k = 1) => new THREE.Color(hex).multiplyScalar(k);
    const keep = [];
    const own = x => (keep.push(x), x);
    const root = new THREE.Group();
    scene.add(root);

    const WHITE = C('#ffffff'), GREEN = C(Theme.hex('accent')), CYAN = C('#3ee6ff');

    // ---------- lines and shapes: instanced glowing boxes, rebuilt every frame ----------
    const SEG = 1600;
    const segMat = own(new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }));
    // a line that passes right by the lens fades out there, so a cutaway close to a spell never goes white (4 Dec 2026)
    segMat.onBeforeCompile = sh => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vNear;').replace('#include <project_vertex>', '#include <project_vertex>\n  vNear = smoothstep(1.0, 3.2, -mvPosition.z);');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vNear;').replace('#include <dithering_fragment>', '#include <dithering_fragment>\n  gl_FragColor.rgb *= vNear;');
    };
    const segs = new THREE.InstancedMesh(own(new THREE.BoxGeometry(1, 1, 1)), segMat, SEG);
    segs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    segs.setColorAt(0, new THREE.Color());
    segs.frustumCulled = false; segs.count = 0; segs.renderOrder = 5;
    root.add(segs);
    let nSeg = 0;
    const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new V(), _s = new V(), _d = new V(), _c = new THREE.Color(), Z = new V(0, 0, 1), UP = new V(0, 1, 0);
    function seg(a, b, w, col, k = 1, h = w) {
      if (k < 0.4 && w > 0.3) k *= HAZE_K;   // a wide faint glow under a line: half as much haze
      if (nSeg >= SEG || k <= 0.003) return;
      _d.subVectors(b, a);
      const len = _d.length();
      if (len < 1e-4) return;
      _q.setFromUnitVectors(Z, _d.divideScalar(len));
      _p.addVectors(a, b).multiplyScalar(0.5);
      _s.set(w, h, len);
      _m.compose(_p, _q, _s);
      segs.setMatrixAt(nSeg, _m);
      _c.copy(col).multiplyScalar(k);
      segs.setColorAt(nSeg, _c);
      nSeg++;
    }
    // a flat panel facing `facing` (a point it looks at)
    const _o = new THREE.Object3D();
    function panel(at, facing, w, h, col, k = 1) {
      if (nSeg >= SEG || k <= 0.003) return;
      _o.position.copy(at); _o.lookAt(facing); _o.scale.set(w, h, 0.05); _o.updateMatrix();
      segs.setMatrixAt(nSeg, _o.matrix);
      _c.copy(col).multiplyScalar(k);
      segs.setColorAt(nSeg, _c);
      nSeg++;
    }
    function line(pts, w, col, k = 1, taper = 0) {
      for (let i = 0; i < pts.length - 1; i++) seg(pts[i], pts[i + 1], w * (1 - taper * i / pts.length), col, k);
    }
    // a ring of n segments around `c` in the plane with normal `nrm`
    const _u = new V(), _v = new V(), _a = new V(), _b = new V();
    function circle(c, nrm, r, w, col, k = 1, n = 28, rot = 0, arc = 1) {
      _u.copy(Math.abs(nrm.y) > 0.9 ? Z : UP).cross(nrm).normalize();
      _v.copy(nrm).cross(_u).normalize();
      const steps = Math.max(3, Math.round(n * arc));
      for (let i = 0; i < steps; i++) {
        const t0 = rot + (i / n) * Math.PI * 2, t1 = rot + ((i + 1) / n) * Math.PI * 2;
        _a.copy(c).addScaledVector(_u, Math.cos(t0) * r).addScaledVector(_v, Math.sin(t0) * r);
        _b.copy(c).addScaledVector(_u, Math.cos(t1) * r).addScaledVector(_v, Math.sin(t1) * r);
        seg(_a, _b, w, col, k);
      }
    }
    // jagged points from a to b, the way lightning bends: big swings in the middle, small at the ends
    function jag(a, b, n, sway, out) {
      _d.subVectors(b, a);
      const len = _d.length();
      _u.copy(Math.abs(_d.y / len) > 0.9 ? Z : UP).cross(_d).normalize();
      _v.copy(_d).cross(_u).normalize();
      for (let i = 0; i <= n; i++) {
        const t = i / n, s = Math.sin(t * Math.PI) * sway * len * (i && i < n ? 1 : 0);
        (out[i] ||= new V()).copy(a).addScaledVector(_d, t).addScaledVector(_u, rnd(-1, 1) * s).addScaledVector(_v, rnd(-1, 1) * s * 0.6);
      }
      out.length = n + 1;
      return out;
    }

    // ---------- particles and glyphs ----------
    const atlas = document.createElement('canvas'); atlas.width = 256; atlas.height = 256;
    {
      const g = atlas.getContext('2d');
      const cell = (i, draw) => { g.save(); g.translate((i % 4) * 64 + 32, Math.floor(i / 4) * 64 + 32); draw(); g.restore(); };
      cell(0, () => { const r = g.createRadialGradient(0, 0, 0, 0, 0, 30); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.35, 'rgba(255,255,255,.55)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(-32, -32, 64, 64); });
      const glyph = ch => () => { g.fillStyle = '#fff'; g.shadowColor = '#fff'; g.shadowBlur = 8; g.font = 'bold 46px monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(ch, 0, 3); };
      cell(1, glyph('0')); cell(2, glyph('1'));
      cell(3, () => { g.strokeStyle = '#fff'; g.lineWidth = 6; g.shadowColor = '#fff'; g.shadowBlur = 6; g.strokeRect(-17, -17, 34, 34); g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(-11, -11, 22, 22); });
      cell(4, glyph('#')); cell(5, glyph('{'));
      cell(6, () => { g.fillStyle = '#fff'; g.shadowColor = '#fff'; g.shadowBlur = 10; g.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, r = i % 2 ? 5 : 28; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.fill(); });
      cell(7, () => { g.strokeStyle = '#fff'; g.lineWidth = 5; g.shadowColor = '#fff'; g.shadowBlur = 6; g.beginPath(); for (let i = 0; i <= 6; i++) { const a = i * Math.PI / 3; g.lineTo(Math.cos(a) * 22, Math.sin(a) * 22); } g.stroke(); });
      // second half (28 Nov 2026): a heal cross, an ember with a hot core, a thin ring, an error mark,
      // a crystal shard, a filled hex plate, a key and a lock
      cell(8, () => { g.fillStyle = '#fff'; g.shadowColor = '#fff'; g.shadowBlur = 8; g.fillRect(-7, -22, 14, 44); g.fillRect(-22, -7, 44, 14); });
      cell(9, () => { const r = g.createRadialGradient(0, 0, 0, 0, 0, 18); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,255,255,.9)'); r.addColorStop(0.5, 'rgba(255,255,255,.25)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(-32, -32, 64, 64); });
      cell(10, () => { g.strokeStyle = '#fff'; g.lineWidth = 4; g.shadowColor = '#fff'; g.shadowBlur = 8; g.beginPath(); g.arc(0, 0, 22, 0, Math.PI * 2); g.stroke(); });
      cell(11, () => { g.fillStyle = '#fff'; g.shadowColor = '#fff'; g.shadowBlur = 8; g.beginPath(); g.moveTo(0, -26); g.lineTo(24, 20); g.lineTo(-24, 20); g.closePath(); g.fill(); g.fillStyle = '#000'; g.fillRect(-3, -10, 6, 16); g.fillRect(-3, 10, 6, 5); });
      cell(12, () => { g.fillStyle = '#fff'; g.shadowColor = '#fff'; g.shadowBlur = 6; g.beginPath(); g.moveTo(0, -28); g.lineTo(9, 0); g.lineTo(0, 28); g.lineTo(-9, 0); g.closePath(); g.fill(); });
      cell(13, () => { g.fillStyle = 'rgba(255,255,255,.45)'; g.strokeStyle = '#fff'; g.lineWidth = 4; g.shadowColor = '#fff'; g.shadowBlur = 6; g.beginPath(); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + Math.PI / 6; g.lineTo(Math.cos(a) * 24, Math.sin(a) * 24); } g.closePath(); g.fill(); g.stroke(); });
      cell(14, () => { g.strokeStyle = '#fff'; g.fillStyle = '#fff'; g.lineWidth = 6; g.shadowColor = '#fff'; g.shadowBlur = 6; g.beginPath(); g.arc(-10, 0, 11, 0, Math.PI * 2); g.stroke(); g.fillRect(0, -3, 26, 6); g.fillRect(16, 0, 5, 10); g.fillRect(22, 0, 4, 7); });
      cell(15, () => { g.strokeStyle = '#fff'; g.fillStyle = '#fff'; g.lineWidth = 6; g.shadowColor = '#fff'; g.shadowBlur = 6; g.beginPath(); g.arc(0, -6, 12, Math.PI, 0); g.stroke(); g.fillRect(-17, -6, 34, 26); });
    }
    const G = { dot: 0, zero: 1, one: 2, box: 3, hash: 4, brace: 5, star: 6, hex: 7, plus: 8, ember: 9, ring: 10, bang: 11, shard: 12, plate: 13, key: 14, lock: 15 };
    const atlasTex = own(new THREE.CanvasTexture(atlas));
    const PN = 2600;
    const pPos = new Float32Array(PN * 3), pCol = new Float32Array(PN * 3), pSize = new Float32Array(PN), pGly = new Float32Array(PN);
    const pVel = new Float32Array(PN * 3), pBase = new Float32Array(PN * 3), pLife = new Float32Array(PN), pMax = new Float32Array(PN);
    const pDrag = new Float32Array(PN), pGrav = new Float32Array(PN), pS0 = new Float32Array(PN), pGrow = new Float32Array(PN), pPull = new Int16Array(PN).fill(-1);
    for (let i = 0; i < PN; i++) pPos[i * 3 + 1] = -1000;
    const pGeo = own(new THREE.BufferGeometry());
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3).setUsage(THREE.DynamicDrawUsage));
    pGeo.setAttribute('aCol', new THREE.BufferAttribute(pCol, 3).setUsage(THREE.DynamicDrawUsage));
    pGeo.setAttribute('aSize', new THREE.BufferAttribute(pSize, 1).setUsage(THREE.DynamicDrawUsage));
    pGeo.setAttribute('aGlyph', new THREE.BufferAttribute(pGly, 1).setUsage(THREE.DynamicDrawUsage));
    const pMat = own(new THREE.ShaderMaterial({
      uniforms: { uAtlas: { value: atlasTex }, uScale: { value: 600 }, uMaxPx: { value: 90 } },
      vertexShader: `attribute vec3 aCol; attribute float aSize; attribute float aGlyph; uniform float uScale; uniform float uMaxPx; varying vec3 vC; varying float vG;
        // (4 Dec 2026) no white-outs: a glyph close to the lens fades out instead of filling the screen, and none
        // is drawn bigger than a slice of the view
        void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); float z = -mv.z; vC = aCol * smoothstep(1.4, 4.0, z); vG = aGlyph;
          gl_PointSize = min(aSize * uScale / max(0.5, z), uMaxPx); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform sampler2D uAtlas; varying vec3 vC; varying float vG;
        void main(){ vec2 uv = vec2(gl_PointCoord.x, 1.0 - gl_PointCoord.y); float cx = mod(vG, 4.0), cy = floor(vG / 4.0);
          vec4 t = texture2D(uAtlas, vec2((uv.x + cx) / 4.0, (uv.y + 3.0 - cy) / 4.0)); if (t.a < 0.02) discard; gl_FragColor = vec4(vC * t.a, t.a); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    const points = new THREE.Points(pGeo, pMat);
    points.frustumCulled = false; points.renderOrder = 6;
    root.add(points);
    let pI = 0, pAlive = 0;
    const pulls = [];             // attractors: { at: V, k, swirl }
    function spawn(at, vel, col, size, life, glyph = 0, o2 = {}) {
      const i = pI = (pI + 1) % PN;
      pPos[i * 3] = at.x; pPos[i * 3 + 1] = at.y; pPos[i * 3 + 2] = at.z;
      pVel[i * 3] = vel.x; pVel[i * 3 + 1] = vel.y; pVel[i * 3 + 2] = vel.z;
      pBase[i * 3] = col.r; pBase[i * 3 + 1] = col.g; pBase[i * 3 + 2] = col.b;
      pS0[i] = size; pSize[i] = size; pGly[i] = glyph; pLife[i] = life; pMax[i] = life;
      pDrag[i] = o2.drag || 0; pGrav[i] = o2.grav || 0; pGrow[i] = o2.grow || 0; pPull[i] = o2.pull === undefined ? -1 : o2.pull;
      return i;
    }
    const _pv = new V();
    function burst(at, n, speed, col, size = 0.35, life = 0.7, glyph = 0, o2 = {}) {
      for (let k = 0; k < n; k++) {
        _pv.set(rnd(-1, 1), rnd(-1, 1) * (o2.flat ? 0.3 : 1) + (o2.up || 0), rnd(-1, 1)).normalize().multiplyScalar(speed * rnd(0.3, 1));
        spawn(at, _pv, col, size * rnd(0.6, 1.3), life * rnd(0.6, 1.2), glyph, o2);
      }
    }

    // ---------- flares ----------
    let glowTex = o.glowTex;
    if (!glowTex) {
      const cv = document.createElement('canvas'); cv.width = cv.height = 64;
      const g = cv.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.3, 'rgba(255,255,255,.4)'); r.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = r; g.fillRect(0, 0, 64, 64);
      glowTex = own(new THREE.CanvasTexture(cv));
    }
    const flares = Array.from({ length: 24 }, () => {
      const m = new THREE.Sprite(own(new THREE.SpriteMaterial({ map: glowTex, color: '#ffffff', blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0, fog: false })));
      m.visible = false; m.renderOrder = 7; root.add(m);
      return { m, t: 0, life: 0.3, size: 1, grow: 0.6 };
    });
    let flI = 0;
    // Crisp, not foggy (Gid, 1 Dec 2026: "the glow around kinda removes the crisp clean look, like it's being
    // seen through fog"): every soft flare is drawn smaller and dimmer than asked, and the wide faint glow boxes
    // laid under the lines (seg below) are thinned, so lines keep sharp edges on deep blacks
    const FLARE_SIZE = 0.62, FLARE_K = 0.72, HAZE_K = 0.5;
    function flare(at, col, size, life = 0.25, k = 1, grow = 0.6) {
      const f = flares[flI = (flI + 1) % flares.length];
      f.m.position.copy(at); f.m.material.color.copy(col).multiplyScalar(k * FLARE_K);
      f.size = Math.min(size * FLARE_SIZE, 0.2 * at.distanceTo(camera.position)); f.life = life; f.t = 0; f.grow = grow; f.m.visible = true;
      return f;
    }
    function bigFlash(at, col, size, k = 1) { if (canFlash()) flare(at, col, size * (calm ? 0.6 : 1), 0.3, calm ? k * 0.6 : k); else flare(at, col, size * 0.5, 0.25, 0.5); }

    // ---------- shells: fresnel spheres for the nova, the safe mode dome and the black hole's rim ----------
    const shells = Array.from({ length: 5 }, () => {
      const mat = own(new THREE.ShaderMaterial({
        uniforms: { uCol: { value: new THREE.Color() }, uAmt: { value: 0 }, uHex: { value: 0 }, uTime: { value: 0 } },
        vertexShader: `varying vec3 vN; varying vec3 vV; varying vec3 vP; varying vec3 vW;
          void main(){ vec4 w = modelMatrix * vec4(position,1.0); vP = position; vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }`,
        fragmentShader: `uniform vec3 uCol; uniform float uAmt; uniform float uHex; uniform float uTime; varying vec3 vN; varying vec3 vV; varying vec3 vP; varying vec3 vW;
          void main(){ float f = pow(1.0 - abs(dot(normalize(vN), vV)), 2.0);
            float hex = uHex * smoothstep(0.86, 1.0, max(abs(sin(vP.x * 9.0 + vP.y * 5.0)), abs(sin(vP.y * 10.0 - vP.z * 4.0 + uTime))));
            float a = (f * 0.9 + 0.08 + hex * 0.5) * uAmt * smoothstep(1.2, 3.5, length(cameraPosition - vW)); gl_FragColor = vec4(uCol * a, a); }`,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      }));
      const m = new THREE.Mesh(own(new THREE.SphereGeometry(1, 36, 22)), mat);
      m.visible = false; m.renderOrder = 4; root.add(m);
      return { m, busy: false };
    });
    function shell() { const s = shells.find(x => !x.busy) || shells[0]; s.busy = true; s.m.visible = true; return s; }
    function freeShell(s) { s.busy = false; s.m.visible = false; s.m.material.uniforms.uAmt.value = 0; }

    // ---------- the black hole: a black core and a spinning disk ----------
    const voidCore = new THREE.Mesh(own(new THREE.SphereGeometry(1, 32, 20)), own(new THREE.MeshBasicMaterial({ color: '#000000', fog: false })));
    voidCore.visible = false; voidCore.renderOrder = 3; root.add(voidCore);
    const diskMat = own(new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uAmt: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform float uTime; uniform float uAmt; varying vec2 vUv;
        void main(){ vec2 q = vUv - 0.5; float r = length(q) * 2.0; float a = atan(q.y, q.x);
          float band = smoothstep(0.42, 0.55, r) * (1.0 - smoothstep(0.75, 1.0, r));
          float swirl = 0.55 + 0.45 * sin(a * 5.0 - uTime * 7.0 + r * 14.0);
          vec3 col = mix(vec3(1.0, 0.85, 1.0), vec3(0.72, 0.42, 1.0), smoothstep(0.5, 0.9, r));
          float k = band * swirl * uAmt; gl_FragColor = vec4(col * k * 1.6, k); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    }));
    const disk = new THREE.Mesh(own(new THREE.PlaneGeometry(2, 2)), diskMat);
    disk.visible = false; disk.renderOrder = 4; root.add(disk);

    // ---------- smoke: soft puffs drawn over the scene, not added to it, so they read as matter ----------
    // (28 Nov 2026) every big hit leaves smoke and dust behind, tinted by the spell, and the glow draws
    // over it. One point cloud, pooled like the sparks.
    const puffCv = document.createElement('canvas'); puffCv.width = puffCv.height = 128;
    {
      const g = puffCv.getContext('2d');
      let s = 7; const r01 = () => ((s = (s * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < 14; i++) {
        const a = r01() * 6.28, d = r01() * 26, x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d, rr = 18 + r01() * 22;
        const gr = g.createRadialGradient(x, y, 0, x, y, rr); gr.addColorStop(0, 'rgba(255,255,255,.34)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
      }
    }
    const puffTex = own(new THREE.CanvasTexture(puffCv));
    const SN = 360;
    const sPos = new Float32Array(SN * 3), sCol = new Float32Array(SN * 4), sSize = new Float32Array(SN), sRot = new Float32Array(SN);
    const sVel = new Float32Array(SN * 3), sLife = new Float32Array(SN), sMax = new Float32Array(SN), sS0 = new Float32Array(SN), sA0 = new Float32Array(SN), sSpin = new Float32Array(SN);
    for (let i = 0; i < SN; i++) sPos[i * 3 + 1] = -1000;
    const sGeo = own(new THREE.BufferGeometry());
    sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3).setUsage(THREE.DynamicDrawUsage));
    sGeo.setAttribute('aCol', new THREE.BufferAttribute(sCol, 4).setUsage(THREE.DynamicDrawUsage));
    sGeo.setAttribute('aSize', new THREE.BufferAttribute(sSize, 1).setUsage(THREE.DynamicDrawUsage));
    sGeo.setAttribute('aRot', new THREE.BufferAttribute(sRot, 1).setUsage(THREE.DynamicDrawUsage));
    const sMat = own(new THREE.ShaderMaterial({
      uniforms: { uPuff: { value: puffTex }, uScale: { value: 600 }, uMaxPx: { value: 90 } },
      vertexShader: `attribute vec4 aCol; attribute float aSize; attribute float aRot; uniform float uScale; uniform float uMaxPx; varying vec4 vC; varying float vR;
        void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); float z = -mv.z; vC = aCol; vC.a *= smoothstep(2.0, 6.0, z); vR = aRot;
          gl_PointSize = min(aSize * uScale / max(0.5, z), uMaxPx * 3.0); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform sampler2D uPuff; varying vec4 vC; varying float vR;
        void main(){ vec2 p = gl_PointCoord - 0.5; float c = cos(vR), s = sin(vR); p = vec2(c * p.x - s * p.y, s * p.x + c * p.y);
          float a = texture2D(uPuff, p + 0.5).a * vC.a; if (a < 0.004) discard; gl_FragColor = vec4(vC.rgb, a); }`,
      transparent: true, depthWrite: false,
    }));
    const smokePts = new THREE.Points(sGeo, sMat);
    smokePts.frustumCulled = false; smokePts.renderOrder = 3;
    root.add(smokePts);
    let sI = 0, sAlive = 0;
    // a slow device (frames longer than 34 ms for a second or more) gets thinner smoke and burns, and none
    // at all when it's very slow; the light pulse, lines and sparks stay (adaptive-quality skill)
    let slow = 0;
    function puff(at, vel, col, size, life, alpha = 0.5) {
      if (slow > 0.85 || (slow > 0.5 && Math.random() < 0.6)) return;
      const i = sI = (sI + 1) % SN;
      sPos[i * 3] = at.x; sPos[i * 3 + 1] = at.y; sPos[i * 3 + 2] = at.z;
      sVel[i * 3] = vel.x; sVel[i * 3 + 1] = vel.y; sVel[i * 3 + 2] = vel.z;
      sCol[i * 4] = col.r; sCol[i * 4 + 1] = col.g; sCol[i * 4 + 2] = col.b; sCol[i * 4 + 3] = 0;
      sS0[i] = size; sSize[i] = size; sLife[i] = life; sMax[i] = life; sA0[i] = alpha; sRot[i] = Math.random() * 6.28; sSpin[i] = rnd(-0.6, 0.6);
    }
    const _smC = new THREE.Color(), _smv = new V();
    // smoke tinted toward col: k 0 is grey, 1 the spell's own colour (darkened so it reads as smoke)
    function smoke(at, n, col, size = 2, life = 1.4, o2 = {}) {
      if (reduce) n = Math.ceil(n / 2);
      _smC.setRGB(0.16, 0.17, 0.19).lerp(_c.copy(col).multiplyScalar(0.45), o2.tint == null ? 0.35 : o2.tint);
      for (let k = 0; k < n; k++) {
        _smv.set(rnd(-1, 1), rnd(-0.2, 1) * (o2.flat ? 0.15 : 1), rnd(-1, 1)).normalize().multiplyScalar((o2.speed || 2) * rnd(0.4, 1));
        if (o2.up) _smv.y += o2.up;
        _pv.copy(at); if (o2.spread) _pv.add(_d.set(rnd(-1, 1), rnd(-0.3, 0.6), rnd(-1, 1)).multiplyScalar(o2.spread));
        puff(_pv, _smv, _smC, size * rnd(0.7, 1.3), life * rnd(0.7, 1.2), o2.alpha || 0.5);
      }
    }

    // ---------- floor decals: a glowing burn and a dark scorch where a spell lands on the floor ----------
    const DN = 28;
    const decalGeo = own(new THREE.PlaneGeometry(1, 1)); decalGeo.rotateX(-Math.PI / 2);
    // the burn and the scorch are drawn once into textures, so the floor costs one texture read per pixel
    const decalTex = mode => {
      const cv = document.createElement('canvas'); cv.width = cv.height = 128; const g = cv.getContext('2d');
      if (mode) {
        let sd = 3; const r01 = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
        for (let i = 0; i < 18; i++) { const a = r01() * 6.28, d = r01() * 30, x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d, rr = 20 + r01() * 26; const gr = g.createRadialGradient(x, y, 0, x, y, rr); gr.addColorStop(0, 'rgba(255,255,255,.28)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); }
      } else {
        const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,.6)'); gr.addColorStop(0.45, 'rgba(255,255,255,.18)'); gr.addColorStop(0.72, 'rgba(255,255,255,.05)'); gr.addColorStop(0.78, 'rgba(255,255,255,.9)'); gr.addColorStop(0.84, 'rgba(255,255,255,.05)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
        g.globalCompositeOperation = 'lighter'; g.strokeStyle = 'rgba(255,255,255,.18)'; g.lineCap = 'round';
        for (let i = 0; i < 9; i++) { const a = i / 9 * 6.28 + 0.2; g.lineWidth = 3 + (i % 3) * 2; g.beginPath(); g.moveTo(64 + Math.cos(a) * 10, 64 + Math.sin(a) * 10); g.lineTo(64 + Math.cos(a) * 58, 64 + Math.sin(a) * 58); g.stroke(); }
      }
      return own(new THREE.CanvasTexture(cv));
    };
    const decalMat = mode => own(new THREE.ShaderMaterial({
      uniforms: { uTex: { value: decalTex(mode) } },
      vertexShader: `varying vec2 vUv; varying vec3 vC; void main(){ vUv = uv; vC = instanceColor; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`,
      fragmentShader: mode ? `uniform sampler2D uTex; varying vec2 vUv; varying vec3 vC; void main(){ float k = texture2D(uTex, vUv).a * vC.r * 0.85; gl_FragColor = vec4(0.02, 0.02, 0.025, k); }`
        : `uniform sampler2D uTex; varying vec2 vUv; varying vec3 vC; void main(){ float k = texture2D(uTex, vUv).a; gl_FragColor = vec4(vC * k, k); }`,
      transparent: true, depthWrite: false, fog: false, blending: mode ? THREE.NormalBlending : THREE.AdditiveBlending,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }));
    const decalGlow = new THREE.InstancedMesh(decalGeo, decalMat(0), DN), decalDark = new THREE.InstancedMesh(decalGeo, decalMat(1), DN);
    for (const m of [decalGlow, decalDark]) { m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.setColorAt(0, new THREE.Color()); m.frustumCulled = false; m.count = 0; root.add(m); }
    decalDark.renderOrder = 2; decalGlow.renderOrder = 3;
    const decals = Array.from({ length: DN }, () => ({ on: false, at: new V(), col: new THREE.Color(), size: 1, t: 0, life: 1, rot: 0, dark: 0, grow: 0 }));
    let dI = 0;
    // a burn on the floor at at (y is ignored): glow fades over life, scorch lingers a little longer
    function decal(at, col, size, life = 1.2, dark = 0.8, grow = 0.25) {
      if (slow > 0.5) { size *= 0.7; dark = 0; life *= 0.7; }
      const d = decals[dI = (dI + 1) % DN];
      d.on = true; d.at.set(at.x, 0.03, at.z); d.col.copy(col); d.size = size; d.t = 0; d.life = life; d.rot = Math.random() * 6.28; d.dark = dark; d.grow = grow;
    }
    const _dq = new THREE.Quaternion(), _ds = new V(), _dm = new THREE.Matrix4();
    function drawDecals(dt) {
      let ng = 0, nd = 0;
      for (const d of decals) {
        if (!d.on) continue;
        d.t += dt;
        const u = d.t / d.life;
        if (u >= 1.6) { d.on = false; continue; }
        _dq.setFromAxisAngle(UP, d.rot + d.t * 0.15);
        const s = d.size * (1 - d.grow + d.grow * ease(Math.min(1, d.t / 0.25)));
        _dm.compose(d.at, _dq, _ds.set(s, 1, s));
        if (u < 1) { const k = u < 0.06 ? u / 0.06 * 1.6 : (1 - u) * (1 - u) * 1.3; decalGlow.setMatrixAt(ng, _dm); decalGlow.setColorAt(ng, _c.copy(d.col).multiplyScalar(k)); ng++; }
        if (d.dark > 0) { const k = d.dark * Math.min(1, d.t / 0.1) * (u < 1 ? 1 : 1 - (u - 1) / 0.6); _ds.multiplyScalar(0.85); _dm.compose(d.at, _dq, _ds); decalDark.setMatrixAt(nd, _dm); decalDark.setColorAt(nd, _c.setRGB(k, k, k)); nd++; }
      }
      decalGlow.count = ng; decalDark.count = nd;
      for (const m of [decalGlow, decalDark]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
    }

    // ---------- light pulses: one point light that the biggest current hit borrows ----------
    // It lights the boss, the floor and the raid in the spell's colour for a moment. One light only,
    // always in the scene so no material recompiles when it fires; o.lights false leaves it out.
    const lamp = o.lights === false || window.__noFxLight ? null : new THREE.PointLight('#ffffff', 0, 22, 1.6);
    if (lamp) root.add(lamp);
    const lampS = { t: 1, life: 1, peak: 0 };
    function light(at, col, k = 1, life = 0.35) {
      if (!lamp || lampGone) return;
      const left = lampS.t < lampS.life ? lampS.peak * Math.pow(1 - lampS.t / lampS.life, 2) : 0;
      if (left > k) return;
      lamp.position.copy(at); lamp.color.copy(col); lampS.t = 0; lampS.life = life; lampS.peak = k * (calm ? 0.6 : 1);
    }
    // ---------- crystals: real faceted, lit meshes for spikes and ice, rebuilt every frame like the lines ----------
    const CN = 64;
    const crystalGeo = own(new THREE.ConeGeometry(1, 1, 6, 1)); crystalGeo.translate(0, 0.5, 0);
    const crystalMat = own(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.12, metalness: 0.25, flatShading: true, transparent: true, opacity: 0.88, emissive: '#ffffff', emissiveIntensity: 0.55 }));
    crystalMat.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  #ifdef USE_COLOR\n  totalEmissiveRadiance *= vColor;\n  #endif'); };
    const crystals = new THREE.InstancedMesh(crystalGeo, crystalMat, CN);
    crystals.instanceMatrix.setUsage(THREE.DynamicDrawUsage); crystals.setColorAt(0, new THREE.Color()); crystals.frustumCulled = false; crystals.count = 0; crystals.renderOrder = 4;
    root.add(crystals);
    let nCry = 0;
    const _cq = new THREE.Quaternion(), _cs = new V();
    function crystal(base, dir, len, r, col, k = 1, spin = 0) {
      if (nCry >= CN || len < 0.01 || k <= 0.01) return;
      _cq.setFromUnitVectors(UP, dir); _cq.multiply(_q.setFromAxisAngle(UP, spin));
      _m.compose(base, _cq, _cs.set(r, len, r));
      crystals.setMatrixAt(nCry, _m); crystals.setColorAt(nCry, _c.copy(col).multiplyScalar(k)); nCry++;
    }
    // ---------- drops: glossy lit blobs for the Typewriter's ink, rebuilt every frame like the crystals ----------
    // (28 Nov 2026) Additive light can't draw black, so ink is real geometry: a lit icosphere, stretched
    // along its flight, that the arena's lights catch as a wet highlight.
    const DRN = 96;
    const dropMat = own(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.14, metalness: 0.35 }));
    // a pale rim of light round each drop, so black ink still reads against the dark arena
    dropMat.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += vec3(0.38, 0.4, 0.44) * pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 3.0);'); };
    const drops = new THREE.InstancedMesh(own(new THREE.IcosahedronGeometry(1, 1)), dropMat, DRN);
    drops.instanceMatrix.setUsage(THREE.DynamicDrawUsage); drops.setColorAt(0, new THREE.Color()); drops.frustumCulled = false; drops.count = 0;
    root.add(drops);
    let nDrop = 0;
    function drop(at, dir, r, len, col) {
      if (nDrop >= DRN || r < 0.004) return;
      _cq.setFromUnitVectors(UP, dir);
      _m.compose(at, _cq, _cs.set(r, len, r));
      drops.setMatrixAt(nDrop, _m); drops.setColorAt(nDrop, col); nDrop++;
    }
    // ---------- the rift: a tear in space, for Glitch Blade (Gid, 30 Nov 2026) ----------
    // Additive light can't draw black, so the tear is its own ribbon with normal blending: a black core
    // full of static, violet edges broken into pixel blocks, a red fringe on one side and a cyan one on the
    // other. Its points are laid each frame facing the camera. One pooled ribbon, one draw call.
    const RFN = 48;
    const rfPos = new Float32Array(RFN * 2 * 3), rfUv = new Float32Array(RFN * 2 * 2), rfIdx = [];
    for (let i = 0; i < RFN; i++) { rfUv.set([i / (RFN - 1), 0, i / (RFN - 1), 1], i * 4); if (i < RFN - 1) { const a = i * 2; rfIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
    const rfGeo = own(new THREE.BufferGeometry());
    rfGeo.setAttribute('position', new THREE.BufferAttribute(rfPos, 3).setUsage(THREE.DynamicDrawUsage));
    rfGeo.setAttribute('uv', new THREE.BufferAttribute(rfUv, 2)); rfGeo.setIndex(rfIdx);
    const rfMat = own(new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uAmt: { value: 0 }, uHot: { value: 0 }, uCol: { value: new THREE.Color('#b44dff') } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float uTime; uniform float uAmt; uniform float uHot; uniform vec3 uCol; varying vec2 vUv;
        float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
        void main(){
          float d = abs(vUv.y - 0.5) * 2.0;
          // the edge steps in pixel blocks that change a few times a second
          float bx = floor(vUv.x * 64.0), fr = floor(uTime * 14.0);
          float edge = 0.5 + 0.28 * h(vec2(bx, fr)) - 0.12 * uHot * h(vec2(bx * 3.1, fr + 7.0));
          float core = 1.0 - smoothstep(edge - 0.06, edge, d);
          float rim = smoothstep(edge - 0.08, edge, d) * (1.0 - smoothstep(edge + 0.05, 1.0, d));
          // static inside the void: sparse violet and white specks on black
          vec2 q = floor(vec2(vUv.x * 160.0, vUv.y * 10.0) + vec2(0.0, fr));
          float sp = step(0.93, h(q)) * (0.4 + 0.6 * h(q + 3.0));
          vec3 inside = mix(vec3(0.0), uCol * 1.6, sp * 0.7) + vec3(0.02, 0.0, 0.05);
          // the fringes: red on one side, cyan on the other, as if the channels came apart
          vec3 fr2 = vUv.y < 0.5 ? vec3(1.0, 0.18, 0.32) : vec3(0.25, 0.9, 1.0);
          vec3 edgeCol = mix(uCol * 1.4, vec3(1.3), 0.1 + 0.35 * uHot);
          vec3 col = inside * core + (edgeCol * rim) + fr2 * rim * smoothstep(edge, 1.0, d) * 1.6;
          float a = clamp(core * 0.96 + rim * 0.9, 0.0, 1.0) * uAmt;
          gl_FragColor = vec4(col * uAmt, a);
        }`,
      transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, fog: false,
    }));
    const rift = new THREE.Mesh(rfGeo, rfMat);
    rift.frustumCulled = false; rift.visible = false; rift.renderOrder = 5; root.add(rift);
    const _rs = new V(), _rt = new V(), _rv = new V();
    // lays the ribbon along pts (at least 2), w wide at its middle and pointed at both ends
    function riftDraw(pts, w, amt, hot) {
      const n = RFN;
      for (let i = 0; i < n; i++) {
        const f = i / (n - 1) * (pts.length - 1), j = Math.min(pts.length - 2, Math.floor(f)), u = f - j;
        _rs.lerpVectors(pts[j], pts[j + 1], u);
        _rt.subVectors(pts[j + 1], pts[j]).normalize();
        _rv.subVectors(camera.position, _rs).normalize();
        _rv.crossVectors(_rt, _rv).normalize();
        const s = i / (n - 1), ww = w * Math.pow(Math.sin(Math.PI * s), 0.7);
        rfPos[i * 6] = _rs.x + _rv.x * ww; rfPos[i * 6 + 1] = _rs.y + _rv.y * ww; rfPos[i * 6 + 2] = _rs.z + _rv.z * ww;
        rfPos[i * 6 + 3] = _rs.x - _rv.x * ww; rfPos[i * 6 + 4] = _rs.y - _rv.y * ww; rfPos[i * 6 + 5] = _rs.z - _rv.z * ww;
      }
      rfGeo.attributes.position.needsUpdate = true;
      rfMat.uniforms.uAmt.value = amt; rfMat.uniforms.uHot.value = hot; rfMat.uniforms.uTime.value = clock;
      rift.visible = amt > 0.003;
    }

    // ---------- the blade: a long violet blade with a white cutting edge and a glitching body ----------
    // Flat, double-sided, along +x from the hilt (0) to the tip (1); additive, so the bloom catches its edge.
    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(0, -0.05); bladeShape.lineTo(0.74, -0.05);
    bladeShape.quadraticCurveTo(0.93, -0.045, 1.0, 0.035);
    bladeShape.lineTo(0.9, 0.06); bladeShape.lineTo(0, 0.06); bladeShape.lineTo(0, -0.05);
    const bladeGeo = own(new THREE.ShapeGeometry(bladeShape, 16));
    { const p = bladeGeo.attributes.position, uv = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i); uv[i * 2 + 1] = (p.getY(i) + 0.05) / 0.11; } bladeGeo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); }
    const bladeMat = own(new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uAmt: { value: 0 }, uForm: { value: 1 }, uCol: { value: new THREE.Color('#b44dff') } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float uTime; uniform float uAmt; uniform float uForm; uniform vec3 uCol; varying vec2 vUv;
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main(){
          // it builds from the hilt out in pixel blocks while uForm runs 0 to 1
          vec2 b = floor(vUv * vec2(48.0, 5.0));
          if (vUv.x > uForm * 1.08 - 0.08 * h(b)) discard;
          float edge = 1.0 - smoothstep(0.0, 0.16, vUv.y);                  // the cutting edge, along the bottom
          float bevel = smoothstep(0.12, 0.3, vUv.y) * (1.0 - smoothstep(0.3, 0.42, vUv.y));
          float fuller = smoothstep(0.55, 0.62, vUv.y) * (1.0 - smoothstep(0.7, 0.77, vUv.y)) * step(vUv.x, 0.82);
          float spine = smoothstep(0.9, 1.0, vUv.y);
          float band = step(0.86, fract(vUv.x * 5.0 - uTime * 2.6));        // light running down the fuller
          float gl = step(0.92, h(vec2(floor(vUv.x * 24.0), floor(uTime * 18.0))));
          vec3 body = uCol * 0.22 + uCol * bevel * 0.9 + uCol * spine * 0.7 + uCol * fuller * (1.1 + 1.6 * band) + vec3(0.3, 0.9, 1.0) * gl * 0.5;
          vec3 col = mix(body, vec3(1.0, 0.92, 1.0) * 2.6, edge);
          gl_FragColor = vec4(col * uAmt, 1.0);
        }`,
      transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, toneMapped: false,
    }));
    const blade = new THREE.Mesh(bladeGeo, bladeMat);
    blade.frustumCulled = false; blade.visible = false; blade.renderOrder = 6; root.add(blade);
    const lampGone = false;
    function drawLamp(dt) {
      if (!lamp) return;
      lampS.t += dt;
      const u = lampS.t / lampS.life;
      lamp.intensity = u >= 1 ? 0 : 140 * lampS.peak * (u < 0.06 ? u / 0.06 : Math.pow(1 - (u - 0.06) / 0.94, 2));
    }

    // ---------- running effects ----------
    const live = [];
    const auras = {};
    let clock = 0;
    const tmp = Array.from({ length: 12 }, () => new V());
    const [t0, t1, t2, t3, t4, t5, t6, t7] = tmp;
    const P = (adapter, fn, out) => (adapter && adapter[fn] ? adapter[fn](out) : out.set(0, 0, 0));
    const react = (target, kind, power, extra) => { if (target && target.react) try { target.react(kind, power, extra); } catch (e) {} };
    function add(e) { e.t = 0; e.k = 0; live.push(e); return e; }
    // runs e.strike(i) when each hit's time arrives
    function strikes(e) {
      const hits = e.hits || [];
      while (e.k < hits.length && e.t * 1000 >= hits[e.k].at) { e.strike(e.k, hits[e.k]); e.k++; }
    }
    const sizeOf = tg => (tg && tg.size) || 6;

    // ---------- building blocks for the spells (28 Nov 2026) ----------
    // Every spell is told in five beats: anticipation at the caster (sigil), the cast, travel (comet),
    // the impact (a layered hit) and the aftermath (smoke, embers, a burn on the floor).
    const h0 = new V(), h1 = new V(), h2 = new V(), h3 = new V(), h4 = new V(), h5 = new V(), hu = new V(), hv = new V();
    const EMBER = C('#ffd9a0'), DUSTC = C('#9a958c');
    // a ring that grows and fades; nrm null faces the camera
    function shock(at, col, r0, r1, dur = 0.4, w = 0.15, nrm = null, k0 = 1.4) {
      const e = add({ at: at.clone(), nrm: nrm ? nrm.clone() : null });
      e.update = () => {
        const u = e.t / dur; if (u >= 1) return false;
        const n = e.nrm || h5.subVectors(camera.position, e.at).normalize();
        circle(e.at, n, r0 + (r1 - r0) * ease(u), w * (1 - u * 0.6), col, k0 * (1 - u), 40, u * 2);
        if (u < 0.5) circle(e.at, n, r0 + (r1 - r0) * ease(u) * 0.82, w * 0.4, WHITE, k0 * (1 - u * 2), 40, -u * 2);
        return true;
      };
      return e;
    }
    // the layered hit: a white core, a coloured bloom, sparks, hot embers, smoke, a shockwave, a light
    // pulse and, when it's near the floor, a burn. s scales it (1 is a solid spell hit at size 6)
    function impact(at, col, s = 1, o2 = {}) {
      const big = s >= 1.4;
      if (!o2.noFlare) {
        flare(at, WHITE, 3 * s, 0.1, 1.2, 0.3);
        bigFlash(at, col, 7 * s, 0.85);
      }
      flare(at, col, (o2.noFlare ? 2 : 4) * s, 0.45, 0.6, 0.9);
      if (!reduce) {
        burst(at, Math.round(18 + 22 * s), 9 * s, col, 0.35 * Math.sqrt(s), 0.6, o2.glyph == null ? G.star : o2.glyph, { drag: 2.2 });
        burst(at, Math.round(8 + 12 * s), 12 * s, EMBER, 0.28, 0.9, G.ember, { drag: 1.2, grav: 9, up: 0.5 });
      }
      // (4 Dec 2026) thinner smoke: a run of hits left a haze over the whole shot
      if (!o2.noSmoke) smoke(at, Math.round(2 + 2.5 * s), col, 2 * s, 1 + 0.4 * s, { speed: 2.5 * s, spread: 0.6 * s, alpha: 0.3 });
      const floor = o2.floor || at.y < 3.5, rings = !o2.noRing;
      if (!floor && rings) shock(at, col, 0.6 * s, 6 * s, 0.38 + 0.1 * s, 0.18 * s);
      if (big && !floor && rings) shock(at, WHITE, 0.4 * s, Math.min(14, 7 * s), 0.5, 0.08 * s, null, 0.7);
      light(at, col, Math.min(1.6, 0.4 + 0.45 * s), 0.25 + 0.1 * s);
      if (floor) {
        h4.set(at.x, 0.05, at.z);
        decal(h4, col, 6 * s, 1.1 + 0.4 * s, 0.7);
        if (rings) shock(h4, col, 0.8 * s, Math.min(10, 5.5 * s), 0.5, 0.2 * s, UP, 1.1);
        if (!reduce && !o2.noSmoke) smoke(h4, Math.round(3 + 2 * s), DUSTC, 2.2 * s, 1.2, { flat: true, speed: 4 * s, alpha: 0.28, tint: 0.15 });
      }
      juice('shake', (o2.shake == null ? 0.12 + 0.14 * s : o2.shake));
    }
    // the cast circle under the caster: it draws itself in, turns and fades; motes rise into the caster
    function sigil(cs, col, dur = 0.35, r = 1.7) {
      const e = add({});
      P(cs, 'pos', h0);
      decal(h0, col, r * 1.4, dur + 0.5, 0, 0.6);
      flare(h0, col, 1.6, dur * 0.8, 0.7, 0.2);
      e.update = () => {
        P(cs, 'pos', h0);
        const u = e.t / dur; if (u >= 1.5) return false;
        const g = ease(u), k = u < 1 ? 1 : 1 - (u - 1) / 0.5;
        h1.set(h0.x, 0.07, h0.z);
        circle(h1, UP, r * 0.55 * (0.4 + 0.6 * g), 0.06, col, 1.4 * k, 4, e.t * 1.2);
        circle(h1, UP, r * 0.32 * (0.4 + 0.6 * g), 0.045, WHITE, 1.1 * k, 3, -e.t * 2.2);
        for (let i = 0; i < 4; i++) {
          const a = i / 4 * Math.PI * 2 + e.t * 1.2, up = ((e.t * 2.2 + i * 0.25) % 1);
          h2.set(h1.x + Math.cos(a) * r * 0.55, 0.1 + up * 1.6, h1.z + Math.sin(a) * r * 0.55);
          seg(h2, h3.copy(h2).setY(h2.y + 0.45), 0.05, i % 2 ? col : WHITE, 1.2 * k * (1 - up));
        }
        if (u < 1 && !reduce) {
          const a = Math.random() * 6.28;
          h2.set(h1.x + Math.cos(a) * r, 0.2, h1.z + Math.sin(a) * r);
          spawn(h2, _pv.subVectors(h0, h2).multiplyScalar(2.6), Math.random() < 0.3 ? WHITE : col, 0.3, 0.38, G.dot, { drag: 0.5 });
        }
        return true;
      };
      return e;
    }
    // a bolt that flies from `from` to to(out) over dur, on an arc, with a tapered trail, then calls onHit
    function comet(from, to, dur, col, w = 1, onHit, o2 = {}) {
      const e = add({ a: from.clone(), hit: false, arc: o2.arc == null ? 2.5 : o2.arc, side: o2.side || 0, delay: o2.delay || 0, core: o2.core || WHITE });
      const path = (s, out) => { out.lerpVectors(e.a, h0, s); out.y += Math.sin(s * Math.PI) * e.arc; out.x += Math.sin(s * Math.PI) * e.side; return out; };
      e.update = () => {
        to(h0);
        const u = (e.t - e.delay) / dur;
        if (u < 0) return true;
        if (u < 1) {
          const hd = easeIn(u) * 0.85 + u * 0.15, tl = Math.max(0, hd - 0.36);
          path(tl, h2);
          for (let i = 1; i <= 8; i++) {
            path(tl + (hd - tl) * i / 8, h3);
            const f = i / 8;
            seg(h2, h3, w * 0.6 * f, col, 0.5 * f);
            seg(h2, h3, w * 0.2 * f, e.core, 1.4 * f);
            h2.copy(h3);
          }
          flare(h3, col, w * 1.9, 0.05, 1.0, 0.1); flare(h3, e.core, w * 0.75, 0.04, 1.1, 0.1);   // a hard head, not a glow ball (4 Dec 2026)
          if (!reduce) spawn(h3, _pv.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(2), Math.random() < 0.4 ? WHITE : col, 0.32 * w, 0.35, o2.glyph || G.dot, { drag: 2 });
          return true;
        }
        if (!e.hit) { e.hit = true; if (onHit) onHit(h0.clone()); }
        return false;
      };
      return e;
    }
    // crystal prism from base along dir, length len and radius r, with lit edges
    function prism(base, dir, len, r, col, core, k, sides = 3, spin = 0) {
      hu.copy(Math.abs(dir.y) > 0.9 ? Z : UP).cross(dir).normalize(); hv.copy(dir).cross(hu).normalize();
      h2.copy(base).addScaledVector(dir, len);
      crystal(base, dir, len, r, col, k, spin);
      seg(base, h2, r * 0.7, col, 0.035 * k);     // a faint glow round it (4 Dec 2026: was a green fog over the whole crystal)
      seg(base, h2, r * 0.18, core, 0.8 * k);     // the lit heart
      for (let j = 0; j < 3; j++) {               // three lit edges running to the tip
        const a = spin + j / 3 * Math.PI * 2 + Math.PI / 6;
        h3.copy(base).addScaledVector(hu, Math.cos(a) * r * 0.95).addScaledVector(hv, Math.sin(a) * r * 0.95);
        seg(h3, h2, r * 0.05, core, 1.1 * k);
      }
    }

    // ---------- basic attacks by combo tier ----------
    // ZERO LIMIT (tier 5) lands with a distortion wave across the screen (juice.wave)
    const zeroLand = (tier, onLand, k) => (tier >= 5 ? at => { juice('wave', at, k); if (onLand) onLand(at); } : onLand);
    function shot(tier, from, to, onLand, opt = {}) {
      onLand = zeroLand(tier, onLand, 0.7);
      const col = opt.color ? C(opt.color) : tier >= 1 && TIER_COL[Math.min(tier, TOP)] !== GREEN ? TIER_COL[Math.min(tier, TOP)] : null;
      const kb = sigOf(opt.kb), sw = opt.w || 1, lane = opt.lane || 0;   // w: how wide the board's marks are drawn
      const sc = opt.scale || 1;   // scale: the basic bolts' width and arc, for a scene whose camera sits closer than they were drawn for (Sovereign Protocol, 3 Dec 2026)
      const e = add({ from: from.clone(), to, onLand, tier: Math.min(tier, 4), landed: false, col, side: Math.random() < 0.5 ? -1 : 1 });
      const dur = opt.dur || (tier >= 3 ? 0.05 : tier === 2 ? 0.17 : 0.15);   // opt.dur: match a slower flight, as the duel's letters
      // the newer boards' landing marks (lattice, rings, field loops) stay a little longer than a plain hit
      const life = tier >= 3 ? 0.3 : dur + (kb && !['compact', 'split', 'arc'].includes(kb.style) ? 0.36 : 0.14);
      if (tier === 1) flare(from, col || GREEN, 2.2, 0.12, 1.2);
      if (tier === 2) { flare(t0.copy(from).add(t1.set(-1, 0.5, 0)), col || GREEN, 2, 0.12); flare(t0.copy(from).add(t1.set(1, 0.5, 0)), col || CYAN, 2, 0.12); }
      e.update = dt => {
        const u = e.t / dur;
        to(t0);
        if (!e.landed && u >= 1) {
          e.landed = true;
          const c = col || (tier >= 3 ? WHITE : GREEN);
          burst(t0, 10 + tier * 10, 8 + tier * 2, c, 0.3 + tier * 0.06, 0.5, tier >= 3 ? G.star : G.dot, { drag: 2 });
          // opt.flash scales the landing flash (the duel keeps it small so the board's own landing reads)
          const fk = opt.flash == null ? 1 : opt.flash;
          flare(t0, c, (2.5 + tier * 1.6) * fk, 0.2 * Math.max(0.5, fk), 1.1 * Math.min(1, 0.4 + fk));
          if (tier >= 3) { juice('shake', tier >= 4 ? 0.5 : 0.3); juice('stop', tier >= 4 ? 60 : 40); light(t0, c, tier >= 4 ? 1.2 : 0.7, 0.2); }
          if (tier >= 4) burst(t0, 30, 16, col || GREEN, 0.5, 0.8, G.dot, { drag: 1.5 });
          if (kb) sigHit(kb, t0, e.from, col || GREEN, tier <= 1 ? sw : (1 + 0.25 * tier) * sw);
          if (onLand) onLand(t0.clone());
        }
        const ku = clamp(1 - (e.t - dur) / (life - dur), 0, 1);
        if (kb && tier <= 1) {
          // a bought keyboard fires its own basic shot
          if (u < 1) { sigLane = lane; sigBolt(kb, e.from, t0, u, 1, col || GREEN, sw); sigLane = 0; }
          else sigLand(kb, t0, e.from, col || GREEN, ku, sw);
          return e.t < life;
        }
        if (tier === 1) {
          // one thick bolt on a low arc, so it reads even though it flies away from the camera
          t3.copy(e.from); t5.lerpVectors(t3, t0, 0.5).add(t4.set(e.side * 1.6 * sc, 3.2 * sc, 0));
          const hd = clamp(ease(u), 0, 1), tl = clamp(ease(u - 0.4), 0, 1);
          if (u < 1) {
            for (let i = 0; i <= 8; i++) {
              const s2 = tl + (hd - tl) * i / 8;
              t7.set(0, 0, 0).addScaledVector(t3, (1 - s2) * (1 - s2)).addScaledVector(t5, 2 * s2 * (1 - s2)).addScaledVector(t0, s2 * s2);
              if (i) { seg(t6, t7, 1.0 * sc, col || GREEN, 0.55); seg(t6, t7, 0.32 * sc, WHITE, 1.5); }
              t6.copy(t7);
            }
            spawn(t6, _pv.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)), col || GREEN, 0.5, 0.35, G.dot, { drag: 3 });
          } else circle(t0, t3.subVectors(e.from, t0).normalize(), 1 + (1 - ku) * 2.4, 0.12, col || GREEN, 1.2 * ku, 20);
        } else if (tier === 2) {
          // two beams that curve in from either side and meet on the target
          for (const side of [-1, 1]) {
            t3.copy(e.from).add(t4.set(side * 1.1 * sc, 0.5 * sc, 0));
            t5.lerpVectors(t3, t0, 0.5).add(t4.set(side * 2.4 * sc, 1.6 * sc, 0));
            const n = 8, hd = clamp(ease(u), 0, 1), tl = clamp(ease(u - 0.35), 0, 1);
            let has = false;
            for (let i = 0; i <= n; i++) {
              const s = tl + (hd - tl) * i / n;
              t7.set(0, 0, 0).addScaledVector(t3, (1 - s) * (1 - s)).addScaledVector(t5, 2 * s * (1 - s)).addScaledVector(t0, s * s);
              if (has) { seg(t6, t7, 0.8 * sc, col || (side < 0 ? GREEN : CYAN), 0.5 * ku); seg(t6, t7, 0.26 * sc, WHITE, 1.4 * ku); }
              t6.copy(t7); has = true;
            }
          }
          if (u >= 1) circle(t0, t3.subVectors(e.from, t0).normalize(), 1.2 + (1 - ku) * 3, 0.1, col || CYAN, ku, 24);
        } else {
          // rail shot: a straight beam that is there at once, rings along it, then fades
          const k = clamp(1 - e.t / life, 0, 1);
          const wide = (tier >= 4 ? 2.2 : 1.5) * sc;
          seg(e.from, t0, wide, col || GREEN, 0.45 * k);
          seg(e.from, t0, wide * 0.28, WHITE, 1.6 * k);
          t3.subVectors(t0, e.from); const len = t3.length(); t3.divideScalar(len);
          const rings = tier >= 4 ? 7 : 5;
          for (let i = 1; i <= rings; i++) circle(t4.copy(e.from).addScaledVector(t3, len * i / (rings + 1)), t3, 0.9 + (1 - k) * (tier >= 4 ? 3 : 2), 0.12, col || GREEN, 1.2 * k, 16, i);
          if (tier >= 4) {
            // a spiral wrapped round the beam
            _u.copy(Math.abs(t3.y) > 0.9 ? Z : UP).cross(t3).normalize(); _v.copy(t3).cross(_u).normalize();
            for (let i = 0; i <= 36; i++) {
              const s = i / 36, a = s * Math.PI * 14 + e.t * 30;
              t7.copy(e.from).addScaledVector(t3, len * s).addScaledVector(_u, Math.cos(a) * 0.9).addScaledVector(_v, Math.sin(a) * 0.9);
              if (i) seg(t6, t7, 0.2, col || CYAN, 1.3 * k);
              t6.copy(t7);
            }
            if (tier >= 5) for (let i = 0; i <= 36; i++) {
              // ZERO LIMIT: a second, wider helix turning the other way
              const s = i / 36, a = -s * Math.PI * 10 - e.t * 36 + Math.PI;
              t7.copy(e.from).addScaledVector(t3, len * s).addScaledVector(_u, Math.cos(a) * 1.6).addScaledVector(_v, Math.sin(a) * 1.6);
              if (i) seg(t6, t7, 0.14, WHITE, 1.1 * k);
              t6.copy(t7);
            }
            if (e.t < 0.02) circle(t0, t3, tier >= 5 ? 6 : 4, 0.2, WHITE, 1, 28);
          }
        }
        if (kb) sigTrail(kb, e.from, t0, e.t, clamp(1 - e.t / life, 0, 1), col || GREEN, (1 + 0.25 * tier) * sw);
        return e.t < life;
      };
      return e;
    }

    // ---------- keyboard signatures (Gid, 25 Nov 2026; six more and Art's boards 28 Nov) ----------
    // The keyboard you own changes your shot, so each board in the shop leaves its own mark. Looks
    // only: damage, timing and where a shot lands are the same for every board. Boards and their
    // colours are listed in js/app/kb-shots.js (KbShots); a board of Art's fires one of these styles
    // in its own colours (pal).
    //   slab     the free board: the plain shots above
    //   compact  Needles: thin bolts that fly three at a time
    //   split    Twin: shots leave from both halves and cross on the target
    //   arc      Storm: shots fly as forked lightning
    //   type     Ink: glossy black type slugs on a low arc that splat into flying drops
    //   comet    Rainbow: a comet whose tail runs through the colours, sparkles shed behind it
    //   laser    Pin: a hair-thin beam there at once, a reticle closing on the target, the burst a beat later
    //   grid     Grid: a 3 by 3 block of squares in formation that breaks into a lattice on the target
    //   ring     Click: shockwave rings that pulse down the line and boom on the target
    //   mag      Magnet: the shot swings wide toward the camera, field loops round it, and snaps in
    const KB_SIG = { compact: 1, split: 1, arc: 1, type: 1, comet: 1, laser: 1, grid: 1, ring: 1, mag: 1 };
    const sigCache = {};
    // a keyboard id to { style, pal: [Color x3] | null, crystal }, or null for the plain Slab
    function sigOf(kb) {
      if (!kb || kb === 'slab') return null;
      if (sigCache[kb] !== undefined) return sigCache[kb];
      const r = window.KbShots ? KbShots.resolve(kb) : { style: kb, pal: null };
      return (sigCache[kb] = KB_SIG[r.style] ? { id: kb, style: r.style, pal: r.pal ? r.pal.map(h => C(h)) : null, crystal: !!r.crystal } : null);
    }
    const INK = C('#07080b'), MAGN = C('#ff4d5e'), MAGS = C('#3ee6ff');
    const sigPts = [], sigPts2 = [], _sa = new V(), _sb = new V(), _sc = new V(), _sd = new V(), _sv = new V(), _se = new V(), _sf = new V(), _sg = new V(), _c2 = new THREE.Color(), _c3 = new THREE.Color();
    const halfOf = (from, side, w, out) => out.copy(from).add(_sd.set(side * 0.32 * w, 0, 0));
    const pc = (S, i, col) => (S.pal ? S.pal[i] : i === 0 ? col : WHITE);
    // an orthonormal frame round direction d: su across, sv2 the other way
    const su = new V(), sv2 = new V();
    function frameOf(d) { su.copy(Math.abs(d.y) > 0.9 ? Z : UP).cross(d).normalize(); sv2.copy(d).cross(su).normalize(); }
    // a frame in the screen's plane at `at`: su across the travel direction d, sv2 along it, scam toward the camera
    const scam = new V();
    function camFrame(at, d) {
      scam.subVectors(camera.position, at).normalize();
      su.crossVectors(scam, d); if (su.lengthSq() < 1e-4) su.copy(Math.abs(scam.y) > 0.9 ? Z : UP).cross(scam);
      su.normalize(); sv2.crossVectors(su, scam).normalize();
    }
    // the side the magnet swings to: across the line, toward the camera
    // the side the magnet swings to: across the line as the camera sees it, downward, so it passes
    // under the word; flying away from the camera (World Boss) it swings sideways instead
    function magSide(a, b, out) {
      _se.subVectors(b, a).normalize();
      _sf.lerpVectors(a, b, 0.5).sub(camera.position).negate().normalize();
      out.crossVectors(_se, _sf);
      if (out.lengthSq() < 0.05) out.copy(UP).cross(_se);
      if (out.lengthSq() < 1e-4) out.set(1, 0, 0);
      out.normalize();
      if (out.y > 0.05 || (Math.abs(out.y) <= 0.05 && out.x < 0)) out.negate();
      return out;
    }
    // the new boards' shots speed up as they fly, like a thrown word (the duel's letters fly the same way)
    const accel = u => Math.pow(clamp(u, 0, 1), 1.3);
    const rainbow = (h, out) => out.setHSL(((h % 1) + 1) % 1, 1, 0.6);
    // a point on a board's flight path at s (0..1): type and comet ride a low arc, mag swings wide
    let sigLane = 0;   // opt.lane on a shot: how far below (negative) the word the board's shot flies, at its middle
    function sigPath(S, a, b, s, w, out) {
      out.lerpVectors(a, b, s);
      const arc = Math.sin(Math.PI * clamp(s, 0, 1));
      if (S.style === 'type') out.y += arc * 0.9 * w;
      else if (S.style === 'comet') out.y += arc * 1.4 * w;
      else if (S.style === 'grid') out.y += arc * 0.3 * w;
      else if (S.style === 'mag') { const L = a.distanceTo(b); magSide(a, b, _sg); out.addScaledVector(_sg, Math.sin(Math.PI * Math.pow(clamp(s, 0, 1), 0.8)) * Math.min(L * 0.16, 1.5 * w)); }
      if (sigLane && S.style !== 'mag') out.y += sigLane * arc;
      return out;
    }
    // a hollow square of side z at c, in the plane of su and sv2
    const _q1 = new V(), _q2 = new V();
    function square(c, z, col, k, rot = 0, wd = 0.05) {
      const R = z * Math.SQRT1_2;
      for (let i = 0; i < 4; i++) {
        const q0 = rot + Math.PI / 4 + i * Math.PI / 2, q1 = q0 + Math.PI / 2;
        _q1.copy(c).addScaledVector(su, Math.cos(q0) * R).addScaledVector(sv2, Math.sin(q0) * R);
        _q2.copy(c).addScaledVector(su, Math.cos(q1) * R).addScaledVector(sv2, Math.sin(q1) * R);
        seg(_q1, _q2, wd, col, k);
      }
    }

    // a bolt from a to b with its head at u (0..1), fading by k
    function sigBolt(S, a, b, u, k, col, w = 1) {
      const kb = S.style;
      if (kb === 'compact') {
        for (let i = 0; i < 3; i++) {
          const ui = (u - i * 0.16) / 0.68;
          if (ui <= 0) continue;
          const h = Math.min(1, ui), tl = Math.max(0, Math.min(1, ui) - 0.3);
          _sc.set((i - 1) * 0.9 * w, (i === 1 ? 0.6 : -0.2) * w, 0);   // spread wide at the board, meeting on the target
          _sa.lerpVectors(a, b, ease(h)).addScaledVector(_sc, 1 - ease(h));
          _sb.lerpVectors(a, b, ease(tl)).addScaledVector(_sc, 1 - ease(tl));
          seg(_sb, _sa, 0.3 * w, col, 0.6 * k); seg(_sb, _sa, 0.09 * w, WHITE, 1.7 * k);
        }
      } else if (kb === 'split') {
        const hd = ease(clamp(u, 0, 1)), tl = ease(clamp(u - 0.4, 0, 1));
        for (const sd of [-1, 1]) {
          halfOf(a, sd, w, t3);
          t5.lerpVectors(t3, b, 0.5).add(_sv.set(sd * 1.5 * w, 1.1 * w, 0));
          _c2.copy(col).lerp(WHITE, sd > 0 ? 0.35 : 0);
          for (let i = 0; i <= 8; i++) {
            const s2 = tl + (hd - tl) * i / 8;
            t7.set(0, 0, 0).addScaledVector(t3, (1 - s2) * (1 - s2)).addScaledVector(t5, 2 * s2 * (1 - s2)).addScaledVector(b, s2 * s2);
            if (i) { seg(t6, t7, 0.5 * w, _c2, 0.55 * k); seg(t6, t7, 0.15 * w, WHITE, 1.4 * k); }
            t6.copy(t7);
          }
        }
      } else if (kb === 'arc') {
        // forked lightning, redrawn every frame so it crackles; held still under reduced motion
        _sa.lerpVectors(a, b, ease(clamp(u, 0, 1)));
        const pts = jag(a, _sa, 10, reduce ? 0 : 0.09, sigPts);
        // brightness capped (polish 28 Nov): the white core and its forks used to bloom over the target's side of the screen
        line(pts, 0.3 * w, col, 0.7 * k); line(pts, 0.08 * w, WHITE, 1.25 * k);
        if (!reduce && pts.length > 5) {
          const j = 3 + Math.floor(Math.random() * (pts.length - 5));
          _sb.copy(pts[j]).add(_sv.set(rnd(-1, 1), rnd(-0.4, 1), rnd(-0.6, 0.6)).multiplyScalar(1.3 * w));
          line(jag(pts[j], _sb, 4, 0.25, sigPts2), 0.07 * w, col, 1.0 * k);
        }
      } else if (kb === 'type') {
        // three slugs one behind the other, like letters struck in a row, each a wet black drop
        // with a thin ring of the shot's colour so it reads against the dark arena
        const ink = S.pal ? _c3.copy(S.pal[0]).multiplyScalar(0.55) : INK, rim = pc(S, S.pal ? 1 : 0, col);
        const hd = accel(u);
        for (let i = 0; i < 3; i++) {
          const s = hd - i * 0.07;
          if (s <= 0) continue;
          sigPath(S, a, b, s, w, _sa); sigPath(S, a, b, Math.max(0, s - 0.04), w, _sb);
          _sv.subVectors(_sa, _sb); if (_sv.lengthSq() < 1e-6) _sv.subVectors(b, a); _sv.normalize();
          const r = (0.5 - i * 0.13) * w;
          drop(_sa, _sv, r, r * (2.1 - i * 0.35), ink);
          circle(_sa, _sd.subVectors(camera.position, _sa).normalize(), r * 1.3, 0.05 * w, rim, 1.2 * k, 12, clock * 6 + i);
          if (i === 0) { flare(_sa, rim, 1.1 * w, 0.05, 0.5, 0.1); seg(_sb.copy(_sa).addScaledVector(_sv, -1.6 * w), _sa, 0.06 * w, rim, 0.7 * k); }
        }
        if (!reduce && u < 1 && Math.random() < 0.55) { sigPath(S, a, b, Math.max(0, hd - 0.05), w, _sa); puff(_sa, _sv.set(rnd(-0.3, 0.3), -0.6, rnd(-0.3, 0.3)), ink, 0.9 * w, 0.6, 0.6); }
      } else if (kb === 'comet') {
        // a white-hot head, a tail that runs through the colours (or the board's two), sparkles shed
        const hd = accel(u), tl = Math.max(0, hd - 0.42), N = 16;
        sigPath(S, a, b, tl, w, _sb);
        for (let i = 1; i <= N; i++) {
          const f = i / N;
          sigPath(S, a, b, tl + (hd - tl) * f, w, _sa);
          if (S.pal) _c2.copy(S.pal[1]).lerp(S.pal[0], f); else rainbow(f * 0.85 - clock * 1.6, _c2);
          seg(_sb, _sa, (0.1 + 0.55 * f) * w, _c2, (0.45 + 0.6 * f) * k);
          seg(_sb, _sa, (0.04 + 0.12 * f) * w, _c3.copy(_c2).lerp(WHITE, 0.5), (0.6 + 0.6 * f) * k);
          _sb.copy(_sa);
        }
        flare(_sa, WHITE, 0.55 * w, 0.05, 1, 0.1);
        flare(_sa, S.pal ? S.pal[0] : rainbow(-clock * 1.6, _c2), 1.2 * w, 0.06, 0.6, 0.1);
        if (!reduce && u < 1) for (let j = 0; j < 2; j++) spawn(_sa, _pv.set(rnd(-1, 1), rnd(-0.5, 1.2), rnd(-1, 1)).multiplyScalar(2.2 * w), S.pal ? S.pal[2] : rainbow(Math.random(), _c3), 0.36 * w, 0.5, G.star, { drag: 2.5, grav: 2 });
      } else if (kb === 'laser') {
        // the beam is there at once, hair thin; a reticle closes on the target while it flies
        const kk = k * (0.85 + 0.15 * Math.sin(clock * 90)), c1 = pc(S, 0, col);
        seg(a, b, 0.22 * w, c1, 0.5 * kk);
        seg(a, b, 0.045 * w, S.pal ? _c2.copy(c1).lerp(WHITE, 0.45) : WHITE, 2 * kk);
        flare(a, c1, 0.6 * w, 0.05, 0.8, 0.1);
        _sv.subVectors(a, b).normalize(); frameOf(_sv);
        const R = (0.25 + 1.4 * (1 - ease(clamp(u, 0, 1)))) * w, rot = clock * 3 + u * 2;
        for (let i = 0; i < 4; i++) {
          const q = rot + i * Math.PI / 2;
          _sa.copy(b).addScaledVector(su, Math.cos(q) * R).addScaledVector(sv2, Math.sin(q) * R);
          _sb.copy(b).addScaledVector(su, Math.cos(q) * (R + 0.45 * w)).addScaledVector(sv2, Math.sin(q) * (R + 0.45 * w));
          seg(_sa, _sb, 0.05 * w, i % 2 ? WHITE : c1, 1.6 * k);
        }
        circle(b, _sv, R * 0.8, 0.03 * w, c1, 0.9 * k, 24, -rot);
        flare(b, WHITE, (0.3 + 0.9 * u) * w, 0.05, 1.2, 0.1);
      } else if (kb === 'grid') {
        // a 3 by 3 block of squares facing the camera, the middle one leading in the board's accent
        const hd = accel(u), c1 = pc(S, 0, col), lead = S.pal ? S.pal[1] : WHITE;
        sigPath(S, a, b, hd, w, _sc); _sv.subVectors(b, a).normalize(); camFrame(_sc, _sv);
        const sp = 0.42 * w, z = 0.3 * w, conv = 1 - 0.35 * Math.pow(hd, 3);   // the block tightens as it arrives
        for (let r = -1; r <= 1; r++) for (let c = -1; c <= 1; c++) {
          const lag = (Math.abs(r) + Math.abs(c)) * 0.025, s = Math.max(0, hd - lag);
          sigPath(S, a, b, s, w, _sd).addScaledVector(su, c * sp * conv).addScaledVector(sv2, r * sp * conv);
          const ctr = !r && !c, cc = ctr ? lead : c1;
          square(_sd, z * (ctr ? 1.15 : 1), cc, (ctr ? 1.8 : 1.3) * k, 0, 0.055 * w);
          panel(_sd, camera.position, z * 0.78, z * 0.78, cc, 0.22 * k);
          _se.copy(_sd).addScaledVector(_sv, -0.9 * w);
          seg(_se, _sd, 0.035 * w, cc, 0.5 * k);
        }
      } else if (kb === 'ring') {
        // rings that pulse down the line like the sound of a click, the oldest biggest and faintest
        const hd = accel(u), c1 = pc(S, 0, col), c2 = S.pal ? S.pal[1] : WHITE;
        _sv.subVectors(b, a).normalize();
        for (let i = 0; i < 4; i++) {
          const s = hd - i * 0.11;
          if (s <= 0) continue;
          sigPath(S, a, b, s, w, _sa);
          const r = (0.28 + i * 0.2 + 0.05 * Math.sin(clock * 40 - i)) * w, kk = (1 - i * 0.22) * k;
          circle(_sa, _sv, r, 0.07 * w, c1, 1.3 * kk, 18, clock * 4);
          if (i < 2) circle(_sa, _sv, r * 0.8, 0.03 * w, c2, 1.2 * kk, 14, -clock * 4);
        }
        sigPath(S, a, b, hd, w, _sa);
        flare(_sa, c2, 1.1 * w, 0.05, 1.1, 0.1);
        seg(_sb.copy(_sa).addScaledVector(_sv, -0.5 * w), _sa, 0.08 * w, WHITE, 1.6 * k);
      } else if (kb === 'mag') {
        // a bright core with two poles orbiting it, field loops round it, swinging wide onto the target
        const hd = accel(u), c1 = pc(S, 0, col), c2 = S.pal ? S.pal[1] : MAGN, c3 = S.pal ? S.pal[2] : MAGS, N = 14, tl = Math.max(0, hd - 0.35);
        sigPath(S, a, b, tl, w, _sb);
        for (let i = 1; i <= N; i++) {
          const f = i / N;
          sigPath(S, a, b, tl + (hd - tl) * f, w, _sa);
          seg(_sb, _sa, (0.05 + 0.32 * f) * w, c1, (0.25 + 0.5 * f) * k);
          seg(_sb, _sa, 0.08 * f * w, WHITE, 1.3 * f * k);
          if (i < N) _sb.copy(_sa);
        }
        _sv.subVectors(_sa, _sb).normalize(); camFrame(_sa, _sv);
        flare(_sa, c1, 1.3 * w, 0.05, 0.9, 0.1); flare(_sa, WHITE, 0.5 * w, 0.05, 1.2, 0.1);
        for (const [sd, pcol] of [[1, c2], [-1, c3]]) {
          const q = clock * 14 + (sd > 0 ? 0 : Math.PI);
          _sd.copy(_sa).addScaledVector(su, Math.cos(q) * 0.42 * w).addScaledVector(sv2, Math.sin(q) * 0.42 * w);
          flare(_sd, pcol, 0.45 * w, 0.05, 1.3, 0.1); seg(_sa, _sd, 0.03 * w, pcol, 0.8 * k);
          // a field loop either side of the core, facing the camera
          for (const rr of [0.35, 0.6]) {
            _se.copy(_sa).addScaledVector(su, sd * rr * w);
            circle(_se, scam, rr * w, 0.045 * w, sd > 0 ? c2 : c3, 1.3 * k, 14, clock * 5 * sd, 0.72);
          }
        }
      }
    }
    // the mark a board's shot leaves where it lands, drawn every frame and fading by k
    function sigLand(S, at, from, col, k, w = 1) {
      const kb = S.style;
      _sv.subVectors(from, at).normalize();
      if (kb === 'compact') for (let i = 0; i < 3; i++) circle(_sa.copy(at).add(_sd.set((i - 1) * 0.5 * w, (i === 1 ? 0.4 : -0.2) * w, 0)), _sv, (0.3 + (1 - k) * 1.2) * w, 0.07, i === 1 ? WHITE : col, 1.3 * k, 6, i);
      else if (kb === 'split') for (const sd of [-1, 1]) { _sb.copy(_sv).add(_sd.set(sd * 0.5, 0, 0)).normalize(); circle(at, _sb, (0.8 + (1 - k) * 2.4) * w, 0.1, sd > 0 ? WHITE : col, 1.2 * k, 22); }
      else if (kb === 'arc') {
        circle(at, _sv, (0.7 + (1 - k) * 1.8) * w, 0.08, col, 0.85 * k, 20);
        if (!reduce && k > 0.35) for (let i = 0; i < 4; i++) {
          _sb.copy(at).add(_sd.set(rnd(-1, 1), rnd(-1, 1), rnd(-0.5, 0.5)).normalize().multiplyScalar(rnd(1.2, 2.2) * w));
          line(jag(at, _sb, 4, 0.3, sigPts2), 0.06 * w, i === 1 ? WHITE : col, 0.9 * k);
        }
      } else if (kb === 'type') circle(at, _sv, (0.5 + (1 - k) * 1.6) * w, 0.06 * w, pc(S, S.pal ? 1 : 0, col), 1.1 * k, 24);
      else if (kb === 'comet') {
        for (let i = 0; i < 7; i++) { if (S.pal) _c2.copy(S.pal[i % 2]); else rainbow(i / 7 - clock, _c2); circle(at, _sv, (0.6 + (1 - k) * 2.2) * w, 0.09 * w, _c2, 1.3 * k, 28, i / 7 * Math.PI * 2 + (1 - k) * 2, 1 / 7); }
      } else if (kb === 'laser') {
        seg(from, at, 0.04 * w, WHITE, 1.4 * k * k * k);   // the beam lingers for a blink
      } else if (kb === 'grid') {
        // the block breaks into a lattice on the target, spreading as it fades
        const c1 = pc(S, 0, col); camFrame(at, _sd.set(1, 0, 0));
        const sp = (0.42 + (1 - k) * 0.9) * w, n = 2, L = sp * n;
        for (let i = -n; i <= n; i++) {
          _sa.copy(at).addScaledVector(su, i * sp).addScaledVector(sv2, -L); _sb.copy(at).addScaledVector(su, i * sp).addScaledVector(sv2, L); seg(_sa, _sb, 0.04 * w, c1, 1.1 * k * (1 - Math.abs(i) * 0.25));
          _sa.copy(at).addScaledVector(sv2, i * sp).addScaledVector(su, -L); _sb.copy(at).addScaledVector(sv2, i * sp).addScaledVector(su, L); seg(_sa, _sb, 0.04 * w, c1, 1.1 * k * (1 - Math.abs(i) * 0.25));
        }
        square(at, 0.4 * w * (1 + (1 - k)), S.pal ? S.pal[1] : WHITE, 1.6 * k, (1 - k) * 1.5, 0.07 * w);
      } else if (kb === 'ring') {
        circle(at, _sv, (0.5 + ease(1 - k) * 3) * w, 0.1 * w * k + 0.02, pc(S, 0, col), 1.4 * k, 28);
        if (k < 0.85) circle(at, _sv, (0.3 + ease((0.85 - k) / 0.85) * 2.2) * w, 0.05 * w, S.pal ? S.pal[1] : WHITE, 1.2 * k, 22);
      } else if (kb === 'mag') {
        // the field loops snap shut onto the target
        const c2 = S.pal ? S.pal[1] : MAGN, c3 = S.pal ? S.pal[2] : MAGS; camFrame(at, _sv);
        for (const [rr, kk] of [[(0.6 + 1.8 * k) * w, 1.6 * k], [(0.35 + 1.1 * k) * w, 1.3 * k]]) for (const sd of [1, -1]) {
          _se.copy(at).addScaledVector(su, sd * rr); circle(_se, scam, rr, 0.06 * w, sd > 0 ? c2 : c3, kk, 18, clock * 8 * sd, 0.8);
        }
      }
    }
    // the moment a board's shot lands, once: the splat, the delayed burst, the snap
    function sigHit(S, at, from, col, w = 1) {
      const kb = S.style;
      _sv.subVectors(from, at).normalize();
      if (kb === 'type') {
        const ink = S.pal ? C('#000').copy(S.pal[0]).multiplyScalar(0.55) : INK, rim = pc(S, S.pal ? 1 : 0, col).clone(), spark = pc(S, S.pal ? 2 : 0, col).clone();
        const e = add({ at: at.clone().addScaledVector(_sv, 0.9 * w), n: _sv.clone().add(_sd.subVectors(camera.position, at).normalize()).normalize(), d: [] });   // on the near face of the target, not inside it
        frameOf(e.n);
        for (let i = 0; i < (reduce ? 7 : 14); i++) {
          const q = i / 14 * Math.PI * 2 + rnd(-0.2, 0.2), sp = rnd(5, 11) * w;
          e.d.push({ p: e.at.clone(), v: new V().addScaledVector(su, Math.cos(q) * sp).addScaledVector(sv2, Math.sin(q) * sp).addScaledVector(e.n, rnd(0.5, 2.5) * w).add(_sd.set(0, 3 * w, 0)), r: rnd(0.16, 0.34) * w });
        }
        e.update = dt => {
          const u = e.t / 0.95; if (u >= 1) return false;
          // the splat itself: a flattened drop facing the shooter that spreads, then shrinks away
          const R = 1.05 * w * ease(Math.min(1, e.t / 0.06)) * (u < 0.6 ? 1 : 1 - (u - 0.6) / 0.4);
          drop(e.at, e.n, R, R * 0.14, ink);
          for (const d of e.d) {
            d.v.y -= 16 * dt; d.p.addScaledVector(d.v, dt);
            _sd.copy(d.v); const sp = _sd.length(); _sd.divideScalar(sp || 1);
            drop(d.p, _sd, d.r * (1 - u * 0.7), d.r * (1 + sp * 0.06) * (1 - u * 0.5), ink);
          }
          return true;
        };
        shock(at, rim, 0.3 * w, 2.2 * w, 0.32, 0.08 * w, e.n, 1.3);
        if (!reduce) burst(at, 10, 5 * w, spark, 0.22 * w, 0.4, G.dot, { drag: 2.5 });
        smoke(at, 3, ink, 1.3 * w, 0.8, { speed: 2 * w, alpha: 0.55, tint: 0.9 });
      } else if (kb === 'comet') {
        if (!reduce) for (let i = 0; i < 22; i++) { _pv.set(rnd(-1, 1), rnd(-0.6, 1.2), rnd(-1, 1)).normalize().multiplyScalar(rnd(3, 8) * w); spawn(at, _pv, S.pal ? S.pal[i % 3] : rainbow(i / 22, _c3), rnd(0.25, 0.45) * w, rnd(0.4, 0.8), G.star, { drag: 2.4, grav: 3 }); }
        flare(at, WHITE, 1.8 * w, 0.12, 1.0, 0.4);
      } else if (kb === 'laser') {
        // a beat after the pin lands: the burst, a lens star across it, and crystal shards on the Diamond
        const c1 = pc(S, 0, col).clone(), crys = S.crystal;
        const e = add({ at: at.clone(), n: _sv.clone(), boom: false, sh: [] });
        e.update = dt => {
          const D = 0.09;
          if (e.t < D) { flare(e.at, WHITE, (0.4 + e.t / D * 0.5) * w, 0.05, 1.2, 0.1); return true; }
          if (!e.boom) {
            e.boom = true;
            // kept small (polish 28 Nov): a 5-unit flare washed the whole target side of the screen
            flare(e.at, WHITE, 1.6 * w, 0.1, 1.1, 0.3); flare(e.at, c1, 3 * w, 0.24, 0.55, 0.6);
            shock(e.at, c1, 0.3 * w, 3 * w, 0.3, 0.07 * w, null, 1.4);
            if (!reduce) burst(e.at, 18, 9 * w, c1, 0.26 * w, 0.4, crys ? G.shard : G.star, { drag: 3 });
            light(_sa.copy(e.at).addScaledVector(e.n, 3), c1, 0.12, 0.16);   // a step back toward the shooter: right on the target it lit the whole body white
            juice('shake', 0.12);
            if (crys) for (let i = 0; i < 7; i++) e.sh.push({ p: e.at.clone(), v: _sd.set(rnd(-1, 1), rnd(-0.5, 1.2), rnd(-1, 1)).normalize().multiplyScalar(rnd(4, 7) * w).clone(), s: rnd(0, 6) });
          }
          const u = (e.t - D) / (crys ? 0.6 : 0.35); if (u >= 1) return false;
          frameOf(_sd.subVectors(camera.position, e.at).normalize());
          const L = (1.2 + 2.6 * ease(u)) * w, k = 1 - u;
          seg(_sa.copy(e.at).addScaledVector(su, -L), _sb.copy(e.at).addScaledVector(su, L), 0.05 * w, WHITE, 1.8 * k);
          seg(_sa.copy(e.at).addScaledVector(sv2, -L * 0.6), _sb.copy(e.at).addScaledVector(sv2, L * 0.6), 0.04 * w, c1, 1.6 * k);
          for (const s of e.sh) { s.v.y -= 9 * dt; s.p.addScaledVector(s.v, dt); _se.copy(s.v).normalize(); crystal(s.p, _se, 1.0 * w * Math.sqrt(k), 0.17 * w, c1, 1.4 * k, s.s); }
          return true;
        };
      } else if (kb === 'grid') {
        if (!reduce) burst(at, 16, 6 * w, pc(S, 0, col), 0.34 * w, 0.5, G.box, { drag: 2.2 });
        flare(at, S.pal ? S.pal[1] : WHITE, 1.6 * w, 0.1, 0.9, 0.3);
      } else if (kb === 'ring') {
        const c1 = pc(S, 0, col);
        shock(at, c1, 0.4 * w, 4 * w, 0.4, 0.12 * w, null, 1.6);
        flare(at, WHITE, 1.6 * w, 0.08, 1.0, 0.2);
        juice('shake', 0.1);
      } else if (kb === 'mag') {
        // sparks pulled in from all round, then a pop
        const c2 = S.pal ? S.pal[1] : MAGN, c3 = S.pal ? S.pal[2] : MAGS;
        if (!reduce) for (let i = 0; i < 18; i++) {
          _sd.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize().multiplyScalar(2.2 * w);
          spawn(_sa.copy(at).add(_sd), _pv.copy(_sd).multiplyScalar(-4.2), i % 2 ? c2 : c3, 0.26 * w, 0.24, G.dot, { drag: 0.5 });
        }
        flare(at, pc(S, 0, col), 2 * w, 0.16, 0.85, 0.5);
        shock(at, pc(S, 0, col), 2.2 * w, 0.2 * w, 0.22, 0.06 * w, null, 1.3);   // the field closes in
      }
    }
    // laid over a big shot (twin beam, rail, overload) while it lasts
    function sigTrail(S, a, b, t, k, col, w = 1) {
      if (k <= 0) return;
      const kb = S.style;
      if (kb === 'compact') {
        // needles racing down the beam
        for (let i = 0; i < 4; i++) {
          const u = (t * 5 + i / 4) % 1;
          _sc.set(Math.cos(i * 1.7), Math.sin(i * 1.7), 0).multiplyScalar(0.45 * w);
          _sa.lerpVectors(a, b, Math.min(1, u + 0.12)).add(_sc); _sb.lerpVectors(a, b, u).add(_sc);
          seg(_sb, _sa, 0.08 * w, i % 2 ? WHITE : col, 1.5 * k);
        }
      } else if (kb === 'split') {
        // a thin beam from each half beside the main one
        for (const sd of [-1, 1]) { halfOf(a, sd, w * 1.4, _sa); seg(_sa, b, 0.14 * w, sd > 0 ? WHITE : col, 0.9 * k); }
      } else if (kb === 'arc') {
        // lightning crawling along the beam
        line(jag(a, b, 14, reduce ? 0 : 0.05, sigPts), 0.07 * w, WHITE, 0.95 * k);
      } else if (kb === 'type') {
        // ink dripping off the beam
        const ink = S.pal ? _c3.copy(S.pal[0]).multiplyScalar(0.55) : INK;
        for (let i = 0; i < 5; i++) { const f = (t * 2.2 + i * 0.37) % 1; _sa.lerpVectors(a, b, 0.15 + i * 0.17); _sa.y -= f * f * 2.4 * w; drop(_sa, UP, 0.11 * w * (1 - f * 0.5), 0.2 * w, ink); }
      } else if (kb === 'comet') {
        for (let i = 0; i < 6; i++) { const u = (t * 3 + i / 6) % 1; _sa.lerpVectors(a, b, u); _sb.lerpVectors(a, b, Math.min(1, u + 0.08)); if (S.pal) _c2.copy(S.pal[i % 2]); else rainbow(i / 6, _c2); seg(_sa, _sb, 0.3 * w, _c2, 1.3 * k); }
      } else if (kb === 'laser') {
        _sv.subVectors(b, a).normalize(); frameOf(_sv);
        for (const sd of [-1, 1]) seg(_sa.copy(a).addScaledVector(su, sd * 0.3 * w), _sb.copy(b).addScaledVector(su, sd * 0.3 * w), 0.03 * w, WHITE, 1.6 * k);
      } else if (kb === 'grid') {
        _sv.subVectors(b, a).normalize(); frameOf(_sv);
        for (let i = 0; i < 5; i++) square(_sa.lerpVectors(a, b, (t * 4 + i / 5) % 1), 0.6 * w, i ? pc(S, 0, col) : WHITE, 1.4 * k, 0, 0.05 * w);
      } else if (kb === 'ring') {
        _sv.subVectors(b, a).normalize();
        for (let i = 0; i < 4; i++) circle(_sa.lerpVectors(a, b, (t * 3 + i / 4) % 1), _sv, 0.5 * w, 0.05 * w, i % 2 ? WHITE : pc(S, 0, col), 1.4 * k, 22);
      } else if (kb === 'mag') {
        _sv.subVectors(b, a); const len = _sv.length(); _sv.divideScalar(len || 1); frameOf(_sv);
        for (const ph of [0, Math.PI]) for (let i = 0; i <= 24; i++) {
          const s = i / 24, q = s * Math.PI * 6 + t * 16 + ph;
          t7.copy(a).addScaledVector(_sv, len * s).addScaledVector(su, Math.cos(q) * 0.6 * w).addScaledVector(sv2, Math.sin(q) * 0.6 * w);
          if (i && i % 2) seg(t6, t7, 0.06 * w, ph ? MAGS : MAGN, 1.2 * k);
          t6.copy(t7);
        }
      }
    }

    // ---------- the charge orb and its release (Gid, 24 Nov 2026) ----------
    // Fast typing used to fire one small bolt per word. Words now feed an orb in front of
    // the player, and the orb winds up and fires one attack whose size follows how much
    // went in. The tier (the combo) sets the colours.
    // each combo level shoots in its own colour (Combat.TIERS)
    const TIER_COL = Combat.TIERS.map(x => (x.color ? C(x.color) : GREEN));
    const TOP = TIER_COL.length - 1;
    const coreSpr = new THREE.Sprite(own(new THREE.SpriteMaterial({ map: glowTex, color: '#ffffff', blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0, fog: false })));
    coreSpr.visible = false; coreSpr.renderOrder = 8; root.add(coreSpr);
    const chg = { on: false, at: new V(), L: 0, show: 0, tier: 0, sh: null, spin: 0, wind: 0, pull: -1, hush: 0 };
    let specialOn = false;
    function charge(at, level, tier = 0) {
      chg.at.copy(at); chg.L = clamp(level, 0, 1); chg.tier = clamp(tier | 0, 0, TOP);
      if (chg.L > 0 && !chg.on) { chg.on = true; chg.show = 0; }
    }
    function feed(from, at, kb) {
      const col = TIER_COL[chg.tier];
      kb = sigOf(kb);
      if (kb) {
        const a = from.clone(), b = at.clone(), f = add({});
        f.update = () => { const u = f.t / 0.16; if (u < 1) sigBolt(kb, a, b, u, 1, col, 0.45); else { if (!f.hit) { f.hit = true; sigHit(kb, b, a, col, 0.35); } sigLand(kb, b, a, col, 1 - (u - 1) / 0.6, 0.35); } return u < 1.6; };
      }
      if (chg.pull < 0) { chg.pull = pulls.length; pulls.push({ at: chg.at, k: 0, swirl: 0 }); }
      const a = pulls[chg.pull]; a.k = 60; a.swirl = 6;
      for (let k = 0; k < (reduce ? 4 : 10); k++) {
        _pv.set(rnd(-1, 1), rnd(0.2, 1.2), rnd(-0.6, 0.6)).multiplyScalar(4);
        const o = kb && kb.style === 'split' ? halfOf(from, k % 2 ? 1 : -1, 1.6, t0) : t0.copy(from);
        spawn(o.add(t1.set(rnd(-0.6, 0.6), rnd(-0.2, 0.4), 0)), _pv, k % 3 ? col : WHITE, 0.32, 0.9, k % 2 ? G.one : G.zero, { pull: chg.pull });
      }
    }
    function drawCharge(dt) {
      const want = chg.on ? chg.L : 0;
      chg.show += (want - chg.show) * Math.min(1, dt * 10);
      if (chg.on && want <= 0 && chg.show < 0.02) chg.on = false;
      // while a special plays the orb steps back: smaller and dimmer, no crackle, so a cutaway behind your bot
      // shows the spell and not the orb (Gid, 4 Dec 2026: the orb filled the frame in Boss Rush)
      chg.hush += ((specialOn ? 1 : 0) - chg.hush) * Math.min(1, dt * 8);
      const L = chg.show * (1 - 0.6 * chg.hush);
      if (!chg.on && L < 0.02) {
        coreSpr.visible = false;
        if (chg.sh) { freeShell(chg.sh); chg.sh = null; }
        if (chg.pull >= 0 && pulls[chg.pull]) pulls[chg.pull].k = 0;
        return;
      }
      const col = TIER_COL[chg.tier];
      const w = chg.wind;                       // 0..1 while winding up: tighter and brighter
      chg.spin += dt * (2 + L * 4 + w * 14);
      const r = (0.35 + 1.05 * L) * (1 - 0.35 * w) * (1 - 0.45 * chg.hush);
      const c = chg.at;
      if (!chg.sh) chg.sh = shell();
      const m = chg.sh.m;
      m.position.copy(c); m.scale.setScalar(r);
      m.material.uniforms.uCol.value.copy(col);
      m.material.uniforms.uAmt.value = (0.35 + 0.5 * L + w * 0.5) * (1 - 0.5 * chg.hush);
      m.material.uniforms.uHex.value = 0.4 + 0.6 * L;
      coreSpr.visible = true; coreSpr.position.copy(c);
      coreSpr.scale.setScalar(r * (2.2 + w * 0.8) * (1 + 0.06 * Math.sin(clock * 31)));
      coreSpr.material.color.copy(col).lerp(WHITE, 0.2 + 0.35 * w).multiplyScalar(0.5 + 0.4 * L + 0.2 * w);
      coreSpr.material.opacity = (0.35 + 0.45 * L) * (1 - 0.6 * chg.hush);
      // rings: one at the start, up to four when full, each on its own tilt
      const rings = 1 + Math.floor(L * 3.2);
      for (let i = 0; i < rings; i++) {
        const a = chg.spin * (i % 2 ? -1 : 1) + i * 1.3;
        t1.set(Math.sin(a) * 0.6, 1, Math.cos(a * 0.7) * 0.6).normalize();
        circle(c, t1, r * (1.3 + i * 0.2), 0.04 + 0.03 * L, i % 2 ? WHITE : col, 0.8 + w * 0.6, 26, a);
      }
      // winding up: streaks pulled in from all round the orb
      if (w > 0 && !reduce) {
        for (let i = 0; i < 12; i++) {
          const a = i * 0.5236 + chg.spin * 0.3;
          t2.set(Math.cos(a), Math.sin(a), 0.3 * Math.sin(a * 3)).normalize();
          const far = r * (4.2 - 2.6 * w), near = r * (1.6 - 0.4 * w);
          seg(t3.copy(c).addScaledVector(t2, far), t4.copy(c).addScaledVector(t2, near), 0.05, i % 2 ? WHITE : col, 0.6 + w);
        }
      }
      // crackle once it's half full: short arcs that jump off the surface every frame
      if (L > 0.45 && !reduce && chg.hush < 0.5) {
        const n = Math.round(2 + (L - 0.45) * 8 + w * 4);
        for (let i = 0; i < n; i++) {
          t2.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize();
          t3.copy(c).addScaledVector(t2, r * 0.9); t4.copy(c).addScaledVector(t2, r * rnd(1.6, 2.4 + L));
          line(jag(t3, t4, 4, 0.25, tmpPts), 0.05, i % 2 ? WHITE : col, 1.2, 0.5);
        }
      }
      // motes drawn in from around the orb, more as it fills
      if (!reduce && Math.random() < L * 0.9) {
        if (chg.pull < 0) { chg.pull = pulls.length; pulls.push({ at: chg.at, k: 0, swirl: 0 }); }
        const pa = pulls[chg.pull]; pa.k = 40 + 60 * w; pa.swirl = 5;
        t2.set(rnd(-1, 1), rnd(-0.6, 1), rnd(-1, 1)).normalize().multiplyScalar(r * rnd(3, 4.5));
        spawn(t3.copy(c).add(t2), _pv.set(0, 0, 0), col, 0.22, 1.2, G.dot, { pull: chg.pull });
      }
    }
    const tmpPts = [];
    function release(tier, power, from, to, onLand, kb) {
      kb = sigOf(kb);
      tier = clamp(tier | 0, 0, TOP); power = clamp(power, 0, 1);
      onLand = zeroLand(tier, onLand, 0.6 + 0.6 * power);
      const col = TIER_COL[tier], WIND = reduce ? 0.08 : 0.22, FLY = 0.12 + 0.06 * (1 - power);
      const e = add({ from: from.clone(), to, onLand, landed: false, fired: false, tier, power });
      e.update = dt => {
        to(t0);
        if (e.t < WIND) { chg.wind = e.t / WIND; return true; }
        if (!e.fired) {
          e.fired = true; chg.wind = 0; chg.L = 0; chg.show = 0; chg.on = false;
          flare(e.from, WHITE, 1.2 + 1.5 * power, 0.12, 1.1);
          if (!reduce) burst(e.from, 12 + Math.round(20 * power), 6, col, 0.3, 0.35, G.dot, { drag: 3 });
        }
        const u = clamp((e.t - WIND) / FLY, 0, 1);
        if (u < 1) {
          // the shot: a bright head with a thick tail, wider with more power
          t1.lerpVectors(e.from, t0, ease(u));
          t2.lerpVectors(e.from, t0, ease(Math.max(0, u - 0.35)));
          const wide = 0.35 + 1.3 * power;
          seg(t2, t1, wide * 2.2, col, 0.45);
          seg(t2, t1, wide * 0.7, WHITE, 1.6);
          if (tier >= 2) for (const sd of [-1, 1]) {
            t3.copy(t2).add(t4.set(sd * wide, 0.3, 0)); seg(t3, t1, wide * 0.3, sd < 0 ? GREEN : CYAN, 1.2);
          }
          if (tier >= 4) {
            t3.subVectors(t1, t2); const len = t3.length() || 1; t3.divideScalar(len);
            _u.copy(Math.abs(t3.y) > 0.9 ? Z : UP).cross(t3).normalize(); _v.copy(t3).cross(_u).normalize();
            for (let i = 0; i <= 18; i++) {
              const sP = i / 18, a = sP * Math.PI * 8 + e.t * 40;
              t7.copy(t2).addScaledVector(t3, len * sP).addScaledVector(_u, Math.cos(a) * wide * 1.4).addScaledVector(_v, Math.sin(a) * wide * 1.4);
              if (i) seg(t6, t7, 0.12, CYAN, 1.4);
              t6.copy(t7);
            }
          }
          if (kb) sigBolt(kb, t2, t1, 1, 1, col, 0.8 + 1.4 * power);
          flare(t1, col, 1.5 + 3 * power, 0.06, 1.3, 0.2);
          return true;
        }
        if (!e.landed) {
          e.landed = true; e.at = t0.clone(); e.lt = e.t;
          const P2 = power;
          bigFlash(e.at, WHITE, 8 + 14 * P2, 1.4);
          flare(e.at, col, 6 + 12 * P2, 0.45, 1.3);
          burst(e.at, 30 + Math.round(90 * P2), 10 + 10 * P2, col, 0.4 + 0.3 * P2, 0.8, tier >= 3 ? G.star : G.dot, { drag: 1.6 });
          burst(e.at, 10 + Math.round(30 * P2), 7 + 6 * P2, WHITE, 0.5, 0.9, P2 > 0.5 ? G.one : G.zero, { drag: 1.2, up: 0.4 });
          light(e.at, col, 0.3 + 1.1 * P2, 0.22 + 0.15 * P2);
          if (P2 > 0.45) smoke(e.at, Math.round(2 + 4 * P2), col, 2 + 2.5 * P2, 1, { speed: 3 + 4 * P2, alpha: 0.3 });
          juice('shake', reduce ? 0 : 0.18 + 0.6 * P2);
          juice('stop', reduce ? 0 : Math.round(40 + 90 * P2));
          if (P2 > 0.6 && canFlash()) juice('tint', tier >= 4 ? 0x3ee6ff : Theme.num('accent'), 0.25);
          if (kb) sigHit(kb, e.at, camera.position, col, 1.5 + 2 * power);
          if (onLand) onLand(e.at.clone());
        }
        // shockwaves and spikes after the hit, facing the camera so they read as rings
        const k = e.t - e.lt, life = 0.45 + 0.25 * power;
        if (k > life) return false;
        const f = 1 - k / life;
        if (kb) sigLand(kb, e.at, camera.position, col, f, 1.5 + 2 * power);
        t3.subVectors(camera.position, e.at).normalize();
        for (let i = 0; i < 1 + Math.round(power * 2); i++) circle(e.at, t3, (0.6 + i * 0.5) + ease(k / life) * (2 + 5 * power), 0.12 * f + 0.04, i ? WHITE : col, 1.2 * f, 32, i);
        if (!reduce && k < 0.2) {
          const n = 6 + Math.round(10 * power);
          for (let i = 0; i < n; i++) {
            const a = (i / n) * Math.PI * 2 + e.power * 7;
            _u.copy(Math.abs(t3.y) > 0.9 ? Z : UP).cross(t3).normalize(); _v.copy(t3).cross(_u).normalize();
            t4.copy(e.at).addScaledVector(_u, Math.cos(a) * (1.5 + 3.5 * power) * (0.4 + k * 4)).addScaledVector(_v, Math.sin(a) * (1.5 + 3.5 * power) * (0.4 + k * 4));
            seg(e.at, t4, 0.12 + 0.12 * power, i % 2 ? WHITE : col, 1.5 * f);
          }
        }
        return true;
      };
      return e;
    }

    // ---------- spells ----------
    const SP = {};
    // a pop with a little overshoot, for things that spring into place
    const backOut = x => { x = clamp(x, 0, 1) - 1; return 1 + 2.7 * x * x * x + 1.7 * x * x; };
    const DUST = C('#8d8a83'), CHIP = C('#6f7a74');

    SP['data-spike'] = (e, cs, tg) => {
      const S = sizeOf(tg) / 6, col = C(Theme.hex('accent')), core = C('#e4fff0');
      P(tg, 'base', e.base = new V()); P(cs, 'pos', e.src = new V()); e.src.y = 0.08;
      // (4 Dec 2026) sized to the target's height: the spikes stood taller than the Boss Rush titans and filled the shot
      P(tg, 'top', t1); const HT = clamp(t1.y, 5, 40);
      // they break out of the floor in a row across the front of the target, on your side of it, so its body can't hide
      // them (4 Dec 2026: leaning into a World Boss's legs they were lost inside it); the crack runs to the middle one
      e.fw = new V(e.src.x - e.base.x, 0, e.src.z - e.base.z); if (e.fw.lengthSq() < 1e-4) e.fw.set(0, 0, 1); e.fw.normalize();
      e.sd = new V(e.fw.z, 0, -e.fw.x);
      e.foot = new V().copy(e.base).addScaledVector(e.fw, 2.6 * S).setY(0);
      sigil(cs, col, 0.32);
      e.spikes = []; e.crack = [];
      e.strike = (i, h) => {
        const x = (i === 1 ? 0 : i === 0 ? -1 : 1) * 2.6 * S, f = (i === 1 ? 0.6 : 0) * S + rnd(-0.3, 0.3) * S;
        // Gid, 4 Dec 2026: the spikes "sometimes appear above the floor". Each one now starts under the floor and breaks up
        // through it, leaving a lit crack on the floor round its foot
        const s = { at: new V().copy(e.foot).addScaledVector(e.sd, x).addScaledVector(e.fw, f).setY(-0.9 * S), t: 0, h: HT * (i === 1 ? 0.78 : rnd(0.55, 0.68)), lean: new V(rnd(-0.28, 0.28), 1, rnd(-0.1, 0.3)).normalize(), spin: rnd(0, 6),
          side: new V(rnd(-0.9, 0.9), 0.8, rnd(-0.2, 0.6)).normalize() };
        // a third, smaller crystal on the other side of its foot
        s.off3 = new V(-s.side.x, 0, -s.side.z).normalize(); s.dir3 = new V(-s.side.x * 0.7, 0.85, -s.side.z * 0.5 + 0.2).normalize();
        // (4 Dec 2026) each one leans in toward the target's core, so the tips stab into its body instead of fanning out
        P(tg, 'pos', t5); t5.sub(s.at).setY(0);
        s.lean.set(t5.x * 0.09 + rnd(-0.06, 0.06), 1, t5.z * 0.09).normalize();
        e.spikes.push(s);
        t6.copy(s.at).setY(0.4);
        impact(t6, col, 0.85 * S, { floor: true, noFlare: true, noSmoke: i !== 1, shake: i === 2 ? 0.3 : 0.2 });
        flare(t6, core, 1.6 * S, 0.08, 1);
        decal(s.at, col, 5.5 * S, 1.6, 0.85, 0.15);
        if (!reduce) burst(t6, 14, 7 * S, CHIP, 0.55, 1, G.box, { up: 1.3, grav: 18, drag: 0.5 });   // chips of floor
        react(tg, 'flinch', h.power);
      };
      e.update = dt => {
        strikes(e);
        // a glowing crack races along the floor to the target, kicking up sparks and dust at its front
        const u = clamp(e.t / 0.32, 0, 1);
        if (e.t < 1.6) {
          const k = e.t < 0.32 ? 1 : 1 - (e.t - 0.32) / 1.3;
          t1.lerpVectors(e.src, e.foot, ease(u)); t1.y = 0.08;
          if (e.t < 0.34 || !e.crack.length) jag(e.src, t1, 16, 0.03, e.crack);
          line(e.crack, 1.0 * S, col, 0.22 * k);
          line(e.crack, 0.22 * S, core, 1.3 * k);
          if (u < 1 && !reduce) {
            spawn(t1, _pv.set(rnd(-2, 2), rnd(3, 7), rnd(-2, 2)), Math.random() < 0.5 ? core : col, 0.35, 0.45, G.ember, { grav: 14 });
            if (Math.random() < 0.25) puff(t1, _pv.set(rnd(-0.6, 0.6), 1.4, rnd(-0.6, 0.6)), DUST, 1.2 * S, 0.8, 0.22);
          }
        }
        for (const s of e.spikes) {
          s.t += dt;
          const g = backOut(s.t / 0.11), fade = s.t > 0.6 ? 1 - (s.t - 0.6) / 0.25 : 1;
          if (fade <= 0) {
            if (!s.shattered) {
              s.shattered = true; t2.copy(s.at).addScaledVector(s.lean, s.h * 0.6);
              burst(t2, 30, 10, col, 0.5, 0.9, G.shard, { grav: 14, drag: 0.4 });
              burst(t2, 16, 6, core, 0.28, 0.7, G.star, { drag: 2 });
              light(t2, col, 0.5, 0.25);
            }
            continue;
          }
          // the main crystal and a smaller one leaning off its base
          prism(s.at, s.lean, (s.h + 0.9 * S) * g, 0.85 * S, col, core, fade, 5, s.spin);
          t3.copy(s.at).addScaledVector(s.side, 0.6 * S);
          prism(t3, s.side, (s.h * 0.42 + 0.9 * S) * g, 0.5 * S, col, core, fade * 0.9, 5, s.spin + 1);
          t3.copy(s.at).addScaledVector(s.off3, 0.7 * S);
          prism(t3, s.dir3, (s.h * 0.28 + 0.9 * S) * g, 0.36 * S, col, core, fade * 0.8, 5, s.spin + 2);
          if (s.t < 0.06) flare(t2.copy(s.at).addScaledVector(s.lean, s.h * 0.5), col, 3.2 * S, 0.2, 0.7);   // was 7 S: a green blob over the whole boss
        }
        return e.t < 2.2;
      };
    };

    // Safe mode (30 Nov 2026): a wall of hex plates flies together in front of you, facing the target, locks with a
    // flash that runs across it, holds a beat and folds into the ward round you. A shield, not a ring.
    SP['safe-mode'] = (e, cs, tg) => {
      const col = C('#7dffc4'), hi = C('#eafff6');
      sigil(cs, col, 0.3, 2.2);
      P(cs, 'pos', t1);
      burst(t1, 24, 5, col, 0.35, 0.6, G.hex, { drag: 2 });
      light(t1, col, 0.8, 0.45);
      const R = 0.46, cells = [];
      // a wide wall: three rows of seven plates
      for (let r = -1; r <= 1; r++) for (let q = -3; q <= 3; q++) {
        if (r && q === 3) continue;
        cells.push({ x: Math.sqrt(3) * R * 1.05 * (q + (r ? 0.5 : 0)), y: 1.5 * R * 1.05 * r, d: 0.03 * (Math.abs(q) + Math.abs(r)) + rnd(0, 0.04),
          from: new V(rnd(-1, 1), rnd(-0.4, 1), rnd(0.3, 1)).multiplyScalar(rnd(2.5, 4)) });
      }
      e.c = new V(); e.n = new V(); e.r = new V(); e.u = new V(); e.w = new V();
      const LOCK = 0.36;
      e.update = () => {
        P(cs, 'pos', e.c);
        if (tg) { P(tg, 'pos', t2); e.n.subVectors(t2, e.c); e.n.y = 0; } else e.n.set(0, 0, -1);
        if (e.n.lengthSq() < 1e-4) e.n.set(0, 0, -1);
        e.n.normalize(); e.r.copy(UP).cross(e.n).normalize(); e.u.copy(e.n).cross(e.r).normalize().multiplyScalar(-1);
        const fold = e.t > 1.05 ? (e.t - 1.05) / 0.3 : 0;
        if (fold >= 1) return false;
        e.w.copy(e.c).addScaledVector(e.n, 1.6).addScaledVector(UP, 0.2);   // the wall's centre
        const flash = e.t > LOCK && e.t < LOCK + 0.25 ? (e.t - LOCK) / 0.25 : -1;
        for (const c of cells) {
          const g = clamp((e.t - c.d) / 0.22, 0, 1); if (g <= 0) continue;
          const eg = ease(g), bend = c.x * c.x * 0.07;
          t4.copy(e.w).addScaledVector(e.r, c.x).addScaledVector(UP, c.y).addScaledVector(e.n, -bend);
          if (eg < 1) t4.addScaledVector(e.r, c.from.x * (1 - eg)).addScaledVector(UP, c.from.y * (1 - eg)).addScaledVector(e.n, c.from.z * (1 - eg));
          if (fold) t4.lerp(e.c, ease(fold));
          const lit = flash >= 0 ? Math.max(0, 1 - Math.abs((c.x + 2.6) / 5.2 - flash) * 4) : 0;
          const k = (1 - fold) * (e.t < LOCK ? 0.7 : 1);
          circle(t4, e.n, R * (1 - fold * 0.7), 0.055, lit > 0.5 ? hi : col, (1.3 + 1.2 * lit) * k, 6, Math.PI / 6);
          circle(t4, e.n, R * 0.6, 0.03, col, (0.4 + 0.6 * lit) * k, 6, Math.PI / 6);
          if (g < 1) spawn(t4, _pv.set(0, 0, 0), hi, 0.25, 0.12, G.dot);
        }
        if (flash >= 0 && flash < 0.1 && !e.locked) { e.locked = true; flare(e.w, hi, 2, 0.12, 1); light(e.w, col, 1, 0.3); burst(e.w, 20, 5, col, 0.3, 0.5, G.hex, { drag: 3 }); }
        return true;
      };
      aura('ward', true, { caster: cs });
    };

    // Gid's two power-ups (28 Nov 2026). Combo shield: six hex plates fly in and lock round you.
    SP['combo-shield'] = (e, cs) => {
      const col = C('#7dd8ff'), hi = C('#e8f8ff');
      sigil(cs, col, 0.35, 2);
      P(cs, 'pos', t1);
      e.plates = Array.from({ length: 6 }, (_, i) => ({ a: i / 6 * Math.PI * 2, d: i * 0.03, from: rnd(7, 10) }));
      e.update = () => {
        P(cs, 'pos', t1);
        let locked = 0;
        for (const p of e.plates) {
          const u = clamp((e.t - p.d) / 0.35, 0, 1); if (u <= 0) continue;
          const r = p.from + (1.9 - p.from) * ease(u), a = p.a + e.t * 1.2 + (1 - ease(u)) * 2;
          t2.set(t1.x + Math.cos(a) * r, t1.y + (1 - ease(u)) * 3, t1.z + Math.sin(a) * r);
          t3.set(Math.cos(a), 0, Math.sin(a));
          circle(t2, t3, 0.55, 0.07, col, 1.3, 6, e.t);
          circle(t2, t3, 0.3, 0.05, hi, 1.1, 6, e.t);
          if (u < 1) { t4.set(t1.x + Math.cos(a - 0.3) * (r + 1.2), t2.y + 0.5, t1.z + Math.sin(a - 0.3) * (r + 1.2)); seg(t4, t2, 0.07, col, 0.8 * (1 - u)); }
          else { locked++; if (!p.lit) { p.lit = true; flare(t2, hi, 1.6, 0.18, 1.3); burst(t2, 6, 3, col, 0.25, 0.4, G.dot, { drag: 3 }); } }
        }
        if (locked === 6 && !e.done) {
          e.done = e.t;
          e.sh = shell(); e.sh.m.material.uniforms.uCol.value.copy(col); e.sh.m.material.uniforms.uHex.value = 1;
          shock(t1, col, 0.8, 4, 0.4, 0.12); light(t1, col, 1, 0.45);
        }
        if (e.sh) {
          const k = 1 - (e.t - e.done) / 0.5;
          if (k <= 0) { freeShell(e.sh); e.sh = null; return false; }
          e.sh.m.position.copy(t1); e.sh.m.scale.setScalar(2.2 + (1 - k) * 0.4); e.sh.m.material.uniforms.uAmt.value = 0.8 * k * k;
        }
        return e.t < 1.5;
      };
      e.cleanup = () => { if (e.sh) freeShell(e.sh); };
      aura('cshield', true, { caster: cs, ms: (e.effect && e.effect.ms) || 10000 });
    };
    // Frenzy: a burst of flame and heat round you, then a fast orange helix while it lasts
    SP.frenzy = (e, cs) => {
      const col = C('#ff7a3d'), hot = C('#ffd27a'), red = C('#ff3b2a');
      sigil(cs, col, 0.25, 2);
      P(cs, 'pos', t1);
      t2.copy(t1).setY(0.3);
      flare(t1, col, 4, 0.3, 1);
      burst(t1, 50, 11, col, 0.4, 0.7, G.dot, { up: 0.8, drag: 2 });
      burst(t2, 40, 8, hot, 0.35, 1.1, G.ember, { up: 1.6, drag: 1, grav: -2 });
      smoke(t2, 6, red, 2.4, 1.4, { up: 3, speed: 2, alpha: 0.4, tint: 0.5 });
      shock(t2, col, 0.5, 7, 0.45, 0.2, UP);
      decal(t2, col, 7, 1.2, 0.6);
      light(t1, col, 1.6, 0.6);
      juice('shake', 0.25);
      e.tongues = Array.from({ length: 10 }, (_, i) => ({ a: i / 10 * Math.PI * 2, h: rnd(2.2, 3.4), ph: rnd(0, 6) }));
      e.update = () => {
        P(cs, 'pos', t1);
        const k = 1 - e.t / 0.6; if (k <= 0) return false;
        // tongues of flame licking up round you
        for (const f of e.tongues) {
          const r = 1.3 + e.t * 2.5;
          t3.set(t1.x + Math.cos(f.a) * r, 0.1, t1.z + Math.sin(f.a) * r);
          let prev = t4.copy(t3);
          for (let j = 1; j <= 5; j++) {
            const y = j / 5;
            t5.set(t3.x + Math.sin(e.t * 18 + f.ph + j) * 0.25 * y, f.h * y * ease(e.t / 0.2), t3.z + Math.cos(e.t * 15 + f.ph + j) * 0.25 * y);
            seg(prev, t5, 0.26 * (1 - y * 0.8), j < 3 ? hot : col, 1.1 * k);
            prev = t4.copy(t5);
          }
        }
        circle(t2.copy(t1).setY(0.1), UP, 0.5 + e.t * 12, 0.16, col, 1.6 * k, 28);
        // (4 Dec 2026) three rings of fire climb round you, the last one red, so the burst reads as a blaze going up
        for (let j = 0; j < 3; j++) {
          const v = (e.t - j * 0.08) / 0.45; if (v < 0 || v >= 1) continue;
          circle(t2.set(t1.x, 0.1 + v * 3.6, t1.z), UP, 1.7 - 0.6 * v, 0.12, j === 2 ? red : j ? col : hot, 1.6 * (1 - v), 24, e.t * 4 * (j % 2 ? 1 : -1));
        }
        return true;
      };
      aura('frenzy', true, { caster: cs, ms: (e.effect && e.effect.ms) || 8000 });
    };

    // Binary rain heals its caster (Gid, 25 Nov 2026; rebuilt 4 Dec 2026, "more distinct", and no white-out): a ring
    // of code opens over your bot and pours a column of zeros and ones down onto it, green rings of light climb it
    // as it mends, and a burst of crosses marks the heal. The glyphs stay small and in a tight column round the bot,
    // so a close camera on your bot sees the rain and not a wall of glyphs.
    SP['binary-rain'] = (e, cs) => {
      const col = C('#5dff9e'), hi = C('#d9ffe9'), deep = C('#1c9e5a'), end = 2.3, TOP_Y = 3.4;
      sigil(cs, col, 0.4, 1.8);
      e.cols = Array.from({ length: 10 }, (_, i) => ({ a: i / 10 * Math.PI * 2, r: i % 2 ? 1.15 : 0.85, next: rnd(0.15, 0.3) }));
      e.rings = [0.45, 0.95, 1.45, 1.95];
      const ro = { t: 0, ending: 0 };
      e.update = () => {
        P(cs, 'pos', t1);
        ro.t = e.t; if (e.t > end && !ro.ending) ro.ending = e.t;
        if (e.t < end + 0.4) readout('rain', ro, t5.copy(t1), col, e.t > end ? 1 - (e.t - end) / 0.4 : Math.min(1, e.t / 0.3), 0, 1);
        const open = ease(e.t / 0.3), close = e.t > end ? Math.max(0, 1 - (e.t - end) / 0.4) : 1;
        const on = e.t > 0.2 && e.t < end;
        const fy = 0.05;   // the floor (y 0 in every arena)
        // the port: two counter-turning rings of code over your bot, the source of the rain
        if (close > 0) {
          t2.set(t1.x, t1.y + TOP_Y, t1.z);
          circle(t2, UP, 1.45 * open, 0.07, col, 1.4 * close, 30, e.t * 1.6);
          circle(t2, UP, 1.05 * open, 0.05, hi, 1.1 * close, 6, -e.t * 2.2);
          for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2 + e.t * 1.6; seg(t3.set(t2.x + Math.cos(a) * 1.45 * open, t2.y, t2.z + Math.sin(a) * 1.45 * open), t4.set(t2.x + Math.cos(a) * 1.7 * open, t2.y + 0.05, t2.z + Math.sin(a) * 1.7 * open), 0.06, hi, 1.1 * close); }
        }
        // the column: glyphs falling in ten streams round the bot, each stream a thin line of light
        for (const c of e.cols) {
          t3.set(t1.x + Math.cos(c.a + e.t * 0.4) * c.r, 0, t1.z + Math.sin(c.a + e.t * 0.4) * c.r);
          if (on && e.t >= c.next) {
            c.next = e.t + rnd(0.07, 0.13);
            spawn(t4.set(t3.x, t1.y + TOP_Y - 0.2, t3.z), _pv.set(0, -rnd(6, 8), 0), Math.random() < 0.25 ? hi : col, rnd(0.42, 0.6), (TOP_Y + t1.y - fy) / 7, Math.random() < 0.5 ? G.zero : G.one);
          }
          if (close > 0) seg(t4.set(t3.x, t1.y + TOP_Y, t3.z), t6.set(t3.x, fy, t3.z), 0.035, col, 0.4 * open * close);
        }
        // rings of light climb the bot as it mends
        for (const r0 of e.rings) {
          const u = (e.t - r0) / 0.55; if (u < 0 || u >= 1) continue;
          t2.set(t1.x, fy + u * (TOP_Y + t1.y - fy), t1.z);
          circle(t2, UP, 1.3 - 0.25 * u, 0.09, u < 0.5 ? hi : col, 1.6 * Math.sin(Math.PI * u), 28, u * 3);
        }
        // green crosses rise off you
        if (on && Math.random() < 0.4) spawn(t3.set(t1.x + rnd(-0.8, 0.8), t1.y - 0.8, t1.z + rnd(-0.5, 0.5)), _pv.set(0, rnd(1.5, 2.6), 0), Math.random() < 0.4 ? hi : col, rnd(0.35, 0.5), 0.9, G.plus, { drag: 0.6 });
        if (e.t > 0.6 && !e.healed) {
          e.healed = true;
          flare(t1, col, 1.6, 0.3, 0.8); light(t1, col, 1, 0.6);
          burst(t1, 18, 4, hi, 0.45, 1, G.plus, { drag: 2.2, up: 0.9 });
          shock(t2.set(t1.x, fy + 0.02, t1.z), col, 0.6, 3.4, 0.5, 0.1, UP, 1.3);
          decal(t1, deep, 4, 2, 0);
        }
        return e.t < end + 0.6;
      };
    };
    // Echo pulse, rebuilt (4 Dec 2026, Gid: "more distinct and flashier"): a sound wave, not a volley of bolts. Three
    // arcs open in front of your bot like a speaker, then each of your last eight words goes out as a ring of sound
    // with two echoes behind it, straight down a faint line to the target, and rings out on it. The last one lands
    // hardest and the target rings with three ripples.
    SP['echo-pulse'] = (e, cs, tg) => {
      const S = sizeOf(tg) / 6, col = C('#6fe9ff'), hi = C('#d8fbff'), deep = C('#1d8fb8');
      sigil(cs, col, 0.4, 1.7);
      const hits = e.hits.length ? e.hits : [{ at: 500, power: 20 }];
      const mx = Math.max(1, ...hits.map(h => h.power)), FLY = 0.28, n = hits.length;
      const Sw = Math.max(0.7, S);
      e.waves = hits.map((h, i) => ({ go: Math.max(0.05, h.at / 1000 - FLY), p: 0.6 + 0.4 * h.power / mx, i,
        off: new V(Math.sin(i * 2.3) * 1.2, Math.cos(i * 1.7) * 1.3, 0) }));
      e.c = new V(); e.aim = new V(); e.d = new V(); e.rips = [];
      const aimOf = (w, out) => { P(tg, 'pos', out); out.addScaledVector(h5.subVectors(camera.position, out).normalize(), 1.2 * S); out.x += w.off.x * S; out.y += w.off.y * S; return out; };
      e.strike = (i, h) => {
        const w = e.waves[i] || e.waves[e.waves.length - 1], last = i === n - 1;
        aimOf(w, t6);
        e.rips.push({ at: t6.clone(), t: 0, s: (last ? 2.2 : 1) * w.p, last });
        flare(t6, hi, (last ? 2.6 : 1.4) * S, 0.08, 1);
        if (!reduce) burst(t6, last ? 34 : 12, (last ? 11 : 7) * S, i % 2 ? col : hi, 0.32, 0.45, G.dot, { drag: 3 });
        if (last) { impact(t6, col, 1.0 * S, { noRing: true, noFlare: true, glyph: G.ring, shake: 0.45 }); juice('stop', 60); }
        else { light(t6, col, 0.5, 0.12); juice('shake', 0.08); }
        react(tg, last ? 'stagger' : 'flinch', h.power);
      };
      e.update = dt => {
        strikes(e);
        P(cs, 'pos', e.c); P(tg, 'pos', e.aim);
        e.d.subVectors(e.aim, e.c); const L = e.d.length(); e.d.divideScalar(L || 1);
        const lastGo = e.waves[n - 1].go + FLY, end = lastGo + 0.75;
        // the speaker: three arcs in front of your bot that open, pulse with each word and close after the last
        const sk = clamp(e.t / 0.15, 0, 1) * (e.t > lastGo ? Math.max(0, 1 - (e.t - lastGo) / 0.3) : 1);
        if (sk > 0) {
          for (let j = 0; j < 3; j++) {
            const beat = e.waves.reduce((a, w) => Math.max(a, 1 - Math.abs(e.t - w.go - j * 0.03) / 0.08), 0);
            t2.copy(e.c).addScaledVector(e.d, 0.7 + j * 0.42);
            circle(t2, e.d, (0.42 + j * 0.3) * (1 + 0.25 * Math.max(0, beat)), 0.07, j === 1 ? hi : col, (0.9 + 1.2 * Math.max(0, beat)) * sk, 22, clock * (j % 2 ? 1.5 : -1.5));
          }
        }
        // the line the sound runs down, faint and steady
        if (e.t < lastGo + 0.1) { const k = clamp(e.t / 0.2, 0, 1) * 0.35; t2.copy(e.c).addScaledVector(e.d, 1.2); seg(t2, e.aim, 0.05, col, k); }
        // the rings: each word's ring and two echoes behind it, growing as they go
        for (const w of e.waves) {
          for (let q = 0; q < 3; q++) {
            const u = (e.t - w.go - q * 0.055) / FLY;
            if (u < 0 || u >= 1) continue;
            aimOf(w, t3);
            t2.copy(e.c).addScaledVector(e.d, 1.2).lerp(t3, u * (0.7 + 0.3 * u));
            t4.subVectors(t3, e.c).normalize();
            const r = (0.35 + 1.25 * u) * Sw * w.p * (1 - q * 0.18), k = (q ? 0.55 - q * 0.15 : 1.4) * (u < 0.1 ? u / 0.1 : 1);
            circle(t2, t4, r, (q ? 0.06 : 0.12) * Sw, q ? deep : col, k, 20, w.i);
            if (!q) circle(t2, t4, r * 0.82, 0.04 * Sw, hi, 1.3 * k, 20, -w.i);
          }
        }
        // the ripples on the target, facing you, and three on the last
        for (let j = e.rips.length - 1; j >= 0; j--) {
          const R = e.rips[j]; R.t += dt;
          const u = R.t / (R.last ? 0.7 : 0.4); if (u >= 1) { e.rips.splice(j, 1); continue; }
          t4.subVectors(camera.position, R.at).normalize();
          for (let q = 0; q < (R.last ? 3 : 1); q++) {
            const v = clamp(u * 1.25 - q * 0.18, 0, 1); if (v <= 0 || v >= 1) continue;
            circle(R.at, t4, (0.5 + 3.2 * ease(v)) * S * R.s * 0.6, 0.13 * S * (1 - v), q === 1 ? hi : col, 1.6 * (1 - v), 32, q);
          }
        }
        return e.t < end;
      };
    };

    // Glitch Blade, rebuilt (Gid, 30 Nov 2026: "a purple blade that actually slashes and there's a crack in
    // the space that glitches before exploding"). Four beats on its own clock:
    //   0.00 to 0.55  the blade builds itself out of pixel blocks beside the target, cocked back, a glint runs down it
    //   0.55 to 0.85  it swings through the target; the first hit lands at 0.62 with a hitstop
    //   0.62 to 1.95  the cut stays behind as a crack in space: black inside, violet edges in pixel blocks, the
    //                 colours split red and cyan, tears flicker across it and it widens; it draws in just before...
    //   1.95          ...it blows up: the second, big hit. Then glitch blocks drift and smoke clears.
    // The beats run on fixed times that match the spell's hits (spells.js); a different hit list (the rush's
    // boost) still plays the same beats.
    const GB = { form: [0.1, 0.42], swing: [0.55, 0.7], cut: 0.62, boom: 1.95, end: 3 };
    SP['glitch-blade'] = (e, cs, tg) => {
      const S = sizeOf(tg) / 6 * 0.72;   // (4 Dec 2026) a size smaller: the blade was longer than a Boss Rush titan and its smear filled the shot
      const VIO = C('#b44dff'), PINK = C('#ff5cf0'), RED = C('#ff3d6a'), CYA = C('#3ee6ff'), HOT = C('#f3e6ff'), DEEP = C('#4a1580');
      const L = 15 * S, R0 = 10.4 * S, th0 = 1.85, th1 = -0.2, thEnd = -0.42;
      // one early hit (a party run, the rush's boost) plays the same beats faster, the cut on that hit
      const K = e.hits.length === 1 ? clamp(e.hits[0].at / 1000 / GB.cut, 0.35, 1) : 1;
      e.n = new V(); e.u = new V(); e.v = new V(); e.c = new V(); e.P = new V(); e.crack = []; e.jit = [];
      const frame = () => {
        P(tg, 'pos', e.c);
        e.n.subVectors(camera.position, e.c).normalize();
        e.c.addScaledVector(e.n, 3 * S);
        e.u.copy(UP).cross(e.n).normalize(); e.v.copy(e.n).cross(e.u).normalize();
        e.P.copy(e.c).addScaledVector(e.u, -8.5 * S).addScaledVector(e.v, -6 * S);
      };
      const at = (th, r, out) => out.copy(e.P).addScaledVector(e.u, Math.cos(th) * r).addScaledVector(e.v, Math.sin(th) * r);
      // the cut: the arc the blade passes through the target, made jagged once so it holds its shape
      const NC = 18;
      for (let i = 0; i <= NC; i++) e.jit.push([(i % 4 === 2 ? rnd(-0.45, 0.45) : rnd(-0.12, 0.12)) * S * (i && i < NC ? 1 : 0), rnd(-1, 1)]);
      const crackPts = () => { for (let i = 0; i <= NC; i++) { const th = 1.4 - 1.5 * i / NC; at(th, R0 + e.jit[i][0], (e.crack[i] ||= new V())); } e.crack.length = NC + 1; return e.crack; };
      frame();
      sigil(cs, VIO, 0.45, 2);
      P(cs, 'pos', t1);
      // a stream of blocks leaves you for the spot where the blade will form
      comet(t1, out => out.copy(e.P), 0.22, VIO, 1, p0 => { flare(p0, HOT, 3 * S, 0.12, 1.1); burst(p0, 16, 6 * S, PINK, 0.4, 0.4, G.box, { drag: 3 }); }, { arc: 3, glyph: G.box });
      e.update = dt => {
        frame();
        const t = e.t / K;
        // ---- the blade ----
        let th = th0;
        if (t < GB.swing[0]) th = th0 + 0.08 * Math.sin(Math.min(1, t / GB.swing[0]) * Math.PI);   // a slow draw back
        else if (t < GB.swing[1]) { const u = (t - GB.swing[0]) / (GB.swing[1] - GB.swing[0]); th = th0 + (th1 - th0) * (u * u * (3 - 2 * u)); }
        else th = th1 + (thEnd - th1) * ease((t - GB.swing[1]) / 0.2);
        const form = clamp((t - GB.form[0]) / (GB.form[1] - GB.form[0]), 0, 1);
        const gone = t < 0.85 ? 1 : Math.max(0, 1 - (t - 0.85) / 0.18);
        if (form > 0 && gone > 0) {
          t2.set(Math.cos(th), Math.sin(th), 0); // x, y in the u, v plane
          t3.copy(e.u).multiplyScalar(t2.x).addScaledVector(e.v, t2.y);           // along the blade
          t4.copy(e.u).multiplyScalar(-t2.y).addScaledVector(e.v, t2.x);          // its back, away from the cut
          blade.matrixAutoUpdate = false;
          blade.matrix.makeBasis(t5.copy(t3).multiplyScalar(L), t6.copy(t4).multiplyScalar(L), t7.copy(e.n));
          blade.matrix.setPosition(e.P);
          blade.matrixWorldNeedsUpdate = true;
          blade.visible = true;
          bladeMat.uniforms.uForm.value = form;
          const swing = t > GB.swing[0] && t < GB.swing[1] + 0.05;
          bladeMat.uniforms.uAmt.value = gone * (swing ? 1.25 : 1) * (0.92 + 0.08 * Math.sin(t * 12));
          // the hilt: a guard across the blade, a grip and a pommel light, in glowing bars
          at(th, 0, h1); h2.copy(h1).addScaledVector(t4, 1.1 * S); h3.copy(h1).addScaledVector(t4, -1.1 * S);
          seg(h2, h3, 0.34 * S, VIO, 0.9 * form * gone); seg(h2, h3, 0.1 * S, HOT, 1.3 * form * gone);
          h2.copy(h1).addScaledVector(t3, -2.4 * S);
          seg(h1, h2, 0.36 * S, DEEP, 1.2 * form * gone); seg(h1, h2, 0.08 * S, PINK, 1.0 * form * gone);
          flare(h2, PINK, 1.6 * S, 0.05, 0.8 * form * gone, 0.1);
          // forming: blocks fly in onto the blade as it builds from the hilt out
          if (form < 1 && !reduce) for (let k = 0; k < 4; k++) {
            at(th, L * form * rnd(0.6, 1), h4);
            _pv.copy(e.u).multiplyScalar(rnd(-1, 1)).addScaledVector(e.v, rnd(-1, 1)).normalize().multiplyScalar(rnd(2, 4) * S);
            h5.copy(h4).add(_pv);
            spawn(h5, _pv.multiplyScalar(-1 / 0.22), [VIO, PINK, CYA, HOT][k], rnd(0.4, 0.8) * S, 0.22, G.box);
          }
          // the glint: a white light runs down the edge once it has formed
          if (t > GB.form[1] && t < GB.swing[0]) { const g = (t - GB.form[1]) / (GB.swing[0] - GB.form[1]); at(th, L * (0.15 + 0.85 * g), h4); flare(h4, HOT, 3.2 * S, 0.05, 1.3, 0.1); }
          // the swing smear: the arc behind the blade, brightest at the tip
          if (swing) {
            const lag = Math.min(1.2, (th0 - th) * 0.7), NF = 18;
            for (let k = 1; k <= NF; k++) {
              const a = th + lag * k / NF, f = 1 - k / NF;
              seg(at(a, 0.55 * L, h4), at(a, 0.97 * L, h5), 0.8 * S, VIO, 0.2 * f * f);
              seg(at(a, 0.82 * L, h4), at(a, 1.0 * L, h5), 1.0 * S, HOT, 0.32 * f * f * f);
            }
            for (let k = 0; k < 12; k++) seg(at(th + lag * k / 12, L * 1.0, h4), at(th + lag * (k + 1) / 12, L * 1.0, h5), 0.22 * S, HOT, 1.4 * (1 - k / 12));
          }
        } else blade.visible = false;
        // ---- the cut ----
        if (t >= GB.cut && !e.cutDone) {
          e.cutDone = true;
          const cp = crackPts();
          react(tg, 'stagger', (e.hits[0] && e.hits[0].power) || 50);
          juice('stop', 75); juice('glitch', 1, 0.4); juice('shake', 0.4);
          for (let i = 2; i < cp.length - 1; i += 4) { flare(cp[i], HOT, 2.4 * S, 0.1, 0.9); if (!reduce) burst(cp[i], 10, 9 * S, i % 8 ? PINK : CYA, 0.45 * S, 0.5, G.box, { drag: 3 }); }
          // side cracks: short jagged branches off the tear, like glass that took a hit
          e.forks = [3, 6, 9, 12, 15].map((i, k) => ({ i, side: k % 2 ? 1 : -1, len: rnd(1.6, 3.4) * S, lean: rnd(-0.6, 0.6), pts: [] }));
          light(e.c, VIO, 1.6, 0.3);
        }
        if (t >= GB.cut && t < GB.boom + 0.3) {
          const cp = crackPts();
          const hang = clamp((t - GB.cut) / (GB.boom - GB.cut), 0, 1);           // 0 at the cut, 1 at the blast
          const inhale = t > GB.boom - 0.22 && t < GB.boom ? (t - (GB.boom - 0.22)) / 0.22 : 0;
          const post = t >= GB.boom ? (t - GB.boom) / 0.3 : 0;
          let w = (0.15 + 0.95 * ease((t - GB.cut) / 0.2) + 0.85 * hang) * S;
          w *= 1 + 0.18 * Math.sin(t * 37) * Math.sin(t * 11);
          if (inhale) w *= 1 - 0.65 * inhale;
          if (post) w = (0.4 + 2.6 * ease(post * 3)) * S * (1 - post);
          const hot = Math.min(1, 0.25 + 0.75 * hang * hang + inhale);
          riftDraw(cp, w, post ? (1 - post) : Math.min(1, (t - GB.cut) / 0.05), hot);
          if (!post) {
            // the bright seam in the middle of the first moment, and the split colours on either side
            if (t - GB.cut < 0.12) line(cp, 0.3 * S, HOT, 1.6 * (1 - (t - GB.cut) / 0.12));
            const off = w + (0.15 + 0.4 * hot) * S * (0.6 + 0.4 * Math.sin(t * 61));
            for (let i = 0; i < cp.length - 1; i++) {
              if (((i + Math.floor(t * 22)) % 5) === 0) continue;
              const ww = Math.pow(Math.sin(Math.PI * (i + 0.5) / (cp.length - 1)), 0.7);
              seg(h4.copy(cp[i]).addScaledVector(e.u, off * ww), h5.copy(cp[i + 1]).addScaledVector(e.u, off * ww), 0.06 * S, RED, 0.8 * hot);
              seg(h4.copy(cp[i]).addScaledVector(e.u, -off * ww), h5.copy(cp[i + 1]).addScaledVector(e.u, -off * ww), 0.06 * S, CYA, 0.8 * hot);
            }
            for (const f of e.forks || []) {
              const g = ease((t - GB.cut) / 0.35) * (0.7 + 0.3 * hang), p0 = cp[f.i];
              h4.copy(p0).addScaledVector(e.u, f.side * w * 0.6);
              h5.copy(h4).addScaledVector(e.u, f.side * f.len * g).addScaledVector(e.v, f.lean * f.len * g);
              if ((Math.floor(t * 20) + f.i) % 4 === 0 || !f.pts.length) jag(h4, h5, 5, 0.18, f.pts);
              line(f.pts, 0.16 * S, VIO, 1.0 * (0.5 + hot), 0.5); line(f.pts, 0.05 * S, HOT, 1.2 * (0.4 + hot), 0.5);
            }
            // tears: thin bars sliding sideways across the crack, a new set many times a second
            const nT = Math.round(2 + 6 * hot);
            for (let k = 0; k < nT; k++) {
              const fr = Math.floor(t * 18) * 7 + k * 13;
              const i = 1 + (fr * 7919) % (cp.length - 2), sgn = (fr % 2) ? 1 : -1;
              const len = (1.5 + ((fr * 31) % 7) * 0.7) * S, dy = (((fr * 17) % 9) - 4) * 0.18 * S;
              h4.copy(cp[i]).addScaledVector(e.v, dy).addScaledVector(e.u, sgn * 0.4 * S);
              h5.copy(h4).addScaledVector(e.u, sgn * len);
              seg(h4, h5, 0.09 * S, k % 3 ? VIO : HOT, 1.1 * hot, 0.22 * S);
            }
            // pixel blocks hanging round it, jumping to new spots
            const nB = Math.round(6 + 14 * hot);
            for (let k = 0; k < nB; k++) {
              const fr = Math.floor(t * 12) * 3 + k * 29;
              const i = (fr * 104729) % cp.length, side = ((fr * 13) % 2) ? 1 : -1;
              const sz = (0.25 + ((fr * 7) % 5) * 0.12) * S;
              h4.copy(cp[i]).addScaledVector(e.u, side * (w + ((fr * 11) % 7) * 0.25 * S)).addScaledVector(e.v, (((fr * 3) % 7) - 3) * 0.3 * S);
              h5.copy(h4).addScaledVector(e.n, 0.01);
              seg(h4, h5.addScaledVector(e.u, sz), sz, [VIO, PINK, CYA, HOT][k % 4], 1.2, sz);
            }
            if (!reduce && Math.random() < 0.5 + hot * 0.5) { const p = cp[1 + Math.floor(rnd(0, cp.length - 2))]; spawn(p, _pv.copy(e.u).multiplyScalar(rnd(-3, 3) * S).addScaledVector(e.v, rnd(-1, 2) * S), Math.random() < 0.5 ? VIO : CYA, rnd(0.3, 0.6) * S, rnd(0.4, 0.8), G.box, { drag: 1.5 }); }
            if (Math.random() < 0.12 + 0.4 * hot) flare(cp[Math.floor(rnd(1, cp.length - 1))], VIO, rnd(2, 4) * S, 0.06, 0.8);
            if (inhale && !reduce) for (let k = 0; k < 3; k++) { const p = cp[Math.floor(rnd(1, cp.length - 1))]; _pv.copy(e.u).multiplyScalar(rnd(-1, 1)).addScaledVector(e.v, rnd(-1, 1)).normalize().multiplyScalar(4 * S); h4.copy(p).add(_pv); spawn(h4, _pv.multiplyScalar(-1 / 0.18), HOT, 0.35 * S, 0.18, G.dot); }
            if (inhale) juice('shake', 0.12 * inhale);
          }
        } else if (rift.visible && t > GB.boom + 0.3) riftDraw(crackPts(), 0, 0, 0);
        // ---- the blast ----
        if (t >= GB.boom && !e.boomDone) {
          e.boomDone = true;
          const h = e.hits[1] || e.hits[e.hits.length - 1];
          react(tg, 'stagger', (h && h.power) || 170);
          juice('stop', 110); juice('glitch', 1, 0.6);
          impact(e.c, VIO, 1.3 * S, { glyph: G.box, shake: 0.8, noRing: true });
          bigFlash(e.c, PINK, 6 * S, 0.7);
          e.shAt = t;
          const cp = crackPts();
          // the split (1 Dec 2026, no ring endings): every other crack point throws a stepped shard of
          // glitch out from the centre, in the crack's own plane, so the blast is the crack tearing open
          e.rays = [];
          for (let i = 0; i < cp.length; i += 2) {
            const d = new V().subVectors(cp[i], e.c); d.addScaledVector(e.n, -d.dot(e.n));
            if (d.lengthSq() < 1e-4) d.copy(e.u);
            d.normalize().addScaledVector(e.u, rnd(-0.3, 0.3)).addScaledVector(e.v, rnd(-0.3, 0.3)).normalize();
            e.rays.push({ p: cp[i].clone(), d, s: new V().crossVectors(d, e.n).normalize(), len: rnd(5, 10) * S, j: rnd(0.5, 1) * (i & 2 ? 1 : -1), c: [VIO, PINK, CYA, HOT][(i >> 1) % 4] });
          }
          for (let i = 0; i < 6; i++) {
            const a = i / 6 * Math.PI * 2 + rnd(-0.3, 0.3), d = new V().copy(e.u).multiplyScalar(Math.cos(a)).addScaledVector(e.v, Math.sin(a));
            e.rays.push({ p: e.c.clone(), d, s: new V().crossVectors(d, e.n).normalize(), len: rnd(8, 13) * S, j: rnd(0.5, 1) * (i & 1 ? 1 : -1), c: i & 1 ? PINK : CYA });
          }
          if (!reduce) for (let i = 0; i < cp.length; i += 2) burst(cp[i], 9, 14 * S, [VIO, PINK, CYA, HOT][i % 4], rnd(0.5, 0.9) * S, rnd(0.6, 1.1), G.box, { drag: 1.6 });
          smoke(e.c, 10, DEEP, 4 * S, 1.8, { speed: 5 * S, spread: 3 * S, alpha: 0.45, tint: 0.7 });
          light(e.c, VIO, 1.6, 0.5);
        }
        if (e.rays) {
          const v = (t - e.shAt) / 0.45;
          if (v >= 1) e.rays = null;
          else for (const r of e.rays) {
            const tip = r.len * ease(Math.min(1, v * 3.5)), base = r.len * Math.max(0, (v - 0.25) / 0.75), k = 1.6 * (1 - v);
            for (let q = 0; q < 3; q++) {
              const off = (q === 1 ? r.j : q === 2 ? -0.5 * r.j : 0) * 0.5 * S;
              t3.copy(r.p).addScaledVector(r.d, base + (tip - base) * q / 3).addScaledVector(r.s, off);
              t4.copy(r.p).addScaledVector(r.d, base + (tip - base) * (q + 1) / 3).addScaledVector(r.s, off);
              seg(t3, t4, 0.42 * S * (1 - 0.5 * v), r.c, 0.7 * k, 0.42 * S);
              seg(t3, t4, 0.1 * S, WHITE, 1.1 * k);
            }
          }
        }
        if (e.sh) {
          const u = (t - e.shAt) / 0.5;
          if (u >= 1) { freeShell(e.sh); e.sh = null; }
          else { e.sh.m.position.copy(e.c); e.sh.m.scale.setScalar((1 + 9 * ease(u)) * S); e.sh.m.material.uniforms.uAmt.value = 0.5 * (1 - u) * (1 - u); }
        }
        // the aftermath: a few blocks still glitching where the crack was
        if (t > GB.boom + 0.1 && t < GB.end - 0.3 && !reduce && Math.random() < 0.5) { const cp = crackPts(); const p = cp[Math.floor(rnd(0, cp.length))]; seg(p, h4.copy(p).addScaledVector(e.u, 0.4 * S), 0.4 * S, Math.random() < 0.5 ? VIO : CYA, 1.3 * (1 - (t - GB.boom) / (GB.end - GB.boom)), 0.4 * S); }
        return t < GB.end;
      };
      e.cleanup = () => { blade.visible = false; riftDraw(e.crack.length ? e.crack : [e.c, e.c], 0, 0, 0); if (e.sh) freeShell(e.sh); };
    };

    // Cryo lock (rebuilt 4 Dec 2026, Gid: "better visuals and alignment"): an ice bolt, then the floor freezes round
    // the target's feet and a ring of ice crystals breaks up out of it, leaning in and clamping its legs, while frost
    // crystals grow out of its body where the bolt struck. Nothing stands between you and the target's body: the
    // old cage of tall bars that leaned in over its head covered the whole boss on a close camera.
    SP['cryo-lock'] = (e, cs, tg) => {
      const S = sizeOf(tg) / 6, col = C('#bfefff'), deep = C('#4fb8ff'), mist = C('#cfefff'), white = C('#f2fbff');
      const hold = ((e.effect && e.effect.ms) || 5000) / 1000;
      P(tg, 'base', e.base = new V());
      // the trap is sized to the target's height, so it closes round a World Boss's legs as well as a titan's (Hs 1 at 8 high)
      P(tg, 'top', t1); const Hs = clamp(t1.y, 5, 40) / 8;
      sigil(cs, deep, 0.35, 1.8);
      P(cs, 'pos', t1);
      comet(t1, out => { P(tg, 'pos', out); out.z += 1.5 * S; return out; }, 0.45, deep, 1.2, null, { delay: 0.12, arc: 3, glyph: G.shard, core: col });
      // the trap: sixteen crystals round its feet in two rings, the inner ones taller, all leaning in
      e.ring = Array.from({ length: 16 }, (_, i) => {
        const inner = i % 2, a = (i / 16) * Math.PI * 2 + rnd(-0.12, 0.12);
        return { a, r: (inner ? 2.6 : 3.5) * rnd(0.92, 1.08), h: (inner ? rnd(4.2, 5.6) : rnd(2.4, 3.6)), w: inner ? 0.62 : 0.48,
          tilt: inner ? 0.42 : 0.3, d: 0.03 * (i % 8) + rnd(0, 0.05), spin: rnd(0, 6), dir: new V(), at: new V() };
      });
      // the crust: crystals that grow out of the target's body from where the bolt struck (Gid, 28 Nov 2026: "ice encasing")
      e.crust = Array.from({ length: 12 }, (_, i) => {
        const a = (i / 12) * Math.PI * 2 + rnd(-0.2, 0.2), el = rnd(-0.6, 0.8);
        return { off: new V(Math.cos(a) * Math.cos(el) * 2.6, Math.sin(el) * 3.2, Math.sin(a) * Math.cos(el) * 1.8 + 0.9), dir: new V(Math.cos(a) * 0.9, Math.sin(el) + 0.35, Math.sin(a) * 0.6 + 0.5).normalize(), len: rnd(1.2, 2.4), r: rnd(0.3, 0.5), d: 0.05 + Math.abs(el) * 0.25 + rnd(0, 0.12), spin: rnd(0, 6) };
      });
      e.strike = (i, h) => {
        P(tg, 'pos', t1); t1.z += 1.5 * S;
        e.iceAt = e.t;
        impact(t1, col, 1.0 * S, { glyph: G.shard, shake: 0.35, noRing: true, noFlare: true });
        flare(t1, white, 2.2 * S, 0.1, 1); light(t1, deep, 1.2, 0.4);
        burst(t1, 40, 9 * S, col, 0.45, 0.9, G.shard, { drag: 1.5 });
        // the floor freezes: a ring of cold light runs out from its feet and frost settles where it went
        decal(e.base, deep, 11 * Hs, hold + 0.6, 0.35, 0.6);
        shock(t2.copy(e.base).setY(0.06), col, 0.5 * Hs, 5.2 * Hs, 0.45, 0.16 * Hs, UP, 1.5);
        smoke(t2.copy(e.base).setY(0.3), 6, mist, 2.4 * S, 1.6, { flat: true, speed: 3 * S, alpha: 0.3, tint: 0.8 });
        react(tg, 'freeze', hold * 1000);
      };
      e.update = dt => {
        strikes(e);
        P(tg, 'base', e.base);
        if (e.iceAt === undefined) return e.t < 2;
        const tt = e.t - e.iceAt, end = hold - 0.1, out = tt > end ? (tt - end) / 0.35 : 0;
        if (out >= 1) {
          if (!e.broke) {
            e.broke = true;
            P(tg, 'pos', t1);
            for (const c of e.crust) { t2.copy(t1).addScaledVector(c.off, S); burst(t2, 4, 7 * S, col, 0.45, 0.8, G.shard, { grav: 14 }); }
            for (const s of e.ring) { t2.copy(s.at).addScaledVector(s.dir, s.h * S * 0.5); burst(t2, 6, 8 * S, col, 0.5, 0.9, G.shard, { grav: 14 }); }
            flare(t1, col, 3 * S, 0.2, 0.8);
            smoke(t2.copy(e.base).setY(1.2 * S), 6, mist, 2.6 * S, 1.4, { speed: 4, alpha: 0.3, tint: 0.8, spread: 2 * S });
            light(t1, deep, 1, 0.3);
          }
          return tt < end + 1.4;
        }
        // the trap round the feet: each crystal breaks up through the floor (it starts under it) and leans in
        for (const s of e.ring) {
          const g = backOut((tt - s.d) / 0.22);
          if (g <= 0) continue;
          s.at.set(e.base.x + Math.cos(s.a) * s.r * Hs, -0.6 * Hs, e.base.z + Math.sin(s.a) * s.r * Hs * 0.8);
          s.dir.set(-Math.cos(s.a) * s.tilt, 1, -Math.sin(s.a) * s.tilt * 0.8).normalize();
          const shimmer = 0.85 + 0.15 * Math.sin(e.t * 2.4 + s.a * 3);
          prism(s.at, s.dir, (s.h + 0.6) * Hs * g, s.w * Hs * (1 - out * 0.6), deep, col, shimmer * (1 - out), 4, s.spin);
          if (g > 0.95 && !s.lit) { s.lit = true; t3.copy(s.at).setY(0.1); burst(t3, 6, 5 * S, white, 0.3, 0.5, G.shard, { up: 1, grav: 10 }); }
        }
        // a hard ring of light where the ice meets the floor
        t3.copy(e.base).setY(0.06);
        circle(t3, UP, 3.9 * Hs, 0.1 * Hs, col, 1.1 * (1 - out) * clamp(tt / 0.2, 0, 1), 40, 0);
        circle(t3, UP, 2.2 * Hs, 0.06 * Hs, white, 0.8 * (1 - out) * clamp(tt / 0.2, 0, 1), 32, 0.4);
        // the crust on the body
        P(tg, 'pos', t1);
        for (const c of e.crust) {
          const g = backOut((tt - c.d) / 0.25);
          if (g <= 0) continue;
          t2.copy(t1).addScaledVector(c.off, S);
          prism(t2, c.dir, c.len * S * g, c.r * S * (1 - out), deep, col, (0.85 + 0.15 * Math.sin(e.t * 2 + c.spin)) * (1 - out), 4, c.spin);
        }
        // cold dust settling and a low mist at the feet
        if (!reduce && Math.random() < dt * 14) { t1.set(e.base.x + rnd(-4, 4) * S, rnd(0.5, 8) * S, e.base.z + rnd(-2, 3) * S); spawn(t1, _pv.set(rnd(-0.3, 0.3), -rnd(0.3, 0.8), rnd(-0.3, 0.3)), Math.random() < 0.3 ? white : col, 0.3 * S, 1.4, G.dot); }
        if (!reduce && Math.random() < dt * 4) { t1.set(e.base.x + rnd(-4, 4) * S, 0.4 * S, e.base.z + rnd(-2, 3) * S); puff(t1, _pv.set(rnd(-0.6, 0.6), 0.1, rnd(-0.3, 0.6)), mist, rnd(2, 3) * S, 1.8, 0.16); }
        return true;
      };
    };

    SP['electro-storm'] = (e, cs, tg) => {
      const S = sizeOf(tg) / 6, col = C('#7cc6ff'), core = C('#d2ecff'), dark = C('#3d5d86'), cloud = C('#232b38');
      const last = e.hits.length ? e.hits[e.hits.length - 1].at / 1000 : 3;
      sigil(cs, col, 0.5, 1.8);
      e.bolts = [];
      P(cs, 'pos', e.src = new V());
      e.chan = []; e.chanRe = 0;
      // chain lightning: from where a bolt struck, arcs jump across the target's body to two or three
      // more points (four on the last one), each a beat after the one before, with sparks where they land
      const chain = (from, n, w) => {
        let a = from;
        for (let c = 0; c < n; c++) {
          P(tg, 'pos', t4);
          const b = new V(t4.x + rnd(-3.2, 3.2) * S, t4.y + rnd(-3.5, 3) * S, t4.z + rnd(0.6, 1.8) * S);
          e.bolts.push({ from: a, to: b, t: -c * 0.05, life: 0.2, re: 0, pts: [], forks: [[]], chain: true, w });
          a = b;
        }
      };
      e.strike = (i, h) => {
        P(tg, 'top', t1); P(tg, 'pos', t2);
        const from = new V(t1.x + rnd(-5, 5) * S, t1.y + 2.4 * S, t1.z + rnd(-2, 2) * S);
        const big = i === e.hits.length - 1;
        // the big one goes to the floor at the target's feet; the rest hit the body
        const to = big ? (P(tg, 'base', t3), t3.clone().setY(0.2)) : new V(t2.x + rnd(-2.5, 2.5) * S, t2.y + rnd(-3, 4) * S, t2.z + 1.5 * S);
        e.bolts.push({ from, to, t: 0, life: big ? 0.38 : 0.24, re: 0, pts: [], forks: [[], [], []], big });
        if (!big) chain(to.clone(), i % 2 ? 2 : 1, 0.55); else { P(tg, 'pos', t5); chain(new V(t5.x, t5.y - 2 * S, t5.z + 1.5 * S), 4, 0.8); }
        burst(to, big ? 36 : 18, big ? 14 : 10, col, 0.35, 0.5, G.star, { drag: 2.5 });
        if (big) impact(to, col, 1.3 * S, { floor: true, shake: 0.6, noRing: true }); else { flare(to, core, 1.2 * S, 0.08, 0.9); flare(to, col, 3.6 * S, 0.22, 0.6); light(to, col, 0.9, 0.16); smoke(to, 2, dark, 1.6 * S, 0.8, { speed: 2, alpha: 0.3 }); juice('shake', 0.25); }
        flare(from, col, 2.4 * S, 0.12, 0.8);   // the cloud lights up where the bolt leaves it
        react(tg, big ? 'stagger' : 'flinch', h.power);
        if (big) juice('stop', 80);
      };
      e.update = dt => {
        strikes(e);
        P(tg, 'top', t1);
        // the call: a crackling bolt leaves your hand, arcs high and feeds the cloud over the target
        if (e.t < 0.85) {
          P(cs, 'pos', e.src);
          const go = ease(e.t / 0.3), k = e.t < 0.5 ? 1 : 1 - (e.t - 0.5) / 0.35;
          e.chanRe -= dt;
          if (e.chanRe <= 0) {
            e.chanRe = 0.14;
            for (let i = 0; i <= 18; i++) {
              const s2 = go * i / 18, sw = Math.sin(s2 * Math.PI) * (i && i < 18 ? 1 : 0);
              (e.chan[i] ||= new V()).lerpVectors(e.src, h0.set(t1.x, t1.y + 2.4 * S, t1.z), s2);
              e.chan[i].y += Math.sin(s2 * Math.PI) * 7;
              e.chan[i].x += rnd(-1, 1) * 0.9 * sw; e.chan[i].y += rnd(-1, 1) * 0.9 * sw; e.chan[i].z += rnd(-1, 1) * 0.5 * sw;
            }
          }
          line(e.chan, 0.3 * k, col, 0.35 * k, 0.5);
          line(e.chan, 0.08 * k, core, 1.5 * k, 0.5);
          if (e.t < 0.3) flare(e.chan[18], col, 3, 0.05, 1, 0.1);
          if (e.t < 0.06) { flare(e.src, core, 3, 0.15, 1.2); light(e.src, col, 0.6, 0.2); }
        }
        // the cloud: dark puffs turning in a disk over the target, lit from inside now and then
        const cloudOn = e.t < last + 0.4, grow = Math.min(1, e.t / 0.7);
        // (4 Dec 2026) the storm cell's crisp edge: two turning rings of light under the cloud, so it reads as a storm
        // and not as grey smoke
        if (e.t < last + 0.7) {
          const rk = Math.min(1, e.t / 0.5) * (e.t > last + 0.4 ? 1 - (e.t - last - 0.4) / 0.3 : 1);
          t2.set(t1.x, t1.y + 1.3 * S, t1.z);
          circle(t2, UP, 7.2 * S * grow, 0.1 * S, col, 1.1 * rk, 40, e.t * 0.8, 0.7);
          circle(t2, UP, 5.4 * S * grow, 0.06 * S, core, 0.9 * rk, 32, -e.t * 1.2, 0.55);
        }
        if (cloudOn) {
          e.cloudAcc = (e.cloudAcc || 0) + dt * (reduce ? 16 : 40);
          for (; e.cloudAcc >= 1; e.cloudAcc--) {
            const a = rnd(0, Math.PI * 2), r = rnd(0, 8) * S * grow;
            t2.set(t1.x + Math.cos(a) * r, t1.y + 2.4 * S + rnd(-0.8, 0.8) * S, t1.z + Math.sin(a) * r * 0.5);
            puff(t2, _pv.set(-Math.sin(a) * 2.5, rnd(-0.2, 0.2), Math.cos(a) * 1.2), Math.random() < 0.2 ? dark : cloud, rnd(3.6, 5.6) * S, rnd(1.3, 1.8), 0.8);
          }
          for (let k = 0; k < 2; k++) {
            const a = rnd(0, Math.PI * 2), r = rnd(0, 8) * S * grow;
            t2.set(t1.x + Math.cos(a) * r, t1.y + 2.4 * S + rnd(-0.8, 0.8) * S, t1.z + Math.sin(a) * r * 0.5);
            if (k === 0 && Math.random() < 0.6) spawn(t2, _pv.set(-Math.sin(a) * 2.5, 0, Math.cos(a) * 1.2), Math.random() < 0.3 ? col : dark, rnd(0.5, 0.9) * S, rnd(0.5, 0.9), G.dot);
          }
          if (Math.random() < dt * 2.5) { t2.set(t1.x + rnd(-7, 7) * S, t1.y + 2.4 * S + rnd(-1, 1) * S, t1.z + 1.5 * S); flare(t2, col, 2.2 * S, 0.1, 0.6); light(t2, col, 0.4, 0.1); if (e.t < 0.8 && !reduce) line(jag(t2, t3.copy(t2).add(_pv.set(rnd(-3, 3), rnd(-1, 1), 0).multiplyScalar(S)), 5, 0.3, e.tmpPts ||= []), 0.12 * S, core, 1.2); }
        }
        for (let b = e.bolts.length - 1; b >= 0; b--) {
          const B = e.bolts[b];
          B.t += dt; B.re -= dt;
          if (B.t > B.life) { e.bolts.splice(b, 1); continue; }
          if (B.t < 0) continue;
          if (B.chain && !B.lit) { B.lit = true; flare(B.to, core, 0.9 * S, 0.08, 0.8); flare(B.to, col, 1.8 * S, 0.14, 0.5); if (!reduce) burst(B.to, 10, 7, core, 0.28, 0.35, G.star, { drag: 3 }); }
          if (B.re <= 0) {
            B.re = 1;   // a bolt keeps its shape for its whole life: no 20 Hz strobe (4 Dec 2026)
            jag(B.from, B.to, B.chain ? 7 : 14, B.chain ? 0.22 : 0.15, B.pts);
            for (const [fi, f] of B.forks.entries()) {
              const at = B.pts[2 + fi * 4];
              t3.copy(at).add(_pv.set(rnd(-4, 4) * S, rnd(-3, -1) * S, rnd(-1, 1) * S).multiplyScalar(B.chain ? 0.4 : 1));
              jag(at, t3, 5, 0.25, f);
            }
          }
          // thickest and brightest on the first frame, then thinner, then breaking apart
          const u = B.t / B.life, k = u < 0.15 ? 1.3 : 1 - u * 0.8, wk = u < 0.15 ? 1.35 : 1 - u * 0.5;
          const w = (B.big ? 1.7 : B.chain ? B.w : 1.0) * S * wk;
          for (let i = 0; i < B.pts.length - 1; i++) {
            if (u > 0.6 && ((i * 7) % 3 === 0)) continue;
            const bend = 1 + 0.6 * Math.abs(Math.sin(i * 2.1));
            seg(B.pts[i], B.pts[i + 1], 0.8 * w * bend, col, 0.3 * k);
            seg(B.pts[i], B.pts[i + 1], 0.22 * w * bend, core, 1.3 * k);
          }
          for (const f of B.forks) { line(f, 0.7 * w, col, 0.5 * k, 0.6); line(f, 0.18 * w, core, 1.6 * k, 0.6); }
        }
        return e.t < last + 1.4;
      };
    };
    // Hyper thread (30 Nov 2026): a beam. Two threads, orange and white, braid out of you, run to the target and tie on
    // with a flash; the braid pulls tight and goes, and the overclock stays on you.
    SP['hyper-thread'] = (e, cs, tg) => {
      const col = C('#ff9a3d'), hi = C('#ffd28a'), hot = C('#ff6a1a'), S = sizeOf(tg) / 6;
      sigil(cs, col, 0.3, 2);
      P(cs, 'pos', t1); flare(t1, col, 2.4, 0.25, 0.8); burst(t1, 18, 5, col, 0.3, 0.5, G.dot, { up: 0.6, drag: 2 }); light(t1, col, 0.8, 0.4);
      e.a = new V(); e.b = new V(); e.p1 = new V(); e.p2 = new V(); e.d = new V(); e.x = new V(); e.y = new V();
      const N = 44;
      e.update = () => {
        P(cs, 'pos', e.a);
        if (tg) { P(tg, 'pos', e.b); e.b.z += 1 * S; } else e.b.copy(e.a).add(_pv.set(0, 0, -20));
        const reach = ease(e.t / 0.24), k = e.t < 0.6 ? 1 : 1 - (e.t - 0.6) / 0.35;
        if (k <= 0) return false;
        e.d.subVectors(e.b, e.a); const L = e.d.length(); e.d.divideScalar(L || 1);
        e.x.copy(Math.abs(e.d.y) > 0.9 ? Z : UP).cross(e.d).normalize(); e.y.copy(e.d).cross(e.x).normalize();
        const tight = e.t > 0.3 ? ease((e.t - 0.3) / 0.3) : 0, R0 = Math.max(0.5, 1.1 * S);
        for (let st = 0; st < 2; st++) {
          const c0 = st ? hi : col;
          for (let i = 0; i < N * reach - 1; i++) {
            const s = i / N, s1 = (i + 1) / N;
            const r0 = R0 * 1.4 * Math.pow(s, 0.8) * (1 - s * s) * (1 - 0.8 * tight) + 0.08, r1 = R0 * 1.4 * Math.pow(s1, 0.8) * (1 - s1 * s1) * (1 - 0.8 * tight) + 0.08;
            const f0 = s * 20 - e.t * 16 + st * Math.PI, f1 = s1 * 20 - e.t * 16 + st * Math.PI;
            e.p1.copy(e.a).addScaledVector(e.d, L * s).addScaledVector(e.x, Math.cos(f0) * r0).addScaledVector(e.y, Math.sin(f0) * r0);
            e.p2.copy(e.a).addScaledVector(e.d, L * s1).addScaledVector(e.x, Math.cos(f1) * r1).addScaledVector(e.y, Math.sin(f1) * r1);
            seg(e.p1, e.p2, 0.22, c0, 1.6 * k);
          }
        }
        // the beam's core and its glow
        t5.copy(e.a).addScaledVector(e.d, L * reach);
        seg(e.a, t5, 0.9 * (0.4 + tight), hot, 0.2 * k); seg(e.a, t5, 0.12, hi, 1.2 * k * (0.4 + tight));
        if (reach < 1) flare(t5, col, 2.5, 0.05, 1.2, 0.1);
        else if (!e.tied) {
          e.tied = true;
          flare(e.b, hi, 4 * S, 0.2, 1.3); flare(e.b, col, 8 * S, 0.35, 0.8);
          burst(e.b, 30, 10 * S, col, 0.4, 0.6, G.ember, { drag: 2 }); light(e.b, col, 1.4, 0.3);
          react(tg, 'flash', 0); juice('shake', 0.2);
        }
        // once tied on: chevrons race down the thread to the target, the overclock running into it (4 Dec 2026)
        if (reach >= 1) {
          const cw = Math.max(0.5, 0.7 * S);
          for (let c = 0; c < 5; c++) {
            const sv = (e.t * 1.6 + c / 5) % 1, kk = k * Math.sin(Math.PI * sv) * 1.6;
            t5.copy(e.a).addScaledVector(e.d, L * (0.12 + 0.8 * sv));
            t6.copy(t5).addScaledVector(e.d, -0.55 * cw);
            for (const sd of [-1, 1]) seg(h1.copy(t6).addScaledVector(e.x, sd * 0.5 * cw), t5, 0.13, c % 2 ? hi : col, kk);
          }
        }
        return true;
      };
      aura('hyper', true, { caster: cs, ms: (e.effect && e.effect.ms) || 8000 });
    };
    // Packet storm (30 Nov 2026): a swarm. The packets pour out of you in a stream, buzz over the target in a cloud
    // that never settles into a circle, and dive in one at a time; the last one lands hardest.
    SP['packet-storm'] = (e, cs, tg) => {
      const S = sizeOf(tg) / 6, col = C('#3ee6ff'), hi = C('#e6fdff'), deep = C('#1690b8');
      P(cs, 'pos', e.src = new V());
      sigil(cs, col, 0.5, 1.8);
      const n = Math.max(1, e.hits.length);
      e.pk = Array.from({ length: n }, (_, i) => ({ i, out: i * 0.035, dive: -1, pos: new V(), prev: new V(), from: null, done: false,
        f: [rnd(1.6, 3.4), rnd(2.4, 4.4), rnd(1.4, 3)], p: [rnd(0, 6.3), rnd(0, 6.3), rnd(0, 6.3)], r: rnd(0.45, 1), trail: [new V(), new V(), new V(), new V(), new V()] }));
      e.sc = new V();
      e.strike = i => { const p = e.pk[i]; if (!p) return; p.dive = e.t; p.from = p.pos.clone(); };
      e.update = () => {
        strikes(e);
        P(tg, 'pos', t1);
        // the swarm's centre hangs over the target's shoulder and wanders
        e.sc.copy(t1).add(_pv.set(Math.sin(e.t * 1.3) * 2 * S, 3.2 * S + Math.sin(e.t * 2.1) * 1.2 * S, 2.2 * S));
        let alive = 0;
        for (const p of e.pk) {
          if (p.done) continue;
          alive++;
          p.prev.copy(p.pos);
          // a buzzing cloud: three sines per packet make a squashed blob, not an orbit
          t2.set(Math.sin(e.t * p.f[0] + p.p[0]) * 6.5 * S, Math.sin(e.t * p.f[1] + p.p[1]) * 3 * S, Math.sin(e.t * p.f[2] + p.p[2]) * 2.6 * S).multiplyScalar(p.r).add(e.sc);
          if (p.dive >= 0) {
            const u = (e.t - p.dive) / 0.12;
            p.pos.lerpVectors(p.from, t1, easeIn(u));
            // the dive: a hard streak from where it left the swarm to where it is, so each one is seen going in
            seg(p.from, p.pos, 0.12 * S, hi, 1.4 * (1 - u * 0.5)); seg(p.from, p.pos, 0.36 * S, col, 0.5 * (1 - u * 0.5));
            if (u >= 1) {
              p.done = true;
              t3.copy(t1).add(_pv.set(rnd(-1, 1) * S, rnd(-1, 1) * S, 1.2 * S));
              // a white flash on every fourth packet only, so sixteen landings in a second don't strobe
              burst(t3, 10, 8, hi, 0.35, 0.4, G.box, { drag: 3 }); flare(t3, col, 3 * S, 0.14, 0.7); if ((p.i & 3) === 3) flare(t3, WHITE, 1.4 * S, 0.06, 0.9);
              if (alive === 1) impact(t3, col, 1.2 * S, { glyph: G.box, noRing: true }); else if ((e.k & 3) === 0) light(t3, col, 0.5, 0.12);
              react(tg, 'flinch', 9);
              continue;
            }
          } else {
            const u = clamp((e.t - p.out) / 0.6, 0, 1);
            P(cs, 'pos', t3); t3.lerp(t1, 0.18);
            if (u <= 0) { p.pos.copy(t3); continue; }
            p.pos.lerpVectors(t3, t2, ease(u));
            p.pos.y += Math.sin(u * Math.PI) * 2.2 * S;
            p.pos.addScaledVector(_pv.set(1, 0, 0), Math.sin(u * Math.PI) * (p.i % 2 ? 1 : -1) * 1.4 * S);
          }
          // the packet: a lit box pointing where it's going, with a trail of its last places
          t4.subVectors(p.pos, p.prev); const sp = t4.length();
          if (sp > 1e-4) t4.divideScalar(sp); else t4.set(0, 0, 1);
          t5.copy(p.pos).addScaledVector(t4, -0.32 * S); t6.copy(p.pos).addScaledVector(t4, 0.32 * S);
          seg(t5, t6, 0.42 * S, col, 0.7, 0.42 * S); seg(t5, t6, 0.2 * S, hi, 1.3, 0.2 * S);
          const tr = p.trail; tr.unshift(tr.pop().copy(p.pos));
          for (let j = 0; j < tr.length - 1; j++) if (tr[j + 1].lengthSq()) seg(tr[j], tr[j + 1], 0.14 * S * (1 - j / 5), deep, 0.9 * (1 - j / 5));
        }
        return alive > 0 && e.t < 6;
      };
    };
    // Neon nova (30 Nov 2026): a burst. Light is pulled into a point in front of the target, then neon blades shoot out
    // of it in every direction, long and short, and fly off, leaving embers. No rings.
    SP['neon-nova'] = (e, cs, tg) => {
      const S = sizeOf(tg) / 6, col = C('#ff3fd2'), hi = C('#ff9be6'), deep = C('#a01e86');
      sigil(cs, col, 0.4, 1.8);
      P(cs, 'pos', t1);
      comet(t1, out => { P(tg, 'pos', out); out.z += 1 * S; return out; }, 0.28, col, 1.3, at => { flare(at, hi, 5 * S, 0.12, 1.2); burst(at, 16, 6 * S, col, 0.35, 0.4, G.star, { drag: 3 }); }, { arc: 2.2, glyph: G.star });
      e.strike = (i, h) => {
        P(tg, 'pos', t1); t1.z += 1 * S;
        e.boom = e.t; e.at = t1.clone();
        t2.subVectors(camera.position, t1).normalize(); _u.copy(UP).cross(t2).normalize(); _v.copy(t2).cross(_u).normalize();
        e.blades = Array.from({ length: 18 }, (_, k) => {
          const a = k / 18 * Math.PI * 2 + rnd(-0.1, 0.1);
          const d = new V().copy(_u).multiplyScalar(Math.cos(a)).addScaledVector(_v, Math.sin(a)).addScaledVector(t2, rnd(-0.35, 0.5)).normalize();
          return { d, len: (k % 3 === 0 ? 13 : k % 3 === 1 ? 9.5 : 6.5) * S * rnd(0.85, 1.15), w: (k % 3 === 0 ? 0.75 : 0.5) * S, c: k % 2 ? hi : col };
        });
        bigFlash(t1, col, 4 * S, 0.7);
        burst(t1, 70, 22 * S, col, 0.5, 0.9, G.star, { drag: 1.4 });
        burst(t1, 40, 12 * S, EMBER, 0.35, 1.2, G.ember, { drag: 1, grav: 6 });
        impact(t1, col, 1.1 * S, { shake: 0.7, noRing: true });
        smoke(t1, 10, deep, 4 * S, 2, { speed: 8 * S, alpha: 0.35, spread: 2 * S });
        react(tg, 'stagger', h.power);
        juice('stop', 90);
      };
      e.update = () => {
        strikes(e);
        P(tg, 'pos', t1); t1.z += 1 * S;
        if (e.boom === undefined) {
          // the charge: streaks and sparks pulled into the point, which swells
          const g = clamp(e.t / 0.48, 0, 1);
          for (let k = 0; k < 4; k++) {
            t2.copy(t1).add(_pv.set(rnd(-1, 1), rnd(-1, 1), rnd(-0.4, 1)).normalize().multiplyScalar(10 * S));
            spawn(t2, _pv.subVectors(t1, t2).multiplyScalar(2.2), Math.random() < 0.3 ? hi : col, 0.45 * S, 0.45, G.dot);
          }
          if (!reduce) for (let k = 0; k < 8; k++) {
            t2.set(rnd(-1, 1), rnd(-1, 1), rnd(-0.3, 1)).normalize();
            const r0 = (12 - 10 * g) * S * rnd(0.7, 1);
            seg(t3.copy(t1).addScaledVector(t2, r0), t4.copy(t1).addScaledVector(t2, r0 * 0.55), 0.12 * S, k % 2 ? hi : col, 1.3 * g);
          }
          flare(t1, col, (1.5 + e.t * 4) * S, 0.08, 0.8); flare(t1, hi, 0.8 * S, 0.05, 1.2);
          return true;
        }
        const u = (e.t - e.boom) / 0.75;
        if (u >= 1) return e.t - e.boom < 1.4;
        for (const b of e.blades) {
          // each blade shoots out to its length, then its base lets go and it flies off
          const tip = b.len * ease(Math.min(1, u * 3.5)) + u * 6 * S, base = b.len * Math.max(0, (u - 0.2) / 0.8) * 1.1;
          t3.copy(e.at).addScaledVector(b.d, base + 0.4 * S); t5.copy(e.at).addScaledVector(b.d, tip);
          t4.lerpVectors(t3, t5, 0.45);
          const k = 1.6 * (1 - u);
          seg(t3, t4, b.w, col, 0.6 * k); seg(t4, t5, b.w * 0.45, b.c, 0.6 * k);
          seg(t3, t5, b.w * 0.16, hi, 0.9 * k);
        }
        if (u < 0.2) flare(e.at, hi, (3 + 5 * u) * S, 0.05, 1.1 * (1 - u / 0.2));
        return true;
      };
    };
    // System purge (30 Nov 2026): a sweep. A wall of scan light runs across the whole field from left to right, a hard
    // bright edge with a grid dragging behind it; as it crosses the target the code peels off it.
    SP['system-purge'] = (e, cs, tg) => {
      const S = sizeOf(tg) / 6, col = C('#b6ff5c'), hi = C('#f0ffd9');
      sigil(cs, col, 0.4, 1.8);
      e.c = new V(); e.n = new V(); e.r = new V(); e.top = new V(); e.base = new V();
      // the sweep runs from A to B seconds and crosses the target halfway, on the hit (0.7 in the boss modes)
      const hitAt = e.hits.length ? e.hits[0].at / 1000 : 0.7, A = Math.max(0.05, hitAt - 0.45), B = hitAt + 0.45;
      e.strike = (i, h) => {
        react(tg, 'flash', h.power); P(tg, 'pos', t1); t1.z += S;
        impact(t1, col, 0.8 * S, { glyph: G.hash, shake: 0.3, noRing: true, noFlare: true });
        if (!reduce) for (let k = 0; k < 44; k++) {
          t2.copy(t1).add(_pv.set(rnd(-4, 4), rnd(-6, 6), rnd(-1, 1)).multiplyScalar(S));
          t3.copy(e.r).multiplyScalar(rnd(3, 8) * S); t3.y += rnd(-1, 3) * S;
          spawn(t2, t3, Math.random() < 0.3 ? hi : col, 0.6 * S, rnd(0.5, 1.1), [G.hash, G.brace, G.zero, G.one][k % 4], { drag: 1 });
        }
      };
      e.update = () => {
        strikes(e);
        P(tg, 'pos', e.c); P(tg, 'top', e.top); P(tg, 'base', e.base);
        e.n.subVectors(camera.position, e.c).setY(0).normalize(); e.r.copy(UP).cross(e.n).normalize();
        const u = (e.t - A) / (B - A);
        if (u < 0) return true;
        if (u > 1.25) return false;
        const half = 16 * S, H = e.top.y + 5 * S, x = -half + 2 * half * clamp(u, 0, 1), k = u <= 1 ? 1 : 1 - (u - 1) / 0.25;
        t1.copy(e.base).setY(0).addScaledVector(e.n, 1.5 * S);
        t2.copy(t1).addScaledVector(e.r, x); t3.copy(t2).setY(H);
        // the edge, its foot on the floor, and the grid trailing behind it
        seg(t2, t3, 0.6 * S, col, 0.45 * k); seg(t2, t3, 0.16 * S, hi, 1.9 * k);
        seg(t4.copy(t2).addScaledVector(e.n, -7 * S).setY(0.1), t5.copy(t2).addScaledVector(e.n, 5 * S).setY(0.1), 0.22 * S, hi, 1.3 * k);
        for (let g = 1; g <= 7; g++) { const xx = x - g * 1.5 * S; if (xx < -half) break; t4.copy(t1).addScaledVector(e.r, xx); t5.copy(t4).setY(H); seg(t4, t5, 0.07 * S, col, (0.75 - g * 0.1) * k); }
        for (let g = 0; g <= 9; g++) {
          const y = H * g / 9, from = Math.max(-half, x - 10.5 * S);
          seg(t4.copy(t1).setY(y).addScaledVector(e.r, from), t5.copy(t1).setY(y).addScaledVector(e.r, x), 0.05 * S, col, 0.5 * k);
        }
        if (!reduce) for (let m = 0; m < 4; m++) {
          t4.copy(t2).setY(rnd(0.2, H)); t5.copy(e.r).multiplyScalar(rnd(-3, -1) * S); t5.y += rnd(-0.5, 1.5);
          spawn(t4, t5, Math.random() < 0.3 ? hi : col, 0.5 * S, 0.6, Math.random() < 0.5 ? G.hash : G.brace, { drag: 1 });
        }
        if (u < 1 && Math.random() < 0.4) flare(t4.copy(t2).setY(rnd(1, H)), hi, 2 * S, 0.06, 0.8);
        return true;
      };
    };

    SP['void-sphere'] = (e, cs, tg) => {
      const S = sizeOf(tg) / 6, vio = C('#b86bff'), pink = C('#ff8ae6'), hi = C('#f6e9ff'), ink = C('#1a0f2a');
      const hits = e.hits || [];
      const collapse = hits.length ? hits[hits.length - 1].at / 1000 : 2.9;
      P(cs, 'pos', e.src = new V());
      sigil(cs, vio, 0.6, 2);
      e.at = new V();
      const pull = { at: e.at, k: 0, swirl: 7 };
      e.pullI = pulls.push(pull) - 1;
      voidCore.visible = true; disk.visible = true;
      e.rim = shell(); e.rim.m.material.uniforms.uCol.value.copy(vio); e.rim.m.material.uniforms.uHex.value = 0;
      juice('dim', 0.45, collapse + 0.2);
      e.strike = (i, h) => {
        if (i < hits.length - 1) { react(tg, 'pull', h.power, e.at); juice('shake', 0.15); light(e.at, vio, 0.6, 0.2); return; }
        // the collapse goes off
        e.boom = e.t;
        burst(e.at, 220, 26 * S, vio, 0.6, 1.1, G.dot, { drag: 1.2 });
        burst(e.at, 90, 18 * S, hi, 0.45, 0.8, G.star, { drag: 1.5 });
        impact(e.at, vio, 2.4 * S, { shake: 1.1 });
        smoke(e.at, 14, vio, 5 * S, 2.4, { speed: 10 * S, alpha: 0.4, spread: 2 * S, tint: 0.6 });
        P(tg, 'base', t2); decal(t2, vio, 26 * S, 2, 1, 0.5);
        react(tg, 'break', h.power);
        juice('stop', 130); juice('glitch', 0.8, 0.4);
      };
      e.update = dt => {
        strikes(e);
        P(tg, 'pos', t1);
        // the orb flies out, stops in front of the target, grows, pulls, collapses and blows
        const stopAt = t2.copy(t1).add(t3.subVectors(e.src, t1).normalize().multiplyScalar(4 * S)).add(_pv.set(0, 1 * S, 0));
        const fly = clamp(e.t / 0.9, 0, 1);
        if (e.boom === undefined) {
          e.at.lerpVectors(e.src, stopAt, ease(fly)); e.at.y += Math.sin(fly * Math.PI) * 3;
          const grow = fly < 1 ? 0.35 + fly * 0.4 : 0.75 + ease((e.t - 0.9) / (collapse - 1.1)) * 2.2;
          const shrink = e.t > collapse - 0.2 ? clamp((collapse - e.t) / 0.2, 0, 1) : 1;
          const r = grow * shrink * S;
          voidCore.position.copy(e.at); voidCore.scale.setScalar(Math.max(0.01, r));
          e.rim.m.position.copy(e.at); e.rim.m.scale.setScalar(Math.max(0.01, r * 1.25));
          e.rim.m.material.uniforms.uAmt.value = 1.3;
          disk.position.copy(e.at); disk.lookAt(camera.position); disk.rotateX(-1.1);
          disk.scale.setScalar(Math.max(0.01, r * 3.4 * (fly < 1 ? 0.4 : 1)));
          diskMat.uniforms.uAmt.value = fly < 1 ? 0.5 : 1.2;
          diskMat.uniforms.uTime.value = e.t;
          circle(e.at, t4.subVectors(camera.position, e.at).normalize(), r * (1.6 + 0.2 * Math.sin(e.t * 20)), 0.05 * S, hi, 0.9 * shrink, 40);
          if (fly >= 1) {
            pull.k = 26 * S * shrink;
            // matter, blocks and dark dust spiral in from a wide ring
            for (let k = 0; k < 6; k++) {
              const a = rnd(0, Math.PI * 2), rr = rnd(9, 14) * S;
              t5.set(e.at.x + Math.cos(a) * rr, e.at.y + rnd(-3, 3) * S, e.at.z + Math.sin(a) * rr * 0.6);
              spawn(t5, _pv.set(-Math.sin(a) * 6 * S, 0, Math.cos(a) * 6 * S), Math.random() < 0.25 ? pink : Math.random() < 0.3 ? hi : vio, rnd(0.3, 0.6) * S, 1.4, k === 0 ? G.box : G.dot, { pull: e.pullI });
            }
            if (!reduce && Math.random() < dt * 14) { const a = rnd(0, 6.28), rr = rnd(5, 8) * S; t5.set(e.at.x + Math.cos(a) * rr, e.at.y + rnd(-2, 2) * S, e.at.z + Math.sin(a) * rr * 0.6); puff(t5, _pv.set(-Math.sin(a) * 4 - Math.cos(a) * 3, 0, Math.cos(a) * 4 - Math.sin(a) * 3), ink, rnd(3, 5) * S, 0.9, 0.5); }
            if (!reduce) juice('shake', 0.08);
          } else if (Math.random() < 0.8) spawn(e.at, _pv.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)), vio, 0.4 * S, 0.4, G.dot);
          return true;
        }
        pull.k = 0;
        voidCore.visible = false; disk.visible = false;
        const u = (e.t - e.boom) / 0.8;
        if (u >= 1) { if (e.rim) { freeShell(e.rim); e.rim = null; } pulls[e.pullI] = { at: new V(), k: 0 }; return false; }
        e.rim.m.scale.setScalar((1 + ease(u) * 16) * S); e.rim.m.material.uniforms.uAmt.value = (1 - u) * 1.5;
        circle(t5.copy(e.at).setY(0.15), UP, (2 + ease(u) * 26) * S, 0.4 * S, vio, 1.8 * (1 - u), 44);
        circle(e.at, t4.subVectors(camera.position, e.at).normalize(), (1 + ease(u) * 18) * S, 0.3 * S, hi, 1.6 * (1 - u), 44);
        circle(e.at, t6.set(1, 0.3, 0).normalize(), (1 + ease(u) * 12) * S, 0.2 * S, pink, 1.2 * (1 - u), 36);
        return true;
      };
      e.cleanup = () => { voidCore.visible = false; disk.visible = false; if (e.rim) freeShell(e.rim); };
    };

    SP['kernel-panic'] = (e, cs, tg) => {
      const S = sizeOf(tg) / 6, blue = C('#3d7bff'), pale = C('#cfe0ff'), warn = C('#ffd24a');
      const hold = ((e.effect && e.effect.ms) || 4000) / 1000;
      sigil(cs, blue, 0.3, 1.8);
      P(cs, 'pos', t1);
      comet(t1, out => { P(tg, 'pos', out); out.z += 1.5 * S; return out; }, 0.24, blue, 1, null, { delay: 0.1, arc: 1.5, glyph: G.brace });
      e.panels = Array.from({ length: 9 }, (_, i) => ({ a: -1.25 + (i / 8) * 2.5, y: rnd(-3, 7), d: i * 0.03, w: rnd(2.6, 4), h: rnd(1.6, 2.6) }));
      e.strike = (i, h) => {
        react(tg, 'stun', hold * 1000); juice('glitch', 1, 0.7); juice('tint', '#3d7bff', 0.3); juice('stop', 90);
        P(tg, 'pos', t1); t1.z += 1.5 * S;
        impact(t1, blue, 1.4 * S, { glyph: G.brace, shake: 0.5 });
        burst(t1, 30, 10, pale, 0.6, 0.9, G.brace, { drag: 2 });
        burst(t1, 10, 7, warn, 0.8, 0.9, G.bang, { drag: 2.5, up: 0.5 });
      };
      e.update = () => {
        strikes(e);
        P(tg, 'pos', t1);
        if (e.t < 0.38) return true;
        const tt = e.t - 0.38, end = hold;
        const out = tt > end ? (tt - end) / 0.3 : 0;
        if (out >= 1) {
          if (!e.broke) { e.broke = true; for (const p of e.panels) { t2.set(t1.x + Math.sin(p.a) * 8 * S, t1.y + p.y * S, t1.z + Math.cos(p.a) * 5 * S); burst(t2, 10, 6, blue, 0.6, 0.7, G.box, { grav: 6 }); } light(t1, blue, 0.8, 0.25); }
          return tt < end + 1;
        }
        for (const p of e.panels) {
          const g = backOut((tt - p.d) / 0.15);
          if (g <= 0) continue;
          t2.set(t1.x + Math.sin(p.a) * 8 * S, t1.y + p.y * S, t1.z + Math.cos(p.a) * 5 * S);
          const flick = ((tt * 1.6 + p.d * 11) % 1) < 0.07 ? 0.35 : 1;   // a dropout about every 0.6 s, not a strobe
          panel(t2, t1, p.w * S * g, p.h * S * g, blue, 0.5 * flick * (1 - out));
          for (let l = 0; l < 3; l++) {
            t3.copy(t2).add(_pv.set(0, (0.5 - l * 0.45) * S, 0)).lerp(t1, 0.02);
            t4.copy(t3).add(_pv.set(Math.cos(p.a) * p.w * 0.35 * S * (l === 2 ? 0.5 : 1), 0, -Math.sin(p.a) * p.w * 0.35 * S * (l === 2 ? 0.5 : 1)));
            seg(t3, t4, 0.1 * S, pale, 0.9 * flick * g * (1 - out));
          }
        }
        // error marks circling the target's head while it's stunned
        P(tg, 'top', t5);
        if (!reduce && Math.random() < 0.5) { const a = e.t * 3 + rnd(0, 0.4); spawn(t6.set(t5.x + Math.cos(a) * 3 * S, t5.y + 0.5 * S, t5.z + Math.sin(a) * 2 * S), _pv.set(-Math.sin(a) * 3, 0.6, Math.cos(a) * 2), warn, 0.7 * S, 0.5, G.bang); }
        circle(t6.copy(t5).setY(t5.y + 0.6 * S), UP, 3 * S, 0.08 * S, blue, 0.8 * (1 - out), 24, e.t * 3, 0.6);
        return true;
      };
    };

    // Root access (4 Dec 2026, Gid: "more distinct"): a key flies in and a big amber padlock locks onto the target's core,
    // the rings of a lock's tumblers closing round it. On the hit the shackle springs open, the lock breaks apart and a
    // shaft of amber light marks the weak point, then the root aura holds while it lasts.
    const lockShape = (c, size, open, col, k, w) => {
      camR.setFromMatrixColumn(camera.matrixWorld, 0); camU.setFromMatrixColumn(camera.matrixWorld, 1);
      const pt = (x, y, out) => out.copy(c).addScaledVector(camR, x * size).addScaledVector(camU, y * size);
      // the body
      const B = [[-0.55, 0.1], [0.55, 0.1], [0.55, -0.75], [-0.55, -0.75], [-0.55, 0.1]];
      for (let i = 1; i < B.length; i++) seg(pt(B[i - 1][0], B[i - 1][1], _ia), pt(B[i][0], B[i][1], _ib), w, col, k);
      // the keyhole
      circle(pt(0, -0.25, _ic), h5.subVectors(camera.position, c).normalize(), 0.11 * size, w * 0.7, col, k, 10);
      seg(pt(0, -0.33, _ia), pt(0, -0.55, _ib), w * 0.8, col, k);
      // the shackle: an arch on two legs, lifting and swinging open on the left leg's hinge
      const lift = 0.32 * open, sw = 0.9 * open;
      for (let i = 0; i <= 10; i++) {
        const a = Math.PI * i / 10, x0 = 0.36 * Math.cos(a), y0 = 0.42 + 0.36 * Math.sin(a) + lift;
        const x = -0.36 + (x0 + 0.36) * Math.cos(sw), z = (x0 + 0.36) * Math.sin(sw);
        pt(x, y0, h4).addScaledVector(h5.subVectors(camera.position, c).normalize(), z * size * -0.5);
        if (i) seg(h3, h4, w, col, k);
        h3.copy(h4);
      }
      seg(pt(-0.36, 0.1, _ia), pt(-0.36, 0.42 + lift, _ib), w, col, k);
      if (open < 0.15) seg(pt(0.36, 0.1, _ia), pt(0.36, 0.42, _ib), w, col, k);
    };
    SP['root-access'] = (e, cs, tg) => {
      const S = sizeOf(tg) / 6, amber = C('#ffc46b'), hi = C('#fff2d6'), deep = C('#b8741c');
      sigil(cs, amber, 0.35, 1.8);
      P(cs, 'pos', t1);
      comet(t1, out => { P(tg, 'pos', out); out.z += 1.5 * S; return out; }, 0.32, amber, 1.2, null, { delay: 0.12, arc: 2, glyph: G.key, core: hi });
      e.c = new V();
      e.strike = (i, h) => {
        P(tg, 'pos', t1); t1.z += 1.5 * S;
        impact(t1, amber, 1.0 * S, { glyph: G.key, shake: 0.35, noRing: true, noFlare: true });
        flare(t1, hi, 2.4 * S, 0.1, 1.1);
        react(tg, 'flash', h.power); e.lit = e.t;
        juice('stop', 55);
      };
      e.update = () => {
        strikes(e);
        P(tg, 'pos', e.c); e.c.addScaledVector(t2.subVectors(camera.position, e.c).normalize(), 1.5 * S);
        t2.subVectors(camera.position, e.c).normalize();
        const u = ease(e.t / 0.5), lit = e.lit === undefined ? -1 : e.t - e.lit;
        const fade = lit < 0.35 ? 1 : Math.max(0, 1 - (lit - 0.35) / 0.25);
        if (fade > 0) {
          // the tumblers: two broken rings closing in and turning, one fast and one slow
          const r = (6 - 3.6 * u) * S;
          circle(e.c, t2, r, 0.18 * S, amber, 1.3 * fade, 32, e.t * 3, 0.24);
          circle(e.c, t2, r, 0.18 * S, amber, 1.3 * fade, 32, e.t * 3 + Math.PI, 0.24);
          circle(e.c, t2, r * 1.2, 0.07 * S, hi, 0.9 * fade, 32, -e.t * 2, 0.16);
          circle(e.c, t2, r * 1.2, 0.07 * S, hi, 0.9 * fade, 32, -e.t * 2 + Math.PI, 0.16);
          // the lock: draws in from 0.15 s, opens on the hit
          const g = clamp((e.t - 0.15) / 0.25, 0, 1);
          if (g > 0) {
            const open = lit < 0 ? 0 : ease(lit / 0.16);
            const sz = 2.0 * S * (0.6 + 0.4 * backOut(g)) * (1 + 0.15 * Math.max(0, 1 - lit / 0.15) * (lit >= 0 ? 1 : 0));
            lockShape(e.c, sz, open, deep, 0.5 * g * fade, 0.34 * S);
            lockShape(e.c, sz, open, lit >= 0 && lit < 0.12 ? hi : amber, 1.5 * g * fade, 0.12 * S);
          }
        }
        if (lit >= 0.35 && !e.broke) {
          e.broke = true;
          burst(e.c, 26, 8 * S, amber, 0.5, 0.8, G.box, { drag: 1.5, grav: 6 });
          burst(e.c, 10, 5 * S, hi, 0.9, 0.9, G.lock, { drag: 3, up: 0.3 });
          light(e.c, amber, 1, 0.3);
        }
        // the shaft of light on the weak point, from above, as the lock gives
        if (lit >= 0) {
          const k = 1 - lit / 0.7;
          if (k > 0) { t3.copy(e.c).setY(e.c.y + 22 * S); seg(t3, e.c, 1.2 * S * k, amber, 0.5 * k); seg(t3, e.c, 0.3 * S * k, hi, 1.5 * k); }
        }
        if (Math.random() < 0.5 && fade > 0) { const a = e.t * 6; spawn(t4.copy(e.c).add(_pv.set(Math.cos(a) * 3 * S, -3 * S, Math.sin(a) * 2 * S)), _pv.set(0, 5 * S, 0), amber, 0.5 * S, 0.8, G.hash); }
        return e.t < 1.3;
      };
      aura('root', true, { target: tg, ms: (e.effect && e.effect.ms) || 6000 });
    };

    // Quantum split (rebuilt 4 Dec 2026, Gid: "more distinct and flashier"): a bright seam splits down through your bot,
    // and two lavender copies of it, wire diamonds the size of the bot, slide out to either side trailing afterimages.
    // They lock in place with a flash and shrink into the two diamonds that guard your combo while it lasts.
    const octa = (c, r, spin, col, k, w = 0.06, out = []) => {
      const cs2 = Math.cos(spin), sn = Math.sin(spin);
      const V6 = [[0, 1.5, 0], [0, -1.5, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]];
      for (let n = 0; n < 6; n++) { const [x, y, z] = V6[n]; (out[n] ||= new V()).set(c.x + (x * cs2 - z * sn) * r, c.y + y * r, c.z + (x * sn + z * cs2) * r); }
      for (const [p, q] of [[0, 2], [0, 3], [0, 4], [0, 5], [1, 2], [1, 3], [1, 4], [1, 5], [2, 4], [4, 3], [3, 5], [5, 2]]) seg(out[p], out[q], w, col, k);
      return out;
    };
    SP['quantum-split'] = (e, cs) => {
      const col = C('#d6b8ff'), hi = C('#f4ecff'), pink = C('#ff9be6'), cya = C('#9fe9ff');
      sigil(cs, col, 0.3, 1.8);
      P(cs, 'pos', t1);
      flare(t1, hi, 1.4, 0.12, 1);
      light(t1, col, 1, 0.4);
      e.pts = [];
      const SLIDE = 0.42, LOCK = 0.5;
      e.update = () => {
        P(cs, 'pos', t1);
        // the seam: a vertical line of light through the bot that opens out
        const su = e.t / 0.28;
        if (su < 1) {
          const k = Math.sin(Math.PI * su);
          seg(t2.set(t1.x, 0.05, t1.z), t3.set(t1.x, t1.y + 2.2, t1.z), 0.08 + 0.5 * su, col, 0.5 * k);
          seg(t2, t3, 0.05, hi, 1.6 * k);
        }
        if (e.t > LOCK + 0.35) return false;
        const u = ease(clamp(e.t / SLIDE, 0, 1)), lockK = e.t > LOCK ? 1 - (e.t - LOCK) / 0.35 : 1;
        for (const side of [-1, 1]) {
          const tint = side < 0 ? pink : cya;
          // afterimages along the slide, oldest faintest
          for (let j = 3; j >= 0; j--) {
            const uj = ease(clamp(e.t / SLIDE - j * 0.12, 0, 1));
            if (uj <= 0) continue;
            t2.set(t1.x + side * 2.4 * uj, t1.y + 0.4 * uj, t1.z - 0.4 * uj);
            const r = 0.9 - 0.3 * clamp((e.t - LOCK) / 0.35, 0, 1);
            octa(t2, r, e.t * 3 * side, j ? tint : col, (j ? 0.55 - j * 0.12 : 1.5) * lockK, j ? 0.04 : 0.075, e.pts);
          }
          t2.set(t1.x + side * 2.4 * u, t1.y + 0.4 * u, t1.z - 0.4 * u);
          seg(t3.copy(t1).setY(t1.y + 0.2), t2, 0.04, hi, 0.9 * (1 - u * 0.6) * lockK);
          if (e.t >= SLIDE && !e['lit' + side]) { e['lit' + side] = 1; flare(t2, hi, 1.6, 0.14, 1); burst(t2, 18, 5, tint, 0.3, 0.5, G.hex, { drag: 2.5 }); }
        }
        return true;
      };
      aura('split', true, { caster: cs });
    };

    SP['zero-day'] = (e, cs, tg) => {
      const S = sizeOf(tg) / 6, red = C('#ff3b4f'), hi = C('#fff0f0'), deep = C('#8a0f1c'), soot = C('#2a1013');
      const hits = e.hits || [];
      const at = hits.length ? hits[hits.length - 1].at / 1000 : 2;
      P(tg, 'top', e.top = new V());
      sigil(cs, red, at * 0.8, 2.2);
      juice('dim', 0.7, at + 0.4);
      P(cs, 'pos', e.src = new V());
      e.upPts = Array.from({ length: 17 }, () => new V());
      e.strike = (i, h) => {
        e.boom = e.t;
        P(tg, 'base', t1); P(tg, 'pos', t2);
        burst(t2, 260, 30 * S, red, 0.6, 1.2, G.dot, { drag: 1.1 });
        burst(t2, 120, 20 * S, hi, 0.5, 0.9, G.star, { drag: 1.4 });
        burst(t1.clone().setY(0.5), 80, 18 * S, red, 0.5, 1, G.one, { flat: true, drag: 1.2 });
        impact(t2, red, 3 * S, { shake: 1.3 });
        t1.y = 0.4;
        smoke(t1, 12, soot, 5 * S, 2.6, { up: 4, speed: 9 * S, alpha: 0.55, spread: 3 * S, tint: 0.5 });
        decal(t1, red, 34 * S, 2.6, 1, 0.3);
        if (!reduce) burst(t1, 40, 14 * S, CHIP, 0.6, 1.4, G.box, { up: 1.4, grav: 18, drag: 0.4 });
        react(tg, 'break', h.power);
        juice('stop', 170); juice('glitch', 0.8, 0.6); juice('tint', '#ff3b4f', 0.3);
      };
      e.update = () => {
        strikes(e);
        P(tg, 'base', t1); P(tg, 'pos', t2);
        const sky = t3.set(t2.x, e.top.y + 16 * S, t2.z);
        if (e.boom === undefined && e.t < 1.3) {
          // the upload: a red pillar climbs from you, then a stream of code arcs over to the target's sky
          P(cs, 'pos', e.src);
          const up = ease(e.t / 0.3), fade = e.t < 0.7 ? 1 : Math.max(0, 1 - (e.t - 0.7) / 0.5);
          h0.copy(e.src).setY(e.src.y + 7 * up);
          seg(e.src, h0, 0.8 * fade, deep, 0.4 * fade); seg(e.src, h0, 0.26 * fade, red, 0.9 * fade); seg(e.src, h0, 0.07 * fade, hi, 1.6 * fade);
          if (e.t < 0.1) flare(e.src, red, 4, 0.3, 0.9);
          // the stream lands over the target, low enough to stay in the game shot's frame
          h2.set(t2.x, e.top.y + 3 * S, t2.z);
          const go = clamp((e.t - 0.2) / 0.55, 0, 1);
          if (go > 0) {
            const tl = Math.max(0, go - 0.45);
            for (let i = 0; i <= 16; i++) {
              const s2 = tl + (go - tl) * i / 16;
              e.upPts[i].lerpVectors(h1.copy(e.src).setY(e.src.y + 7), h2, s2); e.upPts[i].y += Math.sin(s2 * Math.PI) * 6;
            }
            if (go >= 1 && !e.landed) { e.landed = true; flare(h2, red, 5 * S, 0.2, 0.9); burst(h2, 12, 6, hi, 0.4, 0.5, G.one, { drag: 2 }); }
            line(e.upPts, 0.9 * S * fade, red, 0.45 * fade, 0.7);
            line(e.upPts, 0.25 * S * fade, hi, 1.4 * fade, 0.7);
            if (!reduce && go < 1) for (let k = 0; k < 3; k++) spawn(e.upPts[16], _pv.set(rnd(-2, 2), rnd(-3, 1), rnd(-2, 2)), Math.random() < 0.3 ? hi : red, 0.7 * S, 0.7, [G.zero, G.one, G.hash][k], { drag: 1.5 });
          }
        }
        if (e.boom === undefined) {
          // red code falls in a ring, a target mark burns into the floor, then the charge gathers in the sky
          for (let k = 0; k < 5; k++) {
            const a = rnd(0, Math.PI * 2), rr = rnd(8, 15) * S;
            t4.set(t1.x + Math.cos(a) * rr, e.top.y + rnd(4, 12) * S, t1.z + Math.sin(a) * rr * 0.5);
            spawn(t4, _pv.set(0, -rnd(12, 20) * S, 0), Math.random() < 0.2 ? hi : red, rnd(0.6, 0.9) * S, 1.1, [G.zero, G.one, G.hash][Math.floor(rnd(0, 3))]);
          }
          const pulse = 0.5 + 0.5 * Math.sin(e.t * 18), g = clamp(e.t / at, 0, 1);
          seg(sky, t1, 0.12 * S, red, (0.5 + pulse) * Math.min(1, e.t * 2));
          t5.copy(t1).setY(0.1);
          circle(t5, UP, (12 - 8 * g) * S, 0.2 * S, red, (0.6 + 0.6 * pulse) * Math.min(1, e.t * 2), 48, e.t);
          circle(t5, UP, (9 - 6 * g) * S, 0.1 * S, hi, 0.6 * Math.min(1, e.t * 2), 3, -e.t * 1.5);
          if (e.t > at - 0.7) {
            const g2 = (e.t - (at - 0.7)) / 0.7;
            for (let k = 0; k < 6; k++) { t4.copy(sky).add(_pv.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize().multiplyScalar(8 * S)); spawn(t4, _pv.subVectors(sky, t4).multiplyScalar(3), Math.random() < 0.4 ? hi : red, 0.5 * S, 0.33, G.dot); }
            flare(sky, red, (3 + g2 * 14) * S, 0.06, 0.8);
            circle(sky, UP, (6 - g2 * 5) * S, 0.15 * S, red, 1.5, 32, e.t * 5);
            light(sky, red, 0.4 + g2 * 0.6, 0.1);
          }
          return true;
        }
        const u = (e.t - e.boom) / 0.9;
        if (u >= 1.6) return false;
        if (u < 1) {
          const k = 1 - u;
          seg(sky, t1, 6 * S * k, deep, 0.45 * k);   // (4 Dec 2026) a harder lance, less red haze round it
          seg(sky, t1, 3.2 * S * k, red, 1.0 * k);
          seg(sky, t1, 1.3 * S * k, hi, 2 * k);
          for (let w = 0; w < 3; w++) { const v = clamp(u * 1.3 - w * 0.15, 0, 1); if (v > 0 && v < 1) circle(t4.copy(t1).setY(0.15), UP, (2 + ease(v) * 34) * S, 0.5 * S, w === 1 ? hi : red, 2 * (1 - v), 48); }
        }
        // the aftermath: a crater rim still burning, embers drifting up
        const ka = u < 1 ? 1 : 1 - (u - 1) / 0.6;
        circle(t4.copy(t1).setY(0.1), UP, 7 * S, 0.3 * S, red, 1.1 * ka * (0.8 + 0.2 * Math.sin(e.t * 20)), 40);
        if (!reduce && Math.random() < 0.8) { const a = rnd(0, 6.28), rr = rnd(2, 7) * S; spawn(t5.set(t1.x + Math.cos(a) * rr, 0.3, t1.z + Math.sin(a) * rr), _pv.set(rnd(-0.5, 0.5), rnd(2, 5), rnd(-0.5, 0.5)), EMBER, 0.4, 1.2, G.ember, { drag: 0.6 }); }
        return true;
      };
    };

    function cast(id, ctx = {}) {
      const fn = SP[id];
      if (!fn) return null;
      const e = add({ id, special: true, hits: ctx.hits || [], effect: ctx.effect || {}, strike: () => {} });
      try { fn(e, ctx.caster, ctx.target); } catch (err) { console.error(err); e.update = () => false; }
      const tier = (ctx.effect && ctx.effect.tier) || ctx.tier || 0;
      if (tier >= 25) flourish(tier, id, ctx);
      return e;
    }
    // A special from the selector is dressed up by its tier (Gid, 30 Nov 2026: each tier clearly better
    // than the one below). Surge (25) and up: a column of light goes up from you as it leaves, glyphs ring
    // it, and the first hit throws a long anamorphic streak and a second ring.
    const TIER_FX = { 25: '#38b6ff', 50: '#a35bff', 75: '#ff7a3d', 100: '#ffb020' };
    function flourish(tier, id, ctx) {
      const sp = window.Combat && Combat.spell ? Combat.spell(id) : null;
      const col = C(sp ? sp.color : TIER_FX[tier] || '#38b6ff'), tc = C(TIER_FX[tier] || '#38b6ff'), big = tier >= 50 ? 1.4 : 1;
      const cs = ctx.caster, tg = ctx.target, S = sizeOf(tg) / 6;
      const first = ctx.hits && ctx.hits.length ? ctx.hits[0].at / 1000 : -1;
      const e = add({ id: 'tier' + tier, src: new V(), hit: new V(), done: false });
      P(cs, 'pos', e.src);
      decal(h0.set(e.src.x, 0.05, e.src.z), tc, 7 * big, 1.2, 0, 0.5);
      light(e.src, tc, 1.2 * big, 0.5);
      e.update = () => {
        P(cs, 'pos', e.src);
        const u = e.t / 0.55;
        if (u < 1) {
          const k = (1 - u) * (1 - u), g = ease(u / 0.3);
          t1.set(e.src.x, 0, e.src.z); t2.set(e.src.x, 30 * g, e.src.z);
          seg(t1, t2, 1.3 * big * k, tc, 0.2 * k); seg(t1, t2, 0.14 * big * k, WHITE, 0.6 * k);
          for (let i = 0; i < 3; i++) circle(t3.set(e.src.x, 0.2 + i * 1.6 + u * 5, e.src.z), UP, (2.6 + i * 0.6) * (0.6 + 0.4 * g), 0.07, i ? tc : WHITE, 1.4 * k, 36, e.t * (3 + i), 0.82);
          if (!reduce && Math.random() < 0.7) { const a = rnd(0, 6.28); spawn(t3.set(e.src.x + Math.cos(a) * 2.6, 0.3, e.src.z + Math.sin(a) * 2.6), _pv.set(0, rnd(6, 12), 0), Math.random() < 0.4 ? WHITE : tc, 0.5, 0.6, [G.hash, G.brace, G.one, G.zero][Math.floor(rnd(0, 4))], { drag: 1 }); }
        }
        if (first >= 0 && !e.done && e.t >= first) {
          e.done = e.t;
          P(tg, 'pos', e.hit); e.hit.addScaledVector(h1.subVectors(camera.position, e.hit).normalize(), 2 * S);
          light(e.hit, col, 1.8 * big, 0.35);
          juice('shake', 0.3 * big); juice('stop', 45);
        }
        if (e.done) {
          const v = (e.t - e.done) / 0.32;
          if (v < 1) {
            h1.subVectors(camera.position, e.hit).normalize(); h2.copy(UP).cross(h1).normalize();
            const k = (1 - v) * (1 - v), len = (7 + 6 * v) * S * big;
            seg(h3.copy(e.hit).addScaledVector(h2, -len), h4.copy(e.hit).addScaledVector(h2, len), 0.5 * S * k, col, 0.35 * k, 0.12 * S * k);
            seg(h3.copy(e.hit).addScaledVector(h2, -len * 0.7), h4.copy(e.hit).addScaledVector(h2, len * 0.7), 0.14 * S * k, WHITE, 1.4 * k, 0.04 * S * k);
          } else return false;
        }
        return e.t < Math.max(0.6, first + 0.5);
      };
    }

    // ---------- fizzles (Gid, 28 Nov 2026: "some fizzles or mistakes lead to the enemy blocking or dodging it") ----------
    // A typo in a spell word still throws it: it leaves the caster unstable, flickering between its own
    // colour and typo red and shedding sparks, and the target deals with it one of three ways, in turn:
    //   shield  a hex shield flashes up in front of it and the bolt shatters on it
    //   swat    it swings at the bolt and knocks it away; the bolt tumbles off and sputters out
    //   dodge   it sidesteps and the bolt sails past where it stood, then sputters out behind it
    // The target is told with react('block', 0, { at, how, side }) or react('dodge', 0, { side }).
    // Purely visual: the spell dealt no damage. Self buffs fizzle as a sputter at the caster.
    const TYPO = C('#ff4d5e'), ASH = C('#8a8f96'), GUARD = C('#9fe9ff');
    const FIZZ = ['shield', 'dodge', 'swat'];
    let fzN = Math.floor(Math.random() * 3);
    function fizzle(id, ctx = {}) {
      const cs = ctx.caster, tg = ctx.target, S = sizeOf(tg) / 6, BS = 1.3 * S + 0.3;   // BS: the bolt's size
      const sp = window.Combat && Combat.spell ? Combat.spell(id) : null;
      const col = C(sp ? sp.color : '#ffffff'), hi = C('#ffffff');
      const e = add({ id: 'fizzle', how: '', trail: Array.from({ length: 12 }, () => new V()), nTrail: 0, from: new V(), pos: new V(), vel: new V(), side: Math.random() < 0.5 ? -1 : 1 });
      P(cs, 'pos', e.from);
      // the stutter at the caster: a broken cast circle and a puff of sparks
      flare(e.from, col, 2.6, 0.14, 0.9); flare(e.from, TYPO, 1.6, 0.1, 1);
      if (!reduce) burst(e.from, 12, 4, col, 0.3, 0.45, G.dot, { drag: 3 });
      const self = !sp || !sp.strike || !tg;
      if (self) {
        e.how = 'sputter';
        smoke(e.from, 4, ASH, 1.6, 1, { speed: 1.5, alpha: 0.35, tint: 0 });
        burst(e.from, 8, 3, TYPO, 0.6, 0.6, G.bang, { drag: 2.5, up: 0.6 });
        e.update = () => {
          P(cs, 'pos', t1);
          const u = e.t / 0.6; if (u >= 1) return false;
          circle(t2.copy(t1).setY(0.08), UP, 1.6, 0.06, Math.random() < 0.4 ? TYPO : col, 1.2 * (1 - u) * (Math.random() < 0.3 ? 0.2 : 1), 36, e.t, 0.35 + 0.4 * Math.random());
          return true;
        };
        return e;
      }
      e.how = ctx.how && FIZZ.includes(ctx.how) ? ctx.how : FIZZ[fzN++ % 3];
      const fly = 0.5;
      P(tg, 'pos', e.goal = new V());
      e.dir = new V().subVectors(e.goal, e.from); e.dist = e.dir.length(); e.dir.divideScalar(e.dist || 1);
      e.lat = new V().crossVectors(e.dir, UP).normalize();
      // where the bolt ends its flight: the shield in front of the target, just short of it for a swat,
      // and beside where it stood for a dodge (the target steps the other way)
      const stand = e.how === 'shield' ? 3.4 * S : e.how === 'swat' ? 2 * S : 0;
      e.end = new V().copy(e.goal).addScaledVector(e.dir, -stand);
      if (e.how === 'swat') e.end.addScaledVector(e.lat, e.side * 1.4 * S);
      if (e.how === 'dodge') e.end.addScaledVector(e.lat, -e.side * 3.6 * S).addScaledVector(UP, 0.8 * S);
      e.arc = Math.min(3, e.dist * 0.08);
      e.phase = 0;   // 0 flying, 1 after the shield, swat or pass
      const head = (u, out) => { out.lerpVectors(e.from, e.end, u); out.y += Math.sin(u * Math.PI) * e.arc; return out; };
      e.update = dt => {
        // the target's reaction comes a beat before the bolt arrives, so it reads as the cause
        if (!e.told && e.t > fly * (e.how === 'dodge' ? 0.4 : 0.62)) {
          e.told = true;
          if (e.how === 'dodge') react(tg, 'dodge', 0, { side: e.side });
          else react(tg, 'block', 0, { at: e.end.clone(), how: e.how, side: e.side });
        }
        if (e.phase === 0) {
          const u = e.t / fly;
          if (u < 1) {
            head(easeIn(u) * 0.55 + u * 0.45, e.pos);
          } else {
            e.phase = 1; e.hitT = e.t; e.pos.copy(e.end);
            if (e.how === 'shield') {
              // the shield flashes up and the bolt shatters on it
              e.sh = shell(); e.sh.m.material.uniforms.uCol.value.copy(GUARD); e.sh.m.material.uniforms.uHex.value = 1;
              flare(e.end, WHITE, 3 * S, 0.1, 1.2, 0.3); flare(e.end, GUARD, 6 * S, 0.35, 0.8);
              burst(e.end, 26, 9 * S, col, 0.4, 0.6, G.box, { grav: 10, drag: 1 });
              burst(e.end, 18, 7 * S, GUARD, 0.35, 0.5, G.hex, { drag: 3 });
              burst(e.end, 6, 3, TYPO, 0.7 * Math.sqrt(S), 0.7, G.bang, { drag: 2.5, up: 0.4 });
              smoke(e.end, 4, ASH, 1.8 * S, 1, { speed: 1.5, alpha: 0.32, tint: 0.1 });
              light(e.end, GUARD, 0.6, 0.25);
              juice('shake', 0.12);
            } else if (e.how === 'swat') {
              // knocked away: off to the side and up, tumbling
              e.vel.copy(e.lat).multiplyScalar(e.side * 20 * Math.sqrt(S)).addScaledVector(UP, 12).addScaledVector(e.dir, -5);
              flare(e.end, WHITE, 2.4 * S, 0.08, 1.1, 0.3); flare(e.end, col, 4 * S, 0.25, 0.7);
              burst(e.end, 16, 8 * S, col, 0.35, 0.45, G.star, { drag: 2.5 });
              juice('shake', 0.1);
            } else {
              // sails on past where the target stood, veering away from it so the miss stays in sight
              const sp2 = e.dist / fly;
              e.vel.copy(e.dir).multiplyScalar(sp2 * 0.55).addScaledVector(e.lat, -e.side * sp2 * 0.3).addScaledVector(UP, 4);
            }
          }
        } else {
          const v = e.t - e.hitT;
          if (e.how === 'shield') {
            const k = 1 - v / 0.45;
            if (e.sh) {
              if (k <= 0) { freeShell(e.sh); e.sh = null; }
              else {
                e.sh.m.position.copy(e.end).addScaledVector(e.dir, 0.6 * S); e.sh.m.lookAt(e.from);
                const g = backOut(v / 0.12);
                e.sh.m.scale.set(3.4 * S * g, 3.4 * S * g, 0.5 * S * g); e.sh.m.material.uniforms.uAmt.value = 1.0 * k * k;
              }
            }
            if (k > 0) { circle(e.end, e.dir, 3.4 * S * (0.9 + 0.4 * ease(v / 0.3)), 0.12 * S, GUARD, 1.3 * k, 6, 0.5); circle(e.end, e.dir, 2.2 * S, 0.06 * S, WHITE, k, 6, 0.5 + v * 2); }
            if (v > 0.6) { if (e.sh) { freeShell(e.sh); e.sh = null; } return false; }
            e.nTrail = 0;
            return true;
          }
          // the swipe that knocked it away: a white arc across the contact, on the side it was sent
          if (e.how === 'swat' && v < 0.18) {
            t2.subVectors(camera.position, e.end).normalize();
            _u.copy(UP).cross(t2).normalize(); _v.copy(t2).cross(_u).normalize();
            const R = 2.4 * S, sw = ease(v / 0.1), kk = 1 - v / 0.18;
            for (let i = 0; i < 10; i++) {
              const a0 = e.side * (-1.3 + 2.4 * sw * i / 10), a1 = e.side * (-1.3 + 2.4 * sw * (i + 1) / 10);
              t3.copy(e.end).addScaledVector(_u, Math.sin(a0) * R).addScaledVector(_v, (Math.cos(a0) - 0.6) * R);
              t4.copy(e.end).addScaledVector(_u, Math.sin(a1) * R).addScaledVector(_v, (Math.cos(a1) - 0.6) * R);
              const w = Math.sin(Math.PI * (i + 0.5) / 10);
              seg(t3, t4, 0.5 * S * w, GUARD, 0.6 * kk); seg(t3, t4, 0.14 * S * w, WHITE, 1.6 * kk);
            }
          }
          // swat and dodge: the bolt flies on, losing itself, then goes out with a pop
          const life = e.how === 'swat' ? 0.42 : 0.4;
          if (v >= life) {
            if (!e.out) {
              e.out = true;
              flare(e.pos, col, 2.2 * S, 0.18, 0.8); flare(e.pos, TYPO, 1.4 * S, 0.12, 1);
              burst(e.pos, 14, 4, col, 0.3, 0.5, G.dot, { drag: 2, grav: 4 });
              burst(e.pos, 6, 2.5, TYPO, 0.6 * Math.sqrt(S), 0.7, G.bang, { drag: 2.5, up: 0.5 });
              smoke(e.pos, 5, ASH, 2 * S, 1.2, { speed: 1.4, alpha: 0.35, tint: 0.1 });
              if (e.pos.y < 3) decal(e.pos, col, 3 * S, 0.7, 0.5);
            }
            return v < life + 0.4;
          }
          e.vel.y -= (e.how === 'swat' ? 22 : 6) * dt;
          e.pos.addScaledVector(e.vel, dt);
          if (e.pos.y < 0.3) { e.pos.y = 0.3; e.vel.y = Math.abs(e.vel.y) * 0.3; }
        }
        // the bolt: a flickering head and a broken trail of its last positions
        const tr = e.trail; tr.unshift(tr.pop().copy(e.pos)); e.nTrail = Math.min(tr.length, e.nTrail + 1);
        const dying = e.phase === 1 ? clamp(1 - (e.t - e.hitT) / 0.6, 0.2, 1) : 1;
        for (let j = 0; j < e.nTrail - 1; j++) {
          const f = 1 - j / tr.length, c2 = Math.random() < 0.3 ? TYPO : col;
          seg(tr[j], tr[j + 1], 0.6 * BS * f, c2, 0.45 * f * dying);
          if (Math.random() < 0.2) continue;   // the core breaks up: the instability
          seg(tr[j], tr[j + 1], 0.16 * BS * f, hi, 1.3 * f * dying);
        }
        const fl = Math.random();
        flare(e.pos, fl < 0.25 ? TYPO : col, (2.4 + fl * 2) * BS * dying, 0.05, 1.1, 0.1);
        flare(e.pos, WHITE, 0.9 * BS * dying, 0.04, 1, 0.1);
        if (!reduce) for (let q = 0; q < 2; q++) spawn(e.pos, _pv.set(rnd(-3, 3), rnd(-1, 3), rnd(-3, 3)), Math.random() < 0.35 ? TYPO : col, 0.35 * BS, 0.5, Math.random() < 0.15 ? G.bang : G.dot, { grav: 9, drag: 1 });
        if (!reduce && Math.random() < dt * 12) puff(e.pos, _pv.set(rnd(-0.4, 0.4), 0.6, rnd(-0.4, 0.4)), ASH, 1.3 * BS, 0.6, 0.28);
        return true;
      };
      e.cleanup = () => { if (e.sh) freeShell(e.sh); };
      return e;
    }

    // ---------- statuses that stay on screen ----------
    function aura(name, on, ctx = {}) {
      const cur = auras[name];
      if (!on) { if (cur) cur.ending = cur.ending || cur.t; return; }
      if (cur && !cur.ending) { cur.ctx = ctx; if (ctx.ms) cur.until = cur.t + ctx.ms / 1000; return; }
      const a = { name, ctx, t: 0, ending: 0, until: ctx.ms ? ctx.ms / 1000 : 0, ghosts: [1, 1] };
      auras[name] = a;
    }
    const AU = { ward: C('#7dffc4'), cshield: C('#7dd8ff'), split: C('#d6b8ff'), root: C('#ffc46b'), hyper: C('#ffb066'), frenzy: C('#ff6a2a') };
    // ---------- buff read-outs (World Boss, 28 Nov 2026: "hard to see at the raid's camera distance") ----------
    // Each buff on your bot also gets a timer bar (1 Dec 2026: was a ring round the bot) in the buff's colour, an icon above the bot that
    // matches its chip in the HUD (a shield for safe mode, a shield with a chevron for combo shield, chevrons
    // for hyper thread, a flame for frenzy, two diamonds for quantum split, a plus for binary rain), a flare as
    // it starts and a collapse as it ends. All of it grows with the camera's distance, so it reads as well from
    // the raid's view (about 22 units back) as from a duel's, and stacked buffs take the next ring out.
    const ICON = {
      ward: [[[-0.6, 0.6], [0.6, 0.6], [0.6, 0], [0, -0.75], [-0.6, 0], [-0.6, 0.6]]],
      cshield: [[[-0.6, 0.6], [0.6, 0.6], [0.6, 0], [0, -0.75], [-0.6, 0], [-0.6, 0.6]], [[-0.3, 0.25], [0, -0.1], [0.3, 0.25]]],
      hyper: [[[-0.5, 0], [0, 0.5], [0.5, 0]], [[-0.5, -0.45], [0, 0.05], [0.5, -0.45]]],
      frenzy: [[[0, 0.75], [0.45, 0.05], [0.3, -0.55], [0, -0.7], [-0.3, -0.55], [-0.45, 0.05], [0, 0.75]], [[0, 0.15], [0.18, -0.25], [0, -0.45], [-0.18, -0.25], [0, 0.15]]],
      split: [[[-0.6, 0], [-0.3, 0.45], [0, 0], [-0.3, -0.45], [-0.6, 0]], [[0, 0], [0.3, 0.45], [0.6, 0], [0.3, -0.45], [0, 0]]],
      rain: [[[0, 0.6], [0, -0.6]], [[-0.6, 0], [0.6, 0]]],
    };
    const camR = new V(), camU = new V(), _ia = new V(), _ib = new V(), _ic = new V();
    const viewScale = at => Math.max(1, Math.min(2.4, at.distanceTo(camera.position) / 13));
    function icon(name, at, size, col, k) {
      camR.setFromMatrixColumn(camera.matrixWorld, 0); camU.setFromMatrixColumn(camera.matrixWorld, 1);
      for (const line of ICON[name]) for (let i = 1; i < line.length; i++) {
        _ia.copy(at).addScaledVector(camR, line[i - 1][0] * size).addScaledVector(camU, line[i - 1][1] * size);
        _ib.copy(at).addScaledVector(camR, line[i][0] * size).addScaledVector(camU, line[i][1] * size);
        // each stroke runs a little past its corners so the outline closes
        _ic.subVectors(_ib, _ia).setLength(0.06 * size); _ia.sub(_ic); _ib.add(_ic);
        seg(_ia, _ib, 0.13 * size, col, k);
      }
    }
    // slot: which ring this buff takes (stacked buffs go out a ring each); called after the buff's own drawing
    function readout(name, a, at, col, k, slot, slots) {
      const S = viewScale(at);
      // the icon over the bot, side by side when there are several
      camR.setFromMatrixColumn(camera.matrixWorld, 0); camU.setFromMatrixColumn(camera.matrixWorld, 1);
      _ib.copy(at).addScaledVector(camR, (slot - (slots - 1) / 2) * 1.05 * S); _ib.y += 1.85 * S + Math.sin(a.t * 3) * 0.05 * S;
      const st = 1 - Math.min(1, a.t / 0.45);
      if (st > 0 && !a.flared) { a.flared = 1; flare(_ib, col, 1.6 * S, 0.3, 0.8); }
      icon(name, _ib, 0.5 * S, col, (1.3 + 0.25 * Math.sin(a.t * 5)) * k + st * 1.2);
      // its timer (1 Dec 2026, no rings round the bot): a short bar under the icon that runs down; the heal has none
      if (name !== 'rain') {
        const left = a.ending ? 0 : a.until ? clamp(1 - a.t / a.until, 0, 1) : 1, L = 0.42 * S;
        _ia.copy(_ib).addScaledVector(camU, -0.48 * S).addScaledVector(camR, -L);
        seg(_ia, _ic.copy(_ia).addScaledVector(camR, 2 * L), 0.07 * S, col, 0.3 * k);
        if (left > 0) seg(_ia, _ic.copy(_ia).addScaledVector(camR, 2 * L * left), 0.07 * S, col, 1.4 * k);
      }
      if (a.ending && !a.dimmed) { a.dimmed = 1; burst(_ib, 12, 3 * S, col, 0.25 * S, 0.45, G.dot, { drag: 2 }); }
    }
    function drawAura(a, dt) {
      a.t += dt;
      if (a.until && a.t > a.until && !a.ending) a.ending = a.t;
      const k = a.ending ? 1 - (a.t - a.ending) / 0.4 : Math.min(1, a.t / 0.3);
      if (k <= 0) return false;
      const cs = a.ctx.caster, tg = a.ctx.target;
      if (a.name !== 'root' && ICON[a.name] && cs) {
        const mine = Object.keys(auras).filter(n => n !== 'root' && ICON[n]);
        P(cs, 'pos', t1); readout(a.name, a, t1, AU[a.name], k, Math.max(0, mine.indexOf(a.name)), mine.length);
      }
      if (a.name === 'ward') {
        // safe mode held (30 Nov 2026): three small hex plates hang in front of your bot, facing the way it looks, and
        // drift a little; a bright edge runs round them now and then. The wall it came from, kept small.
        P(cs, 'pos', t1);
        const col = AU.ward;
        if (tg) { P(tg, 'pos', t2); t3.subVectors(t2, t1).setY(0); } else t3.set(0, 0, -1);
        if (t3.lengthSq() < 1e-4) t3.set(0, 0, -1);
        t3.normalize(); t4.copy(UP).cross(t3).normalize();
        const flick = (a.t * 0.6) % 1;
        for (let i = 0; i < 3; i++) {
          const x = (i - 1) * 0.62, y = (i === 1 ? 0.25 : -0.12) + Math.sin(a.t * 1.6 + i) * 0.05;
          t5.copy(t1).addScaledVector(t3, 1.05 - Math.abs(x) * 0.25).addScaledVector(t4, x).addScaledVector(UP, y);
          circle(t5, t3, 0.36, 0.045, col, 0.9 * k, 6, Math.PI / 6);
          circle(t5, t3, 0.36, 0.06, WHITE, 1.2 * k * Math.max(0, 1 - Math.abs(flick * 3 - i) * 2), 6, Math.PI / 6);
        }
      } else if (a.name === 'cshield') {
        P(cs, 'pos', t1);
        const col = AU.cshield;
        for (let i = 0; i < 4; i++) {
          const ang = a.t * 1.2 + i * Math.PI / 2;
          circle(t2.set(t1.x + Math.cos(ang) * 1.9, t1.y, t1.z + Math.sin(ang) * 1.9), t3.set(Math.cos(ang), 0, Math.sin(ang)), 0.55, 0.06, col, 1.1 * k, 6, a.t);
        }
      } else if (a.name === 'hyper') {
        P(cs, 'pos', t1);
        const col = AU.hyper;
        camR.setFromMatrixColumn(camera.matrixWorld, 0);
        for (let i = 0; i < 6; i++) {
          const side = i < 3 ? -1 : 1, ph = (a.t * 1.8 + i * 0.37) % 1;
          t2.copy(t1).addScaledVector(camR, side * (0.95 + 0.18 * (i % 3))); t2.y += -1.1 + ph * 2.4;
          seg(t2, t3.copy(t2).setY(t2.y + 0.6), 0.06, i % 2 ? WHITE : col, 1.3 * k * Math.sin(Math.PI * ph));
        }
      } else if (a.name === 'frenzy') {
        P(cs, 'pos', t1);
        const fz = true, col = AU.frenzy;
        for (const s of [0, Math.PI]) {
          let pv = null;
          for (let j = 0; j <= 16; j++) {
            const h = Math.max(0.1, t1.y - 1.8) + j / 16 * 3.6, ang = a.t * (fz ? 8 : 5) + s + j * 0.6;
            const p = t3.set(t1.x + Math.cos(ang) * 1.3, h, t1.z + Math.sin(ang) * 1.3);
            if (pv) seg(pv, p, 0.1, s ? WHITE : col, (s ? 0.8 : 1.4) * k);
            pv = t4.copy(p);
          }
        }
        if (Math.random() < 0.5) spawn(t5.set(t1.x + rnd(-1, 1), 0.3, t1.z + rnd(-1, 1)), _pv.set(0, rnd(2, 4), 0), col, 0.3, 0.8, G.dot);
        // frenzy runs hotter: embers off you and a ring at your feet that beats like a pulse
        if (fz) {
          if (!reduce && Math.random() < 0.6) spawn(t5.set(t1.x + rnd(-0.9, 0.9), t1.y + rnd(-0.6, 0.8), t1.z + rnd(-0.9, 0.9)), _pv.set(rnd(-0.5, 0.5), rnd(2.5, 4.5), rnd(-0.5, 0.5)), Math.random() < 0.4 ? EMBER : col, 0.32, 0.7, G.ember, { drag: 1 });
          const beat = Math.pow(0.5 + 0.5 * Math.sin(a.t * 9), 3);
          circle(t5.copy(t1).setY(0.08), UP, 1.5 + beat * 0.3, 0.07, col, (0.5 + beat * 0.9) * k, 28);
        }
      } else if (a.name === 'split') {
        P(cs, 'pos', t1);
        const col = AU.split;
        a.ghosts.forEach((g, i) => {
          if (!g) return;
          const side = i ? 1 : -1;
          t2.set(t1.x + side * (2.4 + Math.sin(a.t * 3) * 0.2), t1.y + 0.4, t1.z - 0.4);
          const r = 0.6, spin = a.t * 2;
          const pts = (a.pts ||= Array.from({ length: 6 }, () => new V()));
          [[0, r * 1.5, 0], [0, -r * 1.5, 0], [r, 0, 0], [-r, 0, 0], [0, 0, r], [0, 0, -r]].forEach(([x, y, z], n) => pts[n].set(t2.x + x * Math.cos(spin) - z * Math.sin(spin), t2.y + y, t2.z + x * Math.sin(spin) + z * Math.cos(spin)));
          for (const [p, q] of [[0, 2], [0, 3], [0, 4], [0, 5], [1, 2], [1, 3], [1, 4], [1, 5], [2, 4], [4, 3], [3, 5], [5, 2]]) seg(pts[p], pts[q], 0.06, col, (0.9 + 0.3 * Math.sin(a.t * 11 + i)) * k);
          seg(t6.copy(t1).setY(0.6), t2, 0.03, col, 0.35 * k);
        });
      } else if (a.name === 'root') {
        P(tg, 'pos', t1);
        const col = AU.root;
        const S = sizeOf(tg) / 6;
        t2.subVectors(camera.position, t1).normalize();
        circle(t1, t2, 2.6 * S, 0.12 * S, col, 0.9 * k, 32, a.t * 2, 0.2);
        circle(t1, t2, 2.6 * S, 0.12 * S, col, 0.9 * k, 32, a.t * 2 + Math.PI, 0.2);
        circle(t1, t2, 2.6 * S, 0.12 * S, col, 0.9 * k, 32, a.t * 2 + Math.PI / 2, 0.08);
        circle(t1, t2, 2.6 * S, 0.12 * S, col, 0.9 * k, 32, a.t * 2 + Math.PI * 1.5, 0.08);
      }
      return true;
    }
    function event(kind, ctx = {}) {
      if (kind === 'ward') {
        const a = auras.ward; const cs = (a && a.ctx.caster) || ctx.caster;
        P(cs, 'pos', t1); t1.y = 1.4;
        burst(t1, 60, 12, C('#7dffc4'), 0.45, 0.7, G.hex, { drag: 2 });
        bigFlash(t1, C('#7dffc4'), 7);
        if (a) a.ending = a.t;
      }
      if (kind === 'guard') {
        const a = auras.split;
        if (!a) return;
        const i = a.ghosts[0] ? 0 : 1;
        a.ghosts[i] = 0;
        P(a.ctx.caster, 'pos', t1);
        t1.x += i ? 2.4 : -2.4; t1.y += 0.4;
        burst(t1, 40, 9, C('#d6b8ff'), 0.4, 0.7, G.star, { drag: 2 });
        flare(t1, C('#d6b8ff'), 4, 0.2);
        if (!a.ghosts[0] && !a.ghosts[1]) a.ending = a.t;
      }
    }

    // ---------- frame ----------
    function update(dt) {
      clock += dt;
      slow += ((dt > 0.034 ? 1 : 0) - slow) * Math.min(1, dt * 1.2);
      nSeg = 0; nCry = 0; nDrop = 0;
      specialOn = live.some(e => e.special);
      for (let i = live.length - 1; i >= 0; i--) {
        const e = live[i];
        e.t += dt;
        let ok = false;
        try { ok = e.update(dt); } catch (err) { console.error(err); }
        if (!ok) { live.splice(i, 1); if (e.cleanup) e.cleanup(); }
      }
      for (const n in auras) if (!drawAura(auras[n], dt)) delete auras[n];
      drawCharge(dt);
      segs.count = nSeg;
      crystals.count = nCry; if (nCry || crystals.userData.n) { crystals.instanceMatrix.needsUpdate = true; crystals.instanceColor.needsUpdate = true; } crystals.userData.n = nCry;
      drops.count = nDrop; if (nDrop || drops.userData.n) { drops.instanceMatrix.needsUpdate = true; drops.instanceColor.needsUpdate = true; } drops.userData.n = nDrop;
      segs.instanceMatrix.needsUpdate = true;
      if (segs.instanceColor) segs.instanceColor.needsUpdate = true;
      // particles
      pAlive = 0;
      for (let i = 0; i < PN; i++) {
        if (pLife[i] <= 0) continue;
        pLife[i] -= dt;
        if (pLife[i] <= 0) { pPos[i * 3 + 1] = -1000; pSize[i] = 0; continue; }
        pAlive++;
        const j = i * 3;
        if (pPull[i] >= 0 && pulls[pPull[i]] && pulls[pPull[i]].k) {
          const a = pulls[pPull[i]];
          const dx = a.at.x - pPos[j], dy = a.at.y - pPos[j + 1], dz = a.at.z - pPos[j + 2];
          const d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 0.001;
          if (d < 0.6) { pLife[i] = 0.001; continue; }
          const f = a.k / Math.max(1, d * 0.4) * dt;
          pVel[j] += dx / d * f - dz / d * a.swirl * dt; pVel[j + 1] += dy / d * f; pVel[j + 2] += dz / d * f + dx / d * a.swirl * dt;
          pVel[j] *= 1 - 1.2 * dt; pVel[j + 1] *= 1 - 1.2 * dt; pVel[j + 2] *= 1 - 1.2 * dt;
        }
        if (pDrag[i]) { const d = Math.max(0, 1 - pDrag[i] * dt); pVel[j] *= d; pVel[j + 1] *= d; pVel[j + 2] *= d; }
        pVel[j + 1] -= pGrav[i] * dt;
        pPos[j] += pVel[j] * dt; pPos[j + 1] += pVel[j + 1] * dt; pPos[j + 2] += pVel[j + 2] * dt;
        const u = pLife[i] / pMax[i];
        const f = u > 0.8 ? 1 : u / 0.8;
        pCol[j] = pBase[j] * f; pCol[j + 1] = pBase[j + 1] * f; pCol[j + 2] = pBase[j + 2] * f;
        pSize[i] = pS0[i] * (pGrow[i] ? 1 + (1 - u) * pGrow[i] : 0.45 + 0.55 * u);
      }
      pGeo.attributes.position.needsUpdate = true;
      pGeo.attributes.aCol.needsUpdate = true;
      pGeo.attributes.aSize.needsUpdate = true;
      pGeo.attributes.aGlyph.needsUpdate = true;
      const ph = o.pixelHeight ? o.pixelHeight() : 600;
      pMat.uniforms.uScale.value = ph / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
      pMat.uniforms.uMaxPx.value = sMat.uniforms.uMaxPx.value = Math.max(24, ph * 0.13);
      for (const f of flares) {
        if (!f.m.visible) continue;
        f.t += dt;
        const u = f.t / f.life;
        if (u >= 1) { f.m.visible = false; continue; }
        f.m.scale.setScalar(f.size * (1 - f.grow + f.grow * 2 * ease(u)));
        f.m.material.opacity = (1 - u) * clamp((f.m.position.distanceTo(camera.position) - 1.5) / 3, 0, 1);
      }
      for (const s of shells) if (s.busy) s.m.material.uniforms.uTime.value = clock;
      bladeMat.uniforms.uTime.value = clock;
      // smoke: drifts, slows, grows and thins out
      sAlive = 0;
      for (let i = 0; i < SN; i++) {
        if (sLife[i] <= 0) continue;
        sLife[i] -= dt;
        const j = i * 3;
        if (sLife[i] <= 0) { sPos[j + 1] = -1000; sSize[i] = 0; sCol[i * 4 + 3] = 0; continue; }
        sAlive++;
        const dr = Math.max(0, 1 - 1.6 * dt);
        sVel[j] *= dr; sVel[j + 1] = sVel[j + 1] * dr + 0.35 * dt; sVel[j + 2] *= dr;
        sPos[j] += sVel[j] * dt; sPos[j + 1] += sVel[j + 1] * dt; sPos[j + 2] += sVel[j + 2] * dt;
        const u = 1 - sLife[i] / sMax[i];
        sSize[i] = sS0[i] * (0.6 + 1.1 * ease(u));
        sRot[i] += sSpin[i] * dt;
        sCol[i * 4 + 3] = sA0[i] * (u < 0.12 ? u / 0.12 : Math.pow(1 - (u - 0.12) / 0.88, 1.5));
      }
      if (sAlive || smokePts.visible) {
        smokePts.visible = sAlive > 0;
        sGeo.attributes.position.needsUpdate = true; sGeo.attributes.aCol.needsUpdate = true;
        sGeo.attributes.aSize.needsUpdate = true; sGeo.attributes.aRot.needsUpdate = true;
        sMat.uniforms.uScale.value = pMat.uniforms.uScale.value;
      }
      drawDecals(dt);
      drawLamp(dt);
    }

    function clear() {
      for (const e of live) if (e.cleanup) e.cleanup();
      live.length = 0;
      for (const n in auras) delete auras[n];
      pLife.fill(0); pSize.fill(0);
      for (let i = 0; i < PN; i++) pPos[i * 3 + 1] = -1000;
      flares.forEach(f => { f.m.visible = false; });
      shells.forEach(freeShell);
      pulls.length = 0;
      chg.on = false; chg.L = 0; chg.show = 0; chg.wind = 0; chg.pull = -1; chg.sh = null; coreSpr.visible = false;
      voidCore.visible = false; disk.visible = false; rift.visible = false; blade.visible = false;
      segs.count = 0;
      sLife.fill(0); sCol.fill(0); for (let i = 0; i < SN; i++) sPos[i * 3 + 1] = -1000;
      decals.forEach(d => { d.on = false; }); decalGlow.count = decalDark.count = 0; crystals.count = 0;
      lampS.t = lampS.life = 1; if (lamp) lamp.intensity = 0;
    }
    function dispose() {
      clear();
      scene.remove(root);
      keep.forEach(x => x.dispose && x.dispose());
    }
    function info() { return { live: live.map(e => ({ id: e.id || 'shot' + e.tier, t: +e.t.toFixed(3) })), auras: Object.keys(auras), segs: nSeg, particles: pAlive, smoke: sAlive, slow: +slow.toFixed(2), decals: decalGlow.count, light: lamp ? +lamp.intensity.toFixed(1) : 0 }; }

    return { shot, charge, feed, release, cast, fizzle, aura, event, update, clear, dispose, info, has: id => !!SP[id], SPELLS: Object.keys(SP), _layers: { smoke: smokePts, decalGlow, decalDark, lamp, crystals } };
  }
  return { create };
})();
