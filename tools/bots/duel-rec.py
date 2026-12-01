"""A review video of a whole Clash between two bots, with sound (tools/bots, 1 Dec 2026).
  python3 tools/bots/duel-rec.py OUT.mp4 [--port 8800] [--slow 0.12] [--seed 7] [--max 260]
The page runs on a slowed clock (headless WebGL is slow) and the video is sped back up. Sound: every AudioContext the
page makes is one OfflineAudioContext whose currentTime is the page's (slowed) game clock, so every sound the duel
plays is scheduled at its true game time; it is rendered at real speed at the end and muxed on. A magenta square in
the corner at the start and the end lines the raw video up with game time. Wrap it in `flock /home/claude/wt/render.lock`.
Needs Playwright, Chrome and ffmpeg.
"""
import argparse, base64, json, os, shutil, subprocess, time, wave
from playwright.sync_api import sync_playwright
ap = argparse.ArgumentParser(); ap.add_argument('out'); ap.add_argument('--port', default='8800'); ap.add_argument('--slow', type=float, default=0.12)
ap.add_argument('--seed', type=int, default=7); ap.add_argument('--max', type=float, default=260, help='game seconds at most')
ap.add_argument('--size', default='1280x720'); ap.add_argument('--hp', type=int, default=0, help='round HP for both sides (a shorter duel), 0 keeps the game\'s')
a = ap.parse_args(); S = a.slow; W, H = map(int, a.size.split('x')); SR = 32000
INIT = """(() => { const S = %s, p0 = performance.now(), d0 = Date.now(), pn = performance.now.bind(performance), dn = Date.now;
  performance.now = () => p0 + (pn() - p0) * S; Date.now = () => d0 + (dn() - d0) * S;
  const st = window.setTimeout, si = window.setInterval, raf = window.requestAnimationFrame;
  window.setTimeout = (f, ms, ...x) => st(f, (ms || 0) / S, ...x); window.setInterval = (f, ms, ...x) => si(f, (ms || 0) / S, ...x);
  window.requestAnimationFrame = cb => raf(() => cb(performance.now()));
  let s = %d >>> 0; Math.random = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  try { localStorage.setItem('wpm-skip-intro','1'); localStorage.setItem('wpm-fell-in','1'); localStorage.setItem('wpm-boss-trained','1'); localStorage.setItem('buddy-met','1'); localStorage.setItem('wpm-sound','1'); } catch (e) {}
  window.__fullQuality = true;%s
  // one offline context on the game clock for every sound
  const T0 = performance.now();
  class Warp extends OfflineAudioContext {
    get currentTime() { return Math.max(0, (performance.now() - T0) / 1000); }
    get state() { return 'running'; }
    resume() { return Promise.resolve(); } suspend() { return Promise.resolve(); } close() { return Promise.resolve(); }
  }
  let ctx = null;
  const make = function () { return ctx || (ctx = new Warp(2, Math.ceil(%d * %s), %d)); };
  window.AudioContext = window.webkitAudioContext = make;
  window.__warp = { T0, ctx: () => ctx };
})();""" % (S, a.seed, (' window.__netTest = { hp: %d };' % a.hp) if a.hp else '', SR, a.max, SR)
FLASH = """() => { const d = document.createElement('div'); d.style.cssText = 'position:fixed;left:0;top:0;width:48px;height:48px;background:#ff00ff;z-index:99999';
  document.body.appendChild(d); const t = performance.now(); setTimeout(() => d.remove(), 500); return t; }"""
RENDER = """async () => { const c = window.__warp.ctx(); if (!c) return null; const b = await OfflineAudioContext.prototype.startRendering.call(c);
  const L = b.getChannelData(0), R = b.getChannelData(1), n = b.length, out = new Int16Array(n * 2);
  for (let i = 0; i < n; i++) { out[i * 2] = Math.max(-1, Math.min(1, L[i])) * 32767; out[i * 2 + 1] = Math.max(-1, Math.min(1, R[i])) * 32767; }
  window.__pcm = new Uint8Array(out.buffer); return n; }"""
CHUNK = """i => { const u = window.__pcm.subarray(i, i + 3000000); let s = ''; for (let k = 0; k < u.length; k += 32768) s += String.fromCharCode.apply(null, u.subarray(k, k + 32768)); return btoa(s); }"""
vdir = '/tmp/duel-rec-raw'; shutil.rmtree(vdir, ignore_errors=True)
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'])
    ctx = b.new_context(viewport={'width': W, 'height': H}, bypass_csp=True, record_video_dir=vdir, record_video_size={'width': W, 'height': H})
    ctx.add_init_script(INIT)
    pg = ctx.new_page(); pg.set_default_timeout(3600000); errs = []
    pg.on('pageerror', lambda e: errs.append('pageerror ' + str(e)))
    cdp = ctx.new_cdp_session(pg); cdp.send('Animation.enable'); cdp.send('Animation.setPlaybackRate', {'playbackRate': S})
    J = pg.evaluate
    pg.goto(f'http://127.0.0.1:{a.port}/index.html#/duel/watch')
    pg.wait_for_function("window._duel && window._duel.scene() && window._duel.scene().info() && !window._duel.scene().info().warming", timeout=3600000)
    J("document.querySelectorAll('.buddy').forEach(b => b.remove())")
    g1 = J(FLASH); time.sleep(1.2 / S)
    pg.wait_for_function("!document.querySelector('[data-load]')", timeout=3600000)
    gs = J('performance.now()') - 300   # the clip starts at the countdown
    t0 = J('window.__warp.T0')
    while True:
        st = J("(() => { const e = document.querySelector('[data-end]'); return e && !e.hidden; })()")
        if st or J('performance.now()') - gs > (a.max - 20) * 1000: break
        time.sleep(2)
    time.sleep(4 / S)
    ge = J('performance.now()')
    g2 = J(FLASH); time.sleep(1.0 / S)
    n = J(RENDER)
    pcm = b''
    if n:
        i = 0
        while i < n * 4: pcm += base64.b64decode(J(CHUNK, i)); i += 3000000
    vpath = pg.video.path(); ctx.close(); b.close()
wav = '/tmp/duel-rec.wav'
with wave.open(wav, 'wb') as w: w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm)
# where the two magenta squares are in the raw video
raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', vpath, '-vf', 'crop=32:32:4:4,scale=1:1,fps=10', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], capture_output=True).stdout
hits = [i / 10 for i in range(len(raw) // 3) if raw[i * 3] > 200 and raw[i * 3 + 1] < 80 and raw[i * 3 + 2] > 200]
groups = [hits[0]] + [h for k, h in enumerate(hits[1:], 1) if h - hits[k - 1] > 1]
v1, v2 = groups[0], groups[-1]
F = (v2 - v1) / ((g2 - g1) / 1000)          # raw seconds per game second (about 1 / slow)
rs, re = v1 + (gs - g1) / 1000 * F, v1 + (ge - g1) / 1000 * F
vid = '/tmp/duel-rec-v.mp4'
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', f'{rs:.3f}', '-to', f'{re:.3f}', '-i', vpath, '-vf', f'setpts=(PTS-STARTPTS)/{F:.5f},fps=30', '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', vid], check=True)
off = (gs - t0) / 1000
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', vid, '-ss', f'{off:.3f}', '-i', wav, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', a.out], check=True)
print(json.dumps({'out': a.out, 'game_s': round((ge - gs) / 1000, 1), 'raw_per_game': round(F, 3), 'flashes': groups, 'audio_offset': round(off, 2), 'errors': errs[:5]}))
