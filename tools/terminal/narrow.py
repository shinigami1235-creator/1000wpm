"""Terminal World Boss on narrow screens, no typing (so no specials selector): python3 narrow.py OUTDIR [PORT]"""
import sys, time, os
from playwright.sync_api import sync_playwright
OUT = sys.argv[1]; PORT = sys.argv[2] if len(sys.argv) > 2 else '8798'; os.makedirs(OUT, exist_ok=True)
INIT = """for (const k of ['wpm-skip-intro','wpm-fell-in','wpm-boss-trained','buddy-met']) localStorage.setItem(k,'1');
localStorage.setItem('wpm-typing', JSON.stringify({display: 'terminal'})); localStorage.setItem('wpm-boss-tips', JSON.stringify(['start','combo','orb']));"""
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome')
    for w, h in [(800, 900), (390, 844)]:
        ctx = b.new_context(viewport={'width': w, 'height': h}); ctx.add_init_script(INIT); pg = ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto(f'http://localhost:{PORT}/index.html#/boss'); pg.wait_for_selector('[data-k="join"]'); time.sleep(1)
        pg.keyboard.press('Enter'); pg.wait_for_selector('.wbt-top'); time.sleep(4)
        for i in range(5): pg.evaluate("_wb.type(_wb.stack() + ' ')"); time.sleep(0.5)
        time.sleep(2)
        pg.screenshot(path=os.path.join(OUT, f'narrow_{w}.png'), full_page=True); print('saved', w, errs[:3], flush=True)
        ctx.close()
    b.close()
