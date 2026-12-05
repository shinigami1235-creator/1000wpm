// Tests server/supabase/001 to 007 in pglite (Postgres in Node), with a stand-in for Supabase's auth schema and roles
// (Gid, 5 Dec 2026). Nothing here touches the live database.
//
//   npm i --prefix /some/dir @electric-sql/pglite
//   PGLITE_DIR=/some/dir node tools/economy/test-sql.mjs
//
// Players call the functions as the role `authenticated` with request.jwt.claim.sub set to their id, the way
// PostgREST does; the dashboard and the SQL editor are `postgres`.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const req = createRequire(path.join(process.env.PGLITE_DIR || root, 'node_modules', 'x.js'));
const { PGlite } = await import(pathToFileURL(req.resolve('@electric-sql/pglite')).href);
const sql = f => fs.readFileSync(path.join(root, 'server/supabase', f), 'utf8');

let pass = 0, fail = 0;
const ok = (cond, name, extra) => {
  if (cond) { pass++; console.log('  ok  ', name); } else { fail++; console.log('  FAIL', name, extra !== undefined ? JSON.stringify(extra) : ''); }
};

// Supabase gives anon and authenticated everything in public by default; 001-005 revoke what they shouldn't have
const STANDIN = `
  create role anon nologin; create role authenticated nologin;
  grant usage on schema public to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant all on functions to anon, authenticated;
  alter default privileges in schema public grant all on sequences to anon, authenticated;
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
`;

const A = '00000000-0000-4000-8000-00000000000a';   // a player with a big save and test coins on
const B = '00000000-0000-4000-8000-00000000000b';   // a new player, no save
const O = '00000000-0000-4000-8000-00000000000c';   // an owner
const R = '00000000-0000-4000-8000-0000000000aa';   // a robot account for the box odds
const X = '00000000-0000-4000-8000-0000000000bb';   // a player with a broken save (a number that grows past 1 MB as text)
const N2 = '00000000-0000-4000-8000-0000000000cc';  // signs up after the first move, with a made-up rich guest save

async function fresh() {
  const db = new PGlite();
  await db.exec(STANDIN);
  for (const f of ['001_accounts.sql', '002_operator_number.sql', '003_delete_account.sql', '004_name_check.sql']) await db.exec(sql(f));
  return db;
}
async function seed(db) {
  for (const [id, mail] of [[A, 'a@x.test'], [B, 'b@x.test'], [O, 'o@x.test'], [R, 'r@x.test'], [X, 'x@x.test'], [N2, 'n@x.test']]) {
    await db.query('insert into auth.users (id, email) values ($1, $2)', [id, mail]);
    await db.query(`insert into public.profiles (id, name, birth_date, owner) values ($1, $2, '1990-01-01', $3)`, [id, 'P' + id.slice(-2), id === O]);
  }
  const save = {
    'wpm-player-v1': JSON.stringify({
      profile: { name: 'Alpha' }, coins: 9999999, xp: 2500,
      owned: ['desk-basic', 'chair-basic', 'monitor-basic', 'keyboard-basic', 'bot-blush', 'holo-earth', 'monitor-dual', 'bot-eyes-wink', 'made-up-item'],
      test: { real: 3000, bought: ['bot-eyes-wink'] },
    }),
    'wpm-box': JSON.stringify({ pity: 12, opened: 40 }),
    'wpm-settings': JSON.stringify({ sound: true }),
  };
  await db.query('insert into public.saves (user_id, data, rev) values ($1, $2, 1)', [A, JSON.stringify(save)]);
  await db.query('insert into public.saves (user_id, data, rev) values ($1, $2, 1)', [X, JSON.stringify({ 'wpm-player-v1': '{"coins":1e131071,"profile":{}}' })]);
}
// as a player: PostgREST runs every request as `authenticated` with the token's user id
async function as(db, uid, q, params = []) {
  await db.exec(`set role ${uid ? 'authenticated' : 'anon'}; select set_config('request.jwt.claim.sub', '${uid || ''}', false);`);
  try { return await db.query(q, params); } finally { await db.exec('reset role;'); }
}
const call = async (db, uid, fn, args = [], types = []) => {
  const ph = args.map((_, i) => `$${i + 1}${types[i] ? '::' + types[i] : ''}`).join(', ');
  const r = await as(db, uid, `select public.${fn}(${ph}) as r`, args);
  return r.rows[0].r;
};
const denied = async (db, uid, q, params) => {
  try { await as(db, uid, q, params); return false; } catch (e) { return /permission denied|owners only|not signed in|violates row-level/.test(e.message) ? true : e.message; }
};
const one = async (db, q, params) => (await db.query(q, params)).rows[0];

