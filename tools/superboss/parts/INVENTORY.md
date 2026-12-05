# Stormtyper parts library

Every Meshy model made with Split on is broken into its parts here, slimmed for the game and saved one part per file so a fin, horn or jaw can go onto another boss without generating it again. Open `Parts sheet.png` to see every part at a glance. Started 5 Dec 2026 with the Leviathan head and body segment and the Hydra head, neck segment and hull.

## Folders

- `Parts/`: one GLB per part, named `model__part.glb`.
- `Assembled/`: the whole model at the same detail, all parts in place.
- `Previews/`: a picture of every part, plus each model assembled and pulled apart.
- `model.json`: each part's triangle count and its box in the model's frame.
- `Tools/`: `libbuild.py` makes a model's parts and `thumbs.py` its pictures (Blender's `bpy` module, run in Claude's workspace).

The Meshy downloads stay in Downloads. Move them into an `Originals` folder here if you want them kept with the parts, since every part can be rebuilt from them at any detail.

## How the parts fit together

All parts of one model share a frame so loading any set of them puts each one back where it was:

- +Z points to the front (the snout or the end that faces the head).
- +Y is up and +X is the model's left side.
- The origin is the middle of the back end, where it joins a neck or the next segment.
- The whole model is 1 long so scale it to the size the boss needs.

Parts carry no material or colour. The game paints them in code with its own armour and glow materials so one part can be pale steel on the Leviathan and dark gold on the Hydra.

To use a part on another model, load its file, scale it to the size wanted and move or turn it to where it attaches. Its own origin stays at the first model's back end so for a horn or fin you'll usually want to re-centre it on the base where it joins.

Sizes below are width × height × length, in model lengths.

## Leviathan head

From `Meshy_AI_Ironfang_Leviathan_20261205_part-segmentation_split.glb`. The game uses its own copy in `assets/bosses/leviathan-head.glb`. The cheek frills came out on the jaw in Meshy's split and were cut off it by position.

| Part | Triangles | Size | Could also be |
|---|---|---|---|
| skull | 8,978 | 0.32 × 0.38 × 0.79 | a long-snouted head for a smaller sea monster |
| jaw | 3,480 | 0.28 × 0.36 × 0.40 | a jaw for any long head |
| cheek-frills | 2,089 | 0.48 × 0.26 × 0.23 | webbed fins on a hull or shoulders |
| horn-left | 960 | 0.16 × 0.20 × 0.32 | horns or spikes on any boss |
| horn-right | 990 | 0.16 × 0.20 × 0.32 | the mirror of horn-left |
| neck-socket | 7,500 | 0.38 × 0.33 × 0.26 | an armoured joint between big parts |

## Leviathan body segment

From `Meshy_AI_Silverfin_Sentinel_20261205_part-segmentation_split (1).glb`. The game's copy is `assets/bosses/leviathan-segment.glb`, slimmed further to 4,700 triangles since it repeats 27 times.

| Part | Triangles | Size | Could also be |
|---|---|---|---|
| shell | 12,000 | 0.43 × 0.51 × 0.77 | neck segments for the Hydra, a tail section |
| front-dome | 3,720 | 0.38 × 0.44 × 0.30 | a plated cap or pod on any machine |
| back-cap | 1,952 | 0.34 × 0.35 × 0.11 | a round plated cover |
| dorsal-blade | 1,836 | 0.13 × 0.33 × 0.44 | spine spikes, a crest, the Hydra hull ridge |
| fin-left | 1,856 | 0.09 × 0.33 × 0.48 | side fins and four make the Leviathan's tail fan |
| fin-right | 1,838 | 0.09 × 0.33 × 0.48 | the mirror of fin-left |

## Hydra head

From `Meshy_AI_Cyber_Dragon_Head_20261205_part-segmentation_split.glb`. Not in the game yet.

