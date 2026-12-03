// WordFlow: the words to type as a block of lines, the way Monkeytype shows them. Typed words stay
// on their line (correct ones bright, mistakes in red), the current word is marked, the next words
// wait dimmed after it, and once the current word reaches the third line the top line scrolls away.
//
//   const flow = WordFlow.create(box, { lines: 3 })
//   flow.render({ cur, typed, mine, next, pens })   cur: the word to type, typed: what's typed into it,
//                                             mine: false while typing an attack word or a spell,
//                                             pens: { index: fakeWord } for Boss Rush's red pen (0 = cur)
//                                             fog: how many words from the current one are blurred (a duel debuff)
//                                             threat: { i, ms, el } an attack's counter phrase at index i (0 = cur),
//                                             red with red slashes and a timer that runs ms (el already gone)
//                                             tags: [tag|null, ...] by index (0 = cur), for the World Boss's
//                                             special words: { kind, ms, el, color } styles the word by kind
//                                             (block, assist, dodge, return, add, heal, revive, cover, spell)
//                                             and runs a timer under it when ms is set; label is a
//                                             short word shown small over it (BLOCK, HEAL KITE)
//                                             fx: [fx|null, ...] by index (0 = cur), word effects from
//                                             js/app/combat/wordfx.js: { id, el, open, oel, settled, glyphs, item }
//   flow.push(word, typed, ok, threat)        after a word is submitted (threat: true or the tag's kind)
//   flow.clear()
//   flow.ahead()                              how many of the next words are already planned: the rest of
//                                             the line you're on and all of the middle line. Special words
//                                             only ever take over words after these (Gid, 27 Nov 2026), so
//                                             nothing you're about to type changes under you
//
// WordFlow.far(flow, min)  the first index (0 = the current word) a special word may take: past
// flow.ahead(), and never closer than min words
window.WordFlow = (() => {
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // a wrong letter carries the key you pressed in data-t, for the typing options' "Show what I typed"
  // f: the word's effect once it has landed on the word you're on (Sliced and Knocked out change the letters you haven't typed)
  function letters(word, typed, caret, f) {
    let s = '';
    const n = word.length, cut = f && f.open && f.id === 'slice' ? f.item : null, gap = f && f.open && f.id === 'gap' ? f.item.k : -1;
    for (let i = 0; i < Math.max(word.length, typed.length); i++) {
      const a = typed[i], c = word[i];
      const at = caret && i === typed.length ? 'at' : '';
      if (a === undefined && cut) s += cutLetter(c, i, n, cut, at);
      else if (a === undefined && i === gap) s += `<i class="gap${at ? ' at' : ''}">${esc(c)}</i>`;
      // a wrong guess in the gap shows the key you pressed, not the answer
      else if (i === gap && a !== c) s += `<i class="bad gapw" data-t="${esc(a === ' ' ? '_' : a)}">${esc(a)}</i>`;
      else if (i === gap) s += `<i class="ok gapf">${esc(c)}</i>`;
      else if (a === undefined) s += `<i class="${at}">${esc(c)}</i>`;
      else if (c === undefined) s += `<i class="bad extra">${esc(a)}</i>`;
      else s += a === c ? `<i class="ok">${esc(c)}</i>` : `<i class="bad" data-t="${esc(a === ' ' ? '_' : a)}">${esc(c)}</i>`;
    }
    if (caret && typed.length >= word.length) s += '<i class="at end"></i>';
    return s;
  }

  // Sliced, on the word you're on: a letter the cut crosses is drawn as the part that stays (kp) and the part that slides
  // off (gh); the real letter stays in the line, invisible, so the caret and the word's width don't change. The cut is one
  // straight line through the word at the swing's angle, so it splits the letters it crosses: a downward cut (v) runs
  // through the middle letter, a sweep (h) through the middle of the x-height. Letter boxes in this font are 0.462 as wide
  // as they are tall (JetBrains Mono's content area), which keeps the line straight from letter to letter.
  const ASPECT = 0.462, XMID = 0.56;
  const pc = v => `${(Math.max(0, Math.min(1, v)) * 100).toFixed(1)}%`;
  function cutLetter(c, i, n, x, at) {
    const t = Math.tan((x.ang || 0) * Math.PI / 180);
    let kept, gone;
    if (x.cut === 'h') {
      const sl = t * ASPECT, yl = XMID + sl * (i - n / 2), yr = XMID + sl * (i + 1 - n / 2);
      const top = `polygon(0 0,100% 0,100% ${pc(yr)},0 ${pc(yl)})`, bot = `polygon(0 ${pc(yl)},100% ${pc(yr)},100% 100%,0 100%)`;
      kept = x.side ? top : bot; gone = x.side ? bot : top;
    } else {
      const cx = x.cx != null ? x.cx : n / 2, k = t / ASPECT;
      const xt = cx - i - k * 0.5, xb = cx - i + k * 0.5;   // where the cut crosses this letter's top and bottom
      const allLeft = Math.min(xt, xb) >= 1, allRight = Math.max(xt, xb) <= 0;   // the letter sits wholly left or right of it
      if (x.side ? allLeft : allRight) return `<i class="${at}">${esc(c)}</i>`;
      if (x.side ? allRight : allLeft) { kept = 'none'; gone = 'none'; }
      else {
        const L = `polygon(0 0,${pc(xt)} 0,${pc(xb)} 100%,0 100%)`, R = `polygon(${pc(xt)} 0,100% 0,100% 100%,${pc(xb)} 100%)`;
        kept = x.side ? L : R; gone = x.side ? R : L;
      }
    }
    const kp = kept === 'none' ? '' : `<b class="kp" style="clip-path:${kept}">${esc(c)}</b>`;
    return `<i class="cut${at ? ' at' : ''}">${esc(c)}${kp}<b class="gh"${gone === 'none' ? '' : ` style="clip-path:${gone}"`}>${esc(c)}</b></i>`;
  }
  // word effects: classes and the CSS clocks (negative delays, so a repaint carries on where it was)
  function fxCls(f, cur, typed) {
    if (!f) return '';
    const x = f.item || {};
    const extra = f.id === 'slice' ? ` wfx-cut-${x.cut} wfx-s${x.side}` : '';
    return ` wfx wfx-${f.id}${extra}${f.open ? ' wfx-open' : ''}${f.settled ? ' wfx-set' : ''}${cur && typed && f.id === 'vanish' ? ' wfx-go' : ''}`;
  }
  function fxVars(f) {
    if (!f) return '';
    const x = f.item || {};
    const go = x.goAt ? performance.now() - x.goAt : 0;
    let v = `--fxe:-${Math.round(f.el)}ms;--fxo:-${Math.round(f.oel || 0)}ms;--fxv:-${Math.round(go)}ms`;
    if (f.id === 'slice') v += `;--fa:${x.cut === 'v' ? -(x.ang || 0) : x.ang || 0}deg;--cx:${x.word ? ((x.cx != null ? x.cx : x.word.length / 2) / x.word.length).toFixed(3) : 0.5}`;
    if (f.id === 'gap' && x.word) v += `;--gk:${((x.k + 0.5) / x.word.length).toFixed(3)}`;
    return v;
  }
  // a scrambled word: each letter shows a glyph, then turns into itself one after another
  function scrambled(w, f) {
    let s = '';
    for (let k = 0; k < w.length; k++) s += `<i class="sc" style="--k:${k}" data-g="${esc(f.glyphs[k] || '#')}">${esc(w[k])}</i>`;
    return s;
  }
  const badCount = (w, t) => { let n = 0; for (let i = 0; i < t.length; i++) if (t[i] !== w[i]) n++; return n; };

  function create(box, { lines = 3 } = {}) {
    // the typing options' Word lines (3, 2 or 1) caps the block; a caller asking for fewer keeps its own
    const pick = window.TypeOpts && TypeOpts.get ? +TypeOpts.get('lines') : 0;
    if (pick >= 1 && pick < lines) lines = pick;
    const keepAt = Math.max(1, lines - 1);   // the line the word you're on stays on: the second of 3, the first of 2 or 1
    let done = [];
    let last = null, ahead = 6, badCur = '', bad = 0;
    function paint(st) {
      const { cur, typed = '', mine = true, next = [], pens = null, fog = 0, threat = null, tags = null, fx = null } = st;
      const fx0 = fx && fx[0];
      if (fx0 && fx0.id === 'vanish' && mine && typed && fx0.item && !fx0.item.goAt) fx0.item.goAt = performance.now();
      const fxOf = i => fx && fx[i];
      const fg = i => (i < fog ? ' fog' : '');
      // the timer and the slashes run as CSS animations started in the past (a negative delay),
      // so a repaint on every key carries on from where they were
      const tg = i => tags && tags[i];
      const th = i => (threat && threat.i === i ? ' threat' : '') + (tg(i) ? ` tag t-${tg(i).kind}${tg(i).first ? ' first' : ''}${tg(i).last ? ' last' : ''}${tg(i).soon ? ' soon' : ''}` : '');
      const thAttr = i => {
        const fv = fxVars(fxOf(i));
        if (threat && threat.i === i) return ` style="--tw:${Math.round(threat.ms)}ms;--te:-${Math.round(threat.el)}ms${fv ? ';' + fv : ''}"`;
        const g = tg(i);
        const v = [g && g.ms ? `--tw:${Math.round(g.ms)}ms;--te:-${Math.round(g.el)}ms` : '', g && g.color ? `--sc:${g.color}` : '', fv].filter(Boolean).join(';');
        return v ? ` style="${v}"` : '';
      };
      const lbl = i => (tg(i) && tg(i).label ? `<b class="fw-lbl" aria-hidden="true">${esc(tg(i).label)}</b>` : '');
      const thFx = i => (threat && threat.i === i ? '<b class="fw-slash" aria-hidden="true"></b><b class="fw-tbar" aria-hidden="true"></b>'
        : (tg(i) && tg(i).ms ? '<b class="fw-tbar" aria-hidden="true"></b>' : '') + lbl(i));
      const pen = i => (pens && pens[i] ? `<em class="fw-pen">${esc(pens[i])}</em>` : '');
      box.innerHTML = `<div class="fw-lines" style="--fw-lines:${lines}">` +
        done.map(d => `<span class="fw done${d.ok ? '' : ' miss'}${d.threat ? ' was-threat' : ''}${typeof d.threat === 'string' ? ' was-' + d.threat : ''}">${letters(d.word, d.typed, false)}</span>`).join('') +
        `<span class="fw cur${mine ? '' : ' wait'}${pen(0) ? ' pen' : ''}${fg(0)}${th(0)}${fxCls(fx0, true, mine && typed)}" aria-current="${mine}"${thAttr(0)}>${pen(0)}${thFx(0)}${letters(cur, mine ? typed : '', mine, fx0)}</span>` +
        next.map((w, i) => {
          if (pen(i + 1)) return `<span class="fw pen">${pen(i + 1)}<s>${esc(w)}</s></span>`;
          const f = fxOf(i + 1);
          const body = f && f.id === 'scramble' && !f.settled ? scrambled(w, f) : esc(w);
          return `<span class="fw${fg(i + 1)}${th(i + 1)}${fxCls(f)}"${thAttr(i + 1)}>${thFx(i + 1)}${body}</span>`;
        }).join('') + '</div>';
    }
    function render(st) {
      last = st;
      // a new wrong letter in the word you're on: the error sound and flash from the typing options
      const typed = st.typed || '', cw = st.cur || '';
      const n = st.mine === false ? 0 : badCount(cw, typed);
      if (cw !== badCur || !typed) { badCur = cw; bad = 0; }
      if (n > bad && window.TypeOpts) TypeOpts.typo(box);
      bad = n;
      paint(st);
      // keep the current word on the first two lines: drop the top line once it reaches the third
      for (let guard = 0; guard < 4; guard++) {
        const words = [...box.querySelectorAll('.fw')], cur = box.querySelector('.fw.cur');
        if (!cur || !words.length) return;
        const tops = [...new Set(words.map(w => w.offsetTop))].sort((a, b) => a - b);
        if (tops.indexOf(cur.offsetTop) < keepAt) { count(words, cur, tops); return; }
        const top = words.filter(w => w.offsetTop === tops[0]).length;
        if (!top || top > done.length) { count(words, cur, tops); return; }
        done = done.slice(top);
        paint(st);
      }
    }
    // the words after the current one that sit on its line or on the middle line
    function count(words, cur, tops) {
      if (!cur.offsetParent) { ahead = Math.max(ahead, 20); return; }   // hidden: assume two full lines
      // the planned words stop at the middle line of 3, at the line you're on with 2 (special words land on the next line,
      // in view); with 1 line nothing is held, so a timed word lands a few words ahead, on the line you can see
      if (lines === 1) { ahead = 0; return; }
      const lock = tops[lines >= 3 ? Math.max(1, tops.indexOf(cur.offsetTop)) : tops.indexOf(cur.offsetTop)];
      const after = words.slice(words.indexOf(cur) + 1);
      let n = 0;
      for (const w of after) { if (w.offsetTop <= lock) n++; else break; }
      ahead = n;
    }
    return {
      render,
      ahead: () => ahead,
      push(word, typed, ok, threat) { done.push({ word, typed, ok, threat: typeof threat === 'string' ? threat : !!threat }); if (done.length > 120) done = done.slice(-120); },
      clear() { done = []; ahead = 20; if (last) render(last); },
    };
  }
  const far = (flow, min = 3) => Math.max(min, (flow && flow.ahead ? flow.ahead() : 6) + 1);
  // the options page's samples: one word drawn as the word you're on, with effect f landed
  const sample = (word, typed, f) => `<span class="fw cur${fxCls(f, true, typed)}" style="${fxVars(f)}">${letters(word, typed, true, f)}</span>`;
  return { create, far, sample };
})();
