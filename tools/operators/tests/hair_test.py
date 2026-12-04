import asyncio, sys, os
sys.argv = sys.argv[:1]
from playwright.async_api import async_playwright
import importlib.util
spec = importlib.util.spec_from_file_location('lt', '/home/claude/optest/lab_test.py')
src = open('/home/claude/optest/lab_test.py').read().split('async def main')[0]
ns = {}; exec(src, ns); serve = ns['serve']
OUT = '/tmp/hairtest'; os.makedirs(OUT, exist_ok=True)
async def wait(pg, js, n=120):
    for _ in range(n):
        if await pg.evaluate(js): return True
        await asyncio.sleep(1)
    return False
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
        pg = await b.new_page(viewport={'width': 1440, 'height': 900})
        logs = []; pg.on('console', lambda m: logs.append(m.type + ': ' + m.text)); pg.on('pageerror', lambda e: logs.append('PAGEERROR: ' + str(e)))
        await pg.route('http://game.test/**', serve)
        await pg.goto('http://game.test/index.html')
        await pg.evaluate("""() => { for (const [k, v] of [['wpm-skip-intro','1'],['wpm-fell-in','1'],['wpm-boss-trained','1']]) localStorage.setItem(k, v); localStorage.setItem('wpm-operator', JSON.stringify({ v: 1, base: 'female' })); }""")
        await pg.goto('http://game.test/index.html#/lab'); await pg.reload()
        print('model', await wait(pg, "() => !!(window._lab && _lab.op() && _lab.op().model && _lab.op().hasHair)"))
        stage = pg.locator('[data-stage]')
        for st in ['wave', 'bun']:
            await pg.click(f'[data-hair] [data-v="{st}"]')
            print(st, await wait(pg, "() => !!document.querySelector('[data-streak]') || " + ('true' if st == 'bun' else 'false'), 60))
            await asyncio.sleep(2)
            for v, a in [('front', 0.3), ('side', 1.5708), ('back', 3.1416)]:
                await pg.evaluate(f"() => {{ _lab.at('idle', 0.4); _lab.view({a}, 3.4, 1.3); }}"); await asyncio.sleep(0.5)
                await stage.screenshot(path=f'{OUT}/{st}_{v}.png')
            for an, t, a in [('type', 1.0, 0.7), ('victory', 0.3, 0.7), ('walk', 0.3, 2.4), ('defeat', 1.5, 0.9)]:
                await pg.evaluate(f"() => {{ _lab.at('{an}', {t}); _lab.view({a}, 3.4, 1.3); }}"); await asyncio.sleep(0.5)
                await stage.screenshot(path=f'{OUT}/{st}_{an}.png')
            await pg.click('[data-view="face"]'); await asyncio.sleep(0.6)
            await pg.evaluate("() => _lab.at('idle', 0.4)"); await asyncio.sleep(0.4)
            await stage.screenshot(path=f'{OUT}/{st}_face.png')
            await pg.click('[data-view="0"]'); await asyncio.sleep(0.4)
        await pg.click('[data-skin] [data-v="#9c6243"]'); await asyncio.sleep(0.6)
        await pg.click('[data-view="face"]'); await asyncio.sleep(0.6)
        await pg.screenshot(path=f'{OUT}/page_bun_skin.png')
        await pg.click('[data-save]'); await asyncio.sleep(0.3)
        print('saved', await pg.evaluate("() => localStorage.getItem('wpm-operator')"))
        for l in logs:
            if 'error' in l.lower() or 'warn' in l.lower(): print(l[:300])
        await b.close()
asyncio.run(main())
