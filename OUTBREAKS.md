# Outbreaks

Outbreaks are smaller raid bosses that break out at spots on the Keyspace map where it is being corrupted. Beating one repairs the spot. Gid and Art decided them on 3 Dec 2026: the World Boss, Syntax Error, takes hours and nobody beats it alone, so Outbreaks give the map fights happening right now and give a player who wants to finish a boss something to finish. Each one can be beaten alone in 10 to 20 minutes, or faster with others. Party was folded into them.

| Route | Page |
|---|---|
| `#/outbreaks` | The live outbreaks, each with Join; the pace setting; the battery; the Defeated collection |
| `#/outbreak/<id>` | The fight |
| `#/party` | Goes to `#/outbreaks` |
| `#/home` | The map shows each outbreak as a red dot with a tag and a card with Join |

## Files

| File | What it holds |
|---|---|
| `js/app/outbreak-data.js` | `OutbreakData`: the roster, the sizes, the places, the schedule numbers, the HP rules, the dynamic pace (`Dyn`) and the payout. No DOM |
| `js/net/outbreak-sim.js` | `OutbreakSim`: the world worked out from the clock, a day at a time, with the simulated operators. No DOM |
| `js/net/outbreak-net.js` | `OutbreakNet`: what the pages ask the world. A server replaces the inside of this file |
| `js/app/outbreak-fight.js` | `OutbreakFight`: sizing one fight, the Boss Rush plan and pace, the Superboss options, the teammates. No DOM |
| `js/app/outbreaks.js` | The two pages, the layer every fight gets, the summary card, the record and `window._ob` |
| `css/outbreaks.css` | The pages, the team panel and the summary card; the map's dots are in `css/map.css` |
| `tools/outbreaks/balance.js` | Whole outbreak fights in node with the real engines: the kill times below |

Changed elsewhere, all small: `RushFight` and `SuperFight` take an outbreak's HP and teammates (below); `RushPage.mount(host, page, ob)` runs one fight with an adapter; the Boss Rush scene and `SuperBots` draw the teammates' bots; `superboss.js` exports its `Arena` and `Sound` as `SuperbossUI` and the arena takes `who`; `SuperData.tuneLive`; the map (`worldmap.js`, `home.js`, `missions.js`); the menu, the Play tab and the picker; `lazy.js` registers the pages and the `#/party` redirect; the profile shows the Defeated collection; a titan beaten in an Outbreak earns its figure in My Room's case; F2 works in a Superboss outbreak; `REWARDS.outbreak`.

## The schedule

- 3 to 5 live at a time. Five lanes, each with one outbreak at a time. Lanes 0 to 2 always run; lane 3 starts new ones from 12:00 to 02:00 Bangkok time and lane 4 from 17:00 to 01:00.
- An outbreak lasts 60 minutes unless it is beaten first. The next one in its lane breaks out 20 to 60 seconds after.
- A whole day is worked out at once (from 06:00 Bangkok time) in the order outbreaks break out, seeded by the day, the lane and the outbreak's number, so every browser sees the same ones. A new one never takes a boss that is live somewhere else, nor the boss its lane just had. Each lane has its own 6 of the 30 cities, so two never sit on one spot.
- Over a simulated week: 3 live 41% of the time, 4 for 27%, 5 for 30%; under 3 for 3% (the gaps between two outbreaks). An outbreak lives 27 minutes on average; about 1 in 20 runs out its hour.
- About 10 operators per fight. A full one shows Full, and the next operator opens a second fight of the same outbreak, a second dot beside the first.
- Ids: `o<day in base 36>.<lane>.<n>`, with `.2` for a second fight. Test spawns are `ot...`.

## The bosses

| Size | Bosses | Target alone | Engine |
|---|---|---|---|
| Small | Siege Titan, Firewall Warden, Data Colossus, Kernel King, Half-Compiled, Overclocked Brute (weight 3 each); The Jackpot, The Signboard, The Announcer, The Press, The Correction (weight 1) | 12 min | The Boss Rush fight and scene at mark I |
| Medium | Kernel Hydra, The Compiler, Packet Leviathan (weight 3 each) | 20 min | The Superboss fight and arena |

Syntax Error stays the World Boss and never breaks out.

**Sovereign Protocol** lives on its own branch. Its row is in `OutbreakData.ROSTER` with `on: false` (`OutbreakData.SOVEREIGN`): a medium outbreak at weight 0.6 with a 22-minute target. When that branch merges, with its `SuperData.BOSSES` entry and its model, set `on: true`, measure its damage rate with `CAL=1 SOLO=1 node tools/outbreaks/balance.js 2 sovereign` and put it in its `rate`.

## HP

The world counts in solo HPs: a solo HP is what one operator clears alone in the target time. Each player's fight shows them in that player's own HP.

- **Solo HP**, sized to you: `rate[0] x (wpm / 60) ^ rate[1] x target minutes`. wpm is your recent speed (`WPM.stats().avgWpm`, your last 20 runs), or 60 with none yet. `rate` is each boss's damage a minute from a 60 wpm typist over a long fight (specials, blocks, stuns and the dynamic pace included) and how fast that grows with speed; faster typists climb the combo tiers sooner, so damage grows faster than speed. Measured by `tools/outbreaks/balance.js` (`CAL=1`):

