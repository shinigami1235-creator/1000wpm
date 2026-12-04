# The economy on the server

Written 5 Dec 2026 on the `economy-server` branch, not applied to the live database yet. This is SECURITY.md phase 2: coins, XP, owned items, loot box rolls and run pay move out of the browser into tables players can only read and every change goes through a function on the server.

## Files, in the order to run them

| File | What it does | Run again? |
|---|---|---|
| `005_economy.sql` | The tables, row level security, the functions and the trigger that strips coins and items out of `saves` | Yes. Tables are made if missing and functions replaced. The earn caps and settings are only added if missing so a change made in the dashboard stays |
| `006_catalog.sql` | Every item with its price and whether it's for sale, can drop from a box or come as a gift, plus the loot box rarities and numbers and the old room ids. Made by `node tools/economy/make-catalog.mjs` from `js/app/rewards-config.js` and `js/room/tier-items.js` | Yes. Run it after every price or item change in the game |
| `007_economy_move.sql` | The one-time move: a wallet for every player who has a save, from that save, capped, one player at a time. Then closes the first move (`move_open` 0). Lists what it moved | Yes. Players with a wallet are skipped |
| `rollback/005_007_economy_down.sql` | Undo (below) | |

How: open the SQL editor on project `usbsqvozeamslyybdwie`, paste each file in turn, Run. 005 and 006 each run in one transaction so a failure leaves nothing half done. Then check 007's list: Gid and Art should each show their coins (at most 5,000), XP and items.

The page side goes live when the `economy-server` branch is merged into main. Order: run 005, 006 and 007 first, then merge. A page from before the merge still works against the new database (it never calls the functions) but its coins and items stop being kept, since the save no longer holds them.

## Tables

| Table | Holds | Players can |
|---|---|---|
| `catalog` | item_id, kind, name, price, for_sale, in_box, gift_ok, from_day, until_day | read (prices and odds are public) |
| `box_rarity` | the six rarities: from_price, chance | read |
| `econ_config` | box_price 1000, box_pity 30, box_refund 0.3 (above about 0.6 a player who owns everything would win coins from boxes), box_pity_from, start_coins 500, the move and carry-over caps, move_open, earn_day_coins 15,000 and earn_day_xp 25,000 (every earn reason together), run_wpm_max 350, runs_per_day 300, gifts_per_day 15, spend_max 50,000 | read |
| `econ_rules` | for each reason a reward can have: most coins and XP per call and per UTC day | read |
| `econ_legacy` | old room id to new room id | read |
| `wallet` | coins (never below 0), xp, level and what the move took from the save | read their own |
| `inventory` | one row per owned item and where it came from (shop, box, gift, save, grant, owner, room) | read their own |
| `ledger` | one row per change: coins, xp, item, reason, ref, who granted it. Never updated | read their own |
| `box_state` | boxes since the last Epic or better, boxes opened | read their own |
| `box_opens` | every box: its id, item, rarity, new or refunded, pity box | read their own |
| `runs` | every finished run: mode, wpm, accuracy, characters, keystrokes, time, seed, keystroke log, verdict, pay | read their own |

Nobody writes these tables from the page: there are no insert, update or delete grants for `anon` or `authenticated`. Free items (price 0) aren't in the inventory. Everyone owns them, as in the page.

## Functions players call

All `security definer` with `search_path = ''`, plain parameters, callable by signed-in players only (`authenticated`). Each returns JSON with `ok`, a `why` when it refuses and the wallet after it (`coins` and `xp`, `level` where XP can change).

