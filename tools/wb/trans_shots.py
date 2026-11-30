"""tools/wb/trans_shots.py OUT [times]: stills of the two stage transitions from the game itself, the scene filling
the frame. Jumps the demo raid to Corrupted (the vaults get built), then slows the clock to a twentieth and jumps to
Memory leak (the fall), shooting at each time in the cutscene; then the same into Kernel exposed (the rise).
  BASE=http://127.0.0.1:8794/ flock /home/claude/wt/render.lock python3 tools/wb/trans_shots.py /tmp/wbs/trans 0.6,1.5,2.6,3.8,4.7,5.6"""
import sys, os, time
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'boss'))
from shotlib import *
from stills import FULL
out = sys.argv[1]; times = [float(x) for x in (sys.argv[2] if len(sys.argv) > 2 else '0.6,1.5,2.6,3.8,4.7,5.6').split(',')]
os.makedirs(out, exist_ok=True)
U = "(() => { const S = _wb.sceneCtl().stages(), m = S.moves && S.moves.trans; return m ? performance.now() / 1000 - m.t0 : null; })()"
with sync_playwright() as p:
    b, page, errs = open_page(p, 1280, 720, 1.0)
    time.sleep(5); hide(page); page.keyboard.press('Enter'); time.sleep(5); hide(page)
    page.evaluate(FULL)
    page.evaluate("_wb.jump(1)"); time.sleep(10)
    for name, ph in (('fall', 2), ('rise', 3)):
        speed(page, 0.05)
        page.evaluate(f"_wb.jump({ph})")
        while page.evaluate(U) is None: time.sleep(0.2)
        for k in times:
            while (page.evaluate(U) or 99) < k: time.sleep(0.1)
            page.evaluate("_wb.sceneCtl().charge(0, 0)")
            page.screenshot(path=f"{out}/{name}_{k:04.1f}.png"); print(name, k, flush=True)
        speed(page, 1.0)
        while page.evaluate(U) is not None: time.sleep(0.3)
        time.sleep(8)   # the roof gets built 4 s into Memory leak
    print('errors', errs[:6]); b.close()
