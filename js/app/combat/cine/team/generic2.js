// The other seven team-ups that play on any boss (js/app/combat/teamup.js; generic.js has the first three).
(() => {
  if (!window.TeamUp || !window.Duo) return;
  const k = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a)));
  // a two-shot in front of the pair, looking back at them with the boss behind
  const twoShot = (D, mid, dist, up, o) => { D.two(mid, Math.abs(dist) / (D.bs * 3.4), o, up / D.bs); };

  // Pincer: 0 both draw blades; 1.0 they dash past the boss from opposite sides, crossing behind it; 1.6 they stop back
  // to back behind it; 2.4 a beat of quiet, blades flicked off; 3.2 both cuts open on it in an X; 5.0 they come round
  TeamUp.register('pincer', {
    name: 'Pincer', word: 'pincer', len: 7400, power: 0, hits: [{ at: 3200, power: 1 }], share: 0.05,
    run(ctx, S) {
      const THREE = ctx.THREE, V = THREE.Vector3, D = Duo.cast(ctx, S), kit = S.kit, { ease, smooth } = S;
      const { you, mate, H, bs } = D, core = D.core;
      const R = Math.max(S.F.dist * 0.85, H * 0.95);
      const mid = you.home.clone().addScaledVector(D.side, bs * 0.75), mateStart = you.home.clone().addScaledVector(D.side, bs * 1.5);
      const yA = D.at(R * 0.75, -R * 0.7, H * 0.55), yB = D.at(-R * 0.55, R * 0.42, H * 0.42);
      const mA = D.at(R * 0.75, R * 0.7, H * 0.62), mB = D.at(-R * 0.55, -R * 0.42, H * 0.48);
      const v1 = new V(), v2 = new V(), tipY = new V(), tipM = new V();
      const cutsY = [], cutsM = [];   // the line each blade leaves in the air
      const blade = (a, len, out) => out.copy(a.p).addScaledVector(v1.set(Math.sin(a.g ? a.g.rotation.y : 0), 0, Math.cos(a.g ? a.g.rotation.y : 0)), bs * 0.4).addScaledVector(D.up, len);
      D.shots([
        { at: 0, len: 1.0, cut: 1, pose: (u, t, o) => twoShot(D, mid, -bs * 3.4 + u * 0.5, bs * 0.5, o) },
        { at: 1.0, len: 0.6, cut: 1, pose: (u, t, o) => { D.at(R * 1.6, 0, H * 0.55, o.pos); o.look.copy(core); o.fov = 58; } },
        { at: 1.6, len: 1.6, cut: 1, pose: (u, t, o) => { D.at(-R * 1.05 - u * 0.6, R * 0.45, H * 0.8, o.pos); o.look.lerpVectors(yB, mB, 0.5).lerp(core, 0.35); o.fov = 48; } },
        { at: 3.2, len: 1.8, cut: 1, pose: (u, t, o) => { D.at(R * 1.45 + u, R * 0.35, H * 0.5, o.pos); o.look.copy(core); o.fov = 54; } },
        { at: 5.0, len: 2.4, cut: 1, pose: (u, t, o) => { v1.lerpVectors(you.p, mate.p, 0.5); o.pos.copy(v1).addScaledVector(D.dir, bs * 4 + R * 0.4 * (1 - S.smooth(u * 1.4))).addScaledVector(D.up, bs * 0.9); o.look.copy(v1); o.fov = 46; } },
      ]);
      let opened = false;
      function update(t, dt) {
        D.hideOthers();
        const bl = ease(k(t, 0.3, 0.7)) * (1 - k(t, 2.6, 2.9)) + ease(k(t, 4.9, 5.0)) * 0;
        if (t < 1.0) {
          D.put(you, you.home, core); D.put(mate, mateStart, core);
        } else if (t < 1.6) {
          // the dash: in to the flank, then across behind it, in one fast stroke
          const u = Math.pow(k(t, 1.0, 1.5), 0.8);
          if (u < 0.35) { D.fly(you, you.home, yA, u / 0.35, 0, core, 0.6); D.fly(mate, mateStart, mA, u / 0.35, 0, core, 0.6); }
          else { D.fly(you, yA, yB, (u - 0.35) / 0.65, 0, yB, 0.9); D.fly(mate, mA, mB, (u - 0.35) / 0.65, 0, mB, 0.9); cutsY.push(you.p.clone()); cutsM.push(mate.p.clone()); }
        } else if (t < 5.0) {
          // back to back behind the boss, facing away from it
          D.put(you, yB, v1.copy(yB).multiplyScalar(2).sub(core).setY(yB.y), 0);
          D.put(mate, mB, v2.copy(mB).multiplyScalar(2).sub(core).setY(mB.y), 0);
        } else {
          const u = smooth(k(t, 5.0, 6.2));
          D.fly(you, yB, you.home, u, H * 0.4, u > 0.85 ? mate.p : you.home);
          D.fly(mate, mB, mateStart, u, H * 0.4, u > 0.85 ? you.p : mateStart);
          if (u > 0 && u < 0.9) { D.trail(you, you.col, v1.subVectors(you.home, yB)); D.trail(mate, mate.col, v1.subVectors(mateStart, mB)); }
        }
        // the blades: up from each bot's front, out while they cut, flicked off in the quiet
        if (bl > 0.02) {
          for (const [a, tip] of [[you, tipY], [mate, tipM]]) { blade(a, bs * 1.4 * bl, tip); v2.copy(a.p).addScaledVector(D.up, bs * 0.2); kit.seg(v2, tip, 0.22, a.col, 0.9 * bl); kit.seg(v2, tip, 0.06, D.HI, 1.1 * bl); }
        }
        if (t > 2.6 && t - dt <= 2.6) { kit.flare(tipY, you.col, 1.2, 0.3, 1); kit.flare(tipM, mate.col, 1.2, 0.3, 1); }
        // the cut lines hang in the air, thin, until they open
        const hang = 1 - k(t, 3.2, 3.6);
        if (hang > 0) for (const [L, col] of [[cutsY, you.col], [cutsM, mate.col]]) for (let i = 1; i < L.length; i++) kit.seg(L[i - 1], L[i], 0.06 + 0.25 * k(t, 3.0, 3.2), col, 0.8 * hang);
        // the X opens on the boss
        if (!opened && t >= 3.2) {
          opened = true;
          D.hit(core, you.col, H * 0.5, { react: 'break', power: 1400 });
          for (const [a, b, col] of [[yA, yB, you.col], [mA, mB, mate.col]]) for (let i = 0; i < 24; i++) { v1.lerpVectors(a, b, 0.25 + 0.5 * i / 23); kit.spawn('glow', v1, v2.randomDirection().multiplyScalar(5), col, 0.25, 0.8, { drag: 2, grav: 3 }); }
        }
        if (t > 3.2 && t < 4.6) { const f = 1 - k(t, 3.3, 4.6); const off = v1.copy(core).addScaledVector(D.dir, H * 0.12); kit.seg(v2.copy(off).addScaledVector(D.side, -H * 0.35).addScaledVector(D.up, H * 0.28), v1.copy(off).addScaledVector(D.side, H * 0.35).addScaledVector(D.up, -H * 0.28), 0.6, you.col, f); v1.copy(core).addScaledVector(D.dir, H * 0.12); kit.seg(v2.copy(v1).addScaledVector(D.side, H * 0.35).addScaledVector(D.up, H * 0.28), v1.addScaledVector(D.side, -H * 0.35).addScaledVector(D.up, -H * 0.28), 0.6, mate.col, f); }
        if (t < 1.0) { D.act(you, 'move:slash', 0.3 * k(t, 0.3, 1.0), -1); D.act(mate, 'move:slash', 0.3 * k(t, 0.3, 1.0), 1); }
        else if (t < 1.6) { D.act(you, 'move:slash', 0.3 + 0.5 * k(t, 1.0, 1.55), -1); D.act(mate, 'move:slash', 0.3 + 0.5 * k(t, 1.0, 1.55), 1); }
        else if (t < 3.2) { D.act(you, 'move:parry', 0.5); D.act(mate, 'move:parry', 0.5); }
        else if (t < 5.0) { D.act(you, 'move:hop', k(t, 3.25, 3.9)); D.act(mate, 'move:hop', k(t, 3.35, 4.0)); }
        else if (t < 6.2) { D.act(you, 'move:pass', k(t, 5.0, 6.2)); D.act(mate, 'move:pass', k(t, 5.0, 6.2), -1); }
        else { D.cheer(you); D.cheer(mate); }
        D.faces(t < 1 ? 'smug' : t < 3.2 ? 'snap' : 'content', t < 1 ? 'smug' : t < 3.2 ? 'snap' : 'content');
        S.dip = 0.3 * k(t, 2.3, 2.6) * (1 - k(t, 3.2, 3.5));
      }
      return D.run(update);
    },
  });

  // Overclock: 0 the helper comes in behind your bot and plugs a cable into its back; 1.2 your bot runs hot; 2.2 it fires a
  // fast barrage into the boss; 4.6 one big last shot; 5.0 the helper unplugs it and it vents steam
  TeamUp.register('overclock', {
    name: 'Overclock', word: 'overclock', len: 7600, power: 0, hits: [{ at: 4600, power: 1 }], share: 0.05,
    run(ctx, S) {
      const THREE = ctx.THREE, V = THREE.Vector3, D = Duo.cast(ctx, S), kit = S.kit, { ease, smooth } = S;
      const { you, mate, H, bs } = D, core = D.core;
      const HOT = '#ff7a2e';
      const behind = you.home.clone().addScaledVector(D.dir, bs * 1.4).addScaledVector(D.side, bs * 0.6).addScaledVector(D.up, bs * 0.35);
      const v1 = new V(), v2 = new V(), v3 = new V(), mz = new V();
      const bolts = [];
      let nextBolt = 2.2, big = false;
      D.shots([
        { at: 0, len: 1.2, cut: 1, pose: (u, t, o) => { o.pos.copy(you.home).addScaledVector(D.side, -bs * 3).addScaledVector(D.dir, bs * 0.4).addScaledVector(D.up, bs * 0.4); o.look.lerpVectors(you.home, behind, 0.5); o.fov = 40; } },
        { at: 1.2, len: 1.0, cut: 1, pose: (u, t, o) => { o.pos.copy(you.home).addScaledVector(D.dir, -bs * 2.4 + u * 0.3).addScaledVector(D.up, bs * 0.3); o.look.copy(you.home); o.fov = 38; } },
        { at: 2.2, len: 1.4, cut: 1, pose: (u, t, o) => { o.pos.copy(you.home).addScaledVector(D.dir, bs * 2.2).addScaledVector(D.side, -bs * 1.8).addScaledVector(D.up, bs * 0.8); o.look.lerpVectors(you.home, core, 0.7); o.fov = 50; } },
        { at: 3.6, len: 1.4, cut: 1, pose: (u, t, o) => { S.at(D.B, H * 0.9, -H * 1.1, H * 0.5, o.pos); o.look.lerpVectors(you.home, core, 0.55); o.fov = 56; } },
        { at: 5.0, len: 2.6, cut: 1, pose: (u, t, o) => { o.pos.copy(you.home).addScaledVector(D.dir, -bs * 3.2).addScaledVector(D.side, bs * 0.5).addScaledVector(D.up, bs * 0.6); o.look.lerpVectors(you.home, behind, 0.4); o.fov = 42; } },
      ]);
      function update(t, dt) {
        D.hideOthers();
        D.put(you, v1.copy(you.home).addScaledVector(D.dir, bs * 0.18 * S.smooth(k(t, 2.2, 2.6)) * (1 - S.smooth(k(t, 4.8, 5.4)))), core, 0);   // pushed back by its own barrage
        const inU = ease(k(t, 0, 0.9)), outU = smooth(k(t, 5.2, 6.0));
        D.fly(mate, mate.home, behind, inU, 0.8, you.p, 0);
        if (outU > 0) D.put(mate, v2.copy(behind).addScaledVector(D.side, bs * 0.8 * outU), you.p, 0);
        // the cable: a sagging line from the helper to your bot's back
        const plugged = k(t, 0.8, 1.1) * (1 - k(t, 5.1, 5.3));
        if (plugged > 0) {
          const n = 8; v1.copy(mate.p);
          for (let i = 1; i <= n; i++) { const u = i / n; v2.lerpVectors(mate.p, you.p, u * plugged).addScaledVector(D.up, -Math.sin(Math.PI * u) * bs * 0.35); kit.seg(v1, v2, 0.1, HOT, 0.9); v1.copy(v2); }
          if (Math.random() < 0.5) { v2.lerpVectors(mate.p, you.p, (t * 2) % 1); kit.flare(v2, HOT, 0.3, 0.1, 1); }
        }
        // running hot: heat round your bot, more as it goes
        const hot = k(t, 1.2, 2.0) * (1 - k(t, 5.0, 6.4));
        if (hot > 0) { kit.flare(you.p, HOT, bs * (0.5 + 0.4 * hot), 0.05, 0.6 * hot); if (Math.random() < hot * 0.6) kit.spawn('glow', v1.copy(you.p).addScaledVector(v2.randomDirection(), bs * 0.5), v3.set(0, 2, 0), HOT, 0.12, 0.5, { a: 0.8 }); }
        // the barrage
        mz.copy(you.p).addScaledVector(v1.subVectors(core, you.p).normalize(), bs * 0.5);
        while (t >= nextBolt && nextBolt < 4.5) {
          const aim = new V().copy(core).add(v2.set((Math.random() - 0.5) * H * 0.35, (Math.random() - 0.5) * H * 0.35, (Math.random() - 0.5) * H * 0.2));
          bolts.push({ at: nextBolt, from: mz.clone(), to: aim, len: 0.22 });
          kit.flare(mz, HOT, 0.6, 0.08, 1);
          nextBolt += 0.075;
        }
        for (let i = bolts.length - 1; i >= 0; i--) {
          const b = bolts[i], u = (t - b.at) / b.len;
          if (u >= 1) { kit.flare(b.to, HOT, 1.6, 0.25, 1); for (let j = 0; j < 5; j++) kit.spawn('glow', b.to, v2.randomDirection().multiplyScalar(7), Math.random() < 0.4 ? D.HI : HOT, 0.15, 0.4, { drag: 2 }); bolts.splice(i, 1); S.shake(0.15); continue; }
          v1.lerpVectors(b.from, b.to, u); v2.lerpVectors(b.from, b.to, Math.max(0, u - 0.18));
          kit.seg(v2, v1, 0.18, HOT, 1); kit.seg(v2, v1, 0.05, D.HI, 1.2);
        }
        if (!big && t >= 4.6) { big = true; D.beam(mz, core, HOT, 1.2, 1); D.hit(core, HOT, H * 0.55, { react: 'break', power: 1500 }); }
        if (t > 4.6 && t < 4.9) D.beam(mz, core, HOT, 1.2 * (1 - k(t, 4.6, 4.9)), 1 - k(t, 4.6, 4.9));
        // the vent: steam from your bot, a pale plume
        if (t > 5.2 && t < 6.8 && Math.random() < 0.9) kit.spawn('dust', v1.copy(you.p).addScaledVector(D.up, bs * 0.3), v2.set((Math.random() - 0.5) * 1.5, 3 + Math.random() * 2, (Math.random() - 0.5) * 1.5), '#9fb3bd', 0.5 + Math.random() * 0.4, 1.1, { a: 0.35, grow: 1.5, drag: 0.8 });
        if (t > 0.8 && t < 5.2) D.act(mate, 'move:cast', 0.3 + 0.3 * k(t, 0.8, 5.2));
        if (t > 1.2 && t < 2.2) D.act(you, 'charge', k(t, 1.2, 2.2));
        else if (t >= 2.2 && t < 4.6) D.act(you, 'move:volley', ((t - 2.2) * 1.25) % 1);
        else if (t >= 4.6 && t < 5.2) D.act(you, 'combo', k(t, 4.6, 5.2));
        else if (t >= 5.2 && t < 6.3) D.act(you, 'hurt:stiff', k(t, 5.2, 6.3));
        if (t > 6.5) { D.cheer(you); D.cheer(mate); }
        D.faces(t < 1.2 ? 'content' : t < 4.8 ? 'snap' : t < 6.4 ? 'dizzySpiral' : 'content', t < 4.8 ? 'smug' : 'content');
      }
      return D.run(update);
    },
  });

  // Rally: your bot one side of the boss, the helper the other; an orb goes back and forth through it, bigger and
  // faster each pass, each pass a hit; the last one bursts inside it
  TeamUp.register('rally', {
    name: 'Rally', word: 'rally', len: 7800, power: 0, hits: [{ at: 5600, power: 1 }], share: 0.05,
    run(ctx, S) {
      const THREE = ctx.THREE, V = THREE.Vector3, D = Duo.cast(ctx, S), kit = S.kit, { ease, smooth } = S;
      const { you, mate, H, bs } = D, core = D.core;
      const R = Math.max(S.F.dist * 0.85, H * 0.95);
      const yP = D.at(R * 0.8, -R * 0.55, H * 0.45), mP = D.at(-R * 0.6, R * 0.55, H * 0.55);
      // the passes: [from, to, start, len]; the last ends in the core
      const P = [[0, 1, 1.4, 0.95], [1, 0, 2.4, 0.8], [0, 1, 3.25, 0.62], [1, 0, 3.92, 0.5], [0, 2, 4.98, 0.55]];
      const v1 = new V(), v2 = new V(), orb = new V(), last = new V();
      let hitN = 0, burst = false;
      const posOf = i => (i === 0 ? you.p : i === 1 ? mate.p : core);
      D.shots([
        { at: 0, len: 1.4, cut: 1, pose: (u, t, o) => { D.at(R * 1.5, -R * 1.2, H * 0.55, o.pos); o.look.lerpVectors(yP, core, 0.6); o.fov = 54; } },
        { at: 1.4, len: 2.5, cut: 1, pose: (u, t, o) => { v1.subVectors(mP, yP).normalize(); v2.crossVectors(v1, D.up).normalize(); if (v2.dot(D.dir) < 0) v2.negate(); o.pos.copy(core).addScaledVector(v2, R * 1.45).addScaledVector(D.up, H * 0.15); o.look.copy(core); o.fov = 60; } },
        { at: 3.9, len: 1.1, cut: 1, pose: (u, t, o) => { o.pos.copy(you.p).addScaledVector(v1.subVectors(you.p, core).normalize(), bs * 2.6).addScaledVector(D.up, bs * 0.5).addScaledVector(D.side, -bs * 0.7); o.look.lerpVectors(you.p, core, 0.4); o.fov = 44; } },
        { at: 5.0, len: 1.2, cut: 1, pose: (u, t, o) => { v1.subVectors(core, you.p).normalize(); o.pos.copy(you.p).addScaledVector(v1, -bs * 2 + u * R * 0.4).addScaledVector(D.up, bs * 0.6); o.look.copy(core); o.fov = 52; } },
        { at: 6.2, len: 1.6, cut: 1, pose: (u, t, o) => { D.at(R * 1.5, R * 0.2, H * 0.5, o.pos); o.look.copy(core); o.fov = 56; } },
      ]);
      function update(t, dt) {
        D.hideOthers();
        const u0 = ease(k(t, 0, 1.2));
        D.fly(you, you.home, yP, u0, 2, core); D.fly(mate, mate.home, mP, u0, H * 0.3, core);
        last.copy(orb);
        let size = 0.5;
        if (t >= 1.0 && t < 1.4) { orb.copy(you.p).addScaledVector(v1.subVectors(core, you.p).normalize(), bs * 0.6); size = 0.5 * k(t, 1.0, 1.4); }
        for (let i = 0; i < P.length; i++) {
          const [a, b, s0, len] = P[i];
          if (t < s0 || t > s0 + len + (i === P.length - 1 ? 0 : 0.6)) continue;
          const u = Math.min(1, (t - s0) / len);
          orb.lerpVectors(posOf(a), posOf(b), u); orb.y += Math.sin(Math.PI * u) * (i === P.length - 1 ? 0 : bs * 0.6);
          size = 0.5 + 0.35 * i;
          // through the core: a hit
          if (i < P.length - 1 && hitN <= i && u >= 0.5) { hitN = i + 1; D.hit(core, i % 2 ? mate.col : you.col, H * (0.18 + 0.05 * i), { react: 'flinch', power: 300, ring: false, flash: false, shake: 0.35 }); }
          // batted: a swing and a ring at the bot that sends it
          if (t - dt < s0 && t >= s0) { const by = posOf(a); kit.ring(by, null, D.HI, 0.2, bs * 1.2, 0.3, 0.12); kit.flare(by, i % 2 ? mate.col : you.col, bs * 0.8, 0.25, 1.2); S.shake(0.2); }
          break;
        }
        if (t >= 1.0 && t < 5.55) {
          const col = Math.floor((t - 1.4) / 0.9) % 2 ? mate.col : you.col;
          kit.flare(orb, col, size * 2.2, 0.05, 1); kit.flare(orb, D.HI, size * 0.9, 0.05, 1);
          if (dt > 0 && last.lengthSq() > 0) kit.seg(last, orb, size * 0.5, col, 0.6);
        }
        if (!burst && t >= 5.53) { burst = true; D.hit(core, you.col, H * 0.6, { react: 'break', power: 1500 }); kit.ring(core, null, mate.col, 1, H * 0.9, 0.9, 0.07); }
        if (t > 6.2) { const u = D.go(k(t, 6.2, 7.2)); D.fly(you, yP, v1.copy(D.at(R * 0.85, -R * 0.1, H * 0.45)), u, 1, core); D.fly(mate, mP, v2.copy(D.at(R * 0.85, R * 0.12, H * 0.48)), u, H * 0.3, core); }
        for (const [a, b2, s0] of P) { const by = a === 0 ? you : a === 1 ? mate : null; if (by && t > s0 - 0.25 && t < s0 + 0.3) D.act(by, a === 0 && s0 > 4.9 ? 'combo' : 'move:slash', k(t, s0 - 0.25, s0 + 0.3), a === 0 ? -1 : 1); }
        if (t > 6.9) { D.cheer(you); D.cheer(mate); }
        D.faces(t < 5.5 ? 'snap' : 'content', t < 5.5 ? 'snap' : 'smug');
      }
      return D.run(update);
    },
  });

  // Lockdown: you circle the boss in opposite directions, one high and tilted, one low; your trails hang as two rings;
  // the rings close in round it into a cage and squeeze; it bursts
  TeamUp.register('lockdown', {
    name: 'Lockdown', word: 'lockdown', len: 7800, power: 0, hits: [{ at: 5400, power: 1 }], share: 0.05,
    run(ctx, S) {
      const THREE = ctx.THREE, V = THREE.Vector3, D = Duo.cast(ctx, S), kit = S.kit, { ease, smooth } = S;
      const { you, mate, H, bs } = D, core = D.core;
      const R0 = Math.max(S.F.dist * 0.7, H * 0.8);
      const v1 = new V(), v2 = new V(), q = new THREE.Quaternion();
      const a0 = Math.atan2(D.dir.z, D.dir.x);
      // each ring: tilted about a different axis, so the two cross over the boss like a cage
      const tilt = [new THREE.Quaternion().setFromAxisAngle(D.side, 0.45), new THREE.Quaternion().setFromAxisAngle(D.dir, -0.5)];
      const ringPt = (i, ang, r, out) => out.set(Math.cos(ang) * r, 0, Math.sin(ang) * r).applyQuaternion(tilt[i]).add(core);
      const angOf = (i, t) => a0 + (i ? -1 : 1) * (ease(k(t, 0.6, 3.6)) * Math.PI * 4 + (i ? 0.3 : 0));
      let burst = false;
      D.shots([
        { at: 0, len: 0.8, cut: 1, pose: (u, t, o) => twoShot(D, v1.copy(you.home).addScaledVector(D.side, bs * 0.75), -bs * 3.4, bs * 0.5, o) },
        { at: 0.8, len: 2.8, cut: 1, pose: (u, t, o) => { const a = a0 + 0.5 + u * 0.8; o.pos.set(Math.cos(a) * R0 * 2.1, H * (0.9 - 0.2 * u), Math.sin(a) * R0 * 2.1).add(v2.copy(D.B).setY(0)); o.look.copy(core); o.fov = 56; } },
        { at: 3.6, len: 1.8, cut: 1, pose: (u, t, o) => { D.at(R0 * 1.9 - u * 2, R0 * 0.3, H * 0.35, o.pos); o.look.copy(core); o.fov = 54; } },
        { at: 5.4, len: 2.4, cut: 1, pose: (u, t, o) => { D.at(R0 * 2.2, -R0 * 0.4, H * 0.6, o.pos); o.look.copy(core); o.fov = 56; } },
      ]);
      function update(t, dt) {
        D.hideOthers();
        const r = R0 * (1 - 0.55 * ease(k(t, 3.6, 5.2)));
        const ring = (1 - k(t, 5.4, 5.7));
        for (const [i, a] of [[0, you], [1, mate]]) {
          const ang = angOf(i, t);
          if (t < 0.8) D.fly(a, a.home, ringPt(i, a0 + (i ? 0.3 : 0), R0, v1), D.go(k(t, 0, 0.8)), 0, core);
          else if (t < 5.4) { ringPt(i, ang, r, v1); ringPt(i, ang + (i ? -0.1 : 0.1), r, v2); D.put(a, v1, v2, 0.5); }
          else { const u = D.go(k(t, 5.6, 6.8)); D.fly(a, ringPt(i, angOf(i, 5.4), r, v1), v2.copy(you.home).addScaledVector(D.side, i * bs * 1.4), u, H * 0.2, u > 0.8 ? core : v2); }
          // the ring it leaves: as much of the circle as it has flown, all of it after the first lap
          if (t > 0.8 && ring > 0) {
            const done = Math.min(Math.PI * 2, Math.abs(ang - a0 - (i ? 0.3 : 0)) * (i ? 1 : 1)), n = 40, w = 0.12 + 0.3 * k(t, 3.6, 5.2);
            for (let j = 0; j < n; j++) {
              const u1 = j / n, u2 = (j + 1) / n; if (u2 * Math.PI * 2 > done) break;
              const s = i ? 1 : -1;
              ringPt(i, ang + s * u1 * done, r, v1); ringPt(i, ang + s * u2 * done, r, v2);
              kit.seg(v1, v2, w, a.col, 0.85 * ring * (1 - 0.6 * u1 * (done < Math.PI * 2 ? 1 : 0)));
            }
          }
        }
        if (t > 4.6 && t < 5.4) { S.shake(0.2 * k(t, 4.6, 5.4)); if (Math.random() < 0.6) kit.spawn('glow', core, v1.randomDirection().multiplyScalar(4), Math.random() < 0.5 ? you.col : mate.col, 0.2, 0.4, { drag: 2 }); }
        if (!burst && t >= 5.4) { burst = true; D.hit(core, you.col, H * 0.6, { react: 'break', power: 1500 }); kit.ring(core, null, mate.col, 1, H * 1.0, 0.9, 0.07); }
        if (t > 0.8 && t < 3.6) { D.act(you, 'move:dive', 0.45); D.act(mate, 'move:dive', 0.45); }
        else if (t >= 3.6 && t < 5.4) { D.act(you, 'move:cast', 0.3 + 0.4 * k(t, 3.6, 5.4)); D.act(mate, 'move:cast', 0.3 + 0.4 * k(t, 3.6, 5.4)); }
        if (t > 6.6) { D.cheer(you); D.cheer(mate); }
        D.faces(t < 0.8 ? 'smug' : t < 5.4 ? 'snap' : 'content', t < 0.8 ? 'content' : t < 5.4 ? 'snap' : 'smug');
        S.dip = 0.2 * k(t, 3.4, 3.8) * (1 - k(t, 5.4, 6.0));
      }
      return D.run(update);
    },
  });

  // Mirror: 0 the helper flies up beside the boss and raises a panel of light; 1.6 your bot fires into it; 2.4 the beam
  // splits off the panel into a fan of beams that arc over and rain down on the boss; 4.8 the last lands; 5.4 regroup
  TeamUp.register('mirror', {
    name: 'Mirror', word: 'mirror', len: 7400, power: 0, hits: [{ at: 4400, power: 1 }], share: 0.05,
    run(ctx, S) {
      const THREE = ctx.THREE, V = THREE.Vector3, D = Duo.cast(ctx, S), kit = S.kit, { ease, smooth } = S;
      const { you, mate, H, bs } = D, core = D.core;
      const R = Math.max(S.F.dist * 0.85, H * 0.95);
      const mP = D.at(R * 0.35, R * 0.75, H * 1.05), panelAt = D.at(R * 0.42, R * 0.52, H * 1.0);
      const yP = D.at(R * 0.95, -R * 0.35, H * 0.55);
      // the panel: a hex of light with a bright edge
      const g = new THREE.Group(); ctx.scene.add(g);
      const hexGeo = new THREE.CircleGeometry(1, 6), edgeGeo = new THREE.RingGeometry(0.94, 1, 6);
      const fillM = new THREE.MeshBasicMaterial({ color: mate.col, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
      const edgeM = new THREE.MeshBasicMaterial({ color: mate.col, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
      g.add(new THREE.Mesh(hexGeo, fillM), new THREE.Mesh(edgeGeo, edgeM));
      g.position.copy(panelAt);
      const N = 9, rays = [];
      for (let i = 0; i < N; i++) { const a = (i / (N - 1) - 0.5) * 1.6; rays.push({ s: 2.6 + i * 0.12, land: new V().copy(core).addScaledVector(D.side, Math.sin(a) * H * 0.28).addScaledVector(D.dir, Math.cos(a * 2) * H * 0.12).addScaledVector(D.up, (Math.random() - 0.3) * H * 0.25), a }); }
      const v1 = new V(), v2 = new V(), v3 = new V(), mz = new V();
      let landed = 0;
      D.shots([
        { at: 0, len: 1.6, cut: 1, pose: (u, t, o) => { D.at(R * 1.4, R * 1.4, H * 0.75, o.pos); o.look.lerpVectors(panelAt, core, 0.4); o.fov = 52; } },
        { at: 1.6, len: 0.9, cut: 1, pose: (u, t, o) => { o.pos.copy(you.p).addScaledVector(v1.subVectors(you.p, panelAt).normalize(), bs * 2.4).addScaledVector(D.side, -bs * 0.8).addScaledVector(D.up, bs * 0.3); o.look.lerpVectors(you.p, panelAt, 0.45); o.fov = 46; } },
        { at: 2.5, len: 2.9, cut: 1, pose: (u, t, o) => { D.at(R * 1.5 + u * 1.5, -R * 0.25, H * 0.75, o.pos); o.look.copy(core).setY(core.y + H * 0.2); o.fov = 60; } },
        { at: 5.4, len: 2.0, cut: 1, pose: (u, t, o) => twoShot(D, v1.copy(you.home).addScaledVector(D.side, bs * 0.75), -bs * 3.4, bs * 0.5, o) },
      ]);
      function update(t, dt) {
        D.hideOthers();
        const u0 = ease(k(t, 0, 1.2)), back = smooth(k(t, 5.4, 6.4));
        D.fly(mate, mate.home, mP, u0, 2, panelAt);
        D.fly(you, you.home, yP, u0, 1, t > 1.2 ? panelAt : core);
        if (back > 0) { D.fly(mate, mP, v1.copy(you.home).addScaledVector(D.side, bs * 1.4), back, 1, you.p); D.fly(you, yP, you.home, back, 1, mate.p); }
        // the panel faces halfway between your bot and the boss, so the beam glances off it toward the boss
        const pk = ease(k(t, 0.8, 1.4)) * (1 - k(t, 4.8, 5.3));
        g.visible = pk > 0.01;
        if (g.visible) {
          v1.subVectors(you.p, panelAt).normalize(); v2.subVectors(core, panelAt).normalize(); v3.addVectors(v1, v2).normalize();
          g.lookAt(v1.copy(panelAt).add(v3)); g.scale.setScalar(bs * 1.5 * pk);
          fillM.opacity = 0.18 * pk + 0.2 * k(t, 1.6, 1.8) * (1 - k(t, 2.4, 3.0)); edgeM.opacity = 0.9 * pk;
        }
        // your beam into the panel
        mz.copy(you.p).addScaledVector(v1.subVectors(panelAt, you.p).normalize(), bs * 0.5);
        const bk = k(t, 1.6, 1.75) * (1 - k(t, 3.0, 3.3));
        if (bk > 0) { D.beam(mz, panelAt, you.col, 0.5 + 0.3 * k(t, 1.6, 2.4), bk); kit.flare(panelAt, D.HI, bs * 0.8, 0.05, bk); }
        if (t < 1.6) D.charge(mz, you.col, k(t, 0.8, 1.6), 2);
        // the fan: each ray leaves the panel, arcs over and comes down on the boss
        for (const r of rays) {
          const u = k(t, r.s - 0.2, r.s + 0.9);
          if (u <= 0 || u >= 1.4) continue;
          const top = v3.copy(panelAt).lerp(r.land, 0.5).addScaledVector(D.up, H * 0.5).addScaledVector(D.side, Math.sin(r.a) * H * 0.3);
          const pt = (x, out) => { const a = 1 - x; return out.copy(panelAt).multiplyScalar(a * a).addScaledVector(top, 2 * a * x).addScaledVector(r.land, x * x); };
          const head = Math.min(1, u), tail = Math.max(0, u - 0.35), n = 6;
          for (let j = 0; j < n; j++) { pt(tail + (head - tail) * j / n, v1); pt(tail + (head - tail) * (j + 1) / n, v2); kit.seg(v1, v2, 0.28, you.col, 0.9); kit.seg(v1, v2, 0.08, D.HI, 1); }
          if (!r.hit && u >= 1) { r.hit = true; landed++; kit.flare(r.land, you.col, H * 0.12, 0.35, 1.1); kit.ring(r.land, null, D.HI, 0.2, H * 0.15, 0.35, 0.1); S.shake(0.3); if (landed === N) D.hit(core, you.col, H * 0.5, { react: 'break', power: 1400, ring: true }); else if (landed === 3 && ctx.boss && ctx.boss.react) ctx.boss.react('flinch', 300); }
        }
        if (t > 0.8 && t < 4.8) D.act(mate, 'move:parry', 0.5 * Math.min(1, k(t, 0.8, 1.3)));
        if (t > 0.6 && t < 1.6) D.act(you, 'charge', k(t, 0.6, 1.6));
        else if (t >= 1.6 && t < 3.2) D.act(you, 'move:beam', 0.35 + 0.3 * k(t, 1.6, 3.2));
        if (t > 6.3) { D.cheer(you); D.cheer(mate); }
        D.faces(t < 1.6 ? 'smug' : t < 5.2 ? 'snap' : 'content', t < 5.2 ? 'snap' : 'content');
        S.dip = 0.22 * k(t, 1.4, 1.8) * (1 - k(t, 4.8, 5.4));
      }
      return D.run(update, () => { ctx.scene.remove(g); hexGeo.dispose(); edgeGeo.dispose(); fillM.dispose(); edgeM.dispose(); });
    },
  });

  // Slingshot: 0 the helper sets two pylons on the floor in front of the boss; 1.2 a band of light between their tips, your
  // bot settles in it; 1.8 the helper draws it back; 3.4 release, your bot punches through the boss; 4.2 out the far side;
  // 5.0 the pylons fold and you regroup
  TeamUp.register('slingshot', {
    name: 'Slingshot', word: 'slingshot', len: 7400, power: 0, hits: [{ at: 3700, power: 1 }], share: 0.05,
    run(ctx, S) {
      const THREE = ctx.THREE, V = THREE.Vector3, D = Duo.cast(ctx, S), kit = S.kit, { ease, smooth } = S;
      const { you, mate, H, bs } = D, core = D.core;
      const R = Math.max(S.F.dist * 0.85, H * 0.95);
      const front = D.at(R * 0.95, 0, 0), span = Math.max(bs * 2.2, H * 0.22), tall = Math.max(bs * 2.2, you.home.y + bs * 0.4);
      // the pylons: a dark post with a lit tip and a ring at the foot
      const g = new THREE.Group(); ctx.scene.add(g);
      const postGeo = new THREE.CylinderGeometry(0.12, 0.22, 1, 8), tipGeo = new THREE.OctahedronGeometry(0.35);
      const postM = new THREE.MeshStandardMaterial({ color: '#0b1218', metalness: 0.6, roughness: 0.4 }), tipM = new THREE.MeshBasicMaterial({ color: mate.col, fog: false });
      const pyl = [-1, 1].map(s => { const p = new THREE.Group(), post = new THREE.Mesh(postGeo, postM), tip = new THREE.Mesh(tipGeo, tipM); post.scale.y = tall; post.position.y = tall / 2; tip.position.y = tall; p.add(post, tip); p.position.copy(front).addScaledVector(D.side, s * span); g.add(p); return { p, tip }; });
      const tipA = new V(), tipB = new V(), seat = new V(), pull = new V(), v1 = new V(), v2 = new V(), from = new V(), exit = new V();
      let landed = false, through = false;
      D.shots([
        { at: 0, len: 1.8, cut: 1, pose: (u, t, o) => { o.pos.copy(front).addScaledVector(D.dir, R * 0.6).addScaledVector(D.side, R * 0.55).addScaledVector(D.up, tall * 0.9); o.look.copy(front).setY(tall * 0.6).lerp(core, 0.25); o.fov = 50; } },
        { at: 1.8, len: 1.6, cut: 1, pose: (u, t, o) => { o.pos.copy(pull).addScaledVector(D.dir, bs * 3.2).addScaledVector(D.side, bs * 1.4).addScaledVector(D.up, bs * 0.9); o.look.lerpVectors(pull, core, 0.45); o.fov = 48 - u * 4; } },
        { at: 3.4, len: 0.7, cut: 1, pose: (u, t, o) => { D.at(R * 0.5, R * 1.25, H * 0.45, o.pos); o.look.lerpVectors(front, core, 0.6).setY(core.y); o.fov = 58; } },
        { at: 4.1, len: 1.3, cut: 1, pose: (u, t, o) => { D.at(-R * 0.75, R * 0.95, H * 0.7, o.pos); o.look.copy(core); o.fov = 56; } },
        { at: 5.4, len: 2.0, cut: 1, pose: (u, t, o) => { v1.lerpVectors(you.p, mate.p, 0.5); o.pos.copy(v1).addScaledVector(D.dir, bs * 4).addScaledVector(D.up, bs * 0.8); o.look.copy(v1); o.fov = 44; } },
      ]);
      function update(t, dt) {
        D.hideOthers();
        // the pylons rise out of the floor, and fold back down at the end
        const up = ease(k(t, 0.3, 1.0)) * (1 - ease(k(t, 5.0, 5.6)));
        g.visible = up > 0.01;
        for (const P of pyl) P.p.scale.set(1, Math.max(0.001, up), 1);
        tipA.copy(pyl[0].p.position).setY(tall * up); tipB.copy(pyl[1].p.position).setY(tall * up);
        seat.lerpVectors(tipA, tipB, 0.5);
        // drawn back: the seat pulled away from the boss
        const draw = ease(k(t, 1.8, 3.2)), rel = t >= 3.4;
        pull.copy(seat).addScaledVector(D.dir, rel ? 0 : bs * 2.6 * draw).setY(seat.y - (rel ? 0 : bs * 0.3 * draw));
        // the helper: drops off the pylons, then holds your bot back
        if (t < 1.8) D.fly(mate, mate.home, v1.copy(tipB).addScaledVector(D.dir, bs * 1.2).addScaledVector(D.side, bs * 0.6).setY(tall * 0.9), D.go(k(t, 0, 1.0)), 1, seat);
        else if (t < 5.0) D.put(mate, v1.copy(pull).addScaledVector(D.dir, bs * 1.2).addScaledVector(D.side, bs * 0.8), core, 0);
        // your bot: into the band, back with it, then away
        if (t < 3.4) D.fly(you, you.home, pull, D.go(k(t, 0.4, 1.6)), 1, core, 0.2 * draw);
        else if (t < 4.2) {
          if (!through) { through = true; from.copy(you.p); exit.copy(core).addScaledVector(v1.subVectors(core, from).normalize(), H * 0.7); kit.ring(seat, null, D.HI, 0.3, bs * 1.6, 0.35, 0.1); S.shake(0.5); }
          const u = Math.pow(k(t, 3.4, 4.0), 1.4);
          D.put(you, v1.lerpVectors(from, exit, u), exit, 1.0);
          kit.line(you.p, v2.subVectors(from, exit).setLength(3), you.col, 2 + 3 * u, 0.2, 0.2, { a: 0.9 });
          if (!landed && u >= 0.48) { landed = true; D.hit(core, you.col, H * 0.55, { react: 'break', power: 1500 }); }
        } else { const u = D.go(k(t, 4.4, 5.6)); D.fly(you, exit, v1.copy(front).setY(you.home.y).addScaledVector(D.side, -bs * 0.6), u, H * 0.5, u > 0.85 ? mate.p : core); }
        if (t > 5.0) D.fly(mate, v2.copy(mate.p), v1.copy(front).setY(you.home.y).addScaledVector(D.side, bs * 0.8), D.go(k(t, 5.0, 5.8)), 0.3, you.p);
        // the band: tip to seat to tip, tight before the release, gone after
        if (up > 0.6 && t < 3.45) { const w = 0.1 + 0.08 * draw; for (const tp of [tipA, tipB]) { kit.seg(tp, pull, w, mate.col, 0.95); kit.seg(tp, pull, w * 0.3, D.HI, 1); } }
        if (t > 3.4 && t < 3.7) { const f = 1 - k(t, 3.4, 3.7); kit.seg(tipA, tipB, 0.12, mate.col, f); }
        if (up > 0.6) { kit.flare(tipA, mate.col, 0.7, 0.05, 1); kit.flare(tipB, mate.col, 0.7, 0.05, 1); }
        if (t > 1.8 && t < 3.4) { D.act(you, 'charge', draw); D.act(mate, 'move:retreat', 0.25 + 0.3 * draw); }
        else if (t >= 3.4 && t < 4.3) D.act(you, 'combo', 0.4 + 0.6 * k(t, 3.4, 4.2));
        else if (t >= 4.4 && t < 5.4) D.act(you, 'move:spin', k(t, 4.4, 5.4));
        if (t > 6.1) { D.cheer(you); D.cheer(mate); }
        D.faces(t < 1.8 ? 'smug' : t < 3.4 ? 'worried' : t < 5.0 ? 'snap' : 'content', t < 3.4 ? 'snap' : 'smug');
      }
      return D.run(update, () => { ctx.scene.remove(g); postGeo.dispose(); tipGeo.dispose(); postM.dispose(); tipM.dispose(); });
    },
  });

  // Countdown: three digits hang over the boss; you shoot the 3, the helper the 2, you the 1; a 0 lights up big and you both
  // fire into it together; it bursts on the boss
  TeamUp.register('countdown', {
    name: 'Countdown', word: 'countdown', len: 7600, power: 0, hits: [{ at: 5000, power: 1 }], share: 0.05,
    run(ctx, S) {
      const THREE = ctx.THREE, V = THREE.Vector3, D = Duo.cast(ctx, S), kit = S.kit, { ease, smooth } = S;
      const { you, mate, H, bs } = D, core = D.core;
      const R = Math.max(S.F.dist * 0.85, H * 0.95);
      const yP = D.at(R * 0.95, -R * 0.35, H * 0.45), mP = D.at(R * 0.95, R * 0.35, H * 0.5);
      const own = [];
      const digit = (txt, col, size) => {
        const cv = document.createElement('canvas'); cv.width = cv.height = 256; const g2 = cv.getContext('2d');
        g2.font = 'bold 220px monospace'; g2.textAlign = 'center'; g2.textBaseline = 'middle'; g2.lineWidth = 10; g2.strokeStyle = col; g2.strokeText(txt, 128, 136); g2.fillStyle = 'rgba(255,255,255,0.9)'; g2.fillText(txt, 128, 136);
        const tex = new THREE.CanvasTexture(cv), m = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, color: col });
        const sp = new THREE.Sprite(m); sp.scale.setScalar(size); sp.visible = false; ctx.scene.add(sp); own.push(tex, m); return sp;
      };
      const top = core.y + H * 0.55;
      const D3 = [3, 2, 1].map((n, i) => ({ sp: digit(String(n), i === 1 ? mate.col : you.col, H * 0.22), at: new V().copy(D.B).addScaledVector(D.side, (i - 1) * H * 0.3).setY(top), by: i === 1 ? mate : you, shot: 1.6 + i * 0.85 }));
      const zero = digit('0', '#ffffff', H * 0.5), zAt = new V().copy(core).addScaledVector(D.dir, H * 0.2).setY(core.y + H * 0.1);
      const v1 = new V(), v2 = new V();
      let burst = false;
      D.shots([
        { at: 0, len: 1.5, cut: 1, pose: (u, t, o) => { D.at(R * 1.7, 0, H * 0.4, o.pos); o.look.copy(D.B).setY(top - H * 0.1); o.fov = 58; } },
        { at: 1.5, len: 2.6, cut: 1, pose: (u, t, o) => { v1.lerpVectors(yP, mP, 0.5); o.pos.copy(v1).addScaledVector(D.dir, bs * 2.6).addScaledVector(D.up, bs * 0.8); o.look.copy(D.B).setY(top); o.fov = 54; } },
        { at: 4.1, len: 1.5, cut: 1, pose: (u, t, o) => { D.at(R * 1.4, R * 0.5, H * 0.35, o.pos); o.look.copy(zAt); o.fov = 54; } },
        { at: 5.6, len: 2.0, cut: 1, pose: (u, t, o) => twoShot(D, v1.lerpVectors(yP, mP, 0.5), -bs * 3.4, bs * 0.4, o) },
      ]);
      function update(t, dt) {
        D.hideOthers();
        const u0 = ease(k(t, 0, 1.0));
        D.fly(you, you.home, yP, u0, 1, t > 1.2 ? D3[0].at : core); D.fly(mate, mate.home, mP, u0, 1, t > 1.2 ? D3[1].at : core);
        for (const d of D3) {
          const show = ease(k(t, 0.4, 0.9)), gone = t >= d.shot + 0.28;
          d.sp.visible = show > 0.01 && !gone; d.sp.position.copy(d.at); d.sp.material.opacity = show; d.sp.scale.setScalar(H * 0.22 * (0.8 + 0.2 * show));
          if (t >= d.shot && t < d.shot + 0.28) { v1.copy(d.by.p).addScaledVector(v2.subVectors(d.at, d.by.p).normalize(), bs * 0.5); D.beam(v1, d.at, d.by.col, 0.35, 1 - k(t, d.shot + 0.15, d.shot + 0.28)); }
          if (t >= d.shot + 0.28 && t - dt < d.shot + 0.28) { kit.flare(d.at, d.by.col, H * 0.15, 0.4, 1.1); for (let j = 0; j < 30; j++) kit.spawn('glow', d.at, v1.randomDirection().multiplyScalar(6), Math.random() < 0.4 ? D.HI : d.by.col, 0.2, 0.7, { drag: 1.5, grav: 4 }); S.shake(0.3); if (ctx.boss && ctx.boss.react) ctx.boss.react('flinch', 200); }
        }
        // the zero: lights up big on the boss, both fire into it
        const zk = ease(k(t, 4.1, 4.5)) * (1 - k(t, 5.0, 5.1));
        zero.visible = zk > 0.01; zero.position.copy(zAt); zero.material.opacity = zk; zero.scale.setScalar(H * 0.5 * (0.7 + 0.3 * zk));
        const fk = k(t, 4.5, 4.6) * (1 - k(t, 5.0, 5.25));
        if (fk > 0) { for (const a of [you, mate]) { v1.copy(a.p).addScaledVector(v2.subVectors(zAt, a.p).normalize(), bs * 0.5); D.beam(v1, zAt, a.col, 0.8, fk); } }
        if (t > 4.2 && t < 4.5) { D.charge(you.p, you.col, k(t, 4.2, 4.5), 2); D.charge(mate.p, mate.col, k(t, 4.2, 4.5), 2); }
        if (!burst && t >= 5.0) { burst = true; D.hit(zAt, you.col, H * 0.6, { react: 'break', power: 1500 }); kit.ring(zAt, null, mate.col, 1, H * 1.0, 0.9, 0.07); }
        if (t > 5.6) { const u = D.go(k(t, 5.6, 6.4)); v1.lerpVectors(yP, mP, 0.5); D.fly(you, yP, v2.copy(v1).addScaledVector(D.side, -bs * 0.7), u, 0, mate.p); D.fly(mate, mP, v1.addScaledVector(D.side, bs * 0.7), u, 0, you.p); }
        for (const d of D3) if (t > d.shot - 0.25 && t < d.shot + 0.35) D.act(d.by, 'attack', k(t, d.shot - 0.25, d.shot + 0.35));
        if (t > 4.2 && t < 4.5) { D.act(you, 'charge', k(t, 4.2, 4.5)); D.act(mate, 'charge', k(t, 4.2, 4.5)); }
        else if (t >= 4.5 && t < 5.3) { D.act(you, 'move:beam', 0.4 + 0.3 * k(t, 4.5, 5.3)); D.act(mate, 'move:beam', 0.4 + 0.3 * k(t, 4.5, 5.3)); }
        if (t > 6.2) { D.cheer(you); D.cheer(mate); }
        D.faces(t < 1.5 ? 'smug' : t < 5.0 ? 'snap' : 'content', t < 1.5 ? 'content' : t < 5.0 ? 'snap' : 'smug');
        S.dip = 0.18 * k(t, 4.0, 4.4) * (1 - k(t, 5.0, 5.6));
      }
      return D.run(update, () => { for (const d of D3) ctx.scene.remove(d.sp); ctx.scene.remove(zero); own.forEach(x => x.dispose()); });
    },
  });
})();
