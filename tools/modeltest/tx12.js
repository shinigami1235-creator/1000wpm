// Sovereign Protocol, phase 1 to 2 (Gid, 2 Dec 2026): 7.0 s, the beats below on the first 4.8 s cut (see STRETCH).
//   0.0-1.0  he raises the blade and drives it into the floor; a ring runs out from it (front, low)
//   1.0-2.1  his cyan lines flicker and go out (close on his chest and head); slow dips, under 3 a second
//   2.1-3.0  red floods out from his chest through every line and up the blade (pulling back)
//   3.0-3.5  the panels snap back into wings, cyan to red (from behind, high)
//   3.5-4.8  low hero shot: the roar
// firewall.html?sb=1&ph=2&tx12=1 loads it (phase 2's red sword and wings, run backwards to phase 1 at the start);
// window.__txFrame(t, fromStart) poses, steps and draws one moment, as for tx23.js.
export function setupTx12({ T, scene, boss, bossH, mixer, anims, cam, comp, sbU, makeSwordMat }) {
  // Gid, 2 Dec: "extend it a bit, happened too fast". Every beat below is written on the first 4.8 s cut; STRETCH maps
  // the real clock onto it: the plant 1.0 to 1.3 s, the lines going out 1.1 to 1.7 s, the red 0.9 to 1.4 s, the roar 1.3 to 1.75 s.
  const LEN = 7.0;
  const STRETCH = [[0, 0], [1.3, 1.0], [3.0, 2.1], [4.4, 3.0], [5.0, 3.35], [5.25, 3.5], [7.0, 4.8]];
  const remap = t => { for (let i = 1; i < STRETCH.length; i++) { const [a, oa] = STRETCH[i - 1], [b, ob] = STRETCH[i];
    if (t <= b) return oa + (ob - oa) * cl((t - a) / (b - a)); } return 4.8; };
  if (window.__sbTrail) window.__sbTrail.visible = false;   // the swing trail lags behind the blade into the roar hold, so it stays off here
  const cl = x => Math.max(0, Math.min(1, x)), ease = x => x * x * (3 - 2 * x), k = (t, a, b) => cl((t - a) / (b - a));
  const back = x => { const c = 1.9; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };   // a snap that overshoots a touch
  let chest; boss.traverse(o => { if (o.isBone && /Spine2$/.test(o.name)) chest = o; });
  // ---------- the clips ----------
  let cur = null;
  const pose = (name, ct) => {
    if (name !== cur) { mixer.stopAllAction(); mixer.clipAction(T.AnimationClip.findByName(anims, name)).reset().play(); cur = name; window.__curAnim = name; }
    mixer.setTime(ct);
  };
  const posAt = t => {
    if (t < 1.0) return ['Attack', 0.6 + 0.8 * ease(k(t, 0, 1.0))];
    if (t < 3.5) return ['Attack', 1.4 + 0.08 * k(t, 1.0, 3.5)];
    if (t < 4.1) return ['Skill_01', 0.55 * k(t, 3.5, 4.1)];
    return ['Skill_01', 0.55 + 0.05 * k(t, 4.1, 4.8)];
  };
  // ---------- the blade: cyan, turning red from the hilt up ----------
  const inner = window.__inner, red = inner.children[0];
  const cyan = red.clone(true); inner.add(cyan);
  const cyanPlane = new T.Plane(), redPlane = new T.Plane();
  const mC = makeSwordMat(false, false); mC.clippingPlanes = [cyanPlane];
  cyan.traverse(o => { if (o.isMesh) o.material = mC; });
  red.traverse(o => { if (o.isMesh) { o.material.clippingPlanes = [redPlane]; o.material.needsUpdate = true; } });
  const sweepBlade = s => {
    red.updateMatrixWorld(true);
    const hilt = red.localToWorld(new T.Vector3(0, -1.0, 0)), tip = red.localToWorld(new T.Vector3(0, 1.0, 0));
    const ax = tip.clone().sub(hilt).normalize(), P = hilt.clone().lerp(tip, s);
    redPlane.setFromNormalAndCoplanarPoint(ax.clone().negate(), P);
    cyanPlane.setFromNormalAndCoplanarPoint(ax, P);
  };
  // ---------- colours: phase 1's cyan to phase 2's red ----------
  const C1 = new T.Color('#3dfcff'), W1 = new T.Color('#c8ffff'), C2 = new T.Color('#ff3a4a'), W2 = new T.Color('#ffd0d0');
  // the panels change with the wing snap; the chest core and its light change when the red starts there
  const setCol = x => { const { CY, WH } = window.__sbCol; CY.copy(C1).lerp(C2, x); WH.copy(W1).lerp(W2, x); };
  const setCore = (x, dim) => { const sc = window.__sbCore; if (!sc) return;
    sc.core.material.color.copy(W1).lerp(W2, x); sc.coreGlow.color.copy(C1).lerp(C2, x);
    sc.coreGlow.intensity *= dim; sc.core.material.opacity = 0.9 * dim; };
  // the lines cut out and come back weaker, three times, then stay out; each state holds at least 0.13 s (under 3 a second)
  const FL = [[1.2, 0.03], [1.36, 0.65], [1.54, 0.03], [1.7, 0.3], [1.84, 0.02]];
  const flick = t => { let v = 1; for (const [at, to] of FL) { const u = cl((t - at) / 0.035); v = v + (to - v) * u; } return v; };
  // ---------- the ring where the blade bites the floor ----------
  const ringM = new T.MeshBasicMaterial({ color: '#3dfcff', transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
  const ring = new T.Mesh(new T.RingGeometry(0.92, 1, 96), ringM); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03; ring.frustumCulled = false; scene.add(ring);
  const ring2 = ring.clone(); ring2.material = ringM.clone(); scene.add(ring2);
  const ringAt = t => {
    const tip = red.localToWorld(new T.Vector3(0, 1.0, 0)); ring.position.x = ring2.position.x = tip.x; ring.position.z = ring2.position.z = tip.z;
    const u = k(t, 0.92, 1.7), u2 = k(t, 1.02, 1.9);
    ring.scale.setScalar(bossH * (0.04 + 0.7 * (1 - Math.pow(1 - u, 3)))); ringM.opacity = u > 0 && u < 1 ? 0.8 * (1 - u) : 0;
    ring2.scale.setScalar(bossH * (0.03 + 0.45 * (1 - Math.pow(1 - u2, 3)))); ring2.material.opacity = u2 > 0 && u2 < 1 ? 0.55 * (1 - u2) : 0;
  };
  // ---------- the camera ----------
  const bh = bossH, V3 = (x, y, z) => new T.Vector3(x * bh, y * bh, z * bh);
  const SHOTS = [
    [0.0, 1.0, V3(0.42, 0.5, 2.1), V3(0.36, 0.47, 1.85), V3(0, 0.48, 0), 42],
    [1.0, 2.1, V3(0.2, 0.45, 0.95), V3(0.17, 0.46, 0.82), V3(0, 0.5, 0), 40],
    [2.1, 3.0, V3(0.25, 0.42, 1.0), V3(0.35, 0.4, 1.4), V3(0, 0.45, 0), 42],
    [3.0, 3.5, V3(-0.55, 0.62, -0.95), V3(-0.5, 0.6, -1.02), V3(0, 0.6, 0), 46],
    [3.5, 4.9, V3(0.18, 0.16, 1.85), V3(0.15, 0.17, 1.6), V3(0, 0.56, 0), 44],
  ];
  const camAt = t => {
    const s = SHOTS.find(x => t >= x[0] && t < x[1]) || SHOTS[SHOTS.length - 1], u = ease(k(t, s[0], s[1]));
    cam.position.copy(s[2]).lerp(s[3], u); cam.fov = s[5]; cam.updateProjectionMatrix(); cam.lookAt(s[4]);
  };
  // ---------- one moment ----------
  const apply = real => {
    const t = remap(real);
    const [name, ct] = posAt(t); pose(name, ct);
    if (window.__placeSword) { window.__placeSword(); window.__applyGrip(); }
    if (chest) { boss.updateMatrixWorld(true); sbU.uChestY.value = chest.getWorldPosition(new T.Vector3()).y; }
    // the cyan dips three times, deeper each time, then goes out; the red floods in from the chest
    sbU.uSeamK.value = flick(t);
    sbU.uRedK.value = ease(k(t, 2.1, 3.0));
    window.__p12 = back(k(t, 3.0, 3.35));
    setCol(ease(k(t, 3.0, 3.35)));
    window.__sbUpdate(real);
    // the core light and the panels dim with the lines, so nothing cyan is left lit when they go out
    const dim = t < 2.1 ? sbU.uSeamK.value : Math.max(0.03, ease(k(t, 2.1, 2.5)));
    setCore(ease(k(t, 2.1, 2.4)), dim);
    if (window.__panK) window.__panK.value *= t < 3.0 ? Math.max(0.15, sbU.uSeamK.value) : 1;
    sweepBlade(ease(k(t, 2.35, 2.85)));
    ringAt(t);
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
