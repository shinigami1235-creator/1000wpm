# Brief for agents working on Stormtyper operators (4 Dec 2026)

Read all of this before you start.

## The project
- Stormtyper is a browser typing game for Art (@10000wpm), built by Gid. Repo: `shinigami1235-creator/1000wpm`, plain JS, no build step, three.js from `lib/three` through an import map, served on GitHub Pages. You have your own git worktree of it. Pages are lazy-loaded through `js/app/lazy.js` (groups of scripts per page).
- Players are "operators" in an organisation called CTRL. Fights are bot vs boss (small hovering bots); the operator characters (3D humans) don't fight. Art's rule: operators show in the profile picture, the victory scene, the leaderboard and the room (My Room). Gid just asked for operators in these places too: result screens, a pre-fight line-up, a duel face-off intro, team-up cut-ins, My Room, the profile, a leaderboard podium, and Art as the Typemaster NPC in the story.
- The look is TRON-style cyber: near-black, mostly white text, the theme colour (green by default, `Theme.hex('accent')`) as an accent only. Crisp, high-contrast, no haze.

## Operator code you will use (already on main)
- `js/app/operator3d.js`, global `Operator`: `Operator.create(THREE, preset, { lite })` returns an operator; `op.group` goes in your scene; `op.at(anim, t)` holds an animation frame (use it every frame with your own clock, as `js/app/op-stage.js` does), `op.play(anim)` + `op.update(dt)` blends instead; `op.once(oneShot)`; `op.height()`, `op.headY()`, `op.bones.Head`, `op.dispose()`.
  - Animations (`Operator.ANIMS`): idle, walk, type (typing at its glowing keyboard), victory, cheer, proud (hands on hips), defeat (kneeling, down). One-shots (`Operator.ONCE`): attack, cast, cover, heal, revive, dodge, hit.
  - Win poses: `Operator.CELEBRATIONS` = victory (free), cheer, proud. The preset field `celebrate` holds the player's pick.
  - Presets: `Operator.defaults(base)` (base male, female or catbyte), `Operator.clean(p)`, `Operator.mine()` (the player's own saved operator with unowned shop gear removed), `Operator.random(seed)` (a look for a simulated player, same every time for the same seed), `Operator.locked(p)`.
  - Models: `Operator.loadModels(THREE, 'lite'|'full', [base], hairStyle)` loads a body and its hair. Full bodies are 2-3 MB, lite 0.75-0.95 MB. Use lite for anything but the player's own big view. Never show more than about 4 operators in one scene.
- `js/app/op-stage.js`, global `OpStage`: `await OpStage.mount(hostEl, { ops: [{ preset, anim, x, z, rot, scale, t }], frame: 'full'|'waist'|'bust', lite, light: 'studio'|'room', still, yaw, fov })` gives a transparent canvas filling `hostEl` with the operators lit and framed, drawing only while visible. `anim: 'celebrate'` plays the preset's own win pose. Returns `{ set(ops), play(i, anim), pause(on), render(), canvas, ops, dispose() }`. Prefer it over a new renderer. If you need something it can't do, add it to OpStage in a small, backwards-compatible way and say so in your report.
- Scripts load with `await Lazy.need('operator')` (Operator + OpStage + kb-shots). three.js loads by `import('three')`.
- `js/app/avatar.js`, global `Avatar`: `Avatar.thumb(look, size)` returns a cached portrait image URL of an operator's face (look `{ me: preset }` or a seed / `{ bot: id }` for others). Cheap; use it for small faces (rows, chips, cut-ins) instead of live 3D.
- The Graphics setting (Typing options): check how other code reads it (`grep -rn "graphics" js/app/settings.js js/app/*.js`) and on Low use a still frame or a portrait instead of live 3D. Respect `prefers-reduced-motion` (OpStage already does).

## Gid's rules
- He doesn't read code; judge things by how they look and play. Follow his standing rules: UI text plain and short, no em dashes, no padding or reassurance lines, labels are names. Caps headings/labels/buttons as the site already does.
- The player never scrolls to reach a start button; a fight's main typing words keep the centre of the screen. Don't clutter screens.
- Duels and fights must not lag: never load a model in the middle of a fight. Load before the countdown or show a portrait.
- Test visually and measure frame time. No local web server is allowed in this container (background `http.server` is denied); instead serve files with Playwright route interception. Working example: `/home/claude/optest/stage_test.py` (change ROOT to your worktree path). Headless Chrome: `executable_path='/usr/bin/google-chrome'`, args `--use-gl=swiftshader --enable-unsafe-swiftshader`. Set localStorage `wpm-skip-intro`, `wpm-fell-in`, `wpm-boss-trained` to '1' to skip the intro. The machine has 2 cores and several agents share it, so keep test runs few and short, and close the browser each time.
- Look at your own screenshots (Read tool on the PNG) before you call anything done, and fix what looks wrong: clipping, floating feet, faces cut off, text overlapping, an operator covering the words.
- Don't edit `MODELS.md`, the project docs or `js/app/operator3d.js` (if you truly need a change there, keep it tiny and additive and list it in your report). Don't touch unrelated features; another Claude session is working on team-ups, settings and recaps at the same time, so keep your diff focused.
- Before you finish: `git fetch origin && git merge origin/main`, fix conflicts, re-run a quick check, then commit on your own branch with a message that starts with what changed for the player and quotes Gid ("Gid, 4 Dec 2026: do all"), ending with these two lines:
  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_01MQWzxW2nqvEZ7dMC5jMTJg
  Do NOT push. The main session merges and pushes.
- Your final report: branch name and last commit hash, files changed, what the player sees (2-5 plain sentences), paths of your best screenshots (copy them to `/home/claude/agent-shots/<your-task>/`), measured frame time where it matters, and anything left undone or that Gid should decide.
