// Combat.MovesSfx: a sound for every Combat.Moves action, made in code with Web Audio (no files), through one
// compressor so stacked hits never clip. It follows the site's sound switch (TT.soundOn and the 'wpm-sound' event).
//   const s = Combat.MovesSfx.create({ ctx: () => audioContext, out: () => node (optional), vol, on: () => bool })
//   s.play(name, k, pan)     k 0..1 power, pan -1..1; plug it straight into Combat.Moves.create({ sfx: s.play })
//   Combat.MovesSfx.NAMES, Combat.MovesSfx.render(name, k, secs) (offline, for loudness checks)
// Names: swing, swingHeavy, thrust, flurry (a blade through air), cut, stab, slam, tackle (contacts), clang (blade on
// blade), summon, dissolve (a weapon appearing and going), gesture, release (a cast), bolt, disc, lance, shotHit,
// charge, dash, dodge, roll, hop, brace, stumble, whirl (the pair circling past each other).
(function () {
  const C = (window.Combat = window.Combat || {});
  const LEVEL = { swing: 0.9, swingHeavy: 0.9, thrust: 0.9, flurry: 0.8, cut: 0.75, stab: 0.8, slam: 0.85, tackle: 0.85, clang: 0.7,
    summon: 0.55, dissolve: 0.5, gesture: 0.6, release: 0.7, bolt: 0.6, disc: 0.55, lance: 0.6, shotHit: 0.7,
    charge: 0.7, dash: 0.8, dodge: 0.8, roll: 0.8, hop: 0.6, brace: 0.6, stumble: 0.7, whirl: 0.5 };
  const GAP = { swing: 50, cut: 40, bolt: 35, shotHit: 40, summon: 120, dissolve: 120, dodge: 60 };

  function kit(c) {
    const nb = {};
    function noise(len) {
      const k = Math.ceil(len * 10) / 10;
      if (!nb[k]) { const b = c.createBuffer(1, Math.ceil(c.sampleRate * k), c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; nb[k] = b; }
      const s = c.createBufferSource(); s.buffer = nb[k]; return s;
    }
    const env = (g, t, a, peak, dec) => { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); };
    function tone(d, t, type, f0, f1, len, vol, a = 0.004) {
      const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + a + len);
      const g = c.createGain(); env(g, t, a, vol, len); o.connect(g).connect(d); o.start(t); o.stop(t + a + len + 0.05);
    }
    function hiss(d, t, len, f0, q, vol, type = 'bandpass', a = 0.003, f1) {
      const n = noise(len + a + 0.05), f = c.createBiquadFilter(); f.type = type; f.Q.value = q;
      f.frequency.setValueAtTime(f0, t); if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + a + len);
      const g = c.createGain(); env(g, t, a, vol, len); n.connect(f).connect(g).connect(d); n.start(t); n.stop(t + a + len + 0.06);
    }
    function ring(d, t, f, len, vol) { for (const [m, k] of [[1, 1], [2.76, 0.5], [5.4, 0.25], [8.9, 0.12]]) tone(d, t, 'sine', f * m, f * m * 0.996, len / (0.6 + m * 0.2), vol * k, 0.002); }
    const sub = (d, t, f0, f1, len, vol) => tone(d, t, 'sine', f0, f1, len, vol, 0.003);
    return {
      // a blade through the air: a band of noise sweeping up, the pitch rising with power
      swing(d, t, k) { hiss(d, t, 0.2, 500 + k * 300, 1.6, 0.5 * k, 'bandpass', 0.06, 3200 + k * 1500); hiss(d, t + 0.05, 0.12, 2400, 2.5, 0.2 * k, 'bandpass', 0.04, 5200); },
      swingHeavy(d, t, k) { hiss(d, t, 0.34, 220, 1.2, 0.6 * k, 'bandpass', 0.14, 1300); sub(d, t + 0.05, 70, 110, 0.3, 0.3 * k); },
      thrust(d, t, k) { hiss(d, t, 0.12, 1200, 2, 0.45 * k, 'bandpass', 0.02, 4800); tone(d, t, 'triangle', 300, 900, 0.1, 0.06 * k); },
      flurry(d, t, k) { for (let i = 0; i < 3; i++) hiss(d, t + i * 0.07, 0.08, 1400 + i * 400, 2, 0.35 * k, 'bandpass', 0.02, 5200); },
      // contacts
      cut(d, t, k) { hiss(d, t, 0.05, 4200, 0.8, 0.7 * k); sub(d, t, 160, 60, 0.18, 0.7 * k); ring(d, t + 0.005, 1180, 0.4, 0.08 * k); hiss(d, t + 0.02, 0.18, 900, 0.8, 0.25 * k, 'lowpass', 0.005, 300); },
      stab(d, t, k) { hiss(d, t, 0.04, 3600, 1, 0.6 * k); sub(d, t, 200, 70, 0.14, 0.75 * k); tone(d, t, 'square', 900, 300, 0.05, 0.05 * k, 0.001); },
      slam(d, t, k) { sub(d, t, 110, 30, 0.6, 1.0 * k); hiss(d, t, 0.06, 2600, 0.6, 0.7 * k); hiss(d, t + 0.02, 0.5, 400, 0.6, 0.5 * k, 'lowpass', 0.01, 100); for (let i = 0; i < 5; i++) hiss(d, t + 0.06 + i * 0.05, 0.04, 2500 + Math.random() * 2500, 5, 0.1 * k); },
      tackle(d, t, k) { sub(d, t, 90, 40, 0.35, 1.0 * k); hiss(d, t, 0.12, 700, 0.6, 0.6 * k, 'lowpass', 0.003, 200); tone(d, t, 'triangle', 220, 80, 0.12, 0.3 * k); },
      clang(d, t, k) { ring(d, t, 760, 0.9, 0.3 * k); ring(d, t + 0.01, 1130, 0.7, 0.18 * k); hiss(d, t, 0.05, 5000, 0.8, 0.7 * k); sub(d, t, 150, 70, 0.25, 0.6 * k); },
      // a weapon forming: a bright shimmer rising, the hum of the blade settling in; and the reverse
      summon(d, t, k) { for (let i = 0; i < 6; i++) tone(d, t + i * 0.022, 'sine', 900 + i * 260, 1400 + i * 320, 0.12, 0.05 * k, 0.004); hiss(d, t, 0.18, 2500, 3, 0.2 * k, 'bandpass', 0.05, 7000); tone(d, t + 0.12, 'sawtooth', 110, 110, 0.35, 0.03 * k, 0.03); },
      dissolve(d, t, k) { hiss(d, t, 0.3, 6000, 2, 0.18 * k, 'bandpass', 0.02, 1500); for (let i = 0; i < 5; i++) tone(d, t + i * 0.04 + Math.random() * 0.02, 'sine', 2400 - i * 300, 1600 - i * 200, 0.05, 0.035 * k); },
      // the cast gesture: a rising chord under a hiss; the release: a push of air and a low thump
      gesture(d, t, k) { for (const [f, v] of [[220, 0.1], [330, 0.07], [440, 0.05]]) tone(d, t, 'sine', f, f * 2, 0.45, v * k, 0.3); hiss(d, t, 0.45, 800, 2.5, 0.18 * k, 'bandpass', 0.3, 4200); },
      release(d, t, k) { sub(d, t, 130, 45, 0.3, 0.8 * k); hiss(d, t, 0.25, 2600, 0.8, 0.4 * k, 'bandpass', 0.005, 600); ring(d, t, 660, 0.5, 0.06 * k); },
      // shots leaving
      bolt(d, t, k) { tone(d, t, 'square', 1500, 420, 0.08, 0.1 * k, 0.002); hiss(d, t, 0.06, 4000, 1.5, 0.25 * k); sub(d, t, 200, 90, 0.08, 0.35 * k); },
      disc(d, t, k) { for (let i = 0; i < 7; i++) hiss(d, t + i * 0.035, 0.03, 1800 + i * 150, 6, 0.18 * k); tone(d, t, 'sawtooth', 300, 700, 0.25, 0.04 * k, 0.01); },
      lance(d, t, k) { tone(d, t, 'sawtooth', 220, 1600, 0.16, 0.06 * k, 0.01); hiss(d, t, 0.2, 1200, 1.2, 0.4 * k, 'bandpass', 0.01, 6000); sub(d, t + 0.02, 160, 50, 0.2, 0.5 * k); },
      shotHit(d, t, k) { hiss(d, t, 0.05, 3800, 0.8, 0.65 * k); sub(d, t, 140, 50, 0.2, 0.75 * k); tone(d, t, 'square', 1100, 300, 0.05, 0.05 * k, 0.001); },
      // movement
      charge(d, t, k) { hiss(d, t, 0.28, 300, 1.4, 0.4 * k, 'bandpass', 0.15, 1800); sub(d, t + 0.1, 60, 100, 0.2, 0.4 * k); },
      dash(d, t, k) { hiss(d, t, 0.18, 600, 1.4, 0.4 * k, 'bandpass', 0.03, 2600); },
      dodge(d, t, k) { hiss(d, t, 0.15, 1100, 1.8, 0.4 * k, 'bandpass', 0.02, 2600); },
      roll(d, t, k) { hiss(d, t, 0.3, 700, 1.4, 0.35 * k, 'bandpass', 0.05, 2000); hiss(d, t + 0.15, 0.15, 2000, 1.4, 0.2 * k, 'bandpass', 0.02, 700); },
      hop(d, t, k) { tone(d, t, 'sine', 180, 420, 0.12, 0.18 * k, 0.01); hiss(d, t, 0.1, 1500, 1.5, 0.2 * k); },
      brace(d, t, k) { tone(d, t, 'triangle', 260, 180, 0.12, 0.15 * k); hiss(d, t, 0.06, 2200, 2, 0.15 * k); },
      stumble(d, t, k) { for (let i = 0; i < 4; i++) tone(d, t + i * 0.05, 'square', 400 - i * 60, 250 - i * 40, 0.03, 0.06 * k); sub(d, t + 0.18, 90, 50, 0.15, 0.35 * k); },
      whirl(d, t, k) { hiss(d, t, 0.5, 400, 1.2, 0.3 * k, 'bandpass', 0.25, 1600); hiss(d, t + 0.45, 0.4, 1600, 1.2, 0.2 * k, 'bandpass', 0.02, 500); },
    };
  }
  function chain(c) {
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.2;
    const g = c.createGain(); g.gain.value = 0.9; comp.connect(g);
    return { inp: comp, out: g };
  }
  function create(o = {}) {
    let on = true; try { on = TT.soundOn(); } catch (e) {}
    const onSound = e => { on = !!(e.detail && e.detail.on); };
    addEventListener('wpm-sound', onSound);
    let c = null, S = null, ch = null;
    const last = {};
    function play(name, k = 1, pan = 0) {
      if (!on || (o.on && !o.on())) return;
      const n = performance.now();
      if (GAP[name] && n - (last[name] || 0) < GAP[name]) return;
      last[name] = n;
      try {
        const cx = o.ctx ? o.ctx() : null;
        if (!cx) return;
        if (cx !== c) { c = cx; ch = chain(c); ch.out.connect((o.out && o.out()) || c.destination); S = kit(c); }
        if (!S[name]) return;
        const g = c.createGain(); g.gain.value = (LEVEL[name] || 0.5) * 0.75 * (o.vol == null ? 1 : o.vol);
        if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p).connect(ch.inp); } else g.connect(ch.inp);
        S[name](g, c.currentTime + 0.005, Math.max(0.1, Math.min(1.4, k)));
      } catch (e) {}
    }
    return { play, dispose() { removeEventListener('wpm-sound', onSound); if (ch) { try { ch.out.disconnect(); } catch (e) {} } ch = null; c = null; } };
  }
  async function render(name, k = 1, secs = 1.2) {
    const sr = 44100, c = new OfflineAudioContext(1, sr * secs, sr), ch = chain(c); ch.out.connect(c.destination);
    const S = kit(c), g = c.createGain(); g.gain.value = LEVEL[name] || 0.5; g.connect(ch.inp);
    S[name](g, 0.01, k);
    return (await c.startRendering()).getChannelData(0);
  }
  C.MovesSfx = { create, render, LEVEL, NAMES: Object.keys(LEVEL) };
})();
