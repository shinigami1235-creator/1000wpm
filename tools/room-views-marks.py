# Writes a rendered view's light marks (aviation lights and signs, from tools/room-views-blender.py)
# into js/room/scenes.js as <SCENE>_MARKS, the nearest 90 lights and 40 signs.
#   python3 tools/room-views-marks.py neon
import json, os, re, sys
scene = sys.argv[1]
m = json.load(open(f'/tmp/room-views/{scene}-marks.json'))
a = sorted([x for x in m if x[3] == 'a'], key=lambda x: x[2]); s_ = sorted([x for x in m if x[3] == 's'], key=lambda x: x[2])
keep = a[:90] + s_[:40]
txt = json.dumps(keep, separators=(',', ':')).replace('"', "'")
p = os.path.join(os.path.dirname(__file__), '..', 'js', 'room', 'scenes.js'); src = open(p).read()
name = scene.upper() + '_MARKS'
src, n = re.subn(r'^  const %s = .*;$' % name, '  const %s = %s;' % (name, txt), src, flags=re.M)
assert n == 1, 'no line for ' + name
open(p, 'w').write(src)
print(scene, len(a), 'lights', len(s_), 'signs, kept', len(keep))
