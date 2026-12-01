// Replays a Superboss sound log offline at real speed (tools/superboss/sb_audio.py drives it).
// The log comes from a slowed headless recording: every public SuperAudio call and every Combat.Audio play, each
// with its time on the page's game clock. Here the same calls run again against an OfflineAudioContext, so the
// synth voices, the music beds, the finisher cue and the victory sting are the game's own code, at the logged times.
//   renderLog(log, { tail }) -> { t0, sr, secs, wav (base64 16-bit stereo), peak }
//   t0: the game time (ms) of the wav's first sample (the first logged call)
window.renderLog = async function renderLog(log, opts = {}) {
  const sr = 44100, tail = opts.tail || 6;
  const t0 = log.length ? log[0].t : 0, tEnd = log.length ? log[log.length - 1].t : 0;
  const secs = (tEnd - t0) / 1000 + tail;
  const c = new OfflineAudioContext(2, Math.ceil(sr * secs), sr);
  // sb-audio.js makes its context with new AudioContext() and resumes it when suspended: give it this one, always
  // running as far as it knows (the renderer suspends and resumes it between calls)
  const P = new Proxy(c, { get(tg, k) { if (k === 'state') return 'running'; if (k === 'resume' || k === 'suspend' || k === 'close') return () => Promise.resolve(); const v = tg[k]; return typeof v === 'function' ? v.bind(tg) : v; } });
  window.AudioContext = function AudioContext() { return P; };
  window.webkitAudioContext = window.AudioContext;
  // the page's clock is the render's clock: SuperAudio's sound gaps and its duck timer read it
  const realST = window.setTimeout.bind(window);
  const wait = ms => new Promise(r => realST(r, ms));
  const Q = new Map(), Qs = sr / 128;
  const frameOf = s => Math.max(Math.floor(c.currentTime * Qs) + 1, Math.round(s * Qs));
  function at(s, fn) {
    const k = frameOf(s);
    if (!Q.has(k)) {
      Q.set(k, []);
      c.suspend(k / Qs).then(async () => {
        const fns = Q.get(k); Q.delete(k);
        for (let i = 0; i < fns.length; i++) { try { await fns[i](); } catch (e) { console.warn(e); } }
        c.resume();
      });
    }
    Q.get(k).push(fn);
  }
  performance.now = () => t0 + c.currentTime * 1000;
  window.setTimeout = (f, ms) => { at(c.currentTime + (ms || 0) / 1000, f); return 0; };

  if (window.SfxBank) await SfxBank.load();
  const A = window.SuperAudio;
  A.setOn(true);
  A.setVol({ music: 0.8, sfx: 0.9 });
  const cs = window.Combat && Combat.Audio ? Combat.Audio.create({ ctx: () => A.combat().ac, out: () => A.combat().bus, on: () => true }) : null;
  const MUSIC = new Set(['bed', 'track', 'enrage']);
  const SKIP = new Set(['setOn', 'setVol', 'mic', 'unlock']);
  let n = 0;
  for (const e of log) {
    if (e.k === 'sa' && SKIP.has(e.fn)) continue;
    at((e.t - t0) / 1000, async () => {
      n++;
      if (e.k === 'ca') { if (cs) cs.play(...e.a); return; }
      if (typeof A[e.fn] !== 'function') return;
      const r = A[e.fn](...e.a);
      // a bed decodes its mp3 before it starts; hold the render until it has (its start is set from the frozen clock)
      if (MUSIC.has(e.fn)) { for (let i = 0; i < 100 && A.state().track !== A.state().want; i++) await wait(30); await wait(20); }
      if (e.fn === 'victory') { await Promise.race([r, wait(3000)]); await wait(50); }
    });
  }
  const buf = await c.startRendering();
  const L = buf.getChannelData(0), R = buf.getChannelData(1), N = L.length;
  let peak = 0;
  const pcm = new Int16Array(N * 2);
  for (let i = 0; i < N; i++) {
    const a = L[i], b = R[i]; peak = Math.max(peak, Math.abs(a), Math.abs(b));
    pcm[i * 2] = Math.max(-1, Math.min(1, a)) * 32767; pcm[i * 2 + 1] = Math.max(-1, Math.min(1, b)) * 32767;
  }
  const head = new DataView(new ArrayBuffer(44));
  const str = (o, s) => [...s].forEach((ch, i) => head.setUint8(o + i, ch.charCodeAt(0)));
  str(0, 'RIFF'); head.setUint32(4, 36 + pcm.byteLength, true); str(8, 'WAVE'); str(12, 'fmt ');
  head.setUint32(16, 16, true); head.setUint16(20, 1, true); head.setUint16(22, 2, true); head.setUint32(24, sr, true);
  head.setUint32(28, sr * 4, true); head.setUint16(32, 4, true); head.setUint16(34, 16, true); str(36, 'data'); head.setUint32(40, pcm.byteLength, true);
  const blob = new Blob([head.buffer, pcm.buffer]);
  const b64 = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(String(fr.result).split(',')[1]); fr.readAsDataURL(blob); });
  return { t0, sr, secs, wav: b64, peak: +(20 * Math.log10(peak + 1e-12)).toFixed(2), calls: n };
};
