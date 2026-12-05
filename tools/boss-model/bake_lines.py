# Syntax Error: bake the plate-edge lines (Bevel normal against the true normal) into a mask, and save Meshy's maps
import bpy, sys
bpy.ops.wm.open_mainfile(filepath=__import__('sys').argv[-2])
o = bpy.data.objects['model']
for im in bpy.data.images:
    if im.packed_file: im.filepath_raw = __import__('os').environ.get('OUT', 'out/') + im.name; im.file_format = 'PNG'; im.save()
sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = int(sys.argv[-1]) if sys.argv[-1].isdigit() else 8
# merge by distance + smooth by angle first, so "true normal" means the smoothed surface and not Meshy's per-face normals
bpy.context.view_layer.objects.active = o; o.select_set(True)
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=0.0002); bpy.ops.object.mode_set(mode='OBJECT')
bpy.ops.object.shade_smooth_by_angle(angle=0.6109)
m = o.data.materials[0]; nt = m.node_tree
for n in list(nt.nodes):
    if n.type not in ('OUTPUT_MATERIAL', 'TEX_IMAGE'): nt.nodes.remove(n)
out = [n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL'][0]
bev = nt.nodes.new('ShaderNodeBevel'); bev.samples = 16; bev.inputs['Radius'].default_value = 0.0045
geo = nt.nodes.new('ShaderNodeNewGeometry')
dot = nt.nodes.new('ShaderNodeVectorMath'); dot.operation = 'DOT_PRODUCT'
nt.links.new(bev.outputs['Normal'], dot.inputs[0]); nt.links.new(geo.outputs['True Normal'], dot.inputs[1])
em = nt.nodes.new('ShaderNodeEmission'); nt.links.new(dot.outputs['Value'], em.inputs['Color'])
nt.links.new(em.outputs['Emission'], out.inputs['Surface'])
img = bpy.data.images.new('lines', 2048, 2048, float_buffer=True)
t = nt.nodes.new('ShaderNodeTexImage'); t.image = img; nt.nodes.active = t
sc.render.bake.margin = 6
bpy.ops.object.bake(type='EMIT')
img.filepath_raw = '/home/claude/se/out/lines_dot.exr'; img.file_format = 'OPEN_EXR'; img.save()
print('baked')
