"""Bakes Mixamo FBX clips into clips for js/app/mocap.js.
python3 tools/mocap/bake.py OUT_DIR FILE.fbx [FILE.fbx ...]     -> OUT_DIR/<file name in kebab case>.json
FBXLoader comes from npm three 0.170 (THREE_NPM, default /tmp/three170/node_modules/three)."""
import os, sys, json, re, mimetypes
from playwright.sync_api import sync_playwright
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..'))
NPM = os.environ.get('THREE_NPM', '/tmp/three170/node_modules/three')
out, files = sys.argv[1], sys.argv[2:]; os.makedirs(out, exist_ok=True)
X = {f'/x/{i}.fbx': f for i, f in enumerate(files)}
def serve(route):
    path = '/' + route.request.url.split('://', 1)[1].split('/', 1)[1].split('?')[0]
    f = X.get(path) or os.path.join(ROOT, path.lstrip('/'))
    if not os.path.isfile(f) and path.startswith('/lib/three/examples/jsm/'): f = os.path.join(NPM, 'examples/jsm', path[len('/lib/three/examples/jsm/'):])
    if not os.path.isfile(f): return route.fulfill(status=404, body='')
    route.fulfill(status=200, body=open(f, 'rb').read(), content_type=mimetypes.guess_type(f)[0] or 'application/octet-stream')
slug = lambda s: re.sub(r'[^a-z0-9]+', '-', os.path.splitext(os.path.basename(s))[0].lower()).strip('-')
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader'])
    p = b.new_page(); p.route('http://127.0.0.1:8812/**', serve)
    p.goto('http://127.0.0.1:8812/tools/mocap/bake.html'); p.wait_for_function('window.ready')
    for i, f in enumerate(files):
        r = p.evaluate(f'window.bake("/x/{i}.fbx", {json.dumps(slug(f))})')
        if r.get('err'): print('SKIP', f, r['err']); continue
        dst = os.path.join(out, slug(f) + '.json'); json.dump(r, open(dst, 'w'), separators=(',', ':'))
        print(f'{slug(f)}: {r["dur"]} s, {r["frames"]} frames, {len(r["q"])} bones, {os.path.getsize(dst) // 1024} KB')
    b.close()
