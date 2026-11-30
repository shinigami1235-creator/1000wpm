"""fx_shots.py OUT [effects]: a still of each word effect in a World Boss fight line, 1280x720.
Each effect is put on the word 3 ahead of the one you're on and caught a quarter second after it lands
(the clock slows to a crawl for the shot). Vanishing is put on the word you're on and caught mid-fade
after two letters. Uses tools/boss/shotlib.py.
  python3 tools/typing/fx_shots.py /tmp/fx crossed,fog,vanish"""
import sys, time, os
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'boss'))
from shotlib import *
out = sys.argv[1]
FX = (sys.argv[2] if len(sys.argv) > 2 else 'crossed,fog,flicker,drift,scramble,redacted,mirror,upside,vanish').split(',')
os.makedirs(out, exist_ok=True)
S = 0.35
with sync_playwright() as p:
    b, page, errs = open_page(p, 1280, 720, S, '#/boss')
    page.evaluate("localStorage.setItem('wpm-typing', JSON.stringify({ fxRate: 'rare' }))")
    time.sleep(real(S, 3)); hide(page)
    page.keyboard.press('Enter'); time.sleep(real(S, 6)); hide(page)
    page.evaluate("document.querySelectorAll('.toast, .toasts > *').forEach(t => t.remove())")
    for k in range(5):
        w = page.evaluate("_wb.line(1)[0]"); page.keyboard.type(w + ' ', delay=60)
    # no random effects while shooting: only the one put on the line
    page.evaluate("TypeOpts.set('fx', 'off')")
    # game seconds from landing to the shot (each call into the page costs some under the software renderer)
    WAIT = {'scramble': 0.2, 'flicker': 0.15, 'drift': 1.25, 'redacted': 0.5}
    for id in FX:
        hide(page)
        page.evaluate("_wb.wfx(0, null)")
        for k in range(2):
            w = page.evaluate("_wb.line(1)[0]"); page.keyboard.type(w + ' ', delay=60)
        page.keyboard.type(page.evaluate("_wb.line(1)[0]")[:2], delay=40)
        speed(page, 0.03 if id in ('scramble', 'flicker') else 0.1)
        if id == 'vanish':
            page.keyboard.press('Backspace'); page.keyboard.press('Backspace')
            # a plain word of 5 letters or more, so there's something left to fade
            for k in range(12):
                w = page.evaluate("_wb.line(1)[0]")
                if len(w) >= 5 and not page.evaluate("_wb.tagAt(0)"): break
                page.keyboard.type(w + ' ', delay=60)
            page.evaluate("_wb.wfx(0, 'vanish')")
            page.keyboard.type(page.evaluate("_wb.line(1)[0]")[:2], delay=40)
            game_wait(page, 0.2)
        else:
            page.evaluate("_wb.wfx(3, '%s')" % id)
            game_wait(page, WAIT.get(id, 0.25))
        speed(page, 0.02)
        page.screenshot(path=f"{out}/fx-{id}.png")
        speed(page, S)
        page.keyboard.press('Backspace'); page.keyboard.press('Backspace')
    print('fx stats', page.evaluate("_wb.fxStats()"))
    print('errors', errs[:6])
    b.close()
