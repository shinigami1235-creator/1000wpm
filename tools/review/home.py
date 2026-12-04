import time
from playwright.sync_api import sync_playwright
INIT = "try { for (const k of ['wpm-skip-intro','wpm-fell-in','buddy-met']) localStorage.setItem(k,'1'); } catch (e) {}"
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    for w, h, n in [(1280, 800, 'd'), (390, 844, 'm')]:
        ctx = b.new_context(viewport={'width': w, 'height': h}, bypass_csp=True); ctx.add_init_script(INIT)
        page = ctx.new_page(); page.on('pageerror', lambda e: print('ERR', e))
        page.goto('http://127.0.0.1:8812/index.html#/'); time.sleep(6)
        page.evaluate("document.querySelector('.home-welcome').scrollIntoView({block: 'center'})"); time.sleep(1)
        page.screenshot(path=f'/tmp/oc/home_{n}.png')
        ctx.close()
    b.close()
