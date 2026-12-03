"""Turn a finished Meshy operator body into the game's rig (js/app/operator3d.js):
bones renamed to plain Mixamo names (Hips, Spine, LeftArm...), every bone with no rest rotation (the pose
code writes rotations in body terms on that assumption), the whole body scaled to its height, light
vertex formats, WebP textures, and the 19 face sliders kept (or dropped for the lite copy).
usage: python3 gamerig.py in.glb out.glb height tex_px [nomorph]"""
import sys, json, struct, io, numpy as np
import os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from glbio import load, acc, worlds
from PIL import Image
src, dst, H, TPX = sys.argv[1], sys.argv[2], float(sys.argv[3]), int(sys.argv[4]); NOMORPH = len(sys.argv) > 5
j, b = load(src); W = worlds(j); N = j['nodes']
sk = j['skins'][0]; JN = sk['joints']; IBM = acc(j, b, sk['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1)
mi = next(i for i, n in enumerate(N) if 'mesh' in n); MW = W[mi]
# rest pose must equal the bind pose for the swap to keep the mesh where it is
err = max(np.abs(np.linalg.inv(MW) @ W[jn] @ IBM[k] - np.eye(4)).max() for k, jn in enumerate(JN))
print('bind = rest, worst error', round(float(err), 6))
prim = j['meshes'][0]['primitives'][0]
P = acc(j, b, prim['attributes']['POSITION']).astype(float); NR = acc(j, b, prim['attributes']['NORMAL']).astype(float)
UV = acc(j, b, prim['attributes']['TEXCOORD_0']).astype(float); JT = acc(j, b, prim['attributes']['JOINTS_0']).astype(int)
WT = acc(j, b, prim['attributes']['WEIGHTS_0']).astype(float); IDX = acc(j, b, prim['indices']).reshape(-1)
P = (MW[:3, :3] @ P.T).T + MW[:3, 3]; NR = (MW[:3, :3] @ NR.T).T; NR /= np.linalg.norm(NR, axis=1, keepdims=True) + 1e-12
k = H / (P[:, 1].max() - P[:, 1].min()); P *= k
jpos = np.array([W[jn][:3, 3] for jn in JN]) * k
par = {c: i for i, n in enumerate(N) for c in n.get('children', [])}
jset = set(JN)
name = lambda i: N[i].get('name', 'bone').replace('mixamorig:', '')
# ---- output
G = {'asset': {'version': '2.0', 'generator': 'gamerig.py (Stormtyper operators)'}, 'scene': 0, 'nodes': [], 'meshes': [], 'accessors': [], 'bufferViews': [],
     'buffers': [{'byteLength': 0}], 'skins': [], 'materials': [], 'textures': [], 'images': [], 'samplers': [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 10497, 'wrapT': 10497}],
     'extensionsUsed': ['EXT_texture_webp'], 'extensionsRequired': ['EXT_texture_webp']}
blob = bytearray()
def view(data, target=None):
    while len(blob) % 4: blob.append(0)
    v = {'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(data)}
    if target: v['target'] = target
    G['bufferViews'].append(v); blob.extend(data); return len(G['bufferViews']) - 1
def accs(arr, ctype, typ, target=34962, norm=False, mm=False):
    a = {'bufferView': view(np.ascontiguousarray(arr).tobytes(), target), 'componentType': ctype, 'count': int(len(arr)), 'type': typ}
    if norm: a['normalized'] = True
    if mm: a['min'] = arr.min(0).tolist(); a['max'] = arr.max(0).tolist()
    G['accessors'].append(a); return len(G['accessors']) - 1
# joints: same order, positions only
newi = {jn: k2 for k2, jn in enumerate(JN)}
for k2, jn in enumerate(JN):
    p = par.get(jn); pj = p if p in jset else None
    t = jpos[k2] - (jpos[newi[pj]] if pj is not None else 0)
    G['nodes'].append({'name': name(jn), 'translation': [float(x) for x in t]})
for k2, jn in enumerate(JN):
    ch = [newi[c] for c in N[jn].get('children', []) if c in jset]
    if ch: G['nodes'][k2]['children'] = ch
roots = [newi[jn] for jn in JN if par.get(jn) not in jset]
ibm = np.tile(np.eye(4, dtype=np.float32), (len(JN), 1, 1)); ibm[:, :3, 3] = -jpos
G['skins'].append({'joints': list(range(len(JN))), 'inverseBindMatrices': accs(ibm.transpose(0, 2, 1).reshape(-1, 16).astype(np.float32), 5126, 'MAT4', target=None), 'skeleton': roots[0]})
# vertex data: float positions, byte normals, short uvs, byte joints and weights
w8 = np.round(WT / WT.sum(1, keepdims=True) * 255).astype(int)
w8[np.arange(len(w8)), w8.argmax(1)] += 255 - w8.sum(1)
attrs = {'POSITION': accs(P.astype(np.float32), 5126, 'VEC3', mm=True),
         'NORMAL': accs(np.concatenate([np.round(NR * 127), np.zeros((len(NR), 1))], 1).astype(np.int8), 5120, 'VEC4' if False else 'VEC3', norm=True) if False else None,
         'TEXCOORD_0': accs(np.round(np.clip(UV, 0, 1) * 65535).astype(np.uint16), 5123, 'VEC2', norm=True),
         'JOINTS_0': accs(JT.astype(np.uint8), 5121, 'VEC4'), 'WEIGHTS_0': accs(w8.astype(np.uint8), 5121, 'VEC4', norm=True)}
# normals: byte, padded to 4 bytes per vertex with a stride
nb = np.zeros((len(NR), 4), np.int8); nb[:, :3] = np.round(NR * 127)
v = view(nb.tobytes(), 34962); G['bufferViews'][v]['byteStride'] = 4
G['accessors'].append({'bufferView': v, 'componentType': 5120, 'count': len(NR), 'type': 'VEC3', 'normalized': True}); attrs['NORMAL'] = len(G['accessors']) - 1
pr = {'attributes': attrs, 'indices': accs(IDX.astype(np.uint16 if len(P) < 65536 else np.uint32), 5123 if len(P) < 65536 else 5125, 'SCALAR', target=34963), 'material': 0}
names = []
if not NOMORPH and prim.get('targets'):
    names = j['meshes'][0]['extras']['targetNames']; pr['targets'] = []
    for t in prim['targets']:
        a = j['accessors'][t['POSITION']]; s = a['sparse']
        bi = j['bufferViews'][s['indices']['bufferView']]; bv = j['bufferViews'][s['values']['bufferView']]
        idx = np.frombuffer(b, dtype=np.uint32 if s['indices']['componentType'] == 5125 else np.uint16, count=s['count'], offset=bi.get('byteOffset', 0) + s['indices'].get('byteOffset', 0))
        val = np.frombuffer(b, dtype=np.float32, count=s['count'] * 3, offset=bv.get('byteOffset', 0) + s['values'].get('byteOffset', 0)).reshape(-1, 3).astype(float)
        val = (MW[:3, :3] @ val.T).T * k
        ii = view(idx.astype(np.uint16 if len(P) < 65536 else np.uint32).tobytes()); vv = view(val.astype(np.float32).tobytes())
        G['accessors'].append({'componentType': 5126, 'count': len(P), 'type': 'VEC3', 'min': val.min(0).tolist(), 'max': val.max(0).tolist(),
                               'sparse': {'count': int(len(idx)), 'indices': {'bufferView': ii, 'componentType': 5123 if len(P) < 65536 else 5125}, 'values': {'bufferView': vv}}})
        pr['targets'].append({'POSITION': len(G['accessors']) - 1})
mesh = {'name': 'operator', 'primitives': [pr]}
if names: mesh['weights'] = [0.0] * len(names); mesh['extras'] = {'targetNames': names}
G['meshes'].append(mesh)
G['nodes'].append({'name': 'operator-mesh', 'mesh': 0, 'skin': 0}); mn = len(G['nodes']) - 1
G['scenes'] = [{'nodes': roots + [mn]}]
# textures: base colour at tex_px, metal/rough and normal at half
m0 = j['materials'][0]
def img(ti):
    im = j['images'][j['textures'][ti]['source']]; bv = j['bufferViews'][im['bufferView']]; o = bv.get('byteOffset', 0)
    return Image.open(io.BytesIO(b[o:o + bv['byteLength']])).convert('RGB')
def tex(imgobj, px, q):
    bb = io.BytesIO(); imgobj.resize((px, px), Image.LANCZOS).save(bb, 'WEBP', quality=q, method=6)
    G['images'].append({'bufferView': view(bb.getvalue()), 'mimeType': 'image/webp'})
    G['textures'].append({'sampler': 0, 'extensions': {'EXT_texture_webp': {'source': len(G['images']) - 1}}}); return len(G['textures']) - 1
pbr = m0['pbrMetallicRoughness']
mat = {'name': 'operator', 'pbrMetallicRoughness': {'baseColorTexture': {'index': tex(img(pbr['baseColorTexture']['index']), TPX, 88)},
       'metallicRoughnessTexture': {'index': tex(img(pbr['metallicRoughnessTexture']['index']), TPX // 2, 85)}, 'metallicFactor': pbr.get('metallicFactor', 1.0), 'roughnessFactor': pbr.get('roughnessFactor', 1.0)},
       'normalTexture': {'index': tex(img(m0['normalTexture']['index']), TPX // 2, 90)}}
G['materials'].append(mat)
while len(blob) % 4: blob.append(0)
G['buffers'][0]['byteLength'] = len(blob)
js = json.dumps(G, separators=(',', ':')).encode()
while len(js) % 4: js += b' '
open(dst, 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(js) + len(blob)) + struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(blob), b'BIN\x00') + blob)
print('wrote', dst, 'tris', len(IDX) // 3, 'verts', len(P), 'morphs', len(names), round((28 + len(js) + len(blob)) / 1e6, 2), 'MB', 'scale', round(k, 4))
print('heads', {name(jn): [round(float(x), 3) for x in jpos[i2]] for i2, jn in enumerate(JN) if name(jn) in ('Hips', 'Head', 'LeftArm', 'LeftHand')})
