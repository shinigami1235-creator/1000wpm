import asyncio, sys
from playwright.async_api import async_playwright
src = open('/home/claude/optest/lab_test.py').read().split('async def main')[0]; sa=sys.argv; sys.argv=['x','/tmp/tm']; ns={}; exec(src, ns); sys.argv=sa; serve=ns['serve']
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
        pg = await b.new_page(viewport={'width': 1440, 'height': 900}); errs=[]
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.route('http://game.test/**', serve)
        await pg.goto('http://game.test/index.html')
        await pg.evaluate("() => { for (const k of ['wpm-skip-intro','wpm-fell-in','wpm-boss-trained']) localStorage.setItem(k, '1'); }")
        await pg.reload(); await asyncio.sleep(4)
        for i, txt in enumerate(["Typos are breaking this world apart, and every word you type right repairs a piece of its code, so keep typing.",
                                 "When it winds up an attack, a word in your line lights up red. Type it before the timer runs out and your bot blocks the hit."]):
            await pg.evaluate("async (t) => { await Lazy.need('typemaster'); localStorage.removeItem('wpm-tm-test'); Typemaster.show('test' + Math.random(), [{ text: t, anim: 'proud' }], { hold: 60000 }); }", txt)
            await asyncio.sleep(12)
            await pg.screenshot(path=f'/tmp/tm/{i}.png', clip={'x': 700, 'y': 450, 'width': 740, 'height': 450})
            await pg.evaluate("() => document.querySelectorAll('.tm-x, [data-tm-close], .tm button').forEach(b => b.click())"); await asyncio.sleep(1)
        print(errs[:3])
        await b.close()
asyncio.run(main())
