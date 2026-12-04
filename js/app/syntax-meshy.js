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
    const fingers = [], fgroup = {};
    for (const [k, list] of Object.entries(J.fingers || {})) {
      const m = M['hand' + k], rot = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(m));
      for (const f of list) {
        const piv = new V(...f.pivot).multiplyScalar(s).add(new V(0, oy, 0)).applyMatrix4(m);
        const par = f.parent === 'palm' ? B['hand' + k] : fgroup[f.parent];
        const g = new THREE.Group(); par.add(g); upd(); g.position.copy(par.worldToLocal(piv.clone())); upd();
        g.userData.axis = new V(...f.axis).applyQuaternion(rot).normalize();   // bind has no turns, so this is local
        fgroup[f.name] = g; where[f.name] = g; M[f.name] = m;
        fingers.push({ g, side: k, thumb: f.thumb, seg: f.seg });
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

    // back to the pose and the place the game had
    for (const k in B) B[k].rotation.copy(rest[k]);
    if (kit.tail) kit.tail.rotation.copy(restTail);
    g.position.copy(gp); g.quaternion.copy(gq); g.scale.copy(gs); g.matrix.copy(gm);
    upd();

    const joints = {};
    for (const k in J) if (Array.isArray(J[k])) joints[k] = P(k);
    return {
      pieces, joints, scale: s,
      update() {
        for (const k of ['L', 'R']) follow[k].quaternion.identity().slerp(B['arm' + k].quaternion, 0.5);
        // the claw bone still says how closed each hand is (-0.3 open to 1.5 a fist, as the poses and clips set
        // it); the model's own hand is a half-open claw at about 0.5
        for (const f of fingers) {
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
