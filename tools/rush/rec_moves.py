"""Boss Rush moves review video (1 Dec 2026): several bosses fighting Art's bot, recorded in headless Chrome on a slowed
clock (software WebGL is slow), sped back up, with the sound logged and rendered at real speed (tools/rush/rush_audio.py).

python3 tools/rush/rec_moves.py <out.mp4> [--bosses 2,4,7,11] [--port 8802] [--slow 0.15] [--size 1280x720] [--no-audio]

Per boss (about 13 s of fight): words at about 110 wpm (strings of hits), a wind-up blocked (the dodge and the counter),
the boss's own movement, a wind-up left to land (the knockback), more words, then the kill. The director is seeded as a
95 wpm player so the wind-ups have their real length. Needs Playwright, Chrome and ffmpeg.
"""
import argparse, json, os, shutil, subprocess, sys, time
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import rush_audio

p = argparse.ArgumentParser()
p.add_argument('out'); p.add_argument('--bosses', default='1,2,5,11')
p.add_argument('--port', type=int, default=8802); p.add_argument('--slow', type=float, default=0.15)
p.add_argument('--size', default='1280x720'); p.add_argument('--no-audio', action='store_true')
a = p.parse_args()
S = a.slow
W, H = map(int, a.size.split('x'))
CLOCK = """(() => { const S = %s, p0 = performance.now(), d0 = Date.now(), pn = performance.now.bind(performance), dn = Date.now;
  performance.now = () => p0 + (pn() - p0) * S; Date.now = () => d0 + (dn() - d0) * S;
  const st = window.setTimeout, si = window.setInterval, raf = window.requestAnimationFrame;
  window.setTimeout = (f, ms, ...x) => st(f, (ms || 0) / S, ...x); window.setInterval = (f, ms, ...x) => si(f, (ms || 0) / S, ...x);
  window.requestAnimationFrame = cb => raf(() => cb(performance.now()));
  for (const k of ['wpm-skip-intro','wpm-fell-in','wpm-boss-trained','buddy-met']) localStorage.setItem(k, '1');
  window.__rushFull = true; })();""" % S
vdir = '/tmp/vid-rush-moves'; shutil.rmtree(vdir, ignore_errors=True)
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'])
    ctx = b.new_context(viewport={'width': W, 'height': H}, record_video_dir=vdir, record_video_size={'width': W, 'height': H})
    ctx.add_init_script(CLOCK)
    ctx.add_init_script(rush_audio.INIT_JS)
    page = ctx.new_page(); errs = []
    page.on('pageerror', lambda e: errs.append(str(e)))
    cdp = ctx.new_cdp_session(page); cdp.send('Animation.enable'); cdp.send('Animation.setPlaybackRate', {'playbackRate': S})
    J = page.evaluate
    now = lambda: J('performance.now()')
    def wait(gs): time.sleep(gs / S)
    def until(expr, limit=30):
        t1 = time.time()
        while not J(expr) and time.time() - t1 < limit / S: time.sleep(0.05)
    page.goto(f'http://127.0.0.1:{a.port}/index.html#/play/rush')
    until('!!window._rush && !!window.RushBoard')
    J("document.querySelectorAll('.buddy').forEach(b => b.remove())")
    J("RushBoard.saveDirector({ v: 1, wpm: 95, acc: 97, react: 700, combo: 30, samples: 12, lift: 2.2, winStreak: 0, lossStreak: 0, stuck: {}, runs: 3, log: [] })")
    # the page's sound needs a key: one press on the page unlocks it (the run starts after)
    page.mouse.click(5, H - 5); page.keyboard.press('Shift')
    sync = rush_audio.flash(page)
    wait(1.0)
    J('_rush.start()'); wait(1)
    marks = {}
    segs = []   # (start, end) game ms of each fight; the breathers between are cut out
    def words(secs, gap=0.55):
        end = now() + secs * 1000
        while now() < end:
            J('_rush.heal(); _rush.type(_rush.top())'); wait(gap)
    for i, n in enumerate([int(x) for x in a.bosses.split(',')]):
        J(f'_rush.jump({n})')
        until("(_rush.state() || {}).phase === 'intro'", 20)
        seg0 = now()
        if i == 0: marks['start'] = seg0
        until("(_rush.state() || {}).phase === 'fight'", 40)
        J("_rush.heal(); document.querySelectorAll('.modal, .drop-modal, .ach-modal').forEach(m => m.remove())")
        words(2.2)
        J('_rush.attack()'); until('(_rush.state().action||{}).shown')
        until('(() => { const a = _rush.state().action; return !a || a.due - _rush.state().t < 900; })()')
        J("_rush.chips().filter(c => c.kind === 'block').forEach(x => _rush.type(x.word))")
        words(2.4, 0.45)
        J('(() => { const i = _rush.sceneCtl().internals(); if (i.brawl) i.brawl.sig(); })()'); wait(1.8)
        words(1.2)
        J('_rush.attack()'); until('(_rush.state().action||{}).shown')
        until('(() => { const a = _rush.state().action; return !a || a.due - _rush.state().t < 0; })()')
        wait(1.4); words(2.0, 0.4)
        J('_rush.setHp(0.04)'); words(0.8, 0.4)
        J('_rush.win()'); wait(2.8)
        segs.append((seg0, now()))
        J('_rush.heal()')
    marks['end'] = now()
    alog = rush_audio.log(page)
    vid = page.video.path(); page.close(); ctx.close(); b.close()
    print('errors', errs[:3])

