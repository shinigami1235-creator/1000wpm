"""Every new move of a Superboss, one after another with a caption over each (5 Dec 2026, rec_boss.py with the fight
held and the moves fired in turn). python3 tools/superboss/show_boss.py <boss> <out.mp4> [--port 8818]

From rec_boss.py: any Superboss in a real fight through all its phases, for review (5 Dec 2026, from rec_lev.py). Same slowed clock and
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
p.add_argument('--slow', type=float, default=0.1); p.add_argument('--phase', type=int, default=2); p.add_argument('--seq', default=''); p.add_argument('--wpm', type=int, default=150); p.add_argument('--size', default='1280x720'); p.add_argument('--dpr', type=float, default=1)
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
SC = "_sb.arena().scene"
def ev(n, d): return f"{SC}.event('{n}', {json.dumps(d)})"
def atk(kind, how, ms=2600, extra=None, at=0.1):
    d = {'kind': kind, 'ms': ms, 'attack': kind}; d.update(extra or {})
    return [(at, ev('windup', d)), (at + ms / 1000, ev(how, {'attack': kind}))]
CAP = """(t) => { let d = document.getElementById('capx'); if (!d) { d = document.createElement('div'); d.id = 'capx'; d.style.cssText = 'position:fixed;left:0;right:0;bottom:28px;text-align:center;z-index:99999;pointer-events:none'; d.innerHTML = '<span style="display:inline-block;background:rgba(0,0,0,.72);color:#fff;font:600 22px system-ui,sans-serif;padding:8px 18px;border-radius:6px"></span>'; document.body.appendChild(d); } d.firstChild.textContent = t; d.style.display = t ? '' : 'none'; }"""
L = {
 'leviathan': [
  ('Phase 1: the new spine, rigid plates with narrow joints between them', None, 5, None, []),
  ('Phase 2: rain, and gold pulses running down the joints', 2, 4, None, []),
  ('Phase 2: the stare-down. It rises where it is and roars at the bot', None, 5.5, None, [(0, 'window.__levStare = true')]),
  ('Phase 3: whirlpool, heavy rain, lightning on the water round Art', 3, 4, ([0, 42, 36], [0, 0, -8], 50), []),
  ('Phase 3: the vortex, blocked. It races round the whirlpool and drags the bot in', None, 5.6, ([0, 34, 42], [0, 0, 0], 55), atk('vortex', 'block', 3400)),
  ('The vortex, missed', None, 6, ([0, 34, 42], [0, 0, 0], 55), atk('vortex', 'blockFail', 3400)),
  ('Phase 3: the lightning call, blocked', None, 4.6, ([22, 14, 32], [0, 8, 0], 52), atk('storm', 'block')),
  ('The lightning call, missed', None, 4.6, ([22, 14, 32], [0, 8, 0], 52), atk('storm', 'blockFail')),
 ],
 'hydra': [
  ('Phase 1: necks of plates and joints. The heads weave and snap at the bot', None, 6, None, [(1.0, ev('windup', {'kind': 'bite', 'owner': 'fork', 'ms': 900})), (1.9, ev('attack', {'kind': 'bite', 'owner': 'fork'}))]),
  ('Phase 2: it heaves out of the pit, the water boils, gold runs up the necks', 2, 5, ([0, 16, 30], [0, 7, -6], 55), []),
  ('Phase 2: the slam, blocked', None, 4.6, None, atk('slam', 'block', 2400, {'owner': 'body'})),
  ('Phase 3: the back plates blow off, the kernel burns, the floor cracks', 3, 4.5, ([0, 16, 30], [0, 7, -6], 55), []),
  ('Phase 3: the tri-breath, blocked', None, 4.6, None, [(0, 'window.__hydraTri = true')] + atk('breath', 'block', extra={'owner': 'root'})),
  ('The tri-breath, missed', None, 4.6, None, [(0, 'window.__hydraTri = true')] + atk('breath', 'blockFail', extra={'owner': 'root'})),
 ],
 'compiler': [
  ('Phase 1: a dark helm round the eye, shoulder guards, light trim', None, 4, None, []),
  ('The helm and the eye', None, 3, ([0, 21, 16], [0, 19, -6], 45), []),
  ('Phase 2: the alarm. Red beacons and searchlights', 2, 4.5, ([0, 18, 40], [0, 6, -4], 60), []),
  ('Phase 2: the grab, blocked. The claw sights the bot and flies out on a cable', None, 4.8, None, atk('grab', 'block', 2400, {'owner': 'arm', 'side': 1})),
  ('The grab, missed', None, 4.8, None, atk('grab', 'blockFail', 2400, {'owner': 'arm', 'side': -1})),
  ('Phase 3: meltdown. The armour blows off and the floor cracks with fire', 3, 5, ([0, 18, 40], [0, 8, -4], 60), []),
 ],
}[a.boss]
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'])
    ctx = b.new_context(viewport={'width': W, 'height': H}, device_scale_factor=a.dpr, record_video_dir=vdir, record_video_size={'width': W, 'height': H})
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
    J("_sb.hold(true)")
    page.add_style_tag(content='.sb-stage *:not(canvas) { visibility: hidden !important; } .sb-stage canvas { visibility: visible !important; } .buddy { display: none !important; }')
    time.sleep(real(1.5))
    t_a = now()
    for cap, ph, secs, cam, evs in L:
        if ph: J(CAP, cap); J('_sb.cam(null)' if cam is None else f'_sb.cam({cam[0]}, {cam[1]}, {cam[2]})'); J(f'_sb.phase({ph})'); time.sleep(real(4.5))
        J('_sb.cam(null)' if cam is None else f'_sb.cam({cam[0]}, {cam[1]}, {cam[2]})')
        J(CAP, cap)
        g0 = now(); evs = sorted(evs)
        for at, js in evs:
            wait = at - (now() - g0) / 1000
            if wait > 0: time.sleep(real(wait))
            J(js)
        wait = secs - (now() - g0) / 1000
        if wait > 0: time.sleep(real(wait))
    J('_sb.cam(null)')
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
