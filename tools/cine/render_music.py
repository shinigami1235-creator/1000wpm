"""Render a cutscene's music cue offline in headless Chrome (js/app/combat/cine/score.js) to WAV and MP3, and print
its peak and loudness.  python3 tools/cine/render_music.py doom 12.6 out.mp3   (BASE=http://localhost:8796/)"""
import sys, os, base64, subprocess, numpy as np, wave
from playwright.sync_api import sync_playwright
name, secs, out = sys.argv[1], float(sys.argv[2]), sys.argv[3]
BASE = os.environ.get('BASE', 'http://localhost:8796/')
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--autoplay-policy=no-user-gesture-required'])
    pg = b.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(BASE + 'tools/cine/index.html?nogame=1')
    pg.wait_for_function('window.CineScore')
    data = pg.evaluate("""async ([n, s]) => { const buf = await CineScore.render(n, s);
      const enc = a => { const u = new Uint8Array(a.buffer); let str = ''; for (let i = 0; i < u.length; i += 0x8000) str += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(str); };
      return [enc(buf.getChannelData(0)), enc(buf.getChannelData(1))]; }""", [name, secs])
    b.close()
    if errs: print('\n'.join(errs))
L = np.frombuffer(base64.b64decode(data[0]), dtype=np.float32); R = np.frombuffer(base64.b64decode(data[1]), dtype=np.float32)
st = np.stack([L, R], 1)
peak = np.abs(st).max(); print(f'peak {20*np.log10(peak+1e-12):.2f} dBFS')
wav = out.rsplit('.', 1)[0] + '.wav'
pcm = (np.clip(st, -1, 1) * 32767).astype('<i2')
with wave.open(wav, 'wb') as w: w.setnchannels(2); w.setsampwidth(2); w.setframerate(44100); w.writeframes(pcm.tobytes())
if out.endswith('.mp3'):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', wav, '-b:a', '192k', out], check=True)
r = subprocess.run(['ffmpeg', '-hide_banner', '-i', wav, '-af', 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True).stderr
print('\n'.join(l for l in r.splitlines()[-12:] if 'I:' in l or 'Peak:' in l or 'LRA:' in l))
