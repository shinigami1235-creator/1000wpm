"""Stills of propkit.html. Usage: python3 pk_shot.py OUTDIR name=query [name=query ...]"""
import asyncio, pathlib, sys, mimetypes
from playwright.async_api import async_playwright
ROOT = pathlib.Path(__file__).resolve().parents[2]; BASE = 'http://localhost:8798/'
out = pathlib.Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)
async def serve(route):
    f = ROOT / route.request.url[len(BASE):].split('?')[0]
    await (route.fulfill(path=str(f), content_type=mimetypes.guess_type(str(f))[0] or 'application/javascript') if f.is_file() else route.fulfill(status=404, body=''))
async def main():
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width': 1280, 'height': 720}); pg.on('pageerror', lambda e: print('pageerror', e))
        await pg.route(BASE + '**', serve)
        for s in sys.argv[2:]:
            n, qs = s.split('=', 1)
            await pg.goto(f'{BASE}tools/modeltest/propkit.html?{qs}'); await pg.wait_for_function('window.__done', timeout=180000)
            await pg.screenshot(path=str(out / f'{n}.png')); print('saved', n)
        await b.close()
asyncio.run(main())
