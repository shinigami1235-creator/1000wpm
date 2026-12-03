"""Head-bone hair for the game rig: a preview hair (placed on the 1.70 m Meshy body) scaled with the body
and moved into the Head bone's space (no rest rotation, so only the joint position comes off).
usage: python3 gamehair.py preview.glb out.glb scale head_x,head_y,head_z"""
import sys, json, struct, io, numpy as np
import os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from glbio import load, acc
from PIL import Image
src, dst, k = sys.argv[1], sys.argv[2], float(sys.argv[3]); hp = np.array([float(v) for v in sys.argv[4].split(',')])
j, b = load(src); p = j['meshes'][0]['primitives'][0]
P = acc(j, b, p['attributes']['POSITION']).astype(float) * k - hp
NR = acc(j, b, p['attributes']['NORMAL']).astype(float); NR /= np.linalg.norm(NR, axis=1, keepdims=True) + 1e-12
UV = acc(j, b, p['attributes']['TEXCOORD_0']).astype(float); C = acc(j, b, p['attributes']['COLOR_0']).astype(float); I = acc(j, b, p['indices']).reshape(-1)
if C.shape[1] == 3: C = np.concatenate([C, np.ones((len(C), 1))], 1)
G = {'asset': {'version': '2.0', 'generator': 'gamehair.py'}, 'scene': 0, 'scenes': [{'nodes': [0]}], 'nodes': [{'name': 'hair', 'mesh': 0}], 'meshes': [], 'accessors': [], 'bufferViews': [],
     'buffers': [{'byteLength': 0}], 'materials': [], 'textures': [], 'images': [], 'samplers': [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 10497, 'wrapT': 10497}],
     'extensionsUsed': ['EXT_texture_webp'], 'extensionsRequired': ['EXT_texture_webp']}
blob = bytearray()
def view(data, target=None, stride=None):
    while len(blob) % 4: blob.append(0)
    v = {'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(data)}
    if target: v['target'] = target
    if stride: v['byteStride'] = stride
    G['bufferViews'].append(v); blob.extend(data); return len(G['bufferViews']) - 1
def accs(arr, ctype, typ, target=34962, norm=False, mm=False, stride=None, count=None):
    a = {'bufferView': view(np.ascontiguousarray(arr).tobytes(), target, stride), 'componentType': ctype, 'count': int(count or len(arr)), 'type': typ}
    if norm: a['normalized'] = True
    if mm: a['min'] = arr.min(0).tolist(); a['max'] = arr.max(0).tolist()
    G['accessors'].append(a); return len(G['accessors']) - 1
nb = np.zeros((len(NR), 4), np.int8); nb[:, :3] = np.round(NR * 127)
at = {'POSITION': accs(P.astype(np.float32), 5126, 'VEC3', mm=True), 'NORMAL': accs(nb, 5120, 'VEC3', norm=True, stride=4),
      'TEXCOORD_0': accs(UV.astype(np.float32), 5126, 'VEC2'), 'COLOR_0': accs(np.round(np.clip(C, 0, 1) * 255).astype(np.uint8), 5121, 'VEC4', norm=True)}
G['meshes'].append({'name': 'hair', 'primitives': [{'attributes': at, 'indices': accs(I.astype(np.uint16 if len(P) < 65536 else np.uint32), 5123 if len(P) < 65536 else 5125, 'SCALAR', 34963), 'material': 0}]})
m0 = j['materials'][0]
def img(ti):
    im = j['images'][j['textures'][ti]['source']]; bv = j['bufferViews'][im['bufferView']]; o = bv.get('byteOffset', 0)
    return Image.open(io.BytesIO(b[o:o + bv['byteLength']])).convert('RGB')
def tex(im, q):
    bb = io.BytesIO(); im.save(bb, 'WEBP', quality=q, method=6)
    G['images'].append({'bufferView': view(bb.getvalue()), 'mimeType': 'image/webp'}); G['textures'].append({'sampler': 0, 'extensions': {'EXT_texture_webp': {'source': len(G['images']) - 1}}}); return len(G['textures']) - 1
pbr = m0['pbrMetallicRoughness']
mat = {'name': 'hair', 'doubleSided': True, 'pbrMetallicRoughness': {'metallicFactor': 0, 'roughnessFactor': 0.6}}
if 'baseColorTexture' in pbr: mat['pbrMetallicRoughness']['baseColorTexture'] = {'index': tex(img(pbr['baseColorTexture']['index']), 90)}
if 'normalTexture' in m0: mat['normalTexture'] = {'index': tex(img(m0['normalTexture']['index']), 92), 'scale': m0['normalTexture'].get('scale', 0.8)}
G['materials'].append(mat)
while len(blob) % 4: blob.append(0)
G['buffers'][0]['byteLength'] = len(blob)
js = json.dumps(G, separators=(',', ':')).encode()
while len(js) % 4: js += b' '
open(dst, 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(js) + len(blob)) + struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(blob), b'BIN\x00') + blob)
print('wrote', dst, len(I) // 3, 'tris', round((28 + len(js) + len(blob)) / 1e3), 'KB', 'base tex', 'baseColorTexture' in pbr)
