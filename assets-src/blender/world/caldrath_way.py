"""From the market up to Caldrath's castle (#274): blender -b --python-exit-code 1 -P caldrath_way.py -- <raw.glb>

`cd-fountain-great`: the market's two fountains, three tiers of dragon scales with water falling between them.
`cd-ascent`: the great stair in five flights with its carpet and gardens, in the castle's own frame (its x is minus `s`, its y minus `f`
of `onAxis`); one walks on `-lite`, slopes instead of steps.
`cd-court`: the guarded hall of the Knights' Court, eleven metres to each side of its middle.
Parts as in caldrath_city.py: `-lite` from afar and to walk against, `-glass` what is lit by night. `-warm` stone that
stands in lamp light: it has a glow of its own by night. `-water` is drawn by
src/world/kingdom/fallingWater.ts; its colour is not a colour: r how far down the curtain (0 lip, 1 foot), g the curtain's
height in tens of metres, b 0 for falling water, 1 for a pool (there r runs from the curtain's foot to the rim), a the
broad folds in one turn, by 64.
Metres, z up, fronts to -y. Vertex alpha says the material (highbell.py).
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import numpy as np

import caldrath_castle as cc
import caldrath_stadium as cs
import highbell as hb
import kit
from caldrath_castle import CRIMSON, FLOOR, GOLD, IVORY, PALE, STONE, STONE_S, WARM, brick, put, quad, spin, tint, turned
from caldrath_hall import disc
from caldrath_stair import skew
from kit import Soup, srgb

ARGS = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
I = np.eye(4)
MARBLE = (*srgb(0xE4DCCB), 0.0)
STEP = (*srgb(0xD3C8B2), 1.0)
MARBLE_D = (*srgb(0xC9C0AE), 0.0)
IRON = (*srgb(0x3A3638), 0.0)
# A scale's belly hangs over the water and has its colour.
UNDER = (*srgb(0x8FC2CC), 0.0)
# Vertex alpha of clipped green: masonry.ts draws the leaves.
LEAFY = 0.044
LEAVES = [0x2E5A2B, 0x3B6C30, 0x4A7F38, 0x5C9240]
VIOLET = [0x6B4FC0, 0x8567D8, 0xA58BEA, 0x5A3FA8]


# ---------------------------------------------------------------- tools


def smooth(s, rows, col, face, under=None, thick=0.07):
    """A skin over rows of points (m, n, 3) that looks toward `face`; `under`: the colour of its back, `thick` behind it."""
    rows = np.array(rows, float)
    m, n = rows.shape[:2]
    k = np.cross(np.gradient(rows, axis=1), np.gradient(rows, axis=0))
    k /= np.maximum(np.linalg.norm(k, axis=2, keepdims=True), 1e-9)
    if (k.reshape(-1, 3) @ np.array(face, float)).sum() < 0:
        k = -k
    a = (np.arange(m - 1)[:, None] * n + np.arange(n - 1)[None]).ravel()
    f = np.stack([a, a + 1, a + n + 1, a + n], 1)
    c = np.asarray(col, float)
    c = np.tile(c, (m * n, 1)) if c.ndim == 1 else c.reshape(-1, 4)
    s.add(rows.reshape(-1, 3), f, c, n=k.reshape(-1, 3))
    if under is not None:
        s.add((rows - k * thick).reshape(-1, 3), f, under, n=-k.reshape(-1, 3))


def sweep(s, prof, a0, a1, n, col, ends=True):
    """A profile [(r, z)] carried round the middle from angle a0 to a1; its faces are flat along it."""
    a = np.linspace(a0, a1, n + 1)
    e = np.stack([np.cos(a), np.sin(a)], 1)
    for (r0, z0), (r1, z1) in zip(prof, prof[1:]):
        d = np.hypot(r1 - r0, z1 - z0)
        nr, nz = (z1 - z0) / d, -(r1 - r0) / d
        v = np.concatenate([np.column_stack([e * r0, np.full(n + 1, z0)]), np.column_stack([e * r1, np.full(n + 1, z1)])])
        k = np.arange(n)
        s.add(v, np.stack([k, k + 1, k + n + 2, k + n + 1], 1), col, n=np.tile(np.column_stack([e * nr, np.full(n + 1, nz)]), (2, 1)))
    if ends:
        for t, sg in ((a0, -1), (a1, 1)):
            v = np.array([(math.cos(t) * r, math.sin(t) * r, z) for r, z in prof])
            o = np.array([-math.sin(t), math.cos(t), 0]) * sg
            s.add(v, [[0, i, i + 1] for i in range(1, len(v) - 1)], col, n=np.tile(o, (len(v), 1)))


def hedge(s, at, long, z0, z1, wide, seed, lite=False, leaves=24.0, flower=None, pace=0.34):
    """Clipped box: `at(u)` gives the middle line's x, y and the way out for u in metres, or a height as fourth to follow a slope."""
    rnd = np.random.default_rng(seed)
    if lite:
        n, cols = max(1, round(long / 2.4)), [srgb(LEAVES[1])] * 5
    else:
        n, cols = max(1, round(long / pace)), [srgb(c) for c in LEAVES]
    h, zm = wide / 2, (z0 + z1) / 2
    prof = [(-h, z0), (-h * 1.04, z1 - 0.12), (-h * 0.72, z1), (h * 0.72, z1), (h * 1.04, z1 - 0.12), (h, z0)]
    if not lite:
        prof = [(-h * 0.96, z0), (-h * 1.02, zm), (-h * 1.02, z1 - 0.13), (-h * 0.8, z1 - 0.01), (0, z1 + 0.02), (h * 0.8, z1 - 0.01), (h * 1.02, z1 - 0.13), (h * 1.02, zm), (h * 0.96, z0)]
    many = len(prof) - 1
    row = []
    for i in range(n + 1):
        x, y, ox, oy, *h = at(long * i / n)
        w = 0 if lite else 0.022
        row.append([(x + ox * (r + rnd.normal() * w), y + oy * (r + rnd.normal() * w), z + (h[0] if h else 0) + (rnd.normal() * w if z > z0 else 0)) for r, z in prof])
    if lite:
        for a, b in zip(row, row[1:]):
            for j in range(many):
                up = ((prof[j][1] + prof[j + 1][1]) / 2 - z0) / (z1 - z0)
                quad(s, a[j], a[j + 1], b[j + 1], b[j], (*np.array(cols[0]) * (0.5 + 0.4 * up), LEAFY), np.array(a[j]) + a[j + 1] - np.mean(a, 0) * 2)
    else:
        # One soft skin, light on its top, mottled; the leaves on it do the rest.
        v = np.array(row)
        o = v - (v[:, :1] + v[:, -1:]) / 2 - [0, 0, (z1 - z0) * 0.45]
        up = (np.array([q[1] for q in prof]) - z0) / (z1 - z0)
        mix = rnd.random((n + 1, many + 1, 1))
        c = (np.array(cols[0]) * (1 - mix) + np.array(cols[3]) * mix) * (0.5 + 0.36 * up)[None, :, None]
        k = np.arange(many)
        f = np.concatenate([np.stack([i * (many + 1) + k, i * (many + 1) + k + 1, (i + 1) * (many + 1) + k + 1, (i + 1) * (many + 1) + k], 1) for i in range(n)])
        s.add(v.reshape(-1, 3), f, np.concatenate([c, np.full((n + 1, many + 1, 1), LEAFY)], 2).reshape(-1, 4), n=(o / np.linalg.norm(o, axis=2, keepdims=True)).reshape(-1, 3))
    for e, sg in ((row[0], row[1]), (row[-1], row[-2])):
        o = np.mean(e, 0) - np.mean(sg, 0)
        s.add(np.array(e), [[0, i, i + 1] for i in range(1, many)], (*cols[0], LEAFY), n=np.tile(o / np.linalg.norm(o), (many + 1, 1)))
    if lite:
        return
    for _ in range(int(long * leaves)):
        x, y, ox, oy, *h = at(rnd.uniform(0, long))
        top = rnd.random() < 0.6
        sg = 1 if rnd.random() < 0.5 else -1
        r = rnd.uniform(-0.5, 0.5) * wide if top else sg * wide * 0.52
        z = z1 + 0.02 if top else rnd.uniform(z0 + 0.1, z1)
        col = srgb(flower[rnd.integers(len(flower))]) if flower and rnd.random() < 0.55 else np.array(srgb(LEAVES[rnd.integers(1, 4)])) * rnd.uniform(0.75, 1.1)
        n_ = (rnd.normal() * 0.3, rnd.normal() * 0.3, 1.0) if top else (ox * sg, oy * sg, 0.5)
        leaf(s, (x + ox * r, y + oy * r, z + (h[0] if h else 0)), n_, rnd.uniform(0.05, 0.1), col, rnd.uniform(0, 6))


