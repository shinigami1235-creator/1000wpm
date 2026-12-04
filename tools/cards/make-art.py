"""Turn one AI card image into the two art layers a card needs (js/app/card3d.js).

Steps: unwarp the card face from the photo-style render, crop the art window, cut the boss out (rembg,
isnet-general-use, about 180 MB downloaded on first run), make the cut solid, and fill the hole it leaves in
the backdrop. Writes assets/cards/<id>-bg.webp and <id>-boss.webp.

  pip install --break-system-packages rembg onnxruntime opencv-python-headless pillow
  python tools/cards/make-art.py IMAGE ID --corners TLx,TLy TRx,TRy BRx,BRy BLx,BLy [--clean x0,y0,x1,y1 ...]

--corners: the card's four outer corners in the image (extend the chamfered corners to a point).
  For the Syntax Error image (1179x1290): 236,74 1023,24 975,1170 125,1150
--clean: boxes in the cropped art (788x674 px) where baked-in text remains, painted out of the backdrop.
  Syntax Error used 0,0,300,16 550,0,788,18 170,632,340,674
Look at the cut before using it: the script also writes <id>-check.png, the boss on green.
"""
import argparse, os, cv2, numpy as np
from PIL import Image
from rembg import remove, new_session

p = argparse.ArgumentParser()
p.add_argument('image'); p.add_argument('id')
p.add_argument('--corners', nargs=4, required=True)
p.add_argument('--clean', nargs='*', default=[])
p.add_argument('--out', default=os.path.join(os.path.dirname(__file__), '..', '..', 'assets', 'cards'))
a = p.parse_args()

src = np.float32([list(map(float, c.split(','))) for c in a.corners])
W, H = 860, 1200
flat = cv2.warpPerspective(cv2.imread(a.image), cv2.getPerspectiveTransform(src, np.float32([[0, 0], [W, 0], [W, H], [0, H]])), (W, H), flags=cv2.INTER_CUBIC)
art = flat[96:770, 36:824]

cut = np.array(remove(Image.fromarray(cv2.cvtColor(art, cv2.COLOR_BGR2RGB)), session=new_session('isnet-general-use')))
m = (cut[:, :, 3] > 25).astype(np.uint8) * 255
m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
ff = m.copy(); cv2.floodFill(ff, np.zeros((m.shape[0] + 2, m.shape[1] + 2), np.uint8), (0, 0), 255); m |= cv2.bitwise_not(ff)
n, lab, st, _ = cv2.connectedComponentsWithStats((m > 128).astype(np.uint8))
m = np.minimum(m, cv2.dilate((lab == 1 + np.argmax(st[1:, cv2.CC_STAT_AREA])).astype(np.uint8) * 255, np.ones((7, 7), np.uint8)))
m = cv2.GaussianBlur(cv2.erode(m, np.ones((3, 3), np.uint8)), (5, 5), 0)
rgb = cv2.cvtColor(art, cv2.COLOR_BGR2RGB)
Image.fromarray(np.dstack([rgb, m])).save(os.path.join(a.out, f'{a.id}-boss.webp'), quality=92)
al = (m / 255.0)[..., None]
Image.fromarray((rgb * al + np.array([0, 255, 0]) * (1 - al)).astype(np.uint8)).save(os.path.join(a.out, f'{a.id}-check.png'))

hole = cv2.dilate((m > 10).astype(np.uint8) * 255, np.ones((15, 15), np.uint8))
for box in a.clean:
    x0, y0, x1, y1 = map(int, box.split(',')); hole[y0:y1, x0:x1] = 255
small = cv2.inpaint(cv2.resize(art, None, fx=0.5, fy=0.5), cv2.resize(hole, None, fx=0.5, fy=0.5), 12, cv2.INPAINT_TELEA)
fill = cv2.resize(cv2.GaussianBlur(small, (9, 9), 0), (art.shape[1], art.shape[0]))
hm = (cv2.GaussianBlur(hole, (21, 21), 0) / 255.0)[..., None]
bg = (art * (1 - hm) + fill * hm).astype(np.uint8)
Image.fromarray(cv2.cvtColor(bg, cv2.COLOR_BGR2RGB)).save(os.path.join(a.out, f'{a.id}-bg.webp'), quality=90)
print('wrote', a.id + '-bg.webp,', a.id + '-boss.webp and', a.id + '-check.png in', os.path.abspath(a.out))