console.log('# apply 005, 006, 007 (and again, to show they re-run)');
let db = await fresh();
await seed(db);
for (let k = 0; k < 2; k++) for (const f of ['005_economy.sql', '006_catalog.sql', '007_economy_move.sql']) await db.exec(sql(f));
const items = (await one(db, 'select count(*)::int n from public.catalog')).n;
ok(items > 250, `catalogue has ${items} items`);

console.log('# the one-time move from the save');
let wa = await one(db, 'select * from public.wallet where user_id = $1', [A]);
ok(Number(wa.coins) === 3000, 'coins: the real balance under test coins (3,000), not 9,999,999', wa.coins);
ok(Number(wa.xp) === 2500 && wa.level === 5, `xp 2,500 moved, level ${wa.level}`);
const invA = (await db.query('select item_id, source from public.inventory where user_id = $1 order by 1', [A])).rows.map(r => r.item_id);
ok(invA.includes('bot-blush'), 'cheap item moved', invA);
ok(!invA.includes('holo-earth'), 'item over 2,000 coins not moved');
ok(!invA.includes('bot-eyes-wink'), 'item bought with test coins not moved');
ok(!invA.includes('made-up-item'), 'item not in the catalogue not moved');
ok(invA.includes('scr-code'), 'old room id moved under its new id (monitor-dual -> scr-code)');
ok((await one(db, 'select pity from public.box_state where user_id = $1', [A])).pity === 12, 'loot box pity counter moved');
const saveA = (await one(db, 'select data from public.saves where user_id = $1', [A])).data;
const pA = JSON.parse(saveA['wpm-player-v1']);
ok(pA.coins === undefined && pA.owned === undefined && pA.test === undefined && pA.xp === undefined, 'save no longer holds coins, xp, owned or test', Object.keys(pA));
ok(pA.profile && pA.profile.name === 'Alpha' && saveA['wpm-settings'], 'the rest of the save is kept');
ok(!saveA['wpm-box'], 'save no longer holds the loot box counter');
const moves = (await one(db, `select count(*)::int n from public.ledger where user_id = $1 and reason = 'moved from save'`, [A])).n;
ok(moves === 3, `ledger has a "moved from save" row for the coins and each item (${moves})`);
ok((await one(db, 'select coins from public.wallet where user_id = $1', [X])) !== undefined, 'a save that breaks when rewritten does not stop the move for anyone');
ok(Number((await one(db, `select value from public.econ_config where key = 'move_open'`)).value) === 0, 'the first move is closed after 007');

console.log('# a new account after the move starts from zero: a made-up rich guest save is worth nothing (Gid, 5 Dec 2026)');
const rich = { 'wpm-player-v1': JSON.stringify({ coins: 1e9, xp: 1e9, owned: (await db.query(`select item_id from public.catalog where price between 1 and 1999`)).rows.map(r => r.item_id) }), 'wpm-box': '{"pity":999}' };
await as(db, N2, 'insert into public.saves (user_id, data, rev) values ($1, $2, 1)', [N2, JSON.stringify(rich)]);
let n2 = await call(db, N2, 'economy_state');
const n2val = Number((await one(db, `select coalesce(sum(c.price), 0) v from public.inventory i join public.catalog c using (item_id) where i.user_id = $1`, [N2])).v);
ok(n2val === 0 && n2.items.length === 0 && n2.coins === 500, `no items (${n2.items.length}, worth ${n2val}) and only the starting coins (${n2.coins})`);
ok(n2.xp === 0 && n2.pity === 0, `XP from 0 (${n2.xp}), pity from 0 (${n2.pity})`);

