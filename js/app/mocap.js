// Mocap: recorded clips (Mixamo) played on any of our rigs. Method and why: claude/stormtyper-mocap-method.md
// in the Websites project (Gid, 4 Dec 2026: "this is the proper way", after Syntax Error's Hook Punch).
//
// A clip (tools/mocap/bake.html) holds, for each Mixamo bone and frame, the bone's turn since its T-pose rest
// in the clip's own space (y up, facing +z, the character's own left at +x), plus each bone's rest direction
// and front, and how far each hand's fingers curl. Nothing in it belongs to a rig.
//
//   const m = Mocap.bind(THREE, rig)     rig: {
//     root      the rig's top group (its own space is where the rig faces +z)
//     bones     { name: Object3D }       the rig's bones, parents before children
//     map       { name: 'MixamoName' }   which clip bone drives which rig bone
//     parent    { name: 'name' }         each mapped bone's mapped parent (the hips have none)
//     ends      { name: Vector3 }        where each mapped bone points at rest, in the root's space (its child
//                                        joint, or the end of a chain)
//     front     { name: Vector3 }        optional: a bone's front at rest when it isn't +z (a palm-forward hand)
//     twist     [['handR', 'foreR'], ...] hand turns about its length that go to the forearm
//     curl      (side, amount 0..1) => {} sets a hand's fingers, side 'Left' or 'Right' as Mixamo names them
//     fingers   (side, { Thumb: [j1, j2, j3], Index, Middle, Ring, Pinky }) => {} every joint's bend toward the palm
//     lockTwist ['foreR', ...]           bones that never turn along their own length (forearms, hands)
//     twistScale { name: k }            bones that keep only k (0..1) of their turn along their own length
//     anchor    true for a floating rig: the hips keep only the turn about the vertical and the spine above
//               takes the clip's own turn in space, so the waist holds while the upper body arches
//   }
//   m.play(clip, seconds, { weight, extra, face })  poses the rig at that moment (weight blends from its current pose; extra:
//                                        { name: Quaternion } adds a turn to a bone on top of the clip, in the root's space;
//                                        face: true keeps the body facing front, without the clip's turn about the vertical)
// Call it with the rig at rest (every bone at its bind turn) so the rest frames are measured right.
window.Mocap = (() => {
  function bind(THREE, rig) {
    const V = THREE.Vector3, Qt = THREE.Quaternion, B = rig.bones, root = rig.root;
    const names = Object.keys(rig.map).filter(n => B[n]);
    root.updateMatrixWorld(true);
    const rq = root.getWorldQuaternion(new Qt()), rqi = rq.clone().invert(), rp = root.getWorldPosition(new V());
    const inRoot = o => o.getWorldQuaternion(new Qt()).premultiply(rqi);
    const posIn = o => o.getWorldPosition(new V()).sub(rp).applyQuaternion(rqi).divide(root.getWorldScale(new V()));
    const basis = (dir, front) => {
      const d = dir.clone().normalize(), f = front.clone().sub(d.clone().multiplyScalar(front.dot(d)));
      if (f.lengthSq() < 1e-8) f.set(0, 1, 0).sub(d.clone().multiplyScalar(d.y));
      f.normalize(); const s = new V().crossVectors(d, f);
      return new Qt().setFromRotationMatrix(new THREE.Matrix4().makeBasis(d, f, s));
    };
    const rest = {};
    for (const n of names) rest[n] = { q: inRoot(B[n]), dir: rig.ends[n].clone().sub(posIn(B[n])), front: (rig.front && rig.front[n]) || new V(0, 0, 1) };
    // bones that keep no turn along their own length (rig.lockTwist), measured from their rest turn
    const lock = new Set(rig.lockTwist || []), restLocal = {}, along = {};
    for (const n of names) {
      restLocal[n] = B[n].quaternion.clone();
      along[n] = rest[n].dir.clone().applyQuaternion(rest[n].q.clone().invert()).normalize();
    }
    const cache = new WeakMap(), TRUNK = /^(Hips|Spine\d?|Neck|Head|LeftShoulder|RightShoulder)$/;
    // per clip: the turn that takes each rig bone from its rest into the clip's T-pose (from two directions each)
    function tposeFor(clip) {
      if (cache.has(clip)) return cache.get(clip);
      const T = {};
      for (const n of names) {
        const r = clip.rest[rig.map[n]]; if (!r) continue;
        // the trunk, head and collarbones start from the rig's own rest: the curve of the recorded spine and the set of
        // its collarbones are the person's build, not part of the move
        if (TRUNK.test(rig.map[n])) { T[n] = rest[n].q.clone(); continue; }
        const A = basis(new V(...r.dir), new V(...r.front)).multiply(basis(rest[n].dir, rest[n].front).invert());
        T[n] = A.multiply(rest[n].q);
      }
      cache.set(clip, T); return T;
    }
    const Y = new V(0, 1, 0);
    const twistAbout = (q, ax) => { const p = ax.clone().multiplyScalar(ax.x * q.x + ax.y * q.y + ax.z * q.z); const t = new Qt(p.x, p.y, p.z, q.w); return t.lengthSq() < 1e-9 ? new Qt() : t.normalize(); };
    const sample = (arr, f) => { const i = Math.floor(f), a = Math.min(i, arr.length / 4 - 1), b = Math.min(a + 1, arr.length / 4 - 1), k = f - i;
      const qa = new Qt(arr[a * 4], arr[a * 4 + 1], arr[a * 4 + 2], arr[a * 4 + 3]), qb = new Qt(arr[b * 4], arr[b * 4 + 1], arr[b * 4 + 2], arr[b * 4 + 3]); return qa.slerp(qb, k); };
    function play(clip, t, o = {}) {
      const T = tposeFor(clip), f = Math.max(0, Math.min(clip.frames - 1, t * clip.fps)), w = o.weight ?? 1;
      const Ds = {}, Dt = {}, Ex = {}, pq = new Qt();
      for (const n of names) Ds[n] = clip.q[rig.map[n]] ? sample(clip.q[rig.map[n]], f) : new Qt();
      // face: take the clip's turn about the vertical (its hips') off every bone, so the body keeps facing front while
      // everything else the clip does stays (Gid, 4 Dec 2026, on the axe chop: "should not rotate outward. keep it steady")
      // (measured at the chest when the rig has one, since a body often turns at the waist as well as at the hips)
      if (o.face) { const c = names.find(n => rig.map[n] === 'Spine2') || names.find(n => !rig.parent[n]); if (c) { const yi = twistAbout(Ds[c], Y).invert(); for (const n of names) Ds[n].premultiply(yi); } }
      for (const n of names) {
        if (!T[n]) continue;
        const p = rig.parent[n];
        let d;
        if (!p) d = rig.anchor ? twistAbout(Ds[n], Y) : Ds[n].clone();
        else if (rig.anchor && !rig.parent[p]) d = (Ex[p] ? Ex[p].clone() : new Qt()).multiply(Ds[n]);   // the hips' added turn still carries the body
        else d = Dt[p].clone().multiply(Ds[p].clone().invert()).multiply(Ds[n]);
        // a turn added on top, in the root's space (a lean, a reach), carried down to every bone below
        if (o.extra && o.extra[n]) { d.premultiply(o.extra[n]); Ex[n] = o.extra[n].clone(); }
        Dt[n] = d;
        const want = d.clone().multiply(T[n]);
        const bone = B[n];
        bone.parent.updateWorldMatrix(true, false);
        const local = inRoot(bone.parent).invert().multiply(want);
        if (lock.has(n)) {
          // no turn along the bone's own length (Gid, 4 Dec 2026: "can you not make the forearm rotate?"): keep only
          // the swing away from its rest, so a forearm never rolls and a hand only bends at the wrist
          const rel = restLocal[n].clone().invert().multiply(local);
          local.copy(restLocal[n]).multiply(twistAbout(rel, along[n]).invert().premultiply(rel.clone()).normalize());
        }
        // rig.twistScale { name: k }: a bone keeps only k of its roll about its own length (the rest goes to its child,
        // whose own turn is still exact). An upper arm with no twist bones turns its whole sleeve with the roll, and the
        // shoulder skin wrung like jelly on the operators' thumbs up (Gid, 5 Dec 2026)
        if (rig.twistScale && rig.twistScale[n] != null) {
          const rel = restLocal[n].clone().invert().multiply(local), tw = twistAbout(rel, along[n]);
          const keepTw = new Qt().slerp(tw, rig.twistScale[n]);
          local.copy(restLocal[n]).multiply(rel.multiply(tw.clone().invert()).multiply(keepTw).normalize());
        }
        bone.quaternion.slerp(local, w);
        bone.updateMatrixWorld(true);
      }
      for (const [hand, fore] of rig.twist || []) {
        if (!B[hand] || !B[fore] || !T[hand]) continue;
        const want = inRoot(B[hand]);
        const ax = rest[hand].dir.clone().applyQuaternion(rest[hand].q.clone().invert()).normalize();   // along the hand, its own space
        const tw = twistAbout(B[hand].quaternion, ax);
        B[fore].quaternion.multiply(tw); B[fore].updateMatrixWorld(true);
        B[hand].quaternion.copy(inRoot(B[hand].parent).invert().multiply(want)); B[hand].updateMatrixWorld(true);
      }
      // every finger joint's bend toward the palm, for rigs that have fingers: rig.fingers(side, { Thumb: [j1, j2, j3], ... })
      if (rig.fingers && clip.fingers) for (const s of ['Left', 'Right']) if (clip.fingers[s]) {
        const out = {}, i = Math.min(clip.frames - 1, Math.floor(f)), j = Math.min(clip.frames - 1, i + 1), u = f - Math.floor(f);
        for (const fn in clip.fingers[s]) { const a = clip.fingers[s][fn]; out[fn] = [0, 1, 2].map(k => a[i * 3 + k] * (1 - u) + a[j * 3 + k] * u); }
        rig.fingers(s, out);
      }
      if (rig.curl && clip.curl) for (const s of ['Left', 'Right']) if (clip.curl[s]) {
        const a = clip.curl[s], i = Math.min(a.length - 1, Math.round(f)); rig.curl(s, a[i]);
      }
    }
    return { play, rest };
  }
  return { bind };
})();
