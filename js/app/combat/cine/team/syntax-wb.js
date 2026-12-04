// Syntax Error's own team-ups in the World Boss raid (js/app/combat/teamup.js, boss 'syntax-wb'). Gid, 4 Dec 2026: "a few
// specific ones with boss feedback ... Can also use stage environments. You can add or make more props if needed." All
// three use the Root Server Hall (js/app/root-hall.js): a server rack, a cooling tower and the power cable that feeds him.
// Beats are listed above each one in seconds. Built on Duo (duo.js) like the generic ones.
//
//   Rack Drop    the helper tips a server rack, your bot kicks it into his open claw, the claw crushes it and it blows
//   Coolant      you pull the cap off a cooling tower together, the helper swings the frost onto his arm and it locks
//                in ice, your bot rams it and the ice shatters
//   Hard Reset   the helper yanks the power cable out of his back, his lights die and the hall goes dark, you both hit
//                him in the dark, then he reboots, slowly, part by part
//
// The boss comes back whole every time: the rack breaks, not the hand; the ice breaks, not the arm; the power comes back.
(() => {
  if (!window.TeamUp || !window.Duo) return;
  const k = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a)));
  const BOSS = ['syntax-wb'];
  const ICE = '#9fe8ff', FROST = '#d8f6ff', SPARK = '#ffd27a';

  // the boss's bones in world space, and which side of the frame his right hand is on
  function rig(ctx) {
    const B = ctx.boss && ctx.boss.bones;
    const at = (name, out) => (B && B[name] ? B[name].getWorldPosition(out) : out.set(0, 0, 0));
    return { B, at };
  }
  // the boss's pose for this frame: a list of [pose, weight], then any bones set by hand on top
  function pose(ctx, list, extra) {
    if (!ctx.boss || !ctx.boss.pose) return;
    try { ctx.boss.pose(list); } catch (e) { return; }
    const B = ctx.boss.bones;
    if (B && extra) for (const n in extra) if (B[n]) { const [x, y, z] = extra[n]; if (x != null) B[n].rotation.x = x; if (y != null) B[n].rotation.y = y; if (z != null) B[n].rotation.z = z; }
  }
  // a hall prop, or a plain stand-in box with lit edges if the hall's models aren't there
  function prop(ctx, kind, h) {
    const THREE = ctx.THREE;
    const p = ctx.hall && ctx.hall.prop ? ctx.hall.prop(kind) : null;
    let group, glow, dispose;
    if (p) { group = p.group; glow = p.glow; dispose = p.dispose; }
    else {
      group = new THREE.Group();
      const geo = kind === 'tower' ? new THREE.CylinderGeometry(0.32, 0.5, 1, 16, 1, true) : new THREE.BoxGeometry(0.6, 1, 0.5);
      geo.translate(0, 0.5, 0);
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#0b1114' }));
      const e = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: '#3cff8a' }));
      group.add(m, e); glow = e.material;
      dispose = () => { if (group.parent) group.parent.remove(group); geo.dispose(); m.material.dispose(); e.geometry.dispose(); e.material.dispose(); };
    }
    // its size: scaled so it stands h tall
    const b = new THREE.Box3().setFromObject(group), hh = Math.max(0.01, b.max.y - b.min.y);
    group.scale.setScalar(h / hh);
    group.userData.w = Math.max(b.max.x - b.min.x, b.max.z - b.min.z) * h / hh;
    group.name = 'cine';
    ctx.scene.add(group);
    return { group, glow, dispose, h };
  }

  // ---------- Rack Drop ----------
  // 0 the two of you; Syntax Error leans in and throws its claw open at you; 1.1 the helper flies to a rack beside you and
  // shoulders it; 2.0 it tips; 2.55 your bot spins into it and kicks it; it tumbles end over end into the open claw;
  // 3.5 the claw snaps shut on it; 3.5-4.4 crushing: sparks and arcs in his fist, the rack folding; 4.4 it blows in his
  // hand and throws him back; 5.0 both of you fire into the core while he reels; 6.5 you meet up again
  TeamUp.register('rackdrop', {
    name: 'Rack Drop', word: 'rackdrop', len: 7800, power: 0, hits: [{ at: 4400, power: 1 }], share: 0.05, boss: BOSS,
    run(ctx, S) {
      const THREE = ctx.THREE, V = THREE.Vector3, D = Duo.cast(ctx, S), kit = S.kit;
      const { you, mate, H, bs } = D, R = rig(ctx);
      const v1 = new V(), v2 = new V(), v3 = new V(), hand = new V(), core = D.core;
      // which side his right claw reaches on: the rack stands on that side, between you and him
      R.at('handR', hand); const sd = Math.sign(v1.subVectors(hand, D.B).dot(D.side)) || 1;
      const dist = Math.max(S.F.dist, H * 0.85);
      const rackBase = D.at(dist * 0.66, sd * dist * 0.5, 0);
      const rk = prop(ctx, 'rack', H * 0.26), rg = rk.group;
      rg.position.copy(rackBase); rg.rotation.y = Math.atan2(D.dir.x, D.dir.z);
      const tipAxis = new V().crossVectors(D.up, v1.copy(D.dir).negate()).normalize();   // tips over toward the boss
      const pairMid = you.home.clone().addScaledVector(D.side, sd * bs * 0.75);
      const mateStart = you.home.clone().addScaledVector(D.side, sd * bs * 1.6).setY(you.home.y + 0.3);
      // the helper's spot: on the rack's far side from the boss, up at its top edge
      const push = rackBase.clone().addScaledVector(D.dir, rk.group.userData.w * 0.7 + bs * 0.5).setY(rk.h * 1.02);
      const kickAt = rackBase.clone().addScaledVector(D.dir, -rk.h * 0.25).addScaledVector(D.side, -sd * bs * 0.4).setY(rk.h * 0.55);
      const youKick = kickAt.clone().addScaledVector(D.dir, bs * 0.9).addScaledVector(D.side, -sd * bs * 0.7);
      let flyFrom = null, held = false, blown = false, crushK = 0;
      const q = new THREE.Quaternion(), q0 = rg.quaternion.clone(), spinAx = new V();
      const debris = [];
      D.shots([
        { at: 0, len: 1.1, cut: 1, pose: (u, t, o) => { D.two(pairMid, 1 - u * 0.05, o); o.look.lerp(core, 0.18); o.fov = 40; } },
        // wide from the side: the rack, the helper on it, the claw open behind
        { at: 1.1, len: 1.45, cut: 1, pose: (u, t, o) => { o.pos.copy(rackBase).addScaledVector(D.side, sd * dist * 0.75).addScaledVector(D.dir, dist * 0.55).setY(H * 0.32 + u * 0.6);
          o.look.lerpVectors(rackBase, hand, 0.45).setY(H * 0.45); o.fov = 50; } },
        // side on to the rack's flight: your bot's kick at the left of the frame, the claw at the right, the rack between
        { at: 2.55, len: 0.95, cut: 1, push: 0.02, pose: (u, t, o) => {
          const fly = v3.subVectors(hand, kickAt).setY(0).normalize(), perp = v1.crossVectors(D.up, fly).normalize();
          if (perp.dot(D.dir) < 0) perp.negate();
          o.pos.lerpVectors(kickAt, hand, 0.4).addScaledVector(perp, dist * 1.15).setY(H * 0.34);
          o.look.lerpVectors(kickAt, hand, 0.3 + 0.35 * S.smooth(u)); o.look.y = H * 0.42; o.fov = 54; } },
        // close on the claw: it snaps shut and crushes
        { at: 3.5, len: 0.9, cut: 1, still: 1, pose: (u, t, o) => { R.at('handR', v3); o.pos.copy(v3).addScaledVector(D.side, sd * H * 0.55).addScaledVector(D.dir, H * 0.22).setY(v3.y - H * 0.02);
          o.look.copy(v3).addScaledVector(D.up, -rk.h * 0.25); o.fov = 42 - 3 * u; } },
        // wide on him: blown back, then the two beams into the core
        { at: 4.4, len: 2.1, cut: 1, pose: (u, t, o) => { D.at(dist * 1.35 + u * 1.2, -sd * dist * 0.18, H * 0.42, o.pos); o.look.copy(core).setY(core.y - H * 0.18); o.fov = 52; } },
        { at: 6.5, len: 1.3, cut: 1, pose: (u, t, o) => { D.two(pairMid, 1.1 - u * 0.05, o, 0.8); } },
      ]);
      function update(t, dt) {
        D.hideOthers();
        R.at('handR', hand);
        // ---------- him: leans in and opens the claw at you; snaps it shut; blown back ----------
        const reach = S.smooth(k(t, 0.3, 1.6)) * (1 - S.smooth(k(t, 4.4, 4.9)));
        const shut = S.smooth(k(t, 3.45, 3.62));
        const claw = -0.25 + (1.5 + 0.2 * Math.sin(t * 9) * k(t, 3.7, 4.3) * (1 - k(t, 4.3, 4.4)) - -0.25) * shut;
        pose(ctx, [['reach', reach], ['reel', S.smooth(k(t, 4.4, 4.8)) * (1 - S.smooth(k(t, 5.8, 6.8)))]], reach > 0.05 ? { clawR: [claw * reach + 0.55 * (1 - reach)] } : null);
        if (t > 3.62 && t < 4.4) { const s = Math.sin(t * 7) * 0.05; const B = ctx.boss.bones; if (B && B.foreR) B.foreR.rotation.z += s; }
        // ---------- the rack: tipped, kicked, caught, crushed, blown ----------
        if (!blown) {
          if (t < 2.0) rg.quaternion.copy(q0).premultiply(q.setFromAxisAngle(tipAxis, -0.06 * Math.sin(Math.PI * k(t, 1.55, 1.95))));
          else if (t < 2.55) { rg.quaternion.copy(q0).premultiply(q.setFromAxisAngle(tipAxis, 0.95 * S.smooth(k(t, 2.0, 2.55)) * k(t, 2.0, 2.55))); rg.position.copy(rackBase); }
          else if (t < 3.5) {
            // kicked: end over end along an arc into the open claw, landing as it snaps shut
            if (!flyFrom) { flyFrom = rg.position.clone(); spinAx.crossVectors(D.up, v1.subVectors(hand, flyFrom).setY(0).normalize()).normalize(); D.hit(kickAt, you.col, bs * 2.2, { ring: false, flashK: 0.35, shake: 0.5 });
              for (let i = 0; i < 16; i++) kit.spawn('glow', kickAt, v1.randomDirection().multiplyScalar(6 + Math.random() * 8), Math.random() < 0.4 ? SPARK : you.col, 0.14, 0.6, { drag: 2, grav: 6 }); }
            const u = k(t, 2.55, 3.5), e = 1 - Math.pow(1 - u, 2);
            rg.position.lerpVectors(flyFrom, v2.copy(hand).addScaledVector(D.up, -rk.h * 0.5), e); rg.position.y += Math.sin(Math.PI * u) * H * 0.12;
            rg.quaternion.copy(q0).premultiply(q.setFromAxisAngle(spinAx, 0.95 + u * Math.PI * 1.6));
            if (Math.random() < 0.6) kit.spawn('glow', v1.copy(rg.position).addScaledVector(D.up, rk.h * 0.5), v2.randomDirection().multiplyScalar(1.5), you.col, 0.18, 0.5, { drag: 1 });
          } else {
            // in his fist: it follows the hand, folding as the claw closes on it
            if (!held) { held = true; D.hit(v1.copy(hand), SPARK, H * 0.18, { ring: false, react: 'flinch', power: 400, flashK: 0.3, shake: 0.6 }); }
            crushK = S.smooth(k(t, 3.6, 4.35));
            rg.position.copy(hand).addScaledVector(D.up, -rk.h * 0.62).addScaledVector(D.dir, -rk.h * 0.08);
            rg.scale.set(rg.scale.x, rg.scale.x * (1 - 0.45 * crushK), rg.scale.x * (1 + 0.15 * crushK));
            rg.rotation.z += Math.sin(t * 23) * 0.004;
            // sparks out between the fingers and arcs over the metal (slow: no flicker)
            if (Math.random() < 0.8) kit.spawn('glow', v1.copy(hand).add(v2.randomDirection().multiplyScalar(rk.h * 0.2)), v3.randomDirection().multiplyScalar(5 + 7 * crushK).addScaledVector(D.up, 3), Math.random() < 0.5 ? SPARK : '#ff3b3b', 0.12, 0.55, { drag: 1.5, grav: 7 });
            const arcs = 2 + Math.floor(crushK * 3);
            for (let i = 0; i < arcs; i++) {
              const ph = Math.floor(t * 2.5) * 13 + i * 7;   // the arcs jump to new paths 2.5 times a second
              const a = v1.copy(hand).addScaledVector(D.side, Math.sin(ph) * rk.h * 0.3).addScaledVector(D.up, Math.cos(ph * 1.3) * rk.h * 0.25);
              const b = v2.copy(hand).addScaledVector(D.side, Math.sin(ph + 2) * rk.h * 0.35).addScaledVector(D.up, -rk.h * 0.4 + Math.cos(ph) * rk.h * 0.2);
              kit.seg(a, b, 0.09, i % 2 ? '#7fe6ff' : SPARK, 0.7);
            }
            if (rk.glow && rk.glow.color) rk.glow.color.setRGB(1 + 1.5 * crushK, 0.9 - 0.3 * crushK, 0.4);
            if (t >= 4.4) {
              blown = true; rg.visible = false;
              D.hit(v1.copy(hand), SPARK, H * 0.6, { react: 'break', power: 1600, flashK: 0.55, shake: 1.1 });
              kit.ring(v1.copy(hand), null, you.col, 1, H * 0.7, 0.8, 0.07);
              for (let i = 0; i < 14; i++) debris.push({ p: hand.clone(), v: v2.randomDirection().multiplyScalar(9 + Math.random() * 10).addScaledVector(D.up, 5), r: new V(Math.random(), Math.random(), Math.random()).multiplyScalar(8), s: rk.h * (0.05 + Math.random() * 0.08) });
              for (let i = 0; i < 6; i++) kit.rock && kit.rock(hand, v2.randomDirection().multiplyScalar(10).addScaledVector(D.up, 4), rk.h * 0.08, 1.6, true);
            }
          }
        }
        // ---------- the bots ----------
        if (t < 1.1) {
          D.put(you, you.home, v1.copy(core).lerp(hand, 0.6), -0.1 * Math.sin(Math.PI * k(t, 0.5, 0.9)));
          D.put(mate, mateStart, v1.copy(rackBase).setY(rk.h * 0.6));
          if (t > 0.6) D.act(mate, 'move:pass', k(t, 0.6, 1.1), sd);
        } else if (t < 2.55) {
          D.fly(mate, mateStart, push, D.go(k(t, 1.1, 1.75)), bs * 1.2, rackBase);
          if (t > 1.75) { D.act(mate, 'charge', k(t, 1.75, 2.0)); if (t > 1.95) D.act(mate, 'attack', k(t, 1.95, 2.35)); }
          D.fly(you, you.home, youKick, D.go(k(t, 1.7, 2.45)), bs * 0.6, kickAt);
          if (t > 2.0) D.act(you, 'move:spin', k(t, 2.0, 2.55), -sd);
        } else if (t < 6.5) {
          // after the kick: your bot rises clear and swings round beside the helper; both face him
          const u = D.go(k(t, 2.6, 3.4));
          const youHang = v3.copy(core).addScaledVector(D.dir, dist * 0.8).addScaledVector(D.side, sd * bs * 1.2).setY(H * 0.42);
          D.fly(you, youKick, youHang, u, bs, core);
          D.fly(mate, push, v2.copy(youHang).addScaledVector(D.side, sd * bs * 2.2).setY(H * 0.47), D.go(k(t, 2.7, 3.5)), bs, core);
          if (t > 2.55 && t < 2.8) D.act(you, 'attack', k(t, 2.55, 2.8));
          // the follow-up: both fire into the core while he reels
          if (t > 4.6 && t < 5.0) { D.act(you, 'charge', k(t, 4.6, 5.0)); D.act(mate, 'charge', k(t, 4.65, 5.0)); }
          if (t >= 5.0 && t < 5.9) {
            D.act(you, 'move:beam', 0.4 + 0.3 * k(t, 5.0, 5.9)); D.act(mate, 'move:beam', 0.4 + 0.3 * k(t, 5.0, 5.9));
            const w = 0.3 + 0.7 * S.ease(k(t, 5.0, 5.3)), f = 1 - k(t, 5.7, 5.9);
            D.beam(v1.copy(you.p), core, you.col, w * 0.9, f); D.beam(v2.copy(mate.p), core, mate.col, w * 0.9, f);
            S.shake(0.08);
          }
          if (t > 5.65 && t - dt <= 5.65) D.hit(core, mate.col, H * 0.32, { react: 'stagger', power: 700, ring: false, flashK: 0.35 });
        } else {
          const u = D.go(k(t, 6.4, 7.3));
          D.fly(you, you.p.clone(), you.home, u * 0.35 + 0.65 * u * u, H * 0.15, u > 0.8 ? mate.p : null);
          D.fly(mate, mate.p.clone(), v1.copy(you.home).addScaledVector(D.side, sd * bs * 1.1), D.go(k(t, 6.5, 7.4)) * 0.6 + 0.4 * k(t, 6.5, 7.4), H * 0.18, u > 0.8 ? you.p : null);
          if (t > 7.2) { D.cheer(you); D.cheer(mate); }
        }
        // debris from the rack: a few dark tumbling slabs with lit edges
        for (const d of debris) {
          d.v.y -= 22 * dt; d.p.addScaledVector(d.v, dt); if (d.p.y < 0.1) { d.p.y = 0.1; d.v.multiplyScalar(0.3); }
          kit.seg(d.p, v1.copy(d.p).addScaledVector(v2.copy(d.v).normalize(), d.s * 2.2), d.s * 0.9, '#2fe07a', 0.55);
        }
        D.faces(t < 1.1 ? 'content' : t < 3.5 ? 'snap' : t < 4.4 ? 'smug' : t < 6.5 ? 'snap' : 'content', t < 1.1 ? 'smug' : t < 4.4 ? 'snap' : t < 6.5 ? 'snap' : 'content');
        S.dip = 0.12 * k(t, 3.5, 3.7) * (1 - k(t, 4.4, 4.8));
      }
      return D.run(update, () => { rk.dispose(); });
    },
  });

  // ---------- Coolant ----------
  // 0 the two of you; a cooling tower stands off his flank; 1.0 you fly to its top, one each side; 1.7 you grip the cap and
  // pull it off together, and frost blasts up; 2.5 the helper turns the jet on him: it swings across and hits his arm;
  // 2.9-4.2 ice climbs the arm from the claw to the shoulder and locks it, he strains against it; 4.2 your bot backs off
  // and charges; 4.9 it rams the frozen arm and the ice shatters, plates and shards everywhere; 6.4 you meet up again
  TeamUp.register('coolant', {
    name: 'Coolant', word: 'coolant', len: 7800, power: 0, hits: [{ at: 4900, power: 1 }], share: 0.05, boss: BOSS,
    run(ctx, S) {
      const THREE = ctx.THREE, V = THREE.Vector3, D = Duo.cast(ctx, S), kit = S.kit;
      const { you, mate, H, bs } = D, R = rig(ctx);
      const v1 = new V(), v2 = new V(), v3 = new V(), core = D.core;
      const dist = Math.max(S.F.dist, H * 0.85);
      // the arm on the tower's side: his right arm if it's on the frame's +side, else his left
      R.at('handR', v1); const sideR = Math.sign(v1.sub(D.B).dot(D.side)) || 1;
      const sd = sideR, arm = 'R';
      const tw = prop(ctx, 'tower', H * 0.62), tg = tw.group;
      const towerAt = D.at(dist * 0.15, sd * dist * 0.95, 0);
      tg.position.copy(towerAt);
      const top = towerAt.clone().setY(tw.h * 1.0);
      const capR = tg.userData.w * 0.34;
      // the cap: a lit ring with a dark disc, lifted off by the two bots
      const capG = new THREE.Group(); capG.name = 'cine';
      const capM = new THREE.Mesh(new THREE.CylinderGeometry(capR, capR, tw.h * 0.035, 28), new THREE.MeshBasicMaterial({ color: '#081014' }));
      const capE = new THREE.Mesh(new THREE.TorusGeometry(capR, tw.h * 0.012, 6, 36), new THREE.MeshBasicMaterial({ color: '#69f0ff' }));
      capE.rotation.x = Math.PI / 2; capG.add(capM, capE); capG.position.copy(top); ctx.scene.add(capG);
      const sideA = top.clone().addScaledVector(D.dir, capR + bs * 0.7).setY(top.y + bs * 0.2);
      const sideB = top.clone().addScaledVector(D.dir, -(capR + bs * 0.7)).setY(top.y + bs * 0.2);
      const pairMid = you.home.clone().addScaledVector(D.side, sd * bs * 0.75);
      const mateStart = you.home.clone().addScaledVector(D.side, sd * bs * 1.6).setY(you.home.y + 0.3);
      // the ice on the arm: crystals laid along shoulder -> elbow -> hand -> claw, each with a growth time
      const bones = ['sh' + arm, 'arm' + arm, 'fore' + arm, 'hand' + arm, 'claw' + arm];
      const ice = [];
      for (let i = 0; i < 46; i++) {
        const seg = Math.floor(Math.random() * 4), u = Math.random();
        ice.push({ seg, u, n: new V().randomDirection(), len: H * (0.04 + Math.random() * 0.06), r: H * (0.01 + Math.random() * 0.012), spin: Math.random() * 6,
          at: 2.95 + (1 - (seg + u) / 4) * 1.05 + Math.random() * 0.12, p: new V(), v: new V(), loose: false });
      }
      const jA = new V(), jB = new V(), aimP = new V();
      let lidOff = false, shattered = false, lockQ = null;
      D.shots([
        { at: 0, len: 1.0, cut: 1, pose: (u, t, o) => { D.two(pairMid, 1 - u * 0.05, o); o.look.lerp(towerAt.clone().setY(tw.h * 0.6), 0.25); o.fov = 42; } },
        // up at the tower top: the two of you pull the cap and the frost goes up past the lens
        { at: 1.0, len: 1.5, cut: 1, pose: (u, t, o) => { o.pos.copy(top).addScaledVector(D.side, -sd * tw.h * 0.55).addScaledVector(D.dir, tw.h * 0.35).setY(top.y + tw.h * 0.08 + u * tw.h * 0.06);
          o.look.copy(top).setY(top.y + tw.h * 0.08); o.fov = 46; } },
        // wide: the jet swings across the hall onto his arm and the ice climbs it
        { at: 2.5, len: 1.7, cut: 1, pose: (u, t, o) => { D.at(dist * 1.25 + u * 1.5, sd * dist * 0.35, H * 0.5, o.pos); o.look.lerpVectors(core, top, 0.35).setY(H * 0.55); o.fov = 54; } },
        // close on the frozen arm, your bot's ram coming in from behind the lens
        { at: 4.2, len: 1.1, cut: 1, still: 1, pose: (u, t, o) => { R.at('fore' + arm, v3); o.pos.copy(v3).addScaledVector(D.dir, H * 0.72).addScaledVector(D.side, sd * H * 0.42).setY(v3.y + H * 0.08);
          o.look.copy(v3); o.fov = 44 - 4 * u; } },
        { at: 5.3, len: 1.2, cut: 1, pose: (u, t, o) => { D.at(dist * 1.3 + u, -sd * dist * 0.2, H * 0.4, o.pos); o.look.copy(core).setY(core.y - H * 0.15); o.fov = 52; } },
        { at: 6.5, len: 1.3, cut: 1, pose: (u, t, o) => { D.two(pairMid, 1.1 - u * 0.05, o, 0.8); } },
      ]);
      const B = R.B, frozen = {};
      function update(t, dt) {
        D.hideOthers();
        // ---------- him: lifts the arm toward you; locked in the ice he strains; the ice breaks and he reels ----------
        const lift = S.smooth(k(t, 1.8, 2.9));
        const reel = S.smooth(k(t, 4.9, 5.2)) * (1 - S.smooth(k(t, 6.0, 7.0)));
        const strain = k(t, 3.4, 4.9) * (1 - k(t, 4.9, 5.0));
        pose(ctx, [['point', lift * (1 - reel)], ['reel', reel]]);
        if (B && B.chest) B.chest.rotation.y += 0.16 * Math.sin(t * 3.1) * strain;   // straining against the ice
        // the iced arm holds the angle it froze at until the ice breaks
        if (B) {
          if (t >= 3.6 && t < 4.9) { if (!lockQ) { lockQ = {}; for (const n of bones) if (B[n]) lockQ[n] = B[n].quaternion.clone(); } for (const n in lockQ) B[n].quaternion.copy(lockQ[n]); }
          else if (t >= 4.9) lockQ = null;
        }
        // ---------- the cap and the frost ----------
        if (t >= 1.7 && !lidOff) { lidOff = true; for (let i = 0; i < 20; i++) kit.spawn('glow', top, v1.randomDirection().multiplyScalar(5).addScaledVector(D.up, 6), FROST, 0.3, 0.9, { drag: 1.5 }); }
        if (lidOff) {
          const u = k(t, 1.7, 2.6);
          capG.position.copy(top).addScaledVector(D.side, sd * tw.h * 0.45 * S.ease(u)).addScaledVector(D.dir, -tw.h * 0.3 * S.ease(u)).setY(top.y + tw.h * 0.3 * Math.sin(Math.PI * Math.min(1, u * 1.2)) - tw.h * 2.5 * Math.max(0, u - 0.75) * Math.max(0, u - 0.75));
          capG.rotation.set(1.8 * S.ease(u), 0, 0.9 * u);
          if (u >= 1) capG.visible = false;
        }
        // the jet: straight up at first, then swung over onto the arm (from 2.5), off when the arm is locked
        const on = k(t, 1.7, 1.85) * (1 - k(t, 4.05, 4.3));
        if (on > 0) {
          R.at('fore' + arm, aimP);
          const sw = S.smooth(k(t, 2.5, 2.95));
          jA.copy(top).setY(top.y + tw.h * 0.03);
          jB.copy(top).setY(top.y + tw.h * 0.9).lerp(aimP, sw);
          const mid = v3.lerpVectors(jA, jB, 0.5).addScaledVector(D.up, tw.h * 0.25 * sw);
          // two straight runs through a raised middle: a stream with some weight to it
          for (const [a, b] of [[jA, mid], [mid, jB]]) { kit.seg(a, b, tw.h * 0.07 * on, ICE, 0.45 * on); kit.seg(a, b, tw.h * 0.025 * on, FROST, 0.8 * on); }
          for (let i = 0; i < 3; i++) { const u2 = Math.random(); const p = u2 < 0.5 ? v1.lerpVectors(jA, mid, u2 * 2) : v1.lerpVectors(mid, jB, u2 * 2 - 1);
            kit.spawn('glow', p, v2.randomDirection().multiplyScalar(2.5).addScaledVector(D.up, 1), Math.random() < 0.5 ? FROST : ICE, 0.2 + Math.random() * 0.35, 0.7, { drag: 2, a: 0.6 }); }
          if (sw > 0.9) kit.flare(aimP, FROST, H * 0.16, 0.06, 0.8);
        }
        S.light(ICE, 0.35 * k(t, 2.8, 3.6) * (1 - k(t, 5.0, 6.0)), 1);
        // ---------- the ice on the arm ----------
        if (B && !shattered) {
          for (const c of ice) {
            const g = S.smooth(k(t, c.at, c.at + 0.35));
            if (g <= 0) continue;
            B[bones[c.seg]].getWorldPosition(v1); B[bones[c.seg + 1]].getWorldPosition(v2);
            c.p.lerpVectors(v1, v2, c.u).addScaledVector(c.n, H * 0.035);
            kit.shard(c.p, c.n, c.len, c.r, g, 0.25, c.spin);
          }
        }
        if (t >= 4.9 && !shattered) {
          shattered = true;
          R.at('fore' + arm, v1);
          D.hit(v1, ICE, H * 0.55, { react: 'break', power: 1500, flashK: 0.45, shake: 1.1 });
          kit.ring(v1, null, FROST, 1, H * 0.6, 0.9, 0.06);
          for (const c of ice) { c.loose = true; c.v.copy(c.n).multiplyScalar(8 + Math.random() * 10).addScaledVector(D.up, 4).addScaledVector(D.dir, 3); }
          for (let i = 0; i < 40; i++) kit.spawn('glow', v1, v2.randomDirection().multiplyScalar(6 + Math.random() * 12), Math.random() < 0.5 ? FROST : you.col, 0.16, 0.9, { drag: 1.4, grav: 6 });
        }
        if (shattered) for (const c of ice) {
          c.v.y -= 24 * dt; c.p.addScaledVector(c.v, dt);
          if (c.p.y < 0.15) { c.p.y = 0.15; c.v.multiplyScalar(0.25); }
          const fade = 1 - k(t, 6.2, 7.2);
          if (fade > 0) kit.shard(c.p, v2.copy(c.v).lengthSq() > 0.1 ? v2.copy(c.v).normalize() : D.up, c.len * 0.8, c.r * 0.8, fade, 0.2 * fade, c.spin + t * 3);
        }
        // ---------- the bots ----------
        if (t < 1.0) {
          D.put(you, you.home, v1.copy(top), -0.1 * Math.sin(Math.PI * k(t, 0.4, 0.8)));
          D.put(mate, mateStart, v1.copy(top));
        } else if (t < 4.2) {
          D.fly(you, you.home, sideA, D.go(k(t, 1.0, 1.6)), bs * 1.5, top);
          D.fly(mate, mateStart, sideB, D.go(k(t, 1.05, 1.65)), bs * 1.5, top);
          if (t > 1.5 && t < 1.95) { D.act(you, 'charge', k(t, 1.5, 1.7)); D.act(mate, 'charge', k(t, 1.5, 1.7)); }
          if (t >= 1.7 && t < 2.1) { D.act(you, 'hurt:knock', k(t, 1.7, 2.1)); D.act(mate, 'hurt:knock', k(t, 1.7, 2.1)); }
          // the helper turns the jet: braced at the rim, leaning into it
          if (t > 2.4) { D.put(mate, sideB, aimP, 0.25 * S.smooth(k(t, 2.4, 2.8))); D.act(mate, 'move:beam', 0.35 + 0.2 * k(t, 2.5, 4.0)); }
          if (t > 3.0) { const back = v3.copy(core).addScaledVector(D.dir, dist * 0.95).addScaledVector(D.side, -sd * dist * 0.4).setY(H * 0.66);
            D.fly(you, sideA, back, D.go(k(t, 3.0, 3.8)), bs * 1.5, aimP); }
        } else if (t < 6.5) {
          // the ram: from where it waited, a spinning dive through the frozen forearm, out the far side
          const from = v3.copy(core).addScaledVector(D.dir, dist * 0.95).addScaledVector(D.side, -sd * dist * 0.4).setY(H * 0.66);
          if (t < 4.6) { D.put(you, from, aimP); D.act(you, 'charge', k(t, 4.2, 4.6)); D.charge(you.p, you.col, k(t, 4.2, 4.6), 2.2); }
          else {
            const u = S.easeIn(k(t, 4.6, 4.92)), past = v2.copy(aimP).addScaledVector(v1.subVectors(aimP, from).normalize(), dist * 0.4);
            if (t < 4.92) { D.fly(you, from, aimP, u, 0, aimP, 0.5); D.act(you, 'move:spin', u, sd); D.trail(you, you.col, v1.subVectors(aimP, from).multiplyScalar(3)); }
            else { const u2 = S.ease(k(t, 4.92, 5.6)); D.fly(you, aimP, past, u2, bs, null, 0.2); }
          }
          D.put(mate, sideB, aimP, 0);
          if (t > 5.1) D.act(mate, 'attack', k(t, 5.1, 5.5));
        } else {
          const u = D.go(k(t, 6.4, 7.3));
          D.fly(you, you.p.clone(), you.home, u * 0.35 + 0.65 * u * u, H * 0.15, u > 0.8 ? mate.p : null);
          D.fly(mate, mate.p.clone(), v1.copy(you.home).addScaledVector(D.side, sd * bs * 1.1), D.go(k(t, 6.5, 7.4)) * 0.6 + 0.4 * k(t, 6.5, 7.4), H * 0.18, u > 0.8 ? you.p : null);
          if (t > 7.2) { D.cheer(you); D.cheer(mate); }
        }
        D.faces(t < 1.0 ? 'content' : t < 2.1 ? 'snap' : t < 4.2 ? 'smug' : t < 6.5 ? 'snap' : 'content', t < 1.0 ? 'smug' : t < 2.1 ? 'snap' : t < 4.9 ? 'snap' : 'content');
        S.dip = 0.1 * k(t, 4.2, 4.5) * (1 - k(t, 4.9, 5.3));
      }
      return D.run(update, () => { tw.dispose(); ctx.scene.remove(capG); capM.geometry.dispose(); capM.material.dispose(); capE.geometry.dispose(); capE.material.dispose(); });
    },
  });

  // ---------- Hard Reset ----------
  // 0 the two of you; a thick power cable runs out of the floor into his back, data pulsing up it; 1.0 the helper dives round
  // behind him and grabs it low; 1.9 braced, it hauls back and the cable goes taut; 2.45 it rips out of his back in sparks;
  // 2.5-2.9 his lights go out and the hall goes dark with them, he sags; 3.1, 3.6 one hit each, streaks of light through
  // the dark; 4.15 both at once, an X through his core; 4.8-6.0 he reboots, slowly: light comes back up him in steps and he
  // pulls himself up; 6.4 you meet up again
  TeamUp.register('hardreset', {
    name: 'Hard Reset', word: 'reset', len: 8000, power: 0, hits: [{ at: 4150, power: 1 }], share: 0.05, boss: BOSS,
    run(ctx, S) {
      const THREE = ctx.THREE, V = THREE.Vector3, D = Duo.cast(ctx, S), kit = S.kit;
      const { you, mate, H, bs } = D, R = rig(ctx);
      const v1 = new V(), v2 = new V(), v3 = new V(), core = D.core, plug = new V(), back = new V();
      const dist = Math.max(S.F.dist, H * 0.85);
      // the cable: out of a floor socket behind him and a little to the side, rising in a sag up into his back
      const sock = D.at(-dist * 0.75, dist * 0.32, 0.05);
      const N = 26, pts = Array.from({ length: N }, () => new V());
      const curve = new THREE.CatmullRomCurve3(pts.slice(0, 4));
      const RAD = H * 0.022;
      const cabMat = new THREE.ShaderMaterial({
        uniforms: { uT: { value: 0 }, uK: { value: 1 }, uCol: { value: new THREE.Color('#ff2a3c') } },
        vertexShader: 'varying vec2 vUv; varying vec3 vN; void main(){ vUv = uv; vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform float uT; uniform float uK; uniform vec3 uCol; varying vec2 vUv; varying vec3 vN;
          void main(){
            float lit = 0.35 + 0.65 * max(0.0, dot(vN, normalize(vec3(-0.3, 0.8, 0.5)))), rim = pow(1.0 - abs(vN.z), 3.0);
            float band = smoothstep(0.93, 1.0, fract(vUv.x * 10.0 - uT * 1.6));
            float stripe = smoothstep(0.82, 0.9, 1.0 - abs(fract(vUv.y * 2.0) - 0.5) * 2.0);
            vec3 c = vec3(0.07, 0.08, 0.09) * lit + vec3(0.12, 0.14, 0.16) * rim + uCol * (0.04 + stripe * 0.3 * lit + band * 1.8) * uK;
            gl_FragColor = vec4(c, 1.0); }`,
      });
      let tube = null; const cab = new THREE.Group(); cab.name = 'cine'; ctx.scene.add(cab);
      const sockM = new THREE.Mesh(new THREE.CylinderGeometry(RAD * 2.6, RAD * 3.2, RAD * 1.4, 18), new THREE.MeshBasicMaterial({ color: '#0d1316' }));
      sockM.position.copy(sock); cab.add(sockM);
      const plugM = new THREE.Mesh(new THREE.CylinderGeometry(RAD * 1.7, RAD * 1.7, RAD * 4, 12), new THREE.MeshBasicMaterial({ color: '#ff3b4a' }));
      cab.add(plugM);
      let yanked = false, out = false, flyV = new V(), lightsK = 1;
      function lay(t, grip) {
        R.at('spine', back); back.addScaledVector(D.dir, -H * 0.07);
        if (!out) plug.copy(back);
        // a sag between the socket and his back; taut once it's being pulled (grip 0..1 how taut)
        const sag = (1 - grip) * H * 0.18;
        for (let i = 0; i < N; i++) {
          const u = i / (N - 1);
          pts[i].lerpVectors(sock, plug, u);
          pts[i].y += -Math.sin(Math.PI * u) * sag + Math.sin(u * 9 + t * 2) * H * 0.004 * (1 - grip);
          if (u < 0.08) pts[i].y = Math.max(pts[i].y, sock.y + u * H * 0.4);
        }
        if (grip > 0 && !out) { const gi = Math.round(N * 0.32); pts[gi].lerp(mate.p, grip * 0.9); for (let i = 1; i < N - 1; i++) if (i !== gi) pts[i].lerp(v1.lerpVectors(pts[i - 1], pts[i + 1], 0.5), grip * 0.3); }
        curve.points = pts;
        if (tube) { tube.geometry.dispose(); cab.remove(tube); }
        tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, RAD, 8, false), cabMat); cab.add(tube);
        plugM.position.copy(plug); plugM.quaternion.setFromUnitVectors(D.up, v1.subVectors(pts[N - 1], pts[N - 3]).normalize());
      }
      const pairMid = you.home.clone().addScaledVector(D.side, bs * 0.75);
      const mateStart = you.home.clone().addScaledVector(D.side, bs * 1.6).setY(you.home.y + 0.3);
      const grabAt = new V().lerpVectors(sock, D.B, 0.32).setY(H * 0.12);
      const haul = grabAt.clone().addScaledVector(v1.subVectors(grabAt, D.B).setY(0).normalize(), bs * 3.5).setY(H * 0.2);
      // the two hits in the dark: in from either side, through him, out the other
      const youA = D.at(dist * 0.5, -dist * 0.55, H * 0.75), youB = D.at(-dist * 0.45, dist * 0.6, H * 0.6);
      const mateA = D.at(dist * 0.4, dist * 0.6, H * 0.45), mateB = D.at(-dist * 0.5, -dist * 0.55, H * 0.85);
      const youC = D.at(dist * 0.55, -dist * 0.35, H * 0.85), mateC = D.at(dist * 0.55, dist * 0.35, H * 0.85);
      D.shots([
        { at: 0, len: 1.0, cut: 1, pose: (u, t, o) => { D.two(pairMid, 1 - u * 0.05, o); o.look.lerp(core, 0.2); o.fov = 42; } },
        // behind him, low: the cable, the helper diving in and hauling it
        { at: 1.0, len: 1.55, cut: 1, pose: (u, t, o) => { o.pos.copy(D.B).addScaledVector(D.dir, -dist * 1.05).addScaledVector(D.side, -dist * 0.45).setY(H * 0.16 + u * 0.4);
          o.look.lerpVectors(grabAt, back, 0.55); o.fov = 50; } },
        // close on his back as the plug tears out
        { at: 2.55, len: 0.55, cut: 1, still: 1, pose: (u, t, o) => { o.pos.copy(D.B).addScaledVector(D.dir, -dist * 0.95).addScaledVector(D.side, dist * 0.55).setY(H * 0.36); o.look.lerpVectors(back, plug, 0.4); o.fov = 48; } },
        // the dark: wide and low, the hits read as streaks of light through his outline
        { at: 3.1, len: 1.8, cut: 1, pose: (u, t, o) => { D.at(dist * 0.95 + u * 0.8, dist * 0.08, H * 0.42, o.pos); o.look.copy(core).setY(core.y - H * 0.12); o.fov = 58; } },
        // the reboot: the light coming back up him
        { at: 4.9, len: 1.5, cut: 1, pose: (u, t, o) => { D.at(dist * 1.35 - u, -dist * 0.35, H * 0.5, o.pos); o.look.copy(core).setY(core.y - H * 0.12 + u * H * 0.05); o.fov = 44; } },
        { at: 6.4, len: 1.6, cut: 1, pose: (u, t, o) => { D.two(pairMid, 1.1 - u * 0.05, o, 0.8); } },
      ]);
      // his lights: full, out by 2.9, back in three slow steps from 4.9 (no flicker: each step holds 0.4 s)
      function lights(t) {
        if (t < 2.5) return 1;
        if (t < 2.9) return 1 - S.smooth(k(t, 2.5, 2.9)) + 0.35 * Math.max(0, Math.sin(Math.PI * k(t, 2.55, 2.75))) * (1 - k(t, 2.5, 2.9));
        if (t < 4.9) return 0.03;
        if (t < 5.3) return 0.03 + 0.3 * S.smooth(k(t, 4.9, 5.05));
        if (t < 5.7) return 0.33 + 0.3 * S.smooth(k(t, 5.3, 5.45));
        return 0.63 + 0.37 * S.smooth(k(t, 5.7, 5.95));
      }
      let h1 = false, h2 = false, h3 = false;
      function update(t, dt) {
        D.hideOthers();
        lightsK = lights(t);
        if (ctx.boss.lights) ctx.boss.lights(lightsK);
        // the hall goes dark with him: its lights down, the frame darker; the bots keep their own glow
        const dark = 1 - Math.min(1, (lightsK - 0.03) / 0.97);
        S.light('#1a2a40', 0.6 * dark, 1 - 0.75 * dark);
        S.dip = 0.42 * dark;
        cabMat.uniforms.uT.value = t; cabMat.uniforms.uK.value = out ? Math.max(0, 1 - k(t, 2.45, 2.7)) : 1;
        // ---------- him: sags as the power goes, hangs, pulls himself up as it comes back ----------
        const sag = S.smooth(k(t, 2.5, 3.0)) * (1 - S.smooth(k(t, 5.0, 6.2)));
        pose(ctx, [['fall', sag * 0.35], ['reel', sag * 0.6], ['roar', S.smooth(k(t, 5.7, 6.0)) * (1 - S.smooth(k(t, 6.3, 7.0))) * 0.8]]);
        if (R.B && R.B.head) R.B.head.rotation.x += 0.5 * sag;   // head down while the power's out
        // ---------- the cable ----------
        const grip = S.smooth(k(t, 1.9, 2.4)) * (out ? 0 : 1);
        if (t >= 2.45 && !out) {
          out = true; flyV.subVectors(plug, grabAt).normalize().multiplyScalar(-4).addScaledVector(D.up, 8);
          D.hit(plug, SPARK, H * 0.3, { ring: false, react: 'stagger', power: 500, flashK: 0.35, shake: 0.8 });
          for (let i = 0; i < 40; i++) kit.spawn('glow', plug, v1.randomDirection().multiplyScalar(5 + Math.random() * 9), Math.random() < 0.5 ? SPARK : '#ff3b3b', 0.12, 0.7, { drag: 1.5, grav: 8 });
        }
        if (out) { flyV.y -= 20 * dt; plug.addScaledVector(flyV, dt); if (plug.y < 0.2) { plug.y = 0.2; flyV.multiplyScalar(0.3); } }
        lay(t, grip);
        if (!out && grip > 0.5 && Math.random() < 0.5) kit.spawn('glow', back, v1.randomDirection().multiplyScalar(4), SPARK, 0.1, 0.4, { drag: 2, grav: 5 });
        // ---------- the bots ----------
        if (t < 1.0) {
          D.put(you, you.home, v1.copy(core), 0);
          D.put(mate, mateStart, v1.copy(back), 0);
          if (t > 0.55) D.act(mate, 'move:pass', k(t, 0.55, 1.0), 1);
        } else if (t < 3.1) {
          // the helper dives round behind him to the cable and hauls; your bot rises and waits in the dark
          const via = v3.copy(D.B).addScaledVector(D.side, dist * 0.8).setY(H * 0.35);
          const u = k(t, 1.0, 1.85);
          if (u < 1) { const a = D.go(u); if (a < 0.5) D.fly(mate, mateStart, via, a * 2, bs, null); else D.fly(mate, via, grabAt, a * 2 - 1, bs * 0.5, grabAt); }
          else if (t < 2.45) { D.put(mate, v1.lerpVectors(grabAt, haul, S.smooth(k(t, 1.9, 2.45))), back, -0.35 * k(t, 1.9, 2.2)); D.act(mate, 'charge', k(t, 1.85, 2.45)); }
          else { D.put(mate, v1.copy(haul).addScaledVector(v2.subVectors(haul, grabAt).normalize(), bs * 1.4 * S.ease(k(t, 2.45, 2.9))), back, 0.2); D.act(mate, 'hurt:knock', k(t, 2.45, 2.95)); }
          D.fly(you, you.home, youA, D.go(k(t, 1.3, 2.4)), bs, core);
        } else if (t < 6.4) {
          // the hits in the dark: you, then the helper, then both at once in an X
          if (t < 3.35) { D.put(you, youA, core); D.act(you, 'charge', k(t, 3.1, 3.3)); D.fly(mate, mate.p.clone(), mateA, D.go(k(t, 2.9, 3.4)), bs, core); }
          if (t >= 3.3 && t < 3.6) { const u = S.easeIn(k(t, 3.3, 3.55)); D.fly(you, youA, youB, u, 0, youB, 0.5); D.act(you, 'move:slash', u, 1); D.trail(you, you.col, v1.subVectors(youB, youA).multiplyScalar(2.5)); }
          if (t >= 3.6 && t < 4.3) { D.fly(you, youB, youC, D.go(k(t, 3.6, 4.0)), H * 0.2, core); }
          if (t >= 3.35 && t < 3.8) { D.put(mate, mateA, core); D.act(mate, 'charge', k(t, 3.35, 3.8)); }
          if (t >= 3.8 && t < 4.1) { const u = S.easeIn(k(t, 3.8, 4.05)); D.fly(mate, mateA, mateB, u, 0, mateB, 0.5); D.act(mate, 'move:slash', u, -1); D.trail(mate, mate.col, v1.subVectors(mateB, mateA).multiplyScalar(2.5)); }
          if (t >= 4.1 && t < 4.4) D.fly(mate, mateB, mateC, D.go(k(t, 4.1, 4.4)), H * 0.2, core);
          if (t >= 4.4 && t < 4.75) {
            // the X: both dive through the core from the front corners at once
            const u = S.easeIn(k(t, 4.4, 4.7));
            const yo = v3.copy(core).addScaledVector(v1.subVectors(core, youC).normalize(), dist * 0.6);
            D.fly(you, youC, yo, u, 0, yo, 0.5); D.act(you, 'move:slash', u, 1); D.trail(you, you.col, v1.subVectors(yo, youC).multiplyScalar(2.5));
            const mo = v2.copy(core).addScaledVector(v1.subVectors(core, mateC).normalize(), dist * 0.6);
            D.fly(mate, mateC, mo, u, 0, mo, 0.5); D.act(mate, 'move:slash', u, -1); D.trail(mate, mate.col, v1.subVectors(mo, mateC).multiplyScalar(2.5));
          }
          if (t >= 4.75) {
            const u = S.ease(k(t, 4.75, 6.2));
            const yo = v3.copy(core).addScaledVector(v1.subVectors(core, youC).normalize(), dist * 0.6), mo = v2.copy(core).addScaledVector(v1.subVectors(core, mateC).normalize(), dist * 0.6);
            const yEnd = core.clone().addScaledVector(D.dir, dist * 0.85).addScaledVector(D.side, -bs * 1.3).setY(H * 0.4), mEnd = core.clone().addScaledVector(D.dir, dist * 0.85).addScaledVector(D.side, bs * 1.3).setY(H * 0.4);
            D.fly(you, yo.clone(), yEnd, u, H * 0.25, core); D.fly(mate, mo.clone(), mEnd, u, H * 0.25, core);
          }
          // each hit: the streak leaves a seam of light across him that fades, and the dark lights up round it
          if (!h1 && t >= 3.45) { h1 = true; D.hit(core, you.col, H * 0.35, { react: 'flinch', power: 600, ring: false, flashK: 0.3, shake: 0.6 }); }
          if (!h2 && t >= 3.95) { h2 = true; D.hit(core, mate.col, H * 0.35, { react: 'flinch', power: 600, ring: false, flashK: 0.3, shake: 0.6 }); }
          if (!h3 && t >= 4.62) { h3 = true; D.hit(core, you.col, H * 0.6, { react: 'break', power: 1500, flashK: 0.5, shake: 1.1 }); kit.ring(core, null, mate.col, 1, H * 0.8, 0.8, 0.07); }
          // the streaks stay a moment where the bots cut through, wide and bright against the dark
          const SW = H * 0.06;
          for (const [a, b, at, col] of [[youA, youB, 3.45, you.col], [mateA, mateB, 3.95, mate.col]]) { const f = 1 - k(t, at, at + 1.0); if (t >= at - 0.1 && f > 0) { const g = S.smooth(k(t, at - 0.1, at + 0.05)) * f; kit.seg(a, b, SW * g, col, 0.7 * g); kit.seg(a, b, SW * 0.3 * g, D.HI, 0.9 * g); kit.flare(core, col, H * 0.25 * g, 0.06, 0.9); } }
          if (t >= 4.55) { const f = 1 - k(t, 4.62, 5.7), g = S.smooth(k(t, 4.55, 4.65)) * f; if (g > 0) { const yo = v3.copy(core).addScaledVector(v1.subVectors(core, youC).normalize(), dist * 0.6); kit.seg(youC, yo, SW * 1.2 * g, you.col, 0.75 * g); kit.seg(youC, yo, SW * 0.35 * g, D.HI, 0.9 * g); const mo = v2.copy(core).addScaledVector(v1.subVectors(core, mateC).normalize(), dist * 0.6); kit.seg(mateC, mo, SW * 1.2 * g, mate.col, 0.75 * g); kit.seg(mateC, mo, SW * 0.35 * g, D.HI, 0.9 * g); } }
          // the reboot: a line of red light climbs him with each step
          if (t >= 4.9 && t < 6.0) { const y = D.B.y + H * (0.15 + 0.85 * ((lightsK - 0.03) / 0.97)); kit.ring(v1.copy(D.B).setY(y).addScaledVector(D.dir, 0), D.up, '#ff2a3c', H * 0.25, H * 0.26, 0.05, 0.08); }
        } else {
          const u = D.go(k(t, 6.4, 7.3));
          D.fly(you, you.p.clone(), you.home, u * 0.35 + 0.65 * u * u, H * 0.15, u > 0.8 ? mate.p : null);
          D.fly(mate, mate.p.clone(), v1.copy(you.home).addScaledVector(D.side, bs * 1.1), D.go(k(t, 6.5, 7.4)) * 0.6 + 0.4 * k(t, 6.5, 7.4), H * 0.18, u > 0.8 ? you.p : null);
          if (t > 7.3) { D.cheer(you); D.cheer(mate); }
        }
        D.faces(t < 1.0 ? 'content' : t < 3.1 ? 'smug' : t < 4.9 ? 'snap' : t < 6.4 ? 'worried' : 'content', t < 1.0 ? 'smug' : t < 2.5 ? 'snap' : t < 3.1 ? 'smug' : t < 4.9 ? 'snap' : 'content');
      }
      return D.run(update, () => {
        if (ctx.boss.lights) ctx.boss.lights(1);
        if (tube) tube.geometry.dispose();
        ctx.scene.remove(cab); cabMat.dispose(); sockM.geometry.dispose(); sockM.material.dispose(); plugM.geometry.dispose(); plugM.material.dispose();
      });
    },
  });
})();
