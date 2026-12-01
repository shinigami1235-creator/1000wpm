# 100-combo cutscenes: where the loop stopped (1 Dec 2026, 08:25)

Stills on the outputs: /mnt/user-data/outputs/cine100/stage1/<id>/ (Doom and Meteor from round 1), music drafts beside them, rounds sheets in /mnt/user-data/outputs/cine100/rounds/. Round folders on this machine: /tmp/cine/rounds/r0, r1. Stills: `flock /home/claude/wt/render.lock timeout 1200 python3 tools/cine/stills.py "doom=0.7,2.6,5.2,6.6,8.0,9.5,10.3,12.0" /tmp/cine/rounds/r2` (one special per lock hold; port 8796).

## Next round (r2), worst first
1. Ice Age, Zero Day and Fork Bomb have no good stills yet: Ice Age was black (NaN fog colour, fixed in 272a0c5), Zero Day and Fork Bomb were shot after the demo boss had died. Shoot each on a fresh page first.
2. Meteor 0.9 and 11.8: the boss towers right behind the caster and the caster is small at the bottom. Pull the first shot back and lower so the caster fills a third of the frame against the sky; widen the last shot (or put the boss's rest pose further back) so the crater and the caster read.
3. Doom 5.2 and 8.0 (round 2 fixes committed in 2abea51, not yet shot): check the black disc stays round with the gentler lens, and that the caster now shows in the 7.3 s shot.
4. Doom 10.3: the boss is hidden behind the blast; show it thrown.
5. Meteor 10.2: hot rocks still land big near the camera in the shields shot; keep debris off the near side.

Then: one Doom clip under 30 s with sound (`tools/cine/record.py doom out.mp4`, under the lock), node --check, frame time.

## Gid's decisions, 1 Dec 08:33 (these come first next round)
Doom
- The boss gets sucked into the black hole, but Doom is a special, not a finisher, so the boss has to come back whole. Give it a reason on screen: the hole collapses and spits it back out, scorched and smoking, with a big chunk of HP gone and a stagger before the fight resumes.
- Add a reaction shot as the pull starts: the other bots look at each other, worried, while the bot that cast it looks happy and content.
- As the pull reaches them, each bot throws up its own small shield and holds on, getting dragged a little. Gid finds this funny, so play it for comedy: short and well timed.
Meteor
- Rename it to **Sunfall** (Gid, 08:36): the visuals read as a solar beam from orbit, not a falling meteor. Keep the look. Change the name everywhere players see it (selector, cutscene title, special list); keep the internal id if renaming it would break saves.
- Still fix the 08.9 s orange-white wash (no white-outs) and the framing of the first and last shots.

## Doom timing, measured from Gid's reference ("AI Guides/#fyp #fireball #freeze #doom #meme 1080p.mp4", 29.3 s, cuts found with ffmpeg scene detect)
Reference beats: setup 0-6.0 s | caster's hand glows 6.0-6.9 (0.9 s) | the black dot in her eye 6.9-8.2 (1.3 s) | bystanders "Doom?" 8.2-11.4 (3.2 s) | target sees the red dot growing 11.4-13.9 (2.5 s) | target's dread close-up 13.9-16.2 (2.3 s) | wide: the hole opens in the sky 16.2-19.5 (3.3 s) | rapid drag cuts 19.5-21.6 (about 0.6 s each) | target drained and pulled 21.6-26.0 (4.4 s) | sucked into the hole 26.0-29.3 (3.3 s).
What to copy: the reactions get as much time as the effect. Nearly 10 s of faces and build-up pass before the hole is shown. Reaction shots run 2.3-3.3 s; only the drag montage cuts fast.
Our Doom (about 20 s, since it pauses the raid; Gid, 08:44: match the reference's timing for the bot scenes and the move):
- 0.0-1.0 caster's hand or core glows (close-up)
- 1.0-2.3 caster's content little smile, the black dot appears
- 2.3-5.0 the other bots look at each other, worried (2.7 s, hold it)
- 5.0-7.3 the boss notices the red dot growing (2.3 s)
- 7.3-10.5 wide: the hole opens over the arena, the pull starts (3.2 s)
- 10.5-12.5 rapid cuts, about 0.6 s each: each bot throws up its own shield and skids
- 12.5-16.5 the boss is dragged and drained into the hole (4 s)
- 16.5-20.0 the hole collapses and spits the boss back out whole, scorched, staggered, HP chunk gone

## Sunfall becomes Satellite Strike (Gid, 08:53). Supersedes the Sunfall rename above.
Art's idea, approved by Gid: the operators command a satellite, move it into position, and fire a laser down at the boss from orbit. Player-facing name: Satellite Strike (Gid can rename). References in tools/cine/ref/satellite/ (railgun_icon.png, satellite_firing.png, railgun_rings.png).
- Swap the sun-beam for a satellite laser. Keep the opening on the digital world sphere.
- The world turns and the satellite swings into position: "people know it's about to go down."
- Charge-up: energy gathers into the barrel, building visibly over about 1.5-2 s.
- Railgun look: glowing rings stacked along the barrel that light up one after another as it charges, like railgun_rings.png.
- Fire: a tight red-white beam with a hot core, straight down to the arena. Not a wide wash.
- Impact: a mini mushroom cloud. Keep it dark-edged and readable, never a white-out.
- The bots put up their shields as it lands.
- Same timing approach as Doom: give the satellite and the charge room to breathe; only the impact cuts fast.

## Doom r2 board: Gid's notes (10:09). These come before the r3 list below.
1. Staging (the big one): "0.6 can't appreciate the effects, it's inside the boss." Stop shooting Doom live in the arena, where the camera lands inside the boss or behind allies. Make it a fixed mini-film: its own staged set with fixed marks for the caster, two or three bystander bots and the boss, and the same choreography and camera every time. Only the looks swap in: the boss's current phase model and each bot's custom look (the caster's own bot; the squad's bots for the others). Real arena positions and the squad layout don't matter during it. Cut back to the live arena afterwards, with the boss scorched and staggered where it was. Check every shot so nothing sits inside a model, the 0.6 and 6.2 s shots most of all.
2. Worried looks: Gid can't see them. The bystander bots look at each other, then turn and look straight at the camera, worried, facing it. Hold long enough to read (about 2.7 s in all, per the timing).
3. Shields: the bots put up their shields AND get sucked into the hole with the boss, still inside their shields; that's why they aren't hurt. Then they are spat out with the boss: the bots unhurt in their bubbles, the boss scorched and staggered. Play it for comedy.
Stills first, on a new board with the same labelling. It replaces r3. Satellite Strike can use the same fixed-set approach if it helps.

## Doom r3 list (agent critique of r2, plus the coordinator's 7 and 8); the staged set above makes 2-6 moot
1. Red sky glow too big and soft at 6-16 s: halve the glow and tint (done in f91795c).
2. Tighter worried three-shot. 3. Reframe 6.2 (an ally blocks the camera). 4. Pull back at 10.8 and 11.5. 5. Caster large at 19.2. 6. Caster bigger at 0.6.
7. Heads turned to each other, worried faces readable at 720p (worried face added in f91795c).
8. Spit-out readable: the boss large, shooting out of a shrinking hole that snaps shut (f91795c).

## Satellite Strike r1 board: Gid's notes (10:18). These come ahead of the agent list below; Doom staging stays first in the order.
1. Better textures, gradients and colour on the satellite, beyond the shape note: panel lines, worn metal, painted markings, a gradient from the lit edge into shadow, a coloured accent (warning stripes or coloured trim), lit solar panels with a cell pattern. Poly Haven metals in /home/claude/assets/polyhaven (blue_metal_plate, metal_plate, metal_plate_02, rusty_metal_grid) if they help. It must read as a detailed object up close, not flat grey.
2. A better glow wind-up: energy visibly gathering at the muzzle and building, the rings lighting one by one with real brightness steps, the barrel heating from the back forward, a hum before release, then the fire. Lit and unlit rings clearly different.
3. Hide the cyan diagonal line through the raid shots (7.10, 8.60, 9.00 and others) for the whole cutscene: a live game effect leaking in. The fixed set fixes it.
4. The mushroom cloud is "too bland and pale" in shape, colour and texture. Rebuild it: a dark billowing column and cap made of many layered puffs with real volume, dark grey-brown smoke, hot orange and red underlighting from the fireball, a bright glowing core at the base, a rolling ring at the top of the stem, a ground dust ring spreading out, embers. Dark-edged, never a wash.
5. The caster must be visible: its own clear shot when it calls the strike at the start, and at the end in front of the cloud, both large in frame.
Use the fixed set for all the ground shots. Stills board first, after Doom.

## Satellite Strike r1 board (agent critique, 10:10)
- 0.8: the caster is out of frame; reframe like Doom's close-up. A cyan line crosses many raid shots (the game's own beam effect, not hidden in the cutscene): find it and hide it.
- 5.6-6.3: the rings read as pale flat hoops; lit and unlit look alike. Make unlit rings dark and lit ones bright, and frame all six. The charge particles are too big and spread over the whole frame.
- 7.95-8.25: the muzzle flare is a soft orange blob hiding the beam; shoot the shot side-on and use a smaller red flare.
- 10.1: an ally blocks the camera. 10.8+: the orange sky glow is too soft; arena pillars in the foreground.
- The cloud reads as a mushroom but looks like beige clay: darker smoke, glow only underneath and in the folds, dark edges, a smaller skirt.
- 14.2: the caster is lost; the camera ends up near the cloud.
- (Coordinator, 10:15) The satellite is too plain next to the references: make it an armoured, panelled hull with greebles, a long barrel with a pronged or spiked muzzle, and separate glowing blue rings spaced along the barrel (not a coil) that light one after another. Keep the panels.

## Status 11:05 (c869f28): boards doom_r5 and satellite_r3 in /mnt/user-data/outputs/cine100/
Fixed on the way: S.lift (a bot's body hovers about 2 units above its group origin; marks now place the body), bot screens show our own canvas during a cutscene (the bot's blink redraw wiped the faces), the shot camera is applied before the special's update (bots were turning to the game's camera), and the BotKit body's heading is held (emote spins and flips showed the caster's back).
Open:
- Satellite 14.2: the caster is too small in the end shot, and a bot's pink heart emote clutters the right side (hide emote hearts and sprites in the actors' groups each frame).
- Satellite 7.1: the boss fills the frame and the targeting line hardly shows; pull back so the line runs from the sky down onto the boss.
- Doom 17.2: the spit still reads small; Doom 6.2 shows the boss from its side.
- Not yet: recording (waiting for the coordinator's go), Ice Age, Zero Day, Fork Bomb on the staged-set approach, and checks in the Superboss and Boss Rush scenes (allies are empty there, so the bystander beats have no bots).

## Status 12:55 (faf09ac)
- Clips: /mnt/user-data/outputs/cine100/doom_v1.mp4 (20 s, -16.3 LUFS, -5.1 dBTP) and satellite_v1.mp4 (15 s, -15.5 LUFS, -3.3 dBTP), both from the build before Satellite r4. Neither has near-white frames or more than one luma jump in a second.
- Satellite r4 board against Art's target: /mnt/user-data/outputs/cine100/satellite_r4/satellite_r4_vs_art.jpg. Not recorded yet; waiting for the go.
- r4 gaps against Art's board: the fire core should be bigger and brighter, the hot rings bloom slightly pink, the Earth is darker than his. Also on low quality, dropping sprites removes the nearest ones; drop every other one instead.
- Performance: draw calls 95-220 and triangles 33k-62k across the cutscene, against 256 calls and 75k triangles for the plain fight. The GPU fill cost of the 212 smoke and fire sprites can't be measured on the software renderer here; check frame rate on Gid's laptop. Sprite counts drop to 55% when the game's quality scale is under 0.7.

## Status 13:40 (46c921a): Satellite r5 board against Art's: /mnt/user-data/outputs/cine100/satellite_r5/satellite_r5_vs_art.jpg
Done from the coordinator's r5 list:
- Earth: a brighter day side and oceans, stronger city lights, a blue rim band, readout panels by the globe at 2.2 s.
- Space: a three-layer star field and a soft planet-side rim light on the satellite.
- Rings: pure cyan, then dark, then red-orange as the heat front passes (no pink blend), with brighter gold bands.
- Ground: a dark city with lit windows round the set, the grid running out to it, a spark fountain and drifting smoke.
- Cloud: a bigger, hotter core, warm light further up, grey tops.
Left: at 2.2 s the globe shows its day side (the city lights show from 3.4 s); Art's fire is still bigger and brighter. Not recorded.

## Gid's notes after doom_v1.mp4 and the Satellite r5 board (14:42). These replace the open cloud round. Doom first, then Satellite; stills boards first, no recording until the coordinator's OK.
Doom
1. At about 3 s he can't see the orb materialise. Make its birth readable: it forms visibly (gathering, a dark core growing with its red rim) in a shot where it is large enough to see.
2. Odd flickering "like a lens passing through some areas causing distortion": find the effect and remove it from Doom.
3. The orb rises into the sky after forming instead of just appearing there. Show the rise.
4. At about 12 s the orange bubble is empty. Every bubble must hold its bot the whole time; check all three in every shot.
5. More time inside the sphere: after everyone is sucked in, a held shot inside the hole (the boss and the bubbled bots tumbling in a dark red interior, about 2 s). Then the sphere collapses inward to a point, a single twinkle, then an explosion that launches everyone back out. The landing and bounce beats stay after that. Keep the total near 20 s, trim elsewhere, and keep the sound arc on the new beats.
Satellite Strike
6. New impact: when the beam lands, a growing dome of energy expands from the impact point, engulfs the boss, then fills the whole screen. Not a white-out: saturated red-orange energy with visible texture (hex or scanlines) and darker edges. Then a zoom out as the mushroom cloud comes up.
7. Better gradients and lighting throughout: smoother falloff, rim light, colour gradients on the hull and the ground shots.
8. The globe is OK but should be part digital: blend the NASA Earth into a digital grid or wireframe across part of it (the night side, or a sweeping band), for the game's real-to-digital theme.
9. When the laser hits the globe: crisp concentric circles radiating from the hit point, expanding and fading one after another.

## Status 15:50 (6c53962): Doom r6 and Satellite r6 boards in /mnt/user-data/outputs/cine100/doom_r6 and satellite_r6 (seam_fix_check.jpg has the later globe fix). Not recorded.
Doom, all five notes done:
1. The orb gathers large in front of the caster at 1.0-2.5.
2. The lens bend is off for Doom. It was the grade's lens round the hole, so it applies only where a special turns it on.
3. The orb rises 2.5-5.9 with its own shot.
4. Only bots with their own model are picked: the empty orange bubble was a crowd slot with no model.
5. Inside the hole 14.4-16.4, then the collapse to a point, one twinkle at 17.0, the explosion at 17.25, landing at 17.85. The cue is retimed to match.
Satellite:
6. The energy dome runs 10.5-12.1, then the zoom out.
7. The floor gets a light pool round the impact and the satellite a rim light. The hull gradient is from r4.
8. The Earth is part digital past a wavy seam.
9. Crisp rings run out from the hit.
Open: item 7 could go further (hull colour gradients, boss rim light from the beam); the dome's cells are bright, though never white.

## Status (82c16a2)
- doom_v2.mp4 recorded with dizzy faces after the explosion: -16.4 LUFS, -5.0 dBTP, no near-white frames, at most one big luma jump a second.
- Satellite r7 board: /mnt/user-data/outputs/cine100/satellite_r7/sat_board.jpg. Patchy digital Earth (about half digital at 2.2 s; raise the threshold in the globe shader, now 0.56, for less), the dome in the beam's red, the cloud with a stem, a rounder cap and fire up the stem. Not recorded.

## Doom r7 (fa87192): flicker fixed (Gid on doom_v2), boards and check clips in /mnt/user-data/outputs/cine100/doom_r7
Causes, measured with a per-frame flicker heatmap (tools in /tmp/cine/flk/flick.py, probes /tmp/cine/probe_*.py):
1. The World Boss scene animated on real time while a recording stepped the cutscene's clock, so every pulse in it (the Syntax Error dress's tip glow, the bots' exhaust) was sampled at random phases. The scene now runs on the cutscene's clock while one plays (raw.begin now(); boss3d cineT0).
2. The fight under the cutscene kept the boss's core and fist glows pumping; they hold steady in a cutscene.
3. Also fixed: grain off, camera shake at 2-3 Hz, the scene's glitch, aberration and block jitter off in a cutscene, a soft bloom knee, sub-pixel points and streaks widened, fade-ins on every particle, line and flare, the bots' exhaust held steady, a calmer pull.
Measured: 0-5 s 2.43 -> 1.17; 9-14 s 4.78 -> 2.37. What remains is real motion (fast camera moves, bubbles sweeping past the lens) plus encoder noise.
The Superboss (sb-scene.js) and Boss Rush scenes likely animate on real time too; they need the same now() hook before any recording there.

## Doom r8: the flicker at the start (Gid: still flickers at 1-2 s; 9-14 s is fine)
Measured on 0-4 s with /tmp/cine/f8/an.py (per-frame flicker, frame-to-frame change, heat per 0.5 s). Causes and fixes:
1. The fight's events kept landing on the bots during the cutscene: a boss slam's hit at 0.67 s tilted the caster 0.3 rad in one frame and lit its glow toward white, and with its clock held it stayed that way (and a dodge moved two bystanders mid-shot at 3.54 s). cine.js now clears any hit, emote, dodge, brace or cast in flight on the caster's and allies' bots (the actor's clock jumps past them), ignores once/hit/emote/fire until the cutscene ends, and holds the bodies to an idle sway (tilt clamp 0.3 -> 0.1).
2. The orb's birth: the motes flew 3 units a second past a camera 3.4 units away, some across the lens, and the streaks popped in over 2 frames. Now 2 a tick at a third of the speed, never on the camera's side of the orb, with 0.3-0.35 s fade-ins (kit.line takes o.fadeIn).
3. The band, disk and rim came up to white-hot in 0.6 s and lifted the whole frame from 25 to 56. They now come up eased over a second, hot red while the orb is close, white-hot only as it rises away (uHot); the rim edge and the band never go under about a pixel (fwidth); the disk's fine bands turn at a quarter of the speed (they strobed at 24 fps). The orb grows eased in and out.
4. The caster's core glow fades out before the cut at 1.0 instead of jumping to a new place at full strength after it; the caster faces the camera at the cut (a half turn in 0.4 s smeared its face); shot 1 is held still (the dolly made the boss's neon lines crawl).
5. The rise shot (2.5-3.4) is shot from behind the orb's path, so the camera tilts instead of panning 35 degrees in 0.9 s; the bystanders go to their marks at the cut to 3.4 instead of walking through it; the rise trail is fainter and spawns evenly.
6. The cuts onto brighter shots (3.4 to the bystanders, 13.0 into the hole, 21.05 to the end shot) come up out of the dark over 0.3 s (S.dip). The bubbles come up over 0.25 s (they lit the 10.35 close shot like a flash).
Faces are drawn and uploaded only when they change.
Numbers (0-4 s, before -> after): flicker 1.27 -> 0.50; 0.5-2.5 s 0.56 -> 0.20; rise 3.93 -> 1.65; mean frame change 0.5-2.5 s 6.1 -> 2.6; peak brightness of the birth shot 56 -> 36.
Graph: /mnt/user-data/outputs/cine100/doom_r7/flicker_before_after_0-4s.png, clip flicker_check_0-4s_v2.mp4 beside it.
doom_v3.mp4 (23 s, 1280x720, 24 fps, cue lowered 1.9 dB in the mux: the raw cue measured -14.2 LUFS): -16.1 LUFS, -4.3 dBTP, no near-white frame (brightest frame mean 84 at 13.3 s), no cut up onto a brighter shot over 15 levels, at most 1 jump over 20 levels in any second (3 in all, each a cut to a darker shot). Sheet doom_v3_sheet.jpg. Check: /tmp/cine/f8/check_full.py.
Still busiest: 13-14 s (flicker 4.0, the drag shot with bubbles and debris sweeping past) and 20-21 s (5.2, the explosion's rays); both are real motion Gid has seen and not flagged.

FOUND, NOT CHANGED (needs Gid's call): the grade pass has never worked. ShaderPass clones a plain uniforms object, so S.grade (grade.U) never reaches the pass: the 2.39:1 letterbox, tint, vignette, darkening and S.flash have been inert in every board and clip. Wiring it (gradePass returning pass.uniforms) would change the look of every approved shot, so it is left off; only S.dip (new) writes to the live pass. The Satellite Strike and other specials rely on S.grade and S.flash too.

## Satellite Strike r8 (Gid approved doom_v3, 23:38; the colour pass stays off)
- Earth about 20% more real: the globe's threshold 0.56 -> 0.59 turns about a fifth of the digital area back to the photo (36% -> 29% of the globe at 2.2 s, measured by sampling the same noise). Still patches, still spreading. The blocks on the patch edges now glitch twice a second, eased, instead of a random step 6 times a second.
- Flicker fixes, as in Doom: the beam's bands crawl at 6 rad/s, not 70 (they strobed); stars never under 2 px; the globe's dot-matrix fades out where its cells get smaller than a few pixels; the rings light with an eased 0.1 s step and pulse under 2 Hz; the charge orb, flare and targeting line fade in, pulse under 2 Hz; the charge arcs are a pool that fades each arc in and out over 0.25 s instead of a new one every frame; no random flicker on the shields; the boss and squad shudder at 2-2.5 Hz; the landing's shock rings fade in (kit.ring takes a fade-in); the blast's sparks fade in.
- Camera: the pull-back from the Earth (1.5-3.0) runs at an even rate in distance ratio (it started at its fastest); the world turns 0.3 rad, eased; the satellite swings in eased at both ends and the camera follows it halfway; the caster's code glyphs rise slower.
- The shields come up over 0.3 s (they were near full on the landing's first frame); the energy dome's face is no brighter than its inside (passing through it flashed up then dropped).
- The satellite's swing shot (3.0-5.0): the satellite flew right through the camera at 3.0; its swing is shorter (34 -> 16 units) and the camera sits further out above it (stills checked at 3.1, 3.8, 4.6).
- Cuts up onto brighter shots at 3.0, 7.6, 9.2 and 13.3 come up out of the dark (S.dip).
- satellite_v2.mp4 (15 s, 1280x720, 24 fps, cue lowered 1.9 dB in the mux): -16.2 LUFS, -4.2 dBTP, no near-white frame (brightest mean 100 at 10.7 s, the energy dome), at most 3 jumps over 20 levels in any second (9.83-10.79, the detonation and dome). 0-5 s flicker 4.15 -> 3.13 against a1f1817; 3-4 s 8.24 -> 3.81.
- Left: the cut at 1.5 to the Earth rises 17 -> 37 (no dip yet: add [1.5, 0.45] to the dip list); 0-3 s stays near 3 (the caster's camera tilt and the pull-back from the Earth are real motion over fine detail); the dome's rise at 10.5-10.8 is the loudest change in the clip.
- Fight hits, dodges and emotes are cleared by cine.js for every special (Doom r8).

## Satellite Strike r9 (Gid on satellite_v2, 2 Dec): stills only, waiting for Gid's OK before recording
Board: /mnt/user-data/outputs/cine100/satellite_r8/stills.jpg (opening_flicker_before_after.png and opening_heat_before_after.jpg beside it).
- Opening flicker ("the boss side, 1 s"): the camera whipped up from 0.7 s (ease, fastest at its start) and every neon strip on the boss and lit window behind it crawled. The shot now holds still; the code glyphs rise slower, fewer, code characters only. 0-1.5 s flicker 2.60 -> 0.41, worst frame-to-frame change 24.6 -> 5.8. The 1.5 s cut to the Earth comes up from dark.
- On the boss: the beam comes down onto the boss's head and stops there (sparks from the head); the cloud stands where the boss stands (both measured from the boss model on the first frame). The cloud's dust ring is smaller, since the cloud is now 8 units nearer the squad.
- New timeline, 19.6 s (story clock with a 1.6 s hold at 7.6; real(t) in meteor.js): call 0-1.5 | Earth 1.5-3.0 | satellite 3.0-5.0 | charge 5.0-6.6 | line on the boss 6.6-7.6 | NEW worried beat 7.6-9.2 (at each other, then a snap round to us; the caster smug in front) | fire 9.2 | beam down 10.0, lands 10.15 | shields 10.8 | pinned 11.4 | blast on the boss 12.1 | NEW squad shot 12.95-14.3 (braced behind the shields, the front hits at 13.3, the shields go and the bots are thrown back, flipping, to land on their sides) | cloud over the boss 14.3 | caster pleased 16.0 (Doom's proud lift) | NEW bots up 17.4-19.6 (dizzy faces, a wobble, a shake to dust off, stars round their heads).
- The cue is retimed to it (story times past 7.6 moved 1.6 s on), with worried blips, the shields' thud and break, boings for the landings, the caster's hum, dizzy slides and a C major tail to 19.6.
- Left: in the last shot two bots stand close together behind the caster's head; the energy dome shot (12.1-12.95) is unchanged.
- r9 recorded (Gid OK'd the stills): /mnt/user-data/outputs/cine100/satellite_v3.mp4 (19.6 s, 1280x720, 24 fps, cue lowered 2.1 dB in the mux) and satellite_v3_sheet.jpg. Before it: the bots land on fixed spots (LANDS) so in the last shot all three stand in a row left of the caster, none over it; the squad's blast shot is from further back and higher so no bot passes near the lens; the energy dome's inside is a little darker. Checks: -16.5 LUFS, -4.3 dBTP, no near-white frame (brightest mean 101 at 12.3 s, the dome), at most 3 jumps over 20 levels in any second (11.4-12.4: the cut to the blast and the dome passing the camera), flicker under 1.4 a second outside 1-4 s (the Earth and satellite shots, about 3) and 12-14 s (the blast and the squad thrown, about 3.5).

## Round 10 (Gid on satellite_v3, 2 Dec): stills only, board /mnt/user-data/outputs/cine100/satellite_r10/stills.jpg
- Both specials: the boss no longer throws both arms up. New pose cineBrace in js/app/bosskit.js (shared file, one additive pose; Syntax Error gets closed claws): knees bent, right forearm across the face, left arm low and back, hunched and turned away. Doom uses it where it used 'raise' (8.5 s to the inside shot), with a shudder under 2 Hz; nothing else in Doom changed. Satellite uses it while the boss sees the line and while it is pinned; 'reel' only after the blast.
- Satellite beam: runs through the boss to the floor. The halo is a glassy column (lit at its edges, faint inside, radius H*0.32) so the boss reads inside it; the hot core is depth-tested, so it shows above and below the boss and through its gaps. Sparks, flare and a new pool of red light (bpool) on the floor under the boss.
- The dome of red laser light: from the beam's foot at 11.8 s, growing eased to H*1.3 by 13.6 s, depth-tested (it no longer draws over what is in front of it), then it swells and fades as the blast goes up. The story's 10.2-10.5 s is stretched to 1.8 s for it (old() in meteor.js), so everything after plays 1.5 s later: 21.1 s in all, with a new wide shot 12.0-13.6 for the growth. The cue is retimed with a swell and a rising hum under the dome.
- Not recorded; waiting for Gid's OK.
- Round 10 approved with one change (Gid): the beam stops once the dome is growing. The beam, its sparks, flare and ground pool fade out over 0.3 s, eased, from 11.85 s; the dome then grows alone. The beam's sizzle in the cue ends with it. Recording satellite_v4.mp4 and doom_v4.mp4 (v3 with only the brace pose).
- Gid: "the wide growing dome can be increase to 1 sec. small first picking up speed growing in size." The dome now grows over 2.8 s (DOME1 13.0, SH 2.5), ease-in (k^2.2: small at first, fastest as it reaches full size, straight into the blast); the wide shot is 2.6 s (12.0-14.6), everything after 1 s later (22.1 s in all), the cue's hum and swell rise with it.