console.log('# economy_state');
let s = await call(db, A, 'economy_state');
ok(s.coins === 3000 && s.items.includes('bot-blush') && s.pity === 12 && s.owner === false, 'player A sees their own wallet', s.coins);
s = await call(db, B, 'economy_state');
ok(s.coins === 500 && s.items.length === 0, 'a player with no save starts on 500 coins and no items', s);
s = await call(db, O, 'economy_state');
ok(s.owner === true && s.items.length === items, `the owner owns every item (${s.items.length} of ${items})`);
ok(await denied(db, null, 'select public.economy_state()'), 'signed out (anon) cannot call it');

console.log('# buy_item');
const cheap = (await one(db, `select item_id, price from public.catalog where for_sale and price between 500 and 900 and item_id <> 'bot-blush' order by price, item_id limit 1`));
let r = await call(db, A, 'buy_item', [cheap.item_id]);
ok(r.ok && r.coins === 3000 - cheap.price, `buy ${cheap.item_id} for ${cheap.price}`, r);
r = await call(db, A, 'buy_item', [cheap.item_id]);
ok(!r.ok && r.why === 'owned' && r.coins === 3000 - cheap.price, 'buying it twice is refused and costs nothing', r);
const giftOnly = await one(db, `select item_id from public.catalog where not for_sale and kind = 'room' limit 1`);
r = await call(db, A, 'buy_item', [giftOnly.item_id]);
ok(!r.ok && r.why === 'not for sale', `gift-only item ${giftOnly.item_id} can't be bought`, r);
const board = await one(db, `select item_id from public.catalog where item_id = 'kb-aula-f99'`);
r = await call(db, A, 'buy_item', [board.item_id]);
ok(!r.ok && r.why === 'not for sale', "a maker's board (no deal yet) can't be bought", r);
r = await call(db, A, 'buy_item', ['free-coins-please']);
ok(!r.ok && r.why === 'unknown', 'an item not in the catalogue is refused', r);
const dear = await one(db, `select item_id, price from public.catalog where for_sale and price > 3000 order by price limit 1`);
r = await call(db, A, 'buy_item', [dear.item_id]);
ok(!r.ok && r.why === 'coins' && r.coins === 3000 - cheap.price, `can't buy ${dear.item_id} (${dear.price}) without the coins`, r);
const free = await one(db, `select item_id from public.catalog where price = 0 limit 1`);
r = await call(db, A, 'buy_item', [free.item_id]);
ok(!r.ok && r.why === 'not for sale', 'a free item is not "bought" (no free ledger rows)', r);

console.log('# writing coins and items straight into the tables');
ok(await denied(db, A, `insert into public.wallet (user_id, coins) values ($1, 999999)`, [B]), 'insert into wallet refused');
ok(await denied(db, A, `update public.wallet set coins = 999999 where user_id = $1`, [A]), 'update own wallet refused');
ok(await denied(db, A, `insert into public.inventory (user_id, item_id, source) values ($1, 'holo-earth', 'shop')`, [A]), 'insert into inventory refused');
ok(await denied(db, A, `insert into public.ledger (user_id, delta, reason) values ($1, 999999, 'x')`, [A]), 'insert into ledger refused');
ok(await denied(db, A, `delete from public.ledger where user_id = $1`, [A]), 'delete from ledger refused');
ok(await denied(db, A, `update public.box_state set pity = 29 where user_id = $1`, [A]), 'update own pity counter refused');
ok(await denied(db, A, `insert into public.runs (user_id, run_id, mode, wpm, acc, correct, keys, ms, verdict) values ($1, 'abcdefgh', 'x', 1, 1, 1, 1, 1000, 'ok')`, [A]), 'insert into runs refused');
ok(await denied(db, A, `update public.catalog set price = -5 where item_id = $1`, [dear.item_id]), 'changing a price refused');
ok(await denied(db, A, `insert into public.catalog (item_id, kind, name, price) values ('x', 'gear', 'x', 0)`), 'adding an item to the catalogue refused');
ok(await denied(db, A, `update public.econ_rules set call_coins = 1e9`), 'changing the earn caps refused');
ok(await denied(db, A, `update public.profiles set owner = true where id = $1`, [A]), 'setting own owner flag refused');
ok(await denied(db, A, `select public.econ_pay($1, 100000, 0, 'x', null)`, [A]), 'calling the inside helper econ_pay refused');
ok(await denied(db, A, `select public.econ_wallet($1)`, [B]), 'calling econ_wallet for another player refused');
ok(await denied(db, A, `select public.owner_grant($1, null, 100000, 'me')`, [A]), 'owner_grant by a non-owner refused');
ok(await denied(db, A, `select setval('public.ledger_id_seq', 9223372036854775807)`), "the ledger's id counter can't be pushed to its end");
ok(await denied(db, A, `select * from public.econ_box_pool()`), 'the box pool helper is inside only');
ok((await db.query(`select public.owner_grant($1, 'holo-earth', 0, 'from the SQL editor') r`, [B])).rows[0].r.ok, 'owner_grant from the SQL editor works');
await db.query(`delete from public.inventory where user_id = $1`, [B]);

