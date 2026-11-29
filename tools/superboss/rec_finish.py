"""Superboss clips for review (29 Nov 2026): the finisher from the last key to the summary card, and Art's bot's runs
round the boss during a fight. The page runs on a slowed clock (headless WebGL is slow) and the video is sped back up.

python3 tools/superboss/rec_finish.py finish <boss> <out.mp4> [--port 8817]   the stagger, the phrase, the finisher, the card
python3 tools/superboss/rec_finish.py runs <boss> <out.mp4> [--port 8817]     a run to the flank and one behind (the fight clock held, so no attack cuts them short)

Headless Chrome records no sound, so the clips are silent. Needs Playwright, Chrome and ffmpeg.
"""
import argparse, os, shutil, subprocess, time
from playwright.sync_api import sync_playwright

p = argparse.ArgumentParser()
p.add_argument('mode'); p.add_argument('boss'); p.add_argument('out')
p.add_argument('--port', type=int, default=8817); p.add_argument('--slow', type=float, default=0.2)
p.add_argument('--size', default='1280x720')
a = p.parse_args()
S = a.slow
W, H = map(int, a.size.split('x'))
CLOCK = """(() => { const S = %s, p0 = performance.now(), d0 = Date.now(), pn = performance.now.bind(performance), dn = Date.now;
  performance.now = () => p0 + (pn() - p0) * S; Date.now = () => d0 + (dn() - d0) * S;
  const st = window.setTimeout, si = window.setInterval, raf = window.requestAnimationFrame;
  window.setTimeout = (f, ms, ...x) => st(f, (ms || 0) / S, ...x); window.setInterval = (f, ms, ...x) => si(f, (ms || 0) / S, ...x);
  window.requestAnimationFrame = cb => raf(() => cb(performance.now()));
  try { localStorage.setItem('wpm-skip-intro','1'); localStorage.setItem('wpm-fell-in','1'); localStorage.setItem('wpm-boss-trained','1'); localStorage.setItem('buddy-met','1'); } catch (e) {}
  window.__sbFull = true; })();""" % S
vdir = f'/tmp/vid-sb-{a.mode}-{a.boss}'; shutil.rmtree(vdir, ignore_errors=True)
real = lambda gs: gs / S
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    ctx = b.new_context(viewport={'width': W, 'height': H}, record_video_dir=vdir, record_video_size={'width': W, 'height': H})
    ctx.add_init_script(CLOCK)
    page = ctx.new_page(); t_page = time.time(); errs = []
    page.on('pageerror', lambda e: errs.append(str(e)))
    cdp = ctx.new_cdp_session(page); cdp.send('Animation.enable'); cdp.send('Animation.setPlaybackRate', {'playbackRate': S})
    J = page.evaluate
    page.goto(f'http://127.0.0.1:{a.port}/index.html#/superboss/stream/{a.boss}/typemaster')
    while not J('!!window._sb'): time.sleep(0.5)
    J("document.querySelectorAll('.buddy').forEach(b => b.remove()); _sb.streamer(true)")
    time.sleep(real(3))
    J('_sb.start()'); time.sleep(real(4))
    marks = {}
    if a.mode == 'finish':
        J('_sb.bot(160)'); time.sleep(real(6)); J('_sb.bot(0)')
        marks['start'] = time.time() - t_page
        J('_sb.finish()')
        while J("_sb.state().status") != 'finish': time.sleep(0.2)
        time.sleep(real(0.8))
        ph = J("_sb.state().finish.phrase")
        # most of the phrase at a fast typist's pace, the last key on its own
        page.keyboard.type(ph[:-1], delay=int(60000 / (150 * 5) / S))
        time.sleep(real(0.3)); page.keyboard.type(ph[-1])
        marks['last key'] = time.time() - t_page
        while not J("!document.querySelector('.sb-result').hidden"): time.sleep(0.3)
        marks['card'] = time.time() - t_page
        time.sleep(real(1.5))
        marks['end'] = time.time() - t_page
    else:
        J('_sb.bot(165)'); time.sleep(real(5))
        marks['start'] = time.time() - t_page
        # the fight clock held so no attack breaks the runs off (the bot keeps typing; its words still land)
        J('_sb.hold(true)')
        J('_sb.arena().scene.bots().run(0.35)'); time.sleep(real(5.5))
        J('_sb.arena().scene.bots().run(0.98)'); time.sleep(real(6))
        J('_sb.hold(false)')
        marks['end'] = time.time() - t_page
        marks['log'] = [x for x in J('_sb.arena().scene.cameraAt().log') if x['what'] in ('run', 'game')][-6:]
    vid = page.video.path(); page.close(); ctx.close(); b.close()
    print(a.mode, 'errors', errs[:3], {k: (round(v, 1) if isinstance(v, float) else v) for k, v in marks.items()})
ss, to = marks['start'] - 0.5, marks['end']
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', f'{ss:.2f}', '-to', f'{to:.2f}', '-i', vid, '-filter:v', f'setpts=PTS*{S},fps=30', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-pix_fmt', 'yuv420p', '-an', a.out], check=True)
if a.mode == 'finish': print('last key to card (game s):', round((marks['card'] - marks['last key']) * S, 1))
print(a.out, subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', a.out], capture_output=True, text=True).stdout.strip(), 's')
