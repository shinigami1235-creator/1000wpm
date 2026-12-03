// Duo: what every team-up cutscene shares (js/app/combat/teamup.js). Two actors, your bot and the helper who called it,
// the boss, and a handful of effects built on CineKit. The other helpers sit the cutscene out.
//
//   const D = Duo.cast(ctx, S)
//   D.you, D.mate          { g, bot, col (its glow, hex), hov, home (where its body was), body(out) }
//   D.put(a, p, look, lean)    the actor's body at p, facing look (a point), leaning forward by lean (radians)
//   D.fly(a, from, to, u, arc, look)   on the way from one point to another, u 0..1 eased, arc lifts the middle
//   D.beam(a, b, col, w, k)    a beam for this frame: a coloured body and a thin hot core
//   D.charge(at, col, k, r)    light drawn in toward a point (k 0..1 how far along)
//   D.hit(at, col, size, o)    an impact: rings, a flare, sparks, shake; o: { react, power, ring }
//   D.trail(a, col, v)         a streak behind a moving actor (v its velocity)
//   D.faces(youKind, mateKind) faces on both screens ('smug', 'content', 'worried', 'snap', ...)
//   D.mid(out)                 the middle of the boss's body; D.top(out) its head
// Plus the frame's anchors: D.B (floor under the boss), D.H (its height), D.dir (boss toward you), D.side.
window.Duo = (() => {
  const HI = '#f4fbff';
  function hexOf(THREE, c, fb) {
    if (!c) return fb;
    const col = new THREE.Color(c);
    return '#' + col.multiplyScalar(1 / Math.max(1e-3, col.r, col.g, col.b)).getHexString();
  }
  function cast(ctx, S) {
    const THREE = ctx.THREE, V = THREE.Vector3, F = S.F, kit = S.kit;
    const v1 = new V(), v2 = new V(), v3 = new V();
    function actor(u, fb) {
      const g = u && u.group;
      if (g) S.hold(g);
      const bot = S.botOf(u);
      const col = hexOf(THREE, bot && bot.glowMat ? bot.glowMat.color : (u && u.color) || null, fb);
      const hov = g ? S.lift(g) : 2;
      // its size (the biggest side of its box), so the shots can frame it the same whatever the arena's scale
      let size = 2.4;
      if (g) { const b = new THREE.Box3(), bb = new THREE.Box3(); g.updateMatrixWorld(true); g.traverse(o => { if (o.isMesh && o.geometry && o.visible) { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); bb.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld); b.union(bb); } }); if (!b.isEmpty()) { const v = b.getSize(new V()); size = Math.max(1, Math.min(6, Math.max(v.x, v.y, v.z))); } }
      const home = g ? g.position.clone().setY(g.position.y + hov) : new V();
      return { u, g, bot, col, hov, size, home, p: home.clone(), body: out => out.copy(g ? g.position : home).setY((g ? g.position.y : home.y - hov) + hov) };
    }
    const you = actor(ctx.caster, '#3ee6ff');
    const mate = actor(ctx.partner, '#ffb020');
    if (!ctx.partner) { mate.home.copy(you.home).addScaledVector(F.side, 5); mate.p.copy(mate.home); }
    // two of the same colour read as one: the helper's glow is pushed off yours if they're close
    {
      const h = c => { const x = {}; new THREE.Color(c).getHSL(x); return x.h * 360; }, d = Math.abs(h(mate.col) - h(you.col));
      const sat = c => { const x = {}; new THREE.Color(c).getHSL(x); return x.s; };
      // a white or grey helper would draw white beams, which read as a white-out: it plays in a colour instead
      if (Math.min(d, 360 - d) < 45 || sat(mate.col) < 0.35) mate.col = h(you.col) > 150 && h(you.col) < 260 ? '#ffb020' : '#3ee6ff';
    }
    // the others sit it out, put back when it ends
    const others = (ctx.others || []).concat((ctx.allies || []).map(a => a && a.group)).filter(g => g && g !== you.g && g !== mate.g);
    for (const g of others) S.hold(g);
    // each frame: the others away, the two actors shown (an arena may put every bot off its stage for a cutscene) and
    // their hex shields down (a block frozen with the fight would hang a shield bubble on the bot all film long)
    const shields = [you, mate].map(a => a.u && a.u.bot && a.u.bot.shield).filter(Boolean);
    for (const sh of shields) S.hold(sh);
    // red warning marks the fight left on the floor or round a bot (a sight, a target ring frozen with the fight): a team-up
    // only plays with no attack coming, so any still showing are stale
    const stale = [];
    {
      const own = new Set(); for (const g of [you.g, mate.g, ctx.boss && ctx.boss.group]) if (g) g.traverse(o => own.add(o));
      ctx.scene.traverse(o => {
        if (own.has(o) || !(o.isMesh || o.isSprite) || !o.visible || !o.material || !o.material.color || o.name === 'cine') return;
        const c = o.material.color; if (!(c.r > 0.7 && c.g < 0.45 && c.b < 0.5 && o.material.transparent)) return;
        let p = o.parent, inCine = false; while (p) { if (p.name === 'cine') inCine = true; p = p.parent; } if (inCine) return;
        S.hold(o); stale.push(o);
      });
    }
    function hideOthers() { for (const o of stale) o.visible = false; for (const g of others) g.visible = false; if (you.g) you.g.visible = true; if (mate.g) mate.g.visible = true; for (const sh of shields) sh.visible = false; }

    function put(a, p, look, lean = 0) {
      a.p.copy(p);
      if (!a.g) return;
      a.g.position.copy(p).setY(p.y - a.hov);
      if (look) { const ang = Math.atan2(look.x - p.x, look.z - p.z); a.g.rotation.set(0, ang, 0, 'YXZ'); a.g.rotation.x = lean; }
    }
    function fly(a, from, to, u, arc = 0, look = null, lean = 0.25) {
      v1.lerpVectors(from, to, u); v1.y += Math.sin(Math.PI * u) * arc;
      put(a, v1, look || to, lean * Math.sin(Math.PI * Math.min(1, u * 1.2)));
    }
    function beam(a, b, col, w = 0.5, k = 1) {
      if (k <= 0) return;
      kit.seg(a, b, w, col, 0.85 * k);
      kit.seg(a, b, w * 0.28, HI, 1.1 * k);
    }
    function charge(at, col, k, r = 3) {
      if (k <= 0 || k >= 1) return;
      if (Math.random() < 0.7) {
        v2.randomDirection().multiplyScalar(r * (0.7 + 0.3 * Math.random()));
        v3.copy(v2).multiplyScalar(-2.2);
        kit.spawn('glow', v1.copy(at).add(v2), v3, Math.random() < 0.25 ? HI : col, 0.12 + 0.2 * k, 0.45, { a: 0.9 });
      }
    }
    function hit(at, col, size = 6, o = {}) {
      kit.flare(at, col, size * 0.9, 0.5, 1.1);
      kit.ring(at, null, HI, size * 0.1, size * 1.1, 0.55, 0.08);
      if (o.ring !== false) kit.ring(v1.copy(at).setY(Math.max(0.15, F.B.y + 0.15)), F.up, col, size * 0.2, size * 1.8, 0.9, 0.06);
      const n = Math.round(60 * (S.calm ? 0.6 : 1) * Math.min(1.5, size / 6));
      for (let i = 0; i < n; i++) kit.spawn('glow', at, v2.randomDirection().multiplyScalar(6 + Math.random() * 12), Math.random() < 0.3 ? HI : col, 0.15 + Math.random() * 0.3, 0.9, { drag: 1.6, grav: 4 });
      S.shake(o.shake ?? 0.8);
      if (o.flash !== false) S.flash(col, o.flashK ?? 0.6);
      if (o.react && ctx.boss && ctx.boss.react) try { ctx.boss.react(o.react, o.power || 800); } catch (e) {}
    }
    function trail(a, col, vel) {
      if (vel.lengthSq() < 1) return;
      // a short streak left where it was, drifting back a little (not flung: a flung one smears into a blade across the frame)
      kit.line(a.p, v1.copy(vel).setLength(-1.5), col, Math.min(1.6, 0.4 + vel.length() * 0.04), 0.07, 0.18, { a: 0.75 });
    }
    function faces(y, m) { if (you.bot && y) S.faceOf(you.bot, y); if (mate.bot && m) S.faceOf(mate.bot, m); }
    const mid = out => out.copy(F.core);
    const top = out => (ctx.boss && ctx.boss.top ? ctx.boss.top(out) : out.copy(F.core).setY(F.core.y + F.H * 0.3));
    // a point beside the boss: d along dir (toward you), s to the side, u up from the floor
    const at = (d, s, u, out = new V()) => S.at(F.B, d, s, u, out);
    const bs = Math.max(you.size, mate.size);   // the bots' size: close shots are this many times it away
    // a two-shot looking back at the pair from the boss's side; where the boss stands close behind it (Boss Rush) the camera
    // can't go that far without ending up inside the boss, so it swings round to the side instead
    const _m = new V();
    function two(mid, k, o, up = 0.5) {
      const want = bs * 3.4 * k, d = Math.min(want, F.dist * 0.42);
      o.pos.copy(mid).addScaledVector(F.dir, -d).addScaledVector(F.side, (want - d) * 0.9).addScaledVector(F.up, bs * up);
      o.look.copy(mid); o.fov = 42;
    }
    return { you, mate, bs, two, put, fly, beam, charge, hit, trail, faces, mid, top, at, hideOthers, B: F.B, H: F.H, dir: F.dir, side: F.side, up: F.up, core: F.core, HI };
  }
  return { cast, HI };
})();
