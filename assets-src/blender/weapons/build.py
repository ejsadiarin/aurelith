"""The nine weapon families as anime showpieces, and the shield and quiver worn with them, one GLB each.

  /usr/bin/node --import tsx scripts/assets/build-weapons.ts [names…]     (raw GLB → optimized → checked)
  blender -b --factory-startup -P assets-src/blender/weapons/build.py -- [names…] --out DIR [--shots DIR]

Own designs. Sizes and frames follow `src/visuals/hero/procedural/Gear.ts`, so a model can take the
procedural weapon's place in the hand.
"""
import argparse
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from mathutils import Matrix, Vector  # noqa: E402

from forge import TAU, Weapon, curve, edge_both, edge_one, lerp, ramp, ridge, slab  # noqa: E402

FLAT_Y = Matrix.Rotation(math.pi / 2, 4, "X")  # A plate's plane → across the grip (its +Y → +Z).


def both(points):
    """A line and its mirror image across the blade."""
    return points, [(-p[0], *p[1:]) for p in points]


def feather(w, root, tip, width, bow, half, section, n=9, z=0.0, hook=0.0, wedge=False):
    """A tapered, curved plume or flame from root to tip: `bow` bends it, `hook` flicks the tip."""
    r, t = Vector(root), Vector(tip)
    d = t - r
    side = Vector((-d.y, d.x)).normalized()
    a, b = [], []
    for i in range(n + 1):
        k = i / n
        mid = r + d * k + side * (bow * math.sin(math.pi * k) + hook * k**3)
        half_w = width / 2 * (math.sin(math.pi * min(1, 0.22 + k * 0.78)) ** 0.8 if k < 1 else 0)
        if wedge:
            half_w = width / 2 * (1 - k) ** 0.85
        a.append(mid + side * half_w)
        b.append(mid - side * half_w)
    return w.loft(a, b, [(0, half), (0.6, half * 0.8), (1, half * 0.12)], section, z=z)


def katana():
    """Wind and lightning: a slim sweep of steel on a dark spine, a pinwheel guard, a storm line for a hamon."""
    w = Weapon("katana", grip=0x1F6E70, accent=0x35B8AE, glow=0x2FE6CC)
    a = curve([(-0.024, 0.118), (-0.0235, 0.32), (-0.014, 0.56), (0.014, 0.78), (0.045, 0.892), (0.086, 0.952)], 6)
    b = curve([(0.018, 0.118), (0.0165, 0.32), (0.025, 0.56), (0.05, 0.78), (0.0665, 0.88), (0.086, 0.952)], 6)
    blade = w.loft(a, b, [(0, 0.0085), (0.7, 0.0072), (1, 0.0018)], [
        (0, 0, 0, "steel"), (0.21, 0, 0.64, "steel"), (0.56, 0, 0.92, "gold"), (0.61, 0, 1, "glow"), (0.66, 0, 1, "dark"), (0.88, 0, 0.92, "dark"), (1, 0, 0.4, None)])
    # The storm line: lightning running up the flat, breaking off at every step.
    line = []
    for i in range(12):
        y = 0.2 + i * 0.052
        k = (y - 0.118) / 0.834
        ax = a[min(len(a) - 1, int(k * (len(a) - 1)))].x
        line.append((ax + (0.007 if i % 2 else 0.0185), y + (0.02 if i % 2 else 0)))
    w.inlay(blade, [line], 0.0042, taper=True)
    # Wind fins breaking from the back.
    for i, (y, l) in enumerate([(0.15, 0.17), (0.205, 0.15), (0.26, 0.125)]):
        feather(w, (0.012, y), (0.05 - i * 0.004, y + l), 0.021, -0.012, 0.0056 - i * 0.0005, edge_one(0.5, "dark" if i % 2 else "ivory", "gold", "steel"), hook=-0.012)
    # Collar.
    w.lathe([(0.024, 0.103), (0.0275, 0.108), (0.0265, 0.114, "dark"), (0.0255, 0.138), (0.0262, 0.139), (0.0255, 0.145), (0.022, 0.148)], 18, "gold", sz=0.42)
    w.stud((-0.001, 0.127, 0), 0.0078, 0.0125, 0.0105, 0.004, sides=4, rim=1.35)
    # Hooks in the blade's plane: the guard keeps its shape seen flat on.
    for m, l in ((-1, 1.0), (1, 0.7)):
        out = curve([(0.016 * m, 0.088), (0.046 * m, 0.082), (0.078 * m * l, 0.104), (0.086 * m * l, 0.152)], 6)
        inn = curve([(0.016 * m, 0.108), (0.042 * m, 0.103), (0.062 * m * l, 0.117), (0.086 * m * l, 0.152)], 6)
        w.loft(out, inn, [(0, 0.008), (1, 0.0015)], [(0, 0, 0.1, "gold"), (0.4, 0, 1, "dark"), (0.85, 0, 0.8, "gold"), (1, 0, 0.1, None)])
    # A pinwheel of four curled blades across the grip.
    w.frame = Matrix.Translation((0, 0.097, 0)) @ FLAT_Y
    for k in range(4):
        spin = Matrix.Rotation(k * TAU / 4 + 0.35, 4, "Z")
        out = curve([(0.012, -0.018), (0.04, -0.026), (0.062, -0.004), (0.064, 0.026), (0.05, 0.05)], 4)
        inn = curve([(0.006, 0.016), (0.03, 0.006), (0.041, 0.014), (0.045, 0.03), (0.05, 0.05)], 4)
        hold = w.frame
        w.frame = hold @ spin
        w.loft(out, inn, [(0, 0.0055), (1, 0.002)], [(0, 0, 0.5, "gold"), (0.2, 0, 1, "dark"), (0.8, 0, 1, "gold"), (1, 0, 0.5, None)])
        w.frame = hold
    w.frame = Matrix.Identity(4)
    w.lathe([(0.018, 0.084), (0.028, 0.089), (0.03, 0.097), (0.028, 0.105), (0.02, 0.108)], 14, "gold")
    # Two-hand grip: pale rayskin under crossed cord.
    w.lathe([(0.0145, -0.2), (0.0155, -0.05), (0.0145, 0.086)], 12, "ivory", sz=0.84)
    w.wrap(-0.196, 0.082, 0.0155, 5.5, "grip", 0.0125, 0.0022, sz=0.84, steps=9)
    w.lathe([(0.0, -0.236), (0.013, -0.233), (0.019, -0.222), (0.02, -0.2), (0.0175, -0.193)], 12, "dark", sz=0.9)
    w.lathe([(0.0205, -0.208), (0.0215, -0.203), (0.0205, -0.198)], 12, "gold", sz=0.9)
    w.node = "cloth"
    w.ribbon(curve([(0.008, -0.218, 0.012), (0.036, -0.25, 0.018), (0.05, -0.3, 0.008), (0.084, -0.345, 0.012), (0.09, -0.4, 0)], 5), 0.017, "accent")
    w.ribbon(curve([(0.004, -0.22, 0.012), (0.012, -0.265, 0.02), (0.04, -0.31, 0.014), (0.042, -0.36, 0.004)], 5), 0.013, "ivory")
    w.node = "body"
    w.gem((0.004, -0.216, 0.0165), 0.008, 0.008, sides=6, squash=0.7, mat="gold")
    return w


def longsword():
    """Holy light: a blade forged round a shaft of light, under a broken halo and spread wings."""
    w = Weapon("longsword", grip=0x8A5A3C, accent=0xE9A23B, glow=0xFFD24A)
    top = 0.62
    side = curve([(0.030, 0.125), (0.049, 0.205), (0.0385, 0.33), (0.0385, top), (0.043, 0.80), (0.034, 0.915), (0.0, 1.025)], 7)
    for m in (1, -1):
        out = [(p.x * m, p.y) for p in side[:22]]
        inn = [(p[0] * m, p[1]) for p in curve([(0.0075, 0.125), (0.0095, 0.205), (0.009, 0.33), (0.0055, top)], 7)]
        w.loft(out, inn, 0.0115, [(0, 0, 0, "steel"), (0.36, 0, 0.62, "steel"), (0.68, 0, 1, "gold"), (0.82, 0, 1, "dark"), (1, 0, 0.6, None)])
    tip = side[21:]
    point = w.loft(tip, both(tip)[1], [(0, 0.0115), (0.6, 0.0095), (1, 0.0015)], [
        (0, 0, 0, "steel"), (0.155, 0, 0.62, "steel"), (0.42, 0, 1, "steel"), (0.58, 0, 1, "steel"), (0.845, 0, 0.62, "steel"), (1, 0, 0, None)])
    w.inlay(point, [[(0, top + 0.06), (0, 0.955)]], 0.0065, taper=True)
    # The shaft of light, and the clasp that closes the steel over it.
    core = [(0.0062, 0.12), (0.0075, 0.35), (0.0055, top)]
    w.loft(*both(core), 0.0075, ridge("glow"))
    w.star((0, top, 0), 0.105, 0.05, 0.026, 0.0225, "gold")
    w.stud((0, top, 0), 0.0095, 0.017, 0.0165, 0.0055, sides=4, bezel="dark")
    # Halo: a broken hoop standing on the guard, three rays a side.
    c = (0, 0.225, 0)
    for m in (1, -1):
        s, e = (-0.85, 0.95) if m > 0 else (math.pi - 0.95, math.pi + 0.85)
        w.ring(0.083, [(-0.004, -0.005), (0.004, -0.005), (0.0058, 0.0), (0.004, 0.005), (-0.004, 0.005), (-0.0058, 0)], "gold", centre=c, start=s, end=e, steps=18)
        for an, l in ((-0.42, 0.024), (0.0, 0.036), (0.42, 0.024)):
            d = Vector((m * math.cos(an), math.sin(an)))
            p = Vector((0, c[1])) + d * 0.09
            feather(w, p, p + d * l, 0.013, 0, 0.005, ridge("glow" if an == 0 else "gold"), n=3, wedge=True)
    # Wings of the guard: three plumes a side, ivory over gold.
    for m in (1, -1):
        for i, (tx, ty, wd, z) in enumerate([(0.165, 0.150, 0.03, 0.0), (0.142, 0.098, 0.028, 0.0), (0.105, 0.062, 0.024, 0.0)]):
            feather(w, (0.012 * m, 0.108 - i * 0.006), (tx * m, ty), wd, m * -0.012, 0.012 - i * 0.002,
                    [(0, 0, 0.1, "gold"), (0.24, 0, 0.8, "ivory"), (0.55, 0, 1, "ivory"), (0.8, 0, 0.8, "gold"), (1, 0, 0.1, None)], n=8, hook=m * 0.014)
    # Boss: shield plate and sun stone.
    w.star((0, 0.108, 0), 0.082, 0.056, 0.031, 0.0245, "gold")
    w.stud((0, 0.108, 0), 0.0165, 0.0165, 0.019, 0.007, sides=10, rim=1.3)
    # Grip and pommel.
    w.lathe([(0.0155, -0.09), (0.017, -0.01), (0.0155, 0.082)], 12, "grip", sz=0.88)
    w.wrap(-0.088, 0.078, 0.0165, 7, "gold", 0.003, 0.0014, sz=0.88, cross=False, steps=10)
    w.lathe([(0.014, -0.112), (0.0195, -0.105), (0.0195, -0.095), (0.0165, -0.088)], 12, "gold")
    w.ring(0.0165, [(-0.004, -0.004), (0.004, -0.004), (0.006, 0.0), (0.004, 0.004), (-0.004, 0.004), (-0.006, 0)], "gold", centre=(0, -0.129, 0), steps=18)
    w.gem((0, -0.129, 0), 0.0095, 0.0095, sides=8, squash=0.8)
    w.node = "cloth"
    w.tassel((0, -0.148, 0), 0.085, 0.0095, "accent")
    return w


