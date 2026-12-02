"""Packet Leviathan body smoothness (30 Nov 2026, Gid: "sometimes the body flails around and it doesn't look smooth").
python3 tools/superboss/lev_smooth.py <port> <out.json> [shots_dir]
Plays the swim (with surges and a close pass) and each attack (windup, then block or blockFail) in a paused scene,
steps it at 60 fps and measures the body every frame from model.body():
  bend   the largest angle between two neighbouring segments (degrees; a heavy body stays under about 35)
  turn   the fastest a segment's direction turns (degrees per second)
  acc    the largest acceleration of a segment centre (units per second squared): a flail shows as a spike
  self   the closest two segments at least 3 apart come, minus their radii (below 0 they pass through each other)
SEQ=swim:6,lunge:block,breach:blockFail,... picks the run; SHOTS=12.5,20 saves a frame at those seconds.
FLAIL=40 (with a shots dir) also saves the frame each time the bend first passes 40 degrees, up to 6 of them, with the
segment and its turn written on it (BASE=_base/ runs a copy of an older commit served from the same port)."""
import json, math, os, sys, time
from playwright.sync_api import sync_playwright
port = int(sys.argv[1]); out = sys.argv[2]; shots = sys.argv[3] if len(sys.argv) > 3 else None
INIT = "try { localStorage.setItem('wpm-skip-intro','1'); localStorage.setItem('wpm-fell-in','1'); localStorage.setItem('wpm-boss-trained','1'); localStorage.setItem('buddy-met','1'); } catch (e) {} window.__sbFull = true;"
SEQ = os.environ.get('SEQ', 'swim:8,lunge:block,swim:3,breach:blockFail,swim:3,sweep:block,swim:3,coil:blockFail,swim:3,lunge:blockFail,swim:6')
SHOTS = [float(x) for x in os.environ.get('SHOTS', '').split(',') if x]
WIN = {'lunge': 2.2, 'breach': 2.8, 'sweep': 2.2, 'coil': 2.8, 'burrow': 4.3}
FLAIL = float(os.environ.get('FLAIL', '0')); flails = []
JS_STEP = """([n, thr]) => { const sc = _sb.arena().scene, m = _sb.model(), R = [];
  const ang = (a, b, c) => { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - b[0], c[1] - b[1], c[2] - b[2]]; const d = (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (Math.hypot(...u) * Math.hypot(...v) || 1); return Math.acos(Math.max(-1, Math.min(1, d))) * 180 / Math.PI; };
  for (let k = 0; k < n; k++) { sc.step(1 / 60, 60); const b = m.body(); R.push(b);
    if (thr > 0) { let w = 0, wi = -1; for (let i = 3; i < b.q.length; i++) { const a = ang(b.q[i - 2], b.q[i - 1], b.q[i]); if (a > w) { w = a; wi = i; } } if (w > thr) { b.flail = [wi, w]; break; } } }
  return R; }"""
def ang(a, b):
    la = math.sqrt(sum(x * x for x in a)) or 1; lb = math.sqrt(sum(x * x for x in b)) or 1
    return math.degrees(math.acos(max(-1, min(1, sum(x * y for x, y in zip(a, b)) / la / lb))))
