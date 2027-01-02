"""The shops round Caldrath's great market (#274): blender -b -P caldrath_shops.py -- <raw.glb>

A smith, a baker, a tailor, a florist, a jeweller and a café, each with a trade one reads at once. Conventions and
building parts are caldrath.py's; here the shop's front lies at y = 0, the house behind it (y > 0), the kerb, the steps
and the wares before it (to y = -2.3). Every shop comes as `cd-shop-<trade>`, `-lite` (also its collider), `-block`.

The `-glass` piece has a material of its own (`CapitalScene`), told by vertex alpha: 0 a pane like every other in the
city, 0.5 fire (burns by day too), from 0.7 to 1 what stands in a lit window: its own colour, the more alpha the more
light it gives in the evening. `-bloom`: blossoms and leaves as sprays (caldrath_bloom.py). `-solid`, never drawn: boxes
round what stands about and is not in the light version, so that nobody walks through a chair (`hard`).
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import numpy as np
from mathutils import Vector
from mathutils.geometry import tessellate_polygon

import caldrath as cd
import caldrath_bloom as bloom
import caldrath_castle as castle
import caldrath_city as city
import caldrath_goods as goods
import caldrath_more as more
from build import shade
from caldrath import IRON, LEAD, PLASTER, POT, QUOIN, SILL, SLATE, STONE, TIMBER, TIMBER_L, WARM, srgb, turned
from kit import Soup

ARGS = cd.ARGS
hb = cd.hb
raw_spin, quad = hb.spin, hb.quad
LITE = False
HARD = Soup()


def c(h, a=0.0):
    return (*srgb(h), a)


OAK = c(0x4A2F22)
OAK_L = c(0x6B4530)
GILT = c(0xE2AC47)
IVORY = c(0xF3E6CC)
STEEL = c(0xAEB8C6)
STEEL_D = c(0x6C7686)
SOOT = c(0x2C2523)
# Forged iron and lead by their alpha (`masonry.ts`): they gleam.
FORGED, LEADED = c(0x3E3D44, 4 / 255), c(0x5A5E68, 4 / 255)
BRICK = c(0x8A5A44)
STEP = c(0xCFC3AD)
VIOLET = srgb(0x8A63D8)
LILAC = srgb(0xB79BF0)
ROSE = srgb(0xEE8FB0)
SNOW = srgb(0xF6F0E4)
SUN = srgb(0xF6C445)
F = 0.34  # the shop's floor, two steps up


def lit(h, a=1.0):
    return (*srgb(h), a)


FIRE = [(*srgb(h), 0.5) for h in (0xFF7A18, 0xFF9C2C, 0xFFCB58, 0xFFE8A0)]


def bar_of(s, a, b, wide, tall, col, caps, back):
    """`cd.stick` with what nobody sees left out: the ends, and the side that lies on the wall (+y)."""
    a, b = np.array(a, float), np.array(b, float)
    d = (b - a) / np.linalg.norm(b - a)
    side = np.cross(d, [0, 0, 1.0])
    side = np.array([1.0, 0, 0]) if np.linalg.norm(side) < 1e-3 else side / np.linalg.norm(side)
    up = np.cross(side, d)
    for n, k, u, v in ((side, wide, up, tall), (-side, wide, up, tall), (up, tall, side, wide), (-up, tall, side, wide)):
        if not back and n[1] > 0.9:
            continue
        e = u * v / 2
        m = n * k / 2
        quad(s, a + m - e, b + m - e, b + m + e, a + m + e, (*shade(col[:3], 1.0 + 0.1 * n[2]), col[3]), n)
    if caps:
        for p, sg in ((a, -1), (b, 1)):
            e, g = side * wide / 2, up * tall / 2
            quad(s, p - e - g, p + e - g, p + e + g, p - e + g, col, d * sg)


def raw_stick(s, a, b, wide, tall, col):
    bar_of(s, a, b, wide, tall, col, max(wide, tall) > 0.085, True)


def raw_box(s, x0, x1, y0, y1, z0, z1, col, bevel=0.03):
    """A box with worn edges; a board thinner than 7 cm shows none."""
    if min(abs(x1 - x0), abs(y1 - y0), abs(z1 - z0)) > 0.07 and bevel:
        return hb.box(s, x0, x1, y0, y1, z0, z1, col, bevel)
    c0 = ((x0 + x1) / 2, (y0 + y1) / 2)
    bar_of(s, (*c0, min(z0, z1)), (*c0, max(z0, z1)), abs(x1 - x0), abs(y1 - y0), col, True, True)


def walled(build):
    """Runs caldrath.py's parts with timbers of three sides: they all lie on a wall behind them."""
    kept = cd.stick, cd.timber
    cd.stick = lambda s, a, b, wide, tall, col: bar_of(s, a, b, wide, tall, col, False, False)
    cd.timber = lambda s, a, b, t=0.22, col=TIMBER, depth=None: cd.stick(s, a, b, depth or t, t, col)
    try:
        build()
    finally:
        cd.stick, cd.timber = kept


def bx(s, x0, x1, y0, y1, z0, z1, col, bevel=0.03, keep=False):
    """A box; in the light version a plain one, and only if it is large or must be `keep`t."""
    if LITE:
        if not keep and sorted((abs(x1 - x0), abs(y1 - y0), abs(z1 - z0)))[1] < 0.5:
            return
        bevel = 0
    if bevel:
        raw_box(s, x0, x1, y0, y1, z0, z1, col, bevel)
    else:
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        raw_stick(s, (cx, cy, min(z0, z1)), (cx, cy, max(z0, z1)), abs(x1 - x0), abs(y1 - y0), col)


def hard(x, y, z, wide, deep, tall, deg=0.0):
    """Only to walk against."""
    if LITE:
        q = Soup()
        raw_stick(q, (0, 0, 0), (0, 0, tall), wide, deep, OAK)
        HARD.merge(q, at(x, y, z, deg))


def put_shop(name, s, w):
    cd.put(name, s)
    if w.v:
        cd.put(f"{name}-glass", w)
    tag = "-lite" if LITE else ""
    bloom.put(f"{name}{tag}-bloom", hb.put, s, w)
    if LITE and HARD.v:
        hb.put(f"{name}-solid", HARD)


def st(s, a, b, wide, tall, col):
    if not LITE:
        raw_stick(s, a, b, wide, tall, col)


