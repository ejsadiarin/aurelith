"""A Sunshell (#236): a scallop lying open side down on the sand, about 24 cm.

    npm run assets:blender -- sunshell
"""
import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "lib"))
from aurelith import Model, parse_args  # noqa: E402

args = parse_args()
m = Model("sunshell", seed=11)

RIBS, RINGS, REACH = 9, 3, 0.13
SPAN = math.radians(150)
BANDS = [0xF6D9B4, 0xF2B98A, 0xF9E6CC, 0xEFA777, 0xFBEEDB]


def dome(t, u):
    """t: 0 hinge … 1 rim; u: 0 … 1 across. Ribs rise between furrows, the rim is scalloped."""
    rib = abs(math.sin(u * math.pi * RIBS))
    a = -SPAN / 2 + SPAN * u
    r = REACH * t * (1 + 0.075 * rib * t) * (1 - 0.16 * abs(2 * u - 1) ** 3)
    h = 0.062 * math.sin(math.pi * min(1, t * 0.93 + 0.07) ** 0.72) * (1 - 0.62 * abs(2 * u - 1) ** 2.4) * (0.84 + 0.16 * rib) + 0.006
    return (math.sin(a) * r, -math.cos(a) * r + REACH * 0.45, h)


cols = RIBS * 2
# One closed band per growth ring: each its own colour, as on the real thing.
for k in range(RINGS):
    t0, t1 = 0.12 + 0.88 * k / RINGS, 0.12 + 0.88 * (k + 1) / RINGS
    top = [dome(t, i / cols) for t in (t0, t1) for i in range(cols + 1)]
    low = [(x, y, 0.0) for x, y, _ in top]
    n = cols + 1
    N = 2 * n
    verts = top + low
    faces = []
    for i in range(cols):
        faces += [(i, i + 1, n + i + 1, n + i), (N + i, N + n + i, N + n + i + 1, N + i + 1), (i, N + i, N + i + 1, i + 1), (n + i, n + i + 1, N + n + i + 1, N + n + i)]
    faces += [(0, n, N + n, N), (cols, N + cols, N + n + cols, n + cols)]
    m.add(f"ring_{k}", verts, faces, BANDS[k], variation=0.0)
# The two ears at the hinge.
for s in (-1, 1):
    m.extrude(f"ear_{s}", [(0, 0), (0.036 * s, 0.006), (0.032 * s, 0.032), (0, 0.026)][:: s], 0.016, 0xF2C79E, at=(0, REACH * 0.45 - 0.018, 0.008), variation=0.03)

m.export(args.out)
if args.preview:
    m.preview(args.preview)
