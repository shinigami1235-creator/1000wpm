# Raid helpers

Gid, 3 Dec 2026: "the participation raid features where there are helpers joining in. Though we keep main attack and finishers as the player animation. There can be group attacks as well though or faceoffs, and teamup animation."

In an Outbreak the other operators' bots fight beside yours. Until a server exists they are simulated (OUTBREAKS.md, "The other operators"). This file is what their bots do on screen. None of it changes a rule: their damage still comes from the Outbreak layer (`f.team()`), and the block words, HP and rewards are as OUTBREAKS.md says.

Your bot stays the star. Its shots, its blocks, its specials and every finisher are its own. The helpers sit level with it or ahead of it and higher, never between it and the camera, so they read smaller than it.

## Files

| File | What it holds |
|---|---|
| `js/app/raid-help.js` | `RaidHelp.create()`: the helpers' moves, the boss's swipes at them, the group moves, keeping them off the HUD. `RaidHelp.kit()`: their bots, drawn cheap. `RaidHelp.TUNE`: how each boss treats them |
| `js/app/sb-bots.js` | The Superboss arena hands an Outbreak's helpers to RaidHelp |
| `js/app/rush/scene.js` | The Boss Rush arena does the same at 0.8 of the scale |
| `tools/raid/stills.py` | Stills of one move on a stepped scene, with a draw-call bench (`--bench`, `--noraid` for the helpers as before) |
| `tools/raid/shots.py` | An Outbreak fight in headless Chrome with a typing bot, stills every few seconds, a slowed clock for fast moments |

Small changes elsewhere: `sb-scene.js` tells the bots which boss, where its strikes leave, its phase, its look and the cutaways; `sb-cam.js` has the `squad` shot and keeps the camera out of the helpers; `sb-hydra.js` and `sb-compiler.js` have `glance()` (the heads or the eye look at a helper); `sb-fight.js` labels a longer block `SQUAD BLOCK`; `lazy.js` loads `raid-help.js` with the Superboss arena and Boss Rush; `outbreaks.js` has `_ob.arena()`, `_ob.hold(on)` and `_ob.bot(wpm)` for tests.

## What the helpers do

| Move | When | What you see |
|---|---|---|
| Swipe | Every few seconds (TUNE), never in the last 3 s before an attack at you, never during a group move | A red sight closes on one helper and the boss looks at it. 0.75 s later the boss fires at it. It rolls out of the way, or takes it: red sparks, knocked sideways and up, tumbling, then it flies back to its post |
| Face-off | A wind-up at you of 1.5 s or more | The helpers fly into a line beside your bot, facing the boss. The boss looks along the line, one helper after another. In the last second each helper ties a strand of light to your bot (one strand per helper, so a bigger squad shows) and raises its shield. A block flashes every shield and answers with the volley below. A hit knocks the line about |
| Volley (group attack) | A blocked face-off, a third of other blocks, a combo of 25, and now and then when nothing is coming | The helpers fly into a wedge, light gathers into them, and they fire as your next shot leaves, with the same flight time, so every shot lands together. A thin beam runs along each shot and one ring shows where they land |
| Launch (team-up) | A blocked face-off with 2 or more helpers | The helper nearest your bot dives under it and throws it up. The counter and the volley go in from up there |
| Relay (team-up) | A combo of 50, the Hydra's open neck, a Leviathan weak point, a stunned titan | Two helpers fly in beside your bot and pour beams into it. Your next shot goes out as one combined beam |

Group moves wait 9 s after each other. Nothing runs in the stagger, the finish phrase or the finisher; the finisher still clears the helpers off the stage as before.

The `SQUAD BLOCK` label: with 4 or more operators a block has more words (OUTBREAKS.md, "Teamwork"), and the word line now says why. The face-off's strands show the same thing in the arena.

## Quick chat (4 Dec 2026)

Each helper says a short line over its name tag for 1.5 s at a moment (`LINES` in `raid-help.js`): Shield up as the face-off's shields go up, Ow when the boss hits it, Missed me when it rolls out, Nice on your crit or tier 3 hit, Go! on your special, Finish it when the boss drops under 15% HP, Back in after a knock, Nice block on your block outside a face-off. Each helper starts at its own place in each list and types in its own way (as written, all lowercase, or with a !), and says at most one line every 4.5 s. The label is the name tag's style, brighter, edged in the helper's colour, and hides like the tags do over the word line, the HP bars and the rest of the HUD. Nothing in the stagger, the finish phrase or the finisher. `RaidHelp.last.line(key)`, `RaidHelp.last.say(key, kind)` for tests; `info().said` counts them.

