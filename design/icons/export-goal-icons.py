"""Cut the six Goals icons out of the silver and copper sheet: 3 x 2 grid, 512 px cells, transparent background.
Each icon: drop the haze (alpha < 14), lift the true alpha to a full 255, crop to the icon, scale so the longest
side is 80 px, centre in a 96 x 96 canvas (premultiplied Lanczos so there is no dark fringe)."""
import sys
import numpy as np
from PIL import Image

src, outdir = sys.argv[1], sys.argv[2]
im = Image.open(src).convert('RGBA')
a = np.asarray(im).astype(np.float64)
CELL = 512
icons = [('goal-focus', 0, 0), ('goal-grateful', 0, 1), ('goal-step-out', 0, 2), ('goal-squats', 1, 0), ('goal-put-away', 1, 1), ('goal-all', 1, 2)]
HAZE = 14      # alpha at or below this is the soft shadow / haze around the icon
SIDE = 88      # longest side inside the 96 px canvas (4 px padding) so the weight matches the emoji next to it
CANVAS = 96

for name, row, col in icons:
    cell = a[row*CELL:(row+1)*CELL, col*CELL:(col+1)*CELL].copy()
    al = cell[..., 3]
    # remove haze, then rescale remaining alpha so the icon body is fully opaque
    al = np.where(al <= HAZE, 0, al)
    al = np.clip((al - HAZE) / (254 - HAZE) * 255, 0, 255)
    cell[..., 3] = al
    ys, xs = np.where(al > 0)
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    crop = cell[y0:y1, x0:x1]
    h, w = crop.shape[:2]
    scale = SIDE / max(h, w)
    nw, nh = max(1, round(w * scale)), max(1, round(h * scale))
    # premultiply before resampling so transparent pixels do not darken the edge
    pm = crop.copy(); pm[..., :3] *= pm[..., 3:4] / 255.0
    pm_img = Image.fromarray(np.clip(pm, 0, 255).astype(np.uint8), 'RGBA').resize((nw, nh), Image.LANCZOS)
    r = np.asarray(pm_img).astype(np.float64)
    alpha = r[..., 3:4]
    rgb = np.where(alpha > 0, r[..., :3] / np.maximum(alpha, 1) * 255.0, 0)
    out = np.zeros((CANVAS, CANVAS, 4))
    ox, oy = (CANVAS - nw) // 2, (CANVAS - nh) // 2
    out[oy:oy+nh, ox:ox+nw, :3] = np.clip(rgb, 0, 255); out[oy:oy+nh, ox:ox+nw, 3:4] = alpha
    Image.fromarray(out.astype(np.uint8), 'RGBA').save(f'{outdir}/{name}.png', optimize=True)
    print(name, 'crop', w, 'x', h, '->', nw, 'x', nh, 'at', ox, oy)

# a contact sheet on the app's dark glass for a quick visual check
sheet = Image.new('RGBA', (6*120+20, 140), (17, 17, 24, 255))
for i, (name, _, _) in enumerate(icons):
    ic = Image.open(f'{outdir}/{name}.png'); sheet.alpha_composite(ic, (20 + i*120, 22))
    small = ic.resize((24, 24), Image.LANCZOS); sheet.alpha_composite(small, (20 + i*120 + 36, 2))
sheet.save(f'{outdir}/../../dev-out/goal-icons-contact.png')
