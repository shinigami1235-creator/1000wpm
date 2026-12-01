"""Sound for slowed headless Superboss recordings (29 Nov 2026).

Headless Chrome records no sound, and the recorders run the page on a slowed clock, so a direct capture couldn't line
up anyway. This logs every sound call during the recording with its time on the page's game clock, renders the log
offline at real speed with the game's own audio code (tools/superboss/audio_render.html), and muxes it onto the MP4.

In a Playwright recorder (see tools/superboss/rec_finish.py for a full one):
    import sb_audio
    ctx.add_init_script(CLOCK)                  # the slowed clock first
    ctx.add_init_script(sb_audio.INIT_JS)       # then the log: window.__sbAudioLog
    ... page loaded ...
    sync = sb_audio.flash(page)                 # a magenta square in the corner, its game time (ms); again at the end
    ... record, and keep game times of the cut: page.evaluate('performance.now()') ...
    log = sb_audio.log(page)
    ... close the context so the video is written ...
    v = sb_audio.find_flashes(raw_video)        # the flashes' times in the raw video (s)
    raw = sb_audio.raw_at(game_ms, sync, v[0], slow, sync2, v[-1])    # a game time's place in the raw video, for the trim
    sb_audio.render(log, wav, port)              # -> t0, the game time of the wav's first sample
    sb_audio.mux(mp4, wav, out, (cut_game_ms - t0) / 1000)

CLI:
    python3 tools/superboss/sb_audio.py render <log.json> <out.wav> [--port 8817]
    python3 tools/superboss/sb_audio.py mux <video.mp4> <audio.wav> <out.mp4> <audio offset s>
    python3 tools/superboss/sb_audio.py onsets <video.mp4> [threshold dB]   loud onsets in the audio track (sync checks)
Needs Playwright, Chrome and ffmpeg.
"""
import base64, json, re, subprocess, sys

# wraps the public SuperAudio calls and every Combat.Audio instance's play() as the scripts load; times are the
# page's performance.now(), which the recorders slow down, so they are game time
INIT_JS = r"""(() => {
  const L = window.__sbAudioLog = [];
  const push = (k, fn, a) => { let b = a; try { b = JSON.parse(JSON.stringify(a)); } catch (e) { b = []; } L.push({ t: performance.now(), k, fn, a: b }); };
  const SA_FNS = ['bed', 'track', 'enrage', 'victory', 'defeat', 'finisher', 'play', 'duck', 'stop', 'setOn', 'setVol'];
  let SA;
  Object.defineProperty(window, 'SuperAudio', { configurable: true, get: () => SA, set: v => {
    SA = v;
    if (v) for (const n of SA_FNS) { const f = v[n]; if (typeof f !== 'function') continue; v[n] = function (...a) { push('sa', n, a); return f.apply(this, a); }; }
  } });
  const C0 = window.Combat || {};
  let CA;
  Object.defineProperty(C0, 'Audio', { configurable: true, enumerable: true, get: () => CA, set: v => {
    CA = v;
    if (v && typeof v.create === 'function') { const cr = v.create; v.create = function (o) { const inst = cr.call(this, o); const p = inst.play; inst.play = function (...a) { push('ca', 'play', a); return p.apply(this, a); }; return inst; }; }
  } });
  window.Combat = C0;
})();"""


def flash(page, ms=600):
    """Shows a magenta square in the top left corner for ms of game time; returns its game time (ms). Call it once after the
    page has loaded and once more at the end: find_flashes() finds both in the raw video, and raw_at() maps between them."""
    return page.evaluate("""ms => { const d = document.createElement('div'); d.style.cssText = 'position:fixed;left:0;top:0;width:96px;height:96px;background:#f0f;z-index:2147483647';
      document.body.append(d); const t = performance.now(); setTimeout(() => d.remove(), ms); return t; }""", ms)


def log(page):
    return page.evaluate('window.__sbAudioLog || []')