def kingsword():
    """The blade of Darius Dragonheart (#276): white steel round a line of light, a slim guard whose ends are small folded wings, a white stone between them.
    The node `float` holds the white flames that lick from its edges."""
    w = Weapon("kingsword", grip=0x23222B, accent=0x8E1F32, glow=0xF2F7FF)
    side = curve([(0.034, 0.118), (0.047, 0.19), (0.040, 0.30), (0.037, 0.62), (0.040, 0.93), (0.031, 1.06), (0.0, 1.19)], 7)
    cut = 29  # from here on it runs out to the point
    for m in (1, -1):
        out = [(p.x * m, p.y) for p in side[:cut + 1]]
        inn = [(m * 0.0075, p.y) for p in side[:cut + 1]]
        w.loft(out, inn, 0.0125, [(0, 0, 0, "steel"), (0.34, 0, 0.6, "ivory"), (0.74, 0, 1, "gold"), (0.88, 0, 1, "gold"), (1, 0, 0.55, None)])
    tip = side[cut:]
    w.loft(tip, both(tip)[1], [(0, 0.0125), (0.6, 0.0095), (1, 0.0015)], [
        (0, 0, 0, "steel"), (0.155, 0, 0.6, "ivory"), (0.42, 0, 1, "ivory"), (0.58, 0, 1, "ivory"), (0.845, 0, 0.6, "steel"), (1, 0, 0, None)])
    w.loft(*both([(0.0074, 0.11), (0.0074, 0.6), (0.0072, side[cut].y + 0.004), (0.0008, side[cut].y + 0.075)]), 0.0088, ridge("glow"))
    # The guard: slim, it bends toward the blade and ends in a small folded wing (owner: no big wings here, the blade leads).
    for m in (1, -1):
        up = curve([(0.0, 0.124), (0.040 * m, 0.121), (0.080 * m, 0.130), (0.112 * m, 0.156)], 6)
        dn = curve([(0.0, 0.098), (0.040 * m, 0.103), (0.084 * m, 0.111), (0.112 * m, 0.156)], 6)
        w.loft(up, dn, [(0, 0.012), (0.6, 0.009), (1, 0.0016)], ridge("gold"))
        for (x, y), (tx, ty) in (((0.066, 0.112), (0.108, 0.128)), ((0.052, 0.109), (0.090, 0.106))):
            feather(w, (x * m, y), (tx * m, ty), 0.0105, m * -0.005, 0.0062, ridge("gold"), n=6, hook=m * 0.004)
    w.star((0, 0.112, 0), 0.066, 0.046, 0.032, 0.0245, "gold")
    w.stud((0, 0.112, 0), 0.0145, 0.022, 0.019, 0.008, sides=6, rim=1.32)
    # A grip for two hands, bound in gold; the pommel holds the second stone in three claws.
    w.lathe([(0.0150, -0.165), (0.0175, -0.06), (0.0160, 0.084)], 12, "grip", sz=0.88)
    w.wrap(-0.160, 0.078, 0.0168, 9, "gold", 0.003, 0.0014, sz=0.88, cross=False, steps=10)
    w.lathe([(0.0142, -0.190), (0.0205, -0.182), (0.0205, -0.172), (0.0165, -0.163)], 12, "gold")
    w.gem((0, -0.208, 0), 0.0145, 0.019, sides=6, squash=0.9)
    for m in (1, -1):
        feather(w, (0.014 * m, -0.182), (0.004 * m, -0.246), 0.011, m * 0.016, 0.009, ridge("gold"), n=7)
    w.node = "float"
    # Tongues that hug the edge and leave it at their tips, long and short by turns.
    for i, (m, y, tall, off_) in enumerate([(1, 0.24, 0.20, 0.030), (-1, 0.29, 0.25, 0.036), (1, 0.38, 0.27, 0.040), (-1, 0.47, 0.19, 0.026), (1, 0.57, 0.20, 0.028), (-1, 0.60, 0.27, 0.038), (1, 0.70, 0.27, 0.036),
                                            (-1, 0.80, 0.22, 0.026), (1, 0.90, 0.24, 0.024), (-1, 0.96, 0.25, 0.020)]):
        edge = lambda q: ramp([(0.1, 0.034), (0.19, 0.047), (0.3, 0.040), (0.62, 0.037), (0.93, 0.040), (1.06, 0.031), (1.19, 0.0), (1.4, 0.0)], q)
        a = curve([((edge(y) - 0.004) * m, y), ((edge(y + tall * 0.3) + off_ * 0.34) * m, y + tall * 0.3), ((edge(y + tall * 0.6) + off_ * 0.42) * m, y + tall * 0.62), ((edge(y + tall) + off_) * m, y + tall)], 6)
        b = curve([((edge(y) - 0.010) * m, y + 0.02), ((edge(y + tall * 0.3) - 0.004) * m, y + tall * 0.36), ((edge(y + tall * 0.6) + off_ * 0.10) * m, y + tall * 0.68), ((edge(y + tall) + off_) * m, y + tall)], 6)
        w.loft(a, b, [(0, 0.003), (0.4, 0.007), (1, 0.0008)], [(0, 0, 0.1, "glow"), (0.5, 0, 1, "glow"), (1, 0, 0.2, None)])
    return w


def makers_mark(w, y, r, z, half):
    """Borin's mark (#285) on both faces of a guard: an anvil under a spark, gold on a dark round."""
    anvil = [(-0.62, 0.02), (-0.30, 0.16), (0.52, 0.16), (0.52, 0.0), (0.24, -0.08), (0.17, -0.24), (0.36, -0.40), (0.36, -0.52), (-0.36, -0.52), (-0.36, -0.40), (-0.17, -0.24), (-0.22, -0.06)]
    for face in (1, -1):
        m = Matrix.Translation((0, y, 0)) @ Matrix.Rotation(face * math.pi / 2, 4, "X")
        w.lathe([(r, half * 0.6), (r * 1.02, z), (r * 0.86, z + 0.0016), (r * 0.8, z + 0.0006, "dark"), (0.0, z + 0.0006, "dark")], 24, "gold", at=m, angle=20)
        w.plate([(px * r * 1.02, y + (py - 0.08) * r * 1.02) for px, py in anvil], 0.0011, 0.0004, "gold", z=face * (z + 0.0013))
        w.star((0, y + 0.40 * r, face * (z + 0.0012)), r * 0.30, r * 0.20, r * 0.075, 0.0012, "glow")


def scaled(w, part, left, right, y0, y1, tall, across, width=0.0011):
    """Dragon scales drawn into the steel of `part`: rows of arcs, each row half a scale on from the last. `left`, `right`: x of the field's sides at a height."""
    row, y = 0, y0
    while y < y1:
        lo, hi = left(y), right(y)
        n = across if row % 2 == 0 else across - 1
        step = (hi - lo) / across
        for i in range(n):
            x0 = lo + step * (i + (0.5 if row % 2 else 0))
            pts = [(x0 + step * (0.5 - 0.5 * math.cos(math.pi * k / 4)), y + tall * 0.95 * math.sin(math.pi * k / 4)) for k in range(5)]
            w.inlay(part, [pts], width, "dark", rise=0.00035, step=0.05)
        y += tall * 0.62
        row += 1


def named_guard(w, reach, half):
    """A dragon's two wings, folded along the guard and lifted at their ends."""
    for m in (1, -1):
        up = curve([(0.0, 0.122), (0.036 * m, 0.118), (0.074 * m * reach, 0.122), (0.112 * m * reach, 0.150)], 6)
        dn = curve([(0.0, 0.094), (0.036 * m, 0.098), (0.080 * m * reach, 0.104), (0.112 * m * reach, 0.150)], 6)
        w.loft(up, dn, [(0, half), (0.6, half * 0.72), (1, 0.0016)], [(0, 0, 0.12, "gold"), (0.3, 0, 0.9, "dark"), (0.72, 0, 1, "gold"), (1, 0, 0.12, None)])
        for i, ((x, y), (tx, ty)) in enumerate((((0.058, 0.108), (0.106, 0.122)), ((0.044, 0.104), (0.090, 0.098)), ((0.030, 0.100), (0.068, 0.080)))):
            feather(w, (x * m * reach, y), (tx * m * reach, ty), 0.0115 - i * 0.001, m * -0.006, half * 0.62, [(0, 0, 0.1, "gold"), (0.5, 0, 1, "ivory" if i == 1 else "gold"), (1, 0, 0.1, None)], n=6, hook=m * 0.006)


