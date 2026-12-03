"""Art's mockup beside a Terminal mode still, the same height, labelled. python3 side.py still.png out.png"""
import sys, os
from PIL import Image, ImageDraw, ImageFont
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
a = Image.open(os.path.join(ROOT, 'tools/terminal/art-mockup.png')).convert('RGB')
b = Image.open(sys.argv[1]).convert('RGB')
H = 720
a = a.resize((round(a.width * H / a.height), H), Image.LANCZOS); b = b.resize((round(b.width * H / b.height), H), Image.LANCZOS)
pad, top = 16, 40
out = Image.new('RGB', (a.width + b.width + pad * 3, H + top + pad), (10, 12, 11))
out.paste(a, (pad, top)); out.paste(b, (a.width + pad * 2, top))
d = ImageDraw.Draw(out)
try: f = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 20)
except Exception: f = None
d.text((pad, 10), "Art's mockup", fill=(220, 230, 225), font=f)
d.text((a.width + pad * 2, 10), 'Terminal mode, 1280x720', fill=(220, 230, 225), font=f)
out.save(sys.argv[2]); print(sys.argv[2], out.size)
