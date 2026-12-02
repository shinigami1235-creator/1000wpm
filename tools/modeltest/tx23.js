// Sovereign Protocol, phase 2 to 3 (Gid, 2 Dec 2026): about 7.6 s.
//   0.0-1.4  he staggers and drops to his knees, still red, the panels still wings (front, easing in)
//   1.4-2.6  gold cracks out through his armour from the chest (close and low, pushing in)
//   2.6-4.3  the wing panels fly off his back and spin into the mandala one by one (from behind)
//   4.3-5.4  he rises; the cape throws itself open in a gust; the blade re-forms with the gold hilt (side on)
//   5.4-7.6  low hero shot: the wheel turning behind him, the roar, then back to the fight
// firewall.html?sb=1&ph=3&tx=1 loads it; window.__txFrame(t, fromStart) poses, steps and draws one moment.
export function setupTx({ T, boss, bossH, mixer, anims, cam, comp, p3, sbU, makeSwordMat }) {
  const LEN = 7.6;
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
    if (t < 4.3) return ['Dead', 1.8];
    if (t < 5.4) return ['Arise', 0.75 + 1.06 * ease(k(t, 4.3, 5.4))];
    if (t < 6.0) return ['Skill_01', 0.55 * k(t, 5.4, 6.0)];
    if (t < 7.0) return ['Skill_01', 0.55];
    return ['Skill_01', 0.55 + 0.5 * k(t, 7.0, 7.6)];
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
    [1.4, 2.6, V3(0.2, 0.32, 1.0), V3(0.17, 0.33, 0.86), V3(0, 0.36, 0), 40],
    [2.6, 4.3, V3(-0.95, 0.55, -1.05), V3(-0.72, 0.6, -1.25), V3(0, 0.46, -0.1), 42],
    [4.3, 5.4, V3(1.55, 0.55, 0.35), V3(1.45, 0.55, 0.15), V3(0, 0.5, -0.1), 44],
    [5.4, 7.7, V3(0.18, 0.16, 1.85), V3(0.15, 0.17, 1.6), V3(0, 0.56, 0), 44],
  ];
  const camAt = t => {
    const s = SHOTS.find(x => t >= x[0] && t < x[1]) || SHOTS[SHOTS.length - 1], u = ease(k(t, s[0], s[1]));
    cam.position.copy(s[2]).lerp(s[3], u); cam.fov = s[5]; cam.updateProjectionMatrix(); cam.lookAt(s[4]);
  };
  // ---------- one moment ----------
  p3.ctl.keep = true;
  const apply = t => {
    const [name, ct] = posAt(t); pose(name, ct);
    if (window.__placeSword) { window.__placeSword(); window.__applyGrip(); }
    sbU.uGoldK.value = ease(k(t, 1.6, 3.6));
    if (chest) { boss.updateMatrixWorld(true); sbU.uChestY.value = chest.getWorldPosition(new T.Vector3()).y; }
    boss.traverse(o => { if (o.isMesh && o.material.envMap) o.material.envMapIntensity = 0.08 + 0.34 * ease(k(t, 2.3, 3.1)); });
    p3.ctl.assemble = Math.max(0, t - 2.6);
    p3.ctl.edgeK = ease(k(t, 2.6, 4.6)); p3.ctl.lineK = ease(k(t, 4.0, 5.0));
    p3.ctl.cape = t < 4.6 ? 'hidden' : 'burst'; p3.ctl.gust = t < 4.6 ? 0 : 1 - ease(k(t, 4.7, 5.9));
    window.__sbUpdate(t);
    sweepBlade(ease(k(t, 4.9, 5.5)));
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