def leaf(s, p, n, size, col, spin_):
    n = np.array(n, float) / np.linalg.norm(n)
    u = np.cross(n, [0.3, 0.5, 0.81])
    u /= np.linalg.norm(u)
    v = np.cross(n, u)
    d = u * math.cos(spin_) + v * math.sin(spin_)
    e = np.cross(n, d)
    p = np.array(p, float)
    s.add(np.array([p - d * size, p + e * size * 0.5, p + d * size + n * size * 0.3, p - e * size * 0.5]), [[0, 1, 2, 3]], (*np.array(col[:3]), 0.0), n=np.tile(n, (4, 1)))


def lamp(s, w, x, y, z, k=1.0, turn=0.0):
    """A standing lantern: panes between four iron posts, a gilded cap. `k` = 1 is 75 cm."""
    spin(s, [(0.2 * k, z), (0.2 * k, z + 0.05 * k), (0.15 * k, z + 0.09 * k)], 4, IRON, (x, y, 0), smooth_=False, turn=turn)
    spin(w, [(0.13 * k, z + 0.09 * k), (0.155 * k, z + 0.47 * k)], 4, WARM, (x, y, 0), smooth_=False, turn=turn)
    for i in range(4):
        a = turn + math.pi / 2 * i
        c, q = math.cos(a), math.sin(a)
        d = np.array([-q, c, 0]) * 0.016 * k
        lo, hi = np.array([x + c * 0.15 * k, y + q * 0.15 * k, z + 0.08 * k]), np.array([x + c * 0.175 * k, y + q * 0.175 * k, z + 0.48 * k])
        quad(s, lo - d, lo + d, hi + d, hi - d, IRON, (c, q, 0))
    spin(s, [(0.23 * k, z + 0.46 * k), (0.21 * k, z + 0.52 * k), (0.07 * k, z + 0.64 * k), (0.045 * k, z + 0.68 * k), (0.05 * k, z + 0.7 * k)], 4, IRON, (x, y, 0), smooth_=False, turn=turn)
    spin(s, [(0.001, z + 0.67 * k), (0.05 * k, z + 0.73 * k), (0.001, z + 0.82 * k)], 5, GOLD, (x, y, 0))


# ---------------------------------------------------------------- the fountain


def scales(s, r0, r1, z, n, drop, turn=0.0, lite=False, col=MARBLE):
    """A ring of broad scales like petals: level over the water, then bent down past its lip, each with one side over its neighbour."""
    us = np.array([-1, 0, 1.0]) if lite else np.array([-1, -0.95, -0.7, -0.35, 0, 0.35, 0.7, 0.95, 1])
    ts = 1 - (1 - np.linspace(0, 1, 5 if lite else 14)) ** 1.6
    wide = math.pi / n * 1.1
    for i in range(n):
        mid = turn + i * math.tau / n
        rows, cols = [], []
        for t in ts:
            half = wide * math.sqrt(max(0.0, 1 - max(0.0, (t - 0.4) / 0.6) ** 2.2)) + 0.012
            row = []
            for u in us:
                r = r0 + (r1 - r0) * t
                # Up a little, then over: the bend lies where the curtain falls. The middle is a trough, the sides roll down.
                h = z + 0.2 * math.sin(math.pi * min(1.0, t * 1.35)) - drop * max(0.0, (t - 0.42) / 0.58) ** 1.7
                h += t * (r1 - r0) * (0.05 * u - 0.34 * abs(u) ** 2.6) * min(1.0, half / wide)
                a = mid + u * half
                row.append((math.cos(a) * r, math.sin(a) * r, h))
                k = 1.05 - 0.12 * abs(u) + 0.05 * (abs(u) < 0.1)
                cols.append(tint(GOLD, 0.95) if (abs(u) == 1 and t > 0.4 and not lite) or t > 0.99 else tint(col, k * (1.0 - 0.16 * max(0.0, t - 0.5))))
            rows.append(row)
        smooth(s, rows, np.array(cols), (0, 0, 1), under=UNDER)


def curtain(w, r0, r1, z1, z0, n, folds=0, lite=False, broad=16):
    """Water that falls as one closed cloth from r0 at z1 to r1 at z0, in soft folds."""
    n = 20 if lite else n
    a = np.linspace(0, math.tau, n + 1)
    m = 2 if lite else 6
    rows, cols = [], []
    for i in range(m):
        t = i / (m - 1)
        k = 1 + (0.028 * np.cos(a * folds) + 0.014 * np.cos(a * (folds * 2 + 3) + 1)) * (0.4 + 0.6 * t) * (not lite)
        r = (r0 + (r1 - r0) * t ** 0.6) * k
        rows.append(np.column_stack([np.cos(a) * r, np.sin(a) * r, np.full(n + 1, z1 + (z0 - z1) * t)]))
        cols.append(np.tile([t, (z1 - z0) / 10, 0.0, broad / 64], (n + 1, 1)))
    rows = np.array(rows)
    out = rows * [1, 1, 0]
    out /= np.linalg.norm(out, axis=2, keepdims=True)
    f = np.array([[i * (n + 1) + j, i * (n + 1) + j + 1, (i + 1) * (n + 1) + j + 1, (i + 1) * (n + 1) + j] for i in range(m - 1) for j in range(n)])
    w.add(rows.reshape(-1, 3), f, np.array(cols).reshape(-1, 4), n=out.reshape(-1, 3))


def pool(w, r0, r1, z, n):
    a = np.linspace(0, math.tau, n + 1)[:-1]
    v = np.concatenate([np.column_stack([np.cos(a) * r, np.sin(a) * r, np.full(n, z)]) for r in (r0, r1)])
    c = np.concatenate([np.tile([t, (r1 - r0) / 10, 1.0, 1.0], (n, 1)) for t in (0.0, 1.0)])
    k = np.arange(n)
    w.add(v, np.stack([k, (k + 1) % n, (k + 1) % n + n, k + n], 1), c, n=np.tile([0, 0, 1.0], (2 * n, 1)))


