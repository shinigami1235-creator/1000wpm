// Mixamo clips on Syntax Error's BossKit skeleton (tools/boss-model/fit.html?clip=).
// Each of his bones takes the full turn its Mixamo bone made from Mixamo's rest pose, front and palm side
// included, so a forearm can't swap front for back and a hand can't turn over. Mixamo rests in a T-pose
// (arms straight out, palms down, thumbs forward); his bones rest with the arms hanging, palms in, thumbs
// forward, so his arms are first turned up into the same T-pose and the clip's turns are applied on top.
//
// Sides: Mixamo's names are the character's own. A character facing +z has its own left at +x, and BossKit's
// R bones sit at +x, so Mixamo's Left drives BossKit's R. setup() checks this against the clip's own
// skeleton and refuses to run if the clip faces the other way.
export function setup(THREE, kit, src) {
  const B = kit.bones, V = THREE.Vector3, Qt = THREE.Quaternion;
  const key = n => n.replace(/^mixamorig\d*:?/, '');
  const S = {}; src.traverse(o => { if (o.isBone || o.type === 'Bone' || /mixamorig/.test(o.name)) S[key(o.name)] = o; });
  const clip = src.animations[0], mixer = new THREE.AnimationMixer(src), act = mixer.clipAction(clip); act.play();
  // the clip's rest pose: every bone as the file stores it, before the clip moves it
  mixer.setTime(0); act.stop(); src.updateMatrixWorld(true);
  const restW = {}; for (const k in S) restW[k] = S[k].getWorldQuaternion(new Qt());
  const wpos = k => S[k].getWorldPosition(new V());
  const facing = {
    leftArmX: Math.sign(wpos('LeftArm').x - wpos('Hips').x),
    toesZ: S.LeftToeBase ? Math.sign(wpos('LeftToeBase').z - wpos('LeftFoot').z) : 0,
    tpose: Math.abs(wpos('LeftHand').y - wpos('LeftArm').y) < Math.abs(wpos('LeftHand').x - wpos('LeftArm').x) * 0.3,
  };
  if (facing.leftArmX !== 1 || facing.toesZ !== 1) throw new Error('clip skeleton does not face +z with its left arm at +x: ' + JSON.stringify(facing));
  act.play();
  const MAP = { hips: 'Hips', spine: 'Spine', chest: 'Spine2', neck: 'Neck', head: 'Head',
    shR: 'LeftShoulder', armR: 'LeftArm', foreR: 'LeftForeArm', handR: 'LeftHand',
    shL: 'RightShoulder', armL: 'RightArm', foreL: 'RightForeArm', handL: 'RightHand' };
  const PARENT = { spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck', shR: 'chest', armR: 'shR', foreR: 'armR', handR: 'foreR',
    shL: 'chest', armL: 'shL', foreL: 'armL', handL: 'foreL' };
  const ORDER = ['hips', 'spine', 'chest', 'neck', 'head', 'shR', 'armR', 'foreR', 'handR', 'shL', 'armL', 'foreL', 'handL'];
  // his bones in the T-pose, in the boss's own space (bind = every bone at 0, so a bone's turn there is just this)
  const T = {};
  for (const b of ORDER) T[b] = new Qt();
  for (const [k, s] of [['R', 1], ['L', -1]]) for (const b of ['arm', 'fore', 'hand']) T[b + k] = new Qt().setFromAxisAngle(new V(0, 0, 1), s * Math.PI / 2);
  const curlOf = k => {
    let a = 0;
    for (const f of [k + 'HandMiddle1', k + 'HandMiddle2']) if (S[f]) {
      const d = restW[f] && S[f].parent ? new Qt().copy(S[f].quaternion) : null;
      if (d) { const r0 = restLocal[f]; const rel = r0.clone().invert().multiply(S[f].quaternion); a += 2 * Math.acos(Math.min(1, Math.abs(rel.w))); }
    }
    return a;
  };
  const restLocal = {}; mixer.setTime(0); act.stop(); for (const k in S) restLocal[k] = S[k].quaternion.clone(); act.play();
  const gq = new Qt(), pq = new Qt(), w = new Qt(), d = new Qt();
  const Y = new V(0, 1, 0);
  const twistAbout = (q, ax) => { const p = ax.clone().multiplyScalar(ax.x * q.x + ax.y * q.y + ax.z * q.z); const t = new Qt(p.x, p.y, p.z, q.w); return t.lengthSq() < 1e-9 ? new Qt() : t.normalize(); };
  function apply(t, o = {}) {
    mixer.setTime(t); src.updateMatrixWorld(true);
    kit.group.updateMatrixWorld(true); kit.group.getWorldQuaternion(gq); const gi = gq.clone().invert();
    const Ds = {}, Dt = {};
    for (const b of ORDER) {
      const s = S[MAP[b]]; if (!s || !B[b]) continue;
      Ds[b] = s.getWorldQuaternion(new Qt()).multiply(restW[MAP[b]].clone().invert());   // the clip's turn since rest
      // each bone turns relative to the bone above it the way the clip's bone does: take off the clip parent's
      // turn and put his own parent's on (they differ where his hips sway less), so an arm stays on its side of
      // the chest however the body turns
      const pb = PARENT[b];
      // His waist and tail hold steady (Gid, 4 Dec 2026: "the lower torso should hold steady while the upper body
      // arches"): the hips keep only the clip's turn about the vertical, and the spine takes the clip's own turn in
      // space, so the lean and arch the clip puts in its hips land in his spine above the waist instead
      if (!pb) d.copy(o.anchor === false ? Ds[b] : twistAbout(Ds[b], Y));
      else if (pb === 'hips' && o.anchor !== false) d.copy(Ds[b]);
      else d.copy(Dt[pb]).multiply(Ds[pb].clone().invert()).multiply(Ds[b]);
      Dt[b] = d.clone();
      const want = d.clone().multiply(T[b]);                                             // his bone's turn, boss space
      B[b].parent.getWorldQuaternion(pq); pq.premultiply(gi);
      B[b].quaternion.copy(pq.invert().multiply(want));
      if (b.startsWith('hand')) {
        // a forearm turns along its length and a wrist only bends: the hand's turn about its own length goes
        // to the forearm, and the hand is solved again from where it has to point
        const tw = twistAbout(B[b].quaternion, Y), fore = B['fore' + b.slice(4)];
        fore.quaternion.multiply(tw); fore.updateMatrixWorld(true);
        B[b].parent.getWorldQuaternion(pq); pq.premultiply(gi);
        B[b].quaternion.copy(pq.invert().multiply(want));
      }
      B[b].updateMatrixWorld(true);
    }
    for (const [k, mk] of [['R', 'Left'], ['L', 'Right']]) {
      const c = Math.max(0, Math.min(1, curlOf(mk) / 2.2));
      B['claw' + k].rotation.set(-0.3 + 1.8 * c, 0, 0);
    }
  }
  return { apply, duration: clip.duration, facing, name: clip.name, restW };
}
