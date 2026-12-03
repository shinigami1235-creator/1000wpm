# Combat layer

The shared combat code for every typing fight: the combo, spells, damage and the effects and sounds that go with them. The World Boss (Syntax Error) uses it now. Boss Rush, the streamer Superboss, PvP duels and party raids are meant to use the same pieces.

## Files

| File | What it holds |
|---|---|
| `js/app/combat/bus.js` | `Combat.Bus()`, the event bus |
| `js/app/combat/spells.js` | The spell registry: data only, no three.js or sound, so a server can load it |
| `js/app/combat/combo.js` | `Combat.TIERS` and `Combat.Combo()`, the combo tracker |
| `js/app/combat/damage.js` | `Combat.Damage`, the damage model |
| `js/app/combat/engine.js` | `Combat.create()`: one fighter's combo, accuracy, offers, statuses and casts |
| `js/app/combat/bank.js` | `SfxBank`: the recorded lasers, explosions and impacts in `audio/sfx/`, played in place of the synth once loaded |
| `js/app/combat/sfx.js` | `Combat.Audio`: every tier and spell sound, made in code with Web Audio |
| `js/app/combat/fx3d.js` | `Combat.FX`: tier shots and spell effects in three.js |
| `js/app/combat/gauge.js` | `Combat.Gauge()`: the combo charge gauge under the words in every mode |
| `js/app/combat/specials.js` | `Combat.Specials`: the specials tiers, their sets and the selector's rules. No DOM |
| `js/app/combat/selector.js` | `Combat.Selector`: the specials cards, the 3-2-1 countdown and the pause flow every boss mode shares |
| `js/wordbank.js`, `js/wordbank-common.js` | `WordBank`: the words every mode types |
| `css/combat.css` | The combo readout, the charge gauge (`.cg`), spell chips and buff flags |

Load order: `bus`, `spells`, `combo`, `damage`, `engine`, `specials`, `bank`, `sfx`, `fx3d`, `inline`, `gauge`, `selector`, then the mode. `wordbank-common.js` goes before `wordbank.js`.

## Rules

- Every correctly typed word is a basic attack: its letters times the multiplier below.
- A clean word (no wrong key pressed while typing it) adds 1 to the combo.
- Combo protection (Gid, 28 Nov 2026): a typo, a wrong word or a fizzled spell drops the combo to the floor below it. The floors are 0, 10, 25, 50, 75, 100, 150, 200 and every 100 after that (`Combat.COMBO_FLOORS`, one list in combo.js). 99 goes to 75, 75 to 50, 60 to 50, 30 to 25, 12 to 10, 10 to 0, 230 to 200. One slip never throws away a long run.
- An attack that hits you and isn't blocked keeps your combo and does `Combat.HIT_KEPT_DMG` (x1.5) its damage (Art via Gid, 3 Dec 2026). With **Hits drop your combo** on in Typing options (`hitBreak`, off by default) it drops two floors instead: 99 to 50, 75 to 25, 12 to 0, and the run's score, coins and XP get `Combat.HIT_BREAK_SCORE` (x1.10) on top of the rule's. World Boss, Boss Rush and the Superboss pass `hitBreak: Combat.myHitBreak()`; parties, duels and bots leave it out and keep the two-floor drop.
- Sentinel's Unbreakable and the spells that keep the combo (quantum split, combo shield, safe mode) work as before. A Ghost's tiers come sooner but the floors stay where they are. A mode can pass its own list as `Combat.create({ floors })`; none does yet.
- `node tools/net/combo-test.js` checks these.

### Combo rules (Gid and Art, 30 Nov 2026)

Each player picks one in the typing options (`#/settings`, `js/typeopts.js`), saved per device. `Combat.RULES` and `Combat.wordClean(rule, clean, ok)` are in combo.js; a mode passes `rule` to `Combat.create` for the player's own fighter and runs each sent word through `TypeOpts.clean(clean, ok)`.

| Rule | A wrong key fixed before sending | A word sent wrong | Score, coins and XP |
|---|---|---|---|
| Forgiving (default) | costs nothing | one floor down | x0.80 to x0.95 by raw accuracy |
| Strict | one floor down when sent | one floor down | x1.00 |
| Perfect | the combo breaks to 0 on the key | 0 | x1.15 |

Forgiving is the default for every player (Gid, 1 Dec 2026); Strict and Perfect are one click away in Typing options. Accuracy counts every wrong key under all three, fixed or not, so the accuracy part of the damage and the run's accuracy stay the same. Hits you don't block follow the Hits drop your combo setting under every rule. Checked on `node tools/superboss/balance.js` against `KEEP=1` (hits keep the combo): win times within 5% on every boss and dial, and the losing bots still lose.

**Same fight length.** Forgiving's combo tiers count for less, only the part over x1: a tier's multiplier becomes `1 + (mult - 1) * soft`, with `soft` per mode in `Combat.RULE_SOFT` (combo.js), passed to `Combat.create({ soft })`. Each number was matched on its mode's tool:
- World Boss 0.55 (`node tools/net/combo-walk.js`): a raider with 95% clean words who fixes 80% of their typos holds x2.63 against Strict's x2.70 over 300 words. A sloppier typist still gains (x2.42 against x1.79 at 90%) and a cleaner one gives a little back (x2.72 against x3.26 at 97%).
- Superboss 0.15 (`INLINE=1 RULE=forgiving node tools/superboss/balance.js`; `SOFT=` tries another value): the bot fixes every typo, so Forgiving takes all of its drops away. Fast-bot win times averaged over Hydra Normal, Compiler Typemaster, Leviathan Normal, Hydra Brutal and Hydra Typemaster: Strict 123 s, Forgiving 122 s.
- Boss Rush 0.8 (`RULE=forgiving node tools/rush/sim.js`): the director adapts on its own; the strong and weak players' rushes took 8,733 s against Strict's 8,758 s in all.
- Party 0.25 (`RULE=forgiving node tools/net/party-balance.js <difficulty>`, `SOFT=` tries another value): over easy, normal and hard, 172 fights, the mean fight took 105.2 s against Strict's 106.4 s, and the teams won 34 of 36 runs against 32. The team combo counts the raw word (no wrong key at all, `raw` from NetTypist) under every rule, so one player's Forgiving eases only their own combo.