def sp(s, prof, sides, col, at=(0, 0, 0), smooth_=True, turn=0.0, keep=False):
    if not LITE or keep:
        raw_spin(s, prof, max(4, sides // 2) if LITE else sides, col, at, smooth_, turn)


def at(x=0.0, y=0.0, z=0.0, deg=0.0, k=1.0):
    m = turned(deg, x, y, z)
    m[:3, :3] *= k
    return m


def extrude(s, pts, m, t, col, side=None, back=True):
    """A flat shape in x, z made `t` thick; its face looks to -y."""
    p = np.array(pts, float)
    x, z = p[:, 0], p[:, 1]
    if (x * np.roll(z, -1) - np.roll(x, -1) * z).sum() < 0:
        p = p[::-1]
    tri = tessellate_polygon([[Vector((a, b, 0)) for a, b in p]])
    q = Soup()
    n = len(p)
    for y, sg in ((-t / 2, -1.0), (t / 2, 1.0)):
        if sg < 0 or back:
            q.add(np.stack([p[:, 0], np.full(n, y), p[:, 1]], 1), [list(f) for f in tri], col, n=np.tile([0, sg, 0], (n, 1)))
    if t > 0.01:
        for a, b in zip(p, np.roll(p, -1, 0)):
            d = b - a
            quad(q, (a[0], -t / 2, a[1]), (b[0], -t / 2, b[1]), (b[0], t / 2, b[1]), (a[0], t / 2, a[1]), side or (*shade(col[:3], 0.72), col[3]), (d[1], 0, -d[0]))
    s.merge(q, m)


def disc(r, n=16, cx=0.0, cz=0.0, a0=0.0, a1=math.tau, k=1.0):
    full = abs(a1 - a0 - math.tau) < 1e-6
    a = np.linspace(a0, a1, n + (0 if full else 1), endpoint=not full)
    return [(cx + math.cos(i) * r, cz + math.sin(i) * r * k) for i in a]


def tube(s, pts, r, n, col, m=None):
    """A round line through points; `r` one radius or one for each point."""
    p = np.array(pts, float)
    r = np.full(len(p), r) if np.isscalar(r) else np.array(r, float)
    t = np.gradient(p, axis=0)
    t /= np.linalg.norm(t, axis=1, keepdims=True)
    u = np.cross(t[0], [0.31, 0.9, 0.17])
    rows, norm = [], []
    a = np.arange(n) * math.tau / n
    for i in range(len(p)):
        u = u - t[i] * (u @ t[i])
        u /= np.linalg.norm(u)
        k = np.cos(a)[:, None] * u + np.sin(a)[:, None] * np.cross(t[i], u)
        rows.append(p[i] + k * r[i])
        norm.append(k)
    f = [[i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j] for i in range(len(p) - 1) for j in range(n)]
    q = Soup()
    q.add(np.concatenate(rows), f, col, n=np.concatenate(norm))
    s.merge(q, m)


# ---------------------------------------------------------------- what every shop has


def apron(s, x0, x1, deep=2.2, gap=None):
    """Kerb stones, a strip of slabs, a second step along the whole front."""
    y = -deep
    bx(s, x0, x1, y + 0.32, 0.2, -0.5, 0.168, (*STEP[:3], 0.75), 0, True)
    bx(s, x0 + 0.1, x1 - 0.1, -0.62, 0.4, -0.5, F, (*STEP[:3], 0.0), 0.04, True)
    n = max(2, round((x1 - x0) / 1.25))
    rnd = np.random.default_rng(int(x1 * 10))
    if LITE:
        return bx(s, x0, x1, y, y + 0.33, -0.5, 0.17, STEP, 0, True)
    for i in range(n):
        a, b = x0 + (x1 - x0) * i / n, x0 + (x1 - x0) * (i + 1) / n
        raw_box(s, a + 0.008, b - 0.008, y, y + 0.33, -0.5, 0.17 + rnd.uniform(-0.008, 0.012), (*shade(STEP[:3], rnd.uniform(0.88, 1.06)), 0.0), 0.035)


GREENS = (0x3F6E2F, 0x548838, 0x6FA046)


def bed(s, x0, x1, y0, y1, z, colour, seed, many=1.0, high=0.2, spill=True):
    """A full bed: a low cushion, leaves over it, blossoms over the leaves, some hanging over the front's edge."""
    if LITE:
        return bx(s, x0, x1, y0, y1, z - 0.1, z + high * 0.8, (*shade(colour, 0.75), 0.0), 0, True)
    rnd = np.random.default_rng(900 + seed)
    wide, deep = x1 - x0, y1 - y0
    m, q = max(2, round(wide / 0.35)), 2
    top = lambda u, v: z + high * (1 - abs(2 * v - 1) ** 2.4) * (0.72 + 0.28 * math.sin(u * wide * 9 + seed) * math.sin(v * 5 + u * 7)) * min(1.0, 5 * min(u, 1 - u) * wide + 0.25)
    v = [(x0 + wide * i / m, y0 + deep * j / q, top(i / m, j / q) - 0.05) for i in range(m + 1) for j in range(q + 1)]
    f = [[i * (q + 1) + j, (i + 1) * (q + 1) + j, (i + 1) * (q + 1) + j + 1, i * (q + 1) + j + 1] for i in range(m) for j in range(q)]
    s.add(np.array(v), f, (*srgb(0x2C5226), 0.0), n=np.array([(0, (p[1] - (y0 + y1) / 2) / deep * 1.6, 1.0) for p in v]))
    leaves, blossoms = max(4, round(wide * deep * 38 * many)), max(6, round(wide * deep * 95 * many))
    for i in range(leaves + blossoms):
        # Evenly along the bed, so that no hole shows its cushion.
        k = i - leaves
        u, e = ((i + rnd.random()) / leaves if k < 0 else (k + rnd.random()) / blossoms), rnd.random()
        over = spill and rnd.random() < 0.16
        p = np.array([x0 + wide * u, y0 - 0.03 if over else y0 + 0.03 + (deep - 0.06) * e, z - rnd.uniform(0.0, 0.07) if over else top(u, e) + (0.0 if k < 0 else rnd.uniform(0.0, 0.07))])
        n = np.array([(u - 0.5) * 0.7 + rnd.normal() * 0.15, -0.9 if over else (e - 0.6) * 1.5, 0.9])
        if k < 0:
            bloom.spray(s, p, n, rnd.uniform(0.13, 0.19), (*shade(srgb(GREENS[rnd.integers(3)]), rnd.uniform(0.8, 1.1)), 0.0), bloom.LEAF)
            continue
        tone = shade(colour, rnd.uniform(0.78, 1.2))
        if rnd.random() < 0.22:
            tone = tuple(0.45 * a + 0.55 * b for a, b in zip(colour, SNOW))
        bloom.spray(s, p, n, rnd.uniform(0.11, 0.16), (*tone, 0.0))


def petal(s, p, n, size, col, spin, a=0.0):
    q = Soup()
    hb.houses.leaf(q, p, n, size, [min(1.0, k) for k in col[:3]], spin)
    hb.mark(q, a)
    s.merge(q)


def bouquet(s, x, y, z, r, colour, seed, n=16, a=0.0):
    """A ball of leaves with blossoms standing out of it. `a`: how much lamplight it stands in."""
    if LITE:
        return
    rnd = np.random.default_rng(seed)
    n = max(3, round(n * 0.55))
    for i in range(n + n // 2):
        k = i - n // 2
        b, up = i * 2.4 + seed, (i + 0.5) / (n + n // 2) if k < 0 else (k + 0.5) / n
        o = np.array([math.cos(b) * math.sqrt(1 - (up * 1.4 - 0.45) ** 2), math.sin(b) * math.sqrt(1 - (up * 1.4 - 0.45) ** 2), up * 1.4 - 0.45])
        if k < 0:
            bloom.spray(s, np.array([x, y, z - 0.25 * r]) + o * r * 0.5, o + [0, 0, 0.3], r * 0.8, (*shade(srgb(GREENS[i % 3]), 0.85), a * 0.8), bloom.LEAF)
        else:
            bloom.spray(s, np.array([x, y, z]) + o * r * 0.72, o + [0, 0, 0.3], r * rnd.uniform(0.46, 0.62), (*shade(colour, rnd.uniform(0.78, 1.2)), a))


def raceme(s, x, y, z, long, seed, cols=(0x7E5CD0, 0xA98CEC, 0xDCCDFB), a=0.12, n=7):
    """One hanging spray of wisteria: full above, a point below, the open blossoms palest."""
    rnd = np.random.default_rng(seed)
    n = 2 if LITE else n
    for i in range(n):
        t = (i + 0.35) / n
        w = 0.05 * (1 - t)
        b = rnd.uniform(0, math.tau)
        c0, c1 = srgb(cols[1 if t < 0.5 else 0]), srgb(cols[2 if rnd.random() < 0.6 else 1])
        k = (1 - t) * 0.8
        o = np.array([math.cos(b), math.sin(b), 0.35])
        bloom.spray(s, np.array([x, y, z - long * t]) + o * [w, w, 0], o, (0.24 if LITE else 0.165) * (1 - 0.62 * t), (*[u * (1 - k) + v * k for u, v in zip(c0, c1)], a))


def vine(s, x0, y0, z0, x1, y1, z1, seed, many=20, wide=0.22, drop=0.0, lamps=None):
    """Leaves along a beam or a post; `drop`: how many sprays hang from it; `lamps`: some hang between them."""
    rnd = np.random.default_rng(seed)
    a, b = np.array([x0, y0, z0]), np.array([x1, y1, z1])
    if not LITE:
        for i in range(many * 2):
            p = a + (b - a) * ((i + rnd.random()) / many / 2) + rnd.normal(size=3) * wide * 0.4
            bloom.spray(s, p, (rnd.normal() * 0.6, -0.9 + rnd.normal() * 0.5, 0.7), rnd.uniform(0.09, 0.17), (*srgb((0x2F5626, 0x3E6B2E, 0x55893A, 0x6C9A44)[rnd.integers(4)]), 0.05), bloom.LEAF)
    for i in range(int(drop)):
        p = a + (b - a) * (i + rnd.uniform(0.2, 0.8)) / drop
        # Every other one hangs in the light of the lamps between them.
        by = lamps is not None and i % 2 == 0
        raceme(s, p[0] + rnd.normal() * 0.08, p[1] + rnd.normal() * 0.1, p[2] - 0.02, rnd.uniform(0.55, 1.1), seed * 50 + i, a=0.42 if by else 0.1)


def planter(s, x, y, wide, deep=0.62, tall=0.58, flower=VIOLET, seed=0, z=0.17):
    """A stone trough on feet, a dragon's scale carved into its panels, full of flowers."""
    h = wide / 2
    bx(s, x - h, x + h, y - deep / 2, y + deep / 2, z + 0.06, z + tall, c(0xBDB2A0), 0.04, True)
    if LITE:
        return bx(s, x - h + 0.05, x + h - 0.05, y - deep / 2 + 0.05, y + deep / 2 - 0.05, z + tall, z + tall + 0.3, (*shade(flower, 0.8), 0.0), 0, True)
    raw_box(s, x - h - 0.05, x + h + 0.05, y - deep / 2 - 0.05, y + deep / 2 + 0.05, z + tall - 0.1, z + tall, c(0xD6CBB6), 0.03)
    raw_box(s, x - h - 0.03, x + h + 0.03, y - deep / 2 - 0.03, y + deep / 2 + 0.03, z, z + 0.12, c(0xA99E8C), 0.02)
    n = max(1, round(wide / 0.7))
    for i in range(n):
        cx = x - h + wide * (i + 0.5) / n
        hb.diamond(s, cx, y - deep / 2, z + tall * 0.52, 0.13, c(0x8D8271), c(0xCFC4AE))
    bed(s, x - h + 0.02, x + h - 0.02, y - deep / 2 + 0.02, y + deep / 2 - 0.02, z + tall, flower, seed, high=0.24)


def scales(s, x0, x1, y, z, rows, r, col):
    """A band of overlapping scales, the city's sign in wood."""
    if LITE:
        return
    for k in range(rows):
        n = max(2, round((x1 - x0) / (1.7 * r)))
        w = (x1 - x0) / n
        for i in range(n + k % 2):
            cx = x0 + w * (i + (0.0 if k % 2 else 0.5))
            a = np.linspace(math.pi, math.tau, 6)
            v = [(cx + math.cos(b) * w * 0.52, y - 0.05 * (1 - abs(math.cos(b))) - 0.012 * (rows - k), z - k * r * 0.95 + math.sin(b) * r * 1.25) for b in a]
            v = [(min(x1, max(x0, p[0])), p[1], p[2]) for p in v]
            t = shade(col[:3], (1.0, 0.86, 1.1)[(i + k) % 3])
            s.add(np.array([(cx, y - 0.012 * (rows - k), z - k * r * 0.95)] + v), [[0, j, j + 1] for j in range(1, 6)], (*t, col[3]), n=np.tile([0, -0.95, 0.3], (7, 1)))


def awning(s, x0, x1, y, z, out, col, col2, drop=0.75, hem=GILT, curve=0.18):
    """Cloth on irons, bellied by its own weight, a golden hem and a lip in dragon scales."""
    n = 1 if LITE else max(4, int((x1 - x0) / 0.4))
    line = [(0.0, 0.0), (0.55, 0.42 + curve), (1.0, 1.0)]
    for i in range(n):
        a, b = x0 + (x1 - x0) * i / n, x0 + (x1 - x0) * (i + 1) / n
        k = col if i % 2 == 0 else col2
        for (u0, v0), (u1, v1) in zip(line, line[1:]):
            p = [(a, y - out * u0, z - drop * v0), (b, y - out * u0, z - drop * v0), (b, y - out * u1, z - drop * v1), (a, y - out * u1, z - drop * v1)]
            nn = (0, -(v1 - v0) * drop, (u1 - u0) * out)
            quad(s, *p, k, nn)
            quad(s, *[(q[0], q[1], q[2] - 0.03) for q in p], (*shade(k[:3], 0.6), 0.0), tuple(-t for t in nn))
        e, zz = y - out, z - drop
        lip = [(a, zz), (b, zz), (b, zz - 0.17)] + [((a + b) / 2 + (b - a) / 2 * u, zz - 0.17 - 0.12 * w_) for u, w_ in ((0.55, 0.62), (0, 1), (-0.55, 0.62))] + [(a, zz - 0.17)]
        if LITE:
            lip = [(a, zz), (b, zz), (b, zz - 0.24), (a, zz - 0.24)]
        extrude(s, lip, at(0, e), 0.006, k)
        if not LITE:
            quad(s, (a, e - 0.008, zz - 0.015), (b, e - 0.008, zz - 0.015), (b, e - 0.008, zz - 0.055), (a, e - 0.008, zz - 0.055), hem, (0, -1, 0))
    for x in (x0 + 0.05, x1 - 0.05):
        st(s, (x, y, z - drop - 0.25), (x, y - out + 0.03, z - drop - 0.02), 0.04, 0.04, IRON)


def pilaster(s, x, y, z0, z1, paint, trim, wide=0.24):
    """A turned half column of dark wood on a square foot, a gilt collar, a capital that opens like a claw."""
    if LITE:
        return bx(s, x - wide / 2, x + wide / 2, y - 0.1, y + 0.2, z0, z1, paint, 0, True)
    bx(s, x - wide / 2, x + wide / 2, y - 0.14, y + 0.16, z0, z0 + 0.62, paint, 0)
    bx(s, x - wide / 2 - 0.03, x + wide / 2 + 0.03, y - 0.17, y + 0.16, z0, z0 + 0.12, paint, 0)
    r = wide * 0.36
    raw_spin(s, [(r * 1.25, z0 + 0.62), (r * 1.3, z0 + 0.7), (r * 0.98, z0 + 0.8), (r * 0.82, z1 - 0.34), (r * 1.2, z1 - 0.3), (r * 0.9, z1 - 0.24), (r * 1.7, z1 - 0.03)], 7, paint, (x, y, 0))
    for z in (z0 + 0.7, z1 - 0.3):
        raw_spin(s, [(r * 1.34, z - 0.02), (r * 1.34, z + 0.02)], 7, trim, (x, y, 0))
    bx(s, x - wide / 2, x + wide / 2, y - 0.14, y + 0.16, z1 - 0.05, z1 + 0.04, trim, 0)


def fascia(s, x0, x1, y, z0, z1, paint, trim, dent=True, crest_at=None, deep=1.3, small=1.0):
    """The board over the front, gilt lines round it, a cornice on small blocks."""
    bx(s, x0, x1, y - 0.12, y + deep, z0, z1, paint, 0.03, True)
    bx(s, x0 - 0.16, x1 + 0.16, y - 0.34, y + deep, z1, z1 + 0.16, paint, 0.04, True)
    if LITE:
        return
    raw_box(s, x0 - 0.1, x1 + 0.1, y - 0.26, y + deep, z1 - 0.1, z1 + 0.01, OAK_L, 0.02)
    for z in (z0 + 0.06, z1 - 0.17):
        raw_stick(s, (x0 + 0.08, y - 0.125, z), (x1 - 0.08, y - 0.125, z), 0.03, 0.03, trim)
    raw_stick(s, (x0 - 0.18, y - 0.35, z1 + 0.14), (x1 + 0.18, y - 0.35, z1 + 0.14), 0.03, 0.04, trim)
    if dent:
        n = round((x1 - x0) / 0.5)
        for i in range(n):
            x = x0 + (x1 - x0) * (i + 0.5) / n
            raw_stick(s, (x, y - 0.18, z1 - 0.2), (x, y - 0.18, z1 - 0.1), 0.2, 0.14, OAK_L)
    if crest_at is not None:
        castle.crest(s, np.eye(4), crest_at, y - 0.14, (z0 + z1) / 2 - 0.04, (z1 - z0) * 0.78, IVORY)


def console(s, x, y, z, k=1.0, col=IVORY):
    """A horn that carries what leans out over it."""
    if not LITE:
        castle.horn(s, (x, y, z), (0, -1), 0.72 * k, 0.12 * k, col, bend=0.75, n=4)


def window(s, w, x0, x1, y, paint, trim, goods, z0=None, z1=2.86, deep=1.15, glow=0xFFC36A, tints=None, bars=2):
    """A show window: a panelled foot, a lit room as deep as an arm, small coloured lights over it. `goods` fills it."""
    z0 = z0 or F + 0.72
    bx(s, x0, x1, y - 0.02, y + deep, F - 0.05, z0, paint, 0.02, True)
    # The room behind: its back brightest in the middle, so that it reads as lamplight and not as a board.
    g, d = np.array(srgb(glow)), y + deep - 0.03
    a, b = x0 + 0.02, x1 - 0.02
    m, zm = (a + b) / 2, z1 - 0.55
    v = np.array([(a, d, z0), (m, d, z0), (b, d, z0), (a, d, zm), (m, d, zm), (b, d, zm), (a, d, z1), (m, d, z1), (b, d, z1)])
    k = np.array([0.34, 0.5, 0.34, 0.55, 1.0, 0.55, 0.4, 0.66, 0.4])
    w.add(v, [[0, 1, 4, 3], [1, 2, 5, 4], [3, 4, 7, 6], [4, 5, 8, 7]], np.concatenate([g[None] * k[:, None] * np.array([1, 1, 1.0]), np.ones((9, 1))], 1), n=np.tile([0, -1.0, 0], (9, 1)))
    for x, sg in ((a, 1), (b, -1)):
        quad(w, (x, y + 0.08, z0), (x, d, z0), (x, d, z1), (x, y + 0.08, z1), (*(g * 0.36), 0.95), (sg, 0, 0))
    quad(w, (a, y + 0.02, z0 + 0.012), (b, y + 0.02, z0 + 0.012), (b, d, z0 + 0.012), (a, d, z0 + 0.012), (*(g * np.array([0.42, 0.36, 0.34])), 0.95), (0, 0, 1))
    bx(s, x0, x1, y, y + deep, z1, z1 + 0.06, OAK, 0, True)
    if LITE:
        # From across the square: a few spots of colour in the light.
        rnd = np.random.default_rng(int(x0 * 7) % 97)
        for i in range(4):
            x = a + (b - a) * (i + 0.5) / 4
            t = (tints or [glow])[i % len(tints or [glow])]
            quad(w, (x - 0.16, d - 0.4, z0), (x + 0.16, d - 0.4, z0), (x + 0.16, d - 0.4, z0 + 0.5 + rnd.random() * 0.4), (x - 0.16, d - 0.4, z0 + 0.5 + rnd.random() * 0.4), lit(t, 0.9), (0, -1, 0))
        return
    raw_box(s, x0 - 0.02, x1 + 0.02, y - 0.12, y + 0.12, z0 - 0.07, z0 + 0.02, OAK_L, 0.02)
    # Carved panels in the foot.
    n = max(1, round((x1 - x0) / 0.85))
    for i in range(n):
        p, q = x0 + (x1 - x0) * i / n + 0.09, x0 + (x1 - x0) * (i + 1) / n - 0.09
        for u0, v0, u1, v1 in ((p, F + 0.08, q, F + 0.08), (p, z0 - 0.17, q, z0 - 0.17), (p, F + 0.08, p, z0 - 0.17), (q, F + 0.08, q, z0 - 0.17)):
            raw_stick(s, (u0, y - 0.03, v0), (u1, y - 0.03, v1), 0.05, 0.05, OAK_L)
        hb.diamond(s, (p + q) / 2, y - 0.02, (F + z0 - 0.09) / 2, 0.14, trim, paint)
    # Bars, and a row of coloured panes under the fascia.
    zt = z1 - 0.42
    for i in range(bars + 2):
        x = x0 + (x1 - x0) * i / (bars + 1)
        raw_stick(s, (x, y + 0.02, z0), (x, y + 0.02, z1), 0.05, 0.06, paint)
    raw_stick(s, (x0, y + 0.02, zt), (x1, y + 0.02, zt), 0.07, 0.07, paint)
    raw_stick(s, (x0, y - 0.03, zt), (x1, y - 0.03, zt), 0.02, 0.025, trim)
    cols = tints or [0xFFD27A, 0xE98A3C]
    n = (bars + 1) * 2
    for i in range(n):
        p, q = x0 + (x1 - x0) * i / n, x0 + (x1 - x0) * (i + 1) / n
        quad(w, (p, y + 0.03, zt), (q, y + 0.03, zt), (q, y + 0.03, z1), (p, y + 0.03, z1), lit(cols[i % len(cols)], 0.88), (0, -1, 0))
        if i % 2:
            raw_stick(s, (p, y + 0.02, zt), (p, y + 0.02, z1), 0.03, 0.03, paint)
        # Each pane under its little pointed arch.
        for sg, e in ((1, p), (-1, q)):
            hm = (p + q) / 2
            extrude(s, [(e, z1), (hm, z1), (e, zt + 0.14)], at(0, y + 0.015), 0.012, paint, back=False)
    goods(s, w, x0 + 0.1, x1 - 0.1, y + 0.12, y + deep - 0.1, z0 + 0.02)


def door(s, w, x0, x1, y, paint, trim, leaf, z1=2.86, back=0.95, glow=0xFFB85A):
    """The door in its niche: two panels, a tall light in a pointed head, a lamp over the sill."""
    d = y + back
    m, h = (x0 + x1) / 2, (x1 - x0) / 2
    bx(s, x0, x1, y, d + 0.3, F - 0.06, F, OAK, 0, True)
    quad(s, (x0, d, F), (x1, d, F), (x1, d, z1), (x0, d, z1), paint, (0, -1, 0))
    for x, sg in ((x0, 1), (x1, -1)):
        quad(s, (x, y, F), (x, d, F), (x, d, z1), (x, y, z1), (*shade(paint[:3], 0.8), 0.0), (sg, 0, 0))
    bx(s, x0, x1, y, d, z1, z1 + 0.06, OAK, 0, True)
    lw = h - 0.12
    zs = F + 1.72
    arch = castle.pointed(m, lw, zs, 0.55, 9)
    shape = [(m - lw, F + 0.02), (m + lw, F + 0.02), *arch[::-1]]
    gw, g0 = lw * 0.5, F + 1.2
    light = [(m - gw, g0), (m + gw, g0), *castle.pointed(m, gw, zs - 0.02, 0.32, 6)[::-1]]
    extrude(w, light, at(0, d - 0.112), 0.004, lit(glow, 0.95), back=False)
    if LITE:
        return extrude(s, shape, at(0, d - 0.05), 0.1, (*leaf[:3], 3 / 255), back=False)
    # Planks of uneven width and tone with real gaps between them, over a dark core.
    extrude(s, shape, at(0, d - 0.035), 0.07, (*shade(leaf[:3], 0.16), 3 / 255), back=False)
    rnd = np.random.default_rng(int(abs(m) * 100) + 3)
    k = np.cumsum(rnd.uniform(0.8, 1.25, max(5, round(2 * lw / 0.19))))
    k = np.concatenate([[0], k / k[-1]]) * 2 * lw + m - lw
    up = lambda x: float(np.interp(x, arch[:, 0], arch[:, 1]))
    for a, b in zip(k, k[1:]):
        a, b = a + 0.005, b - 0.005
        xs = np.linspace(b, a, 5)
        extrude(s, [(a, F + 0.025), (b, F + 0.025), *[(x, up(x) - 0.006) for x in xs]], at(0, d - 0.05 - rnd.uniform(0, 0.007)), 0.1, (*shade(leaf[:3], rnd.uniform(0.72, 1.14)), 3 / 255), back=False)
    for x in (m - lw - 0.06, m + lw + 0.06):
        raw_stick(s, (x, d - 0.06, F), (x, d - 0.06, zs), 0.1, 0.14, (*paint[:3], 3 / 255))
    p = castle.pointed(m, lw + 0.06, zs, 0.6, 7)
    for a, b in zip(p, p[1:]):
        raw_stick(s, (a[0], d - 0.08, a[1]), (b[0], d - 0.08, b[1]), 0.12, 0.1, trim)

    def stud(x, z, k=1.0):
        raw_box(s, x - 0.014 * k, x + 0.014 * k, d - 0.142, d - 0.11, z - 0.014 * k, z + 0.014 * k, FORGED, 0.008 * k)

    # Straps of forged iron from the hinges, split and curled at their ends; a plate against boots.
    for z in (F + 0.34, F + 1.06):
        e = m + lw * 0.62
        raw_box(s, m - lw + 0.01, e, d - 0.122, d - 0.095, z - 0.036, z + 0.036, FORGED, 0.006)
        for sg in (-1, 1):
            tube(s, [(e - 0.02, d - 0.112, z), (e + lw * 0.1, d - 0.114, z + sg * 0.03), (e + lw * 0.2, d - 0.114, z + sg * 0.085), (e + lw * 0.13, d - 0.114, z + sg * 0.125), (e + lw * 0.07, d - 0.114, z + sg * 0.1)], [0.022, 0.018, 0.014, 0.011, 0.006], 6, FORGED)
        for x in np.linspace(m - lw + 0.06, e - 0.05, 5):
            stud(x, z)
    raw_box(s, m - lw + 0.02, m + lw - 0.02, d - 0.116, d - 0.095, F + 0.03, F + 0.16, FORGED, 0.006)
    for x in np.linspace(m - lw + 0.06, m + lw - 0.06, 6):
        stud(x, F + 0.095, 0.8)
    # Its light: an iron frame riveted on, lead between the panes.
    rim = [*light, light[0]]
    for a, b in zip(rim, rim[1:]):
        raw_stick(s, (a[0], d - 0.122, a[1]), (b[0], d - 0.122, b[1]), 0.045, 0.045, FORGED)
    top = lambda x: float(np.interp(x, *np.array(light[2:][::-1]).T))
    for sg in (-1, 1):
        for o in np.arange(-1.6, 1.6, 0.155):
            x = np.linspace(m - gw, m + gw, 41)
            z = g0 + 0.35 + o + sg * (x - m) * 1.5
            ok = [(a, c_) for a, c_ in zip(x, z) if g0 < c_ < top(a)]
            if len(ok) > 2:
                raw_stick(s, (ok[0][0], d - 0.119, ok[0][1]), (ok[-1][0], d - 0.119, ok[-1][1]), 0.011, 0.011, LEADED)
    # A ring to pull, on a plate with its keyhole.
    hx, hz = m + lw * 0.74, F + 0.84
    extrude(s, [(hx - 0.045, hz - 0.13), (hx + 0.045, hz - 0.13), (hx + 0.045, hz + 0.09), (hx, hz + 0.14), (hx - 0.045, hz + 0.09)], at(0, d - 0.112), 0.02, FORGED, back=False)
    tube(s, [(hx + math.cos(a) * 0.055, d - 0.145 - 0.012 * math.cos(a * 0.5), hz - 0.005 + math.sin(a) * 0.055) for a in np.linspace(math.pi / 2, math.pi * 2.5, 15)], 0.0095, 7, trim)
    raw_box(s, hx - 0.018, hx + 0.018, d - 0.15, d - 0.11, hz + 0.036, hz + 0.066, trim, 0.008)
    raw_box(s, hx - 0.007, hx + 0.007, d - 0.124, d - 0.118, hz - 0.11, hz - 0.08, c(0x0A0808), 0)
    # The lamp in the niche.
    raw_stick(s, (m, y + back * 0.4, z1), (m, y + back * 0.4, z1 - 0.2), 0.02, 0.02, IRON)
    raw_spin(s, [(0.001, z1 - 0.18), (0.13, z1 - 0.28)], 6, IRON, (m, y + back * 0.4, 0))
    raw_spin(w, [(0.1, z1 - 0.28), (0.08, z1 - 0.48), (0.001, z1 - 0.5)], 6, WARM, (m, y + back * 0.4, 0), smooth_=False)
    raw_box(s, m - h * 0.7, m + h * 0.7, y - 0.45, y + 0.12, F, F + 0.03, (*shade(leaf[:3], 0.8), 0.0), 0.01)


def lamp(s, w, x, y, z, k=1.0):
    """A lantern on a swept iron arm, a horn for its cap."""
    if LITE:
        return raw_spin(w, [(0.13 * k, 0.32 * k), (0.1 * k, 0), (0.001, -0.02)], 4, WARM, (x, y - 0.5 * k, z), smooth_=False)
    tube(s, [(x, y, z + 0.2 * k), (x, y - 0.2 * k, z + 0.46 * k), (x, y - 0.42 * k, z + 0.58 * k), (x, y - 0.5 * k, z + 0.46 * k)], 0.022 * k, 4, IRON)
    raw_stick(s, (x, y - 0.015, z), (x, y - 0.015, z + 0.4 * k), 0.09 * k, 0.03, IRON)
    o = (x, y - 0.5 * k, z)
    raw_spin(s, [(0.001, 0.62 * k), (0.045 * k, 0.5 * k), (0.19 * k, 0.35 * k), (0.15 * k, 0.32 * k)], 6, IRON, o, smooth_=False)
    raw_spin(w, [(0.13 * k, 0.32 * k), (0.1 * k, 0.03 * k), (0.001, 0.02 * k)], 6, WARM, o, smooth_=False)
    raw_spin(s, [(0.12 * k, 0.03 * k), (0.12 * k, -0.02 * k), (0.03 * k, -0.06 * k), (0.001, -0.13 * k)], 6, IRON, o, smooth_=False)
    for i in range(3):
        a = i * math.tau / 3
        raw_stick(s, (o[0] + math.cos(a) * 0.105 * k, o[1] + math.sin(a) * 0.105 * k, z), (o[0] + math.cos(a) * 0.14 * k, o[1] + math.sin(a) * 0.14 * k, z + 0.33 * k), 0.018, 0.018, IRON)


def hanging(s, x, y, z, paint, icon, k=1.0):
    """A shield on an iron arm that curls like a tail; `icon` draws the trade on both faces, one unit wide."""
    if LITE:
        return extrude(s, [(-0.5, 0), (0.5, 0), (0.5, -0.7), (0, -1.1), (-0.5, -0.7)], at(x, y - 0.95 * k, z - 0.12, 90, k), 0.06, paint)
    raw_stick(s, (x, y, z), (x, y - 1.55 * k, z), 0.055, 0.07, IRON)
    curl = [(x, y - 0.02, z - 0.75 * k), (x, y - 0.3 * k, z - 0.55 * k), (x, y - 0.42 * k, z - 0.25 * k), (x, y - 0.3 * k, z - 0.08 * k), (x, y - 0.18 * k, z - 0.18 * k), (x, y - 0.25 * k, z - 0.3 * k)]
    tube(s, curl, [0.03, 0.03, 0.028, 0.024, 0.018, 0.01], 4, IRON)
    tube(s, [(x, y - 1.5 * k, z), (x, y - 1.7 * k, z + 0.06), (x, y - 1.72 * k, z + 0.22 * k), (x, y - 1.6 * k, z + 0.24 * k)], [0.03, 0.028, 0.02, 0.006], 4, IRON)
    shield = [(-0.5, 0), (-0.2, 0.0), (0, 0.07), (0.2, 0.0), (0.5, 0), (0.52, -0.5), (0.36, -0.82), (0, -1.1), (-0.36, -0.82), (-0.52, -0.5)]
    m = at(x, y - 1.0 * k, z - 0.16 * k, 90, k)
    extrude(s, shield, m, 0.07, GILT)
    for a in (-0.35, 0.35):
        raw_stick(s, (x, y - (1.0 + a) * k, z), (x, y - (1.0 + a) * k, z - 0.18 * k), 0.025, 0.025, IRON)
    inner = [(p[0] * 0.88, -0.5 + (p[1] + 0.5) * 0.88) for p in shield]
    for deg in (90, -90):
        q = Soup()
        extrude(q, inner, at(0, -0.042), 0.006, paint, back=False)
        j = Soup()
        icon(j)
        q.merge(j, at(0, -0.05, -0.5, 0, 0.62))
        s.merge(q, at(x, y - 1.0 * k, z - 0.16 * k, deg, k))


def upper(s, w, wide, y0, y1, z0, z1, rise, windows, front=True, seed=1, dormers=(), jet=0.35, h=0.95, flowers=(VIOLET, SNOW)):
    """The framed storey over the shop and its roof, the gable to the market or its ridge along it."""
    q, g = Soup(), Soup()
    deep, x, y = y1 - y0, wide / 2, (y1 - y0) / 2
    # What one hardly sees, sides and back, in the light version's flat timbers.
    city.lite(lambda: cd.sides(q, g, wide, deep, z0, z1, 0.01, seed))
    if not LITE:
        for i in range(int(wide / 1.3) + 1):
            px = -x + 0.2 + (wide - 0.4) * i / int(wide / 1.3)
            raw_stick(q, (px, -y + 0.14, z0 - 0.12), (px, -y + jet - 0.02, z0 - 0.5), 0.15, 0.15, TIMBER_L)
    for i, (px, pw) in enumerate(windows):
        cd.pane(q, g, px, -y, z0 + h, pw, z1 - z0 - h - 0.42, (2 if pw > 1.3 else 1, 2))
        col = flowers[i % len(flowers)]
        if col is not None and not LITE:
            bx(q, px - pw / 2, px + pw / 2, -y - 0.46, -y - 0.14, z0 + h - 0.34, z0 + h - 0.08, TIMBER_L, 0)
            bed(q, px - pw / 2 + 0.02, px + pw / 2 - 0.02, -y - 0.5, -y - 0.12, z0 + h - 0.08, col, seed * 10 + i, 0.55, 0.22)
    fr = Soup()
    cd.framed(fr, wide, z0, z1, [px + e * (pw / 2 + 0.24) for px, pw in windows for e in (-1, 1)], [px for px, _ in windows])
    q.merge(fr, turned(0, 0, -y))
    if front:
        more.along_y(q, -y, y, x, z1, rise)
        more.gable_at(q, g, 0, 0, -y, x, z1, rise, seed=seed + 5)
        city.lite(lambda: more.gable_at(q, g, 180, 0, y, x, z1, rise, seed=seed + 5))
        if not LITE:
            # The ridge ends in a horn over the market.
            castle.horn(q, (0, -y - 0.35, z1 + rise - 0.1), (0, -1), 1.5, 0.15, IVORY, bend=0.55, n=5)
    else:
        cd.roof(q, -x, x, y, z1, rise)
        for deg, xx in ((90, x), (-90, -x)):
            city.lite(lambda: more.gable_at(q, g, deg, xx, 0, y, z1, rise, seed=seed + 5))
        steep, cd.roof = cd.roof, city.plain_roof
        for i, dx in enumerate(dormers):
            cd.dormer(q, g, dx, -y + 0.25, z1 + 0.3, 0.8, 1.3, 1.15, y * 0.8, seed=seed + i)
            if not LITE:
                castle.horn(q, (dx, -y + 0.1, z1 + 2.7), (0, -1), 0.7, 0.08, IVORY, bend=0.5, n=3)
        cd.roof = steep
    m = turned(0, 0, (y0 + y1) / 2)
    s.merge(q, m)
    w.merge(g, m)


def chimney(s, x, y, z0, z1, a=0.95, b=0.8):
    bx(s, x - a / 2, x + a / 2, y - b / 2, y + b / 2, z0, z1, STONE, 0, True)
    if LITE:
        return
    raw_box(s, x - a / 2 - 0.1, x + a / 2 + 0.1, y - b / 2 - 0.1, y + b / 2 + 0.1, z1 - 0.28, z1, QUOIN, 0.04)
    for sg in (-1, 1):
        raw_spin(s, [(0.15, 0), (0.12, 0.4), (0.16, 0.44), (0.08, 0.45)], 7, POT, (x + sg * a * 0.24, y, z1))


def stone(s, x0, x1, y0, y1, h):
    cd.box(s, x0 - 0.1, x1 + 0.1, y0, y1 + 0.1, -6, 0.5, STONE, 0.06)
    cd.box(s, x0, x1, y0, y1, 0.45, h, STONE, 0.04)


# ---------------------------------------------------------------- the smith


def anvil_icon(s, m=None, t=0.02, col=GILT):
    p = [(-0.75, 0.32), (0.42, 0.32), (0.42, 0.1), (0.2, 0.02), (0.14, -0.16), (0.34, -0.3), (0.34, -0.42), (-0.34, -0.42), (-0.34, -0.3), (-0.14, -0.16), (-0.2, 0.0), (-0.45, 0.1)]
    extrude(s, p, np.eye(4) if m is None else m, t, col, back=t > 0.05)


def sword(s, m, long=1.1, col=STEEL, grip=c(0x5B2A2A)):
    """Point to +z, its flat to -y."""
    if LITE:
        return
    q = Soup()
    for sg in (-1, 1):
        for e in (-1, 1):
            v = np.array([(0, sg * 0.014, 0), (e * 0.045, 0, 0), (e * 0.036, 0, long * 0.86), (0, sg * 0.01, long * 0.86), (0, 0, long)])
            q.add(v, [[0, 1, 2, 3]], (*shade(col[:3], 1.12 if e * sg > 0 else 0.86), col[3]), n=np.tile([e * 0.5, sg * 1.0, 0], (5, 1)))
            q.add(v, [[3, 2, 4]], col, n=np.tile([e * 0.5, sg * 1.0, 0], (5, 1)))
    raw_stick(q, (-0.16, 0, 0), (0.16, 0, 0), 0.05, 0.05, GILT)
    raw_stick(q, (0, 0, 0), (0, 0, -0.24), 0.04, 0.04, grip)
    raw_spin(q, [(0.001, -0.31), (0.04, -0.27), (0.001, -0.23)], 5, GILT)
    s.merge(q, m)


def hammer(s, m, long=0.6, col=STEEL_D):
    q = Soup()
    raw_stick(q, (0, 0, 0), (0, 0, long), 0.05, 0.05, OAK_L)
    raw_stick(q, (-0.15, 0, long), (0.15, 0, long), 0.11, 0.11, col)
    s.merge(q, m)


def shield(s, m, k, col, trim=GILT, sign=True):
    if LITE:
        return
    p = [(-0.42, 0.5), (0, 0.6), (0.42, 0.5), (0.42, 0.0), (0.26, -0.38), (0, -0.62), (-0.26, -0.38), (-0.42, 0.0)]
    q = Soup()
    extrude(q, p, np.eye(4), 0.07, trim)
    extrude(q, [(x * 0.86, z * 0.86) for x, z in p], at(0, -0.045), 0.008, col, back=False)
    if sign:
        castle.crest(q, np.eye(4), 0, -0.055, 0, 0.62, IVORY)
    m = np.array(m) @ at(k=k)
    s.merge(q, m)


def armour(s, x, y, z, deg=0.0, col=STEEL, cloth=c(0x9C2F3C)):
    """A harness on its stand: helmet with horns, breastplate, pauldrons, a skirt of plates."""
    hard(x, y, z, 0.8, 0.5, 1.95, deg)
    if LITE:
        return
    q = Soup()
    raw_stick(q, (0, 0, 0), (0, 0, 0.9), 0.07, 0.07, OAK_L)
    raw_stick(q, (-0.24, 0, 0.03), (0.24, 0, 0.03), 0.07, 0.05, OAK_L)
    raw_stick(q, (0, -0.24, 0.03), (0, 0.24, 0.03), 0.07, 0.05, OAK_L)
    e = np.eye(4)
    e[1, 1] = 0.72
    p = Soup()
    raw_spin(p, [(0.31, 0.66), (0.24, 0.92)], 9, cloth, smooth_=False)
    raw_spin(p, [(0.3, 0.84), (0.21, 1.02), (0.22, 1.06), (0.285, 1.3), (0.24, 1.5), (0.1, 1.56), (0.001, 1.57)], 10, col)
    raw_spin(p, [(0.225, 1.02), (0.235, 1.07)], 10, GILT)
    q.merge(p, e)
    for sg in (-1, 1):
        raw_spin(q, [(0.17, 1.33), (0.16, 1.42), (0.09, 1.52), (0.001, 1.55)], 8, col, (sg * 0.31, 0, 0))
        raw_spin(q, [(0.085, 1.0), (0.095, 1.36)], 7, STEEL_D, (sg * 0.34, 0, 0))
        castle.horn(q, (sg * 0.1, 0, 1.86), (sg, 0.1), 0.3, 0.045, IVORY, 0.6, 3)
    raw_spin(q, [(0.11, 1.58), (0.15, 1.68), (0.155, 1.82), (0.1, 1.95), (0.001, 1.99)], 9, col)
    raw_stick(q, (-0.13, -0.12, 1.78), (0.13, -0.12, 1.78), 0.09, 0.03, SOOT)
    s.merge(q, at(x, y, z, deg))


def rack(s, x, y, z, long, deg=0.0):
    """Real blades in a row (caldrath_wares.py), points down, their guards between the pegs of a carved rail; the lower one is lined with hide."""
    q = Soup()
    h = long / 2
    if LITE:
        raw_stick(q, (0, 0, 0), (0, 0, 1.3), long, 0.3, OAK)
        return s.merge(q, at(x, y, z, deg))
    import caldrath_wares as ware  # it draws on this file

    for sg in (-1, 1):
        extrude(q, [(-0.3, 0), (0.3, 0), (0.3, 0.05), (0.2, 0.09), (0.09, 0.12), (-0.09, 0.12), (-0.2, 0.09), (-0.3, 0.05)], at(sg * h, 0, 0, 90), 0.09, OAK)
        raw_box(q, sg * h - 0.045, sg * h + 0.045, -0.05, 0.05, 0.1, 1.27, OAK, 0.014)
        for zz in (0.3, 1.0):
            raw_box(q, sg * h - 0.052, sg * h + 0.052, -0.057, 0.057, zz, zz + 0.035, FORGED, 0)
        castle.horn(q, (sg * h, 0, 1.25), (sg, 0), 0.24, 0.045, IVORY, 0.5, 5)
        # A brace from post to rail.
        raw_stick(q, (sg * (h - 0.04), 0.0, 0.92), (sg * (h - 0.24), 0.0, 1.13), 0.04, 0.05, OAK_L)
    raw_box(q, -h, h, -0.1, 0.035, 1.13, 1.2, OAK_L, 0.014)
    raw_box(q, -h, h, -0.14, 0.05, 0.13, 0.2, OAK_L, 0.014)
    raw_box(q, -h + 0.06, h - 0.06, -0.12, 0.03, 0.2, 0.208, c(0x5B2A2A), 0)
    kinds = ((ware.oath, 0.0), (ware.sabre, 0.0), (ware.flame, 0.03), (ware.eastern, 0.0), (ware.oath, 0.0), (ware.sabre, 0.0))
    for i, (build, up) in enumerate(kinds):
        px = -h + long * (i + 0.5) / len(kinds)
        ware.put(q, build, ware.up(px, -0.125, 1.225 + up, 0, 1.0, 180 + (0.8, -1.2, 0.0, 1.5, -0.7, 1.0)[i]))
        for e in (-0.045, 0.045):
            tube(q, [(px + e, -0.08, 1.165), (px + e, -0.16, 1.17), (px + e, -0.175, 1.2)], 0.009, 5, FORGED)
    s.merge(q, at(x, y, z, deg))


def shown(w, build, m, a=0.85):
    """Goods behind a pane, in the light of its lamps."""
    q = Soup()
    build(q)
    q.c = [np.concatenate([k[:, :3], np.full((len(k), 1), a, np.float32)], 1) for k in q.c]
    w.merge(q, m)


def wheel(s, x, y, z, r, lean=0.0):
    """An eight-spoked wheel facing -y, light enough to stand about in numbers."""
    if LITE:
        return
    q = Soup()
    n = 12
    p = [(math.cos(i * math.tau / n), math.sin(i * math.tau / n)) for i in range(n + 1)]
    for (a, b), (d, e) in zip(p, p[1:]):
        raw_stick(q, (r * a, 0, r * b), (r * d, 0, r * e), 0.09, 0.13, TIMBER_L)
    for i in range(4):
        a, b = math.cos(i * math.pi / 4 + 0.2), math.sin(i * math.pi / 4 + 0.2)
        raw_stick(q, (-r * a, 0, -r * b), (r * a, 0, r * b), 0.05, 0.06, TIMBER)
    raw_stick(q, (0, -0.1, 0), (0, 0.08, 0), 0.2, 0.2, IRON)
    k, j = math.cos(lean), math.sin(lean)
    s.merge(q, at(x, y, z) @ np.array([[1, 0, 0, 0], [0, k, -j, 0], [0, j, k, 0], [0, 0, 0, 1.0]]))


def grindstone(s, x, y, z):
    hard(x, y, z, 0.6, 0.9, 1.0)
    if LITE:
        return
    q = Soup()
    raw_spin(q, [(0.001, -0.07), (0.4, -0.07), (0.42, -0.05), (0.42, 0.05), (0.4, 0.07), (0.001, 0.07)], 16, c(0xA79C8A), smooth_=False)
    m = np.array([[0, 0, 1, x], [1, 0, 0, y], [0, 1, 0, z + 0.62], [0, 0, 0, 1.0]])
    s.merge(q, m)
    for sg in (-1, 1):
        for e in (-1, 1):
            raw_stick(s, (x + sg * 0.17, y + e * 0.4, z), (x + sg * 0.14, y, z + 0.64), 0.07, 0.07, OAK_L)
    raw_stick(s, (x - 0.3, y, z + 0.62), (x + 0.3, y, z + 0.62), 0.05, 0.05, IRON)
    raw_box(s, x - 0.14, x + 0.14, y - 0.42, y + 0.42, z + 0.12, z + 0.27, OAK, 0.02)


def great_forge(s, w, x, y, z):
    """The hearth: a dragon's mouth of dark stone against the back wall, its fire in it, a hood of beaten iron."""
    D, B = c(0x5E5450), c(0x74675F)
    bx(s, x - 1.5, x + 1.5, y - 1.5, y, z, z + 0.78, D, 0.06, True)
    bx(s, x - 1.5, x - 1.02, y - 1.5, y, z + 0.78, z + 2.0, D, 0.06, True)
    bx(s, x + 1.02, x + 1.5, y - 1.5, y, z + 0.78, z + 2.0, D, 0.06, True)
    # The fire's own light on the stone behind it.
    v = np.array([(x - 1.02, y - 0.04, z + 0.78), (x + 1.02, y - 0.04, z + 0.78), (x + 1.02, y - 0.04, z + 2.3), (x - 1.02, y - 0.04, z + 2.3), (x, y - 0.04, z + 1.25)])
    k = np.array([[0.5, 0.12, 0.03, 0.5], [0.5, 0.12, 0.03, 0.5], [0.12, 0.02, 0.01, 0.5], [0.12, 0.02, 0.01, 0.5], [1.0, 0.42, 0.1, 0.5]])
    w.add(v, [[0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4]], k, n=np.tile([0, -1.0, 0], (5, 1)))
    quad(w, (x - 1.0, y - 1.32, z + 0.8), (x + 1.0, y - 1.32, z + 0.8), (x + 1.0, y - 0.05, z + 0.86), (x - 1.0, y - 0.05, z + 0.86), (0.62, 0.12, 0.02, 0.5), (0, 0, 1))
    rnd = np.random.default_rng(8)
    flames = ((-0.68, 0.7, 0.2), (-0.36, 1.05, 0.25), (0.02, 1.25, 0.3), (0.42, 1.0, 0.25), (0.72, 0.66, 0.18), (-0.12, 0.8, 0.22))
    for i, (dx, h, r) in enumerate(flames):
        yy = y - 0.5 - 0.22 * (i % 2)
        lean = rnd.uniform(-0.12, 0.12)
        for kk, cc in ((1.0, FIRE[0]), (0.66, FIRE[2])):
            pts = [(x + dx, yy - (0 if kk == 1 else 0.12), z + 0.84), (x + dx + lean * 0.4, yy - (0 if kk == 1 else 0.14), z + 0.84 + h * 0.3 * kk), (x + dx + lean, yy - 0.05, z + 0.84 + h * 0.65 * kk), (x + dx + lean * 1.8, yy, z + 0.84 + h * kk)]
            tube(w, pts, [r * 0.7 * kk, r * kk, r * 0.55 * kk, 0.004], 4 if LITE else 5, cc)
        if LITE and i == 3:
            break
    if not LITE:
        for i in range(14):
            more_c = FIRE[rnd.integers(0, 3)] if rnd.random() > 0.35 else (0.16, 0.05, 0.04, 0.5)
            r = rnd.uniform(0.06, 0.12)
            raw_spin(w, [(0.001, -r * 0.6), (r, 0), (0.001, r * 0.7)], 5, more_c, (x + rnd.uniform(-0.88, 0.88), y - rnd.uniform(0.3, 1.25), z + 0.87), smooth_=False)
        for i in range(7):
            px = x - 1.0 + 2.0 * (i + 0.5) / 7
            raw_box(s, px - 0.135, px + 0.135, y - 1.56, y - 1.3, z + 0.76, z + 0.93, (*shade(B[:3], rnd.uniform(0.85, 1.15)), 0.0), 0.03)
            # Teeth along the hood's lip.
            v = np.array([(px - 0.12, y - 1.62, z + 2.03), (px + 0.12, y - 1.62, z + 2.03), (px, y - 1.6, z + 1.72)])
            s.add(v, [[0, 1, 2]], IVORY, n=np.tile([0, -1.0, 0], (3, 1)))
        # Two horns and a blade already red.
        for sg in (-1, 1):
            castle.horn(s, (x + sg * 1.36, y - 1.35, z + 2.2), (sg, -0.35), 1.0, 0.17, IVORY, 0.55, 5)
        raw_stick(w, (x + 0.3, y - 0.9, z + 0.97), (x + 0.42, y - 1.75, z + 1.03), 0.07, 0.03, FIRE[1])
        raw_stick(s, (x + 0.42, y - 1.75, z + 1.03), (x + 0.5, y - 2.2, z + 1.06), 0.05, 0.05, IRON)
    bx(s, x - 1.62, x + 1.62, y - 1.62, y, z + 2.0, z + 2.27, c(0x3A3638), 0.04, True)
    raw_spin(s, [(1.95, 0), (1.1, 0.85), (0.9, 1.6)], 4, c(0x453F40), (x, y - 0.72, z + 2.25), smooth_=False, turn=math.pi / 4)


def smith():
    s, w = Soup(), Soup()
    trade = c(0x3B3034)
    cd.PAINTS.add(trade[:3])
    x0, x1, mid = -7.4, 7.4, 1.9  # the open forge to the left of `mid`, the shop to its right
    back, h = 8.0, 4.05
    apron(s, x0 - 0.1, x1 + 0.1)
    # The forge: a hall one walks into. Three walls, a floor, a ceiling.
    bx(s, x0, mid, -0.05, 6.2, -5, F, (*srgb(0x8F8476), 0.75), 0, True)
    bx(s, x0, x0 + 0.55, 0.3, 6.6, -5, h, STONE, 0.05, True)
    bx(s, x0, mid + 0.3, 6.1, 6.7, -5, h, STONE, 0.05, True)
    bx(s, x0, x1, 6.6, back, -5, h, STONE, 0.05, True)
    bx(s, mid - 0.05, x1, 1.2, 6.7, -5, h, STONE, 0.05, True)
    bx(s, x0, x1, 0.0, back, h, h + 0.3, OAK, 0.04, True)
    if not LITE:
        for sx, sy, x, y in ((1, -1, x1, 1.2),):
            cd.quoins(s, x, y, 0.4, h - 0.02, sx, sy)
        for x in np.arange(x0 + 1.0, mid, 1.15):
            raw_stick(s, (x, 0.1, h - 0.12), (x, 6.1, h - 0.12), 0.2, 0.22, OAK_L)
        # Stone flags of the floor's edge.
        for i in range(8):
            a = x0 + 0.1 + (mid - x0 - 0.2) * i / 8
            raw_box(s, a, a + (mid - x0 - 0.2) / 8 - 0.015, -0.1, 0.35, F - 0.1, F + 0.02, (*shade(STEP[:3], 0.8 + 0.06 * (i * 3 % 4)), 0.0), 0.03)
    # Two great posts, carved, with braces swept like ribs.
    for x in (x0 + 0.3, mid - 0.16):
        bx(s, x - 0.26, x + 0.26, -0.02, 0.5, 0, F + 0.6, QUOIN, 0.05, True)
        bx(s, x - 0.18, x + 0.18, 0.06, 0.42, F + 0.6, h, OAK, 0.04, True)
        if LITE:
            continue
        for z in (F + 0.75, h - 1.2):
            raw_box(s, x - 0.22, x + 0.22, 0.02, 0.46, z, z + 0.12, IRON, 0.02)
        for sg in (-1, 1):
            if (x < x0 + 1 and sg < 0) or (x > mid - 1 and sg > 0):
                continue
            line = [(x + sg * (0.12 + 1.15 * t ** 1.6) * 1.25, 0.22, h - 1.4 + 1.35 * math.sin(t * math.pi / 2)) for t in np.linspace(0, 1, 6)]
            tube(s, line, [0.11, 0.12, 0.11, 0.1, 0.09, 0.07], 6, IVORY)
    fascia(s, x0, x1, 0.0, h - 0.06, h + 0.72, trade, GILT)
    scales(s, x0 + 0.15, mid - 0.1, -0.13, h + 0.44, 2, 0.26, c(0x57494D))
    great_forge(s, w, -2.8, 6.1, F)
    # His block, his tub and his seat (`FORGE`, smithWork.ts), plain: near by stand those of caldrath_rooms.py.
    if not LITE:
        q = Soup()
        raw_stick(q, (0, 0.08, 0), (0, 0.08, 0.54), 0.9, 0.78, OAK_L)
        raw_stick(q, (0, 0.64, 0), (0, 0.64, 0.27), 0.8, 0.32, OAK)
        s.merge(q, at(-4.578, 2.712, F, 24))
        raw_spin(s, [(0.29, 0), (0.33, 0.42), (0.29, 0.84), (0.001, 0.82)], 9, OAK_L, (-5.62, 2.95, F))
        raw_spin(s, [(0.24, 0), (0.28, 0.23), (0.24, 0.46), (0.001, 0.46)], 9, OAK_L, (-1.75, 1.75, F))
    # Inside, as seen from afar: the anvil at the fire (the smith brings his own iron, smithTools.ts), water, tools, coal, a bench.
    # Who comes near sees the workshop of caldrath_rooms.py in its place; its walls, its front and the anvil's place are these.
    if not LITE:
        q = Soup()
        more.anvil(q, 0, 0)
        s.merge(q, at(-4.35, 2.2, F - 0.08, 24, 1.28))
        cd.barrel(s, -0.65, 5.2, 1.0)
        raw_spin(s, [(0.25, 0.775), (0.001, 0.775)], 12, c(0x3E6F8C), (-0.65, 5.2, 0))
        rnd = np.random.default_rng(3)
        for i in range(16):
            r = rnd.uniform(0.1, 0.2)
            raw_spin(s, [(0.001, -r), (r, 0), (0.001, r * 0.8)], 5, c((0x2A2628, 0x3A3436, 0x211E20)[i % 3]), (-6.4 + rnd.normal() * 0.2, 4.2 + rnd.normal() * 0.35, F + 0.1 + max(0, 0.35 - abs(rnd.normal()) * 0.3)), smooth_=False)
        # Tools on the back wall between hearth and shop.
        for p, q in ((-6.75, -4.6), (-0.9, 1.6)):
            raw_box(s, p, q, 6.0, 6.1, F + 1.95, F + 2.05, OAK_L, 0.02)
        for i in range(9):
            px = -6.5 + i * 0.5 if i < 4 else -0.75 + (i - 4) * 0.5
            hammer(s, at(px, 5.98, F + 1.2 - 0.1 * (i % 3)) if i % 3 else at(px, 5.98, F + 1.35), 0.62 + 0.1 * (i % 3), (STEEL_D, IRON, c(0x8A6A4A))[i % 3])
        for px, cc in ((-5.7, 0x2F4A86), (0.35, 0x9C2F3C)):
            shield(s, at(px, 5.95, F + 2.85), 0.95, c(cc), sign=px > 0)
        raw_box(s, 0.0, 1.7, 5.2, 6.0, F + 0.82, F + 0.94, OAK_L, 0.03)
        for px in (0.12, 1.58):
            raw_stick(s, (px, 5.6, F), (px, 5.6, F + 0.84), 0.1, 0.6, OAK)
        for i in range(2):
            sword(s, np.array([[0, 0, 1, 0.3 + 0.02 * i], [-1, 0, 0, 5.4 + i * 0.28], [0, -1, 0, F + 0.97], [0, 0, 0, 1.0]]), 0.95)
        # A ship's lantern from the beams, and a hanging row of horseshoes.
        raw_stick(s, (-0.2, 2.6, h - 0.1), (-0.2, 2.6, h - 0.55), 0.03, 0.03, IRON)
        raw_spin(s, [(0.001, h - 0.5), (0.2, h - 0.68)], 6, IRON, (-0.2, 2.6, 0), smooth_=False)
        raw_spin(w, [(0.15, h - 0.68), (0.12, h - 1.02), (0.001, h - 1.04)], 6, WARM, (-0.2, 2.6, 0), smooth_=False)
        # Horseshoes on the beam.
        for i in range(5):
            pts = [(-2.0 + i * 0.6 + math.cos(a) * 0.1, 0.0, h - 0.33 + math.sin(a) * 0.13) for a in np.linspace(math.pi * 0.8, math.pi * 2.2, 6)]
            tube(s, pts, 0.022, 4, STEEL_D)
    # The shop beside it.
    # Its door is as wide as a knight in harness needs; the game's hero is 76 cm (`HOUSES`, rooms.ts).
    P = (mid + 0.12, 4.34, 6.06, x1 - 0.12)
    for x in P:
        pilaster(s, x, 0.0, F, 2.95, trade, GILT)

    def goods(s, w, a, b, y0, y1, z):
        raw_box(w, a, b, y0 + 0.5, y1, z, z + 0.16, lit(0x7A2430, 0.85), 0.02)
        if LITE:
            return
        import caldrath_wares as ware

        for i, (build, low) in enumerate(((ware.oath, 0.46), (ware.eastern, 0.5), (ware.flame, 0.46), (ware.sabre, 0.46), (ware.oath, 0.46))):
            shown(w, build, at(a + (b - a) * (i + 0.5) / 5, y1 - 0.14, z + low))
        for i, field in enumerate((ware.CRIMSON, ware.AZURE)):
            shown(w, lambda q: ware.kite(q, field), at(a + (b - a) * (0.2 + 0.6 * i), y0 + 0.44, z + 0.47, 0, 0.62))
        raw_spin(w, [(0.1, 0), (0.11, 0.02), (0.03, 0.04), (0.03, 0.14)], 12, lit(0x6B4530, 0.85), ((a + b) / 2, y0 + 0.28, z))
        shown(w, lambda q: ware.helm(q, 0, 0xC9D0DA, ware.GOLD), at((a + b) / 2, y0 + 0.28, z + 0.15))

    def pride(s, w, a, b, y0, y1, z):
        raw_box(w, a, b, y0 + 0.3, y1, z, z + 0.2, lit(0x7A2430, 0.85), 0.02)
        if not LITE:
            import caldrath_wares as ware

            shown(w, ware.kite, at((a + b) / 2, y1 - 0.2, z + 0.86, 0, 1.15))

    window(s, w, P[0] + 0.12, P[1] - 0.12, 0.0, trade, GILT, goods, tints=[0xFFB04A, 0xE07A24])
    door(s, w, P[1] + 0.12, P[2] - 0.12, 0.0, trade, GILT, c(0x6E2B2A))
    window(s, w, P[2] + 0.12, P[3] - 0.12, 0.0, trade, GILT, pride, tints=[0xFFB04A, 0xE07A24], bars=1)
    # The fascia's lower edge over the shop closes down to its windows.
    bx(s, mid, x1, -0.06, 1.25, 2.9, h, trade, 0.03, True)
    if not LITE:
        for i in range(9):
            px = mid + 0.35 + i * 0.6
            raw_stick(s, (px, -0.07, 3.0), (px, -0.07, h - 0.12), 0.4, 0.04, OAK)
        castle.crest(s, np.eye(4), (P[1] + P[2]) / 2, -0.1, 3.42, 0.8, IVORY)
    # Over the forge: the anvil, hammer and sword crossed behind it.
    zc = h + 1.95
    if LITE:
        anvil_icon(w, at(-2.7, -0.25, zc, 0, 1.5), 0.3, lit(0x93A3BC, 0.725))
    else:
        for sg in (-1, 1):
            raw_stick(s, (-2.7 + sg * 0.75, -0.1, h + 0.8), (-2.7 + sg * 0.6, -0.1, zc - 0.5), 0.12, 0.12, IRON)
        a = math.radians(48)
        for sg in (-1, 1):
            r = np.array([[math.cos(a), 0, sg * math.sin(a), 0], [0, 1, 0, 0], [-sg * math.sin(a), 0, math.cos(a), 0], [0, 0, 0, 1.0]])
            m = at(-2.7 - sg * 1.15, 0.05, zc - 0.62) @ r
            if sg > 0:
                sword(s, m @ at(k=2.35), 1.12)
            else:
                hammer(s, m @ at(k=2.6), 1.0, STEEL_D)
        anvil_icon(w, at(-2.7, -0.25, zc - 0.12, 0, 1.55), 0.2, lit(0x93A3BC, 0.725))
        anvil_icon(s, at(-2.7, -0.14, zc - 0.12, 0, 1.72), 0.1, c(0x4A3B34))
        for sg in (-1, 1):
            castle.horn(s, (-2.7 + sg * 1.6, -0.1, h + 0.85), (sg, 0), 1.3, 0.16, IVORY, 0.4, 5)
    hanging(s, x1 - 0.1, -0.1, 3.95, trade, lambda q: anvil_icon(q), 1.0)
    # The house over it.
    upper(s, w, 14.8, 0.25, back, h + 0.7, h + 3.35, 4.6, [(-5.6, 1.15), (0.6, 1.15), (3.1, 1.5), (5.8, 1.1)], front=False, dormers=(-3.6, 3.6), seed=3, flowers=(ROSE, None))
    chimney(s, -2.8, 5.8, h + 3.0, h + 9.6, 1.9, 1.5)
    # Out in the street.
    rack(s, 3.25, -1.3, 0.17, 1.9)
    # Plain suits for eyes from afar: near by the real ones stand on these plinths (armourStand.ts), and `HOUSES` (rooms.ts) takes these out.
    armour(s, 1.35, -1.0, 0.17, -14)
    armour(s, 6.95, -1.2, 0.17, 18, STEEL_D, c(0x2F4A86))
    if not LITE:
        import caldrath_wares as ware

        ware.harness(s, 1.35, -1.0, 0.17, -14, 0)
        ware.harness(s, 6.95, -1.2, 0.17, 18, 1)
    grindstone(s, -6.4, -1.15, 0.17)
    # What one would walk through: barrels, wheels, the anvil, the work bench.
    hard(-5.35, -0.75, 0.17, 0.7, 0.7, 1.1)
    hard(x0 + 0.62, -0.4, 0.17, 1.6, 0.4, 1.25)
    hard(-4.35, 2.2, F, 1.0, 0.6, 1.0, 24)
    hard(-0.65, 5.2, F, 0.75, 0.75, 1.0)
    hard(0.85, 5.6, F, 1.7, 0.8, 0.94)
    if not LITE:
        cd.barrel(s, -5.35, -0.75, 1.0)
        for i in range(3):
            ware.put(s, (ware.sabre, ware.oath, ware.eastern)[i], ware.up(-5.35 + 0.13 * math.cos(i * 2.1), -0.75 + 0.13 * math.sin(i * 2.1), 1.27, i * 70, 1.0, 174))
        for i, (px, r) in enumerate(((x0 + 0.27, 0.62), (x0 + 0.27, 0.45))):
            wheel(s, px + 0.1 + i * 0.5, -0.3 - 0.22 * i, 0.17 + r, r, -0.16)
    planter(s, 6.18, -1.75, 0.7, 0.5, 0.5, VIOLET, 4)
    planter(s, -0.55, -1.75, 1.5, 0.5, 0.5, VIOLET, 5)
    for x, z in ((mid - 0.16, 2.3), (x0 + 0.3, 2.3), (x1 - 0.1, 2.15)):
        lamp(s, w, x, -0.02, z)
    put_shop("cd-shop-smith", s, w)


# ---------------------------------------------------------------- a shop of eleven metres


def small(s, w, paint, trim, bays, cloth, cloth2, leaf, goods, tints, rise=5.2, front=True, windows=((-3.6, 1.5), (3.6, 1.5)), seed=5, dormers=(), flowers=(VIOLET, SNOW), glow=0xFFC36A, crest_at=None, tower=False, awn=True):
    """Ground floor of stone, the whole width a front of carved wood, a framed storey and a steep roof over it."""
    x, h = 5.5, 4.0
    cd.PAINTS.update((paint[:3], leaf[:3]))
    apron(s, -x - 0.2, x + 0.2)
    stone(s, -x, x, 1.2, 8.0, h)
    bx(s, -x, x, 0.02, 1.25, 2.9, h, paint, 0.03, True)
    edges = sorted({round(e, 2) for b in bays for e in b[1:]})
    posts = []
    for e in edges:
        if not posts or e - posts[-1] > 0.4:
            posts.append(e)
    for kind, a, b in bays:
        a, b = a + 0.12, b - 0.12
        if kind == "door":
            door(s, w, a, b, 0.0, paint, trim, leaf)
        else:
            window(s, w, a, b, 0.0, paint, trim, goods, tints=tints, bars=max(1, round((b - a) / 1.25) - 1), glow=glow)
            if awn:
                awning(s, a - 0.05, b + 0.05, -0.1, 3.42, 1.35, cloth, cloth2, 0.5)
    for e in posts:
        pilaster(s, e, 0.0, F, 2.95, paint, trim)
        console(s, e, -0.1, 3.0, 0.9)
    fascia(s, -x, x, 0.0, 3.42, h + 0.1, paint, trim, crest_at=crest_at, small=0.8)
    upper(s, w, 2 * x, 0.25, 8.0, h + 0.1, h + 2.95, rise, windows, front=front, seed=seed, dormers=dormers, flowers=flowers)
    if not tower:
        chimney(s, x - 0.9 if seed % 2 else -x + 0.9, 5.2, h + 3.0, h + 2.95 + rise + 0.7)


def loaf(s, x, y, z, k=1.0, col=(0xC98A44, 0xE2AE62), long=1.7, a=0.85, deg=0.0):
    if LITE:
        return
    q = Soup()
    raw_spin(q, [(0.11, 0.0, srgb(col[0])), (0.125, 0.06, srgb(col[0])), (0.07, 0.14, srgb(col[1])), (0.001, 0.155, srgb(col[1]))], 5, (*srgb(col[0]), a))
    s.merge(q, at(x, y, z, deg, k) @ np.diag([long, 1, 1, 1]))


def cake(s, x, y, z, k, cols, a=0.9):
    """Tiers of cream on a foot, berries round the rims."""
    if LITE:
        return
    raw_spin(s, [(0.13 * k, 0), (0.03 * k, 0.12 * k), (0.27 * k, 0.16 * k)], 8, (*srgb(0xF3E6CC), a), (x, y, z))
    zz = z + 0.17 * k
    for i, r in enumerate((0.22, 0.15, 0.08)[: len(cols)]):
        r, hh = r * k, 0.15 * k
        cc, cream = srgb(cols[i]), srgb(0xFFF4E2)
        raw_spin(s, [(r, 0, cc), (r, hh * 0.72, cc), (r * 1.06, hh * 0.78, cream), (0.001, hh, cream)], 8, (*cc, a), (x, y, zz))
        zz += hh
        for j in range(5 if i < len(cols) - 1 else 1):
            b = j * math.tau / 5
            e = r * 0.85 if i < len(cols) - 1 else 0
            raw_spin(s, [(0.032 * k, 0), (0.001, 0.055 * k)], 4, (*srgb(0xC22B3A), a), (x + math.cos(b) * e, y + math.sin(b) * e, zz), smooth_=False)


def basket(s, x, y, z, k=1.0, col=c(0xA9793F)):
    if LITE:
        return
    raw_spin(s, [(0.22 * k, 0), (0.33 * k, 0.27 * k), (0.27 * k, 0.25 * k), (0.001, 0.2 * k)], 8, col, (x, y, z))


def crate(s, x, y, z, a=0.6, b=0.45, h=0.32, deg=0.0, col=TIMBER_L):
    if LITE:
        return
    q = Soup()
    for sg in (-1, 1):
        n = max(2, round(h / 0.15))
        for zz in [0.08 + (h - 0.15) * i / (n - 1) for i in range(n)]:
            raw_stick(q, (-a / 2, sg * b / 2, zz), (a / 2, sg * b / 2, zz), 0.03, 0.11, col)
            raw_stick(q, (sg * a / 2, -b / 2, zz), (sg * a / 2, b / 2, zz), 0.03, 0.11, col)
    if h > 0.4:
        raw_stick(q, (0, 0, 0.02), (0, 0, h * 0.55), a - 0.05, b - 0.05, OAK)
    quad(q, (-a / 2, -b / 2, h * 0.55), (a / 2, -b / 2, h * 0.55), (a / 2, b / 2, h * 0.55), (-a / 2, b / 2, h * 0.55), OAK_L, (0, 0, 1))
    s.merge(q, at(x, y, z, deg))


def board(s, w, x, y, z, deg=10):
    """A chalk board on two legs."""
    hard(x, y + 0.1, z, 0.6, 0.35, 1.05, deg)
    if LITE:
        return
    q = Soup()
    raw_box(q, -0.3, 0.3, -0.03, 0.03, 0.12, 1.05, OAK_L, 0.02)
    quad(q, (-0.25, -0.034, 0.18), (0.25, -0.034, 0.18), (0.25, -0.034, 0.98), (-0.25, -0.034, 0.98), c(0x26332F), (0, -1, 0))
    for i, (a, b) in enumerate(((-0.16, 0.16), (-0.2, 0.12), (-0.2, 0.18), (-0.2, 0.06))):
        raw_stick(q, (a, -0.036, 0.86 - i * 0.16), (b, -0.036, 0.86 - i * 0.16), 0.012, 0.03, c(0xE9DFC8))
    for sg in (-1, 1):
        raw_stick(q, (sg * 0.26, 0.02, 0.3), (sg * 0.26, 0.26, 0), 0.04, 0.04, OAK_L)
        raw_stick(q, (sg * 0.26, 0, 0.14), (sg * 0.26, 0, 0), 0.04, 0.04, OAK_L)
    s.merge(q, at(x, y, z, deg))


# ---------------------------------------------------------------- the baker


def flow(key, parts=3):
    """A smooth line through a few points."""
    key = [np.array(p, float) for p in key]
    out, n = [], len(key)
    for i in range(n - 1):
        q = [key[max(0, min(n - 1, i + j))] for j in (-1, 0, 1, 2)]
        for u in np.arange(parts) / parts:
            out.append(0.5 * (2 * q[1] + (q[2] - q[0]) * u + (2 * q[0] - 5 * q[1] + 4 * q[2] - q[3]) * u * u + (3 * q[1] - q[0] - 3 * q[2] + q[3]) * u ** 3))
    return out + [key[-1]]


def pretzel(k=1.0):
    """Its line in x, z, one unit high."""
    # Over the crown, down both sides, crossed at the waist, the ends on the shoulders.
    key = [(-0.42, 0.18), (-0.2, -0.05), (0.05, -0.22), (0.3, -0.42), (0.52, -0.38), (0.62, -0.1), (0.55, 0.22), (0.32, 0.44), (0.0, 0.36), (-0.32, 0.44), (-0.55, 0.22), (-0.62, -0.1), (-0.52, -0.38), (-0.3, -0.42), (-0.05, -0.22), (0.2, -0.05), (0.42, 0.18)]
    out = flow(key, 2)
    return [(v[0] * k, 0.05 * k * math.sin(i * 0.38), v[1] * k) for i, v in enumerate(out)]


def baker():
    s, w = Soup(), Soup()
    paint = c(0x4B2E20)

    def goods(s, w, a, b, y0, y1, z):
        for zz in (0.72, 1.2):
            raw_box(w, a, b, y1 - 0.42, y1, z + zz, z + zz + 0.05, lit(0x9A6636, 0.85), 0)
            n = int((b - a) / 0.55)
            for i in range(n):
                loaf(w, a + (b - a) * (i + 0.5) / n, y1 - 0.2, z + zz + 0.05, 1.3 + 0.25 * (i % 2), ((0xB97434, 0xE0A458), (0xD49A4E, 0xF3CF8E), (0x9A5A2A, 0xC98A44))[(i + int(zz * 10)) % 3], (1.35, 1.0, 1.6)[i % 3])
        n = max(2, int((b - a) / 0.85))
        for i in range(n):
            xx = a + (b - a) * (i + 0.5) / n
            if i % 2 == 0:
                cake(w, xx, y0 + 0.35, z, 1.35, ((0xF2B7C4, 0xF7DDE2, 0xF2B7C4), (0xF6E7C8, 0xE9A6B4), (0x8A4B2C, 0xF3E3C6, 0x8A4B2C))[(i // 2 + (a > 0)) % 3])
            else:
                basket(w, xx, y0 + 0.35, z, 1.0, lit(0xA9793F, 0.85))
                for j in range(4):
                    loaf(w, xx + 0.13 * math.cos(j * 1.57), y0 + 0.35 + 0.1 * math.sin(j * 1.57), z + 0.22 + 0.04 * (j % 2), 0.8, (0xD0893A, 0xF0BE70), 1.2, 0.9, j * 50)

    small(s, w, paint, GILT, (("window", -5.35, -0.95), ("door", -0.95, 0.95), ("window", 0.95, 5.35)), c(0xB23A3A), c(0xF2E2C2), c(0x7B4A2A), goods, [0xFFD98A, 0xF2A65A, 0xFFEBC2], seed=7, flowers=(srgb(0xE8574C), SNOW), windows=((-3.5, 1.5), (3.5, 1.5)), rise=5.4)
    # The great pretzel, salt on it, an ear of corn to each side.
    line = pretzel(1.75)
    m = at(0, -0.5, 5.45)
    tube(w, line, [0.1 + 0.11 * math.sin(math.pi * i / (len(line) - 1)) ** 0.6 for i in range(len(line))], 5 if LITE else 6, lit(0xC67A2E, 0.8), m)
    if not LITE:
        rnd = np.random.default_rng(4)
        for i in range(14):
            p = line[rnd.integers(3, len(line) - 3)]
            raw_spin(w, [(0.001, -0.03), (0.035, 0), (0.001, 0.03)], 4, lit(0xFFF6E0, 0.85), (p[0] + rnd.normal() * 0.05, -0.68 + rnd.uniform(-0.02, 0.03), 5.45 + p[2] + rnd.normal() * 0.05), smooth_=False)
        for sg in (-1, 1):
            tube(s, [(sg * 0.35, -0.3, 4.15), (sg * 1.05, -0.35, 4.5), (sg * 1.45, -0.4, 5.3), (sg * 1.35, -0.42, 6.1)], 0.03, 4, GILT)
            for i in range(11):
                u = 0.35 + 0.65 * i / 10
                p = (sg * (1.05 + 0.4 * math.sin(u * 2.4)), -0.42, 4.5 + 1.7 * u)
                petal(s, (p[0] + (0.09 if i % 2 else -0.09), p[1], p[2]), (0, -1, 0.1), 0.13, srgb(0xE9BC55), sg * 0.4 + (0.6 if i % 2 else -0.6))
        for sg in (-1, 1):
            raw_stick(s, (sg * 0.95, 0.25, 5.25), (sg * 0.95, -0.4, 5.25), 0.07, 0.07, IRON)

    def icon(q):
        tube(q, [(a, b * 0.4, d) for a, b, d in pretzel(1.15)], 0.085, 4, c(0xE0A04A))

    hanging(s, 5.45, -0.1, 3.95, c(0x7E2A2A), icon)
    # On the street: a stand of bread, sacks of flour, crates.
    if LITE:
        bx(s, -4.6, -2.4, -1.5, -0.8, 0.17, 1.2, OAK_L, 0, True)
    else:
        for sg in (-1, 1):
            raw_stick(s, (-3.5 + sg * 1.08, -1.55, 0.17), (-3.5 + sg * 1.08, -0.7, 1.55), 0.07, 0.09, OAK)
            raw_stick(s, (-3.5 + sg * 1.08, -0.7, 0.17), (-3.5 + sg * 1.08, -0.7, 1.55), 0.07, 0.09, OAK)
        for k, (yy, zz) in enumerate(((-1.42, 0.42), (-1.12, 0.84), (-0.86, 1.24))):
            raw_box(s, -4.58, -2.42, yy - 0.2, yy + 0.2, zz, zz + 0.05, OAK_L, 0.015)
            raw_stick(s, (-4.58, yy - 0.2, zz + 0.07), (-2.42, yy - 0.2, zz + 0.07), 0.03, 0.07, OAK)
            for i in range(5):
                loaf(w, -4.3 + i * 0.4, yy, zz + 0.05, 1.2, ((0xB97434, 0xE0A458), (0xD49A4E, 0xF3CF8E))[(i + k) % 2], (1.3, 0.95)[(i + k) % 2], 0.74, 90 if k == 1 else 0)
        for x, y, k in ((4.7, -0.95, 1.0), (4.1, -0.8, 0.85), (4.5, -1.35, 0.8)):
            raw_spin(s, [(0.24 * k, 0), (0.33 * k, 0.18 * k), (0.3 * k, 0.52 * k), (0.13 * k, 0.66 * k), (0.2 * k, 0.78 * k), (0.001, 0.72 * k)], 9, c(0xE6D7B4), (x, y, 0.17))
        basket(s, 2.0, -0.95, 0.17, 1.15)
        for i in range(7):
            b = i * 0.9
            tube(s, [(2.0 + 0.1 * math.cos(b), -0.95 + 0.1 * math.sin(b), 0.3), (2.0 + 0.26 * math.cos(b), -0.95 + 0.24 * math.sin(b), 1.08)], [0.055, 0.04], 5, c((0xC98A44, 0xDDA557)[i % 2]))
        crate(s, 2.9, -0.95, 0.17, deg=8)
        for i in range(6):
            loaf(w, 2.72 + 0.18 * (i % 3), -1.05 + 0.2 * (i // 3), 0.38, 0.75, (0xD0893A, 0xF0BE70), 1.0, 0.74)
    for x, y, wide, tall in ((4.4, -1.0, 1.1, 0.85), (2.0, -0.95, 0.65, 1.0), (2.9, -0.95, 0.65, 0.5)):
        hard(x, y, 0.17, wide, 0.65, tall)
    board(s, w, 1.25, -1.55, 0.17, 12)
    planter(s, -1.75, -1.75, 1.0, 0.5, 0.5, srgb(0xE8574C), 11)
    planter(s, 4.75, -1.85, 1.4, 0.5, 0.5, VIOLET, 12)
    for x in (-0.95, 0.95):
        lamp(s, w, x, -0.12, 2.15, 0.9)
    put_shop("cd-shop-baker", s, w)


# ---------------------------------------------------------------- the tailor


def gown(s, x, y, z, k, col, col2, a=0.0, wide=0.36):
    """A dress on its stand."""
    if LITE:
        return
    A, B = srgb(col), srgb(col2)
    raw_spin(s, [(wide, 0.12, A), (wide * 0.6, 0.6, A), (0.13, 0.94, A), (0.125, 0.97, B), (0.165, 1.18, A), (0.15, 1.33, A), (0.05, 1.41, A), (0.045, 1.5, srgb(0xE8D3B4)), (0.001, 1.53, srgb(0xE8D3B4))], 8, (*A, a), (x, y, z), turn=x)
    raw_spin(s, [(wide * 1.03, 0.12), (wide * 1.0, 0.18)], 8, (*B, a), (x, y, z), turn=x)
    for sg in (-1, 1):
        raw_spin(s, [(0.001, 1.14), (0.08, 1.25), (0.001, 1.36)], 5, (*A, a), (x + sg * 0.18, y, z))
    raw_stick(s, (x, y, z), (x, y, z + 0.4), 0.05, 0.05, (*srgb(0x5A3A28), a))


def bolt(s, m, long, r, col, a=0.0):
    """A roll of cloth lying along y, its loose end hanging."""
    if LITE:
        return
    q = Soup()
    raw_spin(q, [(0.001, 0), (r, 0.002), (r, long)], 7, (*srgb(col), a), smooth_=False)
    s.merge(q, np.array(m) @ np.array([[1, 0, 0, 0], [0, 0, 1, 0], [0, -1, 0, 0], [0, 0, 0, 1.0]]))


def scissors(q, k=1.0, col=GILT, t=0.02):
    for sg in (-1, 1):
        a = sg * 0.32
        r = lambda p: (p[0] * math.cos(a) + p[1] * math.sin(a), -p[0] * math.sin(a) + p[1] * math.cos(a))
        extrude(q, [r(p) for p in ((-0.05 * k, -0.1 * k), (0.05 * k, -0.1 * k), (0.045 * k, 0.45 * k), (0.0, 0.72 * k), (-0.045 * k, 0.45 * k))], at(0, sg * 0.01), t, col, back=t > 0.05)
        c0 = r((-sg * 0.05 * k, -0.36 * k))
        tube(q, [(c0[0] + math.cos(b) * 0.15 * k, 0, c0[1] + math.sin(b) * 0.2 * k) for b in np.linspace(0, math.tau, 11)], 0.035 * k, 4, col)


def tailor():
    s, w = Soup(), Soup()
    paint = c(0x1F4A4C)

    def goods(s, w, a, b, y0, y1, z):
        cols = ((0x8E2B4C, 0xF0C766), (0x2F6E8C, 0xF3E6CC), (0x6A3FA0, 0xF0C766), (0xD9A23C, 0x7A2430))
        raw_box(w, a, b, y1 - 0.14, y1, z + 0.95, z + 1.0, lit(0x6B4530, 0.85), 0)
        n = int((b - a) / 0.95)
        for i in range(n):
            xx = a + (b - a) * (i + 0.5) / n
            gown(w, xx, y0 + 0.42, z - 0.05, 1.0, *cols[(i + (a > 0) * 2) % 4], a=0.88)
            for j in range(2):
                bolt(w, at(xx + (b - a) / n / 2 + (j - 0.5) * 0.16 if i < n - 1 else xx, y1 - 0.3, z + 0.08 + 0.13 * (j % 2)), 0.28, 0.075, (0xC75D7C, 0x4F86A8, 0xE2A336, 0x6FA05A)[(i + j) % 4], 0.85)
        for i in range(int((b - a) / 0.38)):
            bolt(w, at(a + 0.18 + i * 0.38, y1 - 0.24, z + 1.08), 0.22, 0.08, (0x9C2F3C, 0x3E6F9C, 0xE2B24A, 0x7E5BB0, 0xF0E3CC)[i % 5], 0.85)

    small(s, w, paint, GILT, (("window", -5.35, -0.45), ("door", -0.45, 1.45), ("window", 1.45, 5.35)), c(0x2A7F86), c(0xEFE3C8), c(0x8E2B4C), goods, [0x8FE0D8, 0xFFD98A, 0x4FB0B8], seed=6, flowers=(SNOW, ROSE), windows=((-3.6, 1.5), (0.0, 1.0), (3.6, 1.5)), front=False, dormers=(-2.9, 2.9), rise=4.8)
    # Over the door: a spool as tall as a man, its thread through a needle, down into the fascia.
    m = at(0.5, -0.62, 4.32)
    q, g = Soup(), Soup()
    A = srgb(0xC23A5E)
    raw_spin(q, [(0.001, 0), (0.62, 0), (0.62, 0.16), (0.44, 0.24)], 8 if LITE else 14, c(0xB98A4E))
    raw_spin(q, [(0.44, 1.5), (0.62, 1.58), (0.62, 1.74), (0.2, 1.78), (0.001, 1.78)], 8 if LITE else 14, c(0xB98A4E))
    raw_spin(g, [(0.44 + 0.07 * (i % 2), 0.24 + 1.26 * i / (3 if LITE else 10), shade(A, 1.1 if i % 2 else 0.75)) for i in range(4 if LITE else 11)], 8 if LITE else 12, (*A, 0.8))
    s.merge(q, m)
    w.merge(g, m)
    if not LITE:
        tube(w, flow([(0.98, -0.75, 5.65), (1.35, -0.85, 5.95), (1.78, -0.8, 6.3), (2.1, -0.75, 5.8), (1.85, -0.78, 5.2), (1.95, -0.7, 4.7), (2.35, -0.6, 4.5), (2.8, -0.55, 4.75), (3.15, -0.5, 4.4)]), 0.035, 4, (*A, 0.8))
        tube(s, [(1.72, -0.86, 4.35), (1.76, -0.8, 5.6), (1.78, -0.78, 6.25)], [0.006, 0.05, 0.06], 5, STEEL)
        tube(s, [(1.78 + math.cos(b) * 0.05, -0.78, 6.36 + math.sin(b) * 0.14) for b in np.linspace(0, math.tau, 9)], 0.025, 4, STEEL)
        raw_stick(s, (0.5, 0.2, 5.0), (0.5, -0.5, 5.0), 0.1, 0.1, IRON)
    hanging(s, -5.45, -0.1, 3.95, c(0x7A2440), lambda q: scissors(q, 0.95))
    # On the street: cloaks on a rail, rolls in a barrel, a gown by the door.
    if LITE:
        bx(s, 2.2, 4.6, -1.3, -1.0, 0.17, 1.7, c(0x5A6E86), 0, True)
    else:
        for x in (2.15, 4.65):
            raw_stick(s, (x, -1.15, 0.17), (x, -1.15, 1.95), 0.07, 0.07, OAK)
            raw_stick(s, (x, -1.42, 0.21), (x, -0.88, 0.21), 0.08, 0.06, OAK)
        raw_stick(s, (2.0, -1.15, 1.9), (4.8, -1.15, 1.9), 0.06, 0.06, GILT)
        for i, cc in enumerate((0x2F4A86, 0x9C2F3C, 0x3F6A45, 0x6A3FA0, 0xC68A2E, 0x2C6E78)):
            x = 2.45 + i * 0.4
            k = 0.16
            cloak = [(-0.07, 0.0), (0.07, 0.0), (0.3, -0.12), (0.34, -1.3), (0.17, -1.36), (0, -1.3), (-0.17, -1.36), (-0.34, -1.3), (-0.3, -0.12)]
            extrude(s, cloak, at(x, -1.15 - 0.04 * (i % 2), 1.8, 28), 0.07, c(cc))
            extrude(s, [(-0.345, -1.18), (0.345, -1.18), (0.345, -1.25), (-0.345, -1.25)], at(x, -1.15 - 0.04 * (i % 2), 1.8, 28), 0.08, GILT)
            raw_stick(s, (x, -1.15, 1.78), (x, -1.15, 1.92), 0.02, 0.02, IRON)
        cd.barrel(s, -4.7, -0.95, 0.95)
        for i, cc in enumerate((0xC75D7C, 0x4F86A8, 0xE2B24A, 0x6FA05A, 0xF0E3CC, 0x7E5BB0)):
            b = i * 1.05
            o = np.array([-4.7 + 0.15 * math.cos(b), -0.95 + 0.15 * math.sin(b), 0.5])
            tube(s, [o, o + (0.12 * math.cos(b), 0.12 * math.sin(b), 1.0 + 0.12 * (i % 3))], 0.075, 6, c(cc))
            raw_spin(s, [(0.075, 0), (0.001, 0.01)], 6, c(cc), tuple(o + (0.12 * math.cos(b), 0.12 * math.sin(b), 1.0 + 0.12 * (i % 3))))
        gown(s, -3.7, -1.0, 0.17, 1.0, 0x3E4FA0, 0xE9B955)
        gown(s, -2.75, -1.15, 0.17, 1.0, 0xE7DCC8, 0xA33A46)
    for x, y in ((-4.7, -0.95), (-3.7, -1.0), (-2.75, -1.15)):
        hard(x, y, 0.17, 0.65, 0.65, 1.5)
    planter(s, -1.3, -1.75, 1.3, 0.5, 0.5, VIOLET, 21)
    planter(s, 1.75, -1.8, 0.95, 0.5, 0.5, ROSE, 22)
    for x in (-0.45, 1.45):
        lamp(s, w, x, -0.12, 2.15, 0.9)
    put_shop("cd-shop-tailor", s, w)


# ---------------------------------------------------------------- the florist


def bucket(s, x, y, z, k, seed, a=0.0, metal=0x8FA0A8, glow=0.0):
    if LITE:
        return
    raw_spin(s, [(0.13 * k, 0), (0.2 * k, 0.32 * k)], 7, (*srgb(metal), a), (x, y, z))
    # A kind of its own in every bucket: `seed` says which.
    kind, k0, dye = (("tulip", 0.11, (0xD8342E, 0xF2A23A)), ("daisy", 0.105, (0xF6F0E4, 0xE88BB4)), ("rose", 0.115, (0xE0527E, 0xF8DDE4)), ("spike", 0.1, (0x8A5BD8, 0x5C78E0)), ("sunflower", 0.13, (0xF2B82A, 0xF2B82A)))[(seed + seed // 10 * 2) % 5]
    goods.posy(s, x, y, z + 0.27 * k, kind, srgb(dye[seed // 10 % 2]), seed, 7, 0.23 * k, (0.5 if kind != "spike" else 0.36) * k, k0 * k, a, False)
    for i in range(5):
        b = i * math.tau / 5 + seed
        d = np.array([math.cos(b), math.sin(b), 0.7])
        bloom.spray(s, np.array([x, y, z + 0.33 * k]) + d * 0.09 * k, d, 0.13 * k, (*srgb(GREENS[i % 3]), (glow or a) * 0.8), bloom.LEAF)


def blossom(s, m, r, col, col2, petals=7, a=0.8):
    """One great flower, its petals in two rounds."""
    for ring, (rr, n, cc, y) in enumerate(((r, petals, col, 0.0), (r * 0.66, petals, col2, -0.12))):
        for i in range(n):
            b = (i + 0.5 * ring) * math.tau / n
            u, v = np.array([math.cos(b), 0, math.sin(b)]), np.array([-math.sin(b), 0, math.cos(b)])
            wide = rr * math.sin(math.pi / n) * 1.25
            pts = np.array([[0, y, 0], u * rr * 0.55 + v * wide * 0.85 + [0, y - 0.06 * r, 0], u * rr + v * wide * 0.35 + [0, y - 0.24 * r, 0], u * rr * 1.04 + [0, y - 0.18 * r, 0], u * rr - v * wide * 0.35 + [0, y - 0.24 * r, 0], u * rr * 0.55 - v * wide * 0.85 + [0, y - 0.06 * r, 0], u * rr * 0.6 + [0, y + 0.03 * r, 0]])
            A = np.array(srgb(cc))
            t = np.array([0.6, 0.95, 1.15, 1.2, 1.15, 0.95, 0.8])
            q = Soup()
            for sg in (-1.0, 1.0):
                q.add(pts + [0, 0.006 * sg, 0], [[6, 0, 1], [6, 1, 2], [6, 2, 3], [6, 3, 4], [6, 4, 5], [6, 5, 0]], np.concatenate([np.minimum(1, A[None] * t[:, None]), np.full((7, 1), a)], 1), n=np.tile([u[0] * 0.3, sg, u[2] * 0.3], (7, 1)))
            s.merge(q, m)
    q = Soup()
    raw_spin(q, [(0.001, 0.16 * r), (0.15 * r, 0.09 * r), (0.18 * r, 0.0)], 8, lit(0xF6C445, a))
    s.merge(q, np.array(m) @ np.array([[1, 0, 0, 0], [0, 0, -1, -0.15], [0, 1, 0, 0], [0, 0, 0, 1.0]]))


def florist():
    s, w = Soup(), Soup()
    paint = c(0x28452F)
    five = (VIOLET, ROSE, SNOW, SUN, srgb(0xE8574C), LILAC)

    def goods(s, w, a, b, y0, y1, z):
        raw_box(w, a, b, y1 - 0.4, y1, z + 0.62, z + 0.67, lit(0x8A6B45, 0.82), 0)
        n = int((b - a) / 0.56)
        for i in range(n):
            xx = a + (b - a) * (i + 0.5) / n
            bucket(w, xx, y0 + 0.3, z, 0.95, 40 + i, 0.86, (0x9FB4BC, 0xC98A54, 0x7FA0C0)[i % 3])
            bucket(w, xx, y1 - 0.2, z + 0.67, 0.75, 70 + i, 0.86, (0xC98A54, 0xE6D7B4, 0x9FB4BC)[i % 3])

    small(s, w, paint, GILT, (("door", -5.35, -3.45), ("window", -3.45, 1.0), ("window", 1.0, 5.35)), c(0x4E8A50), c(0xF3EBD2), c(0x5B7F4A), goods, [0xCDB8F6, 0xF6B8CC, 0xBFE0A0], seed=9, flowers=(ROSE, VIOLET), windows=((-3.5, 1.3), (0.0, 1.5), (3.5, 1.3)), rise=5.4, glow=0xFFD596)
    # A great blossom over the fascia, two smaller beside it, leaves behind them.
    big = at(1.0, -0.55, 5.35)
    blossom(w, big, 1.12, 0x8A4FD0, 0xD9A8F4, 6 if LITE else 8)
    if not LITE:
        blossom(w, at(-0.35, -0.45, 4.75), 0.6, 0xE8709A, 0xFBD3DF, 6)
        blossom(w, at(2.35, -0.45, 4.7), 0.55, 0xF2E9D8, 0xFFF9EC, 6)
        for sg, xx, zz, k in ((-1, 0.0, 5.7, 1.0), (1, 2.05, 5.75, 1.0), (-1, -0.9, 4.5, 0.8), (1, 2.95, 4.5, 0.8)):
            v = [(xx, zz), (xx + sg * 0.4 * k, zz + 0.32 * k), (xx + sg * 0.95 * k, zz + 0.25 * k), (xx + sg * 0.5 * k, zz - 0.12 * k)]
            extrude(s, v, at(0, -0.35), 0.04, c(0x4F8A3C))
        raw_stick(s, (1.0, 0.2, 5.1), (1.0, -0.5, 5.3), 0.08, 0.08, IRON)

    def icon(q):
        for i in range(6):
            b = i * math.tau / 6
            extrude(q, disc(0.21, 8, math.cos(b) * 0.27, math.sin(b) * 0.27), at(0, 0.002 * i), 0.01, c(0xB79BF0), back=False)
        extrude(q, disc(0.15, 8), at(0, -0.015), 0.01, GILT, back=False)

    hanging(s, 5.45, -0.1, 3.95, c(0x2F5A3A), icon)
    # Wisteria over the door and along the cornice, down both sides.
    vine(s, -5.6, -0.4, 3.35, -3.2, -0.4, 3.45, 5, 26, 0.3, 8, w)
    vine(s, -5.65, -0.25, 0.5, -5.6, -0.3, 3.4, 6, 14, 0.22, 0)
    vine(s, -3.2, -0.4, 4.2, 5.5, -0.45, 4.2, 7, 14, 0.2, 8, w)
    vine(s, 5.6, -0.2, 4.2, 5.55, 0.0, 7.0, 8, 20, 0.28, 3)
    # Stepped stands full of buckets, a hand cart, baskets under the awning's edge.
    if LITE:
        bx(s, -2.9, 0.3, -1.5, -0.5, 0.17, 0.8, (*shade(ROSE, 0.7), 0.0), 0, True)
        bx(s, 1.9, 3.9, -1.6, -0.7, 0.5, 1.15, (*shade(VIOLET, 0.8), 0.0), 0, True)
    else:
        for k, (yy, zz) in enumerate(((-1.5, 0.17), (-1.08, 0.42), (-0.68, 0.7))):
            if k:
                raw_box(s, -3.05, 0.35, yy - 0.2, yy + 0.2, zz - 0.06, zz, OAK_L, 0.015)
                for xx in (-2.95, 0.25):
                    raw_stick(s, (xx, yy, 0.17), (xx, yy, zz - 0.05), 0.07, 0.3, OAK)
            for i in range(5):
                bucket(w, -2.65 + i * 0.64 + 0.12 * (k % 2), yy, zz, 1.0, 100 + k * 10 + i, 0.72, (0x8FA0A8, 0xB87A4C)[(i + k) % 2], glow=0.3)
        q = Soup()
        raw_box(q, -0.95, 0.95, -0.45, 0.45, 0.5, 0.58, OAK_L, 0.02)
        for sg in (-1, 1):
            raw_box(q, -0.95, 0.95, sg * 0.45 - 0.03, sg * 0.45 + 0.03, 0.56, 0.82, c(0x3F6A5A), 0.015)
            raw_box(q, sg * 0.95 - 0.03, sg * 0.95 + 0.03, -0.45, 0.45, 0.56, 0.82, c(0x3F6A5A), 0.015)
            wheel(q, 0.35, sg * 0.56, 0.42, 0.38)
            raw_stick(q, (-0.9, sg * 0.32, 0.6), (-1.75, sg * 0.32, 0.78), 0.05, 0.06, OAK)
        raw_stick(q, (-0.75, 0, 0), (-0.75, 0, 0.52), 0.07, 0.07, OAK)
        bed(q, -0.9, -0.3, -0.42, 0.42, 0.78, VIOLET, 31, 0.9, 0.3)
        bed(q, -0.3, 0.3, -0.42, 0.42, 0.78, SNOW, 32, 0.9, 0.3)
        bed(q, 0.3, 0.9, -0.42, 0.42, 0.78, ROSE, 33, 0.9, 0.3)
        s.merge(q, at(2.9, -1.35, 0.17, -8))
        for i, xx in enumerate((-2.2, -0.2, 2.2, 4.2)):
            raw_stick(s, (xx, -1.42, 2.7), (xx, -1.42, 2.42), 0.015, 0.015, IRON)
            raw_spin(s, [(0.001, 2.1), (0.15, 2.16), (0.2, 2.3)], 7, c(0x8A6238), (xx, -1.42, 0))
            bouquet(w, xx, -1.42, 2.34, 0.25, five[(i * 2 + 1) % 6], 130 + i, 20, 0.3)
    planter(s, 4.85, -1.7, 1.2, 0.55, 0.55, VIOLET, 34)
    for x in (-3.45, 5.35):
        lamp(s, w, x, -0.12, 2.15, 0.9)
    put_shop("cd-shop-flowers", s, w)


# ---------------------------------------------------------------- the jeweller


def gem(s, x, y, z, r, col, a=0.95, tall=1.0, sides=6):
    """Cut: a flat table, a girdle, a point; every facet its own tone."""
    if LITE:
        return
    q = Soup()
    raw_spin(q, [(0.001, 0), (r, 0.95 * r * tall), (0.62 * r, 1.4 * r * tall), (0.001, 1.4 * r * tall)], sides, lit(col, a), smooth_=False)
    k = 0
    for i, cc in enumerate(q.c):
        cc = cc.copy()
        for j in range(0, len(cc), 4):
            cc[j : j + 4, :3] = np.minimum(1, cc[j : j + 4, :3] * (0.6, 1.35, 0.95, 1.7, 0.78, 1.15)[k % 6])
            k += 1
        q.c[i] = cc
    s.merge(q, at(x, y, z, 20))


def crystal(s, x, y, z, r, h, col, lean=(0, 0), a=0.9):
    q = Soup()
    raw_spin(q, [(r * 0.8, 0), (r, h * 0.72), (0.001, h)], 5 if not LITE else 4, lit(col, a), smooth_=False)
    for i, cc in enumerate(q.c):
        cc = cc.copy()
        for j in range(0, len(cc), 4):
            cc[j : j + 4, :3] = np.minimum(1, cc[j : j + 4, :3] * (0.65, 1.3, 0.9, 1.5, 0.8)[(j // 4) % 5])
        q.c[i] = cc
    m = np.eye(4)
    m[0, 2], m[1, 2], m[:3, 3] = lean[0], lean[1], (x, y, z)
    s.merge(q, m)


def jeweller():
    s, w = Soup(), Soup()
    paint = c(0x2C2752)
    hues = (0xB04BE0, 0x35C6E8, 0xF0506E, 0x5BE08A, 0xF6B93C, 0x6E7BFF)

    def goods(s, w, a, b, y0, y1, z):
        for k in range(3):
            raw_box(w, a, b, y0 + 0.22 * k + 0.12, y1, z + 0.17 * k, z + 0.17 * (k + 1), lit(0x4A2468, 0.82), 0.02)
        n = int((b - a) / 0.42)
        for i in range(n):
            xx = a + (b - a) * (i + 0.5) / n
            gem(w, xx, y0 + 0.24, z + 0.18, 0.085, hues[i % 6])
            if i % 2:
                gem(w, xx, y0 + 0.46, z + 0.35, 0.11, hues[(i + 2) % 6], tall=1.2)
        m = max(1, int((b - a) / 1.15))
        for i in range(m):
            xx = a + (b - a) * (i + 0.5) / m
            # A bust with its collar of gold.
            raw_spin(w, [(0.13, 0), (0.17, 0.2), (0.11, 0.34), (0.065, 0.4), (0.06, 0.52), (0.001, 0.54)], 8, lit(0x241C40, 0.8), (xx + 0.3, y1 - 0.24, z + 0.51))
            tube(w, [(xx + 0.3 + math.cos(b_) * 0.13, y1 - 0.24 + math.sin(b_) * 0.13, z + 0.86 + 0.09 * math.sin(b_)) for b_ in np.linspace(0, math.tau, 11)], 0.018, 4, lit(0xF6C95A, 0.95))
            gem(w, xx + 0.3, y1 - 0.4, z + 0.66, 0.06, hues[(i * 2) % 6])
            for j, (dx, hh, lx) in enumerate(((0, 0.62, 0.0), (-0.12, 0.42, -0.35), (0.12, 0.46, 0.35), (0.02, 0.3, 0.1))):
                crystal(w, xx - 0.32 + dx, y1 - 0.22 - 0.04 * j, z + 0.5, 0.07, hh, (0xA44BE8, 0x46B8F0)[i % 2], (lx, -0.1 * j))

    small(s, w, paint, GILT, (("door", -2.95, -1.05), ("window", -1.05, 2.15), ("window", 2.15, 5.35)), c(0x4338A0), c(0x5A4CC0), c(0x5A3A8C), goods, [0xB48CFF, 0x7CC8FF, 0xF6A8D8], seed=8, flowers=(VIOLET, LILAC), windows=((-1.2, 1.1), (1.5, 1.3), (4.0, 1.1)), front=False, dormers=(2.6,), rise=4.8, glow=0xFFCE8A, tower=True)
    # A round tower keeps the treasure: its cap the city's blue.
    more.tower(s, w, -4.25, 1.25, 1.5, 9.4)
    if not LITE:
        for i in range(5):
            b = -math.pi / 2 + (i - 2) * 0.62
            castle.horn(s, (-4.25 + math.cos(b) * 1.62, 1.25 + math.sin(b) * 1.62, 9.0), (math.cos(b), math.sin(b)), 1.0, 0.12, IVORY, 0.45, 4)
        castle.crest(s, np.eye(4), -4.25, -0.24, 2.85, 0.62, GILT)
    # The great stone, held by a dragon's claw of gold.
    zc = 4.3
    q = Soup()
    raw_spin(q, [(0.001, 0), (0.95, 1.05), (0.62, 1.55), (0.001, 1.55)], 6 if LITE else 8, lit(0xA24BEE, 0.86), smooth_=False)
    for i, cc in enumerate(q.c):
        cc = cc.copy()
        for j in range(0, len(cc), 4):
            cc[j : j + 4, :3] = np.minimum(1, cc[j : j + 4, :3] * (0.55, 1.2, 0.85, 1.75, 0.7, 1.4, 0.95, 1.1)[(j // 4 * 3 + j // 32) % 8])
        q.c[i] = cc
    w.merge(q, at(2.1, -0.55, zc + 0.32, 11))
    if not LITE:
        for i in range(6):
            b = i * math.tau / 6 + 0.3
            u = np.array([math.cos(b), math.sin(b), 0])
            line = [np.array([2.1, -0.55, zc + 0.05]) + u * r_ + np.array([0, 0, h_]) for r_, h_ in ((0.12, 0.0), (0.55, 0.35), (0.98, 0.95), (1.0, 1.4), (0.8, 1.66))]
            tube(s, line, [0.12, 0.1, 0.085, 0.06, 0.008], 5, GILT)
        raw_spin(s, [(0.42, -0.14), (0.3, 0.02), (0.16, 0.1), (0.2, 0.22)], 8, GILT, (2.1, -0.4, zc))
    hanging(s, 5.45, -0.1, 3.95, c(0x3A2A6E), lambda q: (extrude(q, [(-0.45, 0.15), (-0.22, 0.4), (0.22, 0.4), (0.45, 0.15), (0, -0.45)], np.eye(4), 0.02, c(0xC9A2FF), back=False), extrude(q, [(-0.2, 0.15), (0, 0.4), (0.2, 0.15), (0, -0.45)], at(0, -0.015), 0.01, c(0xE9D8FF), back=False)))
    # Beside the door two pillars with a lit stone in ivory claws; a table under glass-green cloth.
    for x in (-3.1, -0.85):
        bx(s, x - 0.24, x + 0.24, -1.22, -0.74, 0.17, 1.0, QUOIN, 0.04, True)
        if LITE:
            continue
        raw_box(s, x - 0.3, x + 0.3, -1.28, -0.68, 0.95, 1.08, SILL, 0.03)
        hb.diamond(s, x, -1.22, 0.6, 0.15, GILT, paint)
        for i in range(4):
            b = i * math.pi / 2 + 0.78
            castle.horn(s, (x + math.cos(b) * 0.2, -0.98 + math.sin(b) * 0.2, 1.06), (-math.cos(b) * 0.6, -math.sin(b) * 0.6), 0.42, 0.05, IVORY, 0.35, 3)
        gem(w, x, -0.98, 1.16, 0.2, (0x4FC4F0, 0xB65BF2)[x > -2], 0.9, 1.2, 7)
    if LITE:
        bx(s, 1.7, 3.6, -1.5, -0.85, 0.17, 1.0, c(0x35295E), 0, True)
    else:
        raw_box(s, 1.65, 3.65, -1.52, -0.82, 0.92, 0.99, OAK, 0.02)
        for sg, yy in ((-1, -1.53), (1, -0.81)):
            quad(s, (1.63, yy, 0.98), (3.67, yy, 0.98), (3.67, yy, 0.3), (1.63, yy, 0.3), c(0x3E2F78), (0, sg, 0))
            quad(s, (1.63, yy + 0.004 * sg, 0.4), (3.67, yy + 0.004 * sg, 0.4), (3.67, yy + 0.004 * sg, 0.33), (1.63, yy + 0.004 * sg, 0.33), GILT, (0, sg, 0))
        for sg, xx in ((-1, 1.63), (1, 3.67)):
            quad(s, (xx, -1.53, 0.98), (xx, -0.81, 0.98), (xx, -0.81, 0.3), (xx, -1.53, 0.3), c(0x34276A), (sg, 0, 0))
        quad(s, (1.63, -1.53, 0.995), (3.67, -1.53, 0.995), (3.67, -0.81, 0.995), (1.63, -0.81, 0.995), c(0x46368A), (0, 0, 1))
        for i in range(5):
            raw_box(s, 1.8 + i * 0.36, 2.06 + i * 0.36, -1.38, -1.12, 1.0, 1.06, c((0x7A2A4A, 0xE6DCC4)[i % 2]), 0.02)
            gem(w, 1.93 + i * 0.36, -1.25, 1.06, 0.075, hues[i], 0.9)
        for j, (dx, hh, lx) in enumerate(((0, 0.6, 0.0), (-0.13, 0.4, -0.4), (0.13, 0.45, 0.4), (0.24, 0.3, 0.6), (-0.22, 0.28, -0.6))):
            crystal(w, 3.3 + dx, -1.0, 1.0, 0.075, hh, 0xA44BE8, (lx, 0), 0.86)
    planter(s, 4.75, -1.75, 1.4, 0.55, 0.55, VIOLET, 41)
    planter(s, 0.45, -1.8, 1.4, 0.5, 0.5, LILAC, 42)
    for x in (-2.95, -1.05):
        lamp(s, w, x, -0.12, 2.15, 0.9)
    put_shop("cd-shop-jeweller", s, w)


# ---------------------------------------------------------------- the café


def lights(s, w, a, b, sag, n):
    """A string of small lamps from a to b."""
    a, b = np.array(a, float), np.array(b, float)
    p = [a + (b - a) * u - np.array([0, 0, sag * 4 * u * (1 - u)]) for u in np.linspace(0, 1, n + 1)]
    if not LITE:
        for u, v in zip(p, p[1:]):
            quad(s, u + [0, 0, 0.012], v + [0, 0, 0.012], v - [0, 0, 0.012], u - [0, 0, 0.012], IRON, (0, -1, 0))
    for i, u in enumerate(p[1:-1]):
        if LITE and i % 3:
            continue
        r = 0.1 if LITE else 0.068
        raw_spin(w, [(0.001, -2.6 * r), (r, -1.3 * r), (0.001, 0)], 4, lit(0xFFC860, 1.0), tuple(u), smooth_=False)


def egg(s, w, x, y, z, k, col):
    """A paper lantern shaped like a dragon's egg, ribs of brass."""
    if LITE:
        return
    raw_stick(s, (x, y, z + 0.62 * k), (x, y, z + 0.4 * k), 0.012, 0.012, IRON)
    prof = [(0.05, -0.36), (0.2, -0.26), (0.28, -0.05), (0.22, 0.2), (0.06, 0.4)]
    a, b = srgb(col), srgb(0xFFE2A6)
    raw_spin(w, [(r * k, h * k, tuple(u * m + v * (1 - m) for u, v in zip(a, b))) for (r, h), m in zip(prof, (0.95, 0.6, 0.35, 0.65, 1.0))], 8, lit(col, 0.92), (x, y, z))
    for e, h in ((0.07, 0.4), (0.06, -0.36)):
        raw_spin(s, [(e * k, (h - 0.02) * k), (e * k, (h + 0.03) * k), (0.001, (h + 0.03) * k)], 6, GILT, (x, y, z))


def cup(s, x, y, z, k=1.0, a=0.0):
    if not LITE:
        raw_spin(s, [(0.075 * k, 0), (0.03 * k, 0.014 * k), (0.05 * k, 0.075 * k), (0.001, 0.055 * k)], 4, (*srgb(0xF6EEDC), a), (x, y, z))


def cafe_table(s, x, y, z, seed, cloth=0xF3EAD6, turn=0.0):
    """A round table and two chairs, one to each side of it: `turn` radians off the front's line, so that one can walk behind."""
    rnd = np.random.default_rng(seed)
    chairs = [(turn + i * math.pi + rnd.uniform(-0.12, 0.12), rnd.uniform(-14, 14)) for i in range(2)]
    for b, off in chairs:
        hard(x + math.cos(b) * 0.86, y + math.sin(b) * 0.86, z, 0.44, 0.46, 0.96, math.degrees(b) - 90 + off)
    if LITE:
        return bx(s, x - 0.4, x + 0.4, y - 0.4, y + 0.4, z, z + 0.78, c(cloth), 0, True)
    raw_spin(s, [(0.24, 0), (0.05, 0.05), (0.045, 0.7)], 7, IRON, (x, y, z))
    raw_spin(s, [(0.001, 0.8), (0.48, 0.79), (0.54, 0.52)], 12, c(cloth), (x, y, z), turn=seed)
    raw_spin(s, [(0.545, 0.515), (0.535, 0.56)], 12, GILT, (x, y, z), turn=seed)
    for b, off in chairs:
        q = Soup()
        raw_spin(q, [(0.2, 0.43), (0.21, 0.47), (0.001, 0.5)], 8, c(0x4F5FA8))
        for j in range(4):
            e = j * math.pi / 2 + 0.78
            tube(q, [(math.cos(e) * 0.2, math.sin(e) * 0.2, 0), (math.cos(e) * 0.14, math.sin(e) * 0.14, 0.45)], 0.018, 3, IRON)
        # A back of two curled horns.
        tube(q, [(-0.17, 0.12, 0.45), (-0.21, 0.19, 0.75), (-0.12, 0.22, 0.96), (0.0, 0.2, 0.86), (0.12, 0.22, 0.96), (0.21, 0.19, 0.75), (0.17, 0.12, 0.45)], 0.02, 4, IRON)
        s.merge(q, at(x + math.cos(b) * 0.86, y + math.sin(b) * 0.86, z, math.degrees(b) - 90 + off))
        cup(s, x + math.cos(b) * 0.3, y + math.sin(b) * 0.3, z + 0.8)
    if seed % 4 == 3:
        cake(s, x, y, z + 0.78, 0.85, (0xF2B7C4, 0xFBE9D2), 0.0)
    else:
        raw_spin(s, [(0.05, 0), (0.07, 0.08), (0.04, 0.17)], 6, c(0x6E86C8), (x, y, z + 0.8))
        bouquet(s, x, y, z + 1.03, 0.11, VIOLET, seed, 9)


def cafe():
    s, w = Soup(), Soup()
    paint, X = c(0x34406E), 7.3
    y1, h = 4.1, 4.1  # the house's wall behind the terrace
    apron(s, -X - 0.1, X + 0.1)
    bx(s, -X, X, 0.1, y1 + 0.3, -5, F, (*srgb(0xC9BCA6), 0.75), 0, True)
    # The house: three round arches, the light of the room behind them.
    holes = [(-4.7, 1.45, 2.1), (0.0, 1.5, 2.25), (4.7, 1.45, 2.1)]
    cd.hb.arch_wall(s, -X, X, F, h, y1, y1 + 0.45, holes, STONE, 4 if LITE else 12)
    bx(s, -X, X, 5.6, 8.2, -5, h, STONE, 0.05, True)
    for sg in (-1, 1):
        bx(s, sg * X, sg * (X - 0.4), y1 + 0.3, 8.2, -5, h, STONE, 0.04, True)
    bx(s, -X, X, y1, 8.2, h, h + 0.12, OAK, 0, True)
    bx(s, -X + 0.3, X - 0.3, y1 + 0.3, 5.7, -1, F, OAK_L, 0, True)
    g = np.array(srgb(0xFFC872))
    for cx, hw, sp_ in holes:
        a, b, d = cx - 2.2, cx + 2.2, 5.56
        v = np.array([(a, d, F), (cx, d, F), (b, d, F), (a, d, 1.9), (cx, d, 1.9), (b, d, 1.9), (a, d, h), (cx, d, h), (b, d, h)])
        k = np.array([0.22, 0.4, 0.22, 0.42, 1.0, 0.42, 0.3, 0.6, 0.3])
        w.add(v, [[0, 1, 4, 3], [1, 2, 5, 4], [3, 4, 7, 6], [4, 5, 8, 7]], np.concatenate([g[None] * k[:, None], np.full((9, 1), 0.97)], 1), n=np.tile([0, -1.0, 0], (9, 1)))
        if LITE:
            if cx:
                bx(s, cx - hw, cx + hw, y1 + 0.1, y1 + 0.6, F, F + 0.95, paint, 0, True)
            continue
        hb.arc(s, cx, sp_, hw, hw + 0.28, y1 - 0.1, y1 + 0.05, QUOIN, n=14)
        bx(s, cx - 0.17, cx + 0.17, y1 - 0.18, y1 + 0.1, sp_ + hw - 0.05, sp_ + hw + 0.42, QUOIN, 0.03)
        for sg in (-1, 1):
            for j in range(5):
                bx(s, cx + sg * hw, cx + sg * (hw + (0.36 if j % 2 else 0.26)), y1 - 0.1, y1 + 0.05, F + 0.01 + j * 0.38, F + 0.37 + j * 0.38, (*shade(QUOIN[:3], 0.9 + 0.07 * (j % 3)), 0.0), 0)
            # Curtains drawn aside.
            q = [(cx + sg * hw, sp_ + hw * 0.8), (cx + sg * hw * 0.35, sp_ + hw * 0.92), (cx + sg * hw * 0.62, sp_ - 0.2), (cx + sg * hw * 0.8, F + 1.15), (cx + sg * hw * 0.72, F + 0.6 if cx == 0 else F + 0.95), (cx + sg * hw, F + 0.6 if cx == 0 else F + 0.95)]
            extrude(s, q, at(0, y1 + 0.42), 0.05, c(0x3E4FA0))
        for zz in (1.75, 2.35, 2.9):
            if cx or zz > 2.8:
                raw_box(w, cx - hw, cx + hw, 5.25, 5.55, zz, zz + 0.05, lit(0x8A5A34, 0.85), 0)
                rnd = np.random.default_rng(int(cx * 3 + zz * 10) % 91)
                for i in range(6):
                    xx = cx - hw * 0.86 + hw * 1.72 * i / 5
                    if rnd.random() < 0.55:
                        raw_spin(w, [(0.08, 0), (0.08, 0.15), (0.03, 0.3)], 5, lit((0x4FA08A, 0xC2553C, 0x5A78C8, 0xE2B24A)[rnd.integers(4)], 0.9), (xx, 5.4, zz + 0.05))
                    else:
                        cup(w, xx, 5.38, zz + 0.05, 1.5, 0.95)
        if cx:
            # A counter in the arch: cakes in the light.
            raw_box(s, cx - hw, cx + hw, y1 + 0.02, y1 + 0.55, F, F + 0.92, paint, 0.02)
            raw_box(s, cx - hw - 0.02, cx + hw + 0.02, y1 - 0.1, y1 + 0.6, F + 0.92, F + 1.0, OAK_L, 0.02)
            for i in range(3):
                hb.diamond(s, cx + (i - 1) * 0.9, y1 + 0.02, F + 0.48, 0.17, GILT, paint)
            for i, cols in enumerate(((0xF2B7C4, 0xFBE9D2, 0xF2B7C4), (0x8A4B2C, 0xF3E3C6), (0xBFD9C0, 0xF7F0DC, 0xBFD9C0))):
                cake(w, cx + (i - 1) * 0.85, y1 + 0.25, F + 1.0, 1.35 - 0.25 * (i % 2), cols)
        else:
            for sg in (-1, 1):
                raw_box(s, sg * 0.72 - 0.05, sg * 0.72 + 0.05, y1 + 0.5, y1 + 1.2, F, F + 2.2, OAK, 0.02)
            castle.crest(w, np.eye(4), 0, 5.5, 2.0, 1.5, lit(0xFFF1CF, 0.95))
    # The storey over it.
    upper(s, w, 2 * X, 3.85, 8.2, h + 0.1, h + 2.8, 3.7, [(-5.0, 1.2), (-1.7, 1.2), (1.7, 1.2), (5.0, 1.2)], front=False, dormers=(-3.3, 3.3), seed=12, flowers=(VIOLET, SNOW), jet=0.3, h=0.85)
    chimney(s, 6.0, 6.6, h + 2.9, h + 7.4)
    # The pergola: posts on stone feet, a rail, rafters to the house; the middle swings up like two horns.
    top = 3.45
    posts = (-7.0, -4.75, -2.3, 2.3, 4.75, 7.0)
    for x in posts:
        bx(s, x - 0.2, x + 0.2, -0.02, 0.38, 0, F + 0.7, QUOIN, 0.04, True)
        bx(s, x - 0.1, x + 0.1, 0.08, 0.28, F + 0.7, top, c(0x3F3A4A), 0.02, True)
        st(s, (x, 0.18, top + 0.06), (x, y1 - 0.1, top + 0.06), 0.13, 0.18, OAK_L)
        if not LITE:
            raw_spin(s, [(0.16, F + 0.7), (0.17, F + 0.78), (0.11, F + 0.86)], 8, GILT, (x, 0.18, 0))
    for a, b in ((-7.35, -2.15), (2.15, 7.35)):
        bx(s, a, b, 0.08, 0.28, top, top + 0.17, OAK, 0.03, True)
        if not LITE:
            for x in np.arange(a + 0.5, b, 0.95):
                raw_stick(s, (x, -0.35, top + 0.24), (x, y1, top + 0.24), 0.07, 0.12, OAK_L)
            for y in (1.5, 2.8):
                raw_stick(s, (a, y, top + 0.34), (b, y, top + 0.34), 0.06, 0.07, OAK)
    bow = [(x, 0.18, top + 0.08 + 1.05 * math.cos(x / 2.3 * math.pi / 2)) for x in np.linspace(-2.3, 2.3, 6 if LITE else 13)]
    tube(s, bow, 0.09, 4 if LITE else 6, OAK)
    if not LITE:
        tube(s, [(x, y, z - 0.36) for x, y, z in bow[1:-1]], 0.05, 5, OAK)
        for u in bow[2:-2:2]:
            raw_stick(s, u, (u[0], u[1], u[2] - 0.36), 0.04, 0.04, OAK)
        for sg in (-1, 1):
            castle.horn(s, (sg * 2.3, 0.18, top + 0.1), (sg, -0.2), 1.15, 0.13, IVORY, 0.5, 5)
            castle.horn(s, (sg * 7.2, 0.18, top + 0.1), (sg, -0.2), 0.8, 0.11, IVORY, 0.6, 4)
    # Wisteria over all of it.
    for i, (a, b) in enumerate(((-7.3, -2.2), (2.2, 7.3))):
        vine(s, a, 0.0, top + 0.3, b, 0.0, top + 0.3, 60 + i, 40, 0.34, 7 if LITE else 22, w)
        for j, y in enumerate((0.9, 1.9, 2.9)):
            vine(s, a, y, top + 0.4, b, y, top + 0.4, 62 + i * 5 + j, 18, 0.45, 0 if LITE else 7, w)
    vine(s, -2.2, 0.1, top + 0.4, 0, 0.1, top + 1.15, 80, 16, 0.2, 2 if LITE else 6, w)
    vine(s, 2.2, 0.1, top + 0.4, 0, 0.1, top + 1.15, 81, 16, 0.2, 2 if LITE else 6, w)
    for x, sd in ((-7.0, 82), (7.0, 83), (2.3, 84)):
        vine(s, x, 0.15, F + 0.9, x, 0.15, top, sd, 14, 0.18, 0)
    # The cup over the middle: its steam is a dragon.
    C = lit(0xF3E9D6, 0.78)
    m = at(0, 0.05, top + 1.2)
    q, d = Soup(), Soup()
    raw_spin(q, [(0.001, 0), (0.85, 0), (0.95, 0.06), (0.4, 0.12), (0.72, 0.5), (0.8, 0.95), (0.74, 0.95), (0.6, 0.86), (0.001, 0.84)], 8 if LITE else 14, C)
    tube(q, [(0.7, 0, 0.75), (1.05, 0, 0.82), (1.12, 0, 0.55), (0.85, 0, 0.35), (0.62, 0, 0.38)], 0.07, 4 if LITE else 6, C)
    raw_spin(q, [(0.8, 0.72), (0.83, 0.78), (0.82, 0.84)], 8 if LITE else 14, lit(0xE2AC47, 0.85))
    n = 7 if LITE else 19
    steam = [(0.42 * math.sin(u * 7.2) * (0.35 + 0.65 * u) * (1 - 0.25 * u), 0, 0.8 + 1.75 * u) for u in np.linspace(0, 1, n)]
    tube(d, steam, [0.05 + 0.13 * math.sin(math.pi * min(1, u * 1.15) ** 0.8) for u in np.linspace(0, 1, n)], 4 if LITE else 6, lit(0xBFD0FF, 0.8))
    if not LITE:
        # Its head is the city's crest, its wings rise out of the bend.
        castle.crest(d, np.eye(4), 0.12, -0.03, 2.78, 0.95, lit(0xDCE6FF, 0.82))
        for sg in (-1, 1):
            root = 0.05 * sg
            extrude(d, [(root, 1.72), (sg * 0.55, 2.2), (sg * 1.02, 2.12), (sg * 0.82, 1.88), (sg * 0.86, 1.66), (sg * 0.55, 1.68), (sg * 0.4, 1.46), (root, 1.5)], np.eye(4), 0.04, lit(0x9FB4F6, 0.78))
    w.merge(q, m)
    w.merge(d, m)
    # Strings of lamps from post to post and up to the house.
    for a, b in zip(posts, posts[1:]):
        if a == -2.3:
            lights(s, w, (a, 0.0, top - 0.1), (b, 0.0, top - 0.1), -0.55, 11)
            continue
        lights(s, w, (a, -0.05, top - 0.15), (b, -0.05, top - 0.15), 0.42, 7)
    for a, b in ((-7.0, -3.2), (-2.3, -5.6), (2.3, 5.6), (7.0, 3.2), (-2.3, 0), (2.3, 0)):
        lights(s, w, (a, 0.2, top - 0.05), (b, y1 - 0.05, 3.75), 0.5, 8)
    for x, y, z, k, cc in ((-5.9, 0.9, 2.55, 0.85, 0x6E8CF0), (-3.4, 1.7, 2.7, 1.0, 0xE8709A), (3.4, 1.5, 2.6, 0.95, 0xF0A03C), (5.8, 0.8, 2.65, 0.85, 0x9A6BE8), (-1.6, 2.9, 2.75, 0.8, 0x4FC0B0), (1.7, 3.0, 2.8, 0.85, 0x6E8CF0)):
        egg(s, w, x, y, z, k, cc)
    # Tables: four under the leaves, two on the street; between post and post a box hedge with flowers.
    for i, (x, y) in enumerate(((-5.4, 2.2), (-2.75, 2.0), (3.0, 2.2), (5.6, 1.9))):
        cafe_table(s, x, y, F, 3 + i, (0xF3EAD6, 0xDDE3F6)[i % 2], (0.25, -0.2, 0.2, -0.25)[i])
    for a, b, k in ((-6.75, -5.0, 51), (-4.5, -2.55, 52), (2.55, 4.5, 53), (5.0, 6.75, 54)):
        bx(s, a, b, -0.1, 0.42, F - 0.02, F + 0.5, c(0xBDB2A0), 0.03, True)
        bed(s, a + 0.02, b - 0.02, -0.08, 0.4, F + 0.5, VIOLET if k % 2 else LILAC, k, 0.85, 0.26)
    cafe_table(s, -5.6, -1.25, 0.17, 8, turn=0.12)
    if LITE:
        bx(s, 3.4, 5.2, -1.6, -0.9, 0.17, 1.0, c(0xC9A2B8), 0, True)
    else:
        raw_box(s, 3.35, 5.25, -1.6, -0.88, 0.86, 0.95, OAK_L, 0.02)
        for sg, yy in ((-1, -1.61), (1, -0.87)):
            quad(s, (3.33, yy, 0.96), (5.27, yy, 0.96), (5.27, yy, 0.35), (3.33, yy, 0.35), c(0x8E3F62), (0, sg, 0))
        for i in range(8):
            xx = 3.33 + i * 0.2425
            extrude(s, [(xx, 0.97), (xx + 0.2425, 0.97), (xx + 0.12, 0.72)], at(0, -1.625), 0.008, c((0xF3EAD6, 0xE2AC47)[i % 2]))
        for sg, xx in ((-1, 3.33), (1, 5.27)):
            quad(s, (xx, -1.61, 0.96), (xx, -0.87, 0.96), (xx, -0.87, 0.35), (xx, -1.61, 0.35), c(0x7A3454), (sg, 0, 0))
        cake(w, 3.8, -1.25, 0.95, 1.7, (0xF2B7C4, 0xFBE9D2, 0xF2B7C4), 0.73)
        cake(w, 4.8, -1.25, 0.95, 1.35, (0xBFD9C0, 0xF7F0DC, 0xBFD9C0), 0.73)
        for i in range(5):
            cup(s, 4.16 + 0.1 * (i % 3), -1.45 + 0.17 * (i // 2), 0.95, 1.2)
    board(s, w, -2.3, -0.95, 0.17, -14)
    planter(s, 6.6, -1.75, 1.2, 0.5, 0.5, VIOLET, 56)
    for x in (-2.7, 2.7):
        lamp(s, w, x, y1 - 0.05, 2.25, 0.9)
    put_shop("cd-shop-cafe", s, w)


# ---------------------------------------------------------------- between the shops


def tree_bed():
    """A round kerb with flowers, a blossom tree in its middle."""
    s, r = Soup(), 1.15
    if LITE:
        for i in range(4):
            q = Soup()
            bx(q, -r * 0.72, r * 0.72, -r, -r + 0.3, -0.4, 0.42, STEP, 0, True)
            s.merge(q, at(deg=i * 90))
        raw_spin(s, [(r - 0.1, 0.3), (0.001, 0.62)], 8, (*shade(VIOLET, 0.75), 0.0))
        return put_shop("cd-yard-bed", s, Soup())
    rnd = np.random.default_rng(71)
    n = 14
    for i in range(n):
        a, b = i * math.tau / n + 0.012, (i + 1) * math.tau / n - 0.012
        q, tone = Soup(), shade(STEP[:3], rnd.uniform(0.86, 1.06))
        mid = (a + b) / 2
        raw_box(q, -r * math.sin((b - a) / 2), r * math.sin((b - a) / 2), -r - 0.02, -r + 0.26, -0.4, 0.42 + rnd.uniform(-0.012, 0.014), (*tone, 0.0), 0.035)
        s.merge(q, at(deg=math.degrees(mid) + 90))
    raw_spin(s, [(r - 0.18, 0.3), (0.55, 0.42), (0.2, 0.46)], 12, (*srgb(0x2C5226), 0.0))
    for i in range(96):
        a, d = i * 2.4, math.sqrt((i + 0.5) / 96)
        d = 0.24 + (r - 0.34) * d
        p = np.array([math.cos(a) * d, math.sin(a) * d, 0.5 - 0.12 * d + rnd.uniform(0, 0.08)])
        o = (math.cos(a) * d * 0.7, math.sin(a) * d * 0.7, 1.0)
        if i % 3 == 0:
            bloom.spray(s, p - [0, 0, 0.04], o, rnd.uniform(0.15, 0.2), (*srgb(GREENS[i % 9 // 3]), 0.0), bloom.LEAF)
        else:
            bloom.spray(s, p, o, rnd.uniform(0.12, 0.17), (*shade((VIOLET, LILAC, VIOLET, SNOW)[i % 4], rnd.uniform(0.8, 1.15)), 0.0))
    put_shop("cd-yard-bed", s, Soup())


def yard_bench():
    """A bench between two troughs of flowers."""
    s = Soup()
    for sg in (-1, 1):
        planter(s, sg * 1.75, 0, 1.0, 0.62, 0.56, (VIOLET, ROSE)[sg > 0], 72 + sg, z=0.0)
    bx(s, -1.1, 1.1, -0.28, 0.28, 0.0 if LITE else 0.42, 0.5, OAK_L, 0.02, True)
    bx(s, -1.1, 1.1, 0.24, 0.34, 0.5, 1.0, OAK_L, 0, True)
    if not LITE:
        for x in (-0.95, 0.0, 0.95):
            raw_box(s, x - 0.06, x + 0.06, -0.24, 0.24, 0.0, 0.43, IRON, 0.02)
            raw_stick(s, (x, 0.29, 0.4), (x, 0.36, 1.08), 0.06, 0.06, IRON)
        for sg in (-1, 1):
            castle.horn(s, (sg * 1.0, 0.33, 1.02), (sg, 0), 0.32, 0.05, IVORY, 0.5, 3)
    put_shop("cd-yard-bench", s, Soup())


def yard_seat():
    """A stone bench with a dragon's claws for feet, its back a low wave, a cushion somebody left."""
    s = Soup()
    if LITE:
        bx(s, -0.95, 0.95, -0.25, 0.25, 0.0, 0.46, STEP, 0, True)
        return put_shop("cd-yard-seat", s, Soup())
    raw_box(s, -1.0, 1.0, -0.27, 0.27, 0.4, 0.5, STEP, 0.035)
    raw_box(s, -0.94, 0.94, -0.22, 0.22, 0.34, 0.41, (*shade(STEP[:3], 0.86), 0.0), 0.02)
    for sg in (-1, 1):
        raw_box(s, sg * 0.72 - 0.11, sg * 0.72 + 0.11, -0.2, 0.2, 0.05, 0.36, (*shade(STEP[:3], 0.93), 0.0), 0.04)
        raw_box(s, sg * 0.72 - 0.15, sg * 0.72 + 0.15, -0.25, 0.25, 0.0, 0.08, (*shade(STEP[:3], 0.88), 0.0), 0.03)
        for y in (-0.24, 0.24):
            for k in (-0.08, 0.0, 0.08):
                castle.horn(s, (sg * 0.72 + k, y * 0.82, 0.07), (0, 1 if y > 0 else -1), 0.12, 0.028, IVORY, 0.6, 2)
        # Arms that end in a scroll.
        raw_box(s, sg * 0.94 - 0.055, sg * 0.94 + 0.055, -0.22, 0.24, 0.5, 0.7, STEP, 0.04)
        raw_spin(s, [(0.001, -0.065), (0.075, -0.06), (0.075, 0.06), (0.001, 0.065)], 9, STEP, (sg * 0.94, -0.2, 0.7))
    q = Soup()
    raw_box(q, -0.62, -0.2, -0.2, 0.2, 0.5, 0.58, c(0x9A3B44), 0.035)
    raw_box(q, -0.6, -0.22, -0.18, 0.18, 0.575, 0.585, c(0xB9525A), 0.004)
    s.merge(q)
    put_shop("cd-yard-seat", s, Soup())


def yard_wares():
    """What the shops have not yet carried in: crates of fruit, barrels, sacks, a roll of cloth."""
    s = Soup()
    for x, y, z, a, h, deg in ((-0.95, 0.1, 0, 0.8, 0.55, 5), (-0.05, 0.2, 0, 0.75, 0.5, -8), (-0.55, 0.15, 0.55, 0.7, 0.42, 14)):
        if LITE:
            bx(s, x - a / 2, x + a / 2, y - 0.3, y + 0.3, z, z + h, TIMBER_L, 0, True)
        crate(s, x, y, z, a, 0.6, h, deg)
    if LITE:
        bx(s, 0.5, 1.95, -0.2, 0.55, 0, 1.0, TIMBER, 0, True)
        return put_shop("cd-yard-wares", s, Soup())
    rnd = np.random.default_rng(76)
    big = np.diag([1.35, 1.35, 1.35, 1.0])
    for x, y, z, make in ((-0.95, 0.1, 0.38, goods.pear), (-0.05, 0.2, 0.35, goods.apple), (-0.55, 0.15, 0.86, goods.orange)):
        goods.pile(s, lambda q, m, r: make(q, m @ big, r), x, y, z, 0.27, 0.2, 0.05, 15, rnd, 0.5)
    cd.barrel(s, 0.85, 0.2, 1.0)
    cd.barrel(s, 1.55, 0.3, 0.9)
    for x, y, k, col in ((0.55, -0.42, 0.95, 0xE6D7B4), (1.2, -0.4, 0.8, 0xD8C49A), (-1.55, -0.1, 1.0, 0xE6D7B4)):
        raw_spin(s, [(0.24 * k, 0), (0.33 * k, 0.18 * k), (0.3 * k, 0.52 * k), (0.13 * k, 0.66 * k), (0.2 * k, 0.78 * k), (0.001, 0.72 * k)], 9, c(col), (x, y, 0))
    put_shop("cd-yard-wares", s, Soup())


def yards():
    tree_bed()
    yard_bench()
    yard_seat()
    yard_wares()


SHOPS = {
    # builder, and its block: x0, x1, y0, y1, stone up to, wall up to, the roof's rise, gable to the market
    "smith": (smith, (-7.4, 7.4, 0.25, 8.0, 4.4, 7.4, 4.6, False)),
    "cafe": (cafe, (-7.3, 7.3, 4.0, 8.2, 4.1, 6.9, 3.7, False)),
    "baker": (baker, (-5.5, 5.5, 0.25, 8.0, 4.0, 6.95, 5.4, True)),
    "tailor": (tailor, (-5.5, 5.5, 0.25, 8.0, 4.0, 6.95, 4.8, False)),
    "flowers": (florist, (-5.5, 5.5, 0.25, 8.0, 4.0, 6.95, 5.4, True)),
    "jeweller": (jeweller, (-5.5, 5.5, 0.25, 8.0, 4.0, 6.95, 4.8, False)),
}


def near_and_light(build):
    global LITE, HARD
    HARD = Soup()
    walled(build)
    LITE = True
    city.lite(build)
    LITE = False


def make():
    only = os.environ.get("SHOP")
    for name, (build, dims) in SHOPS.items():
        if only and name not in only.split(","):
            continue
        near_and_light(build)
        x0, x1, y0, y1, h, z1, rise, across = dims
        city.block(f"cd-shop-{name}", x0, x1, y0, y1, h, z1, rise, across)
    if not only:
        near_and_light(yards)


def preview(stem):
    """Each shop from the market, by day."""
    sc = bpy.context.scene
    sun = bpy.data.lights.new("sun", "SUN")
    sun.energy, sun.color = 3.2, (1, 0.94, 0.84)
    lo = bpy.data.objects.new("sun", sun)
    lo.rotation_euler = (0.85, 0.2, -0.5)
    sc.collection.objects.link(lo)
    for glass in (False, True):
        mat = bpy.data.materials.new("glass" if glass else "m")
        mat.use_nodes = True
        a = mat.node_tree.nodes.new("ShaderNodeAttribute")
        a.attribute_name = "Col"
        p = mat.node_tree.nodes["Principled BSDF"]
        mat.node_tree.links.new(a.outputs[0], p.inputs["Base Color"])
        p.inputs["Roughness"].default_value = 0.9
        if glass:
            mat.node_tree.links.new(a.outputs[0], p.inputs["Emission Color"])
            p.inputs["Emission Strength"].default_value = 0.7
        for o in bpy.data.objects:
            if o.type == "MESH" and o.name.endswith("-glass") == glass:
                o.data.materials.append(mat)
    sc.world.use_nodes = True
    bg = sc.world.node_tree.nodes["Background"]
    bg.inputs[0].default_value, bg.inputs[1].default_value = (0.45, 0.55, 0.75, 1), 0.9
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.lens = 32
    sc.render.engine = "BLENDER_EEVEE"
    sc.render.resolution_x, sc.render.resolution_y = 1500, 950
    sc.view_settings.view_transform = "Standard"
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    for name in SHOPS:
        if not bpy.data.objects.get(f"cd-shop-{name}"):
            continue
        for tag in ("", "-lite"):
            for o in meshes:
                o.hide_render = o.name not in (f"cd-shop-{name}{tag}", f"cd-shop-{name}{tag}-glass")
            aim = Vector((0, 1, 3.6))
            cam.location = Vector((-5.5, -17, 3.4)) if not tag else Vector((5, -22, 4))
            cam.rotation_euler = (aim - cam.location).to_track_quat("-Z", "Y").to_euler()
            sc.render.filepath = f"{stem}-{name}{tag}.png"
            bpy.ops.render.render(write_still=True)


def main():
    cd.kit.fresh(cd.kit.Mood())
    make()
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(filepath=ARGS[0], export_format="GLB", use_selection=True, export_yup=True, export_normals=True, export_texcoords=False, export_materials="NONE", export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_animations=False, export_extras=True, export_lights=False)
    print("caldrath shops", hb.total, "triangles")
    if len(ARGS) > 1:
        preview(ARGS[1])


if __name__ == "__main__":
    main()
