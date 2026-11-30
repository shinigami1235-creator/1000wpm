// Boss Rush fight choreography (1 Dec 2026). Gid: "Bosses barely do anything animation wise. It's mostly pew pew
// until finish... I need same dynamic moving around treatment like superbosses. And some movements and back and forth
// dodging, attacking etc." and "3 correct words is a 3 hit combo".
// The rules (fight.js) decide every number and every time; this only decides how the fight looks.
//
// The boss (every one of the 12):
//   stalks      walks, circles and backs off round your bot between attacks, turning to face it
//   wind-ups    closes in for a melee attack (it arrives as the wind-up ends) or backs off for a ranged one
//   signature   a movement of its own in quiet moments (SIGMOVE): the Siege Titan leaps, the Brute charges, the
//               Correction and Syntax Error blink, Half-Compiled stutters, the King's throne glides...; your bot
//               always gets out of the way (no number, no word, nothing to answer)
//   swipes      a quick jab when your bot hangs close; the bot ducks, steps or hops it (no damage, no timer)
//   reactions   your hits make it flinch, a string's finisher or a crit knocks it back, a block staggers it back
//   guards      now and then it takes a cut on its guard or slips a shot (the hit still counts, sparks show it)
// The lean bosses (Signboard, Announcer, Press, Correction, Syntax Error) also get attacks with shape and travel:
//   a board or press slam that lunges in, sound rings, a red pen stroke, a volley of blocks, each landing on the
//   rules' time, and batted back at the boss when you block it.
// Your bot: Combat.Moves (js/app/combat/moves.js, copied unchanged from imp/duelmoves at d8e3eff) with the boss as the
//   anchor. Clean words are melee strings (3 words, 3 hits), fast words shots, a blocked attack a dodge and a counter,
//   a landed one a knockback. Where it stands (W) is ours: it holds its ground while the boss closes in, keeps its
//   distance as the boss stalks, circles on the boss's front arc and swaps sides.
//
//   const br = RushBrawl.create({ THREE, scene, camera, tfx, juice, sfx, msfx, reduce, coreWorld, botColor })
//   br.setBoss(fig, slot, scale)  br.attach(bot)  br.update(t, dt, c)  br.enter(secs)
//   br.word(h, land)  br.typo()  br.cast()  br.windup(atk, ms)  br.windupEnd()  br.slam()  br.block(atk)
//   br.botHurt(power)  br.flinch(power)  br.stage(n)  br.defeat()  br.lose()  br.info()
window.RushBrawl = (() => {
  const TAU = Math.PI * 2;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const sm = u => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
  const smoother = u => { u = clamp(u, 0, 1); return u * u * u * (u * (u * 6 - 15) + 10); };
  const out3 = u => 1 - Math.pow(1 - clamp(u, 0, 1), 3);
  const inn = u => Math.pow(clamp(u, 0, 1), 2);
  const env = (u, a, b, c) => (u < a || u > c ? 0 : u < b ? sm((u - a) / (b - a)) : 1 - sm((u - b) / (c - b)));
  const wrapA = a => { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; };
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = a => a[Math.floor(Math.random() * a.length)];

  // r: body radius for spacing; walk: units a second; pref: the gap it likes; turn: rad a second; weight: how far
  // a hit moves it (1 a titan); guard / slip: chances to take a cut on its guard or slip a shot; sig: its own move;
  // hover: floats (no feet); reach: the gap at contact for each attack (ranged ones back off to it)
  const PROF = {
    jackpot: { r: 1.9, walk: 2.4, pref: 7.2, turn: 4, weight: 0.8, guard: 0.15, slip: 0.25, sig: 'hop', reach: { lever: 5.2, banner: 4.4, tilt: 5.6 } },
    siege: { r: 2.1, walk: 1.9, pref: 7.8, turn: 2.4, weight: 1.3, guard: 0.2, slip: 0.05, sig: 'leap', reach: { fists: 4.4, hook: 4.0, stomp: 5.6 } },
    sign: { r: 1.6, walk: 3.2, pref: 7.4, turn: 5, weight: 0.8, guard: 0.1, slip: 0.35, sig: 'scuttle', lean: 'slam', reach: 4.6 },
    warden: { r: 1.8, walk: 2.1, pref: 7.2, turn: 3, weight: 1.1, guard: 0.4, slip: 0.05, sig: 'wall', reach: { bash: 5.4, sweep: 4.8, cleave: 5.6 } },
    announcer: { r: 2.0, walk: 2.6, pref: 9, turn: 5, weight: 0.6, guard: 0.05, slip: 0.4, sig: 'orbit', hover: 0.4, lean: 'rings', reach: 9 },
    colossus: { r: 2.2, walk: 2.3, pref: 8.6, turn: 3, weight: 1.2, guard: 0.15, slip: 0.3, sig: 'glide', hover: 0.2, reach: { storm: 8.6, lash: 5.2, beam: 8.4 } },
    press: { r: 1.8, walk: 2.6, pref: 7.4, turn: 3, weight: 1.4, guard: 0.25, slip: 0, sig: 'ram', lean: 'press', reach: 4.6 },
    king: { r: 2.2, walk: 1.7, pref: 8.8, turn: 2.6, weight: 1.2, guard: 0.3, slip: 0.1, sig: 'throne', reach: { shock: 8.2, decree: 9, crush: 4.8 } },
    correction: { r: 1.7, walk: 2.4, pref: 8.4, turn: 5, weight: 0.7, guard: 0.1, slip: 0.35, sig: 'blink', hover: 0.3, lean: 'pen', reach: 8.4 },
    half: { r: 1.8, walk: 2.5, pref: 7.4, turn: 4, weight: 0.9, guard: 0.1, slip: 0.4, sig: 'glitch', reach: { split: 4.8, lash: 6.0, crash: 4.4 } },
    brute: { r: 2.1, walk: 2.8, pref: 6.8, turn: 3.2, weight: 1.5, guard: 0.2, slip: 0, sig: 'charge', reach: { piston: 5.0, vent: 5.6, pound: 4.4 } },
    syntax: { r: 2.2, walk: 2.3, pref: 8.8, turn: 3.5, weight: 1.2, guard: 0.2, slip: 0.3, sig: 'blink', hover: 0.2, lean: 'blocks', reach: 8.8 },
  };
  // how your bot gets out of the way of each blocked attack (the rest: a sidestep)
  const EVADE = { fists: 'hop', stomp: 'hop', crash: 'hop', pound: 'hop', shock: 'hop', storm: 'roll', beam: 'roll', decree: 'sidestep',
    sweep: 'duck', hook: 'duck', lash: 'duck', vent: 'roll', banner: 'backstep', tilt: 'roll', lever: 'sidestep', bash: 'backstep', cleave: 'sidestep',
    split: 'backstep', piston: 'sidestep', crush: 'backstep', slam: 'backstep', press: 'roll', rings: 'roll', pen: 'sidestep', blocks: 'roll' };
  const COUNTER = ['thrust', 'uppercut', 'overhead', 'spin'];
  // the arena: the boss keeps to the back half, your bot to the front arc round it (angle from the camera's side)
  const BOX = { x: 5.2, zMin: -4.6, zMax: 1.6, zAtk: 3.8 };
  const PHI = [-1.05, 0.62];

  function create(o) {
    const { THREE, scene, tfx } = o;
    const V = THREE.Vector3;
    const J = o.juice || {}, sfx = (n, a) => o.sfx && o.sfx(n, a);
    const v1 = new V(), v2 = new V(), v3 = new V(), v4 = new V(), UP = new V(0, 1, 0);
    let t = 0, fig = null, P = PROF.siege, id = 'siege', lean = null, scaleK = 1;
    let bot = null, kit = null, dir = null;

    // ---------- the boss on the floor ----------
    const B = { pos: new V(), vel: new V(), goal: new V(), yaw: 0, lift: 0, pitch: 0, roll: 0, sq: 0, kv: new V(), act: null,
      next: 0, sigNext: 0, swipeNext: 0, approach: null, recoverAt: -9, strikeAt: -9, guardAt: -9, guardK: 0, slipK: 0, home: new V(), yawHold: false, swing: 0 };
    let entering = 0, dying = false, lost = false, wind = null, lastGuard = -9, lastWord = -9;
    // ---------- your bot's place (W): a floor point, ours; the kit's moves go on top of it ----------
    const W = { flank: 0, flankSide: -1, push: new V(), pos: new V(0, 0, 8), phi: -0.35, rate: 0.08, rho: 7.6, rhoT: 7.6, hold: false, alt: 1.0, altT: 1.0, side: -1 };
    const proxy = { bot: new THREE.Object3D(), boss: new THREE.Object3D() };
    const front = (out, d = 1) => out.set(Math.sin(B.yaw) * d, 0, Math.cos(B.yaw) * d);
    const coreW = out => (o.coreWorld ? o.coreWorld(out) : out.set(B.pos.x, 4.5, B.pos.z));
    const botAt = out => (bot ? out.copy(bot.at) : out.copy(W.pos).setY(1.2));
    // later(): a small timeline on the brawl's clock
    const timers = [];
    const later = (s, fn) => timers.push({ at: t + s, fn });

    function attach(b) {
      bot = b;
      if (!bot || !window.Combat || !Combat.Moves || !Combat.MovesDirector) return;
      try {
        const msfx = o.msfx || null;
        const bossCol = '#ff4d5e';
        kit = Combat.Moves.create(THREE, scene, {
          camera: o.camera, colors: [o.botColor || '#8cff58', bossCol], quality: o.quality == null ? 2 : o.quality, reduce: o.reduce,
          arena: { r: 60, floor: 0 }, sep: [0, 100], anchor: 1,
          pixelHeight: o.pixelHeight,
          fighters: [
            { root: proxy.bot, radius: 0.9, height: 2.0, chest: out => (bot.f.bot.body.getWorldPosition(out)), pose: Pz => placeBot(Pz) },
            { root: proxy.boss, radius: P.r, height: 7, chest: out => coreW(out) },
          ],
          sfx: (n, k, pan) => { if (msfx) msfx.play(n, k, pan); },
          contact: (side, hit) => { if (side === 1) bossStruck(hit); },
        });
        dir = Combat.MovesDirector.create(kit, { seed: 'rush' });
        // the director's stage calls feed our own stage, so it never puts the bot behind the boss
        kit.orbit = r => { W.rate = clamp(r, -1.3, 1.3) * 0.7; };
        kit.range = k => { W.rhoT = 4.4 + 4.6 * clamp(k, 0, 1); };
        kit.wander = () => {};
        kit.cross = () => { W.rate = (W.phi > (PHI[0] + PHI[1]) / 2 ? -1 : 1) * 1.5; sfx('whirl'); };
        bot.drive(true);
      } catch (e) { console.warn('rush moves', e); kit = null; dir = null; }
    }
    // the kit placed the proxy: put the real bot there, at its flying height, and pass the body pose on
    function placeBot(Pz) {
      const g = bot.group, p = proxy.bot.position;
      g.position.set(p.x, W.alt + p.y, p.z);
      // in close it strikes from the boss's flank (screen left), so it never hides the boss's face from the camera
      if (W.flank > 0.01) { v4.copy(B.pos).sub(p).setY(0).normalize(); g.position.x -= v4.z * W.flank * W.flankSide; g.position.z += v4.x * W.flank * W.flankSide; }
      const toCam = o.camera ? Math.atan2(o.camera.position.x - p.x, o.camera.position.z - p.z) : 0;
      const busy = kit.busy(0);
      // turned a little toward the camera when it isn't striking, so you see the side of its face
      const cheat = clamp(wrapA(toCam - proxy.bot.rotation.y), -0.5, 0.5) * (busy ? 0.15 : 0.45);
      g.rotation.set(0, proxy.bot.rotation.y + cheat, 0, 'YXZ');
      bot.f.extra(Pz);
      g.updateMatrixWorld(true);
    }

    function setBoss(f, slot, sc) {
      fig = f; id = slot.boss.id; P = PROF[id] || PROF.siege; o.col = slot.boss.color; o.col2 = slot.boss.color2; lean = f && !f.P.T ? (P.lean || 'slam') : null; scaleK = sc || 1;
      B.pos.set(0, 0, slot.mark > 1 ? -0.5 : 0); B.home.copy(B.pos); B.vel.set(0, 0, 0); B.goal.copy(B.pos); B.kv.set(0, 0, 0);
      B.yaw = 0; B.lift = 0; B.pitch = B.roll = B.sq = 0; B.act = null; B.approach = null; B.guardK = B.slipK = 0; B.swing = 0;
      B.next = t + 2.5; B.sigNext = t + rnd(6, 9); B.swipeNext = t + 4;
      dying = false; lost = false; wind = null; entering = 0; timers.length = 0;
      W.phi = -0.35; W.rate = 0.08; W.push.set(0, 0, 0); W.rho = W.rhoT = P.pref; W.hold = false; W.alt = W.altT = 1.0;
      W.pos.set(B.pos.x + Math.sin(W.phi) * W.rho, 0, B.pos.z + Math.cos(W.phi) * W.rho);
      if (kit) {
        kit.clear(); dir.reset();
        kit.fighters[1].A.radius = P.r;
      }
      shots.forEach(s => { s.on = false; });
    }
    function enter(secs) { entering = t + Math.max(0, secs || 0); }

    // ---------- the boss's movement ----------
    // a scripted act: { kind, t0, len, from, to, step(u, dt) } runs until u = 1; while it runs the stalk waits
    function act(kind, len, step, more = {}) { B.act = { kind, t0: t, len, from: B.pos.clone(), step, ...more }; B.vel.set(0, 0, 0); return B.act; }
    const free = () => !B.act && !wind && !dying && !lost && t >= entering && t > B.recoverAt;
    // an attack may carry it further forward than its stalking ground
    function inBox(p, far) { p.x = clamp(p.x, -BOX.x, BOX.x); p.z = clamp(p.z, BOX.zMin, far ? BOX.zAtk : BOX.zMax); return p; }
    // a spot at distance d from your bot, at angle a off the line from the bot to the camera's side
    function spotFromBot(d, a, out) { const base = Math.atan2(B.pos.x - W.pos.x, B.pos.z - W.pos.z); return inBox(out.set(W.pos.x + Math.sin(base + a) * d, 0, W.pos.z + Math.cos(base + a) * d)); }
    function stalk() {
      // advance, back off or circle: a new spot round the bot at about the gap it likes
      const r = Math.random();
      const d = r < 0.35 ? P.pref - rnd(1.2, 2.2) : r < 0.6 ? P.pref + rnd(0.6, 1.6) : P.pref + rnd(-0.6, 0.6);
      const a = (r >= 0.6 ? rnd(0.35, 0.7) : rnd(-0.2, 0.2)) * (Math.random() < 0.5 ? -1 : 1);
      spotFromBot(d, a, B.goal);
      // keep the back half: the spot moves toward the boss's home if it would come too near the camera
      if (B.goal.z > BOX.zMax - 0.4) B.goal.z = BOX.zMax - rnd(0.5, 1.6);
      B.next = t + rnd(1.6, 3.0) * (P.weight > 1.2 ? 1.3 : 1);
    }
    const SIGMOVE = {
      // the Jackpot hops on its piston legs: two bounding hops to a new spot, coins out of the tray on each landing
      hop() {
        const to = spotFromBot(P.pref + rnd(-0.8, 0.8), rnd(0.4, 0.75) * (Math.random() < 0.5 ? -1 : 1), new V());
        const mid = new V().lerpVectors(B.pos, to, 0.5), A = [B.pos.clone(), mid.clone(), to.clone()];
        let landed = 0;
        act('hop', 1.3, (u) => {
          const k = Math.min(1, Math.floor(u * 2)), uu = u * 2 - k, a = A[k], b = A[k + 1];
          const air = clamp((uu - 0.22) / 0.62, 0, 1);
          B.pos.lerpVectors(a, b, sm(air));
          B.lift = Math.sin(Math.PI * air) * 1.7;
          B.sq = -0.16 * env(uu, 0, 0.16, 0.24) + 0.1 * env(uu, 0.24, 0.4, 0.84) - 0.14 * env(uu, 0.84, 0.9, 1);
          B.pitch = -0.12 * env(uu, 0.22, 0.4, 0.84);
          if (air >= 1 && landed <= k) { landed = k + 1; dust(B.pos, 0.8); sfx('hopLand'); J.shake && J.shake(0.18); if (fig && fig.P.T && fig.P.T.sig) fig.P.T.sig('hop'); }
          if (uu > 0.2 && uu < 0.3 && landed === k) sfx('hopUp');
        });
      },
      // the Siege Titan leaps: crouches, launches high, comes down on a new spot with a quake your bot hops over
      leap() {
        const to = spotFromBot(P.pref - rnd(0.5, 1.5), rnd(0.3, 0.6) * (Math.random() < 0.5 ? -1 : 1), new V());
        let flags = 0;
        act('leap', 1.75, (u) => {
          const crouch = env(u, 0, 0.18, 0.3), air = clamp((u - 0.26) / 0.52, 0, 1), land = env(u, 0.78, 0.82, 1);
          B.pos.lerpVectors(B.act.from, to, smoother(air));
          B.lift = Math.sin(Math.PI * air) * 6.5 * (1 - 0.15 * air);
          B.sq = -0.2 * crouch + 0.12 * env(u, 0.26, 0.4, 0.7) - 0.22 * land;
          B.pitch = 0.18 * crouch - 0.2 * env(u, 0.3, 0.5, 0.75) + 0.25 * land;
          if (u > 0.26 && !(flags & 1)) { flags |= 1; sfx('leapUp'); dust(B.act.from, 1.1); }
          if (u > 0.66 && !(flags & 4) && kit) { flags |= 4; kit.play(0, 'hop', { at: 0.24 }); }
          if (u >= 0.78 && !(flags & 2)) { flags |= 2; quake(B.pos, 1.1); sfx('quakeLand'); }
        });
      },
      // the Signboard scuttles sideways on its four legs, three quick steps, sign swinging
      scuttle() {
        const s = Math.random() < 0.5 ? -1 : 1, base = B.pos.clone();
        const side = v1.set(Math.cos(B.yaw), 0, -Math.sin(B.yaw)).multiplyScalar(s).clone();
        let k0 = -1;
        act('scuttle', 1.1, (u) => {
          const k = Math.min(2, Math.floor(u * 3)), uu = u * 3 - k;
          B.pos.copy(base).addScaledVector(side, 1.4 * (k + sm(uu)));
          inBox(B.pos, true);
          B.roll = -0.12 * s * Math.sin(Math.PI * uu); B.lift = 0.25 * Math.sin(Math.PI * uu);
          if (k !== k0) { k0 = k; sfx('scuttle'); }
        });
      },
      // the Warden advances behind its shield, three heavy steps, and shoves: your bot steps back
      wall() {
        const to = spotFromBot(Math.max(4.6, P.pref - 2.6), 0, new V());
        let shoved = false;
        act('wall', 1.5, (u) => {
          B.pos.lerpVectors(B.act.from, to, sm(clamp(u / 0.8, 0, 1)));
          B.guardK = env(u, 0, 0.15, 1);
          B.pitch = 0.1 * env(u, 0.78, 0.86, 1);
          if (u > 0.78 && !shoved) { shoved = true; sfx('shove'); if (kit) kit.play(0, 'backstep', { at: 0.1 }); pushW(1.8); spark(coreW(v1).addScaledVector(front(v2), 1.5), '#3ee6ff', 18); }
        }, { guard: true });
      },
      // the Announcer floats round you in an arc, rising and dipping, a ring of sound off it as it goes
      orbit() {
        const s = Math.random() < 0.5 ? -1 : 1, a0 = Math.atan2(B.pos.x - W.pos.x, B.pos.z - W.pos.z), d = Math.hypot(B.pos.x - W.pos.x, B.pos.z - W.pos.z);
        let rung = 0;
        act('orbit', 1.8, (u) => {
          const a = a0 + s * 0.75 * smoother(u);
          inBox(B.pos.set(W.pos.x + Math.sin(a) * d, 0, W.pos.z + Math.cos(a) * d), true);
          B.lift = 1.4 * Math.sin(Math.PI * u); B.roll = 0.18 * s * Math.sin(Math.PI * u);
          if (u > rung * 0.33 && rung < 3) { rung++; if (tfx) tfx.ring(v1.copy(B.pos).setY(4.4 + B.lift), 0.4, 3.4, 0.5, o.col || '#5fd0ff', { tilt: Math.PI / 2, y: 4.4 + B.lift, k: 1.6 }); sfx('orbitPing'); }
        });
      },
      // the Colossus glides low across the floor on its block ring, a wake of blocks behind it
      glide() {
        const to = spotFromBot(P.pref + rnd(-0.5, 0.8), rnd(0.5, 0.8) * (Math.random() < 0.5 ? -1 : 1), new V());
        act('glide', 1.2, (u) => {
          B.pos.lerpVectors(B.act.from, to, smoother(u));
          B.lift = -0.5 * Math.sin(Math.PI * u); B.roll = 0.2 * Math.sin(Math.PI * u) * Math.sign(to.x - B.act.from.x);
          B.pitch = 0.1 * Math.sin(Math.PI * u);
          if (tfx && Math.random() < 0.5) tfx.burst(v1.copy(B.pos).setY(0.4), 2, { col: o.col || '#a35bff', speed: 2, up: 1, life: 0.6, size: 0.25 });
        });
        sfx('glide');
      },
      // the Press rams: its frame drives at you on its base, your bot rolls clear, it grinds back
      ram() {
        const to = spotFromBot(3.2, 0, new V());
        let rolled = false, hitStop = false;
        act('ram', 1.6, (u) => {
          const go = clamp((u - 0.18) / 0.3, 0, 1), back = sm(clamp((u - 0.62) / 0.38, 0, 1));
          v1.lerpVectors(B.act.from, to, inn(go));
          B.pos.lerpVectors(v1, B.act.from, back);
          B.pitch = -0.08 * env(u, 0, 0.15, 0.2) + 0.12 * env(u, 0.2, 0.45, 0.62);
          if (u > 0.18 && !rolled) { rolled = true; sfx('ram'); if (kit) kit.play(0, 'roll', { at: 0.2, mirror: Math.random() < 0.5 ? -1 : 1 }); }
          if (go >= 1 && !hitStop) { hitStop = true; dust(B.pos, 1); J.shake && J.shake(0.3); sfx('skid'); }
        });
      },
      // the King's throne lifts and glides to a new spot, a gold wake under it
      throne() {
        const to = spotFromBot(P.pref + rnd(-0.6, 0.6), rnd(0.45, 0.75) * (Math.random() < 0.5 ? -1 : 1), new V());
        act('throne', 1.6, (u) => {
          B.pos.lerpVectors(B.act.from, to, smoother(u));
          B.lift = 0.9 * env(u, 0, 0.25, 1); B.roll = 0.08 * Math.sin(TAU * u);
          if (tfx && Math.random() < 0.6) tfx.burst(v1.copy(B.pos).setY(0.3), 2, { col: '#ffd23d', speed: 1.5, up: 0.6, life: 0.7, size: 0.22 });
        });
        sfx('glide');
      },
      // the Correction and Syntax Error blink: fold to a sliver, gone, unfold on your bot's other flank
      blink() {
        const to = spotFromBot(P.pref - rnd(0.5, 1.5), rnd(0.55, 0.85) * (B.pos.x > W.pos.x ? 1 : -1) * -1, new V());
        let moved = false;
        act('blink', 0.75, (u) => {
          const out = env(u, 0, 0.3, 0.42), back = env(u, 0.42, 0.55, 1);
          B.thin = 0.97 * (u < 0.42 ? sm(u / 0.3) : 1 - sm((u - 0.42) / 0.16));
          if (u > 0.36 && !moved) { moved = true; ring(B.pos, o.col2 || '#ff4d5e'); B.pos.copy(to); ring(B.pos, o.col2 || '#ff4d5e'); sfx('blink'); J.glitch && J.glitch(0.5, 0.12); }
          B.lift = 0.6 * (out + back);
        }, { blink: true });
      },
      // Half-Compiled stutters across: three jumps of a frame each, its armour dropping out between them
      glitch() {
        const to = spotFromBot(P.pref + rnd(-0.6, 0.6), rnd(0.4, 0.7) * (Math.random() < 0.5 ? -1 : 1), new V());
        let k0 = -1;
        act('glitch', 0.9, (u) => {
          const k = Math.min(3, Math.floor(u * 4));
          if (k !== k0) { k0 = k; B.pos.lerpVectors(B.act.from, to, k / 3); sfx('glitchStep'); J.glitch && J.glitch(0.4, 0.06); if (fig && fig.P.T && fig.P.T.bare) fig.P.T.bare(0.08); }
          B.roll = (k % 2 ? 0.08 : -0.08) * (k < 3 ? 1 : 0);
        });
      },
      // the Brute paws, lowers its head and charges past your bot's spot; the bot rolls out of its path
      charge() {
        const s = W.phi > -0.2 ? -1 : 1;
        const thru = new V().copy(W.pos).sub(B.pos).setY(0); const L0 = thru.length(); thru.normalize();
        const to = inBox(v1.copy(B.pos).addScaledVector(thru, Math.max(2, L0 - 3.4)).clone());
        let rolled = false, skid = false;
        act('charge', 1.9, (u) => {
          const paw = env(u, 0, 0.12, 0.3), go = clamp((u - 0.3) / 0.3, 0, 1), back = sm(clamp((u - 0.72) / 0.28, 0, 1));
          v2.lerpVectors(B.act.from, to, inn(go) * 0.7 + 0.3 * go);
          B.pos.lerpVectors(v2, v3.lerpVectors(B.act.from, to, 0.55), back);
          B.pitch = 0.16 * paw + 0.22 * env(u, 0.3, 0.4, 0.66) - 0.1 * env(u, 0.6, 0.66, 0.8);
          if (u > 0.05 && u < 0.3 && Math.random() < 0.3 && tfx) tfx.burst(v4.copy(B.pos).setY(0.2), 2, { kind: 'dust', col: '#8a8f96', speed: 1.5, size: 1, life: 0.7, alpha: 0.5 });
          if (u > 0.3 && !rolled) { rolled = true; sfx('charge'); if (kit) { kit.play(0, 'roll', { at: 0.26, mirror: s }); } sideW(s * 2.2); }
          if (go >= 1 && !skid) { skid = true; sfx('skid'); dust(B.pos, 1.2); J.shake && J.shake(0.35); spark(v4.copy(B.pos).setY(0.3), o.col || '#ff7a2e', 20); }
          if (go > 0 && go < 1 && tfx && Math.random() < 0.6) tfx.burst(v4.copy(B.pos).setY(0.2), 2, { kind: 'dust', col: '#8a8f96', speed: 2.5, size: 1.3, life: 0.8, alpha: 0.5 });
        });
      },
    };
    // the kit's slide for your bot's place: back along the line from the boss, or sideways
    // (spread over about a third of a second, so the bot slides there and never jumps)
    function pushW(d) { v1.copy(W.pos).sub(B.pos).setY(0).normalize(); W.push.addScaledVector(v1, d); }
    function sideW(d) { v1.copy(W.pos).sub(B.pos).setY(0).normalize(); W.push.x += v1.z * d; W.push.z -= v1.x * d; }

    // ---------- small effects ----------
    function dust(p, k = 1) {
      if (!tfx) return;
      v4.copy(p).setY(0.05);
      tfx.burst(v4, Math.round(10 * k), { kind: 'dust', col: '#8a8f96', speed: 3 * k, size: 1.4, life: 1, up: 0.8, radius: 1.2 * k, alpha: 0.55 });
      tfx.ring(v4, 0.3, 2.6 * k, 0.4, '#c9d2da', { k: 1.2 });
    }
    function quake(p, k = 1) {
      if (!tfx) return;
      v4.copy(p).setY(0.05);
      tfx.ring(v4, 0.4, 6 * k, 0.6, o.col || '#ffb020', { k: 2.2 });
      tfx.ring(v4, 0.2, 3 * k, 0.35, '#ffffff', { k: 1.2 });
      tfx.debris(v4, Math.round(10 * k), { col: o.col || '#ffb020', speed: 7, up: 5, size: 0.34, radius: 1 });
      tfx.burst(v4, Math.round(16 * k), { kind: 'dust', col: '#a39d94', speed: 5, size: 2, life: 1.3, up: 1.4, radius: 1.4, alpha: 0.6 });
      tfx.scorch && tfx.scorch(v4, 2.4 * k, o.col || '#ffb020');
      J.shake && J.shake(0.5 * k); J.stop && J.stop(60);
    }
    function ring(p, col) { if (tfx) tfx.ring(v4.copy(p).setY(0.06), 0.3, 3.2, 0.35, col, { k: 2 }); }
    function spark(p, col, n = 14) { if (tfx) { tfx.burst(p, n, { col, speed: 8, life: 0.4, size: 0.18 }); tfx.burst(p, Math.round(n / 2), { col: '#ffffff', speed: 10, life: 0.2, size: 0.12 }); } }

    // ---------- your words ----------
    const pending = [];
    function word(h, land) {
      if (!kit || dying) { land(null); return; }
      const weak = h.kind === 'weak';
      const at = weak ? 0.42 : 0.3;
      lastWord = t;
      let done = false;
      const deliver = info => { if (done) return; done = true; land(info && info.at ? info.at : null); };
      const mine = dir.word(0, { at, tier: h.tier || 0, crit: !!h.crit || weak, clean: true, long: weak, onContact: deliver });
      pending.push({ by: t + at + 0.6, deliver });
      if (bot) bot.f.attack(mine && kit.MOVES[mine.move] && kit.MOVES[mine.move].range > 0 ? 0 : Math.min(3, h.tier || 0));
      const mv = mine && kit.MOVES[mine.move];
      if (!mv) return;
      // a string's finisher (or a heavy): the boss is quick to swing back once the bot is clear
      if (HEAVY[mine.move]) B.swipeNext = Math.min(B.swipeNext, t + at + 0.7);
      // the boss answers some strikes: a cut taken on its guard, a shot slipped (the hit still counts)
      if (free() && !(t < stunUntil) && t - lastGuard > 2.2) {
        if (mv.range > 0 && Math.random() < P.guard) { lastGuard = t; B.guardAt = t + at - 0.18; B.guardFor = mine.move; }
        else if (mv.shot && Math.random() < P.slip) { lastGuard = t; slip(at); }
        else if (mv.range > 0 && P.slip > 0.25 && Math.random() < P.slip * 0.5) { lastGuard = t; backstep(at); }
      }
    }
    let stunUntil = -9;
    // slips a shot: a quick step aside as it comes; the shot follows and clips it
    function slip(at) {
      const s = Math.random() < 0.5 ? -1 : 1, base = B.pos.clone(), side = new V(Math.cos(B.yaw), 0, -Math.sin(B.yaw)).multiplyScalar(s);
      later(Math.max(0, at - 0.24), () => { if (!free()) return; sfx('dodge'); act('slip', 0.55, u => { B.pos.copy(base).addScaledVector(side, 1.7 * env(u, 0, 0.35, 1.4)); inBox(B.pos, true); B.roll = -0.18 * s * env(u, 0, 0.3, 1); B.lift = 0.3 * Math.sin(Math.PI * clamp(u / 0.6, 0, 1)) * (P.hover ? 1 : 0.5); }); });
    }
    // slips back from a cut; the bot's lunge follows it in
    function backstep(at) {
      later(Math.max(0, at - 0.2), () => { if (!free()) return; sfx('dodge'); const base = B.pos.clone(), back = front(new V(), -1); act('slipBack', 0.6, u => { B.pos.copy(base).addScaledVector(back, 1.3 * env(u, 0, 0.3, 1.6)); inBox(B.pos, true); B.pitch = -0.12 * env(u, 0, 0.25, 1); }); });
    }
    // a strike of the bot's connected on the boss: it flinches, or a big one knocks it back; a guarded one throws sparks
    const HEAVY = { overhead: 1, tackle: 1, uppercut: 0.8, spin: 0.7, thrust: 0.8, lance: 0.9, clash: 0.6 };
    function bossStruck(hit) {
      if (dying) return;
      const guarded = B.guardAt > 0 && Math.abs(t - B.guardAt - 0.18) < 0.25;
      v1.copy(B.pos).sub(W.pos).setY(0); if (v1.lengthSq() < 1e-4) front(v1, -1); v1.normalize();
      const heavy = HEAVY[hit.move] || 0, pw = (hit.power || 0.5);
      if (guarded) {
        B.guardAt = -9;
        spark(hit.at, '#ffffff', 22); spark(hit.at, o.col || '#ffb020', 12);
        if (tfx) tfx.ring(hit.at, 0.3, 2.2, 0.3, '#ffffff', { tilt: Math.PI / 2, y: hit.at.y, k: 1.6 });
        sfx('guardClang');
        if (kit) kit.hurt(0, 'guardhit', { power: 0.7 });
        B.kv.addScaledVector(v1, 1.2 / P.weight);
        return;
      }
      const stunned = t < stunUntil;
      if (heavy && free()) {
        B.kv.addScaledVector(v1, (3.2 + 2.5 * pw) * heavy / P.weight * (stunned ? 0.5 : 1));
        B.hitPitch = Math.min(0.35, 0.16 + 0.15 * heavy);
        sfx('bodyHit');
        // a beat of hit-stop and a little shake so the blow reads as landing
        if (J.stop) J.stop(55 + 35 * heavy); if (J.shake) J.shake(0.18 + 0.12 * heavy);
        if (tfx) tfx.burst(v4.copy(B.pos).setY(0.1), 6, { kind: 'dust', col: '#8a8f96', speed: 2.4, size: 1.2, life: 0.8, alpha: 0.5 });
      } else B.kv.addScaledVector(v1, (0.7 + 0.8 * pw) / P.weight);
    }

    // ---------- the boss's attacks ----------
    const shots = [];   // the lean bosses' shots in flight: { P (kit shot), at }
    function windup(atk, ms) {
      if (dying) return;
      B.act = null; B.yawHold = false;
      const reach = typeof P.reach === 'number' ? P.reach : (P.reach[atk] || P.pref);
      wind = { atk: atk || lean || '', ms, t0: t, due: t + ms / 1000, reach, launched: false };
      // your bot squares up and holds its ground; the boss closes the gap (or backs off for a ranged one)
      W.hold = true;
      B.approach = { reach, by: t + (ms / 1000) * 0.78 };
      if (kit) kit.stop(0);
    }
    function windupEnd() { wind = null; W.hold = false; B.approach = null; }
    // the lean bosses launch their blow a moment before it's due, so it lands on the rules' time
    const LEAD = { slam: 0.32, press: 0.36, rings: 0.5, pen: 0.36, blocks: 0.5 };
    function stepWind() {
      if (!wind || !lean || wind.launched) return;
      const lead = LEAD[lean] || 0.35;
      if (t < wind.due - lead) return;
      wind.launched = true;
      const left = Math.max(0.08, wind.due - t);
      coreW(v1);
      const col = o.col || '#ff4d5e', red = '#ff4d5e';
      if (lean === 'slam' || lean === 'press') {
        // the body itself: a lunge that arrives with the blow
        const base = B.pos.clone(), dirv = v2.copy(W.pos).sub(B.pos).setY(0).normalize().clone();
        const d = Math.max(0, base.distanceTo(W.pos) - 2.8);
        act('lunge', left + 0.75, u => {
          const k = (u * (left + 0.75)) / left;
          B.pos.copy(base).addScaledVector(dirv, d * (k < 1 ? inn(k) : 1 - sm((k - 1.5) / 1.2)) * 0.85);
          B.pitch = (lean === 'slam' ? 0.35 : 0.15) * (k < 1 ? inn(k) : 1 - sm((k - 1.2) / 0.6)) - 0.12 * env(k, 0, 0.3, 0.9);
        }, { blow: true });
        sfx(lean === 'slam' ? 'boardSwing' : 'ram');
        if (o.leanBlow) o.leanBlow(left);
        return;
      }
      if (!kit || !kit.fx) return;
      if (lean === 'rings') {
        for (let i = 0; i < 3; i++) shots.push({ P: kit.fx.shot('disc', v1.clone(), out => botAt(out), left - i * 0.06 + 0.0, new THREE.Color(col), { bend: v3.set(0, 0.3 + i * 0.4, 0).clone(), size: 2.2 - i * 0.4, delay: i * 0.06 }), at: wind.due });
        sfx('rings');
      } else if (lean === 'pen') {
        shots.push({ P: kit.fx.shot('lance', v1.clone(), out => botAt(out), left, new THREE.Color(red), { bend: v3.set(0, 1.2, 0).clone(), size: 2.0 }), at: wind.due });
        sfx('penStroke');
      } else if (lean === 'blocks') {
        for (let i = 0; i < 5; i++) {
          const from = v1.clone().add(v3.set((i - 2) * 1.1, 0.6 + (i % 2) * 0.8, 0));
          shots.push({ P: kit.fx.shot('bolt', from, out => botAt(out).add(v4.set((i - 2) * 0.12, 0, 0)), left - (4 - i) * 0.045, new THREE.Color(i % 2 ? '#ff4d5e' : (o.col2 || '#3ee6ff')), { bend: v3.set((i - 2) * 0.9, 1.4, 0).clone(), size: 1.6, delay: (4 - i) * 0.045 }), at: wind.due });
        }
        sfx('blockVolley');
      }
    }
    // the blow landed (the rules' slam): a titan's own strike plays (it hits the bot at contact); a lean boss's lands now
    function slam() {
      const w = wind; windupEnd();
      B.yawHold = true; B.strikeAt = t; B.recoverAt = t + 0.9;
      if (lean) {
        if (w && !w.launched && lean !== 'slam' && lean !== 'press') { wind = w; wind.due = t + 0.12; stepWind(); wind = null; }
        shots.length = 0;
        if (lean === 'slam' || lean === 'press') { botAt(v1); v1.y = 0.05; quake(v1, 0.7); sfx(lean === 'slam' ? 'boardSlam' : 'pressSlam'); }
      }
    }
    // the player blocked it: the bot gets out of the way of the blow (it still comes, and is thrown off), then counters
    function block(atk) {
      const w = wind; windupEnd();
      B.recoverAt = t + 1.4;
      if (!kit) return;
      const k = EVADE[atk || (w && w.atk) || lean || ''] || 'sidestep';
      kit.play(0, k, { at: 0.13, mirror: Math.random() < 0.5 ? -1 : 1 });
      // a lean boss's blow in the air is batted back at it
      if (lean && shots.length) {
        for (const s of shots) if (s.P && s.P.on) { s.P.on = false; if (s.P.halo) s.P.halo.life = 0; }
        shots.length = 0;
        botAt(v1);
        kit.fx.shot(lean === 'pen' ? 'lance' : lean === 'rings' ? 'disc' : 'bolt', v1.clone(), out => coreW(out), 0.28, new THREE.Color('#3ee6ff'), { bend: v3.set(0, 0.8, 0).clone(), size: 1.8 });
        later(0.28, () => { coreW(v1); spark(v1, '#3ee6ff', 26); sfx('guardClang'); });
      } else if (lean === 'slam' || lean === 'press') {
        if (B.act && B.act.blow) B.act = null;
        coreW(v1).lerp(botAt(v2), 0.5); spark(v1, '#3ee6ff', 26);
      }
      // the counter: one heavy strike once the bot is clear, and the boss is thrown back by it
      const c = pick(COUNTER);
      later(0.42, () => { if (!kit || dying || lost) return; kit.play(0, c, { at: 0.3, power: 1, onContact: () => { v1.copy(B.pos).sub(W.pos).setY(0).normalize(); B.kv.addScaledVector(v1, 5.5 / P.weight); B.hitPitch = 0.3; sfx('bodyHit'); } }); });
    }
    function stun(ms) { stunUntil = t + ms / 1000; B.act = null; B.approach = null; W.rhoT = 4.8; }
    // a blow reached your bot (a titan's contact, a lean boss's slam, a thrown word): knocked back, and its place with it
    function botHurt(power = 1) {
      if (!kit || lost) return false;
      // thrown sideways and back, never straight back into the lens (the camera sits behind it)
      const big = power >= 0.95, out = W.phi < -0.1 ? -1 : 1;
      kit.hurt(0, power > 1.1 ? 'launch' : big ? 'stagger' : power > 0.6 ? 'stagger' : 'flinch', { power: Math.min(1.2, 0.6 + power * 0.4) });
      if (big) { sideW(out * 2.4); pushW(0.5); }
      return true;
    }
    // a fizzled spell it steps out of the way of
    function dodge(side) { if (free()) slip(0.05); }
    function typo() { if (dir && !lost) dir.typo(0); }
    function cast() { if (kit && !lost && !dying) kit.play(0, 'gesture', { at: 0.32, power: 1 }); }
    function flinch(power) {}
    function stage() {
      if (!kit) return;
      B.act = null;
      kit.play(0, 'backstep', { at: 0.15 }); pushW(1.4);
      v1.copy(W.pos).sub(B.pos).setY(0).normalize(); B.kv.addScaledVector(v1, 2.2);
    }
    function defeat() { dying = true; wind = null; W.hold = false; if (kit) { kit.stop(0); W.rhoT = 8.5; } }
    function lose() { lost = true; wind = null; if (kit) kit.stop(0); }

    // ---------- every frame ----------
    // c: { threat (s to the next thing at you), stunned, moveOn, H }
    function update(now, dt, c = {}) {
      t += dt;
      for (let i = timers.length - 1; i >= 0; i--) if (t >= timers[i].at) { const f2 = timers[i].fn; timers.splice(i, 1); try { f2(); } catch (e) { console.warn(e); } }
      for (let i = pending.length - 1; i >= 0; i--) if (t >= pending[i].by) { pending[i].deliver(null); pending.splice(i, 1); }
      if (!fig) return;
      const stunned = t < stunUntil || c.stunned;
      const quiet = (c.threat == null ? 9 : c.threat) > 2.4 && !c.moveOn;
      stepWind();
      // --- the boss ---
      if (B.act) {
        const u = clamp((t - B.act.t0) / B.act.len, 0, 1);
        B.lift = 0; B.sq = 0; B.thin = 0; B.roll *= 0.8; B.guardK = 0;
        B.act.step(u, dt);
        if (u >= 1) { B.act = null; B.lift = 0; B.sq = 0; B.thin = 0; B.next = t + rnd(0.6, 1.4); }
        B.vel.set(0, 0, 0);
      } else if (t >= entering && !dying) {
        if (B.approach && !stunned) {
          // close the gap to the attack's reach by the time it lands
          v1.copy(B.pos).sub(W.pos).setY(0); const d = v1.length() || 1; v1.divideScalar(d);
          B.goal.copy(W.pos).addScaledVector(v1, B.approach.reach); inBox(B.goal, true);
        } else if (free() && !stunned) {
          // its own movement only in a lull: nothing coming at you and your bot not mid-string
          if (quiet && t > B.sigNext && t - lastWord > 1.4 && !(kit && kit.busy(0)) && SIGMOVE[P.sig]) { B.sigNext = t + rnd(7, 11); SIGMOVE[P.sig](); }
          else if (t > B.next) stalk();
          // a quick jab when your bot hangs close and isn't busy: it gets out of the way
          else if (quiet && kit && t > B.swipeNext && !kit.busy(0) && B.pos.distanceTo(W.pos) < 6.5) {
            B.swipeNext = t + rnd(2.2, 3.6);
            if (fig.P.T && fig.P.T.swipe) fig.P.T.swipe(); else if (o.swipe) o.swipe();
            sfx('swipe');
            // the bot ducks or steps it, or now and then meets it blade first: a clash that throws both back
            if (Math.random() < 0.3) kit.play(0, 'clash', { at: 0.26, power: 0.8, onContact: () => { v1.copy(B.pos).sub(W.pos).setY(0).normalize(); B.kv.addScaledVector(v1, 2.4 / P.weight); pushW(1.2); sfx('guardClang'); } });
            else kit.play(0, pick(['backstep', 'duck', 'hop', 'sidestep']), { at: 0.26, mirror: Math.random() < 0.5 ? -1 : 1 });
          }
        }
        // walk toward the goal: quicker for an attack's approach, a crawl while stunned
        v1.copy(B.goal).sub(B.pos).setY(0);
        const d = v1.length();
        let vmax = P.walk * (B.approach ? 1.8 : 1) * (stunned ? 0.1 : 1);
        if (B.approach) { const left = Math.max(0.25, B.approach.by - t); vmax = clamp((d) / left, 0.4, P.walk * 2.6); }
        const want = d > 0.05 ? v1.multiplyScalar(Math.min(vmax, d * 2.4) / d) : v1.set(0, 0, 0);
        B.vel.lerp(want, Math.min(1, dt * (P.weight > 1.2 ? 3 : 4.5)));
        B.pos.addScaledVector(B.vel, dt);
        B.lift += ((P.hover ? P.hover * Math.sin(t * 1.3) : 0) - B.lift) * Math.min(1, dt * 4);
        B.sq *= Math.max(0, 1 - dt * 8);
      }
      // knocked back: slides, a skid of dust under it
      if (B.kv.lengthSq() > 1e-4) {
        B.pos.addScaledVector(B.kv, dt);
        if (B.kv.length() > 2.5 && tfx && Math.random() < 0.5 && !P.hover) tfx.burst(v4.copy(B.pos).setY(0.1), 1, { kind: 'dust', col: '#8a8f96', speed: 1.2, size: 1, life: 0.7, alpha: 0.45 });
        B.kv.multiplyScalar(Math.max(0, 1 - dt * 5.5));
      }
      inBox(B.pos, true);
      // after an attack carried it forward, it walks back to its own ground
      if (!B.approach && !B.act && B.pos.z > BOX.zMax + 0.3 && t > B.recoverAt && B.goal.z > BOX.zMax) { B.goal.copy(B.pos); B.goal.z = BOX.zMax - 0.6; }
      // face your bot; a committed blow holds its line for a moment
      botAt(v2);
      const yawT = Math.atan2(v2.x - B.pos.x, v2.z - B.pos.z) + (B.act && B.act.guard ? 0.35 : 0) + 0.45 * B.guardK;
      const hold = B.yawHold && t - B.strikeAt < 0.6;
      if (!hold) B.yaw += clamp(wrapA(yawT - B.yaw), -P.turn * dt, P.turn * dt) * (dying ? 0 : 1);
      // a guard: the shoulder turns into the cut and it leans back off it
      if (B.guardAt > 0) { const g = env(t, B.guardAt - 0.2, B.guardAt, B.guardAt + 0.45); B.guardK = Math.max(B.guardK, g); if (t > B.guardAt + 0.5) B.guardAt = -9; }
      // lean: into its walk, back off a big hit
      const fwd = front(v3);
      const vf = B.vel.dot(fwd), vs = B.vel.x * fwd.z - B.vel.z * fwd.x;
      B.hitPitch = Math.max(0, (B.hitPitch || 0) - dt * 0.9);
      const pitchT = (B.act ? B.pitch : clamp(vf * 0.03, -0.08, 0.1)) - (B.hitPitch || 0) * (1 / P.weight) - 0.06 * B.guardK;
      const rollT = B.act ? B.roll : clamp(-vs * 0.025, -0.07, 0.07);
      B.pitchS = (B.pitchS || 0) + (pitchT - (B.pitchS || 0)) * Math.min(1, dt * 10);
      B.rollS = (B.rollS || 0) + (rollT - (B.rollS || 0)) * Math.min(1, dt * 10);
      B.swing = Math.max(0, B.swing - dt * 2.2);
      // --- your bot's place ---
      stepW(dt, c);
      if (kit) {
        proxy.boss.position.set(B.pos.x, 0, B.pos.z);
        const ST = kit.stage;
        v1.copy(B.pos).sub(W.pos).setY(0); const sep = Math.max(0.5, v1.length());
        ST.th = Math.atan2(v1.z, v1.x); ST.om = ST.omT = 0; ST.sep = sep; ST.sepK = sep / 100; ST.cross = null;
        // its flying height: up to the boss's core for a melee strike, back down after
        const mv = kit.moveOf(0), M = mv && kit.MOVES[mv];
        const melee = M && (M.range > 0 || mv === 'parry' || mv === 'guard');
        coreW(v2);
        W.altT = lost ? 0.2 : melee ? clamp(v2.y - 1.6, 1, 4.6) : 1.0 + 0.35 * Math.sin(t * 0.8);
        W.alt += (W.altT - W.alt) * Math.min(1, dt * (melee ? 5 : 2.2));
        W.flank += ((melee ? 1.3 : 0) - W.flank) * Math.min(1, dt * (melee ? 5 : 2.5));
        if (!melee && W.flank < 0.05) W.flankSide = W.phi > 0.2 ? 1 : -1;
        kit.update(dt); dir.update();
      }
    }
    function stepW(dt, c) {
      if (W.push.lengthSq() > 1e-5) { const k = Math.min(1, dt * 7); W.pos.addScaledVector(W.push, k); W.push.multiplyScalar(1 - k); }
      if (W.hold && !dying) {
        // holding its ground: only the angle and gap are read back
      } else {
        W.phi += W.rate * dt;
        if (W.phi < PHI[0]) { W.phi = PHI[0]; W.rate = Math.abs(W.rate); }
        if (W.phi > PHI[1]) { W.phi = PHI[1]; W.rate = -Math.abs(W.rate); }
        W.rate += (0.07 * Math.sign(W.rate || 1) - W.rate) * Math.min(1, dt * 0.5);
        W.rho += (W.rhoT - W.rho) * Math.min(1, dt * 1.2);
        W.rhoT += (P.pref - W.rhoT) * Math.min(1, dt * 0.25);
        // the spot on the boss's front arc (angle from the camera's side, +x to the right)
        v1.set(B.pos.x + Math.sin(W.phi) * W.rho, 0, B.pos.z + Math.cos(W.phi) * W.rho);
        W.pos.lerp(v1, Math.min(1, dt * 2.2));
      }
      // never closer than the two bodies allow, never through the camera's side wall
      v1.copy(W.pos).sub(B.pos).setY(0); const d = v1.length();
      const minD = P.r + 1.4;
      if (d < minD) { v1.multiplyScalar(minD / Math.max(1e-3, d)); W.pos.copy(B.pos).add(v1); }
      W.pos.x = clamp(W.pos.x, -9.5, 9.5); W.pos.z = clamp(W.pos.z, -2, 11.5);
      // read the angle and gap back, so a hold or a push carries on smoothly
      v1.copy(W.pos).sub(B.pos).setY(0);
      W.phi = clamp(Math.atan2(v1.x, v1.z), PHI[0] - 0.4, PHI[1] + 0.4);
      if (W.hold) W.rho = v1.length();
    }

    // the boss's place for the scene: position, height, facing, lean, squash, and a lunge for the lean bosses
    function pose(out) {
      out.x = B.pos.x; out.z = B.pos.z; out.y = B.lift; out.yaw = B.yaw; out.pitch = B.pitchS || 0; out.roll = B.rollS || 0;
      out.sq = B.sq; out.thin = B.thin || 0; out.swing = B.swing; out.guard = B.guardK;
      return out;
    }
    return {
      PROF, setBoss, attach, enter, update, pose, word, typo, dodge, cast, windup, windupEnd, slam, block, stun, botHurt, flinch, stage, defeat, lose,
      kit: () => kit, active: () => !!kit,
      // a boss's thrown shot in the kit's shapes (the King's decree): lands on onHit at to, in secs
      shot: (kind, from, to, secs, col, onHit, arc = 1) => { if (!kit || !kit.fx) return false; kit.fx.shot(kind, from.clone(), to.clone(), secs, new THREE.Color(col), { bend: new V(0, arc * 1.4, 0), size: 2.2, land: p => onHit && onHit(p ? p.clone() : to.clone()) }); return true; },
      sig: n => { if (SIGMOVE[n || P.sig]) { B.act = null; SIGMOVE[n || P.sig](); } },
      // where your bot stands (its strikes go out from here and come back): the game shot is built round this
      // nothing going on between the two: no move of the bot's, no word for a moment, the boss on its own ground
      calm: () => !(kit && kit.busy(0)) && t - lastWord > 1.6 && !B.act && !wind,
      anchor: out => out.copy(W.pos).setY(1.0 + (lost ? -0.6 : 0)),
      info: () => ({ boss: B.pos.toArray().map(x => +x.toFixed(2)), yaw: +B.yaw.toFixed(2), act: B.act ? B.act.kind : '', bot: W.pos.toArray().map(x => +x.toFixed(2)), phi: +W.phi.toFixed(2), rho: +W.rho.toFixed(2), hold: W.hold, move: kit ? kit.moveOf(0) : '', alt: +W.alt.toFixed(2) }),
      dispose() { if (kit) kit.dispose(); },
    };
  }
  return { create, PROF };
})();
