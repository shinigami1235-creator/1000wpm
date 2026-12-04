# Security

Checked 5 Dec 2026. Only Gid and Art play and nothing is for sale, so the gaps below can't cost money yet. Payments stay off until every item in "Before payments" is done.

## Where things stand

Progress lives in the browser (`wpm-player-v1` and the other `wpm-` keys, js/state.js) and `js/net/account.js` copies it into the player's row in `saves` as one block. The database checks who writes a row and never what's in it, so anything the browser holds can be changed by its player.

| What | Where it's decided | Can a player fake it? |
|---|---|---|
| Coins, XP, level | `WPM.addCoins`, `spend`, `addXP` in js/state.js | Yes. Edit localStorage in the browser tools, or write any JSON to their own `saves` row with their token |
| Owned items, bots, rooms | `WPM.buy`, `grant` in js/state.js | Yes, same way |
| Loot box result and pity | `LootBox.open` in js/app/lootbox.js, `Math.random()`, pity in `wpm-box` | Yes. The roll, the odds and the pity count are all in the page |
| Runs, best wpm, Rush and Breach boards | `WPM.record` and each mode's local board | Yes. Every board says "this device only" for now |
| Duel and party results | `Net` sim backend (js/net/sim.js) | Only against bots until the `ws` server exists |
| Owner switches | `owner` in `wpm-account`, read by js/app/dev.js | Only in their own browser. The `owner` column can't be written by players, so nothing the server does trusts the local copy |
| Name | `NetFilter.nameOk` in the page, `profiles_name_check` trigger in the database (server/supabase/004_name_check.sql) | No |
| Date of birth, 13 and over | `own profile create` policy in 001 | They can lie about their birth date. They can't save an under-13 date |
| Operator number | identity column, 002 | No |

## Threats

| Threat | Now | Fix |
|---|---|---|
| Editing coins, items, bots or levels in localStorage | Works, and the edit saves to the account | Phase 2: the economy moves to tables players can only read |
| Calling the Supabase API directly with your own token | Can write anything into your own `saves` row and your own `name`. Row level security stops you touching anyone else's rows, and the column grants stop you writing `owner` or `number` | Phase 2 |
| Faked runs and scores | Nothing is checked, but every board is local | Phase 3: the server replays the keystroke log before a score counts |
| Loot box rolls in the page | The result and the odds can be forced | Phase 2: `open_box` rolls on the server |
| Replayed or forged requests | Nothing to replay yet. Later, a resent "finish run" could pay twice | Each run and purchase gets a one-time id the server records, so a repeat does nothing |
| HTML or script in names and chat | Every place that shows player text runs it through `UI.esc`, `esc` or `MultiUI.name`. The scanner's 41 "unescaped" hits are fixed game data (boss names, tier names, item names) and numbers. The page's Content-Security-Policy only runs scripts from stormtyper.com itself | Keep using `esc()` for anything a player typed. Phase 3: chat runs through the same filter on the server |
| SQL injection | Doesn't apply to the current setup. The page talks to PostgREST, which builds every query with parameters, and row level security applies to every request | Server functions in phase 2 must take values as parameters and never build SQL from text (`format()` with `%L`, or plain parameters) |
| Bot sign-ups | Open. Supabase allows 30 sign-up emails an hour, which also caps the damage | Phase 1: Cloudflare Turnstile on the sign-up and sign-in forms, switched on in Supabase |
| Account takeover by guessing the email code | A code is 6 digits and lasts 1 hour. Supabase allows 30 code checks per 5 minutes per IP address, and asking for a new code needs a 60-second wait | Phase 1: cut the code life to 10 minutes. Turnstile also stops scripted guessing |
| The publishable key in js/net/account.js | Fine. It's made to be in the page and only identifies the project. What a request can do comes from row level security and the player's own token. The secret key never goes in the page or the repo | Keep it that way. A leaked secret key gets rotated in Supabase at once |
| The owner flag | Players can't set it. Owners own every item, room and bot and use no battery, in their own browser only (the test switches went before launch, 5 Dec 2026) | Phase 2: owner-only actions (grants, refunds) become server functions that check `owner` in the database |

## Already safe

- Row level security on `profiles` and `saves`: each player reads and writes only their own row (001).
- Column grants: players write `name` and `birth_date` only. `owner` and `number` are set by the database or the dashboard (001, 002).
- 13 and over is checked by the database as well as the page (001).
- `delete_my_account` deletes only the caller's own login, profile and save (003).
- Names go through the same filter on the server as in the page, including reserved names like Art and admin, links and spaced-out swears. A bad name on a new account is saved as Guest, and renaming to one is refused (004).
- Content-Security-Policy on index.html, checked on every push by `.github/csp-tag.mjs --check`.
- Gitleaks scans the whole history for leaked keys on every push.

## Plan

### Phase 1: now, small

