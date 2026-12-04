// The team-ups' music (js/app/combat/teamup.js): one short cue each, made from one template on CineScore's
// instruments. The call (two answering blips, yours and the helper's), a build under the setup, stabs on the small
// hits, the big hit, and a short bright tail. Each move has its own key and beats.
(() => {
  if (!window.CineScore) return;
  const C = CineScore.CUES;
  const KEYS = {   // root, third, fifth, octave up: a minor key for tension, the tail goes to its major
    D: ['D', 'F', 'A', 'F#'], E: ['E', 'G', 'B', 'G#'], F: ['F', 'Ab', 'C', 'A'], G: ['G', 'Bb', 'D', 'B'], A: ['A', 'C', 'E', 'C#'], C: ['C', 'Eb', 'G', 'E'], B: ['B', 'D', 'F#', 'D#'],
  };
  function cue(o) {
    return (I, t) => {
      const [r, m3, p5, M3] = KEYS[o.key];
      // the call: you, then the helper answers a fifth up
      I.blip(t + 0.05, [[0, r + '5', r + '5', 0.08], [0.11, p5 + '5', p5 + '5', 0.1]], { vol: 0.05, mouth: 1800, pan: -0.2 });
      I.blip(t + 0.32, [[0, p5 + '5', p5 + '5', 0.08], [0.11, r + '6', r + '6', 0.12]], { vol: 0.05, mouth: 2000, pan: 0.2 });
      I.drone(t, o.big + 0.4, r + '1', { vol: 0.05, attack: 0.8, release: 0.4, cut: 160 });
      // the build
      const [b0, b1] = o.build;
      I.pulse(t + b0, Math.max(2, Math.round((b1 - b0) / (60 / o.bpm / 2))), 60 / o.bpm / 2, [r + '2', r + '2', m3 + '2', r + '2', p5 + '1', r + '2'], { vol: 0.06, open: 1100 });
      I.riser(t + b0, b1 - b0 + 0.1, { vol: 0.08, from: 300, to: 4200 });
      I.strings(t + b0, b1 - b0, [r + '3', m3 + '3', p5 + '3'], { vol: 0.035, attack: 0.5, release: 0.1, cut: 1300, cutTo: 2800 });
      for (const w of o.whoosh || []) I.whoosh(t + w, 0.4, { vol: 0.12 });
      for (const [h, i] of (o.stabs || []).map((h, i) => [h, i])) { I.drum(t + h, { vol: 0.4, f0: 120, f1: 45, decay: 0.4 }); I.brass(t + h, 0.2, [r + '2', p5 + '2'], { vol: 0.1 + 0.02 * i, open: 1600 }); }
      for (const h of o.ticks || []) I.tink(t + h, r + '6', { vol: 0.03, decay: 0.6 });
      if (o.hush) I.hush(t + o.hush[0], o.hush[1], 0.02);
      if (o.snap) I.snap(t + o.snap, { vol: 0.4 });
      // the big hit
      const B = o.big;
      I.boom(t + B, { vol: 0.75, len: 2.0, f0: 72, f1: 28 });
      I.drum(t + B, { vol: 0.65, f0: 95, f1: 34, decay: 1.2 });
      I.brass(t + B, 1.0, [r + '1', r + '2', p5 + '2', r + '3'], { vol: 0.18, open: 2400, rise: 0.05 });
      I.choir(t + B, 1.0, [r + '4', M3 + '4', p5 + '4'], { vol: 0.035, attack: 0.04, release: 0.7 });
      I.crack(t + B, { vol: 0.2 });
      // the tail: a quick bright run up in the major, the two of you again
      const run = [r + '5', M3 + '5', p5 + '5', r + '6'];
      run.forEach((n, j) => I.bell(t + o.end + j * 0.09, n, { vol: 0.03, decay: 0.8, ratio: 2, index: 0.6, pan: j % 2 ? 0.2 : -0.2 }));
      I.strings(t + o.end, 1.2, [r + '3', M3 + '3', p5 + '3', r + '4'], { vol: 0.03, attack: 0.15, release: 0.6, cut: 2400 });
    };
  }
  const M = {
    crossfire: { key: 'D', bpm: 132, build: [1.3, 3.8], whoosh: [1.3], stabs: [3.8], big: 5.6, end: 6.5 },
    handoff: { key: 'E', bpm: 128, build: [0.9, 2.6], whoosh: [2.6, 3.4], stabs: [4.15], big: 3.3, end: 5.6 },
    uplink: { key: 'A', bpm: 120, build: [1.2, 3.55], ticks: [2.8, 3.0, 3.2], big: 3.65, end: 5.6 },
    pincer: { key: 'B', bpm: 140, build: [0.2, 1.0], whoosh: [1.0, 1.25], ticks: [1.45], hush: [2.4, 0.8], snap: 2.6, big: 3.2, end: 5.0 },
    overclock: { key: 'F', bpm: 156, build: [0.9, 1.8], snap: 1.0, whoosh: Array.from({ length: 8 }, (_, i) => 1.82 + i * 0.29), ticks: Array.from({ length: 8 }, (_, i) => 1.95 + i * 0.29), hush: [4.4, 0.45], big: 5.0, end: 5.9 },
    rally: { key: 'G', bpm: 126, build: [0.4, 1.4], stabs: [1.875, 2.8, 3.56, 4.17], whoosh: [1.4, 2.4, 3.25, 3.92, 4.98], big: 5.53, end: 6.3 },
    lockdown: { key: 'C', bpm: 124, build: [0.8, 5.2], whoosh: [0.8], big: 5.4, end: 6.2 },
    mirror: { key: 'D', bpm: 118, build: [0.6, 2.4], ticks: [2.6, 2.72, 2.84, 2.96, 3.08, 3.2, 3.32, 3.44, 3.56], stabs: [3.4], big: 4.4, end: 5.4 },
    slingshot: { key: 'E', bpm: 112, build: [1.8, 3.35], hush: [3.25, 0.15], whoosh: [3.4], big: 3.7, end: 5.4 },
    countdown: { key: 'A', bpm: 120, build: [0.4, 1.6], stabs: [1.88, 2.73, 3.58], snap: 4.1, big: 5.0, end: 5.8 },
  };
  for (const [id, o] of Object.entries(M)) C['team:' + id] = cue(o);
})();
