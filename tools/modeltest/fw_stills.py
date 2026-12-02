"""Stills from firewall.html. Usage: python3 fw_stills.py OUT.png "query" clip:t [clip:t ...]  (or tx:t for the phase cutscene)"""
import asyncio, io, pathlib, sys, mimetypes
from PIL import Image, ImageDraw
from playwright.async_api import async_playwright
ROOT = pathlib.Path(__file__).resolve().parents[2]; BASE = 'http://localhost:8797/'
out, query, shots = sys.argv[1], sys.argv[2], sys.argv[3:]
async def serve(route):
    f = ROOT / route.request.url[len(BASE):].split('?')[0]
    await (route.fulfill(path=str(f), content_type=mimetypes.guess_type(str(f))[0] or 'application/javascript') if f.is_file() else route.fulfill(status=404, body=''))
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width': 1280, 'height': 720}); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.route(BASE + '**', serve)
        await pg.goto(f'{BASE}tools/modeltest/firewall.html?view=fit&nobots=1&anim=Idle&u=0&{query}')
        await pg.wait_for_function('window.__rendered >= 2', timeout=240000)
        ims = []
        for s in shots:
            clip, t = s.split(':'); t = float(t)
            if clip == 'tx':
                await pg.wait_for_function('!!window.__txFrame', timeout=60000)
                # step the cutscene from its start so the cape and the wheel settle as they would in the video
                await pg.evaluate(f'window.__txFrame({t}, true)')
            else:
                await pg.evaluate(f'window.__reelSet({clip!r})'); await pg.evaluate(f'window.__reelFrame({t})')
            im = Image.open(io.BytesIO(await pg.screenshot(type='png'))).convert('RGB').resize((640, 360))
            ImageDraw.Draw(im).text((8, 6), s, fill=(140, 255, 88)); ims.append(im)
        cols = min(4, len(ims)); rows = -(-len(ims) // cols)
        sheet = Image.new('RGB', (640 * cols, 360 * rows))
        for i, im in enumerate(ims): sheet.paste(im, ((i % cols) * 640, (i // cols) * 360))
        sheet.save(out); print('saved', out, 'errors:', errs[:3])
        await b.close()
asyncio.run(main())
