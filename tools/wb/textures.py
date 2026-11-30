"""tools/wb/textures.py: shrinks the Poly Haven sets the World Boss stages use (CC0, /home/claude/assets/polyhaven/)
into assets/wb/tex/: <id>_d.jpg (colour), <id>_n.jpg (normal, OpenGL) and <id>_rm.jpg (G roughness, B metalness,
as three.js reads them). python3 tools/wb/textures.py"""
import os
from PIL import Image
import numpy as np
SRC = '/home/claude/assets/polyhaven/'
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'assets', 'wb', 'tex')
# id: (poly haven name, size)
SETS = {'floor': ('concrete_floor_damaged_01', 1024), 'conc': ('cracked_concrete', 1024), 'debris': ('concrete_debris', 512),
        'metal': ('blue_metal_plate', 1024), 'plate': ('metal_plate', 512), 'steel': ('metal_plate_02', 512),
        'grate': ('rusty_metal_grid', 512), 'rock': ('dark_rock_02', 512)}
for k, (n, sz) in SETS.items():
    d = Image.open(SRC + n + '_Diffuse.jpg').convert('RGB').resize((sz, sz), Image.LANCZOS)
    d.save(f'{OUT}/{k}_d.jpg', quality=80, optimize=True)
    Image.open(SRC + n + '_nor_gl.jpg').convert('RGB').resize((sz, sz), Image.LANCZOS).save(f'{OUT}/{k}_n.jpg', quality=82, optimize=True)
    r = np.asarray(Image.open(SRC + n + '_Rough.jpg').convert('L').resize((sz, sz), Image.LANCZOS))
    m = np.asarray(Image.open(SRC + n + '_Metal.jpg').convert('L').resize((sz, sz), Image.LANCZOS)) if os.path.exists(SRC + n + '_Metal.jpg') else np.full_like(r, 255 if k in ('metal', 'grate') else 0)
    Image.fromarray(np.dstack([np.zeros_like(r), r, m])).save(f'{OUT}/{k}_rm.jpg', quality=80, optimize=True)
    print(k, n, sz)
