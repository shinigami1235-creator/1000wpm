// The other seven team-ups that play on any boss (js/app/combat/teamup.js; generic.js has the first three).
(() => {
  if (!window.TeamUp || !window.Duo) return;
  const k = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a)));
  // a two-shot in front of the pair, looking back at them with the boss behind
  const twoShot = (D, mid, dist, up, o) => { D.two(mid, Math.abs(dist) / (D.bs * 3.4), o, up / D.bs); };

  // Pincer: 0 both draw blades; 1.0 they dash past the boss from opposite sides, crossing behind it; 1.6 they stop back
  // to back behind it; 2.4 a beat of quiet, blades flicked off; 3.2 both cuts open on it in an X; 5.0 they come round
  // the plane just off the back of the boss's body: rays from far behind it toward the front, at several heights and
  // across its width, and the furthest-back hit on its own meshes near its core (a neck or tail further back is passed
  // over), so the whole X stands clear of the body wherever the body bulges out
  function backOfBoss(ctx, D, R, at) {
    const THREE = ctx.THREE, g = ctx.boss && ctx.boss.group, fallback = at.clone().addScaledVector(D.dir, -R * 0.35);
    if (!g) return fallback;
    const rc = new THREE.Raycaster(), o = new THREE.Vector3();
    let best = null;
    for (const dy of [-0.3, -0.15, 0, 0.15, 0.3]) for (const ds of [-0.3, 0, 0.3]) {
      o.copy(at).addScaledVector(D.up, dy * D.H).addScaledVector(D.side, ds * R);
      if (o.y < D.B.y + 0.2) continue;
      const from = o.clone().addScaledVector(D.dir, -R * 3);
      rc.set(from, D.dir.clone()); rc.far = R * 3;
      const hit = rc.intersectObject(g, true).find(x => x.object.visible !== false && x.point.distanceTo(o) < R * 0.9);
      if (hit) { const d = hit.point.clone().sub(at).dot(D.dir); if (best == null || d < best) best = d; }
    }
    return best == null ? fallback : at.clone().addScaledVector(D.dir, best - D.bs * 0.8);
  }
  TeamUp.register('pincer', {
    name: 'Pincer', word: 'pincer', len: 7400, power: 0, hits: [{ at: 3200, power: 1 }], share: 0.05,
    run(ctx, S) {
      const THREE = ctx.THREE, V = THREE.Vector3, D = Duo.cast(ctx, S), kit = S.kit, { ease, smooth } = S;
      const { you, mate, H, bs } = D, core = D.core;
      const R = Math.max(S.F.dist * 0.85, H * 0.95);
      const mid = you.home.clone().addScaledVector(D.side, bs * 0.75), mateStart = you.home.clone().addScaledVector(D.side, bs * 1.5);
      // the X (Gid, 4 Dec: "make the attacks form an x trail and that one explodes", then "end at the back of the boss
      // with the back shown and the x exploding"): two diagonal strokes that dive in from the two top corners in front,
      // cross on the boss and come out low behind it, yours left to right and the helper's right to left. They land
      // behind it facing the camera, the X hangs on its back, and blows from the crossing.
      // The X is cut flat across the boss's back (Gid, 4 Dec: "the x can it be more equal. the intersection is more top
      // heavy right now. also focus it on the body of the boss more"): the two bots go over the top of it to its back, and
      // the strokes run corner to corner in one upright plane just off the back of its body, so from the back shot,
      // level with the crossing, all four arms are the same length and the crossing sits on the body.
      const C = backOfBoss(ctx, D, R, core.clone().setY(core.y + H * 0.08));
      const h = Math.max(bs * 1.5, Math.min(H * 0.3, C.y - D.B.y - bs * 0.9)), w = h * 1.3;
      const end = (sd, sv, dd, out) => out.copy(C).addScaledVector(D.side, sd * w).addScaledVector(D.up, sv * h).addScaledVector(D.dir, dd);
      // a hair apart toward and away from the camera, so the two bots pass each other at the crossing
      const lineY = [end(-1, 1, 0, new V()), end(1, -1, 0, new V())], lineM = [end(1, 1, 0, new V()), end(-1, -1, 0, new V())];
      const yS = end(-1, 1, -bs * 0.35, new V()), yE = end(1, -1, -bs * 0.35, new V()), mS = end(1, 1, bs * 0.1, new V()), mE = end(-1, -1, bs * 0.1, new V());
      const yRest = yE.clone().addScaledVector(D.dir, -bs * 1.2), mRest = mE.clone().addScaledVector(D.dir, -bs * 1.6);
      const v1 = new V(), v2 = new V(), v3 = new V(), tipY = new V(), tipM = new V(), headY = new V(), headM = new V();
      const blade = (a, len, out) => out.copy(a.p).addScaledVector(v1.set(Math.sin(a.g ? a.g.rotation.y : 0), 0, Math.cos(a.g ? a.g.rotation.y : 0)), bs * 0.4).addScaledVector(D.up, len);
      const T0 = 1.5, T1 = 1.9;   // the strokes
      // the back: level with the crossing, square on to the plane of the X
      const back = (u, o, d0) => { o.pos.copy(C).addScaledVector(D.dir, -(R * (1.25 + d0) + u * R * 0.06)); o.look.copy(C); o.fov = 58; };
      D.shots([
        { at: 0, len: 1.0, cut: 1, pose: (u, t, o) => twoShot(D, mid, -bs * 3.4 + u * 0.5, bs * 0.5, o) },
        { at: 1.0, len: 0.95, cut: 1, pose: (u, t, o) => back(u, o, 0.35) },
        { at: 1.95, len: 1.25, cut: 1, pose: (u, t, o) => back(u, o, -0.45) },
        { at: 3.2, len: 1.8, cut: 1, push: 0.04, pose: (u, t, o) => back(u, o, -0.38) },
        { at: 5.0, len: 2.4, cut: 1, pose: (u, t, o) => { o.pos.copy(mid).addScaledVector(D.dir, bs * 4.6 - u * bs * 0.6).addScaledVector(D.up, bs * 1.0); o.look.copy(mid).addScaledVector(D.up, bs * 0.5 + H * 0.25 * (1 - S.smooth(k(t, 5.4, 6.3)))); o.fov = 50; } },   // in front of where they land, as they come back over it
      ]);
      let blown = false;
      function update(t, dt) {
        D.hideOthers();
        const bl = ease(k(t, 0.3, 0.7)) * (1 - k(t, 2.6, 2.9));
        if (t < 1.0) {
          D.put(you, you.home, core); D.put(mate, mateStart, core);
        } else if (t < T0) {
          // over the top of it to the two top corners at its back
          const u = ease(k(t, 1.0, T0));
          D.fly(you, you.home, yS, u, H * 0.55, yE, 0.4); D.fly(mate, mateStart, mS, u, H * 0.55, mE, 0.4);
        } else if (t < T1) {
          // the strokes: both at once, straight down the diagonals
          const u = Math.pow(k(t, T0, T1), 0.85);
          D.fly(you, yS, yE, u, 0, yE, 0.9); D.fly(mate, mS, mE, u, 0, mE, 0.9);
        } else if (t < 5.0) {
          // landed behind it, turned away from it (toward the camera) while the X hangs
          const u = ease(k(t, T1, T1 + 0.35));
          D.put(you, v3.lerpVectors(yE, yRest, u), v1.copy(yE).addScaledVector(D.dir, -R), 0);
          D.put(mate, v3.lerpVectors(mE, mRest, u), v2.copy(mE).addScaledVector(D.dir, -R), 0);
        } else {
          const u = smooth(k(t, 5.0, 6.2));
          D.fly(you, yRest, you.home, u, H * 0.75, u > 0.85 ? mate.p : you.home);   // back over the top of it
          D.fly(mate, mRest, mateStart, u, H * 0.75, u > 0.85 ? you.p : mateStart);
          if (u > 0 && u < 0.9) { D.trail(you, you.col, v1.subVectors(you.home, yRest)); D.trail(mate, mate.col, v1.subVectors(mateStart, mRest)); }
        }
        // the blades: up from each bot's front, out while they cut, flicked off in the quiet
        if (bl > 0.02) for (const [a, tip] of [[you, tipY], [mate, tipM]]) { blade(a, bs * 1.4 * bl, tip); v2.copy(a.p).addScaledVector(D.up, bs * 0.2); kit.seg(v2, tip, 0.22, a.col, 0.9 * bl); kit.seg(v2, tip, 0.06, D.HI, 1.1 * bl); }
        if (t > 2.6 && t - dt <= 2.6) { kit.flare(tipY, you.col, 1.2, 0.3, 1); kit.flare(tipM, mate.col, 1.2, 0.3, 1); }
        // each arm of the X is drawn up to where its bot is, exactly behind the blade, and hangs once the stroke ends
        const su = Math.min(1, Math.max(0, (t - T0) / (T1 - T0)));
        if (t >= T0) {
          headY.lerpVectors(lineY[0], lineY[1], Math.pow(su, 0.85)); headM.lerpVectors(lineM[0], lineM[1], Math.pow(su, 0.85));
          const glowUp = k(t, 2.9, 3.2), hang = 1 - k(t, 3.2, 3.3);
          if (hang > 0) for (const [A, hd, col] of [[lineY[0], headY, you.col], [lineM[0], headM, mate.col]]) {
            const wd = t < T1 + 0.1 ? 0.3 : 0.1 + 0.3 * glowUp;
            kit.seg(A, hd, wd, col, 0.85 * hang); kit.seg(A, hd, wd * 0.3, D.HI, (t < T1 + 0.1 ? 1 : 0.6 + 0.4 * glowUp) * hang);
          }
          // a spark where the two arms cross, the moment the second one passes it
          if (su >= 0.5 && (t - dt - T0) / (T1 - T0) < 0.5) { kit.flare(C, D.HI, bs * 1.6, 0.25, 1.2); S.shake(0.25); }
          if (glowUp > 0 && hang > 0) kit.flare(C, D.HI, bs * (0.6 + 1.2 * glowUp), 0.05, 1);
        }
        // the X goes off: both arms flare wide together, the crossing blows, and it bursts out along the arms
        const f = k(t, 3.2, 3.28) * (1 - k(t, 3.5, 4.4));
        if (f > 0) for (const [L, col] of [[lineY, you.col], [lineM, mate.col]]) { kit.seg(L[0], L[1], 0.4 + 0.7 * f, col, 0.9 * f); kit.seg(L[0], L[1], 0.1 + 0.15 * f, D.HI, f); }
        if (!blown && t >= 3.2) {
          blown = true;
          D.hit(C, you.col, H * 0.5, { react: 'break', power: 1500, flashK: 0.5 });
          kit.ring(C, null, mate.col, H * 0.05, H * 0.75, 0.8, 0.08);
          for (const [L, col] of [[lineY, you.col], [lineM, mate.col]]) for (let i = 0; i <= 14; i++) {
            v3.lerpVectors(L[0], L[1], i / 14);
            for (let j = 0; j < 3; j++) kit.spawn('glow', v3, v2.randomDirection().multiplyScalar(4 + Math.random() * 5).addScaledVector(v1.subVectors(v3, C).normalize(), 4), Math.random() < 0.3 ? D.HI : col, 0.2, 0.8, { drag: 2, grav: 3 });
          }
        }
        if (t < 1.0) { D.act(you, 'move:slash', 0.3 * k(t, 0.3, 1.0), -1); D.act(mate, 'move:slash', 0.3 * k(t, 0.3, 1.0), 1); }
        else if (t < T1) { D.act(you, 'move:slash', 0.3 + 0.5 * k(t, T0 - 0.1, T1), -1); D.act(mate, 'move:slash', 0.3 + 0.5 * k(t, T0 - 0.1, T1), 1); }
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

  TeamUp.register('overclock', {
    name: 'Overclock', word: 'overclock', len: 7800, power: 0, hits: [{ at: 4700, power: 1 }], share: 0.05,
    run(ctx, S) {
      const THREE = ctx.THREE, V = THREE.Vector3, D = Duo.cast(ctx, S), kit = S.kit, { ease, smooth } = S;
      const { you, mate, H, bs } = D, core = D.core;
      const R = Math.max(S.F.dist * 0.85, H * 0.95);
      const HOT = '#ff8a3a', COOL = '#bfe9ff';
      const behind = you.home.clone().addScaledVector(D.dir, bs * 1.3).addScaledVector(D.side, bs * 0.7).addScaledVector(D.up, bs * 0.3);
      const mateEnd = you.home.clone().addScaledVector(D.side, bs * 0.9);
      const v1 = new V(), v2 = new V(), v3 = new V(), chip = new V();
      // the blitz: points on a shell round the core, each dash crossing through the boss to the far side
      const r1 = Math.max(H * 0.5, bs * 3), pts = [];
      for (let i = 0; i < 9; i++) {
        const a = Math.PI * 0.35 + i * 2.35, e = (i % 2 ? 0.55 : -0.15) + 0.1 * Math.sin(i * 1.7);
        pts.push(new V(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)).multiplyScalar(r1).add(core).setY(Math.max(bs, core.y + Math.sin(e) * r1)));
      }
      pts[0].copy(you.home);
      const top = v3.copy(core).setY(core.y + H * 0.85).clone();
      const T0 = 1.8, DASH = 0.29;
      const ghosts = [];   // afterimages: where your bot was, fading
      // its own glow colour, tinted hot and back
      const gm = you.bot && you.bot.glowMat, gm0 = gm ? gm.color.clone() : null, hotC = new THREE.Color(HOT);
      let slammed = false, lastDash = -1;
      D.shots([
        { at: 0, len: 1.8, cut: 1, pose: (u, t, o) => { o.pos.copy(you.home).addScaledVector(D.side, -bs * 3.2).addScaledVector(D.dir, bs * 0.8).addScaledVector(D.up, bs * 0.6); o.look.lerpVectors(you.home, behind, 0.4); o.fov = 40; } },
        // the blitz: a slow orbit round the boss, wide enough to see every dash
        { at: 1.8, len: 2.6, cut: 1, push: 0.02, pose: (u, t, o) => { const a = 0.9 - u * 1.1; o.pos.copy(core).addScaledVector(D.dir, Math.cos(a) * R * 1.35).addScaledVector(D.side, Math.sin(a) * R * 1.35).setY(core.y + H * 0.3); o.look.copy(core); o.fov = 56; } },
        // the slam from below, looking up at it
        { at: 4.4, len: 1.5, cut: 1, push: 0.06, pose: (u, t, o) => { D.at(R * 0.95, -R * 0.35, H * 0.35, o.pos); o.look.lerpVectors(core, you.p, 0.7); o.fov = 52; } },
        { at: 5.9, len: 1.9, cut: 1, pose: (u, t, o) => { v1.lerpVectors(you.p, mate.p, 0.5); o.pos.copy(v1).addScaledVector(D.dir, bs * 4.4 - u * bs * 0.6).addScaledVector(D.up, bs * 0.9); o.look.copy(v1).addScaledVector(D.up, bs * 0.3); o.fov = 46; } },
      ]);
      function update(t, dt) {
        // ---------- where they are ----------
        const tin = ease(k(t, 0, 0.8));
        if (t < 1.8) {
          D.fly(mate, mate.home, behind, D.go(k(t, 0, 0.8)), 1, you.p, 0);
          D.put(you, you.home, core, 0);
          // the chip: from the helper's hand into your bot's back, then gone in a flash
          if (t > 0.55 && t < 1.0) { chip.lerpVectors(mate.p, you.p, smooth(k(t, 0.55, 0.95))); kit.flare(chip, HOT, bs * 0.35, 0.05, 1.2); D.halo(chip, null, HOT, bs * 0.22, 0.25, 1); }
          if (t >= 1.0 && t - dt < 1.0) { kit.flare(you.p, D.HI, bs * 1.2, 0.3, 1); kit.ring(you.p, null, HOT, 0.2, bs * 1.6, 0.4, 0.12); S.shake(0.4); }
        } else if (t < 4.4) {
          // the blitz: dash i from pts[i] to pts[i+1]; quick in and out, a hair of hang at each end
          const i = Math.min(pts.length - 2, Math.floor((t - T0) / DASH)), u = k(t, T0 + i * DASH, T0 + (i + 1) * DASH);
          const w = u < 0.15 ? 0 : u > 0.85 ? 1 : (u - 0.15) / 0.7;
          D.put(you, v1.lerpVectors(pts[i], pts[i + 1], w), pts[i + 1], 1.0);
          D.act(you, 'move:slash', 0.35 + 0.5 * w, i % 2 ? 1 : -1);
          if (i !== lastDash) {
            lastDash = i;
            // through the boss: a cut along the dash and a hit where it crosses
            ghosts.push({ a: pts[i].clone(), b: pts[i + 1].clone(), t0: t });
            if (ctx.boss && ctx.boss.react) try { ctx.boss.react(i % 3 === 2 ? 'stagger' : 'flinch', 300); } catch (e) {}
          }
          if (w > 0.4 && w < 0.6) { v2.lerpVectors(pts[i], pts[i + 1], 0.5); kit.flare(v2, HOT, H * 0.08, 0.2, 0.9); S.shake(0.2); }
          D.put(mate, behind, core, 0);
        } else if (t < 5.2) {
          // stopped dead over the boss, then down
          const u = k(t, 4.4, 5.0);
          const from = pts[pts.length - 1];
          if (u < 0.4) D.put(you, v1.lerpVectors(from, top, ease(u / 0.4)), core, 0);
          else D.put(you, v1.lerpVectors(top, core, Math.pow((u - 0.4) / 0.6, 2)), core, 1.2);
          D.act(you, 'move:slam', u);
          if (!slammed && u >= 1) { slammed = true; D.hit(core, HOT, H * 0.6, { react: 'break', power: 1500 }); kit.ring(v1.copy(D.B).setY(0.15), D.up, HOT, 1, H * 1.1, 0.9, 0.07); }
          D.put(mate, behind, core, 0);
        } else {
          // back out, steaming; the helper cools it
          // side by side at the end, level with each other, so the last shot has both
          const u = D.go(k(t, 5.2, 6.0)), home = v2.copy(you.home).addScaledVector(D.side, -bs * 0.9);
          D.fly(you, core, home, u, H * 0.25, u > 0.8 ? mate.p : home);
          D.fly(mate, behind, mateEnd, D.go(k(t, 5.2, 5.9)), bs * 0.4, you.p, 0);
          if (t > 5.9 && t < 6.9) { D.act(mate, 'move:cast', k(t, 5.9, 6.9)); v3.subVectors(you.p, mate.p); const gap = v3.length(); v3.normalize(); if (Math.random() < 0.5) { const at = v1.copy(mate.p).addScaledVector(v3, bs * 0.4).clone(); kit.spawn('glow', at, v3.clone().multiplyScalar(gap * 1.6).add(new V().randomDirection().multiplyScalar(bs * 0.6)), '#5fd0ff', 0.1, 0.5, { drag: 1 }); } }
          if (t > 5.4 && t < 7.0 && Math.random() < 0.7) kit.spawn('dust', v1.copy(you.p).addScaledVector(D.up, bs * 0.3), v3.set((Math.random() - 0.5) * 1.2, 2.5 + Math.random() * 1.5, (Math.random() - 0.5) * 1.2), '#8fa3ad', 0.4 + Math.random() * 0.3, 1.0, { a: 0.3, grow: 1.4, drag: 0.8 });
          if (t > 6.0 && t < 6.9) D.act(you, 'hurt:stiff', k(t, 6.0, 6.9));
          if (t > 7.0) { D.cheer(you); D.cheer(mate); }
        }
        // ---------- afterimages: each dash's line hangs, then fades ----------
        for (const g of ghosts) {
          const f = 1 - k(t, g.t0 + 0.15, g.t0 + 0.9);
          if (f <= 0) continue;
          kit.seg(g.a, g.b, 0.35 * f, HOT, 0.75 * f); kit.seg(g.a, g.b, 0.08 * f, D.HI, 0.9 * f);
        }
        // ---------- running hot ----------
        const hot = k(t, 1.0, 1.6) * (1 - k(t, 6.0, 6.9));
        if (gm && gm0) gm.color.copy(gm0).lerp(hotC, hot);
        if (hot > 0.05) { kit.flare(you.p, HOT, bs * (0.6 + 0.3 * hot), 0.05, 0.5 * hot); if (Math.random() < hot * 0.5) kit.spawn('glow', v1.copy(you.p).addScaledVector(v2.randomDirection(), bs * 0.5), v3.set(0, 2.5, 0), HOT, 0.12, 0.45, { a: 0.8 }); }
        if (t < 1.0) D.act(mate, 'move:cast', k(t, 0.4, 1.0));
        else if (t < 1.8) D.act(you, 'charge', k(t, 1.0, 1.8));
        D.faces(t < 1.0 ? 'content' : t < 5.2 ? 'snap' : t < 6.4 ? 'dizzySpiral' : 'content', t < 1.0 ? 'smug' : t < 5.2 ? 'worried' : 'content');
        S.dip = 0.22 * k(t, 1.6, 1.9) * (1 - k(t, 4.9, 5.6));
      }
      return D.run(update, () => { if (gm && gm0) gm.color.copy(gm0); });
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
        { at: 1.4, len: 2.5, cut: 1, pose: (u, t, o) => { v1.subVectors(mP, yP).normalize(); v2.crossVectors(v1, D.up).normalize(); if (v2.dot(D.dir) < 0) v2.negate(); o.pos.copy(core).addScaledVector(v2, R * 1.05).addScaledVector(D.up, H * 0.12); o.look.copy(core); o.fov = 58; } },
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
        for (let i = P.length - 1; i >= 0; i--) {   // the latest pass that has started (the one before it lingers until it does)
          const [a, b, s0, len] = P[i];
          if (t < s0 || t > s0 + len + (i === P.length - 1 ? 0 : 0.6)) continue;
          const u = Math.min(1, (t - s0) / len);
          orb.lerpVectors(posOf(a), posOf(b), u); orb.y += Math.sin(Math.PI * u) * (i === P.length - 1 ? 0 : bs * 0.6);
          size = bs * (0.32 + 0.14 * i);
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
        { at: 5.4, len: 2.4, cut: 1, pose: (u, t, o) => { D.at(R0 * 2.2, -R0 * 0.25, H * 0.6, o.pos); o.look.lerpVectors(you.p, mate.p, 0.5).lerp(core, 0.55 + 0.45 * (1 - S.smooth(k(t, 5.8, 6.8)))); o.fov = 58; } },
      ]);
      function update(t, dt) {
        D.hideOthers();
        const r = R0 * (1 - 0.55 * ease(k(t, 3.6, 5.2)));
        const ring = (1 - k(t, 5.4, 5.7));
        for (const [i, a] of [[0, you], [1, mate]]) {
          const ang = angOf(i, t);
          if (t < 0.8) D.fly(a, a.home, ringPt(i, a0 + (i ? 0.3 : 0), R0, v1), D.go(k(t, 0, 0.8)), 0, core);
          else if (t < 5.4) { ringPt(i, ang, r, v1); ringPt(i, ang + (i ? -0.1 : 0.1), r, v2); D.put(a, v1, v2, 0.5); }
          else { const u = D.go(k(t, 5.6, 6.8)); D.fly(a, ringPt(i, angOf(i, 5.4), r, v1), v2.copy(you.home).addScaledVector(D.side, (i - 0.5) * bs * 1.6), u, H * 0.2, u > 0.8 ? core : v2); }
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
        { at: 1.8, len: 1.6, cut: 1, pose: (u, t, o) => { o.pos.copy(pull).addScaledVector(D.dir, bs * 3.4).addScaledVector(D.side, bs * 0.45).addScaledVector(D.up, bs * 1.1); o.look.lerpVectors(pull, core, 0.45); o.fov = 48 - u * 4; } },
        { at: 3.4, len: 0.7, cut: 1, pose: (u, t, o) => { D.at(R * 0.5, R * 1.25, H * 0.45, o.pos); o.look.lerpVectors(front, core, 0.6).setY(core.y); o.fov = 58; } },
        { at: 4.1, len: 1.3, cut: 1, pose: (u, t, o) => { D.at(R * 0.45, R * 1.05, H * 0.85, o.pos); o.look.copy(core); o.fov = 56; } },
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
        else if (t < 5.0) D.put(mate, v1.copy(pull).addScaledVector(D.dir, bs * 0.5).addScaledVector(D.side, -bs * 1.8), core, 0);   // off to the side, clear of the shot past your bot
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
        // the band runs from each tip into a pouch that cups the back of your bot (the side away from the boss): an arc
        // centred on the bot itself, so the bot sits in the middle of the curve (Gid, 4 Dec)
        if (up > 0.6 && t < 3.45) {
          const w = 0.1 + 0.08 * draw, r = bs * 0.62, N = 9, pts = [tipA];
          for (let i = 0; i < N; i++) { const a = -Math.PI * 0.55 + (Math.PI * 1.1 * i) / (N - 1); pts.push(new V().copy(you.p).addScaledVector(D.dir, Math.cos(a) * r).addScaledVector(D.side, Math.sin(a) * r)); }
          pts.push(tipB);
          for (let i = 1; i < pts.length; i++) { kit.seg(pts[i - 1], pts[i], w, mate.col, 0.95); kit.seg(pts[i - 1], pts[i], w * 0.3, D.HI, 1); }
        }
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
      const top = core.y + H * 0.92;
      const D3 = [3, 2, 1].map((n, i) => ({ sp: digit(String(n), i === 1 ? mate.col : you.col, H * 0.22), at: new V().copy(D.B).addScaledVector(D.side, (i - 1) * H * 0.42).addScaledVector(D.dir, H * 0.15).setY(top - Math.abs(i - 1) * H * 0.08), by: i === 1 ? mate : you, shot: 1.6 + i * 0.85 }));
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
