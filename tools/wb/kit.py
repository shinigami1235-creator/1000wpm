"""tools/wb/kit.py (python3.11, bpy): models the World Boss stage pieces and exports them as geometry-only GLBs into
assets/wb/. Materials are named by role (conc, floor, debris, metal, plate, steel, grate, rock, void, cable, glow_a,
glow_b, glow_w, glow_r) and js/app/wb/stages.js swaps them for the shared Poly Haven materials, so no texture is
stored twice. UVs are in metres (1 UV unit = 1 m), so a material's tile size is set once in code.
Every piece stands on its origin, Y up, facing +Z. Breakable pieces have their pre-broken chunks next to them,
named <piece>_c<n>, each with its own origin at its centre.
  python3.11 tools/wb/kit.py            -> assets/wb/wb-kit.glb, wb-hall.glb, wb-vault.glb, wb-roof.glb
  (needs the native gltfpack 1.3, at $GLTFPACK; see the glb-slim skill's setup.sh)
"""
import bpy, bmesh, math, random, os
from mathutils import Matrix, Vector, Euler

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'assets', 'wb')
MATS = ['conc', 'floor', 'debris', 'metal', 'plate', 'steel', 'grate', 'rock', 'void', 'cable', 'glow_a', 'glow_b', 'glow_w', 'glow_r']
PREVIEW = {'conc': (.5, .5, .5), 'floor': (.4, .4, .4), 'debris': (.45, .43, .4), 'metal': (.15, .18, .22), 'plate': (.5, .5, .52), 'steel': (.4, .4, .42),
           'grate': (.3, .25, .2), 'rock': (.2, .2, .2), 'void': (0, 0, 0), 'cable': (.03, .03, .03), 'glow_a': (0, 1, .5), 'glow_b': (0, .8, 1),
           'glow_w': (1, 1, 1), 'glow_r': (1, .1, .1)}

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for m in MATS:
        mat = bpy.data.materials.new(m); mat.diffuse_color = (*PREVIEW[m], 1)
reset()
M = {m: i for i, m in enumerate(MATS)}

class Build:
    """one mesh built from parts, each part with its own material"""
    def __init__(self): self.bm = bmesh.new()
    def _new(self, fn):
        old = set(self.bm.faces); fn(); return [f for f in self.bm.faces if f not in old]
    def box(self, size, at=(0, 0, 0), mat='metal', bevel=0.0, rot=(0, 0, 0), seg=1, sub=None):
        """size (x, y-up, z) in game axes; at is the centre"""
        sx, sy, sz = size
        def mk():
            m = Matrix.Translation(Vector(at)) @ Euler(rot).to_matrix().to_4x4() @ Matrix.Diagonal((sx, sy, sz, 1))
            r = bmesh.ops.create_cube(self.bm, size=1, matrix=m)
            if bevel > 0:
                vs = set(r['verts']); es = list({e for v in vs for e in v.link_edges})
                bmesh.ops.bevel(self.bm, geom=list(vs) + es, offset=bevel, segments=seg, profile=0.5, affect='EDGES', clamp_overlap=True)
        fs = self._new(mk)
        for f in fs: f.material_index = M[mat]
        return fs
    def cyl(self, r, h, at=(0, 0, 0), mat='steel', rot=(0, 0, 0), n=10, r2=None, cap=True):
        """a cylinder along its local Y, centred on at"""
        def mk():
            m = Matrix.Translation(Vector(at)) @ Euler(rot).to_matrix().to_4x4() @ Matrix.Rotation(math.pi / 2, 4, 'X')
            bmesh.ops.create_cone(self.bm, cap_ends=cap, cap_tris=False, segments=n, radius1=r, radius2=r if r2 is None else r2, depth=h, matrix=m)
        fs = self._new(mk)
        for f in fs: f.material_index = M[mat]
        return fs
    def rod(self, a, b, r=0.05, mat='steel', n=6):
        a, b = Vector(a), Vector(b); d = b - a
        q = Vector((0, 1, 0)).rotation_difference(d.normalized())
        def mk():
            m = Matrix.Translation((a + b) / 2) @ q.to_matrix().to_4x4() @ Matrix.Rotation(math.pi / 2, 4, 'X')
            bmesh.ops.create_cone(self.bm, cap_ends=True, cap_tris=False, segments=n, radius1=r, radius2=r, depth=d.length, matrix=m)
        fs = self._new(mk)
        for f in fs: f.material_index = M[mat]
        return fs
    def obj(self, name, coll=None):
        # game axes (x, y-up, z-toward-camera) -> Blender (x, -z, y); the glTF exporter turns it back
        bmesh.ops.transform(self.bm, matrix=Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1))), verts=self.bm.verts)
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        me = bpy.data.meshes.new(name)
        self.bm.to_mesh(me); self.bm.free()
        for m in MATS: me.materials.append(bpy.data.materials[m])
        o = bpy.data.objects.new(name, me)
        (coll or bpy.context.scene.collection).objects.link(o)
        boxuv(o)
        for p in me.polygons: p.use_smooth = False
        return o

def boxuv(o):
    """UVs in metres, projected along each face's main axis"""
    me = o.data
    if not me.uv_layers: me.uv_layers.new(name='UV')
    uv = me.uv_layers.active.data
    for p in me.polygons:
        n = p.normal; ax = max(range(3), key=lambda i: abs(n[i]))
        for li in p.loop_indices:
            v = me.vertices[me.loops[li].vertex_index].co
            if ax == 0: uv[li].uv = (v.y * (1 if n.x > 0 else -1), v.z)
            elif ax == 1: uv[li].uv = (v.x * (-1 if n.y > 0 else 1), v.z)
            else: uv[li].uv = (v.x, v.y)

def jag(bm, verts, amt, rnd, axes=(1, 1, 1)):
    for v in verts:
        v.co.x += rnd.uniform(-amt, amt) * axes[0]; v.co.y += rnd.uniform(-amt, amt) * axes[1]; v.co.z += rnd.uniform(-amt, amt) * axes[2]

def drop_unused():
    for me in bpy.data.meshes:
        if me.users == 0: bpy.data.meshes.remove(me)

