# Renders the window views of My Room in Blender (Gid, 30 Nov 2026: "the quality of the background
# designs need to be improved. They look like a different design from the room."), so the view out
# of the window is a photograph of the same night city the rooms stand in, in their dark teal light.
# Each view is two layers for the parallax in js/room/tier-view.js:
#   assets/room/views/<scene>.webp       the far layer: sky and city, opaque
#   assets/room/views/<scene>-n.webp     the near layer: the towers closest to the window, with alpha
#   assets/room/views/<scene>-s.webp     400 x 300 for the shop card (both layers together)
# Run with Blender's Python module (headless, Cycles on the CPU), one scene at a time:
#   flock /home/claude/wt/render.lock python3.11 tools/room-views-blender.py neon [samples]
#   python3 tools/room-views-blender.py neon        (fog from the mist pass, bloom, grain, and the files)
import math, os, random, sys
import numpy as np
try:
    import bpy   # the render: python3.11 (Blender's module)
except ImportError:
    bpy = None   # the post: python3 with Pillow
    from PIL import Image, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.environ.get('RV_OUT') or os.path.join(HERE, '..', 'assets', 'room', 'views')
TMP = '/tmp/room-views'
os.makedirs(TMP, exist_ok=True)
W, H = 1536, 1152
PCT = int(os.environ.get('RV_PCT', 100))
SCENE = sys.argv[1] if len(sys.argv) > 1 else 'neon'
SAMPLES = int(sys.argv[2]) if len(sys.argv) > 2 else 48
R = random.Random(30)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = SAMPLES
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 3
    sc.cycles.diffuse_bounces = 1
    sc.cycles.glossy_bounces = 1
    sc.cycles.transmission_bounces = 1
    sc.render.resolution_x, sc.render.resolution_y = W, H
    sc.render.resolution_percentage = int(os.environ.get('RV_PCT', 100))
    sc.render.threads_mode = 'FIXED'
    sc.render.threads = 2
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.look = 'AgX - Medium High Contrast'
    return sc


def node(nt, kind, loc=(0, 0), **kw):
    n = nt.nodes.new(kind)
    n.location = loc
    for k, v in kw.items():
        if k in n.inputs: n.inputs[k].default_value = v
        else: setattr(n, k, v)
    return n


def math_node(nt, op, a=None, b=None):
    n = nt.nodes.new('ShaderNodeMath'); n.operation = op
    for i, v in enumerate((a, b)):
        if v is None: continue
        if isinstance(v, (int, float)): n.inputs[i].default_value = v
        else: nt.links.new(v, n.inputs[i])
    return n.outputs[0]


EMIT = 2.6


