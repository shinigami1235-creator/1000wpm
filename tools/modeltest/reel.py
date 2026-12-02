"""Record every animation of a test boss in turn, labelled, as one review video.

Usage: python3 reel.py OUT.mp4 [--fps 24] [--clips Idle,Alert,...] [--page firewall.html]
Serves the repo through Playwright routing (no local server). Each clip gets its own fixed camera
framed on everything the boss covers during that clip, so root motion stays in frame.
"""
import argparse, asyncio, io, mimetypes, pathlib, shutil, subprocess, tempfile
from PIL import Image, ImageDraw, ImageFont
from playwright.async_api import async_playwright

ROOT = pathlib.Path(__file__).resolve().parents[2]
BASE = 'http://modeltest.local/'
ap = argparse.ArgumentParser()
ap.add_argument('out'); ap.add_argument('--fps', type=int, default=24)
ap.add_argument('--clips', default='Idle,Alert,Attack,Triple_Combo_Attack,Skill_01,Skill_03,BeHit_FlyUp,Dead,Arise,Walking,Running')
ap.add_argument('--page', default='firewall.html'); ap.add_argument('--query', default='')
a = ap.parse_args()
FONT = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 26)
NAMES = {'Skill_01': 'Skill 01 (roar)', 'Skill_03': 'Skill 03', 'Triple_Combo_Attack': 'Triple Combo Attack', 'BeHit_FlyUp': 'BeHit FlyUp'}


async def serve(route):
    f = ROOT / route.request.url[len(BASE):].split('?')[0]
    if f.is_file():
        ct = 'application/javascript' if f.suffix in ('.js', '.mjs') else (mimetypes.guess_type(str(f))[0] or 'application/octet-stream')
        await route.fulfill(path=str(f), content_type=ct)
    else:
        await route.fulfill(status=404, body='')


async def main():
    tmp = pathlib.Path(tempfile.mkdtemp(prefix='reel-'))
    n = 0
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome',
                                    args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        pg = await b.new_page(viewport={'width': 1280, 'height': 720})
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.route(BASE + '**', serve)
        await pg.goto(f'{BASE}tools/modeltest/{a.page}?view=fit' + ('' if 'bots=1' in (a.query or '') else '&nobots=1') + '&anim=Idle&u=0' + ('&' + a.query if a.query else ''))
        await pg.wait_for_function('window.__rendered >= 2', timeout=240000)
        for name in a.clips.split(','):
            dur = await pg.evaluate(f'window.__reelSet({name!r})')
            frames = max(1, round(dur * a.fps)); loops = max(2, -(-round(3 * a.fps) // frames))
            for i in range(frames * loops):
                await pg.evaluate(f'window.__reelFrame({(i % frames) / a.fps})')
                im = Image.open(io.BytesIO(await pg.screenshot(type='png'))).convert('RGB')
                d = ImageDraw.Draw(im)
                d.rectangle([0, 0, 1280, 44], fill=(10, 12, 14)); d.text((16, 8), NAMES.get(name, name), fill=(140, 255, 88), font=FONT)
                n += 1; im.save(tmp / f'f{n:05d}.jpg', quality=90)
            print(name, frames, 'frames x', loops, flush=True)
        await b.close()
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-framerate', str(a.fps), '-i', str(tmp / 'f%05d.jpg'),
                    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', a.out], check=True)
    shutil.rmtree(tmp)
    print('wrote', a.out, n, 'frames', 'errors:', errs[:3])

asyncio.run(main())
