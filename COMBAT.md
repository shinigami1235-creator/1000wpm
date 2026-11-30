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
| `js/wordbank.js`, `js/wordbank-common.js` | `WordBank`: the words every mode types |
| `css/combat.css` | The combo readout, the charge gauge (`.cg`), spell chips and buff flags |

Load order: `bus`, `spells`, `combo`, `damage`, `engine`, `sfx`, `fx3d`, `inline`, `gauge`, then the mode. `wordbank-common.js` goes before `wordbank.js`.

## Rules

- Every correctly typed word is a basic attack: its letters times the multiplier below.
- A clean word (no wrong key pressed while typing it) adds 1 to the combo.
- Combo protection (Gid, 28 Nov 2026): a typo, a wrong word or a fizzled spell drops the combo to the floor below it. The floors are 0, 10, 25, 50, 75, 100, 150, 200 and every 100 after that (`Combat.COMBO_FLOORS`, one list in combo.js). 99 goes to 75, 75 to 50, 60 to 50, 30 to 25, 12 to 10, 10 to 0, 230 to 200. One slip never throws away a long run.
- An attack that hits you and isn't blocked drops it two floors: 99 to 50, 75 to 25, 12 to 0.
- Sentinel's Unbreakable and the spells that keep the combo (quantum split, combo shield, safe mode) work as before. A Ghost's tiers come sooner but the floors stay where they are. A mode can pass its own list as `Combat.create({ floors })`; none does yet.
- `node tools/net/combo-test.js` checks these.

### Combo rules (Gid and Art, 30 Nov 2026)

Each player picks one in the typing options (`#/settings`, `js/typeopts.js`), saved per device. `Combat.RULES` and `Combat.wordClean(rule, clean, ok)` are in combo.js; a mode passes `rule` to `Combat.create` for the player's own fighter and runs each sent word through `TypeOpts.clean(clean, ok)`.

| Rule | A wrong key fixed before sending | A word sent wrong | Score, coins and XP |
|---|---|---|---|
| Forgiving (default) | costs nothing | one floor down | x0.80 to x0.95 by raw accuracy |
| Strict | one floor down when sent | one floor down | x1.00 |
| Perfect | the combo breaks to 0 on the key | 0 | x1.15 |

Forgiving is the default for every player (Gid, 1 Dec 2026); Strict and Perfect are one click away in Typing options. Accuracy counts every wrong key under all three, fixed or not, so the accuracy part of the damage and the run's accuracy stay the same. Hits you don't block drop two floors under every rule.

**Same fight length.** Forgiving's combo tiers count for less, only the part over x1: a tier's multiplier becomes `1 + (mult - 1) * soft`, with `soft` per mode in `Combat.RULE_SOFT` (combo.js), passed to `Combat.create({ soft })`. Each number was matched on its mode's tool:
- World Boss 0.55 (`node tools/net/combo-walk.js`): a raider with 95% clean words who fixes 80% of their typos holds x2.63 against Strict's x2.70 over 300 words. A sloppier typist still gains (x2.42 against x1.79 at 90%) and a cleaner one gives a little back (x2.72 against x3.26 at 97%).
- Superboss 0.15 (`INLINE=1 RULE=forgiving node tools/superboss/balance.js`; `SOFT=` tries another value): the bot fixes every typo, so Forgiving takes all of its drops away. Fast-bot win times averaged over Hydra Normal, Compiler Typemaster, Leviathan Normal, Hydra Brutal and Hydra Typemaster: Strict 123 s, Forgiving 122 s.
- Boss Rush 0.8 (`RULE=forgiving node tools/rush/sim.js`): the director adapts on its own; the strong and weak players' rushes took 8,733 s against Strict's 8,758 s in all.

**Score.** `Combat.ruleScore(rule, acc)` scales the run's score, coins and XP (`scoreK` in `WPM.record`, the run score in Boss Rush). Forgiving's share rises with raw accuracy, every wrong key counted even when fixed: x0.80 at 90% or below, easing up (smoothstep) to x0.95 at 100%, so a flawless Forgiving run lands just under Strict.

| Raw accuracy | 90% or less | 93% | 95% | 97% | 98% | 100% |
|---|---|---|---|---|---|---|
| Forgiving | x0.80 | x0.83 | x0.875 | x0.92 | x0.93 | x0.95 |

Worked examples: a Boss Rush run worth 10,000 scores 8,750 on Forgiving at 95%, 9,500 on Forgiving at 100%, 10,000 on Strict and 11,500 on Perfect. A World Boss session that would pay 120 coins pays 96 on Forgiving at 88%. The results card says it in one line, for example "Forgiving at 95% accuracy: score, coins and XP x0.88".

**Ranking.** Each rule ranks on its own: the World Boss and Boss Rush boards have a Forgiving, Strict and Perfect switch and open on your own rule, and every saved run keeps `rule` (runs saved before 1 Dec 2026 count as Strict). The server boards will split the same way.

