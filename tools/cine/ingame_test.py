"""Doom in the game: open a boss mode, reach the 100 specials, type doom, and check the cutscene plays and the fight
carries on after. Saves stills along the way.

  python3 tools/cine/ingame_test.py wb|sb|rush OUTDIR      (BASE defaults to http://localhost:8799/)
"""
import json, os, sys, time
from playwright.sync_api import sync_playwright

mode, out = sys.argv[1], sys.argv[2]
WORD = sys.argv[3] if len(sys.argv) > 3 else 'doom'
os.makedirs(out, exist_ok=True)
BASE = os.environ.get('BASE', 'http://localhost:8799/')
ROUTES = {'wb': '#/boss', 'sb': '#/superboss/stream/hydra/typemaster', 'rush': '#/play/rush'}
API = {'wb': '_wb', 'sb': '_sb', 'rush': '_rush'}[mode]
GET = {'wb': "window._wb && _wb.sceneCtl()", 'sb': "window._sb && _sb.arena().scene", 'rush': "window._rush && _rush.sceneCtl()"}[mode]


def wait(pg, expr, timeout=240):
    t0 = time.time()
    while time.time() - t0 < timeout:
        try:
            if pg.evaluate(expr): return True
        except Exception: pass
        time.sleep(0.2)
    raise TimeoutError(expr)


with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'])
    ctx = b.new_context(viewport={'width': 1280, 'height': 720})
    ctx.add_init_script("for (const k of ['wpm-skip-intro','wpm-fell-in','wpm-boss-trained','buddy-met']) localStorage.setItem(k,'1');")
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append('console: ' + m.text) if m.type == 'error' else None)
    pg.goto(BASE + 'index.html' + ROUTES[mode])
    if mode == 'wb': time.sleep(4); pg.keyboard.press('Enter')
    if mode == 'sb': wait(pg, '!!window._sb'); time.sleep(3); pg.evaluate('_sb.start && _sb.start()')
    if mode == 'rush': wait(pg, '!!window._rush'); time.sleep(2); pg.evaluate('_rush.start()')
    wait(pg, f"(() => {{ const s = {GET}; return !!(s && s.cineCtx && s.cineCtx() && window.Cine); }})()")
    time.sleep(5)
    pg.evaluate("document.querySelectorAll('.buddy, .modal-drop, .ach-pop').forEach(b => b.remove())")
    rep = {'mode': mode}
    rep['ready'] = pg.evaluate("Cine.list().filter(c => c.ready).map(c => c.id)")
    pg.evaluate(f"{API}.select(100)")
    time.sleep(1.5)
    pg.screenshot(path=f'{out}/{mode}_0_cards.png')
    rep['cards'] = pg.evaluate("[...document.querySelectorAll('.spx-card, [class*=spx] [data-id]')].map(e => e.dataset.id || e.textContent.trim().slice(0, 40))")
    # the software renderer here runs a frame every few seconds, so the cutscene's clock is held and stepped
    pg.evaluate("Cine.manual = true")
    pg.evaluate(f"(() => {{ const s = {API}.spx(); if (s && s.type) s.type('{WORD}'); }})()")
    t0 = time.time(); seen = False; k = 0
    while time.time() - t0 < 400:
        act = pg.evaluate("Cine.active()")
        if act: seen = True
        if seen and not act: break
        if act:
            pg.evaluate("Cine.step(1)"); k += 1
            pg.evaluate('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))')
            if k in (2, 7, 12, 17, 21): pg.screenshot(path=f'{out}/{mode}_{k:02d}s_cine.png')
        else: time.sleep(0.25)
    pg.evaluate("Cine.manual = false")
    rep['played'] = seen; rep['cineSecs'] = k
    time.sleep(8)
    pg.screenshot(path=f'{out}/{mode}_99_after.png')
    rep['after'] = pg.evaluate(f"(() => {{ try {{ return {{ paused: {API}.paused ? {API}.paused() : null, cine: Cine.active() }}; }} catch (e) {{ return String(e); }} }})()")
    rep['errors'] = errs[:12]
    print(json.dumps(rep, indent=1))
    b.close()
