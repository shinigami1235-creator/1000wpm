import asyncio, sys, os, json
from playwright.async_api import async_playwright
src = open('/home/claude/optest/lab_test.py').read().split('async def main')[0]; ns = {}; sys_argv = sys.argv; sys.argv = ['x', '/tmp/pt']; exec(src, ns); sys.argv = sys_argv; serve = ns['serve']
poses = json.load(open(sys.argv[1])); out = sys.argv[2]; os.makedirs(out, exist_ok=True)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
        pg = await b.new_page(viewport={'width': 1200, 'height': 800})
        await pg.route('http://game.test/**', serve)
        await pg.goto('http://game.test/index.html')
        await pg.evaluate("() => { for (const k of ['wpm-skip-intro','wpm-fell-in','wpm-boss-trained']) localStorage.setItem(k, '1'); localStorage.setItem('wpm-operator', JSON.stringify({ v: 1, base: 'male' })); }")
        await pg.goto('http://game.test/index.html#/lab'); await pg.reload()
        for _ in range(120):
            await asyncio.sleep(1)
            if await pg.evaluate("() => !!(window._lab && _lab.op() && _lab.op().model)"): break
        stage = pg.locator('[data-stage]')
        for name, spec in poses.items():
            for v, a in [('f', 0.0), ('s', 1.5708), ('q', 0.7)]:
                if isinstance(spec, list): await pg.evaluate(f"() => {{ _lab.at('{spec[0]}', {spec[1]}); _lab.view({a}, 3.6, 1.2); }}")
                else: await pg.evaluate(f"(p) => {{ _lab.at('idle', 0); _lab.op()._pose(p); _lab.view({a}, 3.6, 1.2); }}", spec)
                await asyncio.sleep(0.4); await stage.screenshot(path=f'{out}/{name}_{v}.png')
        await b.close()
asyncio.run(main())