def find_flashes(video):
    """The times (s) in the raw video where the magenta corner square appears."""
    r = subprocess.run(['ffmpeg', '-v', 'info', '-i', video, '-vf', 'crop=48:48:24:24,scale=1:1,showinfo', '-f', 'null', '-'], capture_output=True, text=True)
    out, was = [], False
    for line in r.stderr.splitlines():
        m = re.search(r'pts_time:([\d.]+).*?mean:\[(\d+) (\d+) (\d+)', line)
        if not m:
            continue
        on = int(m.group(3)) > 175 and int(m.group(4)) > 185
        if on and not was:
            out.append(float(m.group(1)))
        was = on
    if not out:
        raise RuntimeError('no sync flash in ' + video)
    return out


def find_flash(video):
    return find_flashes(video)[0]


def raw_at(game_ms, sync_ms, flash_s, slow, sync2_ms=None, flash2_s=None):
    """Where a game time falls in the raw (slowed) video, in seconds; with a second flash, mapped between the two."""
    if sync2_ms is not None and flash2_s is not None and sync2_ms > sync_ms:
        return flash_s + (game_ms - sync_ms) * (flash2_s - flash_s) / (sync2_ms - sync_ms)
    return flash_s + (game_ms - sync_ms) / 1000.0 / slow


def render(entries, out_wav, port=8817):
    """Renders a sound log to a WAV at real speed; returns the game time (ms) of its first sample."""
    from playwright.sync_api import sync_playwright
    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--autoplay-policy=no-user-gesture-required'])
        page = b.new_page()
        errs = []
        page.on('pageerror', lambda e: errs.append(str(e)))
        page.goto(f'http://127.0.0.1:{port}/tools/superboss/audio_render.html')
        page.wait_for_function('!!window.renderLog && !!window.SuperAudio')
        res = page.evaluate('log => renderLog(log)', entries)
        b.close()
    with open(out_wav, 'wb') as f:
        f.write(base64.b64decode(res['wav']))
    print(f"audio: {res['calls']} calls, {res['secs']:.1f} s, peak {res['peak']} dBFS" + (f', errors {errs[:3]}' if errs else ''))
    return res['t0']


def mux(video, wav, out, offset):
    """Puts the WAV under the video, starting offset seconds into the WAV (negative: silence first)."""
    a = ['-ss', f'{offset:.3f}', '-i', wav] if offset >= 0 else ['-i', wav]
    af = [] if offset >= 0 else ['-af', f'adelay={int(-offset * 1000)}:all=1']
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', video, *a, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', *af, '-c:a', 'aac', '-b:a', '192k', '-shortest', out], check=True)


def onsets(video, thresh=-30.0, step=0.02):
    """Times (s) where the audio jumps up past thresh dB RMS over 20 ms windows: the hits, for checking sync."""
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', video, '-map', '0:a', '-ac', '1', '-ar', '8000', '-f', 's16le', '-'], capture_output=True)
    import array, math
    s = array.array('h', r.stdout)
    n = int(8000 * step)
    out, prev = [], -120.0
    for i in range(0, len(s) - n, n):
        w = s[i:i + n]
        db = 10 * math.log10(sum(x * x for x in w) / n / 32768.0 ** 2 + 1e-12)
        if db > thresh and db - prev > 9:
            out.append((round(i / 8000, 2), round(db, 1)))
        prev = db
    return out


if __name__ == '__main__':
    cmd = sys.argv[1] if len(sys.argv) > 1 else ''
    if cmd == 'render':
        port = int(sys.argv[sys.argv.index('--port') + 1]) if '--port' in sys.argv else 8817
        print('t0', render(json.load(open(sys.argv[2])), sys.argv[3], port))
    elif cmd == 'mux':
        mux(sys.argv[2], sys.argv[3], sys.argv[4], float(sys.argv[5]))
    elif cmd == 'onsets':
        print(onsets(sys.argv[2], float(sys.argv[3]) if len(sys.argv) > 3 else -30.0))
    else:
        print(__doc__)
