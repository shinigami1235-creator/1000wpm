// The specials selector (Gid, 30 Nov 2026): the cards a combo tier offers, typed by name, and the
// 3-2-1 countdown back into the fight. The rules are in Combat.Specials (specials.js) and COMBAT.md.
//
//   const sel = Combat.Selector.create(host, { sfx(name, arg), note, now })   host: an element, or a function giving one
//   sel.open(ev) -> Promise<{ id, reason }>   ev is the engine's 'select' event. Resolves when a name
//                   is typed (reason 'pick'), on Esc ('skip') or when the time runs out ('time', id null)
//   sel.countdown({ name, color }) -> Promise   3, 2, 1, GO over the arena; resolves on GO
//   sel.close()  sel.isOpen()  sel.dispose()
//   sel.type(text)                              types into the open selector, for tests
// While it's open it takes every key (capture phase), so the page's own typing and its Esc menu
// never see them. A wrong letter shakes the card row and costs nothing: the pause is safe.
window.Combat = window.Combat || {};
Combat.Selector = (() => {
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // a small line drawing for each special, drawn in its colour and moving a little (css/combat.css)
  const ICON = {
    'data-spike': '<path class="a1" d="M10 40 L16 14 L22 40"/><path class="a2" d="M20 40 L26 6 L32 40"/><path class="a3" d="M30 40 L36 18 L42 40"/><path d="M4 41 H44"/>',
    // a wall of three hex plates
    'safe-mode': '<path class="a1" d="M6 16 L13 12 L20 16 V24 L13 28 L6 24 Z"/><path class="a2" d="M20 16 L27 12 L34 16 V24 L27 28 L20 24 Z"/><path class="a3" d="M13 28 L20 24 L27 28 V36 L20 40 L13 36 Z"/><path class="a1" d="M34 16 L41 12 V20"/>',
    'binary-rain': '<text class="a1" x="6" y="15">1</text><text class="a2" x="19" y="24">0</text><text class="a3" x="32" y="13">1</text><text class="a2" x="10" y="36">0</text><text class="a1" x="27" y="44">1</text><text class="a3" x="37" y="32">0</text>',
    // the bar graph of your last words, firing
    'echo-pulse': '<path class="e1" d="M6 44 V30"/><path class="e2" d="M13 44 V18"/><path class="e3" d="M20 44 V26"/><path class="e4" d="M27 44 V10"/><path class="e5" d="M34 44 V22"/><path class="e6" d="M41 44 V32"/>',
    'cryo-lock': '<path class="a1" d="M24 4 V44 M7 14 L41 34 M7 34 L41 14"/><path class="a2" d="M20 8 L24 12 L28 8 M20 40 L24 36 L28 40 M9 20 L13 18 L11 13 M39 28 L35 30 L37 35 M9 28 L13 30 L11 35 M39 20 L35 18 L37 13"/>',
    'electro-storm': '<path class="a1" d="M10 20 Q10 10 20 11 Q24 4 32 8 Q42 8 40 18 Q44 22 38 24 H12 Q6 23 10 20 Z"/><path class="a2" d="M24 24 L19 33 L25 33 L20 44"/>',
    'glitch-blade': '<path class="a1" d="M8 40 L36 12 L42 6 L40 14 L12 42 Z"/><path class="a2" d="M6 42 L12 36"/><path class="a3" d="M22 30 L30 22 M26 34 L34 26"/>',
    // a swarm: small packets in a cloud, each with a speed line, heading the same way
    'packet-storm': '<g class="sw"><rect class="p1" x="25" y="7" width="7" height="7"/><rect class="p2" x="35" y="17" width="8" height="8"/><rect class="p3" x="16" y="18" width="6" height="6"/><rect class="p1" x="27" y="27" width="7" height="7"/><rect class="p2" x="11" y="31" width="5" height="5"/><rect class="p3" x="21" y="38" width="6" height="6"/><path d="M18 10 H22 M28 21 H32 M6 21 H12 M18 31 H23 M2 33 H7 M12 41 H17"/></g>',
    // a burst of blades, long and short
    'neon-nova': '<path class="a2" d="M24 1 L26 20 L24 24 L22 20 Z M24 47 L22 28 L24 24 L26 28 Z M1 24 L20 22 L24 24 L20 26 Z M47 24 L28 26 L24 24 L28 22 Z"/><path class="a1" d="M24 24 L37 11 M24 24 L11 37 M24 24 L11 11 M24 24 L37 37"/>',
    // a braided beam
    'hyper-thread': '<path class="a1" d="M4 24 C10 12 16 12 22 24 S34 36 44 24"/><path class="a2" d="M4 24 C10 36 16 36 22 24 S34 12 44 24"/><path d="M40 18 L46 24 L40 30"/>',
    // a sweep: the bright edge and the grid dragging behind it
    'system-purge': '<path d="M6 8 V40 M12 8 V40 M18 8 V40 M6 16 H26 M6 24 H26 M6 32 H26"/><path class="a1" d="M28 4 V44"/><path class="a2" d="M33 14 L38 14 M33 30 L40 30"/>',
    'void-sphere': '<circle class="a1" cx="24" cy="24" r="8" fill="currentColor"/><ellipse class="a2" cx="24" cy="24" rx="20" ry="7"/>',
    'kernel-panic': '<path class="a1" d="M24 6 L44 40 H4 Z"/><path d="M24 18 V29 M24 33 V35"/>',
    'root-access': '<circle class="a1" cx="16" cy="24" r="8"/><path class="a2" d="M24 24 H44 M38 24 V31 M44 24 V29"/>',
    'quantum-split': '<circle class="a1" cx="16" cy="24" r="8"/><circle class="a2" cx="32" cy="24" r="8"/>',
    'combo-shield': '<path class="a1" d="M24 5 L41 15 V33 L24 43 L7 33 V15 Z"/><path d="M17 24 H31 M24 17 V31"/>',
    frenzy: '<path class="a1" d="M24 4 C30 14 38 18 34 30 C32 38 26 43 24 43 C18 43 12 38 12 30 C12 22 20 18 24 4 Z"/><path class="a2" d="M24 26 C27 30 28 34 24 38 C20 34 21 30 24 26 Z"/>',
  };
  const iconOf = id => `<svg viewBox="0 0 48 48" aria-hidden="true">${ICON[id] || '<circle class="a1" cx="24" cy="24" r="14"/><path class="a2" d="M24 10 V38 M10 24 H38"/>'}</svg>`;

  function create(host, o = {}) {
    const sfx = (n, a) => { try { if (o.sfx) o.sfx(n, a); } catch (e) {} };
    const now = () => performance.now();
    const R = Combat.Specials ? Combat.Specials.RULES : { pickMs: 10000, countMs: 700, goMs: 350 };
    let root = null, ev = null, typed = '', done = null, until = 0, raf = 0, tmo = [];
    // Gid, 4 Dec 2026: after a pick, "out of muscle memory we press space" and it sent a wrong word. From the pick to GO
    // every key is held back (the fight is paused anyway); for 0.7 s after GO a Space with nothing typed before it is dropped
    let guard = 0, graceUntil = 0, guardT = 0;
    function onGuard(e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (guard === 1) { e.preventDefault(); e.stopImmediatePropagation(); return; }
      if (performance.now() > graceUntil) { stopGuard(); return; }
      if (e.key === ' ') { e.preventDefault(); e.stopImmediatePropagation(); }
      stopGuard();
    }
    function startGuard() { clearTimeout(guardT); if (!guard) window.addEventListener('keydown', onGuard, true); guard = 1; guardT = setTimeout(stopGuard, 25000); }   // never longer than a 100 cutscene
    function graceGuard() { if (!guard) return; guard = 2; graceUntil = performance.now() + 700; clearTimeout(guardT); guardT = setTimeout(stopGuard, 750); }
    function stopGuard() { clearTimeout(guardT); if (guard) window.removeEventListener('keydown', onGuard, true); guard = 0; }
    const later = (ms, fn) => tmo.push(setTimeout(fn, ms));

    function build(e) {
      root = document.createElement('div');
      root.className = 'spx';
      root.dataset.t = e.index || 1;
      root.style.setProperty('--tc', e.color || '#2fe07a');
      const note = typeof o.note === 'function' ? o.note(e) : o.note;
      root.innerHTML = `<div class="spx-veil"></div>
        <div class="spx-panel" role="dialog" aria-label="Pick a special">
          <header class="spx-head">
            <span class="spx-combo"><b>${e.combo}</b> combo</span>
            <span class="spx-tier">${esc(e.name)}</span>
            <span class="spx-hint">Type a name to cast it. Esc skips.</span>
            <span class="spx-time"><i><i data-s="bar"></i></i><b data-s="secs">${Math.ceil(R.pickMs / 1000)}</b></span>
          </header>
          <ol class="spx-cards" data-s="cards">${e.cards.map((c, i) => `
            <li class="spx-card" data-id="${esc(c.id)}" style="--sc:${esc(c.color || e.color)}; --i:${i}">
              <span class="spx-ico">${iconOf(c.id)}</span>
              <span class="spx-name" data-name="${esc(c.name)}">${esc(c.name)}</span>
              <span class="spx-line">${esc(c.line)}</span>
              ${c.dmg ? `<span class="spx-dmg"><b>${esc(c.dmg)}</b>${/^\d+$/.test(c.dmg) ? ' dmg' : ''}</span>` : '<span class="spx-dmg buff">Buff</span>'}
            </li>`).join('')}</ol>
          ${note ? `<p class="spx-note">${esc(note)}</p>` : ''}
        </div>
        <div class="spx-count" data-s="count" hidden><b data-s="n"></b><span data-s="cname"></span><i class="spx-ring"></i></div>`;
      (typeof host === 'function' ? host() : host).appendChild(root);
      void root.offsetWidth;
      root.classList.add('on');
    }
    const $ = k => root && root.querySelector(`[data-s="${k}"]`);
    function paint() {
      if (!root) return;
      let lead = null;
      for (const li of root.querySelectorAll('.spx-card')) {
        const nm = li.querySelector('.spx-name'), w = nm.dataset.name;
        const hit = typed && w.startsWith(typed);
        li.classList.toggle('hot', !!hit);
        li.classList.toggle('dim', !!typed && !hit);
        nm.innerHTML = hit ? `<span class="ok">${esc(typed)}</span>${esc(w.slice(typed.length))}` : esc(w);
        if (hit) lead = li;
      }
      root.classList.toggle('typing', !!typed);
      return lead;
    }
    function tick() {
      if (!root || !done) return;
      const left = Math.max(0, until - now());
      const bar = $('bar'), secs = $('secs');
      if (bar) bar.style.transform = `scaleX(${(left / R.pickMs).toFixed(4)})`;
      if (secs) { const s = Math.ceil(left / 1000); if (secs.textContent !== String(s)) { secs.textContent = s; if (s <= 3 && s > 0) { sfx('selTick', s); root.classList.add('late'); } } }
      if (left <= 0) return finish(null, 'time');
      raf = requestAnimationFrame(tick);
    }
    function finish(id, reason) {
      if (!done) return;
      const res = done; done = null;
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKey, true);
      startGuard();
      if (id) {
        const li = root.querySelector(`.spx-card[data-id="${CSS.escape(id)}"]`);
        if (li) li.classList.add('picked');
        root.classList.add('chosen');
      } else root.classList.add('gone');
      res({ id, reason });
    }
    function key(k) {
      if (!done) return;
      if (k === 'Escape') { sfx('selSkip'); finish(null, 'skip'); return; }
      if (k === 'Backspace') { typed = typed.slice(0, -1); paint(); return; }
      if (k.length !== 1) return;
      const c = k.toLowerCase();
      if (!/[a-z ]/.test(c)) return;
      const next = typed + c;
      const names = ev.cards.map(x => x.name);
      if (!names.some(n => n.startsWith(next))) {
        sfx('selTypo');
        const row = $('cards');
        if (row) { row.classList.remove('shake'); void row.offsetWidth; row.classList.add('shake'); }
        return;
      }
      typed = next;
      sfx('selKey', typed.length);
      paint();
      const full = ev.cards.find(x => x.name === typed);
      if (full) finish(full.id, 'pick');
    }
    function onKey(e) {
      if (!done) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault(); e.stopImmediatePropagation();
      key(e.key);
    }
    // the viewers' copy (the Superboss watch page): the same cards, read only, with no keys and no timer
    function watch(e) {
      close();
      ev = e; typed = '';
      build(e);
      root.classList.add('watching');
      return api;
    }
    function open(e) {
      close();
      ev = e; typed = '';
      build(e);
      sfx('selOpen', e.index || 1);
      until = now() + R.pickMs;
      window.addEventListener('keydown', onKey, true);
      return new Promise(res => { done = res; raf = requestAnimationFrame(tick); paint(); });
    }
    // 3, 2, 1 and GO, with the chosen special's name under them
    function countdown(c = {}) {
      if (!root) build({ cards: [], combo: '', name: '', color: c.color, index: c.index || 1 });
      root.classList.add('counting');
      if (c.color) root.style.setProperty('--tc', c.color);
      const box = $('count'), n = $('n'), nm = $('cname');
      box.hidden = false;
      nm.textContent = c.name ? c.name.toUpperCase() : '';
      const step = (txt, i) => { n.textContent = txt; box.dataset.i = i; box.classList.remove('beat'); void box.offsetWidth; box.classList.add('beat'); };
      return new Promise(res => {
        [3, 2, 1].forEach((x, i) => later(i * R.countMs, () => { step(String(x), x); sfx('count', x); }));
        later(3 * R.countMs, () => { step('GO', 0); sfx('go', c.index || 1); root.classList.add('going'); graceGuard(); res(); });
        later(3 * R.countMs + R.goMs, () => close());
      });
    }
    function close(keepGuard) {
      if (done) { const r = done; done = null; r({ id: null, reason: 'closed' }); }
      if (guard === 1 && !keepGuard) graceGuard();   // a 100 special's cutscene keeps it until the countdown's GO
      cancelAnimationFrame(raf);
      tmo.forEach(clearTimeout); tmo = [];
      window.removeEventListener('keydown', onKey, true);
      if (root) { root.remove(); root = null; }
    }
    const api = {
      open, countdown, close, watch,
      isOpen: () => !!done,
      showing: () => !!root,
      type: text => { for (const ch of text) key(ch); },
      key,
      dispose: close,
    };
    return api;
  }
  // The whole pause, the same in every boss mode. The mode gives:
  //   me                  its Combat.create({ select: true }) engine
  //   host                the arena element the cards cover
  //   pause(on, info)     stop or restart its own clock (info.ms: how long it was paused, on resume)
  //   cast(result)        run a picked special exactly as a cast spell (effects, sounds, hits on timers)
  //   cine(result)        optional: play a 100 special's cutscene -> Promise (Combat.Specials.cine())
  //   sfx(name, arg), note(ev), shield()   optional
  // Returns { sel, busy(), off() }.
  function flow(o) {
    const sel = create(o.host, { sfx: o.sfx, note: o.note });
    let busy = false;
    async function run(ev) {
      if (busy) return;
      busy = true;
      const t0 = performance.now();
      try {
        o.pause(true, { ev });
        const r0 = await sel.open(ev);
        let r = null;
        if (r0.id) {
          const sp = Combat.spell(r0.id);
          r = o.me.pick(sp.word, { shield: o.shield ? o.shield() : false });
          if (r) o.sfx && o.sfx('sting', ev.index || 1);
          // a 100 special plays its cutscene now, with the fight still held; its hits land on GO through the
          // same cast path as any special (r.cineDone tells the mode not to play a spell effect on top)
          if (r && r.spell.cine && o.cine) { sel.close(true); await o.cine(r); r.hits = r.hits.map(h => ({ ...h, at: 0 })); r.cineDone = true; }
        } else if (r0.reason !== 'closed') o.me.skip(r0.reason);
        if (r0.reason === 'closed') { o.pause(false, { ms: performance.now() - t0 }); return; }
        await sel.countdown({ name: r ? r.spell.word : '', color: ev.color, index: ev.index });
        o.pause(false, { ms: performance.now() - t0, ev, result: r });
        if (r) o.cast(r);
      } catch (e) { console.error(e); sel.close(); o.pause(false, { ms: performance.now() - t0 }); }
      finally { busy = false; }
    }
    // the lead-in (engine.js): a bar over the arena says a special is coming, so the player finishes the word
    // and looks up; the cards replace it
    let soon = null, soonT = 0;
    const clearSoon = () => { clearTimeout(soonT); if (soon) soon.remove(); soon = null; };
    const offSoon = o.me.on('selectSoon', e => {
      clearSoon();
      const host = typeof o.host === 'function' ? o.host() : o.host;
      if (!host) return;
      const tier = Combat.Specials && Combat.Specials.tierFor ? Combat.Specials.tierFor(e.combo) : null;
      soon = document.createElement('div');
      soon.className = 'spx-soon';
      soon.setAttribute('role', 'status');
      soon.style.setProperty('--tc', (tier && tier.color) || '#2fe07a');
      soon.style.setProperty('--ms', e.ms + 'ms');
      soon.innerHTML = `<b>${e.combo}</b><span>Special ready${tier && tier.name ? ` <i>${esc(tier.name)}</i>` : ''}</span><em aria-hidden="true"></em>`;
      host.appendChild(soon);
      soonT = setTimeout(clearSoon, e.ms + 3000);
    });
    const offSel = o.me.on('select', ev => { clearSoon(); run(ev); });
    return { sel, busy: () => busy, off: () => { offSel(); offSoon(); clearSoon(); sel.dispose(); } };
  }
  return { create, flow, ICON };
})();