def smithlong():
    """Borin's gift (#285), as a longsword: scales in the steel, a dark fuller that waits for a name (NAMED in src/visuals/hero/procedural/NamedBlade.ts), his mark at the guard."""
    w = Weapon("smithlong", grip=0x5A2A22, accent=0xB4472E, glow=0xFF9A4A, steel=0xA9B4C2)
    side = curve([(0.031, 0.122), (0.0465, 0.20), (0.0405, 0.33), (0.0390, 0.62), (0.0415, 0.80), (0.033, 0.915), (0.0, 1.025)], 7)
    cut, h = 22, 0.0115  # the fuller ends where the scales begin
    f = 0.0125
    for m in (1, -1):
        out = [(p.x * m, p.y) for p in side[:cut + 1]]
        inn = [(m * f, p.y) for p in side[:cut + 1]]
        w.loft(out, inn, h, [(0, 0, 0, "steel"), (0.38, 0, 0.64, "steel"), (0.80, 0, 1, "gold"), (1, 0, 0.9, None)])
    floor = [(f + 0.0006, 0.118), (f + 0.0006, side[cut].y + 0.001)]
    w.loft(*both(floor), h * 0.72, [(0, 0, 1, "dark"), (0.5, 0, 1, "dark"), (1, 0, 1, None)])
    # It begins a hair under the sides, or a dark seam runs across the blade.
    tip = [Vector((side[cut].x * 0.997, side[cut].y - 0.006))] + side[cut:]
    point = w.loft(tip, both(tip)[1], [(0, h * 0.985), (0.6, 0.0092), (1, 0.0015)], [
        (0, 0, 0, "steel"), (0.19, 0, 0.64, "steel"), (0.40, 0, 1, "steel"), (0.60, 0, 1, "steel"), (0.81, 0, 0.64, "steel"), (1, 0, 0, None)])
    half = lambda y: ramp([(p.y, p.x) for p in side], y)
    scaled(w, point, lambda y: -half(y + 0.02) * 0.60, lambda y: half(y + 0.02) * 0.60, side[cut].y + 0.012, 0.945, 0.0195, 3)
    # The clasp that ends the fuller: a small dragon's head seen from above, looking to the point.
    y = side[cut].y
    w.star((0, y, 0), 0.034, 0.030, 0.012, 0.0160, "gold")
    for m in (1, -1):
        feather(w, (0.006 * m, y - 0.004), (0.022 * m, y - 0.034), 0.008, m * 0.006, 0.0135, ridge("gold"), n=5, hook=m * -0.004)
    named_guard(w, 1.0, 0.0120)
    makers_mark(w, 0.108, 0.0225, 0.0165, 0.0125)
    w.lathe([(0.0152, -0.09), (0.0172, -0.01), (0.0155, 0.090)], 14, "grip", sz=0.88)
    w.wrap(-0.088, 0.084, 0.0162, 6, "dark", 0.0045, 0.0017, sz=0.88, steps=9)
    w.lathe([(0.0145, -0.112), (0.0205, -0.104), (0.0205, -0.095), (0.0165, -0.087)], 14, "gold")
    # A pommel like one of the rings in his beard, a coal in it.
    w.lathe([(0.0150, -0.150), (0.0205, -0.146), (0.0190, -0.141, "dark"), (0.0190, -0.121), (0.0205, -0.116), (0.0150, -0.111)], 14, "gold", sz=0.9)
    w.gem((0, -0.153, 0), 0.0115, 0.0100, sides=8, squash=0.9)
    w.node = "cloth"
    w.tassel((0, -0.162, 0), 0.075, 0.0085, "accent")
    return w


def smithkatana():
    """Borin's gift (#285), as a katana: the same steel, fuller and mark in the slim sweep of the other one."""
    w = Weapon("smithkatana", grip=0x5A2A22, accent=0xB4472E, glow=0xFF9A4A, steel=0xA9B4C2)
    a = curve([(-0.024, 0.118), (-0.0235, 0.32), (-0.014, 0.56), (0.014, 0.78), (0.045, 0.892), (0.086, 0.952)], 6)
    b = curve([(0.018, 0.118), (0.0165, 0.32), (0.025, 0.56), (0.05, 0.78), (0.0665, 0.88), (0.086, 0.952)], 6)
    blade = w.loft(a, b, [(0, 0.0085), (0.7, 0.0072), (1, 0.0018)], [
        (0, 0, 0, "steel"), (0.30, 0, 0.72, "steel"), (0.44, 0, 0.96, "gold"), (0.475, 0, 1, "dark"), (0.835, 0, 1, "gold"), (0.87, 0, 0.96, "steel"), (1, 0, 0.4, None)])
    at = lambda line, y: ramp([(p.y, p.x) for p in line], y)
    side = lambda k: (lambda y: lerp(at(a, y), at(b, y), k))
    # One row of scales between edge and fuller, from the collar toward the point.
    scaled(w, blade, side(0.13), side(0.41), 0.17, 0.86, 0.0115, 1, 0.0010)
    w.lathe([(0.024, 0.103), (0.0275, 0.108), (0.0265, 0.114, "dark"), (0.0255, 0.138), (0.0262, 0.139), (0.0255, 0.145), (0.022, 0.148)], 18, "gold", sz=0.42)
    named_guard(w, 0.72, 0.0095)
    makers_mark(w, 0.108, 0.0195, 0.0140, 0.0105)
    w.lathe([(0.018, 0.084), (0.026, 0.088), (0.026, 0.093), (0.018, 0.097)], 14, "gold")
    w.lathe([(0.0145, -0.2), (0.0155, -0.05), (0.0145, 0.086)], 12, "ivory", sz=0.84)
    w.wrap(-0.196, 0.082, 0.0155, 5.5, "grip", 0.0125, 0.0022, sz=0.84, steps=9)
    w.lathe([(0.0140, -0.234), (0.0205, -0.230), (0.0190, -0.225, "dark"), (0.0190, -0.206), (0.0205, -0.201), (0.0165, -0.195)], 14, "gold", sz=0.9)
    w.gem((0, -0.236, 0), 0.0105, 0.0090, sides=8, squash=0.9)
    w.node = "cloth"
    w.ribbon(curve([(0.008, -0.218, 0.012), (0.036, -0.25, 0.018), (0.05, -0.3, 0.008), (0.084, -0.345, 0.012), (0.09, -0.4, 0)], 5), 0.015, "accent")
    return w


def twinblades():
    """Swift wind: a wing for a blade, one clean edge and one of parted pinions."""
    w = Weapon("twinblades", grip=0x2F6B52, accent=0x7FD18A, glow=0x6FEB6A)
    a = curve([(-0.02, 0.118), (-0.031, 0.2), (-0.0225, 0.38), (-0.034, 0.64), (-0.027, 0.80), (0.012, 0.935)], 7)
    b = curve([(0.012, 0.118), (0.012, 0.2), (0.008, 0.38), (0.009, 0.64), (0.014, 0.80), (0.012, 0.935)], 7)
    blade = w.loft(a, b, [(0, 0.0095), (0.7, 0.008), (1, 0.0016)], [
        (0, 0, 0, "steel"), (0.2, 0, 0.62, "steel"), (0.66, 0, 1, "gold"), (0.73, 0, 1, "dark"), (1, 0, 0.7, None)])
    # Pinions: each lies over the next, longest near the shoulder.
    for i in range(6):
        k = i / 5
        y = lerp(0.2, 0.66, k)
        l = lerp(0.15, 0.17, math.sin(k * math.pi))
        feather(w, (0.004, y), (lerp(0.045, 0.034, k), y + l), 0.025, -0.011, 0.0068 - 0.0003 * i,
                [(0, 0, 0.3, "ivory" if i % 2 == 0 else "steel"), (0.45, 0, 1, "steel"), (1, 0, 0, None)], hook=-0.012)
    w.inlay(blade, [[(-0.006, 0.2), (-0.006, 0.42), (-0.0135, 0.46), (-0.0135, 0.7)], [(-0.0135, 0.34), (-0.006, 0.37)], [(-0.006, 0.52), (-0.0135, 0.56)]], 0.0038)
    # Down-swept guard: two crescents, the inner side longer.
    for m, s in ((-1, 1.0), (1, 0.82)):
        up = curve([(0.0, 0.128), (0.045 * m * s, 0.118), (0.082 * m * s, 0.08), (0.092 * m * s, 0.02)], 5)
        dn = curve([(0.0, 0.092), (0.036 * m * s, 0.09), (0.062 * m * s, 0.066), (0.092 * m * s, 0.02)], 5)
        w.loft(up, dn, [(0, 0.012), (0.6, 0.008), (1, 0.002)], [(0, 0, 0.2, "gold"), (0.25, 0, 0.9, "ivory"), (0.7, 0, 1, "gold"), (1, 0, 0.2, None)])
        feather(w, (0.012 * m, 0.122), (0.066 * m * s, 0.158), 0.017, m * -0.01, 0.007, ridge("gold"), hook=m * 0.012)
    w.star((0, 0.108, 0), 0.062, 0.036, 0.026, 0.0205, "dark")
    w.stud((0, 0.108, 0), 0.012, 0.022, 0.016, 0.0065, sides=4, rim=1.35)
    w.lathe([(0.0145, -0.092), (0.016, 0.0), (0.0145, 0.09)], 12, "grip", sz=0.86)
    w.wrap(-0.088, 0.084, 0.0152, 4, "ivory", 0.0035, 0.0016, sz=0.86, steps=10)
    w.lathe([(0.0, -0.152), (0.009, -0.132), (0.0185, -0.108), (0.0185, -0.1), (0.0155, -0.09)], 8, "gold", flat=True)
    w.lathe([(0.0195, -0.106), (0.021, -0.103), (0.0195, -0.1)], 12, "dark")
    w.node = "cloth"
    w.ribbon(curve([(0.004, -0.112, 0.014), (0.034, -0.135, 0.02), (0.052, -0.185, 0.006), (0.088, -0.222, 0.01), (0.1, -0.275, 0)], 5), 0.018, "accent")
    w.ribbon(curve([(0.0, -0.114, 0.014), (0.014, -0.155, 0.02), (0.044, -0.2, 0.01), (0.048, -0.245, 0.002)], 5), 0.013, "ivory")
    return w


