import asyncio, sys, os
from playwright.async_api import async_playwright
ROOT = sys.argv[1] if len(sys.argv) > 1 else '/home/claude/1000wpm'
src = open('/home/claude/optest/lab_test.py').read().split('async def main')[0].replace("ROOT = '/home/claude/1000wpm'", f"ROOT = '{ROOT}'"); sa = sys.argv; sys.argv = ['x', '/tmp/st']; ns = {}; exec(src, ns); sys.argv = sa; serve = ns['serve']
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
        pg = await b.new_page(viewport={'width': 1200, 'height': 800}); logs = []
        pg.on('console', lambda m: logs.append(m.type + ': ' + m.text)); pg.on('pageerror', lambda e: logs.append('PAGEERROR: ' + str(e)))
        await pg.route('http://game.test/**', serve)
        await pg.goto('http://game.test/index.html')
        await pg.evaluate("() => { for (const k of ['wpm-skip-intro','wpm-fell-in','wpm-boss-trained']) localStorage.setItem(k, '1'); }")
        await pg.goto('http://game.test/index.html#/leaderboard'); await pg.reload(); await asyncio.sleep(4)
        await pg.evaluate("""async () => { await Lazy.need('operator');
          for (const [id, fr, top] of [['a', 'full', 60], ['b', 'bust', 430]]) {
            const d = document.createElement('div'); d.id = id; d.style.cssText = `position:fixed;left:40px;top:${top}px;width:700px;height:340px;z-index:9999;background:#0b1210;border:1px solid #333`; document.body.append(d);
            const m = Operator.defaults('male'); m.celebrate = 'cheer'; const f = Operator.defaults('female'); f.celebrate = 'proud'; f.hair.style = 'bun'; const c = Operator.defaults('catbyte');
            window['st_' + id] = await OpStage.mount(d, { frame: fr, ops: [{ preset: f, anim: 'celebrate', x: -0.8, rot: 0.25 }, { preset: m, anim: 'celebrate', x: 0 }, { preset: c, anim: 'celebrate', x: 0.8, rot: -0.25 }] });
          } }""")
        await asyncio.sleep(3)
        await pg.screenshot(path='/tmp/stage.png')
        for l in logs:
            if 'error' in l.lower(): print(l[:300])
        await b.close()
asyncio.run(main())
