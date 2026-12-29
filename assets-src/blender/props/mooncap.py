"""Mooncaps (#236): three pale mushrooms with blue-white caps in one tuft, 26 cm high.

    npm run assets:blender -- mooncap

Everything with "cap" in it is what glows in the game (pale blue, lighter than the stems).
"""
import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "lib"))
from aurelith import Model, parse_args  # noqa: E402

args = parse_args()
m = Model("mooncap", seed=5)


def lathe(name, profile, color, at, lean, n=12, **kw):
    """A closed body from (radius, height) pairs, bent sideways by `lean` with its height."""
    verts, faces = [], []
    for r, z in profile:
        for i in range(n):
            a = 2 * math.pi * i / n
            verts.append((at[0] + math.cos(a) * r + lean[0] * z * z, at[1] + math.sin(a) * r + lean[1] * z * z, z))
    for k in range(len(profile) - 1):
        for i in range(n):
            j = (i + 1) % n
            faces.append((k * n + i, k * n + j, (k + 1) * n + j, (k + 1) * n + i))
    faces += [tuple(reversed(range(n))), tuple(range((len(profile) - 1) * n, len(profile) * n))]
    m.add(name, verts, faces, color, variation=0.0, **kw)


def mushroom(i, at, height, cap, lean):
    r = 0.017 + cap * 0.08
    lathe(f"stem_{i}", [(r * 1.5, 0), (r * 1.05, height * 0.2), (r * 0.82, height * 0.6), (r, height * 0.92)], 0xD9D3C4, at, lean, n=8)
    z = height * 0.84
    # Under the brim it curls in; the crown is a full bell.
    lathe(f"cap_{i}", [(cap * 0.3, z + cap * 0.1), (cap * 0.86, z - cap * 0.02), (cap, z + cap * 0.06), (cap * 0.97, z + cap * 0.26), (cap * 0.8, z + cap * 0.52), (cap * 0.5, z + cap * 0.72), (cap * 0.16, z + cap * 0.8)], 0xBFE3F2, at, lean)
    # Pale freckles, half sunk in.
    for k in range(5):
        a = k * 2.4 + i
        t = 0.45 + 0.3 * (k % 2)
        x, y = at[0] + math.cos(a) * cap * t + lean[0] * z * z, at[1] + math.sin(a) * cap * t + lean[1] * z * z
        h = z + cap * (0.8 - 0.62 * t * t)
        s = cap * (0.13 - 0.03 * (k % 3))
        verts = [(x + s, y, h), (x, y + s, h), (x - s, y, h), (x, y - s, h), (x, y, h + s * 0.7), (x, y, h - s)]
        m.add(f"cap_dot_{i}_{k}", verts, [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4), (1, 0, 5), (2, 1, 5), (3, 2, 5), (0, 3, 5)], 0xF4FBFF, variation=0.0)


mushroom(0, (0, 0), 0.2, 0.085, (0.5, -0.3))
mushroom(1, (0.085, 0.05), 0.125, 0.058, (1.6, 0.8))
mushroom(2, (-0.07, 0.055), 0.085, 0.043, (-2.6, 1.4))

m.export(args.out)
if args.preview:
    m.preview(args.preview)
