// Satellite Strike (100-combo special; internal id 'meteor', kept so the game's calls do not change).
// Art's idea, approved by Gid (1 Dec 2026), replacing Sunfall: the operators command a satellite, swing it into
// position over the digital world, charge it (rings light one after another down the barrel, like a railgun) and fire
// a tight red-white beam down onto the boss. A mini mushroom cloud rises where it lands; the squads throw up their
// shields as it hits. As with Doom, the satellite and the charge get room to breathe and only the impact cuts fast.
//
// Beats (seconds): 0 the caster calls it, 1.5 out to the digital world as it turns, 3.0 the satellite swings into
// position, 5.0 the charge (rings light 5.2 to 6.45), 6.6 the raid sees the targeting line on the boss, 7.6 back in
// orbit, 7.85 it fires, 8.4 the beam comes down through the sky, 8.55 it lands, shields up, 10.5 the beam cuts and it
// detonates, the cloud rises to 13.3, 13.3 to 15.0 the caster, the cloud behind.
(() => {
  const RED = '#ff2a3c', HOT = '#ffd0c8', EMBER = '#ff4a12', FIRE = '#ff7a1a', CODE = '#3ee6ff', SHIELD = '#5fe8ff', RING = '#5fd8ff';
  const LAND = 8.55, DET = 10.5, TICKS = [8.7, 9.0, 9.3, 9.6, 9.9, 10.2];
  // round 9 (Gid on satellite_v2): character beats as in Doom. The times above are the film's story clock; a worried beat
  // for the squad is inserted at 7.6 s (1.6 s, the story held), so everything after it plays 1.6 s later on screen. After
  // the blast the squad braces behind its shields and is thrown back; at the end the caster, pleased, and the bots
  // picking themselves up, dizzy.
  const HOLD0 = 7.6, HOLD = 1.6, story = R => R < HOLD0 ? R : R < HOLD0 + HOLD ? HOLD0 - 0.001 : R - HOLD, real = s2 => s2 < HOLD0 ? s2 : s2 + HOLD;
  // round 10 (Gid on satellite_v3): the beam goes through the boss to the ground, then a dome of red laser light grows
  // slowly from the impact (1.8 s) before the blast. The story's last 0.3 s before the blast (10.2-10.5) is stretched to
  // 2.8 s for it (old(), the clock the original beats run on); everything after plays SH = 2.5 s later on screen.
  const DOME0 = 10.2, DOME1 = 13.0, SH = DOME1 - DOME0 - (DET - DOME0);
  const old = s2 => s2 < DOME0 ? s2 : s2 < DOME1 ? DOME0 + (s2 - DOME0) * (DET - DOME0) / (DOME1 - DOME0) : s2 - SH;
  const FRONT = 13.3 + SH, BLOW = [13.5, 13.6, 13.55].map(x => x + SH), GETUP = [17.75, 18.05, 18.35].map(x => x + SH), END = 19.6 + SH;
  Cine.register('meteor', {
    name: 'Satellite Strike', word: 'satellite', power: 2400, len: END * 1000, score: 'meteor',
    // the beam burns at it six times, then the detonation takes the rest
    hits: [...TICKS.map(t => ({ at: Math.round(real(t) * 1000), power: 100 })), { at: Math.round(real(DOME1) * 1000), power: 1800 }],
    run(ctx, S) {
      const THREE = ctx.THREE, V = THREE.Vector3, kit = S.kit, F = S.F, { k, ease, smooth, easeIn, lerp } = S;
      const H = F.H, B = F.B, C = F.C;
      // ---------- the staged set (as Doom, Gid 1 Dec 2026): fixed marks round the origin, the boss up the -z axis ----------
      // the frame is moved onto the set, so S.at and the shots below place everything on it the same way every time
      const cy = Math.max(2, F.C.y), D = Math.max(15, H * 0.92), coreY = F.core.y, yawDir = Math.atan2(F.dir.x, F.dir.z), realC = F.C.clone();
      F.B.set(0, 0, -D); F.C.set(0, cy, 0); F.core.set(0, coreY, -D); F.dir.set(0, 0, 1); F.side.set(-F.dir.z, 0, F.dir.x); F.dist = D;
      const AM = [new V(-3.4, cy, 0.7), new V(3.4, cy, 0.7), new V(-6.6, cy, -0.6)];
      // two shields: one over the left pair, one over the right bot (the caster doesn't bother with one)
      const DOMES = [new V(-5.0, 0, 0.1), new V(3.4, 0, 0.7)], DOME_R = [4.4, 3.4], DOME_OF = [0, 1, 0];
      const own = [], mk = x => (own.push(x), x);
      const root = new THREE.Group(); ctx.scene.add(root);
      const v1 = new V(), v2 = new V(), v3 = new V(), v4 = new V();
      const camPos = ctx.camera.position, UP = new V(0, 1, 0);

      // ---------- the digital world: a globe of light high above the arena, out of sight of it ----------
      const RG = 28, GLOBE = new V(B.x, 520, B.z - 40);
      const world = new THREE.Group(); world.position.copy(GLOBE); root.add(world);
      // the Earth (Art's board, 1 Dec 2026): NASA's Blue Marble and city lights (assets/cine/earth_*.jpg, public domain), lit by
      // a sun off to the side so the raid's point sits on the night side near the terminator; oceans catch a glint, an
      // atmosphere rim glows round the limb, a red reticle closes on the raid's point and the beam's burn lands on it
      const globeU = { uT: { value: 0 }, uHot: { value: new V(0, 0, 1) }, uCrack: { value: 0 }, uCrackDir: { value: new V(1, 0, 0) },
        uDay: { value: kit.tex('earthDay') }, uNight: { value: kit.tex('earthLights') }, uSun: { value: new V(1, 0, 0) }, uLock: { value: 0 }, uHitT: { value: 0 }, uDig: { value: new V(0, 1, 0) } };
      const globe = new THREE.Mesh(mk(new THREE.SphereGeometry(RG, 128, 64)), mk(new THREE.ShaderMaterial({ uniforms: globeU,
        vertexShader: 'varying vec2 vUv; varying vec3 vP; varying vec3 vNw; varying vec3 vVw; void main(){ vUv = uv; vP = normalize(position); vec4 w = modelMatrix * vec4(position, 1.0); vNw = normalize(mat3(modelMatrix) * normal); vVw = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }',
        fragmentShader: `uniform float uT, uCrack, uLock, uHitT; uniform vec3 uHot, uCrackDir, uSun, uDig; uniform sampler2D uDay, uNight; varying vec2 vUv; varying vec3 vP; varying vec3 vNw; varying vec3 vVw;
          float hg(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
          float n3g(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(mix(hg(i), hg(i + vec3(1,0,0)), f.x), mix(hg(i + vec3(0,1,0)), hg(i + vec3(1,1,0)), f.x), f.y), mix(mix(hg(i + vec3(0,0,1)), hg(i + vec3(1,0,1)), f.x), mix(hg(i + vec3(0,1,1)), hg(i + vec3(1,1,1)), f.x), f.y), f.z); }
          void main(){
            vec3 n = normalize(vNw), v = normalize(vVw);
            float ndl = dot(n, uSun), day = smoothstep(-0.1, 0.22, ndl);
            vec3 dc = texture2D(uDay, vUv).rgb, nc = texture2D(uNight, vUv).rgb;
            float ocean = smoothstep(0.05, 0.2, dc.b - max(dc.r, dc.g));
            vec3 lit = dc * (0.1 + 1.45 * max(ndl, 0.0)) + vec3(0.02, 0.07, 0.16) * ocean * (0.5 + 0.5 * day);
            float spec = pow(max(dot(reflect(-uSun, n), v), 0.0), 40.0) * ocean * day;
            vec3 lights = max(nc - vec3(0.08, 0.08, 0.13), 0.0) * vec3(1.6, 1.3, 0.8) * 4.2 + nc * vec3(0.08, 0.13, 0.26) + vec3(0.01, 0.03, 0.08) * ocean;
            vec3 c = mix(lights, lit, day) + vec3(0.9, 0.95, 1.0) * spec * 0.7;
            // part of the world is digital (the game's real-to-digital theme): past a seam that sweeps slowly across it,
            // the photo gives way to a cyan lat/long grid and a dot-matrix of the land, the city lights kept
            float lat = asin(clamp(vP.y, -1.0, 1.0)), lon = atan(vP.z, vP.x);
            vec2 gq = vec2(lon * 36.0 / 6.2832, lat * 18.0 / 3.1416); vec2 gw = fwidth(gq);
            vec2 gl = smoothstep(gw * 1.2, vec2(0.0), abs(fract(gq + 0.5) - 0.5));
            float grid = max(gl.x, gl.y);
            vec2 dq = vec2(lon * 160.0 / 6.2832, lat * 80.0 / 3.1416); vec2 dcell = fract(dq) - 0.5;
            float dots = smoothstep(0.32, 0.18, length(dcell)) * (1.0 - ocean) * step(0.06, dc.g) * (1.0 - smoothstep(0.2, 0.4, max(fwidth(dq.x), fwidth(dq.y))));
            vec3 digc = vec3(0.004, 0.02, 0.045) + vec3(0.15, 0.75, 1.0) * (grid * 0.55 + dots * 0.5) + lights * 0.6;
            digc += vec3(0.2, 0.9, 1.0) * smoothstep(0.985, 1.0, sin(lat * 40.0 - uT * 3.0)) * 0.12;
            // patchy, not a seam: irregular blotches of the world have turned digital and slowly spread; their edges
            // are soft and break up into blocks, as if the conversion is still running
            float bl = n3g(vP * 2.1 + vec3(0.0, 0.0, uT * 0.03)) * 0.65 + n3g(vP * 5.3 + 7.0) * 0.35;
            // (Gid, 1 Dec: about 20% more real: 0.56 -> 0.59 turns about a fifth of the digital area back, 36% -> 29% of the globe)
            float thr = 0.59 - 0.05 * uT / 15.0;
            vec2 blk = floor(vec2(lon, lat) * vec2(60.0, 30.0) / 3.1416);
            // the blocks along the edges glitch from one state to the next twice a second, eased (a random step every frame
            // or six times a second flickered)
            float jt = uT * 2.0, jf = floor(jt), je = smoothstep(0.0, 1.0, fract(jt));
            float jit = (mix(fract(sin(dot(blk, vec2(12.9898, 78.233)) + jf) * 43758.5453), fract(sin(dot(blk, vec2(12.9898, 78.233)) + jf + 1.0) * 43758.5453), je) - 0.5) * 0.05;
            float dig = smoothstep(thr, thr + 0.035, bl + jit);
            c = mix(c, digc, dig);
            float edgeB = smoothstep(0.03, 0.0, abs(bl + jit - thr - 0.012));
            c += vec3(0.3, 0.95, 1.0) * edgeB * 0.35;
            float fr = pow(max(0.0, 1.0 - max(0.0, dot(n, v))), 3.0);
            c += vec3(0.2, 0.55, 1.0) * pow(fr, 1.3) * (0.45 + 0.55 * smoothstep(-0.3, 0.4, ndl)) * 1.1;
            // the raid's point: a soft pulse, and a red reticle that tightens as it locks
            float hot = max(0.0, dot(vP, normalize(uHot)));
            c += vec3(1.0, 0.25, 0.2) * smoothstep(0.9993, 0.9999, hot) * 2.0;
            float ang = acos(clamp(hot, -1.0, 1.0));
            float rr = mix(0.16, 0.05, uLock);
            float ring = smoothstep(0.004, 0.0, abs(ang - rr)) + smoothstep(0.003, 0.0, abs(ang - rr * 0.55)) * 0.7 + smoothstep(0.002, 0.0, abs(ang - rr * 1.6)) * 0.4;
            c += vec3(1.0, 0.15, 0.18) * ring * uLock * 1.4;
            // the burn where the beam lands
            float cr = max(0.0, dot(vP, normalize(uCrackDir)));
            c += vec3(1.0, 0.12, 0.1) * smoothstep(0.9985, 1.0, cr) * uCrack * 1.6 + vec3(1.0, 0.55, 0.35) * smoothstep(0.9996, 1.0, cr) * uCrack * 2.0;
            float ca = acos(clamp(cr, -1.0, 1.0));
            // the hit: crisp rings, one after another, running out from it and fading
            for (int i = 0; i < 7; i++) { float age = uHitT - float(i) * 0.075; if (age <= 0.0) continue; float wv = age * 0.6;
              float fa = clamp(1.0 - wv / 0.34, 0.0, 1.0); float wpx = fwidth(ca) * 1.3;
              c += vec3(1.0, 0.22, 0.16) * (smoothstep(wpx, 0.0, abs(ca - wv)) * 1.6 + smoothstep(0.012, 0.0, abs(ca - wv)) * 0.25) * fa * uCrack; }
            gl_FragColor = vec4(c, 1.0);
          }`, extensions: { derivatives: true }, fog: false })));
      world.add(globe);
      // thin HUD rings round the world, tilted, turning slowly, with tick marks
      const hudRings = [];
      for (const [r, tx, tz, op] of [[1.16, 0.35, 0.1, 0.5], [1.3, -0.2, 0.45, 0.35], [1.46, 0.6, -0.3, 0.25]]) {
        const pts = []; for (let i = 0; i <= 256; i++) { const a2 = i / 256 * Math.PI * 2; if (i % 64 < 50) pts.push(new V(Math.cos(a2) * RG * r, 0, Math.sin(a2) * RG * r)); else pts.push(new V(Math.cos(a2) * RG * r * 1.015, 0, Math.sin(a2) * RG * r * 1.015)); }
        const g = mk(new THREE.BufferGeometry().setFromPoints(pts));
        const L = new THREE.Line(g, mk(new THREE.LineBasicMaterial({ color: '#56dcff', transparent: true, opacity: op, fog: false, depthWrite: false })));
        L.rotation.set(tx, 0, tz); world.add(L); hudRings.push(L);
      }
      const atmo = new THREE.Mesh(mk(new THREE.SphereGeometry(RG * 1.035, 64, 32)), mk(new THREE.ShaderMaterial({
        vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
        fragmentShader: 'varying vec3 vN; varying vec3 vV; void main(){ float d = abs(dot(vN, vV)); float f = smoothstep(0.0, 0.22, d) * pow(max(0.0, 1.0 - d), 7.0) * 3.2; gl_FragColor = vec4(vec3(0.18, 0.55, 1.0) * f, 1.0); }',
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.BackSide, fog: false })));
      world.add(atmo);
      // stars round it: three layers at different distances and sizes, a few tinted, so the dark has depth
      for (const [N2, r0, r1, sz, op] of [[1800, 160, 220, 2.0, 0.32], [700, 240, 320, 2.0, 0.85], [160, 330, 380, 3.0, 0.95]]) {
        const sp3 = new Float32Array(N2 * 3), sc3 = new Float32Array(N2 * 3);
        for (let i = 0; i < N2; i++) { v1.randomDirection().multiplyScalar(r0 + Math.random() * (r1 - r0)); sp3.set([v1.x, v1.y, v1.z], i * 3); const b = 0.35 + Math.random() * 0.65, w = Math.random(); sc3.set(w < 0.15 ? [b, b * 0.85, b * 0.7] : w < 0.3 ? [b * 0.75, b * 0.85, b] : [b, b, b], i * 3); }
        const sg = mk(new THREE.BufferGeometry()); sg.setAttribute('position', new THREE.BufferAttribute(sp3, 3)); sg.setAttribute('color', new THREE.BufferAttribute(sc3, 3));
        world.add(new THREE.Points(sg, mk(new THREE.PointsMaterial({ vertexColors: true, size: sz, sizeAttenuation: false, fog: false, transparent: true, opacity: op, depthWrite: false }))));
      }
      // the raid's point on the globe faces the first camera; the beam lands on it
      const HOT_DIR = new V(0.25, 0.55, 1).normalize(), CRACK_DIR = new V(0.95, 0.3, 0.2).normalize();
      globeU.uHot.value.copy(HOT_DIR); globeU.uCrackDir.value.copy(HOT_DIR);

      // ---------- the satellite (after tools/cine/ref/satellite/): an armoured, panelled hull with greebles, two
      // solar wings, a long barrel with separate rings spaced along it that light one after another, a spiked muzzle ----------
      const sat = new THREE.Group(); root.add(sat); sat.visible = false;
      // surfaces: painted plates over Poly Haven metal (normal and roughness), panel lines, wear, markings, a red trim
      // and warning stripes; the lit edge falls off into shadow from the scene's own light
      const paint = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = mk(new THREE.CanvasTexture(c)); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; };
      let seedP = 11; const rp = () => ((seedP = (seedP * 16807) % 2147483647) / 2147483647);
      const hullTex = paint(512, 256, (g, w, h) => {
        const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#7d8792'); gr.addColorStop(0.5, '#5b646f'); gr.addColorStop(1, '#3c434c'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
        for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${rp() < 0.5 ? '20,22,26' : '170,175,182'},${0.05 + rp() * 0.12})`; g.fillRect(rp() * w, rp() * h, 1 + rp() * 6, 1 + rp() * 2); }
        g.strokeStyle = 'rgba(12,14,18,.85)'; g.lineWidth = 2;
        for (let x = 0; x < w; x += 64) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
        for (let y = 0; y < h; y += 48) { g.beginPath(); g.moveTo(0, y + (y / 48 % 2) * 8); g.lineTo(w, y + (y / 48 % 2) * 8); g.stroke(); }
        g.fillStyle = 'rgba(15,16,18,.7)'; for (let x = 6; x < w; x += 16) for (const y of [4, 52, 100, 148, 196, 244]) g.fillRect(x, y, 2, 2);
        g.fillStyle = '#b3242c'; g.fillRect(0, 118, w, 10); g.fillStyle = '#e6e2d8'; g.fillRect(0, 128, w, 3);
        for (let x = 0; x < 128; x += 16) { g.fillStyle = '#e8b21c'; g.beginPath(); g.moveTo(320 + x, 160); g.lineTo(328 + x, 160); g.lineTo(320 + x + 24, 200); g.lineTo(312 + x + 24, 200); g.fill(); }
        g.font = 'bold 30px sans-serif'; g.fillStyle = '#e6e2d8'; g.fillText('SAT-07', 70, 190); g.font = 'bold 14px sans-serif'; g.fillText('ORBITAL STRIKE', 70, 210);
        for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(200,205,210,${0.08 + rp() * 0.15})`; g.fillRect(Math.floor(rp() * 8) * 64 + (rp() < 0.5 ? 0 : 60), rp() * h, 3, 4 + rp() * 20); }
      });
      const stripeTex = paint(128, 32, (g, w, h) => { g.fillStyle = '#16181b'; g.fillRect(0, 0, w, h); g.fillStyle = '#e8b21c'; for (let x = -32; x < w + 32; x += 16) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + 8, h); g.lineTo(x + 8 + h, 0); g.lineTo(x + h, 0); g.fill(); } });
      const cellTex = paint(256, 64, (g, w, h) => {
        const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#173d74'); gr.addColorStop(0.5, '#0b2148'); gr.addColorStop(1, '#122f5c'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
        g.fillStyle = 'rgba(140,190,255,.55)'; for (let x = 0; x <= w; x += 16) g.fillRect(x, 0, 1, h); for (let y = 0; y <= h; y += 16) g.fillRect(0, y, w, 1);
        g.fillStyle = 'rgba(200,225,255,.25)'; for (let x = 0; x < w; x += 16) for (let y = 0; y < h; y += 16) g.fillRect(x + 7, y + 2, 2, 12);
        g.fillStyle = '#c9ced6'; g.fillRect(0, 0, w, 2); g.fillRect(0, h - 2, w, 2);
      });
      const metalN = kit.tex('metalN'), metalR = kit.tex('metal');
      const armour = mk(new THREE.MeshStandardMaterial({ map: hullTex, normalMap: metalN, roughnessMap: metalR, metalness: 0.7, roughness: 0.55, emissive: '#0b1016', emissiveIntensity: 1 }));
      const dark = mk(new THREE.MeshStandardMaterial({ map: kit.tex('blue'), normalMap: kit.tex('blueN'), color: '#4a5260', metalness: 0.6, roughness: 0.5, emissive: '#05070a' }));
      const trim = mk(new THREE.MeshStandardMaterial({ color: '#a9aeb6', normalMap: metalN, metalness: 0.85, roughness: 0.3, emissive: '#0a0c0f' }));
      const red = mk(new THREE.MeshStandardMaterial({ color: '#b3242c', metalness: 0.3, roughness: 0.45, emissive: '#2a0406' }));
      const gold = mk(new THREE.MeshStandardMaterial({ color: '#e7a54c', normalMap: metalN, metalness: 0.9, roughness: 0.24, emissive: '#3a1a04' }));
      const muzzleMat = mk(new THREE.MeshStandardMaterial({ color: '#9a6a3a', metalness: 0.9, roughness: 0.3, emissive: '#000000' }));
      const stripes = mk(new THREE.MeshStandardMaterial({ map: stripeTex, metalness: 0.3, roughness: 0.5, emissive: '#100c02' }));
      const panelMat = mk(new THREE.MeshStandardMaterial({ map: cellTex, emissiveMap: cellTex, emissive: '#5f8fd8', emissiveIntensity: 0.35, metalness: 0.5, roughness: 0.25 }));
      // the planet's glow on the satellite's edges: a blue rim on the side that faces the Earth (no new light: a rim term in
      // each of its materials)
      const rimU = { uPlanetV: { value: new V(0, -1, 0) }, uRimK: { value: 0.45 } };
      const addRim = (m, i) => { const prev = m.onBeforeCompile; m.onBeforeCompile = (sh, r) => { if (prev) prev(sh, r);
        sh.uniforms.uPlanetV = rimU.uPlanetV; sh.uniforms.uRimK = rimU.uRimK;
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uPlanetV; uniform float uRimK;')
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n{ vec3 vd = normalize(vViewPosition); float rf = pow(max(0.0, 1.0 - max(dot(normal, vd), 0.0)), 2.5); totalEmissiveRadiance += vec3(0.18, 0.5, 1.0) * rf * max(dot(normal, uPlanetV), 0.0) * uRimK; }'); }; m.customProgramCacheKey = () => 'satrim' + i; };
      // the barrel heats from the back forward as it charges
      const heatU = { uFront: { value: -6 }, uK: { value: 0 } };
      const barrelMat = mk(new THREE.MeshStandardMaterial({ map: kit.tex('blue'), normalMap: kit.tex('blueN'), color: '#3a414c', metalness: 0.65, roughness: 0.45, emissive: '#05070a' }));
      barrelMat.onBeforeCompile = sh => {
        sh.uniforms.uFront = heatU.uFront; sh.uniforms.uHK = heatU.uK;
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vBz;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBz = position.z;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uFront, uHK; varying float vBz;')
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nfloat hb = uHK * smoothstep(uFront + 0.8, uFront - 0.8, vBz); totalEmissiveRadiance += mix(vec3(0.55, 0.05, 0.02), vec3(1.0, 0.35, 0.1), hb) * hb * 1.1;');
      };
      const add = (geo, mat, x, y, z, parent = sat) => { const m = new THREE.Mesh(mk(geo), mat); m.position.set(x, y, z); parent.add(m); return m; };
      // the hull, code-built: the stand-in until Gid's Meshy satellite (assets/cine/satellite.glb) has loaded and replaces
      // it. The collar where the barrel starts stays with the barrel
      const hull = new THREE.Group(); sat.add(hull);
      const addH = (geo, mat, x, y, z) => add(geo, mat, x, y, z, hull);
      addH(new THREE.CylinderGeometry(1.6, 1.72, 4.2, 16).rotateX(Math.PI / 2), armour, 0, 0, -0.6);
      for (let i = 0; i < 8; i++) {
        const ang = i / 8 * Math.PI * 2 + 0.2, m = addH(new THREE.BoxGeometry(0.34, 0.14, 3.0 - (i % 3) * 0.5), i % 2 ? dark : trim, Math.cos(ang) * 1.74, Math.sin(ang) * 1.74, -0.6 + (i % 3) * 0.2);
        m.rotation.z = ang + Math.PI / 2;
      }
      addH(new THREE.SphereGeometry(1.66, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(-Math.PI / 2), dark, 0, 0, -2.7);
      add(new THREE.CylinderGeometry(1.15, 1.6, 0.9, 8).rotateX(Math.PI / 2), stripes, 0, 0, 1.8);
      addH(new THREE.CylinderGeometry(1.74, 1.74, 0.3, 8).rotateX(Math.PI / 2).rotateZ(Math.PI / 8), red, 0, 0, -2.2);
      // greebles: boxes, pipes and vents scattered over the plates (seeded, the same every time)
      let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < 30; i++) {
        const ang = rnd() * Math.PI * 2, z = -2.4 + rnd() * 3.8, w = 0.15 + rnd() * 0.35, h = 0.1 + rnd() * 0.25, l = 0.2 + rnd() * 0.9;
        const m = addH(i % 4 === 0 ? new THREE.CylinderGeometry(0.07, 0.07, l * 2, 6).rotateX(Math.PI / 2) : new THREE.BoxGeometry(w, h, l), i % 3 ? dark : trim, Math.cos(ang) * 1.84, Math.sin(ang) * 1.84, z);
        m.rotation.z = ang + Math.PI / 2;
      }
      // running lights, a sensor dish
      for (const [x, y, z, c] of [[0, 1.95, -1.6, '#ff3040'], [0, -1.95, -1.6, '#ff3040'], [1.95, 0, 0.6, '#3ec8ff'], [-1.95, 0, 0.6, '#3ec8ff']]) addH(new THREE.SphereGeometry(0.09, 8, 6), mk(new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(1.6), fog: false })), x, y, z);
      addH(new THREE.ConeGeometry(0.75, 0.45, 18, 1, true), trim, 0, 2.15, -1.4);
      // two solar wings on trusses
      for (const sx of [-1, 1]) {
        addH(new THREE.BoxGeometry(2.4, 0.16, 0.16), trim, sx * 2.9, 0, -0.6);
        addH(new THREE.BoxGeometry(0.12, 0.12, 2.2), dark, sx * 4.0, 0, -0.6);
        for (const zz of [-1, 1]) addH(new THREE.BoxGeometry(3.4, 0.07, 1.7), panelMat, sx * (5.8 + 3.55 * (zz > 0 ? 1 : 0)), 0, -0.6);
      }
      // the barrel: segmented, with a heavy collar every ring
      add(new THREE.CylinderGeometry(0.5, 0.62, 9.6, 16).rotateX(Math.PI / 2), barrelMat, 0, 0, 6.6);
      for (let i = 0; i < 4; i++) add(new THREE.BoxGeometry(0.22, 0.22, 9.2), gold, Math.cos(i * Math.PI / 2 + Math.PI / 4) * 0.55, Math.sin(i * Math.PI / 2 + Math.PI / 4) * 0.55, 6.6);
      // the rings: separate hoops spaced down the barrel, each on four short struts
      const ringBack = mk(new THREE.MeshStandardMaterial({ color: '#15181d', metalness: 0.6, roughness: 0.5 }));
      const RINGS = 6, rings = [];
      for (let i = 0; i < RINGS; i++) {
        const z = 3.0 + i * 1.45;
        const m = add(new THREE.TorusGeometry(1.45, 0.1, 10, 48), mk(new THREE.MeshBasicMaterial({ color: '#06121a', fog: false })), 0, 0, z);
        add(new THREE.TorusGeometry(1.45, 0.16, 6, 48), ringBack, 0, 0, z - 0.14);
        add(new THREE.CylinderGeometry(0.74, 0.74, 0.5, 16).rotateX(Math.PI / 2), gold, 0, 0, z + 0.55);
        for (let j = 0; j < 4; j++) { const ang = j * Math.PI / 2; const st = add(new THREE.BoxGeometry(0.1, 0.9, 0.1), gold, Math.cos(ang) * 1.0, Math.sin(ang) * 1.0, z - 0.14); st.rotation.z = ang - Math.PI / 2; }
        rings.push(m);
      }
      // the muzzle: a flared crown of six spikes
      add(new THREE.CylinderGeometry(0.85, 0.6, 0.7, 16).rotateX(Math.PI / 2), stripes, 0, 0, 11.5);
      for (let i = 0; i < 6; i++) {
        const ang = i / 6 * Math.PI * 2, m = add(new THREE.ConeGeometry(0.16, 2.4, 6).rotateX(Math.PI / 2), muzzleMat, Math.cos(ang) * 0.75, Math.sin(ang) * 0.75, 12.6);
        m.lookAt(Math.cos(ang) * 1.6, Math.sin(ang) * 1.6, 14.5);
      }
      const MUZZLE = new V(0, 0, 12.4);
      // the energy gathering at the muzzle: a ball, white at its heart, red at its edge
      const orbU = { uK: { value: 0 } };
      const orb = new THREE.Mesh(mk(new THREE.SphereGeometry(1, 24, 16)), mk(new THREE.ShaderMaterial({ uniforms: orbU,
        vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
        fragmentShader: 'uniform float uK; varying vec3 vN; varying vec3 vV; void main(){ float f = abs(dot(vN, vV)); gl_FragColor = vec4((vec3(1.0, 0.22, 0.06) * pow(f, 0.8) + vec3(1.0, 0.85, 0.6) * pow(f, 5.0)) * uK, 1.0); }',
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })));
      orb.visible = false; orb.renderOrder = 8; root.add(orb);
      [armour, dark, trim, gold, red, stripes, panelMat, barrelMat, muzzleMat].forEach(addRim);
      // Gid's Meshy satellite (2 Dec 2026) in place of the code hull. It comes untextured, so it's painted here from its own
      // shape: the hull plates (the same painted texture, mapped from whichever side a face looks), gold foil under the
      // body, and the two long wings as blue solar cells in a silver frame. Turned so the wings run out to the sides, the
      // body's nose meets the barrel's collar, and its antenna hangs below as a sensor mast. Its own units: a 1.9 long
      // model with the body inside |z| < 0.27 and the wings at y 0.09 to 0.17 beyond that
      // The model is baked by tools/cine/satbake.py (Gid: the first paint "looks like clay molded together"): split
      // into plates wherever the surface turns, with hard edges between them, each plate its own paint, creases dark and
      // outer edges worn bright. Vertex colour RGB is the paint and A the finish: 0 painted plate, 1/3 bare metal,
      // 2/3 gold foil, 1 solar cell
      const satMat = mk(new THREE.MeshPhysicalMaterial({ vertexColors: true, metalness: 0.6, roughness: 0.45, clearcoat: 0.22, clearcoatRoughness: 0.12, envMapIntensity: 0.3, emissive: '#000000' }));
      satMat.onBeforeCompile = sh => {
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLp;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLp = position;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLp;')
          .replace('#include <color_fragment>', `
            float fin = vColor.a;
            float cellK = step(0.84, fin), foilK = step(0.5, fin) * (1.0 - cellK), bareK = step(0.2, fin) * (1.0 - step(0.5, fin));
            vec3 paint = vColor.rgb;
            // fine grain so no plate is one flat tone, crinkle on the foil, the cell grid on the wings
            float gr = fract(sin(dot(floor(vLp.xz * 900.0), vec2(12.9898, 78.233))) * 43758.5453);
            paint *= 0.94 + 0.08 * gr;
            paint *= mix(1.0, 0.8 + 0.3 * sin(vLp.x * 140.0 + sin(vLp.z * 90.0) * 2.0), foilK);
            vec2 cg = abs(fract(vec2(vLp.x * 52.0, vLp.z * 52.0)) - 0.5);
            float cell = 1.0 - smoothstep(0.40, 0.46, max(cg.x, cg.y));
            paint = mix(paint, mix(vec3(0.3, 0.36, 0.45), vec3(0.02, 0.06, 0.17), cell), cellK);
            diffuseColor.rgb *= paint;`)
          .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(mix(mix(0.36 + 0.06 * gr, 0.22, bareK), 0.32, foilK), 0.42, cellK);')
          .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(mix(mix(0.7, 0.95, bareK), 0.9, foilK), 0.15, cellK);')
          .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= (1.0 - bareK) * (1.0 - 0.8 * cellK);')
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(0.2, 0.42, 0.9) * 0.3 * cell * cellK;');
      };
      addRim(satMat, 'meshy');
      // which satellite: 'meshy' (Gid's model, baked into plates) or 'rebuilt' (the same shape from clean blocks), for
      // comparing the two (localStorage cineSat). The code hull stays if neither can load
      const SAT_LOOK = (() => { try { return localStorage.getItem('cineSat') || 'meshy'; } catch (e) { return 'meshy'; } })();
      const studioEnv = RoomEnvironment => { if (!ctx.renderer) return null; const pm = new THREE.PMREMGenerator(ctx.renderer); const t = mk(pm.fromScene(new RoomEnvironment(), 0.04).texture); pm.dispose(); return t; };
      if (SAT_LOOK === 'rebuilt') {
        Promise.all([import('three/addons/geometries/RoundedBoxGeometry.js'), import('three/addons/environments/RoomEnvironment.js')])
          .then(([{ RoundedBoxGeometry: RB }, { RoomEnvironment }]) => { if (sat.parent) { buildRebuilt(RB, studioEnv(RoomEnvironment)); hull.visible = false; } }).catch(() => {});
      } else {
      Promise.all([import('three/addons/loaders/GLTFLoader.js'), import('three/addons/libs/meshopt_decoder.module.js'), import('three/addons/environments/RoomEnvironment.js')])
        .then(([{ GLTFLoader }, { MeshoptDecoder }, { RoomEnvironment }]) => {
          const env = studioEnv(RoomEnvironment); if (env) { satMat.envMap = env; satMat.needsUpdate = true; }
          return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync((window.BREACH_BASE || '') + 'assets/cine/satellite.glb'); })
        .then(g => {
          if (!sat.parent) return;   // the cutscene already ended
          const m = g.scene; m.traverse(o => { if (o.isMesh) { mk(o.geometry); if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals(); o.material = satMat; } });
          const S7 = 7; m.scale.setScalar(S7); m.rotation.y = Math.PI / 2; m.position.set(0, -0.18 * S7, 2.0 - 0.39 * S7);
          sat.add(m); hull.visible = false;
        }).catch(() => {});
      }
      // the rebuilt satellite: Gid's Meshy model's layout (a long body, radiator plates on top and sides, a dish and an
      // antenna up top, a mast underneath, four thrusters at the back, two solar wings on struts) made from bevelled
      // blocks, so every part is a separate, crisp piece of metal
      function buildRebuilt(RB, env) {
        const rb = new THREE.Group(); sat.add(rb);
        const P = (c, o = {}) => { const m = mk(new THREE.MeshPhysicalMaterial({ color: c, metalness: 0.75, roughness: 0.3, clearcoat: 0.4, clearcoatRoughness: 0.1, envMapIntensity: 0.5, ...o })); if (env) m.envMap = env; addRim(m, 'rb' + c); return m; };
        const gun = P('#3a3f47'), gun2 = P('#4d535c'), light = P('#7c838d', { roughness: 0.28 }), bare = P('#b9bfc7', { metalness: 1, roughness: 0.16, clearcoat: 0 }),
          blk = P('#15171b', { metalness: 0.5, roughness: 0.42, clearcoat: 0.2 }), redP = P('#9e2329', { metalness: 0.4 }),
          foil = P('#c58a2e', { metalness: 1, roughness: 0.3, clearcoat: 0, normalMap: metalN, normalScale: new THREE.Vector2(1.6, 1.6) });
        const cells = panelMat.clone(); cells.metalness = 0.15; cells.roughness = 0.38; if (env) { cells.envMap = env; cells.envMapIntensity = 0.35; } mk(cells);
        const box = (w, h, d, mat, x, y, z, r = 0.08) => { const m = new THREE.Mesh(mk(new RB(w, h, d, 3, Math.min(r, w / 2.2, h / 2.2, d / 2.2))), mat); m.position.set(x, y, z); rb.add(m); return m; };
        const cyl = (r0, r1, l, mat, x, y, z, rx = 0, rz = 0, seg = 20, open = false) => { const m = new THREE.Mesh(mk(new THREE.CylinderGeometry(r0, r1, l, seg, 1, open)), mat); m.position.set(x, y, z); m.rotation.set(rx, 0, rz); rb.add(m); return m; };
        // body: a core with a chamfered deck on top and plates bolted on the sides
        box(3.5, 3.0, 4.6, gun, 0, 0, -0.45, 0.16);
        box(3.1, 0.42, 4.0, gun2, 0, 1.68, -0.55, 0.12);
        for (const sx of [-1, 1]) {
          box(0.14, 2.3, 1.9, light, sx * 1.82, 0.1, -1.55, 0.04);   // two radiator plates a side, a seam between them
          box(0.14, 2.3, 1.9, light, sx * 1.82, 0.1, 0.45, 0.04);
          box(0.2, 0.5, 0.7, blk, sx * 1.9, -1.05, 1.25, 0.05);       // avionics boxes low on the sides
          box(0.2, 0.36, 0.5, gun2, sx * 1.9, -1.1, -2.1, 0.05);
          cyl(0.035, 0.035, 3.6, bare, sx * 1.55, 1.98, -0.55, Math.PI / 2);   // handrails along the deck
        }
        box(3.62, 3.12, 0.22, redP, 0, 0, -2.25, 0.06);               // the red band near the back
        box(3.62, 3.12, 0.08, bare, 0, 0, 1.78, 0.03);                // a bright rim where the barrel's collar sits
        // on top: two equipment boxes, a dish, an antenna
        box(1.1, 0.6, 1.3, light, -0.7, 2.18, -1.4, 0.07); box(0.9, 0.45, 0.9, blk, 0.75, 2.1, -1.6, 0.06);
        cyl(0.08, 0.12, 0.5, bare, 0.7, 2.2, 0.6);
        const dish = new THREE.Mesh(mk(new THREE.SphereGeometry(0.75, 24, 10, 0, Math.PI * 2, 0, 0.9)), bare); dish.position.set(0.7, 2.25, 0.6); dish.rotation.x = Math.PI; rb.add(dish);
        cyl(0.03, 0.03, 0.55, blk, 0.7, 2.3, 0.6);
        cyl(0.04, 0.05, 1.6, bare, -0.9, 2.65, 0.9); box(0.18, 0.18, 0.18, redP, -0.9, 3.45, 0.9, 0.04);
        // underneath: gold foil and the mast with its joints and a small dish at the end
        box(3.2, 0.24, 4.1, foil, 0, -1.6, -0.5, 0.06);
        cyl(0.13, 0.13, 3.6, bare, 0, -3.45, -0.6); for (const y of [-2.3, -3.6, -4.9]) box(0.34, 0.24, 0.34, blk, 0, y, -0.6, 0.04);
        const d2 = new THREE.Mesh(mk(new THREE.SphereGeometry(0.4, 18, 8, 0, Math.PI * 2, 0, 0.9)), bare); d2.position.set(0, -5.3, -0.6); rb.add(d2);
        // the back: a thrust plate and four nozzles
        box(2.6, 2.4, 0.3, blk, 0, 0, -2.85, 0.06);
        for (const [x, y] of [[-0.62, -0.58], [0.62, -0.58], [-0.62, 0.58], [0.62, 0.58]]) {
          cyl(0.24, 0.44, 0.75, bare, x, y, -3.35, Math.PI / 2, 0, 24, true);
          cyl(0.25, 0.25, 0.12, gun, x, y, -3.0, Math.PI / 2);
          const inner = new THREE.Mesh(mk(new THREE.CircleGeometry(0.4, 20)), blk); inner.position.set(x, y, -3.25); inner.rotation.y = Math.PI; rb.add(inner);
        }
        // the solar wings: a strut, a yoke, two panels a side in bright frames
        for (const sx of [-1, 1]) {
          cyl(0.1, 0.1, 1.5, bare, sx * 2.5, -0.2, -0.5, 0, Math.PI / 2);
          box(0.3, 0.3, 2.5, gun2, sx * 3.2, -0.2, -0.5, 0.05);
          for (const k of [0, 1]) {
            const cx = sx * (4.75 + k * 3.0);
            box(2.86, 0.06, 2.3, cells, cx, -0.2, -0.5, 0.02);
            box(2.94, 0.09, 0.08, bare, cx, -0.2, -0.5 + 1.17, 0.02); box(2.94, 0.09, 0.08, bare, cx, -0.2, -0.5 - 1.17, 0.02);
            box(0.08, 0.09, 2.36, bare, cx + 1.45, -0.2, -0.5, 0.02); box(0.08, 0.09, 2.36, bare, cx - 1.45, -0.2, -0.5, 0.02);
          }
        }
        // running lights where the old hull had them
        for (const [x, y, z, c] of [[0, 1.95, -2.4, '#ff3040'], [1.95, 0.9, 1.4, '#3ec8ff'], [-1.95, 0.9, 1.4, '#3ec8ff']]) { const l = new THREE.Mesh(mk(new THREE.SphereGeometry(0.09, 8, 6)), mk(new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(1.6), fog: false }))); l.position.set(x, y, z); rb.add(l); }
      }
      // the satellite sits high above the raid's point, a little to one side so the beam comes down at a slant
      const SIDE_S = new V().crossVectors(HOT_DIR, UP).normalize(), TZ = new V().crossVectors(SIDE_S, HOT_DIR).normalize();
      const P_HOT = new V().copy(GLOBE).addScaledVector(HOT_DIR, RG);
      globeU.uSun.value.copy(SIDE_S).multiplyScalar(1.0).addScaledVector(HOT_DIR, -0.22).addScaledVector(UP, 0.3).normalize();
      const SAT = new V().copy(GLOBE).addScaledVector(HOT_DIR, RG + 26).addScaledVector(SIDE_S, 8);
      const SAT0 = new V().copy(SAT).addScaledVector(SIDE_S, -16).addScaledVector(HOT_DIR, 3).addScaledVector(TZ, 4);   // (round 8: a shorter swing, 34 -> 16 units)
      const AX = new V().subVectors(P_HOT, SAT).normalize(), PERP = new V().crossVectors(AX, TZ).normalize();
      const MID = new V().lerpVectors(SAT, P_HOT, 0.5);

      // ---------- the beam: an open tube, white at its heart, red at its edge ----------
      function beam(core) {
        const u = { uK: { value: 0 }, uT: { value: 0 }, uCore: { value: core }, uRim: { value: 0 } };
        const m = new THREE.Mesh(mk(new THREE.CylinderGeometry(1, 1, 1, 24, 1, true).translate(0, 0.5, 0)), mk(new THREE.ShaderMaterial({ uniforms: u,
          vertexShader: 'varying vec3 vN; varying vec3 vV; varying float vY; void main(){ vY = position.y; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
          fragmentShader: `uniform float uK, uT, uCore, uRim; varying vec3 vN; varying vec3 vV; varying float vY;
            void main(){ float f = abs(dot(normalize(vN), normalize(vV))); float fl = 0.88 + 0.12 * sin(vY * 50.0 - uT * 6.0);
              vec3 c = vec3(1.0, 0.08, 0.1) * mix(pow(f, 1.6) * (uCore > 0.5 ? 1.1 : 0.32), 0.07 + 0.8 * pow(max(0.0, 1.0 - f), 2.5), uRim) * fl + vec3(1.0, 0.9, 0.88) * pow(f, 9.0) * 1.15 * uCore;
              gl_FragColor = vec4(c * uK, 1.0); }`,
          transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false })));
        m.renderOrder = 7; m.visible = false; m.u = u; root.add(m); return m;
      }
      function setBeam(m, a, b, r, kk, t) {
        v4.subVectors(b, a); const len = v4.length();
        m.visible = kk > 0.01 && len > 0.01; if (!m.visible) return;
        m.position.copy(a); m.quaternion.setFromUnitVectors(UP, v4.divideScalar(len)); m.scale.set(r, len, r);
        m.u.uK.value = kk; m.u.uT.value = t;
      }
      const spaceCore = beam(1), spaceHalo = beam(0), skyCore = beam(1), skyHalo = beam(0);
      skyHalo.u.uRim.value = 1;   // (round 10) a glassy column: lit at its edges, faint inside, so the boss reads within it

      // ---------- the mushroom cloud (Gid: "too bland and pale"): many layered puffs of dark grey-brown smoke with
      // real volume, lit hot orange and red from underneath by the fireball, a bright core at its base, a ring rolling
      // at the top of the stem, a dust ring running out along the ground, embers; dark at every edge ----------
      const cloudU = { uT: { value: 0 }, uHeat: { value: 0 }, uH: { value: H } };
      const cloudMat = mk(new THREE.ShaderMaterial({ uniforms: cloudU,
        vertexShader: `uniform float uT; varying vec3 vNw; varying vec3 vV; varying vec3 vNv; varying float vN3; varying float vWy;
          float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
          float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y), mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }
          void main(){
            mat4 im = mat4(1.0);
            #ifdef USE_INSTANCING
              im = instanceMatrix;
            #endif
            vec3 sd = im[3].xyz * 0.37;
            float n = n3(position * 2.3 + sd + vec3(0.0, -uT * 0.7, 0.0)) * 0.6 + n3(position * 5.5 + sd * 2.0 + uT * 0.4) * 0.4; vN3 = n;
            vec3 p = position * (1.0 + (n - 0.5) * 0.55);
            vec4 wp = modelMatrix * im * vec4(p, 1.0); vWy = wp.y;
            vNw = normalize(mat3(modelMatrix) * mat3(im) * normal);
            vec4 mv = viewMatrix * wp; vV = normalize(-mv.xyz); vNv = normalize(mat3(viewMatrix) * vNw);
            gl_Position = projectionMatrix * mv; }`,
        fragmentShader: `uniform float uHeat, uH; varying vec3 vNw; varying vec3 vV; varying vec3 vNv; varying float vN3; varying float vWy;
          void main(){
            float lit = 0.3 + 0.55 * max(0.0, vNw.y) + 0.2 * max(0.0, dot(vNw, normalize(vec3(-0.4, 0.5, 0.75))));
            vec3 smoke = mix(vec3(0.03, 0.026, 0.025), vec3(0.085, 0.07, 0.06), smoothstep(0.3, 0.8, vN3)) * lit;
            float under = smoothstep(0.25, -0.8, vNw.y), low = 1.0 - smoothstep(0.0, uH * 1.5, vWy);
            float folds = smoothstep(0.55, 0.8, vN3);
            float hot = uHeat * (under * (0.15 + 0.85 * low) + 0.35 * low * low * folds);
            vec3 c = smoke + vec3(0.85, 0.1, 0.03) * hot * 0.5 + vec3(1.0, 0.38, 0.06) * hot * folds * 0.8 + vec3(1.0, 0.8, 0.45) * pow(hot * folds, 3.0) * 0.6;
            float edge = pow(abs(dot(vNv, vV)), 0.65);
            gl_FragColor = vec4(c * (0.2 + 0.8 * edge), 1.0); }`, fog: false }));
      const CLOUD = new V(B.x, 0, B.z);   // (round 9: at the boss itself, measured from its model on the first frame)
      const cloud = new THREE.Group(); cloud.position.copy(CLOUD); cloud.visible = false; root.add(cloud);
      let seedC = 3; const rc = () => ((seedC = (seedC * 16807) % 2147483647) / 2147483647);
      const PUFF = { stem: 16, cap: 30, ring: 16, dust: 20 }, NP = PUFF.stem + PUFF.cap + PUFF.ring + PUFF.dust;
      const puffs = new THREE.InstancedMesh(mk(new THREE.IcosahedronGeometry(1, 3)), cloudMat, NP); puffs.frustumCulled = false; cloud.add(puffs);
      const pr = Array.from({ length: NP }, () => ({ a: rc() * Math.PI * 2, b: rc(), c: rc(), s: 0.75 + rc() * 0.5 }));
      const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new V(), _s = new V();
      // the core: a hot glow at the base of the column, fading as the cloud rises
      const coreU = { uK: { value: 0 } };
      const fcore = new THREE.Mesh(mk(new THREE.SphereGeometry(1, 24, 16)), mk(new THREE.ShaderMaterial({ uniforms: coreU,
        vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
        fragmentShader: 'uniform float uK; varying vec3 vN; varying vec3 vV; void main(){ float f = abs(dot(vN, vV)); gl_FragColor = vec4((vec3(1.0, 0.32, 0.05) * pow(f, 1.0) + vec3(1.0, 0.8, 0.45) * pow(f, 3.0) * 1.1 + vec3(1.0, 0.95, 0.8) * pow(f, 9.0) * 0.6) * uK, 1.0); }',
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })));
      fcore.renderOrder = 9; cloud.add(fcore);
      // the fire spreading into the cap's underside
      const capU = { uK: { value: 0 } };
      const capGlow = new THREE.Mesh(mk(new THREE.SphereGeometry(1, 24, 12)), mk(new THREE.ShaderMaterial({ uniforms: capU,
        vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
        fragmentShader: 'uniform float uK; varying vec3 vN; varying vec3 vV; void main(){ float f = abs(dot(vN, vV)); gl_FragColor = vec4((vec3(1.0, 0.3, 0.04) * pow(f, 1.4) + vec3(1.0, 0.72, 0.35) * pow(f, 4.0) * 0.7) * uK, 1.0); }',
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })));
      capGlow.renderOrder = 9; cloud.add(capGlow);
      // smoke and fire billboards over the puffs (Art's board): a smoke sprite drawn once on a canvas (soft noise, shading
      // baked in from the upper left), lit warm from below by the fireball; fire sprites added on top in the core and stem
      const smokeTex = (() => {
        const N = 128, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'), im = g.createImageData(N, N);
        let sd = 5; const rn = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
        const G = 16, grid = Array.from({ length: (G + 1) * (G + 1) }, rn);
        const vn = (x, y) => { const xi = Math.floor(x) % G, yi = Math.floor(y) % G, xf = x - Math.floor(x), yf = y - Math.floor(y), sx = xf * xf * (3 - 2 * xf), sy = yf * yf * (3 - 2 * yf), q = (i, j) => grid[((j % G) * (G + 1)) + (i % G)];
          return (q(xi, yi) * (1 - sx) + q(xi + 1, yi) * sx) * (1 - sy) + (q(xi, yi + 1) * (1 - sx) + q(xi + 1, yi + 1) * sx) * sy; };
        const fb = (x, y) => vn(x, y) * 0.5 + vn(x * 2, y * 2) * 0.27 + vn(x * 4, y * 4) * 0.15 + vn(x * 8, y * 8) * 0.08;
        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
          const u = x / N * 2 - 1, w = y / N * 2 - 1, r = Math.hypot(u, w), f = fb(x / N * 4 + 3, y / N * 4 + 7);
          const a = Math.max(0, Math.min(1, (1 - r * r) * 1.35 * (0.45 + f) - 0.25));
          const sh = Math.max(0, Math.min(1, 0.55 + (fb(x / N * 4 + 3.05, y / N * 4 + 7.05) - f) * -9 - u * 0.25 - w * 0.25));
          const i = (y * N + x) * 4; im.data[i] = im.data[i + 1] = im.data[i + 2] = Math.round(sh * 255); im.data[i + 3] = Math.round(a * 255);
        }
        g.putImageData(im, 0, 0); const t2 = mk(new THREE.CanvasTexture(c)); return t2;
      })();
      const bbVS = `attribute float aRot; attribute float aHeat; varying vec2 vUv; varying float vWy; varying float vHeat;
        void main(){ vUv = uv; vHeat = aHeat;
          vec4 c = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0); float sz = length(instanceMatrix[0].xyz);
          vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
          float cs = cos(aRot), sn = sin(aRot); vec2 p = vec2(position.x * cs - position.y * sn, position.x * sn + position.y * cs);
          vec3 w = c.xyz + (right * p.x + up * p.y) * sz; vWy = w.y; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }`;
      const smokeU = { uTex: { value: smokeTex }, uHeat: { value: 0 }, uH: { value: H }, uA: { value: 1 } };
      const smokeMat = mk(new THREE.ShaderMaterial({ uniforms: smokeU, vertexShader: bbVS,
        fragmentShader: `uniform sampler2D uTex; uniform float uHeat, uH, uA; varying vec2 vUv; varying float vWy; varying float vHeat;
          void main(){ vec4 tx = texture2D(uTex, vUv); float a = tx.a * uA; if (a < 0.01) discard;
            float sh = tx.r, under = 1.0 - vUv.y, low = 1.0 - smoothstep(0.0, uH * 2.6, vWy);
            vec3 base = mix(vec3(0.05, 0.045, 0.045), vec3(0.26, 0.23, 0.21), sh * sh);
            base = mix(base, mix(vec3(0.1, 0.1, 0.105), vec3(0.46, 0.45, 0.45), sh * sh), smoothstep(uH * 1.1, uH * 1.9, vWy));
            float warm = uHeat * vHeat * (0.2 + 0.8 * under) * (0.25 + 0.75 * low);
            vec3 col = base + vec3(1.0, 0.3, 0.05) * warm * (0.45 + 0.55 * sh) * 1.0 + vec3(1.0, 0.62, 0.22) * warm * warm * 0.35;
            gl_FragColor = vec4(pow(col, vec3(2.2)), a); }`,
        transparent: true, depthWrite: false, fog: false }));
      const fireU = { uTex: { value: smokeTex }, uK: { value: 0 } };
      const fireMat = mk(new THREE.ShaderMaterial({ uniforms: fireU, vertexShader: bbVS,
        fragmentShader: `uniform sampler2D uTex; uniform float uK; varying vec2 vUv; varying float vWy; varying float vHeat;
          void main(){ vec4 tx = texture2D(uTex, vUv); float a = tx.a * tx.a * uK * vHeat;
            vec3 c = pow(mix(vec3(1.0, 0.25, 0.03), vec3(1.0, 0.82, 0.45), tx.r), vec3(2.2)) * a * 3.2; gl_FragColor = vec4(c, 1.0); }`,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
      const NS = 164, NF = 48, quad = mk(new THREE.PlaneGeometry(1, 1));
      const mkBB = (mat, n, ord) => { const m = new THREE.InstancedMesh(quad, mat, n); m.frustumCulled = false; m.renderOrder = ord;
        m.geometry = quad.clone(); own.push(m.geometry); m.geometry.setAttribute('aRot', new THREE.InstancedBufferAttribute(new Float32Array(n), 1)); m.geometry.setAttribute('aHeat', new THREE.InstancedBufferAttribute(new Float32Array(n), 1)); cloud.add(m); return m; };
      const smokeBB = mkBB(smokeMat, NS, 8), fireBB = mkBB(fireMat, NF, 9);
      const spr = Array.from({ length: NS + NF }, () => ({ a: rc() * Math.PI * 2, b: rc(), c: rc(), s: 0.8 + rc() * 0.4, r: rc() * 6.28, w: (rc() - 0.5) * 0.6 }));
      const sl = [], _o = new V();
      function setSprites(t, e, e2, capY, capR, heat) {
        sl.length = 0;
        const stemTop = Math.max(0, capY - capR * 0.45), stemR = H * (0.09 + 0.03 * e);
        let n = 0; const push = (x, y, z, r, h) => { const q = spr[n++]; sl.push({ x, y, z, r, h, rot: q.r + t * q.w }); };
        for (let i = 0; i < 28; i++) { const q = spr[n], f = (i + 0.5) / 28; push(Math.cos(q.a) * stemR * 0.45 * q.b + Math.sin(t * 0.8 + i) * stemR * 0.12, f * stemTop, Math.sin(q.a) * stemR * 0.45 * q.b, stemR * (1.35 - 0.3 * f) * q.s * (stemTop > 1 ? 1 : 0.01), 0.9 - 0.2 * f); }
        for (let i = 0; i < 70; i++) { const q = spr[n], th = q.a + t * 0.1, ph = Math.acos(1 - q.b * 1.15), rr = capR * (0.75 + 0.25 * q.c);
          push(Math.cos(th) * Math.sin(ph) * rr * 1.08, capY + Math.cos(ph) * capR * 0.72, Math.sin(th) * Math.sin(ph) * rr * 1.08, capR * (0.4 + 0.2 * q.c) * q.s, 0.1 + 0.9 * Math.max(0, -Math.cos(ph) + 0.25)); }
        for (let i = 0; i < 30; i++) { const q = spr[n], th = i / 30 * Math.PI * 2 + t * 0.22, roll = t * 2 + i;
          push(Math.cos(th) * capR * (0.86 + 0.08 * Math.cos(roll)), capY - capR * 0.42 + Math.sin(roll) * capR * 0.1, Math.sin(th) * capR * (0.86 + 0.08 * Math.cos(roll)), capR * 0.36 * q.s, 0.85); }
        const dr = H * (0.25 + 0.25 * e2);   // (round 9: the cloud is at the boss now, so the ring stops short of the squad)
        for (let i = 0; i < 36; i++) { const q = spr[n]; push(Math.cos(q.a) * dr * (0.6 + 0.4 * q.b), H * (0.04 + 0.06 * q.c), Math.sin(q.a) * dr * (0.6 + 0.4 * q.b), H * (0.11 + 0.06 * q.c) * (1 + 0.5 * e2), 0.5 * (1 - e2 * 0.6)); }
        // back to front
        const cp = camPos;
        for (const o of sl) o.d = (o.x + CLOUD.x - cp.x) ** 2 + (o.y - cp.y) ** 2 + (o.z + CLOUD.z - cp.z) ** 2;
        sl.sort((p1, p2) => p2.d - p1.d);
        const rot = smokeBB.geometry.attributes.aRot, ht = smokeBB.geometry.attributes.aHeat;
        const use = kit.quality() < 0.7 ? sl.filter((o, i) => i % 2 === 0) : sl;
        use.forEach((o, i) => { _o.set(o.x, o.y, o.z); _s.setScalar(Math.max(0.001, o.r * 2.3)); _m.compose(_o, _q, _s); smokeBB.setMatrixAt(i, _m); rot.array[i] = o.rot; ht.array[i] = o.h; });
        smokeBB.instanceMatrix.needsUpdate = true; rot.needsUpdate = true; ht.needsUpdate = true;
        const qn = kit.quality() < 0.7 ? 0.55 : 1; smokeBB.count = use.length; fireBB.count = Math.round(NF * qn);
        smokeU.uHeat.value = heat;
        // fire: in the core and up the stem, fading as it rises and cools
        const frot = fireBB.geometry.attributes.aRot, fht = fireBB.geometry.attributes.aHeat;
        for (let i = 0; i < NF; i++) { const q = spr[NS + i], f = q.b, up = (f + t * 0.55) % 1, inCap = i % 3 === 0;
          // up the stem (looping, fastest near the middle), spreading into a ring of fire in the cap's underside
          if (inCap) { const ra = capR * (0.35 + 0.35 * q.c), th = q.a + t * 0.5; _o.set(Math.cos(th) * ra, capY - capR * 0.32 + q.c * capR * 0.12, Math.sin(th) * ra); }
          else _o.set(Math.cos(q.a + up * 4) * stemR * 0.35 * q.c, (0.08 + 0.92 * up) * stemTop, Math.sin(q.a + up * 4) * stemR * 0.35 * q.c);
          _s.setScalar((inCap ? capR * 0.5 : stemR * (1.7 + 0.6 * up)) * q.s * (stemTop > 1 ? 1 : 0.01)); _m.compose(_o, _q, _s); fireBB.setMatrixAt(i, _m);
          frot.array[i] = q.r + t * 0.6; fht.array[i] = inCap ? 0.85 : 0.95 - 0.15 * up; }
        fireBB.instanceMatrix.needsUpdate = true; frot.needsUpdate = true; fht.needsUpdate = true;
        fireU.uK.value = Math.max(0, heat - 0.15) * 0.9;
      }
      function setPuffs(t, e, e2, capY, capR) {
        let n = 0;
        const put = (x, y, z, r) => { _p.set(x, y, z); _s.setScalar(Math.max(0.001, r)); _m.compose(_p, _q, _s); puffs.setMatrixAt(n++, _m); };
        const stemTop = Math.max(0, capY - capR * 0.45), stemR = H * (0.08 + 0.03 * e);
        for (let i = 0; i < PUFF.stem; i++) { const q = pr[n], f = (i + 0.5) / PUFF.stem, sw = Math.sin(t * 0.9 + i * 1.7) * stemR * 0.25;
          put(Math.cos(q.a) * stemR * 0.45 * q.b + sw, f * stemTop, Math.sin(q.a) * stemR * 0.45 * q.b, stemR * (1.15 - 0.4 * f) * q.s * (stemTop > 1 ? 1 : 0.01)); }
        for (let i = 0; i < PUFF.cap; i++) { const q = pr[n], th = q.a + t * 0.12, ph = Math.acos(1 - q.b * 1.1);
          put(Math.cos(th) * Math.sin(ph) * capR * 0.8, capY + Math.cos(ph) * capR * 0.55, Math.sin(th) * Math.sin(ph) * capR * 0.8, capR * (0.38 + 0.18 * q.c)); }
        for (let i = 0; i < PUFF.ring; i++) { const q = pr[n], th = i / PUFF.ring * Math.PI * 2 + t * 0.25, roll = t * 2.2 + i * 0.9;
          put(Math.cos(th) * capR * (0.82 + 0.08 * Math.cos(roll)), capY - capR * 0.4 + Math.sin(roll) * capR * 0.1, Math.sin(th) * capR * (0.82 + 0.08 * Math.cos(roll)), capR * 0.27 * q.s); }
        const dr = H * (0.25 + 0.3 * e2), dh = 1 - 0.5 * e;
        for (let i = 0; i < PUFF.dust; i++) { const q = pr[n], th = q.a;
          put(Math.cos(th) * dr * (0.7 + 0.3 * q.b), H * 0.05 * q.c, Math.sin(th) * dr * (0.7 + 0.3 * q.b), H * (0.09 + 0.06 * q.c) * (1 + 1.2 * e2) * dh); }
        puffs.instanceMatrix.needsUpdate = true;
      }

      // the energy dome (Gid, 1 Dec 2026): the beam's red, smooth and see-through, drawn over everything so that once it
      // passes the camera it fills the screen with a deep red tint; never a white-out
      const domeU = { uK: { value: 0 }, uT: { value: 0 } };
      const dome = new THREE.Mesh(mk(new THREE.SphereGeometry(1, 64, 32)), mk(new THREE.ShaderMaterial({ uniforms: domeU,
        vertexShader: 'varying vec3 vP; varying vec3 vN; varying vec3 vV; varying float vWy; void main(){ vP = position; vec4 w = modelMatrix * vec4(position, 1.0); vWy = w.y; vN = normalize(normalMatrix * normal); vec4 mv = viewMatrix * w; vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
        // the beam's own red (its edge 1.0, 0.08, 0.1; its hot core toward white), a smooth surface: a deep red body, a
        // bright rim where it curves away, a soft ripple running up it; seen from inside it is a deep red tint, not a wash
        fragmentShader: `uniform float uK, uT; varying vec3 vP; varying vec3 vN; varying vec3 vV; varying float vWy;
          void main(){ float fr = pow(max(0.0, 1.0 - abs(dot(vN, vV))), 2.0);
            float rip = 0.5 + 0.5 * sin(vWy * 1.4 - uT * 7.0);
            vec3 c;
            if (gl_FrontFacing) c = vec3(0.22, 0.015, 0.02) * (0.6 + 0.4 * rip) + vec3(1.0, 0.08, 0.1) * fr * 0.7 + vec3(1.0, 0.75, 0.72) * pow(fr, 6.0) * 0.4;
            else c = vec3(0.18, 0.012, 0.016) * (0.75 + 0.25 * rip) + vec3(1.0, 0.08, 0.1) * fr * 0.22;
            gl_FragColor = vec4(c * uK, 1.0); }`,
        extensions: { derivatives: true }, transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false })));
      dome.renderOrder = 12; dome.visible = false; root.add(dome);
      // ---------- who's who: the caster and the two or three bots of its squad nearest it ----------
      const IMPACT = new V(B.x, 0, B.z), HIT = new V(B.x, F.core.y + H * 0.3, B.z), hitNow = new V(); let measured = false;
      const caster = ctx.caster, cg = caster && caster.group, cbot = S.botOf(caster);
      if (cg) S.hold(cg);
      const cgS = cg ? cg.scale.clone() : null;
      const allies = (ctx.allies || []).filter(a => a.slot !== (caster && caster.slot) && a.group && S.botOf(a)).map(a => ({ a, d: a.pos(new V()).distanceTo(realC) })).sort((x, y) => x.d - y.d).slice(0, 3).map(x => x.a);
      allies.forEach(a => { if (a.group) S.hold(a.group); });
      const boss = ctx.boss, bg = boss && boss.group, bones = boss && boss.bones;
      if (bg) S.hold(bg);
      const bossP = new V().copy(B), bossR = bg ? bg.rotation.clone() : null;
      const yaw0 = bossR ? bossR.y - yawDir : 0;
      const liftC = S.lift(cg), liftA = allies.map(a => S.lift(a.group));
      const bodyC = allies.map(a => { const g = a.group, b3 = new THREE.Box3(), bb = new THREE.Box3(); g.updateMatrixWorld(true);
        g.traverse(o => { if (o.isMesh && o.geometry) { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); bb.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld); b3.union(bb); } });
        return { local: g.worldToLocal(b3.isEmpty() ? g.position.clone() : b3.getCenter(new V())) }; });
      const tq = new V(), awayOf = (i, out) => { out.copy(AM[Math.max(0, i)]).sub(IMPACT).setY(0).normalize(); out.x *= 0.4; return out.normalize(); };   // thrown back, not out to the sides
      S.stageSet([root, cg, bg, ...allies.map(a => a.group)]);
      if (ctx.scene.fog && ctx.scene.fog.isFog) { ctx.scene.fog.near = 80; ctx.scene.fog.far = 220; }
      // a dark digital city round the far edge of the set: blocks with small lit windows, the grid running out to them
      { const wc = document.createElement('canvas'); wc.width = 64; wc.height = 128; const g = wc.getContext('2d'); g.fillStyle = '#05070b'; g.fillRect(0, 0, 64, 128);
        let sd2 = 9; const r2 = () => ((sd2 = (sd2 * 16807) % 2147483647) / 2147483647);
        for (let y = 4; y < 124; y += 6) for (let x = 3; x < 61; x += 6) { const q = r2(); if (q < 0.22) { g.fillStyle = q < 0.08 ? '#5fd8ff' : q < 0.15 ? '#ff5a4a' : '#ffb766'; g.fillRect(x, y, 3, 2); } }
        g.fillStyle = 'rgba(255, 64, 84, .9)'; g.fillRect(0, 0, 64, 1);
        const wt = mk(new THREE.CanvasTexture(wc)); wt.colorSpace = THREE.SRGBColorSpace;
        const NB = 64, bm = new THREE.InstancedMesh(mk(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)), mk(new THREE.MeshBasicMaterial({ map: wt, fog: false })), NB);
        const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), p4 = new V(), s4 = new V();
        for (let i = 0; i < NB; i++) { const ang = -Math.PI / 2 + (r2() - 0.5) * Math.PI * 1.5, rr = 92 + r2() * 60, h = 6 + r2() * r2() * 34, w = 6 + r2() * 9;
          p4.set(Math.cos(ang) * rr, 0, -8 + Math.sin(ang) * rr); q4.setFromAxisAngle(UP, -ang); s4.set(w, h, w * (0.6 + r2() * 0.6)); m4.compose(p4, q4, s4); bm.setMatrixAt(i, m4); }
        bm.frustumCulled = false; root.add(bm); }
      // the set's floor: the arena's grid, crisp, fading out into the dark, with a ring of wire pillars far off
      const floorU = { uC: { value: new THREE.Color('#1f8a4c') }, uGlow: { value: new THREE.Color(0, 0, 0) }, uGP: { value: new THREE.Vector2(0, -D) }, uGR: { value: H * 0.7 } };
      const floor = new THREE.Mesh(mk(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2)), mk(new THREE.ShaderMaterial({ uniforms: floorU, extensions: { derivatives: true },
        vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
        fragmentShader: `uniform vec3 uC, uGlow; uniform vec2 uGP; uniform float uGR; varying vec3 vW;
          void main(){ vec2 q = vW.xz / 2.5; vec2 g = abs(fract(q - 0.5) - 0.5) / fwidth(q); float l = 1.0 - min(min(g.x, g.y), 1.0);
            float r = length(vW.xz - vec2(0.0, -8.0)); float fade = smoothstep(150.0, 18.0, r);
            float gd = length(vW.xz - uGP) / uGR; vec3 glow = uGlow * (exp(-gd * gd * 1.6) * 0.8 + exp(-gd * 0.9) * 0.25) * (1.0 + 0.6 * l);
            gl_FragColor = vec4(vec3(0.004, 0.007, 0.006) + uC * l * 0.55 * fade + glow, 1.0); }`, fog: false })));
      floor.renderOrder = -2; root.add(floor);
      { const pts = [], e = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), a = e.attributes.position;
        for (let i = 0; i < 34; i++) {
          const ang = i / 34 * Math.PI * 2 + (i % 3) * 0.05, r = 48 + (i * 37 % 23), w = 2 + (i * 13 % 3), h = 3 + (i * 29 % 9);
          for (let j = 0; j < a.count; j++) pts.push(Math.cos(ang) * r + a.getX(j) * w, (a.getY(j) + 0.5) * h, -8 + Math.sin(ang) * r + a.getZ(j) * w);
        }
        e.dispose();
        const pg = mk(new THREE.BufferGeometry()); pg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
        root.add(new THREE.LineSegments(pg, mk(new THREE.LineBasicMaterial({ color: '#2bd46a', transparent: true, opacity: 0.5, fog: false })))); }
      // the crater: a ring of burning cracks left where it hit
      const craterU = { uK: { value: 0 }, uT: { value: 0 } };
      const crater = new THREE.Mesh(mk(new THREE.PlaneGeometry(1, 1)), mk(new THREE.ShaderMaterial({ uniforms: craterU,
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform float uK, uT; varying vec2 vUv;
          float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
          float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
          void main(){ vec2 p = (vUv - 0.5) * 2.0; float r = length(p);
            float crack = smoothstep(0.06, 0.0, abs(n(p * 6.0 + vec2(atan(p.y, p.x) * 2.0, 0.0)) - 0.5)) * smoothstep(1.0, 0.2, r);
            float rim = exp(-pow(abs((r - 0.55) * 7.0), 2.0));
            vec3 c = vec3(1.0, 0.2, 0.08) * (crack * 1.4 + rim * 0.6) * (0.75 + 0.25 * sin(uT * 3.0 + r * 9.0));
            gl_FragColor = vec4(c * uK * smoothstep(1.0, 0.85, r), 1.0); }`,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })));
      // (round 10) the pool of the beam's light on the floor under the boss: hot at its heart, red at its edge
      const poolU = { uK: { value: 0 }, uT: { value: 0 } };
      const bpool = new THREE.Mesh(mk(new THREE.PlaneGeometry(1, 1)), mk(new THREE.ShaderMaterial({ uniforms: poolU,
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform float uK, uT; varying vec2 vUv; void main(){ float r = length(vUv - 0.5) * 2.0;
          float a = exp(-r * r * 9.0) * 1.1 + smoothstep(1.0, 0.55, r) * 0.28 + exp(-pow(abs((r - 0.62 - 0.03 * sin(uT * 7.0)) * 16.0), 2.0)) * 0.55;
          vec3 c = mix(vec3(1.0, 0.1, 0.08), vec3(1.0, 0.55, 0.4), exp(-r * r * 16.0));
          gl_FragColor = vec4(c * a * uK * smoothstep(1.0, 0.9, r), 1.0); }`,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })));
      bpool.rotation.x = -Math.PI / 2; bpool.renderOrder = 4; root.add(bpool);
      crater.rotation.x = -Math.PI / 2; crater.position.copy(IMPACT).setY(0.06); crater.scale.setScalar(H * 2.2); crater.renderOrder = 3; root.add(crater);

      // ---------- shots ----------
      const muzzle = new V(), hotNow = new V(), cloudTop = new V();
      S.cam.shots([
        // 0 the caster calls it: low and close in front of it, looking up past it at the sky; the boss far behind
        // (round 9, Gid: "a flicker at the start for the boss side": the camera whipped up from 0.7 s and every neon strip on
        // the boss and lit window behind it crawled from pixel to pixel; it now holds still, framed between the two looks)
        { at: 0, len: 1.5, cut: 1, pose: (u, t, o) => { o.pos.set(0.9, cy - 0.1, 2.3); o.look.set(0, cy + 0.6, -0.15); o.fov = 44; } },
        // 1 out to the world: off the raid's point, pulling back as the globe turns under us
        { at: 1.5, len: 1.5, cut: 1, pose: (u, t, o) => { const e = smooth(u), d = (RG + 16) * Math.pow((RG + 80) / (RG + 16), e); o.pos.copy(GLOBE).addScaledVector(HOT_DIR, d).addScaledVector(SIDE_S, 10 * e); o.look.copy(GLOBE).addScaledVector(HOT_DIR, RG * (1 - e)); o.fov = 44; } },
        // 2 the satellite swings into position over the raid's point, the world huge below it
        { at: 3.0, len: 2.0, cut: 1, pose: (u, t, o) => { o.pos.copy(SAT).addScaledVector(HOT_DIR, 15 - u).addScaledVector(SIDE_S, -11 + 3 * u).addScaledVector(TZ, 8); /* round 8: off the satellite's path; it flew through the camera at 3.0 */ o.look.copy(sat.position).lerp(SAT, 0.5).lerp(P_HOT, 0.25); o.fov = 46; } },
        // 3 the charge: side-on to the barrel, all six rings in frame, lighting one after another
        { at: 5.0, len: 1.6, cut: 1, pose: (u, t, o) => { o.pos.copy(SAT).addScaledVector(AX, 6.5 + 1.2 * u).addScaledVector(PERP, 11 - 1.5 * u).addScaledVector(TZ, 2.5); o.look.copy(SAT).addScaledVector(AX, 7.5 + 0.8 * u); o.fov = 42; } },
        // 4 the set: a thin red line from the sky onto the boss; the squad looks up at it, the caster doesn't mind
        { at: 6.6, len: 1.0, cut: 1, pose: (u, t, o) => { o.pos.set(-H * 0.95, H * 0.12, H * 0.35 + u); o.look.set(0, H * 0.8, -D * 0.6); o.fov = 58; } },
        // 5 (new) the squad: they look at each other, then at us, worried; the caster in front of them, smug
        { at: 7.6, len: 1.6, cut: 1, pose: (u, t, o) => { o.pos.set(-1.4, cy + 0.45, 8.6 - 0.5 * u); o.look.set(-1.6, cy + 0.35, 0); o.fov = 50; } },
        // 6 it fires: side-on in orbit, the whole beam from the muzzle down to the world
        { at: 9.2, len: 0.8, cut: 1, pose: (u, t, o) => { o.pos.copy(MID).addScaledVector(PERP, 27).addScaledVector(HOT_DIR, 3).addScaledVector(AX, -6); o.look.copy(MID); o.fov = 50; } },
        // 7 it comes down through the sky onto the boss: wide and low
        { at: 10.0, len: 0.8, cut: 1, pose: (u, t, o) => { o.pos.set(-H * 0.85, H * 0.1, H * 0.25 + u); o.look.set(0, H * 0.55, -D * 0.8); o.fov = 58; } },
        // 8 the squad in their shields, from behind, the beam on the boss beyond them
        { at: 10.8, len: 0.6, cut: 1, pose: (u, t, o) => { o.pos.set(-2.2, cy + 0.9, 9.0 - u * 0.5); o.look.set(-2.2, cy + 3.0, -8); o.fov = 54; } },
        // 9 the boss pinned under it, close and low
        { at: 11.4, len: 0.6, cut: 1, pose: (u, t, o) => { o.pos.set(H * 0.8, H * 0.12, -D + H * 0.9); o.look.set(0, H * 0.5, -D); o.fov = 48; } },
        // 9b (round 10) wide: the beam through the boss, and the dome of red light growing slowly from its foot
        { at: 12.0, len: 2.6, cut: 1, pose: (u, t, o) => { o.pos.set(-H * 1.75, H * 0.32, -D + H * 1.55 + 0.8 * u); o.look.set(0, H * 0.55, -D); o.fov = 54; } },
        // 10 the beam cuts and it goes up on the boss: the energy dome swells from it, swallows the boss and the camera
        { at: 12.1 + SH, len: 0.85, cut: 1, pose: (u, t, o) => { o.pos.set(-H * 0.95, H * 0.16, -D + H * 0.75 - u * 0.4); o.look.set(0, H * 0.42, -D); o.fov = 54; } },
        // 11 (new) the blast reaches the squad: they plant themselves behind their shields, hold, and are thrown back
        { at: 12.95 + SH, len: 1.35, cut: 1, pose: (u, t, o) => { o.pos.set(-6.0, cy + 4.6, 21.0 + 0.6 * u); o.look.set(-0.8, cy + 0.6, 1.5 + 3.5 * smooth(k(u, 0.4, 1))); o.fov = 50; } },
        // 12 the cloud over the boss: the zoom out as it comes up
        { at: 14.3 + SH, len: 1.7, cut: 1, pose: (u, t, o) => { const e = smooth(u); o.pos.set(-H * (1.6 + 0.65 * e), H * (0.2 + 0.18 * e), -D + H * (1.1 + 0.55 * e)); o.look.set(0, H * (0.75 + 0.35 * e), -D * 0.95); o.fov = 56 + 2 * u; } },
        // 13 the caster in front, pleased; the cloud behind it
        { at: 16.0 + SH, len: 1.4, cut: 1, pose: (u, t, o) => { o.pos.set(0.9, 1.6, 2.6 + 0.25 * u); o.look.set(0.5, 6.5, -6); o.fov = 60; } },
        // 14 (new) the reverse: the caster in front, still pleased; behind it the bots pick themselves up, dizzy, and dust off
        { at: 17.4 + SH, len: END - 17.4 - SH, cut: 1, pose: (u, t, o) => { o.pos.set(3.2, cy + 1.9, -3.2 - 0.3 * u); o.look.set(-2.4, cy + 0.9, 8); o.fov = 46; } },
      ]);

      const arcs = Array.from({ length: 4 }, () => ({ t: -9, a: new V(), b: new V(), c: new V() })); let arcAt = -9, arcI = 0;
      const sqP = [new V(), new V(), new V()], brokeAt = [0, 0], LANDS = [new V(0.2, 0, 8.5), new V(4.0, 0, 9.7), new V(-3.5, 0, 10.0)]; let frontAt = 0;
      let lastRing = -1, landed = false, det = false, fired = false, called = false, ti = 0, charge = null, groundF = null, shieldsUp = false;
      function update(t, dt, R, S2) {
        const shot = S.cam.index();
        globeU.uT.value = t; craterU.uT.value = t; cloudU.uT.value = t;
        // ---------- orbit ----------
        const inSpace = (t >= 1.5 && t < 6.6) || (t >= 7.6 && t < 8.4);
        world.visible = inSpace; sat.visible = inSpace && t >= 2.4;
        // the world turns until the raid's point sits under the satellite
        globe.rotation.y = -0.3 * (1 - smooth(k(t, 1.5, 4.6)));
        hotNow.copy(HOT_DIR).applyAxisAngle(UP, globe.rotation.y).multiplyScalar(RG).add(GLOBE);
        globeU.uCrack.value = k(t, 7.9, 8.05);
        globeU.uLock.value = ease(k(t, 4.8, 7.0)); globeU.uHitT.value = Math.max(0, t - 7.9);
        globeU.uDig.value.copy(UP).multiplyScalar(0.75).addScaledVector(SIDE_S, -0.6).addScaledVector(HOT_DIR, -0.25).applyAxisAngle(UP, Math.sin(t * 0.25) * 0.35).normalize();
        hudRings.forEach((L, i) => { L.rotation.y = t * 0.06 * (i % 2 ? -1 : 1) * (1 + i * 0.4); });
        // the satellite swings in from the side and turns its barrel down
        const sw = smooth(k(t, 2.4, 4.8));
        sat.position.lerpVectors(SAT0, SAT, sw);
        if (t > 7.85) sat.position.addScaledVector(AX, -0.7 * Math.exp(-(t - 7.85) * 5) * k(t, 7.85, 7.9));
        v1.copy(SAT0).addScaledVector(SIDE_S, 40).lerp(P_HOT, smooth(k(t, 3.0, 4.9)));
        sat.lookAt(v1);
        sat.updateMatrixWorld(); muzzle.copy(MUZZLE).applyMatrix4(sat.matrixWorld);
        rimU.uPlanetV.value.subVectors(GLOBE, sat.position).normalize().transformDirection(ctx.camera.matrixWorldInverse);
        // the rings light one after another, then pulse down the barrel to the shot
        const fire = t >= 7.85;
        rings.forEach((r, i) => {
          // a ring lights with a pop (a bright step, settling), then they all climb with the charge
          const L = 5.2 + i * 0.3, on = smooth(k(t, L, L + 0.1)), pop = on * Math.exp(-Math.max(0, t - L - 0.1) * 7) * 0.9;
          const pulse = 0.5 + 0.5 * Math.sin(t * 12 - i * 1.3);
          const lv = fire ? 1.3 - 0.8 * k(t, 7.9, 8.4) : on * (0.6 + 0.45 * k(t, L, 7.6) + pop + 0.25 * pulse * k(t, 7.0, 7.6));
          // the heat front runs up the barrel from 6.0: a ring it has passed turns from cyan to hot red
          const zr = 3.0 + i * 1.45 - 6.6, hr = fire ? 1 : smooth((heatU.uFront.value - zr + 0.6) / 1.2) * (t > 6.0 ? 1 : 0);
          // cyan fades out, then red-orange glows in: never a pink mix of the two
          const cA = Math.max(0, 1 - 2 * hr), cB = Math.max(0, 2 * hr - 1);
          r.material.color.setRGB(0.005 * cA + (0.04 + 0.95 * lv) * cB, (0.03 + 1.25 * lv) * cA + (0.005 + 0.17 * lv) * cB, (0.045 + 1.75 * lv) * cA);
        });
        heatU.uK.value = k(t, 5.0, 5.4) * (1 - k(t, 8.3, 9.0)); heatU.uFront.value = -5 + 10 * k(t, 5.2, 7.6);
        { const m = k(t, 5.4, 7.6) * (1 - k(t, 8.0, 8.6)); muzzleMat.emissive.setRGB(1.0 * m, 0.42 * m * m, 0.12 * m * m * m); muzzleMat.emissiveIntensity = 1.6 * m; }
        orb.visible = sat.visible && t > 5.0 && t < 7.9;
        if (orb.visible) { const c2 = ease(k(t, 5.0, 7.6)); orb.position.copy(muzzle); orb.scale.setScalar(0.12 + 0.6 * c2 + 0.06 * Math.sin(t * 9) * c2); orbU.uK.value = (0.6 + 0.6 * c2) * smooth(k(t, 5.0, 5.3)); }
        // energy gathers into the muzzle
        const ch = k(t, 5.0, 7.6) * (fire ? 0 : 1);
        if (sat.visible && t > 5.0 && t < 7.85) {
          if (!charge) { charge = kit.flare(muzzle, RED, 0.5, 1, 1); charge.hold = true; }
          charge.m.visible = true; charge.m.position.copy(muzzle); charge.m.scale.setScalar(0.3 + 1.4 * ease(ch) + 0.1 * Math.sin(t * 9) * ch); charge.m.material.opacity = smooth(k(t, 5.0, 5.3)) * (0.5 + 0.5 * ch);
          if (dt > 0) {
            for (let i = 0; i < 2; i++) { v2.randomDirection().multiplyScalar(1.2 + Math.random() * 1.4); v1.copy(muzzle).add(v2); kit.spawn('glow', v1, v2.multiplyScalar(-1.9), Math.random() < 0.35 ? HOT : RED, 0.06 + Math.random() * 0.05, 0.5, { a: 0.5 + 0.4 * ch, fadeIn: 0.15 }); }
            // arcs: a new one every 0.1 s, each fading in and out over 0.25 s (one drawn new every frame crackled like a strobe)
            if (t - arcAt >= 0.1) { arcAt = t; const A = arcs[arcI = (arcI + 1) % arcs.length]; A.t = t; A.a.copy(v2.randomDirection().multiplyScalar(1.4)); A.c.copy(v2.randomDirection().multiplyScalar(0.3)); A.b.lerpVectors(A.a, A.c, 0.5).add(v2.randomDirection().multiplyScalar(0.35)); }
          }
          for (const A of arcs) { const au = (t - A.t) / 0.25; if (au < 0 || au >= 1) continue; const al = Math.sin(au * Math.PI) * (0.4 + 0.5 * ch);
            v1.copy(muzzle).add(A.a); v4.copy(muzzle).add(A.b); v3.copy(muzzle).add(A.c); kit.seg(v1, v4, 0.04, '#ff8a90', al); kit.seg(v4, v3, 0.04, '#ff8a90', al); }
        } else if (charge) charge.m.visible = false;
        // the shot in orbit: the beam runs from the muzzle down to the world
        if (fire && !fired) { fired = true; S.flash(RED, 0.45); S.shake(0.5); if (charge) { charge.hold = false; charge.m.visible = false; } kit.flare(muzzle, RED, 1.4, 0.25, 0.8); }
        const sb = inSpace && fire ? 1 : 0;
        v2.lerpVectors(muzzle, hotNow, ease(k(t, 7.85, 8.1)));
        setBeam(spaceCore, muzzle, v2, 0.28, sb * 1.0, t); setBeam(spaceHalo, muzzle, v2, 0.85, sb * 0.8, t);
        if (sb && dt > 0 && t > 8.1) for (let i = 0; i < 3; i++) kit.spawn('glow', hotNow, v1.randomDirection().multiplyScalar(5).addScaledVector(HOT_DIR, 3), Math.random() < 0.3 ? HOT : RED, 0.25, 0.35, { drag: 1 });

        // ---------- the raid: the sky goes dark red, the targeting line, the beam ----------
        const dark = k(t, 6.2, 7.0) * (1 - k(t, 12.5, 15.0));
        // (round 10, Gid: "the laser stops once the dome is there and growing"): the beam, its sparks and its pool fade out
        // over 0.3 s, eased, as the dome starts; the dome then grows on its own
        const beamOff = 1 - smooth(k(S2, DOME0 + 0.05, DOME0 + 0.35));
        const burn = k(t, 8.4, 8.6) * (1 - k(t, DET - 0.05, DET + 0.1)) * beamOff;
        kit.sky.k = dark; kit.sky.top.set('#040103'); kit.sky.horizon.set('#1a0608'); kit.sky.cloud = 0.8; kit.sky.cloudC.set('#140608');
        kit.sky.glow.set(t < DET ? RED : FIRE).multiplyScalar(0.1 + 0.3 * burn + (t > DET ? 0.2 * (1 - k(t, DET, 14)) : 0)); kit.sky.glowW = 0.1;
        kit.sky.glowDir.set(0, 1, 0);
        if (t > DET) kit.sky.glowDir.copy(cloudTop).sub(camPos).normalize();
        S.light(t < DET ? RED : FIRE, 0.88 * burn + 0.5 * (t > DET ? 1 - k(t, DET, 13.5) : 0), 1 - 0.45 * dark + 0.9 * burn + (t > DET && t < DET + 0.8 ? 0.5 * (1 - k(t, DET, DET + 0.8)) : 0));
        if (S.grade) {
          const G = S.grade;
          G.uDark.value = 0.3 * dark;
          G.uTint.value.set(t < DET ? '#ff5a64' : '#ffa060'); G.uTintK.value = 0.12 * burn + (t > DET ? 0.1 * (1 - k(t, DET, 14)) : 0);
          G.uVig.value = 0.4 + 0.3 * dark;
        }
        if (ctx.scene.background && ctx.scene.background.isColor) ctx.scene.background.lerp(S.col.setRGB(0.012, 0.003, 0.005), 0.08 * dark);
        // the targeting line: thin and red, straight down onto the boss
        if (t > 6.6 && t < 8.4 && !inSpace) { const a = (0.5 + 0.5 * Math.sin(t * 12)) * smooth(k(t, 6.6, 6.8)); v1.copy(F.core).setY(F.core.y + 120); const lin = smooth(k(t, 6.6, 6.8)); kit.seg(v1, F.core, 0.3, RED, (0.6 + 0.4 * a) * lin); kit.seg(v1, F.core, 0.08, HOT, 0.95 * lin); }
        // the beam in the sky: from far overhead, the front reaching the ground at LAND
        hitNow.copy(HIT); hitNow.y -= 1.6 * ease(k(t, LAND, LAND + 0.3)) * (1 - k(t, DET, DET + 0.4));
        // (round 10, Gid: "passing through the boss and being visible on the ground as well"): down through it to the floor
        const top = v3.copy(IMPACT).setY(320);
        v2.copy(IMPACT).setY(lerp(320, 0, easeIn(k(t, 8.4, LAND))));
        const rk = t < DET ? 1 : 1 - k(t, DET - 0.02, DET + 0.12);
        setBeam(skyCore, v2, top, H * 0.05 * rk, (inSpace || t < 8.4) ? 0 : burn, t);
        setBeam(skyHalo, v2, top, H * 0.32 * rk, (inSpace || t < 8.4) ? 0 : burn * 0.9, t);
        if (!landed && t >= LAND) {
          landed = true; S.flash(RED, 0.5); S.shake(1.0);
          kit.ring(v1.copy(IMPACT).setY(0.3), F.up, HOT, 0.5, H * 1.6, 0.6, 0.06); kit.ring(v1, F.up, RED, 0.5, H * 2.6, 1.0, 0.1);
          groundF = kit.flare(v1.copy(IMPACT).setY(1), RED, H * 0.4, 1, 0.8); groundF.hold = true;
        }
        if (groundF) { groundF.m.position.copy(IMPACT).setY(1); groundF.m.visible = burn > 0.02; groundF.m.scale.setScalar(H * (0.45 + 0.08 * Math.sin(t * 9))); groundF.m.material.opacity = 0.7 * burn; }
        craterU.uK.value = k(t, LAND, LAND + 0.4) * (1 - 0.6 * k(t, 12, 15));
        bpool.position.copy(IMPACT).setY(0.08); bpool.scale.setScalar(H * 1.1); poolU.uK.value = 0.8 * burn; poolU.uT.value = t;
        // the landing: a shock ring runs out along the floor every 0.3 s, sparks spray low, smoke starts to rise round the base
        if (burn > 0.1 && Math.floor(t / 0.3) !== lastRing) { lastRing = Math.floor(t / 0.3); kit.ring(v1.copy(IMPACT).setY(0.15), F.up, RED, 0.8, H * (1.3 + 0.3 * Math.random()), 0.5, 0.05, 0.08); }
        if (burn > 0.1 && dt > 0) {
          for (let i = 0; i < 10; i++) { v2.randomDirection(); v2.y = Math.abs(v2.y) * 1.4 + 0.5; kit.line(v1.copy(IMPACT).setY(0.4), v2.multiplyScalar(10 + Math.random() * 16), Math.random() < 0.5 ? HOT : '#ffb070', 0.06, 0.05, 0.7, { a: 0.95, grav: 22 }); }
          for (let i = 0; i < 8; i++) { v2.randomDirection(); v2.y = Math.abs(v2.y) * 0.35 + 0.05; kit.line(v1.copy(IMPACT).setY(0.3), v2.multiplyScalar(18 + Math.random() * 18), Math.random() < 0.5 ? HOT : '#ff7a4a', 0.07, 0.05, 0.4, { a: 0.95, grav: 10 }); }
          for (let i = 0; i < 2; i++) { const a2 = Math.random() * 6.28, rr = H * (0.3 + Math.random() * 0.6); v1.set(IMPACT.x + Math.cos(a2) * rr, 0.6, IMPACT.z + Math.sin(a2) * rr); kit.spawn('dust', v1, v2.set(2.5 + Math.random() * 2, 0.8 + Math.random(), 0.8), '#241a1c', 2.5 + Math.random() * 2.5, 3.4, { drag: 0.2, grow: 2.4, a: 0.42 }); }
          for (let i = 0; i < 2; i++) { const a2 = Math.random() * 6.28, rr = H * (0.25 + Math.random() * 0.35); v1.set(IMPACT.x + Math.cos(a2) * rr, 0.4, IMPACT.z + Math.sin(a2) * rr); kit.spawn('dust', v1, v2.set((Math.random() - 0.5) * 1.5, 2.5 + Math.random() * 2, (Math.random() - 0.5) * 1.5), Math.random() < 0.5 ? '#1e1416' : '#2c1c1c', 1.6 + Math.random() * 1.6, 2.6, { drag: 0.4, grow: 2.2, a: 0.5 }); }
          for (let i = 0; i < 6; i++) { v2.randomDirection(); v2.y = Math.abs(v2.y) * 1.3 + 0.3; kit.line(v1.copy(IMPACT).setY(0.5), v2.multiplyScalar(10 + Math.random() * 12), Math.random() < 0.4 ? HOT : RED, 0.08, 0.06, 0.55, { a: 0.9, grav: 14 }); }
          if (Math.random() < 0.5) { v2.randomDirection(); v2.y = Math.abs(v2.y) * 0.3; kit.spawn('dust', v1.copy(IMPACT).setY(0.6), v2.multiplyScalar(7), '#2a1416', 1.5 + Math.random() * 1.5, 1.6, { drag: 1.2, grow: 2, a: 0.5 }); }
        }
        while (ti < TICKS.length && t >= TICKS[ti]) { ti++; S.shake(0.35); }
        S.shake(burn * 0.3);

        // ---------- the detonation and the cloud ----------
        if (!det && t >= DET) {
          det = true;
          if (groundF) { groundF.hold = false; groundF.m.visible = false; }
          S.flash(EMBER, 0.35); S.shake(1.4);
          kit.ring(v1.copy(CLOUD).setY(0.4), F.up, HOT, 1, H * 2.8, 1.0, 0.05); kit.ring(v1, F.up, FIRE, 1, H * 4.4, 1.6, 0.09);
          for (let i = 0; i < 220; i++) { v2.randomDirection(); v2.y = Math.abs(v2.y) * 1.2 + 0.2; v2.multiplyScalar(10 + Math.random() * 24); kit.spawn('glow', v1.copy(CLOUD).setY(1.5), v2, Math.random() < 0.3 ? HOT : FIRE, 0.25 + Math.random() * 0.4, 1.0 + Math.random(), { drag: 1.1, grav: 7, fadeIn: 0.1 }); }
          for (let i = 0; i < 50; i++) { v2.randomDirection(); v2.y = Math.abs(v2.y) + 0.6; v2.multiplyScalar(8 + Math.random() * 14); kit.rock(v1.copy(CLOUD).setY(1.5), v2, 0.25 + Math.random() * 0.6, 3, 0.6, 16); }
          for (let i = 0; i < 44; i++) { v2.randomDirection(); v2.y = Math.abs(v2.y) * 0.25; v2.multiplyScalar(9 + Math.random() * 7); kit.spawn('dust', v1.copy(CLOUD).setY(1).addScaledVector(v2, 0.15), v2, Math.random() < 0.5 ? '#2a1c16' : '#3a261c', 3 + Math.random() * 3, 3.4, { drag: 1.0, grow: 2.2, a: 0.6 }); }
          if (boss && boss.react) boss.react('break', 1800);
        }
        cloud.visible = t >= DET;
        if (cloud.visible) {
          const u = k(t, DET, 13.6), e = ease(u), e2 = ease(k(t, DET, DET + 2.2));
          cloudU.uHeat.value = 1.25 - 0.8 * e - 0.15 * k(t, 13.6, 15);
          const capY = H * (0.3 + 1.45 * e), capR = H * (0.3 + 0.22 * ease(k(t, DET, DET + 0.5)) + 0.3 * e);
          setPuffs(t, e, e2, capY, capR * 0.78);
          setSprites(t, e, e2, capY, capR, cloudU.uHeat.value);
          { const sT = Math.max(0.1, capY - capR * 0.45), sR = H * (0.09 + 0.03 * e); fcore.position.set(0, sT * 0.5, 0); fcore.scale.set(sR * 0.75, sT * 0.52, sR * 0.75); coreU.uK.value = 0.95 - 0.35 * e;
            capGlow.position.set(0, capY - capR * 0.32, 0); capGlow.scale.set(capR * 0.8, capR * 0.32, capR * 0.8); capU.uK.value = 0.85 - 0.3 * e; }
          cloudTop.copy(CLOUD).setY(capY);
          if (dt > 0 && Math.random() < 0.9) { v1.copy(CLOUD).add(v2.set((Math.random() - 0.5) * capR * 1.6, capY - capR * 0.5, (Math.random() - 0.5) * capR * 1.6)); kit.spawn('glow', v1, v2.set((Math.random() - 0.5) * 3, 1 + Math.random() * 3, (Math.random() - 0.5) * 3), Math.random() < 0.5 ? EMBER : FIRE, 0.1, 1.6, { a: 0.85 }); }
          if (dt > 0 && Math.random() < 0.7) { v1.copy(CLOUD).add(v2.set((Math.random() - 0.5) * H * 0.4, H * 0.1, (Math.random() - 0.5) * H * 0.4)); kit.spawn('glow', v1, v2.set((Math.random() - 0.5) * 8, 3 + Math.random() * 6, (Math.random() - 0.5) * 8), Math.random() < 0.4 ? HOT : EMBER, 0.12, 1.2, { a: 0.9, grav: 4 }); }
        } else cloudTop.copy(CLOUD).setY(H * 1.6);
        if (dt > 0 && t > DET + 0.5 && t < 13 && Math.random() < 0.5) { v1.set(CLOUD.x + (Math.random() - 0.5) * 36, 24 + Math.random() * 6, CLOUD.z + (Math.random() - 0.5) * 20); kit.rock(v1, v2.set(0, -10, 0), 0.15 + Math.random() * 0.3, 3, 0.6, 18); }

        // ---------- the caster: on its mark, calls it down, faces us when the camera is on it ----------
        if (cg) {
          cg.position.copy(C); cg.position.y += Math.sin(R * 1.4) * 0.05 - liftC;
          // facing us in its own shots; unbothered by the blast that throws the others; pleased at the end (as in Doom)
          const toUs = R < 1.5 || (R >= HOLD0 && R < HOLD0 + HOLD) || R >= 16.0 + SH, pr = ease(k(R, 16.1 + SH, 16.6 + SH));
          if (toUs) { S.face(cg, camPos); cg.rotation.x = R < 1.5 ? -0.35 * k(R, 0.3, 1.0) : -0.12 * pr; }
          else S.face(cg, F.core);
          cg.position.y += 0.3 * pr + Math.sin(R * 2.2) * 0.05 * pr; if (cgS) cg.scale.copy(cgS).multiplyScalar(1 + 0.07 * pr);
          if (caster.place) caster.place(cg.position);
          if (cbot) S.faceOf(cbot, R >= 16.0 + SH ? 'content' : 'smug');
          if (!called && t > 0.5) {
            called = true;
            v1.copy(C).setY(0.08); kit.ring(v1, F.up, RED, 0.3, 2.6, 1.0, 0.12); kit.ring(v1, F.up, CODE, 0.2, 1.6, 0.7, 0.2);
            for (let i = 0; i < 18; i++) kit.spawn('glow', S.at(C, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, 0.1, v2), v3.set(0, 0.8 + Math.random() * 1.0, 0), Math.random() < 0.5 ? RED : CODE, 0.14, 1.6, { glyph: 1 + (i % 2), drag: 0.2, fadeIn: 0.3, a: 0.85 });
          }
          // a thread of light from the caster straight up: the order going out to orbit
          if (t > 0.5 && t < 1.5) { S.at(C, 0, 0, 0.4, v1); v2.copy(v1).setY(v1.y + 40 * ease(k(t, 0.5, 1.0))); kit.seg(v1, v2, 0.1, CODE, 1 - k(t, 1.1, 1.5)); kit.seg(v1, v2, 0.035, HOT, 1.2 * (1 - k(t, 1.1, 1.5))); }
        }
        // ---------- the squad: on their marks, look up at the line, worried at us, shields up as it lands, braced against
        // the blast and thrown back (shields and all), then up again, dizzy ----------
        const hud = k(t, 6.7, 7.5);
        allies.forEach((a, i) => {
          if (i > 2 || !a.group) return;
          const g = a.group, bl = BLOW[i], gu = GETUP[i];
          // its mark (the body's centre), crouched under the shield once it is up
          v3.copy(AM[i]); v3.y -= 0.25 * k(t, LAND, LAND + 0.3);
          v3.lerp(v1.copy(DOMES[DOME_OF[i]]).setY(v3.y), 0.25 * ease(hud));
          v3.y += Math.sin(R * 15 + i) * 0.03 * burn;
          let face = t < 6.7 ? 'confused' : 'scared', rx = 0, rz = 0, look = F.core, turn = 1;
          if (R >= HOLD0 && R < HOLD0 + HOLD) {
            // at each other, then a snap round to look straight at us (as in Doom), a small tremble
            face = 'worried';
            if (R < 8.4) look = i === 0 ? AM[1] : AM[0]; else { look = v1.set(camPos.x, cy, camPos.z); turn = ease(k(R, 8.4, 8.62)); }
            rz = Math.sin(R * 9 + i) * 0.04 * k(R, 8.6, 8.8); rx = R > 8.6 ? -0.12 : 0;
          } else if (R < 12.95 + SH) rx = t < LAND ? -0.3 * hud : 0.15 * k(t, LAND, LAND + 0.3);
          else if (R < bl) {
            // braced: down low, leaning into it; the front shoves them back a step
            v3.y -= 0.3 * ease(k(R, 12.95 + SH, 13.15 + SH)); rx = 0.32 * ease(k(R, 12.95 + SH, 13.15 + SH)); rz = Math.sin(R * 14 + i) * 0.03;
            awayOf(i, v2); v3.addScaledVector(v2, 0.5 * ease(k(R, FRONT, FRONT + 0.2)));
          }
          let land = 0;
          if (R >= bl) {
            // thrown: up and back away from the blast in an arc, flipping over once, then down on its side
            // to fixed spots, so that in the last shot they stand apart and clear of the caster
            const u = k(R, bl, bl + 0.8), eu = ease(u);
            v3.x = lerp(v3.x, LANDS[i].x, eu); v3.z = lerp(v3.z, LANDS[i].z, eu); v3.y = lerp(v3.y, 0.95, smooth(u)) + Math.sin(u * Math.PI) * 2.6;
            rx = -u * Math.PI * 1.9; face = 'scared';
            if (R >= bl + 0.8) { const L = R - bl - 0.8; land = 1; rx = 0; rz = (i % 2 ? 1 : -1) * 1.35; v3.y += Math.abs(Math.sin(L * 7)) * 0.45 * Math.exp(-L * 4); face = ['dizzyX', 'dizzySpiral', 'dizzyMix'][i]; }
            if (R >= gu) {
              // up again: righted over 0.6 s, a wobble, then a shake to dust itself off
              const ug = ease(k(R, gu, gu + 0.6)), w = R - gu;
              rz *= 1 - ug; v3.y = lerp(v3.y, cy, ug);
              rz += Math.sin(w * 5) * 0.12 * Math.exp(-w * 0.8) * ug;
              look = v1.set(camPos.x, cy, camPos.z); turn = ug;
              const dk = k(R, gu + 0.8, gu + 0.9) * (1 - k(R, gu + 1.3, gu + 1.4));
              if (dk > 0 && dt > 0 && Math.random() < 0.6) { tq.copy(v3).add(v2.randomDirection().multiplyScalar(0.7)); v2.set(0, -0.6, 0).addScaledVector(v4.randomDirection(), 0.8); kit.spawn('dust', tq, v2, '#4a3a34', 0.35 + Math.random() * 0.3, 0.9, { a: 0.5, fadeIn: 0.15, grav: 1.2 }); }
            }
          }
          S.face(g, look, turn);
          g.rotation.x = rx; g.rotation.z = rz;
          if (R >= gu + 0.8) g.rotation.y += Math.sin((R - gu) * 15) * 0.12 * k(R, gu + 0.8, gu + 0.9) * (1 - k(R, gu + 1.3, gu + 1.4));
          // little stars circling its head while it is dizzy
          if (land && dt > 0) for (let j = 0; j < 3; j++) { const sa = R * 4 + j * 2.09 + i; v4.copy(v3).add(v2.set(Math.cos(sa) * 0.9, 1.25 + 0.1 * Math.sin(sa * 2), Math.sin(sa) * 0.9)); kit.spawn('glow', v4, v2.set(0, 0, 0), j % 2 ? '#ffe27a' : '#fff3b0', 0.22, 0.05, { glyph: 13, a: 0.95 }); }
          // put it so that its body's centre is at v3, whatever its rotation (as in Doom)
          g.updateMatrix(); v4.copy(bodyC[i].local).applyQuaternion(g.quaternion).multiply(g.scale);
          g.position.copy(v3).sub(v4); a.place(g.position);
          const b = S.botOf(a); if (b) S.faceOf(b, face);
          sqP[i].copy(v3);
        });
        if (!shieldsUp && t > LAND) { shieldsUp = true; DOMES.forEach(c => kit.ring(v1.copy(c).setY(0.1), F.up, SHIELD, 0.5, 4, 0.6, 0.15, 0.08)); }
        DOMES.forEach((c, j) => {
          // the shield holds the front (a hard flash as it hits), then goes with its bots and breaks up
          const bl = Math.min(...allies.slice(0, 3).map((x, i) => DOME_OF[i] === j ? BLOW[i] : 99));
          const up = smooth(k(t, LAND + j * 0.1, LAND + 0.3 + j * 0.1)) * (bl < 99 ? 1 - smooth(k(R, bl + 0.1, bl + 0.4)) : 1 - k(R, 13.5 + SH, 13.9 + SH));
          const hit = (t > DET ? Math.max(0, 1 - (t - DET) / 0.7) : 0) + burn * 0.25 + 0.9 * Math.sin(k(R, FRONT, FRONT + 0.35) * Math.PI);
          v1.copy(c).setY(0.05); if (bl < 99 && R > bl) { awayOf(DOME_OF.indexOf(j), v2); v1.addScaledVector(v2, 3 * ease(k(R, bl, bl + 0.4))); }
          kit.dome(j, v1, DOME_R[j] * (1 + 0.15 * k(R, bl + 0.1, bl + 0.4)), SHIELD, up * (0.8 + 0.2 * Math.sin(t * 5 + j)) * (1 - 0.2 * Math.min(1, hit)), Math.min(1, hit));
          if (bl < 99 && !brokeAt[j] && R >= bl + 0.1) { brokeAt[j] = 1; kit.ring(v1.setY(1.2), null, SHIELD, DOME_R[j] * 0.8, DOME_R[j] * 1.8, 0.4, 0.06, 0.06); for (let q = 0; q < 24; q++) kit.spawn('glow', v4.copy(v1).add(v2.randomDirection().multiplyScalar(DOME_R[j] * 0.8)).setY(0.5 + Math.random() * DOME_R[j] * 0.7), v2.multiplyScalar(2), SHIELD, 0.12, 0.6, { drag: 1.5, fadeIn: 0.06 }); }
        });
        // the blast front: a ring of fire and dust running out along the floor past the squad
        if (R >= 12.95 + SH && !frontAt) { frontAt = 1; kit.ring(v1.copy(IMPACT).setY(0.2), F.up, FIRE, 2, 34, 1.0, 0.07, 0.08); kit.ring(v1, F.up, HOT, 2, 30, 0.9, 0.04, 0.08); }
        if (R >= 12.95 + SH && R < 13.9 + SH && dt > 0) {
          const rr = 2 + 32 * (1 - Math.pow(1 - k(R, 12.95 + SH, 13.95 + SH), 3));
          for (let q = 0; q < 4; q++) { const ang = Math.PI / 2 + (Math.random() - 0.5) * 1.6; v1.set(IMPACT.x + Math.cos(ang) * rr, 0.4 + Math.random() * 1.6, IMPACT.z + Math.sin(ang) * rr); v2.set(Math.cos(ang), 0.15, Math.sin(ang)).multiplyScalar(9 + Math.random() * 6);
            if (q % 2) kit.spawn('dust', v1, v2, Math.random() < 0.5 ? '#3a2418' : '#4a2c1a', 1.2 + Math.random() * 1.4, 1.1, { drag: 1.2, grow: 1.6, a: 0.55, fadeIn: 0.12 });
            else kit.line(v1, v2.multiplyScalar(1.6), Math.random() < 0.4 ? HOT : FIRE, 0.12, 0.05, 0.5, { a: 0.7, fadeIn: 0.1 }); }
          if (R > FRONT && R < FRONT + 0.4) S.shake(0.9);
        }
        // ---------- the boss: on its mark, looks up at the line, pinned by the beam, thrown by the blast ----------
        if (bg) {
          const look = k(t, 6.8, 7.5), pin = t >= LAND && t < DET ? 1 : 0, blown = t >= DET ? 1 : 0;
          const list = [];
          // Gid 2 Dec: idle while the strike lines up, then its usual hit reel once the beam lands (no brace here)
          if (pin) list.push(['reel', Math.min(1, k(t, LAND, LAND + 0.15)) * (0.85 + 0.15 * Math.sin(S2 * 2 * Math.PI * 2.5))]);
          if (blown) list.push(['reel', (1 - 0.4 * k(t, 12, 15))]);
          if (list.length && boss.pose) boss.pose(list);

          bg.position.copy(bossP);
          if (!measured) { measured = true; const bb = new THREE.Box3().setFromObject(bg), bc = bb.getCenter(new V());
            if (!bb.isEmpty() && isFinite(bc.x)) { IMPACT.set(bc.x, 0, bc.z); CLOUD.copy(IMPACT); HIT.set(bc.x, bb.max.y * 0.86, bc.z); cloud.position.copy(CLOUD); crater.position.copy(IMPACT).setY(0.06); floorU.uGP.value.set(bc.x, bc.z); } }
          bg.position.y -= 1.6 * ease(k(t, LAND, LAND + 0.3)) * (1 - k(t, DET, DET + 0.4)) + 2.2 * ease(k(t, DET, DET + 0.4)) * (1 - 0.7 * k(t, 11.5, 14));
          bg.position.addScaledVector(F.dir, 2.2 * ease(k(t, DET, DET + 0.5)) * (1 - 0.4 * k(t, 12, 15)));
          if (bossR) { bg.rotation.copy(bossR); bg.rotation.y = yaw0; bg.rotation.x += 0.18 * pin + 0.28 * blown * (1 - 0.5 * k(t, 12, 15)) + Math.sin(t * 16) * 0.025 * pin; }
        }
        S.dip = 0;
        for (const [c0, dk] of [[1.5, 0.45], [3.0, 0.5], [9.2, 0.5], [10.8, 0.4], [12.95 + SH, 0.4], [16.0 + SH, 0.55], [17.4 + SH, 0.4]]) if (R >= c0 && R < c0 + 0.3) S.dip = Math.max(S.dip, dk * (1 - smooth(k(R, c0, c0 + 0.3))));
        floorU.uC.value.set('#1f8a4c').lerp(S.col.set(t < DET ? '#8a1f2c' : '#8a4a1f'), dark);
        // a pool of light on the floor round the impact: red under the beam, orange after the blast, falling off smoothly
        floorU.uGlow.value.set(t < DET ? '#ff2a20' : '#ff6a18').multiplyScalar(0.45 * burn + (t >= DET ? 0.55 * (1 - k(t, DET, 14)) : 0));
        // the energy dome
        // (round 10, Gid: "the dome of red laser light then slowly grows from a small dome to a big dome then the explosion"):
        // it rises from the beam's foot as the beam goes out, stays small, then picks up speed over 2.8 s (Gid: "small first
        // picking up speed growing in size"), fastest as it reaches full size, and swells and fades as it goes up
        { const dg = Math.pow(k(S2, DOME0, DOME1), 2.2), on2 = smooth(k(S2, DOME0, DOME0 + 0.4)) * (1 - smooth(k(S2, DOME1 + 0.05, DOME1 + 0.45)));
          dome.visible = on2 > 0.01; dome.position.copy(IMPACT); dome.scale.setScalar(H * (0.22 + 1.08 * dg + 0.35 * ease(k(S2, DOME1, DOME1 + 0.45))));
          domeU.uK.value = on2 * 0.9; domeU.uT.value = S2; }
      }
      // ---------- HUD callouts (Art's board): thin red-framed panels, small mono text, anchored to what they name ----------
      const where = { wb: 'WORLD BOSS', sb: 'SUPERBOSS', rush: 'BOSS RUSH' }[ctx.mode] || 'TARGET';
      const hudEl = ctx.host ? document.createElement('div') : null, panels = {};
      if (hudEl) {
        hudEl.className = 'cine-hud'; hudEl.setAttribute('aria-hidden', 'true');
        hudEl.innerHTML = `<style>
          .cine-hud { position: absolute; inset: 0; pointer-events: none; z-index: 90; font-family: ui-monospace, 'JetBrains Mono', Menlo, Consolas, monospace; }
          .cine-hud .p { position: absolute; padding: 10px 18px 12px; border: 1px solid rgba(255, 64, 84, .9); background: rgba(14, 2, 6, .62); color: #ffe9ec; opacity: 0; white-space: nowrap; }
          .cine-hud .p::before, .cine-hud .p::after { content: ''; position: absolute; width: 8px; height: 8px; border: 2px solid #ff4054; }
          .cine-hud .p::before { left: -4px; top: -4px; border-right: 0; border-bottom: 0; } .cine-hud .p::after { right: -4px; bottom: -4px; border-left: 0; border-top: 0; }
          .cine-hud b { display: block; font-size: 34px; font-weight: 700; letter-spacing: .22em; text-shadow: 0 0 6px rgba(255, 50, 70, .6); }
          .cine-hud small { display: block; margin-top: 6px; font-size: 15px; letter-spacing: .16em; color: #ff8d99; }
          .cine-hud .bar { margin-top: 8px; height: 9px; width: 280px; background: repeating-linear-gradient(90deg, rgba(255, 64, 84, .25) 0 6px, transparent 6px 9px); }
          .cine-hud .ret { position: absolute; width: 150px; height: 150px; margin: -75px 0 0 -75px; border: 1.5px solid rgba(255, 64, 84, .9); border-radius: 50%; opacity: 0; box-shadow: 0 0 0 26px rgba(255, 64, 84, .05) inset; }
          .cine-hud .ret::before { content: ''; position: absolute; left: -22px; right: -22px; top: 50%; height: 1px; background: linear-gradient(90deg, #ff4054 0 18px, transparent 18px calc(100% - 18px), #ff4054 calc(100% - 18px)); }
          .cine-hud .ret::after { content: ''; position: absolute; top: -22px; bottom: -22px; left: 50%; width: 1px; background: linear-gradient(180deg, #ff4054 0 18px, transparent 18px calc(100% - 18px), #ff4054 calc(100% - 18px)); }
          .cine-hud .p.d { padding: 8px 14px 10px; } .cine-hud .p.d b { font-size: 18px; letter-spacing: .2em; } .cine-hud .p.d small { font-size: 12.5px; margin-top: 4px; color: #ffb3bb; }
          .cine-hud .bar i { display: block; height: 100%; width: 0; background: repeating-linear-gradient(90deg, #ff4054 0 6px, transparent 6px 9px); }
        </style>
        <div class="ret" data-k="ret"></div>
        <div class="p" data-k="lock"><b>TARGET LOCK</b><small>${where} · SAT-07 ORBITAL STRIKE</small></div>
        <div class="p" data-k="fire"><b>FIRING</b><div class="bar"><i></i></div></div>
        <div class="p" data-k="impact"><b>IMPACT</b><small>GROUND ZERO CONFIRMED</small></div>
        <div class="p" data-k="sync"><b>SQUAD SYNC</b><small>SHIELDS ONLINE</small></div>
        <div class="p d" data-k="dataL"><b>ORBITAL GRID</b><small>SAT-07 · ALT 412 KM</small><small>INCL 51.6° · 7.66 KM/S</small><small>UPLINK <span data-v="up">0</span>%</small></div>
        <div class="p d" data-k="dataR"><b>TARGET</b><small>${where}</small><small>LAT 28.1 N · LON 76.4 W</small><small>LOCK <span data-v="lk">0</span>%</small></div>`;
        ctx.host.appendChild(hudEl);
        hudEl.querySelectorAll('[data-k]').forEach(e => { panels[e.dataset.k] = e; });
      }
      const pv = new V();
      function place(k, alpha, x, y) { const e = panels[k]; if (!e) return; e.style.opacity = alpha.toFixed(3); if (alpha > 0) { e.style.left = x + 'px'; e.style.top = y + 'px'; } }
      function screenOfPt(p, out) { pv.copy(p).project(ctx.camera); const W = hudEl.clientWidth, Hh = hudEl.clientHeight; out.x = (pv.x * 0.5 + 0.5) * W; out.y = (1 - (pv.y * 0.5 + 0.5)) * Hh; return out; }
      const sp2 = { x: 0, y: 0 };
      function hudUpdate(t) {
        if (!hudEl) return;
        const W = hudEl.clientWidth, Hh = hudEl.clientHeight, bar = Math.max(0, (1 - W / Hh / 2.39) / 2) * Hh + 18;
        const fade = (a, b) => Math.min(k(t, a, a + 0.12), 1 - k(t, b - 0.12, b));
        screenOfPt(v1.copy(F.core).setY(F.core.y + H * 0.15), sp2); place('lock', fade(6.75, 7.6), Math.min(W - 560, sp2.x + W * 0.1), Math.max(bar, sp2.y - 60));
        { const ra = fade(6.7, 7.6), sc = 1.5 - 0.5 * ease(k(t, 6.7, 7.0)); place('ret', ra, sp2.x, sp2.y + 40); if (panels.ret) panels.ret.style.transform = `scale(${sc.toFixed(3)})`; }
        place('fire', fade(7.7, 8.15), W / 2 - 170, bar); if (panels.fire) panels.fire.querySelector('i').style.width = (100 * k(t, 7.72, 7.88)).toFixed(1) + '%';
        screenOfPt(hotNow, sp2); place('impact', fade(8.12, 8.42), Math.max(16, sp2.x - 470), Math.max(bar, sp2.y - 190));
        place('sync', fade(9.25, 9.8), W * 0.06, bar + 10);
        // readouts either side of the globe while it turns
        { const a = fade(1.65, 2.98); screenOfPt(GLOBE, sp2); const cx = sp2.x, cy2 = sp2.y; screenOfPt(v1.copy(GLOBE).addScaledVector(SIDE_S, RG), sp2); const rs = Math.abs(sp2.x - cx) || 200;
          place('dataL', a, Math.max(16, cx - rs * 1.25 - 250), cy2 - 120); place('dataR', a, Math.min(W - 280, cx + rs * 1.25), cy2 + 10);
          if (hudEl && a > 0) { const u2 = hudEl.querySelector('[data-v=up]'), l2 = hudEl.querySelector('[data-v=lk]'); if (u2) u2.textContent = Math.round(60 + 38 * k(t, 1.65, 2.6)); if (l2) l2.textContent = Math.round(100 * k(t, 1.8, 2.9)); } }
      }
      return { update: (R, dt) => { const S2 = story(R), t = old(S2); update(t, dt, R, S2); hudUpdate(t); }, dispose() { if (hudEl) hudEl.remove(); ctx.scene.remove(root); own.forEach(x => x.dispose && x.dispose()); } };
    },
  });
})();
