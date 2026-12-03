"""Terminal mode loads no three.js: python3 term_check.py [port]"""
import sys, time
from playwright.sync_api import sync_playwright
PORT = sys.argv[1] if len(sys.argv) > 1 else '8798'
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome')
    ctx = b.new_context(viewport={'width': 1280, 'height': 720})
    ctx.add_init_script("for (const k of ['wpm-skip-intro','wpm-fell-in','wpm-boss-trained','buddy-met']) localStorage.setItem(k,'1'); localStorage.setItem('wpm-typing', JSON.stringify({display:'terminal'}));")
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(f'http://localhost:{PORT}/index.html#/boss')
    pg.wait_for_selector('[data-k="join"]', timeout=30000); time.sleep(1)
    pg.keyboard.press('Enter'); time.sleep(6)
    print('terminal:', pg.evaluate("({ bossScene: !!window.BossScene, term: !!window.TermScene, THREE: performance.getEntriesByType('resource').filter(r => /three|boss3d|GLTF/.test(r.name)).map(r => r.name.split('/').pop()) })"))
    print('errors:', errs[:6])
    b.close()
