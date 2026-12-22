"""Emberwick's market crate: a 0.9 m planked box with braced sides and a lid.

    npm run assets:blender -- crate

The dark core is the crate's contents; it and the lid are the collision hulls.
"""
import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "lib"))
from aurelith import PAL, Model, parse_args  # noqa: E402

args = parse_args()
m = Model("crate", seed=7)

HALF = 0.45  # outer half width
TOP = 0.84  # top of the sides; the lid sits on it
PLANK = 0.035
FACE = HALF - 0.03  # plane of the plank faces; frame timbers stand proud of it
WARM = [PAL["plank"], PAL["barkLight"], PAL["plank"], PAL["barkLight"]]

inner = 2 * (FACE - PLANK)
m.box("core", (inner, inner, TOP - 0.06), PAL["barkDeep"], at=(0, 0, TOP / 2), solid=True, variation=0.03)

for side in range(4):
    turn = side * math.pi / 2
    out = (math.sin(turn), -math.cos(turn))  # outward normal; side 0 faces -Y
    along = (math.cos(turn), math.sin(turn))

    def at(u, depth, z, out=out, along=along):
        return (along[0] * u + out[0] * depth, along[1] * u + out[1] * depth, z)

    # Three uneven horizontal boards with shadow gaps between them.
    for i, (z, h) in enumerate([(0.175, 0.235), (0.42, 0.225), (0.665, 0.235)]):
        m.box(f"plank_{side}_{i}", (2 * FACE - 0.04, PLANK, h), WARM[(side + i) % 4],
              at=at(0, FACE - PLANK / 2, z), rot=(0, 0, turn), wobble=0.005, variation=0.13, ground_shade=0.25)
    for name, z in (("foot", 0.055), ("head", TOP - 0.05)):
        m.box(f"rail_{side}_{name}", (2 * HALF - 0.18, 0.045, 0.095), PAL["bark"],
              at=at(0, HALF - 0.026, z), rot=(0, 0, turn), wobble=0.004, ground_shade=0.25)
    # A diagonal brace between the rails, leaning the same way round the box.
    span, rise = 2 * HALF - 0.2, TOP - 0.24
    m.box(f"brace_{side}", (math.hypot(span, rise) - 0.06, 0.03, 0.085), PAL["bark"],
          at=at(0, HALF - 0.03, (TOP + 0.005) / 2), rot=(0, -math.atan2(rise, span), turn), wobble=0.004)

# Corner posts with the outer edge cut off.
w, cut = 0.1, 0.03
outline = [(-w / 2, -w / 2), (w / 2, -w / 2), (w / 2, w / 2 - cut), (w / 2 - cut, w / 2), (-w / 2, w / 2)]
for i, turn in enumerate(k * math.pi / 2 for k in range(4)):
    c, s, r = math.cos(turn), math.sin(turn), HALF - w / 2 + 0.008
    m.extrude(f"post_{i}", outline, TOP, PAL["bark"], at=(c * r - s * r, s * r + c * r, TOP / 2),
              rot=(0, 0, turn), wobble=0.003, ground_shade=0.3)

# The lid: three boards, held by two battens.
for i, x in enumerate((-0.305, 0.0, 0.305)):
    m.box(f"lid_{i}", (0.29, 2 * HALF + 0.05, 0.05), WARM[i], at=(x, 0, TOP + 0.025),
          solid=True, wobble=0.006, variation=0.12)
for i, y in enumerate((-0.27, 0.27)):
    m.box(f"batten_{i}", (2 * HALF - 0.02, 0.085, 0.035), PAL["bark"], at=(0, y, TOP + 0.066), wobble=0.004)

m.export(args.out)
if args.preview:
    m.preview(args.preview)
