"""The battery in the real pages, on a sped-up clock: Hangar repair and ad, the World Boss entry lockout and bot
switch, idle never firing while you type, the warning and a key cancelling it, the knockout, rejoining with
another bot, streamer mode and the training raid. Fails on any page error.

  BASE=http://localhost:8813/ python3 tools/boss/battery_flow.py"""
import json, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from shotlib import open_page, game_wait, speed, BASE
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

fails = []
def ok(c, what):
    print(('ok   ' if c else 'FAIL ') + what, flush=True)
    if not c: fails.append(what)

# wait in game time until cond (a JS expression) holds, up to most seconds; true if it did
def until(page, cond, most):
    t0 = page.evaluate('performance.now()')
    while page.evaluate('performance.now()') - t0 < most * 1000:
        if page.evaluate(cond): return True
        time.sleep(0.3)
    return bool(page.evaluate(cond))
def text(page, sel): return page.inner_text(sel).lower()
# a surprise gift can open on the Hangar; close it so it doesn't take the clicks
def shut(page): page.evaluate("document.querySelectorAll('dialog[open]').forEach(d => d.close())")
t = int(time.time() * 1000)
SEED = {'v': 1, 'day': '', 'paid': 0, 'ads': 0, 'raid': 'orbit', 'bots': {'orbit': {'c': 0.1, 'at': t, 'rep': True}, 'nova': {'c': 0.9, 'at': t, 'rep': False}}}
with sync_playwright() as p:
    b, page, errs = open_page(p, 1366, 660, S=1, route='#/hangar')
    page.evaluate("s => { localStorage.setItem('wpm-battery', s); localStorage.setItem('wpm-bot', JSON.stringify({ active: 'orbit', bots: {} })); }", json.dumps(SEED))
    page.reload(); page.wait_for_selector('[data-bat-rush]', timeout=60000)
    # the Hangar: a locked bot, the ad adds 40% and unlocks it, a rush repair fills it
    ok(page.evaluate("Battery.info('orbit').locked"), 'hangar: orbit starts under repair')
    ok('undergoing repairs' in text(page, '[data-bat]'), 'hangar: repair screen shown')
    shut(page); page.click('[data-bat-ad]'); time.sleep(0.5)
    ok(abs(page.evaluate("Battery.info('orbit').level") - 0.5) < 0.01 and not page.evaluate("Battery.info('orbit').locked"), 'hangar: ad +40% unlocks')
    coins = page.evaluate('WPM.coins()'); price = page.evaluate("Battery.price('orbit').price")
    shut(page); page.click('[data-bat-rush]'); time.sleep(0.5)
    ok(page.evaluate("Battery.info('orbit').level") == 1 and page.evaluate('WPM.coins()') == coins - price, f'hangar: rush repair fills it for {price} coins')
    # the second repair today costs x1.5, and the panel says so
    page.evaluate("Battery.knockout('orbit')"); time.sleep(1.5)
    shown = page.inner_text('[data-bat] [data-bat-price]').replace(',', '')
    ok(shown == '450' and 'x1.5 now' in text(page, '[data-bat]'), f'hangar: second repair today 450 (x1.5), shows {shown}')
    # the test switch: no battery in this browser until it's flipped back
    shut(page); page.click('[data-bat-off]'); time.sleep(0.5)
    ok(page.evaluate('Battery.off() && Battery.info("orbit").exempt') and 'battery off (test)' in text(page, '[data-bat]'), 'hangar: test switch turns the battery off')
    shut(page); page.click('[data-bat-off]'); time.sleep(0.5)
    ok(page.evaluate('!Battery.off() && Battery.info("orbit").locked'), 'hangar: test switch back on')
    # the World Boss entry: a locked raid bot can't join; switching to a charged one can
    page.evaluate("Battery.knockout('orbit'); Battery.setRaidBot('orbit')")
    page.goto(BASE + 'index.html#/boss'); page.wait_for_selector('[data-rbot=nova]', timeout=60000)
    ok(page.evaluate("document.querySelector('[data-k=join]').disabled"), 'cover: join disabled for a bot under repair')
    page.keyboard.press('Enter'); time.sleep(1)
    ok(page.evaluate("!document.querySelector('.wb')"), 'cover: Enter does not join with it')
    page.click('[data-rbot=nova]')
    ok(not page.evaluate("document.querySelector('[data-k=join]').disabled"), 'cover: join enabled after switching to nova')
    page.click('[data-k=join]'); wait_js(page, 'window._wb && window._wb.bat')
    ok(page.evaluate('_wb.bat.id()') == 'nova' and page.evaluate("Battery.info('nova').raiding"), 'raid: nova raids and drains')
    # typing every 2 s of game time for 3 minutes on a 6x clock: the idle clock never warns
    time.sleep(4); speed(page, 3)
    page.evaluate("window.__hits = 0; const h = Battery.hit; Battery.hit = n => { window.__hits += n || 1; return h(n); }")
    lv0, pn0 = page.evaluate("[Battery.info('nova').level, performance.now()]")
    worst = 0
    for k in range(90):
        page.keyboard.type('a'); game_wait(page, 2)
        st = page.evaluate('_wb.bat.idle()'); worst = max(worst, st['ms'])
        if st['state'] != 'ok' or page.evaluate('_wb.bat.out()'): break
    ok(page.evaluate("_wb.bat.idle().state") == 'ok' and not page.evaluate('_wb.bat.out()'), f'raid: typing every 2 s, never warned (longest gap counted {worst / 1000:.1f} s)')
    lvl, pn1, hits = page.evaluate("[Battery.info('nova').level, performance.now(), window.__hits]")
    mins = (pn1 - pn0) / 60000; want = mins / 30 + hits * 0.005
    ok(abs((lv0 - lvl) - want) < 0.012, f'raid: {mins:.1f} min of raid time and {hits} hits drained {lv0 - lvl:.3f} (expected {want:.3f}: 30 min a battery, 0.5% a hit)')
    # stop typing: the warning comes at 45 s, a key cancels it (a slower clock, so the check lands inside the 10 s)
    speed(page, 2); page.keyboard.type('a'); game_wait(page, 30)
    ok(page.evaluate("_wb.bat.idle().state") == 'ok', 'raid: no warning 30 s in')
    ok(until(page, "_wb.bat.idle().state === 'warn' && !!document.querySelector('.wb-idle')", 40), 'raid: idle warning once 45 s are counted')
    page.keyboard.type('a'); time.sleep(0.5)
    ok(page.evaluate("_wb.bat.idle().state") == 'ok' and not page.evaluate("!!document.querySelector('.wb-idle')") and not page.evaluate('_wb.bat.out()'), 'raid: a key cancels the warning')
    # the Esc menu and the scoreboard don't count
    page.click('[data-k=boardbtn]'); game_wait(page, 70)
    ok(page.evaluate("_wb.bat.idle().state") == 'ok', 'raid: 70 s with the scoreboard open: no warning')
    page.click('[data-k=close]'); time.sleep(0.5); page.keyboard.type('a')
    # idle out: knocked out, battery 0, under repair, the lockout screen
    until(page, '!!_wb.bat.out()', 120)
    out = page.evaluate('_wb.bat.out()')
    ok(out and out['why'] == 'idle', 'raid: knocked out after 55 s')
    ok(page.evaluate("Battery.info('nova').level") < 0.001 and page.evaluate("Battery.info('nova').locked"), 'raid: battery 0 and under repair')
    page.wait_for_selector('.wb-out', timeout=120000)
    ok('knocked out for idling' in text(page, '.wb-out'), 'raid: lockout screen shown')
    # rejoin with another charged bot: straight back into the raid with it
    speed(page, 1)
    page.click('.wb-out [data-rbot=kite]'); wait_js(page, "window._wb && window._wb.bat && _wb.bat.id() === 'kite'")
    ok(True, 'raid: rejoined with kite from the lockout screen')
    # ?battery=off: the raid has no battery and no idle clock; ?battery=on brings it back
    page.goto(BASE + 'index.html?battery=off#/boss'); page.wait_for_selector('[data-k=join]'); time.sleep(1)
    ok('battery off (test)' in text(page, '[data-k=bat]'), '?battery=off: entry says Battery off (test)')
    shut(page); page.click('[data-k=join]'); wait_js(page, 'window._wb && window._wb.bat')
    ok(page.evaluate('_wb.bat.id()') is None and page.evaluate('_wb.bat.idle()') is None, '?battery=off: no drain, no idle clock')
    page.goto(BASE + 'index.html?battery=on#/hangar'); time.sleep(1)
    ok(not page.evaluate('Battery.off()'), '?battery=on: battery back')
    # streamer mode: no battery, no idle clock
    page.evaluate("Battery.streamer(true)"); page.goto(BASE + 'index.html#/hangar'); time.sleep(1)
    page.goto(BASE + 'index.html#/boss'); page.wait_for_selector('[data-k=join]'); time.sleep(1)
    ok('no battery in streamer mode' in text(page, '[data-k=bat]'), 'streamer: entry says No battery in streamer mode')
    shut(page); page.click('[data-k=join]'); wait_js(page, 'window._wb && window._wb.bat')
    ok(page.evaluate('_wb.bat.id()') is None and page.evaluate('_wb.bat.idle()') is None, 'streamer: no drain, no idle clock')
    page.evaluate("Battery.streamer(false)")
    # the training raid: no battery
    page.goto(BASE + 'index.html#/hangar'); time.sleep(1)
    page.goto(BASE + 'index.html#/boss/training'); page.wait_for_selector('[data-k=join]'); shut(page); page.click('[data-k=join]')
    wait_js(page, 'window._wb && window._wb.bat')
    ok(page.evaluate('_wb.bat.id()') is None and page.evaluate('_wb.bat.idle()') is None, 'training: no drain, no idle clock')
    e = [x for x in errs if 'favicon' not in x]
    ok(not e, f'no page errors {e[:4]}')
    b.close()
print(f'{len(fails)} failed')
sys.exit(1 if fails else 0)
