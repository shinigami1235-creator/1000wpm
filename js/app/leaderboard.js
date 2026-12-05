// #/leaderboard: Art's real record and this device's runs, one tab per mode.
// The global board needs the server so nothing here comes from other players.
Router.register('leaderboard', (() => {
  const TABS = [
    { id: '60', name: '60s', modes: ['time-60'], art: true },
    { id: '30', name: '30s', modes: ['time-30'], art: true },
    { id: '15', name: '15s', modes: ['time-15'], art: true },
    { id: '120', name: '120s', modes: ['time-120'], art: true },
    { id: 'words', name: 'Words', modes: ['words-25', 'words-50', 'words-100'], art: true },
    { id: 'quote', name: 'Quote', modes: ['quote', 'custom'], art: true },
    { id: 'breach', name: 'Breach', modes: ['horde-1', 'horde-2', 'horde-3', 'horde-4', 'horde-5'], score: true },
    { id: 'race', name: 'Race', modes: ['race-art', 'race-best', 'race-duo'], art: true },
    { id: 'boss', name: 'World boss', modes: ['world-boss'], score: true, label: 'Damage' },
    { id: 'endless', name: 'Breach endless', custom: true },
    { id: 'rush', name: 'Boss rush', custom: true },
    { id: 'rooms', name: 'Rooms', custom: true },
    { id: 'duel', name: 'Duels', custom: true },
  ];
  const LOGO = `<svg class="green" viewBox="0 0 64 64" style="width:34px;height:34px;border:1px solid var(--line);padding:3px;background:var(--bg)" aria-hidden="true"><use href="#i-logo"/></svg>`;
  let el, tab = '60', chapter = 0, diff = 'all', endKind = 'endless', off = [], poll = 0, pod = null, podSeq = 0;
  const DIFFS = [['all', 'All'], ['easy', 'Easy x0.6'], ['normal', 'Normal x1.0'], ['hard', 'Hard x1.5']];
  const diffSeg = (cur, opts = DIFFS) => `<div class="seg" style="margin-bottom:10px" role="group" aria-label="Difficulty">${opts.map(([k, n]) => `<button type="button" data-d="${k}" aria-pressed="${k === cur}">${n}</button>`).join('')}</div>`;
  // runs saved before difficulty existed count as Normal
  const diffOf = s => s.difficulty || 'normal';
  // the World Boss ranks each combo rule on its own (js/typeopts.js); runs saved before 1 Dec 2026 are Strict
  let ruleTab = null;
  const ruleOfS = s => s.rule || 'strict';
  const RULE_TABS = [['forgiving', 'Forgiving'], ['strict', 'Strict'], ['perfect', 'Perfect']];

  function mount(root, params) {
    el = root;
    tab = params && TABS.some(t => t.id === params[0]) ? params[0] : TT.store.get('wpm-lb-tab', '60');
    const st = WPM.stats();
    const today = UI.day();
    const todayRuns = WPM.sessions().filter(s => s.at && UI.day(new Date(s.at)) === today).length;
    el.innerHTML = `
      <div class="lb-head">
        <div class="title-block">
          <h1><span class="pre">&gt;</span>Leaderboard</h1>
          <p>// THE TYPEMASTER'S RECORD AND THE RUNS ON THIS DEVICE</p>
        </div>
        <aside class="panel">
          <div class="ph">[ GLOBAL BOARD ]</div>
          <p class="dim" style="margin-bottom:12px">The global board goes live with the server. Until then this board shows the Typemaster's record and the runs on this device.</p>
          <div class="status-list">
            <div><i></i><span>Runs on this device</span><b>${UI.fmt(st.sessions)}</b></div>
            <div><i class="off"></i><span>Global board</span><b>Offline</b></div>
          </div>
        </aside>
      </div>
      <div class="lb">
        <div class="lb-side">
          <div class="panel">
            <div class="ph">// ART</div>
            <div class="stat"><span class="label">Top speed</span><b class="mid">${TT.ART_WPM} <small class="dim">WPM</small></b><span class="dim">Highest score on screen in his reels</span></div>
            <div class="stat"><span class="label">Followers</span><b class="mid">25.5K</b></div>
          </div>
          <div class="panel">
            <div class="ph">// THIS DEVICE</div>
            <div class="stat"><span class="label">Best wpm</span><b class="mid">${st.bestWpm || '-'}</b></div>
            <div class="stat"><span class="label">Runs today</span><b class="mid">${todayRuns}</b></div>
            <div class="stat"><span class="label">Best accuracy</span><b class="mid">${st.bestAcc ? st.bestAcc + '%' : '-'}</b></div>
          </div>
        </div>
        <section class="panel hot" aria-label="Board">
          <div class="lb-tabs seg" role="tablist" aria-label="Mode">
            ${TABS.map(t => `<button type="button" role="tab" data-t="${t.id}">${t.name}</button>`).join('')}
          </div>
          <div data-sub></div>
          <div class="lb-pod" data-pod hidden><div class="lb-pod-st" data-pod-st></div><div class="lb-pod-labs" data-pod-labs></div></div>
          <div class="board-wrap" data-board></div>
        </section>
      </div>`;
    el.querySelector('.lb-tabs').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      tab = b.dataset.t; chapter = 0;
      TT.store.set('wpm-lb-tab', tab);
      paint();
    });
    off.push(WPM.on('session', paint));
    pod = podium(el.querySelector('[data-pod]'));
    paint();
  }

  function paint() {
    if (!el) return;
    const T = TABS.find(t => t.id === tab) || TABS[0];
    el.querySelectorAll('.lb-tabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.t === T.id));
    const sub = el.querySelector('[data-sub]');
    clearInterval(poll); poll = 0;
    // the podium waits for the board's own rows; a late answer from a tab left behind is dropped
    const n = ++podSeq, top = list => { if (n === podSeq && pod) pod.show(list); };
    pod.show(null);
    if (T.id === 'rooms') return rooms(sub, el.querySelector('[data-board]'), top);
    if (T.id === 'duel') return window.MultiUI ? MultiUI.duelBoard(sub, el.querySelector('[data-board]'), rows => top(rows.map(x => ({ p: x.p, name: x.p.name, v: x.rating, unit: 'MMR' })))) : null;
    if (T.id === 'endless') return endless(sub, el.querySelector('[data-board]'), top);
    if (T.id === 'rush') { const b = el.querySelector('[data-board]'); Lazy.provide('RushBoard').then(() => { if (el && window.RushBoard && b.isConnected) RushBoard.render(sub, b, runs => top(runs.map(r => ({ p: ME, v: r.score, unit: 'Score' })))); }); return; }
    if (T.id === 'boss') {
      ruleTab ||= window.TypeOpts ? TypeOpts.rule() : 'strict';
      const runs = WPM.sessions().filter(s => s.mode === 'world-boss' && ruleOfS(s) === ruleTab);
      const total = runs.reduce((a, s) => a + (s.score || 0), 0);
      const bestD = runs.reduce((a, s) => Math.max(a, s.score || 0), 0);
      sub.innerHTML = `<div class="seg" style="margin-bottom:10px" role="group" aria-label="Combo rule">${RULE_TABS.map(([k, n]) => `<button type="button" data-rl="${k}" aria-pressed="${k === ruleTab}">${n}</button>`).join('')}</div>
        <div class="lb-boss"><div><span class="label">Best damage in one session</span><b class="mid">${UI.fmt(bestD)}</b></div>
        <div><span class="label">Total damage</span><b class="mid">${UI.fmt(total)}</b></div>
        <div><span class="label">Sessions</span><b class="mid">${runs.length}</b></div></div>`;
    } else sub.innerHTML = T.id === 'breach'
      ? `<div class="seg" style="margin-bottom:10px" role="group" aria-label="Chapter">${[0, 1, 2, 3, 4, 5].map(c => `<button type="button" data-c="${c}" aria-pressed="${c === chapter}">${c ? 'Ch. ' + c : 'All chapters'}</button>`).join('')}</div>${diffSeg(diff)}`
      : '';
    sub.querySelectorAll('button[data-c]').forEach(b => b.addEventListener('click', () => { chapter = +b.dataset.c; paint(); }));
    sub.querySelectorAll('button[data-rl]').forEach(b => b.addEventListener('click', () => { ruleTab = b.dataset.rl; paint(); }));
    sub.querySelectorAll('button[data-d]').forEach(b => b.addEventListener('click', () => { diff = b.dataset.d; paint(); }));

    const modes = T.id === 'breach' && chapter ? [`horde-${chapter}`] : T.modes;
    const metric = s => T.score ? (s.score || 0) : (s.wpm || 0);
    const p = WPM.profile();
    const runs = WPM.sessions().filter(s => modes.includes(s.mode) && (T.id !== 'breach' || diff === 'all' || diffOf(s) === diff) && (T.id !== 'boss' || ruleOfS(s) === ruleTab)).sort((a, b) => metric(b) - metric(a)).slice(0, 20)
      .map(s => ({ kind: 'me', s, v: metric(s) }));
    const rows = [...runs];
    if (T.art) rows.push({ kind: 'art', v: TT.ART_WPM });
    rows.sort((a, b) => b.v - a.v);
    const bestMine = runs[0];

    const cell = r => {
      if (r.kind === 'art') {
        return `<td class="who-td"><div class="who">${LOGO}<span>The Typemaster</span><span class="tag">@10000wpm</span></div></td>
          <td class="w num-col">${TT.ART_WPM}</td><td class="n num-col hide-sm">n/a</td>
          <td class="hide-sm">From his reels</td><td class="n hide-sm">Instagram</td>`;
      }
      const s = r.s;
      const extra = s.mode.startsWith('race') && s.won !== undefined ? (s.won ? ', won' : ', lost') : s.mode.startsWith('horde') && s.cleared ? ', cleared' : '';
      return `<td class="who-td"><div class="who">${UI.meImg(68, 34)}<span>${UI.esc(p.name)}</span><span class="tag" style="color:var(--green);border-color:var(--line)">You</span></div></td>
        <td class="w num-col">${UI.fmt(r.v)}</td><td class="n num-col hide-sm">${s.acc != null ? s.acc + '%' : ''}</td>
        <td class="hide-sm">${UI.esc(UI.modeName(s.mode, s.mode.startsWith('horde') ? diffOf(s) : null) + extra)}</td><td class="n hide-sm">${UI.esc(UI.date(s.at))}</td>`;
    };
    el.querySelector('[data-board]').innerHTML = `
      <table class="board">
        <thead><tr><th>#</th><th>Operator</th><th class="num-col">${T.label || (T.score ? 'Score' : 'WPM')}</th><th class="num-col hide-sm">Accuracy</th><th class="hide-sm">Mode</th><th class="hide-sm">Date</th></tr></thead>
        <tbody>${rows.map((r, i) => `<tr class="${r.kind === 'art' ? 'art' : r === bestMine ? 'mine-best' : ''}">
          <td class="rank ${i < 3 ? 'top' : ''}">${i + 1}</td>${cell(r)}</tr>`).join('')}</tbody>
      </table>
      ${runs.length ? '' : `<p class="empty">No runs in this mode yet. ${T.id === 'boss' ? '<a class="green" href="#/boss">Attack the world boss</a>' : T.id === 'breach' ? '<a class="green" href="#/play/breach">Play Breach</a>' : T.id === 'race' ? '<a class="green" href="#/play/race">Start a race</a>' : '<a class="green" href="#/type">Take a typing test</a>'} to get on the board.</p>`}`;
    top(rows.slice(0, 3).map(r => r.kind === 'art' ? { p: ART, v: r.v, unit: T.label || 'WPM' } : { p: ME, v: r.v, unit: T.label || (T.score ? 'Score' : 'WPM') }));
  }

  // Waits for another agent's script to finish loading, then draws.
  function when(test, draw, board, group) {
    if (test()) return draw();
    if (group) Lazy.need(group).catch(e => console.warn(e));
    board.innerHTML = '<div class="loading-state">Loading</div>';
    let n = 0;
    poll = setInterval(() => {
      if (test()) { clearInterval(poll); poll = 0; draw(); }
      else if (++n > 40) { clearInterval(poll); poll = 0; draw(); }
    }, 250);
  }

  function rooms(sub, board, top) {
    sub.innerHTML = '<p class="dim lb-note">Rooms from other players show here once the server is live.</p>';
    when(() => window.Room && typeof window.Room.summary === 'function' && window.RoomItems, () => {
      if (!el) return;
      let r = null;
      try { r = window.Room && window.Room.summary ? window.Room.summary() : null; } catch (e) { console.warn(e); }
      if (!r) { board.innerHTML = '<p class="empty">My Room did not load.</p>'; return; }
      const p = WPM.profile();
      // a floor plan drawn to scale against the largest room size
      const k = 34 / 8;
      const plan = `<svg class="room-plan" viewBox="0 0 40 34" aria-hidden="true"><rect x="${(40 - r.w * k) / 2}" y="${(34 - r.d * k) / 2}" width="${r.w * k}" height="${r.d * k}" style="fill:rgba(var(--accent-rgb),.12);stroke:var(--accent)" stroke-width="1"/></svg>`;
      board.innerHTML = `
        <table class="board">
          <thead><tr><th>#</th><th>Owner</th><th>Room</th><th class="num-col">Floor</th><th class="num-col hide-sm">Items placed</th><th class="num-col">Value</th></tr></thead>
          <tbody><tr class="mine-best">
            <td class="rank top">1</td>
            <td><div class="who">${UI.meImg(68, 34)}<span>${UI.esc(p.name)}</span><span class="tag" style="color:var(--green);border-color:var(--line)">You</span></div></td>
            <td><div class="who">${plan}<span>${r.tier ? `Tier ${r.tier} // ` : 'Size '}${UI.esc(r.label)}<span class="hide-sm">, ${r.w} × ${r.d} m</span></span></div></td>
            <td class="n num-col">${r.area} m²</td>
            <td class="n num-col hide-sm">${UI.fmt(r.items)}</td>
            <td class="num-col"><span class="price">${UI.coin()}${UI.fmt(r.value)}</span></td>
          </tr></tbody>
        </table>
        <p class="empty"><a class="green" href="#/room">Open My Room</a> ${r.tier ? 'to dress it up.' : 'to add items or change its size.'}</p>`;
      top([]);   // the table is the room: no podium here
    }, board, 'room');
  }

  function endless(sub, board, top) {
    const d = diff === 'all' ? 'normal' : diff;
    sub.innerHTML = `<div class="seg" style="margin-bottom:10px" role="group" aria-label="Run type">${[['endless', 'Endless'], ['daily', 'Daily run']].map(([k, n]) => `<button type="button" data-k="${k}" aria-pressed="${k === endKind}">${n}</button>`).join('')}</div>${diffSeg(d, DIFFS.slice(1))}`;
    sub.querySelectorAll('button[data-k]').forEach(b => b.addEventListener('click', () => { endKind = b.dataset.k; paint(); }));
    sub.querySelectorAll('button[data-d]').forEach(b => b.addEventListener('click', () => { diff = b.dataset.d; paint(); }));
    const has = () => window.Breach && typeof window.Breach.endlessScores === 'function';
    when(has, () => {
      if (!el) return;
      let list = [];
      try {
        if (has()) list = endKind === 'daily'
          ? Object.values((window.Breach.dailyScores && window.Breach.dailyScores(d)) || {})
          : (window.Breach.endlessScores(d) || []);
      } catch (e) { console.warn(e); }
      list = list.slice().sort((a, b) => (b.score || 0) - (a.score || 0)).slice(0, 10);
      const p = WPM.profile();
      board.innerHTML = list.length ? `
        <table class="board">
          <thead><tr><th>#</th><th>Operator</th><th class="num-col">Score</th><th class="num-col">Level</th><th class="num-col hide-sm">WPM</th><th class="hide-sm">Date</th></tr></thead>
          <tbody>${list.map((r, i) => `<tr class="${i === 0 ? 'mine-best' : ''}">
            <td class="rank ${i < 3 ? 'top' : ''}">${i + 1}</td>
            <td><div class="who">${UI.meImg(68, 34)}<span>${UI.esc(p.name)}</span></div></td>
            <td class="w num-col">${UI.fmt(r.score)}</td><td class="n num-col">${UI.fmt(r.level)}</td>
            <td class="n num-col hide-sm">${r.wpm != null ? UI.fmt(r.wpm) : ''}</td><td class="n hide-sm">${UI.esc(UI.date(/^\d{4}-\d{2}-\d{2}$/.test(r.date || '') ? r.date + 'T12:00' : r.date, false))}</td></tr>`).join('')}</tbody>
        </table>`
        : `<p class="empty">No ${endKind === 'daily' ? 'daily' : 'endless'} runs on ${d === 'easy' ? 'Easy' : d === 'hard' ? 'Hard' : 'Normal'} on this device yet. <a class="green" href="#/play/breach">Play Breach</a> and pick ${endKind === 'daily' ? 'Daily run' : 'Endless'} to get on the board.</p>`;
      top(list.slice(0, 3).map(r => ({ p: ME, v: r.score, unit: 'Score' })));
    }, board, 'breach');
  }

  // The podium: the board's top three on steps in their win poses, 1st in the middle and highest, names and
  // scores under them. One OpStage for all three; a new tab swaps the operators with set(). The rows it
  // stands for hide from the table while it shows (css/site.css, .lb-pod-on).
  const ME = { id: 'me', you: true }, ART = { id: 'art', art: true, name: 'The Typemaster' };
  const STEPS = [{ x: 0, h: 0.5, rot: 0 }, { x: -1.08, h: 0.34, rot: 0.32 }, { x: 1.08, h: 0.2, rot: -0.32 }];   // 1st, 2nd, 3rd
  const STEP_W = 1.04, STEP_D = 0.7;
  function podium(box) {
    const host = box.querySelector('[data-pod-st]'), labs = box.querySelector('[data-pod-labs]');
    const panel = box.closest('.panel');
    let st = null, steps = [], shown = [], want, busy = false, dead = false;
    const low = () => !!(window.TypeOpts && TypeOpts.get('gfx') === 'low');
    // the steps: dark blocks with lit edges in the theme colour, rebuilt for 1, 2 or 3 entries
    function build(k) {
      const THREE = st.three;
      for (const m of steps) { st.scene.remove(m); m.traverse(x => { if (x.geometry) x.geometry.dispose(); if (x.material) x.material.dispose(); }); }
      steps = [];
      const acc = window.Theme ? Theme.hex('accent') : '#39ff88';
      for (let i = 0; i < k; i++) {
        const S = STEPS[i], g = new THREE.Group(), geo = new THREE.BoxGeometry(STEP_W, S.h, STEP_D);
        g.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#0c1210', roughness: 0.85, metalness: 0.1 })));
        g.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: acc, transparent: true, opacity: i ? 0.55 : 0.9 })));
        g.position.set(S.x, S.h / 2, 0);
        st.scene.add(g); steps.push(g);
      }
    }
    // names and scores under each step, the rank on its face
    function place() {
      if (!st || !shown.length) return;
      labs.querySelectorAll('[data-i]').forEach(l => {
        const S = STEPS[+l.dataset.i];
        const a = st.toScreen(S.x, 0, STEP_D / 2), f = st.toScreen(S.x, S.h / 2, STEP_D / 2);
        l.style.left = a.x + 'px';
        const r = box.querySelector(`[data-rk="${l.dataset.i}"]`);
        if (r) { r.style.left = f.x + 'px'; r.style.top = f.y + 'px'; }
      });
    }
    function labels(list) {
      const e = UI.esc;
      labs.innerHTML = list.map((x, i) => `<div class="lb-pod-lab${i ? '' : ' first'}" data-i="${i}">
        ${x.p.you ? `<b>${e(WPM.profile().name)}</b>` : `<a href="${MultiUI.link(x.p)}"><b>${e(x.name || x.p.name || '')}</b></a>`}<span><i>${x.unit === 'MMR' ? x.v : UI.fmt(x.v)}</i> ${e(x.unit)}</span></div>`).join('');
      host.querySelectorAll('[data-rk]').forEach(r => r.remove());
      host.insertAdjacentHTML('beforeend', list.map((x, i) => `<span class="lb-pod-rk" data-rk="${i}" aria-hidden="true">${i + 1}</span>`).join(''));
    }
    async function apply(list) {
      if (!list || !list.length) { shown = []; box.hidden = true; panel.classList.remove('lb-pod-on'); return; }
      await MultiUI.needs(list.map(x => x.p));
      if (dead) return;
      const ops = list.map((x, i) => ({ preset: MultiUI.preset(x.p), anim: 'celebrate', x: STEPS[i].x, y: STEPS[i].h, rot: STEPS[i].rot, t: i * 0.7 }));
      box.hidden = false;
      if (!st) {
        st = await OpStage.mount(host, { ops, frame: 'full', yaw: 0, fov: 24, still: low(), onFit: place });
        if (dead) { st.dispose(); st = null; return; }
      } else await st.set(ops);
      if (dead) return;
      build(list.length);
      shown = list; labels(list);
      st.render(); place();
      panel.classList.add('lb-pod-on');
    }
    return {
      // list: up to three { p, v, unit, name? } in rank order; null while the board loads
      async show(list) {
        if (!list) { box.hidden = !shown.length; panel.classList.remove('lb-pod-on'); return; }
        want = list.slice(0, 3);
        if (busy) return;
        busy = true;
        try { while (want) { const w = want; want = null; await apply(w); } }
        catch (err) { console.warn(err); box.hidden = true; panel.classList.remove('lb-pod-on'); }
        busy = false;
      },
      dispose() { dead = true; if (st) st.dispose(); st = null; },
    };
  }

  function unmount() { clearInterval(poll); poll = 0; off.forEach(f => f()); off = []; if (pod) pod.dispose(); pod = null; el = null; }

  // #/leaderboard/duel opens that tab
  function update(params) { if (params && TABS.some(t => t.id === params[0])) { tab = params[0]; paint(); } }

  return { title: 'Leaderboard', mount, unmount, update };
})());