def fountain(lite):
    """Everything within 8.2 m of its middle: two low steps, a kerb with a hedge in it, open on four sides, a basin, three tiers."""
    s, g, w = Soup(), Soup(), Soup()
    n = 24 if lite else 64
    # Two steps all the way round, the floor between hedge and basin, the basin with its rolled rim.
    spin(s, [(8.2, -1.0), (8.2, 0.15), (7.72, 0.17), (7.72, 0.32), (4.9, 0.34)], n, STEP, smooth_=False)
    rim = [(5.6, 0.3), (5.42, 0.42), (5.3, 0.78), (5.52, 0.9), (5.52, 1.06), (5.42, 1.12), (4.96, 1.12), (4.9, 1.04), (4.9, 0.3)]
    spin(s, rim if not lite else [(5.55, 0.3), (5.45, 1.12), (4.9, 1.12), (4.9, 0.3)], n, MARBLE, smooth_=False)
    pool(w, 3.4, 4.92, 0.86, 28 if lite else 56)
    if not lite:
        spin(s, [(5.36, 0.66), (5.44, 0.68), (5.44, 0.74), (5.34, 0.76)], n, GOLD, smooth_=False)
        # Claws hold the basin.
        for i in range(12):
            q = Soup()
            cc.horn(q, (5.5, 0, 0.3), (-1, 0), 0.62, 0.13, IVORY, bend=0.12, n=3)
            s.merge(q, turned(15 + i * 30))
    # The hedge in its kerb, four openings.
    gap = 0.2
    for i in range(4):
        a0, a1 = math.pi / 2 * i + gap, math.pi / 2 * (i + 1) - gap
        m = 5 if lite else 16
        sweep(s, [(7.5, 0.3), (7.5, 0.56), (7.44, 0.62), (7.0, 0.62), (7.0, 0.5)], a0, a1, m, STEP)
        sweep(s, [(6.2, 0.5), (6.2, 0.62), (6.02, 0.62), (6.02, 0.3)], a0, a1, m, MARBLE)
        for t in (a0, a1):
            q = Soup()
            brick(q, I, 6.0, 7.54, -0.17, 0.17, 0.3, 0.86, STEP)
            brick(q, I, 5.95, 7.6, -0.22, 0.22, 0.86, 0.95, tint(MARBLE, 1.05))
            s.merge(q, turned(math.degrees(t)))
        long = (a1 - a0) * 6.6 - 0.36
        at = lambda u, a0=a0: (lambda t: (math.cos(t) * 6.6, math.sin(t) * 6.6, math.cos(t), math.sin(t)))(a0 + (u + 0.18) / 6.6)
        hedge(s, at, long, 0.45, 1.36, 0.8, 40 + i, lite)
        if lite:
            continue
        # Lanterns on the kerb, in twos and threes.
        rnd = np.random.default_rng(70 + i)
        for t0, many in ((a0 + 0.16, 3), ((a0 + a1) / 2 + 0.1, 2), (a1 - 0.13, 2)):
            for j in range(many):
                t = t0 + (j - (many - 1) / 2) * 0.07
                lamp(s, g, math.cos(t) * 7.24, math.sin(t) * 7.24, 0.62, [1.0, 0.72, 0.85][j], rnd.uniform(0, 1.5))
    # What carries the tiers, seen dimly through the water.
    spin(s, [(1.9, 0.5), (1.7, 1.2), (1.5, 4.0), (1.2, 4.3), (0.95, 7.2), (0.7, 7.5), (0.55, 10.2)], 10 if lite else 16, tint(MARBLE_D, 0.8))
    for r0, r1, z, z0, folds, m, out, drop in ((3.42, 3.6, 4.1, 0.86, 11, 7, 4.65, 1.05), (2.12, 2.24, 7.0, 4.3, 8, 7, 3.05, 0.8), (1.14, 1.22, 9.55, 7.2, 5, 6, 1.8, 0.55)):
        curtain(w, r0, r1, z + 0.02, z0, 56, folds, lite, {11: 24, 8: 16, 5: 10}[folds])
        # Two rows of petals, the lower ones shorter and seen between the upper.
        scales(s, r0 * 0.5, out, z + 0.36, m, drop, 0.0, lite)
        if not lite:
            scales(s, r0 * 0.5, r0 + (out - r0) * 0.72, z + 0.2, m, drop * 0.95, math.pi / m, lite, tint(MARBLE, 0.9))
    # The white dragon over it all.
    spin(s, [(0.9, 9.7), (0.7, 10.15), (0.95, 10.35), (0.95, 10.5), (0.01, 10.5)], 8 if lite else 14, tint(GOLD, 1.0), smooth_=False)
    cs.drake(s, turned(0, 0, 0, 10.5) @ np.diag([2.6, 2.6, 2.6, 1.0]), tint(IVORY, 0.92), 3 if lite else 8)
    return s, g, w


# ---------------------------------------------------------------- the great stair


# Its line in metres from the castle and over the sea, `ASCENT` in src/world/kingdom/plan.ts: flights and rests, the last
# metres level with the dragon's landing. The land under it is a ramp from (154, 24) to (62, 58): nowhere lower than that.
LINE = [(154.0, 24.12), (140.1, 31.35), (135.1, 31.35), (121.2, 38.35), (116.2, 38.35), (102.3, 45.35), (97.3, 45.35), (84.7, 51.9), (79.7, 51.9), (67.1, 58.17), (62.0, 58.17)]
TOP = 58.16
# Half widths: the carpet, the steps, the balustrade's far side, the green strip's edge, the terraces' edge.
RUG, STEPS, RAIL, STRIP, EDGE = 2.3, 5.6, 6.3, 9.6, 16.4
GRASS = (*srgb(0x5F9A38), 0.0)
high = lambda f: float(np.interp(-f, [-p[0] for p in LINE], [p[1] for p in LINE])) - TOP


def bed(s, x0, x1, f0, f1, lift, col, n, sd=0):
    """A sheet that lies on the stair's own line between two places, `lift` above it."""
    rnd = np.random.default_rng(sd)
    for i in range(n):
        a, b = f0 + (f1 - f0) * i / n, f0 + (f1 - f0) * (i + 1) / n
        quad(s, (x0, -a, high(a) + lift), (x1, -a, high(a) + lift), (x1, -b, high(b) + lift), (x0, -b, high(b) + lift), tint(col, 1 + (rnd.random() - 0.5) * 0.12 * (sd > 0)), (0, -0.3, 1))


def carpet(s, f0, f1, lite):
    """The crimson carpet up one flight, gold at its edges, the white dragon in its middle."""
    (z0, z1), long = (high(f0), high(f1)), f0 - f1
    n = 1 if z0 == z1 else 20
    for i in range(n):
        a, b = f0 - long * i / n, f0 - long * (i + 1) / n
        za, zb = z0 + (z1 - z0) * i / n, z0 + (z1 - z0) * (i + 1) / n
        for x0, x1, col, up in ((-RUG, -RUG + 0.38, tint(GOLD, 0.8), 0.07), (RUG - 0.38, RUG, tint(GOLD, 0.8), 0.07), (-RUG + 0.38, RUG - 0.38, tint(CRIMSON, 0.72), 0.07)):
            # The step under it shows as a soft fold: its riser darker than its tread.
            m, zm = a - (a - b) * 0.42, za + (zb - za) * 0.46
            if n == 1 or lite:
                quad(s, (x0, -a, za + up), (x1, -a, za + up), (x1, -b, zb + up), (x0, -b, zb + up), tint(col, 1 if i % 2 or n == 1 else 0.86), (0, -0.4, 1))
                continue
            quad(s, (x0, -a, za + up), (x1, -a, za + up), (x1, -m, zm + up + 0.01), (x0, -m, zm + up + 0.01), tint(col, 0.7), (0, -0.7, 1))
            quad(s, (x0, -m, zm + up + 0.01), (x1, -m, zm + up + 0.01), (x1, -b, zb + up), (x0, -b, zb + up), tint(col, 0.96), (0, -0.2, 1))
    th = math.atan2(z1 - z0, long)
    c, q = math.cos(th), math.sin(th)
    # A wall's frame laid down on the slope: its x stays, its height runs up the stair.
    M = np.array([[1, 0, 0, 0], [0, q, c, -(f0 + f1) / 2], [0, -c, q, (z0 + z1) / 2 + 0.14], [0, 0, 0, 1.0]])
    if z0 != z1:
        # Drawn long, for one looks up at it along the stair.
        cc.crest(s, M @ np.diag([1, 1, 1.75, 1]), 0, 0, 0, 3.0)
    if lite:
        return
    along = math.hypot(long, z1 - z0)
    t = Soup()
    for sg in (-1, 1):
        # Scales in the border, and a thin gold line inside it.
        x = sg * (RUG - 0.19)
        for i in range(int(along / 0.72)):
            z = -along / 2 + 0.5 + i * 0.72
            v = np.array([(x - 0.13, 0, z), (x, 0, z - 0.24), (x + 0.13, 0, z), (x, 0, z + 0.24)])
            t.add(v, [[0, 1, 2, 3]], CRIMSON, n=np.tile([0, -1.0, 0], (4, 1)))
        x = sg * (RUG - 0.55)
        quad(t, (x - 0.035, 0, -along / 2), (x + 0.035, 0, -along / 2), (x + 0.035, 0, along / 2), (x - 0.035, 0, along / 2), GOLD, (0, -1, 0))
    if z0 != z1:
        for z in (-3.6, 3.6):
            for sg in (-1, 1):
                for k in range(3):
                    v = np.array([(sg * (0.12 + k * 0.42), 0, z), (sg * (0.42 + k * 0.42), 0, z + 0.2 - k * 0.05), (sg * (0.62 + k * 0.42), 0, z), (sg * (0.42 + k * 0.42), 0, z - 0.2 + k * 0.05)])
                    t.add(v, [[0, 1, 2, 3]], GOLD, n=np.tile([0, -1.0, 0], (4, 1)))
    s.merge(t, M)


