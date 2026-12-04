// SyntaxMeshy: Syntax Error's Meshy model (Gid, 4 Dec 2026) worn on the BossKit skeleton, in place of the
// code-built armour. The model comes cut into pieces by tools/boss-model/fit_syntax.py, one mesh per bone,
// each left where it stands in the model, plus the model's joints (shoulders, elbows, wrists, knuckles, neck,
// hips). fit() moves the skeleton's bones onto those joints, turns each arm segment to hang straight down the
// way the code-built arms do (so the poses in bosskit.js keep their meaning), and pins each piece to its bone.
//
// SyntaxMeshy.fit(THREE, kit, gltfScene, joints, o)   o: { height, floor, hide }
//   height   the model's height in the boss's own units (top of the head to the tail's point)
//   floor    where the tail's point sits, in the boss's own units (0 = the hover point)
//   hide     hide the code-built armour (default true)
// returns { pieces: { name: [meshes] }, joints (in the boss's units), update() after each pose, dispose() }
window.SyntaxMeshy = (() => {
  function fit(THREE, kit, src, J, o = {}) {
    const V = THREE.Vector3, B = kit.bones, g = kit.group;
    const H = o.height || 19, s = H / (J.top[1] - J.tip[1]);
    const oy = (o.floor ?? -1) - J.tip[1] * s;
    const P = k => new V(J[k][0] * s, J[k][1] * s + oy, J[k][2] * s);   // a joint in the group's own space

    // the code-built armour goes; the bones and any glow the game hangs on them stay
    const hidden = [];
    if (o.hide !== false) g.traverse(m => { if ((m.isMesh || m.isLine || m.isPoints || m.isSprite) && m.visible) { m.visible = false; hidden.push(m); } });

    // bind pose: every bone at rest
    const rest = {};
    for (const k in B) { rest[k] = B[k].rotation.clone(); B[k].rotation.set(0, 0, 0); }
    const restTail = kit.tail ? kit.tail.rotation.clone() : null;
    if (kit.tail) kit.tail.rotation.set(0, 0, 0);
    const gm = g.matrix.clone(), gp = g.position.clone(), gq = g.quaternion.clone(), gs = g.scale.clone();
    g.position.set(0, 0, 0); g.quaternion.identity(); g.scale.set(1, 1, 1);
    const upd = () => g.updateMatrixWorld(true);
    const put = (b, p) => { upd(); b.position.copy(b.parent.worldToLocal(p.clone())); };

    // the body: the waist is the pivot for bending over, so hips, spine and chest all sit on it
    kit.rehip(P('hips').y); put(B.spine, P('hips')); put(B.chest, P('hips'));
    put(B.neck, P('neck')); put(B.head, P('neck'));

    // each arm, straightened: shoulder to elbow, elbow to wrist and wrist to knuckles each turned to hang down
    // the -y axis about its own top joint. M[k] carries a piece from the model into the straightened arm.
    const M = {}, down = new V(0, -1, 0);
    for (const k of ['L', 'R']) {
      const pts = [P('shoulder' + k), P('elbow' + k), P('wrist' + k), P('knuckle' + k)];
      const segs = [];
      let acc = new THREE.Matrix4();
      for (let i = 0; i < 3; i++) {
        const a = pts[i].clone().applyMatrix4(acc), b = pts[i + 1].clone().applyMatrix4(acc);
        const q = new THREE.Quaternion().setFromUnitVectors(b.clone().sub(a).normalize(), down);
        if (i === 2 && o.palm) q.premultiply(new THREE.Quaternion().setFromAxisAngle(down, (k === 'R' ? 1 : -1) * o.palm));
        const r = new THREE.Matrix4().makeTranslation(a.x, a.y, a.z).multiply(new THREE.Matrix4().makeRotationFromQuaternion(q)).multiply(new THREE.Matrix4().makeTranslation(-a.x, -a.y, -a.z));
        acc = r.multiply(acc);
        segs.push({ top: a, m: acc.clone(), len: b.distanceTo(a) });
      }
      put(B['sh' + k], segs[0].top); put(B['arm' + k], segs[0].top);
      put(B['fore' + k], segs[1].top); put(B['hand' + k], segs[2].top);
      const knuckle = segs[2].top.clone().add(new V(0, -segs[2].len, 0));
      put(B['claw' + k], knuckle);
      M['arm' + k] = segs[0].m; M['fore' + k] = segs[1].m; M['hand' + k] = segs[2].m; M['claw' + k] = segs[2].m;
    }

    // the pieces: into the group's space (scaled, raised, the arms straightened), then onto their bones
    const where = { head: B.head, chest: B.chest, tail: kit.tail || B.hips, shL: B.shL, shR: B.shR,
      armL: B.armL, armR: B.armR, foreL: B.foreL, foreR: B.foreR, handL: B.handL, handR: B.handR, clawL: B.clawL, clawR: B.clawR };
    const lift = new THREE.Matrix4().makeTranslation(0, oy, 0).multiply(new THREE.Matrix4().makeScale(s, s, s));
    const pieces = {}, keep = [];
    src.updateMatrixWorld(true);
    upd();
    // the shoulder plates ride on a holder that turns half as far as the upper arm, so a raised arm stays
    // under its plate (update() keeps it turned)
    const follow = {};
    for (const k of ['L', 'R']) { const f = new THREE.Group(); B['sh' + k].add(f); follow[k] = f; where['sh' + k] = f; }
    upd();
    // the fingers: a joint group per segment, hung from the hand bone or from the segment before it, at the
    // point where the two meet. update() curls each one about its own axis, toward the palm.
    const fingers = [], fgroup = {}, recorded = { L: null, R: null };
    // a recorded finger's joints as a chain of bones (Mixamo's three per finger, base to tip): the angle, from the hand's
    // line, of the line from the first listed joint to the end of the last, since one piece of the model can cover two
    // or three of them. Bends are toward the palm and never back past straight by more than 10°.
    const LEN = [1, 0.65, 0.5], TLEN = [1, 0.7, 0.55];
    const lineAngle = (bends, joints, thumb) => {
      const L = thumb ? TLEN : LEN, b = bends.map(x => Math.max(-0.17, x || 0));
      // measured from the piece's own first bone, then added on, so a closed fist doesn't wrap past 180°
      let start = 0, cum = 0, x = 0, y = 0;
      for (let j = 1; j <= joints[0]; j++) start += b[j - 1];
      for (const j of joints) { if (j > joints[0]) cum += b[j - 1]; x += L[j - 1] * Math.cos(cum); y += L[j - 1] * Math.sin(cum); }
      return start + Math.atan2(y, x);
    };
    for (const [k, list] of Object.entries(J.fingers || {})) {
      const m = M['hand' + k], rot = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(m));
      for (const f of list) {
        const piv = new V(...f.pivot).multiplyScalar(s).add(new V(0, oy, 0)).applyMatrix4(m);
        const par = f.parent === 'palm' ? B['hand' + k] : fgroup[f.parent];
        const g = new THREE.Group(); par.add(g); upd(); g.position.copy(par.worldToLocal(piv.clone())); upd();
        g.userData.axis = new V(...f.axis).applyQuaternion(rot).normalize();   // bind has no turns, so this is local
        fgroup[f.name] = g; where[f.name] = g; M[f.name] = m;
        fingers.push({ g, side: k, thumb: f.thumb, seg: f.seg, role: f.role, joints: f.joints || [1], name: f.name, parent: f.parent });
      }
    }
    upd();
    src.traverse(m => {
      // a piece with a capped cut comes in as a group of two meshes (its own material and the cap's)
      const name = where[m.name] ? m.name : m.parent && where[m.parent.name] ? m.parent.name : null;
      if (!m.isMesh || !name) return;
      const geo = m.geometry.clone(); keep.push(geo);
      geo.applyMatrix4(m.matrixWorld); geo.applyMatrix4(lift);
      if (M[name]) geo.applyMatrix4(M[name]);
      const bone = where[name];
      geo.applyMatrix4(bone.matrixWorld.clone().invert());
      geo.computeBoundingBox(); geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, m.material);
      mesh.name = 'meshy-' + name; mesh.userData.meshy = true;
      bone.add(mesh); (pieces[name] = pieces[name] || []).push(mesh);
    });

    // each finger segment's own bend at rest, about its curl axis, from the line of the hand (wrist to knuckles) or of
    // the segment it hangs from. A segment's line runs from its joint to the next segment's joint, or to its farthest
    // point when nothing hangs from it. The model's hands rest half closed while the recordings rest straight.
    upd();
    const fit = (k, side) => new V(...J[k + side]).multiplyScalar(s).add(new V(0, oy, 0)).applyMatrix4(M['hand' + side]);
    const lineOf = f => {
      const p = f.g.getWorldPosition(new V()), kid = fingers.find(x => x.parent === f.name);
      if (kid) return kid.g.getWorldPosition(new V()).sub(p).normalize();
      let far = null, best = -1;
      for (const m of pieces[f.name] || []) { const a = m.geometry.attributes.position;
        for (let i = 0; i < a.count; i++) { const v = new V().fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld), d = v.distanceToSquared(p); if (d > best) { best = d; far = v; } } }
      return far ? far.sub(p).normalize() : null;
    };
    for (const f of fingers) f.line = lineOf(f);
    for (const f of fingers) {
      const par = f.parent === 'palm' ? null : fingers.find(x => x.name === f.parent);
      const base = par ? par.line : fit('knuckle', f.side).sub(fit('wrist', f.side)).normalize();
      if (!f.line || !base) { f.rest = 0; continue; }
      const ax = f.g.userData.axis, flat = v => v.clone().sub(ax.clone().multiplyScalar(v.dot(ax))).normalize(), a = flat(base), b = flat(f.line);
      f.rest = Math.atan2(new V().crossVectors(a, b).dot(ax), a.dot(b));
    }

    // collision with the palm: for each tip segment, how far it can fold at each bend of the segment it hangs from
    // before more than a few of its points go inside the palm's box. The model's knuckle pieces are short and its tip
    // pieces long, so a recorded fist folded in full would push the tips out through the back of the hand.
    const STEP = 5 / 57.3, NB = 40, palmBox = {};
    for (const side of ['L', 'R']) {
      // the palm as a grid of cells marked inside or out: a ray up each column through the palm mesh, and the stretch
      // between each pair of hits is inside
      const box = new THREE.Box3(), tmp = [];
      for (const m of pieces['hand' + side] || []) { m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox.clone().applyMatrix4(m.matrix));
        const t = new THREE.Mesh(m.geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); t.matrix.copy(m.matrix); t.matrixAutoUpdate = false; t.updateMatrixWorld(true); tmp.push(t); }
      if (box.isEmpty()) continue;
      const N = 28, sz = box.getSize(new V()), cell = new Uint8Array(N * N * N), ray = new THREE.Raycaster();
      for (let xi = 0; xi < N; xi++) for (let zi = 0; zi < N; zi++) {
        const x = box.min.x + (xi + 0.5) * sz.x / N, z = box.min.z + (zi + 0.5) * sz.z / N;
        ray.set(new V(x, box.min.y - 1, z), new V(0, 1, 0));
        const ys = ray.intersectObjects(tmp, false).map(h => h.point.y).sort((a, b) => a - b);
        for (let h = 0; h + 1 < ys.length; h += 2)
          for (let yi = 0; yi < N; yi++) { const y = box.min.y + (yi + 0.5) * sz.y / N; if (y > ys[h] && y < ys[h + 1]) cell[(xi * N + yi) * N + zi] = 1; }
      }
      const palm = { containsPoint: v => { const xi = Math.floor((v.x - box.min.x) / sz.x * N), yi = Math.floor((v.y - box.min.y) / sz.y * N), zi = Math.floor((v.z - box.min.z) / sz.z * N);
        return xi >= 0 && yi >= 0 && zi >= 0 && xi < N && yi < N && zi < N && cell[(xi * N + yi) * N + zi] === 1; } };
      palmBox[side] = { box, filled: cell.reduce((a, b) => a + b, 0) };
      const sample = f => { const pts = [];
        for (const m of pieces[f.name] || []) { const a = m.geometry.attributes.position, n = Math.max(1, Math.floor(a.count / 60));
          for (let i = 0; i < a.count; i += n) pts.push(new V().fromBufferAttribute(a, i).applyMatrix4(m.matrix)); }
        return pts; };
      // a knuckle segment folds until it would sink into the palm
      for (const f of fingers) {
        if (f.side !== side || f.parent !== 'palm' || f.thumb) continue;
        const pts = sample(f), q = new THREE.Quaternion(), v = new V(), count = ang => { q.setFromAxisAngle(f.g.userData.axis, ang); let n = 0;
          for (const p of pts) { v.copy(p).applyQuaternion(q).add(f.g.position); if (palm.containsPoint(v)) n++; } return n; };
        const base = count(0); let ok = 0;
        for (let j = 1; j < 40; j++) { if (count(j * STEP) > base + pts.length * 0.08) break; ok = j; }
        f.max = ok * STEP;
      }
      for (const f of fingers) {
        const par = f.side === side && f.parent !== 'palm' ? fingers.find(x => x.name === f.parent) : null;
        if (!par || par.parent !== 'palm') continue;
        const pts = [];
        for (const m of pieces[f.name] || []) { const a = m.geometry.attributes.position, n = Math.max(1, Math.floor(a.count / 60));
          for (let i = 0; i < a.count; i += n) pts.push(new V().fromBufferAttribute(a, i).applyMatrix4(m.matrix)); }
        const qb = new THREE.Quaternion(), qt = new THREE.Quaternion(), v = new V();
        // the box is rough and the hand at rest already has some points in it, so only count what goes in past that
        let base = 0; for (const p of pts) { v.copy(p).add(f.g.position).add(par.g.position); if (palm.containsPoint(v)) base++; }
        f.cap = [];
        for (let i = 0; i < NB; i++) {
          qb.setFromAxisAngle(par.g.userData.axis, (i - 8) * STEP);
          let ok = 0;
          for (let j = 0; j < 40; j++) {
            qt.setFromAxisAngle(f.g.userData.axis, j * STEP);
            let inside = 0;
            for (const p of pts) { v.copy(p).applyQuaternion(qt).add(f.g.position).applyQuaternion(qb).add(par.g.position); if (palm.containsPoint(v)) inside++; }
            if (inside > base + pts.length * 0.08) break;
            ok = j;
          }
          f.cap.push(ok * STEP);
        }
      }
    }

    // back to the pose and the place the game had
    for (const k in B) B[k].rotation.copy(rest[k]);
    if (kit.tail) kit.tail.rotation.copy(restTail);
    g.position.copy(gp); g.quaternion.copy(gq); g.scale.copy(gs); g.matrix.copy(gm);
    upd();

    const joints = {};
    for (const k in J) if (Array.isArray(J[k])) joints[k] = P(k);
    return {
      pieces, joints, scale: s,
      // fingers from a recording (js/app/mocap.js rig.fingers): side 'L' or 'R', bends { Thumb: [j1, j2, j3], Index... }
      // in radians toward the palm; null goes back to the claw bone's curl
      setFingers(side, bends) { recorded[side] = bends; },
      palmBox,
      fingers,
      update() {
        for (const k of ['L', 'R']) follow[k].quaternion.identity().slerp(B['arm' + k].quaternion, 0.5);
        // the claw bone still says how closed each hand is (-0.3 open to 1.5 a fist, as the poses and clips set
        // it); the model's own hand is a half-open claw at about 0.5
        for (const f of fingers) {
          // a recorded hand: each segment copies the bends of the joints it stands for, measured from its own rest
          const rec = recorded[f.side];
          if (rec && rec[f.role]) {
            const par = f.parent === 'palm' ? null : fingers.find(x => x.name === f.parent);
            const want = lineAngle(rec[f.role], f.joints, f.thumb) - (par ? lineAngle(rec[f.role], par.joints, par.thumb) : 0);
            // the recordings' thumb turns across the palm on an axis the model's thumb hinge doesn't have, so in a
            // closing hand the model's thumb base swings in by how closed the other fingers are, never out past its rest
            // the thumb tip's hinge axis comes out of the cut pointing the other way round from the base's
            let a = f.thumb && f.parent !== 'palm' ? -want - f.rest : want - f.rest;
            if (f.thumb && f.parent === 'palm') {
              const closed = Math.min(1, Math.max(0, ['Index', 'Middle', 'Ring', 'Pinky'].reduce((n, r) => n + (rec[r] ? rec[r][0] : 0), 0) / 4 / 1.4));
              a = Math.max(a, closed * 0.6);
            }
            if (f.max != null) a = Math.min(a, f.max);
            // a tip that would go into the palm: pick the knuckle bend, no further than the recording asks, that lets
            // the finger as a whole close the most, and fold the tip only as far as the palm allows at that bend
            if (f.cap && par && par.applied != null) {
              const capAt = b => f.cap[Math.max(0, Math.min(f.cap.length - 1, Math.round(b / STEP) + 8))];
              let bestB = par.applied, best = -1e9;
              for (let b = par.applied; b >= -8 * STEP; b -= STEP) { const tot = b + Math.min(a, capAt(b)); if (tot > best + 1e-6) { best = tot; bestB = b; } }
              if (bestB !== par.applied) { par.applied = bestB; par.g.quaternion.setFromAxisAngle(par.g.userData.axis, bestB); }
              a = Math.min(a, capAt(bestB));
            }
            f.applied = a;
            f.g.quaternion.setFromAxisAngle(f.g.userData.axis, a);
            continue;
          }
          const c = (B['claw' + f.side].rotation.x + 0.3) / 1.8 - 0.45;
          const a = f.thumb ? c * (f.seg ? 1.6 : 1.3) : Math.max(-0.35, c * (f.seg ? 1.5 : 1.7));
          f.g.quaternion.setFromAxisAngle(f.g.userData.axis, a);
        }
      },
      dispose() {
        for (const ps of Object.values(pieces)) for (const p of ps) p.removeFromParent();
        for (const f of Object.values(follow)) f.removeFromParent();
        for (const f of fingers) f.g.removeFromParent();
        for (const m of hidden) m.visible = true;
        for (const x of keep) x.dispose();
      },
    };
  }
  return { fit };
})();
