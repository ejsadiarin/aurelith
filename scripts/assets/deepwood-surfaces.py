"""What the magical forest is made of (#299): python3 -I deepwood-surfaces.py <folder of downloads> <out folder>

Poly Haven pictures (CC0) -> two strips of LAYERS squares, one under the other:
  deepwood-surfaces.webp  colour; broad blotches evened out, so that no repeat shows, and graded warm
  deepwood-relief.webp    red, green: the normal's x and y; blue: height
"""
import os
import sys

import numpy as np
from PIL import Image, ImageFilter

SRC, OUT = sys.argv[1:3]
N = 1024
# name, mean colour (sRGB), how much of its own hue stays, contrast
LAYERS = [
    ("metasequoia_bark", (104, 84, 70), 0.6, 1.35),
    ("pine_bark", (112, 80, 66), 0.85, 1.1),
    ("chinese_cedar_bark", (128, 101, 78), 0.8, 1.3),
    ("rock_face_04", (116, 110, 108), 0.55, 1.2),
    ("moss_wood", (98, 108, 44), 0.45, 1.05),
]


def load(name, kind, mode="RGB"):
    im = Image.open(os.path.join(SRC, f"{name}-{kind}.jpg")).convert(mode)
    if im.size[1] > im.size[0]:
        # Twice as high as wide: its lower half beside the upper one would not meet; take a square of it.
        im = im.crop((0, 0, im.size[0], im.size[0]))
    return im.resize((N, N), Image.LANCZOS)


def blur(a, r):
    """Wraps round, as the picture does."""
    p = np.pad(a, ((N // 2, N // 2), (N // 2, N // 2), (0, 0)), "wrap")
    im = Image.fromarray(np.uint8(np.clip(p, 0, 255)))
    return np.asarray(im.filter(ImageFilter.GaussianBlur(r)), np.float32)[N // 2:-N // 2, N // 2:-N // 2]


cols, rels = [], []
for name, mean, own, contrast in LAYERS:
    a = np.asarray(load(name, "diff"), np.float32)
    even = a / np.maximum(blur(a, 90), 6) * a.mean((0, 1))
    lum = even.mean(2, keepdims=True)
    lum_ = lum / lum.mean()
    # Lichen and dry leaves are no lamps.
    lum_ = np.where(lum_ > 1.15, 1.15 + 0.38 * np.tanh((lum_ - 1.15) / 0.38 * 0.6), lum_)
    hue = even / np.maximum(lum, 1) / (even.mean((0, 1)) / lum.mean())
    c = np.array(mean) * (1 + (lum_ - 1) * contrast) * (1 + (hue - 1) * own)
    cols.append(np.uint8(np.clip(c, 4, 250)))
    n = np.asarray(load(name, "nor"), np.float32)
    h = np.asarray(load(name, "disp", "L"), np.float32)[:, :, None]
    h = h - blur(np.repeat(h, 3, 2), 90)[:, :, :1]
    h = np.clip(127 + h / max(1e-3, h.std()) * 46, 0, 255)
    rels.append(np.uint8(np.concatenate([n[:, :, :2], h], 2)))
Image.fromarray(np.concatenate(cols)).save(os.path.join(OUT, "deepwood-surfaces.webp"), quality=80, method=6)
Image.fromarray(np.concatenate(rels)).save(os.path.join(OUT, "deepwood-relief.webp"), quality=80, method=6)
