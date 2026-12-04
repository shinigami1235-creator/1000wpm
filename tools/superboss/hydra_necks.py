"""Kernel Hydra neck check (5 Dec 2026, Gid: the Leviathan's spine for the Hydra's necks too).
python3 tools/superboss/hydra_necks.py <port> <out.json>
Plays the Hydra at rest and through its bites, breaths, mends and slams in a paused scene at 60 fps, reads every
vertebra of every neck (model.neckDbg) and measures, per frame:
  cross   how deep one neck's vertebrae go into another neck's (world units; 0 is clean), radius 1.7 at the hull to 0.95
          under the skull
  headin  how deep a neck goes into another head (a 2.4 ball round the head)
OLD=1 draws the old necks (window.__hydraOldNeck) for the before numbers."""
import json, math, os, sys, time
from playwright.sync_api import sync_playwright
port = int(sys.argv[1]); out = sys.argv[2]; OLD = os.environ.get('OLD') == '1'
INIT = "try { for (const k of ['wpm-skip-intro','wpm-fell-in','wpm-boss-trained','buddy-met']) localStorage.setItem(k,'1'); } catch (e) {} window.__sbFull = true;" + (" window.__hydraOldNeck = true;" if OLD else "")
SEQ = os.environ.get('SEQ', 'rest:3,bite:block,rest:2,breath:block,rest:2,mend:x,rest:2,bite:blockFail,rest:2,slam:blockFail,rest:3')
JS = """n => { const sc = _sb.arena().scene, m = _sb.model(), R = []; for (let k = 0; k < n; k++) { sc.step(1 / 60, 60); const sh = m.neckShells(); R.push({ n: ['fork', 'root', 'patch'].map(id => m.neckDbg(id).map(v => v.slice(0, 3))), up: ['fork', 'root', 'patch'].map(id => sh[id].up), h: ['fork', 'root', 'patch'].map(id => sh[id].head) }); } return R; }"""
rows = []
with sync_playwright() as pw:
    br = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    ctx = br.new_context(viewport={'width': 320, 'height': 180}, bypass_csp=True); ctx.add_init_script(INIT)
    page = ctx.new_page(); errs = []; page.on('pageerror', lambda e: errs.append(str(e)))
    page.goto(f'http://127.0.0.1:{port}/index.html#/superboss/stream/hydra/typemaster')
    page.wait_for_function('window._sb && _sb.model() && _sb.model().neckShells', timeout=180000)
    page.evaluate("_sb.streamer(true); _sb.start()"); time.sleep(5); page.evaluate("_sb.phase(2)"); time.sleep(2)
    page.evaluate("_sb.hold(true); _sb.pause(true)")
    for item in SEQ.split(','):
        k, v = item.split(':')
        if k != 'rest':
            page.evaluate(f"_sb.arena().scene.event('windup', {{ kind: '{k}', ms: 1800, attack: '{k}' }})")
            R = page.evaluate(JS, 100)
            if v != 'x': page.evaluate(f"_sb.arena().scene.event('{v}', {{ attack: '{k}' }})")
            R += page.evaluate(JS, 120); tag = k
        else: R = page.evaluate(JS, round(float(v) * 60)); tag = 'rest'
        for f in R:
            N = f['n']; S = len(N[0]); rad = lambda i: 1.7 - (i + 0.5) / S * 0.75
            cross = 0; headin = 0
            for a in range(3):
                for b in range(a + 1, 3):
                    if not (f['up'][a] and f['up'][b]): continue
                    for i in range(2, S):
                        for j in range(2, S):
                            d = math.dist(N[a][i], N[b][j]) - (rad(i) + rad(j)) * 0.95
                            cross = min(cross, d)
                for h in range(3):
                    if h == a or not f['up'][h] or not f['up'][a]: continue
                    for i in range(2, S - 1): headin = min(headin, math.dist(N[a][i], f['h'][h]) - (rad(i) + 2.4))
            rows.append({'tag': tag, 'cross': round(cross, 2), 'headin': round(headin, 2)})
    br.close()
json.dump({'rows': rows, 'errs': errs}, open(out, 'w'))
from collections import defaultdict
G = defaultdict(list)
for r in rows: G[r['tag']].append(r); G['ALL'].append(r)
print(f"{'part':8s} {'frames':>6s} {'cross min':>9s} {'crossing %':>10s} {'head-in min':>11s} {'in a head %':>11s}")
for k, v in G.items():
    print(f"{k:8s} {len(v):6d} {min(x['cross'] for x in v):9.2f} {100 * sum(x['cross'] < -0.15 for x in v) / len(v):10.1f} {min(x['headin'] for x in v):11.2f} {100 * sum(x['headin'] < -0.15 for x in v) / len(v):11.1f}")
print('errors', errs[:3])
