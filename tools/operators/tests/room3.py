import asyncio, sys
from playwright.async_api import async_playwright
src = open('/home/claude/optest/lab_test.py').read().split('async def main')[0]; sa=sys.argv; sys.argv=['x','/tmp/rm']; ns={}; exec(src, ns); sys.argv=sa; serve=ns['serve']
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
        pg = await b.new_page(viewport={'width': 1440, 'height': 900})
        await pg.route('http://game.test/**', serve)
        await pg.goto('http://game.test/index.html')
        await pg.evaluate("() => { for (const k of ['wpm-skip-intro','wpm-fell-in','wpm-boss-trained']) localStorage.setItem(k, '1'); }")
        await pg.reload(); await asyncio.sleep(3)
        await pg.evaluate("() => { const r = WPM.getRoom(); WPM.setRoom(Object.assign({ v: 2, eq: {} }, r && r.v === 2 ? r : {}, { tier: 3 })); }")
        await pg.goto('http://game.test/index.html#/room'); await asyncio.sleep(14)
        await pg.screenshot(path='/tmp/rm/t3.png')
        await b.close()
asyncio.run(main())
