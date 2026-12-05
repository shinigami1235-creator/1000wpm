# Syntax Error's Meshy model, from Meshy's .blend to the game

Gid's Meshy model (4 Dec 2026) is `Meshy_AI_Crimson_Void_Sentinel_20261204_texture (1).blend` in his Downloads. Run these in the container with `pip install bpy`, from a folder other than this one:

1. `OUT=out/ python3 tools/boss-model/bake_lines.py MODEL.blend 8` saves Meshy's maps and bakes the plate edges (the Bevel normal against the true normal, radius 0.0045) into `out/lines_dot.exr`. About a minute on the CPU.
2. `OUT=out/ python3 tools/boss-model/make_maps.py` writes `out/base_lift.png` (Meshy's colour lifted, `x^0.72 * 1.25`, mean 0.12 to 0.27, since Gid could barely see him) and `out/emissive.png` (the plate edges where the two normals part by more than 0.90 to 0.78, plus the red already painted on him).
3. `python3 tools/boss-model/fit_syntax.py MODEL.blend out/base_lift.png out/emissive.png assets/bosses/syntax/syntax.glb assets/bosses/syntax/joints.json` cuts him into the pieces the skeleton moves. About 3 MB with WebP textures.
4. `python3 tools/boss-model/fit-stills.py assets/bosses/syntax/syntax.glb assets/bosses/syntax/joints.json /tmp/s "idle:0.35,slam:0.35"` for stills of any pose before it goes in.

The game wears him in `js/app/boss3d.js` through `js/app/syntax-meshy.js` once the GLB has loaded; the code-built boss fights until then.
