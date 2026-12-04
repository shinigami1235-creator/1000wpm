// CineScore: the music and sound of the 100-combo cutscenes, made in code with Web Audio. Each cutscene has one
// cue: a timeline of instruments (strings, brass, choir, drums, booms, risers, wind, ice) that follows its beats:
// build, tension, impact, resolution. Everything goes through one bus: a room reverb, a glue compressor and a
// limiter, so the cue peaks clean under the game's own sound (the fight music is ducked under it).
//
//   const m = CineScore.open({ ac(), on() })   a live bus on the mode's audio context (null when sound is off)
//   m.cue(name, offsetSecs)                      schedules the whole cue from now
//   m.close()                                    fades the bus and frees it
//   CineScore.render(name, secs) -> Promise<AudioBuffer>   the cue rendered offline (drafts, recordings, loudness)
//   CineScore.CUES                               the cue functions by name
window.CineScore = (() => {
  // ---------- notes ----------
  const NOTE = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };
  const hz = n => { if (typeof n === 'number') return n; const m = /^([A-G][b#]?)(-?\d)$/.exec(n); return 440 * Math.pow(2, (NOTE[m[1]] + (+m[2] + 1) * 12 - 69) / 12); };

  // ---------- the bus ----------
  function bus(ac, dest) {
    const input = ac.createGain();
    const dry = ac.createGain(); dry.gain.value = 0.85;
    const wet = ac.createGain(); wet.gain.value = 0.32;
    const verb = ac.createConvolver(); verb.buffer = impulse(ac, 2.0, 2.6);   // 2 s (was 3.2): a long convolution is the heaviest node on a laptop's audio thread
    const glue = ac.createDynamicsCompressor();
    glue.threshold.value = -16; glue.knee.value = 8; glue.ratio.value = 3; glue.attack.value = 0.01; glue.release.value = 0.3;
    const lim = ac.createDynamicsCompressor();
    lim.threshold.value = -4; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.12;
    const out = ac.createGain(); out.gain.value = 0.82;
    input.connect(dry).connect(glue); input.connect(verb).connect(wet).connect(glue);
    glue.connect(lim).connect(out).connect(dest);
    // a send that skips the reverb, for the close, dry sounds (the snap)
    const close = ac.createGain(); close.connect(glue);
    // hush: the music and its room drop away for a beat of silence (the snap, the breath before a hit)
    function hush(t, len, depth = 0.02) {
      for (const [g, v] of [[dry, 0.85], [wet, 0.32]]) { g.gain.setValueAtTime(v, t); g.gain.linearRampToValueAtTime(v * depth, t + 0.06); g.gain.setValueAtTime(v * depth, t + len - 0.02); g.gain.linearRampToValueAtTime(v, t + len); }
    }
    return { input, close, out, verb, hush };
  }
  // a room: decaying noise, a little darker as it goes
  function impulse(ac, secs, decay) {
    const n = Math.floor(ac.sampleRate * secs), b = ac.createBuffer(2, n, ac.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c); let lp = 0;
      for (let i = 0; i < n; i++) { const u = i / n; lp += (Math.random() * 2 - 1 - lp) * (0.9 - u * 0.75); d[i] = lp * Math.pow(1 - u, decay) * (i < 200 ? i / 200 : 1); }
    }
    return b;
  }
  const noiseBufs = new WeakMap();
  function noise(ac) {
    if (noiseBufs.has(ac)) return noiseBufs.get(ac);
    const n = ac.sampleRate * 3, b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    noiseBufs.set(ac, b); return b;
  }
  function shaper(ac, k) {
    const ws = ac.createWaveShaper(), n = 1024, c = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; c[i] = Math.tanh(x * k) / Math.tanh(k); }
    ws.curve = c; return ws;
  }

  // ---------- instruments ----------
  // every instrument takes the start time t (context seconds) and writes into dest
  function kit(ac, B) {
    const D = B.input;
    const env = (g, t, a, hold, r, peak) => { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.setValueAtTime(peak, t + a + hold); g.gain.exponentialRampToValueAtTime(0.0001, t + a + hold + r); };
    const osc = (type, f, t, end) => { const o = ac.createOscillator(); o.type = type; o.frequency.value = f; o.start(t); o.stop(end); return o; };
    const src = (t, end, rate = 1) => { const s = ac.createBufferSource(); s.buffer = noise(ac); s.loop = true; s.playbackRate.value = rate; s.start(t, Math.random() * 2); s.stop(end); return s; };
    const pan = (x) => { const p = ac.createStereoPanner(); p.pan.value = x; return p; };
    const I = {
      hush: (t, len, depth) => B.hush(t, len, depth),
      CLOSE: B.close,   // dest for a sound that must stay heard through a hush
      // strings: three detuned saws per note through a soft low-pass, slow bow
      strings(t, dur, notes, o = {}) {
        const vol = o.vol ?? 0.06, a = o.attack ?? 0.8, r = o.release ?? 1.2, cut = o.cut ?? 1800;
        const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = cut; lp.Q.value = 0.4;
        if (o.cutTo) { lp.frequency.setValueAtTime(cut, t); lp.frequency.linearRampToValueAtTime(o.cutTo, t + dur); }
        const g = ac.createGain(); env(g, t, a, Math.max(0, dur - a), r, vol);
        lp.connect(g).connect(o.dest || D);
        const end = t + dur + r + 0.1;
        for (const n of notes) for (const [dt2, p] of [[-9, -0.5], [0, 0], [8, 0.5]]) {
          const f = hz(n), v = osc('sawtooth', f, t, end); v.detune.value = dt2 + (Math.random() - 0.5) * 4;
          const vib = osc('sine', 4.8 + Math.random(), t, end), vg = ac.createGain(); vg.gain.value = f * 0.004; vib.connect(vg).connect(v.frequency);
          const pg = ac.createGain(); pg.gain.value = 1 / Math.sqrt(notes.length * 3);
          v.connect(pg).connect(pan(p * (o.width ?? 0.6))).connect(lp);
        }
      },
      // short bowed strokes, for an ostinato
      ostinato(t, n, beat, notes, o = {}) {
        for (let i = 0; i < n; i++) {
          const tt = t + i * beat, note = notes[i % notes.length], acc = i % 4 === 0 ? 1.3 : 1;
          I.strings(tt, beat * 0.55, [note], { vol: (o.vol ?? 0.05) * acc, attack: 0.02, release: 0.12, cut: o.cut ?? 2600, width: 0.2 });
        }
      },
      // brass: the low swell that opens up and closes, with a little grit
      brass(t, dur, notes, o = {}) {
        const vol = o.vol ?? 0.14, end = t + dur + 1.2;
        const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 1.2;
        lp.frequency.setValueAtTime(140, t); lp.frequency.exponentialRampToValueAtTime(o.open ?? 1600, t + (o.rise ?? 0.35)); lp.frequency.exponentialRampToValueAtTime(380, t + dur + 0.8);
        const g = ac.createGain(); env(g, t, o.attack ?? 0.08, dur, 0.9, vol);
        const sh = shaper(ac, 2.2);
        lp.connect(sh).connect(g).connect(D);
        for (const n of notes) for (const d of [-6, 0, 7]) {
          const v = osc(d === 0 ? 'square' : 'sawtooth', hz(n), t, end); v.detune.value = d;
          const pg = ac.createGain(); pg.gain.value = (d === 0 ? 0.5 : 0.7) / Math.sqrt(notes.length * 3); v.connect(pg).connect(lp);
        }
      },
      // choir: buzz through three vowel formants, slow vibrato
      choir(t, dur, notes, o = {}) {
        const vol = o.vol ?? 0.05, a = o.attack ?? 0.9, r = o.release ?? 1.6, end = t + dur + r + 0.1;
        const F = o.vowel === 'oo' ? [[320, 1, 8], [800, 0.4, 10], [2500, 0.08, 12]] : [[730, 1, 7], [1090, 0.55, 9], [2440, 0.18, 12]];
        const g = ac.createGain(); env(g, t, a, Math.max(0, dur - a), r, vol); g.connect(D);
        for (const n of notes) for (const d of [-12, 0, 11]) {
          const f = hz(n), v = osc('sawtooth', f, t, end); v.detune.value = d;
          const vib = osc('sine', 5.3 + Math.random() * 0.6, t, end), vg = ac.createGain(); vg.gain.value = f * 0.007; vib.connect(vg).connect(v.frequency);
          for (const [ff, gain, q] of F) { const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = ff; bp.Q.value = q; const fg = ac.createGain(); fg.gain.value = gain * 2.2 / Math.sqrt(notes.length * 3); v.connect(bp).connect(fg).connect(g); }
        }
      },
      // a taiko or timpani: a pitched thump with a skin slap
      drum(t, o = {}) {
        const vol = o.vol ?? 0.5, f0 = o.f0 ?? 130, f1 = o.f1 ?? 48, dec = o.decay ?? 0.7;
        const v = osc('sine', f0, t, t + dec + 0.1); v.frequency.setValueAtTime(f0, t); v.frequency.exponentialRampToValueAtTime(f1, t + 0.18);
        const g = ac.createGain(); env(g, t, 0.004, 0, dec, vol); v.connect(g).connect(D);
        const n = src(t, t + 0.2), bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = o.slap ?? 900; bp.Q.value = 0.8;
        const ng = ac.createGain(); env(ng, t, 0.002, 0, 0.09, vol * 0.5); n.connect(bp).connect(ng).connect(D);
      },
      // the low boom of an impact: a falling sub, a burst of dark noise and a crack on top
      boom(t, o = {}) {
        const vol = o.vol ?? 0.7, len = o.len ?? 2.4;
        const v = osc('sine', o.f0 ?? 70, t, t + len); v.frequency.setValueAtTime(o.f0 ?? 70, t); v.frequency.exponentialRampToValueAtTime(o.f1 ?? 26, t + len * 0.8);
        const g = ac.createGain(); env(g, t, 0.006, 0.08, len, vol); const sh = shaper(ac, 1.6); v.connect(sh).connect(g).connect(B.close);
        const n = src(t, t + len, 0.6), lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(o.bright ?? 2200, t); lp.frequency.exponentialRampToValueAtTime(120, t + len * 0.7);
        const ng = ac.createGain(); env(ng, t, 0.004, 0.05, len * 0.8, vol * 0.75); n.connect(lp).connect(ng).connect(D);
        if (o.crack !== false) { const c = src(t, t + 0.25, 1.4), hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2500; const cg = ac.createGain(); env(cg, t, 0.001, 0, 0.2, vol * 0.35); c.connect(hp).connect(cg).connect(D); }
      },
      // a riser: noise sweeping up through a band-pass, louder as it climbs, and a rising tone under it
      riser(t, dur, o = {}) {
        const vol = o.vol ?? 0.12, end = t + dur;
        const n = src(t, end), bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 2.5;
        bp.frequency.setValueAtTime(o.from ?? 300, t); bp.frequency.exponentialRampToValueAtTime(o.to ?? 6000, end);
        const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, end - 0.02); g.gain.linearRampToValueAtTime(0.0001, end);
        n.connect(bp).connect(g).connect(D);
        if (o.tone !== false) {
          const v = osc('sawtooth', o.f0 ?? 110, t, end); v.frequency.exponentialRampToValueAtTime(o.f1 ?? 880, end);
          const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400;
          const vg = ac.createGain(); vg.gain.setValueAtTime(0.0001, t); vg.gain.exponentialRampToValueAtTime(vol * 0.35, end - 0.02); vg.gain.linearRampToValueAtTime(0.0001, end);
          v.connect(lp).connect(vg).connect(D);
        }
      },
      // a reversed swell: dark noise that rises into a hit
      swell(t, dur, o = {}) {
        const vol = o.vol ?? 0.15, end = t + dur;
        const n = src(t, end, 0.8), lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(200, t); lp.frequency.exponentialRampToValueAtTime(o.to ?? 5000, end);
        const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, end - 0.01); g.gain.linearRampToValueAtTime(0.0001, end + 0.01);
        n.connect(lp).connect(g).connect(o.dest || D);
      },
      // wind: noise through a moving band, a whistle on top; points: [[time offset, level], ...]
      wind(t, dur, pts, o = {}) {
        const vol = o.vol ?? 0.2, end = t + dur;
        const n = src(t, end, 0.9), bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = o.q ?? 1.4; bp.frequency.value = o.f ?? 500;
        const lfo = osc('sine', o.gust ?? 0.35, t, end), lg = ac.createGain(); lg.gain.value = (o.f ?? 500) * 0.6; lfo.connect(lg).connect(bp.frequency);
        const n2 = src(t, end, 0.5), lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 180;
        const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t);
        for (const [dt2, lv] of pts) g.gain.linearRampToValueAtTime(Math.max(0.0001, lv * vol), t + dt2);
        g.gain.linearRampToValueAtTime(0.0001, end);
        const pg = ac.createStereoPanner(); const pl = osc('sine', 0.13, t, end), pgg = ac.createGain(); pgg.gain.value = 0.6; pl.connect(pgg).connect(pg.pan);
        n.connect(bp).connect(g); n2.connect(lp).connect(g); g.connect(pg).connect(D);
        if (o.whistle) { const w = osc('sine', o.whistle, t, end), wl = osc('sine', 0.4, t, end), wlg = ac.createGain(); wlg.gain.value = o.whistle * 0.08; wl.connect(wlg).connect(w.frequency); const wg = ac.createGain(); wg.gain.value = 0.06; w.connect(wg).connect(g); }
      },
      // a low drone: sine and a dark saw, slowly beating
      drone(t, dur, n, o = {}) {
        const vol = o.vol ?? 0.15, end = t + dur + (o.release ?? 1.5), f = hz(n);
        const g = ac.createGain(); env(g, t, o.attack ?? 2, Math.max(0, dur - (o.attack ?? 2)), o.release ?? 1.5, vol);
        const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = o.cut ?? 160;
        const a = osc('sine', f, t, end), b = osc('sawtooth', f * 1.003, t, end), c = osc('sine', f * 2.004, t, end);
        const bg = ac.createGain(); bg.gain.value = 0.5; const cg = ac.createGain(); cg.gain.value = 0.25;
        a.connect(g); b.connect(bg).connect(lp).connect(g); c.connect(cg).connect(g); g.connect(D);
      },
      // a bell, celesta or glass ping (FM)
      bell(t, n, o = {}) {
        const vol = o.vol ?? 0.06, dec = o.decay ?? 2.5, f = hz(n), end = t + dec + 0.1;
        const c = osc('sine', f, t, end), m = osc('sine', f * (o.ratio ?? 3.5), t, end), mg = ac.createGain();
        mg.gain.setValueAtTime(f * (o.index ?? 2.2), t); mg.gain.exponentialRampToValueAtTime(f * 0.05, t + dec * 0.6);
        m.connect(mg).connect(c.frequency);
        const g = ac.createGain(); env(g, t, 0.003, 0, dec, vol); c.connect(g).connect(pan(o.pan ?? (Math.random() - 0.5) * 0.6)).connect(D);
      },
      // a dry finger snap, close to the ear
      snap(t, o = {}) {
        const vol = o.vol ?? 0.45;
        const n = src(t, t + 0.12, 1.3), bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2300; bp.Q.value = 1.1;
        const g = ac.createGain(); env(g, t, 0.0008, 0.004, 0.06, vol); n.connect(bp).connect(g).connect(B.close);
        const k = osc('sine', 1650, t, t + 0.05), kg = ac.createGain(); env(kg, t, 0.0005, 0, 0.025, vol * 0.4); k.connect(kg).connect(B.close);
        // and the room answers it
        const r = ac.createGain(); r.gain.value = 0.5; g.connect(r).connect(D);
      },
      // a heartbeat: two low thumps
      heart(t, o = {}) { I.drum(t, { f0: 70, f1: 38, decay: 0.35, vol: o.vol ?? 0.35, slap: 200 }); I.drum(t + 0.2, { f0: 60, f1: 36, decay: 0.4, vol: (o.vol ?? 0.35) * 0.7, slap: 180 }); },
      // a whoosh past the camera
      whoosh(t, dur, o = {}) {
        const vol = o.vol ?? 0.2, end = t + dur;
        const n = src(t, end), bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.2;
        bp.frequency.setValueAtTime(o.from ?? 400, t); bp.frequency.exponentialRampToValueAtTime(o.peak ?? 2400, t + dur * 0.55); bp.frequency.exponentialRampToValueAtTime(o.to ?? 300, end);
        const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.55); g.gain.exponentialRampToValueAtTime(0.0001, end);
        const p = ac.createStereoPanner(); p.pan.setValueAtTime(o.panFrom ?? -0.7, t); p.pan.linearRampToValueAtTime(o.panTo ?? 0.7, end);
        n.connect(bp).connect(g).connect(p).connect(D);
      },
      // rumble: a long dark roar (fire, a falling rock, an earthquake)
      rumble(t, dur, o = {}) {
        const vol = o.vol ?? 0.2, end = t + dur;
        const n = src(t, end, 0.35), lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = o.cut ?? 260; lp.Q.value = 0.7;
        const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + (o.attack ?? dur * 0.7)); g.gain.setValueAtTime(vol, end - (o.release ?? 0.3)); g.gain.exponentialRampToValueAtTime(0.0001, end);
        const sh = shaper(ac, 1.8); n.connect(lp).connect(sh).connect(g).connect(D);
      },
      // ice: crackles and creaks, short clicks scattered over the span
      crackle(t, dur, o = {}) {
        const n = Math.round(dur * (o.rate ?? 18)), vol = o.vol ?? 0.12;
        for (let i = 0; i < n; i++) {
          const tt = t + Math.random() * dur, s = src(tt, tt + 0.05, 1.5), hp = ac.createBiquadFilter(); hp.type = 'bandpass'; hp.frequency.value = 1500 + Math.random() * 5000; hp.Q.value = 4;
          const g = ac.createGain(); env(g, tt, 0.0005, 0, 0.02 + Math.random() * 0.04, vol * (0.3 + Math.random() * 0.7)); s.connect(hp).connect(g).connect(pan(Math.random() * 1.6 - 0.8)).connect(D);
        }
      },
      // glass and ice shattering: a crack, a spray of high pings and a hiss
      shatter(t, o = {}) {
        const vol = o.vol ?? 0.35;
        I.boom(t, { vol: vol * 0.8, len: 1.6, f0: 90, f1: 35, bright: 6000 });
        for (let i = 0; i < 26; i++) I.bell(t + Math.random() * 0.9, 1800 + Math.random() * 5200, { vol: vol * 0.09 * Math.random(), decay: 0.3 + Math.random() * 0.8, ratio: 2.76, index: 1.2 });
        const n = src(t, t + 1.6), hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 3500; const g = ac.createGain(); env(g, t, 0.002, 0.05, 1.3, vol * 0.4); n.connect(hp).connect(g).connect(D);
      },
      // a high soft ping, the tiny cast
      tink(t, n, o = {}) { I.bell(t, n, { vol: o.vol ?? 0.05, decay: o.decay ?? 3.5, ratio: 2, index: 0.6, pan: o.pan ?? 0.2 }); },
      // keys on a board, for the Zero Day upload
      keys(t, n, gap, o = {}) {
        for (let i = 0; i < n; i++) { const tt = t + i * gap * (0.8 + Math.random() * 0.4), s = src(tt, tt + 0.03, 2), bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 3000 + Math.random() * 1500; bp.Q.value = 2; const g = ac.createGain(); env(g, tt, 0.0005, 0, 0.025, o.vol ?? 0.15); s.connect(bp).connect(g).connect(B.close); }
      },
      // a digital glitch: square bursts that jump in pitch
      glitch(t, dur, o = {}) {
        const vol = o.vol ?? 0.06, n = Math.round(dur * 22);
        for (let i = 0; i < n; i++) { const tt = t + i * dur / n; if (Math.random() < 0.45) continue; const v = osc('square', 80 + Math.random() * 1600, tt, tt + 0.04); const g = ac.createGain(); env(g, tt, 0.001, 0.02, 0.01, vol); v.connect(g).connect(pan(Math.random() - 0.5)).connect(D); }
      },
      // a pulsing synth bass on a grid
      pulse(t, n, beat, notes, o = {}) {
        for (let i = 0; i < n; i++) {
          const tt = t + i * beat, f = hz(notes[i % notes.length]);
          const v = osc('sawtooth', f, tt, tt + beat), lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 6;
          lp.frequency.setValueAtTime(o.open ?? 900, tt); lp.frequency.exponentialRampToValueAtTime(120, tt + beat * 0.8);
          const g = ac.createGain(); env(g, tt, 0.004, 0, beat * 0.85, o.vol ?? 0.08); v.connect(lp).connect(g).connect(D);
        }
      },
      // a voice made of blips (Undertale / Animal Crossing style): syllables [[at, from, to, len]] of a square wave
      // through a mouth-like band-pass; a rising last syllable sounds like a worried question
      blip(t, syl, o = {}) {
        const vol = o.vol ?? 0.07;
        for (const [at, f0, f1, len] of syl) {
          const tt = t + at, v = osc(o.wave || 'square', hz(f0), tt, tt + len + 0.05);
          v.frequency.setValueAtTime(hz(f0), tt); v.frequency.exponentialRampToValueAtTime(hz(f1), tt + len);
          const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = o.mouth ?? 1400; bp.Q.value = 1.1;
          const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3600;
          const g = ac.createGain(); env(g, tt, 0.006, len * 0.6, len * 0.4 + 0.03, vol);
          v.connect(bp).connect(lp).connect(g).connect(pan(o.pan ?? 0)).connect(o.dest || D);
        }
      },
      // sub-bass: a deep sine (and its octave) that swells, with a slow pulse; the rumble you feel more than hear
      sub(t, dur, o = {}) {
        const end = t + dur, f0 = o.f0 ?? 38, f1 = o.f1 ?? f0, vol = o.vol ?? 0.3;
        const g = ac.createGain(); g.gain.setValueAtTime(vol * 0.03, t); g.gain.linearRampToValueAtTime(vol * 0.35, t + (o.attack ?? dur * 0.8) * 0.45); g.gain.exponentialRampToValueAtTime(vol, t + (o.attack ?? dur * 0.8)); g.gain.setValueAtTime(vol, end - (o.release ?? 0.2)); g.gain.exponentialRampToValueAtTime(0.0001, end);
        const pul = ac.createGain(); pul.gain.value = 1;
        if (o.pulse) { const l = osc('sine', o.pulse, t, end), lg = ac.createGain(); lg.gain.value = o.depth ?? 0.35; l.connect(lg).connect(pul.gain); }
        for (const [m, a] of [[1, 1], [2, 0.3]]) { const v = osc('sine', f0 * m, t, end); v.frequency.setValueAtTime(f0 * m, t); v.frequency.linearRampToValueAtTime(f1 * m, end); const ga = ac.createGain(); ga.gain.value = a; v.connect(ga).connect(pul); }
        pul.connect(g).connect(o.dest || D);
      },
      // a distorted low drone: detuned saws driven hard and kept dark
      grit(t, dur, n, o = {}) {
        const end = t + dur, f = hz(n), vol = o.vol ?? 0.08;
        const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(o.cut ?? 220, t); lp.frequency.linearRampToValueAtTime(o.cutTo ?? o.cut ?? 220, end); lp.Q.value = 1.5;
        const sh = shaper(ac, o.drive ?? 5);
        const g = ac.createGain(); g.gain.setValueAtTime(vol * 0.03, t); g.gain.linearRampToValueAtTime(vol * 0.35, t + (o.attack ?? dur * 0.6) * 0.45); g.gain.exponentialRampToValueAtTime(vol, t + (o.attack ?? dur * 0.6)); g.gain.setValueAtTime(vol, end - (o.release ?? 0.15)); g.gain.exponentialRampToValueAtTime(0.0001, end);
        for (const d of [-9, 0, 7]) { const v = osc('sawtooth', f, t, end); v.detune.value = d; v.connect(sh); }
        sh.connect(lp).connect(g).connect(o.dest || D);
      },
      // a beam: a hot buzzing hum and a sizzle of crackling noise on top
      sizzle(t, dur, o = {}) {
        const end = t + dur, vol = o.vol ?? 0.12;
        const n = src(t, end, 1.3), bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 4200; bp.Q.value = 0.8;
        const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.04); g.gain.setValueAtTime(vol, end - 0.06); g.gain.exponentialRampToValueAtTime(0.0001, end);
        const am = osc('square', 31, t, end), ag = ac.createGain(); ag.gain.value = 0.4; const tr = ac.createGain(); tr.gain.value = 0.6; am.connect(ag).connect(tr.gain);
        n.connect(bp).connect(tr).connect(g).connect(o.dest || D);
        const hm = osc('sawtooth', 82, t, end), hl = ac.createBiquadFilter(); hl.type = 'lowpass'; hl.frequency.value = 700; const hg = ac.createGain(); hg.gain.setValueAtTime(0.0001, t); hg.gain.exponentialRampToValueAtTime(vol * 0.8, t + 0.05); hg.gain.setValueAtTime(vol * 0.8, end - 0.06); hg.gain.exponentialRampToValueAtTime(0.0001, end);
        hm.connect(shaper(ac, 3)).connect(hl).connect(hg).connect(o.dest || D);
        I.crackle(t, dur, { rate: 30, vol: vol * 0.6 });
      },
      // a huge crack: a split-second white burst, a snap and a bright, falling boom
      crack(t, o = {}) {
        const vol = o.vol ?? 0.6;
        const n = src(t, t + 0.12, 2), hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 900;
        const g = ac.createGain(); env(g, t, 0.001, 0.01, 0.1, vol); n.connect(hp).connect(g).connect(o.dest || B.close);
        I.snap(t, { vol: vol * 0.8 });
        I.boom(t, { vol: vol, len: 1.4, f0: 220, f1: 50, bright: 8000 });
      },
      // a thin whine that climbs (a capacitor charging)
      whine(t, dur, o = {}) {
        const end = t + dur, v = osc('sine', o.from ?? 700, t, end), v2 = osc('triangle', (o.from ?? 700) * 1.5, t, end);
        v.frequency.setValueAtTime(o.from ?? 700, t); v.frequency.exponentialRampToValueAtTime(o.to ?? 4200, end);
        v2.frequency.setValueAtTime((o.from ?? 700) * 1.5, t); v2.frequency.exponentialRampToValueAtTime((o.to ?? 4200) * 1.5, end);
        const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(o.vol ?? 0.03, end - 0.02); g.gain.linearRampToValueAtTime(0.0001, end);
        const g2 = ac.createGain(); g2.gain.value = 0.3; v.connect(g); v2.connect(g2).connect(g); g.connect(o.dest || D);
      },
    };
    return I;
  }

  // ---------- the cues ----------
  // each is (I, t0) => schedules everything from t0; times are seconds into the cutscene
  const CUES = {
    // Doom (20 s): shaped like Gid's reference clip but all our own sound, on round 6's beats. Quiet; a sharp cast sting at
    // the glow; a shimmer as the orb gathers and the caster's pleased hum; a rising whoosh as it climbs; the bystanders'
    // blip-voice "Doom?" over a tense plateau; pulses as the boss sees it; braams as it opens; a sub-bass rumble and a
    // distorted drone swelling with the pull; a deep boom as each bubble and then the boss goes in; a muffled, eerie
    // inside; a sucking rise as it collapses, a snap, silence and one bell-like twinkle; the explosion; the landing; boings
    // and pops for the bubbles; a heavy pulsing tail in D major
    doom(I, t) {
      I.drone(t, 2.6, 'D1', { vol: 0.05, attack: 1.2, release: 0.6, cut: 120 });
      // 0.55 the cast sting
      I.snap(t + 0.52, { vol: 0.28 });
      I.brass(t + 0.55, 0.4, ['D3', 'F3', 'A3', 'D4'], { vol: 0.16, open: 2600, rise: 0.02 });
      I.choir(t + 0.55, 0.6, ['D4', 'A4', 'D5'], { vol: 0.05, attack: 0.02, release: 0.5 });
      I.drum(t + 0.55, { vol: 0.5, f0: 130, f1: 50, decay: 0.7 });
      I.tink(t + 0.6, 'D7', { vol: 0.05 }); I.tink(t + 0.62, 'A7', { vol: 0.02 });
      // 1.0-2.4 the orb gathers: a shimmer drawing in, a low swell, a dark bell as it forms
      I.swell(t + 1.0, 1.3, { vol: 0.08, to: 2400 });
      I.strings(t + 1.0, 1.5, ['D5', 'Eb5'], { vol: 0.015, attack: 0.8, release: 0.3, cut: 5000 });
      I.sub(t + 1.1, 1.4, { f0: 46, vol: 0.12, attack: 1.2, release: 0.2 });
      I.bell(t + 2.15, 'D4', { vol: 0.06, decay: 2.2, ratio: 1.41, index: 2 });
      I.blip(t + 1.35, [[0, 'D5', 'D5', 0.09], [0.13, 'F#5', 'F#5', 0.09], [0.27, 'A5', 'D6', 0.2]], { vol: 0.06, mouth: 1700, pan: 0.1 });
      // 2.5-3.4 it rises
      I.whoosh(t + 2.45, 1.0, { vol: 0.16, from: 200, peak: 1800, to: 900, panFrom: 0.2, panTo: -0.2 });
      I.whine(t + 2.5, 0.95, { from: 300, to: 1200, vol: 0.02 });
      // 3.4-5.6 the worried looks: a held, tense plateau under the bystanders' "Doom?"
      I.drone(t + 3.3, 6.0, 'D1', { vol: 0.05, attack: 2.0, release: 0.2, cut: 150 });
      I.strings(t + 3.4, 2.2, ['D3', 'Eb3'], { vol: 0.04, attack: 0.5, release: 0.3, cut: 800 });
      I.strings(t + 3.4, 3.8, ['D4', 'Eb4', 'A4'], { vol: 0.03, attack: 1.0, release: 0.3, cut: 2400, cutTo: 3600 });
      I.ostinato(t + 3.4, 17, 0.22, ['D4', 'D4', 'Eb4', 'D4'], { vol: 0.03 });
      for (const [b, v] of [[3.7, 0.18], [4.4, 0.2], [5.1, 0.23]]) I.heart(t + b, { vol: v });
      I.blip(t + 3.55, [[0, 'E5', 'E5', 0.12], [0.17, 'E5', 'A5', 0.24]], { vol: 0.065, mouth: 1500, pan: -0.4 });
      I.blip(t + 3.95, [[0, 'G4', 'G4', 0.12], [0.17, 'G4', 'C5', 0.26]], { vol: 0.07, mouth: 1100, pan: 0.4 });
      I.blip(t + 4.3, [[0, 'C5', 'C5', 0.09], [0.12, 'C5', 'C5', 0.09], [0.25, 'C5', 'G5', 0.24]], { vol: 0.065, mouth: 1300, pan: -0.7 });
      I.brass(t + 4.72, 0.22, ['D2', 'A2'], { vol: 0.13, open: 1600, rise: 0.02 }); I.drum(t + 4.72, { vol: 0.3, f0: 150, f1: 70, decay: 0.3 });
      I.blip(t + 5.1, [[0, 'E5', 'A5', 0.2]], { vol: 0.04, mouth: 1500, pan: -0.4 }); I.blip(t + 5.1, [[0, 'G4', 'C5', 0.2]], { vol: 0.045, mouth: 1100, pan: 0.4 }); I.blip(t + 5.1, [[0, 'C5', 'G5', 0.2]], { vol: 0.04, mouth: 1300, pan: -0.7 });
      // 5.6-7.2 the boss sees it grow: pulses that climb and close in
      I.strings(t + 5.6, 1.7, ['D2', 'Eb2', 'A2'], { vol: 0.05, attack: 1.2, release: 0.15, cut: 500, cutTo: 1700 });
      for (let i = 0, b = 5.6; b < 7.2; i++, b += 0.36 - i * 0.02) I.drum(t + b, { vol: 0.22 + i * 0.03, f0: 90, f1: 40, decay: 0.35 });
      I.swell(t + 5.9, 1.3, { vol: 0.12, to: 3000 });
      I.sub(t + 5.8, 1.5, { f0: 41, vol: 0.12, attack: 1.3 });
      // 7.2 the hole opens: braams
      const prog = [[7.2, ['D1', 'D2', 'A2'], ['D4', 'F4', 'A4']], [8.0, ['Bb0', 'Bb1', 'F2'], ['D4', 'F4', 'Bb4']], [8.8, ['G1', 'D2', 'Bb2'], ['D4', 'G4', 'Bb4']]];
      for (const [b, br, ch] of prog) { I.brass(t + b, 0.65, br, { vol: 0.18, open: 1900 }); I.choir(t + b, 0.75, ch, { vol: 0.04, attack: 0.15, release: 0.4 }); I.drum(t + b, { vol: 0.6, f0: 110, f1: 42, decay: 1.0 }); }
      // 8.0-14.4 the pull: a sub-bass rumble and a distorted drone swell until the low end is most of the mix
      I.sub(t + 8.0, 6.4, { f0: 36, f1: 30, vol: 0.55, attack: 4.0, release: 0.12, pulse: 5.5, depth: 0.3 });
      I.grit(t + 8.0, 6.4, 'D1', { vol: 0.11, attack: 3.6, release: 0.12, cut: 160, cutTo: 420, drive: 6 });
      I.rumble(t + 7.9, 6.5, { vol: 0.22, cut: 140, attack: 3.8, release: 0.12 });
      I.wind(t + 8.0, 6.4, [[0.6, 0.3], [3.0, 0.7], [6.0, 1]], { vol: 0.2, f: 380, gust: 0.5, whistle: 820 });
      for (let i = 0, b = 9.0; b < 11.6; i++, b += 0.34 - i * 0.012) I.drum(t + b, { vol: 0.28 + i * 0.025, f0: 120, f1: 48, decay: 0.4 });
      I.brass(t + 9.6, 2.0, ['D1', 'D2'], { vol: 0.1, open: 900, rise: 1.5 });
      for (const [b, n] of [[9.7, 'A5'], [10.35, 'C#6'], [11.0, 'E6']]) { I.brass(t + b, 0.18, ['A2', 'A3'], { vol: 0.12, open: 2600, rise: 0.02 }); I.bell(t + b + 0.02, n, { vol: 0.06, decay: 1.0, ratio: 3.5, index: 1.5 }); I.drum(t + b, { vol: 0.3, f0: 210, f1: 100, decay: 0.22, slap: 1600 }); }
      for (let i = 0; i < 6; i++) I.drum(t + 12.0 + i * 0.4, { vol: 0.3 + i * 0.05, f0: 140, f1: 50, decay: 0.5 });
      for (const b of [13.65, 13.95, 14.25]) { I.boom(t + b, { vol: 0.5, len: 1.4, f0: 70, f1: 28 }); I.whoosh(t + b - 0.35, 0.4, { vol: 0.12, from: 300, peak: 1200, to: 150 }); }
      I.boom(t + 14.32, { vol: 0.8, len: 2.0, f0: 60, f1: 24 });
      // 14.4-16.4 inside: muffled, low and eerie, a slow heartbeat
      I.drone(t + 14.4, 2.0, 'D1', { vol: 0.09, attack: 0.3, release: 0.2, cut: 220 });
      I.choir(t + 14.5, 1.8, ['D3', 'Ab3'], { vol: 0.035, vowel: 'oo', attack: 0.5, release: 0.3 });
      I.strings(t + 14.4, 2.0, ['D2', 'Ab2'], { vol: 0.04, attack: 0.4, release: 0.2, cut: 400 });
      for (const b of [14.7, 15.5, 16.2]) I.heart(t + b, { vol: 0.2 });
      I.wind(t + 14.4, 2.0, [[0.4, 0.5], [2.0, 0.6]], { vol: 0.1, f: 260, gust: 0.4, whistle: 520 });
      // 16.4-17.6 the collapse, slow: a long sucking rise that pulls everything in
      I.riser(t + 16.4, 1.2, { vol: 0.15, from: 200, to: 5000, f0: 80, f1: 1200 });
      I.swell(t + 16.6, 1.0, { vol: 0.12, to: 5000 });
      I.sub(t + 16.4, 1.25, { f0: 44, f1: 30, vol: 0.3, attack: 1.0, release: 0.1 });
      // 17.6-18.1 the held point: a snap and near silence, one thin high note
      I.snap(t + 17.6, { vol: 0.45 });
      I.hush(t + 17.62, 0.45, 0.02);
      I.strings(t + 17.62, 0.5, ['A6'], { vol: 0.006, attack: 0.1, release: 0.1, cut: 8000, dest: I.CLOSE });
      // 18.1 the twinkle: a bright, glassy chime with a sparkle above it
      I.bell(t + 18.1, 'A6', { vol: 0.07, decay: 1.4, ratio: 2, index: 0.6, dest: I.CLOSE });
      I.bell(t + 18.12, 'E7', { vol: 0.035, decay: 1.0, ratio: 3, index: 0.8, dest: I.CLOSE });
      for (let i = 0; i < 5; i++) I.tink(t + 18.16 + i * 0.05, ['A7', 'E7', 'C#8', 'A7', 'E8'][i], { vol: 0.02 - i * 0.003, decay: 0.6 });
      // 18.4-19.9 the explosion builds: a rising rumble, a riser and a tightening drum roll
      I.sub(t + 18.4, 1.5, { f0: 32, f1: 46, vol: 0.45, attack: 1.4, release: 0.05, pulse: 6, depth: 0.25 });
      I.rumble(t + 18.4, 1.5, { vol: 0.2, cut: 200, attack: 1.4, release: 0.05 });
      I.riser(t + 18.5, 1.4, { vol: 0.16, from: 300, to: 7000, f0: 110, f1: 1760 });
      I.grit(t + 18.4, 1.5, 'D1', { vol: 0.08, attack: 1.3, release: 0.05, cut: 200, cutTo: 900, drive: 6 });
      for (let i = 0, b = 18.5; b < 19.85; i++, b += Math.max(0.05, 0.22 - i * 0.012)) I.drum(t + b, { vol: 0.16 + i * 0.012, f0: 160, f1: 70, decay: 0.15, slap: 1200 });
      I.hush(t + 19.82, 0.08, 0.15);
      // 19.9 the explosion launches everyone out
      I.boom(t + 19.9, { vol: 0.9, len: 2.0, f0: 100, f1: 28, bright: 5000 });
      I.whoosh(t + 19.92, 0.55, { vol: 0.25, from: 2500, peak: 4000, to: 300 });
      I.crackle(t + 19.92, 0.9, { rate: 40, vol: 0.12 });
      I.brass(t + 19.9, 0.5, ['D2', 'A2', 'D3'], { vol: 0.14, open: 2600, rise: 0.03 });
      // 20.5 the landing: a layered explosion
      I.boom(t + 20.5, { vol: 0.95, len: 2.6, f0: 70, f1: 22 });
      I.boom(t + 20.5, { vol: 0.4, len: 0.9, f0: 180, f1: 60, bright: 6000 });
      I.brass(t + 20.5, 0.9, ['D1', 'D2', 'A2'], { vol: 0.18, open: 2400, rise: 0.06 });
      I.rumble(t + 20.55, 1.6, { vol: 0.14, cut: 260, attack: 0.1, release: 1.1 });
      // the bubbles bounce (boing), a short comic sting, then pop, pop, pop
      for (const [b, f] of [[20.57, 330], [20.65, 370], [20.73, 300]]) { I.drum(t + b, { vol: 0.16, f0: f, f1: f * 0.55, decay: 0.18, slap: 900 }); I.drum(t + b + 0.12, { vol: 0.08, f0: f * 1.1, f1: f * 0.6, decay: 0.12 }); }
      [['D5', 0], ['F#5', 0.1], ['A5', 0.2]].forEach(([n, d]) => I.bell(t + 20.9 + d, n, { vol: 0.04, decay: 0.4, ratio: 2, index: 0.5 }));
      I.brass(t + 21.15, 0.3, ['D3', 'F#3', 'A3'], { vol: 0.09, open: 2200, rise: 0.02 });
      for (const [b, n] of [[21.25, 'E6'], [21.45, 'G6'], [21.65, 'B6']]) { I.snap(t + b, { vol: 0.08 }); I.bell(t + b, n, { vol: 0.03, decay: 0.5, ratio: 2, index: 0.4 }); }
      // dizzy: a woozy little slide for the bots
      I.blip(t + 21.8, [[0, 'A5', 'E5', 0.35], [0.4, 'G5', 'D5', 0.35]], { vol: 0.035, wave: 'triangle', mouth: 1300, pan: -0.3 });
      // the proud caster: its pleased hum again
      I.blip(t + 22.2, [[0, 'D5', 'D5', 0.09], [0.13, 'F#5', 'F#5', 0.09], [0.27, 'A5', 'D6', 0.25]], { vol: 0.055, mouth: 1700, pan: 0.1 });
      // the tail: heavy and pulsing, resolving to D major
      I.sub(t + 20.7, 2.3, { f0: 41, vol: 0.3, attack: 0.2, release: 0.7, pulse: 3, depth: 0.45 });
      I.strings(t + 21.2, 1.8, ['D3', 'F#3', 'A3', 'D4'], { vol: 0.045, attack: 0.3, release: 0.8, cut: 2400 });
      I.choir(t + 21.3, 1.7, ['A4', 'D5', 'F#5'], { vol: 0.025, vowel: 'oo', attack: 0.4, release: 0.8 });
    },
    // Satellite Strike (id meteor, 22.1 s; round 10 added the dome's growth at 11.8-14.6; round 9 added the squad's worried beat at 7.6, the blast throwing them back at 13 and the end): the call, orbit and the satellite swinging in (servos and a deep pad), the
    // charge (a chime for each ring, a whine climbing to the shot), the shot, the beam burning, the cut and the
    // detonation, the cloud rising over a long low roar, then C major
    meteor(I, t) {
      I.drum(t + 0.1, { vol: 0.5, f0: 100, f1: 40, decay: 1.2 });
      I.brass(t + 0.1, 1.1, ['C1', 'C2', 'G2'], { vol: 0.14, open: 1300, rise: 0.5 });
      I.keys(t + 0.5, 8, 0.07, { vol: 0.1 });
      // orbit: wide and high, the choir and bells over a deep drone as the world turns, and the satellite's low hum
      I.sub(t + 1.5, 7.95, { f0: 55, f1: 58, vol: 0.12, attack: 1.5, release: 0.05, pulse: 0.7, depth: 0.25 });
      I.grit(t + 1.5, 7.95, 'A0', { vol: 0.03, attack: 2.0, release: 0.05, cut: 180, drive: 3 });
      I.drone(t + 1.4, 7.8, 'C1', { vol: 0.07, attack: 1.2, release: 0.4 });
      I.choir(t + 1.5, 3.2, ['C4', 'G4', 'Eb5'], { vol: 0.04, attack: 0.9, release: 0.8 });
      I.strings(t + 1.5, 3.4, ['G5', 'C6'], { vol: 0.016, attack: 1.0, release: 0.6, cut: 7000 });
      for (let i = 0; i < 5; i++) I.bell(t + 1.6 + i * 0.4, ['C6', 'G6', 'Eb6', 'D6', 'G5'][i], { vol: 0.02, decay: 2.2 });
      // the satellite swings in: a slow brass rise and the servos
      I.brass(t + 3.0, 1.8, ['Ab0', 'Ab1', 'Eb2'], { vol: 0.15, open: 1000, rise: 0.8 });
      I.whoosh(t + 3.0, 1.8, { vol: 0.1, from: 120, peak: 900, to: 200, panFrom: -0.6, panTo: 0.4 });
      for (const b of [3.3, 3.9, 4.4]) I.glitch(t + b, 0.18, { vol: 0.03 });
      I.strings(t + 3.2, 1.9, ['C2', 'G2', 'Eb3'], { vol: 0.045, attack: 0.8, release: 0.2, cut: 900, cutTo: 1800 });
      // the charge: a chime as each ring lights, a whine climbing under them
      ['C5', 'Eb5', 'G5', 'Bb5', 'C6', 'Eb6'].forEach((n, i) => { I.bell(t + 5.2 + i * 0.3, n, { vol: 0.05, decay: 1.4, ratio: 3.5, index: 1.4 }); I.drum(t + 5.2 + i * 0.3, { vol: 0.12, f0: 180 + i * 20, f1: 90, decay: 0.15, slap: 2000 }); });
      // the hum before release: a low tone swelling under the whine
      I.drone(t + 5.6, 3.9, 'C2', { vol: 0.09, attack: 1.8, release: 0.05, cut: 400 });
      I.strings(t + 6.6, 2.85, ['C4', 'G4'], { vol: 0.02, attack: 0.9, release: 0.05, cut: 3000 });
      I.riser(t + 5.0, 4.2, { vol: 0.12, from: 300, to: 6000, f0: 130, f1: 1040 });
      I.whine(t + 5.0, 4.2, { from: 600, to: 5200, vol: 0.035 });
      I.pulse(t + 5.0, 25, 0.18, ['C2', 'C2', 'Eb2', 'C2'], { vol: 0.06, open: 1100 });
      for (const [b, v] of [[6.6, 0.24], [7.0, 0.28], [7.35, 0.32]]) I.heart(t + b, { vol: v });
      // 7.6-9.2 (round 9) the squad looks at each other, then at us: Doom's worried "uh?" blips, a stab as they turn
      for (const [b, v] of [[7.9, 0.2], [8.5, 0.22], [9.0, 0.25]]) I.heart(t + b, { vol: v });
      I.blip(t + 7.75, [[0, 'E5', 'E5', 0.12], [0.17, 'E5', 'A5', 0.24]], { vol: 0.065, mouth: 1500, pan: -0.4 });
      I.blip(t + 8.1, [[0, 'G4', 'G4', 0.12], [0.17, 'G4', 'C5', 0.26]], { vol: 0.07, mouth: 1100, pan: 0.4 });
      I.brass(t + 8.42, 0.22, ['C2', 'G2'], { vol: 0.13, open: 1600, rise: 0.02 }); I.drum(t + 8.42, { vol: 0.3, f0: 150, f1: 70, decay: 0.3 });
      I.blip(t + 8.7, [[0, 'C5', 'C5', 0.09], [0.12, 'C5', 'C5', 0.09], [0.25, 'C5', 'G5', 0.24]], { vol: 0.065, mouth: 1300, pan: -0.6 });
      I.hush(t + 9.22, 0.23, 0.01);
      // the shot
      I.crack(t + 9.45, { vol: 0.75 });
      I.whoosh(t + 9.5, 0.5, { vol: 0.2, from: 3000, peak: 6000, to: 400, panFrom: 0.4, panTo: -0.4 });
      // it lands: the beam burning, the shields
      I.boom(t + 10.15, { vol: 0.8, len: 1.6, f0: 90, f1: 34 });
      I.brass(t + 10.15, 1.9, ['C1', 'C2', 'G2'], { vol: 0.18, open: 2200, rise: 0.05 });
      I.choir(t + 10.15, 4.4, ['C4', 'Eb4', 'G4'], { vol: 0.04, attack: 0.1, release: 0.2 });
      I.rumble(t + 10.15, 4.45, { vol: 0.2, cut: 500, attack: 0.05, release: 0.1 });
      I.sizzle(t + 10.15, 2.0, { vol: 0.13 });
      I.sizzle(t + 9.48, 0.5, { vol: 0.06 });
      for (const [b, n] of [[10.2, 'G5'], [10.3, 'C6'], [10.4, 'Eb6']]) I.bell(t + b, n, { vol: 0.03, decay: 1.4, ratio: 1.5, index: 0.8 });
      for (let i = 0; i < 6; i++) I.drum(t + 10.3 + i * 0.3, { vol: 0.35 + i * 0.04, f0: 140, f1: 55, decay: 0.4 });
      // the beam cuts and it goes up
      // 11.8-14.6 (round 10) the dome of red light grows from the beam's foot, slow then faster: a swell and a hum climbing with it
      I.swell(t + 12.4, 2.15, { vol: 0.13, to: 3000 });
      I.drone(t + 11.8, 2.8, 'C2', { vol: 0.08, attack: 2.2, release: 0.05, cut: 600 });
      I.riser(t + 11.9, 2.6, { vol: 0.09, from: 150, to: 2800, f0: 55, f1: 300 });
      I.grit(t + 13.0, 1.55, 'C1', { vol: 0.045, attack: 1.2, release: 0.05, cut: 300, cutTo: 1100, drive: 3 });
      I.hush(t + 14.52, 0.08, 0.1);
      I.boom(t + 14.6, { vol: 0.95, len: 3.4, f0: 68, f1: 22 });
      I.brass(t + 14.6, 1.4, ['C1', 'C2', 'G2', 'C3'], { vol: 0.2, open: 2600, rise: 0.06 });
      I.drum(t + 14.6, { vol: 0.8, f0: 85, f1: 30, decay: 1.8 });
      I.rumble(t + 14.7, 3.9, { vol: 0.22, cut: 240, attack: 0.3, release: 2.0 });
      // the energy dome swelling through everything: a rising hum and an electric crackle
      I.swell(t + 14.6, 0.9, { vol: 0.14, to: 5000 }); I.grit(t + 14.6, 1.4, 'E1', { vol: 0.06, attack: 0.5, release: 0.6, cut: 500, cutTo: 1400, drive: 4 }); I.glitch(t + 14.7, 0.7, { vol: 0.04 });
      I.sub(t + 14.6, 3.6, { f0: 34, f1: 28, vol: 0.4, attack: 0.15, release: 2.2, pulse: 2.2, depth: 0.3 });
      I.boom(t + 14.6, { vol: 0.45, len: 1.0, f0: 200, f1: 60, bright: 5000 });
      I.crackle(t + 14.65, 1.6, { rate: 30, vol: 0.1 });
      // the quiet: Ab major to C major under the cloud
      I.strings(t + 15.7, 1.6, ['Ab2', 'C3', 'Eb3', 'Ab3'], { vol: 0.06, attack: 0.5, release: 0.4 });
      I.choir(t + 15.8, 1.5, ['Eb4', 'Ab4', 'C5'], { vol: 0.03, vowel: 'oo', attack: 0.5, release: 0.4 });
      I.strings(t + 17.3, 1.7, ['C3', 'E3', 'G3', 'C4', 'E4'], { vol: 0.065, attack: 0.3, release: 1.2 });
      I.choir(t + 17.3, 1.6, ['G4', 'C5', 'E5'], { vol: 0.032, vowel: 'oo', attack: 0.4, release: 1.2 });
      I.drum(t + 17.4, { vol: 0.38, f0: 90, f1: 40, decay: 1.4 });
      // 12.95-14.3 (round 9) the blast front hits the shields, holds a beat and throws the squad back: a whoosh, a thud on the
      // shields, the shields breaking, a tumble and a boing for each landing
      I.whoosh(t + 15.45, 0.6, { vol: 0.18, from: 200, peak: 1400, to: 300, panFrom: 0.5, panTo: -0.3 });
      I.boom(t + 15.8, { vol: 0.5, len: 0.8, f0: 120, f1: 45, bright: 3000 });
      for (const [b, n] of [[16.1, 'E6'], [16.2, 'G6']]) { I.snap(t + b, { vol: 0.08 }); I.bell(t + b, n, { vol: 0.03, decay: 0.5, ratio: 2, index: 0.4 }); }
      I.whoosh(t + 16.0, 0.7, { vol: 0.14, from: 900, peak: 2400, to: 300, panFrom: -0.2, panTo: 0.5 });
      for (const [b, f] of [[16.8, 330], [16.85, 300], [16.9, 370]]) { I.drum(t + b, { vol: 0.16, f0: f, f1: f * 0.55, decay: 0.18, slap: 900 }); I.drum(t + b + 0.12, { vol: 0.08, f0: f * 1.1, f1: f * 0.6, decay: 0.12 }); }
      // 16.0 the caster, pleased: its little hum; 17.4 the bots get up dizzy and dust off; C major to the end
      I.strings(t + 18.5, 3.6, ['C3', 'E3', 'G3', 'C4'], { vol: 0.05, attack: 0.6, release: 1.2 });
      I.choir(t + 18.6, 3.4, ['G4', 'C5', 'E5'], { vol: 0.025, vowel: 'oo', attack: 0.6, release: 1.2 });
      I.blip(t + 18.8, [[0, 'C5', 'C5', 0.09], [0.13, 'E5', 'E5', 0.09], [0.27, 'G5', 'C6', 0.25]], { vol: 0.055, mouth: 1700, pan: 0.1 });
      I.blip(t + 20.4, [[0, 'A5', 'E5', 0.35], [0.4, 'G5', 'D5', 0.35]], { vol: 0.035, wave: 'triangle', mouth: 1300, pan: -0.3 });
      I.blip(t + 20.8, [[0, 'G5', 'D5', 0.35], [0.4, 'F5', 'C5', 0.35]], { vol: 0.03, wave: 'triangle', mouth: 1200, pan: 0.3 });
      for (const b of [21.1, 21.25, 21.4, 21.6]) I.snap(t + b, { vol: 0.05 });
      I.drum(t + 21.5, { vol: 0.25, f0: 90, f1: 40, decay: 1.0 });
    },
    // Ice Age: a breath, wind and frost, a frozen hush, the cracks, the shatter, a thaw (E minor to E major)
    iceage(I, t) {
      I.whoosh(t + 0.25, 1.3, { vol: 0.12, from: 300, peak: 1200, to: 200, panFrom: 0, panTo: 0.3 });
      ['E6', 'G6', 'B6', 'E7', 'B6', 'G6'].forEach((n, i) => I.bell(t + 0.3 + i * 0.16, n, { vol: 0.03, decay: 2.4, ratio: 3.5, index: 0.9 }));
      I.strings(t + 0.3, 6.0, ['E6', 'B6'], { vol: 0.012, attack: 1.2, release: 0.6, cut: 9000 });
      I.wind(t + 1.3, 5.8, [[0.6, 0.5], [2.4, 0.9], [4.5, 1.0], [5.8, 0.1]], { vol: 0.28, f: 900, q: 2.2, gust: 0.6, whistle: 1180 });
      I.drone(t + 1.4, 5.6, 'E1', { vol: 0.08, attack: 1.8, release: 1.0 });
      I.strings(t + 1.6, 4.6, ['E2', 'B2', 'G3'], { vol: 0.05, attack: 1.6, release: 0.8, cut: 900, cutTo: 2000 });
      I.crackle(t + 3.6, 3.4, { vol: 0.1, rate: 14 });
      for (const [b, ch] of [[3.8, ['E4', 'G4', 'B4']], [5.0, ['C4', 'E4', 'G4']], [6.0, ['B3', 'D#4', 'F#4']]]) { I.choir(t + b, 1.3, ch, { vol: 0.035, vowel: 'oo', attack: 0.4, release: 0.6 }); I.drum(t + b, { vol: 0.35, f0: 90, f1: 40, decay: 1.0 }); }
      for (const b of [4.4, 5.6, 6.8]) I.drum(t + b, { vol: 0.2, f0: 120, f1: 50, decay: 0.6, slap: 1200 });
      // the frozen hush, the tap
      I.strings(t + 6.6, 2.0, ['B6'], { vol: 0.008, attack: 0.5, release: 0.5, cut: 9000 });
      I.tink(t + 7.95, 'E7', { vol: 0.05 }); I.tink(t + 7.97, 'B7', { vol: 0.02 });
      // the cracks run, a glassy rise, a beat of nothing, the shatter
      for (const b of [8.7, 9.1, 9.35]) I.boom(t + b, { vol: 0.28, len: 0.7, f0: 160, f1: 60, bright: 7000 });
      I.crackle(t + 8.6, 0.95, { vol: 0.16, rate: 40 });
      I.riser(t + 8.6, 0.95, { vol: 0.12, from: 1500, to: 9000, f0: 660, f1: 2640 });
      I.hush(t + 9.5, 0.1, 0.05);
      I.shatter(t + 9.6, { vol: 0.5 });
      I.brass(t + 9.6, 1.3, ['E1', 'E2', 'B2', 'E3'], { vol: 0.18, open: 2200, rise: 0.08 });
      I.choir(t + 9.6, 1.4, ['E4', 'G4', 'B4', 'E5'], { vol: 0.045, attack: 0.05, release: 1.0 });
      I.drum(t + 9.6, { vol: 0.75, f0: 90, f1: 32, decay: 1.6 });
      // the thaw: E major, the celesta coming down
      I.strings(t + 10.6, 1.8, ['E3', 'G#3', 'B3', 'E4'], { vol: 0.06, attack: 0.5, release: 1.4 });
      I.choir(t + 10.7, 1.6, ['B4', 'E5', 'G#5'], { vol: 0.03, vowel: 'oo', attack: 0.5, release: 1.4 });
      ['E7', 'B6', 'G#6', 'E6'].forEach((n, i) => I.bell(t + 10.8 + i * 0.25, n, { vol: 0.03, decay: 2.2, ratio: 3.5, index: 0.8 }));
    },
    // Zero Day: dark keys, the upload on a pulse, the seam, the lock, silence, the lance, the cut burning out (A minor)
    zeroday(I, t) {
      I.drone(t + 0.0, 5.2, 'A0', { vol: 0.1, attack: 0.8, release: 0.1, cut: 120 });
      I.keys(t + 0.15, 15, 0.058, { vol: 0.16 });
      I.pulse(t + 1.2, 16, 60 / 140 / 2, ['A1', 'A1', 'A1', 'C2', 'A1', 'A1', 'E2', 'G1'], { vol: 0.07, open: 1100 });
      I.glitch(t + 1.2, 1.8, { vol: 0.035 });
      I.riser(t + 1.2, 1.8, { vol: 0.08, from: 300, to: 4000, f0: 110, f1: 880 });
      I.brass(t + 3.0, 1.0, ['A0', 'A1', 'E2'], { vol: 0.16, open: 1500, rise: 0.3 });
      I.choir(t + 3.0, 2.2, ['A3', 'C4', 'E4'], { vol: 0.035, attack: 0.6, release: 0.1 });
      I.whoosh(t + 3.0, 0.9, { vol: 0.14, from: 2000, peak: 600, to: 200, panFrom: 0, panTo: 0 });
      I.pulse(t + 3.0, 10, 60 / 140 / 2, ['A1', 'A1', 'Bb1', 'A1'], { vol: 0.08, open: 1600 });
      for (const [b, v] of [[4.2, 0.3], [4.6, 0.33], [4.9, 0.36], [5.1, 0.38]]) I.heart(t + b, { vol: v });
      I.riser(t + 4.2, 1.0, { vol: 0.14, from: 500, to: 7000, f0: 220, f1: 1760 });
      I.glitch(t + 4.4, 0.8, { vol: 0.04 });
      I.hush(t + 5.22, 0.56, 0.01);
      I.strings(t + 5.25, 0.5, ['A6'], { vol: 0.008, attack: 0.05, release: 0.2, cut: 8000, dest: I.CLOSE });
      I.boom(t + 5.8, { vol: 0.95, len: 3.0, f0: 80, f1: 24 });
      I.brass(t + 5.8, 1.4, ['A0', 'A1', 'E2', 'A2'], { vol: 0.2, open: 2600, rise: 0.06 });
      I.choir(t + 5.8, 1.4, ['A3', 'C4', 'E4', 'A4'], { vol: 0.05, attack: 0.04, release: 1.0 });
      I.drum(t + 5.8, { vol: 0.8, f0: 90, f1: 30, decay: 1.6 });
      I.glitch(t + 5.9, 1.4, { vol: 0.05 });
      I.rumble(t + 6.0, 2.6, { vol: 0.12, cut: 300, attack: 0.1, release: 1.6 });
      I.strings(t + 7.0, 1.6, ['F2', 'A2', 'C3', 'F3'], { vol: 0.05, attack: 0.5, release: 0.3 });
      I.strings(t + 8.4, 1.8, ['A2', 'E3', 'A3', 'B3'], { vol: 0.055, attack: 0.4, release: 1.4 });
      I.choir(t + 8.5, 1.6, ['E4', 'A4'], { vol: 0.03, vowel: 'oo', attack: 0.4, release: 1.4 });
      I.drum(t + 8.4, { vol: 0.35, f0: 80, f1: 40, decay: 1.2 });
    },
    // Fork Bomb: the line typed, the forks doubling (each a burst of twice as many notes, an octave up), the ring
    // closing, silence and the snap, the volley in waves, the copies coming home, calm (C# minor to E major)
    forkbomb(I, t) {
      I.keys(t + 0.15, 13, 0.065, { vol: 0.14 });
      I.drone(t + 0.0, 4.0, 'C#1', { vol: 0.07, attack: 1.0, release: 0.5 });
      const forks = [1.2, 1.56, 1.92, 2.28, 2.64, 3.0, 3.36], arp = ['C#4', 'E4', 'G#4', 'B4', 'C#5', 'E5', 'G#5', 'B5', 'C#6', 'E6', 'G#6', 'B6', 'C#7'];
      forks.forEach((b, k) => { const n = Math.min(8, 1 << k); for (let j = 0; j < n; j++) I.bell(t + b + j * 0.035, arp[Math.min(arp.length - 1, k + (j % 5))], { vol: 0.03 / Math.sqrt(n) + 0.01, decay: 0.6, ratio: 2, index: 0.7 }); I.drum(t + b, { vol: 0.15 + k * 0.03, f0: 160 + k * 20, f1: 70, decay: 0.3, slap: 1500 }); });
      I.riser(t + 1.2, 2.6, { vol: 0.09, from: 300, to: 5000, f0: 138, f1: 1108 });
      I.pulse(t + 1.2, 20, 60 / 132 / 2, ['C#2', 'C#2', 'E2', 'C#2', 'G#1', 'C#2', 'B1', 'C#2'], { vol: 0.07, open: 1200 });
      // the ring closes over it: the orchestra comes in
      I.brass(t + 4.0, 1.6, ['C#1', 'C#2', 'G#2'], { vol: 0.16, open: 1500, rise: 0.4 });
      I.choir(t + 4.0, 1.9, ['C#4', 'E4', 'G#4'], { vol: 0.04, attack: 0.5, release: 0.2 });
      I.strings(t + 4.0, 1.95, ['C#3', 'E3', 'G#3', 'C#4'], { vol: 0.05, attack: 0.6, release: 0.1, cut: 1400, cutTo: 3000 });
      I.ostinato(t + 4.0, 8, 60 / 132 / 2, ['C#3', 'C#4', 'G#3', 'C#4'], { vol: 0.04 });
      I.riser(t + 5.0, 1.0, { vol: 0.13, from: 400, to: 7000, f0: 277, f1: 2217 });
      I.hush(t + 6.02, 0.42, 0.01);
      I.snap(t + 6.1, { vol: 0.5 });
      // the volley, in waves
      [6.45, 6.7, 6.95, 7.2, 7.45, 7.7, 7.95].forEach((b, i) => { I.drum(t + b, { vol: 0.5, f0: 120, f1: 45, decay: 0.5 }); I.brass(t + b, 0.18, [['C#2', 'G#2'], ['E2', 'B2'], ['F#2', 'C#3'], ['G#2', 'D#3']][i % 4], { vol: 0.12, open: 2600, rise: 0.03, attack: 0.01 }); I.whoosh(t + b - 0.05, 0.3, { vol: 0.07, from: 1200, peak: 4000, to: 800, panFrom: (i % 2) - 0.5, panTo: 0 }); });
      I.boom(t + 8.2, { vol: 0.85, len: 2.6, f0: 75, f1: 26 });
      I.brass(t + 8.2, 1.2, ['C#1', 'C#2', 'G#2', 'C#3'], { vol: 0.2, open: 2600, rise: 0.06 });
      I.choir(t + 8.2, 1.2, ['C#4', 'E4', 'G#4', 'C#5'], { vol: 0.045, attack: 0.04, release: 0.8 });
      I.drum(t + 8.2, { vol: 0.75, f0: 90, f1: 32, decay: 1.5 });
      // they come home: a falling run of blips, then E major
      for (let j = 0; j < 12; j++) I.bell(t + 8.7 + j * 0.075, arp[12 - j], { vol: 0.025, decay: 0.5, ratio: 2, index: 0.6 });
      I.swell(t + 8.8, 0.8, { vol: 0.1, to: 6000 });
      I.strings(t + 9.7, 1.8, ['E3', 'G#3', 'B3', 'E4'], { vol: 0.06, attack: 0.4, release: 1.4 });
      I.choir(t + 9.8, 1.6, ['B4', 'E5', 'G#5'], { vol: 0.03, vowel: 'oo', attack: 0.5, release: 1.3 });
      I.tink(t + 9.65, 'E7', { vol: 0.04 });
    },
  };

  // ---------- live and offline ----------
  function open(audio) {
    if (!audio || !audio.ac) return null;
    let ac = null;
    try { ac = audio.ac(); } catch (e) { return null; }
    if (!ac || (audio.on && !audio.on())) return null;
    // out: the mode's own effects bus, the path its spell sounds already play through (Gid, 5 Dec 2026: Doom played silent
    // in his Chrome on the site's Music output); else the typing options' Music slider (WPMAudio.out, js/core.js)
    let dest = null, via = 'speakers';
    try { dest = audio.out ? audio.out() : null; if (dest) via = 'fight effects'; } catch (e) { dest = null; }
    if (!dest || dest.context !== ac) { dest = window.WPMAudio && WPMAudio.out ? WPMAudio.out(ac, 'music') : ac.destination; via = window.WPMAudio ? 'site music' : 'speakers'; }
    const B = bus(ac, dest), I = kit(ac, B);
    // the level coming out of the score, in dB, for the cutscene's check that it made a sound
    const an = ac.createAnalyser(); an.fftSize = 2048; B.out.connect(an);
    const buf = new Float32Array(2048);
    let peak = -120;
    const tap = setInterval(() => { an.getFloatTimeDomainData(buf); let s = 0; for (const x of buf) s += x * x; peak = Math.max(peak, 10 * Math.log10(s / buf.length + 1e-12)); }, 100);
    return {
      ac, via, level: () => peak,
      cue(name, off = 0) { const f = CUES[name]; if (f) f(I, ac.currentTime + 0.05 - off); },
      play(fn) { fn(I, ac.currentTime + 0.02); },
      close() { clearInterval(tap); const t = ac.currentTime; B.out.gain.setTargetAtTime(0, t + 0.5, 0.4); setTimeout(() => { try { B.out.disconnect(); } catch (e) {} }, 3000); },
    };
  }
  function render(name, secs) {
    const ac = new OfflineAudioContext(2, Math.ceil(44100 * secs), 44100);
    const B = bus(ac, ac.destination), I = kit(ac, B);
    CUES[name](I, 0.05);
    return ac.startRendering();
  }
  return { open, render, CUES, hz };
})();