def shatter(src, n, seed, cap='debris', name=None):
    """split a mesh object into n convex-ish chunks with random planes; the cut faces get the cap material.
    Returns the chunk objects, each with its origin at its own centre. The source stays."""
    rnd = random.Random(seed)
    pieces = [src.data.copy()]
    while len(pieces) < n:
        pieces.sort(key=lambda me: -dims(me)); me = pieces.pop(0)
        c = sum((v.co for v in me.vertices), Vector()) / max(1, len(me.vertices))
        c += Vector((rnd.uniform(-.2, .2), rnd.uniform(-.2, .2), rnd.uniform(-.2, .2))) * dims(me)
        d = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-1, 1))).normalized()
        # split along the longest side most of the time, so tall pieces break across
        ext = [max(v.co[i] for v in me.vertices) - min(v.co[i] for v in me.vertices) for i in range(3)]
        big = max(range(3), key=lambda i: ext[i]); d[big] += 1.6 * (1 if rnd.random() < .5 else -1); d.normalize()
        for keep in (0, 1):
            m2 = me.copy(); bm = bmesh.new(); bm.from_mesh(m2)
            geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
            r = bmesh.ops.bisect_plane(bm, geom=geom, plane_co=c, plane_no=d, clear_outer=keep == 0, clear_inner=keep == 1)
            edges = [e for e in r['geom_cut'] if isinstance(e, bmesh.types.BMEdge)]
            if edges:
                fr = bmesh.ops.holes_fill(bm, edges=edges, sides=0)
                for f in fr['faces']: f.material_index = M[cap]
            bm.to_mesh(m2); bm.free()
            if len(m2.vertices) > 3: pieces.append(m2)
    out = []
    for i, me in enumerate(pieces):
        o = bpy.data.objects.new(f'{name or src.name}_c{i}', me)
        bpy.context.scene.collection.objects.link(o)
        c = sum((v.co for v in me.vertices), Vector()) / len(me.vertices)
        me.transform(Matrix.Translation(-c)); o.location = c + src.location
        boxuv(o)
        out.append(o)
    return out

def dims(me):
    return max((max(v.co[i] for v in me.vertices) - min(v.co[i] for v in me.vertices)) for i in range(3)) if me.vertices else 0

def bake(o, ground=True, rays=18, dist=3.2, seed=0):
    """baked light in the vertex colours: ambient occlusion from the piece itself and the floor, times a soft sky
    term (tops bright, undersides dark). Long edges are split first so big faces get enough points to shade.
    The game draws these pieces unlit (map x vertex colour), so this is all the light they get besides neon."""
    from mathutils.bvhtree import BVHTree
    me = o.data; bm = bmesh.new(); bm.from_mesh(me)
    for _ in range(4):
        long = [e for e in bm.edges if e.calc_length() > 2.6 and any(f.calc_area() > 4.0 for f in e.link_faces)]
        if not long: break
        bmesh.ops.subdivide_edges(bm, edges=long, cuts=1, use_grid_fill=True)
    bm.to_mesh(me); bm.free(); me.update()
    bm = bmesh.new(); bm.from_mesh(me); bm.transform(o.matrix_world); tree = BVHTree.FromBMesh(bm); bm.free()
    rnd = random.Random(seed); dirs = []
    for i in range(rays):   # a fixed set of cosine-weighted directions round +Z, turned onto each normal
        u, v = (i + 0.5) / rays, rnd.random(); r = math.sqrt(u); a = v * math.tau
        dirs.append(Vector((r * math.cos(a), r * math.sin(a), math.sqrt(max(0, 1 - u)))))
    if 'Col' in me.color_attributes: me.color_attributes.remove(me.color_attributes['Col'])
    col = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    mw = o.matrix_world; nm = mw.to_3x3().inverted().transposed()
    for v in me.vertices:
        p = mw @ v.co; n = (nm @ v.normal).normalized()
        q = n.to_track_quat('Z', 'Y')
        occ = 0
        for d0 in dirs:
            d = q @ d0; o0 = p + n * 0.03
            hit = tree.ray_cast(o0, d, dist)
            if hit[0] is not None: occ += 1 - hit[3] / dist
            elif ground and d.z < -1e-3 and o0.z > -0.05:
                t = max(0.0, -o0.z / d.z)
                if t < dist: occ += 1 - t / dist
        ao = max(0.0, 1 - occ / rays)
        sky = 0.5 + 0.5 * n.z
        val = (ao ** 1.3) * (0.42 + 0.58 * sky)
        col.data[v.index].color = (val, val, val, 1)
    me.color_attributes.active_color = col

RAW = '/tmp/wb-raw'
GLTFPACK = os.environ.get('GLTFPACK', '/home/claude/wbtools/bin/gltfpack')
def export(path, objs):
    """writes the raw GLB to /tmp/wb-raw, then packs it with gltfpack (meshopt, names and materials kept) into assets/wb"""
    os.makedirs(RAW, exist_ok=True); final = path; path = os.path.join(RAW, os.path.basename(path))
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, use_selection=True, export_format='GLB', export_yup=True, export_apply=False,
                              export_materials='EXPORT', export_image_format='NONE', export_normals=True, export_texcoords=True,
                              export_tangents=False, export_extras=False, export_vertex_color='ACTIVE', export_animations=False, export_skins=False, export_morph=False)
    import subprocess
    subprocess.run([GLTFPACK, '-i', path, '-o', final, '-cc', '-vtf', '-kv', '-kn', '-km'], check=True, capture_output=True)
    print('wrote', final, os.path.getsize(path), '->', os.path.getsize(final))

