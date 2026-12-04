# Tests the page side of the server economy (js/state.js, js/net/account.js, js/app/lootbox.js, js/app/shop.js) against a
# stand-in Supabase (Gid, 5 Dec 2026). Every request to https://usbsqvozeamslyybdwie.supabase.co is answered by the
# fake below, which keeps a wallet the way server/supabase/005_economy.sql does. Nothing reaches the live project.
#
#   python3 tools/economy/test-client.py
import base64, json, os, re, threading, time, uuid
from functools import partial
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SB = 'https://usbsqvozeamslyybdwie.supabase.co'
TOKEN = 'sb-usbsqvozeamslyybdwie-auth-token'
UID = '11111111-1111-4111-8111-111111111111'

# prices from the generated catalogue, the same list the server uses
CAT = {}
for m in re.finditer(r"\('([^']+)', '([^']+)', '((?:[^']|'')*)', (\d+), (true|false), (true|false), (true|false)", open(os.path.join(ROOT, 'server/supabase/006_catalog.sql')).read()):
    CAT[m.group(1)] = {'price': int(m.group(4)), 'sale': m.group(5) == 'true', 'box': m.group(6) == 'true'}

class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

srv = ThreadingHTTPServer(('127.0.0.1', 0), partial(Handler, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = f'http://127.0.0.1:{srv.server_address[1]}/index.html'

passed, failed = 0, 0
def ok(cond, name, extra=None):
    global passed, failed
    if cond: passed += 1; print('  ok  ', name)
    else: failed += 1; print('  FAIL', name, '' if extra is None else json.dumps(extra, default=str)[:400])

def b64(o): return base64.urlsafe_b64encode(json.dumps(o).encode()).decode().rstrip('=')
def session():
    exp = int(time.time()) + 3600
    jwt = b64({'alg': 'HS256', 'typ': 'JWT'}) + '.' + b64({'sub': UID, 'role': 'authenticated', 'exp': exp, 'aud': 'authenticated'}) + '.sig'
    user = {'id': UID, 'email': 'gid@x.test', 'aud': 'authenticated', 'role': 'authenticated', 'app_metadata': {}, 'user_metadata': {}}
    return {'access_token': jwt, 'token_type': 'bearer', 'expires_in': 3600, 'expires_at': exp, 'refresh_token': 'r', 'user': user}

class Fake:
    """the Supabase project: auth, profiles, saves and the economy functions"""
    def __init__(self, owner=False, coins=4321, items=('bot-blush',)):
        self.owner = owner
        self.w = {'coins': coins, 'xp': 2500, 'items': sorted(CAT) if owner else list(items), 'pity': 3, 'opened': 0}
        self.save = {'data': {}, 'rev': 1}
        self.calls = []          # (fn, args)
        self.refs = set()
        self.fail_next = None    # fn name: abort the next call to it (lost connection)
        self.refuse_buy = False
    def state(self): return {**self.w, 'level': 5, 'owner': self.owner}
    def rpc(self, fn, a):
        w = self.w
        if fn == 'economy_state': return self.state()
        if fn == 'buy_item':
            it = CAT.get(a['p_item'])
            if self.refuse_buy or not it or not it['sale']: return {'ok': False, 'why': 'not for sale', 'coins': w['coins']}
            if a['p_item'] in w['items']: return {'ok': False, 'why': 'owned', 'coins': w['coins']}
            if w['coins'] < it['price']: return {'ok': False, 'why': 'coins', 'coins': w['coins']}
            w['coins'] -= it['price']; w['items'].append(a['p_item'])
            return {'ok': True, 'coins': w['coins'], 'item': a['p_item']}
        if fn == 'open_box':
            if w['coins'] < 1000: return {'ok': False, 'why': 'coins', 'coins': w['coins']}
            item = next(i for i, v in CAT.items() if v['box'] and 1500 <= v['price'] < 5000 and i not in w['items'])
            w['coins'] -= 1000; w['items'].append(item); w['pity'] += 1
            return {'ok': True, 'item': item, 'rarity': 'rare', 'fresh': True, 'refund': 0, 'pity': False, 'coins': w['coins'], 'pity_left': 30 - w['pity']}
        if fn in ('earn', 'claim_daily', 'finish_run', 'claim_gift', 'spend_coins', 'refund_spend'):
            ref = a.get('p_ref') or a.get('p_run_id') or a.get('p_day')
            if (fn, ref) in self.refs: return {'ok': True, 'repeat': True, 'paid': 0, 'coins': w['coins'], 'xp': w['xp']}
            self.refs.add((fn, ref)); self.paid_refs = getattr(self, 'paid_refs', []) + [ref]
            if fn == 'earn':
                c = min(a['p_coins'], 240); w['coins'] += c; w['xp'] += a['p_xp']
                return {'ok': True, 'paid': c, 'paid_xp': a['p_xp'], 'coins': w['coins'], 'xp': w['xp'], 'level': 5}
            if fn == 'claim_daily':
                w['coins'] += a['p_coins']; return {'ok': True, 'paid': a['p_coins'], 'coins': w['coins'], 'xp': w['xp']}
            if fn == 'finish_run':
                w['coins'] += 37; w['xp'] += 167; return {'ok': True, 'paid': 37, 'paid_xp': 167, 'coins': w['coins'], 'xp': w['xp'], 'level': 5}
            if fn == 'claim_gift':
                w['items'].append(a['p_item']); return {'ok': True, 'item': a['p_item']}
            if fn == 'spend_coins':
                w['coins'] -= a['p_amount']; self.spent = (a['p_ref'], a['p_amount']); return {'ok': True, 'coins': w['coins']}
            if fn == 'refund_spend':
                w['coins'] += self.spent[1]; return {'ok': True, 'paid': self.spent[1], 'coins': w['coins']}
        return {'ok': False, 'why': 'unknown'}

    def route(self, route):
        req = route.request
        url, method = req.url, req.method
        def reply(body, status=200):
            route.fulfill(status=status, content_type='application/json', body=json.dumps(body), headers={'access-control-allow-origin': '*'})
        if method == 'OPTIONS':
            return route.fulfill(status=200, headers={'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*'})
        if '/auth/v1/' in url:
            return reply(session()['user'] if '/user' in url else session())
        m = re.search(r'/rest/v1/rpc/(\w+)', url)
        if m:
            fn = m.group(1); args = json.loads(req.post_data or '{}')
            self.calls.append((fn, args))
            if self.fail_next == fn:
                self.fail_next = None
                return route.abort('connectionreset')
            return reply(self.rpc(fn, args))
        one = 'vnd.pgrst.object' in (req.headers.get('accept') or '')
        if '/rest/v1/profiles' in url:
            row = {'id': UID, 'name': 'Nemesis', 'birth_date': '1990-01-01', 'owner': self.owner, 'number': 1}
            return reply(row if one else [row])
        if '/rest/v1/saves' in url:
            if method == 'PATCH':
                body = json.loads(req.post_data or '{}'); self.save = {'data': body.get('data', {}), 'rev': body.get('rev', 1)}
                return reply([{'rev': self.save['rev']}])
            row = {'data': self.save['data'], 'rev': self.save['rev']}
            return reply(row if one else [row])
        return reply([])

def boot(p, fake, signed=True, hash='#/shop', extra=None):
    meta = {'id': UID, 'rev': 1, 'owner': fake.owner if fake else False, 'name': 'Nemesis', 'number': 1}
    init = {'wpm-skip-intro': '1'}
    if signed:
        init[TOKEN] = json.dumps(session()); init['wpm-account'] = json.dumps(meta)
        fake.save['rev'] = 1
    init.update(extra or {})
    p.goto(BASE + '#/settings')
    p.evaluate('kv => { localStorage.clear(); for (const [k, v] of Object.entries(kv)) localStorage.setItem(k, v); }', init)
    p.goto(BASE + hash); p.reload()
    p.wait_for_load_state('networkidle')

def synced(p, fake, ms=6000):
    # the page shows what the server holds, once every call has been answered
    end = time.time() + ms / 1000
    while time.time() < end:
        if p.evaluate('WPM.coins()') == fake.w['coins'] and p.evaluate("JSON.parse(localStorage.getItem('wpm-econ-queue') || '[]').length") == 0: return True
        time.sleep(0.2)
    return False

def wait(p, js, ms=6000):
    try: p.wait_for_function(js, timeout=ms); return True
    except Exception: return False

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    errors = []
    def page(fake):
        ctx = b.new_context(viewport={'width': 1366, 'height': 768}, bypass_csp=True)
        p = ctx.new_page()
        p.on('pageerror', lambda e: errors.append(str(e)))
        p.on('console', lambda m: m.type == 'error' and errors.append(m.text))
        hits = []
        def r(route):
            hits.append(route.request.url)
            if fake: fake.route(route)
            else: route.fulfill(status=200, body='[]')
        ctx.route(SB + '/**', r)
        return p, hits

    print('# a guest plays on this browser as before')
    p, hits = page(None)
    boot(p, None, signed=False)
    wait(p, '() => document.querySelector("[data-box-open]")')
    ok(len(hits) == 0, 'no Supabase request at all', hits[:3])
    c0 = p.evaluate('WPM.coins()')
    ok(p.evaluate('WPM.remote()') is False and 500 <= c0 < 700, f'local wallet: 500 coins plus the first sign-in reward ({c0})')
    r = p.evaluate("(() => { const it = REWARDS.shop.bot.find(x => x.id === 'bot-blush'); return WPM.buy(it); })()")
    ok(r['ok'] and p.evaluate("WPM.owns('bot-blush')") and p.evaluate('WPM.coins()') == c0 - 400, 'buying works locally (400 coins)', r)
    p.evaluate("WPM.addCoins(5000, 'task')")
    r = p.evaluate("(() => { const r = LootBox.open(REWARDS.shop.bot); return { sync: typeof r.then !== 'function', ok: r.ok } })()")
    ok(r['sync'] and r['ok'], 'the loot box rolls in the page, at once', r)
    p.context.close()

    print('# signed in: the wallet comes from the server')
    fake = Fake()
    p, hits = page(fake)
    boot(p, fake)
    ok(wait(p, '() => WPM.remote() && WPM.coins() === 4321'), 'coins are the server\'s 4,321', p.evaluate('WPM.coins()'))
    ok(p.evaluate("WPM.owns('bot-blush') && WPM.owns('desk-basic')"), 'owned items are the server\'s plus the free starters')
    ok(any(f == 'economy_state' for f, _ in fake.calls), 'economy_state called once signed in')
    ok(wait(p, '() => document.querySelector("[data-coins]") && document.querySelector("[data-coins]").textContent.replace(/\\D/g, "") === "4321"'), 'the shop shows 4,321')
    ok(not p.query_selector('[data-test]'), 'no test coins button')
    cached = json.loads(p.evaluate("localStorage.getItem('wpm-econ')") or '{}')
    ok(cached.get('coins') == 4321 and cached.get('id') == UID, 'the wallet is kept on this device for the next first paint')

    print('# buying')
    item = next(i for i, v in CAT.items() if v['sale'] and 600 <= v['price'] <= 900 and i.startswith('bot-'))
    price = CAT[item]['price']
    r = p.evaluate(f"WPM.buy(REWARDS.shop.bot.find(x => x.id === '{item}'))")
    ok(r['ok'] and p.evaluate(f"WPM.owns('{item}')"), f'{item} shows as bought at once')
    ok(wait(p, f"() => WPM.coins() === {4321 - price}") and fake.w['coins'] == 4321 - price, f'the server took {price} and the page agrees')
    ok(('buy_item', {'p_item': item}) in fake.calls, 'buy_item sent with the item id only (the server has the price)')
    fake.refuse_buy = True
    item2 = next(i for i, v in CAT.items() if v['sale'] and 600 <= v['price'] <= 900 and i.startswith('bot-') and i != item)
    before = p.evaluate('WPM.coins()')
    r = p.evaluate(f"WPM.buy(REWARDS.shop.bot.find(x => x.id === '{item2}'))")
    ok(wait(p, f"() => !WPM.owns('{item2}') && WPM.coins() === {before}"), 'a purchase the server refuses is put back (item gone, coins back)')
    fake.refuse_buy = False

    print('# the loot box')
    n = len(fake.calls)
    p.click('[data-box-open]')
    ok(wait(p, '() => document.querySelector("dialog.lb-open")'), 'the box opens')
    boxed = [a for f, a in fake.calls[n:] if f == 'open_box']
    ok(len(boxed) == 1 and boxed[0].get('p_ref'), 'open_box sent once with a box id', boxed)
    won = fake.w['items'][-1]
    ok(p.evaluate(f"WPM.owns('{won}')") and wait(p, f"() => WPM.coins() === {fake.w['coins']}"), f"the server's item ({won}) and coins land in the page")
    title = p.evaluate("document.querySelector('dialog.lb-open').getAttribute('aria-label')")
    ok('Rare' in title, 'the dialog shows the server\'s rarity', title)
    p.keyboard.press('Escape')
    fake.w['coins'] = 500
    p.evaluate("WPM.setWallet({ coins: 500 })")
    r = p.evaluate("LootBox.open(REWARDS.shop.bot)")
    ok(not r['ok'] and r['reason'] == 'coins', 'no box without 1,000 coins, and no call made')

    print('# earning')
    fake.w['coins'] = 1000; p.evaluate("WPM.setWallet({ coins: 1000 })")
    n = len(fake.calls)
    p.evaluate("WPM.addCoins(50, 'task'); WPM.addXP(70)")
    ok(wait(p, "() => WPM.coins() === 1050"), 'a task: 50 coins shown')
    earns = [a for f, a in fake.calls[n:] if f == 'earn']
    ok(len(earns) == 1 and earns[0]['p_reason'] == 'task' and earns[0]['p_coins'] == 50 and earns[0]['p_xp'] == 70 and earns[0]['p_ref'],
       'one earn call: task, 50 coins and 70 XP together, with a reward id', earns)
    p.evaluate("WPM.addCoins(100000, 'task')")
    ok(wait(p, "() => WPM.coins() === 1290"), "an over-the-cap reward shows what the server paid (240), not 100,000", p.evaluate('WPM.coins()'))
    n = len(fake.calls)
    r = p.evaluate("WPM.record({ mode: 'time-60', wpm: 80, acc: 96, correct: 400, keys: 417, ms: 60000 })")
    ok(synced(p, fake), "a typing run (and the tasks and achievements it finishes): the page shows the server's total", [p.evaluate('WPM.coins()'), fake.w['coins']])
    runs = [a for f, a in fake.calls[n:] if f == 'finish_run']
    ok(len(runs) == 1 and runs[0]['p_mode'] == 'time-60' and runs[0]['p_correct'] == 400 and runs[0]['p_ms'] == 60000 and len(runs[0]['p_run_id']) >= 8, 'finish_run sent with the run', runs)
    ok(not any(f == 'earn' and a['p_reason'] in ('typing', 'level up') for f, a in fake.calls[n:]), 'no separate earn for the run or a level-up')
    n = len(fake.calls)
    c1 = fake.w['coins']
    p.evaluate("WPM.addCoins(40, 'streak'); WPM.addXP(40)")
    ok(synced(p, fake) and fake.w['coins'] == c1 + 40, 'the daily streak reward lands')
    daily = [a for f, a in fake.calls[n:] if f == 'claim_daily']
    ok(len(daily) == 1 and daily[0]['p_day'] == p.evaluate('WPM.day()'), 'claim_daily sent with the player\'s date', daily)

    print('# spending and refunds')
    n = len(fake.calls)
    c1 = fake.w['coins']
    p.evaluate("WPM.spend(60, 'superboss')")
    p.evaluate("WPM.addCoins(60, 'refund')")
    ok(synced(p, fake) and fake.w['coins'] == c1, "a Superboss item that didn't land costs nothing in the end")
    sp = [a for f, a in fake.calls[n:] if f == 'spend_coins']; rf = [a for f, a in fake.calls[n:] if f == 'refund_spend']
    ok(len(sp) == 1 and len(rf) == 1 and rf[0]['p_ref'] == sp[0]['p_ref'], 'the refund names the spend it gives back')

    print('# a hand-edited save changes nothing')
    p.evaluate("(() => { const d = JSON.parse(localStorage.getItem('wpm-player-v1')); d.coins = 999999; d.owned.push('holo-earth'); localStorage.setItem('wpm-player-v1', JSON.stringify(d)); })()")
    p.reload(); p.wait_for_load_state('networkidle')
    ok(synced(p, fake) and not p.evaluate("WPM.owns('holo-earth')") and p.evaluate('WPM.coins()') < 999999, "after a reload the server's wallet wins", p.evaluate('[WPM.coins(), WPM.owns("holo-earth")]'))

    print('# a lost connection: the reward goes again later and pays once')
    synced(p, fake)
    fake.fail_next = 'earn'
    c1 = fake.w['coins']
    p.evaluate("WPM.addCoins(30, 'achievement')")
    time.sleep(1.5)
    q = json.loads(p.evaluate("localStorage.getItem('wpm-econ-queue')") or '[]')
    ok(len(q) == 1 and q[0]['fn'] == 'earn', 'the unanswered reward waits in wpm-econ-queue', q)
    ref = q[0]['args']['p_ref'] if q else None
    p.reload(); p.wait_for_load_state('networkidle')
    ok(wait(p, "() => !JSON.parse(localStorage.getItem('wpm-econ-queue') || '[]').length"), 'after a reload it is sent again')
    sent = [a for f, a in fake.calls if f == 'earn' and a.get('p_ref') == ref]
    ok(len(sent) == 2 and fake.paid_refs.count(ref) == 1 and synced(p, fake), 'same reward id both times, paid once', [len(sent), fake.paid_refs.count(ref)])
    p.context.close()

    print('# owner: every item from the server, no test coins')
    fake = Fake(owner=True, coins=0)
    p, hits = page(fake)
    boot(p, fake)
    ok(wait(p, f"() => WPM.remote() && WPM.owned().length >= {len(CAT)}"), f'the owner owns all {len(CAT)} items', p.evaluate('WPM.owned().length'))
    ok(p.evaluate("WPM.owns('holo-rush') && WPM.owns('bot-armor-ember') && WPM.owns('bot-raze')"), 'room, bot part and bot all owned')
    ok(p.evaluate("typeof WPM.testCoins !== 'function' || (WPM.testCoins(true), !WPM.testing())") is True, 'test coins do nothing with the server economy (or are gone)')
    ok(not p.query_selector('[data-test]'), 'no test coins button in the shop')
    p.context.close()

    real = [e for e in errors if 'connectionreset' not in e.lower() and 'failed to fetch' not in e.lower() and 'err_connection_reset' not in e.lower()]
    ok(not real, 'no page errors', real[:5])
    b.close()

srv.shutdown()
print(f'\n{passed} passed, {failed} failed')
raise SystemExit(1 if failed else 0)
