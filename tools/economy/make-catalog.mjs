// Writes server/supabase/006_catalog.sql from the game's own item lists, so the server knows every price
// (Gid, 5 Dec 2026, SECURITY.md phase 2). Run it again whenever a price or an item changes, then run the new
// 006 in the Supabase SQL editor:
//
//   node tools/economy/make-catalog.mjs
//
// It reads js/app/rewards-config.js (operator gear, bot parts, bots, battery cells, the loot box) and
// js/room/tier-items.js (room items) in a stand-in window, the same way the page loads them.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');

const store = {};
const win = {
  Dev: { on: () => false },
  localStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } },
  location: { href: 'https://stormtyper.com/', search: '', hash: '' },
  console,
};
win.window = win;
vm.createContext(win);
vm.runInContext(read('js/app/rewards-config.js'), win, { filename: 'rewards-config.js' });
// the makers' boards are filtered out of REWARDS.shop.gear while brands is false; the catalogue still lists them, not for sale
const boards = [...read('js/app/rewards-config.js').matchAll(/\{ id: '(kb-[a-z0-9-]+)', name: '([^']+)', price: (\d+),[^\n]*board: true/g)]
  .map(m => ({ id: m[1], name: m[2], price: +m[3], board: true }));
vm.runInContext(read('js/room/tier-items.js'), win, { filename: 'tier-items.js' });

const S = win.REWARDS.shop;
const rows = new Map();
const add = (it, kind, extra = {}) => {
  if (!it || !it.id || rows.has(it.id)) return;
  rows.set(it.id, { id: it.id, kind, name: it.name || it.id, price: Math.round(it.price || 0), ...extra, it });
};
for (const g of S.gear) add(g, 'gear');
for (const g of boards) add(g, 'gear');
for (const g of S.bot) add(g, 'bot-part');
for (const g of S.bots) add({ ...g, name: g.bot[0].toUpperCase() + g.bot.slice(1) + ' (bot)' }, 'bot');
for (const g of S.battery) add(g, 'battery');
for (const g of win.RoomTiers.ITEMS) add(g, 'room');

// the same rules as LootBox.pool (js/app/lootbox.js): bots, battery cells, free items, gifts, limited items and
// makers' boards never drop
const inBox = it => (it.price || 0) > 0 && !it.gift && !it.battery && !it.bot && !it.until && !it.from && !it.board && !it.brand && !it.bonus;
// gifts (js/app/progress.js giftPool): gift-only items, or room items in the shop up to REWARDS.gifts.maxPrice
const giftOk = it => !!(!it.bonus && (!!it.gift || (it.type && !it.roomSize && (it.price || 0) > 0 && it.price <= win.REWARDS.gifts.maxPrice)));
// sold in the shop: has a price, isn't gift-only, isn't a streak bonus, isn't a maker's board while brands is off
const sold = it => (it.price || 0) > 0 && !it.gift && !it.bonus && !(it.board && !S.brands) && !(it.brand && !S.brands);

const q = s => (s == null ? 'null' : `'${String(s).replace(/'/g, "''")}'`);
const list = [...rows.values()].sort((a, b) => a.kind.localeCompare(b.kind) || a.price - b.price || a.id.localeCompare(b.id));
const legacy = Object.entries(win.RoomTiers.LEGACY || {});
const B = S.box;

const out = `-- Stormtyper item catalogue: every item the server can sell, drop or give, with its price (Gid, 5 Dec 2026).
-- MADE BY tools/economy/make-catalog.mjs FROM js/app/rewards-config.js AND js/room/tier-items.js. Don't edit by hand:
-- change the game's lists, run the script, then run this file in the SQL editor. Re-runnable; it replaces the
-- catalogue, the loot box numbers and the old room ids, and never touches what players own.
-- ${list.length} items, ${list.filter(r => r.it && inBox(r.it)).length} in the loot box.

begin;

delete from public.catalog;
insert into public.catalog (item_id, kind, name, price, for_sale, in_box, gift_ok, from_day, until_day) values
${list.map(r => `  (${q(r.id)}, ${q(r.kind)}, ${q(r.name)}, ${r.price}, ${sold(r.it)}, ${inBox(r.it)}, ${giftOk(r.it)}, ${r.it.from ? q(r.it.from) : 'null'}, ${r.it.until ? q(r.it.until) : 'null'})`).join(',\n')};

delete from public.box_rarity;
insert into public.box_rarity (id, name, ord, from_price, chance) values
${B.rarities.map((r, i) => `  (${q(r.id)}, ${q(r.name)}, ${i}, ${r.from}, ${r.chance})`).join(',\n')};

insert into public.econ_config (key, value) values
  ('box_price', ${B.price}), ('box_pity', ${B.pity}), ('box_refund', ${B.refund}),
  ('box_pity_from', (select ord from public.box_rarity where id = ${q(B.pityFrom)}))
on conflict (key) do update set value = excluded.value;

delete from public.econ_legacy;
${legacy.length ? `insert into public.econ_legacy (old_id, new_id) values\n${legacy.map(([o, n]) => `  (${q(o)}, ${q(n)})`).join(',\n')};` : '-- no old room ids'}

commit;
`;
fs.writeFileSync(path.join(root, 'server/supabase/006_catalog.sql'), out);
console.log(`006_catalog.sql: ${list.length} items (${list.filter(r => sold(r.it)).length} for sale, ${list.filter(r => inBox(r.it)).length} in the box, ${list.filter(r => giftOk(r.it)).length} can be gifts), ${legacy.length} old room ids`);