# ====================================================================================================
#  pieces
# ====================================================================================================
def rack(name='rack', seed=1):
    """a server rack, 2.4 wide, 4.4 tall, 1.8 deep: perforated door between two light strips, a row of drive
    bays with status lights, side panels with grooves, a plinth, and a cable bundle over the top"""
    rnd = random.Random(seed); b = Build()
    W, H, D = 2.4, 4.4, 1.8
    b.box((W, 0.22, D + 0.08), (0, 0.11, 0), 'steel', 0.03)                       # plinth
    b.box((W, H - 0.3, D), (0, 0.22 + (H - 0.3) / 2, 0), 'metal', 0.06, seg=2)    # body
    b.box((W + 0.06, 0.12, D + 0.06), (0, H - 0.02, 0), 'steel', 0.03)           # top rail
    fz = D / 2
    b.box((W - 0.5, H - 1.3, 0.06), (0, 0.4 + (H - 1.3) / 2 + 0.25, fz + 0.02), 'grate', 0.02)   # perforated door
    for sx in (-1, 1):
        b.box((0.07, H - 0.9, 0.05), (sx * (W / 2 - 0.13), 0.35 + (H - 0.9) / 2, fz + 0.03), 'glow_a')   # light strips
        b.box((0.06, H - 0.4, D - 0.3), (sx * (W / 2 + 0.01), H / 2 + 0.05, 0), 'steel', 0.01)            # side panels
        for k in range(4):
            b.box((0.03, H - 0.8, 0.05), (sx * (W / 2 + 0.045), H / 2 + 0.05, -D / 2 + 0.35 + k * 0.38), 'cable')   # grooves
    # drive bays low on the door, status lights
    for row in range(3):
        y = 0.45 + row * 0.22
        b.box((W - 0.55, 0.16, 0.05), (0, y, fz + 0.05), 'steel', 0.01)
        for k in range(6):
            if rnd.random() < 0.75: b.box((0.06, 0.04, 0.03), (-0.75 + k * 0.3, y, fz + 0.09), rnd.choice(['glow_w', 'glow_b', 'glow_a']))
    b.box((0.08, 0.5, 0.08), (W / 2 - 0.35, 2.6, fz + 0.1), 'steel', 0.02)       # handle
    # the back: a vented door with two fan housings, a power strip lit down one side, cables out the bottom
    bz = -D / 2
    b.box((W - 0.5, H - 1.0, 0.06), (0, 0.4 + (H - 1.0) / 2, bz - 0.02), 'grate', 0.02)
    for y in (1.4, 2.9):
        b.cyl(0.42, 0.12, (0, y, bz - 0.08), 'steel', rot=(math.pi / 2, 0, 0), n=16); b.cyl(0.34, 0.05, (0, y, bz - 0.15), 'void', rot=(math.pi / 2, 0, 0), n=16)
    b.box((0.18, H - 1.2, 0.08), (-W / 2 + 0.3, H / 2, bz - 0.05), 'steel'); b.box((0.05, H - 1.4, 0.03), (-W / 2 + 0.3, H / 2, bz - 0.1), 'glow_r')
    for k in range(5): b.rod((-0.8 + k * 0.4, 0.5, bz - 0.1), (-0.9 + k * 0.45, 0.06, bz - 0.7 - rnd.uniform(0, .5)), 0.06, 'cable', 5)
    # cable bundle over the top, running back
    for k in range(4):
        x = -0.6 + k * 0.4
        b.rod((x, H + 0.1, fz - 0.2), (x + rnd.uniform(-.1, .1), H + 0.25, 0), 0.07, 'cable')
        b.rod((x + rnd.uniform(-.1, .1), H + 0.25, 0), (x * 0.6, H + 0.2, -D / 2 - 0.2), 0.07, 'cable')
    b.box((W * 0.9, 0.08, 0.5), (0, H + 0.05, -D / 2 + 0.1), 'grate', 0.01)     # cable tray stub
    return b.obj(name)

def rackwall(name='rackwall', seed=16, cols=6, rows=3):
    """a far wall of racks, 6 wide and 3 high on a steel frame, with a catwalk at each level: the hall's
    rows seen past the fight, in about a third of the triangles of 18 racks"""
    rnd = random.Random(seed); b = Build(); W, H, D = 2.45, 4.4, 1.8
    TW = cols * W
    for r in range(rows):
        y0 = r * (H + 0.35)
        b.box((TW, H, D), (0, y0 + H / 2, 0), 'metal', 0.03)
        for c in range(cols):
            x = -TW / 2 + W / 2 + c * W
            b.box((W - 0.5, H - 1.0, 0.05), (x, y0 + H / 2 + 0.2, D / 2 + 0.02), 'grate')
            col = rnd.choice(['glow_a', 'glow_a', 'glow_b', 'glow_w'])
            for sx in (-1, 1): b.box((0.06, H - 0.9, 0.04), (x + sx * (W / 2 - 0.12), y0 + H / 2 + 0.1, D / 2 + 0.03), col)
            for k in range(rnd.randint(2, 5)): b.box((0.07, 0.04, 0.03), (x - 0.7 + rnd.random() * 1.4, y0 + 0.45 + rnd.random() * 0.4, D / 2 + 0.05), rnd.choice(['glow_w', 'glow_b']))
        b.box((TW + 0.2, 0.3, 0.25), (0, y0 + H + 0.17, D / 2 + 0.1), 'steel')
        if r: b.box((TW, 0.08, 1.4), (0, y0 - 0.05, D / 2 + 0.75), 'grate'); b.box((TW, 0.06, 0.06), (0, y0 + 1.1, D / 2 + 1.4), 'steel')
    for sx in (-1, 1): b.box((0.3, rows * (H + 0.35) + 1, 0.3), (sx * TW / 2, rows * (H + 0.35) / 2, D / 2 + 0.2), 'steel')
    b.box((TW, 0.5, 2.2), (0, rows * (H + 0.35) + 0.3, 0), 'grate')         # cable tray on top
    for k in range(5): b.rod((-TW / 2 + 1 + k * 3, rows * (H + 0.35) + 0.6, 0), (-TW / 2 + 1.5 + k * 3, rows * (H + 0.35) + 6, -0.5), 0.12, 'cable', 5)
    return b.obj(name)

def pillar(name='pillar', H=34.0, seed=2):
    """a square concrete column with steel corner guards, glowing bands and a conduit up one side"""
    rnd = random.Random(seed); b = Build(); W = 3.2
    b.box((W + 0.5, 0.5, W + 0.5), (0, 0.25, 0), 'conc', 0.08)                  # footing
    b.box((W, H, W), (0, H / 2, 0), 'conc', 0.06)
    b.box((W + 0.3, 1.2, W + 0.3), (0, H - 0.6, 0), 'conc', 0.05)               # capital
    for sx in (-1, 1):
        for sz in (-1, 1):
            b.box((0.5, 3.2, 0.08), (sx * (W / 2 - 0.2), 2.0, sz * (W / 2 + 0.03)), 'plate', 0.01)
            b.box((0.08, 3.2, 0.5), (sx * (W / 2 + 0.03), 2.0, sz * (W / 2 - 0.2)), 'plate', 0.01)
    for y, mat in ((3.9, 'glow_a'), (12.5, 'glow_b'), (H - 2.0, 'glow_a')):
        b.box((W + 0.12, 0.14, W + 0.12), (0, y, 0), mat)
        b.box((W + 0.18, 0.08, W + 0.18), (0, y + 0.2, 0), 'steel')
    b.cyl(0.18, H - 4, (W / 2 + 0.25, H / 2 + 1.5, 0.7), 'steel', n=8)        # conduit
    for y in range(4, int(H) - 2, 4): b.box((0.2, 0.2, 0.5), (W / 2 + 0.12, y, 0.7), 'steel', 0.02)
    b.box((1.0, 0.7, 0.05), (0, 5.4, W / 2 + 0.03), 'glow_r')                   # hazard sign
    return b.obj(name)

