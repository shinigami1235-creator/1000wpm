"""Build one before/after sheet from round folders: rounds as columns, shots as rows (critique-loop skill).
Usage: python sheet.py shots/r0 shots/r1 --out rounds.png [--width 640] [--labels "Start" "Round 1"]"""
import argparse, os
from PIL import Image, ImageDraw, ImageFont
p = argparse.ArgumentParser(); p.add_argument('rounds', nargs='+'); p.add_argument('--out', required=True)
p.add_argument('--width', type=int, default=640); p.add_argument('--labels', nargs='*')
a = p.parse_args()
names = sorted(set(f for r in a.rounds for f in os.listdir(r) if f.endswith('.png')))
labels = a.labels or [os.path.basename(r.rstrip('/')) for r in a.rounds]
pad = 34
try: font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 18)
except OSError: font = ImageFont.load_default()
W = a.width
def first(n):
    for r in a.rounds:
        if os.path.exists(os.path.join(r, n)): return Image.open(os.path.join(r, n))
heights = [round(first(n).height * W / first(n).width) for n in names]
sheet = Image.new('RGB', (W * len(a.rounds), sum(h + pad for h in heights)), 'white'); d = ImageDraw.Draw(sheet)
y = 0
for n, H in zip(names, heights):
    for c, folder in enumerate(a.rounds):
        x = c * W; f = os.path.join(folder, n)
        cell = Image.open(f).convert('RGB').resize((W, H)) if os.path.exists(f) else Image.new('RGB', (W, H), (150, 150, 150))
        sheet.paste(cell, (x, y + pad)); d.text((x + 8, y + 8), f'{labels[c]}  |  {n[:-4]}', fill='black', font=font)
    y += H + pad
sheet.save(a.out); print(a.out, sheet.size)
