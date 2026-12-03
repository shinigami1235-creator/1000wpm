"""Terminal mode checks on the World Boss: python3 tools/terminal/wb_checks.py OUTDIR [PORT]
  training   the training raid in Terminal
  faceoff    the beam face-off on the alert row
  lockout    the battery lockout screen
  narrow     800x900, the layout under 900 px
  switch     F2 mid-fight: Terminal to Combat and back, with the fight's numbers before and after
Run it under the render lock."""
import sys, time, os, json
from playwright.sync_api import sync_playwright
OUT = sys.argv[1]; PORT = sys.argv[2] if len(sys.argv) > 2 else '8798'
os.makedirs(OUT, exist_ok=True)
INIT = """for (const k of ['wpm-skip-intro','wpm-fell-in','wpm-boss-trained','buddy-met']) localStorage.setItem(k,'1');
localStorage.setItem('wpm-typing', JSON.stringify({display: 'terminal'}));
localStorage.setItem('wpm-boss-tips', JSON.stringify(['start','combo','orb']));"""
# types the next word every ms; an open specials selector gets its first card picked
TYPER = """ms => { clearInterval(window.__ty); window.__ty = setInterval(() => { const s = _wb.spx(); if (s && s.isOpen && s.isOpen()) { const n = document.querySelector('.spx-card .spx-name'); if (n) s.type(n.dataset.name); return; } const w = window._wb && _wb.stack(); if (w) _wb.type(w + ' '); }, ms); }"""
def shot(pg, name):
    pg.evaluate("document.querySelectorAll('.buddy, .modal-drop, .ach-pop, .toast').forEach(b => b.remove())")
    pg.screenshot(path=os.path.join(OUT, name + '.png')); print('saved', name, flush=True)
def page(b, w, h, route='#/boss'):
    ctx = b.new_context(viewport={'width': w, 'height': h}); ctx.add_init_script(INIT)
    pg = ctx.new_page(); pg._errs = []
    pg.on('pageerror', lambda e: pg._errs.append(str(e)))
    pg.goto(f'http://localhost:{PORT}/index.html{route}')
    pg.wait_for_selector('[data-k="join"]', timeout=30000); time.sleep(1)
    pg.keyboard.press('Enter'); pg.wait_for_selector('.wbt-top', timeout=20000); time.sleep(3.4)
    return ctx, pg
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    # training
    ctx, pg = page(b, 1280, 720, '#/boss/training'); pg.evaluate(TYPER, 450); time.sleep(6); shot(pg, 'training'); print('training errors', pg._errs[:4]); ctx.close()
    # face-off and lockout
    ctx, pg = page(b, 1280, 720); pg.evaluate(TYPER, 450); time.sleep(2)
    pg.evaluate("_wb.faceoff(0)"); time.sleep(5.5); shot(pg, 'faceoff')
    time.sleep(6)
    pg.evaluate("clearInterval(window.__ty); _wb.bat && _wb.bat.eject('battery')"); time.sleep(4); shot(pg, 'lockout'); print('lockout errors', pg._errs[:4]); ctx.close()
    # narrow
    ctx, pg = page(b, 800, 900); pg.evaluate(TYPER, 450); time.sleep(5); shot(pg, 'narrow_800'); ctx.close()
    # F2 both ways
    ctx, pg = page(b, 1280, 720); pg.evaluate(TYPER, 450); time.sleep(4)
    num = "() => ({ hp: Math.round(_wb.state().hp), words: _wb.sess().words, dmg: Math.round(_wb.sess().dmg), combo: _wb.me().combo, term: !!document.querySelector('.wbt-top'), canvas: !!document.querySelector('.boss-stage > canvas'), three: !!window.BossScene })"
    a = pg.evaluate(num); pg.keyboard.press('F2'); time.sleep(9); bb = pg.evaluate(num); shot(pg, 'switch_to_combat')
    pg.keyboard.press('F2'); time.sleep(3); c = pg.evaluate(num); shot(pg, 'switch_back')
    print('switch', json.dumps({'before': a, 'combat': bb, 'back': c}), 'errors', pg._errs[:4], flush=True)
    ctx.close(); b.close()
