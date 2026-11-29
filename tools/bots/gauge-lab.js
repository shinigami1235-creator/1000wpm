// Drives tools/bots/gauge.html: ?c=0,8,24 shows one gauge per combo; gaugeLab for tests.
window.gaugeLab = (() => {
  const rows = document.getElementById('rows');
  const all = [];
  function make(label) {
    const r = document.createElement('div'); r.className = 'row';
    r.innerHTML = `<p>${label}</p>`; rows.appendChild(r);
    const g = Combat.Gauge(r); all.push(g); return g;
  }
  // a combo through the real rule: n, 's' a typo, 'h' an unblocked hit
  function run(g, steps) {
    const c = Combat.Combo();
    for (const s of steps) {
      if (s === 's') c.drop(); else if (s === 'h') c.hit(); else c.set(+s);
      g.set(c.state().combo, s === 'h' ? 'hurt' : s === 's' ? 'typo' : 'word');
    }
  }
  const q = new URLSearchParams(location.search).get('c');
  if (q) for (const n of q.split(',')) { const g = make('combo ' + n); g.set(+n, 'word'); }
  return { make, run, all };
})();
