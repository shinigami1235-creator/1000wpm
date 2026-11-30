// Renders the sound log of a slowed Superboss recording at real speed (tools/typing/rec_fx.py drives it).
// The log holds every SuperAudio call, Combat.Audio play, key click (TT.click) and word effect sound
// (TypeOpts.fxSound), each at its time on the page's game clock. Here the same calls run again against an
// OfflineAudioContext at those times, so every sound is the game's own code.
//   renderLog(log) -> { t0, secs, wav (base64 16-bit stereo), peak, calls }   t0: game time (ms) of the first sample
window.renderLog = async function renderLog(log) {
  const sr = 44100, tail = 4;
  const t0 = log.length ? log[0].t : 0, secs = (log.length ? log[log.length - 1].t - t0 : 0) / 1000 + tail;
  const c = new OfflineAudioContext(2, Math.ceil(sr * secs), sr);
  // every AudioContext the game code makes is this one, always running as far as it knows
  const P = new Proxy(c, { get(tg, k) { if (k === 'state') return 'running'; if (k === 'resume' || k === 'suspend' || k === 'close') return () => Promise.resolve(); const v = tg[k]; return typeof v === 'function' ? v.bind(tg) : v; } });
  window.AudioContext = function AudioContext() { return P; };
  window.webkitAudioContext = window.AudioContext;
  const realST = window.setTimeout.bind(window), wait = ms => new Promise(r => realST(r, ms));
  const Q = new Map(), Qs = sr / 128;
  const frameOf = s => Math.max(Math.floor(c.currentTime * Qs) + 1, Math.round(s * Qs));
  function at(s, fn) {
    const k = frameOf(s);
    if (!Q.has(k)) {
      Q.set(k, []);
      c.suspend(k / Qs).then(async () => { const fns = Q.get(k); Q.delete(k); for (const f of fns) { try { await f(); } catch (e) { console.warn(e); } } c.resume(); });
    }
    Q.get(k).push(fn);
  }
  performance.now = () => t0 + c.currentTime * 1000;
  window.setTimeout = (f, ms) => { at(c.currentTime + (ms || 0) / 1000, f); return 0; };
  if (window.SfxBank) await SfxBank.load();
  TT.setSound(true);
  const A = window.SuperAudio;
  A.setOn(true); A.setVol({ music: 0.8, sfx: 0.9 });
  const cs = Combat.Audio.create({ ctx: () => A.combat().ac, out: () => A.combat().bus, on: () => true });
  const MUSIC = new Set(['bed', 'track', 'enrage']), SKIP = new Set(['setOn', 'setVol', 'mic', 'unlock']);
  let n = 0;
  for (const e of log) {
    if (e.k === 'sa' && SKIP.has(e.fn)) continue;
    at((e.t - t0) / 1000, async () => {
      n++;
      if (e.k === 'ca') return cs.play(...e.a);
      if (e.k === 'tt') return TT.click(...e.a);
      if (e.k === 'to') return TypeOpts.fxSound(...e.a);
      if (typeof A[e.fn] !== 'function') return;
      A[e.fn](...e.a);
      if (MUSIC.has(e.fn)) { for (let i = 0; i < 100 && A.state().track !== A.state().want; i++) await wait(30); await wait(20); }
    });
  }
  const buf = await c.startRendering();
  const L = buf.getChannelData(0), R = buf.getChannelData(1), N = L.length;
  let peak = 0;
  const pcm = new Int16Array(N * 2);
  for (let i = 0; i < N; i++) { const a = L[i], b = R[i]; peak = Math.max(peak, Math.abs(a), Math.abs(b)); pcm[i * 2] = Math.max(-1, Math.min(1, a)) * 32767; pcm[i * 2 + 1] = Math.max(-1, Math.min(1, b)) * 32767; }
  const h = new DataView(new ArrayBuffer(44)), str = (o, s) => [...s].forEach((ch, i) => h.setUint8(o + i, ch.charCodeAt(0)));
  str(0, 'RIFF'); h.setUint32(4, 36 + pcm.byteLength, true); str(8, 'WAVE'); str(12, 'fmt '); h.setUint32(16, 16, true); h.setUint16(20, 1, true); h.setUint16(22, 2, true);
  h.setUint32(24, sr, true); h.setUint32(28, sr * 4, true); h.setUint16(32, 4, true); h.setUint16(34, 16, true); str(36, 'data'); h.setUint32(40, pcm.byteLength, true);
  const b64 = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(String(fr.result).split(',')[1]); fr.readAsDataURL(new Blob([h.buffer, pcm.buffer])); });
  return { t0, secs, wav: b64, peak: +(20 * Math.log10(peak + 1e-12)).toFixed(2), calls: n };
};
