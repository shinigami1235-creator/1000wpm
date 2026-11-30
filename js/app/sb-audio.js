// Superboss sound, mixed for a stream. Music beds come from audio/*.mp3 (one per phase for each
// boss, wb-enrage when the timer runs out, wb-win at the end). Every sound effect and stinger is
// made in code with Web Audio, with small pitch variants on the ones that repeat.
//
// Buses:  music bed -> duck -> music (slider) -\
//         sound effects -> sfx (slider) -> comp --> master -> limiter -> out (0.7) -> speakers
//         stingers and alerts -> stinger -----------/
// The duck lowers the music under stingers, alerts and big spells, and under the streamer's
// voice when he turns on "Duck music under my mic" (the mic is measured, never played).
//   SuperAudio.bed(bossId, phase)   SuperAudio.enrage()   SuperAudio.victory()   SuperAudio.defeat()
//   SuperAudio.finisher(bossId, secs)  the last key (29 Nov 2026): the battle bed cuts and a finisher cue made in code plays
//                                   (drums that speed up under a rising drone, secs long, 9 by default, its last hit on the
//                                   kill: sb-scene.js works secs out from the script); victory() ends it with the sting
//   SuperAudio.play(name, arg)      SuperAudio.duck(level, secs)   SuperAudio.mic(stream | null)
//   SuperAudio.setVol({ music, sfx }) and .vol()     SuperAudio.setOn(on)   SuperAudio.stop()
//   SuperAudio.combat()  -> { ac, bus } for Combat.Audio
//   SuperAudio.render(name, arg, secs), SuperAudio.renderMix(track, secs) -> peak checks for tests
window.SuperAudio = (() => {
  const LOOPS = { stage1: [0, 61.935], stage2: [0, 60], stage3: [0, 58.182], stage4: [0, 56.471], stage5: [0, 54.857], boss: [0, 51.892] };
  const WB = [0.5, 32 * 4 * 60 / 140];
  // each boss's own theme, one loop per phase (tools/music/superboss.py), and the World Boss enrage: loop plus its first second again
  [['hydra', 32, 140], ['compiler', 32, 132], ['leviathan', 48, 174]].forEach(([b, bars, bpm]) => [1, 2, 3].forEach(p => { LOOPS[`sb-${b}-${p}`] = [0.5, bars * 240 / bpm]; }));
  LOOPS['wb-enrage'] = [0.5, 32 * 240 / 150];
  const loopOf = n => LOOPS[n] || WB;
  const MUSIC_BASE = 0.34, STING = 0.8, OUT = 0.7;
  const LEVEL = {
    hit: 4, crit: 1.6, sever: 0.8, regrow: 1.2, windup: 0.9, bite: 1.5, mend: 1.4, block: 1.4, hurt: 1.5, shielded: 1.6,
    compile: 1.2, fix: 2.4, order: 6, weakOpen: 2.6, weak: 1.3, decoy: 3.2, packet: 6, packetHit: 4.5, typo: 9, neck: 0.9,
    count: 9, support: 1.8, chaos: 2.2, hype: 0.8, phase: 0.75, enrage: 1.1, finish: 0.7, win: 0.8, lose: 0.75,
    snap: 2.2, roar: 1.0, slam: 1.0, splash: 1.1, boom: 0.9, assemble: 1.6, launch: 1.4, thunder: 0.9, dive: 1.2, plates: 1.6, spit: 1.6, pop: 1.6,
    pickup: 1.4, whoosh: 1.2, powerup: 1.0, ally: 2.2,
    stagger: 0.8, finCue: 5, finCharge: 1.0, finBlast: 0.8, finTackle: 1.0, finImpact: 0.8, bladeOn: 1.2, slashCut: 1.1, neckSlide: 1.0, cheer: 1.3, lunge: 1.0,
    windupSlam: 1.0, windupLaser: 1.2, windupBreach: 1.2, counter: 1.4, key: 8,
    boot: 1.2, stackPush: 3.4, stackThrow: 1.5, stackCrash: 2.8, servo: 2.4, relay: 2.6, zap: 1.3, panic: 1.4, shatter: 1.4, collapse: 1.0,
    levCharge: 0.9, levStrike: 1.2, levCrunch: 1.3, levClang: 1.2, levBurst: 1.0, levSweep: 1.1, levRoar: 0.9, levDie: 0.9, levSurface: 1.0,
    levRush: 0.9, levCoil: 0.9, levSpike: 1.0, levUnzip: 1.0, levShock: 0.9,
    levBurrow: 1.0, levRumble: 1.1, levBurrowOut: 1.0, levFinale: 2.2, levSwipe: 1.1, levStab: 1.0, levFlick: 1.2, levBlast: 0.9, snapAir: 1.2,
  };
  const STINGERS = new Set(['support', 'chaos', 'hype', 'phase', 'enrage', 'finish', 'win', 'lose', 'count', 'stagger']);
  let ac = null, master, limiter, outG, musicBus, duckG, sfxBus, stingBus;
  let on = true, want = null, cur = null, token = 0, live = null;
  let vol = { music: 0.8, sfx: 0.9 };
  try { vol = { ...vol, ...JSON.parse(localStorage.getItem('wpm-sb-mix') || '{}') }; } catch (e) {}
  const buffers = {}, loading = {};
  const url = n => (window.BREACH_BASE || '') + `audio/${n}.mp3`;

  function chain(c, dest) {
    const m = c.createGain(); m.gain.value = 1;
    const lim = c.createDynamicsCompressor();
    lim.threshold.value = -9; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.15;
    const o = c.createGain(); o.gain.value = OUT;
    m.connect(lim).connect(o).connect(dest);
    const sfx = c.createGain(); sfx.gain.value = vol.sfx;
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -18; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.15;
    sfx.connect(comp).connect(m);
    const st = c.createGain(); st.gain.value = vol.sfx * STING; st.connect(m);
    const duck = c.createGain(); duck.gain.value = 1;
    const mus = c.createGain(); mus.gain.value = MUSIC_BASE * vol.music;
    duck.connect(mus).connect(m);
    return { m, lim, o, sfx, st, duck, mus };
  }
  function ctx() {
    if (!ac) {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      const g = chain(ac, ac.destination);
      master = g.m; limiter = g.lim; outG = g.o; sfxBus = g.sfx; stingBus = g.st; duckG = g.duck; musicBus = g.mus;
    }
    if (ac.state === 'suspended' && on) ac.resume().catch(() => {});
    return ac;
  }
  function unlock() { if (!on) return; try { ctx(); if (want && !cur) start(want); } catch (e) {} }

  // ---------- music ----------
  function load(name, c = null) {
    if (!c && buffers[name]) return Promise.resolve(buffers[name]);
    const key = c ? name + ':off' : name;
    loading[key] ||= fetch(url(name)).then(r => { if (!r.ok) throw new Error(name); return r.arrayBuffer(); })
      .then(b => (c || ctx()).decodeAudioData(b)).then(buf => { if (!c) buffers[name] = buf; return buf; })
      .catch(e => { delete loading[key]; throw e; });
    return loading[key];
  }
  function track(name) {
    want = name;
    if (!on) return;
    start(name);
  }
  function bed(bossId, phase) { const b = SuperData.boss(bossId); track(b.music[Math.max(0, Math.min(2, phase - 1))]); }
  async function start(name) {
    if (cur && cur.name === name) return;
    const my = ++token;
    try {
      ctx();
      const buf = await load(name);
      if (my !== token || !on || want !== name) return;
      const [a, len] = loopOf(name);
      const t = ac.currentTime + 0.05;
      const src = ac.createBufferSource();
      src.buffer = buf; src.loop = true; src.loopStart = a; src.loopEnd = Math.min(buf.duration, a + len);
      const g = ac.createGain();
      // a phase change is an equal-power crossfade (the two loops sum to a steady level, with no dip
      // between them); the first loop fades in
      if (cur) g.gain.setValueCurveAtTime(XF_IN, t, 1.2);
      else { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(1, t + 1.2); }
      src.connect(g).connect(duckG);
      src.start(t, a);
      if (cur) fade(cur, 1.2, t);
      cur = { src, g, name };
    } catch (e) {}
  }
  // quarter-sine curves for the equal-power crossfade
  const XF_IN = new Float32Array(64).map((_, i) => Math.sin(i / 63 * Math.PI / 2));
  function fade(x, s, at) {
    const now = ac.currentTime, t = Math.max(now + 0.005, at || 0), g = x.g.gain, v = Math.max(0.0001, g.value);
    try {
      // hold wherever it is now (it may be mid fade-in), then fall away on the quarter-cosine
      if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(now); else { g.cancelScheduledValues(now); g.setValueAtTime(v, now); }
      g.setValueCurveAtTime(XF_IN.map((_, i) => v * Math.cos(i / 63 * Math.PI / 2)), t, s);
    } catch (e) { try { g.cancelScheduledValues(now); g.setValueAtTime(v, now); g.linearRampToValueAtTime(0, t + s); } catch (e2) {} }
    try { x.src.stop(t + s + 0.05); } catch (e) {}
  }
  function stopMusic(s = 0.5) { token++; if (cur && ac) fade(cur, s); cur = null; }
  function enrage() { track('wb-enrage'); }
  async function victory() {
    want = null; stopMusic(0.6); endCue(0.8); play('win');
    if (!on) return;
    try { const buf = await load('wb-win'); if (!on) return; const src = ac.createBufferSource(); src.buffer = buf; const g = ac.createGain(); g.gain.value = 1; src.connect(g).connect(duckG); src.start(ac.currentTime + 0.7); } catch (e) {}
  }
  function defeat() { want = null; stopMusic(1.2); play('lose'); }
  // the finisher: the bed cuts hard and the cue (a voice below, on the music bus so the music slider sets it) takes over
  let cueG = null;
  // marks (optional): the finisher's beats in real seconds from now, for a cue that follows them (the Leviathan's)
  function finisher(bossId, secs, marks) {
    want = null; stopMusic(0.2);
    if (!on) return;
    try {
      ctx(); live ||= kit(ac);
      if (cueG) { try { cueG.gain.setTargetAtTime(0, ac.currentTime, 0.05); } catch (e) {} }
      cueG = ac.createGain(); cueG.connect(musicBus);
      const cue = bossId === 'leviathan' ? 'levFinale' : 'finCue';
      live.set(cueG, cue);
      live.voices[cue](ac.currentTime + 0.02, secs, marks);
    } catch (e) {}
  }
  function endCue(s = 0.6) { if (cueG && ac) { try { cueG.gain.setTargetAtTime(0.0001, ac.currentTime, s / 3); } catch (e) {} cueG = null; } }

  // ---------- ducking ----------
  let evDuck = 1, evUntil = 0, voiceDuck = 1, micTimer = 0, micNode = null;
  function applyDuck() {
    if (!ac) return;
    const k = Math.min(evDuck, voiceDuck);
    const t = ac.currentTime;
    duckG.gain.cancelScheduledValues(t);
    duckG.gain.setValueAtTime(duckG.gain.value, t);
    duckG.gain.linearRampToValueAtTime(k, t + (k < duckG.gain.value ? 0.06 : 0.35));
  }
  function duck(level, secs) {
    if (!ac) return;
    evDuck = Math.min(level, performance.now() < evUntil ? evDuck : 1);
    evUntil = Math.max(evUntil, performance.now() + secs * 1000);
    applyDuck();
    setTimeout(() => { if (performance.now() >= evUntil - 5) { evDuck = 1; applyDuck(); } }, secs * 1000);
  }
  // the streamer's mic: measured to lower the music while he talks; it is never sent to the speakers
  function mic(stream) {
    clearInterval(micTimer); micTimer = 0;
    if (micNode) { try { micNode.disconnect(); } catch (e) {} micNode = null; }
    voiceDuck = 1; applyDuck();
    if (!stream || !stream.getAudioTracks().length) return false;
    ctx();
    micNode = ac.createMediaStreamSource(stream);
    const an = ac.createAnalyser(); an.fftSize = 1024;
    micNode.connect(an);
    const buf = new Float32Array(an.fftSize);
    let hold = 0;
    micTimer = setInterval(() => {
      an.getFloatTimeDomainData(buf);
      let s = 0; for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
      const db = 10 * Math.log10(s / buf.length + 1e-12);
      const talking = db > -42;
      if (talking) hold = 6;          // keep the duck for 300 ms after the last loud frame
      const k = talking || hold-- > 0 ? 0.5 : 1;
      if (k !== voiceDuck) { voiceDuck = k; applyDuck(); }
    }, 50);
    return true;
  }

  // ---------- sound effects ----------
  // Each voice takes a context, an output node and a start time, so the same code plays live and
  // renders offline for the peak check.
  function kit(c) {
    let out = null;
    const nbuf = {};
    const vary = () => 1 + (Math.random() - 0.5) * 0.08;
    function noise(len) {
      const k = Math.ceil(len * 20) / 20;
      if (!nbuf[k]) {
        const b = c.createBuffer(1, Math.ceil(c.sampleRate * k), c.sampleRate), d = b.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        nbuf[k] = b;
      }
      const s = c.createBufferSource(); s.buffer = nbuf[k]; return s;
    }
    function env(g, t, a, peak, dec) {
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
      g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec);
    }
    function tone(t, type, f0, f1, len, v, a = 0.004) {
      const o = c.createOscillator(); o.type = type;
      o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + a + len);
      const g = c.createGain(); env(g, t, a, v, len);
      o.connect(g).connect(out); o.start(t); o.stop(t + a + len + 0.05);
    }
    function hiss(t, len, f, q, v, type = 'bandpass', a = 0.003, f1) {
      const n = noise(len + a + 0.05);
      const fl = c.createBiquadFilter(); fl.type = type; fl.Q.value = q;
      fl.frequency.setValueAtTime(f, t);
      if (f1) fl.frequency.exponentialRampToValueAtTime(f1, t + a + len);
      const g = c.createGain(); env(g, t, a, v, len);
      n.connect(fl).connect(g).connect(out); n.start(t); n.stop(t + a + len + 0.05);
    }
    const chord = (t, notes, type, len, v, gap = 0) => notes.forEach((f, i) => tone(t + i * gap, type, f, f, len, v));
    const S = n => Math.pow(2, n / 12);
    const voices = {
      // a word that hit; pitch climbs with the combo tier
      hit(t, tier = 0) { const k = vary() * S(Math.min(4, tier) * 2); tone(t, 'square', 640 * k, 300 * k, 0.06, 0.12); tone(t, 'sine', 170, 70, 0.09, 0.3); hiss(t, 0.05, 3600 * k, 1.4, 0.18); },
      crit(t) { tone(t, 'sawtooth', 990 * vary(), 240, 0.16, 0.16); tone(t, 'sine', 120, 42, 0.26, 0.5); hiss(t, 0.2, 2600, 0.7, 0.3, 'bandpass', 0.002, 700); tone(t + 0.03, 'triangle', 1980, 1900, 0.3, 0.1); },
      sever(t) { hiss(t, 0.35, 5000, 0.8, 0.5, 'highpass', 0.002, 1200); tone(t, 'sawtooth', 300, 60, 0.4, 0.3); tone(t, 'sine', 90, 30, 0.6, 0.6); [1800, 1300, 900].forEach((f, i) => tone(t + 0.05 + i * 0.05, 'square', f, f * 0.6, 0.08, 0.08)); },
      regrow(t) { tone(t, 'sawtooth', 80, 240, 0.7, 0.18, 0.2); hiss(t, 0.7, 400, 2, 0.2, 'bandpass', 0.25, 2400); [0, 0.12, 0.24].forEach(w => tone(t + 0.3 + w, 'square', 300 + w * 900, 320 + w * 900, 0.05, 0.06)); },
      windup(t, ms = 1500) { const len = Math.min(2.5, ms / 1000); tone(t, 'sawtooth', 90, 220, len, 0.12, len * 0.7); tone(t, 'sawtooth', 93, 226, len, 0.1, len * 0.7); hiss(t, len, 300, 0.7, 0.12, 'lowpass', len * 0.7, 2400); tone(t, 'square', 1100, 1100, 0.06, 0.1); tone(t + 0.12, 'square', 1100, 1100, 0.06, 0.1); },
      bite(t) { hiss(t, 0.12, 1800, 1, 0.45, 'bandpass', 0.001, 500); tone(t, 'square', 420, 90, 0.12, 0.2); tone(t + 0.07, 'square', 380, 80, 0.1, 0.18); },
      mend(t) { chord(t, [523, 659, 784, 1046], 'triangle', 0.35, 0.09, 0.07); hiss(t, 0.6, 3000, 2, 0.08, 'bandpass', 0.2, 6000); },
      block(t) { tone(t, 'triangle', 700 * vary(), 1400, 0.1, 0.3); tone(t + 0.07, 'triangle', 1400, 2100, 0.2, 0.22); hiss(t, 0.14, 5000, 1.2, 0.25); },
      hurt(t) { tone(t, 'sawtooth', 180, 45, 0.45, 0.4); hiss(t, 0.4, 420, 0.6, 0.55, 'lowpass'); tone(t + 0.04, 'square', 240, 200, 0.2, 0.08); },
      shielded(t) { tone(t, 'sine', 1800, 1800, 0.4, 0.2); tone(t, 'triangle', 2700, 2600, 0.3, 0.12); hiss(t, 0.1, 6000, 2, 0.2, 'highpass'); tone(t, 'sine', 110, 70, 0.2, 0.3); },
      compile(t) { [0, 0.09, 0.18].forEach(w => tone(t + w, 'square', 160, 150, 0.07, 0.18)); hiss(t, 0.3, 900, 1, 0.25, 'lowpass'); tone(t, 'sine', 70, 40, 0.4, 0.4); },
      fix(t, order = 1) { const k = vary(); tone(t, 'square', 880 * k, 880 * k, 0.05, 0.12); tone(t + 0.05, 'square', (order ? 1320 : 990) * k, (order ? 1320 : 990) * k, 0.1, 0.12); hiss(t, 0.06, 4000, 1.5, 0.12); },
      order(t) { tone(t, 'square', 466, 440, 0.12, 0.14); tone(t, 'square', 494, 470, 0.12, 0.12); },
      weakOpen(t) { tone(t, 'sine', 2200, 2200, 0.08, 0.14); tone(t + 0.06, 'sine', 2940, 2940, 0.12, 0.1); },
      weak(t) { tone(t, 'triangle', 1320, 1320, 0.3, 0.2); tone(t, 'triangle', 1980, 1980, 0.4, 0.14, 0.01); tone(t, 'sine', 110, 45, 0.3, 0.55); hiss(t, 0.12, 6000, 1.5, 0.25); },
      decoy(t) { tone(t, 'sawtooth', 220, 210, 0.3, 0.2); tone(t, 'sawtooth', 233, 222, 0.3, 0.18); hiss(t, 0.2, 600, 1, 0.2, 'lowpass'); },
      packet(t) { tone(t, 'square', 600 * vary(), 2600, 0.12, 0.13); hiss(t, 0.15, 3000, 1, 0.2, 'bandpass', 0.002, 7000); },
      packetHit(t) { tone(t, 'sawtooth', 260, 80, 0.2, 0.22); hiss(t, 0.15, 900, 0.8, 0.25, 'lowpass'); },
      typo(t) { tone(t, 'square', 150, 140, 0.06, 0.08); },
      neck(t) { tone(t, 'sine', 60, 40, 0.8, 0.6); hiss(t, 0.8, 300, 0.7, 0.3, 'lowpass', 0.01, 120); chord(t + 0.05, [196, 247, 294], 'sawtooth', 0.6, 0.05); },
      // the bosses' own moves (sb-hydra.js, sb-compiler.js, sb-leviathan.js)
      snap(t) { hiss(t, 0.06, 2600, 1.2, 0.5, 'bandpass', 0.001); tone(t, 'sine', 160, 50, 0.18, 0.6); tone(t + 0.01, 'square', 900, 300, 0.04, 0.12); },
      roar(t) { const o = c.createOscillator(), lfo = c.createOscillator(), lg = c.createGain(), g = c.createGain(), f = c.createBiquadFilter();
        o.type = 'sawtooth'; o.frequency.setValueAtTime(95, t); o.frequency.exponentialRampToValueAtTime(48, t + 1.6);
        lfo.frequency.value = 23; lg.gain.value = 0.5; lfo.connect(lg).connect(g.gain);
        f.type = 'lowpass'; f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(260, t + 1.6);
        env(g, t, 0.15, 0.32, 1.5); o.connect(f).connect(g).connect(out); o.start(t); lfo.start(t); o.stop(t + 1.8); lfo.stop(t + 1.8);
        hiss(t, 1.5, 700, 0.8, 0.3, 'bandpass', 0.2, 180); tone(t, 'sine', 55, 35, 1.4, 0.4, 0.1); },
      slam(t) { tone(t, 'sine', 70, 24, 0.9, 0.9); hiss(t, 1.4, 1800, 0.5, 0.6, 'lowpass', 0.005, 200); hiss(t + 0.05, 0.6, 3500, 0.8, 0.25, 'bandpass', 0.01, 900); tone(t, 'square', 110, 40, 0.25, 0.15); },
      splash(t) { hiss(t, 0.7, 2400, 0.7, 0.45, 'bandpass', 0.005, 700); tone(t, 'sine', 120, 45, 0.3, 0.35); for (let i = 0; i < 5; i++) tone(t + 0.1 + i * 0.07 + Math.random() * 0.04, 'sine', 600 + Math.random() * 900, 300, 0.05, 0.05); },
      boom(t) { tone(t, 'sine', 60, 22, 2.0, 1.0); hiss(t, 2.0, 1200, 0.5, 0.7, 'lowpass', 0.004, 60); hiss(t, 0.3, 5000, 0.6, 0.3, 'highpass'); for (let i = 0; i < 8; i++) hiss(t + 0.2 + Math.random() * 1.2, 0.05, 3000 + Math.random() * 3000, 2, 0.12); },
      assemble(t) { for (let i = 0; i < 8; i++) tone(t + i * 0.055, 'square', 300 * Math.pow(1.12, i), 320 * Math.pow(1.12, i), 0.04, 0.06); hiss(t, 0.5, 1500, 2, 0.1, 'bandpass', 0.3, 6000); },
      launch(t) { for (const w of [0, 0.18]) { hiss(t + w, 0.4, 800, 1, 0.3, 'bandpass', 0.05, 5000); tone(t + w, 'sawtooth', 200, 900, 0.3, 0.08, 0.02); } },
      thunder(t) { hiss(t, 0.15, 4000, 0.4, 0.35, 'highpass', 0.002); hiss(t + 0.05, 2.4, 500, 0.4, 0.55, 'lowpass', 0.3, 70); tone(t + 0.1, 'sine', 45, 28, 2, 0.4, 0.3); },
      dive(t) { hiss(t, 0.8, 3000, 0.8, 0.35, 'bandpass', 0.05, 300); for (let i = 0; i < 6; i++) tone(t + 0.3 + i * 0.09, 'sine', 400 + Math.random() * 500, 900, 0.06, 0.05); },
      plates(t) { tone(t, 'square', 220, 200, 0.08, 0.12); tone(t + 0.06, 'square', 180, 160, 0.08, 0.12); tone(t, 'triangle', 2600, 2500, 0.5, 0.06); hiss(t, 0.1, 5000, 2, 0.15, 'bandpass'); },
      spit(t) { tone(t, 'sine', 320, 70, 0.2, 0.4); hiss(t, 0.15, 1500, 1, 0.3, 'bandpass', 0.002, 400); tone(t + 0.02, 'square', 900, 2400, 0.12, 0.06); },
      pop(t) { hiss(t, 0.18, 1600, 0.8, 0.35, 'lowpass'); tone(t, 'sine', 140, 50, 0.22, 0.4); tone(t, 'square', 1200 * vary(), 400, 0.05, 0.08); },
      windupSlam(t, ms = 2500) { const len = Math.min(3, ms / 1000) * 0.5; tone(t, 'sawtooth', 38, 85, len, 0.2, len * 0.9); hiss(t, len, 200, 0.7, 0.3, 'lowpass', len * 0.9, 1200); tone(t, 'square', 880, 880, 0.08, 0.08); tone(t + 0.14, 'square', 880, 880, 0.08, 0.08); },
      windupLaser(t, ms = 2000) { const len = Math.min(2.6, ms / 1000); const o = c.createOscillator(), g = c.createGain(), lfo = c.createOscillator(), lg = c.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(300, t); o.frequency.exponentialRampToValueAtTime(1900, t + len); lfo.frequency.setValueAtTime(6, t); lfo.frequency.linearRampToValueAtTime(30, t + len); lg.gain.value = 0.4; lfo.connect(lg).connect(g.gain); env(g, t, len * 0.8, 0.12, len * 0.25); o.connect(g).connect(out); o.start(t); lfo.start(t); o.stop(t + len * 1.1); lfo.stop(t + len * 1.1); tone(t, 'square', 1100, 1100, 0.06, 0.08); },
      windupBreach(t, ms = 2400) { const len = Math.min(3, ms / 1000); hiss(t, len, 300, 0.6, 0.25, 'lowpass', len * 0.8, 900); for (let i = 0; i < 16; i++) { const w = len * 0.3 + Math.random() * len * 0.7; tone(t + w, 'sine', 200 + Math.random() * 400, 600 + Math.random() * 500, 0.05, 0.06); } },
      counter(t) { tone(t, 'triangle', 600, 1800, 0.12, 0.25); tone(t + 0.08, 'sine', 90, 40, 0.4, 0.5); hiss(t, 0.3, 4000, 0.8, 0.25, 'bandpass', 0.002, 1200); },
      // the Compiler's moves (sb-compiler.js): power on, a block pushed onto a column, the throw and its crash,
      // arm servos, the pointer screens locking on, the laser, a kernel panic, shattering parts and the collapse
      boot(t) { tone(t, 'sine', 50, 140, 1.0, 0.35, 0.3); hiss(t, 1.2, 300, 0.6, 0.18, 'bandpass', 0.6, 2400); chord(t + 1.05, [523, 784, 1046], 'triangle', 0.5, 0.07, 0.05); tone(t + 0.35, 'square', 1200, 1200, 0.04, 0.05); },
      stackPush(t, i = 0) { const f = 330 * Math.pow(1.06, i); tone(t, 'square', f, f * 1.02, 0.05, 0.06); tone(t, 'sine', 90, 60, 0.08, 0.18); },
      stackThrow(t) { hiss(t, 0.35, 700, 0.9, 0.35, 'bandpass', 0.02, 3800); tone(t, 'sawtooth', 160, 420, 0.18, 0.1, 0.02); tone(t, 'sine', 80, 40, 0.3, 0.35); },
      stackCrash(t, hit = 1) { hiss(t, 0.25, hit ? 900 : 3200, 0.7, 0.4, hit ? 'lowpass' : 'bandpass'); tone(t, 'square', hit ? 180 : 900, hit ? 70 : 600, 0.08, 0.12); for (let i = 0; i < 3; i++) tone(t + 0.03 + i * 0.04, 'triangle', 1400 + Math.random() * 1600, 900, 0.04, 0.05); },
      servo(t, len = 0.4) { tone(t, 'sawtooth', 140, 260, len, 0.05, len * 0.4); tone(t, 'sawtooth', 143, 265, len, 0.04, len * 0.4); hiss(t, len, 900, 2, 0.05, 'bandpass', len * 0.3); },
      relay(t) { tone(t, 'sine', 1760, 1760, 0.12, 0.12); tone(t + 0.04, 'sine', 2640, 2640, 0.16, 0.08); tone(t, 'square', 3520, 3400, 0.03, 0.04); },
      zap(t) { tone(t, 'sawtooth', 2600, 180, 0.35, 0.2); hiss(t, 0.4, 6000, 0.6, 0.3, 'highpass', 0.002); tone(t, 'sine', 110, 40, 0.35, 0.5); tone(t + 0.02, 'square', 880, 220, 0.2, 0.08); },
      panic(t) { for (let i = 0; i < 9; i++) tone(t + i * 0.07, 'square', 900 - i * 80 + Math.random() * 120, 300, 0.05, 0.07); hiss(t, 0.7, 2000, 3, 0.18, 'bandpass', 0.01, 300); tone(t + 0.6, 'sine', 160, 50, 0.4, 0.3); },
      shatter(t) { hiss(t, 0.3, 7000, 0.5, 0.35, 'highpass', 0.001); for (let i = 0; i < 6; i++) tone(t + Math.random() * 0.15, 'sine', 2500 + Math.random() * 3500, 2000, 0.06, 0.05); tone(t, 'sine', 140, 60, 0.15, 0.25); },
      collapse(t) { const o = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(32, t + 2.2); f.type = 'lowpass'; f.frequency.value = 500; env(g, t, 0.3, 0.22, 2); o.connect(f).connect(g).connect(out); o.start(t); o.stop(t + 2.4); hiss(t + 0.2, 2.2, 600, 0.5, 0.4, 'lowpass', 0.3, 80); for (let i = 0; i < 5; i++) tone(t + 0.3 + i * 0.35 + Math.random() * 0.1, 'triangle', 500 + Math.random() * 400, 200, 0.12, 0.1); },
      // the Leviathan (sb-leviathan.js): a throat growl winding up the lunge, the strike, the bite, the
      // barrier ringing, the breach erupting, the tail sweep, its roar, its death and breaking the surface
      levCharge(t, ms = 1800) { const len = Math.min(2.6, ms / 1000); const o = c.createOscillator(), o2 = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(), lfo = c.createOscillator(), lg = c.createGain();
        o.type = o2.type = 'sawtooth'; o.frequency.setValueAtTime(52, t); o.frequency.exponentialRampToValueAtTime(96, t + len); o2.frequency.setValueAtTime(53.5, t); o2.frequency.exponentialRampToValueAtTime(99, t + len);
        f.type = 'lowpass'; f.Q.value = 4; f.frequency.setValueAtTime(260, t); f.frequency.exponentialRampToValueAtTime(1100, t + len);
        lfo.frequency.setValueAtTime(7, t); lfo.frequency.linearRampToValueAtTime(15, t + len); lg.gain.value = 0.4; lfo.connect(lg).connect(g.gain);
        env(g, t, len * 0.85, 0.22, len * 0.2); o.connect(f); o2.connect(f); f.connect(g).connect(out); [o, o2, lfo].forEach(x => { x.start(t); x.stop(t + len * 1.1); });
        tone(t, 'sine', 220, 520, len, 0.05, len * 0.9); },
      levStrike(t) { hiss(t, 0.2, 500, 0.9, 0.45, 'bandpass', 0.06, 3200); tone(t + 0.12, 'sine', 110, 40, 0.25, 0.5); tone(t + 0.13, 'square', 700, 200, 0.05, 0.1); },
      levCrunch(t) { for (let i = 0; i < 4; i++) hiss(t + i * 0.035, 0.05, 2500 + i * 700, 1.5, 0.35, 'bandpass', 0.001); tone(t, 'square', 210, 55, 0.18, 0.22); tone(t, 'sine', 95, 35, 0.35, 0.6); hiss(t, 0.4, 700, 0.6, 0.3, 'lowpass', 0.002, 200); },
      levClang(t) { const k = vary(); tone(t, 'triangle', 330 * k, 320 * k, 0.55, 0.16); tone(t, 'triangle', 497 * k, 480 * k, 0.45, 0.1); tone(t, 'sine', 1240 * k, 1200 * k, 0.3, 0.06); hiss(t, 0.15, 4200, 0.8, 0.3, 'bandpass', 0.001, 1500); tone(t, 'sine', 85, 38, 0.35, 0.55); },
      levBurst(t) { tone(t, 'sine', 62, 24, 1.2, 0.85); hiss(t, 1.6, 1600, 0.5, 0.6, 'lowpass', 0.01, 150); hiss(t + 0.02, 0.9, 2600, 0.7, 0.35, 'bandpass', 0.02, 700); for (let i = 0; i < 10; i++) tone(t + 0.3 + Math.random() * 1.1, 'sine', 380 + Math.random() * 700, 900 + Math.random() * 400, 0.05, 0.045); },
      levSweep(t) { hiss(t, 0.55, 300, 0.8, 0.45, 'bandpass', 0.18, 2600); hiss(t + 0.25, 0.4, 2600, 0.8, 0.25, 'bandpass', 0.01, 400); tone(t + 0.18, 'sine', 140, 45, 0.35, 0.4); },
      levRoar(t) { const f = c.createBiquadFilter(), g = c.createGain(); f.type = 'bandpass'; f.Q.value = 3; f.frequency.setValueAtTime(380, t); f.frequency.exponentialRampToValueAtTime(950, t + 0.7); f.frequency.exponentialRampToValueAtTime(300, t + 2.1);
        env(g, t, 0.25, 0.4, 1.9); f.connect(g).connect(out);
        for (const [a2, b2] of [[74, 50], [75.5, 51], [111, 76]]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(a2, t); o.frequency.exponentialRampToValueAtTime(b2, t + 2.1); o.connect(f); o.start(t); o.stop(t + 2.3); }
        tone(t, 'sine', 48, 30, 2.0, 0.45, 0.2); hiss(t, 1.8, 900, 0.6, 0.22, 'lowpass', 0.3, 200); },
      levDie(t) { const f = c.createBiquadFilter(), g = c.createGain(); f.type = 'lowpass'; f.frequency.setValueAtTime(1100, t); f.frequency.exponentialRampToValueAtTime(160, t + 2.6); env(g, t, 0.2, 0.35, 2.6); f.connect(g).connect(out);
        for (const [a2, b2] of [[96, 28], [98, 29]]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(a2, t); o.frequency.exponentialRampToValueAtTime(b2, t + 2.8); o.connect(f); o.start(t); o.stop(t + 3); }
        for (let i = 0; i < 14; i++) tone(t + 1.4 + Math.random() * 2, 'sine', 200 + Math.random() * 500, 500 + Math.random() * 500, 0.06, 0.04); },
      // the rework (29 Nov 2026): a surge through the water, the coil grinding round the bot, the finisher's spike going
      // into the core, the body unzipping into packets, the ring of light across the sea
      levRush(t) { hiss(t, 1.1, 300, 0.7, 0.32, 'bandpass', 0.25, 1800); hiss(t + 0.15, 0.8, 2400, 0.6, 0.12, 'highpass', 0.2); tone(t, 'sine', 70, 55, 0.9, 0.18, 0.2); },
      levCoil(t, ms = 2000) { const len = Math.min(3.2, ms / 1000); hiss(t, len, 180, 1.2, 0.3, 'bandpass', len * 0.6, 900);
        for (let i = 0; i < Math.floor(len * 6); i++) { const w = t + i / 6 + Math.random() * 0.05; hiss(w, 0.07, 1400 + Math.random() * 900, 2.5, 0.08 + 0.12 * i / (len * 6), 'bandpass', 0.005); }
        tone(t, 'sawtooth', 46, 70, len, 0.12, len * 0.8); },
      levSpike(t) { tone(t, 'square', 1900, 600, 0.06, 0.12); hiss(t, 0.08, 6000, 1, 0.3, 'highpass', 0.001); tone(t + 0.02, 'sine', 140, 30, 1.3, 0.85); hiss(t + 0.02, 1.4, 1200, 0.5, 0.45, 'lowpass', 0.01, 90);
        chord(t + 0.05, [880, 1318, 1760], 'triangle', 0.9, 0.06, 0.02); },
      levUnzip(t) { for (let i = 0; i < 26; i++) { const w = t + i * 0.055 + Math.random() * 0.03; tone(w, 'square', 900 + Math.random() * 1400, 300, 0.04, 0.05); hiss(w, 0.05, 3000 + Math.random() * 3000, 2, 0.08, 'bandpass', 0.002); } tone(t, 'sine', 90, 40, 1.4, 0.35, 0.05); },
      levShock(t) { hiss(t, 1.8, 600, 0.6, 0.4, 'bandpass', 0.05, 4000); tone(t, 'sine', 60, 26, 1.6, 0.7); chord(t + 0.1, [392, 587, 784], 'sine', 1.6, 0.05, 0.04); },
      // the burrow strike (1 Dec 2026): going in through the floor, the rumble under it while the tell flashes, bursting out
      levBurrow(t) { tone(t, 'sine', 70, 28, 0.9, 0.85); hiss(t, 0.5, 1800, 0.6, 0.55, 'bandpass', 0.002, 300); hiss(t, 1.1, 500, 0.6, 0.35, 'lowpass', 0.01, 90);
        for (let i = 0; i < 12; i++) { const w = t + 0.05 + Math.random() * 0.8; hiss(w, 0.04, 1500 + Math.random() * 2500, 3, 0.12, 'bandpass', 0.001); } tone(t, 'square', 160, 60, 0.15, 0.12); },
      levRumble(t, ms = 1800) { const len = Math.max(0.6, Math.min(3.5, ms / 1000));
        const n = noise(len + 0.2), f = c.createBiquadFilter(), g = c.createGain(); f.type = 'lowpass'; f.Q.value = 4; f.frequency.setValueAtTime(70, t); f.frequency.exponentialRampToValueAtTime(260, t + len);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.75, t + len * 0.85); g.gain.exponentialRampToValueAtTime(0.0001, t + len + 0.15); n.connect(f).connect(g).connect(out); n.start(t); n.stop(t + len + 0.2);
        tone(t, 'sawtooth', 38, 52, len, 0.1, len * 0.8);
        // the tell's pulse: a low knock, faster as the burst comes
        let w = 0.1, gap = 0.34; while (w < len - 0.1) { tone(t + w, 'sine', 120, 50, 0.12, 0.3 + 0.3 * w / len); w += gap; gap = Math.max(0.09, gap * 0.82); } },
      levBurrowOut(t) { tone(t, 'sine', 58, 22, 1.3, 0.95); hiss(t, 0.8, 2400, 0.5, 0.65, 'lowpass', 0.002, 120); hiss(t, 0.18, 6500, 0.7, 0.35, 'highpass');
        for (let i = 0; i < 18; i++) { const w = t + 0.05 + Math.random() * 1.1; hiss(w, 0.05, 1200 + Math.random() * 3000, 3, 0.11, 'bandpass', 0.001); }
        tone(t + 0.04, 'sawtooth', 240, 90, 0.5, 0.12, 0.02); tone(t + 0.05, 'sawtooth', 247, 86, 0.5, 0.1, 0.02); },
      levSurface(t) { hiss(t, 0.7, 250, 0.7, 0.3, 'lowpass', 0.25, 1400); tone(t, 'sine', 90, 60, 0.6, 0.15, 0.2); },
      key(t, k = 0) { const f = 520 * Math.pow(2, Math.min(24, k) / 12); tone(t, 'triangle', f, f, 0.05, 0.08); },
      count(t, go) { tone(t, 'square', go ? 1320 : 880, go ? 1320 : 880, go ? 0.35 : 0.12, 0.14); if (go) tone(t, 'sine', 110, 55, 0.4, 0.4); },
      // stingers and alerts, on their own bus so they cut through the music
      support(t) { chord(t, [784, 988, 1175, 1568], 'triangle', 0.3, 0.13, 0.06); hiss(t, 0.4, 7000, 1, 0.08, 'highpass'); },
      // the bots (sb-bots.js): Art's bot grabbing a dropped item, a weave past an attack, a combo power-up, an ally's shot
      pickup(t) { tone(t, 'sine', 660, 1320, 0.12, 0.22); tone(t + 0.07, 'triangle', 990, 1980, 0.18, 0.16); chord(t + 0.1, [1319, 1568, 1976], 'sine', 0.35, 0.05, 0.05); hiss(t, 0.25, 6000, 1, 0.06, 'highpass'); },
      whoosh(t, k = 1) { hiss(t, 0.28, 900, 0.9, 0.22 * k, 'bandpass', 0.02, 2600); tone(t, 'sine', 240, 120, 0.22, 0.05 * k); },
      powerup(t, k = 1) { const f = 220 * Math.pow(2, k / 4); tone(t, 'sawtooth', f, f * 2, 0.5, 0.06); tone(t, 'sine', f * 2, f * 4, 0.55, 0.08); hiss(t + 0.1, 0.5, 3500, 1.4, 0.06, 'bandpass', 0.2, 7000); },
      ally(t) { tone(t, 'square', 1250 * vary(), 620, 0.06, 0.05); hiss(t, 0.05, 4200, 2, 0.05); },
      chaos(t) { [0, 0.08, 0.16].forEach((w, i) => tone(t + w, 'sawtooth', 700 - i * 160, 300 - i * 70, 0.12, 0.12)); hiss(t, 0.35, 1200, 3, 0.15, 'bandpass', 0.01, 300); },
      hype(t) { hiss(t, 1.4, 900, 0.5, 0.25, 'bandpass', 0.6, 3000); chord(t + 0.6, [523, 659, 784, 1046, 1318], 'sawtooth', 0.9, 0.05, 0.05); tone(t + 0.6, 'sine', 130, 65, 0.6, 0.45); },
      phase(t) { tone(t, 'sine', 55, 30, 1.4, 0.8); hiss(t, 1.1, 180, 0.8, 0.5, 'lowpass', 0.01, 60); chord(t + 0.02, [110, 165, 220], 'sawtooth', 1.1, 0.07); hiss(t + 0.02, 0.4, 5000, 0.7, 0.18, 'highpass'); },
      enrage(t) { [0, 0.3, 0.6, 0.9].forEach((w, i) => tone(t + w, 'square', i % 2 ? 622 : 830, i % 2 ? 622 : 830, 0.24, 0.12)); tone(t, 'sawtooth', 70, 35, 1.4, 0.3, 0.1); },
      finish(t) { hiss(t, 1.6, 400, 0.6, 0.3, 'bandpass', 1.4, 6000); tone(t, 'sawtooth', 110, 880, 1.6, 0.12, 1.4); tone(t + 1.6, 'sine', 80, 40, 0.5, 0.5); },
      win(t) { tone(t, 'sine', 70, 28, 1.6, 0.8); hiss(t, 1.2, 1400, 0.5, 0.5, 'lowpass', 0.01, 80); chord(t + 0.15, [392, 494, 587, 784, 988], 'triangle', 1.2, 0.09, 0.07); },
      // ---------- the end of a fight (29 Nov 2026) ----------
      // the stagger: a heavy hit and the boss's armour groaning as it buckles
      stagger(t) { tone(t, 'sine', 72, 26, 1.4, 0.9); hiss(t, 0.9, 900, 0.5, 0.6, 'lowpass', 0.004, 70); tone(t + 0.05, 'sawtooth', 210, 96, 1.1, 0.12, 0.08); tone(t + 0.05, 'sawtooth', 214, 92, 1.1, 0.1, 0.08); hiss(t, 0.25, 5200, 0.7, 0.25, 'highpass'); [0.35, 0.55, 0.8].forEach((w, i) => hiss(t + w, 0.12, 300 + i * 150, 4, 0.18, 'bandpass', 0.01)); },
      // the finisher cue: taiko-style drums that speed up under a rising drone and a dark chord, about 9 s
      finCue(t, secs) {
        const L = Math.max(5, Math.min(16, secs || 9));
        [55, 55.6, 82.4].forEach((f, i) => { const o2 = c.createOscillator(), g = c.createGain(), fl = c.createBiquadFilter(); o2.type = 'sawtooth'; o2.frequency.value = f; fl.type = 'lowpass'; fl.Q.value = 2; fl.frequency.setValueAtTime(160, t); fl.frequency.exponentialRampToValueAtTime(1600, t + L * 0.8); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(i === 2 ? 0.05 : 0.08, t + 1.2); g.gain.setValueAtTime(i === 2 ? 0.05 : 0.08, t + L - 1); g.gain.exponentialRampToValueAtTime(0.0001, t + L); o2.connect(fl).connect(g).connect(out); o2.start(t); o2.stop(t + L + 0.1); });
        [110, 130.8, 164.8, 220].forEach((f, i) => { const o2 = c.createOscillator(), g = c.createGain(); o2.type = 'triangle'; o2.frequency.value = f; g.gain.setValueAtTime(0.0001, t + 2); g.gain.exponentialRampToValueAtTime(0.035 - i * 0.005, t + 4.5); g.gain.setValueAtTime(0.035 - i * 0.005, t + L - 1.2); g.gain.exponentialRampToValueAtTime(0.0001, t + L); o2.connect(g).connect(out); o2.start(t + 2); o2.stop(t + L + 0.1); });
        let w = 0, gap = 0.62;
        while (w < L - 1.6) { tone(t + w, 'sine', 96, 38, 0.42, 0.55); hiss(t + w, 0.09, 700, 1, 0.16, 'bandpass'); if (gap < 0.4) tone(t + w + gap / 2, 'sine', 140, 60, 0.2, 0.25); w += gap; gap = Math.max(0.16, gap * 0.93); }
        hiss(t + L - 3.2, 2.6, 400, 0.8, 0.12, 'bandpass', 2.4, 7000);
        tone(t + L - 0.6, 'sine', 60, 24, 1.6, 0.9);
      },
      // ---------- the Leviathan's finale (1 Dec 2026, Gid: "builds from fight tension to suspense to the release on the kill and a
      // victory resolution") ----------
      // In D minor. Each part starts on a beat of the finisher; m holds their times in real seconds from t (sb-scene.js works
      // them out with the slow motion counted): the fight's pulse, a held breath through the slow-motion miss, stabs on the
      // exchange, a choir as the blade comes out, a hit on the stab, a driving run, air on the backflip, a heartbeat under
      // the chain of explosions, then the release on the kill (D major) and a resolution, Bb, C, D, into the victory sting.
      levFinale(t, secs, m) {
        const L = Math.max(8, secs || 16);
        const D = { lunge: 1.1, miss: 2.6, swipe: 3.4, counter: 4.3, summon: 5.0, jump: 6.1, stab: 7.4, run: 8.6, flip: 10.6, land: 12.0, flick: 12.6, chain: 13.2, kill: L - 0.6, len: L + 1.6 };
        const M = Object.assign({}, D, m || {});
        const N = n => 146.83 * Math.pow(2, n / 12);   // semitones from D3
        // a send to a soft room, so the stabs and pads ring out between the hits
        const room = c.createConvolver(); { const n2 = Math.floor(c.sampleRate * 2.2), b = c.createBuffer(2, n2, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < n2; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n2, 3.2); } room.buffer = b; }
        const wet = c.createGain(); wet.gain.value = 0.35; room.connect(wet).connect(out);
        const send = c.createGain(); send.gain.value = 1; send.connect(room);
        const voice = (dest, type, f, at, len, v, att, rel, cut, cut1, det = 0) => {
          const o2 = c.createOscillator(), g = c.createGain(), fl = c.createBiquadFilter(); o2.type = type; o2.frequency.value = f; o2.detune.value = det;
          fl.type = 'lowpass'; fl.frequency.setValueAtTime(cut, at); if (cut1) fl.frequency.exponentialRampToValueAtTime(cut1, at + len);
          g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(v, at + att); g.gain.setValueAtTime(v, at + Math.max(att, len - rel)); g.gain.exponentialRampToValueAtTime(0.0001, at + len);
          o2.connect(fl).connect(g); g.connect(dest); if (dest === out) g.connect(send); o2.start(at); o2.stop(at + len + 0.05);
        };
        const pad = (at, notes, len, v, att = 0.6, cut = 900, cut1) => notes.forEach(n => { voice(out, 'sawtooth', N(n), at, len, v, att, Math.min(1.2, len * 0.4), cut, cut1, -7); voice(out, 'sawtooth', N(n), at, len, v * 0.8, att, Math.min(1.2, len * 0.4), cut, cut1, 8); });
        const brass = (at, notes, len, v) => notes.forEach(n => { const o2 = c.createOscillator(), g = c.createGain(), fl = c.createBiquadFilter(); o2.type = 'sawtooth'; o2.frequency.value = N(n); fl.type = 'lowpass'; fl.Q.value = 1.5;
          fl.frequency.setValueAtTime(300, at); fl.frequency.exponentialRampToValueAtTime(2600, at + 0.06); fl.frequency.exponentialRampToValueAtTime(700, at + len);
          g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(v, at + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, at + len); o2.connect(fl).connect(g); g.connect(out); g.connect(send); o2.start(at); o2.stop(at + len + 0.05); });
        const choir = (at, notes, len, v) => notes.forEach(n => { const o2 = c.createOscillator(), g = c.createGain(), f1 = c.createBiquadFilter(), f2 = c.createBiquadFilter(), lf = c.createOscillator(), lg = c.createGain();
          o2.type = 'sawtooth'; o2.frequency.value = N(n); lf.frequency.value = 5.2; lg.gain.value = 4; lf.connect(lg).connect(o2.detune);
          f1.type = 'bandpass'; f1.frequency.value = 720; f1.Q.value = 6; f2.type = 'bandpass'; f2.frequency.value = 1150; f2.Q.value = 7;
          g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(v, at + len * 0.45); g.gain.setValueAtTime(v, at + len * 0.8); g.gain.exponentialRampToValueAtTime(0.0001, at + len);
          o2.connect(f1).connect(g); o2.connect(f2).connect(g); g.connect(out); g.connect(send); o2.start(at); lf.start(at); o2.stop(at + len + 0.05); lf.stop(at + len + 0.05); });
        const taiko = (at, v) => { tone(at, 'sine', 98, 40, 0.42, v); hiss(at, 0.08, 650, 1, v * 0.3, 'bandpass'); };
        const hit = (at, v) => { tone(at, 'sine', 62, 22, 1.4, v); hiss(at, 0.9, 1800, 0.5, v * 0.5, 'lowpass', 0.003, 110); hiss(at, 0.2, 7000, 0.7, v * 0.2, 'highpass'); };
        const trem = (at, notes, len, v) => notes.forEach(n => { const o2 = c.createOscillator(), g = c.createGain(), am = c.createGain(), lf = c.createOscillator(), lg = c.createGain(), fl = c.createBiquadFilter();
          o2.type = 'sawtooth'; o2.frequency.value = N(n); fl.type = 'lowpass'; fl.frequency.value = 3200; lf.frequency.value = 11; lg.gain.value = 0.5; am.gain.value = 0.5; lf.connect(lg).connect(am.gain);
          g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(v, at + len * 0.5); g.gain.exponentialRampToValueAtTime(0.0001, at + len);
          o2.connect(fl).connect(am).connect(g); g.connect(out); g.connect(send); o2.start(at); lf.start(at); o2.stop(at + len + 0.05); lf.stop(at + len + 0.05); });
        const riser = (at, len, v, f0 = 300, f1 = 6000) => hiss(at, len, f0, 1.2, v, 'bandpass', len * 0.92, f1);
        const T = k => t + M[k];
        // the hit lands on the impact beat when the script has one (the stab beat is its wind-up)
        if (m && m.impact != null) M.stab = m.impact;
        // A. the fight's pulse until it lunges: bass eighths on D, taiko on the beat, a low drone growing
        { const e = 0.2, end = M.lunge + 0.15; let w = 0, i = 0;
          while (w < end) { voice(out, 'sawtooth', N(-12 + (i % 8 === 6 ? 3 : 0)), t + w, 0.16, 0.06 + 0.04 * w / end, 0.005, 0.08, 380); if (i % 2 === 0) taiko(t + w, i % 8 === 0 ? 0.55 : 0.32); w += e; i++; }
          pad(t, [-12, -5], end + 0.4, 0.03, 0.4, 500, 1200); }
        // B. the lunge in slow motion: the drums drop out, a cluster climbs; C. the miss: a boom, then a held breath
        trem(T('lunge'), [7, 8, 12], M.miss - M.lunge + 0.3, 0.028); riser(T('lunge'), M.miss - M.lunge, 0.12, 400, 4500);
        hit(T('miss'), 0.75); brass(T('miss'), [-14, -10, -7], 0.9, 0.05);
        trem(T('miss') + 0.35, [19, 24], M.swipe - M.miss + 0.2, 0.02);
        for (let w = M.miss + 0.5; w < M.swipe - 0.1; w += 0.8) { tone(t + w, 'sine', 60, 40, 0.18, 0.35); tone(t + w + 0.22, 'sine', 55, 38, 0.22, 0.28); }
        // D. the exchange: a stab on the swipe, a bigger one on the counter
        taiko(T('swipe'), 0.6); brass(T('swipe'), [-2, 2, 5], 0.5, 0.05);
        hit(T('counter'), 0.7); brass(T('counter'), [0, 3, 7, 12], 0.8, 0.05); hiss(T('counter'), 1.2, 5000, 0.5, 0.15, 'highpass', 0.005);
        // E. the blade comes out: a choir swells, a timpani roll builds to the stab
        choir(T('summon'), [0, 3, 7], M.jump - M.summon + 0.4, 0.05); choir(T('jump'), [-2, 2, 5, 10], M.stab - M.jump + 0.2, 0.05);
        [0, 0.12, 0.24, 0.36].forEach((w, i) => tone(T('summon') + 0.1 + w, 'sine', N(24 + [0, 3, 7, 12][i]), N(24 + [0, 3, 7, 12][i]), 0.9, 0.03));
        for (let w = M.jump; w < M.stab - 0.05; w += Math.max(0.06, 0.16 - (w - M.jump) * 0.08)) tone(t + w, 'sine', 80, 50, 0.12, 0.12 + 0.35 * (w - M.jump) / Math.max(0.5, M.stab - M.jump));
        // F. the stab: the biggest hit yet, then near silence ringing in the room
        hit(T('stab'), 0.9); brass(T('stab'), [-12, 0, 3, 7], 1.4, 0.06); choir(T('stab'), [12, 15, 19], 1.0, 0.04);
        // G. the run down the body: a driving arpeggio, the drums speeding up, the pad climbing, a riser to the flip
        { const end = M.flip; let w = M.run + 0.15, i = 0, gap = 0.15;
          const arp = [0, 3, 7, 12, 7, 3, 0, 3];
          while (w < end) { const n = arp[i % 8] + (w > M.run + (end - M.run) * 0.5 ? 2 : 0); voice(out, 'sawtooth', N(n), t + w, 0.12, 0.045, 0.004, 0.08, 2200, 700); if (i % 2 === 0) taiko(t + w, 0.3 + 0.25 * (w - M.run) / (end - M.run)); w += gap; i++; gap = Math.max(0.1, gap * 0.985); }
          pad(T('run'), [-12, -9, -5], (end - M.run) * 0.5, 0.025, 0.2, 700, 2000); pad(T('run') + (end - M.run) * 0.5, [-10, -7, -2], (end - M.run) * 0.5 + 0.3, 0.025, 0.2, 900, 2600);
          riser(T('run') + 0.3, end - M.run - 0.2, 0.15, 300, 7000); }
        // H. the backflip: air, a held high note; the landing: a hit
        trem(T('flip'), [24, 31], M.land - M.flip + 0.1, 0.025); hiss(T('flip'), M.land - M.flip, 8000, 0.7, 0.05, 'highpass', 0.1);
        hit(T('land'), 0.6); brass(T('land'), [-12, -5, 0], 0.7, 0.045);
        // I. the flick, then a heartbeat under the chain of explosions and a cluster climbing to the kill
        [0, 7, 12, 19].forEach((n, i) => tone(T('flick') + i * 0.05, 'sine', N(24 + n), N(24 + n), 0.8, 0.025));
        { let w = M.chain, gap = 0.62; while (w < M.kill - 0.15) { tone(t + w, 'sine', 62, 38, 0.2, 0.45); tone(t + w + gap * 0.3, 'sine', 56, 36, 0.24, 0.35); w += gap; gap = Math.max(0.26, gap * 0.86); }
          voice(out, 'sawtooth', N(-24), T('chain'), M.kill - M.chain + 0.1, 0.06, 0.3, 0.1, 160, 400);
          trem(T('chain'), [7, 8, 10, 12], M.kill - M.chain, 0.025); riser(T('chain') + 0.2, M.kill - M.chain - 0.2, 0.13, 250, 8000);
          for (let w = M.kill - 1.0; w < M.kill - 0.05; w += 0.05) hiss(t + w, 0.05, 2400, 1, 0.03 + 0.1 * (w - M.kill + 1), 'bandpass', 0.002); }
        // J. the release on the kill: D major, everything at once; then Bb, C, D and the room ringing into the sting
        const K0 = T('kill');
        hit(K0, 1.0); brass(K0, [-12, -5, 0, 4, 7], 1.4, 0.065); choir(K0, [12, 16, 19], 1.6, 0.05); pad(K0, [-12, 0, 4, 7], 1.6, 0.03, 0.05, 2400, 900);
        const res = [[0.95, [-4, 2, 5, 10]], [1.6, [-2, 4, 7, 12]], [2.3, [0, 6, 9, 12, 16]]];
        res.forEach(([w, ch], i) => { const len = i === 2 ? Math.max(1.6, M.len - M.kill - 2.3 + 1.6) : 0.75; pad(K0 + w, ch, len, 0.03, 0.08, 1600, 1000); brass(K0 + w, ch.slice(0, 3), Math.min(1.2, len), 0.045); taiko(K0 + w, 0.45); });
        for (let w = 1.7; w < 2.3; w += 0.045) tone(K0 + w, 'sine', 74, 60, 0.08, 0.06 + 0.25 * (w - 1.7));
        hit(K0 + 2.3, 0.55);
      },
      levSwipe(t) { hiss(t, 0.45, 260, 0.8, 0.5, 'bandpass', 0.12, 2200); tone(t + 0.1, 'sine', 120, 40, 0.4, 0.5); hiss(t + 0.2, 0.3, 2400, 0.7, 0.2, 'bandpass', 0.01, 500); },
      levStab(t) { tone(t, 'sawtooth', 2600, 900, 0.18, 0.14); hiss(t, 0.12, 7000, 1, 0.4, 'highpass', 0.001); tone(t + 0.02, 'sine', 120, 30, 1.1, 0.9); hiss(t + 0.02, 0.9, 1500, 0.5, 0.5, 'lowpass', 0.004, 100); tone(t + 0.05, 'triangle', 1480, 1400, 0.9, 0.06); },
      levFlick(t) { hiss(t, 0.18, 5200, 0.8, 0.45, 'highpass', 0.002, 2000); tone(t, 'triangle', 2600, 1500, 0.16, 0.08); for (let i = 0; i < 9; i++) tone(t + 0.08 + Math.random() * 0.35, 'sine', 1800 + Math.random() * 2200, 1500 + Math.random() * 1500, 0.06, 0.035); },
      levBlast(t, k = 1) { const v = 0.55 + 0.3 * k; tone(t, 'sine', 70 * vary(), 26, 0.8, v); hiss(t, 0.6, 2200, 0.5, v * 0.6, 'lowpass', 0.002, 150); hiss(t, 0.12, 6000, 0.7, 0.2, 'highpass'); for (let i = 0; i < 5; i++) hiss(t + 0.05 + Math.random() * 0.35, 0.04, 2000 + Math.random() * 3000, 3, 0.08, 'bandpass', 0.001); },
      snapAir(t) { hiss(t, 0.06, 2600, 1.5, 0.5, 'bandpass', 0.001, 900); tone(t, 'square', 380, 110, 0.08, 0.18); tone(t + 0.02, 'sine', 140, 50, 0.25, 0.45); },
      // the bot charging a blast, then the blast
      finCharge(t, secs = 0.8) { const len = Math.max(0.3, secs); tone(t, 'sawtooth', 160, 1400, len, 0.07, len * 0.9); tone(t, 'sine', 320, 2400, len, 0.06, len * 0.9); hiss(t, len, 1200, 1.5, 0.12, 'bandpass', len * 0.9, 7000); },
      finBlast(t) { tone(t, 'sawtooth', 900, 90, 0.5, 0.2); tone(t, 'sine', 120, 30, 0.9, 0.9); hiss(t, 0.6, 3000, 0.6, 0.6, 'lowpass', 0.002, 200); hiss(t, 0.12, 8000, 0.7, 0.35, 'highpass'); [0.08, 0.16, 0.26].forEach(w => hiss(t + w, 0.2, 1500, 1, 0.2, 'bandpass', 0.003, 400)); },
      finTackle(t) { tone(t, 'sine', 110, 35, 0.6, 0.9); hiss(t, 0.25, 2200, 0.8, 0.55, 'bandpass', 0.001, 300); tone(t, 'square', 600, 120, 0.12, 0.15); [0, 0.05, 0.11].forEach(w => tone(t + w, 'triangle', 1700 - w * 3000, 900, 0.18, 0.08)); },
      finImpact(t) { tone(t, 'sine', 90, 24, 1.2, 1.0); hiss(t, 0.7, 2600, 0.6, 0.7, 'lowpass', 0.002, 120); hiss(t, 0.15, 9000, 0.7, 0.35, 'highpass'); tone(t, 'sawtooth', 1200, 140, 0.35, 0.16); },
      // the blade of light: a rising hum that settles into a buzz
      bladeOn(t) { tone(t, 'sawtooth', 70, 140, 0.6, 0.12, 0.25); tone(t, 'sawtooth', 141, 142, 1.4, 0.05, 0.3); hiss(t, 0.5, 2000, 3, 0.15, 'bandpass', 0.3, 5200); tone(t + 0.25, 'sine', 880, 1760, 0.3, 0.05); },
      lunge(t) { hiss(t, 0.5, 600, 0.7, 0.4, 'lowpass', 0.05, 2400); tone(t, 'sawtooth', 120, 70, 0.6, 0.18, 0.05); tone(t, 'square', 260, 120, 0.4, 0.06); },
      // the slash: one sharp cut out of the silence the cut-in leaves
      slashCut(t) { hiss(t, 0.3, 6500, 0.6, 0.7, 'highpass', 0.001, 2500); tone(t, 'triangle', 3400, 1400, 0.35, 0.16); tone(t, 'sine', 140, 40, 0.7, 0.7); tone(t + 0.02, 'sawtooth', 2000, 600, 0.18, 0.08); },
      // the cut neck grinding as it slides off, then its weight going
      neckSlide(t) { for (let i = 0; i < 14; i++) hiss(t + i * 0.07 + Math.random() * 0.03, 0.09, 500 + Math.random() * 500, 5, 0.22, 'bandpass', 0.005); tone(t, 'sawtooth', 70, 52, 1.1, 0.12, 0.1); tone(t + 1.0, 'sine', 80, 30, 0.8, 0.6); hiss(t + 1.0, 0.6, 900, 0.5, 0.4, 'lowpass', 0.01, 120); },
      // the crowd: claps and cheers, a few whistles
      cheer(t) { for (let i = 0; i < 46; i++) hiss(t + Math.random() * 2.6, 0.05 + Math.random() * 0.06, 1100 + Math.random() * 1800, 1.2, 0.05 + Math.random() * 0.05, 'bandpass', 0.002); hiss(t, 2.8, 900, 0.4, 0.12, 'bandpass', 0.4, 1400); [0.3, 1.1, 1.8].forEach(w => tone(t + w, 'sine', 1400 + Math.random() * 400, 2600 + Math.random() * 600, 0.35, 0.05, 0.05)); },
      lose(t) { [523, 466, 392, 311].forEach((f, i) => tone(t + i * 0.22, 'triangle', f, f * 0.97, 0.3, 0.14)); tone(t + 0.88, 'sine', 90, 30, 1, 0.5); },
    };
    return { set: (node, name) => { const g = c.createGain(); g.gain.value = LEVEL[name] || 1; g.connect(node); out = g; }, voices };
  }
  const GAP = { ally: 90, whoosh: 120, hit: 28, typo: 40, packetHit: 60, block: 60, stackPush: 40, stackCrash: 70, shatter: 80 };
  const lastAt = {};
  function play(name, arg) {
    if (!on) return;
    const n = performance.now();
    if (GAP[name] && n - (lastAt[name] || 0) < GAP[name]) return;
    lastAt[name] = n;
    try {
      ctx();
      live ||= kit(ac);
      if (!live.voices[name]) return;
      const st = STINGERS.has(name);
      if (st && name !== 'count') duck(name === 'support' || name === 'chaos' ? 0.6 : 0.4, name === 'hype' || name === 'win' ? 2.4 : 1.4);
      live.set(st ? stingBus : sfxBus, name);
      live.voices[name](ac.currentTime + 0.005, arg);
    } catch (e) {}
  }

  // ---------- levels ----------
  function setVol(v) {
    vol = { ...vol, ...v };
    try { localStorage.setItem('wpm-sb-mix', JSON.stringify(vol)); } catch (e) {}
    if (!ac) return;
    const t = ac.currentTime;
    musicBus.gain.setTargetAtTime(MUSIC_BASE * vol.music, t, 0.05);
    sfxBus.gain.setTargetAtTime(vol.sfx, t, 0.05);
    stingBus.gain.setTargetAtTime(vol.sfx * STING, t, 0.05);
  }
  function setOn(v) {
    on = v;
    if (!v) { stopMusic(0.3); if (ac && ac.state === 'running') ac.suspend().catch(() => {}); }
    else { try { ctx(); } catch (e) {} if (want) start(want); }
  }
  function stop() { want = null; stopMusic(0.3); mic(null); }

  // ---------- offline renders, for the peak check ----------
  async function render(name, arg, secs = 3) {
    const sr = 44100, c = new OfflineAudioContext(1, sr * secs, sr);
    const g = chain(c, c.destination);
    const k = kit(c);
    k.set(STINGERS.has(name) ? g.st : g.sfx, name);
    k.voices[name](0.01, arg);
    const buf = await c.startRendering();
    return peakOf(buf.getChannelData(0));
  }
  // a busy moment: the music bed at full slider with a stinger, a crit, hits and a hurt on top
  async function renderMix(trackName, secs = 6) {
    const sr = 44100, c = new OfflineAudioContext(1, sr * secs, sr);
    const save = vol; vol = { music: 1, sfx: 1 };
    const g = chain(c, c.destination);
    vol = save;
    const buf = await load(trackName, c);
    const src = c.createBufferSource(); src.buffer = buf; src.connect(g.duck); src.start(0, loopOf(trackName)[0] + 8);
    const k = kit(c);
    const at = (name, t, arg) => { k.set(STINGERS.has(name) ? g.st : g.sfx, name); k.voices[name](t, arg); };
    at('phase', 0.5); at('roar', 0.8); at('crit', 1.2); at('slam', 2.0); at('boom', 4.5); for (let i = 0; i < 12; i++) at('hit', 1.5 + i * 0.09, 4); at('hurt', 2.4); at('support', 3); at('sever', 3.3); at('win', 4.2);
    // the combat layer's own sounds go through the same effects bus
    if (window.Combat && Combat.Audio) { const cs = Combat.Audio.create({ ctx: () => c, out: () => g.sfx, on: () => true }); ['shot4', 'electro-storm', 'zero-day', 'void-sphere'].forEach(n => cs.play(n)); }
    const out = await c.startRendering();
    return peakOf(out.getChannelData(0));
  }
  function peakOf(d) { let p = 0; for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > p) p = a; } return { peak: p, db: +(20 * Math.log10(p + 1e-12)).toFixed(2) }; }

  try { on = TT.soundOn(); } catch (e) {}
  const state = () => ({ ctx: ac ? ac.state : 'none', track: cur ? cur.name : '', want, on, duck: duckG ? +duckG.gain.value.toFixed(2) : 1, voice: voiceDuck });
  return {
    bed, track, enrage, victory, defeat, finisher, play, duck, mic, setVol, vol: () => ({ ...vol }), setOn, stop, unlock, state,
    combat: () => { ctx(); return { ac, bus: sfxBus }; },
    render, renderMix, NAMES: Object.keys(LEVEL), get on() { return on; },
  };
})();
