"""Superboss clips for review (29 Nov 2026): the finisher from the stagger to the summary card, and Art's bot's runs
round the boss during a fight. The page runs on a slowed clock (headless WebGL is slow) and the video is sped back up.
The clock runs at a twentieth (--slow 0.05) so a rendered frame stays under the scene's 50 ms step and the scene keeps real
time (at a tenth a 1280x720 frame of the finisher took about 52 ms of game time and the scene fell behind).

python3 tools/superboss/rec_finish.py finish <boss> <out.mp4> [--port 8817] [--no-audio]   the stagger, the phrase, the finisher, the card
python3 tools/superboss/rec_finish.py runs <boss> <out.mp4> [--port 8817] [--no-audio]     runs to the flank and behind, and a boss's orbit
python3 tools/superboss/rec_finish.py moves <boss> <out.mp4> --plan "js:window.__sbForce='clash';wait:9"   a scripted stretch of the fight
python3 tools/superboss/rec_finish.py glitch <boss> <out.mp4> [--hp 0.12] [--secs 7]          the fight with the boss weakened (the Compiler's
                                                                                          screen glitches harder the weaker it is)
  [--fin-secs 3]   finish: stop that many game seconds after the last key (a short clip)
  [--support slowmo,shield]   finish: viewers' items bought during the stagger (they must stay out of the finisher)

Sound: every sound call is logged on the game clock and rendered offline at real speed (tools/superboss/sb_audio.py),
then muxed on. Tracking: Art's bot is projected to the screen on every rendered frame (window.__sbTrack, sb-scene.js);
the script prints how many frames it was off the screen or under the stream overlays, per shot.
Needs Playwright, Chrome and ffmpeg.
"""
import argparse, json, os, shutil, subprocess, sys, time
from collections import Counter
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sb_audio

p = argparse.ArgumentParser()
p.add_argument('mode'); p.add_argument('boss'); p.add_argument('out')
p.add_argument('--port', type=int, default=8817); p.add_argument('--slow', type=float, default=0.05)
p.add_argument('--size', default='1280x720'); p.add_argument('--no-audio', action='store_true')
p.add_argument('--dial', default='typemaster')
p.add_argument('--plan', default=''); p.add_argument('--wpm', type=int, default=165);
p.add_argument('--support', default=''); p.add_argument('--fin-secs', type=float, default=0); p.add_argument('--hp', type=float, default=0.12); p.add_argument('--secs', type=float, default=7)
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
vdir = f'/tmp/vid-sb-{a.mode}-{a.boss}'; shutil.rmtree(vdir, ignore_errors=True)
real = lambda gs: gs / S
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'])
    ctx = b.new_context(viewport={'width': W, 'height': H}, record_video_dir=vdir, record_video_size={'width': W, 'height': H})
    ctx.add_init_script(CLOCK)
    ctx.add_init_script(sb_audio.INIT_JS)
    page = ctx.new_page(); errs = []
    page.on('pageerror', lambda e: errs.append(str(e)))
    cdp = ctx.new_cdp_session(page); cdp.send('Animation.enable'); cdp.send('Animation.setPlaybackRate', {'playbackRate': S})
    J = page.evaluate
    now = lambda: J('performance.now()')
    page.goto(f'http://127.0.0.1:{a.port}/index.html#/superboss/stream/{a.boss}/{a.dial}')
    while not J('!!window._sb'): time.sleep(0.5)
    J("document.querySelectorAll('.buddy').forEach(b => b.remove()); _sb.streamer(true)")
    time.sleep(real(1))
    sync = sb_audio.flash(page)
    time.sleep(real(2))
    J('_sb.start()'); time.sleep(real(4))
    marks = {}
    if a.mode == 'finish':
        J('_sb.bot(160)'); time.sleep(real(6)); J('_sb.bot(0)')
        J('_sb.finish()')
        while J("_sb.state().status") == 'fight': time.sleep(0.2)
        marks['start'] = now() - 300 + 500   # the clip starts just before the stagger (t_a is start - 500)
        # viewers' items bought during the stagger, so they are live when the finisher starts (the phrase's window is short)
        for i, it in enumerate([x for x in a.support.split(',') if x]): J(f"_sb.support('{it}', 'viewer_{i}')"); time.sleep(real(0.3))
        while J("_sb.state().status") != 'finish': time.sleep(0.2)
        time.sleep(real(0.8))
        ph = J("_sb.state().finish.phrase")
        # most of the phrase at a fast typist's pace, the last key on its own
        page.keyboard.type(ph[:-1], delay=int(60000 / (150 * 5) / S))
        time.sleep(real(0.3)); page.keyboard.type(ph[-1])
        marks['last key'] = now()
        if a.fin_secs: time.sleep(real(a.fin_secs))   # a short clip: this many game seconds of the finisher
        else:
            while not J("!document.querySelector('.sb-result').hidden"): time.sleep(0.3)
        marks['card'] = now()
        time.sleep(real(1.5))
        marks['end'] = now()
    elif a.mode == 'glitch':
        J('_sb.bot(150)'); time.sleep(real(3))
        J(f'_sb.phase(3); _sb.hp({a.hp})'); time.sleep(real(3))
        marks['start'] = now()
        time.sleep(real(a.secs))
        marks['end'] = now()
    elif a.mode == 'moves':
        # a scripted stretch of the fight (2 Dec 2026, Sovereign Protocol's moves): --plan "js:CODE;wait:SECS;mark:NAME;..." in game seconds
        J(f'_sb.bot({a.wpm})'); time.sleep(real(2))
        marks['start'] = now()
        for st in [x for x in a.plan.split(';') if x]:
            k, _, rest = st.partition(':')
            if k == 'wait': time.sleep(real(float(rest)))
            elif k == 'js': J(rest)
            elif k == 'mark': marks[rest] = now()
        marks['end'] = now()
        marks['log'] = [x['what'] for x in J('_sb.arena().scene.cameraAt().log')][-12:]
    else:
        J('_sb.bot(165)'); time.sleep(real(5))
        marks['start'] = now()
        # the fight clock held so no attack breaks the runs off (the bot keeps typing; its words still land)
        J('_sb.hold(true)')
        J('_sb.arena().scene.bots().run(0.35)'); time.sleep(real(5.5))
        J('_sb.arena().scene.bots().run(0.98)'); time.sleep(real(6))
        # a boss sending the bot round itself (ctx.bot.orbit), a whole circle going left
        J('_sb.arena().scene.bots().orbit({ dir: -1, secs: 5 })'); time.sleep(real(6.5))
        J('_sb.hold(false)')
        marks['end'] = now()
        marks['log'] = [x for x in J('_sb.arena().scene.cameraAt().log') if x['what'] in ('run', 'game')][-6:]
    time.sleep(real(0.3)); sync2 = sb_audio.flash(page); time.sleep(real(1.2))
    track = J('window.__sbTrack')
    alog = sb_audio.log(page)
    vid = page.video.path(); page.close(); ctx.close(); b.close()
    print(a.mode, 'errors', errs[:3])

