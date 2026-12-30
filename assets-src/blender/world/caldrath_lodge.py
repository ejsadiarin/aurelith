"""Where the academy's young knights ride and live (#272); called by caldrath_campus.py, in the academy's frame.

The riding hall (a portal under the crest, horses' heads, a sanded ring under arched timber, a gallery one can climb), the
stables beside it (an open aisle, horses over their half doors), the dormitory (an arcade, a common room round a fire, lines
of washing over the lane) and the seats round the library.
One walks against the near version, every bench and rail of it: keep ways a metre wide, and beams over stairs high.
Where its lamps light the ground by night: SCHOOL_LAMPS in src/world/kingdom/plan.ts.
"""
import math

import numpy as np

import caldrath_academy as ac
import caldrath_castle as cc
import caldrath_campus as cp
from caldrath_academy import BRICKS, HIDE, I, IRON, PINE, both, brick
from caldrath_castle import FLOOR, GOLD, IVORY, PALE, STONE, STONE_S, WARM, WOOD, banner, moulding, quad, shade, spin, srgb, tint, turned, wall
from caldrath_statues import limb, skin
from kit import Soup

flat = lambda h: (*srgb(h), 0.0)
TIMBER, BOARD, OAK = flat(0xB98050), flat(0xD0A06C), flat(0x7C5233)
LEATHER, HAY, WATER = flat(0x8E4D2B), flat(0xDDBB62), flat(0x5FA9C4)
TRACK, HEDGE, LEAF = flat(0xC9A873), flat(0x3F6E33), flat(0x5C8C3B)
LINEN, STEEL, HEARTH = flat(0xE9DFC8), flat(0x9AA3AE), flat(0x2A211E)
CREAM, SAND, SWORD = cp.CREAM, cp.SAND, cp.SWORD
HOUSES = cp.HOUSES
FLOWERS = [flat(c) for c in (0xE9779B, 0xF2C84B, 0xB48BE0, 0xF0E7DA)]
HORSES = [((0.30, 0.15, 0.07), (0.05, 0.03, 0.025)), ((0.62, 0.58, 0.54), (0.80, 0.77, 0.72)), ((0.06, 0.045, 0.045), (0.03, 0.025, 0.03)), ((0.42, 0.17, 0.055), (0.74, 0.60, 0.38))]


# ---------------------------------------------------------------- small things


def bar(s, M, x0, x1, y0, y1, z0, z1, col):
    """A block one also sees from below."""
    q = Soup()
    brick(q, I, x0, x1, y0, y1, z0, z1, col)
    quad(q, (x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), tint(col, 0.8), (0, 0, -1))
    s.merge(q, M)


def sheet(s, pts, col, back=0.82):
    """A thin cloth or board, seen from both sides."""
    pts = [np.array(p, float) for p in pts]
    k = np.cross(pts[1] - pts[0], pts[2] - pts[0])
    k /= max(np.linalg.norm(k), 1e-9)
    f = [[0, i, i + 1] for i in range(1, len(pts) - 1)]
    for sg, c in ((1, col), (-1, tint(col, back))):
        s.add(np.array(pts) + k * 0.006 * sg, f, c, n=np.tile(k * sg, (len(pts), 1)))


def loft(s, rows, col, n=8):
    """A body along the yz plane: rows of (y, z, half width, half height)."""
    rows = np.array(rows, float)
    d = np.gradient(rows[:, :2], axis=0)
    a = np.arange(n) * math.tau / n
    out = []
    for (y, z, w, h), t in zip(rows, d):
        t = t / np.linalg.norm(t)
        up = np.array([0, -t[1], t[0]]) if t[0] > 0 else np.array([0, t[1], -t[0]])
        out.append(np.array([0, y, z]) + np.cos(a)[:, None] * [w, 0, 0] + np.sin(a)[:, None] * up * h)
    skin(s, out, col[:3])


def horse_head(s, M, coat, mane, halter, n=8, plates=False):
    """Neck and head, the withers near the origin, looking to -y. `plates`: a mane of stone."""
    q = Soup()
    neck = [(0.25, -0.38, 0.19, 0.38), (-0.12, -0.02, 0.15, 0.29), (-0.42, 0.32, 0.115, 0.2), (-0.6, 0.55, 0.09, 0.14)]
    head = [(-0.5, 0.62, 0.06, 0.07), (-0.6, 0.6, 0.115, 0.15), (-0.8, 0.42, 0.105, 0.145), (-1.02, 0.17, 0.07, 0.095), (-1.14, 0.03, 0.072, 0.085), (-1.2, -0.03, 0.04, 0.04)]
    loft(q, neck, coat, n)
    loft(q, head, coat, n)
    if halter:
        for y, z, w, h in ((-0.95, 0.25, 0.088, 0.115), (-0.66, 0.55, 0.121, 0.158)):
            loft(q, [(y + 0.022, z + 0.024, w, h), (y - 0.022, z - 0.024, w, h)], halter, n)
    for sg in (-1, 1):
        spin(q, [(0.05, 0.0), (0.045, 0.09), (0.001, 0.2)], 4, coat, (sg * 0.075, -0.55, 0.68), smooth_=False)
        quad(q, (sg * 0.119, -0.74, 0.545), (sg * 0.121, -0.70, 0.525), (sg * 0.119, -0.66, 0.555), (sg * 0.119, -0.70, 0.585), IRON, (sg, 0, 0))
    ridge = [(0.32, 0.12), (0.1, 0.38), (-0.14, 0.58), (-0.36, 0.75), (-0.55, 0.77)]
    for i, ((ya, za), (yb, zb)) in enumerate(zip(ridge, ridge[1:])):
        if plates:
            sheet(q, [(0, ya + 0.1, za - 0.15), (0, yb + 0.05, zb - 0.12), (0, (ya + yb) / 2 + 0.24, (za + zb) / 2 + 0.2)], IVORY, 0.9)
        else:
            for sg in (-1, 1):
                sheet(q, [(sg * 0.01, ya, za), (sg * 0.01, yb, zb), (sg * 0.14, yb - 0.02, zb - 0.24), (sg * 0.17, ya - 0.04, za - 0.3)], mane, 0.9)
    s.merge(q, M)


def horse(s, M, coat, mane):
    """At rest, looking to -y, 1.55 m at the withers."""
    q = Soup()
    c, m = (*coat, 0.0), (*mane, 0.0)
    loft(q, [(1.2, 1.14, 0.05, 0.1), (1.08, 1.15, 0.23, 0.3), (0.7, 1.17, 0.3, 0.36), (0.1, 1.1, 0.3, 0.36), (-0.45, 1.14, 0.26, 0.37), (-0.78, 1.16, 0.19, 0.28), (-0.9, 1.15, 0.05, 0.1)], c, 9)
    horse_head(q, turned(0, 0, -0.5, 1.3), c, m, PINE)
    for sg in (-1, 1):
        for y, up in ((-0.6, 1.0), (0.9, 1.05)):
            k = 0.13 if y > 0 else 0.0
            limb(q, [(sg * 0.17, y, up, 0.13 + k * 0.4), (sg * 0.17, y + k, 0.56, 0.062), (sg * 0.17, y + k, 0.14, 0.045)], 5, c[:3])
            spin(q, [(0.05, 0.16), (0.075, 0.0)], 5, HEARTH, (sg * 0.17, y + k - 0.02, 0))
    limb(q, [(0, 1.18, 1.32, 0.05), (0, 1.33, 1.0, 0.085), (0, 1.32, 0.55, 0.02)], 5, m[:3])
    s.merge(q, M)


def lantern(s, w, x, y, z, drop=0.0):
    """A small iron lamp; hung on a rod `drop` long."""
    at = (x, y, z)
    spin(w, [(0.09, -0.16), (0.13, 0.12)], 6, WARM, at, smooth_=False)
    spin(s, [(0.02, -0.25), (0.12, -0.2), (0.12, -0.16)], 6, IRON, at, smooth_=False)
    spin(s, [(0.2, 0.11), (0.14, 0.2), (0.02, 0.34)], 6, IRON, at, smooth_=False)
    if drop:
        brick(s, turned(0, x, y), -0.015, 0.015, -0.015, 0.015, z + 0.3, z + drop, IRON)


def bracket(s, w, M, x, y, z):
    """A lamp on an iron claw, on a wall whose face is y, looking to -y."""
    q, g = Soup(), Soup()
    bar(q, I, x - 0.025, x + 0.025, y - 0.5, y, z + 0.42, z + 0.47, IRON)
    sheet(q, [(x, y, z + 0.1), (x, y, z + 0.42), (x, y - 0.34, z + 0.42)], IRON)
    lantern(q, g, x, y - 0.44, z, 0.44)
    both(s, w, q, g, M)


