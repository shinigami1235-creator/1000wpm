# Checks the launch cleanup (Gid, 5 Dec 2026): a player who isn't an owner sees none of the old test switches (test
# coins, RoomTiers.TEST, the battery test switch, ?battery=, ?streamer=, the Hangar's battery tests, the World
# Boss's Skip to phase), and an owner account still owns every item, room and bot and uses no battery.
#
#   python3 tools/review/launch-cleanup-check.py [out-dir for screenshots]
import json, os, sys, threading
from functools import partial
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = sys.argv[1] if len(sys.argv) > 1 else None

class H(SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = ThreadingHTTPServer(('127.0.0.1', 0), partial(H, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = f'http://127.0.0.1:{srv.server_address[1]}/index.html'

passed = failed = 0
def ok(c, name, extra=None):
    global passed, failed
    if c: passed += 1; print('  ok  ', name)
    else: failed += 1; print('  FAIL', name, '' if extra is None else json.dumps(extra, default=str)[:300])

OWNER = {'wpm-account': json.dumps({'id': 'owner-test', 'owner': True, 'name': 'Nemesis', 'number': 1})}
OLD_TEST = {'wpm-player-v1': json.dumps({'coins': 9999999, 'owned': ['desk-basic', 'chair-basic', 'monitor-basic', 'keyboard-basic', 'bot-blush', 'bot-shell-mint'],
                                         'test': {'real': 1234, 'bought': ['bot-blush']}, 'profile': {'name': 'Tester'}})}

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    errors = []
    def open_page(store, path, w=1366, h=768):
        ctx = b.new_context(viewport={'width': w, 'height': h}, bypass_csp=True)
        ctx.route('https://usbsqvozeamslyybdwie.supabase.co/**', lambda r: r.fulfill(status=200, body='[]'))
        p = ctx.new_page()
        p.on('pageerror', lambda e: errors.append(f'{path}: {e}'))
        p.on('console', lambda m: m.type == 'error' and errors.append(f'{path}: {m.text}'))
        init = {'wpm-skip-intro': '1', **store}
        p.add_init_script(f"if (!sessionStorage.getItem('seeded')) {{ for (const [k, v] of Object.entries({json.dumps(init)})) localStorage.setItem(k, v); sessionStorage.setItem('seeded', '1'); }}")
        p.goto(BASE + path)
        p.wait_for_load_state('networkidle')
        p.wait_for_timeout(1500)
        return p
    def shot(p, name):
        if OUT: os.makedirs(OUT, exist_ok=True); p.screenshot(path=os.path.join(OUT, name + '.png'))

    for who, store in (('player', {}), ('owner', OWNER)):
        print(f'# {who}')
        own = who == 'owner'
        p = open_page(store, '?coins=test&battery=off&streamer=1#/shop')
        p.wait_for_selector('[data-items] .item', timeout=15000)
        ok(not p.query_selector('[data-test], .test-coins'), 'shop: no Test coins button')
        ok(p.evaluate("typeof WPM.testCoins === 'undefined' && typeof WPM.testing === 'undefined'"), 'no test coins in WPM')
        ok(p.evaluate('WPM.coins()') < 9999999, '?coins=test does nothing', p.evaluate('WPM.coins()'))
        ok(p.evaluate('WPM.owner()') is own, f'WPM.owner() is {own}')
        cat = p.evaluate("[...REWARDS.shop.gear, ...REWARDS.shop.bot, ...REWARDS.shop.bots, ...REWARDS.shop.battery].map(x => x.id)")
        n_owned = p.evaluate(f"{json.dumps(cat)}.filter(id => WPM.owns(id)).length")
        ok((n_owned == len(cat)) if own else (n_owned < 5), f'owns {n_owned} of {len(cat)} gear, bot parts, bots and cells')
        shot(p, f'{who}-shop')
        p.context.close()

        p = open_page(store, '?roomtest=on#/room')
        p.wait_for_timeout(2500)
        ok(p.evaluate("typeof RoomTiers !== 'undefined' && RoomTiers.TEST === undefined"), 'RoomTiers.TEST is gone')
        ok(not p.query_selector('.rm-test'), 'no "Test: all open" badge')
        ok(p.evaluate("localStorage.getItem('wpm-roomtest')") is None, '?roomtest= stores nothing')
        n_room = p.evaluate("RoomItems.catalog.filter(i => WPM.owns(i.id)).length")
        n_all = p.evaluate("RoomItems.catalog.length")
        ok((n_room == n_all) if own else (n_room == 0), f'owns {n_room} of {n_all} room items')
        shot(p, f'{who}-room')
        # the room tier list: every tier open for an owner, only tier 1 at level 1 for a player
        p.evaluate("(document.querySelector('[data-tiers], [data-open=tiers], .rm-tiersbtn') || {}).click && document.querySelector('[data-tiers], [data-open=tiers], .rm-tiersbtn').click()")
        p.wait_for_timeout(600)
        shot(p, f'{who}-room-tiers')
        p.context.close()

        p = open_page(store, '?battery=off&streamer=1#/hangar')
        p.wait_for_timeout(2500)
        ok(not p.query_selector('[data-bat-off], [data-bat-test], .hg-bat-tests'), 'hangar: no battery test buttons')
        why = p.evaluate("window.Battery ? Battery.why() : null")
        ok(why == ('owner' if own else ''), f'battery: why = {why!r}')
        ok(p.evaluate("localStorage.getItem('wpm-streamer')") is None and p.evaluate("localStorage.getItem('wpm-battery-off')") is None, '?battery= and ?streamer= store nothing')
        bots = p.evaluate("Object.keys(BotKit.BOTS).filter(id => BotKit.ownsBot(id)).length")
        ok(bots == 6 if own else bots == 1, f'owns {bots} of 6 bots')
        shot(p, f'{who}-hangar')
        p.context.close()

        p = open_page(store, '#/boss')
        p.wait_for_timeout(3000)
        ok(not p.query_selector('.wb-skip, [data-k="skip"]'), 'World Boss: no Skip to phase')
        shot(p, f'{who}-boss')
        p.context.close()

    print('# a browser that had test coins on')
    p = open_page(OLD_TEST, '#/shop')
    ok(p.evaluate('WPM.coins()') >= 1234 and p.evaluate('WPM.coins()') < 2000, 'goes back to the real balance', p.evaluate('WPM.coins()'))
    ok(not p.evaluate("WPM.owns('bot-blush')") and p.evaluate("WPM.owns('bot-shell-mint')"), 'loses what test coins bought, keeps what it really bought')
    ok('"test"' not in (p.evaluate("localStorage.getItem('wpm-player-v1')") or ''), 'the save no longer has test coins')
    p.context.close()

    ok(not errors, 'no page errors', errors[:5])
    b.close()
srv.shutdown()
print(f'\n{passed} passed, {failed} failed')
raise SystemExit(1 if failed else 0)
