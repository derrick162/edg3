"""Cut a 3 x 2 icon sheet (512 px cells) into six transparent 96 x 96 PNGs for the Zone 3 icon set.

    python design/icons/export-icons.py <sheet> <out-dir> name1 name2 name3 name4 name5 name6

A sheet with real transparency keeps its alpha (haze under 14 dropped, the rest lifted to full).
A sheet on flat white gets the white taken out: every near-white area that touches the cell's edge, or is a
large enclosed hole (window panes, the inside of a ring), becomes transparent; pixels along the edge are
un-blended against white using the colour of the nearest solid icon pixel, so soft edges and glows keep
their colour instead of a cream fringe. Then: crop, longest side 88 px, centred in 96 (premultiplied Lanczos).
"""
import sys
import numpy as np
from PIL import Image
from scipy import ndimage

sheet, outdir, names = sys.argv[1], sys.argv[2], sys.argv[3:9]
assert len(names) == 6, 'give six names'
im = Image.open(sheet)
has_alpha = im.mode in ('RGBA', 'LA') and np.asarray(im.convert('RGBA'))[..., 3].min() < 250
a = np.asarray(im.convert('RGBA')).astype(np.float64)
CELL = 512; SIDE = 88; CANVAS = 96
cells = [(0, 0), (0, 1), (0, 2), (1, 0), (1, 1), (1, 2)]

def alpha_from_white(cell):
    rgb = cell[..., :3]
    near_white = rgb.min(axis=2) >= 238
    lab, n = ndimage.label(near_white)
    border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    sizes = ndimage.sum(near_white, lab, range(1, n + 1))
    bg = np.isin(lab, list(border)) | np.isin(lab, [i + 1 for i, s in enumerate(sizes) if s > 1500])
    dist = ndimage.distance_transform_edt(~bg)
    core = ~bg & ((rgb.min(axis=2) <= 215) | (dist > 12))
    out = np.zeros(cell.shape[:2])
    out[core] = 255
    band = ~bg & ~core
    if band.any():
        _, (iy, ix) = ndimage.distance_transform_edt(~core, return_indices=True)
        F = rgb[iy, ix]                                    # colour of the nearest solid pixel
        al = (255 - rgb) / np.maximum(255 - F, 1)          # unblend against white, per channel
        al = np.clip(al.max(axis=2), 0, 1)
        out[band] = al[band] * 255
        rgb[band] = F[band]
    cell[..., :3] = rgb
    return out

for name, (row, col) in zip(names, cells):
    cell = a[row*CELL:(row+1)*CELL, col*CELL:(col+1)*CELL].copy()
    if has_alpha:
        al = cell[..., 3]; al = np.where(al <= 14, 0, al); al = np.clip((al - 14) / (254 - 14) * 255, 0, 255)
    else:
        al = alpha_from_white(cell)
    cell[..., 3] = al
    ys, xs = np.where(al > 0)
    crop = cell[ys.min():ys.max()+1, xs.min():xs.max()+1]
    h, w = crop.shape[:2]; scale = SIDE / max(h, w)
    nw, nh = max(1, round(w * scale)), max(1, round(h * scale))
    pm = crop.copy(); pm[..., :3] *= pm[..., 3:4] / 255.0
    r = np.asarray(Image.fromarray(np.clip(pm, 0, 255).astype(np.uint8), 'RGBA').resize((nw, nh), Image.LANCZOS)).astype(np.float64)
    alpha = r[..., 3:4]; rgb = np.where(alpha > 0, r[..., :3] / np.maximum(alpha, 1) * 255.0, 0)
    out = np.zeros((CANVAS, CANVAS, 4)); ox, oy = (CANVAS - nw) // 2, (CANVAS - nh) // 2
    out[oy:oy+nh, ox:ox+nw, :3] = np.clip(rgb, 0, 255); out[oy:oy+nh, ox:ox+nw, 3:4] = alpha
    Image.fromarray(out.astype(np.uint8), 'RGBA').save(f'{outdir}/{name}.png', optimize=True)
    print(name, 'crop', w, 'x', h, '->', nw, 'x', nh, 'alpha' if has_alpha else 'white-removed')

# a contact sheet on the app's dark glass: 96 px and 24 px
contact = Image.new('RGBA', (6*120+20, 140), (17, 17, 24, 255))
for i, name in enumerate(names):
    ic = Image.open(f'{outdir}/{name}.png'); contact.alpha_composite(ic, (20 + i*120, 22))
    contact.alpha_composite(ic.resize((24, 24), Image.LANCZOS), (20 + i*120 + 36, 2))
contact.save(f'{outdir}/../../dev-out/contact-{names[0]}.png')
