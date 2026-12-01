// The World Boss's moves that use the place it's fought in (Gid, 30 Nov 2026: "use environment
// interactions for moves, attacks, and dodges"). Made by js/app/wb/stages.js, driven by boss3d.js.
//   cover     a beam at your squad that you answered (TAKE COVER): your squad ducks behind the nearest rack
//             or pillar and the beam hits that instead; each piece takes 3 hits, cracking, then breaks
//   climb     your CLIMB word before a big attack: your bot jumps up onto the nearest ruin and fires down
//             from the height (boss.js gives the next 6 words x1.2)
//   toss      the boss tears a slab out of the floor, holds it up and throws it at a squad; DODGE sends it
//             into the floor beside you; the torn-up spot stays a crater
//   transition  at 50% it smashes through the floor and everyone drops into the flooded vaults; at 25% it
//             bursts up the shaft onto the roof, the raid in its wake. 6 s, no attack during it
//   collapse  Kernel panic: from 60 s in, the roof breaks away from the edge inward every 15 s
// The other squads (the flanks) use the same cover, climbs and dodges on their own attacks.
// Nothing here flashes: the smash and the landings shake and throw dust, and the cracks glow steadily.
window.WBMoves = (() => {
  const TRANS = 6.0;                         // s, keep in step with WorldBossRules.TRANSITION
  function create(S) {
    const { THREE, ctx } = S;
    const V = THREE.Vector3, rnd = (a, b) => a + Math.random() * (b - a);
    const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
    const smooth = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
    const ease = x => 1 - Math.pow(1 - clamp(x, 0, 1), 3), easeIn = x => Math.pow(clamp(x, 0, 1), 2);
    const C = (h, k = 1) => new THREE.Color(h).multiplyScalar(k);
    const reduce = !!ctx.reduce, calm = !!ctx.calm;
    const B = () => ctx.boss();                // boss3d internals: { evs, raidPos, homePos, RAID, flight, root, kit, aim, own, shake, env, camera, nowS }
    const env = ctx.env;
    const snd = n => { if (window.WBAudio) WBAudio.play(n); };
    const v1 = new V(), v2 = new V(), v3 = new V(), v4 = new V(), q1 = new THREE.Quaternion();
    const fx = new THREE.Group(); fx.name = 'wb-moves'; ctx.scene.add(fx);   // effects in the fight's frame
    const keepFx = [];
    const addMat = (col, k = 1, op = 1) => S.keep(new THREE.MeshBasicMaterial({ color: C(col, k), transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    // world <-> place (env) frame: the place turns under the fight with the orbit
    const toWorld = (p, out) => out.copy(p).applyMatrix4(env.matrixWorld);
    const toEnv = (p, out) => { env.updateMatrixWorld(); return out.copy(p).applyMatrix4(m1.copy(env.matrixWorld).invert()); };
    const m1 = new THREE.Matrix4();

    // ---------- pooled bits: dust puffs, sparks, chunks ----------
    // dust: soft sprites that grow and fade; sparks: points flying with gravity; chunks: broken pieces
    const dustMat = S.keep(new THREE.SpriteMaterial({ map: S.softTex, color: C('#8a8278'), transparent: true, opacity: 0.25, depthWrite: false }));
    const puffs = [];
    function puff(p, n, R, H, col = '#8a8278', size = 3, life = 2.2, up = 1) {
      for (let i = 0; i < n; i++) {
        let s = puffs.find(x => !x.on);
        if (!s) { if (puffs.length > 90) return; const sp = new THREE.Sprite(dustMat.clone()); S.keep(sp.material); fx.add(sp); s = { sp, on: false }; puffs.push(s); }
        const a = rnd(0, 6.28), r = Math.sqrt(Math.random()) * R;
        s.on = true; s.t = 0; s.life = life * rnd(0.7, 1.2); s.size = size * rnd(0.6, 1.3);
        s.sp.position.set(p.x + Math.sin(a) * r, p.y + Math.random() * H, p.z + Math.cos(a) * r);
        s.v = new V(Math.sin(a) * rnd(0.5, 2), rnd(0.3, 1.5) * up, Math.cos(a) * rnd(0.5, 2));
        s.sp.material.color.set(col); s.sp.visible = true;
      }
    }
    const SPK = 400, spkPos = new Float32Array(SPK * 3), spkV = new Float32Array(SPK * 3), spkLife = new Float32Array(SPK);
    const spkGeo = S.keep(new THREE.BufferGeometry()); spkGeo.setAttribute('position', new THREE.BufferAttribute(spkPos, 3).setUsage(THREE.DynamicDrawUsage));
    const spkMat = S.keep(new THREE.PointsMaterial({ color: C('#ffb27a', 2), size: 0.16, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    const sparks = new THREE.Points(spkGeo, spkMat); sparks.frustumCulled = false; fx.add(sparks);
    let spkI = 0;
    function spray(p, dir, n, spread, speed, life = 0.8) {
      for (let i = 0; i < n; i++) {
        const k = spkI++ % SPK;
        spkPos.set([p.x, p.y, p.z], k * 3);
        v1.set(dir.x + rnd(-spread, spread), dir.y + rnd(-spread, spread), dir.z + rnd(-spread, spread)).normalize().multiplyScalar(speed * rnd(0.4, 1.2));
        spkV.set([v1.x, v1.y, v1.z], k * 3); spkLife[k] = life * rnd(0.5, 1.2);
      }
    }
    const chunks = [];
    function chunk(name, p, vel, spin, life = 3, s = 1) {
      const g = S.mesh(name); g.position.copy(p); g.scale.setScalar(s); g.rotation.set(rnd(0, 6), rnd(0, 6), rnd(0, 6)); fx.add(g);
      chunks.push({ g, v: vel.clone(), w: spin.clone(), t: 0, life, s });
      return g;
    }
    // cracks glowing in the floor: jagged lines of short bars, in the place's frame so they stay put
    const crackGeo = S.keep(new THREE.BoxGeometry(1, 0.05, 1));
    function cracks(c, n, R, col, w = 0.18, parent = null) {
      const list = [];
      for (let i = 0; i < n; i++) {
        let a = i / n * 6.28 + rnd(-0.2, 0.2), x = c.x, z = c.z, r = 0; const end = R * rnd(0.55, 1);
        while (r < end) {
          const st = rnd(0.8, 1.8); a += rnd(-0.45, 0.45); const nx = x + Math.sin(a) * st, nz = z + Math.cos(a) * st;
          list.push([x, z, nx, nz, 1 - r / end, r]); x = nx; z = nz; r += st;
        }
      }
      const im = new THREE.InstancedMesh(crackGeo, addMat(col, 2.2, 1), list.length);
      list.forEach(([x0, z0, x1, z1, k], i) => { const dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz); im.setMatrixAt(i, S.place((x0 + x1) / 2, c.y + 0.04, (z0 + z1) / 2, Math.atan2(dx, dz), 1).multiply(m1.makeScale(w * (0.4 + k), 1, L + 0.1))); });
      im.userData.list = list; im.userData.R = R;
      (parent || fx).add(im);
      return im;
    }
    // grow cracks out to radius r (they appear from the centre outward)
    function growCracks(im, r) {
      const L = im.userData.list; let n = 0;
      for (const x of L) if (x[5] <= r) n++;
      im.count = n;
    }
    function flare(p, col, size, op = 0.8) {
      const sp = new THREE.Sprite(S.keep(new THREE.SpriteMaterial({ map: S.softTex, color: C(col, 2), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: op, fog: false })));
      sp.position.copy(p); sp.scale.setScalar(size); fx.add(sp); keepFx.push({ o: sp, t: 0, life: 0.5, grow: 1.6 });
      return sp;
    }

    // ---------- cover ----------
    // A beam at your squad (the laser, scan line and overload) that you answered takes your squad behind the
    // nearest piece of cover standing between it and the boss, and the beam hits that piece instead.
    const BEAMS = new Set(['laser', 'scan', 'beam']);
    const SQUADS = () => { const b = B(); return [[b.RAID, 0, 1, 2], [3, 4, 5, 6], [7, 8, 9, 10]]; };
    const ducks = [];      // { slots, piece, t0, t1, off: [V] }
    function coverPieces() { const f = S.built[S.env]; return f ? f.cover.filter(c => c.hp > 0 && c.g.visible) : []; }
    // the best piece for a squad: standing between its centre and the boss, the nearest in angle (within 50 degrees)
    function pieceFor(centre) {
      const b = B(); let best = null, bd = 0.87;
      const sa = Math.atan2(centre.x - b.root.position.x, centre.z - b.root.position.z);
      for (const c of coverPieces()) {
        toWorld(c.g.position, v1);
        const ca = Math.atan2(v1.x - b.root.position.x, v1.z - b.root.position.z);
        let d = Math.abs(Math.atan2(Math.sin(ca - sa), Math.cos(ca - sa)));
        if (d < bd) { bd = d; best = c; }
      }
      return best;
    }
    // boss.js asks before it labels a beam's word: is there cover for your squad?
    function canCover() { const b = B(); return !!(b && pieceFor(b.homePos[b.RAID])); }
    function duck(slots, x) {
      const b = B(), centre = b.homePos[slots[0]];
      const piece = pieceFor(centre); if (!piece) return null;
      if (ducks.some(d => d.x === x)) return null;
      const d = { slots, piece, x, t0: b.nowS(), t1: x.h + 0.9, hit: false };
      ducks.push(d);
      return d;
    }
    function coverHit(c, at) {
      c.hp--;
      snd(c.hp > 0 ? 'crack' : 'break');
      toWorld(c.g.position, v1); v1.y = 3;
      spray(at || v1, v2.copy(v1).sub(B().root.position).setY(0.3).normalize().negate(), 50, 0.6, 9);
      puff(v1, 6, 2.5, 3, '#6a5f58', 3.2, 2);
      const kid = c.piece === 'coverrack' ? ['coverrack_c2', 'coverrack_c4', 'coverrack_c0'] : ['coverpillar_c0', 'coverpillar_c4', 'coverpillar_c1'];
      if (c.hp > 0) {
        // a crack and a chunk knocked off the top corner
        if (!c.crack) { c.crack = S.mesh(c.piece === 'coverrack' ? 'coverrack_c5' : 'coverpillar_c5'); c.crack.visible = false; }
        const ch = chunk(kid[c.hp % kid.length], v3.copy(v1).setY(c.piece === 'coverrack' ? 4.2 : 7.2), v4.set(rnd(-3, 3), rnd(4, 7), rnd(-3, 3)), new V(rnd(-4, 4), rnd(-4, 4), rnd(-4, 4)), 2.5, 0.8);
        c.g.scale.set(1, c.hp === 2 ? 0.94 : 0.85, 1);    // the top is knocked down a little each time
        if (!c.glow) { c.glow = cracks(new V(0, 0, 0), 4, 2.4, '#ff4a2a', 0.1, c.g); c.glow.rotation.x = Math.PI / 2; c.glow.position.set(0, 2.4, c.piece === 'coverrack' ? 1.0 : 1.75); }
        void ch;
      } else {
        // it breaks: the piece goes and its chunks fly
        c.g.visible = false;
        const pre = c.piece + '_c';
        for (let i = 0; i < 6; i++) {
          const pc = S.pieces[pre + i]; if (!pc) continue;
          v3.copy(pc.at).applyEuler(c.g.rotation); toWorld(v4.copy(c.g.position).add(v3), v3);
          chunk(pre + i, v3, v4.copy(v3).sub(B().root.position).setY(0).normalize().multiplyScalar(rnd(3, 7)).setY(rnd(3, 7)), new V(rnd(-3, 3), rnd(-3, 3), rnd(-3, 3)), 3.2);
        }
        puff(v1.setY(1), 14, 3.5, 4, '#6a5f58', 4, 2.6);
      }
    }
    function coverTick(t, dt) {
      const b = B();
      for (let i = ducks.length - 1; i >= 0; i--) {
        const d = ducks[i];
        if (t > d.t1 + 0.6 || d.x.cut) { ducks.splice(i, 1); continue; }
        // in over 0.45 s, out over 0.5 s after the hit
        const k = smooth((t - d.t0) / 0.45) * (1 - smooth((t - d.t1) / 0.5));
        toWorld(d.piece.g.position, v1);
        v2.copy(v1).sub(b.root.position).setY(0).normalize();           // from the boss through the piece
        v3.set(v2.z, 0, -v2.x);
        d.slots.forEach((s, j) => {
          const p = b.raidPos[s]; if (!p) return;
          v4.copy(v1).addScaledVector(v2, 2.4 + (j % 2) * 1.2).addScaledVector(v3, (j - 1.5) * 1.3); v4.y = 1.5;
          p.lerp(v4, k);
        });
        if (d.slots[0] === b.RAID) b.aim.copy(v1).setY(2.2).lerp(b.homePos[b.RAID], 1 - k);
        if (!d.hit && t >= d.x.h) { d.hit = true; coverHit(d.piece, v1.clone().addScaledVector(v2, -1.2).setY(2.6)); if (b.shake) b.shake(0.35); }
      }
    }

    // ---------- climb ----------
    const climbs = [];     // { slots, ruin, t0, t1, shot }
    function ruinFor(centre) {
      const f = S.built[S.env]; if (!f) return null;
      let best = null, bd = 1e9;
      for (const r of f.climbs) { if (!r.g.visible) continue; toWorld(r.g.position, v1); const d = v1.distanceTo(centre); if (d < bd) { bd = d; best = r; } }
      return bd < 22 ? best : null;
    }
    // your bot (or a flank squad) goes up onto the nearest ruin and stays for ms
    function climb(slots, ms = 8000) {
      const b = B(); slots = slots || [b.RAID];
      const ruin = ruinFor(b.homePos[slots[0]]); if (!ruin) return false;
      if (climbs.some(c => c.slots[0] === slots[0])) return false;
      const t = b.nowS();
      climbs.push({ slots, ruin, t0: t, t1: t + ms / 1000, ring: null });
      if (slots[0] === b.RAID) snd('climb');
      return true;
    }
    const goldRing = () => { const m = new THREE.Mesh(S.keep(new THREE.RingGeometry(1.2, 1.45, 48).rotateX(-Math.PI / 2)), addMat('#ffc46b', 2, 0.9)); fx.add(m); return m; };
    function climbTick(t) {
      const b = B();
      for (let i = climbs.length - 1; i >= 0; i--) {
        const c = climbs[i];
        if (t > c.t1 + 0.8) { if (c.ring) { fx.remove(c.ring); } climbs.splice(i, 1); continue; }
        // up in a 0.7 s arc, down in a 0.6 s hop at the end
        const up = smooth((t - c.t0) / 0.7), dn = smooth((t - c.t1) / 0.6), k = up * (1 - dn);
        toWorld(v1.copy(c.ruin.g.position).setY(c.ruin.top + 0.05), v1);
        c.slots.forEach((s, j) => {
          const p = b.raidPos[s]; if (!p) return;
          const top = v4.copy(v1).add(v3.set((j % 2 ? 1 : -1) * 1.1 * (j > 0), 2.3, (j > 1 ? 1.1 : 0)));
          const h = Math.sin(Math.min(up, 1) * Math.PI) * 3 * (1 - dn) + Math.sin(dn * Math.PI) * 1.5;
          p.lerp(top, k); p.y += h;
        });
        if (c.slots[0] === b.RAID) {
          if (!c.ring) c.ring = goldRing();
          c.ring.position.copy(v1).setY(v1.y + 0.04); c.ring.visible = k > 0.5;
        }
      }
    }
    function climbing() { const b = B(); return climbs.some(c => c.slots[0] === b.RAID && b.nowS() < c.t1); }
    // the height shot: a heavy gold bolt from your bot down at the core (boss.js calls this on the first boosted word)
    const shots = [];
    function heightShot() {
      const b = B(); if (!climbing()) return;
      const from = v1.copy(b.raidPos[b.RAID]).setY(b.raidPos[b.RAID].y + 0.3), to = b.core(v2);
      const d = v3.subVectors(to, from), len = d.length();
      const g = new THREE.Group();
      for (const [r, k, op] of [[0.12, 3, 1], [0.35, 1.4, 0.5], [0.8, 0.8, 0.18]]) g.add(new THREE.Mesh(S.keep(new THREE.CylinderGeometry(r, r, len, 10, 1, true)), addMat('#ffc46b', k, op)));
      g.position.copy(from).addScaledVector(d, 0.5); g.quaternion.setFromUnitVectors(v4.set(0, 1, 0), d.normalize());
      fx.add(g); shots.push({ g, t: 0 }); snd('height');
      flare(to, '#ffc46b', 6); spray(to, d.clone().negate(), 60, 0.7, 8);
    }

    // ---------- the thrown slab ----------
    // A block attack of kind 'toss'. Its parts on the attack's clock: torn up (0 to 0.25 of the wind-up), lifted
    // overhead (to the hold), thrown in the strike (lands on the hit). Answered, it lands beside the squad.
    const tosses = new Map();   // x.id -> { slab, crater, from, to, landed }
    function tossTick(t, dt) {
      const b = B();
      for (const x of b.evs) {
        if (x.type !== 'slam' || x.kind !== 'toss' || t < x.s) continue;
        let o = tosses.get(x.id);
        if (!o) {
          // the spot in front of it where the slab comes out of the floor
          v1.set(Math.sin(b.root.rotation.y), 0, Math.cos(b.root.rotation.y));
          const at = b.root.position.clone().addScaledVector(v1, 6).setY(0);
          o = { x, slab: S.mesh(S.env === 'roof' ? 'slab' : 'slab'), from: at, landed: false, t0: t };
          o.slab.scale.setScalar(1.25); fx.add(o.slab);
          // the crater stays in the place (its frame), the cracks with it
          const ce = toEnv(at, new V()); const cg = S.mesh('crater'); cg.position.copy(ce).setY(S.env === 'vault' ? -0.3 : 0.02); cg.scale.setScalar(1.2);
          const host = S.groups[S.env]; if (host) { host.add(cg); craters.push(cg); while (craters.length > 6) { const old = craters.shift(); if (old.parent) old.parent.remove(old); } }
          if (host) { const cr = cracks(new V(ce.x, S.env === 'vault' ? -0.3 : 0, ce.z), 8, 6, '#ff4a2a', 0.13, host); craters.push(cr); }
          puff(at, 10, 3, 2.5, S.env === 'vault' ? '#bcd8e0' : '#7a6f64', 3.2, 2);
          if (!x.side) snd('tear');
          if (S.env === 'vault' && S.water.ring) S.water.ring(ce.x, ce.z, b.nowS(), 1.2);
          tosses.set(x.id, o);
        }
        const H = x.h, sAt = H - 0.18, holdAt = sAt - 0.32, w = (t - x.s) / Math.max(0.2, holdAt - x.s);
        b.fist(0, v2); b.fist(1, v3); const hands = v2.add(v3).multiplyScalar(0.5);
        if (t < sAt) {
          // torn up and lifted: from the floor to between the fists, overhead
          const lift = smooth(w / 0.6);
          o.slab.position.copy(o.from).lerp(v4.copy(hands).setY(hands.y + 1.6), lift); o.slab.position.y += (1 - lift) * 0.4;
          o.slab.rotation.set(-0.4 * lift, b.root.rotation.y, Math.sin(t * 3) * 0.05 * lift);
          o.fromT = o.slab.position.clone();
        } else if (!o.landed) {
          // thrown: an arc to the squad, or beside it if answered
          if (!o.to) {
            const tgt = x.side ? x.at : b.homePos[b.RAID];
            o.to = new V(tgt.x, 0.5, tgt.z);
            if (x.blocked || x.outcome === 'block' || x.outcome === 'dodge') { v4.copy(o.to).sub(b.root.position).setY(0).normalize(); o.to.add(v1.set(v4.z, 0, -v4.x).multiplyScalar(rnd(4.5, 6) * (Math.random() < 0.5 ? -1 : 1))); o.dodged = true; }
            o.ts = t;
            if (!x.side) snd('throw');
          }
          const u = clamp((t - o.ts) / Math.max(0.12, H - o.ts + 0.12), 0, 1);
          o.slab.position.copy(o.fromT).lerp(o.to, u); o.slab.position.y += Math.sin(u * Math.PI) * 4;
          o.slab.rotation.x -= dt * 6; o.slab.rotation.z += dt * 2;
          if (u >= 1) land(o);
        }
      }
      for (const [id, o] of tosses) if (!b.evs.includes(o.x)) { if (!o.landed) { fx.remove(o.slab); } tosses.delete(id); }
    }
    const craters = [];
    function land(o) {
      o.landed = true; fx.remove(o.slab);
      const p = o.to, b = B();
      for (let i = 0; i < 5; i++) chunk('slab_c' + i, v1.copy(p).add(v2.set(rnd(-1, 1), 0.6, rnd(-1, 1))), v3.set(rnd(-5, 5), rnd(3, 7), rnd(-5, 5)), new V(rnd(-4, 4), rnd(-4, 4), rnd(-4, 4)), 2.6, 1.2);
      puff(p, 12, 3.5, 3, S.env === 'vault' ? '#cfe6ee' : '#7a6f64', 3.6, 2.4);
      spray(v1.copy(p).setY(0.6), v2.set(0, 1, 0), 70, 1, 10);
      if (S.env === 'vault' && S.water.ring) { toEnv(p, v3); S.water.ring(v3.x, v3.z, b.nowS(), 1.6); }
      if (!o.x.side) snd(S.env === 'vault' ? 'splash' : 'slab');
      if (b.shake) b.shake(o.dodged ? 0.35 : 0.7);
      // answered: your bot (or the flank squad) rolls clear the moment it lands
      if (o.dodged && !o.x.side) dodges.push({ t0: b.nowS() - 0.35, slots: SQUADS()[0], dir: v4.copy(p).sub(b.homePos[b.RAID]).setY(0).normalize().negate().clone() });
    }
    const dodges = [];
    function dodgeTick(t) {
      const b = B();
      for (let i = dodges.length - 1; i >= 0; i--) {
        const d = dodges[i], u = (t - d.t0) / 0.9;
        if (u > 1) { dodges.splice(i, 1); continue; }
        const k = Math.sin(clamp(u, 0, 1) * Math.PI) * 2.6;
        d.slots.forEach(s => { const p = b.raidPos[s]; if (p) p.addScaledVector(d.dir, k); });
      }
    }

    // ---------- the flank squads use the place too ----------
    function flankTick(t) {
      const b = B();
      for (const x of b.evs) {
        if (!x.side || x.wbDone || t < x.s) continue;
        x.wbDone = true;
        const slots = SQUADS()[x.side] || SQUADS()[1];
        if (BEAMS.has(x.kind) && x.outcome !== 'hit') duck(slots, x);
        // before a big one a flank squad sometimes takes the height instead
        else if (x.kind === 'slam' && Math.random() < 0.35) climb(slots, (x.h - t + 1.5) * 1000);
      }
    }

    // ---------- transitions ----------
    // trans: { kind: 'fall' | 'rise', from, to, t0 }
    let trans = null, ownFog = false;
    const sceneFog = { c: new THREE.Color(), near: 0, far: 0 };
    function transition(from, to, t0) {
      const fe = S.LOOKS[from].env, te = S.LOOKS[to].env;
      if (fe === te) { S.look(to); return false; }
      const kind = te === 'vault' ? 'fall' : 'rise';
      S.setHold(true);
      trans = { kind, from, to, fe, te, t0, ready: false, swapped: false, slabs: [], cracks: null };
      S.preload(to).then(() => { if (trans) trans.ready = true; });
      return true;
    }
    function transTick(t, dt) {
      if (!trans) return;
      const b = B(), T = trans, u = t - T.t0, G = S.groups;
      const from = G[T.fe], to = G[T.te];
      // the old place shows until the swap; the new one is placed below (fall) or above (rise) and rushes in
      const DROP = 31, RISE = 26;
      if (T.kind === 'fall') {
        if (u < 1.25) {
          // it rises up and hammers the floor: red cracks race out from under it
          if (!T.cracks && from) { T.cracks = cracks(toEnv(v1.copy(b.root.position).setY(0), new V()).setY(0), 16, 24, '#ff3a2a', 0.22, from); }
          if (T.cracks) growCracks(T.cracks, 26 * smooth((u - 0.3) / 0.9));
          if (b.shake) b.shake(0.15 + 0.3 * u);
        } else if (!T.broke) {
          T.broke = true;
          if (from && from.userData.floor) { from.userData.floor.visible = false; from.userData.holed.visible = true; (from.userData.bits || []).forEach(x => { x.visible = false; }); }
          if (T.cracks) { T.cracks.parent.remove(T.cracks); T.cracks = null; }
          const f = S.built[T.fe]; if (f) { f.cover.forEach(c => { c.g.visible = false; }); f.climbs.forEach(c => { c.g.visible = false; }); }
          // the floor breaks into slabs that fall with the raid
          for (let i = 0; i < 18; i++) {
            const a = rnd(0, 6.28), r = Math.sqrt(Math.random()) * (S.HOLE_R - 1.5);
            T.slabs.push(chunk(i % 3 ? 'slab' : 'slab_c' + (i % 5), v1.set(Math.sin(a) * r, -rnd(0, 2), Math.cos(a) * r + 2), v2.set(rnd(-1, 1), rnd(-2, 1), rnd(-1, 1)), new V(rnd(-1.5, 1.5), rnd(-1.5, 1.5), rnd(-1.5, 1.5)), 6, rnd(0.9, 1.3)));
          }
          puff(v1.set(0, 0.5, 2), 20, 12, 3, '#6f665c', 4, 3);
          if (b.shake) b.shake(1);
          if (to) { to.visible = true; to.position.y = -DROP; }
        }
        if (u >= 1.25 && to) {
          // the fall: the world rushes up past the raid (gravity), then the vaults' water meets it
          const fu = clamp((u - 1.25) / 3.2, 0, 1), y = DROP * easeIn(fu);
          if (from) from.position.y = y;
          to.position.y = -DROP + y;
          if (fu >= 1 && !T.swapped) {
            T.swapped = true; to.position.y = 0;
            S.setHold(false); S.look(T.to);
            if (from) { from.position.y = 0; }
            // splashdown
            if (S.water.ring) { S.water.ring(0, 0, b.nowS(), 2.2); S.water.ring(6, 8, b.nowS() + 0.2, 1.2); S.water.ring(-7, 5, b.nowS() + 0.1, 1.2); }
            spray(v1.set(0, 0.3, 0), v2.set(0, 1, 0), 220, 0.5, 14, 1.4);
            puff(v1.set(0, 0.5, 0), 26, 10, 3, '#cfe6ee', 4, 3);
            if (b.shake) b.shake(1);
            T.slabs.forEach(g => { const c = chunks.find(z => z.g === g); if (c) { c.life = c.t + 1.2; } });
          }
        }
      } else {
        // the rise: it roars, then bursts upward; the raid is pulled up in its wake
        if (u > 0.9 && !T.up) {
          // the shaft's broken floor and rubble streams down past the raid as it's carried up
          for (let i = 0; i < 22; i++) { const a = rnd(0, 6.28), r = rnd(4, S.HOLE_R + 2); chunk(i % 3 ? 'slab_c' + (i % 5) : 'slab', v1.set(Math.sin(a) * r, rnd(8, 30), Math.cos(a) * r), v2.set(0, -rnd(18, 30), 0), new V(rnd(-2, 2), rnd(-2, 2), rnd(-2, 2)), 3.2, rnd(0.8, 1.4)); }
          T.up = true; if (to) { to.visible = true; to.position.y = RISE; } puff(v1.set(0, 0.5, 0), 20, 8, 3, S.env === 'vault' ? '#cfe6ee' : '#6f665c', 4, 2.5); if (b.shake) b.shake(0.8); }
        if (T.up && to) {
          const fu = clamp((u - 0.9) / 3.4, 0, 1), y = RISE * smooth(fu);
          if (from) from.position.y = -y;
          to.position.y = RISE - y;
          if (fu >= 1 && !T.swapped) {
            T.swapped = true; to.position.y = 0;
            S.setHold(false); S.look(T.to);
            puff(v1.set(0, 0.5, 0), 22, 10, 3, '#6f665c', 4, 3);
            spray(v1.set(0, 0.3, 0), v2.set(0, 1, 0), 120, 0.7, 10, 1);
            if (b.shake) b.shake(0.9);
          }
        }
      }
      if (u > TRANS + 0.3) { if (!T.swapped) { S.setHold(false); S.look(T.to); } trans = null; }
    }
    // boss poses through a transition: hunched with both fists up, then the pound; or braced, then thrown up
    function poses(L, t) {
      if (!trans) return;
      const u = t - trans.t0;
      if (trans.kind === 'fall') {
        if (u < 1.0) L.push(['hunch', smooth(u / 0.6)], ['hunch_body', smooth(u / 0.5)]);
        else if (u < 1.9) { const k = smooth((u - 1.0) / 0.2); L.push(['hunch', 1 - k], ['pound', k], ['pound_body', k]); }
        else if (u < 4.5) L.push(['pound', 1 - smooth((u - 1.9) / 1.5)], ['reel', 0.4]);
        else if (u < 6) L.push(['kneel', Math.sin(clamp((u - 4.45) / 1.5, 0, 1) * Math.PI)]);
      } else {
        if (u < 0.9) L.push(['brace', smooth(u / 0.5)], ['roar', smooth((u - 0.5) / 0.4)]);
        else if (u < 4.5) L.push(['summon', smooth((u - 0.9) / 0.3) * (1 - smooth((u - 3.8) / 0.7))], ['summon_body', 0.8]);
        else if (u < 6) L.push(['roar', Math.sin(clamp((u - 4.3) / 1.6, 0, 1) * Math.PI)]);
      }
    }
    // the cutscene's camera: three shots, each a moving camera, the raid always in frame. The wide shots sit in the
    // gap between the cover pieces (the place's angle 0, wherever the orbit has turned it); the shot of the fall or the
    // rise is inside the hole, so the floor's broken edge streams past the frame instead of through the camera.
    function camera(t, cam) {
      if (!trans) return false;
      const b = B(), u = t - trans.t0, g = env.rotation.y, R = b.root.position;
      const at = (ang, r, y) => cam.position.set(Math.sin(g + ang) * r, y, Math.cos(g + ang) * r);
      if (trans.kind === 'fall') {
        if (u < 1.25) { const k = smooth(u / 1.25); at(0.12, 26 - 3 * k, 2.2 + 0.3 * k); cam.lookAt(R.x, 9 - 1.5 * k, R.z); cam.fov = 46; }
        else if (u < 4.45) { const k = (u - 1.25) / 3.2; at(0.35, 7, 15 - 2 * k); cam.lookAt(R.x * 0.4, -4 - 4 * k, R.z * 0.4 + 1); cam.fov = 64; }   // from above, down the hole with them
        else { const k = smooth((u - 4.45) / 1.55); at(0.1, 25 + 2 * k, 2.6 + 0.8 * k); cam.lookAt(0, 6.5 + k, -1); cam.fov = 50; }
      } else {
        if (u < 0.9) { const k = smooth(u / 0.9); at(0.12, 25 - 2 * k, 3); cam.lookAt(R.x, 10 + k, R.z); cam.fov = 46; }
        else if (u < 4.3) { const k = (u - 0.9) / 3.4; at(0.6, 9.5, 1.2 + 1.5 * k); cam.lookAt(R.x * 0.3, 15 + 3 * k, R.z * 0.3); cam.fov = 68; }
        else { const k = smooth((u - 4.3) / 1.7); at(0.1, 27 + 2 * k, 5.5 - k); cam.lookAt(0, 9.5, 0); cam.fov = 50; }
      }
      return true;
    }
    // through the fall the bots drift and tumble a little against the world rushing up; in the rise they trail the boss
    function transRaid(t) {
      if (!trans) return;
      const b = B(), u = t - trans.t0, k = trans.kind === 'fall' ? smooth((u - 1.25) / 0.6) * (1 - smooth((u - 4.2) / 0.4)) : smooth((u - 0.9) / 0.6) * (1 - smooth((u - 4.0) / 0.4));
      if (k <= 0) return;
      for (let i = 0; i < b.raidPos.length; i++) {
        const p = b.raidPos[i]; if (!p) continue;
        p.y += k * (trans.kind === 'fall' ? 1.4 * Math.sin(u * 2.2 + i * 1.7) - 0.8 : -1.5 + 0.8 * Math.sin(u * 2 + i));
        p.x += k * 0.6 * Math.sin(u * 1.3 + i * 2.3); p.z += k * 0.6 * Math.cos(u * 1.1 + i * 1.9);
      }
    }
    function busy() { return !!trans; }

    // ---------- the roof coming apart (Kernel panic) ----------
    // From 60 s into the phase the boundary closes in by 2.5 m every 15 s (WorldBossRules.collapseAt gives
    // the times, so every raider sees the same); pieces past it break away and fall, cover and climbs with them.
    let collapse = null;
    function setCollapse(info) { collapse = info; }   // { n: steps so far, next: s until the next } or null
    let lastSteps = 0;
    function collapseTick(t) {
      if (S.env !== 'roof' || !collapse || S.cur !== 4) { lastSteps = 0; return; }
      const L = S.LOOKS[4], n = collapse.n, shrink = Math.min(14, n * 2.5);
      S.DIG.uDig.value.x = L.dig[0] - shrink; S.DIG.uDig.value.y = L.dig[1] - shrink;
      if (n > lastSteps) {
        lastSteps = n;
        const r = L.dig[0] - shrink, f = S.built.roof;
        if (f) for (const c of [...f.cover, ...f.climbs]) { toWorld(c.g.position, v1); if (c.g.visible && v1.length() > r - 1) { c.g.visible = false; c.hp = 0; for (let i = 0; i < 3; i++) chunk('slab_c' + i, v1.clone().setY(2), v2.set(rnd(-2, 2), rnd(1, 3), rnd(-2, 2)), new V(rnd(-2, 2), rnd(-2, 2), rnd(-2, 2)), 4); } }
        const B0 = B(); if (B0.shake) B0.shake(0.5);
        snd('collapse');
        for (let i = 0; i < 8; i++) { const a = rnd(0, 6.28); chunk(['slab', 'slab_c0', 'slab_c1'][i % 3], v1.set(Math.sin(a) * (r + 4), 0, Math.cos(a) * (r + 4)), v2.set(Math.sin(a) * 2, rnd(-1, 1), Math.cos(a) * 2), new V(rnd(-2, 2), rnd(-2, 2), rnd(-2, 2)), 5, rnd(1, 1.6)); }
      }
      // between steps, small pieces keep breaking off the edge
      if (!reduce && Math.random() < 0.02) { const a = rnd(0, 6.28), r = S.DIG.uDig.value.x + 4; chunk('slab_c' + Math.floor(rnd(0, 5)), v1.set(Math.sin(a) * r, 0, Math.cos(a) * r), v2.set(0, rnd(-1, 0), 0), new V(rnd(-2, 2), rnd(-2, 2), rnd(-2, 2)), 4, rnd(0.6, 1)); }
    }

    // ---------- pieces in the way of the camera turn to code ----------
    // A cover piece or a ruin standing between the camera and your bot or the boss's core is drawn as its glowing
    // edges for as long as it's in the way (the stage's own real-to-code look), so it never hides the fight.
    const ghostMat = S.keep(new THREE.LineBasicMaterial({ color: C('#3ee6ff', 0.8), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    function ghostTick() {
      const f = S.built[S.env]; if (!f || trans) return;
      const b = B(), cam = ctx.camera, cp = cam.position;
      ghostMat.color.set(S.LOOKS[S.cur].b).multiplyScalar(0.7);
      const you = b.raidPos[b.RAID], core = b.core(v4);
      for (const c of [...f.cover, ...f.climbs]) {
        if (!c.g.visible && !c.ghost) continue;
        toWorld(c.g.position, v1);
        const rad = c.piece === 'coverrack' ? 4.2 : c.piece === 'coverpillar' ? 2.6 : 5;
        let block = false;
        for (const tgt of [you, core]) {
          v2.subVectors(tgt, cp); const L = v2.length(); v2.normalize();
          v3.subVectors(v1, cp); const along = v3.dot(v2);
          if (along < 2 || along > L - 1.5) continue;
          v3.addScaledVector(v2, -along); v3.y = 0;
          if (v3.length() < rad) { block = true; break; }
        }
        if (block && !c.ghost) {
          c.ghost = c.ghost || null;
          if (!c.lines) { c.lines = S.edges(c.g.name, ghostMat); c.g.add(c.lines); }
          c.g.children.forEach(m => { if (m !== c.lines && m.isMesh) m.visible = false; }); c.lines.visible = true; c.ghost = true;
        } else if (!block && c.ghost) {
          c.g.children.forEach(m => { if (m.isMesh) m.visible = true; }); if (c.lines) c.lines.visible = false; c.ghost = false;
        }
      }
    }

    // ---------- every frame ----------
    function tick(t, dt) {
      const b = B(); if (!b) return;
      // pooled things
      for (const s of puffs) if (s.on) { s.t += dt; const u = s.t / s.life; if (u >= 1) { s.on = false; s.sp.visible = false; continue; } s.sp.position.addScaledVector(s.v, dt); s.v.multiplyScalar(1 - dt * 0.8); s.sp.scale.setScalar(s.size * (0.6 + u)); s.sp.material.opacity = 0.26 * (1 - u) * Math.min(1, u * 6); }
      for (let k = 0; k < SPK; k++) if (spkLife[k] > 0) { spkLife[k] -= dt; spkV[k * 3 + 1] -= 14 * dt; for (let j = 0; j < 3; j++) spkPos[k * 3 + j] += spkV[k * 3 + j] * dt; if (spkLife[k] <= 0) spkPos[k * 3 + 1] = -999; }
      spkGeo.attributes.position.needsUpdate = true;
      for (let i = chunks.length - 1; i >= 0; i--) {
        const c = chunks[i]; c.t += dt;
        if (c.t > c.life) { fx.remove(c.g); chunks.splice(i, 1); continue; }
        if (!(trans && T_HOLD(c))) c.v.y -= 16 * dt;
        c.g.position.addScaledVector(c.v, dt); c.g.rotation.x += c.w.x * dt; c.g.rotation.y += c.w.y * dt; c.g.rotation.z += c.w.z * dt;
        const floorY = S.env === 'roof' && c.g.position.length() > (S.DIG.uDig.value.x + 3) ? -999 : S.env === 'vault' ? -0.6 : 0.3;
        if (c.g.position.y < floorY && !trans) { c.g.position.y = floorY; c.v.multiplyScalar(0.35); c.v.y = Math.abs(c.v.y) * 0.25; c.w.multiplyScalar(0.5); }
        const fade = clamp((c.life - c.t) / 0.6, 0, 1); c.g.scale.setScalar(c.s * (0.3 + 0.7 * fade));
      }
      for (let i = keepFx.length - 1; i >= 0; i--) { const e = keepFx[i]; e.t += dt; const u = e.t / e.life; if (u >= 1) { fx.remove(e.o); keepFx.splice(i, 1); continue; } e.o.material.opacity = 0.8 * (1 - u); e.o.scale.multiplyScalar(1 + dt * e.grow); }
      for (let i = shots.length - 1; i >= 0; i--) { const s = shots[i]; s.t += dt; if (s.t > 0.35) { fx.remove(s.g); shots.splice(i, 1); continue; } s.g.children.forEach(m => { m.material.opacity *= 0.88; }); }
      if (!trans) { flankTick(t); tossTick(t, dt); collapseTick(t); }
      if (!S.dbg.cam) ghostTick();
      transTick(t, dt);
    }
    const T_HOLD = c => trans && trans.slabs.includes(c.g) && !trans.swapped;   // the floor's slabs fall with the raid
    // after flight.update and before the bots are drawn: cover, climbs and dodges move the squads
    function raid(t) { if (trans) { transRaid(t); return; } coverTick(t, 0); climbTick(t); dodgeTick(t); }

    // ---------- stills for Gid (set pieces held still; tools/wb/stills.py) ----------
    const X = new THREE.Group(); env.add(X);
    function reset() { clear(); S.dbg.cam = null; S.dbg.bot = null; S.dbg.poses = []; S.dbg.boss = null; }
    function clear() {
      while (X.children.length) X.remove(X.children[0]);
      for (const k in S.built) { S.built[k].cover.forEach(c => { c.g.visible = true; c.g.scale.set(1, 1, 1); }); S.built[k].climbs.forEach(c => { c.g.visible = true; }); }
      for (const k in S.groups) S.groups[k].position.set(0, 0, 0);
      const h = S.groups.hall; if (h && h.userData.floor) { h.userData.floor.visible = true; h.userData.holed.visible = false; (h.userData.bits || []).forEach(x => { x.visible = true; }); }
    }
    function beamMesh(a, b, col, r) {
      const g = new THREE.Group(), d = new V().subVectors(b, a), len = d.length();
      for (const [rr, k, op] of [[r * 0.35, 3, 1], [r, 1.4, 0.5], [r * 2.2, 0.8, 0.18]]) g.add(new THREE.Mesh(S.keep(new THREE.CylinderGeometry(rr, rr, len, 12, 1, true)), addMat(col, k, op)));
      g.position.copy(a).addScaledVector(d, 0.5); g.quaternion.setFromUnitVectors(new V(0, 1, 0), d.normalize());
      X.add(g); return g;
    }
    const still = name => {
      clear();
      const b = B(), f = S.built[S.env];
      const stills = {
        cover() {
          const c = f.cover[1], a = c.a, Rv = new V(Math.sin(a), 0, Math.cos(a)), Pv = new V(Math.cos(a), 0, -Math.sin(a));
          const front = Rv.clone().multiplyScalar(S.COVER_R - 1.2).setY(2.6);
          b.kit.bones.head.getWorldPosition(v1); v1.y -= 0.6;
          beamMesh(v1, front, '#ff3a3a', 0.55);
          const fl = new THREE.Sprite(S.keep(new THREE.SpriteMaterial({ map: S.softTex, color: C('#ff5a3a', 2), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false }))); fl.position.copy(front); fl.scale.setScalar(7); X.add(fl);
          c.g.scale.set(1, 0.94, 1);
          const cr = S.mesh('coverrack_c4'); cr.position.copy(Rv).multiplyScalar(S.COVER_R).add(Pv.clone().multiplyScalar(2.2)).setY(5.6); cr.rotation.set(0.6, 1.2, 0.4); X.add(cr);
          spray(front, Pv.clone().multiplyScalar(0.8).setY(0.6), 90, 0.6, 7, 3);
          S.dbg.bot = { p: Rv.clone().multiplyScalar(S.COVER_R + 2.6).setY(-0.85), ry: a + Math.PI, rx: -0.25 };
          S.dbg.cam = { p: Rv.clone().multiplyScalar(S.COVER_R + 8).addScaledVector(Pv, -7.5).setY(3.8), l: Rv.clone().multiplyScalar(S.COVER_R - 5).setY(5.6), fov: 52 };
          S.dbg.poses = [['beam', 1], ['beam_body', 1]];
        },
        climb() {
          const c = f.climbs[0], Rv = new V(Math.sin(c.a), 0, Math.cos(c.a)), Pv = new V(Math.cos(c.a), 0, -Math.sin(c.a));
          const top = c.g.position.clone().setY(c.top);
          S.dbg.bot = { p: top.clone(), ry: Math.atan2(-top.x, -top.z), rx: 0.15 };
          const ring = goldRing(); fx.remove(ring); ring.position.copy(top).setY(top.y + 0.06); X.add(ring);
          const home = new V(top.x * 0.5, 2.3, top.z * 0.5);
          const cv = new THREE.CatmullRomCurve3([home, new V((home.x + top.x) / 2, top.y + 5.5, (home.z + top.z) / 2), top.clone().setY(top.y + 2.3)]);
          X.add(new THREE.Mesh(S.keep(new THREE.TubeGeometry(cv, 48, 0.07, 8, false)), addMat('#ffc46b', 1.6, 0.5)));
          b.kit.bones.chest.getWorldPosition(v2);
          beamMesh(top.clone().setY(top.y + 2.6), v2, '#ffc46b', 0.32);
          spray(v2, new V(top.x, 2, top.z).normalize(), 60, 0.7, 6, 3);
          S.dbg.cam = { p: c.g.position.clone().addScaledVector(Rv, 11).addScaledVector(Pv, 6).setY(1.8), l: c.g.position.clone().multiplyScalar(0.45).setY(8.2), fov: 56 };
          S.dbg.poses = [['reel', 0.6]];
        },
        toss() {
          const cg = S.mesh('crater'); cg.position.set(-2.5, 0.02, 5.5); cg.scale.setScalar(1.2); X.add(cg);
          X.add(cracks(new V(-2.5, 0, 5.5), 8, 6, '#ff4a2a', 0.13, X));
          const SP = new V(-1.5, 11, 11), sl = S.mesh('slab'); sl.position.copy(SP); sl.rotation.set(0.7, 0.4, 0.5); sl.scale.setScalar(1.25); X.add(sl);
          b.fist(1, v1);
          const cv = new THREE.CatmullRomCurve3([v1.clone(), new V((v1.x + SP.x) / 2, SP.y + 2.5, (v1.z + SP.z) / 2), SP.clone()]);
          X.add(new THREE.Mesh(S.keep(new THREE.TubeGeometry(cv, 48, 0.22, 8, false)), addMat('#ff7a4a', 1.4, 0.3)));
          for (let i = 0; i < 4; i++) { const g = S.mesh('slab_c' + i); g.position.copy(SP).add(new V(rnd(-2, 3), rnd(-3, 1), rnd(-5, -1))); g.rotation.set(rnd(0, 3), rnd(0, 3), rnd(0, 3)); g.scale.setScalar(0.5); X.add(g); }
          S.dbg.bot = { p: new V(-3.2, 0, 17.5), ry: Math.PI + 0.4, rz: 0.5 };
          S.dbg.cam = { p: new V(-7, 6.5, 33), l: new V(-1, 9.5, 5), fov: 52 };
          S.dbg.poses = [['cast', 1], ['cast_body', 1]];
        },
      };
      if (stills[name]) stills[name]();
    };

    function dispose() { ctx.scene.remove(fx); env.remove(X); }
    return { tick, raid, poses, camera, busy, transition, duck, canCover, climb, climbing, heightShot, setCollapse, still, reset, dispose,
      ownsFog: () => ownFog, BEAMS, TRANS, get trans() { return trans; } };
  }
  return { create, TRANS };
})();
