"""Raid helper checks in headless Chrome: an Outbreak fight with simulated operators, stills, a frame bench.

python3 tools/raid/shots.py <boss> <out_dir> [options]
  --ops 4                operators in the fight (you plus ops-1 simulated ones)
  --size 1600x900        viewport
  --port 8807            the worktree's server
  --secs 40              how long to play
  --every 4              seconds between stills
  --wpm 90               the typing bot's speed (Superboss outbreaks; Boss Rush types the stack itself)
  --slow 1               slow the page clock by this factor (stills of fast moments)
  --bench                frame time, draw calls and triangles once the fight is going (Superboss outbreaks)
  --js "code"            run in the page once the fight is going (e.g. RaidHelp hooks)
  --at "t:code;t:code"   run code at fight seconds
Writes NNN_<t>.png and log.json, prints the bench and the page errors.
"""
import argparse, json, os, time
from playwright.sync_api import sync_playwright

p = argparse.ArgumentParser()
p.add_argument('boss'); p.add_argument('out')
p.add_argument('--ops', type=int, default=4); p.add_argument('--size', default='1600x900')
p.add_argument('--port', type=int, default=8807); p.add_argument('--secs', type=float, default=40)
p.add_argument('--every', type=float, default=4); p.add_argument('--wpm', type=int, default=90)
p.add_argument('--slow', type=float, default=1); p.add_argument('--bench', action='store_true')
p.add_argument('--js', default=''); p.add_argument('--at', default='')
p.add_argument('--start', type=float, default=0, help='first still at this fight second')
p.add_argument('--shotjs', default='', help='code whose truthy result triggers an extra still (checked every 0.1 s)')
a = p.parse_args()
W, H = map(int, a.size.split('x'))
os.makedirs(a.out, exist_ok=True)
base = f'http://127.0.0.1:{a.port}/index.html'
INIT = ("try { for (const k of ['wpm-skip-intro','wpm-fell-in','wpm-boss-trained','buddy-met']) localStorage.setItem(k,'1'); } catch (e) {}"
        " window.__sbFull = true; window.__wbFull = true;")
if a.slow != 1:
    INIT += f"""
(() => {{ const K = {a.slow}; const pn = performance.now.bind(performance), dn = Date.now, p0 = pn(), d0 = dn();
  performance.now = () => p0 + (pn() - p0) / K; Date.now = () => Math.round(d0 + (dn() - d0) / K);
  const st = window.setTimeout, si = window.setInterval, raf = window.requestAnimationFrame;
  window.setTimeout = (f, ms, ...x) => st(f, (ms || 0) * K, ...x); window.setInterval = (f, ms, ...x) => si(f, (ms || 0) * K, ...x);
  window.requestAnimationFrame = f => raf(() => f(performance.now())); }})();"""
ats = [(float(x.split(':', 1)[0]), x.split(':', 1)[1]) for x in a.at.split(';') if x.strip()]

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'])
    ctx = b.new_context(viewport={'width': W, 'height': H}, bypass_csp=True)
    ctx.add_init_script(INIT)
    page = ctx.new_page(); errs = []
    page.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
    page.on('console', lambda m: errs.append('console: ' + m.text) if m.type == 'error' else None)
    page.goto(base + '#/outbreaks')
    page.wait_for_function('window._ob', timeout=60000)
    page.evaluate(f'_ob.clear(); _ob.wpm({a.wpm})')
    gid = page.evaluate(f"_ob.spawn('{a.boss}', null, {a.ops - 1}, 1)")
    page.evaluate(f"location.hash = '#/outbreak/' + encodeURIComponent({json.dumps(gid)})")
    page.wait_for_function('window._ob && _ob.state() && (_ob.state().kind === "rush" || window.__sbLast)', timeout=90000)
    kind = page.evaluate('_ob.state().kind')
    page.evaluate("document.querySelectorAll('.buddy').forEach(b => b.remove())")
    time.sleep(3 * a.slow)
    if kind == 'sb':
        page.evaluate('_ob.begin()'); time.sleep(4.5 * a.slow)
        page.evaluate(f'_ob.bot && _ob.bot({a.wpm})')
    else:
        page.wait_for_function('window._rush && _rush.state()', timeout=60000)
        # Boss Rush: types the counter words and the stack for you, a word at a time at about a.wpm
        page.evaluate(f"""(() => {{ const ms = 60000 / ({a.wpm} * 5); let next = 0;
          window.__rushTyper = setInterval(() => {{ if (window._rush && _rush.spx && _rush.spx() && /Esc skips/.test(document.querySelector('.rush') ? document.querySelector('.rush').innerText : '')) {{ document.dispatchEvent(new KeyboardEvent('keydown', {{ key: 'Escape', bubbles: true }})); window.dispatchEvent(new KeyboardEvent('keydown', {{ key: 'Escape', bubbles: true }})); return; }}
            if (!window._rush || !_rush.state() || performance.now() < next) return; const c = _rush.chips().find(x => x.kind !== 'stack' && x.word); const w = c ? c.word : (_rush.stack()[0] || ''); if (!w) return;
            _rush.type(w); next = performance.now() + (w.length + 1) * ms; }}, 30); }})()""")
    if a.js: page.evaluate(a.js)
    log = []; bench = None
    t0 = time.time(); n = 0; nxt = a.start; sent = set(); lastShot = -9
    while (time.time() - t0) / a.slow < a.secs:
        el = (time.time() - t0) / a.slow
        for i, (at, code) in enumerate(ats):
            if i not in sent and el >= at:
                sent.add(i)
                try: page.evaluate(code)
                except Exception as e: errs.append(f'at {at}: {e}')
        if a.bench and bench is None and el > 6:
            if kind == 'sb': bench = page.evaluate('(() => { const sc = window.__sbLast; sc.pause(true); const r = sc.bench(8); sc.pause(false); return r; })()')
            else: bench = page.evaluate('(() => { const r = window._rush && _rush.bench ? _rush.bench() : null; return r; })()')
        extra = False
        if a.shotjs and el - lastShot > 1.2:
            try: extra = bool(page.evaluate(a.shotjs))
            except Exception: extra = False
        if el >= nxt or extra:
            if not extra: nxt += a.every
            else: lastShot = el
            st = page.evaluate("(() => { const s = _ob.state(); let i = null; try { i = window.RaidHelp && RaidHelp.last ? RaidHelp.last.info() : null; } catch (e) {} return { n: s && s.n, my: s && s.my, raid: i }; })()")
            page.screenshot(path=os.path.join(a.out, f'{n:03d}_{el:05.1f}{"_x" if extra else ""}.png')); n += 1
            log.append({'t': round(el, 1), **(st or {})})
        time.sleep(0.1)
    json.dump({'bench': bench, 'log': log, 'errors': errs[:40]}, open(os.path.join(a.out, 'log.json'), 'w'), indent=1)
    print('kind', kind, 'stills', n, 'bench', bench)
    print('errors', len(errs)); [print(' ', e[:300]) for e in errs[:12]]
    b.close()