def rail(s, a, b, lite, foot=0.12):
    """A balustrade from a to b (x, y, z): what one leans on; from afar a low wall."""
    a, b = np.array(a, float), np.array(b, float)
    if lite:
        skew(s, a, b, 0.27, -foot, 1.02, PALE)
        return
    skew(s, a, b, 0.33, -foot, 0.2, STEP)
    skew(s, a, b, 0.27, 0.86, 1.04, PALE)
    n = max(1, round(np.linalg.norm(b[:2] - a[:2]) / 1.0))
    for i in range(n):
        x, y, z = a + (b - a) * (i + 0.5) / n
        spin(s, [(0.15, z + 0.18), (0.17, z + 0.5), (0.08, z + 0.9)], 5, PALE, (x, y, 0))


def pier(s, g, x, y, z, light, lite, k=1.0):
    brick(s, turned(0, x, y), -0.42 * k, 0.42 * k, -0.42 * k, 0.42 * k, z - 0.4, z + 1.22, STEP)
    brick(s, turned(0, x, y), -0.52 * k, 0.52 * k, -0.52 * k, 0.52 * k, z + 1.22, z + 1.38, PALE)
    if light:
        if lite:
            spin(g, [(0.2, z + 1.5), (0.24, z + 2.1)], 4, WARM, (x, y, 0), smooth_=False)
        else:
            lamp(s, g, x, y, z + 1.38, 1.5, math.pi / 4)
    elif not lite:
        spin(s, [(0.2, z + 1.38), (0.34, z + 1.6), (0.24, z + 1.86), (0.001, z + 2.15)], 7, IVORY, (x, y, 0))


def colours(s, g, x, y, z, lite, tall=7.3):
    """The country's banner on a post, seen from both sides, a lantern on each arm."""
    spin(s, [(0.07, z), (0.05, z + tall)], 4 if lite else 7, IRON, (x, y, 0))
    spin(s, [(0.05, z + tall), (0.16, z + tall + 0.16), (0.04, z + tall + 0.34), (0.12, z + tall + 0.5), (0.001, z + tall + 1.0)], 5, GOLD, (x, y, 0))
    top = z + tall - 0.35
    for deg in (0, 180):
        M = turned(deg, x, y)
        if lite:
            q = Soup()
            for h, c, o in ((0.62, GOLD, 0.08), (0.5, CRIMSON, 0.12)):
                q.add(np.array([(-h, -o, top), (h, -o, top), (h, -o, top - 2.7), (0, -o, top - 3.3), (-h, -o, top - 2.7)]), [[0, 4, 1], [4, 2, 1], [4, 3, 2]], c, n=np.tile([0, -1.0, 0], (5, 1)))
            s.merge(q, M)
        else:
            cc.banner(s, M, 0, top, 1.24, 2.8, -0.08)
    for sg in (-1, 1):
        if not lite:
            brick(s, turned(0, x, y), *sorted((sg * 0.6, sg * 1.02)), -0.03, 0.03, top + 0.03, top + 0.09, IRON)
            spin(s, [(0.001, top + 0.1), (0.17, top - 0.06), (0.15, top - 0.1)], 4, IRON, (x + sg * 0.96, y, 0), smooth_=False)
        spin(g, [(0.13, top - 0.1), (0.09, top - 0.46), (0.001, top - 0.47)], 4, WARM, (x + sg * 0.96, y, 0), smooth_=False)


def niche_wall(s, g, M, long, z0, z1, lite, bay=3.1):
    """A terrace's wall, its face to -y, standing along x from 0 to `long`: pointed niches between pilasters, a lamp in each, a gold line under its coping."""
    q, p = Soup(), Soup()
    n = max(1, round(long / bay))
    w = long / n
    tall = min(3.6, (z1 - z0) - 1.5)
    base = z1 - 1.1 - tall
    spring, rise = base + tall * 0.58, tall * 0.42
    if tall < 1.4:
        quad(q, (0, 0, z0), (long, 0, z0), (long, 0, z1), (0, 0, z1), STONE, (0, -1, 0))
    else:
        cc.wall(q, 0, long, z0, z1, 0, 0.7, [((i + 0.5) * w, 0.92, base, spring, rise) for i in range(n)], STONE, back=False, n=2 if lite else 6)
        quad(q, (0, 0.55, base - 0.1), (long, 0.55, base - 0.1), (long, 0.55, z1 - 0.5), (0, 0.55, z1 - 0.5), tint(STONE_S, 0.9), (0, -1, 0))
        for i in range(n):
            x = (i + 0.5) * w
            if not lite:
                cc.moulding(q, x, 0.92, base, spring, rise, 0, 0.2, 0.12, PALE, 5)
            if not lite and bay < 5:
                spin(q, [(0.3, base), (0.22, base + 0.2), (0.12, base + 0.35), (0.12, base + 0.8), (0.26, base + 0.9)], 6, STEP, (x, 0.24, 0))
            if bay < 5:
                spin(p, [(0.15, base + 0.92), (0.2, base + 1.35), (0.001, base + 1.45)], 4 if lite else 6, WARM, (x, 0.24, 0), smooth_=False)
    if not lite:
        for i in range(n + 1):
            x = min(long - 0.3, max(0.3, i * w))
            brick(q, I, x - 0.3, x + 0.3, -0.22, 0.05, z0, z1 - 0.5, STEP)
        brick(q, I, 0, long, -0.1, 0.1, z1 - 0.62, z1 - 0.5, GOLD)
    brick(q, I, -0.1, long + 0.1, -0.34, 0.7, z1 - 0.5, z1 - 0.02, PALE)
    s.merge(q, M)
    if p.v:
        g.merge(p, M)


def yew(s, x, y, z, tall, lite):
    """A clipped cone."""
    spin(s, [(0.06, z), (0.06, z + 0.25)], 4, (*srgb(0x5E3B26), 0.0), (x, y, 0))
    a, b = (*srgb(LEAVES[0]), 0.0), srgb(LEAVES[2])
    spin(s, [(0.01, z + 0.18, a), (0.5, z + 0.3, a), (0.42, z + tall * 0.45, b), (0.2, z + tall * 0.8, b), (0.001, z + tall, b)], 5 if lite else 7, a, (x, y, 0), turn=x)


def garden(s, g, sg, f0, f1, z, lite, seed, front=True, door=True):
    """One terrace beside the stair, level, from f0 (toward the market) up to f1: beds for two trees, benches, a balustrade; walls down to the street."""
    x0, x1 = sg * (STRIP + 0.1), sg * EDGE
    lo, hi = min(x0, x1), max(x0, x1)
    foot = -38.0
    quad(s, (lo, -f0, z), (hi, -f0, z), (hi, -f1, z), (lo, -f1, z), FLOOR, (0, 0, 1))
    # The wall that looks to the market, and the long one to the side.
    if front:
        niche_wall(s, g, turned(0, lo, -f0), hi - lo, foot, z, lite)
    M = turned(90, x1, -f0) if sg > 0 else turned(-90, x1, -f1)
    niche_wall(s, g, M, f0 - f1, foot, z, lite, 5.6)
    rail(s, (lo + 0.35, -f0 + 0.36, z), (hi - 0.35, -f0 + 0.36, z), lite)
    rail(s, (x1 - sg * 0.36, -f0 + 0.6, z), (x1 - sg * 0.36, -f1 - 0.1, z), lite)
    pier(s, g, x1 - sg * 0.4, -f0 + 0.4, z, True, lite)
    pier(s, g, x0 + sg * 0.5, -f0 + 0.4, z, False, lite)
    # Beds with a kerb; the trees in them are the city's own (`GARDENS` in plan.ts).
    rnd = np.random.default_rng(seed)
    for f in beds(f0, f1):
        a, b, y0, y1 = sg * 12.0, sg * 15.0, -f - 1.6, -f + 1.6
        a, b = min(a, b), max(a, b)
        for u0, u1, v0, v1 in ((a, b, y0, y0 + 0.22), (a, b, y1 - 0.22, y1), (a, a + 0.22, y0, y1), (b - 0.22, b, y0, y1)):
            brick(s, I, u0, u1, v0, v1, z - 0.1, z + 0.42, STEP)
        quad(s, (a, y0, z + 0.34), (b, y0, z + 0.34), (b, y1, z + 0.34), (a, y1, z + 0.34), tint(GRASS, 0.8), (0, 0, 1))
        if lite:
            continue
        for _ in range(64):
            t, r = rnd.uniform(0, math.tau), rnd.uniform(0.5, 1.25)
            c = srgb(VIOLET[rnd.integers(4)]) if rnd.random() < 0.6 else srgb(LEAVES[rnd.integers(1, 4)])
            leaf(s, ((a + b) / 2 + math.cos(t) * r, -f + math.sin(t) * r * 1.06, z + 0.42 + rnd.uniform(0, 0.2)), (rnd.normal() * 0.5, rnd.normal() * 0.5, 1), rnd.uniform(0.13, 0.2), c, rnd.uniform(0, 6))
    # A hedge at the foot of the strip's wall.
    long = f0 - f1 - 6.4
    hedge(s, lambda u: (sg * (STRIP + 0.75), -(f0 - 5.6 - u), 1.0, 0.0), long, z, z + 0.95, 0.7, seed, lite, 8, None, 0.95)


