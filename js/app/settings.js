// #/settings: the typing options (js/typeopts.js). Combo rule, word lists per fight mode, word effects,
// then the Monkeytype-style typing, look and sound settings. Every change saves as it's made.
Router.register('settings', (() => {
  let el = null, mode = 'boss', timers = [], offs = [];
  const e = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const O = () => window.TypeOpts;

  // the combo rule cards: what a fixed typo and a wrong word do to a combo of 42
  const RULE_EX = {
    forgiving: [['Fixed typo', '42', '42'], ['Wrong word', '42', '25']],
    strict: [['Fixed typo', '42', '25'], ['Wrong word', '42', '25']],
    perfect: [['Wrong key', '42', '0'], ['Wrong word', '42', '0']],
  };
  // the score each rule pays (Combat.ruleScore): Forgiving rises with raw accuracy
  const RULE_SCORE = { forgiving: 'Score x0.80 to x0.95 by accuracy', strict: 'Score x1.00', perfect: 'Score x1.15' };
  // a sample word for each effect's card
  const FX_WORD = { crossed: 'signal', fog: 'people', flicker: 'kernel', drift: 'before', scramble: 'thread', redacted: 'should', mirror: 'little', upside: 'number', vanish: 'around', slice: 'market', gap: 'answer' };

  function seg(o) {
    const v = O().get(o.id);
    return `<div class="seg to-seg" role="group" aria-label="${e(o.name)}">${o.values.map(([val, label]) =>
      `<button type="button" data-opt="${o.id}" data-v="${val}" aria-pressed="${v === val}">${e(label)}</button>`).join('')}</div>`;
  }
  // a volume: a slider in 10s with its number beside it
  function vol(o) {
    const v = O().get(o.id);
    return `<div class="to-vol"><input type="range" min="0" max="100" step="10" value="${e(v)}" data-vol="${o.id}" aria-label="${e(o.name)} volume" aria-valuetext="${e(v)}"><output class="num">${e(v)}</output></div>`;
  }
  function row(o) {
    if (o.range) return `<div class="to-row" data-search="${e((o.name + ' volume sound ' + (o.line || '')).toLowerCase())}">
      <div class="to-txt"><b>${e(o.name)}</b>${o.line ? `<p>${e(o.line)}</p>` : ''}</div>${vol(o)}</div>`;
    return `<div class="to-row" data-search="${e((o.name + ' ' + (o.line || '') + ' ' + o.values.map(x => x[1]).join(' ')).toLowerCase())}">
      <div class="to-txt"><b>${e(o.name)}</b>${o.line ? `<p>${e(o.line)}</p>` : ''}</div>${seg(o)}</div>`;
  }
  const opt = id => O().OPTS.find(o => o.id === id);

  function ruleSec() {
    const o = opt('rule'), cur = O().get('rule');
    return `<section class="panel to-sec" id="to-rule" aria-labelledby="to-rule-h">
      <div class="ph" id="to-rule-h">// COMBO RULE</div>
      <div class="to-rules" role="radiogroup" aria-labelledby="to-rule-h">
        ${o.values.map(([v, label]) => `<button type="button" class="to-rule" role="radio" data-opt="rule" data-v="${v}" aria-checked="${cur === v}"
          data-search="${e((label + ' combo rule ' + o.lines[v]).toLowerCase())}">
          <b>${e(label)}</b><p>${e(o.lines[v])}</p>
          <span class="to-ex">${RULE_EX[v].map(([what, a, b]) => `<span><i>${what}</i><em>${a}</em><span class="to-arr" aria-hidden="true">&rarr;</span><em class="${b === a ? 'same' : b === '0' ? 'zero' : 'drop'}">${b}</em></span>`).join('')}</span>
          <span class="to-sc">${RULE_SCORE[v]}</span>
        </button>`).join('')}
      </div>
      <p class="to-note">${e(o.line)} Your accuracy counts every wrong key under all three.</p>
      ${row(opt('hitBreak'))}
    </section>`;
  }

  function listsSec() {
    const T = O(), on = new Set(T.lists(mode)), m = T.MODES.find(x => x.id === mode);
    const counts = window.WordBank ? WordBank.counts() : {};
    const n = l => l.themes.reduce((a, t) => a + (counts[t] || 0), 0);
    return `<section class="panel to-sec" id="to-lists" aria-labelledby="to-lists-h">
      <div class="ph" id="to-lists-h">// WORD LISTS</div>
      <p class="to-lead">The words in your own line in each fight. Attack words, spells and boss phrases keep their own.</p>
      <div class="seg to-tabs" role="tablist" aria-label="Fight mode">
        ${T.MODES.map(x => `<button type="button" role="tab" data-mode="${x.id}" aria-selected="${x.id === mode}">${e(x.name)}</button>`).join('')}
      </div>
      <div class="to-lists" role="group" aria-label="Word lists for ${e(m.name)}">
        ${T.LISTS.map(l => {
          const off = m.drills === false && l.drill;
          const checked = on.has(l.id);
          return `<label class="to-list${l.fixed ? ' fixed' : ''}${off ? ' off' : ''}" data-search="${e((l.name + ' ' + l.line + ' word list').toLowerCase())}">
            <input type="checkbox" data-list="${l.id}" ${checked ? 'checked' : ''} ${l.fixed || off ? 'disabled' : ''}>
            <span class="to-sw" aria-hidden="true"></span>
            <span class="to-ln"><b>${e(l.name)}</b><span class="num">${n(l) ? n(l).toLocaleString('en') : ''}</span></span>
            <span class="to-ll">${e(off ? 'The Superboss line takes single lowercase words.' : l.fixed ? l.line + ' Always on.' : l.line)}</span>
          </label>`;
        }).join('')}
      </div>
      <div class="to-foot"><span class="dim">${e(m.name)} starts with ${e(m.def.map(id => T.LISTS.find(l => l.id === id).name).join(' and '))}.</span>
        <button type="button" class="btn out sm" data-lists-reset>Reset ${e(m.name)}</button></div>
    </section>`;
  }

  // a sample of each effect in a word line, using the fight's own classes
  function fxSample(id) {
    const w = FX_WORD[id];
    if (id === 'scramble') {
      const g = '#%&@$?!<>/{}'; let s = '';
      for (let k = 0; k < w.length; k++) s += `<i class="sc" style="--k:${k}" data-g="${g[(k * 5 + 3) % g.length]}">${w[k]}</i>`;
      return `<span class="fw wfx wfx-scramble" style="--fxe:-60ms">${s}</span>`;
    }
    // Sliced and Knocked out as they look on the word you're on, a letter typed (the slid-off halves already gone)
    if ((id === 'slice' || id === 'gap') && window.WordFlow && WordFlow.sample) {
      const item = id === 'slice' ? { cut: 'h', side: 0, ang: -4, word: w } : { k: 3, word: w };
      return WordFlow.sample(w, w[0], { id, el: 9000, open: true, oel: 9000, item });
    }
    if (id === 'vanish') return `<span class="fw cur wfx wfx-vanish wfx-go" style="--fxe:-9s;--fxv:-200ms"><i class="ok">a</i><i class="ok">r</i><i class="at">o</i><i>u</i><i>n</i><i>d</i></span>`;
    return `<span class="fw wfx wfx-${id}" style="--fxe:-9s">${w}</span>`;
  }
  function fxSec() {
    const T = O(), master = T.get('fx') === 'on';
    return `<section class="panel to-sec" id="to-fx" aria-labelledby="to-fx-h">
      <div class="ph" id="to-fx-h">// WORD EFFECTS</div>
      ${row(opt('fx'))}${row(opt('fxRate'))}
      <div class="to-fxgrid${master ? '' : ' muted'}">
        ${T.FX.map(f => `<label class="to-fx" data-search="${e((f.name + ' ' + f.line + ' effect').toLowerCase())}">
          <span class="to-fxs fw-lines" aria-hidden="true" data-fxs="${f.id}">${fxSample(f.id)}</span>
          <span class="to-fxt"><input type="checkbox" data-fx="${f.id}" ${T.fxOn(f.id) ? 'checked' : ''} ${master ? '' : 'disabled'}><span class="to-sw" aria-hidden="true"></span>
            <b>${e(f.name)}</b><em class="num">+${Math.round(f.bonus * 100)}%</em></span>
          <span class="to-ll">${e(f.line)}</span>
        </label>`).join('')}
      </div>
      <p class="to-note">The +% is extra damage on that word when you type it with no mistakes. Bosses bring some effects with their moves: the Hydra's breath fogs words and the Compiler's glitch scrambles them.</p>
    </section>`;
  }

  // a word line drawn with the current look settings
  function preview() {
    return `<div class="to-prev typebox" aria-hidden="true"><div class="fw-lines" style="--fw-lines:2">
      <span class="fw done"><i class="ok">would</i></span><span class="fw done"><i class="ok">t</i><i class="ok">h</i><i class="ok">e</i><i class="ok">r</i><i class="ok">e</i></span>
      <span class="fw cur"><i class="ok">p</i><i class="ok">e</i><i class="bad" data-t="p">o</i><i class="at">p</i><i>l</i><i>e</i></span>
      <span class="fw">great</span><span class="fw">through</span><span class="fw">school</span><span class="fw">number</span><span class="fw">another</span><span class="fw">world</span><span class="fw">place</span>
    </div></div>`;
  }
  // the site's colour theme (Gid, 4 Dec 2026: moved here from the Operator ID page, where he couldn't find it)
  function themeRow() {
    if (!window.Theme) return '';
    return `<div class="to-row to-theme" data-search="${e(('colour color theme ' + Theme.list.map(t => t.name).join(' ')).toLowerCase())}">
      <div class="to-txt"><b>Colour theme</b><p>The colours of the whole site. The page reloads when you pick one.</p></div>
      <div class="theme-pick" role="group" aria-label="Colour theme">
        ${Theme.list.map(t => `<button type="button" class="theme-sw" data-theme-id="${t.id}" aria-pressed="${t.id === Theme.id()}" style="--sw-bg:${t.bg};--sw-a:${t.accent};--sw-ink:${t.ink}">
          <span class="theme-prev" aria-hidden="true"><i>&gt; ${e(t.name.toLowerCase())}_</i><b></b></span>
          <span class="theme-name">${e(t.name)}</span><span class="theme-note">${e(t.note)}</span></button>`).join('')}
      </div>
    </div>`;
  }
  function groupSec(g, extra = '') {
    const rows = O().OPTS.filter(o => o.group === g.id).map(row).join('');
    return `<section class="panel to-sec" id="to-${g.id}" aria-labelledby="to-${g.id}-h"><div class="ph" id="to-${g.id}-h">// ${e(g.name.toUpperCase())}</div>${extra}${rows}</section>`;
  }

  function paint() {
    if (!el) return;
    const T = O();
    const q = (el.querySelector('.to-search') || {}).value || '';
    const G = T.GROUPS;
    el.innerHTML = `<div class="to-page">
      <header class="to-head">
        <div><h1>Typing options</h1><p>Pick how your typing is judged, which words come up, how they look, the graphics and the sound. Changes save on this device as you make them.</p></div>
        <input class="field to-search" type="search" placeholder="Search options" aria-label="Search options" value="${e(q)}">
      </header>
      <nav class="to-nav" aria-label="Sections">${G.map(g => `<a href="#/settings" data-go="to-${g.id}">${e(g.name)}</a>`).join('')}
        <button type="button" class="btn out sm to-reset" data-reset>Reset all</button></nav>
      <div class="to-main">
        ${ruleSec()}${listsSec()}${fxSec()}
        ${groupSec(G.find(g => g.id === 'typing'))}
        ${groupSec(G.find(g => g.id === 'look'), themeRow() + preview())}
        ${groupSec(G.find(g => g.id === 'graphics'))}
        ${groupSec(G.find(g => g.id === 'sound'))}
        <p class="to-none" hidden>No option matches that.</p>
      </div>
    </div>`;
    filter(q);
  }

  function filter(q) {
    q = q.trim().toLowerCase();
    let any = false;
    for (const sec of el.querySelectorAll('.to-sec')) {
      let shown = 0;
      for (const r of sec.querySelectorAll('[data-search]')) {
        const hit = !q || r.dataset.search.includes(q) || sec.querySelector('.ph').textContent.toLowerCase().includes(q);
        r.hidden = !hit; if (hit) shown++;
      }
      sec.hidden = !!q && !shown;
      if (!sec.hidden) any = true;
    }
    const none = el.querySelector('.to-none'); if (none) none.hidden = any;
  }

  function onClick(ev) {
    const b = ev.target.closest('button, a[data-go]');
    if (!b || !el.contains(b)) return;
    // a new theme reloads the page, since canvases and 3D scenes read their colours when they load
    if (b.dataset.themeId) { if (b.dataset.themeId !== Theme.id()) { Theme.set(b.dataset.themeId); location.reload(); } return; }
    if (b.dataset.go) { ev.preventDefault(); const s = el.querySelector('#' + b.dataset.go); if (s) s.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); return; }
    if (b.dataset.opt) { O().set(b.dataset.opt, b.dataset.v); keepScroll(paint); return; }
    if (b.dataset.mode) { mode = b.dataset.mode; keepScroll(paint); el.querySelector(`[data-mode="${mode}"]`).focus(); return; }
    if (b.hasAttribute('data-lists-reset')) {
      const T = O(), m = T.MODES.find(x => x.id === mode);
      for (const l of T.LISTS) if (!l.fixed) T.setList(mode, l.id, m.def.includes(l.id));
      keepScroll(paint); return;
    }
    if (b.hasAttribute('data-reset')) { if (confirm('Put every typing option back to its default?')) { O().reset(); keepScroll(paint); } }
  }
  function onChange(ev) {
    const t = ev.target;
    if (t.dataset.list) { O().setList(mode, t.dataset.list, t.checked); keepScroll(paint); }
    if (t.dataset.fx) { O().setFx(t.dataset.fx, t.checked); }
  }
  function onInput(ev) {
    const t = ev.target;
    if (t.classList.contains('to-search')) filter(t.value);
    // a volume applies as the slider moves, without a repaint (that would drop the drag)
    if (t.dataset.vol) {
      O().set(t.dataset.vol, String(Math.round(+t.value / 10) * 10));
      const out = t.nextElementSibling; if (out) out.textContent = t.value;
      t.setAttribute('aria-valuetext', t.value);
      // a click at the new Effects level, so you hear where it sits
      if (t.dataset.vol === 'volFx' && window.TT) TT.click(true);
    }
  }
  function keepScroll(fn) {
    const y = scrollY, f = document.activeElement && document.activeElement.dataset ? { ...document.activeElement.dataset } : null;
    fn();
    scrollTo(0, y);
    if (f && (f.opt || f.list)) {
      const sel = f.opt ? `[data-opt="${f.opt}"][data-v="${f.v}"]` : `[data-list="${f.list}"]`;
      const n = el.querySelector(sel); if (n) n.focus({ preventScroll: true });
    }
  }

  return {
    title: 'Typing options',
    mount(host, params) {
      el = host; el.classList.add('page-settings');
      if (params && params[0] && O().MODES.some(x => x.id === params[0])) mode = params[0];
      paint();
      el.addEventListener('click', onClick);
      el.addEventListener('change', onChange);
      el.addEventListener('input', onInput);
      // the speaker button in the menu flips the Sound row too
      const snd = () => { if (el) keepScroll(paint); };
      addEventListener('wpm-sound', snd); offs.push(() => removeEventListener('wpm-sound', snd));
      // the scramble, redacted and vanish samples play again every few seconds
      timers.push(setInterval(() => {
        if (!el || document.hidden) return;
        for (const id of ['scramble', 'vanish']) { const s = el.querySelector(`[data-fxs="${id}"]`); if (s) s.innerHTML = fxSample(id); }
      }, 2600));
    },
    unmount() {
      if (el) { el.classList.remove('page-settings'); el.removeEventListener('click', onClick); el.removeEventListener('change', onChange); el.removeEventListener('input', onInput); }
      timers.forEach(clearInterval); timers = []; offs.forEach(f => f()); offs = [];
      el = null;
    },
  };
})());
