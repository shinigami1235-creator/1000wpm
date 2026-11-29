// The combo charge gauge (Gid, 28 Nov 2026): one segmented bar across Art's combo levels that fills
// as the combo climbs. The filled part glows in the current level's colour with a moving shimmer,
// each level's mark lights up once passed, the next one pulses as you near it, reaching a level
// flares the bar and pops its name, and a drop drains the lost part in red instead of snapping.
// Styles in css/combat.css (.cg). No game state: the mode tells it the combo.
//
//   const g = Combat.Gauge(host, { tiers });   // tiers: the fighter's own (a Ghost's come sooner)
//   g.set(combo, reason)                       // reason 'word' | 'typo' | 'wrong' | 'fizzle' | 'hurt' | ...
//   g.el, g.dispose()
window.Combat = window.Combat || {};
Combat.Gauge = function Gauge(host, opts = {}) {
  const tiers = opts.tiers || Combat.TIERS;
  const n = tiers.length - 1;   // segments: 0 -> first level, ..., last but one -> last level
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const el = document.createElement('div');
  el.className = 'cg' + (opts.compact ? ' cg-compact' : '');
  el.dataset.t = '0';
  el.setAttribute('role', 'meter');
  el.setAttribute('aria-label', 'Combo');
  el.setAttribute('aria-valuemin', '0');
  el.setAttribute('aria-valuemax', String(tiers[n].at));
  el.innerHTML = `<div class="cg-bar">
      <i class="cg-glow"></i><i class="cg-drain"></i>
      <i class="cg-fill"><i class="cg-shine"></i></i>
      <i class="cg-head"></i><i class="cg-sweep"></i>
      ${tiers.slice(1).map((T, i) => `<i class="cg-pip" style="--x:${(100 * (i + 1) / n).toFixed(3)}%;--pc:${T.color}"></i>`).join('')}
    </div>
    <ol class="cg-marks">${tiers.slice(1).map(T => `<li style="--pc:${T.color}"><b>${T.at}</b><span>${esc(T.name)}</span><small>x${T.mult}</small></li>`).join('')}</ol>`;
  host.appendChild(el);
  const $ = s => el.querySelector(s);
  const fill = $('.cg-fill'), glow = $('.cg-glow'), drain = $('.cg-drain'), head = $('.cg-head'), sweep = $('.cg-sweep');
  const pips = [...el.querySelectorAll('.cg-pip')], marks = [...el.querySelectorAll('.cg-marks li')];
  const reduce = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  const tierOf = c => { let t = 0; for (let i = 0; i <= n; i++) if (c >= tiers[i].at) t = i; return t; };
  // each level gets an equal share of the bar, so the 10 to 25 stretch reads as clearly as 100 to 200
  function pos(c) {
    const t = tierOf(c);
    if (t >= n) return 1;
    return (t + (c - tiers[t].at) / (tiers[t + 1].at - tiers[t].at)) / n;
  }
  const pct = p => (100 * p).toFixed(2) + '%';
  function restart(node, cls) { node.classList.remove(cls); void node.offsetWidth; node.classList.add(cls); }

  let combo = -1, tier = 0, dt = 0;
  function set(c, reason) {
    c = Math.max(0, c | 0);
    if (c === combo) return;
    const from = combo < 0 ? c : combo, p0 = pos(from), p = pos(c), t = tierOf(c);
    const up = combo >= 0 && t > tier, down = combo >= 0 && c < from;
    combo = c;
    el.dataset.t = t;
    const col = tiers[t].color;
    if (col) el.style.setProperty('--tc', col); else el.style.removeProperty('--tc');
    el.setAttribute('aria-valuenow', String(c));
    el.setAttribute('aria-valuetext', `Combo ${c}, ${tiers[t].name}`);
    el.classList.toggle('full', t >= n);
    fill.style.width = glow.style.width = pct(p);
    head.style.left = pct(p);
    head.hidden = p <= 0 || p >= 1;
    // the part a drop took drains away in red
    if (down && !reduce()) {
      drain.style.transition = 'none';
      drain.style.width = pct(p0);
      void drain.offsetWidth;
      drain.style.transition = '';
      drain.style.width = pct(p);
      restart(el, reason === 'hurt' ? 'hit' : 'slip');
      clearTimeout(dt); dt = setTimeout(() => el.classList.remove('hit', 'slip'), 700);
    } else {
      drain.style.transition = 'none';
      drain.style.width = pct(p);
    }
    pips.forEach((x, i) => x.classList.toggle('on', t >= i + 1));
    // the next level pulses once you're most of the way there
    const next = t < n ? t + 1 : 0;
    const near = next && (c - tiers[t].at) / (tiers[next].at - tiers[t].at) >= 0.7;
    marks.forEach((m, i) => {
      const k = i + 1;
      m.classList.toggle('done', k < t);
      m.classList.toggle('on', k === t);
      m.classList.toggle('near', !!near && k === next);
      if (k > t) m.classList.remove('pop');
    });
    pips.forEach((x, i) => x.classList.toggle('near', !!near && i + 1 === next));
    if (up && !reduce()) {
      sweep.style.width = pct(p);
      restart(el, 'flare');
      restart(pips[t - 1], 'burst');
      restart(marks[t - 1], 'pop');
    } else if (up) marks[t - 1].classList.add('pop');
    tier = t;
  }
  return { el, set, dispose() { clearTimeout(dt); el.remove(); } };
};
