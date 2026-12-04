"""Stills of Syntax Error's Meshy model on his skeleton (tools/boss-model/fit.html), one per pose, in a sheet.
python3 fit-stills.py MODEL.glb JOINTS.json OUT_PREFIX "pose:yaw,pose:yaw,..." [extra query]"""
import os, sys, time, mimetypes, json
from playwright.sync_api import sync_playwright
from PIL import Image, ImageDraw
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..'))
EXTRA = {'/x/model.glb': sys.argv[1], '/x/joints.json': sys.argv[2], '/x/clip.fbx': os.environ.get('CLIP', ''), '/x/baked.json': os.environ.get('BAKED', '')}; out = sys.argv[3]
shots = [s.split(':') for s in sys.argv[4].split(',')]; Q = sys.argv[5] if len(sys.argv) > 5 else ''
def serve(route):
    path = '/' + route.request.url.split('://', 1)[1].split('/', 1)[1].split('?')[0]
    f = EXTRA.get(path) or os.path.join(ROOT, path.lstrip('/'))
    if not os.path.isfile(f) and path.startswith('/lib/three/examples/jsm/'):   # addons the game doesn't ship (FBXLoader): from npm three
        f = os.path.join(os.environ.get('THREE_NPM', '/tmp/three170/node_modules/three'), 'examples/jsm', path[len('/lib/three/examples/jsm/'):])
    if not os.path.isfile(f): return route.fulfill(status=404, body='')
    route.fulfill(status=200, body=open(f, 'rb').read(), content_type=mimetypes.guess_type(f)[0] or 'application/octet-stream')
ims = []
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    c = b.new_context(viewport={'width': int(os.environ.get('VW', 600)), 'height': 800}); c.route('http://127.0.0.1:8812/**', serve)
    for pose, yaw in shots:
        p = c.new_page(); errs = []; p.on('pageerror', lambda e: errs.append(str(e)))
        tq = f'&t={pose.split("@")[1]}' if '@' in pose else ''
        p.goto(f'http://127.0.0.1:8812/tools/boss-model/fit.html?glb=/x/model.glb&joints=/x/joints.json&pose={pose}&yaw={yaw}' + Q + tq)
        try: p.wait_for_function('window.__ready', timeout=180000)
        except Exception as e: print(pose, 'timeout', errs[:3]); p.close(); continue
        time.sleep(0.3); f = f'{out}_{pose}_{yaw}.png'; p.screenshot(path=f)
        print(pose, yaw, json.dumps(p.evaluate('window.__info'))[:3000], errs[:3])
        if os.environ.get('EVAL'): print('EVAL', json.dumps(p.evaluate(os.environ['EVAL'])))
        p.close()
        im = Image.open(f).convert('RGB'); ImageDraw.Draw(im).text((12, 10), f'{pose}  {yaw}', fill=(220, 220, 220)); ims.append(im)
    b.close()
n = len(ims); cols = min(n, 4); rows = (n + cols - 1) // cols
S = Image.new('RGB', (cols * int(os.environ.get('VW', 600)), rows * 800))
for i, im in enumerate(ims): S.paste(im, ((i % cols) * int(os.environ.get('VW', 600)), (i // cols) * 800))
S.save(out + '_sheet.png'); print('sheet', out + '_sheet.png')