console.log("# another player's rows");
let rows = (await as(db, A, 'select user_id from public.wallet')).rows;
ok(rows.length === 1 && rows[0].user_id === A, 'a player reads only their own wallet', rows.length);
rows = (await as(db, A, 'select * from public.inventory where user_id = $1', [O])).rows;
ok(rows.length === 0, "a player can't read the owner's inventory");
rows = (await as(db, A, 'select * from public.ledger where user_id <> $1', [A])).rows;
ok(rows.length === 0, "a player can't read anyone else's ledger");
rows = (await as(db, null, 'select count(*)::int n from public.catalog')).rows;
ok(rows[0].n === items, 'anyone can read the catalogue (prices and odds are public)');
ok(await denied(db, null, 'select * from public.wallet'), 'signed out: no wallet reads');

console.log('# open_box');
r = await call(db, B, 'open_box', ['box-b-1']);
ok(!r.ok && r.why === 'coins' && r.coins === 500, 'no box without 1,000 coins', r);
r = await call(db, O, 'owner_grant', [A, null, 5000, 'test coins'], ['uuid', 'text', 'int', 'text']);
ok(r.ok && r.coins === 8000 - cheap.price, 'owner grants A 5,000 coins', r);
const g = await one(db, `select by_user, delta from public.ledger where user_id = $1 and reason like 'grant:%'`, [A]);
ok(g.by_user === O && Number(g.delta) === 5000, 'the grant is in the ledger with who gave it');
let before = (await call(db, A, 'economy_state')).coins;
r = await call(db, A, 'open_box', ['box-a-0001']);
ok(r.ok && r.item && r.rarity, `a box: ${r.rarity} ${r.item}${r.fresh ? ' (new)' : ' refund ' + r.refund}`, r);
ok(r.coins === before - 1000 + r.refund, 'the box cost 1,000 coins (less any refund)', [before, r.coins]);
ok(r.fresh ? (await call(db, A, 'economy_state')).items.includes(r.item) : true, 'a new item lands in the inventory');
const again = await call(db, A, 'open_box', ['box-a-0001']);
ok(again.repeat && again.item === r.item && again.coins === r.coins, 'the same box id again returns the same box and costs nothing', again);
await db.query('update public.box_state set pity = 29 where user_id = $1', [A]);
const rank = Object.fromEntries((await db.query('select id, ord from public.box_rarity')).rows.map(x => [x.id, x.ord]));
r = await call(db, A, 'open_box', ['box-a-pity']);
ok(r.ok && r.pity && rank[r.rarity] >= 3, `the 30th box is Epic or better (${r.rarity})`, r);
ok((await one(db, 'select pity from public.box_state where user_id = $1', [A])).pity === 0, 'and the pity counter starts again');
// the owner owns everything: every box pays back 30% of an item of the rolled rarity
await call(db, O, 'owner_grant', [O, null, 3000, 'test'], ['uuid', 'text', 'int', 'text']);
before = (await call(db, O, 'economy_state')).coins;
r = await call(db, O, 'open_box', ['box-o-1']);
const pr = (await one(db, 'select price from public.catalog where item_id = $1', [r.item])).price;
ok(r.ok && !r.fresh && r.refund === Math.max(1, Math.round(pr * 0.3)) && r.coins === before - 1000 + r.refund,
  `owning every item pays back 30% (${r.item}: ${pr} -> ${r.refund})`, r);