t_a, t_b = marks['start'], marks['end']
flash_s = rush_audio.find_flash(vid)
ss, to = rush_audio.raw_at(t_a, sync, flash_s, S), rush_audio.raw_at(t_b, sync, flash_s, S)
silent = a.out if a.no_audio else a.out + '.silent.mp4'
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', f'{ss:.3f}', '-to', f'{to:.3f}', '-i', vid, '-filter:v', f'setpts=PTS*{S},fps=30', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-pix_fmt', 'yuv420p', '-an', silent], check=True)
if not a.no_audio:
    json.dump(alog, open(a.out + '.audio.json', 'w'))
    wav = a.out + '.wav'
    t0, peak = rush_audio.render(alog, wav, a.port)
    rush_audio.mux(silent, wav, a.out, (t_a - t0) / 1000)
    os.remove(silent)
# cut the breathers out, and hold the peaks under -1 dBFS (the game's own mix can pass 0 dBFS when a hit, a crit and
# the music land together; that's the World Boss's sound, not the moves')
full = a.out + '.full.mp4'; os.replace(a.out, full)
f = ''
for i, (s0, s1) in enumerate(segs):
    x0, x1 = (s0 - t_a) / 1000, (s1 - t_a) / 1000
    f += f'[0:v]trim={x0:.3f}:{x1:.3f},setpts=PTS-STARTPTS[v{i}];' + ('' if a.no_audio else f'[0:a]atrim={x0:.3f}:{x1:.3f},asetpts=PTS-STARTPTS[a{i}];')
n = len(segs)
f += ''.join(f'[v{i}]' + ('' if a.no_audio else f'[a{i}]') for i in range(n)) + f'concat=n={n}:v=1:a={0 if a.no_audio else 1}[v]' + ('' if a.no_audio else '[a0];[a0]alimiter=limit=0.84:level=disabled[a]')
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', full, '-filter_complex', f, '-map', '[v]', *([] if a.no_audio else ['-map', '[a]', '-c:a', 'aac', '-b:a', '192k']), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-pix_fmt', 'yuv420p', a.out], check=True)
print('fights (s):', [round((s1 - s0) / 1000, 1) for s0, s1 in segs])
print(a.out, subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', a.out], capture_output=True, text=True).stdout.strip(), 's')
