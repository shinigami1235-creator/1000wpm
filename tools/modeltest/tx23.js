// Sovereign Protocol, phase 2 to 3 (Gid, 2 Dec 2026): 8 s.
//   0.0-1.4  he staggers and drops to his knees, still red, the panels still wings (front, easing in)
//   1.4-3.6  still red and kneeling, the wing panels fly off his back and the mandala takes shape (from behind)
//   3.6-4.6  he rises with the wheel behind him (from the back)
//   4.6-8.0  low hero shot: he screams; gold magic circles and a column of light close over him (5.2-5.8);
//            as they fade he's still screaming, fully changed: gold armour, the cape blowing open, the gold-hilted blade
// firewall.html?sb=1&ph=3&tx=1 loads it; window.__txFrame(t, fromStart) poses, steps and draws one moment.
export function setupTx({ T, scene, boss, bossH, mixer, anims, cam, comp, p3, sbU, makeSwordMat }) {
  const LEN = 8.0, SWAP = 5.8;
  const cl = x => Math.max(0, Math.min(1, x)), ease = x => x * x * (3 - 2 * x), k = (t, a, b) => cl((t - a) / (b - a));
  let chest; boss.traverse(o => { if (o.isBone && /Spine2$/.test(o.name)) chest = o; });
  // ---------- the clips ----------
  let cur = null;
  const pose = (name, ct) => {
    if (name !== cur) { mixer.stopAllAction(); mixer.clipAction(T.AnimationClip.findByName(anims, name)).reset().play(); cur = name; window.__curAnim = name; }
    mixer.setTime(ct);
  };
  const posAt = t => {
    if (t < 1.4) return ['Dead', 0.95 + 0.85 * ease(k(t, 0, 1.4))];
    if (t < 3.6) return ['Dead', 1.8];
    if (t < 4.6) return ['Arise', 0.75 + 1.06 * ease(k(t, 3.6, 4.6))];
    if (t < 5.2) return ['Skill_01', 0.55 * k(t, 4.6, 5.2)];
    if (t < 7.2) return ['Skill_01', 0.55];
    return ['Skill_01', 0.55 + 0.5 * k(t, 7.2, 8.0)];
  };
  // ---------- the blade: the red one, and the gold-hilted one revealed from the hilt up ----------
  const inner = window.__inner, gold = inner.children[0];
  const red = gold.clone(true); inner.add(red);
  const goldPlane = new T.Plane(), redPlane = new T.Plane();
  const mRed = makeSwordMat(true, false); mRed.clippingPlanes = [redPlane];
  red.traverse(o => { if (o.isMesh) o.material = mRed; });
  gold.traverse(o => { if (o.isMesh) { o.material.clippingPlanes = [goldPlane]; o.material.needsUpdate = true; } });
  const sweepBlade = s => {
    gold.updateMatrixWorld(true);
    const hilt = gold.localToWorld(new T.Vector3(0, -1.0, 0)), tip = gold.localToWorld(new T.Vector3(0, 1.0, 0));
    const ax = tip.clone().sub(hilt).normalize(), P = hilt.clone().lerp(tip, s);
    goldPlane.setFromNormalAndCoplanarPoint(ax.clone().negate(), P);   // gold from the hilt up to P
    redPlane.setFromNormalAndCoplanarPoint(ax, P);                     // red from P to the tip
  };
  // ---------- the camera ----------
  const bh = bossH, V3 = (x, y, z) => new T.Vector3(x * bh, y * bh, z * bh);
  const SHOTS = [
    [0.0, 1.4, V3(0.3, 0.55, 1.7), V3(0.26, 0.5, 1.5), V3(0, 0.42, 0), 40],
    [1.4, 3.6, V3(-0.95, 0.55, -1.05), V3(-0.72, 0.6, -1.25), V3(0, 0.46, -0.1), 42],
    [3.6, 4.6, V3(0.7, 0.48, -1.6), V3(0.58, 0.46, -1.45), V3(0, 0.55, 0), 44],
    [4.6, 8.1, V3(0.18, 0.16, 1.85), V3(0.15, 0.17, 1.6), V3(0, 0.56, 0), 44],
  ];
  // ---------- the change: three gold magic circles and a column of light close over him, then let go ----------
  const circMat = () => new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide,
    uniforms: { uK: { value: 0 }, uT: { value: 0 } },
    vertexShader: 'varying vec2 vU; void main(){ vU = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uK, uT; varying vec2 vU;
      float ring(float r, float c, float w){ return 1.0 - smoothstep(w * 0.5, w, abs(r - c)); }
      void main(){ float r = length(vU), a = atan(vU.y, vU.x);
        float l = ring(r, 0.95, 0.025) + ring(r, 0.78, 0.015) + ring(r, 0.5, 0.012);
        float runes = ring(r, 0.865, 0.07) * step(0.55, fract((a + uT * 0.8) * 30.0 / 6.2832)) * step(0.3, fract((a + uT * 0.8) * 7.0 / 6.2832));
        float star = 0.0; for (int i = 0; i < 8; i++) { float th = float(i) * 0.7854 - uT * 0.5; vec2 d = vec2(cos(th), sin(th)) * 0.78; vec2 e = vec2(cos(th + 2.356), sin(th + 2.356)) * 0.78 - d; vec2 p = vU - d; float h = clamp(dot(p, e) / dot(e, e), 0.0, 1.0); star += 1.0 - smoothstep(0.005, 0.012, length(p - e * h)); }
        vec3 c = vec3(1.0, 0.72, 0.3) * (l + runes * 0.8 + star * 0.55);
        gl_FragColor = vec4(c * uK * step(r, 1.0), 1.0); }` });
  const circles = [0.06, 0.48, 0.92].map((h, i) => { const m = new T.Mesh(new T.PlaneGeometry(bh * 1.25, bh * 1.25), circMat()); m.rotation.x = -Math.PI / 2; m.position.y = h * bh; m.frustumCulled = false; m.renderOrder = 20; scene.add(m); return m; });
  const colM = new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: { uK: { value: 0 }, uT: { value: 0 } },
    vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uK, uT; varying vec2 vU;
      void main(){ float streak = 0.75 + 0.25 * sin(vU.x * 62.83 + uT * 6.0) * sin(vU.x * 25.13 - uT * 3.0);
        float rise = 0.85 + 0.15 * sin(vU.y * 18.0 - uT * 9.0);
        float a = uK * mix(1.0, streak * rise, 0.18) * (1.0 - smoothstep(0.82, 1.0, vU.y)) * (0.75 + 0.25 * smoothstep(0.0, 0.08, vU.y));
        gl_FragColor = vec4(mix(vec3(1.0, 0.58, 0.16), vec3(1.0, 0.86, 0.58), vU.y * 0.5) * 0.95, a); }` });
  const column = new T.Mesh(new T.CylinderGeometry(bh * 0.46, bh * 0.52, bh * 1.25, 48, 1, true), colM); column.position.y = bh * 0.55; column.frustumCulled = false; column.renderOrder = 19; scene.add(column);
  const changeAt = t => {
    const inK = ease(k(t, 5.2, 5.7)), outK = 1 - ease(k(t, SWAP + 0.05, SWAP + 0.85));
    circles.forEach((m, i) => { const u = m.material.uniforms; u.uT.value = t; u.uK.value = inK * outK * 0.9;
      m.scale.setScalar(1.7 - 0.75 * inK + 0.15 * (1 - outK)); m.rotation.z = t * (i % 2 ? -0.9 : 0.7); m.visible = u.uK.value > 0.002; });
    colM.uniforms.uT.value = t; colM.uniforms.uK.value = ease(k(t, 5.35, 5.75)) * outK; column.visible = colM.uniforms.uK.value > 0.002;
    column.scale.set(1, 0.2 + 0.8 * ease(k(t, 5.3, 5.7)), 1);
  };
  const camAt = t => {
    const s = SHOTS.find(x => t >= x[0] && t < x[1]) || SHOTS[SHOTS.length - 1], u = ease(k(t, s[0], s[1]));
    cam.position.copy(s[2]).lerp(s[3], u); cam.fov = s[5]; cam.updateProjectionMatrix(); cam.lookAt(s[4]);
  };
  // ---------- one moment ----------
  p3.ctl.keep = true;
  const apply = t => {
    const [name, ct] = posAt(t); pose(name, ct);
    if (window.__placeSword) { window.__placeSword(); window.__applyGrip(); }
    const changed = t >= SWAP - 0.1;   // the cape, the blade and the reflections flip while the light covers him
    sbU.uGoldK.value = ease(k(t, 5.4, 5.75));   // the gold spreads out from his chest inside the rising light
    if (chest) { boss.updateMatrixWorld(true); sbU.uChestY.value = chest.getWorldPosition(new T.Vector3()).y; }
    boss.traverse(o => { if (o.isMesh && o.material.envMap) o.material.envMapIntensity = changed ? 0.42 : 0.08; });
    p3.ctl.assemble = Math.max(0, t - 1.5);
    p3.ctl.edgeK = ease(k(t, 1.5, 3.5)); p3.ctl.lineK = ease(k(t, 3.0, 3.8));
    p3.ctl.cape = t < SWAP - 0.1 ? 'hidden' : 'burst'; p3.ctl.gust = t < SWAP - 0.1 ? 0 : 1 - ease(k(t, SWAP - 0.1, SWAP + 1.1));
    window.__sbUpdate(t);
    sweepBlade(changed ? 1 : 0);
    changeAt(t);
    camAt(t);
  };
  let last = -1;
  window.__txFrame = (t, fromStart) => {
    if (fromStart || t < last) { for (let s = 0; s < t - 1e-6; s += 1 / 24) apply(s); }
    apply(t); last = t; comp.render(); return true;
  };
  window.__txLen = LEN;
  return { LEN };
}
