"""Frame time while Showdown spells play, for a before/after comparison on the same machine (tools/bots, 28 Nov 2026).
  python3 tools/bots/sd-perf.py [--port 8812] [--spells glitch-blade,electro-storm,void-sphere,kernel-panic] [--secs 5]
Opens #/duel/showdown/watch at 1280x720, pauses the match, plays each spell through scene.exchange in real time and
records the time between drawn frames. Prints the median and 95th percentile per spell and overall, and the time spent
in DuelSpellFx.update when the build has it.
"""
import argparse, json
from playwright.sync_api import sync_playwright
ap = argparse.ArgumentParser(); ap.add_argument('--port', type=int, default=8812)
ap.add_argument('--spells', default='glitch-blade,electro-storm,void-sphere,kernel-panic'); ap.add_argument('--secs', type=float, default=5)
a = ap.parse_args()
INIT = "try { localStorage.setItem('wpm-skip-intro','1'); localStorage.setItem('wpm-fell-in','1'); localStorage.setItem('wpm-boss-trained','1'); } catch (e) {} window.__fullQuality = true;"
RUN = """async ([id, secs]) => {
  const im = _sd.scene()._impl(), sx = im.sx && im.sx();
  let up = [];
  if (sx && !sx.__wrapped) { const f = sx.update; sx.update = dt => { const t = performance.now(); f(dt); window.__sxT && window.__sxT.push(performance.now() - t); }; sx.__wrapped = true; }
  window.__sxT = up;
  im.exchange([{ from: 0, to: 1, kind: 'spell', spell: id, fizzled: false, words: 0, tier: 0, dmg: ShowdownRules.spellDamage(id, 1), crit: false, dodged: false, chance: 0 }], { acc: [1, 1], onLand() {}, onDone() {} });
  const d = []; let last = performance.now(); const end = last + secs * 1000;
  await new Promise(res => { const f = () => { const n = performance.now(); d.push(n - last); last = n; if (n < end) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
  return { d, up };
}"""
q = lambda v, k: sorted(v)[int(k * (len(v) - 1))] if v else 0
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    ctx = b.new_context(viewport={'width': 1280, 'height': 720}, bypass_csp=True); ctx.add_init_script(INIT)
    pg = ctx.new_page(); pg.set_default_timeout(240000)
    pg.goto(f'http://127.0.0.1:{a.port}/index.html#/duel/showdown/watch')
    pg.wait_for_function("window._sd && window._sd.m() && window._sd.m().phase === 'type'", timeout=240000)
    pg.evaluate("() => { const m = _sd.m(); m.phase = 'paused'; }")   # the bots stop typing; the arena keeps drawing
    pg.wait_for_timeout(3000)
    allf, allu = [], []
    for sid in a.spells.split(','):
        r = pg.evaluate(RUN, [sid, a.secs]); allf += r['d'][2:]; allu += r['up']
        print(f"{sid:15s} frames {len(r['d']):4d}  median {q(r['d'], .5):6.1f} ms  p95 {q(r['d'], .95):6.1f} ms  spellfx update median {q(r['up'], .5):.2f} ms p95 {q(r['up'], .95):.2f} ms", flush=True)
        pg.wait_for_timeout(1500)
    print(f"{'all':15s} frames {len(allf):4d}  median {q(allf, .5):6.1f} ms  p95 {q(allf, .95):6.1f} ms  spellfx update median {q(allu, .5):.2f} ms p95 {q(allu, .95):.2f} ms")
    b.close()
