"""Combat mode still works after the lazy.js split: World Boss in 3D, and the Boss Rush group loads.
python3 combat_check.py out.png [port]"""
import sys, time
from playwright.sync_api import sync_playwright
out = sys.argv[1]; PORT = sys.argv[2] if len(sys.argv) > 2 else '8798'
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
    ctx = b.new_context(viewport={'width': 1280, 'height': 720})
    ctx.add_init_script("for (const k of ['wpm-skip-intro','wpm-fell-in','wpm-boss-trained','buddy-met']) localStorage.setItem(k,'1');")
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(f'http://localhost:{PORT}/index.html#/boss')
    pg.wait_for_selector('[data-k="join"]', timeout=30000); time.sleep(1)
    pg.keyboard.press('Enter'); time.sleep(9)
    pg.screenshot(path=out)
    print('combat:', pg.evaluate("({ bossScene: !!window.BossScene, term: !!window.TermScene, wbt: !!document.querySelector('.wbt'), canvas: !!document.querySelector('.boss-stage > canvas'), three: performance.getEntriesByType('resource').some(r => r.name.includes('three.module')) })"))
    pg.evaluate("location.hash = '#/home'"); time.sleep(1)
    print('rush group:', pg.evaluate("Lazy.need('rush').then(() => ({ rush: !!window.RushPage, boss: !!window.BossScene, rules: !!window.WorldBossRules })).catch(e => String(e))"))
    print('errors:', errs[:6])
    b.close()
