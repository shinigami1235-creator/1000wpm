"""Moves joints of a game operator body (zero rest rotations) and shares the skin out round each moved joint again.
The male's hip joints sat at the crotch, about 6 cm low, and his elbows about 3 cm high (5 Dec 2026).
usage: movejoints.py in.glb out.glb [hip_up_m elbow_down_m]
The mesh stays where it is: a moved joint's inverse bind matrix moves with it and its children keep their places.
Round a moved joint, the weight a vertex gives the two bones that meet there is split again by where the vertex sits
along the limb, blended over a few centimetres."""
import sys, json, struct, numpy as np
sys.path.insert(0, __import__('os').path.dirname(__file__))
from glbio import acc, worlds
src, dst = sys.argv[1:3]
HIP_UP = float(sys.argv[3]) if len(sys.argv) > 3 else 0.06
ELBOW_DOWN = float(sys.argv[4]) if len(sys.argv) > 4 else 0.03
d = open(src, 'rb').read(); jl = struct.unpack_from('<I', d, 12)[0]; J = json.loads(d[20:20 + jl])
bl = struct.unpack_from('<I', d, 20 + jl)[0]; B = bytearray(d[28 + jl:28 + jl + bl]); tail = d[28 + jl + bl:]
N = J['nodes']; idx = {n.get('name'): i for i, n in enumerate(N)}; par = {c: i for i, n in enumerate(N) for c in n.get('children', [])}
W = worlds(J); pos = lambda n: W[idx[n]][:3, 3].copy()
skin = J['skins'][0]; joints = skin['joints']; jslot = {N[k]['name']: s for s, k in enumerate(joints)}
def write(ai, arr):
    a = J['accessors'][ai]; bv = J['bufferViews'][a['bufferView']]; off = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    raw = np.ascontiguousarray(arr).tobytes(); assert 'byteStride' not in bv or bv['byteStride'] == len(raw) // a['count']
    B[off:off + len(raw)] = raw
IBM = acc(J, B, skin['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1).copy()   # column-major in the file
old = {n: pos(n) for n in idx if n and idx[n] in W}
moves = {}
for s in ['Left', 'Right']:
    moves[s + 'UpLeg'] = np.array([0, HIP_UP, 0])
    a, e, h = old[s + 'Arm'], old[s + 'ForeArm'], old[s + 'Hand']
    moves[s + 'ForeArm'] = (h - e) / np.linalg.norm(h - e) * ELBOW_DOWN
for n, dw in moves.items():
    i = idx[n]; P = W[par[i]][:3, :3]; Xw = W[i][:3, :3]
    N[i]['translation'] = list(np.array(N[i].get('translation', [0, 0, 0])) + np.linalg.solve(P, dw))
    for c in N[i].get('children', []): N[c]['translation'] = list(np.array(N[c].get('translation', [0, 0, 0])) - np.linalg.solve(Xw, dw))
    T = np.eye(4); T[:3, 3] = -dw; IBM[jslot[n]] = IBM[jslot[n]] @ T
write(skin['inverseBindMatrices'], IBM.transpose(0, 2, 1).reshape(-1, 16).astype(np.float32))
new = {n: old[n] + moves.get(n, 0) for n in old}
smooth = lambda x: np.clip(x, 0, 1) ** 2 * (3 - 2 * np.clip(x, 0, 1))
for m in J['meshes']:
    for pr in m['primitives']:
        at = pr['attributes']
        if 'JOINTS_0' not in at: continue
        V = acc(J, B, at['POSITION']); JI = acc(J, B, at['JOINTS_0']).astype(int); WT = acc(J, B, at['WEIGHTS_0']).astype(np.float64)
        bind = W[joints[JI[0, np.argmax(WT[0])]]] @ IBM[JI[0, np.argmax(WT[0])]] if False else None
        # vertices in the same space as the joints at bind: any joint's world times its (new) inverse bind matrix
        k0 = int(JI[0, np.argmax(WT[0])]); M = W[joints[k0]].copy()
        if N[joints[k0]]['name'] in moves: M[:3, 3] += moves[N[joints[k0]]['name']]
        M = M @ IBM[k0]; Vw = V @ M[:3, :3].T + M[:3, 3]
        changed = 0
        def split(v, a_name, b_name, centre, u, zone):
            global changed
            sa, sb = jslot[a_name], jslot[b_name]
            row, wr = JI[v], WT[v]; ia = np.where(row == sa)[0]; ib = np.where(row == sb)[0]
            tot = (wr[ia].sum() if len(ia) else 0) + (wr[ib].sum() if len(ib) else 0)
            if tot <= 1e-6: return
            f = smooth((np.dot(Vw[v] - centre, u) + zone) / (2 * zone))
            if not len(ia):
                k = min((j for j in range(4) if j not in ib), key=lambda j: wr[j]); tot += wr[k]; row[k] = sa; wr[k] = 0; ia = [k]
            if not len(ib):
                k = min((j for j in range(4) if j not in ia), key=lambda j: wr[j]); tot += wr[k]; row[k] = sb; wr[k] = 0; ib = [k]
            wr[ia[0]] = tot * (1 - f); wr[ib[0]] = tot * f
            for j in list(ia[1:]) + list(ib[1:]): wr[j] = 0
            changed += 1
        for s, x in [('Left', 1), ('Right', -1)]:
            e = new[s + 'ForeArm']; u = (new[s + 'Hand'] - new[s + 'Arm']); u /= np.linalg.norm(u)
            hp = new[s + 'UpLeg']; ul = new[s + 'Leg'] - hp; ul /= np.linalg.norm(ul)
            for v in range(len(V)):
                names = {N[joints[j]]['name'] for j, w in zip(JI[v], WT[v]) if w > 0}
                if names & {s + 'Arm', s + 'ForeArm'}: split(v, s + 'Arm', s + 'ForeArm', e, u, 0.035)
                # the leg's side of the pelvis, including skin that only followed the hips (a pocket, a strap) and sits
                # below the new hip joint
                near = s + 'UpLeg' in names or (Vw[v][1] < hp[1] + 0.03 and x * Vw[v][0] > 0.035)
                if near and x * Vw[v][0] > 0.01 and names <= {'Hips', 'Spine', s + 'UpLeg', s + 'Leg'}:
                    split(v, 'Hips', s + 'UpLeg', hp, ul, 0.06)
        WT /= np.maximum(WT.sum(1, keepdims=True), 1e-9)
        a = J['accessors'][at['WEIGHTS_0']]
        if a['componentType'] == 5126: write(at['WEIGHTS_0'], WT.astype(np.float32))
        else:
            dt = {5121: np.uint8, 5123: np.uint16}[a['componentType']]; mx = np.iinfo(dt).max
            q = np.round(WT * mx).astype(np.int64); q[np.arange(len(q)), q.argmax(1)] += mx - q.sum(1); write(at['WEIGHTS_0'], q.astype(dt))
        aj = J['accessors'][at['JOINTS_0']]; write(at['JOINTS_0'], JI.astype({5121: np.uint8, 5123: np.uint16}[aj['componentType']]))
        print(m.get('name'), 'vertices reweighted:', changed)
js = json.dumps(J, separators=(',', ':')).encode()
while len(js) % 4: js += b' '
out = struct.pack('<4sII', b'glTF', 2, 12 + 8 + len(js) + 8 + len(B) + len(tail)) + struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(B), b'BIN\x00') + bytes(B) + tail
open(dst, 'wb').write(out)
for n in moves: print(n, np.round(old[n], 3), '->', np.round(new[n], 3))