Duels always play Strict, whatever either player picked: both sides type the same words for each other's HP and the rating moves with the result, so one rule for both is the only fair way. `duel-rules.js` never passes a rule. Party passes none yet either, so party runs are Strict too.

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

Boss HP in each mode is multiplied by `Combat.HP_SCALE` to keep fights as long as before: World Boss x2.6 (2,600,000 HP), Boss Rush x1.3, Superboss x1.5, party x1. When the combo floors came in (28 Nov 2026) the Superboss went from x1.1 to x1.5, matched with `tools/superboss/balance.js` (dial-speed wins 185 s before and after, 146 s and 143 s with `INLINE=1`). Party and Boss Rush moved 3% or less on their tools and stayed. The World Boss has no fight tool: `node tools/net/combo-walk.js` gives the floors 1.6x to 2.1x the combo damage of the old tier rule over a 300 to 600 word session at 93% to 97% clean words, so it went from x1.5 to x2.6. Duels keep their own x3.5 cap; with the floors the faster typist's win rate didn't go up (`tools/net/balance.js`).

- Accuracy: `0.6 + 0.4 * acc^4` over the last 60 keys. 100% gives x1, 95% x0.93, 90% x0.86, 80% x0.76.
- Speed: from x1 at 40 wpm to x1.3 at 180 wpm or faster, measured on the word itself.
- Buffs: hyper thread x2, root access x2.

CTRL perks (`js/app/combat/perks.js`, CTRL.md) add a perk part to the multiplier, still under the cap of 6. Only boss modes pass them to `Combat.create` (World Boss, Boss Rush, Party); duels and the Superboss don't. `node tools/net/perks-test.js` checks them.

The mode applies its own multipliers after these. The world boss adds the weak point, crits and the damage-halved debuff.

## Spells

At combo 10, 25, 50 and then every 25, two or three spell words are offered (two at combo 10). The offer lasts 15 seconds. Typing one in full with no typo casts it, and the rest of the offer goes. A typo while typing it makes it fizzle: the offer stays and the combo drops a floor like any typo. A new combo point replaces an open offer. One spell in each offer is from the highest rarity unlocked, and the words in one offer start with different letters.

| Spell | Rarity | What it does |
|---|---|---|
| data spike | Common (10) | Three crystal spikes burst up under the target. 3 x 22 |
| safe mode | Common | A hex shield around you stops the next attack that would hit you |
| binary rain | Common | Heals you: zeros and ones rain down on you and restore a fifth of your HP (30 HP in a duel). Not offered in Superboss, where the streamer has no HP. |
| echo pulse | Common | Rings carry the damage of your last 8 words to the target again |
| glitch blade | Common | One huge glitching slash, 70, triple against a firewall |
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

`basic` is the 200 most used words in `band1`'s frequency order, the default pool for every fight stack (Art, 30 Nov 2026). Each fight mode draws its own line through `TypeOpts.pick(mode, opts)`, which uses the lists the player turned on in the typing options and splits phrases and drills into their words. Attack words, counter words, spells and boss phrases keep their own themes, so a seeded attack word stays the same for every raider.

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

- How often: 1 word in 25 by default (Typing options: 1 in 40, 25 or 15), never two within 5 words, never on the word you're on or the next two, never on a lit word. A word lit for a special after its effect landed loses the effect.
- Boss moves bring bursts of 2 or 3 words, at least 12 s apart. World Boss: the scan line fogs, the code rain scrambles, the memory grab makes words vanish, the segfault makes them drift, the kernel laser flickers them and the overflow punch redacts them; each phase leans the random ones (Corrupted: crossed out and flicker, Memory leak: vanishing and fog, Kernel exposed: scrambled and redacted, Kernel panic: flicker, redacted and scrambled). Superboss: the Hydra's breath fogs, the Compiler's overflow scrambles, its laser flickers and its bomb crosses out, the Leviathan's breach fogs and its sweep makes words drift. Boss Rush: each boss's wind-up brings its own (the Jackpot and the Announcer flicker, Siege and the Brute drift, the Warden fogs, the Colossus, Half-Compiled and Syntax Error scramble, the Kernel King redacts, the Press crosses out).
- Each landing plays a short quiet sound (`TypeOpts.fxSound`): a hiss for fog, a pen scratch for crossed out, chirps for the glitch ones, a rising tone for the flips and drift, a shimmer for vanishing. A burst plays one.
- Reduce flashing turns Flicker into a slow fade, and reduced motion holds Drift still at a tilt and drops the landing ring.
- Duels and party runs have none.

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

## Fight choreography (Combat.Moves)

