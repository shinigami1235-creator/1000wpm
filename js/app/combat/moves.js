// Combat.Moves: fight choreography for any typing fight (Gid, 1 Dec 2026: "Duels are too boring... It's just pew pew
// pew. Let them circle around like the arena is all around... Dodge, tackle, summon weapons, summon spells etc.").
// The rules decide every number; this kit only decides how it looks. It never reads keys and never changes damage
// or timing: a move is told when its hit must land (the rules' land time) and shapes itself round that moment.
//
// Files: js/app/combat/moves.js (this: the stage, the moves, the players), moves/fx.js (weapons, trails, shots,
// sparks, sigils, all pooled), moves/director.js (turns typing events into moves), moves/sfx.js (the sounds).
// Load fx.js, director.js and sfx.js with this file, in any order, before calling create().
//
// ---------- making one ----------
//   const kit = Combat.Moves.create(THREE, scene, {
//     fighters: [A, B],          // two adapters (below); A is side 0
//     camera,                    // for camera-facing tails and sparks
//     colors: ['#8cff58', '#f29d30'],   // each side's glow: weapons, trails, shots
//     arena: { r: 10, floor: 0 },       // the round floor the fighters stay on (centre at the origin)
//     anchor: -1,                // 0 or 1: that fighter never leaves its spot (a boss); the other circles it
//     sep: [3.4, 9],             // closest and widest the two stand apart when nobody is striking
//     sfx: (name, k, pan) => {}, // optional: Combat.MovesSfx.create(...).play fits here
//     contact: (side, hit) => {},// a strike connected on `side`: { from, move, power, at: V3, dir: V3, kind } (draw your
//                                // own hit, show the rules' damage); the kit already threw sparks
//     quality: 2, reduce: false, pixelHeight: () => canvasHeight,
//   });
//   adapter = {
//     root,                      // Object3D the kit places on the floor each frame and turns to face the other (+z forward)
//     radius: 1.3, height: 2.6,  // body size: spacing and where hits land
//     chest(out),                // optional: world point of the chest (default root + 0.55 height)
//     pose(P),                   // optional: extra body pose each frame, in the fighter's own frame:
//                                //   side (right +), up, fwd, pitch (lean in +), roll (bank right +), yaw, spin (about fwd),
//                                //   sq (squash: - flat, + tall), glow, flash, shield (0..1 guard glow)
//   }
//
// ---------- playing moves ----------
//   kit.play(side, name, { at, mirror, power, weapon, onContact, onFire }) -> { contactAt }
//       at: seconds from now until the hit lands (the rules' land time). The wind-up squeezes or waits to meet it.
//       mirror: +1 / -1 flips the move left-right. power 0..1 sizes sparks, shake and sound. weapon: override the
//       move's weapon. onContact(hit) runs as it connects (also sent to opts.contact).
//   kit.hurt(side, name, { power, from })   a reaction layered over whatever the fighter is doing (it never cancels
//                                           its own strike, so a slower typist's hits still play out)
//   kit.summon(side, weapon) / kit.dismiss(side)   'sword' | 'hammer' | 'spear' | 'blades'
//   kit.stop(side, keepHurt)  end its move now (a KO); keepHurt lets the reaction to the last hit play out
//   kit.cross(seconds)        both circle round each other to swap ends of the arena
//   kit.orbit(rate)           circle-strafe: radians a second round the pair's middle (decays back to a slow drift)
//   kit.range(k)              0 close in, 1 back off (the gap between them when nobody strikes)
//   kit.wander(x, z)          move the pair's middle toward a floor point
//   kit.update(dt)            every frame, with the hit-stop-slowed dt
//   kit.frame()               { mid, axis, sep, theta, lift } for a camera that keeps both in frame
//   kit.pos(side, out), kit.chest(side, out), kit.grip(side, out), kit.busy(side), kit.moveOf(side)
//   kit.pose(side, name, p)   freeze a fighter at phase p of a move (0 start, 1 contact, 2 end) for stills
//   kit.clear(), kit.dispose(), kit.fx (the pooled pieces), kit.MOVES, kit.HURTS
//
// ---------- the moves (kit.MOVES) ----------
//   melee   slash, backslash, uppercut, spin, thrust, overhead (hammer), flurry (blades), tackle (no weapon)
//   ranged  bolt, disc, lance, volley (shot shapes, not lines; each lands exactly at `at`)
//   evade   sidestep, roll, backstep, duck, hop
//   guard   guard (takes the hit on the blade), parry (meets it and throws it off), clash (both strike at once)
//   cast    gesture (rise, a rune circle in front and on the floor, push: call the spell's effect from onContact)
//   other   dash (close in fast), stumble (a typo: lurch and glitch)
// reactions (kit.HURTS): flinch, stagger, knockback, launch, guardhit
//
// ---------- the director (moves/director.js) ----------
//   const dir = Combat.MovesDirector.create(kit, { seed })   then feed it what the typing did:
//   dir.word(side, { at, letters, clean, tier, crit, long, set, finisher, onContact })   a word that hits, landing in `at` s;
//                                        finisher: it ends the round (a heavy at full power)
//   dir.typo(side) / dir.miss(side)     a slip: a stumble, and an opening the other side punishes
//   dir.cast(side, { at, spell, fire })  a spell: the gesture plays, fire() runs when the spell should leave
//   dir.block(side, { at })              the rules blocked a hit on side (a clean parry)
//   dir.hurt(side, { power })            an unanswered hit landed (a reaction sized by power)
//   dir.ko(side), dir.reset(), dir.update(dt)
//   Choices come from a hash of (seed, side, the side's word count), so two screens fed the same events pick the
//   same moves; only the sparks differ.
(function () {
  const C = (window.Combat = window.Combat || {});
  const TAU = Math.PI * 2, D2R = Math.PI / 180;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const sm = u => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
  const ramp = (u, a, b) => clamp((u - a) / (b - a), 0, 1);
  const env = (u, a, b, c) => (u < a || u > c ? 0 : u < b ? sm(ramp(u, a, b)) : 1 - sm(ramp(u, b, c)));
  const out = u => 1 - Math.pow(1 - clamp(u, 0, 1), 3);
  const inn = u => Math.pow(clamp(u, 0, 1), 2);
  // p runs 0..1 through the wind-up and 1..2 through the recovery; contact is p = 1
  // in to the hit, a beat held there, then back out: strings read as in and out instead of a clinch
const approach = (p, a0 = 0.05, a1 = 0.95, hold = 1.2, back = 0.55) => (p < 1 ? sm(ramp(p, a0, a1)) : 1 - Math.min(1, back * 1.6) * sm(ramp(p, hold, 2)));

  // Blade keys: [p, az, el, fwd, right, up] in the fighter's frame (degrees; az 0 straight ahead, + to its right; el + up).
  // grip offsets are added to the rest grip at its right side. A segment into the contact key accelerates; out of it, eases.
  const REST = [0, 25, 58, 0.25, 0, 0];
  const MOVES = {
    // ----- melee -----
    // a forehand cut: rises cocked over the right shoulder, cuts down across the front
    slash: { wind: 0.26, rec: 0.32, w: 'sword', range: 3.65, swing: [0.72, 1.35], kind: 'slash',
      path(p, T) { T.a = approach(p, 0.05, 0.92, 1.25, 0.5); T.l = 0.35 * env(p, 0.2, 0.9, 1.6); },
      body(p, P, o) { const c = env(p, 0.2, 0.78, 1.0), s = env(p, 0.85, 1.05, 1.7); P.pitch += -0.25 * c + 0.45 * s; P.roll += o.mirror * (0.3 * c - 0.55 * s); P.yaw += o.mirror * (-0.55 * c + 0.85 * s); P.glow += 1.4 * s; P.flash += env(p, 0.95, 1.0, 1.25); P.sq += -0.08 * s; },
      keys: [[0, 25, 58, 0.2, 0, 0], [0.75, 115, 72, -0.3, 0.2, 0.5], [1, -15, -12, 0.9, -0.2, 0], [1.35, -85, -45, 0.4, -0.6, -0.3], [2, 25, 58, 0.25, 0, 0]] },
    // a backhand cut rising the other way
    backslash: { wind: 0.24, rec: 0.32, w: 'sword', range: 3.65, swing: [0.72, 1.35], kind: 'slash',
      path(p, T) { T.a = approach(p, 0.0, 0.9, 1.25, 0.5); T.l = -0.35 * env(p, 0.2, 0.9, 1.6); },
      body(p, P, o) { const c = env(p, 0.1, 0.75, 1.0), s = env(p, 0.85, 1.05, 1.7); P.pitch += 0.15 * c + 0.25 * s; P.roll += o.mirror * (-0.35 * c + 0.5 * s); P.yaw += o.mirror * (0.6 * c - 0.85 * s); P.glow += 1.4 * s; P.flash += env(p, 0.95, 1.0, 1.25); },
      keys: [[0, -15, -12, 0.6, -0.2, 0], [0.75, -95, -38, -0.1, -0.7, -0.2], [1, 10, 22, 1.0, 0.1, 0.2], [1.35, 80, 75, 0.3, 0.5, 0.6], [2, 25, 58, 0.25, 0, 0]] },
    // drops low and drives up through the target, lifting off the floor with the cut
    uppercut: { wind: 0.3, rec: 0.4, w: 'sword', range: 3.4, swing: [0.7, 1.4], kind: 'slash',
      path(p, T) { T.a = approach(p, 0.05, 0.9, 1.3, 0.55); T.y = -0.45 * env(p, 0.1, 0.75, 1.0) + 1.3 * env(p, 0.9, 1.2, 2); },
      body(p, P) { const d = env(p, 0.1, 0.75, 1.0), u = env(p, 0.9, 1.1, 1.8); P.pitch += 0.35 * d - 0.55 * u; P.sq += -0.15 * d + 0.18 * u; P.glow += 0.6 * d + 1.8 * u; P.flash += env(p, 0.95, 1.0, 1.3); },
      keys: [[0, 25, 58, 0.25, 0, 0], [0.75, 35, -70, 0.2, 0.2, -0.6], [1, 5, 55, 1.0, 0, 0.3], [1.4, -5, 105, 0.3, 0, 1.0], [2, 25, 58, 0.25, 0, 0]] },
    // a full turn with the blade out flat
    spin: { wind: 0.3, rec: 0.36, w: 'sword', range: 3.75, swing: [0.45, 1.5], kind: 'slash',
      path(p, T) { T.a = approach(p, 0.05, 0.95, 1.3, 0.55); T.y = 0.25 * env(p, 0.3, 1.0, 1.6); },
      body(p, P, o) { P.yaw += o.mirror * TAU * sm(ramp(p, 0.35, 1.45)); P.sq -= 0.1 * env(p, 0.4, 1.0, 1.6); P.glow += 1.6 * env(p, 0.5, 1.0, 1.6); P.flash += env(p, 0.95, 1.0, 1.25); },
      keys: [[0, 25, 58, 0.25, 0, 0], [0.4, 110, 8, -0.2, 0.3, 0], [1, 95, 0, 0.1, 0.5, 0], [1.5, 95, 5, 0, 0.4, 0], [2, 25, 58, 0.25, 0, 0]] },
    // a long stab: draws back, then lunges with the point
    thrust: { wind: 0.28, rec: 0.32, w: 'spear', range: 4.2, swing: [0.85, 1.15], kind: 'pierce',
      path(p, T) { T.a = approach(p, 0.3, 1.0, 1.2, 0.6); T.back = 0.5 * env(p, 0, 0.6, 1.0); },
      body(p, P) { const c = env(p, 0, 0.6, 1.0), s = env(p, 0.85, 1.05, 1.6); P.pitch += -0.3 * c + 0.4 * s; P.sq += 0.1 * s; P.glow += 1.6 * s; P.flash += env(p, 0.95, 1.0, 1.25); },
      keys: [[0, 20, 30, 0.1, 0, 0], [0.7, 4, 6, -0.9, -0.1, 0.05], [1, 0, 0, 1.4, -0.4, 0], [1.25, 0, 2, 1.2, -0.4, 0], [2, 20, 30, 0.1, 0, 0]] },
    // the heavy: a hammer raised high overhead, brought straight down
    overhead: { wind: 0.42, rec: 0.45, w: 'hammer', range: 3.2, swing: [0.7, 1.2], kind: 'blunt', heavy: true,
      path(p, T) { T.a = approach(p, 0.05, 0.95, 1.4, 0.6); T.y = 1.1 * env(p, 0.1, 0.75, 1.0) - 0.2 * env(p, 1.0, 1.05, 1.4); },
      body(p, P) { const c = env(p, 0.1, 0.75, 1.0), s = env(p, 0.9, 1.05, 1.8); P.pitch += -0.5 * c + 0.75 * s; P.sq += 0.12 * c - 0.22 * env(p, 1.0, 1.05, 1.35); P.glow += 0.8 * c + 2 * s; P.flash += 1.3 * env(p, 0.97, 1.0, 1.3); },
      keys: [[0, 25, 58, 0.2, 0, 0], [0.75, 10, 150, -0.4, -0.3, 0.9], [1, 0, -40, 1.0, -0.4, 0.2], [1.4, 0, -55, 0.9, -0.4, 0], [2, 25, 58, 0.25, 0, 0]] },
    // twin blades: three cuts in one, crossing left and right
    flurry: { wind: 0.22, rec: 0.42, w: 'blades', range: 3.25, swing: [0.6, 1.8], kind: 'slash', hits: [0.9, 1.0, 1.15],
      path(p, T) { T.a = approach(p, 0.0, 0.8, 1.55, 0.55); T.l = 0.3 * Math.sin(p * 9) * env(p, 0.6, 1.1, 1.8); },
      body(p, P, o) { const s = env(p, 0.7, 1.05, 1.8); P.yaw += o.mirror * 0.5 * Math.sin(p * 18) * s; P.roll += 0.3 * Math.sin(p * 18 + 1) * s; P.pitch += 0.3 * s; P.glow += 1.8 * s; P.flash += env(p, 0.95, 1.0, 1.3); },
      keys: [[0, 30, 40, 0.2, 0, 0], [0.7, 90, 50, -0.2, 0.2, 0.3], [0.9, -40, -10, 0.8, 0, 0], [1.0, 70, 40, 0.8, 0, 0.2], [1.15, -60, -30, 0.9, 0, 0], [1.5, 40, 30, 0.4, 0, 0], [2, 30, 40, 0.2, 0, 0]] },
    // a shoulder tackle: crouches, drives through, the shield flaring on its shoulder (no weapon)
    tackle: { wind: 0.3, rec: 0.42, w: null, range: 0.15, swing: null, kind: 'blunt', heavy: true, through: true,
      path(p, T) { T.back = 0.6 * env(p, 0, 0.45, 0.6); T.a = p < 1 ? Math.pow(ramp(p, 0.45, 1), 1.4) : 1 - 0.75 * sm(ramp(p, 1.25, 2)); },
      body(p, P, o) { const c = env(p, 0, 0.45, 0.6), d = env(p, 0.5, 0.95, 1.3); P.pitch += -0.2 * c + 0.75 * d; P.roll += o.mirror * 0.4 * d; P.sq += -0.15 * c + 0.1 * d; P.shield += d; P.glow += 2 * d; P.flash += env(p, 0.95, 1.0, 1.3); } },
    // a dash in, no strike: closes the gap for what follows
    dash: { wind: 0.22, rec: 0.18, w: undefined, range: 3.3, swing: null, kind: null,
      path(p, T) { T.a = p < 1 ? out(ramp(p, 0, 1)) : 1; },
      body(p, P) { const d = env(p, 0, 0.5, 1.4); P.pitch += 0.4 * d; P.sq += -0.1 * d; P.glow += d; } },

    // ----- ranged: the shot leaves at `fire` and lands exactly at contact -----
    bolt: { wind: 0.3, rec: 0.25, w: undefined, range: 0, swing: null, kind: 'pierce', shot: 'bolt', fire: 0.28,
      path(p, T) { T.back = 0.35 * env(p, 0.25, 0.4, 1.4); },
      body(p, P) { const k = env(p, 0.2, 0.32, 1.0); P.pitch += -0.3 * k; P.glow += 1.6 * k; P.flash += env(p, 0.25, 0.3, 0.6); } },
    disc: { wind: 0.34, rec: 0.3, w: undefined, range: 0, swing: null, kind: 'slash', shot: 'disc', fire: 0.3,
      path(p, T) { T.l = 0.6 * env(p, 0, 0.3, 1.2); },
      body(p, P, o) { const k = env(p, 0.0, 0.3, 0.9); P.yaw += o.mirror * (-1.1 * k + TAU * sm(ramp(p, 0.3, 0.7))); P.roll += o.mirror * 0.3 * k; P.glow += 1.6 * k; P.flash += env(p, 0.27, 0.32, 0.6); } },
    lance: { wind: 0.36, rec: 0.3, w: undefined, range: 0, swing: null, kind: 'pierce', shot: 'lance', fire: 0.55,
      path(p, T) { T.back = 0.7 * env(p, 0.4, 0.6, 1.5); T.y = 0.4 * env(p, 0, 0.5, 1.2); },
      body(p, P) { const c = env(p, 0, 0.5, 0.6), k = env(p, 0.5, 0.6, 1.3); P.pitch += -0.35 * c + 0.3 * k; P.sq += 0.12 * c; P.glow += 2 * c + 1.5 * k; P.flash += env(p, 0.52, 0.58, 0.9); } },
    volley: { wind: 0.36, rec: 0.3, w: undefined, range: 0, swing: null, kind: 'pierce', shot: 'bolt', fire: 0.12, n: 4,
      path(p, T) { T.back = 0.2 * env(p, 0.1, 0.5, 1.2); T.y = 0.5 * env(p, 0, 0.4, 1.4); },
      body(p, P) { let k = 0; for (const s of [0.12, 0.27, 0.42, 0.57]) k += env(p, s, s + 0.04, s + 0.14); P.pitch -= 0.25 * k; P.glow += 1.4 * k; P.flash += 0.6 * k; } },

    // ----- evades -----
    sidestep: { wind: 0.12, rec: 0.2, w: undefined, range: 0, kind: null,
      path(p, T, o) { T.l = o.mirror * 1.7 * env(p, 0, 0.7, 2); T.y = 0.25 * Math.sin(Math.PI * ramp(p, 0, 1.2)); },
      body(p, P, o) { const s = env(p, 0, 0.6, 2); P.roll += o.mirror * 0.45 * s; P.sq -= 0.08 * env(p, 0, 0.3, 0.8); } },
    roll: { wind: 0.14, rec: 0.3, w: undefined, range: 0, kind: null,
      path(p, T, o) { T.l = o.mirror * 2.3 * env(p, 0, 0.9, 2); T.back = 0.9 * env(p, 0, 0.8, 2); T.y = 0.5 * Math.sin(Math.PI * ramp(p, 0, 1.6)); },
      body(p, P, o) { P.spin += o.mirror * TAU * sm(ramp(p, 0, 1.5)); P.sq -= 0.12 * env(p, 0, 0.5, 1.6); } },
    backstep: { wind: 0.12, rec: 0.24, w: undefined, range: 0, kind: null,
      path(p, T) { T.back = 1.4 * env(p, 0, 0.8, 2); T.y = 0.3 * Math.sin(Math.PI * ramp(p, 0, 1.3)); },
      body(p, P) { P.pitch -= 0.35 * env(p, 0, 0.5, 1.6); } },
    duck: { wind: 0.12, rec: 0.25, w: undefined, range: 0, kind: null,
      path(p, T) { T.y = -0.75 * env(p, 0, 0.7, 1.8); },
      body(p, P) { const d = env(p, 0, 0.6, 1.8); P.pitch += 0.35 * d; P.sq -= 0.2 * d; } },
    hop: { wind: 0.14, rec: 0.3, w: undefined, range: 0, kind: null,
      path(p, T) { T.y = 1.5 * Math.sin(Math.PI * ramp(p, 0, 1.9)); T.back = 0.3 * env(p, 0, 1, 2); },
      body(p, P) { P.pitch -= 0.5 * env(p, 0.2, 1.0, 1.8); P.sq += 0.1 * env(p, 0, 0.3, 0.8); } },

    // ----- guards -----
    // takes the hit across the blade: braced, then shoved back a step
    guard: { wind: 0.16, rec: 0.36, w: 'sword', range: 0, swing: null, kind: null,
      path(p, T) { T.back = 0.7 * env(p, 0.98, 1.15, 2); },
      body(p, P) { const b = env(p, 0, 0.6, 1.8); P.pitch -= 0.2 * b; P.sq -= 0.08 * b; P.shield += 0.6 * b; P.glow += 0.6 * b; },
      keys: [[0, 25, 58, 0.25, 0, 0], [0.7, -70, 22, 1.0, -0.55, 0.25], [1, -72, 20, 0.85, -0.55, 0.2], [1.3, -70, 26, 0.7, -0.5, 0.3], [2, 25, 58, 0.25, 0, 0]] },
    // meets the blow and throws it off with a sweep
    parry: { wind: 0.18, rec: 0.3, w: 'sword', range: 0, swing: [0.7, 1.3], kind: null,
      path(p, T) { T.back = 0.25 * env(p, 0.95, 1.1, 1.8); },
      body(p, P, o) { const s = env(p, 0.7, 1.0, 1.6); P.yaw += o.mirror * 0.6 * s; P.roll -= o.mirror * 0.3 * s; P.shield += 0.4 * s; P.glow += 1.2 * s; P.flash += env(p, 0.95, 1.0, 1.2); },
      keys: [[0, 25, 58, 0.25, 0, 0], [0.7, 70, 35, 0.6, 0.2, 0.2], [1, -30, 40, 1.0, -0.2, 0.3], [1.3, -80, 55, 0.5, -0.4, 0.4], [2, 25, 58, 0.25, 0, 0]] },
    // both strike at once: the blades meet in the middle and both are thrown back
    clash: { wind: 0.24, rec: 0.42, w: 'sword', range: 4.0, swing: [0.7, 1.05], kind: 'clash',
      path(p, T) { T.a = approach(p, 0.05, 0.95, 1.0, 1.0); T.back = 0.9 * env(p, 1.0, 1.15, 2); },
      body(p, P, o) { const c = env(p, 0.2, 0.75, 1.0), s = env(p, 0.9, 1.0, 1.4), r = env(p, 1.0, 1.15, 1.9); P.pitch += -0.2 * c + 0.4 * s - 0.4 * r; P.yaw += o.mirror * (-0.5 * c + 0.4 * s); P.glow += 1.8 * s; P.flash += 1.4 * env(p, 0.97, 1.0, 1.25); },
      keys: [[0, 25, 58, 0.25, 0, 0], [0.75, 100, 75, -0.2, 0.2, 0.5], [1, -5, 30, 1.0, -0.3, 0.3], [1.3, 40, 75, 0.2, 0, 0.5], [2, 25, 58, 0.25, 0, 0]] },

    // ----- cast: the gesture before a spell -----
    gesture: { wind: 0.5, rec: 0.45, w: null, range: 0, swing: null, kind: null, cast: true,
      path(p, T) { T.y = 0.9 * env(p, 0, 0.7, 1.9); T.back = 0.4 * env(p, 0, 0.6, 1.6); },
      body(p, P) { const r = env(p, 0, 0.7, 1.05), push = env(p, 0.92, 1.0, 1.6); P.pitch += -0.4 * r + 0.5 * push; P.sq += 0.1 * r; P.glow += 2.2 * r + 1.4 * push; P.flash += 1.5 * env(p, 0.94, 1.0, 1.3); } },

    // ----- a slip -----
    stumble: { wind: 0.1, rec: 0.4, w: undefined, range: 0, kind: null,
      path(p, T, o) { T.a = 0.12 * env(p, 0, 0.8, 1.8); T.l = o.mirror * 0.4 * env(p, 0.3, 1.0, 2); T.y = -0.35 * env(p, 0.2, 1.0, 1.9); },
      body(p, P, o) { const k = env(p, 0, 0.8, 1.9); P.pitch += 0.5 * k; P.roll += o.mirror * 0.5 * k + 0.12 * Math.sin(p * 40) * k; P.glow -= 1.2 * k * (Math.sin(p * 60) > 0 ? 1 : 0.3); } },
  };

  // reactions: back is knockback (units along the line), the rest as in moves; len in seconds
  const HURTS = {
    flinch: { len: 0.3, path(u, T, k) { T.back = 0.35 * k * env(u, 0, 0.15, 1); }, body(u, P, o) { const k = env(u, 0, 0.12, 1); P.pitch -= 0.3 * k; P.roll += 0.2 * o.mirror * k; P.flash += 0.6 * env(u, 0, 0.05, 0.5); } },
    stagger: { len: 0.55, path(u, T, k) { T.back = 1.0 * k * env(u, 0, 0.2, 1); T.l = 0.4 * k * env(u, 0, 0.3, 1); }, body(u, P, o) { const k = env(u, 0, 0.15, 1); P.pitch -= 0.55 * k; P.roll += 0.45 * o.mirror * k; P.yaw += 0.6 * o.mirror * k; P.glow -= 0.6 * k; P.flash += 0.7 * env(u, 0, 0.05, 0.4); } },
    knockback: { len: 0.8, path(u, T, k) { T.back = 2.4 * k * out(ramp(u, 0, 0.5)) * (1 - 0.3 * sm(ramp(u, 0.6, 1))); T.y = 0.5 * k * Math.sin(Math.PI * ramp(u, 0, 0.55)); }, body(u, P, o) { P.pitch -= TAU * 0.25 * env(u, 0, 0.3, 1) + 0.3; P.roll += 0.5 * o.mirror * env(u, 0, 0.2, 1); P.glow -= env(u, 0, 0.1, 1); P.flash += env(u, 0, 0.04, 0.3); P.pitch += 0.3 * sm(ramp(u, 0.9, 1)); } },
    launch: { len: 1.0, path(u, T, k) { T.y = 2.0 * k * Math.sin(Math.PI * ramp(u, 0, 0.75)); T.back = 1.8 * k * out(ramp(u, 0, 0.7)); }, body(u, P) { P.pitch -= TAU * sm(ramp(u, 0, 0.7)); P.glow -= env(u, 0, 0.1, 1); P.flash += env(u, 0, 0.04, 0.3); P.sq -= 0.15 * env(u, 0.72, 0.78, 0.95); } },
    guardhit: { len: 0.4, path(u, T, k) { T.back = 0.6 * k * env(u, 0, 0.15, 1); }, body(u, P) { const k = env(u, 0, 0.1, 1); P.pitch -= 0.2 * k; P.shield += k; P.flash += 0.5 * env(u, 0, 0.04, 0.3); } },
  };

  const CHANNELS = ['side', 'up', 'fwd', 'pitch', 'roll', 'yaw', 'spin', 'sq', 'glow', 'flash', 'shield'];

  function create(THREE, scene, o = {}) {
    const V = THREE.Vector3;
    const FX = C.MovesFx.create(THREE, scene, { camera: o.camera, colors: o.colors, quality: o.quality, floor: (o.arena && o.arena.floor) || 0, pixelHeight: o.pixelHeight });
    const AR = { r: 10, floor: 0, ...(o.arena || {}) };
    const SEP = o.sep || [3.4, 9];
    const anchor = o.anchor == null ? -1 : o.anchor;
    const cols = (o.colors || ['#8cff58', '#f29d30']).map(c => new THREE.Color(c));
    const sfx = (name, k = 1, side = -1) => { if (o.sfx) try { o.sfx(name, k, side < 0 ? 0 : side ? 0.35 : -0.35, side); } catch (e) {} };
    const tmp = new V(), tmp2 = new V(), tmp3 = new V(), UP = new V(0, 1, 0);
    let t = 0;

    // ---------- the stage: the pair's middle, the line between them (theta) and the gap ----------
    const ST = { mid: new V(), midT: new V(), th: 0, om: 0, omT: 0.08, sep: SEP[1] * 0.75, sepK: 0.6, cross: null, axis: new V(1, 0, 0), perp: new V(0, 0, 1), lift: 0 };
    const F = (o.fighters || []).map((A, i) => ({
      A, i, base: new V(), pos: new V(), vel: new V(), off: new V(), offT: new V(), yaw: i ? -Math.PI / 2 : Math.PI / 2,
      act: null, hurt: null, P: {}, B: { az: REST[1], el: REST[2], f: REST[3], r: REST[4], u: REST[5] }, bdir: new V(0, 1, 0), grip: new V(), weapon: null, idleW: 0,
      trail: null, swingOn: false, frozen: null,
    }));
    F.forEach((f, i) => { CHANNELS.forEach(k => { f.P[k] = 0; }); f.A.root.position.set(i ? 4 : -4, AR.floor, 0); });
    if (anchor >= 0) { const a = F[anchor].A.root.position; ST.mid.copy(a); }

    function chestOf(i, out) { const A = F[i].A; if (A.chest) return A.chest(out); return out.copy(A.root.position).add(tmp3.set(0, (A.height || 2.6) * 0.55, 0)); }
    const rad = i => F[i].A.radius || 1.3;

    // ---------- moves ----------
    // p from the time since the start: the wind-up stretched or squeezed to land at contact
    function phase(a) {
      const e = t - a.t0;
      if (e < a.wind) return a.wind > 0 ? e / a.wind : 1;
      return 1 + (e - a.wind) / a.M.rec;
    }
    function play(side, name, opt = {}) {
      const M = MOVES[name], f = F[side];
      if (!M || !f) return null;
      let at = opt.at == null ? M.wind : Math.max(0.06, opt.at);
      // a move with more time than it needs waits, then plays at its own pace; less time squeezes the wind-up
      const wind = Math.min(at, M.wind * 1.25), t0 = t + at - wind;
      const a = { name, M, t0, wind, contactAt: t + at, mirror: opt.mirror || (M.w ? 1 : (f.mirror = -(f.mirror || 1))), power: opt.power == null ? 0.5 : opt.power,
        onContact: opt.onContact || null, onFire: opt.onFire || null, hitN: 0, fired: 0, done: false, weapon: opt.weapon !== undefined ? opt.weapon : M.w, sounded: {} };
      // a strike cut short by the next one still lands on time (its sparks and its onContact), without its body
      const old = f.act;
      if (old && !old.done && f.frozen == null && old.hitN < (old.M.hits || [1]).length && old.contactAt > t) pend.push({ side, a: old });
      // the blade glides from wherever the last move left it
      f.act = a;
      if (a.weapon) { if (FX.summon(side, a.weapon)) sfx('summon', 0.7, side); f.weapon = a.weapon; f.idleW = 0; }
      else if (a.weapon === null && f.weapon) { FX.dismiss(side, f.weapon); sfx('dissolve', 0.5, side); f.weapon = null; }
      if (M.cast) FX.sigil(side, chestOf(side, tmp), ST.axis.clone().multiplyScalar(side ? -1 : 1), f.A.root.position, cols[side], a.wind + 0.35);
      return { contactAt: a.contactAt };
    }
    const pend = [];
    function hurt(side, name, opt = {}) {
      const H = HURTS[name], f = F[side];
      if (!H || !f) return;
      f.hurt = { name, H, t0: t, k: opt.power == null ? 1 : opt.power, mirror: opt.mirror || (f.hmirror = -(f.hmirror || 1)) };
    }

    // the blade's pose from a move's keys at p (or the rest pose)
    function keyPose(keys, p, B) {
      let k0 = keys[0], k1 = keys[keys.length - 1];
      for (let j = 0; j < keys.length - 1; j++) if (p >= keys[j][0] && p <= keys[j + 1][0]) { k0 = keys[j]; k1 = keys[j + 1]; break; }
      const span = k1[0] - k0[0], u0 = span > 0 ? clamp((p - k0[0]) / span, 0, 1) : 1;
      const u = k1[0] === 1 ? inn(u0) : k0[0] === 1 ? out(u0) : sm(u0);
      B.az = k0[1] + (k1[1] - k0[1]) * u; B.el = k0[2] + (k1[2] - k0[2]) * u; B.f = k0[3] + (k1[3] - k0[3]) * u; B.r = k0[4] + (k1[4] - k0[4]) * u; B.u = k0[5] + (k1[5] - k0[5]) * u;
    }

    // ---------- per frame ----------
    const T = { a: 0, l: 0, y: 0, back: 0 };
    const fw = [new V(), new V()], rt = [new V(), new V()];
    function update(dt) {
      t += dt;
      // the stage: circle, cross, breathe
      ST.om += (ST.omT - ST.om) * Math.min(1, dt * 1.5);
      ST.omT += (0.08 * Math.sign(ST.omT || 1) - ST.omT) * Math.min(1, dt * 0.35);   // a strafe decays back to a slow drift
      ST.th += ST.om * dt;
      if (ST.cross) {
        const c = ST.cross, u = clamp((t - c.t0) / c.len, 0, 1);
        ST.th = c.th0 + c.d * sm(u);
        if (u >= 1) ST.cross = null;
      }
      const busy = F.some(f => f.act && !f.act.done);
      const sepT = SEP[0] + (SEP[1] - SEP[0]) * ST.sepK;
      ST.sep += (sepT - ST.sep) * Math.min(1, dt * (busy ? 0.6 : 1.2));
      ST.mid.lerp(ST.midT, Math.min(1, dt * 0.5));
      // keep the pair on the floor
      const lim = Math.max(0, AR.r - ST.sep / 2 - 1.2);
      tmp.copy(ST.mid).setY(0); if (tmp.length() > lim) { tmp.setLength(lim); ST.mid.x = tmp.x; ST.mid.z = tmp.z; }
      ST.axis.set(Math.cos(ST.th), 0, Math.sin(ST.th)); ST.perp.set(-Math.sin(ST.th), 0, Math.cos(ST.th));
      for (let i = 0; i < F.length; i++) F[i].base.copy(ST.mid).addScaledVector(ST.axis, (i ? 0.5 : -0.5) * ST.sep).setY(AR.floor);
      if (anchor >= 0) { tmp.subVectors(F[anchor].A.root.position, F[anchor].base).setY(0); F.forEach(f => f.base.add(tmp)); }

      for (let i = 0; i < F.length; i++) {
        const f = F[i], g = F[1 - i];
        CHANNELS.forEach(k => { f.P[k] = 0; });
        T.a = T.l = T.y = T.back = 0;
        // the move
        const a = f.act;
        let p = 2;
        if (a && !a.done) {
          p = f.frozen != null ? f.frozen : t < a.t0 ? 0 : phase(a);
          if (p >= 2 && f.frozen == null) { a.done = true; f.act = null; }
          else {
            const o2 = { mirror: a.mirror, power: a.power };
            if (a.M.path) a.M.path(p, T, o2);
            if (a.M.body) a.M.body(p, f.P, o2);
            if (f.frozen == null) cues(i, a, p);
          }
        }
        // the reaction, on top
        const h = f.hurt;
        let Ta = T.a, Tl = T.l, Ty = T.y, Tb = T.back;
        if (h) {
          const u = (t - h.t0) / h.H.len;
          if (u >= 1) f.hurt = null;
          else { T.a = T.l = T.y = T.back = 0; h.H.path(u, T, h.k); h.H.body(u, f.P, { mirror: h.mirror }); Tl += T.l; Ty += T.y; Tb += T.back; }
        }
        // to the world: toward the other along the line, sideways, up
        const to = tmp.subVectors(g.base, f.base).setY(0); const d0 = to.length(); to.divideScalar(d0 || 1);
        const range = a && !a.done ? (a.M.range > 0 ? a.M.range : 0) : 0;
        const reach = a && !a.done && a.M.range > 0 ? Math.max(0, d0 - (a.M.through ? rad(0) + rad(1) + 0.1 : range)) * Ta : 0;
        const side = tmp2.crossVectors(to, UP);   // its right
        f.offT.copy(to).multiplyScalar(reach - Tb).addScaledVector(side, Tl);
        f.offT.y = Ty;
        if (anchor === i) f.offT.set(0, Ty * 0.3, 0);
        // offsets follow quickly but never teleport (a new move picks up from where the last left the body)
        f.off.lerp(f.offT, Math.min(1, dt * (f.frozen != null ? 999 : 28)));
      }
      for (let k = 0; k < pend.length; k++) { const x = pend[k]; if (t >= x.a.contactAt) { pend.splice(k--, 1); x.a.hitN = 99; contact(x.side, x.a, true); } }
      // positions, spacing and the floor's edge
      for (let i = 0; i < F.length; i++) F[i].pos.copy(F[i].base).add(F[i].off);
      if (F.length === 2) {
        const p0 = F[0].pos, p1 = F[1].pos, minD = rad(0) + rad(1) + 0.35;
        tmp.subVectors(p1, p0).setY(0); const d = tmp.length();
        if (d < minD) {
          // the one that is striking holds its ground; the other gives way (a tackle shoves it)
          const s0 = anchor === 0 ? 0 : anchor === 1 ? 1 : F[0].act && F[0].act.M.range > 0 && !F[1].act ? 0.15 : F[1].act && F[1].act.M.range > 0 && !F[0].act ? 0.85 : 0.5;
          tmp.multiplyScalar((minD - d) / Math.max(1e-3, d));
          if (d < 1e-3) tmp.copy(ST.axis).multiplyScalar(minD);
          p0.addScaledVector(tmp, -s0); p1.addScaledVector(tmp, 1 - s0);
        }
      }
      for (let i = 0; i < F.length; i++) {
        const f = F[i], p = f.pos;
        tmp.copy(p).setY(0); const r = AR.r - rad(i);
        if (tmp.length() > r) { tmp.setLength(r); p.x = tmp.x; p.z = tmp.z; }
        if (p.y < AR.floor - 0.6) p.y = AR.floor - 0.6;
        f.vel.subVectors(p, f.A.root.position).divideScalar(Math.max(1e-3, dt));
        f.A.root.position.copy(p);
        // face the other
        const g = F[1 - i] || f;
        const yaw = Math.atan2(g.pos.x - p.x, g.pos.z - p.z);
        let dy = yaw - f.yaw; while (dy > Math.PI) dy -= TAU; while (dy < -Math.PI) dy += TAU;
        f.yaw += dy * Math.min(1, dt * (f.frozen != null ? 999 : 14));
        f.A.root.rotation.y = f.yaw;
        fw[i].set(Math.sin(f.yaw), 0, Math.cos(f.yaw)); rt[i].crossVectors(fw[i], UP);
        if (f.A.pose) f.A.pose(f.P);
      }
      ST.lift = Math.max(...F.map(f => f.off.y));
      // a streak behind a fighter moving fast (a dash, a tackle, a roll, the pair crossing over)
      for (let i = 0; i < F.length; i++) {
        const f = F[i], fast = f.vel.lengthSq() > 16 && f.frozen == null;
        // and a skid of light on the floor under it, so a circle or a dash leaves its path
        if (fast && !f.streak) { const ff = f; f.streak = FX.ribbon(cols[i], A2 => { chestOf(ff.i, A2).addScaledVector(ff.vel, -0.07); return true; }, { flat: true, w: 0.9, life: 0.2, k: 0.4 });
          f.skid = FX.ribbon(cols[i], A2 => { A2.copy(ff.A.root.position); A2.y = AR.floor + 0.06; return true; }, { flat: true, w: 0.45, life: 0.55, k: 0.7 }); f.slowFor = 0; }
        else if (f.streak && !fast) { f.slowFor = (f.slowFor || 0) + dt; if (f.slowFor > 0.06) { f.streak.feed = null; f.streak = null; if (f.skid) { f.skid.feed = null; f.skid = null; } } }
        else if (fast) f.slowFor = 0;
      }
      // the weapons ride on each fighter
      for (let i = 0; i < F.length; i++) weapon(i, dt);
      FX.update(dt);
    }

    // a move's moments: sounds, the shot leaving, the contact (and a string's extra hits)
    function cues(i, a, p) {
      const M = a.M, f = F[i], g = F[1 - i];
      if (M.swing && p >= M.swing[0] && !a.sounded.swing) { a.sounded.swing = 1; sfx(M.w === 'hammer' ? 'swingHeavy' : M.w === 'spear' ? 'thrust' : M.w === 'blades' ? 'flurry' : 'swing', 0.5 + a.power * 0.5, i); }
      if (!M.swing && !M.shot && !M.cast && p > 0.05 && !a.sounded.go) { a.sounded.go = 1; const n = { tackle: 'charge', dash: 'dash', sidestep: 'dodge', roll: 'roll', backstep: 'dodge', duck: 'dodge', hop: 'hop', stumble: 'stumble', guard: 'brace' }[a.name]; if (n) sfx(n, 0.6, i); }
      if (M.cast && p > 0.02 && !a.sounded.go) { a.sounded.go = 1; sfx('gesture', 0.8, i); }
      if (M.cast) {
        // the rune circle faces its target, turned partway to the camera so it never shows edge-on
        const face = tmp2.copy(fw[i]); if (o.camera) face.add(tmp3.subVectors(o.camera.position, f.A.root.position).setY(0).normalize().multiplyScalar(1.1)).normalize();
        const at3 = tmp.copy(chestOf(i, tmp3)).addScaledVector(fw[i], 1.3); at3.y += 0.2;
        FX.moveSigil(i, at3, face, f.A.root.position);
      }
      // shots: they leave at `fire` and land on the target exactly at contact
      if (M.shot && p >= M.fire && a.fired < (M.n || 1)) {
        const n = M.n || 1, k = a.fired++;
        const land = a.contactAt + (n > 1 ? (k - (n - 1)) * 0.05 : 0), dur = Math.max(0.06, land - t);
        const from = tmp.copy(chestOf(i, tmp3)).addScaledVector(fw[i], (f.A.radius || 1.3) * 0.9);
        if (n > 1) from.addScaledVector(rt[i], (k - (n - 1) / 2) * 0.5).y += (k % 2) * 0.35;
        // a target that is rolling or stepping out of the way is shot where it was, so the dodge reads
        const ga = g.act && !g.act.done ? g.act.name : '', evading = ['sidestep', 'roll', 'backstep', 'duck', 'hop'].includes(ga);
        const fixed = evading ? chestOf(1 - i, new V()) : null;
        const aim = fixed ? fixed : out2 => chestOf(1 - i, out2).add(tmp2.set((k - 1.5) * 0.12, (k % 2) * 0.2, 0));
        const bend = M.shot === 'disc' ? tmp2.copy(rt[i]).multiplyScalar(a.mirror * 2.4).setY(0.4) : M.shot === 'lance' ? tmp2.set(0, 0.2, 0) : tmp2.copy(rt[i]).multiplyScalar((k - (n - 1) / 2) * 1.2).setY(0.9 + (k % 2) * 0.5);
        FX.shot(M.shot, from, aim, dur, cols[i], { bend: bend.clone(), size: M.shot === 'bolt' ? (n > 1 ? 1.0 : 1.4) : M.shot === 'disc' ? 1.5 : 1.15 });
        FX.dot(from, cols[i].clone().lerp(new THREE.Color('#ffffff'), 0.4), 1.4, 0.12, 1);
        sfx(M.shot === 'disc' ? 'disc' : M.shot === 'lance' ? 'lance' : 'bolt', n > 1 ? 0.5 : 0.8, i);
        if (a.onFire) a.onFire(k);
      }
      // the contact, and a flurry's extra hits
      const hits = M.hits || [1];
      while (a.hitN < hits.length && p >= hits[a.hitN]) {
        const last = a.hitN === hits.length - 1; a.hitN++;
        contact(i, a, last);
      }
    }
    function contact(i, a, last) {
      const M = a.M, f = F[i], g = F[1 - i];
      if (!M.kind && !M.cast) { if (last && a.onContact) a.onContact(null); return; }
      const at = chestOf(1 - i, new V());
      const dir = new V().subVectors(at, chestOf(i, tmp)).normalize();
      if (M.cast) { FX.dot(chestOf(i, tmp).addScaledVector(fw[i], 1.3), cols[i], 3, 0.25, 1); FX.ring(tmp, fw[i], cols[i], 2.5, 0.3); sfx('release', 0.8, i); }
      else {
        const hitAt = M.kind === 'clash' ? new V().addVectors(at, chestOf(i, tmp)).multiplyScalar(0.5) : at.clone().addScaledVector(dir, -(g.A.radius || 1.3) * 0.6);
        FX.impact(hitAt, cols[i], (M.heavy ? 1.4 : 0.8) + a.power * 0.6, dir, M.kind, M.kind === 'clash' ? cols[1 - i] : null);
        if (!M.shot) sfx(M.kind === 'clash' ? 'clang' : M.kind === 'blunt' ? (M.w === 'hammer' ? 'slam' : 'tackle') : M.kind === 'pierce' ? 'stab' : 'cut', 0.6 + a.power * 0.4, i);
        else sfx('shotHit', 0.6 + a.power * 0.4, i);
        if ((M.w === 'hammer' || a.name === 'tackle') && a.power > 0.75) FX.ring(tmp.copy(g.pos).setY(AR.floor + 0.05), UP, cols[i], 2.2, 0.35);
        const info = { from: i, move: a.name, power: a.power, at: hitAt, dir, kind: M.kind, last };
        if (o.contact) o.contact(1 - i, info);
        if (last && a.onContact) a.onContact(info);
        return;
      }
      if (last && a.onContact) a.onContact({ from: i, move: a.name, power: a.power, at, dir, kind: 'cast', last });
    }

    // the weapon: held at the fighter's right, posed by the move's keys, a trail while it swings
    const _q = new THREE.Quaternion(), _b = new V(), _g = new V();
    function weapon(i, dt) {
      const f = F[i], a = f.act && !f.act.done ? f.act : null, kind = f.weapon;
      if (!kind) { if (f.trail) { f.trail.feed = null; f.trail = null; } return; }
      // put it away after a while unused
      if (!a) { f.idleW += dt; if (f.idleW > 1.6) { FX.dismiss(i, kind); sfx('dissolve', 0.35, i); f.weapon = null; return; } }
      const p = a ? (f.frozen != null ? f.frozen : t < a.t0 ? 0 : phase(a)) : 2;
      const keys = a && a.M.keys ? a.M.keys : null;
      const B = f.B, tgt = { az: REST[1], el: REST[2], f: REST[3], r: REST[4], u: REST[5] };
      if (keys) keyPose(keys, p, tgt);
      const k = keys ? 1 : Math.min(1, dt * 10);
      for (const c of ['az', 'el', 'f', 'r', 'u']) B[c] += (tgt[c] - B[c]) * (f.frozen != null ? 1 : k);
      const twin = FX.WEAPONS[kind].twin;
      const yaw = f.yaw + f.P.yaw;
      const F0 = tmp.set(Math.sin(yaw), 0, Math.cos(yaw)), R0 = tmp2.crossVectors(F0, UP);
      const R = rad(i);
      for (let j = 0; j < (twin ? 2 : 1); j++) {
        const s = j ? -1 : 1;   // the blade stays in the right hand; twin blades mirror into the left
        const az = B.az * D2R * s, el = B.el * D2R;
        f.bdir.copy(F0).multiplyScalar(Math.cos(az) * Math.cos(el)).addScaledVector(R0, Math.sin(az) * Math.cos(el)).addScaledVector(UP, Math.sin(el)).normalize();
        chestOf(i, _g).addScaledVector(R0, s * (R * 0.85 + B.r)).addScaledVector(F0, B.f + 0.1).addScaledVector(UP, B.u - 0.15);
        if (j === 0) f.grip.copy(_g);
        FX.placeWeapon(i, kind, j, _g, f.bdir, s * 0.3);
      }
      // the trail: a sheet from the blade's middle to its tip while the move's swing window is open
      const sw = a && a.M.swing && p >= a.M.swing[0] && p <= a.M.swing[1];
      if (sw && !f.trail) {
        const w = FX.sets[i][kind];
        f.trail = FX.ribbon(cols[i], (A, B2) => { A.copy(w.base[0]); B2.copy(w.tip[0]); return true; }, { life: 0.15, k: 1.2 });
        if (twin) f.trail2 = FX.ribbon(cols[i], (A, B2) => { A.copy(w.base[1]); B2.copy(w.tip[1]); return true; }, { life: 0.15, k: 1.0 });
      } else if (!sw && f.trail) { f.trail.feed = null; f.trail = null; if (f.trail2) { f.trail2.feed = null; f.trail2 = null; } }
    }

    const _mid = new V();
    // ---------- the stage's controls ----------
    function cross(len = 0.9) { if (ST.cross) return; ST.cross = { t0: t, len, th0: ST.th, d: Math.PI * (ST.om >= 0 ? 1 : -1) }; sfx('whirl', 0.6); }
    function orbit(rate) { ST.omT = rate; }
    function range(k) { ST.sepK = clamp(k, 0, 1); }
    function wander(x, z) { ST.midT.set(x, 0, z); }

    // ---------- stills ----------
    // freeze side at phase p of a move (0..2); freezeAll(false) lets them go
    function pose(side, name, p, opt = {}) {
      const f = F[side];
      if (name) { play(side, name, { at: (MOVES[name] || {}).wind, mirror: opt.mirror || 1, weapon: opt.weapon }); FX.sets[side][f.weapon] && (FX.sets[side][f.weapon].state = f.weapon ? 'on' : 'off'); if (f.weapon) FX.sets[side][f.weapon].mats.forEach(m2 => { m2.userData.u.uCut.value = 9; m2.userData.u.uDir.value = 1; }); }
      f.frozen = p;
    }
    function hurtPose(side, name, u, k = 1, mirror = 1) { const H = HURTS[name]; F[side].hurt = { name, H, t0: t - u * H.len, k, mirror }; }
    function release() { F.forEach(f => { f.frozen = null; if (f.act) f.act.done = true; f.act = null; }); }

    function clear() { pend.length = 0; F.forEach(f => { f.streak = null; f.skid = null; f.act = null; f.hurt = null; f.frozen = null; f.weapon = null; f.trail = null; f.off.set(0, 0, 0); f.offT.set(0, 0, 0); }); FX.clear(); ST.cross = null; ST.om = ST.omT = 0.08; }

    return {
      play, hurt, update, cross,
      stop: (side, keepHurt) => { const f = F[side]; if (f.act) f.act.done = true; f.act = null; if (!keepHurt) f.hurt = null; }, orbit, range, wander, pose, hurtPose, release, clear,
      summon: (side, w) => { if (FX.summon(side, w)) sfx('summon', 0.7, side); F[side].weapon = w; F[side].idleW = 0; },
      dismiss: side => { const f = F[side]; if (f.weapon) { FX.dismiss(side, f.weapon); f.weapon = null; } },
      frame: () => ({ mid: _mid.addVectors(F[0].pos, F[1].pos).multiplyScalar(0.5), axis: ST.axis, perp: ST.perp, sep: F[0].pos.distanceTo(F[1].pos), theta: ST.th, lift: ST.lift }),
      pos: (i, out) => out.copy(F[i].pos), chest: chestOf, grip: (i, out) => out.copy(F[i].grip),
      busy: i => !!(F[i].act && !F[i].act.done),
      phaseOf: i => { const a = F[i].act; return a && !a.done ? (t < a.t0 ? 0 : phase(a)) : -1; }, moveOf: i => (F[i].act && !F[i].act.done ? F[i].act.name : ''),
      stage: ST, fighters: F, fx: FX, MOVES, HURTS, time: () => t,
      setTheta(th) { ST.th = th; ST.axis.set(Math.cos(th), 0, Math.sin(th)); },
      dispose() { FX.dispose(); },
    };
  }
  C.Moves = { create, MOVES, HURTS, CHANNELS };
})();
