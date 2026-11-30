"""Boss Rush frame cost, before and after (1 Dec 2026): the same fight moment on two servers, alternating, best of a few.

python3 tools/rush/moves_bench.py <port A> <port B> [--bosses 1,2,5,8,12] [--reps 3]

Per boss and server: the fight starts, words are typed for 3 s (so the bot is mid-string), then the scene's own
bench (_rush.sceneCtl().bench: whole frames with the GPU finished) and the draw calls. Prints ms and calls per boss.
"""
import argparse, json, time
from playwright.sync_api import sync_playwright

p = argparse.ArgumentParser(); p.add_argument('a', type=int); p.add_argument('b', type=int)
p.add_argument('--bosses', default='1,2,5,8,12'); p.add_argument('--reps', type=int, default=3)
o = p.parse_args()
res = {}
with sync_playwright() as pw:
    br = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    for n in [int(x) for x in o.bosses.split(',')]:
        for port in (o.a, o.b) * o.reps:
            ctx = br.new_context(viewport={'width': 1280, 'height': 720})
            ctx.add_init_script("for (const k of ['wpm-skip-intro','wpm-fell-in','wpm-boss-trained','buddy-met']) localStorage.setItem(k,'1'); window.__rushFull = true;")
            pg = ctx.new_page(); J = pg.evaluate
            pg.goto(f'http://127.0.0.1:{port}/index.html#/play/rush')
            while not J('!!window._rush && !!window.RushBoard'): time.sleep(0.2)
            J('_rush.start()'); time.sleep(0.5); J(f'_rush.jump({n})')
            t0 = time.time()
            while J("(_rush.state() || {}).phase") != 'fight' and time.time() - t0 < 30: time.sleep(0.2)
            for i in range(6): J('_rush.heal(); _rush.type(_rush.top())'); time.sleep(0.4)
            ms = J('_rush.sceneCtl().bench(6)'); calls = J('_rush.scene().calls')
            r = res.setdefault(n, {}).setdefault(port, [])
            r.append((ms, calls))
            ctx.close()
    br.close()
for n, d in res.items():
    print(n, {port: (min(x[0] for x in v), max(x[1] for x in v)) for port, v in d.items()})
print(json.dumps(res))