def greataxe():
    """Fire: a burning crescent held round a loose ember, flames thrown off its back."""
    w = Weapon("greataxe", grip=0x7A3324, accent=0xC8452F, glow=0xFF7414)
    a = curve([(-0.125, 0.585), (-0.255, 0.70), (-0.338, 0.88), (-0.315, 1.04), (-0.19, 1.185)], 7)
    b = curve([(-0.125, 0.585), (-0.158, 0.72), (-0.168, 0.86), (-0.158, 1.0), (-0.19, 1.185)], 7)
    crescent = w.loft(a, b, [(0, 0.003), (0.2, 0.02), (0.8, 0.02), (1, 0.003)], [
        (0, 0, 0, "steel"), (0.15, 0, 0.62, "steel"), (0.46, 0, 0.86, "gold"), (0.52, 0, 1, "dark"), (0.88, 0, 1, "gold"), (1, 0, 0.6, None)])
    w.inlay(crescent, [
        [(-0.188, 0.74), (-0.205, 0.79), (-0.196, 0.83), (-0.224, 0.88), (-0.205, 0.93), (-0.222, 0.98), (-0.2, 1.04)],
        [(-0.196, 0.83), (-0.178, 0.85)], [(-0.205, 0.93), (-0.18, 0.92)]], 0.0095, taper=True)
    # Arms from the socket to the crescent, leaving a window round the ember.
    for lo, hi in (((0.79, 0.74), (0.70, 0.66)), ((1.0, 1.05), (1.02, 1.10))):
        p = curve([(-0.02, lo[0]), (-0.085, lo[1] + (0.005 if lo[0] > 0.9 else 0.0)), (-0.17, hi[0] + 0.05 if lo[0] < 0.9 else hi[0] - 0.02)], 5)
        q = curve([(-0.02, lo[0] + (0.06 if lo[0] > 0.9 else -0.07)), (-0.09, hi[1] + (0.0 if lo[0] > 0.9 else 0.02)), (-0.18, hi[0] if lo[0] < 0.9 else hi[0] + 0.04)], 5)
        w.loft(p, q, [(0, 0.019), (1, 0.011)], slab(0.2, "dark", "gold"))
    # Flames off the back.
    for root, tip, wd, bow, half in (((0.02, 0.95), (0.215, 1.10), 0.075, -0.03, 0.015), ((0.02, 0.88), (0.235, 0.915), 0.066, -0.026, 0.014), ((0.02, 0.81), (0.185, 0.74), 0.056, -0.02, 0.012)):
        f = feather(w, root, tip, wd, bow, half, [(0, 0, 0, "steel"), (0.26, 0, 0.7, "dark"), (0.62, 0, 1, "dark"), (0.78, 0, 0.8, "gold"), (1, 0, 0.2, None)], n=9, hook=0.05)
        r, t = Vector(root), Vector(tip)
        d = t - r
        s = Vector((-d.y, d.x)).normalized()
        w.inlay(f, [[r + d * k + s * (bow * math.sin(math.pi * k) + 0.05 * k**3) for k in (0.26, 0.38, 0.5, 0.62, 0.74, 0.84)]], 0.0085, taper=True)
    # Crown spike.
    sp = curve([(0.024, 0.985), (0.034, 1.05), (0.016, 1.12), (0.0, 1.21)], 5)
    w.loft(*both(sp), [(0, 0.017), (1, 0.002)], [(0, 0, 0, "steel"), (0.3, 0, 0.7, "steel"), (0.5, 0, 1, "steel"), (0.7, 0, 0.7, "steel"), (1, 0, 0, None)])
    # Socket.
    w.lathe([(0.028, 0.70), (0.036, 0.725), (0.033, 0.76), (0.041, 0.79), (0.041, 1.0), (0.034, 1.02), (0.028, 1.04)], 8, "dark", phase=0.5, angle=20)
    for y, r in ((0.735, 0.0385), (0.795, 0.0445), (0.995, 0.0445)):
        w.lathe([(r - 0.004, y - 0.013), (r, y - 0.008), (r, y + 0.008), (r - 0.004, y + 0.013)], 8, "gold", phase=0.5, angle=20)
    w.star((0, 0.895, 0), 0.088, 0.036, 0.033, 0.052, "gold")
    w.stud((0, 0.895, 0), 0.0175, 0.046, 0.0405, 0.01, sides=4, rim=1.3, bezel="dark")
    w.node = "float"
    w.gem((-0.105, 0.885, 0), 0.031, 0.066, sides=6, squash=0.8)
    w.gem((-0.075, 0.955, 0.004), 0.009, 0.019, sides=4, tilt=0.4)
    w.gem((-0.128, 0.955, -0.004), 0.007, 0.015, sides=4, tilt=-0.3)
    w.gem((-0.073, 0.82, 0.0), 0.008, 0.017, sides=4, tilt=-0.4)
    w.node = "body"
    # Haft.
    w.lathe([(0.0225, -0.3), (0.0225, 0.7)], 16, "dark")
    for y0, y1, t in ((-0.11, 0.11, 6), (0.33, 0.47, 4)):
        w.lathe([(0.0235, y0), (0.0255, y0 + 0.01), (0.0255, y1 - 0.01), (0.0235, y1)], 12, "grip")
        w.wrap(y0 + 0.004, y1 - 0.004, 0.0258, t, "accent", 0.009, 0.0016, cross=False, steps=10)
    for y in (-0.28, -0.13, 0.13, 0.315, 0.485, 0.69):
        w.lathe([(0.024, y - 0.017), (0.0305, y - 0.01), (0.0305, y + 0.01), (0.024, y + 0.017)], 10, "gold", angle=20)
    w.wrap(0.15, 0.295, 0.0226, 1, "glow", 0.0055, 0.0014, steps=16)
    w.wrap(0.51, 0.665, 0.0226, 1, "glow", 0.0055, 0.0014, steps=16)
    w.lathe([(0.0, -0.395), (0.012, -0.365), (0.032, -0.33), (0.027, -0.295)], 6, "steel", flat=True)
    w.node = "cloth"
    w.tassel((0.03, 0.70, 0.0), 0.17, 0.0175, "accent", direction=(0.18, -1, 0))
    return w


def spear():
    """Water, ice and lightning: a breaking wave for a head, its crest frozen into loose crystal."""
    w = Weapon("spear", grip=0x2A5C86, accent=0x3F9BD8, glow=0x38C4FF)
    # Long leaf, split by a channel of light.
    e = curve([(0.016, 1.16), (0.032, 1.215), (0.057, 1.295), (0.039, 1.42), (0.0, 1.57)], 7)
    leaf = w.loft(*both(e), [(0, 0.018), (0.7, 0.013), (1, 0.002)], [
        (0, 0, 0, "steel"), (0.13, 0, 0.6, "steel"), (0.36, 0, 1, "gold"), (0.4, 0, 1, "dark"), (0.6, 0, 1, "gold"), (0.64, 0, 1, "steel"), (0.87, 0, 0.6, "steel"), (1, 0, 0, None)])
    w.inlay(leaf, [[(0, 1.225), (0, 1.52)]], 0.0085, taper=True)
    w.inlay(leaf, [[(0, 1.29), (0.009, 1.305), (0.009, 1.35)], [(0, 1.29), (-0.009, 1.305), (-0.009, 1.35)]], 0.0036)
    # The wave: a great crest on the knuckle side, a lesser one behind.
    for m, s in ((-1, 1.25), (1, 0.92)):
        y0 = 1.13
        out = curve([(0.014 * m, y0 - 0.02), (0.075 * m * s, y0 - 0.005), (0.128 * m * s, y0 + 0.07 * s), (0.132 * m * s, y0 + 0.165 * s), (0.083 * m * s, y0 + 0.245 * s)], 6)
        inn = curve([(0.014 * m, y0 + 0.045), (0.05 * m * s, y0 + 0.045), (0.086 * m * s, y0 + 0.09 * s), (0.101 * m * s, y0 + 0.16 * s), (0.083 * m * s, y0 + 0.245 * s)], 6)
        w.loft(out, inn, [(0, 0.018), (0.7, 0.011), (1, 0.0015)], [
            (0, 0, 0, "steel"), (0.17, 0, 0.62, "steel"), (0.5, 0, 0.95, "gold"), (0.57, 0, 1, "glow"), (0.66, 0, 1, "ivory"), (0.92, 0, 0.8, "ivory"), (1, 0, 0.3, None)])
        feather(w, (0.05 * m * s, y0 + 0.0), (0.118 * m * s, y0 - 0.052 * s), 0.024 * s, m * 0.014, 0.007, ridge("steel"), hook=m * -0.02)
    # Collar and socket.
    w.lathe([(0.019, 1.055), (0.026, 1.065), (0.021, 1.085), (0.022, 1.10), (0.031, 1.125), (0.024, 1.16), (0.018, 1.185)], 10, "gold", angle=25)
    w.star((0, 1.135, 0), 0.066, 0.042, 0.03, 0.037, "gold")
    w.stud((0, 1.135, 0), 0.0125, 0.027, 0.0275, 0.0075, sides=4, rim=1.35, bezel="dark")
    w.node = "float"
    for x, y, r, l, t in ((-0.083, 1.285, 0.0135, 0.036, 0.2), (0.075, 1.25, 0.0095, 0.026, -0.25), (-0.078, 1.45, 0.0085, 0.024, -0.35), (0.075, 1.385, 0.008, 0.022, 0.3)):
        w.gem((x, y, 0), r, l, l * 0.8, sides=5, tilt=t)
    w.node = "body"
    # Shaft.
    w.lathe([(0.0175, -0.62), (0.0172, 0.47)], 16, "dark")
    w.lathe([(0.0172, 0.47), (0.0165, 1.06)], 16, "ivory")
    for y0, y1, t in ((-0.1, 0.1, 6), (0.3, 0.46, 5)):
        w.lathe([(0.018, y0), (0.0192, y0 + 0.008), (0.0192, y1 - 0.008), (0.018, y1)], 12, "grip")
        w.wrap(y0 + 0.004, y1 - 0.004, 0.0194, t, "ivory", 0.0035, 0.0013, steps=9)
    for y in (-0.6, -0.11, 0.11, 0.29, 0.47):
        w.lathe([(0.0185, y - 0.014), (0.0235, y - 0.008), (0.0235, y + 0.008), (0.0185, y + 0.014)], 10, "gold", angle=20)
    w.wrap(0.5, 1.03, 0.0169, 3, "accent", 0.009, 0.0012, cross=False, steps=16)
    w.wrap(0.53, 1.03, 0.0169, 2.8, "gold", 0.003, 0.0014, cross=False, steps=16)
    w.wrap(-0.57, -0.14, 0.0174, 2.4, "glow", 0.0045, 0.0012, cross=False, steps=16)
    # Butt: a small frozen drop.
    w.lathe([(0.0, -0.735), (0.01, -0.70), (0.0235, -0.655), (0.0195, -0.625)], 6, "steel", flat=True)
    w.node = "cloth"
    for m, l in ((-1, 0.17), (1, 0.14)):
        w.tassel((0.022 * m, 1.062, 0), l, 0.0165, "accent" if m < 0 else "ivory", direction=(0.16 * m, -1, 0))
    return w


