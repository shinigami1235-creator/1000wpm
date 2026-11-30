// The World Boss stages (Gid, 30 Nov 2026: "multi stages with different environments"). The raid moves
// through three places as Syntax Error's HP drops, five looks in all, one per phase:
//   0 Online          the server hall: rack rows, concrete columns, work lights
//   1 Corrupted       the same hall on emergency power, its far half breaking up into code
//   2 Memory leak     the flooded vaults under the hall: tanks, broken stacks, a shaft of light, water
//   3 Kernel exposed  the broken roof under the night sky, a half-built city below, a code sky
//   4 Kernel panic    the roof coming apart, the sky gone red
// Gid, 1 Dec 2026: "it's a digital space but some aspects are digital, like halfway it becomes code and
// grids." Near the fight everything is real (Poly Haven surfaces, baked light); past a boundary it
// dissolves through a glowing edge into wireframe, grid and falling code. The boundary moves with the
// phase: Online is mostly real, Corrupted breaks up at the edges, the vault walls drift between concrete
// and wireframe, the roof's city is half grid under a code sky.
// Speed (Gid: "many computers have no graphics card"): the static world is unlit (texture x the light
// baked into its vertex colours by tools/wb/kit.py), repeats are instanced, the far half is lines, and
// only the place in use is built. The vault's water reflects the scene from a small render target.
// Pieces are modelled in Blender (tools/wb/kit.py) without textures; their role materials (conc, metal,
// glow_a, ...) are swapped here for shared materials. Everything sits in boss3d's env group, so it turns
// with the orbit (radii are measured from the arena's centre, which the orbit turns about).
//   WBStages.create(ctx) -> { look(i), preload(i), tick(t, dt), poses(L, t), setDetail(d), moves, dbg, dispose() }
//   ctx: { THREE, scene, env, camera, renderer, kit(), root(), you(), calm, reduce, hide: [old backdrop], codeWall, quality() }
window.WBStages = (() => {
  const BASE = 'assets/wb/';
  // what each phase looks like. dig: [r0, r1, h0, h1] the digital boundary (radius and height where the
  // real world starts and finishes dissolving), flick: how much the boundary drifts, edge: its glow
  const LOOKS = [
    { env: 'hall', fog: '#04080a', near: 60, far: 190, a: '#4dff9a', b: '#3ee6ff', w: '#e6f2ff', r: '#ff3a3a', wK: 1.5, tint: '#c8d4dc', floorK: 1,
      hemi: ['#a9bccb', '#0b0e10', 0.45], dig: [44, 62, 19, 34], flick: 0, edge: '#4dff9a', line: '#2fd6a0', lineK: 0.32, code: 0 },
    { env: 'hall', fog: '#0b0304', near: 50, far: 170, a: '#ff2a3a', b: '#f29d30', w: '#ffb0a0', r: '#ff2020', wK: 0.35, tint: '#d8a8a0', floorK: 0.75,
      hemi: ['#c8606a', '#0b0506', 0.35], dig: [30, 46, 8, 20], flick: 0.15, edge: '#ff3a2a', line: '#ff4a3a', lineK: 0.7, code: 0, alarm: 1 },
    { env: 'vault', fog: '#05100f', near: 45, far: 150, a: '#f29d30', b: '#3ee6ff', w: '#ffd49a', r: '#ff4d2e', wK: 1.2, tint: '#b8c8c0', floorK: 1,
      hemi: ['#6f9a98', '#0a0806', 0.45], dig: [36, 56, 9, 24], flick: 0.35, edge: '#f2a040', line: '#36d6e6', lineK: 0.5, code: 0 },
    { env: 'roof', fog: '#0b0f1c', near: 90, far: 360, a: '#ff6a3d', b: '#3ee6ff', w: '#dfe8ff', r: '#ff3030', wK: 1.2, tint: '#c0c8e4', floorK: 1,
      hemi: ['#7d8cc0', '#0b0a10', 0.5], dig: [27, 44, 22, 40], flick: 0.2, edge: '#ff6a3d', line: '#3ee6ff', lineK: 0.55, code: 0, sky: '#66729e', codeSky: 0.16 },
    { env: 'roof', fog: '#170509', near: 70, far: 300, a: '#ff2a3a', b: '#f29d30', w: '#ffc0b0', r: '#ff2020', wK: 0.9, tint: '#d8a0a8', floorK: 0.9,
      hemi: ['#c06a78', '#0d0507', 0.45], dig: [20, 36, 14, 30], flick: 0.45, edge: '#ff2a3a', line: '#ff4a3a', lineK: 0.8, code: 0, sky: '#a2404c', codeSky: 0.3, panic: 1 },
  ];
  // texture sets (tools/wb/textures.py): metres per tile, and how bright the set is drawn
  const SETS = { floor: [6, 0.85], conc: [4, 0.75], debris: [3, 0.8], metal: [3, 1.1], plate: [1.2, 0.9], steel: [2, 1.0], grate: [1.6, 0.7], rock: [7, 0.9] };
  // the files each place needs
  const FILES = { hall: ['wb-kit', 'wb-hall'], vault: ['wb-kit', 'wb-vault'], roof: ['wb-kit', 'wb-roof'] };

  let loaderP = null;
  function loader() {
    loaderP ||= Promise.all([import('three/addons/loaders/GLTFLoader.js'), import('three/addons/libs/meshopt_decoder.module.js'), import('three/addons/utils/BufferGeometryUtils.js')])
      .then(([{ GLTFLoader }, { MeshoptDecoder }, BGU]) => ({ gltf: new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), BGU }))
      .catch(e => { loaderP = null; throw e; });
    return loaderP;
  }

  function create(ctx) {
    const { THREE, scene, env, camera, renderer } = ctx;
    const V = THREE.Vector3, rnd = (a, b) => a + Math.random() * (b - a);
    const own = [];                     // textures, geometries and materials this file made, freed on dispose
    const keep = x => (own.push(x), x);
    const C = (h, k = 1) => new THREE.Color(h).multiplyScalar(k);
    const reduce = !!ctx.reduce;
    const quality = () => (ctx.quality && ctx.quality()) || 'high';
    let BGU = null, gone = false;
    const v1 = new V(), v2 = new V(), v3 = new V();

    // ---------- the digital boundary, shared by every material of a place ----------
    // d = how far past the boundary a point is (0 inside the real world, 1 fully code), from its radius and
    // height; a little 3D value noise breaks the front up into cells; the band just before 1 glows.
    const DIG = { uDig: { value: new THREE.Vector4(42, 60, 15, 30) }, uEdge: { value: C('#4dff9a', 2.2) }, uFlick: { value: 0 }, uT: { value: 0 } };
    const DIG_PARS = `
      uniform vec4 uDig; uniform vec3 uEdge; uniform float uFlick; uniform float uT; varying vec3 vWbW;
      float wbH(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      float wbN(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(wbH(i), wbH(i + vec3(1,0,0)), f.x), mix(wbH(i + vec3(0,1,0)), wbH(i + vec3(1,1,0)), f.x), f.y),
                   mix(mix(wbH(i + vec3(0,0,1)), wbH(i + vec3(1,0,1)), f.x), mix(wbH(i + vec3(0,1,1)), wbH(i + vec3(1,1,1)), f.x), f.y), f.z); }
      float wbDig() {
        float r = length(vWbW.xz);
        float d = max((r - uDig.x) / (uDig.y - uDig.x), (vWbW.y - uDig.z) / (uDig.w - uDig.z));
        // well inside the real world: no noise to work out (most of the screen, so it stays cheap)
        if (d < 0.45 - uFlick * 0.45) return d;
        // the boundary drifts slowly in cells (the vault walls between concrete and wireframe); never a flash
        float cell = wbH(floor(vWbW * 0.25)), slow = 0.5 + 0.5 * sin(uT * 0.45 + cell * 6.28);
        d += uFlick * (slow - 0.5) * 0.9;
        return d + (wbN(vWbW * 0.55) - 0.5) * 0.35;
      }`;
    const VERT_W = `
      vec4 wbP = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        wbP = instanceMatrix * wbP;
      #endif
      vWbW = (modelMatrix * wbP).xyz;`;
    const inject = (sh, extra) => {
      Object.assign(sh.uniforms, DIG, extra || {});
      sh.vertexShader = 'varying vec3 vWbW;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n' + VERT_W);
    };
    // a real surface: shown up to the boundary, glowing at its edge, gone past it
    function digReal(m, glowOnly) {
      m.onBeforeCompile = sh => {
        inject(sh);
        sh.fragmentShader = DIG_PARS + '\n' + sh.fragmentShader.replace('#include <fog_fragment>', `
          { float dg = wbDig(); if (dg > 1.0) discard;
            ${glowOnly ? '' : 'float eg = smoothstep(0.93, 1.0, dg); gl_FragColor.rgb = mix(gl_FragColor.rgb, uEdge, eg * 0.9) + uEdge * eg * eg * 0.3;'} }
          #include <fog_fragment>`);
      };
      m.customProgramCacheKey = () => 'wbdig' + (glowOnly ? 'g' : 'r');
      return m;
    }
    // a line twin: only shows where its surface has dissolved
    function digLine(m) {
      m.onBeforeCompile = sh => {
        inject(sh);
        sh.fragmentShader = DIG_PARS + '\n' + sh.fragmentShader.replace('#include <fog_fragment>', `
          { float dg = wbDig(); if (dg < 0.9) discard; gl_FragColor.rgb *= smoothstep(0.9, 1.05, dg); }
          #include <fog_fragment>`);
      };
      m.customProgramCacheKey = () => 'wbline';
      return m;
    }

    // ---------- materials ----------
    const tl = new THREE.TextureLoader();
    const aniso = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    const texCache = {};
    function tex(name, srgb, rep) {
      const k = name + rep;
      if (texCache[k]) return texCache[k];
      const t = keep(tl.load(BASE + 'tex/' + name));
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      if (rep) t.repeat.set(rep, rep);
      return (texCache[k] = t);
    }
    const glow = { a: C('#4dff9a', 2), b: C('#3ee6ff', 2), w: C('#ffffff', 1.6), r: C('#ff3a3a', 2) };
    const tint = new THREE.Color(1, 1, 1);
    const mats = {};
    function role(name) {
      if (mats[name]) return mats[name];
      let m;
      if (name.startsWith('glow_')) m = digReal(new THREE.MeshBasicMaterial({ color: glow[name[5]].clone() }), true);
      else if (name === 'void') m = new THREE.MeshBasicMaterial({ color: '#000000' });
      else if (name === 'cable') m = digReal(new THREE.MeshBasicMaterial({ color: '#16181b', vertexColors: true }));
      else {
        const s = SETS[name] ? name : 'conc', [tile, k] = SETS[s];
        m = digReal(new THREE.MeshBasicMaterial({ map: tex(s + '_d.jpg', true, 1 / tile), vertexColors: true, color: new THREE.Color(k, k, k) }));
        m.userData.k = k;
      }
      m.name = 'wb_' + name;
      return (mats[name] = keep(m));
    }
    const lineMat = keep(digLine(new THREE.LineBasicMaterial({ color: C('#2fd6a0', 0.6), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })));

    // ---------- pieces from the GLBs ----------
    const pieces = {}, files = {};
    function file(name) {
      files[name] ||= loader().then(L => { BGU = L.BGU; return L.gltf.loadAsync(BASE + name + '.glb'); }).then(g => {
        g.scene.updateMatrixWorld(true);
        const inv = new THREE.Matrix4();
        for (const n of g.scene.children) {
          inv.copy(n.matrixWorld).invert();
          const parts = [];
          n.traverse(o => { if (o.isMesh) parts.push({ geo: keep(o.geometry), mat: role(o.material.name), rel: new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld) }); });
          pieces[n.name] = { parts, at: n.position.clone() };
        }
        return g;
      });
      return files[name];
    }
    // a piece as plain meshes in a group (for pieces that move or break)
    function mesh(name) {
      const p = pieces[name], g = new THREE.Group(); g.name = name;
      if (!p) return g;
      for (const q of p.parts) { const m = new THREE.Mesh(q.geo, q.mat); m.matrixAutoUpdate = false; m.matrix.copy(q.rel); g.add(m); }
      return g;
    }
    const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), s4 = new V(), e4 = new THREE.Euler();
    function place(x, y, z, ry = 0, s = 1, rx = 0, rz = 0) { e4.set(rx, ry, rz, 'YXZ'); q4.setFromEuler(e4); return new THREE.Matrix4().compose(new V(x, y, z), q4, s4.set(s, s, s)); }
    // many copies of a piece, one draw call per material; with lines, a wireframe twin as one more draw call
    function inst(name, list, lines = true) {
      const p = pieces[name], g = new THREE.Group(); g.name = name + '*';
      if (!p || !list.length) return g;
      for (const q of p.parts) {
        const im = new THREE.InstancedMesh(q.geo, q.mat, list.length);
        list.forEach((M, i) => im.setMatrixAt(i, m4.multiplyMatrices(M, q.rel)));
        im.computeBoundingSphere(); g.add(im);
      }
      if (lines && BGU) g.add(twin(p, list));
      return g;
    }
    // the edges of a piece (creases only), copied to every placement and merged into one line mesh
    const edgeCache = {};
    function twin(p, list, mat = lineMat) {
      const key = p.parts.map(q => q.geo.uuid).join();
      if (!edgeCache[key]) {
        const gs = p.parts.filter(q => !(q.mat.name || '').startsWith('wb_glow')).map(q => { const e = new THREE.EdgesGeometry(q.geo, 35); e.deleteAttribute('normal'); e.applyMatrix4(q.rel); return e; });
        edgeCache[key] = gs.length ? BGU.mergeGeometries(gs) : new THREE.BufferGeometry();
        gs.forEach(x => x.dispose());
      }
      const src = edgeCache[key], all = list.map(M => src.clone().applyMatrix4(M));
      const geo = BGU.mergeGeometries(all); all.forEach(x => x.dispose());
      const ls = new THREE.LineSegments(geo, mat); ls.frustumCulled = false; ls.userData.ownGeo = true; return ls;
    }

    // one piece's edges as a line mesh in its own frame (the ghost of a cover piece in the camera's way)
    function edges(name, mat) { const p = pieces[name]; if (!p || !BGU) return new THREE.Group(); const ls = twin(p, [new THREE.Matrix4()], mat); ls.visible = false; return ls; }

    // ---------- shared bits ----------
    function canvasTex(w, h, draw, srgb = true) {
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h; draw(cv.getContext('2d'), w, h);
      const t = keep(new THREE.CanvasTexture(cv)); if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
    }
    const softTex = canvasTex(64, 64, c => { const g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(255,255,255,.4)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); });
    const codeTex = canvasTex(512, 512, c => {
      c.font = '18px monospace'; const CH = '01{}[]<>/=+*#$abcdef';
      for (let x = 0; x < 512; x += 14) for (let y = 0; y < 512; y += 20) if (Math.random() < 0.5) { c.fillStyle = `rgba(255,255,255,${(0.15 + Math.random() * 0.8).toFixed(2)})`; c.fillText(CH[Math.floor(Math.random() * CH.length)], x, y); }
    });
    codeTex.wrapS = codeTex.wrapT = THREE.RepeatWrapping;
    function metresUV(geo, k = 1) { const uv = geo.attributes.uv, p = geo.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) * k, -p.getZ(i) * k); return geo; }

    // the floor: real concrete with steel seams near the fight, a glowing grid past the boundary
    const FLOOR = { uLine: { value: C('#2fd6a0', 0.5) }, uPool: { value: 1 } };
    let floorM = null;
    function floorMat() {
      if (floorM) return floorM;
      const [tile, k] = SETS.floor;
      const m = new THREE.MeshBasicMaterial({ map: tex('floor_d.jpg', true, 1 / tile), color: new THREE.Color(k, k, k) });
      m.onBeforeCompile = sh => {
        inject(sh, FLOOR);
        sh.fragmentShader = DIG_PARS + '\nuniform vec3 uLine; uniform float uPool;\n' + sh.fragmentShader.replace('#include <fog_fragment>', `
          { float r = length(vWbW.xz);
            // light pooled round the fight, falling off outward; steel seams every 6 m
            vec2 sm = abs(fract(vWbW.xz / 6.0 + 0.5) - 0.5) * 6.0; float seam = 1.0 - smoothstep(0.05, 0.14, min(sm.x, sm.y));
            gl_FragColor.rgb *= mix(0.5, 1.2, uPool * (1.0 - smoothstep(10.0, 34.0, r)));
            gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.05, 0.06, 0.065), seam * 0.8);
            float dg = wbDig();
            // past the boundary the floor gives way to a dark grid: 2 m lines and brighter 10 m lines
            vec2 g1 = abs(fract(vWbW.xz / 2.0 + 0.5) - 0.5) * 2.0, g2 = abs(fract(vWbW.xz / 10.0 + 0.5) - 0.5) * 10.0;
            float ln = max(1.0 - smoothstep(0.0, 0.06, min(g1.x, g1.y)), 1.6 * (1.0 - smoothstep(0.0, 0.1, min(g2.x, g2.y))));
            vec3 grid = vec3(0.004, 0.008, 0.01) + uLine * ln;
            gl_FragColor.rgb = mix(gl_FragColor.rgb, grid, smoothstep(0.85, 1.0, dg));
            float eg = smoothstep(0.7, 0.92, dg) * (1.0 - smoothstep(0.92, 1.05, dg));
            gl_FragColor.rgb += uEdge * eg * 0.9; }
          #include <fog_fragment>`);
      };
      m.customProgramCacheKey = () => 'wbfloor';
      return (floorM = keep(m));
    }

    // ---------- the places ----------
    const groups = {}, built = {};
    const COVER_R = 13.5, COVER_A = [-0.45, 0.45, -1.4, 1.4, -2.45, 2.45];
    const CLIMB = [[0.95, 19.5], [-0.95, 19.5], [Math.PI, 19]];
    // the hole the boss smashes through the hall floor, centred at (0, 2): the vault's ceiling has it too
    const HOLE = new V(0, 30, 2), HOLE_R = 14;
    const water = { mesh: null, mat: null, rt: null, cam: new THREE.PerspectiveCamera(), n: 0, falls: [], Y: 0 };
    const sky = { mat: null, code: null, debris: [], cityLines: null };

    function fightPieces(G, kind) {
      // cover: racks in the hall, heavy pillars below and on the roof, the long side to the fight
      const coverPiece = kind === 'hall' ? 'coverrack' : 'coverpillar', y0 = kind === 'vault' ? -0.5 : 0, cr = kind === 'roof' ? 15.5 : COVER_R;
      const cover = COVER_A.map((a, i) => {
        const g = mesh(coverPiece); g.position.set(Math.sin(a) * cr, y0, Math.cos(a) * cr); g.rotation.y = a;
        G.add(g);
        return { g, hp: 3, piece: coverPiece, a, i, home: g.position.clone() };
      });
      const climbs = CLIMB.map(([a, r]) => { const g = mesh('ruin'); g.position.set(Math.sin(a) * r, kind === 'vault' ? -0.6 : 0, Math.cos(a) * r); g.rotation.y = a + Math.PI / 2; G.add(g); return { g, a, r, top: 5.1 + (kind === 'vault' ? -0.6 : 0) }; });
      return { cover, climbs };
    }

    function buildHall() {
      const G = new THREE.Group(); G.name = 'wb-hall';
      const floor = new THREE.Mesh(metresUV(keep(new THREE.CircleGeometry(150, 64).rotateX(-Math.PI / 2))), floorMat()); G.add(floor);
      // the floor with the hole the boss smashes (the fall into the vaults)
      const holed = new THREE.Group(); holed.visible = false; G.add(holed);
      { const hf = new THREE.Mesh(metresUV(keep(new THREE.RingGeometry(HOLE_R, 150, 72, 3).rotateX(-Math.PI / 2))), floorMat()); hf.position.z = HOLE.z; holed.add(hf);
        const band = new THREE.Mesh(keep(new THREE.CylinderGeometry(HOLE_R, HOLE_R, 1.4, 72, 1, true)), keep(new THREE.MeshBasicMaterial({ map: tex('debris_d.jpg', true, 1 / 3), color: '#4a4440', side: THREE.BackSide })));
        band.position.set(0, -0.7, HOLE.z); holed.add(band);
        const rim = new THREE.Mesh(keep(new THREE.RingGeometry(HOLE_R, HOLE_R + 0.3, 96).rotateX(-Math.PI / 2)), role('glow_r')); rim.position.set(0, 0.04, HOLE.z); holed.add(rim); }
      // glowing inlays round the fight
      const ringA = new THREE.Mesh(keep(new THREE.RingGeometry(16.2, 16.45, 160).rotateX(-Math.PI / 2)), role('glow_a')); ringA.position.y = 0.03; G.add(ringA);
      const ringB = new THREE.Mesh(keep(new THREE.RingGeometry(16.75, 16.82, 160).rotateX(-Math.PI / 2)), role('glow_b')); ringB.position.y = 0.03; G.add(ringB);
      const rl = []; for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2 + Math.PI / 12; rl.push(place(Math.sin(a) * 27, 0.03, Math.cos(a) * 27, a)); }
      const rlm = new THREE.InstancedMesh(keep(new THREE.BoxGeometry(0.14, 0.04, 19)), role('glow_b'), rl.length); rl.forEach((M, i) => rlm.setMatrixAt(i, M)); G.add(rlm);
      G.userData = { floor, holed, bits: [ringA, ringB, rlm] };
      // the rows: walls of racks three high whose top rows dissolve into code, aisles between
      const rw = []; for (let k = 0; k < 17; k++) { if (k % 6 === 2) continue; const a = k / 17 * Math.PI * 2; rw.push(place(Math.sin(a) * 41, 0, Math.cos(a) * 41, a + Math.PI)); }
      G.add(inst('rackwall', rw));
      const rw2 = []; for (let k = 0; k < 22; k++) { if (k % 6 === 4) continue; const a = (k + 0.5) / 22 * Math.PI * 2; rw2.push(place(Math.sin(a) * 52, 0, Math.cos(a) * 52, a + Math.PI)); }
      G.add(twin(pieces.rackwall, rw2));          // the far row is code only
      const cols = []; for (let k = 0; k < 12; k++) { const a = (k + 0.5) / 12 * Math.PI * 2; cols.push(place(Math.sin(a) * 35, 0, Math.cos(a) * 35, a)); }
      G.add(inst('pillar', cols));
      const walls = []; for (let k = 0; k < 30; k++) { const a = k / 30 * Math.PI * 2; walls.push(place(Math.sin(a) * 62, 0, Math.cos(a) * 62, a + Math.PI)); }
      G.add(twin(pieces.wall, walls));
      const tr = []; for (let k = 0; k < 12; k++) { const a = (k + 0.5) / 12 * Math.PI * 2; tr.push(place(Math.sin(a) * 24, 33.5, Math.cos(a) * 24, a + Math.PI / 2)); }
      G.add(twin(pieces.truss, tr));
      const lamps = []; for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2; lamps.push(place(Math.sin(a) * 26, 24, Math.cos(a) * 26, a + Math.PI / 2)); }
      G.add(inst('lamp', lamps, false));
      return G;
    }

    // ---------- water: a planar reflection drawn small and rippled ----------
    const rippleTex = canvasTex(256, 256, (c, w, h) => {
      const img = c.createImageData(w, h);
      const H = (x, y) => Math.sin(x * 0.11 + Math.sin(y * 0.07) * 2) * 0.5 + Math.sin(y * 0.13 + x * 0.05) * 0.35 + Math.sin((x + y) * 0.21) * 0.15;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const sx = (x / w) * Math.PI * 2 * 9, sy = (y / h) * Math.PI * 2 * 9;
        const hx = H(sx + 0.5, sy) - H(sx - 0.5, sy), hy = H(sx, sy + 0.5) - H(sx, sy - 0.5);
        const i = (y * w + x) * 4; img.data[i] = 128 + hx * 90; img.data[i + 1] = 128 + hy * 90; img.data[i + 2] = 255; img.data[i + 3] = 255;
      }
      c.putImageData(img, 0, 0);
    }, false);
    rippleTex.wrapS = rippleTex.wrapT = THREE.RepeatWrapping;
    // splash rings on the water (moves.js adds them where things land): x, z, start time, size
    const RINGS = 8;
    function buildWater() {
      const u = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { tRef: { value: null }, tRip: { value: null }, uTM: { value: new THREE.Matrix4() }, uT: { value: 0 }, uDeep: { value: C('#03090b') },
        uTint: { value: C('#a8dce4') }, uRef: { value: 0 }, uLine: { value: C('#36d6e6', 0.4) }, uRings: { value: Array.from({ length: RINGS }, () => new THREE.Vector4(0, 0, -99, 1)) } }]);
      u.tRip.value = rippleTex; u.uLine = FLOOR.uLine;
      const mat = keep(new THREE.ShaderMaterial({ uniforms: u, fog: true,
        vertexShader: `uniform mat4 uTM; varying vec4 vRef; varying vec3 vW; varying vec3 vView;
          #include <fog_pars_vertex>
          void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vRef = uTM * w; vView = cameraPosition - w.xyz;
            vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;
            #include <fog_vertex>
          }`,
        fragmentShader: `uniform sampler2D tRef; uniform sampler2D tRip; uniform float uT; uniform vec3 uDeep; uniform vec3 uTint; uniform float uRef; uniform vec3 uLine;
          uniform vec4 uRings[${RINGS}];
          varying vec4 vRef; varying vec3 vW; varying vec3 vView;
          #include <fog_pars_fragment>
          void main() {
            vec2 a = texture2D(tRip, vW.xz * 0.045 + vec2(uT * 0.011, uT * 0.017)).xy - 0.5;
            vec2 b = texture2D(tRip, vW.xz * 0.11 - vec2(uT * 0.02, uT * 0.006)).xy - 0.5;
            vec2 n = a + b * 0.6;
            // rings running out from splashes
            float ring = 0.0;
            for (int i = 0; i < ${RINGS}; i++) { vec4 R = uRings[i]; float age = uT - R.z; if (age < 0.0 || age > 3.0) continue;
              vec2 d = vW.xz - R.xy; float r = length(d), front = age * 5.0 * R.w;
              float w = exp(-pow((r - front) / (0.6 * R.w), 2.0)) * (1.0 - age / 3.0);
              n += normalize(d + 1e-4) * w * 0.35; ring += w; }
            vec3 V = normalize(vView);
            float fres = 0.22 + 0.78 * pow(1.0 - max(V.y, 0.0), 3.0);
            vec2 uv = vRef.xy / vRef.w + n * 0.05;
            vec3 ref = uRef > 0.5 ? texture2D(tRef, uv).rgb : uTint * 0.05;
            vec3 col = uDeep + ref * uTint * fres;
            // far out the water is half code: a faint grid under the surface
            float r = length(vW.xz); vec2 g = abs(fract(vW.xz / 4.0 + 0.5) - 0.5) * 4.0;
            col += uLine * 0.6 * (1.0 - smoothstep(0.0, 0.08, min(g.x, g.y))) * smoothstep(34.0, 52.0, r);
            // glints off the ripples, and the splash rings' white
            col += vec3(0.6, 0.8, 0.85) * pow(max(0.0, n.x + n.y), 3.0) * 0.7 * fres + vec3(0.7, 0.85, 0.9) * ring * 0.35;
            gl_FragColor = vec4(col, 1.0);
            #include <fog_fragment>
            #include <colorspace_fragment>
          }` }));
      water.mat = mat;
      water.mesh = new THREE.Mesh(keep(new THREE.CircleGeometry(150, 48).rotateX(-Math.PI / 2)), mat);
      water.mesh.userData.water = true;
      water.ring = (x, z, t, size = 1) => { const R = mat.uniforms.uRings.value; let o = R[0]; for (const r of R) if (r.z < o.z) o = r; o.set(x, z, t, size); };
      return water.mesh;
    }
    const plane = new THREE.Plane(new V(0, 1, 0), 0), clipV = new THREE.Vector4(), qV = new THREE.Vector4(), bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    const cc = new THREE.Color();
    function waterRender() {
      if (!water.mesh || !water.mesh.parent || !water.mesh.parent.visible) return;
      const q = quality(), every = q === 'high' ? 1 : q === 'medium' ? 2 : 0;
      water.mat.uniforms.uRef.value = every ? 1 : 0;
      if (!every || (water.n++ % every)) return;
      const div = q === 'high' ? 3 : 4;
      const sz = renderer.getDrawingBufferSize(new THREE.Vector2()), w = Math.max(64, Math.floor(sz.x / div)), h = Math.max(64, Math.floor(sz.y / div));
      if (!water.rt || water.rt.width !== w || water.rt.height !== h) { if (water.rt) water.rt.dispose(); water.rt = new THREE.WebGLRenderTarget(w, h); water.mat.uniforms.tRef.value = water.rt.texture; }
      // the mirror camera, as three.js's Reflector builds it: position, target and up reflected in the water's
      // plane (y = Y), so it stays a proper camera (no flipped winding)
      const Y = water.mesh.getWorldPosition(v1).y, c = water.cam;
      camera.getWorldPosition(v1); camera.getWorldDirection(v2).add(v1);
      c.position.set(v1.x, 2 * Y - v1.y, v1.z);
      c.up.set(0, 1, 0).applyQuaternion(camera.quaternion); c.up.y = -c.up.y;
      c.lookAt(v2.x, 2 * Y - v2.y, v2.z);
      c.updateMatrixWorld();
      c.projectionMatrix.copy(camera.projectionMatrix); c.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
      water.mat.uniforms.uTM.value.copy(bias).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
      // cut everything under the water with an oblique near plane (Reflector's trick): clipping planes would
      // make every material in the scene compile a second program
      plane.setFromNormalAndCoplanarPoint(v1.set(0, 1, 0), v2.set(0, Y, 0)).applyMatrix4(c.matrixWorldInverse);
      clipV.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
      const pm = c.projectionMatrix.elements;
      qV.set((Math.sign(clipV.x) + pm[8]) / pm[0], (Math.sign(clipV.y) + pm[9]) / pm[5], -1, (1 + pm[10]) / pm[14]);
      clipV.multiplyScalar(2 / clipV.dot(qV));
      pm[2] = clipV.x; pm[6] = clipV.y; pm[10] = clipV.z + 1 - 0.003; pm[14] = clipV.w;
      const rtOld = renderer.getRenderTarget();
      water.mesh.visible = false;
      renderer.setRenderTarget(water.rt);
      const fl = scene.background; scene.background = null; renderer.getClearColor(cc); const ca = renderer.getClearAlpha();
      renderer.setClearColor(scene.fog.color, 1); renderer.clear(); renderer.setClearColor(cc, ca);
      renderer.render(scene, c);
      scene.background = fl;
      renderer.setRenderTarget(rtOld);
      water.mesh.visible = true;
    }

    const shaftTex = canvasTex(8, 128, (c, w, h) => { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(0.6, 'rgba(255,255,255,0.25)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h); });
    const fallTex = canvasTex(64, 256, (c, w, h) => { for (let i = 0; i < 90; i++) { c.fillStyle = `rgba(255,255,255,${(Math.random() * 0.5 + 0.1).toFixed(2)})`; c.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 20 + Math.random() * 60); } });
    fallTex.wrapS = fallTex.wrapT = THREE.RepeatWrapping;
    function buildVault() {
      const G = new THREE.Group(); G.name = 'wb-vault';
      G.add(buildWater());
      const tanks = []; for (let k = 0; k < 9; k++) { const a = (k + 0.3) / 9 * Math.PI * 2; tanks.push(place(Math.sin(a) * 47, -1.6, Math.cos(a) * 47, a)); }
      G.add(inst('tank', tanks));
      const stacks = []; for (let k = 0; k < 12; k++) { const a = (k + 0.5) / 12 * Math.PI * 2 + rnd(-0.06, 0.06), r = rnd(38, 42); stacks.push(place(Math.sin(a) * r, -1.2 - rnd(0, 1), Math.cos(a) * r, a + Math.PI + rnd(-0.4, 0.4), 1, rnd(-0.15, 0.15), rnd(-0.2, 0.2))); }
      G.add(inst('stack', stacks));
      const walls = []; for (let k = 0; k < 28; k++) { const a = k / 28 * Math.PI * 2; walls.push(place(Math.sin(a) * 60, -1.6, Math.cos(a) * 60, a + Math.PI)); }
      G.add(inst('vwall', walls));
      const cw = []; for (let k = 0; k < 9; k++) { const a = (k + 0.8) / 9 * Math.PI * 2; cw.push(place(Math.sin(a) * 47, 11, Math.cos(a) * 47, a + Math.PI / 2)); }
      G.add(twin(pieces.catwalk, cw));
      // the ceiling with the hole the fight came through, a shaft of light and water pouring in
      const ceil = new THREE.Mesh(metresUV(keep(new THREE.RingGeometry(HOLE_R, 70, 64, 2).rotateX(Math.PI / 2))), role('conc')); ceil.position.copy(HOLE); G.add(ceil);
      const sh = mesh('shaft'); sh.position.set(HOLE.x, HOLE.y - 26, HOLE.z); sh.scale.set(HOLE_R / 9, 1, HOLE_R / 9); G.add(sh);
      const rim = new THREE.Mesh(keep(new THREE.RingGeometry(HOLE_R, HOLE_R + 0.3, 96).rotateX(Math.PI / 2)), role('glow_a')); rim.position.set(HOLE.x, HOLE.y - 0.05, HOLE.z); G.add(rim);
      const beamMat = keep(new THREE.MeshBasicMaterial({ map: shaftTex, color: C('#bfe8ff', 0.02), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      const beam = new THREE.Mesh(keep(new THREE.CylinderGeometry(HOLE_R - 4, HOLE_R + 1, 31, 32, 1, true)), beamMat); beam.position.set(HOLE.x, HOLE.y - 15.5, HOLE.z); G.add(beam);
      const fallMat = keep(new THREE.MeshBasicMaterial({ map: fallTex, color: C('#cfefff', 0.35), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      water.falls = [];
      for (const a of [0.6, 2.4, 4.3]) {
        const f = new THREE.Mesh(keep(new THREE.PlaneGeometry(2.4, 30)), fallMat); f.position.set(HOLE.x + Math.sin(a) * (HOLE_R + 0.2), 15, HOLE.z + Math.cos(a) * (HOLE_R + 0.2)); f.rotation.y = a; G.add(f);
        water.falls.push({ a, f, x: f.position.x, z: f.position.z });
      }
      water.fallTex = fallTex;
      G.userData = {};
      return G;
    }

    const winTex = canvasTex(128, 256, (c, w, h) => {
      c.fillStyle = '#05070b'; c.fillRect(0, 0, w, h);
      for (let y = 4; y < h; y += 8) for (let x = 3; x < w; x += 7) {
        const r = Math.random();
        if (r < 0.32) { c.fillStyle = r < 0.08 ? '#9fd8ff' : r < 0.2 ? '#ffcf8a' : '#ff9a5a'; c.globalAlpha = 0.5 + Math.random() * 0.5; c.fillRect(x, y, 4, 4); c.globalAlpha = 1; }
      }
    });
    winTex.wrapS = winTex.wrapT = THREE.RepeatWrapping;
    function buildRoof() {
      const G = new THREE.Group(); G.name = 'wb-roof';
      // the sky sits inside the camera's far plane (220) and is drawn first, behind everything
      sky.mat = keep(new THREE.MeshBasicMaterial({ map: tex('sky.jpg', true), side: THREE.BackSide, fog: false, depthWrite: false, depthTest: false, color: C('#9aa8d8') }));
      const sph = new THREE.Mesh(keep(new THREE.SphereGeometry(150, 40, 20)), sky.mat); sph.renderOrder = -2; sph.frustumCulled = false; G.add(sph);
      sky.domes = [sph];
      // the code sky: falling characters over the stars
      const ct = keep(codeTex.clone()); ct.needsUpdate = true; ct.repeat.set(24, 6);
      sky.code = keep(new THREE.MeshBasicMaterial({ map: ct, side: THREE.BackSide, fog: false, depthWrite: false, depthTest: false, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, color: C('#3ee6ff') }));
      const csp = new THREE.Mesh(keep(new THREE.SphereGeometry(145, 40, 16, 0, Math.PI * 2, 0, Math.PI * 0.55)), sky.code); csp.renderOrder = -1; csp.frustumCulled = false; G.add(csp);
      sky.domes.push(csp);
      const deck = mesh('deck'); G.add(deck);
      const hv = []; for (const [a, r] of [[0.9, 27], [2.0, 29], [3.6, 26], [4.6, 30], [5.5, 27]]) hv.push(place(Math.sin(a) * r, 0, Math.cos(a) * r, a + rnd(-0.3, 0.3)));
      G.add(inst('hvac', hv));
      const ms = []; for (const [a, r] of [[1.4, 33], [3.1, 34], [5.0, 32]]) ms.push(place(Math.sin(a) * r, 0, Math.cos(a) * r, a));
      G.add(inst('mast', ms));
      const pa = []; for (let k = 0; k < 20; k++) { const a = k / 20 * Math.PI * 2; if (k % 4 === 3) continue; pa.push(place(Math.sin(a) * 34.5, 0, Math.cos(a) * 34.5, a + Math.PI)); }
      G.add(inst('parapet', pa));
      // the city far below, half grid: the near towers real and lit, the far ones lines
      const N = 110, bg = keep(new THREE.BoxGeometry(1, 1, 1)), list = [];
      for (let i = 0; i < N; i++) {
        const a = rnd(0, Math.PI * 2), r = rnd(80, 205), w = rnd(9, 22), top = rnd(-60, 12);
        list.push(place(Math.sin(a) * r, (top - 260) / 2, Math.cos(a) * r, rnd(0, 3), 1).multiply(new THREE.Matrix4().makeScale(w, top + 260, w * rnd(0.7, 1.3))));
      }
      const cityMat = keep(new THREE.MeshBasicMaterial({ map: winTex, color: C('#ffffff', 1.1) }));
      const CITY = { uDig: { value: new THREE.Vector4(120, 175, 400, 500) } };
      cityMat.onBeforeCompile = sh => {
        Object.assign(sh.uniforms, DIG, CITY);
        sh.vertexShader = 'varying vec3 vWbW;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n' + VERT_W);
        sh.fragmentShader = DIG_PARS + '\n' + sh.fragmentShader.replace('#include <fog_fragment>', '{ if (wbDig() > 1.0) discard; }\n#include <fog_fragment>');
      };
      cityMat.customProgramCacheKey = () => 'wbcity';
      const city = new THREE.InstancedMesh(bg, cityMat, N); list.forEach((M, i) => city.setMatrixAt(i, M)); G.add(city);
      sky.cityLines = keep(new THREE.LineBasicMaterial({ color: C('#3ee6ff', 0.3), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      const far = list.filter(M => v1.setFromMatrixPosition(M).length() > 125);
      if (BGU) G.add(twin({ parts: [{ geo: bg, rel: new THREE.Matrix4(), mat: { name: 'x' } }] }, far, sky.cityLines));
      // a few big torn pieces hanging in the air with their neon still lit
      sky.debris = [];
      for (let i = 0; i < 10; i++) {
        const g = mesh(['slab', 'slab_c0', 'coverpillar_c0', 'coverrack_c3'][i % 4]);
        const d = { g, a: rnd(0, Math.PI * 2), r: rnd(32, 70), y: rnd(10, 40), s: rnd(1, 2), w: rnd(-0.02, 0.02), sp: new V(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)), ph: rnd(0, 6) };
        g.scale.setScalar(d.s); G.add(g); sky.debris.push(d);
      }
      G.userData = { deck };
      return G;
    }

    // ---------- looks ----------
    const hemi = new THREE.HemisphereLight('#a9bccb', '#0b0e10', 0.45); scene.add(hemi);
    let cur = 0, ready = false, envOn = null, holdBoth = false;
    const BUILD = { hall: buildHall, vault: buildVault, roof: buildRoof };
    const pend = {};
    // build a place, loading its files first; the place in use stays until show() swaps
    function need(kind) {
      if (groups[kind]) return Promise.resolve(groups[kind]);
      pend[kind] ||= Promise.all(FILES[kind].map(file)).then(() => {
        delete pend[kind];
        if (groups[kind] || gone) return groups[kind];
        const G = BUILD[kind](); built[kind] = fightPieces(G, kind);
        G.visible = false; env.add(G); groups[kind] = G;
        return G;
      });
      return pend[kind];
    }
    function drop(kind) {
      const G = groups[kind]; if (!G) return;
      env.remove(G); delete groups[kind]; delete built[kind];
      G.traverse(o => { if (o.userData.ownGeo) o.geometry.dispose(); else if (o.isInstancedMesh) o.dispose(); });
      if (kind === 'vault') { if (water.rt) water.rt.dispose(); water.rt = null; water.mesh = null; water.falls = []; }
      if (kind === 'roof') { sky.debris = []; sky.cityLines = null; }
    }
    function show(kind) {
      for (const k in groups) groups[k].visible = k === kind;
      envOn = kind;
      // one place at a time: the others are dropped once the new one shows (a transition holds both)
      const nx = LOOKS[cur + 1] && LOOKS[cur + 1].env;
      if (!holdBoth) for (const k in groups) if (k !== kind && k !== nx) drop(k);
    }
    function applyLook(i) {
      const L = LOOKS[i];
      glow.a.set(L.a).multiplyScalar(2.2); glow.b.set(L.b).multiplyScalar(2); glow.w.set(L.w).multiplyScalar(L.wK); glow.r.set(L.r).multiplyScalar(2.2);
      for (const k of 'abwr') if (mats['glow_' + k]) mats['glow_' + k].color.copy(glow[k]);
      tint.set(L.tint);
      for (const k in mats) if (mats[k].userData.k) mats[k].color.copy(tint).multiplyScalar(mats[k].userData.k);
      if (floorM) floorM.color.copy(tint).multiplyScalar(SETS.floor[1]);
      hemi.color.set(L.hemi[0]); hemi.groundColor.set(L.hemi[1]); hemi.intensity = L.hemi[2];
      DIG.uDig.value.set(...L.dig); DIG.uEdge.value.set(L.edge).multiplyScalar(2.2); DIG.uFlick.value = reduce ? 0 : L.flick;
      lineMat.color.set(L.line).multiplyScalar(L.lineK); FLOOR.uLine.value.set(L.line).multiplyScalar(L.lineK * 0.8); FLOOR.uPool.value = L.floorK;
      if (sky.mat && L.sky) sky.mat.color.set(L.sky);
      if (sky.code) { sky.code.opacity = L.codeSky || 0; sky.code.color.set(L.b); }
      if (sky.cityLines) sky.cityLines.color.set(L.line).multiplyScalar(0.4);
      // the boss's damage smoke is a dark cloud indoors; under the lit night sky it would read as a black dome
      const d = ctx.dress && ctx.dress(); if (d && d.smoke && d.smoke.pts) d.smoke.pts.material.uniforms.uCol.value.set(L.env === 'roof' ? '#3c4868' : '#120d0e');
    }
    // switch to phase i's look: builds the place if it isn't built yet
    function look(i) {
      cur = i;
      const kind = LOOKS[i].env;
      return need(kind).then(() => {
        if (gone || cur !== i) return;
        (ctx.hide || []).forEach(o => { if (o) o.visible = false; });
        applyLook(i); show(kind); ready = true;
        // the next place is built (hidden, its shaders compiled) a few seconds into the phase before it, so the
        // cutscene doesn't stall on a slow machine; only one place is ever drawn
        const nx = LOOKS[i + 1];
        if (nx && nx.env !== kind) setTimeout(() => { if (!gone && cur === i) need(nx.env).then(G => { if (G && !gone && renderer.compileAsync) { G.visible = true; renderer.compileAsync(G, camera, scene).catch(() => {}).finally(() => { if (envOn !== nx.env) G.visible = false; }); G.visible = false; } }); }, 4000);
      }).catch(e => console.warn('wb stages', e));
    }
    // the next place is fetched and built while the current one is still in use (during a transition)
    function preload(i) { return need(LOOKS[i].env); }

    // ---------- every frame ----------
    const dbg = { V, cam: null, bot: null, boss: null, poses: [], envRot: null };
    function tick(t, dt) {
      DIG.uT.value = reduce ? 0 : t;
      if (!ready) return;
      const L = LOOKS[cur];
      if (!moves || !moves.ownsFog()) { scene.fog.color.set(L.fog); scene.fog.near = L.near; scene.fog.far = L.far; scene.background.set(L.fog); }
      // Gid, 1 Dec 2026: "I prefer crisper, more contrast colors": the glow is held to light sources and the code lines
      const bl = ctx.bloom && ctx.bloom(); if (bl) { bl.strength = Math.min(bl.strength, 0.34); bl.radius = 0.12; bl.threshold = 0.86; }
      if (ctx.codeWall) { const w = ctx.codeWall; w.visible = L.code > 0 && envOn !== 'roof'; w.scale.set(1.25, 1.1, 1.25); w.material.opacity = L.code; }
      if (envOn === 'vault' && water.mat) {
        water.mat.uniforms.uT.value = t;
        if (!reduce && water.fallTex) water.fallTex.offset.y += dt * 0.9;
      }
      if (envOn === 'roof') {
        if (sky.code && !reduce) sky.code.map.offset.y += dt * 0.02;
        for (const d of sky.debris) {
          const a = d.a + (reduce ? 0 : t * d.w), sp = reduce ? 0 : 0.12;
          d.g.position.set(Math.sin(a) * d.r, d.y + Math.sin(t * 0.4 + d.ph) * (reduce ? 0 : 0.6), Math.cos(a) * d.r);
          d.g.rotation.set(d.ph + d.sp.x * t * sp, d.ph * 2 + d.sp.y * t * sp, d.sp.z * t * sp);
        }
      }
      if (moves) moves.tick(t, dt);
      // test overrides for stills
      if (dbg.envRot !== null) env.rotation.y = dbg.envRot;
      if (dbg.boss && ctx.root()) { const r = ctx.root(); r.position.x = dbg.boss.p.x; r.position.z = dbg.boss.p.z; if (dbg.boss.p.y) r.position.y = dbg.boss.p.y; if (dbg.boss.ry !== undefined) r.rotation.y = dbg.boss.ry; }
      if (dbg.bot && ctx.you()) { const g = ctx.you(); g.position.copy(dbg.bot.p); if (dbg.bot.ry !== undefined) g.rotation.set(dbg.bot.rx || 0, dbg.bot.ry, dbg.bot.rz || 0, 'YXZ'); }
      if (moves && !dbg.cam && moves.camera(t, camera)) camera.updateProjectionMatrix();
      if (dbg.cam) { camera.position.copy(dbg.cam.p); camera.lookAt(dbg.cam.l); if (dbg.cam.fov && camera.fov !== dbg.cam.fov) { camera.fov = dbg.cam.fov; camera.updateProjectionMatrix(); } }
      camera.updateMatrixWorld();
      // the sky stays centred on the camera, so none of it ever falls past the far plane (220)
      if (groups.roof && groups.roof.visible && sky.domes) { camera.getWorldPosition(v1); groups.roof.updateMatrixWorld(); groups.roof.worldToLocal(v1); sky.domes.forEach(m => m.position.copy(v1)); }
      waterRender();
    }
    function poses(L, t) { for (const p of dbg.poses) L.push(p); if (moves) moves.poses(L, t); }
    let detail = 1;
    // adaptive quality: below 0.45 the code twins go (the far half then fades into fog)
    function setDetail(d) { detail = d; for (const k in groups) groups[k].traverse(o => { if (o.isLineSegments && o.userData.ownGeo) o.visible = d > 0.45; }); }

    // the fight's moves (js/app/wb/moves.js): cover, climb, the thrown slab, the transitions, the collapse
    const api = { THREE, ctx, groups, built, pieces, mesh, edges, role, glow, place, keep, canvasTex, softTex, LOOKS, HOLE, HOLE_R, COVER_R, DIG, water, sky,
      need, drop, show, look, applyLook, preload, setHold: on => { holdBoth = on; }, dbg, get cur() { return cur; }, get env() { return envOn; }, get detail() { return detail; } };
    const moves = window.WBMoves ? WBMoves.create(api) : null;
    api.moves = moves;

    function dispose() {
      gone = true;
      if (moves) moves.dispose();
      scene.remove(hemi);
      for (const k in groups) drop(k);
      Object.values(edgeCache).forEach(g => g.dispose());
      own.forEach(x => x.dispose && x.dispose());
      if (water.rt) water.rt.dispose();
    }
    return Object.assign(api, { ready: Promise.resolve(true), tick, poses, setDetail, dispose,
      stage: n => moves && moves.still(n), reset: () => moves && moves.reset() });
  }
  return { create, LOOKS };
})();