def facade_material(name, wall, lit, cols, win=(3.2, 3.6), glass=0.3, frame=None):
    """A tower: dark cladding with a grid of windows, some lit in the colours of cols.
    wall: RGB of the cladding; lit: share of windows lit; win: window cell (m) across and up."""
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    out = node(nt, 'ShaderNodeOutputMaterial', (900, 0))
    geo = node(nt, 'ShaderNodeTexCoord', (-900, 0))
    sep = node(nt, 'ShaderNodeSeparateXYZ', (-700, 0)); nt.links.new(geo.outputs['Object'], sep.inputs[0])
    # across the face: x + y works on any face of an axis-aligned box
    u = math_node(nt, 'DIVIDE', math_node(nt, 'ADD', sep.outputs[0], sep.outputs[1]), win[0])
    v = math_node(nt, 'DIVIDE', sep.outputs[2], win[1])
    cu, cv = math_node(nt, 'FLOOR', u), math_node(nt, 'FLOOR', v)
    fu, fv = math_node(nt, 'FRACT', u), math_node(nt, 'FRACT', v)
    # the window inside its cell
    inu = math_node(nt, 'MULTIPLY', math_node(nt, 'GREATER_THAN', fu, 0.12), math_node(nt, 'LESS_THAN', fu, 0.88))
    inv = math_node(nt, 'MULTIPLY', math_node(nt, 'GREATER_THAN', fv, 0.22), math_node(nt, 'LESS_THAN', fv, 0.86))
    inside = math_node(nt, 'MULTIPLY', inu, inv)
    comb = node(nt, 'ShaderNodeCombineXYZ'); nt.links.new(cu, comb.inputs[0]); nt.links.new(cv, comb.inputs[1])
    comb.inputs[2].default_value = 1.0
    wn = node(nt, 'ShaderNodeTexWhiteNoise', noise_dimensions='3D'); nt.links.new(comb.outputs[0], wn.inputs['Vector'])
    # whole floors lit or dark together now and then, like offices
    comb2 = node(nt, 'ShaderNodeCombineXYZ'); nt.links.new(math_node(nt, 'FLOOR', math_node(nt, 'DIVIDE', cu, 6.0)), comb2.inputs[0]); nt.links.new(cv, comb2.inputs[1])
    comb2.inputs[2].default_value = 2.0
    wn2 = node(nt, 'ShaderNodeTexWhiteNoise', noise_dimensions='3D'); nt.links.new(comb2.outputs[0], wn2.inputs['Vector'])
    on = math_node(nt, 'LESS_THAN', math_node(nt, 'ADD', math_node(nt, 'MULTIPLY', wn.outputs['Value'], 0.6), math_node(nt, 'MULTIPLY', wn2.outputs['Value'], 0.4)), lit)
    lamp = math_node(nt, 'MULTIPLY', inside, on)
    # colour of a lit window from a ramp of the given colours, picked by the cell's noise
    ramp = node(nt, 'ShaderNodeValToRGB'); ramp.color_ramp.interpolation = 'CONSTANT'
    els = ramp.color_ramp.elements
    for i, (c, at) in enumerate(cols):
        e = els[i] if i < len(els) else els.new(at)
        e.position = at; e.color = (*c, 1)
    pick = node(nt, 'ShaderNodeTexWhiteNoise', noise_dimensions='4D'); nt.links.new(comb.outputs[0], pick.inputs['Vector']); pick.inputs['W'].default_value = 3.0
    nt.links.new(math_node(nt, 'FRACT', math_node(nt, 'MULTIPLY', pick.outputs['Value'], 7.31)), ramp.inputs['Fac'])
    # brightness varies window to window (blinds, lamps)
    bright = math_node(nt, 'ADD', 0.35, math_node(nt, 'MULTIPLY', math_node(nt, 'FRACT', math_node(nt, 'MULTIPLY', wn.outputs['Value'], 13.7)), 1.0))
    strength = math_node(nt, 'MULTIPLY', lamp, math_node(nt, 'MULTIPLY', bright, EMIT))
    bsdf = node(nt, 'ShaderNodeBsdfPrincipled', (500, 0))
    if frame:
        # the frame between the windows catches the city's light; the glass is dark and shiny
        mixc = node(nt, 'ShaderNodeMix'); mixc.data_type = 'RGBA'
        nt.links.new(inside, mixc.inputs['Factor']); mixc.inputs['A'].default_value = (*frame, 1); mixc.inputs['B'].default_value = (*wall, 1)
        nt.links.new(mixc.outputs['Result'], bsdf.inputs['Base Color'])
        nt.links.new(math_node(nt, 'SUBTRACT', 0.55, math_node(nt, 'MULTIPLY', inside, 0.45)), bsdf.inputs['Roughness'])
    else:
        bsdf.inputs['Base Color'].default_value = (*wall, 1)
    if not frame: bsdf.inputs['Roughness'].default_value = 0.35
    bsdf.inputs['Metallic'].default_value = glass
    nt.links.new(ramp.outputs['Color'], bsdf.inputs['Emission Color'])
    nt.links.new(strength, bsdf.inputs['Emission Strength'])
    nt.links.new(bsdf.outputs[0], out.inputs[0])
    return m


def emit(name, col, s):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    o = node(nt, 'ShaderNodeOutputMaterial', (300, 0)); e = node(nt, 'ShaderNodeEmission')
    e.inputs['Color'].default_value = (*col, 1); e.inputs['Strength'].default_value = s
    nt.links.new(e.outputs[0], o.inputs[0]); return m


# boxes go into one mesh per collection and material (thousands of separate objects take minutes to make)
BUCKETS = {}
MARKS = []   # aviation lights and signs: where they land in the picture, for the moving layer


def box(name, x, y, w, d, h, mat, z0=0.0, coll=None):
    if mat.name == 'aviation' or (name in ('bb', 'ns') and R.random() < 0.5):
        MARKS.append((x, y, z0 + h / 2, coll.name, 'a' if mat.name == 'aviation' else 's', mat.name))
    v, f = BUCKETS.setdefault((coll.name, mat.name), ([], []))
    n = len(v)
    for k in range(8):
        v.append((x + (w / 2 if k & 1 else -w / 2), y + (d / 2 if k & 2 else -d / 2), z0 + (h if k & 4 else 0)))
    for q in ((0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)):
        f.append(tuple(n + i for i in q))


