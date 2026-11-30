// Replays a Boss Rush sound log offline at real speed (tools/rush/rush_audio.py drives it), after
// tools/superboss/audio_render.js: every RushAudio call, Combat.Audio play and Combat.MovesSfx play runs again against
// an OfflineAudioContext at its logged game time, so the music, the titans' sounds and the fight moves are the game's own.
//   renderLog(log) -> { t0, sr, secs, wav (base64 16-bit stereo), peak, calls }
window.renderLog = async function renderLog(log, opts = {}) {
  const sr = 44100, tail = opts.tail || 4;
  const t0 = log.length ? log[0].t : 0, tEnd = log.length ? log[log.length - 1].t : 0;
  const secs = (tEnd - t0) / 1000 + tail;
  const c = new OfflineAudioContext(2, Math.ceil(sr * secs), sr);
  const P = new Proxy(c, { get(tg, k) { if (k === 'state') return 'running'; if (k === 'resume' || k === 'suspend' || k === 'close') return () => Promise.resolve(); const v = tg[k]; return typeof v === 'function' ? v.bind(tg) : v; } });
  window.AudioContext = function AudioContext() { return P; };
  window.webkitAudioContext = window.AudioContext;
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
  if (window.SfxBank) { try { await SfxBank.load(); } catch (e) {} }
  BossAudio.setOn(true);
  const out = () => BossAudio.out();
  const cs = Combat.Audio ? Combat.Audio.create({ ctx: () => out().ac, out: () => out().bus, on: () => true }) : null;
  const ms = Combat.MovesSfx ? Combat.MovesSfx.create({ ctx: () => out().ac, out: () => out().bus, vol: 0.7, on: () => true }) : null;
  let n = 0;
  for (const e of log) {
    at((e.t - t0) / 1000, async () => {
      n++;
      if (e.k === 'ca') { if (cs) cs.play(...e.a); return; }
      if (e.k === 'ms') { if (ms) ms.play(...e.a); return; }
      const A = window.RushAudio;
      if (typeof A[e.fn] !== 'function') return;
      A[e.fn](...e.a);
      // a track decodes its mp3 before it starts: hold the render until it has
      if (e.fn === 'music') { for (let i = 0; i < 100 && A.state().track !== A.state().want; i++) await wait(30); await wait(20); }
      if (e.fn === 'sting') await wait(300);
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