def column_broken(name='column', seed=3, H=7.0):
    """a half-broken column for cover: jagged top, rebar sticking out, a cracked steel guard"""
    rnd = random.Random(seed); b = Build(); W = 2.8
    b.box((W + 0.5, 0.4, W + 0.5), (0, 0.2, 0), 'conc', 0.06)
    bm = b.bm
    old = set(bm.faces)
    r = bmesh.ops.create_grid(bm, x_segments=5, y_segments=5, size=W / 2)
    bm.faces.ensure_lookup_table()
    top = [f for f in bm.faces if f not in old]
    # extrude the grid down into a column so the top is a jagged grid
    for v in r['verts']: v.co = Vector((v.co.x, H + rnd.uniform(-1.1, 0.9) * (1 - 0.0), v.co.y))
    ext = bmesh.ops.extrude_face_region(bm, geom=top)
    for v in [e for e in ext['geom'] if isinstance(e, bmesh.types.BMVert)]: v.co.y = 0.35
    for f in bm.faces:
        if f not in old:
            f.material_index = M['conc']
    for f in top: f.material_index = M['debris']
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    # chipped corners near the top
    for k in range(6):
        b.box((rnd.uniform(.5, 1), rnd.uniform(.4, .9), rnd.uniform(.5, 1)), (rnd.choice([-1, 1]) * rnd.uniform(.6, 1.3), H + rnd.uniform(-1.6, -.4), rnd.choice([-1, 1]) * rnd.uniform(.6, 1.3)), 'debris', 0.05, rot=(rnd.uniform(-.5, .5), rnd.uniform(0, 3), rnd.uniform(-.5, .5)))
    for k in range(7):   # rebar
        x, z = rnd.uniform(-1, 1), rnd.uniform(-1, 1)
        top_y = H + rnd.uniform(0.2, 1.8)
        b.rod((x, H - 1.2, z), (x + rnd.uniform(-.5, .5), top_y, z + rnd.uniform(-.5, .5)), 0.045, 'steel', 5)
    for sx in (-1, 1):
        b.box((0.5, 2.6, 0.08), (sx * (W / 2 - 0.2), 1.7, W / 2 + 0.03), 'plate', 0.01, rot=(0, 0, sx * 0.04))
    b.box((W + 0.1, 0.14, W + 0.1), (0, 3.2, 0), 'glow_a')
    return b.obj(name)

def slab(name='slab', seed=4, S=4.4, T=0.7):
    """a torn-up floor slab: floor on top, jagged edges, rebar sticking out of two sides"""
    rnd = random.Random(seed); b = Build(); bm = b.bm
    old = set(bm.faces)
    r = bmesh.ops.create_grid(bm, x_segments=7, y_segments=7, size=S / 2)
    for v in r['verts']: v.co = Vector((v.co.x, 0, v.co.y))
    top = [f for f in bm.faces if f not in old]
    ext = bmesh.ops.extrude_face_region(bm, geom=top)
    for v in [e for e in ext['geom'] if isinstance(e, bmesh.types.BMVert)]: v.co.y = -T
    edge_vs = [v for v in bm.verts if abs(abs(v.co.x) - S / 2) < 1e-3 or abs(abs(v.co.z) - S / 2) < 1e-3]
    for v in edge_vs:
        v.co.x += rnd.uniform(-0.35, 0.2) * (1 if v.co.x > 0 else -1); v.co.z += rnd.uniform(-0.35, 0.2) * (1 if v.co.z > 0 else -1)
        if v.co.y < -0.1: v.co.y += rnd.uniform(0, 0.25)
    for f in bm.faces:
        if f not in old: f.material_index = M['debris']
    for f in top: f.material_index = M['floor']
    for v in bm.verts: v.co.y += T / 2
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for k in range(9):
        side = rnd.choice([(1, 0), (-1, 0), (0, 1)])
        t = rnd.uniform(-1.7, 1.7)
        a = (side[0] * (S / 2 - 0.3) + (t if side[0] == 0 else 0), 0, side[1] * (S / 2 - 0.3) + (t if side[1] == 0 else 0))
        b.rod(a, (a[0] + side[0] * rnd.uniform(.5, 1.2) + rnd.uniform(-.3, .3), rnd.uniform(-.3, .4), a[2] + side[1] * rnd.uniform(.5, 1.2) + rnd.uniform(-.3, .3)), 0.04, 'steel', 5)
    b.box((S * 0.8, 0.03, 0.12), (0, T / 2 + 0.01, 0.6), 'glow_a')           # a floor light strip torn up with it
    return b.obj(name)

def crater(name='crater', seed=5, R=2.8):
    """the hole a torn slab leaves: broken lip chunks round a black pit, bent rebar"""
    rnd = random.Random(seed); b = Build()
    b.cyl(R - 0.2, 0.06, (0, -0.02, 0), 'void', n=18)
    for k in range(16):
        a = k / 16 * math.tau + rnd.uniform(-.1, .1); r = R + rnd.uniform(-.2, .4)
        b.box((rnd.uniform(.7, 1.3), rnd.uniform(.25, .55), rnd.uniform(.5, .9)), (math.cos(a) * r, rnd.uniform(0.05, 0.2), math.sin(a) * r), rnd.choice(['debris', 'floor']), 0.04,
              rot=(rnd.uniform(-.35, .35), -a, rnd.uniform(-.4, .2)))
    for k in range(8):
        a = rnd.uniform(0, math.tau); r = R - 0.3
        b.rod((math.cos(a) * r, 0.05, math.sin(a) * r), (math.cos(a) * (r - 0.8), rnd.uniform(0.3, 1.0), math.sin(a) * (r - 0.8) + rnd.uniform(-.3, .3)), 0.04, 'steel', 5)
    return b.obj(name)

