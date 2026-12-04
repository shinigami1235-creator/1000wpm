import asyncio, sys, os, json
from playwright.async_api import async_playwright
ROOT = '/home/claude/wt/lineup'; OUT = '/tmp/lu'
src = open('/home/claude/optest/lab_test.py').read().split('async def main')[0].replace("ROOT = '/home/claude/1000wpm'", f"ROOT = '{ROOT}'"); sa = sys.argv; sys.argv = ['x', '/tmp/st']; ns = {}; exec(src, ns); sys.argv = sa; serve = ns['serve']
WHAT = sys.argv[1] if len(sys.argv) > 1 else 'boss'
FT = """() => { window._ft = []; const t0 = performance.now(); let l = t0; const f = n => { const e = document.querySelector('.lu'); window._ft.push([e ? (e.classList.contains('on') ? 'lu' : 'mount') : 'other', n - l, Math.round(n - t0)]); l = n; if (window._ft.length < 600) requestAnimationFrame(f); }; requestAnimationFrame(f); }"""
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
        pg = await b.new_page(viewport={'width': 1280, 'height': 800}); logs = []
        pg.on('console', lambda m: logs.append(m.type + ': ' + m.text)); pg.on('pageerror', lambda e: logs.append('PAGEERROR: ' + str(e)))
        await pg.route('http://game.test/**', serve)
        await pg.goto('http://game.test/index.html')
        await pg.evaluate("() => { for (const k of ['wpm-skip-intro','wpm-fell-in','wpm-boss-trained']) localStorage.setItem(k, '1'); localStorage.setItem('wpm-operator', JSON.stringify({ v: 1, base: 'female', hair: { style: 'bun' } })); }")
        async def waitready():
            for i in range(90):
                await asyncio.sleep(1)
                if await pg.evaluate("() => !!(window.Lineup && Lineup.ready(Lineup.crowd()))"): print('ready after', i + 1, 's'); return True
            print('never ready'); return False
        if WHAT == 'boss':
            await pg.goto('http://game.test/index.html#/boss'); await pg.reload()
            await waitready()
            await asyncio.sleep(2)
            mode = sys.argv[2] if len(sys.argv) > 2 else 'shots'
            if mode == 'shots':
                await pg.evaluate("() => { Lineup.test.u = 0.4; Lineup.test.cap = 90000; }")
                await pg.click('[data-k="join"]')
                await asyncio.sleep(0.05); print("lu?", await pg.evaluate("() => !!document.querySelector('.lu')")); await pg.wait_for_selector(".lu.on", timeout=180000); await asyncio.sleep(1.5)
                await pg.screenshot(path=f'{OUT}/boss_page.png')
                st = pg.locator('.boss-stage')
                for u in [0.4, 1.4, 2.0, 2.3, 2.45]:
                    await pg.evaluate(f"() => {{ Lineup.test.u = {u}; }}"); await asyncio.sleep(0.9)
                    await st.screenshot(path=f'{OUT}/boss_u{u}.png')
                await pg.evaluate("() => { window._cnt = []; const iv = setInterval(() => { const c = document.querySelector('.wb-count'); window._cnt.push((document.querySelector('.lu') ? 'L' : '-') + (c ? c.textContent : '.')); if (window._cnt.length > 40) clearInterval(iv); }, 100); Lineup.test.u = null; }")
                await asyncio.sleep(0.5); await st.screenshot(path=f'{OUT}/boss_cut1.png')
                print('count', await pg.evaluate("() => window._cnt.join(' ')"))
                await asyncio.sleep(1.5); await st.screenshot(path=f'{OUT}/boss_cut2.png')
                print('count', await pg.evaluate("() => window._cnt.join(' ')"))
                print('readyAt left', await pg.evaluate("() => document.querySelector('.wb-count') ? document.querySelector('.wb-count').textContent : 'no count'"))
            else:
                await pg.evaluate(FT)
                await pg.click('[data-k="join"]')
                await asyncio.sleep(14)
                ft = await pg.evaluate("() => window._ft")
                print(' '.join(f"{x[0][0]}{x[1]:.0f}@{x[2]}" for x in ft[:80]))
                for k in ['mount', 'lu', 'other']:
                    xs = sorted(x[1] for x in ft if x[0] == k)
                    if xs: print(k, 'n', len(xs), 'median %.1f p90 %.1f max %.1f' % (xs[len(xs)//2], xs[int(len(xs)*0.9)], xs[-1]))
        if WHAT in ('duel', 'showdown'):
            await pg.goto('http://game.test/index.html#/duel'); await pg.reload(); await asyncio.sleep(3)
            await pg.evaluate("async () => { await Lazy.need('lineup'); await Lineup.warm(Lineup.crowd); Lineup.test.cap = 90000; Lineup.test.u = 0.5; }")
            await waitready()
            await pg.evaluate("() => { location.hash = '#/duel/" + ('quick' if WHAT == 'duel' else 'showdown/quick') + "'; }")
            await pg.wait_for_selector('.lu.on', timeout=180000); await asyncio.sleep(2)
            await pg.screenshot(path=f'{OUT}/{WHAT}_page.png')
            st = pg.locator('[data-stage]')
            for u in [0.5, 1.9]:
                await pg.evaluate(f"() => {{ Lineup.test.u = {u}; }}"); await asyncio.sleep(1.5)
                await st.screenshot(path=f'{OUT}/{WHAT}_u{u}.png')
            await pg.evaluate("() => { Lineup.test.u = null; }")
            await asyncio.sleep(2); await pg.screenshot(path=f'{OUT}/{WHAT}_cut.png')
        if WHAT in ('rush', 'sb'):
            await pg.goto('http://game.test/index.html#/outbreaks'); await pg.reload(); await asyncio.sleep(4)
            rows = await pg.evaluate("() => OutbreakNet.list().map(r => ({ gid: r.gid, size: r.size, eng: OutbreakData.SIZES[r.size].engine, full: r.full, n: (r.ops || []).length }))")
            print(rows[:8])
            row = next((r for r in rows if r['eng'] == ('rush' if WHAT == 'rush' else 'sb') and not r['full']), None) or next(r for r in rows if r['eng'] == ('rush' if WHAT == 'rush' else 'sb'))
            await pg.evaluate("async () => { await Lazy.need('lineup'); await Lazy.need('boss'); await Lineup.warm(Lineup.crowd); Lineup.test.cap = 90000; Lineup.test.u = 0.5; }")
            await waitready()
            await pg.evaluate(f"() => {{ location.hash = '#/outbreak/{row['gid']}'; }}")
            for i in range(30):
                await asyncio.sleep(2)
                st = await pg.evaluate("() => [!!document.querySelector('.lu'), !!document.querySelector('.lu.on'), Lineup.test.late || 0, !!window.RushPage]")
                print(i, st, [l[:200] for l in logs if 'rror' in l][-3:])
                if st[1]: break
            if WHAT == 'sb':
                await asyncio.sleep(12); await pg.keyboard.press('Enter')
            await pg.wait_for_selector('.lu.on', timeout=240000); await asyncio.sleep(2)
            await pg.screenshot(path=f'{OUT}/{WHAT}_page.png')
            await pg.evaluate("() => { Lineup.test.u = 2.4; }"); await asyncio.sleep(1.5)
            await pg.screenshot(path=f'{OUT}/{WHAT}_push.png')
            await pg.evaluate("() => { Lineup.test.u = null; }")
            await asyncio.sleep(3); await pg.screenshot(path=f'{OUT}/{WHAT}_cut.png')
        if WHAT == 'perf':
            await pg.goto('http://game.test/index.html#/boss'); await pg.reload()
            await waitready(); await asyncio.sleep(3)
            # 1) the line-up held on screen over the cover: its own frames, draw calls and triangles
            await pg.evaluate("""() => { const d = document.createElement('div'); d.id = 'luhost'; d.style.cssText = 'position:fixed;left:40px;top:100px;width:1200px;height:460px;z-index:9999'; document.body.append(d);
              const ops = ['you', 'kilo', 'pixel', 'moss'].map((n, i) => ({ you: !i, name: n, preset: i ? Operator.random(n) : Operator.mine(), bot: i ? BotKit.random(n) : BotKit.mine() }));
              Lineup.test.cap = 90000; Lineup.test.u = 1.0; Lineup.test.rec = []; Lineup.squad(d, ops).then(() => d.remove()); }""")
            for i in range(90):
                await asyncio.sleep(1)
                if await pg.evaluate("() => Lineup.test.rec.length > 60"): break
            rec = await pg.evaluate("() => Lineup.test.rec")
            g = sorted(rec[i+1][0]-rec[i][0] for i in range(5, len(rec)-1))
            print('LINEUP held: frames', len(rec), 'calls', rec[-1][1], 'tris', rec[-1][2], 'gap median %.1f p90 %.1f' % (g[len(g)//2], g[int(len(g)*.9)]))
            await pg.evaluate("() => { Lineup.test.u = null; Lineup.test.rec = null; Lineup.test.cap = 0; }"); await asyncio.sleep(2)
            # 2) the real thing: Join, the line-up, the cut, then the fight
            await pg.evaluate(FT)
            await pg.click('[data-k="join"]')
            await asyncio.sleep(16)
            ft = await pg.evaluate("() => window._ft")
            print('late', await pg.evaluate("() => Lineup.test.late || 0"))
            print(' '.join(f"{x[0][0]}{x[1]:.0f}@{x[2]}" for x in ft[:70]))
            for k in ['mount', 'lu', 'other']:
                xs = sorted(x[1] for x in ft if x[0] == k)
                if xs: print(k, 'n', len(xs), 'median %.1f p90 %.1f max %.1f' % (xs[len(xs)//2], xs[int(len(xs)*0.9)], xs[-1]))
            print('arena', await pg.evaluate("() => { const sc = window._wb && _wb.sceneCtl(); const i = sc && sc.info ? sc.info() : null; return i ? [i.calls, i.tris] : null; }"))
        if WHAT == 'alone':
            await pg.goto('http://game.test/index.html#/boss'); await pg.reload()
            await waitready(); await asyncio.sleep(2)
            await pg.evaluate(FT)
            await pg.evaluate("""() => { const d = document.createElement('div'); d.style.cssText = 'position:fixed;left:40px;top:100px;width:1200px;height:460px;z-index:9999'; document.body.append(d);
              const ops = ['you', 'kilo', 'pixel', 'moss'].map((n, i) => ({ you: !i, name: n, preset: i ? Operator.random(n) : Operator.mine(), bot: i ? BotKit.random(n) : BotKit.mine() }));
              Lineup.test.cap = 60000; Lineup.test.rec = []; Lineup.test.u = 1.0; window._luT = performance.now(); Lineup.squad(d, ops).then(() => { window._luDone = performance.now() - window._luT; }); }""")
            for i in range(60):
                await asyncio.sleep(1)
                if await pg.evaluate("() => Lineup.test.rec.length > 40"): break
            ft = await pg.evaluate("() => window._ft")
            print('done after', await pg.evaluate("() => window._luDone"))
            rec = await pg.evaluate("() => Lineup.test.rec")
            print('line-up frames', len(rec), 'calls/tris', rec[-1][1:] if rec else None, 'gaps', [round(rec[i+1][0]-rec[i][0]) for i in range(len(rec)-1)])
            print(' '.join(f"{x[0][0]}{x[1]:.0f}@{x[2]}" for x in ft[:80]))
            for k in ['mount', 'lu']:
                xs = sorted(x[1] for x in ft if x[0] == k)
                if xs: print(k, 'n', len(xs), 'median %.1f p90 %.1f max %.1f' % (xs[len(xs)//2], xs[int(len(xs)*0.9)], xs[-1]))
        for l in logs:
            if 'error' in l.lower() or 'lineup' in l.lower(): print(l[:300])
        await b.close()
asyncio.run(main())
