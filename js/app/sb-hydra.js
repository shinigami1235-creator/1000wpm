// The Kernel Hydra (sb-scene.js mounts it): three armoured heads on one hull in a flooded server pit.
//   Fork   green, twin forked horns, bites on a timer
//   Root   cyan, a crown of antenna spikes and hanging cables, breathes a beam you block
//   Patch  gold, a stitched hood and a plate over one eye, mends the other heads
// Every action has a wind-up you can read, a strike and a recovery: the bite coils back and snaps,
// the breath rears up and charges an orb in the jaws, the mend sends gold threads, the tidal slam
// (phase 2 on) lifts the hull out of the water and drops it, sending a wave at Art. A cut head is
// thrown off and sinks; it grows back out of the stump. The death drops the heads one by one and
// cracks the hull open with light before it sinks.
// The end of a fight (29 Nov 2026): at the stagger every head comes back, reels from the last blow and slumps, hull
// listing and spitting sparks, eyes guttering. The finisher (Gid: "one side head gets blasted off, the other gets
// tackled and it falls limp ... the last hydra lunges, it slashes ... the upper neck slides off the lower part like it
// was cut obliquely. Then an explosion"): model.finisher(F) returns the script sb-scene.js plays, and the heads act out
// each beat from finisherBeat events.
window.SuperModels = window.SuperModels || {};
SuperModels.hydra = function (THREE, K, ctx) {
  const V = THREE.Vector3, Q = THREE.Quaternion;
  const { C, clamp, rnd } = K;
  const ease = x => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
  const easeIn = x => Math.pow(clamp(x, 0, 1), 2.2);
  const smooth = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
  const art = ctx.artPos;
  const group = new THREE.Group(), props = new THREE.Group();

  const G = K.geo;

  // ---------- materials ----------
  const HC = { fork: C(Theme.hex('accent')), root: C('#3ee6ff'), patch: C('#f2c230') };
  const hullMat = K.armor({ color: '#1d2329', seam: '#39ff88', seamK: 1.1, rim: '#39ff88', rimK: 0.35, metal: 0.7, rough: 0.42, scale: 0.42 });
  const boneMat = K.armor({ color: '#2c343c', seam: '#39ff88', seamK: 0.6, rimK: 0.25, metal: 0.65, rough: 0.48, scale: 0.9, density: 0.3 });
  const headMat = {}, ringMat = {}, neckMat = {};
  for (const id of ['fork', 'root', 'patch']) {
    headMat[id] = K.armor({ color: id === 'patch' ? '#37322a' : '#2a323a', seam: HC[id], seamK: 0.9, rim: HC[id], rimK: 0.3, metal: 0.8, rough: 0.32, scale: 1.1, density: 0.28 });
    neckMat[id] = K.armor({ color: '#2a3138', seam: HC[id], seamK: 0.5, rim: HC[id], rimK: 0.22, metal: 0.75, rough: 0.38, scale: 0.7, density: 0.1 });
    ringMat[id] = K.glow(HC[id], 1.7);
  }
  const toothMat = new THREE.MeshStandardMaterial({ color: '#c9d2cc', metalness: 0.3, roughness: 0.35, flatShading: true });
  const eyeMat = K.glow('#ff3b46', 4);
  const eyeHot = K.glow('#ffffff', 4);
  const mouthMat = {};
  for (const id of ['fork', 'root', 'patch']) mouthMat[id] = new THREE.MeshBasicMaterial({ color: HC[id].clone().multiplyScalar(0.6), toneMapped: false });
  const coreMat = K.glow('#bfffe0', 2.2);
  const coreShell = K.shellMat('#39ff88', 1.2);
  K.own(toothMat); Object.values(mouthMat).forEach(K.own);

  // ---------- the hull ----------
  const BODY = new V(0, 1.2, -8.5);
  const body = new THREE.Group(); body.position.copy(BODY); group.add(body);
  {
    const parts = [[G.rock(5.6, 3, 0.1, 1.45, 0.82, 1.1, 2.1), [0, 0, 0]]];
    // scutes down the back and over the shoulders, each laid on the hull's surface
    const plate = G.cbox(1.7, 0.34, 1.35, 0.12, 0.8, 1);
    const n = new V(), up = new V(0, 1, 0), q = new Q();
    for (let row = 0; row < 4; row++) {
      const lat = 0.35 + row * 0.27, cnt = 9 - row;
      for (let i = 0; i < cnt; i++) {
        const lon = -Math.PI * 0.95 + (i + 0.5) / cnt * Math.PI * 0.9 + row * 0.08;
        n.set(Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon));
        const p = new V(n.x * 5.6 * 1.45, n.y * 5.6 * 0.82, n.z * 5.6 * 1.1);
        n.set(n.x / 1.45, n.y / 0.82, n.z / 1.1).normalize();
        q.setFromUnitVectors(up, n);
        const e = new THREE.Euler().setFromQuaternion(q);
        const s = 1.15 - row * 0.15;
        parts.push([plate, p.addScaledVector(n, 0.12).toArray(), [e.x, e.y, e.z], [s, 1, s]]);
      }
    }
    // shoulder collars where the necks leave the hull
    for (const [x, y, z] of [[-3.8, 3.4, 2.4], [0, 4.4, 1.2], [3.8, 3.4, 2.4]]) parts.push([G.cbox(2.6, 1.1, 2.6, 0.3, 0.8, 1.1), [x, y, z], [0.45, 0, x * -0.08]]);
    // the ribcage in front that holds the kernel
    const rib = G.horn(3.6, 0.28, 1.6, 5, 6);
    for (let i = 0; i < 4; i++) for (const sd of [-1, 1]) parts.push([rib, [sd * 0.5, 2.6 - i * 0.75, 4.2 - i * 0.2], [0.2, sd * (1.25 + i * 0.05), sd * 0.4]]);
    const hull = new THREE.Mesh(G.merge(parts), hullMat);
    body.add(hull);
  }
  // the kernel: a faceted core behind the ribs, brighter when the neck is open
  const core = new THREE.Group(); core.position.set(0, 2.4, 4.6); body.add(core);
  const coreGem = new THREE.Mesh(K.own(new THREE.OctahedronGeometry(1.05, 0)), coreMat); core.add(coreGem);
  const coreHalo = new THREE.Mesh(K.own(new THREE.IcosahedronGeometry(1.7, 2)), coreShell); core.add(coreHalo);
  // chest plates that slide apart when every head is down
  const chest = [-1, 1].map(sd => { const m = new THREE.Mesh(G.cbox(1.9, 2.8, 0.6, 0.2, 0.85, 1), hullMat); m.position.set(sd * 0.95, 2.4, 5.6); m.rotation.y = sd * 0.25; body.add(m); return { m, sd }; });
  // a tail curling out of the water behind
  const TAILN = 12;
  const vert = (() => { const g = new THREE.LatheGeometry([new THREE.Vector2(0.62, -0.62), new THREE.Vector2(0.86, -0.5), new THREE.Vector2(1.08, -0.18), new THREE.Vector2(1.04, 0.2), new THREE.Vector2(0.84, 0.62), new THREE.Vector2(0.6, 0.66)], 9); g.computeVertexNormals(); return K.own(g.toNonIndexed()); })();
  vert.computeVertexNormals();
  const spikeGeo = G.horn(1.2, 0.3, 0.5, 5, 3);
  const tail = new THREE.InstancedMesh(vert, boneMat, TAILN); tail.frustumCulled = false; group.add(tail);
  const tailSp = new THREE.InstancedMesh(spikeGeo, boneMat, TAILN); tailSp.frustumCulled = false; group.add(tailSp);

  // ---------- necks ----------
  const SEGS = 15;
  const necks = {}, heads = {};
  const DEF = {
    fork: { base: new V(-3.8, 4.6, -6.1), rest: new V(-8.6, 8.6, -1.2), dir: -1 },
    root: { base: new V(0, 5.6, -7.3), rest: new V(0, 12.0, -2.6), dir: 0 },
    patch: { base: new V(3.8, 4.6, -6.1), rest: new V(8.6, 8.6, -1.2), dir: 1 },
  };
  for (const id of Object.keys(DEF)) {
    const n = {
      v: new THREE.InstancedMesh(vert, neckMat[id], SEGS), sp: new THREE.InstancedMesh(spikeGeo, boneMat, SEGS),
      ring: new THREE.InstancedMesh(K.own(new THREE.CylinderGeometry(1, 1, 1, 10, 1, true)), ringMat[id], SEGS),
    };
    for (const m of Object.values(n)) { m.frustumCulled = false; group.add(m); }
    necks[id] = n;
  }

  // the finisher's cut (29 Nov 2026): the two hot faces of the slanted cut through Root's neck, each an ellipse with a
  // white-hot rim, one on the stump and one on the part that slides off
  // the face: white-hot at the core, orange, then a dark red band and a bright molten rim, with streaks where the blade
  // dragged through (a canvas texture, so the face reads as cut metal and not a flat disc)
  const cutTex = (() => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 128; const c2 = cv.getContext('2d');
    const g = c2.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,246,224,1)'); g.addColorStop(0.35, 'rgba(255,176,80,1)'); g.addColorStop(0.7, 'rgba(210,60,16,0.95)'); g.addColorStop(0.88, 'rgba(120,24,8,0.9)'); g.addColorStop(0.95, 'rgba(255,214,160,1)'); g.addColorStop(1, 'rgba(255,214,160,0)');
    c2.fillStyle = g; c2.fillRect(0, 0, 128, 128);
    c2.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 14; i++) { const y = 20 + i * 6.5 + Math.random() * 3; c2.strokeStyle = `rgba(255,${150 + Math.random() * 90 | 0},70,${0.12 + Math.random() * 0.18})`; c2.lineWidth = 1 + Math.random() * 1.5; c2.beginPath(); c2.moveTo(10, y); c2.lineTo(118, y + rnd(-6, 6)); c2.stroke(); }
    return K.own(new THREE.CanvasTexture(cv));
  })();
  const cutFaceM = K.own(new THREE.MeshBasicMaterial({ map: cutTex, color: C('#ffffff', 1.1), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
  const heatM = K.own(new THREE.MeshBasicMaterial({ color: C('#ff6a20', 1.2), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  const heatGeo = K.own(new THREE.TorusGeometry(1, 0.2, 8, 40));
  const cutRimM = K.own(new THREE.MeshBasicMaterial({ color: C('#ffe9c8', 1.9), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  const cutGeo = K.own(new THREE.CircleGeometry(1, 32)), cutRimGeo = K.own(new THREE.TorusGeometry(1, 0.045, 6, 40));
  // each face carries a soft orange band round its rim: the armour next to the cut glowing hot
  const cutFaces = [0, 1].map(() => { const g = new THREE.Group(); const f = new THREE.Mesh(cutGeo, cutFaceM), r = new THREE.Mesh(cutRimGeo, cutRimM), h = new THREE.Mesh(heatGeo, heatM); h.scale.setScalar(1.06); f.renderOrder = r.renderOrder = h.renderOrder = 6; g.add(f, r, h); g.visible = false; group.add(g); return g; });
  const ZF = new V(0, 0, 1);

  // ---------- heads ----------
  function buildHead(id) {
    const h = new THREE.Group();
    const skull = [];
    skull.push([G.rock(1.1, 1, 0.07, 1.0, 0.72, 1.3, 3 + id.length), [0, 0.38, -0.2]]);                // cranium
    skull.push([G.taperZ(G.rock(1, 1, 0.05, 0.72, 0.42, 1.55, 5), 3.1, 0.55, 0.7, 0.25), [0, 0.16, 1.7]]);   // snout, drooping to the nose
    skull.push([G.taperZ(G.cbox(0.7, 0.22, 2.6, 0.08), 2.6, 0.4, 0.8, 0.28), [0, 0.6, 1.6], [0.06, 0, 0]]);   // the ridge down the nose
    for (let i = 0; i < 3; i++) skull.push([G.cbox(1.1 - i * 0.2, 0.16, 0.9, 0.06, 0.7, 1), [0, 1.02 - i * 0.05, -0.75 - i * 0.6], [-0.3 - i * 0.12, 0, 0]]);   // crest plates
    for (const sd of [-1, 1]) {
      skull.push([G.horn(1.7, 0.26, 0.35, 4, 3), [sd * 0.58, 0.88, 0.75], [-0.42, Math.PI + sd * 0.32, sd * 0.2]]);   // brow ridge sweeping back over the eye
      skull.push([G.taperZ(G.cbox(0.34, 0.8, 1.7, 0.08), 1.7, 0.6, 0.5, 0), [sd * 0.92, 0.02, 0.45], [0, sd * 0.14, 0]]);   // cheek
      skull.push([G.horn(1.2, 0.2, -0.3, 4, 3), [sd * 0.98, -0.12, -0.2], [0.1, Math.PI + sd * 0.55, 0]]);          // jaw spike
      skull.push([G.cbox(0.26, 0.22, 0.5, 0.05), [sd * 0.34, 0.38, 3.15], [0.25, 0, 0]]);                         // nostril
    }
    // crests that tell the three apart
    if (id === 'fork') {
      for (const sd of [-1, 1]) {
        skull.push([G.horn(3.8, 0.5, 0.8, 6, 8), [sd * 0.62, 0.95, -0.7], [-0.5, Math.PI + sd * 0.38, 0]]);
        skull.push([G.horn(1.9, 0.28, 0.6, 5, 5), [sd * 1.15, 1.7, -1.6], [-1.2, Math.PI + sd * 0.75, 0]]);   // the fork's second tine
        skull.push([G.horn(0.8, 0.14, 0.2, 5, 2), [sd * 1.05, 0.2, -0.4], [0.2, Math.PI + sd * 1.2, 0]]);
      }
    } else if (id === 'root') {
      for (let i = 0; i < 7; i++) { const a = (i / 6 - 0.5) * 2.2; skull.push([G.horn(2.2 + (i % 2) * 0.9, 0.17, 0.4, 5, 5), [Math.sin(a) * 0.8, 1.05, -0.7], [-0.7 - Math.cos(a) * 0.15, Math.PI + a * 0.55, 0]]); }
      for (let i = 0; i < 4; i++) skull.push([G.horn(0.45, 0.1, 0, 4, 1), [0, 0.78, 1.3 + i * 0.45], [-1.2, 0, 0]]);
    } else {
      // a frill of spines with a membrane between them, held together with staples, and a plate over the left eye
      for (let i = 0; i < 7; i++) { const a = (i / 6 - 0.5) * 2.2; skull.push([G.horn(2.4 - Math.abs(a) * 0.35, 0.24, -0.25, 5, 4), [0, 0.6, -0.9], [-Math.PI / 2 - 0.6, 0, -a, 'ZYX']]); }
      for (let i = 0; i < 6; i++) { const a = (i / 5 - 0.5) * 1.8; skull.push([G.cbox(0.34, 0.08, 0.06, 0.02), [Math.sin(a) * 1.3, 0.6 + Math.cos(a) * 1.1, -0.9 - Math.cos(a) * 0.68], [-0.6, 0, -a, 'ZYX']]); }   // staples
      skull.push([G.cbox(0.8, 0.6, 0.2, 0.06), [-0.6, 0.64, 1.18], [0.1, -0.4, 0]]);
    }
    const sk = new THREE.Mesh(G.merge(skull), headMat[id]);
    h.add(sk);
    // upper teeth
    const teeth = [];
    for (const sd of [-1, 1]) for (let i = 0; i < 7; i++) { const z = 0.8 + i * 0.36, w = 0.66 - i * 0.065; teeth.push([G.tooth(i === 5 ? 0.8 : 0.36 + (i % 2) * 0.1, i === 5 ? 0.12 : 0.07), [sd * w, -0.12 - z * 0.06, z]]); }
    h.add(new THREE.Mesh(G.merge(teeth), toothMat));
    // the mouth's glow, seen when the jaw opens
    const mouth = new THREE.Mesh(G.taperZ(G.cbox(1.05, 0.1, 2.6, 0.04), 2.6, 0.5, 1, 0.2), mouthMat[id]); mouth.position.set(0, -0.2, 1.6); h.add(mouth);
    // eyes
    const eyes = [];
    for (const sd of [-1, 1]) {
      if (id === 'patch' && sd < 0) continue;
      const e = new THREE.Mesh(K.own(new THREE.OctahedronGeometry(0.22, 0)), eyeMat); e.scale.set(1.5, 0.6, 1); e.position.set(sd * 0.6, 0.62, 1.12); e.rotation.set(0, sd * 0.4, sd * -0.3); h.add(e); eyes.push(e);
    }
    // the lower jaw, hinged behind the cheeks
    const jaw = new THREE.Group(); jaw.position.set(0, -0.32, 0.05); h.add(jaw);
    const jp = [[G.taperZ(G.cbox(1.3, 0.38, 3.0, 0.1), 3.0, 0.42, 0.7, -0.12), [0, -0.18, 1.45]]];
    for (const sd of [-1, 1]) jp.push([G.cbox(0.35, 0.6, 1.0, 0.08), [sd * 0.62, -0.05, 0.1]]);
    if (id === 'root') for (const sd of [-1, 1]) jp.push([G.horn(2.4, 0.08, -0.8, 4, 6), [sd * 0.45, -0.38, 0.6], [1.9, sd * 0.25, 0]]);   // hanging cables
    jaw.add(new THREE.Mesh(G.merge(jp), headMat[id]));
    const lt = [];
    for (const sd of [-1, 1]) for (let i = 0; i < 6; i++) { const t = G.tooth(0.32 + (i === 4 ? 0.25 : 0), 0.07); lt.push([t, [sd * (0.52 - i * 0.065), 0.08, 0.6 + i * 0.4], [Math.PI, 0, 0]]); }
    jaw.add(new THREE.Mesh(G.merge(lt), toothMat));
    group.add(h);
    h.children.forEach(c => { c.scale.multiplyScalar(1.4); c.position.multiplyScalar(1.4); });
    return { g: h, jaw, eyes, mouth, mouthPos: new V(0, -0.7, 4.9) };
  }

  const st = {};
  for (const id of Object.keys(DEF)) {
    heads[id] = buildHead(id);
    st[id] = {
      id, up: true, grow: 1, pos: DEF[id].rest.clone(), look: art.clone(), jaw: 0.15, kb: 0, kbV: 0, flash: 0,
      act: null, actT: 0, actLen: 1, orb: null, mark: null, fallV: new V(), fallSpin: new V(), fallP: new V(), fallR: new V(), down: 0, splashed: false, limp: 0,
      neckLen: 1, stumpT: 0,
    };
  }
  // pieces used in the death and the stump
  const stumpMat = K.glow('#ffffff', 2.2);

  // ---------- helpers ----------
  const v1 = new V(), v2 = new V(), v3 = new V(), v4 = new V(), p2v = new V(), fxP = new V(), fxV = new V(), tPrev = new V(), qT = new Q(), m4 = new THREE.Matrix4(), q1 = new Q(), sc = new V(), UP = new V(0, 1, 0);
  const tmpO = new THREE.Object3D();
  function bez(a, b, c, d, u, out) { const k = 1 - u; return out.set(0, 0, 0).addScaledVector(a, k * k * k).addScaledVector(b, 3 * k * k * u).addScaledVector(c, 3 * k * u * u).addScaledVector(d, u * u * u); }
  // the mouth: the middle of the gap between the upper teeth and the lower jaw, just behind the front teeth, so
  // the charging orb sits in the jaws and a beam leaves from between them however wide the jaw is open
  // (Gid, 28 Nov 2026: a head was aiming its laser at the wrong spot)
  const UPPER = new V(0, -0.42, 3.75), LOWER = new V(0, 0.16, 2.55), mw = new V(), FACE = new V(0, 0.55, 2.3);
  const mouthWorld = (id, out) => { const H = heads[id]; mw.copy(LOWER).applyMatrix4(H.jaw.matrixWorld); return out.copy(UPPER).applyMatrix4(H.g.matrixWorld).add(mw).multiplyScalar(0.5); };
  // the face: the top of the snout between the eyes, where Patch's threads land
  const faceWorld = (id, out) => out.copy(FACE).applyMatrix4(heads[id].g.matrixWorld);
  // a look target that points the snout so a line out of the mouth runs straight into the target: the mouth sits
  // below the skull's centre, so looking at the target itself would aim the mouth a few degrees low. Only the
  // mouth's offset across the snout counts, so it still holds when the jaws are right on the target (the bite)
  const mw2 = new V(), fw = new V();
  const aimLook = (id, target, out) => {
    mouthWorld(id, mw2).sub(st[id].pos); fw.set(0, 0, 1).applyQuaternion(heads[id].g.quaternion);
    mw2.addScaledVector(fw, -mw2.dot(fw));
    return out.copy(target).sub(mw2);
  };
  const aim = new V(), face2 = new V(), vS = new V(), biteP = new V();

  // ---------- slam (the tidal wave) and the body ----------
  let slam = null, bodyLift = 0, bodyShake = 0, wave = null;
  // attack variants (28 Nov 2026, Gid: "range projectiles, multi-head lunges"): the rules' breath and tidal slam each
  // have a second look, taken in turn so the streamer's page and every viewer draw the same one. Root's breath is a
  // beam or a volley of bolts; the slam is the hull and the wave or all three heads lunging one after another.
  let breathN = 0, slamN = 0;
  const bolts = [];   // the volley in flight: { from, to, side, t0, len, hit, done }
  let neckOpen = false, chestOpen = 0;
  let roarT = -9, dead = false, deadT = 0, finishing = false, bigFlash = 0;
  let stagT = -9, fin = null;   // the stagger's reel, and the finisher: { far, near, side, cut: { u, t0, slideT, n, off, v, spin, rot } }
  // the wave: an arc of water rolling out from the hull toward Art, foam on its crest
  const waveMat = K.own(new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uA: { value: 0 }, uC: { value: C('#9fe8ff') }, uHot: { value: 0 } },
    vertexShader: 'varying vec2 vUv; uniform float uT; void main(){ vUv = uv; vec3 p = position; p.y += sin(uv.x * 40.0 + uT * 6.0) * 0.06 * uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }',
    fragmentShader: `uniform float uT; uniform float uA; uniform vec3 uC; uniform float uHot; varying vec2 vUv;
      void main(){ float crest = smoothstep(0.55, 1.0, vUv.y); float body = smoothstep(0.0, 0.5, vUv.y) * (1.0 - crest * 0.4);
        float foam = smoothstep(0.6, 0.95, sin(vUv.x * 90.0 + uT * 9.0 + sin(vUv.x * 13.0) * 3.0) * 0.5 + 0.5) * crest;
        float ends = smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x);
        vec3 c = mix(uC * 0.35, uC, crest) + vec3(1.0) * foam * 0.8;
        c = mix(c, vec3(1.0, 0.45, 0.5), uHot);
        gl_FragColor = vec4(c * (body + crest) * ends * uA, 1.0); }`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  }));
  const waveMesh = new THREE.Mesh(K.own(new THREE.CylinderGeometry(1, 1, 1, 48, 1, true, -0.8, 1.6).translate(0, 0.5, 0)), waveMat);
  waveMesh.visible = false; waveMesh.renderOrder = 5; group.add(waveMesh);

  function startAct(s, kind, ms, t) {
    s.act = kind; s.actT = t; s.actLen = ms / 1000; s.strikeT = -1; s.fired = false;
    if (kind === 'breath') {
      s.orb = K.fx.orb(HC.root, out => mouthWorld('root', out));
      s.mark = K.fx.mark(underArt(v1), 3.2, '#ff4d5e', 1);
    }
    if (kind === 'mend') s.orb = K.fx.orb(HC.patch, out => mouthWorld('patch', out));
  }
  // the floor under Art's bot (it hovers and drifts a little round his spot)
  const underArt = out => { ctx.artAim(out); return out.setY(0.06); };
  // the heads Patch mends: the other heads still on
  const mendTargets = () => ['fork', 'root'].filter(id => st[id].up && !dead);
  const mendMid = out => { const ids = mendTargets(); if (!ids.length) return false; out.set(0, 0, 0); for (const id of ids) out.add(faceWorld(id, vS)); out.multiplyScalar(1 / ids.length); return true; };
  function endAct(s, how, t) {
    if (s.orb) { s.orb.pop(); s.orb = null; }
    if (s.mark) { s.mark.off(); s.mark = null; }
    s.act = how || null; s.actT = t;
  }

  // ---------- events ----------
  function event(n, d, t) {
    if (n === 'windup') {
      if (d.kind === 'bite' && st.fork.up) startAct(st.fork, 'bite', d.ms, t);
      if (d.kind === 'breath' && st.root.up) { startAct(st.root, 'breath', d.ms, t); st.root.variant = breathN++ % 2 ? 'volley' : 'beam'; if (ctx.variant) ctx.variant('breath', st.root.variant); }
      if (d.kind === 'mend' && st.patch.up) startAct(st.patch, 'mend', d.ms, t);
      if (d.kind === 'slam') {
        slam = { t0: t, len: d.ms / 1000, slammed: false, variant: slamN++ % 2 ? 'wave' : 'lunge' }; wave = null; slam.mark = K.fx.mark(underArt(v1), 3.6, '#ff4d5e', 1);
        if (ctx.variant) ctx.variant('slam', slam.variant);
        // the lunge: every head still on coils back for the whole wind-up, eyes on Art's bot
        if (slam.variant === 'lunge') for (const id of ['fork', 'root', 'patch']) { const h = st[id]; if (h.up && (!h.act || h.act === 'fire' || h.act === 'reel')) { endAct(h, null, t); startAct(h, 'bite', d.ms, t); h.lunge = true; } }
      }
    }
    if (n === 'attack' && d.kind === 'bite') { const s = st.fork; if (s.up) { s.act = 'bite'; s.strikeT = t; ctx.sfx('snap'); } }
    if (n === 'attack' && d.kind === 'mend') {
      const s = st.patch;
      if (s.up) {
        s.act = 'mendGo'; s.actT = t; if (s.orb) { s.orb.pop(); s.orb = null; }
        mouthWorld('patch', v1);
        for (const id of mendTargets()) {
          faceWorld(id, v2);
          // a thread snaps when either head is cut
          const bm = K.fx.beam(v1, v2, '#f2c230', 0.35, 0.7, { grow: 0.25, follow: (a, b) => { if (!st[id].up || !st.patch.up) { bm.t = bm.life; return; } mouthWorld('patch', a); faceWorld(id, b); } });
          K.fx.burst(v2, 26, '#ffe08a', { speed: 5, g: -2, life: 1, size: 0.3 }); st[id].flash = 1;
          // a gold ring round each mended head (it was one big disc behind the hull that hid the necks)
          K.fx.shock(v2, C('#f2c230'), 0.5, 3, 0.5, { flat: false, face: ctx.camPos, w: 0.25, k: 0.7 });
        }
        K.fx.light(v1, '#f2c230', 30, 3);
      }
    }
    if (n === 'block' || n === 'blockFail' || n === 'cancel') {
      const hitArt = n === 'blockFail';
      if (d.attack === 'breath') fireBreath(hitArt, n === 'cancel', t);
      if (d.attack === 'slam') { if (slam && slam.variant === 'lunge') lungeAll(hitArt, n === 'cancel', t); else breakWave(hitArt, n === 'cancel', t); }
    }
    if (n === 'sever') sever(d.head, t);
    if (n === 'regrow') { const s = st[d.head]; if (s) { s.up = true; s.grow = 0; s.down = 0; s.act = null; heads[d.head].g.visible = true; regrowFx(d.head); } }
    if (n === 'neck') neckOpen = !!d.on;
    if (n === 'phase') { roarT = t; ctx.sfx('roar'); for (const id in st) if (st[id].up && !st[id].act) st[id].act = null; }
    if (n === 'hit') {
      const id = d.at && d.at.startsWith('head:') ? d.at.slice(5) : null;
      const imp = Math.min(2.4, 0.35 + (d.amount || 0) * 0.012) * (d.crit ? 1.5 : 1);
      if (id && st[id]) { st[id].kbV += imp * 2.2; st[id].flash = Math.max(st[id].flash, d.crit ? 0.9 : 0.4); }
      else for (const k in st) st[k].kbV += imp * 0.5;
      if (d.crit || d.src === 'sever' || d.src === 'counter') bigFlash = d.src === 'counter' ? 1 : 0.6;
    }
    if (n === 'win') { for (const id in st) st[id].wasCut = !st[id].up; dead = true; deadT = fin ? 2.3 : 0; for (const id in st) endAct(st[id], st[id].act === 'finHold' ? 'finHold' : null, t); if (slam) { if (slam.mark) slam.mark.off(); slam = null; } }
    // the stagger: everything it was doing stops, every head comes back for a last stand, they reel and slump
    if (n === 'stagger') {
      stagT = t;
      for (const id in st) { const h = st[id]; endAct(h, null, t); h.lunge = false; h.biteFix = null; h.strikeT = -1; if (h.beam) { h.beam.t = h.beam.life; h.beam = null; } h.kbV += 5; h.flash = 1; if (!h.up) { h.up = true; h.grow = 0; h.down = 0; heads[id].g.visible = true; regrowFx(id); } }
      bolts.length = 0;
      if (slam) { if (slam.mark) slam.mark.off(); slam = null; }
      wave = null; waveMesh.visible = false;
      ctx.sfx('roar');
    }
    if (n === 'finisherBeat') finBeat(d.beat, t, d.skip);
  }
  function fireBreath(hitArt, cancelled, t) {
    const s = st.root;
    if (cancelled || !s.up) {
      if (s.orb) { mouthWorld('root', v1); K.fx.burst(v1, 60, '#bfefff', { speed: 12, g: 2, life: 0.6, size: 0.35 }); K.fx.shock(v1, C('#3ee6ff'), 0.5, 7, 0.5, { flat: false, face: ctx.camPos }); }
      endAct(s, 'reel', t); return;
    }
    mouthWorld('root', v1);
    if (s.variant === 'volley') {
      // seven bolts fanned out of the jaws: on a block they streak past Art's bot on both sides as it threads
      // between them; on a miss they close on it one after another
      s.fireAt = hitArt ? 'art' : 'shield';
      for (let i = 0; i < 7; i++) bolts.push({ from: v1.clone(), side: (i % 2 ? 1 : -1) * (0.6 + Math.floor(i / 2) * 0.55), t0: t + i * 0.055, len: 0.42 + i * 0.012, hit: hitArt, up: rnd(-0.6, 1.4), done: false });
      K.fx.burst(v1, 40, '#bfefff', { speed: 9, g: 2, life: 0.35, size: 0.3 });
      K.fx.light(v1, '#3ee6ff', 45, 5);
      ctx.sfx('spit');
      endAct(s, 'fire', t); s.kbV += 1.5;
      return;
    }
    const stop = hitArt ? ctx.artAim(v2) : ctx.shieldAt(v2);
    s.fireAt = hitArt ? 'art' : 'shield';
    // the beam stays in the mouth while the head recoils, and on Art's bot while it is thrown back
    const bm = s.beam = K.fx.beam(v1, stop, '#3ee6ff', 0.95, 0.6, { grow: 0.1, follow: (a, b) => { if (!s.up) { bm.t = bm.life; return; } mouthWorld('root', a); if (hitArt) ctx.artAim(b); } });
    K.fx.burst(stop, hitArt ? 80 : 70, hitArt ? '#ff8a8a' : '#bfefff', { speed: 14, g: 8, life: 0.7, size: 0.35, dir: v3.set(0, 0.6, hitArt ? 0.3 : -0.5), dirK: 0.6 });
    K.fx.light(stop, hitArt ? '#ff4d5e' : '#3ee6ff', 60, 4);
    if (!hitArt) K.fx.shock(stop, C('#3ee6ff'), 0.6, 6, 0.4, { flat: false, face: ctx.camPos });
    endAct(s, 'fire', t);
    s.kbV += hitArt ? 0.5 : 4;
  }
  function breakWave(hitArt, cancelled, t) {
    if (!slam) return;
    if (slam.mark) { slam.mark.off(); }
    if (!cancelled) {
      const at = hitArt ? v1.copy(art).setY(0.4) : ctx.shieldAt(v1).setY(0.6);
      K.fx.burst(at, 120, hitArt ? '#ffb3b3' : '#cfefff', { speed: 13, g: 14, life: 1, size: 0.4, up: 2.2, spread: 3, floor: 0.05 });
      K.fx.shock(v2.copy(at).setY(0.1), C(hitArt ? '#ff4d5e' : '#3ee6ff'), 1, 9, 0.6);
      K.fx.light(at, hitArt ? '#ff4d5e' : '#9fe8ff', 50, 4);
    }
    slam = null; wave = null; waveMesh.visible = false;
  }
  // the multi-head lunge: the heads strike one after another. Blocked, the jaws snap shut on the air where Art's bot
  // was (it ducks and rolls out from under them, sb-bots.js); missed, they follow it and the last one lands
  function lungeAll(hitArt, cancelled, t) {
    if (slam.mark) slam.mark.off();
    const ids = ['fork', 'root', 'patch'].filter(id => st[id].up && st[id].lunge);
    if (cancelled) { for (const id of ids) { endAct(st[id], 'reel', t); st[id].lunge = false; } slam = null; return; }
    ctx.artAim(v1);
    ids.forEach((id, i) => {
      const h = st[id];
      h.act = 'bite'; h.strikeT = t + i * 0.17; h.fired = false; h.lunge = false;
      h.biteFix = hitArt && i === ids.length - 1 ? null : v1.clone().add(v2.set(rnd(-0.8, 0.8), rnd(-0.6, 0.4), 0));
      h.lungeHit = hitArt && i === ids.length - 1;
    });
    ctx.sfx('snap');
    slam = null; wave = null; waveMesh.visible = false;
  }
  // fin: the finisher's own break (it draws its own sparks, and the head keeps its turn as it leaves)
  function sever(id, t, fin2) {
    const s = st[id]; if (!s) return;
    endAct(s, null, t);
    s.up = false; s.down = 0; s.splashed = false;
    s.fallP.copy(s.pos);
    if (fin2) { cutE.setFromQuaternion(heads[id].g.quaternion); s.fallR.set(cutE.x, cutE.y, cutE.z); return; }
    s.fallR.set(0, 0, 0);
    s.fallV.set(DEF[id].dir * 5 + rnd(-2, 2), 9, -4 + rnd(-1, 1)); s.fallSpin.set(rnd(-5, 5), rnd(-4, 4), rnd(-6, 6));
    K.fx.burst(s.pos, 70, HC[id], { speed: 12, g: 10, life: 0.9, size: 0.35 });
    K.fx.burst(s.pos, 30, '#ffffff', { speed: 16, g: 6, life: 0.4, size: 0.25 });
    K.fx.light(s.pos, HC[id], 50, 4);
    ctx.shed(s.pos, 10, HC[id], 1.1, 0.6);
  }
  function regrowFx(id) {
    const s = st[id];
    v1.copy(s.pos);
    K.fx.suck(v1, 4, 60, HC[id], 0.55, 0.3);
    ctx.sfx('assemble');
  }

  // ---------- the finisher ----------
  // Gid's review, 30 Nov 2026: the blast was a white-out, Root's neck jittered, the slice was too quick, and the cut
  // part slid off backward. Now: a thinner beam seen side on hits the far head, which glows, jolts and breaks off at
  // the top of its neck in slow motion; the bot winds the blade up, cuts through Root's neck in slow motion with a
  // freeze on the pass and a held beat after it; the cut slants so the upper neck slides forward off it, then falls.
  const cutQ = new Q(), cutE = new THREE.Euler();
  const CUT_U = 0.46;   // where along Root's neck the blade goes through (the middle, so a long part slides off)
  const cutAt = out => { const n = necks.root; return out.copy(n.cutP || st.root.pos); };
  // armour chunks thrown off by the blast and the cut
  const debris = new THREE.InstancedMesh(G.cbox(0.7, 0.42, 0.55, 0.08), boneMat, 18); debris.frustumCulled = false; debris.count = 0; group.add(debris);
  const chunks = [];
  function chunk(at, vel, k = 1) {
    if (chunks.length >= 18) chunks.shift();
    chunks.push({ p: at.clone(), v: vel.clone(), r: new V(rnd(0, 6), rnd(0, 6), rnd(0, 6)), w: new V(rnd(-9, 9), rnd(-9, 9), rnd(-9, 9)), s: rnd(0.6, 1.3) * k, t: 0 });
  }
  function updateChunks(dt) {
    for (let i = chunks.length - 1; i >= 0; i--) {
      const c = chunks[i]; c.t += dt; c.v.y -= 20 * dt; c.p.addScaledVector(c.v, dt); c.r.addScaledVector(c.w, dt);
      if (c.p.y < 0.2) { if (!c.wet) { c.wet = true; K.fx.burst(v1.copy(c.p).setY(0.25), 8, '#cfefff', { speed: 5, up: 2, g: 14, life: 0.6, size: 0.3, floor: 0.05 }); } c.v.multiplyScalar(0.1); c.p.y -= dt * 1.5; }
      if (c.t > 3.5 || c.p.y < -2) chunks.splice(i, 1);
    }
    debris.count = chunks.length;
    chunks.forEach((c, i) => { tmpO.position.copy(c.p); tmpO.rotation.set(c.r.x, c.r.y, c.r.z); tmpO.scale.setScalar(c.s); tmpO.updateMatrix(); debris.setMatrixAt(i, tmpO.matrix); });
    debris.instanceMatrix.needsUpdate = true;
  }
  function finisher(F) {
    // the bot blasts the head on the far side of the Hydra from it, then tackles the one on its own side
    const side = F.side || 1, far = side > 0 ? 'fork' : 'patch', near = side > 0 ? 'patch' : 'fork';
    fin = { far, near, side, cut: null };
    const head = id => out => out.copy(st[id].pos);
    const ct = out => cutAt(out);
    // the shots, framed from the bot and the heads as they are on each frame
    const B2 = new V(), P2 = new V(), D2 = new V(), R2 = new V(), H2 = new V();
    const toBoss = c => { D2.copy(c.focus).sub(c.bot).setY(0).normalize(); R2.set(-D2.z, 0, D2.x); return D2; };
    const shots = {
      // behind the bot's shoulder, the whole Hydra up from its slump, the far head across the frame
      hyOpen: { fov: 46, omega: 2.5, pose: (c, out) => { toBoss(c); out.pos.copy(c.bot).addScaledVector(D2, -9).addScaledVector(R2, side * 3.5); out.pos.y = c.bot.y + 2.2; out.look.copy(st[far].pos).lerp(c.focus, 0.5); } },
      // the blast, side on to the beam from the front of the arena: the bot at one edge of the frame, the far head at the
      // other, the beam a line across between them (seen along its length it was a white-out). It drifts in on the head
      hyBlast: { fov: 40, omega: 3, pose: (c, out) => {
        H2.copy(DEF[far].rest);
        D2.copy(H2).sub(c.bot).setY(0).normalize(); R2.set(-D2.z, 0, D2.x); if (R2.x * side > 0) R2.negate();
        const k = Math.min(1, c.e * 0.5);
        out.pos.copy(c.bot).addScaledVector(D2, -15 + k * 3).addScaledVector(R2, -4); out.pos.y = c.bot.y + 1.0;
        // the look follows the head as it flies off
        P2.copy(st[far].up ? st[far].pos : st[far].fallP);
        out.look.copy(c.bot).lerp(P2, 0.72); out.look.addScaledVector(R2, -1.6); out.look.y = P2.y + 0.6; } },
      // the tackle: low from the near side, the bot driving into the head
      hyTackle: { fov: 46, omega: 4, pose: (c, out) => { P2.copy(DEF[near].rest); out.pos.set(P2.x + side * 9, P2.y - 3, P2.z + 17); out.look.copy(c.bot).lerp(st[near].pos, 0.5); } },
      // the blade: close on the bot's right side, so the blade grows out of its fist toward Root
      hyBlade: { fov: 42, pose: (c, out) => { toBoss(c); out.pos.copy(c.bot).addScaledVector(R2, 8.5).addScaledVector(D2, -1.6 + c.e * 0.6); out.pos.y = c.bot.y + 0.4; out.look.copy(c.bot).addScaledVector(D2, 2.4).addScaledVector(R2, 0.8); out.look.y += 1.4; } },
      // the wind-up: over the bot's left shoulder, Root coiling in the background and the blade drawn back past the bot
      hyLunge: { fov: 46, omega: 2.5, pose: (c, out) => {
        toBoss(c); H2.copy(st.root.pos);
        const pick = sg => { out.pos.copy(c.bot).addScaledVector(D2, -3).addScaledVector(R2, sg * 10.5); out.pos.y = c.bot.y + 0.2; out.look.copy(c.bot).lerp(H2, 0.4); out.look.y += 0.6; };
        pick(1); B2.copy(out.look).sub(out.pos); P2.set(-B2.z, 0, B2.x);   // the screen's right
        if (P2.dot(H2.clone().sub(out.pos)) > 0) pick(-1);
        out.pos.addScaledVector(D2, c.e * 0.5); } },
      // the cut, side on to the neck: the cut's plane is edge on from here, so the cut-in's slash and the glowing cut lie
      // along the same slanted line; the bot crosses the frame through it
      hyCut: { fov: 42, omega: 5, pose: (c, out) => { ct(P2); out.look.copy(P2); out.look.y -= 0.8; out.look.z -= 1.2; out.pos.set(P2.x - side * 19, P2.y - 0.2, P2.z + 3); } },
      // the bot landed behind the Hydra: low in front of it, the Hydra's back over its shoulder
      hyBehind: { fov: 44, omega: 3, pose: (c, out) => { out.pos.set(c.bot.x + side * 2.5, Math.max(1.2, c.bot.y + 0.4), c.bot.z - 8.5 + c.e * 0.4); out.look.set(c.bot.x * 0.6, c.bot.y + 2.6, c.bot.z + 6); } },
      // the cut neck: still for a beat with the cut glowing, then the upper part slides forward off the slant and falls.
      // Side on, where the cut is a slanted line and the slide crosses the frame toward the front; a slow push in
      hySlide: { fov: 50, omega: 2, pose: (c, out) => {
        ct(P2); H2.copy(heads.root.g.position);
        out.look.copy(P2).lerp(H2, 0.42); out.look.y -= Math.min(4, c.e * 1.1);
        // from the side away from the bot (it stands across the pit, in the frame behind the neck), inside the racks round
        // the pit (from x 18 out)
        out.pos.set(P2.x - side * (17 - Math.min(2, c.e * 0.5)), P2.y + 2.2, out.look.z + 2); } },
      // the blast: wide and low in front, the bot small behind the hull
      hyBoom: { fov: 54, omega: 1.5, pose: (c, out) => { out.look.set(0, 5, -9); out.pos.set(side * -7 + c.e * side * 1.2, 2.6 + c.e * 0.3, 30 - c.e * 0.8); } },
    };
    const away = new V(side * 5.5, 2.4, -26);
    fin.away = away;
    // the timeline (scene seconds; slow motion, freezes and the cut-in stretch the real time to about 14 s)
    return {
      len: 12.1, shots,
      beats: [
        { at: 0, name: 'start', cam: 'hyOpen', music: 'cue', bot: { move: 'blast', to: head(far), len: 1.15, beam: { w: 0.3, k: 0.3, ring: false } } },
        // the beam lands: the head glows and jolts back, then breaks off at the top of its neck and flies, all in slow motion
        { at: 0.72, name: 'blastHit', cam: 'hyBlast', slow: [0.32, 1.25], stop: 60, shake: 0.35, flash: 0.08, sfx: 'finBlast' },
        { at: 0.86, name: 'blastBreak', shake: 0.45, sfx: 'sever' },
        { at: 1.95, name: 'tackleGo', cam: 'hyTackle', bot: { move: 'tackle', to: head(near), len: 0.72 } },
        { at: 2.46, name: 'tackleHit', stop: 110, shake: 0.7, sfx: 'finTackle' },
        { at: 3.15, name: 'reset', bot: { move: 'dash', to: out => out.copy(st.root.pos).add(v1.set(side * 2.5, -3.6, 11)), stand: 0, len: 0.5 } },
        { at: 3.7, name: 'blade', cam: 'hyBlade', bot: { move: 'blade', to: head('root'), len: 1.0 } },
        // the wind-up: Root coils to strike while the bot draws the blade back over its right shoulder and sinks into it
        { at: 4.65, name: 'lunge', cam: 'hyLunge', slow: [0.55, 0.9], sfx: ['lunge', 'roar'], bot: { move: 'ready', to: head('root'), len: 0.85 } },
        // the bot flies past the neck on its own side (the neck between it and the camera), the blade sweeping through it
        { at: 5.5, name: 'slash', cam: 'hyCut', slow: [0.5, 0.45], bot: { move: 'slash', to: out => cutAt(out).add(v1.set(side * 3.2, -0.8, 0)), end: away, side, len: 0.75 } },
        // the blade passes the neck at 0.4 of the slash: a freeze with the cut-in, then a held beat in slow motion
        { at: 5.8, name: 'cutHit', sfx: 'slashCut', shake: 0.35, slow: [0.14, 0.95], cutin: { ms: 420, color: '#bff6ff', line: () => (fin && fin.cut && necks.root.cutP ? { p: necks.root.cutP, n: fin.cut.n } : null) } },
        // it lands off the Hydra's flank, where the shot of the falling neck can still see it
        { at: 6.3, name: 'behind', cam: 'hyBehind', bot: { move: 'land', to: out => out.set(side * 13, 1.3 + 2.3, -15), len: 0.5 } },
        { at: 7.0, name: 'turn', bot: { move: 'turn', len: 0.7 } },
        { at: 7.4, name: 'slide', cam: 'hySlide' },
        // the boom waits for the upper neck to hit the water (still 0.55 s, the slide 1.35 s, the fall about 1 s)
        { at: 10.6, name: 'boom', cam: 'hyBoom', kill: true, shake: 0.5 },
      ],
    };
  }
  const beamDir = new V();
  function finBeat(b, t, quiet) {
    if (!fin) return;
    const F2 = st[fin.far], N = st[fin.near], R = st.root;
    if (b === 'start') { roarT = t; for (const id in st) { const h = st[id]; if (!h.up) { h.up = true; h.grow = 0.4; h.down = 0; heads[id].g.visible = true; } } }
    if (b === 'blastHit' && F2.up) {
      // the beam lands on the skull: it jolts back along the beam, flares and glows hot, sparks spray out the far side
      ctx.bot.at(v1); beamDir.copy(F2.pos).sub(v1).normalize(); fin.beamDir = beamDir.clone();
      F2.blastT = t; F2.kbV += 3.5; F2.flash = 1;
      K.fx.burst(F2.pos, 50, '#bff6ff', { speed: 13, g: 5, life: 0.6, size: 0.28, dir: beamDir, dirK: 1.1 });
      K.fx.burst(F2.pos, 24, HC[fin.far], { speed: 9, g: 6, life: 0.8, size: 0.3, dir: beamDir, dirK: 0.8 });
      K.fx.light(F2.pos, '#9feaff', 26, 5);
    }
    if (b === 'blastBreak' || (quiet && b === 'start')) {
      if (F2.up) {
        const bd = fin.beamDir || v2.set(-fin.side, 0.2, -0.4).normalize();
        sever(fin.far, t, true);
        F2.fallV.copy(bd).multiplyScalar(6).add(v4.set(DEF[fin.far].dir * 7, 9.5, -2)); F2.fallSpin.set(rnd(1.5, 2.5) * -fin.side, rnd(-1, 1), rnd(2, 3) * fin.side);
        // the neck parts under the skull: armour chunks, a spray of its own colour and a few white-hot sparks
        const nk = v3.set(0, -0.1, -1.6).applyMatrix4(heads[fin.far].g.matrixWorld);
        for (let i = 0; i < 7; i++) chunk(nk, v4.copy(bd).multiplyScalar(rnd(4, 9)).add(v1.set(rnd(-3, 3), rnd(3, 8), rnd(-3, 3))), 0.8);
        K.fx.burst(nk, 60, HC[fin.far], { speed: 10, g: 9, life: 1.0, size: 0.32, dir: bd, dirK: 0.6 });
        K.fx.burst(nk, 26, '#fff2d8', { speed: 14, g: 7, life: 0.5, size: 0.22 });
        K.fx.light(nk, HC[fin.far], 30, 4);
      }
    }
    if (b === 'tackleHit' || (quiet && b === 'start')) {
      // limp: the head drops down its neck into the water, jaws slack, eyes out (a small knock: a big one on the spring
      // threw the head 11 units back and bounced it on top of the drop)
      N.limpFin = { t0: t, from: N.pos.clone() }; N.kbV += 2; N.flash = 1; endAct(N, null, t);
    }
    if (b === 'lunge') {
      // Root coils through the wind-up and strikes at Art's bot; it's held mid-lunge when the slash lands
      endAct(R, null, t); ctx.bot.at(v1);
      R.act = 'bite'; R.actT = t; R.actLen = 0.75; R.strikeT = t + 0.62; R.fired = false; R.biteFix = R.pos.clone().lerp(v1, 0.5); R.lungeHit = false;
    }
    if (b === 'slash' || (quiet && !fin.cut)) {
      // the cut: the neck parts at its middle on a slant; the head holds where it was
      R.act = 'finHold'; R.holdP = R.pos.clone(); R.holdQ = heads.root.g.quaternion.clone(); R.flash = 1;
      // the cut's plane leans toward the front of the arena (against the way the bot flies through), so from the side it
      // is a slanted line across the neck and the part above slides forward and down it, toward Art's side
      const f = v1.copy(fin.away).sub(ctx.bot.at(v2)).setY(0).normalize();
      fin.flyDir = f.clone();
      const n = new V(0, 1.2, 0).addScaledVector(f, -1.38).normalize();
      const d = new V(0, -1, 0).addScaledVector(n, n.y).normalize();
      fin.cut = { u: CUT_U, t0: t, slideT: -1, off: new V(), v: new V(), spin: new V(), rot: new V(), n, d, tip: new V().crossVectors(n, d).normalize(), splashed: false, hit: false };
    }
    if (b === 'cutHit' && fin.cut) fin.cut.hit = t;
    if (b === 'slide' || quiet) {
      if (fin.cut && fin.cut.slideT < 0) {
        fin.cut.slideT = t;
      }
    }
  }

  // ---------- frame ----------
  let lastT = 0;
  function update(t, dt, S) {
    finishing = !!S.finishing;
    if (S.dead && !dead) { dead = true; deadT = 0; }
    if (!S.dead && dead && !S.lost) { dead = false; deadT = 0; reset(true); }
    if (dead) deadT += dt;
    neckOpen = !!S.neck;
    const kb = S.kb, rec = S.recoil;
    // the body: breathing, lifting for the slam, sinking when it dies
    const breathe = Math.sin(t * 1.3) * 0.18;
    let lift = 0;
    if (slam) {
      const u = (t - slam.t0) / slam.len;
      // rise over the first 40% (anticipation), crash at 48%, the wave rolls the rest of the way
      lift = slam.variant === 'lunge' ? ease(Math.min(1, u * 2)) * 1.2 + Math.sin(t * 40) * 0.06 * u : u < 0.4 ? ease(u / 0.4) * 5 + Math.sin(t * 40) * 0.1 * u : u < 0.48 ? 5 * (1 - easeIn((u - 0.4) / 0.08)) : 0;
      if (slam.variant !== 'lunge' && u >= 0.48 && !slam.slammed) {
        slam.slammed = true; bodyShake = 1;
        ctx.juice.shake(0.7); ctx.juice.stop(90); ctx.sfx('slam');
        K.fx.burst(v1.copy(BODY).setY(0.5), 140, '#cfefff', { speed: 14, g: 16, life: 1.2, size: 0.45, up: 2.5, spread: 6, floor: 0.05 });
        K.fx.light(v1.copy(BODY).setY(3), '#9fe8ff', 60, 3);
        wave = { t0: t, len: Math.max(0.3, slam.len * 0.52), r0: 7 };
      }
      if (slam.variant !== 'lunge' && u < 0.4 && Math.random() < dt * 30) K.fx.spark(v1.copy(BODY).add(v2.set(rnd(-7, 7), rnd(0, 3) + lift, rnd(-3, 5))), v3.set(0, -2, 0), C('#9fe8ff', 0.8), { size: 0.22, life: 0.8, g: 14 });
      if (slam.mark) slam.mark.set(clamp(u, 0, 1));
    }
    bodyLift += (lift - bodyLift) * Math.min(1, dt * 14);
    bodyShake = Math.max(0, bodyShake - dt * 2.5);
    const sink = dead ? easeIn(clamp((deadT - 2.6) / 3, 0, 1)) * 9 : finishing ? 0.8 : 0;
    body.position.set(BODY.x + Math.sin(t * 40) * bodyShake * 0.25, BODY.y + breathe + bodyLift - sink - (finishing ? Math.sin(t * 2) * 0.2 : 0), BODY.z - rec * 0.6 - kb * 1.6);
    body.rotation.set(-bodyLift * 0.06 + (finishing ? 0.12 + 0.05 * Math.max(0, 1 - (t - stagT) / 0.6) : 0) + (dead ? clamp(deadT - 1.5, 0, 3) * 0.08 : 0), Math.sin(t * 0.3) * 0.03, dead ? Math.sin(deadT * 7) * 0.03 * clamp(3 - deadT, 0, 1) : 0);
    body.updateMatrixWorld();

    // the wave rolling at Art: a ring of spray running over the water
    if (!wave) waveMesh.visible = false;
    if (wave) {
      const u = clamp((t - wave.t0) / wave.len, 0, 1);
      const R = wave.r0 + (art.distanceTo(v1.copy(BODY).setY(art.y)) - wave.r0 - 1.5) * u;
      const n = Math.round(dt * 260);
      for (let i = 0; i < n; i++) {
        const a = Math.PI / 2 + rnd(-0.75, 0.75);
        v1.set(BODY.x + Math.cos(a) * R, 0.2, BODY.z + Math.sin(a) * R);
        K.fx.spark(v1, v2.set(rnd(-1, 1), rnd(4, 8), rnd(1, 3)), C(u > 0.7 ? '#ffd0d0' : '#bfefff', 0.9), { size: 0.4, end: 0.1, life: 0.5, g: 16, floor: 0.05 });
      }
      waveMesh.visible = true; waveMesh.position.set(BODY.x, 0, BODY.z); waveMesh.scale.set(R, 2.6 * (1 - u * 0.25) + Math.sin(t * 7) * 0.1, R);
      waveMat.uniforms.uT.value = t; waveMat.uniforms.uA.value = Math.min(1, u * 6); waveMat.uniforms.uHot.value = smooth((u - 0.6) / 0.4) * 0.5;
      ctx.lightPool(0, v2.set(0, 0, BODY.z + R), '#9fe8ff', 1.2);
    }

    // the kernel and the chest
    chestOpen += ((neckOpen || finishing || dead ? 1 : 0) - chestOpen) * Math.min(1, dt * 4);
    for (const c of chest) { c.m.position.x = c.sd * (0.95 + chestOpen * 1.5); c.m.rotation.y = c.sd * (0.25 + chestOpen * 0.7); }
    const deathGlow = dead ? clamp(deadT / 2.6, 0, 1) : 0;
    bigFlash = Math.max(0, bigFlash - dt * 5);
    const cK = (neckOpen ? 2.4 + Math.sin(t * 14) * 0.4 : 1) + bigFlash + (finishing ? 1.4 + Math.sin(t * 9) * 0.6 : 0) + deathGlow * 3;
    coreMat.color.copy(C(neckOpen || finishing ? '#ffffff' : '#bfffe0', 1.4 * cK));
    coreGem.rotation.set(t * 0.7, t * 1.1, 0);
    coreHalo.scale.setScalar(0.8 + chestOpen * 0.5 + (finishing ? 0.3 + Math.sin(t * 9) * 0.1 : 0) + deathGlow);
    coreShell.uniforms.uT.value = t; coreShell.uniforms.uC.value.copy(ctx.pal.a).multiplyScalar(1 + chestOpen + deathGlow * 2);
    // seams follow the phase colour; the hull cracks open with light as it dies
    const heat = dead ? smooth((deadT - 0.6) / 2.2) * (deadT < 6 ? 1 : 0) : finishing ? 0.25 + Math.sin(t * 6) * 0.08 : 0;
    for (const m of [hullMat, boneMat]) { m.userData.u.uSeam.value.copy(ctx.pal.a).multiplyScalar(m === hullMat ? 1.2 : 0.6); m.userData.u.uRim.value.copy(ctx.pal.a).multiplyScalar(0.3); m.userData.u.uFlash.value = bigFlash * 0.5; m.userData.u.uHeat.value = heat; }
    // the stagger: the hull spits sparks from its seams
    if (finishing && Math.random() < dt * 14) { v1.copy(BODY).add(v2.set(rnd(-6, 6), rnd(0.5, 3.5), rnd(-2, 5))); K.fx.spark(v1, v2.set(rnd(-2, 2), rnd(2, 5), rnd(-1, 2)), C(Math.random() < 0.5 ? '#ffd28a' : '#cfefff', 1.4), { size: 0.22, life: 0.6, g: 12 }); }
    if (dead && deadT > 2.6 && !body.userData.boom) {
      body.userData.boom = true;
      core.getWorldPosition(v1);
      K.fx.burst(v1, 220, '#ffffff', { speed: 26, g: 8, life: 1.4, size: 0.5 });
      K.fx.burst(v1, 120, ctx.pal.a, { speed: 16, g: 6, life: 1.8, size: 0.6 });
      K.fx.shock(v1, C('#ffffff'), 1, 30, 1.1, { flat: false, face: ctx.camPos });
      K.fx.shock(v2.copy(v1).setY(0.1), fin ? C('#bfefff') : ctx.pal.a, 2, fin ? 26 : 40, fin ? 1.0 : 1.4);
      K.fx.light(v1, '#ffffff', 80, 1.8, 60);
      ctx.juice.shake(1); ctx.juice.stop(120); ctx.juice.flash(0.6);
      ctx.shed(v1, 40, C('#ffffff'), 2.2, 1);
      ctx.sfx('boom');
    }
    if (dead && deadT > 2.6 && deadT < 5.5 && Math.random() < dt * 20) { v1.copy(BODY).add(v2.set(rnd(-6, 6), 0.2, rnd(-3, 5))); K.fx.burst(v1, 6, '#cfefff', { speed: 5, up: 2, g: 12, life: 0.8, size: 0.35, floor: 0.05 }); }

    updateChunks(dt);
    // the tail
    for (let i = 0; i < TAILN; i++) {
      const u = i / (TAILN - 1), a = -0.4 + u * 2.6 + Math.sin(t * 0.9 + u * 3) * 0.12;
      v1.set(9 + Math.cos(a) * 5.2 * (1 - u * 0.25), Math.sin(a) * 4.5 - 0.6 - sink * 0.5, -15 + u * 3 + Math.sin(t * 0.7 + u * 4) * 0.5);
      v2.set(9 + Math.cos(a + 0.1) * 5.2 * (1 - u * 0.25), Math.sin(a + 0.1) * 4.5 - 0.6, -15 + u * 3).sub(v1).normalize();
      q1.setFromUnitVectors(UP, v2);
      const r = 1.3 * (1 - u * 0.75);
      m4.compose(v1, q1, sc.set(r, r * 1.05, r)); tail.setMatrixAt(i, m4);
      v3.set(0, 0, -1).applyQuaternion(q1);
      v4.copy(v1).addScaledVector(v3, r * 0.85);
      tmpO.position.copy(v4); tmpO.quaternion.copy(q1); tmpO.rotateX(-1.4); tmpO.scale.setScalar(r * 0.9); tmpO.updateMatrix();
      tailSp.setMatrixAt(i, tmpO.matrix);
    }
    tail.instanceMatrix.needsUpdate = tailSp.instanceMatrix.needsUpdate = true;

    // the heads
    const roar = clamp(1 - (t - roarT) / 1.8, 0, 1) * (t - roarT < 1.8 ? 1 : 0);
    const roarIn = roar > 0 ? Math.sin(clamp((t - roarT) / 1.8, 0, 1) * Math.PI) : 0;
    let li = 0;
    ctx.artAim(aim);
    // the volley: each bolt bends out to its side and either streaks past Art's bot or closes on it
    for (let i = bolts.length - 1; i >= 0; i--) {
      const b = bolts[i], u = (t - b.t0) / b.len;
      if (u < 0) continue;
      v2.copy(aim).sub(b.from); v2.y = 0; v2.normalize(); v4.set(-v2.z, 0, v2.x);   // toward Art, and across
      // the end: on Art's bot, or past it on its own side and behind it
      if (b.hit) v3.copy(aim); else v3.copy(aim).addScaledVector(v4, b.side * 2.2).addScaledVector(v2, 7).setY(aim.y + b.up);
      const e = Math.min(1, u), bend = Math.sin(e * Math.PI) * (b.hit ? 2.2 : 3.2) * Math.sign(b.side);
      vS.copy(b.from).lerp(v3, e).addScaledVector(v4, bend); vS.y += Math.sin(e * Math.PI) * 1.6;
      if (u < 1) {
        K.fx.spark(vS, v1.set(0, 0, 0), C('#e8fdff', 2), { size: 0.85, end: 0.5, life: 0.05, drag: 0 });
        K.fx.spark(vS, v1.set(rnd(-0.5, 0.5), rnd(-0.5, 0.5), rnd(-0.5, 0.5)), HC.root, { size: 0.45, end: 0, life: 0.28, drag: 3 });
      } else {
        if (b.hit) { K.fx.burst(vS, 26, '#ff8a8a', { speed: 10, g: 6, life: 0.45, size: 0.28 }); if (i === 0) K.fx.light(vS, '#ff4d5e', 40, 5); }
        else K.fx.burst(vS, 10, '#bfefff', { speed: 5, g: 3, life: 0.35, size: 0.22 });
        bolts.splice(i, 1);
      }
    }
    // the floor marks stay under Art's bot as it drifts
    for (const mk of [st.root.mark, slam && slam.mark]) if (mk) { mk.at.x += (aim.x - mk.at.x) * Math.min(1, dt * 6); mk.at.z += (aim.z - mk.at.z) * Math.min(1, dt * 6); }
    for (const id of Object.keys(DEF)) {
      const D = DEF[id], s = st[id], H = heads[id];
      s.flash = Math.max(0, s.flash - dt * 4);
      s.kbV += (-s.kb * 60 - s.kbV * 9) * dt; s.kb = clamp(s.kb + s.kbV * dt, -0.4, 2.5);
      if (s.up) s.grow = Math.min(1, s.grow + dt * 1.5);
      const growE = ease(s.grow);
      // idle: sway, bob and a slow look around, all different per head
      const ph = D.dir * 1.7 + (id === 'root' ? 0.6 : 0);
      v1.copy(D.rest).add(v2.set(Math.sin(t * 0.9 + ph) * 0.9, Math.sin(t * 1.4 + ph) * 0.55, Math.sin(t * 0.7 + ph) * 0.6));
      let jaw = 0.12 + Math.max(0, Math.sin(t * 0.8 + ph * 3)) * 0.18;
      let eyeK = 1, mouthK = 0.35, look = v3.copy(art).setY(art.y + 1);
      const ldx = Math.sin(t * 0.37 + ph) * 3;
      look.x += ldx;
      // focus: 0 lets the head look around, 1 locks its mouth on what it attacks (fTo)
      let focus = 0, fTo = aim;
      // actions
      const at = t - s.actT;
      if (s.act === 'bite') {
        // where the head has to be for its jaws to close on Art's bot: the mouth's reach back toward the head's rest
        const bAt = s.biteFix || aim;
        biteP.copy(D.rest).sub(bAt).normalize().multiplyScalar(s.biteFix ? 2.4 : 3.6).add(bAt);
        if (s.strikeT < 0 || t < s.strikeT) {   // coil back: up and away, jaws wide, trembling, eyes on Art's bot
          const u = clamp(at / s.actLen, 0, 1), e = ease(u);
          v1.add(v2.set(D.dir * -0.8 * e, 2.0 * e, -3.2 * e)).add(v4.set(Math.sin(t * 50) * 0.06 * u, Math.sin(t * 43) * 0.06 * u, 0));
          jaw = 0.15 + 0.9 * e; eyeK = 1 + 2 * e; mouthK = 0.4 + e; focus = e;
          if (at > s.actLen + 0.6 && s.strikeT < 0) { s.act = null; s.lunge = false; }   // called off
        } else {
          const u = t - s.strikeT;
          focus = 1;
          if (u < 0.16) {   // the lunge
            const e = easeIn(u / 0.16);
            v2.copy(D.rest).add(v4.set(D.dir * -0.8, 2.0, -3.2));
            v1.copy(v2).lerp(biteP, e);
            if (s.up) for (let k = 0; k < 4; k++) K.fx.spark(v2.copy(s.pos).add(vS.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1))), vS.set(0, 0, 0), HC.fork, { size: 0.5, end: 0, life: 0.25, drag: 0 });
            jaw = 1.05 * (1 - smooth((u - 0.1) / 0.06)); eyeK = 3; mouthK = 1.4;
          } else if (u < 0.3) { v1.copy(biteP); jaw = 0; eyeK = 2.5;
            if (!s.fired && fin && id === 'root') s.fired = true;   // Root's lunge in the finisher is caught by the blade, its jaws close on nothing
            if (!s.fired) { s.fired = true; mouthWorld(id, v2); K.fx.burst(v2, 30, '#ffffff', { speed: 9, g: 6, life: 0.4, size: 0.25 }); K.fx.shock(v2, HC[id], 0.4, 4, 0.35, { flat: false, face: ctx.camPos });
              if (s.lungeHit) { ctx.artAim(v3); K.fx.burst(v3, 50, '#ff8a8a', { speed: 13, g: 8, life: 0.6, size: 0.32 }); K.fx.light(v3, '#ff4d5e', 50, 5); s.lungeHit = false; }
              if (s.biteFix) ctx.sfx('snap'); }
          } else if (u < 1.0) { const e = smooth((u - 0.3) / 0.7); v1.lerp(biteP, 1 - e); jaw = 0.1 + 0.2 * e; focus = 1 - e; }
          else { s.act = null; s.biteFix = null; s.strikeT = -1; }
        }
      } else if (s.act === 'breath') {
        const u = clamp(at / s.actLen, 0, 1), e = ease(Math.min(1, u * 1.4));
        v1.add(v2.set(0, 3.2 * e, -2.8 * e)).add(v4.set(Math.sin(t * 47) * 0.05 * u, 0, 0));
        // rears up with its chin raised, then brings the jaws down onto Art's bot as the orb fills
        focus = 1; fTo = face2.copy(aim); fTo.y += 5 * (1 - smooth(u * 2.2)) * e;
        jaw = 0.2 + 0.85 * smooth(u * 1.2); eyeK = 1 + 3 * u; mouthK = 0.6 + 2.5 * u;
        if (s.orb) s.orb.grow(0.3 + u * 0.75);
        if (s.mark) s.mark.set(u);
        if (Math.random() < dt * (20 + u * 60)) { mouthWorld(id, v2); K.fx.suck(v2, 3.5, 2, HC.root, 0.45, 0.25); }
        if (at > s.actLen + 0.8) endAct(s, null, t);
      } else if (s.act === 'fire') {
        const u = clamp(at / 0.75, 0, 1);
        v1.add(v2.set(0, 2.2 * (1 - u), 1.8 * Math.sin(u * Math.PI) - 1.5 * (1 - u)));
        // keeps its mouth on what it fires at while the beam lasts
        focus = 1 - smooth((u - 0.7) / 0.3); fTo = s.fireAt === 'shield' ? ctx.shieldAt(face2) : aim;
        jaw = 1.1 - 0.9 * smooth(u); eyeK = 3 - 2 * u; mouthK = 3 - 2.4 * u;
        if (u >= 1) s.act = null;
      } else if (s.act === 'reel') {
        const u = clamp(at / 0.9, 0, 1);
        v1.add(v2.set(Math.sin(u * 12) * 0.6 * (1 - u), 1.5 * Math.sin(u * Math.PI), -2.5 * Math.sin(u * Math.PI)));
        jaw = 0.5 * (1 - u); if (u >= 1) s.act = null;
      } else if (s.act === 'mend') {
        const u = clamp(at / s.actLen, 0, 1), e = ease(u);
        v1.add(v2.set(0, 1.8 * e, -1.2 * e));
        // turns to the heads it is about to mend
        if (mendMid(face2)) { focus = e; fTo = face2; }
        jaw = 0.2 + 0.4 * e; eyeK = 1 + 1.5 * e; mouthK = 0.5 + 1.5 * e;
        if (s.orb) s.orb.grow(0.3 + e * 0.5);
        if (Math.random() < dt * 40) { mouthWorld(id, v2); K.fx.suck(v2, 3, 1, '#ffe08a', 0.5, 0.22); }
        if (at > s.actLen + 0.8) endAct(s, null, t);
      } else if (s.act === 'mendGo') {
        const u = clamp(at / 0.6, 0, 1);
        v1.add(v2.set(0, 1.8 * (1 - u), -1.2 * (1 - u) + Math.sin(u * Math.PI) * 1.2)); jaw = 0.6 * (1 - u);
        // holds its gaze on them while the threads run, then looks back at Art
        if (mendMid(face2)) { focus = 1 - smooth((u - 0.6) / 0.4); fTo = face2; }
        if (u >= 1) s.act = null;
      }
      if (focus > 0) look.lerp(aimLook(id, fTo, v4), focus);
      // the roar at a phase change: every head rears back with its jaws open
      if (roarIn > 0 && s.up && (!s.act || s.act === 'reel')) {
        v1.add(v2.set(D.dir * 1.2 * roarIn, 2.6 * roarIn, -2 * roarIn)).add(v4.set(Math.sin(t * 38 + ph) * 0.12 * roarIn, Math.sin(t * 33) * 0.1 * roarIn, 0));
        look.y += 14 * roarIn; jaw = Math.max(jaw, 1.1 * roarIn); eyeK = Math.max(eyeK, 1 + 2.5 * roarIn); mouthK = Math.max(mouthK, 1.5 * roarIn);
        if (Math.random() < dt * 30 * roarIn) { mouthWorld(id, v2); K.fx.spark(v2, v4.set(rnd(-2, 2), rnd(3, 7), rnd(2, 5)), HC[id], { size: 0.3, life: 0.6, g: 4 }); }
      }
      // the stagger and the finish: each head reels from the last blow, then slumps low at its own height, swaying
      // weakly, jaws hanging, eyes guttering (29 Nov 2026)
      if (finishing && s.up) {
        const sk = clamp((t - stagT) / 0.5, 0, 1), reel = t - stagT < 0.9 ? Math.sin(clamp((t - stagT) / 0.9, 0, 1) * Math.PI) : 0;
        const slump = { fork: 3.4, root: 4.2, patch: 2.6 }[id];
        v1.y -= slump * smooth(sk) - reel * 2.5; v1.z += 1.4 * smooth(sk) - reel * 2; v1.x += D.dir * (0.8 * smooth(sk) + Math.sin(t * 0.8 + ph) * 0.4);
        look.y -= 4 - reel * 8; look.x += D.dir * 3;
        jaw = 0.5 + Math.sin(t * 2.2 + ph) * 0.25 + reel * 0.5; eyeK = Math.random() < 0.08 ? 0.15 : 0.5 + Math.sin(t * 7 + ph) * 0.2;
        if (Math.random() < dt * 4) { mouthWorld(id, v2); K.fx.spark(v2, v4.set(rnd(-1, 1), rnd(-2, 0), rnd(0, 1)), HC[id], { size: 0.25, life: 0.7, g: 8 }); }
      }
      // the finisher: a limp head, and Root frozen in its lunge where the blade went through
      if (s.limpFin) {
        const u = t - s.limpFin.t0, e = clamp(u / 0.9, 0, 1);
        v1.copy(s.limpFin.from).lerp(v4.set(D.rest.x + D.dir * 3.5, 0.2, D.rest.z + 3), easeIn(e));
        if (e >= 1) v1.y -= Math.min(3, (u - 0.9) * 1.2);
        v1.y += Math.max(0, Math.sin(clamp((u - 0.9) / 0.4, 0, 1) * Math.PI)) * 0.5;
        look.copy(v1).add(v2.set(D.dir * 3, -8, 4)); jaw = 0.85; eyeK = Math.max(0, 1 - u * 3); mouthK = 0.1;
        if (e >= 1 && !s.limpSplash) { s.limpSplash = true; K.fx.burst(v2.copy(v1).setY(0.3), 90, '#cfefff', { speed: 12, up: 3, g: 16, life: 1.1, size: 0.45, spread: 2, floor: 0.05 }); K.fx.shock(v2.setY(0.08), C('#cfefff'), 1, 8, 0.8); ctx.sfx('splash'); }
      }
      if (s.act === 'finHold') { v1.copy(s.holdP); jaw = 1.05; eyeK = 3 - clamp(t - s.actT, 0, 2); mouthK = 1; look.copy(s.holdP).add(v2.set(0, -1, 6)); focus = 0; }
      // hits throw the head up and back
      v1.add(v2.set(D.dir * s.kb * 1.2, s.kb * 2.0, -s.kb * 4.5 - kb * 1.2 - rec * 0.5));
      v1.y += bodyLift * 0.8;
      // death: convulse, then go limp and fall
      if (dead && s.up && !s.limpFin && s.act !== 'finHold') {
        const drop = { fork: 0.9, patch: 1.35, root: 1.8 }[id];
        if (deadT < drop) { v1.add(v2.set(Math.sin(t * 30 + ph) * 0.5, Math.sin(t * 26) * 0.4 + deadT * 1.2, 0)); jaw = 1; eyeK = 3; }
        else {
          if (!s.limpFrom) { s.limpFrom = s.pos.clone(); s.limpV = new V(D.dir * 2, 2, 3); }
          const u = deadT - drop;
          v1.copy(s.limpFrom).addScaledVector(s.limpV, u); v1.y -= 9 * u * u;
          if (v1.y < 0.6) { v1.y = 0.6 - Math.min(4, (u - 0.3) * 2); if (!s.splashed) { s.splashed = true; K.fx.burst(v2.copy(v1).setY(0.3), 90, '#cfefff', { speed: 12, up: 3, g: 16, life: 1.1, size: 0.45, spread: 2, floor: 0.05 }); K.fx.shock(v2.setY(0.08), C('#cfefff'), 1, 8, 0.8); ctx.sfx('splash'); ctx.juice.shake(0.35); } }
          jaw = 0.8; eyeK = Math.max(0, 1 - u * 2); look.copy(v1).add(v2.set(D.dir * 2, -6, 3));
        }
      }
      if (s.up) s.pos.lerp(v1, Math.min(1, dt * (s.act === 'finHold' ? 60 : s.limpFin ? 14 : s.act === 'bite' && s.strikeT >= 0 && t - s.strikeT < 0.3 ? 30 : s.kb > 0.05 ? 18 : 7)));
      else if (!dead || s.wasCut) {
        // a cut head flies off, spins and sinks
        s.fallV.y -= 22 * dt; s.fallP.addScaledVector(s.fallV, dt); s.fallR.addScaledVector(s.fallSpin, dt);
        if (s.fallP.y < 0.4) {
          if (!s.splashed) { s.splashed = true; K.fx.burst(v2.copy(s.fallP).setY(0.3), 80, '#cfefff', { speed: 11, up: 3, g: 16, life: 1, size: 0.4, spread: 1.5, floor: 0.05 }); K.fx.shock(v2.setY(0.08), C('#cfefff'), 1, 7, 0.7); ctx.sfx('splash'); }
          s.fallP.y = 0.4; s.fallV.multiplyScalar(0.2); s.fallV.y = -1.2; s.down += dt;
        }
      }
      // the head's transform
      const Hg = H.g;
      const shownUp = s.up || (dead && !s.wasCut);
      if (shownUp) {
        Hg.position.copy(s.pos);
        tmpO.position.copy(s.pos); tmpO.lookAt(look); Hg.quaternion.slerp(tmpO.quaternion, Math.min(1, dt * 8));
        if ((s.act === 'bite' && s.strikeT >= 0 && t - s.strikeT < 0.3) || s.act === 'finHold') Hg.quaternion.copy(s.act === 'finHold' && s.holdQ ? s.holdQ : tmpO.quaternion);
        if (s.act === 'finHold' && !s.holdQ) s.holdQ = Hg.quaternion.clone();
        Hg.scale.setScalar(Math.max(0.05, growE));
        Hg.visible = true;
      } else {
        Hg.position.copy(s.fallP); Hg.rotation.set(s.fallR.x, s.fallR.y, s.fallR.z); Hg.scale.setScalar(1);
        Hg.visible = s.down < 2.5 && !(neckOpen && s.down > 2.5);
        if (s.down > 0) Hg.position.y -= s.down * 1.2;
      }
      s.jaw = s.jaw + (jaw - s.jaw) * Math.min(1, dt * 18);
      H.jaw.rotation.x = clamp(s.jaw, 0, 1.15) * 0.62;
      const ek = eyeK * (1 + s.flash);
      for (const e of H.eyes) { e.material = ek > 2.2 ? eyeHot : eyeMat; e.scale.set(1.5 * (0.8 + 0.2 * Math.min(2, ek)), 0.7 * (dead && deadT > 1.8 ? 0.2 : 1), 1); }
      mouthMat[id].color.copy(HC[id]).multiplyScalar(mouthK * (dead ? Math.max(0, 1 - deadT * 0.4) : 1));
      headMat[id].userData.u.uFlash.value = s.flash;
      // the blasted head glows hot from the beam until it breaks off and cools as it flies
      const bh = s.blastT != null ? Math.max(0, 1 - Math.max(0, t - s.blastT - 0.15) * 0.9) : 0;
      headMat[id].userData.u.uHeat.value = Math.max(heat * 0.7, bh);
      Hg.updateMatrixWorld();
      // the neck: a curve from the hull to the back of the skull
      const n = necks[id];
      const baseW = v1.copy(D.base).add(body.position).sub(BODY);
      let endW;
      if (shownUp) endW = v2.set(0, -0.1, -1.0).applyMatrix4(Hg.matrixWorld);
      else endW = v2.copy(baseW).lerp(s.pos, 0.3);
      const shown = shownUp ? Math.max(0.25, growE) : 0.3;
      const p1 = v3.copy(baseW).add(v4.set(D.dir * 3.2, D.dir ? 2.6 : 3.4, D.dir ? -0.5 : -3));
      const p2 = p2v.copy(endW).add(v4.set(0, -1.6, -4.2).applyQuaternion(Hg.quaternion).multiplyScalar(shownUp ? 1 : 0.2));
      const segU = shown / SEGS;
      // the finisher's cut through Root's neck: the part above it slides down the slant, then falls and sinks
      const C2 = id === 'root' && fin && fin.cut ? fin.cut : null;
      // where the cut goes on Root's neck, every frame, so the slash aims at the neck and not the head
      if (id === 'root') { if (!n.cutP) n.cutP = new V(); bez(baseW, p1, p2, endW, C2 ? C2.u : CUT_U, n.cutP); }
      if (C2) {
        // Gid: "make it still for a little bit, then a slow fall as it separates": still for half a second with the cut
        // glowing, then the upper part creeps down the slant, tipping, faster and faster, until it drops free and falls
        if (C2.slideT >= 0) {
          const e = t - C2.slideT - 0.55, SL = 1.35;
          if (e > 0 && !C2.grind) { C2.grind = true; ctx.sfx('neckSlide'); }
          if (e > 0 && e < SL) { C2.off.copy(C2.d).multiplyScalar(1.6 * Math.pow(e, 2.3)); C2.tilt = 0.26 * e * e; }
          else if (e >= SL) {
            if (!C2.fall) { C2.fall = true; C2.v.copy(C2.d).multiplyScalar(1.6 * 2.3 * Math.pow(SL, 1.3)); C2.tiltV = 0.52 * SL; }
            C2.v.y -= 15 * dt; C2.off.addScaledVector(C2.v, dt); C2.tiltV += 1.2 * dt; C2.tilt += C2.tiltV * dt;
          }
          if (n.cutP.y + C2.off.y < 0.4 && !C2.splashed) { C2.splashed = true; v4.copy(n.cutP).add(C2.off).setY(0.3); K.fx.burst(v4, 140, '#cfefff', { speed: 14, up: 3, g: 16, life: 1.3, size: 0.5, spread: 3, floor: 0.05 }); K.fx.shock(v4.setY(0.08), C('#cfefff'), 1, 11, 0.9); ctx.sfx('splash'); ctx.juice.shake(0.5); }
          if (C2.splashed) C2.off.y = Math.max(C2.off.y, -n.cutP.y - 6);
        }
        // it tips over the lower edge of the cut as it goes: a turn about the line across the slope
        cutQ.setFromAxisAngle(C2.tip, C2.tilt || 0);
        // the faces of the cut: the stump's stays, the other rides on the falling part; both glow hot, then cool
        const r0 = 1.7 - C2.u * 0.75, heatK = Math.max(0.35, 1 - Math.max(0, t - C2.t0 - 1.2) * 0.25);
        cutFaceM.opacity = 0.85 * heatK; cutRimM.opacity = heatK; heatM.opacity = 0.32 * heatK;
        // the blade going through (the slash passes the neck about 0.3 s after it starts): molten metal sprays out
        // the side the blade leaves by, sparks along the cut, and its light on the armour round it
        const pass = C2.hit ? t - C2.hit : -1;
        if (pass >= 0 && pass < 0.45) {
          const k = 1 - pass / 0.45, fd = fin.flyDir || UP;
          for (let j = Math.round(dt * 260 * k) + (pass < 0.02 ? 30 : 0); j > 0; j--) {
            fxP.copy(n.cutP).add(fxV.set(rnd(-1, 1), rnd(-0.2, 0.2), rnd(-1, 1)).multiplyScalar(r0));
            fxV.copy(fd).multiplyScalar(rnd(4, 13)).add(v4.set(rnd(-3, 3), rnd(-1, 4), rnd(-3, 3)));
            K.fx.spark(fxP, fxV, C(Math.random() < 0.35 ? '#fff6e0' : Math.random() < 0.6 ? '#ffb050' : '#ff6a20', 1.8), { size: rnd(0.14, 0.34), end: 0.02, life: rnd(0.5, 1.1), g: 14, drag: 0.6, floor: 0.1 });
          }
          K.fx.light(n.cutP, pass < 0.12 ? '#fff0d8' : '#ff9a50', 34 * k + 10, 2.5, 16);
        }
        for (let k = 0; k < 2; k++) {
          const g2 = cutFaces[k]; g2.visible = !!C2.hit && t >= C2.hit;   // once the blade is through
          g2.position.copy(n.cutP); g2.quaternion.setFromUnitVectors(ZF, C2.n);
          g2.scale.set(r0 * 1.12, r0 * 1.4, 1);
          if (k === 1) { g2.position.add(C2.off); g2.quaternion.premultiply(cutQ); g2.position.addScaledVector(v4.copy(C2.n).applyQuaternion(cutQ), 0.04); }
          else g2.position.addScaledVector(C2.n, -0.04);
        }
        // the hot faces of the cut
        // (own temporaries: v3 holds the neck curve's control point p1 here, and writing a spark's velocity into it threw
        // the base of Root's neck to a random point on every frame a spark spawned, the "seizure" in Gid's 30 Nov review)
        for (let k = C2.hit && Math.random() < dt * 70 ? 2 : 0; k > 0; k--) { fxP.copy(n.cutP).add(fxV.set(rnd(-1.2, 1.2), rnd(-0.3, 0.3), rnd(-1.2, 1.2))); K.fx.spark(fxP, fxV.set(rnd(-1.5, 1.5), rnd(-0.5, 1.5), rnd(-1.5, 1.5)), C('#fff2d8', 2.2), { size: 0.34, end: 0.03, life: 0.6, g: 10 }); }
                if (C2.slideT >= 0 && Math.random() < dt * 30) { fxP.copy(n.cutP).add(C2.off); K.fx.spark(fxP, fxV.set(rnd(-1, 1), rnd(-2, 0.5), rnd(-1, 1)), C('#ffd0a0', 1.4), { size: 0.24, end: 0.03, life: 0.45, g: 12 }); }
      }
      for (let i = 0; i < SEGS; i++) {
        const u = (i + 0.5) * segU;
        bez(baseW, p1, p2, endW, shownUp ? u : u / shown * 0.3, v4);
        v4.x += Math.sin(t * 1.6 + i * 0.5 + ph) * 0.18 * Math.sin(u * Math.PI);
        const cutPart = C2 && u > C2.u;
        if (cutPart) v4.sub(n.cutP).applyQuaternion(cutQ).add(n.cutP).add(C2.off);
        bez(baseW, p1, p2, endW, Math.min(1, (shownUp ? u : u / shown * 0.3) + 0.02), sc);
        if (cutPart) sc.sub(n.cutP).applyQuaternion(cutQ).add(n.cutP).add(C2.off);
        sc.sub(v4).normalize();
        // each vertebra turned from the one below it (parallel transport), not from straight up: from straight up, a
        // neck hanging down (a limp head, the cut part falling) flipped its vertebrae and spikes half a turn between frames
        if (i === 0) q1.setFromUnitVectors(UP, sc); else { qT.setFromUnitVectors(tPrev, sc); q1.premultiply(qT); }
        tPrev.copy(sc);
        const r = (1.7 - u * 0.75) * (shownUp ? 1 : 1 - i / SEGS * 0.2);
        m4.compose(v4, q1, tmpO.scale.set(r, r * 1.1, r)); n.v.setMatrixAt(i, m4);
        m4.compose(v4, q1, tmpO.scale.set(r * 1.04, 0.09, r * 1.04)); n.ring.setMatrixAt(i, m4);
        // the spike on the back of each vertebra, tilted back along the neck
        tmpO.position.copy(v4); tmpO.quaternion.copy(q1); tmpO.translateZ(-r * 0.85); tmpO.rotateX(-1.25); tmpO.scale.setScalar(r * 0.7); tmpO.updateMatrix();
        n.sp.setMatrixAt(i, tmpO.matrix);
      }
      n.v.count = n.sp.count = n.ring.count = SEGS;
      // the head goes with the cut-off part of its neck
      if (C2 && (C2.off.lengthSq() > 0 || C2.tilt)) { Hg.position.sub(n.cutP).applyQuaternion(cutQ).add(n.cutP).add(C2.off); Hg.quaternion.premultiply(cutQ); Hg.updateMatrixWorld(); }
      n.v.instanceMatrix.needsUpdate = n.sp.instanceMatrix.needsUpdate = n.ring.instanceMatrix.needsUpdate = true;
      ringMat[id].color.copy(HC[id]).multiplyScalar((s.up ? 1.3 : 0.5) + s.flash * 1.5 + (s.act === 'breath' ? 1 : 0));
      // a cut stump spits sparks
      if (!shownUp && Math.random() < dt * 18) { K.fx.spark(endW, v4.set(rnd(-3, 3), rnd(2, 6), rnd(0, 3)), HC[id], { size: 0.28, life: 0.6, g: 10 }); }
      // the head's light on the water
      ctx.lightPool(1 + li++, s.up ? s.pos : endW, HC[id], (s.up ? 0.7 : 0.25) * (1 + s.flash + (s.act === 'breath' ? 1.5 : 0)));
    }
    lastT = t;
  }

  function reset(soft) {
    for (const id in st) {
      const s = st[id];
      endAct(s, null, 0);
      Object.assign(s, { up: true, grow: 1, kb: 0, kbV: 0, flash: 0, down: 0, splashed: false, limpFrom: null });
      s.pos.copy(DEF[id].rest); heads[id].g.visible = true;
    }
    slam = null; wave = null; bolts.length = 0; body.userData.boom = false; dead = false; deadT = 0; roarT = -9;
    fin = null; stagT = -9; necks.root.cutP = null; cutFaces.forEach(g => { g.visible = false; });
    chunks.length = 0; debris.count = 0;
    for (const id in st) { st[id].blastT = null; st[id].limpFin = null; st[id].limpSplash = false; st[id].holdP = null; st[id].holdQ = null; st[id].wasCut = false; }
    void soft;
  }

  // ---------- anchors for labels, shots and the camera ----------
  function anchor(key, out) {
    if (key.startsWith('head:')) { const s = st[key.slice(5)]; if (!s) return null; return out.copy(s.up ? s.pos : s.fallP).setY((s.up ? s.pos.y : s.fallP.y) + 3.0); }
    if (key === 'core' || key === 'body') return core.getWorldPosition(out);
    if (key === 'head') return out.copy(st.root.pos);
    return null;
  }
  function worldOf(at, out) {
    if (at && at.startsWith('head:')) { const s = st[at.slice(5)]; if (s) return out.copy(s.up ? s.pos : s.fallP); }
    if (at === 'neck:root') return cutAt(out);
    return core.getWorldPosition(out);
  }
  function attacker(attack, owner, out) {
    if (attack === 'slam') return out.copy(BODY).setY(4);
    const s = st[owner] || (attack === 'breath' ? st.root : attack === 'mend' ? st.patch : st.fork);
    return out.copy(s.pos);
  }
  // subjects for the camera director
  const subjects = { core: new V(), top: new V(), root: new V(), fork: new V(), patch: new V(), body: BODY.clone() };
  function subj() { core.getWorldPosition(subjects.core); subjects.top.set(0, 14, -4); for (const id in st) subjects[id].copy(st[id].up ? st[id].pos : st[id].fallP); return subjects; }

  // ---------- the pit around it: drowned server racks and hanging cables ----------
  {
    const rackMat = K.armor({ color: '#161b20', seam: '#39ff88', seamK: 0.5, rimK: 0.15, metal: 0.6, rough: 0.55, scale: 1.4, density: 0.4 });
    const parts = [];
    const ledParts = [];
    for (let i = 0; i < 10; i++) {
      const sd = i % 2 ? 1 : -1, z = -26 + Math.floor(i / 2) * 6.5, x = sd * (18 + (i % 3) * 2.2), h = 6 + (i % 3) * 2.5, tilt = sd * (0.05 + (i % 4) * 0.04);
      parts.push([G.cbox(3, h, 2.4, 0.12), [x, h / 2 - 1.2, z], [0, sd * 0.25, tilt]]);
      for (let k = 0; k < 5; k++) ledParts.push([G.cbox(2.2, 0.08, 0.05, 0.01), [x - sd * Math.sin(tilt) * k, 0.6 + k * (h / 6), z + 1.22], [0, sd * 0.25, tilt]]);
    }
    // broken pillars in the water
    for (const [x, z, h] of [[-13, -18, 14], [14, -20, 11], [-24, -6, 9], [25, -9, 13]]) parts.push([G.cbox(2.2, h, 2.2, 0.1), [x, h / 2 - 1, z], [0.04, 0.3, -0.05]]);
    const racks = new THREE.Mesh(G.merge(parts), rackMat); props.add(racks);
    const ledMat = K.glow('#39ff88', 1.6);
    const leds = new THREE.Mesh(G.merge(ledParts), ledMat); props.add(leds);
    // cables hanging from the dark above
    const cab = [];
    for (let i = 0; i < 9; i++) { const x = -22 + i * 5.5 + rnd(-1, 1), z = -16 + rnd(-6, 4); cab.push([G.horn(16 + rnd(0, 8), 0.12, rnd(-0.3, 0.3), 5, 6), [x, 26, z], [Math.PI / 2 + rnd(-0.1, 0.1), 0, rnd(-0.1, 0.1)]]); }
    props.add(new THREE.Mesh(G.merge(cab), K.armor({ color: '#0e1114', seam: '#39ff88', seamK: 0.3, rimK: 0.1, metal: 0.3, rough: 0.7 })));
    props.userData.tick = (t, pal) => { ledMat.color.copy(pal.a).multiplyScalar(1.2 + Math.sin(t * 3) * 0.3); rackMat.userData.u.uSeam.value.copy(pal.a).multiplyScalar(0.5); };
  }

  function dispose() { /* the kit owns every geometry and material */ }
  // for tests: each vertebra of a neck as [x, y, z, qx, qy, qz, qw] (tools/superboss/fin_stills.py logs these to find jitter)
  const dm = new THREE.Matrix4(), dp = new V(), dq = new Q(), ds = new V();
  const neckDbg = id => Array.from({ length: SEGS }, (_, i) => { necks[id].v.getMatrixAt(i, dm); dm.decompose(dp, dq, ds); return [dp.x, dp.y, dp.z, dq.x, dq.y, dq.z, dq.w].map(x => +x.toFixed(4)); });
  return { group, props, update, event, anchor, worldOf, attacker, subj, reset, dispose, finisher, neckDbg, deathSecs: 3.2, ring: 17, height: 16, width: 38, focus: new V(0, 7.6, -3), face: 'root', info: () => ({ acts: Object.fromEntries(Object.entries(st).map(([k, s]) => [k, s.act])), slam: !!slam,
    // for tests: where each head is, where its mouth is and which way its snout points
    heads: Object.fromEntries(Object.keys(st).map(k => { const g = heads[k].g, m = mouthWorld(k, new V()), f = new V(0, 0, 1).applyQuaternion(g.quaternion); return [k, { up: st[k].up, act: st[k].act, pos: g.position.toArray().map(x => +x.toFixed(2)), mouth: m.toArray().map(x => +x.toFixed(2)), fwd: f.toArray().map(x => +x.toFixed(3)), orb: st[k].orb ? st[k].orb.pos.toArray().map(x => +x.toFixed(2)) : null }]; })) }) };
};
