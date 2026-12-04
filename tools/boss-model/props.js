// Props for trying clips on Syntax Error (tools/boss-model/fit.html?prop=): racks, a cooling tower and a bot from the
// game, picked up, carried and thrown with his hands. Grab and release times come from the clip itself.
//   rack   Throw Object: picked up off the floor, thrown at the fastest point of the swing, flies on with gravity
//   tear   Pull Plant: a rack gripped at its top and wrenched up out of the floor, kept in hand
//   tower  Lifting Object: a cooling tower lifted with both hands
//   bot    Superhuman Choke Lift: a bot taken by the throat in one claw at the furthest reach and held up
//   drain  Standing 2H Magic Area Attack 02: three racks round him glow and stream red into his hands, then a blast
// Each prop starts where the hand will meet it: racks and the tower at full size, sunk into the floor up to his grip.
export async function setup(THREE, { scene, kit, play, clip, kind, at, GLTFLoader }) {
  const B = kit.bones, V = THREE.Vector3, g = kit.group, fps = clip.fps, n = clip.frames;
  const grip = side => side === 'both' ? at(B.clawR).add(at(B.clawL)).multiplyScalar(0.5) : at(B['claw' + side]);
  const track = { R: [], L: [], both: [] };
  for (let f = 0; f < n; f++) { play(f / fps); g.updateMatrixWorld(true); for (const s of ['R', 'L', 'both']) track[s].push(grip(s)); }
  // which hand: the one that rises highest (one-handed clips), or both
  const hi = s => Math.max(...track[s].map(p => p.y));
  const side = kind === 'bot' || kind === 'rack' ? (hi('R') > hi('L') ? 'R' : 'L') : 'both';
  const T = track[side], top = T.reduce((b, p, f) => p.y > T[b].y ? f : b, 0);
  let grab;
  if (kind === 'bot') { grab = 0; for (let f = 0; f < top; f++) if (T[f].z > T[grab].z) grab = f; }   // the furthest reach before the lift
  else { grab = 0; for (let f = 0; f <= top; f++) if (T[f].y < T[grab].y) grab = f; }               // the lowest grip before the lift
  let release = n;
  if (kind === 'rack') { let best = 0; for (let f = top; f < n - 1; f++) { const sp = T[f + 1].distanceTo(T[f]); if (sp > best) { best = sp; release = f; } } }
  const gp = T[grab].clone(), root = new THREE.Group(); scene.add(root);
  const load = async url => { const s = (await new GLTFLoader().loadAsync(url)).scene; s.traverse(o => { if (o.isMesh) o.castShadow = true; }); return s; };
  const fit = (obj, h) => { const b = new THREE.Box3().setFromObject(obj), sz = b.getSize(new V()); obj.scale.multiplyScalar(h / sz.y); const b2 = new THREE.Box3().setFromObject(obj); obj.position.y -= b2.min.y; obj.position.x -= (b2.min.x + b2.max.x) / 2; obj.position.z -= (b2.min.z + b2.max.z) / 2; const w = new THREE.Group(); w.add(obj); return w; };
  let prop = null, extras = [], glow = [];
  const local = p => g.localToWorld(p.clone());
  if (kind === 'rack' || kind === 'tear' || kind === 'tower') {
    // full size, sunk into the floor up to his grip, so he pulls it up out of the floor
    const h = kind === 'tower' ? 7.5 : 7;
    prop = fit(await load('../../assets/arenas/hall/' + (kind === 'tower' ? 'cooling-tower' : 'server-rack') + '.glb'), h);
    prop.position.copy(local(new V(gp.x, gp.y - h, gp.z)));
    root.add(prop);
  } else if (kind === 'bot') {
    const s = new THREE.Group(), mat = new THREE.MeshStandardMaterial({ color: '#cfe3d8', metalness: 0.3, roughness: 0.5 }), eye = new THREE.MeshBasicMaterial({ color: '#3ee6ff' });
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.55, 0.7, 6, 12), mat); body.position.y = -0.9; s.add(body);
    const head = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.8, 0.9), mat); s.add(head);
    for (const x of [-0.22, 0.22]) { const e = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.05), eye); e.position.set(x, 0.05, 0.46); s.add(e); }
    s.rotation.y = Math.PI;   // facing him
    prop = new THREE.Group(); prop.add(s); prop.position.copy(local(gp)); root.add(prop);
  } else if (kind === 'drain') {
    for (const [x, z] of [[-11, 2], [11, 2], [0, -11]]) {
      const r = fit(await load('../../assets/arenas/hall/server-rack.glb'), 7); r.position.copy(local(new V(x, 0, z))); r.lookAt(local(new V(0, 0, 0))); root.add(r);
      const l = new THREE.PointLight('#ff2a3a', 0, 14); l.position.copy(local(new V(x, 4, z))); root.add(l); glow.push(l);
      const pts = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(60 * 3), 3)), new THREE.PointsMaterial({ color: '#ff3a4a', size: 0.45, transparent: true, opacity: 0 }));
      root.add(pts); extras.push({ pts, from: local(new V(x, 4, z)) });
    }
    const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.MeshBasicMaterial({ color: '#ff2a3a', transparent: true, opacity: 0, toneMapped: false }));
    root.add(ball); extras.push({ ball });
  }
  // the blast in drain: the frame the hands move fastest after gathering in
  let blast = n - 1;
  if (kind === 'drain') { let best = 0; for (let f = Math.floor(n * 0.3); f < n - 1; f++) { const sp = track.R[f + 1].distanceTo(track.R[f]) + track.L[f + 1].distanceTo(track.L[f]); if (sp > best) { best = sp; blast = f; } } }
  const hold = { off: null }, fly = { pos: null, vel: null, spin: new V() };
  const handObj = side === 'both' ? B.clawR : B['claw' + side];
  function update(t) {
    const f = t * fps; g.updateMatrixWorld(true);
    if (prop) {
      if (f >= grab && f < release) {
        if (!hold.off) { handObj.attach(prop); hold.off = true; }
      } else if (f >= release && !fly.pos) {
        root.attach(prop);
        const a = local(T[Math.min(n - 1, release)]), b = local(T[Math.max(0, release - 2)]);
        fly.pos = prop.position.clone(); fly.vel = a.sub(b).multiplyScalar(fps / 2 * 1.4); fly.t = t; fly.spin.set(2.5, 0.6, 0);
      }
      if (fly.pos) { const d = t - fly.t; prop.position.copy(fly.pos).addScaledVector(fly.vel, d).add(new V(0, -9.8 * 1.2 * d * d / 2, 0)); prop.rotation.x += fly.spin.x / 30; prop.rotation.z += fly.spin.y / 30;
        if (prop.position.y < 0) prop.position.y = 0; }
    }
    if (kind === 'drain') {
      const k = Math.min(1, f / blast), hands = local(grip('both'));
      for (const l of glow) l.intensity = f < blast ? 40 * k : Math.max(0, 40 * (1 - (f - blast) / 10));
      for (const e of extras) if (e.pts) {
        const a = e.pts.geometry.attributes.position.array;
        for (let i = 0; i < 60; i++) { const u = ((i / 60) + t * 0.9) % 1, p = e.from.clone().lerp(hands, u); p.y += Math.sin(u * Math.PI) * 2 + Math.sin(i * 7.1 + t * 6) * 0.3; a.set([p.x, p.y, p.z], i * 3); }
        e.pts.geometry.attributes.position.needsUpdate = true; e.pts.material.opacity = f < blast ? 0.9 * k : 0;
      } else if (e.ball) {
        const d = (f - blast) / fps;
        if (d > 0 && d < 0.6) { e.ball.position.copy(hands); e.ball.scale.setScalar(1 + d * 12); e.ball.material.opacity = 0.45 * (1 - d / 0.6); } else e.ball.material.opacity = 0;
      }
    }
  }
  return { update, info: { side, grab: +(grab / fps).toFixed(2), top: +(top / fps).toFixed(2), release: release < n ? +(release / fps).toFixed(2) : null, blast: kind === 'drain' ? +(blast / fps).toFixed(2) : null, size: +gp.y.toFixed(1) } };
}