def flush():
    for (cn, mn), (v, f) in BUCKETS.items():
        me = bpy.data.meshes.new(cn + mn); me.from_pydata(v, [], f); me.update()
        me.materials.append(bpy.data.materials[mn])
        o = bpy.data.objects.new(cn + mn, me); bpy.data.collections[cn].objects.link(o)
    BUCKETS.clear()


def hexc(h):
    h = h.lstrip('#'); c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x ** 2.2 for x in c)


def collection(name):
    c = bpy.data.collections.new(name); bpy.context.scene.collection.children.link(c); return c


# ---------------------------------------------------------------- the city
TEAL, CYAN, GREEN, MAGENTA, RED, AMBER = hexc('#2fe0c0'), hexc('#3ee6ff'), hexc('#39ff88'), hexc('#ff3fb8'), hexc('#ff4d5e'), hexc('#ffb020')
WARM, COOL, WHITE = hexc('#ffc98a'), hexc('#bfe6ff'), hexc('#f2f6ff')


def tower(x, y, w, d, h, mats, coll, o, neon, red, far=True):
    """A tower in up to three steps, with what stands on its roof and, now and then, neon."""
    m = R.choice(mats)
    steps = 1 if h < 70 else R.choice([1, 2, 2, 3])
    z, cw, cd = 0.0, w, d
    for i in range(steps):
        hh = h * ([1.0], [0.72, 0.28], [0.55, 0.28, 0.17])[steps - 1][i]
        box('t', x, y, cw, cd, hh, m, z0=z, coll=coll)
        z += hh; cw *= R.uniform(0.62, 0.84); cd *= R.uniform(0.62, 0.84)
    # plant on the roof
    for _ in range(R.randint(0, 3)):
        box('r', x + R.uniform(-cw, cw) / 3, y + R.uniform(-cd, cd) / 3, R.uniform(3, 7), R.uniform(3, 7), R.uniform(2, 5), mats[0], z0=z, coll=coll)
    if h > 160 and R.random() < 0.5:
        sp = R.uniform(12, 40); box('sp', x, y, 1.2, 1.2, sp, mats[0], z0=z, coll=coll); box('av', x, y, 1.6, 1.6, 1.6, red, z0=z + sp, coll=coll)
    elif h > 120 and R.random() < 0.7:
        box('av', x - cw / 2.4, y - cd / 2.4, 1.4, 1.4, 1.4, red, z0=z, coll=coll); box('av', x + cw / 2.4, y + cd / 2.4, 1.4, 1.4, 1.4, red, z0=z, coll=coll)
    if h > 50 and R.random() < o['neon_p']:
        n, k = R.choice(neon), R.random()
        if k < 0.35:   # a crown band
            box('nb', x, y, cw + 0.5, cd + 0.5, 1.2, n, z0=z - 3, coll=coll)
        elif k < 0.7:   # a tall sign down the side facing the city
            sh = R.uniform(18, 50); box('ns', x + w / 2 + 0.4, y - d / 2 + R.uniform(2, d - 2), 0.4, R.uniform(3, 5), sh, n, z0=R.uniform(0.3, 0.7) * h, coll=coll)
        else:   # a billboard on the face toward the window
            bw = w * R.uniform(0.5, 0.85); box('bb', x + R.uniform(-1, 1) * (w - bw) / 2, y - d / 2 - 0.3, bw, 0.3, bw * R.uniform(0.35, 0.6), n, z0=R.uniform(0.4, 0.8) * h, coll=coll)
        if R.random() < 0.4:   # a lit edge up one corner
            box('ne', x - w / 2, y - d / 2, 0.5, 0.5, h * R.uniform(0.4, 0.95), R.choice(neon), z0=0, coll=coll)


