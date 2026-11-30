"""Boss Rush review stills (1 Dec 2026, the moves pass): plays a scripted stretch of one or more boss fights in headless
Chrome on a slowed clock and saves numbered screenshots, the same moments every run, for before/after rounds.

python3 tools/rush/moves_shots.py <out dir> [--bosses 1,2,3] [--port 8802] [--slow 0.25] [--secs 9] [--every 0.3]
                                  [--size 1280x720] [--bench]

Script per boss: the entrance is skipped, then words are typed at about 70 wpm, a wind-up is forced 1.5 s in and
blocked (its counter words typed), a second one 5 s in is left to land, and the words keep coming between them.
--bench prints the scene's frame cost (_rush.sceneCtl().bench) per boss. Needs Playwright, Chrome.
"""
import argparse, json, os, time
from playwright.sync_api import sync_playwright

p = argparse.ArgumentParser()
p.add_argument('out'); p.add_argument('--bosses', default='1')
p.add_argument('--port', type=int, default=8802); p.add_argument('--slow', type=float, default=0.25)
p.add_argument('--secs', type=float, default=9); p.add_argument('--every', type=float, default=0.3)
p.add_argument('--size', default='1280x720'); p.add_argument('--bench', action='store_true')
p.add_argument('--nofull', action='store_true')
a = p.parse_args()
S = a.slow
W, H = map(int, a.size.split('x'))
os.makedirs(a.out, exist_ok=True)
CLOCK = """(() => { const S = %s, p0 = performance.now(), d0 = Date.now(), pn = performance.now.bind(performance), dn = Date.now;
  performance.now = () => p0 + (pn() - p0) * S; Date.now = () => d0 + (dn() - d0) * S;
  const st = window.setTimeout, si = window.setInterval, raf = window.requestAnimationFrame;
  window.setTimeout = (f, ms, ...x) => st(f, (ms || 0) / S, ...x); window.setInterval = (f, ms, ...x) => si(f, (ms || 0) / S, ...x);
  window.requestAnimationFrame = cb => raf(() => cb(performance.now()));
  try { for (const k of ['wpm-skip-intro','wpm-fell-in','wpm-boss-trained','buddy-met']) localStorage.setItem(k, '1'); } catch (e) {}
  %s })();""" % (S, '' if a.nofull else 'window.__rushFull = true;')
real = lambda gs: gs / S
res = {}
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'])
    ctx = b.new_context(viewport={'width': W, 'height': H})
    ctx.add_init_script(CLOCK)
    page = ctx.new_page(); errs = []
    page.on('pageerror', lambda e: errs.append(str(e)))
    J = page.evaluate
    page.goto(f'http://127.0.0.1:{a.port}/index.html#/play/rush')
    while not J('!!window._rush'): time.sleep(0.3)
    J("document.querySelectorAll('.buddy').forEach(b => b.remove())")
    J('_rush.start()')
    for n in [int(x) for x in a.bosses.split(',')]:
        J(f'_rush.jump({n})')
        t0 = time.time()
        while J("(_rush.state() || {}).phase") != 'fight' and time.time() - t0 < real(14): time.sleep(0.2)
        J("_rush.heal(); document.querySelectorAll('.modal, .drop-modal, .ach-modal').forEach(m => m.remove())")
        time.sleep(real(0.6))
        boss = J('_rush.plan().boss')
        if a.bench:
            res[boss] = J('_rush.sceneCtl().bench(4)')
        g0 = J('performance.now()') / 1000
        nxt_word = 0.0; shot = 0; atk1 = atk2 = False; blocked = []
        while True:
            g = J('performance.now()') / 1000 - g0
            if g > a.secs: break
            if not atk1 and g > 1.5: atk1 = True; J('_rush.attack()')
            if not atk2 and g > 5.0: atk2 = True; J('_rush.attack()'); blocked = ['skip']
            chips = J("_rush.chips().filter(c => c.kind === 'block').map(c => c.word)")
            if chips and not blocked and g > 2.3:
                for w in chips: J(f'_rush.type({json.dumps(w)})')
                blocked = chips
            elif g >= nxt_word:
                J('_rush.type(_rush.top())'); nxt_word = g + 0.85
            if g >= shot * a.every:
                page.screenshot(path=os.path.join(a.out, f'{boss}_{shot:03d}.png'))
                shot += 1
            J('_rush.heal()')
    b.close()
print(json.dumps({'bench': res, 'errors': errs[:5]}))
