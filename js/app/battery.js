// Battery: every bot in the Hangar has its own battery for the World Boss (Art and Gid, 28-29 Nov 2026).
// Art: people should come back every day, not play one endless raid. Gid: at 0% the bot is locked out,
// "undergoing repairs, shield recharging"; idling in the raid gets you knocked out; coins rush a repair,
// and the price steps up with each paid repair that day and resets at midnight.
//
//   - A full battery lasts 30 minutes of raiding (TUNE.raidMin of raid time; menus, the scoreboard, the
//     countdown and a hidden tab don't count). Each hit that reaches your bot costs TUNE.hit more, so a
//     raid that takes a lot of hits runs out a few minutes sooner.
//   - It recharges on its own when the bot isn't raiding, 0 to full in TUNE.rechargeMin by the real clock,
//     so it keeps charging while the site is closed.
//   - At 0% the bot flies out of the raid and is under repair until it's back to TUNE.unlock. Another
//     charged bot can raid, and every other mode is untouched.
//   - Rush repair fills it now for coins: TUNE.repair x what's missing x TUNE.step ^ (paid repairs today).
//   - A rewarded ad adds TUNE.ad, TUNE.adsPerDay times a day, through window.adPlayRewarded (ADS.md).
//   - Capacity: a bot's own (BotKit.BOTS[id].battery, 1 for all six now) plus its armour set's
//     (BotKit.ARMOR[set].battery) plus the best battery cell owned (REWARDS.shop.battery). A capacity of
//     1.5 drains 1.5 times slower; recharge time stays the same.
//   - Art's account (profile.art) and streamer mode (Battery.streamer(true) or ?streamer=1) use no battery
//     and can't be idled out. Training raids don't drain.
//   - TEST SWITCHES, REMOVE BEFORE LAUNCH: ?battery=off (or Battery.off(true), or the Hangar's "Battery test"
//     button) turns the battery and the idle knockout off in this browser until ?battery=on; ?battery=full
//     refills every bot. Search for "REMOVE BEFORE LAUNCH" in battery.js and hangar.js.
//
//   Battery.info(id)        -> { id, level 0..1, locked, readyIn, fullIn (ms), cap, minutes, low, crit, exempt, raiding }
//   Battery.start(id) / Battery.drain(ms) / Battery.hit() / Battery.stop()      a raid; drain and hit return
//                              { warn: 0.15 | 0.05 } when a warning level is crossed, { empty: true } at 0
//   Battery.knockout(id)    idled out: 0% and under repair
//   Battery.price(id)       -> { price, mult, next, paid }      Battery.rush(id) -> { ok, price, reason }
//   Battery.adsLeft()       Battery.watchAd(id) -> Promise<{ ok, reason }>
//   Battery.raidBot() / Battery.setRaidBot(id)   the bot picked on the World Boss entry (null: your division's)
//   Battery.refill()        test switch: every bot to full
//   Battery.idle(opts)      the idle tracker the raid uses: key(), step(dtMs, counts, hold) -> 'warn' | 'knock' | null
//   Battery.cell(info), Battery.panel(id), Battery.wire(root, after), Battery.refresh(root)   shared UI
//   Battery.create(env)     a separate instance with its own clock and storage (tools/boss/battery-test.js)
(() => {
  const TUNE = {
    raidMin: 30,          // minutes of raid time that empty a capacity-1 battery with no hits
    hit: 0.005,           // charge a hit on your bot takes (0.5%), divided by capacity
    rechargeMin: 120,     // 0 to full while not raiding
    unlock: 0.3,          // a bot that ran flat is under repair until it's back to this
    warn: [0.15, 0.05],
    ad: 0.4, adsPerDay: 3,
    repair: 300,          // coins for a rush repair from 0 to full at x1 (a 30 min raid pays about 1,200)
    step: 1.5,            // each paid repair today multiplies the next one's price
    minPrice: 20,
    idleMs: 45000,        // typing nothing for this long in a raid brings the warning
    idleWarnMs: 10000,    // then the boss fires at you this long after it
  };
  const pad = n => String(n).padStart(2, '0');
  const dayOf = ms => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  // 1:58:30, 35:12
  const clock = ms => { const s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`; };

  function create(env) {
    const now = env.now || (() => Date.now());
    let S = read(), live = null, savedAt = 0;
    function read() { const s = (env.load && env.load()) || {}; return { v: 1, bots: s.bots || {}, day: s.day || '', paid: s.paid || 0, ads: s.ads || 0, raid: s.raid || null }; }
    const save = () => { savedAt = now(); if (env.save) env.save(S); };
    const exempt = () => !!(env.exempt && env.exempt());
    const rate = () => 1 / (TUNE.rechargeMin * 60000);
    function roll() { const d = dayOf(now()); if (S.day !== d) { S.day = d; S.paid = 0; S.ads = 0; } }
    const raw = id => S.bots[id] || { c: 1, at: now(), rep: false };
    const own = id => (S.bots[id] ||= { c: 1, at: now(), rep: false });
    const levelOf = (b, id, t) => (live === id ? b.c : Math.min(1, b.c + Math.max(0, t - b.at) / (TUNE.rechargeMin * 60000)));
    // fold the recharge since the last write into the stored charge
    function bake(id) {
      const b = own(id), t = now();
      b.c = levelOf(b, id, t); b.at = t;
      if (b.rep && b.c >= TUNE.unlock) b.rep = false;
      return b;
    }
    function capacity(id) {
      const c = env.capacity ? env.capacity(id) : null;
      return Math.max(0.5, c == null ? 1 : c);
    }
    function info(id) {
      const t = now(), b = raw(id), ex = exempt();
      const level = ex ? 1 : levelOf(b, id, t), cap = capacity(id);
      const locked = !ex && !!b.rep && level < TUNE.unlock;
      const raiding = live === id;
      return {
        id, level, cap, locked, exempt: ex, raiding,
        readyIn: locked ? (TUNE.unlock - level) / rate() : 0,
        fullIn: !raiding && level < 1 ? (1 - level) / rate() : 0,
        minutes: level * TUNE.raidMin * cap,
        low: !ex && level <= TUNE.warn[0], crit: !ex && level <= TUNE.warn[1],
      };
    }
    function start(id) { if (exempt() || !id) { live = null; return info(id); } bake(id); live = id; save(); return info(id); }
    function take(amount) {
      if (!live || exempt()) return null;
      const b = own(live), before = b.c;
      b.c = Math.max(0, b.c - amount); b.at = now();
      let out = null;
      for (const w of TUNE.warn) if (before > w && b.c <= w) out = { warn: w };
      if (b.c <= 0) { b.rep = true; out = { empty: true }; live = null; save(); }
      else if (out || now() - savedAt > 2000) save();
      return out;
    }
    const drain = ms => take(Math.max(0, ms) / (TUNE.raidMin * 60000 * capacity(live)));
    const hit = (n = 1) => take(TUNE.hit * n / capacity(live));
    function stop() { if (!live) return; own(live).at = now(); live = null; save(); }
    function knockout(id) { const b = bake(id); b.c = 0; b.rep = true; if (live === id) live = null; save(); return info(id); }
    function price(id) {
      roll();
      const missing = 1 - info(id).level, mult = Math.pow(TUNE.step, S.paid);
      const p = missing <= 0.001 ? 0 : Math.max(TUNE.minPrice, Math.ceil(TUNE.repair * missing * mult / 5) * 5);
      return { price: p, mult, next: Math.pow(TUNE.step, S.paid + 1), paid: S.paid };
    }
    function rush(id) {
      const p = price(id);
      if (!p.price) return { ok: false, reason: 'full' };
      if (!env.spend || !env.spend(p.price)) return { ok: false, reason: 'coins', price: p.price };
      const b = bake(id); b.c = 1; b.rep = false; S.paid++; save();
      return { ok: true, price: p.price };
    }
    const adsLeft = () => { roll(); return Math.max(0, TUNE.adsPerDay - S.ads); };
    async function watchAd(id) {
      if (!adsLeft()) return { ok: false, reason: 'cap' };
      if (info(id).level >= 1) return { ok: false, reason: 'full' };
      let r = null;
      try { r = await (env.ad ? env.ad() : Promise.resolve({ ok: true })); } catch (e) { r = null; }
      if (!r || !r.ok) return { ok: false, reason: 'ad' };
      if (!adsLeft()) return { ok: false, reason: 'cap' };
      const b = bake(id); b.c = Math.min(1, b.c + TUNE.ad); if (b.c >= TUNE.unlock) b.rep = false; S.ads++; save();
      return { ok: true };
    }
    function refill(ids) { const t = now(); for (const id of new Set([...(ids || []), ...Object.keys(S.bots)])) S.bots[id] = { c: 1, at: t, rep: false }; save(); }
    return {
      TUNE, info, start, drain, hit, stop, knockout, price, rush, adsLeft, watchAd, refill, capacity,
      live: () => live,
      raidBot: () => S.raid, setRaidBot: id => { S.raid = id || null; save(); },
      exempt, idle, clock, dayOf,
      reload: () => { S = read(); },
      _state: () => S,
    };
  }

  // The idle tracker (Gid: "if they idle in the World Boss, the boss will target them"). The raid steps it
  // with real ms; counts is false in pauses, menus, the scoreboard, the countdown and the result, so those
  // never count. hold is true while a beam face-off is on, so the shot waits for it to end. Any key resets it.
  function idle(o = {}) {
    const after = o.after != null ? o.after : TUNE.idleMs, grace = o.grace != null ? o.grace : TUNE.idleWarnMs;
    let ms = 0, state = 'ok';
    return {
      key() { const was = state === 'warn'; ms = 0; if (state !== 'out') state = 'ok'; return was; },
      step(dt, counts, hold) {
        if (!counts || state === 'out') return null;
        ms += Math.max(0, dt);
        if (state === 'ok' && ms >= after) { state = 'warn'; return 'warn'; }
        if (state === 'warn' && ms >= after + grace && !hold) { state = 'out'; return 'knock'; }
        return null;
      },
      left: () => (state === 'warn' ? Math.max(0, after + grace - ms) : null),
      idleMs: () => ms,
      state: () => state,
      reset() { ms = 0; state = 'ok'; },
    };
  }

  const api = { create, idle, TUNE, clock };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window === 'undefined') return;

  // ---------- the site's instance ----------
  // The ad slot. No ad network is set up yet, so this resolves at once. ADS.md says how to plug in
  // Google's H5 Games Ads (Ad Placement API). A real one resolves { ok: true } only after the ad was watched.
  if (!window.adPlayRewarded) window.adPlayRewarded = () => Promise.resolve({ ok: true, demo: true });
  const KEY = 'wpm-battery';
  const store = {
    get: (k, d) => { try { if (window.TT && TT.store) return TT.store.get(k, d); const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: (k, v) => { try { if (window.TT && TT.store) TT.store.set(k, v); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  };
  const owns = id => !!(window.WPM && WPM.owns && WPM.owns(id));
  // why this browser uses no battery: 'test' (the test switch), 'art' (Art's account), 'streamer', or ''
  const exemptWhy = () => {
    if (window.Dev && Dev.on() && store.get('wpm-battery-off', '1') === '1') return 'test';   // owner access: no battery unless switched back on
    const p = window.WPM && WPM.profile ? WPM.profile() : {};
    return p.art ? 'art' : (p.streamer || store.get('wpm-streamer', '0') === '1') ? 'streamer' : '';
  };
  const B = create({
    load: () => store.get(KEY, null),
    save: s => store.set(KEY, s),
    spend: n => !!(window.WPM && WPM.spend(n, 'battery')),
    ad: () => window.adPlayRewarded(),
    exempt: () => !!exemptWhy(),
    capacity: id => {
      const K = window.BotKit, bot = K && K.BOTS[id];
      let c = (bot && bot.battery) || 1;
      // the bot's armour set, if it's bought
      const look = ((store.get('wpm-bot', null) || {}).bots || {})[id] || {};
      const a = look.armor && K && K.ARMOR[look.armor];
      if (a && a.battery && (!K.itemFor || !K.itemFor('armor', look.armor) || owns(K.itemFor('armor', look.armor).id))) c += a.battery;
      // the best battery cell owned
      const cells = ((window.REWARDS && REWARDS.shop && REWARDS.shop.battery) || []).filter(x => owns(x.id));
      c += cells.reduce((m, x) => Math.max(m, x.battery || 0), 0);
      return c;
    },
  });
  const ids = () => (window.BotKit ? Object.keys(BotKit.BOTS) : []);
  // the bot that raids: the one picked on the World Boss entry if you own it, else the hangar's (BotKit.mine)
  B.raidBotId = () => { const r = B.raidBot(); if (r && window.BotKit && BotKit.ownsBot(r)) return r; return window.BotKit ? BotKit.mine().id : 'pixel'; };
  B.streamer = on => { if (on === undefined) return store.get('wpm-streamer', '0') === '1'; store.set('wpm-streamer', on ? '1' : '0'); };
  B.why = exemptWhy;
  // the test switch: no battery and no idle knockout in this browser. REMOVE BEFORE LAUNCH (this line, the
  // 'test' line in exemptWhy, ?battery=off|on|full below and the Hangar's test buttons)
  B.off = on => { if (on === undefined) return !!(window.Dev && Dev.on()) && store.get('wpm-battery-off', '1') === '1'; store.set('wpm-battery-off', on ? '1' : '0'); };
  // ?battery=off|on the test switch, ?battery=full refills every bot, ?streamer=1|0 streamer mode. REMOVE BEFORE LAUNCH
  try {
    const q = new URLSearchParams(location.search), v = window.Dev && Dev.on() ? q.get('battery') : null;
    if (v === 'off' || v === 'on') B.off(v === 'off');
    if (v === 'full') B.refill(ids());
    if (q.has('streamer') && window.Dev && Dev.on()) B.streamer(q.get('streamer') === '1');   // owner access only
  } catch (e) {}

  // ---------- shared UI ----------
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const fmt = n => (window.UI && UI.fmt ? UI.fmt(n) : String(n));
  const coin = () => (window.UI && UI.coin ? UI.coin() : '');
  // whole percent, rounded: a bot just knocked out shows 0%, not 1% a few seconds into its recharge
  const pct = i => Math.max(0, Math.min(i.level < 1 ? 99 : 100, Math.round(i.level * 100)));
  const stateOf = i => (i.exempt ? 'ex' : i.locked ? 'rep' : i.crit ? 'crit' : i.low ? 'low' : '');
  // a small segmented cell: 8 segments and a terminal
  B.cell = (i, cls = '') => {
    const n = 8, on = i.exempt ? n : Math.ceil(pct(i) / 100 * n - 1e-6);
    const chg = !i.exempt && !i.raiding && i.level < 1 ? ' chg' : '';
    let segs = '';
    for (let k = 0; k < n; k++) segs += `<i class="${k < on ? 'on' : ''}${k === on && chg ? ' next' : ''}"></i>`;
    return `<span class="bat ${cls} ${stateOf(i)}${chg}" data-bat-cell="${esc(i.id)}" data-bat-cls="${esc(cls)}" data-bat-k="${on}${stateOf(i)}${chg}" role="img" aria-label="${i.exempt ? exText() : `Battery ${pct(i)}%`}"><span class="bat-segs">${segs}</span><b class="bat-tip"></b></span>`;
  };
  // the line under a cell
  // what an exempt account sees instead of a charge
  const exText = () => ({ test: 'Battery off (test)', art: 'No battery on this account', streamer: 'No battery in streamer mode' })[exemptWhy()] || 'No battery';
  B.exText = exText;
  B.status = i => (i.exempt ? exText()
    : i.locked ? `Ready in ${clock(i.readyIn)}`
      : `${pct(i)}% · ${Math.max(0, Math.floor(i.minutes))} min`);
  // the shortest: 72% or the repair countdown
  B.short = i => (i.exempt ? '' : i.locked ? clock(i.readyIn) : `${pct(i)}%`);
  // the repair screen, for a bot under repair or any bot below full
  B.panel = (id, o = {}) => {
    const i = B.info(id), p = B.price(id), left = B.adsLeft();
    if (i.exempt) return `<div class="bat-rep ex" data-bat-id="${esc(id)}"><p class="bat-rep-h"><b>${exText()}</b></p></div>`;
    const head = i.locked ? '<b>Under repair</b>' : i.level >= 1 ? '<b>Fully charged</b>' : '<b>Charging</b>';
    const times = i.locked ? `Ready in <b data-bat-ready>${clock(i.readyIn)}</b> · full in <span data-bat-full>${clock(i.fullIn)}</span>`
      : i.level < 1 ? `Full in <b data-bat-full>${clock(i.fullIn)}</b> · <span data-bat-min>${Math.floor(i.minutes)}</span> min of raiding` : `<span data-bat-min>${Math.floor(i.minutes)}</span> min of raiding`;
    const x = v => `x${+v.toFixed(2)}`;
    return `<div class="bat-rep${i.locked ? ' locked' : ''}${o.big ? ' big' : ''}" data-bat-id="${esc(id)}">
      <p class="bat-rep-h">${head}</p>
      <div class="bat-rep-bar" role="meter" aria-label="Charge" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct(i)}"><i data-bat-bar style="width:${(i.level * 100).toFixed(1)}%"></i>${i.locked ? `<s style="left:${TUNE.unlock * 100}%" title="Ready at ${TUNE.unlock * 100}%"></s>` : ''}<em data-bat-pct>${pct(i)}%</em></div>
      <p class="bat-rep-t">${times}</p>
      ${i.level < 1 ? `<div class="bat-rep-acts">
        <button type="button" class="btn" data-bat-ad ${left ? '' : 'disabled'} title="Placeholder: no ad network yet, so the charge is added at once"><span class="bat-nw">Watch an ad: +${TUNE.ad * 100}%</span> <small>${left} of ${TUNE.adsPerDay} left today · placeholder</small></button>
        <button type="button" class="btn out" data-bat-rush><span class="bat-nw">Rush repair</span> <span class="bat-price">${coin()}<b data-bat-price>${fmt(p.price)}</b></span></button>
      </div>
      <p class="bat-rep-note">Rush repairs today: ${x(p.mult)} now, ${x(p.next)} next, ${x(p.next * TUNE.step)} after. Back to x1 at midnight.</p>
      <p class="bat-rep-msg" data-bat-msg aria-live="polite"></p>` : ''}
    </div>`;
  };
  // the buttons in any panel under root; after(kind, id) runs once something changed
  B.wire = (root, after) => {
    root.addEventListener('click', async e => {
      const box = e.target.closest('[data-bat-id]'); if (!box) return;
      const id = box.dataset.batId, msg = box.querySelector('[data-bat-msg]');
      if (e.target.closest('[data-bat-rush]')) {
        const r = B.rush(id);
        if (r.ok) after && after('rush', id, r);
        else if (msg) msg.textContent = r.reason === 'coins' ? `You need ${fmt(r.price - (window.WPM ? WPM.coins() : 0))} more coins.` : '';
      } else if (e.target.closest('[data-bat-ad]')) {
        const b = e.target.closest('[data-bat-ad]'); b.disabled = true;
        const r = await B.watchAd(id);
        if (r.ok) after && after('ad', id, r);
        else { b.disabled = !B.adsLeft(); if (msg) msg.textContent = r.reason === 'cap' ? 'No ads left today.' : r.reason === 'ad' ? 'The ad did not finish.' : ''; }
      }
    });
  };
  // the countdowns, bars, prices and cells under root, once a second
  B.refresh = root => {
    if (!root) return false;
    let changed = false;
    root.querySelectorAll('[data-bat-id]').forEach(box => {
      const i = B.info(box.dataset.batId), set = (s, v) => { const n = box.querySelector(s); if (n && n.textContent !== v) n.textContent = v; };
      // crossing back to usable or to full changes what the panel offers, so the page repaints it
      if (box.classList.contains('locked') !== i.locked || (i.level >= 1) !== !box.querySelector('[data-bat-rush]')) { changed = true; return; }
      set('[data-bat-ready]', clock(i.readyIn)); set('[data-bat-full]', clock(i.fullIn)); set('[data-bat-min]', String(Math.floor(i.minutes)));
      set('[data-bat-pct]', pct(i) + '%'); set('[data-bat-price]', fmt(B.price(i.id).price));
      const bar = box.querySelector('[data-bat-bar]'); if (bar) bar.style.width = (i.level * 100).toFixed(1) + '%';
    });
    root.querySelectorAll('[data-bat-cell]').forEach(c => { const n = B.cell(B.info(c.dataset.batCell), c.dataset.batCls || ''); if (!n.includes(`data-bat-k="${c.dataset.batK}"`)) c.outerHTML = n; });
    root.querySelectorAll('[data-bat-line]').forEach(n => { const v = B.status(B.info(n.dataset.batLine)); if (n.textContent !== v) n.textContent = v; });
    root.querySelectorAll('[data-bat-short]').forEach(n => { const i = B.info(n.dataset.batShort), v = B.short(i); if (n.textContent !== v) n.textContent = v; const b = n.closest('[data-rbot]'); if (b && b.classList.contains('rep') !== i.locked) changed = true; });
    return changed;
  };
  B.ids = ids;
  B.pct = pct;
  window.Battery = B;
})();
