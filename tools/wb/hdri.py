"""tools/wb/hdri.py: the two Poly Haven HDRIs at the sizes the World Boss stages use. Run with python3.11 (bpy)
to dump them, then with python3 (PIL) to write the files:
  python3.11 tools/wb/hdri.py && python3 tools/wb/hdri.py
  dresden_station_night -> assets/wb/tex/hall_env.jpg (512x256, reflections in the hall and the vaults)
  qwantani_night_puresky -> assets/wb/tex/sky.jpg (2048x1024, the roof's night sky, darkened for the game's look),
                            also the roof's reflections (the site ships no HDR loader, so both are tone-mapped JPGs
                            that three.js's PMREMGenerator blurs into reflection maps)"""
import os, sys
import numpy as np
SRC = '/home/claude/assets/polyhaven/'
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'assets', 'wb', 'tex')
TMP = '/tmp/wb_sky.npy'
def down(a, f):
    h, w, c = a.shape
    return a[:h // f * f, :w // f * f].reshape(h // f, f, w // f, f, c).mean(axis=(1, 3))
if 'bpy' in sys.modules or sys.version_info[:2] == (3, 11):
    import bpy
    def load(n):
        im = bpy.data.images.load(SRC + n); w, h = im.size
        a = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(a)
        return a.reshape(h, w, 4)[::-1, :, :3].copy()   # top row first
    hall, sky = load('dresden_station_night_2k.hdr'), load('qwantani_night_puresky_4k.hdr')
    np.save(TMP.replace('sky', 'hall'), down(hall, 4))
    np.save(TMP, down(sky, 2))
    print('dumped')
else:
    from PIL import Image
    a = np.load(TMP) * 0.11                       # a dark night: the sky's middle at about 0.05
    a = a / (1 + a)                                # soft roll-off so the moon doesn't clip hard
    a = a * np.array([0.9, 0.95, 1.12])            # a little colder
    img = (np.clip(a, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8)
    Image.fromarray(img).save(os.path.join(OUT, 'sky.jpg'), quality=84, optimize=True)
    print('sky.jpg', img.mean())
    h = np.load(TMP.replace('sky', 'hall')) * 0.9
    h = h / (1 + h)
    img = (np.clip(h, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8)
    Image.fromarray(img).save(os.path.join(OUT, 'hall_env.jpg'), quality=82, optimize=True)
    print('hall_env.jpg', img.mean())