def pile(name='pile', seed=6):
    """a climbable heap of broken slabs, a fallen beam and a toppled rack, flat-ish on top at about 4.6"""
    rnd = random.Random(seed); b = Build()
    b.box((7.5, 1.6, 6), (0, 0.6, 0), 'debris', 0.25, seg=2, rot=(0, 0.3, 0))
    for k in range(10):
        a = rnd.uniform(0, math.tau); r = rnd.uniform(1, 3.4)
        b.box((rnd.uniform(1.8, 3.4), rnd.uniform(.4, .7), rnd.uniform(1.6, 3)), (math.cos(a) * r, rnd.uniform(0.8, 2.6), math.sin(a) * r), rnd.choice(['debris', 'floor', 'conc']), 0.05,
              rot=(rnd.uniform(-.5, .5), rnd.uniform(0, 3), rnd.uniform(-.5, .5)))
    b.box((4.4, 0.55, 3.6), (0.3, 3.7, -0.2), 'floor', 0.05, rot=(0.12, 0.5, -0.1))     # the top slab, the perch
    b.box((3.2, 0.5, 2.6), (-0.8, 4.35, 0.3), 'conc', 0.05, rot=(-0.06, 1.1, 0.08))
    # a steel I-beam leaning on it
    for dy, w in ((0, 0.12), (0.5, 0.12)):
        b.box((0.6, w, 9), (2.6, 2.2 + dy, 0.5), 'steel', 0.01, rot=(0.5, 0.25, 0))
    b.box((0.1, 0.5, 9), (2.6, 2.45, 0.5), 'steel', 0, rot=(0.5, 0.25, 0))
    # a toppled rack on its side at the foot
    b.box((4.2, 1.6, 2.3), (-2.8, 0.9, 2.4), 'metal', 0.05, rot=(0, -0.4, 0.15))
    b.box((3.2, 0.05, 1.8), (-2.75, 1.72, 2.4), 'grate', 0, rot=(0, -0.4, 0.15))
    b.box((3.2, 0.06, 0.06), (-2.8, 1.74, 1.55), 'glow_a', 0, rot=(0, -0.4, 0.15))
    for k in range(9):
        x, z = rnd.uniform(-2.5, 2.5), rnd.uniform(-2, 2)
        b.rod((x, 2.5, z), (x + rnd.uniform(-1, 1), rnd.uniform(3.8, 5.4), z + rnd.uniform(-1, 1)), 0.045, 'steel', 5)
    return b.obj(name)

def truss(name='truss', L=24.0):
    """a ceiling truss: two chords and a zigzag web"""
    b = Build(); h = 2.2
    for y in (0, -h):
        for z in (-0.6, 0.6): b.box((L, 0.25, 0.25), (0, y, z), 'steel', 0.02)
    n = int(L / 2)
    for i in range(n):
        x0 = -L / 2 + i * L / n; x1 = x0 + L / n
        for z in (-0.6, 0.6): b.rod((x0, 0, z), (x1, -h, z) if i % 2 == 0 else (x0, -h, z), 0.08, 'steel', 6)
        for z in (-0.6, 0.6): b.rod((x1, -h, z) if i % 2 == 0 else (x0, -h, z), (x1, 0, z) if i % 2 == 0 else (x1, -h, z), 0.08, 'steel', 6)
    b.box((L * 0.6, 0.12, 0.5), (0, -h - 0.25, 0), 'glow_w')                 # a light strip under it
    b.box((L * 0.62, 0.25, 0.7), (0, -h - 0.08, 0), 'metal', 0.02)
    return b.obj(name)

def pipes(name='pipes', L=20.0, seed=7):
    """three pipes in a bundle with flanges and hangers"""
    rnd = random.Random(seed); b = Build()
    for k, (y, z, r) in enumerate(((0, 0, 0.45), (0.15, 1.15, 0.32), (-0.1, -1.0, 0.38))):
        b.cyl(r, L, (0, y, z), 'steel', rot=(0, 0, math.pi / 2), n=12)
        for x in range(-int(L / 2) + 2, int(L / 2), 4): b.cyl(r + 0.1, 0.22, (x + k * 0.6, y, z), 'steel', rot=(0, 0, math.pi / 2), n=12)
    for x in (-L / 2 + 3, 0, L / 2 - 3):
        b.box((0.15, 0.15, 3.2), (x, -0.6, 0), 'steel'); b.box((0.12, 4, 0.12), (x, 1.4, 0), 'steel')
    b.box((L * 0.8, 0.05, 0.05), (0, 0.48, 0), 'glow_b')
    return b.obj(name)

def wall(name='wall', W=12.6, H=36.0, seed=8):
    """a hall wall bay: ribbed panels, a vent block, glowing seams, cable runs"""
    rnd = random.Random(seed); b = Build()
    b.box((W, H, 0.6), (0, H / 2, 0), 'metal', 0.02)
    for sx in (-1, 1): b.box((0.9, H, 1.4), (sx * (W / 2 - 0.45), H / 2, 0.5), 'conc', 0.08)   # ribs
    for y in range(3, int(H), 6):
        b.box((W - 1.8, 0.12, 0.2), (0, y, 0.35), 'steel')
    b.box((W - 2.4, 0.1, 0.1), (0, 6.2, 0.45), 'glow_a'); b.box((W - 2.4, 0.1, 0.1), (0, 18.2, 0.45), 'glow_b')
    b.box((4.8, 3.6, 0.5), (rnd.uniform(-2, 2), rnd.choice([9.5, 15.5, 21.5]), 0.4), 'grate', 0.05)   # vent
    for k in range(3): b.cyl(0.16, H, (-W / 2 + 1.4 + k * 0.4, H / 2, 0.55), 'cable', n=6)
    b.box((2.2, 1.1, 0.12), (W / 2 - 2.2, 4.0, 0.36), 'glow_w')               # a lit sign
    return b.obj(name)

def lamp(name='lamp'):
    """a hanging light panel on two rods"""
    b = Build()
    b.box((6.5, 0.35, 1.3), (0, 0, 0), 'metal', 0.04)
    b.box((6.1, 0.06, 0.9), (0, -0.19, 0), 'glow_w')
    for sx in (-1, 1): b.rod((sx * 2.6, 0.2, 0), (sx * 2.6, 6, 0), 0.04, 'steel', 5)
    return b.obj(name)

# ---------- the vaults ----------
def tank(name='tank', seed=9):
    """a cooling tank: ribbed cylinder, a ladder, valves and a glowing level gauge"""
    rnd = random.Random(seed); b = Build(); R, H = 4.2, 15
    b.cyl(R, H, (0, H / 2, 0), 'metal', n=24)
    b.cyl(R * 0.75, 1.4, (0, H + 0.7, 0), 'steel', n=20, r2=R * 0.3)
    for y in range(2, H, 3): b.cyl(R + 0.08, 0.25, (0, y, 0), 'steel', n=24)
    for y in (0.4,): b.cyl(R + 0.4, 0.8, (0, y, 0), 'conc', n=24)
    for y in range(1, H, 1): b.box((0.9, 0.06, 0.06), (0, y, R + 0.45), 'steel')
    for sx in (-1, 1): b.box((0.07, H, 0.07), (sx * 0.45, H / 2, R + 0.45), 'steel')
    b.box((0.35, H * 0.6, 0.12), (R * 0.7, H * 0.45, R * 0.72), 'glow_b', rot=(0, math.pi / 4, 0))
    for k in range(3):
        y = rnd.uniform(2, 10); a = rnd.uniform(-2.5, -0.6)
        b.cyl(0.4, 5, (math.cos(a) * (R + 2.2), y, math.sin(a) * (R + 2.2)), 'steel', rot=(0, -a, math.pi / 2), n=10)
    return b.obj(name)

