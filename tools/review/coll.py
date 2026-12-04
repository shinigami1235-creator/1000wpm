import time
from playwright.sync_api import sync_playwright
INIT = "try { for (const k of ['wpm-skip-intro','wpm-fell-in','buddy-met']) localStorage.setItem(k,'1'); } catch (e) {}"
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    for w, h, n in [(1366, 768, 'lap')]:
        ctx = b.new_context(viewport={'width': w, 'height': h}, bypass_csp=True); ctx.add_init_script(INIT)
        page = ctx.new_page(); page.on('pageerror', lambda e: print('ERR', e)); page.on('console', lambda m: print('CON', m.text) if m.type == 'error' else None)
        page.goto('http://127.0.0.1:8812/index.html#/collection'); time.sleep(14)
        page.screenshot(path=f'/tmp/card/coll_{n}.png')
        print(n, page.evaluate("[document.documentElement.scrollHeight, innerHeight, document.querySelectorAll('.coll-slot canvas').length]"))
        ctx.close()
    b.close()
