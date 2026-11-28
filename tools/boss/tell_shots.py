"""tell_shots.py: before/after of the World Boss aim beams (js/app/tell-beams.js) at one frozen moment, from the
fight camera, a side camera and a close-up of the claw. "before" redraws the old hairlines in the same frame.
python3 tools/boss/tell_shots.py OUT [WxH] [n] [kind: grab|sight]"""
import sys, time, os, json, base64
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from shotlib import *
out = sys.argv[1]; os.makedirs(out, exist_ok=True)
W, H = (int(x) for x in (sys.argv[2] if len(sys.argv) > 2 else '1920x940').split('x'))
N = int(sys.argv[3]) if len(sys.argv) > 3 else 1
KIND = sys.argv[4] if len(sys.argv) > 4 else 'grab'
route = os.environ.get('ROUTE', '#/boss')
S = 0.6
WATCH = r"""(kind) => { const d = _wb.sceneCtl().dbg(); if (!d) return 0; const tb = kind === 'grab' ? d.grabTell : d.sightTell;
  if (!tb.mesh.visible) return 0; const m = new d.THREE.Matrix4(), v = new d.THREE.Vector3(); tb.mesh.getMatrixAt(0, m); v.setFromMatrixPosition(m).project(d.camera);
  if (Math.abs(v.x) > 0.8 || Math.abs(v.y) > 0.8 || v.z > 1) return 0; return tb.mesh.geometry.attributes.aK.getX(0); }"""
