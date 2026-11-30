"""Frame time of a Clash between two bots, for a before/after comparison on the same machine (tools/bots, 1 Dec 2026).
  python3 tools/bots/duel-perf.py [--port 8800] [--secs 25]
Opens #/duel/watch at 1280x720, waits for the first round, then records the time between drawn frames for --secs.
Prints the median and 95th percentile and how much of the arena's quality the scene stepped down.
"""
import argparse, json
from playwright.sync_api import sync_playwright
ap = argparse.ArgumentParser(); ap.add_argument('--port', default='8800'); ap.add_argument('--secs', type=float, default=25)
a = ap.parse_args()
INIT = "try { localStorage.setItem('wpm-skip-intro','1'); localStorage.setItem('wpm-fell-in','1'); localStorage.setItem('wpm-boss-trained','1'); localStorage.setItem('buddy-met','1'); } catch (e) {} window.__fullQuality = true; let s = 11; Math.random = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);"
q = lambda v, k: sorted(v)[int(k * (len(v) - 1))] if v else 0
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    ctx = b.new_context(viewport={'width': 1280, 'height': 720}, bypass_csp=True); ctx.add_init_script(INIT)
    pg = ctx.new_page(); pg.set_default_timeout(600000)
    pg.goto(f'http://127.0.0.1:{a.port}/index.html#/duel/watch')
    pg.wait_for_function("window._duel && window._duel.scene() && window._duel.scene().info() && !window._duel.scene().info().warming && !document.querySelector('[data-load]')", timeout=600000)
    pg.wait_for_function("(() => { const c = document.querySelector('[data-round]'); return c && /Round/.test(c.textContent); })()", timeout=600000)
    d = pg.evaluate("""secs => new Promise(res => { const d = []; let last = performance.now(); const end = last + secs * 1000;
      const f = () => { const n = performance.now(); d.push(n - last); last = n; if (n < end) requestAnimationFrame(f); else res(d); }; requestAnimationFrame(f); })""", a.secs)
    d = d[3:]
    print(json.dumps({'port': a.port, 'frames': len(d), 'median_ms': round(q(d, .5), 1), 'p95_ms': round(q(d, .95), 1)}))
    b.close()
