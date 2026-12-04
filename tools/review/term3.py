import time, json
from playwright.sync_api import sync_playwright
INIT = "try { for (const k of ['wpm-skip-intro','wpm-fell-in','wpm-boss-trained','buddy-met']) localStorage.setItem(k,'1'); } catch (e) {}"
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    ctx = b.new_context(viewport={'width': 1920, 'height': 1080}, bypass_csp=True); ctx.add_init_script(INIT)
    page = ctx.new_page(); page.on('pageerror', lambda e: print('ERR', e))
    page.goto('http://127.0.0.1:8812/index.html#/boss'); time.sleep(3)
    page.evaluate("TypeOpts.set('display', 'terminal')"); page.reload(); time.sleep(9)
    page.keyboard.press('Enter'); time.sleep(3); page.keyboard.type('the of and to in is you that it he was for on are as with his they at be this have from or one had by ', delay=40); time.sleep(2)
    page.screenshot(path='/tmp/oc/t_wb.png')
    page2 = ctx.new_page(); page2.on('pageerror', lambda e: print('ERR2', e))
    page2.goto('http://127.0.0.1:8812/index.html#/outbreaks'); page2.wait_for_function('window._ob', timeout=60000)
    page2.evaluate('_ob.clear(); _ob.wpm(90)'); gid = page2.evaluate("_ob.spawn('leviathan', null, 3, 1)")
    page2.evaluate(f"location.hash = '#/outbreak/' + encodeURIComponent({json.dumps(gid)})"); time.sleep(6)
    page2.evaluate('_ob.begin()'); time.sleep(5); page2.evaluate('_ob.bot(80)'); time.sleep(9)
    page2.screenshot(path='/tmp/oc/t_sb.png')
    b.close()
