// #/outbreaks and #/outbreak/<id> (Gid and Art, 3 Dec 2026; OUTBREAKS.md). Outbreaks are smaller raid bosses that
// break out at spots on the Keyspace map where it is being corrupted; beating one repairs the spot. #/outbreaks lists
// the live ones (the home map shows them as red dots, js/app/worldmap.js); #/outbreak/<id> is the fight.
//   A small outbreak runs the Boss Rush fight and scene for that boss (js/app/rush/page.js with an ob adapter), a
//   medium one the Superboss fight and arena (js/app/superboss.js's Arena). Both get the same layer here: HP that
//   grows as operators join, the other operators as teammates, the dynamic pace, the battery, the rewards and the
//   Defeated collection. The world comes from OutbreakNet (js/net/outbreak-net.js), simulated until the server exists.
//   Test hooks: window._ob (OUTBREAKS.md, "Test hooks").
(() => {
  const esc = s => UI.esc(s), fmt = n => UI.fmt(n);
  const X = () => window.OutbreakData, NET = () => window.OutbreakNet;
  if (window.WPM && WPM.events) WPM.events.register('outbreak_kill', 'outbreak_fight');
  const PACE_KEY = 'wpm-ob-pace';
  const paceMode = () => (TT.store.get(PACE_KEY, 'dynamic') === 'fixed' ? 'fixed' : 'dynamic');
  const pct = f => (f > 0 && f < 0.01 ? '<1' : String(Math.round(f * 100)));
  const mins = ms => { const m = Math.max(1, Math.ceil(ms / 60000)); return m >= 60 ? '1 h' : `${m} min`; };
  const opsLine = (n, frac = 1) => (n ? `${n} ${n === 1 ? 'operator' : 'operators'} fighting` : frac < 1 ? 'Nobody fighting now' : 'Nobody fighting yet');
  const sizeName = r => (X().SIZES[r.size] || {}).name || '';
  const shortClock = ms => UI.clock(ms / 1000);

  // ---------- your record: the Defeated collection and your fights (WPM.modeData('outbreak')) ----------
  const Rec = {
    get() { const d = (WPM.modeData && WPM.modeData('outbreak')) || {}; return { defeated: d.defeated || {}, fights: d.fights || [], units: d.units || 0 }; },
    // a fight you were in when the boss went down: kills, fastest (your time in the fight), first kill
    kill(row, ms) {
      const d = Rec.get(), was = d.defeated[row.boss];
      const e = was ? { ...was } : { name: row.name, size: row.size, kills: 0, fastest: 0, first: new Date().toISOString().slice(0, 10) };
      e.kills++; e.fastest = e.fastest ? Math.min(e.fastest, ms) : ms; e.last = new Date().toISOString().slice(0, 10);
      d.defeated[row.boss] = e;
      WPM.setModeData('outbreak', d);
      return { first: !was, entry: e };
    },
    fight(f) { const d = Rec.get(); d.fights = [f, ...d.fights].slice(0, 30); WPM.setModeData('outbreak', d); },
  };
  window.OutbreakRecord = Rec;

  // ---------- #/outbreaks: the live ones ----------
  function listPage(el) {
    el.innerHTML = `
      <div class="obp">
        <header class="obp-head">
          <div>
            <p class="obp-kick">// Keyspace is being corrupted</p>
            <h1>Outbreaks</h1>
            <p class="obp-lede">Each outbreak is a spot where Keyspace is being corrupted. Beat its boss to repair the spot. You can beat one alone in 10 to 20 minutes, or faster with others.</p>
          </div>
          <a class="btn out sm" href="#/home">See them on the map</a>
        </header>
        <div class="obp-grid">
          <section aria-labelledby="obp-live"><h2 class="obp-h" id="obp-live">Live now <span data-k="n"></span></h2><ol class="obp-list" data-k="list"></ol></section>
          <aside class="obp-side">
            <section class="obp-box" aria-labelledby="obp-pace-h">
              <h2 class="obp-h" id="obp-pace-h">Pace</h2>
              <div class="obp-seg" role="radiogroup" aria-labelledby="obp-pace-h">
                <button type="button" role="radio" data-pace="dynamic">Dynamic</button><button type="button" role="radio" data-pace="fixed">Fixed</button>
              </div>
              <p class="obp-note" data-k="pacenote"></p>
            </section>
            <section class="obp-box" data-k="bat" aria-label="Battery"></section>
            <section class="obp-box" aria-labelledby="obp-def-h">
              <h2 class="obp-h" id="obp-def-h">Defeated <span data-k="defn"></span></h2>
              <div data-k="def"></div>
              <a class="obp-more" href="#/profile">Your full record is on your profile</a>
            </section>
          </aside>
        </div>
      </div>`;
    const q = k => el.querySelector(`[data-k="${k}"]`);
    let sel = null;
    function paintPace() {
      const m = paceMode();
      el.querySelectorAll('[data-pace]').forEach(b => b.setAttribute('aria-checked', b.dataset.pace === m));
      q('pacenote').textContent = m === 'dynamic'
        ? 'The fight speeds up while you type fast and clean and take few hits, and eases back when you struggle. It never drops below the starting pace.'
        : 'The fight keeps its starting pace from start to finish.';
    }
    el.querySelectorAll('[data-pace]').forEach(b => b.addEventListener('click', () => { TT.store.set(PACE_KEY, b.dataset.pace); paintPace(); }));
    paintPace();
    function paintBat() {
      if (!window.Battery) { q('bat').hidden = true; return; }
      const id = Battery.raidBotId(), i = Battery.info(id);
      q('bat').innerHTML = `<h2 class="obp-h">Battery</h2><div class="obp-bat">${Battery.cell(i, 'bat-sm')}<span data-bat-line="${esc(id)}">${esc(Battery.status(i))}</span></div>
        <p class="obp-note">${i.locked ? 'Your bot is under repair. You can join when it is back to 30%.' : 'Outbreaks use your bot\'s World Boss battery. With 3 or more operators in the fight it drains a quarter slower.'}</p>
        ${i.locked || i.level < 1 ? Battery.panel(id) : ''}`;
    }
    if (window.Battery) Battery.wire(q('bat'), () => paintBat());
    paintBat();
    function paintDef() {
      const d = Rec.get().defeated, all = X().live();
      const got = all.filter(b => d[b.id]);
      q('defn').textContent = `${got.length} of ${all.length}`;
      q('def').innerHTML = defeatedGrid(d, all, true);
    }
    paintDef();
    function row(r) {
      const full = r.full;
      return `<li class="obr${r.gid === sel ? ' on' : ''}" data-gid="${esc(r.gid)}" style="--f:${r.frac.toFixed(3)}">
        <span class="obr-dot" aria-hidden="true"></span>
        <div class="obr-main">
          <p class="obr-t"><b>${esc(r.name)}</b>${r.copy ? ' <span class="obr-tag">Second fight</span>' : ''} <span class="obr-tag">${esc(sizeName(r))}</span></p>
          <p class="obr-where">${esc(r.place.name)}</p>
          <div class="obr-bar" role="meter" aria-label="${esc(r.name)} HP" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(r.frac * 100)}"><i></i></div>
          <p class="obr-s"><span>${opsLine(r.count, r.frac)}</span><span>${pct(r.frac)}% left</span><span>Ends in ${mins(r.left)}</span></p>
          ${r.ops.length ? `<p class="obr-ops">${r.ops.slice(0, 4).map(esc).join(', ')}${r.ops.length > 4 ? ` and ${r.ops.length - 4} more` : ''}</p>` : ''}
        </div>
        ${full ? '<span class="obr-full">Full</span>' : `<a class="btn sm obr-go" href="#/outbreak/${encodeURIComponent(r.gid)}">Join</a>`}
      </li>`;
    }
    function paint() {
      const rows = NET().list();
      q('n').textContent = `(${rows.length})`;
      const html = rows.length ? rows.map(row).join('') : '<li class="obp-empty">No outbreaks right now. A new one breaks out within a minute.</li>';
      if (q('list').dataset.h !== html) { q('list').innerHTML = html; q('list').dataset.h = html; }
    }
    paint();
    const iv = setInterval(() => { paint(); if (window.Battery && Battery.refresh(q('bat'))) paintBat(); }, 1000);
    const offSpawn = NET().on('spawn', r => { if (window.Toast) Toast('t-ob', `<span>${esc(r.name)} broke out in ${esc(r.place.name)}</span>`); });
    return () => { clearInterval(iv); offSpawn(); };
  }

  // the Defeated collection: every boss that breaks out, beaten or not (the profile page draws the same grid)
  function defeatedGrid(d, all, compact) {
    return `<ul class="obd${compact ? ' sm' : ''}">${all.map(b => {
      const e = d[b.id];
      return `<li class="${e ? 'got' : ''}"><b>${esc(b.name)}</b>${e ? `<span>${e.kills} ${e.kills === 1 ? 'kill' : 'kills'}</span><small>Fastest ${shortClock(e.fastest)}</small>` : '<span>Not beaten yet</span>'}</li>`;
    }).join('')}</ul>`;
  }
  window.OutbreakRecord.grid = defeatedGrid;

  // ---------- the layer every outbreak fight gets ----------
  // HP sizing, the other operators, the dynamic pace, the battery, and the record when it ends
  function Layer(gid) {
    const D = X(), OF = window.OutbreakFight;
    const row0 = NET().get(gid);
    const j = NET().join(gid);
    const row = j.row;
    const wpm = D.wpmOf();
    const s = OF.setup({ boss: row.boss, wpm, units: row.max, frac: row.frac, first: j.first });
    const at0 = NET().now();
    const team = OF.team({ crew: NET().crew(gid), solo: s.solo, at0 });
    const dyn = D.Dyn.create({ on: paceMode() === 'dynamic' });
    const L = {
      gid, row, row0, s, team, dyn, wpm, at0,
      n: 1, active: 0, present: [], my: 0, hits: 0, over: false, result: null,
      series: [], botId: window.Battery ? Battery.raidBotId() : null, batWarn: '', batOut: false,
    };
    if (window.Battery && L.botId) Battery.start(L.botId);
    let lastT = 0, teamAt = 0, reportAt = 0, batAt = 0;
    const lastShot = new Map();
    // t: the fight's clock (ms); it never moves while the fight is held, so neither do the others
    L.step = (t, cum, onHit, onGrow, onMates) => {
      const dt = lastT ? Math.min(250, Math.max(0, t - lastT)) : 0; lastT = t;
      L.active += dt;
      const wt = at0 + L.active;
      // the dynamic pace looks at the last 20 s
      L.series.push({ t: L.active, ...cum });
      while (L.series.length > 2 && L.active - L.series[1].t > D.DYN.windowMs) L.series.shift();
      if (L.active - teamAt >= 1000) {
        teamAt = L.active;
        const r = team.tick(wt);
        for (const h of r.hits) {
          onHit(h);
          const ls = lastShot.get(h.name) || 0;
          h.shot = L.active - ls > 1300 + Math.random() * 900;
          if (h.shot) lastShot.set(h.name, L.active);
        }
        if (r.grow) onGrow(r.grow);
        const pr = team.present(wt).map(c => c.name);
        if (pr.join() !== L.present.join()) { L.present = pr; onMates(pr); }
        L.n = pr.length + 1;
      }
      if (L.active - reportAt >= 2000) { reportAt = L.active; NET().report(gid, L.my / s.solo); }
      if (window.Battery && L.botId && !L.batOut && L.active - batAt >= 1000) {
        const ms = L.active - batAt; batAt = L.active;
        const b = Battery.drain(ms * D.drainK(L.n));
        if (b && b.warn) L.batWarn = `Battery ${Math.round(b.warn * 100)}%`;
        if (b && b.empty) L.batOut = true;
      }
    };
    // what the pace reads: { wpm, acc, keys, hits } over the window
    L.sample = () => {
      const a = L.series[0], b = L.series[L.series.length - 1];
      if (!a || !b || b.t - a.t < 3000) return { wpm: 0, acc: 1, keys: 0, hits: 0 };
      const keys = b.keys - a.keys, good = b.good - a.good;
      return { wpm: (b.letters - a.letters) / 5 / ((b.t - a.t) / 60000), acc: keys ? good / keys : 1, keys, hits: b.hits - a.hits };
    };
    L.hit = () => { L.hits++; if (window.Battery && L.botId && !L.batOut) { const b = Battery.hit(); if (b && b.empty) L.batOut = true; } };
    L.left = () => NET().get(gid);
    // the ranking: everyone who fought, by damage, with the coin and XP shares of a kill
    L.rows = () => {
      const rows = team.rows().map(r => ({ ...r }));
      rows.push({ name: WPM.profile().name || 'You', dmg: L.my, you: true, wpm: 0 });
      return rows;
    };
    // the end: won, lost (knocked out), left, or the battery ran out
    L.finish = (how, sum) => {
      if (L.over) return L.result;
      L.over = true;
      if (window.Battery && L.botId) Battery.stop();
      NET().report(gid, L.my / s.solo);
      const won = how === 'won';
      if (won) NET().kill(gid);
      else NET().leave(gid);
      const pay = D.payout(L.rows(), row.size);
      const me = pay.rows.find(r => r.you);
      const ms = Math.round(L.active);
      let coins = 0, xp = 0, first = false, rec = null;
      if (sum && sum.keys) {
        rec = WPM.record({ mode: 'outbreak', wpm: sum.wpm, acc: Math.round(sum.acc), correct: sum.correct, keys: sum.keys, ms, won, boss: row.boss });
        if (rec) { coins += rec.coins || 0; xp += rec.xp || 0; }
      }
      // a kill pays and counts for your Defeated collection when you did 5% of the damage or more
      if (won && me.paid) {
        if (me.coins) WPM.addCoins(me.coins, 'outbreak');
        if (me.xp) WPM.addXP(me.xp);
        coins += me.coins; xp += me.xp;
        first = Rec.kill(row, ms).first;
      }
      if (won) {
        WPM.track('outbreak_kill', { boss: row.boss, size: row.size, ms, operators: pay.rows.length, rank: me.rank, dmg: Math.round(L.my) });
      }
      WPM.track('outbreak_fight', { boss: row.boss, how, ms });
      Rec.fight({ at: new Date().toISOString(), boss: row.boss, name: row.name, place: row.place.name, how, ms, dmg: Math.round(L.my), rank: me.rank, of: pay.rows.length });
      L.result = { how, won, pay, me, ms, coins, xp, first, sum, place: row.place.name, name: row.name, boss: row.boss, frac: (L.left() || {}).frac };
      return L.result;
    };
    return L;
  }

  // the summary card at the end: time, damage, rank, coins, XP, the ranking with the shares
  function summaryHtml(r) {
    const head = r.won ? `${esc(r.name)} is down` : r.how === 'battery' ? 'Your battery ran out' : r.how === 'lost' ? 'You were knocked out' : `You left ${esc(r.name)}`;
    const sub = r.won ? `${esc(r.place)} is repaired.` : `${esc(r.name)} is still loose in ${esc(r.place)}${r.frac != null ? ` with ${pct(r.frac)}% left` : ''}. Your damage stays in the fight.`;
    const rows = r.pay.rows.slice(0, 10);
    if (!rows.some(x => x.you)) rows.push(r.me);
    return `<div class="ob-sum ${r.won ? 'won' : 'lost'}" role="dialog" aria-labelledby="ob-sum-h">
      ${GameGuard.opHtml(r.won)}
      <p class="ob-sum-l">// ${r.won ? 'OUTBREAK REPAIRED' : 'OUTBREAK STILL LIVE'}</p>
      <h2 id="ob-sum-h">${head}</h2>
      <p class="ob-sum-sub">${sub}</p>
      <dl class="ob-sum-stats">
        <div><dt>Time</dt><dd>${shortClock(r.ms)}</dd></div>
        <div><dt>Your damage</dt><dd>${fmt(r.me.dmg)}</dd></div>
        <div><dt>Rank</dt><dd>${r.me.rank} <small>of ${r.pay.rows.length}</small></dd></div>
        <div><dt>wpm</dt><dd>${r.sum ? r.sum.wpm : 0}</dd></div>
        <div><dt>Accuracy</dt><dd>${r.sum ? r.sum.acc : 0}%</dd></div>
      </dl>
      ${r.coins || r.xp ? `<p class="ob-sum-gain">${UI.coin()}<span><b>+${fmt(r.coins)}</b> credits and <b>+${fmt(r.xp)}</b> XP</span></p>` : ''}
      ${r.first ? `<p class="ob-sum-first">First kill: ${esc(r.name)} is in your Defeated collection.</p>` : ''}
      ${r.won && !r.me.paid ? '<p class="ob-sum-note">You did under 5% of the damage, so this kill pays you no share and doesn\'t count toward your Defeated collection.</p>' : ''}
      <table class="ob-rank"><thead><tr><th>#</th><th>Operator</th><th class="n">Damage</th><th class="n">Share</th><th class="n">${r.won ? 'Credits' : ''}</th></tr></thead>
        <tbody>${rows.map(x => `<tr class="${x.you ? 'you' : ''}${x.paid ? '' : ' cut'}"><td>${x.rank}</td><td>${esc(x.you ? 'You' : x.name)}</td><td class="n">${fmt(x.dmg)}</td><td class="n">${(x.share * 100).toFixed(0)}%</td>
          <td class="n">${r.won ? (x.paid ? `${fmt(x.coins)}${x.bonus ? ` <small>+${Math.round(x.bonus * 100)}%</small>` : ''}` : '<small>under 5%</small>') : ''}</td></tr>`).join('')}</tbody></table>
      ${r.won && r.pay.groupK > 1 ? `<p class="ob-sum-note">Group kill: the pool was ${Math.round((r.pay.groupK - 1) * 100)}% bigger for the ${r.pay.rows.filter(x => x.paid).length} operators who did 5% or more.</p>` : ''}
      <div class="ob-sum-act"><button class="btn" type="button" data-act="back">Back to outbreaks <kbd>Enter</kbd></button>${!r.won ? '<button class="btn out" type="button" data-act="again">Join again</button>' : ''}<a class="btn out" href="#/home">See the map</a></div>
      <div class="ob-sum-share">${GameGuard.shareHtml(shareText(r))}</div>
    </div>`;
  }
  const shareText = r => r.won ? `I helped repair ${r.place} on Stormtyper: ${r.name} is down. ${fmt(r.me.dmg)} damage, rank ${r.me.rank} of ${r.pay.rows.length}.`
    : `I dealt ${fmt(r.me.dmg)} damage to ${r.name} in ${r.place} on Stormtyper.`;
  // the GameGuard window when you leave by a link or the back button
  function leftSummary(r) {
    return { label: 'LEFT THE FIGHT', title: `You left ${r.name}`, sub: `${r.name} is still loose in ${r.place}. Your damage stays in the fight.`,
      stats: [['Time', shortClock(r.ms)], ['Your damage', Math.round(r.me.dmg)], ['Rank', `${r.me.rank} of ${r.pay.rows.length}`], ['wpm', r.sum ? r.sum.wpm : 0], ['Accuracy', (r.sum ? r.sum.acc : 0) + '%']],
      coins: r.coins, xp: r.xp, share: shareText(r), op: 'left' };
  }

  // the team panel: you and the others in the fight, by damage, the pace and the battery
  function teamPanel(box, L) {
    let key = '';
    return () => {
      const rows = L.rows().filter(r => r.you || L.present.includes(r.name)).sort((a, b) => b.dmg - a.dmg);
      const top = Math.max(1, ...rows.map(r => r.dmg));
      const lv = L.dyn.on ? `Pace ${L.dyn.n()} of ${X().DYN.levels}` : 'Pace fixed';
      const bat = window.Battery && L.botId ? Battery.info(L.botId) : null;
      const html = `<div class="ob-team-h"><b>${L.n} ${L.n === 1 ? 'operator' : 'operators'}</b><span class="ob-pace${L.dyn.on && L.dyn.level() > 0 ? ' up' : ''}" title="${L.dyn.on ? 'Dynamic pace: it rises while you type fast and clean and take few hits, and eases back when you struggle. It never drops below the starting pace.' : 'Fixed pace: the starting pace for the whole fight.'}">${lv}</span>${bat && !bat.exempt ? `<span class="ob-bat">${Battery.cell(bat, 'bat-sm')}${Battery.pct(bat)}%</span>` : ''}</div>
        <ol>${rows.slice(0, 8).map(r => `<li class="${r.you ? 'you' : ''}"><span>${esc(r.you ? 'You' : r.name)}</span><b>${fmt(r.dmg)}</b><i style="width:${(100 * r.dmg / top).toFixed(1)}%"></i></li>`).join('')}</ol>
        ${rows.length > 8 ? `<p class="ob-team-more">and ${rows.length - 8} more</p>` : ''}`;
      if (html !== key) { key = html; box.innerHTML = html; }
    };
  }

  // ---------- #/outbreak/<id>: the fight ----------
  function fightPage(el, gid) {
    const row = NET().get(gid);
    el.innerHTML = '<div class="ob-fight" data-k="host"></div>';
    const host = el.querySelector('[data-k="host"]');
    if (!row || row.dead) {
      host.innerHTML = `<div class="ob-gone"><h1>This outbreak is over</h1><p>${row ? `${esc(row.name)} in ${esc(row.place.name)} is gone.` : 'There is no outbreak at this address.'} Pick a live one.</p><a class="btn" href="#/outbreaks">See the live outbreaks</a></div>`;
      return () => {};
    }
    if (window.Battery && Battery.info(Battery.raidBotId()).locked) {
      const id = Battery.raidBotId();
      host.innerHTML = `<div class="ob-gone"><h1>Your bot is under repair</h1><p>Outbreaks use your bot's World Boss battery. You can join ${esc(row.name)} when it is back to 30%.</p>${Battery.panel(id, { big: true })}<a class="btn out" href="#/outbreaks">Back to outbreaks</a></div>`;
      Battery.wire(host, () => Router.reload());
      const iv = setInterval(() => { if (Battery.refresh(host)) Router.reload(); }, 1000);
      return () => clearInterval(iv);
    }
    if (row.full) {
      host.innerHTML = `<div class="ob-gone"><h1>This fight is full</h1><p>${esc(row.name)} in ${esc(row.place.name)} has ${X().N.cap} operators fighting. A second fight of it opens when the next operator comes.</p><a class="btn" href="#/outbreaks">See the live outbreaks</a></div>`;
      return () => {};
    }
    let stop = null, dead = false;
    const engine = X().SIZES[row.size].engine;
    host.innerHTML = '<div class="loading-state">Loading</div>';
    const need = engine === 'rush' ? Lazy.need('rush') : Lazy.need('page:superboss');
    // the squad line-up's operators load beside the fight's files; if they're late the fight starts without it
    if (engine === 'rush' || !termOn()) Lazy.need('lineup').then(() => Lineup.warm(Lineup.crowd)).catch(() => {});
    need.then(() => {
      if (dead) return;
      host.innerHTML = '';
      stop = engine === 'rush' ? rushFight(host, el, gid) : sbFight(host, gid);
    }).catch(e => { console.error(e); host.innerHTML = '<div class="loading-state">The fight did not load. Check the connection and reload.</div>'; });
    return () => { dead = true; if (stop) stop(); };
  }

  // ---------- the squad line-up before the fight (js/app/lineup.js, Gid 4 Dec 2026) ----------
  // You and up to three of the operators already in the fight, each with its bot, then a push in on yours and the cut.
  // Only with their models loaded, once per outbreak per visit, never in Terminal mode.
  const termOn = () => !!(window.TypeOpts && TypeOpts.get('display') === 'terminal');
  function lineup(L, host, go) {
    const LU = window.Lineup;
    if (!LU || !window.Operator || !window.BotKit || !host || !LU.allowed()) { go(); return; }
    const names = L.team.present(L.at0).map(c => c.name).slice(0, 3);
    const ops = [{ you: true, name: 'You', preset: Operator.mine(), bot: BotKit.mine() }, ...names.map(n => ({ name: n, preset: Operator.random(n), bot: BotKit.random(n) }))];
    if (!LU.ready(ops.map(o => o.preset)) || !LU.once('ob:' + L.gid)) { go(); return; }
    LU.squad(host, ops).then(go);
  }

  // ---------- a small outbreak: the Boss Rush page with the outbreak adapter ----------
  function rushFight(host, pageEl, gid) {
    const L = Layer(gid), OF = window.OutbreakFight, s = L.s, row = L.row;
    let plan = null, ctx = null, paintTeam = () => {}, sumShown = false, f0 = null, paceN = 1;
    const box = UI.el('<div class="rush-host ob-rush"></div>');
    host.append(box);
    const hits = { n: 0 };
    const ob = {
      plan() { plan = OF.rushPlan(s); return plan; },
      fightOpts: () => ({ maxHp: s.max, startHp: s.start, ref: s.ref }),
      intro: (stage, go) => lineup(L, stage, go),
      head: () => ({ small: `Outbreak in ${row.place.name}`, name: row.name, line: `${opsLine(L.present.length)}. Beat it to repair ${row.place.name}.`, state: `${row.place.name} · ${sizeName(row)}` }),
      view(c) {
        ctx = c;
        // a row under the HP bars, clear of the arena, where the bosses' pop-ups and flags sit
        const tb = UI.el('<aside class="ob-team row" aria-label="Operators in this fight"></aside>');
        c.host.querySelector('.boss-hpbox').append(tb);
        paintTeam = teamPanel(tb, L);
        paintTeam();
      },
      event(name, p, f) {
        f0 = f;
        if (name === 'hurt' && !p.blocked && p.kind !== 'typo' && !p.light) { hits.n++; L.hit(); }
        if (name === 'damage' && p.kind !== 'team') L.my = f.summary().dmg;
      },
      tick(t, f, me) {
        f0 = f;
        if (f.phase !== 'fight') { paintTeam(); return; }
        const sm = f.summary();
        L.my = sm.dmg;
        L.step(t, { keys: sm.keys, good: sm.good, letters: sm.letters, hits: hits.n },
          h => { f.team(h.amount, t, h.name); if (h.shot && ctx && ctx.scene) ctx.scene.mateShot(h.name); },
          add => f.grow(add),
          names => { if (ctx && ctx.scene) ctx.scene.mates(names.map(name => ({ name }))); });
        // the pace knobs follow the level and the number of operators (more block words with more of them)
        if (L.dyn.step({ t: L.active, ...L.sample(), hp: f.state(t).player.hp / 100, pace: plan.S }) || paceN !== L.n) { paceN = L.n; OF.rushPace(plan, s, L.dyn.k(), L.n); }
        if (L.batWarn && ctx) { ctx.pop(L.batWarn, 'amber'); L.batWarn = ''; }
        if (L.batOut && !L.over && f.phase === 'fight') { end('battery', f.summary()); f.debug.lose(t); }
        paintTeam();
        if (ctx) ob.strip(ctx.q, f);
      },
      strip(q, f) {
        q('s-score').textContent = fmt(L.my);
        q('s-beaten').textContent = L.n;
        const sm = f ? f.summary() : null;
        q('s-wpm').textContent = sm ? sm.wpm : 0;
        q('s-acc').textContent = (sm ? Math.round(sm.acc) : 100) + '%';
      },
      won(sum) { end('won', sum); },
      lost(sum) { end('lost', sum); },
      act(a) {
        if (a === 'back') location.hash = '#/outbreaks';
        else if (a === 'again') Router.reload();
      },
      quit(leaving, sum) {
        const r = L.finish('left', sumOf(sum));
        if (leaving) return leftSummary(r);
        show(r);
        return null;
      },
      after() {},
      destroy(sum) { if (!L.over) L.finish('left', sumOf(sum)); },
    };
    const sumOf = sum => (sum ? { ...sum, correct: sum.good, acc: sum.acc } : null);
    function show(r) {
      if (sumShown || !ctx) return;
      sumShown = true;
      ctx.showOver(summaryHtml(r), 'back', 'again');
      const o = ctx.q('over');
      if (o) { o.classList.add('ob-over'); GameGuard.wire(o, shareText(r)); GameGuard.operator(o); }
    }
    function end(how, sum) {
      GameGuard.stop();
      const r = L.finish(how, sumOf(sum));
      show(r);
    }
    const page = RushPage.mount(box, pageEl, ob);
    hooks({ L, kind: 'rush', win: () => window._rush && _rush.win(), fight: () => f0, plan: () => plan });
    return () => { page.destroy(); };
  }

  // ---------- a medium outbreak: the Superboss arena and fight ----------
  function sbFight(host, gid) {
    const L = Layer(gid), OF = window.OutbreakFight, s = L.s, row = L.row;
    host.innerHTML = `<div class="page-superboss ob-sbpage" data-view="stream"><div class="sb-stage ob-stage" data-k="stage"><div class="sb-arenabox" data-k="arena"></div></div></div>`;
    const q = k => host.querySelector(`[data-k="${k}"]`);
    const arena = SuperbossUI.Arena(q('arena'), { mode: 'stream', boss: row.boss, who: 'You' });
    const sound = SuperbossUI.Sound();
    const tb = UI.el('<aside class="ob-team sb" aria-label="Operators in this fight"></aside>');
    arena.root.append(tb);
    const leaveBtn = UI.el('<button class="ob-leave" type="button">Leave fight</button>');
    arena.root.append(leaveBtn);
    leaveBtn.addEventListener('click', () => GameGuard.confirm ? GameGuard.confirm() : null);
    const paintTeam = teamPanel(tb, L);
    let holdAt = 0, held = 0, spx = null, selHeld = false, raf = 0, keys = null, sumShown = false, hits = 0;
    const clockNow = () => (holdAt || performance.now()) - held;
    const opts = OF.sbOpts(s, L.dyn, () => L.n);
    const fight = SuperFight.create({ ...opts, now: clockNow, rule: Combat.myRule ? Combat.myRule() : 'strict', hitBreak: Combat.myHitBreak ? Combat.myHitBreak() : true, inline: { flow: () => arena.flow }, onShift: arena.fxShift, select: true });
    function selHold(on) {
      if (on) { selHeld = true; if (!holdAt) holdAt = performance.now(); arena.scene.pause(true); return; }
      if (!selHeld) return;
      selHeld = false;
      if (holdAt) { held += performance.now() - holdAt; holdAt = 0; }
      arena.scene.pause(false);
    }
    // a 100 special's cutscene plays with the fight's clock held (as the streamer view does)
    function playCine(r) {
      arena.scene.pause(false);
      const sc = arena.scene, C = Combat.Specials.cine();
      const ctx = Object.assign({}, sc.cineCtx ? sc.cineCtx() : {}, { mode: 'superboss', spell: r.spell.id, hits: r.hits, hudExtra: [tb, leaveBtn], fallback: id => { if (sc.fx) sc.fx(id, r); } });
      return Promise.resolve(C.play(r.spell.id, ctx)).catch(() => null).then(x => { if (selHeld) arena.scene.pause(true); return x; });
    }
    spx = Combat.Selector ? Combat.Selector.flow({ me: fight.me, host: () => arena.root, sfx: (n, x) => sound.play(n, x), pause: on => selHold(on), cast: r => fight.pickCast(r), cine: r => playCine(r) }) : null;
    // team-ups (js/app/combat/teamup.js): a helper calls one, its word lights in your line, and when you've both typed
    // it the fight holds for a cutscene of the two of you on the boss; the boss takes the hit after
    let teamOn = false;
    function playTeam(c) {
      const sc = arena.scene;
      if (!window.Cine || !sc.teamCtx || fight.status !== 'fight') return Promise.resolve(null);
      selHold(true); arena.scene.pause(false); teamOn = true;
      const ctx = Object.assign({}, sc.teamCtx(c.helper.name), { mode: 'superboss', hudExtra: [tb, leaveBtn] });
      return Promise.resolve(Cine.play(c.cine, ctx)).catch(() => null).then(x => {
        teamOn = false; selHold(false);
        const st = fight.state();
        fight.teamHit(Math.round(st.maxHp * (c.def.share || 0.05)), { team: c.id, by: c.helper.name });
        return x;
      });
    }
    const team = window.TeamUp ? TeamUp.create({
      boss: row.boss, now: clockNow,
      helpers: () => (arena.scene.mates ? arena.scene.mates() : []).filter(m => L.present.includes(m.name)).map(m => ({ ...m, wpm: TeamUp.wpmOf(m.name) })),
      free: () => {
        const st = fight.state();
        if (st.status !== 'fight' || st.art.select || selHeld || teamOn || (window.Cine && Cine.active())) return false;
        return !(st.targets || []).some(x => x.kind === 'block' && x.left != null && x.left < 9000);
      },
      light: c => { const tg = fight.teamCall(c.word, c.ms, { tag: c.name.toUpperCase(), color: c.color }); return tg ? tg.id : null; },
      dark: id => fight.teamDrop(id),
      play: c => playTeam(c),
      host: () => arena.root,
      sfx: n => { const m = { teamCall: ['offer'], teamYou: ['selKey'], teamMate: ['selKey'], teamGo: ['sting'], teamMiss: ['fizzle'] }[n]; if (m) sound.play(...m); },
    }) : null;
    const off = fight.on('*', (n, d) => {
      if (team && n === 'teamTyped') team.typed(d.id);
      if (team && n === 'teamMiss') team.missed(d.id);
      arena.event(n, d);
      sound.event(n, d);
      if (n === 'hurt' && d.amount >= 8) { hits++; L.hit(); }
      if (n === 'go') arena.scene.event('mates', { list: L.present.map(name => ({ name })) });
      if (n === 'cast' && window.WPM) WPM.track('spell_cast', { spell: d.spell, mode: 'outbreak' });
      if (n === 'win') { tb.hidden = true; leaveBtn.hidden = true; const r = fight.result(); arena.whenDone(() => end('won', r)); }
      if (n === 'lose') setTimeout(() => end('lost', fight.result()), 1600);
    });
    arena.ready(`<b>${esc(row.name)} in ${esc(row.place.name)}</b><span>${opsLine(L.present.length || NET().get(gid).count)}. Press Enter to join the fight.</span>`);
    arena.state(fight.state());
    let lining = false;
    function begin() {
      if (fight.status !== 'ready' || lining) return;
      arena.ready(''); SuperAudio.unlock();
      if (termOn()) { fight.start(); return; }
      lining = true;
      lineup(L, q('stage'), () => { lining = false; if (fight.status === 'ready' && host.isConnected) fight.start(); });
    }
    const sumOf = r => (r ? { wpm: r.wpm, acc: r.acc, correct: r.correct, keys: r.keys } : null);
    function show(r) {
      if (sumShown) return;
      sumShown = true;
      const w = UI.el(`<div class="ob-sumwrap">${summaryHtml(r)}</div>`);
      // a win holds your bot on the left of the live arena with the card on the right, as the Superboss does (Gid, 5 Dec 2026)
      if (r.won && arena.scene.resultShot && arena.scene.resultShot()) { w.classList.add('side'); const h = w.querySelector('[data-res-op]'); if (h) h.dataset.frame = 'waist'; }
      arena.root.append(w);
      GameGuard.wire(w, shareText(r));
      GameGuard.operator(w);
      w.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (!b) return; if (b.dataset.act === 'back') location.hash = '#/outbreaks'; if (b.dataset.act === 'again') Router.reload(); });
      const first = w.querySelector('[data-act="back"]'); if (first && matchMedia('(pointer: fine)').matches) first.focus({ preventScroll: true });
    }
    function end(how, r) {
      GameGuard.stop();
      const res = L.finish(how, sumOf(r));
      show(res);
    }
    GameGuard.start({
      name: 'fight',
      live: () => !!(fight && ['countdown', 'fight', 'stagger', 'finish'].includes(fight.status) && fight.result().keys > 0 && !L.over),
      pause: on => {
        if (on) { if (!holdAt) holdAt = performance.now(); arena.scene.pause(true); return; }
        if (holdAt) { held += performance.now() - holdAt; holdAt = 0; }
        arena.scene.pause(false);
      },
      end: leaving => { holdAt = 0; const r = L.finish('left', sumOf(fight.result())); if (leaving) return leftSummary(r); show(r); return null; },
    });
    keys = TT.captureKeys(q('arena'), {
      label: 'Type the words to fight the boss. Press Enter to join.',
      onChar: ch => { SuperAudio.unlock(); if (L.over) return; if (fight.status === 'won') { arena.skip(); return; } fight.char(ch); },
      onBack: whole => fight.back(whole),
      onKey: k => {
        if (k !== 'Enter') return;
        if (sumShown) { location.hash = '#/outbreaks'; return; }
        if (fight.status === 'ready') begin(); else if (fight.status === 'won') arena.skip(); else fight.char(' ');
      },
    });
    if (matchMedia('(pointer: fine)').matches) keys.focus();
    const forward = e => {
      if (!e.isTrusted) return;
      const a = document.activeElement;
      if (a === keys.el) return;
      if (a && a !== document.body && a.id !== 'view' && (!a.closest('.sb-stage') || /INPUT|TEXTAREA|SELECT|BUTTON|A/.test(a.tagName))) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key.length !== 1 && e.key !== 'Enter') return;
      e.preventDefault(); keys.focus();
      keys.el.dispatchEvent(new KeyboardEvent('keydown', { key: e.key, bubbles: true, cancelable: true }));
    };
    document.addEventListener('keydown', forward);
    function loop() {
      raf = requestAnimationFrame(loop);
      // once you're out (battery, left) the fight stops with you; a win keeps ticking for the finisher
      if (!(L.over && fight.status === 'fight')) fight.tick();
      const st = fight.state();
      if (st.status === 'fight' && !L.over) {
        const r = fight.result();
        L.my = r.dmg;
        L.step(clockNow(), { keys: r.keys, good: r.correct, letters: r.correct, hits },
          h => { fight.team(h.amount, h.name); if (h.shot) arena.scene.event('teamHit', { who: h.name, amount: h.amount }); },
          add => fight.grow(add),
          names => arena.scene.event('mates', { list: names.map(name => ({ name })) }));
        L.dyn.step({ t: L.active, ...L.sample(), hp: st.art.hp / 100, pace: opts.tune.wpm });
        if (L.batWarn) { arena.banner(L.batWarn, 'Your bot leaves the fight at 0%.', 'enrage', 1800); L.batWarn = ''; }
        if (L.batOut) end('battery', fight.result());
      }
      arena.state(st); sound.state(st);
      paintTeam();
      if (team && st.status === 'fight' && !L.over) team.update();
    }
    raf = requestAnimationFrame(loop);
    const snd = e => SuperAudio.setOn(!!(e.detail && e.detail.on));
    addEventListener('wpm-sound', snd);
    SuperAudio.setOn(TT.soundOn());
    // tests: the boss to 0 HP, then the finish phrase typed for you once the stagger is over
    const pickOpen = () => { const sel = fight.me.selection(); if (sel) { const r = fight.me.pick(Combat.spell(sel.spells[0]).word); if (r) fight.pickCast(r); } };
    const win = () => {
      pickOpen(); fight.debug.finish(60000);
      const t0 = Date.now(), iv = setInterval(() => {
        pickOpen();
        const st = fight.state();
        if (st.status === 'finish' && st.finish) { for (const ch of st.finish.phrase) fight.char(ch); clearInterval(iv); }
        else if (st.status !== 'stagger' || Date.now() - t0 > 15000) clearInterval(iv);
      }, 200);
    };
    // tests: hold the fight's clock (no attacks come) while the scene is stepped for stills
    const hold = on => { if (on) { if (!holdAt) holdAt = performance.now(); } else if (holdAt) { held += performance.now() - holdAt; holdAt = 0; } };
    hooks({ L, kind: 'sb', win, fight: () => fight, begin, arena, hold, team: () => team });
    return () => {
      GameGuard.stop();
      if (!L.over) L.finish('left', sumOf(fight.result()));
      cancelAnimationFrame(raf);
      document.removeEventListener('keydown', forward);
      removeEventListener('wpm-sound', snd);
      off();
      if (team) team.dispose();
      if (spx) { spx.off(); spx = null; }
      SuperAudio.stop();
      arena.dispose();
    };
  }

  // ---------- test hooks: window._ob (OUTBREAKS.md) ----------
  let cur = null;
  function hooks(c) { cur = c; }
  window._ob = {
    // a boss breaking out now, with n simulated operators already fighting: -> its id
    spawn: (boss, place, pop = 0, ageMin) => NET().test.spawn(boss, place, { pop, ageMin }),
    pop: (gid, n) => NET().test.pop(gid, n),
    skip: ms => NET().test.skip(ms),
    clear: () => NET().test.clear(),
    list: () => NET().list(),
    get: gid => NET().get(gid),
    // the speed outbreaks are sized for in this tab (otherwise your recent average, or 60)
    wpm: n => { window.__obWpm = n || 0; return X().wpmOf(); },
    // the fight now
    layer: () => cur && cur.L,
    fight: () => cur && cur.fight(),
    plan: () => cur && cur.plan && cur.plan(),
    begin: () => cur && cur.begin && cur.begin(),
    level: v => { if (cur) { cur.L.dyn.set(v); if (cur.kind === 'rush' && cur.plan()) window.OutbreakFight.rushPace(cur.plan(), cur.L.s, cur.L.dyn.k(), cur.L.n); } return cur && cur.L.dyn.n(); },
    finish: () => cur && cur.win(),
    // a Superboss outbreak's arena (scene, bench), and a SuperBot typing for you at wpm (0 stops it); it skips the specials
    arena: () => cur && cur.arena,
    hold: on => cur && cur.hold && cur.hold(on),
    // team-ups (js/app/combat/teamup.js): the caller for this fight (state(), force(id, helper), mateNow())
    team: () => cur && cur.team && cur.team(),
    bot: (wpm = 90) => {
      if (!cur || cur.kind !== 'sb') return false;
      if (cur.botIv) clearInterval(cur.botIv);
      cur.botIv = 0;
      if (!wpm) return false;
      const f = cur.fight(), b = SuperBot.create({ state: () => f.state(), char: c => f.char(c), back: w => f.back(w), now: () => performance.now() }, { wpm, acc: 0.985, react: 240 });
      cur.botIv = setInterval(() => { if (f.me.selection && f.me.selection()) { f.me.skip('skip'); return; } if (f.state().status === 'fight' || f.state().status === 'finish') b.step(); }, 16);
      return true;
    },
    state: () => cur && { kind: cur.kind, n: cur.L.n, present: cur.L.present, my: Math.round(cur.L.my), level: cur.L.dyn.n(), solo: cur.L.s.solo, max: cur.L.s.max, start: cur.L.s.start, over: cur.L.over, result: cur.L.result && { how: cur.L.result.how, rank: cur.L.result.me.rank, coins: cur.L.result.coins } },
  };

  Router.register('outbreaks', (() => {
    let stop = null;
    return { title: 'Outbreaks', mount(el) { stop = listPage(el); }, unmount() { if (stop) stop(); stop = null; } };
  })());
  Router.register('outbreak', (() => {
    let stop = null, el = null, gid = '';
    function mount(root, params) { el = root; gid = decodeURIComponent(params[0] || ''); stop = fightPage(el, gid); }
    function unmount() { if (stop) { try { stop(); } catch (e) { console.error(e); } } stop = null; cur = null; }
    return { title: 'Outbreak', mount, unmount, update(params) { unmount(); el.innerHTML = ''; mount(el, params); } };
  })());
})();
