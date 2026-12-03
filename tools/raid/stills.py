"""Stills of the raid helpers' moves in a Superboss outbreak, on a stepped scene (no frame rate in the way).

python3 tools/raid/stills.py <boss> <out_dir> --ops 5 --move brace --at 0.2,1.0,2.2,3.1 [--size 1280x720] [--warm 6]
  --move     swipe | swipe-hit | swipe-dodge | brace | volley | relay | launch | none
  --at       scene seconds after the move starts to take a still at
  --then     code to run in the page after the move starts (e.g. a fake block: "_ob.arena().scene.event('block', {attack: 'slam'})")
  --thenat   scene second to run --then at
  --warm     seconds of real fight before the stills (the bot types; helpers fly in)
Prints RaidHelp.info() at each still and the page errors.
"""
import argparse, json, os, time
from playwright.sync_api import sync_playwright

p = argparse.ArgumentParser()
p.add_argument('boss'); p.add_argument('out')
p.add_argument('--ops', type=int, default=5); p.add_argument('--size', default='1280x720')
p.add_argument('--port', type=int, default=8807); p.add_argument('--move', default='brace')
p.add_argument('--at', default='0.3,1.0,2.0'); p.add_argument('--warm', type=float, default=7)
p.add_argument('--then', default=''); p.add_argument('--thenat', type=float, default=0)
p.add_argument('--wpm', type=int, default=90); p.add_argument('--tag', default='')
p.add_argument('--bench', action='store_true', help='draw calls and triangles once settled, and at each still')
p.add_argument('--noraid', action='store_true', help='RaidHelp off: the helpers as before')
p.add_argument('--pre', default='', help='code to run before the move starts (scene paused)')
a = p.parse_args()
W, H = map(int, a.size.split('x'))
os.makedirs(a.out, exist_ok=True)
INIT = ("window.__noRaid = true; " if '--noraid' in __import__('sys').argv else '') + "try { for (const k of ['wpm-skip-intro','wpm-fell-in','wpm-boss-trained','buddy-met']) localStorage.setItem(k,'1'); } catch (e) {} window.__sbFull = true; window.__wbFull = true;"
ats = [float(x) for x in a.at.split(',') if x]
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    ctx = b.new_context(viewport={'width': W, 'height': H}, bypass_csp=True)
    ctx.add_init_script(INIT)
    page = ctx.new_page(); errs = []
    page.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
    page.on('console', lambda m: errs.append('console: ' + m.text) if m.type == 'error' else None)
    page.goto(f'http://127.0.0.1:{a.port}/index.html#/outbreaks')
    page.wait_for_function('window._ob', timeout=60000)
    page.evaluate(f'_ob.clear(); _ob.wpm({a.wpm})')
    gid = page.evaluate(f"_ob.spawn('{a.boss}', null, {a.ops - 1}, 1)")
    page.evaluate(f"location.hash = '#/outbreak/' + encodeURIComponent({json.dumps(gid)})")
    page.wait_for_function('window._ob && _ob.arena && _ob.arena()', timeout=90000)
    page.evaluate("document.querySelectorAll('.buddy').forEach(b => b.remove())")
    time.sleep(3)
    page.evaluate('_ob.begin()'); time.sleep(4.5)
    page.evaluate(f'_ob.bot({a.wpm})')
    time.sleep(a.warm)
    page.evaluate('_ob.bot(0); _ob.hold(true); _ob.arena().scene.pause(true)')
    sc = '_ob.arena().scene'
    # let anything in flight settle, then clear the helpers' own state
    page.evaluate(f'{sc}.step(1.2, 30); window.RaidHelp && RaidHelp.last && RaidHelp.last.clear()')
    # a fixed review camera that sees the whole arena from behind your side, so every bench draws the same view
    BENCH = "(() => { const sc = _ob.arena().scene; sc.cam([0, 8, 36], [0, 6, -4], 46); let best = null; for (let i = 0; i < 3; i++) { const r = sc.bench(2); if (!best || r.calls < best.calls) best = r; } sc.cam(null); return best; })()"
    if a.bench: print('settled', json.dumps(page.evaluate(BENCH)))
    if a.pre: page.evaluate(a.pre)
    if a.move != 'none':
        mv, x = a.move, '{}'
        if a.move == 'swipe-hit': mv, x = 'swipe', '{ dodge: false }'
        if a.move == 'swipe-dodge': mv, x = 'swipe', '{ dodge: true }'
        print('force', page.evaluate(f"RaidHelp.last.force('{mv}', {x})"))
    tnow, ran = 0.0, False
    for k, at in enumerate(ats):
        if a.then and not ran and at >= a.thenat:
            if a.thenat > tnow: page.evaluate(f'{sc}.step({a.thenat - tnow}, 30)'); tnow = a.thenat
            page.evaluate(a.then); ran = True
        if at > tnow: page.evaluate(f'{sc}.step({at - tnow}, 30)'); tnow = at
        page.evaluate(f'{sc}.step(0.034, 30)'); tnow += 0.034
        info = page.evaluate('window.RaidHelp && RaidHelp.last && !window.__noRaid ? RaidHelp.last.info() : {move: null, members: []}')
        if a.bench: print('  bench', json.dumps(page.evaluate(BENCH)))
        page.screenshot(path=os.path.join(a.out, f'{a.boss}_{a.move}{a.tag}_{k}_{at:.1f}.png'))
        print(at, json.dumps({'move': info['move'], 'art': info.get('art'), 'hud': info.get('hud'), 'members': [(m['key'][:8], m['st'], m.get('scr')) for m in info['members']]}))
    print('cam', json.dumps(page.evaluate('_ob.arena().scene.cameraAt().log.slice(-6)')))
    print('errors', len(errs)); [print(' ', e[:300]) for e in errs[:10]]
    b.close()