| Part | Triangles | Size | Could also be |
|---|---|---|---|
| skull | 12,000 | 0.35 × 0.42 × 0.91 | a crocodile-dragon head for another beast |
| jaw | 5,872 | 0.38 × 0.31 × 0.64 | a heavy jaw for any wide head |
| jaw-fangs | 648 | 0.19 × 0.08 × 0.16 | the lower jaw's front teeth, usable on any jaw |
| crest-left | 748 | 0.10 × 0.16 × 0.32 | swept blades on a head, back or tail |
| crest-middle | 602 | 0.05 × 0.12 × 0.33 | a single swept blade |
| crest-right | 756 | 0.10 × 0.17 × 0.32 | the mirror of crest-left |
| neck-collar | 2,826 | 0.38 × 0.38 × 0.09 | a ring joint or a socket cover |
| mouth-bit-a, b, c | 300 each | about 0.02 × 0.06 × 0.03 | small inner pieces of the mouth, only useful with this head |

## Hydra neck segment

From `Meshy_AI_Steelback_Canister_20261205_part-segmentation_split.glb`. It came out about twice as long as it is wide so the game squeezes it to two thirds of its length and overlaps the domes.

| Part | Triangles | Size | Could also be |
|---|---|---|---|
| shell | 12,000 | 0.39 × 0.44 × 0.67 | a tail or arm segment, a plated pipe for the Compiler |
| front-dome | 3,082 | 0.36 × 0.37 × 0.20 | a plated cap, a shoulder or a knee |
| back-dome | 2,652 | 0.36 × 0.38 × 0.21 | the same dome facing back |
| spike-front | 640 | 0.08 × 0.16 × 0.28 | spikes along any back or tail |
| spike-middle | 574 | 0.07 × 0.13 × 0.27 | the same |
| spike-rear | 606 | 0.06 × 0.13 × 0.27 | the same |

## Hydra hull

From `Meshy_AI_Ironclad_Leviathan_20261205_part-segmentation_split.glb`. The back plates came out as one piece with the hull so plates that blow off are built in code on top of it.

| Part | Triangles | Size | Could also be |
|---|---|---|---|
| hull | 12,000 | 0.77 × 0.41 × 0.91 | a turtle shell, an armoured island, a boss's back |
| socket-middle | 2,026 | 0.28 × 0.25 × 0.15 | a cannon barrel, a vent, a docking ring |
| socket-left | 1,892 | 0.22 × 0.21 × 0.19 | the same, smaller |
| socket-right | 1,846 | 0.22 × 0.21 × 0.19 | the mirror of socket-left |
| socket-plug-left, middle, right | 300 each | about 0.15 × 0.15 × 0.06 | the flat backs inside the sockets |
| blade-left-front | 300 | 0.05 × 0.13 × 0.17 | a single swept blade |
| blade-left-middle | 446 | 0.05 × 0.12 × 0.31 | a pair of swept blades |
| blade-left-rear | 498 | 0.07 × 0.11 × 0.34 | a pair of swept blades |
| blade-right-front, middle, rear | 300 to 474 | as the left ones | the mirrors of the left blades |

## Mixing parts

Spikes, blades, fins and teeth are the easiest to move between bosses, since they only need a base to sit on. The Hydra's neck spikes and the Leviathan's dorsal blade both work as a ridge along a hull or tail and the Hydra head's jaw-fangs can line a socket or a mouth on another model. Scale one down, put its base on the surface it joins and tilt it back the way the others lean.

## Adding a model

1. Generate it in Meshy with Split on, Ultra 2K and Texture off, then download the split file with Assembled selected. The On Plate layout lays the parts flat and loses where they go.
2. Ask Claude to add it to the library. It adds the part names to `libbuild.py`, runs it and the previews, checks which side is left and updates this guide and the sheet.
3. Each part gets a share of about 24,000 triangles for the whole model by how big it was in Meshy, never under 300 or over 12,000.
