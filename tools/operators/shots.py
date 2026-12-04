"""Stills of an operator playing a baked clip (tools/operators/mocap.html).
python3 shots.py CLIP.json OUT.png "t:view:yaw,..." "&body=female"   -> a sheet, one shot per entry"""
import os, sys, mimetypes
from playwright.sync_api import sync_playwright
from PIL import Image
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..'))
NPM = os.environ.get('THREE_NPM', '/tmp/three170/node_modules/three')
clip, out, shots, extra = sys.argv[1], sys.argv[2], [s.split(':') for s in sys.argv[3].split(',')], (sys.argv[4] if len(sys.argv) > 4 else '')
VW, VH = int(os.environ.get('VW', 420)), int(os.environ.get('VH', 600))
def serve(route):
    path = '/' + route.request.url.split('://', 1)[1].split('/', 1)[1].split('?')[0]
    f = clip if path == '/x/clip.json' else os.environ.get('GLB') if path == '/x/body.glb' else os.path.join(ROOT, path.lstrip('/'))
    if not os.path.isfile(f) and path.startswith('/lib/three/examples/jsm/'): f = os.path.join(NPM, 'examples/jsm', path[len('/lib/three/examples/jsm/'):])
    if not os.path.isfile(f): return route.fulfill(status=404, body='')
    route.fulfill(status=200, body=open(f, 'rb').read(), content_type=mimetypes.guess_type(f)[0] or 'application/octet-stream')
ims = []
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    for t, view, yaw in shots:
        p = b.new_page(viewport={'width': VW, 'height': VH}); p.route('http://127.0.0.1:8812/**', serve); errs = []
        p.on('pageerror', lambda e: errs.append(str(e)))
        p.goto(f'http://127.0.0.1:8812/tools/operators/mocap.html?clip=/x/clip.json&t={t}&view={view}&yaw={yaw}' + extra)
        try: p.wait_for_function('window.__ready', timeout=180000)
        except Exception: print('errors', errs[:3]); raise
        if errs: print('errors', errs[:3])
        f = f'/tmp/op/_shot{os.getpid()}.png'; p.screenshot(path=f); ims.append(Image.open(f).copy()); p.close()
    b.close()
S = Image.new('RGB', (VW * len(ims), VH))
for i, im in enumerate(ims): S.paste(im, (VW * i, 0))
S.save(out); print(out)
