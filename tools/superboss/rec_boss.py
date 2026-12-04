"""Any Superboss in a real fight through all its phases, for review (5 Dec 2026, from rec_lev.py). Same slowed clock and
offline sound as rec_lev.py below.
python3 tools/superboss/rec_boss.py <boss> <out.mp4> [--port 8818] [--sched 1:8,2:20,3:24] [--js 3:"window.__levSeq=['storm']"]
(--sched: seconds of each phase; --js: script run as that phase starts, repeatable)

From rec_lev.py: the Packet Leviathan in a real fight, for review (29 Nov 2026): the swim and its attacks with Art's bot dodging, with
the game's sound. A bot types for Art at 150 wpm; phase 1 shows the swim and the strike, then phase 2 brings in the
breach, the tail sweep and the coil. The page runs on a clock slowed to a tenth and the video is sped back up; sound is
logged on the game clock and rendered offline (tools/superboss/sb_audio.py).

python3 tools/superboss/rec_lev.py <out.mp4> [--port 8818] [--p1 12] [--p2 50] [--phase 2] [--seq sweep,coil]   (--seq picks the attacks after the phase change)
Prints each attack's game time in the clip, and how often Art's bot was off screen or under the overlays.
"""
import argparse, json, os, shutil, subprocess, sys, time
from collections import Counter
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sb_audio

p = argparse.ArgumentParser()
p.add_argument('boss'); p.add_argument('out'); p.add_argument('--sched', default='1:8,2:20,3:24'); p.add_argument('--js', action='append', default=[]); p.add_argument('--port', type=int, default=8818)
p.add_argument('--p1', type=float, default=12); p.add_argument('--p2', type=float, default=50)
p.add_argument('--slow', type=float, default=0.1); p.add_argument('--phase', type=int, default=2); p.add_argument('--seq', default=''); p.add_argument('--wpm', type=int, default=150); p.add_argument('--size', default='1280x720')
a = p.parse_args()
S = a.slow
W, H = map(int, a.size.split('x'))
CLOCK = """(() => { const S = %s, p0 = performance.now(), d0 = Date.now(), pn = performance.now.bind(performance), dn = Date.now;
  performance.now = () => p0 + (pn() - p0) * S; Date.now = () => d0 + (dn() - d0) * S;
  const st = window.setTimeout, si = window.setInterval, raf = window.requestAnimationFrame;
  window.setTimeout = (f, ms, ...x) => st(f, (ms || 0) / S, ...x); window.setInterval = (f, ms, ...x) => si(f, (ms || 0) / S, ...x);
  window.requestAnimationFrame = cb => raf(() => cb(performance.now()));
  try { localStorage.setItem('wpm-skip-intro','1'); localStorage.setItem('wpm-fell-in','1'); localStorage.setItem('wpm-boss-trained','1'); localStorage.setItem('buddy-met','1'); } catch (e) {}
  window.__sbFull = true; window.__sbTrack = []; })();""" % S
vdir = '/tmp/vid-sb-lev-fight'; shutil.rmtree(vdir, ignore_errors=True)
real = lambda gs: gs / S
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'])
    ctx = b.new_context(viewport={'width': W, 'height': H}, record_video_dir=vdir, record_video_size={'width': W, 'height': H})
    ctx.add_init_script(CLOCK); ctx.add_init_script(sb_audio.INIT_JS)
    page = ctx.new_page(); errs = []
    page.on('pageerror', lambda e: errs.append(str(e)))
    cdp = ctx.new_cdp_session(page); cdp.send('Animation.enable'); cdp.send('Animation.setPlaybackRate', {'playbackRate': S})
    J = page.evaluate; now = lambda: J('performance.now()')
    page.goto(f'http://127.0.0.1:{a.port}/index.html#/superboss/stream/{a.boss}/typemaster')
    while not J('!!window._sb'): time.sleep(0.5)
    J("document.querySelectorAll('.buddy').forEach(b => b.remove()); _sb.streamer(true)")
    time.sleep(real(1)); sync = sb_audio.flash(page); time.sleep(real(2))
    J("_sb.start(); window.__atk = []; _sb.fight().on('windup', e => __atk.push({ t: performance.now(), kind: e.kind })); _sb.fight().on('block', e => __atk.push({ t: performance.now(), kind: 'block ' + e.attack })); _sb.fight().on('blockFail', e => __atk.push({ t: performance.now(), kind: 'hit ' + e.attack }))")
    time.sleep(real(3.5))
    J(f'_sb.bot({a.wpm})')
    t_a = now()
    hooks = {}
    for h in a.js: k, v = h.split(':', 1); hooks.setdefault(int(k), []).append(v)
    for part in a.sched.split(','):
        ph, secs = part.split(':'); ph = int(ph); left = float(secs)
        if ph > 1: J(f'_sb.phase({ph})'); J('_sb.artHp(100)')
        for v in hooks.get(ph, []): J(v)
        while left > 0:
            time.sleep(real(min(5, left))); left -= 5
            J('_sb.artHp(100)')
    t_b = now()
    atk = J('__atk'); track = J('window.__sbTrack'); alog = sb_audio.log(page)
    vid = page.video.path(); page.close(); ctx.close(); b.close()
print('errors', errs[:3])
print('attacks (s into the clip):', [(round((x['t'] - t_a) / 1000, 1), x['kind']) for x in atk if x['t'] >= t_a])
fr = [f for f in track if t_a <= f['t'] <= t_b]
off = [f for f in fr if not f['on']]; under = [f for f in fr if f['on'] and f['ov']]
by = Counter(f['shot'] for f in fr); offBy = Counter(f['shot'] for f in off)
print(f'tracking: {len(fr)} frames, bot off screen in {len(off)}, under the overlays in {len(under)}', {k: (v, offBy.get(k, 0)) for k, v in by.items()})
flash_s = sb_audio.find_flash(vid)
ss, to = sb_audio.raw_at(t_a, sync, flash_s, S), sb_audio.raw_at(t_b, sync, flash_s, S)
silent = a.out + '.silent.mp4'
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', f'{ss:.3f}', '-to', f'{to:.3f}', '-i', vid, '-filter:v', f'setpts=PTS*{S},fps=30', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-pix_fmt', 'yuv420p', '-an', silent], check=True)
wav = a.out + '.wav'
t0 = sb_audio.render(alog, wav, a.port)
sb_audio.mux(silent, wav, a.out, (t_a - t0) / 1000)
os.remove(silent)
print(a.out, subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', a.out], capture_output=True, text=True).stdout.strip(), 's')
