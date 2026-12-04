// The team-ups that play on any boss (js/app/combat/teamup.js). Each is a short film of your bot and the helper who
// called it, 7 to 8 s, built on Duo (duo.js) and CineKit. Beats are listed above each one in seconds.
(() => {
  if (!window.TeamUp || !window.Duo) return;
  const { k, } = { k: (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a))) };

  // Crossfire: 0 the two of you side by side, a nod; 1.3 you split to either side of the boss; 2.6 each charges;
  // 3.8 both fire and the beams cross on its core; 5.6 the X bursts; 6.4 you meet again
  TeamUp.register('crossfire', {
    name: 'Crossfire', word: 'crossfire', len: 8000, power: 0, hits: [{ at: 5600, power: 1 }], share: 0.05,
    run(ctx, S) {
      const THREE = ctx.THREE, V = THREE.Vector3, D = Duo.cast(ctx, S), kit = S.kit, { ease, smooth } = S;
      const { you, mate, H, bs } = D;
      const R = Math.max(S.F.dist * 0.85, H * 0.95);
      const pairMid = you.home.clone().addScaledVector(D.side, bs * 0.75);
      const mateStart = you.home.clone().addScaledVector(D.side, bs * 1.5).setY(you.home.y + 0.3);
      const L = D.at(R * 0.45, -R * 0.95, H * 0.5), Rt = D.at(R * 0.45, R * 0.95, H * 0.5);
      const core = D.core, back = new V(), v1 = new V(), v2 = new V(), mY = new V(), mM = new V();
      const muz = (a, out) => out.copy(a.p).addScaledVector(v2.subVectors(core, a.p).normalize(), 1.1);
      D.shots([
        { at: 0, len: 1.3, cut: 1, pose: (u, t, o) => { D.two(pairMid, 1 - u * 0.06, o); o.fov = 38; } },
        { at: 1.3, len: 1.3, cut: 1, pose: (u, t, o) => { D.at(R * 1.75 - u * 2, R * 0.15, H * 0.95, o.pos); o.look.copy(core).setY(core.y - H * 0.1); o.fov = 54; } },
        // the charge: over your bot's shoulder, then the camera swings across the boss to the helper's
        { at: 2.6, len: 1.2, cut: 1, push: 0.03, pose: (u, t, o) => { const w = S.smooth(k(u, 0.35, 0.8));
          const A = v1.copy(you.p).addScaledVector(v2.subVectors(you.p, core).normalize(), bs * 3).addScaledVector(D.up, bs * 0.5).addScaledVector(D.side, -bs * 0.9);
          const B = v2.copy(mate.p).addScaledVector(back.subVectors(mate.p, core).normalize(), bs * 3).addScaledVector(D.up, bs * 0.5).addScaledVector(D.side, bs * 0.9);
          o.pos.lerpVectors(A, B, w).addScaledVector(D.dir, Math.sin(Math.PI * w) * R * 0.45).addScaledVector(D.up, Math.sin(Math.PI * w) * H * 0.25);
          o.look.lerpVectors(v1.lerpVectors(you.p, core, 0.3), v2.lerpVectors(mate.p, core, 0.3), w); o.fov = 42 + 10 * Math.sin(Math.PI * w); } },
        { at: 3.8, len: 3.0, cut: 1, pose: (u, t, o) => { D.at(R * 1.25 + u * 1.5, 0, H * 0.32, o.pos); o.look.copy(core); o.fov = 50 + u * 4; } },
        { at: 6.8, len: 1.2, cut: 1, pose: (u, t, o) => { D.two(pairMid, 1.1 - u * 0.06, o, 0.8); } },
      ]);
      let burst = false;
      function update(t) {
        D.hideOthers();
        // ---------- where they are ----------
        if (t < 1.3) {
          D.put(you, you.home, v1.copy(mateStart).lerp(core, t < 0.7 ? 0.1 : 0.6), -0.12 * Math.sin(Math.PI * k(t, 0.55, 0.95)));
          D.put(mate, mateStart, v1.copy(you.home).lerp(core, t < 0.75 ? 0.1 : 0.6), -0.12 * Math.sin(Math.PI * k(t, 0.6, 1.0)));
        } else if (t < 6.4) {
          const u = D.go(k(t, 1.3, 2.5)), u2 = D.go(k(t, 1.42, 2.6));
          D.fly(you, you.home, L, u, 2.5, t > 2.3 ? core : null);
          D.fly(mate, mateStart, Rt, u2, 2.5, t > 2.4 ? core : null);
          // the split: your bot barrel-rolls out, the helper peels off the other way
          if (t < 2.5) { D.act(you, 'move:spin', k(t, 1.3, 2.4), -1); D.act(mate, 'move:pass', k(t, 1.42, 2.5), 1); }
          else if (t < 3.8) { D.act(you, 'charge', k(t, 2.6, 3.8)); D.act(mate, 'charge', k(t, 2.7, 3.8)); }
          // firing: braced into the beam, pushed back a little by it
          else if (t < 5.7) { D.act(you, 'move:beam', 0.35 + 0.3 * k(t, 3.8, 5.6)); D.act(mate, 'move:beam', 0.35 + 0.3 * k(t, 3.8, 5.6));
            const r = 0.25 * bs * S.smooth(k(t, 3.8, 4.2)) * (1 - S.smooth(k(t, 5.6, 6.2))); you.g && you.g.position.addScaledVector(v1.subVectors(you.p, core).normalize(), r); mate.g && mate.g.position.addScaledVector(v1.subVectors(mate.p, core).normalize(), r); }
          if (t < 2.4 && t > 1.35) { D.trail(you, you.col, v1.subVectors(L, you.home).multiplyScalar(1.2)); D.trail(mate, mate.col, v1.subVectors(Rt, mateStart).multiplyScalar(1.2)); }
        } else {
          const u = D.go(k(t, 6.3, 7.4));
          D.fly(you, L, you.home, u, H * 0.35, u > 0.8 ? mate.p : null);
          D.fly(mate, Rt, v1.copy(you.home).addScaledVector(D.side, bs * 1.1), D.go(k(t, 6.4, 7.5)), H * 0.45, u > 0.8 ? you.p : null);
          if (t > 7.2) { D.cheer(you); D.cheer(mate); }
          if (t > 7.4 && t < 7.55) { mM.lerpVectors(you.p, mate.p, 0.5); kit.flare(mM, D.HI, 0.45, 0.25, 0.8); }
        }
        // ---------- the charge ----------
        muz(you, mY); muz(mate, mM);
        const ck = k(t, 2.6, 3.8);
        if (ck > 0 && ck < 1) { D.charge(mY, you.col, ck, 2.4); D.charge(mM, mate.col, ck, 2.4); kit.flare(mY, you.col, 0.4 + ck * 1.1, 0.06, 1); kit.flare(mM, mate.col, 0.4 + ck * 1.1, 0.06, 1); }
        // ---------- the beams and the X ----------
        if (t >= 3.8 && t < 5.9) {
          const w = 0.25 + 0.75 * ease(k(t, 3.8, 4.4)), f = 1 - k(t, 5.6, 5.9);
          D.beam(mY, core, you.col, w, f); D.beam(mM, core, mate.col, w, f);
          // the X burns into the boss where they cross, facing the shot
          const xk = ease(k(t, 4.2, 5.2)) * f, arm = H * 0.32 * xk;
          if (xk > 0) {
            back.subVectors(ctx.camera.position, core).normalize();
            const r = v1.crossVectors(back, D.up).normalize(), up = v2.crossVectors(r, back).normalize();
            for (const [s, col] of [[1, you.col], [-1, mate.col]]) {
              const a = new V().copy(core).addScaledVector(r, arm * s).addScaledVector(up, arm), b = new V().copy(core).addScaledVector(r, -arm * s).addScaledVector(up, -arm);
              a.addScaledVector(back, 0.6); b.addScaledVector(back, 0.6);
              kit.seg(a, b, 0.55, col, 0.9); kit.seg(a, b, 0.14, D.HI, 1.1);
            }
          }
          kit.flare(core, D.HI, 1.5 + 1.2 * w, 0.06, 0.9);
          if (Math.random() < 0.5) kit.spawn('glow', core, v1.randomDirection().multiplyScalar(8), Math.random() < 0.5 ? you.col : mate.col, 0.2, 0.5, { drag: 2 });
          S.shake(0.1);
        }
        if (!burst && t >= 5.6) { burst = true; D.hit(core, you.col, H * 0.55, { react: 'break', power: 1200, flashK: 0.55 }); kit.ring(core, null, mate.col, 1, H * 0.9, 0.8, 0.07); }
        // ---------- faces ----------
        D.faces(t < 1.3 ? (t < 0.6 ? 'content' : 'smug') : t < 5.6 ? 'snap' : 'content', t < 1.3 ? 'smug' : t < 5.6 ? 'snap' : 'content');
        S.dip = 0.18 * k(t, 3.6, 4.0) * (1 - k(t, 5.6, 6.2));
      }
      return D.run(update);
    },
  });

  // Handoff: 0 the helper flies in and grabs your bot; 0.9 they spin, faster, rising; 2.6 it lets go and your bot flies
  // at the boss like a thrown spear; 3.3 straight through its core and out the back; 4.0 the helper's beam follows
  // through the hole; 4.8 your bot swings round and back to it
  TeamUp.register('handoff', {
    name: 'Handoff', word: 'handoff', len: 7600, power: 0, hits: [{ at: 3300, power: 1 }], share: 0.05,
    run(ctx, S) {
      const THREE = ctx.THREE, V = THREE.Vector3, D = Duo.cast(ctx, S), kit = S.kit, { ease, smooth } = S;
      const { you, mate, H, bs } = D;
      const core = D.core, v1 = new V(), v2 = new V(), vel = new V(), last = new V();
      const ctr = you.home.clone().addScaledVector(D.side, bs * 0.7).addScaledVector(D.up, 0.4);
      const mateFrom = mate.home.clone();
      let ang = Math.atan2(you.home.z - ctr.z, you.home.x - ctr.x), w = 0;
      const rel = new V(), out = new V(), out2 = new V();
      const exitP = new V(), hole = new V();
      let thrown = false, inHit = false;
      D.shots([
        { at: 0, len: 0.9, cut: 1, pose: (u, t, o) => { D.two(ctr, 0.95, o, 0.45); o.fov = 40; } },
        { at: 0.9, len: 1.7, cut: 1, pose: (u, t, o) => { const a = 0.6 + u * 0.9; o.pos.copy(ctr).addScaledVector(D.dir, Math.cos(a) * bs * 3.8).addScaledVector(D.side, Math.sin(a) * bs * 3.8).addScaledVector(D.up, bs * 0.6 + u * 2); o.look.copy(ctr).setY(ctr.y + u * 2.6); o.fov = 46; } },
        { at: 2.6, len: 0.75, cut: 1, push: 0.15, pose: (u, t, o) => { v1.subVectors(core, exitP).normalize(); o.pos.copy(exitP).addScaledVector(v1, -bs * 2.6).addScaledVector(D.up, bs * 0.9).addScaledVector(D.side, bs * 1.2); o.look.lerpVectors(you.p, core, 0.5); o.fov = 54; } },   // from where it was thrown, watching it go
        { at: 3.35, len: 1.45, cut: 1, pose: (u, t, o) => { D.at(H * 0.5, H * 1.25, H * 0.55, o.pos); o.look.copy(core); o.fov = 56 - u * 4; } },
        { at: 4.8, len: 2.8, cut: 1, pose: (u, t, o) => { v1.lerpVectors(mate.p, you.p, 0.5); o.pos.copy(v1).addScaledVector(D.dir, bs * 4.2 + H * 0.4 * (1 - S.smooth(u * 1.6))).addScaledVector(D.up, bs * 0.5).addScaledVector(D.side, bs * 0.4); o.look.copy(v1); o.fov = 44; } },
      ]);
      function update(t, dt) {
        D.hideOthers();
        last.copy(you.p);
        if (t < 0.9) {
          // the helper comes in and takes hold
          const u = D.go(k(t, 0, 0.8));
          rel.copy(you.home).addScaledVector(D.side, bs * 1.4);
          D.fly(mate, mateFrom, rel, u, 1.2, you.p);
          D.put(you, you.home, mate.p);
          D.act(mate, 'move:dive', k(t, 0, 0.8));
          if (t > 0.72) { v1.lerpVectors(you.p, mate.p, 0.5); kit.flare(v1, D.HI, 0.5 + 0.3 * Math.sin(t * 6), 0.06, 1); }
        } else if (t < 2.6) {
          // the spin: round their middle, faster and rising
          const u = k(t, 0.9, 2.6);
          w = 3 + 13 * u * u; ang += w * dt;
          const c = v2.copy(ctr).addScaledVector(D.up, 2.6 * smooth(u));
          out.set(Math.cos(ang), 0, Math.sin(ang)).multiplyScalar(bs * 0.7);
          D.put(you, v1.copy(c).add(out), c, 0.5 * u);
          out2.copy(out).negate();
          D.put(mate, rel.copy(c).add(out2), c, 0.5 * u);
          D.act(you, 'move:leap', 0.35 + 0.2 * u); D.act(mate, 'move:spin', (u * 3) % 1);
          v1.lerpVectors(you.p, mate.p, 0.5); kit.seg(you.p, mate.p, 0.16, D.HI, 0.8);
          if (u > 0.3) { kit.line(you.p, vel.set(-Math.sin(ang), 0, Math.cos(ang)).multiplyScalar(-2), you.col, 0.5 + u * 1.2, 0.08, 0.16, { a: 0.7 }); kit.line(mate.p, vel.multiplyScalar(-1), mate.col, 0.5 + u * 1.2, 0.08, 0.16, { a: 0.7 }); }
          if (u > 0.98) exitP.copy(you.p);
        } else if (t < 3.3) {
          // thrown: straight at the core, the last bit fast
          if (!thrown) { thrown = true; exitP.copy(you.p); kit.ring(you.p, null, D.HI, 0.3, 3, 0.35, 0.1); S.shake(0.4); }
          const u = Math.pow(k(t, 2.6, 3.3), 1.6);
          D.put(you, v1.lerpVectors(exitP, core, u), core, 1.0);
          D.put(mate, mate.p, you.p, 0);
          D.act(you, 'combo', 0.4 + 0.5 * u); D.act(mate, 'attack', k(t, 2.6, 3.0));
          vel.subVectors(you.p, last).divideScalar(Math.max(dt, 1e-3));
          kit.line(you.p, v2.copy(vel).multiplyScalar(-0.12), you.col, 3 + u * 4, 0.25, 0.25, { a: 0.9 });
          if (Math.random() < 0.6) kit.spawn('glow', you.p, v2.randomDirection().multiplyScalar(2), D.HI, 0.15, 0.3, {});
          D.charge(you.p, you.col, 0.5, 1.2);
        } else if (t < 4.8) {
          // through and out the back, then up and round
          if (!inHit) { inHit = true; hole.copy(core); D.hit(core, you.col, H * 0.5, { react: 'break', power: 1400 }); }
          const u = ease(k(t, 3.3, 3.9));
          v1.subVectors(core, exitP).normalize();
          const far = v2.copy(core).addScaledVector(v1, H * 0.7).setY(core.y + H * 0.15);
          D.put(you, rel.lerpVectors(core, far, u), far, 0.6 * (1 - u));
          // the helper's beam through the hole
          const bk = k(t, 3.95, 4.15) * (1 - k(t, 4.55, 4.8));
          D.put(mate, mate.p, core, 0);
          D.act(you, 'move:uppercut', k(t, 3.3, 4.0)); if (t > 3.9) D.act(mate, 'move:beam', k(t, 3.9, 4.8));
          if (bk > 0) { D.beam(v1.copy(mate.p).addScaledVector(v2.subVectors(core, mate.p).normalize(), 1), v2.copy(core).addScaledVector(v2.subVectors(core, mate.p).normalize(), H * 0.6), mate.col, 0.7, bk); kit.flare(core, mate.col, 3, 0.06, bk); }
          if (t > 4.15 && t - dt <= 4.15) D.hit(core, mate.col, H * 0.35, { react: 'stagger', power: 600, ring: false, flashK: 0.4 });
        } else {
          // round and back beside the helper
          const u = D.go(k(t, 4.8, 6.1));
          v1.subVectors(core, exitP).normalize();
          const far = v2.copy(core).addScaledVector(v1, H * 0.7).setY(core.y + H * 0.15);
          const home = rel.copy(mate.p).addScaledVector(D.side, -bs * 1.1);
          D.fly(you, far, home, u, H * 0.4, u > 0.85 ? core : home);
          D.put(mate, mate.p, u > 0.7 ? you.p : core);
          if (u > 0.05 && u < 0.9) D.trail(you, you.col, vel.subVectors(home, far));
          if (u < 0.8) D.act(you, 'move:spin', u / 0.8); if (t > 6.1) { D.cheer(you); D.cheer(mate); }
        }
        D.faces(t < 0.9 ? 'content' : t < 2.6 ? 'snap' : t < 4.8 ? 'snap' : 'smug', t < 2.6 ? 'smug' : t < 4.8 ? 'snap' : 'content');
        S.dip = 0.15 * k(t, 2.5, 2.7) * (1 - k(t, 3.4, 4.2));
      }
      return D.run(update);
    },
  });

  // Uplink: 0 the helper sets down on the floor in front of the boss as your bot climbs high over it; 1.2 a beam from
  // the helper up into your bot; 2.8 a ring opens under your bot and a target ring on the floor round the boss;
  // 3.6 the column comes down; 5.2 it fades and your bot drops back down beside the helper
  TeamUp.register('uplink', {
    name: 'Uplink', word: 'uplink', len: 7600, power: 0, hits: [{ at: 3600, power: 1 }], share: 0.05,
    run(ctx, S) {
      const THREE = ctx.THREE, V = THREE.Vector3, D = Duo.cast(ctx, S), kit = S.kit, { ease, smooth } = S;
      const { you, mate, H, B, bs } = D;
      const R = Math.max(S.F.dist * 0.85, H * 0.95);
      const core = D.core, v1 = new V(), v2 = new V(), v3 = new V();
      const ground = D.at(R * 0.62, R * 0.3, mate.hov * 0.75 + 0.3), high = D.at(R * 0.12, -R * 0.08, H * 1.55);
      const youFrom = you.home.clone(), mateFrom = mate.home.clone();
      const floor = B.clone().setY(0.12), mateFloor = ground.clone().setY(0.12);
      let rings = 0, hitAt = 0, landed = false;
      D.shots([
        // tilt up with your bot as it climbs
        { at: 0, len: 1.2, cut: 1, push: 0, pose: (u, t, o) => { o.pos.copy(you.p).addScaledVector(D.side, bs * 2.6).addScaledVector(D.dir, bs * 2.6).addScaledVector(D.up, bs * 1.5); o.look.copy(you.p).lerp(core, 0.3);   // from above, with the lit arena floor behind the bot (from below it climbed into black sky) o.fov = 50; } },   // riding up with it, the boss below
        { at: 1.2, len: 1.6, cut: 1, pose: (u, t, o) => { D.at(R * 1.0 + u, R * 0.85, H * 0.4, o.pos); o.look.lerpVectors(ground, high, 0.42); o.fov = 58; } },
        // over its shoulder, circling, looking down at the target on the floor
        { at: 2.8, len: 0.8, cut: 1, push: 0.12, pose: (u, t, o) => { const a = -0.6 + u * 0.8; o.pos.copy(high).addScaledVector(D.dir, Math.cos(a) * bs * 2.6).addScaledVector(D.side, Math.sin(a) * bs * 2.6).addScaledVector(D.up, bs * 1.6); o.look.lerpVectors(high, floor, 0.65); o.fov = 60; } },
        // the column: a crane down from high to the floor as it hits
        { at: 3.6, len: 1.9, cut: 1, pose: (u, t, o) => { D.at(R * 1.45 - u * 1.2, -R * 0.75, H * (0.95 - 0.6 * S.smooth(u)), o.pos); o.look.copy(B).setY(H * (0.9 - 0.3 * S.smooth(u))); o.fov = 58; } },
        { at: 5.5, len: 2.1, cut: 1, pose: (u, t, o) => { o.pos.copy(ground).addScaledVector(D.dir, bs * 3.4).addScaledVector(D.side, -bs * 0.6).addScaledVector(D.up, bs * 0.6); o.look.copy(ground).addScaledVector(D.side, -bs * 0.55).setY(ground.y + 0.8); o.fov = 42; } },
      ]);
      function update(t, dt) {
        D.hideOthers();
        // ---------- where they are ----------
        const u0 = D.go(k(t, 0, 1.1));
        D.fly(mate, mateFrom, ground, u0, 1, t > 1.0 ? high : null, 0);
        // your bot climbs in a corkscrew, then hangs there with a slow bob
        const cu = D.go(k(t, 0, 1.3)), sw = (1 - cu) * bs * 1.2;
        v2.lerpVectors(youFrom, high, cu).addScaledVector(D.side, Math.sin(cu * 7) * sw).addScaledVector(D.dir, Math.cos(cu * 7) * sw * 0.6);
        if (t > 1.3) v2.y += Math.sin((t - 1.3) * 2.4) * bs * 0.08;
        if (t < 5.5) D.put(you, v2, t > 1.2 ? (t > 2.8 ? floor : ground) : high, t > 2.8 ? -1.1 * smooth(k(t, 2.8, 3.3)) : 0);
        else { const back = v1.copy(ground).addScaledVector(D.side, -bs * 1.15).setY(ground.y + 0.6); D.fly(you, high, back, D.go(k(t, 5.5, 6.6)), 0, t > 6.4 ? mate.p : back, 0); }
        if (t > 6.4) D.put(mate, ground, you.p);
        // bodies: the climb a spin, the helper bracing into its beam, your bot taking the power in, then driving down
        if (t < 1.3) D.act(you, 'move:spin', k(t, 0, 1.3));
        else if (t < 3.6) D.act(you, 'spell', 0.15 + 0.4 * k(t, 1.3, 3.6));
        else if (t < 5.2) D.act(you, 'move:beam', 0.4 + 0.2 * k(t, 3.6, 5.2));
        if (t > 1.0 && t < 3.7) D.act(mate, 'move:cast', 0.3 + 0.4 * k(t, 1.0, 3.7));
        if (t > 6.5) { D.cheer(you); D.cheer(mate); }
        // ---------- the dish on the floor and the beam up ----------
        if (t > 1.0 && t < 5.4 && t - rings > 0.45) { rings = t; kit.ring(mateFloor, D.up, mate.col, 0.6, 3.2, 0.7, 0.06); }
        const up = k(t, 1.2, 1.6) * (1 - k(t, 3.4, 3.7));
        if (up > 0) {
          D.beam(v1.copy(mate.p).setY(mate.p.y + 0.6), v2.copy(you.p).setY(you.p.y - 0.8), mate.col, 0.4 + 0.45 * k(t, 1.2, 2.8), up);
          D.charge(you.p, mate.col, k(t, 1.2, 3.4), 2.2);
          kit.flare(you.p, you.col, 0.6 + 1.4 * k(t, 1.2, 3.4), 0.06, 1);
        }
        // ---------- the halo and the target ring ----------
        const hk = ease(k(t, 2.8, 3.5)) * (1 - k(t, 5.0, 5.6));
        if (hk > 0) {
          kit.ring(v1.copy(you.p).setY(you.p.y - 1.1), D.up, you.col, 0.1, 0.2 + 3.2 * hk, 0.05, 0.12);
          kit.ring(floor, D.up, you.col, 0.1, H * 0.55 * hk, 0.05, 0.05);
        }
        // ---------- the column ----------
        const ck = k(t, 3.6, 3.75) * (1 - k(t, 5.0, 5.5));
        if (ck > 0) {
          const w = H * 0.07 * (0.5 + 0.5 * ease(k(t, 3.6, 4.0)));
          D.beam(v1.copy(you.p).setY(you.p.y - 1.1), floor, you.col, w * 2.2, ck * 0.8);
          D.beam(v1.copy(you.p).setY(you.p.y - 1.1), floor, D.HI, w * 0.7, ck);
          if (t - hitAt > 0.35 && t < 5.0) { hitAt = t; kit.ring(floor, D.up, you.col, 0.5, H * 0.8, 0.6, 0.06); S.shake(0.45); }
          if (Math.random() < 0.8) kit.spawn('glow', v1.copy(floor).addScaledVector(v2.randomDirection().setY(0), 1.5), v3.set((Math.random() - 0.5) * 10, 8 + Math.random() * 8, (Math.random() - 0.5) * 10), Math.random() < 0.4 ? D.HI : you.col, 0.2, 0.8, { drag: 1.2, grav: 6 });
        }
        if (!landed && t >= 3.65) { landed = true; D.hit(v1.copy(B).setY(H * 0.35), you.col, H * 0.6, { react: 'break', power: 1500 }); }
        D.faces(t < 1.2 ? 'smug' : t < 5.2 ? 'snap' : 'content', t < 1.2 ? 'content' : t < 5.2 ? 'snap' : 'smug');
        S.dip = 0.28 * k(t, 2.7, 3.4) * (1 - k(t, 5.0, 5.8));
      }
      return D.run(update);
    },
  });
})();
