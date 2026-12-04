"""Syntax Error's Meshy model, cut into the pieces the BossKit skeleton moves (js/app/syntax-meshy.js).

python3 fit_syntax.py MESHY.blend BASE.png EMISSIVE.png OUT.glb OUT_joints.json
  MESHY.blend   Meshy's textured .blend (one mesh, its own UVs, base/normal/roughness/metallic maps)
  BASE.png      the base colour to use (the lifted one), EMISSIVE.png the line map (tools/boss-model/README.md)
Writes a GLB of named meshes (head, chest, tail, shL, shR, armL, armR, foreL, foreR, handL, handR, clawL, clawR),
each left where it stands in the model, and the joints the game moves the skeleton to, in glTF space (y up, facing +z).
Meshy's +x is the boss's own left as he faces the camera; the game's R bones sit at +x, so +x pieces are R.
"""
import bpy, bmesh, json, math, sys
from mathutils import Vector, kdtree

src, base, emis, out, jout = sys.argv[-5:]
bpy.ops.wm.open_mainfile(filepath=src)
o = [x for x in bpy.data.objects if x.type == 'MESH'][0]
mat = o.data.materials[0]; nt = mat.node_tree
bsdf = [n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'][0]
for l in list(nt.links):
    if l.to_socket == bsdf.inputs['Base Color']: l.from_node.image = bpy.data.images.load(base)
em = nt.nodes.new('ShaderNodeTexImage'); em.image = bpy.data.images.load(emis)
nt.links.new(em.outputs['Color'], bsdf.inputs['Emission Color']); bsdf.inputs['Emission Strength'].default_value = 1.0

# shading: Meshy gave every face its own normal (blocky squares); smooth curved surfaces, keep plate edges hard
bpy.context.view_layer.objects.active = o; o.select_set(True)
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=0.0002)
bpy.ops.mesh.separate(type='LOOSE'); bpy.ops.object.mode_set(mode='OBJECT')
parts = [x for x in bpy.data.objects if x.type == 'MESH']

def wverts(p): return [p.matrix_world @ v.co for v in p.data.vertices]
def cen(vs): return sum(vs, Vector()) / len(vs)
info = []
for p in parts:
    vs = wverts(p)
    if len(vs) < 12: bpy.data.objects.remove(p); continue
    info.append((p, len(vs), cen(vs), vs))
