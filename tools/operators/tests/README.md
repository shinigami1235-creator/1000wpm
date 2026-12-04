# Operator test scripts

Headless Chrome checks for the operators, written in Claude's container on 4 Dec 2026. No web server runs there, so each script serves the repo's files through Playwright route interception (`serve` in `lab_test.py`; the others borrow it). Chrome: `/usr/bin/google-chrome` with `--use-gl=swiftshader --enable-unsafe-swiftshader`. They set `wpm-skip-intro`, `wpm-fell-in` and `wpm-boss-trained` to skip the intro.

| Script | Checks |
|---|---|
| `lab_test.py OUTDIR` | Operator page, each base in idle, typing, victory and cover |
| `stage_test.py [ROOT]` | OpStage with three operators, full and bust framing |
| `fps.py ROOT BASE` | Frame time on the Operator page |
| `face_test.py`, `hair_test.py` | Face shapes, skin tones, the female hairstyles in poses |
| `av_test.py` | Portraits (`Avatar.thumb`) |
| `quick.py OUTDIR [BASE]` | One Operator page shot plus bone heights (caught the female's folded legs) |
| `posetry.py POSES.json OUTDIR` | Try pose values (`_lab.op()._pose`) from three angles |
| `room3.py` | My Room at a chosen tier |
| `tm.py` | The Typemaster panel with given lines |
| `lineup_test.py` | The pre-fight line-up and duel face-off (written by the line-up agent) |

The paths inside point at `/home/claude/1000wpm` and `/home/claude/optest`; change ROOT to wherever the repo is checked out. Frame times from swiftshader are only good for comparing scenes, not real speed.
