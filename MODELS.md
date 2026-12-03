# Models

Every place in the game where a 3D model goes. Each slot already has a code-built stand-in, so the game is complete without the models. A generated model replaces its stand-in by dropping a file at the path below and switching the slot on in code. Laid out on 25 Nov 2026, before any of the models are made.

## Rules for every model

- **Format:** GLB, Y up, metres, facing +Z, origin on the floor under the centre of the model.
- **Textures:** baked into the GLB, 2048 px at most (1024 for anything that shows small), WebP where the exporter allows it.
- **Size on the page:** the full model for what the player looks at, plus a `-lite` copy at about a third of the triangles for crowds and portraits. The operators are about 2 to 3 MB full and 0.75 to 0.95 MB lite, both with the 19 face shapes (so portraits and other players show them).
- **Checks before a model goes in:** joint-check on every pose (elbows forward, knees back, feet on the floor), matched before-and-after screenshots at 1440 px and 390 px, and the fight's frame time against the stand-in.

## Operators (js/app/operator3d.js)

One skeleton for every body, with Mixamo-style bone names: Hips, Spine, Spine1, Spine2, Neck, Head, Left/Right Shoulder, Arm, ForeArm, Hand, UpLeg, Leg, Foot (plus fingers and Meshy's face and hair bones, which the code leaves at rest). Since 4 Dec 2026 the bodies are the Meshy operators (made in Meshy, finished in Blender: skin, eyes, 19 face sliders, 43K triangles; see the project doc stormtyper-operators.md). `tools/operators/gamerig.py` turns one into this rig: bones renamed (no `mixamorig:`), every bone with no rest rotation (the pose code writes rotations in body terms on that assumption), scaled to its height, byte normals and weights, WebP textures (EXT_texture_webp). `gamehair.py` moves a Head-bone hairstyle into the new Head bone's space; `gamehair_skin.py` converts a long hairstyle skinned to the spine and head, which the game binds to the body's own bones by name. `fixparents.py` moves a standard bone out from under one of Meshy's helper bones: the female's feet sat under Bone_013 and Bone_009, which folded her shins up behind her thighs until 4 Dec (the pose code wants Foot straight under Leg). Run it on every new body. The animations stay in code (idle, walk, typing, victory, defeat as a two-knee kneel, and the one-shots attack, cast, cover, heal, revive, dodge and hit), so a new body needs no new clips. Each one-shot except cast has its own light on the operator (hex shield, healing rings, gold column, afterimages, sparks) and calls `opts.onAct(kind)` so the page can play its sound (`Combat.Audio` 'op-<kind>'). All poses pass joint-check.

| Slot | File | Height | Stand-in now | Shows in |
|---|---|---|---|---|
| Male body | `assets/operators/male.glb` (43K, sliders), `male-lite.glb` (12K) | 1.80 m | Meshy male operator, 4 Dec | Operator page, portraits, duels and World Boss where operators show |
| Female body | `assets/operators/female.glb` (43K, sliders), `female-lite.glb` (12K) | 1.72 m | Meshy female operator, 4 Dec | same |
| Catbyte (shop, `op-catbyte`, 14,000 coins) | `assets/operators/catbyte.glb` (55K, sliders), `catbyte-lite.glb` (14K) | 1.68 m | Art's Catbyte with her own hair | same, once bought |
| Hair for male and female | `assets/operators/hair-male.glb` (crop), `hair-female.glb` (shag) | on the Head bone | Meshy hair, 4 Dec | recoloured by the Hair colour |
| Long hair for the female | `hair-female-wave.glb` (29K, with streaks), `hair-female-bun.glb` (28K, Art's half-up bun) | skinned to Hips to Head | 4 Dec | loads only when worn; others in a fight keep the shag |
| Heads | `assets/operators/heads/<id>.glb` | fits the Neck bone | the body's own head | same |
| Hair | `assets/operators/hair/<id>.glb` | on the Head bone | code-built short and shag | same; hidden under headgear |

### Editors that work on any generated body

These change the model without bending or stretching it, so a new body gets them for free once its mask is made: `assets/operators/<base>-mask.png`, R skin, G glowing details, B what the outfit tint may recolour (Catbyte's G is her pink accents; the male and female glow cyan and are found from the texture's colour).

- **Outfit tint:** a colour and a strength up to 60%, laid over the outfit while keeping the texture's light and shade. Skin is left alone.
- **Glow:** the glowing details take the Glow colour: the theme colour by default, Catbyte's own pink `#ff5ac8` on her.
- **Hair colour:** the male and female hairstyles take the Hair colour (Catbyte's hair is part of her body). The long wave's streaks take their own colour.
- **Hairstyle:** crop for the male; shag, long wave or half-up bun for the female (`HAIRS` in operator3d.js).
- **Skin tone:** eight swatches or any colour. Each base's own skin colour is measured once (the median under the mask's R, `SKIN_MED`), and the picked tone becomes a ratio per channel, so freckles, shading and lips stay. Eyes aren't in the mask and keep their colour.
- **Face shape:** the 19 morph targets as sliders from -1 to 1, in four groups (jaw and chin, nose, mouth, eyes and brows). Opening them zooms the view on the face.
- **Height** ±4% and **Build** ±6% across the chest and shoulders.
- **Shop gear** that isn't part of the outfit (the face mask) sits on the model's Head bone (`MODEL_FIT` in operator3d.js).

**Eye colour** waits for the separate heads. The male body's texture gives the whole face about 50 px, so an eye is 2 or 3 px and a tint there would smear across the lids. A head generated on its own, with its own 1024 px texture, has eyes big enough to mask, Eye glow (cyber implants) comes with the same heads.

### Where operators show outside the Operator page (4 Dec 2026)

All of these use `OpStage` (js/app/op-stage.js): one renderer per stage, lite bodies, a transparent canvas, drawing only while visible, a still frame on Low graphics or reduced motion.

| Place | File | What shows |
|---|---|---|
| Result screens | js/app/game-guard.js (`opHtml`, `operator`) | Your operator beside the stats: your win pose after a win, kneeling after a loss. Hidden under 900 px wide and in Terminal mode |
| Win poses | operator3d.js `CELEBRATIONS` | Victory (free), Cheer (1,500 coins), Hands on hips (2,000), picked on the Operator page, preset field `celebrate` |
| Pre-fight line-up | js/app/lineup.js | World Boss and Outbreaks: up to 4 operators with their bots, the camera pushes into yours (2.5 s). Clash and Showdown: a 2 s face-off. Skipped on Low graphics, reduced motion, Data Saver, Terminal, or if models aren't loaded |
| Team-up cut-in | js/app/combat/cine/team/cutin.js | Both faces (`Avatar.thumb`) slide in with the move's name for 0.85 s before the two-bot cutscene |
| My Room | js/room/tier-view.js, tier-items.js (`op` per tier) | The owner's operator on each tier picture's floor, idling or typing; click opens #/lab |
| Profiles | profile.js, players.js, player-card.js | The operator beside name, rank and the Challenge button |
| Leaderboard | leaderboard.js | Top three on a podium in their win poses |
| Typemaster | js/app/typemaster.js (`Typemaster.PRESET`, `Typemaster.show(place, lines)`) | Art as a hologram panel, once each on the ops map, Academy lesson 1 and the World Boss training cover |

### Gear (bought in the shop, worn on bones)

Each piece is a solid mesh parented to one bone, so it needs no rigging. Its origin sits on that bone's joint.

| Slot | Shop id | Bone | Stand-in now | Premium versions later |
|---|---|---|---|---|
| Beanie | `op-beanie` | Head | knit cap, hides hair | `assets/operators/gear/beanie-<id>.glb` |
| Visor | `op-visor` | Head | glowing band | `gear/visor-<id>.glb` |
| Face mask | `op-mask` | Head | half-face wrap | `gear/mask-<id>.glb` |
| Scarf | `op-scarf` | Neck | ring scarf | `gear/scarf-<id>.glb` |
| Wrist device | `op-wrist` | LeftForeArm | screen on the wrist | `gear/wrist-<id>.glb` |
| Belt pouches | `op-pouches` | Hips | two pouches | `gear/pouches-<id>.glb` |
| Harness | `op-harness` | Spine2 | chest straps | `gear/harness-<id>.glb` |

### Keyboards (the operator's weapon)

Code-built keyboards: Slab (free), Split, Arc and Compact (shop ids `kb-split`, `kb-arc`, `kb-compact`). Each is a solid board, a dark metal case with keycaps, a lit legend on each key and an edge and underglow in the board's colour. The keyboard is the operator's weapon, like a gun skin in other games: it stays out in every fight, holstered upright at the right hip between words and swung up in front of the hands to type, and your shots leave from it.

Each bought board has a signature on your shots in the World Boss and Open Port (js/app/combat/fx3d.js, "keyboard signatures") and its own light pattern on the board. It changes the look, never the damage.

| Board | Shots | On the board |
|---|---|---|
| Slab | the standard bolt | one key lights per stroke |
| Compact | Needles: three thin bolts at once | a run of three keys per stroke; a light runs along the rows at the hip |
| Split | Twin: leave from both halves and cross on the target | the typing half lights up; the halves breathe in turn at the hip |
| Arc | Storm: forked lightning | the edge crackles; sparks jump between keys |

Premium keyboards later: `assets/operators/keyboards/<id>.glb`, about 0.45 m wide, keys as separate meshes named `key_<n>` so they can light up when pressed.

## Bosses (js/app/bosskit.js)

A boss is a set of solid parts on BossKit's bones, not a skinned mesh, so it keeps the code poses and attacks. A generated boss gets cut in Blender into one part per bone, named `part_<bone>` with its origin on that bone's joint: hips, spine, chest, neck, head, shL, shR, armL, armR, foreL, foreR, handL, handR (clawL, clawR for Syntax Error), and thighL, thighR, shinL, shinR, footL, footR for bosses with legs. Glowing lines go in their own material named `glow` so the theme colour and the hit flash still work.

| Boss | File | Height | Stand-in now | Shows in |
|---|---|---|---|---|
| Syntax Error | `assets/bosses/syntax.glb` | 17 m, floats 5.9 m up, shard tail, no legs | BossKit `syntax` | World Boss, Boss Rush boss 12, the cover art |
| Siege Titan | `assets/bosses/siege.glb` | 15 m | BossKit `siege` | Boss Rush boss 2 |
| Firewall Warden | `assets/bosses/warden.glb` | 18 m | BossKit `warden` | Boss Rush boss 4 |
| Data Colossus | `assets/bosses/colossus.glb` | 16 m, floats 5.2 m up | BossKit `colossus` | Boss Rush boss 6 |
| Kernel King | `assets/bosses/king.glb` | 15 m | BossKit `king` | Boss Rush boss 8 |
| Half-Compiled | `assets/bosses/half.glb` | 16 m | BossKit `half` | Boss Rush boss 10 |
| Overclocked Brute | `assets/bosses/brute.glb` | 14 m | BossKit `brute` | Boss Rush boss 11 |

The five Breach bosses in Boss Rush (The Spam, The Signboard, The Announcer, The Press, The Correction) and the party creatures (Spam Hydra, Cache Wraith, Null Conductor, Patch and Kiln Golem, Syntax and Echo) are drawn in glowing lines on purpose and stay code-built. The Superboss's Kernel Hydra, The Compiler and Packet Leviathan are code-built too; they're the next bosses worth models, after the seven above.

## Shop items

- **Operator gear** (`REWARDS.shop.gear`): the face mask is in the shop's Operator category, and the Compact, Split and Arc keyboards sit with the room keyboards in Keyboards. Everything else on the Gemini sheets is free. The Operator page (#/lab) lets you try gear on before buying, and `Operator.mine()` leaves off gear you don't own.
- **Room items** (51 in `js/room/items.js`, plus the gifts in `gift-items.js`) are code-built and stay that way.
- **Premium items** are the generated props, outfits and gear, priced at 25,000 coins or more so the shop marks them Premium (`REWARDS.shop.premiumFrom`). A premium room prop goes in `assets/room/<id>.glb` with a shop entry that has `model: 'assets/room/<id>.glb'`; premium gear uses the gear paths above.

## Order

1. Syntax Error, since it's the World Boss and on the cover.
2. The male body from the A-pose sheet, then the female, then two or three heads and hair each.
3. Gear and keyboards for the shop, one premium piece per slot to start.
4. The six titans.
5. Premium room props.
