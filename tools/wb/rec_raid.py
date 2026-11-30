"""tools/wb/rec_raid.py OUT.mp4 [--slow 0.1] [--base URL]: the World Boss stages review video, with sound.

One scripted run through the whole raid on the demo boss, the page on a slowed clock (headless WebGL is slow) and the
video sped back up: the hall (a climb), the hall corrupted (a beam answered from behind a rack), the fall into the
vaults, a slab thrown and dodged there, the rise onto the roof, cover behind a pillar, then Kernel panic with the roof
collapsing. A bot types the line at 90 wpm the whole time. Sound: every BossAudio, WBAudio and combat sound call is
logged on the game clock and rendered offline at real speed (tools/wb/wb_audio.py), then muxed on.
  BASE=http://127.0.0.1:8794/ flock /home/claude/wt/render.lock python3 tools/wb/rec_raid.py /tmp/wbs/review.mp4
Needs Playwright, Chrome and ffmpeg.
"""
import argparse, json, os, shutil, subprocess, sys, time
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import wb_audio

p = argparse.ArgumentParser()
p.add_argument('out'); p.add_argument('--slow', type=float, default=0.1); p.add_argument('--base', default=os.environ.get('BASE', 'http://127.0.0.1:8794/'))
p.add_argument('--size', default='1280x720'); p.add_argument('--no-audio', action='store_true'); p.add_argument('--short', action='store_true')
a = p.parse_args()
S = a.slow
W, H = map(int, a.size.split('x'))
# the clock: window.__S game seconds per real second, changeable mid-run (fast while loading, slow while recording)
CLOCK = """(() => { window.__S = 1; const pn = performance.now.bind(performance), dn = Date.now;
  let lr = pn(), vp = lr, vd = dn();
  const step = () => { const r = pn(), d = (r - lr) * window.__S; lr = r; vp += d; vd += d; };
  performance.now = () => { step(); return vp; }; Date.now = () => { step(); return Math.floor(vd); };
  const st = window.setTimeout, si = window.setInterval, raf = window.requestAnimationFrame;
  window.setTimeout = (f, ms, ...x) => st(f, (ms || 0) / window.__S, ...x); window.setInterval = (f, ms, ...x) => si(f, (ms || 0) / window.__S, ...x);
  window.requestAnimationFrame = cb => raf(() => cb(performance.now()));
  try { for (const k of ['wpm-skip-intro','wpm-fell-in','wpm-boss-trained','buddy-met']) localStorage.setItem(k, '1'); localStorage.setItem('wpm-streamer', '1'); } catch (e) {}
  window.__wbFull = true; })();"""
vdir = '/tmp/vid-wb-raid'; shutil.rmtree(vdir, ignore_errors=True)
real = lambda gs: gs / S
# the script, in game seconds from the start mark: (time, what)
PLAN = [
    (1.0, "_wb.stageTest('climb')"),
    (8.0, "_wb.jump(1)"),
    (11.0, "_wb.stageTest('cover')"),
    (17.0, "_wb.jump(2)"),                    # the fall, 6 s, then the countdown
    (28.5, "_wb.stageTest('toss')"),
    (34.0, "_wb.jump(3)"),                    # the rise
    (45.0, "_wb.stageTest('cover')"),
    (51.0, "_wb.jump(4)"),
    (53.0, "_wb.stageTest('collapse', 2)"),
    (55.0, "_wb.stageTest('toss')"),
    (59.0, "_wb.stageTest('collapse', 4)"),
    (63.0, None),
]
if a.short: PLAN = [(1.0, "_wb.stageTest('climb')"), (6.0, "_wb.jump(2)"), (17.0, "_wb.stageTest('toss')"), (22.0, None)]
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'])
    ctx = b.new_context(viewport={'width': W, 'height': H}, record_video_dir=vdir, record_video_size={'width': W, 'height': H})
    ctx.add_init_script(CLOCK)
    ctx.add_init_script(wb_audio.INIT_JS)
    page = ctx.new_page(); errs = []
    page.on('pageerror', lambda e: errs.append(str(e)))
    cdp = ctx.new_cdp_session(page); cdp.send('Animation.enable')
    J = page.evaluate
    now = lambda: J('performance.now()')
    def speed(x):
        J(f'window.__S = {x}')
        try: cdp.send('Animation.setPlaybackRate', {'playbackRate': x})
        except Exception: pass
    page.goto(a.base + 'index.html#/boss')
    time.sleep(6); J("document.querySelectorAll('.buddy, .modal-drop, .ach-pop').forEach(b => b.remove())")
    page.keyboard.press('Enter'); time.sleep(6)
    J("document.querySelectorAll('.buddy, .modal-drop, .ach-pop').forEach(b => b.remove())")
    # the fight fills the frame: the arena, the word line and the bars, the top bar scrolled off
    J("window.scrollTo(0, 0)")
    sync = wb_audio.flash(page); time.sleep(1.0)
    speed(S)
    J('_wb.bot(90)')
    t0 = now(); marks = {'start': t0}
    for at, js in PLAN:
        while (now() - t0) / 1000 < at: time.sleep(0.25)
        if js: J(js); marks[js] = now()
        J("document.querySelectorAll('.buddy, .modal-drop, .ach-pop').forEach(b => b.remove())")
    marks['end'] = now()
    J('_wb.bot(0)'); speed(1); time.sleep(0.4)
    sync2 = wb_audio.flash(page); time.sleep(1.2)
    alog = wb_audio.log(page)
    vid = page.video.path(); page.close(); ctx.close(); b.close()
    print('errors', errs[:4])

fl = wb_audio.find_flashes(vid)
# real time between the first flash and the start mark: 1 s at full speed, then the switch to slow
start_raw = fl[0] + (marks['start'] - sync) / 1000   # the clock ran at 1 until speed(S), within ~0.1 s of the start
end_raw = start_raw + (marks['end'] - marks['start']) / 1000 / S
silent = a.out if a.no_audio else a.out + '.silent.mp4'
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', f'{start_raw:.3f}', '-to', f'{end_raw:.3f}', '-i', vid, '-filter:v', f'setpts=PTS*{S},fps=30', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-pix_fmt', 'yuv420p', '-an', silent], check=True)
if not a.no_audio:
    json.dump(alog, open(a.out + '.audio.json', 'w'))
    wav = a.out + '.wav'
    ta = wb_audio.render(alog, wav, a.base)
    wb_audio.mux(silent, wav, a.out, (marks['start'] - ta) / 1000)
    os.remove(silent)
print({k: round((v - marks['start']) / 1000, 2) for k, v in marks.items()}, '(game s into the clip)')
print(a.out, subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', a.out], capture_output=True, text=True).stdout.strip(), 's')
