import time, json, sys
from playwright.sync_api import sync_playwright
INIT = ("try { for (const k of ['wpm-skip-intro','wpm-fell-in','wpm-boss-trained','buddy-met']) localStorage.setItem(k,'1'); } catch (e) {}"
        " window.__sbFull = true; { let s = 7; Math.random = () => ((s = Math.imul(s ^ (s >>> 15), 2654435761) >>> 0) / 4294967296); }")
tid = sys.argv[1]
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    ctx = b.new_context(viewport={'width': 640, 'height': 360}, bypass_csp=True); ctx.add_init_script(INIT)
    page = ctx.new_page(); page.on('pageerror', lambda e: print('ERR', e))
    page.goto('http://127.0.0.1:8812/index.html#/outbreaks'); page.wait_for_function('window._ob', timeout=60000)
    page.evaluate('_ob.clear(); _ob.wpm(90)')
    gid = page.evaluate("_ob.spawn('hydra', null, 3, 1)")
    page.evaluate(f"location.hash = '#/outbreak/' + encodeURIComponent({json.dumps(gid)})")
    page.wait_for_function('window._ob && _ob.state() && window.__sbLast', timeout=90000)
    time.sleep(3); page.evaluate('_ob.begin()'); time.sleep(4.5); page.evaluate('_ob.bot(90)')
    t0 = time.time()
    while time.time() - t0 < 40 and page.evaluate('(_ob.arena().scene.mates() || []).length') < 2: time.sleep(0.5)
    page.evaluate('_ob.bot(0); _ob.hold(true)'); time.sleep(1)
    CLEAR = "(() => { const f = _ob.fight(), st = f && f.state && f.state(); return !st || !(st.targets || []).some(x => x.kind === 'block' && x.left != null && x.left < 9000); })()"
    if not page.evaluate(CLEAR):
        page.evaluate('_ob.hold(false)'); t1 = time.time()
        while time.time() - t1 < 40 and not page.evaluate(CLEAR): time.sleep(0.3)
        time.sleep(1.5); page.evaluate('_ob.hold(true)'); time.sleep(1)
    page.evaluate("""(() => { const sc = _ob.arena().scene, md = sc.model(); window.__ev = [];
      const e0 = md.event; md.event = (n, d, t) => { if (Cine.active()) __ev.push(n + ' ' + JSON.stringify(d || {}).slice(0, 80)); return e0.call(md, n, d, t); };
      const fx = sc.cineCtx().fx; for (const key of Object.keys(fx)) if (typeof fx[key] === 'function' && !/^(update|info|clear|dispose|render|frame|tick)$/.test(key)) { const f0 = fx[key]; fx[key] = function (...a) { if (Cine.active()) __ev.push('fx.' + key + ' ' + (new Error().stack.split(String.fromCharCode(10)).slice(2, 5).map(x => x.trim().replace(/https?:[^ ]*[/]js[/]/, '')).join(' | '))); return f0.apply(this, a); }; }
      const F = _ob.fight(); for (const key of ['team', 'teamHit', 'hit', 'cast']) if (F && typeof F[key] === 'function') { const f0 = F[key]; F[key] = function (...a) { if (Cine.active()) __ev.push('fight.' + key + ' ' + JSON.stringify(a).slice(0, 80)); return f0.apply(this, a); }; }
      const B = sc.bots(); if (B && B.raid) for (const key of Object.keys(B.raid)) if (typeof B.raid[key] === 'function' && !/^(update|info|members|has|free|spheres)$/.test(key)) { const f0 = B.raid[key]; B.raid[key] = function (...a) { if (Cine.active()) __ev.push('raid.' + key + ' ' + JSON.stringify(a[0]).slice(0, 60)); return f0.apply(this, a); }; }
      const se0 = sc.event; sc.event = (n, d) => { if (Cine.active()) __ev.push('scene:' + n); return se0.call(sc, n, d); };
      const m = sc.mates()[0]; Cine.manual = true; Cine.play('team:%s', Object.assign({}, sc.teamCtx(m && m.name), { mode: 'outbreak' })); })()""" % tid)
    for k in range(45):
        page.evaluate('Cine.step(1/24)'); time.sleep(0.05)
        if k % 9 == 0: print(k, page.evaluate("(() => { const i = _ob.arena().scene.info(); return JSON.stringify({kit: i.kit, fx: i.fx}).slice(0, 400); })()"))
    print(json.dumps(page.evaluate('__ev.slice(0, 60)'), indent=0)); print(page.evaluate('JSON.stringify(_ob.fight().state().score || null)'))
    print(page.evaluate('JSON.stringify(_ob.arena().scene.info().acts)'))
    b.close()
