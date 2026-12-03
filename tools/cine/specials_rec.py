"""A video of the combo specials in Boss Rush, one after another, on a fixed-step game clock, with their sounds.
Every frame is the game time it should be however slow the renderer is. The specials' sounds (Combat.Audio) are logged
with their game time and rendered offline one by one, then mixed onto the video at those times.

python3 tools/cine/specials_rec.py <out.mp4> [ids,comma] [--port 8812] [--fps 24] [--secs 3.2]
Run it under the render lock.
"""
import argparse, base64, json, os, shutil, subprocess, time, wave
import numpy as np
from playwright.sync_api import sync_playwright
ap = argparse.ArgumentParser()
ap.add_argument('out'); ap.add_argument('ids', nargs='?', default='')
ap.add_argument('--port', type=int, default=8812); ap.add_argument('--fps', type=int, default=24); ap.add_argument('--secs', type=float, default=3.2)
a = ap.parse_args()
only = [x for x in a.ids.split(',') if x]
STEP = 1000 / a.fps
CLOCK = r"""(() => {
  const STEP = %s, pn = performance.now.bind(performance), d0 = Date.now();
  let V = pn();
  const K = window.__clk = { until: Infinity, v: () => V, frames: 0 };
  performance.now = () => V; Date.now = () => d0 + V;
  const raf = window.requestAnimationFrame.bind(window);
  let q = [], id = 1e6, timers = [];
  window.requestAnimationFrame = cb => { const i = ++id; q.push([i, cb]); return i; };
  window.cancelAnimationFrame = i => { q = q.filter(x => x[0] !== i); };
  window.setTimeout = (f, ms, ...x) => { const i = ++id; timers.push({ i, at: V + (+ms || 0), f, x }); return i; };
  window.setInterval = (f, ms, ...x) => { const i = ++id; timers.push({ i, at: V + Math.max(4, +ms || 0), f, x, iv: Math.max(4, +ms || 0) }); return i; };
  window.clearTimeout = window.clearInterval = i => { timers = timers.filter(t => t.i !== i); };
  function tick() {
    if (V < K.until) { V += STEP; K.frames++; }
    for (let n = 0; n < 50; n++) {
      let bi = -1; for (let j = 0; j < timers.length; j++) if (timers[j].at <= V && (bi < 0 || timers[j].at < timers[bi].at)) bi = j;
      if (bi < 0) break;
      const t = timers[bi]; if (t.iv) t.at += t.iv; else timers.splice(bi, 1);
      try { typeof t.f === 'function' ? t.f(...t.x) : 0; } catch (e) { console.error(e); }
    }
    const cbs = q; q = [];
    for (const [, cb] of cbs) { try { cb(V); } catch (e) { console.error(e); } }
    raf(tick);
  }
  raf(tick);
  try { for (const k of ['wpm-skip-intro','wpm-fell-in','wpm-boss-trained','buddy-met']) localStorage.setItem(k, '1'); } catch (e) {}
  window.__camForce = true;
  // the sounds: every Combat.Audio play() logged with its game time
  window.__snd = [];
  const hook = () => { if (!window.Combat || !Combat.Audio || Combat.Audio.__hooked) return; const c0 = Combat.Audio.create; Combat.Audio.create = o => { const x = c0(o), p0 = x.play; x.play = (n, arg) => { window.__snd.push([n, arg, V]); return p0(n, arg); }; return x; }; Combat.Audio.__hooked = true; };
  const iv = setInterval(hook, 50);
})();""" % STEP
fdir = '/tmp/specrec'; shutil.rmtree(fdir, ignore_errors=True); os.makedirs(fdir)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    pg = b.new_page(viewport={'width': 1280, 'height': 720}); pg.add_init_script(CLOCK)
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    J = pg.evaluate
    def adv(secs):
        J(f"__clk.until = __clk.v() + {secs * 1000}")
        while J("__clk.v() < __clk.until"): time.sleep(0.03)
    pg.goto(f'http://127.0.0.1:{a.port}/index.html#/play/rush')
    J("__clk.until = __clk.v()")
    t0 = time.time()
    while not J("!!window._rush"):
        J("__clk.until = __clk.v() + 200"); time.sleep(0.2)
        if time.time() - t0 > 90: raise SystemExit('no _rush')
    adv(3); J("_rush.start()"); adv(4); J("_rush.jump(2)"); adv(16)
    J("document.querySelectorAll('.buddy').forEach(b => b.remove())")
    spells = J("Combat.SPELLS().filter(s => !s.cine).map(s => ({ id: s.id, name: s.name || s.word }))")
    n = 0; T0 = None; marks = []
    for sp in spells:
        sid = sp['id']
        if only and sid not in only: continue
        J("_rush.heal(); _rush.setHp && _rush.setHp(1)")
        if T0 is None: T0 = J("__clk.v()"); J("window.__snd = []")
        marks.append((sid, (J("__clk.v()") - T0) / 1000))
        J(f"_rush.special('{sid}')")
        L = a.secs + (2.2 if sid in ('cryo-lock', 'kernel-panic', 'void-sphere', 'electro-storm') else 0)
        for k in range(int(L * a.fps)):
            adv(1 / a.fps); n += 1
            pg.screenshot(path=f'{fdir}/f{n:05d}.jpg', type='jpeg', quality=88)
        print(sid, 'done', n, flush=True)
    total = (J("__clk.v()") - T0) / 1000
    log = J("window.__snd")
    # each logged sound rendered on its own offline context, then mixed at its game time
    data = pg.evaluate("""async ([log, t0]) => { const out = [];
      for (const [n, arg, v] of log) { try {
        const oc = new OfflineAudioContext(2, 44100 * 2.5, 44100), A = Combat.Audio.create({ ctx: () => oc, out: () => oc.destination, on: () => true });
        A.play(n, arg); const buf = await oc.startRendering();
        const enc = x => { const u = new Uint8Array(x.buffer); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
        out.push([(v - t0) / 1000, enc(buf.getChannelData(0)), enc(buf.getChannelData(1))]); } catch (e) {} }
      return out; }""", [log, T0])
    print('sounds', len(log), 'rendered', len(data), 'errors', errs[:5])
    b.close()
sr = 44100; mix = np.zeros((int((total + 3) * sr), 2), np.float32)
for t, l, r in data:
    if t < 0: continue
    L = np.frombuffer(base64.b64decode(l), np.float32); R = np.frombuffer(base64.b64decode(r), np.float32)
    i = int(t * sr); m = min(len(L), len(mix) - i)
    if m > 0: mix[i:i + m, 0] += L[:m]; mix[i:i + m, 1] += R[:m]
pk = np.abs(mix).max()
if pk > 0.89: mix *= 0.89 / pk
mix = mix[:int(total * sr)]
with wave.open(f'{fdir}/a.wav', 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(sr); w.writeframes((np.clip(mix, -1, 1) * 32767).astype('<i2').tobytes())
# a label for each special, top left
dt = ','.join(f"drawtext=fontfile=/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf:text='{s.replace('-', ' ').upper()}':x=24:y=640:fontsize=30:fontcolor=white:box=1:boxcolor=black@0.55:boxborderw=10:enable='between(t,{t:.2f},{(marks[i + 1][1] if i + 1 < len(marks) else total):.2f})'" for i, (s, t) in enumerate(marks))
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-framerate', str(a.fps), '-i', f'{fdir}/f%05d.jpg', '-i', f'{fdir}/a.wav', '-vf', dt, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p',
                '-c:a', 'aac', '-b:a', '160k', '-shortest', '-movflags', '+faststart', a.out], check=True)
print('wrote', a.out, json.dumps(marks))
