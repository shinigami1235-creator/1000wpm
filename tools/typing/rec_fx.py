"""rec_fx.py <out.mp4> [--port 8797] [--boss hydra] [--slow 0.08] [--secs 22]: a review clip of the word effects in a
Superboss fight, with sound. Art's bot types at 90 wpm; the script puts a different effect 3 words ahead every 2.2 s
(Vanishing on a word he's about to start), and the boss's own moves bring theirs (the Hydra's breath fogs words).
The page runs on a slowed clock and the video is sped back up. Every sound call (music, combat sounds, key clicks,
word effect sounds) is logged on the game clock, rendered offline at real speed by tools/typing/fx_audio.html and
muxed on, synced by two magenta flashes. Wrap it in flock /home/claude/wt/render.lock. Needs Playwright, Chrome, ffmpeg."""
import argparse, base64, json, os, re, shutil, subprocess, time
from playwright.sync_api import sync_playwright
p = argparse.ArgumentParser()
p.add_argument('out'); p.add_argument('--port', type=int, default=8797); p.add_argument('--boss', default='hydra')
p.add_argument('--slow', type=float, default=0.08); p.add_argument('--secs', type=float, default=22)
a = p.parse_args(); S = a.slow
BASE = f'http://127.0.0.1:{a.port}/'
CLOCK = """(() => { const S = %s, p0 = performance.now(), d0 = Date.now(), pn = performance.now.bind(performance), dn = Date.now;
  performance.now = () => p0 + (pn() - p0) * S; Date.now = () => d0 + (dn() - d0) * S;
  const st = window.setTimeout, si = window.setInterval, raf = window.requestAnimationFrame;
  window.setTimeout = (f, ms, ...x) => st(f, (ms || 0) / S, ...x); window.setInterval = (f, ms, ...x) => si(f, (ms || 0) / S, ...x);
  window.requestAnimationFrame = cb => raf(() => cb(performance.now()));
  for (const k of ['wpm-skip-intro', 'wpm-fell-in', 'wpm-boss-trained', 'buddy-met']) localStorage.setItem(k, '1');
  localStorage.setItem('wpm-sound', 'on'); window.__sbFull = true; })();""" % S
# logs SuperAudio calls, Combat.Audio plays, key clicks and word effect sounds on the game clock as the scripts load
LOG = r"""(() => {
  const L = window.__fxLog = [];
  const push = (k, fn, a) => { let b = []; try { b = JSON.parse(JSON.stringify(a)); } catch (e) {} L.push({ t: performance.now(), k, fn, a: b }); };
  const hook = (name, wrap) => { let v; Object.defineProperty(window, name, { configurable: true, get: () => v, set: x => { v = x; if (x) wrap(x); } }); };
  hook('SuperAudio', A => { for (const n of ['bed', 'track', 'enrage', 'victory', 'defeat', 'finisher', 'play', 'duck', 'stop']) { const f = A[n]; if (typeof f === 'function') A[n] = function (...a) { push('sa', n, a); return f.apply(this, a); }; } });
  hook('TT', T => { const f = T.click; T.click = function (...a) { push('tt', 'click', a); return f.apply(this, a); }; });
  hook('TypeOpts', O => { const f = O.fxSound; O.fxSound = function (...a) { push('to', 'fx', a); return f.apply(this, a); }; });
  const C0 = window.Combat || {}; let CA;
  Object.defineProperty(C0, 'Audio', { configurable: true, enumerable: true, get: () => CA, set: v => { CA = v;
    if (v && v.create) { const cr = v.create; v.create = function (o) { const i = cr.call(this, o), pl = i.play; i.play = function (...x) { push('ca', 'play', x); return pl.apply(this, x); }; return i; }; } } });
  window.Combat = C0;
})();"""
FLASH = """ms => { const d = document.createElement('div'); d.style.cssText = 'position:fixed;left:0;top:0;width:96px;height:96px;background:#f0f;z-index:2147483647';
  document.body.append(d); const t = performance.now(); setTimeout(() => d.remove(), ms); return t; }"""