beds = lambda f0, f1: [f0 - 5.0, f0 - 12.6] if f0 - f1 > 15 else [f0 - 5.4]


def strip(s, g, sg, f0, f1, lite, seed, out=STRIP, gate=None):
    """The green beside the steps from f0 up to f1, on the stair's own line: grass, a hedge at its edge, yews; `gate`: a paved way through it."""
    a, b = sorted((sg * RAIL, sg * out))
    cuts = [f0, *(p[0] for p in LINE if f1 < p[0] < f0), f1]
    for p, q in zip(cuts, cuts[1:]):
        level = high(p) == high(q)
        way = gate and level and q < gate < p
        parts = [(p, gate + 1.25), (gate + 1.25, gate - 1.25), (gate - 1.25, q)] if way else [(p, q)]
        for u, v in parts:
            paved = way and u == gate + 1.25
            bed(s, a, b, u, v, 0.0 if paved else 0.12, FLOOR if paved else GRASS, 1 if lite or paved else max(1, round(abs(u - v) / 1.6)), seed)
            if paved or out < STRIP or abs(u - v) < 0.6:
                continue
            hedge(s, lambda d, u=u: (sg * (out - 0.42), -(u - 0.12 - d), 1.0, 0.0, high(u - 0.12 - d)), abs(u - v) - 0.24, 0.05, 0.85, 0.62, seed + int(u), lite, 8, VIOLET, 0.95)
        # The wall that holds it up on its far side.
        z = [(p, high(p)), (q, high(q))]
        x = sg * out
        quad(s, (x, -p, -38), (x, -q, -38), (x, -q, z[1][1] + 0.12), (x, -p, z[0][1] + 0.12), STONE, (sg, 0, 0))
        if way:
            skew(s, (x, -p, z[0][1]), (x, -(gate + 1.25), z[0][1]), 0.2, 0, 0.3, PALE)
            skew(s, (x, -(gate - 1.25), z[0][1]), (x, -q, z[0][1]), 0.2, 0, 0.3, PALE)
        else:
            skew(s, (x, -p, z[0][1]), (x, -q, z[1][1]), 0.2, -0.1, 0.3, PALE)
        if not level and out == STRIP:
            for i in range(4):
                f = p + (q - p) * (i + 0.5) / 4
                yew(s, sg * 7.55, -f, high(f), 2.3, lite)


def ascent(lite):
    """In the castle's frame: up from the square of the five ranks to the dragon's landing."""
    s, g = Soup(), Soup()
    for (f0, y0), (f1, y1) in zip(LINE, LINE[1:]):
        z0, z1 = y0 - TOP, y1 - TOP
        if y0 == y1:
            quad(s, (-RAIL, -f0, z0), (RAIL, -f0, z0), (RAIL, -f1, z1), (-RAIL, -f1, z1), FLOOR, (0, 0, 1))
        else:
            n = 20
            for i in range(n):
                a, b = -f0 + (f0 - f1) * i / n, -f0 + (f0 - f1) * (i + 1) / n
                za, zb = z0 + (z1 - z0) * i / n, z0 + (z1 - z0) * (i + 1) / n
                c = tint(MARBLE_D, 1.04 + 0.05 * ((i * 7) % 3 - 1))
                for x0, x1 in ((-RAIL, -RUG + 0.1), (RUG - 0.1, RAIL)):
                    if lite:
                        quad(s, (x0, a, za), (x1, a, za), (x1, b, zb), (x0, b, zb), tint(c, 1.06 if i % 2 else 0.86), (0, -0.4, 1))
                        continue
                    # The step's middle lies on the walked slope; the first and the last riser are half as high.
                    if i == n - 1:
                        quad(s, (x0, b, z1 - (zb - za) / 2), (x1, b, z1 - (zb - za) / 2), (x1, b, z1), (x0, b, z1), tint(c, 0.8), (0, -1, 0))
                    lo, up = max(z0, za - (zb - za) / 2), min(z1, za + (zb - za) / 2)
                    quad(s, (x0, a, lo), (x1, a, lo), (x1, a, up - 0.05), (x0, a, up - 0.05), tint(c, 0.74), (0, -1, 0))
                    quad(s, (x0, a - 0.04, up - 0.05), (x1, a - 0.04, up - 0.05), (x1, a - 0.04, up), (x0, a - 0.04, up), tint(c, 1.12), (0, -1, 0))
                    quad(s, (x0, a - 0.04, up), (x1, a - 0.04, up), (x1, b, up), (x0, b, up), c, (0, 0, 1))
        carpet(s, f0, f1, lite)
    # The first rest's way to the people's stair (caldrath_stair.py) runs out between its two dragons, a hand lower at its end.
    quad(s, (RAIL - 0.1, -102.3, high(100)), (8.0, -102.3, high(100)), (8.0, -97.3, high(100)), (RAIL - 0.1, -97.3, high(100)), FLOOR, (0, 0, 1))
    quad(s, (8.0, -100.4, high(100)), (10.7, -100.4, -13.17), (10.7, -97.45, -13.17), (8.0, -97.45, high(100)), FLOOR, (0.07, 0, 1))
    quad(s, (8.0, -100.4, high(100)), (10.7, -100.4, -13.17), (10.7, -100.4, -15), (8.0, -100.4, -15), PALE, (0, -1, 0))
    brick(s, I, 7.0, 9.7, -97.5, -96.0, -15, high(100) + 0.75, STEP)
    hedge(s, lambda u: (7.2 + u, -96.75, 0.0, 1.0), 2.3, high(100) + 0.7, high(100) + 1.35, 1.1, 5, lite, 16, VIOLET)
    # Balustrades, open where a rest leads into a garden or to the people's stair.
    mid = lambda a, b: (a + b) / 2
    rests = [(140.1, 135.1), (121.2, 116.2), (102.3, 97.3), (84.7, 79.7)]
    for sg in (-1, 1):
        x = sg * (STEPS + 0.35)
        at = lambda f: (x, -f, high(f))
        # Piers stand back until their caps are flush with the balustrade: whoever slides along it would hang on their edges.
        flush = lambda k: sg * (STEPS + 0.1 + 0.52 * k)
        for (f0, y0), (f1, y1) in zip(LINE, LINE[1:]):
            if y0 != y1:
                m = mid(f0, f1)
                rail(s, at(f0 - 0.4), at(m), lite, 0.3)
                rail(s, at(m), at(f1 + 0.4), lite, 0.3)
                continue
            if f1 == 62:
                rail(s, at(f0 - 0.4), at(f1 + 0.6), lite)
                continue
            c = 99.0 if sg > 0 and f1 == 97.3 else mid(f0, f1)
            if sg > 0 and f1 == 79.7:
                rail(s, at(f0 - 0.4), at(f1 + 0.4), lite)
                continue
            for p, q in ((f0 - 0.4, c + 1.6), (c - 1.6, f1 + 0.4)):
                if p - q > 0.3:
                    rail(s, at(p), at(q), lite)
            for f in (c + 1.45, c - 1.45):
                if min(abs(f - f0), abs(f - f1)) > 0.9:
                    pier(s, g, flush(0.8), -f, high(f), False, lite, 0.8)
        for f, _ in LINE[1:]:
            pier(s, g, flush(1.0), -max(f, 62.8), high(f), True, lite)
        for f0, f1 in rests[:-1]:
            colours(s, g, sg * (RAIL + 0.55), -f0 + 0.6, high(f0), lite)
        # At the foot a dragon on each side.
        brick(s, turned(0, sg * 7.3, -154.4), -1.5, 1.5, -1.5, 1.5, -37, -31.6, STEP)
        brick(s, turned(0, sg * 7.3, -154.4), -1.7, 1.7, -1.7, 1.7, -31.6, -31.25, PALE)
        brick(s, turned(0, sg * 7.3, -154.4), -1.55, 1.55, -1.55, 1.55, -32.1, -31.95, GOLD)
        for x in (6.2, 8.4):
            if lite:
                spin(g, [(0.2, -31.15), (0.24, -30.6)], 4, WARM, (sg * x, -155.6, 0), smooth_=False)
            else:
                lamp(s, g, sg * x, -155.6, -31.25, 1.5, math.pi / 4)
        cs.drake(s, turned(-14 * sg, sg * 7.3, -154.4, -31.25) @ np.diag([3.7, 3.7, 3.7, 1.0]), tint(IVORY, 0.9), 3 if lite else 8)
    # Green beside the steps, gardens beside the green. On the side of the people's stair they end where that one begins.
    for sg, f0, f1, seed, gate in ((-1, 153.0, 121.2, 21, 137.6), (-1, 121.2, 102.3, 22, 118.7), (-1, 102.3, 84.7, 23, 99.8), (-1, 84.7, 62.4, 24, 82.2), (1, 153.0, 121.2, 25, 137.6), (1, 121.2, 102.35, 26, 118.7), (1, 94.1, 62.4, 28, None)):
        strip(s, g, sg, f0, f1, lite, seed, gate=gate)
    strip(s, g, 1, 97.3, 94.1, lite, 27, 7.9)
    # Where the strip begins, and where it breaks off beside the two dragons.
    for x0, x1, f, n in ((-STRIP, -RAIL, 153.0, -1), (RAIL, STRIP, 153.0, -1), (RAIL, STRIP, 102.35, 1), (RAIL, STRIP, 94.1, -1)):
        quad(s, (x0, -f, -38), (x1, -f, -38), (x1, -f, high(f) + 0.14), (x0, -f, high(f) + 0.14), STONE, (0, n, 0))
    for sg, f0, f1, y, seed in GARDENS:
        garden(s, g, sg, f0, f1, y - TOP, lite, seed)
    return s, g


