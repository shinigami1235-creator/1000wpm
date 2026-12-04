import asyncio, os, sys, mimetypes
from playwright.async_api import async_playwright
ROOT = sys.argv[1]; BASE = sys.argv[2]
mimetypes.add_type('model/gltf-binary', '.glb'); mimetypes.add_type('image/webp', '.webp')
async def serve(route):
    path = route.request.url.split('://', 1)[1].split('/', 1)[1].split('?')[0].split('#')[0] or 'index.html'
    f = os.path.join(ROOT, path)
    if not os.path.isfile(f): return await route.fulfill(status=404, body='')
    await route.fulfill(status=200, body=open(f, 'rb').read(), headers={'content-type': mimetypes.guess_type(f)[0] or 'application/octet-stream'})
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
        pg = await b.new_page(viewport={'width': 1440, 'height': 900})
        await pg.route('http://game.test/**', serve)
        await pg.goto('http://game.test/index.html')
        await pg.evaluate(f"() => {{ for (const [k, v] of [['wpm-skip-intro','1'],['wpm-fell-in','1'],['wpm-boss-trained','1']]) localStorage.setItem(k, v); localStorage.setItem('wpm-operator', JSON.stringify({{ v: 1, base: '{BASE}' }})); }}")
        await pg.goto('http://game.test/index.html#/lab'); await pg.reload()
        for _ in range(90):
            await asyncio.sleep(1)
            if await pg.evaluate("() => !!(window._lab && _lab.op() && _lab.op().model)"): break
        await asyncio.sleep(3)
        ms = await pg.evaluate("() => new Promise(r => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 6000) requestAnimationFrame(f); else r((performance.now() - t0) / n); }; requestAnimationFrame(f); })")
        print(ROOT, BASE, 'model', await pg.evaluate("() => _lab.op().model"), 'ms/frame', round(ms, 1))
        await b.close()
asyncio.run(main())
