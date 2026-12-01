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