info.sort(key=lambda r: -r[1])
big = info[:7]
head = max(big, key=lambda r: r[2].z)
mid = [r for r in big if abs(r[2].x) < 0.05 and r is not head]
chest = max(mid, key=lambda r: r[2].z); tail = min(mid, key=lambda r: r[2].z)
side = [r for r in big if abs(r[2].x) >= 0.05]
arms = sorted(side, key=lambda r: -r[1])[:2]; plates = [r for r in side if r not in arms]
name = {}
name[head[0]] = 'head'; name[chest[0]] = 'chest'; name[tail[0]] = 'tail'
for r in arms: name[r[0]] = 'armR' if r[2].x > 0 else 'armL'
for r in plates: name[r[0]] = 'shR' if r[2].x > 0 else 'shL'
rest = [r for r in info if r[0] not in name]
# each hand: its biggest loose piece is the palm, the rest are finger joints (they curl together on the claw bone)
J = {}
for k, sx in (('R', 1), ('L', -1)):
    hs = [r for r in rest if r[2].x * sx > 0]
    palm = max(hs, key=lambda r: r[1]); name[palm[0]] = 'hand' + k
    # the fingers: each segment hangs from the piece it touches, found by walking out from the palm (pieces
    # closer than 2.5 mm touch). Each gets its joint (the centre of where it meets its parent) and the axis it
    # curls about, which turns its length toward the palm (the palm faces his body: -x on the +x hand)
    fr = [r for r in hs if r is not palm]
    # one finger comes fused to the palm: cut the palm level with where the other fingers meet it, and the
    # piece below in two level with their middle joints, so it curls like the rest
    def tree(vs):
        t = kdtree.KDTree(len(vs)); [t.insert(v, i) for i, v in enumerate(vs)]; t.balance(); return t
    pt = tree(palm[3]); top = max(fr, key=lambda r: r[2].z)
    def touch(r, t):
        dd = sorted(r[3], key=lambda v: t.find(v)[2]); return cen(dd[:max(4, len(dd) // 8)]) if t.find(dd[0])[2] < 0.0025 else None
    base = [touch(r, pt) for r in fr if r is not top]; base = [v for v in base if v]
    z1 = sum(v.z for v in base) / len(base)
    mids = []
    for r in fr:
        for q in fr:
            if q is r or q is top or touch(q, pt) is None: continue
            v = touch(r, tree(q[3])) if touch(r, pt) is None else None
            if v: mids.append(v.z)
    z2 = sum(mids) / len(mids) if mids else z1 - 0.03
    cap_i = None
    def cut(obj_vs_owner, zc):
        o = obj_vs_owner
        bm = bmesh.new(); bm.from_mesh(o.data); bm.transform(o.matrix_world)
        lo = bm.copy()
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, zc), plane_no=(0, 0, 1), clear_inner=True)
        bmesh.ops.bisect_plane(lo, geom=lo.verts[:] + lo.edges[:] + lo.faces[:], plane_co=(0, 0, zc), plane_no=(0, 0, 1), clear_outer=True)
        for b in (bm, lo):
            e = [x for x in b.edges if x.is_boundary]
            if e: bmesh.ops.holes_fill(b, edges=e, sides=0)
        o.matrix_world.identity(); bm.to_mesh(o.data); bm.free()
        m2 = o.data.copy(); lo.to_mesh(m2); lo.free()
        o2 = bpy.data.objects.new(o.name + '_lo', m2); bpy.context.collection.objects.link(o2)
        return o2
    def rec(o):
        vs = [o.matrix_world @ v.co for v in o.data.vertices]; return (o, len(vs), cen(vs), vs)
    # just below the knuckle line, so the strip the other fingers hang from stays on the palm
    z1 -= float(__import__('os').environ.get('KNUCKLE_DROP', '0.007'))
    lo1 = cut(palm[0], z1); palm = rec(palm[0]); fused = []
    if len(lo1.data.vertices) > 12:
        lo2 = cut(lo1, z2)
        fused = [rec(lo1)] + ([rec(lo2)] if len(lo2.data.vertices) > 12 else [])
    print('fused finger cut', k, round(z1, 4), round(z2, 4), len(lo1.data.vertices))
    trees = {id(r): kdtree.KDTree(len(r[3])) for r in [palm] + fr}
    fr += fused
    trees.update({id(r): kdtree.KDTree(len(r[3])) for r in fused})
    for r in [palm] + fr:
        t = trees[id(r)]; [t.insert(v, i) for i, v in enumerate(r[3])]; t.balance()
    near = lambda a, b: min(trees[id(b)].find(v)[2] for v in a[3])
    placed, frontier, order = {id(palm): 'palm'}, [palm], []
    while frontier:
        nxt = []
        for par in frontier:
            for r in fr:
                if id(r) in placed or near(r, par) > 0.0025: continue
                placed[id(r)] = 'claw%s%d' % (k, len(order)); order.append((r, par)); nxt.append(r)
        frontier = nxt
    # the finger cut off the palm hangs from the palm and its tip from it, whatever else they touch
    order = [(r, palm if fused and r is fused[0] else fused[0] if len(fused) > 1 and r is fused[1] else par) for r, par in order]
    # a finger still in one piece gets cut where the other fingers' bases end, so it bends at two places like them
    top = lambda r: max(v.z for v in r[3])
    tb = min(fr, key=lambda r: -r[2].z) if fr else None
    has_kid = {id(par) for r, par in order}
    steps = sorted(top(par) - top(r) for r, par in order if par is not palm and par is not tb)
    if steps:
        L = steps[len(steps) // 2]
        for i, (r, par) in enumerate(list(order)):
            if par is not palm or r is tb or id(r) in has_kid: continue
            lo = cut(r[0], top(r) - L)
            if len(lo.data.vertices) <= 12: continue
            up, dn = rec(r[0]), rec(lo)
            for x in (up, dn):
                t = trees[id(x)] = kdtree.KDTree(len(x[3])); [t.insert(v, j) for j, v in enumerate(x[3])]; t.balance()
            placed[id(up)] = placed.pop(id(r)); order[i] = (up, par)
            placed[id(dn)] = 'claw%s%d' % (k, len(order)); order.append((dn, up))
            print('one-piece finger cut', k, placed[id(up)], round(L, 4))
    pnorm = Vector((-sx, 0, 0)); J.setdefault('fingers', {})[k] = []
    thumb_base = min(fr, key=lambda r: -r[2].z) if fr else None   # the thumb's base sits highest on the palm
    for r, par in order:
        nm = placed[id(r)]; name[r[0]] = nm
        dd = sorted(r[3], key=lambda v: trees[id(par)].find(v)[2]); piv = cen(dd[:max(4, len(dd) // 8)])
        d = (r[2] - piv).normalized(); ax = d.cross(pnorm).normalized()
        thumb = r is thumb_base or (placed[id(par)] != 'palm' and par is thumb_base)
        J['fingers'][k].append({'name': nm, 'parent': placed[id(par)], 'pivot': piv, 'axis': ax, 'thumb': thumb, 'seg': 0 if placed[id(par)] == 'palm' else 1, 'front': -r[2].y})
    # which finger each is: the thumb, then the rest front to back (the thumb side is the front) as index to pinky.
    # A segment copies the clip's bends for its joints: a base with a tip on it takes joint 1, the tip joints 2 and 3,
    # a finger in one piece all three; the thumb's base takes joints 1 and 2, its tip joint 3
    fl = J['fingers'][k]; byname = {f['name']: f for f in fl}
    bases = sorted([f for f in fl if f['seg'] == 0 and not f['thumb']], key=lambda f: -f['front'])
    for f, role in zip(bases, ['Index', 'Middle', 'Ring', 'Pinky']): f['role'] = role
    for f in fl:
        kids = [g for g in fl if g['parent'] == f['name']]
        if f['seg'] == 0: f['joints'] = ([1, 2] if f['thumb'] else [1]) if kids else [1, 2, 3]
        else: f['role'] = byname[f['parent']].get('role'); f['joints'] = [3] if f['thumb'] else [2, 3]
        if f['thumb']: f['role'] = 'Thumb'
        del f['front']
    # the knuckle line: the bottom of the palm
    pv = sorted(palm[3], key=lambda v: v.z); J['knuckle' + k] = cen(pv[:max(4, len(pv) // 4)])

def ends(vs, axis, frac):
    ts = sorted(vs, key=lambda v: v.dot(axis)); n = max(4, int(len(ts) * frac))
    return cen(ts[:n]), cen(ts[-n:])

# arms: the axis from the top end to the bottom end; cut at the narrowest cross-section in the middle third
for p, k in [(p, n[-1]) for p, n in name.items() if n in ('armR', 'armL')]:
    vs = wverts(p)
    lo, hi = ends(vs, Vector((0, 0, 1)), 0.06)          # wrist (bottom), shoulder (top)
    axis = (lo - hi).normalized()
    t0, t1 = hi.dot(axis), lo.dot(axis); L = t1 - t0
    best, bt = 9, None
    for i in range(36, 66, 2):
        t = t0 + L * i / 100
        ring = [v for v in vs if abs(v.dot(axis) - t) < L * 0.02]
        if len(ring) < 8: continue
        c = cen(ring); r = sum((v - c - axis * (v - c).dot(axis)).length for v in ring) / len(ring)
        if r < best: best, bt = r, t
    elbow_c = hi + axis * (bt - t0)
    # the two halves overlap past the cut so the elbow stays closed when it bends; the cut ends get a dark cap
    ov = L * 0.045
    if 'cap' not in p.data.materials:
        cap = bpy.data.materials.get('cap') or bpy.data.materials.new('cap'); cap.use_nodes = True
        cb = [n for n in cap.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'][0]
        cb.inputs['Base Color'].default_value = (0.03, 0.035, 0.04, 1); cb.inputs['Metallic'].default_value = 0.8; cb.inputs['Roughness'].default_value = 0.5
        p.data.materials.append(cap)
    ci = list(p.data.materials).index(p.data.materials['cap'])
    bm = bmesh.new(); bm.from_mesh(p.data); bm.transform(p.matrix_world)
    up = bm.copy()
    bmesh.ops.bisect_plane(up, geom=up.verts[:] + up.edges[:] + up.faces[:], plane_co=elbow_c + axis * ov, plane_no=axis, clear_outer=True)
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=elbow_c - axis * ov, plane_no=axis, clear_inner=True)
    for b in (up, bm):
        edges = [e for e in b.edges if e.is_boundary]
        if edges:
            r = bmesh.ops.holes_fill(b, edges=edges, sides=0)
            for f in r['faces']: f.material_index = ci
    p.matrix_world.identity()
    up.to_mesh(p.data); up.free()
    fm = p.data.copy(); bm.to_mesh(fm); bm.free()
    fo = bpy.data.objects.new('fore' + k, fm); bpy.context.collection.objects.link(fo); name[fo] = 'fore' + k
    J['shoulder' + k] = hi; J['elbow' + k] = elbow_c; J['wrist' + k] = lo

# body joints: the neck at the bottom of the head, the hips at the top of the tail piece
hv = sorted(head[3], key=lambda v: v.z); J['neck'] = cen(hv[:max(4, len(hv) // 8)])
tv = sorted(tail[3], key=lambda v: -v.z); J['hips'] = cen(tv[:max(4, len(tv) // 10)])
cv = chest[3]; J['chest'] = cen(cv)
J['top'] = Vector((0, 0, max(v.z for r in info for v in r[3]))); J['tip'] = Vector((0, 0, min(v.z for r in info for v in r[3])))

# one mesh per bone name
by = {}
for p, n in list(name.items()):
    if p.name not in bpy.data.objects: continue
    by.setdefault(n, []).append(p)
for n, ps in by.items():
    bpy.ops.object.select_all(action='DESELECT')
    for p in ps: p.select_set(True)
    bpy.context.view_layer.objects.active = ps[0]
    if len(ps) > 1: bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active; ob.name = n; ob.data.name = n
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(35))
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_image_format='WEBP', export_image_quality=88)
gl = lambda v: [round(v.x, 5), round(v.z, 5), round(-v.y, 5)]   # Blender z-up to glTF y-up
glv = lambda v: [round(v.x, 5), round(v.z, 5), round(-v.y, 5)]
out = {k: gl(v) for k, v in J.items() if k != 'fingers'}
out['fingers'] = {k: [{**f, 'pivot': gl(f['pivot']), 'axis': glv(f['axis'])} for f in fs] for k, fs in J['fingers'].items()}
json.dump(out, open(jout, 'w'), indent=1)
print('parts', sorted((n, len(by[n])) for n in by)); print('fingers', json.dumps(out['fingers']))
