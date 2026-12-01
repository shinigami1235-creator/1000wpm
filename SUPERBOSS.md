# Superboss

Superboss is the mode Art streams: he fights one of three bosses live while his viewers watch on this site, chat and spend coins to help him or to make the fight harder. It lives at its own route, `#/superboss`, with a tab on the Play page. Until the server exists, the viewer page runs a simulated stream with a bot typing for Art, and it mirrors a real streamer tab when one is open in the same browser.

| Route | Page |
|---|---|
| `#/superboss` | Pick a boss and a difficulty, with a 3D preview |
| `#/superboss/stream/<boss>/<dial>` | The streamer view: what Art plays and captures in OBS |
| `#/superboss/watch[/<boss>/<dial>]` | The viewer view: the fight mirrored from the stream, the chat, the support shop and the watch party count |

## Files

| File | What it holds |
|---|---|
| `js/app/sb-data.js` | `SuperData`: the bosses, the difficulty dial, the items, the chat lines and handles. No DOM |
| `js/app/sb-fight.js` | `SuperFight.create()`: the rules. No DOM, no three.js, no sound, its clock comes from `opts.now`, so it runs in node and later on a server |
| `js/app/sb-bot.js` | `SuperBot.create()`: a simulated typist that reads snapshots and types into a fight |
| `js/app/sb-stream.js` | `SuperStream`: the messages below, the simulated chat and the simulated viewers |
| `js/app/sb-audio.js` | `SuperAudio`: music beds, sound effects and stingers made in code, the buses and the ducking |
| `js/app/sb-scene.js` | `SuperScene`: the stage (light, fog, mist, light shafts, dust, the floor with light streaks), post, hit feel and the camera, with `Combat.FX` for spells |
| `js/app/sb-kit.js` | `SuperKit`: armour materials with panel seams and a rim light, geometry builders, the environment map, and the pooled effects (sparks, beams, rings, floor telegraphs, orbs, a flash light) |
| `js/app/sb-hydra.js`, `sb-compiler.js`, `sb-leviathan.js` | `SuperModels`: each boss's body, props, actions, death and anchors |
| `js/app/sb-support.js` | `SuperSupport`: viewers' items on stage |
| `js/app/sb-bots.js` | `SuperBots`: Art's bot in flight, the items viewers drop into the arena, the viewers' own bots and the crowd behind the boss |
| `js/app/sb-cam.js` | `SuperCam`: the broadcast shots that `CamDirector` (`js/app/camdir.js`) plays |
| `js/app/superboss.js` | The route: lobby, streamer view, viewer view, HUD and results card |
| `css/superboss.css` | Every style for the mode |
| `tools/superboss/balance.js` | Runs every boss on every dial against bots in node and prints win rates |
| `tools/superboss/fight_shots.py` | Plays a fight in headless Chrome on the streamer or viewer page, takes screenshots through it and logs page errors and frame time |
| `tools/superboss/rec_finish.py` | Records the finisher (stagger to summary card) or the bot's runs and an orbit as an MP4 with sound, and counts the frames where Art's bot is off the screen |
| `tools/superboss/sb_audio.py` | Sound for slowed headless recordings: logs every sound call on the game clock, renders the log offline at real speed with the game's own audio code (`audio_render.html`) and muxes it onto the MP4 |

The page also loads `js/app/camdir.js` and `js/room/aq.js` (adaptive quality) unchanged. Shared files got small additions only: two script and one stylesheet line in `index.html`, the Play tab in `js/app/play.js`, the calm background in `js/app/shell.js`, `REWARDS.superboss` in `js/app/rewards-config.js`, `superboss` in the mode names in `js/app/ui.js`, and `superboss` beside `boss` in the gift crate and buddy route checks (`js/app/progress-ui.js`, `js/app/buddy.js`).

## The fight

- Every typed word is a target with a deadline. The first letter picks the target, so live targets start with different letters. Space or Enter sends the word.
- Damage comes from the combat layer (COMBAT.md): letters times the combo tier, accuracy, word speed and spell buffs. Combo 10, 25, 50, 75 and 100 open the specials selector (COMBAT.md, "Specials").
- Art has 100 HP. An attack that lands breaks the combo. Packets, Fork's bites and fixing a line out of order take HP and keep the combo.
- Phase 2 starts at 66% and phase 3 at 33%. A phase change calls off the attacks winding up and gives the banner 2.5 seconds.
- Enrage: when the timer runs out the boss attacks about 1.7 times as often and every hit on Art does 50% more. Reaction windows keep their length.
- At 0 HP the boss staggers for 1.5 seconds under the banner "It's weakened! Finish it off!": keys do nothing (no combo change, no damage, no error, no progress), so Art can reorient. Then the finish phrase comes up where the word line sits. Type it in full before the bar runs out to win. Miss it and the boss heals to 12% and Art loses 10 HP.

### The difficulty dial

Every window is the time a typist at the dial's speed needs to react and type the word: `react + letters / (wpm x 5 / 60) x slack`. Boss HP is `wpm x 26 x hpK`. Slower dials also space the boss's moves further apart.

| Dial | wpm | Reaction allowance | Hydra HP | Compiler HP | Leviathan HP | Win coins |
|---|---|---|---|---|---|---|
| Casual | 60 | 880 ms | 1,560 | 1,404 | 1,560 | 40 |
| Normal | 90 | 745 ms | 2,340 | 2,106 | 2,340 | 80 |
| Hard | 120 | 610 ms | 3,120 | 2,808 | 3,120 | 140 |
| Typemaster | 150 | 475 ms | 3,900 | 3,510 | 3,900 | 220 |
| Brutal | 180 | 340 ms | 4,680 | 4,212 | 4,680 | 320 |

