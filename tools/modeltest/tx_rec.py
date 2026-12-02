"""Record a Sovereign Protocol phase cutscene from firewall.html. Usage: python3 tx_rec.py OUT.mp4 [--fps 24] [--p12]
--p12 records phase 1 to 2 (tx12.js); without it, phase 2 to 3 (tx23.js)."""
import asyncio, io, pathlib, sys, shutil, subprocess, tempfile, mimetypes
from playwright.async_api import async_playwright
ROOT = pathlib.Path(__file__).resolve().parents[2]; BASE = 'http://localhost:8797/'
out = sys.argv[1]; FPS = int(sys.argv[sys.argv.index('--fps') + 1]) if '--fps' in sys.argv else 24
async def serve(route):
    f = ROOT / route.request.url[len(BASE):].split('?')[0]
    await (route.fulfill(path=str(f), content_type=mimetypes.guess_type(str(f))[0] or 'application/javascript') if f.is_file() else route.fulfill(status=404, body=''))
async def main():
    tmp = pathlib.Path(tempfile.mkdtemp())
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width': 1280, 'height': 720}); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.route(BASE + '**', serve)
        await pg.goto(f'{BASE}tools/modeltest/firewall.html?view=fit&nobots=1&anim=Idle&u=0&sb=1&scale=4.5&' + ('ph=2&tx12=1' if '--p12' in sys.argv else 'ph=3&tx=1'))
        await pg.wait_for_function('window.__rendered >= 2 && !!window.__txFrame', timeout=240000)
        L = await pg.evaluate('window.__txLen'); n = int(round(L * FPS))
        for i in range(n):
            await pg.evaluate(f'window.__txFrame({i / FPS})')
            (tmp / f'f{i:05d}.png').write_bytes(await pg.screenshot(type='png'))
        await b.close()
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-framerate', str(FPS), '-i', str(tmp / 'f%05d.png'), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p', out], check=True)
    shutil.rmtree(tmp); print('wrote', out, n, 'frames errors:', errs[:3])
asyncio.run(main())
