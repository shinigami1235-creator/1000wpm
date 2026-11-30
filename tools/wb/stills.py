"""tools/wb/stills.py OUT [names]: 1280x720 stills of the World Boss stages from the game itself (#/boss), with the
scene filling the frame (the page's panels hidden). Each shot sets the look, the camera, your bot and the boss's
pose through BossScene's stages hook (js/app/wb/stages.js dbg), lets the scene settle, then holds it still.
  BASE=http://127.0.0.1:8794/ flock /home/claude/wt/render.lock python3 tools/wb/stills.py /tmp/wbs/stills
"""
import sys, os, time, json
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'boss'))
from shotlib import *
FULL = """(() => { const st = document.querySelector('[data-k=stage]'); if (!st) return false;
  const s = document.createElement('style'); s.textContent = `[data-k=stage]{position:fixed!important;left:0!important;top:0!important;width:1280px!important;height:720px!important;z-index:99999!important;margin:0!important;border:0!important;border-radius:0!important}
  [data-k=stage] > *:not(canvas){display:none!important} body{overflow:hidden}`; document.head.appendChild(s); return true; })()"""
SHOTS = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'shots.json')))
if __name__ == '__main__':
  out = sys.argv[1]; only = sys.argv[2].split(',') if len(sys.argv) > 2 else None
  os.makedirs(out, exist_ok=True)
  with sync_playwright() as p:
      b, page, errs = open_page(p, 1280, 720, 1.0)
      if os.environ.get('BEFORE'):   # today's arena: the stages switched off, the game's own camera
          page.evaluate("window.__wbNoStages = 1")
      time.sleep(5); hide(page)
      page.keyboard.press('Enter'); time.sleep(4); hide(page)
      page.evaluate(FULL)
      if os.environ.get('BEFORE'):
          time.sleep(6); page.evaluate("_wb.sceneCtl().charge(0, 0); _wb.sceneCtl().dbg().evs.length = 0; _wb.pause(true)"); time.sleep(0.8)
          page.screenshot(path=f"{out}/before_game.png"); b.close(); sys.exit(0)
      page.evaluate("window.__wbS = _wb.sceneCtl().stages(); window.__wbS.ready")
      for sh in SHOTS:
          if only and sh['name'] not in only: continue
          page.evaluate("_wb.pause(false)")
          page.evaluate("async (sh) => { const S = window.__wbS, D = S.dbg;"
                        " S.reset && S.reset(); await S.look(sh.look); D.envRot = sh.envRot ?? 0;"
                        " D.cam = sh.cam ? { p: new (D.V)(...sh.cam[0]), l: new (D.V)(...sh.cam[1]), fov: sh.cam[2] } : null;"
                        " D.bot = sh.bot ? { p: new (D.V)(...sh.bot[0]), ry: sh.bot[1], rx: sh.bot[2] || 0, rz: sh.bot[3] || 0 } : null;"
                        " D.boss = sh.boss ? { p: new (D.V)(...sh.boss[0]), ry: sh.boss[1] } : null;"
                        " D.poses = sh.poses || []; if (sh.setup) S.stage(sh.setup); }", sh)
          time.sleep(sh.get('settle', 2.5))
          page.evaluate("_wb.sceneCtl().charge(0, 0); _wb.sceneCtl().dbg().evs.length = 0; _wb.pause(true)"); time.sleep(0.8)
          page.screenshot(path=f"{out}/{sh['name']}.png")
          print(sh['name'], flush=True)
      print('errors', errs[:8])
      b.close()
