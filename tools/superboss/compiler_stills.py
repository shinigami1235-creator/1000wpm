"""Stills of the Compiler for review (storyboards, before/after): poses the model with _sb.model().pose(...) on the
streamer view in headless Chrome, steps the paused scene and saves frames.

python3 tools/superboss/compiler_stills.py <plan.json> <out_dir> [--port 8819] [--size 1600x784]
plan.json: [{ "name": "a1", "js": "<page JS run before the step>", "step": 0.4, "fps": 12 }, ...]
The page JS can use M (the model), S (the scene), F (the fight), B (the bots' info) and sleep-free helpers.
"""
import argparse, json, os, time
from playwright.sync_api import sync_playwright
p = argparse.ArgumentParser(); p.add_argument('plan'); p.add_argument('out')
p.add_argument('--port', type=int, default=8819); p.add_argument('--size', default='1600x784'); p.add_argument('--boss', default='compiler')
p.add_argument('--wpm', type=int, default=150)
a = p.parse_args()
W, H = map(int, a.size.split('x'))
os.makedirs(a.out, exist_ok=True)
plan = json.load(open(a.plan))
INIT = "try { localStorage.setItem('wpm-skip-intro','1'); localStorage.setItem('wpm-fell-in','1'); localStorage.setItem('wpm-boss-trained','1'); localStorage.setItem('buddy-met','1'); } catch (e) {} window.__sbFull = true;"
PRE = "const M = _sb.model(), S = _sb.arena().scene, F = _sb.fight();"
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'])
    ctx = b.new_context(viewport={'width': W, 'height': H}); ctx.add_init_script(INIT)
    page = ctx.new_page(); errs = []
    page.set_default_timeout(240000)
    page.on('pageerror', lambda e: errs.append(str(e)))
    page.goto(f'http://127.0.0.1:{a.port}/index.html#/superboss/stream/{a.boss}/typemaster')
    page.wait_for_function('window._sb', timeout=60000)
    page.evaluate("document.querySelectorAll('.buddy').forEach(b => b.remove())")
    time.sleep(3)
    page.evaluate('_sb.start()'); time.sleep(4.5)
    if a.wpm: page.evaluate(f'_sb.bot({a.wpm})')
    # the scene runs slowly on the software renderer: step it past the boot shot into the game shot
    page.evaluate('_sb.pause(true)'); page.evaluate('_sb.arena().scene.step(4.5, 4)'); page.evaluate('_sb.pause(false)')
    for fr in plan:
        page.evaluate("() => { const F = _sb.fight(); if (F.state().art.hp < 80) F.debug.artHp(100); }")
        if fr.get('wait'): time.sleep(fr['wait'])
        page.evaluate('_sb.pause(true)')
        if fr.get('js'): page.evaluate('() => { ' + PRE + fr['js'] + ' }')
        if fr.get('step'): page.evaluate(f"_sb.arena().scene.step({fr['step']}, {fr.get('fps', 12)})")
        if fr.get('js2'):
            page.evaluate('() => { ' + PRE + fr['js2'] + ' }')
            page.evaluate(f"_sb.arena().scene.step({fr.get('step2', 0.1)}, {fr.get('fps', 12)})")
        page.screenshot(path=os.path.join(a.out, fr["name"] + ".png"))
        print("cam", page.evaluate("(() => { const c = _sb.arena().scene.cameraAt(); const f = _sb.arena().scene.finisher && _sb.arena().scene.finisher(); return JSON.stringify({ p: c.p.map(x => +x.toFixed(2)), fov: c.fov, shot: c.shot, fin: f && +f.t.toFixed(2), st: _sb.fight().status }); })()"))
        info = page.evaluate("JSON.stringify(_sb.scene().bots || null)")
        print(fr['name'], info[:200])
        if not fr.get('keep'): page.evaluate('_sb.pause(false)')
    print('errors', errs[:5])
    b.close()
