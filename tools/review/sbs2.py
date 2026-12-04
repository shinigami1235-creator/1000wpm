import time
from playwright.sync_api import sync_playwright
INIT = "try { for (const k of ['wpm-skip-intro','wpm-fell-in','wpm-boss-trained','buddy-met']) localStorage.setItem(k,'1'); } catch (e) {}"
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    ctx = b.new_context(viewport={'width': 1920, 'height': 1080}, bypass_csp=True); ctx.add_init_script(INIT)
    page = ctx.new_page(); page.on('pageerror', lambda e: print('ERR', e))
    for term, n in [(False, '3d'), (True, 'term')]:
        page.goto('http://127.0.0.1:8812/index.html#/superboss'); time.sleep(2)
        page.evaluate(f"TypeOpts.set('display', '{'terminal' if term else '3d'}')")
        page.goto('http://127.0.0.1:8812/index.html#/superboss/stream/hydra/normal'); page.reload(); time.sleep(10)
        page.keyboard.press('Enter'); time.sleep(12)
        page.screenshot(path=f'/tmp/oc/sbs_{n}.png')
    b.close()
