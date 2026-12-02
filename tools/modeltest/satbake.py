"""Hard-surface bake for an untextured Meshy prop (first used on the Sunfall satellite, Gid 2 Dec 2026: "looks like clay
molded together rather than metal parts").

The mesh is split into panels wherever the surface bends more than ANGLE degrees; tiny panels join the neighbour they
sit flattest against. Each panel gets its own paint and finish, normals are split at panel borders (hard edges), and
creases go dark while sharp outer edges catch a thin worn-metal highlight. The result is written as vertex colours:
RGB the paint, A the finish (0 painted plate, 1/3 bare metal, 2/3 gold foil, 1 solar cell), which meteor.js reads.

  python3 satbake.py IN.glb OUT.glb [--angle 22]
"""
import sys, numpy as np, trimesh
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

args = [a for a in sys.argv[1:] if not a.startswith('--')]
ANGLE = float(sys.argv[sys.argv.index('--angle') + 1]) if '--angle' in sys.argv else 22.0
src, dst = args[0], args[1]
m = trimesh.load(src, force='mesh'); m.merge_vertices()
F, V = m.faces, m.vertices
nf = len(F)
adj, ang = m.face_adjacency, np.degrees(m.face_adjacency_angles)

# ---------- panels ----------
# grown from seeds: a face joins while its edge to the panel bends less than ANGLE and it still faces within SPREAD
# degrees of the panel's first face, so a smooth blob still breaks into plates instead of one rounded skin
SPREAD = float(sys.argv[sys.argv.index('--spread') + 1]) if '--spread' in sys.argv else 28.0
fn = m.face_normals
nbrs = [[] for _ in range(nf)]
for (x, y), a2 in zip(adj, ang):
    if a2 < ANGLE: nbrs[x].append(y); nbrs[y].append(x)
lab = -np.ones(nf, int); cosS = np.cos(np.radians(SPREAD)); cur = 0
for seed in np.argsort(-m.area_faces):
    if lab[seed] >= 0: continue
    lab[seed] = cur; st = [seed]; sn = fn[seed]
    while st:
        f = st.pop()
        for h in nbrs[f]:
            if lab[h] < 0 and fn[h] @ sn > cosS: lab[h] = cur; st.append(h)
    cur += 1
area = m.area_faces
small = lambda: np.bincount(lab, weights=area, minlength=lab.max() + 1)[lab] < m.area * 0.002
for _ in range(60):   # tiny panels join the neighbour they lie flattest against
    s = small()
    if not s.any(): break
    a, b = adj[:, 0], adj[:, 1]
    cand = []
    for x, y in ((a, b), (b, a)):
        k = s[x] & ~s[y]
        cand.append(np.c_[x[k], y[k], (fn[x[k]] * fn[y[k]]).sum(1)])
    c = np.vstack(cand)
    if not len(c): break
    c = c[np.lexsort((-c[:, 2], c[:, 0]))]
    first = np.unique(c[:, 0].astype(int), return_index=True)[1]
    lab[c[first, 0].astype(int)] = lab[c[first, 1].astype(int)]
_, lab = np.unique(lab, return_inverse=True)
P = lab.max() + 1
parea = np.bincount(lab, weights=area, minlength=P)
pc = np.zeros((P, 3)); np.add.at(pc, lab, m.triangles_center * area[:, None]); pc /= parea[:, None]
pn = np.zeros((P, 3)); np.add.at(pn, lab, fn * area[:, None]); pn /= np.linalg.norm(pn, axis=1, keepdims=True) + 1e-9
print('panels', P, 'faces', nf)

# ---------- paint per panel ----------
# the satellite's own frame: body inside |z| < 0.27, wings at y 0.09-0.17 beyond it, antenna below y -0.1
rng = np.random.default_rng(7)
PAINT = {'plate': [(0.22, 0.24, 0.27), (0.33, 0.35, 0.39), (0.4, 0.42, 0.46)], 'white': (0.4, 0.41, 0.43), 'red': (0.62, 0.11, 0.13),
         'metal': (0.62, 0.64, 0.68), 'dark': (0.11, 0.12, 0.14), 'foil': (0.86, 0.6, 0.22), 'cell': (0.05, 0.12, 0.3), 'frame': (0.66, 0.68, 0.72)}
