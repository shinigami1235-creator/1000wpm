// PropKit: the Meshy props (Gid, 2 Dec 2026), slimmed into assets/props/ (meshopt, creased normals,
// about 15-30k triangles each). They come untextured, so the material is ours: gunmetal with a faint
// cyan rim. The moving parts are built in code here.
//   pylon        World Boss shield pylon the raid destroys (not in the folder yet)
//   satellite    Sunfall satellite strike; PropKit.satelliteRings() adds the charging rings
//   low-cover    mid-height cover
//   dock         was the hangar charging dock; now a ruins prop (load it with { ruin: true }); PropKit.dockCables() adds cables
//   pillar, tower, floor-chunk   ruined arena set pieces
// Ground props stand on y = 0 and are centred in x and z. The satellite is centred on all three axes,
// its panels run along z and its antenna points down (-y), which is where the beam comes out.
//
//   const p = await PropKit.load(THREE, 'dock', { height: 0.6 })    p.group goes in the scene
//   const c = PropKit.dockCables(THREE, p);  p.group.add(c.group);  c.update(t, charge 0..1)
//   const r = PropKit.satelliteRings(THREE, s); s.group.add(r.group); r.update(t, charge 0..1)
(function () {
  const FILES = { satellite: 'satellite', 'low-cover': 'low-cover', dock: 'dock', pillar: 'pillar', tower: 'tower', 'floor-chunk': 'floor-chunk', pylon: 'pylon' };
  let loader;
  const getLoader = () => loader ||= Promise.all([import('three/addons/loaders/GLTFLoader.js'), import('three/addons/libs/meshopt_decoder.module.js')])
    .then(([{ GLTFLoader }, { MeshoptDecoder }]) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder));
  const cache = {};

  // gunmetal clay with a thin cyan rim light from the view angle, so untextured shapes still read on a dark floor
  // ruin: true (Gid, 2 Dec 2026, the dock kept as a ruins prop): weathered, higher contrast. Up-facing surfaces catch
  // dust and light, faces turned down and the base near the floor go dark, so the lumpy Meshy shape reads as wreckage
  function mat(T, { color = '#3a424c', rim = '#3dfcff', rimK = 0.12, ruin = false } = {}) {
    const m = new T.MeshStandardMaterial({ color: ruin ? '#5a5f66' : color, roughness: ruin ? 0.82 : 0.5, metalness: ruin ? 0.15 : 0.35 });
    m.onBeforeCompile = sh => {
      sh.uniforms.uRim = { value: new T.Color(rim) }; sh.uniforms.uRimK = { value: ruin ? 0.04 : rimK };
      if (ruin) {
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWn; varying float vWy;')
          .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWn = normalize(mat3(modelMatrix) * objectNormal); vWy = (modelMatrix * vec4(transformed, 1.0)).y;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWn; varying float vWy;')
          .replace('#include <map_fragment>', `#include <map_fragment>
            float up = clamp(vWn.y, -1.0, 1.0);
            vec3 dust = vec3(0.48, 0.45, 0.4), grime = vec3(0.07, 0.075, 0.08);
            diffuseColor.rgb = mix(diffuseColor.rgb, dust, smoothstep(0.45, 0.9, up) * 0.55);
            diffuseColor.rgb = mix(diffuseColor.rgb, grime, max(smoothstep(-0.1, -0.7, up) * 0.85, (1.0 - smoothstep(0.0, 0.12, vWy)) * 0.6));`);
      }
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uRim; uniform float uRimK;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          float fr = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 4.0);
          totalEmissiveRadiance += uRim * fr * uRimK;`);
    };
    return m;
  }

  // base: folder holding the GLBs, relative to the page (default for pages at the site root)
  async function load(T, name, { height, length, base = 'assets/props/', material, ruin = false } = {}) {
    if (!FILES[name]) throw new Error('PropKit: no prop called ' + name);
    const url = base + FILES[name] + '-meshy.glb';
    const g = await (cache[url] ||= getLoader().then(l => l.loadAsync(url)));
    const src = g.scene.clone(true), m = material || mat(T, { ruin });
    src.traverse(o => { if (o.isMesh) { if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals(); o.material = m; o.castShadow = o.receiveShadow = true; } });
    const size = new T.Box3().setFromObject(src).getSize(new T.Vector3());
    const k = height ? height / size.y : length ? length / Math.max(size.x, size.y, size.z) : 1;
    const group = new T.Group(); src.scale.setScalar(k); group.add(src);
    return { group, mesh: src, scale: k, size: size.multiplyScalar(k), name };
  }

  // Sunfall charging rings: three thin dashed rings stacked under the satellite on the firing axis.
  // As charge goes 0 to 1 they brighten, spin faster and pull in tighter, and the lowest drops toward the
  // ground. Spin stays under 3 turns a second so nothing strobes.
  function satelliteRings(T, sat, { color = '#ff3a4a', count = 3 } = {}) {
    const s = sat.scale, group = new T.Group(), rings = [];
    const ringM = i => new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide,
      uniforms: { uC: { value: new T.Color(color) }, uK: { value: 0 }, uDash: { value: 18 + i * 6 } },
      vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 uC; uniform float uK, uDash; varying vec2 vU;
        void main(){ float d = step(0.35, fract(vU.x * uDash)); float core = 1.0 - abs(vU.y - 0.5) * 2.0;
          gl_FragColor = vec4(uC * uK * (0.25 + 0.75 * d) * (0.4 + 0.6 * core), 1.0); }` });
    for (let i = 0; i < count; i++) {
      const r = new T.Mesh(new T.TorusGeometry(0.5 * s, 0.012 * s, 6, 96), ringM(i));
      r.rotation.x = Math.PI / 2; group.add(r); rings.push(r);
    }
    const core = new T.Mesh(new T.SphereGeometry(0.05 * s, 16, 10), new T.MeshBasicMaterial({ color, transparent: true, opacity: 0 }));
    core.position.y = -0.62 * s; group.add(core);
    function update(t, charge) {
      const c = Math.max(0, Math.min(1, charge)), e = c * c;
      rings.forEach((r, i) => {
        const f = i / Math.max(1, count - 1);
        r.position.y = (-0.7 - 0.35 * f - 0.5 * f * e) * s;
        r.scale.setScalar((1.1 - 0.25 * f) * (1 - 0.45 * e) + 0.03 * Math.sin(t * 2 + i));
        r.rotation.z = t * (0.6 + 2.2 * e) * (i % 2 ? -1 : 1) * Math.PI * 2 / 3;
        r.material.uniforms.uK.value = 0.15 + 1.1 * c;
      });
      core.material.opacity = e; core.scale.setScalar(0.5 + 1.2 * e);
    }
    update(0, 0);
    return { group, rings, update };
  }

  // Dock cables. Meshy's flat strips wrapped the front half of the rim and trailed off as flat legs; cutting
  // them off left a torn band there (about -80 to +65 degrees from the front, y 0.07 to 0.29 on the 1-unit
  // dock). A harness of three conduits now hugs that band, and four cables leave it (two at the front, two
  // at the back) sagging to the floor and sinking into it through a socket. A charge pulse runs along the
  // cables toward the dock. Numbers are in the dock's own units, before PropKit.load scales it.
  const DOCK_CABLES = [[-0.35, 0.11, 1], [0.26, 0.11, 1], [Math.PI - 0.12, 0.09, -1], [Math.PI + 0.22, 0.09, -1]];
  function dockCables(T, dock, { color = '#3dfcff', radius = 0.016 } = {}) {
    const s = dock.scale, group = new T.Group(), mats = [], R = 0.392;
    const sheath = new T.MeshStandardMaterial({ color: '#1a1f25', roughness: 0.6, metalness: 0.4 });
    const socketM = new T.MeshStandardMaterial({ color: '#2a3038', roughness: 0.4, metalness: 0.8 });
    const V = (x, y, z) => new T.Vector3(x * s, y * s, z * s);
    const rim = (ang, y, r = R) => V(Math.sin(ang) * r, y, Math.cos(ang) * r);
    const pulseMat = (i, base = 0.12) => { const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending,
      uniforms: { uC: { value: new T.Color(color) }, uT: { value: 0 }, uK: { value: 0 }, uPh: { value: i * 0.27 }, uB: { value: base } },
      vertexShader: 'varying float vX; void main(){ vX = uv.x; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 uC; uniform float uT, uK, uPh, uB; varying float vX;
        void main(){ float p = fract(1.0 - vX + uT * 0.6 + uPh); float pulse = smoothstep(0.85, 1.0, p) * (1.0 - smoothstep(0.98, 1.0, p));
          gl_FragColor = vec4(uC * uK * (uB + pulse), 1.0); }` }); mats.push(m); return m; };
    // the harness over the torn band
    [[0.115, 0.034], [0.18, 0.036], [0.25, 0.03]].forEach(([y, rr], i) => {
      const pts = []; for (let k = 0; k <= 16; k++) { const ang = -1.75 + 3.05 * k / 16; pts.push(rim(ang, y + 0.012 * Math.sin(k * 1.3 + i), R + rr * 0.6)); }
      const c = new T.CatmullRomCurve3(pts); group.add(new T.Mesh(new T.TubeGeometry(c, 64, rr * s, 8), sheath));
      if (i === 1) group.add(new T.Mesh(new T.TubeGeometry(c, 64, rr * s * 1.08, 8), pulseMat(9, 0)));
    });
    // a short collar where the back cables leave, over the stubs of the old back strips
    { const pts = []; for (let k = 0; k <= 8; k++) pts.push(rim(Math.PI - 0.32 + 0.7 * k / 8, 0.07, R + 0.01));
      group.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 32, 0.042 * s, 8), sheath)); }
    // the floor cables
    DOCK_CABLES.forEach(([ang, y, dir], i) => {
      const out = (d, yy) => rim(ang + dir * 0.0, yy, R + d);
      const pts = [rim(ang, y, R + 0.02), out(0.07, y - 0.03), out(0.2, 0.03), out(0.36 + 0.04 * i, 0.014), out(0.44 + 0.04 * i, -0.05)];
      const curve = new T.CatmullRomCurve3(pts, false, 'centripetal');
      group.add(new T.Mesh(new T.TubeGeometry(curve, 48, radius * s, 8), sheath));
      group.add(new T.Mesh(new T.TubeGeometry(curve, 48, radius * s * 1.15, 8), pulseMat(i)));
      const end = pts[3], sock = new T.Mesh(new T.CylinderGeometry(radius * 2.4 * s, radius * 3 * s, 0.012 * s, 16), socketM);
      sock.position.set(end.x, 0.006 * s, end.z); group.add(sock);
    });
    function update(t, charge) { mats.forEach(m => { m.uniforms.uT.value = t; m.uniforms.uK.value = Math.max(0, Math.min(1, charge)); }); }
    update(0, 0);
    return { group, update };
  }

  window.PropKit = { load, mat, satelliteRings, dockCables, names: Object.keys(FILES) };
})();
