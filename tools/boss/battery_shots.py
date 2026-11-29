"""Screenshots of the World Boss battery (js/app/battery.js): the Hangar with batteries at different levels,
the World Boss entry with a bot under repair and the switcher, the raid HUD cell and its low warnings,
the idle warning and knockout, the battery running out, and the lockout screen.

  BASE=http://localhost:8813/ python3 tools/boss/battery_shots.py OUT [WxH ...] [--only hangar,cover,raid,idle,drain]

Prints page errors per size; exits 1 if there were any."""
import json, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from shotlib import open_page, game_wait, hide, speed, BASE
from playwright.sync_api import sync_playwright

# wait for a JS expression to hold (polling page.evaluate: wait_for_function evals a string, which the CSP blocks)
def wait_js(page, cond, most=120):
    t0 = time.time()
    while time.time() - t0 < most:
        try:
            if page.evaluate(cond): return True
        except Exception: pass
        time.sleep(0.25)
    raise TimeoutError(cond)

args = [a for a in sys.argv[1:] if not a.startswith('--')]
OUT = args[0]
SIZES = [tuple(map(int, s.split('x'))) for s in args[1:]] or [(1920, 940), (1366, 660), (390, 844)]
ONLY = next((a.split('=', 1)[1].split(',') for a in sys.argv if a.startswith('--only=')), None)
os.makedirs(OUT, exist_ok=True)
want = lambda k: not ONLY or k in ONLY

def seed(raid='orbit', active='orbit'):
    t = int(time.time() * 1000)
    bat = {'v': 1, 'day': '', 'paid': 0, 'ads': 0, 'raid': raid, 'bots': {
        'pixel': {'c': 0.72, 'at': t, 'rep': False}, 'nova': {'c': 0.1535, 'at': t, 'rep': False},
        'orbit': {'c': 0.1, 'at': t, 'rep': True}, 'beep': {'c': 0.04, 'at': t, 'rep': False},
        'raze': {'c': 0.45, 'at': t, 'rep': False}}}
    return ("try { if (!sessionStorage.getItem('bat-seeded')) { localStorage.setItem('wpm-battery', %s); localStorage.setItem('wpm-bot', %s); sessionStorage.setItem('bat-seeded', '1'); } } catch (e) {}"
            % (json.dumps(json.dumps(bat)), json.dumps(json.dumps({'active': active, 'bots': {}}))))

def shot(page, name, w):
    # the game clock nearly stops while the (slow, software-rendered) screenshot is taken, so a moment stays put
    hide(page)
    S = page.evaluate('window.__S'); speed(page, 0.002)
    page.screenshot(path=os.path.join(OUT, f'{name}_{w}.png'), timeout=180000)
    speed(page, S)
    print('  saved', name, w, flush=True)

bad = 0
with sync_playwright() as p:
    for (w, h) in SIZES:
        b, page, errs = open_page(p, w, h, S=1, route='#/hangar')
        page.context.add_init_script(seed())
        page.evaluate(seed()); page.reload()
        if want('hangar'):
            time.sleep(8); shot(page, 'hangar', w)
            # the panel scrolled to the battery on a phone
            if w < 700: page.evaluate("document.querySelector('[data-bat]').scrollIntoView({ block: 'center' })"); time.sleep(1); shot(page, 'hangar-panel', w)
        if want('cover'):
            page.goto(BASE + 'index.html#/boss'); time.sleep(4); shot(page, 'cover-repair', w)
            if w < 700: page.evaluate("document.querySelector('[data-k=bat]').scrollIntoView({ block: 'center' })"); time.sleep(0.5); shot(page, 'cover-repair-scrolled', w)
            page.click('[data-rbot=nova]'); time.sleep(0.5); shot(page, 'cover-switched', w)
        if want('raid') or want('idle') or want('drain'):
            page.goto(BASE + 'index.html#/boss'); time.sleep(3)
            page.click('[data-rbot=nova]'); page.click('[data-k=join]')
            wait_js(page, 'window._wb && window._wb.bat')
            time.sleep(9)
            page.keyboard.type('a', delay=50)
            if want('raid'):
                shot(page, 'raid-hud', w)
                page.evaluate('_wb.bat.drain(15000)'); time.sleep(0.6); shot(page, 'raid-low15', w)
                page.evaluate('_wb.bat.drain(Battery.TUNE.raidMin * 60000 * 0.1)'); time.sleep(0.6); shot(page, 'raid-low5', w)
            if want('idle'):
                page.keyboard.type('a', delay=50)   # the idle clock starts over here
                page.evaluate('_wb.bat.hold(true); _wb.bat.idleFor(45000)')
                speed(page, 0.1); game_wait(page, 0.6); shot(page, 'idle-warn', w)
                page.evaluate('_wb.bat.idleFor(7000)'); game_wait(page, 0.3); shot(page, 'idle-warn-late', w)
                page.evaluate('_wb.bat.idleFor(3000)')
                marks = [0.06, 0.3, 0.7, 1.3]
                for k, gs in enumerate(marks):
                    game_wait(page, gs - (marks[k - 1] if k else 0)); shot(page, f'knock-{k}', w)
                speed(page, 1); time.sleep(4); shot(page, 'lockout-idle', w)
                if w < 700: page.evaluate("document.querySelector('.wb-out-card').scrollTop = 400"); time.sleep(0.4); shot(page, 'lockout-idle-scrolled', w)
            if want('drain') and not want('idle'):
                page.keyboard.type('a', delay=50)
                speed(page, 0.1)
                page.evaluate('_wb.bat.drain(Battery.TUNE.raidMin * 60000)')
                marks = [0.4, 0.9, 1.4, 1.9, 2.5]
                for k, gs in enumerate(marks):
                    game_wait(page, gs - (marks[k - 1] if k else 0)); shot(page, f'drain-{k}', w)
                speed(page, 1); time.sleep(4); shot(page, 'lockout-drain', w)
        e = [x for x in errs if 'favicon' not in x]
        print(w, 'errors:', e[:6], flush=True)
        bad += len(e)
        b.close()
sys.exit(1 if bad else 0)
