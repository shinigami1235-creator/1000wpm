"""Sound for slowed headless World Boss recordings (tools/wb/rec_raid.py), after tools/superboss/sb_audio.py.

Headless Chrome records no sound and the recorder runs the page on a slowed clock, so every sound call is logged with
its time on the page's game clock (BossAudio, WBAudio and the combat layer's Combat.Audio), rendered offline at real
speed with the game's own audio code (tools/wb/audio_render.html) and muxed onto the MP4.
    ctx.add_init_script(CLOCK); ctx.add_init_script(wb_audio.INIT_JS)
    sync = wb_audio.flash(page) ... log = wb_audio.log(page) ... wb_audio.render(log, wav, base) -> t0
Needs Playwright, Chrome and ffmpeg."""
import base64, json, re, subprocess

INIT_JS = r"""(() => {
  const L = window.__wbAudioLog = [];
  const push = (k, fn, a) => { let b = a; try { b = JSON.parse(JSON.stringify(a)); } catch (e) { b = []; } L.push({ t: performance.now(), k, fn, a: b }); };
  const wrap = (name, key, fns) => { let O; Object.defineProperty(window, name, { configurable: true, get: () => O, set: v => { O = v;
    if (v) for (const n of fns) { const f = v[n]; if (typeof f !== 'function') continue; v[n] = function (...a) { push(key, n, a); return f.apply(this, a); }; } } }); };
  wrap('BossAudio', 'ba', ['phase', 'victory', 'play', 'cut', 'uncut', 'threat', 'silence', 'faceoff', 'faceoffSet', 'duck', 'stop']);
  wrap('WBAudio', 'wa', ['bed', 'sting', 'play', 'stop']);
  const C0 = window.Combat || {};
  let CA;
  Object.defineProperty(C0, 'Audio', { configurable: true, enumerable: true, get: () => CA, set: v => {
    CA = v;
    if (v && typeof v.create === 'function') { const cr = v.create; v.create = function (o) { const inst = cr.call(this, o); const p = inst.play; inst.play = function (...a) { push('ca', 'play', a); return p.apply(this, a); }; return inst; }; }
  } });
  window.Combat = C0;
})();"""


def flash(page, ms=600):
    return page.evaluate("""ms => { const d = document.createElement('div'); d.style.cssText = 'position:fixed;left:0;top:0;width:96px;height:96px;background:#f0f;z-index:2147483647';
      document.body.append(d); const t = performance.now(); setTimeout(() => d.remove(), ms); return t; }""", ms)


def log(page):
    return page.evaluate('window.__wbAudioLog || []')


def find_flashes(video):
    r = subprocess.run(['ffmpeg', '-v', 'info', '-i', video, '-vf', 'crop=48:48:24:24,scale=1:1,showinfo', '-f', 'null', '-'], capture_output=True, text=True)
    out, was = [], False
    for line in r.stderr.splitlines():
        m = re.search(r'pts_time:([\d.]+).*?mean:\[(\d+) (\d+) (\d+)', line)
        if not m: continue
        on = int(m.group(3)) > 175 and int(m.group(4)) > 185
        if on and not was: out.append(float(m.group(1)))
        was = on
    if not out: raise RuntimeError('no sync flash in ' + video)
    return out


def raw_at(game_ms, sync_ms, flash_s, slow, sync2_ms=None, flash2_s=None):
    if sync2_ms is not None and flash2_s is not None and sync2_ms > sync_ms:
        return flash_s + (game_ms - sync_ms) * (flash2_s - flash_s) / (sync2_ms - sync_ms)
    return flash_s + (game_ms - sync_ms) / 1000.0 / slow


def render(entries, out_wav, base):
    from playwright.sync_api import sync_playwright
    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--autoplay-policy=no-user-gesture-required'])
        page = b.new_page(); errs = []
        page.on('pageerror', lambda e: errs.append(str(e)))
        page.goto(base + 'tools/wb/audio_render.html')
        page.wait_for_function('!!window.renderLog && !!window.BossAudio && !!window.WBAudio')
        res = page.evaluate('log => renderLog(log)', entries)
        b.close()
    with open(out_wav, 'wb') as f: f.write(base64.b64decode(res['wav']))
    print(f"audio: {res['calls']} calls, {res['secs']:.1f} s, peak {res['peak']} dBFS" + (f', errors {errs[:3]}' if errs else ''))
    return res['t0']


def mux(video, wav, out, offset):
    a = ['-ss', f'{offset:.3f}', '-i', wav] if offset >= 0 else ['-i', wav]
    af = [] if offset >= 0 else ['-af', f'adelay={int(-offset * 1000)}:all=1']
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', video, *a, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', *af, '-c:a', 'aac', '-b:a', '192k', '-shortest', out], check=True)
