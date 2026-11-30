// Meteor (100-combo special), after Gid's own telling (30 Nov 2026): "summoning a meteor with a zoom out to a
// digital world sphere. A meteor appears from it. It slowly approaches then goes back to the raid view and we see
// the sky darkening the meteor descends. The caster looks quite smug while the parties try to cast group shields
// and huddle together to survive the explosions."
//
// Beats (seconds): 0 the caster calls it, 1.5 out to the digital world, 2.6 the rock breaks out of it and comes on,
// 4.0 back in the raid as the sky goes dark, 5.0 the squads huddle under their shields, 6.4 it falls,
// 8.55 impact, 9.05 to 9.95 the blasts walk across the arena, 10.8 the crater, calm.
(() => {
  const FIRE = '#ff7a1a', HOT = '#ffd08a', EMBER = '#ff4a12', CODE = '#3ee6ff', SHIELD = '#5fe8ff';
  const BLASTS = [9.05, 9.45, 9.95];
  Cine.register('meteor', {
    name: 'Meteor', word: 'meteor', power: 2400, len: 13200, score: 'meteor',
    hits: [{ at: 8550, power: 1800 }, ...BLASTS.map(t => ({ at: Math.round(t * 1000), power: 200 }))],
    run(ctx, S) {
      const THREE = ctx.THREE, V = THREE.Vector3, kit = S.kit, F = S.F, { k, ease, smooth, easeIn, lerp } = S;
      const H = F.H, B = F.B, C = F.C;
      const own = [], mk = x => (own.push(x), x);
      const root = new THREE.Group(); ctx.scene.add(root);
      const v1 = new V(), v2 = new V(), v3 = new V(), v4 = new V();
      const camPos = ctx.camera.position;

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
            float grid = max(smoothstep(0.03, 0.0, abs(fract(lon * 18.0 / 6.2832) - 0.5) - 0.47), smoothstep(0.03, 0.0, abs(fract(lat * 9.0 / 3.1416) - 0.5) - 0.47));
            float fr = pow(1.0 - max(0.0, dot(vN, vV)), 2.5);
            vec2 cg = vec2(lon * 240.0, lat * 240.0); float cityC = step(0.93, h(vec3(floor(cg), 2.0))) * smoothstep(0.35, 0.1, length(fract(cg) - 0.5)) * isLand * step(0.62, land);
            float coast = smoothstep(0.03, 0.0, abs(land - 0.515));
            float coast2 = smoothstep(0.012, 0.0, abs(land - 0.515));
            vec3 c = (vec3(0.002, 0.006, 0.014) + vec3(0.03, 0.28, 0.34) * dotM * 0.55 + vec3(0.1, 0.6, 0.75) * coast2 * 0.18 + vec3(0.05, 0.3, 0.4) * grid * 0.05) * day + vec3(1.0, 0.75, 0.35) * cityC * (1.6 - day);
            c += vec3(0.1, 0.55, 1.0) * pow(fr, 3.0) * 0.5;
            // the scan line that runs round it
            c += vec3(0.2, 0.9, 1.0) * smoothstep(0.02, 0.0, abs(fract(lat * 1.5 - uT * 0.2) - 0.5) - 0.48) * 0.35;
            // the arena: a pulse of light where the raid is
            float hot = max(0.0, dot(vP, normalize(uHot))); c += vec3(0.4, 1.0, 0.6) * (smoothstep(0.9993, 0.9999, hot) * 3.0 + smoothstep(0.995, 1.0, hot) * (0.5 + 0.5 * sin(uT * 8.0)));
            // the breach the rock comes out of: a burning crack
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
      // the raid's point on the globe faces the first camera; the rock breaks out on the limb beside it
      const HOT_DIR = new V(0.25, 0.55, 1).normalize(), CRACK_DIR = new V(0.95, 0.3, 0.2).normalize();
      globeU.uHot.value.copy(HOT_DIR); globeU.uCrackDir.value.copy(CRACK_DIR);

      // ---------- the meteor: Poly Haven rock, burning through its cracks ----------
      const RM = H * 0.42;
      const mg = new THREE.IcosahedronGeometry(1, 5), pa = mg.attributes.position;
      for (let i = 0; i < pa.count; i++) { v1.fromBufferAttribute(pa, i); const n = 1 + 0.16 * Math.sin(v1.x * 3.1 + v1.y * 2.3) * Math.cos(v1.z * 2.7) + 0.08 * Math.sin(v1.x * 9 + v1.z * 7); v1.multiplyScalar(n); v1.y *= 0.86; pa.setXYZ(i, v1.x, v1.y, v1.z); }
      mg.computeVertexNormals();
      const rockMat = mk(new THREE.MeshStandardMaterial({ map: kit.tex('rock'), normalMap: kit.tex('rockN'), roughness: 0.85, metalness: 0.05, color: '#6d625a' }));
      const heat = { value: 0 }, mT = { value: 0 };
      rockMat.onBeforeCompile = sh => {
        sh.uniforms.uHeat = heat; sh.uniforms.uMT = mT;
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
          uniform float uHeat, uMT; varying vec3 vObj;
          float mh(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
          float mn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(mix(mh(i), mh(i + vec3(1,0,0)), f.x), mix(mh(i + vec3(0,1,0)), mh(i + vec3(1,1,0)), f.x), f.y), mix(mix(mh(i + vec3(0,0,1)), mh(i + vec3(1,0,1)), f.x), mix(mh(i + vec3(0,1,1)), mh(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
          .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          float cr = abs(mn(vObj * 4.0) - 0.5) + abs(mn(vObj * 9.0 + 3.0) - 0.5) * 0.5;
          float glow = smoothstep(0.09, 0.0, cr) * (0.7 + 0.3 * sin(uMT * 6.0 + vObj.x * 10.0));
          totalEmissiveRadiance += vec3(1.0, 0.38, 0.08) * glow * uHeat * 3.0 + vec3(1.0, 0.25, 0.05) * uHeat * 0.12;`);
      };
      const meteor = new THREE.Mesh(mk(mg), rockMat); meteor.visible = false; root.add(meteor);
      // the fire round its front: a shell of additive light
      const shellU = { uK: { value: 0 }, uT: { value: 0 } };
      const shell = new THREE.Mesh(mk(new THREE.SphereGeometry(1.25, 48, 24)), mk(new THREE.ShaderMaterial({ uniforms: shellU,
        vertexShader: 'varying vec3 vN; varying vec3 vV; varying vec3 vP; void main(){ vP = position; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
        fragmentShader: `uniform float uK, uT; varying vec3 vN; varying vec3 vV; varying vec3 vP;
          float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
          void main(){ float f = pow(1.0 - abs(dot(vN, vV)), 1.4); float fl = 0.7 + 0.3 * sin(vP.y * 9.0 + uT * 14.0 + vP.x * 5.0);
            gl_FragColor = vec4(mix(vec3(1.0, 0.7, 0.3), vec3(1.0, 0.28, 0.04), f) * (0.25 + f) * fl * uK * 1.4, 1.0); }`,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })));
      shell.renderOrder = 6; meteor.add(shell);

      // the fall: from high behind the boss, down onto it
      const SKY0 = S.at(B, -H * 4.5, H * 1.4, H * 6.5), IMPACT = new V(B.x, 0, B.z);
      const fallPos = (u, out) => out.lerpVectors(SKY0, v4.copy(IMPACT).setY(RM * 0.4), u);
      const fallDir = new V().subVectors(IMPACT, SKY0).normalize();

      // ---------- who's who ----------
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
            vec3 c = vec3(1.0, 0.35, 0.06) * (crack * 1.4 + rim * 0.6) * (0.75 + 0.25 * sin(uT * 3.0 + r * 9.0));
            gl_FragColor = vec4(c * uK * smoothstep(1.0, 0.85, r), 1.0); }`,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })));
      crater.rotation.x = -Math.PI / 2; crater.position.copy(IMPACT).setY(0.06); crater.scale.setScalar(H * 2.2); crater.renderOrder = 3; root.add(crater);
      // the fireball: a ball of light that swells and burns out
      const ballU = { uK: { value: 0 }, uT: { value: 0 } };
      const ball = new THREE.Mesh(mk(new THREE.SphereGeometry(1, 48, 24)), mk(new THREE.ShaderMaterial({ uniforms: ballU,
        vertexShader: 'varying vec3 vN; varying vec3 vV; varying vec3 vP; void main(){ vP = position; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
        fragmentShader: `uniform float uK, uT; varying vec3 vN; varying vec3 vV; varying vec3 vP;
          float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
          float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y), mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }
          void main(){ float f = abs(dot(vN, vV)); float t = n3(vP * 3.0 + vec3(0.0, -uT * 2.0, 0.0)) * 0.6 + n3(vP * 7.0 - uT) * 0.4;
            vec3 c = mix(vec3(0.6, 0.08, 0.02), vec3(1.0, 0.55, 0.15), smoothstep(0.3, 0.8, t * f)) * (0.4 + f * 0.9) * (0.6 + t);
            gl_FragColor = vec4(c * uK, 1.0); }`,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })));
      ball.position.copy(IMPACT); ball.visible = false; ball.renderOrder = 7; root.add(ball);
      // the blasts that walk out from the crater toward the raid
      const blastAt = BLASTS.map((t, i) => S.at(B, H * (0.55 + i * 0.32), (i % 2 ? -1 : 1) * H * (0.5 + i * 0.12), 0));

      // ---------- shots ----------
      S.cam.shots([
        // the caster calls it: low in front, against the sky
        { at: 0, len: 1.5, cut: 1, pose: (u, t, o) => { S.at(C, 4.6, 1.6, -0.6, o.pos); o.pos.y = Math.max(1.4, o.pos.y); S.at(C, 0, 0.2, 0.7 + u * 1.2, o.look); o.fov = 38; } },
        // out to the world: off the raid's point, pulling back until the globe sits whole in the frame
        { at: 1.5, len: 1.15, cut: 1, pose: (u, t, o) => { const d = RG + 8 + 70 * (easeIn(u) * 0.5 + ease(u) * 0.5); o.pos.copy(GLOBE).addScaledVector(HOT_DIR, d); o.look.copy(GLOBE).addScaledVector(HOT_DIR, RG * (1 - ease(u))); o.fov = 44; } },
        // the rock breaks out of it and comes on, slowly
        { at: 2.65, len: 1.35, cut: 0, blend: 0.4, pose: (u, t, o) => { o.pos.copy(GLOBE).addScaledVector(HOT_DIR, RG + 78).addScaledVector(CRACK_DIR, 14 + 10 * u); o.look.copy(meteor.position).lerp(GLOBE, 0.3 - 0.2 * u); o.fov = 40 - u * 10; } },
        // back in the raid: the sky going dark, the fire far up
        { at: 4.0, len: 1.0, cut: 1, pose: (u, t, o) => { S.at(C, 7.0, -3.0, 1.6, o.pos); o.look.copy(F.core).lerp(meteor.position, 0.45); o.fov = 50; } },
        // the squads huddle under their shields; the caster stands apart, pleased with itself
        { at: 5.0, len: 1.4, cut: 1, pose: (u, t, o) => { S.at(C, 5.5 - u * 0.6, 2.2, 0.2, o.pos); o.look.copy(C).addScaledVector(F.side, -3.2).addScaledVector(F.dir, -2).setY(2.6 + u * 0.4); o.fov = 50; } },
        // it falls: up past the boss at the fire coming down
        { at: 6.4, len: 1.25, cut: 1, pose: (u, t, o) => { S.at(B, H * 1.15, H * 0.55, 1.0, o.pos); o.look.copy(meteor.position).lerp(F.core, 0.3); o.fov = 48; } },
        // the last moment: the raid, the boss and the rock in one frame
        { at: 7.65, len: 0.9, cut: 1, pose: (u, t, o) => { S.at(B, H * 2.3, -H * 0.6, H * 0.35, o.pos); o.look.copy(F.core).lerp(meteor.position, 0.4); o.fov = 54; } },
        // impact, wide
        { at: 8.55, len: 1.15, cut: 1, pose: (u, t, o) => { S.at(B, H * 2.6 + u * 3, H * 0.9, H * 0.45, o.pos); S.at(B, H * 0.3, 0, H * 0.5, o.look); o.fov = 56; } },
        // the shields take it; the caster doesn't bother with one
        { at: 9.7, len: 1.1, cut: 1, pose: (u, t, o) => { S.at(C, 9.5, -1.5, 0.4, o.pos); o.look.copy(C).addScaledVector(F.dir, -6).setY(3.2); o.fov = 52; } },
        // the crater, and quiet
        { at: 10.8, len: 2.4, cut: 1, pose: (u, t, o) => { S.at(C, 5.0, 1.6, 0.6 + u * 1.0, o.pos); o.look.lerpVectors(C, IMPACT, 0.4); o.look.y = C.y + 1.6 + u; o.fov = 46; } },
      ]);

      let landed = false, bi = 0, shieldsUp = false, called = false, halo = null;
      function update(t, dt) {
        const shot = S.cam.index();
        globeU.uT.value = t; mT.value = t; shellU.uT.value = t; craterU.uT.value = t; ballU.uT.value = t;
        // ---------- where the rock is ----------
        const inSpace = t >= 1.5 && t < 4.0;
        world.visible = inSpace;
        if (inSpace) {
          // it breaks out of the globe's limb at 2.6 and comes toward the camera, slowly
          const e = k(t, 2.55, 4.0);
          globeU.uCrack.value = k(t, 2.2, 2.6) * (1 - k(t, 3.3, 4));
          meteor.visible = t > 2.5;
          v1.copy(GLOBE).addScaledVector(CRACK_DIR, RG * (0.85 + 0.25 * ease(e)));
          v2.copy(GLOBE).addScaledVector(HOT_DIR, RG + 55).addScaledVector(CRACK_DIR, 6);
          meteor.position.lerpVectors(v1, v2, easeIn(e) * 0.75 + e * 0.25);
          meteor.scale.setScalar(RM * 0.42 * (0.4 + 0.6 * ease(e * 2)));
          meteor.rotation.set(t * 0.3, t * 0.5, 0);
          heat.value = 1.1; shellU.uK.value = 0.9 * k(t, 2.6, 3.0);
          if (dt > 0 && t > 2.6) {
            v3.subVectors(v1, v2).normalize();
            for (let i = 0; i < 6; i++) { v4.copy(meteor.position).add(v2.randomDirection().multiplyScalar(meteor.scale.x * 0.8)); kit.spawn('glow', v4, v2.copy(v3).multiplyScalar(4 + Math.random() * 6), Math.random() < 0.3 ? HOT : FIRE, meteor.scale.x * (0.25 + Math.random() * 0.3), 0.9, { drag: 0.6, a: 0.8 }); }
            for (let i = 0; i < 3; i++) { v4.copy(meteor.position).add(v2.randomDirection().multiplyScalar(meteor.scale.x)); kit.spawn('glow', v4, v2.copy(v3).multiplyScalar(5), Math.random() < 0.5 ? CODE : HOT, meteor.scale.x * 0.35, 1.2, { glyph: 1 + (i % 2), drag: 0.4, a: 0.9 }); }
          }
        } else if (t >= 4.0) {
          const u = k(t, 4.0, 8.55);
          meteor.visible = t < 8.6;
          fallPos(easeIn(u) * 0.92 + u * 0.08, meteor.position);
          meteor.scale.setScalar(RM);
          meteor.rotation.set(t * 0.25, t * 0.4, 0);
          heat.value = 0.8 + 0.7 * u; shellU.uK.value = 0.4 + 0.9 * u;
          if (meteor.visible) { if (!halo) { halo = kit.flare(meteor.position, FIRE, 1, 1, 1); halo.hold = true; } halo.m.visible = true; halo.m.position.copy(meteor.position); halo.m.scale.setScalar(RM * (3.2 + 2 * u)); halo.m.material.opacity = 0.55 + 0.45 * u; }
          else if (halo) halo.m.visible = false;
          if (dt > 0 && meteor.visible) for (let i = 0; i < 4 + 6 * u; i++) { v4.copy(meteor.position).add(v2.randomDirection().multiplyScalar(RM * 0.8)); kit.line(v4, v1.copy(fallDir).multiplyScalar(-(30 + Math.random() * 30)), Math.random() < 0.4 ? HOT : FIRE, 0.35, RM * (0.15 + Math.random() * 0.2), 0.7, { a: 0.6 }); }
          if (dt > 0 && meteor.visible) {
            const n = Math.ceil((8 + 30 * u) * (kit.quality() < 0.7 ? 0.5 : 1));
            for (let i = 0; i < n; i++) {
              v4.copy(meteor.position).add(v2.randomDirection().multiplyScalar(RM * (0.6 + Math.random() * 0.5)));
              v1.copy(fallDir).multiplyScalar(-(6 + Math.random() * 14)).add(v2.multiplyScalar(0.5));
              kit.spawn('glow', v4, v1, Math.random() < 0.25 ? HOT : Math.random() < 0.6 ? FIRE : EMBER, RM * (0.35 + Math.random() * 0.45), 0.8 + Math.random() * 0.8, { drag: 0.8, grow: 1.2, a: 0.75 });
              if (i % 3 === 0) kit.spawn('dust', v4, v1.multiplyScalar(0.6), '#1a1210', RM * (0.6 + Math.random() * 0.6), 2.5, { drag: 0.9, grow: 2, a: 0.45 });
              if (i % 5 === 0) kit.spawn('glow', v4, v1, Math.random() < 0.5 ? CODE : HOT, RM * 0.3, 1.2, { glyph: 1 + (i % 2), drag: 0.6 });
            }
          }
        }
        if (!inSpace && t < 1.5) meteor.visible = false;
        // ---------- the sky darkens, the light turns to fire ----------
        const dark = k(t, 4.0, 5.5) * (1 - k(t, 11.0, 13.0));
        const fire = k(t, 5.5, 8.5) * (1 - k(t, 9.6, 12.5));
        kit.sky.k = dark; kit.sky.top.set('#030204'); kit.sky.horizon.set('#1c0c06'); kit.sky.cloud = 0.85; kit.sky.cloudC.set('#120806');
        kit.sky.glow.set(FIRE).multiplyScalar(0.25 + 0.9 * fire); kit.sky.glowW = 0.25 + fire * 0.4;
        if (meteor.visible && !inSpace) kit.sky.glowDir.copy(meteor.position).sub(camPos).normalize();
        S.light(FIRE, 0.75 * fire, (1 - 0.55 * dark) + 0.9 * fire + (t > 8.55 && t < 9.4 ? 1.4 * (1 - k(t, 8.55, 9.4)) : 0));
        if (S.grade) {
          const G = S.grade;
          G.uDark.value = 0.32 * dark - 0.1 * fire * (t > 8 ? 0 : 1);
          G.uTint.value.set('#ffa060'); G.uTintK.value = 0.3 * fire;
          G.uVig.value = 0.4 + 0.3 * dark;
        }
        if (ctx.scene.background && ctx.scene.background.isColor) ctx.scene.background.lerp(v1.set(0.01, 0.005, 0.004), 0.08 * dark);
        // ---------- the caster ----------
        if (cg) {
          if (shot === 0) { S.face(cg, camPos); cg.rotation.x = -0.35 * k(t, 0.3, 1.0); }
          else if (shot === 4 || shot === 8 || shot === 9) { S.face(cg, camPos); cg.rotation.x = 0; }
          else S.face(cg, F.core);
          cg.position.y += Math.sin(t * 1.4) * 0.05;
          if (cbot) S.faceOf(cbot, 'smug');
          if (!called && t > 0.5) {
            called = true;
            v1.copy(C).setY(0.08); kit.ring(v1, F.up, FIRE, 0.3, 2.6, 1.0, 0.12); kit.ring(v1, F.up, HOT, 0.2, 1.6, 0.7, 0.2);
            for (let i = 0; i < 30; i++) kit.spawn('glow', S.at(C, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, 0.1, v2), v3.set(0, 4 + Math.random() * 8, 0), Math.random() < 0.5 ? FIRE : CODE, 0.15, 1.0, { glyph: i % 3, drag: 0.5 });
          }
          // a thread of light from the caster straight up, calling it down
          if (t > 0.5 && t < 1.5) { S.at(C, 0, 0, 0.4, v1); v2.copy(v1).setY(v1.y + 40 * ease(k(t, 0.5, 1.0))); kit.seg(v1, v2, 0.12, FIRE, 1 - k(t, 1.1, 1.5)); kit.seg(v1, v2, 0.04, HOT, 1.3 * (1 - k(t, 1.1, 1.5))); }
        }
        // ---------- the parties: shields up, huddle in ----------
        const hud = k(t, 4.8, 5.8);
        allies.forEach((a, i) => {
          const c = centres[party[i]], n = count[party[i]], j = slotInParty[i];
          const ang = j / Math.max(1, n) * Math.PI * 2 + party[i];
          v1.copy(c).add(v2.set(Math.cos(ang) * 1.1, 0, Math.sin(ang) * 1.1)); v1.y = home[i].y - 0.25;
          v3.copy(home[i]).lerp(v1, ease(hud));
          // the blast pushes them a step and the shield holds
          if (t > 8.55) v3.addScaledVector(v2.subVectors(c, IMPACT).setY(0).normalize(), 0.4 * Math.sin(k(t, 8.55, 9.3) * Math.PI));
          v3.y += (t > 8.55 && t < 10.5 ? Math.sin(t * 30 + i) * 0.03 : 0);
          a.place(v3);
          const b = S.botOf(a);
          if (b) S.faceOf(b, t < 4.8 ? 'confused' : 'scared');
          if (a.group) { S.face(a.group, IMPACT); a.group.rotation.x = -0.25 * hud; }
        });
        if (!shieldsUp && t > 5.0) { shieldsUp = true; centres.forEach(c => kit.ring(v1.copy(c).setY(0.1), F.up, SHIELD, 0.5, 4, 0.6, 0.15)); }
        centres.forEach((c, j) => {
          if (j > 3) return;
          const up = ease(k(t, 5.0 + j * 0.12, 5.5 + j * 0.12)) * (1 - k(t, 11.4, 12.2));
          const hit = t > 8.55 ? Math.max(0, 1 - (t - 8.55) / 0.6) + BLASTS.reduce((m, b) => Math.max(m, t > b ? Math.max(0, 1 - (t - b) / 0.4) * 0.6 : 0), 0) : 0;
          kit.dome(j, v1.copy(c).setY(0.05), 3.4, SHIELD, up * (0.8 + 0.2 * Math.sin(t * 5 + j)) * (S.calm ? 1 : 1 - 0.3 * hit * Math.random()), hit);
        });
        // ---------- the boss looks up, then takes it ----------
        if (bg) {
          const look = k(t, 6.0, 7.0), hit2 = t > 8.55 ? 1 : 0;
          const list = [];
          if (look > 0 && !hit2) list.push(['raise', 0.6 * look]);
          if (hit2) list.push(['reel', Math.min(1, k(t, 8.55, 8.8)) * (1 - 0.4 * k(t, 10.5, 13))]);
          if (list.length && boss.pose) boss.pose(list);
          if (bones && bones.head) bones.head.rotation.x -= 0.55 * look * (1 - hit2);
          bg.position.copy(bossP); bg.position.y -= 3.5 * ease(k(t, 8.55, 9.2)) * (1 - 0.6 * k(t, 10.5, 13));
          if (bossR) { bg.rotation.copy(bossR); bg.rotation.x += 0.25 * hit2 * (1 - 0.5 * k(t, 10.5, 13)) + Math.sin(t * 23) * 0.02 * k(t, 8.55, 10.5) * (1 - k(t, 10, 10.5)); }
        }
        // ---------- impact ----------
        if (!landed && t >= 8.55) {
          landed = true;
          if (halo) { halo.hold = false; halo.m.visible = false; }
          S.flash(FIRE, 1); S.shake(1.3);
          ball.visible = true;
          kit.ring(v1.copy(IMPACT).setY(0.3), F.up, HOT, 1, H * 3.2, 1.2, 0.05); kit.ring(v1, F.up, FIRE, 1, H * 4.2, 1.8, 0.1);
          kit.ring(v2.copy(IMPACT).setY(H * 0.5), null, HOT, 1, H * 2.5, 0.8, 0.08);
          kit.flare(v2, HOT, H * 1.6, 0.6, 1.1); kit.flare(v2, FIRE, H * 3.2, 1.4, 0.9);
          for (let i = 0; i < 300; i++) { v2.randomDirection(); v2.y = Math.abs(v2.y) * 1.2 + 0.2; v2.multiplyScalar(12 + Math.random() * 28); kit.spawn('glow', v1.copy(IMPACT).setY(1), v2, Math.random() < 0.3 ? HOT : FIRE, 0.25 + Math.random() * 0.5, 1.2 + Math.random(), { drag: 1.0, grav: 6 }); }
          for (let i = 0; i < 70; i++) { v2.randomDirection(); v2.y = Math.abs(v2.y) + 0.6; v2.multiplyScalar(8 + Math.random() * 16); kit.rock(v1.copy(IMPACT).setY(1.5), v2, 0.25 + Math.random() * 0.7, 3 + Math.random() * 1.5, 0.5 + Math.random() * 0.5, 16); }
          for (let i = 0; i < 46; i++) { v2.randomDirection(); v2.y = Math.abs(v2.y) * 0.5; v2.multiplyScalar(6 + Math.random() * 6); kit.spawn('dust', v1.copy(IMPACT).setY(1.5).addScaledVector(v2, 0.2), v2, Math.random() < 0.5 ? '#2a1c16' : '#3c2a1e', 3 + Math.random() * 3, 3.2, { drag: 1.1, grow: 2.2, a: 0.6 }); }
          if (boss && boss.react) boss.react('break', 1800);
        }
        if (landed) {
          const u = k(t, 8.55, 10.4);
          ball.scale.setScalar(H * (0.3 + 1.1 * ease(u))); ballU.uK.value = (1 - easeIn(u)) * 1.2; ball.visible = u < 1;
          craterU.uK.value = k(t, 8.7, 9.4) * (1 - 0.5 * k(t, 11, 13.2));
        }
        while (bi < BLASTS.length && t >= BLASTS[bi]) {
          const p = blastAt[bi];
          S.shake(0.7); S.flash(EMBER, 0.6);
          kit.flare(v1.copy(p).setY(2), HOT, H * 0.6, 0.4, 1.0); kit.flare(v1, FIRE, H * 1.2, 0.9, 0.8);
          kit.ring(v2.copy(p).setY(0.2), F.up, FIRE, 0.5, H * 1.2, 0.8, 0.1);
          for (let i = 0; i < 80; i++) { v2.randomDirection(); v2.y = Math.abs(v2.y) + 0.2; v2.multiplyScalar(6 + Math.random() * 14); kit.spawn('glow', v1, v2, Math.random() < 0.3 ? HOT : FIRE, 0.2 + Math.random() * 0.4, 0.9 + Math.random() * 0.6, { drag: 1.2, grav: 6 }); }
          for (let i = 0; i < 16; i++) { v2.randomDirection(); v2.y = Math.abs(v2.y) + 0.5; v2.multiplyScalar(6 + Math.random() * 10); kit.rock(v1, v2, 0.2 + Math.random() * 0.6, 2.5, 0.8, 16); }
          for (let i = 0; i < 12; i++) { v2.randomDirection(); v2.y = Math.abs(v2.y) * 0.4; kit.spawn('dust', v1, v2.multiplyScalar(5), '#2a1c16', 2 + Math.random() * 2, 2.5, { drag: 1.2, grow: 2, a: 0.55 }); }
          bi++;
        }
        // debris rains, smoke rises from the crater, embers drift
        if (dt > 0 && t > 9.0 && t < 11.5 && Math.random() < 0.6) { v1.set(IMPACT.x + (Math.random() - 0.5) * 36, 22 + Math.random() * 6, IMPACT.z + (Math.random() - 0.5) * 20); kit.rock(v1, v2.set(0, -10, 0), 0.15 + Math.random() * 0.35, 3, 0.7, 18); }
        if (dt > 0 && t > 9.4 && Math.random() < 0.6) { v1.copy(IMPACT).add(v2.set((Math.random() - 0.5) * 8, 0.5, (Math.random() - 0.5) * 8)); kit.spawn('dust', v1, v2.set(0, 2 + Math.random() * 2, 0), '#241a16', 3 + Math.random() * 2, 4, { drag: 0.3, grow: 2, a: 0.4 }); }
        if (dt > 0 && t > 9.4 && Math.random() < 0.9) { v1.copy(IMPACT).add(v2.set((Math.random() - 0.5) * 16, 0.3, (Math.random() - 0.5) * 16)); kit.spawn('glow', v1, v2.set(0, 1.5 + Math.random() * 2, 0), EMBER, 0.12, 2.4, { a: 0.8 }); }
      }
      return { update, dispose() { ctx.scene.remove(root); own.forEach(x => x.dispose && x.dispose()); } };
    },
  });
})();