**Score.** `Combat.ruleScore(rule, acc)` scales the run's score, coins and XP (`scoreK` in `WPM.record`, the run score in Boss Rush). Forgiving's share rises with raw accuracy, every wrong key counted even when fixed: x0.80 at 90% or below, easing up (smoothstep) to x0.95 at 100%, so a flawless Forgiving run lands just under Strict.

| Raw accuracy | 90% or less | 93% | 95% | 97% | 98% | 100% |
|---|---|---|---|---|---|---|
| Forgiving | x0.80 | x0.83 | x0.875 | x0.92 | x0.93 | x0.95 |

Worked examples: a Boss Rush run worth 10,000 scores 8,750 on Forgiving at 95%, 9,500 on Forgiving at 100%, 10,000 on Strict and 11,500 on Perfect. A World Boss session that would pay 120 coins pays 96 on Forgiving at 88%. The results card says it in one line, for example "Forgiving at 95% accuracy: score, coins and XP x0.88".

**Ranking.** Each rule ranks on its own: the World Boss and Boss Rush boards have a Forgiving, Strict and Perfect switch and open on your own rule, and every saved run keeps `rule` (runs saved before 1 Dec 2026 count as Strict). The server boards will split the same way.

Duels always play Strict, whatever either player picked: both sides type the same words for each other's HP and the rating moves with the result, so one rule for both is the only fair way. `duel-rules.js` never passes a rule. Party is co-op, so each player keeps their own: `players[i].rule` in `PartyRules.run`, which builds their engine and NetTypist with it (bots play Strict).

Art's combo levels (25 Nov 2026). Each has its own colour, which runs through the shot, the combo box, the word block and the charge gauge; reaching one shows "<NAME> PROTOCOL ACTIVATED".

| Tier | From combo | Name | Colour | Shot | Damage |
|---|---|---|---|---|---|
| 0 | 0 | Bolt | theme | Bolt | x1 |
| 1 | 10 | Pulse | green `#2fe07a` | Charged bolt | x1.5 |
| 2 | 25 | Surge | blue `#38b6ff` | Twin beam | x2 |
| 3 | 50 | Overdrive | purple `#a35bff` | Rail shot, with screen shake | x3 |
| 4 | 100 | Meltdown | gold `#ffb020` | Overload: a rail shot wrapped in a spiral, with a shock ring | x5 |
| 5 | 200 | Zero Limit | red `#ff4d5e` | Overload for now; its own distortion wave is still to come | x8 |

### The charge gauge

Gid, 28 Nov 2026: the combo bar under the words is a charge gauge (`Combat.Gauge`, `js/app/combat/gauge.js`, styles `.cg` in `css/combat.css`). The World Boss, Boss Rush, Superboss, party runs and duels (Clash) show it under your words; party and duels add your combo number and multiplier at its left end, since they have no combo box.

- One segmented bar with an equal share for each level, so 10 to 25 reads as clearly as 100 to 200. A diamond marks each level with its number, name and multiplier under it; the 75 and 150 floors are notches.
- The fill takes your level's colour and glows brighter as it charges toward the next level. The stretch you're charging is outlined in the next level's colour, and that level's diamond breathes once you're 70% of the way there.
- Reaching a level sweeps light across the bar, bursts its diamond and pops its name. At Zero Limit the bar is full and pulses.
- A typo or a hit drains the lost part in red down to the floor it landed on, jolts the bar (harder for a hit) and shows "Floor 75" at the head for a second and a half.
- Reduce flashing (on unless turned off) and the OS reduced-motion setting calm it: a softer flare, no tick on each word, and a drop jolts the bar at most twice a second.
- It sits below the words and takes no space from them; nothing in it moves outside its own box but the soft glow. The only running animations are a shimmer and the breathing diamond, both opacity and transform, so they cost no layout or paint.
- `tools/bots/gauge.html?c=0,24,99` shows gauges on their own; `gaugeLab.make(label)` adds one to drive by hand.

```js
const g = Combat.Gauge(host, { tiers, floors, readout });   // tiers: the fighter's own (a Ghost's come sooner)
g.set(combo, reason)   // 'word', 'typo', 'wrong', 'fizzle', 'hurt' (a hit), 'reset' (a new round: no drain)
g.dispose()
```

Damage multiplier for a word = tier x accuracy x speed x buffs, capped at 20 (x6 over the old top tier of x2.5, kept in proportion for x8).

Specials (1 Dec 2026), checked against the numbers before them, none of the HP scales moved:
- Superboss (`tools/superboss/balance.js`, the bot picking a card at random, against the inline spells the streamer page had): dial-speed wins took 2% less time on average over the 12 boss and dial pairs (Typemaster: Hydra 85 s to 82 s, Compiler 173 to 161, Leviathan 134 to 122; Casual 158/197/181 to 152/206/160), and the win rates of the bots at 70% speed stayed where they were (Hydra Typemaster 4 of 6 to 3 of 6, the rest 0).
- Boss Rush (`tools/rush/sim.js`): mean fight 45.8 s before, 45.6 s after; 160 won and 33 lost before, 154 and 35 after; every director check passes.
- World Boss: casting at 100 resets the combo, so a raider's mean combo multiplier over a session drops (`node tools/net/combo-walk.js`, last table): x2.24 to x2.06 at 93% clean words over 300 words, x5.36 to x2.29 at 99% over 600. That is the cap on fast typists Gid asked for: the best typists lose the most. The raid's length is set by the simulated raiders, whose damage doesn't use the tiers, so `HP_SCALE.boss` stays at 2.6. With real raiders who all cast every 100, a server would want it nearer 2.0.

