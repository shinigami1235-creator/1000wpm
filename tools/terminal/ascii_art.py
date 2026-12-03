"""Builds js/app/term-art.js: the Terminal mode boss portraits as ASCII.
  syntax     Syntax Error, from assets/boss/syntax-error.webp (cut out on a transparent background)
  hydra, compiler, leviathan   the Superbosses, from pictures of the 3D lobby preview
             (tools/terminal/sb_portraits.py writes them; pass their folder as SBDIR)
  sovereign  Sovereign Protocol alone on black (tools/terminal/sov_portrait.py writes SBDIR/sovereign.png);
             sword: 1 on the cells of his blade
Each cell takes a character from its brightness and a flag where the picture glows in the boss's accent
(red for Syntax Error). Fewer, bolder steps read better as a face at small sizes than a long ramp.
python3 tools/terminal/ascii_art.py [SBDIR]"""
import sys, os, json
import numpy as np
from PIL import Image
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
SBDIR = sys.argv[1] if len(sys.argv) > 1 else '/tmp/term/sbp'
ASPECT = 0.6            # JetBrains Mono: a cell is 0.6 em wide and the lines are 1 em apart
RAMP = ' .:-+*#%@'

def build(rgb, fgmask, cols, gamma=0.8, accent=None, keep=0.35, extra=None):
    h, w = fgmask.shape
    rows = int(round(cols * (h / w) * ASPECT))
    cw, ch = w / cols, h / rows
    lum = 0.3 * rgb[:, :, 0] + 0.59 * rgb[:, :, 1] + 0.11 * rgb[:, :, 2]
    LO, HI = np.percentile(lum[fgmask], 6), np.percentile(lum[fgmask], 98)
    lines, marks, xm = [], [], []
    for r in range(rows):
        s, m = '', ''
        xm.append(''.join('1' if extra and extra((c + 0.5) * cw, (r + 0.5) * ch) else '0' for c in range(cols)))
        for c in range(cols):
            ys, ye, xs, xe = int(r * ch), int((r + 1) * ch), int(c * cw), int((c + 1) * cw)
            fm = fgmask[ys:ye, xs:xe]
            if fm.mean() < keep: s += ' '; m += '0'; continue
            px = rgb[ys:ye, xs:xe][fm]
            l = lum[ys:ye, xs:xe][fm]
            # the brightest third of the cell, so thin bright edges survive
            k = np.clip((np.percentile(l, 70) - LO) / (HI - LO), 0, 1) ** gamma
            s += RAMP[max(1, min(len(RAMP) - 1, int(k * (len(RAMP) - 1) + 0.5)))]
            m += '1' if accent is not None and accent(px).mean() > 0.2 else '0'
        lines.append(s); marks.append(m)
    # trim empty rows and columns, keeping the art centred
    while lines and not lines[0].strip(): lines.pop(0); marks.pop(0); xm.pop(0)
    while lines and not lines[-1].strip(): lines.pop(); marks.pop(); xm.pop()
    L = min(len(l) - len(l.lstrip()) for l in lines if l.strip())
    R = max(len(l.rstrip()) for l in lines)
    out = {'lines': [l[L:R] for l in lines], 'red': [x[L:R] for x in marks]}
    if extra: out['sword'] = [x[L:R] for x in xm]
    return out

out = {}
# Syntax Error: the helmet, the shoulders and the chest core, so it reads as a face at 1280x720
im = np.asarray(Image.open(os.path.join(ROOT, 'assets/boss/syntax-error.webp')).convert('RGBA')).astype(np.float32) / 255
H, W = im.shape[:2]
x0, x1, y0, y1 = int(W * 0.28), int(W * 0.72), int(H * 0.0), int(H * 0.36)
crop = im[y0:y1, x0:x1]
red = lambda px: (px[:, 0] > 0.55) & (px[:, 1] < 0.45) & (px[:, 2] < 0.5)
out['syntax'] = build(crop[:, :, :3], crop[:, :, 3] > 0.5, 34, gamma=0.75, accent=red)

# the Superbosses: a dark arena, so the boss is whatever is brighter than the floor round it. The crops frame
# the boss in the 914x348 lobby preview (the hydra's three heads, the compiler's tower, the leviathan's coils).
CROPS = {'hydra': (285, 22, 650, 222), 'compiler': (205, 0, 705, 300), 'leviathan': (190, 20, 790, 262)}
for boss, (cx0, cy0, cx1, cy1) in CROPS.items():
    f = os.path.join(SBDIR, boss + '.png')
    if not os.path.exists(f): continue
    rgb = (np.asarray(Image.open(f).convert('RGB')).astype(np.float32) / 255)[cy0:cy1, cx0:cx1]
    lum = 0.3 * rgb[:, :, 0] + 0.59 * rgb[:, :, 1] + 0.11 * rgb[:, :, 2]
    fg = lum > np.percentile(lum, 66)
    hot = lambda px: (px.max(axis=1) - px.min(axis=1) > 0.35) & (px.max(axis=1) > 0.6)
    out[boss] = build(rgb, fg, 46, gamma=0.8, accent=hot, keep=0.34)

# Sovereign Protocol: the knight alone on black (the arena hidden, his panel strike's wind-up, the sword up in his right
# hand), shot by tools/terminal/sov_portrait.py, cut at the knees so he reads bigger in the panel. Cells round the blade are marked as the sword, so Terminal mode can take it
# out of his hand when he is disarmed.
f = os.path.join(SBDIR, 'sovereign.png')
if os.path.exists(f):
    cx0, cy0, cx1, cy1 = 295, 240, 920, 590
    rgb = (np.asarray(Image.open(f).convert('RGB')).astype(np.float32) / 255)[cy0:cy1, cx0:cx1]
    lum = 0.3 * rgb[:, :, 0] + 0.59 * rgb[:, :, 1] + 0.11 * rgb[:, :, 2]
    hot = lambda px: (px.max(axis=1) - px.min(axis=1) > 0.35) & (px.max(axis=1) > 0.6)
    # the blade, tip to hilt in the crop: within 18 px of that line
    (ax, ay), (bx, by) = (10, 8), (158, 176)
    def blade(x, y):
        t = max(0, min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)))
        return np.hypot(x - (ax + t * (bx - ax)), y - (ay + t * (by - ay))) < 18
    sv = build(rgb, lum > 0.07, 46, gamma=0.6, accent=hot, keep=0.3, extra=blade)
    out['sovereign'] = sv

path = os.path.join(ROOT, 'js/app/term-art.js')
with open(path, 'w') as fh:
    fh.write('// Terminal mode portraits, made by tools/terminal/ascii_art.py (run it again to change them): Syntax Error from\n')
    fh.write('// assets/boss/syntax-error.webp, the Superbosses from pictures of their 3D lobby preview.\n')
    fh.write('// lines: the characters; red: 1 where the boss glows in its accent colour; sword (Sovereign Protocol): 1 on his blade.\n')
    fh.write('window.TermArt = {\n')
    for k, v in out.items():
        fh.write(f'  {k}: {{\n    lines: {json.dumps(v["lines"])},\n    red: {json.dumps(v["red"])},\n' + (f'    sword: {json.dumps(v["sword"])},\n' if 'sword' in v else '') + '  },\n')
    fh.write('};\n')
for k, v in out.items():
    print(k, len(v['lines']), 'rows', len(v['lines'][0]), 'cols'); print('\n'.join(v['lines']))