sub = lambda a, b: [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
rows = []; prev = None; prev2 = None; t = 0.0
with sync_playwright() as pw:
    br = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    ctx = br.new_context(viewport={'width': 1280 if shots else 320, 'height': 720 if shots else 180}, bypass_csp=True); ctx.add_init_script(INIT)
    page = ctx.new_page(); errs = []; page.on('pageerror', lambda e: errs.append(str(e)))
    page.goto(f'http://127.0.0.1:{port}/' + os.environ.get('BASE', '') + 'index.html#/superboss/stream/leviathan/typemaster')
    page.wait_for_function('window._sb && _sb.model() && _sb.model().body', timeout=180000)
    page.add_style_tag(content='.buddy { display: none !important; }')
    page.evaluate("_sb.streamer(true); _sb.start()"); time.sleep(5); page.evaluate("_sb.phase(2)"); time.sleep(2.5)
    page.evaluate("_sb.hold(true); _sb.pause(true)")
    shots_left = sorted(SHOTS)
    def run(n, tag):
        global prev, prev2, t
        R = page.evaluate(JS_STEP, [n, FLAIL if (shots and len(flails) < 6 and (not flails or t - flails[-1] > 1.5)) else 0])
        for b in R:
            t += 1 / 60
            q = b['q'][1:]; r = b['r'][1:]
            dirs = [sub(q[i], q[i - 1]) for i in range(1, len(q))]
            bend = max(ang(dirs[i - 1], dirs[i]) for i in range(1, len(dirs)))
            turn = acc = 0
            if prev: turn = max(ang(dirs[i], prev['d'][i]) for i in range(len(dirs))) * 60
            if prev and prev2: acc = max(math.dist([2 * x for x in prev['q'][i]], [a + c for a, c in zip(q[i], prev2['q'][i])]) for i in range(len(q))) * 3600
            selfc = 99
            for i in range(len(q)):
                for j in range(i + 3, len(q)):
                    selfc = min(selfc, math.dist(q[i], q[j]) - (r[i] + r[j]) * 0.8)
            rows.append({'t': round(t, 3), 'tag': tag, 'atk': b['atk'], 'bend': round(bend, 1), 'turn': round(turn), 'acc': round(acc), 'self': round(selfc, 2)})
            prev2, prev = prev, {'q': q, 'd': dirs}
            if b.get('flail'):
                fn = f'{shots}/flail_{t:05.2f}_{tag.replace(":", "-")}.png'; page.screenshot(path=fn)
                flails.append(t); print('flail', round(t, 2), tag, 'segment', b['flail'][0], 'bend', round(b['flail'][1]), 'turn', round(turn), fn, flush=True)
        while shots_left and shots and t >= shots_left[0]:
            page.screenshot(path=f'{shots}/smooth_{shots_left[0]:05.1f}.png'); shots_left.pop(0)
    for item in SEQ.split(','):
        k, v = item.split(':')
        if k == 'swim':
            n = round(float(v) * 60)
            while n > 0: run(min(n, 30), 'swim'); n -= 30
        else:
            w = WIN[k]; pre = round(w * 0.92 * 60)
            dv = ", dive: 1500" if k == 'burrow' else ""
            page.evaluate(f"_sb.arena().scene.event('windup', {{ kind: '{k}', ms: {int(w * 1000)}, attack: '{k}'{dv} }})")
            n = pre
            while n > 0: run(min(n, 30), k + ':wind'); n -= 30
            page.evaluate(f"_sb.arena().scene.event('{v}', {{ attack: '{k}' }})")
            n = round(2.6 * 60)
            while n > 0: run(min(n, 30), k + ':' + v); n -= 30
    br.close()
json.dump({'rows': rows, 'errs': errs}, open(out, 'w'))
# summary per part of the run
from collections import defaultdict
G = defaultdict(list)
for x in rows: G[x['tag']].append(x)
def pct(xs, p): xs = sorted(xs); return xs[min(len(xs) - 1, int(len(xs) * p))]
print(f"{'part':18s} frames  bend p95/max   turn p95/max (deg/s)   acc p95/max   self min   frames bend>40")
for k, xs in G.items():
    print(f"{k:18s} {len(xs):5d}  {pct([x['bend'] for x in xs], .95):5.0f}/{max(x['bend'] for x in xs):4.0f}   {pct([x['turn'] for x in xs], .95):6.0f}/{max(x['turn'] for x in xs):6.0f}        {pct([x['acc'] for x in xs], .95):6.0f}/{max(x['acc'] for x in xs):6.0f}   {min(x['self'] for x in xs):6.2f}   {sum(1 for x in xs if x['bend'] > 40)}")
A = rows
print(f"{'ALL':18s} {len(A):5d}  {pct([x['bend'] for x in A], .95):5.0f}/{max(x['bend'] for x in A):4.0f}   {pct([x['turn'] for x in A], .95):6.0f}/{max(x['turn'] for x in A):6.0f}        {pct([x['acc'] for x in A], .95):6.0f}/{max(x['acc'] for x in A):6.0f}   {min(x['self'] for x in A):6.2f}   {sum(1 for x in A if x['bend'] > 40)}")
print('errors', errs[:3])