# Side, from, to (metres from the castle), height over the sea, seed.
GARDENS = [(-1, 149.4, 140.1, 27.6, 31), (1, 149.4, 140.1, 27.6, 32), (-1, 140.1, 121.2, 31.35, 33), (1, 140.1, 121.2, 31.35, 34), (-1, 121.2, 102.3, 38.35, 35), (1, 121.2, 102.35, 38.35, 36), (-1, 102.3, 84.7, 45.35, 37), (-1, 84.7, 72.0, 51.9, 38)]


# ---------------------------------------------------------------- the Knights' Court


BRASS = (*srgb(0xC8963E), 0.0)
LIT = (*srgb(0xFFC56E), 0.0)
TEAL = (*srgb(0x4FA69A), 0.0)
# The arcade's inside: stone that has had lamp light on it for three hundred years.
AMBER = (*srgb(0xE9CC9A), 1.0)
DECK = 1.5


def round_pane(s, g, cx, y, foot, hw, tall, lite, glass=LIT, col=PALE, bars=True):
    """A round-headed window that looks to -y."""
    spring = foot + tall - hw
    n = 6 if lite else 12
    a = np.linspace(0, math.pi, n + 1)
    v = np.concatenate([[(cx, y, foot + tall * 0.5), (cx - hw, y, foot), (cx + hw, y, foot)], np.column_stack([cx + hw * np.cos(a), np.full(n + 1, y), spring + hw * np.sin(a)])])
    m = len(v)
    g.add(v, [[0, i, i + 1] for i in range(1, m - 1)] + [[0, m - 1, 1]], glass, n=np.tile([0, -1.0, 0], (m, 1)))
    if lite:
        return
    hb.arc(s, cx, spring, hw, hw + 0.2, y - 0.16, y + 0.04, col, n=10)
    for sg in (-1, 1):
        brick(s, I, *sorted((cx + sg * hw, cx + sg * (hw + 0.2))), y - 0.16, y + 0.04, foot, spring, col)
    brick(s, I, cx - hw - 0.3, cx + hw + 0.3, y - 0.3, y + 0.04, foot - 0.18, foot, col)
    if bars:
        brick(s, I, cx - 0.04, cx + 0.04, y - 0.07, y, foot, foot + tall, IRON)
        for z in np.arange(foot + 0.8, spring + 0.1, 0.8):
            brick(s, I, cx - hw, cx + hw, y - 0.06, y, z - 0.03, z + 0.03, IRON)


def great_door(s, g, h, y, foot, hw, tall, lite):
    """Two leaves of glass in brass: rays that rise from the sill like a closed wing, the country's sign over them. It stays shut."""
    spring = foot + tall - hw
    round_pane(h, h, 0, y, foot, hw, tall, lite, TEAL, BRASS, False)
    bar = lambda a, b, w, c=BRASS, o=0.1: skew3(h, a, b, w, y - o, c)
    if lite:
        bar((0, foot), (0, spring), 0.14)
        return
    for sg in (-1, 1):
        bar((sg * 0.07, foot), (sg * 0.07, spring), 0.1)
        bar((sg * (hw - 0.09), foot), (sg * (hw - 0.09), spring), 0.18)
        bar((sg * 0.05, foot + 0.12), (sg * hw, foot + 0.12), 0.26)
        # A panel of warm glass low down between the rays.
        for x0, x1 in ((0.12, 0.62), (0.76, hw - 0.2)):
            quad(g, (sg * x0, y - 0.02, foot + 0.3), (sg * x1, y - 0.02, foot + 0.3), (sg * x1, y - 0.02, foot + 1.0), (sg * x0, y - 0.02, foot + 1.0), LIT, (0, -1, 0))
        bar((sg * 0.05, foot + 1.06), (sg * hw, foot + 1.06), 0.1)
        for i, (x, z) in enumerate(((hw * 0.98, 0.45), (hw * 0.98, 0.66), (hw * 0.98, 0.88), (hw * 0.62, 1.0))):
            bar((sg * 0.1, foot + 1.1 + i * 0.16), (sg * x, foot + 1.1 + (spring - foot - 1.1) * z), 0.075)
        # What one pulls at.
        spin(s, [(0.001, foot + 1.2), (0.045, foot + 1.24), (0.045, foot + 2.1), (0.001, foot + 2.14)], 6, GOLD, (sg * 0.24, y - 0.24, 0))
    brick(s, I, -hw, hw, y - 0.14, y, spring - 0.1, spring + 0.1, BRASS)
    disc(h, 0, y - 0.05, spring + hw * 0.46, 0, hw * 0.4, 0.1, CRIMSON, 18)
    disc(h, 0, y - 0.05, spring + hw * 0.46, hw * 0.4, hw * 0.48, 0.16, GOLD, 18)
    cc.crest(h, I, 0, y - 0.18, spring + hw * 0.46, hw * 0.62)
    for i in range(7):
        a = math.pi * (i + 0.5) / 7
        bar((math.cos(a) * hw * 0.5, spring + hw * 0.46 + math.sin(a) * hw * 0.5 - hw * 0.2), (math.cos(a) * hw, spring + math.sin(a) * hw), 0.06)


def skew3(s, a, b, wide, y, col):
    """A flat bar on a wall that faces -y, from a to b (x, z)."""
    a, b = np.array(a, float), np.array(b, float)
    d = (b - a) / np.linalg.norm(b - a)
    n = np.array([-d[1], d[0]]) * wide / 2
    p = [(*(q),) for q in (a - n, b - n, b + n, a + n)]
    quad(s, *[(x, y, z) for x, z in p], col, (0, -1, 0))
    for u, v, o in ((p[0], p[1], -n), (p[2], p[3], n)):
        quad(s, (u[0], y, u[1]), (v[0], y, v[1]), (v[0], y + 0.12, v[1]), (u[0], y + 0.12, u[1]), tint(col, 0.75), (o[0], 0, o[1]))


