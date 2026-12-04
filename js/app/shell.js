// The parts of the page that stay put between routes: the top bar and its Menu panel, the
// sound toggle, toasts and the falling-code background.
(() => {
  // ---------- nav ----------
  // The bar keeps the logo, four pages, the streak, coins and the Menu button. Every page is in the
  // Menu panel (#nav, a popover). On a fight page the bar drops to a slim strip (html.top-fight) with
  // the page's name, coins, sound and Menu, and elsewhere it slides away while you scroll down.
  const coinsEl = document.getElementById('nav-coins');
  const coinsNum = coinsEl.querySelector('span');
  const me = document.getElementById('nav-me');
  const menuMe = document.querySelector('#menu .menu-me');
  function paintMe() {
    const p = WPM.profile();
    for (const im of [me.querySelector('img'), menuMe]) {
      if (!im) continue;
      if (window.Avatar) { Avatar.apply(im, Avatar.mine(), 68); drawMeSoon(im); } else im.src = UI.avatar(p.avatar, 68);
    }
    me.querySelector('b').textContent = p.name;
    const lv = WPM.levelInfo ? WPM.levelInfo().level : 1;
    const cl = window.Ops && Ops.clearance ? Ops.clearance() : null;
    me.querySelector('small').textContent = `Level ${lv}${cl ? ` · ${cl.cl} ${cl.name}` : ''}`;
  }
  // the nav picture is the player's operator; on a page that doesn't load 3D it's drawn once,
  // when the browser is idle and nobody is mid-fight, then kept in localStorage
  const meTimer = new Map();
  function drawMeSoon(im) {
    clearTimeout(meTimer.get(im));
    if (Avatar.src(Avatar.mine(), 68, 34)) return;
    meTimer.set(im, setTimeout(function go() {
      if (UI.playing && UI.playing()) { meTimer.set(im, setTimeout(go, 5000)); return; }
      (window.requestIdleCallback || (f => setTimeout(f, 0)))(() => Avatar.thumb(Avatar.mine(), 68, 34).then(u => { if (u) im.src = u; }));
    }, 2500));
  }
  function paintCoins(bump) {
    coinsNum.textContent = UI.fmt(WPM.coins());
    if (bump) { coinsEl.classList.remove('bump'); void coinsEl.offsetWidth; coinsEl.classList.add('bump'); }
  }
  // a coin boost from a surprise drop shows on the coins until it runs out
  const boostTag = document.createElement('b'); boostTag.className = 'coin-boost'; boostTag.hidden = true; coinsEl.append(boostTag);
  let boostT = 0;
  function paintBoost() {
    clearTimeout(boostT);
    const bo = WPM.boost && WPM.boost();
    boostTag.hidden = !bo;
    if (!bo) { coinsEl.removeAttribute('title'); return; }
    const mins = Math.ceil((bo.until - Date.now()) / 60000);
    boostTag.textContent = `x${bo.mult}`;
    coinsEl.title = `Coin boost x${bo.mult}: ${mins} min left`;
    boostT = setTimeout(paintBoost, 30000);
  }
  paintMe(); paintCoins(); paintBoost();
  WPM.on('boost', paintBoost);
  WPM.on('profile', paintMe);
  WPM.on('level', paintMe);
  WPM.on('coins', () => paintCoins(true));
  WPM.on('reset', () => { paintMe(); paintCoins(); Router.reload(); });

  // ---------- sound: the button in the fight strip and the one in the menu ----------
  const sounds = [...document.querySelectorAll('.sound-btn')];
  const paintSound = v => sounds.forEach(b => b.setAttribute('aria-pressed', v));
  paintSound(TT.soundOn());
  sounds.forEach(b => b.addEventListener('click', () => {
    const v = !TT.soundOn();
    TT.setSound(v);
    paintSound(v);
    dispatchEvent(new CustomEvent('wpm-sound', { detail: { on: v } }));
  }));
  // the Sound row in the typing options flips it too
  addEventListener('wpm-sound', e => paintSound(!!(e.detail && e.detail.on)));

  // ---------- menu panel ----------
  const top = document.querySelector('header.top');
  const mb = document.getElementById('menu'), nav = document.getElementById('nav');
  const html = document.documentElement;
  const isOpen = () => nav.matches(':popover-open');
  const closeMenu = () => { if (isOpen()) nav.hidePopover(); };
  nav.addEventListener('toggle', ev => {
    const open = ev.newState === 'open';
    nav.classList.toggle('open', open);   // js/app/buddy.js stows Tilde on a phone while it's open
    mb.setAttribute('aria-expanded', open);
    if (open) {
      showTop();
      const set = nav.querySelector('.mn-settings');
      if (set) set.hidden = !(window.Router && Router.get('settings'));
    }
  });
  nav.addEventListener('click', e => { if (e.target.closest('a')) closeMenu(); });
  // opened from the keyboard, focus goes to the page you're on (or the first link)
  mb.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') mb.dataset.kb = '1'; });
  nav.addEventListener('toggle', ev => {
    if (ev.newState !== 'open' || !mb.dataset.kb) return;
    delete mb.dataset.kb;
    (nav.querySelector('.mn-groups a[aria-current="page"]') || nav.querySelector('a')).focus();
  });
  // Esc closes the menu and stops there, so a fight page doesn't also pause or leave
  addEventListener('keydown', e => {
    if (e.key === 'Escape' && isOpen()) { e.stopImmediatePropagation(); e.preventDefault(); closeMenu(); mb.focus(); }
  }, true);

  // ---------- where you are ----------
  // The router marks links by page name; Boss Rush, Breach, Race and All games share the play page,
  // so the menu marks the exact address and the bar marks the page.
  // the World Boss keeps the full bar, standing still while you scroll (Gid, 4 Dec: "just this bar stays static")
  const FIGHT = ['superboss', 'duel', 'outbreak'], STAY = ['boss'];
  const where = document.getElementById('top-where');
  function mark() {
    const path = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
    const name = window.Router && Router.current ? Router.current() || path[0] || 'home' : path[0] || 'home';
    const full = '#/' + [name, ...(name === 'play' && path[1] ? [path[1]] : [])].join('/');
    const links = [...nav.querySelectorAll('.mn-groups a')];
    const exact = links.find(a => a.getAttribute('href') === full);
    for (const a of links) {
      const on = exact ? a === exact : a.dataset.route === name;
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    }
    for (const a of document.querySelectorAll('#quick a')) {
      if (a.dataset.route === name) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    }
    const fight = FIGHT.includes(name) || (name === 'play' && ['breach', 'race', 'rush'].includes(path[1]));
    html.classList.toggle('top-fight', fight);
    html.classList.toggle('top-stay', STAY.includes(name));
    if (STAY.includes(name)) showTop(true);
    where.textContent = fight && exact ? exact.textContent : '';
  }
  addEventListener('wpm-route', mark);
  addEventListener('hashchange', () => { closeMenu(); showTop(true); setTimeout(mark); });

  // ---------- out of the way while scrolling down (Gid: on every site of his) ----------
  // Never on a fight page, and never while the menu or the daily panel is open.
  let lastY = scrollY, ticking = false;
  function showTop(now) {
    if (!html.classList.contains('top-away')) return;
    if (now) { top.classList.add('no-anim'); html.classList.remove('top-away'); void top.offsetHeight; top.classList.remove('no-anim'); }
    else html.classList.remove('top-away');
  }
  addEventListener('scroll', () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      const y = scrollY, dy = y - lastY;
      if (Math.abs(dy) < 6) return;
      lastY = y;
      const keep = html.classList.contains('top-fight') || html.classList.contains('top-stay') || isOpen() || !!document.querySelector('.today-pop:popover-open') || top.contains(document.activeElement);
      if (dy > 0 && y > top.offsetHeight * 2 && !keep) html.classList.add('top-away');
      else if (dy < 0 || y <= top.offsetHeight) showTop();
    });
  }, { passive: true });
  top.addEventListener('focusin', () => showTop());

  // ---------- toasts ----------
  const box = document.getElementById('toasts');
  // Toasts that arrive together (coins, level and achievement from one run) show one after
  // another, at most two on screen at once and one on a phone.
  const queue = [];
  let next = 0;
  function toast(kind, html, ms = 3200) { queue.push({ kind, html, ms }); pump(); }
  function pump() {
    if (!queue.length || next) return;
    // nothing covers the word line: toasts wait while a fight is on (js/app/game-guard.js) and show after it
    if (window.GameGuard && GameGuard.active()) { next = setTimeout(() => { next = 0; pump(); }, 1000); return; }
    const max = matchMedia('(max-width: 700px)').matches ? 1 : 2;
    if (box.querySelectorAll('.toast:not(.out)').length >= max) { next = setTimeout(() => { next = 0; pump(); }, 250); return; }
    const { kind, html, ms } = queue.shift();
    const t = UI.el(`<div class="toast ${kind}">${html}</div>`);
    box.append(t);
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, ms);
    next = setTimeout(() => { next = 0; pump(); }, 700);
  }
  // null: js/app/progress-ui.js shows its own toast for these
  const REASON = { typing: '', 'level up': ' for the level', achievement: ' for the achievement', streak: null, task: null, weekly: null, gift: null, 'free typing': null };
  WPM.on('coins', ({ delta, reason }) => {
    if (delta > 0 && REASON[reason] !== null) toast('t-coin', `${UI.coin()}<span><b>+${UI.fmt(delta)}</b> coins${REASON[reason] ?? ''}</span>`);
  });
  // a cutscene's sound that didn't start (js/app/combat/cine/cine.js), for the owners' accounts only, after the fight
  document.addEventListener('cine-audio', e => {
    if (!(window.Account && Account.owner && Account.owner())) return;
    const d = e.detail || {};
    toast('t-ach', `${UI.icon('lock', 'gold')}<span>${UI.esc ? UI.esc(d.name) : d.name} sound: ${UI.esc ? UI.esc(d.why) : d.why}${d.scored ? '' : '. It played silent'}</span>`, 12000);
  });
  WPM.on('save-failed', () => toast('t-ach', `${UI.icon('lock', 'gold')}<span>This browser isn't saving your progress. Private browsing or full storage stops it.</span>`, 8000));
  WPM.on('level', ({ level }) => toast('t-level', `${UI.icon('bolt', 'green')}<span>Level <b>${level}</b></span>`, 4000));
  WPM.on('achievement', a => toast('t-ach', `${UI.icon('crown', 'gold')}<span>Achievement: <b>${UI.esc(a.name)}</b></span>`, 4500));
  window.Toast = toast;

  // ---------- falling code ----------
  // It stops on the world boss page so the margins stay calm around the fight, and while a
  // fight or a timed run is on (UI.playing), since a full-screen redraw costs every frame.
  const cv = document.getElementById('rain');
  const c = cv.getContext('2d');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const CH = '0123456789abcdef<>/{}[]=+*wpm';
  const COL = 18;
  let drops = [], raf = 0, last = 0;
  function size() {
    const dpr = Math.min(1.5, devicePixelRatio || 1);
    cv.width = Math.round(innerWidth * dpr); cv.height = Math.round(innerHeight * dpr);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = Math.ceil(innerWidth / COL);
    drops = Array.from({ length: n }, () => ({ y: Math.random() * innerHeight, v: 0.4 + Math.random() * 0.9 }));
    c.fillStyle = Theme.hex('bg'); c.fillRect(0, 0, innerWidth, innerHeight);
    if (reduce.matches) still();
  }
  function still() {
    c.fillStyle = Theme.hex('bg'); c.fillRect(0, 0, innerWidth, innerHeight);
    c.font = '15px "JetBrains Mono", monospace';
    for (let i = 0; i < drops.length; i++) {
      for (let y = 0; y < innerHeight; y += COL * 1.2) {
        if (Math.random() < .12) { c.fillStyle = Math.random() < .2 ? Theme.hex('accent') : Theme.hex('accent-dim'); c.fillText(CH[Math.floor(Math.random() * CH.length)], i * COL, y); }
      }
    }
  }
  function frame(t) {
    raf = requestAnimationFrame(frame);
    if (t - last < 66) return;   // about 15 frames a second
    last = t;
    c.fillStyle = 'rgba(4,8,6,.14)'; c.fillRect(0, 0, innerWidth, innerHeight);
    c.font = '15px "JetBrains Mono", monospace';
    for (let i = 0; i < drops.length; i++) {
      const d = drops[i];
      c.fillStyle = Math.random() < .06 ? Theme.hex('ink') : Theme.hex('accent');
      c.fillText(CH[Math.floor(Math.random() * CH.length)], i * COL, d.y);
      d.y += COL * d.v;
      if (d.y > innerHeight && Math.random() > .96) d.y = -COL * Math.random() * 20;
    }
  }
  const calm = () => (window.Router && ['boss', 'superboss', 'outbreak'].includes(Router.current())) || (window.UI && UI.playing && UI.playing());
  let wasCalm = false;
  function run() {
    cancelAnimationFrame(raf); raf = 0;
    const now = calm();
    if (now && window.Router && ['boss', 'superboss', 'outbreak'].includes(Router.current())) { c.fillStyle = Theme.hex('bg'); c.fillRect(0, 0, innerWidth, innerHeight); }
    else if (wasCalm && reduce.matches) still();
    wasCalm = now;
    if (!document.hidden && !reduce.matches && !now) raf = requestAnimationFrame(frame);
  }
  addEventListener('resize', () => { size(); run(); });
  addEventListener('wpm-route', run);
  addEventListener('wpm-playing', run);
  document.addEventListener('visibilitychange', run);
  reduce.addEventListener('change', () => { size(); run(); });
  size(); run();
})();
