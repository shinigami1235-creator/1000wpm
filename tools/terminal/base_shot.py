"""One still of the World Boss at a viewport: python3 base_shot.py out.png [w h] [display]"""
import sys, time
from playwright.sync_api import sync_playwright
out = sys.argv[1]; W = int(sys.argv[2]) if len(sys.argv) > 2 else 1280; H = int(sys.argv[3]) if len(sys.argv) > 3 else 720
disp = sys.argv[4] if len(sys.argv) > 4 else 'combat'
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
    ctx = b.new_context(viewport={'width': W, 'height': H})
    ctx.add_init_script("for (const k of ['wpm-skip-intro','wpm-fell-in','wpm-boss-trained','buddy-met']) localStorage.setItem(k,'1'); localStorage.setItem('wpm-typing', JSON.stringify({display: '%s'}));" % disp)
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('http://localhost:8797/index.html#/boss'); time.sleep(4)
    pg.keyboard.press('Enter'); time.sleep(8)
    pg.evaluate("document.querySelectorAll('.buddy, .modal-drop, .ach-pop').forEach(b => b.remove())")
    pg.screenshot(path=out)
    print(errs[:5])
    b.close()
