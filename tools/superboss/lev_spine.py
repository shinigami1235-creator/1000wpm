"""Packet Leviathan spine check (5 Dec 2026, Gid: "bumping on to each other and fusing", "not as smooth as i like").
python3 tools/superboss/lev_spine.py <port> <out.json> [shots_dir]
Plays the swim and each attack in a paused scene, steps it at 60 fps and measures the body every frame from model.body():
  bend     the largest bend at one joint (degrees)
  over     how far any joint bends past its own limit (degrees; 0 is clean)
  shell    how deep any point of one plate's shell goes into another plate two or more segments away (world units;
           0 is clean, below 0 the armour passes through itself: the fusing). fused % counts frames deeper than 0.15
  stretch  the most any joint is stretched or squeezed against its rest length (per cent)
  turn     the fastest a segment's direction turns (degrees per second, p95)
  acc      the largest acceleration of a segment centre (units per second squared, p95)
The first 9 frames of every batch are left out of turn and acc (a real animation frame runs between batches and the
body settles from it); each part of the run is one batch.
OLD=1 runs the old rope (window.__levOldSpine) for the before numbers. SEQ and SHOTS as in lev_smooth.py."""
import json, math, os, sys, time
from playwright.sync_api import sync_playwright
port = int(sys.argv[1]); out = sys.argv[2]; shots = sys.argv[3] if len(sys.argv) > 3 else None
OLD = os.environ.get('OLD') == '1'
INIT = ("try { for (const k of ['wpm-skip-intro','wpm-fell-in','wpm-boss-trained','buddy-met']) localStorage.setItem(k,'1'); } catch (e) {} window.__sbFull = true;"
        + (" window.__levOldSpine = true;" if OLD else ""))
