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
            if py < o.get('city_y0', 200) or py > o.get('city_y1', 3800) or abs(px) > py * 1.5 + 500 or abs(px) < o.get('corridor', 0): continue
            dt = math.hypot((px - o['downtown'][0]) / 700, (py - o['downtown'][1]) / 600)
            hmax = 30 + o['tall'] * math.exp(-dt * dt * 2.0) + 40 * R.random()
            if o.get('low_near'): hmax *= min(1.0, 0.3 + py / o['low_near'])   # low houses close by, the city beyond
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
    if o.get('sky_map') == 'half': nt.links.new(math_node(nt, 'ADD', math_node(nt, 'MULTIPLY', sep.outputs[2], 0.5), 0.5), ramp.inputs['Fac'])
    else: nt.links.new(sep.outputs[2], ramp.inputs['Fac'])
    # clouds: noise, brighter where the city lights them from below
    nz = node(nt, 'ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 3.2; nz.inputs['Detail'].default_value = 8; nz.inputs['Roughness'].default_value = 0.62
    mp = node(nt, 'ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1, 1, 3.2); nt.links.new(tc.outputs['Generated'], mp.inputs[0]); nt.links.new(mp.outputs[0], nz.inputs['Vector'])
    cr = node(nt, 'ShaderNodeValToRGB'); cr.color_ramp.elements[0].position = o.get('cloud_lo', 0.42); cr.color_ramp.elements[1].position = o.get('cloud_hi', 0.75)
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
    if o.get('moon'):
        # moon (or sun): colour, strength, height above the horizon and bearing, in degrees
        col, s_, el, az = o['moon']
        L = bpy.data.lights.new('moon', 'SUN'); L.color = hexc(col); L.energy = s_; L.angle = math.radians(1.5)
        ob = bpy.data.objects.new('moon', L); ob.rotation_euler = (math.radians(90 - el), 0, math.radians(180 + az)); bpy.context.scene.collection.objects.link(ob)


def camera(o):
    cam = bpy.data.cameras.new('cam'); cam.lens = o.get('lens', 30); cam.sensor_width = 36
    cam.clip_end = o.get('clip', 12000); cam.clip_start = o.get('clip0', 0.5)
    c = bpy.data.objects.new('cam', cam); bpy.context.scene.collection.objects.link(c)
    c.location = (0, o.get('cam_y', 0), o['eye']); c.rotation_euler = (math.radians(90 + o.get('pitch', 2)), 0, math.radians(o.get('cam_yaw', 0)))
    bpy.context.scene.camera = c
    ms = bpy.context.scene.world.mist_settings; ms.start = 60; ms.depth = o.get('mist', 2600); ms.falloff = 'QUADRATIC'


def render(path, near, far, which):
    sc = bpy.context.scene
    near.hide_render = which in ('far', 'mist')
    far.hide_render = which == 'near'
    sc.render.film_transparent = which in ('near', 'mist')
    # light with no surface (the aurora) stays out of the distance pass, so no fog is laid over it
    for ob in bpy.data.objects:
        if ob.name.startswith('aur'): ob.hide_render = which == 'mist'
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


def load_exr(path):
    im = bpy.data.images.load(path); im.colorspace_settings.name = 'Non-Color'
    a = np.array(im.pixels[:], dtype=np.float32).reshape(im.size[1], im.size[0], 4)[::-1]
    bpy.data.images.remove(im); return a


# ---------------------------------------------------------------- after the render: fog, bloom, grain
def post(o, far_png, near_png, mist, hgt=None):
    f = np.asarray(Image.open(far_png).convert('RGB')).astype(np.float32) / 255
    fog = np.array(hexc(o['fog'])) ** (1 / 2.2)
    hit = (mist < 0.999)[..., None]
    m = (1 - np.exp(-np.clip(mist, 0, 1) * o['fog_k']))[..., None] * hit
    if o.get('hfog') and hgt is not None:
        # mist lying low in the valleys: thick below the level, thin above, more of it far off
        col, lvl, k = o['hfog']
        low = np.clip((lvl - hgt) / lvl, 0, 1) ** 1.5 * (1 - np.exp(-np.clip(mist, 0, 1) * k))
        m2 = low[..., None] * hit
        hc = np.array(hexc(col)) ** (1 / 2.2)
        f = f * (1 - m2) + hc * m2
    lights = np.clip(f - 0.42, 0, 1) * m * 0.9   # bright lights still show through the haze
    f = f * (1 - m) + fog * m + lights
    if o.get('rays'):
        # light shafts from a point (x, y as fractions of the picture), from the bright parts near it
        rx, ry, rk, rcol = o['rays']
        src = Image.fromarray((np.clip((f - 0.3) * 1.6, 0, 1) * 255).astype(np.uint8)).convert('L')
        acc = np.zeros(f.shape[:2], np.float32); im = src
        Wd, Hd = src.size
        for i in range(1, 28):
            sc_ = 1 + i * 0.035
            t = src.transform(src.size, Image.AFFINE, (1 / sc_, 0, rx * Wd * (1 - 1 / sc_), 0, 1 / sc_, ry * Hd * (1 - 1 / sc_)), Image.BILINEAR)
            acc += np.asarray(t, np.float32) / 255 * (1 - i / 28)
        acc = np.asarray(Image.fromarray((np.clip(acc / 10, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(3)), np.float32) / 255
        f = np.clip(f + acc[..., None] * rk * np.array(hexc(rcol)) ** (1 / 2.2), 0, 1)
    if o.get('glowspot'):
        # a soft glow at a point: the sun under the horizon, the moon behind cloud
        gx, gy, gr, gk, gc = o['glowspot']
        yy, xx = np.mgrid[0:f.shape[0], 0:f.shape[1]].astype(np.float32)
        d = np.hypot(xx / f.shape[1] - gx, (yy / f.shape[0] - gy) * f.shape[0] / f.shape[1])
        f = np.clip(f + (np.exp(-(d / gr) ** 2) * gk)[..., None] * np.array(hexc(gc)) ** (1 / 2.2), 0, 1)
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


# ---------------------------------------------------------------- nature: the other views
# Shared parts for the views that aren't the city: noise in numpy, meshes made fast, terrain, trees,
# water, an HDRI night sky, and the materials from the Poly Haven textures.
PH = '/home/claude/assets/polyhaven/'


def vnoise(x, y, s=0.0):
    ix, iy = np.floor(x), np.floor(y); fx, fy = x - ix, y - iy
    u, v = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
    h = lambda a, b: np.abs(np.modf(np.sin((ix + a) * 127.1 + (iy + b) * 311.7 + s * 74.7) * 43758.5453)[0])
    a, b, c, d = h(0, 0), h(1, 0), h(0, 1), h(1, 1)
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v


def fbm(x, y, s=0.0, oct=5, ridged=False):
    t, a, f, n = 0.0, 0.5, 1.0, 0.0
    for i in range(oct):
        v = vnoise(x * f, y * f, s + i * 13.1)
        if ridged: v = (1 - np.abs(v * 2 - 1)) ** 2
        t = t + a * v; n += a; a *= 0.5; f *= 2.03
    return t / n


def fast_mesh(name, V, F, mat, coll, smooth=True):
    V = np.asarray(V, np.float32); F = np.asarray(F, np.int32)
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(V)); me.vertices.foreach_set('co', V.ravel())
    k = F.shape[1]
    me.loops.add(F.size); me.loops.foreach_set('vertex_index', F.ravel())
    me.polygons.add(len(F)); me.polygons.foreach_set('loop_start', np.arange(0, F.size, k, dtype=np.int32)); me.polygons.foreach_set('loop_total', np.full(len(F), k, np.int32))
    me.update(); me.validate()
    if smooth: me.shade_smooth()
    if isinstance(mat, (list, tuple)):
        for m in mat: me.materials.append(m)
    else: me.materials.append(mat)
    ob = bpy.data.objects.new(name, me); coll.objects.link(ob)
    return ob


def terrain(name, xs, ys, hf, mat, coll):
    X, Y = np.meshgrid(xs, ys); Z = hf(X, Y)
    V = np.stack([X, Y, Z], -1).reshape(-1, 3)
    nx, ny = len(xs), len(ys); i = np.arange(nx - 1); j = np.arange(ny - 1)
    I, J = np.meshgrid(i, j); a = (J * nx + I).ravel()
    F = np.stack([a, a + 1, a + nx + 1, a + nx], -1)
    return fast_mesh(name, V, F, mat, coll), (X, Y, Z)


def spread(y0, y1, n):
    """n distances from y0 to y1, closer together near the camera"""
    return y0 * (y1 / y0) ** np.linspace(0, 1, n)


CONE = None
def conifers(name, P, H, mat, coll, seed=1, snow=False):
    """Fir trees: a trunk and four tiers of seven-sided cones, at points P (n, 3), heights H (n)."""
    rng = np.random.default_rng(seed)
    seg = 7; vs, fs = [], []
    def cone(z0, z1, r, n0):
        ang = np.arange(seg) * 2 * np.pi / seg
        ring = np.stack([np.cos(ang) * r, np.sin(ang) * r, np.full(seg, z0)], -1)
        vs.append(ring); vs.append(np.array([[0, 0, z1]]))
        for k in range(seg): fs.append([n0 + k, n0 + (k + 1) % seg, n0 + seg])
        return n0 + seg + 1
    n = 0
    n = cone(0.0, 0.35, 0.035, n)   # trunk
    for t, (z0, z1, r) in enumerate([(0.12, 0.5, 0.3), (0.32, 0.7, 0.24), (0.52, 0.88, 0.17), (0.7, 1.0, 0.1)]):
        n = cone(z0, z1, r, n)
    U = np.concatenate(vs); UF = np.array(fs)
    N = len(P); k = len(U)
    sc = H[:, None] * np.array([1, 1, 1])[None]
    rot = rng.uniform(0, 2 * np.pi, N); thin = rng.uniform(0.75, 1.15, N)
    c, s_ = np.cos(rot), np.sin(rot)
    Vx = U[None, :, 0] * thin[:, None]; Vy = U[None, :, 1] * thin[:, None]
    V = np.stack([Vx * c[:, None] - Vy * s_[:, None], Vx * s_[:, None] + Vy * c[:, None], U[None, :, 2] * np.ones((N, 1))], -1) * H[:, None, None]
    V = V + P[:, None, :]
    F = (UF[None] + (np.arange(N) * k)[:, None, None]).reshape(-1, 3)
    return fast_mesh(name, V.reshape(-1, 3), F, mat, coll, smooth=False)


def tex_node(nt, path, noncolor=False):
    t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(path, check_existing=True)
    if noncolor: t.image.colorspace_settings.name = 'Non-Color'
    return t


def pbr(name, base, scale, tint=(1, 1, 1), rough_k=1.0, normal=0.6):
    """A Poly Haven surface laid on by object coordinates, scale in metres per tile."""
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    out = node(nt, 'ShaderNodeOutputMaterial'); b = node(nt, 'ShaderNodeBsdfPrincipled')
    tc = node(nt, 'ShaderNodeTexCoord'); mp = node(nt, 'ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1 / scale,) * 3
    nt.links.new(tc.outputs['Object'], mp.inputs[0])
    d = tex_node(nt, PH + base + '_Diffuse.jpg'); r = tex_node(nt, PH + base + '_Rough.jpg', True); nm = tex_node(nt, PH + base + '_nor_gl.jpg', True)
    for t in (d, r, nm): t.projection = 'BOX'; t.projection_blend = 0.3; nt.links.new(mp.outputs[0], t.inputs[0])
    mul = node(nt, 'ShaderNodeMix'); mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'; mul.inputs['Factor'].default_value = 1.0
    nt.links.new(d.outputs['Color'], mul.inputs['A']); mul.inputs['B'].default_value = (*tint, 1)
    nt.links.new(mul.outputs['Result'], b.inputs['Base Color'])
    nt.links.new(math_node(nt, 'MULTIPLY', r.outputs['Color'], rough_k), b.inputs['Roughness'])
    nmap = node(nt, 'ShaderNodeNormalMap'); nmap.inputs['Strength'].default_value = normal; nt.links.new(nm.outputs['Color'], nmap.inputs['Color']); nt.links.new(nmap.outputs['Normal'], b.inputs['Normal'])
    nt.links.new(b.outputs[0], out.inputs[0])
    return m


def slope_mix(name, flat, steep, lo=0.6, hi=0.8):
    """flat material where the ground is level, steep where it isn't (by the normal's height)"""
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    out = node(nt, 'ShaderNodeOutputMaterial'); geo = node(nt, 'ShaderNodeNewGeometry'); sz = node(nt, 'ShaderNodeSeparateXYZ')
    nt.links.new(geo.outputs['Normal'], sz.inputs[0])
    nz = node(nt, 'ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 0.02; nz.inputs['Detail'].default_value = 6
    tc = node(nt, 'ShaderNodeTexCoord'); nt.links.new(tc.outputs['Object'], nz.inputs['Vector'])
    k = math_node(nt, 'ADD', sz.outputs[2], math_node(nt, 'MULTIPLY', math_node(nt, 'SUBTRACT', nz.outputs['Fac'], 0.5), 0.25))
    sm = node(nt, 'ShaderNodeMapRange'); sm.inputs['From Min'].default_value = lo; sm.inputs['From Max'].default_value = hi; nt.links.new(k, sm.inputs['Value'])
    mix = node(nt, 'ShaderNodeMixShader'); nt.links.new(sm.outputs['Result'], mix.inputs['Fac'])
    for i, src in ((1, steep), (2, flat)):
        g = nt.nodes.new('ShaderNodeGroup') if False else None
    # copy both node trees in as groups is heavy: build two principled set-ups inline instead
    def inline(src, slot):
        stree = src.node_tree; mapping = {}
        for n0 in stree.nodes:
            if n0.bl_idname == 'ShaderNodeOutputMaterial': continue
            n1 = nt.nodes.new(n0.bl_idname); mapping[n0.name] = n1
            for attr in ('data_type', 'blend_type', 'operation', 'projection', 'projection_blend', 'image'):
                if hasattr(n0, attr):
                    try: setattr(n1, attr, getattr(n0, attr))
                    except Exception: pass
            for i0, inp in enumerate(n0.inputs):
                if hasattr(inp, 'default_value') and i0 < len(n1.inputs):
                    try: n1.inputs[i0].default_value = inp.default_value
                    except Exception: pass
        for l in stree.links:
            if l.to_node.bl_idname == 'ShaderNodeOutputMaterial':
                nt.links.new(mapping[l.from_node.name].outputs[l.from_socket.identifier], mix.inputs[slot]); continue
            fo = [o_ for o_ in mapping[l.from_node.name].outputs if o_.identifier == l.from_socket.identifier][0]
            ti = [i_ for i_ in mapping[l.to_node.name].inputs if i_.identifier == l.to_socket.identifier][0]
            nt.links.new(fo, ti)
    inline(steep, 1); inline(flat, 2)
    nt.links.new(mix.outputs[0], out.inputs[0])
    return m


def plain(name, col, rough=0.8, emit=None, es=0.0, spec=0.3, sss=None):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    out = node(nt, 'ShaderNodeOutputMaterial'); b = node(nt, 'ShaderNodeBsdfPrincipled')
    b.inputs['Base Color'].default_value = (*hexc(col), 1); b.inputs['Roughness'].default_value = rough
    b.inputs['Specular IOR Level'].default_value = spec
    if emit: b.inputs['Emission Color'].default_value = (*hexc(emit), 1); b.inputs['Emission Strength'].default_value = es
    if sss: b.inputs['Subsurface Weight'].default_value = sss
    nt.links.new(b.outputs[0], out.inputs[0]); return m


def water(name, col='#0a1420', rough=0.03, wave=0.25, scale=0.06, stretch=6.0):
    """Dark, shiny water with small waves stretched across the view."""
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    out = node(nt, 'ShaderNodeOutputMaterial'); b = node(nt, 'ShaderNodeBsdfPrincipled')
    b.inputs['Base Color'].default_value = (*hexc(col), 1); b.inputs['Roughness'].default_value = rough; b.inputs['IOR'].default_value = 1.33
    tc = node(nt, 'ShaderNodeTexCoord'); mp = node(nt, 'ShaderNodeMapping'); mp.inputs['Scale'].default_value = (scale / stretch, scale, scale)
    nt.links.new(tc.outputs['Object'], mp.inputs[0])
    nz = node(nt, 'ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 1.0; nz.inputs['Detail'].default_value = 8; nz.inputs['Roughness'].default_value = 0.6
    nt.links.new(mp.outputs[0], nz.inputs['Vector'])
    bump = node(nt, 'ShaderNodeBump'); bump.inputs['Strength'].default_value = wave; nt.links.new(nz.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], b.inputs['Normal']); nt.links.new(b.outputs[0], out.inputs[0])
    return m


def plane(name, x0, x1, y0, y1, z, mat, coll):
    return fast_mesh(name, [(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], [(0, 1, 2, 3)], mat, coll, smooth=False)


def night_world(strength=0.5, rot=0.0, tint='#ffffff', below=None, hdr='qwantani_night_puresky_4k.hdr'):
    """The HDRI night sky (stars and the Milky Way), tinted, turned rot degrees."""
    w = bpy.data.worlds.new('sky'); bpy.context.scene.world = w; w.use_nodes = True
    nt = w.node_tree; nt.nodes.clear(); out = node(nt, 'ShaderNodeOutputWorld')
    tc = node(nt, 'ShaderNodeTexCoord'); mp = node(nt, 'ShaderNodeMapping'); mp.inputs['Rotation'].default_value = (0, 0, math.radians(rot))
    nt.links.new(tc.outputs['Generated'], mp.inputs[0])
    env = nt.nodes.new('ShaderNodeTexEnvironment'); env.image = bpy.data.images.load(PH + hdr, check_existing=True); nt.links.new(mp.outputs[0], env.inputs[0])
    mul = node(nt, 'ShaderNodeMix'); mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'; mul.inputs['Factor'].default_value = 1.0
    nt.links.new(env.outputs['Color'], mul.inputs['A']); mul.inputs['B'].default_value = (*hexc(tint), 1)
    bg = node(nt, 'ShaderNodeBackground'); bg.inputs['Strength'].default_value = strength
    nt.links.new(mul.outputs['Result'], bg.inputs['Color']); nt.links.new(bg.outputs[0], out.inputs[0])
    return w


def moon_disc(coll, az=-25, el=18, dist=9000, r=60, col='#e8eeff', s=6):
    a, e = math.radians(az), math.radians(el)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=(math.sin(a) * math.cos(e) * dist, math.cos(a) * math.cos(e) * dist, math.sin(e) * dist + 0))
    ob = bpy.context.active_object; ob.data.materials.append(emit('moonm', hexc(col), s))
    for c in ob.users_collection: c.objects.unlink(ob)
    coll.objects.link(ob)


def scatter_on(X, Y, Z, n, rng, ok):
    """n points on the terrain grid (X, Y, Z) where ok(x, y, z) holds, jittered"""
    ny, nx = X.shape
    i = rng.integers(0, ny - 1, n * 3); j = rng.integers(0, nx - 1, n * 3)
    u, v = rng.random(n * 3), rng.random(n * 3)
    x = X[i, j] + (X[i, j + 1] - X[i, j]) * u; y = Y[i, j] + (Y[i + 1, j] - Y[i, j]) * v
    z = Z[i, j] * (1 - u) * (1 - v) + Z[i, j + 1] * u * (1 - v) + Z[i + 1, j] * (1 - u) * v + Z[i + 1, j + 1] * u * v
    keep = ok(x, y, z); P = np.stack([x, y, z], -1)[keep][:n]
    return P


def conifer_mat(name, snow=False, col='#0d1a14'):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    out = node(nt, 'ShaderNodeOutputMaterial'); b = node(nt, 'ShaderNodeBsdfPrincipled'); b.inputs['Roughness'].default_value = 0.85
    if snow:
        geo = node(nt, 'ShaderNodeNewGeometry'); sz = node(nt, 'ShaderNodeSeparateXYZ'); nt.links.new(geo.outputs['Normal'], sz.inputs[0])
        nz = node(nt, 'ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 0.8; tc = node(nt, 'ShaderNodeTexCoord'); nt.links.new(tc.outputs['Object'], nz.inputs['Vector'])
        k = math_node(nt, 'ADD', sz.outputs[2], math_node(nt, 'MULTIPLY', math_node(nt, 'SUBTRACT', nz.outputs['Fac'], 0.5), 0.8))
        mr = node(nt, 'ShaderNodeMapRange'); mr.inputs['From Min'].default_value = 0.72; mr.inputs['From Max'].default_value = 0.9; nt.links.new(k, mr.inputs['Value'])
        mix = node(nt, 'ShaderNodeMix'); mix.data_type = 'RGBA'; nt.links.new(mr.outputs['Result'], mix.inputs['Factor'])
        mix.inputs['A'].default_value = (*hexc(col), 1); mix.inputs['B'].default_value = (*hexc('#dfe8f2'), 1)
        nt.links.new(mix.outputs['Result'], b.inputs['Base Color'])
    else:
        b.inputs['Base Color'].default_value = (*hexc(col), 1)
    nt.links.new(b.outputs[0], out.inputs[0]); return m


def ridge_height(X, Y, base, amp, scale, seed, ridged=True, rise=None):
    h = base + amp * fbm(X / scale, Y / scale, seed, 6, ridged)
    if rise: h = h * np.clip((Y - rise[0]) / (rise[1] - rise[0]), 0, 1) ** 0.7
    return h


# ---- the views
def build_snow(o):
    """Snowy mountains at night: a forest valley below the window, snowfields, a range under the moon."""
    near, far = collection('near'), collection('far')
    night_world(o.get('hdr_s', 0.35), o.get('hdr_rot', 40), '#9fb8ff')
    snow = pbr('snow', 'snow_02', 6, (0.82, 0.88, 1.0), 1.0, 0.8)
    rock = pbr('rock', 'dark_rock_02', 14, (0.5, 0.55, 0.62), 1.0, 0.9)
    ground = slope_mix('mount', snow, rock, 0.5, 0.72)
    tm = conifer_mat('fir', True)
    # the range: big ridged peaks 5 to 14 km off
    xs = np.linspace(-16000, 16000, 420); ys = spread(4200, 16000, 170)
    hf = lambda X, Y: ridge_height(X, Y, -80, 2900, 3600, 3, True) * np.clip((Y - 4200) / 3000, 0, 1) ** 0.6
    terrain('range', xs, ys, hf, ground, far)
    # the valley and foothills, with forest
    xs = np.linspace(-5500, 5500, 360); ys = spread(160, 4600, 240)
    vf = lambda X, Y: -60 + 380 * fbm(X / 800, Y / 800, 7, 5) ** 1.5 + 700 * np.clip((Y - 2400) / 2000, 0, 1) ** 1.5 * fbm(X / 1300, Y / 1300, 9, 5, True)
    ob, (X, Y, Z) = terrain('valley', xs, ys, vf, ground, far)
    rng = np.random.default_rng(4)
    P = scatter_on(X, Y, Z, 30000, rng, lambda x, y, z: (z < 320) & (fbm(x / 400, y / 400, 11, 3) > 0.4) & (y > 300))
    conifers('forest', P, rng.uniform(18, 32, len(P)), tm, far, 5, True)
    # near: a snowy slope with firs below and left of the window
    xs = np.linspace(-700, 700, 140); ys = np.linspace(40, 520, 120)
    nf = lambda X, Y: -60 + 150 * np.clip(1 - (X + 700) / 900, 0, 1) ** 1.6 + 30 * fbm(X / 120, Y / 120, 21, 4) - 0.12 * (Y - 40)
    ob, (X, Y, Z) = terrain('slope', xs, ys, nf, ground, near)
    P = scatter_on(X, Y, Z, 340, rng, lambda x, y, z: (x < -120) & (z > -30))
    conifers('nearfirs', P, rng.uniform(16, 30, len(P)), tm, near, 6, True)
    moon_disc(far, o['moon'][3], o['moon'][2], 15000, 110, '#f4f6ff', 9)
    return near, far


def build_forest(o):
    """Forested hills under the moon, mist lying in the valleys, a blue range far off."""
    near, far = collection('near'), collection('far')
    night_world(o.get('hdr_s', 0.3), o.get('hdr_rot', 120), '#8fb0d8')
    moss = pbr('moss', 'rock_face_03', 10, (0.3, 0.4, 0.34), 1.0, 0.7)
    rock = pbr('rock', 'dark_rock_02', 14, (0.4, 0.46, 0.52), 1.0, 0.9)
    ground = slope_mix('hill', moss, rock, 0.45, 0.65)
    tm = conifer_mat('fir', False, '#0b1a14')
    xs = np.linspace(-16000, 16000, 380); ys = spread(5000, 16000, 150)
    terrain('range', xs, ys, lambda X, Y: ridge_height(X, Y, -60, 1500, 3200, 23, True) * np.clip((Y - 5000) / 2500, 0, 1) ** 0.6, rock, far)
    xs = np.linspace(-6000, 6000, 380); ys = spread(160, 5600, 250)
    vf = lambda X, Y: -80 + 420 * fbm(X / 700, Y / 700, 27, 5) ** 1.4 + 300 * np.clip((Y - 2000) / 2500, 0, 1) * fbm(X / 1200, Y / 1200, 29, 4, True)
    ob, (X, Y, Z) = terrain('hills', xs, ys, vf, ground, far)
    rng = np.random.default_rng(8)
    P = scatter_on(X, Y, Z, 42000, rng, lambda x, y, z: (fbm(x / 300, y / 300, 31, 3) > 0.33) & (y > 250))
    conifers('forest', P, rng.uniform(18, 30, len(P)), tm, far, 10)
    xs = np.linspace(-700, 700, 140); ys = np.linspace(40, 520, 120)
    nf = lambda X, Y: -40 + 170 * np.clip(1 - (X + 700) / 1000, 0, 1) ** 1.5 + 30 * fbm(X / 120, Y / 120, 41, 4) - 0.1 * (Y - 40)
    ob, (X, Y, Z) = terrain('nearhill', xs, ys, nf, ground, near)
    P = scatter_on(X, Y, Z, 420, rng, lambda x, y, z: (x < -100))
    conifers('neartrees', P, rng.uniform(18, 32, len(P)), tm, near, 12)
    moon_disc(far, o['moon'][3], o['moon'][2], 15000, 110, '#f0f4ff', 7)
    return near, far


def build_aurora(o):
    """Northern lights over a still lake, a forest shore and snowy hills."""
    near, far = collection('near'), collection('far')
    night_world(o.get('hdr_s', 0.45), o.get('hdr_rot', 200), '#a8c0ff')
    snow = pbr('snow', 'snow_02', 6, (0.75, 0.82, 0.95), 1.0, 0.8); rock = pbr('rock', 'dark_rock_02', 14, (0.45, 0.5, 0.56), 1.0, 0.9)
    ground = slope_mix('mount', snow, rock, 0.55, 0.78)
    tm = conifer_mat('fir', True, '#0a1612')
    plane('lake', -12000, 12000, 50, 6000, 0, water('lake', '#05090e', 0.02, 0.08, 0.02, 10), far)
    xs = np.linspace(-14000, 14000, 360); ys = spread(2600, 14000, 150)
    hf = lambda X, Y: -20 + (180 + 1300 * np.clip((Y - 4500) / 6000, 0, 1)) * fbm(X / 2200, Y / 2200, 17, 6, True) * np.clip((Y - 2600) / 500, 0, 1)
    ob, (X, Y, Z) = terrain('hills', xs, ys, hf, ground, far)
    rng = np.random.default_rng(13)
    P = scatter_on(X, Y, Z, 22000, rng, lambda x, y, z: (z > 2) & (z < 260) & (y < 7000))
    conifers('shore', P, rng.uniform(14, 24, len(P)), tm, far, 14, True)
    # the aurora: ribbons of light in curtains, green low, teal and violet up top, in rays
    m = bpy.data.materials.new('aurora'); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    out = node(nt, 'ShaderNodeOutputMaterial'); uv = node(nt, 'ShaderNodeUVMap'); sep = node(nt, 'ShaderNodeSeparateXYZ'); nt.links.new(uv.outputs['UV'], sep.inputs[0])
    ramp = node(nt, 'ShaderNodeValToRGB'); els = ramp.color_ramp.elements
    els[0].position = 0.0; els[0].color = (*hexc('#39ff88'), 1); els[1].position = 0.35; els[1].color = (*hexc('#2fe0c0'), 1)
    e3 = els.new(0.75); e3.color = (*hexc('#7a5cff'), 1)
    nt.links.new(sep.outputs[1], ramp.inputs['Fac'])
    # brightness: a sharp lower edge, a long fade up, rays across
    low = math_node(nt, 'MINIMUM', math_node(nt, 'MULTIPLY', sep.outputs[1], 14.0), 1.0)
    up = math_node(nt, 'POWER', math_node(nt, 'SUBTRACT', 1.0, sep.outputs[1]), 2.2)
    rays = node(nt, 'ShaderNodeTexNoise'); rays.inputs['Scale'].default_value = 1.0; rays.inputs['Detail'].default_value = 4
    cmb = node(nt, 'ShaderNodeCombineXYZ'); nt.links.new(math_node(nt, 'MULTIPLY', sep.outputs[0], 180.0), cmb.inputs[0]); nt.links.new(math_node(nt, 'MULTIPLY', sep.outputs[1], 1.5), cmb.inputs[1])
    nt.links.new(cmb.outputs[0], rays.inputs['Vector'])
    rr = node(nt, 'ShaderNodeMapRange'); rr.inputs['From Min'].default_value = 0.35; rr.inputs['From Max'].default_value = 0.75; nt.links.new(rays.outputs['Fac'], rr.inputs['Value'])
    big = node(nt, 'ShaderNodeTexNoise'); big.inputs['Scale'].default_value = 1.0; cmb2 = node(nt, 'ShaderNodeCombineXYZ'); nt.links.new(math_node(nt, 'MULTIPLY', sep.outputs[0], 6.0), cmb2.inputs[0]); nt.links.new(cmb2.outputs[0], big.inputs['Vector'])
    bb = node(nt, 'ShaderNodeMapRange'); bb.inputs['From Min'].default_value = 0.3; bb.inputs['From Max'].default_value = 0.7; nt.links.new(big.outputs['Fac'], bb.inputs['Value'])
    st = math_node(nt, 'MULTIPLY', math_node(nt, 'MULTIPLY', math_node(nt, 'MULTIPLY', low, up), math_node(nt, 'ADD', 0.25, rr.outputs['Result'])), math_node(nt, 'MULTIPLY', bb.outputs['Result'], o.get('aurora_s', 6.0)))
    em = node(nt, 'ShaderNodeEmission'); nt.links.new(ramp.outputs['Color'], em.inputs['Color']); nt.links.new(st, em.inputs['Strength'])
    tr = node(nt, 'ShaderNodeBsdfTransparent'); add = node(nt, 'ShaderNodeAddShader'); nt.links.new(tr.outputs[0], add.inputs[0]); nt.links.new(em.outputs[0], add.inputs[1])
    nt.links.new(add.outputs[0], out.inputs[0])
    for k, (yc, amp, z0, hgt, ph) in enumerate([(9000, 2200, 2400, 3600, 0.0), (12500, 3000, 3400, 4200, 1.7), (7000, 1500, 1900, 2600, 3.1)]):
        n = 260; t = np.linspace(-1, 1, n); x = t * 16000; y = yc + amp * np.sin(t * 3.1 + ph) + 600 * np.sin(t * 9 + ph * 2)
        zb = z0 + 200 * np.sin(t * 5 + ph); H_ = hgt * (0.7 + 0.3 * np.sin(t * 4 + ph))
        V = np.concatenate([np.stack([x, y, zb], -1), np.stack([x, y + 200, zb + H_], -1)])
        F = np.array([[i, i + 1, n + i + 1, n + i] for i in range(n - 1)])
        ob = fast_mesh(f'aur{k}', V, F, m, far, smooth=True)
        uvl = ob.data.uv_layers.new(name='UVMap')
        uvs = np.zeros((len(F) * 4, 2), np.float32)
        for fi, f_ in enumerate(F):
            for c, vi in enumerate(f_):
                uvs[fi * 4 + c] = ((vi % n) / (n - 1) * (1 + k * 0.37), 0.0 if vi < n else 1.0)
        uvl.data.foreach_set('uv', uvs.ravel())
    # near: dark firs on the near shore, bottom corners
    xs = np.linspace(-400, 400, 90); ys = np.linspace(30, 200, 50)
    nf = lambda X, Y: -2 + 12 * np.clip((np.abs(X) - 120) / 200, 0, 1) - 0.05 * (Y - 30)
    ob, (X, Y, Z) = terrain('nearshore', xs, ys, nf, ground, near)
    P = scatter_on(X, Y, Z, 260, rng, lambda x, y, z: (np.abs(x) > 170))
    conifers('nearfirs', P, rng.uniform(14, 24, len(P)), tm, near, 15, True)
    return near, far


def palm(V, F, x, y, z, h, rng, lean):
    """A palm: a curved trunk of rings and a crown of drooping fronds, added to V and F."""
    n0 = len(V); seg = 6; rings = 10
    top = None
    for r in range(rings + 1):
        t = r / rings; cx = x + lean[0] * h * t * t; cy = y + lean[1] * h * t * t; cz = z + h * t; rad = 0.32 - 0.12 * t
        for k in range(seg):
            a = k / seg * 2 * np.pi; V.append((cx + np.cos(a) * rad, cy + np.sin(a) * rad, cz))
        top = (cx, cy, cz)
    for r in range(rings):
        for k in range(seg):
            a = n0 + r * seg + k; b = n0 + r * seg + (k + 1) % seg; F.append((a, b, b + seg, a + seg))
    for f in range(13):
        ang = f / 13 * 2 * np.pi + rng.uniform(0, 0.3); L = h * rng.uniform(0.32, 0.42); n1 = len(V); pts = 9
        for i in range(pts):
            t = i / (pts - 1); d = L * t; droop = -L * 0.55 * t * t + L * 0.18 * t
            w = 0.9 * np.sin(np.pi * min(1, t * 1.15)) + 0.05
            px, py, pz = top[0] + np.cos(ang) * d, top[1] + np.sin(ang) * d, top[2] + droop
            ox, oy = -np.sin(ang) * w, np.cos(ang) * w
            V.append((px - ox, py - oy, pz - 0.25 * w)); V.append((px + ox, py + oy, pz - 0.25 * w))
        for i in range(pts - 1): F.append((n1 + 2 * i, n1 + 2 * i + 1, n1 + 2 * i + 3, n1 + 2 * i + 2))


def build_sunset(o):
    """A beach at dusk: the sun just down, the sea, a curve of shore lights, palms by the window."""
    near, far = collection('near'), collection('far')
    sky(o)
    plane('sea', -20000, 20000, 40, 20000, 0, water('sea', '#0a1018', 0.06, 0.35, 0.05, 5), far)
    sand = plain('sand', '#3a3230', 0.9)
    # the shore: a beach curving off to the left, a promenade and hotels with their lights
    xs = np.linspace(-6000, 600, 300); ys = spread(60, 6000, 200)
    shore = lambda X, Y: 0.6 * Y - 0.0 + 0 * X
    def sf(X, Y):
        edge = -40 - 0.32 * Y   # the waterline, running off left
        return np.clip((edge - X) / 40, -1, 1) * 1.5 + np.where(X < edge - 120, 6 + 4 * fbm(X / 300, Y / 300, 3, 3), 0)
    ob, (X, Y, Z) = terrain('shore', xs, ys, sf, sand, far)
    rng = np.random.default_rng(21)
    lamp = emit('lamp', hexc('#ffc27a'), 30)
    for i in range(70):
        y = 90 * 1.06 ** i; x = -40 - 0.32 * y - 30
        box('l', x, y, 1.2, 1.2, 1.2, lamp, z0=6, coll=far)
    o2 = dict(o, lit=0.22, neon_p=0.08)
    mats = [facade_material(f'hot{i}', hexc('#1a2026'), 0.25, o['win_cols'], (3.0, 3.4)) for i in range(4)]
    for i in range(46):
        y = 160 * 1.075 ** i; x = -40 - 0.32 * y - 90 - rng.uniform(0, 220)
        h = rng.uniform(15, 90) * (1.3 if i % 5 == 0 else 1)
        box('h', x, y, rng.uniform(25, 50), rng.uniform(20, 40), h, mats[i % 4], z0=5, coll=far)
    flush()
    # the sun under the horizon: a disc for its reflection and glow on the water
    sun = emit('sunm', hexc('#ffb070'), 40)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=260, location=(1600, 19000, -330)); ob = bpy.context.active_object; ob.data.materials.append(sun)
    for c in ob.users_collection: c.objects.unlink(ob)
    far.objects.link(ob)
    # palms near the window, either side
    V, F = [], []
    for (x, y, h, lean) in [(-17, 36, 26, (0.14, 0.03)), (-11, 50, 21, (-0.1, 0.05)), (16, 32, 28, (-0.16, 0.02)), (26, 58, 22, (0.07, 0.02))]:
        palm(V, F, x, y, -4, h, rng, lean)
    fast_mesh('palms', V, F, plain('palm', '#05080a', 0.9), near, smooth=False)
    return near, far


def build_sakura(o):
    """A canal running away below the window, cherry trees in bloom down both banks with lanterns
    strung under them, low houses either side and the city at the far end."""
    near, far = collection('near'), collection('far')
    sky(o)
    _, cfar = city(o)
    for ob in list(cfar.objects): cfar.objects.unlink(ob); far.objects.link(ob)
    stone = pbr('stone', 'concrete_floor_damaged_01', 5, (0.5, 0.5, 0.56), 1.0, 0.6)
    plane('canal', -16, 16, 20, 3000, 0.4, water('canal', '#05090f', 0.03, 0.1, 0.08, 4), far)
    for sx in (-1, 1):
        plane('bank', sx * 16, sx * 40, 20, 3000, 3.0, stone, far)
    rng = np.random.default_rng(31)
    bark = plain('bark', '#1a1214', 0.9)
    blossom = plain('blossom', '#f6c2d6', 0.7, '#ff9ac0', 0.25, 0.3, 0.25)
    lantern = emit('lantern', hexc('#ffb36b'), 22)
    import bmesh
    ico = bpy.data.meshes.new('ico'); bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0); bm.to_mesh(ico); bm.free()
    IV = np.array([v.co[:] for v in ico.vertices]); IF = np.array([p.vertices[:] for p in ico.polygons])
    def tree(x, y, z, h, V, F, Bv, Bf, lean=0.0, spread_=1.0, fine=False):
        n0 = len(V); top = (x + lean * h * 0.3, y, z + h * 0.45)
        V.extend([(x - 0.35, y, z), (x + 0.35, y, z), (x, y + 0.35, z), top]); F.extend([(n0, n0 + 1, n0 + 3), (n0 + 1, n0 + 2, n0 + 3), (n0 + 2, n0, n0 + 3)])
        for l in range(rng.integers(4, 7)):
            a = rng.uniform(0, 2 * np.pi); L = h * rng.uniform(0.35, 0.6) * spread_
            end = (top[0] + np.cos(a) * L + lean * L * 0.6, top[1] + np.sin(a) * L * 0.7, top[2] + h * rng.uniform(0.1, 0.4))
            bw = 0.35 if fine else 0.18
            n1 = len(V); V.extend([(top[0] - bw, top[1], top[2]), (top[0] + bw, top[1], top[2]), end, (top[0], top[1], top[2] + bw)]); F.extend([(n1, n1 + 1, n1 + 2), (n1 + 1, n1 + 3, n1 + 2)])
            for c in range(rng.integers(6, 10) * (9 if fine else 2)):
                r = h * (rng.uniform(0.008, 0.016) if fine else rng.uniform(0.055, 0.1)); ctr = np.array(end) + rng.normal(0, h * (0.09 if fine else 0.12), 3) * (1, 0.8, 0.55)
                k = len(Bv); Bv.extend((IV * r * (1, 1, 0.75) + ctr).tolist()); Bf.extend((IF + k).tolist())
    TV, TF, BV, BF = [], [], [], []
    for sx in (-1, 1):
        y = 34.0
        while y < 1500:
            tree(sx * (19 + rng.uniform(0, 3)), y, 3, rng.uniform(8, 11), TV, TF, BV, BF, -sx * 0.9)
            y += rng.uniform(9, 13)
        y = 30.0
        while y < 1500:
            box('lt', sx * 17.2, y, 0.7, 0.7, 0.9, lantern, z0=5.2, coll=far); y += 6
    flush()
    fast_mesh('trunks', TV, TF, bark, far, smooth=False)
    fast_mesh('blossoms', BV, BF, blossom, far, smooth=True)
    for i in range(10):
        L = bpy.data.lights.new('pl', 'POINT'); L.color = hexc('#ffb070'); L.energy = 2500 + 600 * i; L.shadow_soft_size = 2
        ob = bpy.data.objects.new('pl', L); ob.location = ((-1) ** i * 15, 40 + i * i * 14, 7); bpy.context.scene.collection.objects.link(ob)
    # near: a cherry branch reaching in from the top left corner, round limbs that taper, twigs, and
    # small clusters of blossom along them
    def tube(pts, r0, r1, V, F, seg=7):
        pts = np.asarray(pts, float); n = len(pts)
        for i, p_ in enumerate(pts):
            d = pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)]; d /= np.linalg.norm(d) + 1e-9
            a_ = np.cross(d, (0, 0, 1)); a_ = a_ / (np.linalg.norm(a_) + 1e-9) if np.linalg.norm(a_) > 1e-6 else np.array((1.0, 0, 0)); b_ = np.cross(d, a_)
            r = r0 + (r1 - r0) * i / (n - 1)
            for k in range(seg):
                t = k / seg * 2 * np.pi; V.append(tuple(p_ + (a_ * np.cos(t) + b_ * np.sin(t)) * r))
        base = len(V) - n * seg
        for i in range(n - 1):
            for k in range(seg):
                a0 = base + i * seg + k; a1 = base + i * seg + (k + 1) % seg; F.append((a0, a1, a1 + seg, a0 + seg))
    def curve(p0, p1, bend, n=10):
        p0, p1 = np.array(p0, float), np.array(p1, float); mid = (p0 + p1) / 2 + np.array(bend, float)
        return [(1 - t) ** 2 * p0 + 2 * (1 - t) * t * mid + t * t * p1 for t in np.linspace(0, 1, n)]
    NV, NF, NB, NBF = [], [], [], []
    ez = o['eye']
    for sx, y0 in ((-1, 16), (1, 19)):
        start = (sx * 12, y0, ez + 6); end = (sx * 3.5, y0 + 3, ez + 2.2)
        main = curve(start, end, (0, 0, 1.2)); tube(main, 0.32, 0.08, NV, NF)
        for j in range(7):
            p0 = main[2 + j]; tip = p0 + np.array((rng.uniform(-2.5, 2.5), rng.uniform(-1, 1.5), rng.uniform(-2.2, 0.6)))
            tw = curve(p0, tip, (0, 0, 0.4), 6); tube(tw, 0.06, 0.015, NV, NF, 5)
            for q in tw[2:]:
                for c in range(5):
                    r = rng.uniform(0.07, 0.14); ctr = np.array(q) + rng.normal(0, 0.22, 3)
                    k = len(NB); NB.extend((IV * r + ctr).tolist()); NBF.extend((IF + k).tolist())
    fast_mesh('neartrunk', NV, NF, bark, near, smooth=True)
    fast_mesh('nearblossom', NB, NBF, blossom, near, smooth=True)
    return near, far


def build_ocean(o):
    """Under the sea: a kelp forest over rocks, light falling from the surface far above."""
    near, far = collection('near'), collection('far')
    w = bpy.data.worlds.new('sky'); bpy.context.scene.world = w; w.use_nodes = True
    nt = w.node_tree; nt.nodes.clear(); out = node(nt, 'ShaderNodeOutputWorld')
    tc = node(nt, 'ShaderNodeTexCoord'); sep = node(nt, 'ShaderNodeSeparateXYZ'); nt.links.new(tc.outputs['Generated'], sep.inputs[0])
    ramp = node(nt, 'ShaderNodeValToRGB')
    for i, (at, c) in enumerate([(0.0, '#02090d'), (0.15, '#06303a'), (0.4, '#0f5e68'), (1.0, '#5fd8e0')]):
        e = ramp.color_ramp.elements[i] if i < 2 else ramp.color_ramp.elements.new(at); e.position = at; e.color = (*hexc(c), 1)
    nt.links.new(sep.outputs[2], ramp.inputs['Fac'])
    bg = node(nt, 'ShaderNodeBackground'); bg.inputs['Strength'].default_value = o.get('sky_s', 1.0); nt.links.new(ramp.outputs['Color'], bg.inputs['Color']); nt.links.new(bg.outputs[0], out.inputs[0])
    rock = pbr('rock', 'rock_face_03', 6, (0.5, 0.62, 0.6), 1.0, 1.0)
    sand = pbr('sand', 'concrete_debris', 4, (0.3, 0.38, 0.36), 1.0, 0.7)
    xs = np.linspace(-300, 300, 260); ys = spread(14, 500, 200)
    hf = lambda X, Y: -14 + 6 * fbm(X / 25, Y / 25, 51, 5) + 18 * fbm(X / 60, Y / 60, 52, 4, True) * np.clip((np.abs(X) - 20) / 60, 0, 1)
    ob, (X, Y, Z) = terrain('seabed', xs, ys, hf, slope_mix('bed', sand, rock, 0.6, 0.85), far)
    rng = np.random.default_rng(61)
    kelp = plain('kelp', '#0c140a', 0.7, None, 0, 0.2)
    def strands(P, coll, name, hmin, hmax):
        V, F = [], []
        for (x, y, z) in P:
            h = rng.uniform(hmin, hmax); n0 = len(V); segs = 14; ph = rng.uniform(0, 6); sway = rng.uniform(0.5, 2.0)
            for i in range(segs + 1):
                t = i / segs; cx = x + np.sin(t * 3 + ph) * sway * t; cy = y + np.cos(t * 2 + ph) * sway * 0.5 * t; wdt = 0.05 + 0.1 * np.sin(np.pi * t)
                V.append((cx - wdt, cy, z + h * t)); V.append((cx + wdt, cy, z + h * t))
            for i in range(segs): F.append((n0 + 2 * i, n0 + 2 * i + 1, n0 + 2 * i + 3, n0 + 2 * i + 2))
            # leaves off the stalk
            for i in range(2, segs, 2):
                t = i / segs; cx = x + np.sin(t * 3 + ph) * sway * t; s_ = rng.choice([-1, 1]); n1 = len(V)
                V.extend([(cx, y, z + h * t), (cx + s_ * 0.9, y + 0.15, z + h * t + 0.7), (cx + s_ * 0.6, y - 0.15, z + h * t + 1.3)]); F.append((n1, n1 + 1, n1 + 2, n1 + 2))
        fast_mesh(name, V, F, kelp, coll, smooth=True)
    P = scatter_on(X, Y, Z, 3200, rng, lambda x, y, z: (fbm(x / 30, y / 30, 71, 3) > 0.45) & (y > 25))
    strands(P, far, 'kelp', 10, 30)
    # boulders: lumpy spheres in the rock texture
    import bmesh
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1.0); ico = bpy.data.meshes.new('bico'); bm.to_mesh(ico); bm.free()
    IV = np.array([v.co[:] for v in ico.vertices]); IF = np.array([p_.vertices[:] for p_ in ico.polygons])
    BV, BF = [], []
    for (x, y, z) in scatter_on(X, Y, Z, 420, rng, lambda x, y, z: (y > 16) & (y < 220)):
        r = rng.uniform(1.0, 4.5); lump = 1 + 0.35 * (fbm(IV[:, 0] * 2 + x, IV[:, 1] * 2 + y, 3, 3) - 0.5)
        k = len(BV); BV.extend((IV * lump[:, None] * r * (1.2, 1.0, 0.6) + (x, y, z)).tolist()); BF.extend((IF + k).tolist())
    fast_mesh('boulders', BV, BF, rock, far, smooth=True)
    # near kelp, up close at the sides
    P = np.array([(rng.uniform(-14, -5) if i % 2 else rng.uniform(5, 14), rng.uniform(9, 16), -12) for i in range(26)])
    strands(P, near, 'nearkelp', 16, 30)
    return near, far


def build_space(o):
    """The Earth at night from orbit: city lights, cloud, the thin glow of the air at the edge, and
    the end of a CTRL station's truss in the corner."""
    near, far = collection('near'), collection('far')
    night_world(o.get('hdr_s', 0.6), 10, '#cfd8ff')
    R = 6371.0
    # the surface: oceans dark, land with city lights along coasts and in clusters
    m = bpy.data.materials.new('earth'); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    out = node(nt, 'ShaderNodeOutputMaterial'); b = node(nt, 'ShaderNodeBsdfPrincipled')
    tc = node(nt, 'ShaderNodeTexCoord')
    land = node(nt, 'ShaderNodeTexNoise'); land.inputs['Scale'].default_value = 0.00055; land.inputs['Detail'].default_value = 12; land.inputs['Roughness'].default_value = 0.6
    nt.links.new(tc.outputs['Object'], land.inputs['Vector'])
    lm = node(nt, 'ShaderNodeMapRange'); lm.inputs['From Min'].default_value = 0.5; lm.inputs['From Max'].default_value = 0.505; nt.links.new(land.outputs['Fac'], lm.inputs['Value'])
    coast = node(nt, 'ShaderNodeMapRange'); coast.inputs['From Min'].default_value = 0.5; coast.inputs['From Max'].default_value = 0.506; nt.links.new(land.outputs['Fac'], coast.inputs['Value'])
    cst = math_node(nt, 'MULTIPLY', lm.outputs['Result'], math_node(nt, 'SUBTRACT', 1.0, coast.outputs['Result']))
    city_n = node(nt, 'ShaderNodeTexNoise'); city_n.inputs['Scale'].default_value = 0.02; city_n.inputs['Detail'].default_value = 8; nt.links.new(tc.outputs['Object'], city_n.inputs['Vector'])
    vor = node(nt, 'ShaderNodeTexVoronoi'); vor.inputs['Scale'].default_value = 0.035; nt.links.new(tc.outputs['Object'], vor.inputs['Vector'])
    dots = node(nt, 'ShaderNodeMapRange'); dots.inputs['From Min'].default_value = 0.22; dots.inputs['From Max'].default_value = 0.0; nt.links.new(vor.outputs['Distance'], dots.inputs['Value'])
    cl = node(nt, 'ShaderNodeMapRange'); cl.inputs['From Min'].default_value = 0.55; cl.inputs['From Max'].default_value = 0.7; nt.links.new(city_n.outputs['Fac'], cl.inputs['Value'])
    lights_ = math_node(nt, 'MULTIPLY', math_node(nt, 'MULTIPLY', lm.outputs['Result'], dots.outputs['Result']), math_node(nt, 'MAXIMUM', math_node(nt, 'MULTIPLY', cst, 0.8), cl.outputs['Result']))
    b.inputs['Emission Color'].default_value = (*hexc('#ffc27a'), 1); nt.links.new(math_node(nt, 'MULTIPLY', lights_, 14.0), b.inputs['Emission Strength'])
    mixc = node(nt, 'ShaderNodeMix'); mixc.data_type = 'RGBA'; nt.links.new(lm.outputs['Result'], mixc.inputs['Factor'])
    mixc.inputs['A'].default_value = (*hexc('#04101e'), 1); mixc.inputs['B'].default_value = (*hexc('#1c2018'), 1)
    nt.links.new(mixc.outputs['Result'], b.inputs['Base Color'])
    nt.links.new(math_node(nt, 'ADD', 0.12, math_node(nt, 'MULTIPLY', lm.outputs['Result'], 0.8)), b.inputs['Roughness'])
    nt.links.new(b.outputs[0], out.inputs[0])
    bpy.ops.mesh.primitive_uv_sphere_add(radius=R, segments=256, ring_count=128, location=(0, 0, 0)); e = bpy.context.active_object; e.data.materials.append(m); bpy.ops.object.shade_smooth()
    e.rotation_euler = (0.4, 0.2, 1.1)
    # cloud, moonlit grey, patchy
    cm = bpy.data.materials.new('cloud'); cm.use_nodes = True; nt = cm.node_tree; nt.nodes.clear()
    out = node(nt, 'ShaderNodeOutputMaterial'); tc = node(nt, 'ShaderNodeTexCoord'); nz = node(nt, 'ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 0.0011; nz.inputs['Detail'].default_value = 10; nz.inputs['Roughness'].default_value = 0.62
    nt.links.new(tc.outputs['Object'], nz.inputs['Vector'])
    al = node(nt, 'ShaderNodeMapRange'); al.inputs['From Min'].default_value = 0.5; al.inputs['From Max'].default_value = 0.7; nt.links.new(nz.outputs['Fac'], al.inputs['Value'])
    df = node(nt, 'ShaderNodeBsdfDiffuse'); df.inputs['Color'].default_value = (*hexc('#9fb0c8'), 1); tr = node(nt, 'ShaderNodeBsdfTransparent')
    mx = node(nt, 'ShaderNodeMixShader'); nt.links.new(al.outputs['Result'], mx.inputs['Fac']); nt.links.new(tr.outputs[0], mx.inputs[1]); nt.links.new(df.outputs[0], mx.inputs[2])
    nt.links.new(mx.outputs[0], out.inputs[0])
    bpy.ops.mesh.primitive_uv_sphere_add(radius=R + 10, segments=256, ring_count=128); c = bpy.context.active_object; c.data.materials.append(cm); bpy.ops.object.shade_smooth()
    # the air: a shell that glows at its edge, teal, with the dawn's orange on one side
    am = bpy.data.materials.new('air'); am.use_nodes = True; nt = am.node_tree; nt.nodes.clear()
    out = node(nt, 'ShaderNodeOutputMaterial'); lw = node(nt, 'ShaderNodeLayerWeight'); lw.inputs['Blend'].default_value = 0.08
    geo = node(nt, 'ShaderNodeNewGeometry'); sx = node(nt, 'ShaderNodeSeparateXYZ'); nt.links.new(geo.outputs['Position'], sx.inputs[0])
    dawn = node(nt, 'ShaderNodeMapRange'); dawn.inputs['From Min'].default_value = R * 0.2; dawn.inputs['From Max'].default_value = R * 0.75; nt.links.new(sx.outputs[0], dawn.inputs['Value'])
    col = node(nt, 'ShaderNodeMix'); col.data_type = 'RGBA'; nt.links.new(dawn.outputs['Result'], col.inputs['Factor'])
    col.inputs['A'].default_value = (*hexc('#3ec8ff'), 1); col.inputs['B'].default_value = (*hexc('#ff9a5a'), 1)
    fres = math_node(nt, 'POWER', lw.outputs['Facing'], 6.0)
    em = node(nt, 'ShaderNodeEmission'); nt.links.new(col.outputs['Result'], em.inputs['Color'])
    nt.links.new(math_node(nt, 'MULTIPLY', fres, math_node(nt, 'ADD', 7.0, math_node(nt, 'MULTIPLY', dawn.outputs['Result'], 14.0))), em.inputs['Strength'])
    tr = node(nt, 'ShaderNodeBsdfTransparent'); add = node(nt, 'ShaderNodeAddShader'); nt.links.new(tr.outputs[0], add.inputs[0]); nt.links.new(em.outputs[0], add.inputs[1])
    nt.links.new(add.outputs[0], out.inputs[0])
    bpy.ops.mesh.primitive_uv_sphere_add(radius=R + 70, segments=256, ring_count=128); a_ = bpy.context.active_object; a_.data.materials.append(am); bpy.ops.object.shade_smooth()
    for ob in (e, c, a_):
        for cc in ob.users_collection: cc.objects.unlink(ob)
        far.objects.link(ob)
    return near, far


BUILD = {'snow': build_snow, 'forest': build_forest, 'aurora': build_aurora, 'sunset': build_sunset, 'sakura': build_sakura, 'ocean': build_ocean, 'space': build_space}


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
    # the same city on a wet afternoon: low cloud over the towers, a few lights on, the streets shining
    'rain': dict(eye=150, pitch=3.5, lens=30, mist=2000, yaw=-18, downtown=(-150, 1300), tall=380,
                 wall=['#252c33', '#283037', '#20272e', '#2a3239'], lit=0.13,
                 win_cols=[(WARM, 0.0), (WHITE, 0.45), (hexc('#ffd7a0'), 0.8)],
                 neons=[('teal', TEAL), ('cyan', CYAN)], neon_s=4, neon_p=0.03, frame='#4a5662',
                 street='#ffb070', street_s=0.35,
                 near=[(-230, 300, 60, 52, 320), (205, 380, 54, 50, 300)],
                 sky=[(0.0, '#3d4757'), (0.5, '#4d5869'), (0.53, '#4a5465'), (0.6, '#3e4859'), (0.75, '#2f3846'), (1.0, '#20262f')], cloud='#5e6878', sky_s=1.1,
                 fog='#4b5666', fog_k=2.6, bloom=0.4, glow_s=0.0, skyl_c='#a4b6cf', skyl_s=0.6, fill_s=0.25, fill_c='#9fb2c8', near_haze=0.3),
    'snow': dict(build='snow', eye=260, pitch=4, lens=30, mist=16000, mist0=200, clip=40000, hmax=3000, hdr_s=0.35, hdr_rot=40,
                 moon=('#b8ccff', 1.4, 24, -22), fog='#22304c', fog_k=0.8, hfog=('#33466a', 0.1, 2.2), bloom=0.5, glow_s=0.0, skyl_s=0.0, near_haze=0.08),
    'forest': dict(build='forest', eye=280, pitch=3.5, lens=30, mist=14000, mist0=150, clip=40000, hmax=900, hdr_s=0.45, hdr_rot=120,
                   moon=('#a8c4ff', 2.6, 26, 18), fog='#22344a', fog_k=0.9, hfog=('#56739a', 0.2, 3.0), bloom=0.6, glow_s=0.0, skyl_s=0.0, near_haze=0.05),
    'aurora': dict(build='aurora', eye=40, pitch=3, lens=28, mist=14000, mist0=100, clip=40000, hmax=1500, hdr_s=0.25, hdr_rot=20, aurora_s=0.6,
                   moon=('#9fb8ff', 0.35, 8, 70), fog='#141f38', fog_k=0.6, bloom=0.6, glow_s=0.0, skyl_s=0.0, near_haze=0.06),
    'sunset': dict(build='sunset', eye=24, pitch=2.5, lens=30, mist=15000, mist0=100, clip=40000, hmax=200,
                   sky_map='half', sky=[(0.0, '#1a1220'), (0.5, '#ffb27a'), (0.508, '#ff8a7a'), (0.53, '#c06a9a'), (0.58, '#55508f'), (0.7, '#1e2c62'), (1.0, '#0a1234')], cloud='#5a4a7a', sky_s=1.0, cloud_lo=0.5, cloud_hi=0.8,
                   win_cols=[(WARM, 0.0), (WHITE, 0.5), (hexc('#ffd7a0'), 0.8)],
                   moon=('#ffb080', 0.5, 1, 5), fog='#7a5a7c', fog_k=0.5, bloom=0.9, glow_s=0.0, skyl_s=0.0, near_haze=0.04,
                   glowspot=(0.55, 0.5, 0.22, 0.3, '#ff9a6a')),
    'sakura': dict(build='sakura', sky_map='half', eye=36, pitch=1.0, lens=30, mist=3000, mist0=30, yaw=0, downtown=(150, 2600), tall=300, hmax=200, city_y0=60, corridor=55, low_near=1800,
                   wall=['#141b22', '#161e25', '#1a2129', '#12191f'], lit=0.15, frame='#34404c',
                   win_cols=[(COOL, 0.0), (WHITE, 0.35), (WARM, 0.6), (hexc('#ffb36b'), 0.85), (MAGENTA, 0.97)],
                   neons=[('teal', TEAL), ('cyan', CYAN), ('mag', MAGENTA)], neon_s=6, neon_p=0.1, street='#ffa860', street_s=0.4, near=[],
                   sky=[(0.0, '#2a2e52'), (0.5, '#2e2f56'), (0.53, '#22284c'), (0.6, '#141a36'), (0.75, '#0a0e1d'), (1.0, '#05070d')], cloud='#2e3862', sky_s=0.8,
                   fog='#28304e', fog_k=1.6, bloom=0.8, glow_s=0.03, skyl_s=0.05, fill_s=0.03, near_haze=0.05),
    'ocean': dict(build='ocean', eye=-8, pitch=10, fill_s=0.6, fill_c='#5fc8d0', lens=26, mist=90, mist0=2, clip=2000, clip0=0.1, hmin=-14, hmax=40, sky_s=0.8,
                  moon=('#bff4ff', 3.0, 70, 10), fog='#0b3d48', fog_k=2.0, bloom=0.6, rays=(0.45, -0.05, 2.2, '#9ff4ff'), glow_s=0.0, skyl_s=0.0, near_haze=0.25),
    'space': dict(build='space', eye=6771, pitch=-18.5, lens=30, mist=100000, clip=30000, clip0=1, hmax=1, hdr_s=0.07,
                  fog='#000000', fog_k=0.0, bloom=0.5, moon=('#dfe6ff', 1.6, 30, 120), glow_s=0.0, skyl_s=0.0, near_haze=0.0,
                  glowspot=(0.86, 0.47, 0.12, 0.25, '#ffb070')),
}


def mist_pass(path, near, far, o):
    """Distance from the camera as grey (0 near, 1 at the mist depth), from an emission override:
    a few samples, no light, so it costs seconds."""
    sc = bpy.context.scene
    m = bpy.data.materials.new('mist'); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    out = node(nt, 'ShaderNodeOutputMaterial', (600, 0)); cd = node(nt, 'ShaderNodeCameraData')
    d = math_node(nt, 'DIVIDE', math_node(nt, 'SUBTRACT', cd.outputs['View Distance'], o.get('mist0', 60.0)), o.get('mist', 2600))
    # red: distance; green: height above the ground (0 to o['hmax'] metres)
    geo = node(nt, 'ShaderNodeNewGeometry'); sz = node(nt, 'ShaderNodeSeparateXYZ'); nt.links.new(geo.outputs['Position'], sz.inputs[0])
    hh = math_node(nt, 'MINIMUM', math_node(nt, 'MAXIMUM', math_node(nt, 'DIVIDE', math_node(nt, 'SUBTRACT', sz.outputs[2], o.get('hmin', 0.0)), o.get('hmax', 1000.0)), 0.0), 1.0)
    cc = node(nt, 'ShaderNodeCombineColor'); nt.links.new(math_node(nt, 'MINIMUM', math_node(nt, 'MAXIMUM', d, 0.0), 1.0), cc.inputs[0]); nt.links.new(hh, cc.inputs[1])
    e = node(nt, 'ShaderNodeEmission'); nt.links.new(cc.outputs[0], e.inputs['Color']); e.inputs['Strength'].default_value = 1.0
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
    reset()
    if o.get('build'):
        near, far = BUILD[o['build']](o)
    else:
        sky(o); near, far = city(o)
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
    a = math.radians(o.get('yaw', 0)); pts = []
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
    hgt = np.where(a[..., 3] > 0.5, a[..., 1], 1.0)
    post(o, os.path.join(TMP, f'{SCENE}-far.png'), os.path.join(TMP, f'{SCENE}-near.png'), mist, hgt)
    print('done', SCENE)


if __name__ == '__main__':
    main() if bpy else main_post()
