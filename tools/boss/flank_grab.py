"""flank_grab.py: the memory grab's prongs on a flank squad, and the prong brightness over the wind-up with
Reduce flashing on and off. python3 tools/boss/flank_grab.py OUT [WxH] [calm 1|0]"""
import sys, time, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from shotlib import *
out = sys.argv[1]; os.makedirs(out, exist_ok=True)
W, H = (int(x) for x in (sys.argv[2] if len(sys.argv) > 2 else '1920x940').split('x'))
CALM = (sys.argv[3] if len(sys.argv) > 3 else '1') == '1'
S = 0.08
PROBE = r"""() => { const d = _wb.sceneCtl().dbg(); const tb = d.grabTell; if (!tb.mesh.visible) return null;
  const m = new d.THREE.Matrix4(), a = new d.THREE.Vector3(), q = new d.THREE.Quaternion(), s = new d.THREE.Vector3(), out = [];
  for (let i = 0; i < tb.mesh.count; i++) { tb.mesh.getMatrixAt(i, m); m.decompose(a, q, s); const b = a.clone().add(new d.THREE.Vector3(0, 1, 0).applyQuaternion(q).multiplyScalar(s.y));
    const pa = a.clone().project(d.camera), pb = b.clone().project(d.camera); out.push([+pa.x.toFixed(2), +pa.y.toFixed(2), +pb.x.toFixed(2), +pb.y.toFixed(2)]); }
  return { k: +tb.mesh.geometry.attributes.aK.getX(0).toFixed(3), uT: +tb.mesh.material.uniforms.uT.value.toFixed(2), pulse: tb.mesh.material.uniforms.uPulse ? tb.mesh.material.uniforms.uPulse.value : null, p: out, t: performance.now() / 1000 }; }"""
CTX = r"""(k) => { const d = _wb.sceneCtl().dbg(), ri = _wb.sceneCtl().raidInfo(); const P = a => { const v = new d.THREE.Vector3(...a).project(d.camera); return [+v.x.toFixed(2), +v.y.toFixed(2)]; };
  return { boss: P(d.root.position.toArray()), pos: ri.pos.map(P) }; }"""
with sync_playwright() as p:
    b, page, errs = open_page(p, W, H, S, '#/boss')
    page.evaluate(f"localStorage.setItem('wpm-breach-settings', JSON.stringify({{reduceFlash: {str(CALM).lower()}}}))")
    page.reload(); time.sleep(real(S, 3)); hide(page)
    page.keyboard.press('Enter'); time.sleep(real(S, 6)); hide(page)
    res = {}
    for k in (1, 2):
        # wait for a quiet moment, then send the grab at flank squad k
        time.sleep(real(S, 2))
        page.evaluate(f"_wb.sceneCtl().sideAttack({k}, 'grab', 'hit')")
        t0 = game_now(page); trace = []; shots = 0
        while game_now(page) - t0 < 1.6:
            r = page.evaluate(PROBE)
            u = (game_now(page) - t0) / 1.3
            if r: trace.append(r)
            if r and shots < 2 and ((shots == 0 and u > 0.5) or (shots == 1 and u > 0.86)):
                page.evaluate("_wb.pause(true)"); speed(page, 0.0005); hide(page)
                page.screenshot(path=f"{out}/flank{k}_{'calm' if CALM else 'full'}_{shots}.png"); shots += 1
                print('shot', k, shots, json.dumps(r), page.evaluate(CTX, k))
                page.evaluate("_wb.pause(false)"); speed(page, S)
            time.sleep(0.01)
        res[k] = trace
        time.sleep(real(S, 4))
    json.dump(res, open(f"{out}/trace_{'calm' if CALM else 'full'}.json", 'w'))
    for k, tr in res.items():
        ks = [x['k'] for x in tr]
        offs = sum(1 for x in tr for q in x['p'] if max(abs(q[0]), abs(q[1]), abs(q[2]), abs(q[3])) > 1)
        print('squad', k, 'samples', len(tr), 'k', ks[:3], '...', ks[-8:], 'pulse', tr[-1]['pulse'] if tr else None, 'offscreen ends', offs)
    print('errors', errs[:6])
    b.close()
