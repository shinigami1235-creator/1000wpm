"""flank_cmp.py: a flank-squad memory grab frozen at 60% of its wind-up on the fight camera, drawn with the first
prong placement (centred 2.1 m over the floor, fixed size) and the current one (centred on the bots, sized by
distance), with a crop round the squad. python3 tools/boss/flank_cmp.py OUT k"""
import sys, time, os, json, base64
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from shotlib import *
out = sys.argv[1]; os.makedirs(out, exist_ok=True); K = int(sys.argv[2])
S = 0.08
SHOOT = r"""(k) => { const d = _wb.sceneCtl().dbg(); const { THREE, camera, composer, renderer, evs, flight, raidPos } = d; const tb = d.grabTell, V = THREE.Vector3;
  const x = evs.filter(e => e.side === k && e.kind === 'grab').pop(); if (!x) return null;
  const W = renderer.domElement.width, H = renderer.domElement.height;
  const P = v => { const c = v.clone().project(camera); return [Math.round((c.x + 1) / 2 * W), Math.round((1 - c.y) / 2 * H)]; };
  const ta = x.at.clone(), w = 0.6, ease = u => 1 - Math.pow(1 - u, 3), right = new V().setFromMatrixColumn(camera.matrixWorld, 0).setY(0).normalize();
  const bots = flight.members[k].filter(i => i < 12).map(i => raidPos[i].clone());
  const mid = bots.reduce((a, b) => a.add(b), new V()).multiplyScalar(1 / bots.length);
  function draw(cy, rs, ws) { tb.begin(); const R = (5.6 - 2.6 * ease(w)) * rs;
    for (let j = 0; j < 4; j++) { const a = j * Math.PI / 2 + Math.PI / 4, cx = Math.cos(a), sy = Math.sin(a);
      tb.set(ta.clone().addScaledVector(right, cx * R).setY(cy + sy * R * 0.8), ta.clone().addScaledVector(right, cx * R * 0.45).setY(cy + sy * R * 0.45 * 0.8), { k: 0.9, w: (0.24 + 0.08 * w) * ws, taper: 0.06, t: 0 }); }
    tb.end(); composer.render(0.016); return renderer.domElement.toDataURL('image/png'); }
  const zs = camera.position.distanceTo(ta.clone().setY(mid.y + 0.2)), cl = (v, a, b) => Math.min(b, Math.max(a, v));
  return { before: draw(ta.y + 2.1, 1, 1), after: draw(cl(mid.y - 0.3, 2.1, 4), 1, cl(zs / 20, 1, 1.6)), midY: +mid.y.toFixed(2), zs, bots: bots.map(P), mid: P(mid), floor: P(ta), dist: +camera.position.distanceTo(mid).toFixed(1), W, H };
}"""
with sync_playwright() as p:
    b, page, errs = open_page(p, 1600, 900, S, '#/boss')
    time.sleep(real(S, 3)); hide(page); page.keyboard.press('Enter'); time.sleep(real(S, 6)); hide(page)
    for attempt in range(25):
        time.sleep(real(S, 1.5))
        if page.evaluate("_wb.sceneCtl().director().shot()") != 'game': continue
        page.evaluate(f"_wb.sceneCtl().sideAttack({K}, 'grab', 'hit')")
        t0 = game_now(page)
        while (game_now(page) - t0) / 1.3 < 0.6: time.sleep(0.01)
        page.evaluate("_wb.pause(true)"); speed(page, 0.0005)
        shot = page.evaluate("_wb.sceneCtl().director().shot()")
        r = page.evaluate(SHOOT, K) if shot == 'game' else None
        if r:
            for n in ('before', 'after'): open(f"{out}/cmp{K}_{n}.png", 'wb').write(base64.b64decode(r.pop(n).split(',')[1]))
            print(json.dumps(r)); break
        page.evaluate("_wb.pause(false)"); speed(page, S); time.sleep(real(S, 3))
    print('errors', errs[:4]); b.close()