| Function | Does | Refuses / caps |
|---|---|---|
| `economy_state()` | The player's coins, XP, level, items, box counters, owner flag. Makes the wallet the first time (and moves the save in). Owners get every catalogue item, source `owner` | Signed out |
| `buy_item(p_item)` | Takes the catalogue price and adds the item, in one transaction with the wallet row locked | Unknown item, not for sale (gift-only, free, a maker's board, outside its dates), already owned, not enough coins. The page never sends a price |
| `open_box(p_ref)` | 1,000 coins, rarity by chance (only Epic and up on the pity box), then an item of that rarity the player doesn't own, all equally likely. When they own them all, 30% of one item's price back. Same rules as `js/app/lootbox.js`. Rolls with Postgres `random()` | Not enough coins. The same `p_ref` again returns the same box and charges nothing |
| `finish_run(p_run_id, p_mode, p_wpm, p_acc, p_correct, p_keys, p_ms, p_mult, p_coins, p_seed, p_log)` | Pays a run with the page's formula: correct words / 2 x accuracy share, +25 for a new best in that mode (from the server's own `runs`, and only for runs of 15 s and 10 words or more), XP likewise. `p_coins` is the set amount the academy, the placement test and free typing pay. Other modes always get the formula | Run id seen before (pays 0), under 1 s or over 2 h, more correct than keystrokes, over 35 keystrokes a second, accuracy outside 0 to 100, claimed or measured speed over 350 wpm, a seed over 128 characters, more than 300 runs a day, a keystroke log that fails `econ_run_log_check` (the log is checked, not stored). Refused runs are kept with why. `p_mult` capped at 1.265, `p_coins` at 500, typing pay at 6,000 coins and 20,000 XP a day |
| `earn(p_reason, p_coins, p_xp, p_ref)` | Coins and XP from everything else: task, weekly, achievement, academy, free typing, boss rush, world boss, outbreak, superboss, duel, party, gift (coins), xp | Unknown reason, negative amounts, typing and streak (they have their own). Capped per call and per day by `econ_rules` (weekly per week), then all reasons together at 15,000 coins and 25,000 XP a day. A reward capped to nothing writes no row. The same `p_ref` pays once |
| `claim_daily(p_day, p_coins, p_xp)` | The sign-in streak reward, once per date | A date more than a day from the server's, a second claim the same UTC day. Capped at 300 coins and 225 XP (day 7 with the full week bonus) |
| `claim_gift(p_item, p_ref)` | An item that came as a gift | Items that can't be gifts (`gift_ok`), already owned, more than 15 a day |
| `spend_coins(p_reason, p_amount, p_ref)` | Coins spent on something that isn't an item: `battery` (World Boss recharge), `superboss` (viewer items), `spend` | Other reasons, 0 or less, over 50,000, more than the wallet. One `p_ref`, one spend, whatever the reason |
| `refund_spend(p_ref)` | Gives back a Superboss viewer item that didn't land, once, within 10 minutes | Anything else: a battery recharge, a box, a purchase, an older spend |

## Owners

`owner_grant(p_user, p_item, p_coins, p_reason)`: owners only (`profiles.owner`) or the SQL editor. Gives an item, gives coins or takes coins back with a negative number (a wallet stops at 0). The ledger keeps who gave it. This replaces test coins: an owner who wants coins to test the box gives themselves some, for example in the SQL editor `select owner_grant('<user id>', null, 50000, 'box test');`.

The function is called `owner_grant` and not `grant` as SECURITY.md first said, since `grant` is a reserved word in Postgres.

## The one-time move

`econ_wallet` makes a wallet the first time a player needs one (`007` does it for everyone with a save at once). From `saves.data['wpm-player-v1']`, for the players there before the economy (007, while `move_open` is 1):

- Coins: at most 5,000. With test coins on, the real balance underneath (`test.real`), never the 9,999,999.
- XP: at most 100,000 (about level 23).
- Items: catalogue items priced under 2,000 only, old room ids under their new id, never an item bought with test coins.
- The loot box pity counter from `wpm-box`.

After 007 (`move_open` 0) the same function is the guest carry-over for a new account. A player writes their own save before their first call so it has to assume the save is made up: items (cheapest first, each under 2,000) and coins share one 5,000 budget, XP is at most 5,000 and pity starts at 0. A save that fails to load never stops the move for the others.

Each thing moved gets a ledger row `moved from save` and `wallet.moved` keeps what the save said. Then the save loses `coins`, `xp`, `owned`, `test`, `pass`, `boost` and `wpm-box` and the trigger `saves_strip_economy` keeps it that way on every later write so a hand-edited save changes nothing.

A guest who makes an account gets the same move from the guest progress they chose to keep: so guest coins become a starting balance of at most 5,000, as SECURITY.md planned.

