// The World Boss stages' sound (Gid, 30 Nov 2026: "amazing cinematic music"), made with Web Audio on the
// raid's own context (BossAudio.out()), under the phase's music loop:
//   WBAudio.bed(look)       the place's layer: the hall's hum and fans and data chirps, the vaults' cavern drone,
//                           drips and a far pump on the bar, the roof's wind and city, with an alarm in Corrupted
//                           and a slow siren and crackle in Kernel panic; a new look crossfades over 2.5 s
//   WBAudio.sting(ph, dur)  a transition's cue, dur s long: a brass swell that opens up, the impact, the fall (a
//                           long sweep down and the splash) or the rise (a riser and the burst), a closing chord.
//                           The music ducks under it and comes back for the countdown
//   WBAudio.play(name)      one-shots for the moves: 'crack' (cover hit), 'break' (cover broken), 'climb', 'height',
//                           'tear' (the slab torn up), 'throw', 'slab' (it lands), 'splash', 'collapse'
//   WBAudio.stop()          stops the layer (unmount); it follows the sound button through BossAudio.on
// Everything sits on BossAudio's 150 bpm grid where it has a pulse (a bar is 1.6 s).
window.WBAudio = (() => {
  const BAR = 1.6, BED_VOL = 0.5, STING_VOL = 0.55, FX_VOL = 0.65;
  let ac = null, out = null, bus = null, bed = null, want = -1, timer = 0, noiseBuf = null;
  function ready() {
    if (!window.BossAudio || !BossAudio.on) return false;
    if (!ac) {
      const o = BossAudio.out(); ac = o.ac; out = o.bus;
      bus = ac.createGain(); bus.gain.value = 1; bus.connect(out);
      const n = ac.sampleRate * 2; noiseBuf = ac.createBuffer(1, n, ac.sampleRate);
      const d = noiseBuf.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    }
    return true;
  }
  // ---------- small parts ----------
  function noise(dest, t0, t1, g0 = 1) { const s = ac.createBufferSource(); s.buffer = noiseBuf; s.loop = true; const g = ac.createGain(); g.gain.value = g0; s.connect(g).connect(dest); s.start(t0, Math.random() * 1.5); if (t1) s.stop(t1); return { s, g }; }
  function osc(type, f, dest, t0, t1, g0 = 1) { const o = ac.createOscillator(); o.type = type; o.frequency.value = f; const g = ac.createGain(); g.gain.value = g0; o.connect(g).connect(dest); o.start(t0); if (t1) o.stop(t1); return { o, g }; }
  function filt(type, f, q, dest) { const b = ac.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(dest); return b; }
  function env(g, t, a, h, r, peak) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.setValueAtTime(peak, t + a + h); g.gain.exponentialRampToValueAtTime(0.0001, t + a + h + r); }
  // a short blip, a drip, a thud
  function blip(dest, t, f, len, vol, type = 'sine', drop = 1) { const { o, g } = osc(type, f, dest, t, t + len + 0.05, 0); o.frequency.exponentialRampToValueAtTime(f * drop, t + len); env(g, t, 0.004, 0, len, vol); }
  function thud(dest, t, f, vol, len = 0.5) { const { o, g } = osc('sine', f, dest, t, t + len + 0.1, 0); o.frequency.exponentialRampToValueAtTime(f * 0.45, t + len); env(g, t, 0.006, 0.02, len, vol); }

  // ---------- the layers ----------
  const BEDS = {
    hall(dest, t, L) {
      const lp = filt('lowpass', 260, 0.7, dest);
      osc('sawtooth', 55, lp, t, 0, 0.05); osc('sawtooth', 110.4, lp, t, 0, 0.025);
      const fan = noise(filt('bandpass', 900, 0.6, dest), t, 0, 0.035);
      const parts = [fan];
      if (L.alarm) {
        // Corrupted: an alarm that rises and falls slowly (no pulsing light goes with it)
        const al = osc('triangle', 520, filt('lowpass', 1800, 0.7, dest), t, 0, 0.018);
        const lfo = osc('sine', 1 / 3.2, al.o.frequency, t, 0, 140); parts.push(al, lfo);
      }
      return { parts, every: 0.45, tick: tt => { if (Math.random() < 0.6) blip(dest, tt + Math.random() * 0.3, 2000 + Math.random() * 2400, 0.05, 0.012, 'square'); } };
    },
    vault(dest, t) {
      const lp = filt('lowpass', 150, 0.8, dest);
      osc('sine', 41.2, lp, t, 0, 0.09); osc('sine', 43.6, lp, t, 0, 0.07);
      noise(filt('lowpass', 220, 0.5, dest), t, 0, 0.06);
      const wash = noise(filt('bandpass', 2400, 0.4, dest), t, 0, 0.012);        // the water pouring in
      let n = 0;
      return { parts: [wash], every: BAR / 4, tick: tt => {
        if (Math.random() < 0.5) blip(dest, tt + Math.random() * 0.3, 1100 + Math.random() * 1400, 0.09, 0.03, 'sine', 0.55);   // drips
        if (n++ % 4 === 0) thud(dest, tt, 62, 0.07, 0.7);                                                                       // the far pump, once a bar
      } };
    },
    roof(dest, t, L) {
      const bp = filt('bandpass', 500, 0.8, dest);
      const wind = noise(bp, t, 0, 0.06);
      const lfo = osc('sine', 0.08, bp.frequency, t, 0, 260);
      noise(filt('lowpass', 180, 0.5, dest), t, 0, 0.035);                          // the city below
      const pad = filt('lowpass', 1400, 0.5, dest);
      osc('sine', 220, pad, t, 0, 0.012); osc('sine', 329.6, pad, t, 0, 0.009);
      const parts = [wind, lfo];
      if (L.panic) {
        const sir = osc('sawtooth', 300, filt('lowpass', 900, 0.8, dest), t, 0, 0.02);
        const sl = osc('sine', 1 / 4.8, sir.o.frequency, t, 0, 90); parts.push(sir, sl);
      }
      return { parts, every: 0.3, tick: tt => { if (L.panic && Math.random() < 0.35) { const { g } = noise(filt('highpass', 3000, 0.7, dest), tt, tt + 0.08, 0); env(g, tt, 0.002, 0.02, 0.05, 0.03); } } };
    },
  };
  function bedFor(look) {
    const L = window.WBStages ? WBStages.LOOKS[look] : { env: 'hall' };
    return { L, make: BEDS[L.env] || BEDS.hall };
  }
  function startBed(look) {
    const t = ac.currentTime, { L, make } = bedFor(look);
    const g = ac.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(BED_VOL, t + 2.5); g.connect(bus);
    const b = make(g, t, L);
    return { g, look, every: b.every, tick: b.tick, next: t + 0.2, nodes: [] };
  }
  function stopBed(b, s = 2.5) {
    if (!b) return;
    const t = ac.currentTime;
    b.g.gain.cancelScheduledValues(t); b.g.gain.setValueAtTime(b.g.gain.value, t); b.g.gain.linearRampToValueAtTime(0, t + s);
    setTimeout(() => { try { b.g.disconnect(); } catch (e) {} }, s * 1000 + 200);
  }
  function pump() {
    clearTimeout(timer);
    if (!bed || !ready()) return;
    const t = ac.currentTime;
    while (bed.next < t + 0.6) { bed.tick(bed.next); bed.next += bed.every; }
    timer = setTimeout(pump, 250);
  }
  function setBed(look) {
    want = look;
    if (!ready()) return;
    if (bed && bed.look === look) return;
    const old = bed; bed = startBed(look); stopBed(old);
    pump();
  }

  // ---------- the stings ----------
  function chord(dest, t, freqs, len, vol, open = 2400) {
    const lp = filt('lowpass', 180, 0.9, dest);
    lp.frequency.setValueAtTime(180, t); lp.frequency.exponentialRampToValueAtTime(open, t + len * 0.45); lp.frequency.exponentialRampToValueAtTime(300, t + len);
    for (const f of freqs) for (const d of [-0.12, 0.12]) { const { g } = osc('sawtooth', f * Math.pow(2, d / 12), lp, t, t + len + 0.1, 0); env(g, t, len * 0.35, len * 0.25, len * 0.4, vol); }
  }
  function impact(dest, t, vol) {
    thud(dest, t, 70, vol * 0.9, 1.4);
    const { g } = noise(filt('lowpass', 2600, 0.6, dest), t, t + 1.4, 0); env(g, t, 0.004, 0.05, 1.1, vol * 0.5);
  }
  function sweep(dest, t, len, f0, f1, vol) {
    const bp = filt('bandpass', f0, 1.2, dest); bp.frequency.setValueAtTime(f0, t); bp.frequency.exponentialRampToValueAtTime(f1, t + len);
    const { g } = noise(bp, t, t + len + 0.1, 0); env(g, t, len * 0.3, len * 0.4, len * 0.3, vol);
  }
  function sting(ph, dur) {
    if (!ready()) return;
    const t = ac.currentTime + 0.02, k = Math.max(0.2, dur / 6), g = ac.createGain(); g.gain.value = STING_VOL; g.connect(bus);
    if (BossAudio.duck) BossAudio.duck(0.25, Math.max(1, dur + 0.4));
    const fall = ph === 2;
    // D minor, then down a step for the fall and up to F for the rise
    chord(g, t, [73.4, 110, 146.8, 174.6], 1.3 * k, 0.05);
    impact(g, t + 1.25 * k, 0.5);
    if (fall) {
      sweep(g, t + 1.3 * k, 3.1 * k, 2200, 180, 0.22);
      thud(g, t + 4.45 * k, 48, 0.5, 1.6);
      const { g: sg } = noise(filt('highpass', 900, 0.5, g), t + 4.45 * k, t + 6 * k, 0); env(sg, t + 4.45 * k, 0.01, 0.1, 1.2, 0.18);   // the splash
      chord(g, t + 4.5 * k, [65.4, 98, 130.8, 155.6], 1.6 * k, 0.045, 1600);
    } else {
      sweep(g, t + 0.9 * k, 3.4 * k, 200, 4200, 0.2);
      const r = osc('sawtooth', 110, filt('lowpass', 1200, 0.7, g), t + 0.9 * k, t + 4.4 * k, 0); r.o.frequency.exponentialRampToValueAtTime(440, t + 4.3 * k); env(r.g, t + 0.9 * k, 3, 0.2, 0.2, 0.05);
      impact(g, t + 4.3 * k, 0.45);
      chord(g, t + 4.35 * k, [87.3, 130.8, 174.6, 220], 1.6 * k, 0.045, 2000);
    }
    setTimeout(() => { try { g.disconnect(); } catch (e) {} }, (dur + 3) * 1000);
  }

  // ---------- one-shots for the moves ----------
  function play(name) {
    if (!ready()) return;
    const t = ac.currentTime + 0.01, g = ac.createGain(); g.gain.value = FX_VOL; g.connect(bus);
    if (name === 'crack') { impact(g, t, 0.25); const { g: n } = noise(filt('highpass', 2500, 0.7, g), t, t + 0.3, 0); env(n, t, 0.002, 0.03, 0.2, 0.15); }
    else if (name === 'break') { impact(g, t, 0.45); for (let i = 0; i < 6; i++) thud(g, t + 0.08 + i * 0.07, 180 + Math.random() * 200, 0.08, 0.2); }
    else if (name === 'climb') { blip(g, t, 330, 0.12, 0.08, 'triangle', 2); blip(g, t + 0.12, 494, 0.16, 0.07, 'triangle', 1.5); }
    else if (name === 'height') { blip(g, t, 660, 0.4, 0.1, 'sawtooth', 0.5); impact(g, t + 0.05, 0.2); }
    else if (name === 'tear') { sweep(g, t, 0.8, 300, 1400, 0.22); impact(g, t, 0.3); }
    else if (name === 'throw') sweep(g, t, 0.5, 1800, 300, 0.2);
    else if (name === 'slab') { impact(g, t, 0.5); for (let i = 0; i < 4; i++) thud(g, t + 0.1 + i * 0.09, 150 + Math.random() * 150, 0.07, 0.25); }
    else if (name === 'splash') { const { g: n } = noise(filt('highpass', 700, 0.5, g), t, t + 1.2, 0); env(n, t, 0.01, 0.08, 0.9, 0.2); thud(g, t, 55, 0.25, 0.9); }
    else if (name === 'collapse') { impact(g, t, 0.45); sweep(g, t + 0.1, 1.6, 900, 120, 0.18); }
    setTimeout(() => { try { g.disconnect(); } catch (e) {} }, 4000);
  }

  function stop() { clearTimeout(timer); if (ac && bed) stopBed(bed, 0.3); bed = null; want = -1; }
  // the sound button: BossAudio.setOn suspends the context; the layer comes back with the next bed call
  document.addEventListener('wpm-sound', e => { if (!(e.detail && e.detail.on)) { clearTimeout(timer); if (ac && bed) stopBed(bed, 0.2); bed = null; } else if (want >= 0) setTimeout(() => setBed(want), 50); });
  return { bed: setBed, sting, play, stop, state: () => ({ look: bed ? bed.look : -1, want }) };
})();
