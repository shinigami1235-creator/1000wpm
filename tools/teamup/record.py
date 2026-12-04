"""Record team-up cutscenes (js/app/combat/teamup.js) in a medium or small Outbreak, with their music, one MP4 each,
plus a reel of them all. The cutscene runs on its held clock and is stepped one frame at a time.

python3 tools/teamup/record.py <boss> <out_dir> --ids crossfire,handoff [--fps 24] [--size 1280x720] [--port 8812]
Run it under the render lock.
"""
import argparse, base64, json, os, shutil, subprocess, time, wave
import numpy as np
from playwright.sync_api import sync_playwright

p = argparse.ArgumentParser()
p.add_argument('boss'); p.add_argument('out')
p.add_argument('--ids', default='crossfire'); p.add_argument('--fps', type=int, default=24)
p.add_argument('--size', default='1280x720'); p.add_argument('--port', type=int, default=8812); p.add_argument('--ops', type=int, default=4)
a = p.parse_args()
W, H = map(int, a.size.split('x'))
os.makedirs(a.out, exist_ok=True)
base = f'http://127.0.0.1:{a.port}/index.html'
INIT = ("try { for (const k of ['wpm-skip-intro','wpm-fell-in','wpm-boss-trained','buddy-met']) localStorage.setItem(k,'1'); } catch (e) {}"
        " window.__sbFull = true; addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = '.toast, .ach-pop, .buddy { display: none !important; }'; document.head.append(st); }); { let s = 7; Math.random = () => ((s = Math.imul(s ^ (s >>> 15), 2654435761) >>> 0) / 4294967296); }")
done = []
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    ctx = b.new_context(viewport={'width': W, 'height': H}, bypass_csp=True)
    ctx.add_init_script(INIT)
    page = ctx.new_page(); errs = []
    page.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
    page.goto(base + '#/outbreaks')
    page.wait_for_function('window._ob', timeout=60000)
    page.evaluate('_ob.clear(); _ob.wpm(90)')
    gid = page.evaluate(f"_ob.spawn('{a.boss}', null, {a.ops - 1}, 1)")
    page.evaluate(f"location.hash = '#/outbreak/' + encodeURIComponent({json.dumps(gid)})")
    page.wait_for_function('window._ob && _ob.state() && (window.__sbLast || (window._rush && _rush.state && _rush.state()))', timeout=90000)
    page.evaluate("document.querySelectorAll('.buddy').forEach(b => b.remove())")
    RUSH = page.evaluate('_ob.state().kind') == 'rush'
    SC = '_rush.sceneCtl()' if RUSH else '_ob.arena().scene'
    MATES = f'{SC}.mateInfo().filter(m => !m.out)' if RUSH else f'{SC}.mates()'
    time.sleep(3)
    if not RUSH:
        page.evaluate('_ob.begin()'); time.sleep(4.5); page.evaluate('_ob.bot(90)')
    t0 = time.time()
    while time.time() - t0 < 40 and page.evaluate(f'({MATES} || []).length') < 2: time.sleep(0.5)
    if RUSH: page.evaluate("_rush.hold(true); _rush.sceneCtl().pause(false)")
    else: page.evaluate('_ob.bot(0); _ob.hold(true)')
    time.sleep(1)
    for tid in a.ids.split(','):
        if os.path.exists(os.path.join(a.out, f'teamup_{tid}.mp4')): done.append(os.path.join(a.out, f'teamup_{tid}.mp4')); print('have', tid, flush=True); continue   # a rerun picks up where it stopped
        L = page.evaluate(f"Cine.list().find(x => x.id === 'team:{tid}').len") / 1000
        fdir = f'/tmp/turec-{tid}'; shutil.rmtree(fdir, ignore_errors=True); os.makedirs(fdir)
        # in play a team-up is only called with no attack at you under 9 s away; wait for that here too, so a boss
        # charging an attack (or its counter-shot) doesn't carry on into the recording
        if not RUSH:
            # (and the boss not in the middle of a move: a wind-up starts its charge the moment the attack is queued)
            CLEAR = ("(() => { const f = _ob.fight(), st = f && f.state && f.state(); if (st && (st.targets || []).some(x => x.kind === 'block' && x.left != null && x.left < 9000)) return false;"
                     " const i = _ob.arena().scene.info(), a = i && i.acts && i.acts.acts; return !a || Object.values(a).every(v => v == null || v === 'reel'); })()")
            if not page.evaluate(CLEAR):
                page.evaluate('_ob.hold(false)'); t1 = time.time()
                while time.time() - t1 < 60 and not page.evaluate(CLEAR): time.sleep(0.1)
                page.evaluate('_ob.hold(true)'); time.sleep(2.5)
        page.evaluate(f"""(() => {{ const sc = {SC}, m = ({MATES})[0]; Cine.manual = true;
            Cine.play('team:{tid}', Object.assign({{}}, sc.teamCtx(m && m.name), {{ mode: 'outbreak' }})); }})()""")
        n = int(L * a.fps) - 1; tt = time.time()
        for k in range(1, n + 1):
            t = k / a.fps
            page.evaluate(f'Cine.step({1 / a.fps})')
            for _ in range(400):
                s = page.evaluate('Cine.state()')
                if s and abs(s['t'] - t) < 0.005: break
                time.sleep(0.02)
            page.evaluate('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))')
            page.screenshot(path=f'{fdir}/f{k:04d}.jpg', type='jpeg', quality=90)
        data = page.evaluate("""async ([id, secs]) => { const buf = await CineScore.render('team:' + id, secs);
          const enc = x => { const u = new Uint8Array(x.buffer); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
          return [enc(buf.getChannelData(0)), enc(buf.getChannelData(1))]; }""", [tid, L + 0.1])
        page.evaluate('Cine.step(30)'); time.sleep(1.5); page.evaluate('Cine.manual = false'); time.sleep(0.5)
        Lc = np.frombuffer(base64.b64decode(data[0]), dtype=np.float32); Rc = np.frombuffer(base64.b64decode(data[1]), dtype=np.float32)
        st = np.stack([Lc, Rc], 1); wav = f'{fdir}/cue.wav'
        with wave.open(wav, 'wb') as w:
            w.setnchannels(2); w.setsampwidth(2); w.setframerate(44100); w.writeframes((np.clip(st, -1, 1) * 32767).astype('<i2').tobytes())
        out = os.path.join(a.out, f'teamup_{tid}.mp4')
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-framerate', str(a.fps), '-i', f'{fdir}/f%04d.jpg', '-i', wav, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p',
                        '-c:a', 'aac', '-b:a', '160k', '-t', f'{L:.2f}', '-movflags', '+faststart', out], check=True)
        shutil.rmtree(fdir, ignore_errors=True)
        done.append(out); print('wrote', out, f'{time.time() - tt:.0f}s', flush=True)
    print('errors', errs[:8]); b.close()
if len(done) > 1:
    lst = os.path.join(a.out, 'list.txt'); open(lst, 'w').write(''.join(f"file '{os.path.abspath(x)}'\n" for x in done))
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', lst, '-c', 'copy', '-movflags', '+faststart', os.path.join(a.out, 'teamups_reel.mp4')], check=True)
    print('reel done')
