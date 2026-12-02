"""Record a 100-combo cutscene with its music and sound, rendered in the game (js/app/combat/cine/).

  python3 tools/cine/record.py doom out.mp4 [--mode wb|sb|rush] [--fps 24] [--size 1280x720] [--keys 0.7,2.6 --shots dir]

The cutscene runs on its held clock (Cine.manual) and is stepped one video frame at a time, so every frame is the
moment it should be however slow the software renderer is. The cue (CineScore) is rendered offline at real speed in
the same page and muxed on; all of a cutscene's sound is in its cue. --keys saves those moments as PNGs in --shots for
the critique sheets. Run it under the render lock. BASE defaults to http://localhost:8796/.
"""
import argparse, base64, os, shutil, subprocess, time, wave
import numpy as np
from playwright.sync_api import sync_playwright

ap = argparse.ArgumentParser()
ap.add_argument('id'); ap.add_argument('out')
ap.add_argument('--mode', default='wb'); ap.add_argument('--fps', type=int, default=24); ap.add_argument('--size', default='1280x720')
ap.add_argument('--keys', default=''); ap.add_argument('--shots', default='')
ap.add_argument('--start', type=float, default=0, help='record only from here (s); earlier frames are stepped, not saved')
ap.add_argument('--end', type=float, default=0, help='record only up to here (s); 0 = the whole cutscene')
a = ap.parse_args()
BASE = os.environ.get('BASE', 'http://localhost:8796/')
W, H = map(int, a.size.split('x'))
ROUTES = {'wb': '#/boss', 'sb': '#/superboss/stream/hydra/typemaster', 'rush': '#/play/rush'}
GET = {'wb': "window._wb && _wb.sceneCtl()", 'sb': "window._sb && _sb.arena().scene", 'rush': "window._rush && _rush.sceneCtl()"}[a.mode]
keys = [float(x) for x in a.keys.split(',') if x]


def wait(pg, expr, timeout=300):
    # the game's CSP blocks wait_for_function (it evals), so poll with evaluate
    t0 = time.time()
    while time.time() - t0 < timeout:
        try:
            if pg.evaluate(expr): return True
        except Exception: pass
        time.sleep(0.05)
    raise TimeoutError(expr)


fdir = f'/tmp/cine-rec-{a.id}-{os.getpid()}'
shutil.rmtree(fdir, ignore_errors=True); os.makedirs(fdir)
if a.shots: os.makedirs(a.shots, exist_ok=True)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'])
    ctx = b.new_context(viewport={'width': W, 'height': H})
    ctx.add_init_script(os.environ.get('CINE_INIT', ''))   # extra page setup for a test, e.g. CINE_INIT="localStorage.setItem('cineSat','rebuilt')"
    ctx.add_init_script("for (const k of ['wpm-skip-intro','wpm-fell-in','wpm-boss-trained','buddy-met']) localStorage.setItem(k,'1'); window.__wbFull = true; window.__sbFull = true;"
                        "{ let s = 7; Math.random = () => ((s = Math.imul(s ^ (s >>> 15), 2654435761) >>> 0) / 4294967296); }")
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append('console: ' + m.text) if m.type == 'error' else None)
    pg.goto(BASE + 'index.html' + ROUTES[a.mode])
    if a.mode == 'wb': time.sleep(4); pg.keyboard.press('Enter')
    if a.mode == 'sb': wait(pg, '!!window._sb'); time.sleep(3); pg.evaluate('_sb.start && _sb.start()')
    if a.mode == 'rush': wait(pg, '!!window._rush'); time.sleep(2); pg.evaluate('_rush.start()')
    wait(pg, f"(() => {{ const s = {GET}; return !!(s && s.cineCtx && s.cineCtx() && window.Cine); }})()")
    time.sleep(6)
    if a.mode == 'wb': pg.evaluate('window._wb && (_wb.bat && _wb.bat.hold(true), _wb.simScale && _wb.simScale(0), _wb.setFrac && _wb.setFrac(0.8))')
    pg.evaluate("document.querySelectorAll('.buddy, .modal-drop, .ach-pop').forEach(b => b.remove())")
    time.sleep(2)
    info = pg.evaluate(f"Cine.list().find(x => x.id === '{a.id}')")
    L = info['len'] / 1000
    pg.evaluate(f"(() => {{ Cine.manual = true; window.__cineDone = false; Cine.play('{a.id}', {GET}.cineCtx()).then(() => window.__cineDone = true); }})()")
    n = int(round((a.end or L) * a.fps)) - (0 if a.end else 1)
    t0 = time.time(); saved = 0
    for k in range(1, n + 1):
        t = k / a.fps
        pg.evaluate(f'Cine.step({1 / a.fps})')
        wait(pg, f"!!(Cine.state() && Math.abs(Cine.state().t - {t}) < 0.005)")
        if t < a.start - 1e-6: continue
        pg.evaluate('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))')
        saved += 1
        pg.screenshot(path=f'{fdir}/f{saved:04d}.jpg', type='jpeg', quality=92)
        for kt in keys:
            if abs(kt - t) < 0.5 / a.fps and a.shots:
                pg.screenshot(path=os.path.join(a.shots, f'{a.id}_{kt:05.2f}s.png'))
        if k % 48 == 0: print(f'{t:.1f}s of {L:.1f}s, {time.time() - t0:.0f} s so far', flush=True)
    # the cue, rendered offline at real speed in the same page
    data = pg.evaluate("""async ([id, secs]) => { const d = { doom: 'doom', meteor: 'meteor', iceage: 'iceage', zeroday: 'zeroday', forkbomb: 'forkbomb' }[id] || id;
      const buf = await CineScore.render(d, secs);
      const enc = x => { const u = new Uint8Array(x.buffer); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
      return [enc(buf.getChannelData(0)), enc(buf.getChannelData(1))]; }""", [a.id, L + 0.1])
    pg.evaluate('Cine.step(30)')
    print('errors:', errs[:10])
    b.close()
Lc = np.frombuffer(base64.b64decode(data[0]), dtype=np.float32); Rc = np.frombuffer(base64.b64decode(data[1]), dtype=np.float32)
st = np.stack([Lc, Rc], 1)
if a.start or a.end: st = st[int(a.start * 44100): int((a.end or L) * 44100)]
# the cue starts 50 ms in (CineScore.render), as it does live (cue() schedules from now + 50 ms)
wav = f'{fdir}/cue.wav'
with wave.open(wav, 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(44100); w.writeframes((np.clip(st, -1, 1) * 32767).astype('<i2').tobytes())
print(f'cue peak {20 * np.log10(np.abs(st).max() + 1e-12):.2f} dBFS')
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-framerate', str(a.fps), '-start_number', '1', '-i', f'{fdir}/f%04d.jpg', '-i', wav,
                '-c:v', 'libx264', '-crf', '19', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-t', f'{(a.end or L) - a.start:.2f}', '-movflags', '+faststart', a.out], check=True)
shutil.rmtree(fdir, ignore_errors=True)
print('wrote', a.out)
