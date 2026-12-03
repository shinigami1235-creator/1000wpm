// RaidHelp (Gid, 3 Dec 2026): the other operators' bots taking part in a raid fight, for the Superboss arena
// (sb-bots.js) and the Boss Rush arena (rush/scene.js) in an Outbreak. Gid: "the participation raid features where there
// are helpers joining in. Though we keep main attack and finishers as the player animation. There can be group attacks
// as well though or faceoffs, and teamup animation." Purely visual: the helpers' damage still comes from the Outbreak
// layer (f.team()) and no rule here changes. Your bot stays the star: its shots, its blocks and every finisher are its
// own, and the helpers hold posts beside and behind it.
//
// What the helpers do:
//   swipe     the boss turns on one of them now and then (TUNE: who, how often, from which part): a red ring under it
//             and the boss's look, then a shot; it rolls out of the way or takes it, is knocked back with sparks,
//             tumbles and flies back to its post
//   brace     the face-off: a big wind-up (1.5 s or more) at your bot pulls the squad into a line beside yours, facing
//             the boss, which looks along the line before it strikes; each helper ties a strand of light to your bot
//             (one strand per helper, so a bigger squad shows) and raises its shield. A block flashes every shield;
//             a hit knocks the line about
//   volley    the group attack: the helpers fly into a wedge behind your bot, charge, and fire as your next shot leaves,
//             with the same flight time, so every shot lands together; one squad ring where they land
//   relay     a team-up: two helpers fly in either side of your bot and pour beams into it, then your next shot goes
//             out as one combined beam
//   launch    a team-up: on a blocked big attack a helper dives under your bot and throws it up; the counter and the
//             squad's volley go in from up there
// Group moves wait 9 s after each other and never start in the last 2.5 s before an attack at you lands; swipes wait
// for both. Nothing here runs in the finish phrase or the finisher.
//
//   const H = RaidHelp.create(THREE, scene, {
//     scale                     the arena's size against the Superboss's (1; Boss Rush 0.5)
//     boss,                     'hydra' | 'compiler' | 'leviathan' | a titan id (TUNE.titan)
//     focus(out)                the boss's middle, where the squad faces
//     target(out, i)            a point on the boss for helper i's shot
//     from(kind, owner, out)    where a boss strike at a helper leaves (model.attacker)
//     artBase(out)              your bot's group position (feet, at its flying height)
//     art(out)                  your bot's body, artMuzzle(out) where its shots leave
//     shot(tier, from, to(out), onLand, { color, dur })   a plain shot (Combat.FX)
//     burst(at, n, colour, o)   sparks; glance(at, secs) the boss looks there (optional); sfx(name) (optional)
//     launch(k)                 throw your bot up (k 0..1); flare() your bot flares; cam(name, x, len) a cutaway (optional)
//     phase()                   the boss's phase (1..3)
//   })
//   H.add(key, f, colour)  H.drop(key)  H.has(key)    a helper's BotFighter (H moves it while it's in)
//   H.update(t, dt, { fight, threatIn, n })            n: operators in the fight (more operators, more swipes)
//   H.event(name, data)    windup { kind, ms }, block, blockFail, cancel, hit { src, tier }, tier { tier }, opening, stagger,
//                          finish, win, lose, go
//   H.force(move, x)       tests: 'swipe' | 'brace' | 'volley' | 'relay' | 'launch'; x { i, dodge } for a swipe
//   H.line(key)            the quick-chat line a helper is saying now ('' for none), for the scene to show over its bot;
//                          H.say(key, kind) makes one say a line now (tests)
//   H.keepClear(camera, rects, w, h, dt)   after the camera moves: helpers off the HUD's rects (host pixels)
//   H.info()  H.clear()  H.dispose()
window.RaidHelp = (() => {
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const rnd = (a, b) => a + Math.random() * (b - a);
  const sm = u => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
  const RED = '#ff4d5e';
  // how each boss treats the helpers. every: seconds between its swipes with one helper in (more helpers and more
  // operators bring them closer, never under 3.2 s); from/alt: [kind, owner] of the part it strikes with (alt from phase
  // 2, a third of the time); pick: who it goes for; dodge: the share a helper rolls out of
  const TUNE = {
    // Fork snaps at whoever is nearest its side; from phase 2 Root sometimes breathes a short beam at one
    hydra: { every: [6.5, 10], from: ['bite', 'fork'], alt: ['breath', 'root'], altBeam: true, pick: 'near', dodge: 0.45 },
    // the eye fires an error bolt at the helper that hit it last; in phase 3 two at once. The code lies over its screen,
    // so the helpers keep to the lane left of the tower and over your bot's lane (world: x, z, up), and the group moves
    // stack them above your bot instead of beside it (lane)
    compiler: { every: [7, 11], from: ['bolt', 'eye'], pick: 'last', dodge: 0.4, twin: 3, lane: true,
      world: [[-9.5, 15.5, 1.8], [-12.5, 12.5, 3.6], [12.5, 12, 8.6], [-6.5, 17, 5.2]] },
    // the head spits a packet at the helper furthest out; from phase 2 the tail slaps one
    leviathan: { every: [6, 9.5], from: ['bite', 'head'], alt: ['sweep', 'tail'], pick: 'far', dodge: 0.5 },
    // a Boss Rush titan: a bolt from its core at any of them
    titan: { every: [7.5, 12], from: ['slam', 'core'], pick: 'any', dodge: 0.4 },
  };
  const tune = id => TUNE[id] || TUNE.titan;
  // the swipe gap now: seconds, from the tune, the helpers on screen (h), the operators in the fight (n) and the phase
  function gap(id, h, n, phase) {
    const T = tune(id);
    const k = (0.7 + 0.3 * clamp(h, 1, 4)) * (1 + 0.04 * clamp(n - 1 - h, 0, 6)) * (1 + 0.1 * clamp((phase || 1) - 1, 0, 2));
    return Math.max(3.2, rnd(T.every[0], T.every[1]) / k);
  }
  const GROUP_GAP = 9, BIG = 1500;
  // quick chat (Gid, 4 Dec 2026): a short line over a helper's bot at a moment, plain gamer chat. Each helper takes the
  // lines from its own place in each list and types in its own way (see style), so two helpers rarely say the same thing.
  // A line shows for SAY_LEN s, and a helper says at most one every SAY_GAP s
  const SAY_LEN = 1.5, SAY_GAP = 4.5;
  const LINES = {
    shield: ['Shield up', 'Shields up', 'Bracing', 'Got you', 'Holding', 'Block it'],
    block: ['Blocked', 'Nice block', 'Saved', 'Clean block'],
    ouch: ['Ow', 'Ouch', 'Took one', 'Oof', "I'm hit", 'That hurt'],
    dodge: ['Missed me', 'Too slow', 'Nope', 'Close one'],
    nice: ['Nice', 'Big hit', 'Huge', 'Clean', 'Nice one', 'Lets go'],
    go: ['Go!', 'Send it', 'Light it up', 'Go go', 'Do it'],
    low: ['Finish it', "It's low", 'Almost there', 'One more push', 'Burn it down'],
    back: ['Back up', "I'm good", 'Back in', 'Still here'],
  };
  // how a helper types: as written, all lowercase with no punctuation, or with a ! on the end
  function styled(line, st) {
    if (st === 1) return line.toLowerCase().replace(/[!.']/g, '');
    if (st === 2 && !/[!?]$/.test(line)) return line + '!';
    return line;
  }
  const hashOf = k => { let h = 0; for (const c of String(k)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };
  // slots in your bot's frame: across (+ is its right), back (- is toward the boss), up. Helpers sit level with your bot
  // or ahead of it and higher, never between it and the camera, so they read smaller than it and it stays the star.
  // The squad fills them from the middle out
  const POSTS = [[4.4, -3.2, 2.0], [-3.8, -3.8, 3.0], [8.0, -5.6, 3.2], [1.6, -7.5, 4.6]];
  const LINE = [[3.9, -0.8, 0.7], [-3.9, -0.8, 1.0], [7.6, -1.8, 1.4], [-7.4, -1.8, 1.8]];
  const WEDGE = [[3.0, -1.4, 1.8], [-3.0, -1.4, 2.2], [5.8, -2.8, 2.8], [-5.6, -2.8, 3.2]];
  const RELAY = [[3.0, -0.6, 0.9], [-3.0, -0.6, 1.2]];

  function create(THREE, scene, o) {
    const V = THREE.Vector3, C = (h, k = 1) => new THREE.Color(h).multiplyScalar(k);
    // the arena's size against the Superboss's: slots, pushes, rings and strands scale with it (Boss Rush is about half)
    const SC = o.scale || 1, UP = o.up || 1;   // up: how much of a slot's height to use (Boss Rush's stage is a low band)
    const v1 = new V(), v2 = new V(), v3 = new V(), A = new V(), F = new V(), fw = new V(), rt = new V();
    const members = [];   // { key, f, col, p, v, st, at, until, knockAt, slot, aggro, glow }
    let t = 0, n = 1, nextSwipe = 4, groupAt = 3, move = null, lastHitBy = null, swipes = 0, moves = { brace: 0, volley: 0, relay: 0, launch: 0 };
    let live = false, threatIn = Infinity, done = false;
    // timers on the scene's clock, so a held fight or a hitstop holds them too
    const timers = [];
    const after = (secs, fn) => timers.push({ at: t + secs, fn });
    const bossOf = () => (typeof o.boss === 'function' ? o.boss() : o.boss) || 'titan';
    const T = () => tune(bossOf());

    // ---------- a small pool of strands and rings of its own (the kit's are the boss's) ----------
    const keep = [];
    const tGeo = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5); keep.push(tGeo);
    const strands = Array.from({ length: 6 }, () => {
      const m = new THREE.Mesh(tGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      m.visible = false; m.frustumCulled = false; m.renderOrder = 5; scene.add(m); keep.push(m.material);
      return { m, from: null, to: null, t0: 0, len: 1, w: 0.06, k: 1 };
    });
    // from(out), to(out): ends that follow the bots; w its width; len seconds
    function strand(from, to, col, w, len, k = 0.85) {
      const s = strands.find(x => !x.m.visible) || strands.reduce((a, b) => (a.t0 < b.t0 ? a : b));
      s.m.visible = true; s.from = from; s.to = to; s.t0 = t; s.len = len; s.w = w * SC; s.k = k;
      s.m.material.color.copy(C(col, 1.8));
      return s;
    }
    function strandFrame() {
      for (const s of strands) {
        if (!s.m.visible) continue;
        const u = (t - s.t0) / s.len;
        if (u >= 1) { s.m.visible = false; continue; }
        s.from(v1); s.to(v2);
        // grows out in the first fifth, holds, fades in the last fifth; a slow swell, never a flicker
        const grow = sm(u / 0.2), fade = u < 0.8 ? 1 : 1 - (u - 0.8) / 0.2;
        s.m.position.copy(v1); s.m.lookAt(v2);
        const w = s.w * (0.85 + 0.15 * Math.sin(t * 6 + s.t0));
        s.m.scale.set(w, w, Math.max(0.01, v1.distanceTo(v2) * grow));
        s.m.material.opacity = s.k * fade;
      }
    }
    const rGeo = new THREE.RingGeometry(0.84, 1, 40); keep.push(rGeo);
    const rings = Array.from({ length: 6 }, () => {
      const m = new THREE.Mesh(rGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
      m.visible = false; m.frustumCulled = false; m.renderOrder = 4; scene.add(m); keep.push(m.material);
      return { m, t0: 0, len: 1, r0: 1, r1: 2, at: null, flat: true, k: 1, hold: false };
    });
    // a ring: at(out) where (follows a bot), r0 to r1 over len seconds; hold keeps it at r1 until off()
    function ring(at, col, r0, r1, len, o2 = {}) {
      const r = rings.find(x => !x.m.visible) || rings.reduce((a, b) => (a.t0 < b.t0 ? a : b));
      r.m.visible = true; r.at = at; r.t0 = t; r.len = len; r.r0 = r0 * SC; r.r1 = r1 * SC; r.flat = o2.flat !== false; r.k = o2.k ?? 0.9; r.hold = !!o2.hold; r.off = 0;
      r.m.material.color.copy(C(col, 1.6));
      return { off: () => { if (r.at === at) r.off = t; } };
    }
    function ringFrame(camPos) {
      for (const r of rings) {
        if (!r.m.visible) continue;
        const u = (t - r.t0) / r.len;
        const gone = r.hold ? (r.off ? (t - r.off) / 0.25 : 0) : clamp((u - 0.55) / 0.45, 0, 1);
        if (gone >= 1 || (!r.hold && u >= 1)) { r.m.visible = false; continue; }
        r.at(r.m.position);
        r.m.scale.setScalar(r.r0 + (r.r1 - r.r0) * (1 - Math.pow(1 - clamp(u, 0, 1), 3)));
        if (r.flat) r.m.rotation.set(-Math.PI / 2, 0, 0); else if (camPos) r.m.lookAt(camPos);
        // a held tell breathes at about 1.5 Hz, under the 3 Hz flicker limit
        r.m.material.opacity = r.k * (1 - gone) * (r.hold ? 0.75 + 0.25 * Math.sin((t - r.t0) * 9.4) : 1);
      }
    }

    // ---------- the frame: your bot, the boss, and the axes the slots use ----------
    function frame() {
      o.artBase(A); o.focus(F);
      fw.set(F.x - A.x, 0, F.z - A.z); const L = fw.length() || 1; fw.divideScalar(L);
      rt.set(-fw.z, 0, fw.x);
    }
    // a boss with a lane (the Compiler) turns the slots beside your bot into slots above it, so none crosses its screen
    const slotAt = (S, out) => {
      const ln = T().lane, a = ln ? S[0] * 0.3 : S[0], u = ln ? S[2] + Math.abs(S[0]) * 0.75 : S[2];
      return out.copy(A).addScaledVector(rt, a * SC).addScaledVector(fw, -S[1] * SC).setY(A.y + u * SC * UP);
    };
    const postAt = (m, out) => { const W = T().world; if (W) { const P = W[m.post % W.length]; return out.set(P[0], A.y + P[2] - 1.4, P[1]); } return slotAt(POSTS[m.post], out); };
    const across = m => (m.p.x - A.x) * rt.x + (m.p.z - A.z) * rt.z;
    const body = (m, out) => m.f.bot.body.getWorldPosition(out);
    const ready = () => members.filter(m => m.st === 'post' || m.st === 'form');

    // ---------- helpers in and out ----------
    function add(key, f, col) {
      if (members.some(m => m.key === key)) return;
      const used = new Set(members.map(x => x.post));
      let post = 0; while (used.has(post) && post < POSTS.length - 1) post++;
      const h = hashOf(key);
      const m = { key, f, col: col || '#8fd4ff', p: f.group.position.clone(), v: new V(), st: 'post', at: t, until: 0, knockAt: -9, slot: null, mark: null, post, off: new V(), scr: null,
        voice: h % 7, style: (h >> 3) % 3, said: 0, saidAt: -99, line: '', lineUntil: 0 };
      members.push(m);
      return m;
    }
    function drop(key) { const i = members.findIndex(m => m.key === key); if (i < 0) return; const m = members[i]; if (m.mark) m.mark.off(); members.splice(i, 1); if (move && move.who) move.who = move.who.filter(x => x !== m); }

    // ---------- quick chat ----------
    let lowSaid = false, lastSay = -99;
    function say(m, kind) {
      const L = LINES[kind];
      if (!m || !L || done || t - m.saidAt < SAY_GAP) return false;
      const line = L[(m.voice + m.said) % L.length];
      m.said++; m.saidAt = t; lastSay = t;
      m.line = styled(line, m.style); m.lineUntil = t + SAY_LEN;
      said[kind] = (said[kind] || 0) + 1;
      return true;
    }
    // up to n of these helpers (the ones that spoke least recently first) say a line of this kind
    function sayN(list, kind, n = 1) {
      let k = 0;
      for (const m of list.filter(x => t - x.saidAt >= SAY_GAP).sort((a, b) => a.saidAt - b.saidAt)) { if (k >= n) break; if (say(m, kind)) k++; }
      return k;
    }
    const said = {};

    // ---------- the swipe: the boss turns on one helper ----------
    function pickTarget() {
      const c = members.filter(m => m.st === 'post');
      if (!c.length) return null;
      if (T().pick === 'last' && lastHitBy) { const m = c.find(x => x === lastHitBy); if (m) return m; }
      if (T().pick === 'near' || T().pick === 'far') {
        const fo = o.from(T().from[0], T().from[1], v1);
        const d = m => m.p.distanceToSquared(fo);
        return c.slice().sort((a, b) => (T().pick === 'near' ? d(a) - d(b) : d(b) - d(a)))[0];
      }
      return c[Math.floor(Math.random() * c.length)];
    }
    function swipe(m, forceDodge) {
      const ph = o.phase ? o.phase() : 1;
      const useAlt = T().alt && ph >= 2 && Math.random() < 0.33;
      const [kind, owner] = useAlt ? T().alt : T().from;
      const dodge = forceDodge != null ? forceDodge : Math.random() < T().dodge;
      m.st = 'tell'; m.at = t; m.plan = { kind, owner, dodge, beam: useAlt && T().altBeam, twin: T().twin && ph >= T().twin };
      // a red sight closing on it, turned to the camera
      m.mark = ring(out => body(m, out), RED, 2.6, 1.5, 0.6, { hold: true, k: 0.75, flat: false });
      body(m, v1);
      if (o.glance) o.glance(v1.clone(), 1.0);
      swipes++;
    }
    function strike(m) {
      const P = m.plan; if (!P) return;
      m.st = P.dodge ? 'dodge' : 'struck'; m.at = t;
      const from = o.from(P.kind, P.owner, new V()), spot = body(m, new V());
      const hitIt = at => {
        if (m.mark) { m.mark.off(); m.mark = null; }
        if (P.dodge || !members.includes(m)) { o.burst(at, 10, RED, { speed: 6, g: 4, life: 0.4, size: 0.22 }); if (P.dodge && Math.random() < 0.6) say(m, 'dodge'); return; }
        knock(m, from, 1);
        say(m, 'ouch');
        o.burst(at, 22, RED, { speed: 10, g: 6, life: 0.5, size: 0.26 });
        o.burst(at, 8, '#ffffff', { speed: 12, g: 4, life: 0.25, size: 0.18 });
        if (o.sfx) o.sfx('helperHit');
      };
      const to = out => (P.dodge ? out.copy(spot) : body(m, out));
      if (P.beam) {
        // Root's short breath: a red strand from its jaws, the hit as it reaches
        strand(out => o.from(P.kind, P.owner, out), to, RED, 0.32, 0.5, 0.9);
        after(0.14, () => hitIt(to(new V())));
      } else {
        o.shot(2, from, to, hitIt, { color: RED, dur: 0.24 });
        if (P.twin) after(0.11, () => { if (members.includes(m)) o.shot(1, o.from(P.kind, P.owner, new V()), out => to(out).add(v3.set(0.6, 0.4, 0)), () => {}, { color: RED, dur: 0.26 }); });
      }
      // the roll out of the way starts as the shot leaves, so it clears the spot before it lands
      if (P.dodge) { const sd = across(m) >= 0 ? 1 : -1; m.f.dodge(sd); m.v.addScaledVector(rt, sd * 9 * SC).add(v3.set(0, 2.5 * SC, 0)); if (o.sfx) o.sfx('whoosh'); }
      m.plan = null;
    }
    // knocked back from where the blow came, tumbling; it flies back to its post after
    // (sideways and up, away from your bot, and a little back from the boss: never into the camera)
    function knock(m, from, k) {
      const sd = across(m) >= 0 ? 1 : -1;
      body(m, v1); v2.copy(v1).sub(from).setY(0).normalize();
      m.v.addScaledVector(rt, sd * 5.5 * k * SC).addScaledVector(fw, -1.2 * k * SC).add(v3.set(0, 4.5 * k * SC, 0));
      m.f.hurt(k > 0.9 && Math.random() < 0.5 ? 'spinout' : 'knock', { side: sd });
      m.f.hit(v2, 0.9);
      m.st = 'knock'; m.at = t; m.knockAt = t;
    }

    // ---------- the group moves ----------
    const canGroup = (need = 1) => live && !move && t >= groupAt && ready().length >= need;
    function startMove(kind, x = {}) {
      const who = ready().slice(0, kind === 'relay' ? 2 : 4);
      if (!who.length) return null;
      for (const m of who) { if (m.mark) { m.mark.off(); m.mark = null; } m.plan = null; m.st = 'form'; }
      // the slots go to the helpers from left to right, so nobody crosses your bot to get to one
      const S = kind === 'brace' ? LINE : kind === 'volley' ? WEDGE : kind === 'relay' ? RELAY : [[0.5, 0.5, -2.2]];
      const slots = S.slice(0, who.length).sort((a, b) => a[0] - b[0]);
      who.slice().sort((a, b) => across(a) - across(b)).forEach((m, i) => { m.slot = slots[i]; });
      // a boss with a lane: the face-off and the volley are done from the helpers' own posts (strands and shots still meet)
      if (T().lane && (kind === 'brace' || kind === 'volley')) who.forEach(m => { m.slot = null; });
      move = { kind, who, t0: t, ...x };
      moves[kind] = (moves[kind] || 0) + 1;
      groupAt = t + GROUP_GAP;
      return move;
    }
    function endMove() {
      if (!move) return;
      for (const m of move.who) { m.role = null; if (m.st === 'form') { m.st = 'post'; m.slot = null; } }
      move = null;
    }
    // the face-off: the line forms, the boss looks along it, the strands go up, the shields brace before the hit
    function brace(ms) {
      const mv = startMove('brace', { len: ms / 1000, land: t + ms / 1000 });
      if (!mv) return;
      // the boss squares up: its look goes along the line, one helper after another, then back to your bot
      const step = Math.min(0.5, mv.len * 0.45 / Math.max(1, mv.who.length));
      mv.who.slice().sort((a, b) => across(a) - across(b)).forEach((m, i) => after(0.25 + i * step, () => { if (move === mv && o.glance) o.glance(body(m, new V()), step); }));
      if (o.cam && mv.len >= 2.4) o.cam('squad', null, 1.1);
    }
    // the group attack: the wedge, the charge, and the volley that lands with your next shot
    // x.launch: the helper nearest your bot first dives under it and throws it up (the launch team-up), then the rest fire
    function volley(x = {}) {
      const mv = startMove('volley', { fireBy: t + (x.fireIn || 1.6), counter: !!x.counter, fireAt: x.fireAt || 0 });
      if (!mv) return;
      if (x.launch && o.launch && mv.who.length >= 2) {
        const L = mv.who.slice().sort((a, b) => Math.abs(across(a)) - Math.abs(across(b)))[0];
        L.slot = [0.4, 0.3, -2.4]; L.role = 'launch'; mv.launcher = L; mv.throwAt = (x.fireAt || t + 0.5) - 0.3;
        L.f.move('dive', { len: 0.4 });
        moves.launch++;
      }
      for (const m of mv.who) if (m.role !== 'launch') { m.f.move('charge', { len: 1.0 }); m.gather = t; }
      if (o.cam && !x.counter) o.cam('squad', null, 1.3);
    }
    function fireVolley(dur) {
      const mv = move; if (!mv || mv.kind !== 'volley' || mv.fired) return;
      mv.fired = true;
      let left = mv.who.filter(m => m.role !== 'launch').length;
      const land = at => {
        if (--left > 0) return;
        // one squad ring where they all land, flat to the camera
        ring(out => out.copy(at), '#3ee6ff', 1, 4.5, 0.55, { flat: false, k: 0.55 });
        o.burst(at, 30, '#bff6ff', { speed: 9, g: 2, life: 0.5, size: 0.26 });
      };
      mv.who.forEach((m, i) => {
        if (m.role === 'launch') return;
        m.f.attack(2);
        const from = m.f.muzzle(new V());
        o.shot(2, from, out => o.target(out, i), land, { color: m.col, dur });
        // a thin beam along each shot's path, so the converging volley reads at the arena's size
        strand(out => m.f.muzzle(out), out => o.target(out, i), m.col, 0.1, Math.max(0.3, dur + 0.18), 0.75);
      });
      if (o.sfx) o.sfx('volley');
      after(0.7, () => { if (move === mv) endMove(); });
    }
    // a team-up: two beams into your bot, then your next shot goes out as one beam
    function relay() {
      const mv = startMove('relay', { feedUntil: t + 1.1 });
      if (!mv) return;
      mv.who.forEach(m => {
        m.f.move('beam', { len: 1.2 });
        strand(out => m.f.muzzle(out), out => o.art(out), m.col, 0.16, 1.15, 0.9);
      });
      if (o.sfx) o.sfx('relay');
    }
    function relayFire() {
      const mv = move; if (!mv || mv.kind !== 'relay' || mv.fired || t < mv.feedUntil - 0.3) return false;
      mv.fired = true;
      strand(out => o.artMuzzle(out), out => o.target(out, 0), '#7ff0ff', 0.42, 0.5, 0.75);
      strand(out => o.artMuzzle(out), out => o.target(out, 0), '#ffffff', 0.12, 0.5, 0.6);
      o.target(v1, 0); o.burst(v1, 36, '#bff6ff', { speed: 11, g: 2, life: 0.55, size: 0.28 });
      ring(out => o.target(out, 0), '#7ff0ff', 1, 7, 0.55, { flat: false, k: 0.8 });
      if (o.flare) o.flare();
      after(0.45, () => { if (move === mv) endMove(); });
      return true;
    }

    // ---------- events from the fight ----------
    function event(name, d = {}) {
      if (name === 'countdown' || name === 'go') { endMove(); groupAt = t + 6; nextSwipe = t + 5; done = false; lowSaid = false; }
      if (name === 'stagger' || name === 'finish' || name === 'win' || name === 'lose') {
        done = true; endMove();
        for (const m of members) m.lineUntil = 0;
        for (const m of members) { if (m.mark) { m.mark.off(); m.mark = null; } m.plan = null; if (m.st === 'tell') m.st = 'post'; }
        return;
      }
      if (done) return;
      // the quick chat: your block, your big hit, your special, the boss getting low, a revive
      if (name === 'block' && !(move && move.kind === 'brace') && Math.random() < 0.5) sayN(members, 'block');
      if (name === 'hit' && d.src !== 'spell' && d.src !== 'sever' && (d.crit || (d.tier || 0) >= 3) && t - lastSay > 2.5 && Math.random() < 0.6) sayN(members.filter(m => m.st === 'post' || m.st === 'form'), 'nice');
      if (name === 'cast' && !d.crowd) sayN(members, 'go');
      if (name === 'low' || (name === 'hit' && d.frac != null && d.frac < 0.15)) { if (!lowSaid) { lowSaid = true; sayN(members, 'low', 2); } }
      if (name === 'revive') sayN(d.who ? members.filter(m => m.key === d.who) : members, 'back');
      if (name === 'windup' && d.ms >= BIG && d.kind !== 'mend' && canGroup(1)) brace(d.ms);
      if (name === 'block' || name === 'blockFail' || name === 'cancel') {
        const bracing = move && move.kind === 'brace' ? move : null;
        if (bracing) {
          if (name === 'block') for (const m of bracing.who) { m.f.block(); body(m, v1); o.burst(v1, 10, '#9fe8ff', { speed: 5, g: 1, life: 0.4, size: 0.22 }); }
          if (name === 'blockFail') for (const m of bracing.who) { if (Math.random() < 0.6) { knock(m, o.from(d.attack || 'slam', d.owner, v3).clone(), 0.8); if (Math.random() < 0.5) say(m, 'ouch'); } else { m.f.move('leap', { len: 0.5 }); m.v.y += 5; } }
          endMove();
          groupAt = t;   // a blocked face-off answers at once
        }
        // a blocked big attack: one helper throws your bot up, the rest volley with the counter
        if (name === 'block' && bracing && canGroup(1)) {
          volley({ counter: true, fireAt: t + 0.5, launch: true });
        } else if (name === 'block' && canGroup(2) && Math.random() < 0.35) volley({ counter: true, fireAt: t + 0.5 });
      }
      if (name === 'hit' && d.src !== 'spell' && d.src !== 'sever' && move) {
        if (move.kind === 'volley' && !move.counter) fireVolley(d.tier >= 3 ? 0.05 : d.tier === 2 ? 0.17 : 0.15);
        else if (move.kind === 'relay') relayFire();
      }
      // a big opening (a stunned titan, the Hydra's open neck, a weak point): a team-up beam, or the volley with one helper
      if (name === 'opening' && canGroup(1)) { if (ready().length >= 2) relay(); else volley(); }
      if (name === 'tier' && d.tier >= 3 && canGroup(2)) relay();
      else if (name === 'tier' && d.tier >= 2 && canGroup(1)) volley();
      if (name === 'teamHit' && d.who) { const m = members.find(x => x.key === d.who); if (m) lastHitBy = m; }
    }

    // ---------- every frame ----------
    function update(time, dt, c = {}) {
      t = time; n = c.n || n; threatIn = c.threatIn == null ? Infinity : c.threatIn;
      for (let i = timers.length - 1; i >= 0; i--) if (t >= timers[i].at) { const x = timers[i]; timers.splice(i, 1); x.fn(); }
      live = !!c.fight && !done;
      frame();
      // the boss's swipes: never into an attack at you, never during a group move
      if (live && !move && t >= nextSwipe) {
        if (threatIn > 3 && members.length) { const m = pickTarget(); if (m) swipe(m); }
        nextSwipe = t + gap(bossOf(), Math.max(1, members.length), n, o.phase ? o.phase() : 1);
      }
      // the idle group attack, now and then when nothing is coming
      if (live && canGroup(2) && threatIn > 5 && t - groupAt > 14 && Math.random() < dt / 12) volley();
      // the moves on a clock
      if (move) {
        const mv = move;
        if (!live) endMove();
        else if (mv.kind === 'brace') {
          const left = mv.land - t;
          if (left < 1.0 && !mv.tied) { mv.tied = true; for (const m of mv.who) strand(out => body(m, out), out => o.art(out), m.col, 0.09, Math.max(0.6, left + 0.5), 0.8); }
          if (left < 0.45 && !mv.shields) { mv.shields = true; for (const m of mv.who) m.f.block(); sayN(mv.who, 'shield', 2); }
          if (left < -1.2) endMove();
        } else if (mv.kind === 'volley') {
          // the launch: the helper under your bot throws it up just before the counter goes in
          if (mv.launcher && !mv.thrown && t >= mv.throwAt) {
            mv.thrown = true; const m = mv.launcher;
            m.f.move('uppercut', { len: 0.45 }); m.v.y += 3 * SC;
            o.launch(1);
            o.art(v1); o.burst(v1.setY(v1.y - 1.2 * SC), 24, m.col, { speed: 8, g: 6, life: 0.45, size: 0.24 });
            ring(out => o.art(out).setY(out.y - 1.4 * SC), m.col, 0.6, 3.2, 0.5, { k: 0.8 });
          }
          if (mv.counter && t >= mv.fireAt) fireVolley(0.2);
          else if (!mv.counter && t >= mv.fireBy) fireVolley(0.17);
        } else if (mv.kind === 'relay') {
          if (t > mv.feedUntil + 1.4 && !mv.fired) relayFire();
        }
      }
      // helpers' moves
      for (const m of members) {
        // charging for the volley: light drawn into its muzzle
        if (move && move.kind === 'volley' && !move.fired && move.who.includes(m) && t - (m.gatherAt || 0) > 0.16 && o.gather) { m.gatherAt = t; o.gather(m.f.muzzle(v3), m.col); }
        if (m.st === 'tell' && t - m.at >= 0.75) strike(m);
        const e = t - m.at;
        if (m.st === 'dodge' && e >= 0.7) m.st = 'post';
        if (m.st === 'struck' && e >= 0.6) m.st = 'post';
        if (m.st === 'knock' && e >= 1.4) { m.st = 'post'; m.f.rise(); if (Math.random() < 0.4) say(m, 'back'); }
        // where it wants to be: its formation slot, or its own post
        let w = 3.2;
        if (m.st === 'form' && m.slot && move && move.who.includes(m)) {
          slotAt(m.slot, v1);
          w = m.role === 'launch' ? 9 : 5.5;
          if (m.role === 'launch' && move.thrown) v1.y += 3 * SC;
        } else {
          postAt(m, v1);
          v1.x += Math.sin(t * 0.9 + m.post) * 0.6 * SC; v1.y += Math.sin(t * 1.3 + m.post * 2) * 0.3 * SC; v1.z += Math.cos(t * 0.7 + m.post * 1.7) * 0.4 * SC;
          // a lane boss's group move keeps the helper at its post, still in the move
          if (m.st === 'form' && !(move && move.who.includes(m))) m.st = 'post';
        }
        // kept off the HUD (keepClear): the push it built up
        v1.add(m.off);
        // knocked: the spring goes slack and gravity takes it for a moment, then it flies home
        if (m.st === 'knock') { const k = clamp((e - 0.35) / 0.9, 0, 1); w = 0.6 + 2.6 * sm(k); m.v.y -= 9 * SC * (1 - k) * dt; }
        const z = 0.8;
        m.v.x += ((v1.x - m.p.x) * w * w - 2 * z * w * m.v.x) * dt;
        m.v.y += ((v1.y - m.p.y) * w * w - 2 * z * w * m.v.y) * dt;
        m.v.z += ((v1.z - m.p.z) * w * w - 2 * z * w * m.v.z) * dt;
        m.p.addScaledVector(m.v, dt);
        m.p.y = Math.max(-0.4 * SC, m.p.y);
        m.f.group.position.copy(m.p);
        // it faces the boss, except while tumbling
        if (m.st !== 'knock') { let dy = Math.atan2(F.x - m.p.x, F.z - m.p.z) - m.f.group.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); m.f.group.rotation.y += dy * Math.min(1, dt * 6); }
      }
      strandFrame();
      ringFrame(c.camPos);
    }

    // ---------- off the HUD: the word line, the lit words, the HP bars and the timers ----------
    // keepClear(camera, rects, w, h): rects in the host's pixels. A helper whose body (and a margin round it) overlaps one is
    // pushed away from it, up or toward the middle, a little each frame, and drifts back to its slot once clear
    let hudHits = 0, hudFrames = 0;
    const cR = new V(), cU = new V();
    function keepClear(cam, rects, w, h, dt) {
      if (!cam || !rects) return;
      cam.updateMatrixWorld(); cR.setFromMatrixColumn(cam.matrixWorld, 0); cU.set(0, 1, 0);
      const th = Math.tan((cam.fov || 40) * Math.PI / 360);
      hudFrames++;
      let any = false;
      for (const m of members) {
        body(m, v1);
        const d = v1.distanceTo(cam.position);
        v2.copy(v1).project(cam);
        const x = (v2.x * 0.5 + 0.5) * w, y = (-v2.y * 0.5 + 0.5) * h, r = 1.3 * SC * h / (2 * th * Math.max(0.5, d));
        m.scr = [Math.round(x), Math.round(y), Math.round(r)];
        let px = 0, py = 0;
        if (v2.z < 1) for (const R of rects) {
          if (x + r < R.x0 || x - r > R.x1 || y + r < R.y0 || y - r > R.y1) continue;
          // out of the nearest side: the word line and the bottom boxes push it up, the side panels toward the middle
          const cx = (R.x0 + R.x1) / 2, cy = (R.y0 + R.y1) / 2;
          if (cy > h * 0.6) py += 1; else if (cy < h * 0.25 && R.x1 - R.x0 > w * 0.5) py -= 1;
          else px += x < cx ? -1 : 1;
          if (cx < w * 0.3 && cy < h * 0.6) px += 1; if (cx > w * 0.7 && cy < h * 0.6) px -= 1;
        }
        // and inside the frame: a helper off the top or a side comes back in
        if (v2.z < 1) { if (y - r < 0) py -= 1; if (x - r * 0.5 < 0) px += 1; if (x + r * 0.5 > w) px -= 1; }
        if (px || py) {
          any = true;
          m.off.addScaledVector(cR, px * 7 * SC * dt).addScaledVector(cU, py * 5 * SC * dt);
          if (m.off.length() > 7 * SC) m.off.setLength(7 * SC);
        } else m.off.multiplyScalar(Math.max(0, 1 - dt * 0.6));
      }
      if (any) hudHits++;
      o.art(v1); v2.copy(v1).project(cam); artScr = [Math.round((v2.x * 0.5 + 0.5) * w), Math.round((-v2.y * 0.5 + 0.5) * h)];
    }
    let artScr = null;

    // x: { i (which helper), dodge (true or false, else by chance) }
    function force(kind, x = {}) {
      live = true; done = false; groupAt = 0;
      if (kind === 'swipe') { const m = members[(x.i || 0) % Math.max(1, members.length)]; if (m) { m.st = 'post'; swipe(m, x.dodge); } return !!m; }
      if (move) endMove();
      if (kind === 'brace') brace(3000);
      if (kind === 'volley') volley();
      if (kind === 'relay') relay();
      if (kind === 'launch') volley({ counter: true, fireAt: t + 0.5, launch: true });
      return !!move;
    }
    // keep-out spheres round the helpers for the camera director (camdir.js occluders): no cutaway puts the camera in a bot
    const sph = [];
    function spheres() {
      while (sph.length < members.length) sph.push({ c: new V(), r: 2.2 * SC });
      sph.length = members.length;
      members.forEach((m, i) => body(m, sph[i].c));
      return sph;
    }
    function info() {
      return { boss: bossOf(), n, live, threatIn: +Math.min(99, threatIn).toFixed(1), groupIn: +(groupAt - t).toFixed(1), hud: [hudHits, hudFrames], art: artScr, move: move ? move.kind : null, nextSwipe: +(nextSwipe - t).toFixed(1), swipes, moves: { ...moves },
        said: { ...said }, members: members.map(m => ({ key: m.key, st: m.st, p: m.p.toArray().map(x => +x.toFixed(1)), scr: m.scr, line: line(m.key) })) };
    }
    function clear() { endMove(); timers.length = 0; for (const m of members) { if (m.mark) m.mark.off(); m.plan = null; m.st = 'post'; m.lineUntil = 0; } strands.forEach(s => { s.m.visible = false; }); rings.forEach(r => { r.m.visible = false; }); }
    function dispose() { clear(); members.length = 0; strands.forEach(s => scene.remove(s.m)); rings.forEach(r => scene.remove(r.m)); keep.forEach(x => x.dispose && x.dispose()); }
    // the line a helper is saying now, for the scene's label over its bot
    function line(key) { const m = members.find(x => x.key === key); return m && t < m.lineUntil && !done ? m.line : ''; }
    const api = { add, drop, keepClear, spheres, has: key => members.some(m => m.key === key), free: key => { const m = members.find(x => x.key === key); return !m || m.st === 'post'; }, update, event, force, info, clear, dispose, members: () => members,
      line, say: (key, kind) => { const m = members.find(x => x.key === key); if (m) m.saidAt = -99; return say(m, kind); } };
    RaidHelp.last = api;
    return api;
  }
  // ---------- the helpers' bots, drawn cheap (Gid's budget: under 200 draw calls and 300K triangles a frame) ----------
  // A full BotFighter is 30 to 60 draw calls; four of them cost more than the whole arena. The helpers are BotKit's crowd
  // bot instead (a shell, a face and a glow ring in three instanced meshes) plus one instanced shield cage: 4 draw calls
  // for up to `cap` helpers, whatever they do. Each is a stand-in with the BotFighter calls RaidHelp and the scenes use
  // (group, bot.body, muzzle, attack, key, block, dodge, hurt, hit, move, rise, victory, ko, update, clear, dispose), and
  // its moves are a few keyed offsets on top of where the scene puts its group: a recoil, a roll, a tumble, a shield.
  //   const kit = RaidHelp.kit(THREE, scene, cap)   kit.make(key, colour, scale) -> a stand-in   kit.frame(dt) every frame
  function kit(THREE, scene, cap = 6) {
    const V = THREE.Vector3, HOV = window.BotKit ? BotKit.HOVER : 2.3;
    const crowd = window.BotKit ? BotKit.crowd(THREE, cap) : null;
    if (!crowd) return null;
    crowd.meshes.forEach(m => { m.count = cap; scene.add(m); });
    // a dark gunmetal shell, so the face and the glow ring carry each helper's colour and a lit arena never blows it out
    crowd.meshes[0].material.color.set('#3c434d'); crowd.meshes[0].material.metalness = 0.6; crowd.meshes[0].material.roughness = 0.45;
    const shGeo = new THREE.IcosahedronGeometry(1, 1);
    const shMat = new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const shield = new THREE.InstancedMesh(shGeo, shMat, cap); shield.frustumCulled = false; shield.renderOrder = 5; scene.add(shield);
    const slots = new Array(cap).fill(null);
    const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), P = new V(), S = new V(), piv = new V(), c1 = new THREE.Color(), red = new THREE.Color('#ff4d5e');
    const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
    const clamp01 = u => Math.max(0, Math.min(1, u)), env = (u, a, b) => (u < 0 || u > b ? 0 : u < a ? u / a : 1 - (u - a) / (b - a));
    let t = 0;
    function make(key, col, scale = 0.86) {
      const i = slots.indexOf(null); if (i < 0) return null;
      const group = new THREE.Group(), body = new THREE.Object3D(); body.position.y = HOV; group.add(body); scene.add(group);
      const x = { i, col: new THREE.Color(col), s: scale, atk: -9, blk: -9, hitAt: -9, hurt: null, mv: null, roll: null, win: -9, ko: false, charge: 0, ph: Math.random() * 6 };
      const pr = {
        group, bot: { body }, key, colour: '#' + x.col.getHexString(), inst: true,   // inst: an instanced stand-in, not a full bot
        muzzle: out => { body.getWorldPosition(out); const a = group.rotation.y; return out.add(P.set(Math.sin(a), 0, Math.cos(a)).multiplyScalar(1.15 * x.s * group.scale.x)); },
        attack() { x.atk = t; x.charge = 0; return 75; },
        key(frac = 0) { x.charge = clamp01(frac); },
        block() { x.blk = t; },
        dodge(side = 1) { x.roll = { at: t, len: 0.34, side }; },
        hurt(name, o = {}) { x.hurt = { name, at: t, len: name === 'spinout' ? 0.75 : name === 'launch' ? 1.0 : 0.7, side: o.side || 1 }; },
        hit() { x.hitAt = t; },
        move(name, o = {}) { x.mv = { name, at: t, len: o.len || 0.5 }; if (name === 'sidestep') x.roll = { at: t, len: 0.34, side: o.side || 1 }; return Math.round((o.len || 0.5) * 500); },
        rise() { x.ko = false; x.hurt = null; x.win = -9; },
        victory() { x.win = t; },
        ko() { x.ko = true; },
        clear() { x.charge = 0; x.mv = null; },
        setWpm() {}, update() {},
        dispose() { scene.remove(group); slots[x.i] = null; for (const m of crowd.meshes) m.setMatrixAt(x.i, ZERO); shield.setMatrixAt(x.i, ZERO); },
      };
      slots[i] = { pr, x };
      return pr;
    }
    function frame(dt) {
      t += dt;
      let shieldOn = false;
      for (let i = 0; i < cap; i++) {
        const sl = slots[i];
        if (!sl) { for (const m of crowd.meshes) m.setMatrixAt(i, ZERO); shield.setMatrixAt(i, ZERO); continue; }
        const { pr, x } = sl, g = pr.group, s = x.s * g.scale.x;
        let rx = 0, rz = 0, ry = 0, dy = Math.sin(t * 2.1 + x.ph) * 0.08, back = 0, glow = 0.15 + x.charge * 0.6, sq = 1;
        // a shot: a quick pull back and a flash of the glow
        const ua = (t - x.atk) / 0.3; if (ua >= 0 && ua < 1) { back += 0.35 * env(ua, 0.2, 1); glow += 1.2 * (1 - ua); rx -= 0.25 * env(ua, 0.2, 1); }
        // a roll out of the way, round its middle
        if (x.roll) { const u = (t - x.roll.at) / x.roll.len; if (u < 1) rz += x.roll.side * Math.PI * 2 * (u * u * (3 - 2 * u)); else x.roll = null; }
        // a blow: tumbles back (knock), spins (spinout) or flips (launch), glow dimmed
        if (x.hurt) { const u = (t - x.hurt.at) / x.hurt.len; if (u < 1) { const k = Math.sin(Math.PI * Math.min(1, u * 1.2)); if (x.hurt.name === 'spinout') rz += x.hurt.side * Math.PI * 2 * (u * u * (3 - 2 * u)); else if (x.hurt.name === 'launch') rx -= Math.PI * 2 * (u * u * (3 - 2 * u)); else { rx -= 0.9 * k; rz += 0.4 * x.hurt.side * k; } glow -= 0.3 * k; } else x.hurt = null; }
        // the group moves' poses: the charge glows up, the beam leans in, the throw tips back
        if (x.mv) { const u = (t - x.mv.at) / x.mv.len; if (u < 1) { const k = env(u, 0.25, 1); if (x.mv.name === 'charge') { glow += 0.9 * u; back += 0.2 * k; } else if (x.mv.name === 'beam') { glow += 0.8; rx += 0.18 * k; } else if (x.mv.name === 'uppercut') rx -= 0.8 * k; else if (x.mv.name === 'dive') rx += 0.6 * k; else if (x.mv.name === 'leap') dy += 0.6 * Math.sin(Math.PI * u); } else x.mv = null; }
        if (x.win > 0) { const u = t - x.win; ry += Math.min(1, u) * Math.PI * 2; dy += Math.abs(Math.sin(u * 4)) * 0.35; glow += 0.4; }
        if (x.ko) { rx -= 0.8; dy -= 0.6; glow = 0.05; }
        const blk = (t - x.blk) / 0.7;
        // the frame: the group's place and facing, then the offsets turned round the bot's middle (not its feet)
        E.set(rx, g.rotation.y + ry, rz); Q.setFromEuler(E);
        piv.set(0, HOV * s, 0); P.set(0, HOV * s + dy * s, -back * s).applyQuaternion(Q).sub(piv);
        P.add(g.position);
        S.setScalar(s * sq);
        M4.compose(P, Q, S);
        for (const m of crowd.meshes) m.setMatrixAt(i, M4);
        // the glow and the face take its colour; a hit flashes them red
        const hr = Math.max(0, 1 - (t - x.hitAt) / 0.3);
        c1.copy(x.col).lerp(red, hr).multiplyScalar(Math.min(2.2, 1 + Math.max(0, glow)));
        crowd.meshes[2].setColorAt(i, c1);
        c1.copy(x.col).lerp(red, hr * 0.6).multiplyScalar(1.1);
        crowd.meshes[1].setColorAt(i, c1);
        // the shield: a cage round its middle while it braces
        if (blk >= 0 && blk < 1) {
          shieldOn = true;
          pr.bot.body.getWorldPosition(P); const a = g.rotation.y; P.x += Math.sin(a) * 0.4 * s; P.z += Math.cos(a) * 0.4 * s;
          S.setScalar(s * (1.55 - 0.2 * Math.min(1, blk * 4)) * (blk > 0.8 ? (1 - blk) / 0.2 : 1));
          Q.setFromEuler(E.set(0, t * 0.8, 0)); M4.compose(P, Q, S); shield.setMatrixAt(i, M4);
          c1.copy(x.col).multiplyScalar(1.4); shield.setColorAt(i, c1);
        } else shield.setMatrixAt(i, ZERO);
      }
      for (const m of crowd.meshes) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
      shield.visible = shieldOn; shield.instanceMatrix.needsUpdate = true; if (shield.instanceColor) shield.instanceColor.needsUpdate = true;
    }
    function dispose() { slots.forEach(sl => sl && sl.pr.dispose()); crowd.meshes.forEach(m => scene.remove(m)); crowd.dispose(); scene.remove(shield); shGeo.dispose(); shMat.dispose(); shield.dispose(); }
    return { make, frame, dispose, used: () => slots.filter(Boolean).length };
  }

  return { create, kit, TUNE, gap };
})();
