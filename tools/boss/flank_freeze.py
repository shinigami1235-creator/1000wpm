"""flank_freeze.py: freeze a flank-squad memory grab at about 60% of its wind-up and render the fight camera
normally and with the prongs drawn through everything, to see what hides them. python3 tools/boss/flank_freeze.py OUT k"""
import sys, time, os, json, base64
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from shotlib import *
out = sys.argv[1]; os.makedirs(out, exist_ok=True); K = int(sys.argv[2]); tag = sys.argv[3] if len(sys.argv) > 3 else ''
S = 0.08
SHOOT = r"""(k) => { const d = _wb.sceneCtl().dbg(); const { THREE, camera, composer, renderer } = d; const tb = d.grabTell;
  const res = {}; const P = v => { const c = v.clone().project(camera); return [Math.round((c.x + 1) / 2 * renderer.domElement.width), Math.round((1 - c.y) / 2 * renderer.domElement.height)]; };
  const m = new THREE.Matrix4(), a = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(), ends = [];
  for (let i = 0; i < tb.mesh.count; i++) { tb.mesh.getMatrixAt(i, m); m.decompose(a, q, s); ends.push(P(a), P(a.clone().add(new THREE.Vector3(0, 1, 0).applyQuaternion(q).multiplyScalar(s.y)))); }
  res.ends = ends; res.boss = P(d.root.position); res.cam = camera.position.toArray().map(x => +x.toFixed(1)); res.w = renderer.domElement.width; res.h = renderer.domElement.height;
  composer.render(0.016); res.normal = renderer.domElement.toDataURL('image/png');
  tb.mesh.material.depthTest = false; composer.render(0.016); res.xray = renderer.domElement.toDataURL('image/png'); tb.mesh.material.depthTest = true;
  return res; }"""
with sync_playwright() as p:
    b, page, errs = open_page(p, 1600, 900, S, '#/boss')
    time.sleep(real(S, 3)); hide(page); page.keyboard.press('Enter'); time.sleep(real(S, 6)); hide(page)
    done = False
    for attempt in range(8):
        time.sleep(real(S, 2))
        page.evaluate(f"_wb.sceneCtl().sideAttack({K}, 'grab', 'hit')")
        t0 = game_now(page)
        while game_now(page) - t0 < 1.3:
            u = (game_now(page) - t0) / 1.3
            if u > 0.55:
                page.evaluate("_wb.pause(true)"); speed(page, 0.0005)
                r = page.evaluate(SHOOT, K)
                bx, by = r['boss']
                ok = 0.3 * r['h'] < by < 1.25 * r['h'] and r['ends']
                print('attempt', attempt, 'boss', r['boss'], 'ends', r['ends'], 'cam', r['cam'], 'ok', bool(ok))
                if ok:
                    for n in ('normal', 'xray'): open(f"{out}/flank{K}{tag}_{n}.png", 'wb').write(base64.b64decode(r[n].split(',')[1]))
                    json.dump({k: v for k, v in r.items() if k not in ('normal', 'xray')}, open(f"{out}/flank{K}{tag}.json", 'w')); done = True
                page.evaluate("_wb.pause(false)"); speed(page, S); break
            time.sleep(0.01)
        if done: break
        time.sleep(real(S, 3))
    print('errors', errs[:4]); b.close()
