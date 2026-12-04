import asyncio, os, mimetypes, base64
from playwright.async_api import async_playwright
ROOT = '/home/claude/1000wpm'; OUT = '/tmp/shopshots'
mimetypes.add_type('model/gltf-binary', '.glb'); mimetypes.add_type('image/webp', '.webp')
async def serve(route):
    path = route.request.url.split('://', 1)[1].split('/', 1)[1].split('?')[0].split('#')[0] or 'index.html'
    f = os.path.join(ROOT, path)
    if not os.path.isfile(f): return await route.fulfill(status=404, body='')
    await route.fulfill(status=200, body=open(f, 'rb').read(), headers={'content-type': mimetypes.guess_type(f)[0] or 'application/octet-stream'})
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
        pg = await b.new_page(viewport={'width': 1440, 'height': 900}); logs = []
        pg.on('console', lambda m: logs.append(m.type + ': ' + m.text))
        await pg.route('http://game.test/**', serve)
        await pg.goto('http://game.test/index.html')
        await pg.evaluate("() => { for (const [k, v] of [['wpm-skip-intro','1'],['wpm-fell-in','1'],['wpm-boss-trained','1']]) localStorage.setItem(k, v); }")
        await pg.goto('http://game.test/index.html#/lab'); await pg.reload(); await asyncio.sleep(5)
        for base, extra in [('male', ''), ('female', ''), ('catbyte', ''), ('male_dark', "p.base='male'; p.skinTone='#583425'; p.face={jawWidth:1,noseWidth:1,lipFullness:1};"), ('female_bun', "p.base='female'; p.hair={style:'bun',streak:'#943061'}; p.skinTone='#b27e60';")]:
            bb = base.split('_')[0]
            url = await pg.evaluate(f"async () => {{ WPM.testCoins(true); if (!WPM.owns('op-catbyte')) WPM.buy(REWARDS.shop.gear.find(g => g.id === 'op-catbyte')); const p = Operator.defaults('{bb}'); {extra} return await Avatar.thumb({{ me: p, owned: ['op-catbyte'] }}, 256); }}")
            if url and ',' in url: open(f'{OUT}/portrait_{base}.png', 'wb').write(base64.b64decode(url.split(',', 1)[1])); print(base, 'ok', url[:30])
            else: print(base, 'no url', url)
        print('nav avk', await pg.evaluate("() => document.querySelector('#nav-me img').dataset.avk"), await pg.evaluate("() => JSON.stringify(Avatar.mine()).slice(0,120)"))
        for l in logs:
            if 'avatar' in l.lower() or 'error' in l.lower(): print(l[:200])
        await b.close()
asyncio.run(main())