| Boss | rate | Solo HP at 60 wpm | at 100 wpm |
|---|---|---|---|
| Siege Titan | 2,296 x (wpm/60)^1.28 | 27,550 | 52,980 |
| Firewall Warden | 3,534 ^1.65 | 42,410 | 98,510 |
| Data Colossus | 4,101 ^1.36 | 49,210 | 98,580 |
| Kernel King | 3,005 ^1.68 | 36,060 | 85,060 |
| Half-Compiled | 3,531 ^1.73 | 42,370 | 102,540 |
| Overclocked Brute | 2,549 ^1.95 | 30,590 | 82,820 |
| The Jackpot | 2,748 ^1.77 | 32,980 | 81,450 |
| The Signboard | 2,164 ^1.6 | 25,970 | 58,800 |
| The Announcer | 2,909 ^1.64 | 34,910 | 80,680 |
| The Press | 2,953 ^1.65 | 35,440 | 82,320 |
| The Correction | 3,722 ^1.66 | 44,660 | 104,290 |
| Kernel Hydra | 641 ^2.0 | 12,820 | 35,610 |
| The Compiler | 365 ^1.39 | 7,300 | 14,850 |
| Packet Leviathan | 551 ^1.87 | 11,020 | 28,640 |

- **Joining**: the first operator fights 1 solo HP. Each one after adds 40% of a solo HP (`N.joinShare`, Gid 3 Dec 2026, was 70%), and what's left grows by 40% times the share left, so the bar holds still: at 40% left a joiner adds 0.4 to the max and 0.16 to what's left.
- **Your fight**: max = the world's solo HPs (plus your 0.7 if someone is in) times your solo HP; it starts at the share left, in the phase that share is in.
- **Everything that is a share of HP** in the engines (Boss Rush: a block's 4%, the weak point's 5%, a move's 8% or 12%, gifts and speakers, spell scaling and caps; Superboss: a cut head, a counter, the finish heal) is a share of `ref`, the HP of a usual fight for the same player at the starting pace, never of the outbreak's big max.
- A Boss Rush outbreak enrages at 2.2 times its target time (26 min); a Superboss outbreak at 1.5 times (30 min) instead of the stream's 4.5 minutes.

## The other operators

Simulated until the server exists (`js/net/outbreak-sim.js`). One arrives every 3 minutes at 21:00 Bangkok time and every 10 at 09:00 (a medium outbreak a quarter more often), stays 5 to 15 minutes, and deals 0.5 to 1.1 solo HPs in the target time. Their handles come from `SuperData.HANDLES`. The map shows their count and the HP going down.

In a fight they are teammates: their damage lands on the same HP every second (`f.team()`, never counted as yours), each one who joins grows the HP (`f.grow()`), and up to 3 of their bots (Boss Rush) or 4 (Superboss) fly in the arena with their handles and fire when their damage lands. Once in, `js/app/raid-help.js` moves them (RAID.md). The team list shows everyone in the fight by damage: a row under the HP bars in Boss Rush, a panel under the HP bar in the Superboss arena (the Superboss ticker also shows their hits). While your fight is held (Esc, the specials cards, a cutscene) theirs is held too.

## The dynamic pace

On by default; the Pace setting on `#/outbreaks` turns it to Fixed. The fight starts toned down and never goes below that start:

- **Starting pace**: a titan fight is sized for 70% of your speed (30 to 70 wpm), a Superbosses' windows for 80% of it (45 to 90 wpm, Casual to Normal; they're tuned for Art at about 200).
- **Level** 0 to 1, shown as Pace 1 to 6 of 6 in the team list. Every 5 s it reads your last 20 s: no hits, 95% accuracy or better and 10% faster than the pace asks raises it 0.07; one hit or none otherwise creeps it up 0.012 (the pace rises over time); 2 or more hits, accuracy under 86% or integrity under 35% eases it back 0.05, never under 0.
- **What it changes**: the pace multiplier is 1 + 0.8 x level (up to 1.8). Boss Rush: the attack gap, the wind-up window, the counter words, the typo cost and the word difficulty all come from `RushDirector.knobs` at the faster speed (never the HP). Superboss: every window, gap and word difficulty reads `SuperData.tuneLive`, whose speed is the starting pace times the multiplier (at most 180).
- In the balance runs the titans averaged Pace 2 to 4 (peaks 4 to 6); the Superbosses Pace 1 to 2, since their bot takes more hits.

## Teamwork

- **Block words**: one more for every 3 operators past the first (4 operators +1, 7 +2). Alone, a Boss Rush wind-up has one counter word fewer (at least one) and both engines give 10% less time per letter. In the Superboss a longer block shows `SQUAD BLOCK` in the word line, and the helpers line up beside your bot with a strand of light each before it lands (RAID.md).
- **The helpers' bots** take part (RAID.md, 3 Dec 2026): the boss turns on them, they dodge, get knocked back and fly home, and they face off, volley and team up with your bot. Your bot keeps its own shots, blocks and the finisher.
- **Battery**: Outbreaks use your bot's World Boss battery (`js/app/battery.js`) at the World Boss rate, 30 minutes a full charge; with 3 or more operators in the fight it drains a quarter slower. A hit that reaches you costs the usual 0.5%. At 0% your bot leaves the fight ("Your battery ran out") and your damage stays. A bot under repair can't join.
- **Group kills** pay more: the pool grows 15% for each other operator who did 5% or more, up to double.

