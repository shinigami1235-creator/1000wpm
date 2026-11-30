"""Live review frames of a Clash between two bots, with the choreography's numbers (tools/bots, 1 Dec 2026).
  python3 tools/bots/duel-live.py OUTDIR [--port 8800] [--skip 6] [--n 30] [--every 0.4] [--slow 0.15] [--seed N]
The page runs on a slowed clock (headless WebGL is slow). After the first round starts it waits --skip game seconds,
then saves --n page screenshots --every game seconds apart (OUTDIR/fNN.png) and OUTDIR/metrics.json:
  moves      how often each move played, per side
  theta      how far round the arena the pair's line turned (degrees, total and range), crossings, the floor area used
  minGap     the closest the two bots' centres came (they must stay over 2.6 apart: no clipping)
  both%      frames with both bots inside the camera's frame (the camera probe), and the shots the director cut to
Wrap it in `flock /home/claude/wt/render.lock`. --seed pins the simulated match (Math.random) so rounds compare.
"""
import argparse, json, os, time
from playwright.sync_api import sync_playwright
ap = argparse.ArgumentParser(); ap.add_argument('out'); ap.add_argument('--port', default='8800'); ap.add_argument('--skip', type=float, default=6)
ap.add_argument('--n', type=int, default=30); ap.add_argument('--every', type=float, default=0.4); ap.add_argument('--slow', type=float, default=0.15)
ap.add_argument('--seed', type=int, default=7); ap.add_argument('--size', default='1280x720')
a = ap.parse_args(); W, H = map(int, a.size.split('x')); os.makedirs(a.out, exist_ok=True); S = a.slow
INIT = """(() => { const S = %s, p0 = performance.now(), d0 = Date.now(), pn = performance.now.bind(performance), dn = Date.now;
  performance.now = () => p0 + (pn() - p0) * S; Date.now = () => d0 + (dn() - d0) * S;
  const st = window.setTimeout, si = window.setInterval, raf = window.requestAnimationFrame;
  window.setTimeout = (f, ms, ...x) => st(f, (ms || 0) / S, ...x); window.setInterval = (f, ms, ...x) => si(f, (ms || 0) / S, ...x);
  window.requestAnimationFrame = cb => raf(() => cb(performance.now()));
  let s = %d >>> 0; Math.random = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  try { localStorage.setItem('wpm-skip-intro','1'); localStorage.setItem('wpm-fell-in','1'); localStorage.setItem('wpm-boss-trained','1'); localStorage.setItem('buddy-met','1'); } catch (e) {}
  window.__fullQuality = true; window.__camProbe = true; window.__camLog = []; })();""" % (S, a.seed)
HOOK = """() => { const im = _duel.scene()._impl(), k = im.kit(); if (!k || k.__logged) return; k.__logged = true;
  const L = window.__mv = { moves: [{}, {}], hurts: {}, th: [], min: 99, mids: [], cross: 0 };
  const p = k.play.bind(k), h = k.hurt.bind(k), c = k.cross.bind(k);
  k.play = (s, n, o) => { L.moves[s][n] = (L.moves[s][n] || 0) + 1; return p(s, n, o); };
  k.hurt = (s, n, o) => { L.hurts[n] = (L.hurts[n] || 0) + 1; return h(s, n, o); };
  k.cross = len => { L.cross++; return c(len); };
  const u = k.update.bind(k);
  k.update = dt => { u(dt); const f = k.fighters; const d = Math.hypot(f[0].pos.x - f[1].pos.x, f[0].pos.z - f[1].pos.z); if (d < L.min) L.min = d;
    L.th.push(k.stage.th); if (L.th.length % 10 === 0) L.mids.push([+k.stage.mid.x.toFixed(2), +k.stage.mid.z.toFixed(2)]); };
}"""
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    ctx = b.new_context(viewport={'width': W, 'height': H}, bypass_csp=True); ctx.add_init_script(INIT)
    pg = ctx.new_page(); pg.set_default_timeout(900000); errs = []
    pg.on('pageerror', lambda e: errs.append('pageerror ' + str(e)))
    pg.on('console', lambda m: errs.append('console ' + m.text) if m.type == 'error' else None)
    pg.goto(f'http://127.0.0.1:{a.port}/index.html#/duel/watch')
    pg.wait_for_function("window._duel && window._duel.scene() && window._duel.scene().info() && !window._duel.scene().info().warming && !document.querySelector('[data-load]')", timeout=900000)
    pg.evaluate(HOOK)
    pg.wait_for_function("(() => { const c = document.querySelector('[data-round]'); return c && /Round/.test(c.textContent); })()", timeout=900000)
    g0 = pg.evaluate('performance.now()')
    pg.evaluate('() => { window.__camLog = []; }')
    due = g0 + a.skip * 1000
    for n in range(a.n):
        while pg.evaluate('performance.now()') < due: time.sleep(0.05)
        pg.screenshot(path=os.path.join(a.out, f'f{n:02d}.png'))
        due += a.every * 1000
    L = pg.evaluate('window.__mv'); C = pg.evaluate('window.__camLog')
    th = L.pop('th'); mids = L.pop('mids')
    import math
    rng = (max(th) - min(th)) * 180 / math.pi if th else 0
    tot = sum(abs(th[i] - th[i - 1]) for i in range(1, len(th))) * 180 / math.pi
    shots = {}
    for e in C: shots[e['shot']] = shots.get(e['shot'], 0) + 1
    m = { **L, 'thetaRangeDeg': round(rng), 'thetaTurnedDeg': round(tot), 'midSpread': [round(min(x for x, _ in mids), 1), round(max(x for x, _ in mids), 1), round(min(z for _, z in mids), 1), round(max(z for _, z in mids), 1)] if mids else None,
          'minGap': round(L['min'], 2), 'both%': round(100 * sum(1 for e in C if e['both']) / max(1, len(C)), 1), 'shots': shots, 'frames': len(C), 'errors': errs[:10] }
    json.dump(m, open(os.path.join(a.out, 'metrics.json'), 'w'), indent=1); print(json.dumps(m))
    b.close()