def staff():
    """Solar and arcane: a rayed crescent sun, an astrolabe hoop and a hanging star of amber."""
    w = Weapon("staff", grip=0x9A5B34, accent=0xE8683C, glow=0xFFA51F)
    c = Vector((0, 1.13))
    # Crescent sun, open at the top.
    out, inn = [], []
    n = 40
    for i in range(n + 1):
        k = i / n
        an = lerp(math.radians(68), math.radians(-248), k)
        fat = math.sin(math.pi * k)
        out.append(c + Vector((math.cos(an), math.sin(an))) * 0.119)
        inn.append(c + Vector((math.cos(an), math.sin(an))) * (0.119 - 0.004 - 0.034 * fat))
    w.loft(out, inn, [(0, 0.002), (0.15, 0.0115), (0.85, 0.0115), (1, 0.002)], [
        (0, 0, 0.2, "gold"), (0.26, 0, 1, "gold"), (0.42, 0, 0.7, "glow"), (0.5, 0, 0.7, "ivory"), (0.86, 0, 0.8, "gold"), (1, 0, 0.2, None)])
    # Rays, long and short.
    for i, deg in enumerate((-218, -192, -166, -140, -114, -66, -40, -14, 12, 38)):
        d = Vector((math.cos(math.radians(deg)), math.sin(math.radians(deg))))
        l = 0.05 if i % 2 == 0 else 0.028
        feather(w, c + d * 0.114, c + d * (0.119 + l), 0.026 if i % 2 == 0 else 0.018, 0.0, 0.0085, ridge("gold" if i % 2 == 0 else "ivory"), n=3, wedge=True)
    w.node = "float"
    # Astrolabe hoop and the star.
    hoop = Matrix.Translation((0, c.y, 0)) @ Matrix.Rotation(math.radians(62), 4, "X") @ Matrix.Rotation(math.radians(18), 4, "Y")
    w.frame = hoop
    w.ring(0.066, [(-0.0055, -0.002), (0.0055, -0.002), (0.0055, 0.002), (-0.0055, 0.002)], "gold", steps=40)
    for k in range(4):
        an = k * TAU / 4 + 0.4
        w.gem((math.cos(an) * 0.067, math.sin(an) * 0.067, 0), 0.006, 0.01, sides=4, tilt=an)
    w.frame = Matrix.Identity(4)
    w.gem((0, c.y, 0), 0.03, 0.064, 0.056, sides=6)
    w.node = "body"
    # Lotus collar.
    for k in range(6):
        w.frame = Matrix.Rotation(k * TAU / 6 + TAU / 12, 4, "Y")
        p = curve([(0.013, 0.955), (0.03, 0.985), (0.034, 1.02), (0.047, 1.045)], 4)
        q = curve([(0.006, 0.955), (0.019, 0.985), (0.026, 1.02), (0.047, 1.045)], 4)
        w.loft(p, q, [(0, 0.004), (0.4, 0.012), (1, 0.001)], slab(0.25, "ivory", "gold"))
    w.frame = Matrix.Identity(4)
    w.lathe([(0.0165, 0.925), (0.024, 0.935), (0.019, 0.955), (0.017, 0.985), (0.012, 1.01), (0.009, 1.035)], 12, "gold", angle=25)
    # Shaft: ivory above, dark below, gold vine.
    w.lathe([(0.0145, 0.12), (0.0135, 0.93)], 16, "ivory")
    w.lathe([(0.0165, -0.60), (0.0155, -0.1)], 16, "dark")
    w.lathe([(0.016, -0.1), (0.0172, -0.09), (0.0172, 0.1), (0.016, 0.11)], 12, "grip")
    w.wrap(-0.094, 0.104, 0.0174, 6, "gold", 0.0032, 0.0013, cross=False, steps=10)
    w.wrap(0.15, 0.91, 0.0143, 3.5, "gold", 0.0055, 0.0014, cross=False, steps=18)
    w.wrap(-0.56, -0.13, 0.0162, 2, "glow", 0.005, 0.0012, cross=False, steps=18)
    for y, r in ((-0.6, 0.021), (-0.112, 0.0205), (0.125, 0.0215), (0.52, 0.0185)):
        w.lathe([(r - 0.005, y - 0.016), (r, y - 0.009), (r, y + 0.009), (r - 0.005, y + 0.016)], 10, "gold", angle=20)
    w.lathe([(0.0, -0.65), (0.012, -0.632), (0.018, -0.612), (0.016, -0.6)], 8, "gold", flat=True)
    w.node = "cloth"
    for m, l in ((-1, 1.0), (1, 0.8)):
        w.ribbon(curve([(0.014 * m, 0.945, 0.008), (0.045 * m, 0.92, 0.016), (0.052 * m, 0.86 * 1, 0.006), (0.076 * m, 0.945 - 0.16 * l, 0.012), (0.07 * m, 0.945 - 0.25 * l, 0)], 5), 0.017, "accent")
    return w


def wand():
    """Arcane starlight: a moon that holds a star, on a winged ivory stem."""
    w = Weapon("wand", grip=0xB85C78, accent=0xF29DB4, glow=0xFF7FC0)
    c = Vector((0, 0.468))
    out, inn = [], []
    n = 36
    for i in range(n + 1):
        k = i / n
        an = lerp(math.radians(60), math.radians(-222), k)
        out.append(c + Vector((math.cos(an), math.sin(an))) * 0.062)
        a2 = lerp(math.radians(60), math.radians(-222), k)
        inn.append(c + Vector((math.cos(a2), math.sin(a2))) * (0.062 - 0.024 * math.sin(math.pi * k) ** 0.8))
    w.loft(out, inn, [(0, 0.0015), (0.25, 0.008), (0.75, 0.008), (1, 0.0015)], [
        (0, 0, 0.1, "gold"), (0.28, 0, 0.85, "ivory"), (0.56, 0, 0.95, "glow"), (0.68, 0, 1, "gold"), (1, 0, 0.2, None)])
    # Beads of light under the moon.
    for k in range(5):
        an = math.radians(-90 + (k - 2) * 27)
        w.gem((math.cos(an) * 0.069, c.y + math.sin(an) * 0.069, 0), 0.0034, 0.0075, sides=4, tilt=an + math.pi / 2, mat="glow" if k % 2 == 0 else "gold")
    w.node = "float"
    w.star((c.x, c.y + 0.004, 0), 0.056, 0.036, 0.0115, 0.0145, "glow")
    w.star((0.056, 0.545, 0), 0.017, 0.012, 0.004, 0.005, "gold")
    w.star((-0.068, 0.535, 0.004), 0.012, 0.009, 0.003, 0.004, "glow")
    w.node = "body"
    # Wings under the moon.
    for m in (1, -1):
        for i, (tx, ty, wd) in enumerate(((0.088, 0.43, 0.02), (0.075, 0.392, 0.018), (0.052, 0.362, 0.015))):
            feather(w, (0.006 * m, 0.385 - i * 0.011), (tx * m, ty), wd, m * -0.012, 0.0062 - i * 0.001,
                    [(0, 0, 0.1, "gold"), (0.3, 0, 0.9, "ivory"), (0.85, 0, 0.8, "ivory"), (1, 0, 0.1, None)], hook=m * 0.012)
    w.lathe([(0.0105, 0.345), (0.017, 0.355), (0.013, 0.372), (0.0145, 0.385), (0.008, 0.402), (0.005, 0.415)], 12, "gold", angle=25)
    w.star((0, 0.378, 0), 0.036, 0.022, 0.0165, 0.017, "gold")
    w.stud((0, 0.378, 0), 0.0068, 0.0135, 0.0142, 0.004, sides=4)
    # Stem and grip.
    w.lathe([(0.0145, 0.09), (0.0105, 0.13), (0.0088, 0.24), (0.0105, 0.35)], 12, "ivory")
    w.wrap(0.125, 0.335, lambda t: 0.0101 - 0.0012 * math.sin(math.pi * t), 2.2, "gold", 0.0032, 0.0012, cross=False, steps=14)
    w.lathe([(0.0145, -0.08), (0.0168, -0.04), (0.0155, 0.02), (0.0165, 0.075)], 12, "grip")
    w.wrap(-0.076, 0.072, 0.0164, 4, "gold", 0.0026, 0.0014, steps=10)
    w.lathe([(0.0155, 0.07), (0.022, 0.08), (0.0165, 0.092), (0.018, 0.1), (0.0125, 0.108)], 12, "gold", angle=25)
    w.lathe([(0.0115, -0.104), (0.0195, -0.094), (0.0195, -0.086), (0.0145, -0.076)], 12, "gold", angle=25)
    w.gem((0, -0.113, 0), 0.0115, 0.015, 0.018, sides=6)
    w.node = "cloth"
    w.ribbon(curve([(0.008, 0.352, 0.01), (0.032, 0.335, 0.014), (0.04, 0.29, 0.004), (0.06, 0.255, 0.008), (0.058, 0.21, 0)], 5), 0.013, "accent")
    w.ribbon(curve([(-0.008, 0.352, 0.01), (-0.026, 0.33, 0.014), (-0.031, 0.295, 0.004), (-0.046, 0.268, 0.004)], 5), 0.011, "accent")
    return w


