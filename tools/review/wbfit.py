import time, json, sys
from playwright.sync_api import sync_playwright
INIT = "try { for (const k of ['wpm-skip-intro','wpm-fell-in','wpm-boss-trained','buddy-met']) localStorage.setItem(k,'1'); } catch (e) {}"
sizes = [(1920,1080),(1366,768),(2560,1440)] if len(sys.argv) < 2 else [tuple(map(int, s.split('x'))) for s in sys.argv[1:]]
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    for W, H in sizes:
        ctx = b.new_context(viewport={'width': W, 'height': H}, bypass_csp=True); ctx.add_init_script(INIT)
        page = ctx.new_page(); page.on('pageerror', lambda e: print('ERR', e))
        page.goto('http://127.0.0.1:8812/index.html#/boss'); time.sleep(10)
        page.keyboard.press('Enter'); time.sleep(5)
        print(W, H, page.evaluate("""(() => { const r = s => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; };
          const wb = document.querySelector('.page-boss .wb'); const kids = wb ? [...wb.children].filter(c => c.offsetParent).map(c => (c.className.split(' ')[0]) + ':' + Math.round(c.getBoundingClientRect().top) + '+' + Math.round(c.getBoundingClientRect().height)) : [];
          return JSON.stringify({ docH: document.documentElement.scrollHeight, page: r('.page-boss'), wb: r('.page-boss .wb'), stage: r('.page-boss .boss-stage'), guide: r('.wb-guide:not([hidden])'), foot: r('footer'), kids }); })()"""))
        page.screenshot(path=f'/tmp/oc/wbfit_{W}.png')
        ctx.close()
    b.close()