def stack(name='stack', seed=10):
    """a broken server stack: two racks on a frame, leaning, the top torn open with cables hanging"""
    rnd = random.Random(seed); b = Build()
    for k in range(2):
        y = 0.1 + k * 4.5
        b.box((2.6, 4.3, 2), (0, y + 2.15, 0), 'metal', 0.05)
        b.box((1.9, 3.2, 0.05), (0, y + 2.4, 1.02), 'grate')
        for sx in (-1, 1): b.box((0.07, 3.6, 0.05), (sx * 1.1, y + 2.2, 1.03), 'glow_r' if k else 'glow_a')
    for sx in (-1, 1):
        for sz in (-1, 1): b.box((0.18, 9.4, 0.18), (sx * 1.4, 4.7, sz * 1.1), 'steel')
    for k in range(6):
        x = rnd.uniform(-1, 1)
        b.rod((x, 9.0, rnd.uniform(-.6, .6)), (x + rnd.uniform(-1, 1), rnd.uniform(5, 7.5), rnd.uniform(1, 2)), 0.06, 'cable', 5)
    for k in range(5):
        b.box((rnd.uniform(.4, 1), rnd.uniform(.3, .6), rnd.uniform(.4, 1)), (rnd.uniform(-1, 1), 9 + rnd.uniform(0, .5), rnd.uniform(-.8, .8)), 'metal', 0.03, rot=(rnd.uniform(0, 1), rnd.uniform(0, 3), rnd.uniform(0, 1)))
    o = b.obj(name)
    return o

def vault_wall(name='vwall', W=14.0, H=30.0, seed=11):
    """the undercity's wall: a rough rock face behind concrete buttresses, a drain mouth and pipes"""
    rnd = random.Random(seed); b = Build(); bm = b.bm
    old = set(bm.faces)
    r = bmesh.ops.create_grid(bm, x_segments=9, y_segments=14, size=1)
    for v in r['verts']: v.co = Vector((v.co.x * W / 2, (v.co.y + 1) * H / 2, rnd.uniform(-0.9, 0.5)))
    for f in bm.faces:
        if f not in old: f.material_index = M['rock']
    for sx in (-1, 1):
        b.box((1.8, H, 2.6), (sx * (W / 2 - 0.9), H / 2, 1.0), 'conc', 0.1)
        b.box((2.6, 2.0, 3.4), (sx * (W / 2 - 0.9), 1.0, 1.2), 'conc', 0.1)
        b.box((1.9, 0.14, 0.1), (sx * (W / 2 - 0.9), 9.0, 2.33), 'glow_a')
    b.box((W - 3.6, 1.6, 1.2), (0, H - 0.8, 0.8), 'conc', 0.08)                 # lintel
    b.box((4.2, 3.0, 1.4), (rnd.uniform(-2, 2), 2.2, 0.6), 'void')             # drain mouth
    b.box((4.6, 0.4, 1.5), (0, 3.9, 0.7), 'conc', 0.05)
    for k in range(2): b.cyl(0.45, W - 3.6, (0, 13 + k * 1.2, 1.2), 'steel', rot=(0, 0, math.pi / 2), n=10)
    return b.obj(name)

def catwalk(name='catwalk', L=18.0):
    """a grated walkway on hangers with a rail"""
    b = Build()
    b.box((L, 0.12, 2.2), (0, 0, 0), 'grate'); b.box((L, 0.25, 0.12), (0, 0, 1.1), 'steel'); b.box((L, 0.25, 0.12), (0, 0, -1.1), 'steel')
    for x in range(-int(L / 2), int(L / 2) + 1, 3):
        for z in (-1.1, 1.1): b.box((0.08, 1.2, 0.08), (x, 0.6, z), 'steel')
        b.rod((x, 0, 0), (x, 8, 0), 0.04, 'steel', 5)
    for z in (-1.1, 1.1): b.box((L, 0.08, 0.08), (0, 1.2, z), 'steel')
    b.box((L, 0.05, 0.05), (0, -0.08, 1.12), 'glow_b')
    return b.obj(name)

# ---------- the roof ----------
def deck(name='deck', R=40.0, seed=12, hole=(0, -16, 9)):
    """the broken roof: an uneven island of slab, a jagged edge with rebar, a hole where the fight came up"""
    rnd = random.Random(seed); b = Build(); bm = b.bm
    N = 72; T = 1.4
    old = set(bm.faces)
    rad = [R * (0.86 + 0.14 * math.sin(i * 0.37 + 1) * math.cos(i * 0.21)) + rnd.uniform(-2.2, 1.2) for i in range(N)]
    outer = [bm.verts.new((math.cos(i / N * math.tau) * rad[i], 0, math.sin(i / N * math.tau) * rad[i])) for i in range(N)]
    hx, hz, hr = hole
    bm.faces.new(outer)
    top = [f for f in bm.faces if f not in old]
    # cut the hole with a boolean-free trick: triangulate then delete faces inside
    bmesh.ops.triangulate(bm, faces=top)
    # subdivide so there are verts to jitter
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=3, use_grid_fill=True)
    bm.faces.ensure_lookup_table()
    dead = [f for f in bm.faces if ((f.calc_center_median().x - hx) ** 2 + ((f.calc_center_median().z - hz) / 0.8) ** 2) < hr ** 2]
    bmesh.ops.delete(bm, geom=dead, context='FACES')
    top = list(bm.faces)
    for f in top: f.material_index = M['conc']
    for v in bm.verts:
        v.co.y += rnd.uniform(-0.08, 0.08)
    ext = bmesh.ops.extrude_face_region(bm, geom=top)
    for v in [e for e in ext['geom'] if isinstance(e, bmesh.types.BMVert)]: v.co.y -= T + rnd.uniform(0, 1.2)
    for f in bm.faces:
        if f not in top: f.material_index = M['debris']
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    # rebar along the edge and round the hole
    for i in range(0, N, 2):
        a = i / N * math.tau; r = rad[i] - 0.4
        b.rod((math.cos(a) * r, -0.5, math.sin(a) * r), (math.cos(a) * (r + rnd.uniform(.6, 2)), rnd.uniform(-1.4, .6), math.sin(a) * (r + rnd.uniform(.6, 2))), 0.05, 'steel', 5)
    for i in range(14):
        a = i / 14 * math.tau; r = hr
        b.rod((hx + math.cos(a) * (r + .3), -0.5, hz + math.sin(a) * (r + .3) * 0.8), (hx + math.cos(a) * (r - rnd.uniform(.6, 1.6)), rnd.uniform(-2, .3), hz + math.sin(a) * (r - rnd.uniform(.6, 1.6)) * 0.8), 0.05, 'steel', 5)
    # roof finish: steel walkway plates and glowing marker lines
    for k in range(6):
        a = k / 6 * math.tau + 0.3
        b.box((10, 0.1, 1.6), (math.cos(a) * 24, 0.06, math.sin(a) * 24), 'plate', 0.01, rot=(0, -a + math.pi / 2, 0))
    for r in (15.5,):
        for k in range(36):
            a = k / 36 * math.tau
            if rnd.random() < 0.8: b.box((1.6, 0.04, 0.16), (math.cos(a) * r, 0.05, math.sin(a) * r), 'glow_a', 0, rot=(0, -a + math.pi / 2, 0))
    return b.obj(name)

