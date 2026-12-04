// #/shop: operator gear (REWARDS.shop.gear) and room items from window.RoomItems, bought with
// coins through WPM.buy, plus the
// CTRL Pass and coin packs from REWARDS.shop (js/app/rewards-config.js). The loot box (js/app/lootbox.js) sits at
// the top: its odds, the opening, and each item's rarity on its card.
Router.register('shop', (() => {
  const thumbs = new Map();       // id -> dataURL, kept between visits
  let el, off = [], io = null, cancel = null, queue = [], busy = false;
  let cat = 'all', filter = 'all', sort = 'asc', search = '';

  function mount(root) {
    el = root;
    el.innerHTML = `
      <div class="panel shop-hero">
        <div class="title-block"><h1><span class="pre">&gt;</span>Shop_</h1><p>// ITEMS FOR YOUR ROOM, OPERATOR AND BOTS</p></div>
        <div class="shop-wallet">
          <div class="panel coin-box hot">${UI.coin()}<b data-coins>${UI.fmt(WPM.coins())}</b></div>
          ${window.Dev && Dev.on() && !WPM.remote() ? `<button type="button" class="btn out sm test-coins" data-test aria-pressed="${WPM.testing()}">${WPM.testing() ? 'Test coins: on' : 'Test coins: off'}</button>` : ''}
        </div>
      </div>
      <div data-body></div>`;
    // testing only, removed before launch (js/state.js, test coins)
    const testBtn = el.querySelector('[data-test]');
    if (testBtn) testBtn.addEventListener('click', e => {
      WPM.testCoins(!WPM.testing());
      e.currentTarget.textContent = WPM.testing() ? 'Test coins: on' : 'Test coins: off';
      e.currentTarget.setAttribute('aria-pressed', String(WPM.testing()));
    });
    off.push(WPM.on('coins', () => { if (el) el.querySelector('[data-coins]').textContent = UI.fmt(WPM.coins()); paintItems(false); }));
    off.push(WPM.on('inventory', () => paintItems(false)));
    const body = el.querySelector('[data-body]');
    cancel = UI.waitFor('RoomItems', body, () => build(body));
  }

  function catalog() {
    const c = window.RoomItems.catalog;
    const list = Array.isArray(c) ? c : Array.isArray(c && c.items) ? c.items
      : Object.entries(c || {}).flatMap(([k, v]) => Array.isArray(v) ? v.map(i => ({ category: k, ...i })) : [{ id: k, ...v }]);
    // operator gear (REWARDS.shop.gear) replaced the old avatar creator's items
    // the operator's keyboards (its weapon) sit with the room keyboards in Keyboards (Gid, 25 Nov)
    // a seasonal item (from/until in REWARDS.shop.gear) shows only in its window, unless you own it
    const day = WPM.day(), inSeason = g => (!g.from || day >= g.from) && (!g.until || day <= g.until);
    const gear = ((window.REWARDS && REWARDS.shop && REWARDS.shop.gear) || []).filter(g => inSeason(g) || WPM.owns(g.id))
      .map(g => ({ ...g, category: g.kb ? 'Keyboards' : 'Operator' }));
    // bot parts for the hangar (REWARDS.shop.bot), each with a picture of a bot wearing it
    const bot = ((window.REWARDS && REWARDS.shop && REWARDS.shop.bot) || []).filter(g => inSeason(g) || WPM.owns(g.id))
      .map(g => ({ ...g, category: 'Bots', icon: 'bot:' + g.id }));
    // battery cells for the World Boss (REWARDS.shop.battery, js/app/battery.js), with the bot parts
    const bat = ((window.REWARDS && REWARDS.shop && REWARDS.shop.battery) || []).map(g => ({ ...g, category: 'Bots' }));
    return [...gear, ...bot, ...bat, ...list].filter(i => i && i.id && !i.gift).map(i => ({ item: i, cat: String(i.category || i.cat || i.type || 'other') }));
  }
  function categories(list) {
    const named = window.RoomItems.categories;
    const name = id => {
      if (Array.isArray(named)) {
        const f = named.find(x => (x.id || x) === id);
        if (f && f.name) return f.name;
      } else if (named && named[id]) return named[id].name || named[id];
      return id.charAt(0).toUpperCase() + id.slice(1).replace(/[-_]/g, ' ');
    };
    let ids = [...new Set(list.map(x => x.cat))];
    if (Array.isArray(named)) {
      const order = named.map(x => x.id || x);
      ids = [...order.filter(id => ids.includes(id)), ...ids.filter(id => !order.includes(id))];
      if (ids.includes('Operator')) ids = ['Operator', ...ids.filter(id => id !== 'Operator')];
      if (ids.includes('Bots')) ids = ['Bots', ...ids.filter(id => id !== 'Bots')];
    }
    return ids.map(id => ({ id, name: name(id), n: list.filter(x => x.cat === id).length }));
  }

  function build(body) {
    const list = catalog();
    body.innerHTML = `
      ${storeHtml()}
      ${boxHtml()}
      <div class="shop">
        <aside class="panel">
          <div class="ph">// CATEGORIES</div>
          <div class="cats" data-cats>
            <button type="button" data-c="all">All items<span>${list.length}</span></button>
            ${categories(list).map(c => `<button type="button" data-c="${UI.esc(c.id)}">${UI.esc(c.name)}<span>${c.n}</span></button>`).join('')}
          </div>
          <a class="btn out" href="#/room" style="margin-top:16px;width:100%">Open My Room</a>
        </aside>
        <section>
          <div class="panel shop-bar">
            <div class="seg" data-f role="group" aria-label="Show">
              <button type="button" data-v="all">All</button><button type="button" data-v="owned">Owned</button><button type="button" data-v="not">Not owned</button>
            </div>
            <span class="grow"></span>
            <label class="sr-only" for="shop-sort">Sort</label>
            <select class="field" id="shop-sort" data-sort>
              <option value="asc">Price, low to high</option>
              <option value="desc">Price, high to low</option>
              <option value="name">Name</option>
            </select>
            <label class="sr-only" for="shop-search">Search items</label>
            <input class="field" id="shop-search" type="search" placeholder="Search items" autocomplete="off" data-search>
          </div>
          <div class="items" data-items></div>
        </section>
      </div>`;
    body.querySelector('[data-cats]').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { cat = b.dataset.c; paintItems(true); } });
    body.querySelector('[data-f]').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { filter = b.dataset.v; paintItems(true); } });
    const s = body.querySelector('[data-sort]'); s.value = sort;
    s.addEventListener('change', () => { sort = s.value; paintItems(true); });
    const q = body.querySelector('[data-search]'); q.value = search;
    q.addEventListener('input', () => { search = q.value.trim().toLowerCase(); paintItems(true); });
    io = new IntersectionObserver(es => es.forEach(en => { if (en.isIntersecting) { io.unobserve(en.target); want(en.target); } }), { rootMargin: '200px' });
    wireBox(body);
    paintItems(true);
  }

  // ---------- the loot box (js/app/lootbox.js) ----------
  const LB = () => window.LootBox && window.REWARDS && REWARDS.shop.box ? LootBox : null;
  const items = () => catalog().map(x => x.item);
  const crate = `<svg class="lb-crate" viewBox="0 0 120 120" aria-hidden="true">
      <path class="lb-c-top" d="M60 14 104 36 60 58 16 36z"/>
      <path class="lb-c-l" d="M16 36 60 58v48L16 84z"/><path class="lb-c-r" d="M104 36 60 58v48l44-22z"/>
      <path class="lb-c-seam" d="M16 50 60 72 104 50M60 58v48"/>
      <path class="lb-c-mark" d="M60 26 76 34 60 42 44 34z"/></svg>`;
  function pityText() {
    const L = LB(); if (!L) return '';
    const n = L.pityLeft();
    return n <= 1 ? 'Your next box is Epic or better.' : `Epic or better within ${n} boxes.`;
  }
  function boxHtml() {
    const L = LB(); if (!L) return '';
    const c = L.cfg();
    return `<section class="panel lb" aria-labelledby="lb-h">
      <div class="lb-art">${crate}</div>
      <div class="lb-text">
        <h2 id="lb-h">${UI.esc(c.name)}</h2>
        <p>Anything in the shop can drop from a box. You get something you don't own yet as long as the rarity you pull has one left.</p>
        <p class="lb-pity" data-pity>${pityText()}</p>
      </div>
      <div class="lb-act">
        <button type="button" class="btn" data-box-open>Open for <span class="price">${UI.coin()}${UI.fmt(c.price)}</span></button>
        <button type="button" class="btn out sm" data-box-odds>See the odds</button>
        <p class="msg" data-box-msg aria-live="polite"></p>
      </div>
    </section>`;
  }
  function wireBox(body) {
    if (!LB()) return;
    body.querySelector('[data-box-open]').addEventListener('click', () => openBox());
    body.querySelector('[data-box-odds]').addEventListener('click', () => showOdds());
  }
  function paintBox() {
    if (!el) return;
    const p = el.querySelector('[data-pity]'); if (p) p.textContent = pityText();
  }
  // the opening: the crate shakes and its seams take the rarity's colour, then it bursts and the item comes out
  let dlg = null, rolling = false;
  // a signed-in player's box is rolled on the server, so LootBox.open answers with a Promise; a guest's answers at once
  function openBox() {
    const L = LB(); if (!L || !el || rolling) return;
    const r = L.open(items());
    if (r && typeof r.then === 'function') {
      rolling = true;
      const btns = [el.querySelector('[data-box-open]'), dlg && dlg.querySelector('[data-again]')].filter(Boolean);
      btns.forEach(b => { b.disabled = true; });
      r.then(res => { rolling = false; btns.forEach(b => { b.disabled = false; }); showBox(L, res); });
      return;
    }
    showBox(L, r);
  }
  function showBox(L, r) {
    if (!el) return;
    if (!r.ok) {
      const m = el.querySelector('[data-box-msg]');
      if (m) m.textContent = r.reason === 'coins' ? `You need ${UI.fmt(L.cfg().price - WPM.coins())} more coins.`
        : r.reason === 'server' ? "The box couldn't be opened. Check your connection and try again." : 'The box is empty.';
      if (dlg) close();
      return;
    }
    paintBox();
    const pic = render(r.item);
    if (dlg) dlg.remove();
    dlg = document.createElement('dialog');
    dlg.className = `lb-open r-${r.rarity.id}`;
    dlg.setAttribute('aria-label', `${L.cfg().name}: ${r.rarity.name}, ${r.item.name}`);
    const where = r.item.category === 'Bots' ? ['#/hangar', 'Hangar'] : r.item.kb || r.item.acc || r.item.category === 'Operator' ? ['#/lab', 'Operator'] : ['#/room', 'My Room'];
    dlg.innerHTML = `
      <div class="lb-stage">
        <div class="lb-burst" aria-hidden="true"></div>
        <div class="lb-box">${crate}</div>
        <div class="lb-card">
          <span class="lb-rar">${UI.esc(r.rarity.name)}</span>
          <div class="lb-pic"></div>
          <h3>${UI.esc(r.item.name || r.item.id)}</h3>
          <p class="lb-got">${r.fresh ? (r.pity ? 'New. The pity counter guaranteed this one.' : 'New.') : `You own this already and got ${UI.fmt(r.refund)} coins back.`}</p>
          <div class="lb-btns">
            <button type="button" class="btn" data-again>Open another for <span class="price">${UI.coin()}${UI.fmt(L.cfg().price)}</span></button>
            ${r.fresh ? `<a class="btn out" href="${where[0]}" data-go>${where[1]}</a>` : ''}
            <button type="button" class="btn out" data-done>Done</button>
          </div>
          <p class="lb-pity">${UI.esc(pityText())}</p>
        </div>
      </div>`;
    document.body.append(dlg);
    dlg.showModal();
    pic.then(url => { const b = dlg && dlg.querySelector('.lb-pic'); if (b && url) b.innerHTML = `<img src="${url}" alt="">`; });
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const show = () => { if (!dlg || dlg.classList.contains('out')) return; dlg.classList.add('out'); TT.click(true); };
    const t = setTimeout(show, still ? 200 : 1500);
    requestAnimationFrame(() => dlg && dlg.classList.add('go'));
    dlg.addEventListener('click', e => {
      if (!dlg.classList.contains('out')) { clearTimeout(t); show(); return; }
      if (e.target.closest('[data-again]')) { openBox(); return; }
      if (e.target.closest('[data-done]') || e.target.closest('[data-go]')) close();
    });
    dlg.addEventListener('close', () => { if (dlg) { dlg.remove(); dlg = null; } });
  }
  function close() { if (dlg) { dlg.close(); } }
  function showOdds() {
    const L = LB(); if (!L) return;
    const c = L.cfg(), table = L.odds(items());
    const pct = v => (v >= 1 ? v.toFixed(1) : v >= 0.1 ? v.toFixed(2) : v.toFixed(3)).replace(/\.?0+$/, '') + '%';
    const d = document.createElement('dialog');
    d.className = 'lb-odds';
    d.setAttribute('aria-labelledby', 'lb-oh');
    d.innerHTML = `<div class="lb-odds-in">
      <div class="lb-odds-head"><h2 id="lb-oh">${UI.esc(c.name)} odds</h2><button type="button" class="btn out sm" data-x>Close</button></div>
      <p>A box rolls the rarity first, then gives one item of that rarity you don't own yet, each with the same chance. If you own every item of the rarity you roll, you get ${Math.round(c.refund * 100)}% of one item's price back in coins. The ${c.pity}th box since your last Epic or better is always Epic or better. ${UI.esc(pityText())}</p>
      ${table.map(t => `<details class="lb-row r-${t.r.id}">
        <summary><b>${UI.esc(t.r.name)}</b><span>${pct(t.r.chance)}</span><small>${t.open.length} of ${t.items.length} not owned</small></summary>
        <ul>${t.items.slice().sort((a, b) => (a.price || 0) - (b.price || 0)).map(it => `<li><span>${UI.esc(it.name || it.id)}</span><em>${WPM.owns(it.id) ? 'Owned' : pct(t.each)}</em></li>`).join('')}</ul>
      </details>`).join('')}
    </div>`;
    document.body.append(d);
    d.showModal();
    d.addEventListener('click', e => { if (e.target === d || e.target.closest('[data-x]')) d.close(); });
    d.addEventListener('close', () => d.remove());
  }

  // The CTRL Pass and coin packs (REWARDS.shop). Payments go through the server, so the
  // buttons stay off until it is live.
  function storeHtml() {
    const S = window.REWARDS && REWARDS.shop; if (!S || !S.payments) return '';
    const p = WPM.pass(), until = p.active ? new Date(p.until).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '';
    return `<section class="store" aria-label="CTRL Pass and coin packs">
      <article class="panel store-pass${p.active ? ' on' : ''}">
        <h2>${UI.esc(S.pass.name)}</h2>
        <p>Double coins from everything you play for ${S.pass.days} days. Every item in the shop can still be bought with coins you earn.</p>
        <div class="row">${p.active ? `<span class="owned">Active until ${UI.esc(until)}</span>` : `<b class="store-price">${UI.esc(S.pass.price)}</b><button class="btn out sm" type="button" disabled>Opens at launch</button>`}</div>
      </article>
      <div class="store-packs">
        ${S.packs.map(k => `<article class="panel store-pack"><b>${UI.coin()}${UI.fmt(k.coins)}</b><span>${UI.esc(k.price)}</span><button class="btn out sm" type="button" disabled>Opens at launch</button></article>`).join('')}
      </div>
      <p class="store-note">Payments open when the game server goes live.</p>
    </section>`;
  }

  // Thumbnails render one at a time since each one is a WebGL draw.
  function want(card) {
    const id = card.dataset.id;
    if (thumbs.has(id)) return setThumb(card, thumbs.get(id));
    queue.push(card); pump();
  }
  function pump() {
    if (busy || !queue.length || !el) return;
    const card = queue.shift(), id = card.dataset.id;
    if (thumbs.has(id)) { setThumb(card, thumbs.get(id)); return pump(); }
    busy = true;
    render(card._item).then(url => { if (url) setThumb(card, url); }).catch(e => console.warn('thumbnail', id, e)).finally(() => { busy = false; pump(); });
  }
  // one picture at a time, for the cards and the box alike
  let chain = Promise.resolve();
  function render(item) {
    if (thumbs.has(item.id)) return Promise.resolve(thumbs.get(item.id));
    const p = chain.then(() => (item.icon ? gearIcon(item.icon) : window.RoomItems.thumbnail(item.id))).then(url => { if (url) thumbs.set(item.id, url); return url; });
    chain = p.catch(() => null);
    return p;
  }
  // Stand-in pictures for operator gear until the generated models have their own renders
  function gearIcon(kind) {
    if (String(kind).startsWith('kb:') && window.KbShots) return KbShots.icon(kind.slice(3));   // keyboards from js/app/kb-shots.js
    if (String(kind).startsWith('img:')) return kind.slice(4);   // a rendered picture (an operator body)
    if (String(kind).startsWith('bot:') && window.BotKit && BotKit.icon) { const it = (REWARDS.shop.bot || []).find(x => 'bot:' + x.id === kind); if (it) return BotKit.icon(it); }
    const c = (window.Theme && Theme.hex('accent')) || '#39ff88';
    // a battery cell: segments that fill to its size, and a bolt
    if (String(kind).startsWith('battery:')) {
      const k = +kind.slice(8) || 1, seg = (i, on) => `<rect x="${50 + i * 17}" y="78" width="13" height="44" rx="2" fill="${on ? c : 'none'}" stroke="${c}" stroke-width="2" opacity="${on ? 1 : 0.35}"/>`;
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect width="200" height="200" fill="#050a07"/>
        <rect x="40" y="68" width="${k > 1 ? 122 : 104}" height="64" rx="6" fill="none" stroke="${c}" stroke-width="4"/><rect x="${k > 1 ? 162 : 144}" y="88" width="8" height="24" rx="2" fill="${c}"/>
        <g>${[0, 1, 2, 3, 4, 5].slice(0, k > 1 ? 6 : 5).map(i => seg(i, true)).join('')}</g>
        <path d="M104 52 86 100h18l-10 48 30-58h-19l11-38z" fill="#050a07" stroke="${c}" stroke-width="4" stroke-linejoin="round"/>
        <text x="100" y="172" text-anchor="middle" font-family="monospace" font-size="20" fill="${c}">+${k * 25}%</text></svg>`;
      return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    }
    const keys = (x, y, w, n, rows, gap = 4) => { let k = ''; for (let r = 0; r < rows; r++) for (let i = 0; i < n; i++) k += `<rect x="${x + i * (w + gap)}" y="${y + r * (w + gap)}" width="${w}" height="${w}" rx="2"/>`; return k; };
    const art = {
      mask: `<path d="M44 92c8-20 104-20 112 0v22c-10 22-102 22-112 0z" fill="none" stroke="${c}" stroke-width="5"/><path d="M60 104h80M60 116h80" stroke="${c}" stroke-width="3" opacity=".6"/>`,
      'kb-compact': `<rect x="40" y="70" width="120" height="60" rx="6" fill="none" stroke="${c}" stroke-width="4"/><g fill="${c}" opacity=".8">${keys(50, 80, 10, 8, 3)}</g>`,
      'kb-split': `<g transform="rotate(-10 60 100)"><rect x="18" y="70" width="80" height="60" rx="6" fill="none" stroke="${c}" stroke-width="4"/><g fill="${c}" opacity=".8">${keys(27, 80, 10, 5, 3)}</g></g><g transform="rotate(10 140 100)"><rect x="102" y="70" width="80" height="60" rx="6" fill="none" stroke="${c}" stroke-width="4"/><g fill="${c}" opacity=".8">${keys(111, 80, 10, 5, 3)}</g></g>`,
      'kb-arc': `<path d="M24 120c40-50 112-50 152 0l-14 14c-34-38-90-38-124 0z" fill="none" stroke="${c}" stroke-width="4"/><g fill="${c}" opacity=".8">${[0, 1, 2, 3, 4, 5, 6, 7].map(i => { const a = Math.PI * (0.84 - i * 0.097), x = 100 + Math.cos(a) * 62, y = 140 - Math.sin(a) * 50; return `<rect x="${(x - 6).toFixed(1)}" y="${(y - 6).toFixed(1)}" width="12" height="12" rx="2" transform="rotate(${(90 - a * 180 / Math.PI).toFixed(0)} ${x.toFixed(1)} ${y.toFixed(1)})"/>`; }).join('')}</g>`,
    }[kind] || '';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect width="200" height="200" fill="#050a07"/>${art}</svg>`;
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }
  function setThumb(card, url) {
    const t = card.querySelector('.thumb');
    if (t && !t.querySelector('img')) t.innerHTML = `<img src="${url}" alt="" loading="lazy">`;
  }

  function paintItems(full) {
    if (!el || !window.RoomItems) return;
    const box = el.querySelector('[data-items]');
    if (!box) return;
    el.querySelectorAll('[data-cats] button').forEach(b => b.setAttribute('aria-pressed', b.dataset.c === cat));
    el.querySelectorAll('[data-f] button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === filter));
    if (!full) {
      box.querySelectorAll('.item').forEach(card => paintCard(card));
      return;
    }
    let list = catalog().filter(x => cat === 'all' || x.cat === cat);
    if (filter === 'owned') list = list.filter(x => WPM.owns(x.item.id));
    if (filter === 'not') list = list.filter(x => !WPM.owns(x.item.id));
    if (search) list = list.filter(x => String(x.item.name || x.item.id).toLowerCase().includes(search));
    list.sort((a, b) => sort === 'name' ? String(a.item.name).localeCompare(String(b.item.name)) : sort === 'desc' ? (b.item.price || 0) - (a.item.price || 0) : (a.item.price || 0) - (b.item.price || 0));
    queue = [];
    if (io) io.disconnect();
    box.innerHTML = list.length ? '' : `<p class="empty">No items match.</p>`;
    for (const { item } of list) {
      const card = UI.el(`<article class="panel item${item.slot ? ' av-item' : ''}" data-id="${UI.esc(item.id)}"${item.desc ? ` title="${UI.esc(item.desc)}"` : ''}>
        <div class="thumb"><span class="ph-text">LOADING</span></div>
        <div class="body"><h3>${UI.esc(item.name || item.id)}</h3>${(item.kb || item.base || item.pose) && item.desc ? `<p class="item-desc">${UI.esc(item.desc)}</p>` : ''}<div class="row" data-row></div><p class="msg" data-msg></p></div>
      </article>`);
      card._item = item;
      paintCard(card);
      box.append(card);
      io.observe(card);
    }
  }

  function paintCard(card) {
    const item = card._item;
    const row = card.querySelector('[data-row]');
    const owned = WPM.owns(item.id);
    card.classList.toggle('is-owned', owned);
    const S = window.REWARDS && REWARDS.shop;
    const premium = !!(item.premium || (S && (item.price || 0) >= S.premiumFrom));
    card.classList.toggle('premium', premium);
    if (premium && !card.querySelector('.prem')) card.querySelector('.body').insertAdjacentHTML('afterbegin', '<span class="prem">Premium</span>');
    const rar = LB() && LB().pool([item]).length ? LB().rarity(item) : null;
    if (rar && !card.querySelector('.rar')) card.querySelector('.body').insertAdjacentHTML('afterbegin', `<span class="rar r-${rar.id}">${UI.esc(rar.name)}</span>`);
    if (item.until && !WPM.owns(item.id) && !card.querySelector('.ltd')) {
      const left = Math.max(0, Math.round((new Date(item.until + 'T23:59:59') - Date.now()) / 86400000));
      card.querySelector('.body').insertAdjacentHTML('afterbegin', `<span class="ltd">Limited: ${left ? `${left} ${left === 1 ? 'day' : 'days'} left` : 'last day'}</span>`);
    }
    const price = `<span class="price">${UI.coin()}${UI.fmt(item.price || 0)}</span>`;
    // a keyboard can be tried first (js/app/kb-try.js), and one you own is put to use here
    const tryBtn = item.kb && window.KbTry ? `<button class="btn out sm" type="button" data-try aria-label="Try the ${UI.esc(item.name || item.id)}">Try</button>` : '';
    const wireTry = () => { const b = row.querySelector('[data-try]'); if (b) b.addEventListener('click', () => KbTry.open(item.kb, item.name)); };
    if (owned) {
      if (item.kb && window.KbShots) {
        const inUse = KbShots.mine() === item.kb;
        row.innerHTML = inUse ? `<span class="owned">In use</span>${tryBtn}<button class="btn out sm" type="button" data-use="slab">Use Slab</button>`
          : `<span class="owned">Owned</span>${tryBtn}<button class="btn sm" type="button" data-use="${UI.esc(item.kb)}">Use</button>`;
        row.querySelector('[data-use]').addEventListener('click', e => { KbShots.use(e.currentTarget.dataset.use); TT.click(true); paintItems(false); });
        wireTry();
      } else {
        // bot parts are worn in the hangar, gear on the operator, the rest goes in the room
        const [href, where] = item.category === 'Bots' ? ['#/hangar', 'Hangar'] : item.kb || item.acc || item.category === 'Operator' ? ['#/lab', 'Operator'] : ['#/room', 'My Room'];
        row.innerHTML = `<span class="owned">Owned</span><a class="btn out sm" href="${href}">${where}</a>`;
      }
      card.querySelector('[data-msg]').textContent = '';
      return;
    }
    // a price you can't pay yet gets the quiet button, so the ones you can buy stand out
    const short = (item.price || 0) > WPM.coins();
    row.innerHTML = `${price}${tryBtn}<button class="btn sm${short ? ' out' : ''}" type="button" data-buy aria-label="Buy ${UI.esc(item.name || item.id)}">${UI.icon('cart')}Buy</button>`;
    wireTry();
    const btn = row.querySelector('[data-buy]');
    btn.querySelector('svg').style.cssText = 'width:16px;height:16px';
    btn.addEventListener('click', () => {
      const r = WPM.buy(item);
      const msg = card.querySelector('[data-msg]');
      // a keyboard you buy goes into use at once
      if (r.ok) { msg.textContent = ''; TT.click(true); if (item.kb && window.KbShots) { KbShots.use(item.kb); paintItems(false); } else paintCard(card); }
      else if (r.reason === 'coins') msg.textContent = `You need ${UI.fmt((item.price || 0) - WPM.coins())} more coins.`;
    });
  }

  function unmount() {
    if (cancel) cancel();
    off.forEach(f => f()); off = [];
    if (io) io.disconnect();
    if (dlg) { dlg.remove(); dlg = null; }
    io = null; queue = []; el = null;
  }

  return { title: 'Shop', mount, unmount };
})());
