"""tools/wb/frametime.py [off|0..4]: frame times of the World Boss page in headless Chrome (software GL, so compare
runs against each other, not with a real GPU). Full quality held (window.__wbFull), 15 s sampled after the fight starts.
  off   today's arena (the stages switched off)      0..4  that phase's look
  BASE=http://127.0.0.1:8794/ flock /home/claude/wt/render.lock python3 tools/wb/frametime.py off"""
import sys, os, time, json
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'boss'))
from shotlib import *
mode = sys.argv[1] if len(sys.argv) > 1 else '0'
with sync_playwright() as p:
    b, page, errs = open_page(p, 1280, 720, 1.0)
    page.evaluate("window.__wbFull = 1" + ("; window.__wbNoStages = 1" if mode == 'off' else ''))
    time.sleep(5); hide(page); page.keyboard.press('Enter'); time.sleep(5); hide(page)
    if mode != 'off':
        page.evaluate("(async () => { const S = _wb.sceneCtl().stages(); await S.ready; S.look(%s, true); })()" % mode)
    time.sleep(3)
    r = page.evaluate("""() => new Promise(res => { const d = []; let last = performance.now(); const t0 = last;
      const f = now => { d.push(now - last); last = now; if (now - t0 < 15000) requestAnimationFrame(f); else res(d); }; requestAnimationFrame(f); })""")
    r.sort(); n = len(r)
    info = page.evaluate("_wb.scene()")
    print(json.dumps({'mode': mode, 'frames': n, 'median_ms': round(r[n // 2], 1), 'p90_ms': round(r[int(n * 0.9)], 1), 'calls': info and info.get('calls'), 'tris': info and info.get('tris'), 'errors': errs[:3]}))
    b.close()
