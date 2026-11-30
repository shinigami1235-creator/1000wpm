# Third-party data

## World map outline

`js/app/world-110m.js` is built by `tools/map/build_world.py` from the Natural Earth 1:110m Cultural Vectors, Admin 0 Countries (`ne_110m_admin_0_countries.geojson`, nvkelso/natural-earth-vector on GitHub). Natural Earth is in the public domain: https://www.naturalearthdata.com/about/terms-of-use/

The time zone to country table in the same file comes from the IANA time zone database `zone.tab`, which is also in the public domain.

## Monkeytype word lists

`js/words-mt.js` holds Monkeytype's English word lists, `english` (200 words, Monkeytype's default) and `english_1k` (1,000 words), copied on 24 Nov 2026 from github.com/monkeytypegame/monkeytype, `frontend/static/languages/`. The Monkeytype repository is under the GNU GPL 3.0. These lists are common English words in frequency order; credit goes to Monkeytype. The typing test, races and reel mode use them; the site's own lists stay as the Expanded word set.

## Anime.js

`lib/anime/anime-lite.esm.min.js` is Anime.js 4.5.0 by Julian Garnier: only `animate`, `createAnimatable` and `scrambleText`, bundled with esbuild from the npm package (sha256 435466b04fe081c53b53a4076a2f481ef1b7ec96897c5a8b5fb2cf7985b75699) so no visitor loads it from a CDN and pages skip the 119 KB full bundle. MIT licence, in `lib/anime/LICENSE.md`. `js/app/motion.js` loads it after the page is up.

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

## World Boss stage textures

`assets/wb/tex/` holds textures from Poly Haven (polyhaven.com), CC0 1.0 (public domain), shrunk by `tools/wb/textures.py` and `tools/wb/hdri.py`: `floor_*` is Concrete Floor Damaged 01, `conc_*` Cracked Concrete, `debris_*` Concrete Debris, `metal_*` Blue Metal Plate, `plate_*` Metal Plate, `steel_*` Metal Plate 02, `grate_*` Rusty Metal Grid and `rock_*` Dark Rock 02. `hall_env.jpg` is a tone-mapped copy of the Dresden Station Night HDRI and `sky.jpg` of Qwantani Night (Pure Sky). The models in `assets/wb/*.glb` are ours, made in code by `tools/wb/kit.py`.

## Free typing passages

`js/learn/passages.js` holds 149 passages in the public domain, copied word for word from Project Gutenberg's plain-text editions through the GITenberg mirror on GitHub: books by Lewis Carroll, Arthur Conan Doyle, Jane Austen, Mary Shelley, Bram Stoker, Robert Louis Stevenson, H. G. Wells, L. Frank Baum, Mark Twain, Rudyard Kipling, Herman Melville, Charles Dickens, J. M. Barrie, Jack London, Charles Darwin and Michael Faraday, all published before 1929, plus the Gettysburg Address, the Declaration of Independence and the preamble of the US Constitution. Only the Project Gutenberg texts were used, not its trademark or licence header.