def runehands():
    """Void and gravity: a bladed cuff, a plate over the hand's back and a black star in a broken orbit.

    The hand's frame (`buildRuneBand`, along = 1): fingers toward +X, +Z out of the palm, wrist at x = -0.07.
    """
    w = Weapon("runehands", grip=0x4A4350, accent=0x8E6BC9, glow=0x9A5CFF)
    zc = -0.028
    turn = Matrix.Translation((0, 0, zc)) @ Matrix.Rotation(-math.pi / 2, 4, "Z")  # Lathe's Y → +X.
    # Cuff.
    w.frame = turn
    outer = [(0.047, -0.205, "gold"), (0.0535, -0.2, "gold"), (0.0525, -0.19, "dark"), (0.0475, -0.13, "dark"), (0.0455, -0.09, "gold"), (0.0495, -0.084, "gold"), (0.0495, -0.072, "gold"), (0.044, -0.066, "dark"),
             (0.039, -0.07, "dark"), (0.041, -0.13, "dark"), (0.047, -0.205, "dark")]
    cuff = [[(math.cos(k / 24 * TAU) * r, y, math.sin(k / 24 * TAU) * r) for r, y, _ in outer[:-1]] for k in range(24)]
    names = [m for *_, m in outer[:-1]]
    w.rings(cuff, names, closed=True, angle=28)
    for y in (-0.178, -0.115):
        rr = lerp(0.0525, 0.0475, (y + 0.19) / 0.06) if y < -0.13 else 0.0469
        w.ring(rr, [(-0.0016, -0.001), (0.0016, -0.001), (0, 0.0012)], "glow", centre=(0, y, 0), axis="y", steps=32)
    # Four overlapping plates flaring off the cuff.
    for k in range(5):
        w.frame = turn @ Matrix.Rotation(math.radians(90 + (k - 2) * 46), 4, "Y")
        spread = 1.0 - abs(k - 2) * 0.14
        rings = []
        for i in range(9):
            t = i / 8
            half = (0.021 * math.sin(math.pi * min(1, 0.3 + t * 0.7)) ** 0.7 if i < 8 else 0.0) * spread
            r = 0.0505 + 0.05 * t**1.7 * spread
            y = lerp(-0.092, -0.24 * (0.55 + 0.45 * spread), t)
            th = lerp(0.0035, 0.0012, t)
            rings.append([(r, y, -half), (r + th * 1.6, y, -half * 0.62), (r + th * 2.4, y, 0), (r + th * 1.6, y, half * 0.62), (r, y, half), (r - th, y, 0)])
        w.rings(rings, ["gold", "ivory", "ivory", "gold", "dark", "dark"], angle=25)
    # Back-of-hand plate: chevron, knuckle points.
    w.frame = Matrix.Translation((0, 0, -0.056)) @ Matrix.Rotation(-math.pi / 2, 4, "Z")
    e = curve([(0.027, -0.094), (0.0405, -0.04), (0.043, 0.004), (0.026, 0.028), (0.0, 0.052)], 5)
    hand = w.loft(*both(e), [(0, 0.006), (0.7, 0.007), (1, 0.002)], [(0, 0, 0.3, "gold"), (0.1, 0, 0.8, "ivory"), (0.3, 0, 1, "dark"), (0.7, 0, 1, "ivory"), (0.9, 0, 0.8, "gold"), (1, 0, 0.3, None)])
    w.inlay(hand, [[(0.012, -0.05), (0.026, -0.03), (0.026, 0.005), (0.012, 0.024)], [(-0.012, -0.05), (-0.026, -0.03), (-0.026, 0.005), (-0.012, 0.024)]], 0.0026, sides=(-1,))
    for x, l in ((-0.03, 0.03), (-0.0105, 0.04), (0.0105, 0.04), (0.03, 0.03)):
        feather(w, (x, 0.022), (x * 1.15, 0.034 + l), 0.0165, 0, 0.0055, ridge("gold", "dark"), n=5, z=0.004)
    # A dark star and its burning rim, set in gold.
    w.frame = Matrix.Translation((-0.016, 0, -0.064)) @ Matrix.Rotation(-math.pi / 2, 4, "Z")
    w.ring(0.0235, [(-0.005, -0.0035), (0.005, -0.0035), (0.005, 0.0035), (-0.005, 0.0035)], "gold", steps=28)
    w.lathe([(0.0, -0.002), (0.0215, -0.002), (0.0215, 0.003), (0, 0.003)], 20, "glow", at=FLAT_Y)
    w.node = "float"
    w.frame = w.frame @ Matrix.Translation((0, 0, -0.022))
    w.lathe([(math.sin(k / 8 * math.pi) * 0.0135, -math.cos(k / 8 * math.pi) * 0.0135) for k in range(9)], 16, "dark")
    w.frame = w.frame @ Matrix.Rotation(math.radians(20), 4, "X")
    w.ring(0.0205, [(-0.0008, -0.0042), (0.0008, -0.0042), (0.0008, 0.0042), (-0.0008, 0.0042)], "glow", steps=28)
    # The broken orbit round the wrist.
    w.frame = turn @ Matrix.Translation((0, -0.098, 0)) @ Matrix.Rotation(math.radians(10), 4, "X")
    sec = [(-0.0095, -0.0026), (0.0095, -0.0026), (0.006, 0.0034), (-0.006, 0.0034)]
    for s in range(3):
        a0 = s * TAU / 3 + 0.12
        w.ring(0.099, sec, ["dark", "gold", "dark", "gold"], axis="y", start=a0, end=a0 + TAU / 3 - 0.24, steps=16, scale=[(0, 0.35), (0.12, 1), (0.88, 1), (1, 0.35)])
        w.ring(0.1026, [(-0.0022, -0.001), (0.0022, -0.001), (0, 0.0014)], "glow", axis="y", start=a0 + 0.2, end=a0 + TAU / 3 - 0.44, steps=14)
        hold = w.frame
        w.frame = hold @ Matrix.Rotation(-s * TAU / 3, 4, "Y") @ Matrix.Translation((0.101, 0, 0))
        w.gem((0, 0, 0), 0.0095, 0.03, sides=4)
        w.frame = hold
    # The palm's sigil.
    w.frame = Matrix.Translation((0, 0, 0.02))
    w.ring(0.036, [(-0.0014, -0.0016), (0.0014, -0.0016), (0.0014, 0.0016), (-0.0014, 0.0016)], "glow", steps=28)
    w.star((0, 0, 0), 0.03, 0.03, 0.007, 0.003, "glow")
    return w


