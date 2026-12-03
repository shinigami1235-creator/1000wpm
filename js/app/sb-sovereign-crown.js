// Sovereign Protocol's Crown (phase 3; Gid, 3 Dec 2026): "his firewall panels fly up and turn into a ring of swords circling
// above his head, like a crown. Then he throws them at Art's bot one at a time." The rules are in sb-fight.js (sovereign,
// attack 'crown'); sb-sovereign.js makes this with SovereignCrown(THREE, K, api) and feeds it its events and frames.
//   forming   six wheel segments lift off his back, rise to a ring over his head and turn into swords, points up
//   the ring  circles slowly over his head
//   a throw   when a sword's word comes up it leaves the ring, turns its point at Art's bot and hangs there, then comes
//             on slowly and speeds up, so it lands as the word's time runs out. The word rides beside it
//   typed     Art's bot shoots it (the word's own shot, aimed here through at()) and it shatters in the air
//   missed    it lands on the bot and glances off to the floor
// api: { ready(), blade() a sword (tip on +y, centred), head(out), aim(out) (Art's bot), segs (the wheel's outer
//        segments { m, slot, fly }), hex() (his look colour), camPos, sfx(name, arg) }
// Visuals kept crisp (Gid's rule for every move): no big lights or white flashes, and nothing blinks; the fastest change
// is the ring's slow turn and a sword's roll in flight (under 1 turn a second).
window.SovereignCrown = function (THREE, K, api) {
  const V = THREE.Vector3, Q = THREE.Quaternion;
  const { clamp, rnd } = K;
  const ease = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
  const easeOut = x => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
  const UP = new V(0, 1, 0);
  const v1 = new V(), v2 = new V(), v3 = new V(), q1 = new Q(), q2 = new Q();
  const group = new THREE.Group();
  const R = 3.9, LIFT = 4.4, TILT = 0.22, SPIN = 0.6, SC = 3.0;   // ring radius, height of the ring over the head bone, outward lean, turn (rad/s), sword scale
  const PULL = 0.45;                                               // a throw's first beat: out of the ring and aimed
  const HALF = 0.82 * SC;                                          // half a sword's length (the blade model is 1.63 long)
  let st = null;          // the move: { t0, n, form, over, swords: [...], segs: [...] }
  const centre = new V();

  // the band the swords stand on: a thin line in his look colour
  const bandM = K.own(new THREE.MeshBasicMaterial({ color: '#ffc15a', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  const band = new THREE.Mesh(K.own(new THREE.TorusGeometry(R, 0.06, 6, 96)), bandM);
  band.rotation.x = Math.PI / 2; band.visible = false; band.frustumCulled = false; group.add(band);

  // shards for a sword shot down: thin slivers in his colour that fall and fade
  const shardGeo = K.own(new THREE.ConeGeometry(0.22, 1.2, 3, 1).scale(1, 1, 0.35));
  const shards = [];
  for (let i = 0; i < 36; i++) {
    const m = new THREE.Mesh(shardGeo, K.own(new THREE.MeshStandardMaterial({ color: '#2a1a0c', emissive: new THREE.Color('#ffc15a'), emissiveIntensity: 0.8, metalness: 0.8, roughness: 0.3, transparent: true, opacity: 1 })));
    m.visible = false; m.frustumCulled = false; group.add(m);
    shards.push({ m, v: new V(), w: new V(), t0: 0, life: 1 });
  }
  function shatter(at, dir, t) {
    const hex = api.hex();
    let n = 0;
    for (const s of shards) {
      if (s.m.visible) continue;
      if (n >= 12) break;
      const k = n / 11 - 0.5;
      s.m.visible = true; s.t0 = t; s.life = 0.75 + Math.random() * 0.35;
      s.m.position.copy(at).addScaledVector(dir, k * 3.4);
      v1.set(rnd(-1, 1), rnd(-0.3, 1), rnd(-1, 1)).normalize();
      s.v.copy(v1).multiplyScalar(rnd(3, 6.5)).addScaledVector(dir, k * 4).add(v2.set(0, 3, 0));
      s.w.set(rnd(-6, 6), rnd(-6, 6), rnd(-6, 6));
      s.m.quaternion.setFromUnitVectors(UP, dir);
      s.m.scale.setScalar(rnd(0.7, 1.3));
      s.m.material.emissive.set(n % 3 === 0 ? '#ff3a4a' : hex); s.m.material.opacity = 1;
      n++;
    }
    K.fx.burst(at, 26, hex, { speed: 10, g: 8, life: 0.5, size: 0.26 });
    K.fx.burst(at, 12, '#ff3a4a', { speed: 7, g: 8, life: 0.45, size: 0.22 });
    api.sfx('svClang', 0.8);
  }
  function shardFrame(t, dt) {
    for (const s of shards) {
      if (!s.m.visible) continue;
      const u = (t - s.t0) / s.life;
      if (u >= 1) { s.m.visible = false; continue; }
      s.v.y -= 16 * dt; s.v.multiplyScalar(Math.max(0, 1 - 1.2 * dt));
      s.m.position.addScaledVector(s.v, dt);
      if (s.m.position.y < 0.1) { s.m.position.y = 0.1; s.v.set(s.v.x * 0.4, Math.abs(s.v.y) * 0.25, s.v.z * 0.4); }
      q1.setFromEuler(new THREE.Euler(s.w.x * dt, s.w.y * dt, s.w.z * dt)); s.m.quaternion.multiply(q1);
      s.m.material.opacity = 1 - ease((u - 0.45) / 0.55);
    }
  }

  // the ring's centre over his head, and slot k's place and lean at time t
  function ringAt(t) { api.head(centre); centre.y += LIFT; return centre; }
  const slotAng = (k, t) => k / st.n * Math.PI * 2 + (t - st.t0) * SPIN;
  function slotPos(k, t, out) { const a = slotAng(k, t); return out.set(centre.x + Math.cos(a) * R, centre.y, centre.z + Math.sin(a) * R); }
  function slotQuat(k, t, out) { const a = slotAng(k, t); v3.set(Math.cos(a) * Math.sin(TILT), Math.cos(TILT), Math.sin(a) * Math.sin(TILT)); return out.setFromUnitVectors(UP, v3); }

  // ---------- the move ----------
  function start(t, d) {
    if (!api.ready()) return;
    if (st) over(t, true);
    const n = d.n || 6, form = (d.form || 1700) / 1000;
    st = { t0: t, n, form, over: 0, swords: [], segs: [], thrown: 0 };
    ringAt(t);
    // every other outer segment of the wheel lifts off
    const pool = api.segs.filter(o => !o.fly);
    for (let k = 0; k < n; k++) {
      const o = pool[(k * 2) % pool.length]; if (!o || o.fly) continue;
      o.fly = { crown: true };
      st.segs.push({ o, k, from: o.m.position.clone(), q0: o.m.quaternion.clone(), back: 0 });
    }
    for (let k = 0; k < n; k++) {
      const b = api.blade(); if (!b) continue;
      const g = new THREE.Group(); g.add(b); g.scale.setScalar(0.001); g.visible = false; group.add(g);
      st.swords.push({ g, k, id: null, born: 0, due: 0, state: 'ring', pos: new V(), dir: new V(0, 1, 0), from: new V(), launch: new V(), qa: new Q(), roll: 0, vel: new V(), end: 0, side: k % 2 ? 1 : -1 });
    }
    band.visible = true;
    api.sfx('svPanel');
  }
  // a sword's word is up: the free sword nearest Art's bot leaves the ring
  function target(t, d) {
    if (!st) return;
    api.aim(v1);
    let best = null, bd = Infinity;
    for (const s of st.swords) if (s.state === 'ring') { const dd = s.pos.distanceToSquared(v1); if (dd < bd) { bd = dd; best = s; } }
    if (!best) return;
    best.side = st.thrown % 2 ? 1 : -1; best.lift = st.thrown % 4; st.thrown++;
    best.state = 'throw'; best.id = d.id; best.born = t; best.due = t + Math.max(0.6, (d.total || d.left || 2000) / 1000);
    best.from.copy(best.pos); best.qa.copy(best.g.quaternion);
    api.sfx('svSwing', 0.6);
  }
  // the word's time moved (a freeze, slow motion): the sword lands at the new time
  function due(id, left, t) {
    const s = st && st.swords.find(x => x.id === id && x.state === 'throw');
    if (s && left != null) { const nd = t + left / 1000; if (Math.abs(nd - s.due) > 0.05) s.due = Math.max(t + 0.05, nd); }
  }
  // shot down (hit false) or landed (hit true)
  function end(t, id, hit) {
    const s = st && st.swords.find(x => x.id === id && x.state === 'throw');
    if (!s) return;
    if (hit) {
      s.state = 'landed'; s.end = t;
      const hex = api.hex();
      v1.copy(s.pos).addScaledVector(s.dir, HALF);
      K.fx.burst(v1, 30, '#ff3a4a', { speed: 11, g: 8, life: 0.5, size: 0.28 });
      K.fx.burst(v1, 16, hex, { speed: 8, g: 8, life: 0.45, size: 0.24 });
      api.sfx('svHit', 0.6);
      // it glances off the bot and drops to the floor
      s.vel.copy(s.dir).multiplyScalar(-4).add(v1.set(s.side * 3, 5, 0));
    } else {
      // held where the shot meets it, then it breaks (the shot takes about 0.15 s to get there)
      s.state = 'shot'; s.end = t + 0.15;
    }
  }
  // the move is over: the swords left go, the segments grow back on the wheel
  function over(t, now) {
    if (!st || st.over) return;
    st.over = t;
    for (const s of st.swords) if (s.state === 'ring' || s.state === 'throw') { s.state = 'gone'; s.end = t; K.fx.burst(s.pos, 8, api.hex(), { speed: 4, g: 2, life: 0.4, size: 0.2 }); }
    if (now) { clear(); }
  }
  function clear() {
    if (!st) return;
    for (const s of st.swords) group.remove(s.g);
    for (const sg of st.segs) { sg.o.fly = null; sg.o.m.scale.setScalar(1); }
    st = null; band.visible = false; bandM.opacity = 0;
  }

  // ---------- the frame ----------
  function frame(t, dt) {
    shardFrame(t, dt);
    if (!st) return;
    const e = t - st.t0, hex = api.hex();
    ringAt(t);
    bandM.color.set(hex);
    const bandK = st.over ? 1 - ease((t - st.over) / 0.5) : ease((e - 0.8) / 0.6);
    bandM.opacity = 0.55 * bandK; band.position.copy(centre).setY(centre.y - HALF * 0.95); band.rotation.z = e * SPIN;
    // the segments: up to the ring, then they shrink away as the swords grow; at the end they grow back on the wheel
    for (const sg of st.segs) {
      const o = sg.o, s0 = 0.05 * sg.k, u = easeOut((e - s0) / 0.7), m = o.m;
      if (st.over) {
        const b = ease((t - st.over - 0.2) / 0.5);
        o.slot.getWorldPosition(m.position); o.slot.getWorldQuaternion(m.quaternion); m.scale.setScalar(Math.max(0.001, b));
        if (b >= 1) sg.back = 1;
        continue;
      }
      slotPos(sg.k, t, v1); slotQuat(sg.k, t, q1);
      m.position.copy(sg.from).lerp(v1, u).addScaledVector(UP, Math.sin(Math.PI * u) * 2.5);
      m.quaternion.copy(sg.q0).slerp(q1, u);
      const morph = ease((e - 0.85 - s0) / 0.3);
      m.scale.setScalar(Math.max(0.001, (1 + 0.3 * u) * (1 - morph)));
    }
    if (st.over && t - st.over > 1.3) { clear(); return; }
    for (const s of st.swords) {
      const g = s.g, s0 = 0.05 * s.k, grow = ease((e - 0.85 - s0) / 0.3);
      if (s.state === 'ring') {
        slotPos(s.k, t, s.pos); slotQuat(s.k, t, g.quaternion);
        g.position.copy(s.pos); g.visible = grow > 0.001; g.scale.setScalar(Math.max(0.001, SC * grow));
        s.dir.set(0, 1, 0).applyQuaternion(g.quaternion);
        if (grow > 0 && !s.formed) { s.formed = true; K.fx.burst(s.pos, 10, hex, { speed: 4, g: 1, life: 0.45, size: 0.22 }); if (s.k % 2 === 0) api.sfx('svCatch'); }
        continue;
      }
      if (s.state === 'throw') {
        api.aim(v2);
        // the launch point: in front of the crown toward the bot, each throw at another height and a little further out
        // than the one before (four steps), so the words in the air never sit on each other (seen side on, as the Crown's
        // shot sees it, a sideways step alone would put them in a line)
        v1.copy(v2).sub(centre).setY(0).normalize();
        s.launch.copy(centre).addScaledVector(v1, 5 + 1.3 * s.lift).add(v3.set(-v1.z * s.side * 1.5, 1.2 - 2.1 * s.lift, v1.x * s.side * 1.5));
        // the sword's middle stops short of the bot by half its length, so the point is what lands
        v2.addScaledVector(v3.copy(v2).sub(s.launch).normalize(), -HALF);
        const tp = t - s.born;
        if (tp < PULL) {
          const u = easeOut(tp / PULL);
          s.pos.copy(s.from).lerp(s.launch, u);
          v3.copy(v2).sub(s.pos).normalize(); q2.setFromUnitVectors(UP, v3);
          g.quaternion.copy(s.qa).slerp(q2, u);
          s.dir.set(0, 1, 0).applyQuaternion(g.quaternion);
        } else {
          // on the way: slow at first, fast at the end, landing on the bot at the word's time; a low arc over the top
          const u = clamp((t - s.born - PULL) / Math.max(0.15, s.due - s.born - PULL), 0, 1), k = Math.pow(u, 2.3);
          v3.copy(s.launch).lerp(v2, k).addScaledVector(UP, Math.sin(Math.PI * k) * 1.4);
          const k2 = Math.min(1, Math.pow(Math.min(1, u + 0.02), 2.3) + 0.004);
          v1.copy(s.launch).lerp(v2, k2).addScaledVector(UP, Math.sin(Math.PI * k2) * 1.4).sub(v3);
          s.pos.copy(v3);
          if (v1.lengthSq() > 1e-6) s.dir.lerp(v1.normalize(), 0.5).normalize();
          g.quaternion.setFromUnitVectors(UP, s.dir);
          s.roll += dt * (1.5 + 4 * k);
          g.quaternion.multiply(q1.setFromAxisAngle(UP, s.roll));
          // fast enough to leave a trail: a few sparks behind the tip
          if (k > 0.25) K.fx.burst(v1.copy(s.pos).addScaledVector(s.dir, -1.2), 2, hex, { speed: 1, g: 0, life: 0.25, size: 0.22 });
        }
        g.position.copy(s.pos); g.scale.setScalar(SC); g.visible = true;
        continue;
      }
      if (s.state === 'shot') {
        g.position.copy(s.pos);
        if (t >= s.end) { s.state = 'done'; g.visible = false; shatter(s.pos, s.dir, t); }
        continue;
      }
      if (s.state === 'landed') {
        s.vel.y -= 20 * dt; s.pos.addScaledVector(s.vel, dt);
        if (s.pos.y < 0.4) { s.pos.y = 0.4; s.vel.set(0, 0, 0); }
        g.position.copy(s.pos); s.roll += dt * 5; g.quaternion.setFromUnitVectors(UP, s.dir).multiply(q1.setFromAxisAngle(v1.set(1, 0, 0), s.roll));
        const f = 1 - ease((t - s.end - 0.7) / 0.4);
        g.scale.setScalar(Math.max(0.001, SC * f));
        if (f <= 0) { s.state = 'done'; s.end = t; g.visible = false; }
        continue;
      }
      if (s.state === 'gone') { const f = 1 - ease((t - s.end) / 0.4); g.scale.setScalar(Math.max(0.001, SC * f)); if (f <= 0) g.visible = false; }
    }
  }

  // where a thrown sword is, for its word and the bot's shot (still answered once it broke, so a shot in the air keeps its aim)
  function at(id, out) {
    const s = st && st.swords.find(x => x.id === id);
    return s ? out.copy(s.pos) : null;
  }
  const live = () => !!st;
  function info() { return st ? { e: +(tNowOf() - st.t0).toFixed(2), swords: st.swords.map(s => s.state), over: !!st.over } : null; }
  let tLast = 0; const tNowOf = () => tLast;
  return { group, start, target, due, end, over, frame: (t, dt) => { tLast = t; frame(t, dt); }, at, live, info, reset: () => { st && over(tLast, true); for (const s of shards) s.m.visible = false; } };
};
