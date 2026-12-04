# Review scripts

Screenshots and checks Claude runs on the game in its container. All of them need the repo served on port 8812
(`python3 -m http.server 8812` from the repo root) and Chrome with Playwright. The game's pages need `bypass_csp=True`
and the init script that skips the intro (see `home.py`).

| Script | What it does |
|---|---|
| `check-video.py VIDEO...` | Counts brightness reversals (flicker) and near-black frames in a render, and writes an 8-frame contact sheet to /tmp/chk_NAME/sheet.png. The rule: no flicker above about 3 Hz, no black frames |
| `card-shots.py OUTDIR name=query...` | Stills of the card test page (tools/cards) at set poses, for example `front=ry=0&rx=0` or `back=side=back` |
| `card-clip.py` | 6.4 s of the card turning, flipping to the back and back again, as frames in /tmp/card/clip (join them with ffmpeg at 30 fps) |
| `coll.py` | The Collection page at 1920x1080, 1366x768 and 390x844, with the page height and how many thumbnails drew |
| `home.py` | The home page's welcome section, desktop and phone |
| `wbfit.py` | World Boss layout sizes at 16:9 sizes (does the fight end above the bottom of the screen) |
| `term3.py` | Terminal mode screenshots |
| `sbs2.py` | The Superboss stream view (the camera slot and its simulated events) |
| `probe.py` | Traces fx, model and raid calls while a cutscene plays, to find what fires a stray effect |

World Boss raid team-up stills use `tools/teamup/wb-stills.py`, which serves the repo's files itself (no web server). Team-up renders use `tools/teamup/record.py` (one team-up per run, under `flock /home/claude/wt/render.lock`).
