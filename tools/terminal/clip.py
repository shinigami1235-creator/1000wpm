"""Terminal mode review clip with sound: python3 tools/terminal/clip.py OUT.mp4 [PORT]
Two parts recorded in real time (Terminal draws no 3D, so headless Chrome keeps up): the World Boss (an
attack, a combo tier and a special, the kill) and the Kernel Hydra (a fight, the finisher). Headless Chrome
records no sound, so every sound the page plays is logged with its time, rendered offline by the game's own
renderers (BossAudio.renderFx, Combat.Audio.render, SuperAudio.render) and mixed over the phase music.
Run it under the render lock."""
import sys, os, time, json, glob, shutil, subprocess, wave
import numpy as np
from playwright.sync_api import sync_playwright
OUT = sys.argv[1]; PORT = sys.argv[2] if len(sys.argv) > 2 else '8798'
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
SR = 44100
WORK = '/tmp/term/clip'; shutil.rmtree(WORK, ignore_errors=True); os.makedirs(WORK)
INIT = """for (const k of ['wpm-skip-intro','wpm-fell-in','wpm-boss-trained','buddy-met']) localStorage.setItem(k,'1');
localStorage.setItem('wpm-typing', JSON.stringify({display: 'terminal'}));
localStorage.setItem('wpm-boss-tips', JSON.stringify(['start','combo','orb']));
localStorage.setItem('wpm-sound', 'on');
window.__snd = [];
(function wrap() {
  const log = (k, n, a) => { try { window.__snd.push([k, n, typeof a === 'number' || typeof a === 'boolean' ? a : null, Date.now()]); } catch (e) {} };
  if (window.BossAudio && !BossAudio.__w) { BossAudio.__w = 1; const p = BossAudio.play, ph = BossAudio.phase, v = BossAudio.victory;
    BossAudio.play = (n, a) => { log('b', n, a); return p(n, a); }; BossAudio.phase = x => { log('m', 'wb-p' + Math.min(4, (x | 0) + 1)); return ph(x); }; BossAudio.victory = () => { log('m', 'wb-win'); return v(); }; }
  if (window.Combat && Combat.Audio && !Combat.Audio.__w) { Combat.Audio.__w = 1; const c = Combat.Audio.create;
    Combat.Audio.create = o => { const s = c(o), p = s.play; s.play = (n, a) => { log('c', n, a); return p(n, a); }; return s; }; }
  if (window.SuperAudio && !SuperAudio.__w) { SuperAudio.__w = 1; const p = SuperAudio.play, bd = SuperAudio.bed;
    SuperAudio.play = (n, a) => { log('s', n, a); return p(n, a); }; if (bd) SuperAudio.bed = (b, ph) => { log('m', 'sb-' + b + '-' + Math.max(1, Math.min(3, ph))); return bd(b, ph); }; }
  setTimeout(wrap, 30);
})();"""
TYPER = """ms => { clearInterval(window.__ty); window.__ty = setInterval(() => { const s = _wb.spx(); if (s && s.isOpen && s.isOpen()) { const n = document.querySelector('.spx-card .spx-name'); if (n) s.type(n.dataset.name); return; } const w = window._wb && _wb.stack(); if (w) _wb.type(w + ' '); }, ms); }"""
parts = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--autoplay-policy=no-user-gesture-required'])
    # ---- the World Boss ----
    vd = os.path.join(WORK, 'wb'); ctx = b.new_context(viewport={'width': 1280, 'height': 720}, record_video_dir=vd, record_video_size={'width': 1280, 'height': 720})
    ctx.add_init_script(INIT); pg = ctx.new_page(); t_start = time.time()
    pg.goto(f'http://localhost:{PORT}/index.html#/boss'); pg.wait_for_selector('[data-k="join"]'); time.sleep(0.6)
    pg.keyboard.press('Enter'); pg.wait_for_selector('.wbt-top'); t_in = time.time(); mk = {}
    time.sleep(3.3); mk['go'] = time.time(); pg.evaluate(TYPER, 330); time.sleep(3.5)
    pg.evaluate("_wb.setFrac(0.684)"); time.sleep(0.8)
    t0 = time.time(); stopped = False
    while time.time() - t0 < 14:   # stop typing just before an attack opens, so the alert row shows it
        nx = pg.evaluate("_wb.next()")
        if not stopped and nx is not None and 0 < nx < 2400: pg.evaluate("clearInterval(window.__ty)"); stopped = True
        m = pg.evaluate("_wb.mech().filter(x => x.kind === 'block').map(x => [x.due, x.word])")
        if m and m[0][0] < 2200: mk['attack'] = time.time(); time.sleep(0.9); pg.evaluate("w => _wb.type(w + ' ')", m[0][1]); break
        time.sleep(0.1)
    mk.setdefault('attack', time.time() - 2.5)
    pg.evaluate(TYPER, 330); time.sleep(2.2); pg.evaluate("clearInterval(window.__ty)")
    pg.evaluate("_wb.setCombo(24)"); time.sleep(0.2); mk['select'] = time.time(); pg.evaluate("_wb.type(_wb.stack() + ' ')"); time.sleep(1.6)
    pg.evaluate("(() => { const s = _wb.spx(), n = [...document.querySelectorAll('.spx-card .spx-name')].map(x => x.dataset.name).find(x => /storm|blade|nova/.test(x)) || document.querySelector('.spx-card .spx-name').dataset.name; s.type(n); })()")
    mk['pick'] = time.time(); time.sleep(3.4); pg.evaluate(TYPER, 330); time.sleep(2.5)
    pg.evaluate("_wb.setFrac(0.0004)"); pg.wait_for_function("() => _wb.state().defeatedAt", timeout=20000); mk['kill'] = time.time(); pg.evaluate("clearInterval(window.__ty)")
    time.sleep(6.2); t_end = time.time()
    snd = pg.evaluate("window.__snd")
    # render each distinct sound once, through the game's own offline renderers
    uniq = {}
    for k, n, a, _ in snd:
        if k in 'bc' and (k, n, a) not in uniq: uniq[(k, n, a)] = None
    for key in list(uniq):
        k, n, a = key
        try: uniq[key] = pg.evaluate("([k, n, a]) => (k === 'b' ? BossAudio.renderFx(n, a, 2.5) : Combat.Audio.render(n, a, 2.5)).then(x => Array.from(x)).catch(() => null)", [k, n, a])
        except Exception: uniq[key] = None
    ctx.close()
    cf = t_in - t_start - 0.4
    ranges = [(mk['go'], mk['go'] + 3), (mk['attack'] - 0.3, mk['attack'] + 2.6), (mk['select'] - 0.2, mk['pick'] + 3.6), (mk['kill'] - 0.4, mk['kill'] + 6.6)]
    parts.append(dict(dir=vd, t_start=t_start, cut_from=cf, cut_to=t_end - t_start, snd=snd, uniq=uniq, ranges=[(a - t_start - cf, b2 - t_start - cf) for a, b2 in ranges]))
    # ---- the Kernel Hydra ----
    vd = os.path.join(WORK, 'sb'); ctx = b.new_context(viewport={'width': 1280, 'height': 720}, record_video_dir=vd, record_video_size={'width': 1280, 'height': 720})
    ctx.add_init_script(INIT); pg = ctx.new_page(); t_start = time.time()
    pg.goto(f'http://localhost:{PORT}/index.html#/superboss/stream/hydra/normal')
    pg.wait_for_function("() => window._sb && document.querySelector('.sbt-top')"); time.sleep(0.5)
    t_in = time.time(); pg.evaluate("_sb.start()"); time.sleep(3.3); mk = {'go': time.time()}; pg.evaluate("_sb.bot(100)")
    time.sleep(2.0); pg.evaluate("_sb.support('shield', 'nova_k')"); time.sleep(1.5)
    pg.evaluate("_sb.hp(0.006)"); pg.wait_for_function("() => _sb.state().status === 'finish'", timeout=30000); mk['finish'] = time.time()
    pg.wait_for_function("() => _sb.state().status === 'won'", timeout=30000); mk['won'] = time.time()
    time.sleep(4.0); t_end = time.time(); pg.evaluate("_sb.bot(0)")
    snd = pg.evaluate("window.__snd")
    uniq = {}
    for k, n, a, _ in snd:
        if k in 'sc' and (k, n, a) not in uniq: uniq[(k, n, a)] = None
    for key in list(uniq):
        k, n, a = key
        try: uniq[key] = pg.evaluate("([k, n, a]) => (k === 's' ? SuperAudio.render(n, a, 2.5) : Combat.Audio.render(n, a, 2.5)).then(x => Array.from(x)).catch(() => null)", [k, n, a])
        except Exception: uniq[key] = None
    ctx.close(); b.close()
    cf = t_in - t_start - 0.2
    ranges = [(mk['go'], mk['go'] + 3.5), (mk['finish'] - 0.3, mk['won'] + 3.4)]
    parts.append(dict(dir=vd, t_start=t_start, cut_from=cf, cut_to=t_end - t_start, snd=snd, uniq=uniq, ranges=[(a - t_start - cf, b2 - t_start - cf) for a, b2 in ranges]))

