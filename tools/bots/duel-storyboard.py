"""Storyboard stills of Clash's choreography (js/app/combat/moves.js), from the real duel page (tools/bots, 1 Dec 2026).
  python3 tools/bots/duel-storyboard.py OUTDIR [--port 8800] [--only circle,combo1] [--size 1280x720]
Opens #/duel/watch with the simulated bots slowed to a crawl, mutes the match's events, holds the scene clock and steps
it by hand (1/60 s a step), places the pair on the stage and plays moves through the kit, then saves a page screenshot
per shot as OUTDIR/NN_name.png. Wrap a full run in `flock /home/claude/wt/render.lock`.
"""
import argparse, os, time, json
from playwright.sync_api import sync_playwright
ap = argparse.ArgumentParser(); ap.add_argument('out'); ap.add_argument('--port', default='8800'); ap.add_argument('--only', default=''); ap.add_argument('--size', default='1280x720'); ap.add_argument('--js', default='', help='a custom shot: name=JS body')
a = ap.parse_args(); W, H = map(int, a.size.split('x')); os.makedirs(a.out, exist_ok=True)
INIT = """try { localStorage.setItem('wpm-skip-intro','1'); localStorage.setItem('wpm-fell-in','1'); localStorage.setItem('wpm-boss-trained','1'); localStorage.setItem('buddy-met','1'); } catch (e) {}
window.__fullQuality = true; window.__netTest = { botWpm: 1 };"""
HELP = r"""() => { window.SB = (() => {
  const im = () => _duel.scene()._impl(), kit = () => im().kit(), kd = () => im().kdir();
  const next = f0 => new Promise(r => { const c = () => (im()._frames() > f0 ? r() : requestAnimationFrame(c)); c(); });
  async function step(n, dt = 1 / 60) { for (let i = 0; i < n; i++) { const f0 = im()._frames(); im()._step(dt); await next(f0); } }
  // step until side's move reaches phase p (0 start, 1 contact, 2 end)
  async function until(side, p, max = 240) { for (let i = 0; i < max && kit().phaseOf(side) >= 0 && kit().phaseOf(side) < p; i++) await step(1); }
  function place(th, mx, mz, sep) {
    const k = kit(); k.clear(); kd().reset();
    k.setTheta(th); k.stage.mid.set(mx, 0, mz); k.stage.midT.set(mx, 0, mz); k.stage.sep = sep; k.stage.sepK = (sep - 3) / 5.6; k.stage.om = k.stage.omT = 0; k.stage.cross = null;
  }
  async function cam(az, settle = 4) { im()._camOv(null); im()._camAz(az); const d = im().director(); if (d) d.reset(); await step(settle); }
  // a strike that lands on the other side with its reaction, as the director would play it
  function strike(side, move, at, power = 0.6, react = null) {
    return kit().play(side, move, { at, power, onContact: h => { kd().hurt(1 - side, { power, move }); if (react) kit().hurt(1 - side, react, { power: 1 }); } });
  }
  return { im, kit, kd, step, until, place, cam, strike };
})(); }"""
# Each shot: a name and an async JS body using SB. The camera's home side is camAz (pi/2: from +z, the start view).
SHOTS = [
  ('circle', """SB.place(0.55, 0, 0.5, 6.2); await SB.cam(Math.PI / 2 + 0.1, 30);
     SB.kit().orbit(1.1); SB.kit().stage.om = 1.1; await SB.step(30); SB.kit().play(0, 'dash', { at: 0.3 }); await SB.step(10);"""),
  ('combo1_slash', """SB.place(0.1, 0, 0, 6.0); await SB.cam(Math.PI / 2, 30);
     SB.strike(0, 'slash', 0.34, 0.6); await SB.until(0, 1.06);"""),
  ('combo2_backslash', """SB.place(0.1, 0, 0, 6.0); await SB.cam(Math.PI / 2, 30);
     SB.strike(0, 'slash', 0.34, 0.6); await SB.until(0, 1.25); SB.strike(0, 'backslash', 0.3, 0.7); await SB.until(0, 1.08);"""),
  ('combo3_uppercut', """SB.place(0.1, 0, 0, 6.0); await SB.cam(Math.PI / 2, 30);
     SB.strike(0, 'slash', 0.34, 0.6); await SB.until(0, 1.25); SB.strike(0, 'backslash', 0.3, 0.7); await SB.until(0, 1.25);
     SB.strike(0, 'uppercut', 0.34, 0.9, 'launch'); await SB.until(0, 1.3);"""),
  ('dodge_hop', """SB.place(-0.15, 0, 0, 7.5); await SB.cam(Math.PI / 2, 30);
     SB.kit().play(1, 'bolt', { at: 0.55, power: 0.6 }); await SB.step(12); SB.kit().play(0, 'hop', { at: 0.16 }); await SB.until(1, 0.9);"""),
  ('tackle', """SB.place(0.2, 0, 0, 7.0); await SB.cam(Math.PI / 2, 30);
     SB.strike(1, 'tackle', 0.42, 1.0, 'knockback'); await SB.until(1, 1.12);"""),
  ('summon_sword', """SB.place(0, 0, 0, 7.0); await SB.cam(Math.PI / 2, 30);
     SB.kit().summon(0, 'sword'); SB.kit().fighters[0].idleW = -9; await SB.step(5);"""),
  ('summon_hammer', """SB.place(0, 0, 0, 6.5); await SB.cam(Math.PI / 2, 30);
     SB.strike(0, 'overhead', 0.6, 1.0, 'knockback'); await SB.step(14);"""),
  ('hammer_slam', """SB.place(0, 0, 0, 6.5); await SB.cam(Math.PI / 2, 30);
     SB.strike(0, 'overhead', 0.6, 1.0, 'knockback'); await SB.until(0, 1.04);"""),
  ('spell_gesture', """SB.place(-0.1, 0, 0, 7.5); await SB.cam(Math.PI / 2, 30);
     SB.im()._mute(false); const now = performance.now(); SB.im().cast(0, 'electro-storm', [800, 1180, 1560].map(x => ({ at: now + x, dmg: 5 })), Combat.spell('electro-storm').effect); SB.im()._mute(true); await SB.until(0, 0.92);"""),
  ('spell_release', """SB.place(-0.1, 0, 0, 7.5); await SB.cam(Math.PI / 2, 30);
     SB.im()._mute(false); const now = performance.now(); SB.im().cast(0, 'electro-storm', [800, 1180, 1560].map(x => ({ at: now + x, dmg: 5 })), Combat.spell('electro-storm').effect); SB.im()._mute(true); await SB.until(0, 1.2); await SB.step(16);"""),
  ('clash', """SB.place(0.05, 0, 0, 7.0); await SB.cam(Math.PI / 2, 30);
     SB.kit().play(0, 'clash', { at: 0.4, power: 0.8 }); SB.kit().play(1, 'clash', { at: 0.4, power: 0.8 }); await SB.until(0, 1.07);"""),
  ('behind', """SB.place(0.68, 0, 0, 7.0); await SB.cam(Math.PI / 2, 30);
     SB.strike(1, 'thrust', 0.36, 0.7); SB.kit().play(0, 'guard', { at: 0.36 }); await SB.until(1, 1.02);"""),
  ('beside', """SB.place(-0.55, 1.0, 0.5, 6.5); await SB.cam(Math.PI / 2, 30);
     SB.kit().play(1, 'sidestep', { at: 0.2, mirror: -1 }); await SB.step(10); SB.strike(0, 'backslash', 0.32, 0.7); await SB.until(0, 1.05);"""),
  ('volley_disc', """SB.place(0.3, 0, 0, 8.0); await SB.cam(Math.PI / 2, 30);
     SB.kit().play(0, 'disc', { at: 0.5, power: 0.6 }); SB.kit().play(1, 'volley', { at: 0.5, power: 0.6 }); await SB.until(0, 0.72);"""),
  ('wide_arena', """SB.place(0.8, -2, 1, 6.5); await SB.cam(Math.PI / 2, 10);
     SB.kit().orbit(1.2); SB.strike(0, 'slash', 0.4, 0.6); SB.im()._camOv([0, 15, 19], [0, 0, -3], 58); await SB.until(0, 1.0);"""),
]
only = set(x for x in a.only.split(',') if x)
if a.js: nm, body = a.js.split('=', 1); SHOTS.append((nm, body)); only = {nm}
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    ctx = b.new_context(viewport={'width': W, 'height': H}, bypass_csp=True); ctx.add_init_script(INIT)
    pg = ctx.new_page(); pg.set_default_timeout(300000)
    errs = []
    pg.on('pageerror', lambda e: errs.append('pageerror ' + str(e)))
    pg.on('console', lambda m: errs.append('console ' + m.text) if m.type == 'error' else None)
    pg.goto(f'http://127.0.0.1:{a.port}/index.html#/duel/watch')
    pg.wait_for_function("window._duel && window._duel.scene() && window._duel.scene().info() && !window._duel.scene().info().warming && !document.querySelector('[data-load]')", timeout=300000)
    pg.wait_for_function("(() => { const c = document.querySelector('[data-round]'); return c && /Round/.test(c.textContent); })()", timeout=120000)
    time.sleep(2.5)
    pg.evaluate(HELP)
    pg.evaluate("() => { const im = _duel.scene()._impl(); im._mute(true); im._hold(true); }")
    for n, (name, body) in enumerate(SHOTS):
        if only and name not in only: continue
        t0 = time.time()
        pg.evaluate("async () => { " + body + " }")
        pg.wait_for_timeout(150)
        path = os.path.join(a.out, f'{n:02d}_{name}.png')
        pg.screenshot(path=path)
        print(name, round(time.time() - t0, 1), 's', flush=True)
    print('fx', pg.evaluate('() => JSON.stringify(SB.kit().fx.info())'))
    print('errors', json.dumps(errs[:10]))
    b.close()
