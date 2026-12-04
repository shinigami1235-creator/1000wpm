"""Video of an operator playing a baked clip (tools/operators/mocap.html), frame by frame.
python3 video.py CLIP.json OUT.mp4 "&body=female&view=full" [seconds]   (env GLB serves /x/body.glb, VW/VH)"""
import os, sys, mimetypes, subprocess, tempfile
from playwright.sync_api import sync_playwright
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..'))
NPM = os.environ.get('THREE_NPM', '/tmp/three170/node_modules/three')
clip, out, extra = sys.argv[1:4]; lim = float(sys.argv[4]) if len(sys.argv) > 4 else 1e9
VW, VH, fps = int(os.environ.get('VW', 420)), int(os.environ.get('VH', 600)), 30
def serve(route):
    path = '/' + route.request.url.split('://', 1)[1].split('/', 1)[1].split('?')[0]
    f = clip if path == '/x/clip.json' else os.environ.get('GLB') if path == '/x/body.glb' else os.path.join(ROOT, path.lstrip('/'))
    if not os.path.isfile(f) and path.startswith('/lib/three/examples/jsm/'): f = os.path.join(NPM, 'examples/jsm', path[len('/lib/three/examples/jsm/'):])
    if not os.path.isfile(f): return route.fulfill(status=404, body='')
    route.fulfill(status=200, body=open(f, 'rb').read(), content_type=mimetypes.guess_type(f)[0] or 'application/octet-stream')
d = tempfile.mkdtemp()
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    p = b.new_page(viewport={'width': VW, 'height': VH}); p.route('http://127.0.0.1:8812/**', serve); errs = []
    p.on('pageerror', lambda e: errs.append(str(e)))
    p.goto('http://127.0.0.1:8812/tools/operators/mocap.html?clip=/x/clip.json' + extra)
    p.wait_for_function('window.__ready', timeout=180000)
    n = int(min(p.evaluate('window.__dur'), lim) * fps)
    for i in range(n + 1): p.evaluate(f'window.__at({i / fps})'); p.screenshot(path=f'{d}/f{i:04d}.png')
    b.close()
    if errs: print(errs[:3])
subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-framerate', str(fps), '-i', f'{d}/f%04d.png', '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-crf', '20', out], check=True)
print('frames', n + 1, out)