def bow():
    """Plain and noble: pale recurve limbs over a dark core, gold leaf, one small stone."""
    w = Weapon("bow", grip=0x5B4632, accent=0x4F7D5A, glow=0xFFD970)
    # Built in the bow's own plane: local x runs toward the string (game -Z), y along the limbs.
    w.frame = Matrix(((0, 0, 1, 0), (0, 1, 0, 0), (-1, 0, 0, 0), (0, 0, 0, 1)))

    spine = curve([(0.0, 0.0), (0.012, 0.2), (0.047, 0.4), (0.088, 0.53), (0.146, 0.62), (0.202, 0.68)], 8)

    for m in (1, -1):
        hold = w.frame
        w.frame = hold @ Matrix.Diagonal((1, m, 1, 1))
        mid = spine[3:]
        last = len(mid) - 1
        nrm = []
        for i in range(len(mid)):
            d = (mid[min(i + 1, last)] - mid[max(i - 1, 0)]).normalized()
            nrm.append(Vector((d.y, -d.x)))
        wide = [lerp(0.044, 0.014, (k / last) ** 0.9) * min(1, 0.4 + k * 0.2) for k in range(len(mid))]
        a = [p - q * h * 0.6 for p, q, h in zip(mid, nrm, wide)]
        b = [p + q * h * 0.4 for p, q, h in zip(mid, nrm, wide)]
        w.loft(a, b, [(0, 0.0145), (1, 0.007)], [(0, 0, 0.4, "ivory"), (0.2, 0, 0.85, "ivory"), (0.56, 0, 1, "gold"), (0.64, 0, 0.8, "dark"), (0.88, 0, 0.8, "dark"), (1, 0, 0.4, None)])
        # A free blade springing forward off the riser.
        p = curve([(-0.006, 0.065), (-0.047, 0.13), (-0.05, 0.225), (-0.008, 0.37)], 8)
        q = curve([(0.004, 0.085), (-0.018, 0.145), (-0.026, 0.225), (-0.008, 0.37)], 8)
        w.loft(p, q, [(0, 0.013), (0.6, 0.009), (1, 0.001)], [(0, 0, 0.1, "gold"), (0.28, 0, 0.8, "ivory"), (0.75, 0, 1, "gold"), (1, 0, 0.2, None)])
        # Gold leaves binding the limb.
        for i, l in ((14, 0.1), (24, 0.075)):
            d = Vector((-nrm[i].y, nrm[i].x))
            feather(w, a[i] - d * 0.01 + nrm[i] * 0.004, a[i] + d * l - nrm[i] * 0.012, 0.02, 0.006, 0.0105, ridge("gold"), n=7, hook=0.012)
            path = Matrix.Translation((mid[i].x, mid[i].y, 0)) @ Matrix.Rotation(math.atan2(d.y, d.x) - math.pi / 2, 4, "Z")
            h = wide[i]
            w.lathe([(h * 0.62, -0.009), (h * 0.7, -0.005), (h * 0.7, 0.005), (h * 0.62, 0.009)], 8, "gold", sz=0.95, at=path, phase=0.5, angle=20)
        # Tip: a hook that turns forward past the nock.
        t = mid[-1]
        tip_a = curve([(t.x - 0.022, t.y - 0.035), (t.x - 0.006, t.y + 0.004), (t.x - 0.012, t.y + 0.028), (t.x - 0.04, t.y + 0.046)], 5)
        tip_b = curve([(t.x + 0.0, t.y - 0.035), (t.x + 0.0125, t.y + 0.002), (t.x + 0.004, t.y + 0.036), (t.x - 0.04, t.y + 0.046)], 5)
        w.loft(tip_a, tip_b, [(0, 0.009), (1, 0.002)], slab(0.25, "gold"))
        w.frame = hold
    # Riser and grip.
    p = curve([(-0.012, -0.12), (-0.021, -0.075), (-0.013, 0.0), (-0.021, 0.075), (-0.012, 0.12)], 5)
    q = curve([(0.02, -0.12), (0.023, -0.075), (0.013, 0.0), (0.023, 0.075), (0.02, 0.12)], 5)
    w.loft(p, q, [(0, 0.014), (0.18, 0.0175), (0.3, 0.012), (0.7, 0.012), (0.82, 0.0175), (1, 0.014)], slab(0.28, "dark"))
    w.lathe([(0.018, -0.056), (0.0205, -0.05), (0.02, 0.0), (0.0205, 0.05), (0.018, 0.056)], 12, "grip", sz=0.9)
    w.wrap(-0.05, 0.05, 0.0203, 5, "accent", 0.007, 0.0014, sz=0.9, cross=False, steps=10)
    for y in (-0.062, 0.062):
        w.lathe([(0.024, y - 0.01), (0.0295, y - 0.005), (0.0295, y + 0.005), (0.024, y + 0.01)], 16, "gold", sz=0.92)
    for y in (-0.095, 0.095):
        m = 1 if y > 0 else -1
        # Gold leaves close the joint of riser, limb and fin.
        feather(w, (0.0, 0.058 * m), (0.02, 0.215 * m), 0.052, -0.006 * m, 0.0215, ridge("gold"), n=9)
        w.stud((0.0025, 0.098 * m, 0), 0.0095, 0.021, 0.0175, 0.005, sides=4, rim=1.25, bezel="dark")
    w.node = "string"
    n = spine[-1]
    w.sweep([(n.x, -n.y, 0), (n.x, n.y, 0)], [(0.0013, 0), (0, 0.0013), (-0.0013, 0), (0, -0.0013)], "glow")
    return w


def shield():
    """The longsword's partner: a domed face of dark metal, ivory wings and a gold sun, rayed at the four quarters."""
    w = Weapon("shield", grip=0x8A5A3C, accent=0xE9A23B, glow=0xFFD24A)
    dome = [(0.0, 0.036), (0.12, 0.03), (0.2, 0.017), (0.256, 0.004), (0.3, 0.004)]

    def lay(root, tip, width, bow, half, section, lift=0.003, hook=0.0, n=9, wedge=False):
        """A plume lying on the dome."""
        at = [(k, ramp(dome, (Vector(root).lerp(Vector(tip), k)).length) + lift) for k in (0, 0.25, 0.5, 0.75, 1)]
        return feather(w, root, tip, width, bow, half, section, n=n, z=at, hook=hook, wedge=wedge)

    # The dish: dark, with a gold rim standing proud of it.
    w.lathe([(0.0, -0.004), (0.14, -0.009), (0.235, -0.019), (0.268, -0.025, "gold"), (0.291, -0.024, "gold"), (0.303, -0.01, "gold"), (0.299, 0.007, "gold"),
             (0.284, 0.018, "gold"), (0.264, 0.014, "gold"), (0.254, 0.004), (0.2, 0.017), (0.12, 0.03), (0.0, 0.036)], 56, "dark", at=FLAT_Y, angle=28)
    w.ring(0.246, [(-0.0022, -0.001), (0.0022, -0.001), (0, 0.0024)], "ivory", centre=(0, 0, ramp(dome, 0.246)), steps=56)
    # Wings: three plumes a side, sweeping up.
    ivory = [(0, 0, 0.1, "gold"), (0.22, 0, 0.8, "ivory"), (0.55, 0, 1, "ivory"), (0.82, 0, 0.8, "gold"), (1, 0, 0.1, None)]
    for m in (1, -1):
        for i, (tx, ty, wd) in enumerate(((0.15, 0.19, 0.064), (0.215, 0.095, 0.058), (0.222, -0.012, 0.048))):
            lay((0.018 * m, 0.03 - i * 0.028), (tx * m, ty), wd, m * -0.024, 0.0075 - i * 0.0008, ivory, lift=0.006 - i * 0.0012, hook=m * 0.022)
        # Small gold blades under them.
        lay((0.028 * m, -0.045), (0.14 * m, -0.165), 0.042, m * 0.014, 0.007, ridge("gold"), lift=0.002)
        lay((0.022 * m, -0.062), (0.072 * m, -0.19), 0.028, m * 0.007, 0.006, ridge("steel"), lift=0.001)
    # The tail: one long ivory point, a thread of light down it.
    tail = lay((0.0, -0.035), (0.0, -0.238), 0.082, 0.0, 0.01, [(0, 0, 0.1, "gold"), (0.2, 0, 0.8, "ivory"), (0.5, 0, 1, "ivory"), (0.8, 0, 0.8, "gold"), (1, 0, 0.1, None)], lift=0.006, n=11)
    w.inlay(tail, [[(0, -0.085), (0, -0.205)]], 0.0075, taper=True, sides=(1,))
    # The crown of rays.
    lay((0.0, 0.07), (0.0, 0.243), 0.036, 0.0, 0.0085, ridge("gold"), lift=0.006, wedge=True, n=5)
    for m in (1, -1):
        lay((0.03 * m, 0.072), (0.074 * m, 0.212), 0.024, 0.0, 0.0065, ridge("gold"), lift=0.005, wedge=True, n=4)
    # A broken halo, burning low.
    for start, end, mat in ((206, 252, "gold"), (288, 334, "gold"), (63, 79, "glow"), (101, 117, "glow")):
        w.ring(0.205, [(-0.0042, -0.002), (0.0042, -0.002), (0.002, 0.0055), (-0.002, 0.0055)], mat, centre=(0, 0, ramp(dome, 0.205) + 0.001),
               start=math.radians(start), end=math.radians(end), steps=10)
    # The sun stone.
    w.star((0, 0, 0.042), 0.112, 0.082, 0.04, 0.019, "gold")
    w.lathe([(0.05, 0.036), (0.048, 0.058), (0.038, 0.064)], 12, "dark", at=FLAT_Y, angle=20)
    w.lathe([(0.043, 0.052), (0.042, 0.066), (0.035, 0.068)], 12, "gold", at=FLAT_Y, angle=20)
    w.lathe([(0.034, 0.06), (0.03, 0.074), (0.018, 0.085), (0.0, 0.09)], 10, "glow", at=FLAT_Y, flat=True)
    # Points at the quarters, the lowest longest; small stones between.
    for deg, reach, wd in ((90, 0.372, 0.066), (0, 0.352, 0.052), (180, 0.352, 0.052), (270, 0.41, 0.07)):
        d = Vector((math.cos(math.radians(deg)), math.sin(math.radians(deg))))
        s = Vector((-d.y, d.x))
        feather(w, d * 0.27, d * reach, wd, 0, 0.014, ridge("gold"), n=4, wedge=True)
        feather(w, d * 0.282, d * (reach - 0.028), wd * 0.36, 0, 0.017, ridge("ivory"), n=3, wedge=True)
        for m in (1, -1):
            feather(w, d * 0.281 + s * (m * 0.02), d * 0.325 + s * (m * 0.062), 0.022, m * -0.006, 0.008, ridge("gold"), n=4, hook=m * 0.008)
    for deg in (45, 135, 225, 315):
        x, y = math.cos(math.radians(deg)) * 0.278, math.sin(math.radians(deg)) * 0.278
        w.lathe([(0.02, 0.008), (0.018, 0.022), (0.013, 0.024)], 8, "dark", at=Matrix.Translation((x, y, 0)) @ FLAT_Y, angle=20)
        w.gem((x, y, 0.024), 0.011, 0.011, sides=6, squash=0.8)
    # Behind: a gold ring, an ivory boss, the arm strap and the grip.
    w.ring(0.175, [(-0.006, -0.003), (0.006, -0.003), (0.003, 0.004), (-0.003, 0.004)], "gold", centre=(0, 0, -0.013), steps=40)
    w.lathe([(0.0, -0.022), (0.05, -0.016), (0.072, -0.006), (0.07, 0.0)], 20, "ivory", at=FLAT_Y, angle=25)
    w.ring(0.072, [(-0.004, -0.004), (0.004, -0.004), (0.004, 0.003), (-0.004, 0.003)], "gold", centre=(0, 0, -0.011), steps=24)
    for y, reach, wide in ((-0.115, 0.095, 0.03), (0.11, 0.115, 0.048)):
        w.sweep([(-reach, y, -0.012), (-reach * 0.7, y, -0.044), (0, y, -0.05), (reach * 0.7, y, -0.044), (reach, y, -0.012)],
                [(-wide / 2, -0.004), (wide / 2, -0.004), (wide / 2, 0.004), (-wide / 2, 0.004)], "grip", normals=(0, 0, -1))
        for m in (1, -1):
            w.lathe([(wide * 0.55, -0.02), (wide * 0.5, -0.006)], 8, "gold", at=Matrix.Translation((m * reach, y, 0)) @ FLAT_Y, angle=20)
    return w


