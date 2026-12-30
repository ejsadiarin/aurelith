"""From the market up to Caldrath's castle (#274): blender -b --python-exit-code 1 -P caldrath_way.py -- <raw.glb>

`cd-fountain-great`: the market's two fountains, three tiers of dragon scales with water falling between them.
Parts as in caldrath_city.py: `-lite` from afar and to walk against, `-glass` what is lit by night. `-water` is drawn by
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
from kit import Soup, srgb

ARGS = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
I = np.eye(4)
MARBLE = (*srgb(0xE4DCCB), 0.0)
STEP = (*srgb(0xD3C8B2), 1.0)
MARBLE_D = (*srgb(0xC9C0AE), 0.0)
IRON = (*srgb(0x3A3638), 0.0)
# A scale's belly hangs over the water and has its colour.
UNDER = (*srgb(0x8FC2CC), 0.0)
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


def hedge(s, at, long, z0, z1, wide, seed, lite=False, leaves=24.0, flower=None):
    """Clipped box: `at(u)` gives the middle line's x, y and the way out for u in metres, or a height as fourth to follow a slope."""
    rnd = np.random.default_rng(seed)
    if lite:
        n, cols = max(1, round(long / 2.4)), [srgb(LEAVES[1])] * 5
    else:
        n, cols = max(1, round(long / 0.34)), [srgb(c) for c in LEAVES]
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
                quad(s, a[j], a[j + 1], b[j + 1], b[j], (*np.array(cols[0]) * (0.66 + 0.46 * up), 0.0), np.array(a[j]) + a[j + 1] - np.mean(a, 0) * 2)
    else:
        # One soft skin, light on its top, mottled; the leaves on it do the rest.
        v = np.array(row)
        o = v - (v[:, :1] + v[:, -1:]) / 2 - [0, 0, (z1 - z0) * 0.45]
        up = (np.array([q[1] for q in prof]) - z0) / (z1 - z0)
        mix = rnd.random((n + 1, many + 1, 1))
        c = (np.array(cols[0]) * (1 - mix) + np.array(cols[3]) * mix) * (0.62 + 0.42 * up)[None, :, None]
        k = np.arange(many)
        f = np.concatenate([np.stack([i * (many + 1) + k, i * (many + 1) + k + 1, (i + 1) * (many + 1) + k + 1, (i + 1) * (many + 1) + k], 1) for i in range(n)])
        s.add(v.reshape(-1, 3), f, np.concatenate([c, np.zeros((n + 1, many + 1, 1))], 2).reshape(-1, 4), n=(o / np.linalg.norm(o, axis=2, keepdims=True)).reshape(-1, 3))
    for e, sg in ((row[0], row[1]), (row[-1], row[-2])):
        o = np.mean(e, 0) - np.mean(sg, 0)
        s.add(np.array(e), [[0, i, i + 1] for i in range(1, many)], (*cols[0], 0.0), n=np.tile(o / np.linalg.norm(o), (many + 1, 1)))
    if lite:
        return
    for _ in range(int(long * leaves)):
        x, y, ox, oy, *h = at(rnd.uniform(0, long))
        top = rnd.random() < 0.6
        sg = 1 if rnd.random() < 0.5 else -1
        r = rnd.uniform(-0.5, 0.5) * wide if top else sg * wide * 0.52
        z = z1 + 0.02 if top else rnd.uniform(z0 + 0.1, z1)
        col = srgb(flower[rnd.integers(len(flower))]) if flower and rnd.random() < 0.55 else np.array(srgb(LEAVES[rnd.integers(1, 4)])) * rnd.uniform(1.0, 1.35)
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


def scales(s, r0, r1, z, n, drop, turn=0.0, lite=False, curl=0.16, col=MARBLE):
    """A ring of dragon scales that lean out over the water, a ridge down each, their edges gilded, the tips curled up."""
    us = np.array([-1, 0, 1.0]) if lite else np.array([-1, -0.84, -0.45, 0, 0.45, 0.84, 1])
    ts = np.linspace(0, 1, 4 if lite else 8)
    wide = math.pi / n * 1.16
    for i in range(n):
        mid = turn + i * math.tau / n
        rows, cols = [], []
        for t in ts:
            half = wide * math.sqrt(max(0.0, 1 - max(0.0, (t - 0.38) / 0.62) ** 2.3)) + 0.012
            row = []
            for u in us:
                r = r0 + (r1 - r0) * t
                h = z + 0.16 * math.sin(math.pi * min(1.0, t * 1.5)) - drop * t ** 2.1 + curl * max(0.0, t - 0.8) ** 1.2 * 6 - 0.34 * abs(u) ** 1.8 * (0.35 + t) * (r1 - r0) * 0.3
                a = mid + u * half
                row.append((math.cos(a) * r, math.sin(a) * r, h))
                k = 1.05 - 0.12 * abs(u) + 0.05 * (abs(u) < 0.1)
                cols.append(tint(GOLD, 0.95) if (abs(u) == 1 and t > 0.25) or t > 0.97 else tint(col, k))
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
    for r0, r1, z, z0, folds, m, out, drop in ((3.42, 3.6, 4.1, 0.86, 11, 9, 4.75, 0.95), (2.12, 2.24, 7.0, 4.3, 8, 8, 3.1, 0.72), (1.14, 1.22, 9.55, 7.2, 5, 7, 1.85, 0.5)):
        curtain(w, r0, r1, z + 0.02, z0, 56, folds, lite, {11: 24, 8: 16, 5: 10}[folds])
        # Two rows of scales, the upper ones shorter and set between the lower.
        scales(s, r0 * 0.5, out, z + 0.34, m, drop, 0.0, lite, 0.1 + out * 0.03)
        if not lite:
            scales(s, r0 * 0.42, r0 + (out - r0) * 0.45, z + 0.52, m, drop * 0.7, math.pi / m, lite, 0.08, tint(MARBLE, 1.04))
    # The white dragon over it all.
    spin(s, [(0.9, 9.7), (0.7, 10.15), (0.95, 10.35), (0.95, 10.5), (0.01, 10.5)], 8 if lite else 14, tint(GOLD, 1.0), smooth_=False)
    cs.drake(s, turned(0, 0, 0, 10.5) @ np.diag([2.6, 2.6, 2.6, 1.0]), tint(IVORY, 0.92), 3 if lite else 8)
    return s, g, w


# ---------------------------------------------------------------- all of it


def pair(name, make_):
    for tag in ("", "-lite"):
        s, g, *w = make_(bool(tag))
        put(name + tag, s)
        if g.v:
            put(f"{name}{tag}-glass", g)
        if w:
            put(f"{name}{tag}-water", w[0])


def main():
    kit.fresh(kit.Mood())
    pair("cd-fountain-great", fountain)
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(filepath=ARGS[0], export_format="GLB", use_selection=True, export_yup=True, export_normals=True, export_texcoords=False, export_materials="NONE", export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_animations=False, export_extras=True, export_lights=False)
    print("way", hb.total, "triangles")


if __name__ == "__main__":
    main()
