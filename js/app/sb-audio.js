// Superboss sound, mixed for a stream. Music beds come from audio/*.mp3 (one per phase for each
// boss, wb-enrage when the timer runs out, wb-win at the end). Every sound effect and stinger is
// made in code with Web Audio, with small pitch variants on the ones that repeat.
//
// Buses:  music bed -> duck -> music (slider) -> site Music --------\
//         sound effects -> sfx (slider) -> comp -> site Effects ---> master -> limiter -> out (0.7) -> speakers
//         stingers and alerts -> stinger --------/                 /
//         roars and cheers -> sfx (slider) -> comp -> site Voices -/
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
  [['hydra', 32, 140], ['compiler', 32, 132], ['leviathan', 48, 174], ['sovereign', 32, 148]].forEach(([b, bars, bpm]) => [1, 2, 3].forEach(p => { LOOPS[`sb-${b}-${p}`] = [0.5, bars * 240 / bpm]; }));
  LOOPS['wb-enrage'] = [0.5, 32 * 240 / 150];
  const loopOf = n => LOOPS[n] || WB;
  const MUSIC_BASE = 0.34, STING = 0.8, OUT = 0.7;
  const LEVEL = {
    hit: 4, crit: 1.6, sever: 0.8, regrow: 1.2, windup: 0.9, bite: 1.5, mend: 1.4, block: 1.4, hurt: 1.5, shielded: 1.6,
    compile: 1.2, fix: 2.4, order: 6, weakOpen: 2.6, weak: 1.3, decoy: 3.2, packet: 6, packetHit: 4.5, typo: 9, neck: 0.9,
    count: 9, support: 1.8, chaos: 2.2, hype: 0.8, phase: 0.75, enrage: 1.1, finish: 0.7, win: 0.8, lose: 0.75,
    snap: 2.2, roar: 1.0, slam: 1.0, splash: 1.1, boom: 0.9, assemble: 1.6, launch: 1.4, thunder: 0.9, dive: 1.2, plates: 1.6, spit: 1.6, pop: 1.6,
    pickup: 1.4, whoosh: 1.2, powerup: 1.0, ally: 2.2,
    stagger: 0.8, finCue: 5, finHydra: 0.95, finCharge: 1.0, finBlast: 0.8, finTackle: 1.0, finImpact: 0.8, bladeOn: 1.2, slashCut: 1.1, neckSlide: 1.0, cheer: 1.3, lunge: 1.0,
    windupSlam: 1.0, windupLaser: 1.2, windupBreach: 1.2, counter: 1.4, key: 8,
    boot: 1.2, hatch: 1.6, tubeDrop: 1.0, tubeSlam: 1.3, tubeLens: 1.2, wallRise: 1.4, wallHit: 1.5, wallBreak: 1.3, wallCrush: 1.3, finCut: 1.2, finRip: 1.3, finBlade: 1.3, finFatal: 1.2, finStab: 1.2, finDecompile: 1.3, finImplode: 1.4, finDetonate: 1.0, stackPush: 3.4, stackThrow: 1.5, stackCrash: 2.8, servo: 2.4, relay: 2.6, zap: 1.3, panic: 1.4, shatter: 1.4, collapse: 1.0,
    cxSummon: 1.3, cxSlice: 1.2, cxSlice2: 1.2, cxClang: 1.2, cxCharge: 1.2, cxBeam: 0.9, cxSplit: 1.0, cxStab: 1.1, cxCrack: 1.3, cxBreak: 1.0, cxBoom: 0.95, cxMus: 1,
    levCharge: 0.9, levStrike: 1.2, levCrunch: 1.3, levClang: 1.2, levBurst: 1.0, levSweep: 1.1, levRoar: 0.9, levDie: 0.9, levSurface: 1.0,
    levRush: 0.9, levCoil: 0.9, levSpike: 1.0, levUnzip: 1.0, levShock: 0.9,
    levBurrow: 1.0, levRumble: 1.1, levBurrowOut: 1.0, levFinale: 2.2, levSwipe: 1.1, levStab: 1.0, levFlick: 1.2, levBlast: 0.9, snapAir: 1.2,
    svSwing: 1.1, svClang: 1.2, svHit: 1.1, svLeap: 1.0, svRoar: 0.9, svWake: 1.0, svDie: 0.95, svCharge: 0.9, svGrind: 1.8, svSpin: 1.1, svCatch: 1.2, svPanel: 1.0, svZap: 1.1, svPortal: 1.0,
  };
  const STINGERS = new Set(['support', 'chaos', 'hype', 'phase', 'enrage', 'finish', 'win', 'lose', 'count', 'stagger']);
  let ac = null, master, limiter, outG, musicBus, duckG, sfxBus, stingBus, voiceBus;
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
    // the site's Music, Effects and Voices sliders (WPMAudio.knob, js/core.js) sit before the shared limiter, on top of the
    // stream mixer's own music and sfx levels; an offline render gets plain gains at 1
    const knob = k => (window.WPMAudio && WPMAudio.knob ? WPMAudio.knob(c, k) : c.createGain());
    const sfx = c.createGain(); sfx.gain.value = vol.sfx;
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -18; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.15;
    const fxK = knob('fx');
    sfx.connect(comp).connect(fxK).connect(m);
    const st = c.createGain(); st.gain.value = vol.sfx * STING; st.connect(fxK);
    // the roars and the crowd's cheer (WPMAudio.kind): the same compression, their own slider
    const vo = c.createGain(); vo.gain.value = vol.sfx;
    const vcomp = c.createDynamicsCompressor();
    vcomp.threshold.value = -18; vcomp.ratio.value = 4; vcomp.attack.value = 0.003; vcomp.release.value = 0.15;
    vo.connect(vcomp).connect(knob('voice')).connect(m);
    const duck = c.createGain(); duck.gain.value = 1;
    const mus = c.createGain(); mus.gain.value = MUSIC_BASE * vol.music;
    duck.connect(mus).connect(knob('music')).connect(m);
    return { m, lim, o, sfx, st, vo, duck, mus };
  }
  function ctx() {
    if (!ac) {
      ac = window.WPMAudio ? WPMAudio.ctx() : new (window.AudioContext || window.webkitAudioContext)();   // the site's one context (js/core.js)
      const g = chain(ac, ac.destination);
      master = g.m; limiter = g.lim; outG = g.o; sfxBus = g.sfx; stingBus = g.st; voiceBus = g.vo; duckG = g.duck; musicBus = g.mus;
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
    want = name; if (score) endCue(0.3);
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
  // the win music under the summary card. It played at the battle bed's level, ducked under the win sting, and measured
  // about -31 dB in Gid's review (30 Nov 2026): with nothing else playing under the card it now goes past the duck at
  // 2.6 times the bed's level. After a finale score it waits for the score's victory part to end and fades in
  const WIN_K = 2.6;
  async function victory() {
    // the Compiler's score plays its own victory under the celebration and the card, then fades
    if (score && score.has('victory')) { want = null; stopMusic(0.6); score.to('victory', ac.currentTime + 0.01); return; }
    want = null; stopMusic(0.6); play('win');
    const scored = scoreEnd && ac && scoreEnd > ac.currentTime;
    if (!scored) endCue(0.8);
    if (!on) return;
    try {
      const buf = await load('wb-win'); if (!on) return;
      const src = ac.createBufferSource(); src.buffer = buf; const g = ac.createGain();
      const t0 = scored ? scoreEnd - 2.5 : ac.currentTime + 0.7;
      g.gain.setValueAtTime(scored ? 0.0001 : WIN_K, t0); if (scored) g.gain.exponentialRampToValueAtTime(WIN_K, t0 + 2.5);
      src.connect(g).connect(musicBus); src.start(t0);
    } catch (e) {}
  }
  function defeat() { want = null; stopMusic(1.2); play('lose'); }
  // the finisher: the bed cuts hard and the cue (a voice below, on the music bus so the music slider sets it) takes over.
  // marks: the real seconds of each beat of the finisher from the last key (sb-scene.js). A boss with its own finale
  // score plays it: the Hydra's (finHydra, SCORES) to the marks, its victory part included, and victory() then leaves it
  // alone; the Compiler's (cxScore, CUES) follows its beats as sb-compiler.js asks for them (cxMus); the Leviathan's
  // (levFinale, FINALES) takes the marks as well. Others play finCue
  let cueG = null, score = null;
  let scoreEnd = 0;
  function finisher(bossId, secs, marks) {
    want = null; stopMusic(0.2);
    if (!on) return;
    try {
      ctx(); live ||= kit(ac);
      if (cueG) { try { cueG.gain.setTargetAtTime(0, ac.currentTime, 0.05); } catch (e) {} }
      if (score) { score.stop(0.1); score = null; }
      cueG = ac.createGain(); cueG.connect(musicBus);
      scoreEnd = 0;
      if (CUES[bossId]) { score = CUES[bossId](ac, cueG); score.to('fight', ac.currentTime + 0.02); return; }
      const marked = marks && SCORES[bossId], cue = marked || FINALES[bossId] || 'finCue';
      live.set(cueG, cue);
      if (marked) scoreEnd = ac.currentTime + live.voices[marked](ac.currentTime + 0.02, marks);
      else live.voices[cue](ac.currentTime + 0.02, secs, marks);
    } catch (e) {}
  }
  const SCORES = { hydra: 'finHydra' }, FINALES = { leviathan: 'levFinale' };
  function endCue(s = 0.6) { if (score) { score.stop(s); score = null; } if (cueG && ac) { try { cueG.gain.setTargetAtTime(0.0001, ac.currentTime, s / 3); } catch (e) {} cueG = null; } }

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
  // no ducking: the music keeps its level and everything plays on top (Gid, 5 Dec 2026: "Can we just continue the sounds and add the sound effects on top? the lowering makes it sound like stutters"). Only the streamer's mic still lowers it
  function duck(level, secs) {
    return;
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
      // the Compiler's pressure attacks (29 Nov 2026): a hatch opening, a tube slamming down (near the lens: heavier),
      // the firewall cage rising, a word cracking it, breaking out and being crushed
      hatch(t) { tone(t, 'square', 1500, 1500, 0.05, 0.06); tone(t + 0.09, 'square', 1500, 1500, 0.05, 0.05); tone(t, 'sawtooth', 120, 210, 0.22, 0.06, 0.05); hiss(t, 0.18, 2400, 2, 0.06, 'bandpass', 0.02); },
      // the drop: air torn down the tube's length just before it lands (0.14 s)
      tubeDrop(t) { hiss(t, 0.16, 900, 0.9, 0.22, 'bandpass', 0.1, 3800); tone(t, 'sawtooth', 340, 120, 0.15, 0.05, 0.1); },
      // the slam: a sub thump, a crack, the tube ringing like a struck pipe, then plating rattling down round it
      tubeSlam(t, hit = 0) {
        tone(t, 'sine', 110, 30, 0.5, 0.75); hiss(t, 0.4, 900, 0.6, 0.5, 'lowpass', 0.001, 110); hiss(t, 0.05, 3200, 0.7, 0.35, 'bandpass', 0.001);
        tone(t, 'square', 260, 80, 0.08, 0.16);
        [[523, 0.07], [1187, 0.05], [1932, 0.035], [2760, 0.02]].forEach(([f, v]) => tone(t + 0.004, 'sine', f * vary(), f * 0.985, 0.6, v, 0.002));
        for (let i = 0; i < 6; i++) tone(t + 0.12 + i * 0.05 + Math.random() * 0.04, 'triangle', 900 + Math.random() * 1600, 600, 0.04, 0.035);
        if (hit) { tone(t, 'sawtooth', 200, 50, 0.3, 0.22); hiss(t, 0.2, 1500, 1, 0.25, 'bandpass', 0.001, 400); }
      },
      tubeLens(t) {
        tone(t, 'sine', 80, 22, 0.9, 0.9); hiss(t, 0.7, 600, 0.5, 0.6, 'lowpass', 0.001, 60); hiss(t, 0.06, 2600, 0.6, 0.45, 'bandpass', 0.001);
        tone(t, 'square', 180, 55, 0.12, 0.2); hiss(t + 0.03, 0.55, 2200, 0.8, 0.2, 'bandpass', 0.05, 500);
        [[392, 0.08], [913, 0.05], [1580, 0.03]].forEach(([f, v]) => tone(t + 0.004, 'sine', f * vary(), f * 0.98, 0.8, v, 0.002));
        for (let i = 0; i < 8; i++) tone(t + 0.15 + i * 0.05 + Math.random() * 0.05, 'triangle', 700 + Math.random() * 1500, 500, 0.05, 0.04);
      },
      wallRise(t) { const len = 0.5; tone(t, 'sawtooth', 70, 150, len, 0.16, len * 0.8); tone(t, 'sawtooth', 71.5, 153, len, 0.12, len * 0.8); hiss(t, len, 600, 1.4, 0.18, 'bandpass', len * 0.6, 1600); [0, 0.16, 0.32].forEach(w => tone(t + w, 'square', 980, 980, 0.07, 0.07)); },
      wallHit(t, i = 0) { const f = 600 * Math.pow(1.12, i); hiss(t, 0.12, 4200, 1.2, 0.3, 'bandpass', 0.001); tone(t, 'square', f, f * 0.5, 0.06, 0.1); tone(t, 'sine', 130, 60, 0.12, 0.25); for (let k = 0; k < 3; k++) tone(t + 0.02 + k * 0.025, 'triangle', 2600 + Math.random() * 2400, 1800, 0.04, 0.04); },
      wallBreak(t) { hiss(t, 0.45, 6000, 0.5, 0.45, 'highpass', 0.001); for (let i = 0; i < 9; i++) tone(t + Math.random() * 0.2, 'sine', 2200 + Math.random() * 3800, 1600, 0.07, 0.05); tone(t, 'sine', 110, 40, 0.4, 0.55); chord(t + 0.05, [660, 990, 1320], 'triangle', 0.3, 0.06, 0.03); },
      wallCrush(t) { tone(t, 'square', 150, 45, 0.3, 0.3); hiss(t, 0.4, 900, 0.8, 0.5, 'lowpass', 0.001, 150); tone(t, 'sine', 60, 25, 0.6, 0.7); [0, 0.05, 0.11].forEach(w => tone(t + w, 'triangle', 420 - w * 900, 300, 0.08, 0.12)); },
      // the Compiler's finisher, "exit 0": the cut through the arm, the pipes torn out, the cursor blade forming, the
      // screens turning to FATAL, the stab through the eye, the armour decompiling, the implosion and the detonation
      finCut(t) { hiss(t, 0.3, 6500, 0.9, 0.5, 'highpass', 0.001, 2400); tone(t, 'sawtooth', 2400, 300, 0.25, 0.18); tone(t + 0.04, 'sine', 90, 35, 0.5, 0.55); },
      finRip(t) { for (let i = 0; i < 5; i++) hiss(t + i * 0.05, 0.08, 1800 + i * 500, 1.2, 0.3, 'bandpass', 0.002); tone(t, 'sawtooth', 300, 90, 0.35, 0.16); tone(t + 0.1, 'sine', 80, 40, 0.35, 0.4); },
      finBlade(t) { tone(t, 'sine', 220, 880, 0.6, 0.1, 0.4); tone(t, 'triangle', 440, 1760, 0.6, 0.06, 0.4); hiss(t, 0.7, 3000, 1.5, 0.08, 'bandpass', 0.5, 9000); chord(t + 0.6, [880, 1320, 1760], 'sine', 0.6, 0.05, 0.02); },
      finFatal(t) { for (let i = 0; i < 6; i++) tone(t + i * 0.09, 'square', 220, 220, 0.06, 0.1); tone(t, 'sawtooth', 110, 55, 0.9, 0.14); },
      finStab(t) { hiss(t, 0.22, 7000, 0.7, 0.55, 'highpass', 0.001); tone(t, 'sine', 70, 22, 0.9, 0.8); tone(t, 'square', 1400, 200, 0.18, 0.12); },
      finDecompile(t) { for (let i = 0; i < 22; i++) tone(t + i * 0.06 + Math.random() * 0.03, 'square', 300 + Math.random() * 1500, 200 + Math.random() * 400, 0.05, 0.045); hiss(t, 1.4, 1500, 1, 0.15, 'bandpass', 0.6, 300); },
      finImplode(t) { const o = c.createOscillator(), g = c.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(60, t); o.frequency.exponentialRampToValueAtTime(900, t + 0.9); env(g, t, 0.85, 0.22, 0.05); o.connect(g).connect(out); o.start(t); o.stop(t + 1); hiss(t, 0.9, 200, 1, 0.25, 'bandpass', 0.85, 5000); },
      finDetonate(t) { tone(t, 'sine', 55, 20, 2.2, 0.95); hiss(t, 2, 1800, 0.4, 0.65, 'lowpass', 0.002, 60); hiss(t, 0.4, 7000, 0.6, 0.3, 'highpass', 0.001); tone(t, 'square', 140, 40, 0.3, 0.2); },
      // the Compiler's finisher, reworked (30 Nov 2026): the cursor turning into a sword, the two cuts, a cut-off part hitting
      // the floor, the charge in the eye, the beam, the blade splitting it, the stab, the cracks, pieces breaking off and the
      // explosion. The finale score follows the beats through cxMus (the score is below, cxScore)
      cxSummon(t) {
        [0, 0.16].forEach(w => { tone(t + w, 'square', 1760, 1760, 0.045, 0.06); tone(t + w, 'sine', 3520, 3520, 0.03, 0.03); });
        for (let i = 0; i < 8; i++) tone(t + 0.3 + i * 0.03, 'square', 600 * Math.pow(1.19, i), 640 * Math.pow(1.19, i), 0.03, 0.035);
        tone(t + 0.3, 'sine', 300, 2400, 0.3, 0.06, 0.25); hiss(t + 0.28, 0.32, 1500, 2, 0.08, 'bandpass', 0.25, 9000);
        // the lock: a bright ring like a drawn blade, over a low thump
        hiss(t + 0.58, 0.12, 7000, 0.8, 0.3, 'highpass', 0.001); tone(t + 0.58, 'sine', 120, 50, 0.3, 0.4);
        [[2217, 0.07], [3329, 0.045], [5120, 0.03], [1108, 0.05]].forEach(([f, v]) => tone(t + 0.585, 'sine', f, f * 0.995, 1.1, v, 0.002));
      },
      cxSlice(t, heavy = 0) {
        const k = heavy ? 0.8 : 1;
        hiss(t, 0.11, 700, 1.2, 0.3, 'bandpass', 0.06, 6500);   // the blade coming through the air
        hiss(t + 0.1, 0.22, 8000 * k, 0.8, 0.55, 'highpass', 0.001, 2600); tone(t + 0.1, 'sawtooth', 3200 * k, 420, 0.18, 0.14);
        tone(t + 0.1, 'sine', 95 * k, 34, 0.55, 0.6);
        [[1430, 0.05], [2370, 0.035], [3810, 0.025]].forEach(([f, v]) => tone(t + 0.1, 'triangle', f * k, f * k * 0.97, 0.5, v, 0.002));
        hiss(t + 0.14, 0.7, 4200, 0.6, 0.12, 'bandpass', 0.05, 1800);   // the hot cut sizzling
      },
      cxSlice2(t) { voices.cxSlice(t, 1); tone(t + 0.1, 'square', 180, 60, 0.2, 0.14); },
      cxClang(t, big = 0) {
        const k = big ? 0.75 : 1;
        tone(t, 'sine', 95 * k, 36, 0.5, 0.75); hiss(t, 0.35, 1600, 0.6, 0.45, 'lowpass', 0.001, 140);
        [[312, 0.08], [471, 0.06], [823, 0.045], [1247, 0.03], [1990, 0.02]].forEach(([f, v]) => tone(t + 0.003, 'triangle', f * k * vary(), f * k * 0.98, 0.9, v, 0.002));
        for (let i = 0; i < 6; i++) tone(t + 0.12 + i * 0.06 + Math.random() * 0.04, 'triangle', 700 + Math.random() * 1400, 500, 0.05, 0.035);
      },
      cxCharge(t) {
        const L = 1.6, o = c.createOscillator(), g = c.createGain(), lfo = c.createOscillator(), lg = c.createGain();
        o.type = 'sine'; o.frequency.setValueAtTime(180, t); o.frequency.exponentialRampToValueAtTime(2300, t + L);
        lfo.frequency.setValueAtTime(5, t); lfo.frequency.exponentialRampToValueAtTime(26, t + L); lg.gain.value = 0.45; lfo.connect(lg).connect(g.gain);
        env(g, t, L * 0.9, 0.12, 0.12); o.connect(g).connect(out); o.start(t); lfo.start(t); o.stop(t + L + 0.2); lfo.stop(t + L + 0.2);
        // a growl under it and the power crackling in, faster as it fills
        const s = c.createOscillator(), f = c.createBiquadFilter(), sg = c.createGain(); s.type = 'sawtooth'; s.frequency.setValueAtTime(46, t); s.frequency.exponentialRampToValueAtTime(92, t + L);
        f.type = 'lowpass'; f.Q.value = 6; f.frequency.setValueAtTime(150, t); f.frequency.exponentialRampToValueAtTime(1400, t + L);
        env(sg, t, L * 0.85, 0.22, 0.15); s.connect(f).connect(sg).connect(out); s.start(t); s.stop(t + L + 0.2);
        hiss(t, L, 400, 0.8, 0.12, 'bandpass', L * 0.9, 6000);
        let w = 0.05; while (w < L) { hiss(t + w, 0.025, 3000 + Math.random() * 4000, 3, 0.1 + w * 0.08, 'bandpass', 0.001); w += 0.16 * Math.pow(1 - w / L, 1.4) + 0.025; }
      },
      cxBeam(t) {
        tone(t, 'sine', 130, 38, 0.6, 0.9); hiss(t, 0.35, 2400, 0.6, 0.6, 'lowpass', 0.001, 200); tone(t, 'sawtooth', 1800, 240, 0.25, 0.16);
        // the beam held: a buzzing roar with a tremolo, for about as long as it runs
        const L = 2.1, f = c.createBiquadFilter(), g = c.createGain(), lfo = c.createOscillator(), lg = c.createGain();
        f.type = 'bandpass'; f.Q.value = 1.2; f.frequency.setValueAtTime(700, t); f.frequency.linearRampToValueAtTime(1300, t + L);
        lfo.frequency.value = 31; lg.gain.value = 0.3; lfo.connect(lg).connect(g.gain);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.32, t + 0.05); g.gain.setValueAtTime(0.32, t + L - 0.15); g.gain.exponentialRampToValueAtTime(0.0001, t + L);
        f.connect(g).connect(out);
        for (const fr of [110, 111.6, 165.5]) { const o2 = c.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = fr; o2.connect(f); o2.start(t); o2.stop(t + L + 0.05); }
        lfo.start(t); lfo.stop(t + L + 0.05);
        hiss(t + 0.05, L - 0.1, 6000, 0.7, 0.12, 'highpass', 0.05);
      },
      cxSplit(t) {
        // the blade in the beam: a screech that climbs as it pushes up it, sizzle and crackle
        const L = 1.9;
        for (const [f0, v] of [[2600, 0.06], [3910, 0.035]]) { const o = c.createOscillator(), g = c.createGain(), vib = c.createOscillator(), vg = c.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f0 * 1.3, t + L); vib.frequency.value = 13; vg.gain.value = f0 * 0.012; vib.connect(vg).connect(o.frequency); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.06); g.gain.setValueAtTime(v, t + L - 0.2); g.gain.exponentialRampToValueAtTime(0.0001, t + L); o.connect(g).connect(out); o.start(t); vib.start(t); o.stop(t + L + 0.05); vib.stop(t + L + 0.05); }
        hiss(t, L, 5200, 0.9, 0.22, 'bandpass', 0.05);
        for (let i = 0; i < 18; i++) hiss(t + Math.random() * L, 0.02, 2000 + Math.random() * 5000, 4, 0.12, 'bandpass', 0.001);
      },
      cxStab(t) {
        hiss(t, 0.18, 8000, 0.7, 0.6, 'highpass', 0.001); tone(t, 'sine', 80, 22, 1.3, 0.95); tone(t, 'square', 1100, 110, 0.22, 0.14);
        hiss(t, 0.6, 1500, 0.6, 0.45, 'lowpass', 0.002, 120);
        for (let i = 0; i < 10; i++) tone(t + 0.02 + Math.random() * 0.25, 'sine', 2600 + Math.random() * 4200, 2200, 0.08, 0.04);   // the lens shattering
        // the light pouring out: a bright chord swelling up
        [740, 932, 1109, 1480].forEach((f, i) => tone(t + 0.08, 'sine', f, f, 1.4, 0.035 - i * 0.005, 0.5));
      },
      cxCrack(t) {
        for (let i = 0; i < 26; i++) { const w = Math.pow(Math.random(), 0.7) * 1.8; hiss(t + w, 0.02 + Math.random() * 0.03, 900 + Math.random() * 3500, 5, 0.08 + Math.random() * 0.1, 'bandpass', 0.001); }
        const s = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(); s.type = 'sawtooth'; s.frequency.setValueAtTime(62, t); s.frequency.linearRampToValueAtTime(47, t + 1.8);
        f.type = 'bandpass'; f.Q.value = 5; f.frequency.setValueAtTime(240, t); f.frequency.linearRampToValueAtTime(170, t + 1.8); env(g, t, 0.4, 0.3, 1.5); s.connect(f).connect(g).connect(out); s.start(t); s.stop(t + 2);
        hiss(t + 0.2, 1.4, 6500, 1.5, 0.05, 'bandpass', 0.6);
      },
      cxBreak(t, i = 0) {
        const k = 1 - (i % 4) * 0.1;
        hiss(t, 0.05, 3500 * k, 1, 0.4, 'bandpass', 0.001); tone(t, 'square', 420 * k, 90, 0.1, 0.13);
        tone(t, 'sine', 110 * k, 38, 0.5, 0.6); hiss(t + 0.01, 0.5, 1300, 0.6, 0.35, 'lowpass', 0.002, 150);
        for (let j = 0; j < 5; j++) tone(t + 0.08 + j * 0.05 + Math.random() * 0.05, 'triangle', 800 + Math.random() * 1800, 600, 0.05, 0.035);
      },
      cxBoom(t) {
        tone(t, 'sine', 58, 17, 2.8, 1.0); hiss(t, 2.6, 2200, 0.4, 0.7, 'lowpass', 0.002, 50); hiss(t, 0.5, 7500, 0.6, 0.35, 'highpass', 0.001);
        tone(t, 'square', 160, 38, 0.35, 0.2); hiss(t + 0.03, 1.2, 3000, 0.7, 0.3, 'bandpass', 0.01, 500);
        // the machine shutting down: a stepped digital fall
        for (let i = 0; i < 12; i++) tone(t + 0.1 + i * 0.07, 'square', 1400 * Math.pow(0.78, i), 1400 * Math.pow(0.78, i) * 0.9, 0.06, 0.04);
        for (let i = 0; i < 14; i++) hiss(t + 0.3 + Math.random() * 2, 0.05, 2500 + Math.random() * 4000, 2, 0.1, 'bandpass', 0.002);
      },
      // the finale score's parts (sb-compiler.js asks for them by beat): see cxScore below
      cxMus(t, part) { if (score && part) score.to(part, t); },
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
      // Sovereign Protocol's own set (3 Dec 2026, Gid: "fix the audio with proper bgm and sound effects"): a knight made of
      // code, so his metal rings with a digital edge (inharmonic partials plus square blips) and his voice is a gated saw.
      // An optional k scales a voice down for the smaller moments (0 to 1.4)
      svSwing(t, k) { k = k == null ? 1 : k; const v = vary(); hiss(t, 0.22, 700, 1.1, 0.42 * k, 'bandpass', 0.07, 4800); hiss(t + 0.05, 0.16, 5200, 0.8, 0.14 * k, 'highpass', 0.02);
        tone(t + 0.04, 'sawtooth', 1900 * v, 420, 0.16, 0.05 * k, 0.03); tone(t + 0.12, 'square', 2400 * v, 2400 * v, 0.03, 0.03 * k); },
      svClang(t, k) { k = k == null ? 1 : k; const f = 520 * vary(); [[1, 0.9, 0.2], [2.76, 0.6, 0.11], [5.4, 0.35, 0.06], [8.9, 0.2, 0.03]].forEach(([r, d, v]) => tone(t, r < 2 ? 'triangle' : 'sine', f * r, f * r * 0.985, d * (0.6 + 0.4 * k), v * k));
        hiss(t, 0.12, 5200, 0.9, 0.34 * k, 'bandpass', 0.001, 1800); tone(t, 'sine', 95, 38, 0.32, 0.5 * k);
        [0.03, 0.07, 0.12].forEach((w, i) => tone(t + w, 'square', 3200 - i * 700, 3000 - i * 700, 0.02, 0.035 * k)); },
      svHit(t, k) { k = k == null ? 1 : k; tone(t, 'sine', 72, 26, 0.6, 0.8 * k); hiss(t, 0.45, 2400, 0.6, 0.5 * k, 'lowpass', 0.002, 150); tone(t, 'square', 320, 70, 0.14, 0.16 * k);
        for (let i = 0; i < 5; i++) hiss(t + 0.02 + i * 0.03, 0.04, 2200 + i * 600, 2, 0.16 * k, 'bandpass', 0.001); },
      svLeap(t) { hiss(t, 0.9, 260, 0.8, 0.36, 'bandpass', 0.55, 2600); hiss(t + 0.3, 0.6, 3000, 0.7, 0.12, 'highpass', 0.3);
        tone(t, 'sawtooth', 55, 118, 0.95, 0.12, 0.7); tone(t, 'sawtooth', 56.5, 121, 0.95, 0.1, 0.7); },
      svRoar(t, k) { k = k == null ? 1 : k; const f = c.createBiquadFilter(), g = c.createGain(), gate = c.createGain(), lfo = c.createOscillator(), lg = c.createGain();
        f.type = 'bandpass'; f.Q.value = 2.6; f.frequency.setValueAtTime(320, t); f.frequency.exponentialRampToValueAtTime(1300, t + 0.6); f.frequency.exponentialRampToValueAtTime(330, t + 2.0);
        lfo.type = 'square'; lfo.frequency.setValueAtTime(24, t); lfo.frequency.linearRampToValueAtTime(15, t + 2); lg.gain.value = 0.45; gate.gain.value = 0.55; lfo.connect(lg).connect(gate.gain);
        env(g, t, 0.2, 0.42 * k, 1.9); f.connect(gate).connect(g).connect(out);
        for (const [a2, b2] of [[73.4, 49], [74.6, 49.8], [110, 73.4]]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(a2, t); o.frequency.exponentialRampToValueAtTime(b2, t + 2.1); o.connect(f); o.start(t); o.stop(t + 2.3); }
        lfo.start(t); lfo.stop(t + 2.3); tone(t, 'sine', 49, 31, 2.0, 0.42 * k, 0.15); hiss(t, 1.6, 1000, 0.6, 0.18 * k, 'lowpass', 0.25, 220); },
      svWake(t) { const f = c.createBiquadFilter(), g = c.createGain(); f.type = 'lowpass'; f.Q.value = 5; f.frequency.setValueAtTime(140, t); f.frequency.exponentialRampToValueAtTime(2600, t + 0.9); env(g, t, 0.8, 0.22, 0.5); f.connect(g).connect(out);
        for (const [a2, b2] of [[36.7, 146.8], [37.2, 148.5]]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(a2, t); o.frequency.exponentialRampToValueAtTime(b2, t + 0.9); o.connect(f); o.start(t); o.stop(t + 1.4); }
        chord(t + 0.85, [293.7, 349.2, 440, 554.4], 'triangle', 1.1, 0.07, 0.05); hiss(t + 0.85, 0.5, 6000, 1, 0.08, 'highpass'); tone(t + 0.85, 'sine', 73, 36, 0.8, 0.5); },
      svDie(t) { const f = c.createBiquadFilter(), g = c.createGain(); f.type = 'lowpass'; f.frequency.setValueAtTime(1400, t); f.frequency.exponentialRampToValueAtTime(140, t + 2.8); env(g, t, 0.1, 0.36, 2.8); f.connect(g).connect(out);
        for (const [a2, b2] of [[110, 24], [111.5, 24.5], [165, 36]]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(a2, t); o.frequency.exponentialRampToValueAtTime(b2, t + 3); o.connect(f); o.start(t); o.stop(t + 3.1); }
        // the glitch as he shuts down: blips stepping down and spreading out
        let w = 0.15, gap = 0.05; for (let i = 0; i < 16; i++) { tone(t + w, 'square', 1800 * Math.pow(0.9, i), 1700 * Math.pow(0.9, i), 0.03, 0.05); w += gap; gap *= 1.16; }
        tone(t + 2.6, 'sine', 64, 28, 0.9, 0.55); hiss(t + 2.6, 0.6, 900, 0.6, 0.3, 'lowpass', 0.002, 120); },
      svCharge(t, ms = 2000) { const len = Math.min(2.6, ms / 1000); tone(t, 'sawtooth', 55, 110, len, 0.12, len * 0.85); tone(t, 'sawtooth', 55.8, 111.6, len, 0.1, len * 0.85); hiss(t, len, 300, 0.8, 0.16, 'bandpass', len * 0.8, 3000);
        let w = 0.05, gap = 0.28; while (w < len - 0.05) { tone(t + w, 'square', 880, 880, 0.035, 0.03 + 0.05 * w / len); w += gap; gap = Math.max(0.06, gap * 0.8); } },
      svGrind(t) { const v = vary(); hiss(t, 0.1, 2700 * v, 3, 0.55, 'bandpass', 0.004); hiss(t, 0.08, 6500 * v, 1, 0.12, 'highpass', 0.002); tone(t, 'triangle', 980 * v, 940 * v, 0.07, 0.07); },
      svSpin(t, len = 1) { for (let i = 0, w = 0; w < len; i++) { hiss(t + w, 0.08, 900 + 500 * Math.sin(i), 1.4, 0.2 * (1 - 0.6 * w / len), 'bandpass', 0.03); w += 0.1 + 0.03 * i / 8; } },
      svCatch(t) { tone(t, 'triangle', 780 * vary(), 770, 0.35, 0.12); tone(t, 'sine', 2150, 2100, 0.2, 0.05); hiss(t, 0.05, 5200, 1, 0.2, 'bandpass', 0.001); tone(t, 'sine', 120, 60, 0.18, 0.35); tone(t + 0.06, 'square', 1760, 1760, 0.04, 0.03); },
      svPanel(t) { tone(t, 'sawtooth', 110, 220, 0.4, 0.06, 0.3); tone(t, 'sine', 880, 1320, 0.35, 0.04, 0.25); hiss(t, 0.4, 1500, 1.2, 0.06, 'bandpass', 0.3, 3800); },
      svZap(t) { const v = vary(); tone(t, 'square', 1500 * v, 300, 0.12, 0.13); hiss(t, 0.16, 3500, 0.9, 0.45, 'bandpass', 0.005, 900); tone(t, 'sine', 190, 90, 0.12, 0.2); },
      svPortal(t) { hiss(t, 0.5, 4500, 1.5, 0.12, 'bandpass', 0.25, 1200); tone(t, 'sine', 330, 660, 0.45, 0.06, 0.3); tone(t, 'sine', 334, 668, 0.45, 0.05, 0.3); tone(t + 0.2, 'triangle', 1320, 1320, 0.25, 0.03); },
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
      // the Kernel Hydra's finale (30 Nov 2026, Gid: "a proper cinematic finale ... the story of a tough fight, then
      // suspense ... then a big release on the kill, then a victory resolution under the summary card"). m holds the real
      // seconds of each beat from the last key (sb-scene.js works them out from the script, slow motion and freezes
      // counted), so every section turns on its beat:
      //   the fight    0 to the blade: E minor, low strings driving in eighths, taiko, brass stabs, hits on the blast and
      //                the tackle; the blast's slow motion muffles it
      //   suspense     the blade to the cut: the drums stop, a low E pedal swells, high strings tremble a semitone apart, a
      //                heartbeat that quickens and a riser into the cut; silence for the cut-in, then one high note held
      //   the slide    strings sliding down while a roll builds, a breath of silence, then
      //   the release  the kill: a C major tutti with a crash, D major, and G major as the celebration starts
      //   victory      a G major theme in brass over strings and timpani, about 12 s, ending on a held chord
      finHydra(t, m) {
        const O = out, M = n => 440 * Math.pow(2, (n - 69) / 12);
        const at = k => t + (m[k] != null ? m[k] : 0);
        const bus = (f0 = 9000) => { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = f0; f.Q.value = 0.5; const g = c.createGain(); f.connect(g).connect(O); return { f, g, in: f }; };
        // one held voice: oscillators (detuned saws for strings and brass, sine or triangle for the rest) through a
        // lowpass with its own envelope, then an attack, sustain and release envelope
        function note(dst, t0, f, len, v, o = {}) {
          const type = o.type || 'sawtooth', a = o.a ?? 0.02, r = o.r ?? 0.12, det = o.det ?? 7;
          const g = c.createGain(), fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.Q.value = o.q ?? 0.8;
          const cut = o.cut ?? 2400;
          fl.frequency.setValueAtTime(o.cut0 ?? cut, t0); fl.frequency.linearRampToValueAtTime(cut, t0 + Math.max(0.01, o.ca ?? a * 2));
          if (o.cut1) fl.frequency.exponentialRampToValueAtTime(o.cut1, t0 + len);
          g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(v, t0 + a);
          if (o.dec) g.gain.setTargetAtTime(v * (o.sus ?? 0.5), t0 + a, o.dec);
          g.gain.setValueAtTime(o.dec ? v * (o.sus ?? 0.5) : v, Math.max(t0 + a, t0 + len - r)); g.gain.linearRampToValueAtTime(0.0001, t0 + len);
          fl.connect(g).connect(dst.in || dst);
          const n = type === 'sawtooth' || type === 'square' ? (o.voices || 2) : 1;
          for (let i = 0; i < n; i++) {
            const os = c.createOscillator(); os.type = type; os.frequency.setValueAtTime(f, t0);
            if (o.f1) os.frequency.exponentialRampToValueAtTime(o.f1, t0 + len);
            os.detune.value = n > 1 ? (i / (n - 1) - 0.5) * 2 * det : 0;
            if (o.vib) { const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = 5.2; lg.gain.setValueAtTime(0, t0); lg.gain.linearRampToValueAtTime(f * 0.006, t0 + Math.min(len, 0.5)); l.connect(lg).connect(os.frequency); l.start(t0); l.stop(t0 + len + 0.05); }
            os.connect(fl); os.start(t0); os.stop(t0 + len + 0.05);
          }
          return g;
        }
        const chordN = (dst, t0, notes, len, v, o) => notes.forEach(n => note(dst, t0, M(n), len, v / Math.sqrt(notes.length), o));
        function drum(dst, t0, f, v, len = 0.45) {
          const os = c.createOscillator(), g = c.createGain(); os.type = 'sine'; os.frequency.setValueAtTime(f, t0); os.frequency.exponentialRampToValueAtTime(f * 0.42, t0 + len);
          g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(v, t0 + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t0 + len);
          os.connect(g).connect(dst.in || dst); os.start(t0); os.stop(t0 + len + 0.05);
          const nz = noise(0.12), nf = c.createBiquadFilter(), ng = c.createGain(); nf.type = 'bandpass'; nf.frequency.value = f * 6; nf.Q.value = 0.8;
          ng.gain.setValueAtTime(0.0001, t0); ng.gain.exponentialRampToValueAtTime(v * 0.35, t0 + 0.002); ng.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.1);
          nz.connect(nf).connect(ng).connect(dst.in || dst); nz.start(t0); nz.stop(t0 + 0.13);
        }
        function wash(dst, t0, len, v, f0, f1, type = 'highpass', a = 0.005) {
          const nz = noise(len + a + 0.05), nf = c.createBiquadFilter(), ng = c.createGain(); nf.type = type; nf.frequency.setValueAtTime(f0, t0); if (f1) nf.frequency.exponentialRampToValueAtTime(f1, t0 + a + len); nf.Q.value = 0.6;
          ng.gain.setValueAtTime(0.0001, t0); ng.gain.exponentialRampToValueAtTime(v, t0 + a); ng.gain.exponentialRampToValueAtTime(0.0001, t0 + a + len);
          nz.connect(nf).connect(ng).connect(dst.in || dst); nz.start(t0); nz.stop(t0 + a + len + 0.05);
        }
        const crash = (dst, t0, v, len = 2.4) => { wash(dst, t0, len, v, 4200, 2500); wash(dst, t0, 0.5, v * 0.7, 9000); };
        const hit = (dst, t0, notes, v) => { chordN(dst, t0, notes, 0.9, v, { a: 0.006, dec: 0.12, sus: 0.25, r: 0.4, cut: 3600, cut1: 700 }); drum(dst, t0, 70, v * 1.6, 0.9); crash(dst, t0, v * 0.35, 1.4); };

        // ---------- the fight: 0 to the blade ----------
        const A = bus(5200), aEnd = at('blade');
        A.g.gain.setValueAtTime(1, t); A.g.gain.setValueAtTime(1, aEnd - 0.05); A.g.gain.linearRampToValueAtTime(0.0001, aEnd + 0.08);
        // the blast's slow motion muffles the fight, the tackle opens it back up
        if (m.blastHit != null) { A.f.frequency.setValueAtTime(5200, at('blastHit')); A.f.frequency.exponentialRampToValueAtTime(700, at('blastHit') + 0.12); A.f.frequency.setValueAtTime(700, at('blastBreak') + 0.4); A.f.frequency.exponentialRampToValueAtTime(5200, (m.tackleGo != null ? at('tackleGo') : at('blastBreak') + 1.2)); }
        const B8 = 60 / 136 / 2;   // an eighth at 136 bpm
        const roots = [40, 36, 38, 35];   // E, C, D, B: the bars of the fight
        const triads = { 40: [52, 55, 59], 36: [48, 52, 55], 38: [50, 54, 57], 35: [47, 51, 54] };
        for (let i = 0, w = 0; t + w < aEnd - 0.02; i++, w += B8) {
          const bar = Math.floor(i / 8) % 4, r = roots[bar], st = i % 8;
          // low strings: root, root, octave, root ... the push on the last two
          const pat = [0, 0, 12, 0, 0, 12, 7, 12][st];
          note(A, t + w, M(r + pat), B8 * 0.9, 0.16, { a: 0.008, r: 0.05, cut: 1400, cut0: 2600, ca: 0.06, det: 9 });
          if (st === 0 || st === 3 || st === 4 || (st === 6 && bar % 2)) drum(A, t + w, st === 0 ? 88 : 110, st === 0 ? 0.55 : 0.34, 0.4);
          if (st % 2 === 1) wash(A, t + w, 0.05, 0.05, 7000);
          if (st === 0 || st === 3) chordN(A, t + w, triads[r], st ? B8 * 1.6 : B8 * 2.6, 0.16, { a: 0.01, dec: 0.08, sus: 0.4, r: 0.08, cut: 3000, cut1: 900, det: 12, voices: 3 });
        }
        if (m.blastHit != null) hit(A, at('blastHit'), [40, 52, 55, 59, 64], 0.5);
        if (m.tackleHit != null) hit(A, at('tackleHit'), [36, 48, 52, 55, 60], 0.42);

        // ---------- suspense: the blade to the cut ----------
        const Bb = bus(2600), bS = aEnd, bEnd = m.cutHit != null ? at('cutHit') : bS + 2.6;
        // the cut-in is silent: the suspense stops dead under it
        Bb.g.gain.setValueAtTime(1, bS); Bb.g.gain.setValueAtTime(1, bEnd - 0.03); Bb.g.gain.linearRampToValueAtTime(0.0001, bEnd);
        const bl = bEnd - bS + 0.05;
        hit(Bb, bS, [40, 47, 52, 55], 0.34);
        note(Bb, bS, M(28), bl, 0.2, { a: 1.2, cut: 300, cut1: 900, det: 5 });                    // the low E pedal swelling
        note(Bb, bS, M(40), bl, 0.12, { a: 1.6, cut: 500, cut1: 2200, det: 9, voices: 3 });
        note(Bb, bS, M(28) / 2, bl, 0.22, { type: 'sine', a: 1.4 });
        // high strings trembling a semitone apart (B and C), the tremble quickening
        for (const n of [71, 72]) {
          const g = note(Bb, bS + 0.3, M(n), bl - 0.3, 0.05, { a: 1.0, cut: 5000, det: 10, voices: 3 });
          const l = c.createOscillator(), lg = c.createGain(); l.frequency.setValueAtTime(7, bS); l.frequency.linearRampToValueAtTime(16, bEnd); lg.gain.value = 0.03; l.connect(lg).connect(g.gain); l.start(bS); l.stop(bEnd + 0.1);
        }
        // a heartbeat that quickens into the cut
        for (let w = bS + 0.5, gap = 0.78; w < bEnd - 0.2; w += gap, gap = Math.max(0.3, gap * 0.9)) { drum(Bb, w, 62, 0.42, 0.35); drum(Bb, w + 0.17, 58, 0.26, 0.3); }
        // the riser: from the lunge to the cut, a swell of noise and a climbing tone
        const rS = m.lunge != null ? at('lunge') : bS + 0.8;
        wash(Bb, rS, bEnd - rS, 0.16, 500, 7000, 'bandpass', bEnd - rS - 0.05);
        note(Bb, rS, M(52), bEnd - rS, 0.08, { a: bEnd - rS - 0.05, f1: M(76), cut: 3000, det: 14, voices: 3 });
        // the held beat after the cut: one high note and its fifth, glassy, over a low rumble
        const hS = bEnd + 0.42, hEnd = m.slide != null ? at('slide') + 0.4 : hS + 2;
        const H = bus(8000);
        note(H, hS, M(88), hEnd - hS, 0.05, { type: 'sine', a: 0.05, r: 0.6 });
        note(H, hS, M(95), hEnd - hS, 0.025, { type: 'sine', a: 0.3, r: 0.6 });
        note(H, hS, M(28), hEnd - hS + 0.5, 0.12, { type: 'triangle', a: 0.4, r: 0.6 });

        // ---------- the slide: strings sliding down, a roll building, a breath, then the kill ----------
        const sS = m.slide != null ? at('slide') : hEnd, K0 = m.boom != null ? at('boom') : sS + 3.2;
        const Sb = bus(4000);
        Sb.g.gain.setValueAtTime(1, sS); Sb.g.gain.setValueAtTime(1, K0 - 0.3); Sb.g.gain.linearRampToValueAtTime(0.0001, K0 - 0.22);
        chordN(Sb, sS, [52, 59, 64], K0 - sS, 0.2, { a: 0.6, f1: M(47), cut: 1800, det: 10, voices: 3, r: 0.1 });
        note(Sb, sS, M(28), K0 - sS, 0.18, { a: 0.4, cut: 400, det: 6, r: 0.1 });
        for (let w = sS + 0.8, gap = 0.2; w < K0 - 0.32; w += gap, gap = Math.max(0.05, gap * 0.93)) { const k = (w - sS) / (K0 - sS); drum(Sb, w, 150, 0.06 + 0.3 * k * k, 0.12); }
        wash(Sb, K0 - 1.6, 1.3, 0.14, 1200, 9000, 'bandpass', 1.25);

        // ---------- the release on the kill: C major, D major, then G major as the celebration starts ----------
        const R = bus(7000), cel = m.cel != null ? at('cel') : K0 + 1.5, step2 = K0 + (cel - K0) * 0.55;
        R.g.gain.value = 1.6;
        drum(R, K0, 55, 1.0, 1.6); drum(R, K0, 82, 0.6, 1.0); crash(R, K0, 0.32, 3.2);
        chordN(R, K0, [36, 48, 55, 60, 64, 67, 72], step2 - K0 + 0.15, 0.62, { a: 0.012, dec: 0.5, sus: 0.6, r: 0.15, cut: 4200, cut1: 1800, det: 10, voices: 3 });
        note(R, K0, M(24), step2 - K0 + 0.15, 0.3, { type: 'sine', a: 0.01, r: 0.15 });
        chordN(R, step2, [38, 50, 57, 62, 66, 69, 74], cel - step2 + 0.15, 0.55, { a: 0.05, r: 0.12, cut: 4000, det: 10, voices: 3 });
        note(R, step2, M(26), cel - step2 + 0.15, 0.26, { type: 'sine', a: 0.03, r: 0.12 });
        drum(R, step2, 82, 0.5, 0.6);
        for (let i = 0; i < 6; i++) drum(R, cel - 0.36 + i * 0.06, 120 + i * 6, 0.18 + i * 0.05, 0.12);

        // ---------- victory: a G major theme under the celebration and the summary card ----------
        const Vb = bus(6500), Q4 = 60 / 104, V0 = cel, VL = Q4 * 26;
        // louder than the action under it: nothing else plays under the card
        Vb.g.gain.setValueAtTime(1.5, V0); Vb.g.gain.setValueAtTime(1.5, V0 + VL - 3); Vb.g.gain.linearRampToValueAtTime(0.0001, V0 + VL);
        drum(Vb, V0, 55, 0.95, 1.4); crash(Vb, V0, 0.3, 3.4);
        // the chords under the theme, a bar each: G, C, G/B, D, Em, C, D, G
        const prog = [[43, [55, 59, 62, 67]], [36, [55, 60, 64, 67]], [35, [55, 59, 62, 67]], [38, [54, 57, 62, 66]], [40, [55, 59, 64, 67]], [36, [55, 60, 64, 67]], [38, [54, 57, 62, 69]], [43, [55, 59, 62, 67, 71]]];
        const lastBar = prog.length - 1;
        prog.forEach(([r, ch], i) => {
          const b0 = V0 + i * Q4 * 3, bl2 = i === lastBar ? VL - i * Q4 * 3 : Q4 * 3 + 0.08;
          chordN(Vb, b0, ch, bl2, 0.28, { a: 0.25, r: i === lastBar ? 2.5 : 0.15, cut: 2600, det: 12, voices: 3 });
          note(Vb, b0, M(r), bl2, 0.2, { a: 0.04, cut: 900, det: 6, r: i === lastBar ? 2.5 : 0.1 });
          note(Vb, b0, M(r - 12), bl2, 0.2, { type: 'sine', a: 0.04, r: i === lastBar ? 2.5 : 0.1 });
          if (i < lastBar) { drum(Vb, b0, 66, 0.45, 0.6); drum(Vb, b0 + Q4 * 2, 88, 0.24, 0.35); drum(Vb, b0 + Q4 * 2.5, 88, 0.2, 0.3); }
          // strings running up in eighths over each bar
          if (i < lastBar) for (let k = 0; k < 6; k++) note(Vb, b0 + k * Q4 / 2, M(ch[k % ch.length] + 12), Q4 * 0.45, 0.045, { a: 0.01, r: 0.06, cut: 3800, det: 8 });
        });
        // the theme in brass: three beats a bar, [beat, midi, beats]
        const theme = [[0, 67, 1], [1, 71, 1], [2, 74, 1], [3, 79, 2], [5, 76, 1], [6, 74, 1.5], [7.5, 71, 0.5], [8, 74, 1], [9, 78, 2], [11, 74, 1],
          [12, 76, 1], [13, 79, 1], [14, 83, 1], [15, 84, 2], [17, 81, 1], [18, 79, 1], [19, 78, 1], [20, 81, 1], [21, 86, 4.5]];
        for (const [b2, n, d] of theme) {
          const t0 = V0 + 0.05 + b2 * Q4, len = d * Q4 * (d >= 4 ? 1 : 0.92);
          note(Vb, t0, M(n), len, 0.2, { a: 0.03, dec: 0.25, sus: 0.7, r: d >= 4 ? 1.8 : 0.08, cut: 2600, cut0: 900, ca: 0.08, det: 6, voices: 3, vib: d >= 2 });
          note(Vb, t0, M(n - 12), len, 0.09, { type: 'square', a: 0.03, r: d >= 4 ? 1.8 : 0.08, cut: 1500, det: 4 });
        }
        // bells on the big notes
        for (const b2 of [3, 9, 15, 21]) { note(Vb, V0 + 0.05 + b2 * Q4, M(91), 1.6, 0.04, { type: 'sine', a: 0.003, dec: 0.3, sus: 0.1, r: 1 }); note(Vb, V0 + 0.05 + b2 * Q4, M(98), 1.2, 0.02, { type: 'sine', a: 0.003, dec: 0.2, sus: 0.1, r: 0.8 }); }
        return V0 + VL - t;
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
  // ---------- the Compiler's finale score (30 Nov 2026) ----------
  // Gid: "better music: a cinematic finale cue ... from fight tension to suspense through the charge-up, a release on the
  // stab and explosion, and a victory resolution under the summary card". Made in code, 132 bpm in F# minor like the
  // Compiler's own theme, digital and glitchy (a bit-crushed arpeggio, stuttering hats, stepped blips) but big (detuned
  // saw chords, a sub, a choir-like pad). It follows the finisher's beats (sb-compiler.js plays 'cxMus' with a part name):
  //   fight    from the last key: the battle's drive, kick, snare, stuttering hats, bass on i bII i VI, the crushed arpeggio
  //   charge   the drums drop out: a held low drone with its tritone, a heartbeat and a clock that speed up, a riser
  //   leap     a snare roll into 32nds, the riser peaking over an E chord on an F# pedal
  //   stab     a cut to silence, then a huge F# minor hit and a ringing high pad (the release)
  //   pose     the calm: a slow pulse under the pad, a soft clock
  //   break    toms, stutters and a riser building again
  //   boom     the explosion: a bigger hit, then the full groove over i VI VII
  //   victory  under the celebration and the card: D, E, then F# major with bells, and it fades out
  // Each part plays on its own gain, scheduled a little ahead, so a change of part cuts the old one cleanly. Peaks are
  // checked in the offline render of the whole finisher (tools/superboss/sb_audio.py).
  function cxScore(c, dest) {
    const BPM = 132, B = 60 / BPM, S = B / 4;
    const mf = m => 440 * Math.pow(2, (m - 69) / 12);
    const nb = {};
    function noise(len) { const k = Math.ceil(len * 10) / 10; if (!nb[k]) { const b = c.createBuffer(1, Math.ceil(c.sampleRate * k), c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; nb[k] = b; } const s = c.createBufferSource(); s.buffer = nb[k]; return s; }
    // the crusher: a stepped wave shaper (16 levels) that gives the arpeggio and the blips their digital grit
    const crush = c.createWaveShaper(); { const n = 1024, cv = new Float32Array(n); for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; cv[i] = Math.round(x * 8) / 8; } crush.curve = cv; }
    const crushIn = c.createGain(); crushIn.gain.value = 0.9; const crushOut = c.createGain(); crushOut.gain.value = 0.55;
    crushIn.connect(crush).connect(crushOut);
    let cur = null, timer = 0, stopped = false;
    const parts = {};
    function env(g, t, a, v, d) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, v), t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
    function osc(o, type, f0, f1, t, len, v, a = 0.004, filt) {
      const s = c.createOscillator(), g = c.createGain(); s.type = type; s.frequency.setValueAtTime(f0, t); if (f1 !== f0) s.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + a + len);
      env(g, t, a, v, len); if (filt) { s.connect(filt); filt.connect(g); } else s.connect(g); g.connect(o); s.start(t); s.stop(t + a + len + 0.05); return s;
    }
    function nz(o, t, len, f, q, v, type = 'bandpass', a = 0.002, f1) {
      const n = noise(len + a + 0.05), fl = c.createBiquadFilter(), g = c.createGain(); fl.type = type; fl.Q.value = q; fl.frequency.setValueAtTime(f, t); if (f1) fl.frequency.exponentialRampToValueAtTime(f1, t + a + len);
      env(g, t, a, v, len); n.connect(fl).connect(g).connect(o); n.start(t); n.stop(t + a + len + 0.05);
    }
    // the kit and the instruments, each into a part's gain o
    const kick = (o, t, v = 0.5) => { osc(o, 'sine', 150, 42, t, 0.32, v); osc(o, 'square', 900, 200, t, 0.012, v * 0.12); };
    const snare = (o, t, v = 0.28) => { nz(o, t, 0.16, 1900, 0.7, v); osc(o, 'triangle', 230, 170, t, 0.08, v * 0.5); };
    const hat = (o, t, v = 0.06) => nz(o, t, 0.035, 9000, 0.8, v, 'highpass');
    const tom = (o, t, f, v = 0.3) => { osc(o, 'sine', f * 1.6, f, t, 0.22, v); nz(o, t, 0.05, f * 6, 1, v * 0.3); };
    const crash = (o, t, v = 0.12) => nz(o, t, 1.6, 6000, 0.4, v, 'highpass', 0.004);
    function bass(o, t, m, len, v = 0.16) {
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 5; f.frequency.setValueAtTime(1400, t); f.frequency.exponentialRampToValueAtTime(220, t + len);
      osc(o, 'sawtooth', mf(m), mf(m), t, len, v, 0.004, f); osc(o, 'sine', mf(m - 12), mf(m - 12), t, len, v * 0.9);
    }
    // the arpeggio: a square through the crusher; now and then it glitches (a repeat, an octave jump, a pitch drop)
    let lastArp = 0;
    function arp(o, t, m, v = 0.07) {
      let mm = m, r = Math.random();
      if (r < 0.1) mm = lastArp || m; else if (r < 0.16) mm = m + 12;
      lastArp = mm;
      const g = c.createGain(); g.gain.value = 1; g.connect(crushIn); crushOut.connect(o);
      osc(g, 'square', mf(mm), r > 0.94 ? mf(mm - 7) : mf(mm), t, S * 0.8, v);
    }
    function pad(o, t, ms, len, v = 0.03, bright = 1200) {
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 1; f.frequency.setValueAtTime(bright * 0.4, t); f.frequency.exponentialRampToValueAtTime(bright, t + len * 0.5); f.connect(o);
      for (const m of ms) for (const d of [-7, 7]) { const s = c.createOscillator(), g = c.createGain(); s.type = 'sawtooth'; s.frequency.value = mf(m); s.detune.value = d;
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + Math.min(0.6, len * 0.3)); g.gain.setValueAtTime(v, t + len * 0.75); g.gain.exponentialRampToValueAtTime(0.0001, t + len); s.connect(g).connect(f); s.start(t); s.stop(t + len + 0.05); }
    }
    function hit(o, t, ms, v = 0.05) {
      // a big chord hit: stacked detuned saws through a falling filter, a sub drop and a burst of noise
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 0.7; f.frequency.setValueAtTime(9000, t); f.frequency.exponentialRampToValueAtTime(500, t + 2); f.connect(o);
      for (const m of ms) for (const d of [-12, 0, 12]) { const s = c.createOscillator(), g = c.createGain(); s.type = 'sawtooth'; s.frequency.value = mf(m); s.detune.value = d; env(g, t, 0.005, v, 2.2); s.connect(g).connect(f); s.start(t); s.stop(t + 2.3); }
      osc(o, 'sine', 90, 28, t, 1.6, 0.6); nz(o, t, 0.5, 2500, 0.5, 0.25, 'lowpass', 0.002, 300);
    }
    function bell(o, t, m, v = 0.05, len = 1.6) {
      // a glassy FM bell: a sine whose pitch is wobbled by another at 3.5 times its frequency
      const car = c.createOscillator(), mod = c.createOscillator(), mg = c.createGain(), g = c.createGain();
      car.type = 'sine'; mod.type = 'sine'; car.frequency.value = mf(m); mod.frequency.value = mf(m) * 3.5;
      mg.gain.setValueAtTime(mf(m) * 2.2, t); mg.gain.exponentialRampToValueAtTime(1, t + len);
      mod.connect(mg).connect(car.frequency); env(g, t, 0.003, v, len); car.connect(g).connect(o); car.start(t); mod.start(t); car.stop(t + len + 0.05); mod.stop(t + len + 0.05);
    }
    const blip = (o, t, v = 0.03) => { const g = c.createGain(); g.connect(crushIn); crushOut.connect(o); osc(g, 'square', 400 + Math.random() * 2400, 200 + Math.random() * 600, t, 0.035, v); };
    // the chords: F#m G F#m D for the fight, F#m D E for the explosion; F# is midi 42 (F#2)
    const FIGHT = [[42, [66, 69, 73, 78]], [43, [67, 71, 74, 79]], [42, [66, 69, 73, 78]], [38, [62, 66, 69, 74]]];
    const BOOMC = [[42, [54, 61, 66, 69]], [38, [50, 57, 62, 66]], [40, [52, 59, 64, 68]], [42, [54, 61, 66, 69]]];
    parts.fight = { step(o, i, t) {
      const s = i % 16, bar = Math.floor(i / 16) % 4, [root, ch] = FIGHT[bar];
      if (s === 0 || s === 6 || s === 8 || s === 11) kick(o, t, 0.45);
      if (s === 4 || s === 12) snare(o, t, 0.24); else if (s === 15 && Math.random() < 0.5) snare(o, t, 0.07);
      hat(o, t, s % 2 ? 0.055 : 0.03); if (s === 14 && bar % 2) { hat(o, t + S / 2, 0.05); hat(o, t + S * 0.75, 0.04); }
      if (s % 2 === 0) bass(o, t, root + (s % 4 === 2 ? 12 : 0) - 12, S * 1.8, 0.13);
      arp(o, t, ch[[0, 1, 2, 3, 2, 1][s % 6]], 0.06);
      if (s === 0 && bar === 0) pad(o, t, [ch[0] - 12, ch[1] - 12, ch[2] - 12], B * 16, 0.012, 1600);
    } };
    parts.charge = { step(o, i, t) {
      if (i === 0) {
        // the drone (F# and C, its tritone), a dark pad opening slowly, and the riser
        const L = 7;
        pad(o, t, [30, 36], L, 0.03, 500); pad(o, t + 0.3, [54, 55, 61], L, 0.012, 2200);
        osc(o, 'sine', mf(30), mf(30), t, L, 0.18, 0.4);
        nz(o, t, L, 300, 0.9, 0.06, 'bandpass', L * 0.9, 7000);
        osc(o, 'sawtooth', 110, 880, t, L, 0.018, L * 0.9);
      }
      // the heartbeat (lub-dub), every beat and then every half beat; a clock ticking in 8ths, then 16ths
      const every = i < 16 ? 4 : 2;
      if (i % every === 0) { osc(o, 'sine', 70, 38, t, 0.18, 0.4); osc(o, 'sine', 62, 34, t + S * 0.7, 0.16, 0.26); }
      if (i % (i < 12 ? 2 : 1) === 0) osc(o, 'square', 2600, 2600, t, 0.012, 0.03);
      if (Math.random() < 0.08 + i * 0.01) blip(o, t, 0.025);
    } };
    parts.leap = { step(o, i, t) {
      if (i === 0) { pad(o, t, [52, 56, 59, 64], 5, 0.016, 3000); osc(o, 'sine', mf(30), mf(30), t, 5, 0.16, 0.05); osc(o, 'sawtooth', 440, 1760, t, 3.5, 0.02, 3); nz(o, t, 3.5, 1500, 0.8, 0.08, 'bandpass', 3, 9000); }
      if (i % 4 === 0) kick(o, t, 0.42);
      const roll = i < 8 ? 1 : 2, v = 0.06 + Math.min(0.18, i * 0.008);
      for (let k = 0; k < roll; k++) snare(o, t + k * S / roll, v);
    } };
    parts.stab = { step(o, i, t) {
      if (i === 0) { hit(o, t, [42, 49, 54, 57, 61, 66], 0.05); crash(o, t, 0.12); }
      // the release holds: a wide F# minor chord that rings on over a sub, until the pose
      if (i === 1) { pad(o, t, [42, 49, 54, 57, 61, 66, 69], 3.2, 0.03, 3200); osc(o, 'sine', mf(30), mf(30), t, 3, 0.2, 0.05); }
      if (i === 3) { pad(o, t, [78, 81, 85, 90], 4.5, 0.008, 5000); bell(o, t, 78, 0.035, 2.4); bell(o, t + B, 85, 0.03, 2.4); }
    } };
    parts.pose = { step(o, i, t) {
      if (i === 0) { pad(o, t, [42, 49, 54, 57], 6, 0.022, 900); osc(o, 'sine', mf(30), mf(30), t, 6, 0.14, 0.3); }
      if (i % 8 === 0) osc(o, 'sine', 65, 36, t, 0.3, 0.32);
      if (i % 4 === 2) osc(o, 'square', 2200, 2200, t, 0.01, 0.018);
      if (i === 8 || i === 20) bell(o, t, i === 8 ? 73 : 78, 0.025, 2);
    } };
    parts.break = { step(o, i, t) {
      if (i === 0) { nz(o, t, 3, 400, 0.8, 0.09, 'bandpass', 2.6, 8000); osc(o, 'sawtooth', 220, 1320, t, 3, 0.02, 2.6); pad(o, t, [42, 49, 54, 61], 3.5, 0.016, 2400); }
      if (i % 4 === 0) kick(o, t, 0.4);
      if (i % 2 === 0) tom(o, t, 90 + i * 4, 0.16 + i * 0.004);
      if (Math.random() < 0.2 + i * 0.015) blip(o, t, 0.03);
      if (i > 16 && i % 1 === 0) snare(o, t, 0.05 + (i - 16) * 0.01);
    } };
    parts.boom = { step(o, i, t) {
      if (i === 0) { hit(o, t, [42, 49, 54, 57, 61, 66, 69], 0.055); crash(o, t, 0.16); }
      if (i < 4) return;
      const j = i - 4, s = j % 16, bar = Math.floor(j / 16) % 4, [root, ch] = BOOMC[bar];
      if (s % 4 === 0) kick(o, t, 0.45);
      if (s === 4 || s === 12) snare(o, t, 0.24);
      hat(o, t, s % 2 ? 0.05 : 0.025);
      if (s % 2 === 0) bass(o, t, root - 12 + (s % 8 === 6 ? 12 : 0), S * 1.8, 0.12);
      if (s === 0) { pad(o, t, ch, B * 4, 0.022, 3000); crash(o, t, 0.06); }
      arp(o, t, ch[[0, 2, 3, 2][s % 4]] + 12, 0.04);
    } };
    parts.victory = { len: 4.6 * 16 * 1.25, step(o, i, t) {
      // D, E, then F# major (the minor theme resolved); bells over a soft beat that thins out, then a long fade
      const VB = 20, bar = Math.floor(i / VB), s = i % VB;   // slower bars: 5 beats of 16ths
      const prog = [[38, [62, 66, 69, 74]], [40, [64, 68, 71, 76]], [42, [66, 70, 73, 78]], [42, [66, 70, 73, 78]]];
      if (bar > 3) return;
      const [root, ch] = prog[bar];
      if (s === 0) { pad(o, t, ch.map(m => m - 12), B * (bar === 3 ? 9 : 5.2), bar >= 2 ? 0.034 : 0.028, 2800); bass(o, t, root - 12, B * (bar === 3 ? 6 : 4.5), 0.13); if (bar === 2) { hit(o, t, [42, 54, 58, 61, 66, 70], 0.03); crash(o, t, 0.08); } }
      if (bar < 3 && s % 4 === 0) kick(o, t, 0.3 - bar * 0.06);
      if (bar < 3 && s % 2 === 1) hat(o, t, 0.025);
      if (s % 2 === 0 && bar < 3) bell(o, t, ch[[0, 1, 2, 3, 2][(s / 2) % 5]] + 12, 0.032, 1.2);
      if (bar === 3 && s % 4 === 0 && s < 16) bell(o, t, ch[s / 4] + 12, 0.036, 2.4);
    } };
    const IMPACT = { stab: 1, boom: 1 };
    function pump() {
      if (stopped || !cur) return;
      const ahead = c.currentTime + 0.3;
      while (cur.next < ahead) {
        if (cur.p.len && cur.i >= cur.p.len) { stop(1.5); return; }
        cur.p.step(cur.g, cur.i, cur.next);
        cur.i++; cur.next = cur.t0 + cur.i * S;
      }
      timer = setTimeout(pump, 70);
    }
    function to(name, at) {
      const p = parts[name]; if (!p || stopped) return;
      const now = Math.max(c.currentTime + 0.005, at || 0);
      // impacts land at once; other changes wait for the next 8th of the part that plays
      let ts = now;
      if (cur && !IMPACT[name]) ts = cur.t0 + Math.ceil((now - cur.t0) / (S * 2) - 1e-6) * S * 2;
      if (cur) { try { cur.g.gain.setValueAtTime(1, ts); cur.g.gain.setTargetAtTime(0, ts, IMPACT[name] ? 0.015 : 0.06); } catch (e) {} const old = cur.g; setTimeout(() => { try { old.disconnect(); } catch (e) {} }, 8000); }
      const g = c.createGain(); g.gain.value = 1; g.connect(dest);
      cur = { name, p, g, t0: ts, i: 0, next: ts };
      clearTimeout(timer); pump();
    }
    function stop(s = 0.8) {
      if (stopped) return; stopped = true; clearTimeout(timer);
      if (cur) { try { cur.g.gain.setTargetAtTime(0, c.currentTime, s / 3); } catch (e) {} }
    }
    return { to, stop, has: n => !!parts[n], part: () => (cur ? cur.name : '') };
  }
  const CUES = { compiler: cxScore };

  const GAP = { svPanel: 120, svZap: 60, svGrind: 75, svHit: 50, svClang: 50, svPortal: 150, hatch: 60, tubeDrop: 50, tubeSlam: 50, wallHit: 40, ally: 90, whoosh: 120, hit: 28, typo: 40, packetHit: 60, block: 60, stackPush: 40, stackCrash: 70, shatter: 80 };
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
      // a gentle dip under a stinger (Gid, 4 Dec 2026: the music kept going low and back as viewers' items came in)
      if (st && name !== 'count') duck(name === 'support' || name === 'chaos' ? 0.85 : 0.65, name === 'hype' || name === 'win' ? 2.4 : 1.2);
      live.set(st ? stingBus : window.WPMAudio && WPMAudio.kind && WPMAudio.kind(name) === 'voice' ? voiceBus : sfxBus, name);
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
    voiceBus.gain.setTargetAtTime(vol.sfx, t, 0.05);
    stingBus.gain.setTargetAtTime(vol.sfx * STING, t, 0.05);
  }
  function setOn(v) {
    on = v;
    if (!v) { stopMusic(0.3); if (ac && ac.state === 'running' && !window.WPMAudio) ac.suspend().catch(() => {}); }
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