def chandelier(s, w, x, y, z, r, top):
    """An iron ring of candles, ivory claws round it."""
    at = (x, y, z)
    spin(s, [(r - 0.07, 0), (r + 0.05, 0), (r + 0.05, 0.12), (r - 0.07, 0.12), (r - 0.07, 0)], 14, IRON, at, smooth_=False)
    spin(s, [(0.1, -0.3), (0.16, 0.0), (0.06, 0.25)], 6, GOLD, at)
    for i in range(7):
        a = i * math.tau / 7
        c, k = math.cos(a), math.sin(a)
        spin(w, [(0.05, 0.12), (0.075, 0.26), (0.001, 0.46)], 5, WARM, (x + c * r, y + k * r, z), smooth_=False)
        cc.horn(s, (x + c * (r + 0.04), y + k * (r + 0.04), z + 0.02), (c, k), 0.3, 0.045, IVORY, 0.7, 2)
        if i % 2 == 0:
            bar(s, turned(math.degrees(a), x, y), 0.05, r, -0.02, 0.02, z + 0.03, z + 0.08, IRON)
    brick(s, turned(0, x, y), -0.025, 0.025, -0.025, 0.025, z + 0.2, top, IRON)


def shield(s, M, x, y, z, h, col, back=GOLD):
    """A practice shield on a wall that looks to -y."""
    q = Soup()
    for k, c, o in ((1.0, back, 0.05), (0.84, col, 0.09)):
        a, b = h * 0.42 * k, h * 0.5 * k
        v = [(x, y - o - 0.05, z)] + [(x + u * a, y - o, z + t * b) for u, t in ((-1, 1), (1, 1), (1, 0.05), (0.66, -0.55), (0, -1), (-0.66, -0.55), (-1, 0.05))]
        q.add(np.array(v), [[0, i, i % 7 + 1] for i in range(1, 8)], c, n=np.tile([0, -1.0, 0], (8, 1)))
    sheet(q, [(x - h * 0.3, y - 0.12, z + h * 0.12), (x, y - 0.15, z + h * 0.3), (x + h * 0.3, y - 0.12, z + h * 0.12), (x, y - 0.15, z + h * 0.08)], CREAM)
    s.merge(q, M)


def sword(s, M):
    """A wooden practice sword, point up, its hilt at the origin."""
    bar(s, M, -0.035, 0.035, -0.012, 0.012, 0.1, 0.95, SWORD)
    bar(s, M, -0.13, 0.13, -0.025, 0.025, 0.06, 0.11, OAK)
    bar(s, M, -0.022, 0.022, -0.02, 0.02, -0.15, 0.06, LEATHER)


def tilted(x, y, z, lean, turn=0.0):
    """A frame at (x, y, z) whose upright leans back by `lean` degrees."""
    a = math.radians(lean)
    R = np.eye(4)
    R[1:3, 1:3] = [[math.cos(a), math.sin(a)], [-math.sin(a), math.cos(a)]]
    return turned(turn, x, y, z) @ R


def barrel(s, x, y, r=0.32, h=0.8, col=OAK):
    spin(s, [(r * 0.84, 0), (r, h * 0.5), (r * 0.86, h), (r * 0.74, h), (r * 0.74, h * 0.86), (0.01, h * 0.86)], 9, col, (x, y, 0), smooth_=False)
    for z in (h * 0.2, h * 0.74):
        spin(s, [(r * 0.95, z), (r * 0.97, z + 0.05)], 9, IRON, (x, y, 0), smooth_=False)


def swords(s, x, y, seed=0):
    """A barrel full of practice swords."""
    barrel(s, x, y)
    for i in range(5):
        a = i * 1.257 + seed
        sword(s, tilted(x + math.cos(a) * 0.12, y + math.sin(a) * 0.12, 0.72, 9 + i % 3 * 4, math.degrees(a) - 90))


def bucket(s, x, y, col=WATER):
    spin(s, [(0.13, 0), (0.18, 0.32), (0.155, 0.32), (0.15, 0.25)], 8, OAK, (x, y, 0), smooth_=False)
    spin(s, [(0.155, 0.26), (0.001, 0.262)], 8, col, (x, y, 0), smooth_=False)


def bale(s, M, z=0.0):
    brick(s, M, -0.55, 0.55, -0.3, 0.3, z, z + 0.46, HAY)
    for x in (-0.28, 0.28):
        brick(s, M, x - 0.02, x + 0.02, -0.31, 0.31, z, z + 0.47, OAK)


