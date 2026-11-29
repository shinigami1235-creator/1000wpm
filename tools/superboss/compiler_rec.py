"""Record the Compiler's tube slam, wall trap and "exit 0" finisher on the streamer view in headless Chrome, on a slowed
clock (the software renderer draws a few frames a second), then speed the video back up. Silent: Playwright records no audio.
python3 tools/superboss/compiler_rec.py <tubes|wall|finisher> <out.mp4> [--port 8819] [--slow 0.12]
"""
import argparse, os, shutil, subprocess, time
from playwright.sync_api import sync_playwright
p = argparse.ArgumentParser(); p.add_argument('mode'); p.add_argument('out'); p.add_argument('--port', type=int, default=8819); p.add_argument('--slow', type=float, default=0.12)
p.add_argument('--size', default='1280x720')
a = p.parse_args(); S = a.slow; W, H = map(int, a.size.split('x'))
CLOCK = """(() => { const S = %s, p0 = performance.now(), d0 = Date.now(), pn = performance.now.bind(performance), dn = Date.now;
  performance.now = () => p0 + (pn() - p0) * S; Date.now = () => d0 + (dn() - d0) * S;
  const st = window.setTimeout, si = window.setInterval, raf = window.requestAnimationFrame;
  window.setTimeout = (f, ms, ...r) => st(f, (ms || 0) / S, ...r); window.setInterval = (f, ms, ...r) => si(f, (ms || 0) / S, ...r);
  window.requestAnimationFrame = cb => raf(() => cb(performance.now()));
  try { localStorage.setItem('wpm-skip-intro','1'); localStorage.setItem('wpm-fell-in','1'); localStorage.setItem('wpm-boss-trained','1'); localStorage.setItem('buddy-met','1'); } catch (e) {} window.__sbFull = true; })();""" % S
vdir = f'/tmp/vid-compiler-{a.mode}'; shutil.rmtree(vdir, ignore_errors=True)
real = lambda gs: gs / S
st = lambda page: page.evaluate("(() => { const s = _sb.state(); return { st: s.status, ph: s.phase, b: s.b && { wall: s.b.wall, tubes: s.b.tubes } }; })()")
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'])
    ctx = b.new_context(viewport={'width': W, 'height': H}, record_video_dir=vdir, record_video_size={'width': W, 'height': H})
    ctx.add_init_script(CLOCK)
    page = ctx.new_page(); page.set_default_timeout(600000); errs = []; t_v0 = time.time()
    page.on('pageerror', lambda e: errs.append(str(e)))
    cdp = ctx.new_cdp_session(page); cdp.send('Animation.enable'); cdp.send('Animation.setPlaybackRate', {'playbackRate': S})
    page.goto(f'http://127.0.0.1:{a.port}/index.html#/superboss/stream/compiler/typemaster')
    page.wait_for_function('window._sb'); time.sleep(real(3)); page.evaluate("document.querySelectorAll('.buddy').forEach(b => b.remove())")
    page.evaluate('_sb.start()'); time.sleep(real(3.6))
    keep = "(() => { const f = _sb.fight(); if (f.state().art.hp < 60) f.debug.artHp(100); })()"
    t_start = time.time(); marks = {}
    def mark(k): marks[k] = round((time.time() - t_start) * S, 1)
    def wait_until(cond, gsecs, step=0.5):
        t0 = time.time()
        while time.time() - t0 < real(gsecs):
            page.evaluate(keep)
            if page.evaluate(cond): return True
            time.sleep(real(step))
        return False
    if a.mode == 'tubes':
        page.evaluate('_sb.bot(150)'); time.sleep(real(2))
        page.evaluate("window.__sbForce = 'tubes'"); mark('force')
        wait_until("!!(_sb.state().b && _sb.state().b.tubes)", 8); mark('tubes')
        wait_until("!(_sb.state().b && _sb.state().b.tubes)", 16); mark('done')
        time.sleep(real(1.5))
    elif a.mode == 'wall':
        page.evaluate('_sb.bot(150)'); time.sleep(real(1.5))
        page.evaluate('_sb.phase(2)'); time.sleep(real(3.5))
        page.evaluate("window.__sbForce = 'wall'"); mark('force wall 1')
        wait_until("!!(_sb.state().b && _sb.state().b.wall)", 10); mark('wall 1')
        wait_until("!(_sb.state().b && _sb.state().b.wall)", 12); mark('wall 1 over'); time.sleep(real(2))
        # the second wall with slow typing: it closes and crushes the bot
        page.evaluate('_sb.bot(40)'); page.evaluate("window.__sbForce = 'wall'"); mark('force wall 2')
        wait_until("!!(_sb.state().b && _sb.state().b.wall)", 10); mark('wall 2')
        wait_until("!(_sb.state().b && _sb.state().b.wall)", 14); mark('wall 2 over'); time.sleep(real(2))
    elif a.mode == 'finisher':
        page.evaluate('_sb.bot(150)'); time.sleep(real(3))
        # the summary card waits for the finisher and the celebration (the page shows it after 2.2 s today)
        page.evaluate("(() => { const s = document.createElement('style'); s.id = 'hold-card'; s.textContent = '.sb-result{visibility:hidden!important}'; document.head.appendChild(s); })()")
        page.evaluate('_sb.finish()'); mark('stagger')
        wait_until("_sb.state().status === 'won'", 12, 0.2); mark('last key')
        wait_until("(() => { const f = _sb.arena().scene.finisher(); return !!(f && f.over); })()", 25, 0.3); mark('celebration over')
        page.evaluate("document.getElementById('hold-card').remove()"); time.sleep(real(2.5)); mark('card')
    vid = page.video.path(); page.close(); ctx.close(); b.close()
print(a.mode, 'errors', errs[:3], 'marks', marks)
# trim the load and the countdown: start a second before the first mark
ss = max(0, (t_start - t_v0) * S + min(marks.values()) - 1)
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', f'{ss / S:.2f}', '-i', vid, '-filter:v', f'setpts=PTS*{S},fps=30', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-pix_fmt', 'yuv420p', '-an', a.out], check=True)
print(a.out, subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', a.out], capture_output=True, text=True).stdout.strip(), 's')