TYPE = {'plate': 0, 'white': 0, 'red': 0, 'dark': 0, 'metal': 1 / 3, 'foil': 2 / 3, 'cell': 1.0, 'frame': 1 / 3}
body = (np.abs(pc[:, 2]) < 0.3) & (pc[:, 1] > -0.1)
bodyA = parea[body].sum()
order = np.argsort(-parea)
print('body panels', int(body.sum()), 'largest body shares', np.round(np.sort(parea[body])[::-1][:12] / bodyA, 3).tolist())
kind = []
for i in range(P):
    x, y, z = pc[i]; n = pn[i]; big = parea[i] > bodyA * 0.012
    if abs(z) > 0.27 and 0.085 < y < 0.172:
        kind.append('cell' if abs(x - 0.008) < 0.15 and abs(z) < 0.93 and abs(n[1]) > 0.7 else 'frame')
    elif y < -0.1:
        kind.append('dark' if rng.random() < 0.5 else 'metal')           # antenna mast
    elif n[1] < -0.55 and big:
        kind.append('foil')                                              # thermal blanket underneath
    elif not big:
        r = rng.random(); kind.append('plate' if r < 0.55 else 'metal' if r < 0.8 else 'dark' if r < 0.96 else 'red')
    elif n[1] > 0.6 and rng.random() < 0.35:
        kind.append('white')                                             # radiator panels on top
    else:
        kind.append('plate')
kind = np.array(kind)
base = np.array([PAINT[k][rng.integers(3)] if k == 'plate' else PAINT[k] for k in kind])
typ = np.array([TYPE[k] for k in kind])
print({k: int((kind == k).sum()) for k in np.unique(kind)})

# ---------- creases and edges (on the joined mesh) ----------
# concavity: how far a vertex sits below its neighbours along its normal; negative means an outer edge
vn = m.vertex_normals
cav = np.zeros(len(V))
for i, nb in enumerate(m.vertex_neighbors):
    if nb: cav[i] = np.mean((V[nb] - V[i]) @ vn[i])
scale = np.median(m.edges_unique_length)
cav = np.clip(cav / scale, -1, 1)

# ---------- split at panel borders and write ----------
key = {}; nv = []; nidx = np.zeros_like(F)
for f in range(nf):
    for j in range(3):
        k = (F[f, j], lab[f])
        if k not in key: key[k] = len(nv); nv.append(k)
        nidx[f, j] = key[k]
nv = np.array(nv)
pos = V[nv[:, 0]]
nrm = np.zeros((len(nv), 3)); np.add.at(nrm, nidx.reshape(-1), np.repeat(fn * area[:, None], 3, axis=0)); nrm /= np.linalg.norm(nrm, axis=1, keepdims=True) + 1e-9
FLAT = float(sys.argv[sys.argv.index('--flat') + 1]) if '--flat' in sys.argv else 0.85
nrm = (1 - FLAT) * nrm + FLAT * pn[nv[:, 1]]; nrm /= np.linalg.norm(nrm, axis=1, keepdims=True) + 1e-9
col = base[nv[:, 1]].copy()
c = cav[nv[:, 0]]
col *= (1 - 0.55 * np.clip(c * 2.2, 0, 1))[:, None]                      # creases dark
edge = np.clip(-c * 2.5, 0, 1)
border = np.zeros(len(nv)); vb = np.bincount(nv[:, 0], minlength=len(V)) > 1; border[vb[nv[:, 0]]] = 1
fold = edge * border
col = col * (1 - fold[:, None]) + np.array(PAINT['metal'])[None, :] * (0.7 + 0.5 * fold[:, None]) * fold[:, None]
t = typ[nv[:, 1]].copy()
t = np.where((fold > 0.25) & (t < 0.2), 1 / 3, t)                           # bare metal along the outer folds
rgba = np.c_[np.clip(col, 0, 1) ** 2.2, t]   # glTF vertex colours are linear; the palette above is written as sRGB
out = trimesh.Trimesh(pos, nidx, vertex_normals=nrm, vertex_colors=(rgba * 255).round().astype(np.uint8), process=False)
out.export(dst, include_normals=True)
print('wrote', dst, len(nidx), 'faces', len(nv), 'verts')
