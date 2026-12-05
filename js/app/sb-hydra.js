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
  // (5 Dec 2026) each head in its element's colour: Root fire, Fork lightning, Patch water
  const HC = { fork: C('#a88bff'), root: C('#ff7a2a'), patch: C('#38c8ff') };
  const hullMat = K.armor({ color: '#1d2329', seam: '#39ff88', seamK: 1.1, rim: '#39ff88', rimK: 0.35, metal: 0.7, rough: 0.42, scale: 0.42 });
  const boneMat = K.armor({ color: '#141b21', seam: '#39ff88', seamK: 0.5, rimK: 0.3, metal: 0.6, rough: 0.4, scale: 0.9, density: 0.3 });
  // (5 Dec 2026, Gid: the same redesign as the Leviathan) pale steel heads, necks and back plates over a dark hull and
  // dark joints, with lines of each head's own colour along it, so the three read against the pit
  const STEEL = { fork: '#8694a2', root: '#8a99a6', patch: '#a2998a' };
  const hullPlateMat = K.armor({ env: 0.6, color: '#7c8b98', seam: '#39ff88', seamK: 0.8, rim: '#ffffff', rimK: 0.45, metal: 0.45, rough: 0.3, scale: 0.6, density: 0.3 });
  const hullLineMat = K.own(new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, fog: false }));
  const headMat = {}, ringMat = {}, neckMat = {}, darkMat = {};
  for (const id of ['fork', 'root', 'patch']) {
    headMat[id] = K.armor({ env: 0.6, color: STEEL[id], seam: HC[id], seamK: 0.7, rim: C('#ffffff').lerp(HC[id], 0.35), rimK: 0.55, metal: 0.45, rough: 0.28, scale: 1.1, density: 0.25 });
    darkMat[id] = K.armor({ color: '#141b21', seam: HC[id], seamK: 0.8, rim: HC[id], rimK: 0.5, metal: 0.6, rough: 0.35, scale: 1.2, density: 0.3 });
    neckMat[id] = K.armor({ env: 0.6, color: STEEL[id], seam: HC[id], seamK: 0.5, rim: C('#ffffff').lerp(HC[id], 0.35), rimK: 0.45, metal: 0.45, rough: 0.32, scale: 0.7, density: 0.1 });
    ringMat[id] = K.glow(HC[id], 1.7);
  }
  const toothMat = new THREE.MeshStandardMaterial({ color: '#c9d2cc', metalness: 0.3, roughness: 0.35, flatShading: true });
  const eyeMat = K.glow('#ff3b46', 4);
  const eyeHot = K.glow('#ffffff', 4);
  const mouthMat = {};
  for (const id of ['fork', 'root', 'patch']) mouthMat[id] = new THREE.MeshBasicMaterial({ color: HC[id].clone().multiplyScalar(0.6), toneMapped: false });
  const coreMat = K.glow('#bfffe0', 2.2);
  const crackMatH = K.glow('#ff7a3d', 2);
  const coreShell = K.shellMat('#39ff88', 1.2);
  K.own(toothMat); Object.values(mouthMat).forEach(K.own);

  // ---------- the hull ----------
  const BODY = new V(0, 1.2, -8.5);
  const plateRows = [];   // (filled with the hull below)
  const body = new THREE.Group(); body.position.copy(BODY); group.add(body);
  {
    const parts = [[G.rock(5.6, 3, 0.1, 1.45, 0.82, 1.1, 2.1), [0, 0, 0]]];
    // scutes down the back and over the shoulders, each laid on the hull's surface
    const plate = G.cbox(1.7, 0.34, 1.35, 0.12, 0.8, 1);
    const n = new V(), up = new V(0, 1, 0), q = new Q();
    const pale = [], lines = [], rowsPale = [[], [], []];
    for (let row = 0; row < 3; row++) {
      const lat = 0.38 + row * 0.32, cnt = 7 - row;
      for (let i = 0; i < cnt; i++) {
        const lon = -Math.PI * 0.95 + (i + 0.5) / cnt * Math.PI * 0.9 + row * 0.08;
        n.set(Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon));
        const p = new V(n.x * 5.6 * 1.45, n.y * 5.6 * 0.82, n.z * 5.6 * 1.1);
        n.set(n.x / 1.45, n.y / 0.82, n.z / 1.1).normalize();
        q.setFromUnitVectors(up, n);
        const e = new THREE.Euler().setFromQuaternion(q);
        const s = 1.4 - row * 0.15;
        rowsPale[row].push([plate, p.addScaledVector(n, 0.12).toArray(), [e.x, e.y, e.z], [s, 0.7, s]]);
      }
    }
    // shoulder collars where the necks leave the hull
    const collarRing = G.own(new THREE.TorusGeometry(1.25, 0.07, 4, 24).rotateX(Math.PI / 2).translate(0, 0.58, 0));
    for (const [x, y, z] of [[-3.8, 3.4, 2.4], [0, 4.4, 1.2], [3.8, 3.4, 2.4]]) { pale.push([G.cbox(2.6, 1.1, 2.6, 0.3, 0.8, 1.1), [x, y, z], [0.45, 0, x * -0.08]]); lines.push([collarRing, [x, y, z], [0.45, 0, x * -0.08]]); }
    // the ribcage in front that holds the kernel
    const rib = G.horn(3.6, 0.28, 1.6, 5, 6);
    for (let i = 0; i < 4; i++) for (const sd of [-1, 1]) parts.push([rib, [sd * 0.5, 2.6 - i * 0.75, 4.2 - i * 0.2], [0.2, sd * (1.25 + i * 0.05), sd * 0.4]]);
    const hull = new THREE.Mesh(G.merge(parts), hullMat); hull.userData.codeHull = true;
    body.add(hull);
    { const m = new THREE.Mesh(G.merge(pale), hullPlateMat); m.userData.codeHull = true; body.add(m); }
    // the back plates, a row to a group, so phase 3 can blow them off the hull (each row round its own centre)
    for (const r of rowsPale) {
      const c = r.reduce((acc, e) => acc.add(new V(...e[1])), new V()).multiplyScalar(1 / r.length);
      const g = new THREE.Group(); g.position.copy(c); body.add(g);
      g.add(new THREE.Mesh(G.merge(r.map(e => [e[0], [e[1][0] - c.x, e[1][1] - c.y, e[1][2] - c.z], e[2], e[3]])), hullPlateMat));
      plateRows.push({ g, c, v: new V(), w: new V(), t: -1 });
    }
    { const m = new THREE.Mesh(G.merge(lines), hullLineMat); m.userData.codeHull = true; body.add(m); }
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
  const spikeGeo = (() => {
    const g = new THREE.BoxGeometry(0.07, 0.5, 1.0, 1, 1, 3).translate(0, 0, 0.5), q2 = g.attributes.position;
    for (let i = 0; i < q2.count; i++) { const u = q2.getZ(i); q2.setY(i, q2.getY(i) * (1 - 0.8 * u) + u * 0.25); }
    const x = g.toNonIndexed(); g.dispose(); x.computeVertexNormals(); return K.own(x);
  })();
  const tail = new THREE.InstancedMesh(vert, boneMat, TAILN); tail.frustumCulled = false; group.add(tail);
  const tailSp = new THREE.InstancedMesh(spikeGeo, boneMat, TAILN); tailSp.frustumCulled = false; group.add(tailSp);

  // ---------- necks ----------
  // (5 Dec 2026, Gid: the Leviathan's spine for the Hydra's necks too) ten rigid vertebrae a neck with narrow joints between
  // them instead of fifteen overlapping rings; each neck's shells keep clear of the other necks and heads.
  // window.__hydraOldNeck before the page loads draws the old necks.
  const OLDN = !!window.__hydraOldNeck, MESHY = !OLDN && !window.__hydraCodeLook, SEGS = OLDN ? 15 : MESHY ? 8 : 10, PLH = 1.05;
  // (5 Dec 2026) the Meshy necks are thinner than the code ones: NK of their radius
  const NK = MESHY ? 0.56 : 1;   // PLH: a plate's length
  const jointGeoH = (() => { const g = new THREE.LatheGeometry([[0.6, -0.5], [0.48, -0.3], [0.55, -0.1], [0.46, 0.1], [0.55, 0.3], [0.6, 0.5]].map(([r, y]) => new THREE.Vector2(r, y)), 9); g.computeVertexNormals(); return K.own(g.toNonIndexed()); })();
  const pistonGeoH = G.merge([0, 2.1, -2.1].map(a => [K.own(new THREE.CylinderGeometry(0.065, 0.065, 1, 6)), [Math.sin(a) * 0.6, 0, Math.cos(a) * 0.6]]));
  // (these must be Colors: a Color copied or mixed from a Vector3 is NaN, and NaN drew as black blocks smeared by the bloom)
  const ringC = new THREE.Color(), HOT = new THREE.Color(1, 0.3, 0.15), GOLD = new THREE.Color(1, 0.76, 0.19);
  const lastNeck = {}, jP0 = { p: new V(), q: new Q(), r: 1 }, ja = new V(), jb = new V(), jd = new V(), jm = new V(), jq = new Q();   // each neck's vertebrae last frame: { p, r } (the other necks keep clear of them)
  const necks = {}, heads = {};
  const ARRIVE = { root: 1, fork: 2, patch: 3 };
  const DEF = {
    fork: { base: new V(-3.8, 4.6, -6.1), rest: new V(-8.6, 8.6, -1.2), dir: -1 },
    root: { base: new V(0, 5.6, -7.3), rest: new V(0, 12.0, -2.6), dir: 0 },
    patch: { base: new V(3.8, 4.6, -6.1), rest: new V(8.6, 8.6, -1.2), dir: 1 },
  };
  for (const id of Object.keys(DEF)) {
    const n = {
      v: new THREE.InstancedMesh(vert, neckMat[id], SEGS), sp: new THREE.InstancedMesh(spikeGeo, boneMat, SEGS),
      ring: new THREE.InstancedMesh(K.own(new THREE.CylinderGeometry(1, 1, 1, 10, 1, true)), ringMat[id], SEGS),
      j: new THREE.InstancedMesh(jointGeoH, boneMat, SEGS),
      pi: new THREE.InstancedMesh(pistonGeoH, neckMat[id], SEGS),
    };
    n.j.count = n.pi.count = OLDN ? 0 : SEGS;
    lastNeck[id] = Array.from({ length: SEGS }, () => ({ p: new V(), r: 0, on: false }));
    for (const m of Object.values(n)) { m.frustumCulled = false; group.add(m); }
    necks[id] = n;
  }

  // the finisher's cut (29 Nov 2026; stage 2, 30 Nov: Gid said the faces "read like orange hoops, not sliced metal").
  // The vertebrae either side of the cut are clipped at its plane (clipCut below), so the neck really ends there, and
  // each face is a solid cross-section of the neck: three armour layers with dark seams between them, a fibrous
  // padding ring, a cyan data conduit down the middle in a steel pipe, two hollow hydraulic lines and a ring of cables
  // with copper cores. The blade's drag leaves streaks along the swing. Heat: a molten rim, a core that cools to dark
  // steel faster than the rim, embers that flicker and die, and the armour next to the cut glowing and cooling with it.
  const cutFaceM = K.own(new THREE.ShaderMaterial({
    uniforms: { uAge: { value: 0 }, uC: { value: C('#3ee6ff') }, uSeed: { value: rnd(0, 40) }, uDir: { value: new THREE.Vector2(1, 0) } },
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uAge; uniform vec3 uC; uniform float uSeed; uniform vec2 uDir; varying vec2 vP;
      float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7)) + uSeed) * 43758.5453); }
      float n21(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }
      // hot metal: dark red, orange, yellow, white only at the very top
      vec3 fire(float h){ h = clamp(h, 0.0, 1.0);
        vec3 c = mix(vec3(0.0), vec3(0.5, 0.035, 0.0), smoothstep(0.08, 0.3, h));
        c = mix(c, vec3(1.5, 0.36, 0.04), smoothstep(0.3, 0.58, h));
        c = mix(c, vec3(2.4, 1.25, 0.3), smoothstep(0.58, 0.84, h));
        return mix(c, vec3(2.8, 2.3, 1.6), smoothstep(0.9, 1.0, h)); }
      float band(float r, float a, float b){ return smoothstep(a - 0.006, a + 0.006, r) - smoothstep(b - 0.006, b + 0.006, r); }
      float disc(vec2 p, vec2 c, float r){ return 1.0 - smoothstep(r - 0.008, r + 0.008, length(p - c)); }
      void main(){
        vec2 p = vP; float r = length(p), an = atan(p.y, p.x);
        if (r > 0.99 - n21(vec2(an * 4.0, uSeed)) * 0.035) discard;   // a torn edge, not a drawn circle
        vec2 q = vec2(dot(p, uDir), dot(p, vec2(-uDir.y, uDir.x)));
        float drag = n21(vec2(q.x * 1.5, q.y * 70.0)) * 0.7 + n21(vec2(q.x * 4.0, q.y * 160.0)) * 0.3;
        // the cut steel, brushed along the swing; each part its own tone so the layers read apart
        float br = 0.7 + 0.6 * drag;
        vec3 col = vec3(0.045, 0.05, 0.055) * br;   // the dark filler between the inner parts
        float hold = 0.55;   // how much each part holds heat: steel 1, filler and padding less, insulation least
        float outer = band(r, 0.87, 1.0), mid = band(r, 0.76, 0.85), pad = band(r, 0.645, 0.745);
        col = mix(col, vec3(0.3, 0.32, 0.35) * br, outer); hold = mix(hold, 1.0, outer);
        col = mix(col, vec3(0.16, 0.17, 0.19) * br, mid); hold = mix(hold, 0.9, mid);
        float fib = 0.5 + 0.5 * sin(an * 90.0 + n21(p * 24.0) * 4.0);
        col = mix(col, vec3(0.07, 0.06, 0.05) * (0.5 + 0.9 * fib), pad); hold = mix(hold, 0.45 + 0.3 * fib, pad);
        // bolts through the middle armour layer
        float bolt = 0.0; for (int i = 0; i < 12; i++) { float a = float(i) * 0.5236 + 0.26; bolt = max(bolt, disc(p, vec2(cos(a), sin(a)) * 0.805, 0.022)); }
        col = mix(col, vec3(0.42, 0.44, 0.46), bolt);
        // the seams between the layers stay black
        float seam = max(max(1.0 - smoothstep(0.004, 0.014, abs(r - 0.86)), 1.0 - smoothstep(0.004, 0.013, abs(r - 0.752))), 1.0 - smoothstep(0.004, 0.012, abs(r - 0.64)));
        // the data conduit: a bright steel pipe with Root's light still running in its bore
        float bore = disc(p, vec2(0.0), 0.12), pipe = disc(p, vec2(0.0), 0.2) - bore;
        col = mix(col, vec3(0.4, 0.42, 0.45) * br, pipe); hold = mix(hold, 1.0, pipe);
        // two hollow hydraulic lines
        float hyd = 0.0, hydIn = 0.0;
        for (int i = 0; i < 2; i++) { vec2 c = vec2(cos(1.1 + float(i) * 3.2), sin(1.1 + float(i) * 3.2)) * 0.41; hydIn = max(hydIn, disc(p, c, 0.07)); hyd = max(hyd, disc(p, c, 0.125)); }
        col = mix(col, vec3(0.34, 0.35, 0.37) * br, hyd - hydIn); hold = mix(hold, 1.0, hyd - hydIn);
        // a ring of cables: black insulation round copper cores, two carrying Root's colour
        float cab = 0.0, cu = 0.0, lit = 0.0;
        for (int i = 0; i < 7; i++) { float a = float(i) * 0.898 + 0.35, rr = 0.47 + 0.03 * sin(float(i) * 2.3); vec2 c = vec2(cos(a), sin(a)) * rr;
          if (abs(a - 1.1) < 0.3 || abs(a - 4.3) < 0.3) continue;
          float o = disc(p, c, 0.092), k = disc(p, c, 0.052); cab = max(cab, o); cu = max(cu, k); if (i == 2 || i == 5) lit = max(lit, k); }
        col = mix(col, vec3(0.012), cab - cu); hold = mix(hold, 0.2, cab - cu);
        col = mix(col, vec3(0.75, 0.38, 0.14) * (0.8 + 0.4 * drag), cu - lit); hold = mix(hold, 1.1, cu);
        // heat: the molten lip and the outer armour cool slowest, the core first; drag streaks keep it from reading as a gradient
        float tRim = exp(-uAge * 0.2), tCore = exp(-uAge * 0.9);
        float h = mix(0.62 * tCore, 0.5 * tRim, smoothstep(0.35, 0.9, r));
        h += smoothstep(0.93, 0.975, r) * 0.42 * sqrt(tRim);   // the molten lip
        h *= 0.85 + 0.3 * n21(p * 5.0 + vec2(uSeed));
        h += (drag - 0.5) * 0.2 * tCore;
        // as it cools a darker crust spreads in from the middle
        h *= 1.0 - (1.0 - tCore) * 0.4 * smoothstep(0.5, 0.75, n21(p * 9.0 + 3.0)) * (1.0 - smoothstep(0.75, 0.92, r));
        h *= hold * (1.0 - seam) * (1.0 - hydIn) * (1.0 - bore);
        col = col * (1.0 - smoothstep(0.45, 0.8, h)) * (1.0 - seam * 0.85) * (1.0 - hydIn * 0.9) + fire(h);
        col += uC * (bore * (1.1 + 0.5 * sin(uAge * 7.0 + r * 60.0)) + lit * 1.4) * (0.45 + 0.55 * tCore);
        // embers: specks that flicker and go out as it cools
        vec2 g = floor(p * 24.0); float e = h21(g);
        float em = step(0.9, e) * (1.0 - smoothstep(0.05, 0.3, length(fract(p * 24.0) - 0.5))) * max(0.0, sin(uAge * (5.0 + e * 9.0) + e * 50.0)) * smoothstep(0.0, 0.5, tRim - e * 0.4);
        col += vec3(2.2, 1.0, 0.25) * em * (1.0 - cab * 0.6) * (1.0 - seam);
        gl_FragColor = vec4(col, 1.0); }`,
    side: THREE.DoubleSide,
  }));
  const cutGeo = K.own(new THREE.CircleGeometry(1, 48));
  const cutFaces = [0, 1].map(() => { const f = new THREE.Mesh(cutGeo, cutFaceM); f.visible = false; f.matrixAutoUpdate = false; f.frustumCulled = false; group.add(f); return f; });
  // the vertebrae next to the cut are clipped at its plane: the stump keeps what is below it, the part that slides off
  // what is above it (within uCutR of the cut, so the rest of the neck is never touched). Their insides show hot where
  // a face doesn't cover them, and the armour glows near the cut and cools with the faces. Root's neck always draws
  // with this (uCutOn 0 in the fight), so the part that slides off shares its shader and nothing compiles at the cut.
  function clipCut(m, side) {
    const u = { uCutOn: { value: 0 }, uCutP: { value: new V() }, uCutN: { value: new V(0, 1, 0) }, uCutR: { value: 3.4 }, uCutHeat: { value: 0 }, uCutSide: { value: side } };
    m.userData.cut = u;
    const ob = m.onBeforeCompile;
    m.onBeforeCompile = (sh, r) => {
      ob(sh, r); Object.assign(sh.uniforms, u);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCW;')
        .replace('#include <project_vertex>', `#include <project_vertex>
          { vec4 cw = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            cw = instanceMatrix * cw;
          #endif
            vCW = (modelMatrix * cw).xyz; }`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCW; uniform float uCutOn; uniform vec3 uCutP; uniform vec3 uCutN; uniform float uCutR; uniform float uCutHeat; uniform float uCutSide;')
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
          float cutD = dot(vCW - uCutP, uCutN), cutIn = step(length(vCW - uCutP - uCutN * cutD), uCutR) * uCutOn;
          if (cutIn > 0.5 && cutD * uCutSide < 0.0) discard;`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          { float hk = uCutHeat * (exp(-abs(cutD) * 9.0) + 0.2 * exp(-abs(cutD) * 2.2)) * cutIn; totalEmissiveRadiance += vec3(1.3, 0.3, 0.04) * hk + vec3(1.0, 0.7, 0.35) * hk * hk * hk; }`)
        .replace('#include <dithering_fragment>', `#include <dithering_fragment>
          if (!gl_FrontFacing && cutIn > 0.5) gl_FragColor.rgb = vec3(0.025) + vec3(1.3, 0.32, 0.05) * (0.25 + uCutHeat) * exp(-abs(cutD) * 1.6);`);
    };
    m.side = THREE.DoubleSide;
    m.customProgramCacheKey = () => 'sbArmorCut';
    return m;
  }
  // the cut's normal points toward the head, so the stump keeps what is below the plane (side -1) and the part that slides
  // off what is above it (side 1). (Gid, 1 Dec: these were swapped, so after the slide a piece of neck hung in the air
  // above the stump: the stump's copy of the vertebrae just above the cut)
  clipCut(neckMat.root, -1);
  const neckHiMat = clipCut(K.armor({ color: '#2a3138', seam: HC.root, seamK: 0.5, rim: HC.root, rimK: 0.22, metal: 0.75, rough: 0.38, scale: 0.7, density: 0.1 }), 1);
  neckHiMat.userData.u.uSeed.value = neckMat.root.userData.u.uSeed.value;
  const neckHi = new THREE.InstancedMesh(vert, neckHiMat, SEGS); neckHi.frustumCulled = false; neckHi.count = 0; group.add(neckHi);
  const cutPose = Array.from({ length: SEGS }, () => ({ p: new V(), q: new Q(), r: 1 }));   // each vertebra of Root's neck before the cut moves it
  const dbgM = Array.from({ length: SEGS }, () => new THREE.Matrix4());
  const cX = new V(), cY = new V(), cT = new V(), cm4 = new THREE.Matrix4(), cq = new Q(), cp2 = new V();

  // ---------- heads ----------
  function buildHead(id) {
    const h = new THREE.Group();
    const skull = [], dark = [], lines = [];
    skull.push([G.rock(1.1, 1, 0.07, 1.0, 0.72, 1.3, 3 + id.length), [0, 0.38, -0.2]]);                // cranium
    skull.push([G.taperZ(G.rock(1, 1, 0.05, 0.72, 0.42, 1.55, 5), 3.1, 0.55, 0.7, 0.25), [0, 0.16, 1.7]]);   // snout, drooping to the nose
    skull.push([G.taperZ(G.cbox(0.7, 0.22, 2.6, 0.08), 2.6, 0.4, 0.8, 0.28), [0, 0.6, 1.6], [0.06, 0, 0]]);   // the ridge down the nose
    for (let i = 0; i < 2; i++) dark.push([G.cbox(1.0 - i * 0.2, 0.14, 0.9, 0.06, 0.7, 1), [0, 1.0 - i * 0.05, -0.8 - i * 0.65], [-0.3 - i * 0.12, 0, 0]]);   // crest plates
    for (const sd of [-1, 1]) {
      dark.push([G.taperZ(G.cbox(0.1, 0.22, 1.7, 0.03), 1.7, 0.3, 0.4, 0), [sd * 0.58, 0.9, 0.2], [-0.25, sd * 0.3, 0]]);   // a thin brow blade back over the eye
      skull.push([G.taperZ(G.cbox(0.34, 0.8, 1.7, 0.08), 1.7, 0.6, 0.5, 0), [sd * 0.92, 0.02, 0.45], [0, sd * 0.14, 0]]);   // cheek
      dark.push([G.cbox(0.26, 0.22, 0.5, 0.05), [sd * 0.34, 0.38, 3.15], [0.25, 0, 0]]);                         // nostril
      dark.push([K.own(new THREE.CylinderGeometry(0.2, 0.22, 0.1, 12).rotateZ(Math.PI / 2)), [sd * 1.04, -0.15, -0.2]]);   // jaw servo
      lines.push([K.own(new THREE.TorusGeometry(0.16, 0.028, 4, 14).rotateY(Math.PI / 2)), [sd * 1.1, -0.15, -0.2]]);
      lines.push([K.own(new THREE.BoxGeometry(0.045, 0.045, 1.1)), [sd * 0.4, 0.72, 0.55], [0.05, sd * 0.35, 0]]);   // the visor, back from each eye
      lines.push([K.own(new THREE.BoxGeometry(0.045, 0.045, 1.9)), [sd * 0.74, 0.18, 1.65], [0.04, sd * 0.15, 0]]);   // along each cheek
    }
    lines.push([K.own(new THREE.BoxGeometry(0.05, 0.045, 2.4)), [0, 0.73, 1.6], [0.06, 0, 0]]);   // down the middle of the snout
    // crests that tell the three apart
    if (id === 'fork') {
      for (const sd of [-1, 1]) {
        dark.push([G.horn(3.8, 0.32, 0.8, 5, 8), [sd * 0.62, 0.95, -0.7], [-0.5, Math.PI + sd * 0.38, 0]]);
        dark.push([G.horn(1.9, 0.18, 0.6, 5, 5), [sd * 1.15, 1.7, -1.6], [-1.2, Math.PI + sd * 0.75, 0]]);   // the fork's second tine
      }
    } else if (id === 'root') {
      for (let i = 0; i < 5; i++) { const a = (i / 4 - 0.5) * 2.0; dark.push([G.horn(2.2 + (i % 2) * 0.9, 0.12, 0.4, 5, 5), [Math.sin(a) * 0.8, 1.05, -0.7], [-0.7 - Math.cos(a) * 0.15, Math.PI + a * 0.55, 0]]); }
    } else {
      // a frill of spines with a membrane between them, held together with staples, and a plate over the left eye
      for (let i = 0; i < 7; i++) { const a = (i / 6 - 0.5) * 2.2; dark.push([G.horn(2.4 - Math.abs(a) * 0.35, 0.16, -0.25, 5, 4), [0, 0.6, -0.9], [-Math.PI / 2 - 0.6, 0, -a, 'ZYX']]); }
      for (let i = 0; i < 6; i++) { const a = (i / 5 - 0.5) * 1.8; lines.push([G.cbox(0.34, 0.08, 0.06, 0.02), [Math.sin(a) * 1.3, 0.6 + Math.cos(a) * 1.1, -0.9 - Math.cos(a) * 0.68], [-0.6, 0, -a, 'ZYX']]); }   // lit staples
      dark.push([G.cbox(0.8, 0.6, 0.2, 0.06), [-0.6, 0.64, 1.18], [0.1, -0.4, 0]]);
    }
    const sk = new THREE.Mesh(G.merge(skull), headMat[id]);
    h.add(sk);
    h.add(new THREE.Mesh(G.merge(dark), darkMat[id]));
    h.add(new THREE.Mesh(G.merge(lines), ringMat[id]));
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
    jaw.add(new THREE.Mesh(G.merge(jp), darkMat[id]));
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
      id, up: true, grow: 1, feint: -1, pos: DEF[id].rest.clone(), look: art.clone(), jaw: 0.15, kb: 0, kbV: 0, flash: 0,
      act: null, actT: 0, actLen: 1, orb: null, mark: null, fallV: new V(), fallSpin: new V(), fallP: new V(), fallR: new V(), down: 0, splashed: false, limp: 0,
      neckLen: 1, stumpT: 0,
    };
  }
  // pieces used in the death and the stump
  const stumpMat = K.glow('#ffffff', 2.2);

  // ---------- the Meshy look (5 Dec 2026): assets/bosses/hydra-parts.glb, from the parts library ----------
  // Every piece is in its library frame (+z forward, +y up, origin at the back end, the model 1 long). The hull sits where
  // the code hull was, its three front sockets become the necks' bases; the necks are chains of the Meshy segment; each
  // head is the Meshy skull with its jaw on a hinge, Root's crest blades on all three, the Leviathan's horns on Fork and
  // its cheek frills on Patch. The code fight pieces (core, chest plates, plate rows) stay. window.__hydraCodeLook keeps
  // the code-built look.
  const HSC = new V(21, 21, 14), HOFF = new V(0, 0.84, -10.5), LH = 6.6, HZ0 = -1.6, HY0 = 0.5, HINGE = new V(0, 0, 0.33);
  if (MESHY) import('three/addons/loaders/GLTFLoader.js').then(({ GLTFLoader }) => new GLTFLoader().loadAsync('assets/bosses/hydra-parts.glb')).then(g => {
    const M = {};
    g.scene.traverse(o => { if (o.isMesh) { if (o.geometry.attributes.color) o.geometry.deleteAttribute('color'); K.own(o.geometry); M[o.name] = o.geometry; } });
    if (!M.hull || !M.neck || !M.skull || !M.jaw) return;
    // the hull, and the sockets in its front for bases
    for (const c of body.children) if (c.userData.codeHull) c.visible = false;
    for (const [geo, mat] of [[M.hull, hullPlateMat], [M.hullBlades, boneMat]]) { if (!geo) continue; const m = new THREE.Mesh(geo, mat); m.scale.copy(HSC); m.position.copy(HOFF); body.add(m); }
    for (const R of plateRows) { R.g.position.z -= 4.2; R.c.z -= 4.2; }
    const sock = { root: [0, -0.08, 0.98], fork: [-0.267, -0.085, 0.93], patch: [0.267, -0.085, 0.93] };
    for (const id in sock) { const [x, y, z] = sock[id]; DEF[id].base.set(x * HSC.x, y * HSC.y, z * HSC.z).add(HOFF).add(BODY); }
    // the neck segment: axis on y, radius 1, length 1, its spikes toward -z like the code spikes
    const ng = M.neck.clone(); ng.translate(0, 0.08, -0.5); ng.scale(1 / 0.193, 1 / 0.193, 1); ng.rotateX(-Math.PI / 2); ng.computeVertexNormals(); K.own(ng);
    for (const id in necks) necks[id].v.geometry = ng;
    neckHi.geometry = ng;
    // the tail out of the same segments as the necks, and the chest plates in the hull's pale steel
    tail.geometry = ng; tail.material = hullPlateMat;
    for (const c of chest) { c.m.material = hullPlateMat; c.m.scale.setScalar(0.72); c.m.position.y = 1.9; c.m.position.z = 4.5; c.m.rotation.x = -0.35; }
    // the heads
    for (const id in heads) {
      const H = heads[id];
      for (const c of H.g.children) if (c.isMesh && !H.eyes.includes(c) && c !== H.mouth) c.visible = false;
      for (const c of H.jaw.children) c.visible = false;
      const put = (geo, mat, k = 1) => { if (!geo) return; const m = new THREE.Mesh(geo, mat); m.scale.setScalar(LH * k); m.position.set(0, HY0, HZ0); H.g.add(m); return m; };
      put(M.skull, headMat[id]); put(M.crest, darkMat[id]);
      if (id === 'fork') { put(M.hornL, darkMat[id], 0.95); put(M.hornR, darkMat[id], 0.95); }
      if (id === 'patch') put(M.frills, darkMat[id]);
      H.jaw.position.set(0, HY0 + HINGE.y * LH, HZ0 + HINGE.z * LH); H.jaw.scale.setScalar(1);
      const j = new THREE.Mesh(M.jaw, headMat[id]); j.scale.setScalar(LH); j.position.set(0, -HINGE.y * LH, -HINGE.z * LH); H.jaw.add(j);
      // the eyes into the skull's sockets
      for (const e of H.eyes) e.position.set(Math.sign(e.position.x) * 0.78, 1.15, 2.25);
    }
    // the mouth and face points for the new skull and jaw
    UPPER.set(0, -0.2, 4.0); LOWER.set(0, -0.1, 3.4); FACE.set(0, 1.4, 2.3);
    meshyOn = true;
  }).catch(e => console.warn('hydra model', e));
  let meshyOn = false;

  // ---------- helpers ----------
  const v1 = new V(), v2 = new V(), v3 = new V(), v4 = new V(), p2v = new V(), fxP = new V(), fxV = new V(), tPrev = new V(), qT = new Q(), m4 = new THREE.Matrix4(), q1 = new Q(), sc = new V(), UP = new V(0, 1, 0);
  const tmpO = new THREE.Object3D();
  function bez(a, b, c, d, u, out) { const k = 1 - u; return out.set(0, 0, 0).addScaledVector(a, k * k * k).addScaledVector(b, 3 * k * k * u).addScaledVector(c, 3 * k * u * u).addScaledVector(d, u * u * u); }
  // (5 Dec 2026) the curve's parameter at a fraction of its length, so the vertebrae sit evenly along it: by the bare
  // parameter the middle ones spread to twice the spacing of the ends and read as a stretched neck
  const ARCN = 32, arcL = new Float32Array(ARCN + 1), arcA = new V(), arcB = new V();
  function arcTable(a, b, c, d) { bez(a, b, c, d, 0, arcA); arcL[0] = 0; for (let k = 1; k <= ARCN; k++) { bez(a, b, c, d, k / ARCN, arcB); arcL[k] = arcL[k - 1] + arcB.distanceTo(arcA); arcA.copy(arcB); } return arcL[ARCN]; }
  function arcT(f) { const L = f * arcL[ARCN]; let k = 1; while (k < ARCN && arcL[k] < L) k++; const l0 = arcL[k - 1], l1 = arcL[k]; return (k - 1 + (l1 > l0 ? (L - l0) / (l1 - l0) : 0)) / ARCN; }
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
  let breathN = 0, slamN = 0, phaseN = 1, steamT = 0, plateT = -1, storm = null;
  const hullCracks = (() => {
    const cr = [];
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + rnd(-0.1, 0.1), len = rnd(6, 14);
      let px = BODY.x + Math.cos(a) * 8, pz = BODY.z + Math.sin(a) * 6, ang = Math.atan2(Math.cos(a), Math.sin(a));
      for (let k = 0; k < 3; k++) { const l = len / 3, ax = ang + rnd(-0.5, 0.5); cr.push([K.own(new THREE.BoxGeometry(0.2, 0.04, l)), [px + Math.sin(ax) * l / 2, 0.05, pz + Math.cos(ax) * l / 2], [0, ax, 0]]); px += Math.sin(ax) * l; pz += Math.cos(ax) * l; }
    }
    return new THREE.Mesh(G.merge(cr), crackMatH);
  })();
  hullCracks.visible = false; group.add(hullCracks);
  // ---------- what each phase brings (5 Dec 2026, Gid: "give me something new per phase ... final phase best intensity") ----------
  //   phase 1  the pit: the bands round the necks glow each head's colour
  //   phase 2  the pit boils: steam rises off the water round the hull, gold pulses run up the necks to the heads,
  //            the crests and the collar rings flare
  //   phase 3  the kernel burns: it glows red-hot, embers pour off the hull, the bands flicker red, and every second
  //            breath is the tri-breath (all three heads charge together and their beams meet on Art's bot)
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
      s.orb = K.fx.orb(HC[s.id], out => mouthWorld(s.id, out));
      if (!s.clash) s.mark = K.fx.mark(underArt(v1), 3.2, '#ff4d5e', 1);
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
      if (d.kind === 'bite') { const b = st[d.owner] || st.fork; if (b.up) startAct(b, 'bite', d.ms, t); }
      // (5 Dec 2026) any head's breath, in its element; the lightning comes as a volley to thread, the others as a beam to roll from
      if (d.kind === 'breath') { const h = st[d.owner] || st.root; if (h.up) { startAct(h, 'breath', d.ms, t); if (ctx.variant) ctx.variant('breath', ELEM[h.id] === 'shock' ? 'volley' : 'beam'); } }
      if (d.kind === 'storm') { for (const id of d.heads || []) { const h = st[id]; if (h.up && !h.clash) { endAct(h, null, t); startAct(h, 'breath', d.ms, t); if (id !== d.heads[0] && h.mark) { h.mark.off(); h.mark = null; } } } storm = { heads: d.heads || [] }; if (ctx.variant) ctx.variant('storm', 'volley'); }
      if (d.kind === 'combo') {
        combo = { seq: d.seq || ['root'] };
        for (const id of new Set(combo.seq)) { const h = st[id]; if (h.up && (!h.act || h.act === 'fire' || h.act === 'reel')) { endAct(h, null, t); startAct(h, 'bite', d.ms, t); h.lunge = true; } }
        if (ctx.variant) ctx.variant('combo', 'alt');
      }
      if (d.kind === 'lunge') { const h = st[d.owner]; if (h && h.up) { endAct(h, null, t); startAct(h, 'skim', d.ms, t); h.skimT = -1; } if (ctx.variant) ctx.variant('lunge', 'skim'); }
      if (d.kind === 'clash') clashStart(d, t);
      if (d.kind === 'mend' && st.patch.up) startAct(st.patch, 'mend', d.ms, t);
      if (d.kind === 'slam') {
        slam = { t0: t, len: d.ms / 1000, slammed: false, variant: slamN++ % 2 ? 'wave' : 'lunge' }; wave = null; slam.mark = K.fx.mark(underArt(v1), 3.6, '#ff4d5e', 1);
        if (ctx.variant) ctx.variant('slam', slam.variant);
        // the lunge: every head still on coils back for the whole wind-up, eyes on Art's bot
        if (slam.variant === 'lunge') for (const id of ['fork', 'root', 'patch']) { const h = st[id]; if (h.up && (!h.act || h.act === 'fire' || h.act === 'reel')) { endAct(h, null, t); startAct(h, 'bite', d.ms, t); h.lunge = true; } }
      }
    }
    if (n === 'attack' && d.kind === 'clash' && clashV) { clashV.end = true; clashV.endT = t; clashV.won = !!d.won; }
    if (n === 'attack' && d.kind === 'bite') { const s = st[d.owner] || st.fork; if (s.up) { s.act = 'bite'; s.strikeT = t; ctx.sfx('snap'); } }
    if (n === 'attack' && d.kind === 'mend') {
      const s = st.patch;
      if (s.up) {
        s.act = 'mendGo'; s.actT = t; if (s.orb) { s.orb.pop(); s.orb = null; }
        mouthWorld('patch', v1);
        for (const id of mendTargets()) {
          faceWorld(id, v2);
          // a thread snaps when either head is cut
          const bm = K.fx.beam(v1, v2, '#6fe0ff', 0.35, 0.7, { grow: 0.25, follow: (a, b) => { if (!st[id].up || !st.patch.up) { bm.t = bm.life; return; } mouthWorld('patch', a); faceWorld(id, b); } });
          K.fx.burst(v2, 26, '#c8f4ff', { speed: 5, g: -2, life: 1, size: 0.3 }); st[id].flash = 1;
          // a gold ring round each mended head (it was one big disc behind the hull that hid the necks)
          K.fx.shock(v2, C('#6fe0ff'), 0.5, 3, 0.5, { flat: false, face: ctx.camPos, w: 0.25, k: 0.7 });
        }
        K.fx.light(v1, '#6fe0ff', 30, 3);
      }
    }
    if (n === 'block' || n === 'blockFail' || n === 'cancel') {
      const hitArt = n === 'blockFail';
      if (d.attack === 'breath') { const id = st[d.owner] ? d.owner : 'root'; if (n === 'cancel' || !st[id].up) { if (st[id].act === 'breath') endAct(st[id], 'reel', t); } else fireElem(id, hitArt, t); }
      if (d.attack === 'storm' && storm) { const ids = storm.heads.filter(id => st[id].up); if (n === 'cancel') ids.forEach(id => endAct(st[id], 'reel', t)); else ids.forEach((id, i) => fireElem(id, hitArt, t, i * 0.3)); storm = null; }
      if (d.attack === 'combo') comboGo(hitArt, n === 'cancel', t);
      if (d.attack === 'lunge' && st[d.owner]) skimGo(d.owner, hitArt, n === 'cancel', t);
      if (d.attack === 'slam') { if (slam && slam.variant === 'lunge') lungeAll(hitArt, n === 'cancel', t); else breakWave(hitArt, n === 'cancel', t); }
    }
    if (n === 'sever') sever(d.head, t);
    if (n === 'emerge') txEmerge[d.head] = t + 1.0;   // it comes out 1 s into the phase cutscene (txFrame)
    if (n === 'regrow') { const s = st[d.head]; if (s) { s.up = true; s.grow = 0; s.down = 0; s.act = null; heads[d.head].g.visible = true; regrowFx(d.head); } }
    if (n === 'neck') neckOpen = !!d.on;
    if (n === 'phase') { if (TX_LEN[d.n] && !dead) txStart(d.n, t); else { roarT = t; ctx.sfx('roar'); } }
    if (n === 'hit') {
      const id = d.at && d.at.startsWith('head:') ? d.at.slice(5) : null;
      const imp = Math.min(2.4, 0.35 + (d.amount || 0) * 0.012) * (d.crit ? 1.5 : 1);
      if (id && st[id]) { st[id].kbV += imp * 2.2; st[id].flash = Math.max(st[id].flash, d.crit ? 0.9 : 0.4); }
      // the bot's counter after a dodged combo or skim: a cyan streak into the head
      if (id && st[id] && d.src === 'counter' && st[id].up) { ctx.artAim(v1); faceWorld(id, v2); K.fx.beam(v1, v2, '#3ee6ff', 0.4, 0.3, { grow: 0.06 }); K.fx.burst(v2, 60, '#bff6ff', { speed: 14, g: 4, life: 0.5, size: 0.3 }); K.fx.light(v2, '#3ee6ff', 60, 5); ctx.juice.shake(0.5); }
      else for (const k in st) st[k].kbV += imp * 0.5;
      if (d.crit || d.src === 'sever' || d.src === 'counter') bigFlash = d.src === 'counter' ? 1 : 0.6;
    }
    if (n === 'win') { clashStop(); streams.length = 0; weaves.length = 0; for (const id in st) st[id].wasCut = !st[id].up; dead = true; deadT = fin ? 2.3 : 0; for (const id in st) endAct(st[id], st[id].act === 'finHold' ? 'finHold' : null, t); if (slam) { if (slam.mark) slam.mark.off(); slam = null; } }
    // the stagger: everything it was doing stops, every head comes back for a last stand, they reel and slump
    if (n === 'stagger') {
      stagT = t;
      for (const id in st) { const h = st[id]; endAct(h, null, t); h.lunge = false; h.biteFix = null; h.strikeT = -1; if (h.beam) { h.beam.t = h.beam.life; h.beam = null; } h.kbV += 5; h.flash = 1; if (!h.up) { h.up = true; h.grow = 0; h.down = 0; heads[id].g.visible = true; regrowFx(id); } }
      bolts.length = 0; streams.length = 0; weaves.length = 0; combo = null; storm = null; clashStop();
      if (slam) { if (slam.mark) slam.mark.off(); slam = null; }
      wave = null; waveMesh.visible = false;
      ctx.sfx('roar');
    }
    if (n === 'finisherBeat') finBeat(d.beat, t, d.skip);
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
  // ---------- the elements (5 Dec 2026, Gid: "each one has a different element. fire electric water") ----------
  // Root breathes fire, Fork lightning and Patch a water jet, each a stream out of the jaws for most of a second. A storm
  // is every head's stream one after another; the bite combo, the skim and the Clash are below
  const ELEM = { root: 'fire', fork: 'shock', patch: 'water' };
  const FIRE = ['#fff2c0', '#ffc050', '#ff8a2a', '#ff4a1a'].map(h => C(h)), WATER = [C('#e8fbff'), C('#8fe4ff'), C('#38c8ff')];
  const streams = [];   // { id, el, to, hit, t0, len, started, pts, cutAt, beam }
  // the lightning: thin glowing bars along a jagged path, cut again every few frames
  const ZN = 160;
  const zapMesh = new THREE.InstancedMesh(K.own(new THREE.BoxGeometry(1, 1, 1).translate(0, 0, 0.5)), K.glow('#e6dcff', 3.4), ZN);
  zapMesh.frustumCulled = false; zapMesh.count = 0; group.add(zapMesh);
  const zv = new V(), zw = new V(), zn = new V(), zm = new THREE.Matrix4(), zq = new Q(), zs = new V(), ZF = new V(0, 0, 1);
  let zi = 0;
  function zapBar(a, b, w) {
    if (zi >= ZN) return;
    zw.copy(b).sub(a); const l = zw.length(); if (l < 1e-3) return;
    zq.setFromUnitVectors(ZF, zw.multiplyScalar(1 / l)); zm.compose(a, zq, zs.set(w, w, l)); zapMesh.setMatrixAt(zi++, zm);
  }
  // a jagged path from a to b: n points, each pushed off the line, most in the middle
  function zapPath(a, b, n, amp, out) {
    out.length = 0; zn.copy(b).sub(a); const side = new V(-zn.z, 0, zn.x).normalize(), up = new V().crossVectors(zn, side).normalize();
    for (let k = 0; k <= n; k++) { const u = k / n, m = Math.sin(u * Math.PI) * amp; out.push(a.clone().lerp(b, u).addScaledVector(side, rnd(-m, m)).addScaledVector(up, rnd(-m, m) * 0.7)); }
    return out;
  }
  function fireElem(id, hitArt, t, delay = 0) {
    const s = st[id]; if (!s || !s.up) return;
    const to = hitArt ? ctx.artAim(new V()) : ctx.shieldAt(new V());
    s.fireAt = hitArt ? 'art' : 'shield';
    streams.push({ id, el: ELEM[id], to, hit: hitArt, t0: t + delay, len: ELEM[id] === 'shock' ? 0.7 : 0.9, started: false, pts: [], br: [], cutAt: 0, beam: null });
  }
  function updateStreams(t, dt) {
    zi = 0;
    for (let i = streams.length - 1; i >= 0; i--) {
      const S = streams[i];
      if (S.el === 'sky') {
        if (t - S.t0 > S.len) { streams.splice(i, 1); continue; }
        if (t >= S.cutAt) { S.cutAt = t + 0.04; zapPath(S.a, S.b, 14, Math.min(4, S.a.distanceTo(S.b) * 0.12), S.pts); }
        if (t < S.t0) continue;
        for (let k = 0; k < S.pts.length - 1; k++) zapBar(S.pts[k], S.pts[k + 1], S.w || 0.35);
        continue;
      }
      const s = st[S.id];
      if (t < S.t0) continue;
      if (!s.up) { if (S.beam) S.beam.t = S.beam.life; streams.splice(i, 1); continue; }
      if (S.hit) ctx.artAim(S.to);
      mouthWorld(S.id, v1);
      if (!S.started) {
        S.started = true; endAct(s, 'fire', t); s.kbV += S.hit ? 0.6 : 3;
        const col = S.el === 'fire' ? '#ff5a14' : S.el === 'water' ? '#8fe4ff' : '#cbb8ff';
        if (S.el !== 'shock') { const bm = S.beam = K.fx.beam(v1, S.to, col, S.el === 'water' ? 1.35 : 0.45, S.len, { grow: 0.12, follow: (a, b) => { if (!s.up) { bm.t = bm.life; return; } mouthWorld(S.id, a); b.copy(S.to); } }); }
        K.fx.burst(v1, 40, col, { speed: 9, g: 2, life: 0.35, size: 0.3 });
        ctx.sfx(S.el === 'shock' ? 'thunder' : S.el === 'water' ? 'splash' : 'spit');
      }
      const u = (t - S.t0) / S.len;
      if (u >= 1) { streams.splice(i, 1); continue; }
      const dir = v2.copy(S.to).sub(v1), L = dir.length(); dir.multiplyScalar(1 / Math.max(1e-3, L));
      const reach = Math.min(1, (t - S.t0) / 0.12), end = v3.copy(v1).addScaledVector(dir, L * reach), on = reach >= 1;
      if (S.el === 'fire') {
        // a roaring cone: flames thrown from the jaws that swell, redden and rise as they go
        for (let k = Math.round(dt * 520); k > 0; k--) {
          vS.copy(dir).multiplyScalar(rnd(24, 32)).add(v4.set(rnd(-3.5, 3.5), rnd(-2.5, 3.5), rnd(-3.5, 3.5)));
          K.fx.spark(v1, vS, FIRE[Math.floor(Math.random() * 4)], { size: rnd(0.4, 0.7), end: rnd(2.0, 3.0), life: Math.min(0.6, L / 26 + 0.12), drag: 0.6, g: -4, k: 1.4 });
        }
        if (on && Math.random() < dt * 30) K.fx.burst(S.to, 6, FIRE[Math.floor(Math.random() * 4)], { speed: 7, g: -3, life: 0.6, size: 0.6, end: 0.1, up: 1.5 });
        if (on) K.fx.light(S.to, '#ff7a2a', 50, 10);
      } else if (S.el === 'water') {
        // a jet: spray peeling off along it and a burst of water where it hits
        for (let k = Math.round(dt * 160); k > 0; k--) {
          vS.copy(v1).lerp(end, Math.random());
          K.fx.spark(vS, v4.set(rnd(-3, 3), rnd(0, 4), rnd(-3, 3)), WATER[Math.floor(Math.random() * 3)], { size: rnd(0.15, 0.35), life: 0.6, g: 16, drag: 0.5, floor: 0.05 });
        }
        if (on) K.fx.burst(S.to, Math.round(dt * 90) + 1, WATER[Math.floor(Math.random() * 3)], { speed: 11, g: 14, life: 0.7, size: 0.35, up: 2, spread: 0.6, floor: 0.05 });
      } else {
        // lightning: a main bolt and a branch, cut again every 50 ms, flickering
        if (t >= S.cutAt) {
          S.cutAt = t + 0.05; zapPath(v1, end, 10, Math.min(2.2, L * 0.09), S.pts);
          const j = 2 + Math.floor(Math.random() * 5), b0 = S.pts[j];
          zapPath(b0, v4.copy(b0).add(vS.set(rnd(-4, 4), rnd(-3, 2), rnd(-1, 3))), 4, 0.6, S.br);
          if (on) { K.fx.burst(S.to, 14, Math.random() < 0.5 ? '#ffffff' : '#cbb8ff', { speed: 14, g: 3, life: 0.25, size: 0.22 }); K.fx.light(S.to, '#b49cff', 70, 12); }
        }
        if (Math.random() < 0.85) {
          for (let k = 0; k < S.pts.length - 1; k++) zapBar(S.pts[k], S.pts[k + 1], 0.26);
          for (let k = 0; k < S.br.length - 1; k++) zapBar(S.br[k], S.br[k + 1], 0.12);
        }
      }
      if (on && !S.boom) {
        S.boom = true;
        const col = S.el === 'fire' ? '#ff6a2a' : S.el === 'water' ? '#8fe4ff' : '#b49cff';
        K.fx.shock(S.to, C(S.hit ? '#ff4d5e' : col), 0.5, S.hit ? 5 : 6, 0.45, { flat: false, face: ctx.camPos });
        if (!S.hit) K.fx.burst(S.to, 50, col, { speed: 15, g: 6, life: 0.5, size: 0.3, dir: v4.set(0, 0.4, -0.6), dirK: 0.7 });
        ctx.juice.shake(S.hit ? 0.5 : 0.25);
      }
    }
    zapMesh.count = zi; zapMesh.instanceMatrix.needsUpdate = true;
  }

  // ---------- the bite combo: the heads strike in turn, the bot sidestepping each ----------
  let combo = null;   // { seq, heads }
  const weaves = [];   // the bot's sidesteps, timed to the bites: { at, side }
  function comboGo(hitArt, cancelled, t) {
    if (!combo) return;
    const ids = [...new Set(combo.seq)];
    if (cancelled) { for (const id of ids) if (st[id].act === 'bite') { endAct(st[id], 'reel', t); st[id].lunge = false; } combo = null; return; }
    for (const id of ids) { const h = st[id]; if (h.up) { h.act = 'combo'; h.actT = t; h.lunge = false; h.hits = []; } }
    combo.seq.forEach((id, i) => {
      const h = st[id], tS = t + 0.08 + i * 0.36, last = i === combo.seq.length - 1;
      if (!h.up || !h.hits) return;
      h.hits.push({ t: tS, track: hitArt && last, fix: null, done: false, last });
      if (!(hitArt && last)) weaves.push({ at: tS - 0.05, side: i % 2 ? 1 : -1 });
    });
    ctx.sfx('snap');
    combo = null;
  }

  // ---------- the skim: a head drops to the water and shoots in low along it ----------
  function skimGo(id, hitArt, cancelled, t) {
    const s = st[id]; if (!s || s.act !== 'skim') return;
    if (cancelled || !s.up) { endAct(s, 'reel', t); return; }
    s.skimT = t; s.skimHit = hitArt; s.skimTo = ctx.artAim(new V()); s.skimTo.y = 1.3; s.fired = false;
    ctx.sfx('lunge');
  }

  // ---------- the Clash (phase 3): all three heads breathe on one point and Art's bot fires back ----------
  let clashV = null;   // { t0, live, len, heads, pos, C, beams, bot, end, endT, won }
  // its shot: side on to the line from the bot to the heads, low, so the three beams come in from one side of the frame and
  // the bot's from the other, with a slow push in on the knot
  const cA = new V(), cB = new V(), cR = new V();
  const shots = {
    // the cutscenes: on the socket the new head comes out of, then wide as it roars
    hyTx2: { pri: 5, free: true, parts: [{ len: 3.4, fov: 50, omega: 3.5, pose: (c, out) => {
      const W = txCam.copy(DEF.fork.base).add(body.position).sub(BODY);
      out.pos.copy(W).add(cA.set(-12, 3, 20)); out.look.copy(W).add(cA.set(0, 4, 0));
      if (st.fork.up) out.look.lerp(st.fork.pos, smooth(clamp((c.u - 0.3) / 0.4, 0, 1)) * 0.7);
    } }] },
    hyTx3: { pri: 5, free: true, parts: [{ len: 3.8, fov: 56, omega: 3, pose: (c, out) => {
      // from high on one side, above the bots and anything dropped round them
      out.pos.set(BODY.x + 24, 10, BODY.z + 24 - 3 * clamp(c.u, 0, 1)); out.look.set(BODY.x, 7, BODY.z + 1);
    } }] },
    hyClash: { pri: 4, duringThreat: true, parts: [{ len: 6, fov: 44, omega: 3, pose: (c, out) => {
      ctx.artAim(cA); cB.copy(st.root.up ? st.root.pos : BODY);
      const mid = out.look.copy(cA).lerp(cB, 0.5); mid.y = Math.max(4, mid.y);
      cR.copy(cB).sub(cA).setY(0).normalize(); cR.set(-cR.z, 0, cR.x); if (cR.x < 0) cR.negate();
      out.pos.copy(mid).addScaledVector(cR, 24 - 4 * clamp(c.u, 0, 1)); out.pos.y = mid.y + 1.5; out.pos.z += 4;
    } }] },
  };
  function clashStart(d, t) {
    clashV = { t0: t, live: t + d.ms / 1000, len: d.len / 1000, heads: d.heads || ['root', 'fork', 'patch'], pos: 0, C: new V(), M: new V(), beams: {}, bot: null, end: false, endT: 0, won: null };
    for (const id of clashV.heads) { const h = st[id]; if (h.up) { endAct(h, null, t); startAct(h, 'breath', d.ms + d.len, t); h.clash = true; } }
    if (ctx.bot) ctx.bot.goTo({ x: 0, z: 14.5, lift: 1.8 });
    shots.hyClash.parts[0].len = (d.ms + d.len) / 1000 + 1.8; if (ctx.want) ctx.want('hyClash');
    roarT = t; ctx.sfx('roar'); ctx.juice.shake(0.4);
  }
  function clashFrame(t, dt) {
    const c = clashV;
    if (t < c.live) return;
    // where the beams meet: between the heads' mouths and the bot, pushed toward whoever is losing
    c.M.set(0, 0, 0); let n = 0;
    for (const id of c.heads) if (st[id].up) { c.M.add(mouthWorld(id, v1)); n++; }
    if (!n) return;
    c.M.multiplyScalar(1 / n);
    ctx.artAim(v2);
    let k = 0.5 + c.pos * 0.38;
    if (c.end) { const e = clamp((t - c.endT) / 0.3, 0, 1); k = c.won ? 0.88 + 0.14 * e : 0.12 * (1 - e); }
    c.C.copy(v2).lerp(c.M, clamp(k, 0, 1.02));
    const col = { root: '#ff8a2a', fork: '#b49cff', patch: '#5fd8ff' };
    if (!c.started) {
      c.started = true;
      for (const id of c.heads) {
        const h = st[id]; if (!h.up) continue;
        endAct(h, 'fire', t); h.actT = t + c.len - 0.75; h.fireAt = 'clash';
        mouthWorld(id, v1);
        const bm = c.beams[id] = K.fx.beam(v1, c.C, col[id], 0.9, c.len + 1.2, { grow: 0.15, follow: (a, b) => { if (!h.up || !clashV) { bm.t = bm.life; return; } mouthWorld(id, a); b.copy(clashV.C); } });
      }
      const bb = c.bot = K.fx.beam(v2, c.C, '#3ee6ff', 1.2, c.len + 1.2, { grow: 0.15, follow: (a, b) => { if (!clashV) { bb.t = bb.life; return; } ctx.artAim(a); b.copy(clashV.C); } });
      ctx.sfx('boom'); ctx.juice.shake(0.6);
    }
    // the contact: a churning knot of every element and the bot's cyan
    for (let j = Math.round(dt * 220); j > 0; j--) {
      const cc = Math.random() < 0.35 ? '#3ee6ff' : Object.values(col)[Math.floor(Math.random() * 3)];
      K.fx.spark(c.C, v4.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize().multiplyScalar(rnd(6, 18)), C(cc, 1.6), { size: rnd(0.2, 0.45), life: rnd(0.25, 0.5), g: 2, drag: 1.5 });
    }
    if (Math.random() < dt * 8) K.fx.shock(c.C, C('#ffffff'), 0.4, rnd(3, 5), 0.3, { flat: false, face: ctx.camPos, w: 0.2 });
    K.fx.light(c.C, '#ffffff', 60 + Math.sin(t * 40) * 20, 10);
    ctx.juice.shake(0.08);
    for (const id of c.heads) if (st[id].up) { st[id].kbV += (c.pos > 0 ? 2.4 : 0.6) * dt * 10 * Math.max(0, c.pos); st[id].flash = Math.max(st[id].flash, 0.2 + Math.max(0, c.pos) * 0.5); }
    if (c.end && t - c.endT > 0.35 && !c.boomed) {
      c.boomed = true;
      if (c.won) {
        // the bot's beam drives back through the knot into the heads
        for (const id of c.heads) { const h = st[id]; if (!h.up) continue; faceWorld(id, v1); K.fx.burst(v1, 90, col[id], { speed: 16, g: 6, life: 0.8, size: 0.4 }); K.fx.burst(v1, 40, '#3ee6ff', { speed: 20, g: 4, life: 0.5, size: 0.3 }); K.fx.light(v1, '#3ee6ff', 70, 4); h.kbV += 7; h.flash = 1; endAct(h, 'reel', t); }
        bigFlash = 1; ctx.juice.shake(1.2); ctx.juice.stop(120); ctx.sfx('sever');
      } else {
        ctx.artAim(v1); K.fx.burst(v1, 120, '#ffffff', { speed: 18, g: 6, life: 0.7, size: 0.4 }); K.fx.shock(v1, C('#ff4d5e'), 0.6, 8, 0.5, { flat: false, face: ctx.camPos }); ctx.juice.shake(1);
        for (const id of c.heads) if (st[id].up) endAct(st[id], null, t);
      }
      for (const b of [...Object.values(c.beams), c.bot]) if (b) b.t = Math.max(b.t, b.life - 0.3);
      if (ctx.bot) ctx.bot.goTo(null);
      clashV = null;
    }
  }
  function clashStop() {
    if (!clashV) return;
    for (const b of [...Object.values(clashV.beams), clashV.bot]) if (b) b.t = b.life;
    if (ctx.bot) ctx.bot.goTo(null);
    for (const id in st) st[id].clash = false;
    clashV = null;
  }

  // ---------- the arena by phase: rain from phase 2, a storm with lightning and embers in phase 3 ----------
  let skyF = 0, nextStrike = 0;
  function weather(t, dt) {
    if (phaseN >= 2 && !dead) {
      const n = Math.round(dt * (phaseN >= 3 ? 260 : 130));
      for (let k = 0; k < n; k++) K.fx.spark(v1.set(rnd(-34, 34), 26, rnd(-40, 24)), v2.set(-3, -42, 1), C('#9fd8ff', 0.9), { size: 0.12, end: 0.12, life: 0.7, g: 0, drag: 0, floor: 0.1 });
      if (Math.random() < dt * (phaseN >= 3 ? 25 : 10)) K.fx.burst(v1.set(rnd(-26, 26), 0.1, rnd(-30, 20)), 3, '#cfefff', { speed: 2.5, up: 2, g: 10, life: 0.3, size: 0.15, floor: 0.05 });
    }
    if (phaseN >= 3 && !dead) {
      if (Math.random() < dt * 14) K.fx.spark(v1.set(rnd(-24, 24), 0.3, rnd(-30, 16)), v2.set(rnd(-0.5, 0.5), rnd(1.5, 3), rnd(-0.5, 0.5)), C(Math.random() < 0.5 ? '#ff8a3a' : '#ffcf6a', 1.4), { size: rnd(0.12, 0.25), life: rnd(1.6, 2.8), g: -0.3, drag: 0.4 });
      if (t >= nextStrike) {
        nextStrike = t + rnd(3, 7);
        skyF = 1; ctx.sfx('thunder');
        // a bolt into the sea well behind the Hydra
        const a = v1.set(rnd(-30, 30), 40, rnd(-60, -35)), b = v2.copy(a).setY(0); b.x += rnd(-6, 6);
        streams.push({ id: '_sky', el: 'sky', t0: t, len: 0.25, a: a.clone(), b: b.clone(), pts: [], br: [], cutAt: 0 });
      }
    }
    skyF = Math.max(0, skyF - dt * 2.5);
    ctx.skyFlash = skyF;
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
  // a head arriving with its phase (5 Dec 2026): water bursts out of its socket and it grows out of it, roaring
  function emergeFx(id, t) {
    const D = DEF[id]; if (!D) return;
    v1.copy(D.base).add(body.position).sub(BODY);
    K.fx.burst(v1, 120, '#cfefff', { speed: 16, up: 4, g: 14, life: 1.2, size: 0.45, spread: 2.5, floor: 0.05 });
    K.fx.burst(v1, 60, HC[id], { speed: 12, g: 6, life: 0.8, size: 0.35 });
    K.fx.shock(v2.copy(v1).setY(0.1), C('#cfefff'), 1, 10, 0.8); K.fx.light(v1, HC[id], 60, 4);
    ctx.juice.shake(0.6); ctx.sfx('roar'); ctx.sfx('splash');
  }
  // ---------- the phase cutscenes (5 Dec 2026, Gid: "the different phases of the bosses and transitions") ----------
  // The fight waits TX_LEN seconds (superboss.js phaseTx) while one plays:
  //   to phase 2  Root roars, the hull shudders and sparks spit from the empty socket, then Fork tears out of it with
  //               lightning arcing off it and roars a bolt up into the sky
  //   to phase 3  the hull heaves up out of the water, Patch bursts out of its socket in a column of water, and all three
  //               heads roar together as the storm breaks
  // The new head comes out 1 s in (txEmerge holds it back till then). window.__hydraTx = n plays one for review clips
  const TX_LEN = { 2: 3.4, 3: 3.8 };
  let txV = null, txLift = 0;
  const txEmerge = {};
  const txCam = new V();
  function txStart(n, t) {
    txV = { n, t0: t, len: TX_LEN[n], id: n === 2 ? 'fork' : 'patch', beats: {} };
    txEmerge[txV.id] = t + 1.0;
    for (const id in st) if (st[id].up) { const h = st[id]; if (h.mark) { h.mark.off(); h.mark = null; } if (h.orb) { h.orb.pop(); h.orb = null; } h.act = null; }
    streams.length = 0; combo = null; storm = null; weaves.length = 0; clashStop();
    if (ctx.want) ctx.want(n === 2 ? 'hyTx2' : 'hyTx3');
  }
  function txFrame(t, dt) {
    const x = txV, s = t - x.t0, B = x.beats, once = k => (B[k] ? false : (B[k] = true));
    x.e = s;
    const W = v1.copy(DEF[x.id].base).add(body.position).sub(BODY);
    if (x.n === 2) {
      if (s < 1.0) {
        bodyShake = Math.max(bodyShake, 0.6 * s);
        if (s > 0.3 && Math.random() < dt * 30) K.fx.burst(W, 4, Math.random() < 0.5 ? '#ffffff' : HC.fork, { speed: 9, g: 8, life: 0.4, size: 0.2 });
        if (s > 0.5 && Math.random() < dt * 12) streams.push({ id: '_sky', el: 'sky', t0: t, len: 0.12, a: W.clone(), b: W.clone().add(v2.set(rnd(-4, 4), rnd(1, 5), rnd(-2, 3))), pts: [], br: [], cutAt: 0, w: 0.12 });
      }
      if (s > 1.0 && once('out')) { emergeFx('fork', t); bigFlash = 0.6; }
      if (s > 1.0 && s < 2.4 && Math.random() < dt * 16) {
        const f = st.fork.up ? mouthWorld('fork', v2) : W;
        streams.push({ id: '_sky', el: 'sky', t0: t, len: 0.14, a: f.clone(), b: f.clone().add(v3.set(rnd(-6, 6), rnd(-3, 6), rnd(-2, 5))), pts: [], br: [], cutAt: 0, w: 0.14 });
      }
      if (s > 2.1 && once('roar')) {
        roarT = t; ctx.sfx('roar'); ctx.sfx('thunder'); ctx.juice.shake(0.9); skyF = 1;
        if (st.fork.up) { const f = mouthWorld('fork', v2); streams.push({ id: '_sky', el: 'sky', t0: t, len: 0.6, a: f.clone(), b: f.clone().add(v3.set(rnd(-3, 3), 34, -14)), pts: [], br: [], cutAt: 0, w: 0.4 }); }
      }
    } else {
      txLift = 3.2 * smooth(s / 1.1) * (1 - smooth((s - (x.len - 0.7)) / 0.7));
      bodyShake = Math.max(bodyShake, s < 1.2 ? 0.5 : 0);
      if (s < 1.6 && Math.random() < dt * 60) K.fx.spark(v2.copy(body.position).add(v3.set(rnd(-9, 9), rnd(1, 4), rnd(-6, 8))), v3.set(rnd(-1, 1), rnd(-2, 0), rnd(-1, 1)), C('#cfefff'), { size: rnd(0.2, 0.4), life: 0.8, g: 18, floor: 0.05 });
      if (s > 1.0 && once('out')) { emergeFx('patch', t); bigFlash = 0.5; }
      if (s > 1.0 && s < 2.1) for (let k = Math.round(dt * 260); k > 0; k--) K.fx.spark(W, v2.set(rnd(-2.5, 2.5), rnd(18, 30), rnd(-2.5, 2.5)), Math.random() < 0.5 ? C('#e8fbff') : C('#5fd8ff'), { size: rnd(0.3, 0.6), life: 1.2, g: 22, floor: 0.05 });
      if (s > 2.2 && once('roar')) {
        roarT = t; ctx.sfx('roar'); ctx.sfx('thunder'); ctx.juice.shake(1.1); skyF = 1; bigFlash = 0.6;
        for (let k = 0; k < 3; k++) { const a = v2.set(rnd(-30, 30), 40, rnd(-55, -30)); streams.push({ id: '_sky', el: 'sky', t0: t + k * 0.18, len: 0.3, a: a.clone(), b: a.clone().setY(0), pts: [], br: [], cutAt: 0 }); }
      }
    }
    if (s > x.len) txV = null;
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
  // racks and broken pillars round the pit, as [x, z] (filled where the props are built): the shots keep them out of view
  const obst = [];
  // the landing shot's camera: 12 out from the landing spot, low, on the first bearing (straight out from the Hydra, then
  // swinging either way) with no rack or pillar within 14 units inside a 38 degree cone toward the look, and the bot 8 to
  // 26 degrees left of the middle of the frame (the stream overlays are on the right)
  function pickBehind() {
    const L = fin.land, look = new V(); cutAt(look); look.lerp(L, 0.25); look.y = Math.max(look.y, 5.6);
    D2c.set(L.x, 0, L.z - BODY.z).normalize();
    let best = null, bestS = -1e9;
    for (const a of [0, 0.3, -0.3, 0.6, -0.6, 0.9, -0.9, 1.2, -1.2]) {
      const pos = new V(Math.cos(a) * D2c.x - Math.sin(a) * D2c.z, 0, Math.sin(a) * D2c.x + Math.cos(a) * D2c.z).multiplyScalar(12).add(L); pos.y = 3.4;
      const fwd = look.clone().sub(pos).setY(0).normalize();
      let clear = Math.abs(pos.x) < 16.5 && pos.z > -36 && pos.z < 4;
      for (const [x, z] of obst) { const ox = x - pos.x, oz = z - pos.z, d = Math.hypot(ox, oz); if (d < 14 && (ox * fwd.x + oz * fwd.z) / d > 0.79) clear = false; }
      // the bot's bearing off the middle of the frame: + is to the left (the screen's right is (-fwd.z, fwd.x))
      const bx = L.x - pos.x, bz = L.z - pos.z, off = Math.atan2(-(bx * -fwd.z + bz * fwd.x), bx * fwd.x + bz * fwd.z);
      const sc2 = (clear ? 100 : 0) + (off > 0.14 && off < 0.45 ? 20 : off > 0 ? 8 : 0) - Math.abs(a) * 4;
      if (sc2 > bestS) { bestS = sc2; best = { pos, look: look.clone(), fwd: fwd.clone() }; }
    }
    return best;
  }
  const D2c = new V();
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
      hyBlast: { fov: 46, omega: 3, pose: (c, out) => {
        // side on to the beam from the front of the arena, picked once (v4b: from the other side the camera sat inside the
        // hull's coils and hid the head). Close enough that the head reads large, the bot at the frame's edge, the look
        // nearer the head so its knock-off is the middle of the shot
        P2.copy(st[far].up ? st[far].pos : st[far].fallP);
        if (!fin.blastCam) {
          H2.copy(st[far].pos); const L = Math.max(8, H2.distanceTo(c.bot));
          D2.copy(H2).sub(c.bot).setY(0).normalize(); R2.set(-D2.z, 0, D2.x); if (R2.z < 0) R2.negate();
          fin.blastCam = { R: R2.clone(), L, mid: c.bot.clone().lerp(H2, 0.85) };
        }
        const B = fin.blastCam, k = Math.min(1, c.e * 0.25);
        out.look.copy(B.mid); out.look.y = Math.max(c.bot.y, P2.y - 0.6);
        out.pos.copy(B.mid).addScaledVector(B.R, B.L * (1.6 - k * 0.12)); out.pos.y = out.look.y + 0.4; } },
      // the tackle: low from the near side, the bot driving into the head
      hyTackle: { fov: 46, omega: 4, pose: (c, out) => { P2.copy(DEF[near].rest); out.pos.set(P2.x + side * 9, P2.y - 3, P2.z + 17); out.look.copy(c.bot).lerp(st[near].pos, 0.5); } },
      // the blade: close on the bot's right side, so the blade grows out of its fist toward Root
      hyBlade: { fov: 42, pose: (c, out) => { toBoss(c); out.pos.copy(c.bot).addScaledVector(R2, 8.5).addScaledVector(D2, -1.6 + c.e * 0.6); out.pos.y = c.bot.y + 0.4; out.look.copy(c.bot).addScaledVector(D2, 2.4).addScaledVector(R2, 0.8); out.look.y += 1.4; } },
      // the wind-up: over the bot's left shoulder, Root coiling in the background and the blade drawn back past the bot
      hyLunge: { fov: 46, omega: 2.5, pose: (c, out) => {
        toBoss(c); H2.copy(st.root.pos);
        // (1 Dec, critic: the bot was small and cut off at the frame's edge): closer, the look nearer the bot and raised so
        // the bot and its raised blade sit whole in the frame, the bot about a third of its height, Root behind
        const pick = sg => { out.pos.copy(c.bot).addScaledVector(D2, -3.2).addScaledVector(R2, sg * 10); out.pos.y = c.bot.y + 0.6; out.look.copy(c.bot).lerp(H2, 0.28); out.look.y = c.bot.y + 1.7; };
        pick(1); B2.copy(out.look).sub(out.pos); P2.set(-B2.z, 0, B2.x);   // the screen's right
        if (P2.dot(H2.clone().sub(out.pos)) > 0) pick(-1);
        out.pos.addScaledVector(D2, c.e * 0.5); } },
      // the cut, side on to the neck: the cut's plane is edge on from here, so the cut-in's slash and the glowing cut lie
      // along the same slanted line; the bot crosses the frame through it
      // the stroke (1 Dec, v4b notes): from behind the bot, over its right shoulder, looking along the blade into the neck,
      // so the point of the blade sweeps across the frame from upper right to lower left along the cut's line
      hyCut: { fov: 50, omega: 6, pose: (c, out) => {
        const K2 = fin.cutCam; ct(P2);
        if (!K2) { out.look.copy(P2); out.pos.copy(c.bot).add(v4.set(0, 2, 8)); return; }
        const reach = 7.3;
        // (behind the bot at its height, the bot hid the neck: now up and out to its right, the bot low on the left, the neck
        // and Root's open jaws on the right)
        // (1 Dec 18:06: from above, Root's lunging head hung right over the bot and hid it) low and out to the bot's right,
        // looking up: the bot and its blade low in the frame, Root's open jaws above it, the neck on the right
        out.pos.copy(K2.P).addScaledVector(K2.a, -(reach + 3.5 - Math.min(0.8, c.e * 0.5))).addScaledVector(K2.right, 14); out.pos.y = K2.P.y - 3.2;
        out.look.copy(K2.P).addScaledVector(K2.a, -4); out.look.y = K2.P.y + 0.4; } },
      // the bot lands behind the Hydra (stage 2: the old shot sat beside a broken pillar that filled half the frame). Low,
      // out past the landing spot on a bearing picked once (pickBehind) so no rack or pillar stands in the view and the bot
      // sits left of the middle, clear of the stream overlays, looking up past it at the cut neck: the bot flies in toward
      // the camera, lands and turns under the Hydra's back
      hyBehind: { fov: 46, omega: 3, pose: (c, out) => {
        if (!fin.behind) fin.behind = pickBehind();
        out.pos.copy(fin.behind.pos).addScaledVector(fin.behind.fwd, c.e * 0.5); out.look.copy(fin.behind.look); } },
      // the cut neck: still for a beat with the cut glowing, then the upper part slides forward off the slant and falls.
      // Side on, where the cut is a slanted line and the slide crosses the frame toward the front; a slow push in
      hySlide: { fov: 54, omega: 2, pose: (c, out) => {
        ct(P2); H2.copy(heads.root.g.position);
        // the look follows the falling part down, but only so far: further, it tipped the frame into the hull's back
        // (1 Dec) the cut and the head both in the frame while it holds and slides, then the look follows the fall down
        out.look.copy(P2).lerp(H2, 0.5); out.look.y = Math.max(5.5, out.look.y - Math.max(0, c.e - 1.4) * 1.3);
        // from the side away from the bot (it stands across the pit, in the frame behind the neck), inside the racks round
        // the pit (from x 18 out), a little lower than the cut so the water it falls into stays in the frame
        out.pos.set(P2.x - side * (23 - Math.min(1.5, c.e * 0.4)), P2.y + 1.2, out.look.z + 3); } },
      // the blast: wide and low in front, the bot small behind the hull
      hyBoom: { fov: 54, omega: 1.5, pose: (c, out) => { out.look.set(0, 5, -9); out.pos.set(side * -7 + c.e * side * 1.2, 2.6 + c.e * 0.3, 30 - c.e * 0.8); } },
    };
    const away = new V(side * 5.5, 2.4, -26);
    fin.away = away;
    // where the bot lands behind the Hydra: far enough from the broken pillars at x -13 and 14 and from the tail that the
    // landing shot can see it clear of them on either side, hovering high enough that the side-on shot of the slide sees it
    // over the hull's back
    fin.land = new V(side * 2, 6.8, -24);
    // the timeline (scene seconds; slow motion, freezes and the cut-in stretch the real time to about 14 s)
    return {
      // the bot lands facing the camera and holds, no flip (1 Dec, Gid: it had its back to the camera under the card)
      victory: { still: true },
      len: 12.55, shots,
      beats: [
        // the blast (1 Dec 2026, Gid on v5: the beam "slowed down and lost its punch"): the far head holds still while the
        // bot takes a short charge, the side-on shot comes in, the beam crosses to the skull at full speed in 0.12 s, a
        // 3-frame hit-stop with a small flare at the contact and a camera kick, then the head is thrown off spinning with
        // debris, and the slow motion goes on that flight, not on the beam
        { at: 0, name: 'start', cam: 'hyOpen', music: 'cue', bot: { move: 'blast', to: head(far), track: out => (st[far].up ? out.copy(st[far].pos) : out), len: 1.15, beam: { w: 0.3, k: 0.3, ring: false, travel: 0.12 } } },
        { at: 0.45, name: 'aim', cam: 'hyBlast' },
        { at: 0.833, name: 'blastHit', stop: 100, shake: 0.6, sfx: 'finBlast' },
        { at: 0.85, name: 'blastBreak', shake: 0.4, sfx: 'sever', slow: [0.35, 1.3] },
        { at: 2.15, name: 'tackleGo', cam: 'hyTackle', bot: { move: 'tackle', to: head(near), len: 0.72 } },
        { at: 2.66, name: 'tackleHit', stop: 110, shake: 0.7, sfx: 'finTackle' },
        { at: 3.35, name: 'reset', bot: { move: 'dash', to: out => out.copy(st.root.pos).add(v1.set(side * 2.5, -3.6, 11)), stand: 0, len: 0.5 } },
        { at: 3.9, name: 'blade', cam: 'hyBlade', bot: { move: 'blade', to: head('root'), len: 1.0 } },
        // the wind-up: Root coils to strike while the bot draws the blade back over its right shoulder and sinks into it
        { at: 4.85, name: 'lunge', cam: 'hyLunge', slow: [0.55, 0.9], sfx: ['lunge', 'roar'], bot: { move: 'ready', to: head('root'), len: 0.85 } },
        // the bot flies past the neck on its own side (the neck between it and the camera), the blade sweeping through it
        // (1 Dec: a real stroke, Gid: "I did not notice any slashing motion"): it closes in with the blade drawn back, stops
        // and swings in place, the middle of the blade crossing the cut at 0.4 of the move, holds the follow-through, flies off
        { at: 5.7, name: 'slash', cam: 'hyCut', slow: [0.6, 0.4], bot: { move: 'slash', swing: true, plane: () => (fin.cut ? { a: fin.cut.a, b: fin.cut.b } : null), to: out => cutAt(out), end: away, side, len: 0.8 } },
        // the blade passes the neck at 0.4 of the slash: a freeze with the cut-in, then a held beat in slow motion
        { at: 6.03, name: 'cutHit', sfx: 'slashCut', shake: 0.45, stop: 90, slow: [0.14, 0.95], cutin: { ms: 420, color: '#bff6ff', line: () => (fin && fin.cut && necks.root.cutP ? { p: necks.root.cutP, n: fin.cut.n } : null) } },
        // it lands behind the Hydra, clear of the pillars, where the shot of the falling neck can still see it, putting the
        // blade away as it comes in (held out, it pointed at the landing shot's camera and covered the bot in a glare)
        { at: 6.75, name: 'behind', cam: 'hyBehind', bot: { move: 'land', to: out => out.copy(fin.land), len: 0.5, sheath: true } },
        { at: 7.45, name: 'turn', bot: { move: 'turn', len: 0.7 } },
        { at: 7.85, name: 'slide', cam: 'hySlide' },
        // the boom waits for the upper neck to hit the water (still 0.55 s, the slide 1.35 s, the fall about 1 s)
        // the bot rises as the Hydra blows, so its flight to the celebration clears the hull
        { at: 11.05, name: 'boom', cam: 'hyBoom', kill: true, shake: 0.5, bot: { move: 'rise', len: 1.3 } },
      ],
    };
  }
  const beamDir = new V();
  function finBeat(b, t, quiet) {
    if (!fin) return;
    const F2 = st[fin.far], N = st[fin.near], R = st.root;
    if (b === 'start') { F2.aimHold = true; F2.aimP = null; }
    if (b === 'start') { roarT = t; for (const id in st) { const h = st[id]; if (!h.up) { h.up = true; h.grow = 0.4; h.down = 0; heads[id].g.visible = true; } } }
    if (b === 'blastHit' && F2.up) {
      // the beam lands on the skull: it jolts back along the beam, flares and glows hot, sparks spray out the far side
      ctx.bot.at(v1); beamDir.copy(F2.pos).sub(v1).normalize(); fin.beamDir = beamDir.clone();
      F2.blastT = t; F2.kbV += 3.5; F2.flash = 0.45;   // (not a white flash: the head has to stay readable where the beam lands)
      K.fx.burst(F2.pos, 50, '#bff6ff', { speed: 13, g: 5, life: 0.6, size: 0.28, dir: beamDir, dirK: 1.1 });
      K.fx.burst(F2.pos, 24, HC[fin.far], { speed: 9, g: 6, life: 0.8, size: 0.3, dir: beamDir, dirK: 0.8 });
      K.fx.light(F2.pos, '#9feaff', 26, 5);
      // a small sharp flare where the beam meets the skull: a hot core in a thin cyan ring, no white-out
      v2.copy(F2.pos).addScaledVector(beamDir, -1.2);
      K.fx.spark(v2, v3.set(0, 0, 0), C('#e8fbff', 1.6), { size: 0.85, end: 0.05, life: 0.22, drag: 0 });
      K.fx.shock(v2, C('#3ee6ff', 0.8), 0.3, 2.6, 0.3, { flat: false, face: ctx.camPos, w: 0.25, k: 0.7 });
    }
    if (b === 'blastBreak' || (quiet && b === 'start')) {
      if (F2.up) {
        const bd = fin.beamDir || v2.set(-fin.side, 0.2, -0.4).normalize();
        sever(fin.far, t, true);
        F2.fallV.copy(bd).multiplyScalar(13).add(v4.set(DEF[fin.far].dir * 6, 10, -2)); F2.fallSpin.set(rnd(4, 6) * -fin.side, rnd(-2, 2), rnd(5, 7) * fin.side);
        // the neck parts under the skull: armour chunks, a spray of its own colour and a few white-hot sparks
        const nk = v3.set(0, -0.1, -1.6).applyMatrix4(heads[fin.far].g.matrixWorld);
        for (let i = 0; i < 12; i++) chunk(nk, v4.copy(bd).multiplyScalar(rnd(6, 13)).add(v1.set(rnd(-3, 3), rnd(3, 8), rnd(-3, 3))), 0.8);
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
      R.act = 'bite'; R.actT = t; R.actLen = 0.95; R.strikeT = t + 0.8; R.fired = false; R.biteFix = R.pos.clone().lerp(v1, 0.5); R.lungeHit = false; R.finLunge = true;
    }
    if (b === 'slash' || (quiet && !fin.cut)) {
      // the cut (1 Dec 2026, Gid's notes on v4b): Root is caught mid-lunge, jaws open at the bot, held there as the blade
      // goes through, and the cut's plane is the plane the blade sweeps, so the stroke, its trail, the glowing cut and the
      // cut-in's slash all lie on one oblique line. a: from the bot to the cut, level; the point of the blade travels from
      // upper right to lower left as seen from behind the bot, 40 degrees down from level
      ctx.bot.at(v2); R.act = 'finHold'; R.holdP = R.pos.clone(); R.flash = 1;
      tmpO.position.copy(R.pos); tmpO.lookAt(v2); R.holdQ = heads.root.g.quaternion.clone().slerp(tmpO.quaternion, 0.6);
      cutAt(v3); const a = v3.clone().sub(v2).setY(0).normalize(), right = new V().crossVectors(a, UP).normalize();
      const SL = 40 * Math.PI / 180, bDir = right.clone().multiplyScalar(-Math.cos(SL)).addScaledVector(UP, -Math.sin(SL)).normalize();
      const n = new V().crossVectors(a, bDir).normalize(); if (n.y < 0) n.negate();
      const d = new V(0, -1, 0).addScaledVector(n, n.y).normalize();
      fin.slashD = a.clone(); fin.flyDir = bDir.clone(); fin.cutCam = { a: a.clone(), right, P: v3.clone() };
      fin.cut = { u: CUT_U, t0: t, slideT: -1, off: new V(), v: new V(), spin: new V(), rot: new V(), n, d, tip: new V().crossVectors(n, d).normalize(), splashed: false, hit: false, a, b: bDir };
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
    phaseN = S.phase || 1;
    // the pit boils from phase 2; the kernel throws embers in phase 3
    if (phaseN >= 2 && !dead && !finishing) {
      steamT += dt * (phaseN >= 3 ? 34 : 18);
      while (steamT > 1) { steamT--; const a = rnd(0, Math.PI * 2), R = rnd(7, 16); v1.set(BODY.x + Math.cos(a) * R * 1.2, 0.2, BODY.z + Math.sin(a) * R * 0.7 + 2); K.fx.spark(v1, v2.set(rnd(-0.4, 0.4), rnd(1.5, 3.5), rnd(-0.4, 0.4)), C(phaseN >= 3 ? '#ffb38a' : '#cfefff', 0.35), { size: 1.1, end: 2.2, life: 1.6, g: -0.5, drag: 1.2 }); }
      if (phaseN >= 3 && Math.random() < dt * 22) { v1.copy(BODY).add(v2.set(rnd(-6, 6), rnd(1, 4.5), rnd(-2, 5))); K.fx.spark(v1, v2.set(rnd(-1.5, 1.5), rnd(4, 9), rnd(-1, 1)), C(Math.random() < 0.6 ? '#ff6a3d' : '#ffd28a', 1.6), { size: 0.25, life: 1.1, g: 3 }); }
    }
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
    // (5 Dec 2026, Gid: "really big differences") phase 2 it heaves itself higher out of the pit; phase 3 higher still
    bodyLift += (lift + (dead ? 0 : phaseN >= 3 ? 2.6 : phaseN === 2 ? 1.6 : 0) - bodyLift) * Math.min(1, dt * (Math.abs(lift) > 0.01 ? 14 : 1.5));
    // phase 3: the back plates blow off in turn over the burning hull, and cracks of fire open across the pit floor
    if (phaseN >= 3 && plateT < 0 && !dead) plateT = t;
    for (let k = 0; k < plateRows.length; k++) {
      const R = plateRows[k];
      if (plateT < 0 || t - plateT < k * 0.22) continue;
      if (R.t < 0) {
        R.t = t; R.v.set(rnd(-6, 6), rnd(11, 15), rnd(-9, -4)); R.w.set(rnd(-4, 4), rnd(-2, 2), rnd(-4, 4));
        v1.copy(R.c).add(body.position);
        K.fx.burst(v1, 80, '#ffb38a', { speed: 15, g: 10, life: 0.8, size: 0.35 }); K.fx.light(v1, '#ff7a3d', 55, 5); ctx.juice.shake(0.5); ctx.sfx('boom');
      }
      const age = t - R.t;
      R.v.y -= 22 * dt; R.g.position.addScaledVector(R.v, dt); R.g.rotation.x += R.w.x * dt; R.g.rotation.y += R.w.y * dt; R.g.rotation.z += R.w.z * dt;
      R.g.visible = age < 1.8; R.g.scale.setScalar(Math.max(0.01, 1 - smooth((age - 1.2) / 0.6)));
    }
    hullCracks.visible = plateT > 0 && !dead;
    if (hullCracks.visible) crackMatH.color.set('#ff7a3d').multiplyScalar((1.2 + Math.max(0, Math.sin(t * 2.3)) * 1.2) * clamp((t - plateT) / 1.2, 0, 1));
    bodyShake = Math.max(0, bodyShake - dt * 2.5);
    if (window.__hydraTx) { const n = window.__hydraTx; window.__hydraTx = 0; txStart(n, t); }
    if (txV) txFrame(t, dt); else txLift = 0;
    const sink = dead ? easeIn(clamp((deadT - 2.6) / 3, 0, 1)) * 9 : finishing ? 0.8 : 0;
    body.position.set(BODY.x + Math.sin(t * 40) * bodyShake * 0.25, BODY.y + breathe + bodyLift + txLift - sink - (finishing ? Math.sin(t * 2) * 0.2 : 0), BODY.z - rec * 0.6 - kb * 1.6);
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
    coreMat.color.copy(C(neckOpen || finishing ? '#ffffff' : phaseN >= 3 ? '#ff7a3d' : '#bfffe0', 1.4 * cK * (phaseN >= 3 && !neckOpen ? 1.4 + Math.sin(t * 11) * 0.3 : 1)));
    coreGem.rotation.set(t * 0.7, t * 1.1, 0);
    coreHalo.scale.setScalar(0.8 + chestOpen * 0.5 + (finishing ? 0.3 + Math.sin(t * 9) * 0.1 : 0) + deathGlow);
    coreShell.uniforms.uT.value = t; coreShell.uniforms.uC.value.copy(ctx.pal.a).multiplyScalar(1 + chestOpen + deathGlow * 2);
    // seams follow the phase colour; the hull cracks open with light as it dies
    const heat = dead ? smooth((deadT - 0.6) / 2.2) * (deadT < 6 ? 1 : 0) : finishing ? 0.25 + Math.sin(t * 6) * 0.08 : 0;
    for (const m of [hullMat, boneMat, hullPlateMat]) { m.userData.u.uSeam.value.copy(ctx.pal.a).multiplyScalar(m === hullMat ? 1.2 : 0.6); if (m === hullPlateMat) m.userData.u.uRim.value.setRGB(1, 1, 1).lerp(ctx.pal.a, 0.35).multiplyScalar(0.45); else m.userData.u.uRim.value.copy(ctx.pal.a).multiplyScalar(0.4); m.userData.u.uFlash.value = bigFlash * 0.5; m.userData.u.uHeat.value = heat; }
    hullLineMat.color.copy(phaseN >= 3 ? HOT : ctx.pal.a).multiplyScalar((1.6 + bigFlash * 2) * (phaseN >= 2 ? 1.3 + Math.max(0, Math.sin(t * (phaseN >= 3 ? 8 : 3))) * 0.8 : 1));
    // the stagger: the hull spits sparks from its seams
    if (finishing && Math.random() < dt * 14) { v1.copy(BODY).add(v2.set(rnd(-6, 6), rnd(0.5, 3.5), rnd(-2, 5))); K.fx.spark(v1, v2.set(rnd(-2, 2), rnd(2, 5), rnd(-1, 2)), C(Math.random() < 0.5 ? '#ffd28a' : '#cfefff', 1.4), { size: 0.22, life: 0.6, g: 12 }); }
    if (dead && deadT > 2.6 && !body.userData.boom) {
      body.userData.boom = true;
      core.getWorldPosition(v1);
      // (1 Dec, v4b notes: "the head keeps popping up") the stump of Root's neck, standing on the hull with its glowing face,
      // read as a head coming back through the blast and the celebration: the blast takes it apart, and it stays gone
      if (fin && necks.root.cutP) { fin.stumpGone = true; v4.copy(necks.root.cutP); for (let i = 0; i < 9; i++) chunk(v4, v3.set(rnd(-6, 6), rnd(6, 12), rnd(-4, 6)), 1.1); K.fx.burst(v4, 50, '#ff9a50', { speed: 12, g: 9, life: 0.9, size: 0.3 }); }
      // in the finisher the blast is crisp (1 Dec 2026, "no white-outs"): a thin coloured ring standing up and a dim one on
      // the water instead of the white dome that washed out half the frame, and a small flash
      K.fx.burst(v1, fin ? 140 : 220, '#ffffff', { speed: 26, g: 8, life: 1.4, size: fin ? 0.4 : 0.5 });
      K.fx.burst(v1, 120, ctx.pal.a, { speed: 16, g: 6, life: 1.8, size: 0.6 });
      if (fin) K.fx.shock(v1, C('#ff9a50', 0.7), 1, 16, 0.9, { flat: false, face: ctx.camPos, w: 0.6, k: 0.55 });
      else K.fx.shock(v1, C('#ffffff'), 1, 30, 1.1, { flat: false, face: ctx.camPos });
      K.fx.shock(v2.copy(v1).setY(0.1), fin ? C('#5fc8e8', 0.45) : ctx.pal.a, 2, fin ? 18 : 40, fin ? 1.0 : 1.4, fin ? { w: 0.6, k: 0.5 } : {});
      K.fx.light(v1, '#ffffff', fin ? 45 : 80, 1.8, 60);
      ctx.juice.shake(1); ctx.juice.stop(120); ctx.juice.flash(fin ? 0.2 : 0.6);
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
    // the elements' streams, the bot's sidesteps through a bite combo, the Clash and the weather
    weather(t, dt);
    updateStreams(t, dt);
    for (let i = weaves.length - 1; i >= 0; i--) if (t >= weaves[i].at) { if (ctx.bot && ctx.bot.weave) ctx.bot.weave('side', weaves[i].side); weaves.splice(i, 1); }
    if (clashV) { if (S.b && S.b.clash) clashV.pos = S.b.clash.pos; if (window.__hydraClashPos != null) clashV.pos = window.__hydraClashPos; clashFrame(t, dt); }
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
      // (5 Dec 2026, Gid: one head in phase 1, two in phase 2, three in phase 3) a head that hasn't come yet is nowhere:
      // no head, no neck, nothing for the other necks to keep clear of. When its phase comes it grows out of its socket
      if (!window.__hydraAllHeads && (phaseN < ARRIVE[id] || (txEmerge[id] && t < txEmerge[id])) && !dead) {
        s.up = false; s.absent = true; s.grow = 0; s.act = null; s.feint = -1; H.g.visible = false;
        const n = necks[id]; n.v.count = n.sp.count = n.ring.count = n.j.count = n.pi.count = 0;
        for (const L of lastNeck[id]) L.on = false;
        if (s.orb) { s.orb.pop(); s.orb = null; }
        continue;
      }
      if (s.absent) { s.absent = false; s.up = true; s.grow = 0; s.down = 0; H.g.visible = true; s.pos.copy(DEF[id].base).add(body.position).sub(BODY); }
      s.flash = Math.max(0, s.flash - dt * 4);
      s.kbV += (-s.kb * 60 - s.kbV * 9) * dt; s.kb = clamp(s.kb + s.kbV * dt, -0.4, 2.5);
      if (s.up) s.grow = Math.min(1, s.grow + dt * 1.5);
      const growE = ease(s.grow);
      // idle: sway, bob and a slow look around, all different per head
      const ph = D.dir * 1.7 + (id === 'root' ? 0.6 : 0);
      // (5 Dec 2026, Gid: "I barely see any moves") the heads weave wider and faster each phase, rise with the hull, and
      // between attacks one snaps at the bot (a feint: jaws wide, half a lunge, back)
      const amp = phaseN >= 3 ? 2.6 : phaseN === 2 ? 1.9 : 1.5, spd = phaseN >= 3 ? 1.8 : phaseN === 2 ? 1.35 : 1;
      v1.copy(D.rest).add(v2.set(Math.sin(t * 0.9 * spd + ph) * 0.9 * amp, Math.sin(t * 1.4 * spd + ph) * 0.55 * amp + (phaseN >= 2 ? 1.2 : 0), Math.sin(t * 0.7 * spd + ph) * 0.6 * amp));
      if (!s.act && s.up && !dead && !finishing && s.feint < 0 && Math.random() < dt * (phaseN >= 3 ? 0.5 : phaseN === 2 ? 0.3 : 0.18)) { s.feint = t; ctx.sfx('snap'); }
      let feintK = 0;
      if (s.feint >= 0) { const fu = (t - s.feint) / 1.1; if (fu > 1 || s.act) s.feint = -1; else { feintK = Math.sin(Math.min(1, fu) * Math.PI); v1.lerp(v2.copy(D.rest).lerp(aim, 0.38), feintK * 0.9); } }
      let jaw = Math.max(0.12 + Math.max(0, Math.sin(t * 0.8 + ph * 3)) * 0.18, feintK * 1.1);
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
        if (Math.random() < dt * (20 + u * 60)) { mouthWorld(id, v2); K.fx.suck(v2, 3.5, 2, HC[id], 0.45, 0.25); }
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
      } else if (s.act === 'combo' && s.hits) {
        // the bite combo: coiled back between bites, each one a snap at where the bot was as it started (the last one
        // follows the bot when the block failed)
        const coil = v2.copy(D.rest).add(v4.set(D.dir * -0.6, 1.4, -2.2));
        let k = -1; for (let j = 0; j < s.hits.length; j++) if (t >= s.hits[j].t) k = j;
        focus = 1;
        if (k < 0) { v1.copy(coil); jaw = 0.95; eyeK = 2.6; mouthK = 1.3; }
        else {
          const h = s.hits[k], u = t - h.t;
          if (!h.fix) h.fix = ctx.artAim(new V());
          const at2 = h.track ? aim : h.fix;
          biteP.copy(D.rest).sub(at2).normalize().multiplyScalar(2.5).add(at2);
          if (u < 0.12) { v1.copy(coil).lerp(biteP, easeIn(u / 0.12)); jaw = 1.1; eyeK = 3; mouthK = 1.5; }
          else if (u < 0.22) {
            v1.copy(biteP); jaw = 0; eyeK = 2.5;
            if (!h.done) {
              h.done = true; mouthWorld(id, v2);
              K.fx.burst(v2, 26, '#ffffff', { speed: 9, g: 6, life: 0.35, size: 0.25 }); K.fx.burst(v2, 18, HC[id], { speed: 7, g: 3, life: 0.4, size: 0.3 });
              K.fx.shock(v2, HC[id], 0.4, 3.5, 0.3, { flat: false, face: ctx.camPos }); ctx.sfx('snap');
              if (h.track) { ctx.artAim(v3); K.fx.burst(v3, 50, '#ff8a8a', { speed: 13, g: 8, life: 0.6, size: 0.32 }); K.fx.light(v3, '#ff4d5e', 50, 5); ctx.juice.shake(0.6); }
            }
          } else { const e = smooth((u - 0.22) / 0.26); v1.copy(biteP).lerp(coil, e); jaw = 0.3 + 0.6 * e; if (k === s.hits.length - 1 && u > 0.75) { s.act = null; s.hits = null; } }
        }
      } else if (s.act === 'skim') {
        // the skim: down onto the water in front of the hull, jaws open, then in low along the surface at the bot
        const low = v2.set(D.rest.x * 0.55 + D.dir * 1.5, 1.7, D.rest.z + 5.5);
        focus = 1; mouthK = 1.2; eyeK = 2.5;
        if (s.skimT < 0) {
          const u = clamp(at / s.actLen, 0, 1), e = ease(Math.min(1, u * 1.6));
          v1.lerp(low, e).add(v4.set(Math.sin(t * 45) * 0.08 * u, Math.sin(t * 9) * 0.25, 0)); jaw = 0.3 + 0.8 * e;
          if (Math.random() < dt * 40 * e) K.fx.burst(v4.copy(s.pos).setY(0.15), 2, '#cfefff', { speed: 4, up: 2, g: 12, life: 0.4, size: 0.25, floor: 0.05 });
          if (at > s.actLen + 0.8) endAct(s, null, t);
        } else {
          const u = t - s.skimT, to = s.skimHit ? v4.copy(aim).setY(Math.max(1.2, aim.y - 0.5)) : s.skimTo;
          const pass = v3.copy(to).sub(low).setY(0).normalize().multiplyScalar(s.skimHit ? 0 : 4).add(to);
          if (u < 0.32) { v1.copy(low).lerp(pass, easeIn(u / 0.32)); v1.y = 1.4; jaw = 1.1; }
          else if (u < 0.45) { v1.copy(pass); v1.y = 1.4; jaw = 0;
            if (!s.fired) { s.fired = true; mouthWorld(id, v2); K.fx.burst(v2, 30, '#ffffff', { speed: 9, g: 6, life: 0.35, size: 0.25 }); ctx.sfx('snap');
              if (s.skimHit) { ctx.artAim(v3); K.fx.burst(v3, 60, '#ff8a8a', { speed: 14, g: 8, life: 0.6, size: 0.32 }); K.fx.light(v3, '#ff4d5e', 55, 5); ctx.juice.shake(0.7); } } }
          else if (u < 1.3) { const e = smooth((u - 0.45) / 0.85); v1.copy(pass).lerp(v2.copy(D.rest), e); v1.y = 1.4 + (D.rest.y - 1.4) * e; jaw = 0.3 * (1 - e); focus = 1 - e; }
          else { s.act = null; s.skimT = -1; }
          // its wake: a spray off the water under it on the way in
          if (u < 0.45) for (let k = Math.round(dt * 90); k > 0; k--) K.fx.spark(v2.copy(s.pos).setY(0.2).add(vS.set(rnd(-1, 1), 0, rnd(-1, 1))), vS.set(rnd(-4, 4), rnd(3, 7), rnd(-2, 2)), C('#cfefff'), { size: rnd(0.2, 0.4), life: 0.6, g: 16, floor: 0.05 });
        }
      } else if (s.act === 'mend') {
        const u = clamp(at / s.actLen, 0, 1), e = ease(u);
        v1.add(v2.set(0, 1.8 * e, -1.2 * e));
        // turns to the heads it is about to mend
        if (mendMid(face2)) { focus = e; fTo = face2; }
        jaw = 0.2 + 0.4 * e; eyeK = 1 + 1.5 * e; mouthK = 0.5 + 1.5 * e;
        if (s.orb) s.orb.grow(0.3 + e * 0.5);
        if (Math.random() < dt * 40) { mouthWorld(id, v2); K.fx.suck(v2, 3, 1, '#c8f4ff', 0.5, 0.22); }
        if (at > s.actLen + 0.8) endAct(s, null, t);
      } else if (s.act === 'mendGo') {
        const u = clamp(at / 0.6, 0, 1);
        v1.add(v2.set(0, 1.8 * (1 - u), -1.2 * (1 - u) + Math.sin(u * Math.PI) * 1.2)); jaw = 0.6 * (1 - u);
        // holds its gaze on them while the threads run, then looks back at Art
        if (mendMid(face2)) { focus = 1 - smooth((u - 0.6) / 0.4); fTo = face2; }
        if (u >= 1) s.act = null;
      }
      if (focus > 0) look.lerp(aimLook(id, fTo, v4), focus);
      // (3 Dec 2026, raid-help.js) an idle head turns to look at a helper it's about to strike, or along the squad's line
      // in a face-off, and leans a little toward it
      if (glance && t < glance.until && !s.act && s.up) { const g = smooth(clamp((t - glance.t0) / 0.2, 0, 1)) * smooth(clamp((glance.until - t) / 0.2, 0, 1)); look.lerp(glance.at, 0.9 * g); v1.add(v4.copy(glance.at).sub(v1).setY(0).normalize().multiplyScalar(1.1 * g)); jaw = Math.max(jaw, 0.2 + 0.35 * g); eyeK = Math.max(eyeK, 1 + g); }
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
      // the head the bot blasts holds still from the charge on, so the beam's aim stays on the skull
      if (s.aimHold) { if (!s.aimP) { s.aimP = s.pos.clone(); s.aimL = look.clone(); } v1.copy(s.aimP); look.copy(s.aimL); }
      // the finisher: a limp head, and Root frozen in its lunge where the blade went through
      if (s.limpFin) {
        const u = t - s.limpFin.t0, e = clamp(u / 0.9, 0, 1);
        v1.copy(s.limpFin.from).lerp(v4.set(D.rest.x + D.dir * 3.5, 0.2, D.rest.z + 3), easeIn(e));
        if (e >= 1) v1.y -= Math.min(3, (u - 0.9) * 1.2);
        v1.y += Math.max(0, Math.sin(clamp((u - 0.9) / 0.4, 0, 1) * Math.PI)) * 0.5;
        look.copy(v1).add(v2.set(D.dir * 3, -8, 4)); jaw = 0.85; eyeK = Math.max(0, 1 - u * 3); mouthK = 0.1;
        if (e >= 1 && !s.limpSplash) { s.limpSplash = true; K.fx.burst(v2.copy(v1).setY(0.3), 90, '#cfefff', { speed: 12, up: 3, g: 16, life: 1.1, size: 0.45, spread: 2, floor: 0.05 }); K.fx.shock(v2.setY(0.08), C('#cfefff'), 1, 8, 0.8); ctx.sfx('splash'); }
      }
      if (s.act === 'finHold') { v1.copy(s.holdP); jaw = 1.12 + Math.sin(t * 34) * 0.05; eyeK = 3 - clamp(t - s.actT, 0, 2); mouthK = 1; look.copy(s.holdP).add(v2.set(0, -1, 6)); focus = 0; }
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
      // (the finisher's lunge strikes on a softer spring: at 30 the whole neck swung 26 degrees in one frame)
      // the neck's length is fixed (5 Dec 2026, Gid's bone limits): past 1.3 times its rest length the head is held back
      // toward its socket instead of the vertebrae pulling apart
      if (s.up) {
        s.pos.lerp(v1, Math.min(1, dt * (s.act === 'finHold' ? 60 : s.limpFin ? 14 : s.act === 'bite' && s.strikeT >= 0 && t - s.strikeT < 0.3 ? (s.finLunge ? 14 : 30) : s.act === 'combo' || (s.act === 'skim' && s.skimT >= 0) ? 24 : s.kb > 0.05 ? 18 : 7)));
        if (!dead && necks[id].ratio > 1.3) { v2.copy(DEF[id].base).add(body.position).sub(BODY); s.pos.sub(v2).multiplyScalar(1 - Math.min(0.2, (necks[id].ratio - 1.3) * 0.8)).add(v2); }
      }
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
        if ((s.act === 'bite' && !s.finLunge && s.strikeT >= 0 && t - s.strikeT < 0.3) || s.act === 'finHold') Hg.quaternion.copy(s.act === 'finHold' && s.holdQ ? s.holdQ : tmpO.quaternion);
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
      darkMat[id].userData.u.uFlash.value = s.flash; darkMat[id].userData.u.uHeat.value = headMat[id].userData.u.uHeat.value;
      darkMat[id].userData.u.uSeam.value.copy(phaseN >= 3 ? HOT : HC[id]).multiplyScalar(phaseN >= 2 ? 1.6 + Math.sin(t * 6 + DEF[id].dir) * 0.5 : 0.8);
      Hg.updateMatrixWorld();
      // the neck: a curve from the hull to the back of the skull
      const n = necks[id];
      const baseW = v1.copy(D.base).add(body.position).sub(BODY);
      let endW;
      if (shownUp) endW = v2.set(0, -0.1, -1.0).applyMatrix4(Hg.matrixWorld);
      else endW = v2.copy(baseW).lerp(s.pos, 0.3);
      const shown = shownUp ? Math.max(0.25, growE) : 0.3;
      // the Meshy hull's sockets face forward, so its necks leave them forward and curve up
      const p1 = MESHY ? v3.copy(baseW).add(v4.set(D.dir * 2.0, 3.0, 3.2)) : v3.copy(baseW).add(v4.set(D.dir * 3.2, D.dir ? 2.6 : 3.4, D.dir ? -0.5 : -3));
      const p2 = p2v.copy(endW).add(v4.set(0, -1.6, -4.2).applyQuaternion(Hg.quaternion).multiplyScalar(shownUp ? 1 : 0.2));
      const segU = shown / SEGS;
      // the finisher's cut through Root's neck: the part above it slides down the slant, then falls and sinks
      const C2 = id === 'root' && fin && fin.cut ? fin.cut : null;
      // where the cut goes on Root's neck, every frame, so the slash aims at the neck and not the head
      if (id === 'root') { if (!n.cutP) n.cutP = new V(); bez(baseW, p1, p2, endW, C2 ? C2.u : CUT_U, n.cutP); }
      if (C2) {
        // Gid: "make it still for a little bit, then a slow fall as it separates": still for half a second with the cut
        // glowing, then the upper part creeps down the slant, tipping, faster and faster, until it drops free and falls
        // (1 Dec, critic: "the head never visibly comes off"): the moment the blade is through, the upper part jolts a short
        // way forward down the slant, so the cut reads as a step in the neck through the held beat, then it slides on
        const J0 = 0.32;
        if (C2.hit && t >= C2.hit && C2.slideT < 0) C2.off.copy(C2.d).multiplyScalar(J0 * smooth((t - C2.hit) / 0.12));
        if (C2.slideT >= 0) {
          const e = t - C2.slideT - 0.55, SL = 1.35;
          if (e > 0 && !C2.grind) { C2.grind = true; ctx.sfx('neckSlide'); }
          if (e <= 0) C2.off.copy(C2.d).multiplyScalar(J0);
          if (e > 0 && e < SL) { C2.off.copy(C2.d).multiplyScalar(J0 + 1.6 * Math.pow(e, 2.3)); C2.tilt = 0.26 * e * e; }
          else if (e >= SL) {
            if (!C2.fall) { C2.fall = true; C2.v.copy(C2.d).multiplyScalar(1.6 * 2.3 * Math.pow(SL, 1.3)); C2.tiltV = 0.52 * SL; }
            C2.v.y -= 15 * dt; C2.off.addScaledVector(C2.v, dt); C2.tiltV += 1.2 * dt; C2.tilt += C2.tiltV * dt;
          }
          if (n.cutP.y + C2.off.y < 0.4 && !C2.splashed) { C2.splashed = true; v4.copy(n.cutP).add(C2.off).setY(0.3); K.fx.burst(v4, 110, '#bfe6f5', { speed: 14, up: 3, g: 16, life: 1.3, size: 0.45, spread: 3, floor: 0.05 }); K.fx.shock(v4.setY(0.08), C('#8fd0ea', 0.55), 1, 7.5, 0.9); ctx.sfx('splash'); ctx.juice.shake(0.5); }
          if (C2.splashed) C2.off.y = Math.max(C2.off.y, -n.cutP.y - 6);
        }
        // it tips over the lower edge of the cut as it goes: a turn about the line across the slope
        cutQ.setFromAxisAngle(C2.tip, C2.tilt || 0);
        const r0 = 1.7 - C2.u * 0.75;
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
        // white-hot sparks off the cut while it is fresh, and molten drips off the part sliding away
        // (own temporaries: v3 holds the neck curve's control point p1 here, and writing a spark's velocity into it threw
        // the base of Root's neck to a random point on every frame a spark spawned, the "seizure" in Gid's 30 Nov review)
        for (let k = C2.hit && Math.random() < dt * 70 ? 2 : 0; k > 0; k--) { fxP.copy(n.cutP).add(fxV.set(rnd(-1.2, 1.2), rnd(-0.3, 0.3), rnd(-1.2, 1.2))); K.fx.spark(fxP, fxV.set(rnd(-1.5, 1.5), rnd(-0.5, 1.5), rnd(-1.5, 1.5)), C('#fff2d8', 2.2), { size: 0.34, end: 0.03, life: 0.6, g: 10 }); }
        if (C2.slideT >= 0 && Math.random() < dt * 30) { fxP.copy(n.cutP).add(C2.off); K.fx.spark(fxP, fxV.set(rnd(-1, 1), rnd(-2, 0.5), rnd(-1, 1)), C('#ffd0a0', 1.4), { size: 0.24, end: 0.03, life: 0.45, g: 12 }); }
        // embers lifting off the faces as they cool
        if (C2.hit && Math.random() < dt * 14) { fxP.copy(n.cutP).add(fxV.set(rnd(-0.9, 0.9), 0, rnd(-0.9, 0.9)).multiplyScalar(r0)); K.fx.spark(fxP, fxV.set(rnd(-0.4, 0.4), rnd(0.6, 1.8), rnd(-0.4, 0.4)), C(Math.random() < 0.5 ? '#ffb050' : '#ff7a2a', 1.6), { size: rnd(0.1, 0.2), end: 0.02, life: rnd(0.8, 1.6), g: -0.6, drag: 0.8 }); }
      }
      // each vertebra where the curve puts it, before the cut moves anything
      arcTable(baseW, p1, p2, endW);
      for (let i = 0; i < SEGS; i++) {
        const u = (i + 0.5) * segU;
        bez(baseW, p1, p2, endW, shownUp ? arcT(u) : u / shown * 0.3, v4);
        v4.x += Math.sin(t * 1.6 + i * 0.5 + ph) * 0.18 * Math.sin(u * Math.PI);
        bez(baseW, p1, p2, endW, Math.min(1, (shownUp ? arcT(u) : u / shown * 0.3) + 0.02), sc);
        sc.sub(v4).normalize();
        // each vertebra turned from the one below it (parallel transport), not from straight up: from straight up, a
        // neck hanging down (a limp head, the cut part falling) flipped its vertebrae and spikes half a turn between frames
        if (i === 0) q1.setFromUnitVectors(UP, sc); else { qT.setFromUnitVectors(tPrev, sc); q1.premultiply(qT); }
        tPrev.copy(sc);
        const P = cutPose[i]; P.p.copy(v4); P.q.copy(q1); P.r = (1.7 - u * 0.75) * NK * (shownUp ? 1 : 1 - i / SEGS * 0.2);
      }
      // the shells (5 Dec 2026): no vertebra inside another neck's (as they were last frame) or inside another head. The
      // two at the hull and the one under the skull stay put; the ones between give way most in the middle of the neck,
      // then each is turned along its neighbours again, so the neck bends round what it met instead of passing through
      if (!OLDN && shownUp && !C2) {
        let hit = false;
        for (let it = 0; it < 3; it++) for (let i = 2; i < SEGS - 1; i++) {
          const P = cutPose[i], w = Math.sin((i + 0.5) / SEGS * Math.PI);
          for (const o of Object.keys(lastNeck)) {
            if (o === id) continue;
            for (const L of lastNeck[o]) {
              if (!L.on) continue;
              v4.copy(P.p).sub(L.p); const d = v4.length(), need = (P.r + L.r) * 0.95;
              if (d >= need) continue;
              if (d < 1e-3) v4.set(D.dir || 1, 0, 0); else v4.divideScalar(d);
              P.p.addScaledVector(v4, (need - d) * 0.55 * w); hit = true;
            }
            const oh = st[o];
            if (oh && oh.up) { v4.copy(P.p).sub(oh.pos); const d = v4.length(), need = P.r + 2.4; if (d < need) { if (d < 1e-3) v4.set(D.dir || 1, 0, 0); else v4.divideScalar(d); P.p.addScaledVector(v4, (need - d) * 0.7 * w); hit = true; } }
          }
        }
        if (hit) for (let i = 0; i < SEGS; i++) {
          const a = cutPose[Math.max(0, i - 1)].p, b = cutPose[Math.min(SEGS - 1, i + 1)].p;
          sc.copy(b).sub(a).normalize();
          if (i === 0) q1.setFromUnitVectors(UP, sc); else { qT.setFromUnitVectors(tPrev, sc); q1.premultiply(qT); }
          tPrev.copy(sc); cutPose[i].q.copy(q1);
        }
      }
      // the break counter (5 Dec 2026, like the Leviathan's): a joint stretched past 1.6 times or squashed under half its
      // rest spacing, or a vertebra still inside another neck after the shells, is a break. window.__hydraBreaks keeps the
      // count for the tests; rest is the spacing on the neck's first full frame up
      if (!OLDN && shownUp && !C2) {
        const B = window.__hydraBreaks || (window.__hydraBreaks = { stretch: 0, squash: 0, pen: 0, frames: 0, by: {} });
        B.frames++;
        let tot = 0; for (let i = 1; i < SEGS; i++) tot += cutPose[i].p.distanceTo(cutPose[i - 1].p);
        if (!s.act && growE >= 0.999 && (n.restN || 0) < 180) { n.restN = (n.restN || 0) + 1; n.rest = n.rest ? n.rest + (tot / (SEGS - 1) - n.rest) / n.restN : tot / (SEGS - 1); }
        if ((n.restN || 0) >= 180) B.reach = Math.max(B.reach || 0, tot / (SEGS - 1) / n.rest);
        const rest = (n.restN || 0) >= 180 ? n.rest : 0;
        n.ratio = rest ? tot / (SEGS - 1) / rest : 1;
        for (let i = 1; i < SEGS; i++) {
          const d = cutPose[i].p.distanceTo(cutPose[i - 1].p);
          if (!rest) break;
          if (d > rest * 1.6) { B.stretch++; B.by[id] = (B.by[id] || 0) + 1; }
          else if (d < rest * 0.5) { B.squash++; B.by[id] = (B.by[id] || 0) + 1; }
        }
        for (let i = 2; i < SEGS - 1; i++) for (const o of Object.keys(lastNeck)) {
          if (o === id) continue;
          for (const L of lastNeck[o]) if (L.on && (cutPose[i].r + L.r) * 0.95 - cutPose[i].p.distanceTo(L.p) > 0.6) { B.pen++; B.by[id] = (B.by[id] || 0) + 1; }
        }
      }
      for (let i = 0; i < SEGS; i++) { const L = lastNeck[id][i]; L.p.copy(cutPose[i].p); L.r = cutPose[i].r; L.on = !!shownUp && !OLDN; }
      // the cut (once the blade is through): the part above it moves as one rigid piece (a turn about the cut, then the
      // slide), so it can't twist against the stump. The vertebrae next to the cut are drawn on both sides, each clipped
      // at the plane, so the neck ends exactly at the cut on the stump and on the part that slides off
      const cutOn = C2 && C2.hit && t >= C2.hit;
      let nLo = 0, nHi = 0;
      const jPrev = jP0;
      for (let i = 0; i < SEGS; i++) {
        const u = (i + 0.5) * segU, P = cutPose[i], r = P.r;
        const upper = cutOn && u > C2.u, near = cutOn && Math.abs(u - C2.u) < segU * 3;
        // the moved copy: turned about the cut, then slid
        if (cutOn && (upper || near)) { cp2.copy(P.p).sub(n.cutP).applyQuaternion(cutQ).add(n.cutP).add(C2.off); cq.copy(cutQ).multiply(P.q); }
        // a rigid plate of its own length; a Meshy segment spans to its neighbour and a third past it, so the domes overlap
        const sy = OLDN ? r * 1.1 : MESHY ? ((n.restN || 0) >= 180 ? n.rest : P.p.distanceTo(cutPose[i < SEGS - 1 ? i + 1 : i - 1].p)) * 1.3 : PLH / 1.28 * Math.min(1.25, r);
        if (!upper || near) { m4.compose(P.p, P.q, tmpO.scale.set(r, sy, r)); n.v.setMatrixAt(nLo++, m4); }
        if (cutOn && (upper || near)) { m4.compose(cp2, cq, tmpO.scale.set(r, sy, r)); neckHi.setMatrixAt(nHi++, m4); }
        const wp = upper ? cp2 : P.p, wq = upper ? cq : P.q;
        if (id === 'root') dbgM[i].compose(wp, wq, tmpO.scale.set(r, r * 1.1, r));
        // the glowing band round each vertebra (none across the cut, where it would float over the face)
        const rk = cutOn && Math.abs(u - C2.u) < segU * 1.6 ? 0.001 : 1;
        m4.compose(wp, wq, tmpO.scale.set(r * 1.04 * rk, 0.09 * rk, r * 1.04 * rk)); n.ring.setMatrixAt(i, m4);
        // phase 2: gold pulses running up the neck to the head; phase 3: fast red flicker
        const run = Math.pow(Math.max(0, Math.sin(i * 0.8 - t * (phaseN >= 3 ? 10 : 5))), 6);
        if (phaseN >= 3) ringC.setRGB(1, 0.25, 0.15).multiplyScalar(0.7 + run * 1.8 + (Math.random() < 0.05 ? 1.2 : 0));
        else if (phaseN === 2) ringC.setRGB(1, 1, 1).lerp(GOLD, run);
        else ringC.setRGB(1, 1, 1);
        n.ring.setColorAt(i, ringC);
        // the spike on the back of each vertebra, tilted back along the neck
        tmpO.position.copy(wp); tmpO.quaternion.copy(wq); tmpO.translateZ(-r * 0.85); tmpO.rotateX(-1.25); tmpO.scale.setScalar(MESHY ? 0 : r * 0.7 * rk); tmpO.updateMatrix();
        n.sp.setMatrixAt(i, tmpO.matrix);
        // the joint below this plate: from the end of the one under it to this one's start (none across the cut)
        if (!OLDN) {
          if (i === 0 || (cutOn && Math.abs(u - C2.u) < segU * 1.6)) { n.j.setMatrixAt(i, m4.makeScale(0, 0, 0)); n.pi.setMatrixAt(i, m4); }
          else {
            const pp = jPrev.p, pq = jPrev.q, hy = (OLDN ? 0 : PLH / 1.28 * Math.min(1.25, jPrev.r)) * 0.64;
            ja.set(0, hy, 0).applyQuaternion(pq).add(pp); jb.set(0, -sy * 0.62, 0).applyQuaternion(wq).add(wp);
            const jl = ja.distanceTo(jb), rj = (r + jPrev.r) * 0.5;
            jd.copy(ja).sub(jb); if (jl > 1e-4) jq.setFromUnitVectors(UP, jd.divideScalar(jl)); else jq.copy(wq);
            m4.compose(jm.copy(ja).add(jb).multiplyScalar(0.5), jq, tmpO.scale.set(rj, Math.max(0.05, jl), rj)); n.j.setMatrixAt(i, m4); n.pi.setMatrixAt(i, m4);
          }
          jPrev.p.copy(wp); jPrev.q.copy(wq); jPrev.r = r;
        }
      }
      if (!OLDN) n.j.instanceMatrix.needsUpdate = n.pi.instanceMatrix.needsUpdate = true;
      if (MESHY) n.j.count = n.pi.count = 0;   // the Meshy segments' domes overlap: no joints between them
      n.v.count = id === 'root' ? nLo : SEGS; n.sp.count = n.ring.count = SEGS;
      if (n.ring.instanceColor) n.ring.instanceColor.needsUpdate = true;
      if (id === 'root') {
        neckHi.count = nHi; neckHi.instanceMatrix.needsUpdate = true;
        const U1 = neckMat.root.userData.cut, U2 = neckHiMat.userData.cut;
        U1.uCutOn.value = U2.uCutOn.value = cutOn ? 1 : 0;
        if (cutOn) {
          const age = t - C2.hit;
          // the armour round the cut: hot at once, then cooling over the slide and fall
          const hk = Math.min(1, age * 12) * (0.25 + 0.75 * Math.exp(-age * 0.45));
          U1.uCutP.value.copy(n.cutP); U1.uCutN.value.copy(C2.n); U1.uCutHeat.value = hk;
          U2.uCutP.value.copy(n.cutP).add(C2.off); U2.uCutN.value.copy(C2.n).applyQuaternion(cutQ); U2.uCutHeat.value = hk;
          cutFaceM.uniforms.uAge.value = age;
          // the faces: ellipses where the plane crosses the neck, long along the slope; the stump's stays, the other
          // rides on the part that slides off
          bez(baseW, p1, p2, endW, Math.min(1, C2.u + 0.01), cT); bez(baseW, p1, p2, endW, Math.max(0, C2.u - 0.01), cX); cT.sub(cX).normalize();
          const cosA = Math.max(0.42, Math.abs(cT.dot(C2.n)));
          cY.copy(cT).addScaledVector(C2.n, -cT.dot(C2.n)).normalize(); cX.crossVectors(cY, C2.n);
          const R = (1.7 - C2.u * 0.75) * 1.06 * NK;
          U1.uCutR.value = U2.uCutR.value = R / cosA + 0.6;
          cm4.makeBasis(cX.multiplyScalar(R), cY.multiplyScalar(R / cosA), v4.copy(C2.n)).setPosition(n.cutP);
          // the blade's drag in the face's own frame, for the streaks
          const fd = fin.flyDir || UP; cutFaceM.uniforms.uDir.value.set(fd.dot(cX) / R, fd.dot(cY) * cosA / R).normalize();
          cutFaces[0].matrix.copy(cm4); cutFaces[0].matrixWorldNeedsUpdate = true;
          m4.makeRotationFromQuaternion(cutQ); cutFaces[1].matrix.copy(cm4).premultiply(m4);
          cutFaces[1].matrix.elements[12] = n.cutP.x + C2.off.x; cutFaces[1].matrix.elements[13] = n.cutP.y + C2.off.y; cutFaces[1].matrix.elements[14] = n.cutP.z + C2.off.z;
          cutFaces[1].matrixWorldNeedsUpdate = true;
        }
        cutFaces[0].visible = cutFaces[1].visible = !!cutOn;
      }
      if (id === 'root' && fin && fin.stumpGone) { n.v.count = n.sp.count = n.ring.count = n.j.count = n.pi.count = 0; neckHi.count = 0; cutFaces[0].visible = cutFaces[1].visible = false; Hg.visible = false; }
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
    slam = null; wave = null; bolts.length = 0; streams.length = 0; weaves.length = 0; combo = null; storm = null; clashStop(); body.userData.boom = false; dead = false; deadT = 0; roarT = -9;
    fin = null; stagT = -9; necks.root.cutP = null; cutFaces.forEach(g => { g.visible = false; });
    chunks.length = 0; debris.count = 0;
    for (const id in st) { st[id].aimHold = false; st[id].aimP = null; st[id].finLunge = false; st[id].blastT = null; st[id].limpFin = null; st[id].limpSplash = false; st[id].holdP = null; st[id].holdQ = null; st[id].wasCut = false; }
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
  // raid-help.js: the heads look at a point for secs
  let glance = null;
  function glanceAt(at, secs, t) { glance = { at: at.clone(), t0: t, until: t + secs }; }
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
      parts.push([G.cbox(3, h, 2.4, 0.12), [x, h / 2 - 1.2, z], [0, sd * 0.25, tilt]]); obst.push([x, z]);
      for (let k = 0; k < 5; k++) ledParts.push([G.cbox(2.2, 0.08, 0.05, 0.01), [x - sd * Math.sin(tilt) * k, 0.6 + k * (h / 6), z + 1.22], [0, sd * 0.25, tilt]]);
    }
    // broken pillars in the water
    for (const [x, z, h] of [[-13, -18, 14], [14, -20, 11], [-24, -6, 9], [25, -9, 13]]) { parts.push([G.cbox(2.2, h, 2.2, 0.1), [x, h / 2 - 1, z], [0.04, 0.3, -0.05]]); obst.push([x, z]); }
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
  // (Root's neck: each vertebra where it is drawn, on the stump or on the part that slid off)
  const neckDbg = id => Array.from({ length: SEGS }, (_, i) => { if (id === 'root') dm.copy(dbgM[i]); else necks[id].v.getMatrixAt(i, dm); dm.decompose(dp, dq, ds); return [dp.x, dp.y, dp.z, dq.x, dq.y, dq.z, dq.w].map(x => +x.toFixed(4)); });
  const neckShells = () => Object.fromEntries(Object.entries(lastNeck).map(([k, L]) => [k, { up: !!(st[k] && st[k].up), head: st[k] ? st[k].pos.toArray() : null, v: necks[k].v.count ? cutPose.map((_, i) => null) : [] }]));
  return { group, props, update, event, anchor, worldOf, attacker, glance: glanceAt, subj, reset, dispose, finisher, shots, txLen: n => TX_LEN[n] || 0, neckDbg, neckShells, deathSecs: 3.2, ring: 17, height: 16, width: 38, focus: new V(0, 7.6, -3), face: 'root', info: () => ({ tx: txV ? { n: txV.n, e: +(txV.e || 0).toFixed(2) } : null, acts: Object.fromEntries(Object.entries(st).map(([k, s]) => [k, s.act])), slam: !!slam,
    // for tests: where each head is, where its mouth is and which way its snout points
    heads: Object.fromEntries(Object.keys(st).map(k => { const g = heads[k].g, m = mouthWorld(k, new V()), f = new V(0, 0, 1).applyQuaternion(g.quaternion); return [k, { up: st[k].up, act: st[k].act, pos: g.position.toArray().map(x => +x.toFixed(2)), mouth: m.toArray().map(x => +x.toFixed(2)), fwd: f.toArray().map(x => +x.toFixed(3)), orb: st[k].orb ? st[k].orb.pos.toArray().map(x => +x.toFixed(2)) : null }]; })) }) };
};
