# World Boss stages: loop notes

Rounds (stills in /mnt/user-data/outputs/wbstages/stage2/shots/r0..r3, sheet in ../rounds.png):
- r0: first full build. Black dome over the roof (sky past the far plane), cutscene cameras inside cover pieces, empty sky mid-rise, cover pillars too tall.
- r1: cutscene cameras in the cover gaps, cover in the camera's way turns to code, lit hole rims, raid drifts in the fall, lighter kit, stings under 0 dBFS.
- r2: the sky follows the camera (dome gone), darker sky, fall shot from above down the hole, charge orb fires before a cutscene, no full-screen code cylinder, thinner dissolve edge.
- r3: the rise streams rubble down past the raid and the roof arrives sooner (transition stills only).

Next round:
1. Frame time: the hall is ~1.6x today's arena (264 vs 163 ms median, software GL). Run tools/wb/profile.py 0 and cut the worst part (likely the rackwall instancing and line twins); target no slower than today.
2. Fall frames 1.5 to 3.8 s are busy: squad rings and the boss's code cubes over the falling slabs. Hide the rings during the cutscene.
3. Check the rise r3 stills (empty sky fixed?).
4. Record the review clip (tools/wb/rec_raid.py --short, under 30 s) when the lock is free; run tools/wb/flashcheck.py and ebur128 on it.
5. Measure all looks at low/medium/high with tools/wb/frametime.py, one per lock hold.