Typemaster is the dial for Art. `node tools/superboss/balance.js 6` runs six fights per boss and dial with a bot at 110% and at 70% of the dial's speed, 98.5% accuracy:

| Boss | Typemaster, bot at 165 wpm | Typemaster, bot at 105 wpm | Casual, bot at 66 wpm |
|---|---|---|---|
| Kernel Hydra | won 6 of 6, about 2:15 | won 0 of 6 | won 5 of 6 |
| The Compiler | won 5 of 6, about 3:25 | won 0 of 6 | won 6 of 6 |
| Packet Leviathan | won 6 of 6, about 3:10 | won 0 of 6 | won 5 of 6 |

The bot reads a misspelled line instantly, so the Compiler is harder for a person than this table shows.

## The bosses

### Kernel Hydra (enrages at 4:30)

Three heads on one body of blocks, in a flooded server pit. Each head has its own word stream and HP bar, and every word typed at a head hits it and the body.

- A head nobody hits for 2.5 seconds heals 8% a second (10% in phase 2, 13% in phase 3).
- A cut head deals a bonus 1.5% of the body's HP and grows back after 9 seconds (7.5 in phase 2, 6 in phase 3).
- **Root's breath** takes two looks in turn: a beam, or a volley of seven bolts out of its jaws. **The tidal slam** takes two looks in turn: the hull and the wave, or all three heads coiling through the wind-up and lunging at Art one after another. The rules are the same for both; the scene counts the wind-ups, so every viewer sees the same look.
- **Fork** (green, short common words) bites every 6.5 seconds for 3 HP with a 0.9 second warning. Only cutting Fork stops the bites.
- **Root** (cyan, cyber words) winds up a breath with a red block word. Block it, or cut Root before it lands. It hits for 14 HP (16 in phase 2, 18 in phase 3), and in phase 3 the block is two words.
- **Patch** (gold, mixed words) mends the other heads by 25% every 7.5 seconds. From phase 2 it also puts cut heads back on at half HP, so Patch is the head to cut first.
- All three heads down opens the neck for 5 seconds: the word stack appears and every core word deals triple damage.
- **Tidal slam** (phase 2 on): the hull rises out of the water and drops, and a wave rolls at Art. A block word, 10 HP (12 in phase 3, 70% on Casual and Normal). Blocking it throws the wave back: a counter hit of 2.5% of the boss's HP, and Fork's next bite waits 2.5 seconds. About every 16 seconds (13.5 in phase 3), longer on slow dials.
- Finish phrases: `sever every head`, `cut the kernel loose`, `no head grows back`.

### The Compiler (enrages at 4:45)

A tower of screens that writes a program at you, in a hall of build pillars. Each new line has a misspelled word in red. Type the word spelled right before the line compiles.

