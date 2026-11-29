// The combo charge gauge (Gid, 28 Nov 2026): one segmented bar across Art's combo levels that
// charges as the combo climbs. Each level gets an equal share of the bar. The filled part takes the
// current level's colour and glows brighter the closer you get to the next level; the stretch you're
// charging is outlined in the next level's colour; each level's mark lights once passed and the next
// one pulses when you're nearly there. Reaching a level flares the bar and pops its name. A typo or a
// hit drains the lost part in red, down to the floor the combo landed on (the 75 and 150 floors are
// notches on the bar), and a "Floor 50" tag shows where it caught.
// Styles in css/combat.css (.cg). It keeps no game state: the mode tells it the combo.
//
//   const g = Combat.Gauge(host, { tiers, floors, readout });
//     tiers    the fighter's own (a Ghost's come sooner); Combat.TIERS by default
//     floors   Combat.COMBO_FLOORS by default
//     readout  true adds the combo number and multiplier at the left end, for modes with no combo box
//   g.set(combo, reason)   reason 'word' | 'typo' | 'wrong' | 'fizzle' | 'hurt' | 'cast' | ...
//                          'reset' moves it with no drain or flare (a new round)
//   g.el, g.dispose()
//
// Reduce flashing (wpm-breach-settings reduceFlash, on unless turned off) and the OS reduced-motion
// setting both calm it: softer flares, no per-word tick, and a drop jolts the bar at most twice a second.
window.Combat = window.Combat || {};
Combat.Gauge = function Gauge(host, opts = {}) {
  const tiers = opts.tiers || Combat.TIERS;
  const floors = opts.floors || Combat.COMBO_FLOORS || [];
  const n = tiers.length - 1;   // segments: 0 -> first level, ..., last but one -> last level
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const tierOf = c => { let t = 0; for (let i = 0; i <= n; i++) if (c >= tiers[i].at) t = i; return t; };
  // each level gets an equal share of the bar, so the 10 to 25 stretch reads as clearly as 100 to 200
  function pos(c) {
    const t = tierOf(c);
    if (t >= n) return 1;
    return (t + (c - tiers[t].at) / (tiers[t + 1].at - tiers[t].at)) / n;
  }
  const pct = p => (100 * p).toFixed(2) + '%';
  // floors that aren't level marks get a notch (75, 150)
  const notches = floors.filter(f => f > 0 && f < tiers[n].at && !tiers.some(T => T.at === f));
  const motionOff = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  let calm = false;
  try { const s = JSON.parse(localStorage.getItem('wpm-breach-settings') || '{}'); calm = s.reduceFlash !== false; } catch (e) { calm = true; }

  const el = document.createElement('div');
  el.className = 'cg' + (calm ? ' calm' : '') + (opts.readout ? ' has-read' : '');
  el.dataset.t = '0';
  el.setAttribute('role', 'meter');
  el.setAttribute('aria-label', 'Combo');
  el.setAttribute('aria-valuemin', '0');
  el.setAttribute('aria-valuemax', String(tiers[n].at));
  el.innerHTML = `${opts.readout ? '<div class="cg-read" aria-hidden="true"><b>0</b><span>x1</span></div>' : ''}
    <div class="cg-track">
      <div class="cg-bar">
        <i class="cg-glow"></i><i class="cg-goal"></i><i class="cg-drain"></i>
        <i class="cg-fill"><i class="cg-shine"></i></i>
        ${notches.map(f => `<i class="cg-notch" style="--x:${pct(pos(f))}" data-f="${f}"></i>`).join('')}
        <i class="cg-head" hidden></i><i class="cg-sweep"></i>
        ${tiers.slice(1).map((T, i) => `<i class="cg-pip" style="--x:${pct((i + 1) / n)};--pc:${T.color}"></i>`).join('')}
        <em class="cg-tag" aria-hidden="true"></em>
      </div>
      <ol class="cg-marks">${tiers.slice(1).map(T => `<li style="--pc:${T.color}"><b>${T.at}</b><span>${esc(T.name)}</span><small>x${T.mult}</small></li>`).join('')}</ol>
    </div>`;
  host.appendChild(el);
  const $ = s => el.querySelector(s);
  const fill = $('.cg-fill'), glow = $('.cg-glow'), drain = $('.cg-drain'), head = $('.cg-head'), sweep = $('.cg-sweep'), goal = $('.cg-goal'), tag = $('.cg-tag');
  const readN = $('.cg-read b'), readM = $('.cg-read span');
  const pips = [...el.querySelectorAll('.cg-pip')], marks = [...el.querySelectorAll('.cg-marks li')];
  const notchEls = [...el.querySelectorAll('.cg-notch')];
  function restart(node, cls) { node.classList.remove(cls); void node.offsetWidth; node.classList.add(cls); }

  let combo = -1, tier = 0, dropT = 0, tagT = 0, lastJolt = -1e9;
  function set(c, reason) {
    c = Math.max(0, c | 0);
    if (c === combo) return;
    const first = combo < 0, from = first ? c : combo, p0 = pos(from), p = pos(c), t = tierOf(c);
    const reset = reason === 'reset';   // a new round or fight: no drain, no flare
    const up = !first && !reset && t > tier, down = !first && !reset && c < from;
    const quiet = calm || motionOff();
    combo = c;
    const next = t < n ? tiers[t + 1] : null;
    const q = next ? (c - tiers[t].at) / (next.at - tiers[t].at) : 1;   // charge toward the next level
    el.dataset.t = t;
    const col = tiers[t].color;
    if (col) el.style.setProperty('--tc', col); else el.style.removeProperty('--tc');
    el.style.setProperty('--q', q.toFixed(3));
    if (next) el.style.setProperty('--nc', next.color || '#fff');
    el.setAttribute('aria-valuenow', String(c));
    el.setAttribute('aria-valuetext', `Combo ${c}, ${tiers[t].name}`);
    el.classList.toggle('full', t >= n);
    fill.style.width = glow.style.width = pct(p);
    head.style.left = pct(p);
    head.hidden = p <= 0 || p >= 1;
    // the stretch you're charging, from your level's mark to the next one
    if (next) { goal.hidden = false; goal.style.left = pct(t / n); goal.style.width = pct(1 / n); } else goal.hidden = true;
    if (readN) { readN.textContent = c; readM.textContent = 'x' + tiers[t].mult; }

    if (down) {
      // the part a drop took drains away in red, and the bar shows the floor that caught it
      drain.style.transition = 'none';
      drain.style.width = pct(p0);
      void drain.offsetWidth;
      drain.style.transition = '';
      drain.style.width = pct(p);
      const now = performance.now();
      if (!quiet || now - lastJolt > 500) {
        lastJolt = now;
        el.classList.remove('hit', 'slip');
        restart(el, reason === 'hurt' ? 'hit' : 'slip');
        clearTimeout(dropT); dropT = setTimeout(() => el.classList.remove('hit', 'slip'), 700);
      }
      notchEls.forEach(x => x.classList.toggle('caught', +x.dataset.f === c));
      if (c > 0) {
        tag.textContent = `Floor ${c}`;
        tag.classList.toggle('left', p > 0.16);   // over the kept fill, so the red drain stays in sight
        tag.style.left = pct(p);
        restart(tag, 'show');
        clearTimeout(tagT); tagT = setTimeout(() => { tag.classList.remove('show'); notchEls.forEach(x => x.classList.remove('caught')); }, 1500);
      } else tag.classList.remove('show');
    } else {
      drain.style.transition = 'none';
      drain.style.width = pct(p);
      if (c > from || reset) { tag.classList.remove('show'); notchEls.forEach(x => x.classList.remove('caught')); }
      // a small tick of the head on every clean word
      if (!quiet && !up && !first && !reset && c > from) restart(head, 'tick');
    }
    pips.forEach((x, i) => x.classList.toggle('on', t >= i + 1));
    notchEls.forEach(x => x.classList.toggle('on', c >= +x.dataset.f));
    // the next level pulses once you're most of the way there
    const near = !!next && q >= 0.7;
    marks.forEach((m, i) => {
      const k = i + 1;
      m.classList.toggle('done', k < t);
      m.classList.toggle('on', k === t);
      m.classList.toggle('near', near && k === t + 1);
      if (k > t) m.classList.remove('pop');
    });
    pips.forEach((x, i) => x.classList.toggle('near', near && i + 1 === t + 1));
    el.classList.toggle('near', near);
    if (up) {
      sweep.style.width = pct(p);
      restart(el, 'flare');
      restart(pips[t - 1], 'burst');
      restart(marks[t - 1], 'pop');
    }
    tier = t;
  }
  return { el, set, dispose() { clearTimeout(dropT); clearTimeout(tagT); el.remove(); } };
};
