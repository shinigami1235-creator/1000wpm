"""tools/wb/profile.py [look]: what each part of a stage costs a frame, in one page: the median frame time with
everything, then with each top-level part of the place hidden in turn (software GL, so compare within the run).
  BASE=http://127.0.0.1:8794/ flock /home/claude/wt/render.lock python3 tools/wb/profile.py 0"""
import sys, os, time, json
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'boss'))
from shotlib import *
look = int(sys.argv[1]) if len(sys.argv) > 1 else 0
MEASURE = """(ms) => new Promise(res => { const d = []; let last = performance.now(); const t0 = last;
  const f = now => { d.push(now - last); last = now; if (now - t0 < ms) requestAnimationFrame(f); else { d.sort((a, b) => a - b); res(Math.round(d[d.length >> 1])); } }; requestAnimationFrame(f); })"""
with sync_playwright() as p:
    b, page, errs = open_page(p, 1280, 720, 1.0)
    page.evaluate("window.__wbFull = 1; window.__wbQ = 'medium'; localStorage.setItem('wpm-streamer', '1')")
    time.sleep(5); hide(page); page.keyboard.press('Enter'); time.sleep(4)
    page.evaluate("(async l => { const S = _wb.sceneCtl().stages(); await S.look(l); S.dbg.envRot = 0; })(%d)" % look)
    time.sleep(3)
    parts = page.evaluate("(() => { const S = _wb.sceneCtl().stages(); return S.groups[S.env].children.map((c, i) => i + ':' + (c.name || c.type)); })()")
    # the stages against today's backdrop (the wall of code, grid and data pillars), alternated three times so load
    # from anything else on the machine hits both the same
    A, Bm = [], []
    for k in range(3):
        A.append(page.evaluate(MEASURE, 5000))
        page.evaluate("(() => { const S = _wb.sceneCtl().stages(); S.groups[S.env].visible = false; })()"); Bm.append(page.evaluate(MEASURE, 5000))
        page.evaluate("(() => { const S = _wb.sceneCtl().stages(); S.groups[S.env].visible = true; })()")
    out = {'stages': A, 'no place': Bm}
    for i, n in enumerate(parts):
        page.evaluate("i => { const S = _wb.sceneCtl().stages(); S.groups[S.env].children[i].visible = false; }", i)
        out['-' + n] = page.evaluate(MEASURE, 4000)
        page.evaluate("i => { const S = _wb.sceneCtl().stages(); S.groups[S.env].children[i].visible = true; }", i)
    print(json.dumps(out, indent=0)); print('errors', errs[:3]); b.close()
