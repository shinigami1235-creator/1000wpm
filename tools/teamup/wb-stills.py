"""Team-up checks in the World Boss raid (js/app/boss.js): a call forced on the card, then a team-up's cutscene stepped
on its held clock with stills at chosen moments. The helper is one of your squad mates.

python3 tools/teamup/wb-stills.py <out_dir> --ids crossfire,rackdrop --keys 0.6,2,3.4,4.6,5.8,7 [--port 8812] [--card]
Writes <id>_<t>.png per key (and card.png with --card), prints page errors. Run under the render lock.
"""
import argparse, mimetypes, os, time
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
def serve(route):
    # the repo's own files, served to the page without a web server
    path = route.request.url.split('://', 1)[1].split('/', 1)[1].split('?')[0].split('#')[0] or 'index.html'
    f = os.path.join(ROOT, path)
    if not os.path.isfile(f): return route.fulfill(status=404, body='')
    route.fulfill(status=200, body=open(f, 'rb').read(), content_type=mimetypes.guess_type(f)[0] or 'application/octet-stream')

p = argparse.ArgumentParser()
p.add_argument('out')
p.add_argument('--ids', default='crossfire'); p.add_argument('--keys', default='1,3,4.5,6')
p.add_argument('--port', type=int, default=8812); p.add_argument('--size', default='1600x900')
p.add_argument('--card', action='store_true'); p.add_argument('--phase', type=int, default=0)
a = p.parse_args()
W, H = map(int, a.size.split('x'))
os.makedirs(a.out, exist_ok=True)
INIT = "try { for (const k of ['wpm-skip-intro','wpm-fell-in','wpm-boss-trained','buddy-met']) localStorage.setItem(k,'1'); } catch (e) {}"
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    ctx = b.new_context(viewport={'width': W, 'height': H}, bypass_csp=True)
    ctx.add_init_script(INIT)
    ctx.route(f'http://127.0.0.1:{a.port}/**', serve)
    page = ctx.new_page(); errs = []
    page.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
    page.on('console', lambda m: errs.append('console: ' + m.text) if m.type == 'error' else None)
    page.goto(f'http://127.0.0.1:{a.port}/index.html#/boss')
    page.wait_for_selector('.page-boss', timeout=60000); time.sleep(6)
    page.keyboard.press('Enter')
    page.wait_for_function('window._wb && _wb.sceneCtl() && _wb.state()', timeout=90000)
    time.sleep(12)
    page.evaluate("document.querySelectorAll('.buddy').forEach(b => b.remove())")
    page.evaluate('_wb.bat && _wb.bat.hold(true)')
    if a.phase:
        page.evaluate(f'_wb.jump({a.phase})'); time.sleep(3)
    t0 = time.time()
    while time.time() - t0 < 40:
        if page.evaluate('(_wb.sceneCtl().mates() || []).length') >= 1: break
        time.sleep(0.5)
    print('mates', page.evaluate('_wb.sceneCtl().mates()'), 'free', page.evaluate('_wb.teamFree()'))
    if a.card:
        print('forced', page.evaluate('_wb.team().force(null)'))
        time.sleep(2.2)
        page.screenshot(path=os.path.join(a.out, 'card.png'))
        print('team', page.evaluate('_wb.team().state()'))
        page.evaluate('_wb.team().dispose()')
    time.sleep(0.5)
    keys = [float(x) for x in a.keys.split(',') if x]
    for tid in a.ids.split(','):
        page.evaluate(f"""(() => {{ const sc = _wb.sceneCtl(), m = (sc.mates() || [])[0]; Cine.manual = true; window.__cd = false; _wb.teamHold(true);
            Cine.play('team:{tid}', Object.assign({{}}, sc.teamCtx(m && m.id), {{ mode: 'boss' }})).then(() => window.__cd = true); }})()""")
        t = 0
        for kt in keys:
            page.evaluate(f'Cine.step({kt - t})'); t = kt
            for _ in range(200):
                s = page.evaluate('Cine.state()')
                if s and abs(s['t'] - kt) < 0.02: break
                time.sleep(0.05)
            page.evaluate('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))')
            page.screenshot(path=os.path.join(a.out, f'{tid}_{kt:04.1f}.png'))
            if kt == keys[0]: print(tid, 'F', page.evaluate('Cine.state().F'))
        page.evaluate('Cine.step(30)'); time.sleep(1.5); page.evaluate('_wb.teamHold(false)')
        page.evaluate('Cine.manual = false')
    print('errors', len(errs)); [print(' ', e[:300]) for e in errs[:12]]
    b.close()
