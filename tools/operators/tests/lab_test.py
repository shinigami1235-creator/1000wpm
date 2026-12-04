"""Operator page test: serves the repo from disk through Playwright routing (no server), opens #/lab for each body,
waits for the model, and saves the stage at a few poses."""
import asyncio, sys, os, mimetypes, json
from playwright.async_api import async_playwright
ROOT = '/home/claude/1000wpm'; OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp/labshots'
os.makedirs(OUT, exist_ok=True)
mimetypes.add_type('application/javascript', '.mjs'); mimetypes.add_type('model/gltf-binary', '.glb'); mimetypes.add_type('image/webp', '.webp')
async def serve(route):
    path = route.request.url.split('://', 1)[1].split('/', 1)[1].split('?')[0].split('#')[0] or 'index.html'
    f = os.path.join(ROOT, path)
    if not os.path.isfile(f): return await route.fulfill(status=404, body='')
    await route.fulfill(status=200, body=open(f, 'rb').read(), headers={'content-type': mimetypes.guess_type(f)[0] or 'application/octet-stream'})
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
        pg = await b.new_page(viewport={'width': 1440, 'height': 900})
        logs = []; pg.on('console', lambda m: logs.append(m.type + ': ' + m.text)); pg.on('pageerror', lambda e: logs.append('PAGEERROR: ' + str(e)))
        await pg.route('http://game.test/**', serve)
        await pg.goto('http://game.test/index.html')
        await pg.evaluate("""() => { for (const [k, v] of [['wpm-skip-intro','1'],['wpm-fell-in','1'],['wpm-boss-trained','1']]) localStorage.setItem(k, v); }""")
        for base in (sys.argv[2].split(',') if len(sys.argv) > 2 else ['male', 'female', 'catbyte']):
            await pg.evaluate(f"""() => localStorage.setItem('wpm-operator', JSON.stringify({{ v: 1, base: '{base}' }}))""")
            await pg.goto('http://game.test/index.html#/lab'); await pg.reload()
            ok = False
            for _ in range(120):
                await asyncio.sleep(1)
                ok = await pg.evaluate("() => !!(window._lab && _lab.op() && _lab.op().model)")
                if ok: break
            print(base, 'model', ok)
            stage = pg.locator('[data-stage]')
            for name, t in [('idle', 0.4), ('type', 1.0), ('victory', 0.3), ('cast', 0.5), ('cover', 0.5)]:
                await pg.evaluate(f"() => {{ _lab.at('{name}', {t}); }}"); await asyncio.sleep(0.6)
                await stage.screenshot(path=f'{OUT}/{base}_{name}.png')
            await pg.evaluate("() => _lab.view(0.6, 1.4, 1.5)"); await asyncio.sleep(0.5)
            await pg.evaluate("() => { _lab.at('idle', 0.4); _lab.view(0.6, 1.3, 1.5); }"); await asyncio.sleep(0.6)
            await stage.screenshot(path=f'{OUT}/{base}_close.png')
            await pg.screenshot(path=f'{OUT}/{base}_page.png')
        for l in logs:
            if 'error' in l.lower() or 'warn' in l.lower(): print(l[:300])
        await b.close()
asyncio.run(main())
