"""Screenshot Meshy props in props.html: four views per prop.

Usage: python3 props_shot.py OUTDIR file1.glb [file2.glb ...] [--flat]
GLB paths can be anywhere on disk; they are served under /x/ so no local server is needed.
"""
import asyncio, pathlib, sys, mimetypes
from playwright.async_api import async_playwright

ROOT = pathlib.Path(__file__).resolve().parents[2]
BASE = 'http://localhost:8797/'
args = [a for a in sys.argv[1:] if not a.startswith('--')]
flat = '--flat' in sys.argv
out, files = pathlib.Path(args[0]), [pathlib.Path(f).resolve() for f in args[1:]]
out.mkdir(parents=True, exist_ok=True)

async def serve(route):
    p = route.request.url[len(BASE):].split('?')[0]
    f = pathlib.Path('/' + p[2:]) if p.startswith('x/') else ROOT / p
    if f.is_file():
        await route.fulfill(path=str(f), content_type=mimetypes.guess_type(str(f))[0] or 'application/javascript')
    else:
        await route.fulfill(status=404, body='')

async def main():
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width': 1600, 'height': 400})
        pg.on('pageerror', lambda e: print('pageerror', e))
        await pg.route(BASE + '**', serve)
        for f in files:
            await pg.goto(f'{BASE}tools/modeltest/props.html?f={BASE}x{f}' + ('&flat=1' if flat else '') + ('&vc=1' if '--vc' in sys.argv else ''))
            await pg.wait_for_function('window.__done', timeout=180000)
            await pg.screenshot(path=str(out / (f.stem + '.png'))); print('saved', f.stem)
        await b.close()
asyncio.run(main())