def crystal(s, g, x, y, top, lite):
    """The hanging light: three rings of long prisms, longest in the middle, on brass."""
    spin(s, [(0.03, top - 0.9), (0.03, top)], 4, BRASS, (x, y, 0))
    for r, n, z, long in ((0.95, 14, top - 0.9, 1.1), (0.62, 10, top - 1.0, 1.8), (0.26, 6, top - 1.1, 2.7)):
        if lite:
            spin(g, [(r * 0.5, z - long), (r, z - long * 0.3), (r, z)], 5, LIT, (x, y, 0), smooth_=False)
            continue
        spin(s, [(r + 0.07, z), (r + 0.09, z + 0.08), (r - 0.05, z + 0.12)], 12, BRASS, (x, y, 0))
        for i in range(n):
            a = math.tau * i / n
            spin(g, [(0.001, z - long), (0.075, z - long + 0.16), (0.075, z)], 4, LIT if i % 2 else (*srgb(0xFFDFA0), 0.0), (x + math.cos(a) * r, y + math.sin(a) * r, 0), smooth_=False)


def planter(s, x, y, z, long, seed, lite):
    """A carved stone trough full of violet flowers."""
    brick(s, I, x - long / 2, x + long / 2, y - 0.6, y + 0.6, z - 1, z + 0.68, STEP)
    for y0, y1 in ((y - 0.7, y - 0.5), (y + 0.5, y + 0.7)):
        brick(s, I, x - long / 2 - 0.1, x + long / 2 + 0.1, y0, y1, z + 0.6, z + 0.78, PALE)
    for x0, x1 in ((x - long / 2 - 0.1, x - long / 2 + 0.1), (x + long / 2 - 0.1, x + long / 2 + 0.1)):
        brick(s, I, x0, x1, y - 0.7, y + 0.7, z + 0.6, z + 0.78, PALE)
    hedge(s, lambda u: (x - long / 2 + 0.12 + u, y, 0.0, 1.0), long - 0.24, z + 0.6, z + 1.12, 0.96, seed, lite, 10, None, 0.7)
    if lite:
        return
    # Heads of blossom, close together, over the green and down over the trough's edge.
    rnd = np.random.default_rng(seed)
    for _ in range(int(long * 38)):
        u, v = rnd.uniform(-long / 2, long / 2), rnd.uniform(-0.72, 0.6)
        h = z + 1.16 - max(0.0, abs(v) - 0.4) * 1.1 + rnd.uniform(-0.03, 0.1)
        leaf(s, (x + u, y + v, h), (rnd.normal() * 0.4, -0.7 + rnd.normal() * 0.3, 1), rnd.uniform(0.08, 0.14), srgb(VIOLET[rnd.integers(4)]), rnd.uniform(0, 6))


