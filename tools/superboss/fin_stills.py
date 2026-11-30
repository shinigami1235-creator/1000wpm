"""Stills and per-frame logs of a Superboss finisher on a frozen clock (30 Nov 2026).

The page runs on its own clock until the finish phrase is up; then the clock freezes and only moves when this script
steps it, one 1/30 s frame at a time, so every still lands on an exact moment however slow the software renderer is.

python3 tools/superboss/fin_stills.py <boss> <out dir> --at 0.9,2.1,4.8 [--port 8791] [--log JS] [--until 14]
  --at     real seconds after the last key of the phrase to screenshot (shot_<i>_<secs>.png)
  --log    a JS expression evaluated after every frame; the results go to <out dir>/log.json
  --until  real seconds to run (default: the last --at)
  --side   1 or -1: hold Art's bot on that side of the arena when the phrase is typed (the finisher mirrors on it)
  --cams   a JSON list of [pos, look, fov]: at each --at, also a still from each of these fixed cameras
           (cam_<i>_<k>_<secs>.png), for trying out a shot
Needs Playwright and Chrome.
"""
import argparse, json, os, time
from playwright.sync_api import sync_playwright

p = argparse.ArgumentParser()
p.add_argument('boss'); p.add_argument('out')
p.add_argument('--at', default=''); p.add_argument('--port', type=int, default=8791)
p.add_argument('--log', default=''); p.add_argument('--until', type=float, default=0)
p.add_argument('--size', default='1280x720'); p.add_argument('--fps', type=float, default=30)
p.add_argument('--dial', default='typemaster')
p.add_argument('--scene', action='store_true', help='--at and --until are finisher scene seconds, not real seconds')
p.add_argument('--side', type=int, default=0); p.add_argument('--cams', default='')
a = p.parse_args()
W, H = map(int, a.size.split('x'))
ats = sorted(float(x) for x in a.at.split(',') if x)
until = a.until or (ats[-1] if ats else 12)
os.makedirs(a.out, exist_ok=True)

CLOCK = r"""(() => {
  const pn = performance.now.bind(performance), dn = Date.now, st = window.setTimeout.bind(window), ct = window.clearTimeout.bind(window);
  const si = window.setInterval.bind(window), ci = window.clearInterval.bind(window), raf0 = window.requestAnimationFrame.bind(window), caf0 = window.cancelAnimationFrame.bind(window);
  let frozen = false, vt = 0, id = 1e7;
  const now = () => (frozen ? vt : pn());
  const d0 = dn() - pn();
  performance.now = now; Date.now = () => Math.round(d0 + now());
  const timers = new Map(), rafs = new Map();
  window.setTimeout = (f, ms, ...x) => { if (!frozen) return st(f, ms, ...x); const k = id++; timers.set(k, { at: vt + (+ms || 0), f, x }); return k; };
  window.clearTimeout = k => { if (timers.has(k)) timers.delete(k); else ct(k); };
  window.setInterval = (f, ms, ...x) => { if (!frozen) return si(f, ms, ...x); const k = id++; timers.set(k, { at: vt + Math.max(1, +ms || 0), f, x, every: Math.max(1, +ms || 0) }); return k; };
  window.clearInterval = k => { if (timers.has(k)) timers.delete(k); else ci(k); };
  window.requestAnimationFrame = cb => { if (!frozen) return raf0(() => cb(now())); const k = id++; rafs.set(k, cb); return k; };
  window.cancelAnimationFrame = k => { if (rafs.has(k)) rafs.delete(k); else caf0(k); };
  window.__vfreeze = () => { vt = pn(); frozen = true; };
  window.__adv = ms => {
    const end = vt + ms;
    for (;;) {
      let next = null;
      for (const [k, x] of timers) if (x.at <= end && (!next || x.at < next[1].at)) next = [k, x];
      if (!next) break;
      const [k, x] = next; vt = Math.max(vt, x.at);
      if (x.every) x.at += x.every; else timers.delete(k);
      try { typeof x.f === 'function' ? x.f(...x.x) : null; } catch (e) { console.error(e); }
    }
    vt = end;
    const cbs = [...rafs.values()]; rafs.clear();
    for (const cb of cbs) { try { cb(vt); } catch (e) { console.error(e); } }
  };
  try { localStorage.setItem('wpm-skip-intro','1'); localStorage.setItem('wpm-fell-in','1'); localStorage.setItem('wpm-boss-trained','1'); localStorage.setItem('buddy-met','1'); } catch (e) {}
  window.__sbFull = true;
})();"""

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    ctx = b.new_context(viewport={'width': W, 'height': H})
    ctx.add_init_script(CLOCK)
    page = ctx.new_page(); errs = []
    page.on('pageerror', lambda e: errs.append(str(e)))
    page.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    J = page.evaluate
    page.goto(f'http://127.0.0.1:{a.port}/index.html#/superboss/stream/{a.boss}/{a.dial}')
    while not J('!!window._sb'): time.sleep(0.3)
    J("document.querySelectorAll('.buddy').forEach(b => b.remove()); _sb.streamer(true)")
    time.sleep(1)
    J('_sb.start()')
    while J('_sb.state().status') != 'fight': time.sleep(0.3)
    J('_sb.bot(160)'); time.sleep(4); J('_sb.bot(0)')
    if a.side: J(f'_sb.arena().scene.bots().pin({{ x: {4 * a.side}, z: 15, lift: 2 }})'); time.sleep(1.5)
    J('_sb.finish(30000)')
    while J('_sb.state().status') != 'finish': time.sleep(0.2)
    time.sleep(0.5)
    J('__vfreeze()')
    cdp = ctx.new_cdp_session(page); cdp.send('Animation.enable'); cdp.send('Animation.setPlaybackRate', {'playbackRate': 0.02})
    J('(() => { const ph = _sb.state().finish.phrase; _sb.type(ph); })()')
    if a.side: J('__adv(16); _sb.arena().scene.bots().pin(null)')
    cams = json.loads(a.cams) if a.cams else []
    step = 1000 / a.fps
    t, i, logs = 0.0, 0, []
    nxt = list(ats)
    while t < until + 1e-6:
        J(f'__adv({step})'); t += step / 1000
        if a.scene: t = J('(() => { const f = _sb.arena().scene.finisher(); return f ? f.t : 0; })()') or 0
        if a.log: logs.append({'t': round(t, 4), 'v': J(a.log)})
        while nxt and t >= nxt[0] - 1e-6:
            s = nxt.pop(0); i += 1
            page.screenshot(path=os.path.join(a.out, f'shot_{i:02d}_{s:05.2f}.png'))
            fin = J('(() => { const f = _sb.arena().scene.finisher(); return f ? +f.t.toFixed(3) : null; })()')
            print(f'shot {i} at {s:.2f} s real, scene t {fin}')
            for k, c in enumerate(cams):
                J(f'_sb.arena().scene.cam({json.dumps(c[0])}, {json.dumps(c[1])}, {c[2] if len(c) > 2 else 42}); __adv(0)')
                page.screenshot(path=os.path.join(a.out, f'cam_{i:02d}_{k}_{s:05.2f}.png'))
            if cams: J('_sb.arena().scene.cam(null); __adv(0)')
    if a.log: json.dump(logs, open(os.path.join(a.out, 'log.json'), 'w'))
    print('errors', errs[:5])
    b.close()
