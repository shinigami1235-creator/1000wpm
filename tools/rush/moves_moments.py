"""Boss Rush moves review (1 Dec 2026): the same six moments of every boss fight, for the critique loop's rounds.

python3 tools/rush/moves_moments.py <out dir> [--port 8802] [--bosses 1,2,...,12] [--slow 0.25] [--size 1280x720] [--bench]

Per boss: a 3-word string (a_string), a wind-up 0.6 s before it lands (b_wind), the block typed (c_block) and the
counter 0.45 s later (d_counter), a wind-up left to land (e_hit), and the boss's own movement (f_sig, needs RushBrawl).
The director is seeded as a 95 wpm player so wind-ups have a real length. --bench adds the frame cost per boss.
Writes <boss>_<moment>.png, log.json (brawl state per shot, frame cost) and errors.txt. Needs Playwright and Chrome.
"""
import argparse, json, os, time
from playwright.sync_api import sync_playwright

p = argparse.ArgumentParser()
p.add_argument('out'); p.add_argument('--port', type=int, default=8802)
p.add_argument('--bosses', default='1,2,3,4,5,6,7,8,9,10,11,12'); p.add_argument('--slow', type=float, default=0.25)
p.add_argument('--size', default='1280x720'); p.add_argument('--bench', action='store_true')
a = p.parse_args()
S = a.slow
W, H = map(int, a.size.split('x'))
os.makedirs(a.out, exist_ok=True)
CLOCK = """(() => { const S = %s, p0 = performance.now(), d0 = Date.now(), pn = performance.now.bind(performance), dn = Date.now;
  performance.now = () => p0 + (pn() - p0) * S; Date.now = () => d0 + (dn() - d0) * S;
  const st = window.setTimeout, si = window.setInterval, raf = window.requestAnimationFrame;
  window.setTimeout = (f, ms, ...x) => st(f, (ms || 0) / S, ...x); window.setInterval = (f, ms, ...x) => si(f, (ms || 0) / S, ...x);
  window.requestAnimationFrame = cb => raf(() => cb(performance.now()));
  for (const k of ['wpm-skip-intro','wpm-fell-in','wpm-boss-trained','buddy-met']) localStorage.setItem(k, '1');
  window.__rushFull = true; })();""" % S
log = {}
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    ctx = b.new_context(viewport={'width': W, 'height': H})
    ctx.add_init_script(CLOCK)
    page = ctx.new_page(); errs = []
    page.on('pageerror', lambda e: errs.append(str(e)))
    page.on('console', lambda m: errs.append('console: ' + m.text) if m.type == 'error' else None)
    J = page.evaluate
    wait = lambda gs: time.sleep(gs / S)
    def until(expr, limit=30):
        t1 = time.time()
        while not J(expr) and time.time() - t1 < limit / S: time.sleep(0.05)
    page.goto(f'http://127.0.0.1:{a.port}/index.html#/play/rush')
    until('!!window._rush && !!window.RushBoard')
    J("document.querySelectorAll('.buddy').forEach(b => b.remove())")
    J("RushBoard.saveDirector({ v: 1, wpm: 95, acc: 97, react: 700, combo: 30, samples: 12, lift: 2.2, winStreak: 0, lossStreak: 0, stuck: {}, runs: 3, log: [] })")
    J('_rush.start()'); wait(1)
    for n in [int(x) for x in a.bosses.split(',')]:
        J(f'_rush.jump({n})')
        until("(_rush.state() || {}).phase === 'fight'", 40)
        J("_rush.heal(); document.querySelectorAll('.modal, .drop-modal, .ach-modal').forEach(m => m.remove())")
        boss = J('_rush.plan().boss')
        L = log[boss] = {}
        def shot(name):
            page.screenshot(path=os.path.join(a.out, f'{n:02d}{boss}_{name}.png'))
            L[name] = J('(_rush.sceneCtl().brawl && _rush.sceneCtl().brawl()) || null')
            J('_rush.heal()')
        if a.bench: L['bench'] = J('_rush.sceneCtl().bench(4)')
        wait(1.0)
        for i in range(3): J('_rush.type(_rush.top())'); wait(0.3)
        shot('a_string')
        wait(1.4)
        J('_rush.attack()')
        until('(_rush.state().action||{}).shown')
        until('(() => { const a = _rush.state().action; return !a || a.due - _rush.state().t < 600; })()')
        shot('b_wind')
        J("_rush.chips().filter(c => c.kind === 'block').forEach(x => _rush.type(x.word))")
        wait(0.15); shot('c_block')
        wait(0.45); shot('d_counter')
        until('!_rush.state().stunned', 8); wait(0.8)
        J('_rush.attack()')
        until('(_rush.state().action||{}).shown')
        until('(() => { const a = _rush.state().action; return !a || a.due - _rush.state().t < 0; })()')
        wait(0.15); shot('e_hit')
        wait(1.6)
        J('(() => { const i = _rush.sceneCtl().internals(); if (i.brawl) i.brawl.sig(); })()')
        wait(0.55); shot('f_sig')
        wait(1.0)
    b.close()
json.dump(log, open(os.path.join(a.out, 'log.json'), 'w'), indent=1)
open(os.path.join(a.out, 'errors.txt'), 'w').write('\n'.join(dict.fromkeys(errs)) or 'none')
print(json.dumps({b: v.get('bench') for b, v in log.items()}), len(errs), 'errors')
