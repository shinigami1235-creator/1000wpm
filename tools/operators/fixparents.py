"""A standard bone (LeftFoot...) sitting under an extra Meshy helper bone (Bone_013) is moved up to the helper's
parent, keeping its place (no rest rotations in the game rig, so the offsets just add). The pose code expects
LeftFoot straight under LeftLeg. usage: fixparents.py in.glb out.glb"""
import sys, json, struct
src, dst = sys.argv[1:3]
d = open(src, 'rb').read()
jl = struct.unpack_from('<I', d, 12)[0]; J = json.loads(d[20:20 + jl]); rest = d[20 + jl:]
N = J['nodes']; par = {c: i for i, n in enumerate(N) for c in n.get('children', [])}
std = lambda n: not n.get('name', '').startswith('Bone_') and 'mesh' not in n
moved = []
for i, n in enumerate(N):
    if std(n) and i in par and not std(N[par[i]]):
        h = par[i]; g = par[h]
        t = [a + b for a, b in zip(n.get('translation', [0, 0, 0]), N[h].get('translation', [0, 0, 0]))]
        assert 'rotation' not in N[h] and 'scale' not in N[h]
        n['translation'] = t; N[h]['children'].remove(i); N[g]['children'].append(i)
        if not N[h]['children']: del N[h]['children']
        moved.append((n['name'], N[h]['name'], N[g]['name']))
js = json.dumps(J, separators=(',', ':')).encode()
while len(js) % 4: js += b' '
open(dst, 'wb').write(struct.pack('<4sII', b'glTF', 2, 12 + 8 + len(js) + len(rest)) + struct.pack('<I4s', len(js), b'JSON') + js + rest)
print(dst, moved)
