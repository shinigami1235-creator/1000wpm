"""Leviathan review captures for the critique loop (1 Dec 2026): the same frames every round.
python3 tools/superboss/lev_rounds.py fin <outdir> [--port 8792]      the finisher, stepped on the scene clock, a still at each beat
python3 tools/superboss/lev_rounds.py burrow <outdir> [--port 8792]   the burrow strike in a live fight on a slowed clock, blocked
python3 tools/superboss/lev_rounds.py swim <outdir> [--port 8792]     the swim with a sprint, stepped: the body's shape
Run under the render lock (flock /home/claude/wt/render.lock ...)."""
import argparse, json, os, time
from playwright.sync_api import sync_playwright
p = argparse.ArgumentParser(); p.add_argument('mode'); p.add_argument('out'); p.add_argument('--port', type=int, default=8792)
a = p.parse_args(); os.makedirs(a.out, exist_ok=True)
FIN = [('f01_rear', 0.9), ('f02_lunge', 1.62), ('f03_miss', 1.86), ('f04_swipe', 2.62), ('f05_kick', 3.22), ('f06_dazed', 3.9), ('f07_onhead', 4.75),
       ('f08_dash', 5.35), ('f09_windup', 5.95), ('f10_stab', 6.2), ('f11_run', 7.4), ('f12_flip', 8.55), ('f13_land', 9.45), ('f14_flick', 10.12),
       ('f15_chain', 11.4), ('f16_kill', 12.55)]
if os.environ.get('FIN'): FIN = [(x.split(':')[0], float(x.split(':')[1])) for x in os.environ['FIN'].split(',')]
SLOW = 0.05
CLOCK = """(() => { const S = %s, p0 = performance.now(), d0 = Date.now(), pn = performance.now.bind(performance), dn = Date.now;
  performance.now = () => p0 + (pn() - p0) * S; Date.now = () => d0 + (dn() - d0) * S;
  const st = window.setTimeout, si = window.setInterval, raf = window.requestAnimationFrame;
  window.setTimeout = (f, ms, ...x) => st(f, (ms || 0) / S, ...x); window.setInterval = (f, ms, ...x) => si(f, (ms || 0) / S, ...x);
  window.requestAnimationFrame = cb => raf(() => cb(performance.now()));
})();""" % SLOW
INIT = "try { localStorage.setItem('wpm-skip-intro','1'); localStorage.setItem('wpm-fell-in','1'); localStorage.setItem('wpm-boss-trained','1'); localStorage.setItem('buddy-met','1'); } catch (e) {} window.__sbFull = true;"
with sync_playwright() as pw:
    br = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    ctx = br.new_context(viewport={'width': 1280, 'height': 720}, bypass_csp=True)
    if a.mode == 'burrow': ctx.add_init_script(CLOCK)
    ctx.add_init_script(INIT)
    page = ctx.new_page(); errs = []; page.on('pageerror', lambda e: errs.append(str(e)))
    page.goto(f'http://127.0.0.1:{a.port}/index.html#/superboss/stream/leviathan/typemaster')
    page.wait_for_function('window._sb && _sb.model() && _sb.model().body', timeout=300000)
    page.add_style_tag(content='.buddy { display: none !important; }' + ('' if os.environ.get('CARD') else ' .sb-result { display: none !important; }'))
    J = page.evaluate
    J("_sb.streamer(true); _sb.start()")
    if a.mode == 'fin':
        time.sleep(5); J('_sb.bot(160)'); time.sleep(4); J('_sb.bot(0)')
        if os.environ.get('CARD'): J('window.__sbFinCap = 1e9')   # stepped capture runs slower than real time: the card waits for the finisher
        J('_sb.finish(60000)')
        if os.environ.get('STAG'):
            for k, w in enumerate([0.8, 3.5, 7]): time.sleep(w if k == 0 else w - [0.8, 3.5, 7][k - 1]); page.screenshot(path=f'{a.out}/s0{k + 1}_stagger.png'); print('stagger', k, J('_sb.arena().scene.cameraAt().shot'), flush=True)
        while J("_sb.state().status") != 'finish': time.sleep(0.2)
        time.sleep(0.5)
        ph = J("_sb.state().finish.phrase")
        page.keyboard.type(ph[:-1], delay=60); J("_sb.pause(true)"); page.keyboard.type(ph[-1]); time.sleep(0.2)
        for name, at in FIN:
            for _ in range(400):
                f = J("_sb.arena().scene.finisher()")
                if not f or f['t'] >= at: break
                J("_sb.arena().scene.step(Math.min(0.1, %f - _sb.arena().scene.finisher().t + 0.001), 15)" % at)
            page.screenshot(path=f'{a.out}/{name}.png'); print(name, round(J("_sb.arena().scene.finisher().t"), 2), flush=True)
        if os.environ.get('CARD'):
            # CARD=1: on past the finisher and the celebration until the summary card is up, then the camera's glide
            for _ in range(600):
                if J("!document.querySelector('.sb-result').hidden"): break
                J("_sb.arena().scene.step(0.1, 15)"); time.sleep(0.02)
            for _ in range(20): J("_sb.arena().scene.step(0.1, 15)")
            time.sleep(1.2); page.screenshot(path=f'{a.out}/z_card.png'); print('card', J("!document.querySelector('.sb-result').hidden"), flush=True)
    elif a.mode == 'swim':
        time.sleep(4); J("_sb.phase(2)"); time.sleep(3); J("_sb.hold(true); _sb.pause(true)")
        for k in range(6):
            J("_sb.arena().scene.step(1.4, 30)"); page.screenshot(path=f'{a.out}/s{k}.png'); print('s', k, flush=True)
    else:
        gt = lambda: J('performance.now()') / 1000
        g0 = gt()
        while gt() - g0 < 4.5: time.sleep(0.2)
        J("_sb.phase(2); window.__levSeq = ['burrow', 'burrow']")
        while not J("!!(_sb.model().info().bur)"): time.sleep(0.1)
        for at, name in [(0.75, 'b1_speedup'), (1.35, 'b2_dive'), (1.95, 'b3_buried'), (2.7, 'b4_tell')]:
            while True:
                b = J("_sb.model().info().bur")
                if not b or b['e'] >= at: break
                time.sleep(0.03)
            page.screenshot(path=f'{a.out}/{name}.png'); print(name, b, flush=True)
        J("_sb.bot(220)")
        for at, name in [(0.12, 'b5_burst'), (0.32, 'b6_jaws'), (0.62, 'b7_bite'), (1.3, 'b8_over'), (2.6, 'b9_pour')]:
            while True:
                b = J("_sb.model().info().bur")
                if not b or (b['done'] and b['s'] >= at): break
                time.sleep(0.03)
            page.screenshot(path=f'{a.out}/{name}.png'); c = J('_sb.arena().scene.cameraAt()'); print(name, b, 'cam', c['shot'], [round(x, 1) for x in c['p']], 'bot', J('_sb.arena().scene.bots().info().p'), flush=True)
            J("_sb.bot(0)")
    open(f'{a.out}/errors.txt', 'w').write('\n'.join(errs) or 'none'); print('errors', errs[:3])
    br.close()
