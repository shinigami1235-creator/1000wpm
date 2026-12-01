"""Pictures of the three Superbosses from the lobby preview (the 3D view), for term_art: python3 sb_portraits.py OUTDIR [port]"""
import sys, time, os
from playwright.sync_api import sync_playwright
OUT = sys.argv[1]; PORT = sys.argv[2] if len(sys.argv) > 2 else '8798'
os.makedirs(OUT, exist_ok=True)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    ctx = b.new_context(viewport={'width': 1400, 'height': 1000})
    ctx.add_init_script("for (const k of ['wpm-skip-intro','wpm-fell-in','wpm-boss-trained','buddy-met']) localStorage.setItem(k,'1');")
    pg = ctx.new_page()
    pg.goto(f'http://localhost:{PORT}/index.html#/superboss')
    pg.wait_for_selector('[data-b="hydra"]', timeout=60000)
    for boss in ['hydra', 'compiler', 'leviathan']:
        pg.click(f'[data-b="{boss}"]'); time.sleep(9)
        pg.locator('.sb-preview').screenshot(path=os.path.join(OUT, boss + '.png'))
        print('saved', boss, flush=True)
    b.close()
