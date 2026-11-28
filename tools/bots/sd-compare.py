"""Before/after sheet for Showdown spells from two sd-spells.py runs (tools/bots, 28 Nov 2026).
  python3 tools/bots/sd-compare.py BEFORE AFTER OUT.png [--spells a,b,c] [--offset 1]
Each row is one spell: the before impact frame on the left, the after one on the right (impact.png, the first frame at
or after the first visible hit; --offset N takes the Nth captured frame after it instead).
"""
import argparse, os
from PIL import Image, ImageDraw, ImageFont
ap = argparse.ArgumentParser(); ap.add_argument('before'); ap.add_argument('after'); ap.add_argument('out')
ap.add_argument('--spells', default=''); ap.add_argument('--offset', type=int, default=0); ap.add_argument('--width', type=int, default=900)
a = ap.parse_args()
try: font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 22)
except OSError: font = ImageFont.load_default()
def frame(d):
    land = int(open(os.path.join(d, 'land.txt')).read().split()[0])
    fs = sorted(f for f in os.listdir(d) if f.startswith('f') and f.endswith('.png'))
    ks = [int(f[1:4]) for f in fs]
    i = next((n for n, k in enumerate(ks) if k >= land), len(fs) - 1)
    return Image.open(os.path.join(d, fs[min(len(fs) - 1, i + a.offset)])).convert('RGB')
spells = [s for s in (a.spells.split(',') if a.spells else sorted(os.listdir(a.after))) if os.path.isdir(os.path.join(a.before, s)) and os.path.isdir(os.path.join(a.after, s))]
rows = []
for s in spells:
    try: rows.append((s, frame(os.path.join(a.before, s)), frame(os.path.join(a.after, s))))
    except Exception as e: print('skip', s, e)
W = a.width; H = round(rows[0][1].height * W / rows[0][1].width); pad = 36
sheet = Image.new('RGB', (W * 2 + 12, (H + pad) * len(rows) + 8), (12, 12, 14)); d = ImageDraw.Draw(sheet)
for r, (s, b, af) in enumerate(rows):
    y = r * (H + pad)
    sheet.paste(b.resize((W, H)), (0, y + pad)); sheet.paste(af.resize((W, H)), (W + 12, y + pad))
    d.text((8, y + 6), f'{s}  before', fill=(200, 200, 200), font=font); d.text((W + 20, y + 6), f'{s}  after', fill=(120, 255, 170), font=font)
sheet.save(a.out); print(a.out, sheet.size, len(rows), 'spells')