SHOOT = r"""(kind) => {
  const d = _wb.sceneCtl().dbg(); const { THREE, scene, camera, composer, renderer, kit } = d; const V = THREE.Vector3;
  const tb = kind === 'grab' ? d.grabTell : d.sightTell, g = d.extras[4];
  const m = new THREE.Matrix4(), from = [], to = [], pos = new V(), q = new THREE.Quaternion(), s = new V();
  for (let i = 0; i < tb.mesh.count; i++) { tb.mesh.getMatrixAt(i, m); m.decompose(pos, q, s); from.push(pos.clone()); to.push(pos.clone().add(new V(0, 1, 0).applyQuaternion(q).multiplyScalar(s.y))); }
  // a fixed brightness for both versions: the grab's at w = 0.6 of its wind-up (no flicker yet)
  const KF = kind === 'grab' ? 0.62 : 0.7, aKa = tb.mesh.geometry.attributes.aK;
  for (let i = 0; i < tb.mesh.count; i++) aKa.setX(i, KF); aKa.needsUpdate = true;
  const k = KF;
  const tgt = to.reduce((a, b) => a.add(b), new V()).multiplyScalar(1 / to.length);
  const src = from.reduce((a, b) => a.add(b), new V()).multiplyScalar(1 / from.length);
  if (kind === 'grab') { kit.fists[1].at.getWorldPosition(src); tgt.y -= 0.2; }   // prongs end 1.4 over the target, the old lines 1.2
  // the old lines, exactly as the old code drew them
  const old = [];
  if (kind === 'grab') {
    const fp = new V(); kit.fists[1].at.getWorldPosition(fp); const ta = tgt.clone(); ta.y -= 1.2;
    for (let j = 0; j < 4; j++) old.push([fp.clone().add(new V((j - 1.5) * 0.9, -0.8 + (j % 2) * 0.6, 0.4)), ta.clone().add(new V((j - 1.5) * 0.7, 1.2, 0))]);
  } else {
    // the head anchor is not exposed; the old sight began 1.2 below it, and the head anchor sits on the head bone
    const ah = new V(); kit.bones.head.getWorldPosition(ah); old.push([ah.clone().setY(ah.y - 1.2), to[0].clone()]);
  }
  const w = Math.max(0, (k - 0.2) / 0.7), oldOp = kind === 'grab' ? 0.15 + 0.6 * w : k;
  const mid = src.clone().lerp(tgt, 0.5), dir = tgt.clone().sub(src); dir.y = 0; dir.normalize();
  const side = new V(dir.z, 0, -dir.x);
  const cams = { game: null, side: { p: mid.clone().addScaledVector(side, 30).setY(mid.y + 5), l: mid } ,
                 claw: { p: src.clone().addScaledVector(side, 7).addScaledVector(dir, 3).setY(src.y + 1.5), l: src.clone().addScaledVector(dir, 2).setY(src.y - 1) } };
  const save = { p: camera.position.clone(), q: camera.quaternion.clone(), fov: camera.fov };
  const pr = renderer.getPixelRatio(); renderer.setPixelRatio(1); composer.setPixelRatio && composer.setPixelRatio(1);
  const sz = renderer.getSize(new THREE.Vector2()); composer.setSize(sz.x, sz.y);
  const shots = {};
  function shoot(tag) {
    for (const [n, c] of Object.entries(cams)) {
      if (c) { camera.position.copy(c.p); camera.lookAt(c.l); camera.fov = n === 'claw' ? 40 : 45; camera.updateProjectionMatrix(); }
      else { camera.position.copy(save.p); camera.quaternion.copy(save.q); camera.fov = save.fov; camera.updateProjectionMatrix(); }
      camera.updateMatrixWorld(); composer.render(0.016);
      shots[tag + '_' + n] = renderer.domElement.toDataURL('image/png');
    }
    camera.position.copy(save.p); camera.quaternion.copy(save.q); camera.fov = save.fov; camera.updateProjectionMatrix();
  }
  shoot('after');
  // before: hide the new beams, show the old lines
  tb.mesh.visible = false;
  let line;
  if (kind === 'grab') {
    const a = g.geometry.attributes.position.array; old.forEach((o, i) => a.set([o[0].x, o[0].y, o[0].z, o[1].x, o[1].y, o[1].z], i * 6));
    g.geometry.attributes.position.needsUpdate = true; g.geometry.setDrawRange(0, 8); g.material.opacity = oldOp; g.visible = true;
  } else {
    const a = d.sight.geometry.attributes.position.array; a.set([old[0][0].x, old[0][0].y, old[0][0].z, old[0][1].x, old[0][1].y, old[0][1].z]);
    d.sight.geometry.attributes.position.needsUpdate = true; d.sight.material.opacity = oldOp; d.sight.visible = true;
  }
  shoot('before');
  tb.mesh.visible = true; g.visible = false; d.sight.visible = false;
  renderer.setPixelRatio(pr); composer.setPixelRatio && composer.setPixelRatio(pr); composer.setSize(sz.x, sz.y);
  const prj = from.concat(to).map(v => { const c = v.clone().project(camera); return [Math.round((c.x + 1) * 600), Math.round((1 - c.y) * 284), +c.z.toFixed(3)]; });
  return { cam: camera.position.toArray().map(x => +x.toFixed(2)), prj, shots, k, src: src.toArray(), tgt: tgt.toArray(), from: from.map(v => v.toArray().map(x => +x.toFixed(2))), old: old.map(o => o.map(v => v.toArray().map(x => +x.toFixed(2)))) };
}"""
with sync_playwright() as p:
    b, page, errs = open_page(p, W, H, S, route)
    time.sleep(real(S, 3)); hide(page)
    page.keyboard.press('Enter'); time.sleep(real(S, 5)); hide(page)
    page.evaluate("_wb.jump(1)")
    got = 0; t0 = time.time(); fts = []
    while got < N and time.time() - t0 < 1000:
        k = page.evaluate(WATCH, KIND)
        if k and 0.45 < k < 0.72:
            page.evaluate("_wb.pause(true)"); speed(page, 0.0005); hide(page)
            page.screenshot(path=f"{out}/{KIND}{got}_page.png")
            r = page.evaluate(SHOOT, KIND)
            for n, u in r.pop('shots').items():
                open(f"{out}/{KIND}{got}_{n}.png", 'wb').write(base64.b64decode(u.split(',')[1]))
            print(KIND, got, json.dumps(r))
            page.evaluate("_wb.pause(false)"); speed(page, S); got += 1
            time.sleep(real(S, 4))
        else:
            time.sleep(0.06)
    print('errors', errs[:6])
    b.close()
