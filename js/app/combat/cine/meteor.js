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
  Cine.register('meteor', {
    name: 'Satellite Strike', word: 'satellite', power: 2400, len: 15000, score: 'meteor',
    // the beam burns at it six times, then the detonation takes the rest
    hits: [...TICKS.map(t => ({ at: Math.round(t * 1000), power: 100 })), { at: DET * 1000, power: 1800 }],
    run(ctx, S) {
      const THREE = ctx.THREE, V = THREE.Vector3, kit = S.kit, F = S.F, { k, ease, smooth, easeIn, lerp } = S;
      const H = F.H, B = F.B, C = F.C;
      const own = [], mk = x => (own.push(x), x);
      const root = new THREE.Group(); ctx.scene.add(root);
      const v1 = new V(), v2 = new V(), v3 = new V(), v4 = new V();
      const camPos = ctx.camera.position, UP = new V(0, 1, 0);

      // ---------- the digital world: a globe of light high above the arena, out of sight of it ----------
      const RG = 28, GLOBE = new V(B.x, 520, B.z - 40);
      const world = new THREE.Group(); world.position.copy(GLOBE); root.add(world);
      const globeU = { uT: { value: 0 }, uHot: { value: new V(0, 0, 1) }, uCrack: { value: 0 }, uCrackDir: { value: new V(1, 0, 0) } };
      const globe = new THREE.Mesh(mk(new THREE.SphereGeometry(RG, 96, 64)), mk(new THREE.ShaderMaterial({ uniforms: globeU,
        vertexShader: 'varying vec3 vN; varying vec3 vP; varying vec3 vV; void main(){ vP = normalize(position); vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
        fragmentShader: `uniform float uT, uCrack; uniform vec3 uHot, uCrackDir; varying vec3 vN; varying vec3 vP; varying vec3 vV;
          float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
          float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y), mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }
          void main(){
            float lat = asin(vP.y), lon = atan(vP.z, vP.x);
            // land: noise over the sphere, drawn as a field of dots like a data map
            float land = n3(vP * 2.2) * 0.65 + n3(vP * 5.0) * 0.35;
            float isLand = smoothstep(0.5, 0.53, land);
            vec2 g = vec2(lon * 44.0, lat * 44.0); vec2 cell = fract(g) - 0.5;
            float dotM = smoothstep(0.2, 0.1, length(cell)) * isLand;
            float day = 0.2 + 0.8 * smoothstep(-0.25, 0.7, dot(vP, normalize(vec3(-0.3, 0.5, 0.8))));
            float grid = max(smoothstep(0.47, 0.5, abs(fract(lon * 18.0 / 6.2832) - 0.5)), smoothstep(0.47, 0.5, abs(fract(lat * 9.0 / 3.1416) - 0.5)));
            float fr = pow(1.0 - max(0.0, dot(vN, vV)), 2.5);
            vec2 cg = vec2(lon * 240.0, lat * 240.0); float cityC = step(0.93, h(vec3(floor(cg), 2.0))) * smoothstep(0.35, 0.1, length(fract(cg) - 0.5)) * isLand * step(0.62, land);
            float coast = smoothstep(0.03, 0.0, abs(land - 0.515));
            float coast2 = smoothstep(0.012, 0.0, abs(land - 0.515));
            vec3 c = (vec3(0.002, 0.006, 0.014) + vec3(0.05, 0.5, 0.6) * dotM * 0.8 + vec3(0.1, 0.6, 0.75) * coast2 * 0.3 + vec3(0.05, 0.3, 0.4) * grid * 0.25) * day + vec3(1.0, 0.75, 0.35) * cityC * (1.6 - day);
            c += vec3(0.1, 0.55, 1.0) * pow(fr, 3.0) * 0.5;
            // the scan line that runs round it
            c += vec3(0.2, 0.9, 1.0) * smoothstep(0.485, 0.5, abs(fract(lat * 1.5 - uT * 0.2) - 0.5)) * 0.35;
            // the arena: a pulse of light where the raid is
            float hot = max(0.0, dot(vP, normalize(uHot))); c += vec3(0.4, 1.0, 0.6) * (smoothstep(0.9993, 0.9999, hot) * 3.0 + smoothstep(0.995, 1.0, hot) * (0.5 + 0.5 * sin(uT * 8.0)));
            // the spot the beam lands on: a burning ring
            float cr = max(0.0, dot(vP, normalize(uCrackDir)));
            float crack = smoothstep(0.985, 1.0, cr) * (0.6 + 0.4 * n3(vP * 40.0 + uT));
            c += vec3(1.0, 0.45, 0.1) * crack * uCrack * 3.0;
            gl_FragColor = vec4(c, 1.0);
          }`, fog: false })));
      world.add(globe);
      const atmo = new THREE.Mesh(mk(new THREE.SphereGeometry(RG * 1.12, 64, 32)), mk(new THREE.ShaderMaterial({
        vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
        fragmentShader: 'varying vec3 vN; varying vec3 vV; void main(){ float d = abs(dot(vN, vV)); float f = smoothstep(0.0, 0.25, d) * pow(1.0 - d, 7.0) * 2.4; gl_FragColor = vec4(vec3(0.25, 0.75, 1.0) * f, 1.0); }',
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.BackSide, fog: false })));
      world.add(atmo);
      // stars round it
      const SN = 1500, sp = new Float32Array(SN * 3);
      for (let i = 0; i < SN; i++) { v1.randomDirection().multiplyScalar(150 + Math.random() * 50); sp.set([v1.x, v1.y, v1.z], i * 3); }
      const sg = mk(new THREE.BufferGeometry()); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
      const stars = new THREE.Points(sg, mk(new THREE.PointsMaterial({ color: '#cfe6ff', size: 1.4, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.8 })));
      world.add(stars);
      // the raid's point on the globe faces the first camera; the beam lands on it
      const HOT_DIR = new V(0.25, 0.55, 1).normalize(), CRACK_DIR = new V(0.95, 0.3, 0.2).normalize();
      globeU.uHot.value.copy(HOT_DIR); globeU.uCrackDir.value.copy(HOT_DIR);

      // ---------- the satellite: a dark hull, two panels, a long barrel ringed with coils ----------
      const sat = new THREE.Group(); root.add(sat); sat.visible = false;
      const metal = mk(new THREE.MeshStandardMaterial({ color: '#4a515c', metalness: 0.7, roughness: 0.36, emissive: '#080c12' }));
      const dark = mk(new THREE.MeshStandardMaterial({ color: '#1a1e24', metalness: 0.55, roughness: 0.5, emissive: '#05070a' }));
      const pc = document.createElement('canvas'); pc.width = 128; pc.height = 32;
      { const g = pc.getContext('2d'); g.fillStyle = '#0c1d36'; g.fillRect(0, 0, 128, 32); g.fillStyle = '#4f7fb8'; for (let x = 0; x <= 128; x += 16) g.fillRect(x, 0, 1, 32); for (let y = 0; y <= 32; y += 8) g.fillRect(0, y, 128, 1); }
      const panelMat = mk(new THREE.MeshStandardMaterial({ map: mk(new THREE.CanvasTexture(pc)), metalness: 0.4, roughness: 0.3, emissive: '#03070f' }));
      const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(mk(geo), mat); m.position.set(x, y, z); sat.add(m); return m; };
      add(new THREE.CylinderGeometry(1.3, 1.3, 3.2, 20).rotateX(Math.PI / 2), metal, 0, 0, -0.4);
      add(new THREE.SphereGeometry(1.3, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(-Math.PI / 2), dark, 0, 0, -2.0);
      add(new THREE.CylinderGeometry(0.42, 0.58, 6.6, 16).rotateX(Math.PI / 2), dark, 0, 0, 4.4);
      add(new THREE.CylinderGeometry(0.75, 0.75, 0.5, 16).rotateX(Math.PI / 2), metal, 0, 0, 1.3);
      for (const sx of [-1, 1]) { add(new THREE.CylinderGeometry(0.07, 0.07, 2.2, 6).rotateZ(Math.PI / 2), metal, sx * 2.3, 0, -0.4); add(new THREE.BoxGeometry(6.4, 0.07, 1.9), panelMat, sx * 6.6, 0, -0.4); }
      add(new THREE.ConeGeometry(0.7, 0.5, 18, 1, true), metal, 0, 1.55, -1.0);
      const RINGS = 6, rings = [];
      for (let i = 0; i < RINGS; i++) {
        const m = add(new THREE.TorusGeometry(0.98, 0.11, 10, 40), mk(new THREE.MeshBasicMaterial({ color: '#0a2430', fog: false })), 0, 0, 2.1 + i * 0.95);
        add(new THREE.BoxGeometry(0.3, 2.3, 0.18), dark, 0, 0, 2.1 + i * 0.95);
        rings.push(m);
      }
      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI / 2 + Math.PI / 4, m = add(new THREE.BoxGeometry(0.18, 0.18, 1.7), metal, Math.cos(a) * 0.6, Math.sin(a) * 0.6, 8.2);
        m.lookAt(Math.cos(a) * 1.3, Math.sin(a) * 1.3, 9.6);
      }
      const MUZZLE = new V(0, 0, 8.4);
      // the satellite sits above the raid's point, a little to one side so the beam comes down at a slant
      const SIDE_S = new V().crossVectors(HOT_DIR, UP).normalize(), TZ = new V().crossVectors(SIDE_S, HOT_DIR).normalize();
      const P_HOT = new V().copy(GLOBE).addScaledVector(HOT_DIR, RG);
      const SAT = new V().copy(GLOBE).addScaledVector(HOT_DIR, RG + 13).addScaledVector(SIDE_S, 6);
      const SAT0 = new V().copy(SAT).addScaledVector(SIDE_S, -26).addScaledVector(HOT_DIR, 4).addScaledVector(TZ, 6);
      const AX = new V().subVectors(P_HOT, SAT).normalize(), PERP = new V().crossVectors(AX, TZ).normalize();

      // ---------- the beam: an open tube, white at its heart, red at its edge ----------
      function beam(core) {
        const u = { uK: { value: 0 }, uT: { value: 0 }, uCore: { value: core } };
        const m = new THREE.Mesh(mk(new THREE.CylinderGeometry(1, 1, 1, 24, 1, true).translate(0, 0.5, 0)), mk(new THREE.ShaderMaterial({ uniforms: u,
          vertexShader: 'varying vec3 vN; varying vec3 vV; varying float vY; void main(){ vY = position.y; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
          fragmentShader: `uniform float uK, uT, uCore; varying vec3 vN; varying vec3 vV; varying float vY;
            void main(){ float f = abs(dot(normalize(vN), normalize(vV))); float fl = 0.88 + 0.12 * sin(vY * 50.0 - uT * 70.0);
              vec3 c = vec3(1.0, 0.08, 0.1) * pow(f, 1.6) * fl * (uCore > 0.5 ? 1.1 : 0.32) + vec3(1.0, 0.9, 0.88) * pow(f, 9.0) * 1.15 * uCore;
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

      // ---------- the mushroom cloud: lumpy smoke, dark at its edges, lit orange from underneath ----------
      const cloudU = { uT: { value: 0 }, uHeat: { value: 0 } };
      const cloudMat = mk(new THREE.ShaderMaterial({ uniforms: cloudU,
        vertexShader: `uniform float uT; varying vec3 vNw; varying vec3 vV; varying float vN3;
          float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
          float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y), mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }
          void main(){ float n = n3(position * 2.6 + vec3(0.0, -uT * 0.6, 0.0)) * 0.65 + n3(position * 6.0 + uT * 0.3) * 0.35; vN3 = n;
            vec3 p = position + normal * (n - 0.45) * 0.42;
            vNw = normalize(mat3(modelMatrix) * normal); vec4 mv = modelViewMatrix * vec4(p, 1.0); vV = normalize(-mv.xyz); vNw = normalize(vNw);
            gl_Position = projectionMatrix * mv; }`,
        fragmentShader: `uniform float uHeat; varying vec3 vNw; varying vec3 vV; varying float vN3;
          void main(){ float lit = 0.05 + 0.13 * max(0.0, vNw.y) + 0.05 * max(0.0, dot(vNw, normalize(vec3(-0.3, 0.5, 0.8))));
            float glow = uHeat * (0.25 + 0.75 * smoothstep(0.35, -0.7, vNw.y)) * smoothstep(0.3, 0.8, vN3);
            vec3 c = vec3(0.16, 0.11, 0.1) * lit * 4.0 + vec3(1.0, 0.36, 0.08) * glow * 1.3 + vec3(1.0, 0.75, 0.35) * pow(glow, 3.0) * 0.8;
            gl_FragColor = vec4(c, 1.0); }`, fog: false }));
      const CLOUD = S.at(B, -H * 0.45, 0, 0).setY(0);
      const cloud = new THREE.Group(); cloud.position.copy(CLOUD); cloud.visible = false; root.add(cloud);
      const cap = new THREE.Mesh(mk(new THREE.SphereGeometry(1, 40, 24)), cloudMat); cloud.add(cap);
      const skirt = new THREE.Mesh(mk(new THREE.TorusGeometry(1, 0.42, 14, 40).rotateX(Math.PI / 2)), cloudMat); cloud.add(skirt);
      const stem = new THREE.Mesh(mk(new THREE.CylinderGeometry(0.75, 1, 1, 20, 8, true).translate(0, 0.5, 0)), cloudMat); cloud.add(stem);
      const base = new THREE.Mesh(mk(new THREE.SphereGeometry(1, 32, 16)), cloudMat); cloud.add(base);

      // ---------- who's who ----------
      const IMPACT = new V(B.x, 0, B.z);
      const caster = ctx.caster, cg = caster && caster.group, cbot = S.botOf(caster);
      if (cg) S.hold(cg);
      const allies = (ctx.allies || []).filter(a => a.slot !== (caster && caster.slot));
      const home = allies.map(a => a.pos(new V()));
      allies.forEach(a => { if (a.group) S.hold(a.group); });
      // parties: allies within 7 units of each other huddle together (the World Boss's three squads)
      const party = [], centres = [];
      home.forEach((p, i) => { let j = centres.findIndex(c => c.distanceTo(p) < 7); if (j < 0) { j = centres.length; centres.push(p.clone()); } party[i] = j; });
      centres.forEach((c, j) => { c.set(0, 0, 0); let n = 0; home.forEach((p, i) => { if (party[i] === j) { c.add(p); n++; } }); c.divideScalar(Math.max(1, n)); });
      const count = centres.map((c, j) => party.filter(x => x === j).length);
      const slotInParty = home.map((p, i) => party.slice(0, i).filter(x => x === party[i]).length);
      const near = centres.length ? centres.slice().sort((a, b) => a.distanceTo(C) - b.distanceTo(C))[0] : S.at(C, 0, -4.6, 0);
      const boss = ctx.boss, bg = boss && boss.group, bones = boss && boss.bones;
      if (bg) S.hold(bg);
      const bossP = bg ? bg.position.clone() : new V(), bossR = bg ? bg.rotation.clone() : null;
      // the crater: a ring of burning cracks left where it hit
      const craterU = { uK: { value: 0 }, uT: { value: 0 } };
      const crater = new THREE.Mesh(mk(new THREE.PlaneGeometry(1, 1)), mk(new THREE.ShaderMaterial({ uniforms: craterU,
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform float uK, uT; varying vec2 vUv;
          float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
          float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
          void main(){ vec2 p = (vUv - 0.5) * 2.0; float r = length(p);
            float crack = smoothstep(0.06, 0.0, abs(n(p * 6.0 + vec2(atan(p.y, p.x) * 2.0, 0.0)) - 0.5)) * smoothstep(1.0, 0.2, r);
            float rim = exp(-pow((r - 0.55) * 7.0, 2.0));
            vec3 c = vec3(1.0, 0.2, 0.08) * (crack * 1.4 + rim * 0.6) * (0.75 + 0.25 * sin(uT * 3.0 + r * 9.0));
            gl_FragColor = vec4(c * uK * smoothstep(1.0, 0.85, r), 1.0); }`,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })));
      crater.rotation.x = -Math.PI / 2; crater.position.copy(IMPACT).setY(0.06); crater.scale.setScalar(H * 2.2); crater.renderOrder = 3; root.add(crater);

      // ---------- shots ----------
      const muzzle = new V(), hotNow = new V(), cloudTop = new V();
      S.cam.shots([
        // the caster calls it: low, close, a third of the frame, the sky behind it
        { at: 0, len: 1.5, cut: 1, pose: (u, t, o) => { S.at(C, 3.2, -1.6, -1.6, o.pos); o.pos.y = Math.max(0.9, o.pos.y); S.at(C, -1, 1.4, 1.6 + u * 0.8, o.look); o.fov = 42; } },
        // out to the world: off the raid's point, pulling back as the globe turns under us
        { at: 1.5, len: 1.5, cut: 1, pose: (u, t, o) => { const d = RG + 8 + 72 * (easeIn(u) * 0.4 + ease(u) * 0.6); o.pos.copy(GLOBE).addScaledVector(HOT_DIR, d).addScaledVector(SIDE_S, 10 * ease(u)); o.look.copy(GLOBE).addScaledVector(HOT_DIR, RG * (1 - ease(u))); o.fov = 44; } },
        // the satellite swings into position over the raid's point, the world huge below it
        { at: 3.0, len: 2.0, cut: 1, pose: (u, t, o) => { o.pos.copy(SAT).addScaledVector(HOT_DIR, 7 - u).addScaledVector(SIDE_S, -15 + 3 * u).addScaledVector(TZ, 9); o.look.copy(sat.position).lerp(P_HOT, 0.3); o.fov = 46; } },
        // the charge: along the barrel as the rings light one after another
        { at: 5.0, len: 1.6, cut: 1, pose: (u, t, o) => { o.pos.copy(SAT).addScaledVector(AX, 1.6 + 4.2 * ease(u)).addScaledVector(PERP, 3.4).addScaledVector(TZ, 1.4); o.look.copy(SAT).addScaledVector(AX, 4.6 + 3.2 * ease(u)); o.fov = 40; } },
        // the raid: a thin red line from the sky to the boss; the squads see it, the caster doesn't mind
        { at: 6.6, len: 1.0, cut: 1, pose: (u, t, o) => { S.at(C, 8.5 - u * 0.6, -2.6, 0.9, o.pos); o.look.lerpVectors(C, F.core, 0.5); o.look.y = C.y + 3.4 + u * 0.4; o.fov = 54; } },
        // it fires: wide in orbit, the beam going down to the world
        { at: 7.6, len: 0.8, cut: 1, pose: (u, t, o) => { o.pos.copy(SAT).addScaledVector(HOT_DIR, 5).addScaledVector(SIDE_S, 15).addScaledVector(TZ, 13); o.look.lerpVectors(SAT, P_HOT, 0.4); o.fov = 52; } },
        // it comes down through the sky onto the boss: wide and low
        { at: 8.4, len: 0.8, cut: 1, pose: (u, t, o) => { S.at(B, H * 2.6 + u, -H * 0.55, H * 0.3, o.pos); S.at(B, 0, 0, H * 0.95, o.look); o.fov = 58; } },
        // the nearest squad, shields up, braced, the beam behind them
        { at: 9.2, len: 0.6, cut: 1, pose: (u, t, o) => { v1.subVectors(near, B).setY(0).normalize(); o.pos.copy(near).addScaledVector(v1, 6.5).addScaledVector(F.side, 2.0).setY(near.y + 1.6); o.look.lerpVectors(near, B, 0.3).setY(near.y + 2.4); o.fov = 52; } },
        // the boss under it, close and low
        { at: 9.8, len: 0.7, cut: 1, pose: (u, t, o) => { S.at(B, H * 1.15, H * 0.45, H * 0.15, o.pos); S.at(B, 0, 0, H * 0.8, o.look); o.fov = 48; } },
        // the beam cuts and it goes up: the cloud rises, wide
        { at: 10.5, len: 2.8, cut: 1, pose: (u, t, o) => { S.at(B, H * 3.4 + u * 1.2, H * 0.7, H * 0.4, o.pos); S.at(B, -H * 0.25, 0, H * (0.8 + 0.7 * ease(u)), o.look); o.fov = 56; } },
        // the caster in front, content; the cloud behind it
        { at: 13.3, len: 1.7, cut: 1, pose: (u, t, o) => { S.at(C, 6.0, 2.4, 1.0 + u * 0.3, o.pos); o.look.lerpVectors(C, cloudTop, 0.5); o.look.y = Math.max(C.y + 2.5, o.look.y * 0.8); o.fov = 52; } },
      ]);

      let landed = false, det = false, fired = false, called = false, ti = 0, charge = null, groundF = null, shieldsUp = false;
      function update(t, dt) {
        const shot = S.cam.index();
        globeU.uT.value = t; craterU.uT.value = t; cloudU.uT.value = t;
        // ---------- orbit ----------
        const inSpace = (t >= 1.5 && t < 6.6) || (t >= 7.6 && t < 8.4);
        world.visible = inSpace; sat.visible = inSpace && t >= 2.4;
        // the world turns until the raid's point sits under the satellite
        globe.rotation.y = -0.5 * (1 - ease(k(t, 1.5, 4.6)));
        hotNow.copy(HOT_DIR).applyAxisAngle(UP, globe.rotation.y).multiplyScalar(RG).add(GLOBE);
        globeU.uCrack.value = k(t, 7.9, 8.05);
        // the satellite swings in from the side and turns its barrel down
        const sw = ease(k(t, 2.6, 4.6));
        sat.position.lerpVectors(SAT0, SAT, sw);
        if (t > 7.85) sat.position.addScaledVector(AX, -0.7 * Math.exp(-(t - 7.85) * 5) * k(t, 7.85, 7.9));
        v1.copy(SAT0).addScaledVector(SIDE_S, 40).lerp(P_HOT, ease(k(t, 3.2, 4.8)));
        sat.lookAt(v1);
        sat.updateMatrixWorld(); muzzle.copy(MUZZLE).applyMatrix4(sat.matrixWorld);
        // the rings light one after another, then pulse down the barrel to the shot
        const fire = t >= 7.85;
        rings.forEach((r, i) => {
          const on = k(t, 5.2 + i * 0.25, 5.32 + i * 0.25);
          const pulse = 0.5 + 0.5 * Math.sin(t * 16 - i * 1.3);
          const lv = fire ? 1.0 - 0.6 * k(t, 7.9, 8.4) : on * (0.9 + 0.5 * pulse * k(t, 6.5, 7.0));
          r.material.color.setRGB(0.04 + 0.33 * lv, 0.14 + 0.8 * lv, 0.19 + 0.95 * lv);
        });
        // energy gathers into the muzzle
        const ch = k(t, 5.0, 7.6) * (fire ? 0 : 1);
        if (sat.visible && t > 5.0 && t < 7.85) {
          if (!charge) { charge = kit.flare(muzzle, RED, 0.5, 1, 1); charge.hold = true; }
          charge.m.visible = true; charge.m.position.copy(muzzle); charge.m.scale.setScalar(0.5 + 2.6 * ease(ch) + 0.2 * Math.sin(t * 30) * ch); charge.m.material.opacity = 0.5 + 0.5 * ch;
          if (dt > 0) {
            for (let i = 0; i < 2 + 5 * ch; i++) { v2.randomDirection().multiplyScalar(2.5 + Math.random() * 2.5); v1.copy(muzzle).add(v2); kit.spawn('glow', v1, v2.multiplyScalar(-3.2), Math.random() < 0.35 ? HOT : RED, 0.12 + Math.random() * 0.12, 0.3, { a: 0.9 }); }
            if (Math.random() < 0.3 + 0.5 * ch) { v1.copy(muzzle).add(v2.randomDirection().multiplyScalar(1.4)); v3.copy(muzzle).add(v2.randomDirection().multiplyScalar(0.3)); v4.lerpVectors(v1, v3, 0.5).add(v2.randomDirection().multiplyScalar(0.35)); kit.seg(v1, v4, 0.04, '#ff8a90', 0.9); kit.seg(v4, v3, 0.04, '#ff8a90', 0.9); }
          }
        } else if (charge) charge.m.visible = false;
        // the shot in orbit: the beam runs from the muzzle down to the world
        if (fire && !fired) { fired = true; S.flash(RED, 0.45); S.shake(0.5); if (charge) { charge.hold = false; charge.m.visible = false; } kit.flare(muzzle, HOT, 3.0, 0.35, 0.9); }
        const sb = inSpace && fire ? 1 : 0;
        v2.lerpVectors(muzzle, hotNow, ease(k(t, 7.85, 8.1)));
        setBeam(spaceCore, muzzle, v2, 0.28, sb * 1.0, t); setBeam(spaceHalo, muzzle, v2, 0.85, sb * 0.8, t);
        if (sb && dt > 0 && t > 8.1) for (let i = 0; i < 4; i++) kit.spawn('glow', hotNow, v1.randomDirection().multiplyScalar(6).addScaledVector(HOT_DIR, 4), Math.random() < 0.4 ? HOT : RED, 0.5, 0.4, { drag: 1 });

        // ---------- the raid: the sky goes dark red, the targeting line, the beam ----------
        const dark = k(t, 6.2, 7.0) * (1 - k(t, 12.5, 15.0));
        const burn = k(t, 8.4, 8.6) * (1 - k(t, DET - 0.05, DET + 0.1));
        kit.sky.k = dark; kit.sky.top.set('#040103'); kit.sky.horizon.set('#1a0608'); kit.sky.cloud = 0.8; kit.sky.cloudC.set('#140608');
        kit.sky.glow.set(t < DET ? RED : FIRE).multiplyScalar(0.15 + 0.5 * burn + (t > DET ? 0.4 * (1 - k(t, DET, 14)) : 0)); kit.sky.glowW = 0.2;
        kit.sky.glowDir.set(0, 1, 0);
        if (t > DET) kit.sky.glowDir.copy(cloudTop).sub(camPos).normalize();
        S.light(t < DET ? RED : FIRE, 0.7 * burn + 0.5 * (t > DET ? 1 - k(t, DET, 13.5) : 0), 1 - 0.45 * dark + 0.5 * burn + (t > DET && t < DET + 0.8 ? 0.5 * (1 - k(t, DET, DET + 0.8)) : 0));
        if (S.grade) {
          const G = S.grade;
          G.uDark.value = 0.3 * dark;
          G.uTint.value.set(t < DET ? '#ff5a64' : '#ffa060'); G.uTintK.value = 0.18 * burn + (t > DET ? 0.2 * (1 - k(t, DET, 14)) : 0);
          G.uVig.value = 0.4 + 0.3 * dark;
        }
        if (ctx.scene.background && ctx.scene.background.isColor) ctx.scene.background.lerp(S.col.setRGB(0.012, 0.003, 0.005), 0.08 * dark);
        // the targeting line: thin and red, straight down onto the boss
        if (t > 6.6 && t < 8.4 && !inSpace) { const a = 0.5 + 0.5 * Math.sin(t * 40); v1.copy(F.core).setY(F.core.y + 120); kit.seg(v1, F.core, 0.05, RED, 0.6 + 0.4 * a); kit.seg(v1, F.core, 0.015, HOT, 0.8); }
        // the beam in the sky: from far overhead, the front reaching the ground at LAND
        const top = v3.copy(IMPACT).setY(320);
        v2.copy(IMPACT).setY(320 * (1 - easeIn(k(t, 8.4, LAND))));
        const rk = t < DET ? 1 : 1 - k(t, DET - 0.02, DET + 0.12);
        setBeam(skyCore, v2, top, H * 0.075 * rk, (inSpace || t < 8.4) ? 0 : burn, t);
        setBeam(skyHalo, v2, top, H * 0.22 * rk, (inSpace || t < 8.4) ? 0 : burn * 0.8, t);
        if (!landed && t >= LAND) {
          landed = true; S.flash(RED, 0.5); S.shake(1.0);
          kit.ring(v1.copy(IMPACT).setY(0.3), F.up, HOT, 0.5, H * 1.6, 0.6, 0.06); kit.ring(v1, F.up, RED, 0.5, H * 2.6, 1.0, 0.1);
          groundF = kit.flare(v1.copy(IMPACT).setY(1), RED, H * 0.5, 1, 0.8); groundF.hold = true;
        }
        if (groundF) { groundF.m.visible = burn > 0.02; groundF.m.scale.setScalar(H * (0.45 + 0.08 * Math.sin(t * 25))); groundF.m.material.opacity = 0.7 * burn; }
        craterU.uK.value = k(t, LAND, LAND + 0.4) * (1 - 0.6 * k(t, 12, 15));
        if (burn > 0.1 && dt > 0) {
          for (let i = 0; i < 6; i++) { v2.randomDirection(); v2.y = Math.abs(v2.y) * 1.3 + 0.3; kit.line(v1.copy(IMPACT).setY(0.5), v2.multiplyScalar(14 + Math.random() * 16), Math.random() < 0.4 ? HOT : RED, 0.08, 0.06, 0.45, { a: 0.9, grav: 14 }); }
          if (Math.random() < 0.5) { v2.randomDirection(); v2.y = Math.abs(v2.y) * 0.3; kit.spawn('dust', v1.copy(IMPACT).setY(0.6), v2.multiplyScalar(7), '#2a1416', 1.5 + Math.random() * 1.5, 1.6, { drag: 1.2, grow: 2, a: 0.5 }); }
        }
        while (ti < TICKS.length && t >= TICKS[ti]) { ti++; S.shake(0.35); }
        S.shake(burn * 0.3);

        // ---------- the detonation and the cloud ----------
        if (!det && t >= DET) {
          det = true;
          if (groundF) { groundF.hold = false; groundF.m.visible = false; }
          S.flash(EMBER, 0.5); S.shake(1.4);
          kit.ring(v1.copy(CLOUD).setY(0.4), F.up, HOT, 1, H * 2.8, 1.0, 0.05); kit.ring(v1, F.up, FIRE, 1, H * 4.4, 1.6, 0.09);
          for (let i = 0; i < 220; i++) { v2.randomDirection(); v2.y = Math.abs(v2.y) * 1.2 + 0.2; v2.multiplyScalar(10 + Math.random() * 24); kit.spawn('glow', v1.copy(CLOUD).setY(1.5), v2, Math.random() < 0.3 ? HOT : FIRE, 0.25 + Math.random() * 0.4, 1.0 + Math.random(), { drag: 1.1, grav: 7 }); }
          for (let i = 0; i < 50; i++) { v2.randomDirection(); v2.y = Math.abs(v2.y) + 0.6; v2.multiplyScalar(8 + Math.random() * 14); kit.rock(v1.copy(CLOUD).setY(1.5), v2, 0.25 + Math.random() * 0.6, 3, 0.6, 16); }
          for (let i = 0; i < 44; i++) { v2.randomDirection(); v2.y = Math.abs(v2.y) * 0.25; v2.multiplyScalar(9 + Math.random() * 7); kit.spawn('dust', v1.copy(CLOUD).setY(1).addScaledVector(v2, 0.15), v2, Math.random() < 0.5 ? '#2a1c16' : '#3a261c', 3 + Math.random() * 3, 3.4, { drag: 1.0, grow: 2.2, a: 0.6 }); }
          if (boss && boss.react) boss.react('break', 1800);
        }
        cloud.visible = t >= DET;
        if (cloud.visible) {
          const u = k(t, DET, 13.6), e = ease(u), e2 = ease(k(t, DET, DET + 0.5));
          cloudU.uHeat.value = 1.15 - 0.75 * e - 0.2 * k(t, 13.6, 15);
          const capY = H * (0.35 + 1.75 * e), capR = H * (0.3 + 0.32 * e2 + 0.38 * e);
          cap.position.set(0, capY, 0); cap.scale.set(capR, capR * (0.95 - 0.3 * e), capR);
          skirt.position.set(0, capY - capR * 0.35, 0); skirt.scale.setScalar(capR * (0.7 + 0.25 * e)); skirt.visible = u > 0.08;
          stem.scale.set(H * (0.16 + 0.06 * e), Math.max(0.01, capY - capR * 0.4), H * (0.16 + 0.06 * e)); stem.visible = u > 0.05;
          base.scale.set(H * (0.4 + 0.9 * e2 + 0.3 * e), H * (0.22 + 0.1 * e), H * (0.4 + 0.9 * e2 + 0.3 * e));
          cloudTop.copy(CLOUD).setY(capY);
          if (dt > 0 && Math.random() < 0.8) { v1.copy(CLOUD).add(v2.set((Math.random() - 0.5) * H, capY - capR * 0.5, (Math.random() - 0.5) * H)); kit.spawn('glow', v1, v2.set((Math.random() - 0.5) * 3, 1 + Math.random() * 3, (Math.random() - 0.5) * 3), Math.random() < 0.5 ? EMBER : FIRE, 0.12, 1.4, { a: 0.8 }); }
        } else cloudTop.copy(CLOUD).setY(H * 1.6);
        if (dt > 0 && t > DET + 0.5 && t < 13 && Math.random() < 0.5) { v1.set(CLOUD.x + (Math.random() - 0.5) * 36, 24 + Math.random() * 6, CLOUD.z + (Math.random() - 0.5) * 20); kit.rock(v1, v2.set(0, -10, 0), 0.15 + Math.random() * 0.3, 3, 0.6, 18); }

        // ---------- the caster ----------
        if (cg) {
          if (shot === 0 || shot === 4 || shot === 10) { S.face(cg, camPos); cg.rotation.x = shot === 0 ? -0.35 * k(t, 0.3, 1.0) : 0; }
          else S.face(cg, F.core);
          cg.position.y += Math.sin(t * 1.4) * 0.05;
          if (cbot) S.faceOf(cbot, shot === 10 ? 'content' : 'smug');
          if (!called && t > 0.5) {
            called = true;
            v1.copy(C).setY(0.08); kit.ring(v1, F.up, RED, 0.3, 2.6, 1.0, 0.12); kit.ring(v1, F.up, CODE, 0.2, 1.6, 0.7, 0.2);
            for (let i = 0; i < 30; i++) kit.spawn('glow', S.at(C, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, 0.1, v2), v3.set(0, 4 + Math.random() * 8, 0), Math.random() < 0.5 ? RED : CODE, 0.15, 1.0, { glyph: i % 3, drag: 0.5 });
          }
          // a thread of light from the caster straight up: the order going out to orbit
          if (t > 0.5 && t < 1.5) { S.at(C, 0, 0, 0.4, v1); v2.copy(v1).setY(v1.y + 40 * ease(k(t, 0.5, 1.0))); kit.seg(v1, v2, 0.1, CODE, 1 - k(t, 1.1, 1.5)); kit.seg(v1, v2, 0.035, HOT, 1.2 * (1 - k(t, 1.1, 1.5))); }
        }
        // ---------- the squads: look up at the line, huddle, shields up as it lands ----------
        const hud = k(t, 6.7, 7.5);
        allies.forEach((a, i) => {
          const c = centres[party[i]], n = count[party[i]], j = slotInParty[i];
          const ang = j / Math.max(1, n) * Math.PI * 2 + party[i];
          v1.copy(c).add(v2.set(Math.cos(ang) * 1.1, 0, Math.sin(ang) * 1.1)); v1.y = home[i].y - 0.25 * k(t, LAND, LAND + 0.3);
          v3.copy(home[i]).lerp(v1, ease(hud));
          if (t > DET) v3.addScaledVector(v2.subVectors(c, IMPACT).setY(0).normalize(), 0.5 * Math.sin(k(t, DET, DET + 0.8) * Math.PI));
          v3.y += (burn > 0.1 ? Math.sin(t * 30 + i) * 0.03 : 0);
          a.place(v3);
          const b = S.botOf(a);
          if (b) S.faceOf(b, t < 6.7 ? 'confused' : 'scared');
          if (a.group) { S.face(a.group, t < LAND ? F.core : IMPACT); a.group.rotation.x = t < LAND ? -0.3 * hud : 0.15 * k(t, LAND, LAND + 0.3); }
        });
        if (!shieldsUp && t > LAND) { shieldsUp = true; centres.forEach(c => kit.ring(v1.copy(c).setY(0.1), F.up, SHIELD, 0.5, 4, 0.6, 0.15)); }
        centres.forEach((c, j) => {
          if (j > 3) return;
          const up = ease(k(t, LAND + j * 0.1, LAND + 0.15 + j * 0.1)) * (1 - k(t, 13.6, 14.4));
          const hit = (t > DET ? Math.max(0, 1 - (t - DET) / 0.7) : 0) + burn * 0.25;
          kit.dome(j, v1.copy(c).setY(0.05), 3.4, SHIELD, up * (0.8 + 0.2 * Math.sin(t * 5 + j)) * (S.calm ? 1 : 1 - 0.3 * hit * Math.random()), hit);
        });
        // ---------- the boss: looks up at the line, pinned by the beam, thrown by the blast ----------
        if (bg) {
          const look = k(t, 6.8, 7.5), pin = t >= LAND && t < DET ? 1 : 0, blown = t >= DET ? 1 : 0;
          const list = [];
          if (look > 0 && t < LAND) list.push(['raise', 0.6 * look]);
          if (pin || blown) list.push(['reel', Math.min(1, k(t, LAND, LAND + 0.2)) * (1 - 0.4 * k(t, 12, 15))]);
          if (list.length && boss.pose) boss.pose(list);
          if (bones && bones.head && t < LAND) bones.head.rotation.x -= 0.55 * look;
          bg.position.copy(bossP);
          bg.position.y -= 1.6 * ease(k(t, LAND, LAND + 0.3)) * (1 - k(t, DET, DET + 0.4)) + 2.2 * ease(k(t, DET, DET + 0.4)) * (1 - 0.7 * k(t, 11.5, 14));
          bg.position.addScaledVector(F.dir, 2.2 * ease(k(t, DET, DET + 0.5)) * (1 - 0.4 * k(t, 12, 15)));
          if (bossR) { bg.rotation.copy(bossR); bg.rotation.x += 0.18 * pin + 0.28 * blown * (1 - 0.5 * k(t, 12, 15)) + Math.sin(t * 29) * 0.025 * pin; }
        }
      }
      return { update, dispose() { ctx.scene.remove(root); own.forEach(x => x.dispose && x.dispose()); } };
    },
  });
})();
