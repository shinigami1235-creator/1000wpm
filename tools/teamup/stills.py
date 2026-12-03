"""Team-up checks in headless Chrome (js/app/combat/teamup.js): a medium Outbreak with simulated operators, a call
forced on the card, then a team-up's cutscene stepped on its held clock with stills at chosen moments.

python3 tools/teamup/stills.py <boss> <out_dir> --ids crossfire,handoff --keys 0.6,2,3.4,4.6,5.8,7 [--port 8812] [--card]
Writes <id>_<t>.png per key (and card.png with --card), prints page errors. Run under the render lock.
"""
import argparse, json, os, time
from playwright.sync_api import sync_playwright

p = argparse.ArgumentParser()
p.add_argument('boss'); p.add_argument('out')
p.add_argument('--ids', default='crossfire'); p.add_argument('--keys', default='1,3,4.5,6')
p.add_argument('--ops', type=int, default=4); p.add_argument('--port', type=int, default=8812)
p.add_argument('--size', default='1600x900'); p.add_argument('--card', action='store_true')
a = p.parse_args()
W, H = map(int, a.size.split('x'))
os.makedirs(a.out, exist_ok=True)
base = f'http://127.0.0.1:{a.port}/index.html'
INIT = ("try { for (const k of ['wpm-skip-intro','wpm-fell-in','wpm-boss-trained','buddy-met']) localStorage.setItem(k,'1'); } catch (e) {}"
        " window.__sbFull = true; { let s = 7; Math.random = () => ((s = Math.imul(s ^ (s >>> 15), 2654435761) >>> 0) / 4294967296); }")
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    ctx = b.new_context(viewport={'width': W, 'height': H}, bypass_csp=True)
    ctx.add_init_script(INIT)
    page = ctx.new_page(); errs = []
    page.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
    page.on('console', lambda m: errs.append('console: ' + m.text) if m.type == 'error' else None)
    page.goto(base + '#/outbreaks')
    page.wait_for_function('window._ob', timeout=60000)
    page.evaluate('_ob.clear(); _ob.wpm(90)')
    gid = page.evaluate(f"_ob.spawn('{a.boss}', null, {a.ops - 1}, 1)")
    page.evaluate(f"location.hash = '#/outbreak/' + encodeURIComponent({json.dumps(gid)})")
    page.wait_for_function('window._ob && _ob.state() && window.__sbLast', timeout=90000)
    page.evaluate("document.querySelectorAll('.buddy').forEach(b => b.remove())")
    time.sleep(3)
    page.evaluate('_ob.begin()'); time.sleep(4.5)
    page.evaluate('_ob.bot(90)')
    t0 = time.time()
    while time.time() - t0 < 40:
        n = page.evaluate('(_ob.arena().scene.mates() || []).length')
        if n >= 2: break
        time.sleep(0.5)
    print('mates', page.evaluate('_ob.arena().scene.mates()'))
    if a.card:
        page.evaluate("_ob.team().force(null)")
        time.sleep(2.2)
        page.screenshot(path=os.path.join(a.out, 'card.png'))
        print('team', page.evaluate('_ob.team().state()'))
        page.evaluate("_ob.team().dispose()")
    page.evaluate('_ob.bot(0); _ob.hold(true)')
    time.sleep(1)
    keys = [float(x) for x in a.keys.split(',') if x]
    for tid in a.ids.split(','):
        page.evaluate(f"""(() => {{ const sc = _ob.arena().scene, m = sc.mates()[0]; Cine.manual = true; window.__cd = false;
            Cine.play('team:{tid}', Object.assign({{}}, sc.teamCtx(m && m.name), {{ mode: 'superboss' }})).then(() => window.__cd = true); }})()""")
        t = 0
        for kt in keys:
            page.evaluate(f'Cine.step({kt - t})'); t = kt
            for _ in range(200):
                s = page.evaluate('Cine.state()')
                if s and abs(s['t'] - kt) < 0.02: break
                time.sleep(0.05)
            page.evaluate('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))')
            page.screenshot(path=os.path.join(a.out, f'{tid}_{kt:04.1f}.png'))
        page.evaluate('Cine.step(30)'); time.sleep(1.5)
        page.evaluate('Cine.manual = false')
    print('errors', len(errs)); [print(' ', e[:300]) for e in errs[:12]]
    b.close()
