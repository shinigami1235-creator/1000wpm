"""Storyboard stills of a 100-combo cutscene, rendered in the game itself (js/app/combat/cine/).
  python3 tools/cine/stills.py doom out_dir 0.6,2.5,4.0 [--mode wb|sb|rush] [--size 1280x720]
The cutscene runs on a held clock (Cine.manual) and is stepped to each time, so a still of a moment is the same
every run. BASE defaults to http://localhost:8796/."""
import os, sys, os, time, json, argparse
from playwright.sync_api import sync_playwright
ap = argparse.ArgumentParser()
ap.add_argument('plan', help='id=t,t,t[/id=t,t]'); ap.add_argument('out')
ap.add_argument('--mode', default='wb'); ap.add_argument('--size', default='1280x720'); ap.add_argument('--keep', action='store_true')
a = ap.parse_args()
BASE = os.environ.get('BASE', 'http://localhost:8796/')
W, H = map(int, a.size.split('x'))
def wait(pg, expr, timeout=120):
    # the game's CSP blocks wait_for_function (it evals), so poll with evaluate
    t0 = time.time()
    while time.time() - t0 < timeout:
        try:
            if pg.evaluate(expr): return True
        except Exception: pass
        time.sleep(0.25)
    raise TimeoutError(expr)
ROUTES = {'wb': '#/boss', 'sb': '#/superboss/stream/hydra/typemaster', 'rush': '#/play/rush'}
os.makedirs(a.out, exist_ok=True)
plan = [(x.split('=')[0], [float(t) for t in x.split('=')[1].split(',')]) for x in a.plan.split('/')]
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'])
    ctx = b.new_context(viewport={'width': W, 'height': H})
    ctx.add_init_script(os.environ.get('CINE_INIT', ''))   # extra page setup for a test, e.g. CINE_INIT="localStorage.setItem('cineSat','rebuilt')"
    ctx.add_init_script("for (const k of ['wpm-skip-intro','wpm-fell-in','wpm-boss-trained','buddy-met']) localStorage.setItem(k,'1'); window.__wbFull = true; window.__sbFull = true;"
                        "{ let s = 7; Math.random = () => ((s = Math.imul(s ^ (s >>> 15), 2654435761) >>> 0) / 4294967296); }")
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append('console: ' + m.text) if m.type == 'error' else None)
    pg.goto(BASE + 'index.html' + ROUTES[a.mode])
    get = {'wb': "window._wb && _wb.sceneCtl()", 'sb': "window._sb && _sb.arena().scene", 'rush': "window._rush && _rush.sceneCtl()"}[a.mode]
    if a.mode == 'wb':
        time.sleep(4); pg.keyboard.press('Enter')
    if a.mode == 'sb':
        wait(pg, '!!window._sb', 60); time.sleep(3); pg.evaluate('_sb.start && _sb.start()')
    if a.mode == 'rush':
        wait(pg, '!!window._rush', 60); time.sleep(2); pg.evaluate('_rush.start()')
    wait(pg, f"(() => {{ const s = {get}; return !!(s && s.cineCtx && s.cineCtx() && window.Cine); }})()", 90)
    time.sleep(6)
    # no idle knockout while the stills take minutes, and the demo raid's bots don't wear the boss down meanwhile
    if a.mode == 'wb': pg.evaluate('window._wb && (_wb.bat && _wb.bat.hold(true), _wb.simScale && _wb.simScale(0))')
    pg.evaluate("document.querySelectorAll('.buddy, .modal-drop, .ach-pop').forEach(b => b.remove())")
    for sid, times in plan:
        sub = os.path.join(a.out, sid); os.makedirs(sub, exist_ok=True)
        if a.mode == 'wb': pg.evaluate('window._wb && _wb.setFrac && _wb.setFrac(0.8)'); time.sleep(2)
        pg.evaluate(f"(() => {{ Cine.manual = true; window.__cineDone = false; Cine.play('{sid}', {get}.cineCtx()).then(() => window.__cineDone = true); }})()")
        t = 0.0
        for i, at in enumerate(times):
            pg.evaluate(f'Cine.step({at - t})'); t = at
            wait(pg, f"!!(Cine.state() && Math.abs(Cine.state().t - {at}) < 0.02)")
            time.sleep(0.8)
            path = os.path.join(sub, f'{sid}_{i + 1:02d}_{at:05.2f}s.png')
            pg.screenshot(path=path)
            print(path, pg.evaluate('JSON.stringify(Cine.state())'))
        pg.evaluate('Cine.step(30)')
        wait(pg, 'window.__cineDone === true', 60)
        time.sleep(1.5)
    print('\n'.join(errs[:20]))
    b.close()
