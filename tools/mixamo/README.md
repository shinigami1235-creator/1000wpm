# Mixamo moves for a boss

Gid's Mixamo library is on his laptop, in `Superbosses Models Generation\Animation Library\` (Unarmed per slot, plus the weapon packs as zips). The Project doc `claude/mixamo-boss-library.md` lists it.

Copying Mixamo's bone rotations straight onto a Meshy boss doesn't work, because the two rigs' bones point different ways at rest. The clip plays, but the arms barely move or twist wrong. `retarget.html` matches them in world space instead. For each frame, a target bone gets the source bone's change from its own rest pose, applied to the target's rest pose turned so the bone points where the source bone points. Then it's converted back to local rotations. Hip travel is scaled by the ratio of the two rigs' hip heights.

1. In this folder, run `npm i three@0.170.0`. It needs the FBXLoader, which the game's `lib/three` doesn't carry.
2. Put the boss GLB and the unzipped FBX files under this folder, then run `python3 -m http.server 8790 --bind 127.0.0.1` here.
3. Run `python3 rt.py out.json boss.glb "Pack/X Bot.fbx" Pack/*.fbx`. The pack's X Bot.fbx is the source rig at rest.
4. Pick the clips. Drop the finger tracks. Rename each clip to the name the boss's model file looks for (Sovereign uses `MxIdle`, `MxCast` and so on), and save as `assets/bosses/<boss>-mixamo.json` (`{ source, clips: [...] }`).
5. The model file loads the JSON next to its GLB and adds the clips to its mixer (see `addClips` in `js/app/sb-sovereign.js`). `THREE.AnimationClip.parse` copies the JSON's uuid, so give each parsed clip a new one, or they all share one action.

Twelve files in the Pro Sword and Shield Pack fail to open in three's FBXLoader.

Mixamo's terms allow the moves inside the game, but not as standalone files (LICENSES.md).
