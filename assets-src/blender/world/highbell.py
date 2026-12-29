"""Highbell and the Bell Coast (#239): blender -b -P highbell.py -- <raw.glb> [preview.png]

White stone, blue bands, gold trims: aqueduct, bridge, court, the gate with its
fan of glass, domes, towers, the houses on the rock, lamps, bells, a tent.
z up, fronts face -y. Vertex colour alpha tells the shader (src/world/anime/masonry.ts)
what a surface is: 1 cut stone, 0.75 laid slabs, 0.5 the round floor, 0.25 roof tiles, 0 plain.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import numpy as np

import build
import houses
import kit
from build import beam, block, lathe
from kit import Soup, place, srgb
from plants import tube

build.DETAIL = 0.0
ARGS = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
STONE = (*srgb(0xE6DCC6), 1.0)
STONE_D = (*srgb(0xCFC3AC), 1.0)
PALE = (*srgb(0xF2EADA), 0.0)
SLAB = (*srgb(0xCFC8B8), 0.75)
ROUND = (*srgb(0xC9C4B8), 0.5)
BLUE = (*srgb(0x2B2F9E), 0.0)
TILE = (*srgb(0x2A32A8), 0.25)
GOLD = (*srgb(0xE0A93A), 0.0)
BRONZE = (*srgb(0xC98A3C), 0.0)
WOOD = (*srgb(0x7A4E2E), 0.0)
IRON = (*srgb(0x4A3A3A), 0.0)
ORANGE = (*srgb(0xF0A028), 0.0)
DARK = (*srgb(0x39406E), 0.0)
total = 0


def put(name, *soups):
    global total
    s = soups[0]
    if not name.endswith("-rock"):
        wind(s)
    place(s.mesh(name), name=name)
    total += s.tris()
    print(f"{name:14s} {s.tris()}")


def wind(s):
    """Every face turns the way its normals look."""
    v, n = s.verts(), np.concatenate(s.n)
    for i, f in enumerate(s.f):
        k = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
        if f.shape[1] == 4:
            k = k + np.cross(v[f[:, 2]] - v[f[:, 0]], v[f[:, 3]] - v[f[:, 0]])
        back = (k * n[f].mean(1)).sum(1) < 0
        g = f.copy()
        g[back] = f[back][:, ::-1]
        s.f[i] = g


def quad(s, a, b, c, d, col, n=None):
    v = np.array([a, b, c, d], np.float64)
    k = np.cross(v[1] - v[0], v[2] - v[0])
    k = k / max(np.linalg.norm(k), 1e-9)
    f = [[0, 1, 2, 3]]
    if n is not None and np.dot(k, n) < 0:
        f, k = [[3, 2, 1, 0]], -k
    s.add(v, f, col, n=np.repeat(k[None], 4, 0))


def box(s, x0, x1, y0, y1, z0, z1, col, bevel=0.06):
    """`block` keeps three channels: the fourth is put back."""
    t = Soup()
    block(t, ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), (abs(x1 - x0), abs(y1 - y0), abs(z1 - z0)), col[:3], bevel=bevel, light=0.03)
    mark(t, col[3])
    s.merge(t)


def mark(t, a):
    t.c = [np.concatenate([c[:, :3], np.full((len(c), 1), a, np.float32)], 1) for c in t.c]


def spin(s, prof, sides, col, at=(0, 0, 0), smooth_=True, turn=0.0):
    t = Soup()
    lathe(t, [(p[0], p[1], *([p[2][:3]] if len(p) > 2 else [])) for p in prof], sides, col[:3], at, smooth_, turn=turn)
    mark(t, col[3])
    s.merge(t)


def arch_wall(s, x0, x1, z0, z1, y0, y1, holes, col, n=14, ends=True):
    """A wall from y0 (front) to y1 with round-headed holes [(middle, half width, spring height)] open to its foot."""
    def both(xa, xb, za, zb):  # bottom edge from (xa, za) to (xb, zb), up to z1
        quad(s, (xa, y0, za), (xb, y0, zb), (xb, y0, z1), (xa, y0, z1), col, (0, -1, 0))
        quad(s, (xa, y1, za), (xb, y1, zb), (xb, y1, z1), (xa, y1, z1), col, (0, 1, 0))

    x = x0
    for cx, hw, spring in sorted(holes):
        if cx - hw > x + 1e-4:
            both(x, cx - hw, z0, z0)
        a = np.linspace(math.pi, 0, n + 1)
        px, pz = cx + hw * np.cos(a), spring + hw * np.sin(a)
        for i in range(n):
            both(px[i], px[i + 1], pz[i], pz[i + 1])
        v = np.concatenate([np.stack([px, np.full(n + 1, y), pz], 1) for y in (y0, y1)])
        nn = np.tile(np.stack([-np.cos(a), a * 0, -np.sin(a)], 1), (2, 1))
        k = np.arange(n)
        s.add(v, np.stack([k, k + 1, k + n + 2, k + n + 1], 1), build.shade(col[:3], 0.9) + (col[3],), n=nn)
        for sx in (-1, 1):
            q = cx + sx * hw
            quad(s, (q, y0, z0), (q, y1, z0), (q, y1, spring), (q, y0, spring), col, (-sx, 0, 0))
        x = cx + hw
    if x1 > x + 1e-4:
        both(x, x1, z0, z0)
    quad(s, (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1), col, (0, 0, 1))
    if ends:
        for q, sg in ((x0, -1), (x1, 1)):
            quad(s, (q, y0, z0), (q, y1, z0), (q, y1, z1), (q, y0, z1), col, (sg, 0, 0))


def arc(s, cx, cz, r0, r1, y0, y1, col, a0=0.0, a1=math.pi, n=20):
    """A flat ring standing proud of a wall: front, outer and inner faces."""
    a = np.linspace(a0, a1, n + 1)
    ring = lambda r, y: np.stack([cx + r * np.cos(a), np.full(n + 1, y), cz + r * np.sin(a)], 1)
    k = np.arange(n)
    m = n + 1
    f = np.stack([k, k + 1, k + m + 1, k + m], 1)
    out = np.stack([np.cos(a), a * 0, np.sin(a)], 1)
    front = np.tile([0, -1.0, 0], (2 * m, 1))
    for y, sg in ((y0, 1), (y1, -1)):
        s.add(np.concatenate([ring(r0, y), ring(r1, y)]), f if sg > 0 else f[:, ::-1], col, n=front * sg)
    s.add(np.concatenate([ring(r1, y0), ring(r1, y1)]), f, col, n=np.tile(out, (2, 1)))
    s.add(np.concatenate([ring(r0, y0), ring(r0, y1)]), f[:, ::-1], col, n=np.tile(-out, (2, 1)))


def star(s, at, r, col, points=8, y=-1, thin=0.3):
    """A pointed star, each ray folded along its middle; faces y."""
    x, yy, z = at
    for i in range(points):
        a = math.pi / 2 + i * math.tau / points
        far = r if i % 2 == 0 else r * 0.62
        tip = (x + math.cos(a) * far, yy, z + math.sin(a) * far)
        mid = (x, yy + y * r * 0.12, z)
        for sg in (-1, 1):
            b = a + sg * math.pi / points
            side = (x + math.cos(b) * r * thin, yy, z + math.sin(b) * r * thin)
            v = np.array([mid, tip, side])
            k = np.cross(v[1] - v[0], v[2] - v[0])
            k /= np.linalg.norm(k)
            f = [[0, 1, 2]]
            if k[1] * y < 0:
                f, k = [[0, 2, 1]], -k
            s.add(v, f, build.shade(col[:3], 1.08 if sg > 0 else 0.82) + (0.0,), n=np.repeat(k[None], 3, 0))


def diamond(s, x, y, z, r, col=BLUE, inner=GOLD):
    for k, c, o in ((1.0, col, 0.03), (0.42, inner, 0.05)):
        v = np.array([(x - r * k, y - o, z), (x, y - o, z - r * k), (x + r * k, y - o, z), (x, y - o, z + r * k)])
        s.add(v, [[0, 1, 2, 3]], c, n=np.tile([0, -1.0, 0], (4, 1)))


def flag(s, x, y, z, size=1.0, turn=0.35):
    """A swallow-tailed pennant that has caught the wind."""
    n = 10
    u = np.linspace(0, 1, n)
    d = np.array([math.cos(turn), math.sin(turn)])
    wave = np.sin(u * 6.5) * 0.16 * size * u ** 0.5
    v, c = [], []
    for k in (0, 0.5, 1):
        ln = 2.3 * size * (1 if k != 0.5 else 0.74)
        px = x + d[0] * u * ln - d[1] * wave
        py = y + d[1] * u * ln + d[0] * wave
        v.append(np.stack([px, py, z - k * 1.05 * size - u * 0.18 * size], 1))
    v = np.concatenate(v)
    k = np.arange(n - 1)
    f = np.concatenate([np.stack([k + j * n, k + 1 + j * n, k + 1 + (j + 1) * n, k + (j + 1) * n], 1) for j in (0, 1)])
    nn = np.tile([-d[1], d[0], 0.15], (len(v), 1))
    s.add(v, f, ORANGE, n=nn)
    s.add(v, f[:, ::-1], build.shade(ORANGE[:3], 0.85) + (0.0,), n=-nn)


def dome(s, at, r, h, ribs=8, ball=True, pennant=0.0):
    x, y, z = at
    a = np.linspace(0, math.pi / 2, 11)
    prof = [(r * math.cos(t) ** 0.9 + 0.001, z + h * math.sin(t)) for t in a]
    spin(s, prof, 28, TILE, (x, y, 0))
    spin(s, [(r * 1.0, z - r * 0.1), (r * 1.09, z - r * 0.08), (r * 1.09, z + r * 0.03), (r * 0.98, z + r * 0.05)], 28, GOLD, (x, y, 0))
    for i in range(ribs):
        t = i * math.tau / ribs
        pts = np.array([(x + math.cos(t) * p[0] * 1.01, y + math.sin(t) * p[0] * 1.01, p[1] + 0.02) for p in prof])
        q = Soup()
        tube(q, pts, np.full(len(pts), r * 0.028), (GOLD[:3], GOLD[:3]), 4, lump=0, tip=False)
        mark(q, 0.0)
        s.merge(q)
    top = z + h
    if ball:
        k = r * 0.11
        spin(s, [(0.001, top - k), (k * 1.5, top - k * 0.6), (k * 0.7, top + k * 0.2), (k * 1.05, top + k), (k * 0.6, top + k * 1.8), (k * 0.14, top + k * 2.4), (0.001, top + k * 5)], 10, GOLD, (x, y, 0))
    if pennant:
        spin(s, [(0.07, top), (0.05, top + 3.2 * pennant), (0.001, top + 3.3 * pennant)], 6, WOOD, (x, y, 0))
        flag(s, x, y, top + 3.1 * pennant, pennant)


def column(s, x, y, z0, z1, r, sides=12):
    spin(s, [(r * 1.5, z0), (r * 1.5, z0 + r * 0.6), (r * 1.1, z0 + r * 0.9), (r, z0 + r * 1.2), (r * 0.88, z1 - r * 1.3), (r * 1.15, z1 - r * 0.9), (r * 1.45, z1 - r * 0.4), (r * 1.45, z1)], sides, PALE, (x, y, 0))
    spin(s, [(r * 0.98, z1 - r * 2.2), (r * 1.06, z1 - r * 2.0), (r * 1.06, z1 - r * 1.5), (r * 0.96, z1 - r * 1.3)], sides, BLUE, (x, y, 0))


def rotunda(s, at, r, h, dome_h, n=10, pennant=0.0, floor=True):
    """A ring of columns under a dome."""
    x, y, z = at
    if floor:
        spin(s, [(r * 1.22, z - 0.5), (r * 1.22, z - 0.05), (r * 1.18, z), (0.001, z)], 28, STONE, (x, y, 0))
        spin(s, [(r * 1.23, z - 0.42), (r * 1.25, z - 0.4), (r * 1.25, z - 0.18), (r * 1.23, z - 0.16)], 28, BLUE, (x, y, 0))
    for i in range(n):
        a = (i + 0.5) * math.tau / n
        column(s, x + math.cos(a) * r * 0.94, y + math.sin(a) * r * 0.94, z, z + h, r * 0.085)
    spin(s, [(r * 0.8, z + h), (r * 1.05, z + h), (r * 1.05, z + h + r * 0.14), (r * 1.14, z + h + r * 0.18), (r * 1.14, z + h + r * 0.3), (r, z + h + r * 0.32)], 28, STONE, (x, y, 0))
    spin(s, [(r * 1.055, z + h + r * 0.03), (r * 1.07, z + h + r * 0.04), (r * 1.07, z + h + r * 0.11), (r * 1.055, z + h + r * 0.12)], 28, BLUE, (x, y, 0))
    dome(s, (x, y, z + h + r * 0.42), r, dome_h, pennant=pennant)


def bands(s, x0, x1, y0, y1, z, h=0.42, out=0.12):
    """Cornice: a pale lip and a blue band under it, all round."""
    box(s, x0 - out * 2, x1 + out * 2, y0 - out * 2, y1 + out * 2, z, z + h * 0.8, PALE)
    box(s, x0 - out, x1 + out, y0 - out, y1 + out, z - h, z, BLUE, 0.02)


def ivy(s, x, y, z, w, h, seed):
    t = Soup()
    houses.ivy(t, np.array([x, y, z]), np.array([1.0, 0, 0]), np.array([0, -1.0, 0]), w, h, seed, 2.2, 0.0)
    for i in range(len(t.v)):
        t.v[i] = np.array([x, y, z]) + (t.v[i] - np.array([x, y, z])) * np.array([1, 1, 1])
    mark(t, 0.0)
    s.merge(t)


def greens(s, pts, r, seed, flower=None):
    """Bushes on ledges: soft clumps of leaf."""
    rnd = np.random.default_rng(seed)
    for p in pts:
        p = np.array(p, float)
        for _ in range(4):
            c = p + rnd.normal(size=3) * r * np.array([0.6, 0.35, 0.2])
            k = r * rnd.uniform(0.45, 0.8)
            t = Soup()
            lathe(t, [(0.01, -0.5 * k), (0.8 * k, -0.25 * k), (k, 0.15 * k), (0.72 * k, 0.6 * k), (0.01, 0.82 * k)], 8, srgb([0x3E6B2E, 0x4F8236, 0x67983E][rnd.integers(3)]), c, wob=0.25, seed=int(rnd.integers(99)))
            mark(t, 0.0)
            s.merge(t)
        for _ in range(16):
            q = p + rnd.normal(size=3) * r * np.array([0.7, 0.45, 0.3]) + np.array([0, 0, r * 0.25])
            col = srgb([0x4C7E33, 0x74A544, 0x35602C][rnd.integers(3)]) if flower is None or rnd.random() < 0.45 else flower
            houses.leaf(s, q, rnd.normal(size=3) + np.array([0, -0.6, 0.8]), r * rnd.uniform(0.2, 0.36), col, rnd.uniform(0, 6))
    for i in range(len(s.c)):
        if s.c[i].shape[1] == 3:
            s.c[i] = np.concatenate([s.c[i], np.zeros((len(s.c[i]), 1), np.float32)], 1)


def window(s, x, y, z, w, h, col=DARK):
    """An arched window: dark glass in a pale frame."""
    n = 8
    a = np.linspace(0, math.pi, n + 1)
    hw = w / 2
    v = np.concatenate([[(x - hw, y - 0.02, z), (x + hw, y - 0.02, z)], np.stack([x + hw * np.cos(a), np.full(n + 1, y - 0.02), z + h - hw + hw * np.sin(a)], 1)])
    f = [[0, 1, 2]] + [[0, 2 + i, 3 + i] for i in range(n)]
    s.add(v, f, col, n=np.tile([0, -1.0, 0], (len(v), 1)))
    arc(s, x, z + h - hw, hw, hw * 1.25 + 0.05, y - 0.14, y, PALE, n=8)
    for sx in (-1, 1):
        box(s, x + sx * hw * 1.0, x + sx * (hw * 1.25 + 0.05), y - 0.14, y, z, z + h - hw, PALE, 0.02)
    box(s, x - hw * 1.5, x + hw * 1.5, y - 0.26, y, z - 0.2, z, PALE, 0.03)


# ------------------------------------------------------------------ pieces


def aqueduct():
    """One bay, 13 m; its walk is z = 0 and its piers go down into the land."""
    s = Soup()
    arch_wall(s, -6.5, 6.5, -30, 0, -1.7, 1.7, [(0, 4.6, -7.4)], STONE, 16, False)
    for y in (-1.7, 1.7):
        g = -1 if y < 0 else 1
        arc(s, 0, -7.4, 4.6, 5.25, min(y, y + g * 0.14), max(y, y + g * 0.14), PALE, n=16)
        box(s, -6.5, 6.5, min(y, y + g * 0.3), max(y, y + g * 0.3), -0.5, 0.0, PALE, 0.03)
        box(s, -6.5, 6.5, min(y, y + g * 0.16), max(y, y + g * 0.16), -1.05, -0.5, BLUE, 0.02)
        box(s, -6.5, 6.5, min(y, y - g * 0.4), max(y, y - g * 0.4), 0, 0.95, STONE, 0.05)
        box(s, -6.6, -6.0, min(y - g * 0.45, y + g * 0.1), max(y - g * 0.45, y + g * 0.1), 0, 1.3, PALE, 0.05)
    for x in (-6.5, 4.6):
        box(s, x - 0.0, x + 1.9, -2.0, 2.0, -7.9, -7.35, BLUE, 0.03)
        box(s, x - 0.0, x + 1.9, -2.1, 2.1, -7.35, -7.0, PALE, 0.03)
    diamond(s, -6.2, -1.7, -3.6, 0.7)
    t = Soup()
    diamond(t, 6.2, -1.7, -3.6, 0.7)
    s.merge(t, np.array([[-1, 0, 0, 0], [0, -1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1.0]]))
    put("hb-aqueduct", s)
    # Where a row of them ends: the pier's closed face.
    s = Soup()
    box(s, -0.6, 1.5, -1.95, 1.95, -30, -0.02, STONE, 0.1)
    box(s, -0.7, 1.65, -2.2, 2.2, -7.9, -7.35, BLUE, 0.03)
    box(s, -0.7, 1.75, -2.3, 2.3, -7.35, -7.0, PALE, 0.04)
    box(s, -0.6, 1.62, -2.1, 2.1, -1.05, -0.5, BLUE, 0.02)
    box(s, -0.6, 1.75, -2.2, 2.2, -0.5, 0.02, PALE, 0.03)
    box(s, 1.0, 1.55, -2.0, 2.0, 0, 0.95, STONE, 0.05)
    for y in (-1.8, 1.8):
        box(s, 0.75, 1.65, y - 0.4, y + 0.4, 0, 1.5, PALE, 0.05)
    put("hb-aqueduct-end", s)


def tall_arches():
    """The ruin on the road: three high arches, a gallery on them, a stair tower at the end."""
    s = Soup()
    arch_wall(s, -15, 12, -6, 17, -2, 2, [(-10.4, 3.4, 11.2), (-1.5, 3.4, 11.2), (7.4, 3.4, 11.2)], STONE, 16)
    for x in (-10.4, -1.5, 7.4):
        for y in (-2, 2):
            arc(s, x, 11.2, 3.4, 4.0, min(y, y * 1.08), max(y, y * 1.08), PALE, n=16)
    for x in (-15, -7, 1.9, 10.8):
        box(s, x - (0.1 if x < -14 else 0), x + (1.4 if x > 10 else 2.2 if x > -14 else 1.3), -2.25, 2.25, 10.6, 11.2, BLUE, 0.03)
    bands(s, -15, 12, -2, 2, 17)
    arch_wall(s, -11, 9, 17.3, 22, -1.4, 1.4, [(-8, 1.9, 18.9), (-3.2, 1.9, 18.9), (1.6, 1.9, 18.9), (6.4, 1.9, 18.9)], STONE, 10)
    bands(s, -11, 9, -1.4, 1.4, 22, 0.3)
    spin(s, [(2.7, -6), (2.6, 21), (2.9, 21.2), (2.9, 21.7), (0.1, 21.7)], 20, STONE, (13.6, 0, 0))
    spin(s, [(2.72, 16.6), (2.82, 16.7), (2.82, 17.1), (2.72, 17.2)], 20, BLUE, (13.6, 0, 0))
    rotunda(s, (13.6, 0, 22.0), 2.2, 2.6, 2.2, 8)
    for z in (3, 8, 13):
        window(s, 13.6, -2.62, z, 0.9, 2.4)
    greens(s, [(-9, -1.6, 22.6), (-6, -1.2, 22.7), (3, -1.2, 22.7), (-13.5, -1.4, 17.7), (10.2, -1.5, 17.8), (-3.2, -1.8, 17.7)], 1.0, 5)
    ivy(s, -14, -2.05, 9, 2.4, 8, 3)
    ivy(s, 3.0, -2.05, 12, 2.0, 5, 8)
    put("hb-ruin", s)


def bridge():
    """One bay of the great bridge, 10.7 m along x, deck at z = 0."""
    s = Soup()
    L, W = 10.7 / 2, 6.2
    arch_wall(s, -L, L, -11, -0.35, -W, W, [(0, 3.9, -6.0)], STONE_D, 14, False)
    quad(s, (-L, -W, 0), (L, -W, 0), (L, W, 0), (-L, W, 0), SLAB, (0, 0, 1))
    for g in (-1, 1):
        y = g * W
        lo, hi = lambda a, b: min(y + g * a, y + g * b), lambda a, b: max(y + g * a, y + g * b)
        arc(s, 0, -6.0, 3.9, 4.5, lo(0, 0.16), hi(0, 0.16), PALE, n=14)
        box(s, -L, L, lo(-0.1, 0.35), hi(-0.1, 0.35), -0.55, -0.1, PALE, 0.03)
        box(s, -L, L, lo(0, 0.2), hi(0, 0.2), -1.05, -0.55, BLUE, 0.02)
        # Parapet: a low blue-footed wall, stepped coping, a pier each bay.
        box(s, -L, L, lo(-0.62, -0.02), hi(-0.62, -0.02), 0, 0.2, BLUE, 0.02)
        box(s, -L, L, lo(-0.56, -0.08), hi(-0.56, -0.08), 0.2, 0.82, STONE, 0.03)
        for k in range(4):
            x = -L + (k + 0.5) * 2 * L / 4
            box(s, x - 1.2, x + 1.2, lo(-0.72, 0.08), hi(-0.72, 0.08), 0.82, 1.08, PALE, 0.05)
        box(s, -L - 0.75, -L + 0.75, lo(-0.95, 0.35), hi(-0.95, 0.35), -0.1, 1.15, STONE, 0.05)
        box(s, -L - 0.78, -L + 0.78, lo(-0.98, 0.38), hi(-0.98, 0.38), 0.62, 0.86, BLUE, 0.02)
        box(s, -L - 0.9, -L + 0.9, lo(-1.1, 0.5), hi(-1.1, 0.5), 1.15, 1.4, PALE, 0.06)
        for r0, r1, c in ((1.1, 1.18, GOLD), (1.18, 1.62, BLUE), (1.62, 1.7, GOLD)):
            quad(s, (-L, y - g * r0, 0.012), (L, y - g * r0, 0.012), (L, y - g * r1, 0.012), (-L, y - g * r1, 0.012), c, (0, 0, 1))
    put("hb-bridge", s)


def lamp():
    s, g = Soup(), Soup()
    box(s, -0.75, 0.75, -0.75, 0.75, 0, 1.0, STONE, 0.06)
    box(s, -0.8, 0.8, -0.8, 0.8, 0.55, 0.8, BLUE, 0.02)
    box(s, -0.92, 0.92, -0.92, 0.92, 1.0, 1.2, PALE, 0.05)
    spin(s, [(0.4, 1.2), (0.36, 1.35), (0.24, 1.5), (0.2, 3.1), (0.34, 3.25), (0.34, 3.35)], 8, WOOD, smooth_=False)
    spin(g, [(0.36, 3.35), (0.72, 3.8), (0.72, 4.75), (0.5, 4.95)], 8, (1.0, 0.8, 0.5, 0.0), smooth_=False)
    for i in range(8):
        a = i * math.tau / 8
        t = Soup()
        beam(t, (math.cos(a) * 0.74, math.sin(a) * 0.74, 3.78), (math.cos(a) * 0.74, math.sin(a) * 0.74, 4.8), 0.07, GOLD[:3])
        mark(t, 0)
        s.merge(t)
    spin(s, [(1.12, 4.78), (1.16, 4.86), (0.62, 5.35), (0.2, 5.75), (0.12, 5.9)], 8, TILE, smooth_=False)
    spin(s, [(0.06, 5.8), (0.05, 8.6), (0.12, 8.7), (0.001, 8.95)], 6, WOOD)
    flag(s, 0, 0, 8.5, 1.0)
    put("hb-lamp", s)
    put("hb-lamp-glow", g)


def gate():
    """The front of Highbell: a fan of glass 25 m wide under a dome, wings of arcades."""
    s, w = Soup(), Soup()
    R, base = 12.2, 7.4
    # Middle block.
    arch_wall(s, -17.5, 17.5, -4, 26, -3, 5, [(0, R, base)], STONE, 36)
    for r0, r1, out, c in ((R - 0.05, R + 0.5, 0.5, PALE), (R + 0.5, R + 0.75, 0.62, GOLD), (R + 0.75, R + 2.3, 0.5, BLUE), (R + 2.3, R + 2.55, 0.62, GOLD), (R + 2.55, R + 3.2, 0.45, PALE)):
        arc(s, 0, base, r0, r1, -3 - out, -3, c, n=40)
    for i in range(17):
        a = math.pi * (i + 0.5) / 17
        x, z = math.cos(a) * (R + 1.52), base + math.sin(a) * (R + 1.52)
        v = np.array([(x - 0.42, -3.56, z), (x, -3.56, z - 0.42), (x + 0.42, -3.56, z), (x, -3.56, z + 0.42)])
        s.add(v, [[0, 1, 2, 3]], PALE, n=np.tile([0, -1.0, 0], (4, 1)))
    for sx in (-1, 1):
        box(s, sx * R, sx * (R + 3.2), -3.6, -3, -4, base, STONE, 0.05)
        box(s, sx * (R - 0.1), sx * (R + 3.3), -3.7, -2.9, base - 0.9, base - 0.1, BLUE, 0.03)
        # Corner towers of the front.
        x = sx * 17.6
        box(s, x - 2.6, x + 2.6, -5.0, 6, -4, 27.5, STONE, 0.1)
        for z in (7.0, 18.0):
            box(s, x - 2.72, x + 2.72, -5.12, 6.1, z, z + 0.7, BLUE, 0.03)
        window(s, x, -5.02, 9.5, 1.5, 5)
        window(s, x, -5.02, 20.2, 1.3, 3.6)
        diamond(s, x, -5.02, 16.2, 0.9)
        bands(s, x - 2.6, x + 2.6, -5, 6, 27.5, 0.6)
        rotunda(s, (x, 0.5, 28.6), 2.3, 2.8, 2.4, 8, 0.9)
    bands(s, -15, 15, -3, 5, 26, 0.7)
    box(s, -9, 9, -2, 8, 26.5, 29, STONE, 0.1)
    bands(s, -9, 9, -2, 8, 29, 0.5)
    rotunda(s, (0, 3, 30), 7.4, 5.6, 7.4, 14, 1.8)
    # The fan: gold spokes and hoops before the glass.
    y = -0.6
    n = 48
    a = np.linspace(0, math.pi, n + 1)
    glass = np.concatenate([[(0, y, base)], np.stack([R * np.cos(a), np.full(n + 1, y), base + R * np.sin(a)], 1)])
    w.add(glass, [[0, 1 + i, 2 + i] for i in range(n)], (0.36, 0.62, 0.78, 0), n=np.tile([0, -1.0, 0], (n + 2, 1)))
    quad(w, (-R, y, -0.5), (R, y, -0.5), (R, y, base), (-R, y, base), (0.36, 0.62, 0.78, 0), (0, -1, 0))
    for r0, r1 in ((2.1, 2.4), (6.6, 6.8), (R - 0.35, R)):
        arc(s, 0, base, r0, r1, y - 0.3, y, GOLD, n=36)
    for i in range(1, 18):
        t = math.pi * i / 18
        q = Soup()
        r0 = 2.3 if i % 2 == 0 else 6.7
        beam(q, (math.cos(t) * r0, y - 0.14, base + math.sin(t) * r0), (math.cos(t) * R, y - 0.14, base + math.sin(t) * R), 0.17, GOLD[:3])
        mark(q, 0)
        s.merge(q)
    arc(s, 0, base, 0, 1.2, y - 0.5, y, BLUE, n=16)
    star(s, (0, y - 0.5, base + 0.15), 1.7, GOLD)
    # Doors under it, between columns.
    box(s, -R, R, -1.6, 0.4, base - 0.9, base, PALE, 0.05)
    box(s, -R, R, -1.5, 0.3, base - 1.5, base - 0.9, BLUE, 0.03)
    for i in range(8):
        column(s, -R + 1.0 + i * (2 * R - 2) / 7, -1.0, 0, base - 1.5, 0.42)
    # Wings: an arcade, a terrace with a second one set back.
    for sx in (-1, 1):
        a0, a1 = (20.2, 50.0)
        holes = [(sx * (23.4 + i * 5.9), 2.1, 4.4) for i in range(5)]
        lo, hi = min(sx * a0, sx * a1), max(sx * a0, sx * a1)
        arch_wall(s, lo, hi, -4, 9, -2, 1, holes, STONE, 12)
        quad(s, (lo, 4, -4), (hi, 4, -4), (hi, 4, 9), (lo, 4, 9), (*DARK[:3], 0), (0, -1, 0))
        quad(s, (lo, 1, 9), (hi, 1, 9), (hi, 9, 9), (lo, 9, 9), STONE_D, (0, 0, 1))
        for cx, hw, sp in holes:
            arc(s, cx, sp, hw, hw + 0.45, -2.16, -2, PALE, n=12)
        for i in range(6):
            x = sx * (20.5 + i * 5.9)
            box(s, x - 0.75, x + 0.75, -2.3, -1.9, 3.9, 4.4, BLUE, 0.02)
        bands(s, lo, hi, -2, 1, 9, 0.5)
        up = [(sx * (24.5 + i * 4.6), 1.5, 13.4) for i in range(5)]
        arch_wall(s, min(sx * 20.2, sx * 47), max(sx * 20.2, sx * 47), 9, 17, 5, 7.5, up, STONE, 10)
        bands(s, min(sx * 20.2, sx * 47), max(sx * 20.2, sx * 47), 5, 7.5, 17, 0.45)
        rotunda(s, (sx * 52.5, 0.5, 9.6), 3.4, 4.4, 3.4, 10, 1.0)
        spin(s, [(4.3, -4), (4.2, 9.1)], 28, STONE, (sx * 52.5, 0.5, 0))
        spin(s, [(4.28, 6.4), (4.38, 6.5), (4.38, 7.1), (4.28, 7.2)], 28, BLUE, (sx * 52.5, 0.5, 0))
        greens(s, [(sx * (22 + i * 3.3), -0.6, 9.9) for i in range(9)], 0.8, 30 + sx, srgb(0xC8558A))
        greens(s, [(sx * (23 + i * 4.8), 5.2, 17.8) for i in range(5)], 0.9, 40 + sx)
        ivy(s, sx * 21.4, -2.1, 5.4, 1.4, 4, 50 + sx)
        ivy(s, sx * 38, -2.1, 5.0, 1.8, 4.5, 52 + sx)
    put("hb-gate", s)
    put("hb-gate-glass", w)


def free_arch():
    """An arch by itself with a bell in it."""
    s = Soup()
    arch_wall(s, -8, 8, -3, 16, -1.8, 1.8, [(0, 5, 8.4)], STONE, 22)
    for y in (-1.8, 1.8):
        g = -1 if y < 0 else 1
        for r0, r1, out, c in ((5, 5.4, 0.2, PALE), (5.4, 6.2, 0.14, BLUE), (6.2, 6.5, 0.2, GOLD)):
            arc(s, 0, 8.4, r0, r1, min(y, y + g * out), max(y, y + g * out), c, n=24)
    for sx in (-1, 1):
        box(s, sx * 4.85, sx * 8.2, -2.0, 2.0, 7.6, 8.2, BLUE, 0.03)
        box(s, sx * 4.7, sx * 8.4, -2.2, 2.2, -3, 0.9, STONE, 0.1)
        diamond(s, sx * 6.5, -1.82, 4.6, 0.8)
    bands(s, -8, 8, -1.8, 1.8, 16, 0.5)
    star(s, (0, -2.05, 15.2), 1.2, GOLD)
    ivy(s, 6.6, -1.85, 9.5, 1.6, 6, 11)
    ivy(s, -7.2, -1.85, 6, 1.4, 6, 12)
    greens(s, [(-6, 0, 16.8), (-3.5, 0, 16.9), (5.6, 0, 16.8)], 0.9, 13)
    put("hb-arch", s)
    b = Soup()
    spin(b, [(0.001, 0), (0.3, -0.02), (0.75, -0.2), (0.95, -0.7), (1.05, -1.6), (1.3, -2.4), (1.75, -2.9), (1.8, -3.05), (1.6, -3.05), (1.15, -2.4), (0.001, -1.2)], 24, BRONZE)
    for z, r in ((-0.75, 0.99), (-2.35, 1.31)):
        spin(b, [(r - 0.02, z - 0.1), (r + 0.06, z - 0.06), (r + 0.06, z + 0.06), (r - 0.02, z + 0.1)], 24, GOLD)
    spin(b, [(0.1, -2.6), (0.32, -3.1), (0.26, -3.4), (0.001, -3.5)], 10, IRON)
    spin(b, [(0.12, 0.9), (0.12, 0)], 8, IRON)
    put("hb-bell", b)


def towers():
    s = Soup()
    spin(s, [(4.6, -14), (4.2, 0), (4.0, 17), (4.6, 17.6), (4.6, 18.6), (0.1, 18.6)], 24, STONE)
    for z in (4.0, 11.0, 16.4):
        spin(s, [(4.1, z), (4.3, z + 0.1), (4.3, z + 0.6), (4.1, z + 0.7)], 24, BLUE)
    for k in range(4):
        t = Soup()
        window(t, 0, -4.12, 5.8, 1.2, 3.4)
        window(t, 0, -4.05, 12.6, 1.1, 2.8)
        a = k * math.pi / 2
        c, q = math.cos(a), math.sin(a)
        s.merge(t, np.array([[c, -q, 0, 0], [q, c, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1.0]]))
    rotunda(s, (0, 0, 19.0), 3.5, 4.2, 3.7, 10, 1.4)
    put("hb-tower", s)
    s = Soup()
    box(s, -4.5, 4.5, -4.5, 4.5, -14, 20, STONE, 0.12)
    for z in (6, 14):
        box(s, -4.62, 4.62, -4.62, 4.62, z, z + 0.6, BLUE, 0.03)
    for k in range(4):
        t = Soup()
        for x in (-1.8, 1.8):
            window(t, x, -4.52, 8.4, 1.3, 3.6)
            window(t, x, -4.52, 15.6, 1.2, 3.0)
        a = k * math.pi / 2
        c, q = math.cos(a), math.sin(a)
        s.merge(t, np.array([[c, -q, 0, 0], [q, c, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1.0]]))
    bands(s, -4.5, 4.5, -4.5, 4.5, 20, 0.6, 0.25)
    spin(s, [(7.2, 20.4), (5.2, 22.6), (0.1, 30)], 4, TILE, smooth_=False, turn=math.pi / 4)
    spin(s, [(0.3, 29.6), (0.36, 30.2), (0.08, 30.8), (0.001, 32.2)], 8, GOLD)
    put("hb-keep", s)


def hip(s, x0, x1, y0, y1, z, rise, over=0.7):
    x0, x1, y0, y1 = x0 - over, x1 + over, y0 - over, y1 + over
    cy = (y0 + y1) / 2
    r0, r1 = x0 + (y1 - y0) / 2, x1 - (y1 - y0) / 2
    a, b, c, d = (x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)
    e, f = (r0, cy, z + rise), (r1, cy, z + rise)
    quad(s, a, b, f, e, TILE, (0, -1, 1))
    quad(s, c, d, e, f, TILE, (0, 1, 1))
    quad(s, b, c, f, f, TILE, (1, 0, 1))
    quad(s, d, a, e, e, TILE, (-1, 0, 1))
    box(s, x0, x1, y0, y1, z - 0.3, z, PALE, 0.04)


def town_houses():
    for name, w, d, h, roof, seed in (("a", 9, 7, 7.5, "hip", 1), ("b", 7, 7, 11, "hip", 2), ("c", 12, 8, 6, "flat", 3)):
        s = Soup()
        box(s, -w / 2, w / 2, -d / 2, d / 2, -14, h, STONE, 0.1)
        rows = max(1, int(h // 3.6))
        for side, (span, off, turn) in enumerate(((w, d, 0), (d, w, math.pi / 2), (d, w, -math.pi / 2))):
            t = Soup()
            k = max(2, int(span // 2.6))
            for r in range(rows):
                for i in range(k):
                    window(t, (i + 0.5) * span / k - span / 2, -off / 2 - 0.02, 0.9 + r * 3.6, 1.0, 2.2)
            c, q = math.cos(turn), math.sin(turn)
            s.merge(t, np.array([[c, -q, 0, 0], [q, c, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1.0]]))
        box(s, -w / 2 - 0.1, w / 2 + 0.1, -d / 2 - 0.1, d / 2 + 0.1, 0.0, 0.4, BLUE, 0.03)
        if roof == "hip":
            hip(s, -w / 2, w / 2, -d / 2, d / 2, h + 0.3, 3.0)
        else:
            bands(s, -w / 2, w / 2, -d / 2, d / 2, h, 0.4)
            rotunda(s, (w * 0.22, 0, h + 0.9), 2.4, 2.8, 2.4, 8)
            greens(s, [(-w / 2 + 1 + i * 1.3, -d / 2 + 0.7, h + 0.9) for i in range(5)], 0.7, seed, srgb(0xC8558A))
        ivy(s, -w / 2 + 1.0, -d / 2 - 0.05, h * 0.45, 1.6, h * 0.6, 60 + seed)
        put(f"hb-house-{name}", s)


def court():
    """The round floor (its pattern is drawn by the shader), its quay, and one bay of the rail round it."""
    R = 46.0
    s = Soup()
    rr = [0.001, 8, 16, 24, 32, 40, R]
    t = Soup()
    lathe(t, [(r, 0.0) for r in rr][::-1], 96, ROUND[:3])
    t.n = [np.tile(np.array([0, 0, 1.0], np.float32), (len(v), 1)) for v in t.v]
    f = t.f[0]
    v = t.v[0]
    if np.cross(v[f[0, 1]] - v[f[0, 0]], v[f[0, 2]] - v[f[0, 0]])[2] < 0:
        t.f[0] = f[:, ::-1]
    mark(t, 0.5)
    s.merge(t)
    spin(s, [(R + 1.6, -13), (R + 0.9, -1.1), (R + 0.9, -0.9)], 96, STONE_D)
    spin(s, [(R + 0.9, -1.0), (R + 1.1, -1.0), (R + 1.1, -0.5), (R + 0.9, -0.5)], 96, BLUE)
    spin(s, [(R + 0.9, -0.5), (R + 1.3, -0.5), (R + 1.3, 0.02), (R - 0.1, 0.02)], 96, PALE)
    put("hb-court", s)
    # A rail bay: 6 degrees of the rim, seen from the middle; origin at the middle of the court.
    s = Soup()
    a0, a1 = -math.radians(3), math.radians(3)
    n = 4
    ring = np.linspace(a0, a1, n + 1)

    def curb(r0, r1, z0, z1, col):
        for i in range(n):
            p = [np.array([math.cos(a) * r, math.sin(a) * r]) for a in (ring[i], ring[i + 1]) for r in (r0, r1)]
            q = lambda k, z: (*p[k], z)
            quad(s, q(0, z1), q(1, z1), q(3, z1), q(2, z1), col, (0, 0, 1))
            quad(s, q(0, z0), q(2, z0), q(2, z1), q(0, z1), col, (-1, 0, 0))
            quad(s, q(1, z0), q(3, z0), q(3, z1), q(1, z1), col, (1, 0, 0))

    curb(R - 0.05, R + 0.75, 0, 0.3, STONE)
    curb(R - 0.1, R + 0.8, 0.3, 0.42, BLUE)
    curb(R, R + 0.7, 1.1, 1.34, PALE)
    for i in range(9):
        a = a0 + (i + 0.9) * (a1 - a0) / 9.8
        spin(s, [(0.13, 0.42), (0.16, 0.6), (0.09, 0.85), (0.13, 1.1)], 7, PALE, (math.cos(a) * (R + 0.35), math.sin(a) * (R + 0.35), 0))
    t = Soup()
    box(t, R - 0.25, R + 0.95, -0.6, 0.6, 0, 1.5, STONE, 0.06)
    box(t, R - 0.28, R + 0.98, -0.63, 0.63, 0.9, 1.15, BLUE, 0.02)
    box(t, R - 0.35, R + 1.05, -0.7, 0.7, 1.5, 1.7, PALE, 0.05)
    c, q = math.cos(a0), math.sin(a0)
    s.merge(t, np.array([[c, -q, 0, 0], [q, c, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1.0]]))
    put("hb-rail", s)


def pavilion():
    s = Soup()
    spin(s, [(5.6, -8), (5.4, -0.6), (5.0, -0.5)], 28, STONE)
    rotunda(s, (0, 0, 0.0), 4.2, 5.2, 4.2, 10, 1.2)
    put("hb-pavilion", s)


def small_things():
    s = Soup()
    # Star wheel on a plinth.
    box(s, -2.6, 2.6, -0.9, 0.9, 0, 1.1, STONE, 0.08)
    box(s, -2.7, 2.7, -1.0, 1.0, 0.6, 0.85, BLUE, 0.02)
    arc(s, 0, 3.4, 2.0, 2.3, -0.15, 0.15, GOLD, 0, math.tau, 32)
    star(s, (0, -0.02, 3.4), 2.05, GOLD, 8, -1)
    star(s, (0, 0.02, 3.4), 2.05, GOLD, 8, 1)
    put("hb-wheel", s)
    s = Soup()
    spin(s, [(0.5, 0), (0.55, 0.15), (0.3, 0.3), (0.62, 0.7), (0.95, 1.3), (0.8, 1.7), (0.92, 1.85), (0.7, 1.86), (0.001, 1.75)], 16, BLUE)
    spin(s, [(0.9, 1.05), (0.955, 1.1), (0.97, 1.3), (0.94, 1.36)], 16, GOLD)
    greens(s, [(0, 0, 2.1), (0.4, 0.2, 1.9), (-0.4, -0.2, 1.9)], 0.7, 4, srgb(0xD0508C))
    put("hb-urn", s)
    s = Soup()
    # The trader's tent: striped roof on poles, a counter, crates.
    n = 14
    for i in range(n):
        x0, x1 = -4 + i * 8 / n, -4 + (i + 1) * 8 / n
        c = ORANGE if i % 2 else (*srgb(0xF6D888), 0.0)
        rows = 8
        for k in range(rows):
            u0, u1 = k / rows, (k + 1) / rows
            y = lambda u: -2.6 + 5.0 * u
            z = lambda u: 2.6 + 1.5 * u - 0.55 * math.sin(math.pi * u)
            quad(s, (x0, y(u0), z(u0)), (x1, y(u0), z(u0)), (x1, y(u1), z(u1)), (x0, y(u1), z(u1)), c, (0, -0.4, 1))
            quad(s, (x0, y(u0), z(u0) - 0.03), (x1, y(u0), z(u0) - 0.03), (x1, y(u1), z(u1) - 0.03), (x0, y(u1), z(u1) - 0.03), build.shade(c[:3], 0.62) + (0.0,), (0, 0.4, -1))
        quad(s, (x0, -2.62, 2.6), (x1, -2.62, 2.6), ((x0 + x1) / 2 + 0.02, -2.62, 2.1), ((x0 + x1) / 2 - 0.02, -2.62, 2.1), c, (0, -1, 0))
    for x in (-3.9, 3.9):
        for y, h in ((-2.5, 2.6), (2.3, 4.1)):
            spin(s, [(0.09, 0), (0.07, h + 0.5), (0.13, h + 0.6), (0.001, h + 0.8)], 7, WOOD, (x, y, 0))
    box(s, -3.2, 3.2, -1.9, -1.1, 0, 1.0, WOOD, 0.04)
    box(s, -3.4, 3.4, -2.0, -1.0, 1.0, 1.12, (*srgb(0xA9743F), 0.0), 0.03)
    for i, c in enumerate((0xD0453A, 0x3F9F8F, 0xE8C04A, 0x7F5FC8, 0xD98038, 0x4F7FC8)):
        spin(s, [(0.18, 1.12), (0.24, 1.3), (0.1, 1.48), (0.13, 1.56), (0.001, 1.56)], 9, (*srgb(c), 0.0), (-2.7 + i * 1.06, -1.5, 0))
    box(s, 4.6, 5.6, -1.6, -0.6, 0, 0.9, WOOD, 0.05)
    box(s, 4.8, 5.5, -1.4, -0.7, 0.9, 1.5, (*srgb(0xA9743F), 0.0), 0.05)
    spin(s, [(0.42, 0), (0.52, 0.5), (0.42, 1.05), (0.001, 1.02)], 12, WOOD, (-4.9, -1.2, 0))
    flag(s, 3.9, -2.5, 3.9, 0.8)
    put("hb-tent", s)
    s = Soup()
    # The old mill wheel by the road.
    spin(s, [(2.5, 0), (2.6, 0.3), (2.5, 0.7), (2.35, 0.8), (2.35, 0.95), (2.5, 1.05), (2.55, 1.3), (2.4, 1.6), (0.5, 1.64), (0.45, 1.5), (0.001, 1.5)], 22, (*srgb(0xA79D98), 0.0))
    spin(s, [(0.32, 1.4), (0.34, 2.2), (0.001, 2.22)], 8, WOOD)
    put("hb-millstone", s)


def preview(path):
    sun = bpy.data.lights.new("sun", "SUN")
    sun.energy = 3.4
    lo = bpy.data.objects.new("sun", sun)
    lo.rotation_euler = (0.85, 0.2, -0.6)
    sc = bpy.context.scene
    sc.collection.objects.link(lo)
    mat = bpy.data.materials.new("m")
    mat.use_nodes = True
    at = mat.node_tree.nodes.new("ShaderNodeAttribute")
    at.attribute_name = "Col"
    mat.node_tree.links.new(at.outputs[0], mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"])
    mat.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.9
    x = 0
    big = ("hb-gate", "hb-court", "hb-rail")
    for o in [o for o in bpy.data.objects if o.type == "MESH"]:
        o.data.materials.append(mat)
        if o.name.startswith("hb-gate"):
            o.location = (75, 60, 0)
        elif o.name in ("hb-court", "hb-rail"):
            o.location = (75, 160, 30)
        elif o.name == "hb-lamp-glow":
            o.location = bpy.data.objects["hb-lamp"].location
        else:
            w = o.dimensions.x
            x += w / 2 + 1.5
            o.location.x = x
            x += w / 2
    sc.world.use_nodes = True
    sc.world.node_tree.nodes["Background"].inputs[0].default_value = (0.45, 0.55, 0.75, 1)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    sc.collection.objects.link(cam)
    cam.data.lens = 34
    cam.data.clip_end = 900
    cam.location = (75, -105, 34)
    cam.rotation_euler = (math.radians(80), 0, 0)
    sc.camera = cam
    sc.render.engine = "BLENDER_EEVEE"
    sc.render.resolution_x, sc.render.resolution_y = 2000, 1100
    sc.view_settings.view_transform = "Standard"
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


def main():
    kit.fresh(kit.Mood())
    for make in (aqueduct, tall_arches, bridge, lamp, gate, free_arch, towers, town_houses, court, pavilion, small_things):
        make()
    import seaward

    seaward.make(sys.modules[__name__], put)
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(filepath=ARGS[0], export_format="GLB", use_selection=True, export_yup=True, export_normals=True, export_texcoords=False, export_materials="NONE", export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_animations=False, export_extras=True, export_lights=False)
    print("highbell", total, "triangles")
    if len(ARGS) > 1:
        preview(ARGS[1])


if __name__ == "__main__":
    main()
