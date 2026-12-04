// Loot boxes (Gid, 4 Dec 2026). The rules and numbers are in REWARDS.shop.box (js/app/rewards-config.js); the
// shop page (js/app/shop.js) draws the box, the odds and the opening.
//
// A pull rolls the rarity first, by each rarity's chance, then picks one item of that rarity the player doesn't own
// yet, all with the same chance. An item's shop price decides its rarity, so every new item in the shop joins a box
// by itself and the rarity chances never move. When the player owns every item of the rolled rarity, a random one
// of them is refunded at REWARDS.shop.box.refund of its price. The pity counter ('wpm-box', this device) counts
// boxes since the last Epic or better; the box at REWARDS.shop.box.pity rolls only Epic, Legendary or Mythical.
//
//   LootBox.cfg()                 REWARDS.shop.box
//   LootBox.rarity(item)          the rarity { id, name, from, chance, i } its price puts it in
//   LootBox.pool(items)           the items a box can drop, from the shop's list
//   LootBox.odds(items)           per rarity: { r, items, open, each } (open: not owned yet; each: % per item)
//   LootBox.pityLeft()            boxes until the guaranteed Epic or better (1 means the next one)
//   LootBox.open(items)           pays and pulls: { ok, item, rarity, fresh, refund, pity } or { ok: false, reason };
//                                 a Promise of that for a signed-in player, whose box is rolled on the server
//   LootBox.test.roll(n, items)   tests: n pulls without paying or granting, counted by rarity
window.LootBox = (() => {
  const KEY = 'wpm-box';
  const cfg = () => REWARDS.shop.box;
  const R = () => cfg().rarities.map((r, i) => ({ ...r, i }));
  const load = () => { try { return TT.store.get(KEY, null) || { pity: 0, opened: 0 }; } catch (e) { return { pity: 0, opened: 0 }; } };
  const save = s => { try { TT.store.set(KEY, s); } catch (e) {} };

  function rarity(item) {
    const p = item.price || 0;
    let out = null;
    for (const r of R()) if (p >= r.from) out = r;
    return out;
  }
  // bots and battery cells are bought, never pulled, since boxes shouldn't take the place of an ad or a bot
  // (Gid, 4 Dec 2026); free items, gifts and limited ones stay out too
  function pool(items) {
    return items.filter(it => it && it.id && (it.price || 0) > 0 && !it.gift && !it.battery && !it.bot
      && !it.until && !it.from && !it.board && !it.brand);
  }
  function odds(items) {
    const P = pool(items), own = id => !!(window.WPM && WPM.owns(id));
    return R().map(r => {
      const its = P.filter(it => rarity(it).id === r.id), open = its.filter(it => !own(it.id));
      return { r, items: its, open, each: open.length ? r.chance / open.length : 0 };
    });
  }
  const pityLeft = () => Math.max(1, cfg().pity - load().pity);

  // one rarity, by chance, from the ones that have items; on the pity box only Epic and up
  function roll(table, pityBox) {
    const from = R().findIndex(r => r.id === cfg().pityFrom);
    const live = table.filter(t => t.items.length && (!pityBox || t.r.i >= from));
    const sum = live.reduce((a, t) => a + t.r.chance, 0);
    let x = Math.random() * sum;
    for (const t of live) { x -= t.r.chance; if (x < 0) return t; }
    return live[live.length - 1];
  }
  const any = a => a[Math.floor(Math.random() * a.length)];

  // signed in, the box is rolled on the server with these same rules (open_box in server/supabase/005_economy.sql)
  // and open() hands back a Promise of the same result
  function openRemote(items) {
    const c = cfg();
    if (WPM.coins() < c.price) return Promise.resolve({ ok: false, reason: 'coins' });
    return WPM.openBox().then(r => {
      if (!r.ok) return { ok: false, reason: r.why === 'coins' ? 'coins' : r.why === 'empty' ? 'empty' : 'server' };
      const rar = R().find(x => x.id === r.rarity) || R()[0];
      const item = items.find(it => it && it.id === r.item) || { id: r.item, name: r.item };
      if (WPM.track) WPM.track('box_open', { item: item.id, rarity: rar.id, fresh: !!r.fresh, refund: r.refund || 0, pityBox: !!r.pity });
      return { ok: true, item, rarity: rar, fresh: !!r.fresh, refund: r.refund || 0, pity: !!r.pity };
    }, () => ({ ok: false, reason: 'server' }));
  }

  function open(items) {
    if (window.WPM && WPM.remote && WPM.remote()) return openRemote(items);
    const c = cfg(), st = load();
    const table = odds(items);
    if (!table.some(t => t.items.length)) return { ok: false, reason: 'empty' };
    if (!WPM.spend(c.price)) return { ok: false, reason: 'coins' };
    const pityBox = st.pity + 1 >= c.pity;
    const t = roll(table, pityBox);
    const from = R().findIndex(r => r.id === c.pityFrom);
    let item, fresh = false, refund = 0;
    if (t.open.length) { item = any(t.open); fresh = true; WPM.grant(item.id, 'box'); }
    else { item = any(t.items); refund = Math.max(1, Math.round((item.price || 0) * c.refund)); WPM.addCoins(refund, 'box'); }
    st.pity = t.r.i >= from ? 0 : st.pity + 1;
    st.opened = (st.opened || 0) + 1;
    save(st);
    if (WPM.track) WPM.track('box_open', { item: item.id, rarity: t.r.id, fresh, refund, pityBox });
    return { ok: true, item, rarity: t.r, fresh, refund, pity: pityBox };
  }

  // tests: how often each rarity comes up over n rolls, with the pity counter running as it would
  function testRoll(n, items) {
    const table = odds(items), c = cfg(), from = R().findIndex(r => r.id === c.pityFrom), out = {};
    let pity = 0;
    for (let k = 0; k < n; k++) {
      const t = roll(table, pity + 1 >= c.pity);
      out[t.r.id] = (out[t.r.id] || 0) + 1;
      pity = t.r.i >= from ? 0 : pity + 1;
    }
    return out;
  }

  return { cfg, rarity, pool, odds, pityLeft, open, test: { roll: testRoll } };
})();