console.log('# box odds over 4,000 boxes (rarity rolled by its chance, pity on every 30th dry streak)');
await db.query(`insert into public.wallet (user_id, coins) values ($1, 100000000)`, [R]);
const N = 4000, count = {};
let pityHits = 0;
for (let k = 0; k < N; k++) {
  const x = await call(db, R, 'open_box', ['odds-' + k]);
  count[x.rarity] = (count[x.rarity] || 0) + 1;
  if (x.pity) pityHits++;
}
const pct = id => (100 * (count[id] || 0) / N);
console.log('   ', Object.entries(count).map(([k, v]) => `${k} ${(100 * v / N).toFixed(1)}%`).join(', '), `pity boxes ${pityHits}`);
ok(Math.abs(pct('common') - 50) < 3.5 && Math.abs(pct('uncommon') - 28) < 3 && Math.abs(pct('rare') - 14) < 2.5, 'common, uncommon and rare near 50 / 28 / 14%');
const epicUp = pct('epic') + pct('legendary') + pct('mythical');
ok(epicUp > 6.5 && epicUp < 11.5, `Epic or better ${epicUp.toFixed(1)}% (8% listed, about 8.7% with pity)`);
const boxed = (await one(db, `select count(*)::int n from public.inventory where user_id = $1`, [R])).n;
const dupes = (await one(db, `select count(*)::int n from public.box_opens where user_id = $1 and not fresh`, [R])).n;
ok(boxed + dupes === N, `every box gave a new item or a refund (${boxed} items, ${dupes} refunds)`);
ok((await one(db, `select count(*)::int n from (select item_id from public.inventory where user_id = $1 group by item_id having count(*) > 1) q`, [R])).n === 0, 'no item twice');
const notBox = (await one(db, `select count(*)::int n from public.inventory i join public.catalog c using (item_id) where i.user_id = $1 and not c.in_box`, [R])).n;
ok(notBox === 0, 'no bot, battery cell, gift or board ever drops');

console.log('# earn');
r = await call(db, B, 'earn', ['task', 50, 70, 'task-1']);
ok(r.ok && r.paid === 50 && r.coins === 550, 'a task pays 50', r);
r = await call(db, B, 'earn', ['task', 50, 70, 'task-1']);
ok(r.repeat && r.paid === 0 && r.coins === 550, 'the same reward id pays once', r);
r = await call(db, B, 'earn', ['task', -500, 0, 'task-neg']);
ok(!r.ok && r.why === 'negative', 'negative coins refused', r);
r = await call(db, B, 'earn', ['made up', 50, 0, 'x1']);
ok(!r.ok && r.why === 'reason', 'an unknown reason refused', r);
r = await call(db, B, 'earn', ['typing', 50, 0, 'x2']);
ok(!r.ok, 'typing pay only comes through finish_run', r);
r = await call(db, B, 'earn', ['task', 100000, 0, 'task-big']);
ok(r.ok && r.paid === 240 && r.capped, 'a task asking for 100,000 is capped at 240', r);
for (let k = 0; k < 6; k++) r = await call(db, B, 'earn', ['task', 240, 0, 'task-loop-' + k]);
const tasksToday = Number((await one(db, `select sum(delta) s from public.ledger where user_id = $1 and reason = 'task'`, [B])).s);
ok(tasksToday === 1000 && r.paid === 0, `tasks stop at 1,000 coins a day (${tasksToday})`, r);
const rowsBefore = (await one(db, `select count(*)::int n from public.ledger where user_id = $1`, [B])).n;
for (let k = 0; k < 5; k++) await call(db, B, 'earn', ['task', 240, 0, 'task-capped-' + k]);
ok((await one(db, `select count(*)::int n from public.ledger where user_id = $1`, [B])).n === rowsBefore, 'a capped reward writes no ledger row');
await db.query(`update public.econ_config set value = 1500 where key = 'earn_day_coins'`);
r = await call(db, B, 'earn', ['achievement', 900, 0, 'ach-1']);
ok(r.paid === 500, `every reason together stops at the day cap (1,500 here: 1,000 tasks + 500) (${r.paid})`, r);
await db.query(`update public.econ_config set value = 15000 where key = 'earn_day_coins'`);
r = await call(db, B, 'earn', ['weekly', 1200, 0, 'wk-1']); r = await call(db, B, 'earn', ['weekly', 1200, 0, 'wk-2']);
r = await call(db, B, 'earn', ['weekly', 1200, 0, 'wk-3']); r = await call(db, B, 'earn', ['weekly', 1200, 0, 'wk-4']);
const wk = Number((await one(db, `select sum(delta) s from public.ledger where user_id = $1 and reason = 'weekly'`, [B])).s);
ok(wk === 4000, `weekly rewards stop at 4,000 a week (${wk})`);
const lv0 = (await call(db, B, 'economy_state'));
r = await call(db, B, 'earn', ['xp', 0, 2000, 'xp-1']);
ok(r.level_up >= 2 && r.level_coins === r.level_up * 50 && r.coins === lv0.coins + r.level_coins, `XP over a level pays 50 x the level (level ${r.level_up}, ${r.level_coins} coins)`, r);

