// The World Boss stages (Gid, 30 Nov 2026: "multi stages with different environments"). The raid moves
// through three places as Syntax Error's HP drops, five looks in all, one per phase:
//   0 Online          the server hall: racks in rows, concrete columns, trusses and work lights
//   1 Corrupted       the same hall on emergency power: red alarm light, the racks gone red
//   2 Memory leak     the flooded undercity under the hall: cooling tanks, broken stacks, a light shaft
//   3 Kernel exposed  the broken roof under the night sky, the city below, debris floating
//   4 Kernel panic    the roof falling apart, the sky gone red
// Pieces are modelled in Blender (tools/wb/kit.py) and stored without textures; this file swaps their
// role materials (conc, metal, glow_a, ...) for shared Poly Haven materials (assets/wb/tex/).
// Everything sits in boss3d's env group, so it turns with the orbit. The pieces the fight uses
// (cover, climb piles, slabs the boss tears up) are made here too.
//   WBStages.create(ctx) -> { ready, look(i, instant), tick(t, dt), poses(L, t), dbg, dispose() }
//   ctx: { THREE, scene, env, camera, renderer, kit, root, raidPos, you, calm, reduce, hide: [old backdrop] }
window.WBStages = (() => {
  const BASE = 'assets/wb/';
  // what each phase looks like
  const LOOKS = [
    { env: 'hall', fog: '#04080a', near: 42, far: 150, a: '#4dff9a', b: '#3ee6ff', w: '#e6f2ff', r: '#ff3a3a', wK: 1.6, hemi: ['#a9bccb', '#0b0e10', 0.45], envK: 0.55,
      lights: [['#cfe6ff', 0, 26, 0, 1400, 90], ['#4dff9a', 0, 3, -26, 600, 60]], bloom: 1 },
    { env: 'hall', fog: '#0a0304', near: 34, far: 130, a: '#ff2a3a', b: '#f29d30', w: '#ffb0a0', r: '#ff2020', wK: 0.35, hemi: ['#c8606a', '#0b0506', 0.35], envK: 0.4,
      lights: [['#ff2a2a', 0, 24, 0, 1500, 90], ['#ff6a3d', 0, 3, -26, 700, 60]], bloom: 1.1, alarm: 1 },
    { env: 'vault', fog: '#06100f', near: 22, far: 115, a: '#f29d30', b: '#3ee6ff', w: '#ffd49a', r: '#ff4d2e', wK: 1.2, hemi: ['#6f9a98', '#0a0806', 0.4], envK: 0.6,
      lights: [['#ffb057', 0, 22, 0, 1800, 85], ['#36d6e6', 0, 4, -24, 900, 60]], bloom: 1.05 },
    { env: 'roof', fog: '#0b0f1c', near: 60, far: 330, a: '#ff6a3d', b: '#3ee6ff', w: '#dfe8ff', r: '#ff3030', wK: 1.2, hemi: ['#7d8cc0', '#0b0a10', 0.5], envK: 0.7, sky: '#9aa8d8',
      lights: [['#9fb2ff', -20, 40, 20, 2500, 140], ['#ff6a3d', 0, 6, -20, 900, 60]], bloom: 1 },
    { env: 'roof', fog: '#170509', near: 45, far: 260, a: '#ff2a3a', b: '#f29d30', w: '#ffc0b0', r: '#ff2020', wK: 0.9, hemi: ['#c06a78', '#0d0507', 0.45], envK: 0.6, sky: '#d8606e',
      lights: [['#ff4a4a', -20, 40, 20, 2400, 140], ['#ff2a3a', 0, 6, -20, 1100, 60]], bloom: 1.15, panic: 1 },
  ];
  // texture sets (tools/wb/textures.py): metres per tile and how metallic the role is
  const SETS = { floor: [6, 0.2, 0.5], conc: [4, 0, 0.42], debris: [3, 0, 0.45], metal: [3, 0.55, 0.75], plate: [1.2, 0.9, 0.6], steel: [2, 0.85, 0.6], grate: [1.6, 0.8, 0.7], rock: [7, 0, 0.55] };
  const ROLE_SET = { floor: 'floor', conc: 'conc', debris: 'debris', metal: 'metal', plate: 'plate', steel: 'steel', grate: 'grate', rock: 'rock' };

  let loaderP = null;
  function loader() {
    loaderP ||= Promise.all([import('three/addons/loaders/GLTFLoader.js'), import('three/addons/libs/meshopt_decoder.module.js')])
      .then(([{ GLTFLoader }, { MeshoptDecoder }]) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder));
    return loaderP;
  }

  function create(ctx) {
    const { THREE, scene, env, camera, renderer } = ctx;
    const V = THREE.Vector3, rnd = (a, b) => a + Math.random() * (b - a);
    const own = [];                    // textures, geometries and materials this file made
    const keep = x => (own.push(x), x);
    const C = (h, k = 1) => new THREE.Color(h).multiplyScalar(k);
    const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
    const smooth = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
    const reduce = !!ctx.reduce, calm = !!ctx.calm;

    // ---------- materials ----------
    const tl = new THREE.TextureLoader();
    const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    function tex(name, srgb, rep) {
      const t = keep(tl.load(BASE + 'tex/' + name));
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      if (rep) t.repeat.set(rep, rep);
      return t;
    }
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envMaps = {};
    function envMap(name) {
      if (envMaps[name]) return envMaps[name];
      const holder = { tex: null, mats: [] };
      envMaps[name] = holder;
      tl.load(BASE + 'tex/' + name, t => {
        t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace;
        holder.tex = keep(pmrem.fromEquirectangular(t).texture); t.dispose();
        holder.mats.forEach(m => { m.envMap = holder.tex; m.needsUpdate = true; });
      });
      return holder;
    }
    const hallEnv = envMap('hall_env.jpg');
    const glow = { a: C('#4dff9a', 2), b: C('#3ee6ff', 2), w: C('#ffffff', 1.6), r: C('#ff3a3a', 2) };
    const mats = {};
    function role(name) {
      if (mats[name]) return mats[name];
      let m;
      if (name.startsWith('glow_')) { m = new THREE.MeshBasicMaterial({ color: glow[name[5]] }); }
      else if (name === 'void') m = new THREE.MeshBasicMaterial({ color: '#000000' });
      else if (name === 'cable') m = new THREE.MeshStandardMaterial({ color: '#0b0c0e', roughness: 0.55, metalness: 0.2 });
      else {
        const s = ROLE_SET[name] || 'conc', [tile, metal, tone] = SETS[s], rep = 1 / tile;
        m = new THREE.MeshStandardMaterial({ map: tex(s + '_d.jpg', true, rep), normalMap: tex(s + '_n.jpg', false, rep), roughnessMap: tex(s + '_rm.jpg', false, rep),
          metalness: metal, roughness: 1, envMapIntensity: 0.55, color: new THREE.Color(tone, tone, tone) });
        if (metal > 0) m.metalnessMap = m.roughnessMap;
        m.normalScale.set(1, -1);   // OpenGL normals, flipped for glTF's UV direction
        hallEnv.mats.push(m); if (hallEnv.tex) m.envMap = hallEnv.tex;
      }
      m.name = 'wb_' + name;
      return (mats[name] = keep(m));
    }

    // ---------- pieces from the GLBs ----------
    const pieces = {};
    const files = {};
    function file(name) {
      files[name] ||= loader().then(l => l.loadAsync(BASE + name + '.glb')).then(g => {
        g.scene.updateMatrixWorld(true);
        const inv = new THREE.Matrix4();
        for (const n of g.scene.children) {
          inv.copy(n.matrixWorld).invert();
          const parts = [];
          n.traverse(o => { if (o.isMesh) { parts.push({ geo: keep(o.geometry), mat: role(o.material.name), rel: new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld) }); } });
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
    // many copies of a piece, one draw call per material
    const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), s4 = new V(), e4 = new THREE.Euler();
    function place(x, y, z, ry = 0, s = 1, rx = 0, rz = 0) { e4.set(rx, ry, rz, 'YXZ'); q4.setFromEuler(e4); return new THREE.Matrix4().compose(new V(x, y, z), q4, s4.set(s, s, s)); }
    function inst(name, list) {
      const p = pieces[name], g = new THREE.Group(); g.name = name + '*';
      if (!p || !list.length) return g;
      for (const q of p.parts) {
        const im = new THREE.InstancedMesh(q.geo, q.mat, list.length);
        list.forEach((M, i) => im.setMatrixAt(i, m4.multiplyMatrices(M, q.rel)));
        im.computeBoundingSphere(); g.add(im);
      }
      g.userData.list = list;
      return g;
    }

    // ---------- the three places ----------
    const places = {}, built = {};
    function metresUV(geo, k = 1) { const uv = geo.attributes.uv, p = geo.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) * k, -p.getZ(i) * k); return geo; }
    function strip(len, w, mat) { return new THREE.Mesh(keep(new THREE.BoxGeometry(len, 0.04, w)), mat); }

    // a canvas texture made once
    function canvasTex(w, h, draw, srgb = true) {
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h; draw(cv.getContext('2d'), w, h);
      const t = keep(new THREE.CanvasTexture(cv)); if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
    }
    const softTex = canvasTex(64, 64, (c) => { const g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(255,255,255,.4)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); });

    function buildHall() {
      const G = new THREE.Group(); G.name = 'wb-hall';
      // the floor: damaged concrete, steel seams every 6 m, glowing inlays round the fight
      const floor = new THREE.Mesh(metresUV(keep(new THREE.PlaneGeometry(190, 190).rotateX(-Math.PI / 2))), role('floor'));
      G.add(floor);
      // the same floor with the hole the boss smashes in it (the fall into the vaults)
      const holed = new THREE.Group(); holed.visible = false; G.add(holed);
      { const hf = new THREE.Mesh(metresUV(keep(new THREE.RingGeometry(HOLE_R, 95, 72, 3).rotateX(-Math.PI / 2))), role('floor')); hf.position.z = 2; holed.add(hf);
        const und = new THREE.Mesh(metresUV(keep(new THREE.RingGeometry(HOLE_R, 60, 48, 2).rotateX(Math.PI / 2))), role('conc')); und.position.set(0, -1.4, 2); holed.add(und);
        const band = new THREE.Mesh(keep(new THREE.CylinderGeometry(HOLE_R, HOLE_R, 1.4, 72, 1, true)), role('debris')); band.position.set(0, -0.7, 2); holed.add(band);
        band.material = band.material.clone(); band.material.side = THREE.BackSide; keep(band.material); }
      G.userData.floor = floor; G.userData.holed = holed;
      const seamM = role('steel'), seams = [];
      for (let k = -15; k <= 15; k++) { seams.push(place(k * 6, 0.012, 0, 0, 1)); seams.push(place(0, 0.012, k * 6, Math.PI / 2, 1)); }
      const seamGeo = keep(new THREE.BoxGeometry(0.22, 0.03, 190));
      const sm = new THREE.InstancedMesh(seamGeo, seamM, seams.length); seams.forEach((M, i) => sm.setMatrixAt(i, M)); G.add(sm);
      const ringA = new THREE.Mesh(keep(new THREE.RingGeometry(16.2, 16.45, 160).rotateX(-Math.PI / 2)), role('glow_a')); ringA.position.y = 0.03; G.add(ringA);
      const ringB = new THREE.Mesh(keep(new THREE.RingGeometry(16.7, 16.78, 160).rotateX(-Math.PI / 2)), role('glow_b')); ringB.position.y = 0.03; G.add(ringB);
      const plate = new THREE.Mesh(metresUV(keep(new THREE.RingGeometry(16.1, 17.4, 96, 1).rotateX(-Math.PI / 2))), role('plate')); plate.position.y = 0.02; G.add(plate);
      // radial glow lines out to the racks
      const rl = [];
      for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2 + Math.PI / 16; const r = 27; rl.push(place(Math.sin(a) * r, 0.03, Math.cos(a) * r, a, 1)); }
      const rlm = new THREE.InstancedMesh(keep(new THREE.BoxGeometry(0.12, 0.04, 19)), role('glow_b'), rl.length); rl.forEach((M, i) => rlm.setMatrixAt(i, M)); G.add(rlm);
      G.userData.bits = [sm, ringA, ringB, plate, rlm];
      // the data hall's rows: walls of racks three high in two rings, aisles between, facing in
      const rw = [];
      for (const [r, n, y] of [[41, 17, 0], [52, 22, 0]]) for (let k = 0; k < n; k++) {
        if (k % 6 === 2) continue;                                   // aisles
        const a = k / n * Math.PI * 2; rw.push(place(Math.sin(a) * r, y, Math.cos(a) * r, a + Math.PI));
      }
      G.add(inst('rackwall', rw));
      // columns in front of the rows holding up the trusses, walls behind, trusses, lamps, pipes
      const cols = []; for (let k = 0; k < 12; k++) { const a = (k + 0.5) / 12 * Math.PI * 2; cols.push(place(Math.sin(a) * 36, 0, Math.cos(a) * 36, a)); }
      G.add(inst('pillar', cols));
      const walls = []; for (let k = 0; k < 30; k++) { const a = k / 30 * Math.PI * 2; walls.push(place(Math.sin(a) * 60, 0, Math.cos(a) * 60, a + Math.PI)); }
      G.add(inst('wall', walls));
      const tr = []; for (let k = 0; k < 12; k++) { const a = (k + 0.5) / 12 * Math.PI * 2; tr.push(place(Math.sin(a) * 24, 33.5, Math.cos(a) * 24, a + Math.PI / 2)); tr.push(place(Math.sin(a) * 47, 33.5, Math.cos(a) * 47, a + Math.PI / 2)); }
      G.add(inst('truss', tr));
      const lamps = []; for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2; lamps.push(place(Math.sin(a) * 27, 26, Math.cos(a) * 27, a + Math.PI / 2)); }
      G.add(inst('lamp', lamps));
      const pp = []; for (let k = 0; k < 20; k++) { const a = k / 20 * Math.PI * 2; pp.push(place(Math.sin(a) * 57, 28, Math.cos(a) * 57, a + Math.PI / 2)); }
      G.add(inst('pipes', pp));
      // the ceiling, dark metal with a lit ring over the fight
      const ceil = new THREE.Mesh(metresUV(keep(new THREE.CircleGeometry(64, 48).rotateX(Math.PI / 2))), role('metal')); ceil.position.y = 34; G.add(ceil);
      const cring = new THREE.Mesh(keep(new THREE.TorusGeometry(12, 0.35, 8, 96).rotateX(Math.PI / 2)), role('glow_w')); cring.position.y = 31; G.add(cring);
      const cring2 = new THREE.Mesh(keep(new THREE.TorusGeometry(12.8, 0.6, 8, 96).rotateX(Math.PI / 2)), role('metal')); cring2.position.y = 31.4; G.add(cring2);
      return G;
    }

    // ripple normals for the water, tiling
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
    rippleTex.wrapS = rippleTex.wrapT = THREE.RepeatWrapping; rippleTex.repeat.set(14, 14);
    const shaftTex = canvasTex(8, 128, (c, w, h) => { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(0.6, 'rgba(255,255,255,0.25)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h); });
    const fallTex = canvasTex(64, 256, (c, w, h) => { for (let i = 0; i < 90; i++) { c.fillStyle = `rgba(255,255,255,${(Math.random() * 0.5 + 0.1).toFixed(2)})`; c.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 20 + Math.random() * 60); } });
    fallTex.wrapS = fallTex.wrapT = THREE.RepeatWrapping;
    const water = { mat: null, falls: [] };
    const HOLE_R = 14;   // the hole the boss smashes through the hall floor, centred at (0, 2)

    function buildVault() {
      const G = new THREE.Group(); G.name = 'wb-vault';
      // the sunken floor, then the water over it
      const bed = new THREE.Mesh(metresUV(keep(new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2))), role('debris')); bed.position.y = -1.6; G.add(bed);
      const wm = water.mat = keep(new THREE.MeshStandardMaterial({ color: '#03090b', roughness: 0.05, metalness: 0.3, transparent: true, opacity: 0.9, normalMap: rippleTex, depthWrite: false }));
      wm.normalScale.set(0.35, 0.35); hallEnv.mats.push(wm); if (hallEnv.tex) wm.envMap = hallEnv.tex; wm.envMapIntensity = 1.6;
      const surf = new THREE.Mesh(keep(new THREE.PlaneGeometry(220, 220).rotateX(-Math.PI / 2)), wm); surf.renderOrder = 2; G.add(surf);
      // cooling tanks, broken stacks standing in the water, the walls
      const tanks = []; for (let k = 0; k < 9; k++) { const a = (k + 0.3) / 9 * Math.PI * 2; tanks.push(place(Math.sin(a) * 47, -1.6, Math.cos(a) * 47, a)); }
      G.add(inst('tank', tanks));
      const stacks = [];
      for (let k = 0; k < 18; k++) { const a = (k + 0.5) / 18 * Math.PI * 2 + rnd(-0.06, 0.06), r = rnd(39, 43); stacks.push(place(Math.sin(a) * r, -1.2 - rnd(0, 1.5), Math.cos(a) * r, a + Math.PI + rnd(-0.4, 0.4), 1, rnd(-0.2, 0.2), rnd(-0.25, 0.25))); }
      G.add(inst('stack', stacks));
      const walls = []; for (let k = 0; k < 28; k++) { const a = k / 28 * Math.PI * 2; walls.push(place(Math.sin(a) * 62, -1.6, Math.cos(a) * 62, a + Math.PI)); }
      G.add(inst('vwall', walls));
      const cw = []; for (let k = 0; k < 9; k++) { const a = (k + 0.8) / 9 * Math.PI * 2; cw.push(place(Math.sin(a) * 47, 11, Math.cos(a) * 47, a + Math.PI / 2)); }
      G.add(inst('catwalk', cw));
      const pp = []; for (let k = 0; k < 14; k++) { const a = k / 14 * Math.PI * 2; pp.push(place(Math.sin(a) * 55, 20, Math.cos(a) * 55, a + Math.PI / 2)); }
      G.add(inst('pipes', pp));
      // the ceiling with the hole the fight came through, a shaft of light and water pouring in
      const HOLE = new V(0, 30, 2);   // under the hall's broken floor (HOLE_R)
      const ceil = new THREE.Mesh(metresUV(keep(new THREE.RingGeometry(HOLE_R, 70, 64, 2).rotateX(Math.PI / 2))), role('conc')); ceil.position.copy(HOLE); G.add(ceil);
      const sh = mesh('shaft'); sh.position.set(HOLE.x, HOLE.y - 26, HOLE.z); sh.scale.set(HOLE_R / 9, 1, HOLE_R / 9); G.add(sh);
      const beamMat = keep(new THREE.MeshBasicMaterial({ map: shaftTex, color: C('#bfe8ff', 0.09), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      const beam = new THREE.Mesh(keep(new THREE.CylinderGeometry(HOLE_R - 4, HOLE_R + 1, 31, 40, 1, true)), beamMat); beam.position.set(HOLE.x, HOLE.y - 15.5, HOLE.z); G.add(beam);
      const fallMat = keep(new THREE.MeshBasicMaterial({ map: fallTex, color: C('#cfefff', 0.55), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      for (const a of [0.6, 2.4, 4.3]) {
        const f = new THREE.Mesh(keep(new THREE.PlaneGeometry(2.4, 30)), fallMat); f.position.set(HOLE.x + Math.sin(a) * (HOLE_R + 0.2), 15, HOLE.z + Math.cos(a) * (HOLE_R + 0.2)); f.rotation.y = a; G.add(f);
        water.falls.push(f);
      }
      water.fallTex = fallTex;
      return G;
    }

    // far city windows: a column of lit and dark windows
    const winTex = canvasTex(128, 256, (c, w, h) => {
      c.fillStyle = '#05070b'; c.fillRect(0, 0, w, h);
      for (let y = 4; y < h; y += 8) for (let x = 3; x < w; x += 7) {
        const r = Math.random();
        if (r < 0.32) { c.fillStyle = r < 0.08 ? '#9fd8ff' : r < 0.2 ? '#ffcf8a' : '#ff9a5a'; c.globalAlpha = 0.5 + Math.random() * 0.5; c.fillRect(x, y, 4, 4); c.globalAlpha = 1; }
      }
    });
    winTex.wrapS = winTex.wrapT = THREE.RepeatWrapping;
    const sky = { mat: null, debris: null, dPos: null };
    function buildRoof() {
      const G = new THREE.Group(); G.name = 'wb-roof';
      const skyTex = tex('sky.jpg', true); skyTex.wrapS = THREE.ClampToEdgeWrapping; skyTex.wrapT = THREE.ClampToEdgeWrapping;
      sky.mat = keep(new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false, depthWrite: false, color: C('#9aa8d8') }));
      const sph = new THREE.Mesh(keep(new THREE.SphereGeometry(420, 48, 24)), sky.mat); sph.renderOrder = -1; G.add(sph);
      G.add(mesh('deck'));
      const hv = []; for (const [a, r] of [[0.9, 27], [2.0, 29], [3.6, 26], [4.6, 30], [5.5, 27]]) hv.push(place(Math.sin(a) * r, 0, Math.cos(a) * r, a + rnd(-0.3, 0.3)));
      G.add(inst('hvac', hv));
      const ms = []; for (const [a, r] of [[1.4, 33], [3.1, 34], [5.0, 32]]) ms.push(place(Math.sin(a) * r, 0, Math.cos(a) * r, a));
      G.add(inst('mast', ms));
      const pa = []; for (let k = 0; k < 20; k++) { const a = k / 20 * Math.PI * 2; if (k % 4 === 3) continue; pa.push(place(Math.sin(a) * 34.5, 0, Math.cos(a) * 34.5, a + Math.PI)); }
      G.add(inst('parapet', pa));
      // the city far below: towers lit window by window, bases lost in the haze
      const bm = keep(new THREE.MeshStandardMaterial({ color: '#0c1018', roughness: 0.6, metalness: 0.3, emissive: '#ffffff', emissiveMap: winTex, emissiveIntensity: 1.1 }));
      const N = 150, bg = keep(new THREE.BoxGeometry(1, 1, 1));
      const city = new THREE.InstancedMesh(bg, bm, N);
      for (let i = 0; i < N; i++) {
        const a = rnd(0, Math.PI * 2), r = rnd(95, 330), w = rnd(10, 26), top = rnd(-70, 18) * (r > 200 ? 1.4 : 1);
        city.setMatrixAt(i, place(Math.sin(a) * r, (top - 260) / 2, Math.cos(a) * r, rnd(0, 3), 1).multiply(new THREE.Matrix4().makeScale(w, top + 260, w * rnd(0.7, 1.3))));
      }
      G.add(city);
      // debris hanging in the air round the roof, drifting: torn slabs and rack chunks
      sky.dPos = []; sky.debris = [];
      for (const nm of ['slab_c0', 'slab_c1', 'slab_c2', 'slab_c3', 'rack_c1', 'rack_c4', 'column_c0', 'column_c2']) {
        const n = 7, list = [];
        for (let i = 0; i < n; i++) list.push({ a: rnd(0, Math.PI * 2), r: rnd(24, 85), y: rnd(5, 46), s: rnd(0.8, 2.4), w: rnd(-0.025, 0.025), sp: new V(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)), ph: rnd(0, 6) });
        const g = inst(nm, list.map(() => new THREE.Matrix4()));
        g.children.forEach(m => { m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; });
        sky.debris.push({ g, list, rel: (pieces[nm] || { parts: [] }).parts.map(q => q.rel) }); G.add(g);
      }
      return G;
    }

    // ---------- the pieces the fight uses ----------
    // cover: 8 pieces round the fight at 13 m, never straight in front of the camera's home
    const COVER_R = 13, COVER_A = [-0.45, 0.45, -1.15, 1.15, -1.95, 1.95, -2.7, 2.7];
    const CLIMB = [[0.75, 19.5], [-0.75, 19.5], [Math.PI, 18]];
    const fight = { cover: [], climbs: [], craters: [], slab: null };
    function buildFight(kind) {
      const G = new THREE.Group(); G.name = 'wb-fight-' + kind;
      const coverPiece = kind === 'hall' ? 'rack' : 'column';
      const cover = COVER_A.map((a, i) => {
        const g = mesh(coverPiece); g.position.set(Math.sin(a) * COVER_R, kind === 'vault' ? -0.6 : 0, Math.cos(a) * COVER_R); g.rotation.y = a + (coverPiece === 'rack' ? Math.PI : 0);
        G.add(g);
        return { g, hp: 3, piece: coverPiece, a };
      });
      const climbs = CLIMB.map(([a, r]) => { const g = mesh('pile'); g.position.set(Math.sin(a) * r, kind === 'vault' ? -0.8 : 0, Math.cos(a) * r); g.rotation.y = a; G.add(g); return { g, a, r, top: 4.6 }; });
      return { G, cover, climbs };
    }

    // ---------- looks ----------
    const hemi = new THREE.HemisphereLight('#a9bccb', '#0b0e10', 0.9); scene.add(hemi);
    const pts = [0, 1].map(() => { const l = new THREE.PointLight('#ffffff', 0, 80, 2); env.add(l); return l; });
    let cur = -1, ready = false, envOn = null;
    const groups = {};
    function show(kind) {
      for (const k in groups) groups[k].visible = k === kind;
      envOn = kind;
    }
    function applyLook(i) {
      const L = LOOKS[i];
      glow.a.set(L.a).multiplyScalar(2.2); glow.b.set(L.b).multiplyScalar(2); glow.w.set(L.w).multiplyScalar(L.wK); glow.r.set(L.r).multiplyScalar(2.2);
      for (const k of 'abwr') if (mats['glow_' + k]) mats['glow_' + k].color.copy(glow[k]);
      if (water.mat) water.mat.envMapIntensity = 0.35;
      hemi.color.set(L.hemi[0]); hemi.groundColor.set(L.hemi[1]); hemi.intensity = L.hemi[2];
      L.lights.forEach((d, k) => { const l = pts[k]; l.color.set(d[0]); l.position.set(d[1], d[2], d[3]); l.intensity = d[4]; l.distance = d[5]; });
      for (const k in mats) if (mats[k].isMeshStandardMaterial) mats[k].envMapIntensity = L.envK;
      if (sky.mat && L.sky) sky.mat.color.set(L.sky);
      if (L.env !== envOn) show(L.env);
    }
    function look(i, instant) {
      cur = i;
      if (!ready) return;
      applyLook(i);
    }

    // ---------- stills and tests ----------
    const dbg = { V, cam: null, bot: null, boss: null, poses: [], envRot: null, extra: new THREE.Group() };
    env.add(dbg.extra);

    // build: load the kit first (the fight's pieces), then the places
    const readyP = Promise.all(['wb-kit', 'wb-hall', 'wb-vault', 'wb-roof'].map(file)).then(() => {
      groups.hall = buildHall(); groups.vault = buildVault(); groups.roof = buildRoof();
      for (const k of ['hall', 'vault', 'roof']) {
        const f = buildFight(k); groups[k].add(f.G); built[k] = f;
        groups[k].visible = false; env.add(groups[k]);
      }
      (ctx.hide || []).forEach(o => { if (o) o.visible = false; });
      ready = true;
      look(cur < 0 ? 0 : cur, true);
      return true;
    }).catch(e => { console.warn('wb stages', e); return false; });

    // ---------- every frame ----------
    const v1 = new V(), m5 = new THREE.Matrix4();
    function tick(t, dt) {
      if (!ready) return;
      const L = LOOKS[cur];
      scene.fog.color.set(L.fog); scene.fog.near = L.near; scene.fog.far = L.far;
      scene.background.set(L.fog);
      if (envOn === 'vault' && water.mat) {
        if (!reduce) { rippleTex.offset.x += dt * 0.004; rippleTex.offset.y += dt * 0.006; water.fallTex.offset.y += dt * 0.9; }
      }
      if (envOn === 'roof' && sky.debris) {
        for (const d0 of sky.debris) d0.list.forEach((d, i) => {
          const a = d.a + (reduce ? 0 : t * d.w), sp = reduce ? 0 : 0.15;
          e4.set(d.ph + d.sp.x * t * sp, d.ph * 2 + d.sp.y * t * sp, d.sp.z * t * sp);
          m4.compose(v1.set(Math.sin(a) * d.r, d.y + Math.sin(t * 0.4 + d.ph) * (reduce ? 0 : 0.6), Math.cos(a) * d.r), q4.setFromEuler(e4), s4.set(d.s, d.s, d.s));
          d0.g.children.forEach((m, k) => { m.setMatrixAt(i, m5.multiplyMatrices(m4, d0.rel[k])); m.instanceMatrix.needsUpdate = true; });
        });
      }
      if (L.alarm && !calm) {
        // the emergency beacons turn slowly; no flashing
        pts[0].position.set(Math.sin(t * 1.3) * 18, 24, Math.cos(t * 1.3) * 18);
      }
      // test overrides for stills
      if (dbg.envRot !== null) env.rotation.y = dbg.envRot;
      if (dbg.bot && ctx.you()) { const g = ctx.you(); g.position.copy(dbg.bot.p); if (dbg.bot.ry !== undefined) g.rotation.set(dbg.bot.rx || 0, dbg.bot.ry, dbg.bot.rz || 0, 'YXZ'); }
      if (dbg.boss && ctx.root()) { const r = ctx.root(); r.position.x = dbg.boss.p.x; r.position.z = dbg.boss.p.z; if (dbg.boss.p.y) r.position.y = dbg.boss.p.y; if (dbg.boss.ry !== undefined) r.rotation.y = dbg.boss.ry; }
      if (dbg.cam) { camera.position.copy(dbg.cam.p); camera.lookAt(dbg.cam.l); if (dbg.cam.fov && camera.fov !== dbg.cam.fov) { camera.fov = dbg.cam.fov; camera.updateProjectionMatrix(); } }
    }
    // ---------- set pieces for the stills (Gid sees these before any animation is built) ----------
    // stage(name) lays out one moment in dbg.extra; reset() clears it. The same helpers become the real
    // cover, climb, toss and transition effects in the next step.
    const X = dbg.extra, wp = new V(), wq = new V();
    function addMat(col, k = 1, op = 1) { return keep(new THREE.MeshBasicMaterial({ color: C(col, k), transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); }
    function beamMesh(a, b, col, r) {
      const g = new THREE.Group(), d = new V().subVectors(b, a), len = d.length();
      for (const [rr, k, op] of [[r * 0.35, 3, 1], [r, 1.4, 0.5], [r * 2.2, 0.8, 0.18]]) {
        const m = new THREE.Mesh(keep(new THREE.CylinderGeometry(rr, rr, len, 12, 1, true)), addMat(col, k, op)); g.add(m);
      }
      g.position.copy(a).addScaledVector(d, 0.5); g.quaternion.setFromUnitVectors(new V(0, 1, 0), d.normalize());
      X.add(g); return g;
    }
    function flare(p, col, size, op = 1) { const sp = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: softTex, color: C(col, 2), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: op, fog: false }))); sp.position.copy(p); sp.scale.setScalar(size); X.add(sp); return sp; }
    function spray(p, dir, n, col, spread, len, size = 0.12) {
      const pos = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { const t = Math.random() ** 0.7 * len; wq.set(dir.x + rnd(-spread, spread), dir.y + rnd(-spread, spread) + 0.3 * t / len, dir.z + rnd(-spread, spread)).normalize(); pos.set([p.x + wq.x * t, p.y + wq.y * t - 0.15 * t * t / len, p.z + wq.z * t], i * 3); }
      const g = keep(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const pm = new THREE.Points(g, keep(new THREE.PointsMaterial({ color: C(col, 2), size, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })));
      X.add(pm); return pm;
    }
    function dust(p, n, R, H, col = '#8a8478', size = 1.6, op = 0.35) {
      const pos = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { const a = rnd(0, 6.28), r = Math.sqrt(Math.random()) * R; pos.set([p.x + Math.sin(a) * r, p.y + Math.random() * H, p.z + Math.cos(a) * r], i * 3); }
      const g = keep(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const pm = new THREE.Points(g, keep(new THREE.PointsMaterial({ map: softTex, color: C(col), size, transparent: true, opacity: op, depthWrite: false })));
      X.add(pm); return pm;
    }
    // glowing cracks running out over the floor from c: jagged lines of short bars
    function cracks(c, n, R, col, y = 0.05, w = 0.18) {
      const list = [];
      for (let i = 0; i < n; i++) {
        let a = i / n * 6.28 + rnd(-0.2, 0.2), x = c.x, z = c.z, r = 0; const end = R * rnd(0.55, 1);
        while (r < end) {
          const st = rnd(0.8, 1.8); a += rnd(-0.45, 0.45); const nx = x + Math.sin(a) * st, nz = z + Math.cos(a) * st;
          list.push([x, z, nx, nz, (1 - r / end)]); x = nx; z = nz; r += st;
          if (Math.random() < 0.18 && r < end * 0.7) { let b = a + rnd(0.5, 1.1) * (Math.random() < 0.5 ? -1 : 1), bx = x, bz = z; for (let k = 0; k < 3; k++) { const s2 = rnd(0.6, 1.4); const mx = bx + Math.sin(b) * s2, mz = bz + Math.cos(b) * s2; list.push([bx, bz, mx, mz, 0.5]); bx = mx; bz = mz; b += rnd(-0.4, 0.4); } }
        }
      }
      const geo = keep(new THREE.BoxGeometry(1, 0.05, 1));
      const im = new THREE.InstancedMesh(geo, addMat(col, 2.2, 1), list.length);
      list.forEach(([x0, z0, x1, z1, k], i) => { const dx = x1 - x0, dz = z1 - z0, L2 = Math.hypot(dx, dz); im.setMatrixAt(i, place((x0 + x1) / 2, y, (z0 + z1) / 2, Math.atan2(dx, dz), 1).multiply(new THREE.Matrix4().makeScale(w * (0.4 + k), 1, L2 + 0.1))); });
      X.add(im); return im;
    }
    function trail(pts, col, r = 0.12, op = 0.8) {
      const cv = new THREE.CatmullRomCurve3(pts.map(p => new V(...p)));
      const m = new THREE.Mesh(keep(new THREE.TubeGeometry(cv, 48, r, 8, false)), addMat(col, 1.6, op)); X.add(m); return m;
    }
    function piece(name, p, rx = 0, ry = 0, rz = 0, s = 1) { const g = mesh(name); g.position.copy(p); g.rotation.set(rx, ry, rz); g.scale.setScalar(s); X.add(g); return g; }
    const bone = (n, out) => { const k = ctx.kit(); return k && k.bones[n] ? k.bones[n].getWorldPosition(out) : out.set(0, 12, 0); };
    const fist = (i, out) => { const k = ctx.kit(); return k && k.fists ? k.fists[i].at.getWorldPosition(out) : out.set(i ? 6 : -6, 6, 2); };
    function reset() {
      while (X.children.length) X.remove(X.children[0]);
      for (const k in built) { built[k].cover.forEach(c => { c.g.visible = true; }); built[k].climbs.forEach(c => { c.g.visible = true; }); }
      for (const k in groups) groups[k].position.set(0, 0, 0);
      if (groups.hall) { groups.hall.userData.floor.visible = true; groups.hall.userData.holed.visible = false; groups.hall.userData.bits.forEach(b => { b.visible = true; }); }
      dbg.stageName = null;
    }
    const stages = {
      // cover: your bot tucked behind a rack as the visor beam hits the rack; the rack cracks, a chunk flies
      cover() {
        const f = built[envOn], c = f.cover[1];
        const a = c.a, front = new V(Math.sin(a) * (COVER_R - 1.0), 2.6, Math.cos(a) * (COVER_R - 1.0));
        bone('head', wp); wp.y -= 0.6;
        beamMesh(wp, front, '#ff3a3a', 0.55);
        flare(front, '#ff5a3a', 7); flare(front, '#ffffff', 2.4);
        spray(front, new V(-Math.sin(a) * 0.2, 0.6, -Math.cos(a) * 0.2).add(new V(Math.cos(a), 0, -Math.sin(a)).multiplyScalar(0.9)), 70, '#ffb27a', 0.6, 4);
        spray(front, new V(-Math.cos(a), 0.5, Math.sin(a)), 50, '#ff7a4a', 0.6, 3.5);
        // the rack takes it: cracks glowing on its edge and a corner torn off and flying
        const cr = new V(Math.sin(a) * (COVER_R + 0.3), 0, Math.cos(a) * (COVER_R + 0.3));
        const ch = piece('rack_c4', new V(cr.x + 1.6, 5.6, cr.z + 0.4), 0.6, 1.2, 0.4);
        spray(new V(cr.x + 0.8, 4.6, cr.z), new V(0.8, 0.6, 0.2), 30, '#ff9a5a', 0.5, 2);
        dust(new V(cr.x, 0.5, cr.z), 26, 3, 3.5, '#6a5f58', 2.2, 0.3);
        dbg.bot = { p: new V(Math.sin(a) * (COVER_R + 2.6), -0.85, Math.cos(a) * (COVER_R + 2.6)), ry: a + Math.PI, rx: -0.25 };
        const Rv = new V(Math.sin(a), 0, Math.cos(a)), Pv = new V(Math.cos(a), 0, -Math.sin(a));
        dbg.cam = { p: Rv.clone().multiplyScalar(COVER_R + 8).addScaledVector(Pv, -7.5).setY(3.8), l: Rv.clone().multiplyScalar(COVER_R - 5).setY(5.6), fov: 52 };
        dbg.poses = [['beam', 1], ['beam_body', 1]];
        dbg.stageName = 'cover';
      },
      // climb: your bot up on a heap of broken slabs, ringed in gold, firing down on the core from the height
      climb() {
        const f = built[envOn], c = f.climbs[0];
        const top = new V(c.g.position.x, c.g.position.y + 4.75, c.g.position.z);
        const Rv = new V(Math.sin(c.a), 0, Math.cos(c.a)), Pv = new V(Math.cos(c.a), 0, -Math.sin(c.a));
        dbg.cam = { p: c.g.position.clone().addScaledVector(Rv, 11).addScaledVector(Pv, 6).setY(1.6), l: c.g.position.clone().multiplyScalar(0.45).setY(8.2), fov: 56 };
        dbg.bot = { p: top.clone().add(new V(0, 0, 0)), ry: Math.atan2(-top.x, -top.z), rx: 0.15 };
        const ring = new THREE.Mesh(keep(new THREE.RingGeometry(1.2, 1.45, 48).rotateX(-Math.PI / 2)), addMat('#ffc46b', 2, 0.9)); ring.position.copy(top).setY(top.y + 0.08); X.add(ring);
        const ring2 = new THREE.Mesh(keep(new THREE.RingGeometry(1.7, 1.78, 48).rotateX(-Math.PI / 2)), addMat('#ffc46b', 1.5, 0.5)); ring2.position.copy(ring.position); X.add(ring2);
        // the jump that got it there, as a fading arc from its post
        const home = new V(top.x * 0.55, 2.3, top.z * 0.6);
        trail([[home.x, home.y, home.z], [(home.x + top.x) / 2, top.y + 5.5, (home.z + top.z) / 2], [top.x, top.y + 2.3, top.z]], '#ffc46b', 0.07, 0.55);
        // the height shot: a heavy gold bolt down at the core
        bone('chest', wp);
        const from = top.clone().setY(top.y + 2.5);
        beamMesh(from.clone().lerp(wp, 0.12), wp.clone().lerp(from, 0.08), '#ffc46b', 0.35);
        flare(wp, '#ffc46b', 6); flare(from.clone().lerp(wp, 0.1), '#ffe2a8', 2.5);
        spray(wp, new V(top.x, 2, top.z).normalize(), 60, '#ffd08a', 0.7, 4);
        dust(new V(top.x, 0.3, top.z), 30, 4, 2, '#6a5f58', 2.4, 0.25);
        dbg.poses = [['reel', 0.6]];
        dbg.stageName = 'climb';
      },
      // the toss: it tore a slab out of the floor in front of it and throws it at the raid
      toss() {
        const crater = piece('crater', new V(-2.5, 0.01, 5.5));
        cracks(new V(-2.5, 0, 5.5), 9, 6, '#ff4a2a', 0.04, 0.14);
        const SP = new V(-1.5, 11, 11);
        piece('slab', SP, 0.7, 0.4, 0.5, 1.2);
        // its path from the boss's hand, and the debris it sheds
        fist(1, wp);
        trail([[wp.x, wp.y, wp.z], [(wp.x + SP.x) / 2, SP.y + 2.5, (wp.z + SP.z) / 2], [SP.x, SP.y, SP.z]], '#ff7a4a', 0.22, 0.3);
        for (let i = 0; i < 9; i++) piece(['slab_c2', 'slab_c3', 'slab_c4', 'column_c5'][i % 4], SP.clone().add(new V(rnd(-2, 3), rnd(-3, 1.5), rnd(-6, -1))), rnd(0, 3), rnd(0, 3), rnd(0, 3), rnd(0.3, 0.6));
        dust(new V(-2.5, 0.2, 5.5), 50, 4, 6, '#7a6f64', 2.8, 0.4);
        dust(SP.clone().add(new V(0.5, -0.5, -3)), 30, 2.5, 3, '#7a6f64', 2, 0.3);
        dbg.cam = { p: new V(-12, 2.4, 22), l: new V(0, 10.5, 3), fov: 56 };
        // your bot breaking sideways out of its line, a streak where it was
        const you = new V(-3.2, 0, 17.5);
        dbg.bot = { p: you.clone(), ry: Math.PI + 0.4, rz: 0.5 };
        trail([[1.6, 2.3, 17.4], [-0.6, 2.4, 17.6], [-3, 2.3, 17.5]], '#4dff9a', 0.35, 0.25);
        dbg.poses = [['cast', 1], ['cast_body', 1]];
        dbg.stageName = 'toss';
      },
      // the fall into the vaults, frame 1: it hammers the floor; cracks race out under the raid
      fall1() {
        dbg.poses = [['hunch', 1], ['hunch_body', 1]];
        cracks(new V(0, 0, 2), 16, 22, '#ff3a2a', 0.04, 0.22);
        dust(new V(0, 0.2, 2), 30, 6, 2, '#7a6f64', 2.4, 0.25);
        spray(new V(0, 0.3, 2), new V(0, 1, 0), 80, '#ff8a5a', 1.2, 5);
        dbg.cam = { p: new V(10, 2.2, 27), l: new V(0, 8.5, 0), fov: 54 };
        dbg.stageName = 'fall1';
      },
      // frame 2: the floor gives way; slabs, bots and the boss drop through into the flooded dark below
      fall2() {
        groups.hall.userData.floor.visible = false; groups.hall.userData.holed.visible = true;
        groups.hall.userData.bits.forEach(b => { b.visible = false; });
        built.hall.cover.forEach(c => { c.g.visible = false; }); built.hall.climbs.forEach(c => { c.g.visible = false; });
        groups.vault.visible = true; groups.vault.position.y = -31;
        f2Pieces();
        // seen from inside the vaults, looking up through the hole as everything comes down
        dbg.cam = { p: new V(6, -24, 27), l: new V(0, -9, 0), fov: 60 };
        dbg.bot = { p: new V(3.5, -10, 9), ry: 2.6, rx: 0.9, rz: 0.4 };
        dbg.poses = [['pound', 1], ['pound_body', 1]];
        dbg.stageName = 'fall2';
      },
      // frame 3: splashdown in the vaults, slabs crashing into the water, the shaft of light from the hole
      fall3() {
        const ring = (r, w, k, op) => { const m = new THREE.Mesh(keep(new THREE.RingGeometry(r, r + w, 64).rotateX(-Math.PI / 2)), addMat('#cfefff', k, op)); m.position.set(0, 0.08, -2); X.add(m); };
        ring(7, 0.6, 1.3, 0.8); ring(10.5, 0.35, 1, 0.5); ring(14, 0.2, 0.7, 0.3);
        built.vault.cover.forEach(c => { c.g.visible = false; });
        dust(new V(0, 0.5, -2), 160, 4, 12, '#e8f6ff', 2.6, 0.5);
        dust(new V(0, 0.2, -2), 120, 12, 2.5, '#e8f6ff', 3.2, 0.35);
        const col = new THREE.Mesh(keep(new THREE.CylinderGeometry(2.5, 7, 13, 24, 1, true)), addMat('#dff4ff', 0.6, 0.25)); col.position.set(0, 6.5, -2); X.add(col);
        spray(new V(0, 0.2, -2), new V(0, 1, 0), 400, '#dff4ff', 0.55, 14, 0.3);
        spray(new V(0, 0.2, -2), new V(0, 0.4, 0), 300, '#dff4ff', 1.6, 9, 0.22);
        dbg.cam = { p: new V(9, 2.2, 27), l: new V(0, 7, -2), fov: 56 };
        dust(new V(0, 0.5, -2), 60, 9, 4, '#b8d8e0', 3, 0.22);
        for (const [x, z, y] of [[-9, 6, 0.6], [8, 9, 1.2], [12, -4, 0.2], [-13, -6, 0.4]]) {
          piece('slab', new V(x, y - 0.5, z), rnd(-0.5, 0.5), rnd(0, 3), rnd(-0.5, 0.5), 1.1);
          spray(new V(x, 0.2, z), new V(0, 1, 0), 60, '#cfefff', 0.9, 4, 0.16);
        }
        for (let i = 0; i < 6; i++) piece(['slab_c0', 'slab_c1', 'rack_c2', 'column_c3'][i % 4], new V(rnd(-6, 6), rnd(10, 26), rnd(-10, 2)), rnd(0, 3), rnd(0, 3), rnd(0, 3), rnd(0.6, 1));
        dbg.poses = [['kneel', 1]];
        dbg.stageName = 'fall3';
      },
    };
    function f2Pieces() {
      // the ring of floor round the hole breaks into tilted slabs falling at different heights
      for (let i = 0; i < 26; i++) {
        const a = rnd(0, 6.28), r = Math.sqrt(Math.random()) * (HOLE_R - 2);
        piece('slab', new V(Math.sin(a) * r, -rnd(1, 22), Math.cos(a) * r + 2), rnd(-0.9, 0.9), rnd(0, 6), rnd(-0.9, 0.9), rnd(1, 1.5));
      }
      for (let i = 0; i < 6; i++) piece('rack', new V(rnd(-10, 10), -rnd(3, 14), rnd(-8, 12)), rnd(-1.2, 1.2), rnd(0, 6), rnd(-1.2, 1.2));
      dust(new V(0, -6, 2), 120, 14, 10, '#6f665c', 3.2, 0.3);
      for (let i = 0; i < 40; i++) piece(['slab_c0', 'slab_c1', 'slab_c2', 'slab_c3', 'slab_c4'][i % 5], new V(rnd(-12, 12), -rnd(0, 20), rnd(-10, 14)), rnd(0, 6), rnd(0, 6), rnd(0, 6), rnd(0.5, 1.1));
    }
    function stage(name) { reset(); if (stages[name]) stages[name](); }

    // extra boss poses (cutscenes; and the stills before them)
    function poses(L, t) { for (const p of dbg.poses) L.push(p); }

    function dispose() {
      scene.remove(hemi);
      own.forEach(x => x.dispose && x.dispose());
      pmrem.dispose();
    }
    return { ready: readyP, look, tick, poses, dispose, dbg, stage, reset, LOOKS, fight: built, groups, pieces, mesh, role, glow, get cur() { return cur; }, get env() { return envOn; } };
  }
  return { create, LOOKS };
})();