def hvac(name='hvac', seed=13):
    """a roof air handler: a box with two fan grilles, louvres and a duct"""
    rnd = random.Random(seed); b = Build()
    b.box((6, 2.8, 3.4), (0, 1.6, 0), 'metal', 0.06)
    b.box((6.2, 0.3, 3.6), (0, 0.15, 0), 'steel', 0.03)
    for x in (-1.5, 1.5):
        b.cyl(1.2, 0.3, (x, 3.05, 0), 'steel', n=18); b.cyl(1.05, 0.06, (x, 3.22, 0), 'grate', n=18)
    for y in range(6): b.box((5.4, 0.08, 0.1), (0, 0.7 + y * 0.32, 1.72), 'steel', rot=(0.5, 0, 0))
    b.box((1.6, 1.6, 4), (-2.2, 1.6, -3.6), 'steel', 0.04)
    b.box((0.3, 0.12, 0.06), (2.6, 2.5, 1.73), 'glow_r')
    return b.obj(name)

def mast(name='mast', H=28.0):
    """a lattice antenna mast with a beacon and two dishes"""
    b = Build(); w = 1.0
    for sx in (-1, 1):
        for sz in (-1, 1): b.box((0.12, H, 0.12), (sx * w / 2, H / 2, sz * w / 2), 'steel')
    for y in range(0, int(H), 2):
        b.rod((-w / 2, y, -w / 2), (w / 2, y + 2, -w / 2), 0.03, 'steel', 4); b.rod((-w / 2, y, w / 2), (w / 2, y + 2, w / 2), 0.03, 'steel', 4)
        b.rod((-w / 2, y, -w / 2), (-w / 2, y + 2, w / 2), 0.03, 'steel', 4); b.rod((w / 2, y, -w / 2), (w / 2, y + 2, w / 2), 0.03, 'steel', 4)
    b.box((0.4, 0.4, 0.4), (0, H + 0.3, 0), 'glow_r')
    for y, a in ((H * 0.6, 0.4), (H * 0.75, 2.4)):
        b.cyl(1.0, 0.3, (math.cos(a) * 1.0, y, math.sin(a) * 1.0), 'steel', rot=(math.pi / 2, -a, 0), n=14, r2=0.3)
    b.box((2.4, 0.4, 2.4), (0, 0.2, 0), 'conc', 0.05)
    return b.obj(name)

def parapet(name='parapet', L=10.0, seed=14):
    """a roof edge wall, cracked, with a cap"""
    rnd = random.Random(seed); b = Build()
    b.box((L, 1.3, 0.6), (0, 0.65, 0), 'conc', 0.05)
    b.box((L + 0.2, 0.18, 0.8), (0, 1.35, 0), 'steel', 0.02)
    b.box((L * 0.9, 0.06, 0.06), (0, 1.1, 0.32), 'glow_b')
    return b.obj(name)

def shaft(name='shaft', R=9.0, H=26.0, seed=15):
    """the vault's broken ceiling: a ragged ring of slab round the hole the boss smashed, lit from above"""
    rnd = random.Random(seed); b = Build()
    for k in range(22):
        a = k / 22 * math.tau; r = R + rnd.uniform(-1, 1.5)
        b.box((rnd.uniform(3, 5), rnd.uniform(1.0, 1.8), rnd.uniform(2.5, 4)), (math.cos(a) * r, H + rnd.uniform(-0.6, 0.6), math.sin(a) * r), rnd.choice(['debris', 'conc']), 0.08,
              rot=(rnd.uniform(-.4, .4), -a, rnd.uniform(-.5, .5)))
    for k in range(16):
        a = rnd.uniform(0, math.tau)
        b.rod((math.cos(a) * R, H, math.sin(a) * R), (math.cos(a) * (R - rnd.uniform(1, 2.5)), H - rnd.uniform(.5, 2.5), math.sin(a) * (R - rnd.uniform(1, 2.5))), 0.06, 'steel', 5)
    for k in range(6):
        a = rnd.uniform(0, math.tau); r = R - 1
        b.rod((math.cos(a) * r, H, math.sin(a) * r), (math.cos(a) * r + rnd.uniform(-1, 1), H - rnd.uniform(4, 9), math.sin(a) * r + rnd.uniform(-1, 1)), 0.08, 'cable', 5)
    return b.obj(name)

def coverrack(name='coverrack', seed=31):
    """cover in the hall: a short row of three racks, doors and light strips on both faces, a cable tray on
    top and a lit kick plate, so it reads as server racks from either side"""
    rnd = random.Random(seed); b = Build(); W, H, D, N = 2.45, 4.6, 1.9, 3
    L = W * N
    b.box((L + 0.3, 0.3, D + 0.3), (0, 0.15, 0), 'steel', 0.04)
    b.box((L, H - 0.3, D), (0, 0.3 + (H - 0.3) / 2, 0), 'metal', 0.05, seg=2)
    b.box((L + 0.1, 0.16, D + 0.1), (0, H + 0.02, 0), 'steel', 0.03)
    for side in (1, -1):
        fz = side * (D / 2 + 0.02)
        for c in range(N):
            x = -L / 2 + W / 2 + c * W
            b.box((W - 0.45, H - 1.25, 0.06), (x, 0.55 + (H - 1.25) / 2 + 0.2, fz), 'grate', 0.02)
            for sx in (-1, 1): b.box((0.07, H - 0.9, 0.05), (x + sx * (W / 2 - 0.12), 0.35 + (H - 0.9) / 2 + 0.1, fz + side * 0.02), 'glow_a')
            for k in range(5): b.box((0.07, 0.05, 0.03), (x - 0.6 + k * 0.3, 0.55, fz + side * 0.04), rnd.choice(['glow_w', 'glow_b']))
            b.box((0.08, 0.55, 0.08), (x + W / 2 - 0.35, 2.7, fz + side * 0.06), 'steel', 0.02)
        b.box((L, 0.1, 0.05), (0, 0.32, fz + side * 0.17), 'glow_b')     # lit kick plate
    for sx in (-1, 1):
        b.box((0.12, H, D + 0.12), (sx * (L / 2 + 0.04), H / 2 + 0.15, 0), 'steel', 0.02)
        b.box((0.05, H - 0.6, 0.12), (sx * (L / 2 + 0.11), H / 2 + 0.1, 0), 'glow_r')
    b.box((L * 0.95, 0.12, 1.0), (0, H + 0.45, 0), 'grate', 0.01)
    for k in range(6): b.rod((-L / 2 + 0.8 + k * 1.2, H + 0.1, -0.3), (-L / 2 + 0.9 + k * 1.2, H + 0.55, 0.3), 0.08, 'cable', 5)
    return b.obj(name)

