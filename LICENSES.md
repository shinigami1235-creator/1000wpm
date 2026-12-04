# Third-party data

## World map outline

`js/app/world-110m.js` is built by `tools/map/build_world.py` from the Natural Earth 1:110m Cultural Vectors, Admin 0 Countries (`ne_110m_admin_0_countries.geojson`, nvkelso/natural-earth-vector on GitHub). Natural Earth is in the public domain: https://www.naturalearthdata.com/about/terms-of-use/

The time zone to country table in the same file comes from the IANA time zone database `zone.tab`, which is also in the public domain.

## Anime.js

`lib/anime/anime-lite.esm.min.js` is Anime.js 4.5.0 by Julian Garnier: only `animate`, `createAnimatable` and `scrambleText`, bundled with esbuild from the npm package (sha256 435466b04fe081c53b53a4076a2f481ef1b7ec96897c5a8b5fb2cf7985b75699) so no visitor loads it from a CDN and pages skip the 119 KB full bundle. MIT licence, in `lib/anime/LICENSE.md`. `js/app/motion.js` loads it after the page is up.

## Supabase client

`lib/supabase/supabase.js` is supabase-js 2.120.0, the browser build (`dist/umd/supabase.js`) copied from the npm package (sha256 41d8bb734a812c41b876a55beb410fe817b5f3910effa2c0cae5199efdd1e474) so no visitor loads code from a CDN. It loads only for players who sign in. MIT licence, in `lib/supabase/LICENSE`.

## three.js

`lib/three/` holds three.js 0.170.0 (the minified build and the 20 addon files the site imports), copied from the npm package so no visitor loads code from a CDN. MIT licence, in `lib/three/LICENSE`.

`lib/three/examples/jsm/postprocessing/N8AOPass.js` is N8AO 2.1.0 (ambient occlusion for the room), bundled with esbuild without its pmndrs `postprocessing` half. CC0 1.0 (public domain), by N8programs.

`assets/room/tex/` holds the room's wall and floor textures, made in code for this site (pbrgen.py from the code-textures skill), so there is no licence to keep.

## Fonts

`fonts/` holds Chakra Petch (400, 600, 700), JetBrains Mono (400, 600) and Share Tech Mono (400) from the Fontsource npm packages, served from the site so no visitor's address goes to Google. All three are under the SIL Open Font License 1.1, in `fonts/LICENSE-*.txt`. `css/fonts.css` lists them.

## Boss music

The World Boss music (`audio/wb-*.mp3`) is made by `tools/boss/music.py`, the Superboss themes (`audio/sb-*.mp3`) by `tools/music/superboss.py` and the Boss Rush loops (`audio/rush-press-*`, `rush-correction-*`, `rush-syntax-*`, `rush-announcer-*`) by `tools/music/rush.py`, all on the synth in `tools/music/engine.py`: numpy oscillators and noise, with no samples, loops or soundfonts from anyone else. The older `audio/rush-spam-*` and `rush-sign-*` came from the previous `tools/rush/music.py` the same way. It belongs to the site.

## Combat sound effects

`audio/sfx/pew-*`, `laser-*`, `crunch-*`, `boom-*`, `thud-*` and `field-*` are from Sci-Fi Sounds 1.0 by Kenney (www.kenney.nl), CC0 1.0 (public domain), downloaded 26 Nov 2026 and checked against their published file hashes. Credit is optional; the credits can list "Sound effects: Kenney.nl". `audio/sfx/blast-*`, `clang-1` and `glitch-1` were rendered by us from the sound bank in Earshot 0.4.1 (github.com/Leonxlnx/earshot, MIT): the renders are ours and the MIT licence covers Earshot's code, which the site doesn't ship. `tools/sfx/bank.py` lists which file came from which take.

## Free typing passages

`js/learn/passages.js` holds 149 passages in the public domain, copied word for word from Project Gutenberg's plain-text editions through the GITenberg mirror on GitHub: books by Lewis Carroll, Arthur Conan Doyle, Jane Austen, Mary Shelley, Bram Stoker, Robert Louis Stevenson, H. G. Wells, L. Frank Baum, Mark Twain, Rudyard Kipling, Herman Melville, Charles Dickens, J. M. Barrie, Jack London, Charles Darwin and Michael Faraday, all published before 1929, plus the Gettysburg Address, the Declaration of Independence and the preamble of the US Constitution. Only the Project Gutenberg texts were used, not its trademark or licence header.

## Cutscene textures (100-combo specials)

`assets/cine/snow.jpg` and `snow_nor.jpg` (Snow 02), `rock.jpg` and `rock_nor.jpg` (Dark Rock 02) `sky.jpg` (Qwantani Night Pure Sky, tone-mapped to an 8-bit equirectangular image), `metal.jpg` and `metal_nor.jpg` (Metal Plate) and `bluemetal.jpg` and `bluemetal_nor.jpg` (Blue Metal Plate) are from Poly Haven (polyhaven.com), CC0 1.0 (public domain), downscaled by us to 1K and 512 px. Credit is optional.

`assets/cine/earth_day.jpg` is NASA's Blue Marble land, ocean and ice map ("Land ocean ice 2048.jpg", NASA Goddard Space Flight Center / Visible Earth), 2048 x 1024, fetched from Wikimedia Commons (upload.wikimedia.org/wikipedia/commons/c/cd/Land_ocean_ice_2048.jpg). `assets/cine/earth_night.jpg` is NASA's Earth at night city-lights map ("The earth at night.jpg", NASA GSFC, from DMSP satellite data), the 1280 x 640 rendition from Wikimedia Commons (upload.wikimedia.org/wikipedia/commons/b/ba/The_earth_at_night.jpg). NASA imagery is not under copyright in the United States (NASA media usage guidelines); both are marked public domain on Commons. The Commons description pages couldn't be opened from the build machine, so check those two pages once before release.

## Sovereign Protocol: model, sword and moves

`assets/bosses/sovereign.glb` (the knight) and `assets/bosses/cyberblade.glb` (the Cyberblade of Aetherlight sword) were generated in Meshy (meshy.ai) by Gid on Meshy's free plan, so both are CC BY 4.0 and the game's credits must carry the line "3D models generated with Meshy (meshy.ai)". The arena props from the same week (pillar, tower, floor chunk, low cover, dock, satellite, citadel, docking ring) were made on the free plan too and carry the same credit; the ones in the game are in `assets/bosses/court/` (Sovereign's court). Bosses after these are made on Meshy Pro and belong to Gid with no credit needed (Gid, 3 Dec 2026).

`assets/bosses/sovereign-mixamo.json` holds the animations from Adobe Mixamo (mixamo.com) used on Sovereign Protocol: moves from the Great Sword, Pro Sword and Shield and Pro Melee Axe packs (his idle, walks, strafes, side-steps, hit reactions, casts, power-up, sweep, block, taunts and death). They were retargeted to the knight's rig and stored as keyframes, with the finger tracks dropped. Mixamo's terms let characters and animations be used royalty-free in games and other commercial projects, but not handed out as standalone animation files, so the JSON ships only inside the game.