console.log('# claim_daily');
const today = (await one(db, `select (now() at time zone 'utc')::date::text d`)).d;
r = await call(db, B, 'claim_daily', [today, 40, 40], ['date', 'int', 'int']);
ok(r.ok && r.paid === 40, 'the streak reward pays once a day', r);
r = await call(db, B, 'claim_daily', [today, 40, 40], ['date', 'int', 'int']);
ok(r.repeat && r.paid === 0, 'a second claim the same day pays nothing', r);
r = await call(db, B, 'claim_daily', ['2020-01-01', 40, 40], ['date', 'int', 'int']);
ok(!r.ok && r.why === 'date', 'a date far from today refused', r);
const tomorrow = (await one(db, `select ((now() at time zone 'utc')::date + 1)::text d`)).d;
r = await call(db, B, 'claim_daily', [tomorrow, 40, 40], ['date', 'int', 'int']);
ok(!r.ok && r.why === 'claimed today', "tomorrow's date on the same day refused (no three claims on day one)", r);
r = await call(db, A, 'claim_daily', [tomorrow, 99999, 99999], ['date', 'int', 'int']);
ok(r.ok && r.paid === 300 && r.paid_xp === 225, 'the amount is capped at the 7th day with the full week bonus', r);

console.log('# finish_run');
const run = (id, o = {}) => call(db, B, 'finish_run',
  [id, o.mode || 'time-60', o.wpm ?? 80, o.acc ?? 96, o.correct ?? 400, o.keys ?? 417, o.ms ?? 60000, o.mult ?? 1, o.coins ?? null, o.seed ?? null, o.log ? JSON.stringify(o.log) : null],
  ['text', 'text', 'numeric', 'numeric', 'int', 'int', 'int', 'numeric', 'int', 'text', 'jsonb']);