FX = ['crossed', 'scramble', 'mirror', 'vanish', 'flicker', 'upside', 'redacted', 'drift', 'fog']
real = lambda gs: gs / S
vdir = '/tmp/vid-fx'; shutil.rmtree(vdir, ignore_errors=True)
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'])
    ctx = b.new_context(viewport={'width': 1280, 'height': 720}, record_video_dir=vdir, record_video_size={'width': 1280, 'height': 720})
    ctx.add_init_script(CLOCK); ctx.add_init_script(LOG)
    page = ctx.new_page(); errs = []
    page.on('pageerror', lambda e: errs.append(str(e)))
    cdp = ctx.new_cdp_session(page); cdp.send('Animation.enable'); cdp.send('Animation.setPlaybackRate', {'playbackRate': S})
    J = page.evaluate; now = lambda: J('performance.now()')
    page.goto(BASE + f'index.html#/superboss/stream/{a.boss}/normal')
    while not J('!!window._sb'): time.sleep(0.5)
    J("document.querySelectorAll('.buddy').forEach(b => b.remove()); _sb.streamer(true); TypeOpts.set('fx', 'on'); TypeOpts.set('fxRate', 'rare')")
    time.sleep(real(1)); sync = J(FLASH, 600); time.sleep(real(2))
    J('_sb.start()'); time.sleep(real(4.5))
    J('_sb.bot(90)'); time.sleep(real(1.5))
    start = now(); k = 0; nxt = start
    while now() - start < a.secs * 1000:
        if now() >= nxt and k < len(FX):
            id = FX[k]; k += 1; nxt = now() + 2200
            J(f"_sb.arena().fxPut({1 if id == 'vanish' else 3}, '{id}')")
        time.sleep(0.25)
    end = now()
    J('_sb.bot(0)'); time.sleep(real(0.3)); sync2 = J(FLASH, 600); time.sleep(real(1.2))
    log = J('window.__fxLog'); stats = J('_sb.arena().fxStats()')
    page.close(); vid = page.video.path(); ctx.close()
    print('fx stats', stats, 'errors', errs[:4])
    # where the flashes fall in the raw video
    r = subprocess.run(['ffmpeg', '-v', 'info', '-i', vid, '-vf', 'crop=48:48:24:24,scale=1:1,showinfo', '-f', 'null', '-'], capture_output=True, text=True)
    fl, was = [], False
    for line in r.stderr.splitlines():
        m = re.search(r'pts_time:([\d.]+).*?mean:\[(\d+) (\d+) (\d+)', line)
        if m:
            on = int(m.group(3)) > 175 and int(m.group(4)) > 185
            if on and not was: fl.append(float(m.group(1)))
            was = on
    raw = lambda g: fl[0] + (g - sync) * (fl[-1] - fl[0]) / (sync2 - sync)
    silent = '/tmp/fx-silent.mp4'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', f'{raw(start):.3f}', '-to', f'{raw(end):.3f}', '-i', vid, '-filter:v', f'setpts=PTS*{S},fps=30',
                    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-pix_fmt', 'yuv420p', '-an', silent], check=True)
    # the sound, rendered at real speed with the game's own audio code
    rp = b.new_page(); rp.goto(BASE + 'tools/typing/fx_audio.html'); rp.wait_for_function('!!window.renderLog && !!window.SuperAudio')
    res = rp.evaluate('log => renderLog(log)', log); b.close()
    wav = '/tmp/fx-audio.wav'; open(wav, 'wb').write(base64.b64decode(res['wav']))
    off = (start - res['t0']) / 1000
    print(f"audio: {res['calls']} calls, peak {res['peak']} dBFS, offset {off:.2f} s")
    aa = ['-ss', f'{off:.3f}', '-i', wav] if off >= 0 else ['-i', wav]
    af = [] if off >= 0 else ['-af', f'adelay={int(-off * 1000)}:all=1']
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', silent, *aa, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', *af, '-c:a', 'aac', '-b:a', '192k', '-shortest', a.out], check=True)
    json.dump(log, open(a.out + '.audio.json', 'w'))
    print('wrote', a.out)
