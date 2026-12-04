// Typing styles (Art, 4 Dec 2026: "a title based on playstyle"). Every typing test ends with the style the run
// showed, read from its speed, accuracy, consistency and how the speed moved second to second. The first time a
// player shows a style they earn its badge, and the profile keeps the set ('wpm-styles', this device).
// Art's list named three of them Ghost, Sentinel and Architect; those are CTRL division names, so they're
// Sniper, Metronome and Tactician here (rename in STYLES).
//
//   PlayStyle.STYLES                 [{ id, name, line, color, icon }]
//   PlayStyle.read(run)              run: { wpm, raw, acc, cons, raws, samples, ms } -> { id, why }
//   PlayStyle.earn(id)               counts it; true the first time
//   PlayStyle.earned()               { id: { n, first } }
//   PlayStyle.badge(id, size, off)   the badge as an SVG string (off: not earned yet, greyed)
//   PlayStyle.result(read, fresh)    the block on the result screen
//   PlayStyle.shelf()                every badge, for the profile
window.PlayStyle = (() => {
  const KEY = 'wpm-styles';
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // icons on a 24 x 24 grid
  const STYLES = [
    { id: 'phantom', name: 'Phantom', color: '#e6e4ff', line: 'Fast and clean at the same time.',
      icon: '<path d="M5 5l14 14M19 5 5 19M5 5h4M5 5v4M19 5h-4M19 5v4"/>' },
    { id: 'overclock', name: 'Overclock', color: '#c6ff3d', line: 'You type past your limit and let a few typos through.',
      icon: '<path d="M13 2 4 14h7l-1 8 9-12h-7l1-8z"/>' },
    { id: 'reactor', name: 'Reactor', color: '#2fffb0', line: 'You get faster the longer you type.',
      icon: '<path d="M3 19 9 12l4 3 8-9M15 6h6v6"/>' },
    { id: 'berserker', name: 'Berserker', color: '#ff6a2b', line: 'Your speed comes in bursts that hit hard.',
      icon: '<path d="M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-5 3-7 0 3 1 4 2 4 0-3 0-6 1-9z"/>' },
    { id: 'sniper', name: 'Sniper', color: '#3ee6ff', line: 'Almost nothing you type needs fixing.',
      icon: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/>' },
    { id: 'metronome', name: 'Metronome', color: '#ffd23d', line: 'Your speed barely moves from start to end.',
      icon: '<path d="M8 21h8L13 4h-2zM12 15l5-9"/>' },
    { id: 'tactician', name: 'Tactician', color: '#b48cff', line: 'You hold the speed you can control.',
      icon: '<path d="M7 21h10M8 18h8l-1-8H9zM8 10V5h2v2h1V5h2v2h1V5h2v5"/>' },
    { id: 'wildcard', name: 'Wildcard', color: '#ff5cd6', line: 'Your speed jumps around from second to second.',
      icon: '<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9" r="1.2"/><circle cx="15" cy="15" r="1.2"/><circle cx="15" cy="9" r="1.2"/><circle cx="9" cy="15" r="1.2"/>' },
  ];
  const byId = id => STYLES.find(s => s.id === id) || null;
  const avg = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);

  // The first rule that fits wins, top to bottom. Rules that need the speed over time skip short runs.
  function read(r) {
    const raws = r.raws || [], samples = r.samples || [];
    const third = Math.floor(raws.length / 3);
    const early = third ? avg(raws.slice(0, third)) : 0, late = third ? avg(raws.slice(-third)) : 0;
    const peak = samples.length ? Math.max(...samples) : 0, mean = avg(samples);
    const cons = r.cons, acc = r.acc, wpm = r.wpm, raw = r.raw;
    if (wpm >= 100 && acc >= 97 && (cons == null || cons >= 70)) return { id: 'phantom', why: `${wpm} wpm at ${acc}% accuracy.` };
    if (raws.length >= 15 && early > 10 && late >= early * 1.15) return { id: 'reactor', why: `You went from about ${Math.round(early)} to ${Math.round(late)} raw wpm.` };
    if (samples.length >= 8 && cons != null && cons < 68 && peak >= mean * 1.35) return { id: 'berserker', why: `You peaked at ${peak} wpm against ${Math.round(mean)} on average.` };
    if (acc < 93 && raw >= 60) return { id: 'overclock', why: `${raw} raw wpm at ${acc}% accuracy.` };
    if ((cons != null && cons < 50) || acc < 93) return { id: 'wildcard', why: cons != null ? `Your consistency was ${cons}%.` : `${acc}% accuracy.` };
    if (acc >= 99) return { id: 'sniper', why: `You kept ${acc}% accuracy.` };
    if (cons != null && cons >= 82) return { id: 'metronome', why: `Your consistency was ${cons}%.` };
    return { id: 'tactician', why: `${wpm} wpm at ${acc}% accuracy.` };
  }

  const load = () => { try { return TT.store.get(KEY, null) || {}; } catch (e) { return {}; } };
  function earn(id) {
    if (!byId(id)) return false;
    const s = load(), first = !s[id];
    s[id] = { n: ((s[id] && s[id].n) || 0) + 1, first: (s[id] && s[id].first) || new Date().toISOString().slice(0, 10) };
    try { TT.store.set(KEY, s); } catch (e) {}
    if (first && window.WPM && WPM.track) WPM.track('style_earn', { id });
    return first;
  }
  const earned = () => load();

  // a pointed badge with the style's mark; uid keeps gradient ids apart when several are on one page
  let uid = 0;
  function badge(id, size = 64, off = false) {
    const s = byId(id); if (!s) return '';
    const g = 'psg' + (++uid), c = off ? '#4b5257' : s.color;
    return `<svg class="ps-badge${off ? ' off' : ''}" viewBox="0 0 64 72" width="${size}" height="${Math.round(size * 72 / 64)}" aria-hidden="true">
      <defs><linearGradient id="${g}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c}" stop-opacity=".28"/><stop offset="1" stop-color="${c}" stop-opacity=".04"/></linearGradient></defs>
      <path d="M32 2 60 12v26c0 16-12 26-28 32C16 64 4 54 4 38V12z" fill="${off ? '#0d1012' : '#0b0f0d'}"/>
      <path d="M32 2 60 12v26c0 16-12 26-28 32C16 64 4 54 4 38V12z" fill="url(#${g})" stroke="${c}" stroke-width="2"/>
      <path d="M32 8 54 16v22c0 12-9 20-22 25-13-5-22-13-22-25V16z" fill="none" stroke="${c}" stroke-opacity=".35" stroke-width="1"/>
      <g transform="translate(18 18) scale(1.17)" fill="none" stroke="${c}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${off ? '<path d="M9 9a3 3 0 1 1 4 3c-1 .5-1 1-1 2M12 17.5v.5"/>' : s.icon}</g>
    </svg>`;
  }

  function result(rd, fresh) {
    const s = byId(rd.id); if (!s) return '';
    return `<div class="stat ps-res" style="--ps:${s.color}">
      <span class="label">Typing style</span>
      <div class="ps-row">${badge(s.id, 46)}<div><b class="ps-name">${esc(s.name)}</b>${fresh ? '<em class="ps-new">New badge</em>' : ''}
        <p class="ps-line">${esc(s.line)}</p><p class="ps-why">${esc(rd.why)}</p></div></div>
    </div>`;
  }

  function shelf() {
    const got = earned(), n = STYLES.filter(s => got[s.id]).length;
    return `<p class="ps-count">${n} of ${STYLES.length} earned. Your typing tests decide which one you get.</p>
      <ul class="ps-shelf">${STYLES.map(s => {
        const g = got[s.id];
        return `<li class="${g ? '' : 'off'}" style="--ps:${s.color}" title="${esc(g ? s.line : 'Not earned yet. ' + s.line)}">
          ${badge(s.id, 54, !g)}<b>${g ? esc(s.name) : '???'}</b><small>${g ? `${g.n} ${g.n === 1 ? 'run' : 'runs'}` : 'Not earned'}</small></li>`;
      }).join('')}</ul>`;
  }

  return { STYLES, read, earn, earned, badge, result, shelf };
})();