def bush(s, x, y, z, r, seed, flowers=0, col=None):
    """A clump of leaves, a few flowers on it."""
    rnd = np.random.default_rng(seed)
    spin(s, [(r * 0.75, 0), (r, r * 0.45), (r * 0.7, r * 0.95), (0.01, r * 1.15)], 7, col or (HEDGE, LEAF)[seed % 2], (x, y, z), turn=seed)
    for i in range(flowers):
        a, t = rnd.uniform(0, math.tau), rnd.uniform(0.45, 1.3)
        p = np.array([x + math.cos(a) * math.cos(t) * r * 1.02, y + math.sin(a) * math.cos(t) * r * 1.02, z + r * (0.35 + 0.85 * math.sin(t))])
        k = r * 0.2
        o = np.array([math.cos(a), math.sin(a), 0.8])
        u, v = np.array([-math.sin(a), math.cos(a), 0]) * k, np.array([-math.cos(a) * 0.5, -math.sin(a) * 0.5, 0.8]) * k
        quad(s, p - u, p - v, p + u, p + v, FLOWERS[(seed + i // 3) % 4], o)


def planter(s, M, long, seed, deep=0.7):
    """A stone trough of flowers one sits beside; in the light version its stone."""
    q = Soup()
    brick(q, I, -long / 2, long / 2, -deep / 2, deep / 2, -0.4, 0.5, STONE_S)
    brick(q, I, -long / 2 - 0.06, long / 2 + 0.06, -deep / 2 - 0.06, deep / 2 + 0.06, 0.5, 0.6, PALE)
    n = 1 if ac.LITE else max(2, round(long / 0.62))
    for i in range(n):
        bush(q, -long / 2 + (i + 0.5) * long / n, 0, 0.55, (long if n == 1 else 1.1 * long / n) / 2, seed + i, 0 if ac.LITE else 7)
    s.merge(q, M)


def bench(s, M, long=2.0, back=False):
    brick(s, M, -long / 2, long / 2, -0.22, 0.22, 0.4, 0.48, TIMBER)
    if ac.LITE:
        return
    for x in (-long / 2 + 0.15, long / 2 - 0.15):
        brick(s, M, x - 0.05, x + 0.05, -0.2, 0.2, 0, 0.4, OAK)
    if back:
        bar(s, M, -long / 2, long / 2, 0.2, 0.25, 0.62, 0.95, TIMBER)


def books(s, M, x0, x1, z, seed, deep=0.2):
    """A row of books on a shelf that looks to -y."""
    rnd = np.random.default_rng(seed)
    x = x0
    while x < x1 - 0.05:
        t = rnd.uniform(0.05, 0.1)
        h = rnd.uniform(0.2, 0.31)
        if rnd.random() > 0.12:
            brick(s, M, x, x + t * 0.92, -deep, 0, z, z + h, [LEATHER, PINE, HOUSES[0], HOUSES[1], CREAM, HOUSES[3]][rnd.integers(6)])
        x += t


def line(s, a, b, sag, n=9, r=0.018, col=OAK):
    """A sagging cord; gives its points."""
    a, b = np.array(a, float), np.array(b, float)
    t = np.linspace(0, 1, n)[:, None]
    p = a + (b - a) * t - np.array([0, 0, 4 * sag]) * t * (1 - t)
    d = np.cross(b - a, [0, 0, 1.0])
    d = d / np.linalg.norm(d) * r
    for u, v in zip(p, p[1:]):
        sheet(s, [u - d, v - d, v + d, u + d], col)
        sheet(s, [u - [0, 0, r], v - [0, 0, r], v + [0, 0, r], u + [0, 0, r]], col)
    return p


def bulbs(s, w, a, b, sag, n=10):
    """Small warm lights on a cord."""
    for x, y, z in line(s, a, b, sag, n + 1)[1:-1]:
        spin(w, [(0.001, -0.2), (0.075, -0.1), (0.03, 0.0)], 5, WARM, (x, y, z), smooth_=False)


def washing(s, a, b, sag, seed):
    """What the pupils wear, out to dry: jackets, trousers, towels."""
    rnd = np.random.default_rng(seed)
    a, b = np.array(a, float), np.array(b, float)
    line(s, a, b, sag)
    d = (b - a) * [1, 1, 0]
    long = np.linalg.norm(d)
    d /= long
    o = np.array([-d[1], d[0], 0])
    u = 0.9
    while u < long - 1.2:
        t = u / long
        top = a + (b - a) * t - np.array([0, 0, 4 * sag * t * (1 - t)])
        sway = rnd.uniform(-0.22, 0.22)
        P = lambda x, z: top + d * x + np.array([0, 0, z]) + o * sway * -z
        kind = rnd.integers(4)
        if kind < 2:
            c = (LINEN, PINE)[kind]
            sheet(s, [P(-0.27, 0), P(-0.27, -0.75), P(0.27, -0.75), P(0.27, 0)], c)
            for sg in (-1, 1):
                sheet(s, [P(sg * 0.27, 0), P(sg * 0.27, -0.24), P(sg * 0.6, -0.5), P(sg * 0.68, -0.32)], tint(c, 0.94))
            if kind == 0:
                sheet(s, [P(-0.2, 0.004) - o * 0.02, P(0, -0.22) - o * 0.02, P(0.2, 0.004) - o * 0.02], PINE)
        elif kind == 2:
            for sg in (-1, 1):
                sheet(s, [P(0, 0), P(sg * 0.04, -0.95), P(sg * 0.24, -0.95), P(sg * 0.23, 0)], PINE)
        else:
            c = [HOUSES[0], HOUSES[1], CREAM, HOUSES[3]][rnd.integers(4)]
            sheet(s, [P(-0.35, 0), P(-0.35, -0.9), P(0.35, -0.9), P(0.35, 0)], c)
            sheet(s, [P(-0.35, -0.72) - o * 0.02, P(-0.35, -0.8) - o * 0.02, P(0.35, -0.8) - o * 0.02, P(0.35, -0.72) - o * 0.02], CREAM)
        u += rnd.uniform(1.15, 1.7)


def beam_head(s, at, to, size):
    """A small dragon's head on a beam's end, of few faces."""
    kept, ac.LITE = ac.LITE, True
    ac.dragon_head(s, ac.aim(at, to, size))
    ac.LITE = kept


def crest_round(s, x, y, z, r):
    """The white dragon on pine green in a ring of gold, on a wall that looks to -y."""
    import highbell as hb
    n = 12 if ac.LITE else 26
    a = np.linspace(0, math.tau, n, endpoint=False)
    s.add(np.concatenate([[(x, y, z)], np.stack([x + np.cos(a) * r, np.full(n, y), z + np.sin(a) * r], 1)]), [[0, 1 + i, 1 + (i + 1) % n] for i in range(n)], PINE, n=np.tile([0, -1.0, 0], (n + 1, 1)))
    hb.arc(s, x, z, r * 0.96, r * 1.12, y - 0.22, y + 0.3, GOLD, 0, math.tau, n)
    cc.crest(s, I, x, y - 0.12, z, r * 1.6, IVORY)


# ---------------------------------------------------------------- the riding hall

RIDE = (77.0, 101.0, 44.0, 72.5, 8.6, 9.0)
FRONT = -14.25


def arches(s, half, v, eave, rise, stair=False):
    """One frame of the riding hall: a bent rib from a corbel in each wall up to the ridge, a collar, posts to the rafters. `stair`: on the right it begins higher, clear of who walks up."""
    under = lambda u: eave + rise - 0.75 - u * (rise + 0.5) / (half + 0.6)
    pts = [(half - 0.9, 4.2), (half - 1.2, 6.4), (half - 2.6, 8.8), (half * 0.52, under(half * 0.52) - 0.75), (half * 0.25, under(half * 0.25) - 0.5), (0.0, under(0) - 0.55)]
    for sg in (-1, 1):
        high = stair and sg > 0
        for (a, za), (b, zb) in zip(pts[high:], pts[1 + high:]):
            t = np.array([b - a, zb - za])
            t /= np.linalg.norm(t)
            k = np.array([t[1], -t[0]]) * 0.5
            A, B = (sg * a, za), (sg * b, zb)
            A2, B2 = (sg * (a - k[0]), za - k[1]), (sg * (b - k[0]), zb - k[1])
            for e in (-1, 1):
                quad(s, (A[0], v + e * 0.2, A[1]), (B[0], v + e * 0.2, B[1]), (B2[0], v + e * 0.2, B2[1]), (A2[0], v + e * 0.2, A2[1]), TIMBER, (0, e, 0))
            quad(s, (A2[0], v - 0.2, A2[1]), (B2[0], v - 0.2, B2[1]), (B2[0], v + 0.2, B2[1]), (A2[0], v + 0.2, A2[1]), tint(TIMBER, 0.88), (-sg, 0, -0.4))
        # Struts to the rafter, the rafter itself.
        for u, z in ((half - 2.6, 8.8),):
            bar(s, turned(0, sg * u, v), -0.13, 0.13, -0.13, 0.13, z - 0.1, under(u) + 0.2, TIMBER)
        for e in (-1, 1):
            quad(s, (sg * half, v + e * 0.16, under(half) + 0.1), (0, v + e * 0.16, under(0) + 0.1), (0, v + e * 0.16, under(0) - 0.25), (sg * half, v + e * 0.16, under(half) - 0.25), TIMBER, (0, e, 0))
        quad(s, (sg * half, v - 0.16, under(half) - 0.25), (0, v - 0.16, under(0) - 0.25), (0, v + 0.16, under(0) - 0.25), (sg * half, v + 0.16, under(half) - 0.25), tint(TIMBER, 0.88), (0, 0, -1))
    c = 11.6
    bar(s, I, -half * 0.44, half * 0.44, v - 0.15, v + 0.15, c, c + 0.35, TIMBER)
    bar(s, turned(0, 0, v), -0.14, 0.14, -0.14, 0.14, c + 0.3, under(0), TIMBER)
    for sg in (-1, 1):
        # A stone corbel, and on it the beam's end: a dragon that watches the ring.
        high = stair and sg > 0
        bar(s, I, *sorted((sg * (half - 0.9), sg * (half - 1.75))), v - 0.3, v + 0.3, 6.0 if high else 3.9, 6.4 if high else 4.3, PALE)
        if high:
            continue
        beam_head(s, (sg * (half - 1.5), v, 5.0), (0, v, 2.8), 0.42)


def portal(s, w):
    """The way in: a deep arch, over it the crest between two wings; horses of white stone look out from its shoulders."""
    f = FRONT
    n = 3 if ac.LITE else 9
    y = f - 1.9
    wall(s, -5.4, 5.4, -4, 8.5, y, f + 0.05, [(0, 3.4, -4, 3.4, 3.6)], BRICKS, back=False, n=n)
    moulding(s, 0, 3.4, 0, 3.4, 3.6, y, 0.55, 0.32, PALE, n)
    moulding(s, 0, 3.95, 0, 3.4, 4.15, y, 0.16, 0.38, GOLD, n)
    for sg in (-1, 1):
        a, b = sorted((sg * 4.25, sg * 5.75))
        brick(s, I, a, b, y - 0.45, f, -4, 1.1, STONE_S)
        brick(s, I, a + 0.12, b - 0.12, y - 0.3, f, 1.1, 7.7, STONE)
    bar(s, I, -5.95, 5.95, y - 0.6, f, 8.1, 8.7, PALE)
    if not ac.LITE:
        for z in (7.75, 8.86):
            brick(s, I, -5.85, 5.85, y - 0.5, f, z, z + 0.1, GOLD)
    crest_round(s, 0, f - 0.8, 11.9, 2.35)
    for sg in (-1, 1):
        ac.dragon_wing(s, I, (sg * 2.0, f - 1.0, 9.6), [(sg * x, f - 1.0 - 0.08 * x, z) for x, z in ((4.0, 17.2), (6.8, 15.6), (8.3, 12.8), (7.9, 10.2), (5.4, 9.0))], (0, -1, 0), 0.22)
        brick(s, I, *sorted((sg * 3.9, sg * 5.7)), y - 0.35, f - 0.2, 8.7, 9.3, STONE)
        q = Soup()
        horse_head(q, I, (*HIDE, 0.0), IVORY, GOLD, 6 if ac.LITE else 12, plates=True)
        s.merge(q, turned(sg * 14, sg * 4.75, y + 0.6, 10.0) @ np.diag([2.3, 2.3, 2.3, 1.0]))


def stands(s):
    """What waits for the lesson at the door: lances, saddles, helmets."""
    # Lances in their rack along the left board.
    T = turned(90, -10.5, -10.4)
    for z in (0.35, 1.5):
        brick(s, T, -1.7, 1.7, -0.07, 0.07, z, z + 0.1, OAK)
    for x in (-1.7, 0, 1.7):
        brick(s, T, x - 0.07, x + 0.07, -0.3, 0.3, 0, 1.75, OAK)
    for i in range(7):
        q = Soup()
        c = [CREAM, PINE][i % 2]
        spin(q, [(0.045, 0), (0.05, 0.6)], 5, LEATHER)
        spin(q, [(0.16, 0.6), (0.04, 0.85)], 6, GOLD, smooth_=False)
        for k in range(4):
            spin(q, [(0.05 - k * 0.005, 0.85 + k * 0.62), (0.045 - k * 0.005, 1.47 + k * 0.62)], 5, CREAM if (k + i) % 2 else [PINE, HOUSES[1], HOUSES[0]][i % 3])
        spin(q, [(0.05, 3.33), (0.001, 3.5)], 5, STEEL, smooth_=False)
        s.merge(q, T @ tilted(-1.45 + i * 0.48, -0.16, 0.06, 5))
    # Saddles on their bucks along the right one.
    for i in range(4):
        q = Soup()
        T = turned(-90, 10.3, -11.8 + i * 1.35)
        for x in (-0.35, 0.35):
            for k in (-1, 1):
                sheet(q, [(k * 0.3, x - 0.04, 0), (k * 0.3, x + 0.04, 0), (0, x + 0.04, 0.95), (0, x - 0.04, 0.95)], OAK)
        bar(q, I, -0.06, 0.06, -0.55, 0.55, 0.9, 1.02, OAK)
        saddle(q, 1.12, [PINE, HOUSES[1], HOUSES[0], PINE][i], [LEATHER, OAK][i % 2])
        s.merge(q, T)


def saddle(s, z, cloth, hide):
    prof = np.array([(-0.36, -0.42), (-0.28, -0.08), (-0.1, 0.05), (0.1, 0.05), (0.28, -0.08), (0.36, -0.42)])
    for k, rows, c in ((1.12, ((-0.42, 0), (0.42, 0)), cloth), (1.0, ((-0.3, 0.16), (-0.18, 0.05), (0.12, 0.05), (0.28, 0.2)), hide)):
        for (ya, ha), (yb, hb_) in zip(rows, rows[1:]):
            for j, (p, r) in enumerate(zip(prof, prof[1:])):
                mid = [0, 0.4, 1, 1, 0.4, 0]
                off = 0.0 if c is cloth else 0.03
                quad(s, (p[0] * k, ya, z + off + p[1] + ha * mid[j]), (r[0] * k, ya, z + off + r[1] + ha * mid[j + 1]), (r[0] * k, yb, z + off + r[1] + hb_ * mid[j + 1]), (p[0] * k, yb, z + off + p[1] + hb_ * mid[j]), c, (j - 2, 0, 1.2))
    for sg in (-1, 1):
        bar(s, I, *sorted((sg * 0.385, sg * 0.4)), -0.03, 0.03, z - 0.75, z - 0.35, hide)
        bar(s, I, *sorted((sg * 0.35, sg * 0.46)), -0.09, 0.09, z - 0.8, z - 0.76, STEEL)


def jump(s, x, y, kind):
    """Three things to leap: rails, a painted wall, a hedge. Their posts end in claws."""
    q = Soup()
    for sg in (-1, 1):
        spin(q, [(0.3, 0), (0.24, 0.3), (0.12, 0.45), (0.11, 1.55)], 4 if ac.LITE else 8, CREAM, (sg * 2.0, 0, 0))
        if not ac.LITE:
            cc.horn(q, (sg * 2.0, 0, 1.5), (sg, 0), 0.75, 0.13, IVORY, 0.7, 4)
            bush(q, sg * 2.5, -0.15, 0, 0.34, 7 + kind + sg, 6)
    if ac.LITE:
        brick(q, I, -2.0, 2.0, -0.2, 0.2, 0, 1.0, (PINE, CREAM, HEDGE)[kind])
    elif kind == 0:
        for z, y_ in ((0.45, -0.25), (0.8, -0.1), (1.1, 0.12)):
            for k in range(5):
                bar(q, I, -1.95 + k * 0.78, -1.17 + k * 0.78, y_ - 0.055, y_ + 0.055, z, z + 0.11, CREAM if k % 2 else PINE)
    elif kind == 1:
        brick(q, I, -1.9, 1.9, -0.16, 0.16, 0, 0.92, PINE)
        brick(q, I, -1.95, 1.95, -0.22, 0.22, 0.92, 1.04, CREAM)
        cc.crest(q, I, 0, -0.18, 0.47, 0.8, CREAM)
        cc.crest(q, turned(180), 0, -0.18, 0.47, 0.8, CREAM)
        for k in range(4):
            for e in (-1, 1):
                sheet(q, [((-1.6, -0.95, 0.65, 1.3)[k], e * 0.18, 0.08), ((-1.3, -0.65, 0.95, 1.6)[k], e * 0.18, 0.08), ((-1.3, -0.65, 0.95, 1.6)[k], e * 0.18, 0.84), ((-1.6, -0.95, 0.65, 1.3)[k], e * 0.18, 0.84)], CREAM, 1.0)
    else:
        brick(q, I, -1.9, 1.9, -0.28, 0.28, 0, 0.38, TIMBER)
        for k in range(6):
            bush(q, -1.6 + k * 0.64, 0, 0.3, 0.42, 30 + k, 2)
        bar(q, I, -1.95, 1.95, -0.05, 0.05, 1.02, 1.12, CREAM)
    s.merge(q, turned(0, x, y))


def quintain(s, x, y):
    """The arm that swings round and strikes whoever is slow."""
    spin(s, [(0.6, 0), (0.55, 0.16), (0.14, 0.24), (0.11, 2.35)], 5 if ac.LITE else 9, OAK, (x, y, 0))
    if ac.LITE:
        return
    T = turned(24, x, y)
    bar(s, T, -1.35, 1.35, -0.07, 0.07, 2.3, 2.45, TIMBER)
    spin(s, [(0.12, 2.35), (0.17, 2.5), (0.001, 2.8)], 8, GOLD, (x, y, 0))
    shield(s, T, -1.3, 0.05, 1.95, 1.0, HOUSES[1])
    line(s, (T @ [1.3, 0, 2.3, 1])[:3], (T @ [1.3, 0.01, 1.75, 1])[:3], 0, 2)
    at = tuple((T @ [1.3, 0, 0, 1])[:3])
    spin(s, [(0.03, 1.8), (0.2, 1.5), (0.23, 1.25), (0.02, 1.08)], 8, cp.STRAW, at)


def gallery(s):
    """Over the back door, where masters and friends watch; a stair along the right wall leads up."""
    y0, y1, z = 9.7, 13.35, 4.25
    bar(s, I, -11.1, 11.1, y0, y1, z - 0.28, z, BOARD)
    run = (2.6, y0)
    if ac.LITE:
        a, b = (9.55, 10.9)
        quad(s, (a, run[0], 0.1), (b, run[0], 0.1), (b, run[1], z), (a, run[1], z), BOARD, (0, 0, 1))
        for x in (a, b):
            quad(s, (x, run[0], 0), (x, run[1], 0), (x, run[1], z + 0.9), (x, run[0], 0.9), BOARD, (-1, 0, 0))
        brick(s, I, -11.1, 9.5, y0, y0 + 0.1, z, z + 1.0, TIMBER)
        return
    for i in range(20):
        ya, yb = (run[0] + (run[1] - run[0]) * k / 20 for k in (i, i + 1))
        bar(s, I, 9.6, 10.9, ya, yb + 0.03, 0.16 + (i + 0.35) * (z - 0.16) / 20, 0.16 + (i + 1) * (z - 0.16) / 20, BOARD)
    for x in (9.55, 10.85):
        sheet(s, [(x, run[0], 0.1), (x, run[1], z - 0.1), (x, run[1], z - 0.45), (x, run[0] + 0.6, 0.1)], OAK)
    for i in range(6):
        t = i / 5
        ya, za = run[0] + (run[1] - run[0]) * t, 0.1 + (z - 0.1) * t
        brick(s, turned(0, 9.58, ya), -0.06, 0.06, -0.06, 0.06, za, za + 1.05, OAK)
    sheet(s, [(9.58, run[0], 1.05), (9.58, run[1], z + 0.95), (9.58, run[1], z + 1.07), (9.58, run[0], 1.17)], OAK)
    bar(s, I, -11.1, 9.55, y0 - 0.02, y0 + 0.12, z + 0.92, z + 1.04, OAK)
    for i in range(27):
        brick(s, turned(0, -10.8 + i * 0.78, y0 + 0.05), -0.045, 0.045, -0.045, 0.045, z, z + 0.92, OAK)
    for x in (-7.4, -3.7, 3.7, 7.4):
        brick(s, turned(0, x, y0 + 0.3), -0.16, 0.16, -0.16, 0.16, 0, z - 0.25, TIMBER)
        for sg in (-1, 1):
            sheet(s, [(x, y0 + 0.3, z - 1.3), (x + sg * 1.0, y0 + 0.3, z - 0.28), (x + sg * 0.7, y0 + 0.3, z - 0.28), (x, y0 + 0.3, z - 1.0)], TIMBER)
    for x in (-5.5, 0, 5.5):
        banner(s, I, x, z + 0.75, 1.5, 1.5, y=y0 - 0.08)
        bench(s, turned(0, x, y1 - 0.9, z), 3.4, True)


def riding_hall(s_, w_):
    """For wet days and first falls: a ring of sand, three jumps, what a lesson needs, a gallery to watch from."""
    x0, x1, y0, y1, eave, rise = RIDE
    cx, cy, long, half = (x0 + x1) / 2, (y0 + y1) / 2, y1 - y0, (x1 - x0) / 2
    s, w = Soup(), Soup()
    sides = [(u, 2.0, 2.2, 4.2, 2.4) for u in (-11.4, -3.8, 3.8, 11.4)]
    cp.shed(s, -half, half, -long / 2, long / 2, eave, rise, [(0, 3.4, -4, 3.4, 3.6)], sides, SAND, BOARD, 1.8)
    portal(s, w)
    q = Soup()
    cc.crest(q, I, 0, FRONT - 0.95, eave + 2.8, 3.8)
    s.merge(q, turned(180))
    for sg in (-1, 1):
        ac.buttress(s, sg * 11.2, FRONT, 1.7, eave - 1.2, 0.5)
        planter(s, turned(0, sg * 7.6, FRONT - 0.75), 2.6, 40 + sg * 3)
        # The kicking board; on the right it ends where the stair begins.
        a, b = -13.35, 13.35 if sg < 0 else 2.4
        brick(s, I, *sorted((sg * 11.1, sg * 10.9)), a, b, 0, 1.45, TIMBER)
        if ac.LITE:
            brick(s, I, *sorted((sg * 10.9, sg * 9.9)), -12.4, -7.2, 0, 1.1, OAK)
    jump(s, -4.2, -3.2, 0)
    jump(s, 4.0, 1.6, 1)
    jump(s, -3.8, 6.0, 2)
    quintain(s, 5.6, -5.4)
    gallery(s)
    if not ac.LITE:
        for sg in (-1, 1):
            banner(s, I, sg * 7.9, 8.0, 2.1, 4.6, y=FRONT - 0.06)
            bracket(s, w, I, sg * 5.0, FRONT - 2.2, 3.3)
            bracket(s, w, turned(sg * 90), 0, -11.1, 3.0)
            shield(s, turned(180), sg * 6.4, 13.33, 3.6, 1.6, HOUSES[(sg + 1) // 2])
            brick(s, I, *sorted((sg * 11.1, sg * 10.82)), -13.35, 13.35 if sg < 0 else 2.4, 1.45, 1.57, PINE)
            for i in range(9 if sg > 0 else 15):
                y = -13.3 + i * 1.75
                quad(s, (sg * 10.88, y, 0), (sg * 10.88, y + 0.06, 0), (sg * 10.88, y + 0.06, 1.45), (sg * 10.88, y, 1.45), OAK, (-sg, 0, 0))
            for k, v in enumerate((-7.6, 0, 7.6)):
                shield(s, turned(sg * 90), v * sg, -11.1, 2.75, 1.0, HOUSES[(k + (2 if sg > 0 else 0)) % 5])
            # A trough on one side of the door, a rail to tie the horses to on the other.
        brick(s, I, -10.3, -6.4, FRONT - 1.75, FRONT - 1.65, 0.85, 0.97, OAK)
        for x in (-10.2, -8.35, -6.5):
            brick(s, turned(0, x, FRONT - 1.7), -0.07, 0.07, -0.07, 0.07, 0, 1.1, OAK)
            cc.horn(s, (x, FRONT - 1.7, 1.05), (0, -1), 0.3, 0.06, IVORY, 0.5, 2)
        spin(s, [(0.8, 0), (0.95, 0.5), (0.95, 0.62), (0.78, 0.62), (0.74, 0.45)], 10, PALE, (8.4, FRONT - 1.9, 0), smooth_=False)
        spin(s, [(0.77, 0.5), (0.01, 0.51)], 10, WATER, (8.4, FRONT - 1.9, 0), smooth_=False)
        for v in (-7.6, 0, 7.6):
            arches(s, half, v, eave, rise, v > 7)
        for sg in (-1, 1):
            # A second layer of boards: the shed's stone ribs reach through the first.
            quad(s, (sg * (half - 0.5), -13.5, 8.23), (sg * (half - 0.5), 13.5, 8.23), (0, 13.5, eave + rise - 0.6), (0, -13.5, eave + rise - 0.6), BOARD, (-sg * rise, 0, -half))
        for sg in (-1, 1):
            for u, z in ((8.6, 9.8), (4.3, 13.1)):
                bar(s, I, *sorted((sg * u, sg * (u + 0.26))), -13.3, 13.3, z - 0.05, z + 0.25, tint(TIMBER, 0.95))
        for v in (-7.6, 0, 7.6):
            chandelier(s, w, 0, v, 6.6, 1.25, 11.7)
        stands(s)
        # The track the horses have trodden, and their steps on it.
        a = np.linspace(0, math.tau, 33)
        P = lambda t, r: (math.cos(t) * r * 0.92, -2.0 + math.sin(t) * r * 1.12, 0.19)
        for p, r in zip(a, a[1:]):
            quad(s, P(p, 8.4), P(r, 8.4), P(r, 9.7), P(p, 9.7), TRACK, (0, 0, 1))
        rnd = np.random.default_rng(3)
        for i in range(90):
            t = rnd.uniform(0, math.tau)
            x, y, _ = P(t, rnd.uniform(3.0, 9.6))
            k = rnd.uniform(0, 3)
            u, v = np.array([math.cos(k), math.sin(k), 0]) * 0.07, np.array([-math.sin(k), math.cos(k), 0]) * 0.1
            c = np.array([x, y, 0.22])
            quad(s, c - u, c - v, c + u, c + v, tint(TRACK, 0.8), (0, 0, 1))
        for i, (x, y) in enumerate(((-9.6, 11.2), (-8.4, 11.6), (-9.1, 10.6))):
            bale(s, turned(i * 24, x, y), 0.16)
        bale(s, turned(15, -9.0, 11.4), 0.62)
        for x in (-5.4, 5.6):
            bench(s, turned(0, x, 12.4), 2.4)
    both(s_, w_, s, w, turned(0, cx, cy))


# ---------------------------------------------------------------- the stables


def stables(s_, w_):
    """Five bays beside the riding hall: arches to the lane, an aisle, four horses over their half doors, a room for the tack."""
    s, w = Soup(), Soup()
    L, F, B, eave, rise = 13.25, -4.25, 4.25, 5.4, 4.6
    bay = 2 * L / 5
    mids = [-L + (i + 0.5) * bay for i in range(5)]
    n = 2 if ac.LITE else 6
    wall(s, -L, L, -5, eave, F, F + 0.55, [(m, 1.95, -5, 2.0, 1.9) for m in mids], BRICKS, n=n)
    wall(s, -L, L, -5, eave, B - 0.4, B, [], BRICKS)
    for sg in (-1, 1):
        brick(s, I, *sorted((sg * L, sg * (L - 0.45))), F, B, -5, eave, BRICKS)
        v = np.array([(sg * (L - 0.45), F, eave), (sg * (L - 0.45), B, eave), (sg * (L - 0.45), 0, eave + rise - 0.2)])
        s.add(v, [[0, 1, 2]], tint(BRICKS, 0.85), n=np.tile([-float(sg), 0, 0], (3, 1)))
    ac.roof(s, I, -L - 0.3, L + 0.3, B, eave, rise, spine=0.0, horns=True)
    quad(s, (-L, F + 0.3, 0.14), (L, F + 0.3, 0.14), (L, B - 0.3, 0.14), (-L, B - 0.3, 0.14), FLOOR, (0, 0, 1))
    front = -0.95
    for i, m in enumerate(mids):
        moulding(s, m, 1.95, 0, 2.0, 1.9, F, 0.28, 0.2, PALE, n)
        # The bay nearest the path keeps the saddles, open to all.
        if i < 4:
            brick(s, I, m - bay / 2, m + bay / 2, front - 0.07, front + 0.07, 0, 1.2, PINE)
        if i:
            brick(s, I, m - bay / 2 - 0.09, m - bay / 2 + 0.09, front, B - 0.3, 0, 2.3, BOARD)
    if ac.LITE:
        both(s_, w_, s, w, turned(-90, 110.75, 56.25))
        return
    for sg in (-1, 1):
        quad(s, (-L, sg * (B + 0.4), eave - 0.55), (L, sg * (B + 0.4), eave - 0.55), (L, 0, eave + rise - 0.25), (-L, 0, eave + rise - 0.25), BOARD, (0, -sg * rise, -B))
    for i in range(6):
        u = -L + i * bay
        x = min(max(u, -L + 0.6), L - 0.6)
        spin(s, [(0.13, 0), (0.11, 4.9)], 6, TIMBER, (x, front, 0))
        bar(s, I, x - 0.13, x + 0.13, F + 0.4, B - 0.4, 4.9, 5.2, TIMBER)
        bar(s, turned(0, x, 0), -0.12, 0.12, -0.12, 0.12, 5.1, eave + rise - 0.3, TIMBER)
        cc.horn(s, (x, front - 0.1, 2.5), (0, -1), 0.55, 0.09, IVORY, 0.8, 3)
        for sg in (-1, 1):
            sheet(s, [(x, sg * 3.3, 5.1), (x, 0, 9.3), (x, 0, 8.9), (x, sg * 2.9, 5.1)], TIMBER)
        if 0 < i < 5:
            # Between the arches outside: a lamp, and a ring to tie to.
            bracket(s, w, I, u, F, 2.7)
    for i, m in enumerate(mids):
        q = Soup()
        if i < 4:
            for z in (0.12, 1.02):
                bar(q, I, -bay / 2 + 0.15, bay / 2 - 0.15, front - 0.11, front - 0.07, z, z + 0.12, CREAM)
            for sg in (-1, 1):
                a, b = sorted((sg * 0.12, sg * (bay / 2 - 0.25)))
                quad(q, (a, front - 0.1, 0.24), (a + 0.14, front - 0.1, 0.24), (b, front - 0.1, 1.02), (b - 0.14, front - 0.1, 1.02), CREAM, (0, -1, 0))
            bar(q, I, -bay / 2, bay / 2, front - 0.1, front + 0.1, 1.2, 1.28, OAK)
            quad(q, (-bay / 2, front, 0.2), (bay / 2, front, 0.2), (bay / 2, B - 0.4, 0.2), (-bay / 2, B - 0.4, 0.2), HAY, (0, 0, 1))
            side = (-1) ** i
            for z in (0.62, 1.12, 1.62):
                for x, k in ((-bay / 2 + 0.1, 1), (bay / 2 - 0.1, -1)):
                    quad(q, (x, front, z), (x, B - 0.4, z), (x, B - 0.4, z + 0.05), (x, front, z + 0.05), OAK, (k, 0, 0))
            t, g = Soup(), Soup()
            ac.lancet(t, g, 0, B - 0.42, 2.5, 0.6, 1.9, lights=1)
            q.merge(t)
            w.merge(g, turned(0, m))
            horse(q, turned(side * 9, -side * 0.35, 0.05, 0.2), *HORSES[i])
            # A manger of hay in the corner; its name over the door.
            bar(q, I, *sorted((side * 1.2, side * 2.5)), 2.9, 3.8, 0.8, 1.25, OAK)
            bush(q, side * 1.85, 3.35, 1.05, 0.5, 2, 0, HAY)
            shield(q, I, side * 1.7, front - 0.1, 0.64, 0.62, HOUSES[i], CREAM)
            bucket(q, side * 2.2, front - 0.45)
        else:
            for k in range(3):
                T = turned(0, -1.5 + k * 1.5, 3.6)
                for z in (1.35, 2.55):
                    t = Soup()
                    bar(t, I, -0.06, 0.06, -0.75, 0.3, z - 0.12, z, OAK)
                    p = Soup()
                    saddle(p, z + 0.1, HOUSES[(k + int(z)) % 5], [LEATHER, OAK][k % 2])
                    t.merge(p, turned(0, 0, -0.35))
                    q.merge(t, T)
            bar(q, I, -2.4, 2.4, 3.0, 3.8, 0.62, 0.72, TIMBER)
            for x in (-2.2, 0, 2.2):
                brick(q, I, x - 0.06, x + 0.06, 3.1, 3.7, 0, 0.62, OAK)
            barrel(q, -2.1, 2.4)
            swords(q, 2.1, 2.3)
        s.merge(q, turned(0, m))
        lantern(s, w, m, -2.3, 3.5, 1.5)
    for x, y, a, z in ((mids[1] + 0.2, -3.2, 4, 0), (mids[1] + 1.4, -3.15, -7, 0), (mids[1] + 0.8, -3.2, 8, 0.46), (mids[3] - 0.5, -3.2, 3, 0)):
        bale(s, turned(a, x + bay / 2, y), 0.14 + z)
    # A fork left leaning, a barrow of hay outside.
    T = tilted(mids[2] + bay / 2 + 0.2, -3.45, 0.14, 8)
    bar(s, T, -0.025, 0.025, -0.025, 0.025, 0, 1.4, OAK)
    for x in (-0.12, 0, 0.12):
        bar(s, T, x - 0.012, x + 0.012, -0.012, 0.012, 1.4, 1.75, STEEL)
    # On the gable toward the path: the stables' sign.
    for deg in (90, -90):
        q, g = Soup(), Soup()
        if deg == 90:
            brick(q, I, -0.9, 0.9, -L - 0.75, -L, 2.9, 3.5, PALE)
            t = Soup()
            horse_head(t, I, (*HIDE, 0.0), IVORY, GOLD, 10, plates=True)
            q.merge(t, turned(0, 0, -L - 0.2, 4.35) @ np.diag([1.7, 1.7, 1.7, 1.0]))
            for x in (-2.6, 2.6):
                banner(q, I, x, 4.6, 1.2, 2.7, y=-L - 0.08)
                planter(q, turned(0, x * 0.95, -L - 0.55), 2.0, 60 + int(x))
            bracket(q, g, I, 0, -L, 2.0)
        else:
            ac.lancet(q, g, 0, -L - 0.02, 1.8, 0.8, 3.0, lights=1)
        both(s, w, q, g, turned(deg))
    both(s_, w_, s, w, turned(-90, 110.75, 56.25))


# ---------------------------------------------------------------- the dormitory


def person_things(s, x, y, seed):
    """Boots by a door."""
    for i in range(3):
        for k in (0, 0.15):
            X = x + i * 0.42 + k
            c = [LEATHER, OAK, flat(0x5B4A3E)][(i + seed) % 3]
            brick(s, I, X - 0.05, X + 0.05, y - 0.13, y + 0.02, 0.12, 0.5, c)
            brick(s, I, X - 0.055, X + 0.055, y - 0.29, y - 0.13, 0.12, 0.22, c)


def common_room(s, w):
    """A fire in a dragon's jaws, a long table, armchairs, books: where the evening is spent. Local z 0.16 is its floor."""
    hw, F, B, top = 6.86, -3.05, 5.85, 4.75
    # The hearth, the table, the shelf: from afar through the arches, too.
    brick(s, I, -1.9, 1.9, B - 1.1, B, 0, top, STONE)
    brick(s, I, -2.3, 2.3, B - 1.9, B, 0, 0.34, STONE_S)
    brick(s, I, -5.0, -3.9, -1.9, 3.3, 0.7, 0.8, TIMBER)
    for x in (-5.55, -3.35):
        bench(s, turned(90, x, 0.7, 0.16), 4.8)
    brick(s, I, 6.4, 6.86, 0.2, 4.6, 0, 3.1, OAK)
    for sg in (-1, 1):
        chair(s, turned(-sg * 28, sg * 1.75, 1.7, 0.16), (PINE, HOUSES[1])[sg > 0])
    if ac.LITE:
        return
    y = B - 1.1
    quad(s, (-1.05, y - 0.02, 0.34), (1.05, y - 0.02, 0.34), (0.85, y - 0.02, 1.75), (-0.85, y - 0.02, 1.75), HEARTH, (0, -1, 0))
    for sg in (-1, 1):
        cc.horn(s, (sg * 1.35, y - 0.12, 0.3), (-sg, 0), 1.75, 0.2, IVORY, 0.35, 6)
        spin(s, [(0.16, 0.3), (0.12, 0.42), (0.05, 0.9), (0.1, 0.95), (0.001, 1.15)], 7, IRON, (sg * 0.75, y - 0.4, 0))
    for i in range(6):
        # Teeth along the mantle: the fire burns in its mouth.
        x = -0.75 + i * 0.3
        sheet(s, [(x - 0.09, y - 0.1, 1.78), (x + 0.09, y - 0.1, 1.78), (x, y - 0.1, 1.45)], IVORY, 0.95)
    bar(s, I, -2.1, 2.1, y - 0.42, B, 1.78, 2.0, OAK)
    ac.dragon_head(s, ac.aim((0, y + 0.1, 3.15), (0, y - 3, 2.65), 0.58))
    for i in range(3):
        limb(s, [(-0.55, y - 0.25 - i * 0.12, 0.44 + (i == 2) * 0.13, 0.085), (0.55, y - 0.32 - i * 0.05, 0.44 + (i == 2) * 0.13, 0.08)], 6, OAK[:3])
    for x, h, r in ((-0.35, 0.75, 0.17), (0.05, 1.1, 0.24), (0.4, 0.65, 0.15), (-0.12, 0.6, 0.15)):
        spin(w, [(0.001, 0.45), (r, 0.62), (r * 0.55, 0.5 + h * 0.6), (0.001, 0.45 + h)], 6, WARM, (x, y - 0.26, 0))
    for x, c in ((-1.8, GOLD), (-1.45, CREAM), (1.5, GOLD), (1.8, PINE)):
        spin(s, [(0.09, 2.0), (0.06, 2.16), (0.1, 2.3), (0.001, 2.34)], 7, c, (x, y - 0.15, 0))
    # Carpet, boards, beams.
    for k, c, z in ((1.0, GOLD, 0.21), (0.95, PINE, 0.24)):
        quad(s, (-2.9 * k, 2.35 - 2.0 * k, z), (2.9 * k, 2.35 - 2.0 * k, z), (2.9 * k, 2.35 + 1.55 * k, z), (-2.9 * k, 2.35 + 1.55 * k, z), c, (0, 0, 1))
    cc.crest(s, np.array([[1, 0, 0, 0], [0, 0, 1, 1.9], [0, 1, 0, 0.27], [0, 0, 0, 1.0]]), 0, 0, 0, 2.6, CREAM)
    for x in np.arange(-hw + 0.6, hw, 0.9):
        quad(s, (x - 0.02, F, 0.19), (x + 0.02, F, 0.19), (x + 0.02, B, 0.19), (x - 0.02, B, 0.19), OAK, (0, 0, 1))
    for v in (-1.6, 1.2, 4.0):
        bar(s, I, -hw, hw, v - 0.14, v + 0.14, top - 0.32, top, TIMBER)
        for sg in (-1, 1):
            sheet(s, [(sg * hw, v, top - 1.2), (sg * hw, v, top - 0.9), (sg * (hw - 0.9), v, top - 0.3), (sg * (hw - 1.2), v, top - 0.3)], TIMBER)
    chandelier(s, w, 0, 0.0, 3.35, 0.8, top)
    lantern(s, w, -4.45, 1.2, 3.0, 1.45)
    # The long table: legs, supper, a lesson half learnt.
    for y_ in (-1.5, 2.9):
        bar(s, I, -4.9, -4.0, y_ - 0.06, y_ + 0.06, 0.1, 0.7, OAK)
    rnd = np.random.default_rng(12)
    for i in range(7):
        x, y_ = -4.45 + (0.27 if i % 2 else -0.27), -1.5 + i * 0.68
        if i % 3 == 0:
            brick(s, turned(rnd.uniform(-20, 20), x, y_), -0.16, 0.16, -0.11, 0.11, 0.8, 0.85 + 0.05 * (i % 2), HOUSES[i % 5])
            quad(s, (x - 0.15, y_ + 0.2, 0.812), (x + 0.15, y_ + 0.22, 0.812), (x + 0.14, y_ + 0.43, 0.812), (x - 0.16, y_ + 0.41, 0.812), CREAM, (0, 0, 1))
        else:
            spin(s, [(0.05, 0.8), (0.055, 0.93), (0.04, 0.93), (0.04, 0.86)], 7, OAK, (x, y_, 0))
            spin(s, [(0.1, 0.8), (0.14, 0.83), (0.01, 0.825)], 8, CREAM, (x, y_ + 0.25, 0))
    spin(s, [(0.12, 0.8), (0.2, 0.92), (0.17, 0.92), (0.01, 0.87)], 8, TIMBER, (-4.45, 0.75, 0))
    for i in range(5):
        spin(s, [(0.001, 0.86), (0.055, 0.92), (0.001, 0.99)], 6, [HOUSES[1], LEAF][i % 2], (-4.45 + math.cos(i * 1.3) * 0.09, 0.75 + math.sin(i * 1.3) * 0.09, 0))
    # Shelves on the right, coats and swords on the left.
    T = turned(90, hw - 0.4, 2.4)
    for z in (0.55, 1.1, 1.65, 2.2, 2.75):
        q = Soup()
        quad(q, (-2.1, -0.075, z), (2.1, -0.075, z), (2.1, -0.075, z + 0.4), (-2.1, -0.075, z + 0.4), HEARTH, (0, -1, 0))
        books(q, turned(0, 0, -0.06), -2.05, 2.05, z, int(z * 20), 0.16)
        s.merge(q, turned(-90, hw - 0.42, 2.4))
    T = turned(-90, hw, -1.6)
    for i in range(4):
        sword(s, T @ turned(0, -0.9 + i * 0.6, -0.08, 1.75))
    bar(s, T, -1.2, 1.2, -0.1, 0, 1.55, 1.66, OAK)
    T = turned(90, -hw, 0.8)
    for i in range(5):
        x = -1.6 + i * 0.8
        bar(s, T, x - 0.03, x + 0.03, -0.18, 0, 2.05, 2.1, IRON)
        if i != 2:
            c = [PINE, LINEN, PINE, PINE, HOUSES[0]][i]
            sheet(s, [(T @ [*p, 1])[:3] for p in ((x - 0.1, -0.12, 2.08), (x + 0.1, -0.12, 2.08), (x + 0.3, -0.1, 0.95), (x, -0.22, 0.9), (x - 0.3, -0.1, 0.95))], c, 0.95)
    shield(s, turned(90, -hw, 0), -2.0, -0.03, 2.9, 1.1, HOUSES[2])
    # A small round table with a game left open; cushions.
    spin(s, [(0.06, 0.16), (0.05, 0.72), (0.5, 0.74), (0.5, 0.8), (0.01, 0.8)], 10, TIMBER, (0, 0.75, 0), smooth_=False)
    for i in range(4):
        for j in range(4):
            if (i + j) % 2:
                quad(s, *[(-0.22 + (i + a) * 0.11, 0.53 + (j + b) * 0.11, 0.806) for a, b in ((0, 0), (1, 0), (1, 1), (0, 1))], CREAM, (0, 0, 1))
    for x, y_, c in ((-0.16, 0.6, IVORY), (0.06, 0.71, OAK), (0.17, 0.93, IVORY)):
        spin(s, [(0.03, 0.8), (0.015, 0.87), (0.028, 0.91), (0.001, 0.95)], 5, c, (x, y_, 0))
    for sg in (-1, 1):
        q, g = Soup(), Soup()
        ac.lancet(q, g, sg * 3.6, B - 0.02, 1.2, 0.8, 3.0, lights=1)
        both(s, w, q, g, I)
        for e in (-1, 1):
            x = sg * 3.6 + e * 1.15
            sheet(s, [(x - 0.28, B - 0.5, 4.35), (x + 0.28, B - 0.5, 4.35), (x + e * 0.12 + 0.22, B - 0.45, 0.7), (x + e * 0.12 - 0.22, B - 0.5, 0.7)], PINE, 0.95)
        bar(s, I, sg * 3.6 - 1.6, sg * 3.6 + 1.6, B - 0.53, B - 0.47, 4.33, 4.4, GOLD)


def chair(s, M, col):
    """A deep armchair that looks to +y."""
    q = Soup()
    brick(q, I, -0.45, 0.45, -0.4, 0.4, 0.08, 0.46, col)
    brick(q, I, -0.48, 0.48, -0.55, -0.32, 0.08, 1.2, tint(col, 0.92))
    if not ac.LITE:
        for sg in (-1, 1):
            brick(q, I, *sorted((sg * 0.42, sg * 0.6)), -0.5, 0.42, 0.08, 0.7, tint(col, 0.88))
            brick(q, I, *sorted((sg * 0.4, sg * 0.62)), -0.5, 0.46, 0.7, 0.76, OAK)
        brick(q, tilted(0.05, -0.2, 0.46, 12), -0.24, 0.24, -0.07, 0.07, 0.0, 0.42, GOLD)
    s.merge(q, M)


def cat(s, M, col):
    """Asleep, rolled up."""
    q = Soup()
    limb(q, [(-0.2, 0, 0.1, 0.05), (-0.1, 0.03, 0.12, 0.11), (0.1, 0.02, 0.12, 0.11), (0.2, -0.05, 0.13, 0.07)], 7, col)
    limb(q, [(0.17, -0.1, 0.13, 0.03), (0.21, -0.14, 0.14, 0.075), (0.25, -0.19, 0.12, 0.03)], 7, col)
    limb(q, [(-0.19, 0.03, 0.07, 0.035), (-0.14, -0.13, 0.05, 0.03), (0.06, -0.16, 0.05, 0.02)], 5, col)
    for x in (0.17, 0.25):
        spin(q, [(0.028, 0), (0.001, 0.07)], 4, (*col, 0.0), (x, -0.13, 0.19), smooth_=False)
    s.merge(q, M)


def dormitory(s_, w_):
    """Thirty-two metres of rooms over an arcade; its middle is the common room, open to the lane as long as the fire burns."""
    s, w = Soup(), Soup()
    L, F, B, eave, rise, floor, V = 16.0, -6.25, 6.25, 12.0, 7.5, 4.9, -3.55
    bay = 2 * L / 7
    mids = [-L + (i + 0.5) * bay for i in range(7)]
    n = 2 if ac.LITE else 6
    hw = 6.86
    # The street front, the wall behind the walk, what is closed, the storeys above.
    wall(s, -L, L, -5, floor, F, F + 0.55, [(m, 1.65, -5, 2.3, 1.7) for m in mids], BRICKS, n=n)
    wall(s, -hw, hw, -1, floor, V, V + 0.5, [(m, 1.75, -1, 2.3, 1.75) for m in mids[2:5]], BRICKS, n=n)
    for sg in (-1, 1):
        brick(s, I, *sorted((sg * hw, sg * L)), V, B, -5, floor, BRICKS)
        wall_end = Soup()
        wall(wall_end, -1.35, 1.35, -5, floor, -0.5, 0, [(0, 0.95, -5, 2.0, 1.4)], BRICKS, n=n)
        s.merge(wall_end, turned(sg * 90, sg * (L - 0.5), (F + V) / 2))
        moulding_ = Soup()
        moulding(moulding_, 0, 0.95, 0, 2.0, 1.4, -0.5, 0.2, 0.14, PALE, n)
        s.merge(moulding_, turned(sg * 90, sg * (L - 0.5), (F + V) / 2))
    brick(s, I, -hw, hw, B - 0.4, B, -5, floor, BRICKS)
    brick(s, I, -L, L, F, B, floor, eave, BRICKS)
    quad(s, (-L, F + 0.3, 0.12), (L, F + 0.3, 0.12), (L, V + 0.3, 0.12), (-L, V + 0.3, 0.12), FLOOR, (0, 0, 1))
    quad(s, (-hw, V + 0.25, 0.16), (hw, V + 0.25, 0.16), (hw, B - 0.3, 0.16), (-hw, B - 0.3, 0.16), BOARD, (0, 0, 1))
    quad(s, (-L, F, floor - 0.03), (L, F, floor - 0.03), (L, B, floor - 0.03), (-L, B, floor - 0.03), tint(BOARD, 0.85), (0, 0, -1))
    ac.roof(s, I, -L - 0.3, L + 0.3, B, eave, rise, spine=1.4, horns=True)
    for deg in (0, 180):
        for u in np.linspace(-L + 5, L - 5, 3):
            ac.dormer(s, w, turned(deg), u, B, eave, rise)
    for i, m in enumerate(mids):
        moulding(s, m, 1.65, 0, 2.3, 1.7, F, 0.26, 0.16, PALE, n)
        if 2 <= i <= 4:
            moulding(s, m, 1.75, 0, 2.3, 1.75, V, 0.2, 0.1, PALE, n)
        ac.lancet(s, w, m, F - 0.02, 6.1, 0.85, 2.7, lights=1)
        ac.lancet(s, w, m, F - 0.02, 9.6, 0.62, 1.9, lights=1)
    brick(s, I, -L, L, F - 0.25, F + 0.1, floor, floor + 0.4, PALE)
    # To the city's wall: plain rows; at each end a door and the crest.
    q, g = Soup(), Soup()
    for m in mids:
        for z, h in ((1.7, 2.9), (5.8, 2.4), (9.2, 2.1)):
            if z > 5 or abs(m) > hw:
                ac.lancet(q, g, m, -B - 0.02, z, 0.68, h, lights=1)
    both(s, w, q, g, turned(180))
    for deg in (90, -90):
        q, g = Soup(), Soup()
        ac.lancet(q, g, 0, -L - 0.05, eave - 2.2, 0.9, 4.2, lights=1)
        cc.crest(q, I, 0, -L - 0.1, 7.4, 2.6)
        x = 1.6 if deg == 90 else -1.6
        ac.door(q, x, -L - 0.05, 0.9, 2.1, 1.2)
        moulding(q, x, 0.9, 0, 2.1, 1.2, -L, 0.28, 0.4, PALE, 3 if ac.LITE else 5)
        both(s, w, q, g, turned(deg))
    for i in range(8):
        # Flowers at every pier, a claw over it.
        x = min(max(-L + i * bay, -L + 0.75), L - 0.75)
        planter(s, turned(0, x, F - 0.45), 1.35, 80 + i * 3, 0.6)
        if not ac.LITE:
            cc.horn(s, (x, F - 0.1, floor + 0.3), (0, -1), 1.0, 0.16, IVORY, 0.75, 4)
    common_room(s, w)
    # Its chimney.
    brick(s, I, -0.9, 0.9, B - 2.1, B - 0.9, eave, eave + rise + 1.2, STONE)
    brick(s, I, -1.05, 1.05, B - 2.25, B - 0.75, eave + rise + 1.2, eave + rise + 1.6, PALE)
    for i in (0, 6):
        bench(s, turned(0, mids[i], V - 0.3, 0.12), 2.3, True)
    if ac.LITE:
        both(s_, w_, s, w, turned(-90, 107.75, -27.0))
        return
    for i in (0, 1, 5, 6):
        # Doors of the sleeping rooms, and what lies before them.
        m = mids[i]
        if i in (1, 5):
            x = m + (0.7 if i == 1 else -0.7)
            ac.door(s, x, V - 0.03, 0.75, 1.9, 1.0)
            moulding(s, x, 0.75, 0.12, 1.9, 1.0, V, 0.2, 0.16, PALE, 5)
            sg = -1 if i == 1 else 1
            swords(s, x + sg * 1.35, V - 0.45, i)
            person_things(s, x + sg * 1.9 + (0 if sg > 0 else -0.95), V - 0.1, i)
            for k in range(2):
                shield(s, I, x + sg * (1.5 + k * 0.95), V, 2.2 + 0.25 * k, 0.95, HOUSES[(i + k * 2) % 5])
        else:
            ac.lancet(s, w, m, V - 0.02, 1.35, 0.7, 2.5, lights=1)
            for sg in (-1, 1):
                shield(s, I, m + sg * 1.55, V, 2.2, 0.95, HOUSES[(i + sg + 1) % 5])
    for m in mids:
        lantern(s, w, m, (F + V) / 2 + 0.2, 3.3, 1.55)
    # The board everyone reads.
    bar(s, I, 7.15, 8.55, V - 0.09, V, 1.2, 2.3, OAK)
    for i, (x, z, a, b) in enumerate(((7.3, 1.75, 0.3, 0.42), (7.7, 1.85, 0.34, 0.3), (8.15, 1.6, 0.28, 0.5), (7.65, 1.3, 0.36, 0.42))):
        quad(s, (x, V - 0.1, z), (x + a, V - 0.1, z + 0.02), (x + a, V - 0.1, z + b), (x, V - 0.1, z + b), [CREAM, LINEN, GOLD, CREAM][i], (0, -1, 0))
    # Windows with somebody behind them: flowers, curtains, a rug that airs, the cat.
    for i, m in enumerate(mids):
        y = F - 0.36
        if i % 2 == 0:
            bar(s, I, m - 0.95, m + 0.95, y - 0.4, y + 0.05, 5.62, 5.92, OAK)
            for k in range(3):
                bush(s, m - 0.6 + k * 0.6, y - 0.18, 5.85, 0.33, 120 + i * 3 + k, 6)
        for sg in (-1, 1):
            c = PINE if i % 3 else HOUSES[0]
            x = m + sg * 1.62
            bar(s, I, x - 0.36, x + 0.36, F - 0.1, F, 6.1, 8.1, c)
            for z in (6.45, 7.6):
                bar(s, I, x - 0.36, x + 0.36, F - 0.13, F - 0.1, z, z + 0.09, tint(c, 0.75))
            sheet(s, [(m + sg * 0.84, F - 0.05, 6.1), (m + sg * (0.3 + 0.25 * (i % 2)), F - 0.05, 6.1), (m + sg * 0.62, F - 0.05, 8.0), (m + sg * 0.82, F - 0.05, 7.9)], LINEN)
    for i, c in ((1, HOUSES[1]), (5, HOUSES[3])):
        m = mids[i]
        y = F - 0.68
        sheet(s, [(m - 0.55, y, 5.78), (m + 0.45, y, 5.78), (m + 0.45, y - 0.05, 4.75), (m - 0.55, y - 0.05, 4.75)], c)
        sheet(s, [(m - 0.55, y - 0.045, 5.05), (m + 0.45, y - 0.045, 5.05), (m + 0.45, y - 0.05, 4.92), (m - 0.55, y - 0.05, 4.92)], CREAM)
        sheet(s, [(m - 0.55, y, 5.78), (m + 0.45, y, 5.78), (m + 0.45, F, 5.8), (m - 0.55, F, 5.8)], c)
    cat(s, turned(200, mids[3] + 0.5, F - 0.42, 5.75), (0.62, 0.33, 0.13))
    for x in (-hw - 0.1, hw + 0.1):
        banner(s, I, x, 8.9, 1.3, 3.0, y=F - 0.1)
    # Across the lane to the refectory: washing high up, small lights below it.
    R = -15.0
    pier = lambda i: -L + i * bay
    for (a, b), z, seed in zip(((1, -10.67), (3, -2.0), (6, 9.6)), (8.6, 8.9, 8.6), (4, 9, 15)):
        washing(s, (pier(a), F - 0.05, z), (b, R, z + 0.2), 0.75, seed)
    for a, b in ((2, -5.33), (4, 2.6), (5, 5.33)):
        bulbs(s, w, (pier(a), F - 0.05, 5.7), (b, R, 6.0), 0.7)
    both(s_, w_, s, w, turned(-90, 107.75, -27.0))


# ---------------------------------------------------------------- round the library


def reading_garden(s, w):
    """Seats against the library's wall, hedges before them, a book left open."""
    X, Y = cp.LIBRARY
    for deg in (45, 135, 225, 315):
        a = math.radians(deg)
        c, k = math.cos(a), math.sin(a)
        T = turned(deg + 90, X + c * 19.4, Y + k * 19.4)
        planter(s, T, 3.0, 200 + deg, 0.8)
        T = turned(deg + 90, X + c * 17.2, Y + k * 17.2)
        bench(s, T, 2.2)
        if not ac.LITE and deg in (45, 225):
            for sg in (-1, 1):
                quad(s, *[(T @ [0.5 + sg * p, q, 0.5 + 0.02 * (p > 0.05), 1])[:3] for p, q in ((0, -0.12), (0.17, -0.12), (0.17, 0.12), (0, 0.12))], CREAM, (0, 0, 1))
            for i in range(3):
                brick(s, T @ turned(i * 13, -0.6, 0), -0.15, 0.15, -0.1, 0.1, 0.48 + i * 0.06, 0.54 + i * 0.06, HOUSES[(i + deg) % 5])
