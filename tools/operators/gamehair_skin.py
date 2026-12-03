"""Long hair skinned to the spine and head (Art's wave, the bun) for the game rig: vertices scaled with the body,
bones renamed and given the game rig's joint positions (no rest rotation), new inverse bind matrices.
The game rebinds it to the body's own bones by name.
usage: python3 gamehair_skin.py hair.glb body_game.glb out.glb scale"""
import sys, json, struct, io, os, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from glbio import load, acc, worlds
from PIL import Image
src, body, dst, k = sys.argv[1], sys.argv[2], sys.argv[3], float(sys.argv[4])
j, b = load(src); W = worlds(j); sk = j['skins'][0]; JN = sk['joints']
IBM = acc(j, b, sk['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1)
mi = next(i for i, n in enumerate(j['nodes']) if 'mesh' in n); MW = W[mi]
print('bind = rest', round(float(max(np.abs(np.linalg.inv(MW) @ W[jn] @ IBM[q] - np.eye(4)).max() for q, jn in enumerate(JN))), 6))
bj, bb = load(body); bW = worlds(bj); bpos = {n['name']: bW[i][:3, 3] for i, n in enumerate(bj['nodes'])}
names = [j['nodes'][jn]['name'].replace('mixamorig:', '') for jn in JN]
jp = np.array([bpos[n] for n in names])
p = j['meshes'][0]['primitives'][0]
P = acc(j, b, p['attributes']['POSITION']).astype(float); P = (MW[:3, :3] @ P.T).T + MW[:3, 3]; P *= k
NR = acc(j, b, p['attributes']['NORMAL']).astype(float); NR = (MW[:3, :3] @ NR.T).T; NR /= np.linalg.norm(NR, axis=1, keepdims=True) + 1e-12
UV = acc(j, b, p['attributes']['TEXCOORD_0']).astype(np.float32); C = acc(j, b, p['attributes']['COLOR_0']).astype(float)
if C.shape[1] == 3: C = np.concatenate([C, np.ones((len(C), 1))], 1)
JT = acc(j, b, p['attributes']['JOINTS_0']).astype(np.uint8); WT = acc(j, b, p['attributes']['WEIGHTS_0']).astype(float); I = acc(j, b, p['indices']).reshape(-1)
ST = acc(j, b, p['attributes']['_STREAK']).astype(np.float32).reshape(-1) if '_STREAK' in p['attributes'] else None
G = {'asset': {'version': '2.0', 'generator': 'gamehair_skin.py'}, 'scene': 0, 'nodes': [], 'meshes': [], 'skins': [], 'accessors': [], 'bufferViews': [], 'buffers': [{'byteLength': 0}],
     'materials': [], 'textures': [], 'images': [], 'samplers': [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 10497, 'wrapT': 10497}], 'extensionsUsed': ['EXT_texture_webp'], 'extensionsRequired': ['EXT_texture_webp']}
blob = bytearray()
def view(data, target=None, stride=None):
    while len(blob) % 4: blob.append(0)
    v = {'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(data)}
    if target: v['target'] = target
    if stride: v['byteStride'] = stride
    G['bufferViews'].append(v); blob.extend(data); return len(G['bufferViews']) - 1
def accs(arr, ctype, typ, target=34962, norm=False, mm=False, stride=None):
    a = {'bufferView': view(np.ascontiguousarray(arr).tobytes(), target, stride), 'componentType': ctype, 'count': int(len(arr)), 'type': typ}
    if norm: a['normalized'] = True
    if mm: a['min'] = arr.min(0).tolist(); a['max'] = arr.max(0).tolist()
    G['accessors'].append(a); return len(G['accessors']) - 1
# the chain: each joint's parent is the previous one in this list (Hips > Spine > Spine1 > Spine2 > Neck > Head)
par = {c: i for i, n in enumerate(j['nodes']) for c in n.get('children', [])}
for q, jn in enumerate(JN):
    pq = JN.index(par[jn]) if par.get(jn) in JN else None
    G['nodes'].append({'name': names[q], 'translation': [float(x) for x in (jp[q] - (jp[pq] if pq is not None else 0))]})
    if pq is not None: G['nodes'][pq].setdefault('children', []).append(q)
roots = [q for q, jn in enumerate(JN) if par.get(jn) not in JN]
ibm = np.tile(np.eye(4, dtype=np.float32), (len(JN), 1, 1)); ibm[:, :3, 3] = -jp
G['skins'].append({'joints': list(range(len(JN))), 'inverseBindMatrices': accs(ibm.transpose(0, 2, 1).reshape(-1, 16).astype(np.float32), 5126, 'MAT4', target=None)})
nb = np.zeros((len(NR), 4), np.int8); nb[:, :3] = np.round(NR * 127)
w8 = np.round(WT / WT.sum(1, keepdims=True) * 255).astype(int); w8[np.arange(len(w8)), w8.argmax(1)] += 255 - w8.sum(1)
at = {'POSITION': accs(P.astype(np.float32), 5126, 'VEC3', mm=True), 'NORMAL': accs(nb, 5120, 'VEC3', norm=True, stride=4), 'TEXCOORD_0': accs(UV, 5126, 'VEC2'),
      'COLOR_0': accs(np.round(np.clip(C, 0, 1) * 255).astype(np.uint8), 5121, 'VEC4', norm=True), 'JOINTS_0': accs(JT, 5121, 'VEC4'), 'WEIGHTS_0': accs(w8.astype(np.uint8), 5121, 'VEC4', norm=True)}
if ST is not None: at['_STREAK'] = accs(ST.reshape(-1, 1), 5126, 'SCALAR')
G['meshes'].append({'name': 'hair', 'primitives': [{'attributes': at, 'indices': accs(I.astype(np.uint16 if len(P) < 65536 else np.uint32), 5123 if len(P) < 65536 else 5125, 'SCALAR', 34963), 'material': 0}]})
G['nodes'].append({'name': 'hair', 'mesh': 0, 'skin': 0}); G['scenes'] = [{'nodes': roots + [len(G['nodes']) - 1]}]
m0 = j['materials'][0]
def img(ti):
    im = j['images'][j['textures'][ti]['source']]; bv = j['bufferViews'][im['bufferView']]; o = bv.get('byteOffset', 0)
    return Image.open(io.BytesIO(b[o:o + bv['byteLength']])).convert('RGB')
def tex(im, q):
    bb2 = io.BytesIO(); im.save(bb2, 'WEBP', quality=q, method=6)
    G['images'].append({'bufferView': view(bb2.getvalue()), 'mimeType': 'image/webp'}); G['textures'].append({'sampler': 0, 'extensions': {'EXT_texture_webp': {'source': len(G['images']) - 1}}}); return len(G['textures']) - 1
mat = {'name': 'hair', 'doubleSided': True, 'pbrMetallicRoughness': {'metallicFactor': 0, 'roughnessFactor': 0.6, 'baseColorTexture': {'index': tex(img(m0['pbrMetallicRoughness']['baseColorTexture']['index']), 90)}},
       'normalTexture': {'index': tex(img(m0['normalTexture']['index']), 92), 'scale': 0.8}}
G['materials'].append(mat)
while len(blob) % 4: blob.append(0)
G['buffers'][0]['byteLength'] = len(blob)
js = json.dumps(G, separators=(',', ':')).encode()
while len(js) % 4: js += b' '
open(dst, 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(js) + len(blob)) + struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(blob), b'BIN\x00') + blob)
print('wrote', dst, len(I) // 3, 'tris', round((28 + len(js) + len(blob)) / 1e3), 'KB', 'streak', ST is not None, names)
