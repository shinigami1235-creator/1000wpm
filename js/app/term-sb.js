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
    lunge: 'LUNGE', sweep: 'TAIL SWEEP', breach: 'BREACH', dive: 'DIVE', tubes: 'TUBE SLAM' };
  // Sovereign Protocol's own (his sweep is a sword, not the Leviathan's tail)
  const SOV = { slash: 'SLASH', sweep: 'SWEEP', panels: 'PANEL STRIKE', charge: 'CHARGE', volley: 'PANEL VOLLEY', rain: 'BLADE RAIN', clash: 'CLASH', portals: 'PORTAL BLADES', crown: 'CROWN' };
  // the Kernel Hydra's (5 Dec 2026): any head bites and breathes now, each in its element
  const HYD = { bite: 'BITE', breath: 'BREATH', combo: 'BITE COMBO', lunge: 'SKIM', storm: 'ELEMENT STORM', slam: 'WAVE', clash: 'CLASH', mend: 'PATCH MEND' };
  const nameOf = (k, boss) => (boss === 'sovereign' && SOV[k]) || (boss === 'hydra' && HYD[k]) || ATTACK[k] || String(k || 'ATTACK').toUpperCase();
  // how many a wind-up brings and how: the panel volley, the blade rain, the Crown and the Compiler's tubes come one
  // after another (they carry every), the portal blades as a pair
  const UNIT = { volley: d => (d.wheel ? 'wheel segments' : 'panels'), rain: () => 'blades', crown: () => 'swords', tubes: () => 'tubes', portals: () => 'blades' };
  const count = d => (d.n ? `${d.n}${UNIT[d.kind] ? ' ' + UNIT[d.kind](d) : ''}${d.every ? ', one after another' : ''}` : '');
  const cap = x => x[0].toUpperCase() + x.slice(1);
  // the special his charge brings
  const SPECIAL = { volley: 'panel volley', rain: 'blade rain', clash: 'the Clash', crown: 'the Crown' };
  const calm = () => !!(window.TypeOpts && TypeOpts.calm && TypeOpts.calm());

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
    const name = k => nameOf(k, boss);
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
    // the left column, as on the World Boss console (Gid, 4 Dec 2026: the Outbreak console "looks kinda empty",
    // "use the same layout that you use in the world boss"): the network tree, the operators, the traffic and your
    // system. Shown when the arena has no camera and chat column on its right (an Outbreak, or the stream view with
    // both off); terminal-sb.css lays it out.
    const nav = document.createElement('aside');
    nav.className = 'wbt-side sbt-nav';
    nav.innerHTML = `
      <section class="wbt-p wbt-tree"><h3>// CTRL NETWORK</h3><ul data-t="tree"></ul></section>
      <section class="wbt-p wbt-squad sbt-ops"><h3 data-t="opsh">// OPERATORS</h3><div data-t="ops"></div></section>
      <section class="wbt-p wbt-net"><h3>// NETWORK TRAFFIC <span>dmg/s</span></h3><canvas data-t="net" aria-hidden="true"></canvas><div class="wbt-sub"></div></section>
      <section class="wbt-p wbt-sys"><h3>// SYSTEM</h3><dl data-t="sys"></dl></section>
      ${K().ME_HTML}
      <div class="wbt-brand"><b>CTRL</b><span>Control the chaos.</span><span>Terminal mode</span></div>`;
    root.prepend(nav);
    const tiers = document.createElement('div');
    tiers.className = 'wbt-tiers';
    tiers.setAttribute('aria-label', 'Combo tiers');
    root.append(tiers);
    const typeBox = root.querySelector('.sb-type');
    const head = document.createElement('div');
    head.className = 'wbt-typehead';
    head.innerHTML = '<span>// TYPING INPUT</span><span class="wbt-popslot" data-t="call"></span><span class="wbt-payload" data-t="dps"></span>';
    if (typeBox) typeBox.prepend(head);

    const $ = k => top.querySelector(`[data-t="${k}"]`) || head.querySelector(`[data-t="${k}"]`) || nav.querySelector(`[data-t="${k}"]`);
    const n = {}; for (const k of ['art', 'exec', 'no', 'name', 'meta', 'flags', 'hpp', 'hpbar', 'hpn', 'artp', 'artbar', 'artbarbox', 'artn', 'log', 'tg', 'tgh', 'alert', 'call', 'dps', 'tree', 'ops', 'opsh', 'net', 'sys']) n[k] = $(k);
    const art = K().art(n.art, window.TermArt && TermArt[boss]), A = art.state;
    const log = K().log(n.log), line = log.line;
    const net = K().net(n.net, 'you');
    // the Outbreak's own operators list (outbreaks.js puts it over the arena) reads as this panel's body
    const stageEl = () => root.closest('.sb-stage') || root.parentNode;
    let opsBox = null;
    function adoptOps() {
      if (opsBox || gone) return;
      const x = stageEl() && stageEl().querySelector('.ob-team');
      if (!x) return;
      opsBox = x; moved.push([x, x.parentNode, x.nextSibling]); n.ops.append(x);
    }
    let treeKey = '', sysKey = '', opsKey = '';
    function paintNav() {
      if (!s || !nav.offsetParent) return;
      adoptOps();
      const ob = !!(stageEl() && stageEl().classList.contains('ob-stage'));
      const ph = Math.max(1, s.phase || 1), dead = s.status === 'won';
      const files = [1, 2, 3].map(i => { const cls = dead || i < ph ? 'done' : i === ph ? 'on' : ''; return `<li class="f ${cls}">${i === 3 ? '└' : '├'}─ ${i}_phase.log${cls === 'done' ? ' <i>ok</i>' : ''}</li>`; }).join('');
      const tree = `<li class="d">▸ .ops/  .payloads/  .logs/</li><li class="d open">▾ ${ob ? 'outbreaks' : 'superboss'}/</li><li class="d open sub ${dead ? '' : 'on'}">▾ ${esc(snake(B.name))}/</li>${files}<li class="d">▸ operators/</li>`;
      if (tree !== treeKey) { treeKey = tree; n.tree.innerHTML = tree; }
      if (!opsBox) {
        const ah = s.art.max ? s.art.hp / s.art.max : 1, who = opts.who || 'Art';
        const html = `<ol><li class="you"><b>${esc(who.toLowerCase())}</b><span class="wbt-hpt">${tbar(ah, 8)}</span><em>${s.art.hp}/${s.art.max}</em></li></ol>`;
        if (html !== opsKey) { opsKey = html; n.ops.innerHTML = html; }
      }
      const ah = s.art.max ? s.art.hp / s.art.max : 1, wpm = s.art.wpm || 0, acc = Math.round((s.art.acc ?? 1) * 100), combo = s.art.combo || 0;
      const rows = [['WPM', `${wpm}`, Math.min(1, wpm / 200)], ['ACC', `${acc}%`, acc / 100], ['INTEG', `${s.art.hp}`, ah], ['COMBO', `${combo}`, Math.min(1, combo / 200)]];
      const sys = rows.map(([k, v, f]) => `<div class="${k === 'INTEG' && ah < 0.35 ? 'low' : ''}"><dt>${k}</dt><dd>${esc(v)}</dd><dd class="wbt-cells">${tbar(f, 10)}</dd></div>`).join('');
      if (sys !== sysKey) { sysKey = sys; n.sys.innerHTML = sys; }
      K().me(nav.querySelector('[data-t="me"]'));
    }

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
        case 'teamHit': net.add(d.amount || 0, false); return;
        case 'hit': {
          dps.push({ t, a: d.amount || 0 }); net.add(d.amount || 0, true);
          if (d.src === 'spell') return;   // a spell's hits are on its own [EXEC] line
          if (d.src && d.src !== 'word' && d.src !== 'stack' && d.src !== 'head' && d.src !== 'dodge') { line('DMG', `${{ sever: 'Head cut', weak: 'Weak point', packet: 'Packet back', fix: 'Bug fixed', counter: 'Counter', clash: 'Clash' }[d.src] || d.src}: -${fmt(d.amount)}${d.crit ? ' crit' : ''}`, 'you'); art.kick(d.src === 'sever' || d.src === 'clash' || d.src === 'counter' ? 3 : 2, `-${fmt(d.amount)}`); return; }
          burst ||= { n: 0, dmg: 0, crit: 0, at: t };
          burst.n++; burst.dmg += d.amount || 0; if (d.crit) burst.crit++;
          art.kick(d.crit ? 2 : 1, `-${fmt(d.amount || 0)}`);
          if (t - burst.at > 1400 || burst.n >= 6) flush();
          return;
        }
        case 'hurt': line('WARN', `Art hit: -${fmt(d.amount)}${d.src && d.src !== 'attack' ? ` (${String(d.src).toLowerCase()})` : ''}. ${d.hp} left`, 'warn'); call(`-${fmt(d.amount)}`, 'red'); flashAlert(); return;
        case 'windup': {
          const ms = d.ms || 1500;
          winds.set(d.kind, { until: t + ms, total: ms, d });
          if (boss !== 'sovereign') art.windup(ms);   // he lights his own glow (sov.wind)
          const msg = (boss === 'sovereign' && sov.wind(d, ms)) || (d.n ? `${cap(name(d.kind).toLowerCase())}: ${count(d)}` : `${cap(name(d.kind).toLowerCase())} winding up: ${(ms / 1000).toFixed(1)}s`);
          if (msg !== lastWarn) { lastWarn = msg; line('WARN', msg, 'warn'); }
          return;
        }
        case 'block': line('OK', `Blocked the ${name(d.attack).toLowerCase()}`, 'ok'); call('BLOCKED'); winds.delete(d.attack); return;
        case 'cancel': line('OK', `Interrupted the ${name(d.attack).toLowerCase()}`, 'ok'); call('INTERRUPTED'); winds.delete(d.attack); if (boss !== 'sovereign') art.strike(true); art.kick(3); return;
        case 'shielded': case 'warded': line('OK', nm === 'shielded' ? 'Viewer shield took the hit' : 'Safe mode took the hit', 'ok'); call(nm === 'shielded' ? 'SHIELDED' : 'WARDED'); return;
        case 'sever': { const h = (B.heads || []).find(x => x.id === d.head); line('OK', `${h ? h.name : d.head} cut`, 'ok'); art.fx('slash', 700); return; }
        case 'regrow': { const h = (B.heads || []).find(x => x.id === d.head); line('WARN', `${h ? h.name : d.head} grew back at ${Math.round((d.frac || 0) * 100)}%`, 'warn'); return; }
        case 'neck': if (d.on) { neckUntil = t + (d.ms || 5000); line('OK', 'Neck open: core words x3 for 5s', 'ok'); art.fx('lock', 900); } else neckUntil = 0; return;
        case 'phase': line('SYS', `Phase ${d.n} of 3: ${d.line || ''}`, 'sys'); A.phase = d.n - 1; art.fx('scan', 900); if (boss === 'sovereign') sov.phase(d); return;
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
        case 'attack': if (boss === 'sovereign') sov.attack(d); return;
        case 'go': line('SYS', 'Fight on', 'sys'); sov.reset(); return;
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
      if (boss === 'sovereign') sov.kill();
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

    // ---------- Sovereign Protocol ----------
    // His portrait (term-art.js) carries a mask of his sword's cells. The charge lights his seams; a wind-up draws its
    // cut, cage, rain, portals or crown over him for a moment; the Clash holds two blades meeting over him, the contact
    // pushed up toward him as Art wins and down as he does, with a push bar on the alert row and in the KNIGHT panel;
    // a won Clash takes the sword out of his hand and sits him two rows lower, the sword on the floor beside him, until
    // he gets up. Through the Crown the swords still to come stay in a ring over his head. With Reduce flashing on
    // (TypeOpts.calm()) the drawings hold still instead of moving.
    const sov = (() => {
      let seq = null, down = false, downTotal = 0, killed = false, end = null, lastPhase = 1;
      const put = (o, W, H, r, c, ch) => { r = Math.round(r); c = Math.round(c); if (r >= 0 && r < H && c >= 0 && c < W) (o[r] ||= [])[c] = ch; };
      // a drawing over the portrait: moving, or held at its last frame when calm
      function play(draw, ms) { if (calm()) art.fx((u, W, H) => draw(1, W, H), ms); else art.fx(draw, ms); }
      const FX = {
        // the slash: a cut straight down the middle
        slash: (u, W, H) => { const o = []; for (let r = 0; r <= Math.min(H - 1, u * H); r++) put(o, W, H, r, W * 0.52, '|'); return o; },
        // the sweep: a cut across at chest height
        sweep: (u, W, H) => { const o = []; for (let c = 0; c <= Math.min(W - 1, u * W); c++) put(o, W, H, H * 0.4, W - 1 - c, '-'); return o; },
        // the panel strike: panels closing in from both sides
        panels: (u, W, H) => { const o = [], k = Math.round((1 - u) * 4); for (let r = 2; r < H - 2; r += 3) { put(o, W, H, r, k, '['); put(o, W, H, r, k + 1, '#'); put(o, W, H, r, W - 2 - k, '#'); put(o, W, H, r, W - 1 - k, ']'); } return o; },
        // the charge: a diamond round his core
        charge: (u, W, H) => { const o = [], cx = W * 0.55, cy = H * 0.3, R = 2 + u * 4; for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) if (Math.abs(Math.abs(c - cx) * 0.5 + Math.abs(r - cy) - R) < 0.5) put(o, W, H, r, c, '+'); return o; },
        // blade rain: blades dropping, ending stuck in the floor
        rain: (u, W, H) => { const o = []; for (let i = 0; i < 5; i++) { const c = 4 + i * (W - 8) / 4, r0 = Math.min(H - 1, Math.floor(Math.min(1, u * 1.3 - i * 0.06) * (H - 1))); for (let k = 0; k < 3; k++) put(o, W, H, r0 - k, c, k ? '|' : 'v'); put(o, W, H, r0 - 3, c, '+'); } return o; },
        // the portal blades (phase 3): two rings, a blade coming out of each
        portals: (u, W, H) => { const o = []; for (const [c0, d] of [[4, 1], [W - 5, -1]]) { put(o, W, H, 1, c0 - 1, '('); put(o, W, H, 1, c0 + 1, ')'); put(o, W, H, 0, c0, '_'); put(o, W, H, 2, c0, '-'); for (let k = 1; k <= u * 5; k++) put(o, W, H, 2 + k, c0 + d * k, d > 0 ? '\\' : '/'); } return o; },
        // the Crown (phase 3): six swords forming a ring over his head
        crown: (u, W, H) => { const o = [], cx = W * 0.55; for (let i = 0; i < 6 && i < Math.ceil(u * 6); i++) { const c = cx + (i - 2.5) * 4, r = 2 - Math.round(Math.abs(i - 2.5) * 0.6); put(o, W, H, r, c, '|'); put(o, W, H, r + 1, c, '+'); } return o; },
      };
      // the Clash: his blade comes down (u: how far), Art's comes up from the bottom left, and they meet at a row that
      // moves with the push. Phase 3's second lock comes down out of a portal at the top right. res: 'won' Art's blade
      // carries on up through his, 'lost' his carries on to the floor
      function clashCells(W, H, pos, u, stage, res) {
        const o = [], cx = Math.round(W * 0.52);
        const cr = Math.round((H - 1) * (0.55 - 0.3 * Math.max(-1, Math.min(1, pos))));
        const two = stage === 2, top = two ? [0, W - 3] : [0, cx];
        if (two) { put(o, W, H, 0, W - 4, '('); put(o, W, H, 0, W - 2, ')'); put(o, W, H, 1, W - 3, '-'); }
        const his = (r1, ch) => { const [r0, c0] = top; for (let r = r0 + (two ? 1 : 0); r <= r1; r++) put(o, W, H, r, two ? c0 + (cx - c0) * (r - r0) / Math.max(1, cr - r0) : cx, ch); };
        const arts = r1 => { for (let r = H - 1; r >= r1; r--) put(o, W, H, r, cx - (r - cr) * 1.6, '/'); };
        if (res === 'won') { arts(0); return o; }
        if (res === 'lost') { his(H - 1, two ? '/' : '|'); return o; }
        his(Math.round((cr - 1) * u), two ? '/' : '|');
        if (u >= 1) { arts(cr + 1); put(o, W, H, cr, cx, 'X'); put(o, W, H, cr, cx - 1, '<'); put(o, W, H, cr, cx + 1, '>'); }
        return o;
      }
      // his sword on the floor beside him while he is down
      const floorSword = (W, H) => { const o = []; '<=========+-'.split('').forEach((ch, i) => put(o, W, H, H - 1, W - 14 + i, ch)); return o; };
      const pushBar = (k, w) => `<span class="wbt-al-n sbt-push">ART ${tbar(Math.max(0, Math.min(1, (k + 1) / 2)), w)} ${esc(snake(B.name).replace(/_PROTOCOL$/, ''))}</span>`;

      function look() {
        if (!s) return;
        const b = s.b || {}, t = performance.now();
        root.dataset.sph = s.phase || 1;
        A.hot = !!b.charge && !killed;
        const isDown = (b.knocked || 0) > 0 && s.status === 'fight';
        if (isDown && !down) downTotal = b.knocked;
        if (!isDown && down && s.status === 'fight') line('SYS', 'He is back on his feet with his sword', 'sys');
        down = isDown;
        A.drop = down ? 2 : 0; A.dim = down;
        A.hide = down || killed ? 'sword' : null;
        const c = b.clash;
        if (c && !killed) {
          const pre = Math.max(0, c.left - c.total), inMs = c.stage === 2 ? 1500 : 1600;
          const u = c.live || calm() ? 1 : Math.round((1 - pre / inMs) * 8) / 8;
          const key = `c${c.stage}${u}${Math.round(c.pos * 24)}`;
          if (!A.over || A.over.key !== key) A.over = { key, draw: (W, H) => clashCells(W, H, c.pos, u, c.stage, null) };
          end = null;
        } else if (end && t < end.until && !killed) {
          const key = 'e' + end.res + end.stage;
          if (!A.over || A.over.key !== key) A.over = { key, draw: (W, H) => clashCells(W, H, end.pos, 1, end.stage, end.res) };
        } else if (down && !killed) {
          if (!A.over || A.over.key !== 'floor') A.over = { key: 'floor', draw: floorSword };
        } else if (seq && seq.kind === 'crown' && !killed) {
          // the swords still in the ring over his head
          const k = Math.max(0, seq.n - seq.done), key = 'crown' + k;
          if (!A.over || A.over.key !== key) A.over = { key, draw: (W, H) => FX.crown(k / 6, W, H) };
        } else A.over = null;
      }
      function wind(d, ms) {
        const secs = (ms / 1000).toFixed(1);
        if (d.kind === 'charge') { play(FX.charge, Math.min(1800, ms)); return `Charging a special: ${SPECIAL[d.special] || d.special} in ${secs}s`; }
        if (d.kind === 'clash') {
          const lead = d.lodged > 0 ? `. ${d.lodged} ${d.lodged === 1 ? 'blade' : 'blades'} in the floor put you ${Math.round(d.lead * 100)}% ahead` : d.lead < 0 ? '. No blade in the floor: he starts 10% ahead' : '';
          return `Clash in ${secs}s: he comes down with an overhead slash. Type the line to push his blade back, ${(d.len / 1000).toFixed(0)}s${lead}`;
        }
        if (d.kind === 'slash' || d.kind === 'sweep' || d.kind === 'panels') {
          play(FX[d.kind], 900);
          return `${cap(name(d.kind).toLowerCase())} in ${secs}s: block it${d.fx === 'slice' ? '. It cuts 2 words ahead in half' : ''}`;
        }
        if (d.kind === 'volley' || d.kind === 'rain' || d.kind === 'crown' || d.kind === 'portals') {
          if (d.kind !== 'volley') play(FX[d.kind], d.kind === 'portals' ? 900 : 1500); else play(FX.panels, 900);
          if (d.kind !== 'portals') seq = { kind: d.kind, n: d.n, done: 0, hit: 0 };
          const how = d.kind === 'crown' ? 'type each SHOOT word to shoot it down' : 'type each DODGE word';
          return `${cap(name(d.kind).toLowerCase())}: ${count(d)}. ${cap(how)}${d.fx === 'gap' ? `. A hit knocks a letter out of ${d.fxN || 2} words ahead` : ''}`;
        }
        return '';
      }
      function attack(d) {
        const t = performance.now();
        switch (d.kind) {
          case 'panel': case 'blade': case 'crownSword':
            if (seq) { seq.done++; if (d.hit) seq.hit++; }
            if (!d.hit) call(d.kind === 'crownSword' ? 'SHOT DOWN' : 'DODGED');
            return;
          case 'volleyEnd': case 'rainEnd': case 'crownEnd': {
            const n = seq ? seq.n : 0, hits = d.hits || 0, what = { volleyEnd: 'Panel volley', rainEnd: 'Blade rain', crownEnd: 'Crown' }[d.kind];
            const done = d.kind === 'crownEnd' ? 'shot down' : 'dodged', unit = { volleyEnd: 'panels', rainEnd: 'blades', crownEnd: 'swords' }[d.kind];
            line(hits ? 'WARN' : 'OK', `${what} over: ${n - hits} of ${n} ${unit} ${done}${d.kind === 'rainEnd' ? `, ${d.lodged || 0} in the floor` : ''}`, hits ? 'warn' : 'ok');
            seq = null; return;
          }
          case 'clashTurn':
            line('WARN', `First lock won. He drives his sword into a portal and it comes down behind the bot: second lock in ${((d.ms || 1500) / 1000).toFixed(1)}s, ${((d.len || 3500) / 1000).toFixed(1)}s to push`, 'warn');
            call('SECOND LOCK', 'red');
            return;
          case 'clash':
            end = { res: d.won ? 'won' : 'lost', stage: d.stage || 1, pos: d.pos || 0, until: t + 1500 };
            if (d.won) { line('OK', `Clash won${d.stage === 2 ? ' on both locks' : ''}: his sword is out of his hand and he is down for ${d.stage === 2 ? 6 : 4}s. The line hits him twice as hard`, 'ok'); exec('DISARMED', 'big'); call('CLASH WON'); }
            else { line('WARN', `Clash lost${d.stage === 2 ? ' on the second lock' : ''}: his blade got through and knocked the bot down`, 'warn'); exec('CLASH LOST', 'big red'); call('CLASH LOST', 'red'); }
            return;
          default: return;
        }
      }
      const NEW = { 2: 'New: the Clash. His slash and sweep now cut 2 words ahead in half. His seams turn red', 3: 'New: blades through two portals, blade rain, the Crown of swords, and a second lock in the Clash. His armour turns gold' };
      function phase(d) { if (NEW[d.n] && d.n > lastPhase) line('SYS', NEW[d.n], 'sys'); lastPhase = d.n; seq = null; end = null; A.over = null; }
      // the alert row: the Clash with its push bar, the charge, the knockdown, then the words in the line to block or dodge
      function threat(t) {
        if (s.status !== 'fight') return null;
        const b = s.b || {};
        if (b.clash) { const c = b.clash; return { s: 'red', title: c.stage === 2 ? 'CLASH: SECOND LOCK' : 'CLASH', left: left(c), total: c.live ? c.total : null, act: c.live ? 'PUSH' : '', word: c.live ? 'type the line' : '', note: c.live ? '' : 'he is coming down', push: c.pos }; }
        if (b.charge) return { s: 'warn', title: `CHARGING: ${(SPECIAL[b.charge.kind] || b.charge.kind).toUpperCase()}`, left: left(b.charge), total: 2000 };
        const L = lit(), blk = L.find(x => x.kind === 'block'), pk = L.filter(x => x.kind === 'packet');
        if (blk) { const w = [...winds].find(([k, x]) => ['slash', 'sweep', 'panels'].includes(k) && x.until > t - 4000); return { s: 'red', title: `${w ? name(w[0]) : 'ATTACK'} INCOMING`, left: left(blk), total: blk.total, act: 'BLOCK', word: blk.word, note: pk.length ? `+${pk.length} to ${pk[0].label === 'SHOOT' ? 'shoot' : 'dodge'}` : '' }; }
        if (pk.length) {
          const p = pk[0], shoot = p.label === 'SHOOT', unit = shoot ? 'sword' : seq && seq.kind === 'volley' ? 'panel' : 'blade';
          const what = `${pk.length} ${unit.toUpperCase()}${pk.length === 1 ? '' : 'S'}`;
          return { s: 'warn', title: shoot ? `CROWN: ${what} THROWN` : `${what} INBOUND`, left: left(p), total: p.total, act: shoot ? 'SHOOT' : 'DODGE', word: p.word, note: seq ? `${seq.done} of ${seq.n} done` : '' };
        }
        if (down) return { s: 'ok', title: 'HE IS DOWN: DOUBLE DAMAGE', left: b.knocked, total: downTotal || 4000, act: 'HIT HIM', word: 'type the line' };
        return null;
      }
      // the words lit in the one line to block, dodge or shoot: { kind, label, word, left (ms at the snapshot), total }
      function lit() {
        const L = s && s.line; if (!L || !L.tags) return [];
        const words = [L.cur, ...(L.next || [])], out = [];
        L.tags.forEach((g, i) => {
          if (!g || !g.first || (g.kind !== 'block' && g.kind !== 'packet')) return;
          let j = i; while (j < L.tags.length - 1 && L.tags[j] && !L.tags[j].last) j++;
          out.push({ kind: g.kind, label: g.label || (g.kind === 'block' ? 'BLOCK' : 'DODGE'), word: words.slice(i, j + 1).join(' '), left: g.ms ? Math.max(0, g.ms - g.el) : null, total: g.ms || null });
        });
        return out;
      }
      function panel() {
        const b = s.b || {}, row = (cls, k, v, e) => `<li class="${cls}"><b>${k}</b><span>${esc(v)}</span><em>${esc(e || '')}</em></li>`;
        const c = b.clash;
        let stance;
        if (killed || s.status === 'won') stance = row('decoy', 'STANCE', 'terminated', '');
        else if (c) stance = row('warn', 'STANCE', c.live ? (c.stage === 2 ? 'second lock, through a portal' : 'blades locked') : 'coming down', `${(Math.max(0, c.left) / 1000).toFixed(1)}s`);
        else if (b.charge) stance = row('packet', 'STANCE', `charging ${SPECIAL[b.charge.kind] || b.charge.kind}`, `${(b.charge.left / 1000).toFixed(1)}s`);
        else if (seq) stance = row('packet', 'STANCE', `${name(seq.kind).toLowerCase()} ${seq.done}/${seq.n}`, seq.hit ? `${seq.hit} hit` : '');
        else if (down) stance = row('weak', 'STANCE', 'down, sword on the floor', `${(b.knocked / 1000).toFixed(1)}s`);
        else stance = row('', 'STANCE', 'on guard, sword in hand', '');
        const k = c ? Math.max(0, Math.min(1, (c.pos + 1) / 2)) : 0.5;
        const push = c ? row(c.pos >= 0 ? 'weak' : 'decoy', 'CLASH', `ART ${tbar(k, 12)} HIM`, `${Math.round(k * 100)}%`)
          : row('none', 'CLASH', s.phase >= 2 ? (s.phase >= 3 ? 'two locks, from a portal' : 'can come with his charge') : 'from phase 2', '');
        const lodged = c ? c.lodged : b.volley && b.volley.rain ? b.volley.lodged : 0;
        const floor = lodged ? row('weak', 'FLOOR', `${lodged} ${lodged === 1 ? 'blade' : 'blades'} stuck`, c ? `+${lodged * 8}%` : '') : '';
        const L = lit().slice(0, 4).map(x => row(x.kind === 'block' ? 'decoy' : x.label === 'SHOOT' ? 'weak' : 'packet', x.label, x.word, x.left == null ? '' : `${(Math.max(0, x.left - (performance.now() - rx)) / 1000).toFixed(1)}s`)).join('');
        return '<ol class="wbt-board sbt-segs sbt-sov">' + stance + push + floor + L + '</ol>';
      }
      return {
        look, wind, attack, phase, threat, panel, pushBar,
        kill() { killed = true; A.over = null; A.hide = 'sword'; A.hot = false; },
        reset() { seq = null; down = false; killed = false; end = null; lastPhase = 1; A.over = null; A.hide = null; A.drop = 0; A.dim = false; A.hot = false; },
      };
    })();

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
      if (boss === 'sovereign') { const th = sov.threat(t); if (th) return th; }
      for (const [k, w] of winds) { if (w.until > t) return { s: 'red', title: w.d && w.d.n ? `${name(k)}: ${count(w.d).toUpperCase()}` : `${name(k)} INCOMING`, left: w.until - t, total: w.total }; winds.delete(k); }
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
      const html = `${th.s === 'ok' ? '' : K().WARN_SVG}<b class="wbt-al-t">${esc(th.title)} - ${secs}s</b>${th.note ? `<span class="wbt-al-n">${esc(th.note)}</span>` : ''}${th.push != null ? sov.pushBar(th.push, 16) : ''}` +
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
      if (boss === 'sovereign') sov.look();
      K().tiers(tiers, { combo: s.art.combo, tier: s.art.tier });
      paintTargets();
    }
    function paintTargets() {
      const tg = s.targets || [];
      let html = '';
      if (boss === 'hydra' && s.b && s.b.heads) {
        n.tgh.textContent = '// HEADS';
        html = '<ol class="wbt-board sbt-heads">' + s.b.heads.filter(h => !h.absent).map(h => {
          const st = h.up ? `${fmt(h.hp)}/${fmt(h.max)}` : `CUT ${Math.ceil((h.regrowIn || 0) / 1000)}s`;
          return `<li class="${esc(h.id)}${h.up ? '' : ' cut'}"><b>${esc(h.name.toUpperCase())}</b><span class="wbt-hpt">${tbar(h.up ? h.hp / Math.max(1, h.max) : 0, 10)}</span><em>${esc(st)}</em><small>${esc(h.role)}</small></li>`;
        }).join('') + '</ol>';
      } else if (boss === 'sovereign') {
        n.tgh.textContent = '// KNIGHT';
        html = sov.panel();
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
      paintNav(); net.paint();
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
        sov.reset(); delete root.dataset.sph;
        idKey = ''; tgKey = '';
      },
      setReduce() {},
      pause(on) { paused = !!on; art.hold(paused); },
      slow() {},
      info: () => ({ terminal: true, boss, log: n.log.children.length }),
      bench: () => null, cam() {}, step() {}, model: () => null, artBot: () => null, cameraAt: () => null,
      cineCtx: () => ({ terminal: true, host: root, log: (tag, text) => line(tag, text, 'exec'), artFx: art.fx }),
      // a 100 special with no cutscene: its effect and its log line
      fx(id, r) { event('cast', { spell: id, word: r && r.spell ? r.spell.word : id, hits: r && r.hits }); },
      dispose() {
        gone = true;
        art.strike(true);
        clearInterval(timer); clearInterval(deadT); clearTimeout(execT); clearTimeout(callT);
        removeEventListener('resize', art.fit);
        for (const [x, parent, next] of moved.reverse()) if (parent.isConnected) parent.insertBefore(x, next && next.parentNode === parent ? next : null);
        top.remove(); nav.remove(); tiers.remove(); head.remove();
        root.classList.remove('wbt', 'sbt'); delete root.dataset.boss; delete root.dataset.sph;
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
