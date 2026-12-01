"""Terminal mode stills of the Superbosses: python3 tools/terminal/sb_stills.py OUTDIR W H BOSS[,BOSS] [PORT]
For each boss: 1_fight (mid-fight with an attack on the alert row), 2_finish (the finisher's ASCII cut),
3_result (the result card). Run it under the render lock."""
import sys, time, os
from playwright.sync_api import sync_playwright
OUT = sys.argv[1]; W = int(sys.argv[2]); H = int(sys.argv[3]); BOSSES = sys.argv[4].split(','); PORT = sys.argv[5] if len(sys.argv) > 5 else '8798'
os.makedirs(OUT, exist_ok=True)
INIT = """for (const k of ['wpm-skip-intro','wpm-fell-in','wpm-boss-trained','buddy-met']) localStorage.setItem(k,'1');
localStorage.setItem('wpm-typing', JSON.stringify({display: 'terminal'}));"""
def shot(pg, name):
    pg.evaluate("document.querySelectorAll('.buddy, .modal-drop, .ach-pop, .toast').forEach(b => b.remove())")
    pg.screenshot(path=os.path.join(OUT, name + '.png')); print('saved', name, flush=True)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome')
    for boss in BOSSES:
        ctx = b.new_context(viewport={'width': W, 'height': H})
        ctx.add_init_script(INIT)
        pg = ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append('console: ' + m.text) if m.type == 'error' else None)
        pg.goto(f'http://localhost:{PORT}/index.html#/superboss/stream/{boss}/normal')
        pg.wait_for_function("() => window._sb && document.querySelector('.sbt-top')", timeout=30000); time.sleep(1)
        pg.evaluate("_sb.start()"); time.sleep(3.6)
        pg.evaluate("_sb.bot(95)")
        pg.evaluate("_sb.support('overclock', 'nova_k')"); time.sleep(4)
        pg.evaluate("_sb.phase(2)"); time.sleep(1.5)
        # wait for an attack on the alert row
        t0 = time.time()
        while time.time() - t0 < 30:
            s = pg.evaluate("document.querySelector('.wbt-alert').dataset.s")
            if s == 'red': break
            time.sleep(0.15)
        shot(pg, f'{boss}_1_fight')
        # the end: low HP, then the bot types the finish phrase
        pg.evaluate("_sb.hp(0.01)"); time.sleep(0.4)
        pg.wait_for_function("() => _sb.state().status === 'won'", timeout=40000)
        time.sleep(0.9); shot(pg, f'{boss}_2_finish')
        pg.evaluate("_sb.bot(0)"); time.sleep(2.2); shot(pg, f'{boss}_3_result')
        print(boss, 'errors:', errs[:6], flush=True)
        ctx.close()
    b.close()