Boss HP in each mode is multiplied by `Combat.HP_SCALE` to keep fights as long as before: World Boss x2.6 (2,600,000 HP), Boss Rush x1.3, Superboss x1.5, party x1. When the combo floors came in (28 Nov 2026) the Superboss went from x1.1 to x1.5, matched with `tools/superboss/balance.js` (dial-speed wins 185 s before and after, 146 s and 143 s with `INLINE=1`). Party and Boss Rush moved 3% or less on their tools and stayed. The World Boss has no fight tool: `node tools/net/combo-walk.js` gives the floors 1.6x to 2.1x the combo damage of the old tier rule over a 300 to 600 word session at 93% to 97% clean words, so it went from x1.5 to x2.6. Duels keep their own x3.5 cap; with the floors the faster typist's win rate didn't go up (`tools/net/balance.js`).

- Accuracy: `0.6 + 0.4 * acc^4` over the last 60 keys. 100% gives x1, 95% x0.93, 90% x0.86, 80% x0.76.
- Speed: from x1 at 40 wpm to x1.3 at 180 wpm or faster, measured on the word itself.
- Buffs: hyper thread x2, root access x2.

CTRL perks (`js/app/combat/perks.js`, CTRL.md) add a perk part to the multiplier, still under the cap of 6. Only boss modes pass them to `Combat.create` (World Boss, Boss Rush, Party); duels and the Superboss don't. `node tools/net/perks-test.js` checks them.

The mode applies its own multipliers after these. The world boss adds the weak point, crits and the damage-halved debuff.

## Specials (Gid, 30 Nov 2026)

The World Boss, the Superboss and Boss Rush no longer put spell words into your line. Reaching combo 10, 25, 50, 75 or 100 pauses the typing safely and shows that tier's specials as cards: a name, one line of what it does, its damage and a small moving drawing. Type a name to cast it. Then 3, 2, 1, GO and the fight goes on, and the special goes off on GO. Duels keep the spell offers below; a pause there would hand one side a free breather. Party runs keep them too.