def city(o):
    """o: the scene's settings. Returns (near collection, far collection)."""
    near, far = collection('near'), collection('far')
    mats = [facade_material(f'fac{i}', hexc(o['wall'][i % len(o['wall'])]), o['lit'] * (0.6 + 0.8 * R.random()), o['win_cols'], (R.choice([2.6, 3.0, 3.4]), R.choice([3.3, 3.6, 4.0]))) for i in range(8)]
    neon = [emit('n_' + k, c, o['neon_s']) for k, c in o['neons']]
    red = emit('aviation', RED, 40)
    cars = [emit('car_w', hexc('#fff1d8'), 12), emit('car_r', hexc('#ff3020'), 10)]
    # the city on a grid of blocks, built square and turned so the avenues run off at an angle;
    # taller toward a downtown cluster ahead and to the right of the window
    BX, BY = 70, 64
    for gx in range(-30, 31):
        for gy in range(-30, 50):
            cx, cy = gx * BX, gy * BY
            # in the camera's frame (the grid is turned by o['yaw'])
            a = math.radians(o['yaw']); px, py = cx * math.cos(a) - cy * math.sin(a), cx * math.sin(a) + cy * math.cos(a)
            if py < 200 or py > 3800 or abs(px) > py * 1.5 + 500: continue
            dt = math.hypot((px - o['downtown'][0]) / 700, (py - o['downtown'][1]) / 600)
            hmax = 30 + o['tall'] * math.exp(-dt * dt * 2.0) + 40 * R.random()
            # each block holds one to four buildings
            parts = R.choice([1, 2, 2, 4])
            for k in range(parts):
                if R.random() < 0.1: continue
                ox = (k % 2 - 0.5) * BX * 0.42 if parts > 1 else 0; oy = (k // 2 - 0.5) * BY * 0.42 if parts == 4 else 0
                w = (BX * 0.78 / (2 if parts > 1 else 1)) * R.uniform(0.7, 1.0); d = (BY * 0.78 / (2 if parts == 4 else 1)) * R.uniform(0.7, 1.0)
                tower(cx + ox, cy + oy, w, d, R.uniform(0.2, 1.0) ** 1.4 * hmax, mats, far, o, neon, red)
            # traffic: headlights one way, tail lights the other, along the block's two streets
            for _ in range(R.randint(1, 4)):
                t = R.uniform(-0.5, 0.5)
                box('c', cx + BX / 2 - 3.5, cy + t * BY, 1.4, 3.2, 0.8, cars[0], coll=far); box('c', cx + BX / 2 + 3.5, cy + R.uniform(-0.5, 0.5) * BY, 1.4, 3.2, 0.8, cars[1], coll=far)
                box('c', cx + t * BX, cy + BY / 2 - 3.5, 3.2, 1.4, 0.8, cars[1], coll=far); box('c', cx + R.uniform(-0.5, 0.5) * BX, cy + BY / 2 + 3.5, 3.2, 1.4, 0.8, cars[0], coll=far)
    # the ground far below: dark asphalt, the streets lit by lamps
    ground = bpy.data.materials.new('ground'); ground.use_nodes = True
    nt = ground.node_tree; nt.nodes.clear()
    out = node(nt, 'ShaderNodeOutputMaterial', (600, 0)); geo = node(nt, 'ShaderNodeTexCoord')
    sep = node(nt, 'ShaderNodeSeparateXYZ'); nt.links.new(geo.outputs['Object'], sep.inputs[0])
    def street(c, p):
        return math_node(nt, 'LESS_THAN', math_node(nt, 'ABSOLUTE', math_node(nt, 'SUBTRACT', math_node(nt, 'FRACT', math_node(nt, 'DIVIDE', math_node(nt, 'ADD', c, p / 2), p)), 0.5)), 0.08)
    st = math_node(nt, 'MAXIMUM', street(sep.outputs[0], BX), street(sep.outputs[1], BY))
    em = node(nt, 'ShaderNodeEmission'); em.inputs['Color'].default_value = (*hexc(o['street']), 1)
    vl = node(nt, 'ShaderNodeVectorMath'); vl.operation = 'LENGTH'; nt.links.new(geo.outputs['Object'], vl.inputs[0])
    fade = math_node(nt, 'SUBTRACT', 1.0, math_node(nt, 'MINIMUM', 1.0, math_node(nt, 'MAXIMUM', 0.0, math_node(nt, 'DIVIDE', math_node(nt, 'SUBTRACT', vl.outputs['Value'], 1800.0), 1800.0))))
    nt.links.new(math_node(nt, 'MULTIPLY', math_node(nt, 'MULTIPLY', st, fade), o.get('street_s', 0.7)), em.inputs['Strength'])
    df = node(nt, 'ShaderNodeBsdfPrincipled'); df.inputs['Base Color'].default_value = (0.01, 0.012, 0.014, 1); df.inputs['Roughness'].default_value = 0.15
    add = node(nt, 'ShaderNodeAddShader'); nt.links.new(em.outputs[0], add.inputs[0]); nt.links.new(df.outputs[0], add.inputs[1])
    nt.links.new(add.outputs[0], out.inputs[0])
    me = bpy.data.meshes.new('ground'); me.from_pydata([(-6000, -6000, 0), (6000, -6000, 0), (6000, 6000, 0), (-6000, 6000, 0)], [], [(0, 1, 2, 3)]); me.materials.append(ground)
    g = bpy.data.objects.new('ground', me); far.objects.link(g)
    # near towers either side of the window, close enough to read their windows
    nmats = [facade_material(f'nfac{i}', hexc(o['wall'][i]), o['lit'] * 1.2, o['win_cols'], (3.0, 3.8), 0.6, hexc(o.get('frame', '#3a4652'))) for i in range(2)]
    for i, (x, y, w, d, h) in enumerate(o['near']):
        tower(x, y, w, d, h, nmats, near, dict(o, neon_p=0.8), neon, red)
    flush()
    for c in (far,):
        for ob in c.objects: ob.rotation_euler[2] = math.radians(o['yaw'])
    return near, far


def sky(o):
    w = bpy.data.worlds.new('sky'); bpy.context.scene.world = w; w.use_nodes = True
    nt = w.node_tree; nt.nodes.clear()
    out = node(nt, 'ShaderNodeOutputWorld', (800, 0))
    tc = node(nt, 'ShaderNodeTexCoord'); sep = node(nt, 'ShaderNodeSeparateXYZ'); nt.links.new(tc.outputs['Generated'], sep.inputs[0])
    # a gradient up the sky: the city's glow low down, night above
    ramp = node(nt, 'ShaderNodeValToRGB')
    for i, (at, c) in enumerate(o['sky']):
        e = ramp.color_ramp.elements[i] if i < 2 else ramp.color_ramp.elements.new(at)
        e.position = at; e.color = (*hexc(c), 1)
    nt.links.new(sep.outputs[2], ramp.inputs['Fac'])
    # clouds: noise, brighter where the city lights them from below
    nz = node(nt, 'ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 3.2; nz.inputs['Detail'].default_value = 8; nz.inputs['Roughness'].default_value = 0.62
    mp = node(nt, 'ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1, 1, 3.2); nt.links.new(tc.outputs['Generated'], mp.inputs[0]); nt.links.new(mp.outputs[0], nz.inputs['Vector'])
    cr = node(nt, 'ShaderNodeValToRGB'); cr.color_ramp.elements[0].position = 0.42; cr.color_ramp.elements[1].position = 0.75
    nt.links.new(nz.outputs['Fac'], cr.inputs['Fac'])
    mix = node(nt, 'ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'SCREEN'
    nt.links.new(cr.outputs['Color'], mix.inputs['Factor'])
    nt.links.new(ramp.outputs['Color'], mix.inputs['A']); mix.inputs['B'].default_value = (*hexc(o['cloud']), 1)
    bg = node(nt, 'ShaderNodeBackground'); bg.inputs['Strength'].default_value = o['sky_s']
    nt.links.new(mix.outputs['Result'], bg.inputs['Color']); nt.links.new(bg.outputs[0], out.inputs[0])


def lights(o):
    for name, col, s_, rot in [('glow', o.get('glow_c', '#ff8a5c'), o.get('glow_s', 0.25), (math.radians(97), 0, math.radians(200))),
                               ('skyl', o.get('skyl_c', '#6f8cff'), o.get('skyl_s', 0.08), (math.radians(30), 0, math.radians(20))),
                               ('fill', o.get('fill_c', '#7fa6c8'), o.get('fill_s', 0.0), (math.radians(80), 0, math.radians(185)))]:
        L = bpy.data.lights.new(name, 'SUN'); L.color = hexc(col); L.energy = s_; L.angle = math.radians(20)
        ob = bpy.data.objects.new(name, L); ob.rotation_euler = rot; bpy.context.scene.collection.objects.link(ob)


def camera(o):
    cam = bpy.data.cameras.new('cam'); cam.lens = o.get('lens', 30); cam.sensor_width = 36
    cam.clip_end = 12000
    c = bpy.data.objects.new('cam', cam); bpy.context.scene.collection.objects.link(c)
    c.location = (0, 0, o['eye']); c.rotation_euler = (math.radians(90 + o.get('pitch', 2)), 0, 0)
    bpy.context.scene.camera = c
    ms = bpy.context.scene.world.mist_settings; ms.start = 60; ms.depth = o.get('mist', 2600); ms.falloff = 'QUADRATIC'


def render(path, near, far, which):
    sc = bpy.context.scene
    near.hide_render = which in ('far', 'mist')
    far.hide_render = which == 'near'
    sc.render.film_transparent = which in ('near', 'mist')
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


def load_exr(path):
    im = bpy.data.images.load(path); im.colorspace_settings.name = 'Non-Color'
    a = np.array(im.pixels[:], dtype=np.float32).reshape(im.size[1], im.size[0], 4)[::-1]
    bpy.data.images.remove(im); return a


# ---------------------------------------------------------------- after the render: fog, bloom, grain
def post(o, far_png, near_png, mist):
    f = np.asarray(Image.open(far_png).convert('RGB')).astype(np.float32) / 255
    fog = np.array(hexc(o['fog'])) ** (1 / 2.2)
    hit = (mist < 0.999)[..., None]
    m = (1 - np.exp(-np.clip(mist, 0, 1) * o['fog_k']))[..., None] * hit
    lights = np.clip(f - 0.42, 0, 1) * m * 0.9   # bright lights still show through the haze
    f = f * (1 - m) + fog * m + lights
    def bloom(a, k):
        lum = a[..., :3].mean(2, keepdims=True)
        hi = np.clip((a[..., :3] - 0.55) * 2.2, 0, 1) * (lum > 0.3)
        im = Image.fromarray((hi * 255).astype(np.uint8))
        b1 = np.asarray(im.filter(ImageFilter.GaussianBlur(W * PCT / 100 / 300))).astype(np.float32) / 255
        b2 = np.asarray(im.filter(ImageFilter.GaussianBlur(W * PCT / 100 / 90))).astype(np.float32) / 255
        return np.clip(a[..., :3] + (b1 * 0.5 + b2 * 0.6) * k, 0, 1)
    f = bloom(f, o['bloom'])
    rng = np.random.default_rng(3)
    f = np.clip(f + rng.normal(0, 0.012, f.shape[:2])[..., None], 0, 1)
    Image.fromarray((f * 255).astype(np.uint8)).save(os.path.join(TMP, f'{SCENE}-far-post.png'))
    n = np.asarray(Image.open(near_png).convert('RGBA')).astype(np.float32) / 255
    hz = o.get('near_haze', 0.22)
    n[..., :3] = n[..., :3] * (1 - hz) + fog * hz * (n[..., 3:] > 0) + np.clip(n[..., :3] - 0.42, 0, 1) * hz
    rgb = bloom(n, o['bloom'] * 0.7) * (n[..., 3:] > 0) + n[..., :3] * 0
    n = np.dstack([np.clip(rgb, 0, 1), n[..., 3]])
    Image.fromarray((n * 255).astype(np.uint8), 'RGBA').save(os.path.join(TMP, f'{SCENE}-near-post.png'))
    far_im = Image.fromarray((f * 255).astype(np.uint8))
    near_im = Image.fromarray((n * 255).astype(np.uint8), 'RGBA')
    far_im.save(os.path.join(OUT, f'{SCENE}.webp'), quality=84, method=6)
    near_im.save(os.path.join(OUT, f'{SCENE}-n.webp'), quality=86, method=6)
    both = far_im.convert('RGBA'); both.alpha_composite(near_im)
    both.convert('RGB').resize((400, 300), Image.LANCZOS).save(os.path.join(OUT, f'{SCENE}-s.webp'), quality=82, method=6)
    both.convert('RGB').save(os.path.join(TMP, f'{SCENE}-both.png'))


SCENES = {
    # the CTRL city at night in the rain: teal and magenta neon, low cloud lit from below
    'neon': dict(eye=170, pitch=2.5, lens=30, mist=3200, yaw=24, downtown=(250, 1500), tall=420,
                 wall=['#1a232b', '#1d262d', '#222a31', '#161e25'], lit=0.16,
                 win_cols=[(COOL, 0.0), (WHITE, 0.3), (WARM, 0.55), (hexc('#ffb36b'), 0.8), (CYAN, 0.93), (MAGENTA, 0.97)],
                 neons=[('teal', TEAL), ('cyan', CYAN), ('mag', MAGENTA), ('mag2', MAGENTA), ('green', GREEN)], neon_s=8, neon_p=0.3, frame='#34404c',
                 street='#ffa860', street_s=0.6,
                 near=[(-260, 330, 60, 50, 300), (215, 430, 58, 52, 340)],
                 sky=[(0.0, '#33305a'), (0.5, '#33305a'), (0.53, '#22294e'), (0.6, '#121a34'), (0.75, '#080d1b'), (1.0, '#04060b')], cloud='#2a3860', sky_s=0.85,
                 fog='#272d4e', fog_k=2.0, bloom=0.8, glow_c='#ff8a7a', glow_s=0.04, skyl_c='#5f7cff', skyl_s=0.06, fill_s=0.05),
}


def mist_pass(path, near, far, o):
    """Distance from the camera as grey (0 near, 1 at the mist depth), from an emission override:
    a few samples, no light, so it costs seconds."""
    sc = bpy.context.scene
    m = bpy.data.materials.new('mist'); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    out = node(nt, 'ShaderNodeOutputMaterial', (600, 0)); cd = node(nt, 'ShaderNodeCameraData')
    d = math_node(nt, 'DIVIDE', math_node(nt, 'SUBTRACT', cd.outputs['View Distance'], 60.0), o.get('mist', 2600))
    e = node(nt, 'ShaderNodeEmission'); nt.links.new(math_node(nt, 'MINIMUM', math_node(nt, 'MAXIMUM', d, 0.0), 1.0), e.inputs['Strength'])
    nt.links.new(e.outputs[0], out.inputs[0])
    vl = sc.view_layers[0]; vl.material_override = m
    keep = (sc.cycles.samples, sc.cycles.use_denoising, sc.view_settings.view_transform, sc.view_settings.look)
    sc.cycles.samples, sc.cycles.use_denoising = 4, False
    sc.view_settings.view_transform, sc.view_settings.look = 'Standard', 'None'
    sc.render.image_settings.color_mode = 'RGBA'; sc.render.image_settings.color_depth = '16'
    render(path, near, far, 'mist')
    vl.material_override = None
    sc.cycles.samples, sc.cycles.use_denoising, sc.view_settings.view_transform, sc.view_settings.look = keep
    sc.render.image_settings.color_depth = '8'


def main():
    o = SCENES[SCENE]
    reset(); sky(o)
    near, far = city(o)
    camera(o); lights(o)
    sc = bpy.context.scene
    sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGB'; sc.render.image_settings.color_depth = '8'
    fp = os.path.join(TMP, f'{SCENE}-far.png'); render(fp, near, far, 'far')
    sc.render.image_settings.color_mode = 'RGBA'
    np_ = os.path.join(TMP, f'{SCENE}-near.png'); render(np_, near, far, 'near')
    mist_pass(os.path.join(TMP, f'{SCENE}-mist.png'), near, far, o)
    # where the blinking lights and signs are in the picture (0 to 1 across and down), for scenes.js
    from bpy_extras.object_utils import world_to_camera_view
    from mathutils import Vector
    import json
    a = math.radians(o['yaw']); pts = []
    for x, y, z, cn, kind, mn in MARKS:
        if cn == 'far': x, y = x * math.cos(a) - y * math.sin(a), x * math.sin(a) + y * math.cos(a)
        p = world_to_camera_view(sc, sc.camera, Vector((x, y, z)))
        if 0 < p.x < 1 and 0 < p.y < 1 and p.z > 0: pts.append([round(p.x, 4), round(1 - p.y, 4), round(p.z), kind, mn])
    json.dump(pts, open(os.path.join(TMP, f'{SCENE}-marks.json'), 'w'))
    print('rendered', SCENE, len(pts), 'marks')


def main_post():
    o = SCENES[SCENE]
    a = np.asarray(Image.open(os.path.join(TMP, f'{SCENE}-mist.png')).convert('RGBA')).astype(np.float32) / 255
    # the sky (nothing hit) is as far as it gets
    mist = np.where(a[..., 3] > 0.5, np.minimum(a[..., 0], 0.998), 1.0)
    post(o, os.path.join(TMP, f'{SCENE}-far.png'), os.path.join(TMP, f'{SCENE}-near.png'), mist)
    print('done', SCENE)


if __name__ == '__main__':
    main() if bpy else main_post()
