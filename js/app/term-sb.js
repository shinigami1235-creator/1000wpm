// TermSB: the Superbosses in Terminal mode (Art, 1 Dec 2026: "a stronger Mr. Robot vibe", "less
// stimulating to the eyes"). superboss.js's Arena builds this instead of SuperScene (sb-scene.js) when the
// Display mode is Terminal, and three.js never loads. It takes the same calls (apply a snapshot, an event,
// pause, anchor) and draws the fight as panels: the boss as ASCII, its HP and Art's, an operation log, the
// heads, code lines or packets in play, an alert row with the attack coming and its countdown, and the
// combo tiers. The finisher is a short ASCII cut and a few log lines, never a camera move.
//   const sc = TermSB.mount(arenaRoot, { boss, onFrame })          a fight
//   const sc = TermSB.mount(previewBox, { boss, preview: true })   the lobby's picture of the boss
// The arena's own words, code lines, banners, counts and result card stay where superboss.js puts them;
// a few (the buffs, the code panel) are moved into a panel and put back on dispose().
window.TermSB = (() => {
  const K = () => window.TermKit;
  const TICK = 250;
  // what each wind-up is called on the alert row
  const ATTACK = { bite: 'FORK BITE', breath: 'ROOT BREATH', mend: 'PATCH MEND', slam: 'WAVE', overflow: 'OVERFLOW', laser: 'LASER', bomb: 'BOMB', spit: 'SPIT',
    lunge: 'LUNGE', sweep: 'TAIL SWEEP', breach: 'BREACH', dive: 'DIVE' };
  const name = k => ATTACK[k] || String(k || 'ATTACK').toUpperCase();

  function preview(host, opts) {
    const box = document.createElement('div');
    box.className = 'wbt sbt-preview';
    box.innerHTML = '<pre class="wbt-pre" aria-hidden="true"></pre>';
    host.append(box);
    const art = K().art(box.firstChild, window.TermArt && TermArt[opts.boss || 'hydra']);
    const fit = () => { art.fit(); art.paint(); };
    addEventListener('resize', fit); requestAnimationFrame(fit);
    return {
      terminal: true, ready: Promise.resolve(true),
      apply() {}, event() {}, anchor: () => null, screenRect: () => null, pause() {}, slow() {}, setReduce() {}, info: () => ({ terminal: true }),
      setBoss(id) { art.set(window.TermArt && TermArt[id]); fit(); },
      dispose() { removeEventListener('resize', fit); box.remove(); },
    };
  }

  function mount(root, opts = {}) {
    if (opts.preview) return preview(root, opts);
    const { esc, fmt, pad, snake, tbar, FX_OF } = K();
    let boss = opts.boss || 'hydra', B = window.SuperData ? SuperData.boss(boss) : { name: boss, n: 1 };
    let s = null, rx = 0, gone = false, paused = false, timer = 0;
    root.classList.add('wbt', 'sbt');
    root.dataset.boss = boss;
    document.body.classList.add('term-on');

    const top = document.createElement('div');
    top.className = 'sbt-top';
    top.innerHTML = `
      <section class="wbt-p wbt-art" aria-hidden="true"><pre class="wbt-pre" data-t="art"></pre><span class="wbt-exec" data-t="exec"></span></section>
      <section class="wbt-p wbt-id">
        <h3 data-t="no">// SUPERBOSS</h3>
        <h1 class="wbt-name" data-t="name"></h1>
        <p class="wbt-meta" data-t="meta"></p>
        <div class="wbt-flags" data-t="flags"></div>
      </section>
      <section class="wbt-p wbt-int">
        <div class="wbt-row"><span>TARGET INTEGRITY</span><b class="red" data-t="hpp">100.0%</b></div>
        <div class="wbt-bar red"><i data-t="hpbar"></i><s style="left:33.3%"></s><s style="left:66.6%"></s></div>
        <div class="wbt-sub" data-t="hpn"></div>
        <div class="wbt-row"><span>${esc((opts.who || 'Art').toUpperCase())} INTEGRITY</span><b data-t="artp">100</b></div>
        <div class="wbt-bar" data-t="artbarbox"><i data-t="artbar"></i></div>
        <div class="wbt-sub" data-t="artn"></div>
      </section>
      <section class="wbt-p wbt-log"><h3>// LIVE OPERATION LOG</h3><ol class="wbt-lines" data-t="log" aria-live="off"></ol></section>
      <section class="wbt-p wbt-ops sbt-tg"><h3 data-t="tgh">// TARGETS</h3><div class="sbt-tgs" data-t="tg"></div></section>
      <div class="wbt-alert" data-t="alert" data-s="calm"></div>`;
    root.prepend(top);
    const tiers = document.createElement('div');
    tiers.className = 'wbt-tiers';
    tiers.setAttribute('aria-label', 'Combo tiers');
    root.append(tiers);
    const typeBox = root.querySelector('.sb-type');
    const head = document.createElement('div');
    head.className = 'wbt-typehead';
    head.innerHTML = '<span>// TYPING INPUT</span><span class="wbt-popslot" data-t="call"></span><span class="wbt-payload" data-t="dps"></span>';
    if (typeBox) typeBox.prepend(head);

    const $ = k => top.querySelector(`[data-t="${k}"]`) || head.querySelector(`[data-t="${k}"]`);
    const n = {}; for (const k of ['art', 'exec', 'no', 'name', 'meta', 'flags', 'hpp', 'hpbar', 'hpn', 'artp', 'artbar', 'artbarbox', 'artn', 'log', 'tg', 'tgh', 'alert', 'call', 'dps']) n[k] = $(k);
    const art = K().art(n.art, window.TermArt && TermArt[boss]), A = art.state;
    const log = K().log(n.log), line = log.line;

    // the arena's own parts that read better inside a panel: moved in now, put back on dispose
    const moved = [];
    function adopt(sel, into) { const x = root.querySelector(sel); if (!x || !into || x.parentNode === into) return; moved.push([x, x.parentNode, x.nextSibling]); into.append(x); }
    adopt('.sb-buffs', n.flags);
    if (boss === 'compiler') adopt('.sb-code', n.tg);

    let execT = 0;
    function exec(text, cls) { n.exec.textContent = text; n.exec.className = 'wbt-exec on ' + (cls || ''); clearTimeout(execT); execT = setTimeout(() => { if (!gone) n.exec.className = 'wbt-exec'; }, 1400); }
    let callT = 0;
    function call(text, cls) { n.call.innerHTML = `<b class="sbt-call ${cls || ''}">&gt; ${esc(text)}</b>`; clearTimeout(callT); callT = setTimeout(() => { if (!gone) n.call.innerHTML = ''; }, 1100); }

    // ---------- the log ----------
    // Art's word hits are summed into one line a second or so; everything else gets its own line
    let burst = null;
    function flush() { if (!burst) return; const b = burst; burst = null; line('DMG', `${b.n} ${b.n === 1 ? 'word' : 'words'}, -${fmt(b.dmg)}${b.crit ? ` (${b.crit} crit)` : ''}`, 'you'); exec(`-${fmt(b.dmg)}`, b.crit ? 'big' : ''); }
    const winds = new Map();   // wind-ups that have no block word: kind -> { until, total }
    let neckUntil = 0, weakUntil = 0, lastWarn = '';
    const dps = [];
    function event(nm, d = {}) {
      const t = performance.now();
      switch (nm) {
        case 'hit': {
          dps.push({ t, a: d.amount || 0 });
          if (d.src === 'spell') return;   // a spell's hits are on its own [EXEC] line
          if (d.src && d.src !== 'word' && d.src !== 'stack' && d.src !== 'head') { line('DMG', `${{ sever: 'Head cut', weak: 'Weak point', packet: 'Packet back', fix: 'Bug fixed', counter: 'Counter' }[d.src] || d.src}: -${fmt(d.amount)}${d.crit ? ' crit' : ''}`, 'you'); A.jolt = t + 200; return; }
          burst ||= { n: 0, dmg: 0, crit: 0, at: t };
          burst.n++; burst.dmg += d.amount || 0; if (d.crit) burst.crit++;
          if (t - burst.at > 1400 || burst.n >= 6) { flush(); A.jolt = t + 160; }
          return;
        }
        case 'hurt': line('WARN', `Art hit: -${fmt(d.amount)}${d.src && d.src !== 'attack' ? ` (${String(d.src).toLowerCase()})` : ''}. ${d.hp} left`, 'warn'); call(`-${fmt(d.amount)}`, 'red'); flashAlert(); return;
        case 'windup': {
          const ms = d.ms || 1500;
          winds.set(d.kind, { until: t + ms, total: ms, n: d.n });
          const msg = `${name(d.kind).toLowerCase()} winding up${d.n ? `: ${d.n} at once` : `: ${(ms / 1000).toFixed(1)}s`}`;
          if (msg !== lastWarn) { lastWarn = msg; line('WARN', msg[0].toUpperCase() + msg.slice(1), 'warn'); }
          return;
        }
        case 'block': line('OK', `Blocked the ${name(d.attack).toLowerCase()}`, 'ok'); call('BLOCKED'); winds.delete(d.attack); return;
        case 'cancel': line('OK', `Interrupted the ${name(d.attack).toLowerCase()}`, 'ok'); call('INTERRUPTED'); winds.delete(d.attack); return;
        case 'shielded': case 'warded': line('OK', nm === 'shielded' ? 'Viewer shield took the hit' : 'Safe mode took the hit', 'ok'); call(nm === 'shielded' ? 'SHIELDED' : 'WARDED'); return;
        case 'sever': { const h = (B.heads || []).find(x => x.id === d.head); line('OK', `${h ? h.name : d.head} cut`, 'ok'); art.fx('slash', 700); return; }
        case 'regrow': { const h = (B.heads || []).find(x => x.id === d.head); line('WARN', `${h ? h.name : d.head} grew back at ${Math.round((d.frac || 0) * 100)}%`, 'warn'); return; }
        case 'neck': if (d.on) { neckUntil = t + (d.ms || 5000); line('OK', 'Neck open: core words x3 for 5s', 'ok'); art.fx('lock', 900); } else neckUntil = 0; return;
        case 'phase': line('SYS', `Phase ${d.n} of 3: ${d.line || ''}`, 'sys'); A.phase = d.n - 1; art.fx('scan', 900); return;
        case 'enrage': line('WARN', 'Enraged: it attacks faster and hits 50% harder', 'warn'); return;
        case 'finish': line('SYS', `Finish it: type "${d.phrase}"`, 'sys'); art.fx('lock', 1200); return;
        case 'finishFail': line('WARN', `Too slow. It healed to ${fmt(d.hp)} HP`, 'warn'); return;
        case 'compile': line('WARN', 'A line compiled with its bug in it', 'warn'); return;
        case 'fix': if (!d.auto) line('OK', d.inOrder ? 'Line fixed' : 'Line fixed out of order', 'ok'); return;
        case 'order': line('WARN', 'Bugs fixed out of order: combo floor down', 'warn'); return;
        case 'packet': if (!d.auto) line(d.returned ? 'OK' : 'WARN', d.returned ? 'Packet sent back' : 'A packet hit Art', d.returned ? 'ok' : 'warn'); return;
        case 'weakOpen': weakUntil = t + (d.ms || 1500); line('OK', 'Weak point open', 'ok'); return;
        case 'weak': if (d.hit) { art.fx('ring', 700); weakUntil = 0; } return;
        case 'decoy': line('WARN', 'Decoy hit: Art takes 8', 'warn'); return;
        case 'cast': {
          const hits = d.hits ? d.hits.length : 0;
          line('EXEC', `${d.word || d.spell}${hits ? `: ${hits} ${hits === 1 ? 'hit' : 'hits'}` : ''}${d.crowd ? ' (from the crowd)' : ''}`, 'exec');
          art.fx(FX_OF[d.spell] || 'scan', 1100); exec(`EXEC ${K().file(d.word || d.spell)}`, 'exec');
          return;
        }
        case 'fizzle': line('WARN', 'Spell fizzled on a typo', 'warn'); art.fx('scan', 500); return;
        case 'tier': if (d.up && window.Combat) { const T = Combat.TIERS[d.tier]; if (T) line('COMBO', `${T.name} at combo ${d.combo}: x${T.mult} damage`, 'combo'); } return;
        case 'comboDrop': if (d.from >= 10) line('WARN', `Combo dropped from ${d.from} to ${d.combo}`, 'warn'); return;
        case 'drop': case 'support': {
          if (nm === 'support' && d.drop) return;
          const it = window.SuperData ? SuperData.item(d.id) : null;
          line(d.kind === 'chaos' ? 'WARN' : 'INFO', `${d.buyer} sent ${it ? it.name : d.id}`, d.kind === 'chaos' ? 'warn' : '');
          return;
        }
        case 'hype': if (d.full && window.Combat) { const sp = Combat.spell(d.spell); line('COMBO', `Hype train: the crowd gave Art ${sp ? sp.word : 'a spell'}`, 'combo'); } return;
        case 'go': line('SYS', 'Fight on', 'sys'); return;
        case 'countdown': line('SYS', `${B.name}: link up. 3 seconds`, 'sys'); return;
        case 'win': finisher(d); return;
        case 'lose': flush(); line('WARN', 'Art is down. Fight lost', 'warn'); art.fx('scan', 1200); return;
        default: return;
      }
    }
    // the kill: the cross cut, the picture coming apart, and the numbers, inside the 2.2 s before the result card
    let deadT = 0;
    function finisher(r) {
      flush();
      line('SYS', 'Finish phrase accepted', 'sys');
      art.fx('cross', 900);
      n.exec.textContent = 'PROCESS TERMINATED'; n.exec.className = 'wbt-exec on big sbt-kill'; clearTimeout(execT);
      const t0 = performance.now();
      clearInterval(deadT);
      deadT = setInterval(() => {
        const u = (performance.now() - t0) / 1900;
        A.dead = Math.max(0, Math.min(1, (u - 0.15) / 0.85));
        if (u >= 1) clearInterval(deadT);
      }, 110);
      setTimeout(() => { if (!gone) line('DMG', `${snake(B.name)} terminated in ${Math.floor((r.ms || 0) / 60000)}:${pad(Math.floor((r.ms || 0) / 1000) % 60, 2)}`, 'you'); }, 700);
      setTimeout(() => { if (!gone) line('OK', `${r.wpm || 0} wpm, ${r.acc || 0}% accuracy, best combo ${r.bestCombo || 0}`, 'ok'); }, 1300);
    }
    let hurtAt = 0;
    function flashAlert() { const t = performance.now(); if (t - hurtAt < 600) return; hurtAt = t; n.alert.classList.remove('hurt'); void n.alert.offsetWidth; n.alert.classList.add('hurt'); }

    // ---------- the alert row ----------
    const left = x => (x.left == null ? null : Math.max(0, x.left - (performance.now() - rx)));
    function threat() {
      if (!s) return null;
      const t = performance.now();
      if (s.status === 'finish' && s.finish) return { s: 'ok', title: 'FINISH IT', left: left(s.finish), total: s.finish.total, act: 'TYPE', word: s.finish.phrase };
      if (s.status !== 'fight') return null;
      const tg = s.targets || [];
      const blocks = tg.filter(x => x.kind === 'block' && x.left != null).sort((a, b) => a.left - b.left);
      if (blocks.length) { const b = blocks[0]; return { s: 'red', title: `${name(b.attack)} INCOMING`, left: left(b), total: b.total, act: 'BLOCK', word: b.word, note: blocks.length > 1 ? `+${blocks.length - 1} more` : '' }; }
      for (const [k, w] of winds) { if (w.until > t) return { s: 'red', title: `${name(k)}${w.n ? ` x${w.n}` : ''} INCOMING`, left: w.until - t, total: w.total }; winds.delete(k); }
      const weak = tg.find(x => x.kind === 'weak');
      if (weak) return { s: 'ok', title: 'WEAK POINT OPEN', left: left(weak), total: weak.total, act: 'HIT x3', word: weak.word, note: tg.some(x => x.kind === 'decoy') ? 'the red word is a decoy' : '' };
      const pk = tg.filter(x => x.kind === 'packet');
      if (pk.length) { const p = pk.reduce((a, b) => ((a.left ?? 9e9) < (b.left ?? 9e9) ? a : b)); return { s: 'warn', title: `${pk.length} ${pk.length === 1 ? 'PACKET' : 'PACKETS'} INBOUND`, left: left(p), total: p.total, act: 'SEND BACK', word: p.word }; }
      if (neckUntil > t) return { s: 'ok', title: 'NECK OPEN x3', left: neckUntil - t, total: 5000, act: 'CORE WORDS' };
      return null;
    }
    let alertKey = '';
    function paintAlert() {
      const th = threat();
      if (!th) {
        const msg = !s ? '' : s.status === 'won' ? 'TARGET DOWN' : s.status === 'lost' ? `${esc((opts.who || 'Art').toUpperCase())} ${opts.who === 'You' ? 'ARE' : 'IS'} DOWN` : s.enraged ? 'no active threat. enraged' : `no active threat. enrage in ${Math.floor(Math.max(0, s.enrageIn) / 60000)}:${pad(Math.floor(Math.max(0, s.enrageIn) / 1000) % 60, 2)}`;
        const html = `<span class="wbt-al-t">// THREAT MONITOR</span><span class="wbt-al-n">${esc(msg)}</span>`;
        if (alertKey !== html) { alertKey = html; n.alert.dataset.s = 'calm'; n.alert.innerHTML = html; }
        return;
      }
      const secs = th.left == null ? '--' : pad(Math.max(0, Math.ceil(th.left / 1000)), 2);
      const fill = th.total && th.left != null ? Math.max(0, Math.min(1, th.left / th.total)) : 0;
      const html = `${th.s === 'ok' ? '' : K().WARN_SVG}<b class="wbt-al-t">${esc(th.title)} - ${secs}s</b>${th.note ? `<span class="wbt-al-n">${esc(th.note)}</span>` : ''}` +
        (th.act ? `<span class="wbt-al-x">EXECUTE: ${esc(th.act)}${th.word ? ` <kbd>${esc(th.word)}</kbd>` : ''}</span>` : '') + '<i class="wbt-al-bar"><i></i></i>';
      if (alertKey !== html) { alertKey = html; n.alert.dataset.s = th.s; n.alert.innerHTML = html; }
      const bi = n.alert.querySelector('.wbt-al-bar i'); if (bi) bi.style.width = (fill * 100).toFixed(1) + '%';
    }

    // ---------- the panels from the snapshot ----------
    let idKey = '', tgKey = '';
    function paint() {
      if (!s) return;
      const dial = window.SuperData ? SuperData.dial(s.dial) : null;
      const enr = s.enraged ? '<em>ENRAGED</em>' : `ENRAGE ${Math.floor(Math.max(0, s.enrageIn) / 60000)}:${pad(Math.floor(Math.max(0, s.enrageIn) / 1000) % 60, 2)}`;
      // an Outbreak's pace has no dial: its own name and the speed it asks for now
      const dn = s.dialName || (dial ? dial.name : s.dial || ''), dw = s.dialWpm || (dial ? dial.wpm : 0);
      const meta = `PHASE ${s.phase}/3 <i>|</i> ${esc(dn.toUpperCase())}${dw ? ` ${dw} WPM` : ''} <i>|</i> ${enr}`;
      const key = B.id + meta;
      if (key !== idKey) { idKey = key; n.no.textContent = `// SUPERBOSS ${pad(B.n || 1, 2)}`; n.name.textContent = snake(B.name); n.meta.innerHTML = meta; }
      const f = s.maxHp ? s.hp / s.maxHp : 1;
      n.hpp.textContent = (f > 0 && f < 0.01 ? (100 * f).toFixed(2) : (100 * f).toFixed(1)) + '%';
      n.hpbar.style.width = (100 * f).toFixed(2) + '%';
      const hpn = `${fmt(s.hp)} / ${fmt(s.maxHp)} HP`;
      if (n.hpn.textContent !== hpn) n.hpn.textContent = hpn;
      const ah = s.art.max ? s.art.hp / s.art.max : 1;
      n.artp.textContent = s.art.hp;
      n.artbar.style.width = (100 * ah).toFixed(1) + '%';
      n.artbarbox.classList.toggle('red', ah < 0.3); n.artp.classList.toggle('red', ah < 0.3);
      const an = `${s.art.wpm || 0} WPM  ${Math.round((s.art.acc ?? 1) * 100)}% ACC${s.art.shield ? `  SHIELD x${s.art.shield}` : ''}`;
      if (n.artn.textContent !== an) n.artn.textContent = an;
      A.frac = f;
      if (s.status !== 'won' && A.dead) A.dead = 0;
      K().tiers(tiers, { combo: s.art.combo, tier: s.art.tier });
      paintTargets();
    }
    function paintTargets() {
      const tg = s.targets || [];
      let html = '';
      if (boss === 'hydra' && s.b && s.b.heads) {
        n.tgh.textContent = '// HEADS';
        html = '<ol class="wbt-board sbt-heads">' + s.b.heads.map(h => {
          const st = h.up ? `${fmt(h.hp)}/${fmt(h.max)}` : `CUT ${Math.ceil((h.regrowIn || 0) / 1000)}s`;
          return `<li class="${esc(h.id)}${h.up ? '' : ' cut'}"><b>${esc(h.name.toUpperCase())}</b><span class="wbt-hpt">${tbar(h.up ? h.hp / Math.max(1, h.max) : 0, 10)}</span><em>${esc(st)}</em><small>${esc(h.role)}</small></li>`;
        }).join('') + '</ol>';
      } else if (boss === 'compiler') {
        n.tgh.textContent = '// BUILD.JS';
        return;   // the arena's own code lines sit in this panel
      } else {
        n.tgh.textContent = '// SEGMENTS';
        const list = tg.filter(x => ['weak', 'decoy', 'packet'].includes(x.kind));
        const dive = s.b && s.b.dive ? `<li class="warn"><b>DIVE</b><em>${Math.ceil(s.b.dive / 1000)}s</em></li>` : '';
        html = '<ol class="wbt-board sbt-segs">' + (list.length ? list.map(x => {
          const l = left(x), k = { weak: 'WEAK POINT', decoy: 'DECOY', packet: 'PACKET' }[x.kind];
          return `<li class="${x.kind}"><b>${k}</b><span>${esc(x.word)}</span><em>${l == null ? '' : (l / 1000).toFixed(1) + 's'}</em></li>`;
        }).join('') : '<li class="none"><span>no segment open</span></li>') + dive + '</ol>';
      }
      if (html !== tgKey) { tgKey = html; n.tg.innerHTML = html; }
    }
    function tick() {
      if (gone) return;
      const t = performance.now();
      if (burst && t - burst.at > 1400) flush();
      while (dps.length && t - dps[0].t > 5000) dps.shift();
      const v = Math.round(dps.reduce((a, x) => a + x.a, 0) / 5);
      const dh = v ? `DPS <b>${fmt(v)}</b>` : '';
      if (n.dps._h !== dh) { n.dps._h = dh; n.dps.innerHTML = dh; }
      if (s && s.status === 'fight' && boss !== 'compiler') paintTargets();
      paintAlert();
      log.trim();
      if (!paused) art.paint(t);
      // the arena's timer bars run on its own frame hook
      if (opts.onFrame) try { opts.onFrame(); } catch (e) {}
    }

    const ctl = {
      terminal: true,
      ready: Promise.resolve(true),
      apply(snap) {
        if (!snap) return;
        if (snap.boss && snap.boss !== boss) ctl.setBoss(snap.boss);
        s = snap; rx = performance.now();
        paint();
      },
      event(nm, d) { event(nm, d || {}); },
      anchor: () => null,
      screenRect: () => null,
      setBoss(id) {
        boss = id; B = window.SuperData ? SuperData.boss(id) : B; root.dataset.boss = id; art.set(window.TermArt && TermArt[id]);
        if (id === 'compiler') adopt('.sb-code', n.tg);
        idKey = ''; tgKey = '';
      },
      setReduce() {},
      pause(on) { paused = !!on; },
      slow() {},
      info: () => ({ terminal: true, boss, log: n.log.children.length }),
      bench: () => null, cam() {}, step() {}, model: () => null, artBot: () => null, cameraAt: () => null,
      cineCtx: () => ({ terminal: true, host: root, log: (tag, text) => line(tag, text, 'exec'), artFx: art.fx }),
      // a 100 special with no cutscene: its effect and its log line
      fx(id, r) { event('cast', { spell: id, word: r && r.spell ? r.spell.word : id, hits: r && r.hits }); },
      dispose() {
        gone = true;
        clearInterval(timer); clearInterval(deadT); clearTimeout(execT); clearTimeout(callT);
        removeEventListener('resize', art.fit);
        for (const [x, parent, next] of moved.reverse()) if (parent.isConnected) parent.insertBefore(x, next && next.parentNode === parent ? next : null);
        top.remove(); tiers.remove(); head.remove();
        root.classList.remove('wbt', 'sbt'); delete root.dataset.boss;
        document.body.classList.remove('term-on');
      },
    };
    line('SYS', `Terminal link up. Target: ${B.name}`, 'sys');
    art.fit();
    addEventListener('resize', art.fit);
    requestAnimationFrame(art.fit);
    tick();
    timer = setInterval(tick, TICK);
    return ctl;
  }

  return { mount };
})();