| Tier | Combo | Colour | Specials |
|---|---|---|---|
| Pulse | 10 | green | data spike, safe mode, binary rain, echo pulse, cryo lock |
| Surge | 25 | blue | electro storm, glitch blade, packet storm, neon nova, hyper thread, system purge |
| Overdrive | 50 | purple | void sphere, kernel panic, root access, quantum split, combo shield (today's epic spells, until the 50 set is built) |
| Critical | 75 | orange | void sphere, kernel panic, root access, quantum split, frenzy mode (the same, until the 75 set is built) |
| Meltdown | 100 | gold | the cutscenes in `js/app/combat/cine/` (`Cine.list()`); until those load, Zero Day |

- A tier shows its whole set when it has 5 or fewer, or 5 of them at random, kept in set order. The Superboss leaves binary rain out (Art has no HP to heal there), so its Pulse shows 4. A buff that's already running isn't offered again.
- Each tier looks and sounds a step bigger than the one below: Surge and up cast with a column of light at you, a ring of glyphs, a light pulse and, on the first hit, an anamorphic streak, a shake and a short hitstop (no dimming or white flash pairs: the review video's flash check caught a strobe there) (`fx.cast(..., { effect: { tier } })`); every pick plays a sting that grows with the tier (`sfx.play('sting', tierIndex)`) and a cast layer under the special's own sound (`tierCast`).
- Every special has its own shape and motion, so no two end alike (Gid, 1 Dec 2026: too many ended as a glowing ring). Pulse: data spike is crystal spikes, safe mode a wall of hex plates in front of you (held as three small plates), binary rain falls from a cloud of code, echo pulse a bar graph of your last eight words that fires as a volley, cryo lock a cage of ice bars. Surge: electro storm a storm cloud and lightning, Glitch Blade a blade, a crack in space and a blast, packet storm a buzzing swarm that dives in, neon nova a burst of neon blades, hyper thread a braided beam that ties you to the target, system purge a wall of scan light sweeping the field. Hits can leave their rings out (`impact(..., { noRing: true })`) and these do. Nothing draws a ring round your bot: a buff's timer is a short bar under its icon, the cast mark is a small diamond with sparks going up, and hyper thread held is speed streaks either side of the bot. Glitch Blade's blast has no rings either: the crack tears open in stepped shards of glitch. `impact(..., { noFlare: true })` leaves out the round white flash too (system purge hits with code, not a ball of light). The light pulse peaks at 140 and an impact's light at 1.6, so a hit lights the body near it without washing the whole boss in colour; the lamp reaches 22 units, flares are capped at a fifth of their distance from the camera (a cast at your bot right under the Superboss camera can't blank the screen), and Glitch Blade and Cryo Lock no longer tint the screen. In the Superboss a spell's hit glows the boss at 0.35 (0.6 on a stagger) instead of 0.6 and 1.
- The cards' drawings are as distinct: a hex wall, falling digits, a bar graph, a snowflake, a cloud and bolt, a blade, a swarm of packets with speed lines, a burst of blades, a braid, a sweep over a grid.

### Sound levels

Rendered through the boss bus's compressor (`Combat.Audio.render`), loudest 100 ms: a spell cast sits at about -19 dB. The stings climb with the tier, -22 dB (Pulse), -17 (Surge), -14 (Overdrive), -13 (Meltdown); the cast layer under a Surge special is -20; 3, 2, 1 is -21 and GO -17; the cards' key ticks -34, a rejected letter -30. Glitch Blade's own sound (`rift`: the blade, the cut, the hum climbing and the blast) is -16. Every peak is under -3 dB.

### Duels

Duels keep the spell offers and never pause. They get the new looks: Clash draws every spell with Combat.FX already, and Showdown (js/app/duel-spellfx.js) now hands data spike, glitch blade, cryo lock, electro storm, packet storm, neon nova and system purge to Combat.FX at the bots' size (`api.fx`), keeping its own wind-up, timing, camera and hit juice; each reaction of the target lands that hit's share of the damage, as before. Glitch Blade and cryo lock take the specials' timing there (Glitch Blade's slash at 1.07 s and the crack's blast at 2.4 s, so a round with it runs about 1.6 s longer); the damage and its shares don't change. Glitch Blade plays its new sound. Void sphere, kernel panic and root access are still drawn by Showdown until the 50 and 75 sets are built.

### The 100 tier

`Cine.list()` gives each cutscene's `len` (ms) and `hits` (`at` ms from its start). The cutscene plays with the fight held; its hits land on GO through the mode's ordinary cast path with no spell effect on top (`r.cineDone`). In the World Boss the first one each raider casts in a phase holds the raid (NET.md, `cine`). Until js/app/combat/cine/ has loaded, a stub stands in with Zero Day.

### The selector's rules

| Rule | What happens |
|---|---|
| Lead-in | When the combo reaches a tier the cards wait 1.2 s (`Combat.create({ selectLead })`) with a SPECIAL READY bar over the arena, so you can finish your word and look up (Art via Gid, 3 Dec 2026). The fight runs on, but nothing can hurt you: `me.hurt()` returns `{ blocked, reorient }` and each mode checks `me.reorienting()` for its own timers |
| Big attacks | The lead-in and the cards wait while the boss's big attack is winding up or landing (`Combat.create({ holdSelect })`): the face-off, the charge and the laser in the World Boss, the signature move in Boss Rush, a wind-up of 1.5 s or more (and anything the boss module holds for) in the Superboss. The point opens on its own when the hold ends |
| Time to choose | 10 seconds (`Combat.Specials.RULES.pickMs`). The bar turns red for the last 3 with a tick each second. When it runs out the pick is skipped and the combo stays |
| A typo in the cards | Costs nothing: the pause is safe. A letter that doesn't start any name shakes the cards and isn't typed; Backspace works |
| Esc | Skips. The combo stays, and Esc never opens the page's pause menu while the cards are up |
| The countdown | 3, 2, 1 at 0.7 s each, then GO; the fight and your special start on GO. It runs after a skip too |
| No dodging | The pause can't be used to get out of an attack. In the Superboss and Boss Rush the whole fight's clock stops, so everything keeps the time it had left. In the World Boss only your own clock stops: every attack still coming at you gets the length of your pause added (`grace`), a lock-on at you waits with you, and a charged punch that lands on the raid while you choose lands on you after the countdown, as late as it was into your pause |
| Your buffs | Timed buffs and debuffs stop with you (`me.shift(ms)`) |
| At 100 | Casting a 100 special plays its cutscene and puts the combo back to 0. Skipping it keeps the combo, and every 25 after (125, 150 ...) offers the 100 set again |
| World Boss | Only you are paused; the raid fights on. Only a 100 cutscene pauses the whole raid, once per player per phase (see NET.md, `cine`) |

### Engine and page API

```js
const me = Combat.create({ select: true, ... })    // tiers open the selector instead of spell words
me.on('select', ev)        // { combo, tier, index (1..5), name, color, cine, spells, cards: [{ id, name, line, dmg, color }] }
me.pick(word, { shield })  // the special's cast result (as me.cast), or null if it isn't on the cards; no fizzle
me.skip(reason)            // 'skip' | 'time'; the combo stays
me.selection()             // the open choice or null
me.on('selectEnd', e)      // { reason: 'pick' | 'skip' | 'time', spell, tier }
me.debug.select(n)         // opens the cards for combo n
me.debug.special(id)       // casts a special as if picked from its tier, with no pause

// the whole pause, the same in every mode (selector.js)
Combat.Selector.flow({ me, host, pause(on, info), cast(result), cine(result), sfx, note, shield })
```

A pick's result carries `tier`, the effect with `tier` in it (so the effects dress it up) and the sounds to play: `sound` for the cast and `strike` for each hit. A spell can have a `sel: { hits, cast, strike }` in spells.js that the boss modes use in place of its own hits and sounds, so they can be tuned without moving duels or party runs. Glitch Blade uses it.

Test hooks: `_wb.select(n)`, `_sb.select(n)`, `_rush.select(n)` open the cards; `.spx().type('data spike')` picks; `.special(id)` casts one with no pause.

## Spells

At combo 10, 25, 50 and then every 25, two or three spell words are offered (two at combo 10). The offer lasts 15 seconds. Typing one in full with no typo casts it, and the rest of the offer goes. A typo while typing it makes it fizzle: the offer stays and the combo drops a floor like any typo. A new combo point replaces an open offer. One spell in each offer is from the highest rarity unlocked, and the words in one offer start with different letters.

| Spell | Rarity | What it does |
|---|---|---|
| data spike | Common (10) | Three crystal spikes burst up under the target. 3 x 22 |
| safe mode | Common | A hex shield around you stops the next attack that would hit you |
| binary rain | Common | Heals you: zeros and ones rain down on you and restore a fifth of your HP (30 HP in a duel). Not offered in Superboss, where the streamer has no HP. |
| echo pulse | Common | Rings carry the damage of your last 8 words to the target again |
| glitch blade | Common | One huge glitching slash, 70, triple against a firewall. As a Surge special (30 Nov 2026): a violet blade builds itself out of pixel blocks beside the target and swings through it, 50, and the cut stays behind as a crack in space (black inside, edges in pixel blocks, the colours split red and cyan, tears across it) that hums, widens, draws in and blows up, 170. Both hits triple against a firewall |
| cryo lock | Common | An ice cage holds the target. The attack winding up gets 5 more seconds for you to block it. 30 |
| electro storm | Rare (25) | A storm cloud forms over the target and lightning strikes it 7 times. 7 x 22 |
| hyper thread | Rare | Your attacks deal double damage for 8 seconds |
| packet storm | Rare | 16 packets circle the target and dive in, 16 x 9, and every packet thrown at you goes back |
| neon nova | Rare | A neon blast bursts out of the target, 180, and destroys every bug |
| system purge | Rare | A scan sweeps the field, 90, clears your damage-halved debuff and keeps it off for 6 seconds |
| void sphere | Epic (50) | A black orb grows into a black hole that pulls matter and blocks in, then collapses. 6 x 12, then 340 |
| kernel panic | Epic | The target freezes for 4 seconds, its attacks miss you and your next 6 hits crit. 80 |
| root access | Epic | Opens a weak point for 6 seconds: x2 damage that goes through shields. 40 |
| quantum split | Epic | Two copies of you take your next 2 typos, so the combo stays |
| zero day | Ultimate (100) | The screen goes dark and a lance of code splits the target. 1500, through shields |

Spell damage is the power in the table times the caster's accuracy multiplier and buffs. It doesn't use the combo tier, since the combo already paid for the offer.

## Engine API

```js
const me = Combat.create({
  rng,          // optional, () => 0..1, for repeatable offers
  offerMs,      // how long an offer stays, default 15000
  offerAt,      // n => bool, which combo points open an offer
  offerSize,    // n => 2 | 3
  spells,       // optional list of spell ids this mode allows
  now,          // optional clock, default performance.now
  rule,         // 'forgiving' | 'strict' | 'perfect', strict if left out (Combat.myRule() for the player's own fighter)
  soft,         // how much of a combo tier's multiplier over x1 counts, Combat.ruleSoft(mode, rule), default 1
});

me.key(ok)                                   // every key press, for accuracy
me.word({ letters, clean, ms, useCrit })      // a word that hit -> { amount, mult, parts, tier, combo, pierce, crit }
                                              // letters 0 counts it toward the combo with no damage (a block word)
me.miss(reason)                               // a wrong word -> one floor down unless quantum split saves it
me.hurt(kind)                                 // an attack reached the player -> { blocked } (safe mode, kernel panic) or two floors down
me.cast(text, { clean, shield })              // null if text isn't an offered spell, { fizzled, spell } on a typo,
                                              // or { spell, hits: [{ at, power, amount, mult }], total, effect, pierce, combo }
me.matchOffer(prefix)                         // the offered spell whose word starts with prefix
me.tick()                                     // ends statuses and offers on time; call it a few times a second
me.state()                                    // { combo, best, tier, name, mult, next, progress, acc, offer, statuses }
me.status(name), me.consume(name), me.statuses(), me.offer(), me.closeOffer(reason), me.reset()
me.debug.setCombo(n), me.debug.offer(ids)
```

The engine never sends damage. It returns numbers and the mode decides where they go. For a spell, the mode runs `hits[i].amount` at `hits[i].at` ms after the cast, so the damage lands when the effect strikes.

### Events

`me.on(name, fn)` returns an unsubscribe function. `me.on('*', (name, payload) => ...)` hears everything.

| Event | Payload |
|---|---|
| `hit` | `{ kind: 'word', letters, amount, mult, tier, combo }` |
| `combo` | `combo, best, tier, name, mult, next, progress, from, reason` (`word`, `typo`, `wrong`, `fizzle`, `hurt`, `cast`) |
| `tierUp` / `tierDown` | `{ tier, name, combo }` |
| `spellOffer` | `{ combo, at, until, spells: [spell objects] }` |
| `offerEnd` | `{ reason: 'cast' \| 'time' \| ... }` |
| `spellCast` | the cast result above |
| `fizzle` | `{ spell }` |
| `miss` | `{ reason, combo, from, tier }` after a typo, a wrong word or an unblocked hit |
| `ward` | safe mode stopped an attack |
| `guard` | quantum split kept the combo |
| `status` | `{ name, on, until, charges, mult, pierce }` |

### Statuses

Spells start these on the caster. A mode reads them with `me.status(name)`.

| Status | From | Meaning for the mode |
|---|---|---|
| `ward` | safe mode | `hurt()` uses it up and returns blocked |
| `hyper` | hyper thread | already in the word multiplier |
| `root` | root access | already in the multiplier, and `pierce` is true: skip the shield |
| `split` | quantum split | `miss()` uses a charge instead of dropping a tier |
| `purge` | system purge | the mode keeps its debuffs off |
| `crits` | kernel panic | the next 6 words return `crit: true` |
| `stunned-target` | kernel panic | `hurt()` returns blocked |
| `frozen-target` | cryo lock | the mode gives the player extra time on the target's next attack |

### Spell data

```js
Combat.SPELLS()          // every spell
Combat.spell(id)         // { id, word, rarity, label, text, color, hits, plan?, strike, effect }
Combat.spellByWord(word)
Combat.hitsFor(spell, { recent })
Combat.registerSpell({ id, word, rarity, label, text, color, hits, strike, effect })
```

`effect` keys a mode may act on: `status`, `ms`, `charges`, `mult`, `pierce`, `debuff` (`freeze`, `stun`), `crits`, `vsShield`, `clearAdds`, `returnShots`, `cleanse`, `echo`, `break`. A new spell with no effect in `fx3d.js` still casts and deals damage; it just has no visual until one is added under its id.

## Effects

```js
const fx = Combat.FX.create(THREE, scene, camera, {
  glowTex, calm, reduce,
  pixelHeight: () => renderer.domElement.height,
  juice: { shake(k), stop(ms), glitch(k, secs), dim(k, secs), tint(hex, k), canFlash() },
});
fx.shot(tier, from, to(out), onLand, { color })   // basic attack for tiers 1 to 4
fx.cast(spellId, { caster, target, hits, effect })
fx.aura(name, on, { caster, target })              // 'ward' | 'hyper' | 'split' | 'root'
fx.event('ward' | 'guard')
fx.update(dt)                                       // every frame, with the hitstop-slowed dt
fx.clear(), fx.dispose(), fx.info()
```

Since 28 Nov 2026 every spell is told in five beats: a cast circle under you (`sigil`), the cast, travel (`comet`), a layered hit (`impact`: white core, coloured bloom, sparks, embers, smoke, a shockwave, a light pulse and a burn on the floor when it lands low) and the aftermath. The pieces are pooled: 360 smoke puffs, 28 floor burns in two instanced meshes, 64 lit crystals (data spike, cryo lock) and one point light that the biggest current hit borrows (`lights: false` leaves it out). A device whose frames run over 34 ms gets thinner smoke and burns. Every cast sound has a wind-up, a body and a room tail; Combo shield and Frenzy mode have their own. `tools/bots/spells.html` frames each spell like the World Boss and steps time by hand: `spellLab.shoot(id, [t...])`, `spellLab.bench()` (CPU per update), `spellLab.renderBench()`.

`caster` and `target` are adapters, so an effect can be aimed at a boss or at another player:

```js
caster = { pos(out) }                               // where the spell starts
target = {
  size,                                             // about 6 for the world boss, 1 for a player figure; effects scale with it
  pos(out), top(out), base(out),                    // centre, highest point, floor under it
  react(kind, power, extra),                        // flinch, stagger, flash, break, stun (ms), freeze (ms), pull (power, point)
}
```

Everything is pooled: one instanced mesh of up to 1600 glowing boxes rebuilt every frame (lines, prisms, panels, rings), one point cloud of 2600 particles with a glyph atlas (dot, 0, 1, packet box, #, {, star, hex), 24 flares, 3 fresnel shells and one black hole mesh. Nothing is created per cast except small vectors.

## Sounds

```js
const sfx = Combat.Audio.create({ ctx: () => audioContext, out: () => node, on: () => true });
sfx.play('shot1' ... 'shot4' | 'tierUp' (tier) | 'offer' | 'break' | 'fizzle' | 'ward' | 'guard' | spellId | strike name)
Combat.Audio.render(name, arg, secs)   // offline render, for loudness checks
```

Strike names (the sound each spell hit makes): crack, tick, pulse, slice, ice, zap, blip, boom, sweep, thrum, crash, lock, ultimate.

The shots, hits, explosions and boss impacts play recorded sounds from `audio/sfx/` (`js/app/combat/bank.js`): lasers and impacts from Kenney's CC0 Sci-Fi Sounds and blasts from Earshot renders, built by `tools/sfx/bank.py`. Each name is a recipe of layers (set, gain, pitch range, delay) and picks a different take each time. Until the files have loaded (the fight pages fetch them on mount, about 230 KB), and for names with no recipe (casts, tier-up, chimes), the synth plays. `SfxBank.render(name)` renders a recipe offline; the gains were set so each recipe matches its synth's loudness, the big blasts 2 dB over. The world boss passes `BossAudio.out()`, so these go through the boss's effects bus and compressor under the music, and epic and ultimate casts duck the music.

## Word bank

```js
WordBank.pick({ count, difficulty, theme, minLen, maxLen, avoidFirstLetters, distinctFirst, seed, rng, exclude, withMeta })
WordBank.stream(opts)  // { next(n), set(opts) }
WordBank.meta(text)    // { len, rare, reach, shift, score 1..10 }
WordBank.list(theme), WordBank.counts(), WordBank.THEMES
```

- `difficulty`: a number (entries within 1 of it) or `[lo, hi]`.
- `theme`: `band1` to `band5` (common English by frequency), `common`, `long`, `hard`, `cyber`, `keyboards`, `gaming`, `nature`, `food`, `space`, `city`, `music`, `science`, `mythic`, `verbs`, `phrases`, `punctuation`, `numbers`, `quotes`, or the groups `mix` (common plus every word pack), `any` (adds long and hard) and `drills` (punctuation and numbers). An array draws a theme first for each pick, so small packs show up as often as big ones.
- `seed` or `rng` makes the pick repeatable. The world boss seeds attack words from the fight so every raider sees the same ones. Unseeded picks avoid the last 400 entries handed out.
- The score weighs length, rare letters (q, z, x, j, k, v), same-finger and top-to-bottom row reaches on QWERTY, long one-hand runs, Shift, symbols and digits.

`basic` is 200 everyday words chosen by hand from the first band (1 Dec 2026): the short function words (a, I, is, as, has, us, am) and the verbs, nouns and adjectives a typist meets every day, in our own frequency order. It's the default pool for every fight stack and the typing test (Art, 30 Nov 2026). `MISSING` in wordbank.js adds the common words the generated bands drop to the band of their frequency; of the words `build_common.py` blocks as violent, fight, war, soldier, die, dead and death come back since a school reading list has them, while kill, gun and blood stay out for the young players. Word effects skip words under 3 letters. Each fight mode draws its own line through `TypeOpts.pick(mode, opts)`, which uses the lists the player turned on in the typing options and splits phrases and drills into their words. Attack words, counter words, spells and boss phrases keep their own themes, so a seeded attack word stays the same for every raider.

Counts: 200 basic words, 8000 common words in five bands (1000, 1500, 2000, 2000, 1500), 900 more long words, 294 hard spelling words, 11 themed packs of 173 to 240 words, 201 phrases, 91 punctuation drills, 81 number drills and 95 sentences written for this site.

`tools/wordbank/build_common.py` regenerates the bands from wordfreq. It keeps lower-case dictionary words only and drops names, places, brands, slurs, swear words and sexual, violent and drug terms. `tools/wordbank/check_bank.py` counts every theme and fails if a blocked word appears anywhere in the bank.

## Word effects (Gid, 30 Nov 2026)

`WordFX` (`js/app/combat/wordfx.js`) puts an effect on a word ahead in your own line. The word itself never changes. An effect lands when its word is 3 or 4 words ahead and holds still until you've sent it; Vanishing is the one that moves, fading the letters you haven't typed once you start the word. Typed clean (under your combo rule), an effect word deals bonus damage. `WordFlow.render({ fx })` draws them and `css/typeopts.css` styles them.

| Effect | Look | Bonus |
|---|---|---|
| Crossed out | a red line through it | +20% |
| Drift | it sways off the line | +20% |
| Fog | blurred behind haze | +30% |
| Flicker | fades in and out, under 2 dips a second, never below 40% | +30% |
| Scrambled | lands as glyphs that turn into the letters, done before it's 2 words away | +30% |
| Redacted | a black bar until it's the next word | +40% |
| Mirrored | reads backwards | +50% |
| Upside down | flipped top to bottom | +50% |
| Vanishing | a dotted line under it ahead, then it fades as you type it | +60% |
| Sliced | a red cut line across it ahead at the swing's angle; on the word you're on the cut half slides off (top or bottom, or left or right), each letter whole again as you type it | +40% top or bottom, +60% left or right |
| Knocked out | a small blade over one letter ahead; on the word you're on that letter is a red slot. Only a letter that leaves one word in the word bank fitting the gap is picked, never the first, so "th_t" can only be "that"; a wrong key shows in the slot, not the answer | +50% |

- Sliced and Knocked out are Sovereign Protocol's (Gid, 2 Dec 2026): only its sword swings (`burst('slice', n, base, { cut: 'v' | 'h' })`, a downward swing or a sweep) and its portal blades (`burst('gap', n, base)`) bring them, never the random rolls (`boss: true` in TypeOpts.FX). `_sb.wfx(id, n, cut)` brings them in any Superboss fight for tests and clips.
- How often: 1 word in 25 by default (Typing options: 1 in 40, 25 or 15), never two within 5 words, never on the word you're on or the next two, never on a lit word. A word lit for a special after its effect landed loses the effect.
- Boss moves bring bursts of 2 or 3 words, at least 12 s apart. World Boss: the scan line fogs, the code rain scrambles, the memory grab makes words vanish, the segfault makes them drift, the kernel laser flickers them and the overflow punch redacts them; each phase leans the random ones (Corrupted: crossed out and flicker, Memory leak: vanishing and fog, Kernel exposed: scrambled and redacted, Kernel panic: flicker, redacted and scrambled). Superboss: the Hydra's breath fogs, the Compiler's overflow scrambles, its laser flickers and its bomb crosses out, the Leviathan's breach fogs and its sweep makes words drift. Boss Rush: each boss's wind-up brings its own (the Jackpot and the Announcer flicker, Siege and the Brute drift, the Warden fogs, the Colossus, Half-Compiled and Syntax Error scramble, the Kernel King redacts, the Press crosses out).
- Each landing plays a short quiet sound (`TypeOpts.fxSound`): a hiss for fog, a pen scratch for crossed out, chirps for the glitch ones, a rising tone for the flips and drift, a shimmer for vanishing. A burst plays one.
- Reduce flashing turns Flicker into a slow fade, and reduced motion holds Drift still at a tilt and drops the landing ring.
- Party places them on the rules side (`players[i].fx` in, `state().players[i].fx` out, seeded per player) so a server checks the bonus the same way: 1 word in your chosen rate, at least 5 apart, landing 3 or 4 ahead, off lit words, and each boss attack brings 2 words of its fight's effect at most every 12 s (hydra fog, swarm flicker, snake drift, golem crossed out, twins mirrored). Bots get none.
- Duels have none.

## World boss wiring

- `boss.js` makes one engine for the player, feeds it every key and word, sends `mult`, `tier`, `pierce` and `color` with each word through `WorldBossNet.sendDamage`, and runs spell hits with `{ kind: 'spell', spell }`.
- `boss-net.js` multiplies word damage by `mult` (clamped to 0.5 to 8 in the demo), skips the shield on `pierce`, and accepts `grace` on `sendBlock` for cryo lock. A real server must not trust `mult`: it should rebuild it from the player's own key stream, combo and casts, using the same `Combat` files.
- `boss3d.js` creates `Combat.FX` inside the boss scene, routes tier shots and spells through it and handles the reactions: flinch (each of your hits jolts it into a short reel and pushes it back), stagger (a blocked attack breaks off its wind-up, drops the telegraph and the blow, and throws it into the reel), flash, the phase-break pose (thrown back, arms flung out, blocks flying), the kernel panic stun (frozen, blue, flickering eyes), the cryo freeze (icy and slowed) and the void pull (blocks torn toward the black hole, then back into place). Every block attack also zooms the camera in over its last 0.7 s and steps the boss toward it, a finished set of words (`setHit`) reels it and dashes it to a new spot, and at 50% and 25% boss.js plays the phase-break pose with the music cut while the armour plates fly off, then the roar 1.2 s later. Attack poses have `<pose>_body` twins (torso bones only, marked `_only` so BossKit's `mix()` leaves the arms alone) that lead the arm by 0.08 s and overshoot 20% on the follow-through. These follow Gid's Typing of the Dead footage (claude/10000wpm-boss-feel-plan.md in the Websites project).
- `boss-rules.js` picks attack words from the word bank (common plus cyber, difficulty rising by phase) with the attack's seeded rng, so each attack's words still start with different letters and match on every client.

## Using it in a new mode

1. `const me = Combat.create({ spells: [...] })` for each fighter.
2. On each key, `me.key(ok)`. On each finished word, `me.word(...)` or `me.miss()`, and send `amount` (or letters with `mult`) to your target.
3. Show `me.offer()` as typing targets. When one is typed, `me.cast(word, { clean })`, run its `hits` on timers and pass them to `fx.cast`.
4. When the other side attacks, `me.hurt()` first.
5. For PvP, the target adapter is the opponent's figure and the hits go to their HP. `js/net/duel-rules.js` does this for the duels: `ward` blocks the next shot or spell, `stun` locks the other side's keys for a moment and `freeze` halves their word damage. NET.md has the PvP numbers and how a server checks them.

## Lit words in every boss mode (Gid, 27 Nov 2026)

A special never changes or adds a word. It lights up words already in your line, at least two ahead of the one you're on, in its colour with a short label (BLOCK, COVER, HEAL KITE, WEAK POINT, a spell's name) and a timer. Typing the lit words right in time does the thing; a typo on one fails it.

- World Boss (boss.js `place`): attacks are seen 20 s ahead, so a block can light a word you'll reach about as it opens. Typed early it waits armed and fires when the attack opens. An attack you can't reach is spared. Lit words still deal their normal damage.
- Boss Rush and the Superboss: `InlineLine` (js/app/combat/inline.js) lights stack words; `RushFight.fire(id, text)` and the Superboss's `fireLit` run the special when its last lit word is typed. The Hydra's stack words each belong to a head, in its colour.
- Party: `PartyRules.run({ lit: ['me'] })` lights the player's stream words on the rules side (`players[i].marks`), so a server checks them the same way. Bots still type extras by name.
- Spells are earned into the line from the combo in every mode.
- Checks: `INLINE=1 node tools/superboss/balance.js`; test/nochange.py counts words that changed after showing (0 in every mode, 27 Nov).

## 100-combo cutscenes (`js/app/combat/cine/`)

Gid, 30 Nov 2026: "The 100th is the most special." A special cast at combo 100 plays as an 8 to 14 s cutscene in the fight's own scene, with its own camera, effects and music, then the fight carries on where it stopped.

| File | What it holds |
|---|---|
| `cine.js` | `Cine`: the registry and the player (stage, camera shots, grade pass, faces, flash gate) |
| `kit.js` | `CineKit`: pooled effects for one cutscene (particles, streaks, flares, rings, Poly Haven rocks, ice crystals, shield domes, a sky dome), disposed when it ends |
| `score.js` | `CineScore`: each cutscene's music and sound, made in code, through one bus with a reverb, a glue compressor and a limiter (peaks about -2.7 dBFS offline) |
| `doom.js`, `meteor.js` (Satellite Strike; the id stays `meteor`), `iceage.js`, `zeroday.js`, `forkbomb.js` | the specials |

```js
Cine.register(id, { name, word, tier: 100, power, hits: [{ at, power }], len, score, run(ctx, S) })
Cine.list()            // [{ id, name, word, power, hits, len }]
Cine.play(id, ctx)     // Promise, resolves when it has ended and the camera, lights and HUD are back
Cine.active(), Cine.on(fn)   // fn('start' | 'end', id)
```

`ctx` comes from the mode's scene: `BossScene` (World Boss), `SuperScene` and `RushScene` each have `cineCtx()`. While a cutscene plays the scene's own clock stops (the boss, the bots and any spell in flight hold still) and the cutscene moves the camera and draws just before each frame. In the World Boss the raid steps out of the boss's reach for it and goes back to its posts after. The caller lands the damage at `hits[i].at`, like spell hits, and holds the rules: pass `ctx.pauseGame(on)` (the page's game-guard pause in Superboss and Boss Rush). The World Boss has no pause yet: its attack timers and the battery idle clock need to hold while `Cine.active()`.

Only cutscenes registered with `ready: true` reach the game's 100 tier (Gid approves each one; Doom and Satellite Strike on 2 Dec 2026). The others stay in the lab and the recorder. `tools/cine/ingame_test.py wb|sb|rush out/` opens a mode, reaches 100, types the word and checks the fight carries on.

Reduce flashing (the default) keeps every flash coloured and under half brightness, two a second at most; reduced motion cuts instead of gliding and keeps the shake at 15%. `tools/cine/index.html` plays them in the game; `tools/cine/stills.py doom=0.7,2.6 out/` renders stills on a held clock; `tools/cine/render_music.py doom 13 out.mp3` renders a cue.
