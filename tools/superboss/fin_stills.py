"""Stills of a Superboss finisher for review (30 Nov 2026): plays a fight to the finish phrase on the streamer view in
headless Chrome, types the phrase, then steps the paused scene to given times in the finisher and saves a frame at each.

python3 tools/superboss/fin_stills.py <boss> <out_dir> [--port 8793] [--size 1280x720] [--at 0.6,1.5,...] [--names a,b,...]
    [--phrase-shot name]   also save the finish phrase on screen (after the stagger), before the phrase is typed
    [--stagger-shot name]  also save a frame half a second into the stagger
    [--fps 20]             the step rate (the scene caps a step at 50 ms)
    [--support slowmo,shield,overclock]   viewers' items bought during the finish phrase, so their effects are live when
                           the finisher starts (they must stay out of it)
    [--full-flash]         Reduce flashing off (the site's setting, on unless turned off), to check the full versions
Prints the shot and where Art's bot is on screen for each frame.
"""
import argparse, os, time
from playwright.sync_api import sync_playwright
p = argparse.ArgumentParser(); p.add_argument('boss'); p.add_argument('out')
p.add_argument('--port', type=int, default=8793); p.add_argument('--size', default='1280x720')
p.add_argument('--at', default=''); p.add_argument('--names', default=''); p.add_argument('--phrase-shot', default='')
p.add_argument('--fps', type=int, default=20); p.add_argument('--dial', default='typemaster')
p.add_argument('--support', default=''); p.add_argument('--stagger-shot', default=''); p.add_argument('--full-flash', action='store_true')
a = p.parse_args()
W, H = map(int, a.size.split('x'))
os.makedirs(a.out, exist_ok=True)
ats = [float(x) for x in a.at.split(',') if x]
names = a.names.split(',') if a.names else [f'f{i:02d}' for i in range(len(ats))]
INIT = "try { localStorage.setItem('wpm-skip-intro','1'); localStorage.setItem('wpm-fell-in','1'); localStorage.setItem('wpm-boss-trained','1'); localStorage.setItem('buddy-met','1'); } catch (e) {} window.__sbFull = true; window.__sbFinCap = 1e9;"
STEP_TO = """([T, fps]) => { const S = _sb.arena().scene; let g = 0; const ft = () => (S.finisher() ? S.finisher().t : 0);
  while (ft() < T - 1e-3 && g++ < 2000) S.step(Math.min(1 / fps, Math.max(0.004, (T - ft()) * 1.02)), fps); return ft(); }"""
WHERE = """(() => { const S = _sb.arena().scene, c = S.cameraAt(), b = S.bots(); const v = b && b.aim ? null : null; return JSON.stringify({ shot: c.shot, p: c.p.map(x => +x.toFixed(1)), fov: +c.fov.toFixed(1) }); })()"""
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'])
    ctx = b.new_context(viewport={'width': W, 'height': H}); ctx.add_init_script(INIT)
    ctx.add_init_script("localStorage.setItem('wpm-breach-settings', JSON.stringify({ reduceFlash: %s }))" % ('false' if a.full_flash else 'true'))
    page = ctx.new_page(); errs = []
    page.set_default_timeout(600000)
    page.on('pageerror', lambda e: errs.append(str(e)))
    page.goto(f'http://127.0.0.1:{a.port}/index.html#/superboss/stream/{a.boss}/{a.dial}')
    page.wait_for_function('window._sb', timeout=60000)
    page.evaluate("document.querySelectorAll('.buddy').forEach(b => b.remove()); _sb.streamer(true)")
    # a WebGL context loss blanks the canvas (swiftshader under memory pressure): count them, so a black still is explained
    page.evaluate("document.querySelectorAll('canvas').forEach(c => { c.addEventListener('webglcontextlost', () => { window.__glLost = (window.__glLost || 0) + 1; }); c.addEventListener('webglcontextrestored', () => { window.__glBack = (window.__glBack || 0) + 1; }); })")
    time.sleep(2)
    page.evaluate('_sb.start()'); time.sleep(4.5)
    page.evaluate('_sb.bot(150)'); time.sleep(3); page.evaluate('_sb.bot(0)')
    page.evaluate('_sb.finish(120000)')
    if a.stagger_shot:
        # the stagger's own shot: half a second in (on the scene clock), the bot must be in it
        while page.evaluate('_sb.state().status') not in ('stagger', 'finish'): time.sleep(0.1)
        page.evaluate('_sb.pause(true)'); page.evaluate('_sb.arena().scene.step(0.5, 20)')
        page.screenshot(path=os.path.join(a.out, a.stagger_shot + '.png')); print(a.stagger_shot, page.evaluate(WHERE))
        page.evaluate('_sb.pause(false)')
    while page.evaluate('_sb.state().status') != 'finish': time.sleep(0.3)
    time.sleep(1.5)
    if a.phrase_shot:
        page.evaluate('_sb.pause(true)'); page.evaluate('_sb.arena().scene.step(0.4, 10)')
        page.screenshot(path=os.path.join(a.out, a.phrase_shot + '.png')); print(a.phrase_shot, page.evaluate(WHERE))
        page.evaluate('_sb.pause(false)')
    for i, it in enumerate([x for x in a.support.split(',') if x]):
        print('support', it, page.evaluate(f"JSON.stringify(_sb.support('{it}', 'viewer_{i}'))")); time.sleep(0.6)
    if a.support: time.sleep(2.5)
    page.evaluate('_sb.pause(true)')
    page.evaluate('_sb.type(_sb.state().finish.phrase)')
    for T, n in zip(ats, names):
        got = page.evaluate(STEP_TO, [T, a.fps])
        page.screenshot(path=os.path.join(a.out, n + '.png'))
        print(n, round(got, 2), page.evaluate(WHERE), flush=True)
    print('errors', errs[:5], 'gl context lost', page.evaluate('window.__glLost || 0'), 'restored', page.evaluate('window.__glBack || 0'))
    b.close()