## Rewards

`REWARDS.outbreak` in `js/app/rewards-config.js`, paid when the boss goes down with you in the fight, on top of what `WPM.record({ mode: 'outbreak' })` pays for the fight's typing:

| | Small | Medium |
|---|---|---|
| Pool | 120 coins, 80 XP | 240 coins, 150 XP |

- Everyone at 5% of the damage or more gets the pool times the group bonus times their share of that damage; the top 3 by damage get 50%, 30% and 20% more. Under 5% gets no share.
- A kill where you did 5% or more counts in your **Defeated collection** (`WPM.modeData('outbreak').defeated`: kills, fastest kill, first and last date), shown on `#/outbreaks`, on your profile, and a titan's figure in My Room's case.
- The summary card: time, your damage, rank, wpm, accuracy, coins and XP, the damage ranking with each share and its coins, the group bonus, share buttons. Leaving by a link shows the same numbers in the Esc window.
- Events: `outbreak_kill` (`boss, size, ms, operators, rank, dmg`) and `outbreak_fight` (`boss, how, ms`).

## Balance

`node tools/outbreaks/balance.js 2` (2 seeds a row, the dynamic pace on, a typist at 96.5% accuracy at 60 wpm and 97.5% at 100; teammates at 0.8 of a solo each, there when you join):

| Boss | wpm | Alone | +3, all from full HP | Joining 3 at 50% |
|---|---|---|---|---|
| Kernel King | 60 | 11:53 | 11:00 | 5:44 |
| Kernel King | 100 | 11:39 | 11:10 | 5:32 |
| Overclocked Brute | 60 | 11:03 | 11:23 | 5:39 |
| Overclocked Brute | 100 | 12:30 | 11:17 | 5:29 |
| Kernel Hydra | 60 | 19:15 | 17:34 | 9:06 |
| Kernel Hydra | 100 | 18:04 | 18:31 | 8:33 |
| Packet Leviathan | 60 | 19:44 | 18:55 | 10:00 |
| Packet Leviathan | 100 | 21:36 | 18:24 | 9:12 |

Four who start together finish about a third faster than one alone (a small outbreak in about 8 min instead of 12, a medium one in about 13 instead of 20): each joiner adds 40% of a solo HP and the simulated operators deal 0.8 of one each. Joining a fight already halfway down takes about 4 min (small) or 7 min (medium).

## The server

`OutbreakNet` is the seam. A server would answer `list()` and `get(gid)` with the same rows, `crew(gid)` with the operators in a fight (or stream their damage), take `join`, `report` (your damage in solo HPs) and `kill`, and push `spawn`. Until then the world is the simulation plus what this browser did itself (`localStorage['wpm-outbreaks']`): your join and damage lower the bar on your map, and a kill you saw ends that outbreak in your browser, so the next one in its lane breaks out sooner there than elsewhere until the next day.

## Not in v1

- **Go with a squad**: Party's lobby and squad idea isn't in. The Open Port party finder and the player card's Invite to party still exist and now land on `#/outbreaks`.
- Party's files (`js/app/party.js`, `party3d.js`, `party-arena.js`, `js/net/party-rules.js`) stay, unlinked.

## Test hooks

`window._ob` on the Outbreak pages:

| Hook | Does |
|---|---|
| `_ob.spawn(boss, place, pop, ageMin)` | A boss breaking out now in that city with `pop` simulated operators already fighting (they came over the last 4 minutes, or `ageMin`); returns its id |
| `_ob.pop(id, n)` | Sets a test outbreak's population to n |
| `_ob.skip(ms)` | Moves the world clock forward |
| `_ob.wpm(n)` | Sizes outbreaks for n wpm in this tab |
| `_ob.list()`, `_ob.get(id)` | The live outbreaks, one outbreak |
| `_ob.clear()` | Forgets test spawns, kills, your damage and the skip |
| `_ob.state()` | The fight: engine, operators, your damage, the pace level, solo HP, max, the result |
| `_ob.level(v)` | Sets the pace level (0 to 1) |
| `_ob.begin()` | Starts a Superboss outbreak (Enter does it too) |
| `_ob.finish()` | Wins the fight now (a Superboss one types the finish phrase for you) |
| `_ob.fight()`, `_ob.plan()`, `_ob.layer()` | The engine, the Boss Rush plan, the outbreak layer |

The Boss Rush hooks (`window._rush`) work in a small outbreak's fight. On the home map, `window._map.showOb(id)` opens an outbreak's card and `OutbreakNet.test.spawn(...)` breaks one out (the banner follows within a second). `window.__sbFinCap` shortens the wait for a Superboss win's summary card.