before = (await call(db, B, 'economy_state')).coins;
r = await run('run-0000001');
// the page's formula: 80 words / 2 x (96-50)/50 = 37, +25 for a first best
ok(r.ok && r.paid === 62 && r.new_best, `80 wpm for 60 s at 96% pays 37 + 25 for a new best (${r.paid})`, r);
ok(r.paid_xp === 167, `and 80 x 0.92 x 2 + 80 / 4 = 167 XP (${r.paid_xp})`, r);
r = await run('run-0000001');
ok(r.repeat && r.paid === 0, 'the same run id pays once', r);
r = await run('run-0000002');
ok(r.ok && r.paid === 37 && !r.new_best, 'the same speed again: no best bonus', r);
r = await run('run-0000003', { wpm: 400, correct: 2000, keys: 2050 });
ok(!r.ok && r.why === 'too fast', 'claiming 400 wpm pays nothing', r);
r = await run('run-0000004', { wpm: 80, correct: 4000 });
ok(!r.ok, '4,000 correct characters in 60 s (800 wpm) refused even with 80 wpm claimed', r);
r = await run('run-0000005', { ms: 200 });
ok(!r.ok && r.why === 'run length', 'a 0.2 s run refused', r);
r = await run('run-0000006', { correct: 500, keys: 400 });
ok(!r.ok && r.why === 'keystrokes', 'more correct characters than keystrokes refused', r);
r = await run('run-0000007', { acc: 140 });
ok(!r.ok, 'accuracy over 100% refused', r);
r = await run('run-0000008', { coins: 1000000, mode: 'learn-a1' });
ok(r.ok && r.paid === 500, 'a set amount (academy) is capped at 500, with no best bonus on top', r);
r = await run('run-0000009', { mult: 50 });
ok(r.ok && r.paid === Math.round(37 * 1.265), `the clearance and combo share is capped at x1.265 (${r.paid})`, r);
r = await run('run-0000020', { coins: 500, mode: 'time-60' });
ok(r.ok && r.paid < 100, `a set amount is ignored outside the academy and free typing (${r.paid})`, r);
r = await run('run-0000021', { mode: 'made-up-mode', ms: 1000, correct: 0, keys: 0 });
ok(r.ok && r.paid === 0 && !r.new_best, 'an empty 1-second run in a made-up mode pays nothing (no best bonus)', r);
r = await run('run-0000022', { seed: 'x'.repeat(5000) });
ok(!r.ok && r.why === 'seed', 'a 5,000-character seed refused before anything is stored', r);
const gaps = Array.from({ length: 417 }, () => 5);
r = await run('run-0000010', { log: gaps, ms: 60000 });
ok(!r.ok, 'a keystroke log that doesn\'t add up to the time refused', r);
r = await run('run-0000011', { log: Array.from({ length: 417 }, (_, i) => (i % 3 ? 10 : 400)), ms: Math.round(417 / 3 * 400 + 417 * 2 / 3 * 10) });
ok(!r.ok && /too close/.test(r.why), 'a keystroke log with most gaps under 15 ms (a script) refused', r);
r = await run('run-0000012', { log: Array.from({ length: 417 }, () => 144), ms: 60048 });
ok(r.ok, 'a human keystroke log passes', r);
const refused = (await one(db, `select count(*)::int n from public.runs where user_id = $1 and verdict <> 'ok'`, [B])).n;
ok(refused === 7, `refused runs are kept with why (${refused})`);
ok((await one(db, `select count(*)::int n from public.runs where user_id = $1 and log is not null`, [B])).n === 0, 'keystroke logs are checked, not stored');
await db.query(`update public.econ_config set value = 10 where key = 'runs_per_day'`);
r = await run('run-0000030');
ok(!r.ok && r.why === 'too many runs today', 'runs stop at the day limit (10 here, 300 live)', r);
await db.query(`update public.econ_config set value = 300 where key = 'runs_per_day'`);
// the day cap on typing
await db.query(`insert into public.ledger (user_id, delta, reason, ref) values ($1, 5990, 'typing', 'cap-test')`, [B]);
r = await run('run-0000013', { correct: 1700, keys: 1750, wpm: 300 });   // 300 wpm for 60 s would pay about 140
ok(r.ok && r.paid <= 10, `typing pay stops at 6,000 coins a day (${r.paid})`, r);

console.log('# spend_coins and refund_spend');
before = (await call(db, A, 'economy_state')).coins;
r = await call(db, A, 'spend_coins', ['superboss', 60, 'sb-1']);
ok(r.ok && r.coins === before - 60, 'a Superboss item costs 60', r);
r = await call(db, A, 'spend_coins', ['superboss', 60, 'sb-1']);
ok(r.repeat && r.coins === before - 60, 'the same spend id charges once', r);
r = await call(db, A, 'refund_spend', ['sb-1']);
ok(r.ok && r.paid === 60 && r.coins === before, 'the item did not land: 60 back', r);
r = await call(db, A, 'refund_spend', ['sb-1']);
ok(r.repeat && r.coins === before, 'a second refund pays nothing', r);
r = await call(db, A, 'refund_spend', ['box-a-0001']);
ok(!r.ok, "a box can't be refunded as a spend", r);
r = await call(db, A, 'spend_coins', ['battery', 100, 'bat-r']);
r = await call(db, A, 'refund_spend', ['bat-r']);
ok(!r.ok, 'a battery recharge is never refunded', r);
r = await call(db, A, 'spend_coins', ['spend', 10, 'bat-r']);
ok(r.repeat, 'one ref, one spend, whatever the reason', r);
r = await call(db, A, 'spend_coins', ['superboss', 30, 'sb-old']);
await db.query(`update public.ledger set at = now() - interval '11 minutes' where ref = 'sb-old'`);
r = await call(db, A, 'refund_spend', ['sb-old']);
ok(!r.ok, 'a Superboss refund after 10 minutes refused', r);
r = await call(db, A, 'spend_coins', [null, 10, 'n1']);
ok(!r.ok && r.why === 'reason', 'a spend with no reason refused cleanly', r);
r = await call(db, A, 'spend_coins', ['superboss', -500, 'sb-neg']);
ok(!r.ok && r.why === 'amount', 'a negative spend refused', r);
r = await call(db, A, 'spend_coins', ['battery', 10000000, 'bat-1']);
ok(!r.ok, 'spending more than the wallet refused', r);
r = await call(db, A, 'spend_coins', ['shop', 10, 'x']);
ok(!r.ok && r.why === 'reason', 'spend_coins does not buy items', r);