## Who each boss goes for

`RaidHelp.TUNE` in `js/app/raid-help.js`. Gaps are seconds between swipes with one helper in; more helpers, more operators and later phases bring them closer, never under 3.2 s.

| Boss | Gap | Strikes with | Goes for | Rolls out |
|---|---|---|---|---|
| Kernel Hydra | 6.5 to 10 s | Fork's jaws; from phase 2 a third of them are Root's short red breath | The helper nearest Fork | 45% |
| The Compiler | 7 to 11 s | An error bolt from the eye; two at once in phase 3 | The helper that hit it last | 40% |
| Packet Leviathan | 6 to 9.5 s | The head; from phase 2 a third come from the tail | The helper furthest out | 50% |
| Boss Rush titans | 7.5 to 12 s | A bolt from the core | Any of them | 40% |

With 4 helpers the gap is about half. The Compiler lays its code over its screen, so its helpers keep to the lane left of the tower and over your lane, and do the face-off and the volley from there. Their strands and shots still meet at your bot and the boss.

## Off the HUD

Every frame the helpers are checked against the word line, the HP bars, the damage ticker, the operators panel, the alerts, the code panel and the banner (Superboss), and the combo box, the tip, the timers and the banner (Boss Rush). A helper over one is pushed up or toward the middle until it's clear, and drifts back after. A helper off the top or a side of the frame comes back in. `RaidHelp.last.info().hud` counts the frames where one was over the HUD.

Both camera directors keep the camera out of the helpers (`spheres()`), so a cutaway near your bot swings clear of them.

The red sight breathes at about 1.5 Hz. Nothing here flickers faster than 3 Hz, and no move flashes the screen.

## Cost

A full bot is 30 to 60 draw calls. The helpers are BotKit's crowd bot instead (a dark shell, a face and a glow ring in the helper's colour, three instanced meshes) plus one instanced shield cage: 4 draw calls for up to 6 helpers whatever they do. The strands and rings are a pool of 12 small meshes, drawn only while they show. A viewer's bot in a Superboss stream is still a full bot for its few seconds on stage.

Medium outbreaks on a fixed review camera, 3 Dec 2026 (`tools/raid/stills.py <boss> <dir> --ops N --move none --bench`, add `--noraid` for before). The Superboss draws at most 4 helpers, so 10 operators means 4 bots:

| Boss | Operators | Before: calls, triangles | After: calls, triangles |
|---|---|---|---|
| Kernel Hydra | 1 | 106, 56,503 | 108, 56,507 |
| Kernel Hydra | 4 | 148, 68,503 | 112, 65,005 |
| Kernel Hydra | 10 | 213, 86,493 | 112, 65,005 |
| The Compiler | 4 | 159, 70,275 | 120, 62,821 |
| The Compiler | 10 | 230, 84,273 | 117, 62,815 |
| Packet Leviathan | 4 | 153, 66,719 | 104, 62,025 |
| Packet Leviathan | 10 | 220, 83,647 | 108, 62,033 |

At 1 operator there are no helpers either way. The arena's own numbers move a few thousand triangles from run to run (what the boss is doing), and with the other branch's work on the stages. Boss Rush outbreaks use the same 4-call helpers (before, 3 full bots at about 26 calls each).

## Tests

| Hook | Does |
|---|---|
| `RaidHelp.last.force(move, x)` | `'swipe'` (x `{ i, dodge }`), `'brace'`, `'volley'`, `'relay'`, `'launch'` |
| `RaidHelp.last.info()` | The move playing, each helper's state and place on screen, swipes and moves so far, HUD frames |
| `_ob.arena()`, `_ob.hold(on)`, `_ob.bot(wpm)` | A Superboss outbreak's arena, its clock held, a typing bot that skips the specials |
| `window.__noRaid = true` | Before the page loads: the helpers as they were, for benches |

## The World Boss

Unchanged. Syntax Error already turns on your squad (lock-ons), its mates dodge, get knocked down and repaired, the squads dive in together on a stagger (a group attack), and every squad forms one wedge and feeds the beam face-off (a team-up). The overflow punch's break bar shows the raid's share. Its scene is `boss3d.js`, a shared file, so it was left alone.

## Not done

- Their bots are crowd bots, not each operator's own bot design. A server could send each one's look; the stand-in already takes a colour.
- Sound: the moves borrow the arena's ally shot, power-up and whoosh. No sounds of their own yet.
- The Leviathan doesn't look at a helper before it strikes (its head follows its swim); the Hydra's heads and the Compiler's eye do.
- Boss Rush has no `squad` cutaway; its director is separate.
