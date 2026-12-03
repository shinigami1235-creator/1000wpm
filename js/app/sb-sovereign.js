// Sovereign Protocol (sb-scene.js mounts it; Gid, 2 Dec 2026): an armoured knight from Meshy (assets/bosses/sovereign.glb,
// rigged with 11 clips) with the Cyberblade of Aetherlight in his right hand (assets/bosses/cyberblade.glb) and a ring of
// firewall panels. It is the first Superboss loaded from a model file: until the files arrive the model is empty and the
// scene runs on as normal.
//   phase 1   cyan seams and a cyan blade; eight panels in an arc behind him
//   phase 2   red seams and a red blade; the panels fold into wings
//   phase 3   gold armour with blue seams, a red cape (verlet cloth), the blade red on a gold hilt, and the panels re-made as a
//             gold and red mandala wheel turning behind his back; blades come through magic circles that act as portals
// Moves (sb-fight.js sovereign): slash (Attack: the sword overhead, then down), sweep (Skill_03: across), panel strike (three
// panels at Art's bot), the charge before a special (Skill_01, the core blazing), the panel volley (panels or wheel segments
// one by one), blade rain and the portal blades (blades through circles; dodged ones stick in the floor), and the Clash: he
// leaps in with an overhead slash, Art's bot meets it with its own blade, and the contact point moves with the push.
// The poses come from the clips by time (pose(name, t)), so a held wind-up holds exactly; a new move fades in from the
// pose he's really in. Between attacks he works the floor (footwork), every hit rocks him (recoil), and the court's props
// go over and get thrown (the court).
window.SuperModels = window.SuperModels || {};
SuperModels.sovereign = function (THREE, K, ctx) {
  const V = THREE.Vector3, Q = THREE.Quaternion;
  const { C, clamp, rnd } = K;
  const ease = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
  const easeOut = x => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
  const easeIn = x => Math.pow(clamp(x, 0, 1), 2.2);
  const k01 = (t, a, b) => clamp((t - a) / (b - a), 0, 1);
  const sfx = (n, a) => ctx.sfx(n, a);
  const want = (n, x) => { if (ctx.want) ctx.want(n, x); };
  const group = new THREE.Group(), props = new THREE.Group();
  const H = 15, HOME = new V(0, 0, -6);
  const v1 = new V(), v2 = new V(), v3 = new V(), v4 = new V(), q1 = new Q();
  const CYAN = new THREE.Color('#3dfcff'), CYAN_W = new THREE.Color('#c8ffff'), RED = new THREE.Color('#ff3a4a'), RED_W = new THREE.Color('#ffd0d0');
  const GOLD = new THREE.Color('#ffc15a'), BLUE = new THREE.Color('#4a8cff');
  let ready = false, boss = null, mixer = null, clips = {}, acts = {}, skin = null, bones = {}, tNow = 0;
  let phaseN = 1, look = 1, dead = false, deadT = 0, finishing = false, lastS = null;

  // ---------- the stage: a sigil under him and a wall of firewall gates behind ----------
  const sigilM = K.own(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uC: { value: new THREE.Color('#3dfcff') }, uT: { value: 0 }, uK: { value: 0.55 } },
    vertexShader: 'varying vec2 vU; void main(){ vU = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 uC; uniform float uT, uK; varying vec2 vU;
      float ring(float r, float c, float w){ return 1.0 - smoothstep(w * 0.5, w, abs(r - c)); }
      void main(){ float r = length(vU), a = atan(vU.y, vU.x);
        float l = ring(r, 0.97, 0.012) + ring(r, 0.74, 0.01) * 0.8 + ring(r, 0.5, 0.008) * 0.6;
        float ticks = ring(r, 0.86, 0.05) * step(0.75, fract((a + uT * 0.08) * 36.0 / 6.2832));
        float spokes = (1.0 - smoothstep(0.004, 0.01, abs(fract(a * 8.0 / 6.2832 + 0.5) - 0.5) * r)) * step(0.5, r) * step(r, 0.74) * 0.35;
        gl_FragColor = vec4(uC * (l + ticks * 0.6 + spokes) * uK * step(r, 1.0), 1.0); }` }));
  const sigil = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), sigilM);
  K.own(sigil.geometry); sigil.rotation.x = -Math.PI / 2; sigil.scale.setScalar(18); sigil.position.set(HOME.x, 0.04, HOME.z); props.add(sigil);
  let gates = null;
  const gateM = K.armor({ color: '#10161b', seam: '#3dfcff', seamK: 0.9, rim: '#3dfcff', rimK: 0.4, metal: 0.8, rough: 0.4, scale: 1.2, density: 0.45 });
  {
    const parts = [];
    for (let i = 0; i < 9; i++) { const a = (i - 4) * 0.2, r = 30, h = 10 + (i % 3) * 4; parts.push([K.geo.cbox(3.2, h, 0.6, 0.15), [Math.sin(a) * r, h / 2, HOME.z - Math.cos(a) * r * 0.75], [0, -a, 0]]); }
    gates = new THREE.Mesh(K.geo.merge(parts), gateM); props.add(gates);
  }


  // ---------- the court (Gid, 3 Dec 2026: "We have some new props, how about making use of those like throwing or
  // knocking them down as well. Or can you imagine a better stage?") ----------
  // His throne floor: broken pillars arc behind him, two black monoliths stand at his back, ruined spires on the skyline,
  // racks of server cover between him and Art, and slabs of ripped-up floor lying about. The shock wave of his cuts tips
  // the cover over, a won Clash's crescent carries on through him into a pillar and brings it down, and when he charges a
  // special the nearest slabs lift off the floor round him and he hurls them at Art's bot as the special starts (looks
  // only; the special's own damage is the rules'). Free-plan Meshy props (LICENSES.md), slimmed with gltfpack; until
  // they load the old wall of gates stands in
  const court = { on: false, mats: [], cover: [], pillars: [], slabs: [], held: [], sky: [], detail: 1, group: new THREE.Group() };
  const courtDetail = d => { court.detail = d; court.sky.forEach(o => { o.g.visible = d > 0.7; }); };
  props.add(court.group);
  const COVER_AT = [[-9, 2.5, 0.4], [9.5, 1.5, -0.6], [-14, -8, 1.2], [14.5, -9, 2.2]];
  const SLAB_AT = [[-13, -2, 0.7], [12.5, -4, 2.6], [-6, -15, 1.9], [7, -16, 0.2]];
  const PIL_A = [-1.2, -0.72, -0.28, 0.28, 0.72, 1.2];
  const courtLoad = Promise.resolve().then(() => loaded).then(() => Promise.all([import('three/addons/loaders/GLTFLoader.js'), import('three/addons/libs/meshopt_decoder.module.js')]))
    .then(([{ GLTFLoader }, { MeshoptDecoder }]) => { const L = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder); return Promise.all(['pillar', 'monolith', 'spire', 'cover', 'chunk'].map(n => L.loadAsync(`assets/bosses/court/${n}.glb`))); })
    .then(gs => courtSetup(...gs.map(g => g.scene)))
    .catch(e => console.warn('Sovereign Protocol: the court did not load', e));
  // (Gid, 3 Dec 2026: "is too much background a possibility to cause a drop in fps?") It was: at the first cut the props
  // came to 212K triangles, 2.5 times the rest of the fight. They're slimmed to about 54K now (3K for a pillar or a
  // rack, under 2K for a spire), each kind shares one material, and the skyline (spires and monoliths) goes on the
  // lower detail levels of the adaptive quality
  const matOf = new Map();
  function propOf(src, h, x, z, yaw, seamK, lie = 0) {
    const m = src.clone(true), b = new THREE.Box3().setFromObject(m), sz = b.getSize(new V()), c = b.getCenter(new V());
    const k = h / sz.y;
    let mat = matOf.get(src);
    if (!mat) { mat = K.armor({ color: '#0c1116', seam: looksHex(), seamK, rim: looksHex(), rimK: 0.22, metal: 0.82, rough: 0.42, scale: k / 3.2, density: 0.32 }); matOf.set(src, mat); court.mats.push({ mat, k: seamK }); }   // seam cells about 3 units across
    m.traverse(o => { if (o.isMesh) { o.material = mat; o.frustumCulled = false; } });
    const inner = new THREE.Group(); inner.add(m); m.scale.setScalar(k); m.position.set(-c.x * k, -b.min.y * k, -c.z * k);
    const g = new THREE.Group(); g.add(inner); g.position.set(x, 0, z); inner.rotation.y = yaw; court.group.add(g);
    if (lie) inner.rotation.z = lie;
    return { g, inner, h, r: Math.max(sz.x, sz.z) * k * 0.5, x, z, fall: null, home: [x, z, yaw] };
  }
  function courtSetup(pil, mono, spire, cover, chunk) {
    if (gates) gates.visible = false;
    PIL_A.forEach((a, i) => court.pillars.push(propOf(pil, 15 + (i % 3) * 2.5, Math.sin(a) * 27, HOME.z - Math.cos(a) * 21, a * 2 + i, 0.8)));
    [-1, 1].forEach(sx => court.sky.push(propOf(mono, 22, sx * 8.5, HOME.z - 26, sx * 0.3, 0.5)));
    [[-40, -52, 30], [43, -58, 36], [-62, -30, 26], [66, -26, 28]].forEach(([x, z, h], i) => court.sky.push(propOf(spire, h, x, z, i * 1.7, 0.6)));
    courtDetail(court.detail);
    COVER_AT.forEach(([x, z, y]) => court.cover.push(propOf(cover, 4.6, x, z, y, 1.0)));
    SLAB_AT.forEach(([x, z, y]) => { const o = propOf(chunk, 2.4, x, z, y, 1.0); o.inner.rotation.x = 0.06; court.slabs.push(o); });
    court.on = true;
  }
  function courtLook() { for (const { mat, k } of court.mats) { mat.userData.u.uSeam.value.set(looksHex()).multiplyScalar(k * 1.4); mat.userData.u.uRim.value.set(looksHex()).multiplyScalar(0.3); } }
  // a prop tips over the edge of its base, away from the push, and lands on its side
  function topple(o, dir, t, at = 0) {
    if (o.fall) return;
    const d = dir.clone().setY(0).normalize();
    o.fall = { t0: t + at, d, axis: new V().crossVectors(new V(0, 1, 0), d), th: 0, av: 0.6 + Math.random() * 0.5, slide: o.h > 8 ? 0 : 5 + Math.random() * 3, landed: 0, base: o.g.position.clone() };
    // pivot on the near edge of the base
    o.g.position.addScaledVector(d, o.r * 0.8); o.inner.position.copy(d).multiplyScalar(-o.r * 0.8);
  }
  function courtFrame(t, dt) {
    if (!court.on) return;
    for (const o of [...court.cover, ...court.pillars]) {
      const F = o.fall; if (!F || t < F.t0) continue;
      const lim = Math.PI / 2 - (o.h > 8 ? 0.02 : 0.12);
      if (F.landed < 2) {
        F.av += (2.2 + 7 * Math.sin(F.th + 0.15)) * dt * (o.h > 8 ? 0.55 : 1); F.th += F.av * dt;
        if (F.th >= lim) { F.th = lim; F.av = -F.av * 0.22; F.landed++;
          if (F.landed === 1) { v1.copy(o.g.position).addScaledVector(F.d, o.h * 0.5); v1.y = 0.4; K.fx.burst(v1, o.h > 8 ? 40 : 18, '#5a6670', { speed: o.h > 8 ? 9 : 6, up: 3, g: 8, life: 0.7, size: 0.35, floor: 0.1 }); K.fx.shock(v1.setY(0.12), C(looksHex()), 0.4, o.h > 8 ? 12 : 6, 0.5); ctx.juice.shake(o.h > 8 ? 0.45 : 0.15); sfx('svHit', o.h > 8 ? 0.9 : 0.45); }
          if (Math.abs(F.av) < 0.15) F.landed = 2; }
      }
      if (F.slide > 0.05) { o.g.position.addScaledVector(F.d, F.slide * dt); F.slide = Math.max(0, F.slide - dt * 9); }
      o.g.quaternion.setFromAxisAngle(F.axis, F.th);
    }
    // the slabs he lifts in a charge and throws when the special starts
    for (const sl of court.slabs) {
      const J = sl.lift; if (!J) continue;
      if (J.mode === 'up') {
        const u = ease((t - J.t0) / 1.1);
        v1.set(stand.x + Math.sin(J.a + t * 0.6) * J.r, H * (0.32 + 0.18 * J.k) * u + Math.sin(t * 1.7 + J.a) * 0.35, stand.z + Math.cos(J.a + t * 0.6) * J.r * 0.7);
        sl.g.position.lerpVectors(J.from, v1, u); sl.inner.rotation.x = J.rx + (t - J.t0) * 0.5; sl.inner.rotation.z = (t - J.t0) * 0.35 * (J.k ? 1 : -1);
        if (Math.random() < dt * 6) K.fx.suck(sl.g.position, 3, 1.2, looksHex(), 0.4, 0.16);
      } else if (J.mode === 'throw') {
        const u = clamp((t - J.t0) / J.len, 0, 1);
        sl.g.position.lerpVectors(J.from, J.to, u); sl.g.position.y += Math.sin(Math.PI * u) * 4; sl.inner.rotation.x += dt * 7;
        if (u >= 1) { K.fx.burst(J.to, 46, '#6b7882', { speed: 11, up: 4, g: 9, life: 0.7, size: 0.38, floor: 0.1 }); K.fx.burst(J.to, 22, looksHex(), { speed: 9, g: 7, life: 0.5, size: 0.28 }); K.fx.shock(v1.copy(J.to).setY(0.12), C(looksHex()), 0.4, 7, 0.45); ctx.juice.shake(0.35); sfx('svClang', 0.8); sl.g.visible = false; sl.lift = null; sl.gone = true; }
      } else if (J.mode === 'drop') {
        const u = clamp((t - J.t0) / 0.5, 0, 1); sl.g.position.y = J.from.y * (1 - u * u);
        if (u >= 1) { sl.lift = null; K.fx.burst(v1.copy(sl.g.position).setY(0.3), 16, '#5a6670', { speed: 5, up: 2, g: 8, life: 0.5, size: 0.3, floor: 0.1 }); }
      }
    }
  }
  function slabsLift(t) {
    if (!court.on) return;
    const near = court.slabs.filter(o => !o.gone && !o.lift).map(o => ({ o, d: Math.hypot(o.g.position.x - stand.x, o.g.position.z - stand.z) })).filter(x => x.d < 26).sort((a, b) => a.d - b.d).slice(0, 2);
    near.forEach(({ o }, k) => { o.lift = { mode: 'up', t0: t + k * 0.25, from: o.g.position.clone(), a: k ? 2.2 : -2.2, r: 7.5, k, rx: o.inner.rotation.x }; sfx('svCharge', 0.4); });
  }
  function slabsThrow(t, drop) {
    court.slabs.forEach((o, i) => {
      if (!o.lift || o.lift.mode !== 'up') return;
      if (drop) { o.lift = { mode: 'drop', t0: t, from: o.g.position.clone() }; return; }
      ctx.bot.at(v1); v2.set(rnd(-1, 1), 0, rnd(-1, 1)).normalize().multiplyScalar(rnd(3.5, 5.5));   // it lands beside the bot, not on it
      o.lift = { mode: 'throw', t0: t + i * 0.18, len: 0.55, from: o.g.position.clone(), to: v1.clone().add(v2).setY(0.6) }; sfx('svSwing', 0.8);
    });
  }
  function courtReset(all) {
    for (const o of [...court.cover, ...(all ? court.pillars : [])]) { if (!o.fall) continue; o.fall = null; o.g.position.set(o.home[0], 0, o.home[1]); o.inner.position.set(0, 0, 0); o.g.quaternion.identity(); }
    SLAB_AT.forEach(([x, z, y], i) => { const o = court.slabs[i]; if (!o) return; o.lift = null; o.gone = false; o.g.visible = true; o.g.position.set(x, 0, z); o.inner.rotation.set(0.06, y, 0); });
  }
  // his cuts' shock wave: cover near the line from him to the bot (or in reach of the blade) goes over, the near ones first
  function courtWave(t, sweep) {
    if (!court.on) return;
    ctx.bot.at(v1); v1.y = 0; v2.copy(stand); const L = v3.subVectors(v1, v2), len = L.length() || 1; L.multiplyScalar(1 / len);
    for (const o of court.cover) {
      if (o.fall) continue;
      v4.set(o.g.position.x - v2.x, 0, o.g.position.z - v2.z); const along = v4.dot(L), off = Math.abs(v4.x * L.z - v4.z * L.x), dist = v4.length();
      const hitLine = along > 2 && along < len + 4 && off < 7, hitReach = sweep && dist < H * 0.95;
      if (hitLine || hitReach) topple(o, v4.normalize().add(hitLine ? L : v4).normalize(), t, (hitLine ? along : dist) / 30 + 0.2);
    }
  }

  // ---------- materials made once the model is in ----------
  // the boss's seams and phase looks (from the test arena, tools/modeltest/firewall.html): uTint is the seam colour once
  // recoloured, uGold the phase 3 gold, uRedK and uGoldK the cutscenes' floods out from the chest, uSeamK a dimmer
  const U = { uT: { value: 0 }, uTint: { value: new THREE.Color('#ffffff') }, uTint2: { value: RED.clone() }, uGold: { value: 0 }, uGoldK: { value: 1 },
    uRedK: { value: 1 }, uSeamK: { value: 1 }, uChestY: { value: H * 0.62 }, uSpan: { value: H }, uHit: { value: 0 } };
  function bossShader(mat) {
    mat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vSy; varying float vWy;').replace('#include <skinning_vertex>', '#include <skinning_vertex>\nvSy = transformed.y; vWy = (modelMatrix * vec4(transformed, 1.0)).y;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vSy; varying float vWy; uniform float uT, uGold, uGoldK, uRedK, uSeamK, uChestY, uSpan, uHit; uniform vec3 uTint, uTint2;')
        .replace('#include <map_fragment>', `#include <map_fragment>
          float gD = abs(vWy - uChestY) / uSpan, gW = uGold * clamp(uGoldK * 1.8 - gD, 0.0, 1.0);
          float gFront = uGold * step(0.001, uGoldK) * step(uGoldK, 0.999) * (1.0 - smoothstep(0.0, 0.12, abs(uGoldK * 1.8 - gD - 0.06)));
          float gLum = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)), gM = gW * smoothstep(0.012, 0.04, gLum);
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.025, 0.03, 0.045), vec3(0.85, 0.55, 0.16) * (0.42 + 1.4 * gLum), gM), gW);`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, mix(0.55, 0.28, gM), gW);')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, mix(0.6, 1.0, gM), gW);')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          float ph = fract(vSy * 0.9 - uT / 1.6);
          float band = smoothstep(0.0, 0.12, ph) * (1.0 - smoothstep(0.12, 0.34, ph));
          vec3 tintC = uGold > 0.5 ? mix(mix(uTint2, vec3(1.0, 0.62, 0.18), step(0.001, uGoldK) * clamp((uGoldK * 1.8 - gD + 0.12) * 8.0, 0.0, 1.0)), uTint, clamp(gW * 1.5, 0.0, 1.0)) : uTint;
          float seamL = dot(totalEmissiveRadiance, vec3(0.2, 0.5, 0.3));
          vec3 seamC = (uGold > 0.5 || tintC.g < 0.5) ? tintC * seamL * 1.6 : totalEmissiveRadiance;
          float rW = clamp(uRedK * 1.8 - gD, 0.0, 1.0);
          if (uGold < 0.5) seamC = mix(totalEmissiveRadiance * uSeamK, seamC, rW);
          float rFront = (1.0 - uGold) * step(0.001, uRedK) * step(uRedK, 0.999) * (1.0 - smoothstep(0.0, 0.1, abs(uRedK * 1.8 - gD - 0.05)));
          totalEmissiveRadiance = seamC * (0.85 + 1.2 * band) + vec3(1.0, 0.3, 0.22) * rFront * seamL * 2.2;
          totalEmissiveRadiance += vec3(1.0, 0.72, 0.3) * gFront * (seamL * 2.2 + 0.05);
          totalEmissiveRadiance += vec3(1.0, 0.55, 0.5) * uHit * 0.35 * (0.3 + seamL);`);
    };
    mat.needsUpdate = true;
  }
  // the Cyberblade's glow, painted from the mesh's own axis: cyan, red, or red with a gold hilt and blue trim
  function swordMat(red, gold) {
    const m = K.own(new THREE.MeshStandardMaterial({ color: '#141c22', roughness: 0.35, metalness: 0.75 }));
    m.onBeforeCompile = sh => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLp = position;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLp; const float uRed = ' + (red ? '1.0' : '0.0') + '; const float uGoldH = ' + (gold ? '1.0' : '0.0') + ';').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float y = vLp.y, x = abs(vLp.x);
        float hw = y < 0.72 ? mix(0.095, 0.078, clamp(y / 0.72, 0.0, 1.0)) : mix(0.078, 0.0, clamp((y - 0.72) / 0.23, 0.0, 1.0));
        float blade = step(-0.12, y);
        float seg = smoothstep(0.057, 0.062, abs(fract((y + 0.05) / 0.13) - 0.5) * 0.13);
        float core = 1.0 - smoothstep(0.01, 0.018, x);
        float edge = smoothstep(hw - 0.022, hw - 0.008, x);
        float trim = (1.0 - smoothstep(0.004, 0.01, abs(y + 0.41))) * step(0.12, x);
        vec3 cyan = vec3(0.24, 0.99, 1.0), white = vec3(0.78, 1.0, 1.0);
        if (uRed > 0.5) { cyan = vec3(1.0, 0.23, 0.29); white = vec3(1.0, 0.82, 0.82); }
        vec3 trimC = uGoldH > 0.5 ? vec3(0.29, 0.55, 1.0) : cyan;
        totalEmissiveRadiance += blade * (cyan * (0.08 + 0.45 * edge) + white * max(core, seg) * 0.75) + trimC * trim * 0.8;
        if (uGoldH > 0.5) totalEmissiveRadiance += (1.0 - blade) * vec3(0.29, 0.55, 1.0) * 0.35 * (1.0 - smoothstep(0.006, 0.012, abs(fract(y * 14.0) - 0.5) * 0.07));`)
        .replace('#include <map_fragment>', '#include <map_fragment>\nif (uGoldH > 0.5 && vLp.y < -0.12) diffuseColor.rgb = vec3(1.0, 0.72, 0.3);')
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nif (uGoldH > 0.5 && vLp.y < -0.12) roughnessFactor = 0.25;');
    };
    return m;
  }
  const SWORD = [swordMat(false, false), swordMat(true, false), swordMat(true, true)];
  const looksOf = p => SWORD[clamp(p, 1, 3) - 1];

  // ---------- panels (phases 1 and 2) ----------
  const PCOL = { c: CYAN.clone(), w: CYAN_W.clone(), k: { value: 1 } };
  const panelM = K.own(new THREE.MeshStandardMaterial({ color: '#0c1418', roughness: 0.3, metalness: 0.8, transparent: true, opacity: 0.6 }));
  panelM.onBeforeCompile = sh => {
    sh.uniforms.uC = { value: PCOL.c }; sh.uniforms.uW = { value: PCOL.w }; sh.uniforms.uK = PCOL.k;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vPu;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvPu = uv;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vPu; uniform vec3 uC; uniform vec3 uW; uniform float uK;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        vec2 gq = abs(fract(vPu * vec2(4.0, 6.0)) - 0.5); float grid = 1.0 - smoothstep(0.42, 0.47, max(gq.x, gq.y));
        float edge = smoothstep(0.43, 0.49, max(abs(vPu.x - 0.5), abs(vPu.y - 0.5)));
        totalEmissiveRadiance += uK * (uC * (0.03 + 0.32 * grid) + uW * edge * 0.75);`);
  };
  const NP = 8, panelGeo = K.own(new THREE.BoxGeometry(H * 0.085, H * 0.12, H * 0.005));
  const panels = [];
  for (let i = 0; i < NP; i++) { const m = new THREE.Mesh(panelGeo, panelM); m.frustumCulled = false; props.add(m); panels.push({ m, fly: null }); }
  let wingK = 0;
  const coreM = K.own(new THREE.MeshBasicMaterial({ color: CYAN_W.clone(), transparent: true, opacity: 0.9, toneMapped: false }));
  const core = new THREE.Mesh(K.own(new THREE.SphereGeometry(H * 0.035, 20, 14)), coreM);
  props.add(core);
  const coreLight = new THREE.PointLight(CYAN.clone(), 0, H * 0.6); props.add(coreLight);

  // ---------- phase 3: the cape, the wheel, the portals ----------
  const p3 = { on: false };
  {
    const NX = 9, NY = 15, capeL = H * 0.62;
    const capeGeo = K.own(new THREE.PlaneGeometry(1, 1, NX - 1, NY - 1));
    const capeM = K.own(new THREE.MeshStandardMaterial({ color: '#8a0d18', roughness: 0.55, metalness: 0.1, side: THREE.DoubleSide }));
    capeM.onBeforeCompile = sh => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vCu;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvCu = uv;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vCu;')
        .replace('#include <map_fragment>', `#include <map_fragment>
          float tr = max(max(1.0 - smoothstep(0.03, 0.045, vCu.x), smoothstep(0.955, 0.97, vCu.x)), 1.0 - smoothstep(0.025, 0.04, vCu.y));
          float tr2 = (1.0 - smoothstep(0.004, 0.008, abs(vCu.y - 0.075))) * step(0.06, vCu.x) * step(vCu.x, 0.94);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.62, 0.2), max(tr, tr2));`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.3, max(tr, tr2));')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 0.9, max(tr, tr2));');
    };
    const cape = new THREE.Mesh(capeGeo, capeM); cape.frustumCulled = false; cape.visible = false; props.add(cape);
    const N = NX * NY, pos = new Float32Array(N * 3), prev = new Float32Array(N * 3), cons = [], id = (x, y) => y * NX + x, restH = capeL / (NY - 1);
    let restW = 0, lastPins = null, fresh = true;
    Object.assign(p3, { NX, NY, N, cape, capeGeo, pos, prev, cons, id, restH, get restW() { return restW; }, set restW(v) { restW = v; }, get lastPins() { return lastPins; }, set lastPins(v) { lastPins = v; }, get fresh() { return fresh; }, set fresh(v) { fresh = v; } });
    // the wheel
    const RED2 = new THREE.Color('#ff2a3a'), edgeCol = GOLD.clone();
    const wheelM = K.own(new THREE.MeshStandardMaterial({ color: '#1a0c08', roughness: 0.3, metalness: 0.9, transparent: true, opacity: 0.8 }));
    wheelM.onBeforeCompile = sh => {
      sh.uniforms.uC = { value: RED2 }; sh.uniforms.uW = { value: edgeCol };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vPu;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvPu = uv;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vPu; uniform vec3 uC; uniform vec3 uW;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          vec2 gq = abs(fract(vPu * vec2(3.0, 6.0)) - 0.5); float grid = 1.0 - smoothstep(0.42, 0.47, max(gq.x, gq.y));
          float edge = smoothstep(0.42, 0.48, max(abs(vPu.x - 0.5), abs(vPu.y - 0.5)));
          totalEmissiveRadiance += uC * (0.05 + 0.4 * grid) * (1.0 - edge) + uW * edge * 0.9;`);
    };
    const wheel = new THREE.Group(); wheel.visible = false; props.add(wheel);
    const outerHome = new THREE.Group(), innerHome = new THREE.Group(); wheel.add(outerHome, innerHome);
    const outer = [], inner = [];
    const segGeoO = K.own(new THREE.BoxGeometry(H * 0.04, H * 0.085, H * 0.006)), segGeoI = K.own(new THREE.BoxGeometry(H * 0.03, H * 0.055, H * 0.006));
    for (let i = 0; i < 12; i++) { const m = new THREE.Mesh(segGeoO, wheelM); m.frustumCulled = false; m.visible = false; const slot = new THREE.Object3D(); outerHome.add(slot); const a = i / 12 * Math.PI * 2; slot.position.set(Math.sin(a) * H * 0.29, Math.cos(a) * H * 0.29, 0); slot.rotation.z = -a; props.add(m); outer.push({ m, slot, fly: null }); }
    for (let i = 0; i < 8; i++) { const m = new THREE.Mesh(segGeoI, wheelM); m.frustumCulled = false; m.visible = false; const slot = new THREE.Object3D(); innerHome.add(slot); const a = (i + 0.5) / 8 * Math.PI * 2; slot.position.set(Math.sin(a) * H * 0.175, Math.cos(a) * H * 0.175, 0); slot.rotation.z = -a; props.add(m); inner.push({ m, slot }); }
    const lineM = K.own(new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }));
    for (const [r, th] of [[0.23, 0.002], [0.355, 0.0025], [0.12, 0.0018]]) wheel.add(new THREE.Mesh(K.own(new THREE.TorusGeometry(H * r, H * th, 6, 128)), lineM));
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; const s = new THREE.Mesh(K.own(new THREE.BoxGeometry(H * 0.0015, H * 0.11, H * 0.0015)), lineM); s.position.set(Math.sin(a) * H * 0.177, Math.cos(a) * H * 0.177, 0); s.rotation.z = -a; wheel.add(s); }
    Object.assign(p3, { wheel, outerHome, innerHome, outer, inner, lineM, edgeCol, assemble: null, lineK: 1, edgeK: 1, capeMode: 'on', gust: 0, bunch: false });
  }
  // magic circles: one pool, each with a blade clone clipped at the circle's plane (filled in once the sword loads)
  const circleM = () => K.own(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uK: { value: 0 }, uT: { value: 0 }, uC: { value: GOLD.clone() }, uR: { value: RED.clone() } },
    vertexShader: 'varying vec2 vU; void main(){ vU = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uK, uT; uniform vec3 uC, uR; varying vec2 vU;
      float ring(float r, float c, float w){ return 1.0 - smoothstep(w * 0.5, w, abs(r - c)); }
      void main(){ float r = length(vU), a = atan(vU.y, vU.x);
        float l = ring(r, 0.95, 0.02) + ring(r, 0.8, 0.012) + ring(r, 0.42, 0.012);
        float ticks = ring(r, 0.875, 0.06) * step(0.6, fract((a + uT * 0.6) * 24.0 / 6.2832));
        float star = 0.0; for (int i = 0; i < 6; i++) { float th = float(i) * 1.0472 + uT * -0.4; vec2 d = vec2(cos(th), sin(th)); vec2 e = vec2(cos(th + 2.0944), sin(th + 2.0944)) * 0.8 - d * 0.8; vec2 p = vU - d * 0.8; float h = clamp(dot(p, e) / dot(e, e), 0.0, 1.0); star += 1.0 - smoothstep(0.006, 0.014, length(p - e * h)); }
        float core = (1.0 - smoothstep(0.0, 0.25, r)) * 0.6 + (1.0 - smoothstep(0.55, 0.8, r)) * (0.18 + 0.14 * sin(a * 3.0 + r * 10.0 - uT * 4.0));
        gl_FragColor = vec4((uC * (l + ticks * 0.8 + star * 0.7) + uR * core) * uK * step(r, 1.0), 1.0); }` }));
  const circleGeo = K.own(new THREE.PlaneGeometry(H * 0.3, H * 0.3));
  const portals = [];   // { c, wg, gate, mat, st, job }
  const shots = [];     // live portal blades: { p, i, t0, fire, res, from, dir, rain, lodge }
  const lodged = [];    // blades stuck in the floor (blade rain), cleared after the Clash

  // ---------- loading ----------
  let swordScene = null, sw = null, inner0 = null, hand = null, chest = null, palmIdx = [], handB = {};
  const loaded = Promise.all([import('three/addons/loaders/GLTFLoader.js'), import('three/addons/libs/meshopt_decoder.module.js')])
    .then(([{ GLTFLoader }, { MeshoptDecoder }]) => { const L = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder); return Promise.all([L.loadAsync('assets/bosses/sovereign.glb'), L.loadAsync('assets/bosses/cyberblade.glb'),
      fetch('assets/bosses/sovereign-mixamo.json').then(r => r.ok ? r.json() : null).catch(() => null)]); })
    .then(([g, s, mx]) => { setup(g, s); if (mx && mx.clips) addClips(mx.clips); })
    .catch(e => console.warn('Sovereign Protocol: the model did not load', e));
  function setup(g, s) {
    boss = g.scene; group.add(boss);
    let mat = null;
    boss.traverse(o => { if (o.isMesh) { o.frustumCulled = false; mat = o.material; mat.side = THREE.FrontSide; } if (o.isSkinnedMesh) skin = o; if (o.isBone) { const m = o.name.match(/(Hips|Spine2|Spine1|Spine|Neck|Head|LeftShoulder|RightShoulder|LeftArm|RightArm|LeftForeArm|RightForeArm|LeftHand|RightHand|LeftUpLeg|RightUpLeg|LeftLeg|RightLeg|LeftFoot|RightFoot)$/); if (m && !bones[m[1]]) bones[m[1]] = o; } });
    hand = bones.RightHand; chest = bones.Spine2;
    // a glow map from the cyan seams painted on the base colour
    try {
      const img = mat.map.image, c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      const x = c.getContext('2d'); x.drawImage(img, 0, 0); const d = x.getImageData(0, 0, c.width, c.height), p = d.data;
      for (let i = 0; i < p.length; i += 4) { const R = p[i], G = p[i + 1], B = p[i + 2], on = G > 120 && B > 120 && R < 0.55 * Math.min(G, B) ? 1 : 0; p[i] = 61 * on; p[i + 1] = 252 * on; p[i + 2] = 255 * on; }
      x.putImageData(d, 0, 0); const em = K.own(new THREE.CanvasTexture(c)); em.flipY = false; em.colorSpace = THREE.SRGBColorSpace;
      mat.emissiveMap = em; mat.emissive = new THREE.Color('#ffffff'); mat.emissiveIntensity = 1.6;
    } catch (e) { /* no glow map: the armour still lights */ }
    bossShader(mat);
    mixer = new THREE.AnimationMixer(boss);
    for (const a of g.animations) { clips[a.name] = a; const act = mixer.clipAction(a); act.play(); act.setEffectiveWeight(0); acts[a.name] = act; }
    // standing height H from the idle pose, feet on the floor
    acts.Idle.setEffectiveWeight(1); acts.Idle.time = 0; mixer.update(0); boss.updateMatrixWorld(true);
    const b0 = new THREE.Box3().setFromObject(boss, true), sc = H / (b0.max.y - b0.min.y);
    boss.scale.setScalar(sc); boss.updateMatrixWorld(true);
    const b1 = new THREE.Box3().setFromObject(boss, true); boss.position.y = -b1.min.y;
    // the sword: the Meshy blade, held through the fist
    sw = new THREE.Group(); props.add(sw);
    swordScene = s.scene;
    swordScene.traverse(o => { if (o.isMesh) { if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals(); o.material = looksOf(1); o.frustumCulled = false; } });
    inner0 = new THREE.Group(); const ks = 1.4 / 1.81; inner0.add(swordScene); inner0.scale.setScalar(ks); inner0.position.y = -0.03 + 0.68 * ks; sw.add(inner0);
    sw.scale.setScalar(H * 0.34);
    for (const n of ['Index1', 'Middle1', 'Ring1', 'Pinky1', 'Index2', 'Middle2', 'Ring2', 'Pinky2']) boss.traverse(o => { if (o.isBone && o.name.endsWith('RightHand' + n)) handB[n] = o; });
    const palm = new Set(['RightHand', 'RightHandIndex1', 'RightHandMiddle1', 'RightHandRing1', 'RightHandPinky1'].map(n => skin.skeleton.bones.findIndex(b => b.name.endsWith(n))));
    const si = skin.geometry.attributes.skinIndex, swt = skin.geometry.attributes.skinWeight;
    for (let i = 0; i < si.count; i++) { let best = 0, bi = -1; for (let c = 0; c < 4; c++) { const w = swt.getComponent(i, c); if (w > best) { best = w; bi = si.getComponent(i, c); } } if (palm.has(bi)) palmIdx.push(i); }
    // the portals' blades: clones in each phase's look, cut at their circle
    if (ctx.clipping) ctx.clipping(true);
    for (let i = 0; i < 6; i++) {
      const c = new THREE.Mesh(circleGeo, circleM()); c.frustumCulled = false; c.visible = false; props.add(c);
      const gate = new THREE.Plane(), m = swordMat(true, i % 2 === 0); m.clippingPlanes = [gate];
      const w = swordScene.clone(true); w.traverse(o => { if (o.isMesh) { o.material = m; o.frustumCulled = false; } });
      const wg = new THREE.Group(); wg.add(w); wg.visible = false; props.add(wg);
      const st = new THREE.Mesh(K.own(new THREE.CylinderGeometry(0.02, 0.0, 1, 6, 1, true)), K.own(new THREE.MeshBasicMaterial({ color: '#ff3a4a', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, clippingPlanes: [gate] })));
      st.frustumCulled = false; st.visible = false; props.add(st);
      portals.push({ c, wg, gate, st, job: null });
    }
    ready = true;
    setLook(phaseN, true);
  }

  // ---------- poses from the clips ----------
  // track: { name, f(t) -> clip time }. A new track fades in from the pose he was really in, not from the last clip:
  // every frame keeps a copy of his blended pose, and set() starts the next move from that copy (Gid, 3 Dec 2026: "one
  // action and then it's a jerky transition to the next"; fading from clip to clip dropped whatever was still fading out,
  // so a move that came in during a fade jumped)
  let track = { name: 'Idle', f: t => (t * 0.9) % 4, t0: 0 }, blendFrom = null;
  let rigB = null, baseQ = null, baseP = null;
  const qT = new Q(), pT = new V();
  function set(name, f, t, fade = 0.3) {
    if (rigB && baseQ && fade > 0) { blendFrom = { t0: t, until: t + fade, fade, q: baseQ.map(q => q.clone()), p: baseP.map(v => v.clone()) }; }
    track = { name, f, t0: t, fade };
  }
  const blending = () => !!blendFrom && tNow < blendFrom.until;
  let dbgHold = null;   // tools: { n, ct } holds one clip at one time (model.dbgHold)
  function pose(t) {
    for (const n in acts) acts[n].setEffectiveWeight(0);
    if (dbgHold && acts[dbgHold.n]) { acts[dbgHold.n].time = dbgHold.ct; acts[dbgHold.n].setEffectiveWeight(1); mixer.update(0); return; }
    const a = acts[track.name];
    if (a) { a.time = clamp(track.f(t), 0, clips[track.name].duration - 1e-3); a.setEffectiveWeight(1); }
    mixer.update(0);
    if (!rigB && skin) { rigB = skin.skeleton.bones; baseQ = rigB.map(b => b.quaternion.clone()); baseP = rigB.map(b => b.position.clone()); }
    if (blendFrom) {
      if (t >= blendFrom.until) blendFrom = null;
      else {
        const w = ease((t - blendFrom.t0) / blendFrom.fade);
        rigB.forEach((b, i) => { qT.copy(b.quaternion); b.quaternion.slerpQuaternions(blendFrom.q[i], qT, w); pT.copy(b.position); b.position.lerpVectors(blendFrom.p[i], pT, w); });
      }
    }
    if (rigB) rigB.forEach((b, i) => { baseQ[i].copy(b.quaternion); baseP[i].copy(b.position); });
  }
  // the Mixamo moves (Gid, 3 Dec 2026, from his Mixamo library: "wire the mixamo"): assets/bosses/sovereign-mixamo.json,
  // retargeted to his rig (tools/mixamo, the world-space retarget). MxIdle the great sword idle, MxCast the
  // panel strike's throw, MxPower the charge before a special, MxImpact a flinch on a big hit, MxSweep the horizontal
  // sweep, MxDeath the fall when he's beaten, MxCry kept for the roars. The slash stays the Meshy Attack (the Clash is
  // laid out on its arm angles), and so do the knockdown (Dead) and getting up (Arise). Until the file is in, the Meshy
  // clips stand in
  const mx = n => !!acts[n];
  const moveOf = {};   // a footwork clip's own speed, world units a second in his frame (x his left, z forward)
  const hipUnit = () => { const s3 = new V(); bones.Hips.parent.getWorldScale(s3); return s3.x; };
  function addClips(list) {
    if (!ready) return 0;
    const hipRef = clips.Idle.tracks.find(tr => /Hips\.position$/.test(tr.name)); let n = 0;
    for (const j of list) {
      if (!j.tracks) continue;
      const c = THREE.AnimationClip.parse(j); c.uuid = THREE.MathUtils.generateUUID();   // parse copies json.uuid, and one undefined uuid would share one action
      const hp = c.tracks.find(tr => /Hips\.position$/.test(tr.name));
      // his hips at his own standing height (the first frame stands), and the travel scaled with them
      if (hp && hipRef) { const k = hipRef.values[1] / (hp.values[1] || 1); for (let i = 0; i < hp.values.length; i++) hp.values[i] *= k; }
      clips[c.name] = c; const a = mixer.clipAction(c); a.play(); a.setEffectiveWeight(0); acts[c.name] = a; n++;
      if (j.move && hipRef) { const k = hp ? hipRef.values[1] / (j.tracks.find(tr => /Hips\.position$/.test(tr.name)).values[1] || 1) : 1; moveOf[c.name] = new V(j.move[0], 0, j.move[1]).multiplyScalar(k * hipUnit()); }
    }
    if (n && track.name === 'Idle') idle(tNow);
    return n;
  }
  const idle = t0 => mx('MxIdle') ? set('MxIdle', t => (t - t0) % clips.MxIdle.duration, t0) : set('Idle', t => ((t - t0) * 0.9) % 4, t0);
  // a one-shot that runs from a to b over len seconds, then holds b (until something else plays)
  const once = (name, a, b, len, t0, fn = ease) => set(name, t => a + (b - a) * fn((t - t0) / len), t0);
  // ---------- facing Art ----------
  // (Gid, 3 Dec 2026: "fix the views and orientation"): the Meshy clips turn him on the spot (Idle swings him up to 100
  // degrees side-on halfway through its loop, the sweep ends facing sideways, the slash comes across at 55 degrees), and
  // nothing turned him toward Art's bot. In the normal fight he's turned so his hips and shoulders face the bot, keeping a
  // sixth of the clip's own twist; in the Clash, a phase break, a knockdown and his death he's square to the arena (the
  // choreography there is laid out for that)
  let faceYaw = 0;
  const fl = new V(), fr2 = new V(), fv = new V();
  const wrapA = a => Math.atan2(Math.sin(a), Math.cos(a));
  function clipYaw() {
    fv.set(0, 0, 0);
    for (const [a, b] of [['LeftArm', 'RightArm'], ['LeftUpLeg', 'RightUpLeg']]) { bones[a].getWorldPosition(fl); bones[b].getWorldPosition(fr2); fv.add(fr2.sub(fl).setY(0).normalize()); }
    return Math.atan2(fv.z, -fv.x);   // facing +z is 0, the same sense as rotation.y
  }
  function faceFrame(dt) {
    let target = 0;
    if (!clash && !tx && !dead && !finishing && !knock && !disarm) {
      boss.updateMatrixWorld(true);
      const dev = wrapA(clipYaw() - faceYaw);
      ctx.bot.at(v1);
      const toArt = Math.atan2(v1.x - group.position.x, v1.z - group.position.z);
      target = toArt - dev * 0.85;
    }
    faceYaw += wrapA(target - faceYaw) * Math.min(1, dt * 5);
    boss.rotation.y = faceYaw;
  }

  // then: back to idle after a delay
  let backAt = 0;
  const thenIdle = (t, after) => { backAt = t + after; };


  // ---------- footwork, recoil and the get-up (Gid, 3 Dec 2026: "The boss is soooo boring. it just stands there most of
  // the time. waits for an action. animates and then back to standing still and taking hits. There's no recoil. no
  // movement. nothing dynamic") ----------
  // Between attacks he works the floor: circles Art's bot one way or the other (the Mixamo great sword strafes), steps in,
  // backs off, side-steps fast, and now and then thumps his chest. He plants his feet for an attack, lunges into his cuts,
  // backs away as he casts, and walks sideways while he throws a volley. Every hit rocks his upper body back and gives
  // ground (a spring on the spine, scaled by the hit), and a crit or a landed special throws a full hit reaction
  const stand = HOME.clone(), svel = new V(), sigilAt = HOME.clone();
  const foot = { next: 0, until: 0, lx: 0, lz: 0, k: 1, clip: null, d0: 0 };
  const locoT = {};
  let busyUntil = 0, tauntAt = 0, lunge = null, shove = 0;
  const LOCO = ['MxWalkF', 'MxWalkB', 'MxStrafeL', 'MxStrafeR', 'MxDashL', 'MxDashR', 'MxRun'];
  const isLoco = n => LOCO.includes(n);
  const fwdA = new V(), leftA = new V(), dv = new V();
  const neutral = t => (!lastS || lastS.status === 'fight') && !atk && !charge && !clash && !tx && !knock && !disarm && !dead && !finishing && !backAt && t >= busyUntil && (!volley || !volley.rain);
  function footFrame(t, dt) {
    if (tx) { stand.copy(HOME); svel.set(0, 0, 0); return; }   // a phase cutscene plays on his own spot, clear of the court's props
    if (!ready || !mx('MxStrafeL') || dead) { svel.set(0, 0, 0); return; }
    ctx.bot.at(v1); dv.set(v1.x - stand.x, 0, v1.z - stand.z);
    const d = dv.length() || 1; fwdA.copy(dv).multiplyScalar(1 / d); leftA.set(fwdA.z, 0, -fwdA.x);
    if (!foot.d0) foot.d0 = clamp(d, 14, 26);
    const free = neutral(t);
    // what to do next
    if (free && t >= foot.next) {
      const near = foot.d0 - 3, far = foot.d0 + 3, r = Math.random();
      let lx = 0, lz = 0, len = rnd(1.1, 2.0), k = 1;
      if (volley) { lx = foot.lx >= 0 ? -1 : 1; len = rnd(1.4, 2.2); k = 0.55; }
      else if (d > far + 2) { lz = 1; len = rnd(1.0, 1.6); }
      else if (d < near - 1) { lz = -1; len = rnd(1.0, 1.5); }
      else if (r < 0.34) { lx = foot.lx > 0 ? -1 : 1; }
      else if (r < 0.48) { lx = foot.lx > 0 ? 1 : -1; }
      else if (r < 0.62 && d > near) { lz = 1; len = rnd(0.9, 1.4); lx = rnd(-0.4, 0.4); }
      else if (r < 0.74 && d < far) { lz = -1; len = rnd(0.9, 1.3); }
      else if (r < 0.84) { lx = Math.random() < 0.5 ? -1 : 1; len = 0.5; k = 2.0; }   // a quick side-step
      else if (r < 0.9 && t - tauntAt > 14 && mx('MxThump')) { tauntAt = t; busyUntil = t + clips.MxThump.duration * 0.92; set('MxThump', tt => Math.min(clips.MxThump.duration - 0.02, tt - t), t, 0.35); foot.clip = null; sfx('svRoar', 0.5); lx = 0; lz = 0; len = clips.MxThump.duration; }
      else len = rnd(0.7, 1.3);   // stands his ground in guard
      foot.lx = lx; foot.lz = lz; foot.k = k; foot.until = t + len; foot.next = t + len + rnd(0.0, 0.35);
    }
    if (free && t >= foot.until) { foot.lx = 0; foot.lz = 0; }
    // the speed he wants: his clips' own speeds, so his feet don't slide
    const want3 = v2.set(0, 0, 0);
    if (free || volley) {
      const sx = foot.lx > 0 ? (foot.k > 1.5 ? moveOf.MxDashL : moveOf.MxStrafeL).x : foot.lx < 0 ? -(foot.k > 1.5 ? moveOf.MxDashR : moveOf.MxStrafeR).x : 0;
      const sz = foot.lz > 0 ? moveOf.MxWalkF.z : foot.lz < 0 ? -moveOf.MxWalkB.z : 0;
      const kk = foot.k > 1.5 ? 1 : foot.k;
      want3.addScaledVector(leftA, foot.lx * sx * kk).addScaledVector(fwdA, foot.lz * sz * kk);
    }
    // a lunge into a cut, a step back from a cast, ground given to a hit
    if (lunge) { const u = (t - lunge.t0) / lunge.len; if (u >= 1) lunge = null; else want3.addScaledVector(fwdA, lunge.dist / lunge.len * 1.5 * Math.sin(Math.PI * u)); }
    if (shove > 0.01) { const g = Math.min(shove, dt * 9); want3.addScaledVector(fwdA, -g / Math.max(dt, 1e-3)); shove -= g; }
    svel.lerp(want3, Math.min(1, dt * (free || volley || lunge ? 7 : 12)));
    stand.addScaledVector(svel, dt);
    // the floor he keeps to: in front of the gates, never on top of Art's bot
    const minD = Math.max(9, foot.d0 * 0.55);
    ctx.bot.at(v1); dv.set(stand.x - v1.x, 0, stand.z - v1.z); if (dv.length() < minD) stand.set(v1.x, 0, v1.z).addScaledVector(dv.normalize(), minD);
    const bx = clamp(stand.x, -9, 9), bz = clamp(stand.z, -12, -1.5);
    if (bx !== stand.x || bz !== stand.z) { stand.x = bx; stand.z = bz; if (free && t < foot.until) foot.until = t; }
    stand.y = 0;
    // the clip to match: strafe, walk or guard, played at the speed he's really going
    if (free || volley) {
      const lx = svel.dot(leftA), lz = svel.dot(fwdA), sp = Math.hypot(lx, lz);
      let clip = null;
      if (sp > moveOf.MxStrafeL.x * 0.18) {
        if (Math.abs(lx) >= Math.abs(lz)) clip = lx > 0 ? (sp > moveOf.MxStrafeL.x * 1.45 ? 'MxDashL' : 'MxStrafeL') : (sp > -moveOf.MxStrafeR.x * 1.45 ? 'MxDashR' : 'MxStrafeR');
        else clip = lz > 0 ? 'MxWalkF' : 'MxWalkB';
      }
      if (clip) {
        const cs = Math.max(0.5, moveOf[clip].length());
        locoT[clip] = (locoT[clip] || 0) + dt * clamp(sp / cs, 0.45, 1.5);
        if (foot.clip !== clip) { foot.clip = clip; const dur = clips[clip].duration; set(clip, () => locoT[clip] % dur, t, 0.32); }
      } else if (foot.clip && isLoco(track.name)) { foot.clip = null; idle(t); }
    } else foot.clip = null;
  }
  // the recoil: a damped spring that bends his spine back (and twists it a little) on every hit, on top of any clip
  const rec = { a: 0, v: 0, s: 0, sv: 0 };
  const qA = new Q(), axW = new V(), pq = new Q();
  function rotW(b, ax, ang) { if (!b || !ang) return; b.parent.getWorldQuaternion(pq); v4.copy(ax).applyQuaternion(pq.invert()); b.quaternion.premultiply(qA.setFromAxisAngle(v4, ang)); b.updateMatrixWorld(true); }
  function recoilFrame(dt) {
    if (!ready || !dt) return;
    const n = Math.max(1, Math.ceil(dt / (1 / 120))), h = dt / n;
    for (let i = 0; i < n; i++) { rec.v += (-110 * rec.a - 13 * rec.v) * h; rec.a += rec.v * h; rec.sv += (-80 * rec.s - 11 * rec.sv) * h; rec.s += rec.sv * h; }
    if (Math.abs(rec.a) < 1e-4 && Math.abs(rec.s) < 1e-4) return;
    boss.updateMatrixWorld(true);
    const y = boss.rotation.y; axW.set(-Math.cos(y), 0, Math.sin(y));   // his right
    const k = clash || dead || tx ? 0 : atk || charge ? 0.45 : 1;
    rotW(bones.Spine, axW, rec.a * 0.3 * k); rotW(bones.Spine1, axW, rec.a * 0.3 * k); rotW(bones.Spine2, axW, rec.a * 0.25 * k); rotW(bones.Neck, axW, rec.a * 0.35 * k);
    axW.set(0, 1, 0); rotW(bones.Spine1, axW, rec.s * 0.5 * k); rotW(bones.Spine2, axW, rec.s * 0.4 * k);
  }
  function hitRecoil(d) {
    const big = d.crit || d.src === 'spell' || d.src === 'clash';
    const imp = big ? 3.4 : 1.1 + Math.random() * 0.5;
    rec.v += imp; rec.sv += (Math.random() < 0.5 ? -1 : 1) * imp * 0.55;
    if (!clash && !tx && !dead && !knock) shove = Math.min(H * 0.25, shove + (big ? H * 0.06 : H * 0.012));
    U.uHit.value = Math.max(U.uHit.value, big ? 1 : 0.5);
  }
  // the get-up after he's knocked flat (Gid: "the rising up from a fall feels sudden"): he used to cut from lying on his
  // back to standing in half a second, then sink to a knee. Now he lies there, rolls up onto a knee, stays on it a beat,
  // then stands (the Meshy Arise from its first frame, which is the pose he lands in)
  const RISE = 3.0;
  const riseCT = e => (e < 1.35 ? 0.75 * ease(e / 1.35) : e < 1.8 ? 0.75 + 0.03 * k01(e, 1.35, 1.8) : 0.78 + (1.82 - 0.78) * ease((e - 1.8) / (RISE - 1.8)));

  // ---------- the sword in the hand ----------
  const HAND_GRIP = { Skill_01: { p: [-0.0123, 0.1017, -0.0322], q: [0.016, 0.1266, 0.3953, 0.9097] } };
  const tv = new V(), gp = new V(), mtx = new THREE.Matrix4();
  // a won Clash knocks the sword out of his hand (Gid, 3 Dec 2026, in place of animating a deflection): it spins up and
  // away, sticks in the floor behind him, and flies back to his hand as he gets up. The cut on action hides the release
  let disarm = null;   // { t0, p0, q0, p1, q1, back }
  let swTrail = null;   // a trail off the sword while it flies, so it reads at the size of the arena
  const DX = new V(1, 0, 0);
  function disarmStart(t) {
    if (!sw) return;
    sfx('svSpin', 1.0);
    sw.updateMatrixWorld(true);
    const tipLen = bladeAt(1, v4).distanceTo(sw.position);
    // (Gid, 3 Dec 2026: "the sword looks like it's going to the body flying off"): it used to land behind him, on the line he's
    // thrown along. It goes the way the bots' slash carries it now, up and off to his left (the screen's right in the wide shot),
    // clear of his fall, and sticks in the floor beside where he stood
    const ax = new V(0.42, -0.9, 0.1).normalize();                            // tip down, leaning the way it flew
    const tip = new V(19, -1.2, CL.boss.z + 5);                               // 1.2 into the floor, more than a body length off to his side (he's 15 tall)
    const x = new V(1, 0, 0).addScaledVector(ax, -ax.x).normalize(), z = new V().crossVectors(x, ax);
    disarm = { t0: t, p0: sw.position.clone(), q0: sw.quaternion.clone(), p1: tip.clone().addScaledVector(ax, -tipLen),
      q1: new Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, ax, z)), back: t + 2.2, landed: false };   // called back while he's down on one knee, inside the wide shot
  }
  const dq = new Q(), dq2 = new Q();
  function disarmApply() {
    const d = disarm, t = tNow;
    if (t >= d.back) {
      // back to his hand (Gid, 3 Dec 2026: "the arising doesn't show the sword flying to the body. it just suddenly appears";
      // it was hidden behind him and came back in 0.6 s): it tugs itself out of the floor for 0.3 s, then flies to his hand
      // over 0.8 s, slow off the floor and fast into the catch. sw already holds where the hand would put it
      const tb = t - d.back;
      if (!d.pulled) { d.pulled = true; bladeAt(0.25, v2); K.fx.burst(v2.setY(0.3), 18, looksHex(), { speed: 6, g: 10, life: 0.45, size: 0.22, up: 1 }); sfx('svClang', 0.4); later(t + 0.3, () => sfx('svSpin', 0.8)); }
      const up = 1.6 * ease(tb / 0.3), j = tb < 0.3 ? 0.05 : 0;
      d.pu = d.pu || new V(); d.pu.copy(d.p1).add(v2.set(Math.sin(t * 71) * j, up, Math.sin(t * 59) * j));
      const k = Math.pow(clamp((tb - 0.3) / 0.8, 0, 1), 1.8);
      v1.copy(d.pu).lerp(sw.position, k); v1.y += Math.sin(Math.PI * k) * 2.5;
      dq.copy(d.q1).slerp(sw.quaternion, ease((tb - 0.3) / 0.8));
      sw.position.copy(v1); sw.quaternion.copy(dq); sw.updateMatrixWorld(true);
      if (tb > 0.3 && swTrail) swTrail.push(bladeAt(1, v2), bladeAt(0.45, v4), t);
      if (k >= 1) { disarm = null; K.fx.burst(gp, 16, '#ffffff', { speed: 7, g: 4, life: 0.3, size: 0.2 }); sfx('svCatch'); }
      return;
    }
    const k = clamp((t - d.t0) / 1.0, 0, 1);
    v1.copy(d.p0).lerp(d.p1, easeOut(k)); v1.y += Math.sin(Math.PI * k) * 6;
    dq.copy(d.q0).multiply(dq2.setFromAxisAngle(DX, -Math.PI * 2 * 3.5 * easeOut(k)));
    dq.slerp(d.q1, ease((k - 0.72) / 0.28));
    sw.position.copy(v1); sw.quaternion.copy(dq); sw.updateMatrixWorld(true);
    if (k < 1 && swTrail) swTrail.push(bladeAt(1, v2), bladeAt(0.45, v4), t);
    if (k >= 1 && !d.landed) { d.landed = true; bladeAt(0.25, v2); K.fx.burst(v2.setY(0.3), 26, looksHex(), { speed: 8, g: 10, life: 0.5, size: 0.24, up: 1 }); ctx.juice.shake(0.25); sfx('svClang', 0.6); sfx('svHit', 0.4); }
  }
  function placeSword() { placeSword0(); if (disarm && sw) disarmApply(); if (swTrail) swTrail.frame(tNow, 0.25); }
  function placeSword0() {
    if (!sw || !hand) return;
    boss.updateMatrixWorld(true);
    const Wb = (n, out) => handB[n].getWorldPosition(out);
    const k1 = new V();
    for (const n of ['Index1', 'Middle1', 'Ring1', 'Pinky1']) k1.add(Wb(n, v4));
    k1.multiplyScalar(0.25);
    gp.set(0, 0, 0);
    for (const i of palmIdx) { skin.getVertexPosition(i, tv); tv.applyMatrix4(skin.matrixWorld); gp.add(tv); }
    gp.multiplyScalar(1 / Math.max(1, palmIdx.length));
    const hp = hand.getWorldPosition(v1), fing = k1.clone().sub(hp).normalize();
    const y = Wb('Index1', v2).sub(Wb('Pinky1', v3)).normalize().clone();
    const x = fing.clone().sub(y.clone().multiplyScalar(fing.dot(y))).normalize(), z = new V().crossVectors(x, y);
    sw.quaternion.setFromRotationMatrix(mtx.makeBasis(x, y, z));
    sw.position.copy(gp).addScaledVector(y, 0.03 * H * 0.34).addScaledVector(y, -0.041 * H);
    // the Clash: the blade turned from the clip's own angle onto the contact point (clashW eases it on and off)
    if ((clashAim || clashDir || clashArm) && clashW > 0) {
      // the blade swings in the plane his slash runs in (x = across him), so its flat never turns over at the top of the arc
      let d;
      if (clashArm && bones.RightArm) { const a = armAngle() + ARM_OFF; d = v2.set(0, Math.cos(a), Math.sin(a)); if (clash && !clash.end) (clash.live = clash.live || new V()).copy(gp).addScaledVector(d, LC); }
      else d = clashDir ? v2.copy(clashDir) : v2.copy(clashAim).sub(gp).normalize();
      // the flat of the blade toward the side-on Clash shot, so it reads as a blade and not an edge
      const side = v3.crossVectors(v4.set(1, 0, 0), d).normalize(), zz = v4.crossVectors(side, d);
      q1.setFromRotationMatrix(mtx.makeBasis(side, d, zz)); sw.quaternion.slerp(q1, clashW);
      sw.position.lerp(v1.copy(gp).addScaledVector(d, -0.041 * H + 0.03 * H * 0.34), clashW);
      sw.updateMatrixWorld(true); return;
    }
    const hg = HAND_GRIP[track.name];
    if (hg && !blending()) {
      hand.updateMatrixWorld(true);
      mtx.compose(v1.set(...hg.p), q1.set(...hg.q), v2.set(1, 1, 1));
      mtx.premultiply(hand.matrixWorld).decompose(sw.position, sw.quaternion, v3);
    }
    sw.updateMatrixWorld(true);
  }
  let clashAim = null;   // the Clash's contact point while the blades are locked
  let clashDir = null;   // or the way his blade points
  let clashArm = false;  // or (the Clash) the blade at a fixed angle to his sword arm
  const bladeAt = (u, out) => (inner0 ? inner0.children[0].localToWorld(out.set(0, -0.68 + u * 1.63, 0)) : out.set(HOME.x, H * 0.8, HOME.z));

  // ---------- the phase looks ----------
  function setLook(p, now) {
    look = p;
    U.uTint.value.set(p === 2 ? '#ff3a4a' : p === 3 ? '#3d7bff' : '#ffffff');
    U.uGold.value = p === 3 ? 1 : 0; U.uGoldK.value = 1; U.uRedK.value = 1; U.uSeamK.value = 1;
    PCOL.c.copy(p >= 2 ? RED : CYAN); PCOL.w.copy(p >= 2 ? RED_W : CYAN_W);
    coreM.color.copy(p === 3 ? GOLD : p === 2 ? RED_W : CYAN_W); coreLight.color.copy(p === 3 ? GOLD : p === 2 ? RED : CYAN);
    sigilM.uniforms.uC.value.copy(p === 3 ? GOLD : p === 2 ? RED : CYAN);
    if (swordScene) swordScene.traverse(o => { if (o.isMesh) o.material = looksOf(p); });
    courtLook();
    p3.on = p >= 3;
    panels.forEach(o => { o.m.visible = !p3.on; });
    p3.cape.visible = p3.wheel.visible = p3.on;
    p3.outer.forEach(o => { o.m.visible = p3.on; }); p3.inner.forEach(o => { o.m.visible = p3.on; });
    if (p3.on) p3.fresh = true;
    if (now) wingK = p >= 2 ? 1 : 0;
  }

  // ---------- the body frame for the cape and the wheel ----------
  const fr = { ls: new V(), rs: new V(), neck: new V(), chest: new V(), up: new V(), back: new V(), right: new V(), sw: 1 };
  function frame() {
    bones.LeftArm.getWorldPosition(fr.ls); bones.RightArm.getWorldPosition(fr.rs); bones.Neck.getWorldPosition(fr.neck); bones.Spine2.getWorldPosition(fr.chest);
    bones.Spine1.getWorldPosition(v1);
    fr.right.copy(fr.rs).sub(fr.ls); fr.sw = fr.right.length(); fr.right.normalize();
    fr.up.copy(fr.neck).sub(v1).normalize();
    fr.back.crossVectors(fr.right, fr.up).normalize();
    return fr;
  }
  // ---------- the cape (verlet cloth pinned across the shoulders, kept off the body and legs) ----------
  const va = new V(), vb = new V(), vc = new V(), seg = new V();
  function pins(f) {
    const out = [];
    for (let x = 0; x < p3.NX; x++) { const u = x / (p3.NX - 1) - 0.5; out.push(f.ls.clone().lerp(f.rs, 0.5).addScaledVector(f.right, u * f.sw * 1.25).addScaledVector(f.back, H * (0.1 + 0.03 * (1 - 4 * u * u))).addScaledVector(f.up, H * 0.01)); }
    return out;
  }
  function colliders() {
    const c = [], cap = (a, b, r) => c.push([bones[a].getWorldPosition(new V()), bones[b].getWorldPosition(new V()), r * H]);
    cap('Hips', 'Spine2', 0.085); cap('LeftUpLeg', 'LeftLeg', 0.075); cap('RightUpLeg', 'RightLeg', 0.075); cap('LeftLeg', 'LeftFoot', 0.06); cap('RightLeg', 'RightFoot', 0.06);
    return c;
  }
  function resetCloth(f) {
    const P = pins(f), { NX, NY, id, pos, prev, cons, restH } = p3;
    p3.restW = P[0].distanceTo(P[NX - 1]) / (NX - 1);
    const fold = p3.bunch ? 0.06 : 1;   // the cutscene's burst starts bunched at the shoulders and the cloth throws itself open
    for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) { const p = P[x].clone().addScaledVector(f.back, y * restH * (p3.bunch ? 0.05 : 0.25)).addScaledVector(f.up, -y * restH * 0.95 * fold); p.toArray(pos, id(x, y) * 3); p.toArray(prev, id(x, y) * 3); }
    p3.bunch = false;
    cons.length = 0;
    for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) {
      if (x < NX - 1) cons.push([id(x, y), id(x + 1, y), p3.restW]);
      if (y < NY - 1) cons.push([id(x, y), id(x, y + 1), restH]);
      if (x < NX - 1 && y < NY - 1) { const d = Math.hypot(p3.restW, restH); cons.push([id(x, y), id(x + 1, y + 1), d], [id(x + 1, y), id(x, y + 1), d]); }
      if (y < NY - 2) cons.push([id(x, y), id(x, y + 2), restH * 2]);
    }
    p3.lastPins = null;
  }
  // (Gid, 2 Dec: "the cape is weird") the cloth keeps behind him: a steady pull back along the ground (his back flattened, so a
  // forward lean doesn't blow it upward), and a plane through his hips it may not pass to the front of
  const hipsP = new V(), backH = new V();
  function stepCloth(dt, t, P, cols, back, gust) {
    const { NX, N, id, pos, prev, cons } = p3;
    backH.copy(back).setY(0); if (backH.lengthSq() < 1e-4) backH.set(0, 0, -1); backH.normalize();
    bones.Hips.getWorldPosition(hipsP);
    back = backH;
    const g = -2.4 * H * dt * dt, wind = H * (0.9 + 3.2 * gust) * dt * dt, lift = H * 1.6 * gust * dt * dt;
    for (let i = NX; i < N; i++) { const k = i * 3, y = Math.floor(i / NX);
      const w = wind * (0.6 + 0.4 * Math.sin(t * 2.3 + y * 0.5 + (i % NX) * 0.7)) * (y / p3.NY);
      let vx = (pos[k] - prev[k]) * 0.985, vy = (pos[k + 1] - prev[k + 1]) * 0.985, vz = (pos[k + 2] - prev[k + 2]) * 0.985;
      const sp = Math.hypot(vx, vy, vz), cap = H * (2.2 + 4 * gust) * dt; if (sp > cap) { vx *= cap / sp; vy *= cap / sp; vz *= cap / sp; }
      prev[k] = pos[k]; prev[k + 1] = pos[k + 1]; prev[k + 2] = pos[k + 2];
      pos[k] += vx + back.x * w; pos[k + 1] += vy + g + lift * (y / p3.NY); pos[k + 2] += vz + back.z * w; }
    for (let x = 0; x < NX; x++) { P[x].toArray(pos, id(x, 0) * 3); P[x].toArray(prev, id(x, 0) * 3); }
    for (let it = 0; it < 8; it++) {
      for (const [i, j, d] of cons) { va.fromArray(pos, i * 3); vb.fromArray(pos, j * 3); seg.subVectors(vb, va); const L = seg.length() || 1e-6, diff = (L - d) / L;
        const wi = i < NX ? 0 : 0.5, wj = j < NX ? 0 : 0.5, s = wi + wj; if (!s) continue;
        va.addScaledVector(seg, diff * wi / s); vb.addScaledVector(seg, -diff * wj / s); va.toArray(pos, i * 3); vb.toArray(pos, j * 3); }
      for (let i = NX; i < N; i++) { va.fromArray(pos, i * 3);
        for (const [a, b, r] of cols) { seg.subVectors(b, a); const tt = clamp(vc.subVectors(va, a).dot(seg) / seg.lengthSq(), 0, 1); vc.copy(a).addScaledVector(seg, tt);
          const d = va.distanceTo(vc); if (d < r) va.sub(vc).multiplyScalar(r / (d || 1e-6)).add(vc); }
        // never in front of his hips: the cloth is pushed back behind a plane through them
        const ahead = (va.x - hipsP.x) * backH.x + (va.z - hipsP.z) * backH.z, row = Math.floor(i / NX), need = H * 0.06 * Math.min(1, row / 4);
        if (ahead < need) { va.x += backH.x * (need - ahead); va.z += backH.z * (need - ahead); }
        if (va.y < 0.02) va.y = 0.02; va.toArray(pos, i * 3); }
    }
  }
  function capeFrame(t, dt, f) {
    if (p3.fresh) { resetCloth(f); const P = pins(f), cols = colliders(); for (let i = 0; i < 40; i++) stepCloth(1 / 96, t, P, cols, f.back, 0); p3.fresh = false; }
    if (dt > 0) {
      const P = pins(f), cols = colliders(), n = Math.max(1, Math.round(dt * 96));
      // a pose that moved the shoulders a long way in one frame carries the cloth with it (no fling)
      if (p3.lastPins) { const d = new V(); for (let x = 0; x < p3.NX; x++) d.add(P[x]).sub(p3.lastPins[x]); d.multiplyScalar(1 / p3.NX);
        if (d.length() > H * 0.03) for (let i = 0; i < p3.N; i++) for (let a = 0; a < 3; a++) { const v = d.getComponent(a); p3.pos[i * 3 + a] += v; p3.prev[i * 3 + a] += v; } }
      p3.lastPins = P.map(p => p.clone());
      for (let i = 0; i < n; i++) stepCloth(dt / n, t, P, cols, f.back, p3.gust);
    }
    const a = p3.capeGeo.attributes.position; a.array.set(p3.pos); a.needsUpdate = true; p3.capeGeo.computeVertexNormals();
  }

  // ---------- attacks ----------
  let atk = null;          // { kind, t0, ms, resolved, how, t1 }
  let charge = null, volley = null, clash = null, knockUntil = 0, knock = null, roarT = -9, flinchAt = -9;
  const artAim = out => ctx.artAim(out);
  function startAtk(kind, ms, t, d) {
    atk = { kind, t0: t, ms: ms / 1000, t1: 0, how: null }; foot.clip = null; foot.lx = foot.lz = 0;
    if (kind === 'panels') lunge = { t0: t, len: 0.6, dist: -H * 0.12 };   // he backs off as the panels lift
    // the slash: the Meshy overhead, or (2 in 5) the sword-and-shield cut with the panels locked on his arm as a shield
    if (kind === 'slash' && mx('MxShSlash') && (Math.random() < 0.4 || (typeof window !== 'undefined' && window.__svShield))) {   // window.__svShield: always, for stills
      atk.sh = true; shieldUp(t, atk.ms + 1.6);
      set('MxShSlash', tt => tt - t < 0.45 ? 0.36 * ease((tt - t) / 0.45) : 0.36 + 0.04 * k01(tt, t + 0.45, t + atk.ms), t); sfx('svSwing');
    } else if (kind === 'slash') { once('Attack', 0, 0.8, 0.55, t); set('Attack', tt => tt - t < 0.55 ? 0.8 * ease((tt - t) / 0.55) : 0.8 + 0.08 * k01(tt, t + 0.55, t + atk.ms), t); sfx('svSwing'); }
    // the sweep: the blade drawn back (MxSweep 0 to 0.42 s), held while the block word is typed, then swung through on the block or the hit
    if (kind === 'sweep') { if (mx('MxSweep')) set('MxSweep', tt => tt - t < 0.5 ? 0.42 * ease((tt - t) / 0.5) : 0.42 + 0.06 * k01(tt, t + 0.5, t + atk.ms), t); else set('Skill_03', tt => tt - t < 0.5 ? 0.75 * ease((tt - t) / 0.5) : 0.75 + 0.05 * k01(tt, t + 0.5, t + atk.ms), t); sfx('svSwing'); }
    if (kind === 'panels') {
      // the arm goes up as the panels lift off his back (MxCast to 1.2 s, the hand high), and stays up while they close in
      if (mx('MxCast')) set('MxCast', tt => tt - t < 0.6 ? 1.2 * ease((tt - t) / 0.6) : 1.2 + 0.1 * k01(tt, t + 0.6, t + ms / 1000), t); else set('Skill_01', tt => 0.4 * ease((tt - t) / 0.4), t);
      // three panels (or wheel segments) fly out to the bot and stand round it as a firewall, closing in until the block
      // or the hit (Gid, 3 Dec 2026: the panels that hung in front of him "feel inconsequential. find a better place or use
      // for them"): blocked, the bot's shield bursts them apart; not blocked, they slam shut on it
      const a0 = Math.random() * Math.PI * 2;
      atk.fly = pickPanels(3).map((o, i) => { const j = launch(o, t + 0.1 * i, 'cage'); j.k = i; j.a0 = a0; j.win = ms / 1000; return j; });
    }
    if (d && d.fx === 'slice') want('dodge');
  }
  function resolve(how, t) {
    if (!atk || atk.t1) return;
    atk.t1 = t; atk.how = how;
    const blocked = how === 'block';
    if (atk.kind === 'slash' && atk.sh && track.name === 'MxShSlash') { const c = acts.MxShSlash.time; set('MxShSlash', tt => c + (0.8 - c) * easeIn(Math.min(1, (tt - t) / 0.28)) + (tt - t > 0.28 ? 0.48 * k01(tt, t + 0.28, t + 1.0) : 0), t, 0.05); if (shield) shield.end = Math.min(shield.end, t + 0.9); }
    else if (atk.kind === 'slash') { const c = acts.Attack.time; set('Attack', tt => c + (1.6 - c) * easeIn((tt - t) / 0.28) + (tt - t > 0.28 ? (2.8 - 1.6) * k01(tt, t + 0.28, t + 1.4) : 0), t, 0.05); }
    if (atk.kind === 'sweep') {
      // through the swing (0.67 to 1.0 s) fast, then the follow-through and back to guard
      if (track.name === 'MxSweep') { const c = acts.MxSweep.time; set('MxSweep', tt => tt - t < 0.32 ? c + (1.05 - c) * easeIn((tt - t) / 0.32) : 1.05 + 0.9 * easeOut(k01(tt, t + 0.32, t + 1.2)), t, 0.05); }
      else { const c = acts.Skill_03.time; set('Skill_03', tt => c + (1.63 - c) * easeOut((tt - t) / 0.45), t, 0.05); }
    }
    if (atk.kind === 'panels') {
      // the arm throws forward as the cage shuts (MxCast 1.3 to 1.9 s) and comes back down
      if (track.name === 'MxCast') { const c = acts.MxCast.time; set('MxCast', tt => tt - t < 0.4 ? c + (1.9 - c) * easeOut((tt - t) / 0.4) : 1.9 + 0.9 * ease(k01(tt, t + 0.4, t + 1.2)), t, 0.05); }
      else set('Skill_01', tt => 0.4 + 0.67 * ease((tt - t) / 0.5), t, 0.05);
      (atk.fly || []).forEach(j => fire(j, t, !blocked));
    }
    // the cut lands: on the barrier (blocked) or on the bot
    if (atk.kind === 'slash' || atk.kind === 'sweep') {
      lunge = { t0: t, len: 0.34, dist: H * (atk.kind === 'slash' && !atk.sh ? 0.08 : 0.15) };   // the Meshy overhead carries his hips in already   // he drives into the cut
      courtWave(t + 0.2, atk.kind === 'sweep');
      const at = t + (atk.kind === 'slash' ? 0.26 : 0.3);
      later(at, () => {
        if (blocked) { ctx.shieldAt(v1); K.fx.burst(v1, 36, '#ffffff', { speed: 12, g: 6, life: 0.4, size: 0.26 }); K.fx.burst(v1, 24, looksHex(), { speed: 9, g: 5, life: 0.5, size: 0.3 }); K.fx.shock(v1, C(looksHex()), 0.4, 3, 0.35, { flat: false, face: ctx.camPos, w: 0.18 }); sfx('svClang', 1.0); }
        else if (how === 'blockFail') { artAim(v1); K.fx.burst(v1, 44, looksHex(), { speed: 13, g: 8, life: 0.55, size: 0.32 }); ctx.juice.shake(0.5); sfx('svHit'); }
        // a slash wave runs over the floor from his blade toward the bot
        bladeAt(0.9, v2); v2.y = 0.15; K.fx.shock(v2, C(looksHex()), 0.6, 9, 0.45);
      });
    }
    thenIdle(t, atk.kind === 'slash' ? 1.4 : 1.0);
    atk = null;
  }
  const looksHex = () => (look === 3 ? '#ffc15a' : look === 2 ? '#ff3a4a' : '#3dfcff');

  // panels in flight: aim (hang in front, pointed at the bot), fire (into the bot, or past it into the floor), home
  const flying = [];
  function pickPanels(n) {
    const pool = p3.on ? p3.outer : panels;
    const free = pool.filter(o => !o.fly && !o.sh);
    const out = [];
    for (let i = 0; i < n && free.length; i++) out.push(free.splice(Math.floor(Math.random() * free.length), 1)[0]);
    return out;
  }
  // ---------- the panel shield ----------
  // (Gid, 3 Dec 2026: "our sword is one handed but it works 2 handed when gripped. so to balance the one handed with
  // shield. lets make the panels into shields during those actions"): for the sword-and-shield moves (MxBlock, MxShSlash)
  // three panels (wheel segments in phase 3) fly off his back and lock edge to edge on his left forearm as a shield,
  // curved a little, facing out; when the move is done they spread apart and go back to their places
  let shield = null;   // { t0, end, outT, set }
  const shP = new V(), shUp = new V(), shN = new V(), shR = new V(), shM = new THREE.Matrix4(), shQ = new Q(), shO = new V(), shQ2 = new Q(), shQ3 = new Q();
  function shieldUp(t, hold) {
    if (shield && !shield.outT) { shield.end = Math.max(shield.end, t + hold); return; }
    if (shield) for (const o of shield.set) o.sh = false;
    const set = pickPanels(3);
    if (set.length < 3) { for (const o of set) o.sh = false; shield = null; return; }
    for (const o of set) o.sh = true;
    shield = { t0: t, end: t + hold, outT: 0, set };
    sfx('svPanel');
  }
  function shieldDown(t, now) {
    if (!shield) return;
    if (now) { for (const o of shield.set) o.sh = false; shield = null; return; }
    if (!shield.outT) shield.outT = t;
  }
  // where the shield sits this frame: on the left forearm, facing out from his chest; and how far in it is (0 to 1)
  function shieldFrame(t, f) {
    if (!shield) return 0;
    if (!shield.outT && t >= shield.end) shield.outT = t;
    const kin = ease((t - shield.t0) / 0.3), kout = shield.outT ? 1 - ease((t - shield.outT) / 0.45) : 1;
    if (shield.outT && t - shield.outT >= 0.45) { shieldDown(t, true); return 0; }
    const el = bones.LeftForeArm.getWorldPosition(v1), hd = bones.LeftHand.getWorldPosition(v2);
    shUp.copy(hd).sub(el).normalize();
    shN.copy(f.back).negate(); shN.addScaledVector(shUp, -shN.dot(shUp)).normalize();
    shR.crossVectors(shUp, shN).normalize();
    shM.makeBasis(shR, shUp, shN); shQ.setFromRotationMatrix(shM);
    shP.copy(el).lerp(hd, 0.6).addScaledVector(shN, H * 0.06);
    return Math.min(kin, kout);
  }
  // one piece of the shield: from where it would be (home) to its slot in the shield; on the way out they spread first
  function shieldPlace(o, k) {
    const i = shield.set.indexOf(o); if (i < 0 || k <= 0) return;
    // the panels at 1.5 times their size, so the three read as one shield the width of his chest
    const x = i - 1, w = (p3.on ? H * 0.1 : H * 0.083) * 1.5;
    shO.set(x * w, 0, -Math.abs(x) * H * 0.014).applyQuaternion(shQ);
    const spread = shield.outT ? (1 - k) * H * 0.18 : 0;
    const to = v3.copy(shP).add(shO).addScaledVector(shO.normalize(), spread);
    o.m.position.lerp(to, k);
    shQ2.copy(shQ).multiply(shQ3.setFromEuler(new THREE.Euler(0, -x * 0.28, p3.on ? Math.PI / 2 : 0)));
    o.m.quaternion.slerp(shQ2, k);
    o.m.scale.setScalar(1 + 0.5 * k);
  }
  function launch(o, t, stage) { sfx('svPanel'); const j = { o, t0: t, stage, from: new V().copy(o.m.position), hang: new V(), fire: 0, hit: false, done: 0, dodgeSide: Math.random() < 0.5 ? -1 : 1 }; o.fly = j; flying.push(j); return j; }
  function fire(j, t, hit) {
    if (!j || j.fire) return;
    sfx('svZap'); j.fire = t; j.hit = hit; j.from.copy(j.o.m.position); artAim(j.to = new V());
    if (j.stage === 'cage' || j.stage === 'drop') return;   // these aim at the bot as it moves (flyFrame)
    if (!hit) { j.to.x += j.dodgeSide * 4.5; j.to.y = 0.2; }
  }
  // a panel bursting apart (blocked, or after it lands): shards in his colour and white, then it flickers back to its slot
  function shatter(j, at, t, hit) {
    j.done = t; j.to.copy(at);
    K.fx.burst(at, 26, looksHex(), { speed: 10, g: 7, life: 0.55, size: 0.3 }); K.fx.burst(at, 14, '#ffffff', { speed: 7, g: 6, life: 0.4, size: 0.22 });
    if (hit) { K.fx.light(at, looksHex(), 25, 6); sfx('svHit', 0.6); } else sfx('svClang', 0.6);
  }
  function flyFrame(t, f) {
    for (let i = flying.length - 1; i >= 0; i--) {
      const j = flying[i], m = j.o.m;
      if (j.stage === 'cage' && !j.done) {
        artAim(v1);
        if (!j.fire) {
          // out to the bot, then standing round it facing in, closing over the wind-up
          const u = easeOut((t - j.t0) / 0.45), close = ease(clamp((t - j.t0 - 0.45) / Math.max(0.3, j.win - 0.55), 0, 1));
          const a = j.a0 + j.k * Math.PI * 2 / 3 + t * 0.4, r = 5.4 - 1.9 * close;
          v2.set(v1.x + Math.sin(a) * r, v1.y + 0.4 + Math.sin(t * 3 + j.k) * 0.15, v1.z + Math.cos(a) * r);
          m.position.copy(j.from).lerp(v2, u); m.scale.setScalar(1 + 0.7 * u);
          m.lookAt(v3.set(v1.x, m.position.y, v1.z));
          if (u >= 1 && Math.random() < 0.25) K.fx.burst(m.position, 1, looksHex(), { speed: 1, g: 0, life: 0.3, size: 0.18 });
          continue;
        }
        if (j.hit) {
          // slammed shut on the bot
          const u = clamp((t - j.fire) / 0.14, 0, 1);
          v2.copy(j.from).sub(v1).setY(0).normalize(); v3.copy(v1).addScaledVector(v2, 1.2).setY(v1.y + 0.4);
          m.position.copy(j.from).lerp(v3, u * u); m.lookAt(v2.copy(v1).setY(m.position.y));
          if (u >= 1) { shatter(j, m.position.clone(), t, true); if (j.k === 0) { ctx.juice.shake(0.45); sfx('svHit'); } }
          continue;
        }
        // blocked: the shield throws them back a step and they burst
        const u = clamp((t - j.fire) / 0.12, 0, 1);
        v2.copy(j.from).sub(v1).setY(0).normalize();
        m.position.copy(j.from).addScaledVector(v2, 1.4 * easeOut(u));
        if (j.k === 0 && !j.pulsed) { j.pulsed = true; K.fx.shock(v3.copy(v1), C('#bff6ff'), 0.4, 6, 0.35, { flat: false, face: ctx.camPos, w: 0.2 }); }
        if (u >= 1) shatter(j, m.position.clone(), t, false);
        continue;
      }
      if (j.stage === 'drop' && !j.done) {
        artAim(v1);
        if (!j.fire) {
          // up over the bot, edge down, turning slowly
          const u = easeOut((t - j.t0) / 0.5);
          v2.set(v1.x + Math.sin(j.k * 2.1) * 1.2, v1.y + 7 + Math.sin(t * 2.5) * 0.25, v1.z + Math.cos(j.k * 2.1) * 1.2);
          m.position.copy(j.from).lerp(v2, u); m.rotation.set(0, t * 1.6, 0); m.scale.setScalar(1 + 0.8 * u);
          continue;
        }
        // down on it: through to the bot, or stopped on top of the shield
        const u = clamp((t - j.fire) / 0.2, 0, 1), endY = j.hit ? v1.y + 0.6 : v1.y + 2.6;
        m.position.set(v1.x + (j.from.x - v1.x) * (1 - u), j.from.y + (endY - j.from.y) * u * u, v1.z + (j.from.z - v1.z) * (1 - u));
        if (u >= 1) { if (!j.hit) K.fx.shock(v3.copy(v1).setY(endY), C('#bff6ff'), 0.4, 4, 0.3); shatter(j, m.position.clone(), t, j.hit); }
        continue;
      }
      if (!j.fire) {
        // rise off the arc and hang between him and the bot, turning to point at it
        const u = easeOut((t - j.t0) / 0.45);
        artAim(v1); v2.copy(f.chest).lerp(v1, 0.32).add(v3.set((flying.indexOf(j) % 3 - 1) * 3.2, 2.5 + Math.sin(t * 3 + i) * 0.3, 0));
        m.position.copy(j.from).lerp(v2, u);
        m.lookAt(v1); m.rotateX(Math.PI / 2 * u);
        m.scale.setScalar(1 + 1.4 * u);
        continue;
      }
      const u = clamp((t - j.fire) / 0.28, 0, 1);
      if (u < 1 && !j.done) { m.position.copy(j.from).lerp(j.to, u * u); m.lookAt(j.to); m.rotateX(Math.PI / 2); m.rotateY(t * 30); m.scale.setScalar(2.4); K.fx.burst(m.position, 3, looksHex(), { speed: 2, g: 0, life: 0.3, size: 0.3 }); continue; }
      if (!j.done) {
        j.done = t;
        if (j.stage === 'cage' || j.stage === 'drop') { /* already burst */ }
        else if (j.hit) { K.fx.burst(j.to, 30, looksHex(), { speed: 11, g: 8, life: 0.5, size: 0.3 }); K.fx.light(j.to, looksHex(), 25, 6); sfx('svHit', 0.6); }
        else { K.fx.burst(j.to, 18, '#ffffff', { speed: 8, up: 2, g: 9, life: 0.45, size: 0.24, floor: 0.1 }); K.fx.shock(v1.copy(j.to).setY(0.12), C(looksHex()), 0.3, 3, 0.4); sfx('svClang', 0.5); }
      }
      // shattered: it flickers back to its slot after a beat
      const back = clamp((t - j.done - 0.5) / 0.6, 0, 1);
      m.visible = back > 0.05 || t - j.done < 0.12;
      if (back >= 1) { j.o.fly = null; flying.splice(i, 1); m.visible = true; }
      else if (back > 0) { m.scale.setScalar(ease(back)); }
      else m.scale.setScalar(0.001);
    }
  }

  // portal blades: a circle opens beside the bot, the tip pushes out, then on the word (dodged) or its end (hit) it fires;
  // blade rain's dodged blades stick in the floor until the Clash is over
  function portalOpen(t, i, rain) {
    const P = portals.find(p => !p.job && !p.mine); if (!P) return null;
    const side = i % 2 ? 1 : -1;
    sfx('svPortal'); P.job = { t0: t, fire: 0, hit: false, rain, side, cp: new V(), to: new V(), dir: new V(), lodge: false, done: 0 };
    P.c.visible = true; P.wg.visible = true;
    return P;
  }
  function portalFire(P, t, hit) { if (!P || !P.job || P.job.fire) return; sfx('svSwing', 0.7); const J = P.job; J.fire = t; J.hit = hit; artAim(J.to); if (!hit) { J.to.x += J.side * -3.8; J.to.y = 0; J.lodge = J.rain; ctx.bot.weave('roll'); } }
  function portalFrame(t, dt) {
    for (const P of portals) {
      const J = P.job;
      if (!J) continue;
      const tc = t - J.t0;
      // the circle sits up and to one side of the bot, facing it
      if (!J.fire) { artAim(v1); J.cp.copy(v1).add(v2.set(J.side * 5.5, 6.5, -3)); }
      P.c.position.copy(J.cp); artAim(v1); P.c.lookAt(J.fire ? J.to : v1);
      const fade = J.fire ? 1 - k01(t, J.fire + 0.6, J.fire + 1.1) : 1;
      P.c.material.uniforms.uK.value = ease(tc / 0.35) * fade; P.c.material.uniforms.uT.value = t; P.c.scale.setScalar(0.4 + 0.6 * easeOut(tc / 0.35));
      const dir = J.dir.copy(J.fire ? J.to : v1).sub(J.cp).normalize();
      P.gate.setFromNormalAndCoplanarPoint(dir, J.cp);
      const L = H * 0.3, dist = J.cp.distanceTo(J.fire ? J.to : v1), out0 = L * 0.38;
      const form = easeOut((tc - 0.25) / 0.5), fl = J.fire ? clamp((t - J.fire) / 0.18, 0, 1) : 0;
      const tip = form * out0 + fl * fl * (dist + L * (J.lodge ? 0.05 : 0.12) - out0);
      if (!J.lodge || fl < 1) {
        P.wg.position.copy(J.cp).addScaledVector(dir, tip - L / 2);
        P.wg.quaternion.setFromUnitVectors(v2.set(0, 1, 0), dir);
        if (!J.fire) P.wg.rotateY(form * 2.5);
        P.wg.scale.setScalar(L / 1.9);
      }
      P.wg.visible = form > 0.01;
      const flyingNow = J.fire && fl < 1;
      P.st.visible = flyingNow; if (flyingNow) { const len = Math.min(Math.max(0.01, tip - L), H * 0.4); P.st.scale.set(H * 0.5, len, H * 0.5); P.st.position.copy(J.cp).addScaledVector(dir, tip - L - len / 2); P.st.quaternion.copy(P.wg.quaternion); P.st.material.opacity = 0.7; }
      if (J.fire && fl >= 1 && !J.done) {
        J.done = t;
        if (J.hit) { K.fx.burst(J.to, 34, '#ff3a4a', { speed: 12, g: 8, life: 0.5, size: 0.3 }); K.fx.light(J.to, '#ff3a4a', 25, 6); sfx('svHit', 0.6); }
        else { K.fx.burst(J.to, 22, '#ffd27a', { speed: 9, up: 3, g: 9, life: 0.5, size: 0.26, floor: 0.1 }); K.fx.shock(v1.copy(J.to).setY(0.12), C('#ffc15a'), 0.3, 3.5, 0.4); sfx('svClang', 0.5); }
      }
      if (J.done && J.lodge && J.fire) {
        // stuck in the floor: the circle closes, the blade stays (it becomes one of the Clash's lodged blades)
        if (!J.kept) { J.kept = true; lodged.push({ wg: P.wg, at: J.to.clone(), mat: P.wg.children[0] }); P.c.visible = false; P.st.visible = false; P.gate.set(v2.set(0, 1, 0), 1e4); P.job = null; P.wg = makeBladeClone(P); }
        continue;
      }
      if (J.done && t - J.done > 1.1) { P.job = null; P.c.visible = false; P.wg.visible = false; P.st.visible = false; }
    }
  }
  // a portal whose blade stayed in the floor gets a new blade
  function makeBladeClone(P) {
    const m = swordMat(true, Math.random() < 0.5); m.clippingPlanes = [P.gate];
    const w = swordScene.clone(true); w.traverse(o => { if (o.isMesh) { o.material = m; o.frustumCulled = false; } });
    const wg = new THREE.Group(); wg.add(w); wg.visible = false; props.add(wg); return wg;
  }
  function clearLodged() { for (const L of lodged) { K.fx.burst(L.at, 14, '#ffc15a', { speed: 5, up: 2, g: 3, life: 0.5, size: 0.2 }); props.remove(L.wg); } lodged.length = 0; }

  // ---------- the Crown (phase 3; Gid, 3 Dec 2026) ----------
  // His panels become a ring of swords over his head and he throws them at Art's bot one at a time; typed in time, the
  // bot shoots each one down. js/app/sb-sovereign-crown.js draws it; the lines here feed it his sword, his head, the
  // wheel's segments and the fight's events. The swords wear his phase 3 blade (red with the gold hilt).
  // (the blade shader's look is fixed when it compiles and three.js shares one program between materials with the same
  // onBeforeCompile code, so the crown's blade gets its own cache key; without it the swords came out in the cyan look)
  let crownM = null;
  const crown = window.SovereignCrown ? SovereignCrown(THREE, K, {
    ready: () => ready && !!swordScene,
    blade: () => { if (!crownM) { crownM = swordMat(true, true); crownM.customProgramCacheKey = () => 'svCrownBlade'; } const w = swordScene.clone(true); w.traverse(o => { if (o.isMesh) { o.material = crownM; o.frustumCulled = false; } }); w.position.y = -0.135; const g = new THREE.Group(); g.add(w); return g; },
    head: out => bones.Head.getWorldPosition(out),
    aim: out => artAim(out),
    segs: p3.outer, hex: () => looksHex(), camPos: ctx.camPos, sfx,
  }) : null;
  if (crown) props.add(crown.group);
  // the camera for the whole move: side on to the line from Art's bot to him (on the game shot's side of it) and far
  // enough out that the ring over his head, the throws and the bot are all in the frame; above the bots' own cutaways
  // (priority 4), since the throws are what Art has to answer
  const crw = { b: new V(), h: new V(), f: new V(), r: new V(), m: new V() };
  const crownShot = { pri: 4, duringThreat: true, fov: 50, len: 12, omega: 2.5, pose: (c, o) => {
    ctx.bot.at(crw.b); anchor('head', crw.h);
    crw.f.set(crw.h.x - crw.b.x, 0, crw.h.z - crw.b.z); const L = crw.f.length() || 1; crw.f.divideScalar(L); crw.r.set(-crw.f.z, 0, crw.f.x);
    crw.m.copy(crw.b).lerp(crw.h, 0.5);
    o.pos.copy(crw.m).addScaledVector(crw.r, Math.max(26, 0.9 * L + 11)).addScaledVector(crw.f, -0.3 * L).setY(7);
    o.look.copy(crw.m).setY(10.2);
  } };
  function crownEvent(n, d, t) {
    if (n === 'windup' && d.kind === 'crown') {
      charge = null; backAt = 0; crown.start(t, d);   // (no earlier move's return to idle drops his raised arms mid-move)
      set('Skill_01', tt => 0.3 + 0.1 * Math.sin((tt - t) * 2), t);
      if (!camShots.svCrown) camShots.svCrown = crownShot;
      crownShot.len = (d.ms || 9000) / 1000 + 2.6; want('svCrown');
    }
    if (n === 'target' && d.attack === 'crown') crown.target(t, d);
    if (n === 'attack' && d.kind === 'crownSword') crown.end(t, d.id, d.hit);
    if (n === 'attack' && d.kind === 'crownEnd') { crown.over(t); thenIdle(t, 0.4); }
    if (n === 'stagger' || n === 'phase' || n === 'win' || n === 'countdown') crown.over(t, n === 'countdown');
  }
  // the words' times from the snapshot (a freeze or slow motion moves them): on the one line they are its pinned tags
  function crownSync(s) {
    if (!crown.live()) return;
    if (s.line && s.line.tags) for (const g of s.line.tags) if (g && g.first && g.pin) crown.due(g.id, Math.max(0, g.ms - g.el), tNow);
    for (const x of s.targets || []) if (x.attack === 'crown') crown.due(x.id, x.left, tNow);
  }

  // the specials' queues: the volley's and the rain's projectiles in launch order, matched to the rules' attack events
  let queue = [];
  function startVolley(t, d, rain) {
    volley = { t0: t, n: d.n, every: d.every / 1000, i: 0, rain };
    queue = [];
    if (rain || !mx('MxStrafeL')) set(rain ? 'Skill_01' : 'Alert', rain ? (tt => 0.3 + 0.1 * Math.sin((tt - t) * 2)) : (tt => ((tt - t) * 0.8) % 4), t);
    else { foot.next = t; foot.clip = null; }   // he walks sideways while he throws (footFrame)
    ctx.bot.orbit({ dir: Math.random() < 0.5 ? -1 : 1, secs: 0.7 + d.n * d.every / 1000, radius: 14, arc: Math.PI * 0.55, fire: false });
  }
  function volleyFrame(t) {
    const v = volley; if (!v) return;
    const due = v.t0 + 0.7 + v.i * v.every - 0.25;
    if (v.i < v.n && t >= due) {
      if (v.rain) queue.push({ P: portalOpen(t, v.i, true) });
      else { const o = pickPanels(1)[0]; const j = o ? launch(o, t, 'drop') : null; if (j) j.k = v.i; queue.push({ j }); }   // up over the bot like a blade, then down on it
      v.i++;
    }
  }
  function volleyResolve(d, t) {
    const x = queue.shift();
    if (!x) return;
    if (x.P) portalFire(x.P, t, d.hit);
    if (x.j) { fire(x.j, t, d.hit); if (!d.hit) ctx.bot.weave(Math.random() < 0.5 ? 'roll' : 'duck'); }
  }

  // ---------- the Clash ----------
  // Gid, 2 Dec 2026: "the sword was frozen in the air ... it should be the weapons clashing. the bots bundle together to
  // make a blade the same size and move in the counter direction to face the slash. if the slash works there's a cutting
  // animation for the boss and he gets knocked back. if it fails, the bots take the slash and they're knocked back and
  // recover." The rules give 2 s before the push (CLASH_IN), then up to 6 s of push:
  //   0 to 1.1 s   he leaps in with the sword going up; bots stream in from round the arena and out of Art's bot and lock
  //                together hilt first into a blade as long as his, held low and back in front of Art's bot
  //   1.1 to 2 s   his overhead slash comes down as the bots' blade sweeps up from below to meet it
  //   the push     the blades grind: the contact slides with the push, his arm presses down when he's winning, sparks run
  //                off the edge, and a run of good keys kicks the bots' blade on
  //   won          the bots' blade breaks through and carries on up through him: a cut across his body, he's thrown back and
  //                goes down; the bots break formation and fly home
  //   lost         his blade goes on down through theirs: the blade bursts apart, the bots and Art's bot are knocked back onto
  //                the floor, lie there a beat, then get up and fly home
  // he lands two steps in; his slash locks mid-swing (Attack at 1.045 s, his hands high and out in front), so the
  // contact sits out in front of him at about head height of Art's bot
  // Gid, 3 Dec 2026: "fix it at this angle and then just move along with the body downward. Not rotate it at all. like it's
  // arcing down along with the body." The blade keeps one angle to his sword arm (ARM_OFF, from the raised frame he picked:
  // 32 degrees behind the line of the arm) and the arm brings it down. The slash stops where the arm points just below
  // level (Attack at 1.075 s) and the contact sits LC up his blade
  const CL = { boss: new V(0, 0, -4) }, LOCK_CT = 1.075, ARM_OFF = -0.55, LC = 4.2, BRK = 0.28;   // BRK: the breaking point before a won Clash's snap
  const NB = 30, BLEN = 6.6, GRIP = 0.9, SW_IN = 1.1, TH0 = -2.75, THL = 0.75, XB = -0.35;   // XB: the bots' blade a little to the camera's side of his
  const BHOV = (window.BotKit && BotKit.HOVER) || 2.3;
  const X1 = new V(-1, 0, 0);
  // the bots' slash (Gid, 3 Dec 2026: "from pointing anterior and left it arcs to right and medial and follow through is
  // right and posterior"): Art's bot faces him (-z), so its left is -x. The blade waits level, pointing forward and out to
  // the left, sweeps in across the middle and up to his sword, and on a win carries on round the same circle to level,
  // right and behind (-SLIDE_D0)
  const SLIDE_D0 = new V(-0.7, 0.03, -0.7).normalize();
  // a direction turned toward another along the great circle between them (so a level blade sweeping up never dips)
  function slerpDir(a, b, k, out) { const om = Math.acos(clamp(a.dot(b), -1, 1)); if (om < 1e-3) return out.copy(b); const sn = Math.sin(om); return out.copy(a).multiplyScalar(Math.sin((1 - k) * om) / sn).addScaledVector(b, Math.sin(k * om) / sn); }   // the blade's flat faces the Clash shot's camera, on the -x side
  const dirOf = (th, out) => out.set(0, Math.sin(th), -Math.cos(th));
  // the contact point for a push (pos > 0: the bots are winning, it moves his way) and where Art's bot holds the hilt
  const lockTh = pos => THL - Math.max(0, -pos) * 0.35 + Math.max(0, pos) * 0.15;
  // where Art's bot holds the hilt for a contact point: its blade comes up through the contact at lockTh
  const bv = new V();
  function botAt(pos, out, from) { out.copy(from || (clash && clash.contact) || bv.set(0.8, 7, 9.6)); dirOf(lockTh(pos), bv); return out.addScaledVector(bv, -(GRIP + 4.4)).setX(out.x + XB); }
  // the angle of his sword arm, shoulder to hand, in the plane his slash runs in (0 straight up, positive toward him)
  const av = new V(), ah = new V();
  function armAngle() { bones.RightArm.getWorldPosition(av); bones.RightHand.getWorldPosition(ah); return Math.atan2(ah.z - av.z, ah.y - av.y); }
  // his sword arm's angle through the slash, clip time against angle (Gid, 3 Dec 2026: "be sure where they would freeze
  // that's when the 2 blades meet"): the clip drops his arm almost all at once in its last 0.05 s, so the slash is played
  // by angle, not by clip time, and the bots' blade follows the same curve; both reach the contact on the same frame
  function armTable() {
    if (!ready || !acts.Attack || !bones.RightArm) return null;
    const keep = group.position.clone(), tab = [], ry = boss.rotation.y; boss.rotation.y = 0;
    group.position.copy(CL.boss);
    for (const n in acts) acts[n].setEffectiveWeight(0);
    acts.Attack.setEffectiveWeight(1);
    for (let ct = 0.92; ct <= LOCK_CT + 1e-6; ct += 0.0025) { acts.Attack.time = ct; mixer.update(0); boss.updateMatrixWorld(true); tab.push([ct, armAngle()]); }
    group.position.copy(keep); boss.updateMatrixWorld(true);
    for (let i = 1; i < tab.length; i++) tab[i][1] = Math.max(tab[i][1], tab[i - 1][1]);   // keep it rising, so it can be read backwards
    boss.rotation.y = ry; boss.updateMatrixWorld(true);
    return tab;
  }
  function ctForAngle(tab, a) {
    if (!tab || !tab.length) return LOCK_CT;
    if (a <= tab[0][1]) return tab[0][0];
    for (let i = 1; i < tab.length; i++) if (a <= tab[i][1]) { const [c0, a0] = tab[i - 1], [c1, a1] = tab[i]; return c0 + (c1 - c0) * (a1 > a0 ? (a - a0) / (a1 - a0) : 1); }
    return tab[tab.length - 1][0];
  }
  const swingK = u => Math.pow(clamp(u, 0, 1), 2.6);   // the slash's speed curve, his and the bots' alike: slow off the top, fast into the hit (Gid, 3 Dec 2026)
  // where the blades will meet: his pose at the lock, worked out before the leap so the bots form up in the right place
  function predictContact(out) {
    if (!ready || !acts.Attack || !bones.RightArm) return out.set(0.8, 7, 9.6);
    const keep = group.position.clone(), ry = boss.rotation.y; boss.rotation.y = 0;
    group.position.copy(CL.boss);
    for (const n in acts) acts[n].setEffectiveWeight(0);
    acts.Attack.time = LOCK_CT; acts.Attack.setEffectiveWeight(1); mixer.update(0); boss.updateMatrixWorld(true);
    const cw = clashW; clashW = 0; placeSword(); clashW = cw;
    const a = armAngle() + ARM_OFF;
    out.copy(gp).addScaledVector(bv.set(0, Math.cos(a), Math.sin(a)), LC);
    group.position.copy(keep); boss.rotation.y = ry; boss.updateMatrixWorld(true);
    return out;
  }

  // the bots' blade: 30 crowd bots on slots along a blade (local y up the blade from the hilt, x across it, z out of its
  // flat toward the side-on camera), with a light blade over them that fills from the hilt as they lock in
  const SLOTS = [];
  [-0.95, -0.5, 0.5, 0.95].forEach(x => SLOTS.push({ p: new V(x, 0.12, 0), s: 0.3 }));            // the guard
  SLOTS.push({ p: new V(0, -0.5, 0), s: 0.3 });                                                     // the pommel
  for (let r = 0; r < 12; r++) { const y = 0.7 + r * (5.4 / 11), w = 0.27 * (1 - 0.5 * y / BLEN); [-1, 1].forEach(sd => SLOTS.push({ p: new V(sd * w, y, 0), s: 0.27 * (1 - 0.35 * y / BLEN) })); }
  SLOTS.push({ p: new V(0, 6.45, 0), s: 0.2 });                                                     // the tip
  const bladeG = new THREE.Group(); props.add(bladeG);
  const bladeGeo = (() => {
    const N = 24, L = BLEN + 0.35, pos = [], uv = [], idx = [];
    for (let i = 0; i <= N; i++) { const u = i / N, y = -0.2 + u * L, hw = 0.78 * Math.pow(1 - u, 0.6) + 0.01; pos.push(-hw, y, 0, hw, y, 0); uv.push(0, u, 1, u); if (i < N) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return K.own(g);
  })();
  const bladeM = K.own(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uC: { value: C('#39ff88') }, uK: { value: 0 }, uFill: { value: 0 }, uHot: { value: 0 }, uT: { value: 0 }, uCut: { value: 2 } },
    vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 uC; uniform float uK, uFill, uHot, uT, uCut; varying vec2 vU;
      void main(){ float e = abs(vU.x * 2.0 - 1.0), edge = smoothstep(0.5, 1.0, e);
        float flow = 0.85 + 0.15 * sin(vU.y * 28.0 - uT * 9.0);
        float a = (0.32 + 1.25 * edge) * flow * (1.0 - smoothstep(uFill - 0.04, uFill, vU.y)) * (1.0 - smoothstep(uCut - 0.02, uCut + 0.02, vU.y) * step(uCut, 1.5)) * uK;
        gl_FragColor = vec4(mix(uC, vec3(1.0), edge * 0.45 + uHot * 0.35) * a, 1.0); }` }));
  const bladeE = new THREE.Mesh(bladeGeo, bladeM); bladeE.frustumCulled = false; bladeE.renderOrder = 7; bladeE.visible = false; bladeG.add(bladeE);
  // a swing's trail: the last 28 spots of the tip and a point halfway down, fading out
  function makeTrail(col) {
    const N = 28, pos = new Float32Array(N * 6), al = new Float32Array(N * 2), idx = [];
    for (let i = 0; i < N - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const g = K.own(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('a', new THREE.BufferAttribute(al, 1)); g.setIndex(idx);
    const m = K.own(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uC: { value: col } },
      vertexShader: 'attribute float a; varying float vA; void main(){ vA = a; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 uC; varying float vA; void main(){ gl_FragColor = vec4(mix(uC, vec3(1.0), vA * 0.5) * vA * 0.9, 1.0); }' }));
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 7; mesh.visible = false; props.add(mesh);
    const S = [];
    return {
      push(a, b, t) { S.unshift({ a: a.clone(), b: b.clone(), t }); if (S.length > N) S.pop(); },
      frame(t, life) {
        let any = false;
        for (let i = 0; i < N; i++) {
          const s = S[Math.min(i, S.length - 1)], k = s && S.length > 1 ? clamp(1 - (t - s.t) / life, 0, 1) * (1 - i / (N - 1)) : 0;
          if (s) { pos.set([s.a.x, s.a.y, s.a.z, s.b.x, s.b.y, s.b.z], i * 6); }
          al[i * 2] = k; al[i * 2 + 1] = k * 0.1; if (k > 0.01) any = true;
        }
        g.attributes.position.needsUpdate = true; g.attributes.a.needsUpdate = true; mesh.visible = any;
      },
      clear() { S.length = 0; mesh.visible = false; },
    };
  }
  const trail = makeTrail(C('#39ff88'));
  swTrail = makeTrail(C('#bfefff'));
  // the cut across him when the bots' blade goes through: a thin line of light on his body, carried with him as he flies back
  const cutM = K.own(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uK: { value: 0 }, uC: { value: C('#39ff88') } },
    vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uK; uniform vec3 uC; varying vec2 vU;
      void main(){ float d = (vU.y - 0.5) * 2.0, core = exp(-d * d * 30.0), glow = exp(-d * d * 4.0) * 0.35;
        float ends = smoothstep(0.0, 0.2, vU.x) * smoothstep(1.0, 0.8, vU.x);
        gl_FragColor = vec4(mix(uC, vec3(1.0), core) * (core + glow) * ends * uK, 1.0); }` }));
  const cut = new THREE.Mesh(K.own(new THREE.PlaneGeometry(1, 1)), cutM); cut.frustumCulled = false; cut.renderOrder = 30; cut.visible = false; props.add(cut);
  let cutAt = -9;
  // the won Clash's slash (Gid, 3 Dec 2026: "why are they tackling the boss? shouldn't it be their slash goes through"): the
  // bots' sweep throws a crescent of light that flies through him; the cut and the knockback land as it passes
  const waveM = K.own(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uK: { value: 0 }, uC: { value: C('#39ff88') } },
    vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uK; uniform vec3 uC; varying vec2 vU;
      void main(){ float r = vU.y, core = exp(-pow((r - 0.62) * 7.0, 2.0)), glow = exp(-pow((r - 0.55) * 2.6, 2.0)) * 0.4;
        float ends = smoothstep(0.0, 0.25, vU.x) * smoothstep(1.0, 0.75, vU.x);
        gl_FragColor = vec4(mix(uC, vec3(1.0), core * 0.8) * (core + glow) * ends * uK, 1.0); }` }));
  // a ring segment, its uv.x along the arc and uv.y across it; it opens toward Art's side and bulges toward him (-z)
  const waveGeo = (() => {
    const N = 32, pos = [], uv = [], idx = [], r0 = 2.6, r1 = 4.6, a0 = Math.PI - 1.0, a1 = Math.PI + 1.0;
    for (let i = 0; i <= N; i++) { const a = a0 + (a1 - a0) * i / N, cz = Math.cos(a), cy = Math.sin(a); pos.push(0, cy * r0, cz * r0, 0, cy * r1, cz * r1); uv.push(i / N, 0, i / N, 1); if (i < N) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return K.own(g);
  })();
  const wave = new THREE.Mesh(waveGeo, waveM); wave.frustumCulled = false; wave.renderOrder = 8; wave.visible = false; props.add(wave);
  const cutOff = new V();   // where the cut sits from his chest, so it goes back with him

  let swarm = null;   // { m, bots, mode: 'in' | 'lock' | 'won' | 'lost' | 'home', t0 }, kept on past the Clash while the bots go home
  function swarmMake() {
    if (swarm) return swarm;
    if (!window.BotKit || !BotKit.crowd) return null;
    const cr = BotKit.crowd(THREE, NB);
    cr.meshes.forEach(m => { m.count = NB; m.visible = false; m.renderOrder = 5; props.add(m); });
    swarm = { cr, bots: SLOTS.map((s, i) => ({ i, s, p: new V(), from: new V(), v: new V(), q: new Q(), spin: new V(), sc: 0, art: i % 5 === 2 })), mode: null, t0: 0 };
    return swarm;
  }
  const m4 = new THREE.Matrix4(), sv = new V(), up1 = new V(0, 1, 0);
  function botMatrix(b) {
    // the crowd bot's mesh sits HOVER above its origin: put its middle on b.p
    sv.copy(up1).applyQuaternion(b.q).multiplyScalar(-BHOV * b.s.s * b.sc);
    m4.compose(v4.copy(b.p).add(sv), b.q, v3.setScalar(Math.max(1e-4, b.s.s * b.sc)));
    swarm.cr.meshes.forEach(m => m.setMatrixAt(b.i, m4));
  }
  // the blade's frame: hilt at hp, pointing along d, its flat facing the side-on camera
  const bfx = new V(), bfy = new V(), bfz = new V();
  function bladeFrame(hp, d) {
    bladeG.position.copy(hp);
    bfy.copy(d); bfx.crossVectors(bfy, X1).normalize(); bfz.crossVectors(bfx, bfy);
    bladeG.quaternion.setFromRotationMatrix(mtx.makeBasis(bfx, bfy, bfz));
    bladeG.updateMatrixWorld(true);
  }
  const slotWorld = (b, out) => bladeG.localToWorld(out.copy(b.s.p));
  function swarmStart(t) {
    const S = swarmMake(); if (!S) return;
    const col = C(ctx.pal && ctx.pal.a ? '#' + ctx.pal.a.getHexString() : '#39ff88');
    bladeM.uniforms.uC.value.copy(col); trail.clear();
    const glow = col.clone().multiplyScalar(2.2);
    S.bots.forEach(b => S.cr.meshes[2].setColorAt(b.i, glow));
    S.cr.meshes.forEach(m => { m.visible = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; });
    S.mode = 'in'; S.t0 = t;
    ctx.bot.at(v1);
    // hilt first: the guard, then up the blade, so the blade grows toward the tip
    S.bots.forEach(b => {
      if (b.art) b.from.copy(v1);
      else b.from.set(rnd(-9, 5), rnd(3, 16), rnd(-4, 16));
      b.p.copy(b.from); b.q.identity(); b.sc = 0;
      const rank = (b.s.p.y + 0.6) / (BLEN + 0.6);
      b.ta = 0.35 + 0.65 * rank + rnd(-0.04, 0.04); b.fl = rnd(0.32, 0.45); b.in = false;
      b.bend = new V(rnd(-2, 2), rnd(1, 3.5), rnd(-2.5, 2.5));
    });
    bladeM.uniforms.uK.value = 1; bladeM.uniforms.uFill.value = 0; bladeM.uniforms.uCut.value = 2; bladeM.uniforms.uHot.value = 0; bladeE.visible = true;
  }
  function swarmHome(t, from) {
    if (!swarm) return;
    swarm.mode = 'home'; swarm.t0 = t;
    ctx.bot.at(v1);
    swarm.bots.forEach(b => { b.from.copy(b.p); b.home = b.art ? v1.clone() : new V(rnd(-14, 8), rnd(14, 22), rnd(-14, 10)); b.ta = rnd(0, 0.35) + (from === 'floor' ? (b.s.p.y / BLEN) * 0.4 : 0); b.fl = rnd(0.6, 0.85); b.q0 = b.q.clone(); });
  }
  function swarmFrame(t, dt) {
    const S = swarm; if (!S || !S.mode) return;
    const e = t - S.t0, c = clash;
    const fill = { y: -1 };
    for (const b of S.bots) {
      if (S.mode === 'in' || S.mode === 'lock') {
        slotWorld(b, v2);
        // a bot in the blade strains: it shakes a little, more while the push is close
        if (b.in) { const st = c && c.contact && !c.end ? 0.03 + 0.06 * (1 - Math.abs(c.pos)) : 0.015; b.p.copy(v2).add(v3.set(Math.sin(t * 19 + b.i * 2.1), Math.sin(t * 23 + b.i * 1.3), Math.sin(t * 17 + b.i)).multiplyScalar(st)); b.q.copy(bladeG.quaternion); b.sc = 1; fill.y = Math.max(fill.y, b.s.p.y); }
        else {
          const u = (e - (b.ta - b.fl)) / b.fl;
          if (u <= 0) { b.sc = 0; }
          else if (u >= 1) { b.in = true; b.p.copy(v2); b.sc = 1; b.q.copy(bladeG.quaternion); K.fx.burst(v2, 3, bladeM.uniforms.uC.value, { speed: 3, g: 0, life: 0.25, size: 0.18 }); }
          else {
            const k = ease(u);
            v3.copy(b.from).lerp(v2, 0.5).add(b.bend);
            b.p.copy(b.from).multiplyScalar((1 - k) * (1 - k)).addScaledVector(v3, 2 * k * (1 - k)).addScaledVector(v2, k * k);
            b.sc = b.art ? ease(u * 3) : Math.min(1, u * 4);
            b.q.slerp(bladeG.quaternion, Math.min(1, dt * 8));
          }
        }
      } else if (S.mode === 'lost') {
        // thrown off the blade: tumbling under gravity, bouncing on the floor, then lying there until they go home
        const r = b.s.s;
        b.v.y -= 22 * dt; b.p.addScaledVector(b.v, dt);
        if (b.p.y < r) { b.p.y = r; b.v.y *= -0.32; b.v.x *= 0.6; b.v.z *= 0.6; b.spin.multiplyScalar(0.55); }
        b.v.multiplyScalar(Math.max(0, 1 - 0.6 * dt));
        q1.setFromAxisAngle(v3.copy(b.spin).normalize(), b.spin.length() * dt); if (b.spin.lengthSq() > 1e-6) b.q.premultiply(q1);
      } else if (S.mode === 'won') {
        // still in the blade, held up high after the cut
        slotWorld(b, b.p); b.q.copy(bladeG.quaternion);
      } else if (S.mode === 'home') {
        const u = (e - b.ta) / b.fl;
        if (u > 0) {
          const k = easeIn(u);
          v3.copy(b.from).lerp(b.home, 0.5); v3.y += 3;
          b.p.copy(b.from).multiplyScalar((1 - k) * (1 - k)).addScaledVector(v3, 2 * k * (1 - k)).addScaledVector(b.home, k * k);
          b.q.slerp(q1.identity(), Math.min(1, dt * 5));
          b.sc = 1 - ease((u - 0.55) / 0.45);
        }
      }
      botMatrix(b);
    }
    S.cr.meshes.forEach(m => { m.instanceMatrix.needsUpdate = true; });
    if (S.mode === 'in' || S.mode === 'lock') bladeM.uniforms.uFill.value = fill.y < -0.9 ? 0 : clamp((fill.y + 0.6) / (BLEN + 0.2), 0, 1) + (fill.y > 6 ? 0.1 : 0);
    if (S.mode === 'home') bladeM.uniforms.uK.value = Math.max(0, bladeM.uniforms.uK.value - dt * 3);
    bladeM.uniforms.uT.value = t; bladeM.uniforms.uHot.value = Math.max(0, bladeM.uniforms.uHot.value - dt * 2.5);
    bladeE.visible = bladeM.uniforms.uK.value > 0.01;
    if (S.mode === 'home' && e > 1.6) { S.mode = null; S.cr.meshes.forEach(m => { m.visible = false; }); bladeE.visible = false; }
  }
  function swarmOff() { if (swarm) { swarm.mode = null; swarm.cr.meshes.forEach(m => { m.visible = false; }); } bladeE.visible = false; trail.clear(); cut.visible = false; wave.visible = false; }

  let clashW = 0;   // how far his blade is turned onto the contact point
  function startClash(t, d) {
    clash = { t0: t, inMs: d.ms / 1000, len: d.len / 1000, pos: d.lead || 0, end: 0, won: null, from: group.position.clone(), contact: predictContact(new V()), kick: 0, lastPos: d.lead || 0, botFrom: ctx.bot.at(new V()) };
    clash.pred = clash.contact.clone();
    clash.armTab = armTable();
    set('Attack', tt => 0.3 + 0.62 * ease((tt - t) / SW_IN), t, 0.4);
    swarmStart(t);
    sfx('svLeap'); want('svClash');
  }
  function clashFrame(t, dt) {
    const c = clash; if (!c) return;
    if (c.stage === 2 && !c.end) return clash2Frame(t, dt);
    const e = t - c.t0, inK = ease(e / c.inMs);
    if (!c.end) {
      // he closes the gap in a leap; in the push he gives ground when the bots win and comes on when they lose
      v1.copy(c.from).lerp(CL.boss, ease(e / SW_IN)); v1.y += Math.sin(Math.PI * clamp(e / SW_IN, 0, 1)) * 2.2;
      if (e > c.inMs) v1.z -= c.pos * 1.4;
      // the blades' rebound on impact (0.3 s) and his shoves in the push, so the lock is never still (motion check, 3 Dec 2026:
      // the push moved his sword 2.4 units a second for up to 6 s)
      const rb = c.hitT ? Math.sin(Math.PI * clamp((t - c.hitT) / 0.3, 0, 1)) * Math.exp(-3 * clamp((t - c.hitT) / 0.3, 0, 1)) : 0;
      if (e > c.inMs + 0.4 && t >= (c.surgeAt || 0)) {
        c.surgeAt = t + rnd(0.8, 1.3); c.surgeT = t; c.surgeBoss = c.pos < 0.15 || Math.random() < 0.5;
        if (c.surgeBoss) { K.fx.burst(c.contact, 14, '#ffffff', { speed: 11, g: 8, life: 0.4, size: 0.22 }); ctx.juice.shake(0.15); }
      }
      const sg = c.surgeT ? Math.sin(Math.PI * clamp((t - c.surgeT) / 0.45, 0, 1)) : 0;
      c.rb = rb; c.sg = c.surgeBoss ? sg : -sg * 0.6;
      if (e > c.inMs) { v1.z += -rb * 0.3 + c.sg * 0.35; v1.x += Math.sin(t * 1.3) * 0.12; v1.y += Math.sin(t * 2.6) * 0.05; }
      group.position.copy(v1);
      // a run of good keys kicks the bots' blade on
      const dp = c.pos - c.lastPos; c.lastPos = c.pos;
      if (dp > 0.004) { c.kick = Math.min(1, c.kick + dp * 8); bladeM.uniforms.uHot.value = Math.min(1, bladeM.uniforms.uHot.value + dp * 6); }
      c.kick = Math.max(0, c.kick - dt * 3);
      const pos = e > c.inMs ? c.pos : (c.pos || 0);
      // where the blades meet: worked out ahead until they lock, then wherever his blade is (it moves with his arm in the push)
      if (e < c.inMs || !c.live) c.contact.copy(c.pred); else c.contact.lerp(c.live, Math.min(1, dt * 14));
      // the bots' blade (Gid, 3 Dec 2026: "it's sweeping under the floor ... make it level with the body parallel with the floor
      // then it slashes upward from the side ... like a slide slash moving to meet the enemy sword with its body"): Art's bot
      // waits low and flat at the back with the blade held level out to its side while the bots form it, then slides in
      // along the floor and slashes up from the side into his sword; the blade never points below level on the way
      const L = botAt(pos, v2);
      const W = bv.set(L.x, 4.2, Math.min(L.z + 4.5, 17.8));   // low, but clear of the Clash bar over the typing box
      let pitch;
      if (e < SW_IN) { v4.copy(W); pitch = 1.3 * ease(e / 0.6); v3.copy(SLIDE_D0); }
      else if (e < c.inMs) {
        const u2 = (e - SW_IN) / (c.inMs - SW_IN), kp = ease(u2), kb = swingK(u2);
        v4.copy(W).lerp(L, kp); v4.y += Math.sin(Math.PI * kp) * -0.4;
        pitch = 1.3 + (0.25 - 1.3) * ease((u2 - 0.35) / 0.65);
        slerpDir(SLIDE_D0, v1.copy(c.contact).sub(v4).normalize(), kb, v3);
      } else {
        // locked: the rebound and the shoves move the bot, and its blade stays through the contact point
        v4.copy(L).add(v1.set(0, -(c.rb || 0) * 0.35 + (c.sg || 0) * -0.25, (c.rb || 0) * 0.6 - c.kick * 0.4 + (c.sg || 0) * 0.35));
        pitch = 0.25 + (c.rb || 0) * 0.3;
        v3.copy(c.contact).sub(v4).normalize();
        (c.lockDir = c.lockDir || new V()).copy(v3);
      }
      if (e < 0.7) v4.lerp(c.botFrom, 1 - ease(e / 0.7));
      v2.copy(v4);
      const hilt = v1.copy(v2).addScaledVector(v3, GRIP);
      bladeFrame(hilt, v3);
      (c.botNow = c.botNow || new V()).copy(v2);
      if (e >= SW_IN && e < c.inMs + 0.05) { trail.push(bladeG.localToWorld(v4.set(0, BLEN, 0)), bladeG.localToWorld(new V(0, BLEN * 0.45, 0)), t); }
      ctx.bot.hold({ p: [v2.x, v2.y, v2.z], yaw: Math.PI, blade: 0, pitch });
      // his slash: the sword up and over in the leap, then down onto the bots' blade; in the push his arm presses down
      // when he's winning and is forced up when he isn't
      if (e > SW_IN && !c.swung) { c.swung = true; const t1 = t; const tab = c.armTab, aA = tab ? tab[0][1] : 0, aB = tab ? tab[tab.length - 1][1] : 0; set('Attack', tt => (tt - t1 < c.inMs - SW_IN ? ctForAngle(tab, aA + (aB - aA) * swingK((tt - t1) / (c.inMs - SW_IN))) : LOCK_CT) + (tt - t1 > c.inMs - SW_IN ? Math.max(0, -c.pos) * 0.008 - Math.max(0, c.pos) * 0.006 + 0.0012 * Math.sin(tt * 2.1) - (c.rb || 0) * 0.005 + (c.sg || 0) * 0.004 : 0), t1, 0.08); }
      // his blade rides his sword arm at one angle, eased on over 0.7 s (faster, it whipped up from his side)
      clashW = ease(e / 0.7); clashArm = true; clashDir = null; clashAim = null;
      if (e > c.inMs) {
        if (!c.sparkAt || t > c.sparkAt) {
          c.sparkAt = t + 0.04;
          // sparks off the grinding edge, along his blade both ways
          v2.copy(c.contact).sub(sw.position).normalize();
          K.fx.burst(c.contact, 4 + Math.round(c.kick * 6), Math.random() < 0.5 ? '#ffffff' : looksHex(), { speed: 9, g: 9, life: 0.35, size: 0.2, dir: v2, dirK: 0.6 });
          if (c.kick > 0.2) K.fx.burst(c.contact, 3, bladeM.uniforms.uC.value, { speed: 7, g: 6, life: 0.3, size: 0.2 });
        }
        if (!c.lit) { c.lit = true; c.hitT = t; swarm && (swarm.mode = 'lock'); v2.copy(c.contact); K.fx.shock(v2, C('#ffffff'), 0.5, 5, 0.4, { flat: false, face: ctx.camPos, w: 0.22 }); K.fx.burst(v2, 40, '#ffffff', { speed: 14, g: 7, life: 0.45, size: 0.26 }); ctx.juice.stop(110); ctx.juice.shake(0.5); sfx('svClang', 1.3); }
      }
      trail.frame(t, 0.22);
      return;
    }
    // the end
    const u = t - c.end;
    // his blade stays on his arm through the follow-through, then goes back to the clip's hold
    clashW = 1 - ease((u - (c.won ? 1.7 + BRK : c.two ? 1.7 : 1.2)) / 0.6); if (clashW <= 0) { clashArm = false; if (c.two) clashDir = null; }
    if (c.two) clash2End(t, u);
    trail.frame(t, 0.3);
    if (c.won) {
      // the breaking point (BRK s): the blades shudder at the lock, sparks pouring off them, while the camera cuts in close
      // on Art's bot; then the bots' blade snaps his and the slash goes on (the follow-through, the crescent, the cut)
      if (u < BRK) {
        const j = (1 - u / BRK) * 0.06 + 0.06;
        v2.copy(c.endBot).add(v4.set(Math.sin(t * 61) * j, Math.sin(t * 47) * j, Math.sin(t * 53) * j - u * 0.8));
        v3.copy(c.lockDir || dirOf(c.endTh, v3));
        bladeFrame(v1.copy(v2).addScaledVector(v3, GRIP), v3);
        ctx.bot.hold({ p: [v2.x, v2.y, v2.z], yaw: c.yaw, blade: 0, pitch: 0.25 });
        group.position.copy(c.endG).add(v4.set(Math.sin(t * 57) * 0.05, 0, Math.sin(t * 43) * 0.05));
        bladeM.uniforms.uHot.value = Math.min(1, 0.4 + u / BRK);
        if (!c.sparkAt || t > c.sparkAt) { c.sparkAt = t + 0.03; K.fx.burst(c.contact, 8, Math.random() < 0.5 ? '#ffffff' : bladeM.uniforms.uC.value, { speed: 12, g: 8, life: 0.35, size: 0.22 }); }
        cutFrame(t);
        return;
      }
      const ub = u - BRK;
      if (!c.snapped) {
        c.snapped = true; disarmStart(t);
        K.fx.burst(c.contact, 60, '#ffffff', { speed: 17, g: 6, life: 0.5, size: 0.3 }); K.fx.burst(c.contact, 30, bladeM.uniforms.uC.value, { speed: 13, g: 6, life: 0.45, size: 0.26 });
        ctx.juice.stop(80); ctx.juice.shake(0.6); sfx('svClang', 1.3);
      }
      // (Gid, 3 Dec 2026: "the follow through should follow the direction of the slash as it knocks the boss down"): the
      // blade carries on round the same arc it rose on, to level, right and behind, the bot still sliding forward
      const k = easeOut(ub / 0.5);
      v2.copy(c.endBot).add(v4.set(0, 0.6 * k, (c.two ? 0.8 : -1.8) * k));
      if (c.lockDir) { const om = Math.acos(clamp(c.s0.dot(c.lockDir), -1, 1)); slerpDir(c.s0, c.lockDir, 1 + (Math.PI / Math.max(0.2, om) - 1) * k, v3); }
      else dirOf(c.endTh + (2.05 - c.endTh) * k, v3);
      bladeFrame(v1.copy(v2).addScaledVector(v3, GRIP), v3);
      // the slash's plane and its direction of travel where it crosses him, for the crescent and the cut
      if (!c.slashN && c.lockDir) { c.slashN = new V().crossVectors(c.s0, c.lockDir).normalize(); c.slashT = new V().crossVectors(c.slashN, c.lockDir).normalize(); }
      if (ub < 0.55) trail.push(bladeG.localToWorld(v4.set(0, BLEN, 0)), bladeG.localToWorld(new V(0, BLEN * 0.45, 0)), t);
      if (ub < 1.0) ctx.bot.hold({ p: [v2.x, v2.y, v2.z], yaw: c.yaw, blade: 0, pitch: 0.25 + 0.35 * k });
      if (!c.waveFrom) { c.waveFrom = c.two && c.Pn ? c.Pn.clone() : bladeG.localToWorld(new V(0, BLEN * 0.55, 0)); if (chest) chest.getWorldPosition(c.waveTo = new V()); else c.waveTo = new V(0, H * 0.6, c.endZ); }
      const w = (ub - 0.06) / 0.26;
      wave.visible = w > 0 && w < 1.3;
      if (wave.visible) {
        // from the blade through his chest and a little past; its front edge (4.6 out) is on him at w = 1
        v4.copy(c.waveFrom).lerp(v3.copy(c.waveTo).add(bv.set(0, 0, 4.6)), easeIn(Math.min(1, w)) * 1 + Math.max(0, w - 1) * 0.6);
        wave.position.copy(v4).setX(-1.2); wave.scale.setScalar(0.8 + 0.35 * Math.min(1, w));
        // the crescent lies in the slash's plane, bulging the way it travels (its local x is the plane's normal)
        if (c.slashN) {
          const tr = bv.copy(c.waveTo).sub(c.waveFrom); tr.addScaledVector(c.slashN, -tr.dot(c.slashN)).normalize();
          const zl = v1.copy(tr).negate(), yl = v3.crossVectors(zl, c.slashN);
          wave.quaternion.setFromRotationMatrix(mtx.makeBasis(c.slashN, yl, zl));
        } else wave.rotation.set(-0.35, 0, 0);
        waveM.uniforms.uC.value.copy(bladeM.uniforms.uC.value);
        waveM.uniforms.uK.value = w < 1 ? Math.min(1, w * 5) * 1.3 : 1.3 * (1 - (w - 1) / 0.3);
      }
      if (w >= 1 && cutAt < c.end) { cutAt = t; makeCut(c.slashT); }
      if (cutAt < c.end) { group.position.copy(c.endG); }   // he holds where he is until it hits
      else {
      // he's thrown back to his spot and goes down onto one knee; the bots fly home
      v1.copy(c.endG).setY(0).lerp(HOME, easeOut((t - cutAt) / 1.7)); group.position.copy(v1);
      // the clip throws him 12 units up in a tenth of a second: most of that is taken out and an even 2.5 unit arc put in
      if (bones.Hips) { group.updateMatrixWorld(true); const hy = bones.Hips.getWorldPosition(v4).y - group.position.y; group.position.y = (-Math.max(0, hy - H * 0.5) * 0.8) * (1 - ease((t - cutAt - 1.2) / 1.0)) + 2.5 * Math.sin(Math.PI * clamp((t - cutAt) / 0.9, 0, 1)); }   // the hold-down fades out before the Clash ends, so he doesn't hop when it lets go
      }
      if (ub > 1.0 && !c.home) { c.home = true; ctx.bot.hold(null); swarmHome(t); }
    } else {
      // his blade goes on down through theirs; Art's bot is thrown back across the floor
      // (to a spot inside the arena, where the bot is let go without a jump: the motion check caught a 4.4 unit snap)
      if (u < 0.75) { const k = easeOut(u / 0.6); v2.copy(c.endBot).lerp(v4.set(c.endBot.x, 2.7, c.two ? c.endBot.z - 4.5 : Math.min(c.endBot.z + 4.5, 18.2)), k); v2.y += Math.sin(Math.PI * k) * 1.0; ctx.bot.hold({ p: [v2.x, v2.y, v2.z], yaw: c.yaw, blade: 0, pitch: 0.6 * Math.sin(Math.PI * Math.min(1, u / 0.5)) }); }
      else if (!c.freed) { c.freed = true; ctx.bot.hold(null); }
      if (u > 1.5 && !c.home) { c.home = true; swarmHome(t, 'floor'); }
      group.position.set(CL.boss.x, 0, c.endZ).lerp(HOME, ease((u - 0.9) / 0.9));
    }
    cutFrame(t);
    if (u > 3.0 + (c.won ? BRK : 0)) { clash = null; clashArm = false; clashDir = null; clashW = 0; trail.clear(); clash2Off(); }
  }

  // ---------- the double Clash (phase 3) ----------
  // (Gid, 3 Dec 2026, picked from the options for phase 3: "the first lock plays like it does now. If Art wins it, he doesn't go
  // down. He pulls his sword back through a portal and a second slash comes out of one above and behind Art's bot. The bot
  // turns and has to win a shorter second lock.") The rules give 1.5 s for the turn, then up to 3.5 s of push:
  //   0 to 0.45 s   the blades spring apart; he hops back two steps and brings his sword level, pointing at the bot
  //   0.4 to 0.8 s  a portal opens in front of him and he lunges, driving the blade into it; a second portal opens above and
  //                 behind the bot, while the bot spins round and its blade swings over the top to face it
  //   0.75 to 1.5 s his blade comes down out of the second portal, slow then fast, and the blades meet
  //   the push      the contact slides along his blade: up toward the portal when Art is winning, down at the bot when not
  // The end reuses the Clash's own: won, the bots' blade drives his back up through the portal, the sword is thrown out of
  // the portal in front of him and the slash comes out after it; lost, his blade carries on down and the bot is knocked
  // forward, toward him
  // all three lean toward the side-on shot's camera (-x), so the portals, which face along the blades, are seen open
  const F2 = new V(-0.55, 0.15, 1).normalize();      // his thrust, at the bot, a little up and out toward the camera
  const D2 = new V(-0.3, 0.65, 0.7).normalize();     // the bots' blade in the second lock: up and back
  const DP = new V(0.55, -0.55, -0.65).normalize();  // his blade out of the second portal: down and toward him
  const PLEN = 7.5;                                  // the blade out of the portal, as long as his own
  let swClip = null;                                 // his sword's material while it's cut at the near portal
  function clashTurn(t, d) {
    const c = clash; if (!c || c.end) return;
    c.stage = 2; c.t2 = t; c.in2 = (d.ms || 1500) / 1000; c.len2 = (d.len || 3500) / 1000; c.pos = d.pos != null ? d.pos : -0.2;
    c.g1 = group.position.clone(); c.bot1 = (c.botNow || botAt(0, new V())).clone(); c.dir1 = (c.lockDir || dirOf(THL, new V())).clone();
    c.P2 = new V(CL.boss.x, 0, CL.boss.z - 2.5);
    c.bot2 = c.bot1.clone().add(bv.set(0, 0, 1.2)).setY(5);   // up off the floor, so the shot from behind sees it over the Clash bar
    c.c2 = c.bot2.clone().addScaledVector(D2, GRIP + 4.4);
    c.Pe = c.c2.clone().addScaledVector(DP, -3.4);
    c.PN = portals.find(p => !p.job && !p.mine); if (c.PN) c.PN.mine = true;
    c.PE = portals.find(p => !p.job && !p.mine); if (c.PE) c.PE.mine = true;
    c.hitT2 = 0; c.lit2 = false; c.rb = 0; c.sg = 0;
    // his clip holds the lock frame (his sword arm out in front), easing off the push offsets
    set('Attack', tt => LOCK_CT + 0.003 * Math.sin(tt * 2.3), t, 0.2);
    K.fx.burst(c.contact, 40, '#ffffff', { speed: 13, g: 7, life: 0.45, size: 0.26 }); ctx.juice.stop(90); ctx.juice.shake(0.5); sfx('svClang', 1.1);
    want('svClash2');
  }
  function portalShow(P, at, dir, k, t) {
    if (!P) return;
    P.c.visible = k > 0.01; P.c.position.copy(at); P.c.lookAt(v4.copy(at).add(dir));
    P.c.scale.setScalar(Math.max(0.01, 0.4 + 0.6 * easeOut(k))); P.c.material.uniforms.uK.value = Math.min(1, k * 1.5); P.c.material.uniforms.uT.value = t;
  }
  function clash2Frame(t, dt) {
    const c = clash, e = t - c.t2, IN = c.in2;
    // his body: back, then the lunge; in the push he gives ground when Art is winning
    const back = easeOut(e / 0.45), lunge = ease((e - 0.45) / 0.35);
    v1.copy(c.g1).lerp(c.P2, back); v1.y = Math.sin(Math.PI * clamp(e / 0.45, 0, 1)) * 1.6;
    v1.z += 2.2 * lunge;
    const rb = c.hitT2 ? Math.sin(Math.PI * clamp((t - c.hitT2) / 0.3, 0, 1)) * Math.exp(-3 * clamp((t - c.hitT2) / 0.3, 0, 1)) : 0;
    if (e > IN) { v1.z -= c.pos * 1.0 + rb * 0.3; v1.x += Math.sin(t * 1.3) * 0.1; }
    group.position.copy(v1);
    // his blade: off the slash's arm angle onto the level thrust
    if (e < 0.25) { clashArm = true; clashDir = null; clashW = 1; }
    else { clashArm = false; clashDir = F2; clashW = 1; }
    // the near portal, where his blade will be once he's lunged: fixed in the world, so the lunge drives the blade in
    if (e >= 0.4 && !c.Pn) {
      c.Pn = gp.clone().sub(group.position).add(c.P2).add(bv.set(0, 0, 2.2)).addScaledVector(F2, 2.8);
      if (c.PN) c.PN.gate.setFromNormalAndCoplanarPoint(v4.copy(F2).negate(), c.Pn);
      const m = looksOf(look); if (c.PN && !m.clippingPlanes) { m.clippingPlanes = [c.PN.gate]; m.needsUpdate = true; swClip = m; }
      K.fx.burst(c.Pn, 24, looksHex(), { speed: 6, g: 0, life: 0.4, size: 0.24 }); sfx('svPortal');
    }
    if (c.Pn) portalShow(c.PN, c.Pn, F2, (e - 0.4) / 0.3, t);
    // the far portal, above and behind the bot, and his blade out of it
    if (e >= 0.45 && !c.peOn) { c.peOn = true; if (c.PE) c.PE.gate.setFromNormalAndCoplanarPoint(DP, c.Pe); K.fx.burst(c.Pe, 24, looksHex(), { speed: 6, g: 0, life: 0.4, size: 0.24 }); }
    if (c.peOn) portalShow(c.PE, c.Pe, DP, (e - 0.45) / 0.3, t);
    // where the blades meet: on his blade, slid along it by the push
    const reach0 = 3.4, reach = e < IN ? reach0 : reach0 - c.pos * 1.4 - rb * 0.25;
    (c.contact = c.contact || new V()).copy(c.Pe).addScaledVector(DP, reach);
    let ext = 0;
    if (e >= 0.75) ext = e < IN ? (reach0 + 1.6) * swingK((e - 0.75) / (IN - 0.75)) : reach + 1.6;
    if (c.PE) {
      c.PE.wg.visible = ext > 0.05;
      c.PE.wg.position.copy(c.Pe).addScaledVector(DP, ext - PLEN / 2); c.PE.wg.quaternion.setFromUnitVectors(v4.set(0, 1, 0), DP); c.PE.wg.scale.setScalar(PLEN / 1.9);
    }
    // Art's bot spins round to face it and its blade swings over the top to meet his
    const turn = ease((e - 0.2) / 0.6);
    v2.copy(c.bot1).lerp(c.bot2, turn);
    if (e > IN) v2.add(bv.set(0, -rb * 0.3, rb * 0.5 + (c.pos < 0 ? -c.pos * 0.6 : 0)));
    const toC = v4.copy(c.contact).sub(v2).normalize();
    if (e < 0.25) v3.copy(c.dir1);
    else if (e < IN) slerpDir(c.dir1, toC, swingK((e - 0.25) / (IN - 0.25)), v3);
    else v3.copy(toC);
    bladeFrame(v1.copy(v2).addScaledVector(v3, GRIP), v3);
    (c.botNow = c.botNow || new V()).copy(v2); (c.lockDir = c.lockDir || new V()).copy(v3);
    ctx.bot.hold({ p: [v2.x, v2.y, v2.z], yaw: Math.PI * (1 - turn), blade: 0, pitch: 0.25 + rb * 0.3 });
    if (e >= 0.25 && e < IN + 0.05) trail.push(bladeG.localToWorld(v4.set(0, BLEN, 0)), bladeG.localToWorld(new V(0, BLEN * 0.45, 0)), t);
    // the lock
    if (e >= IN) {
      if (!c.lit2) { c.lit2 = true; c.hitT2 = t; K.fx.shock(c.contact, C('#ffffff'), 0.5, 5, 0.4, { flat: false, face: ctx.camPos, w: 0.22 }); K.fx.burst(c.contact, 40, '#ffffff', { speed: 14, g: 7, life: 0.45, size: 0.26 }); ctx.juice.stop(110); ctx.juice.shake(0.5); sfx('svClang', 1.3); }
      if (!c.sparkAt || t > c.sparkAt) { c.sparkAt = t + 0.04; K.fx.burst(c.contact, 5, Math.random() < 0.5 ? '#ffffff' : looksHex(), { speed: 9, g: 9, life: 0.35, size: 0.2, dir: DP, dirK: 0.5 }); }
    }
    trail.frame(t, 0.22);
  }
  // the second lock's portals and his sword's cut, put away
  function clash2Off() {
    if (swClip) { swClip.clippingPlanes = null; swClip.needsUpdate = true; swClip = null; }
    for (const P of portals) if (P.mine) { P.mine = false; P.c.visible = false; P.wg.visible = false; P.st.visible = false; }
  }
  // the second lock's end: won, his blade is driven back up into the far portal and his sword is thrown out of the near
  // one (the snap, BRK s in); lost, his blade carries on down through the bots' blade to the floor, then both pull back.
  // The portals close after
  function clash2End(t, u) {
    const c = clash, P = c.PE;
    let ext = c.endExt;
    if (c.won) {
      const ub = u - BRK;
      if (ub < 0) ext = c.endExt;
      else ext = c.endExt * (1 - easeOut(ub / 0.18));
      if (ub >= 0 && !c.snap2) {
        c.snap2 = true;
        K.fx.burst(c.Pe, 50, looksHex(), { speed: 14, g: 4, life: 0.5, size: 0.3 }); K.fx.burst(c.Pn, 60, '#ffffff', { speed: 16, g: 4, life: 0.5, size: 0.3, dir: v4.copy(F2).negate(), dirK: 0.7 });
        if (swClip) { swClip.clippingPlanes = null; swClip.needsUpdate = true; swClip = null; }
      }
    } else {
      // on down to the floor in a quarter of a second, then back up into the portal over 0.5 s
      const floor = c.Pe.y / -DP.y;
      ext = u < 0.25 ? c.endExt + (floor - c.endExt) * easeIn(u / 0.25) : floor * (1 - ease((u - 0.6) / 0.5));
    }
    if (P) {
      P.wg.visible = ext > 0.05;
      P.wg.position.copy(c.Pe).addScaledVector(DP, ext - PLEN / 2); P.wg.quaternion.setFromUnitVectors(v4.set(0, 1, 0), DP); P.wg.scale.setScalar(PLEN / 1.9);
    }
    // the portals shrink away: the far one once its blade is gone, the near one once his sword is out of it
    const closeE = c.won ? BRK + 0.25 : 1.15, closeN = c.won ? BRK + 0.25 : 1.9;
    portalShow(c.PE, c.Pe, DP, 1 - (u - closeE) / 0.3, t);
    if (c.Pn) portalShow(c.PN, c.Pn, F2, 1 - (u - closeN) / 0.3, t);
    if (!c.won && u > closeN && swClip) { swClip.clippingPlanes = null; swClip.needsUpdate = true; swClip = null; }
  }
  function makeCut(dir) {
    // a chord of the bots' sweep across his chest, on the camera's side of him, carried with his chest as he flies back
    if (!chest) return;
    chest.getWorldPosition(v1);
    cutOff.set(-1.4, 0, 0);
    // the slash's direction of travel where it crosses him, seen from the side
    if (dir) { v2.set(0, dir.y, dir.z); if (v2.lengthSq() < 1e-3) v2.set(0, 0.62, -0.78); v2.normalize(); } else v2.set(0, 0.62, -0.78).normalize();
    cut.position.copy(v1).add(cutOff);
    const y = v3.crossVectors(X1, v2);
    cut.quaternion.setFromRotationMatrix(mtx.makeBasis(v2, y, X1));
    cut.scale.set(H * 0.42, 0.9, 1); cut.visible = true;
    v1.add(cutOff);
    K.fx.burst(v1, 70, '#ffffff', { speed: 15, g: 6, life: 0.6, size: 0.3, dir: v2, dirK: 0.8 });
    K.fx.burst(v1, 40, bladeM.uniforms.uC.value, { speed: 11, g: 5, life: 0.55, size: 0.26 });
    K.fx.light(v1, '#d6ffe6', 30, 5);
    ctx.juice.stop(140); ctx.juice.shake(0.85); sfx('svHit');
  }
  function cutFrame(t) {
    const a = t - cutAt;
    cutM.uniforms.uK.value = a < 0 || a > 1.8 ? 0 : (a < 0.06 ? a / 0.06 : 1 - ease((a - 0.5) / 1.3)) * 1.4;
    cut.visible = cutM.uniforms.uK.value > 0.01;
    if (cut.visible && chest) cut.position.copy(chest.getWorldPosition(v1)).add(cutOff);
  }
  function endClash(t, won) {
    if (!clash) return;
    const c = clash;
    c.end = t; c.won = won; clashAim = null; if (c.stage !== 2) clashDir = null;   // the double Clash's blade stays in its portal until it's thrown out or pulled back
    c.two = c.stage === 2; c.s0 = c.two ? new V(0, 0.05, -1).normalize() : SLIDE_D0; c.yaw = c.two ? 0 : Math.PI;
    if (c.two) c.endExt = c.contact ? c.Pe.distanceTo(c.contact) + 1.6 : 5;
    c.endBot = c.botNow ? c.botNow.clone() : botAt(c.pos, new V()); c.endTh = lockTh(c.pos); c.endZ = group.position.z; c.endG = group.position.clone();
    if (won) {
      if (swarm) swarm.mode = 'won';
      want('svClashCut');
      // the crescent carries on through him into the pillar at his back, which comes down
      if (court.on) { const pl = court.pillars.filter(o => !o.fall).sort((x, y) => Math.abs(x.g.position.x - group.position.x) - Math.abs(y.g.position.x - group.position.x))[0]; if (pl) topple(pl, v4.set(pl.g.position.x - group.position.x, 0, pl.g.position.z - group.position.z), t, BRK + 0.7); }
      // (Gid: the fall and the get-up were too snappy) thrown back over a second, down to one knee over another, up over 1.6 s
      // the clip's rise at about its own speed, its fall slowed to half (it dropped him 14 units in 0.16 s), then the landing
      const behit = x => (x <= 0 ? 0.1 : x < 0.5 ? 0.1 + 0.35 * easeOut(x / 0.5) : x < 1.1 ? 0.45 + 0.27 * ease((x - 0.5) / 0.6) : 0.72 + 0.63 * ease((x - 1.1) / 0.9));
      set('BeHit_FlyUp', tt => behit(tt - t - BRK - 0.32), t + BRK + 0.3, 0.25);
      later(t + BRK + 1.7, () => { knock = { t0: tNow }; });   // flat on his back where he lands; the get-up runs in update
      ctx.juice.shake(0.3);
    } else {
      // his blade carries on down through the bots' blade, which bursts apart
      const c0 = acts.Attack ? acts.Attack.time : 1.3;
      set('Attack', tt => tt - t < 0.28 ? c0 + (1.13 - c0) * ease((tt - t) / 0.28) : 1.13 + (2.6 - 1.13) * ease((tt - t - 0.28) / 1.3), t, 0.08);
      thenIdle(t, 1.6);
      if (swarm) {
        swarm.mode = 'lost';
        swarm.bots.forEach(b => {
          b.v.copy(b.p).sub(c.contact).setX(rnd(-1, 1)).normalize().multiplyScalar(rnd(6, 12)).add(v4.set(rnd(-2, 2), rnd(-1, 3), rnd(4, 9)));
          b.spin.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize().multiplyScalar(rnd(6, 14));
        });
      }
      bladeM.uniforms.uHot.value = 1; bladeM.uniforms.uCut.value = clamp((c.contact.distanceTo(bladeG.position)) / (BLEN + 0.35), 0, 1);
      later(t + 0.05, () => { bladeM.uniforms.uK.value = 0; });
      K.fx.burst(c.contact, 70, bladeM.uniforms.uC.value, { speed: 15, g: 9, life: 0.6, size: 0.28 }); K.fx.burst(c.contact, 30, looksHex(), { speed: 13, g: 8, life: 0.5, size: 0.28 });
      K.fx.shock(c.contact, C(looksHex()), 0.4, 4.5, 0.35, { flat: false, face: ctx.camPos, w: 0.2 });
      ctx.juice.stop(120); ctx.juice.shake(0.8); sfx('svHit');
    }
    clearLodged();
  }

  // ---------- the phase cutscenes (Gid approved both, 2 Dec 2026; tools/modeltest/tx12.js and tx23.js) ----------
  // The page holds the fight's clock and hides the HUD while one plays (superboss.js), and the camera plays shots.phase.
  //   1 to 2 (7 s): he drives his sword into the floor, his cyan lines cut out three times and go dark, red floods out from
  //                 his chest and up the blade, the panels snap into wings, and he roars
  //   2 to 3 (8 s): he drops to his knees still red while the wing panels fly off his back into the mandala, rises, screams,
  //                 and gold magic circles and a column of light close over him; as they fade he is gold, the cape bursts
  //                 open and the blade has its gold hilt
  const TX_LEN = { 2: 7.0, 3: 8.0 };
  let tx = null;
  // tx12 was cut at 4.8 s, then stretched to 7 (Gid: "happened too fast"): the real clock mapped onto the first cut's beats
  const STRETCH = [[0, 0], [1.3, 1.0], [3.0, 2.1], [4.4, 3.0], [5.0, 3.35], [5.25, 3.5], [7.0, 4.8]];
  const remap = e => { for (let i = 1; i < STRETCH.length; i++) { const [a, oa] = STRETCH[i - 1], [b, ob] = STRETCH[i]; if (e <= b) return oa + (ob - oa) * clamp((e - a) / (b - a), 0, 1); } return 4.8; };
  const back3 = x => { const c = 1.9; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };
  // the cutscene's own magic circles and column of light (2 to 3)
  const txCircM = () => K.own(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uK: { value: 0 }, uT: { value: 0 } },
    vertexShader: 'varying vec2 vU; void main(){ vU = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uK, uT; varying vec2 vU;
      float ring(float r, float c, float w){ return 1.0 - smoothstep(w * 0.5, w, abs(r - c)); }
      void main(){ float r = length(vU), a = atan(vU.y, vU.x);
        float l = ring(r, 0.95, 0.025) + ring(r, 0.78, 0.015) + ring(r, 0.5, 0.012);
        float runes = ring(r, 0.865, 0.07) * step(0.55, fract((a + uT * 0.8) * 30.0 / 6.2832)) * step(0.3, fract((a + uT * 0.8) * 7.0 / 6.2832));
        float star = 0.0; for (int i = 0; i < 8; i++) { float th = float(i) * 0.7854 - uT * 0.5; vec2 d = vec2(cos(th), sin(th)) * 0.78; vec2 e = vec2(cos(th + 2.356), sin(th + 2.356)) * 0.78 - d; vec2 p = vU - d; float h = clamp(dot(p, e) / dot(e, e), 0.0, 1.0); star += 1.0 - smoothstep(0.005, 0.012, length(p - e * h)); }
        gl_FragColor = vec4(vec3(1.0, 0.72, 0.3) * (l + runes * 0.8 + star * 0.55) * uK * step(r, 1.0), 1.0); }` }));
  const txCircGeo = K.own(new THREE.PlaneGeometry(H * 1.25, H * 1.25));
  const txCircles = [0.06, 0.48, 0.92].map(h => { const m = new THREE.Mesh(txCircGeo, txCircM()); m.rotation.x = -Math.PI / 2; m.position.set(HOME.x, h * H, HOME.z); m.frustumCulled = false; m.renderOrder = 20; m.visible = false; props.add(m); return m; });
  // the column of light is thin rising lines with a faint wash between them, so he stays in view inside it (Gid, 3 Dec
  // 2026: the solid column hid him for a second and a half, "back to not good at all"; no white-outs)
  const txColM = K.own(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uK: { value: 0 }, uT: { value: 0 } },
    vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uK, uT; varying vec2 vU;
      void main(){ float lines = pow(abs(sin(vU.x * 3.14159 * 28.0)), 40.0);
        float rise = 0.55 + 0.45 * sin(vU.y * 10.0 - uT * 2.4);
        float v = (1.0 - smoothstep(0.65, 1.0, vU.y)) * smoothstep(0.0, 0.06, vU.y);
        float a = uK * v * (0.05 + 0.5 * lines * rise);
        gl_FragColor = vec4(mix(vec3(1.0, 0.58, 0.16), vec3(1.0, 0.86, 0.58), vU.y * 0.5) * a, 1.0); }` }));
  const txColumn = new THREE.Mesh(K.own(new THREE.CylinderGeometry(H * 0.46, H * 0.52, H * 1.25, 48, 1, true)), txColM);
  txColumn.position.set(HOME.x, H * 0.55, HOME.z); txColumn.frustumCulled = false; txColumn.renderOrder = 19; txColumn.visible = false; props.add(txColumn);
  // the blade sweep: the old look clipped away from the hilt up while the new one is revealed (two copies, two planes)
  const sweepA = new THREE.Plane(), sweepB = new THREE.Plane();
  let sweepCopy = null;
  function sweepStart(fromLook, toLook) {
    if (!swordScene) return;
    const mA = swordMat(fromLook >= 2, fromLook >= 3); mA.clippingPlanes = [sweepA];
    const mB = swordMat(toLook >= 2, toLook >= 3); mB.clippingPlanes = [sweepB];
    swordScene.traverse(o => { if (o.isMesh) o.material = mA; });
    sweepCopy = swordScene.clone(true); sweepCopy.traverse(o => { if (o.isMesh) o.material = mB; });
    inner0.add(sweepCopy);
  }
  function sweepSet(u) {
    if (!sweepCopy) return;
    swordScene.updateMatrixWorld(true);
    const hilt = swordScene.localToWorld(v1.set(0, -1.0, 0)).clone(), tip = swordScene.localToWorld(v2.set(0, 1.0, 0));
    const ax = v3.copy(tip).sub(hilt).normalize(), P = v4.copy(hilt).lerp(tip, u);
    sweepB.setFromNormalAndCoplanarPoint(v2.copy(ax).negate(), P);   // the new look from the hilt up to P
    sweepA.setFromNormalAndCoplanarPoint(ax, P);                     // the old one from P to the tip
  }
  function sweepEnd() { if (sweepCopy) { inner0.remove(sweepCopy); sweepCopy = null; } if (swordScene) swordScene.traverse(o => { if (o.isMesh) o.material = looksOf(look); }); }
  // the camera, shot by shot (positions in boss heights from his feet, as in the test arena), played as shots.phase parts
  const txBase = HOME.clone();
  const at3 = (a, out) => out.set(txBase.x + a[0] * H, a[1] * H, txBase.z + a[2] * H);
  const shotsOf = list => ({ pri: 6, free: true, duringThreat: true, parts: list.map(([a, b, p0, p1, lk, fov]) => ({ len: b - a, cut: 1, fov, omega: 14,
    pose: (c, o) => { const u = ease(c.u || 0); at3(p0, o.pos).lerp(at3(p1, v4), u); at3(lk, o.look); } })) });
  // the cutscenes' shots (Gid, 3 Dec 2026: "the camera pans to empty space"): the old ones were fixed points round where he
  // stood, laid out for the test arena, so a close-up could land on his hip or on the haze behind him. These are framed
  // on his body where it really is in each beat (his chest, the blade in the floor, his back as the wings open)
  const live = (key, out) => anchor(key, out);
  const shot = (len, fov, f) => ({ len, cut: 1, fov, omega: 14, pose: (c, o) => f(ease(c.u || 0), o) });
  const fixed = (p0, p1, lk) => (u, o) => { at3(p0, o.pos).lerp(at3(p1, v4), u); at3(lk, o.look); };
  // offsets in his own frame ([right, up, front] in boss heights), so the clip's own twist (the Attack crouch turns him
  // 55 degrees) never puts the camera on his hip
  // His frame is read once when each shot starts and held for it, so the camera never orbits as he turns inside a clip
  const bR = new V(), bF = new V();
  const axes = {};
  const bodyAt = (look, a, b, u, out, id) => { const k = (tx ? tx.t0 : 0) + ':' + id; if (axes.k !== k) { axes.k = k; axes.R = fr.right.clone().setY(0).normalize(); axes.F = fr.back.clone().setY(0).normalize().negate(); } bR.copy(axes.R); bF.copy(axes.F); const r = a[0] + (b[0] - a[0]) * u, up = a[1] + (b[1] - a[1]) * u, f = a[2] + (b[2] - a[2]) * u; out.copy(look).addScaledVector(bR, r * H).addScaledVector(bF, f * H); out.y += up * H; out.y = Math.max(1.2, out.y); return out; };
  let nearN = 0;
  const near = (key, d0, d1, lift = 0) => { const id = ++nearN; return (u, o) => { live(key, o.look); o.look.y += lift * H; bodyAt(o.look, d0, d1, u, o.pos, id); }; };
  const txClock = () => (tx ? tNow - tx.t0 : 99);   // the shots keep to the cutscene's own clock
  const SHOT12 = { pri: 6, free: true, duringThreat: true, now: true, clock: txClock, parts: [
    shot(1.3, 46, near('body', [0.48, 0.08, 1.55], [0.42, 0.1, 1.4])),                     // the sword driven into the floor
    shot(1.7, 42, near('core', [0.2, -0.12, 0.92], [0.17, -0.1, 0.82], 0.04)),                     // his lines cut out: on his chest
    shot(1.4, 44, fixed([0.3, 0.3, 1.1], [0.38, 0.3, 1.35], [0, 0.4, 0])),                 // the red runs up the blade (a set shot: aimed between the core and the blade it could land on the floor)
    shot(0.85, 50, near('core', [-0.42, 0.26, -0.95], [-0.36, 0.28, -1.02], 0.05)),         // the wings open: behind his shoulder
    shot(1.9, 44, fixed([0.22, 0.14, 1.5], [0.18, 0.16, 1.32], [0, 0.55, 0])),             // the roar
  ] };
  const SHOT23 = { pri: 6, free: true, duringThreat: true, now: true, clock: txClock, parts: [
    shot(1.4, 44, fixed([0.5, 0.38, 1.25], [0.44, 0.36, 1.12], [0, 0.4, 0])),              // down on his knees
    shot(2.2, 42, fixed([-0.95, 0.55, -1.05], [-0.72, 0.6, -1.25], [0, 0.46, -0.1])),       // the wheel builds on his back
    shot(1.6, 46, fixed([0.42, 0.22, 1.2], [0.36, 0.24, 1.05], [0, 0.5, 0])),              // he rises with it behind him
    shot(2.9, 46, fixed([0.22, 0.32, 1.85], [0.16, 0.27, 1.55], [0, 0.55, 0])),            // the circles, the light, the gold
  ] };
  function startTx(n, t) {
    shieldDown(t, true); slabsThrow(t, true); courtReset(false);
    tx = { n, t0: t, len: TX_LEN[n], planted: false };
    atk = null; volley = null; charge = null; queue = []; knock = null; backAt = 0;
    if (clash) { clash = null; clashAim = null; clashDir = null; clashArm = false; clashW = 0; ctx.bot.hold(null); }
    clash2Off();
    if (disarm) disarm = null;
    swarmOff();
    for (const j of flying) { j.o.fly = null; j.o.m.scale.setScalar(1); j.o.m.visible = true; } flying.length = 0;
    for (const P of portals) { P.job = null; P.c.visible = P.wg.visible = P.st.visible = false; }
    // he's put back on his spot on the cut into the cutscene (the shots are now: they cut on the same frame), so the
    // move can't be seen (Gid, 3 Dec 2026: he slid to the left, snapped back and moved again at the phase changes)
    txBase.copy(HOME); stand.copy(HOME); group.position.copy(HOME); sigilAt.copy(HOME); svel.set(0, 0, 0); lunge = null; shove = 0;
    txCircles.forEach(m => { m.position.x = txBase.x; m.position.z = txBase.z; }); txColumn.position.set(txBase.x, H * 0.55, txBase.z);
    const from = look;
    setLook(n, false);
    if (n === 2) { U.uRedK.value = 0; PCOL.c.copy(CYAN); PCOL.w.copy(CYAN_W); wingK = 0; sigilM.uniforms.uC.value.copy(CYAN); }
    if (n === 3) { U.uGoldK.value = 0; p3.assemble = 0; p3.lineK = 0; p3.edgeK = 0; p3.capeMode = 'hidden'; p3.cape.visible = false; sigilM.uniforms.uC.value.copy(RED); coreM.color.copy(RED_W); coreLight.color.copy(RED); }
    sweepStart(from, n);
    camShots.phase = n === 2 ? SHOT12 : SHOT23;
    ctx.bot.offStage(true);
  }
  const txClip = (name, ct, fade = 0.35) => { if (track.name !== name) set(name, () => ct, tNow, fade); track.f = () => ct; };
  function txPre(t) {
    const e = t - tx.t0;
    if (tx.n === 2) {
      const u = remap(e);
      if (u < 1.0) txClip('Attack', 0.6 + 0.8 * ease(k01(u, 0, 1.0)));
      else if (u < 3.5) txClip('Attack', 1.4 + 0.08 * k01(u, 1.0, 3.5));
      else txClip('Skill_01', u < 4.1 ? 0.55 * k01(u, 3.5, 4.1) : 0.55 + 0.05 * k01(u, 4.1, 4.8));
      // the lines cut out and come back weaker three times (each state held at least 0.13 s), then stay out; the red floods in
      let sk = 1; for (const [a2, to] of [[1.2, 0.03], [1.36, 0.65], [1.54, 0.03], [1.7, 0.3], [1.84, 0.02]]) sk += (to - sk) * clamp((u - a2) / 0.035, 0, 1);
      U.uSeamK.value = u < 2.1 ? sk : 0.03;
      U.uRedK.value = ease(k01(u, 2.1, 3.0));
      tx.dim = u < 2.1 ? sk : Math.max(0.03, ease(k01(u, 2.1, 2.5)));
      tx.wing = back3(k01(u, 3.0, 3.35));
      const ck = ease(k01(u, 3.0, 3.35)); PCOL.c.copy(CYAN).lerp(RED, ck); PCOL.w.copy(CYAN_W).lerp(RED_W, ck);
      const rk = ease(k01(u, 2.1, 2.4)); coreM.color.copy(CYAN_W).lerp(RED_W, rk); coreLight.color.copy(CYAN).lerp(RED, rk); sigilM.uniforms.uC.value.copy(CYAN).lerp(RED, rk);
      tx.sweep = ease(k01(u, 2.35, 2.85));
      // the blade bites the floor: a ring runs out from it
      if (!tx.planted && u >= 0.95) { tx.planted = true; bladeAt(1, v1); v1.y = 0.1; K.fx.shock(v1, C('#3dfcff'), 0.4, 11, 0.8); K.fx.shock(v1, C('#3dfcff'), 0.3, 7, 0.9); K.fx.burst(v1, 40, '#bff6ff', { speed: 9, up: 3, g: 9, life: 0.6, size: 0.26, floor: 0.1 }); ctx.juice.shake(0.5); sfx('svHit', 0.8); }
      if (!tx.roared && u >= 3.5) { tx.roared = true; sfx('svRoar'); }
    } else {
      if (e < 1.4) txClip('Dead', 0.95 + 0.85 * ease(k01(e, 0, 1.4)));
      else if (e < 3.6) txClip('Dead', 1.8);
      else if (e < 4.6) txClip('Arise', 0.75 + 1.06 * ease(k01(e, 3.6, 4.6)));
      else txClip('Skill_01', e < 5.2 ? 0.55 * k01(e, 4.6, 5.2) : e < 7.2 ? 0.55 : 0.55 + 0.5 * k01(e, 7.2, 8.0));
      const SWAP = 5.8, changed = e >= SWAP - 0.1;
      U.uGoldK.value = ease(k01(e, 5.4, 5.75));
      p3.assemble = Math.max(0, e - 1.5); p3.edgeK = ease(k01(e, 1.5, 3.5)); p3.lineK = ease(k01(e, 3.0, 3.8));
      if (changed && p3.capeMode === 'hidden') { p3.capeMode = 'on'; p3.bunch = true; p3.fresh = true; p3.cape.visible = true; }
      p3.gust = changed ? 1 - ease(k01(e, SWAP - 0.1, SWAP + 1.1)) : 0;
      tx.sweep = changed ? 1 : 0;
      if (changed && !tx.gold) { tx.gold = true; coreM.color.copy(GOLD); coreLight.color.copy(GOLD); sigilM.uniforms.uC.value.copy(GOLD); }
      const inK = ease(k01(e, 5.2, 5.7)), outK = 1 - ease(k01(e, SWAP + 0.05, SWAP + 0.85));
      txCircles.forEach((m, i) => { const uu = m.material.uniforms; uu.uT.value = e; uu.uK.value = inK * outK * 0.9; m.scale.setScalar(1.7 - 0.75 * inK + 0.15 * (1 - outK)); m.rotation.z = e * (i % 2 ? -0.9 : 0.7); m.visible = uu.uK.value > 0.002; });
      txColM.uniforms.uT.value = e; txColM.uniforms.uK.value = ease(k01(e, 5.35, 5.75)) * outK; txColumn.visible = txColM.uniforms.uK.value > 0.002;
      txColumn.scale.set(1, 0.2 + 0.8 * ease(k01(e, 5.3, 5.7)), 1);
      if (!tx.screamed && e >= 4.6) { tx.screamed = true; sfx('svRoar'); }
      if (!tx.lit && e >= 5.2) { tx.lit = true; sfx('svWake'); }
    }
  }
  function txEnd() {
    const n = tx.n; tx = null;
    ctx.bot.offStage(false);
    sweepEnd(); setLook(n, true);
    p3.assemble = null; p3.lineK = 1; p3.edgeK = 1; p3.gust = 0; p3.capeMode = 'on';
    if (n === 3) { p3.fresh = false; p3.cape.visible = true; }
    txCircles.forEach(m => { m.visible = false; }); txColumn.visible = false;
    idle(tNow);
  }

  // ---------- events ----------
  const jobs = [];
  function later(at, fn) { jobs.push({ at, fn }); }
  function event(n, d = {}, t) {
    if (crown) crownEvent(n, d, t);
    if (n === 'windup') {
      if (['slash', 'sweep', 'panels'].includes(d.kind)) startAtk(d.kind, d.ms, t, d);
      if (d.kind === 'charge') {
        charge = { t0: t, ms: d.ms / 1000, kind: d.special };
        // the power-up runs over the whole charge, held at its peak (2.6 s) for the last of it
        if (mx('MxPower')) { const len = Math.max(0.8, d.ms / 1000 - 0.2); set('MxPower', tt => 2.6 * ease(Math.min(1, (tt - t) / len)), t); }
        else set('Skill_01', tt => 0.55 * ease((tt - t) / 0.6), t);
        sfx('svCharge', d.ms); want('svCharge'); slabsLift(t);
      }
      if (['volley', 'rain', 'clash', 'crown', 'portals'].includes(d.kind)) slabsThrow(t);
      if (d.kind === 'volley' || d.kind === 'rain') { charge = null; startVolley(t, d, d.kind === 'rain'); }
      if (d.kind === 'portals') { for (let i = 0; i < (d.n || 2); i++) queue.push({ P: portalOpen(t + i * 0.1, i, false) }); }
      if (d.kind === 'clash') { charge = null; shieldDown(t); startClash(t, d); }
    }
    if ((n === 'block' || n === 'blockFail' || n === 'cancel') && atk && ['slash', 'sweep', 'panels'].includes(d.attack)) resolve(n, t);
    if (n === 'attack') {
      if (d.kind === 'panel' || d.kind === 'blade') volleyResolve(d, t);
      if (d.kind === 'volleyEnd' || d.kind === 'rainEnd') { volley = null; if (d.kind === 'volleyEnd') thenIdle(t, 0.4); }
      if (d.kind === 'clashTurn') clashTurn(t, d);
      if (d.kind === 'clash') endClash(t, d.won);
    }
    if (n === 'hit') {
      hitRecoil(d);
      // a crit or a landed special rocks him back (MxImpact) when he's standing in guard, at most every 2.5 s
      if ((d.crit || d.src === 'spell') && mx('MxImpact') && (track.name === 'MxIdle' || isLoco(track.name)) && neutral(t) && t - flinchAt > 1.8) {
        flinchAt = t; foot.clip = null; foot.lx = foot.lz = 0;
        // a third of the time he takes it on the panel shield (MxBlock); otherwise it rocks him, from the side it came from or full on
        const r = Math.random(), forced = typeof window !== 'undefined' && window.__svShield;
        if (mx('MxBlock') && (r < 0.3 || forced)) { shieldUp(t, 1.25); set('MxBlock', tt => 0.42 * ease(Math.min(1, (tt - t) / 0.3)) + 0.12 * k01(tt, t + 0.95, t + 1.25), t, 0.1); thenIdle(t, 1.3); }
        else {
          const pick = r < 0.5 ? 'MxHitL' : r < 0.7 ? 'MxHitR' : r < 0.85 ? 'MxHitA' : 'MxImpact', name = mx(pick) ? pick : 'MxImpact';
          const len = Math.min(clips[name].duration - 0.05, name === 'MxHitR' ? 1.3 : 1.15);
          set(name, tt => Math.min(len, (tt - t) * 1.1), t, 0.1); thenIdle(t, len / 1.1 - 0.1);
          shove = Math.min(H * 0.3, shove + H * 0.05);
        }
      }
    }
    if (n === 'phase') { roarT = t; if (ready && TX_LEN[d.n]) startTx(d.n, t); else later(t + 0.45, () => setLook(d.n)); }
    // beaten (MxDeath): the stagger doubles him over (to 0.9 s, bent on his sword arm), the finish drops him on his face
    if (n === 'stagger') { shieldDown(t); slabsThrow(t, true); atk = null; volley = null; charge = null; queue = []; if (mx('MxDeath')) set('MxDeath', tt => 0.9 * ease((tt - t) / 1.0), t, 0.2); else set('Dead', tt => 0.95 + 0.7 * ease((tt - t) / 1.0), t, 0.2); }
    if (n === 'win') {
      dead = true; deadT = 0;
      if (track.name === 'MxDeath') { const c0 = Math.min(acts.MxDeath.time, 0.9); set('MxDeath', tt => c0 + (clips.MxDeath.duration - 0.02 - c0) * ease((tt - t) / 1.5), t, 0.1); }
      else { const c0 = acts.Dead ? acts.Dead.time : 1.6; set('Dead', tt => Math.max(c0, 1.6) + (2.97 - Math.max(c0, 1.6)) * ease((tt - t) / 1.4), t, 0.15); }
      sfx('svDie');
    }
    if (n === 'countdown') { idle(t); want('intro'); }
  }

  // ---------- the frame ----------
  let lastT = null, kb = 0, partsOn = true;
  const bX = new V(), bY = new V(), bZ = new V(), bQ = new Q(), bodyQ = new Q();
  function update(t, dt, S) {
    tNow = t;
    if (!ready) return;
    finishing = !!S.finishing;
    if (S.phase !== phaseN) { phaseN = S.phase; }
    if (!dead && S.dead) dead = true;
    if (dead) deadT += dt;
    // jobs due run in the order they were set (two phase breaks in a row must end on the second look)
    for (const j of jobs.filter(x => t >= x.at)) { jobs.splice(jobs.indexOf(j), 1); j.fn(); }
    // the knockdown after a lost Clash: on one knee until the rules' 4 s run out, then up
    const kn = lastS && lastS.b ? lastS.b.knocked : 0;
    if (knock && !knock.rise && t - knock.t0 > 0.6 && kn < 1000) {   // the rules hold his attacks 2 s past the knockdown: up 1 s before it ends, standing as it lets go
      const t0 = t; knock.rise = t; if (disarm && !disarm.back) disarm.back = t + 1.7; set('Arise', tt => riseCT(tt - t0), t0, 0.5); }
    if (knock && knock.rise && t - knock.rise >= RISE) { knock = null; thenIdle(t, 0.05); }
    if (backAt && t >= backAt && !atk && !volley && !clash && !knock && !finishing && !dead) { backAt = 0; idle(t); }
    if (charge && t > charge.t0 + charge.ms + 0.3) charge = null;
    if (tx && t - tx.t0 >= tx.len) txEnd();
    if (tx) txPre(t);
    const fdt = lastT == null ? 0 : Math.min(0.1, Math.max(0, t - lastT));
    if (!clash) footFrame(t, fdt);
    pose(t);
    faceFrame(fdt);
    recoilFrame(fdt);
    // the scene's knock-back spring and recoil, on top of where he stands
    if (!clash) group.position.copy(stand);
    sigilAt.lerp(stand, Math.min(1, fdt * 2.5)); sigil.position.set(sigilAt.x, 0.04, sigilAt.z);
    api.focus.set(HOME.x + (stand.x - HOME.x) * 0.75, H * 0.55, HOME.z + (stand.z - HOME.z) * 0.75);
    kb = S.kb || 0;
    group.position.z -= kb * 0.6 + (S.recoil || 0) * 0.5;
    if (dead) group.position.y = -Math.max(0, deadT - 1.6) * 2.2;
    // the Clash moves him (the leap, the push, being thrown back) before the sword and panels are placed on him
    clashFrame(t, dt);
    if (clash) { stand.set(group.position.x, 0, group.position.z); svel.set(0, 0, 0); }
    boss.updateMatrixWorld(true);
    // a 100-combo cutscene (Doom) moves, shrinks and hides his body (the group): his sword, panels, wheel and core go
    // with it, so he's in his full phase look through it (Gid, 3 Dec 2026: Doom showed him without his gold form's parts)
    const gs = (group.scale.x + group.scale.y + group.scale.z) / 3, gv = group.visible;
    placeSword(); if (sw) { sw.scale.setScalar(H * 0.34 * gs); sw.visible = gv; }
    if (gv !== partsOn) { partsOn = gv; core.visible = gv; panels.forEach(o => { o.m.visible = gv && !p3.on; }); p3.wheel.visible = gv && p3.on; }
    U.uT.value = t; U.uHit.value = Math.max(0, U.uHit.value - dt * 4);
    if (chest) U.uChestY.value = chest.getWorldPosition(v1).y;
    const f = frame();
    // panels: an arc behind him, folded into wings from phase 2
    if (tx && tx.n === 2) wingK = tx.wing; else wingK += ((look >= 2 ? 1 : 0) - wingK) * Math.min(1, dt * 6);
    // the panels ride his upper body, not just the way his feet point (Gid, 3 Dec 2026: "could the panels reposition on the
    // boss as he moves"; when he leaned over the planted sword or twisted into a roar, one wing hung off to the side and
    // the other cut through his shoulder): they turn with his chest, eased a little so they don't shake
    const roar = track.name === 'Skill_01' ? 1 : 0;
    bZ.copy(f.back).negate().setY(0).normalize(); bY.set(0, 1, 0); bX.crossVectors(bY, bZ).normalize();   // the way his chest faces, kept upright (bent over the sword, a full body frame tipped the wings forward)
    bQ.setFromRotationMatrix(mtx.makeBasis(bX, bY, bZ));
    if (!bodyQ.ready || tx && tx.t0 === tNow) { bodyQ.copy(bQ); bodyQ.ready = true; } else bodyQ.slerp(bQ, Math.min(1, fdt * 14));
    const fq = bodyQ;
    const shK = shieldFrame(t, f);
    if (!p3.on) panels.forEach((o, i) => {
      if (o.fly) return;
      const u = i / (NP - 1) - 0.5, bob = Math.sin(t * 1.1 + i * 1.7) * H * 0.015;
      const a = Math.PI + u * 3.6 + 0.22 * Math.sin(t * 0.35), r = H * (0.5 + 0.1 * roar);
      const pa = v2.set(Math.sin(a) * r, bob + H * (0.04 + 0.1 * Math.abs(u)) - H * 0.05, Math.cos(a) * r);
      const qa = new Q().setFromEuler(new THREE.Euler(0, a, 0));
      const side = u < 0 ? -1 : 1, kk = Math.abs(u) * 2;
      pa.lerp(v3.set(side * H * (0.14 + 0.3 * kk), H * (0.1 + 0.2 * kk) + bob * 0.5, -H * (0.12 + 0.04 * kk)), wingK);
      qa.slerp(new Q().setFromEuler(new THREE.Euler(0, side * 0.35, side * (0.25 + 0.55 * kk))), wingK);
      pa.applyQuaternion(fq);
      pa.multiplyScalar(gs); o.m.position.copy(f.chest).add(pa); o.m.quaternion.copy(fq).multiply(qa); o.m.scale.setScalar(gs);
      if (o.sh) shieldPlace(o, shK);
    });
    const chg = charge ? ease((t - charge.t0) / charge.ms) : 0;
    PCOL.k.value = (1 + 0.8 * roar + 1.2 * chg) * (tx && tx.n === 2 && tx.dim < 1 ? Math.max(0.15, tx.dim) : 1);
    // the chest core: a slow heartbeat, blazing in a charge
    const beat = 0.5 + 0.5 * Math.sin(t * Math.PI * 2 / 1.2);
    core.position.copy(f.chest).addScaledVector(f.back, -H * 0.05);
    core.scale.setScalar((0.85 + 0.25 * beat + 0.4 * roar + 1.2 * chg) * gs);
    coreLight.position.copy(core.position); coreLight.intensity = (8 + 10 * beat + 30 * roar + 60 * chg) * (H / 8) * (tx && tx.n === 2 ? tx.dim : 1);
    coreM.opacity = 0.9 * (tx && tx.n === 2 ? tx.dim : 1);
    if (charge && Math.random() < dt * 40) K.fx.suck(core.position, 6, 2, looksHex(), 0.5, 0.22);
    sigilM.uniforms.uT.value = t; sigilM.uniforms.uK.value = 0.45 + 0.4 * chg + (clash ? 0.3 : 0);
    // phase 3: the cape and the wheel
    if (p3.on) {
      p3.cape.visible = gv && Math.abs(gs - 1) < 0.002 && p3.capeMode !== 'hidden';   // a cutscene that shrinks or flings him (Doom): the cloth can't follow, so it waits
      if (p3.capeMode !== 'hidden' && p3.cape.visible) capeFrame(t, lastT == null ? 0 : Math.min(1 / 12, t - lastT), f);
      const W = p3.wheel;
      W.scale.setScalar(gs); W.position.copy(f.chest).addScaledVector(f.back, H * (p3.assemble != null ? 0.3 : 0.2) * gs).addScaledVector(f.up, H * 0.06 * gs);
      v1.copy(f.back).setY(0).normalize().negate(); v2.set(0, 1, 0); v3.crossVectors(v2, v1);
      W.quaternion.setFromRotationMatrix(mtx.makeBasis(v3, v2, v1));
      p3.outerHome.rotation.z = t * (0.22 + chg * 2); p3.innerHome.rotation.z = -t * (0.35 + chg * 2);
      W.updateMatrixWorld(true);
      p3.lineM.opacity = 0.7 * p3.lineK; p3.edgeCol.copy(RED).lerp(GOLD, p3.edgeK);
      // the cutscene's assembly: the first 8 segments fly off his back from where the wings were, the rest grow in place
      const assembleAt = (o, idx, home, hq) => {
        const side = idx % 2 ? 1 : -1, kk = Math.floor((idx % 8) / 2) / 3;
        const start = v3.copy(f.chest).addScaledVector(f.right, -side * H * (0.12 + 0.22 * kk)).addScaledVector(f.back, H * (0.2 + 0.05 * kk)).addScaledVector(f.up, H * (0.12 - 0.14 * kk));   // clear of his pauldrons
        const pp = ease((p3.assemble - idx * 0.08) / 0.6);
        o.m.position.copy(start).lerp(home, pp).addScaledVector(f.back, Math.sin(Math.PI * pp) * H * 0.12);
        o.m.quaternion.copy(hq).multiply(q1.setFromEuler(new THREE.Euler(0, 0, (1 - pp) * 3.5)));
        o.m.scale.setScalar(idx < 8 ? 1 : Math.max(0.001, pp));
      };
      p3.outer.forEach((o, i) => { if (o.fly) return; o.slot.getWorldPosition(o.m.position); o.slot.getWorldQuaternion(o.m.quaternion); o.m.scale.setScalar(gs); o.m.visible = gv; if (p3.assemble != null) assembleAt(o, i, o.m.position.clone(), o.m.quaternion.clone()); if (o.sh) shieldPlace(o, shK); });
      p3.inner.forEach((o, j) => { o.slot.getWorldPosition(o.m.position); o.slot.getWorldQuaternion(o.m.quaternion); o.m.scale.setScalar(gs); o.m.visible = gv; if (p3.assemble != null) assembleAt(o, 12 + j, o.m.position.clone(), o.m.quaternion.clone()); });
    }
    if (tx) sweepSet(tx.sweep || 0);
    volleyFrame(t);
    flyFrame(t, f);
    portalFrame(t, dt);
    if (crown) crown.frame(t, dt);
    courtFrame(t, fdt);
    swarmFrame(t, dt);
    if (!clash) cutFrame(t);
    lastT = t;
  }
  function apply(s) {
    lastS = s;
    if (crown) crownSync(s);
    // the Clash's push from the rules: the contact point follows it
    if (clash && s.b && s.b.clash && !clash.end) clash.pos = s.b.clash.pos;
  }

  // ---------- anchors ----------
  function anchor(key, out) {
    if (!ready) { if (key === 'core' || key === 'body') return out.set(HOME.x, H * 0.6, HOME.z); if (key === 'head') return out.set(HOME.x, H, HOME.z); return null; }
    if (crown && key.startsWith('packet:') && crown.at(key.slice(7), out)) return out.setY(out.y + 1.4);   // a Crown sword's word rides above it
    if (key === 'core') return out.copy(core.position);
    if (key === 'body') return bones.Hips.getWorldPosition(out);
    if (key === 'head') return bones.Head.getWorldPosition(out).setY(out.y + 1.5);
    return null;
  }
  function worldOf(at, out) { if (crown && at && at.startsWith('crown:') && crown.at(at.slice(6), out)) return out; return anchor(at === 'head' ? 'head' : at === 'body' ? 'body' : 'core', out); }
  function attacker(attack, owner, out) { if (!ready) return out.set(HOME.x, H * 0.7, HOME.z); return attack === 'panels' || attack === 'panel' ? out.copy(core.position) : bladeAt(0.8, out); }
  const subjects = { core: new V(), head: new V(), body: new V() };
  function subj() { anchor('core', subjects.core); anchor('head', subjects.head); anchor('body', subjects.body); return subjects; }

  // ---------- his own camera shots (sb-cam.js runs them through CamDirector) ----------
  // the Clash's wide shot once it's over: pulled back, following him
  const clashWide = (o, p) => { o.look.set(0, 6.2, p.z - 0.8); anchor('core', v2); o.look.lerp(v2.setY(Math.max(6.2, v2.y - 2)), 0.55); o.pos.copy(o.look).add(v3.set(-31, 4, 16).multiplyScalar(1.3)); };
  // a low look past Art's bot up at him, from back along the line and out to the bot's right (the game shot's side): the
  // camera a little under the bot and aimed low, so the bot sits at the left, above the typing box and clear of it, and
  // his head stays under the HP bar
  function lowPast(o, back, side) {
    ctx.bot.at(v4); anchor('core', v2); v3.copy(v4).sub(v2).setY(0).normalize();
    o.pos.copy(v4).addScaledVector(v3, back).add(bv.set(v3.z * side, 0, -v3.x * side)); o.pos.y = Math.max(1.2, v4.y - 1);
    o.look.copy(v2).lerp(v4, 0.3); o.look.y = 5;
  }
  const camShots = {
    // a block (in place of the stock dodge shot, Gid, 3 Dec 2026: "fix the views"): the stock one sat 15 units off the bot's
    // right, where his panels flew back through the lens, then went side on with him behind the chat and camera slot. This
    // stays on the game shot's side of the line: a tighter look over the bot's right shoulder in slow motion, the bot at the
    // lower left and him in the middle with the blow coming down on it, then easing back out
    dodge: { pri: 3, parts: [
      { len: 0.7, cut: 1, slow: 0.5, fov: 40, omega: 8, pose: (c, o) => lowPast(o, 16 + c.u, 11) },   // far enough back that the bot's shield bubble stays in the frame
      { len: 0.6, fov: 42, omega: 4, pose: (c, o) => lowPast(o, 18 + 2 * c.u, 12) },
    ] },
    // a big hit (in place of the stock hero shot, which sat 4 units behind the bot and filled the frame with it and its
    // shield, Gid, 3 Dec 2026: "fix the views"): the same low look past the bot, a beat closer, as the shot lands on him
    hero: { pri: 1.5, parts: [
      { len: 0.55, cut: 1, slow: 0.45, fov: 42, omega: 10, pose: (c, o) => lowPast(o, 9 - c.u, 8.5) },
      { len: 0.7, omega: 4, fov: 42, pose: (c, o) => lowPast(o, 11 + c.u, 9.5) },
    ] },
    // a won Clash's cut on action (Gid picked it, 3 Dec 2026): close on Art's bot from in front, his sword out of the frame,
    // over the breaking point and the snap; then wide as the crescent hits him, the sword already spinning out of his hand
    svClashCut: { pri: 5, free: true, duringThreat: true, now: true, parts: [
      { len: BRK + 0.3, cut: 1, fov: 34, omega: 9, pose: (c, o) => { ctx.bot.at(v4); if (clash && clash.two) { o.look.copy(v4).lerp(clash.contact, 0.5); o.pos.copy(v4).add(v3.set(-19, 1, 2)); return; } o.look.copy(v4).add(v3.set(0, 1.1, -1.0)); o.pos.copy(v4).add(v3.set(-8.6, 0.9, -7.0)); } },   // the double Clash's: behind the bot, looking up its blade at the lock   // tight on the bot and the hilt: the contact and his sword are above the frame
      // held on until the sword is back in his hand, and looking partway to the sword so the frame holds both him and it
      { len: 3.2, cut: 1, fov: 40, omega: 2.5, pose: (c, o) => { clashWide(o, clash && clash.contact ? clash.contact : v4.set(0, 8.6, 3.2)); if (sw) { o.look.lerp(v2.copy(sw.position).setY(Math.max(4, sw.position.y)), 0.4); o.pos.copy(o.look).add(v3.set(-31, 4, 16).multiplyScalar(1.4)); } } },
    ] },
    // the double Clash's second lock: side on and wide, him on the left with his sword in the near portal, the bot and the far
    // portal above it on the right, clear of the chat
    // side on and wide: him on the left with his sword in the near portal, the bot and the far portal on the right, clear of
    // the chat (the portals lean toward this camera so they read as open rings)
    svClash2: { pri: 3.7, free: true, duringThreat: true, fov: 42, len: 7, omega: 3, pose: (c, o) => { const a = clash && clash.Pe ? clash.Pe : v4.set(0, 11, 22); anchor('core', v2); o.look.set(0, 6.5, (v2.z + a.z) / 2 + 2); o.pos.copy(o.look).add(v3.set(-40, -0.5, 0)); } },   // level with the bot, so it sits clear above the Clash bar
    // the charge: low and close on the core as it blazes
    svCharge: { pri: 2, fov: 40, len: 1.6, omega: 3, pose: (c, o) => { anchor('core', o.look); o.pos.copy(o.look).add(v4.set(5, -3, 11)); } },
    // the Clash: side on at the contact point, both blades in the frame
    // the Clash: from Art's side and a little behind, low, so his blade comes down from the left and the bots' blade
    // comes up from the right, clear of the typing box
    svClash: { pri: 3.6, free: true, duringThreat: true, fov: 40, len: 10.5, omega: 2.5, pose: (c, o) => { const p = clash && clash.contact ? clash.contact : v4.set(0, 8.6, 3.2); const pin = clash && !clash.end ? 1 - 0.14 * clamp((tNow - clash.t0 - clash.inMs) / clash.len, 0, 1) : 1; o.look.set(0, 6.2, p.z - 0.8); if (clash && clash.end) { anchor('core', v2); o.look.lerp(v2.setY(Math.max(6.2, v2.y - 2)), 0.55); } o.pos.copy(o.look).add(v3.set(-31, 4, 16).multiplyScalar(clash && clash.end ? 1.3 : pin)); } },
  };

  function reset() { if (court.on) courtReset(true); stand.copy(HOME); sigilAt.copy(HOME); svel.set(0, 0, 0); foot.next = 0; foot.lx = foot.lz = 0; foot.clip = null; lunge = null; shove = 0; busyUntil = 0; shieldDown(0, true); clash2Off(); disarm = null; clashAim = null; clashDir = null; clashArm = false; clashW = 0; swarmOff(); dead = false; deadT = 0; atk = null; volley = null; charge = null; clash = null; knock = null; queue = []; group.position.copy(HOME); if (boss) group.position.y = 0; idle(tNow); clearLodged(); for (const P of portals) { P.job = null; P.c.visible = P.wg.visible = P.st.visible = false; } }
  function dispose() { if (ctx.clipping) ctx.clipping(false); ctx.bot.hold(null); clearLodged(); }
  group.position.copy(HOME);
  const api = { group, props, update, event, apply, anchor, worldOf, attacker, subj, reset, dispose, shots: camShots,
    height: H, width: 24, focus: new V(HOME.x, H * 0.55, HOME.z), face: 'core', killFlash: 0.3, killShed: '#ffc15a',
    // the game shot (Gid, 3 Dec 2026: "fix the views"): further back, aimed lower so his head stays under the HP bar, and well
    // off the bot's shoulder so the bot sits out to his left instead of in front of him; Art's shots drawn at a little over
    // half width to suit
    shotScale: 0.55, camBack: 8, camSide: 12, gameY: H * 0.42, botBox: [-0.8, -0.38, -0.25, 0.05],
    // the Clash quiets the fight's shots: the blades are the only thing happening
    quiet: () => !!clash && (!clash.end || tNow - clash.end < (clash.won ? BRK + 0.3 : 0.6)),   // no shots from the bots while the blades are locked; they open up again once it breaks
    // for tools: one frame of the Clash's moving parts, to check the motion for pops (tools/superboss/sv_motion.py)
    trace: () => { if (!ready) return null; const r3 = v => v.toArray().map(x => +x.toFixed(3)); return { t: +tNow.toFixed(4), g: r3(group.position), hips: r3(bones.Hips.getWorldPosition(new V())), tip: r3(bladeAt(1, new V())), grip: r3(gp), btip: r3(bladeG.localToWorld(new V(0, BLEN, 0))), bot: r3(ctx.bot.at(new V())), cam: r3(ctx.camPos), clip: track.name, ct: acts[track.name] ? +acts[track.name].time.toFixed(3) : null, w: +clashW.toFixed(3), dis: disarm ? (disarm.back ? (tNow < disarm.back ? 'wait' : 'back') : 'fly') : null, ph: clash ? (clash.end ? (clash.won ? 'won' : 'lost') : 'push') : null, sw: swarm ? swarm.mode : null }; },
    // for tools: where his sword hand and blade are in a clip at a time, standing at the Clash spot (relative to the floor under him)
    // for tools: which way his shoulders and hips face in a clip at a time (degrees off straight at Art, + turns his chest to
    // the camera's right), and the clip names and lengths
    clipList: () => Object.keys(clips).map(n => [n, +clips[n].duration.toFixed(2)]),
    // tools: Mixamo clips (converted to keyframe JSON) added to his mixer, their hip travel scaled to his size, and a held pose
    addClips,
    dbgHold: (n, ct) => { dbgHold = n ? { n, ct } : null; },
    facing: (name, ct) => { if (!ready || !acts[name]) return null; const keep = group.position.clone(); for (const n in acts) acts[n].setEffectiveWeight(0); acts[name].time = ct; acts[name].setEffectiveWeight(1); mixer.update(0); boss.updateMatrixWorld(true);
      const yawOf = (a, b) => { const l = bones[a].getWorldPosition(new V()), r = bones[b].getWorldPosition(new V()); return +(Math.atan2(-(r.z - l.z), r.x - l.x) * 180 / Math.PI).toFixed(1); };
      const r = { sh: yawOf('LeftArm', 'RightArm'), hip: yawOf('LeftUpLeg', 'RightUpLeg') }; group.position.copy(keep); return r; },
    probe: (name, ct) => { if (!ready || !acts[name]) return null; const keep = group.position.clone(); group.position.copy(CL.boss); for (const n in acts) acts[n].setEffectiveWeight(0); acts[name].time = ct; acts[name].setEffectiveWeight(1); mixer.update(0); boss.updateMatrixWorld(true); const cw = clashW; clashW = 0; placeSword(); clashW = cw; const sh = bones.RightArm.getWorldPosition(new V()), hd = bones.RightHand.getWorldPosition(new V()); const r = { arm: +Math.atan2(hd.z - sh.z, hd.y - sh.y).toFixed(3), sh: sh.toArray().map(x => +x.toFixed(2)), grip: gp.toArray().map(x => +x.toFixed(2)), mid: bladeAt(0.5, new V()).toArray().map(x => +x.toFixed(2)), tip: bladeAt(1, new V()).toArray().map(x => +x.toFixed(2)) }; group.position.copy(keep); return r; },
    courtShow: on => { court.group.visible = !!on; },
    detail: d => courtDetail(d),   // the scene's adaptive quality (sb-scene.js setDetail)   // tools: the court off, to measure what it costs
    cineParts: () => [sw, core, p3.wheel, p3.cape, ...panels.map(o => o.m), ...p3.outer.map(o => o.m), ...p3.inner.map(o => o.m)].filter(Boolean),
    loaded, txLen: n => TX_LEN[n] || 0, info: () => ({ ready, look, t: tNow, shield: !!shield, tx: tx ? { n: tx.n, e: +(tNow - tx.t0).toFixed(2) } : null, anim: track.name, atk: atk && atk.kind, clash: clash ? { pos: clash.pos, end: !!clash.end } : null, flying: flying.length, portals: portals.filter(p => p.job).length, lodged: lodged.length, stand: stand.toArray().map(x => +x.toFixed(2)), txBase: txBase.toArray().map(x => +x.toFixed(1)), gpos: group.position.toArray().map(x => +x.toFixed(1)), yaw: +boss.rotation.y.toFixed(2), knock: knock ? { rise: !!knock.rise } : null, kn: lastS && lastS.b ? lastS.b.knocked : null, foot: foot.clip }) };
  return api;
};