Gid, 1 Dec 2026: "Duels are too boring... It's just pew pew pew. Let them circle around like the arena is all around... Dodge, tackle, summon weapons, summon spells etc." `Combat.Moves` turns what the typing does into fight moves for any typing fight. It only decides how a fight looks: it never reads keys and never changes damage, HP or timing. Each move is told when its hit must land (the rules' land time) and shapes its wind-up round that moment. Clash duels use it now; Boss Rush and the Superboss can use the same calls.

Files: `js/app/combat/moves.js` (the API, the stage, the move library), `moves/fx.js` (weapons, swing arcs, shot shapes, sparks, rune circles, all pooled), `moves/director.js` (typing events to moves), `moves/sfx.js` (a sound for every action, Web Audio). Load the three `moves/` files and `moves.js` before the page that uses them (the duel group in `js/app/lazy.js` shows the order).

```js
const kit = Combat.Moves.create(THREE, scene, {
  fighters: [A, B],   // { root, radius, height, chest(out)?, pose(P)? }: the kit places root on the floor and turns it to face
                      // the other; pose(P) gets an extra body pose each frame (side, up, fwd, pitch, roll, yaw, spin, sq, glow, flash, shield)
  camera, colors: ['#8cff58', '#f29d30'], arena: { r: 10, floor: 0 },
  anchor: -1,         // 0 or 1: that fighter stays on its spot (a boss) and the other circles it
  sep: [3, 8.6],      // closest and widest gap between them when nobody strikes
  sfx: Combat.MovesSfx.create({ ctx: () => audioCtx }).play,
  contact: (side, hit) => {},   // a strike connected on side: draw your own hit and show the rules' number here
});
const dir = Combat.MovesDirector.create(kit, { seed });
// every frame: kit.update(dt); dir.update();
dir.word(side, { at, letters, clean, tier, crit, set, onContact })   // a word that hits, landing in `at` seconds
dir.typo(side); dir.miss(side); dir.cast(side, { at, fire }); dir.block(side); dir.hurt(side, { power, move }); dir.ko(side); dir.reset();
```

How typing becomes moves (the director):

| What happened | What plays |
|---|---|
| Clean words in a row | A string: each word is the next hit (slash, backslash, then an uppercut, spin or thrust finisher). 3 clean words are a 3-hit combo |
| A long word (8+ letters), a crit, a finished set or every sixth clean word in a row | A heavy: hammer overhead, spear thrust, shoulder tackle or spin |
| Words faster than 0.28 s apart | A shot (bolt, volley) so the bot keeps up; about one string in four is shots anyway: bolt at tiers 0-1, disc at 2, lance at 3 and up |
| A typo or a wrong word | The typer stumbles (at most once a second); a wrong word or every second typo leaves an opening, and the other side's next word within 1.6 s is a tackle (at most one every 3 s) |
| Both strike within 0.14 s | A clash: blades meet in the middle, both are thrown back (both hits still count) |
| A word finished while the other side's strike is coming | A guard, a parry or a dodge (hop, backstep, sidestep) as it lands, then this word's own strike as the counter. In Clash every unblocked hit lands, so a dodge is clipped by it |
| A spell | The summon gesture (rise, a rune circle in front and on the floor), then the spell's own effect leaves as the gesture pushes out, so its hits land on time |
| The rules block a hit | A parry, no reaction |
| Between strings | The pair circles, backs off, wanders the floor and now and then crosses to the other end |

Moves (`kit.MOVES`): melee `slash`, `backslash`, `uppercut`, `spin`, `thrust`, `overhead`, `flurry`, `tackle`; ranged `bolt`, `disc`, `lance`, `volley`; evades `sidestep`, `roll`, `backstep`, `duck`, `hop`; `guard`, `parry`, `clash`; `gesture` (cast); `dash`, `stumble`. Reactions (`kit.HURTS`): `flinch`, `stagger`, `knockback`, `launch`, `guardhit`. Each move has a wind-up, a contact (phase 1) and a recovery; `kit.play(side, name, { at, power, onContact })` plays one directly and `kit.pose(side, name, phase)` freezes one for stills.

Weapons (`sword`, `hammer`, `spear`, `blades`) are summoned by the move that needs them: they form hilt to tip behind a bright cut line with a flare at the grip, ride at the fighter's right side, leave a swing arc while they cut and dissolve tip to hilt after 1.6 s unused.

Fairness: a reaction is layered on top of whatever the fighter is doing and never cancels its own strike, so a slower typist's hits still play out; heavy reactions (knockback, launch) play at most once every 1.4 s per fighter. A strike cut short by the next one still lands its sparks on time. Every choice is a hash of the seed, the side and that side's word count, so two screens fed the same events pick the same moves.

Cost: weapons are code-made meshes shared per kind (two materials each, one dissolve program for all); every swing arc and shot tail is one dynamic mesh, sparks are one line cloud and one point cloud, rings and each shot shape one instanced mesh. Nothing is created during a fight. `tools/bots/duel-storyboard.py` renders storyboard stills from the real duel page.
