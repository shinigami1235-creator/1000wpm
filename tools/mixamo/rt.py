"""Retarget Mixamo FBX clips onto a boss GLB and save them as three.js AnimationClip JSON (see README.md).
python3 rt.py OUT.json BOSS.glb "<Mixamo X Bot.fbx>" clip1.fbx clip2.fbx ...
Serve the folder that holds this file, the boss GLB and the FBX files on port 8790 first:
  python3 -m http.server 8790 --bind 127.0.0.1   (from that folder)"""
import sys, json, time, os
from playwright.sync_api import sync_playwright
out, boss, src, files = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4:]
root = os.path.dirname(os.path.abspath(__file__))
url = lambda f: '/' + os.path.relpath(os.path.abspath(f), root)
items = [[url(f), os.path.splitext(os.path.basename(f))[0]] for f in files]
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome'); pg = b.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('http://127.0.0.1:8790/retarget.html')
    for i in range(100):
        if pg.evaluate('!!window.ready'): break
        time.sleep(0.2)
    print(pg.evaluate('([a, b]) => setup(a, b)', [url(boss), url(src)]))
    res = pg.evaluate('items => convert(items)', items)
    b.close()
json.dump(res, open(out, 'w'), separators=(',', ':'))
print(len(res), 'clips', os.path.getsize(out) // 1024, 'KB', errs[:3], [r['name'] for r in res if r.get('err')])
