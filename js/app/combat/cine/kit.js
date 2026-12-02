// CineKit: pooled effects for the 100-combo cutscenes (js/app/combat/cine/cine.js). One kit is made when a
// cutscene starts and disposed when it ends, so nothing of it stays in the fight's scene.
//
//   const kit = CineKit.create(THREE, scene, camera, { calm, reduce, quality, renderer })
//   kit.spawn(layer, at, vel, col, size, life, o)   a particle: layer 'glow' (additive) or 'dust' (lit by nothing, can be dark)
//        o: { a: alpha, drag, grav, pull: 1 (follows kit.attract), wind: 0..1 (follows kit.wind), grow, glyph (0 dot, 1.. code) }
//   kit.line(at, vel, col, len, w, life, o)          a flying streak drawn along its velocity (wind, speed lines, sparks); o.fadeIn secs
//   kit.seg(a, b, w, col, alpha)                     a streak for this frame only
//   kit.flare(at, col, size, life, k)                a soft glow sprite
//   kit.ring(at, nrm, col, r0, r1, life, w, fin)     a ring that grows and fades (a shockwave); nrm null faces the camera; fin: fade-in secs
//   kit.rock(at, vel, size, life, hot)               a tumbling rock (Poly Haven rock), hot ones glow
//   kit.shard(at, dir, len, r, k)                    an ice crystal for this frame (instanced), k 0..1 grows it
//   kit.dome(i, at, r, col, k)                       one of 4 hex shield domes, k 0 hides it
//   kit.sky                                          { k, top, horizon, dark, cloud, tint, glow }: a dome over the arena
//   kit.attract = { on, at, k, swirl, kill }  kit.wind = V3
//   kit.tex(name)  'snow', 'snowN', 'rock', 'rockN', 'sky' (loaded once, cached for the page), kit.glowTex, kit.glyphTex
//   kit.update(t, dt), kit.dispose(), kit.info()
window.CineKit = (() => {
  const texCache = {};
  const BASE = () => (window.BREACH_BASE || '');
  const FILES = { snow: 'assets/cine/snow.jpg', snowN: 'assets/cine/snow_nor.jpg', rock: 'assets/cine/rock.jpg', rockN: 'assets/cine/rock_nor.jpg', sky: 'assets/cine/sky.jpg', metal: 'assets/cine/metal.jpg', metalN: 'assets/cine/metal_nor.jpg', blue: 'assets/cine/bluemetal.jpg', blueN: 'assets/cine/bluemetal_nor.jpg', earthDay: 'assets/cine/earth_day.jpg', earthLights: 'assets/cine/earth_night.jpg' };

  function create(THREE, scene, camera, o = {}) {
    const V = THREE.Vector3;
    const keep = [], own = x => (keep.push(x), x);
    const root = new THREE.Group(); root.name = 'cine'; scene.add(root);
    const q = () => (o.quality ? o.quality() : 1);
    const calm = !!o.calm, reduce = !!o.reduce;
    const rnd = (a, b) => a + Math.random() * (b - a);

    function tex(name) {
      if (texCache[name]) return texCache[name];
      const t = new THREE.TextureLoader().load(BASE() + FILES[name]);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      if (!/N$/.test(name)) t.colorSpace = THREE.SRGBColorSpace;
      if (name === 'sky') t.mapping = THREE.EquirectangularReflectionMapping;
      texCache[name] = t;
      return t;
    }

    // a soft round glow
    const gc = document.createElement('canvas'); gc.width = gc.height = 128;
    { const c = gc.getContext('2d'), g = c.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.2, 'rgba(255,255,255,.5)'); g.addColorStop(0.5, 'rgba(255,255,255,.12)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 128, 128); }
    const glowTex = own(new THREE.CanvasTexture(gc));
    // code glyphs, 4 x 4: dot, 0, 1, {, }, #, ;, <, >, /, =, x, flake, star, shard, ash
    const ac = document.createElement('canvas'); ac.width = ac.height = 256;
    {
      const c = ac.getContext('2d'); c.fillStyle = '#fff'; c.font = 'bold 46px monospace'; c.textAlign = 'center'; c.textBaseline = 'middle';
      const G = ['', '0', '1', '{', '}', '#', ';', '<', '>', '/', '=', 'x'];
      G.forEach((ch, i) => { if (ch) c.fillText(ch, (i % 4) * 64 + 32, Math.floor(i / 4) * 64 + 34); });
      // 12: a six-armed snowflake, 13: a four-point star, 14: a shard, 15: a flake of ash
      c.strokeStyle = '#fff'; c.lineWidth = 4;
      const cx = 32, cy = 3 * 64 + 32;
      for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx + Math.cos(a) * 24, cy + Math.sin(a) * 24); c.stroke(); c.beginPath(); c.moveTo(cx + Math.cos(a) * 14, cy + Math.sin(a) * 14); c.lineTo(cx + Math.cos(a + 0.5) * 20, cy + Math.sin(a + 0.5) * 20); c.stroke(); }
      const sx = 96; c.beginPath(); c.moveTo(sx, cy - 28); c.quadraticCurveTo(sx, cy, sx + 28, cy); c.quadraticCurveTo(sx, cy, sx, cy + 28); c.quadraticCurveTo(sx, cy, sx - 28, cy); c.quadraticCurveTo(sx, cy, sx, cy - 28); c.fill();
      c.beginPath(); c.moveTo(160, cy - 26); c.lineTo(172, cy + 4); c.lineTo(158, cy + 26); c.lineTo(150, cy - 2); c.closePath(); c.fill();
      c.beginPath(); c.ellipse(224, cy, 16, 9, 0.6, 0, Math.PI * 2); c.fill();
    }
    const glyphTex = own(new THREE.CanvasTexture(ac));

    // ---------- particles: two pools, glow (additive) and dust (alpha, may be dark) ----------
    const PV = `attribute vec4 aCol; attribute float aSize; attribute float aGlyph; uniform float uScale; varying vec4 vCol; varying float vGlyph;
      void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); float ps = clamp(aSize * uScale / max(0.2, -mv.z), 0.0, 90.0);
        // a point under two pixels lands on different pixels each frame and twinkles: draw it at two pixels, dimmer by its true area
        gl_PointSize = max(ps, 2.0); vCol = aCol; vCol.a *= min(1.0, (ps * ps) / 4.0); vGlyph = aGlyph; gl_Position = projectionMatrix * mv; }`;
    const PF = add => `uniform sampler2D uAtlas; varying vec4 vCol; varying float vGlyph;
      void main(){
        vec2 p = gl_PointCoord; float a;
        if (vGlyph < 0.5) { float d = length(p - 0.5) * 2.0; a = ${add ? 'exp(-d * d * 3.5) * step(d, 1.0)' : 'smoothstep(1.0, 0.35, d)'}; }
        else { float g = floor(vGlyph + 0.5); vec2 cell = vec2(mod(g, 4.0), 3.0 - floor(g / 4.0)); a = texture2D(uAtlas, (cell + vec2(p.x, 1.0 - p.y)) / 4.0).r; }
        a *= vCol.a; if (a < 0.004) discard;
        ${add ? 'gl_FragColor = vec4(vCol.rgb * a, 1.0);' : 'gl_FragColor = vec4(vCol.rgb, a);'}
      }`;
    function pool(n, add) {
      const geo = own(new THREE.BufferGeometry());
      const pos = new Float32Array(n * 3), col = new Float32Array(n * 4), size = new Float32Array(n), gly = new Float32Array(n);
      for (let i = 0; i < n; i++) pos[i * 3 + 1] = -9999;
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
      geo.setAttribute('aCol', new THREE.BufferAttribute(col, 4).setUsage(THREE.DynamicDrawUsage));
      geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
      geo.setAttribute('aGlyph', new THREE.BufferAttribute(gly, 1).setUsage(THREE.DynamicDrawUsage));
      const mat = own(new THREE.ShaderMaterial({ uniforms: { uScale: { value: 400 }, uAtlas: { value: glyphTex } }, vertexShader: PV, fragmentShader: PF(add),
        transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending }));
      const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; pts.renderOrder = add ? 8 : 7; root.add(pts);
      return { n, geo, mat, pts, pos, col, size, gly, vel: new Float32Array(n * 3), base: new Float32Array(n * 4), life: new Float32Array(n), max: new Float32Array(n),
        s0: new Float32Array(n), grow: new Float32Array(n), drag: new Float32Array(n), grav: new Float32Array(n), pull: new Uint8Array(n), wind: new Float32Array(n), fadeIn: new Float32Array(n), i: 0, alive: 0 };
    }
    const scaleN = q() < 0.6 ? 0.5 : 1;
    const P = { glow: pool(Math.round(2600 * scaleN), true), dust: pool(Math.round(2200 * scaleN), false) };
    const _c = new THREE.Color();
    function spawn(layer, at, vel, col, size, life, op = {}) {
      const L = P[layer] || P.glow;
      const i = L.i = (L.i + 1) % L.n, j = i * 3;
      L.pos[j] = at.x; L.pos[j + 1] = at.y; L.pos[j + 2] = at.z;
      L.vel[j] = vel ? vel.x : 0; L.vel[j + 1] = vel ? vel.y : 0; L.vel[j + 2] = vel ? vel.z : 0;
      _c.set(col);
      L.base[i * 4] = _c.r; L.base[i * 4 + 1] = _c.g; L.base[i * 4 + 2] = _c.b; L.base[i * 4 + 3] = op.a ?? 1;
      L.s0[i] = size; L.life[i] = L.max[i] = life; L.grow[i] = op.grow || 0; L.drag[i] = op.drag || 0; L.grav[i] = op.grav || 0;
      L.pull[i] = op.pull ? 1 : 0; L.wind[i] = op.wind || 0; L.gly[i] = op.glyph || 0; L.fadeIn[i] = op.fadeIn || 0;
      return i;
    }
    const attract = { on: false, at: new V(), k: 0, swirl: 0, kill: 0.8 };
    const wind = new V();
    function simPool(L, dt) {
      let alive = 0;
      for (let i = 0; i < L.n; i++) {
        if (L.life[i] <= 0) continue;
        L.life[i] -= dt;
        const j = i * 3;
        if (L.life[i] <= 0) { L.pos[j + 1] = -9999; L.size[i] = 0; L.col[i * 4 + 3] = 0; continue; }
        alive++;
        if (L.pull[i] && attract.on) {
          const dx = attract.at.x - L.pos[j], dy = attract.at.y - L.pos[j + 1], dz = attract.at.z - L.pos[j + 2];
          const d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-3;
          if (d < attract.kill) { L.life[i] = Math.min(L.life[i], 0.05); }
          const f = attract.k / Math.max(1.5, d) * dt;
          L.vel[j] += dx / d * f - dz / d * attract.swirl * dt; L.vel[j + 1] += dy / d * f; L.vel[j + 2] += dz / d * f + dx / d * attract.swirl * dt;
        }
        if (L.wind[i]) { const w = L.wind[i] * dt * 2.5; L.vel[j] += (wind.x - L.vel[j]) * w; L.vel[j + 1] += (wind.y - L.vel[j + 1]) * w * 0.5; L.vel[j + 2] += (wind.z - L.vel[j + 2]) * w; }
        if (L.drag[i]) { const d = Math.max(0, 1 - L.drag[i] * dt); L.vel[j] *= d; L.vel[j + 1] *= d; L.vel[j + 2] *= d; }
        L.vel[j + 1] -= L.grav[i] * dt;
        L.pos[j] += L.vel[j] * dt; L.pos[j + 1] += L.vel[j + 1] * dt; L.pos[j + 2] += L.vel[j + 2] * dt;
        const u = 1 - L.life[i] / L.max[i];
        const fin = Math.min(1, u * L.max[i] / Math.max(0.06, L.fadeIn[i] || 0));   // nothing pops in at full brightness on one frame
        const f = (u < 0.75 ? 1 : 1 - (u - 0.75) / 0.25) * fin;
        L.col[i * 4] = L.base[i * 4]; L.col[i * 4 + 1] = L.base[i * 4 + 1]; L.col[i * 4 + 2] = L.base[i * 4 + 2]; L.col[i * 4 + 3] = L.base[i * 4 + 3] * f;
        L.size[i] = L.s0[i] * (1 + u * L.grow[i]);
      }
      L.alive = alive;
      L.geo.attributes.position.needsUpdate = true; L.geo.attributes.aCol.needsUpdate = true; L.geo.attributes.aSize.needsUpdate = true; L.geo.attributes.aGlyph.needsUpdate = true;
    }

    // ---------- streaks: camera-facing quads from a to b, rebuilt each frame ----------
    const SN = 900;
    const sGeo = own(new THREE.InstancedBufferGeometry());
    sGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3));
    sGeo.setIndex([0, 1, 2, 0, 2, 3]);
    const sA = new Float32Array(SN * 4), sB = new Float32Array(SN * 4), sC = new Float32Array(SN * 4);
    sGeo.setAttribute('aA', new THREE.InstancedBufferAttribute(sA, 4).setUsage(THREE.DynamicDrawUsage));
    sGeo.setAttribute('aB', new THREE.InstancedBufferAttribute(sB, 4).setUsage(THREE.DynamicDrawUsage));
    sGeo.setAttribute('aC', new THREE.InstancedBufferAttribute(sC, 4).setUsage(THREE.DynamicDrawUsage));
    sGeo.instanceCount = 0;
    const sMat = own(new THREE.ShaderMaterial({
      uniforms: { uResY: { value: 720 } },
      vertexShader: `uniform float uResY; attribute vec4 aA; attribute vec4 aB; attribute vec4 aC; varying vec4 vC; varying vec2 vP;
        void main(){
          vec4 a = viewMatrix * vec4(aA.xyz, 1.0), b = viewMatrix * vec4(aB.xyz, 1.0);
          vec2 d = b.xy - a.xy; float L = length(d); d = L > 1e-5 ? d / L : vec2(1.0, 0.0);
          vec2 n = vec2(-d.y, d.x);
          vec4 p = mix(a, b, position.x); float w = mix(aA.w, aB.w, position.x);
          // never thinner than about 1.5 px (a hairline twinkles as it crosses pixels): widen it and dim it by the same factor
          float pxPerUnit = projectionMatrix[1][1] * uResY * 0.5 / max(0.1, -p.z), wMin = 0.75 / pxPerUnit, ww = max(w, wMin);
          p.xy += n * position.y * ww;
          vC = aC; vC.a *= w / ww; vP = position.xy; gl_Position = projectionMatrix * p; }`,
      fragmentShader: `varying vec4 vC; varying vec2 vP; void main(){ float a = (1.0 - vP.y * vP.y) * smoothstep(0.0, 0.25, vP.x) * vC.a; gl_FragColor = vec4(vC.rgb * a, 1.0); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    const streaks = new THREE.Mesh(sGeo, sMat); streaks.frustumCulled = false; streaks.renderOrder = 9; root.add(streaks);
    let nS = 0;
    function seg(a, b, w, col, alpha = 1, w2 = w) {
      if (nS >= SN || alpha <= 0.003) return;
      _c.set(col);
      sA.set([a.x, a.y, a.z, w], nS * 4); sB.set([b.x, b.y, b.z, w2], nS * 4); sC.set([_c.r, _c.g, _c.b, alpha], nS * 4);
      nS++;
    }
    // flying lines: particles drawn as streaks along their velocity
    const LN = 500, lines = Array.from({ length: LN }, () => ({ life: 0, max: 1, p: new V(), v: new V(), col: new THREE.Color(), len: 0.1, w: 0.05, wind: 0, pull: 0, a: 1 }));
    let lI = 0;
    function line(at, vel, col, len = 0.08, w = 0.05, life = 0.8, op = {}) {
      const L = lines[lI = (lI + 1) % LN];
      L.p.copy(at); L.v.copy(vel); L.col.set(col); L.len = len; L.w = w; L.life = L.max = life; L.wind = op.wind || 0; L.pull = op.pull ? 1 : 0; L.a = op.a ?? 1; L.grav = op.grav || 0; L.drag = op.drag || 0; L.fin = op.fadeIn || 0;
    }
    const _a = new V(), _b = new V();
    function simLines(dt) {
      for (const L of lines) {
        if (L.life <= 0) continue;
        L.life -= dt;
        if (L.life <= 0) continue;
        if (L.pull && attract.on) { _a.copy(attract.at).sub(L.p); const d = _a.length() + 1e-3; if (d < attract.kill) { L.life = 0; continue; } L.v.addScaledVector(_a.normalize(), attract.k / Math.max(1.5, d) * dt); _b.set(-_a.z, 0, _a.x).multiplyScalar(attract.swirl * dt); L.v.add(_b); }
        if (L.wind) L.v.lerp(wind, Math.min(1, L.wind * dt * 2.5));
        if (L.drag) L.v.multiplyScalar(Math.max(0, 1 - L.drag * dt));
        L.v.y -= L.grav * dt;
        L.p.addScaledVector(L.v, dt);
        const u = 1 - L.life / L.max, f = Math.min(1, (L.max - L.life) / Math.max(L.fin || 0, Math.min(0.08, L.max * 0.3))) * (u < 0.7 ? 1 : 1 - (u - 0.7) / 0.3);
        seg(_a.copy(L.p).addScaledVector(L.v, -L.len), L.p, L.w, L.col, L.a * f, L.w * 0.6);
      }
    }

    // ---------- flares ----------
    const flares = Array.from({ length: 24 }, () => {
      const m = new THREE.Sprite(own(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false })));
      m.visible = false; m.renderOrder = 10; root.add(m); return { m, t: 0, life: 1, size: 1, k: 1, hold: false };
    });
    function flare(at, col, size, life = 0.3, k = 1) {
      const f = flares.find(x => !x.m.visible) || flares[0];
      f.m.visible = true; f.m.position.copy(at); f.m.material.color.set(col).multiplyScalar(k * 0.75);   // restrained: Gid wants crisp, not foggy f.t = 0; f.life = life; f.size = size; f.k = k;
      f.m.scale.setScalar(size); f.m.material.opacity = 1;
      return f;
    }

    // ---------- rings ----------
    const ringMat = () => own(new THREE.ShaderMaterial({ uniforms: { uC: { value: new THREE.Color() }, uA: { value: 1 }, uW: { value: 0.1 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 uC; uniform float uA; uniform float uW; varying vec2 vUv; void main(){ float r = length(vUv - 0.5) * 2.0; float a = smoothstep(1.0 - uW, 1.0 - uW * 0.4, r) * smoothstep(1.0, 0.96, r) + smoothstep(1.0 - uW * 3.0, 1.0, r) * step(r, 1.0) * 0.25; gl_FragColor = vec4(uC * a * uA, 1.0); }',
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    const ringGeo = own(new THREE.PlaneGeometry(2, 2));
    const rings = Array.from({ length: 10 }, () => { const m = new THREE.Mesh(ringGeo, ringMat()); m.visible = false; m.renderOrder = 9; root.add(m); return { m, t: 0, life: 1, r0: 1, r1: 5, nrm: null }; });
    function ring(at, nrm, col, r0, r1, life = 0.8, w = 0.12, fin = 0) {
      const r = rings.find(x => !x.m.visible) || rings[0];
      r.m.visible = true; r.m.position.copy(at); r.nrm = nrm ? nrm.clone() : null; r.m.material.uniforms.uC.value.set(col); r.m.material.uniforms.uW.value = w;
      r.t = 0; r.life = life; r.r0 = r0; r.r1 = r1; r.fin = fin;
      if (nrm) r.m.quaternion.setFromUnitVectors(new V(0, 0, 1), r.nrm);
      return r;
    }

    // ---------- rocks: Poly Haven rock on tumbling instanced rocks ----------
    const RN = 160;
    let rocks = null;
    const rockD = Array.from({ length: RN }, () => ({ life: 0, max: 1, p: new V(), v: new V(), r: new THREE.Euler(), w: new V(), s: 1, hot: 0, grav: 18 }));
    let rI = 0;
    function rockMesh() {
      if (rocks) return rocks;
      const g = new THREE.IcosahedronGeometry(1, 1);
      const pa = g.attributes.position;
      for (let i = 0; i < pa.count; i++) { const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i), n = 0.75 + 0.45 * Math.abs(Math.sin(x * 3.1 + y * 1.7) * Math.cos(z * 2.3 - x)); pa.setXYZ(i, x * n, y * n * 0.8, z * n); }
      g.computeVertexNormals();
      const m = new THREE.MeshStandardMaterial({ map: tex('rock'), normalMap: tex('rockN'), roughness: 0.9, metalness: 0.05, color: '#8a8580' });
      // instance colour over 1 is heat: the rock keeps its own colour and glows by the excess
      m.onBeforeCompile = sh => {
        sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', '#if defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR )\n diffuseColor.rgb *= min(vColor, vec3(1.0));\n#endif')
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n#if defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR )\n totalEmissiveRadiance += max(vColor - 1.0, vec3(0.0)) * 0.9;\n#endif');
      };
      rocks = new THREE.InstancedMesh(own(g), own(m), RN); rocks.count = 0; rocks.frustumCulled = false;
      rocks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      rocks.setColorAt(0, new THREE.Color());
      root.add(rocks);
      return rocks;
    }
    function rock(at, vel, size, life = 2, hot = 0, grav = 18) {
      rockMesh();
      const d = rockD[rI = (rI + 1) % RN];
      d.p.copy(at); d.v.copy(vel); d.s = size; d.life = d.max = life; d.hot = hot; d.grav = grav;
      d.r.set(rnd(0, 6), rnd(0, 6), rnd(0, 6)); d.w.set(rnd(-4, 4), rnd(-4, 4), rnd(-4, 4));
      return d;
    }
    const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new V();
    function simRocks(dt) {
      if (!rocks) return;
      let n = 0;
      for (const d of rockD) {
        if (d.life <= 0) continue;
        d.life -= dt; if (d.life <= 0) continue;
        if (d.pullTo) { _a.copy(d.pullTo).sub(d.p); const L = _a.length(); if (L < 1) { d.life = 0; continue; } d.v.addScaledVector(_a.normalize(), d.pullK * dt / Math.max(1, L * 0.1)); }
        else d.v.y -= d.grav * dt;
        d.p.addScaledVector(d.v, dt);
        if (d.p.y < d.s * 0.5 && !d.pullTo) { d.p.y = d.s * 0.5; d.v.y *= -0.25; d.v.x *= 0.6; d.v.z *= 0.6; d.w.multiplyScalar(0.7); }
        d.r.x += d.w.x * dt; d.r.y += d.w.y * dt; d.r.z += d.w.z * dt;
        const u = d.life / d.max, sc = d.s * Math.min(1, u * 4);
        _m4.compose(d.p, _q.setFromEuler(d.r), _s.set(sc, sc, sc));
        rocks.setMatrixAt(n, _m4);
        const h = d.hot * Math.min(1, u * 1.5);
        rocks.setColorAt(n, _c.setRGB(1 + h * 3, 1 + h * 1.1, 1 + h * 0.2));
        n++;
      }
      rocks.count = n; rocks.instanceMatrix.needsUpdate = true; if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
    }

    // ---------- ice shards: instanced crystals with the sky reflected in them ----------
    const HN = 520;
    let shards = null, nH = 0;
    function shardMesh() {
      if (shards) return shards;
      // a point at the top, a flat base at y 0. No flatShading: its normals come from screen-space derivatives, which
      // on a sliver of a far crystal can be zero and give a NaN pixel that the bloom then spreads over the whole frame
      const g = new THREE.CylinderGeometry(0.0, 1, 1, 6, 1, false).translate(0, 0.5, 0);
      // the sky (Poly Haven) is looked up along the reflected ray by hand: no envMap, so no PMREM pass mid-frame
      const sky = tex('sky');
      const m = new THREE.MeshStandardMaterial({ color: '#bfe8ff', roughness: 0.35, metalness: 0.1, transparent: true, opacity: 0.86 });
      // instance colour over 1 is the glow of a crack running through the crystal
      m.onBeforeCompile = sh => {
        sh.uniforms.uSky = { value: sky };
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uSky;')
          .replace('#include <color_fragment>', '#if defined( USE_INSTANCING_COLOR )\n diffuseColor.rgb *= min(vColor, vec3(1.0));\n#endif')
          .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          vec3 vdir = normalize(vViewPosition + vec3(1e-5));
          float fr = pow(max(0.0, 1.0 - clamp(abs(dot(vdir, normal)), 0.0, 1.0)), 2.0);
          vec3 wr = inverseTransformDirection(reflect(-vdir, normal), viewMatrix);
          vec2 euv = vec2(atan(wr.z, wr.x) * 0.1591 + 0.5, asin(clamp(wr.y, -1.0, 1.0)) * 0.3183 + 0.5);
          totalEmissiveRadiance += texture2D(uSky, euv).rgb * (0.35 + fr * 0.9);
          totalEmissiveRadiance += vec3(0.25, 0.65, 1.0) * (0.12 + fr * 1.1);
          #if defined( USE_INSTANCING_COLOR )
          totalEmissiveRadiance += vec3(0.55, 0.85, 1.0) * max(vColor.r - 1.0, 0.0) * 2.0;
          #endif`);
      };
      shards = new THREE.InstancedMesh(own(g), own(m), HN); shards.count = 0; shards.frustumCulled = false; shards.renderOrder = 6;
      shards.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      shards.setColorAt(0, new THREE.Color(1, 1, 1));
      root.add(shards);
      return shards;
    }
    const _up = new V(0, 1, 0);
    function shard(at, dir, len, r, k = 1, glow = 0, spin = 0) {
      shardMesh();
      if (nH >= HN || k <= 0.01) return;
      _q.setFromUnitVectors(_up, _a.copy(dir).normalize());
      if (spin) _q.multiply(_q2.setFromAxisAngle(_up, spin));
      _m4.compose(at, _q, _s.set(r * Math.min(1, k * 1.5), len * k, r * Math.min(1, k * 1.5)));
      shards.setColorAt(nH, _c.setRGB(1 + glow, 1 + glow, 1 + glow));
      shards.setMatrixAt(nH++, _m4);
    }
    const _q2 = new THREE.Quaternion();

    // ---------- shield domes ----------
    const domeMat = () => own(new THREE.ShaderMaterial({
      uniforms: { uC: { value: new THREE.Color() }, uK: { value: 0 }, uT: { value: 0 }, uHit: { value: 0 } },
      vertexShader: 'varying vec3 vN; varying vec3 vV; varying vec3 vP; void main(){ vP = position; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
      fragmentShader: `uniform vec3 uC; uniform float uK, uT, uHit; varying vec3 vN; varying vec3 vV; varying vec3 vP;
        float hex(vec2 p){ p.x *= 1.1547; p.y += mod(floor(p.x), 2.0) * 0.5; p = abs(fract(p) - 0.5); return abs(max(p.x * 1.5 + p.y, p.y * 2.0) - 1.0); }
        void main(){
          float fr = pow(max(0.0, 1.0 - abs(dot(vN, vV))), 2.2);
          vec2 uv = vec2(atan(vP.z, vP.x) * 3.0, vP.y * 3.2);
          float e = smoothstep(0.08, 0.0, hex(uv));
          float sweep = smoothstep(0.9, 1.0, sin(vP.y * 4.0 - uT * 6.0));
          float a = (0.08 + fr * 0.9 + e * (0.25 + 0.5 * sweep) + uHit * (0.3 + e)) * uK * smoothstep(-0.05, 0.15, vP.y);
          gl_FragColor = vec4(uC * a, 1.0);
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    const domeGeo = own(new THREE.SphereGeometry(1, 40, 20, 0, Math.PI * 2, 0, Math.PI * 0.55));
    const domes = Array.from({ length: 4 }, () => { const m = new THREE.Mesh(domeGeo, domeMat()); m.visible = false; m.renderOrder = 8; root.add(m); return m; });
    function dome(i, at, r, col, k, hit = 0) {
      const m = domes[i]; if (!m) return;
      m.visible = k > 0.005; if (!m.visible) return;
      m.position.copy(at); m.scale.setScalar(r);
      const u = m.material.uniforms; u.uC.value.set(col); u.uK.value = k; u.uHit.value = hit;
    }

    // ---------- the sky: a dome over the arena that darkens, tints and carries cloud ----------
    const skyU = { uTop: { value: new THREE.Color('#05070a') }, uHor: { value: new THREE.Color('#10161c') }, uK: { value: 0 }, uT: { value: 0 }, uCloud: { value: 0 },
      uCloudC: { value: new THREE.Color('#2a1a14') }, uGlow: { value: new THREE.Color(0, 0, 0) }, uGlowDir: { value: new V(0, 1, 0) }, uGlowW: { value: 0.2 }, uDark: { value: 0 } };
    const skyMat = own(new THREE.ShaderMaterial({ uniforms: skyU,
      vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }',
      fragmentShader: `uniform vec3 uTop, uHor, uCloudC, uGlow, uGlowDir; uniform float uK, uT, uCloud, uGlowW, uDark; varying vec3 vD;
        float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
        float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
        float fbm(vec2 p){ float a = 0.0, w = 0.5; for (int i = 0; i < 5; i++) { a += n2(p) * w; p = p * 2.03 + 7.1; w *= 0.5; } return a; }
        void main(){
          float y = clamp(vD.y, -0.2, 1.0);
          vec3 c = mix(uHor, uTop, smoothstep(0.0, 0.6, y));
          vec2 p = vD.xz / max(0.12, vD.y + 0.25) * 1.6;
          float cl = fbm(p + vec2(uT * 0.05, uT * 0.02)); cl = smoothstep(0.45, 0.85, cl) * uCloud * smoothstep(-0.05, 0.2, vD.y);
          c = mix(c, uCloudC, cl);
          float g = max(0.0, dot(vD, normalize(uGlowDir)));
          c += uGlow * (pow(g, 1.0 / max(0.01, uGlowW) * 4.0) + 0.1 * pow(g, 10.0)) * (1.0 - cl * 0.4);
          c *= 1.0 - uDark;
          gl_FragColor = vec4(c, uK);
        }`,
      transparent: true, depthWrite: false, depthTest: true, side: THREE.BackSide, fog: false }));
    const skyMesh = new THREE.Mesh(own(new THREE.SphereGeometry(100, 48, 24)), skyMat);
    skyMesh.renderOrder = -10; skyMesh.frustumCulled = false; root.add(skyMesh);
    const sky = {
      set k(v) { skyU.uK.value = v; skyMesh.visible = v > 0.002; }, get k() { return skyU.uK.value; },
      top: skyU.uTop.value, horizon: skyU.uHor.value, cloudC: skyU.uCloudC.value, glow: skyU.uGlow.value, glowDir: skyU.uGlowDir.value,
      set cloud(v) { skyU.uCloud.value = v; }, set glowW(v) { skyU.uGlowW.value = v; }, set dark(v) { skyU.uDark.value = v; },
      mesh: skyMesh,
    };
    sky.k = 0;

    // ---------- frame ----------
    let clock = 0;
    function update(t, dt) {
      clock += dt;
      nS = 0; nH = 0;
      const ph = o.renderer ? o.renderer.domElement.height : 720;
      const sc = ph / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
      P.glow.mat.uniforms.uScale.value = sc; P.dust.mat.uniforms.uScale.value = sc;
      simPool(P.glow, dt); simPool(P.dust, dt);
      simLines(dt);
      simRocks(dt);
      for (const f of flares) {
        if (!f.m.visible || f.hold) continue;
        f.t += dt; const u = f.t / f.life;
        if (u >= 1) { f.m.visible = false; continue; }
        f.m.scale.setScalar(f.size * (0.7 + 0.5 * u)); f.m.material.opacity = Math.min(1, f.t / Math.min(0.06, f.life * 0.3)) * (1 - u * u);
      }
      for (const r of rings) {
        if (!r.m.visible) continue;
        r.t += dt; const u = r.t / r.life;
        if (u >= 1) { r.m.visible = false; continue; }
        const e = 1 - Math.pow(1 - u, 3);
        r.m.scale.setScalar(r.r0 + (r.r1 - r.r0) * e);
        r.m.material.uniforms.uA.value = (1 - u) * (1 - u) * 1.6 * (r.fin ? Math.min(1, r.t / r.fin) : 1);
        if (!r.nrm) r.m.quaternion.copy(camera.quaternion);
      }
      for (const m of domes) m.material.uniforms.uT.value = clock;
      skyU.uT.value = clock;
      skyMesh.position.copy(camera.position);
    }
    // called after the special's update, so its seg() and shard() calls this frame are drawn
    function flush() {
      if (o.renderer) sMat.uniforms.uResY.value = o.renderer.domElement.height;
      sGeo.instanceCount = nS;
      sGeo.attributes.aA.needsUpdate = sGeo.attributes.aB.needsUpdate = sGeo.attributes.aC.needsUpdate = true;
      if (shards) { shards.count = nH; shards.instanceMatrix.needsUpdate = true; if (shards.instanceColor) shards.instanceColor.needsUpdate = true; }
    }
    function dispose() {
      scene.remove(root);
      keep.forEach(x => x.dispose && x.dispose());
      root.traverse(m => { if (m.material && !keep.includes(m.material)) [].concat(m.material).forEach(x => x.dispose()); });
    }
    function info() { return { glow: P.glow.alive, dust: P.dust.alive, streaks: nS, shards: nH, rocks: rocks ? rocks.count : 0 }; }
    return { root, spawn, line, seg, flare, ring, rock, shard, dome, sky, attract, wind, tex, glowTex, glyphTex, update, flush, dispose, info, own, rnd, calm, reduce, quality: q, P };
  }
  return { create };
})();
