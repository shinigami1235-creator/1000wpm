"""Plays whole duels in headless Chrome and reports page errors (tools/bots, 28 Nov 2026).
  python3 tools/bots/sd-matches.py OUT [--port 8812] [--size 1920x940] [--modes quick,art,watch,clash]
Showdown quick and art: you type through window._sd.key at about 150 wpm with a typo now and then, and each round is
cut short (window._sd.skip) once 8 words are in, so the spell word is reached and the matches stay short. watch: two
bots. clash: Clash's watch mode for 60 s. Saves OUT/<mode>_<size>_spell.png (a frame while a spell plays, when one
did), OUT/<mode>_<size>_end.png and OUT/report.json with errors, rounds, spells cast and how long each exchange took.
"""
import argparse, json, os, time
from playwright.sync_api import sync_playwright
ap = argparse.ArgumentParser(); ap.add_argument('out'); ap.add_argument('--port', type=int, default=8812)
ap.add_argument('--size', default='1920x940'); ap.add_argument('--modes', default='quick,art,watch,clash')
a = ap.parse_args(); W, H = map(int, a.size.split('x')); os.makedirs(a.out, exist_ok=True)
INIT = "try { localStorage.setItem('wpm-skip-intro','1'); localStorage.setItem('wpm-fell-in','1'); localStorage.setItem('wpm-boss-trained','1'); localStorage.setItem('buddy-met','1'); } catch (e) {} window.__fullQuality = true;"
# the player's hands: one key every 70 ms, a typo about one key in 40 (fixed at once with a backspace)
TYPER = """() => { if (window.__typer) return; window.__typer = setInterval(() => {
  const sd = window._sd; if (!sd || !sd.m()) return; const m = sd.m(); if (m.phase !== 'type') { window.__wordsIn = 0; return; }
  const s = m.sides[0], w = sd.cur(0); if (w == null) return;
  if (s.idx >= 8 && !window.__cut) { window.__cut = true; setTimeout(() => { window.__cut = false; sd.skip(); }, 1200); }
  if (s.typed !== w.slice(0, s.typed.length)) { sd.key('Backspace'); return; }
  if (s.typed === w) { sd.key(' '); return; }
  if (Math.random() < 0.025) { sd.key('q'); return; }
  sd.key(w[s.typed.length]); }, 70); }"""
report = {}
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'])
    for mode in a.modes.split(','):
        ctx = b.new_context(viewport={'width': W, 'height': H}, bypass_csp=True); ctx.add_init_script(INIT)
        pg = ctx.new_page(); pg.set_default_timeout(120000); errs = []
        pg.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
        pg.on('console', lambda m: errs.append('console: ' + m.text) if m.type == 'error' else None)
        tag = f'{mode}_{W}x{H}'; t0 = time.time(); r = {'mode': mode}
        if mode == 'clash':
            pg.goto(f'http://127.0.0.1:{a.port}/index.html#/duel/watch'); time.sleep(60)
            pg.screenshot(path=os.path.join(a.out, tag + '_end.png'))
        else:
            pg.goto(f'http://127.0.0.1:{a.port}/index.html#/duel/showdown/{mode}')
            pg.wait_for_function("window._sd && window._sd.m() && window._sd.m().phase !== 'load'", timeout=240000)
            if mode != 'watch': pg.evaluate(TYPER)
            shot = False; ex = []; last = None
            while time.time() - t0 < 900:
                st = pg.evaluate("""() => { const m = _sd.m(), im = _sd.scene()._impl(), sx = im && im.sx && im.sx();
                  return { phase: m.phase, round: m.round, ended: !!m.ended, busy: !!(sx && sx.busy()), info: sx ? sx.info().live : [], end: !document.querySelector('[data-end]').hidden }; }""")
                if st['phase'] != last:
                    if st['phase'] == 'clash': ex.append([st['round'], time.time()])
                    if last == 'clash' and ex: ex[-1].append(round(time.time() - ex[-1][1], 1))
                    last = st['phase']
                if st['busy'] and not shot:
                    time.sleep(1.2); pg.screenshot(path=os.path.join(a.out, tag + '_spell.png')); shot = True; r['spell'] = st['info']
                if st['end']: break
                time.sleep(0.25)
            pg.screenshot(path=os.path.join(a.out, tag + '_end.png'))
            r.update({'rounds': pg.evaluate('_sd.m().rounds.length'), 'ended': pg.evaluate('!!_sd.m().ended'), 'exchange_real_s': [x[2] for x in ex if len(x) > 2],
                      'spells': pg.evaluate("_sd.m().tot.map(t => t.spells)")})
        r['errors'] = list(dict.fromkeys(errs)); r['secs'] = round(time.time() - t0)
        report[tag] = r; print(tag, json.dumps(r), flush=True)
        ctx.close()
    b.close()
old = {}
pth = os.path.join(a.out, 'report.json')
if os.path.exists(pth): old = json.load(open(pth))
old.update(report); json.dump(old, open(pth, 'w'), indent=1)