SEQ = os.environ.get('SEQ', 'swim:8,lunge:block,swim:3,breach:blockFail,swim:3,sweep:block,swim:3,coil:blockFail,swim:3,burrow:blockFail,swim:3,lunge:blockFail,swim:5')
SHOTS = [float(x) for x in os.environ.get('SHOTS', '').split(',') if x]
WIN = {'lunge': 2.2, 'breach': 2.8, 'sweep': 2.2, 'coil': 2.8, 'burrow': 4.3}
JS = "n => { const sc = _sb.arena().scene, m = _sb.model(), R = []; for (let k = 0; k < n; k++) { sc.step(1 / 60, 60); R.push(m.body()); } return R; }"
sub = lambda a, b: [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
dot = lambda a, b: a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
def ang(a, b):
    la = math.sqrt(dot(a, a)) or 1; lb = math.sqrt(dot(b, b)) or 1
    return math.degrees(math.acos(max(-1, min(1, dot(a, b) / la / lb))))
def segdist(p1, q1, p2, q2):
    d1 = sub(q1, p1); d2 = sub(q2, p2); r = sub(p1, p2); a = dot(d1, d1); e = dot(d2, d2); f = dot(d2, r)
    if a < 1e-9 and e < 1e-9: return math.dist(p1, p2)
    c = dot(d1, r); b = dot(d1, d2); den = a * e - b * b
    s = max(0, min(1, (b * f - c * e) / den)) if den > 1e-9 else 0
    t = (b * s + f) / e if e > 1e-9 else 0
    if t < 0: t = 0; s = max(0, min(1, -c / a)) if a > 1e-9 else 0
    elif t > 1: t = 1; s = max(0, min(1, (b - c) / a)) if a > 1e-9 else 0
    c1 = [p1[k] + d1[k] * s for k in range(3)]; c2 = [p2[k] + d2[k] * t for k in range(3)]
    return math.dist(c1, c2)
rows = []; prev = prev2 = None; t = 0.0
with sync_playwright() as pw:
    br = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    ctx = br.new_context(viewport={'width': 1280 if shots else 320, 'height': 720 if shots else 180}, bypass_csp=True); ctx.add_init_script(INIT)
    page = ctx.new_page(); errs = []; page.on('pageerror', lambda e: errs.append(str(e)))
    page.goto(f'http://127.0.0.1:{port}/index.html#/superboss/stream/leviathan/typemaster')
    page.wait_for_function('window._sb && _sb.model() && _sb.model().body', timeout=180000)
    page.add_style_tag(content='.buddy { display: none !important; }')
    page.evaluate("_sb.streamer(true); _sb.start()"); time.sleep(5); page.evaluate("_sb.phase(2)"); time.sleep(2.5)
    page.evaluate("_sb.hold(true); _sb.pause(true)")
    shots_left = sorted(SHOTS)
    def run(n, tag):
        global prev, prev2, t
        R = page.evaluate(JS, n)
        for k, b in enumerate(R):
            t += 1 / 60
            q = b['q']; r = b['r']; n2 = len(q)
            pl = b.get('pl') or [math.dist(q[i], q[i - 1]) * 1.2 for i in range(n2)]
            rest = b.get('rest') or [0] * n2
            lim = b.get('bendj') or [40 * math.pi / 180] * n2
            dirs = [sub(q[i], q[i - 1]) for i in range(1, n2)]   # dirs[i-1]: joint i's direction
            bend = over = 0; bAt = -1
            for i in range(2, n2):
                a = ang(dirs[i - 2], dirs[i - 1]); over = max(over, a - math.degrees(lim[i]))
                if a > bend: bend = a; bAt = i
            stretch = max((abs(math.dist(q[i], q[i - 1]) / rest[i] - 1) * 100 if rest[i] else 0) for i in range(1, n2))
            # plate axes: centre +- half the plate along the joint direction (old rope: the mesh spans ~1.23 x the gap)
            ends = []
            for i in range(1, n2):
                d = dirs[i - 1]; L = math.sqrt(dot(d, d)) or 1; u = [x / L for x in d]
                h = (pl[i] * 0.5) if b.get('pl') else L * 0.61
                ends.append(([q[i][k] - u[k] * h for k in range(3)], [q[i][k] + u[k] * h for k in range(3)]))
            # the shell: points on each plate (centre, rims at its middle and ends) tested against every plate two or more
            # away, each a solid that narrows from its radius at the middle to 0.62 of it at the ends; shell is minus the
            # deepest any point goes in (0 when clear)
            zs = b.get('z') or [[0, 1, 0]] * n2
            def frame(i):
                d = dirs[i - 1]; L = math.sqrt(dot(d, d)) or 1; u = [x / L for x in d]
                z = zs[i]; zz = [z[k] - u[k] * dot(z, u) for k in range(3)]; lz = math.sqrt(dot(zz, zz)) or 1; zz = [x / lz for x in zz]
                xx = [u[1] * zz[2] - u[2] * zz[1], u[2] * zz[0] - u[0] * zz[2], u[0] * zz[1] - u[1] * zz[0]]
                return u, xx, zz
            F = {i: frame(i) for i in range(1, n2)}
            def pts(i):
                u, xx, zz = F[i]; h = pl[i] * 0.5 if b.get('pl') else math.dist(q[i], q[i - 1]) * 0.61
                out = []
                for e, rk in [(0, 1.0), (-1, 0.62), (1, 0.62)]:
                    for cx, cz in [(0, 1), (0, -1), (1, 0), (-1, 0), (0.7, 0.7), (-0.7, 0.7), (0.7, -0.7), (-0.7, -0.7)]:
                        out.append([q[i][k] + u[k] * h * e + (xx[k] * cx + zz[k] * cz) * r[i] * rk for k in range(3)])
                return out, h
            P = {i: pts(i) for i in range(1, n2)}
            shell = 0; sAt = None
            for i in range(1, n2):
                u, _, _ = F[i]; h = P[i][1]
                for j in range(1, n2):
                    if abs(i - j) < 2 or math.dist(q[i], q[j]) > r[i] + r[j] + h + 6: continue
                    for p in P[j][0]:
                        c = sub(p, q[i]); al = dot(c, u)
                        if abs(al) > h: continue
                        rad = math.sqrt(max(0, dot(c, c) - al * al)); R = r[i] * (1 - 0.38 * min(1, abs(al) / h) ** 2)
                        if rad < R and rad - R < shell: shell = rad - R; sAt = (i, j)
            turn = acc = None
            tAt = None
            if prev and k > 8:
                tl = [ang(dirs[i], prev['d'][i]) for i in range(len(dirs))]; turn = max(tl) * 60; tAt = tl.index(max(tl)) + 1
            if prev and prev2 and k > 9: acc = max(math.dist([2 * x for x in prev['q'][i]], [a + c for a, c in zip(q[i], prev2['q'][i])]) for i in range(1, n2)) * 3600
            rows.append({'q': [[round(x, 2) for x in v] for v in q] if os.environ.get('DUMP') else None, 't': round(t, 3), 'tag': tag, 'bAt': bAt, 'sAt': sAt, 'tAt': tAt, 'bend': round(bend, 1), 'over': round(max(0, over), 1), 'shell': round(shell, 2), 'stretch': round(stretch, 1), 'turn': turn and round(turn), 'acc': acc and round(acc)})
            prev2, prev = prev, {'q': q, 'd': dirs}
        while shots_left and shots and t >= shots_left[0]:
            page.screenshot(path=f'{shots}/spine_{shots_left[0]:05.1f}.png'); shots_left.pop(0)
    for item in SEQ.split(','):
        kk, v = item.split(':')
        if kk == 'swim':
            n = round(float(v) * 60)
            while n > 0: run(min(n, 600), 'swim'); n -= 600
        else:
            w = WIN[kk]; pre = round(w * 0.92 * 60); dv = ", dive: 1500" if kk == 'burrow' else ""
            page.evaluate(f"_sb.arena().scene.event('windup', {{ kind: '{kk}', ms: {int(w * 1000)}, attack: '{kk}'{dv} }})")
            n = pre
            while n > 0: run(min(n, 600), kk + ':wind'); n -= 600
            page.evaluate(f"_sb.arena().scene.event('{v}', {{ attack: '{kk}' }})")
            n = round(2.6 * 60)
            while n > 0: run(min(n, 600), kk + ':' + v); n -= 600
    br.close()
json.dump({'rows': rows, 'errs': errs}, open(out, 'w'))
from collections import defaultdict
G = defaultdict(list)
for x in rows: G[x['tag'].split(':')[0] if x['tag'] != 'swim' else 'swim'].append(x); G['ALL'].append(x)
p95 = lambda v: sorted(v)[int(len(v) * 0.95)] if v else 0
print(f"{'part':10s} {'frames':>6s} {'bend p95/max':>13s} {'over max':>8s} {'shell min':>9s} {'fused %':>7s} {'stretch max':>11s} {'turn p95':>8s} {'acc p95':>8s}")
for k, v in G.items():
    tu = [x['turn'] for x in v if x['turn'] is not None]; ac = [x['acc'] for x in v if x['acc'] is not None]
    print(f"{k:10s} {len(v):6d} {p95([x['bend'] for x in v]):6.0f}/{max(x['bend'] for x in v):5.0f} {max(x['over'] for x in v):8.1f} {min(x['shell'] for x in v):9.2f} {100 * sum(x['shell'] < -0.15 for x in v) / len(v):7.1f} {max(x['stretch'] for x in v):11.1f} {p95(tu):8.0f} {p95(ac):8.0f}")
print('errors', errs[:3])
