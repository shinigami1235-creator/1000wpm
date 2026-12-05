// The Packet Leviathan (sb-scene.js mounts it): a sea serpent of armoured packet segments that arcs in
// and out of an open sea under a storm. Data runs down its spine as light.
//   body        28 segments that follow the trail the head took (1 Dec 2026), each eased, bend-limited and kept
//               clear of the rest, so the head can rear, strike and dive while the body follows it like one heavy
//               serpent. Every segment has scutes, belly plates, a dorsal spine, a seam band and flank
//               lights; fins on every third one. The water ripples, foams and sprays where it crosses
//   weak point  the segment facing Art opens four plates round a white core; the decoy opens on a red one
//   lunge       swims up in front of Art, rears back with its jaws filling with light, then strikes:
//               the jaws close on Art's bot, or slam into the barrier and rebound
//   breach      (phase 2 on) dives, the sea boils under Art, then it bursts up in a column of water and
//               bites down on Art or the barrier, and falls back into the sea
//   tail sweep  (phase 3) the tail rises out of the sea beside Art and sweeps through him, or stops on
//               the barrier and rebounds
//   spit        the jaws open and packets fly one after another to Art; typed ones fly back into its face
//   burrow      (phase 2 on) dives through the floor, the floor flashes red under Art (the block word comes up with
//               it), bursts out jaws first, bites and carries on into the sea; the body runs one track through both holes
// Lures on its brow, gills and flank lights pulse at rest, it breathes, blinks and tracks Art.
// Phase 2 turns its lures and spines gold and stirs the sea; phase 3 cracks its armour with light and
// raises its spines. Phase breaks make it rear up and roar under lightning. On the kill it thrashes,
// the segments burst from the tail up and the head falls into the sea.
window.SuperModels = window.SuperModels || {};
SuperModels.leviathan = function (THREE, K, ctx) {
  const V = THREE.Vector3, Q = THREE.Quaternion;
  const { C, clamp, rnd } = K;
  const ease = x => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
  const easeIn = x => Math.pow(clamp(x, 0, 1), 2.2);
  const smooth = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
  const art = ctx.artPos;
  const G = K.geo;
  const sfx = (n, a) => ctx.sfx(n, a);
  const want = (n, x) => { if (ctx.want) ctx.want(n, x); };
  const group = new THREE.Group(), props = new THREE.Group();

  // ---------- materials ----------
  // (5 Dec 2026, Gid: "i can barely distinguish it from the environment ... too clunky") a pale steel back over a dark
  // underside and dark joints, with light lines along its length, so it reads against the dark sea
  const plateMat = K.armor({ env: 0.6, color: '#8494a2', seam: '#3ee6ff', seamK: 0.7, rim: '#ffffff', rimK: 0.6, metal: 0.45, rough: 0.3, scale: 1.4, density: 0.3 });
  const bellyMat = K.armor({ color: '#141b21', seam: '#3ee6ff', seamK: 0.35, rim: '#3ee6ff', rimK: 0.3, metal: 0.6, rough: 0.4, scale: 2.4, density: 0.2 });
  const finMat = K.armor({ color: '#10171c', seam: '#39ffd2', seamK: 0.9, rim: '#39ffd2', rimK: 0.7, metal: 0.55, rough: 0.35, scale: 2.2, density: 0.35 });
  const lineMat = K.own(new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, fog: false }));
  finMat.side = THREE.DoubleSide;
  const headMat = K.armor({ env: 0.6, color: '#8494a2', seam: '#3ee6ff', seamK: 0.8, rim: '#ffffff', rimK: 0.6, metal: 0.5, rough: 0.26, scale: 0.9, density: 0.3 });
  const headDark = K.armor({ color: '#141b21', seam: '#3ee6ff', seamK: 0.5, rim: '#3ee6ff', rimK: 0.4, metal: 0.6, rough: 0.35, scale: 1.2, density: 0.25 });
  const toothMat = K.own(new THREE.MeshStandardMaterial({ color: '#d5dde0', metalness: 0.3, roughness: 0.35, flatShading: true }));
  const glowMat = K.own(new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, fog: false }));
  const eyeMat = K.glow('#ff3b46', 4), eyeHot = K.glow('#ffffff', 4);
  const gillMat = K.glow('#3ee6ff', 1.6), lureMat = K.glow('#39ff88', 3), lureHalo = K.shellMat('#39ff88', 0.8);
  const throatMat = K.own(new THREE.MeshBasicMaterial({ color: C('#3ee6ff', 0.6), toneMapped: false }));
  const mawMat = K.own(new THREE.MeshBasicMaterial({ color: '#05080a' }));

  // ---------- geometry helpers ----------
  // plates laid on a segment's surface: angle a round its axis (0 is the back), tilted so the back edge lifts
  const onRing = (g, a, rad, y, tilt) => [g, [Math.sin(a) * rad, y, Math.cos(a) * rad], [-tilt, a, 0, 'YXZ']];
  const lathe = (pts, n) => { const g = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), n); const x = g.toNonIndexed(); g.dispose(); x.computeVertexNormals(); return G.own(x); };
  // narrow a shape toward +x (fins)
  function taperX(g, len, f, sweep = 0) {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const u = clamp(p.getX(i) / len, 0, 1); p.setY(i, p.getY(i) * (1 + (f - 1) * u) - sweep * u * u); }
    g.computeVertexNormals(); return g;
  }

  // ---------- one body segment, in its own frame: +y toward the head, +z the back, x the flanks ----------
  // Unit radius, 1.5 long. The rope stretches each one to reach the next, so they overlap a little.
  // a thick curved shell round the axis, from angle phi0 (0 is the back) across phiLen, bevelled at both ends
  const shellArc = (r0, r1, y0, y1, phi0, phiLen, n) => {
    const g = new THREE.LatheGeometry([[r0, y0 + 0.05], [r1 - 0.03, y0], [r1, y0 + 0.1], [r1 + 0.02, y1 - 0.16], [r1 - 0.04, y1], [r0, y1 - 0.03], [r0, y0 + 0.05]].map(([r, y]) => new THREE.Vector2(r, y)), n, phi0, phiLen);
    const x = g.toNonIndexed(); g.dispose(); x.computeVertexNormals(); return G.own(x);
  };
  const SHB = 1.0, FL0 = 1.1, FL1 = 2.05, BL = Math.PI - 0.72;   // where the back shell, the flank shells and the belly end
  const segCore = lathe([[0.56, -0.75], [0.84, -0.62], [0.9, -0.3], [0.9, 0.3], [0.84, 0.62], [0.56, 0.75]], 14);
  const hubGeo = G.own(new THREE.CylinderGeometry(0.24, 0.27, 0.1, 12).rotateX(Math.PI / 2));
  const segArmor = G.merge([
    [segCore],
    [shellArc(0.88, 1.06, -0.7, 0.72, -SHB, SHB * 2, 12)],
    [shellArc(0.88, 1.0, -0.62, 0.62, FL0, FL1 - FL0, 6)], [shellArc(0.88, 1.0, -0.62, 0.62, -FL1, FL1 - FL0, 6)],
    onRing(hubGeo, 1.58, 1.02, 0, 0), onRing(hubGeo, -1.58, 1.02, 0, 0),
  ]);
  const conduit = G.own(new THREE.CylinderGeometry(0.075, 0.075, 1.4, 6));
  const segBelly = G.merge([[shellArc(0.84, 0.95, -0.66, 0.66, BL, (Math.PI - BL) * 2, 8)], onRing(conduit, Math.PI - 0.42, 0.97, 0, 0), onRing(conduit, Math.PI + 0.42, 0.97, 0, 0)]);
  // the light lines: one down the back and two each side in the seams between the shells, so the body draws long
  // continuous lines from head to tail; a lit ring round each flank hub
  const segGlow = (() => {
    const line = (w, len) => G.own(new THREE.BoxGeometry(w, len, 0.05));
    const ring = G.own(new THREE.TorusGeometry(0.19, 0.032, 4, 16));
    const p = [onRing(line(0.08, 1.38), 0, 1.075, 0, 0)];
    for (const sd of [-1, 1]) p.push(onRing(line(0.07, 1.3), sd * (SHB + FL0) / 2, 0.93, 0, 0), onRing(line(0.06, 1.1), sd * (FL1 + BL) / 2, 0.92, 0, 0), onRing(ring, sd * 1.58, 1.08, 0, 0));
    return G.merge(p);
  })();
  // a thin dorsal blade swept toward the tail (in place of the old spikes)
  const spineGeo = (() => {
    const g = G.own(new THREE.BoxGeometry(0.07, 1.1, 0.9, 1, 2, 3)).translate(0, 0, 0.45), q2 = g.attributes.position;
    for (let i = 0; i < q2.count; i++) { const u = q2.getZ(i) / 0.9; q2.setY(i, q2.getY(i) * (1 - 0.75 * u) - u * 0.6); }
    const x = g.toNonIndexed(); x.computeVertexNormals(); return G.own(x);
  })();
  const finGeo = (() => {
    const mem = taperX(G.own(new THREE.BoxGeometry(2.2, 1.4, 0.05, 3, 1, 1)).translate(1.1, -0.35, 0), 2.2, 0.25, 0.9);
    const ribs = [0, 2].map(k => [G.horn(2.3 - k * 0.35, 0.09, 0.2, 4, 4), [0, 0.2 - k * 0.32, 0], [0, Math.PI / 2, -0.15 - k * 0.32, 'ZYX']]);
    return G.merge([[mem], ...ribs]);
  })();
  const flukeGeo = (() => {
    const blade = sd => { const g = G.cbox(0.12, 1.6, 3.4, 0.04, 1, 1, 1); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const z = p.getZ(i) + 1.7, u = z / 3.4; p.setZ(i, sd * z); p.setY(i, p.getY(i) * (1 - u * 0.8) - u * u * 2.4); } g.computeVertexNormals(); return g; };
    return G.merge([[blade(1)], [blade(-1)], [G.cbox(0.16, 2.4, 0.6, 0.06, 1, 1), [0, -0.8, 0]]]);
  })();

  // ---------- the body ----------
  const SEG = 28, GAPU = 0.165;
  const inst = (geo, mat, n) => { const m = new THREE.InstancedMesh(geo, mat, n); m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); group.add(m); return m; };
  const segs = inst(segArmor, plateMat, SEG), bellies = inst(segBelly, bellyMat, SEG), glows = inst(segGlow, glowMat, SEG);
  // the joint between two plates (5 Dec 2026, Gid): a narrow ribbed sleeve, unit length along +y, that stretches and bends
  // while the plates either side stay rigid
  const jointGeo = lathe([[0.62, -0.5], [0.5, -0.36], [0.56, -0.2], [0.46, 0], [0.56, 0.2], [0.5, 0.36], [0.62, 0.5]], 10);
  const joints = inst(jointGeo, bellyMat, SEG);
  // three pistons across each joint (the flanks and the back), stretching with it
  const pistons = inst(G.merge([0, 1.58, -1.58].map(a => onRing(G.own(new THREE.CylinderGeometry(a ? 0.07 : 0.06, a ? 0.07 : 0.06, 1, 6)), a, a ? 0.66 : 0.68, 0, 0))), plateMat, SEG);
  // ---------- what each phase brings (5 Dec 2026, Gid: "give me something new per phase ... final phase best intensity") ----------
  //   phase 1  the open sea: the joints show a faint seam of light
  //   phase 2  the storm: rain over the arena, lightning more often, gold pulses running down the joints from the head
  //   phase 3  the maelstrom: heavy rain, a whirlpool turning in the middle of the sea, the joints burn and flicker hot,
  //            lightning strikes the water round Art, and it calls lightning down on Art's bot (the 'storm' attack)
  const jointBand = new THREE.InstancedMesh(K.own(new THREE.CylinderGeometry(1, 1, 1, 12, 1, true)), K.own(new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, side: THREE.DoubleSide })), SEG);
  jointBand.frustumCulled = false; jointBand.instanceMatrix.setUsage(THREE.DynamicDrawUsage); jointBand.setColorAt(0, new THREE.Color()); group.add(jointBand);
  const NRAIN = 700;
  const rain = new THREE.InstancedMesh(K.own(new THREE.BoxGeometry(0.035, 1.8, 0.035)), K.own(new THREE.MeshBasicMaterial({ color: '#a8dcff', transparent: true, opacity: 0.32, depthWrite: false, fog: false })), NRAIN);
  rain.frustumCulled = false; rain.instanceMatrix.setUsage(THREE.DynamicDrawUsage); rain.count = 0; props.add(rain);
  const rainP = Array.from({ length: NRAIN }, () => new V((Math.random() - 0.5) * 100, Math.random() * 42, -70 + Math.random() * 90));
  let rainK = 0, whirlK = 0, stormT = 4, vortexK = 0, whirlT = 0, whirlR = 0;
  const whirlMat = K.own(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide,
    uniforms: { uT: { value: 0 }, uA: { value: 0 }, uC: { value: new THREE.Color('#ff4da6') } },
    vertexShader: 'varying vec2 vU; void main() { vU = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uT, uA; uniform vec3 uC; varying vec2 vU;
      void main() { float r = length(vU); if (r > 1.0) discard; float a = atan(vU.y, vU.x);
        float arms = sin(a * 4.0 + log(r + 0.02) * 9.0 + uT * 2.6); float s = smoothstep(0.55, 1.0, arms) * smoothstep(1.0, 0.25, r) * smoothstep(0.02, 0.18, r);
        float eye = smoothstep(0.22, 0.0, r) * 0.6; gl_FragColor = vec4(uC * (s * 1.4 + eye), (s * 0.55 + eye * 0.5) * uA); }` }));
  // the water tornado (5 Dec 2026, Gid: "summons a water tornado the bots need to escape from", then "better detail"):
  // three nested funnels of spinning water 28 tall, each turning at its own speed, the whole column swaying and bending as
  // it goes; a ring of churned foam where it meets the sea, a dark storm cap turning at the top, and spray spiralling up it
  const twVert = `uniform float uT, uBend; varying vec2 vU; varying float vF;
    void main() { vU = uv; vec3 p = position; float y = p.y / 28.0;
      p.x += sin(y * 3.2 + uT * 1.3) * y * uBend + sin(y * 9.0 - uT * 4.0) * 0.25;
      p.z += cos(y * 2.6 + uT * 1.1) * y * uBend * 0.7;
      vec4 wp = modelViewMatrix * vec4(p, 1.0); vF = abs(dot(normalize(normalMatrix * normal), normalize(-wp.xyz)));
      gl_Position = projectionMatrix * wp; }`;
  const twLayer = (twist, speed, col, alpha) => K.own(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide,
    uniforms: { uT: { value: 0 }, uA: { value: 0 }, uBend: { value: 3 } },
    vertexShader: twVert,
    fragmentShader: `uniform float uT, uA; varying vec2 vU; varying float vF;
      float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main() {
        float s = fract(vU.x * ${twist.toFixed(1)} + vU.y * 3.0 - uT * ${speed.toFixed(2)});
        float st = smoothstep(0.0, 0.18, s) * smoothstep(0.55, 0.25, s);
        float fine = smoothstep(0.6, 1.0, fract(vU.x * ${(twist * 4).toFixed(1)} + vU.y * 9.0 - uT * ${(speed * 1.7).toFixed(2)}));
        float n = h(floor(vec2(vU.x * 60.0, vU.y * 40.0 - uT * 30.0)));
        float h0 = smoothstep(0.0, 0.06, vU.y) * smoothstep(1.0, 0.8, vU.y);
        float rim = pow(1.0 - vF, 1.5);
        float a = (0.04 + st * 0.22 + fine * 0.12 + step(0.97, n) * 0.25 + rim * 0.18) * h0 * uA * ${alpha.toFixed(2)};
        gl_FragColor = vec4(mix(vec3(${col}), vec3(0.85, 0.97, 1.0), st * 0.6 + fine * 0.3), a); }` }));
  const twProfile = (r0, r1, k) => K.own(new THREE.LatheGeometry(Array.from({ length: 24 }, (_, i) => { const y = i / 23; return new THREE.Vector2(r0 + Math.pow(y, k) * r1, y * 28); }), 40, 24));
  const twister = new THREE.Group(); twister.visible = false; props.add(twister);
  const twLayers = [
    new THREE.Mesh(twProfile(1.6, 9.0, 1.7), twLayer(5, 1.3, '0.25, 0.55, 0.75', 1.0)),
    new THREE.Mesh(twProfile(1.1, 6.2, 1.5), twLayer(7, 2.1, '0.3, 0.7, 0.9', 1.1)),
    new THREE.Mesh(twProfile(0.6, 3.4, 1.3), twLayer(4, 3.2, '0.5, 0.85, 1.0', 1.3)),
  ];
  for (const m of twLayers) twister.add(m);
  // the dark core, so the funnel has body against the sky
  const twCore = new THREE.Mesh(twProfile(0.5, 3.0, 1.3), K.own(new THREE.MeshBasicMaterial({ color: '#061a24', transparent: true, opacity: 0.5, depthWrite: false })));
  twister.add(twCore);
  // foam churned up where it meets the sea, and the storm cap
  const twFoamMat = K.own(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide,
    uniforms: { uT: { value: 0 }, uA: { value: 0 } },
    vertexShader: 'varying vec2 vU; void main() { vU = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uT, uA; varying vec2 vU;
      void main() { float r = length(vU); if (r > 1.0) discard; float a = atan(vU.y, vU.x);
        float arms = smoothstep(0.3, 1.0, sin(a * 7.0 + r * 10.0 - uT * 6.0)) + smoothstep(0.7, 1.0, sin(a * 13.0 - r * 6.0 - uT * 9.0)) * 0.6;
        float ring = smoothstep(0.15, 0.35, r) * smoothstep(1.0, 0.55, r);
        gl_FragColor = vec4(vec3(0.8, 0.95, 1.0) * (arms * 0.8 + 0.2), (arms * 0.5 + 0.12) * ring * uA); }` }));
  const twFoam = new THREE.Mesh(K.own(new THREE.PlaneGeometry(1, 1)), twFoamMat); twFoam.rotation.x = -Math.PI / 2; twFoam.position.y = 0.12; twFoam.scale.setScalar(16); twister.add(twFoam);
  const twCap = new THREE.Mesh(K.own(new THREE.TorusGeometry(9, 3.2, 8, 28)), K.own(new THREE.MeshBasicMaterial({ color: '#0d2430', transparent: true, opacity: 0.6, depthWrite: false })));
  twCap.rotation.x = Math.PI / 2; twCap.position.y = 28; twCap.scale.set(1, 1, 0.45); twister.add(twCap);
  let twK = 0, twSpin = 0, stareSlow = 0; const twPos = new V();
  const whirl = new THREE.Mesh(K.own(new THREE.PlaneGeometry(1, 1)), whirlMat); whirl.rotation.x = -Math.PI / 2; whirl.position.set(0, 0.06, -10); whirl.scale.setScalar(36); whirl.visible = false; props.add(whirl);
  const spines = inst(spineGeo, finMat, SEG), fins = inst(finGeo, finMat, SEG * 2);
  glows.setColorAt(0, new THREE.Color()); glows.instanceColor.setUsage(THREE.DynamicDrawUsage);
  const fluke = new THREE.Mesh(flukeGeo, finMat); fluke.matrixAutoUpdate = false; group.add(fluke);
  const flukeEdge = new THREE.Mesh(G.merge([[G.cbox(0.05, 0.08, 3.2, 0.02), [0, -1.25, 1.75], [0.62, 0, 0]], [G.cbox(0.05, 0.08, 3.2, 0.02), [0, -1.25, -1.75], [-0.62, 0, 0]]]), lureMat);
  fluke.add(flukeEdge);

  // ---------- the head: +z forward, +y up ----------
  const HS = 1.95;   // (5 Dec 2026) up from 1.5 so the head holds its own against the Meshy body
  const head = new THREE.Group(); group.add(head);
  const skull = new THREE.Group(); skull.scale.setScalar(HS); head.add(skull);
  const lures = [];
  {
    const p = [], dk = [], ln = [];
    // (5 Dec 2026, Gid: "a worm with a duck head") a sea-dragon's head: a narrow snout that tapers to a point, brow
    // ridges angled down over the eyes, horns swept back and up, frills off the cheeks, a lit line down the nose
    p.push([G.rock(1.5, 1, 0.03, 0.95, 0.78, 1.35, 4), [0, 0.55, -0.5]]);   // cranium
    p.push([G.taperZ(G.rock(1.15, 1, 0.02, 0.8, 0.5, 2.4, 2), 6, 0.3, 0.55, 0.15), [0, 0.4, 2.5]]);   // snout
    p.push([G.taperZ(G.cbox(0.55, 0.34, 4.6, 0.1), 4.6, 0.3, 0.6, 0.2), [0, 1.0, 2.1], [0.1, 0, 0]]);   // nose ridge
    for (const sd of [-1, 1]) {
      dk.push([G.taperZ(G.cbox(0.34, 0.28, 1.9, 0.06), 1.9, 0.4, 0.6, 0), [sd * 0.72, 1.22, 1.55], [0.22, sd * -0.18, sd * 0.42]]);   // brow ridge over the eye
      dk.push([G.horn(4.2, 0.3, 0.6, 5, 7), [sd * 0.72, 1.3, -0.9], [-0.55, Math.PI + sd * 0.38, sd * 0.22]]);   // horns, swept back and up
      dk.push([G.horn(2.2, 0.18, 0.4, 4, 4), [sd * 1.0, 0.95, -1.2], [-0.2, Math.PI + sd * 0.7, sd * 0.3]]);
      dk.push([G.taperZ(G.cbox(0.08, 1.4, 2.4, 0.03, 0.35, 1), 2.4, 0.35, 1, 0), [sd * 1.25, 0.55, -1.0], [0.1, sd * 0.55, sd * 0.45]]);   // cheek frills
      p.push([G.taperZ(G.cbox(0.2, 0.62, 1.9, 0.05), 1.9, 0.5, 0.6, 0), [sd * 1.02, 0.3, 0.9], [0, sd * 0.18, 0]]);   // cheek plate
      dk.push([G.cbox(0.16, 0.12, 0.4, 0.04), [sd * 0.2, 0.72, 5.0], [0.3, 0, 0]]);   // nostril
      dk.push([hubGeo, [sd * 1.2, 0.32, -0.2], [0, sd * Math.PI / 2, 0]]);   // jaw servo
      ln.push([G.own(new THREE.TorusGeometry(0.19, 0.03, 4, 16)), [sd * 1.26, 0.32, -0.2], [0, sd * Math.PI / 2, 0]]);
      ln.push([G.own(new THREE.BoxGeometry(0.05, 0.05, 3.0)), [sd * 0.86, 0.55, 2.5], [0.03, sd * 0.17, 0]]);   // a line along each cheek
      ln.push([G.own(new THREE.BoxGeometry(0.05, 0.05, 1.6)), [sd * 0.86, 1.1, 0.75], [0.12, sd * 0.45, sd * 0.3]]);   // the visor, back from each eye
    }
    ln.push([G.own(new THREE.BoxGeometry(0.06, 0.05, 4.2)), [0, 1.18, 2.2], [0.1, 0, 0]]);   // down the nose ridge
    skull.add(new THREE.Mesh(G.merge(dk), headDark));
    skull.add(new THREE.Mesh(G.merge(ln), lineMat));
    skull.add(new THREE.Mesh(G.merge(p), headMat));
    const t = [];
    for (const sd of [-1, 1]) for (let i = 0; i < 8; i++) { const z = 1.0 + i * 0.6, w = 0.95 - i * 0.085; t.push([G.tooth(i === 6 ? 1.1 : 0.55, i === 6 ? 0.16 : 0.1), [sd * w, -0.1 - z * 0.03, z]]); }
    skull.add(new THREE.Mesh(G.merge(t), toothMat));
    // gill slits glow on the cheeks; the gills pulse as it breathes
    const gl = [];
    for (const sd of [-1, 1]) for (let k = 0; k < 3; k++) gl.push([G.cbox(0.06, 0.62 - k * 0.08, 0.1, 0.02), [sd * 1.36, 0.25, -0.55 - k * 0.32], [0, sd * 0.35, 0]]);
    skull.add(new THREE.Mesh(G.merge(gl), gillMat));
    // the roof of the mouth, dark, with the throat's glow along it
    skull.add(new THREE.Mesh(G.taperZ(G.cbox(1.6, 0.08, 4.4, 0.03), 4.4, 0.5, 1, 0.2), mawMat).translateY(-0.05).translateZ(2.4));
    const throat = new THREE.Mesh(G.taperZ(G.cbox(0.7, 0.08, 3.6, 0.03), 3.6, 0.45, 1, 0.2), throatMat); throat.position.set(0, -0.12, 2.0); skull.add(throat);
    // lures: two stalks from the brow with glowing bulbs, swaying on their own
    for (const sd of [-1, 1]) {
      const g = new THREE.Group(); g.position.set(sd * 0.55, 1.45, 0.9); skull.add(g);
      const len = 3.6, bend = -1.1;
      const stalk = new THREE.Mesh(G.horn(len, 0.11, bend, 5, 8), headDark); g.add(stalk);
      const tip = new V(0, (1 - Math.cos(bend)) / bend * len, Math.sin(bend) / bend * len);
      const bulb = new THREE.Mesh(G.own(new THREE.IcosahedronGeometry(0.26, 1)), lureMat); bulb.position.copy(tip); g.add(bulb);
      const halo = new THREE.Mesh(G.own(new THREE.IcosahedronGeometry(0.42, 2)), lureHalo); bulb.add(halo);
      lures.push({ g, sd, bulb, halo, sw: 0, swV: 0 });
    }
    const eyes = [];
    for (const sd of [-1, 1]) { const e = new THREE.Mesh(G.own(new THREE.OctahedronGeometry(0.32, 0)), eyeMat); e.scale.set(1.5, 0.5, 1); e.position.set(sd * 0.86, 0.98, 1.45); e.rotation.set(0, sd * 0.55, sd * -0.42); skull.add(e); eyes.push(e); }
    skull.userData.eyes = eyes;
  }
  const eyes = skull.userData.eyes;
  const jaw = new THREE.Group(); jaw.position.set(0, -0.35, -0.2); skull.add(jaw);
  {
    const p = [[G.taperZ(G.cbox(1.7, 0.5, 5.6, 0.12), 5.6, 0.3, 0.7, -0.1), [0, -0.25, 2.6]]];
    for (const sd of [-1, 1]) {
      p.push([G.horn(1.6, 0.22, -0.3, 4, 3), [sd * 0.9, -0.5, 0.2], [0.4, Math.PI + sd * 0.5, 0]]);
      p.push([G.horn(2.6, 0.1, -1.1, 4, 6), [sd * 0.6, -0.45, 3.6], [1.2, sd * 0.25, 0]]);   // barbels
      p.push([G.cbox(0.2, 0.36, 2.6, 0.05), [sd * 0.92, -0.15, 2.0], [0, sd * 0.06, 0]]);   // jaw plates
    }
    jaw.add(new THREE.Mesh(G.merge(p), headDark));
    const t = [];
    for (const sd of [-1, 1]) for (let i = 0; i < 7; i++) t.push([G.tooth(i === 5 ? 0.8 : 0.45, 0.09), [sd * (0.72 - i * 0.085), 0.12, 0.8 + i * 0.62], [Math.PI, 0, 0]]);
    jaw.add(new THREE.Mesh(G.merge(t), toothMat));
    jaw.add(new THREE.Mesh(G.taperZ(G.cbox(1.2, 0.06, 3.8, 0.02), 3.8, 0.5, 1, 0), throatMat).translateY(0.02).translateZ(2.3));
  }
  // ---------- the Meshy head (5 Dec 2026, Gid's "Ironfang" concept; tools: /tmp build.py notes in claude/stormtyper-superboss-rework-5dec.md) ----------
  // assets/bosses/leviathan-head.glb: skull, jaw (its origin at the hinge), frills, socket and two horns, in a frame with
  // the socket's face at the origin, +z to the snout and the whole length 1. It replaces the code-built skull and jaw once
  // it loads; the eyes, lures and throat glow stay code. window.__levCodeHead keeps the old head.
  let modelJaw = null;
  if (!window.__levCodeHead) Promise.all([import('three/addons/loaders/GLTFLoader.js')]).then(([{ GLTFLoader }]) => new GLTFLoader().loadAsync('assets/bosses/leviathan-head.glb')).then(g => {
    const m = g.scene, S = 14.6 / HS;
    m.scale.setScalar(S); m.position.set(0, 0.4, -1.9); skull.add(m);
    m.traverse(o => {
      if (!o.isMesh) return;
      o.geometry.deleteAttribute('color'); K.own(o.geometry);
      const n = o.name.toLowerCase();
      o.material = n.includes('skull') || n.includes('jaw') ? headMat : headDark;
      if (n.includes('jaw')) modelJaw = o;
      if (n.includes('socket')) o.material = headMat;   // pale like the skull: dark it read as a black cage behind the head
    });
    for (const c of skull.children) if (c.isMesh && c !== m && !eyes.includes(c) && c.material !== throatMat) c.visible = false;
    for (const c of jaw.children) c.visible = false;
    // the eyes into the model's sockets
    for (const e of eyes) e.position.set(Math.sign(e.position.x) * 0.68, 0.96, 2.16);
  }).catch(e => console.warn('leviathan head model', e));
  // ---------- the Meshy body segment (5 Dec 2026): assets/bosses/leviathan-segment.glb ----------
  // Shell, front dome, back, dorsal blade and both side fins merged into one piece in the segment frame (x flank, +y toward
  // the head, +z the back, unit radius, 4.7 radii long). It replaces the code-built plates on every segment: scaled to 0.7
  // of the segment's radius and shortened a little so neighbours overlap at the domes. window.__levCodeBody keeps the old body.
  const SEGS = window.__levSegS || 0.7, SEGY = window.__levSegY || 0.8, FINROOT = [0.886, 0.28, -0.309];
  const finSkin = K.armor({ env: 0.6, color: '#8494a2', seam: '#3ee6ff', seamK: 0.8, rim: '#ffffff', rimK: 0.6, metal: 0.5, rough: 0.26, scale: 0.9, density: 0.3 });
  finSkin.side = THREE.DoubleSide;
  let finModel = false;
  if (!window.__levCodeBody) import('three/addons/loaders/GLTFLoader.js').then(({ GLTFLoader }) => new GLTFLoader().loadAsync('assets/bosses/leviathan-segment.glb')).then(g => {
    let geo = null, fg = null;
    g.scene.traverse(o => { if (o.isMesh && o.name === 'segment') geo = o.geometry; if (o.isMesh && o.name === 'fin') fg = o.geometry; });
    if (!geo || !fg) return;
    for (const x of [geo, fg]) if (x.attributes.color) x.deleteAttribute('color');
    const s = SEGS, ky = SEGY;
    geo.scale(s, s * ky, s); geo.computeVertexNormals(); K.own(geo); K.own(fg);
    segs.geometry = geo; segs.material = headMat;
    // the side fins: one Meshy fin, its root at the origin, mirrored for the right side (so both sides of it must draw)
    fins.geometry = fg; fins.material = finSkin;
    // the tail fan: four of the same fins spread up and down, swept back
    fluke.geometry = G.merge([-1.45, -0.85, 0.85, 1.45].map(a => [fg, [0, 0, 0], [0, a, 0], [1.35, 1.35, 1.35]]));
    fluke.material = finSkin; flukeEdge.visible = false;
    for (const m of [bellies, glows, joints, pistons, spines]) m.visible = false;
    finModel = true;
  }).catch(e => console.warn('leviathan segment model', e));
  const MOUTH = new V(0, -0.45, 5.4).multiplyScalar(HS);   // between the jaws, in the head's frame
  const SOCKET = new V(0, 0.4, -1.9).multiplyScalar(HS);   // where the neck joins

  // ---------- the weak point and the decoy: four plates open round a core ----------
  function opener(coreHex) {
    const g = new THREE.Group(); g.matrixAutoUpdate = false; g.visible = false; group.add(g);
    const core = new THREE.Mesh(G.own(new THREE.IcosahedronGeometry(0.42, 1)), K.glow(coreHex, 2.2)); core.position.set(0, 0, 1.02); g.add(core);
    const halo = new THREE.Mesh(G.own(new THREE.IcosahedronGeometry(0.6, 2)), K.shellMat(coreHex, 0.9)); core.add(halo);
    const petals = [0, 1, 2, 3].map(k => {
      const piv = new THREE.Object3D(); piv.position.set(Math.cos(k * Math.PI / 2 + Math.PI / 4) * 0.25, Math.sin(k * Math.PI / 2 + Math.PI / 4) * 0.25, 1.12); g.add(piv);
      const m = new THREE.Mesh(G.cbox(0.8, 0.7, 0.12, 0.04, 1, 1), plateMat); m.position.set(0.38, 0, 0); piv.add(m);
      return { piv, a: k * Math.PI / 2 + Math.PI / 4 };
    });
    return { g, core, halo, petals, open: 0, i: -1, mat: core.material, hex: coreHex };
  }
  const weakR = opener('#ffffff'), decoyR = opener('#ff4d5e');

  // ---------- the sea: ripples and foam where the body crosses it ----------
  const NR = 24;
  const ripGeo = G.own(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2));
  const aAge = new Float32Array(NR).fill(1), aK = new Float32Array(NR), aSeed = new Float32Array(NR);
  ripGeo.setAttribute('aAge', new THREE.InstancedBufferAttribute(aAge, 1).setUsage(THREE.DynamicDrawUsage));
  ripGeo.setAttribute('aK', new THREE.InstancedBufferAttribute(aK, 1).setUsage(THREE.DynamicDrawUsage));
  ripGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(aSeed, 1));
  const ripMat = K.own(new THREE.ShaderMaterial({
    uniforms: { uC: { value: C('#bfefff') } },
    vertexShader: `attribute float aAge; attribute float aK; attribute float aSeed; varying vec2 vP; varying float vAge; varying float vK; varying float vSeed;
      void main(){ vP = position.xz; vAge = aAge; vK = aK; vSeed = aSeed; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 uC; varying vec2 vP; varying float vAge; varying float vK; varying float vSeed;
      void main(){ if (vAge >= 1.0) discard;
        float r = length(vP);
        float R = 0.12 + vAge * 0.85, w = 0.05 + vAge * 0.06;
        float foamOn = 1.0 - smoothstep(0.0, 0.35, vAge);
        if (r > 1.0 || (abs(r - R) > w * 2.5 && abs(r - R * 0.62) > 0.12 && (r > 0.55 || foamOn <= 0.0))) discard;
        float a = atan(vP.y, vP.x);
        float n = 0.65 + 0.35 * sin(a * 9.0 + vSeed * 7.0) * sin(a * 4.0 - vSeed * 3.0 + vAge * 4.0);
        float d1 = (r - R) / w, d2 = (r - R * 0.62) / 0.05;
        float ring = exp(-d1 * d1) * n + exp(-d2 * d2) * 0.45 * step(0.15, vAge);
        float foam = smoothstep(0.55, 0.0, r) * foamOn * (0.5 + 0.5 * sin(vP.x * 23.0 + vSeed) * sin(vP.y * 19.0 - vSeed));
        float k = 1.0 - vAge;
        float f = (ring + foam * 0.7) * k * sqrt(k) * vK * smoothstep(1.0, 0.92, r);
        gl_FragColor = vec4(uC * f, 1.0); }`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  const ripples = new THREE.InstancedMesh(ripGeo, ripMat, NR); ripples.frustumCulled = false; ripples.renderOrder = 3; ripples.instanceMatrix.setUsage(THREE.DynamicDrawUsage); group.add(ripples);
  const ripLife = new Float32Array(NR).fill(1), ripSize = new Float32Array(NR), ripPos = Array.from({ length: NR }, () => new V());
  // foam collars: a churning ring that stays round the body wherever it pierces the surface
  const NC = 10;
  const colGeo = G.own(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2));
  const cAge = new Float32Array(NC).fill(0.12), cK = new Float32Array(NC), cSeed = new Float32Array(NC);
  colGeo.setAttribute('aAge', new THREE.InstancedBufferAttribute(cAge, 1));
  colGeo.setAttribute('aK', new THREE.InstancedBufferAttribute(cK, 1).setUsage(THREE.DynamicDrawUsage));
  colGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(cSeed, 1).setUsage(THREE.DynamicDrawUsage));
  const collars = new THREE.InstancedMesh(colGeo, ripMat, NC); collars.frustumCulled = false; collars.renderOrder = 3; collars.instanceMatrix.setUsage(THREE.DynamicDrawUsage); group.add(collars);
  let nCol = 0;
  let ripNext = 0;
  function ripple(at, size, k = 1, life = 1.4) {
    const i = ripNext; ripNext = (ripNext + 1) % NR;
    aAge[i] = 0; ripLife[i] = life; ripSize[i] = size; aK[i] = k; aSeed[i] = Math.random() * 10; ripPos[i].set(at.x, 0.07, at.z);
  }
  // the breach: the sea boils under Art, then a column of water bursts up with a crown of spray
  const sprayMat = K.own(new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uA: { value: 0 }, uC: { value: C('#7fd8ee') } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uT; uniform float uA; uniform vec3 uC; varying vec2 vUv;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main(){ float col = floor(vUv.x * 48.0); float sp = 0.6 + h(vec2(col, 1.0)) * 0.8;
        float streak = smoothstep(0.35, 1.0, sin((vUv.y * 6.0 - uT * 5.0 * sp) + h(vec2(col, 2.0)) * 6.28) * 0.5 + 0.5);
        float top = smoothstep(1.0, 0.55 + h(vec2(col, 3.0)) * 0.4, vUv.y);
        float gap = step(0.35, h(vec2(col, 5.0)));
        float a = (0.08 + streak * 0.6 * gap) * top * uA * (0.5 + 0.5 * h(vec2(col, 4.0)));
        gl_FragColor = vec4(uC * a, 1.0); }`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  }));
  const column = new THREE.Mesh(G.own(new THREE.CylinderGeometry(1.0, 1.6, 1, 32, 1, true).translate(0, 0.5, 0)), sprayMat); column.visible = false; column.renderOrder = 5; group.add(column);
  const crownMat = sprayMat.clone(); K.own(crownMat);
  const crown = new THREE.Mesh(G.own(new THREE.CylinderGeometry(3.2, 1.6, 1, 32, 1, true).translate(0, 0.5, 0)), crownMat); crown.visible = false; crown.renderOrder = 5; group.add(crown);
  // the finisher's light pillars (Gid, 1 Dec 2026): a thin beam of white light rises out of each segment the blade has cut,
  // a hot white core and a faint cool edge (bright only where the beam faces the camera, so it reads as a line, not a fog)
  const pilGeo = G.own(new THREE.CylinderGeometry(1, 1, 1, 12, 1, true).translate(0, 0.5, 0));
  const pilA = new Float32Array(28);
  pilGeo.setAttribute('aK', new THREE.InstancedBufferAttribute(pilA, 1).setUsage(THREE.DynamicDrawUsage));
  const pilMat = K.own(new THREE.ShaderMaterial({
    vertexShader: `attribute float aK; varying float vK; varying float vY; varying float vF;
      void main(){ vK = aK; vY = uv.y; mat4 m = modelMatrix * instanceMatrix; vec4 wp = m * vec4(position, 1.0);
        vec3 n = normalize(mat3(m) * normal); vF = abs(dot(n, normalize(cameraPosition - wp.xyz)));
        vK *= clamp((length(cameraPosition - wp.xyz) - 6.0) / 16.0, 0.3, 1.0);   // dimmer close to the camera, where a beam is wide on screen and would bloom into a haze
        gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: `varying float vK; varying float vY; varying float vF;
      void main(){ float core = pow(vF, 7.0), edge = pow(vF, 1.6) * 0.22;
        float v = smoothstep(0.0, 0.05, vY) * pow(1.0 - vY, 1.4);
        vec3 c = vec3(1.0) * core * 1.15 + vec3(0.55, 0.8, 1.0) * edge;
        gl_FragColor = vec4(c * v * vK, 1.0); }`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  const pillars = new THREE.InstancedMesh(pilGeo, pilMat, 28); pillars.frustumCulled = false; pillars.renderOrder = 6; pillars.count = 0; pillars.visible = false; pillars.instanceMatrix.setUsage(THREE.DynamicDrawUsage); group.add(pillars);
  const boilMat = K.own(new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uA: { value: 0 }, uC: { value: C('#9fe8ff') }, uHot: { value: C('#ff4d5e') } },
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uT; uniform float uA; uniform vec3 uC; uniform vec3 uHot; varying vec2 vP;
      void main(){ float r = length(vP); float a = atan(vP.y, vP.x);
        float sw = sin(a * 3.0 + r * 9.0 - uT * 5.0) * 0.5 + 0.5;
        float foam = smoothstep(0.7, 0.98, sw) * smoothstep(1.0, 0.25, r) * smoothstep(0.05, 0.3, r);
        float bub = smoothstep(0.85, 1.0, sin(vP.x * 31.0 + uT * 7.0) * sin(vP.y * 27.0 - uT * 6.0)) * smoothstep(0.9, 0.1, r);
        float dark = smoothstep(1.0, 0.0, r) * 0.6;
        float wob = sin(a * 5.0 + uT * 2.0) * 0.04 + sin(a * 11.0 - uT * 3.0) * 0.025;
        float rim = exp(-pow((r - 0.78 - wob) / 0.07, 2.0)) * (0.55 + 0.45 * sin(a * 7.0 - uT * 4.0 + sin(a * 3.0) * 2.0));
        vec3 c = mix(vec3(0.0, 0.02, 0.03), uC * 1.1, clamp(foam + bub + rim, 0.0, 1.0)) + uHot * smoothstep(0.8, 0.0, r) * 0.25 * (0.6 + 0.4 * sin(uT * 14.0));
        gl_FragColor = vec4(c, clamp(dark + foam + bub * 0.8 + rim, 0.0, 1.0) * uA * smoothstep(1.0, 0.9, r)); }`,
    transparent: true, depthWrite: false,
  }));
  const boil = new THREE.Mesh(G.own(new THREE.CircleGeometry(1, 48)), boilMat); boil.rotation.x = -Math.PI / 2; boil.visible = false; boil.renderOrder = 2; group.add(boil);
  // ---------- the burrow strike (30 Nov 2026, Gid): it dives head first through the sea floor, the warning flashes under
  // Art's bot, and it bursts up under it jaws first. Two decals on the floor: where it went in (a broken hole with
  // its cracks) and under the bot (the flash, then cracks that run out from the middle, then the hole it bursts from).
  //   uGrow  how far the cracks have run (0..1)   uFlash the warning strobe (0..1)   uHole the broken middle (0..1)
  const crackMat = K.own(new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uGrow: { value: 0 }, uFlash: { value: 0 }, uHole: { value: 0 }, uA: { value: 1 }, uSeed: { value: 0 }, uGlow: { value: C('#ff4d5e') }, uHot: { value: C('#ffd2a0') } },
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uT; uniform float uGrow; uniform float uFlash; uniform float uHole; uniform float uA; uniform float uSeed; uniform vec3 uGlow; uniform vec3 uHot; varying vec2 vP;
      vec2 h22(vec2 p){ p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p + uSeed) * 43758.5453); }
      float h11(float x){ return fract(sin(x * 91.7 + uSeed * 3.1) * 43758.5453); }
      // the distance to the nearest edge between cells: the crack network
      float edge(vec2 p){ vec2 i = floor(p), f = fract(p); float d1 = 8.0, d2 = 8.0;
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(float(x), float(y)); vec2 o = h22(i + g); float d = length(g + o - f); if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; }
        return d2 - d1; }
      void main(){
        float r = length(vP), a = atan(vP.y, vP.x);
        if (r > 1.0) discard;
        // radial cracks: nine jagged rays from the middle, each its own length
        float ray = 1.0;
        for (int k = 0; k < 9; k++) { float ak = float(k) / 9.0 * 6.2832 + h11(float(k)) * 0.6; float len = 0.55 + 0.45 * h11(float(k) + 7.0);
          float wob = sin(r * 23.0 + float(k) * 4.0) * 0.035 + sin(r * 57.0 + float(k)) * 0.012;
          float da = abs(mod(a - ak + 3.1416 + wob / max(r, 0.05), 6.2832) - 3.1416) * r;
          ray = min(ray, da + smoothstep(len * 0.9, len, r / max(uGrow, 0.001)) * 0.2); }
        float net = edge(vP * 5.5 + vec2(sin(vP.y * 3.0), cos(vP.x * 3.0)) * 0.3);
        float reach = uGrow * (0.75 + 0.25 * sin(a * 3.0 + uSeed));
        float inR = 1.0 - smoothstep(reach * 0.85, reach, r);
        float crack = max(1.0 - smoothstep(0.012, 0.035, ray), (1.0 - smoothstep(0.02, 0.05, net)) * smoothstep(0.15, 0.6, r) * 0.8) * inR;
        float glowC = max(1.0 - smoothstep(0.0, 0.09, ray), (1.0 - smoothstep(0.0, 0.12, net)) * 0.5) * inR;
        // the broken middle: a dark hole with a hot, ragged rim
        float hr = 0.3 * uHole * (1.0 + 0.18 * sin(a * 7.0 + uSeed) + 0.08 * sin(a * 17.0));
        float hole = 1.0 - smoothstep(hr - 0.03, hr, r);
        float rim = exp(-pow((r - hr) / 0.05, 2.0)) * step(0.01, uHole);
        // the warning: a red disc and ring strobing under the bot
        float ring = exp(-pow((r - 0.86) / 0.05, 2.0)) + exp(-pow((r - 0.55) / 0.035, 2.0)) * 0.6;
        float disc = (1.0 - smoothstep(0.2, 1.0, r)) * 0.45 + ring;
        vec3 c = uGlow * (glowC * (0.9 + 0.6 * uFlash) + disc * uFlash * 1.6) + uHot * (crack * 0.7 * (0.6 + 0.4 * sin(uT * 9.0 + r * 12.0)) + rim * 1.4);
        float dark = max(crack * 0.85, hole);
        vec3 col = mix(c, vec3(0.0), hole * 0.92);
        float alpha = clamp(max(dark, max(glowC * 0.55, disc * uFlash * 0.85) + rim), 0.0, 1.0) * uA;
        gl_FragColor = vec4(col, alpha); }`,
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
  }));
  const crackGeo = G.own(new THREE.CircleGeometry(1, 64));
  const crackAt = (seed) => { const m = new THREE.Mesh(crackGeo, crackMat.clone()); K.own(m.material); m.material.uniforms.uSeed.value = seed; m.rotation.x = -Math.PI / 2; m.visible = false; m.renderOrder = 2; group.add(m); return m; };
  const crackIn = crackAt(1.7), crackOut = crackAt(4.3);
  // the tell rises off the floor too: under the game shot the floor at Art's spot sits behind the word line, so a column
  // of red light streaks up round the bot from the cracks and strobes faster as the burst comes
  const warnMat = K.own(new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uA: { value: 0 }, uC: { value: C('#ff3b4e') } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uT; uniform float uA; uniform vec3 uC; varying vec2 vUv;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main(){ float col = floor(vUv.x * 40.0); float sp = 0.6 + h(vec2(col, 1.0)) * 0.9;
        float streak = smoothstep(0.55, 1.0, sin(vUv.y * 9.0 - uT * 7.0 * sp + h(vec2(col, 2.0)) * 6.28) * 0.5 + 0.5) * step(0.45, h(vec2(col, 5.0)));
        float base = exp(-vUv.y * 5.0);
        float a = (base * 0.55 + streak * 0.7 * (1.0 - vUv.y)) * uA;
        gl_FragColor = vec4(uC * a, 1.0); }`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  }));
  const warn = new THREE.Mesh(G.own(new THREE.CylinderGeometry(2.6, 3.4, 1, 40, 1, true).translate(0, 0.5, 0)), warnMat); warn.visible = false; warn.renderOrder = 5; group.add(warn);
  function warnSet(at, k, t, h = 7.5) { warn.visible = k > 0.01; if (!warn.visible) return; warn.position.set(at.x, 0.02, at.z); warn.scale.set(1, h, 1); warnMat.uniforms.uA.value = k; warnMat.uniforms.uT.value = t; ctx.lightPool(5, v3.set(at.x, 0, at.z), '#ff4d5e', 1.4 * k); }
  // rubble: dark chunks of the floor thrown up where it goes in and where it bursts out, falling back into the sea
  const NRB = 64;
  const rubMat = K.armor({ color: '#14191d', seam: '#ff4d5e', seamK: 0.5, rim: '#3ee6ff', rimK: 0.25, metal: 0.3, rough: 0.8, scale: 1.2, density: 0.25 });
  const rubMesh = new THREE.InstancedMesh(G.rock(0.5, 0, 0.3, 1, 0.7, 1.2, 3), rubMat, NRB); rubMesh.frustumCulled = false; rubMesh.count = 0; rubMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); group.add(rubMesh);
  const RB = [];
  function rubble(at, n, o = {}) {
    for (let k = 0; k < n; k++) {
      if (RB.length >= NRB) RB.shift();
      const a = Math.random() * TAU, sp = (o.speed ?? 9) * rnd(0.4, 1);
      RB.push({ p: new V(at.x + Math.cos(a) * rnd(0, o.spread ?? 1.5), (at.y ?? 0) + rnd(0, 0.6), at.z + Math.sin(a) * rnd(0, o.spread ?? 1.5)), v: new V(Math.cos(a) * sp * 0.6, rnd(0.6, 1.3) * (o.up ?? 11), Math.sin(a) * sp * 0.6),
        r: new V(rnd(0, 6), rnd(0, 6), rnd(0, 6)), w: new V(rnd(-8, 8), rnd(-8, 8), rnd(-8, 8)), s: rnd(0.4, 1.3) * (o.size ?? 1), age: 0 });
    }
  }
  function updRubble(dt) {
    for (let k = RB.length - 1; k >= 0; k--) {
      const d = RB[k]; d.age += dt; d.v.y -= 22 * dt; d.p.addScaledVector(d.v, dt); d.r.addScaledVector(d.w, dt);
      if (d.p.y < -0.4 && d.v.y < 0) { if (Math.random() < 0.3) ripple(d.p, 1.2, 0.6, 0.6); RB.splice(k, 1); }
    }
    for (let k = 0; k < RB.length; k++) { const d = RB[k]; tmpO.position.copy(d.p); tmpO.rotation.set(d.r.x, d.r.y, d.r.z); tmpO.scale.setScalar(d.s); tmpO.updateMatrix(); rubMesh.setMatrixAt(k, tmpO.matrix); }
    rubMesh.count = RB.length; rubMesh.instanceMatrix.needsUpdate = true;
  }
  // a crack decal's look at a point: size, cracks, flash, hole, fade
  function crackSet(m, at, size, grow, flash, hole, a, t) {
    m.visible = a > 0.01; if (!m.visible) return;
    m.position.set(at.x, 0.06, at.z); m.scale.setScalar(size);
    const u = m.material.uniforms; u.uT.value = t; u.uGrow.value = grow; u.uFlash.value = flash; u.uHole.value = hole; u.uA.value = a;
  }
  let spout = null;   // { t0, at, big }
  function burstWater(at, big, t) {
    spout = { t0: t, at: at.clone().setY(0), big };
    K.fx.burst(v3.copy(at).setY(0.3), big ? 140 : 80, C('#bfe8f4', 0.8), { speed: big ? 16 : 11, up: 3, g: 16, life: 1.3, size: 0.45, spread: big ? 2.4 : 1.4, floor: 0.05 });
    K.fx.burst(v3.copy(at).setY(1.0), big ? 36 : 14, C('#ffffff', 0.8), { speed: big ? 22 : 14, up: 5, g: 18, life: 0.9, size: 0.3, spread: 1, floor: 0.05 });
    K.fx.shock(v3.copy(at).setY(0.08), C('#9fdcea', 0.7), 1, big ? 11 : 7, 0.8, { w: 0.2, k: 0.7 });
    for (let k = 0; k < (big ? 3 : 2); k++) ripple(at, (big ? 6 : 4) + k * 2.4, 0.9 - k * 0.2, 1.5 + k * 0.3);
  }

  // ---------- packets ----------
  const pk = new Map();
  const pkGeo = G.merge([[G.cbox(0.75, 0.75, 0.75, 0.1)]]);
  const pkPool = Array.from({ length: 4 }, () => {
    const m = new THREE.Mesh(pkGeo, K.glow('#3ee6ff', 1.8));
    const cage = new THREE.Mesh(G.own(new THREE.OctahedronGeometry(0.95, 0)), K.glow('#9ff6ff', 0.6, { add: true }));
    m.add(cage);
    const h = new THREE.Mesh(G.own(new THREE.IcosahedronGeometry(1.1, 1)), K.shellMat('#3ee6ff', 0.7)); m.add(h);
    m.visible = false; group.add(m); return m;
  });
  // lightning in the far sky
  const boltGeo = new THREE.BufferGeometry(); boltGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * 2 * 40), 3)); K.own(boltGeo);
  const boltMat = K.own(new THREE.LineBasicMaterial({ color: C('#cfe8ff', 3), transparent: true, opacity: 0, toneMapped: false, fog: false }));
  const bolt = new THREE.LineSegments(boltGeo, boltMat); bolt.frustumCulled = false; props.add(bolt);
  let boltK = 0, skyFlash = 0, boltAt = new V();
  function lightning(near) {
    const a = boltGeo.attributes.position.array; let n = 0;
    const x0 = near ? rnd(-26, 26) : rnd(-40, 40), z0 = near ? rnd(-34, -22) : rnd(-70, -50);
    let p = new V(x0, 45, z0);
    const seg = (q) => { a.set([p.x, p.y, p.z, q.x, q.y, q.z], n * 6); n++; p = q; };
    while (p.y > 0 && n < 30) { const q = p.clone().add(new V(rnd(-4, 4), -rnd(2.5, 5), rnd(-1, 1))); if (q.y < 0) q.y = 0; seg(q); if (Math.random() < 0.2 && n < 36) { const b = p.clone().add(new V(rnd(-6, 6), -rnd(3, 6), 0)); a.set([p.x, p.y, p.z, b.x, b.y, b.z], n * 6); n++; } }
    boltGeo.setDrawRange(0, n * 2); boltGeo.attributes.position.needsUpdate = true;
    boltK = 1; skyFlash = 1; boltAt.copy(p); sfx('thunder');
    if (near) { ripple(p, 8, 1.4, 1.2); K.fx.burst(v3.copy(p).setY(0.4), 40, '#e8f4ff', { speed: 10, up: 2, g: 12, life: 0.8, size: 0.4, floor: 0.05 }); }
  }

  // a bolt down onto a point (the storm attack, and strikes on the water round Art in phase 3)
  function boltTo(at, big) {
    const a = boltGeo.attributes.position.array; let n = 0;
    let p = new V(at.x + rnd(-8, 8), 45, at.z - rnd(4, 12));
    const seg = q2 => { a.set([p.x, p.y, p.z, q2.x, q2.y, q2.z], n * 6); n++; p = q2; };
    for (let k = 0; k < 14 && n < 34; k++) {
      const u = (k + 1) / 14, q2 = new V().lerpVectors(p, at, 1 / (14 - k)).add(new V(rnd(-1.6, 1.6) * (1 - u), 0, rnd(-1, 1) * (1 - u)));
      if (k === 13) q2.copy(at);
      seg(q2);
      if (Math.random() < 0.25 && n < 34) { const b = p.clone().add(new V(rnd(-5, 5), -rnd(2, 5), rnd(-2, 2))); a.set([p.x, p.y, p.z, b.x, b.y, b.z], n * 6); n++; }
    }
    boltGeo.setDrawRange(0, n * 2); boltGeo.attributes.position.needsUpdate = true;
    boltK = 1; skyFlash = big ? 1 : 0.7; boltAt.copy(at); sfx('thunder');
    K.fx.burst(v3.copy(at).setY(Math.max(0.3, at.y)), big ? 70 : 34, '#e8f4ff', { speed: big ? 14 : 9, up: 2, g: 12, life: 0.8, size: 0.4, floor: 0.05 });
    K.fx.light(v3, '#cfe8ff', big ? 46 : 26, 5);
    if (at.y < 1) ripple(v3.setY(0), big ? 7 : 4, 1.3, 1.1);
  }

  // ---------- packet debris: in the finisher the body comes apart into glowing packets that rain into the sea ----------
  const NDB = 380, WHITE = new THREE.Color(1, 1, 1);
  const dbMesh = new THREE.InstancedMesh(G.cbox(0.62, 0.62, 0.62, 0.08), K.own(new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false })), NDB);
  dbMesh.frustumCulled = false; dbMesh.count = 0; dbMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); dbMesh.setColorAt(0, new THREE.Color()); group.add(dbMesh);
  const DB = [];
  function debris(at, n, o = {}) {
    const sp = o.speed ?? 9, sr = o.spread ?? 1.2;
    for (let k = 0; k < n; k++) {
      if (DB.length >= NDB) DB.shift();
      DB.push({ p: new V(at.x + rnd(-sr, sr), at.y + rnd(-sr, sr), at.z + rnd(-sr, sr)), v: o.v ? o.v.clone().add(new V(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1))) : new V(rnd(-1, 1) * sp, rnd(0.15, 1) * sp, rnd(-1, 1) * sp),
        r: new V(rnd(0, 6), rnd(0, 6), rnd(0, 6)), w: new V(rnd(-9, 9), rnd(-9, 9), rnd(-9, 9)), life: rnd(1.6, 2.8) * (o.life ?? 1), age: 0, s: rnd(0.5, 1.15) * (o.size ?? 1), c: !o.noWhite && Math.random() < 0.25, g: o.g ?? 13 });
    }
  }
  function updDebris(dt, t) {
    for (let k = DB.length - 1; k >= 0; k--) {
      const d = DB[k]; d.age += dt;
      d.v.y -= d.g * dt; d.v.multiplyScalar(1 - dt * 0.35); d.p.addScaledVector(d.v, dt); d.r.addScaledVector(d.w, dt);
      if ((d.p.y < 0 && d.v.y < 0) || d.age > d.life) { if (d.p.y < 0.5 && Math.random() < 0.12) ripple(d.p, 1.4, 0.7, 0.7); DB.splice(k, 1); }
    }
    let n = 0;
    for (const d of DB) {
      tmpO.position.copy(d.p); tmpO.rotation.set(d.r.x, d.r.y, d.r.z); tmpO.scale.setScalar(d.s * (1 - smooth((d.age - d.life * 0.75) / (d.life * 0.25)))); tmpO.updateMatrix();
      dbMesh.setMatrixAt(n, tmpO.matrix);
      dbMesh.setColorAt(n, tmpC.copy(d.c ? WHITE : ctx.pal.a).multiplyScalar(1.3 + 0.6 * Math.sin(t * 9 + d.r.x * 3)));
      n++;
    }
    dbMesh.count = n; dbMesh.instanceMatrix.needsUpdate = true; if (dbMesh.instanceColor) dbMesh.instanceColor.needsUpdate = true;
  }

  // ---------- state ----------
  const q = Array.from({ length: SEG }, () => new V());          // where each segment is (0: the neck socket)
  const P = Array.from({ length: SEG }, () => new V());          // where the swim loop wants it
  const segZ = Array.from({ length: SEG }, () => new V(0, 1, 0)); // each segment's back, carried down the body so it never rolls over
  const segQ = Array.from({ length: SEG }, () => new Q()), segR = new Float32Array(SEG);
  const segKick = new Float32Array(SEG), segFlash = new Float32Array(SEG), burst = new Uint8Array(SEG);
  const waves = [];   // hit ripples running down the body: { i, t0, k }
  let serpS = 0, frontI = 8, weakI = -1, decoyI = -1, phaseN = 1, spineK = 1, crackK = 0, lureCol = new THREE.Color('#39ff88');
  let atk = null, fin = null, lastHY = 5, weakT = -9, weakRoll = 0;
  // the phase cutscenes (5 Dec 2026, Gid: "the different phases of the bosses and transitions"). The fight waits for
  // TX_LEN seconds (superboss.js phaseTx) while one plays:
  //   to phase 2  it dives and the sea goes still, then breaches straight up in front of the bot, gold light running down
  //               the body from the head, roars at the top and dives back
  //   to phase 3  it rears high, a bolt strikes its head, pink cracks run down the body and it roars at the bot
  // txRun is the segment the light front has reached (-1 when none); window.__levTx = n plays one for review clips
  const TX_LEN = { 2: 3.9, 3: 3.7 };
  let tx = null, txRun = -1, txFast = false;
  // the face-off (5 Dec 2026, Gid: "the leviathan needs a face off"; phase 3): it rears in front of the bot and breathes a
  // beam of water shot through with lightning, the bot fires back, and the point where they meet moves with Art's typing
  // (S.b.clash.pos). Won, the bot's beam drives down its throat; lost, the bot is blasted
  let clashL = null;
  const txO = {}, txCamV = new V(), v6 = new V();
  let spitT = -9, roarT = -9, dead = false, deadT = 0, finishing = false, bigFlash = 0, headFlash = 0, blinkT = 3, blink = 0, idleT = 6, idle = null, stare = null, stareT = 14;
  let kbH = 0, kbHV = 0, tilt = 0, tiltV = 0, lastS = null, splashedHead = false;
  const headPos = new V(), headLook = new V(), hFwd = new V(0, 0, 1), aimV = new V(), mouthV = new V();
  let jawNow = 0.2, orb = null, mark = null;
  const v1 = new V(), v2 = new V(), v3 = new V(), v4 = new V(), v5 = new V(), UP = new V(0, 1, 0), tmpO = new THREE.Object3D(), m4 = new THREE.Matrix4(), mB = new THREE.Matrix4(), qT = new Q(), tmpC = new THREE.Color();
  const xA = new V(), yA = new V(), zA = new V(), sc = new V(), idleV = new V(), travelV = new V();
  // the swim loop: a wide oval out in the sea, rising and falling three times a lap
  // (29 Nov 2026, Gid: "too slow and just keeps swimming around. I don't feel a sense of threat") It laps the oval in
  // about 12 s, porpoising, dives right under on both flanks, surges now and then, and now and then draws the whole
  // loop in for a close pass in front of Art's bot. The near side never comes closer than the front of his patch.
  let closeK = 0, closeTo = 0, closeT = 9, surge = 0, surgeT = 4, surgeUntil = 0;
  const DIPS = [0.12, Math.PI + 0.12], TAU = Math.PI * 2;
  const dipAt = u => { let k = 0; for (const d of DIPS) { const x = (((u - d) % TAU) + TAU * 1.5) % TAU - Math.PI; k = Math.max(k, Math.exp(-x * x / 0.35)); } return k; };
  // (5 Dec 2026) the rises and dives are long enough for the rigid plates: their tightest curve (about 11 units across)
  // needs under 20 degrees at each joint, inside every joint's limit, so the body follows the line instead of bunching
  const pathAt = (u, out) => out.set(Math.cos(u) * (16.5 - closeK * 3.5), 2.4 + Math.sin(u * 2) * 4.2 - 8.5 * dipAt(u), -8 + closeK * 6 + Math.sin(u) * (12 - closeK * 1.5));
  // a frame whose +y is f and whose +z leans toward hint
  function basis(f, hint, outQ) {
    yA.copy(f).normalize();
    zA.copy(hint).addScaledVector(yA, -hint.dot(yA));
    if (zA.lengthSq() < 1e-5) zA.set(0, 0, 1).addScaledVector(yA, -yA.z);
    zA.normalize(); xA.crossVectors(yA, zA);
    mB.makeBasis(xA, yA, zA); return outQ.setFromRotationMatrix(mB);
  }
  const mouthW = out => out.copy(MOUTH).applyQuaternion(head.quaternion).add(head.position);
  // the head position that puts the jaws on a point, coming in along dir
  const ZERO = new V(), hfM = new THREE.Matrix4();
  function headFor(point, dir, out) { hfM.lookAt(dir, ZERO, UP); qT.setFromRotationMatrix(hfM); return out.copy(MOUTH).applyQuaternion(qT).negate().add(point); }
  // the skull as a row of spheres along its length (head frame), for keeping the body out of it
  // (measured from the skull's points: the swept horns at the back, the barbels hanging under the jaw)
  const skullS = [[-6, 1.2], [-5, 2.4], [-4, 2.6], [-3, 2.6], [-2, 2.8], [-1, 3.8], [0, 2.8], [1, 2.5], [2, 2.4], [3, 2.1], [4, 5.0], [5, 5.3], [6, 2.3], [7, 2.7], [8, 0.8]].map(([z, r]) => ({ c: new V(0, 0.6, z).multiplyScalar(HS / 1.5), r: r * HS / 1.5, w: new V() }));
  const NECK = [0.9, 0.7, 0.45, 0.2], hBack = new V(0, 0, -1), vCH = new V();
  function clearHead(p, r, prev, L) {
    let moved = false;
    for (const sp of skullS) {
      // the segment's middle and its two ends (half way to the next segment each side)
      for (const f of [0, 0.5, -0.5]) {
        vCH.copy(prev).sub(p).multiplyScalar(f).add(p).sub(sp.w); const d = vCH.length(), need = sp.r + r;
        if (d >= need) continue;
        if (d < 1e-3) vCH.copy(UP); else vCH.divideScalar(d);
        p.addScaledVector(vCH, (need - d) / (1 - Math.abs(f) * 0.5)); moved = true;
      }
    }
    // a pushed segment may stretch away from the one in front (its plates stretch with it), but not without end
    if (moved) { vCH.copy(p).sub(prev); const d = vCH.length() || 1; if (d > L * 2.5) p.copy(prev).addScaledVector(vCH, L * 2.5 / d); }
    return moved;
  }
  const radiusOf = i => (i < 5 ? 1.75 + i * 0.17 : i < 9 ? 2.6 : 2.6 - (i - 9) / (SEG - 10) * 1.85) * (dead ? 1 : 1);

  // ---------- the spine (5 Dec 2026, Gid: "it's bumping on to each other and fusing during some movements") ----------
  // Every segment is a vertebra with a frame and five points: its centre, and points over its back, under its belly and
  // on both flanks. Those outer points are its solid shell, and no shell may enter another segment's plate. Between two
  // vertebrae sit a rigid armour plate (fixed length, never stretched) and a short narrow joint: the joint is where it
  // bends, slides and twists, each with a limit. The gap a joint leaves sets how far it can bend before the plates'
  // inner edges would meet: bend = 2 atan(gap / (2 x the plate's end radius)).
  //   REST[i]  centre to centre, segment i to the one in front of it      PL[i]  its plate's length (rigid)
  //   BENDJ[i] the most joint i may bend                                  STRETCH the most a joint may stretch or squeeze
  const REST = new Float32Array(SEG), PL = new Float32Array(SEG), BENDJ = new Float32Array(SEG), GAPJ = new Float32Array(SEG);
  const STRETCH = [0.88, 1.16], TWISTJ = 9 * Math.PI / 180, END = 0.62;   // END: a plate's end radius over its middle's
  for (let i = 1; i < SEG; i++) {
    const r = radiusOf(i), u = Math.max(0, (i - 12) / (SEG - 13));
    REST[i] = i === 1 ? 2.7 : 3.1 - u * 0.9;
    BENDJ[i] = (i <= 2 ? 60 : i <= 4 ? 46 : i > SEG - 8 ? 42 : 34) * Math.PI / 180;   // the neck bends most: the head looks round while the body swims on
    GAPJ[i] = Math.max(0.55, 2 * END * r * Math.tan(BENDJ[i] / 2));
    PL[i] = Math.max(1.1, REST[i] - GAPJ[i]);
  }
  // the shell's reach from the centre: over the back (with its plates), under the belly, across the flanks
  const SH = { up: 1.06, down: 0.97, side: 1.0 };
  const spA = new V(), spB = new V(), spC = new V(), spD = new V(), spE = new V(), spX = new V(), spZ = new V(), spQ = new Q(), spQ2 = new Q();
  const shellPts = Array.from({ length: SEG }, () => Array.from({ length: 15 }, () => new V()));
  const spAx = Array.from({ length: SEG }, () => new V());
  // follow-the-leader with the limits: each vertebra at its rest length (within STRETCH of what it was) behind the one in
  // front, turned at most BENDJ against it. bendK widens every limit (the coil's tight ring)
  // each vertebra's direction last frame, and how fast it may swing (degrees a second): a heavy body turns at its own pace,
  // so a target that jumps can't whip a segment round in one frame (the neck is quickest, the middle slowest)
  const prevAx = Array.from({ length: SEG }, () => new V()), SWING = new Float32Array(SEG);
  let prevOk = false, spDt = 1 / 60;
  for (let i = 1; i < SEG; i++) SWING[i] = (i <= 3 ? 680 : i <= 10 ? 430 : i <= 20 ? 400 : 500) * Math.PI / 180;   // (5 Dec 2026, Gid: more fluid and faster) up about 30%
  let swingK = 1;
  const BRK = window.__levBreaks = { stretch: 0, squash: 0, pen: 0, frames: 0 };
  function spineChain(from, bendK, swing, swingTo = SEG) {
    for (let i = Math.max(1, from); i < SEG; i++) {
      spA.copy(q[i]).sub(q[i - 1]); let d = spA.length();
      if (d < 1e-4) { spA.copy(i >= 2 ? spAx[i - 1] : hBack); d = REST[i]; } else spA.divideScalar(d);
      if (swing && prevOk && i < swingTo) {
        const a0 = Math.acos(clamp(spA.dot(prevAx[i]), -1, 1)), mx = SWING[i] * spDt * bendK * swingK;
        if (a0 > mx) { spQ2.setFromUnitVectors(prevAx[i], spA); spQ.slerpQuaternions(qI, spQ2, mx / a0); spA.copy(prevAx[i]).applyQuaternion(spQ); }
      }
      const B = Math.min(70 * Math.PI / 180, BENDJ[i] * bendK);
      if (i >= 2) {
        spB.copy(q[i - 1]).sub(q[i - 2]).normalize();
        const ang = Math.acos(clamp(spA.dot(spB), -1, 1));
        if (ang > B) { spQ2.setFromUnitVectors(spB, spA); spQ.slerpQuaternions(qI, spQ2, B / ang); spA.copy(spB).applyQuaternion(spQ); }
      } else {
        // the first joint against the back of the skull: only kept from folding forward into it (the skull's spheres do
        // the rest), since the head looks round at Art while the body swims on
        spB.copy(hBack);
        const ang = Math.acos(clamp(spA.dot(spB), -1, 1)), B1 = 110 * Math.PI / 180;
        if (ang > B1) { spQ2.setFromUnitVectors(spB, spA); spQ.slerpQuaternions(qI, spQ2, B1 / ang); spA.copy(spB).applyQuaternion(spQ); }
      }
      // the bones' break points: a joint pulled past 1.6 times its length or squeezed under half of it before the limits
      // took hold means the motion asked of the body was too much (counted in window.__levBreaks for the review clips)
      if (swing) { if (d > REST[i] * 1.6) { BRK.stretch++; BRK.at = i; BRK.r = +(d / REST[i]).toFixed(2); } else if (d < REST[i] * 0.5) BRK.squash++; }
      const L = clamp(d, REST[i] * STRETCH[0], REST[i] * STRETCH[1]);
      q[i].copy(q[i - 1]).addScaledVector(spA, L);
      spAx[i].copy(spA);
    }
  }
  // the shell points of vertebra i: centre, the two plate ends on its axis, and back, belly and flanks
  function shellOf(i) {
    const S = shellPts[i], r = radiusOf(i), ax = spAx[i];
    spZ.copy(segZ[i]).addScaledVector(ax, -segZ[i].dot(ax)); if (spZ.lengthSq() < 1e-6) spZ.set(0, 1, 0).addScaledVector(ax, -ax.y); spZ.normalize();
    spX.crossVectors(ax, spZ);
    S[0].copy(q[i]); S[1].copy(q[i]).addScaledVector(ax, -PL[i] * 0.5); S[2].copy(q[i]).addScaledVector(ax, PL[i] * 0.5);
    S[3].copy(q[i]).addScaledVector(spZ, r * SH.up); S[4].copy(q[i]).addScaledVector(spZ, -r * SH.down);
    S[5].copy(q[i]).addScaledVector(spX, r * SH.side); S[6].copy(q[i]).addScaledVector(spX, -r * SH.side);
    // and the rims at both plate ends, where a bent neighbour's armour meets it first
    let k = 7;
    for (const e of [-0.5, 0.5]) for (const [cx, cz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) S[k++].copy(q[i]).addScaledVector(ax, PL[i] * e).addScaledVector(spX, cx * r * END).addScaledVector(spZ, cz * r * END * (cz > 0 ? SH.up : SH.down));
    return S;
  }
  // how far point p sits inside vertebra i's plate (a cylinder of its radius round its axis, the plate's length long): the
  // push out of it into out, and the depth (0 when clear)
  function inPlate(i, p, out) {
    spC.copy(p).sub(q[i]); const along = spC.dot(spAx[i]);
    const h = PL[i] * 0.5;
    if (Math.abs(along) > h + 0.15) return 0;
    // the plate narrows from its middle to END at its ends
    out.copy(spC).addScaledVector(spAx[i], -along); const rd = out.length(), r = radiusOf(i) * 1.02 * (1 - (1 - END) * Math.min(1, Math.abs(along) / h) ** 2);
    if (rd >= r) return 0;
    if (rd < 1e-4) out.copy(segZ[i]); else out.divideScalar(rd);
    return r - rd;
  }
  let spineLog = { pen: 0, n: 0 };
  // one solve: the chain, then any shell inside another segment's plate pushes that segment out (the one further down the
  // body gives way, so the head keeps its line), then the chain again so every limit still holds
  const spS = Array.from({ length: SEG }, () => new V());
  const spPre = Array.from({ length: SEG }, () => new V());
  function spineSolve(dt, a) {
    for (let i = 0; i < SEG; i++) spPre[i].copy(q[i]);
    spDt = clamp(dt, 1 / 240, 1 / 20);
    const bendK = a && a.kind === 'coil' ? 1.3 : 1, swingTo = a && a.kind === 'sweep' ? SEG - 12 : SEG;   // the tail sweep drives the tail itself
    // a sharp corner in the line it's given spreads over the joints round it (two passes toward each neighbour pair's
    // middle), so no single joint sits on its limit while the next ones stay straight: a curve instead of a kink
    if (window.__levSpread && !(a && a.kind === 'burrow')) for (let it = 0; it < 2; it++) {
      for (let i = 2; i < SEG - 1; i++) spS[i].copy(q[i - 1]).add(q[i + 1]).multiplyScalar(0.5);
      for (let i = 2; i < SEG - 1; i++) q[i].lerp(spS[i], 0.45);
      q[SEG - 1].lerp(spS[SEG - 2].copy(q[SEG - 2]).multiplyScalar(2).sub(q[SEG - 3]), 0.3);
    }
    swingK = a && a.kind === 'leap' && a.done ? 2.5 : 1;   // the leap's arc is fast and wide: the body may swing quicker to stay on it
    spineChain(1, bendK, true, swingTo);
    let worst = 0, n = 0;
    const burrow = a && a.kind === 'burrow';
    for (let it = 0; it < 6; it++) {
      let moved = false;
      // the skull is an obstacle too: a vertebra in it is pushed out, and the chain carries the rest behind it
      if (!burrow) for (let i = 3; i < SEG; i++) if (clearHead(q[i], radiusOf(i) + 0.8, q[i - 1], Infinity)) moved = true;
      for (let i = 1; i < SEG; i++) shellOf(i);
      for (let i = 1; i < SEG; i++) for (let j = i + 2; j < SEG; j++) {
        if (q[i].distanceTo(q[j]) > radiusOf(i) + radiusOf(j) + PL[i] * 0.5 + PL[j] * 0.5) continue;
        // both give way, the one further down the body more (the head keeps most of its line)
        const kj = i >= 3 ? 0.65 : 1, ki = 1 - kj;
        for (const pt of shellPts[j]) {
          const dep = inPlate(i, pt, spD);
          if (dep > 0) { const m = dep * 0.9 + 0.02; q[j].addScaledVector(spD, m * kj); if (ki) q[i].addScaledVector(spD, -m * ki); worst = Math.max(worst, dep); n++; moved = true; break; }
        }
        for (const pt of shellPts[i]) {
          const dep = inPlate(j, pt, spD);
          if (dep > 0) { const m = dep * 0.9 + 0.02; q[j].addScaledVector(spD, -m * kj); if (ki) q[i].addScaledVector(spD, m * ki); worst = Math.max(worst, dep); n++; moved = true; break; }
        }
      }
      if (!moved) break;
      spineChain(1, bendK, false);   // a push out of another plate wins over the swing speed
    }
    spineLog = { pen: worst, n }; BRK.frames++; if (worst > 0.6) BRK.pen++;
    for (let i = 1; i < SEG; i++) prevAx[i].copy(spAx[i]);
    prevOk = !(a && a.kind === 'burrow');   // the burrow runs on its track; after it the swing starts from where it ended
  }

  // ---------- one heavy body (1 Dec 2026, Gid: "sometimes the body flails around and it doesn't look smooth") ----------
  // The rope above is worked out fresh every frame: each segment points from the one in front toward its place on the
  // swim loop. When the body crosses its own loop (an attack pulls the head far off it) that direction flips from one
  // frame to the next and the segment whips round; the head also jumped between targets (its follow rate changed in
  // steps) and the skull pushed segments out in one frame. So the rope is now only where the body wants to be: each
  // segment eases toward it (slower down the body), stays its length behind the one in front along its own last
  // direction (follow-the-leader, which can't flip), bends at most BEND against it, and keeps clear of the rest of the
  // body. The head moves on a critically damped spring instead of a plain lerp, and the swim speed eases.
  const S2 = Array.from({ length: SEG }, () => new V()), hv = new V(), restL = new Float32Array(SEG), lenS = new Float32Array(SEG);
  let sInit = false, speedNow = 0;
  const sdN = new V(), sdP = new V(), sdQ = new Q(), sdQ2 = new Q(), hF2 = new V(), hN = new V();
  // the trail: where the neck socket has actually been, newest last. Backing up along it pulls it back in, so the neck
  // folds back the way it came instead of into the head
  const TRL = [], TRLMAX = 170;
  let trlLen = 0;
  function trailPush(p) {
    if (!TRL.length) { TRL.push(p.clone()); return; }
    // (5 Dec 2026) only a real move back pulls the trail in: a head swaying on the spot (the stare-down) kept popping and
    // re-pushing the newest points, which jerked the neck back and forth
    // the leap never pulls it in: the head turns round and runs off under the sea, and the body has to follow that new
    // path instead of backing up along the old one (it hung in the air and paused while the trail ran backward)
    while (!(atk && atk.kind === 'leap') && !txFast && TRL.length > 1 && p.distanceTo(TRL[TRL.length - 1]) > 0.3 && p.distanceTo(TRL[TRL.length - 2]) < TRL[TRL.length - 1].distanceTo(TRL[TRL.length - 2])) TRL.pop();
    const last = TRL[TRL.length - 1];
    if (p.distanceTo(last) > 0.3) TRL.push(TRL.length > 400 ? TRL.shift().copy(p) : p.clone());
    // keep about one and a half bodies of it
    let L = 0, k = TRL.length - 1;
    for (; k > 0 && L < TRLMAX; k--) L += TRL[k].distanceTo(TRL[k - 1]);
    if (k > 0) TRL.splice(0, k);
    trlLen = L;
  }
  // the trail relaxes behind the neck (5 Dec 2026): each point eases toward the middle of its neighbours, more the older it
  // is, so a sharp turn the head made rounds off by the time the body behind gets there and the tail never hooks
  const trM = new V();
  function trailRelax(dt) {
    const n = TRL.length; if (n < 5) return;
    let L = 0;
    for (let i = n - 2; i >= 1; i--) {
      L += TRL[i + 1].distanceTo(TRL[i]);
      if (L < 4) continue;
      const k = 1 - Math.exp(-dt * Math.min(9, 1.5 + L * 0.12));
      trM.copy(TRL[i - 1]).add(TRL[i + 1]).multiplyScalar(0.5); TRL[i].lerp(trM, k);
    }
  }
  const D = Array.from({ length: SEG }, () => new V()), PD = Array.from({ length: SEG }, () => new V()), PB = Array.from({ length: SEG }, () => new V()), tw = new V();
  // where each segment wants to be: on the head's own trail, its length after the one in front, so the body follows the
  // path the head took and can't swing wide. Its reactions ride on top of that: hit kicks and waves, the stagger's sag, the
  // kill's thrash (each the change they make to its place on the loop). The coil is drawn on its ring, so there the body
  // leans toward its place on the ring down its length
  function desired(a) {
    let seg = TRL.length - 1, acc = 0, from = q[0];
    let want = 0;
    for (let i = 1; i < SEG; i++) {
      want += lenS[i];
      // walk back along the trail to the arc length `want` behind the socket
      let ok = false;
      while (seg >= 0) {
        const p = TRL[seg], d = from.distanceTo(p);
        if (acc + d >= want) { tw.copy(from).lerp(p, (want - acc) / Math.max(1e-6, d)); ok = true; break; }
        acc += d; from = p; seg--;
      }
      const u = (i - 1) / (SEG - 2);
      // past the oldest point of the trail it carries on the way the trail was going
      if (!ok && TRL.length > 1) { const o = TRL[0]; tw.copy(o).sub(TRL[1]).normalize().multiplyScalar(want - acc).add(o); ok = true; }
      if (!ok) D[i].copy(q[i]);
      else if (a && a.kind === 'coil') D[i].copy(tw).lerp(PD[i], 0.25 + 0.6 * u);
      else D[i].copy(tw).add(P[i]).sub(PB[i]);
      if (!ok) { seg = -1; }
      // (5 Dec 2026) a place inside the skull is moved out of it here, where the body wants to be, instead of the solver
      // pushing the segment out every frame while the easing pulls it back in (the tail's tug of war in the stare-down)
      else if (i >= 6 && !(a && a.kind === 'burrow')) clearHead(D[i], radiusOf(i) + 0.8, D[i - 1], Infinity);
      // the leap's lurk: the whole body slips under the surface while the head circles
      if (ok && a && (a.kind === 'leap' || a.kind === 'surge') && !a.done) { const k = smooth((tNow - a.t0) / (a.len * 0.4)); D[i].y = Math.min(D[i].y, D[i].y + (-6 - D[i].y) * k); }
      // the phase 2 cutscene's dive: the whole body sinks under with the head before the breach
      if (ok && tx && tx.n === 2) { const s2 = tNow - tx.t0, k = smooth(s2 / 0.9) * (1 - smooth((s2 - 1.45) / 0.2)); D[i].y = Math.min(D[i].y, D[i].y + (-8 - D[i].y) * k); }
    }
  }
  function smoothBody(dt, a) {
    // each segment's length: the swim's spacing (eased), a little longer at the neck so the first segments clear the skull
    for (let i = 1; i < SEG; i++) lenS[i] = REST[i];   // rigid plates: the body keeps its length (5 Dec 2026)
    // the trail starts as the body itself, tail to neck, so nothing has to grow in
    if (!sInit && !TRL.length) for (let i = SEG - 1; i >= 1; i--) TRL.push(q[i].clone());
    trailPush(q[0]); if (window.__levTrailRelax) trailRelax(dt);
    if (!sInit || window.__levRawBody || poseO || dt <= 0 || (a && a.kind === 'burrow') || burW > 0) { for (let i = 0; i < SEG; i++) S2[i].copy(q[i]); sInit = true; return; }
    const coil = a && a.kind === 'coil', sweep = a && a.kind === 'sweep';
    desired(a);
    S2[0].copy(q[0]);
    for (let i = 1; i < SEG; i++) {
      // its length eases toward the rope's (the skull stretches the neck clear of it), so it never jumps in one frame
      const L = lenS[i];
      const tight = sweep && i > SEG - 13 ? 1 : 0;
      if (tight) D[i].copy(q[i]);
      const rate = tight || txFast || (a && a.kind === 'leap' && a.done) ? 60 : 22;   // the same ease all down the body, so a fast swim can't pull the spacing apart (5 Dec 2026); in the leap's flight the body keeps right on the head's arc
      v1.copy(S2[i]).lerp(D[i], 1 - Math.exp(-dt * rate));
      // the spine (spineSolve) takes it from here: each vertebra only eases toward its place, and the solver keeps the
      // lengths, the joint limits, the skull and the shells
      if (!window.__levOldSpine) { S2[i].copy(v1); continue; }
      sdN.copy(v1).sub(S2[i - 1]); let d = sdN.length();
      if (d < 1e-4) sdN.copy(D[i]).sub(S2[i - 1]), d = sdN.length() || 1;
      sdN.divideScalar(d);
      if (i >= 2) {
        // each segment turns at most BEND against the one in front (the coil's tight ring needs the most). The neck's first
        // joint is left free: a diving head pitches steeper than its path, and holding the neck to the skull's axis threw
        // the body up behind it
        sdP.copy(S2[i - 1]).sub(S2[i - 2]).normalize();
        const BEND = (coil ? 50 : tight ? 46 : 40) * Math.PI / 180;
        const c = clamp(sdN.dot(sdP), -1, 1), ang = Math.acos(c);
        if (ang > BEND) { sdQ2.setFromUnitVectors(sdP, sdN); sdQ.slerpQuaternions(qI, sdQ2, BEND / ang); sdN.copy(sdP).applyQuaternion(sdQ); }
      }
      S2[i].copy(S2[i - 1]).addScaledVector(sdN, L);
    }
    // it never passes through itself: segments three or more apart keep their radii apart, pushed a little each frame
    const mx = 8 * dt;
    for (let i = 1; i < SEG; i++) for (let j = i + 4; j < SEG; j++) {
      sdN.copy(S2[j]).sub(S2[i]); const d = sdN.length(), need = (radiusOf(i) + radiusOf(j)) * 0.82;
      if (d >= need || d < 1e-4) continue;
      S2[j].addScaledVector(sdN.divideScalar(d), Math.min(mx, need - d));
    }
    for (let i = 1; i < SEG; i++) q[i].copy(S2[i]);
  }
  const qI = new Q();
  // a critically damped spring (smooth damp) for the head: no step in its speed when its target jumps
  function damp(cur, target, vel, omega, dt) {
    const x = omega * dt, ex = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
    v4.copy(cur).sub(target); v5.copy(vel).addScaledVector(v4, omega).multiplyScalar(dt);
    vel.addScaledVector(v5, -omega).multiplyScalar(ex);
    cur.copy(target).add(v4.add(v5).multiplyScalar(ex));
  }

  // ---------- the burrow strike (1 Dec 2026, Gid) ----------
  // It speeds up and dives head first into the floor out in front; the head and the front of the body go under while the
  // rest still arches above it, sliding down the hole. The floor under Art's bot flashes red (the tell: the block word
  // comes up with it), cracks run out from it, and it bursts up head first just in front of the bot, jaws wide, bites
  // at it, and arcs away over the top into the sea, the rest of the body pouring out of the ground after it.
  // The body runs along one track (a polyline from the tail through both holes), so it goes down one hole and comes up
  // the other like a real burrow instead of hanging off the head.
  const TR = { p: [], c: [] };   // track points and the arc length at each
  let burW = 0, burS = 0, burV = 0;   // after the strike: the track body blending back into the swim
  const segL = new Float32Array(SEG);
  // from: the index of the control point the samples start at (a curve added onto the end starts at the track's last point,
  // not before it, or the track would double back on itself)
  function trackAdd(curvePts, from) {
    const cv = new THREE.CatmullRomCurve3(curvePts, false, 'centripetal'), n = Math.max(8, Math.ceil(cv.getLength() / 0.6));
    const u0 = from / (curvePts.length - 1);
    for (let k = from ? 1 : 0; k <= n; k++) { const p = cv.getPoint(u0 + (1 - u0) * k / n); const l = TR.p.length; TR.c.push(l ? TR.c[l - 1] + p.distanceTo(TR.p[l - 1]) : 0); TR.p.push(p); }
  }
  function trackAt(s, out) {
    const P2 = TR.p, Cc = TR.c, n = P2.length;
    if (s <= 0) return out.copy(P2[0]).addScaledVector(v4.copy(P2[1]).sub(P2[0]).normalize(), s);
    if (s >= Cc[n - 1]) return out.copy(P2[n - 1]).addScaledVector(v4.copy(P2[n - 1]).sub(P2[n - 2]).normalize(), s - Cc[n - 1]);
    let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (Cc[m] <= s) lo = m; else hi = m; }
    return out.copy(P2[lo]).lerp(P2[hi], (s - Cc[lo]) / Math.max(1e-6, Cc[hi] - Cc[lo]));
  }
  // behind the head the track relaxes a little every frame (each point toward the middle of its neighbours), so the body
  // cuts the corners the head took instead of following every one; the holes in the floor stay put
  const trR = new V();
  function relaxTrack(sMax, dt) {
    const P2 = TR.p, k = 1 - Math.exp(-dt * 6);
    for (let it = 0; it < 2; it++) for (let i = 1; i < P2.length - 1 && TR.c[i] < sMax; i++) {
      if (Math.abs(P2[i].y) < 0.8) continue;
      trR.copy(P2[i - 1]).add(P2[i + 1]).multiplyScalar(0.5); P2[i].lerp(trR, k);
    }
    // (the arc lengths stay as they were, so the head and the beats keyed to them don't jump)
  }
  const HL = SOCKET.length();   // from the head's middle back to the neck socket
  // the body on the track with the head's middle at s: segment i sits its own length further back along it
  function trackBody(s, out) { let d = s - HL; for (let i = 0; i < SEG; i++) { if (i > 0) d -= segL[i]; trackAt(d, out[i]); } }
  // a polyline's length to a point
  const trackLen = () => TR.c[TR.c.length - 1];
  function burrowStart(a) {
    for (let i = 1; i < SEG; i++) segL[i] = REST[i];
    const side = a.side;
    // where it goes in: out in front of the boss, left of centre or near it (the right of the stream is under the chat and
    // the camera slot); where it comes out: in front of Art's bot, far enough out that the game shot sees the jaws over it
    a.Ein = new V(clamp(art.x + (side > 0 ? 3 : -8), -14, 9), 0, art.z - 18);
    // (front right of it, so the bite comes diagonally across and carries on the same way, with no turn back)
    a.Eout = new V(art.x + 4.5, 0, art.z - 6.5);
    const dIn = v1.copy(a.Eout).sub(a.Ein).setY(0).normalize().clone();
    TR.p.length = 0; TR.c.length = 0;
    const body = []; for (let i = SEG - 1; i >= 0; i--) body.push(q[i].clone());
    const H0 = headPos.clone();
    // the way in: a smooth curve from where the head is, along the way it faces, round and down into the hole (a cubic
    // with its handles along both ends' directions, so the body behind never has a corner to fold at)
    const hF = new V(0, 0, 1).applyQuaternion(head.quaternion); hF.y = Math.max(-0.3, Math.min(0.3, hF.y)); hF.normalize();
    const A2 = a.Ein.clone().addScaledVector(dIn, -3.5).setY(4.6), tA = a.Ein.clone().sub(A2).normalize();
    // facing away from the hole, it turns toward it on the way rather than looping round
    { const toA = A2.clone().sub(H0).normalize(); const dd = hF.dot(toA); if (dd < 0.3) hF.addScaledVector(toA, 1.3 - dd).normalize(); }
    const kk = Math.max(4, H0.distanceTo(A2) * 0.45);
    const c1 = H0.clone().addScaledVector(hF, kk), c2 = A2.clone().addScaledVector(tA, -kk);
    const appr = []; for (let k = 1; k <= 6; k++) { const u = k / 6; appr.push(bez4(H0, c1, c2, A2, u, new V())); }
    a.pts = [...body, H0, ...appr,
      a.Ein.clone().setY(0), a.Ein.clone().addScaledVector(dIn, 2.4).setY(-5.5),
      a.Ein.clone().lerp(a.Eout, 0.5).setY(-8), a.Eout.clone().addScaledVector(dIn, -2.5).setY(-7.5)];
    trackAdd(a.pts, 0);
    // arc length of the head now, of the hole going in, and of the wait under the bot
    let best = 0, bd = 1e9; for (let k = 0; k < TR.p.length; k++) { const d = TR.p[k].distanceTo(H0); if (d < bd) { bd = d; best = k; } }
    a.s0 = TR.c[best];
    let kIn = 0; bd = 1e9; for (let k = best; k < TR.p.length; k++) { const d = TR.p[k].distanceTo(a.Ein); if (d < bd) { bd = d; kIn = k; } }
    a.sIn = TR.c[kIn]; a.sEnd = trackLen();
    a.sH = a.s0; a.inDone = false;
  }
  // the burst and what follows, added to the track once the block word is in (or missed): up out of the floor in front of
  // the bot, the bite, then up and away over the top into the sea behind
  function burrowOut(a) {
    const C2 = a.contact, E = a.Eout, n = TR.p.length;
    const dir = v2.copy(C2).sub(E).setY(0); if (dir.lengthSq() < 1e-4) dir.set(0, 0, 1); dir.normalize();
    const R = E.clone().add(new V(0, 7.2, 0)).addScaledVector(dir, -1.5);
    const bDir = v3.copy(C2).sub(R).normalize().clone();
    a.Bh = headFor(C2, bDir, new V());
    a.R = R;
    // after the bite it carries on the way it struck, past the bot on its left and down into the sea, then away under it
    // (no turn back over itself, so the neck never folds)
    const sx = -1, dH = new V(bDir.x, 0, bDir.z).normalize(), lf = new V(dH.z, 0, -dH.x);
    // up out of the floor and over onto the bot in one arc (a cubic from straight up into the bite's direction)
    const S0 = E.clone().setY(1.0), kk = Math.max(2.5, a.Bh.distanceTo(S0) * 0.55);
    const arc = []; for (let k = 1; k <= 5; k++) arc.push(bez4(S0, S0.clone().add(new V(0, kk, 0)), a.Bh.clone().addScaledVector(bDir, -kk), a.Bh, k / 6, new V()));
    a.R = arc[2].clone();
    trackAdd([TR.p[n - 2], TR.p[n - 1], E.clone().setY(-2.5), S0, ...arc, a.Bh,
      C2.clone().addScaledVector(dH, 5).add(new V(0, -1.8, 0)), C2.clone().addScaledVector(dH, 8.5).add(new V(0, -5.5, 0)), C2.clone().addScaledVector(dH, 10.5).addScaledVector(lf, -3).add(new V(0, -9, 0)), C2.clone().addScaledVector(dH, 8).addScaledVector(lf, -12).add(new V(0, -9.5, -6)), C2.clone().add(new V(sx * 14, -9.5, -22))], 1);
    // where along it the bite lands (the head's middle at Bh)
    let kb = n, bd = 1e9; for (let k = n; k < TR.p.length; k++) { const d = TR.p[k].distanceTo(a.Bh); if (d < bd) { bd = d; kb = k; } }
    let kr = n; bd = 1e9; for (let k = n; k < kb; k++) { const d = TR.p[k].distanceTo(R); if (d < bd) { bd = d; kr = k; } }
    a.sFrom = a.sH; a.sR = TR.c[kr]; a.sB = TR.c[kb]; a.sOut = trackLen(); a.outDone = false;
  }
  // the decals left on the floor: where it went in and where it came out; each fades once the tail has gone through
  const decIn = { t0: -1, end: -1, at: new V() }, decOut = { t0: -1, end: -1, at: new V() };
  const DUST = C('#4a5a62', 0.7), EMBER = C('#ff4d5e', 1.2);
  function floorBreak(at, big, t) {
    rubble(at, big ? 30 : 20, { speed: big ? 12 : 9, up: big ? 15 : 11, spread: big ? 2.4 : 2, size: big ? 1.15 : 1 });
    // (Gid: crisp, not foggy) dark grit and a few embers rather than a cloud, a thin ring, a short warm light
    K.fx.burst(v3.copy(at).setY(0.4), big ? 60 : 40, DUST, { speed: big ? 11 : 8, up: 4, g: 9, life: 1.1, size: 0.45, spread: big ? 3 : 2.2, floor: 0.05, drag: 1.5 });
    K.fx.burst(v3.copy(at).setY(0.6), big ? 24 : 14, EMBER, { speed: big ? 16 : 11, up: 6, g: 14, life: 0.6, size: 0.22, spread: 1.4, floor: 0.05 });
    K.fx.shock(v3.copy(at).setY(0.1), C('#ff4d5e', 0.7), 1, big ? 10 : 7, 0.5, { w: 0.12, k: 0.8 });
    K.fx.light(v3.copy(at).setY(1.5), '#ff6a4d', big ? 30 : 20, 3);
    ctx.juice.shake(big ? 0.6 : 0.35);
  }
  function burrowFrame(a, t, dt, target, look) {
    const e = t - a.t0;
    a.jaw = 0.3; a.eye = 1.6; a.lure = 1.4; a.throat = 0.8;
    if (!a.done) {
      if (e < a.dive) {
        // it speeds up along the track and goes in head first, just past the hole
        const k = e / a.dive;
        a.sH = a.s0 + (a.sIn + 7 - a.s0) * Math.pow(k, 1.8);
        a.jaw = 0.35 + 0.5 * k; a.eye = 1 + 2 * k; a.lure = 1 + 2 * k;
      } else {
        // under the floor it creeps up under the bot and waits there
        const k = clamp((e - a.dive) / Math.max(0.4, a.len - a.dive), 0, 1);
        a.sH = Math.min(a.sEnd, a.sIn + 7 + (a.sEnd - a.sIn - 7) * ease(k * 1.25));
        // the tell: the floor under Art's bot strobes red, faster as the burst comes, cracks running out from it
        a.fl = (a.fl || 0) + dt * (3 + 9 * k) * TAU;
        const fl = 0.55 + 0.45 * Math.sin(a.fl);
        v5.copy(a.Eout).lerp(art, 0.45);
        crackSet(crackOut, v5, 7.5, 0.12 + 0.55 * k, fl, 0, Math.min(1, (e - a.dive) * 6), t);
        warnSet(art, (0.55 + 0.45 * fl) * Math.min(1, (e - a.dive) * 5), t, 6 + 2 * k);
        // something moving under the floor: puffs of dust and grit over the head
        trackAt(a.sH, v4);
        if (v4.y < -2 && Math.random() < dt * 22) K.fx.burst(v3.set(v4.x, 0.2, v4.z), 4, DUST, { speed: 3, up: 3, g: 6, life: 0.9, size: 0.5, spread: 1.4, floor: 0.05 });
        if (Math.random() < dt * (6 + 20 * k)) K.fx.spark(v3.set(a.Eout.x + rnd(-3, 3), 0.15, a.Eout.z + rnd(-2, 4)), v4.set(rnd(-0.5, 0.5), rnd(2, 5) * (0.5 + k), rnd(-0.5, 0.5)), EMBER, { size: 0.24, life: 0.5, g: 10, floor: 0.05 });
        if (!a.warned) { a.warned = true; sfx('levRumble', (a.len - a.dive) * 1000); }
      }
      trackAt(a.sH, target); trackAt(a.sH + 4, look);
      if (!a.inDone && a.sH >= a.sIn) { a.inDone = true; decIn.t0 = t; decIn.end = -1; decIn.at.copy(a.Ein); floorBreak(a.Ein, false, t); sfx('levBurrow'); }
      // (the streamer's one-line view can give the word longer than the windup said: it waits under the bot for it)
      if (t - a.t0 > a.len + 3.5) burrowEnd(a, 15);
      return;
    }
    warnSet(art, 0, t);
    const s = t - a.t1;
    if (a.how === 'cancel') {
      // called off under the floor: it carries on under and away, the body after it
      a.sH += dt * 20; trackAt(a.sH, target); trackAt(a.sH + 4, look);
      crackSet(crackOut, v5.copy(a.Eout).lerp(art, 0.45), 7.5, 0.6, 0, 0, Math.max(0, 1 - s * 2), t);
      if (s > 1.4) burrowEnd(a, 20);
      return;
    }
    const hit = a.how === 'blockFail', C2 = a.contact;
    if (s < 0.2) {
      // up out of the floor head first, jaws wide
      a.sH = a.sFrom + (a.sR - a.sFrom) * ease(s / 0.2);
      trackAt(a.sH, target); look.copy(target).add(v4.set(0, 12, 0)).add(v3.copy(C2).sub(target).setY(0).multiplyScalar(0.3));
      a.jaw = 1.25; a.eye = 3; a.lure = 3; a.throat = 2.5;
      if (!a.outDone && target.y > -2) { a.outDone = true; decOut.t0 = t; decOut.end = -1; decOut.at.copy(a.Eout); floorBreak(a.Eout, true, t); sfx('levBurrowOut'); }
    } else if (s < 0.45) {
      // the top of the burst: it hangs there a beat, jaws wide over the bot (Gid: big moments need time to read)
      a.sH = a.sR; target.copy(a.R).add(v4.set(Math.sin(t * 47) * 0.15, Math.sin(s * 30) * 0.2, 0)); look.copy(C2).add(v4.set(0, 1.5, 0));
      a.jaw = 1.3; a.eye = 3; a.lure = 3; a.throat = 3;
    } else if (s < 0.57) {
      a.sH = a.sR + (a.sB - a.sR) * easeIn((s - 0.45) / 0.12);
      trackAt(a.sH, target); look.copy(C2).addScaledVector(v4.copy(C2).sub(a.R).normalize(), 10);
      a.jaw = 1.25; a.eye = 3; a.lure = 3; a.throat = 3;
    } else if (s < 0.75) {
      a.sH = a.sB; contact(a, t); trackAt(a.sB, target); look.copy(C2).addScaledVector(v4.copy(C2).sub(a.R).normalize(), 10);
      if (hit) { target.x += Math.sin(t * 55) * 0.25; tiltV += Math.sin(t * 40) * 2; }
      a.jaw = hit ? 0.05 : 0.5; a.eye = 2.5;
    } else if (s < 2.2) {
      // on past the bot's left side and down into the sea; the rest of it pours out of the floor after it
      const k = (s - 0.75) / 1.45;
      a.sH = a.sB + (a.sOut - a.sB) * (k * 0.8 + 0.2 * smooth(k));
      trackAt(a.sH, target); trackAt(a.sH + 5, look);
      a.jaw = 0.45 - 0.2 * k; a.eye = 2;
      if (!a.fell && target.y < 0.4 && k > 0.1) { a.fell = true; burstWater(v4.copy(target).setY(0), false, t); sfx('splash'); }
    } else {
      // the tail runs out through both holes after it, on along the track under the sea
      a.sH = a.sOut + (s - 2.2) * (a.sOut - a.sB) / 1.45;
      trackAt(a.sH, target); trackAt(a.sH + 5, look);
      if (s > 3.8) burrowEnd(a, (a.sOut - a.sB) / 1.45);
    }
    relaxTrack(a.sH - 9, dt);
    // body dust: where the body goes in and comes out of the floor it throws up grit
    if (Math.random() < dt * 14) K.fx.burst(v3.copy(a.Ein).setY(0.3), 3, DUST, { speed: 4, up: 3, g: 6, life: 0.8, size: 0.5, spread: 1.6, floor: 0.05 });
    if (s > 0.2 && Math.random() < dt * 14) K.fx.burst(v3.copy(a.Eout).setY(0.3), 3, DUST, { speed: 4, up: 3, g: 6, life: 0.8, size: 0.5, spread: 1.6, floor: 0.05 });
  }
  // the strike is over: the body leaves the track and eases back into the swim
  function burrowEnd(a, speed) {
    if (atk !== a) return;
    burS = a.sH; burV = speed; burW = 1;
    if (decIn.t0 >= 0 && decIn.end < 0) decIn.end = tNow + 0.8;
    if (decOut.t0 >= 0 && decOut.end < 0) decOut.end = tNow + 1.6;
    atk = null;
  }
  const Tq = Array.from({ length: SEG }, () => new V());
  function decals(t) {
    for (const [D, m, hole] of [[decIn, crackIn, 1], [decOut, crackOut, 1]]) {
      if (D.t0 < 0) continue;
      const g = smooth((t - D.t0) / 0.35), aa = D.end < 0 ? 1 : 1 - smooth((t - D.end) / 1.6);
      if (aa <= 0) { D.t0 = -1; m.visible = false; continue; }
      crackSet(m, D.at, D === decOut ? 7.5 : 6.5, 0.5 + 0.5 * g, 0, hole * g, aa, t);
      // light from the broken floor, cooling
      if (D.end < 0 || t < D.end + 0.8) ctx.lightPool(D === decIn ? 0 : 5, v3.copy(D.at).setY(0.5), '#ff6a4d', 0.6 * aa * (0.8 + 0.2 * Math.sin(t * 9)));
    }
  }

  // ---------- events ----------
  const ATTACKS = ['lunge', 'sweep', 'breach', 'leap', 'twister', 'coil', 'burrow', 'storm', 'vortex', 'jet', 'surge'];
  // the coil reads from higher up: the director plays this in place of the game shot while it winds up and lands. It
  // starts where the game shot is and cranes up and back (a glide, never a cut), keeps the bot above the word line and
  // the whole ring in frame, and comes back down to the game shot as it unwinds
  const coilCam = { pos: new V(), hi: new V(), look: new V(), lk: new V() };
  const stagCam = new V();
  const shots = {
    // (Gid: "the camera shifts are too many") the stagger: one steady glide in from the game shot on the weakened serpent
    // it starts where the game shot is, eases a little toward the serpent and back, so neither end is a jump
    stagger: { pri: 4, free: true, parts: [{ len: 1.6, fov: 40, omega: 3, pose: (c, out) => {
      const k = Math.sin(Math.PI * clamp(c.u, 0, 1)) * 0.22;
      out.pos.copy(stagCam).lerp(headPos, k);
      out.look.copy(headPos).lerp(art, 0.35).setY(2.6);
    } }] },
    // the cutscenes: from behind and beside the bot, low, looking up at where it comes out of the sea
    levTx2: { pri: 5, free: true, parts: [{ len: 3.9, fov: 62, omega: 3.5, pose: (c, out) => {
      const E = tx ? tx.E : art;
      out.pos.set(art.x + 14, 3, art.z + 15);
      out.look.copy(E).setY(clamp(headPos.y * 0.85, 1, 20)); out.look.x += (headPos.x - E.x) * 0.5;
    } }] },
    levTx3: { pri: 5, free: true, parts: [{ len: 3.7, fov: 58, omega: 3, pose: (c, out) => {
      // three quarters on from the side away from the body, so the coils stay behind the head
      const R = tx ? tx.R : headPos, mid = v6.copy(art).lerp(R, 0.6);
      txCamV.copy(R).sub(art).setY(0).normalize(); txCamV.set(-txCamV.z, 0, txCamV.x);
      if (txCamV.dot(out.look.copy(q[Math.floor(SEG / 2)]).sub(mid).setY(0)) > 0) txCamV.negate();
      out.pos.copy(mid).addScaledVector(txCamV, 24 - 3 * clamp(c.u, 0, 1)); out.pos.z += 10; out.pos.y = 5;
      out.look.copy(headPos).setY(headPos.y - 3);
    } }] },
    // the face-off: side on to the line from the bot to the head, low, a slow push in on the knot
    levClash: { pri: 4, duringThreat: true, parts: [{ len: 6, fov: 46, omega: 3, pose: (c, out) => {
      const mid = out.look.copy(art).lerp(headPos, 0.55); mid.y = Math.max(6, mid.y);
      // on the side of the line away from the body, so the coils never come between the camera and the beams
      txCamV.copy(headPos).sub(art).setY(0).normalize(); txCamV.set(-txCamV.z, 0, txCamV.x);
      if (txCamV.dot(v6.copy(q[Math.floor(SEG / 2)]).sub(mid).setY(0)) > 0) txCamV.negate();
      out.pos.copy(mid).addScaledVector(txCamV, 30 - 4 * clamp(c.u, 0, 1)); out.pos.y = mid.y + 2.5;
    } }] },
    levCoil: { pri: 3, duringThreat: true, parts: [{ len: 4, fov: 37, omega: 4.5, pose: (c, out) => {
      const k = smooth(c.u / 0.12) * (1 - smooth((c.u - 0.84) / 0.16));
      out.pos.copy(coilCam.pos).lerp(coilCam.hi.set(art.x + 2, 19, art.z + 33), k);
      out.look.copy(coilCam.lk.set(0, 6, -3.5).lerp(art, 0.12)).lerp(coilCam.look.set(art.x, 0, art.z - 5), k);
      out.fov = 37 + 7 * k;
    } }] },
  };
  function startAtk(kind, ms, t, d = {}) {
    if (atk && atk.mark) atk.mark.off();
    if (atk && atk.orb) atk.orb.pop();
    const side = (headPos.x - art.x) >= 0 ? 1 : -1;
    atk = { kind, t0: t, len: Math.max(0.6, ms / 1000), done: false, from: headPos.clone(), side, entered: false, hitDone: false, surfaced: false };
    // the burrow's tell is its own flash on the floor, and only once it is under (the word comes up with it)
    if (kind !== 'burrow') { atk.mark = K.fx.mark(v1.copy(art).setY(0.06), kind === 'breach' || kind === 'leap' ? 3.8 : kind === 'coil' ? 9 : 3.2, '#ff4d5e', 1); atk.mark.track(out => out.copy(art)); }
    if (kind === 'burrow') { atk.dive = Math.max(0.6, (d.dive || 1500) / 1000); burrowStart(atk); sfx('levRush'); }
    // the strike: it rears on the flank it is already on, 10 units up, a little in front of Art
    // (left of centre or near it: the right of the stream is under the chat and the camera slot)
    atk.stance = new V(art.x - 2 - (side < 0 ? 5 : 0), 10.5, art.z - 14);
    if (kind === 'lunge') { atk.orb = K.fx.orb(ctx.pal.a, out => mouthW(out)); sfx('levCharge', ms); }
    // (5 Dec 2026) the water jet: it rears higher than for the strike, its jaws filling with water
    if (kind === 'jet') { atk.stance.y = 14; atk.stance.z -= 3; atk.orb = K.fx.orb('#8fe4ff', out => mouthW(out)); sfx('levCharge', ms); }
    // the surge: it dives and lurks far out in front, then races in under the surface behind a wall of water
    if (kind === 'surge') { atk.L0 = new V(art.x + side * 8, -7, art.z - 50); sfx('levRush'); }
    // the storm (phase 3): it rears straight up out of the sea, lures blazing at the sky, and calls a bolt down on Art
    // the vortex (phase 3, Gid: "spins fast to create a vortex that sucks in the bots"): it races round the whirlpool,
    // faster and tighter, the sea spinning with it, and drags Art's bot in toward the middle
    if (kind === 'vortex') { atk.ang = Math.atan2(headPos.z - whirl.position.z, headPos.x - whirl.position.x); atk.spin = 0.6; atk.art0 = art.clone(); sfx('levRush'); sfx('levCharge', ms); }
    // the water tornado: it rears on its flank and raises a funnel between it and Art's bot that creeps toward him
    if (kind === 'twister') { atk.tw = new V(art.x + side * 9, 0, art.z - 20); atk.tw0 = atk.tw.clone(); atk.ang = 0; sfx('levCharge', ms); sfx('levSurface'); }
    if (kind === 'storm') { atk.stance = new V(clamp(headPos.x, -14, 14), 17, Math.min(headPos.z, art.z - 16)); sfx('levCharge', ms); sfx('levSurface'); }
    // the tail sweep: the tail rises out of the sea on the other flank, level with Art; the head watches from this one
    if (kind === 'sweep') { atk.tailUp = new V(art.x - side * 12.5, 12.5, art.z - 1.5); sfx('levSurface'); }
    // the coil: the head races round Art's bot and the body rings it, sunk on the camera's side
    if (kind === 'coil') {
      const a0 = Math.atan2(headPos.x - art.x, -(headPos.z - art.z));
      atk.a0 = a0; atk.a1 = Math.ceil((a0 + 4.6) / TAU) * TAU; atk.ah = a0; atk.R = 10.5;
      sfx('levCoil', ms); sfx('levSurface');
      shots.levCoil.parts[0].len = atk.len + 1.7; coilCam.pos.copy(ctx.camPos); want('levCoil');
    }
  }
  function resolve(how, t) {
    const a = atk; if (!a || a.done) return;
    a.done = true; a.how = how; a.t1 = t; a.fromS = headPos.clone();
    if (a.mark) { a.mark.off(); a.mark = null; }
    const hit = how === 'blockFail';
    a.contact = hit ? ctx.artAim(new V()) : ctx.shieldAt(new V());
    if (a.kind === 'breach') a.emerge = new V(a.contact.x, 0, a.contact.z - (hit ? 5.2 : 4.2));
    if (a.kind === 'burrow' && how !== 'cancel') burrowOut(a);
    if (a.kind === 'sweep') a.tailFrom = (a.tailNow || a.tailUp).clone();
    if (how === 'cancel' && a.kind === 'vortex' && ctx.bot) ctx.bot.goTo(null);
    if (how === 'cancel') { if (a.orb) { mouthW(v1); K.fx.burst(v1, 60, '#bfefff', { speed: 12, g: 2, life: 0.6, size: 0.35 }); K.fx.shock(v1, C('#3ee6ff'), 0.5, 7, 0.5, { flat: false, face: ctx.camPos }); a.orb.pop(); a.orb = null; } kbHV += 4; return; }
    if (a.kind === 'lunge') sfx('levStrike');
    if (a.kind === 'storm') { boltTo(a.contact, true); contact(a, t); }
    if (a.kind === 'vortex') {
      if (hit) { if (ctx.bot) ctx.bot.goTo({ x: whirl.position.x, z: whirl.position.z + 2, lift: 0.4 }); }
      else { contact(a, t); if (ctx.bot) ctx.bot.goTo(null); K.fx.shock(v1.copy(a.contact).setY(0.3), C('#bfefff'), 1, 12, 0.6, { w: 0.15 }); ctx.juice.shake(0.5); }
    }
    if (a.kind === 'twister') { a.twAt = a.tw.clone(); a.dodge = new V(art.x + (art.x > 0 ? -1 : 1) * 7.5, 0, art.z + 2); }
    if (a.kind === 'sweep') sfx('levSweep');
    if (a.kind === 'coil') { sfx('levStrike'); a.Rfrom = a.R; a.ahFrom = a.ah; }
  }
  // the moment an attack lands: on Art's bot or on the barrier
  function contact(a, t) {
    if (a.hitDone) return; a.hitDone = true;
    const hit = a.how === 'blockFail', at = a.contact;
    if (a.orb) { a.orb.pop(); a.orb = null; }
    if (hit) {
      // (Gid, crisp: saturated colour, not a white wash)
      K.fx.burst(at, 60, '#ff6a7a', { speed: 13, g: 8, life: 0.6, size: 0.32 });
      K.fx.burst(at, 18, '#ffd0d0', { speed: 18, g: 4, life: 0.3, size: 0.22 });
      K.fx.light(at, '#ff4d5e', 38, 4);
      K.fx.shock(at, C('#ff4d5e'), 0.5, 4.2, 0.4, { flat: false, face: ctx.camPos, w: 0.25 });
      sfx(a.kind === 'sweep' ? 'levClang' : 'levCrunch');
      ctx.juice.stop(70);
    } else {
      K.fx.burst(at, 55, '#7fe8ff', { speed: 14, g: 6, life: 0.55, size: 0.3, dir: v1.copy(at).sub(headPos).setY(0).normalize().negate(), dirK: 0.5 });
      K.fx.light(at, '#3ee6ff', 35, 4);
      K.fx.shock(at, C('#3ee6ff'), 0.5, 4.8, 0.4, { flat: false, face: ctx.camPos, w: 0.25 });
      K.fx.shock(v1.copy(at).setY(0.1), C('#3ee6ff'), 1, 8, 0.5);
      sfx('levClang'); kbHV += a.kind === 'sweep' ? 0 : 5; headFlash = 1;
    }
    if (a.kind === 'sweep') { ripple(at, 6, 1.2); K.fx.burst(v1.copy(at).setY(0.3), 60, '#cfefff', { speed: 12, up: 2, g: 16, life: 1, size: 0.4, spread: 1.5, floor: 0.05 }); }
    ctx.juice.shake(hit ? 0.5 : 0.4);
  }
  function event(n, d, t) {
    if (n === 'windup' && ATTACKS.includes(d.kind)) startAtk(d.kind, d.ms, t, d);
    if (n === 'windup' && d.kind === 'clash') { clearAtk(); stare = null; clashL = { t0: t, live: t + d.ms / 1000, len: d.len / 1000, pos: 0, from: headPos.clone(), R: new V(clamp(art.x, -8, 8), 13, art.z - 21), C: new V(), started: false, end: false }; shots.levClash.parts[0].len = (d.ms + d.len) / 1000 + 1.8; want('levClash'); sfx('levSurface'); sfx('levCharge', d.ms); }
    if (n === 'attack' && d.kind === 'clash' && clashL) { clashL.end = true; clashL.endT = t; clashL.won = !!d.won; }
    if (n === 'windup' && d.kind === 'spit') { spitT = t; orb = K.fx.orb(ctx.pal.a, out => mouthW(out)); orb.grow(0.6); }
    if ((n === 'block' || n === 'blockFail' || n === 'cancel') && atk && ATTACKS.includes(d.attack)) resolve(n, t);
    if (n === 'packet' && d.returned) {
      // on the line the ids are ours, so the one sent back is the one nearest Art
      let p = pk.get(d.id);
      if (!p && lineMode) { let best = Infinity; for (const [, r] of pk) if (!r.back && r.left < best) { best = r.left; p = r; } }
      if (p && !p.back) { p.back = t; p.from.copy(p.m.position); }
    }
    if (n === 'weak' && d.hit && weakR.i >= 0) { segFlash[weakR.i] = 1; K.fx.burst(weakR.core.getWorldPosition(v1), 70, '#ffffff', { speed: 15, g: 6, life: 0.7, size: 0.35 }); K.fx.shock(v1, C('#ffffff'), 0.4, 3.5, 0.35, { flat: false, face: ctx.camPos, w: 0.2 }); }
    if (n === 'decoy' && decoyR.i >= 0) { segFlash[decoyR.i] = 1; K.fx.burst(decoyR.core.getWorldPosition(v1), 50, '#ff4d5e', { speed: 11, g: 4, life: 0.6, size: 0.35 }); }
    if (n === 'phase') {
      for (const [, r] of pk) r.m.visible = false; pk.clear();
      if (atk) { const o2 = orb; orb = null; clearAtk(); orb = o2; }
      if (TX_LEN[d.n] && !dead) txStart(d.n, t);
      else { roarT = t; lightning(true); sfx('levRoar'); want('levRoar'); ripple(v1.copy(headPos).setY(0), 9, 1.3, 1.6); }
    }
    if (n === 'countdown') want('levRise');
    if (n === 'hit') {
      const imp = Math.min(2.4, 0.35 + (d.amount || 0) * 0.012) * (d.crit ? 1.5 : 1);
      const i = d.src === 'weak' && weakR.i >= 0 ? weakR.i : d.at === 'head' ? 1 : frontI;
      for (let k = -3; k <= 3; k++) { const j = i + k; if (j >= 1 && j < SEG) { segKick[j] = Math.max(segKick[j], imp * (1 - Math.abs(k) * 0.22)); segFlash[j] = Math.max(segFlash[j], 0.6 - Math.abs(k) * 0.15); } }
      if (waves.length > 3) waves.shift();
      waves.push({ i, t0: t, k: imp });
      if (d.at === 'head' || d.src === 'packet') { kbHV += imp * 3; tiltV += (Math.random() < 0.5 ? -1 : 1) * imp * 3; headFlash = Math.max(headFlash, d.crit ? 1 : 0.5); }
      if (d.crit || d.src === 'weak') bigFlash = 0.8;
    }
    if (n === 'win') { dead = true; deadT = 0; clearAtk(); clashEnd(true); if (fin) fin.killT = t; else { want('levKill'); sfx('levDie'); } }
    if (n === 'stagger') { stagCam.copy(ctx.camPos); clearAtk(); clashEnd(true); for (const [, r] of pk) r.m.visible = false; pk.clear(); weakT = t; }
    if (n === 'finisherBeat') finBeat(d, t);
    if (n === 'botHit') finHit(d.k);
  }
  function txStart(n, t) {
    stare = null; idle = null; surgeUntil = 0;
    const side = headPos.x >= art.x ? 1 : -1;
    tx = { n, t0: t, len: TX_LEN[n], from: headPos.clone(), side, E: new V(clamp(art.x, -6, 6), 0, art.z - 24), R: new V(clamp(headPos.x, -12, 12), 17, Math.min(headPos.z, art.z - 18)), beats: {} };
    want(n === 2 ? 'levTx2' : 'levTx3');
    sfx('levSurface');
  }
  // what the cutscene asks of the head this frame: it fills o (target, look, jaw, throat, eyes, lures, follow, neck)
  function txFrame(t, dt, o) {
    const x = tx, s = t - x.t0, B = x.beats;
    const once = k => (B[k] ? false : (B[k] = true));
    txRun = -1;
    if (x.n === 2) {
      const D0 = v4.copy(x.E).add(v5.set(x.side * 14, -12, -10));
      if (s < 1.1) { o.target.copy(x.from).lerp(D0, smooth(s / 1.1)); o.look.copy(D0).add(v5.set(0, -6, 0)); o.neckDown = 1; o.follow = 6; }
      else if (s < 1.5) {
        // under: the sea goes flat and a ring of light swells where it will come up
        o.target.copy(D0).lerp(v5.copy(x.E).setY(-13), smooth((s - 1.1) / 0.4)); o.look.copy(x.E).setY(20); o.neckDown = 1;
        if (Math.random() < dt * 14) ripple(v5.copy(x.E).add(v3.set(rnd(-2, 2), 0, rnd(-2, 2))), rnd(2, 5), 1, 0.8);
        ctx.lightPool(4, v5.copy(x.E).setY(0.5), ctx.pal.c, 1.2 * smooth((s - 1.1) / 0.4));
      } else if (s < 2.5) {
        // the breach: straight up out of the sea, the body pouring out behind
        const u = (s - 1.5) / 1.0, e = 1 - Math.pow(1 - u, 2.2);
        o.target.copy(x.E).add(v5.set(0, -13 + 36 * e, 5 * u)); o.look.copy(o.target).add(v5.set(0, 10, 6)); o.jaw = 0.4 + 0.6 * u; o.eye = 3; o.lure = 3; o.fast = true; o.follow = 14;
        if (once('up')) { burstWater(x.E, true, t); sfx('levRush'); ctx.juice.shake(0.7); ripple(x.E, 10, 1.4, 1.8); }
        txRun = u * (SEG + 4) - 2;
        ctx.lightPool(4, v5.copy(x.E).setY(2), ctx.pal.c, 1.6 * (1 - u));
      } else if (s < 3.05) {
        // the top: it bends over toward the bot and roars down at it
        const u = (s - 2.5) / 0.55;
        o.target.copy(x.E).add(v5.set(0, 23 - 3 * u, 5 + 7 * u)); o.look.copy(aimV).setY(aimV.y + 2); o.jaw = 1.2; o.throat = 3.5; o.eye = 3.5; o.lure = 3.5; o.fast = true; o.follow = 10;
        if (once('roar')) { sfx('levRoar'); lightning(true); ctx.juice.shake(0.8); bigFlash = 0.7; }
        txRun = SEG + 2;
      } else {
        // and down again beside it, into the sea in front of the bot
        const u = clamp((s - 3.05) / (x.len - 3.05), 0, 1), e = u * u;
        o.target.copy(x.E).add(v5.set(x.side * 11 * e, 20 - 32 * e, 12 + 6 * e)); o.look.copy(o.target).add(v5.set(x.side * 4, -10, 4)); o.jaw = 0.5; o.fast = true; o.follow = 12;
        if (headPos.y < 0.5 && once('in')) { burstWater(v5.copy(headPos).setY(0), true, t); sfx('splash'); ctx.juice.shake(0.5); }
      }
    } else {
      if (s < 1.1) {
        // it rears high, looking up at the storm
        o.target.copy(x.from).lerp(x.R, smooth(s / 1.1)); o.look.copy(x.R).add(v5.set(0, 14, -8)); o.follow = 7; o.eye = 1 + 2 * s; o.lure = 1 + s;
      } else if (s < 2.7) {
        // the bolt hits its head; the cracks run down the body and it roars at the bot
        o.target.copy(x.R).add(v5.set(Math.sin(t * 31) * 0.25, Math.sin(t * 2) * 0.4, 0));
        const r = smooth((s - 1.25) / 0.3) * (1 - smooth((s - 2.4) / 0.3));
        o.look.copy(x.R).add(v5.set(0, 14, -8)).lerp(v3.copy(aimV).setY(aimV.y + 2), smooth((s - 1.2) / 0.3)); o.jaw = 1.2 * r; o.throat = 1 + 3 * r; o.eye = 3.5; o.lure = 3.5;
        if (once('bolt')) { boltTo(v5.copy(headPos), true); bigFlash = 1; headFlash = 1; skyFlash = 1; ctx.juice.shake(1); kbHV += 5; }
        if (s > 1.3 && once('roar')) { sfx('levRoar'); ctx.juice.shake(0.7); ripple(v5.copy(headPos).setY(0), 10, 1.3, 1.6); }
        txRun = (s - 1.15) / 1.2 * (SEG + 4) - 2;
        if (Math.random() < dt * 25) { mouthW(v5); K.fx.spark(v5, v3.set(rnd(-3, 3), rnd(2, 6), rnd(-3, 3)), C('#ff4da6', 1.6), { size: 0.35, life: 0.5, g: 6 }); }
      } else {
        const u = smooth((s - 2.7) / (x.len - 2.7));
        o.target.copy(x.R).lerp(o.idle, u); o.look.copy(aimV); o.jaw = 0.3; o.follow = 6;
      }
    }
  }
  function clashEnd(now) {
    const c = clashL; if (!c) return;
    for (const b of [c.beam, c.bot]) if (b) b.t = now ? b.life : Math.max(b.t, b.life - 0.3);
    clashL = null;
  }
  function clearAtk() { if (atk) { if ((atk.kind === 'vortex' || atk.kind === 'twister') && ctx.bot) ctx.bot.goTo(null); if (atk.mark) atk.mark.off(); if (atk.orb) atk.orb.pop(); if (atk.kind === 'burrow' && atk.sH != null) { burS = atk.sH; burV = 15; burW = 1; decIn.end = decIn.end < 0 ? tNow : decIn.end; decOut.end = decOut.end < 0 ? tNow : decOut.end; } } atk = null; if (orb) { orb.pop(); orb = null; } }

  // targets from the snapshot: which segment is the weak point and which the decoy
  // The streamer's page runs the fight on one line of words (InlineLine): its snapshot has no targets,
  // and the specials live in s.line.tags instead (kind, ms, el). Read them there, with an id made from
  // the kind and the total, which stays the same for as long as the special is lit.
  let lineMode = false;
  function fromLine(line) {
    const out = [];
    (line.tags || []).forEach(g => { if (g && g.first && g.ms) out.push({ id: 'L' + g.kind + g.ms, kind: g.kind, left: Math.max(0, g.ms - g.el), total: g.ms }); });
    return out;
  }
  function apply(s) {
    lastS = s;
    lineMode = !s.targets.length && !!s.line;
    const tgs = lineMode ? fromLine(s.line) : s.targets;
    if (lineMode) packets(tgs.filter(x => x.kind === 'packet'));
    const weak = tgs.find(x => x.kind === 'weak'), decoy = tgs.find(x => x.kind === 'decoy');
    if (weak && weakI < 0) {
      // the segment nearest Art that is well out of the water
      let best = -1, bz = -1e9;
      for (let i = 4; i < SEG - 5; i++) if (q[i].y > 3 && q[i].z > bz) { bz = q[i].z; best = i; }
      weakI = best >= 0 ? best : clamp(frontI, 4, SEG - 6);
      sfx('plates');
    }
    if (!weak) weakI = -1;
    if (decoy && decoyI < 0) { let best = -1, bz = 1e9; for (let i = 4; i < SEG - 4; i++) if (Math.abs(i - weakI) > 6 && q[i].y > 2.5 && q[i].z < bz) { bz = q[i].z; best = i; } decoyI = best >= 0 ? best : (weakI + 10) % (SEG - 4) + 2; }
    if (!decoy) decoyI = -1;
  }
  let launchN = 0;
  function packets(list, t) {
    const live = new Set();
    for (const p of list) {
      live.add(p.id);
      let r = pk.get(p.id);
      if (!r) {
        const m = pkPool.find(x => !x.visible); if (!m) continue;
        m.visible = true; head.updateMatrixWorld();
        const n = [...pk.values()].filter(x => !x.back).length;
        r = { m, from: new V(), left: p.left, total: p.total, delay: Math.min(n * 0.24, p.total / 1000 * 0.4), age: 0, out: false, back: 0 };
        mouthW(m.position); pk.set(p.id, r);
      }
      r.left = p.left; r.total = p.total;
    }
    for (const [id, r] of pk) if (!live.has(id) && !r.back) {
      // landed on Art: it bursts on his bot
      ctx.artAim(v1);
      K.fx.burst(v1, 40, '#ff8a8a', { speed: 9, g: 8, life: 0.5, size: 0.3 }); K.fx.light(v1, '#ff4d5e', 25, 6);
      r.m.visible = false; pk.delete(id);
    }
    void t;
  }

  // the coil's ring round Art's bot: segment i sits behind the head on a ring of radius a.R. The half of it on the
  // camera's side runs under the water, so nothing ever crosses the bot or the word line; pulled tight it winds up
  // into a knot, and past one turn the rest of the body peels off back to its swim
  function coilAt(a, t, i, out) {
    const u = clamp((t - a.t0) / a.len, 0, 1);
    let w = !a.done ? smooth(u / 0.3) : a.how === 'cancel' ? 1 - smooth((t - a.t1) / 1.2) : 1 - (a.unwind || 0);
    // (5 Dec 2026) the ring is wide enough for the rigid plates (each joint inside its limit) and each turn rises clear of
    // the one under it, so the coils stack instead of passing through each other
    const old = window.__levOldSpine, R = Math.max(old ? 3.4 : 4.8, a.R), ai = a.ah - i * (old ? 2.85 : 3.1) / R, turns = (a.ah - ai) / TAU;
    w *= 1 - smooth((turns - 1.05) / 0.35);
    if (w <= 0) return;
    const tight = smooth((6.5 - R) / 2.6);
    const sink = smooth((-Math.cos(ai) - 0.05) / 0.45);
    const y = (1.7 + Math.sin(ai * 3 + t * 4) * 0.35) * (1 - sink) - 3.4 * sink;
    v4.set(art.x + Math.sin(ai) * R, y * (1 - tight) + ((1.4 + turns * (old ? 2.6 : 5.6)) * (1 - sink) - 2.4 * sink) * tight, art.z - Math.cos(ai) * R);
    out.lerp(v4, w);
  }

  // ---------- the finisher (1 Dec 2026, Gid: the lunge and miss was right but too fast to appreciate) ----------
  // It rears, lunges at Art's bot and misses in slow motion (the bot rolls aside, the jaws snap shut on air beside it),
  // whips its head back across at it (the bot hops over), takes a flying kick to the side of the skull and goes down
  // dazed. The bot draws its blade, jumps on top of the head, runs down the neck and drives the blade into the back at the
  // base of the neck, then runs from there to the tail dragging it through the back while the wound opens in light behind it, backflips off
  // the tail and lands in the middle of the screen facing the camera, and flicks the blade clean. Behind it the blasts
  // run from the tail up the body to the head, and the head goes last: the kill.
  // The body is keyframed here (layouts in Art's frame: x to the right, z toward the camera, from his spot), so it moves
  // as one heavy creature with no rope to flail. Times are on the scene clock; slow motion stretches them.
  // (Gid, v2: the stab at the base of the neck and one run from there to the tail) the run is 0.7 s longer than before
  const FT = { lunge: 1.4, miss: 1.8, swipe: 2.3, counter: 2.95, knock: 3.25, summon: 3.6, jump: 4.35, dash: 4.9, stab: 5.7, impact: 6.15, run: 6.55, flip: 8.9, apex: 9.2, land: 10.0, flick: 10.45, chain: 11.2, kill: 13.1, len: 15.1 };
  const CORE = 3, finGone = new Uint8Array(SEG);
  // when the blade cut each segment, when its pillar starts to rise, when its segment blew (finisher seconds)
  const finCut = new Float32Array(SEG).fill(-1), finRise = new Float32Array(SEG).fill(-1), finGoneAt = new Float32Array(SEG).fill(-1);
  const segTop = (i, out, up = 1.6) => out.copy(q[i]).setY(q[i].y + (segR[i] || 2) + up);
  const LAY = {
    // (Gid: "a weird tail action") the rear-up's body curls round to the right with its tail where the lie's tail lies, so
    // going down dazed moves the body a little, not the tail across the arena
    rear: { head: [4, 9.5, -13], spine: [[5.5, 7, -17], [7, 3.5, -21], [5, 1.8, -25.5], [9, 1.6, -27], [14, 1.6, -23.5], [16.5, 1.8, -17.5], [16.5, 2.0, -11.5], [14.5, 2.2, -6], [10.5, 2.6, -2.5]], gap: 2.6 },
    lie: { head: [-9, 3.0, -6], look: [-3, 2.0, 6], spine: [[-11.5, 2.6, -11], [-9, 2.2, -16], [-3, 2.3, -18.5], [3, 2.3, -18], [9, 2.2, -15], [13, 2.1, -10], [14.5, 2.1, -5.5], [12.5, 2.4, -3.0], [9.0, 2.9, -2.0]], gap: 2.0 },
  };
  function finisher(F) {
    const B0 = F.art(new V());
    const O = new V(clamp(B0.x, -3, 3), 0, B0.z);
    const W = (a, out = new V()) => out.set(O.x + a[0], a[1], O.z + a[2]);
    fin = { t0: null, O, B0: B0.clone(), W, e: -1, heat: 0.3, thrash: 0, headGone: false, chainI: SEG, killed: false };
    finGone.fill(0); finCut.fill(-1); finRise.fill(-1); finGoneAt.fill(-1);
    // where the body starts: the weakened pose as it is now, sampled down its length
    fin.stag = { head: headPos.clone(), look: headPos.clone().addScaledVector(hFwd, 10), spine: [2, 5, 8, 11, 14, 17, 20, 23, 26].map(i => q[i].clone()), gap: 2.4 };
    const lay = L => ({ head: W(L.head), look: L.look ? W(L.look) : B0.clone(), spine: L.spine.map(a => W(a)), gap: L.gap });
    fin.rear = lay(LAY.rear); fin.lie = lay(LAY.lie);
    // the lunge: the jaws go past the bot's right side, low, toward the camera
    const M = B0.clone().add(new V(2.7, 0.7, 1.2)), d = M.clone().sub(fin.rear.head).normalize();
    fin.miss = { head: M.clone().addScaledVector(d, -8.1).add(new V(0, 0.68, 0)), spine: null, gap: 2.6 };
    fin.miss.look = fin.miss.head.clone().addScaledVector(d, 12);
    fin.missD = d;
    const A = W([6, 2.5, -14]);
    fin.miss.spine = [fin.miss.head.clone().lerp(fin.rear.head, 0.4).add(new V(0, 0.8, 0)), fin.miss.head.clone().lerp(fin.rear.head, 0.75).add(new V(0, 0.8, 0)), ...fin.rear.spine.slice(0, 7)];
    fin.over = fin.rear.head.clone().lerp(fin.miss.head, biteP(FT.swipe));   // where the recoil leaves the head for the swipe
    // the swipe: back across in front of the bot at its height, from its right to its left
    fin.sw0 = W([5.5, 3.5, -3]); fin.sw1 = W([-4, 3.3, -2]); fin.swA = A;
    fin.daze = fin.lie.head;
    const P2 = fn => out => fn(out);
    const skullSide = out => out.copy(fin.sw1).add(v5.set(-1.4, 1.5, 0.8));
    const skullTop = out => { out.copy(fin.lie.head).add(v5.set(0, 3.35, 0)); return out; };
    // the dash: from the top of the head down the neck to the middle of the back; the run: from there to the tail
    const along = (i0, i1) => (u, out) => { const x = i0 + (i1 - i0) * clamp(u, 0, 1), a = Math.min(SEG - 2, Math.floor(x)); segTop(a, out, 1.6); segTop(a + 1, v4, 1.6); return out.lerp(v4, x - a); };
    const dash = (u, out) => { skullTop(out); segTop(CORE - 1, v4, 1.6); return out.lerp(v4, smooth(u)); };   // off the skull and down the neck, no further
    fin.LAND = W([0, B0.y, 1.5]);
    const beats = [
      { at: 0, name: 'rear', cam: 'lvRear', music: 'cue', sfx: 'levRoar', bot: { move: 'rise', len: 0.8 } },
      { at: FT.lunge, name: 'lunge', cam: 'lvMiss', slow: [0.22, 1.2], sfx: 'lunge', bot: { move: 'evade', side: -1, to: P2(o => o.copy(B0).add(v5.set(-3.2, -0.3, 0.6))), look: P2(o => o.copy(fin.rear.head)), len: 0.42 } },
      { at: FT.miss, name: 'miss', stop: 90, sfx: 'snapAir', shake: 0.3 },
      { at: FT.swipe, name: 'swipe', cam: 'lvSwipe', slow: [0.4, 0.5], sfx: 'levSwipe', bot: { move: 'hop', peak: 3.8, look: P2(o => o.copy(fin.sw0)), len: 0.62 } },
      { at: FT.counter, name: 'counter', cam: 'lvCounter', bot: { move: 'kick', to: P2(skullSide), len: 0.56 } },
      { at: FT.summon, name: 'summon', cam: 'lvSummon', slow: [0.35, 0.9], bot: { move: 'blade', len: 0.7 } },
      { at: FT.jump, name: 'jump', cam: 'lvJump', bot: { move: 'leap', to: P2(skullTop), peak: 3.2, blade: 1, len: 0.55 } },
      { at: FT.dash, name: 'dash', cam: 'lvRun', sfx: 'whoosh', bot: { move: 'drag', up: true, path: dash, len: FT.stab - FT.dash } },
      { at: FT.stab, name: 'stab', cam: 'lvStab', bot: { move: 'stab', to: P2(o => segTop(CORE, o, 1.55)), look: P2(o => o.copy(q[CORE + 3])), len: 0.75 } },
      { at: FT.impact, name: 'impact', stop: 140, slow: [0.25, 0.8], shake: 0.8, flash: 0.3, sfx: 'levStab' },
      { at: FT.run, name: 'run', cam: 'lvRun', sfx: ['whoosh', 'levUnzip'], bot: { move: 'drag', path: along(CORE, SEG - 1), len: FT.flip - FT.run } },
      { at: FT.flip, name: 'flip', cam: 'lvFlip', bot: { move: 'flip', to: P2(o => o.copy(fin.LAND)), peak: 6.5, len: FT.land - FT.flip } },
      { at: FT.apex, name: 'apex', slow: [0.3, 0.9] },
      { at: FT.land, name: 'land', cam: 'lvHero', shake: 0.3 },
      { at: FT.flick, name: 'flick', bot: { move: 'flick', len: 0.7 } },
      { at: FT.chain, name: 'chain', sfx: 'levRoar', bot: { move: 'hold', len: 6 } },
      { at: FT.kill, name: 'kill', kill: true, shake: 0.9, sfx: ['levBurst', 'levDie'] },   // no screen flash: a small hot core at the head and a dark-edged ring (Gid: no white-outs)
    ];
    // a camera never inside the body: lifted clear of any segment near it
    const clearCam = p => { for (let k = 0; k < 3; k++) for (let i = 1; i < SEG; i++) { if (finGone[i]) continue; const r = (segR[i] || 2) + 3, dd2 = p.distanceTo(q[i]); if (dd2 < r) p.y += r - dd2 + 0.5; } return p; };
    const runDir = (c, out) => { let bi = 1, bd = 1e9; for (let i = 1; i < SEG - 1; i++) { const dd2 = c.bot.distanceTo(q[i]); if (dd2 < bd) { bd = dd2; bi = i; } } return out.copy(q[Math.min(SEG - 1, bi + 2)]).sub(q[Math.max(1, bi - 1)]).setY(0).normalize(); };
    const rd = new V(), sd = new V();
    const shots = {
      lvRear: { fov: 44, omega: 4, pose: (c, o) => { o.pos.copy(fin.B0).add(v5.set(3.5, 0.8, 16)); clearCam(o.pos); o.look.copy(headPos).lerp(fin.B0, 0.45); } },
      lvMiss: { fov: 44, omega: 3, pose: (c, o) => { o.pos.copy(fin.B0).add(v5.set(-17, -0.8, 9)); o.look.copy(fin.B0).add(v5.set(2.5, 0.8, -3.5)); } },
      lvSwipe: { fov: 46, omega: 4, pose: (c, o) => { o.pos.copy(fin.B0).add(v5.set(7, 1.5, 18)); o.look.copy(fin.B0).add(v5.set(-1.2, 2.6, -3)); } },
      lvCounter: { fov: 44, omega: 5, pose: (c, o) => { o.pos.copy(fin.B0).add(v5.set(-1, 1.5, 19)); clearCam(o.pos); o.look.copy(c.bot).lerp(headPos, 0.45); } },
      lvSummon: { fov: 42, omega: 3, pose: (c, o) => { o.pos.copy(fin.B0).add(v5.set(4, -0.8, 13)); clearCam(o.pos); o.look.copy(fin.B0).add(v5.set(-2.5, 1.2, -4)); } },
      lvJump: { fov: 44, omega: 4, pose: (c, o) => { o.pos.copy(fin.lie.head).add(v5.set(8, 2.5, 17)); clearCam(o.pos); o.look.copy(fin.lie.head).add(v5.set(0, 3, 0)).lerp(c.bot, 0.6); } },
      lvRun: { fov: 50, omega: 3, pose: (c, o) => { runDir(c, rd); sd.set(-rd.z, 0, rd.x); if (sd.z < 0) sd.negate(); o.pos.copy(c.bot).addScaledVector(rd, 3).addScaledVector(sd, 21).add(v5.set(0, 8, 0)); clearCam(o.pos); o.look.copy(c.bot).addScaledVector(rd, -5).add(v5.set(0, -1.5, 0)); } },
      // the stab, from above and to the left of the head: the head and the base of its neck both in the frame, the bot clear above the head as the blade goes in
      lvStab: { fov: 44, hand: 0.04, pose: (c, o) => { fin.W([-24, 15, -8], o.pos); clearCam(o.pos); segTop(CORE, o.look, 1.5).lerp(headPos, 0.25); } },
      lvFlip: { fov: 46, omega: 4, pose: (c, o) => { o.pos.copy(fin.LAND).add(v5.set(-6, 2.8, 17)); o.look.copy(c.bot).lerp(fin.LAND, 0.3).add(v5.set(0, 0.5, 0)); } },
      lvHero: { fov: 44, omega: 2, pose: (c, o) => { const u = c.u || 0; o.pos.copy(fin.LAND).add(v5.set(0, 0.8 + 0.5 * u, 11.5 - 0.8 * u)); o.look.copy(fin.LAND).add(v5.set(0, 0.6, -9)); } },
    };
    shots.lvHero.len = FT.len - FT.land + 2;
    return { beats, shots, len: FT.len };
  }
  // the keyframed body at e seconds into the finisher: { head, look, spine, gap, jaw, eye, lure, throat, roll, heat, segC }
  const lerpL = (A, B, k) => ({ head: A.head.clone().lerp(B.head, k), look: A.look.clone().lerp(B.look, k), spine: A.spine.map((p, i) => p.clone().lerp(B.spine[i], k)), gap: A.gap + (B.gap - A.gap) * k });
  const hotC = new THREE.Color(), orC = new THREE.Color();
  // the bite (Gid, v2: "unrealistic and mechanical"): one progress curve from the rear-up (0) to the jaws beside the bot (1):
  // drawn back first, then a lunge that keeps accelerating to a slight overshoot, the snap, and a spring back
  function biteP(x) {
    if (x < FT.lunge) return -0.28 * smooth((x - 0.7) / (FT.lunge - 0.7));
    if (x < FT.miss) return -0.28 + 1.36 * Math.pow((x - FT.lunge) / (FT.miss - FT.lunge), 2.3);
    const v = x - FT.miss; return 1.08 - 0.43 * smooth(v / 0.45) + 0.06 * Math.sin(v * 16) * Math.exp(-v * 7);
  }
  // the head goes by the curve; each knot of the neck and body behind it follows the same curve a little later
  function bitePose(x, L) {
    const F = fin;
    L.head.add(v5.copy(F.miss.head).sub(F.rear.head).multiplyScalar(biteP(x)));
    L.spine.forEach((p, i) => p.add(v5.copy(F.miss.spine[i]).sub(F.rear.spine[i]).multiplyScalar(biteP(x - 0.045 * Math.min(i + 1, 6)))));
    return L;
  }
  function finPose(e, t) {
    const F = fin; let L, jaw = 0.5, eye = 1.5, lure = 1.2, throat = 1, roll = 0;
    if (e < FT.lunge) {
      // rearing up, then drawing back on the neck as the jaw opens wider and wider
      const w = smooth((e - 0.7) / (FT.lunge - 0.7));
      L = bitePose(e, lerpL(F.stag, F.rear, smooth(e / 0.9))); L.look = F.B0.clone();
      jaw = 0.35 + 0.45 * smooth(e / 0.9) + 0.45 * w; eye = 3; lure = 3; throat = 3; L.head.x += Math.sin(t * 40) * 0.1 * smooth(e / 1.2) * (1 - w);
    } else if (e < FT.swipe) {
      // the lunge and the snap: the jaw wide open as it reaches, shut in a tenth of a second on the miss, then the recoil
      const v = e - FT.miss;
      L = bitePose(e, lerpL(F.rear, F.rear, 0));
      L.look = v < 0 ? F.miss.look.clone() : L.head.clone().addScaledVector(F.missD, 12);
      jaw = v < 0 ? 1.25 + 0.15 * (e - FT.lunge) / (FT.miss - FT.lunge) : 0.04 + 1.36 * (1 - smooth(v / 0.1));
      if (v < 0) { eye = 3; lure = 3; throat = 3; } else eye = 2.6;
    }
    else if (e < FT.knock) {
      // the swipe: an arc back across in front of the bot, the head turned into it
      const k = smooth((e - FT.swipe) / (FT.counter - FT.swipe));
      const h = bez3(F.over, F.sw0, F.sw1, k, new V()), h2 = bez3(F.over, F.sw0, F.sw1, Math.min(1, k + 0.05), new V());
      const tg = h2.sub(h); if (tg.lengthSq() < 1e-6) tg.set(-1, 0, 0); tg.normalize();
      L = { head: h, look: h.clone().addScaledVector(tg, 8).add(new V(0, -0.5, 0)), spine: null, gap: 2.5 };
      L.spine = [h.clone().lerp(F.swA, 0.33).add(new V(0, 1, 0)), h.clone().lerp(F.swA, 0.66).add(new V(0, 0.6, 0)), ...F.rear.spine.slice(1, 8)];
      if (e < FT.swipe + 0.3) { const R = bitePose(e, lerpL(F.rear, F.rear, 0)), b = 1 - smooth((e - FT.swipe) / 0.3); L.spine.forEach((p, i) => p.lerp(R.spine[i], b)); }
      jaw = 0.85; eye = 3; roll = -0.3 * Math.sin(k * Math.PI);
      if (e > FT.counter) { L.head = F.sw1.clone(); L.look = F.sw1.clone().add(new V(-8, -0.5, 0)); }
    } else if (e < FT.summon + 1.6) {
      // knocked aside by the kick, down and dazed; the body settles into its lie
      const k = 1 - Math.pow(1 - clamp((e - FT.knock) / 0.35, 0, 1), 3);
      const kb = smooth((e - FT.knock - 0.2) / 1.8);
      const sw = { head: F.sw1, look: F.sw1.clone().add(new V(-8, -0.5, 0)), spine: [F.sw1.clone().lerp(F.swA, 0.33).add(new V(0, 1, 0)), F.sw1.clone().lerp(F.swA, 0.66).add(new V(0, 0.6, 0)), ...F.rear.spine.slice(1, 8)], gap: 2.5 };
      L = lerpL(sw, F.lie, kb); L.head = F.sw1.clone().lerp(F.lie.head, k); L.look = sw.look.clone().lerp(F.lie.look, k);
      roll = 0.6 * k * (1 - 0.7 * kb); jaw = 0.5 - 0.15 * kb; eye = 0.7; lure = 0.6; throat = 0.6;
    } else if (e < FT.chain) {
      L = lerpL(F.lie, F.lie, 0); roll = 0.18; jaw = 0.35 + 0.08 * Math.sin(t * 2.3); eye = 0.6 + (e > FT.impact ? 2 : 0); lure = 0.6; throat = 0.7;
      // the stab: the whole body flinches round the wound; the run: it writhes
      const fl = e > FT.impact ? Math.exp(-(e - FT.impact) * 3) : 0, wr = e > FT.run && e < FT.flip ? 0.6 : 0;
      L.spine.forEach((p, i) => { p.y += 0.9 * fl * Math.exp(-Math.pow(i - 0.5, 2) / 3) + Math.sin(t * 6 + i) * 0.25 * wr; });
      if (e > FT.impact) { jaw = 1.1 * Math.max(fl, 0.4); throat = 2.5; L.head.y += 1.2 * fl; }
      L.head.y += Math.sin(t * 1.4) * 0.15;
    } else {
      // the chain: it rears up and screams as the blasts climb the body
      const k = smooth((e - FT.chain) / 0.6);
      L = lerpL(F.lie, F.lie, 0); L.head.add(new V(-0.5, 5.5 * k, -3 * k)); L.look = L.head.clone().add(new V(1, 12, 4)).lerp(F.lie.look, 1 - k);
      L.spine[0].y += 2.5 * k; L.head.x += Math.sin(t * 31) * 0.25 * k; L.head.y += Math.sin(t * 27) * 0.2 * k;
      jaw = 1.3; eye = 3; lure = 2.5; throat = 3.5;
    }
    // the wound: from the stab to wherever the bot has run, the back split open in light
    // where the bot is along the back right now (the nearest segment to it): the light never runs ahead of it
    let runI = CORE;
    // (Gid: the glow ran ahead of the blade) a segment lights only once the blade's tip has gone past it along the back
    if (e > FT.run && ctx.bot && ctx.bot.bladeTip) { ctx.bot.bladeTip(v4); let k = F.runMax || CORE; while (k < SEG - 1) { v3.copy(q[k + 1]).sub(q[k]); if (v3.dot(v5.copy(v4).sub(q[k + 1])) < 0) break; k++; } F.runMax = k; runI = k; }
    if (e > FT.flip) runI = SEG - 1;
    // (Gid) the cut glows white, lit the moment the blade passes through each segment; each cut segment's pillar of light
    // rises a little after, one after another along the run
    if (e > FT.impact) for (let i = CORE; i <= runI; i++) if (finCut[i] < 0) { finCut[i] = Math.max(e, FT.impact); finRise[i] = Math.max(finCut[i] + 0.08, i > CORE ? finRise[i - 1] + 0.04 : 0); }
    const segC = i => {
      if (e > FT.chain && !finGone[i] && i > F.chainI - 4) return orC.set('#ff8a3d').multiplyScalar(1.6 + Math.sin(t * 30 + i));
      if (finCut[i] >= 0) { const w = 1.15 + 1.1 * Math.exp(-(e - finCut[i]) * 6); return hotC.setRGB(w, w * 1.03, w * 1.08); }
      if (e > FT.impact && e < FT.chain) return hotC.copy(ctx.pal.a).multiplyScalar(0.18);
      return null;
    };
    return { head: L.head, look: L.look, spine: L.spine, gap: L.gap, jaw, eye: Math.min(eye, 2.2), lure: Math.min(lure, 1.6), throat: Math.min(throat, 1.4), roll, heat: e > FT.chain ? 0.7 : e > FT.impact ? 0.12 : 0.3, segC };
  }
  // what happens on each beat; and the moments of contact the bot reports (botHit)
  function finBeat(d, t) {
    if (!fin) return;
    if (fin.t0 == null) fin.t0 = t;
    if (d.skip) { fin.t0 = t - FT.len; finGone.fill(1); fin.headGone = true; return; }
    const b = d.beat;
    if (b === 'miss') { mouthW(v1); K.fx.burst(v1, 24, '#9ff6ff', { speed: 7, g: 4, life: 0.4, size: 0.22 }); }
    if (b === 'impact') {
      segTop(CORE, v1, 0.2);
      K.fx.burst(v1, 70, '#3ee6ff', { speed: 13, g: 6, life: 0.8, size: 0.32 }); K.fx.burst(v1, 26, '#ffd84a', { speed: 9, up: 5, g: 9, life: 0.8, size: 0.26 });
      K.fx.shock(v1.clone().setY(q[CORE].y + 0.5), C('#3ee6ff', 0.8), 1, 7, 0.55, { w: 0.12, k: 0.8 }); K.fx.light(v1, '#3ee6ff', 45, 4); debris(v1, 10, { speed: 7 }); headFlash = 0.6;
    }
    if (b === 'chain') { roarT = t; fin.chainT = t; }
  }
  function finHit(k) {
    if (!fin) return;
    if (k === 'kick') { headFlash = 1; ctx.juice.shake(0.5); ctx.juice.stop(80); sfx('levCrunch'); }
    if (k === 'flick') {
      // the drops of light thrown off the blade
      const B = ctx.bot && ctx.bot.bladeTip ? ctx.bot : null;
      if (B) { B.bladeTip(v1); v2.copy(v1).sub(fin.LAND).setY(0.2).normalize(); K.fx.burst(v1, 34, '#3ee6ff', { speed: 10, dir: v2, dirK: 0.85, g: 16, life: 0.9, size: 0.2 }); K.fx.burst(v1, 14, '#9ff6ff', { speed: 7, dir: v2, dirK: 0.7, g: 16, life: 0.8, size: 0.16 }); }
      sfx('levFlick');
    }
  }
  // the pillars: each grows up out of its cut segment over half a second and stays lit; when its segment blows it flares
  // wide and bright for a moment and goes with it
  function finPillars(e, t) {
    let n = 0;
    for (let i = CORE; i < SEG; i++) {
      if (finRise[i] < 0 || e < finRise[i]) continue;
      const g = smooth((e - finRise[i]) / 0.25), u = finGoneAt[i] >= 0 ? e - finGoneAt[i] : -1;
      if (u > 0.3 || (fin.headGone && u < 0)) continue;
      const fl = u >= 0 ? Math.exp(-u * 14) : 0;   // short: the chain blows several segments at once, so the flares must not stack into a wash
      const k = (0.85 + 0.08 * Math.sin(t * 7 + i * 1.7)) * (u >= 0 ? (1 + 0.9 * fl) * (1 - u / 0.3) : 1) * Math.min(1, g * 3);
      const r = 0.2 * (1 + 0.5 * fl), h = (13 + 2.5 * Math.sin(i * 2.3)) * g;
      segTop(i, tmpO.position, -0.5); tmpO.quaternion.identity(); tmpO.scale.set(r, Math.max(0.01, h), r); tmpO.updateMatrix();
      pillars.setMatrixAt(n, tmpO.matrix); pilA[n] = k; n++;
    }
    pillars.count = n; pillars.visible = n > 0;
    if (n) { pillars.instanceMatrix.needsUpdate = true; pilGeo.attributes.aK.needsUpdate = true; }
  }
  // a dark edge for a shockwave: a soft black band just outside the bright ring, so the ring reads against the light behind
  const dkMat = K.own(new THREE.ShaderMaterial({
    uniforms: { uA: { value: 0 } },
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform float uA; varying vec2 vP; void main(){ float r = length(vP), x = (r - 0.82) / 0.18; float a = smoothstep(0.0, 0.35, x) * smoothstep(1.0, 0.6, x); gl_FragColor = vec4(0.0, 0.0, 0.0, a * uA); }',
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
  }));
  const dkRing = new THREE.Mesh(G.own(new THREE.RingGeometry(0.82, 1, 64, 1)), dkMat); dkRing.visible = false; dkRing.renderOrder = 4; group.add(dkRing);
  const dk = { t: -1, life: 1, r0: 1, r1: 5 };
  function darkRing(at, r0, r1, life) { dk.t = 0; dk.life = life; dk.r0 = r0; dk.r1 = r1; dkRing.position.copy(at); dkRing.visible = true; }
  function darkRingStep(dt) {
    if (dk.t < 0) return;
    dk.t += dt; const u = dk.t / dk.life; if (u >= 1) { dk.t = -1; dkRing.visible = false; return; }
    dkRing.lookAt(ctx.camPos); dkRing.scale.setScalar(dk.r0 + (dk.r1 - dk.r0) * (1 - Math.pow(1 - u, 3))); dkMat.uniforms.uA.value = 0.75 * (1 - u);
  }
  // the finisher's frame effects: sparks along the open wound, the chain of blasts, the head going last
  function finFX(e, t, dt) {
    if (e > FT.impact && e < FT.chain && Math.random() < dt * 30) { const i = Math.round(CORE + Math.random() * ((fin.runMax || CORE) - CORE)); segTop(i, v1, -0.3); K.fx.spark(v1.add(v4.set(rnd(-0.4, 0.4), 0, rnd(-0.4, 0.4))), v4.set(rnd(-0.3, 0.3), rnd(1, 3), rnd(-0.3, 0.3)), C(Math.random() < 0.7 ? '#ffffff' : '#bfe6ff', 0.9), { size: 0.2, life: 0.6, g: 3 }); }
    finPillars(e, t);
    if (e >= FT.chain + 0.3 && fin.chainI > 1) {
      // tail to head over about 1.6 s, each blast a little bigger
      const reach = SEG - 1 - Math.floor((e - FT.chain - 0.3) / 1.6 * (SEG - 1));
      while (fin.chainI > Math.max(1, reach)) {
        const i = --fin.chainI; if (i < 1) break;
        finGone[i] = 1; finGoneAt[i] = e; const k = 1 - i / SEG;
        K.fx.burst(q[i], 22 + Math.round(18 * k), i % 2 ? '#ff8a3d' : '#ffd84a', { speed: 9 + 5 * k, g: 4, life: 0.8, size: 0.4 + 0.2 * k });
        K.fx.burst(q[i], 12, '#3ee6ff', { speed: 12, g: 4, life: 0.6, size: 0.26 });
        debris(q[i], 6, { speed: 7 });
        if (i % 3 === 0) { K.fx.shock(q[i], C('#ff8a3d', 0.7), 0.5, 5 + 3 * k, 0.5, { flat: false, face: ctx.camPos, w: 0.15 }); K.fx.light(q[i], '#ff8a3d', 30 + 20 * k, 4); sfx('levBlast', k); ctx.juice.shake(0.15 + 0.2 * k); }
        if (q[i].y < 2) ripple(q[i], 4, 1);
      }
    }
    if (e >= FT.kill && !fin.headGone) {
      fin.headGone = true; v1.copy(headPos);
      // the head goes: a short, small white-hot core, sparks, and a thin bright ring with a dark edge running out ahead of it
      K.fx.burst(v1, 46, '#3ee6ff', { speed: 15, g: 3, life: 0.8, size: 0.3 }); K.fx.burst(v1, 30, '#ffd84a', { speed: 11, g: 4, life: 0.9, size: 0.28 }); K.fx.burst(v1, 18, '#ff4da6', { speed: 13, g: 4, life: 0.7, size: 0.24 });
      K.fx.burst(v1, 10, '#ffffff', { speed: 3, g: 0, life: 0.22, size: 0.9 });
      K.fx.shock(v1, C('#3ee6ff', 0.8), 0.8, 14, 0.8, { flat: false, face: ctx.camPos, w: 0.12, k: 0.7 }); darkRing(v1, 0.8, 14.8, 0.8); K.fx.light(v1, '#3ee6ff', 18, 6); debris(v1, 70, { speed: 13 });
      for (let i = 1; i < SEG; i++) finGone[i] = 1;
      if (headPos.y < 3) burstWater(v1.clone().setY(0), true, t);
    }
    if (e > FT.kill && e < FT.kill + 1.6 && Math.random() < dt * 40) debris(v5.set(fin.O.x + rnd(-24, 24), rnd(12, 20), fin.O.z + rnd(-30, -4)), 1, { v: v4.set(0, -rnd(1, 4), 0), g: 6, life: 3, size: 0.6 });
  }

  // ---------- frame ----------
  let tNow = 0;
  function update(t, dt, S) {
    tNow = t;
    // the finisher drives the body through the same held-pose path as the storyboard stills
    const PO = poseO || (fin && fin.t0 != null ? finPose(t - fin.t0, t) : null);
    finishing = !!S.finishing;
    if (S.dead && !dead) { dead = true; deadT = 0; clearAtk(); }
    if (!S.dead && dead && !S.lost) { reset(); }
    if (dead) deadT += dt;
    if (S.phase !== phaseN) phaseN = S.phase;
    // the look of each phase: gold lures and spines in 2, cracked armour and raised spines in 3
    spineK += ([0, 1, 1.25, 1.6][phaseN] - spineK) * Math.min(1, dt * 2);
    crackK += ((phaseN >= 3 ? 1 : 0) - crackK) * Math.min(1, dt * 1.5);
    lureCol.copy(phaseN >= 2 ? ctx.pal.c : ctx.pal.a);
    bigFlash = Math.max(0, bigFlash - dt * 5); headFlash = Math.max(0, headFlash - dt * 4);
    boltK = Math.max(0, boltK - dt * 3.5); skyFlash = Math.max(0, skyFlash - dt * 2.5);
    boltMat.opacity = boltK > 0.6 ? 1 : boltK * (Math.random() < 0.5 ? 1 : 0.3);
    if (S.phase >= 2 && !dead && Math.random() < dt * (S.phase >= 3 ? 0.09 : 0.05)) lightning(Math.random() < 0.35);
    // bursts of speed between attacks, and a close pass now and then
    const calm = !atk && !tx && !clashL && !dead && !finishing && !fin;
    surgeT -= dt; closeT -= dt;
    // (1 Dec 2026, Gid: "at times it should move much faster") a surge is now a sprint: about three and a half times the
    // swim for two seconds or so, easing in and out
    if (surgeT < 0 && calm) { surgeUntil = t + rnd(1.7, 2.5); surgeT = rnd(3.5, 6.5); sfx('levRush'); }
    surge += ((t < surgeUntil ? 1 : 0) - surge) * Math.min(1, dt * (t < surgeUntil ? 2.6 : 1.6));
    if (closeT < 0 && calm) { closeTo = closeTo ? 0 : 1; closeT = closeTo ? rnd(5, 7) : rnd(9, 14); }
    closeK += ((atk || finishing || dead ? 0 : closeTo) - closeK) * Math.min(1, dt * 0.7);
    const speed = [0, 0.64, 0.76, 0.9][phaseN] * (1 + surge * 2.5) * (S.enraged ? 1.25 : 1) * (fin ? 0 : dead ? Math.max(0, 1 - deadT) : finishing ? 0.12 : 1);
    speedNow += (speed * (stare || stareSlow ? 0.45 : 1) - speedNow) * Math.min(1, dt * 2.2); stareSlow = 0;
    serpS += dt * speedNow;
    // springs: the head thrown back by hits and blocks, and tilted
    kbHV += (-kbH * 70 - kbHV * 9) * dt; kbH = clamp(kbH + kbHV * dt, -0.5, 3);
    tiltV += (-tilt * 60 - tiltV * 7) * dt; tilt = clamp(tilt + tiltV * dt, -0.6, 0.6);

    crackIn.visible = crackOut.visible = false; warn.visible = false;
    // ----- the head: where it wants to be -----
    pathAt(serpS, v1); pathAt(serpS + 0.04, v2);
    travelV.copy(v2).sub(v1).normalize();
    // the head rides high on the swim, and goes right under with the body where it dives
    const dipH = dipAt(serpS);
    v1.y = (4.2 + (v1.y + 11 * dipH) * 0.45 + Math.sin(t * 1.3) * 0.35) * (1 - dipH) + (v1.y - 1) * dipH;
    const idleP = idleV.copy(v1), hp = headPos;
    const target = v2.copy(idleP);
    ctx.artAim(aimV);
    const look = headLook.copy(aimV).add(v3.set(Math.sin(t * 0.37) * 2, 0, 0));
    let jawK = 0.18 + Math.max(0, Math.sin(t * 1.1)) * 0.14, throat = 0.35, eyeK = 1, lureK = 1, follow = 6, snap = false, neckDown = 0, neckDive = 0, swimTo = 0;
    // idle life: a look round now and then, a snap of the jaws
    idleT -= dt;
    if (idleT < 0 && !atk && !dead && !finishing) { idle = { t0: t, kind: Math.random() < 0.5 ? 'look' : 'snap', side: Math.random() < 0.5 ? -1 : 1 }; idleT = rnd(6, 10); }
    if (idle) { const u = (t - idle.t0) / 1.6; if (u > 1 || atk) idle = null; else if (idle.kind === 'look') { look.x += idle.side * 18 * Math.sin(u * Math.PI); look.y += 4 * Math.sin(u * Math.PI); } else { jawK = Math.max(jawK, u < 0.3 ? u / 0.3 * 0.9 : 0.9 * (1 - smooth((u - 0.3) / 0.15))); } }
    blinkT -= dt; if (blinkT < 0) { blink = 1; blinkT = rnd(2.5, 5); } blink = Math.max(0, blink - dt * 7);
    // the stare-down (5 Dec 2026, Gid: "square offs"; phase 2 on): between attacks it comes up out of the sea in front of
    // Art's bot, its head level with the bot, lures and eyes blazing, roars in its face and sinks back to its swim
    stareT -= dt; if (window.__levStare) { window.__levStare = false; stareT = 0; idle = null; }   // test hook for review clips
    if (stareT < 0 && calm && phaseN >= 2 && !idle) {
      // (Gid: "violently seizing") it rises where it already is, straight up off its own swim like the lightning call,
      // instead of being hauled across to a spot in front of the bot, which ran the head back into its own body
      stare = { t0: t, roared: false, from: headPos.clone(), at: new V(clamp(headPos.x, -12, 12), 11, Math.min(headPos.z, art.z - 15)) };
      stareT = rnd(16, 24); sfx('levSurface');
    }
    if (stare) {
      const s2 = t - stare.t0;
      if (atk || dead || finishing || fin || s2 > 4.4) stare = null;
      else {
        const e = smooth(s2 / 1.3) * (1 - smooth((s2 - 3.3) / 1.1));
        // (5 Dec 2026) it rears up off its swim and keeps gliding on while it stares: holding the head still let the body
        // swim on into a knot behind it (the bone check counted hundreds of overstretched joints a second)
        v3.copy(target).add(v4.set(0, 7.5, 0)); v3.y = Math.max(v3.y, 10);
        target.lerp(v3, e); look.lerp(v5.copy(aimV).setY(aimV.y + 2), e); eyeK = 1 + 2.5 * e; lureK = 1 + 2.5 * e; follow = 6;
        if (s2 > 1.4 && s2 < 2.6) {
          const r = Math.sin(clamp((s2 - 1.4) / 1.2, 0, 1) * Math.PI); jawK = Math.max(jawK, 1.15 * r); throat = 1 + 2.5 * r;
          if (!stare.roared) { stare.roared = true; sfx('levRoar'); ctx.juice.shake(0.45); ripple(v4.copy(headPos).setY(0), 6, 1.2, 1); }
        }
      }
    }
    // the phase cutscene drives the head instead of the swim or an attack
    if (window.__levTx) { const n = window.__levTx; window.__levTx = 0; if (atk) clearAtk(); txStart(n, t); }
    if (tx && (t - tx.t0 > tx.len || dead)) { tx = null; txRun = -1; }
    if (tx) {
      const o = txO; o.target = target; o.look = look; o.idle = idleP; o.jaw = jawK; o.throat = throat; o.eye = eyeK; o.lure = lureK; o.follow = follow; o.neckDown = 0; o.fast = false;
      txFrame(t, dt, o);
      jawK = o.jaw; throat = o.throat; eyeK = o.eye; lureK = o.lure; follow = o.follow; neckDown = o.neckDown; txFast = o.fast;
    } else txFast = false;
    if (clashL && (dead || fin)) clashEnd(true);
    if (clashL) {
      const c = clashL, s2 = t - c.t0;
      if (S.b && S.b.clash) c.pos = S.b.clash.pos;
      if (window.__levClashPos != null) c.pos = window.__levClashPos;
      // it rears in front of the bot, its jaws filling, and holds there swaying while the beams push
      target.copy(c.from).lerp(c.R, ease(Math.min(1, s2 / 1.2))); target.x += Math.sin(t * 1.3) * 0.6; target.y += Math.sin(t * 1.7) * 0.4;
      look.copy(aimV).setY(aimV.y + 1); eyeK = 3.5; lureK = 3.5; follow = 7;
      jawK = 0.4 + 0.85 * smooth(s2 / (c.live - c.t0)); throat = 1 + 3 * smooth(s2 / (c.live - c.t0));
      if (t < c.live && Math.random() < dt * 40) { mouthW(v5); K.fx.suck(v5, 4, 2, Math.random() < 0.5 ? '#ffffff' : '#ff4da6', 0.45, 0.25); }
      if (t >= c.live) {
        mouthW(v4); ctx.artAim(v5);
        let k = 0.5 - c.pos * 0.38;
        if (c.end) { const e = clamp((t - c.endT) / 0.3, 0, 1); k = c.won ? 0.12 * (1 - e) : 0.88 + 0.14 * e; }
        c.C.copy(v4).lerp(v5, clamp(k, -0.02, 1.02));
        if (!c.started) {
          c.started = true; sfx('levStrike'); ctx.juice.shake(0.7);
          const b1 = c.beam = K.fx.beam(v4, c.C, '#ff5ab4', 1.4, c.len + 1.2, { grow: 0.15, follow: (p, q) => { if (!clashL) { b1.t = b1.life; return; } mouthW(p); q.copy(clashL.C); } });
          const b2 = c.bot = K.fx.beam(v5, c.C, '#3ee6ff', 1.2, c.len + 1.2, { grow: 0.15, follow: (p, q) => { if (!clashL) { b2.t = b2.life; return; } ctx.artAim(p); q.copy(clashL.C); } });
        }
        jawK = 1.25; throat = 4;
        // lightning crackles down its beam; the knot where they meet churns
        for (let j = Math.round(dt * 60); j > 0; j--) K.fx.spark(v6.copy(v4).lerp(c.C, Math.random()), v3.set(rnd(-4, 4), rnd(-4, 4), rnd(-4, 4)), Math.random() < 0.5 ? C('#ff4da6', 1.6) : WHITE, { size: rnd(0.15, 0.3), life: 0.2, g: 0, drag: 2 });
        for (let j = Math.round(dt * 200); j > 0; j--) K.fx.spark(c.C, v3.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize().multiplyScalar(rnd(6, 18)), Math.random() < 0.4 ? C('#3ee6ff', 1.6) : Math.random() < 0.5 ? C('#9fe8ff', 1.6) : C('#ff4da6', 1.6), { size: rnd(0.2, 0.45), life: rnd(0.25, 0.5), g: 2, drag: 1.5 });
        if (Math.random() < dt * 8) K.fx.shock(c.C, C('#ffffff'), 0.4, rnd(3, 5), 0.3, { flat: false, face: ctx.camPos, w: 0.2 });
        K.fx.light(c.C, '#ffffff', 60 + Math.sin(t * 40) * 20, 10);
        ctx.juice.shake(0.08); kbHV += Math.max(0, c.pos) * dt * 30;
        if (c.end && t - c.endT > 0.35) {
          if (c.won) { mouthW(v4); K.fx.burst(v4, 120, '#3ee6ff', { speed: 18, g: 6, life: 0.8, size: 0.4 }); K.fx.burst(v4, 60, '#ffffff', { speed: 22, g: 4, life: 0.5, size: 0.3 }); K.fx.light(v4, '#3ee6ff', 80, 4); kbHV += 12; tiltV += 6; headFlash = 1; bigFlash = 1; ctx.juice.shake(1.2); ctx.juice.stop(120); sfx('levRoar'); }
          else { K.fx.burst(v5, 120, '#ffffff', { speed: 18, g: 6, life: 0.7, size: 0.4 }); K.fx.shock(v5, C('#ff4d5e'), 0.6, 8, 0.5, { flat: false, face: ctx.camPos }); ctx.juice.shake(1); }
          clashEnd(false);
        }
      }
    }
    // forward: partly along the swim, partly toward Art
    const a = atk;
    if (a) {
      const u = clamp((t - a.t0) / a.len, 0, 1);
      if (a.kind === 'lunge') {
        neckDive = 1;
        if (!a.done) {
          // races to its stance on the flank, then rears back on an S of neck, swaying, the jaws filling with light
          const e = ease(u / 0.3), rear = smooth((u - 0.3) / 0.6), tremble = smooth((u - 0.8) / 0.2);
          target.copy(a.from).lerp(a.stance, e);
          if (e < 0.98) target.y += Math.sin(e * Math.PI) * 2.5;
          v3.copy(aimV).sub(a.stance).setY(0).normalize();
          target.addScaledVector(v3, -3.4 * rear).add(v5.set(-v3.z * Math.sin(t * 2.3) * 0.9 * rear, 2.4 * rear + Math.sin(t * 1.7) * 0.4 * rear, v3.x * Math.sin(t * 2.3) * 0.9 * rear));
          target.x += Math.sin(t * 47) * 0.14 * tremble; target.y += Math.sin(t * 41) * 0.1 * tremble;
          look.copy(aimV); jawK = 0.25 + 0.95 * smooth(u * 1.1); throat = 0.6 + 3 * u; eyeK = 1 + 2.5 * u; lureK = 1 + 2 * u; follow = u < 0.3 ? 9 : 6;
          if (a.orb) a.orb.grow(0.25 + u * 0.95);
          if (a.mark) a.mark.set(u);
          if (u > 0.2 && Math.random() < dt * (20 + u * 50)) { mouthW(v5); K.fx.suck(v5, 3.5, 2, ctx.pal.a, 0.45, 0.25); }
          if (t - a.t0 > a.len + 1.2) { clearAtk(); }
        } else {
          const s = t - a.t1, dir = v3.copy(a.contact).sub(a.fromS).normalize();
          headFor(a.contact, dir, v5);
          // where it ends up: glancing off the barrier (or through the bot) and into the sea beside it, away from the camera
          if (!a.past) { a.past = new V(a.contact.x - a.side * 6.5, -4, a.contact.z - 3.5); a.pastLook = new V(a.contact.x - a.side * 14, -9, a.contact.z - 8); }
          if (a.how === 'cancel') { target.copy(a.fromS).add(v1.set(Math.sin(s * 30) * 0.6 * (1 - s), 1.5 * Math.sin(Math.min(1, s) * Math.PI), -2)); jawK = 0.5 * (1 - s); if (s > 0.9) atk = null; }
          else if (s < 0.12) {
            // 12 units in an eighth of a second, a streak of light behind the jaws
            target.copy(a.fromS).lerp(v5, easeIn(s / 0.12)); look.copy(a.contact).addScaledVector(dir, 10); jawK = 1.25; snap = true; eyeK = 3; lureK = 3;
            for (let k = 0; k < 3; k++) K.fx.spark(mouthW(v1).addScaledVector(dir, -rnd(0, 3)), v4.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)), ctx.pal.a, { size: 0.55, end: 0, life: 0.3, drag: 0 });
          }
          else if (s < 0.26) { contact(a, t); target.copy(v5); look.copy(a.contact).addScaledVector(dir, 10); jawK = a.how === 'blockFail' ? 0.05 : 0.4; snap = true; eyeK = 2.5;
            if (a.how === 'blockFail') { target.x += Math.sin(t * 55) * 0.25; tiltV += Math.sin(t * 40) * 2; } }
          else if (s < 0.75) {
            // the follow-through: it drives on past and slams into the sea beside the bot instead of backing out
            const e = ease((s - 0.26) / 0.49); target.copy(v5).lerp(a.past, e); look.copy(v5).addScaledVector(dir, 6).lerp(a.pastLook, e); jawK = 0.35; snap = true; tiltV += a.side * 0.8;
            if (!a.fell && hp.y < 0.6) { a.fell = true; burstWater(v1.copy(hp).setY(0), false, t); sfx('splash'); ctx.juice.shake(0.25); }
          }
          else if (s < 2.1) { const e = smooth((s - 0.75) / 1.35); target.copy(a.past).lerp(idleP, e); jawK = 0.25; follow = 4 + e * 4; neckDive = 1 - e; swimTo = 1; }
          else atk = null;
        }
      } else if (a.kind === 'leap') {
        // (5 Dec 2026, Gid: "full body in the air arc and then dive down. it's a fast action. can go off screen") While the
        // word is up it sinks out of sight and lurks off to one side; once it's answered it bursts out in one long fast
        // arc high over the arena, the whole body pouring out of the sea behind the head, and comes down head first on
        // the bots, then carries on into the sea past them with the body following it down through the same hole
        if (!a.L0) a.L0 = new V(art.x + a.side * 52, -7, art.z - 46);
        if (!a.done) {
          // it never stops down there: once at its spot it circles under the surface, so the body keeps flowing in after it
          // (a head holding still left the tail standing up out of the sea)
          const e = smooth(u / 0.35); a.lurkA = (a.lurkA || 0) + dt * 3 * e;
          v5.copy(a.L0).add(v4.set(Math.cos(a.lurkA) * 9 * e, 0, Math.sin(a.lurkA) * 9 * e));
          target.copy(a.from).lerp(v5, e); target.y = a.from.y + (a.L0.y - a.from.y) * smooth(u / 0.15);
          look.copy(a.L0).add(v4.set(-a.side * 10, -2, 6)); neckDown = smooth(u / 0.15); follow = 7;
          // a wake where it lurks
          if (u > 0.35 && Math.random() < dt * 8) ripple(v5.copy(hp).setY(0).add(v4.set(rnd(-3, 3), 0, rnd(-3, 3))), rnd(1.5, 3), 0.8, 0.9);
          if (a.mark) a.mark.set(u);
          if (t - a.t0 > a.len + 1.2) clearAtk();
        } else {
          const s = t - a.t1, T = 1.35;
          if (!a.dir) {
            const st = a.fromS.clone(); st.y = Math.min(st.y, -2);
            a.dir = a.contact.clone().sub(st).setY(0).normalize().setY(-0.75).normalize();
            a.hitP = headFor(a.contact, a.dir, new V());
            // a cubic arc: out of the sea steeply, a high top a little short of the bots, down on them almost straight
            const mid = st.clone().lerp(a.hitP, 0.55);
            a.arc = [st, st.clone().lerp(mid, 0.3).setY(26), mid.clone().setY(46), a.hitP.clone().add(v4.copy(a.dir).multiplyScalar(-16))];
            // after the hit it drives on under the sea, a body length or more, so the whole body pours down through the splash
            // without stopping (turning back early left the body hanging in the air)
            v4.copy(a.dir).setY(0).normalize();
            a.end = a.hitP.clone().addScaledVector(v4, 34).setY(-14); a.end2 = a.end.clone().addScaledVector(v4, 40).add(v5.set(-v4.z, 0, v4.x).multiplyScalar(a.side * 18)).setY(-6);
          }
          if (a.how === 'cancel') { target.copy(a.fromS).lerp(v5.copy(a.fromS).add(v4.set(-a.side * 8, -10, -10)), smooth(s / 1.2)); neckDown = 1; if (s > 1.3) atk = null; }
          else if (s < T) {
            const e = s / T, A = a.arc;
            bez4(A[0], A[1], A[2], A[3], e, target); bez4(A[0], A[1], A[2], A[3], Math.min(1, e + 0.05), look);
            look.addScaledVector(v1.copy(look).sub(target), 4);
            if (e > 0.75) { target.lerp(a.hitP, smooth((e - 0.75) / 0.25)); look.lerp(v1.copy(a.contact).addScaledVector(a.dir, 10), smooth((e - 0.75) / 0.25)); }
            jawK = 0.4 + 0.85 * e; snap = true; eyeK = 3; lureK = 3; throat = 1 + 2 * e;
            if (!a.out && hp.y > 0.2) { a.out = true; burstWater(v1.copy(hp).setY(0), true, t); sfx('levBurst'); sfx('splash'); ctx.juice.shake(0.35); }
          }
          else if (s < T + 0.16) {
            contact(a, t); target.copy(a.hitP); look.copy(a.contact).addScaledVector(a.dir, 10); jawK = a.how === 'blockFail' ? 0.05 : 0.5; snap = true;
            if (!a.slam) { a.slam = true; burstWater(v1.copy(a.contact).setY(0), true, t); K.fx.shock(v1.copy(a.contact).setY(0.3), C('#bfefff'), 1.2, 16, 0.7, { w: 0.2 }); ctx.juice.shake(0.8); sfx('splash'); sfx('dive'); }
          }
          // on down through the sea past the bots, fast, so the body follows it down through the splash
          else if (s < T + 1.7) {
            // down and on at the same speed it came in: a curve through the hit point, under the sea and away
            const e = (s - T - 0.16) / 1.54; bez3(a.hitP, a.end, a.end2, e, target); bez3(a.hitP, a.end, a.end2, Math.min(1, e + 0.06), look); look.addScaledVector(v1.copy(look).sub(target), 4);
            neckDown = 0; follow = 14; snap = true;
            if (Math.random() < dt * 10) ripple(v5.copy(a.contact).setY(0).add(v4.set(rnd(-3, 3), 0, rnd(-3, 3))), rnd(2, 4), 1, 1); }
          else if (s < T + 4.2) {
            // and round in a wide turn back to its swim, never slowing to a stop (it paused where it turned back before)
            if (!a.end3) { v4.copy(a.end2).sub(a.end).setY(0).normalize(); a.end3 = a.end2.clone().addScaledVector(v4, 30).add(v5.set(-v4.z, 0, v4.x).multiplyScalar(a.side * 30)); }
            const e = (s - T - 1.7) / 2.5; bez3(a.end2, a.end3, idleP, e, target); bez3(a.end2, a.end3, idleP, Math.min(1, e + 0.05), look); look.addScaledVector(v1.copy(look).sub(target), 4);
            follow = 10; snap = e < 0.85; swimTo = smooth((e - 0.6) / 0.4); }
          else atk = null;
        }
      } else if (a.kind === 'vortex') {
        const W = whirl.position;
        if (!a.done) {
          // round and round the whirlpool, faster and tighter, the head leading along the turn
          a.spin = Math.min(2.3, a.spin + dt * 1.5); a.ang += a.spin * dt;
          const R = 11 - 3 * u;
          target.set(W.x + Math.cos(a.ang) * R, 1.0 + Math.sin(t * 3) * 0.3, W.z + Math.sin(a.ang) * R * 0.75);
          look.copy(target).add(v5.set(-Math.sin(a.ang), -0.1, Math.cos(a.ang) * 0.75).multiplyScalar(6));
          jawK = 0.3 + 0.5 * u; eyeK = 1 + 2.5 * u; lureK = 1 + 3 * u; follow = 9; swimTo = 0;
          vortexK = Math.max(vortexK, smooth(u / 0.4));
          // the bot is dragged off its spot toward the middle, round with the water
          if (ctx.bot && u > 0.12) {
            const pull = 0.5 * smooth((u - 0.12) / 0.88), ba = t * 2.2;
            ctx.bot.goTo({ x: a.art0.x + (W.x - a.art0.x) * pull + Math.cos(ba) * 3 * pull, z: a.art0.z + (W.z - a.art0.z) * pull + Math.sin(ba) * 2 * pull, lift: 1.2 });
          }
          if (Math.random() < dt * 60) { const r2 = rnd(8, 18), an = rnd(0, TAU); v4.set(W.x + Math.cos(an) * r2, 0.2, W.z + Math.sin(an) * r2 * 0.75); K.fx.spark(v4, v3.set(-Math.sin(an) * 9 - Math.cos(an) * 3, rnd(1, 3), Math.cos(an) * 7 - Math.sin(an) * 2), C('#bfefff', 0.9), { size: 0.3, life: 0.7, g: 3 }); }
          if (t - a.t0 > a.len + 1.2) { if (ctx.bot) ctx.bot.goTo(null); clearAtk(); }
        } else {
          const s2 = t - a.t1;
          if (a.how === 'blockFail') {
            // pulled into the middle and spun, then thrown clear
            a.ang += 2.3 * dt; target.set(W.x + Math.cos(a.ang) * 8, 1, W.z + Math.sin(a.ang) * 6); look.copy(W).setY(1); follow = 8;
            vortexK = 1;
            if (s2 > 0.9 && !a.hitDone) { a.contact = ctx.artAim(new V()); contact(a, t); if (ctx.bot) ctx.bot.goTo(null); K.fx.shock(v1.copy(W).setY(0.3), C('#ff4da6'), 1, 14, 0.7, { w: 0.2 }); ctx.juice.shake(0.7); }
            if (s2 > 1.0) { const e = smooth((s2 - 1.0) / 1.4); target.lerp(idleP, e); swimTo = e; }
            if (s2 > 2.5) atk = null;
          } else {
            // the bot breaks free; thrown off its turn, it swims back out to its loop
            const e = smooth(s2 / 1.6); a.ang += 2.3 * (1 - e) * dt;
            target.set(W.x + Math.cos(a.ang) * 11, 1, W.z + Math.sin(a.ang) * 8).lerp(idleP, e); look.copy(aimV); follow = 6; swimTo = e;
            if (s2 > 1.7) atk = null;
          }
        }
      } else if (a.kind === 'jet') {
        if (!a.done) {
          const e = ease(u / 0.3), rear = smooth((u - 0.3) / 0.6);
          target.copy(a.from).lerp(a.stance, e); if (e < 0.98) target.y += Math.sin(e * Math.PI) * 2.5;
          target.y += 2 * rear + Math.sin(t * 1.7) * 0.4 * rear; target.x += Math.sin(t * 43) * 0.12 * smooth((u - 0.8) / 0.2);
          look.copy(aimV); jawK = 0.3 + 0.9 * smooth(u * 1.1); throat = 0.6 + 3 * u; eyeK = 1 + 2.5 * u; lureK = 1 + 2 * u; follow = u < 0.3 ? 9 : 6;
          if (a.orb) a.orb.grow(0.25 + u * 0.9);
          if (a.mark) a.mark.set(u);
          if (u > 0.2 && Math.random() < dt * (20 + u * 50)) { mouthW(v5); K.fx.suck(v5, 3.5, 2, '#8fe4ff', 0.45, 0.25); }
          if (t - a.t0 > a.len + 1.2) clearAtk();
        } else {
          const s = t - a.t1;
          if (a.how === 'cancel') { target.copy(a.fromS).add(v1.set(0, 1.5 * Math.sin(Math.min(1, s) * Math.PI), -2)); jawK = 0.5 * (1 - Math.min(1, s)); if (s > 0.9) atk = null; }
          else if (s < 1.0) {
            // the jet: it comes in from one side across the water onto the bot (or the barrier) and holds there
            target.copy(a.fromS).add(v1.set(0, 0.6, -1.4 * Math.min(1, s / 0.15))); jawK = 1.25; throat = 3.5; eyeK = 3; lureK = 3; follow = 8;
            if (!a.jet) {
              if (a.orb) { a.orb.pop(); a.orb = null; }
              a.sw0 = a.contact.clone().add(v1.set(a.side * 13, -a.contact.y + 0.2, 5)); a.swP = a.sw0.clone();
              mouthW(v1); const bm = a.jet = K.fx.beam(v1, a.sw0, '#8fe4ff', 1.5, 1.05, { grow: 0.1, follow: (p, q) => { if (!atk) { bm.t = bm.life; return; } mouthW(p); q.copy(a.swP); } });
              sfx('splash'); sfx('levStrike'); ctx.juice.shake(0.4);
            }
            a.swP.copy(a.sw0).lerp(a.contact, smooth(s / 0.32));
            look.copy(a.swP);
            mouthW(v1);
            for (let k = Math.round(dt * 140); k > 0; k--) K.fx.spark(v4.copy(v1).lerp(a.swP, Math.random()), v5.set(rnd(-3, 3), rnd(0, 4), rnd(-3, 3)), Math.random() < 0.5 ? WHITE : C('#8fe4ff'), { size: rnd(0.15, 0.35), life: 0.6, g: 16, drag: 0.5, floor: 0.05 });
            K.fx.burst(a.swP, Math.round(dt * 90) + 1, '#cfefff', { speed: 11, up: 2, g: 14, life: 0.7, size: 0.35, spread: 0.6, floor: 0.05 });
            if (Math.random() < dt * 12) ripple(v4.copy(a.swP).setY(0), rnd(2, 4), 1, 0.8);
            if (s > 0.32) contact(a, t);
          } else if (s < 2.2) { const e = smooth((s - 1) / 1.2); target.copy(a.fromS).lerp(idleP, e); jawK = 0.3; follow = 4 + 4 * e; swimTo = 1; }
          else atk = null;
        }
      } else if (a.kind === 'surge') {
        // the surge: it waits out in front under the surface; answered, it races in just under the water, a wall of spray
        // standing up in front of it, and bursts up at the bot (which jumps it, or is thrown)
        if (!a.done) {
          const e = smooth(u / 0.35); a.lurkA = (a.lurkA || 0) + dt * 3 * e;
          v5.copy(a.L0).add(v4.set(Math.cos(a.lurkA) * 7 * e, 0, Math.sin(a.lurkA) * 7 * e));
          target.copy(a.from).lerp(v5, e); target.y = a.from.y + (a.L0.y - a.from.y) * smooth(u / 0.15);
          look.copy(aimV); neckDown = smooth(u / 0.15); follow = 7;
          if (u > 0.35 && Math.random() < dt * 8) ripple(v5.copy(hp).setY(0).add(v4.set(rnd(-3, 3), 0, rnd(-3, 3))), rnd(1.5, 3), 0.8, 0.9);
          if (a.mark) a.mark.set(u);
          if (t - a.t0 > a.len + 1.2) clearAtk();
        } else {
          const s = t - a.t1, RUN = 1.05;
          if (!a.run0) { a.run0 = hp.clone(); a.run0.y = Math.min(a.run0.y, -1.5); a.runTo = new V(a.contact.x, -1.6, a.contact.z - 5); a.dirR = a.runTo.clone().sub(a.run0).setY(0).normalize(); a.overP = a.contact.clone().add(v4.copy(a.dirR).multiplyScalar(a.how === 'blockFail' ? 1 : 6)).setY(a.how === 'blockFail' ? 5 : 3.5); a.past = a.contact.clone().add(v4.copy(a.dirR).multiplyScalar(22)).setY(-9); sfx('levRush'); }
          if (a.how === 'cancel') { target.copy(a.fromS).add(v1.set(0, -2, -6)); neckDown = 1; if (s > 1.2) atk = null; }
          else if (s < RUN) {
            // in under the surface, the crest moving with it
            target.copy(a.run0).lerp(a.runTo, s / RUN); look.copy(target).addScaledVector(a.dirR, 10); neckDown = 0.4; follow = 14; txFast = true;
            const side = v4.set(-a.dirR.z, 0, a.dirR.x), front = v5.copy(hp).addScaledVector(a.dirR, 3.5).setY(0), h = 1.5 + 5 * smooth(s / 0.5);
            for (let k = Math.round(dt * 420); k > 0; k--) {
              const off = rnd(-7, 7), up = Math.random() * h;
              K.fx.spark(v1.copy(front).addScaledVector(side, off).setY(up), v3.copy(a.dirR).multiplyScalar(rnd(8, 14)).add(v6.set(rnd(-1, 1), rnd(3, 7) * (1 - up / h * 0.6), rnd(-1, 1))), Math.random() < 0.4 ? WHITE : C('#9fe4ff'), { size: rnd(0.3, 0.6), life: 0.7, g: 18, drag: 0.4, floor: 0.05 });
            }
            if (Math.random() < dt * 14) ripple(v1.copy(front), rnd(3, 6), 1.2, 1);
          } else if (s < RUN + 0.35) {
            // up out of the water at the bot
            const e = (s - RUN) / 0.35;
            target.copy(a.runTo).lerp(a.overP, ease(e)); look.copy(a.overP).addScaledVector(a.dirR, 8).setY(a.overP.y + 3 * (1 - e)); jawK = 1.2; snap = true; eyeK = 3; lureK = 3; follow = 14; txFast = true;
            if (!a.up) { a.up = true; burstWater(v1.copy(a.runTo).setY(0), true, t); ctx.juice.shake(0.7); sfx('levStrike'); }
            if (e > 0.6) contact(a, t);
          } else if (s < RUN + 1.25) {
            // and down again past the bot, the body following it in
            const e = (s - RUN - 0.35) / 0.9;
            target.copy(a.overP).lerp(a.past, e * e); look.copy(target).addScaledVector(a.dirR, 8).setY(target.y - 6); jawK = 0.4; follow = 12; txFast = true;
            if (!a.in && hp.y < 0.5) { a.in = true; burstWater(v1.copy(hp).setY(0), false, t); sfx('splash'); }
          } else if (s < RUN + 3) { const e = smooth((s - RUN - 1.25) / 1.75); target.copy(a.past).lerp(idleP, e); follow = 4 + 4 * e; neckDive = 1 - e; swimTo = 1; }
          else atk = null;
        }
      } else if (a.kind === 'twister') {
        // it holds up on its flank, jaws open and lures blazing, and steers the funnel; answered in time the bot slips out
        // to the side and the funnel tears through where it was and falls apart; too slow and the bot is sucked in, spun up
        // round the funnel and flung out across the water
        const s2 = a.done ? t - a.t1 : 0;
        // (Gid: the body "was flailing around") it stays on its own swim, slowed right down, and only the head works the
        // funnel: rearing up off the swim pulled the neck against the body's dives
        const e = ease(u / 0.3), back = a.done ? smooth((s2 - 2.6) / 1.4) : 0;
        // it watches the funnel only as far as the neck allows while it glides on (turning hard at it made the body flail)
        look.lerp(v4.copy(a.tw).setY(6), 0.3 * (1 - back)); jawK = (0.5 + 0.6 * smooth(u)) * (1 - back); throat = 1 + 2.5 * u; eyeK = 1 + 2.5 * u; lureK = 1 + 3.5 * u; follow = 6; swimTo = back;
        // the funnel grows out of the sea, then creeps toward the bot (stopping a little short until it's answered)
        let grow = smooth((u - 0.1) / 0.3);
        if (!a.done) a.tw.lerpVectors(a.tw0, v5.copy(art).setY(0), 0.8 * smooth((u - 0.3) / 0.7));
        else if (a.how === 'blockFail') a.tw.lerp(v5.copy(art).setY(0), Math.min(1, dt * 6));
        else if (a.how !== 'cancel') a.tw.addScaledVector(v5.copy(a.twAt).sub(a.tw0).setY(0).normalize(), dt * 9);
        if (a.done) grow *= 1 - smooth((s2 - (a.how === 'blockFail' ? 2.4 : 1.0)) / 0.8);
        twK = grow; twPos.copy(a.tw); a.ang += dt * (6 + 6 * grow); if (!a.done || s2 < 2.6) stareSlow = 1;
        if (grow > 0.02 && Math.random() < dt * 40 * grow) K.fx.spark(v5.copy(a.tw).add(v4.set(rnd(-2, 2), 0.2, rnd(-2, 2))), v4.set(rnd(-3, 3), rnd(4, 9), rnd(-3, 3)), C('#cfefff', 0.9), { size: 0.35, life: 0.6, g: 10, floor: 0.05 });
        if (grow > 0.05 && Math.random() < dt * 5) ripple(v5.copy(a.tw), rnd(3, 5), 1, 1);
        if (!a.done) { if (a.mark) a.mark.set(u); if (t - a.t0 > a.len + 1.2) clearAtk(); }
        else if (a.how === 'blockFail') {
          // sucked in, spun up the funnel, flung out
          if (s2 > 0.25) contact(a, t);
          if (ctx.bot) {
            if (s2 < 1.9) { const k = smooth(s2 / 1.9); ctx.bot.goTo({ x: a.tw.x + Math.cos(a.ang) * (3 + 3 * k), z: a.tw.z + Math.sin(a.ang) * (3 + 3 * k), lift: 1.4 + 11 * k }); }
            else if (s2 < 3.2) { if (!a.flung) { a.flung = true; ctx.bot.goTo({ x: art.x + (art.x > 0 ? -1 : 1) * 9, z: art.z + 3, lift: 1.4 }); sfx('splash'); ctx.juice.shake(0.4); } }
            else if (!a.freed) { a.freed = true; ctx.bot.goTo(null); }
          }
          if (s2 > 4.2) atk = null;
        } else {
          // slips out to the side
          if (a.how !== 'cancel') { contact(a, t); if (ctx.bot) { if (s2 < 1.6) ctx.bot.goTo({ x: a.dodge.x, z: a.dodge.z, lift: 1.4 }); else if (!a.freed) { a.freed = true; ctx.bot.goTo(null); } } }
          if (a.how !== 'cancel' && !a.burst && s2 > 1.0) { a.burst = true; burstWater(v5.copy(a.tw), true, t); sfx('splash'); }
          if (s2 > 4) atk = null;
        }
      } else if (a.kind === 'storm') {
        if (!a.done) {
          // up out of the sea on its own flank, head back to the sky, lures and eyes blazing, the sky flickering more and more
          const e = ease(u / 0.35);
          target.copy(a.from).lerp(a.stance, e); target.x += Math.sin(t * 2.1) * 0.6 * e;
          look.copy(target).add(v5.set(0, 14, 2 + 6 * (1 - e)));
          jawK = 0.4 + 0.8 * smooth(u); throat = 1 + 3 * u; eyeK = 1 + 3 * u; lureK = 1 + 4 * u; follow = 7;
          if (a.mark) a.mark.set(u);
          if (Math.random() < dt * (1.5 + u * 7)) skyFlash = Math.max(skyFlash, 0.25 + u * 0.5);
          if (u > 0.5 && Math.random() < dt * 30) K.fx.spark(mouthW(v5), v4.set(rnd(-1, 1), rnd(2, 5), rnd(-1, 1)), C('#e8f4ff', 1.6), { size: 0.4, life: 0.4, g: -2 });
          if (t - a.t0 > a.len + 1.2) clearAtk();
        } else {
          const s2 = t - a.t1, e = smooth(s2 / 1.6);
          target.copy(a.stance).lerp(idleP, e); look.copy(aimV); jawK = 0.8 * (1 - e); follow = 5; swimTo = e;
          if (s2 > 1.7) atk = null;
        }
      } else if (a.kind === 'breach') {
        if (!a.done) {
          // rears up, then arcs over and dives; the sea starts to boil under Art
          const dive = smooth((u - 0.08) / 0.28);
          v3.copy(aimV).sub(a.from).setY(0).normalize();
          target.copy(a.from).add(v5.set(0, 3 * Math.sin(clamp(u / 0.12, 0, 1) * Math.PI / 2) * (1 - dive), 0)).addScaledVector(v3, 7 * dive);
          target.y -= 16 * dive;
          look.copy(target).addScaledVector(v3, 6).add(v5.set(0, 4 - 18 * dive, 0));
          jawK = 0.6 * (1 - dive); neckDown = dive; follow = 6;
          if (!a.entered && dive > 0.3 && hp.y < 0.4) { a.entered = true; burstWater(v5.copy(hp).setY(0), false, t); sfx('dive'); sfx('splash'); }
          if (a.mark) a.mark.set(u);
          if (t - a.t0 > a.len + 1.2) clearAtk();
        } else {
          const s = t - a.t1, E = a.emerge, C2 = a.contact;
          neckDown = 1;
          if (a.how === 'cancel') { target.set(E.x, -10, E.z - 8); if (s > 1) atk = null; }
          else if (s < 0.2) { const e = ease(s / 0.2); target.set(E.x, -7 + 17 * e, E.z - 0.5); look.set(E.x, 30, E.z + 6); jawK = 1.2; follow = 30; snap = true;
            if (!a.burst && target.y > -1.5) { a.burst = true; burstWater(E, true, t); sfx('levBurst'); ctx.juice.shake(0.65); want('levBreach'); } }
          else if (s < 0.36) { const e = easeIn((s - 0.2) / 0.16); v5.set(E.x, 10, E.z - 0.5); const dir = v3.copy(C2).sub(v5).normalize(); headFor(C2, dir, v4); target.copy(v5).lerp(v4, e); look.copy(C2).addScaledVector(dir, 8); jawK = 1.25; snap = true; }
          else if (s < 0.55) { contact(a, t); const dir = v3.copy(C2).sub(v5.set(E.x, 10, E.z - 0.5)).normalize(); headFor(C2, dir, target); look.copy(C2).addScaledVector(dir, 8); jawK = a.how === 'blockFail' ? 0.05 : 0.5; snap = true; }
          else if (s < 1.6) {
            // it arcs up and over, away from the camera, and goes in head first well out in front
            const e = smooth((s - 0.55) / 1.05), dir = v3.copy(C2).sub(v5.set(E.x, 10, E.z - 0.5)).normalize(); headFor(C2, dir, v4);
            if (!a.arc) a.arc = [v4.clone(), new V(E.x + a.side * 1.5, 15, E.z - 7), new V(E.x + a.side * 3, -9, E.z - 17)];
            bez3(a.arc[0], a.arc[1], a.arc[2], e, target); bez3(a.arc[0], a.arc[1], a.arc[2], Math.min(1, e + 0.08), look); look.addScaledVector(v1.copy(look).sub(target), 4);
            jawK = 0.6 - 0.3 * e; follow = 20; snap = true;
            if (!a.fell && hp.y < 0.3 && e > 0.6) { a.fell = true; burstWater(v1.copy(hp).setY(0), true, t); sfx('splash'); sfx('dive'); ctx.juice.shake(0.3); } }
          else if (s < 2.6) { const e = smooth((s - 1.6) / 1.0); target.copy(a.arc[2]).lerp(idleP, e); follow = 4 + e * 4; swimTo = 1; }
          else { atk = null; follow = 3; }
        }
        // the sea under Art boils as it comes
        const bk = !a.done ? smooth((u - 0.3) / 0.6) : Math.max(0, 1 - (t - a.t1) * 5);
        boil.visible = bk > 0.01; boilMat.uniforms.uA.value = bk; boilMat.uniforms.uT.value = t; boil.scale.setScalar(2.5 + bk * 3.2); boil.position.set(art.x, 0.05, art.z - 4.6);
        if (!a.done && u > 0.3) {
          if (Math.random() < dt * (14 + u * 50)) K.fx.spark(v5.set(art.x + rnd(-4, 4), 0.1, art.z - 4.6 + rnd(-4, 3)), v4.set(rnd(-0.6, 0.6), rnd(3, 8) * u, rnd(-0.6, 0.6)), C('#cfefff', 0.9), { size: 0.32, life: 0.55, g: 12, floor: 0.05 });
          if (Math.random() < dt * (2 + u * 4)) ripple(v5.set(art.x + rnd(-2.5, 2.5), 0, art.z - 4.6 + rnd(-2, 2)), rnd(1.5, 3.5), 0.8, 0.9);
          ctx.lightPool(5, v5.set(art.x, 0, art.z - 4.6), '#ff4d5e', 0.4 * u);
        }
      } else if (a.kind === 'sweep') {
        // the head holds up on its own flank and watches while the tail does the work
        const e = !a.done ? ease(u / 0.4) : 1 - smooth((t - a.t1 - 0.9) / 1.2);
        if (!a.watch) a.watch = new V(art.x + a.side * 13, 8.5, art.z - 12);
        target.lerp(v5.copy(a.watch).add(v4.set(0, Math.sin(t * 1.6) * 0.5, 0)), e); follow = 5;
        look.copy(aimV); jawK = 0.4 + 0.3 * u; eyeK = 1 + 1.5 * u; if (a.done) swimTo = 1 - e;
        if (a.mark) a.mark.set(u);
        if (!a.done && t - a.t0 > a.len + 1.2) clearAtk();
        if (a.done && t - a.t1 > 2.2) atk = null;
      } else if (a.kind === 'coil') {
        // the head races round the bot at the head of the ring, then rises over its far side and looks down into it
        if (!a.done) {
          const e = ease(u / 0.8);
          a.ah = a.a0 + (a.a1 - a.a0) * e; a.R = 10.5 - 2.5 * smooth((u - 0.4) / 0.6);
          const rise = smooth((u - 0.6) / 0.4);
          const hs = smooth((-Math.cos(a.ah) - 0.05) / 0.45) * (1 - rise);   // under the water on the camera's side
          target.set(art.x + Math.sin(a.ah) * (a.R - 1.5 * rise), (2.2 + 7.5 * rise + Math.sin(t * 2) * 0.4 * rise) * (1 - hs) - 3.5 * hs, art.z - Math.cos(a.ah) * (a.R - 1.5 * rise));
          // it swims the ring head first, and only turns on Art once it has risen
          v4.set(Math.cos(a.ah), 0, Math.sin(a.ah));
          look.copy(target).addScaledVector(v4, 10).lerp(aimV, rise); jawK = 0.3 + 0.9 * rise; throat = 0.5 + 2 * rise; eyeK = 1 + 2 * u; lureK = 1 + 2 * rise;
          follow = 9; if (a.mark) a.mark.set(u);
          if (t - a.t0 > a.len + 1.2) clearAtk();
        } else {
          const s = t - a.t1, hit = a.how === 'blockFail';
          if (a.how === 'cancel') { a.R = a.Rfrom + 6 * smooth(s); if (s > 1.2) atk = null; }
          else if (s < 0.16) {
            // the ring snaps shut and the head strikes down into it
            a.R = a.Rfrom + (3.6 - a.Rfrom) * easeIn(s / 0.16);
            const dir = v3.copy(a.contact).sub(a.fromS).normalize(); headFor(a.contact, dir, v5);
            target.copy(a.fromS).lerp(v5, easeIn(s / 0.16)); look.copy(a.contact).addScaledVector(dir, 10); jawK = 1.25; snap = true; eyeK = 3;
          } else if (s < 0.5) {
            if (!a.crushed) { a.crushed = true; burstWater(v1.copy(art).setY(0), true, t); sfx('levCrunch'); ctx.juice.shake(hit ? 0.6 : 0.45); }
            contact(a, t); a.R = 3.6 + Math.sin(t * 50) * 0.15; const dir = v3.copy(a.contact).sub(a.fromS).normalize(); headFor(a.contact, dir, target); look.copy(a.contact).addScaledVector(dir, 10); jawK = hit ? 0.05 : 0.5; snap = true;
          } else if (s < 2.2) { const e = smooth((s - 0.5) / 1.7); a.R = 3.6 + 9 * e; a.unwind = e; target.copy(hp).lerp(idleP, e * 0.5 + 0.1); follow = 3 + 5 * e; swimTo = 1; }
          else atk = null;
        }
      }
      else if (a.kind === 'burrow') burrowFrame(a, t, dt, target, look);
    } else { boil.visible = false; }
    if (a && a.kind === 'burrow') { snap = true; neckDive = 0; swimTo = 0; jawK = a.jaw; eyeK = a.eye; lureK = a.lure; throat = a.throat; follow = 30; }
    if (!(a && a.kind === 'breach')) boil.visible = false;
    // spitting packets: the jaws open wide for a moment and the head kicks back on each one
    const sp = t - spitT;
    if (sp < 1.2) { jawK = Math.max(jawK, sp < 0.35 ? sp / 0.35 * 1.1 : 1.1 - (sp - 0.35) / 0.85 * 0.7); throat = Math.max(throat, 2.5); if (orb && sp > 0.4) { orb.pop(); orb = null; } }
    // the roar on a phase break: rears up out of the sea and opens wide
    const roar = t - roarT < 2.2 ? Math.sin(clamp((t - roarT) / 2.2, 0, 1) * Math.PI) : 0;
    if (roar > 0 && !atk && !dead) { target.y += 7 * roar; target.z += 2 * roar; look.y += 20 * roar; jawK = Math.max(jawK, 1.25 * roar); throat = 3; eyeK = 3; lureK = 3; target.x += Math.sin(t * 37) * 0.15 * roar;
      if (Math.random() < dt * 40 * roar) K.fx.spark(mouthW(v5), v4.set(rnd(-2, 2), rnd(3, 7), rnd(2, 5)), ctx.pal.a, { size: 0.35, life: 0.6, g: 4 }); }
    // the finish: beaten down low on the water in front of Art, panting
    // the weakened pose (the stagger, held through the finish phrase): it sags across the water in front of Art, its
    // head down on the surface, rolled over, jaw slack, eyes and lights flickering, sparks leaking from the cracks
    if (finishing && !atk && !dead && !fin) {
      const sag = smooth((t - weakT) / 0.8);
      target.lerp(v5.set(clamp(idleP.x * 0.25, -4, 4) + 3, 1.6 + Math.sin(t * 1.3) * 0.25, art.z - 12), sag); look.copy(aimV).setY(-3);
      jawK = 0.5 + Math.sin(t * 3.1) * 0.15; eyeK = Math.sin(t * 17) * Math.sin(t * 7.3) > 0.3 ? 0.15 : 0.7; lureK = 0.35; throat = 0.4; follow = 2.5; weakRoll = 0.38 * sag;
      if (Math.random() < dt * 22) { const j = 2 + Math.floor(Math.random() * (SEG - 4)); K.fx.spark(v5.copy(q[j]).setY(q[j].y + (segR[j] || 2) * 0.8), v4.set(rnd(-1, 1), rnd(1.5, 4), rnd(-1, 1)), Math.random() < 0.5 ? WHITE : ctx.pal.a, { size: 0.28, life: 0.5, g: 8 }); }
    } else weakRoll *= Math.max(0, 1 - dt * 2);
    // the kill: thrashes, rears up and roars, then topples into the sea
    if (dead && !fin) {
      // the climax lands before the results card comes up (2.2 s after the win, slow motion included)
      const thr = Math.min(1, deadT * 4) * Math.max(0, 1 - deadT / 1.2);
      if (deadT < 0.9) { target.copy(idleP).add(v5.set(Math.sin(t * 13) * 2.2 * thr, 6 * Math.min(1, deadT * 3), 2)); look.y += 22; jawK = 1.25; eyeK = 3.5; throat = 3; lureK = 3; follow = 9; }
      else { const u = deadT - 0.9; target.copy(idleP).add(v5.set(0, 6 - u * u * 20, 2 + u * 7)); look.copy(target).add(v5.set(0, -10, 8)); jawK = 0.9; eyeK = Math.max(0, 1 - u * 1.5); lureK = Math.max(0, 1 - u * 1.2); throat = Math.max(0, 2 - u * 2.5); follow = 14; neckDive = 1;
        if (!splashedHead && headPos.y < 0.5) { splashedHead = true; burstWater(v5.copy(headPos).setY(0), true, t); K.fx.light(v5.setY(2), '#ffffff', 70, 1.5); ctx.juice.shake(0.8); ctx.juice.flash(0.4); sfx('levBurst'); } }
      if (deadT > 0.9 && deadT < 5 && Math.random() < dt * 30) { v5.copy(headPos).setY(0.1).add(v4.set(rnd(-2, 2), 0, rnd(-2, 2))); if (headPos.y < 0) K.fx.spark(v5, v4.set(rnd(-0.4, 0.4), rnd(2, 5), rnd(-0.4, 0.4)), C('#cfefff', 0.9), { size: 0.3, life: 0.6, g: 6, floor: 0.05 }); }
    }
    if (fin && fin.t0 != null) { fin.e = t - fin.t0; finFX(fin.e, t, dt); } else if (pillars.visible) pillars.visible = false;
    darkRingStep(dt);
    if (PO) { jawK = PO.jaw ?? jawK; eyeK = PO.eye ?? eyeK; lureK = PO.lure ?? lureK; throat = PO.throat ?? throat; }
    // diving and surging on the swim: it leads with its snout, down into the dive and up out of it
    if (calm && dipH > 0.12) look.lerp(v5.copy(hp).addScaledVector(travelV, 10).setY(hp.y + (target.y - hp.y) * 4), smooth(dipH * 2));
    if (calm && surge > 0.3 && hp.y < 4 && Math.random() < dt * 40 * surge) K.fx.spark(v5.copy(hp).setY(0.2).add(v4.set(rnd(-1.5, 1.5), 0, rnd(-1.5, 1.5))), v4.set(rnd(-1.5, 1.5), rnd(3, 7), rnd(-1.5, 1.5)).addScaledVector(travelV, -3), C('#cfefff', 0.8), { size: 0.34, life: 0.6, g: 14, floor: 0.05 });
    // on its way back to the swim the head leads: far from where it wants to be, it turns to face the way
    // it is going instead of backing into its own neck
    if (!atk && !dead && !finishing && !roar && !fin && !(stare && t - stare.t0 > 0.9 && t - stare.t0 < 3.6)) swimTo = 1;
    if (swimTo > 0) { v5.copy(target).sub(hp); const d = v5.length(), w = swimTo * smooth((d - 2.5) / 5); if (w > 0) look.lerp(v5.multiplyScalar(12 / d).add(hp), w); }
    // and it never looks back down its own body: when Art is behind it along the swim (the body trails toward
    // him), it faces the way it swims and only turns its head as far as it can
    if (!snap && !dead && !fin) {
      v5.copy(look).sub(hp).normalize(); pathAt(serpS - 4 * GAPU, v1); v1.sub(hp).normalize();
      const into = v5.dot(v1), w = smooth((into + 0.35) / 0.6);
      if (w > 0) look.lerp(v1.copy(travelV).multiplyScalar(12).add(hp).add(v3.set(0, -0.5, 0)), w);
    }
    // hits throw the head back from Art and tilt it
    v3.copy(aimV).sub(target).setY(0); if (v3.lengthSq() > 1e-4) v3.normalize();
    target.addScaledVector(v3, -kbH * 3.2); target.y += kbH * 1.6 + S.kb * 0.6;
    if (snap || window.__levRawBody) { if (dt > 0) hv.copy(target).sub(hp).divideScalar(Math.max(dt, 1e-3)); if (hv.length() > 40) hv.setLength(40); if (snap) hp.copy(target); else hp.lerp(target, Math.min(1, dt * follow)); }
    else damp(hp, target, hv, follow * 1.45, dt);
    // turn toward the look point
    tmpO.position.copy(hp); tmpO.up.set(0, 1, 0); tmpO.lookAt(look.x === hp.x && look.z === hp.z ? look.add(v5.set(0, 0, 0.01)) : look);
    // the neck limits the head (1 Dec 2026): it turns at most HT off the way the neck runs into it, so the skull never
    // swings round into its own neck (that kinked the neck when the skull pushed it aside)
    if (sInit && !PO && !window.__levRawBody && !(a && a.kind === 'burrow') && !(fin && fin.t0 != null)) {
      hF2.set(0, 0, 1).applyQuaternion(tmpO.quaternion); hN.copy(q[0]).sub(q[1]); const nl = hN.length();
      if (nl > 1e-3) {
        hN.divideScalar(nl); const HT = (snap ? 80 : a ? 65 : 55) * Math.PI / 180, ang = Math.acos(clamp(hF2.dot(hN), -1, 1));
        if (ang > HT) { sdQ2.setFromUnitVectors(hN, hF2); sdQ.slerpQuaternions(qI, sdQ2, HT / ang); hF2.copy(hN).applyQuaternion(sdQ); tmpO.lookAt(v5.copy(hp).add(hF2)); tmpO.rotateZ(tilt + weakRoll); }
      }
    }
    if (snap) head.quaternion.copy(tmpO.quaternion); else head.quaternion.slerp(tmpO.quaternion, Math.min(1, dt * 7));
    head.position.copy(hp);
    head.visible = !(fin && fin.headGone);
    if (PO) { if (PO.head.isVector3) hp.copy(PO.head); else hp.fromArray(PO.head); head.position.copy(hp); tmpO.position.copy(hp); tmpO.lookAt(PO.look.isVector3 ? v5.copy(PO.look) : v5.fromArray(PO.look)); tmpO.rotateZ(PO.roll || 0); head.quaternion.copy(tmpO.quaternion); jawNow = Math.min(1.3, jawK); }
    jawNow += (Math.min(1.3, jawK) - jawNow) * Math.min(1, dt * (snap ? 40 : 14));
    jaw.rotation.x = jawNow * 0.6;
    if (modelJaw) modelJaw.rotation.x = jawNow * 0.6;
    throatMat.color.copy(ctx.pal.a).multiplyScalar(throat * (dead ? Math.max(0, 1 - deadT * 0.3) : 1));
    head.updateMatrixWorld();
    hFwd.set(0, 0, 1).applyQuaternion(head.quaternion);
    // eyes, lures, gills
    const ek = eyeK * (1 + headFlash);
    for (const e of eyes) { e.material = ek > 2.2 ? eyeHot : eyeMat; e.scale.set(1.6 * (0.85 + 0.15 * Math.min(2, ek)), 0.6 * (1 - blink * 0.9) * (dead && deadT > 1.6 ? 0.2 : 1), 1); }
    for (const L of lures) {
      // the stalks lag behind the head's moves and sway on their own
      L.swV += (-L.sw * 30 - L.swV * 3 + (Math.sin(t * 1.7 + L.sd) * 4)) * dt - kbHV * dt * 2 - (snap ? 20 * dt : 0); L.sw = clamp(L.sw + L.swV * dt, -0.7, 0.7);
      L.g.rotation.set(-1.35 + L.sw * 0.45, L.sd * 0.22, L.sd * (0.12 + L.sw * 0.2));
    }
    lureMat.color.copy(lureCol).multiplyScalar((1.6 + Math.sin(t * 3.1) * 0.5) * lureK * (dead ? Math.max(0, 1 - deadT * 0.3) : 1));
    lureHalo.uniforms.uC.value.copy(lureCol).multiplyScalar(0.45 * lureK); lureHalo.uniforms.uT.value = t;
    gillMat.color.copy(ctx.pal.a).multiplyScalar((0.9 + 0.7 * Math.max(0, Math.sin(t * 2.2))) * (1 + throat * 0.2));
    mouthW(mouthV);
    hBack.copy(SOCKET).sub(MOUTH).normalize().applyQuaternion(head.quaternion);
    for (const sp of skullS) sp.w.copy(sp.c).applyQuaternion(head.quaternion).add(hp);

    // ----- the body: a rope from the neck socket, each segment leaning toward its place on the loop -----
    // (5 Dec 2026, Gid: "during the freeze frame the lower half is still moving, then it starts seizing") with the clock
    // stopped (the specials pick, a pause) the body holds exactly where it was: the solve below isn't a fixed point, so run
    // frame after frame on no time it crept and knotted the tail, and the knot came loose in jerks when time ran again
    const frozenB = dt < 1e-5 && sInit && !window.__levOldSpine;
    if (frozenB) for (let i = 1; i < SEG; i++) q[i].copy(S2[i]);
    const bi = dead && !fin ? SEG - 1 - Math.floor(Math.max(0, deadT - 0.2) * 18) : SEG;   // segments past bi have burst
    if (!frozenB) {
    q[0].copy(SOCKET).applyQuaternion(head.quaternion).add(hp);
    P[0].copy(idleP);
    for (let i = 1; i < SEG; i++) {
      pathAt(serpS - i * GAPU, P[i]); PB[i].copy(P[i]);
      segKick[i] = Math.max(0, segKick[i] - dt * 2.2); segFlash[i] = Math.max(0, segFlash[i] - dt * 3);
      // (5 Dec 2026, Gid: "only the head should recoil. the body just follows the path") hits kick the head alone; the
      // body's segments only flash
      if (window.__levBodyKick) { P[i].z -= segKick[i] * 2.5 + S.kb * 1.0; P[i].y += segKick[i] * 1.2; }
      if (window.__levBodyKick) for (const w of waves) { const d = Math.abs(i - w.i) - (t - w.t0) * 18; if (d > -3 && d < 3) P[i].y += Math.cos(d / 3 * Math.PI * 0.5) * w.k * 1.4 * Math.max(0, 1 - (t - w.t0) * 1.2); }
      if (finishing || fin) P[i].y = Math.max(-1, P[i].y * 0.45 + 0.9);
      if (fin) P[i].x += Math.sin(t * 9 + i * 0.7) * fin.thrash * 1.4;
      if (a && a.kind === 'coil') coilAt(a, t, i, P[i]);
      if (dead && !fin) { P[i].x += Math.sin(t * 11 + i * 0.6) * 1.6 * Math.max(0, 1 - deadT / 1.5); if (i > bi) P[i].y -= 4; P[i].y -= Math.max(0, deadT - 1.2) * 3; }
    }
    // a lunge or the finish pulls the neck down into the sea behind the head; a breach takes it straight down
    for (let i = 1; i < SEG; i++) {
      const L = REST[i]; restL[i] = L;
      v5.copy(P[i]);
      const nd = neckDive * (smooth((i - 1) / 2) * (1 - smooth((i - 9) / 5)));
      if (nd > 0) v5.y = v5.y * (1 - nd) - 12 * nd;
      if (neckDown > 0 && i < 10) { v1.set(q[i - 1].x, q[i - 1].y - 30, q[i - 1].z - 4); v5.lerp(v1, neckDown * (1 - smooth((i - 6) / 4))); }
      PD[i].copy(v5);
      // the neck leaves the back of the skull: the first segments are pulled onto the head's own back axis,
      // so the body can't fold forward into the head when the head turns faster than the body follows
      if (i <= NECK.length) v5.lerp(v1.copy(q[i - 1]).addScaledVector(hBack, L), NECK[i - 1]);
      v1.copy(v5).sub(q[i - 1]); const d = v1.length() || 1;
      q[i].copy(q[i - 1]).addScaledVector(v1, L / d);
      // and no segment past the neck may pass through the head: push it out of the skull's spheres
      if (i >= 3) for (let k = 0; k < 2 && clearHead(q[i], radiusOf(i) + 0.8, q[i - 1], L); k++);
    }
    // the tail sweep: the last third lifts out of the sea and swings through Art or into the barrier
    if (a && a.kind === 'sweep') {
      const u = clamp((t - a.t0) / a.len, 0, 1);
      let w = smooth(u / 0.35), TT = v2;
      if (!a.done) { TT.copy(q[SEG - 1]).lerp(a.tailUp, ease(u / 0.45)); TT.y += Math.sin(t * 9) * 0.4 * u; TT.x += Math.sin(t * 31) * 0.15 * u; a.tailNow = (a.tailNow || new V()).copy(TT);
        if (Math.random() < dt * 25 * w) K.fx.spark(v5.copy(TT).add(v4.set(rnd(-1, 1), rnd(-1, 0), rnd(-1, 1))), v4.set(0, -1, 0), C('#cfefff', 0.8), { size: 0.3, life: 0.8, g: 14, floor: 0.05 }); }
      else {
        const s = t - a.t1, Cn = a.contact, hit = a.how === 'blockFail', P0 = a.tailFrom;
        // down to the water on its own flank, then flat across it through Art's spot to the far flank
        if (!a.P1) { a.P1 = new V(P0.x, 1.9, Cn.z - 0.6); a.P3 = new V(art.x + (art.x - P0.x) * 0.95, 1.7, Cn.z - 2.2); a.P4 = new V(P0.x * 0.7 + Cn.x * 0.3, 6, Cn.z - 3); }
        if (a.how === 'cancel') { TT.copy(P0).lerp(q[SEG - 1], smooth(s)); w = 1 - smooth(s); }
        else if (s < 0.14) TT.copy(P0).lerp(a.P1, easeIn(s / 0.14));
        else if (s < 0.26) TT.copy(a.P1).lerp(Cn, (s - 0.14) / 0.12);
        else if (s < 0.36) { contact(a, t); if (hit) TT.copy(Cn).lerp(a.P3, (s - 0.26) / 0.1 * 0.35); else TT.copy(Cn).add(v4.set(Math.sin(t * 60) * 0.15, Math.sin(t * 47) * 0.1, 0)); }
        else if (s < 0.75) { const e = ease((s - 0.36) / 0.39); if (hit) TT.copy(Cn).lerp(a.P3, 0.35 + 0.65 * e); else TT.copy(Cn).lerp(a.P4, e); }
        else { const e = smooth((s - 0.75) / 1.0); TT.copy(hit ? a.P3 : a.P4).lerp(q[SEG - 1], e); TT.y -= (hit ? 3 : 1) * e; w = 1 - e;
          if (!a.fell && hit && TT.y < 0.6) { a.fell = true; burstWater(v1.copy(TT).setY(0), false, t); sfx('splash'); } }
        // spray thrown off the water where it skims
        if (s > 0.1 && s < 0.75 && TT.y < 3 && Math.random() < dt * 70) K.fx.spark(v5.copy(TT).setY(0.2), v4.set(rnd(-2, 2), rnd(3, 7), rnd(-2, 2)), C('#cfefff', 0.8), { size: 0.36, life: 0.6, g: 14, floor: 0.05 });
        if (s < 0.45 && Math.random() < dt * 80) K.fx.spark(v5.copy(TT), v4.set(rnd(-2, 2), rnd(-1, 2), rnd(-2, 2)), ctx.pal.a, { size: 0.45, end: 0, life: 0.3, drag: 0 });
      }
      const K0 = SEG - 12;
      // it bends off the body where the body actually is (the smoothed one), so the joint doesn't kink
      const QQ = sInit ? S2 : q;
      v1.copy(QQ[K0]); v3.copy(QQ[K0]).sub(QQ[K0 - 1]).normalize();
      const len = v1.distanceTo(TT);
      v4.copy(v1).addScaledVector(v3, len * 0.35).add(v5.set(0, len * 0.35, 0));
      v5.copy(TT).add(xA.set(0, len * 0.45, 0)).addScaledVector(zA.copy(TT).sub(v1).setY(0).normalize(), -len * 0.15);
      for (let i = K0 + 1; i < SEG; i++) { bez4(v1, v4, v5, TT, (i - K0) / (SEG - 1 - K0), yA); q[i].lerp(yA, w); }
    }
    // the burrow strike runs the body along its track; just after it, the body eases off the track back into the swim
    if (a && atk === a && a.kind === 'burrow' && a.sH != null) trackBody(a.sH, q);
    else {
      if (burW > 0) { burS += burV * dt; trackBody(burS, Tq); burW = Math.max(0, burW - dt / 1.1); const w = smooth(burW); for (let i = 1; i < SEG; i++) q[i].lerp(Tq[i], w); }
      // a last pass over the whole body (the tail sweep included): nothing stays inside the head
      for (let k = 0; k < 3; k++) for (let i = 3; i < SEG; i++) clearHead(q[i], radiusOf(i) + 0.8, q[i - 1], Infinity);
    }
    smoothBody(dt, atk);
    if (window.__levOldSpine) { if (!(atk && atk.kind === 'burrow')) for (let k = 0; k < 3; k++) for (let i = 3; i < SEG; i++) clearHead(q[i], radiusOf(i) + 0.8, q[i - 1], Infinity); }
    else spineSolve(dt, atk);
    if (sInit) for (let i = 1; i < SEG; i++) S2[i].copy(q[i]);
    }

    if (PO) posedBody(PO);

    // ----- draw the segments -----
    let best = -1e9; nCol = 0;
    for (let i = 1; i < SEG; i++) {
      const p = q[i], f = v1.copy(q[i - 1]).sub(p), len = f.length() || 1;
      // the back is carried from the segment in front, pulled gently toward the sky so it never rolls over
      v2.copy(i === 1 ? v3.set(0, 1, 0).applyQuaternion(head.quaternion) : segZ[i - 1]).multiplyScalar(2).add(UP);
      basis(f, v2, segQ[i]);
      // a joint twists at most TWISTJ: the back stays within that of the one in front, carried along the turn
      if (i > 1 && !window.__levOldSpine) {
        spE.copy(segZ[i - 1]).addScaledVector(yA, -segZ[i - 1].dot(yA));
        if (spE.lengthSq() > 1e-6) { spE.normalize(); const tw2 = Math.acos(clamp(spE.dot(zA), -1, 1)); if (tw2 > TWISTJ) { zA.lerp(spE, 1 - TWISTJ / tw2).normalize(); basis(f, zA, segQ[i]); } }
      }
      segZ[i].copy(zA);
      const r = radiusOf(i) * (1 + 0.03 * Math.sin(t * 2.2 - i * 0.45)) * (i === weakI ? 1.08 : 1);
      segR[i] = r;
      const gone = (dead && !fin && i > bi) || (fin && finGone[i]) || (PO && PO.gone && PO.gone.includes(i));
      const show = gone ? 0 : 1;
      // the plate is rigid: its own length, never the gap's
      // (5 Dec 2026, the body polish) the back flattens toward the tail, so the dorsal blades shrink down the body
      const flat = finModel ? 1 - 0.32 * clamp((i - 8) / (SEG - 9), 0, 1) : 1;
      m4.compose(p, segQ[i], sc.set(r * show, (window.__levOldSpine ? len / 1.22 : PL[i] / 1.5) * show, r * show * flat));
      segs.setMatrixAt(i, m4); bellies.setMatrixAt(i, m4); glows.setMatrixAt(i, m4);
      // the joint: from this plate's front end to the back end of the plate in front (or the skull's socket)
      if (window.__levOldSpine) { joints.setMatrixAt(i, m4.makeScale(0, 0, 0)); pistons.setMatrixAt(i, m4); }
      else {
        v4.copy(p).addScaledVector(yA, PL[i] * 0.5);
        if (i === 1) v5.copy(q[0]); else v5.copy(q[i - 1]).addScaledVector(yA.set(0, 1, 0).applyQuaternion(segQ[i - 1]), -PL[i - 1] * 0.5);
        yA.set(0, 1, 0).applyQuaternion(segQ[i]);
        const jl = v4.distanceTo(v5), rj = (r + (segR[i - 1] || r)) * 0.5;
        spE.copy(v5).sub(v4); if (spE.lengthSq() > 1e-6) { spE.normalize(); basis(spE, segZ[i], spQ2); } else spQ2.copy(segQ[i]);
        m4.compose(v3.copy(v4).add(v5).multiplyScalar(0.5), spQ2, sc.set(rj * show, Math.max(0.05, jl) * show, rj * show));
        joints.setMatrixAt(i, m4); pistons.setMatrixAt(i, m4);
        // the band of light round the joint: a faint seam in phase 1, gold pulses running down from the head in phase 2,
        // hot flickering pulses in phase 3
        m4.compose(v3, spQ2, sc.set(rj * 0.6 * show, Math.min(0.35, Math.max(0.05, jl) * 0.4) * show, rj * 0.6 * show));
        if (finModel && i === 1) m4.makeScale(0, 0, 0);   // the head's own ring would float in the gap behind the skull
        jointBand.setMatrixAt(i, m4);
        const run = Math.pow(Math.max(0, Math.sin(i * 0.55 - t * (phaseN >= 3 ? 9 : 5))), 6);
        if (phaseN >= 3) tmpC.set('#ff4da6').multiplyScalar(0.9 + run * 2.6 + (Math.random() < 0.06 ? 1.5 : 0));
        else if (phaseN === 2) tmpC.copy(ctx.pal.c).multiplyScalar(0.35 + run * 2.2);
        else tmpC.copy(ctx.pal.a).multiplyScalar(0.22 + run * 0.35);
        // a phase cutscene's light front running down the body
        if (txRun > -1) { const f = Math.max(0, 1 - Math.abs(i - txRun) / 2.5); if (i < txRun || f > 0) tmpC.set(tx && tx.n === 3 ? '#ff4da6' : '#f2c230').multiplyScalar(i < txRun ? 1.2 + f * 4 : f * 5); }
        jointBand.setColorAt(i, tmpC);
        basis(f, segZ[i], segQ[i]);   // basis() reuses xA/yA/zA: put this segment's axes back for the spine, fins and glow below
      }
      // dorsal spine
      tmpO.position.copy(p).addScaledVector(zA, r * 1.05); tmpO.quaternion.copy(segQ[i]); tmpO.scale.setScalar(r * 0.75 * spineK * show * (i > SEG - 4 ? 0.6 : 1)); tmpO.updateMatrix(); spines.setMatrixAt(i, tmpO.matrix);
      // fins on every third segment, flapping
      for (const sd of [0, 1]) {
        const on = i % 3 === 2 && i < SEG - 5 && !gone;
        if (finModel) {
          const sg = sd ? -1 : 1, k = on ? SEGS * r * 1.15 : 0;
          tmpO.position.copy(p).addScaledVector(xA, sg * FINROOT[0] * SEGS * r).addScaledVector(yA, FINROOT[1] * SEGS * SEGY * r).addScaledVector(zA, FINROOT[2] * SEGS * r);
          tmpO.quaternion.copy(segQ[i]); tmpO.rotateY(sg * Math.sin(t * 2.6 + i * 0.7) * 0.22);
          tmpO.scale.set(sg * k, k, k); tmpO.updateMatrix(); fins.setMatrixAt(i * 2 + sd, tmpO.matrix);
          continue;
        }
        tmpO.position.copy(p).addScaledVector(xA, (sd ? -1 : 1) * r * 0.92); tmpO.quaternion.copy(segQ[i]);
        tmpO.rotateY(sd ? Math.PI : 0); tmpO.rotateZ(-0.2); tmpO.rotateY(-0.35 + Math.sin(t * 2.6 + i * 0.7) * 0.25);
        tmpO.scale.setScalar(on ? r * 0.85 : 0); tmpO.updateMatrix(); fins.setMatrixAt(i * 2 + sd, tmpO.matrix);
      }
      // data runs down the spine; hits flash; the weak point and the decoy glow through
      const pulse = Math.max(0, Math.sin(i * 0.7 - t * 6)) ** 4;
      const deathRun = dead && !fin ? Math.max(0, 1 - Math.abs(i - (deadT * 30 % SEG))) * 3 : 0;
      const c = i === weakI ? tmpC.setRGB(2.4, 2.4, 2.4) : i === decoyI ? tmpC.set('#ff4d5e').multiplyScalar(2 + Math.sin(t * 12)) : tmpC.copy(ctx.pal.a).multiplyScalar(0.6 + pulse * 1.8 + segFlash[i] * 2.2 + bigFlash + deathRun + crackK * 0.3);
      if (finishing && !fin && Math.sin(t * 23 + i * 7.1) * Math.sin(t * 13.7 + i * 3.3) > 0.45) c.multiplyScalar(0.15);
      if (PO && PO.segC) { const k = PO.segC(i); if (k) c.copy(k); }
      glows.setColorAt(i, c);
      if (p.z > best && p.y > 1.5 && i > 3) { best = p.z; frontI = i; }
      // the kill: each segment bursts as the chain reaches it
      if (dead && !fin && i === bi + 1 && !burst[i]) {
        burst[i] = 1;
        K.fx.burst(p, 46, i % 2 ? '#ffffff' : ctx.pal.a, { speed: 13, g: 8, life: 0.9, size: 0.42 });
        K.fx.light(p, ctx.pal.a, 34, 6); ctx.shed(p, 5, ctx.pal.a, 1.3, 0.8);
        if (p.y < 2) ripple(p, 4, 1);
        if (i % 3 === 0) sfx('pop');
      }
      // the body breaks the water: foam rings and spray where it crosses the surface
      if (!gone && i > 1) {
        const y0 = q[i - 1].y, y1 = p.y;
        if ((y0 > 0) !== (y1 > 0)) {
          const k = y0 / (y0 - y1); v4.copy(q[i - 1]).lerp(p, k);
          if (nCol < NC) { const w = r * 2.4 * (1 + Math.sin(t * 5 + i) * 0.06); m4.makeScale(w, 1, w).setPosition(v4.x, 0.08, v4.z); collars.setMatrixAt(nCol, m4); cK[nCol] = 1.3; cSeed[nCol] = i * 1.7 + t * 1.5; nCol++; }
          if (Math.random() < dt * (phaseN >= 2 ? 1.7 : 1.3)) ripple(v4, r * 2 + rnd(0, 1.5), 1.2, 1.3);
          if (Math.random() < dt * 14) K.fx.spark(v4.setY(0.25).add(v5.set(rnd(-r, r), 0, rnd(-r, r))), v5.set(rnd(-2, 2), rnd(3, 6.5), rnd(-2, 2)), C('#cfefff', 0.75), { size: 0.3, life: 0.6, g: 14, floor: 0.05 });
        }
      }
    }
    for (let k = nCol; k < NC; k++) { collars.setMatrixAt(k, m4.makeScale(0, 0, 0)); cK[k] = 0; }
    collars.instanceMatrix.needsUpdate = true; colGeo.attributes.aK.needsUpdate = true; colGeo.attributes.aSeed.needsUpdate = true;
    for (const m of [segs, bellies, glows, spines, joints, jointBand, pistons]) m.setMatrixAt(0, m4.makeScale(0, 0, 0));
    if (window.__levOldSpine) for (let i = 1; i < SEG; i++) jointBand.setMatrixAt(i, m4);
    fins.setMatrixAt(0, m4); fins.setMatrixAt(1, m4);
    for (const m of [segs, bellies, glows, spines, fins, joints, jointBand, pistons]) m.instanceMatrix.needsUpdate = true;
    jointBand.instanceColor.needsUpdate = true;
    // ----- the storm: rain from phase 2, heavier in 3; the whirlpool in 3; lightning on the water round Art in 3 -----
    rainK += ((dead ? 0 : phaseN >= 3 ? 1 : phaseN === 2 ? 0.5 : 0) - rainK) * Math.min(1, dt * 0.6);
    rain.count = Math.round(NRAIN * rainK);
    for (let k = 0; k < rain.count; k++) {
      const r = rainP[k]; r.y -= dt * (34 + (k % 7) * 2); r.x -= dt * 6;
      if (r.y < 0) { if (k % 9 === 0 && Math.abs(r.x) < 34) ripple(v4.set(r.x, 0, r.z), 0.8, 0.5, 0.6); r.set((Math.random() - 0.5) * 100, 40 + Math.random() * 4, -70 + Math.random() * 90); }
      m4.makeRotationZ(0.16).setPosition(r); rain.setMatrixAt(k, m4);
    }
    rain.instanceMatrix.needsUpdate = true;
    whirlK += ((phaseN >= 3 && !dead ? 1 : 0) - whirlK) * Math.min(1, dt * 0.5);
    vortexK = Math.max(0, vortexK - dt * 0.7);
    whirlT += dt * (1 + 4 * vortexK); whirlR += dt * (0.35 + 2.6 * vortexK);
    if (!(atk && atk.kind === 'twister')) twK = Math.max(0, twK - dt * 2);
    twister.visible = twK > 0.01;
    if (twister.visible) {
      twSpin += dt * 7; twister.position.copy(twPos); twister.scale.set(0.4 + 0.6 * twK, twK, 0.4 + 0.6 * twK);
      twLayers.forEach((m, k) => { m.rotation.y = twSpin * (0.6 + k * 0.5); m.material.uniforms.uT.value = t; m.material.uniforms.uA.value = twK; m.material.uniforms.uBend.value = 3 + Math.sin(t * 0.7) * 1.5; });
      twCore.rotation.y = -twSpin; twCore.material.opacity = 0.5 * twK; twCap.rotation.z = twSpin * 0.3; twCap.material.opacity = 0.6 * twK;
      twFoamMat.uniforms.uT.value = t; twFoamMat.uniforms.uA.value = twK; twFoam.rotation.z = -twSpin * 0.5;
      // spray spiralling up the column
      for (let k = 0; k < 2; k++) if (Math.random() < dt * 60 * twK) { const an = Math.random() * TAU, rr = rnd(1.5, 4); K.fx.spark(v5.set(twPos.x + Math.cos(an) * rr, rnd(0.2, 3), twPos.z + Math.sin(an) * rr), v4.set(-Math.sin(an) * 9 + Math.cos(an) * 2, rnd(6, 14), Math.cos(an) * 9 + Math.sin(an) * 2), C('#d8f4ff', 0.8), { size: rnd(0.2, 0.45), life: rnd(0.7, 1.3), g: 3, drag: 0.4 }); }
    }
    whirl.visible = whirlK > 0.01; whirlMat.uniforms.uT.value = whirlT; whirlMat.uniforms.uA.value = whirlK * (0.9 + 0.8 * vortexK); whirlMat.uniforms.uC.value.copy(ctx.pal.a);
    whirl.rotation.z = -whirlR; whirl.scale.setScalar(36 + 10 * vortexK);
    if (phaseN >= 3 && !dead && !fin && !finishing) { stormT -= dt; if (stormT < 0) { stormT = rnd(3.5, 6); boltTo(v4.copy(art).add(v5.set(rnd(-14, 14), 0, rnd(-16, -5))), false); } }
    glows.instanceColor.needsUpdate = true;
    // the tail fluke on the last segment
    const L = SEG - 1;
    fluke.matrix.compose(v1.copy(q[L]).addScaledVector(yA.set(0, 1, 0).applyQuaternion(segQ[L]), -0.6), segQ[L], sc.setScalar((dead && !fin && burst[L]) || (fin && finGone[L]) ? 0 : 1.5)); fluke.matrixWorldNeedsUpdate = true;
    // the head's own splash when it crosses the water outside an attack
    const hy = hp.y;
    if (Math.abs(hy - 1) < 1 && Math.random() < dt * 2) ripple(hp, 4, 0.7);
    // it breaks the surface going in and coming out of a dive
    if (!PO && calm && (hy < 0.6) !== (lastHY < 0.6) && Math.abs(hy - lastHY) > dt * 2) { burstWater(v5.copy(hp).setY(0), false, t); sfx(hy < lastHY ? 'dive' : 'splash'); }
    lastHY = hy;

    updDebris(dt, t); updRubble(dt); decals(t);
    // ----- weak point and decoy rigs -----
    rig(weakR, fin && fin.t0 != null ? -1 : weakI >= 0 ? weakI : finishing && !dead ? 4 : -1, dt, t);
    rig(decoyR, decoyI, dt, t);

    // ----- ripples, the water column -----
    for (let i = 0; i < NR; i++) {
      if (aAge[i] < 1) aAge[i] = Math.min(1, aAge[i] + dt / ripLife[i]);
      const s2 = aAge[i] < 1 ? ripSize[i] : 0;
      m4.makeScale(s2, 1, s2).setPosition(ripPos[i]); ripples.setMatrixAt(i, m4);
    }
    ripples.instanceMatrix.needsUpdate = true; ripGeo.attributes.aAge.needsUpdate = true; ripGeo.attributes.aK.needsUpdate = true; ripGeo.attributes.aSeed.needsUpdate = true;
    ripMat.uniforms.uC.value.copy(ctx.pal.a).lerp(tmpC.set('#e8f8ff'), 0.6).multiplyScalar(1.5);
    if (spout) {
      const u = (t - spout.t0) / (spout.big ? 1.2 : 0.8);
      if (u >= 1) { spout = null; column.visible = crown.visible = false; }
      else {
        const H = (spout.big ? 8.5 : 4.5) * (u < 0.25 ? ease(u / 0.25) : 1 - easeIn((u - 0.25) / 0.75) * 0.7), A = u < 0.1 ? u / 0.1 : 1 - smooth((u - 0.35) / 0.65);
        column.visible = crown.visible = true;
        column.position.copy(spout.at); column.scale.set((spout.big ? 1.7 : 1.1) * (1 + u * 0.8), H, (spout.big ? 1.7 : 1.1) * (1 + u * 0.8));
        crown.position.copy(spout.at); crown.scale.set(1 + u * (spout.big ? 3 : 2), H * 0.28, 1 + u * (spout.big ? 3 : 2));
        sprayMat.uniforms.uT.value = t; sprayMat.uniforms.uA.value = A * 0.5; crownMat.uniforms.uT.value = t * 0.7; crownMat.uniforms.uA.value = A * 0.55;
        ctx.lightPool(4, v1.copy(spout.at).setY(4), '#cfefff', A * 0.8);
      }
    }

    // ----- materials follow the phase colour; flashes; cracks in phase 3; heat when it dies -----
    const fe = fin && fin.t0 != null ? fin.e : -1, seamDim = fe > FT.impact && fe < FT.chain ? 0.3 : 1;
    const heat = PO && PO.heat != null ? PO.heat : fin ? fin.heat : dead ? smooth(deadT / 1.2) : finishing ? 0.2 + Math.sin(t * 6) * 0.08 : crackK * 0.14;
    for (const m of [plateMat, bellyMat, finMat, headMat, headDark]) {
      const u2 = m.userData.u, pale = m === plateMat || m === headMat;
      u2.uSeam.value.copy(m === finMat ? lureCol : ctx.pal.a).multiplyScalar((m === finMat ? 0.7 * spineK : m === bellyMat ? 0.4 : pale ? 0.6 : 0.8) * seamDim);
      // the pale back gets a white rim so its outline reads on any sea; the dark parts keep the phase colour
      if (pale) u2.uRim.value.setRGB(1, 1, 1).lerp(ctx.pal.a, 0.35).multiplyScalar(0.45 + skyFlash * 0.8);
      else u2.uRim.value.copy(ctx.pal.a).multiplyScalar(0.45 + skyFlash * 0.8);
      u2.uFlash.value = m === headMat || m === headDark ? Math.max(bigFlash * 0.5, headFlash * 0.8) : bigFlash * 0.5;
      u2.uHeat.value = heat;
    }
    // the Meshy body's seams by phase (5 Dec 2026): the phase colour in phase 1, gold in phase 2, hot pink cracks that
    // flicker in phase 3
    if (finModel && phaseN >= 2) {
      const sk = phaseN >= 3 ? 1.5 + Math.sin(t * 7) * 0.35 + (Math.random() < 0.05 ? 0.8 : 0) : 1.05 + Math.sin(t * 3) * 0.2;
      tmpC.set(phaseN >= 3 ? '#ff4da6' : '#f2c230').multiplyScalar(sk * seamDim);
      headMat.userData.u.uSeam.value.copy(tmpC); finSkin.userData.u.uSeam.value.copy(tmpC).multiplyScalar(0.8);
      if (phaseN >= 3) headMat.userData.u.uHeat.value = finSkin.userData.u.uHeat.value = Math.max(heat, 0.22);
    } else if (finModel) finSkin.userData.u.uSeam.value.copy(headMat.userData.u.uSeam.value);
    finSkin.userData.u.uFlash.value = bigFlash * 0.5;
    lineMat.color.copy(phaseN >= 3 ? tmpC.set('#ff4da6') : ctx.pal.a).multiplyScalar((1.5 + bigFlash * 2 + headFlash) * seamDim * (1 - heat * 0.5));
    // ----- packets fly an arc from the jaws to Art, one after another -----
    for (const [id, r] of pk) {
      r.age += dt;
      if (r.back) {
        // typed: it flies back into its face
        const u = clamp((t - r.back) / 0.22, 0, 1);
        r.m.position.copy(r.from).lerp(mouthV, ease(u)); r.m.position.y += Math.sin(u * Math.PI) * 1.5;
        if (Math.random() < dt * 60) K.fx.spark(r.m.position, v3.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)), C('#ffffff'), { size: 0.35, life: 0.25, drag: 3 });
        if (u >= 1) { K.fx.burst(mouthV, 50, '#ffffff', { speed: 12, g: 6, life: 0.5, size: 0.32 }); K.fx.shock(mouthV, C('#3ee6ff'), 0.4, 5, 0.35, { flat: false, face: ctx.camPos }); K.fx.light(mouthV, '#3ee6ff', 30, 6); kbHV += 3; headFlash = 1; jawNow = 0; r.m.visible = false; pk.delete(id); }
        continue;
      }
      r.left = Math.max(0, r.left - dt * 1000);
      const flight = r.total / 1000 - r.delay, u = clamp((r.age - r.delay) / Math.max(0.2, flight), 0, 1);
      if (r.age < r.delay) { r.m.position.copy(mouthV); r.m.scale.setScalar(0.4 + r.age / r.delay * 0.6); continue; }
      if (!r.out) { r.out = true; r.m.scale.setScalar(1); r.from.copy(mouthV); K.fx.burst(mouthV, 24, '#9ff6ff', { speed: 8, g: 2, life: 0.4, size: 0.3, dir: hFwd, dirK: 0.8 }); sfx('spit'); kbHV += 1.2; jawNow = Math.max(jawNow, 1); launchN++; }
      v1.copy(r.from).lerp(aimV, ease(u)); v1.y += Math.sin(u * Math.PI) * 4.5;
      r.m.position.copy(v1); r.m.rotation.set(t * 4, t * 3, 0);
      if (Math.random() < dt * 40) K.fx.spark(r.m.position, v3.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)), C('#9ff6ff'), { size: 0.32, life: 0.35, drag: 3 });
    }
    // ----- light on the water: the head, the weak point, the decoy, the storm -----
    ctx.lightPool(1, hp, lureCol, (0.8 + throat * 0.2) * (dead ? Math.max(0, 1 - deadT * 0.2) : 1));
    if (weakR.g.visible) ctx.lightPool(2, weakR.core.getWorldPosition(v1), '#ffffff', 0.9 * weakR.open);
    if (decoyR.g.visible) ctx.lightPool(3, decoyR.core.getWorldPosition(v1), '#ff4d5e', 0.7 * decoyR.open);
    if (skyFlash > 0) ctx.lightPool(4, boltAt.y < 1 ? boltAt : v1.set(0, 30, -30), '#cfe8ff', skyFlash * 2);
    ctx.skyFlash = skyFlash;
  }
  const bez3 = (a, b, c, u, out) => { const k = 1 - u; return out.set(0, 0, 0).addScaledVector(a, k * k).addScaledVector(b, 2 * k * u).addScaledVector(c, u * u); };
  const bez4 = (a, b, c, d, u, out) => { const k = 1 - u; return out.set(0, 0, 0).addScaledVector(a, k * k * k).addScaledVector(b, 3 * k * k * u).addScaledVector(c, 3 * k * u * u).addScaledVector(d, u * u * u); };
  // the four plates over a core: open on the weak point (or the finish), shut otherwise
  function rig(R, i, dt, t) {
    if (i >= 1 && i !== R.i) { R.i = i; R.open = 0; }
    const on = i >= 1;
    R.open += ((on ? 1 : 0) - R.open) * Math.min(1, dt * (on ? 9 : 12));
    if (!on && R.open < 0.02) { R.g.visible = false; R.i = -1; return; }
    const j = R.i, r = segR[j] || 2;
    R.g.visible = true;
    R.g.matrix.compose(q[j], segQ[j], sc.setScalar(r)); R.g.matrixWorldNeedsUpdate = true;
    for (const p of R.petals) p.piv.rotation.set(0, -R.open * 1.15, p.a, 'ZYX');
    R.core.scale.setScalar((0.3 + R.open * (0.75 + Math.sin(t * 18) * 0.06)) * (finishing && R === weakR ? 1.25 : 1)); R.core.rotation.set(t * 2, t * 3, 0);
    R.halo.material.uniforms.uT.value = t;
  }

  function reset() {
    dead = false; deadT = 0; clearAtk(); clashEnd(true); tx = null; txRun = -1; weakI = decoyI = -1; splashedHead = false; burst.fill(0); waves.length = 0;
    fin = null; finGone.fill(0); head.visible = true; DB.length = 0; weakRoll = 0; TRL.length = 0; sInit = false;
    for (const [, r] of pk) r.m.visible = false; pk.clear();
    spout = null; column.visible = crown.visible = boil.visible = false;
  }
  function anchor(key, out) {
    if (key === 'seg:front') { const i = weakI >= 0 ? weakI : frontI; return out.copy(q[i]).setY(q[i].y + segR[i] + 2.2); }
    if (key === 'seg:far') { const i = decoyI >= 0 ? decoyI : 12; return out.copy(q[i]).setY(q[i].y + segR[i] + 2.2); }
    if (key === 'head') return out.copy(headPos).setY(headPos.y + 3.6);
    if (key.startsWith('packet:')) { const r = pk.get(key.slice(7)); return r ? out.copy(r.m.position).setY(r.m.position.y + 1.6) : null; }
    if (key === 'core') { const R = weakR.g.visible ? weakR : null; return R ? R.core.getWorldPosition(out) : out.copy(q[frontI]); }
    if (key === 'body') return out.copy(q[Math.floor(SEG / 2)]);
    return null;
  }
  function worldOf(at, out) {
    if (at === 'seg:front') return weakR.g.visible ? weakR.core.getWorldPosition(out) : out.copy(q[frontI]);
    if (at === 'head') return out.copy(headPos);
    return out.copy(q[frontI]);
  }
  function attacker(attack, owner, out) { return attack === 'sweep' ? out.copy(q[SEG - 1]) : out.copy(headPos); }
  const subjects = { core: new V(), head: new V(), top: new V(0, 16, -8), body: new V(), tail: new V(), water: new V() };
  function subj() { subjects.head.copy(headPos); anchor('core', subjects.core); subjects.body.copy(q[12]); subjects.tail.copy(q[SEG - 1]); subjects.water.copy(headPos).setY(0); return subjects; }

  // ---------- the sea around it: buoys with network lights and a far ring of rocks ----------
  {
    const rk = K.armor({ color: '#121a1f', seam: '#3ee6ff', seamK: 0.35, rimK: 0.2, metal: 0.4, rough: 0.7, scale: 0.6, density: 0.3 });
    const parts = [], lights = [];
    for (let i = 0; i < 9; i++) { const a = -0.3 + i / 8 * (Math.PI + 0.6), r = 42 + (i % 3) * 6; parts.push([G.rock(3 + (i % 3) * 1.5, 1, 0.25, 1, 1.8 + (i % 2), 1, i), [Math.cos(a) * r, 2, -10 - Math.sin(a) * r * 0.8]]); }
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + 0.3, x = Math.cos(a) * 30, z = -14 + Math.sin(a) * 18; parts.push([G.cbox(0.5, 5, 0.5, 0.1), [x, 1.6, z]]); parts.push([G.cbox(1.8, 0.8, 1.8, 0.2), [x, 0.2, z]]); lights.push([new THREE.OctahedronGeometry(0.45, 0), [x, 4.3, z]]); }
    props.add(new THREE.Mesh(G.merge(parts), rk));
    const lm = K.glow('#3ee6ff', 2.4);
    props.add(new THREE.Mesh(G.merge(lights), lm));
    props.userData.tick = (t, pal) => { lm.color.copy(pal.a).multiplyScalar(1.6 + Math.sin(t * 4) * 0.8); rk.userData.u.uSeam.value.copy(pal.a).multiplyScalar(0.35); };
  }

  // stills for the storyboard: pose(o) holds the serpent in a given pose until pose(null).
  //   o.head, o.look [x,y,z]   o.spine: points the body runs through, from the neck back to the tail
  //   o.jaw, o.eye, o.lure, o.throat, o.heat, o.roll   o.gone: segment indices hidden   o.segC(i): a colour for a segment's lights
  //   o.weak: the segment with its plates open
  let poseO = null;
  function posedBody(poseO) {
    q[0].copy(SOCKET).applyQuaternion(head.quaternion).add(headPos);
    const pts = [q[0].clone(), ...poseO.spine.map(a => (a.isVector3 ? a.clone() : new V().fromArray(a)))];
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    const total = curve.getLength(), step = poseO.gap || 2.75, end = curve.getPointAt(1), dir = curve.getTangentAt(1).normalize();
    // segments past the end of the given points carry on the same way, sinking
    for (let i = 1; i < SEG; i++) { const d = i * step; if (d <= total) curve.getPointAt(d / total, q[i]); else { dir.y -= 0.12; dir.normalize(); q[i].copy(q[i - 1]).addScaledVector(dir, step); } }
    if (poseO.weak != null) weakI = poseO.weak;
    if (poseO.noPackets) for (const [, r] of pk) r.m.visible = false;
    if (poseO.boil) { const [x, z, u] = poseO.boil; boil.visible = true; boilMat.uniforms.uA.value = u; boilMat.uniforms.uT.value = performance.now() / 1000; boil.scale.setScalar(2.5 + u * 3.2); boil.position.set(x, 0.05, z); }
  }
  // test hook: how close the head comes to its own body. The skull's points (in the head's frame, sampled
  // once) against each segment from the 3rd on, as a capsule of the segment's radius; below 0 they overlap
  let skullPts = null;
  function clearance() {
    if (!skullPts) {
      skullPts = [];
      head.updateMatrixWorld(true);
      const inv = new THREE.Matrix4().copy(head.matrixWorld).invert();
      const lureObjs = new Set(); for (const L of lures) L.g.traverse(o => lureObjs.add(o));
      head.traverse(o => { if (!o.isMesh || lureObjs.has(o)) return; const p = o.geometry.attributes.position; const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld); for (let i = 0; i < p.count; i += 3) skullPts.push(new V().fromBufferAttribute(p, i).applyMatrix4(m)); });
    }
    const w = new V(), ax = new V(), d = new V();
    let worst = 1e9, at = -1, wp = -1;
    const hm = head.matrixWorld;
    const pts = skullPts.map(p => w.copy(p).applyMatrix4(hm).clone());
    for (let i = 3; i < SEG; i++) {
      if (dead && burst[i]) continue;
      const len = q[i - 1].distanceTo(q[i]) * 0.5, r = segR[i] || radiusOf(i);
      ax.copy(q[i - 1]).sub(q[i]).normalize();
      for (let j = 0; j < pts.length; j++) { const p = pts[j]; d.copy(p).sub(q[i]); const s = clamp(d.dot(ax), -len, len); const c = d.addScaledVector(ax, -s).length() - r; if (c < worst) { worst = c; at = i; wp = j; } }
    }
    const r2 = a => a.toArray().map(x => +x.toFixed(2));
    return { min: +worst.toFixed(2), seg: at, pt: wp >= 0 ? r2(skullPts[wp]) : null, q: at >= 0 ? [r2(q[at - 1]), r2(q[at])] : null, hp: r2(headPos), back: r2(hBack) };
  }
  return { group, props, update, event, apply, packets: (list, t) => { if (!lineMode) packets(list, t); }, anchor, worldOf, attacker, subj, reset, dispose() {}, height: 15, width: 42, focus: new V(0, 6.5, -6), face: 'head', killFlash: 0, killShed: '#3ee6ff', shots, finisher, clearance, pose: o => { poseO = o; if (!o) weakI = -1; if (o && o.fx) o.fx(K, { THREE, q, segR, head, mouthW, weakR, burstWater, ripple, boil, boilMat, ctx, now: () => tNow, crackIn, crackOut, crackSet, rubble, debris, warnSet }); },
    // test hook: the body's segment centres and radii, for the smoothness checks (tools/superboss/lev_smooth.py)
    track: () => TR.p.map(v => [+v.x.toFixed(2), +v.y.toFixed(2), +v.z.toFixed(2)]),
    body: () => ({ q: q.map(v => [v.x, v.y, v.z]), r: Array.from(segR), head: headPos.toArray(), atk: atk && atk.kind, stare: stare ? +(tNow - stare.t0).toFixed(2) : null, stareT: +stareT.toFixed(2), pl: Array.from(PL), rest: Array.from(REST), ax: spAx.map(v => [v.x, v.y, v.z]), z: segZ.map(v => [v.x, v.y, v.z]), pen: spineLog.pen, bendj: Array.from(BENDJ), pre: spPre.map(v => [v.x, v.y, v.z]), D: D.map(v => [v.x, v.y, v.z]) }),
    txLen: n => TX_LEN[n] || 0,
    info: () => ({ tx: tx ? { n: tx.n, e: +(tNow - tx.t0).toFixed(2) } : null, bur: atk && atk.kind === 'burrow' ? { e: +(tNow - atk.t0).toFixed(3), done: !!atk.done, s: atk.done ? +(tNow - atk.t1).toFixed(3) : 0, dive: atk.dive } : null, weakI, decoyI, frontI, atk: atk && atk.kind, tail: q[SEG - 1].toArray().map(x => +x.toFixed(1)), tt: atk && atk.tailNow ? atk.tailNow.toArray().map(x => +x.toFixed(1)) : null, done: !!(atk && atk.done), packets: pk.size, head: headPos.toArray().map(x => +x.toFixed(2)), mouth: mouthV.toArray().map(x => +x.toFixed(2)), aim: aimV.toArray().map(x => +x.toFixed(2)), ripples: aAge.filter(x => x < 1).length, spout: !!spout }) };
};
