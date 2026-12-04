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
    const grip = { L: null, R: null }, num = (v, d) => (v == null ? d : v);
    // the grip solver: angles straight from the model's open hand (-rest) closing in 2° steps; a point counts as
    // touching once it is inside the hilt's cylinder
    const solveGrip = (side, h) => {
      const inHilt = v => { const d = v.clone().sub(h.center), t = d.dot(h.dir); return Math.abs(t) < h.length / 2 && d.addScaledVector(h.dir, -t).length() < h.radius; };
      const pts = f => { const out = []; for (const m of pieces[f.name] || []) { const a = m.geometry.attributes.position, n = Math.max(1, Math.floor(a.count / 80));
        for (let i = 0; i < a.count; i += n) out.push(new V().fromBufferAttribute(a, i).applyMatrix4(m.matrix)); } return out; };
      const touches = (list, q) => list.some(({ p, f }) => inHilt(q(p, f)));
      const out = {}, Q = (ax, a) => new THREE.Quaternion().setFromAxisAngle(ax, a), S = 2 / 57.3;
      for (const b of fingers.filter(f => f.side === side && f.parent === 'palm')) {
        const t = fingers.find(f => f.parent === b.name), bp = pts(b), tp = t ? pts(t) : [];
        const at = (bA, tA) => [...bp.map(p => p.clone().applyQuaternion(Q(b.g.userData.axis, bA)).add(b.g.position)),
          ...tp.map(p => p.clone().applyQuaternion(Q(t.g.userData.axis, tA)).add(t.g.position).applyQuaternion(Q(b.g.userData.axis, bA)).add(b.g.position))];
        // a finger that starts out already touching the hilt (the pinky, where the bar runs past its knuckle) only
        // counts the points it pushes in further
        const inside = (bA, tA) => at(bA, tA).filter(inHilt).length, start = inside(-b.rest, t ? -t.rest : 0);
        const hit = (bA, tA) => inside(bA, tA) > start + 2;
        // the tip alone may sink a little into the bar's surface, so a finger that meets the bar right at its knuckle
        // (the middle, where the bar crosses closest) still curls over and touches it
        const tipHit = (bA, tA) => inside(bA, tA) > start + 2 + (bp.length + tp.length) * 0.06;
        let bA = -b.rest, tA = t ? -t.rest : 0;
        // the thumb swings across no further than it does in a fist, and its tip curls the negative way round (its
        // hinge axis comes out of the cut reversed)
        const bMax = b.thumb ? 0.6 : b.max != null ? b.max : 2.4, tS = t && t.thumb ? -S : S;
        // wrap: the knuckle turns while it can, and when the finger meets the hilt the tip folds round it, which can
        // free the knuckle to turn on; it stops when neither can move
        // round a hilt a tip folds as far as it takes to reach it (up to 125° from its knuckle segment), past the fist's
        // limit, since the bar keeps it out of the palm
        const tMax = t ? (t.thumb ? 1.4 : 2.2 - t.rest) : 0, tFrom = t ? -t.rest : 0;
        for (let moved = true, n = 0; moved && n < 400; n++) {
          moved = false;
          const tOk = x => Math.abs(x - tFrom) <= tMax + (t && !t.thumb ? t.rest : 0);
          if (bA + S <= bMax && !hit(bA + S, tA)) { bA += S; moved = true; }
          else if (t && tOk(tA + tS) && !tipHit(bA, tA + tS)) { tA += tS; moved = true; }
          // both blocked on their own: the knuckle turns on while the tip folds round further, the way a finger wraps
          else if (t && bA + S <= bMax) for (let k = 2; k <= 8 && !moved; k++) if (tOk(tA + k * tS) && !hit(bA + S, tA + k * tS)) { bA += S; tA += k * tS; moved = true; }
        }
        // the tip then presses on round the bar a little further, the way fingertips dig in to hold it, sinking just
        // under its surface
        if (t && !t.thumb) tA = Math.min(tA + num(o.gripCurl, 0.45), 2.2 - t.rest + 0.4);
        out[b.name] = bA; if (t) out[t.name] = tA;
      }
      return out;
    };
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
      // a knuckle that sits lower down the hand than the other three (the index here, by about a centimetre) turns
      // from their level instead, so a fist closes level across all four
      const P = f => new V(...f.pivot), hl = new V(0, -1, 0);   // the fingers hang straight down in the model's own pose
      const bases = list.filter(f => f.parent === 'palm' && !f.thumb), depth = f => P(f).dot(hl);
      for (const f of bases) {
        const others = bases.filter(x => x !== f).map(depth).sort((a, b) => a - b), level = others[Math.floor(others.length / 2)];
        if (o.levelKnuckles !== false && depth(f) - level > 0.003) f.pivotLevel = P(f).addScaledVector(hl, level - depth(f)).toArray();
      }
      for (const f of list) {
        const piv = new V(...(f.pivotLevel || f.pivot)).multiplyScalar(s).add(new V(0, oy, 0)).applyMatrix4(m);
        const par = f.parent === 'palm' ? B['hand' + k] : fgroup[f.parent];
        const g = new THREE.Group(); par.add(g); upd(); g.position.copy(par.worldToLocal(piv.clone())); upd();
        g.userData.axis = new V(...f.axis).applyQuaternion(rot).normalize();   // bind has no turns, so this is local
        fgroup[f.name] = g; where[f.name] = g; M[f.name] = m;
        fingers.push({ g, side: k, thumb: f.thumb, seg: f.seg, role: f.role, joints: f.joints || [1], name: f.name, parent: f.parent });
      }
    }
    upd();
    // the four fingers all bend about the knuckle line (index knuckle to pinky knuckle), as a hand does. The axis worked
    // out from each cut piece's own shape leans with the piece, and the index's leaned so far it rose out of a fist.
    for (const k of ['L', 'R']) {
      const base = r => fingers.find(f => f.side === k && f.role === r && f.parent === 'palm');
      const ix = base('Index'), pk = base('Pinky'), md = base('Middle'); if (!ix || !pk || !md) continue;
      const kl = B['hand' + k].worldToLocal(ix.g.getWorldPosition(new V())).sub(B['hand' + k].worldToLocal(pk.g.getWorldPosition(new V()))).normalize();
      if (kl.dot(md.g.userData.axis) < 0) kl.negate();
      for (const f of fingers) if (f.side === k && !f.thumb) f.g.userData.axis = kl.clone();
    }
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
      // no segment hangs from it: toward the middle of its far end (the farthest sixth of its points), so one corner
      // of the fingertip doesn't tilt the line
      const vs = [];
      for (const m of pieces[f.name] || []) { const a = m.geometry.attributes.position; for (let i = 0; i < a.count; i++) vs.push(new V().fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld)); }
      if (!vs.length) return null;
      vs.sort((a, b) => b.distanceToSquared(p) - a.distanceToSquared(p));
      const n = Math.max(3, Math.floor(vs.length / 6)), c = new V(); for (let i = 0; i < n; i++) c.add(vs[i]);
      return c.divideScalar(n).sub(p).normalize();
    };
    for (const f of fingers) f.line = lineOf(f);
    // the line of the hand: from the middle of the palm to the middle of the four knuckles, which is the way a straight
    // finger points (the wrist joint sits off to the back of the palm, so wrist to knuckles tilts it)
    const handLine = {}, handLineLocal = {};
    for (const side of ['L', 'R']) {
      const fs = fingers.filter(f => f.side === side && f.parent === 'palm' && !f.thumb); if (!fs.length) continue;
      const kn = new V(); fs.forEach(f => kn.add(f.g.getWorldPosition(new V()))); kn.divideScalar(fs.length);
      const c = new V(); let n = 0;
      for (const m of pieces['hand' + side] || []) { const a = m.geometry.attributes.position; for (let i = 0; i < a.count; i++) { c.add(new V().fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld)); n++; } }
      handLine[side] = n ? kn.sub(c.divideScalar(n)).normalize() : fit('knuckle', side).sub(fit('wrist', side)).normalize();
      handLineLocal[side] = handLine[side].clone().applyQuaternion(B['hand' + side].getWorldQuaternion(new THREE.Quaternion()).invert());
    }
    // a few points of each finger piece in its own space, and each hand's knuckle line, for the level-fist check
    const knuckleAxis = {};
    for (const side of ['L', 'R']) { const md = fingers.find(f => f.side === side && f.role === 'Middle' && f.parent === 'palm'); if (md) knuckleAxis[side] = md.g.userData.axis.clone(); }
    // the thumb's line at rest (to its tip joint) and the way the palm faces, both in the hand bone's own space
    const palmN = {};
    for (const side of ['L', 'R']) {
      const th = fingers.find(f => f.side === side && f.thumb && f.parent === 'palm'), md = fingers.find(f => f.side === side && f.role === 'Middle' && f.parent === 'palm');
      const hq = B['hand' + side].getWorldQuaternion(new THREE.Quaternion()).invert();
      if (th && th.line) th.restDir = th.line.clone().applyQuaternion(hq).normalize();
      if (md && handLineLocal[side]) palmN[side] = new V().crossVectors(md.g.userData.axis, handLineLocal[side]).normalize();
    }
    // The palm armour hangs further down over a low knuckle (about 7 mm over the index against 2 mm over the others),
    // and in a fist that strip stood up past the folded knuckles. The part of the palm in that knuckle's column, lower
    // than the other knuckles, moves onto the finger's knuckle piece and folds with it.
    for (const side of ['L', 'R']) {
      // straight down in the model's own pose, carried into the hand bone's space (the palm's line leans across the
      // fingers and would mix their spread into the depth)
      const hl = new V(0, -1, 0).applyQuaternion(new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(M['hand' + side]))).normalize();
      const bases = fingers.filter(f => f.side === side && f.parent === 'palm' && !f.thumb);
      const palmMesh = (pieces['hand' + side] || [])[0];
      if (!hl || bases.length < 4 || !palmMesh || o.moveBump === false) continue;
      for (const f of bases) {
        const others = bases.filter(x => x !== f).map(x => x.g.position.dot(hl)).sort((a, b) => a - b), level = others[1];
        const extra = J.fingers[side].find(x => x.name === f.name);
        if (!extra || !extra.pivotLevel || new V(...extra.pivot).distanceTo(new V(...extra.pivotLevel)) < 0.005) continue;   // only a knuckle lifted 5 mm or more
        const geo = palmMesh.geometry.index ? palmMesh.geometry.toNonIndexed() : palmMesh.geometry;
        const pos = geo.attributes.position, keepIdx = [], moveIdx = [], c = new V(), R = 0.012 * s, piv = f.g.position;
        // the cut: as far down as the palm reaches over the neighbouring knuckles
        const tri = t => { c.set(0, 0, 0); for (let k = 0; k < 3; k++) c.add(new V().fromBufferAttribute(pos, t + k)); return c.divideScalar(3); };
        const colDepth = (q, rr) => { let d = -Infinity; for (let t = 0; t < pos.count; t += 3) { const x = tri(t), r = x.clone().sub(q.g.position); if (r.addScaledVector(hl, -r.dot(hl)).length() < rr) d = Math.max(d, x.dot(hl)); } return d; };
        const cols = bases.filter(x => x !== f).map(x => colDepth(x, 0.005 * s)).sort((a, b) => a - b), cut = cols[1] - num(o.bumpUp, 0.012) * s;
        for (let t = 0; t < pos.count; t += 3) {
          tri(t);
          const d = c.clone().sub(piv), along = d.dot(hl), perp = d.addScaledVector(hl, -along).length();
          // nearest to this knuckle's column of all four, and lower than the palm reaches over the others
          const perpTo = q => { const r = c.clone().sub(q.g.position); return r.addScaledVector(hl, -r.dot(hl)).length(); };
          const mine = bases.every(q => q === f || perpTo(q) > perp);
          (mine && perp < 2 * R && c.dot(hl) > cut ? moveIdx : keepIdx).push(t);
        }
        if (moveIdx.length < 4) continue;
        const take = (list, shift) => { const g2 = new THREE.BufferGeometry();
          for (const [name, attr] of Object.entries(geo.attributes)) {
            const arr = new attr.array.constructor(list.length * 3 * attr.itemSize);
            list.forEach((t, i) => { for (let k = 0; k < 3 * attr.itemSize; k++) arr[i * 3 * attr.itemSize + k] = attr.array[t * attr.itemSize + k]; });
            g2.setAttribute(name, new THREE.BufferAttribute(arr, attr.itemSize, attr.normalized));
          }
          if (shift) g2.translate(-shift.x, -shift.y, -shift.z);
          g2.computeBoundingBox(); g2.computeBoundingSphere(); return g2; };
        palmMesh.geometry = take(keepIdx); keep.push(palmMesh.geometry);
        const bump = new THREE.Mesh(take(moveIdx, piv), palmMesh.material); bump.name = 'meshy-' + f.name + '-bump'; bump.userData.meshy = true;
        keep.push(bump.geometry); f.g.add(bump); (pieces[f.name] = pieces[f.name] || []).push(bump);
      }
    }
    for (const f of fingers) { f.samples = [];
      for (const m of pieces[f.name] || []) { const a = m.geometry.attributes.position, n = Math.max(1, Math.floor(a.count / 50));
        for (let i = 0; i < a.count; i += n) f.samples.push(new V().fromBufferAttribute(a, i).applyMatrix4(m.matrix)); } }
    for (const f of fingers) {
      const par = f.parent === 'palm' ? null : fingers.find(x => x.name === f.parent);
      // the thumb hangs off the side of the palm, so it keeps the wrist-to-knuckle line it was tuned on
      const base = par ? par.line : f.thumb ? fit('knuckle', f.side).sub(fit('wrist', f.side)).normalize() : handLine[f.side];
      if (!f.line || !base) { f.rest = 0; continue; }
      const ax = f.g.userData.axis, flat = v => v.clone().sub(ax.clone().multiplyScalar(v.dot(ax))).normalize(), a = flat(base), b = flat(f.line);
      f.rest = Math.atan2(new V().crossVectors(a, b).dot(ax), a.dot(b));
    }

    // collision with the palm: for each tip segment, how far it can fold at each bend of the segment it hangs from
    // before more than a few of its points go inside the palm's box. The model's knuckle pieces are short and its tip
    // pieces long, so a recorded fist folded in full would push the tips out through the back of the hand.
    const STEP = 5 / 57.3, NB = 40, palmBox = {}, TIP_MAX = (o.tipMax || 80) / 57.3;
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
      palmBox[side] = { box, filled: cell.reduce((a, b) => a + b, 0), palm };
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
        for (let j = 1; j < 40; j++) { if (count(j * STEP) > base + pts.length * (o.palmGive || 0.08)) break; ok = j; }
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
            if (inside > base + pts.length * (o.palmGive || 0.08)) break;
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
      // A hilt for a hand, in the hand bone's own space: a bar across the palm along the knuckle line, a little below
      // the knuckles and in front of the palm, sized from the middle finger. { center, dir, radius, length }
      hiltFor(side) {
        const fs = fingers.filter(f => f.side === side), base = r => fs.find(f => f.role === r && f.parent === 'palm');
        const mid = base('Middle'), tip = fs.find(f => f.parent === mid.name), ix = base('Index'), pk = base('Pinky');
        const line = handLineLocal[side].clone(), pn = new V().crossVectors(mid.g.userData.axis, line).normalize();
        let far = 0; for (const m of pieces[tip.name] || []) { m.geometry.computeBoundingSphere(); far = Math.max(far, m.geometry.boundingSphere.center.length() + m.geometry.boundingSphere.radius); }
        const Lf = tip.g.position.length() + far, across = ix.g.position.clone().sub(pk.g.position);
        const radius = Lf * num(o.gripR, 0.22), center = ix.g.position.clone().add(pk.g.position).multiplyScalar(0.5)
          .addScaledVector(line, Lf * num(o.gripDown, 0)).addScaledVector(pn, radius + Lf * num(o.gripOut, 0.06));
        return { center, dir: across.clone().normalize(), radius, length: across.length() * 1.6 + radius * 2, palmNormal: pn };
      },
      // Close a hand on a hilt: each finger's knuckle turns until the finger touches the hilt (or the palm), then its tip
      // does the same. k runs 0 (open) to 1 (closed on it). null lets go.
      setGrip(side, hilt, k = 1) {
        if (!hilt) { grip[side] = null; return; }
        if (!grip[side] || grip[side].hilt !== hilt) { grip[side] = { hilt, solved: solveGrip(side, hilt) }; globalThis.__gripSolved = Object.fromEntries(Object.entries(grip[side].solved).map(([k, v]) => [k, Math.round(v * 57.3)])); }
        grip[side].k = k;
      },
      update() {
        for (const k of ['L', 'R']) follow[k].quaternion.identity().slerp(B['arm' + k].quaternion, 0.5);
        // the claw bone still says how closed each hand is (-0.3 open to 1.5 a fist, as the poses and clips set
        // it); the model's own hand is a half-open claw at about 0.5
        for (const f of fingers) {
          const gr = grip[f.side];
          if (gr) { const a = -f.rest + (gr.solved[f.name] + f.rest) * gr.k; f.applied = a; f.g.quaternion.setFromAxisAngle(f.g.userData.axis, a); continue; }
          // a recorded hand: each segment copies the bends of the joints it stands for, measured from its own rest
          const rec = recorded[f.side];
          if (rec && rec[f.role]) {
            const par = f.parent === 'palm' ? null : fingers.find(x => x.name === f.parent);
            const want = lineAngle(rec[f.role], f.joints, f.thumb) - (par ? lineAngle(rec[f.role], par.joints, par.thumb) : 0);
            // the thumb tip's hinge axis comes out of the cut pointing the other way round from the base's
            let a = f.thumb && f.parent !== 'palm' ? -want - f.rest : want - f.rest;
            if (f.max != null) a = Math.min(a, f.max);
            // a tip folds only as far as the palm allows at its knuckle's bend, and the knuckle keeps the bend the
            // recording gives it, so every finger of a fist sits level
            if (f.cap && par && par.applied != null)
              a = Math.min(a, f.cap[Math.max(0, Math.min(f.cap.length - 1, Math.round(par.applied / STEP) + 8))]);
            // and never folds past TIP_MAX from its knuckle segment: these tips are long single pieces, and one that folds as
            // far as a real fingertip does curls out over the top of the fist
            if (!f.thumb && par) a = Math.min(a, TIP_MAX - f.rest);
            f.applied = a;
            f.g.quaternion.setFromAxisAngle(f.g.userData.axis, a);
            continue;
          }
          const c = (B['claw' + f.side].rotation.x + 0.3) / 1.8 - 0.45;
          const a = f.thumb ? c * (f.seg ? 1.6 : 1.3) : Math.max(-0.35, c * (f.seg ? 1.5 : 1.7));
          f.g.quaternion.setFromAxisAngle(f.g.userData.axis, a);
        }
        // A closed fist keeps a level top: no finger folds up past the line through the other fingers' tops (the index,
        // whose pieces are longer, rose above it). A finger that is closing and sits over that line bends further at
        // the knuckle, then at the tip, until it is under it, and the thumb then lies over it.
        for (const side of ['L', 'R']) {
          // measured along the line from the wrist joint to the middle knuckle, the way the hand points when you look at it
          const md0 = fingers.find(f => f.side === side && f.role === 'Middle' && f.parent === 'palm');
          const rec = recorded[side], hl = md0 && md0.g.position.clone().normalize(), kax = knuckleAxis[side];
          if (!rec || !hl || !kax || grip[side]) { for (const f of fingers) if (f.side === side && f.home) f.g.position.copy(f.home); continue; }
          const fs = ['Index', 'Middle', 'Ring', 'Pinky'].map(r => {
            const b = fingers.find(f => f.side === side && f.role === r && f.parent === 'palm');
            return b && { r, b, t: fingers.find(f => f.parent === b.name) };
          }).filter(Boolean);
          if (fs.length < 4) continue;
          for (const x of fs) { if (!x.b.home) x.b.home = x.b.g.position.clone(); x.b.g.position.copy(x.b.home); }
          const qb = new THREE.Quaternion(), qt = new THREE.Quaternion(), v = new V();
          const top = (x, bA, tA) => {
            qb.setFromAxisAngle(x.b.g.userData.axis, bA); let d = -Infinity;
            for (const p of x.b.samples) d = Math.max(d, v.copy(p).applyQuaternion(qb).add(x.b.g.position).dot(hl));
            if (x.t) { qt.setFromAxisAngle(x.t.g.userData.axis, tA);
              for (const p of x.t.samples) d = Math.max(d, v.copy(p).applyQuaternion(qt).add(x.t.g.position).applyQuaternion(qb).add(x.b.g.position).dot(hl)); }
            return d;
          };
          for (const x of fs) { x.lat = x.b.g.position.dot(kax); x.top = top(x, x.b.applied || 0, x.t ? x.t.applied || 0 : 0); x.closing = (rec[x.r] ? rec[x.r][0] : 0) > 0.6; if ((rec[x.r] ? rec[x.r][0] : 0) > 1.3) x.b.fistTop = x.top; }
          if (o.levelFist === false) continue;
          for (const x of fs) {
            if (!x.closing) continue;
            // against the full fist: a raised finger counts at the height its top had the last time the hand was closed,
            // so lifting one finger leaves the others where they were
            const o3 = fs.filter(y => y !== x).map(y => ({ lat: y.lat, top: y.closing ? y.top : y.b.fistTop })).filter(y => y.top != null);
            if (o3.length < 3) continue;
            // the line through the others' tops, across the hand
            const mx = o3.reduce((a, y) => a + y.lat, 0) / o3.length, my = o3.reduce((a, y) => a + y.top, 0) / o3.length;
            const sxx = o3.reduce((a, y) => a + (y.lat - mx) ** 2, 0), sxy = o3.reduce((a, y) => a + (y.lat - mx) * (y.top - my), 0);
            const limit = my + (sxx > 1e-9 ? sxy / sxx : 0) * (x.lat - mx);
            let bA = x.b.applied || 0, tA = x.t ? x.t.applied || 0 : 0, n = 0;
            while (top(x, bA, tA) > limit && bA + 0.035 <= Math.max(x.b.applied || 0, x.b.max != null ? x.b.max : 1.6) && n++ < 40) bA += 0.035;
            if (n) { x.b.applied = bA; x.b.g.quaternion.setFromAxisAngle(x.b.g.userData.axis, bA); }
            // still over: the whole finger slides back toward the wrist by what's left, by how closed it is, and tucks
            // in under the thumb
            const over = top(x, bA, tA) - limit, k = Math.min(1, Math.max(0, ((rec[x.r] ? rec[x.r][0] : 0) - 0.6) / 0.7));
            // and never far enough to pull away from its knuckle
            if (over > 0) x.b.g.position.copy(x.b.home).addScaledVector(hl, -Math.min(over, 0.009 * s) * k);
            // a tip pushed through the side of the palm by that comes back out in front, under the thumb
            const pg = palmBox[side] && palmBox[side].palm;
            if (pg && x.t) {
              const inPalm = tAng => { qb.setFromAxisAngle(x.b.g.userData.axis, bA); qt.setFromAxisAngle(x.t.g.userData.axis, tAng);
                let n2 = 0; for (const p of x.t.samples) if (pg.containsPoint(v.copy(p).applyQuaternion(qt).add(x.t.g.position).applyQuaternion(qb).add(x.b.g.position))) n2++; return n2; };
              let tA2 = x.t.applied || 0, m = 0;
              while (inPalm(tA2) > x.t.samples.length * 0.06 && m++ < 40) tA2 -= 0.035;
              if (m) { x.t.applied = tA2; x.t.g.quaternion.setFromAxisAngle(x.t.g.userData.axis, tA2); }
            }
          }
        }
        // The thumb in a closing hand: its hinge can't turn it across the palm, so it is aimed instead. By how far the
        // thumb's own recorded joints close, it swings from where its hinge puts it to lie across the front of the
        // fist, pointing at the middle finger's middle segment and resting on it at a slant.
        for (const side of ['L', 'R']) {
          const rec = recorded[side], th = fingers.find(f => f.side === side && f.thumb && f.parent === 'palm'), gr = grip[side];
          if (!th || !th.restDir || (!gr && (!rec || !rec.Thumb))) continue;
          const close = gr ? gr.k : Math.min(1, Math.max(0, ((rec.Thumb[1] || 0) + (rec.Thumb[2] || 0)) / 1.6));
          if (close <= 0) continue;
          const mt = fingers.find(f => f.side === side && f.role === 'Middle' && f.parent !== 'palm'), mesh = mt && (pieces[mt.name] || [])[0];
          if (!mesh) continue;
          B['hand' + side].updateMatrixWorld(true);
          mesh.geometry.computeBoundingSphere();
          const hand = B['hand' + side], tgt = hand.worldToLocal(mesh.geometry.boundingSphere.center.clone().applyMatrix4(mesh.matrixWorld));
          tgt.addScaledVector(palmN[side], mesh.geometry.boundingSphere.radius * num(o.thumbOut, 0.9));
          const aim = t => new THREE.Quaternion().setFromUnitVectors(th.restDir, t.clone().sub(th.g.position).normalize());
          let want = aim(tgt);
          // round a hilt: the aim point moves out in front of the bar until the thumb no longer goes into it
          if (gr) {
            const h = gr.hilt, inH = v => { const d = v.clone().sub(h.center), t = d.dot(h.dir); return Math.abs(t) < h.length / 2 && d.addScaledVector(h.dir, -t).length() < h.radius; };
            const tp = fingers.find(f => f.parent === th.name), pts = [...th.samples.map(p => ({ p, tip: false })), ...(tp ? tp.samples.map(p => ({ p, tip: true })) : [])];
            const into = q => pts.filter(({ p, tip }) => inH(tip ? p.clone().add(tp.g.position).applyQuaternion(q).add(th.g.position) : p.clone().applyQuaternion(q).add(th.g.position))).length;
            for (let n = 0; n < 30 && into(want) > 1; n++) { tgt.addScaledVector(palmN[side], h.radius * 0.15); want = aim(tgt); }
          }
          th.g.quaternion.slerp(want, close);
          const tip = fingers.find(f => f.parent === th.name);
          if (tip) tip.g.quaternion.setFromAxisAngle(tip.g.userData.axis, -tip.rest * (1 - close) - num(o.thumbTip, gr ? 0.6 : 0.35) * close);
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
