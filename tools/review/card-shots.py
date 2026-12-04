import asyncio, sys
from playwright.async_api import async_playwright
out=sys.argv[1]; shots=[s.split('=',1) for s in sys.argv[2:]]
async def main():
    async with async_playwright() as pw:
        b=await pw.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        pg=await b.new_page(viewport={'width':1600,'height':900})
        errs=[]; pg.on('console',lambda m: errs.append(m.text) if m.type=='error' else None); pg.on('pageerror',lambda e: errs.append(str(e)))
        for name,q in shots:
            await pg.goto('http://localhost:8812/tools/cards/?shot&t=3&'+q)
            try: await pg.wait_for_function('window.__rendered>=3',timeout=40000)
            except Exception as e: print('timeout',name)
            await pg.screenshot(path=f'{out}/{name}.png'); print('saved',name)
        print('errors',errs[:5]); await b.close()
asyncio.run(main())
