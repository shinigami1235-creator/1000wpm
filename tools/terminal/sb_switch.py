"""Superboss: the 3D stream view still works, and F2 switches mid-fight both ways: python3 sb_switch.py OUTDIR [PORT]"""
import sys, time, os, json
from playwright.sync_api import sync_playwright
OUT = sys.argv[1]; PORT = sys.argv[2] if len(sys.argv) > 2 else '8798'; os.makedirs(OUT, exist_ok=True)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    ctx = b.new_context(viewport={'width': 1280, 'height': 720})
    ctx.add_init_script("for (const k of ['wpm-skip-intro','wpm-fell-in','wpm-boss-trained','buddy-met']) localStorage.setItem(k,'1'); localStorage.setItem('wpm-typing', JSON.stringify({display:'combat'}));")
    pg = ctx.new_page(); errs = []
    pg.on('console', lambda m: errs.append('console: ' + m.text) if m.type in ('error', 'warning') else None)
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(f'http://localhost:{PORT}/index.html#/superboss/stream/hydra/normal')
    pg.wait_for_function("() => window._sb", timeout=60000); time.sleep(8)
    pg.evaluate("_sb.start()"); time.sleep(3.5); pg.evaluate("_sb.bot(90)"); time.sleep(5)
    num = "() => { const i = _sb.scene() || {}; const c = document.querySelector('.sb-arena canvas'); return { hp: _sb.state().hp, status: _sb.state().status, combo: _sb.state().art.combo, term: !!document.querySelector('.sbt-top'), canvas: c ? [c.width, c.height, getComputedStyle(c).display] : null, terminal: !!i.terminal, shot: i.shot || null, calls: i.mem ? i.mem.programs : null }; }"
    a = pg.evaluate(num); pg.screenshot(path=os.path.join(OUT, 'sb_combat.png'))
    pg.keyboard.press('F2'); time.sleep(4); bb = pg.evaluate(num); pg.screenshot(path=os.path.join(OUT, 'sb_to_terminal.png'))
    pg.keyboard.press('F2'); time.sleep(8); c = pg.evaluate(num); pg.screenshot(path=os.path.join(OUT, 'sb_back_to_combat.png'))
    time.sleep(10); d = pg.evaluate(num); pg.screenshot(path=os.path.join(OUT, 'sb_back_to_combat_18s.png')); print('18s', json.dumps(d, default=str), flush=True)
    print(json.dumps({'combat': a, 'terminal': bb, 'back': c}, default=str)[:900], 'errors', errs[:4], flush=True)
    b.close()
