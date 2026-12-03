"""Terminal mode stills for review: the World Boss at four moments, at one viewport.
python3 tools/terminal/stills.py OUTDIR W H [PORT]
  1_start      the fight just started (countdown over, a few words typed)
  2_attack     mid-fight: log lines and a telegraphed attack in the alert row
  3_select     a combo tier reached: the specials selector open
  4_result     the boss down and the result
Run it under the render lock: flock /home/claude/wt/render.lock python3 tools/terminal/stills.py ..."""
import sys, time, os
from playwright.sync_api import sync_playwright
OUT = sys.argv[1]; W = int(sys.argv[2]); H = int(sys.argv[3]); PORT = sys.argv[4] if len(sys.argv) > 4 else '8797'
os.makedirs(OUT, exist_ok=True)
INIT = """for (const k of ['wpm-skip-intro','wpm-fell-in','wpm-boss-trained','buddy-met']) localStorage.setItem(k,'1');
localStorage.setItem('wpm-typing', JSON.stringify({display: 'terminal'}));
localStorage.setItem('wpm-boss-tips', JSON.stringify(['start','combo','orb']));"""
# types the next word of the line every ms, the way a player at about 130 wpm would
TYPER = """ms => { clearInterval(window.__ty); window.__ty = setInterval(() => { const w = window._wb && _wb.stack(); if (w && !(_wb.spx() && _wb.spx().isOpen && _wb.spx().isOpen())) _wb.type(w + ' '); }, ms); }"""
def shot(pg, name):
    pg.evaluate("document.querySelectorAll('.buddy, .modal-drop, .ach-pop, .toast, .t-level').forEach(b => b.remove())")
    pg.screenshot(path=os.path.join(OUT, name + '.png'))
    print('saved', name, flush=True)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
    ctx = b.new_context(viewport={'width': W, 'height': H})
    ctx.add_init_script(INIT)
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append('console: ' + m.text) if m.type == 'error' else None)
    pg.goto(f'http://localhost:{PORT}/index.html#/boss')
    pg.wait_for_selector('[data-k="join"]', timeout=30000); time.sleep(1.0)
    pg.keyboard.press('Enter')
    pg.wait_for_selector('.wbt-top', timeout=20000)
    time.sleep(3.4)
    pg.evaluate(TYPER, 420)
    time.sleep(3.5)
    shot(pg, '1_start')
    # mid-fight: into phase 2; the typer stops just before an attack opens, so its words wait in the line
    pg.evaluate("_wb.setFrac(0.684)"); time.sleep(1.0)
    t0 = time.time(); got = False; stopped = False
    while time.time() - t0 < 60:
        nx = pg.evaluate("_wb.next()")
        if not stopped and nx is not None and 0 < nx < 2600: pg.evaluate("clearInterval(window.__ty)"); stopped = True
        m = pg.evaluate("_wb.mech().filter(x => x.kind === 'block' || x.kind === 'dodge').map(x => x.due)")
        if m and 1000 < m[0] < 3400: got = True; break
        if stopped and (nx is None or nx > 6000) and not m: pg.evaluate(TYPER, 420); stopped = False
        time.sleep(0.12)
    pg.evaluate("clearInterval(window.__ty)")
    shot(pg, '2_attack')
    if not got: print('no attack caught in 60 s', flush=True)
    # a tier: combo 24, then one clean word reaches Surge and opens the selector
    pg.evaluate(TYPER, 420); time.sleep(3.0); pg.evaluate("clearInterval(window.__ty)"); time.sleep(0.5)
    pg.evaluate("_wb.setCombo(24)"); time.sleep(0.3)
    pg.evaluate("_wb.type(_wb.stack() + ' ')")
    time.sleep(1.1)
    shot(pg, '3_select')
    # pick one: its effect plays in the portrait after the 3-2-1
    pg.evaluate("(() => { const s = _wb.spx(); const n = document.querySelector('.spx-card .spx-name'); if (s && n) s.type(n.dataset.name); })()")
    time.sleep(3.0)
    shot(pg, '3b_cast')
    # the end: the boss at 0.05%, then words until it falls; the result opens 5 s later
    pg.evaluate("_wb.setFrac(0.0004)"); time.sleep(0.5)
    pg.evaluate(TYPER, 300)
    pg.wait_for_function("() => _wb.state() && _wb.state().defeatedAt", timeout=30000)
    pg.evaluate("clearInterval(window.__ty)")
    time.sleep(6.5)
    shot(pg, '4_result')
    print('errors:', errs[:8], flush=True)
    b.close()
