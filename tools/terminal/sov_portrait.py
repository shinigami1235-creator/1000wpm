"""Sovereign Protocol alone on black for term_art (ascii_art.py): the 3D fight with everything but the knight and his sword
hidden, a fixed camera, a frame from his panel strike's wind-up (the sword up in his right hand, arms out).
python3 sov_portrait.py OUTDIR [port]   writes OUTDIR/sovereign.png (and pose_0..4.png, the frames round it)"""
import sys, time, os, shutil
from playwright.sync_api import sync_playwright
OUT = sys.argv[1]; PORT = sys.argv[2] if len(sys.argv) > 2 else '8802'
os.makedirs(OUT, exist_ok=True)
def wait(pg, expr, timeout=200):
    t0 = time.time()
    while time.time() - t0 < timeout:
        try:
            if pg.evaluate(expr): return True
        except Exception: pass
        time.sleep(0.1)
    raise TimeoutError(expr)
# keep the knight (the model's group) and the sword (the props child at the sword's scale); hide the rest every render
HIDE = """(() => { const M = _sb.model(), g = M.group, P = M.props; let sc = g; while (sc.parent) sc = sc.parent;
  const sw = P.children.find(c => Math.abs(c.scale.x - 15 * 0.34) < 0.01);
  const keep = o => { for (let x = o; x; x = x.parent) if (x === g || x === sw) return true; return false; };
  const anc = o => { for (const y of [g, sw]) for (let x = y; x; x = x.parent) if (x === o) return true; return false; };
  const hide = () => { sc.traverse(o => { if (o === sc || o.isLight) return; if (!keep(o) && !anc(o)) o.visible = false; }); if (sc.background && sc.background.isColor) sc.background.set('#000'); };
  hide(); sc.onBeforeRender = hide;
  const st = document.createElement('style'); st.textContent = '.sb-arena > :not(canvas), .sb-side, .sb-qt, .sb-exit, header, .topbar { visibility: hidden !important; }'; document.head.append(st);
  return !!sw; })()"""
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    ctx = b.new_context(viewport={'width': 1280, 'height': 720})
    ctx.add_init_script("for (const k of ['wpm-skip-intro','wpm-fell-in','wpm-boss-trained','buddy-met']) localStorage.setItem(k,'1'); localStorage.removeItem('wpm-typing'); window.__sbFull = true;")
    pg = ctx.new_page()
    pg.goto(f'http://127.0.0.1:{PORT}/index.html#/superboss/stream/sovereign/typemaster')
    wait(pg, '!!window._sb && !!_sb.model() && _sb.model().info().ready')
    print('sword found', pg.evaluate(HIDE))
    pg.evaluate('_sb.cam([0, 10.5, 20], [0, 10, -6], 40)'); time.sleep(3)
    pg.evaluate('_sb.start()'); time.sleep(4.5); pg.evaluate('_sb.artHp(999)')
    pg.evaluate("window.__sbAtk = 'panels'")
    wait(pg, "_sb.model().info().atk === 'panels'", 60); time.sleep(4)   # the second one: he has turned to the bot by then
    wait(pg, "_sb.model().info().atk === 'panels'", 60)
    for i in range(5):
        time.sleep(0.25); pg.screenshot(path=os.path.join(OUT, f'pose_{i}.png'))
    shutil.copy(os.path.join(OUT, 'pose_2.png'), os.path.join(OUT, 'sovereign.png'))
    b.close()
