// Pieces of each Superboss arena that the fight knocks over (Gid, 3 Dec 2026: "Let environment be interactive
// with bosses and bots using it for various events"). Plan: claude/stormtyper-arenas-plan.md.
//
//   Kernel Hydra    drowned server racks standing in the flooded pit; they fall into the water with a splash and sink
//   The Compiler    robot arms and parts bins on the build hall floor; they crash down and stay there
//   Packet Leviathan relay masts standing out of the sea; they topple in with a splash and go under
//
// Each stands outside the ring the bots fly on, so nothing gets in their way. react('slam') when a blow lands on
// Art knocks over the standing piece nearest the front, react('stage') two, react('die') the rest; a blocked
// blow only shakes them. A fallen piece rises again 25 s later, out of the water or up through the floor.
(function () {
  'use strict';
  const SETS = {
    hydra: { water: true, spots: [[-20, -5], [21, -7], [-17.5, -17], [18.5, -18], [-5, -26]] },
    compiler: { water: false, spots: [[-29, -3], [30, -5], [-26, -17], [27, -18], [6, -30]] },
    leviathan: { water: true, spots: [[-27, -2], [28, -4], [-24, -17], [25, -19], [-3, -31]] },
  };

  function create(THREE, K, o) {
    const def = SETS[o.boss];
    const group = new THREE.Group();
    if (!def) return { group, react() {}, later() {}, update() {}, info: () => null };
    const V = THREE.Vector3, G = K.geo;
    const pal = o.pal;
    const solidMat = K.armor({ color: '#161b20', seam: '#39ff88', seamK: 0.5, rimK: 0.15, metal: 0.6, rough: 0.55, scale: 1.4, density: 0.4 });
    const glowMat = K.glow('#39ff88', 1.6);
    const pieces = [];
    const v1 = new V(), v2 = new V();

    // the shapes, each standing on its own base point (y 0 is the floor or the water)
    function shape(i) {
      const s = [], l = [];
      if (o.boss === 'hydra' && i < 2) {
        // a catwalk on two legs over the coolant, rails and a lit edge; a slam brings it down into the water
        s.push([G.cbox(8, 0.3, 1.8, 0.05), [0, 3.2, 0], [0, 0, 0]]);
        for (const x of [-3.2, 3.2]) s.push([G.cbox(0.4, 4.6, 0.4, 0.05), [x, 0.9, 0], [0, 0, 0]]);
        for (const z of [-0.85, 0.85]) { s.push([G.cbox(8, 0.08, 0.08, 0.02), [0, 4.2, z], [0, 0, 0]]); for (let x = -3.6; x <= 3.6; x += 1.8) s.push([G.cbox(0.08, 1, 0.08, 0.02), [x, 3.7, z], [0, 0, 0]]); }
        l.push([G.cbox(8, 0.06, 0.06, 0.01), [0, 3.36, 0.9], [0, 0, 0]], [G.cbox(8, 0.06, 0.06, 0.01), [0, 3.36, -0.9], [0, 0, 0]]);
        return { s, l, depth: 1.8, h: 4.2, sink: 2.4 };
      }
      if (o.boss === 'hydra') {
        const h = 8 + (i % 3) * 2.2;
        s.push([G.cbox(3, h, 2.4, 0.12), [0, h / 2 - 1.4, 0], [0, 0, 0]]);
        for (let k = 0; k < 6; k++) l.push([G.cbox(2.2, 0.08, 0.05, 0.01), [0, 0.2 + k * (h / 7), 1.22], [0, 0, 0]]);
        return { s, l, depth: 2.4, h, sink: 1.8 };
      }
      if (o.boss === 'compiler') {
        if (i % 2 === 0) {
          // a robot arm on its stand, the forearm raised
          s.push([G.cbox(3, 1, 3, 0.15), [0, 0.5, 0], [0, 0, 0]], [G.cbox(1.1, 6, 1.1, 0.12), [0, 4, 0], [0, 0, 0]], [G.cbox(5, 0.8, 0.8, 0.1), [1.6, 7.2, 0], [0, 0, 0.5]], [G.cbox(0.9, 0.9, 1.4, 0.1), [3.6, 8.6, 0], [0, 0, 0.5]]);
          l.push([G.cbox(0.06, 5, 0.06, 0.01), [0.57, 4, 0.4], [0, 0, 0]], [G.cbox(0.6, 0.06, 0.06, 0.01), [3.6, 8.1, 0.72], [0, 0, 0.5]]);
          return { s, l, depth: 3, h: 9, sink: 0 };
        }
        // a bin of parts: a box with a lit rim and the parts heaped in it
        s.push([G.cbox(3.4, 2, 2.6, 0.12), [0, 1, 0], [0, 0, 0]]);
        for (let k = 0; k < 5; k++) s.push([G.cbox(0.7, 0.5, 0.7, 0.08), [-1 + (k % 3) * 1, 2.2 + Math.floor(k / 3) * 0.4, -0.4 + (k % 2) * 0.8], [0.3 * k, 0.5 * k, 0]]);
        l.push([G.cbox(3.44, 0.08, 0.06, 0.01), [0, 2, 1.31], [0, 0, 0]]);
        return { s, l, depth: 2.6, h: 3, sink: 0 };
      }
      // the Leviathan's sea: a relay mast, three legs braced together, network lights at the top
      const h = 13 + (i % 2) * 3;
      for (let k = 0; k < 3; k++) { const a = k / 3 * Math.PI * 2; s.push([G.cbox(0.35, h, 0.35, 0.05), [Math.cos(a) * 0.9, h / 2 - 1.5, Math.sin(a) * 0.9], [Math.sin(a) * 0.05, 0, -Math.cos(a) * 0.05]]); }
      for (let y = 0; y < h - 2; y += 2.6) s.push([G.cbox(2.1, 0.18, 2.1, 0.04), [0, y, 0], [0, y, 0]]);
      s.push([G.cbox(1.6, 0.9, 1.6, 0.1), [0, h - 1.2, 0], [0, 0, 0]]);
      l.push([G.cbox(0.4, 0.4, 0.4, 0.05), [0, h - 0.4, 0], [0, 0, 0]], [G.cbox(1.7, 0.08, 1.7, 0.02), [0, h - 1.7, 0], [0, 0, 0]]);
      return { s, l, depth: 2, h, sink: 2.2 };
    }

    def.spots.forEach(([x, z], i) => {
      const sh = shape(i);
      const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = (i * 1.7) % 1 - 0.5;
      const d = new V(x, 0, z + 4).normalize().applyAxisAngle(new V(0, 1, 0), -g.rotation.y);   // away from the boss, in its own frame
      const piv = new THREE.Group(); piv.position.copy(d).multiplyScalar(sh.depth / 2); g.add(piv);
      const inner = new THREE.Group(); inner.position.copy(d).multiplyScalar(-sh.depth / 2); piv.add(inner);
      inner.add(new THREE.Mesh(G.merge(sh.s), solidMat));
      if (sh.l.length) inner.add(new THREE.Mesh(G.merge(sh.l), glowMat));
      group.add(g);
      pieces.push({ g, piv, inner, axis: new V(0, 1, 0).cross(d).normalize(), h: sh.h, sink: sh.sink, t0: -1, down: false, jolt: -9, back: -1, rise: 1 });
    });

    let clock = 0;
    function land(p) {
      p.g.localToWorld(v1.copy(p.piv.position).multiplyScalar(2)).setY(0.3);
      // where the top comes down
      v2.copy(p.piv.position).normalize().multiplyScalar(p.h * 0.8); p.g.localToWorld(v2.add(p.piv.position)).setY(0.3);
      if (def.water) {
        K.fx.shock(v2, '#bfefff', 0.5, 7, 0.9);
        K.fx.burst(v2.setY(0.8), 26, '#d8f6ff', { speed: 7, g: 14, life: 0.9, size: 0.3 });
      } else {
        K.fx.shock(v2, pal ? '#' + pal.a.getHexString() : '#39ff88', 0.4, 5, 0.6);
        K.fx.burst(v2.setY(0.6), 22, '#ffd29a', { speed: 8, g: 12, life: 0.6, size: 0.22 });
      }
      if (o.shake) o.shake(0.25);
      if (o.sfx) o.sfx(def.water ? 'splash' : 'thud');
    }

    function update(t, dt) {
      clock += dt;
      for (let i = queue.length - 1; i >= 0; i--) if (clock >= queue[i].at) { const k = queue[i].kind; queue.splice(i, 1); react(k); }
      if (pal) { glowMat.color.copy(pal.a).multiplyScalar(1.4); if (solidMat.userData.u) solidMat.userData.u.uSeam.value.copy(pal.a).multiplyScalar(0.5); }
      for (const p of pieces) {
        let a = 0, y = 0;
        if (p.t0 >= 0) {
          const u = Math.min(1, (clock - p.t0) / 0.75);
          a = 1.4 * u * u;
          if (u >= 1) {
            const bt = clock - p.t0 - 0.75;
            a -= Math.sin(Math.min(1, bt / 0.35) * Math.PI) * 0.06 * Math.exp(-bt * 3);
            if (!p.down) { p.down = true; land(p); }
            y = -p.sink * Math.min(1, bt / 2.5);   // into the water
            // back up 25 s later: it sinks out of sight, stands up and rises
            if (bt > 25) { p.t0 = -1; p.down = false; p.rise = 0; }
          }
        }
        if (p.rise < 1) { p.rise = Math.min(1, p.rise + dt / 1.6); y = -(1 - p.rise * p.rise * (3 - 2 * p.rise)) * (p.h + 1); a = 0; }
        const ju = clock - p.jolt;
        if (ju >= 0 && ju < 0.6) a += Math.sin(ju * 22) * 0.06 * (1 - ju / 0.6);
        p.piv.quaternion.setFromAxisAngle(p.axis, a);
        p.g.position.y = y;
      }
    }

    // a big attack's landing, on the arena's clock (slow-mo and pauses stretch it with the fight)
    const queue = [];
    function later(kind, secs) { queue.push({ at: clock + secs, kind }); }
    function react(kind) {
      const up = pieces.filter(p => p.t0 < 0 && p.rise >= 1);
      pieces.forEach(p => { p.jolt = clock + Math.random() * 0.12; });
      const fall = n => up.slice(0, n).forEach((p, i) => { p.t0 = clock + i * 0.3; });
      if (kind === 'slam') fall(1);
      if (kind === 'stage') fall(2);
      if (kind === 'die') fall(up.length);
    }
    const info = () => ({ pieces: pieces.length, down: pieces.filter(p => p.t0 >= 0).length, at: pieces.map(p => p.g.position.toArray().map(x => +x.toFixed(1))) });
    return { group, react, later, update, info };
  }
  window.SuperSet = { create, SETS };
})();