## The page

- `js/net/account.js` is still the only file that talks to Supabase. For a signed-in player it hands `js/state.js` a `server` (`WPM.useServer`) and calls `economy_state` after sign-in. The last wallet the server sent is kept in `wpm-econ` (this device only) so the first paint shows the right coins.
- `WPM.coins()`, `owns`, `buy`, `spend`, `addCoins`, `addXP`, `record` and `grant` keep their shapes for every page. Changes show at once and go to the server behind them. The server's answer replaces them and a refused purchase is put back. A task's coins and XP go as one `earn`. A run goes as `finish_run` rather than as coins. Level-up coins are paid by the server.
- `LootBox.open` returns a Promise for a signed-in player (the shop waits for it). For a guest it answers at once as before.
- Paying calls (earn, runs, daily, gifts, spends) wait in `wpm-econ-queue` with their own id until the server answers so a lost connection or a reload sends them again and they pay once. Purchases and boxes are never queued.
- Test coins do nothing for a signed-in player (the shop hides the button). Owners own everything from the server.
- Guests: no change. No Supabase request, coins and items in this browser.

## Known gaps (for phase 3)

- The page still decides how much a task, achievement, drop, raid or outbreak pays. The server can only cap it. A cheater calling the API by hand can take about 15,000 coins and 25,000 XP a day from `earn` (plus the level-up coins that XP brings), 6,000 from runs, 300 from the streak and pick 15 gift items a day (up to 2,500 coins each). That's the price of tonight's scope. Next: achievements paid once per id from a server table, tasks drawn by the server, raid and outbreak pay from the fight's own server result. No payments until those are in.
- `finish_run` checks a run for plausibility, not for truth: no page sends a keystroke log yet so `econ_run_log_check` only runs when one comes. Phase 3 replays the log against the text with the page's rules.
- The CTRL Pass and coin boosts are counted by the page. The caps leave room for them (x3). When the pass is sold, it moves to the server with the payment webhook.
- No rate limit per minute yet, only per day.
- Wallets can't go below 0 so a chargeback can't push a balance negative as SECURITY.md phase 4 describes. That needs the `check (coins >= 0)` changed when payments come.

## Rolling back

1. Revert the merge of `economy-server` on main and push so the page goes back to keeping coins in the save.
2. Run `rollback/005_007_economy_down.sql`. It writes each player's coins, XP and items (not the owner unlocks) back into their save first, then drops the trigger, the functions and the tables.
3. Players load their save as before. Anything earned after the rollback started and before the page was reverted is lost.

## Review

A separate review (Opus, not the one that wrote it) attacked the functions as a player with their own token, in pglite, on 5 Dec. No way to print coins, reach another player's rows, set the owner flag or call the inside helpers. It found and the branch fixed: a made-up save before the first call could start a new account with 5,000 coins plus 160,000 coins of items, level 23 and a ready pity box (now the carry-over budget). Every recharge and Superboss item could be refunded (now Superboss only, 10 minutes). The streak paid three times on day one. A seed or keystroke log of any size and unlimited runs could fill the free database (now capped, logs not kept). Weekly caps were daily. Set amounts worked in any mode. One broken save stopped 007 and another the rollback. The `open_box` function used a temp table a direct database login could hijack (now a helper function). Players could push the ledger's id counter to its end with `setval` (now revoked).

## Tests

- `PGLITE_DIR=<dir with @electric-sql/pglite installed> node tools/economy/test-sql.mjs`: runs 001 to 007 in pglite with a stand-in auth schema and the `anon` and `authenticated` roles, then 124 checks: the move, buying, cheating (straight writes to every table, another player's rows, price changes, the owner flag, inside helpers, non-owner grants, a grant from the SQL editor, negative amounts, double spends, repeat ids), 4,000 boxes for the odds, earn caps, runs, spends, gifts, the save trigger, account deletion, rollback and re-apply.
- `python3 tools/economy/test-client.py`: the page against a stand-in Supabase in Playwright, 38 checks: a guest makes no request. Signed in, the wallet, buying, a refused purchase, the box, rewards, runs, the streak, spends and refunds, a hand-edited save, a lost connection, an owner.