def court(lite):
    """The hall of the Knights' Court: an arcade to each side of a portal between four columns, slates with a dragon's back over it. Front to -y, the street at 0."""
    import caldrath_academy as ac
    ac.LITE = lite
    s, g, h = Soup(), Soup(), Soup()
    n = 5 if lite else 12
    # The deck it stands on, with a moulded edge; ten steps, the carpet, cheeks with a lantern each.
    brick(s, I, -11.2, 11.2, -5.0, 6.8, -3.5, DECK, STONE)
    quad(s, (-11.2, -5.0, DECK + 0.02), (11.2, -5.0, DECK + 0.02), (11.2, 6.8, DECK + 0.02), (-11.2, 6.8, DECK + 0.02), FLOOR, (0, 0, 1))
    for sg in (-1, 1):
        a, b = sorted((sg * 4.4, sg * 11.35))
        brick(s, I, a, b, -5.15, -4.75, DECK - 0.22, DECK + 0.05, PALE)
        if not lite:
            brick(s, I, a, b, -5.08, -4.9, DECK - 0.36, DECK - 0.26, GOLD)
    if lite:
        quad(s, (-4.4, -8.3, 0), (4.4, -8.3, 0), (4.4, -5.0, DECK), (-4.4, -5.0, DECK), tint(MARBLE_D, 0.95), (0, -0.5, 1))
        quad(s, (-1.7, -8.36, 0.05), (1.7, -8.36, 0.05), (1.7, -5.0, DECK + 0.07), (-1.7, -5.0, DECK + 0.07), tint(CRIMSON, 0.72), (0, -0.5, 1))
    else:
        for i in range(10):
            y, z = -8.3 + 0.33 * i, 0.15 * (i + 1)
            c = tint(MARBLE_D, 1.0 + 0.05 * (i % 3 - 1))
            for x0, x1, col, up, k in ((-4.4, -1.6, c, 0, 0.8), (1.6, 4.4, c, 0, 0.8), (-1.7, -1.4, tint(GOLD, 0.8), 0.035, 0.75), (1.4, 1.7, tint(GOLD, 0.8), 0.035, 0.75), (-1.4, 1.4, tint(CRIMSON, 0.72), 0.035, 0.75)):
                quad(s, (x0, y - up, z - 0.15), (x1, y - up, z - 0.15), (x1, y - up, z + up), (x0, y - up, z + up), tint(col, k), (0, -1, 0))
                quad(s, (x0, y - up, z + up), (x1, y - up, z + up), (x1, y + 0.33, z + up), (x0, y + 0.33, z + up), col, (0, 0, 1))
            if i % 3 == 1:
                for sg in (-1, 1):
                    quad(s, (sg * 0.7 - 0.16, y - 0.045, z - 0.055), (sg * 0.7, y - 0.045, z - 0.15), (sg * 0.7 + 0.16, y - 0.045, z - 0.055), (sg * 0.7, y - 0.045, z + 0.03), GOLD, (0, -1, 0))
    for x0, x1, c in ((-1.4, 1.4, tint(CRIMSON, 0.72)), (-1.7, -1.4, tint(GOLD, 0.8)), (1.4, 1.7, tint(GOLD, 0.8))):
        quad(s, (x0, -5.0, DECK + 0.05), (x1, -5.0, DECK + 0.05), (x1, 0.6, DECK + 0.05), (x0, 0.6, DECK + 0.05), c, (0, 0, 1))
    for sg in (-1, 1):
        skew(s, (sg * 4.8, -8.4, 0), (sg * 4.8, -5.0, DECK), 0.42, -1.6, 0.42, STEP)
        skew(s, (sg * 4.8, -8.4, 0), (sg * 4.8, -5.0, DECK), 0.5, 0.42, 0.56, PALE)
        pier(s, g, sg * 4.8, -8.75, -0.05, True, lite, 1.15)
        planter(s, sg * 8.2, -6.1, 0.0, 4.6, 90 + sg, lite)
    # The house behind: ground floor in lamp light, a storey of tall windows over it.
    hole = [(0, 1.75, DECK + 4.0)]
    hb.arch_wall(h, -4.5, 4.5, DECK, 9.2, 0, 0.8, hole, AMBER, n, False)
    quad(s, (-4.5, 0, 9.2), (4.5, 0, 9.2), (4.5, 0, 11), (-4.5, 0, 11), STONE, (0, -1, 0))
    if lite:
        # What one is stopped by: the shut door, the walls.
        quad(s, (-10.6, 0.06, DECK), (10.6, 0.06, DECK), (10.6, 0.06, 9), (-10.6, 0.06, 9), STONE, (0, -1, 0))
    for sg in (-1, 1):
        a, b = sorted((sg * 4.5, sg * 10.6))
        quad(h, (a, 0, DECK), (b, 0, DECK), (b, 0, 6.2), (a, 0, 6.2), AMBER, (0, -1, 0))
        quad(s, (a, 0, 6.2), (b, 0, 6.2), (b, 0, 11.0), (a, 0, 11.0), STONE, (0, -1, 0))
        quad(s, (sg * 10.6, 0, -3), (sg * 10.6, 6.5, -3), (sg * 10.6, 6.5, 11), (sg * 10.6, 0, 11), STONE, (sg, 0, 0))
        for x in (6.15, 9.0):
            round_pane(h, g, sg * x, -0.02, DECK + 0.9, 0.62, 2.9, lite, col=PALE)
        for x in (5.9, 7.6, 9.3):
            round_pane(s, g, sg * x, -0.02, 8.0, 0.46, 2.2, lite)
        for x, y in ((10.6, 1.8), (10.6, 4.6)):
            q, p = Soup(), Soup()
            round_pane(q, p, 0, 0, 2.6, 0.6, 2.7, lite)
            round_pane(q, p, 0, 0, 8.0, 0.46, 2.2, lite)
            M = turned(90 * sg, sg * (x + 0.01), y)
            s.merge(q, M)
            g.merge(p, M)
        # Corner stones, and a band where the storeys meet.
        brick(s, I, *sorted((sg * 10.1, sg * 10.8)), -0.15, 0.5, 6.2, 11.0, PALE)
        brick(s, I, a, b, -0.2, 0.1, 10.55, 11.0, PALE)
    quad(s, (-10.6, 6.5, -3), (10.6, 6.5, -3), (10.6, 6.5, 11), (-10.6, 6.5, 11), STONE, (0, 1, 0))
    ac.roof(s, turned(0, 0, 3.25), -10.6, 10.6, 3.35, 11.0, 5.6, spine=1.3, horns=True, sides=3)
    # The arcade: round arches on piers to the front and at both ends, a warm vault, a lean-to of slates.
    for sg in (-1, 1):
        a, b = sorted((sg * 4.6, sg * 10.6))
        hb.arch_wall(s, a, b, DECK, 6.3, -3.8, -3.15, [(sg * 6.15, 1.15, DECK + 2.7), (sg * 9.0, 1.15, DECK + 2.7)], STONE, n)
        q = Soup()
        hb.arch_wall(q, -3.15, 0, DECK, 6.3, 0, 0.6, [(-1.6, 1.0, DECK + 2.7)], STONE, n, False)
        # Its own x runs into the house.
        s.merge(q, np.array([[0, -sg, 0, sg * 10.6], [1.0, 0, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]]))
        quad(h, (a, -3.2, 5.6), (b, -3.2, 5.6), (b, 0, 5.6), (a, 0, 5.6), AMBER, (0, 0, -1))
        quad(s, (a - 0.35, -4.3, 6.2), (b + 0.35, -4.3, 6.2), (b + 0.35, 0.1, 7.85), (a - 0.35, 0.1, 7.85), cc.SLATE, (0, -0.4, 1))
        quad(s, (a - 0.35, -4.3, 6.2), (b + 0.35, -4.3, 6.2), (b + 0.35, -3.6, 6.1), (a - 0.35, -3.6, 6.1), PALE, (0, 0, -1))
        for x, k in ((a - 0.3, -1), (b + 0.3, 1)):
            s.add(np.array([(x, -4.25, 6.1), (x, 0.1, 6.1), (x, 0.1, 7.8)]), [[0, 1, 2]], STONE, n=np.tile([float(k), 0, 0], (3, 1)))
        brick(s, I, a - 0.4, b + 0.4, -4.4, -4.2, 6.0, 6.28, PALE)
        for x in (6.15, 9.0):
            if lite:
                spin(g, [(0.16, 4.3), (0.2, 4.8)], 4, WARM, (sg * x, -1.7, 0), smooth_=False)
                continue
            hb.arc(s, sg * x, DECK + 2.7, 1.15, 1.38, -3.92, -3.75, PALE, n=10)
            brick(s, I, sg * x - 0.16, sg * x + 0.16, -3.98, -3.7, DECK + 3.75, DECK + 4.3, PALE)
            # A lantern hangs in each arch.
            spin(s, [(0.02, 5.0), (0.02, 5.6)], 4, IRON, (sg * x, -1.7, 0))
            spin(g, [(0.13, 4.25), (0.19, 4.75)], 6, WARM, (sg * x, -1.7, 0), smooth_=False)
            spin(s, [(0.24, 4.74), (0.1, 4.95), (0.02, 5.02)], 6, IRON, (sg * x, -1.7, 0), smooth_=False)
            spin(s, [(0.001, 4.14), (0.16, 4.2), (0.15, 4.26)], 6, IRON, (sg * x, -1.7, 0), smooth_=False)
        if not lite:
            brick(s, I, a, b, -3.86, -3.7, 5.86, 5.98, GOLD)
            for x in (4.8, 7.575, 10.35):
                w = 0.28
                brick(s, I, sg * x - w - 0.06, sg * x + w + 0.06, -3.98, -3.05, DECK, DECK + 0.42, PALE)
                brick(s, I, sg * x - w - 0.05, sg * x + w + 0.05, -3.96, -3.05, DECK + 2.52, DECK + 2.74, PALE)
    # The portal: four columns as tall as the house, a gable with the white dragon, the crystal light in it.
    for sg in (-1, 1):
        for y in (-3.7, -0.35):
            spin(h if y > -1 else s, [(0.62, DECK), (0.62, DECK + 0.25), (0.5, DECK + 0.4), (0.42, DECK + 0.55), (0.37, 8.5), (0.46, 8.7), (0.62, 9.05), (0.62, 9.2)], 8 if lite else 14, PALE, (sg * 3.55, y, 0), smooth_=not lite)
            if not lite:
                spin(s, [(0.45, DECK + 0.6), (0.47, DECK + 0.7), (0.42, DECK + 0.8)], 14, GOLD, (sg * 3.55, y, 0))
                spin(s, [(0.4, 8.42), (0.5, 8.52), (0.42, 8.62)], 14, GOLD, (sg * 3.55, y, 0))
    brick(s, I, -4.35, 4.35, -4.35, 0.2, 9.2, 10.1, STONE)
    quad(h, (-4.35, -4.35, 9.2), (4.35, -4.35, 9.2), (4.35, 0.2, 9.2), (-4.35, 0.2, 9.2), AMBER, (0, 0, -1))
    brick(s, I, -4.55, 4.55, -4.55, 0.2, 9.95, 10.2, PALE)
    if not lite:
        brick(s, I, -4.4, 4.4, -4.42, -4.3, 9.42, 9.54, GOLD)
    s.add(np.array([(-4.4, -4.3, 10.2), (4.4, -4.3, 10.2), (0, -4.3, 13.9)]), [[0, 1, 2]], STONE, n=np.tile([0, -1.0, 0], (3, 1)))
    for sg in (-1, 1):
        quad(s, (sg * 5.0, -4.75, 9.95), (sg * 5.0, 3.0, 9.95), (0, 3.0, 14.3), (0, -4.75, 14.3), cc.SLATE, (sg * 0.65, 0, 0.75))
        quad(s, (sg * 5.0, -4.75, 9.95), (0, -4.75, 14.3), (0, -4.75, 13.75), (sg * 4.4, -4.75, 9.95), PALE, (0, -1, 0))
    cc.horn(s, (0, -4.6, 14.2), (0, -1), 1.7, 0.24, IVORY, 0.6, 2 if lite else 5)
    disc(s, 0, -4.3, 11.55, 0, 1.0, 0.08, CRIMSON, 8 if lite else 24)
    if not lite:
        disc(s, 0, -4.3, 11.55, 1.0, 1.16, 0.18, GOLD, 24)
        cc.crest(s, I, 0, -4.42, 11.55, 1.55)
        # Two orders of mouldings round the door, gold between them.
        for r, wide, out, c in ((1.75, 0.26, 0.34, PALE), (2.01, 0.1, 0.4, GOLD), (2.11, 0.3, 0.24, PALE)):
            hb.arc(h, 0, DECK + 4.0, r, r + wide, -out, 0.02, c, n=16)
            for sg in (-1, 1):
                brick(h, I, *sorted((sg * r, sg * (r + wide))), -out, 0.02, DECK, DECK + 4.0, c)
    great_door(s, g, h, 0.7, DECK + 0.05, 1.72, 5.6, lite)
    crystal(s, g, 0, -2.1, 9.2, lite)
    ac.LITE = False
    return s, g, None, h


# ---------------------------------------------------------------- all of it


def pair(name, make_):
    for tag in ("", "-lite"):
        s, g, *more = make_(bool(tag))
        w, h = [*more, None, None][:2]
        put(name + tag, s)
        if g.v:
            put(f"{name}{tag}-glass", g)
        if w:
            put(f"{name}{tag}-water", w)
        if h:
            put(f"{name}{tag}-warm", h)


def main():
    kit.fresh(kit.Mood())
    pair("cd-fountain-great", fountain)
    pair("cd-ascent", ascent)
    pair("cd-court", court)
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(filepath=ARGS[0], export_format="GLB", use_selection=True, export_yup=True, export_normals=True, export_texcoords=False, export_materials="NONE", export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_animations=False, export_extras=True, export_lights=False)
    print("way", hb.total, "triangles")


if __name__ == "__main__":
    main()