def music(name, secs):
    f = os.path.join(ROOT, 'audio', name + '.mp3')
    if not os.path.exists(f): return np.zeros(int(secs * SR), np.float32)
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-t', str(secs), '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True).stdout
    return np.frombuffer(raw, np.float32).copy()

segs = []
for i, pt in enumerate(parts):
    vid = glob.glob(os.path.join(pt['dir'], '*.webm'))[0]
    dur = pt['cut_to'] - pt['cut_from']
    seg = os.path.join(WORK, f'seg{i}.mp4')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', f"{pt['cut_from']:.2f}", '-i', vid, '-t', f'{dur:.2f}', '-r', '30', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-an', seg], check=True)
    mix = np.zeros(int((dur + 3) * SR), np.float32)
    t0 = pt['t_start'] + pt['cut_from']
    # music: each track from the moment the page started it, under the effects
    ms = [(s[3] / 1000 - t0, s[1]) for s in pt['snd'] if s[0] == 'm']
    for j, (at, name) in enumerate(ms):
        end = ms[j + 1][0] if j + 1 < len(ms) else dur
        if end <= 0: continue
        a = max(0, at); m = music(name, end - a + 0.1) * 0.32
        s0 = int(a * SR); n = min(len(m), len(mix) - s0); mix[s0:s0 + n] += m[:n]
    for k, n, a, ts in pt['snd']:
        if k == 'm': continue
        x = pt['uniq'].get((k, n, a))
        if not x: continue
        at = ts / 1000 - t0
        if at < 0 or at > dur: continue
        x = np.asarray(x, np.float32); s0 = int(at * SR); m = min(len(x), len(mix) - s0); mix[s0:s0 + m] += x[:m] * 0.9
    mix = mix[:int(dur * SR)]
    peak = np.abs(mix).max() or 1
    if peak > 0.89: mix *= 0.89 / peak   # no clipping
    wav = os.path.join(WORK, f'seg{i}.wav')
    with wave.open(wav, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((mix * 32767).astype(np.int16).tobytes())
    av = os.path.join(WORK, f'av{i}.mp4')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', seg, '-i', wav, '-c:v', 'copy', '-c:a', 'aac', '-b:a', '160k', '-shortest', av], check=True)
    segs.append(av); print('part', i, 'seconds', round(dur, 1), 'sounds', sum(1 for s in pt['snd'] if s[0] != 'm'), 'peak', round(float(peak), 2), flush=True)
# the edit: the moments that matter from each part, hard cuts between them
cuts = []
for i, pt in enumerate(parts):
    for j, (a, b2) in enumerate(pt['ranges']):
        c = os.path.join(WORK, f'cut{i}_{j}.mp4')
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', f'{max(0, a):.2f}', '-i', segs[i], '-t', f'{b2 - max(0, a):.2f}', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-r', '30',
                        '-af', 'afade=t=in:d=0.05,areverse,afade=t=in:d=0.08,areverse', '-c:a', 'aac', '-b:a', '160k', c], check=True)
        cuts.append(c)
segs = cuts
print('edit seconds', round(sum(b2 - max(0, a) for pt in parts for a, b2 in pt['ranges']), 1), flush=True)
lst = os.path.join(WORK, 'list.txt'); open(lst, 'w').write(''.join(f"file '{s}'\n" for s in segs))
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', lst, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-c:a', 'aac', '-b:a', '160k', OUT], check=True)
print('saved', OUT, flush=True)
