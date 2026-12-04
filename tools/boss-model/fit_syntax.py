"""Syntax Error's Meshy model, cut into the pieces the BossKit skeleton moves (js/app/syntax-meshy.js).

python3 fit_syntax.py MESHY.blend BASE.png EMISSIVE.png OUT.glb OUT_joints.json
  MESHY.blend   Meshy's textured .blend (one mesh, its own UVs, base/normal/roughness/metallic maps)
  BASE.png      the base colour to use (the lifted one), EMISSIVE.png the line map (tools/boss-model/README.md)
Writes a GLB of named meshes (head, chest, tail, shL, shR, armL, armR, foreL, foreR, handL, handR, clawL, clawR),
each left where it stands in the model, and the joints the game moves the skeleton to, in glTF space (y up, facing +z).
Meshy's +x is the boss's own left as he faces the camera; the game's R bones sit at +x, so +x pieces are R.
"""
import bpy, bmesh, json, math, sys
from mathutils import Vector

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
    fingers = [r[0] for r in hs if r is not palm]
    for f in fingers: name[f] = 'claw' + k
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
json.dump({k: gl(v) for k, v in J.items()}, open(jout, 'w'), indent=1)
print('parts', sorted((n, len(by[n])) for n in by)); print('joints', {k: gl(v) for k, v in J.items()})
