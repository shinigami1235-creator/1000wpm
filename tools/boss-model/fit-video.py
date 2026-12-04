"""A clip played on Syntax Error (tools/boss-model/fit.html), frame by frame, to an MP4.
CLIP=... python3 fit-video.py MODEL.glb JOINTS.json OUT.mp4 "extra query" [fps]"""
import os, sys, subprocess, mimetypes, tempfile
from playwright.sync_api import sync_playwright
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..'))
EXTRA = {'/x/model.glb': sys.argv[1], '/x/joints.json': sys.argv[2], '/x/clip.fbx': os.environ.get('CLIP', ''), '/x/baked.json': os.environ.get('BAKED', '')}
out, Q = sys.argv[3], sys.argv[4]; fps = int(sys.argv[5]) if len(sys.argv) > 5 else 30
W, H = int(os.environ.get('VW', 1100)), int(os.environ.get('VH', 800))
def serve(route):
    path = '/' + route.request.url.split('://', 1)[1].split('/', 1)[1].split('?')[0]
    f = EXTRA.get(path) or os.path.join(ROOT, path.lstrip('/'))
    if not os.path.isfile(f) and path.startswith('/lib/three/examples/jsm/'):
        f = os.path.join(os.environ.get('THREE_NPM', '/tmp/three170/node_modules/three'), 'examples/jsm', path[len('/lib/three/examples/jsm/'):])
    if not os.path.isfile(f): return route.fulfill(status=404, body='')
    route.fulfill(status=200, body=open(f, 'rb').read(), content_type=mimetypes.guess_type(f)[0] or 'application/octet-stream')
d = tempfile.mkdtemp()
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    c = b.new_context(viewport={'width': W, 'height': H}); c.route('http://127.0.0.1:8812/**', serve)
    p = c.new_page(); errs = []; p.on('pageerror', lambda e: errs.append(str(e)))
    p.goto('http://127.0.0.1:8812/tools/boss-model/fit.html?glb=/x/model.glb&joints=/x/joints.json' + ('&clip=/x/clip.fbx' if os.environ.get('CLIP') else '') + Q)
    try: p.wait_for_function('window.__ready', timeout=180000)
    except Exception: print('page errors:', errs[:3]); raise
    # START: seconds into the clip to begin; SLOW: 2 plays at half speed, and so on
    t0, slow = float(os.environ.get('START', 0)), float(os.environ.get('SLOW', 1))
    dur = min(p.evaluate('window.__dur') - t0, float(os.environ.get('DUR', 1e9))); n = int(dur * fps * slow)
    for i in range(n + 1):
        p.evaluate(f'window.__at({t0 + i / fps / slow})'); p.screenshot(path=f'{d}/f{i:04d}.png')
    if os.environ.get('EVAL'): print('EVAL', __import__('json').dumps(p.evaluate(os.environ['EVAL'])))
    if os.environ.get('STILL'): import shutil; shutil.copy(f'{d}/f0000.png', os.environ['STILL'])
    b.close()
    if errs: print(errs[:3])
subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-framerate', str(fps), '-i', f'{d}/f%04d.png', '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-crf', '20', out], check=True)
print('frames', n + 1, out)
