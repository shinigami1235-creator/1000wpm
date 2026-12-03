"""Records the moving parts of Sovereign Protocol's Clash frame by frame and reports the pops: a part that jumps or changes
speed far faster than the frames around it. The page clock runs at a twentieth, so every frame is a small step of game time.

    python3 tools/superboss/sv_motion.py OUT.json won|lost [secs] [port]
"""
import sys, json, time, math
from playwright.sync_api import sync_playwright
out, how = sys.argv[1], sys.argv[2]
secs = float(sys.argv[3]) if len(sys.argv) > 3 else 9.0
port = sys.argv[4] if len(sys.argv) > 4 else '8799'
S = 0.05
CLOCK = """(() => { const S = %s, p0 = performance.now(), d0 = Date.now(), pn = performance.now.bind(performance), dn = Date.now;
  performance.now = () => p0 + (pn() - p0) * S; Date.now = () => d0 + (dn() - d0) * S;
  const st = window.setTimeout, si = window.setInterval, raf = window.requestAnimationFrame;
  window.setTimeout = (f, ms, ...x) => st(f, (ms || 0) / S, ...x); window.setInterval = (f, ms, ...x) => si(f, (ms || 0) / S, ...x);
  window.requestAnimationFrame = cb => raf(() => cb(performance.now()));
  try { localStorage.setItem('wpm-skip-intro','1'); localStorage.setItem('wpm-fell-in','1'); localStorage.setItem('wpm-boss-trained','1'); localStorage.setItem('buddy-met','1'); } catch (e) {}
  window.__sbFull = true; })();""" % S
REC = """(() => { window.__mt = []; const go = () => { const m = window._sb && _sb.model && _sb.model(); const r = m && m.trace && m.trace(); if (r) __mt.push(r); if (!window.__mtStop) requestAnimationFrame(go); }; requestAnimationFrame(go); })()"""
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    ctx = b.new_context(viewport={'width': 1280, 'height': 720}); ctx.add_init_script(CLOCK)
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(f'http://127.0.0.1:{port}/index.html#/superboss/stream/sovereign/typemaster')
    pg.wait_for_function('window._sb', timeout=120000); time.sleep(4)
    pg.evaluate("document.querySelectorAll('.buddy').forEach(b => b.remove())")
    pg.evaluate('_sb.start()'); time.sleep(4.5 / S)
    pg.evaluate('_sb.artHp(999)')
    pg.evaluate("window.__clashPush = %s" % ('1.4' if how == 'won' else '0'))
    time.sleep(1.0 / S)
    pg.evaluate(REC); pg.evaluate("window.__sbForce = 'clash'")
    time.sleep(secs / S)
    pg.evaluate('window.__mtStop = true')
    fr = pg.evaluate('window.__mt')
    b.close()
json.dump(fr, open(out, 'w'))
print(len(fr), 'frames', 'errors', errs[:3])