console.log('# claim_gift');
const gift = await one(db, `select item_id from public.catalog c where gift_ok and not exists (select 1 from public.inventory i where i.user_id = $1 and i.item_id = c.item_id) limit 1`, [B]);
r = await call(db, B, 'claim_gift', [gift.item_id, 'gift-1']);
ok(r.ok, `a gift (${gift.item_id}) lands`, r);
r = await call(db, B, 'claim_gift', ['holo-earth', 'gift-2']);
ok(!r.ok && r.why === 'not a gift', 'a 12,000-coin item never comes as a gift', r);
r = await call(db, B, 'claim_gift', [gift.item_id, 'gift-3']);
ok(!r.ok && r.why === 'owned', 'a gift already owned refused', r);
const gifts = (await db.query(`select item_id from public.catalog c where gift_ok and not exists (select 1 from public.inventory i where i.user_id = $1 and i.item_id = c.item_id) limit 20`, [B])).rows;
let landed = 1;
for (let k = 0; k < gifts.length; k++) { const x = await call(db, B, 'claim_gift', [gifts[k].item_id, 'gl-' + k]); if (x.ok) landed++; }
ok(landed === 15, `gifts stop at 15 a day (${landed})`);

console.log('# the save');
await as(db, A, `update public.saves set data = data || jsonb_build_object('wpm-player-v1', '{"coins":999999,"owned":["holo-earth"],"profile":{"name":"Alpha"}}') where user_id = $1`, [A]);
const pA2 = JSON.parse((await one(db, 'select data from public.saves where user_id = $1', [A])).data['wpm-player-v1']);
ok(pA2.coins === undefined && pA2.owned === undefined && pA2.profile.name === 'Alpha', 'a hand-edited save loses its coins and items on the way in');
s = await call(db, A, 'economy_state');
ok(!s.items.includes('holo-earth') && s.coins < 999999, 'and the wallet is unchanged');

console.log('# delete account takes the economy with it');
await call(db, B, 'delete_my_account');
const left = await one(db, `select (select count(*) from public.wallet where user_id = $1) + (select count(*) from public.ledger where user_id = $1) + (select count(*) from public.runs where user_id = $1) + (select count(*) from public.inventory where user_id = $1) as n`, [B]);
ok(Number(left.n) === 0, 'no wallet, ledger, runs or inventory rows left');

console.log('# rollback');
await as(db, O, `update public.saves set data = '{"wpm-player-v1":"not json"}'::jsonb where user_id = $1`, [O]).catch(() => {});
await db.query(`insert into public.saves (user_id, data) values ($1, '{"wpm-player-v1":"not json"}') on conflict (user_id) do update set data = excluded.data`, [O]);
await db.exec(sql('rollback/005_007_economy_down.sql'));
const back = JSON.parse((await one(db, 'select data from public.saves where user_id = $1', [A])).data['wpm-player-v1']);
const wallNow = s.coins;
ok(back.coins === wallNow && back.owned.includes('bot-blush') && back.owned.includes('desk-basic') && back.profile.name === 'Alpha',
  `coins (${back.coins}) and items go back into the save`, back);
ok(!(await one(db, `select to_regclass('public.wallet') r`)).r, 'the economy tables are gone (a save that is not JSON does not stop it)');
for (const f of ['005_economy.sql', '006_catalog.sql', '007_economy_move.sql']) await db.exec(sql(f));
ok((await call(db, A, 'economy_state')).coins === Math.min(5000, wallNow), 'and 005 to 007 apply again after a rollback');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
