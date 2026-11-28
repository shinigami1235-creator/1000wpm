"""Peak levels of the Showdown spell sounds (js/app/duel-sfx.js), rendered offline through the duel's own chain.
  python3 tools/bots/sd-sfx-peaks.py [--port 8812]
Prints each sd* sound's peak in dBFS at full power, then each spell's whole sequence (wind-up, release, every hit
at the spec's power, as DuelSpellFx plays them) stacked in one render. Fails (exit 1) if anything peaks at -1 dBFS or above.
"""
import argparse, json, sys
from playwright.sync_api import sync_playwright
ap = argparse.ArgumentParser(); ap.add_argument('--port', type=int, default=8812); a = ap.parse_args()
JS = """async () => {
  const db = x => { let m = 0; for (const ch of (Array.isArray(x) ? x : [x])) for (let i = 0; i < ch.length; i++) m = Math.max(m, Math.abs(ch[i])); return m ? 20 * Math.log10(m) : -120; };
  const out = { one: {}, seq: {} };
  for (const n of DuelSfx.NAMES.filter(n => n.startsWith('sd'))) out.one[n] = +db(await DuelSfx.render(n, 1, 2.2)).toFixed(2);
  const SND = { 'glitch-blade': ['sdSlash', 'sdSlash2'], 'cryo-lock': ['sdIce', 'sdShatter'], 'electro-storm': ['sdThunder', 'sdThunder', 'sdThunder', 'sdThunder', 'sdThunder', 'sdThunder', 'sdThunderBig'],
    'void-sphere': ['pull', 'pull', 'pull', 'pull', 'pull', 'pull', 'sdCollapse'], 'kernel-panic': ['sdPanic', 'sdCrash'], 'data-spike': ['sdSpike', 'sdSpike', 'sdSpikeBig'],
    'neon-nova': ['sdNova'], 'system-purge': ['sdPurge'], 'root-access': ['sdRoot'], 'packet-storm': [...Array(15).fill('sdPacket'), 'sdPacketBig'] };
  for (const id in DuelSpellFx.SPEC) {
    const S = DuelSpellFx.SPEC[id], ev = [['sdWind', 0.05, 0.9, -0.35], ['rise', 0.05, 0.8, -0.35], ['sdRelease', 0.05 + S.wind, 0.8, -0.35]];
    S.hits.forEach((h, k) => { const n = SND[id][k]; ev.push([n, 0.05 + h, n === 'pull' ? 0.5 : 0.35 + 0.65 * S.power[k], 0.35]); });
    out.seq[id] = +db(await DuelSfx.renderSeq(ev, [], S.len + 2)).toFixed(2);
  }
  return out;
}"""
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    ctx = b.new_context(bypass_csp=True)
    ctx.add_init_script("try { localStorage.setItem('wpm-skip-intro','1'); localStorage.setItem('wpm-fell-in','1'); } catch (e) {}")
    pg = ctx.new_page()
    pg.goto(f'http://127.0.0.1:{a.port}/index.html#/duel/showdown')
    pg.wait_for_function('window.DuelSfx && window.DuelSpellFx', timeout=120000)
    r = pg.evaluate(JS)
    b.close()
bad = 0
for k, v in list(r['one'].items()) + [('seq ' + k, v) for k, v in r['seq'].items()]:
    flag = '  OVER' if v >= -1 else ''
    bad += bool(flag)
    print(f'{k:28s} {v:7.2f} dBFS{flag}')
sys.exit(1 if bad else 0)
