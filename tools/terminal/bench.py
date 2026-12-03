"""Frame time and main-thread load, Terminal against Combat, same machine, back to back:
python3 tools/terminal/bench.py OUT.json [PORT] [SECONDS]
Each mode: join the World Boss, type at about 130 wpm for SECONDS, and read
  - frame intervals from a requestAnimationFrame probe (mean, p95, worst)
  - main-thread busy time a second (Chrome's TaskDuration, script, layout, style)
  - GPU process memory is not read; JS heap is
Software GL (swiftshader) stands in for a laptop with no graphics card. Run it under the render lock."""
import sys, time, json
from playwright.sync_api import sync_playwright
OUT = sys.argv[1]; PORT = sys.argv[2] if len(sys.argv) > 2 else '8798'; SEC = float(sys.argv[3]) if len(sys.argv) > 3 else 15
TYPER = """ms => { clearInterval(window.__ty); window.__ty = setInterval(() => { const s = _wb.spx(); if (s && s.isOpen && s.isOpen()) { const n = document.querySelector('.spx-card .spx-name'); if (n) s.type(n.dataset.name); return; } const w = window._wb && _wb.stack(); if (w) _wb.type(w + ' '); }, ms); }"""
PROBE = """() => { window.__fr = []; let last = performance.now(); const f = t => { window.__fr.push(t - last); last = t; if (!window.__frStop) requestAnimationFrame(f); }; requestAnimationFrame(f); }"""
def metrics(cdp):
    m = {x['name']: x['value'] for x in cdp.send('Performance.getMetrics')['metrics']}
    return {k: m.get(k, 0) for k in ['TaskDuration', 'ScriptDuration', 'LayoutDuration', 'RecalcStyleDuration', 'JSHeapUsedSize']}
res = {}
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    for mode in ['combat', 'terminal', 'combat', 'terminal']:
        ctx = b.new_context(viewport={'width': 1280, 'height': 720})
        ctx.add_init_script("for (const k of ['wpm-skip-intro','wpm-fell-in','wpm-boss-trained','buddy-met']) localStorage.setItem(k,'1'); localStorage.setItem('wpm-typing', JSON.stringify({display: '%s'})); localStorage.setItem('wpm-boss-tips', JSON.stringify(['start','combo','orb','stagger','slam','phrase','volley','shield','adds','weak','weak3','spell','charge','laser']));" % mode)
        pg = ctx.new_page(); cdp = ctx.new_cdp_session(pg); cdp.send('Performance.enable')
        pg.goto(f'http://localhost:{PORT}/index.html#/boss')
        pg.wait_for_selector('[data-k="join"]', timeout=60000); time.sleep(1)
        pg.keyboard.press('Enter'); time.sleep(8)   # the countdown and the 3D load
        pg.evaluate(TYPER, 460); time.sleep(2)
        m0 = metrics(cdp); pg.evaluate(PROBE); t0 = time.time()
        time.sleep(SEC)
        pg.evaluate("window.__frStop = true"); m1 = metrics(cdp); dt = time.time() - t0
        fr = sorted(pg.evaluate("window.__fr.slice(2)"))
        r = {
            'frames': len(fr), 'fps': round(len(fr) / dt, 1),
            'frame_mean_ms': round(sum(fr) / max(1, len(fr)), 1), 'frame_p95_ms': round(fr[int(len(fr) * 0.95)] if fr else 0, 1), 'frame_worst_ms': round(fr[-1] if fr else 0, 1),
            'main_busy_ms_per_s': round(1000 * (m1['TaskDuration'] - m0['TaskDuration']) / dt, 1),
            'script_ms_per_s': round(1000 * (m1['ScriptDuration'] - m0['ScriptDuration']) / dt, 1),
            'layout_style_ms_per_s': round(1000 * (m1['LayoutDuration'] - m0['LayoutDuration'] + m1['RecalcStyleDuration'] - m0['RecalcStyleDuration']) / dt, 1),
            'heap_mb': round(m1['JSHeapUsedSize'] / 1e6, 1),
            'three_loaded': pg.evaluate("performance.getEntriesByType('resource').some(r => r.name.includes('three.module'))"),
            'words_typed': pg.evaluate("_wb.sess().words"),
        }
        res.setdefault(mode, []).append(r); print(mode, json.dumps(r), flush=True)
        pg.evaluate("clearInterval(window.__ty)"); ctx.close()
    b.close()
json.dump(res, open(OUT, 'w'), indent=1)