# the bot on screen: every frame between the cut points
t_a, t_b = marks['start'] - 500 * 1, marks['end']
fr = [f for f in track if t_a <= f['t'] <= t_b]
off = [f for f in fr if not f['on']]
under = [f for f in fr if f['on'] and f['ov']]
by = Counter(f['shot'] for f in fr); offBy = Counter(f['shot'] for f in off)
import statistics
dts = [b2['t'] - a2['t'] for a2, b2 in zip(fr, fr[1:])]
print(f'tracking: {len(fr)} frames (median {statistics.median(dts):.0f} ms of game time apart, {sum(1 for d in dts if d > 50)} over the 50 ms step), bot off screen in {len(off)}, under the overlays in {len(under)}')
print('  per shot (frames, off):', {k: (v, offBy.get(k, 0)) for k, v in by.items()})
json.dump(fr, open(a.out + '.track.json', 'w'))

fl = sb_audio.find_flashes(vid)
print('sync flashes in the raw video (s):', fl, ' game ms apart:', round(sync2 - sync), ' raw s apart:', round(fl[-1] - fl[0], 2), ' expected:', round((sync2 - sync) / 1000 / S, 2))
ss, to = sb_audio.raw_at(t_a, sync, fl[0], S, sync2, fl[-1]), sb_audio.raw_at(t_b, sync, fl[0], S, sync2, fl[-1])
silent = a.out if a.no_audio else a.out + '.silent.mp4'
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', f'{ss:.3f}', '-to', f'{to:.3f}', '-i', vid, '-filter:v', f'setpts=PTS*{S},fps=30', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-pix_fmt', 'yuv420p', '-an', silent], check=True)
if not a.no_audio:
    json.dump(alog, open(a.out + '.audio.json', 'w'))
    wav = a.out + '.wav'
    t0 = sb_audio.render(alog, wav, a.port)
    sb_audio.mux(silent, wav, a.out, (t_a - t0) / 1000)
    os.remove(silent)
print({k: (round((v - t_a) / 1000, 2) if isinstance(v, float) else v) for k, v in marks.items()}, '(s into the clip)')
if a.mode == 'finish' and 'card' in marks: print('last key to card (game s):', round((marks['card'] - marks['last key']) / 1000, 1))
print(a.out, subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', a.out], capture_output=True, text=True).stdout.strip(), 's')
