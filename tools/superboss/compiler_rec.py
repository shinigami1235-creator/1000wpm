"""Record the Compiler's tube slam or wall trap on the streamer view in headless Chrome, on a slowed clock (the software
renderer draws a few frames a second), sped back up to real time, with its sound: every sound call is logged on the game
clock and rendered offline at real speed (tools/superboss/sb_audio.py). For the finisher use rec_finish.py finish compiler.
python3 tools/superboss/compiler_rec.py <tubes|wall> <out.mp4> [--port 8819] [--slow 0.1] [--no-audio]
Also prints how often Art's bot was off screen or under the overlays (window.__sbTrack) and writes <out>.track.json.
"""
import argparse, json, os, shutil, subprocess, sys, time
from collections import Counter
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sb_audio
p = argparse.ArgumentParser(); p.add_argument('mode'); p.add_argument('out'); p.add_argument('--port', type=int, default=8819); p.add_argument('--slow', type=float, default=0.1)
p.add_argument('--size', default='1280x720'); p.add_argument('--no-audio', action='store_true'); p.add_argument('--dial', default='typemaster')
a = p.parse_args(); S = a.slow; W, H = map(int, a.size.split('x'))
CLOCK = """(() => { const S = %s, p0 = performance.now(), d0 = Date.now(), pn = performance.now.bind(performance), dn = Date.now;
  performance.now = () => p0 + (pn() - p0) * S; Date.now = () => d0 + (dn() - d0) * S;
  const st = window.setTimeout, si = window.setInterval, raf = window.requestAnimationFrame;
  window.setTimeout = (f, ms, ...r) => st(f, (ms || 0) / S, ...r); window.setInterval = (f, ms, ...r) => si(f, (ms || 0) / S, ...r);
  window.requestAnimationFrame = cb => raf(() => cb(performance.now()));
  try { localStorage.setItem('wpm-skip-intro','1'); localStorage.setItem('wpm-fell-in','1'); localStorage.setItem('wpm-boss-trained','1'); localStorage.setItem('buddy-met','1'); } catch (e) {}
  window.__sbFull = true; window.__sbTrack = []; })();""" % S
vdir = f'/tmp/vid-compiler-{a.mode}'; shutil.rmtree(vdir, ignore_errors=True)
real = lambda gs: gs / S
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'])
    ctx = b.new_context(viewport={'width': W, 'height': H}, record_video_dir=vdir, record_video_size={'width': W, 'height': H})
    ctx.add_init_script(CLOCK); ctx.add_init_script(sb_audio.INIT_JS)
    page = ctx.new_page(); page.set_default_timeout(600000); errs = []
    page.on('pageerror', lambda e: errs.append(str(e)))
    cdp = ctx.new_cdp_session(page); cdp.send('Animation.enable'); cdp.send('Animation.setPlaybackRate', {'playbackRate': S})
    J = page.evaluate
    now = lambda: J('performance.now()')
    page.goto(f'http://127.0.0.1:{a.port}/index.html#/superboss/stream/compiler/{a.dial}')
    while not J('!!window._sb'): time.sleep(0.5)
    J("document.querySelectorAll('.buddy').forEach(b => b.remove()); _sb.streamer(true)")
    time.sleep(real(1))
    sync = sb_audio.flash(page)
    time.sleep(real(2))
    J('_sb.start()'); time.sleep(real(4))
    keep = "(() => { const f = _sb.fight(); if (f.state().art.hp < 60) f.debug.artHp(100); })()"
    marks = {}
    def wait_until(cond, gsecs, step=0.5):
        t0 = time.time()
        while time.time() - t0 < real(gsecs):
            J(keep)
            if J(cond): return True
            time.sleep(real(step))
        return False
    if a.mode == 'tubes':
        J('_sb.bot(150)'); time.sleep(real(2.5))
        marks['start'] = now()
        J("window.__sbForce = 'tubes'")
        wait_until("!!(_sb.state().b && _sb.state().b.tubes)", 8); marks['tubes'] = now()
        wait_until("!(_sb.state().b && _sb.state().b.tubes)", 18); marks['done'] = now()
        time.sleep(real(1.8)); marks['end'] = now()
    elif a.mode == 'wall':
        J('_sb.bot(150)'); time.sleep(real(1.5))
        J('_sb.phase(2)'); time.sleep(real(3.5))
        marks['start'] = now()
        J("window.__sbForce = 'wall'")
        wait_until("!!(_sb.state().b && _sb.state().b.wall)", 10); marks['wall 1'] = now()
        wait_until("!(_sb.state().b && _sb.state().b.wall)", 12); marks['wall 1 over'] = now(); time.sleep(real(2))
        # the second wall with slow typing: it closes and crushes the bot
        J('_sb.bot(40)'); J("window.__sbForce = 'wall'")
        wait_until("!!(_sb.state().b && _sb.state().b.wall)", 10); marks['wall 2'] = now()
        wait_until("!(_sb.state().b && _sb.state().b.wall)", 14); marks['wall 2 over'] = now(); time.sleep(real(2))
        marks['end'] = now()
    track = J('window.__sbTrack'); alog = sb_audio.log(page)
    camlog = J('_sb.arena().scene.cameraAt().log')
    vid = page.video.path(); page.close(); ctx.close(); b.close()
print(a.mode, 'errors', errs[:3])
t_a, t_b = marks['start'] - 300, marks['end']
fr = [f for f in track if t_a <= f['t'] <= t_b]
off = [f for f in fr if not f['on']]; under = [f for f in fr if f['on'] and f['ov']]
by = Counter(f['shot'] for f in fr); offBy = Counter(f['shot'] for f in off)
print(f'tracking: {len(fr)} frames, bot off screen in {len(off)}, under the overlays in {len(under)}')
print('  per shot (frames, off):', {k: (v, offBy.get(k, 0)) for k, v in by.items()})
json.dump({'track': fr, 'cam': camlog}, open(a.out + '.track.json', 'w'))
flash_s = sb_audio.find_flash(vid)
ss, to = sb_audio.raw_at(t_a, sync, flash_s, S), sb_audio.raw_at(t_b, sync, flash_s, S)
silent = a.out if a.no_audio else a.out + '.silent.mp4'
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', f'{ss:.3f}', '-to', f'{to:.3f}', '-i', vid, '-filter:v', f'setpts=PTS*{S},fps=30', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-pix_fmt', 'yuv420p', '-an', silent], check=True)
if not a.no_audio:
    wav = a.out + '.wav'
    t0 = sb_audio.render(alog, wav, a.port)
    sb_audio.mux(silent, wav, a.out, (t_a - t0) / 1000)
    os.remove(silent)
print({k: round((v - t_a) / 1000, 2) for k, v in marks.items()}, '(s into the clip)')
print(a.out, subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', a.out], capture_output=True, text=True).stdout.strip(), 's')
