# a grey preview of every part file, and one exploded view per model, all from the same three-quarter angle
import bpy, sys, glob, os
from mathutils import Vector
OUT = sys.argv[-1]
os.makedirs(f'{OUT}/Previews', exist_ok=True)
def setup():
    sc = bpy.context.scene; sc.render.engine = 'BLENDER_WORKBENCH'; sc.display.shading.light = 'STUDIO'; sc.display.shading.color_type = 'SINGLE'
    sc.display.shading.single_color = (0.62, 0.66, 0.7); sc.display.shading.show_cavity = True
    sc.render.resolution_x = sc.render.resolution_y = 360; sc.render.film_transparent = False
    sc.world = bpy.data.worlds.new('w'); sc.world.color = (0.08, 0.09, 0.1)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
    return sc, cam
def frame(sc, cam, objs, path):
    vs = [o.matrix_world @ v.co for o in objs for v in o.data.vertices]
    lo = Vector((min(v.x for v in vs), min(v.y for v in vs), min(v.z for v in vs))); hi = Vector((max(v.x for v in vs), max(v.y for v in vs), max(v.z for v in vs)))
    c = (lo + hi) / 2; r = (hi - lo).length / 2
    d = Vector((0.75, -0.95, 0.55)).normalized()
    cam.location = c + d * r * 3.0; cam.rotation_euler = (c - cam.location).to_track_quat('-Z', 'Y').to_euler(); cam.data.lens = 50
    sc.render.filepath = path; bpy.ops.render.render(write_still=True)
for f in sorted(glob.glob(f'{OUT}/Parts/*.glb')):
    bpy.ops.wm.read_factory_settings(use_empty=True); sc, cam = setup()
    bpy.ops.import_scene.gltf(filepath=f)
    frame(sc, cam, [o for o in bpy.data.objects if o.type == 'MESH'], f'{OUT}/Previews/' + os.path.basename(f)[:-4] + '.png')
for f in sorted(glob.glob(f'{OUT}/Assembled/*.glb')):
    bpy.ops.wm.read_factory_settings(use_empty=True); sc, cam = setup()
    bpy.ops.import_scene.gltf(filepath=f)
    ms = [o for o in bpy.data.objects if o.type == 'MESH']
    frame(sc, cam, ms, f'{OUT}/Previews/' + os.path.basename(f)[:-4] + '.png')
    # exploded: each part pushed out from the middle along the line to its own centre
    vs = [o.matrix_world @ v.co for o in ms for v in o.data.vertices]; mid = sum(vs, Vector()) / len(vs)
    for o in ms:
        pc = sum((o.matrix_world @ v.co for v in o.data.vertices), Vector()) / len(o.data.vertices)
        o.location += (pc - mid) * 0.9
    bpy.context.view_layer.update()
    frame(sc, cam, ms, f'{OUT}/Previews/' + os.path.basename(f)[:-4] + '__exploded.png')
print('thumbs done')
