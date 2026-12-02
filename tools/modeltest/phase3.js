// Firewall phase 3 (Gid, 2 Dec 2026): the final form. Gold armour with blue seams (done in firewall.html's boss
// shader), a red cape, and the old panels re-made in gold and red as a mandala wheel turning behind his back.
// Attacks (atk=1): segments of the wheel fly off at the party and come back, and gold magic circles open over the
// stage and shoot weapons down at the bots. The weapons are the Cyberblade of Aetherlight in its three looks (cyan
// grid, red, red with the gold hilt); add more models to WEAPONS as they come.
export async function setupPhase3({ T, scene, boss, bossH, bots, q, loader, swordMat }) {
  const B = {}; boss.traverse(o => { if (o.isBone) { const m = o.name.match(/(Hips|Spine2|Spine1|Spine|Neck|LeftShoulder|RightShoulder|LeftArm|RightArm|LeftUpLeg|RightUpLeg|LeftLeg|RightLeg|LeftFoot|RightFoot)$/); if (m && !B[m[1]]) B[m[1]] = o; } });
  const P = n => B[n].getWorldPosition(new T.Vector3());
  const RED = new T.Color('#ff2a3a'), GOLD = new T.Color('#ffc15a'), BLUE = new T.Color('#4a8cff'), edgeCol = GOLD.clone();
  const frame = () => {
    const ls = P('LeftArm'), rs = P('RightArm'), neck = P('Neck'), sp = P('Spine1');
    const right = rs.clone().sub(ls), up = neck.clone().sub(sp).normalize();
    const back = new T.Vector3().crossVectors(right, up).normalize();
    return { ls, rs, neck, chest: P('Spine2'), up, back, right: right.normalize(), sw: rs.distanceTo(ls) };
  };

  // ---------- the cape: a verlet cloth pinned across the shoulders, kept off the body and legs ----------
  const NX = 9, NY = 15, capeL = bossH * 0.62;
  const capeGeo = new T.PlaneGeometry(1, 1, NX - 1, NY - 1);
  const capeM = new T.MeshStandardMaterial({ color: '#8a0d18', roughness: 0.55, metalness: 0.1, side: T.DoubleSide });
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
  const cape = new T.Mesh(capeGeo, capeM); cape.frustumCulled = false; scene.add(cape);
  // the phase 2 to 3 cutscene (tx23.js) drives these: the cape hidden, then burst open; a gust; the wheel assembling from
  // the phase 2 wings; its rings fading in; the panel edges going from red to gold
  const ctl = { cape: 'on', gust: 0, assemble: null, lineK: 1, edgeK: 1, keep: false };   // keep: a clip change doesn't reset the cape
  let burst = false, bunchNext = false;
  const N = NX * NY, pos = new Float32Array(N * 3), prev = new Float32Array(N * 3);
  const cons = []; const id = (x, y) => y * NX + x;
  const restH = capeL / (NY - 1);
  let restW = 0;
  const pin = f => {   // pin points: a shallow arc across the back of the shoulders
    const out = []; for (let x = 0; x < NX; x++) { const u = x / (NX - 1) - 0.5;
      const p = f.ls.clone().lerp(f.rs, 0.5).addScaledVector(f.right, u * f.sw * 1.25).addScaledVector(f.back, bossH * (0.1 + 0.03 * (1 - 4 * u * u))).addScaledVector(f.up, bossH * 0.01);
      out.push(p); } return out; };
  const colliders = () => {
    const c = []; const cap = (a, b, r) => c.push([P(a), P(b), r * bossH]);
    cap('Hips', 'Spine2', 0.085); cap('LeftUpLeg', 'LeftLeg', 0.075); cap('RightUpLeg', 'RightLeg', 0.075); cap('LeftLeg', 'LeftFoot', 0.06); cap('RightLeg', 'RightFoot', 0.06);
    return c; };
  const resetCloth = () => {
    boss.updateMatrixWorld(true); const f = frame(), pins = pin(f);
    restW = pins[0].distanceTo(pins[NX - 1]) / (NX - 1);
    const fold = bunchNext ? 0.06 : 1;   // a burst starts bunched up at the shoulders and the cloth throws itself open
    for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) { const p = pins[x].clone().addScaledVector(f.back, y * restH * (bunchNext ? 0.05 : 0.25)).addScaledVector(f.up, -y * restH * 0.95 * fold); p.toArray(pos, id(x, y) * 3); p.toArray(prev, id(x, y) * 3); }
    cons.length = 0;
    for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) {
      if (x < NX - 1) cons.push([id(x, y), id(x + 1, y), restW]);
      if (y < NY - 1) cons.push([id(x, y), id(x, y + 1), restH]);
      if (x < NX - 1 && y < NY - 1) { const d = Math.hypot(restW, restH); cons.push([id(x, y), id(x + 1, y + 1), d], [id(x + 1, y), id(x, y + 1), d]); }
      if (y < NY - 2) cons.push([id(x, y), id(x, y + 2), restH * 2]);
    }
  };
  const va = new T.Vector3(), vb = new T.Vector3(), vc = new T.Vector3(), seg = new T.Vector3();
  const stepCloth = (dt, t, pins, cols, back) => {
    const g = -2.4 * bossH * dt * dt, wind = bossH * (0.12 + 3.2 * ctl.gust) * dt * dt, lift = bossH * 1.6 * ctl.gust * dt * dt;
    for (let i = NX; i < N; i++) { const k = i * 3, y = Math.floor(i / NX);
      const w = wind * (0.6 + 0.4 * Math.sin(t * 2.3 + y * 0.5 + (i % NX) * 0.7)) * (y / NY);
      let vx = (pos[k] - prev[k]) * 0.985, vy = (pos[k + 1] - prev[k + 1]) * 0.985, vz = (pos[k + 2] - prev[k + 2]) * 0.985;
      const sp = Math.hypot(vx, vy, vz), cap = bossH * (2.2 + 4 * ctl.gust) * dt; if (sp > cap) { vx *= cap / sp; vy *= cap / sp; vz *= cap / sp; }
      prev[k] = pos[k]; prev[k + 1] = pos[k + 1]; prev[k + 2] = pos[k + 2];
      pos[k] += vx + back.x * w; pos[k + 1] += vy + g + back.y * w + lift * (y / NY); pos[k + 2] += vz + back.z * w; }
    for (let x = 0; x < NX; x++) { pins[x].toArray(pos, id(x, 0) * 3); pins[x].toArray(prev, id(x, 0) * 3); }
    for (let it = 0; it < 8; it++) {
      for (const [i, j, d] of cons) { va.fromArray(pos, i * 3); vb.fromArray(pos, j * 3); seg.subVectors(vb, va); const L = seg.length() || 1e-6, diff = (L - d) / L;
        const wi = i < NX ? 0 : 0.5, wj = j < NX ? 0 : 0.5, s = wi + wj; if (!s) continue;
        va.addScaledVector(seg, diff * wi / s); vb.addScaledVector(seg, -diff * wj / s); va.toArray(pos, i * 3); vb.toArray(pos, j * 3); }
      for (let i = NX; i < N; i++) { va.fromArray(pos, i * 3);
        for (const [a, b, r] of cols) { seg.subVectors(b, a); const tt = Math.max(0, Math.min(1, vc.subVectors(va, a).dot(seg) / seg.lengthSq())); vc.copy(a).addScaledVector(seg, tt);
          const d = va.distanceTo(vc); if (d < r) va.sub(vc).multiplyScalar(r / (d || 1e-6)).add(vc); }
        if (va.y < 0.02) va.y = 0.02; va.toArray(pos, i * 3); }
    }
  };
  const drawCloth = () => { const a = capeGeo.attributes.position; a.array.set(pos); a.needsUpdate = true; capeGeo.computeVertexNormals(); };

  // ---------- the mandala wheel ----------
  const panelM = new T.MeshStandardMaterial({ color: '#1a0c08', roughness: 0.3, metalness: 0.9, transparent: true, opacity: 0.78 });
  panelM.onBeforeCompile = sh => {
    sh.uniforms.uC = { value: RED }; sh.uniforms.uW = { value: edgeCol };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vPu;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvPu = uv;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vPu; uniform vec3 uC; uniform vec3 uW;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        vec2 gq = abs(fract(vPu * vec2(3.0, 6.0)) - 0.5); float grid = 1.0 - smoothstep(0.42, 0.47, max(gq.x, gq.y));
        float edge = smoothstep(0.42, 0.48, max(abs(vPu.x - 0.5), abs(vPu.y - 0.5)));
        totalEmissiveRadiance += uC * (0.05 + 0.4 * grid) * (1.0 - edge) + uW * edge * 0.9;`);
  };
  const wheel = new T.Group(); scene.add(wheel);
  const OUT = 12, INN = 8, outer = [], inner = [];
  const mk = (w, h) => { const m = new T.Mesh(new T.BoxGeometry(w, h, bossH * 0.006), panelM); m.frustumCulled = false; return m; };
  const outerHome = new T.Group(), innerHome = new T.Group(); wheel.add(outerHome, innerHome);
  for (let i = 0; i < OUT; i++) { const m = mk(bossH * 0.04, bossH * 0.085); const slot = new T.Object3D(); outerHome.add(slot); const a = i / OUT * Math.PI * 2; slot.position.set(Math.sin(a) * bossH * 0.29, Math.cos(a) * bossH * 0.29, 0); slot.rotation.z = -a; scene.add(m); outer.push({ m, slot, fly: null }); }
  for (let i = 0; i < INN; i++) { const m = mk(bossH * 0.03, bossH * 0.055); const slot = new T.Object3D(); innerHome.add(slot); const a = (i + 0.5) / INN * Math.PI * 2; slot.position.set(Math.sin(a) * bossH * 0.175, Math.cos(a) * bossH * 0.175, 0); slot.rotation.z = -a; scene.add(m); inner.push({ m, slot }); }
  const lineM = new T.MeshBasicMaterial({ color: GOLD, transparent: true, opacity: 0.7, blending: T.AdditiveBlending, depthWrite: false });
  for (const [r, th] of [[0.23, 0.002], [0.355, 0.0025], [0.12, 0.0018]]) wheel.add(new T.Mesh(new T.TorusGeometry(bossH * r, bossH * th, 6, 128), lineM));
  // the spokes, faint, so it reads as one wheel and not loose cards
  for (let i = 0; i < OUT; i++) { const a = i / OUT * Math.PI * 2; const s = new T.Mesh(new T.BoxGeometry(bossH * 0.0015, bossH * 0.11, bossH * 0.0015), lineM); s.position.set(Math.sin(a) * bossH * 0.177, Math.cos(a) * bossH * 0.177, 0); s.rotation.z = -a; wheel.add(s); }

  // ---------- magic circles and their weapons ----------
  const circleM = () => new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide,
    uniforms: { uK: { value: 0 }, uT: { value: 0 }, uC: { value: GOLD }, uR: { value: RED } },
    vertexShader: 'varying vec2 vU; void main(){ vU = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uK, uT; uniform vec3 uC, uR; varying vec2 vU;
      float ring(float r, float c, float w){ return 1.0 - smoothstep(w * 0.5, w, abs(r - c)); }
      void main(){ float r = length(vU), a = atan(vU.y, vU.x);
        float l = ring(r, 0.95, 0.02) + ring(r, 0.8, 0.012) + ring(r, 0.42, 0.012);
        float ticks = ring(r, 0.875, 0.06) * step(0.6, fract((a + uT * 0.6) * 24.0 / 6.2832));
        float star = 0.0; for (int i = 0; i < 6; i++) { float th = float(i) * 1.0472 + uT * -0.4; vec2 d = vec2(cos(th), sin(th)); vec2 e = vec2(cos(th + 2.0944), sin(th + 2.0944)) * 0.8 - d * 0.8; vec2 p = vU - d * 0.8; float h = clamp(dot(p, e) / dot(e, e), 0.0, 1.0); star += 1.0 - smoothstep(0.006, 0.014, length(p - e * h)); }
        float core = (1.0 - smoothstep(0.0, 0.25, r)) * 0.6 + (1.0 - smoothstep(0.55, 0.8, r)) * (0.18 + 0.14 * sin(a * 3.0 + r * 10.0 - uT * 4.0));
        vec3 c = uC * (l + ticks * 0.8 + star * 0.7) + uR * core;
        gl_FragColor = vec4(c * uK * step(r, 1.0), 1.0); }` });
  const sg = await loader.loadAsync('sword-meshy.glb');
  const LOOKS = [[false, false], [true, false], [true, true]];   // cyan grid, red, red with the gold hilt
  const WEAPONS = [sg.scene];   // more weapon models go here
  const casts = bots.map((b, i) => {
    const c = new T.Mesh(new T.PlaneGeometry(bossH * 0.34, bossH * 0.34), circleM()); c.frustumCulled = false; scene.add(c);
    // the circle is a portal: everything of the blade still behind its plane is cut away, so it only exists once through
    const gate = new T.Plane();
    const w = WEAPONS[i % WEAPONS.length].clone(true), look = swordMat(...LOOKS[i % LOOKS.length]); look.clippingPlanes = [gate];
    w.traverse(o => { if (o.isMesh) { if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals(); o.material = look; o.frustumCulled = false; } });
    const wg = new T.Group(); wg.add(w); scene.add(wg);
    // a short streak behind it while it flies
    const st = new T.Mesh(new T.CylinderGeometry(0.02, 0.0, 1, 6, 1, true), new T.MeshBasicMaterial({ color: i % 3 === 0 ? '#3dfcff' : '#ff3a4a', transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, clippingPlanes: [gate] }));
    st.frustumCulled = false; scene.add(st);
    return { c, wg, b, st, gate }; });
  // attack test: the party stands out in front of him, where a real fight would put them
  if (q.get('atk')) bots.forEach((b, i) => { const a = (i - 1) * 0.6; b.group.position.set(Math.sin(a) * bossH * 1.15, 0, Math.cos(a) * bossH * 1.15); b.group.rotation.y = Math.PI + a; });
  const flash = [];
  const boom = (p, col) => { const m = new T.Mesh(new T.RingGeometry(0.7, 1, 48), new T.MeshBasicMaterial({ color: col, transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }));
    m.position.copy(p).setY(0.05); m.rotation.x = -Math.PI / 2; scene.add(m); flash.push({ m, t0: null }); };

  const ease = x => x * x * (3 - 2 * x), cl = x => Math.max(0, Math.min(1, x));
  const botPos = b => b.group.getWorldPosition(new T.Vector3()).add(new T.Vector3(0, bossH * 0.11, 0));
  let lastClip = '', lastT = null, lastPins = null;
  const update = (t, clip) => {
    boss.updateMatrixWorld(true);
    const f = frame();
    cape.visible = ctl.cape !== 'hidden';
    if (ctl.cape === 'burst' && !burst) { burst = true; bunchNext = true; }
    if (ctl.cape !== 'hidden' && (bunchNext || (clip !== lastClip && !(ctl.keep && lastClip)))) {
      lastClip = clip; lastPins = null; resetCloth();
      if (!bunchNext) { const pins = pin(f), cols = colliders(); for (let i = 0; i < 48; i++) stepCloth(1 / 96, t - 0.5 + i / 96, pins, cols, f.back); }
      bunchNext = false; lastT = t; }
    else if (ctl.keep) lastClip = clip;
    const dt = Math.min(1 / 12, Math.max(0, t - (lastT ?? t))); lastT = t;
    if (dt > 0) { const pins = pin(f), cols = colliders(), n = Math.max(1, Math.round(dt * 96));
      if (lastPins) { const d = new T.Vector3(); for (let x = 0; x < NX; x++) d.add(pins[x]).sub(lastPins[x]); d.multiplyScalar(1 / NX);
        if (d.length() > bossH * 0.03) for (let i = 0; i < N; i++) for (let a = 0; a < 3; a++) { const v = d.getComponent(a); pos[i * 3 + a] += v; prev[i * 3 + a] += v; } }
      lastPins = pins.map(p => p.clone());
      for (let i = 0; i < n; i++) stepCloth(dt / n, t, pins, cols, f.back); }
    drawCloth();
    // the wheel stands behind the cape, facing the same way he does
    wheel.position.copy(f.chest).addScaledVector(f.back, bossH * 0.2).addScaledVector(f.up, bossH * 0.06);
    // the wheel stands upright behind him whatever his torso does (bent over, it would lie flat on his back)
    { const wz = f.back.clone().setY(0).normalize().negate(), wy = new T.Vector3(0, 1, 0), wx = new T.Vector3().crossVectors(wy, wz);
      wheel.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(wx, wy, wz)); }
    outerHome.rotation.z = t * 0.22; innerHome.rotation.z = -t * 0.35;
    wheel.updateMatrixWorld(true);
    const atk = !!q.get('atk'), cyc = t % 5;
    // panel strike: three outer segments fly at the bots (0.3-1.0 s), hit, and fly home (1.2-2.0 s)
    // the cutscene's assembly: the 8 wing panels fly off his back and take the first slots, the rest grow in place,
    // one after another round the wheel
    lineM.opacity = 0.7 * ctl.lineK; edgeCol.copy(RED).lerp(GOLD, ctl.edgeK);
    const assemble = (o, idx, home, hq) => {
      const side = idx % 2 ? 1 : -1, k = Math.floor((idx % 8) / 2) / 3;
      const start = f.chest.clone().addScaledVector(f.right, -side * bossH * (0.12 + 0.22 * k)).addScaledVector(f.back, bossH * (0.1 + 0.05 * k)).addScaledVector(f.up, bossH * (0.12 - 0.14 * k));
      const p = ease(cl((ctl.assemble - idx * 0.08) / 0.6));
      o.m.position.copy(start).lerp(home, p).addScaledVector(f.back, Math.sin(Math.PI * p) * bossH * 0.12);
      o.m.quaternion.copy(hq).multiply(new T.Quaternion().setFromEuler(new T.Euler(0, 0, (1 - p) * 3.5)));
      o.m.scale.setScalar(idx < 8 ? 1 : Math.max(0.001, p));
    };
    outer.forEach((o, i) => {
      const home = o.slot.getWorldPosition(new T.Vector3()), hq = o.slot.getWorldQuaternion(new T.Quaternion());
      if (ctl.assemble != null) { assemble(o, i, home, hq); return; }
      const bi = [0, 4, 8].indexOf(i);
      if (atk && bi >= 0 && bots[bi] && bots[bi].group.visible) {
        const tgt = botPos(bots[bi]);
        const go = ease(cl((cyc - 0.3) / 0.7)), back2 = ease(cl((cyc - 1.2) / 0.8)), k = go * (1 - back2);
        const mid = home.clone().lerp(tgt, 0.5).add(new T.Vector3(0, bossH * 0.35, 0));
        const a1 = home.clone().lerp(mid, k), a2 = mid.clone().lerp(tgt, k);
        o.m.position.copy(a1.lerp(a2, k));
        const spin = new T.Quaternion().setFromEuler(new T.Euler(k * 9, 0, k * 4));
        o.m.quaternion.copy(hq).slerp(spin, Math.min(1, k * 1.5));
        o.m.scale.setScalar(1 + 0.6 * Math.sin(Math.PI * k));
        if (cyc >= 1.0 && cyc - dt < 1.0 && dt > 0) { bots[bi].hit(tgt.clone().sub(home).setY(0).normalize(), 0.8); boom(tgt, GOLD); }
      } else { o.m.position.copy(home); o.m.quaternion.copy(hq); o.m.scale.setScalar(1); }
    });
    inner.forEach((o, j) => { o.slot.getWorldPosition(o.m.position); o.slot.getWorldQuaternion(o.m.quaternion);
      if (ctl.assemble != null) assemble(o, 12 + j, o.m.position.clone(), o.m.quaternion.clone()); });
    // magic circles: open over each bot (2.2-2.6), a weapon forms (2.6-3.2), fires (3.2-3.4), sticks and fades (3.4-4.4)
    casts.forEach(({ c, wg, b, st, gate }, i) => {
      const on = atk && b.group.visible; c.visible = wg.visible = on; if (!on) { st.visible = false; return; }
      const tc = cyc - 2.2 - i * 0.12, tgt = botPos(b);
      const toBoss = new T.Vector3(0, 0, 0).sub(tgt).setY(0).normalize();
      const cp = tgt.clone().addScaledVector(toBoss, -bossH * 0.28).add(new T.Vector3(0, bossH * 0.42, 0));
      c.position.copy(cp); c.lookAt(tgt);
      const op = ease(cl(tc / 0.4)) * (1 - ease(cl((tc - 1.6) / 0.5)));
      c.material.uniforms.uK.value = op; c.material.uniforms.uT.value = t; c.scale.setScalar(0.4 + 0.6 * ease(cl(tc / 0.4)));
      const dir = tgt.clone().sub(cp).normalize();
      gate.setFromNormalAndCoplanarPoint(dir, cp);
      // the tip pushes out of the portal (0.4-1.0), then the blade fires through it and buries its tip beside the bot
      const form = ease(cl((tc - 0.4) / 0.6)), fire = cl((tc - 1.0) / 0.2), fade = 1 - cl((tc - 1.4) / 0.8);
      wg.visible = form > 0.001 && fade > 0.01;
      const along = fire < 1 ? fire * fire : 1;
      const L = bossH * 0.36, dist = cp.distanceTo(tgt), out0 = L * 0.4;
      const tip = form * out0 + along * (dist + L * 0.15 - out0);
      wg.position.copy(cp).addScaledVector(dir, tip - L / 2);
      wg.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), dir);
      wg.rotateY(fire > 0 ? 0 : form * 2.5);
      wg.scale.setScalar((L / 1.9) * (fade < 1 ? 0.6 + 0.4 * fade : 1));
      const flying = fire > 0 && fire < 1;
      st.visible = flying; if (flying) { const len = Math.min(tip - L, bossH * 0.5); st.visible = len > 0.01;
        st.scale.set(bossH * 0.6, Math.max(0.01, len), bossH * 0.6);
        st.position.copy(cp).addScaledVector(dir, tip - L - len / 2); st.quaternion.copy(wg.quaternion); st.material.opacity = 0.7; }
      if (tc >= 1.2 && tc - dt < 1.2 && dt > 0) { b.hit(dir.clone().setY(0).normalize(), 1.0); boom(tgt, RED); }
    });
    for (let i = flash.length - 1; i >= 0; i--) { const fl = flash[i]; if (fl.t0 == null) fl.t0 = t; const u = (t - fl.t0) / 0.5;
      if (u >= 1 || u < 0) { scene.remove(fl.m); flash.splice(i, 1); continue; } fl.m.scale.setScalar(bossH * (0.04 + 0.12 * u)); fl.m.material.opacity = 0.9 * (1 - u); }
    if (atk) bots.forEach(b => b.group.visible && b.update(t, dt || 1 / 24));
  };
  return { update, ctl, cape };
}
