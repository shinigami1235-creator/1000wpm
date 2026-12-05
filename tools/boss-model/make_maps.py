import bpy, numpy as np
from PIL import Image
D = __import__('os').environ.get('OUT', 'out/')
ex = bpy.data.images.load(D + 'lines_dot.exr'); w, h = ex.size
dot = np.array(ex.pixels[:], dtype=np.float32).reshape(h, w, 4)[::-1, :, 0]
base = np.asarray(Image.open(D + 'texture_0.png').convert('RGB')).astype(np.float32) / 255
covered = dot > 0.01                                   # texels the bake reached
line = np.clip((0.90 - dot) / (0.90 - 0.78), 0, 1) * covered   # plate edges: the bevel normal turns away from the true one
r, g, b = base[..., 0], base[..., 1], base[..., 2]
mx = base.max(-1); mn = base.min(-1); sat = (mx - mn) / np.maximum(mx, 1e-4)
red = np.clip((r - np.maximum(g, b) - 0.08) / 0.18, 0, 1) * np.clip((sat - 0.35) / 0.3, 0, 1)
lift = np.clip(base ** 0.72 * 1.25, 0, 1)
print('base mean', base.mean().round(3), 'lifted', lift.mean().round(3), 'line px', (line > 0.5).mean().round(4), 'red px', (red > 0.5).mean().round(4))
Image.fromarray((lift * 255).astype(np.uint8)).save(D + 'base_lift.png')
col = np.array([1.0, 0.16, 0.24], np.float32)
em = np.clip(np.maximum(line[..., None] * col, red[..., None] * np.maximum(base * 1.6, col * 0.8)), 0, 1)
Image.fromarray((em * 255).astype(np.uint8)).save(D + 'emissive.png')
Image.fromarray((line * 255).astype(np.uint8)).resize((1024, 1024)).save(D + 'line_preview.png')
