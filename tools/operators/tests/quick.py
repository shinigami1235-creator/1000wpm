import asyncio, sys, os
from playwright.async_api import async_playwright
src = open('/home/claude/optest/lab_test.py').read().split('async def main')[0]; ns = {}; exec(src, ns); serve = ns['serve']
out = sys.argv[1] + '/shot.png'; base = sys.argv[2] if len(sys.argv) > 2 else 'female'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
        pg = await b.new_page(viewport={'width': 1440, 'height': 900})
        await pg.route('http://game.test/**', serve)
        await pg.goto('http://game.test/index.html')
        await pg.evaluate("(b) => { for (const k of ['wpm-skip-intro','wpm-fell-in','wpm-boss-trained']) localStorage.setItem(k, '1'); localStorage.setItem('wpm-operator', JSON.stringify({ v: 1, base: b })); }", base)
        await pg.goto('http://game.test/index.html#/lab'); await pg.reload()
        for _ in range(120):
            await asyncio.sleep(1)
            if await pg.evaluate("() => !!(window._lab && _lab.op() && _lab.op().model)"): break
        await asyncio.sleep(1.5)
        await pg.evaluate("() => _lab.at('idle', 0.4)"); await asyncio.sleep(0.5)
        print(await pg.evaluate("""() => { const o = _lab.op(); const v = o.group.position.clone(); const r = {g: o.group.position.toArray(), s: o.group.scale.toArray()};
          for (const n of ['Hips','Head','LeftUpLeg','LeftLeg','LeftFoot','LeftToeBase'].filter(n => o.bones[n])) { o.bones[n].getWorldPosition(v); r[n] = [v.x, v.y, v.z].map(x => +x.toFixed(3)); } return r; }"""))
        await pg.screenshot(path=out)
        await b.close()
asyncio.run(main())
