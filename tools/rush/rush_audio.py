"""Sound for slowed headless Boss Rush recordings (1 Dec 2026), after tools/superboss/sb_audio.py.

Headless Chrome records no sound and the recorder slows the page's clock, so this logs every sound call with its
game time (RushAudio's music, stinger, effects and titan sounds, the combat layer's tier and spell sounds and the
fight moves' sounds), renders the log offline at real speed with the game's own audio code
(tools/rush/audio_render.html) and muxes it onto the MP4.

    ctx.add_init_script(CLOCK); ctx.add_init_script(rush_audio.INIT_JS)
    sync = rush_audio.flash(page) ... log = rush_audio.log(page) ... v_s = rush_audio.find_flash(raw)
    t0 = rush_audio.render(log, wav, port); rush_audio.mux(mp4, wav, out, (cut_ms - t0) / 1000)
"""
import base64, re, subprocess

INIT_JS = r"""(() => {
  const L = window.__rushAudioLog = [];
  const push = (k, fn, a) => { let b = a; try { b = JSON.parse(JSON.stringify(a)); } catch (e) { b = []; } L.push({ t: performance.now(), k, fn, a: b }); };
  const RA_FNS = ['music', 'sting', 'duck', 'quiet', 'play', 'titan', 'titanStop', 'stop'];
  let RA;
  Object.defineProperty(window, 'RushAudio', { configurable: true, get: () => RA, set: v => {
    RA = v;
    if (v) for (const n of RA_FNS) { const f = v[n]; if (typeof f !== 'function') continue; v[n] = function (...a) { push('ra', n, a); return f.apply(this, a); }; }
  } });
  const C0 = window.Combat || {};
  const wrapCreate = (key, tag) => { let X; Object.defineProperty(C0, key, { configurable: true, enumerable: true, get: () => X, set: v => {
    X = v;
    if (v && typeof v.create === 'function') { const cr = v.create; v.create = function (o) { const inst = cr.call(this, o); const p = inst.play; inst.play = function (...a) { push(tag, 'play', a); return p.apply(this, a); }; return inst; }; }
  } }); };
  wrapCreate('Audio', 'ca'); wrapCreate('MovesSfx', 'ms');
  window.Combat = C0;
})();"""


def flash(page, ms=600):
    return page.evaluate("""ms => { const d = document.createElement('div'); d.style.cssText = 'position:fixed;left:0;top:0;width:96px;height:96px;background:#fff;z-index:2147483647';
      document.body.append(d); const t = performance.now(); setTimeout(() => d.remove(), ms); return t; }""", ms)


def log(page):
    return page.evaluate('window.__rushAudioLog || []')


def find_flash(video):
    r = subprocess.run(['ffmpeg', '-v', 'info', '-i', video, '-vf', 'crop=48:48:24:24,scale=1:1,showinfo', '-f', 'null', '-'], capture_output=True, text=True)
    for line in r.stderr.splitlines():
        m = re.search(r'pts_time:([\d.]+).*?mean:\[(\d+)', line)
        if m and int(m.group(2)) > 225:
            return float(m.group(1))
    raise RuntimeError('no sync flash in ' + video)


def raw_at(game_ms, sync_ms, flash_s, slow):
    return flash_s + (game_ms - sync_ms) / 1000.0 / slow


def render(entries, out_wav, port):
    from playwright.sync_api import sync_playwright
    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--autoplay-policy=no-user-gesture-required'])
        page = b.new_page(); errs = []
        page.on('pageerror', lambda e: errs.append(str(e)))
        page.goto(f'http://127.0.0.1:{port}/tools/rush/audio_render.html')
        page.wait_for_function('!!window.renderLog && !!window.RushAudio')
        res = page.evaluate('log => renderLog(log)', entries)
        b.close()
    with open(out_wav, 'wb') as f:
        f.write(base64.b64decode(res['wav']))
    print(f"audio: {res['calls']} calls, {res['secs']:.1f} s, peak {res['peak']} dBFS" + (f', errors {errs[:3]}' if errs else ''))
    return res['t0'], res['peak']


def mux(video, wav, out, offset):
    a = ['-ss', f'{offset:.3f}', '-i', wav] if offset >= 0 else ['-i', wav]
    af = [] if offset >= 0 else ['-af', f'adelay={int(-offset * 1000)}:all=1']
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', video, *a, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', *af, '-c:a', 'aac', '-b:a', '192k', '-shortest', out], check=True)
