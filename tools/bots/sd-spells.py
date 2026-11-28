"""Showdown spell frames: plays each spell in the duel arena with the clock stepped by hand, so the same
moment can be captured before and after a change (tools/bots, 28 Nov 2026).

  python3 tools/bots/sd-spells.py OUT [--port 8812] [--size 1280x720] [--spells glitch-blade,cryo-lock]
      [--every 2] [--secs 3.6] [--fizzle] [--od] [--from 0]

Opens #/duel/showdown/watch, waits for the arena to warm up and round 1 to start, holds the match, then for
each spell runs scene.exchange([...one spell attack...]) and steps 1/30 s a frame. Saves OUT/<spell>/fNNN.png
every --every frames, OUT/<spell>/land.txt with the frame of the first visible hit, OUT/<spell>/impact.png
(the frame right after the first hit) and OUT/<spell>/sheet.png (a grid of the frames). Page errors go to
OUT/errors.txt.
"""
import argparse, os, sys, time
from playwright.sync_api import sync_playwright
from PIL import Image, ImageDraw, ImageFont

SPELLS = ['data-spike', 'glitch-blade', 'cryo-lock', 'electro-storm', 'packet-storm', 'neon-nova', 'system-purge',
          'void-sphere', 'kernel-panic', 'root-access']
ap = argparse.ArgumentParser()
ap.add_argument('out')
ap.add_argument('--port', type=int, default=8812)
ap.add_argument('--size', default='1280x720')
ap.add_argument('--spells', default=','.join(SPELLS))
ap.add_argument('--every', type=int, default=2)
ap.add_argument('--secs', type=float, default=0)
ap.add_argument('--fizzle', action='store_true')
ap.add_argument('--od', action='store_true')
ap.add_argument('--side', type=int, default=0, help='the caster')
ap.add_argument('--mute', action='store_true')
a = ap.parse_args()
W, H = map(int, a.size.split('x'))
os.makedirs(a.out, exist_ok=True)
try:
    font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 16)
except OSError:
    font = ImageFont.load_default()

INIT = """try { localStorage.setItem('wpm-skip-intro','1'); localStorage.setItem('wpm-fell-in','1'); localStorage.setItem('wpm-boss-trained','1'); localStorage.setItem('buddy-met','1'); } catch (e) {}"""
# one spell attack through the real exchange; records the frame each visible hit lands
RUN = """([id, side, fizzled, od]) => {
  const sc = window._sd.scene(), im = sc._impl();
  window.__land = []; window.__done = false;
  const SR = window.ShowdownRules, dmg = fizzled ? 0 : SR.spellDamage(id, 1);
  const a = { from: side, to: 1 - side, kind: 'spell', spell: id, fizzled, od, words: 0, tier: 0, dmg, crit: false, dodged: false, chance: 0 };
  return im.exchange([a], { acc: [1, 1], onStart: () => {}, onLand: (x, h) => { window.__land.push([window.__k || 0, h ? h.part : x.dmg]); },
    onOd: () => {}, onDone: () => { window.__done = true; } });
}"""
STEP = """async (n) => { const im = window._sd.scene()._impl(); for (let k = 0; k < n; k++) { im._step(1 / 30); window.__k = (window.__k || 0) + 1; await new Promise(r => requestAnimationFrame(() => r())); } await new Promise(r => requestAnimationFrame(() => r())); return im._frames(); }"""

errs = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'])
    ctx = b.new_context(viewport={'width': W, 'height': H}, bypass_csp=True)
    ctx.add_init_script(INIT)
    ctx.add_init_script('window.__fullQuality = true;')
    page = ctx.new_page()
    page.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
    page.on('console', lambda m: errs.append(f'{m.type}: {m.text}') if m.type == 'error' else None)
    page.set_default_timeout(120000)
    page.goto(f'http://127.0.0.1:{a.port}/index.html#/duel/showdown/watch')
    page.wait_for_function("window._sd && window._sd.m() && window._sd.m().phase === 'type'", timeout=240000)
    page.evaluate("document.querySelectorAll('.buddy, .toast, .modal').forEach(b => b.remove())")
    page.evaluate("window._sd.hold(true)")
    stage = page.locator('[data-stage]')
    for sid in a.spells.split(','):
        d = os.path.join(a.out, sid); os.makedirs(d, exist_ok=True)
        for f in os.listdir(d):
            if f.endswith('.png'): os.remove(os.path.join(d, f))
        page.evaluate(STEP, 20)   # settle back to the game shot
        f0 = page.evaluate("window.__k || 0")
        secs = page.evaluate(RUN, [sid, a.side, a.fizzle, a.od])
        total = a.secs or min(6, (secs or 3) + 0.6)
        n = int(total * 30)
        shots = []
        t0 = time.time()
        for k in range(0, n, a.every):
            fr = page.evaluate(STEP, a.every)
            path = os.path.join(d, f'f{k + a.every:03d}.png')
            stage.screenshot(path=path)
            shots.append((k + a.every, path))
        lands = page.evaluate('window.__land')
        land = (lands[0][0] - f0) if lands else -1
        open(os.path.join(d, 'land.txt'), 'w').write(f'{land}\n{lands}\n{secs}\n')
        # the impact frame: the first captured frame at or after the first visible hit
        if land >= 0:
            imp = next((pth for k, pth in shots if k >= land), shots[-1][1])
            Image.open(imp).save(os.path.join(d, 'impact.png'))
        # a contact sheet: 6 across, thumbnails at a third of the size
        ims = [Image.open(pth) for _, pth in shots]
        tw = ims[0].width // 3; th = ims[0].height // 3
        cols = 6; rows = (len(ims) + cols - 1) // cols
        sheet = Image.new('RGB', (tw * cols, (th + 18) * rows), 'black'); dr = ImageDraw.Draw(sheet)
        for i, (im, (k, _)) in enumerate(zip(ims, shots)):
            x, y = (i % cols) * tw, (i // cols) * (th + 18)
            sheet.paste(im.convert('RGB').resize((tw, th)), (x, y + 18))
            dr.text((x + 4, y + 1), f'{sid} f{k} {k / 30:.2f}s' + ('  HIT' if land >= 0 and k >= land and k - a.every < land else ''), fill='yellow' if land >= 0 and k >= land and k - a.every < land else 'white', font=font)
        sheet.save(os.path.join(d, 'sheet.png'))
        print(sid, 'frames', len(shots), 'land', land, 'secs', secs, f'{time.time() - t0:.0f}s', flush=True)
        page.evaluate(STEP, 40)
    open(os.path.join(a.out, 'errors.txt'), 'w').write('\n'.join(dict.fromkeys(errs)) or 'none')
    print('errors', len(set(errs)))
    b.close()
