"""Leviathan head-to-body clearance through every attack's hand-over back to the swim (29 Nov 2026 fix).
python3 tools/superboss/lev_clearance.py <port> <out.json> [shots_dir]
Plays a windup and then block, blockFail or cancel for the lunge, breach and tail sweep in a paused scene,
steps the scene clock at 60 fps and records model.clearance() each frame: the smallest gap in world units
between the skull's points and body segments 3 to 27 (below 0 they overlap). REPS=2 starts each case at
two places on the swim loop; SHOTS=breach-blockFail:0:330,... saves a side close-up of the head there."""
import json, sys, time, os
from playwright.sync_api import sync_playwright
port = int(sys.argv[1]); out = sys.argv[2]; shots = sys.argv[3] if len(sys.argv) > 3 else None
INIT = "try { localStorage.setItem('wpm-skip-intro','1'); localStorage.setItem('wpm-fell-in','1'); localStorage.setItem('wpm-boss-trained','1'); localStorage.setItem('buddy-met','1'); } catch (e) {}"
CASES = [(k, how) for k in ['lunge', 'breach', 'sweep'] for how in ['block', 'blockFail', 'cancel']]
if os.environ.get('CASES'): CASES = [tuple(c.split(':')[:2]) for c in os.environ['CASES'].split(',')]
REPS = int(os.environ.get('REPS', '2'))
SH = {}
for x in filter(None, os.environ.get('SHOTS', '').split(',')):
    k, r, f = x.split(':'); SH.setdefault((k, int(r)), []).append(int(f))
res = {}
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    ctx = b.new_context(viewport={'width': 960 if SH else 320, 'height': 540 if SH else 180}, bypass_csp=True); ctx.add_init_script(INIT)
    page = ctx.new_page(); errs = []
    page.on('pageerror', lambda e: errs.append(str(e)))
    page.goto(f'http://127.0.0.1:{port}/index.html#/superboss/stream/leviathan/typemaster')
    page.wait_for_function('window._sb && _sb.model() && _sb.model().clearance', timeout=180000)
    page.add_style_tag(content='.sbhide .sb-stage *:not(canvas) { visibility: hidden !important; } .sbhide .sb-stage canvas { visibility: visible !important; } .buddy { display: none !important; }')
    page.evaluate("_sb.streamer(true); document.documentElement.classList.add('sbhide'); _sb.pause(true)")
    page.evaluate("_sb.arena().scene.step(2, 30)")
    for rep in range(REPS):
        for ci, (kind, how) in enumerate(CASES):
            key = f'{kind}-{how}'
            page.evaluate(f"_sb.arena().scene.step({1.3 + rep * 2.9}, 30)")
            win = 4.3 if kind == 'burrow' else 2.8 if kind in ('breach', 'coil') else 2.2
            ph = {'lunge': 1, 'breach': 2, 'sweep': 3, 'coil': 2, 'burrow': 2}[kind]
            frames = SH.get((key, rep), [])
            page.evaluate("window.__rows = []")
            js_rec = """(tag) => { const m = _sb.model(), c = m.clearance(), i = m.info(); __rows.push({ tag, min: c.min, seg: c.seg, atk: i.atk, head: i.head }); }"""
            page.evaluate(f"window.__rec = {js_rec}")
            pre = round(win * 0.92 * 60); total = pre + round(60 * 3.4)
            page.evaluate(f"_sb.arena().scene.event('windup', {{ kind: '{kind}', ms: {int(win * 1000)}, dive: 1500 }})")
            done = 0
            def run_to(n):
                global done
                if n > done:
                    page.evaluate(f"""(() => {{ const sc = _sb.arena().scene; for (let k = {done}; k < {n}; k++) {{ if (k === {pre}) sc.event('{how}', {{ attack: '{kind}' }}); sc.step(1/60, 60); __rec(k < {pre} ? 'wind' : 'after'); }} }})()""")
                    done = n
            for f in sorted(frames):
                run_to(f)
                page.evaluate("(() => { const m = _sb.model(), I = m.info(), h = I.head, bb = I.head.map((x, i) => x - I.mouth[i]), bl = Math.hypot(...bb), b = bb.map(x => x / bl); const sx = -b[2], sz = b[0], L = Math.hypot(sx, sz) || 1; const k = (sx * (30 - h[0]) + sz * (40 - h[2])) > 0 ? 1 : -1; _sb.cam([h[0] + k * sx / L * 26 + b[0] * 6, h[1] + 7, h[2] + k * sz / L * 26 + b[2] * 6], [h[0] + b[0] * 6, h[1] - 1, h[2] + b[2] * 6], 42); _sb.arena().scene.step(1/600, 600); })()")
                row = page.evaluate("__rows[__rows.length - 1]")
                page.screenshot(path=f'{shots}/{key}_r{rep}_f{f}.png')
                page.evaluate("_sb.cam(null)")
                print('shot', key, rep, f, row['min'], row['seg'])
            run_to(total)
            r = page.evaluate("__rows")
            res[f'{key}#{rep}'] = r
            bad = [x for x in r if x['min'] < 0]
            worst = min(r, key=lambda x: x['min'])
            print(f"{key:18s} rep {rep} frames {len(r)}  overlapping {len(bad):3d}  worst {worst['min']:6.2f} at seg {worst['seg']} ({worst['tag']}, frame {r.index(worst)})", flush=True)
    json.dump({'res': res, 'errs': errs}, open(out, 'w'))
    print('errors', errs[:5])
    b.close()