def quiver():
    """The bow's partner: dark hide bound in gold, an ivory leaf down its back, pale arrows."""
    w = Weapon("quiver", grip=0x5B4632, accent=0x4F7D5A, glow=0xFFD970)
    flat = 0.82
    wall = [(-0.26, 0.05), (-0.1, 0.055), (0.08, 0.062), (0.245, 0.069)]
    w.lathe([(0.052, -0.245), (0.056, -0.1), (0.063, 0.08), (0.07, 0.25), (0.06, 0.25), (0.052, 0.2), (0.0, 0.2)], 28, "dark", sz=flat, angle=30)
    # Foot and mouth.
    w.lathe([(0.0, -0.322), (0.012, -0.312), (0.03, -0.29), (0.052, -0.272), (0.059, -0.255), (0.057, -0.238), (0.05, -0.232)], 16, "gold", sz=flat, angle=25)
    w.lathe([(0.067, 0.226), (0.078, 0.237), (0.08, 0.262), (0.074, 0.278), (0.064, 0.273), (0.062, 0.245)], 32, "gold", sz=flat, closed=True, angle=28)
    for y in (-0.185, -0.015, 0.17):
        r = ramp(wall, y) + 0.001
        w.lathe([(r - 0.003, y - 0.02), (r + 0.004, y - 0.013), (r + 0.004, y + 0.013), (r - 0.003, y + 0.02)], 28, "gold", sz=flat, angle=22)
        w.lathe([(r + 0.003, y - 0.005), (r + 0.0062, y), (r + 0.003, y + 0.005)], 28, "dark", sz=flat, angle=22)
    w.wrap(-0.16, -0.045, lambda t: ramp(wall, lerp(-0.16, -0.045, t)) + 0.0014, 2.2, "accent", 0.008, 0.0016, sz=flat, steps=14)
    w.wrap(0.19, 0.225, lambda t: ramp(wall, lerp(0.19, 0.225, t)) + 0.001, 2, "glow", 0.0035, 0.0012, sz=flat, cross=False, steps=16)

    def panel(y0, y1, half, lift, names):
        """A leaf-shaped plate curved round the side that faces away from the back (-Z)."""
        rings = []
        n = 12
        for i in range(n + 1):
            t = i / n
            y = lerp(y0, y1, t)
            a = half * max(0.04, math.sin(math.pi * lerp(0.02, 0.98, t)) ** 1.35)
            r = ramp(wall, y) + lift
            outer = [(math.cos(-math.pi / 2 + a * u) * r * (1 + 0.06 * (1 - abs(u))), y, math.sin(-math.pi / 2 + a * u) * r * flat * (1 + 0.06 * (1 - abs(u)))) for u in (-1, -0.7, 0, 0.7, 1)]
            inner = [(math.cos(-math.pi / 2 + a * u) * (r - 0.006), y, math.sin(-math.pi / 2 + a * u) * (r - 0.006) * flat) for u in (0.9, 0, -0.9)]
            rings.append(outer + inner)
        w.rings(rings, names, angle=20)

    edged = ["gold", "ivory", "ivory", "gold", "gold", "dark", "dark", "gold"]
    panel(0.01, 0.152, 0.95, 0.0045, edged)
    panel(-0.175, -0.035, 0.7, 0.0075, edged)
    for y, up, down, rad in ((0.082, 0.038, 0.038, 0.014), (-0.105, 0.022, 0.022, 0.009)):
        r = (ramp(wall, y) + 0.008) * flat
        w.star((0, y, -r - 0.001), up * 1.5, rad * 1.9, rad * 0.8, 0.006, "gold")
        w.gem((0, y, -r - 0.006), rad, up, down, sides=4, squash=0.55)
    # Gold leaves climbing from the foot.
    for m in (1, -1):
        for i, (x, y, l) in enumerate(((0.012, -0.232, 0.085), (0.02, -0.225, 0.052))):
            feather(w, (m * x, y), (m * (x + 0.026 + i * 0.012), y + l), 0.018, m * -0.006, 0.0045, ridge("gold"), n=5, z=-(ramp(wall, y) * flat) - 0.001 + i * 0.004, hook=m * 0.008)
    # Arrows: ivory shafts, three vanes each, a gold nock.
    spread = ((0.0, 0.0, 0.445), (-0.031, 0.01, 0.41), (0.03, 0.012, 0.425), (-0.012, -0.024, 0.39), (0.017, -0.022, 0.405), (0.004, 0.027, 0.385))
    for k, (x, z, top) in enumerate(spread):
        hold = Matrix.Translation((x, 0.16, z)) @ Matrix.Rotation(-x * 1.5, 4, "Z") @ Matrix.Rotation(z * 1.5, 4, "X")
        w.frame = hold
        high = top - 0.16
        w.lathe([(0.0042, -0.02), (0.0042, high)], 6, "ivory", angle=60)
        w.lathe([(0.0046, high - 0.004), (0.0076, high + 0.006), (0.0064, high + 0.017), (0.0022, high + 0.022)], 8, "gold", angle=25)
        for y in (high - 0.135, high - 0.012):
            w.lathe([(0.0046, y - 0.004), (0.0062, y), (0.0046, y + 0.004)], 8, "gold", angle=25)
        vane = "accent" if k % 3 else "ivory"
        for v in range(3):
            w.frame = hold @ Matrix.Rotation(v * TAU / 3 + k * 0.7, 4, "Y")
            y1 = high - 0.018
            a = curve([(0.003, y1 - 0.11), (0.021, y1 - 0.082), (0.025, y1 - 0.03), (0.004, y1)], 4)
            b = curve([(0.002, y1 - 0.11), (0.003, y1 - 0.075), (0.003, y1 - 0.035), (0.003, y1)], 4)
            w.loft(a, b, 0.0013, [(0, 0, 0.6, "gold"), (0.18, 0, 1, vane), (1, 0, 0.6, None)])
        w.frame = Matrix.Identity(4)
    w.node = "cloth"
    w.tassel((-0.074, 0.17, -0.012), 0.12, 0.0125, "accent", direction=(-0.08, -1, 0))
    return w


WEAPONS = {f.__name__: f for f in (katana, longsword, kingsword, smithlong, smithkatana, twinblades, greataxe, spear, staff, wand, runehands, bow, shield, quiver)}

# Review shots: yaw, roll, then (suffix, centre, framed height, pixels).
BIG = (900, 900)
VIEWS = {
    "katana": dict(yaw=22, roll=38, shots=[("", (0.01, 0.27), 1.2, BIG), ("-near", (0.01, 0.12), 0.46, BIG)]),
    "longsword": dict(yaw=22, roll=38, shots=[("", (0, 0.41), 1.06, BIG), ("-near", (0, 0.16), 0.44, BIG)]),
    "kingsword": dict(yaw=22, roll=38, shots=[("", (0, 0.47), 1.3, BIG), ("-near", (0, 0.13), 0.5, BIG)]),
    "smithlong": dict(yaw=22, roll=38, shots=[("", (0, 0.41), 1.06, BIG), ("-near", (0, 0.16), 0.40, BIG), ("-flat", (0, 0.72), 0.36, BIG)]),
    "smithkatana": dict(yaw=22, roll=38, shots=[("", (0.01, 0.27), 1.2, BIG), ("-near", (0.01, 0.14), 0.40, BIG), ("-flat", (0.02, 0.62), 0.40, BIG)]),
    "twinblades": dict(yaw=22, roll=38, shots=[("", (0.01, 0.32), 1.1, BIG), ("-near", (0, 0.2), 0.5, BIG)]),
    "greataxe": dict(yaw=22, roll=38, shots=[("", (-0.03, 0.42), 1.5, BIG), ("-near", (-0.05, 0.9), 0.78, BIG)]),
    "spear": dict(yaw=22, roll=40, shots=[("", (0, 0.42), 1.9, BIG), ("-near", (0, 1.26), 0.7, BIG)]),
    "staff": dict(yaw=22, roll=38, shots=[("", (0, 0.32), 1.66, BIG), ("-near", (0, 1.06), 0.5, BIG)]),
    "wand": dict(yaw=22, roll=30, shots=[("", (0, 0.215), 0.74, BIG), ("-near", (0, 0.43), 0.32, BIG)]),
    "runehands": dict(yaw=203, roll=58, pitch=-18, shots=[("", (-0.135, -0.02, -0.03), 0.52, BIG), ("-near", (-0.02, 0, -0.05), 0.2, BIG)]),
    "shield": dict(yaw=24, roll=0, shots=[("", (0, -0.01), 0.86, BIG), ("-near", (0, 0.02), 0.34, BIG)]),
    "quiver": dict(yaw=198, roll=18, shots=[("", (0, 0.06), 0.86, BIG), ("-near", (0, 0.0), 0.34, BIG)]),
    "bow": dict(yaw=-68, roll=14, shots=[("", (0, 0, -0.08), 1.5, BIG), ("-near", (0, 0.13, -0.02), 0.42, BIG)]),
}


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("names", nargs="*", default=[])
    ap.add_argument("--out", required=True)
    ap.add_argument("--shots")
    args = ap.parse_args(argv)
    os.makedirs(args.out, exist_ok=True)
    for name in args.names or WEAPONS:
        w = WEAPONS[name]()
        tris = w.finish(os.path.join(os.path.abspath(args.out), f"{name}.glb"))
        print(f"WEAPON {name}: {tris} triangles")
        if args.shots:
            import studio
            studio.shoot(w, os.path.join(os.path.abspath(args.shots), name), VIEWS[name])


main()
