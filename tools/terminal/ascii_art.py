"""Builds js/app/term-art.js: Syntax Error's portrait as ASCII for Terminal mode, from assets/boss/syntax-error.webp.
Each cell gets a character from its brightness (the white background is cut away first) and a flag when the
image is red there (the core and the glowing seams). python3 tools/terminal/ascii_art.py [cols]"""
import sys, os, json
import numpy as np
from PIL import Image
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
COLS = int(sys.argv[1]) if len(sys.argv) > 1 else 60
ASPECT = 0.6            # JetBrains Mono: a cell is 0.6 em wide and the lines are 1 em apart
im = Image.open(os.path.join(ROOT, 'assets/boss/syntax-error.webp')).convert('RGBA')
rgba = np.asarray(im).astype(np.float32) / 255
a = rgba[:, :, :3]
bg = rgba[:, :, 3] < 0.5          # the image is cut out: transparent round the boss
H, W = bg.shape
crop = (int(W * 0.08), 0, int(W * 0.92), int(H * 0.5))   # head, shoulders and chest
x0, y0, x1, y1 = crop
a = a[y0:y1, x0:x1]; bg = bg[y0:y1, x0:x1]
h, w = bg.shape
rows = int(round(COLS * (h / w) * ASPECT))
cw, ch = w / COLS, h / rows
RAMP = ' .:-=+*#%@'
# stretch the armour's brightness so the white plates, the grey armour and the dark joints read apart
lumall = (0.3 * a[:, :, 0] + 0.59 * a[:, :, 1] + 0.11 * a[:, :, 2])[~bg]
LO, HI = np.percentile(lumall, 4), np.percentile(lumall, 97)
lines, reds = [], []
for r in range(rows):
    s, m = '', ''
    for c in range(COLS):
        ys, xs = int(r * ch), int(c * cw)
        cell = a[ys:int((r + 1) * ch), xs:int((c + 1) * cw)]
        cb = bg[ys:int((r + 1) * ch), xs:int((c + 1) * cw)]
        cover = 1 - cb.mean()
        if cover < 0.35: s += ' '; m += '0'; continue
        fg = cell[~cb]
        lum = (0.3 * fg[:, 0] + 0.59 * fg[:, 1] + 0.11 * fg[:, 2]).mean()
        red = ((fg[:, 0] > 0.55) & (fg[:, 1] < 0.45) & (fg[:, 2] < 0.5)).mean()
        k = np.clip((lum - LO) / (HI - LO), 0, 1) ** 0.85
        k = 0.1 + 0.9 * k              # dark armour still shows faintly; white plates are dense
        s += RAMP[max(1, min(len(RAMP) - 1, int(k * (len(RAMP) - 1) + 0.5)))]
        m += '1' if red > 0.22 else '0'
    lines.append(s.rstrip() if False else s); reds.append(m)
# trim empty columns on both sides, keeping the art centred
L = min(len(l) - len(l.lstrip()) for l in lines if l.strip())
R = max(len(l.rstrip()) for l in lines)
lines = [l[L:R] for l in lines]; reds = [m[L:R] for m in reds]
out = os.path.join(ROOT, 'js/app/term-art.js')
with open(out, 'w') as f:
    f.write('// Terminal mode portraits (made by tools/terminal/ascii_art.py from assets/boss/syntax-error.webp; run it again\n')
    f.write('// to change them). lines: the characters; red: 1 where the boss glows red (the core and its seams).\n')
    f.write('window.TermArt = {\n  syntax: {\n    lines: ' + json.dumps(lines, indent=None) + ',\n    red: ' + json.dumps(reds) + ',\n  },\n};\n')
print(rows, 'rows', R - L, 'cols'); print('\n'.join(lines))