- Fixing the oldest line first deals double damage. Fixing any other line first costs 3 HP and drops a combo tier.
- A line that compiles with its bug hits Art for 9 HP (11 in phase 2, 13 in phase 3).
- The word stack between lines is cyber and common words.
- Stack overflow: a block word every 13 seconds (11, 9) for 14 to 16 HP, two words in phase 3. Each hand holds up a column of memory blocks beside the tower while the screen pushes blocks onto it; the columns sway and turn red as they overflow, lean back, and the arms hurl them round both sides of the tower at Art.
- **Segfault** (phase 2 on): the eye charges while two pointer screens leave the orbit and take their places down one side; red aim lines join them and the last one sweeps over the floor to Art. The beam jumps eye, pointer, pointer, Art, so it never crosses the code. A block word, 10 HP (12 in phase 3), about every 14 seconds (11.5).
- **Fork bomb** (phase 3): the rack hatches open and two drones rise out and fly a wide arc round the side at Art. Type each one's word to kill it (triple damage); one that lands costs 4 HP. About every 10.5 seconds.
- Phase 2: 40% of lines carry two bugs, fixed left to right. Phase 3: lines compile faster and two can arrive at once.
- Casual and Normal show the fixed word in grey under each bug.
- Finish phrases: `exit with code zero`, `build failed for good`, `end of program`.
- **Tube slam** (Gid, 29 Nov 2026: "it feels too slow"; every phase, about every 24 seconds, 22 in phase 2, 19 in phase 3): the eye charges and hatches open over the arena, one every 0.8 s (Brutal) to 2.3 s (Casual), the time a typist at the dial's speed needs for a 6 letter word. Each hatch is a DODGE word on the line (5, 6 or 7 a phase). Typed in time, the tube slams down where Art's bot was; late or typed wrong, it lands on the bot for 3 HP (4 from phase 2, 70% on Casual and Normal), keeping the combo. Art's bot circles the boss while they come down (`ctx.bot.orbit`), and some tubes land just in front of the camera. The charge then lands as a block word: four tubes round the bot at once, 10 to 13 HP. The boss's own shots play through it (30 Nov 2026, Gid: the tubes and the bot were small and dark at that distance): a low shot looking up at the tower as its eye charges, then a hard cut to a chase that rides outside the bot's circle about 19 units from it, leading it by its speed so it never leaves the frame, with the floor round it in view above the word line. Each hatch's red beam has bands running down to the floor and a ring that closes onto its landing mark as the DODGE word's time runs out. Each slam lands with a white-hot flash, a ring racing along the floor, dust lit by the flash, plating thrown up, sparks, a short hit-stop and a camera shake by how near it lands (Reduce shake scales it). Tubes land a step behind the bot and to one side of the camera's line to it, so none hides it.
- **Wall trap** (phase 2 on, about every 20 seconds, 17 in phase 3): four firewall walls rise round Art's bot and close in. 4 BREAK words light up (5 in phase 3), the same on every dial; each one typed hits the wall for its normal damage, and one typed wrong lights another. The window is the reaction time plus the words at 7 letters each at the dial's speed, times 1.5, plus 250 ms a word to read it (4.8 s for 4 words on Typemaster, 10.3 s on Casual, plus the line's reach). Breaking out deals a counter of 2% of the boss's HP; out of time, the walls crush the bot for 14 HP (16 in phase 3, 70% on Casual and Normal). A ring on the floor runs down as the clock, and a light over the front wall goes out for each word. The lines on the screen wait while Art is trapped. `node tools/superboss/compiler_rules.js` checks the escape rates per dial.
- The other attacks come sooner: lines every 3.9 s (3.4, 2.9), the overflow every 10.5 s (9, 7.5), the segfault every 11 s (9.5 in phase 3).
- **Finisher, "exit 0"** (about 13 seconds, reworked 30 Nov 2026 on Gid's notes): the bot types `> exit 0` and the cursor becomes a sword in its right hand; it dashes in and cuts the left forearm off at the elbow, then the right arm off at the shoulder (hot cut faces, parts falling); it lands and the eye charges with power running up the cables; the beam fires, the bot leaps into it and the beam splits on the blade in slow motion; it drives the sword into the eye (hit-stop, a cut-in in cyan); it drops in front of the machine and holds a pose facing the camera, the blade whipped down and out to its right, while the first cracks run over the machine behind it; then a wide shot as the machine breaks apart piece by piece and explodes. A finale score in F# minor at 132 bpm follows the beats and ends in F# major. The stab and the explosion are coloured light (cyan and red at the eye, orange and cyan in the blast), never a white frame: the finisher caps the frame flash at 0.3, tinted, and turns it off with Reduce flashing (`script.flash`, sb-scene.js). Viewers' items, their bots, the drops and the crowd are off the stage for the whole finisher. Its shots are the boss's own (`cxSummon`, `cxCut1`, `cxCut2`, `cxCharge`, `cxFire`, `cxLeap`, `cxStab`, `cxPose`, `cxBreak`, `cxBoom`). `tools/superboss/fin_stills.py compiler <dir> --at 6.6,8.4 --support slowmo,shield [--full-flash]` saves stills of it.
- **The code panel**: in the game shot the lines sit on the screen; when the camera is anywhere else (the tube slam's chase, a cutaway) they dock in a small panel under the boss's HP bar, shown only while a line is live (Gid, 30 Nov 2026: in the chase it followed the screen to the top of the frame as a dark box).
- The stagger: it slumps forward and to one side, sparks off its frame, and the screen flickers red, holding through the finish phrase.

### Packet Leviathan (enrages at 4:30)

A serpent of packet segments circling an open network sea.

- A weak point word shows on the segment facing you for a split second: the time to react and type it at 1.25 times the dial's speed in phase 1, 1.15 in phase 2 and 1.05 in phase 3. Typing it deals 3.5 times the word's damage.
- Phase 2: about half the weak points come with a red decoy word on a far segment. Typing the decoy costs 8 HP and a combo tier.
- Attacks (29 Nov 2026, Gid: more intensity): a block word about every 7.9 seconds in phase 1, 6.6 in phase 2 and 5.6 in phase 3, plus the window. Phase 1 is all strikes. From phase 2 each one is a breach (27%), a tail sweep (25%), a coil (25%) or a strike. In phase 3 the sweep and the coil take a two-word block.
- **Strike**: 10 HP. **Breach**, **tail sweep**, **coil**: 11 HP (12 with the two-word block). The breach and the coil get 1 more second in their window, the others half a second.
- **Burrow strike** (1 Dec 2026, phase 2 on, about one attack in five): it sprints, dives head first into the floor out in front and the head and front of the body go under while the rest still arches above, sliding down the hole. 1.5 seconds later the floor under Art's bot flashes red with a column of red light round it (the tell) and the block word comes up with it, so a fast typist can't block it before the tell. The window is the breach's (the dial's reaction allowance plus 1 second). Then it bursts out of the floor in front of the bot, jaws wide, holds there a beat, bites (11 HP) and carries on past the bot's left side into the sea, the rest of the body pouring out of the ground after it. Cracked floor decals, dark rubble, dust and embers where it goes in and comes out. No cutaway starts while it is under, nor for 1.3 seconds after it is answered.
- Packets: 2 (then 3) short cyan words fly at Art one after another. Typing one sends it back for triple damage. One that lands costs 4 HP.
- Finish phrases: `drop every packet`, `close the last port`, `sink the leviathan`.

## How it looks and moves

- Every boss is built in code from lit armour (metal with glowing panel seams and a rim light) on a stage with a key light, a coloured rim light, low mist, shafts of light, dust and a floor that reflects the lights above it as streaks.
- **Kernel Hydra:** an armoured hull in black water with a tail behind it and three heads on vertebra necks. Fork has twin forked horns, Root a crown of antenna spikes and hanging cables, Patch a frill of stapled spines and a plate over one eye. The bite coils back and lunges with the jaws snapping; the breath rears up, charges an orb in the jaws while a red ring fills under Art, then fires a beam; the mend sends gold threads; the slam lifts the hull and sends a wave. A cut head flies off and sinks, and grows back out of the stump.
- **The Compiler:** a mainframe of a monitor with a CPU housing on top (a heatsink, copper heat pipes into the racks, a lens hood round a tracking eye), server racks at its shoulders with drive bays, fans, hatches and code screens, cables with data running down them, satellite code screens orbiting it and two industrial arms on hydraulic pistons (two-bone IK, elbows always bending forward) typing in bursts on floating keyboards beside the screen. The code lines are laid over the screen by the page, so nothing of the model ever covers them, and every attack comes round the sides of the screen instead of across it. The eye glances away now and then and blinks when hit; a fix flashes its line and shakes the screen. Phase 2 opens vents on the head and spins everything faster; phase 3 runs the heatsink and pipes hot, leaks steam, keeps the hatches ajar and puts a crosshair in the eye. A phase break is a kernel panic on the screen and a reboot from the top down. The countdown powers it on: the screen wipes on, the eye opens, the arms unfold.
- **Packet Leviathan:** an armoured sea serpent arcing in and out of the sea under a storm, with data running down its spine. Its 28 segments follow the path the head actually took (1 Dec 2026, Gid: the body flailed): each eases toward its place on that trail, keeps its length behind the one in front, bends at most 40 degrees against it (50 in the coil) and keeps clear of the rest of the body, and the head can turn at most 55 to 80 degrees off its neck. Hit kicks, the stagger's sag and the coil's ring ride on top. It sprints now and then at about three and a half times the swim. Each segment has scutes, belly plates, a dorsal spine, a seam band and flank lights; fins on every third one, a fluke on the tail, two glowing lures on its brow and lit gills. The sea ripples, foams round the body where it pierces the surface and sprays. The weak point segment opens four plates round a white core, the decoy a red one. It laps its loop in about 12 seconds, surges now and then, dives right under on both flanks and now and then draws the loop in for a close pass in front of Art's bot (29 Nov 2026, Gid: "too slow and just keeps swimming around"). The head never fuses with the body: the neck leaves the back of the skull, no segment may pass through it, and on its way back to the swim the head leads. The strike races to a stance left of centre, rears on an S of neck with its jaws filling with light, covers the 12 units to Art in about an eighth of a second, then drives on past into the sea instead of backing out. The breach dives, the sea boils under Art, it bursts up in a column of spray, bites down and arcs away from the camera into the sea. The tail sweep raises the tail out of the sea on Art's far flank while the head watches from its own, then scythes flat across the water through Art's spot or stops on the barrier. The coil races round Art's bot with the body ringing it, sunk under the water on the camera's side, rises over the far side of the ring and snaps it shut; the director cranes the camera up for it (`levCoil`, a glide that keeps the bot and the whole ring in frame and plays while the block is due). The stagger is a weakened pose: sagging across the water in front of Art, rolled over, jaw slack, lights and eyes flickering, sparks from the cracks. The finisher (1 Dec 2026, about 18 seconds with the slow motion): it rears and draws its head back as the jaw opens, then lunges at Art's bot (accelerating, a slight overshoot, the snap and a spring back, the neck and body following a moment behind the head), which rolls aside in slow motion as the jaws snap shut on air beside it; it whips its head back across and the bot hops over it, then lands a spinning kick on the side of the skull and the head goes down dazed. The bot draws its blade, jumps onto the head, runs down the neck and drives the blade into the back at the base of the neck (a held hit in slow motion), then runs from there to the tail in one go, dragging the blade through the back; each segment glows white once the blade's tip has passed it, never ahead of the tip, and a thin beam of white light rises out of each cut segment right behind the bot, one after another, and staying lit until the chain blows them (each pillar flares as its segment goes), backflips off the tail and lands in the middle of the screen facing the camera, flicks the blade and drops of light fly off it. Behind it the blasts run from the tail up the body to the head, and the head goes last on the kill. The body is keyframed through the finisher, so it moves as one piece. The finale music (`levFinale` in sb-audio.js) follows the beats: the fight's pulse, a held breath through the miss, stabs on the exchange, a choir as the blade comes out, the stab, a driving run, air on the flip, a heartbeat under the blasts, D major on the kill and a Bb, C, D resolution into the victory sting. Packets fly from its jaws one after another and typed ones fly back into its face. Phase 2 turns its lures and spines gold; phase 3 cracks its armour with light and raises its spines. Lightning on phase breaks.
- Phase breaks make the boss roar. The finish phrase leaves the boss beaten down with its core lit, and each right key of the phrase sends a spark into it with a rising tick. The kill: the Hydra's heads go limp and drop one by one, the hull cracks with light and blows; the Compiler glitches, its glass cracks out from under the eye, the eye bursts, the arms and satellites drop, panels blow off, the screen shatters, the core under the heatsink blows and the tower sinks; the Leviathan thrashes and roars, its segments burst from the tail up and the head falls into the sea in a column of spray, all before the results card comes up.
- **Broadcast camera** (`sb-cam.js` with `CamDirector`): the game shot frames each boss by its size. Cutaways: a hero intro during the countdown, a phase break (close-up in slow motion, then the wide), a cut head, the Hydra's open neck, a Leviathan weak point hit, and the kill (a close-up in slow motion, then an orbit). The Leviathan has its own: the intro low on the water looking up at its head, the phase break from under its jaw and then a high wide, the breach from Art's side, and the kill wide and low on the water as it falls (`levRise`, `levRoar`, `levBreach`, `levKill`; the model asks for them through `ctx.want`). A model can also bring its own version of the stock intro, phase and kill (`model.shots`): the Compiler's intro is a boot (a low close-up as the eye opens, then a crane down the tower), its phase break a crash (from under the panicking eye, then a high wide of the reboot) and its kill a teardown (the eye, the arms dropping from the side, then a crane back as it sinks). The director turns down any cutaway when an attack Art has to answer lands within 3 seconds (blocks, packets, weak points, decoys and bug lines), read from the snapshot's targets or, on the one line the streamer page uses, from `line.tags`, caps them at 3 in 20 seconds, and keeps the game shot with reduced motion.
- **Broadcast camera with the bots** (28 Nov 2026): the game shot sits behind Art's bot and off its right shoulder on a longer lens (36 degrees), far enough back to fit the boss's width and about level with the bot, so the boss towers over it. It follows the bot as it flits and holds it in the lower left third, above the word line; a wind-up at Art eases it up and back so the whole attack reads; on the Compiler it stays square on the tower with the bot in its lane. New cutaways: `dodge` on a block (a slow look at the weave from the side, then side on to the counter shot), `power` on a new combo tier (a low push in from in front), `hero` on a big crit or a counter (low behind the bot looking up at the boss) and `chase` when an item drops (a tracking shot of the bot and the item). They obey the same director rules, and none puts the camera within 6.6 units of the bot, where the shield barrier and block flashes are.
- **Viewers' items** (`sb-support.js`): a gold barrier of hexagons rises in front of Art for each shield and shatters a layer when it stops a hit (typed blocks light it cyan), a green column for a heal, orange embers and a rune ring for Overclock, a clock face over the arena for Slow mo (the boss moves slower), a train of gold lights round the rim for the Hype train and gold rain when the meter fills, fog, a magenta glitch swirl and red speed streaks for the chaos items.
- **Adaptive quality:** `js/room/aq.js` lowers the resolution first, then turns off the mist, the light shafts and the dust, on a machine that can't hold 60 fps.

## The end of a fight

Gid, 29 Nov 2026: "the final typed word ... in the same center part. give a 1 to 2 second pause like 'It's weakened! Finish it Off!'" and "Art does different things per superboss to end them ... cinematic, with dramatic music change to spell the end".

- **Stagger** (`stagger { ms }`, status `stagger`): each boss shows a weakened pose that holds through the finish phrase. A boss without one falls back to its finish pose (`finishing` is true through both).
- **Finisher**: on the last right key the fight is won, and the scene plays the boss's scripted finisher (about 8 to 12 seconds): Art's bot's moves, the boss's side of each beat, camera shots, slow motion, impact frames, a music cut to a finisher cue and a victory sting. Then a short celebration (the bot's victory pose, a burst of light and confetti, the boss's name stamped DEFEATED), and only then the summary card. The streamer can skip to the celebration with a key or a click once he has seen that boss's finisher.
- **The interface** (top of `sb-scene.js`): a boss implements `model.finisher(F)`, which returns `{ beats, shots, len }`. Each beat has a time and a name, and can say what Art's bot does (`dash`, `tackle`, `blast`, `blade`, `slash`, `behind`, `turn`, `land`, `strike`, `rise`, `victory`), which shot plays, slow motion, hitstop, flash, shake, a sound, a music change, an anime cut-in and whether it is the kill. The model gets `model.event('finisherBeat', { beat, i, at, len }, t)` at each beat and `model.event('win')` at the kill beat. A boss without `model.finisher` gets the stock finisher: the bot dashes in and strikes, and the old death plays.
- **The summary waits**: both views show the card only once the finisher and the celebration have played (`arena.whenDone`, 30 seconds at most). A key or a click skips to the celebration once the streamer has seen that boss's finisher (remembered in the browser, `wpm-sb-fin-seen`), and *Any key skips* shows while it can.
- **The summary beside the bot** (Gid: "maybe for winstats bot is on the left. summary sheet on the right"): after a win the scene stays live behind the card. The camera glides to hold Art's bot in its victory pose a quarter of the way across the part of the frame the chat and camera slot leave clear, and the card sits on the right of that part (`sc.resultShot()`, `.sb-result.side`). The celebration before it is square on to the bot, with the DEFEATED stamp under it.
- **Sound**: the stagger hits and ducks the music; the last key cuts the battle music to a finisher cue made in code (drums that speed up under a rising drone); the scene works the cue's length out from the script (the kill beat's time plus slow motion, hitstops and cut-ins), so its last drum lands on the kill. The celebration plays the victory sting, the win music and a cheering crowd. Every beat has its own sound (`finCharge`, `finBlast`, `finTackle`, `bladeOn`, `lunge`, `slashCut`, `neckSlide`, `finImpact`, `cheer`), all peaking under -5 dBFS in offline renders.
- **The light blade** (Gid: "sword hilt looks like its on top? ... right side ... i also cant see it as clearly"): a gauntlet on the bot's right side grips the hilt and the blade points out and forward, tipped up. A white core, a cyan sheath and a glow band turned to the camera give it a clear outline; `ready` winds it up over the right shoulder and the slash cuts down across the front from upper right to lower left. The slash leaves an arc over the area the blade swept (Gid, 30 Nov: "only a thin bright line"): a white-hot core along the point's path, a cyan glow round it and a soft blue edge toward the hilt, thick at the blade and thinning down its tail, which breaks up into specks and sparks. The arc's clock stops in a hitstop or freeze and runs at no less than three quarters of real time in slow motion, so it never hangs on screen as a pale sheet. All three finishers use the same moves.
- **The camera keeps Art's bot in frame** (Gid: "camera lost track of the bot as it was travelling to the left"): after the shot places the camera, `cam.keep()` pans and tilts it just enough to keep the bot inside the screen and left of the stream overlays, on the game shot, the bot's own cutaways, runs, a boss's orbit and goTo, and every finisher shot. `rec_finish.py` projects the bot on every frame and counts the misses.
- **The anime cut-in** can lie along a cut in the scene: a beat's `cutin.line()` returns the cut's point and its plane's normal, and the slash of light goes through that point on screen along the cut's angle.
- **The Hydra's finisher**: one side head blasted off, the other tackled so it falls limp, Art's bot draws its blade of light, the last head lunges and the bot winds up, the slash through Root's neck with an anime cut-in along the cut, the bot lands behind the Hydra and turns. The cut is a slanted plane set by the swing. The vertebrae either side of it are clipped at the plane, so the neck really ends there, and each face is a cross-section of the neck (Gid, 30 Nov: "orange hoops, not sliced metal"): three armour layers with dark seams, a padding ring, a cyan data conduit in a steel pipe, two hollow hydraulic lines and a ring of cables with copper cores, streaked along the swing. A molten rim, a core that cools to dark steel first, embers that flicker out, and a thin hot line round the armour at the cut that cools with it. The landing shot picks its bearing so no rack or pillar stands in the view and the bot sits left of the middle, and the bot hovers high enough that the side-on slide shot sees it over the hull. Everything holds still for half a second, then the upper neck creeps down the slant, tips and falls into the water (Gid: "make it still for a little bit, then a slow fall as it separates"), then the explosion.

## The bots

Gid, 28 Nov 2026: "the bots do battle with the boss" and "Art just types. The audience watches a performance." `sb-bots.js` draws it; nothing in it changes a rule.

- **Art's bot never stands still.** It flits round its side of the arena, picking a new spot every 1 to 2 seconds and swaying on top of that. The faster Art types the closer in and the wider it moves; when he slows down it hangs back. Every finished word fires a shot from it and jinks it aside. A typo glitches it and a miss pushes it back.
- **Blocks are weaves.** A block word typed in time braces the hex shield, then the bot weaves past the attack: it ducks a bite or lunge, hops a slam or sweep, rolls off a beam and threads two quick sidesteps through a volley. The Hydra's three-head lunge gets a duck, a roll and a sidestep. The counter shot leaves once it is clear.
- **Hits knock it back.** An attack that lands throws the bot back across the arena (further for heavy hits) in a burst of red and white sparks.
- **Power shows.** A glow, two turning rings and rising embers grow with the combo tier, and a new tier flares with a ring and a sound.
- **Runs round the boss** (29 Nov 2026, Gid: "the bot can sometimes do some attacks via the side and back as well"): between attacks the bot flies a run on a ring round the boss, fires from the flank or from behind and comes home. Fast clean typing (wpm and accuracy) makes runs come every 5 to 10 seconds instead of 9 to 14 and sends more of them behind the boss. A run starts only when no attack at Art lands in the next 4.6 seconds, breaks off for home when one is 2.8 seconds away, and a block still braces and weaves wherever the bot is. The camera cuts to the run shot (from inside the arena, up over the racks, the boss and the bot both in frame); when the director turns it down the run stays on the near flank where the game shot can see it. The Compiler (with its lane) gets no runs of its own; a boss can turn them off with `model.botRuns = false` and size the ring with `model.ring`.
- **A boss can send the bot round itself**: `ctx.bot.orbit({ dir, secs, radius, lift, arc, fire })` flies Art's bot round the boss on a circle (a whole one by default), firing on the way, then home; `ctx.bot.goTo({ x, z, lift })` holds it at a point until `goTo(null)`. Documented at the top of `sb-bots.js`.
- **Clear of the stream overlays**: on the streamer view the bot is pushed out from under the chat and the camera slot, and every cutaway is framed for the part of the frame they leave clear. Measured over a minute of fighting: 0 of 49 samples under them at 1920x1080, 1 of 74 at 1366x768 (mid-run).
- **The boss tracks it.** `artPos` follows the bot over the floor, so every boss's aim (`ctx.artAim`), blocked stop point (`ctx.shieldAt`, just in front of the bot toward the boss), floor mark and support effect goes where the bot is. The Compiler keeps the bot to a lane right of its tower (`botLane`), so the code laid over the screen never hides it, and the bots fly higher beside tall bosses.
- **Viewers' bots.** A support item brings the buyer's bot (`BotKit.random(name)`, glowing in the item's colour) down out of the sky beside Art's. It hands the item over with a stream of light when Art's bot grabs it, fights for about 9 seconds with shots in the item's colour (Overclock fires faster, Slow mo rings the boss), then flies off. 4 at most; a fifth sends the oldest away. Their names float over them, kept off the HUD.
- **The crowd.** 4 to 12 bots circle behind the boss, more as the hype meter fills, all 12 on a win.

## Support and chaos

Viewers spend coins on items that land in the fight with their name on screen. A support item drops into the arena with the viewer's name on it and works when Art's bot picks it up: the bot flies to it, weaving past whatever the boss is doing. The trip takes 1 to 4 seconds, shorter the faster and cleaner Art types (`4000 - 3000 x min(1, wpm / 160) x accuracy cubed` ms). The checks (2 shields, one heal every 8 seconds, not at full HP) run when it is bought, so it always lands. Items still on the floor when the fight ends count as sent with nothing left to help. Chaos items work at once. Prices are in `REWARDS.superboss` in `js/app/rewards-config.js`.

| Item | Kind | Price | What it does | Limit |
|---|---|---|---|---|
| Shield | Support | 40 | Blocks the next hit on Art | 2 at a time |
| Overclock | Support | 60 | 50% more damage for 10 seconds | A new one restarts the 10 seconds |
| Heal | Support | 30 | Gives back 5 HP | One every 8 seconds, not at full HP |
| Slow mo | Support | 50 | Wind-ups take 20% longer for 10 seconds, including the ones already running | A new one restarts the 10 seconds |
| Hype train | Support | 25 | Adds 3 times its price to the crowd meter | |
| Fog | Chaos | 35 | Blurs the word stack, the head words and the Compiler's bugs for 5 seconds. Block words, weak points and the finish stay sharp | Chaos rules below |
| Shuffle | Chaos | 15 | Swaps Art's next word, or a head's word, for a longer one | Chaos rules below |
| Speed up | Chaos | 45 | Wind-ups take 15% less time for 8 seconds | Chaos rules below |

- The specials selector (COMBAT.md, "Specials"): reaching combo 10, 25, 50, 75 or 100 holds the whole fight while Art picks a card, then 3, 2, 1. Viewers see the same cards, read only, with "Art is picking a special.", then the countdown with his pick (`state().art.select` and `art.picked`). The simulated stream picks too, after 1.5 s.
- Every support item adds its price to the crowd meter (300 to fill). A full meter gives Art a free crowd spell, a rare or epic spell word in gold that lasts 15 seconds.
- Chaos rules: one chaos item at a time, 12 seconds between them, 2 per phase, none in the first 8 seconds, none while Art is under 30% HP and none during the finish. System purge clears running chaos.
- The site's own viewer pays with WPM coins. The coins come off when the button is pressed and go back if the streamer's page turns the item down. A landed item sends `support_sent`.
- Simulated viewers buy every 9 to 22 seconds, mostly heals and shields when Art is low, and chaos about a quarter of the time when it is open.

## Streaming

- The stage fills the window like the World Boss (Gid, 29 Nov 2026: "the screen is too small"): under the site bar on the page, the whole window in streamer mode. The arena runs edge to edge, the boss name and HP sit across the top, the damage ticker and Art's box on the left edge and the word line in the middle at the bottom. Every size inside it is in units of the arena's height, so it reads the same at 1920x1080 in OBS, at 1366x768 and on a 3440x1440 ultrawide (which only adds arena at the sides).
- The camera slot, a slim hype train row and the chat float over the arena's top right instead of taking a column. The chat is a see-through feed whose older lines fade; on a 16:9 window it ends above the word line, on a window wider than 2:1 it runs to the bottom. *Show camera slot* and *Show chat* hide each one, remembered in the browser; in streamer mode the same two toggles show at the top of the stage while the mouse moves.
- The game shot fits the boss's width to the frame beside the camera slot and chat (`inset`, the share of the width they cover), so on 16:9 it keeps its old size. The canvas caps its pixels at about 2.6 million (a 1920x1080 window at full resolution; a 2560x1440 or 3440x1440 window draws a little softer), and adaptive quality lowers it further on a slow machine.
- **Camera slot**, set under the stage: *Webcam frame* shows Art's camera after he presses Camera on (getUserMedia is only called then). *Transparent for OBS* leaves the slot see-through in streamer mode (the slot cuts a hole of its own size in the 3D), so the real camera source sits under the browser source. *Green screen* fills it with #00ff00 for a chroma key.
- **Streamer mode** (button or F9) hides the site menu, the coins, the name, the toasts and the buddy, fills the window with the stage and makes the text 15% bigger.
- **OBS**: capture the streamer view as a window, or add a browser source at 1920x1080. For the transparent slot, use a browser source and turn on streamer mode.
- **Sound**: music beds from `audio/*.mp3` (Hydra: stage4, stage5, boss. Compiler: stage2, stage3, wb-p3. Leviathan: stage1, wb-p2, wb-p4. Enrage: wb-enrage. Win: wb-win), sound effects and stingers made in code. Buses: music, sound effects (compressed) and stingers, into a limiter and a 0.7 output gain. The music ducks to 60% under support alerts, to 40% under stingers, to 50% under epic and ultimate spells, and to 50% while Art talks when *Duck music under my mic* is on. The mic is only measured, never played. Music and sound effects each have a slider.
- Offline renders of every sound and of a busy moment over each music bed all peak under -4 dBFS (loudest -4.2 dBFS, music bed at full slider with a stinger, hits, a cut and the combat layer's spells on top).
- **Hit feel**, from the action-juice ladder: a shot from Art to the target, a white flash and a flare on impact, damage numbers (bigger for crits and spells), recoil, hitstop of 50 to 160 ms on crits, cuts, phase breaks and the kill, and a moderate camera shake capped at about 1% of the frame. Reduce shake cuts the shake to a quarter, and reduced motion cuts it further. Flashes are capped at 3 a second.

## The viewer view

- The fight, drawn from the stream's messages only. Viewers never run the rules.
- The chat with a box to type in. Messages go to the streamer's page and come back to every viewer.
- The support shop with the viewer's coins. Chaos buttons turn off with the reason when chaos is closed.
- The watch party count, which is the simulated viewers plus the real ones.
- With no streamer tab open, a simulated stream: a SuperFight with a bot at the dial's speed plus 20, sent over a loopback link so the page reads the same messages a real stream sends. The next boss starts 12 seconds after each fight. A streamer tab that opens later takes over.

## Stream messages (v1)

Every message is one JSON object:

```json
{ "v": 1, "type": "fight.state", "from": "streamer", "seq": 812, "at": 1763730000000, "data": { } }
```

`from` is `streamer` or the viewer's id, `seq` counts up per sender and `at` is the sender's clock in ms.

### Streamer to viewers

| Type | When | Data |
|---|---|---|
| `stream.hello` | every 2 s, and in answer to `stream.ping` or `viewer.join` | `{ streamer, boss, dial, viewers, sim }`: `sim` means the chat and viewer count are simulated |
| `fight.state` | 10 times a second | the snapshot below |
| `fight.event` | as it happens | `{ name, data }`, names below |
| `chat.msg` | each chat line | `{ id, user, text, sim, kind }` |
| `support.result` | in answer to `support.buy` | `{ id, ok, reason }` |
| `stream.end` | when a fight ends | `{ result }`, the results card numbers |

### Viewers to the streamer

| Type | Data |
|---|---|
| `stream.ping` | `{ id }` asks a live streamer to say hello now |
| `viewer.join`, `viewer.leave` | `{ id, name }` |
| `support.buy` | `{ id, item, buyer, price }` |
| `chat.send` | `{ id, user, text }`, text at most 200 characters |

### The snapshot (`fight.state`)

```js
{
  v: 1, t: 61234, status: 'fight',          // ready | countdown | fight | stagger | finish | won | lost
  boss: 'hydra', dial: 'typemaster', phase: 2, hp: 2301, maxHp: 3900,
  enrageIn: 208766, enraged: false, countdown: 0,
  art: { hp: 84, max: 100, combo: 37, best: 52, tier: 2, tierName: 'Twin beam', next: 50, progress: 0.48,
         acc: 0.984, wpm: 151, shield: 1, over: 0, slow: 4200, buffs: [{ name: 'hyper', left: 3100, charges: 0 }] },
  typed: 'pat', cur: 'h41',                  // what Art has typed and the target it is going to
  stack: ['vector', 'socket', 'gateway'],     // the word stack, empty when the boss has none
  targets: [{ id: 'b52', kind: 'block', word: 'cipher', left: 1400, total: 2100, owner: 'root', attack: 'breath' }],
  finish: null,                               // { phrase, left, total } during the finish
  stagger: null,                              // { left, total } during the stagger
  chaos: { fog: 0, speed: 0, block: 'Chaos is cooling down.' },   // block is null when chaos is open
  hype: { n: 120, goal: 300 },
  b: { heads: [{ id: 'fork', hp: 20, max: 34, up: true, tid: 'h40', regrowIn: 0 }], neck: 0 },   // per boss
}
```

`b` holds the Hydra's heads and neck timer, the Compiler's lines (`{ id, tpl, fixes: [{ bad, good, done }], k, left, total, state, tid }`, with `good` only on Casual and Normal), or the Leviathan's dive timer. Target kinds: `finish`, `block`, `packet`, `decoy`, `weak`, `crowd`, `fix`, `spell`, `head`, plus the stack word.

### Events (`fight.event`)

`countdown`, `go`, `hit { amount, src, word, tier, crit, at, hp, frac }`, `hurt { amount, src, hp }`, `phase { n, line }`, `enrage`, `stagger { ms }`, `finish { phrase, ms }`, `finishFail`, `win` and `lose` (with the result), `cast { spell, word, rarity, hits, effect, crowd }`, `fizzle`, `sever { head }`, `regrow { head }`, `neck { on }`, `block`, `blockFail`, `windup { kind, owner, ms }`, `attack { kind, owner }`, `cancel`, `compile { line }`, `fix { line, inOrder }`, `order`, `line`, `weak { hit }`, `weakOpen`, `decoy`, `packet { returned }`, `drop { drop, id, kind, buyer, price, you, ms, spot }` (a support item lands on the floor; it is picked up `ms` later), `support { id, kind, buyer, price, you, drop, late }` (`drop` is the drop it came from; `late` when the fight ended first), `hype { full, spell }`, `shielded`, `warded`, `tier`, `comboDrop`, `shuffle`, `cleanse`, `chaosEnd`, `offer`, `crowdGone`, `miss`.

`hit.at` names where the hit lands (`head:fork`, `core`, `body`, `seg:front`, `head`, `line:<id>`), so a viewer draws the shot in the right place.

### For the server

- Art's client sends `fight.state`, `fight.event`, `stream.hello` and `stream.end`. The server forwards them to everyone in the watch party and keeps the last snapshot for viewers who join late.
- The server owns coins: on `support.buy` it checks and takes the buyer's coins, forwards the purchase to Art's client, and refunds when `support.result` says no. Today the viewer's page does both with its own WPM coins.
- Chat goes through the server with a rate limit and a word filter before it reaches Art's page.
- The server should not trust Art's damage numbers for leaderboards. It can rerun the fight with `sb-fight.js` from his key stream and the seed, the same way COMBAT.md describes for the world boss.

## Progress

- The streamer's page calls `WPM.record({ mode: 'superboss', wpm, acc, correct, keys, ms, won, difficulty, boss, coins })` once per fight. The coins are the usual typing coins plus the win coins for the dial.
- `superboss_win { boss, dial, ms, wpm, combo }` when Art wins, `support_sent { item, kind, price, boss }` when a viewer's item lands, `spell_cast` for each cast and `combo` with the best combo. The first two are registered when the script loads.

## Test hooks

`window._sb` on the streamer view: `bench(n)` (frames back to back: ms, draw calls, triangles), `cam(pos, look, fov)` (a fixed review camera, `null` to release), `model()`, `scene()` (shot, camera log, adaptive quality), `start()`, `phase(n)`, `hp(frac)`, `finish(ms)` (the stagger, then the phrase with an `ms` window), `hold(on)` (stops the fight clock for a slow screenshot), `enrage()`, `support(id, buyer)`, `combo(n)`, `offer(ids)`, `crowd()`, `artHp(n)`, `type(text)`, `bot(wpm)`, `camera(on)`, `streamer(on)`, `slot(v)`, `slow(k)`, `pause(on)`, `render(name)`, `mix(track)`. `tools/superboss/fight_shots.py <boss> <dir> --size 1920x940 --page stream|watch --until kill --keep --bench` plays a fight in headless Chrome, screenshots it every few seconds and logs page errors (`--keep` tops Art's HP up and cuts the boss's HP so the whole fight and the kill play on a slow software renderer). `_sb.scene().bots` gives the bot's mode, position, power, the allies, the drops and the attack looks. `window._sbw` on the viewer view: `state()`, `mode()`, `sim()`, `bot()`, `buy(id)`, `phase(n)`, `finish()`, `support(id, who)`. `_sb.arena().scene.bots()` has `run(q)` (a run now), `orbit(o)`, `goTo(p)`, `pin(p)` and `path()`; `_sb.arena().scene.finisher()` and `.skip()`. `tools/superboss/rec_finish.py finish|runs <boss> <out.mp4>` records the finisher or the runs as an MP4 on a slowed clock, with the sound rendered by `sb_audio.py` (`--no-audio` for none), and prints how many frames Art's bot was off the screen per shot. `window.__sbTrack = []` makes the scene log the bot's place on screen every frame. `window.__sbFinCap` overrides the 30 second cap on the summary's wait. `window.__sbHold = 3` keeps banners and alerts up three times longer for screenshots. `window.__sbFull = true` keeps full quality (no adaptive quality) for screenshots and benches. `_sb.arena().scene.step(secs, fps)` advances a paused scene by fixed frames, and `_sb.arena().scene.event(name, data)` plays a boss action without the rules, for reviewing animation.