def coverpillar(name='coverpillar', seed=32, H=8.5, W=3.4):
    """cover in the vaults and on the roof: a heavy square pillar snapped off at the top, steel bands and two
    neon rings, rebar out of the break"""
    rnd = random.Random(seed); b = Build(); bm = b.bm
    b.box((W + 0.8, 0.5, W + 0.8), (0, 0.25, 0), 'conc', 0.1)
    old = set(bm.faces)
    r = bmesh.ops.create_grid(bm, x_segments=4, y_segments=4, size=W / 2)
    top = [f for f in bm.faces if f not in old]
    for v in r['verts']:
        e = max(abs(v.co.x), abs(v.co.y)) / (W / 2)
        v.co = Vector((v.co.x, H + rnd.uniform(-0.6, 0.6) - 0.9 * e * rnd.random(), v.co.y))
    ext = bmesh.ops.extrude_face_region(bm, geom=top)
    for v in [e for e in ext['geom'] if isinstance(e, bmesh.types.BMVert)]: v.co.y = 0.5
    for f in bm.faces:
        if f not in old: f.material_index = M['conc']
    for f in top: f.material_index = M['debris']
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for y, mat in ((1.2, 'steel'), (5.6, 'steel')):
        b.box((W + 0.16, 0.5, W + 0.16), (0, y, 0), mat, 0.03)
    for y in (2.4, 6.4):
        b.box((W + 0.1, 0.16, W + 0.1), (0, y, 0), 'glow_a')
    for sz in (-1, 1): b.box((1.1, 0.8, 0.06), (0, 3.6, sz * (W / 2 + 0.03)), 'glow_r')
    for k in range(6):
        x, z = rnd.uniform(-1.2, 1.2), rnd.uniform(-1.2, 1.2)
        b.rod((x, H - 1.5, z), (x + rnd.uniform(-.4, .4), H + rnd.uniform(0.6, 1.6), z + rnd.uniform(-.4, .4)), 0.05, 'steel', 5)
    return b.obj(name)

def ruin(name='ruin', seed=33):
    """the climb: a fallen floor slab leaning on a broken pillar stump, a flat landing on top at 4.8 m with a lit
    rim, a toppled rack row at its foot. Few, big, clean pieces"""
    rnd = random.Random(seed); b = Build()
    b.box((3.0, 4.4, 3.0), (1.6, 2.2, -0.6), 'conc', 0.08)                        # the stump
    b.box((3.2, 0.3, 3.2), (1.6, 3.0, -0.6), 'steel', 0.02); b.box((3.12, 0.12, 3.12), (1.6, 3.5, -0.6), 'glow_a')
    b.box((5.0, 0.7, 4.6), (1.4, 4.75, -0.4), 'floor', 0.06)                     # the landing
    for sz in (-1, 1): b.box((4.8, 0.08, 0.1), (1.4, 5.12, -0.4 + sz * 2.25), 'glow_a')
    for sx in (-1, 1): b.box((0.1, 0.08, 4.4), (1.4 + sx * 2.45, 5.12, -0.4), 'glow_a')
    b.box((0.5, 0.06, 0.5), (1.4, 5.13, -0.4), 'glow_w')
    b.box((8.4, 0.75, 4.4), (-2.6, 2.3, -0.3), 'floor', 0.06, rot=(0, 0, 0.55))  # the leaning slab, a ramp up
    b.box((8.2, 0.06, 0.12), (-2.6, 2.72, 1.6), 'glow_b', 0, rot=(0, 0, 0.55))
    b.box((7.4, 1.9, 2.4), (-0.6, 0.95, 3.4), 'metal', 0.05)                      # the toppled rack row
    b.box((6.8, 0.06, 1.6), (-0.6, 1.92, 3.4), 'grate')
    b.box((6.8, 0.06, 0.06), (-0.6, 1.0, 4.62), 'glow_a')
    for k in range(5):
        x = rnd.uniform(-0.2, 3)
        b.rod((x, 4.4, -2.4), (x + rnd.uniform(-.5, .5), rnd.uniform(5.4, 6.4), -2.9), 0.05, 'steel', 5)
    return b.obj(name)

# ====================================================================================================
os.makedirs(OUT, exist_ok=True)
# breakable pieces and the shared props
kit = []
r = rack(); kit += [r] + shatter(r, 5, 21, 'debris')
cr = coverrack(); kit += [cr] + shatter(cr, 6, 24, 'debris')
cp = coverpillar(); kit += [cp] + shatter(cp, 6, 25, 'debris')
s = slab(S=5.4, T=0.8); kit += [s] + shatter(s, 5, 23, 'debris')
kit += [crater(), ruin()]
for i, o in enumerate(kit): bake(o, seed=i)
export(os.path.join(OUT, 'wb-kit.glb'), kit)
# the stage dressing, placed and instanced in code
def baked(objs):
    for i, o in enumerate(objs): bake(o, seed=i)
    return objs
export(os.path.join(OUT, 'wb-hall.glb'), baked([pillar(), truss(), pipes(), wall(), lamp(), rackwall()]))
export(os.path.join(OUT, 'wb-vault.glb'), baked([tank(), stack(), vault_wall(), catwalk(), shaft()]))
export(os.path.join(OUT, 'wb-roof.glb'), baked([deck(), hvac(), mast(), parapet()]))
for o in bpy.data.objects:
    me = o.data
    print(f'{o.name:14s} tris {sum(len(p.vertices) - 2 for p in me.polygons):6d}')
