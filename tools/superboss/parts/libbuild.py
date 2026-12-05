# Parts library builder (5 Dec 2026): splits a Meshy part-segmentation GLB into one slimmed GLB per part, all in one frame
# per model so any set of them loads back assembled:
#   +Z forward (the head or snout end), +Y up, origin at the centre of the back end where it joins, the whole model 1 long.
# Also writes the assembled slimmed model, a preview per part and a JSON line per part for the inventory.
#   python3 libbuild.py <src.glb> <model-name> <out-dir> <config-name>
import bpy, sys, json, math, os
from mathutils import Vector, Matrix
SRC, NAME, OUT, CFG = sys.argv[-4:]
CFGS = {
    # Meshy x along the body with the dome (front) at -x
    'segment': {'rot': Matrix.Rotation(math.radians(90), 4, 'Z'),
                'names': {'model_part0': 'front-dome', 'model_part1': 'shell', 'model_part2': 'fin-left', 'model_part3': 'back-cap', 'model_part4': 'dorsal-blade', 'model_part5': 'fin-right'}},
    # snout at -y already
    'leviathan-head': {'rot': Matrix.Identity(4),
                'names': {'model_part0': 'neck-socket', 'model_part1': 'jaw', 'model_part2': 'skull', 'model_part3': 'horn-right', 'model_part4': 'horn-left'},
                'frills': True},
    'hydra-head': {'rot': Matrix.Identity(4),
                'names': {'model_part0': 'neck-collar', 'model_part1': 'skull', 'model_part2': 'jaw', 'model_part3': 'crest-left', 'model_part4': 'crest-middle', 'model_part5': 'crest-right',
                          'model_part6': 'jaw-teeth-a', 'model_part7': 'jaw-teeth-b', 'model_part8': 'jaw-fangs', 'model_part9': 'jaw-teeth-c'}},
    # front at -y. Meshy -x is the model's right side (glTF +X is its left)
    'hydra-neck': {'rot': Matrix.Identity(4),
                'names': {'model_part2': 'front-dome', 'model_part4': 'back-dome', 'model_part5': 'shell', 'model_part1': 'spike-front', 'model_part0': 'spike-middle', 'model_part3': 'spike-rear'}},
    'hydra-hull': {'rot': Matrix.Identity(4),
                'names': {'model_part0': 'hull', 'model_part7': 'socket-middle', 'model_part5': 'socket-right', 'model_part9': 'socket-left',
                          'model_part8': 'socket-ring-middle', 'model_part6': 'socket-ring-right', 'model_part10': 'socket-ring-left',
                          'model_part11': 'blade-right-front', 'model_part2': 'blade-right-middle', 'model_part1': 'blade-right-rear',
                          'model_part12': 'blade-left-front', 'model_part4': 'blade-left-middle', 'model_part3': 'blade-left-rear'}},
}
C = CFGS[CFG]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
ms = [o for o in bpy.data.objects if o.type == 'MESH']
for o in ms:
    o.data.transform(C['rot'] @ o.matrix_world); o.matrix_world = Matrix.Identity(4)
    for c in list(o.data.color_attributes): o.data.color_attributes.remove(c)
    o.data.materials.clear()
    n = C['names'].get(o.name, o.name); o.name = n; o.data.name = n
def sel(o):
    for x in bpy.data.objects: x.select_set(x == o)
    bpy.context.view_layer.objects.active = o
if C.get('frills'):
    # the Leviathan's cheek frills come out on the jaw in Meshy's split: cut them off by position (see build.py, 5 Dec)
    jaw = bpy.data.objects['jaw']; sel(jaw)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='DESELECT'); bpy.ops.object.mode_set(mode='OBJECT')
    for p in jaw.data.polygons: p.select = abs(p.center.x) > 0.0165 and p.center.y > 0.008
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.separate(type='SELECTED'); bpy.ops.object.mode_set(mode='OBJECT')
    fr = [o for o in bpy.data.objects if o.name.startswith('jaw.')][0]; fr.name = 'cheek-frills'; fr.data.name = 'cheek-frills'
ms = [o for o in bpy.data.objects if o.type == 'MESH']
tri = {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in ms}
total = sum(tri.values())
# frame: origin at the middle of the back end, +Y (Blender) back, scaled to length 1
allv = [v.co for o in ms for v in o.data.vertices]
lo = Vector((min(v.x for v in allv), min(v.y for v in allv), min(v.z for v in allv))); hi = Vector((max(v.x for v in allv), max(v.y for v in allv), max(v.z for v in allv)))
L = hi.y - lo.y
M = Matrix.Scale(1 / L, 4) @ Matrix.Translation(-Vector(((lo.x + hi.x) / 2, hi.y, (lo.z + hi.z) / 2)))
rows = []
for o in ms:
    o.data.transform(M)
    b = max(300, min(12000, round(24000 * tri[o.name] / total)))
    sel(o)
    m = o.modifiers.new('dec', 'DECIMATE'); m.ratio = min(1, b / tri[o.name]); m.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier='dec')
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=0.0002); bpy.ops.object.mode_set(mode='OBJECT')
    bpy.ops.object.shade_smooth_by_angle(angle=0.61)
    vs = [v.co for v in o.data.vertices]
    blo = Vector((min(v.x for v in vs), min(v.y for v in vs), min(v.z for v in vs))); bhi = Vector((max(v.x for v in vs), max(v.y for v in vs), max(v.z for v in vs)))
    # bounds in the exported (glTF) frame: x, z up, -y forward
    gl = lambda v: [round(v.x, 3), round(v.z, 3), round(-v.y, 3)]
    rows.append({'model': NAME, 'part': o.name, 'file': f'{NAME}__{o.name}.glb', 'tris': sum(len(p.vertices) - 2 for p in o.data.polygons), 'meshyTris': tri[o.name],
                 'min': gl(Vector((blo.x, bhi.y, blo.z))), 'max': gl(Vector((bhi.x, blo.y, bhi.z)))})
os.makedirs(f'{OUT}/Parts', exist_ok=True); os.makedirs(f'{OUT}/Assembled', exist_ok=True)
def export(objs, path):
    for x in bpy.data.objects: x.select_set(x in objs)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_apply=True, export_materials='NONE', export_normals=True)
for o in ms: export([o], f'{OUT}/Parts/{NAME}__{o.name}.glb')
export(ms, f'{OUT}/Assembled/{NAME}.glb')
with open(f'{OUT}/{NAME}.json', 'w') as f: json.dump({'model': NAME, 'source': os.path.basename(SRC), 'lengthMeshy': L, 'parts': rows}, f, indent=1)
print('done', NAME, len(rows), 'parts', sum(r['tris'] for r in rows), 'tris')
