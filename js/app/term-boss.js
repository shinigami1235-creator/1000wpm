// TermScene: the World Boss in Terminal mode (Art, 1 Dec 2026: "a stronger Mr. Robot vibe", "less
// stimulating to the eyes and brain"). Same fight, same rewards: boss.js builds this instead of
// BossScene (boss3d.js) when the Display mode in the typing options is Terminal, and three.js never
// loads. It takes the same calls BossScene does and writes them into text panels: an ops log, bars,
// an alert row with a countdown for a telegraphed attack, an ASCII portrait that takes the hits and
// the specials, the squad and the raid's top damage.
//
//   const scene = TermScene.mount(stageEl, { onImpact, onBoom, onFrame, peek })
//   peek() -> { st, feed, squad, me, mech, now, name, nph, wpm, acc, bat, phases, attackName, team }
//            (boss.js termPeek: read-only, polled 4 times a second)
//
// The panels are built inside the stage and beside it (.wbt-side and .wbt-tiers go into .wb); a few of
// boss.js's own overlays (status flags, callouts, tips) are moved into the panels and put back on
// dispose(), so the page can switch views mid-fight.
// Nothing here flashes more than twice a second and nothing moves the screen.
window.TermScene = (() => {
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmt = n => Math.round(n).toLocaleString('en-US');
  const pad = (n, w) => String(n).padStart(w, '0');
  const clock = d => `${pad(d.getHours(), 2)}:${pad(d.getMinutes(), 2)}:${pad(d.getSeconds(), 2)}`;
  const snake = s => String(s).toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '');
  const file = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  const TICK = 250;

  // a bar drawn in text: n cells, f filled
  const tbar = (f, n) => { const k = Math.max(0, Math.min(n, Math.round(f * n))); return '█'.repeat(k) + '░'.repeat(n - k); };

  function mount(host, opts = {}) {
    const peek = opts.peek || (() => null);
    const wb = host.closest('.wb') || host.parentNode;
    const page = wb.parentNode;
    let gone = false, paused = false, timer = 0;
    wb.classList.add('wbt');
    host.classList.add('wbt-stage');
    document.body.classList.add('term-on');

    // ---------- the panels ----------
    const top = document.createElement('div');
    top.className = 'wbt-top';
    top.innerHTML = `
      <section class="wbt-p wbt-art" aria-hidden="true">
        <pre class="wbt-pre" data-t="art"></pre>
        <span class="wbt-exec" data-t="exec"></span>
      </section>
      <section class="wbt-p wbt-id">
        <h3>// WORLD BOSS OPERATION</h3>
        <h1 class="wbt-name" data-t="name"></h1>
        <p class="wbt-meta" data-t="meta"></p>
        <div class="wbt-flags" data-t="flags"></div>
      </section>
      <section class="wbt-p wbt-int">
        <div class="wbt-row"><span>TARGET INTEGRITY</span><b class="red" data-t="hpp">100.0%</b></div>
        <div class="wbt-bar red"><i data-t="hpbar"></i><s data-t="hpmarks"></s></div>
        <div class="wbt-sub" data-t="hpn"></div>
        <div class="wbt-row"><span>TEAM FIREWALL</span><b data-t="fwp">0%</b></div>
        <div class="wbt-bar"><i data-t="fwbar"></i><s style="left:50%"></s><s style="left:75%"></s></div>
        <div class="wbt-sub" data-t="fwn"></div>
      </section>
      <section class="wbt-p wbt-log">
        <h3>// LIVE OPERATION LOG</h3>
        <ol class="wbt-lines" data-t="log" aria-live="off"></ol>
      </section>
      <section class="wbt-p wbt-net">
        <h3>// NETWORK TRAFFIC <span>raid dmg/s</span></h3>
        <canvas data-t="net" aria-hidden="true"></canvas>
        <div class="wbt-sub" data-t="netn"></div>
      </section>
      <section class="wbt-p wbt-ops">
        <h3>// OPERATORS (TOP DMG)</h3>
        <ol class="wbt-board" data-t="ops"></ol>
      </section>
      <div class="wbt-alert" data-t="alert" data-s="calm"></div>`;
    host.prepend(top);

    const side = document.createElement('aside');
    side.className = 'wbt-side';
    side.innerHTML = `
      <section class="wbt-p wbt-tree"><h3>// CTRL NETWORK</h3><ul data-t="tree"></ul></section>
      <section class="wbt-p wbt-squad"><h3>// SQUAD</h3><ol data-t="squad"></ol></section>
      <section class="wbt-p wbt-sys"><h3>// SYSTEM</h3><dl data-t="sys"></dl></section>
      <div class="wbt-brand"><b>CTRL</b><span>Control the chaos.</span><span>Terminal mode</span></div>`;
    wb.prepend(side);

    const tiers = document.createElement('div');
    tiers.className = 'wbt-tiers';
    tiers.setAttribute('aria-label', 'Combo tiers');
    const typeSec = wb.querySelector('.boss-type');
    if (typeSec) typeSec.after(tiers); else wb.append(tiers);
    const head = document.createElement('div');
    head.className = 'wbt-typehead';
    head.innerHTML = `<span>// TYPING INPUT</span><span class="wbt-popslot"></span><span class="wbt-payload" data-t="payload"></span>`;
    if (typeSec) typeSec.prepend(head);

    const $ = k => (top.querySelector(`[data-t="${k}"]`) || side.querySelector(`[data-t="${k}"]`) || head.querySelector(`[data-t="${k}"]`));
    const n = { art: $('art'), exec: $('exec'), name: $('name'), meta: $('meta'), flags: $('flags'), hpp: $('hpp'), hpbar: $('hpbar'), hpn: $('hpn'),
      fwp: $('fwp'), fwbar: $('fwbar'), fwn: $('fwn'), log: $('log'), net: $('net'), netn: $('netn'), ops: $('ops'), alert: $('alert'),
      tree: $('tree'), squad: $('squad'), sys: $('sys'), payload: $('payload') };

    // boss.js's own overlays that read better inside a panel: moved in now, put back on dispose
    const moved = [];
    function adopt(sel, into, where = 'append') {
      const x = host.querySelector(sel); if (!x || !into) return;
      moved.push([x, x.parentNode, x.nextSibling]);
      into[where](x);
    }
    adopt('.wb-status', n.flags);
    adopt('.wb-pop', head.querySelector('.wbt-popslot'));
    adopt('.wb-tip', top.querySelector('.wbt-log'));

    // ---------- the portrait ----------
    const ART = (window.TermArt && TermArt.syntax) || { lines: ['[ no portrait ]'], red: ['0'] };
    const AH = ART.lines.length, AW = Math.max(...ART.lines.map(l => l.length));
    // a fixed shuffle of the cells, so damage and the death erase the same cells every time
    const order = [];
    for (let r = 0; r < AH; r++) for (let c = 0; c < AW; c++) if ((ART.lines[r][c] || ' ') !== ' ') order.push(r * AW + c);
    let seed = 1234567;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    const GLYPH = '01#/\\<>{}[]=+*';
    const art = { frac: 1, phase: 0, weak: false, dead: 0, fx: null, jolt: 0, frozen: false };
    function artGrid() {
      const g = ART.lines.map(l => l.padEnd(AW).split(''));
      const red = ART.red.map(l => l.padEnd(AW, '0').split('').map(x => x === '1'));
      // HP lost wears the shell away: up to 30% of its cells by the end, the rest go at the death
      const wear = Math.floor(order.length * 0.3 * (1 - art.frac));
      const dead = Math.floor(order.length * art.dead);
      for (let i = 0; i < Math.max(wear, dead); i++) { const k = order[i], r = (k / AW) | 0, c = k % AW; g[r][c] = i < dead ? ' ' : (i % 3 ? '.' : ' '); red[r][c] = false; }
      // each phase corrupts a few more cells into code
      const bad = Math.floor(order.length * 0.015 * art.phase);
      for (let i = 0; i < bad; i++) { const k = order[order.length - 1 - i], r = (k / AW) | 0, c = k % AW; if (g[r][c] !== ' ') g[r][c] = GLYPH[(k * 7) % GLYPH.length]; }
      return { g, red };
    }
    let artKey = '';
    function paintArt(t) {
      const { g, red } = artGrid();
      let hot = null;
      if (art.fx) {
        const u = (t - art.fx.t0) / art.fx.ms;
        if (u >= 1) art.fx = null; else hot = art.fx.draw(g, u);
      }
      // a set of words knocks it back: the whole picture shifts one cell for a moment
      const jolt = t < art.jolt ? 1 : 0;
      const key = (hot ? 'fx' + Math.floor(t / 120) : '') + art.frac.toFixed(3) + art.phase + art.weak + art.dead.toFixed(2) + jolt + art.frozen;
      if (key === artKey) return;
      artKey = key;
      let html = '';
      for (let r = 0; r < AH; r++) {
        let line = '', run = '', cls = '';
        const flush = () => { if (run) line += cls ? `<b class="${cls}">${esc(run)}</b>` : esc(run); run = ''; };
        for (let c = 0; c < AW; c++) {
          const cc = c - jolt, ch = cc >= 0 ? g[r][cc] : ' ';
          const h = hot && hot[r] && hot[r][c];
          const k = h ? 'x' : cc >= 0 && red[r][cc] ? (art.weak ? 'w' : 'r') : '';
          if (k !== cls) { flush(); cls = k; }
          run += h || ch;
        }
        flush();
        html += line + '\n';
      }
      n.art.innerHTML = html;
    }
    // fit the portrait to its panel
    function fitArt() {
      const box = n.art.parentNode; if (!box) return;
      const w = box.clientWidth - 8, h = box.clientHeight - 8;
      const fs = Math.max(3, Math.min(w / (AW * 0.6), h / AH));
      n.art.style.fontSize = fs.toFixed(2) + 'px';
    }
    // a special's short effect over the portrait: one drawing, about a second, at 8 frames a second
    const FX = {
      rain: (g, u) => { const o = []; for (let c = 1; c < AW; c += 3) { const r0 = Math.floor((u * 1.4 - ((c * 37) % 11) / 22) * AH); for (let k = 0; k < 4; k++) { const r = r0 - k; if (r >= 0 && r < AH) (o[r] ||= [])[c] = (c + k) % 2 ? '1' : '0'; } } return o; },
      spike: (g, u) => { const o = [], hgt = Math.floor(Math.min(1, u * 2) * AH * 0.8); for (let c = 4; c < AW; c += 6) for (let k = 0; k < hgt - ((c * 13) % 7); k++) (o[AH - 1 - k] ||= [])[c] = k === hgt - 1 - ((c * 13) % 7) ? '^' : '|'; return o; },
      slash: (g, u) => { const o = [], d = Math.floor(u * (AW + AH)); for (let r = 0; r < AH; r++) for (let w = 0; w < 3; w++) { const c = d - (AH - r) + w; if (c >= 0 && c < AW) (o[r] ||= [])[c] = '/'; } return o; },
      bolt: (g, u) => { const o = []; let c = Math.floor(AW / 2); const end = Math.floor(Math.min(1, u * 1.6) * AH); for (let r = 0; r < end; r++) { c += ((r * 7) % 3) - 1; (o[r] ||= [])[c] = r % 2 ? '/' : '\\'; } return o; },
      ring: (g, u) => { const o = [], cx = AW / 2, cy = AH / 2, R = u * Math.max(AW * 0.6, AH); for (let r = 0; r < AH; r++) for (let c = 0; c < AW; c++) { const d = Math.hypot((c - cx) * 0.6, r - cy); if (Math.abs(d - R * 0.6) < 0.7) (o[r] ||= [])[c] = '*'; } return o; },
      scan: (g, u) => { const o = [], r = Math.floor(u * AH); if (r < AH) { o[r] = []; for (let c = 0; c < AW; c++) o[r][c] = '='; } return o; },
      frame: (g, u) => { const o = [], k = Math.floor((1 - u) * 3); for (let r = k; r < AH - k; r++) { (o[r] ||= [])[k] = '['; o[r][AW - 1 - k] = ']'; } return o; },
      lock: (g, u) => { const o = [], cy = Math.floor(AH / 2), cx = Math.floor(AW / 2), s = Math.max(2, Math.floor((1 - u) * 8) + 2); for (let c = cx - s * 2; c <= cx + s * 2; c++) { (o[cy - s] ||= [])[c] = '-'; (o[cy + s] ||= [])[c] = '-'; } for (let r = cy - s; r <= cy + s; r++) { (o[r] ||= [])[cx - s * 2] = '|'; o[r][cx + s * 2] = '|'; } return o; },
    };
    const FX_OF = { 'binary-rain': 'rain', 'data-spike': 'spike', 'glitch-blade': 'slash', 'electro-storm': 'bolt', 'neon-nova': 'ring', 'packet-storm': 'ring', 'echo-pulse': 'spike',
      'cryo-lock': 'lock', 'safe-mode': 'frame', 'combo-shield': 'frame', 'hyper-thread': 'scan', 'system-purge': 'scan', frenzy: 'scan', 'void-sphere': 'ring', 'kernel-panic': 'lock', 'root-access': 'scan', 'quantum-split': 'frame' };
    function artFx(kind, ms = 1100) { art.fx = { draw: FX[kind] || FX.scan, t0: performance.now(), ms }; }
    let execT = 0;
    function exec(text, cls) {
      n.exec.textContent = text; n.exec.className = 'wbt-exec on ' + (cls || '');
      clearTimeout(execT); execT = setTimeout(() => { if (!gone) n.exec.className = 'wbt-exec'; }, 1400);
    }

    // ---------- the log ----------
    const LOG_MAX = 40;
    const seen = new WeakSet();
    let lastOther = 0;
    function line(tag, text, cls, time) {
      const li = document.createElement('li');
      li.className = cls || '';
      li.innerHTML = `<time>${esc(time || clock(new Date()))}</time><b>[${esc(tag)}]</b><span>${esc(text)}</span>`;
      n.log.append(li);
      while (n.log.children.length > LOG_MAX) n.log.firstElementChild.remove();
      trimLog();
    }
    // only whole lines: the oldest go once the panel is full, so no line is ever cut in half
    function trimLog() {
      const li = n.log.lastElementChild; if (!li) return;
      const fit = Math.max(1, Math.floor(n.log.clientHeight / Math.max(1, li.offsetHeight)));
      while (n.log.children.length > fit) n.log.firstElementChild.remove();
    }
    const TAG = { alert: ['WARN', 'warn'], you: ['OK', 'ok'], mile: ['COMBO', 'combo'], shield: ['OK', 'ok'], add: ['OK', ''], '': ['INFO', ''] };
    // boss.js's raid feed, newest first: anything new goes into the log
    function pullFeed(p) {
      const f = p && p.feed; if (!f) return;
      const fresh = [];
      for (const h of f) { if (seen.has(h)) break; seen.add(h); fresh.push(h); }
      const t = performance.now();
      for (const h of fresh.reverse()) {
        if (h.sys) { line('SYS', h.text, 'sys', h.time); continue; }
        if (h.text) { const [tag, cls] = TAG[h.cls || ''] || TAG['']; line(tag, h.text, cls, h.time); continue; }
        // a hit: yours are logged once a payload lands (release); the raid's at most one every 2 s
        if (h.you) continue;
        if (t - lastOther < 2000) continue;
        lastOther = t;
        line('DMG', `${h.name} hit ${h.shield ? 'the firewall ' : ''}for ${fmt(h.dmg)}${h.crit ? ' crit' : ''}`, 'hit', h.time);
      }
    }

    // ---------- traffic: the raid's damage a second ----------
    const traffic = [];   // { raid, you } per second, newest last
    let bucket = { raid: 0, you: 0 }, bucketAt = performance.now();
    function addDmg(d, you) { bucket.raid += d; if (you) bucket.you += d; }
    function paintNet() {
      const t = performance.now();
      while (t - bucketAt >= 1000) { traffic.push(bucket); bucket = { raid: 0, you: 0 }; bucketAt += 1000; if (traffic.length > 90) traffic.shift(); }
      const cv = n.net, box = cv.parentNode;
      const W = Math.max(40, box.clientWidth - 16), H = Math.max(30, box.clientHeight - 54);
      const dpr = Math.min(2, devicePixelRatio || 1);
      if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = W + 'px'; cv.style.height = H + 'px'; }
      const g = cv.getContext('2d');
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, W, H);
      const bw = 4, gap = 2, N = Math.floor(W / (bw + gap)), list = traffic.slice(-N);
      const peak = Math.max(1, ...traffic.map(x => x.raid));
      // grid: four faint rows
      g.fillStyle = 'rgba(92,242,138,.10)';
      for (let k = 1; k < 4; k++) g.fillRect(0, Math.round(H * k / 4), W, 1);
      for (let i = 0; i < list.length; i++) {
        const x = W - (list.length - i) * (bw + gap), h = Math.max(1, Math.round(H * list[i].raid / peak)), hy = Math.round(H * list[i].you / peak);
        // drawn as stacked cells, the way the mockup's graph reads
        for (let y = 0; y < h; y += 3) { g.fillStyle = y < hy ? '#d9ffe6' : 'rgba(92,242,138,.62)'; g.fillRect(x, H - y - 2, bw, 2); }
      }
      const cur = list.length ? list[list.length - 1].raid : 0;
      const nt = `now ${fmt(cur)}/s  peak ${fmt(peak)}/s  you <b>${fmt(list.reduce((a, x) => a + x.you, 0))}</b>`;
      if (n.netn._h !== nt) { n.netn._h = nt; n.netn.innerHTML = nt; }
    }

    // ---------- threats on the shared clock ----------
    const evs = new Map(), blocked = new Set(), frozen = new Set();
    let fo = null, hurtAt = 0, alertKey = '';
    function threat(p) {
      const t = p.now, st = p.st, NAMEA = p.attackName || {};
      if (!st || st.defeatedAt) return null;
      const mine = new Map((p.mech || []).map(m => [m.id, m]));
      // a lock-on at you first: the dodge word is in your line
      const dodge = (p.mech || []).find(m => m.kind === 'dodge');
      if (dodge) return { s: 'red', k: 'lock' + dodge.id, title: 'LOCK-ON: YOU', left: dodge.due - t, total: dodge.total, act: 'DODGE', word: dodge.word };
      for (const e of evs.values()) {
        if (e.type === 'slam' && t >= e.start - 400 && t < (mine.get(e.id) ? mine.get(e.id).due : e.hit) + 300) {
          const m = mine.get(e.id), due = m ? m.due : e.hit;
          const L = (st.locked && st.locked[e.id]) || {}, nL = Object.keys(L).length, of = (st.raiders || []).length;
          const name = String(NAMEA[e.kind] || 'attack').toUpperCase();
          if (blocked.has(e.id) || !m) return { s: 'ok', k: 'b' + e.id, title: `${name} ${blocked.has(e.id) ? 'BLOCKED' : 'INCOMING'}`, left: due - t, total: e.hit - e.start, note: `SHIELD ${nL}/${of} LOCKED` };
          return { s: 'red', k: 's' + e.id, title: `${name} INCOMING`, left: due - t, total: m.total || (e.hit - e.start), note: `SHIELD ${nL}/${of} LOCKED${frozen.has(e.id) ? '  CRYO +' + Math.round(((m.due - e.hit) || 0) / 1000) + 's' : ''}`, act: 'BLOCK', word: m.word };
        }
      }
      if (st.brk) {
        const b = st.brk, f = Math.max(0, b.hp) / Math.max(1, b.max);
        return { s: 'red', k: 'brk', title: `${String(NAMEA.charge || 'charge').toUpperCase()} CHARGING`, left: b.hit - t, total: 6500, note: `BREAK ${tbar(1 - f, 10)} ${Math.round((1 - f) * 100)}%`, act: 'TYPE ANY WORD' };
      }
      if (fo && t < fo.end) {
        const ph = t < fo.charge ? 'DISENGAGE' : t < fo.clash ? 'CHARGE' : t < fo.resolve ? 'CLASH' : 'RESOLVE';
        return { s: 'warn', k: 'fo', title: `BEAM FACE-OFF: ${ph}`, left: (t < fo.clash ? fo.clash : fo.resolve) - t, total: fo.clash - fo.start, note: `POWER ${Math.round(Math.min(9.99, fo.power || 0) * 100)}%`, act: 'RESIST' };
      }
      const ret = (p.mech || []).filter(m => m.kind === 'return');
      if (ret.length) { const m = ret.reduce((a, b) => (a.due < b.due ? a : b)); return { s: 'warn', k: 'v', title: `PACKET FLOOD: ${ret.length} INBOUND`, left: m.due - t, total: m.total, act: 'SEND BACK', word: m.word }; }
      const adds = (p.mech || []).filter(m => m.kind === 'add');
      if (adds.length) { const m = adds.reduce((a, b) => (a.due < b.due ? a : b)); return { s: 'warn', k: 'a', title: `${adds.length} ${adds.length === 1 ? 'BUG' : 'BUGS'} HEALING TARGET`, left: m.due - t, total: m.total, act: 'DEBUG', word: m.word }; }
      if (st.weak && st.weak.until > t) return { s: 'ok', k: 'weak', title: `KERNEL OPEN x${st.weak.mult}`, left: st.weak.until - t, total: 6000, act: 'ATTACK' };
      return null;
    }
    function paintAlert(p) {
      const th = p && threat(p);
      if (!th) {
        const nx = p && p.next;
        const html = `<span class="wbt-al-t">// THREAT MONITOR</span><span class="wbt-al-n">${p && p.st && p.st.defeatedAt ? 'TARGET DOWN' : nx != null ? `no active threat. next attack in ${Math.max(0, Math.ceil(nx / 1000))}s` : 'no active threat'}</span>`;
        if (alertKey !== html) { alertKey = html; n.alert.dataset.s = 'calm'; n.alert.innerHTML = html; }
        return;
      }
      const secs = pad(Math.max(0, Math.ceil(th.left / 1000)), 2);
      const fill = th.total ? Math.max(0, Math.min(1, th.left / th.total)) : 0;
      const ico = th.s === 'ok' ? '' : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 L22 20 H2 Z"/><path d="M12 9 V14 M12 16.5 V17.5"/></svg>';
      const html = `${ico}<b class="wbt-al-t">${esc(th.title)} - ${secs}s</b>${th.note ? `<span class="wbt-al-n">${esc(th.note)}</span>` : ''}` +
        (th.act && th.act !== 'NONE' ? `<span class="wbt-al-x">EXECUTE: ${esc(th.act)}${th.word ? ` <kbd>${esc(th.word)}</kbd>` : ''}</span>` : '') + `<i class="wbt-al-bar"><i></i></i>`;
      if (alertKey !== html) { alertKey = html; n.alert.dataset.s = th.s; n.alert.innerHTML = html; }
      const bi = n.alert.querySelector('.wbt-al-bar i'); if (bi) bi.style.width = (fill * 100).toFixed(1) + '%';
    }

    // ---------- the rest of the panels, from boss.js's state ----------
    let opsKey = '', squadKey = '', treeKey = '', sysKey = '', tierKey = '', idKey = '';
    function paintId(p) {
      const st = p.st; if (!st) return;
      const ph = st.phase || 0, P = (p.phases || [])[ph] || { name: '' };
      const f = st.hp / st.maxHp;
      const meta = `TARGET 001 <i>|</i> PHASE ${ph + 1}/${p.nph}: <em>${esc(st.defeatedAt ? 'Down' : P.name)}</em> <i>|</i> RAIDERS ${(st.raiders || []).length}`;
      const key = p.name + meta;
      if (key !== idKey) { idKey = key; n.name.textContent = snake(p.name); n.meta.innerHTML = meta; }
      n.hpp.textContent = (f > 0 && f < 0.01 ? (100 * f).toFixed(2) : (100 * f).toFixed(1)) + '%';
      n.hpbar.style.width = (100 * f).toFixed(2) + '%';
      const hpn = `${fmt(Math.ceil(st.hp))} / ${fmt(st.maxHp)} HP`;
      if (n.hpn._h !== hpn) { n.hpn._h = hpn; n.hpn.innerHTML = hpn; }
      const T = p.team || { fw: 0 }, fw = Math.max(0, Math.min(100, T.fw || 0));
      n.fwp.textContent = Math.round(fw) + '%';
      n.fwbar.style.width = fw + '%';
      const root = T.rootUntil > p.now;
      const tierNow = root ? 'ROOT ACCESS: x1.5 through the firewall' : fw >= 75 ? 'OVERCLOCKED: every hit x1.2' : fw >= 50 ? 'HARDENED: attacks do half damage' : `${50 - Math.floor(fw)}% to HARDENED`;
      if (n.fwn.textContent !== tierNow) n.fwn.textContent = tierNow;
      if (!n.hpbar._marks) { n.hpbar._marks = true; const s = n.hpbar.nextElementSibling; s.outerHTML = (p.phases || []).slice(1, p.nph).map(x => `<s style="left:${x.at * 100}%"></s>`).join(''); }
    }
    function paintOps(p) {
      const st = p.st; if (!st || !st.raiders) return;
      const R = st.raiders, mi = R.findIndex(r => r.you);
      const list = R.slice(0, 5).map((r, i) => [r, i]);
      if (mi >= 5) list.push([R[mi], mi]);
      const html = list.map(([r, i]) => `<li class="${r.you ? 'you' : ''}"><span>#${i + 1}</span><b>${esc(r.you ? 'you' : r.name)}</b><em>${fmt(r.damage)}</em></li>`).join('');
      if (html !== opsKey) { opsKey = html; n.ops.innerHTML = html; }
    }
    const actAt = new Map();   // squad member -> [what, until]
    const BAD = new Set(['HIT', 'DOWN']);
    function paintSquad(p) {
      const sq = p.squad; if (!sq) return;
      const t = p.now, pn = performance.now();
      const html = sq.map(m => {
        const id = m.you ? 'you' : m.demoId || m.id;
        const a = actAt.get(id), flash = a && a[1] > pn ? a[0] : '';
        const locked = m.lockUntil && m.lockUntil > t;
        const st = m.down ? `DOWN ${Math.max(0, Math.ceil((m.downUntil - t) / 1000))}s` : locked ? `LOCK ${Math.max(0, (m.lockUntil - t) / 1000).toFixed(1)}s` : flash || `${m.hp}/${m.max}`;
        const cls = (m.you ? 'you ' : '') + (m.down ? 'down ' : '') + (locked ? 'lock ' : '') + (m.hp / m.max < 0.35 ? 'low ' : '') + (flash && !m.down && !locked ? (BAD.has(flash) ? 'bad' : 'good') : '');
        return `<li class="${cls}"><b>${esc(m.you ? 'you' : m.name)}</b><span class="wbt-hpt">${tbar(m.hp / m.max, 8)}</span><em>${esc(st)}</em>${m.you ? '' : `<kbd>${esc(m.handle)}</kbd>`}</li>`;
      }).join('');
      if (html !== squadKey) { squadKey = html; n.squad.innerHTML = html; }
    }
    function paintTree(p) {
      const st = p.st; if (!st) return;
      const ph = st.phase || 0, dead = !!st.defeatedAt;
      const files = (p.phases || []).slice(0, p.nph).map((x, i) => {
        const cls = dead || i < ph ? 'done' : i === ph ? 'on' : '';
        return `<li class="f ${cls}">${i === p.nph - 1 ? '└' : '├'}─ ${i + 1}_${esc(file(x.name))}.log${cls === 'done' ? ' <i>ok</i>' : ''}</li>`;
      }).join('');
      const html = `<li class="d">▸ .ops/</li><li class="d">▸ .payloads/</li><li class="d">▸ .logs/</li>
        <li class="d open">▾ world_boss/</li><li class="d open sub ${dead ? '' : 'on'}">▾ ${esc(snake(p.name))}/</li>${files}
        <li class="d">▸ squad/ <i>${(p.squad || []).length}</i></li><li class="d">▸ operators/ <i>${(st.raiders || []).length}</i></li>`;
      if (html !== treeKey) { treeKey = html; n.tree.innerHTML = html; }
    }
    function paintSys(p) {
      const you = p.squad && p.squad.find(m => m.you);
      const rows = [
        ['WPM', `${p.wpm}`, Math.min(1, p.wpm / 200)],
        ['ACC', `${Math.min(100, p.acc)}%`, Math.min(100, p.acc) / 100],
        ['INTEG', you ? `${you.hp}` : '-', you ? you.hp / you.max : 0],
        ['BATT', p.bat == null ? 'n/a' : `${p.bat}%`, p.bat == null ? 0 : p.bat / 100],
      ];
      const html = rows.map(([k, v, f]) => `<div class="${k === 'INTEG' && you && you.hp / you.max < 0.35 ? 'low' : ''}${k === 'BATT' && p.bat != null && p.bat < 15 ? 'low' : ''}"><dt>${k}</dt><dd>${esc(v)}</dd><dd class="wbt-cells">${tbar(f, 10)}</dd></div>`).join('');
      if (html !== sysKey) { sysKey = html; n.sys.innerHTML = html; }
    }
    function paintTiers(p) {
      const c = p.combat; if (!c || !window.Combat) return;
      const T = Combat.TIERS;
      const html = `<div class="wbt-combo"><span>COMBO</span><b>${c.combo}</b><em>${c.tier ? `x${T[c.tier].mult}` : 'x1'}</em></div>` + T.slice(1).map((x, i) => {
        const k = i + 1, on = c.tier === k, done = c.tier > k, nextUp = c.tier === k - 1;
        const prog = nextUp ? Math.max(0, Math.min(1, (c.combo - T[k - 1].at) / Math.max(1, x.at - T[k - 1].at))) : done || on ? 1 : 0;
        return `<div class="wbt-tier${on ? ' on' : ''}${done ? ' done' : ''}"><small>[${k}]</small><b>${x.at}</b><span>${esc(snake(x.name))}</span><em>x${x.mult}</em><i><i style="width:${(prog * 100).toFixed(0)}%"></i></i></div>`;
      }).join('');
      if (html !== tierKey) { tierKey = html; tiers.innerHTML = html; }
    }

    function tick() {
      if (gone) return;
      const p = peek();
      const t = performance.now();
      if (p) {
        pullFeed(p);
        paintId(p); paintOps(p); paintSquad(p); paintTree(p); paintSys(p); paintTiers(p); paintAlert(p);
        if (fo && p.now > fo.end) fo = null;
        for (const [id, e] of evs) if (p.now > (e.end || e.hit || 0) + 4000) evs.delete(id);
      }
      paintNet();
      trimLog();
      if (!paused) paintArt(t);
      if (opts.onFrame) try { opts.onFrame(); } catch (e) {}
    }

    // ---------- the scene interface boss.js drives ----------
    let lastStageF = 1, defeatT = 0;
    const ctl = {
      terminal: true,
      ready: Promise.resolve(true),
      setPhase(p, instant) { art.phase = p; if (!instant) artFx('scan', 900); },
      setFrac(f, instant) {
        if (!instant) for (const s of [0.75, 0.5, 0.25, 0.1]) if (lastStageF > s && f <= s) line('DMG', `Shell breached: ${Math.round(s * 100)}% integrity left`, 'hit');
        lastStageF = f; art.frac = f;
      },
      setShield() {},
      setWeak(on) { art.weak = on; if (on) artFx('lock', 900); },
      event(e, now) {
        if (!e || evs.has(e.id)) return;
        evs.set(e.id, e);
        const p = peek(), NAMEA = (p && p.attackName) || {};
        if (e.type === 'slam') line('WARN', `${NAMEA[e.kind] || 'attack'} winding up: ${((e.hit - now) / 1000).toFixed(1)}s to impact`, 'warn');
        else if (e.type === 'charge') line('WARN', `${NAMEA.charge || 'charge'} charging: ${((e.hit - now) / 1000).toFixed(1)}s. Every word breaks it`, 'warn');
        else if (e.type === 'volley') line('WARN', `${e.shots.length} packets launched`, 'warn');
        else if (e.type === 'faceoff') { fo = { start: e.start, charge: e.charge, clash: e.clash, resolve: e.resolve, end: e.end, power: 0 }; line('WARN', 'Beam face-off. Type the resistance words', 'warn'); }
      },
      hit(h) {
        addDmg(h.dmg || 0, !!h.you);
        if (h.you && h.kind === 'spell') exec(`-${fmt(h.dmg)}`, 'big');
        if (opts.onImpact) opts.onImpact(h, null, null);
      },
      // boss.js passes the payload (your words since the last shot, summed) as the fourth argument
      release(tier, power, onLand, h) {
        const T = window.Combat ? Combat.TIERS : null;
        if (onLand) onLand(null, null);
        paintPayload(0);
        art.jolt = performance.now() + 160;
        if (!h) return;
        addDmg(h.dmg, true);
        const tn = T && h.tier ? `  x${T[h.tier].mult} ${snake(T[h.tier].name)}` : '';
        line('DMG', `Payload: ${h.words} ${h.words === 1 ? 'word' : 'words'}, -${fmt(h.dmg)}${h.crit ? ' crit' : ''}${h.weak ? ' kernel open' : ''}${h.shield ? ' to firewall' : ''}${tn}`, 'you');
        exec(`-${fmt(h.dmg)}`, h.crit || h.weak ? 'big' : '');
      },
      returnShot() {},
      killAdd() {},
      block(id) { blocked.add(id); },
      stagger() { art.jolt = performance.now() + 300; artFx('slash', 700); },
      breakCharge() { line('OK', 'Overflow punch broken', 'ok'); artFx('ring', 800); },
      setHit() { art.jolt = performance.now() + 220; },
      hurt() {
        const t = performance.now();
        if (t - hurtAt < 600) return;   // a hit flashes the alert row once; never more than twice a second
        hurtAt = t;
        n.alert.classList.remove('hurt'); void n.alert.offsetWidth; n.alert.classList.add('hurt');
      },
      cast(id, c) {
        const sp = window.Combat && Combat.spell ? Combat.spell(id) : null;
        const hits = c && c.hits ? c.hits.length : 0;
        line('EXEC', `${sp ? sp.word : id}${hits ? `: ${hits} ${hits === 1 ? 'hit' : 'hits'}` : ''}`, 'exec');
        artFx(FX_OF[id] || 'scan', 1100);
        exec(`EXEC ${file(sp ? sp.word : id)}`, 'exec');
      },
      fizzle() { artFx('scan', 500); },
      aura() {},
      wave() { artFx('ring', 1200); },
      fxEvent(k) { if (k === 'ward') line('SYS', 'Safe mode took the hit', 'sys'); },
      react(k) { if (k === 'break') { line('DMG', 'Armour plates torn off', 'hit'); artFx('slash', 900); art.jolt = performance.now() + 400; } },
      freezeAttack(id) { frozen.add(id); },
      pause(on) { paused = !!on; },
      charge(level) { paintPayload(level); },
      feed() {},
      crew() {},
      act(who, kind) {
        if (kind === 'type') return;
        const word = { dodge: 'DODGED', covered: 'COVERED', hit: 'HIT', down: 'DOWN', up: 'BACK UP', revive: 'REVIVED', heal: 'HEALED' }[kind];
        if (word) actAt.set(who, [word, performance.now() + 1500]);
      },
      lock(who, ms) { if (who !== 'you') { const p = peek(), m = p && p.squad && p.squad.find(x => (x.demoId || x.id) === who); line('WARN', `Lock-on: ${m ? m.name : who}. ${(ms / 1000).toFixed(1)}s`, 'warn'); } },
      eject(kind) { line('WARN', kind === 'knock' ? 'Bot knocked out of the raid' : 'Battery empty. Bot left the raid', 'warn'); },
      faceoffPower(k) { if (fo) fo.power = k; },
      faceoffResult(win) { if (fo) fo.end = Math.min(fo.end, (peek() || {}).now || 0); artFx(win ? 'ring' : 'scan', 1000); },
      foInfo: () => (fo ? { ...fo } : null),
      cineCtx: () => ({ terminal: true, host, log: (tag, text) => line(tag, text, 'exec'), artFx }),
      defeat(instant) {
        line('SYS', 'Target down. Process terminated', 'sys');
        if (instant) { art.dead = 1; return; }
        const t0 = performance.now();
        clearInterval(defeatT);
        defeatT = setInterval(() => {
          const u = Math.min(1, (performance.now() - t0) / 2300);
          art.dead = u;
          if (u >= 1) { clearInterval(defeatT); if (!gone && opts.onBoom) opts.onBoom(); }
        }, 120);
      },
      revive() { clearInterval(defeatT); art.dead = 0; art.frac = 1; art.phase = 0; lastStageF = 1; blocked.clear(); frozen.clear(); evs.clear(); fo = null; line('SYS', 'New target online', 'sys'); },
      screen: () => null,
      info: () => ({ terminal: true, log: n.log.children.length, fx: art.fx ? 1 : 0 }),
      dispose() {
        gone = true;
        clearInterval(timer); clearInterval(defeatT); clearTimeout(execT);
        removeEventListener('resize', fitArt);
        for (const [x, parent, next] of moved.reverse()) { if (parent.isConnected) parent.insertBefore(x, next && next.parentNode === parent ? next : null); }
        top.remove(); side.remove(); tiers.remove(); head.remove();
        wb.classList.remove('wbt'); host.classList.remove('wbt-stage');
        document.body.classList.remove('term-on');
      },
    };
    function paintPayload(level) {
      const k = Math.round(level * 6);
      n.payload.innerHTML = k ? `PAYLOAD <b>${tbar(level, 6)}</b> ${k}/6` : '';
    }

    line('SYS', `Terminal link up. Target: ${(peek() && peek().name) || 'unknown'}`, 'sys');
    fitArt();
    addEventListener('resize', fitArt);
    requestAnimationFrame(fitArt);
    tick();
    timer = setInterval(tick, TICK);
    void page;
    return ctl;
  }

  return { mount };
})();
