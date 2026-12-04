"""Face shapes, skin tones and hairstyles on the Operator page: stills of each (route-served, no server)."""
import asyncio, sys, os, json
sys.path.insert(0, '/home/claude/optest')
from lab_test import serve
from playwright.async_api import async_playwright
OUT = '/tmp/facetest'; os.makedirs(OUT, exist_ok=True)
async def wait(pg, js, n=120):
    for _ in range(n):
        if await pg.evaluate(js): return True
        await asyncio.sleep(1)
    return False
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
        pg = await b.new_page(viewport={'width': 1440, 'height': 900})
        logs = []; pg.on('console', lambda m: logs.append(m.type + ': ' + m.text)); pg.on('pageerror', lambda e: logs.append('PAGEERROR: ' + str(e)))
        await pg.route('http://game.test/**', serve)
        await pg.goto('http://game.test/index.html')
        await pg.evaluate("""() => { for (const [k, v] of [['wpm-skip-intro','1'],['wpm-fell-in','1'],['wpm-boss-trained','1']]) localStorage.setItem(k, v); localStorage.setItem('wpm-operator', JSON.stringify({ v: 1, base: 'female' })); }""")
        await pg.goto('http://game.test/index.html#/lab'); await pg.reload()
        print('model', await wait(pg, "() => !!(window._lab && _lab.op() && _lab.op().model && _lab.op().hasHair)"))
        stage = pg.locator('[data-stage]')
        await pg.evaluate("() => _lab.at('idle', 0.4)"); await asyncio.sleep(0.5)
        await pg.screenshot(path=f'{OUT}/page.png')
        # the face panel, opened (zooms in)
        await pg.click('[data-facebox] summary'); await asyncio.sleep(0.8)
        await pg.evaluate("() => _lab.at('idle', 0.4)"); await asyncio.sleep(0.5)
        await pg.screenshot(path=f'{OUT}/page_face.png')
        set_ = lambda js: pg.evaluate("(x) => { const o = _lab.op(); const P = o.preset; Object.assign(P, x); o.set(P); _lab.at('idle', 0.4); }", js)
        for k in ['jawWidth', 'chinLength', 'chinProjection', 'cheekbones', 'noseWidth', 'noseLength', 'noseBridge', 'lipFullness', 'mouthWidth', 'eyeSize', 'eyeSpacing', 'eyeTilt', 'browHeight', 'noseRound', 'jawSoft', 'upperLip']:
            for v in (-1, 1):
                await set_({'face': {k: v}}); await asyncio.sleep(0.35)
                await stage.screenshot(path=f'{OUT}/f_{k}_{"m" if v < 0 else "p"}.png')
        await set_({'face': {}}); await asyncio.sleep(0.3); await stage.screenshot(path=f'{OUT}/f_none.png')
        for i, t in enumerate(['', '#f3d5bf', '#c48a63', '#865436', '#47291a']):
            await set_({'skinTone': t}); await asyncio.sleep(0.35)
            await stage.screenshot(path=f'{OUT}/s_{i}.png')
        await set_({'skinTone': ''})
        await pg.click('[data-facebox] summary'); await asyncio.sleep(0.5)
        for st in ['wave', 'bun', 'shag']:
            await pg.evaluate("(s) => { const o = _lab.op(); const P = o.preset; P.hair.style = s; o.set(P); }", st)
            ok = await wait(pg, f"() => _lab.op().hasHair && document.querySelector('[data-hair] [aria-pressed=true]') !== null", 60)
            await asyncio.sleep(1.5)
            for v, a in [('front', 0), ('side', 1.5708), ('back', 3.1416)]:
                await pg.evaluate(f"() => {{ _lab.at('idle', 0.4); _lab.view({a}, 3.2, 1.3); }}"); await asyncio.sleep(0.4)
                await stage.screenshot(path=f'{OUT}/h_{st}_{v}.png')
            for an, t in [('type', 1.0), ('victory', 0.3), ('cover', 0.5)]:
                await pg.evaluate(f"() => {{ _lab.at('{an}', {t}); _lab.view(0.8, 3.2, 1.3); }}"); await asyncio.sleep(0.4)
                await stage.screenshot(path=f'{OUT}/h_{st}_{an}.png')
            if st == 'wave': await pg.screenshot(path=f'{OUT}/page_wave.png')
        for l in logs:
            if 'error' in l.lower() or 'warn' in l.lower(): print(l[:300])
        await b.close()
asyncio.run(main())