1. ~~Run 004 in the SQL editor.~~ Done 5 Dec 2026.
2. Cloudflare Turnstile: make a free widget for stormtyper.com, put the secret in Supabase's captcha setting under Authentication, and add the widget to the email step in js/app/account-ui.js. The CSP needs `https://challenges.cloudflare.com` in script-src and frame-src.
3. Email code life down from 1 hour to 10 minutes (Authentication > Sign In / Providers > Email) and the email text to match.
4. Supabase's Security Advisor (Database > Advisors) run once and anything it raises fixed.

### Phase 2: the economy on the server

Built 5 Dec 2026 on the `economy-server` branch (server/supabase/005 to 007, ECONOMY.md), tested in pglite and against a stand-in Supabase, not applied or merged yet. ECONOMY.md has what differs from the plan below and what's left for phase 3.

Tables, all with row level security that lets a player read their own rows and write none:

| Table | Holds |
|---|---|
| `wallet` | user_id, coins, xp, level, updated_at |
| `inventory` | user_id, item_id, source (shop, box, gift, pass, purchase), at |
| `ledger` | one row per change: user_id, delta coins, item_id, reason, ref (run id, box id, payment id), at. Never updated or deleted |
| `box_state` | user_id, pulls since the last epic or better |
| `runs` | user_id, run id, mode, wpm, accuracy, seed, keystroke log, verdict, coins paid |
| `catalog` | every item with its price and rarity, copied from js/app/rewards-config.js so the server knows prices |

Functions, each `security definer`, `set search_path = ''`, taking plain parameters:

| Function | Checks |
|---|---|
| `finish_run(run_id, mode, seed, log)` | Run id not seen before. Caps: under 350 wpm, keystroke gaps humanly possible, run length matches the mode. Pays the coins the mode's own formula gives. Duels and boards also replay the log (below) |
| `buy_item(item_id)` | Item exists, is for sale, not already owned, and the wallet covers it. Moves coins and adds the item in one transaction |
| `open_box()` | Wallet covers 1,000 coins. Rolls with the database's random generator, applies pity from `box_state`, prefers unowned items, refunds 30% when everything in the rarity is owned. Same rules as js/app/lootbox.js |
| `grant(user, item or coins, reason)` | Owner accounts only, writes the ledger |
| `claim_daily()` and the other reward sources | Once per day or task, by date on the server |

What changes in the page:
- `WPM.coins()`, `owned()`, `buy`, `spend` and `LootBox.open` read and call the server for signed-in players. The `wpm-` keys keep only settings, room layout, operator look and other things that can't be cashed in.
- `saves` stops holding coins and items. Migration: one run copies each player's current coins and owned items from `saves` into `wallet` and `inventory`, with a ledger row "moved from save". Since only Gid and Art play, their numbers can simply be checked by hand.
- Guests keep playing offline exactly as now. Guest coins stay local and turn into a starting balance once, capped (for example 5,000 coins and only items under 2,000 coins), when they make an account. Nothing a guest earned past the cap carries over.
- The test coins switch becomes owner-only on the server: test spending writes to a separate test balance and never to `wallet`.

### Phase 3: fair boards and live play

- Boards and PvP: the server replays the keystroke log with the same rules code the page runs (`DuelRules.replay` in js/net/duel-rules.js, `PartyRules` for parties) and stores only the verdict it got. A run whose log doesn't replay to the claimed score is dropped. NET.md, "How the server checks results", has the message side.
- Chat and names in live rooms filtered on the server (004 already covers names). Reports go to a table only owners can read.
- Rate limits on `finish_run`, `open_box` and chat per user per minute, checked in the functions.

### Phase 4: payments

- Payments only through the provider's own checkout page. The game never sees card details.
- A Supabase Edge Function receives the provider's webhook, checks its signature, and calls `grant` with the payment id as `ref`. The same payment id can't pay twice.
- Refunds and chargebacks: the webhook for a refund takes the coins back (the wallet can go negative and shop purchases stop until it's paid back) and writes the ledger. Owners see each player's ledger and can grant or take back by hand through `grant`.
- Loot boxes bought with real money need the country check (planned in the loot box notes) before they go on sale.

## Before payments

- [x] 004 run (5 Dec 2026); blocked names checked on the live database
- [ ] Turnstile on sign-up and sign-in
- [ ] Email code life 10 minutes
- [ ] Security Advisor clean
- [ ] `wallet`, `inventory`, `ledger`, `box_state`, `runs`, `catalog` live with read-only row level security (built on `economy-server`, 005)
- [ ] `finish_run`, `buy_item`, `open_box`, `owner_grant`, `claim_daily` live, and the page uses them for signed-in players (built on `economy-server`)
- [ ] `saves` no longer holds coins or items, and a hand-edited save changes nothing (built: trigger `saves_strip_economy`)
- [ ] A test with a player's own token: direct inserts into `wallet`, `inventory`, `ledger` and `profiles.owner` all refused (passes in pglite; repeat on the live database once applied)
- [ ] Repeat requests with the same run id, box id and payment id pay once (run and box ids pass in pglite; payment ids come with phase 4)
- [ ] Webhook signature checked, refund path tested
- [ ] Loot box country check
- [ ] Owner ledger view and manual grant tested
- [ ] Privacy policy and terms cover payments and refunds
