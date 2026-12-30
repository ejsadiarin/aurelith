"""The knights' academy of Caldrath (#272), a proud old school: called by caldrath_castle.py.

A great hall with a clock tower, two wings with arcades round a green yard, a gatehouse, ivy, and in the middle, where
everybody passes, the Oath Wall. x = y = 0 is the yard's middle, z = 0 the ground; the front with its gate looks to -y.
"""
import math

import numpy as np

import caldrath_castle as cc
import highbell as hb
from caldrath_castle import GOLD, IVORY, PALE, SLATE, STONE, STONE_S, WARM, WOOD, banner, box, brick, lancet, moulding, pointed, put, quad, shade, spin, srgb, tint, turned, wall
from kit import Soup

PINE = (*srgb(0x2F5A43), 0.0)
BRICKS = (*srgb(0xE6D5B6), 1.0)
CLOCK = (*srgb(0xF8F1DF), 0.0)
IRON = (*srgb(0x3B3A40), 0.0)
I = np.eye(4)


def both(s, w, q, g, M):
    s.merge(q, M)
    w.merge(g, M)


def roof(s, M, x0, x1, half, z, rise, crest=True):
    """Slates over a range, its ridge along x; stone gables close it."""
    q = Soup()
    for sg in (-1, 1):
        n = 5
        xs = np.linspace(x0, x1, n + 1)
        for a, b in zip(xs, xs[1:]):
            quad(q, (a, sg * (half + 0.8), z - 0.5), (b, sg * (half + 0.8), z - 0.5), (b, 0, z + rise), (a, 0, z + rise), SLATE, (0, sg * rise, half))
        brick(q, I, x0, x1, *sorted((sg * (half + 0.45), sg * (half + 0.95))), z - 0.95, z - 0.45, PALE)
    for x, sg in ((x0, -1), (x1, 1)):
        v = np.array([(x, -half, z - 0.4), (x, half, z - 0.4), (x, 0, z + rise)])
        q.add(v, [[0, 1, 2]], STONE, n=np.tile([float(sg), 0, 0], (3, 1)))
        for k in (-1, 1):
            a, b = np.array([x, k * (half + 1.0), z - 0.7]), np.array([x, 0, z + rise + 0.35])
            o = np.array([sg * 0.3, 0, 0])
            quad(q, a + o, b + o, b + o - [0, 0, 0.9], a + o - [0, 0, 0.75], PALE, (sg, 0, 0))
            quad(q, a + o, b + o, b - o * 2, a - o * 2, PALE, (0, k, 1))
        spin(q, [(0.28, z + rise), (0.16, z + rise + 0.6), (0.36, z + rise + 1.0), (0.001, z + rise + 2.0)], 8, GOLD, (x, 0, 0))
    if crest:
        brick(q, I, x0, x1, -0.16, 0.16, z + rise - 0.2, z + rise + 0.22, (*srgb(0x47587A), 0.0))
    s.merge(q, M)


def dormer(s, w, M, x, half, z, rise):
    """A small lit gable halfway up the slates, on the side that looks to -y."""
    q, g = Soup(), Soup()
    y = -half * 0.62
    foot = z + rise * 0.38 - 0.6
    brick(q, I, x - 0.95, x + 0.95, y, y + half * 0.5, foot - 0.6, foot + 1.9, STONE)
    lancet(q, g, x, y - 0.01, foot + 0.2, 0.42, 1.75, lights=1)
    for sg in (-1, 1):
        quad(q, (x + sg * 1.25, y - 0.35, foot + 1.6), (x + sg * 1.25, y + half * 0.5, foot + 1.6), (x, y + half * 0.62, foot + 3.3), (x, y - 0.35, foot + 3.3), SLATE, (sg, 0, 0.8))
    q.add(np.array([(x - 0.95, y - 0.01, foot + 1.9), (x + 0.95, y - 0.01, foot + 1.9), (x, y - 0.01, foot + 3.2)]), [[0, 1, 2]], STONE, n=np.tile([0, -1.0, 0], (3, 1)))
    both(s, w, q, g, M)


def turret(s, w, x, y, r, top, cone, face=0.0):
    """A round stair tower under a steep cap."""
    at = (x, y, 0)
    spin(s, [(r * 1.12, -5), (r * 1.08, 1.0), (r, 1.6), (r, top)], 18, BRICKS, at)
    for z in (top * 0.48, top - 0.5):
        spin(s, [(r, z), (r + 0.3, z + 0.15), (r + 0.3, z + 0.55), (r, z + 0.7)], 18, PALE, at)
    spin(s, [(r * 1.24, top), (r * 0.72, top + cone * 0.34), (0.08, top + cone)], 16, SLATE, at, smooth_=False)
    spin(s, [(0.26, top + cone - 0.6), (0.12, top + cone), (0.3, top + cone + 0.5), (0.001, top + cone + 2.4)], 8, GOLD, at)
    for z, deg in ((2.4, 0), *(((top * 0.55, 0),) if r > 3 else ()), (top * 0.55, 90), (top * 0.55, -90), (top - 4.2, 45), (top - 4.2, -45)):
        q, g = Soup(), Soup()
        lancet(q, g, 0, 0, z, 0.38, 2.6, lights=1)
        both(s, w, q, g, turned(face + deg, x, y) @ turned(0, 0, -r * 0.985))


def far_lancet(s, w, cx, y, foot, hw, tall, glass=cc.SKYGLASS, lights=2):
    """From across the city a window is its glass in a pale rim."""
    k = hw * 1.7
    for o, m, c, d in ((s, 0.36, PALE, 0.04), (w, 0.0, glass, 0.08)):
        h = hw + m
        v = np.array([(cx - h, y - d, foot - m), (cx + h, y - d, foot - m), (cx + h, y - d, foot + tall - k), (cx, y - d, foot + tall + m * 1.4), (cx - h, y - d, foot + tall - k)])
        o.add(v, [[0, 1, 2], [0, 2, 4], [4, 2, 3]], c, n=np.tile([0, -1.0, 0], (5, 1)))


LITE = False


def ivy(s, M, x, z, wide, high, seed):
    if LITE:
        return
    q = Soup()
    hb.ivy(q, x, -0.06, z, wide, high, seed)
    s.merge(q, M)


def arcade(s, w, M, x0, x1, bays, depth, eave, seed):
    """A range's front to the yard: pointed arches with a walk behind them, a storey of windows above. Its face is y = 0."""
    q, g = Soup(), Soup()
    step = (x1 - x0) / bays
    mid = [x0 + (i + 0.5) * step for i in range(bays)]
    hw = step / 2 - 0.55
    floor = 5.0
    wall(q, x0, x1, -3, floor, 0, 0.8, [(m, hw, -3, 2.6, 1.7) for m in mid], BRICKS, back=True, n=6)
    for m in mid:
        moulding(q, m, hw, 0, 2.6, 1.7, 0, 0.26, 0.14, PALE, 6)
    for i in range(bays + 1):
        x = x0 + i * step
        spin(q, [(0.42, -0.4), (0.42, 0.35), (0.26, 0.6), (0.26, 2.2), (0.44, 2.6)], 8, PALE, (x, -0.12, 0))
    # The walk: a floor, a wall with doors behind, a ceiling.
    quad(q, (x0, 0.8, 0.12), (x1, 0.8, 0.12), (x1, depth, 0.12), (x0, depth, 0.12), cc.FLOOR, (0, 0, 1))
    quad(q, (x0, depth, 0), (x1, depth, 0), (x1, depth, floor), (x0, depth, floor), tint(BRICKS, 0.86), (0, -1, 0))
    quad(q, (x0, 0.8, floor - 0.05), (x1, 0.8, floor - 0.05), (x1, depth, floor - 0.05), (x0, depth, floor - 0.05), (*shade(srgb(0x6E4F38), 0.9), 0.0), (0, 0, -1))
    for i, m in enumerate(mid):
        if i % 3 == 1:
            p = np.concatenate([[(m - 0.7, 0.12)], pointed(m, 0.7, 1.7, 0.95, 5), [(m + 0.7, 0.12)]])
            v = np.concatenate([[(m, depth - 0.05, 1.2)], [(a, depth - 0.05, b) for a, b in p]])
            q.add(v, [[0, k, k + 1] for k in range(1, len(v) - 1)], WOOD, n=np.tile([0, -1.0, 0], (len(v), 1)))
    brick(q, I, x0, x1, 0, 1, floor, eave, BRICKS)
    brick(q, I, x0, x1, -0.22, 0.4, floor - 0.1, floor + 0.3, PALE)
    for m in mid:
        lancet(q, g, m, -0.02, floor + 1.1, 0.62, eave - floor - 2.0, lights=1)
    s.merge(q, M)
    w.merge(g, M)
    rnd = np.random.default_rng(seed)
    for i in range(bays + 1):
        if rnd.random() < 0.55:
            ivy(s, M, x0 + i * step, 0, 0.75, rnd.uniform(3.5, eave - 0.8), seed * 10 + i)


def hall(s, w):
    x, y0, y1, eave, rise = 34.0, 30.0, 50.0, 16.0, 12.5
    brick(s, I, -x, x, y0, y1, -5, eave, BRICKS)
    brick(s, I, -x - 0.4, x + 0.4, y0 - 0.4, y1 + 0.4, -5, 1.1, STONE_S)
    for deg, y in ((0, y0), (180, -y1)):
        q, g = Soup(), Soup()
        for i in range(12):
            u = -x + (i + 0.5) * 2 * x / 12
            if deg == 0 and abs(u) < 7.5:
                continue
            lancet(q, g, u, y - 0.02, 5.4, 1.35, 9.2)
            lancet(q, g, u, y - 0.02, 1.6, 0.6, 2.4, lights=1)
        for i in range(13):
            u = -x + i * 2 * x / 12
            if deg == 0 and abs(u) < 7.5:
                continue
            brick(q, I, u - 0.55, u + 0.55, y - 1.5, y + 0.1, -5, 9.0, STONE)
            brick(q, I, u - 0.48, u + 0.48, y - 0.9, y + 0.1, 9.0, 13.5, STONE)
            for z, d0, d1 in ((9.0, 1.5, 0.9), (13.5, 0.9, 0.05)):
                quad(q, (u - 0.55, y - d0, z), (u + 0.55, y - d0, z), (u + 0.55, y - d1, z + 1.0), (u - 0.55, y - d1, z + 1.0), PALE, (0, -0.8, 0.6))
        brick(q, I, -x, x, y - 0.35, y + 0.1, 4.5, 4.9, PALE)
        both(s, w, q, g, turned(deg))
    M = turned(0, 0, (y0 + y1) / 2)
    roof(s, M, -x - 0.4, x + 0.4, (y1 - y0) / 2, eave, rise)
    for u in (-28.5, -20, -12, 12, 20, 28.5):
        dormer(s, w, M, u, (y1 - y0) / 2, eave, rise)
    for u in (-24, 24):
        brick(s, I, u - 0.8, u + 0.8, 42, 43.4, eave + 4, eave + rise + 3.4, STONE)
        brick(s, I, u - 1.0, u + 1.0, 41.8, 43.6, eave + rise + 3.0, eave + rise + 3.4, PALE)
    # A great pointed window in each gable's end.
    for deg in (90, -90):
        q, g = Soup(), Soup()
        lancet(q, g, 0, -0.02, 5.0, 2.4, 13.5)
        both(s, w, q, g, turned(deg, math.copysign(x, deg), 40))
    for i, u in enumerate((-31, -14.4, 14.3, 25.6)):
        ivy(s, turned(0, 0, y0), u, 0, 1.3, (10, 13, 8.5, 12)[i], 500 + i)


def clock_tower(s, w):
    """In the middle of the hall's front: the door under it, the clock, the bell, and the kingdom's highest school roof."""
    r, y, top = 6.2, 28.0, 41.0
    M = turned(0, 0, y)
    brick(s, M, -r - 0.8, r + 0.8, -r - 0.8, r + 0.8, -5, 2.0, STONE_S)
    brick(s, M, -r, r, -r + 2.6, r, -5, top, BRICKS)
    q = Soup()
    wall(q, -r, r, -5, top, -r, -r + 2.7, [(0, 2.7, -5, 4.0, 4.0)], BRICKS, back=False, n=8)
    for k, c in ((0.0, PALE), (0.55, GOLD)):
        moulding(q, 0, 2.7 + k, 0, 4.0, 4.0 + k * 0.9, -r, 0.5 if c is PALE else 0.16, 0.35, c, 8)
    p = np.concatenate([[(-2.7, 0)], pointed(0, 2.7, 4.0, 4.0, 8), [(2.7, 0)]])
    v = np.concatenate([[(0, -r + 2.55, 3)], [(a, -r + 2.55, b) for a, b in p]])
    q.add(v, [[0, k, k + 1] for k in range(1, len(v) - 1)], WOOD, n=np.tile([0, -1.0, 0], (len(v), 1)))
    for x in (-1.8, -0.9, 0.9, 1.8):
        brick(q, I, x - 0.05, x + 0.05, -r + 2.45, -r + 2.55, 0.1, 5.4, IRON)
    s.merge(q, M)
    for sx in (-1, 1):
        for sy in (-1, 1):
            brick(s, M, *sorted((sx * (r - 0.9), sx * (r + 0.75))), *sorted((sy * (r - 0.9), sy * (r + 0.75))), -5, top - 9, STONE)
            brick(s, M, *sorted((sx * (r - 0.8), sx * (r + 0.4))), *sorted((sy * (r - 0.8), sy * (r + 0.4))), top - 9, top + 9.6, STONE)
            spin(s, [(0.95, top + 9.6), (0.08, top + 14.5)], 4, STONE, (sx * (r - 0.2), y + sy * (r - 0.2), 0), smooth_=False, turn=math.pi / 4)
            spin(s, [(0.1, top + 14.2), (0.34, top + 14.7), (0.001, top + 15.8)], 8, GOLD, (sx * (r - 0.2), y + sy * (r - 0.2), 0))
    for z in (11.0, 22.0, 30.0, top):
        brick(s, M, -r - 0.45, r + 0.45, -r - 0.45, r + 0.45, z - 0.5, z, PALE)
    for deg in (0, 90, 180, 270):
        q, g = Soup(), Soup()
        T = turned(deg, 0, y)
        for x in (-2.2, 2.2):
            lancet(q, g, x, -r - 0.02, 13.0, 0.9, 7.5, lights=1)
        lancet(q, g, 0, -r - 0.02, 23.4, 0.8, 5.4, lights=1)
        # The clock, four metres and a half across, twelve marks, ten past ten.
        zc = 35.3
        a = np.linspace(0, math.tau, 32, endpoint=False)
        q.add(np.concatenate([[(0, -r - 0.25, zc)], np.stack([np.cos(a) * 3.0, np.full(32, -r - 0.25), zc + np.sin(a) * 3.0], 1)]), [[0, 1 + i, 1 + (i + 1) % 32] for i in range(32)], CLOCK, n=np.tile([0, -1.0, 0], (33, 1)))
        hb.arc(q, 0, zc, 3.0, 3.5, -r - 0.55, -r, PALE, 0, math.tau, 32)
        hb.arc(q, 0, zc, 3.5, 3.72, -r - 0.62, -r, GOLD, 0, math.tau, 32)
        for i in range(12):
            t = i * math.tau / 12
            d, n = np.array([math.sin(t), 0, math.cos(t)]), np.array([math.cos(t), 0, -math.sin(t)])
            c = np.array([0, -r - 0.32, zc])
            k = 0.16 if i % 3 == 0 else 0.09
            quad(q, c + d * 2.2 - n * k, c + d * 2.2 + n * k, c + d * 2.75 + n * k, c + d * 2.75 - n * k, PINE, (0, -1, 0))
        for t, ln, k in ((math.radians(305), 1.55, 0.17), (math.radians(60), 2.3, 0.11)):
            d, n = np.array([math.sin(t), 0, math.cos(t)]), np.array([math.cos(t), 0, -math.sin(t)])
            c = np.array([0, -r - 0.38, zc])
            quad(q, c - d * 0.5 - n * k, c - d * 0.5 + n * k, c + d * ln + n * k * 0.4, c + d * ln - n * k * 0.4, IRON, (0, -1, 0))
        # The belfry, open to the wind.
        wall(q, -r + 0.6, r - 0.6, top, top + 9.6, -r + 0.4, -r + 1.2, [(x, 1.35, top + 1.2, top + 5.2, 2.4) for x in (-2.1, 2.1)], BRICKS, n=6)
        for x in (-2.1, 2.1):
            moulding(q, x, 1.35, top + 1.2, top + 5.2, 2.4, -r + 0.4, 0.3, 0.2, PALE, 6)
        brick(q, I, -r - 0.3, r + 0.3, -r - 0.3, -r + 1.0, top + 9.3, top + 10.0, PALE)
        both(s, w, q, g, T)
    spin(s, [(1.5, top + 3.2), (1.35, top + 3.5), (1.0, top + 5.0), (0.5, top + 5.7), (0.001, top + 5.8)], 14, GOLD, (0, y, 0))
    z = top + 10.0
    spin(s, [(r * 1.44, z - 0.1), (r * 0.98, z + 5.0), (0.2, z + 21)], 4, SLATE, (0, y, 0), smooth_=False, turn=math.pi / 4)
    spin(s, [(0.6, z + 20), (0.25, z + 21), (0.8, z + 22), (0.2, z + 23), (0.001, z + 27)], 10, GOLD, (0, y, 0))
    banner(s, turned(0, 0, y - r - 0.5), -4.6, 20.5, 1.7, 8.0)
    banner(s, turned(0, 0, y - r - 0.5), 4.6, 20.5, 1.7, 8.0)


def wings(s, w):
    for sg in (-1, 1):
        inner, outer, eave = 33.0, 45.0, 9.6
        long = 58.0
        # Local x runs along the wing, its yard side is y = 0.
        M = turned(90 * -sg, sg * inner, 1.0)
        arcade(s, w, M, -long / 2, long / 2, 13, 3.6, eave, 7 + sg)
        deep = outer - inner
        q, g = Soup(), Soup()
        brick(q, I, -long / 2, long / 2, 3.6, deep, -5, eave, BRICKS)
        brick(q, I, -long / 2, long / 2, 0.8, deep, 5.0, eave, BRICKS)
        both(s, w, q, g, M)
        B = turned(90 * sg, sg * outer, 1.0)
        q, g = Soup(), Soup()
        for i in range(11):
            u = -long / 2 + (i + 0.5) * long / 11
            lancet(q, g, u, -0.02, 1.7, 0.75, 3.2, lights=1)
            lancet(q, g, u, -0.02, 6.1, 0.62, 2.7, lights=1)
        brick(q, I, -long / 2, long / 2, -0.22, 0.1, 5.0, 5.4, PALE)
        both(s, w, q, g, B)
        R = turned(90 * -sg, sg * (inner + deep / 2), 1.0)
        roof(s, R, -long / 2, long / 2, deep / 2, eave, 7.2)
        for u in (-20, -7, 7, 20):
            dormer(s, w, R, u, deep / 2, eave, 7.2)
        turret(s, w, sg * 41.0, -30.0, 4.4, 15.5, 11.0)
        turret(s, w, sg * 38.0, 33.0, 4.6, 24.0, 13.0)


def gatehouse(s, w):
    y = -31.0
    for sg in (-1, 1):
        a, b = sorted((sg * 7.0, sg * 37.0))
        M = turned(180, 0, y + 4.0)
        arcade(s, w, M, *sorted((-a, -b)), 6, 3.0, 8.0, 30 + sg)
        q, g = Soup(), Soup()
        brick(q, I, a, b, -4.0, 1.0, -5, 8.0, BRICKS)
        brick(q, I, a, b, -4.0, 3.2, 5.0, 8.0, BRICKS)
        brick(q, I, a, b, -4.35, -3.9, -5, 1.0, STONE_S)
        brick(q, I, a, b, -4.22, -3.9, 4.8, 5.2, PALE)
        for i in range(6):
            u = a + (i + 0.5) * (b - a) / 6
            lancet(q, g, u, -4.02, 1.6, 0.7, 2.9, lights=1)
            lancet(q, g, u, -4.02, 5.7, 0.5, 1.8, lights=1)
        both(s, w, q, g, turned(0, 0, y))
        roof(s, turned(0, 0, y), a, b, 4.0, 8.0, 5.2)
        ivy(s, turned(0, 0, y - 4.0), a + 5 if sg > 0 else b - 5, 0, 1.0, 6.8, 60 + sg)
        turret(s, w, sg * 7.6, y - 4.2, 2.5, 16.5, 8.5)
        banner(s, turned(0, sg * 7.6, y - 6.85), 0, 11.6, 1.9, 5.4)
    M = turned(0, 0, y)
    q = Soup()
    wall(q, -6.6, 6.6, -5, 13.5, -5.0, 5.0, [(0, 4.2, -5, 4.0, 5.0)], BRICKS, n=8)
    for deg in (0, 180):
        t, g = Soup(), Soup()
        moulding(t, 0, 4.2, 0, 4.0, 5.0, -5.0, 0.6, 0.35, PALE, 8)
        moulding(t, 0, 4.8, 0, 4.0, 5.7, -5.0, 0.2, 0.42, GOLD, 8)
        lancet(t, g, 0, -5.02, 10.4, 0.7, 2.7, lights=1)
        q.merge(t, turned(deg))
        w.merge(g, M @ turned(deg))
    s.merge(q, M)
    roof(s, M @ turned(90), -5.2, 5.2, 6.6, 13.5, 7.0)
    # Both gate leaves stand open: a school that hides nothing.
    for sg in (-1, 1):
        brick(s, M, *sorted((sg * 4.15, sg * 3.95)), -4.6, -0.8, 0.1, 5.2, WOOD)


def oath_wall(s, w):
    """Every graduate's name. A bow of pale stone under two raised wings, a flame before it that never goes out."""
    cy, R, high = -8.0, 24.0, 5.6
    n = 7
    span = math.radians(74)
    for i in range(n):
        a = (i - (n - 1) / 2) * span / n
        half = R * math.tan(span / n / 2) + 0.03
        T = turned(-math.degrees(a), math.sin(a) * R, cy + math.cos(a) * R)
        tall = high + 1.1 * (1 - abs(i - 3) / 3)
        q = Soup()
        brick(q, I, -half, half, -0.6, 0.6, -2, tall, STONE)
        brick(q, I, -half - 0.05, half + 0.05, -0.95, 0.95, -2, 0.55, STONE_S)
        brick(q, I, -half - 0.08, half + 0.08, -0.85, 0.85, tall, tall + 0.4, PALE)
        for k in (-1, 1):
            t = Soup()
            hw, foot, spring, rise = half - 0.42, 0.95, tall - 2.1, 1.35
            moulding(t, 0, hw, foot, spring, rise, -0.6, 0.18, 0.1, PALE, 6)
            # The names: rows of small cut marks, no two alike.
            rnd = np.random.default_rng(100 + i * 2 + (k > 0))
            z = spring + 0.35
            while z > foot + 0.25 and not LITE:
                for c in (-1, 1):
                    x = c * hw / 2 - hw * 0.4
                    end = x + hw * rnd.uniform(0.45, 0.78)
                    while x < end:
                        l_ = rnd.uniform(0.09, 0.3)
                        quad(t, (x, -0.625, z), (x + l_, -0.625, z), (x + l_, -0.625, z + 0.085), (x, -0.625, z + 0.085), (*srgb(0x8B7A5E), 0.0) if rnd.random() > 0.06 else GOLD, (0, -1, 0))
                        x += l_ + 0.06
                z -= 0.23
            q.merge(t, turned(0 if k < 0 else 180))
        if i in (0, n - 1):
            spin(q, [(0.95, -2), (0.95, tall + 0.4), (1.15, tall + 0.6), (1.15, tall + 0.95), (0.3, tall + 1.5), (0.001, tall + 2.3)], 10, PALE, (math.copysign(half + 0.4, i - 3), 0, 0))
        s.merge(q, T)
    # Two wings rise over the middle, a sword between them, point down.
    top = high + 1.5
    y = cy + R
    from caldrath_statues import wing
    for sg in (-1, 1):
        q = Soup()
        wing(q, np.array([sg * 0.35, 0, top]), [np.array(p) * [sg, 1, 1] for p in ((1.3, 0, 4.0), (2.7, 0, 3.3), (3.6, 0, 2.1), (3.7, 0, 0.7))] + np.array([0, 0, top]), 10, 0.13, np.array([0, -1.0, 0]), 0.13)
        s.merge(q, turned(0, 0, y))
    M = turned(0, 0, y)
    brick(s, M, -0.13, 0.13, -0.09, 0.09, top - 0.2, top + 3.0, IVORY)
    brick(s, M, -0.75, 0.75, -0.13, 0.13, top + 3.0, top + 3.25, GOLD)
    brick(s, M, -0.09, 0.09, -0.09, 0.09, top + 3.25, top + 4.1, GOLD)


def flame():
    """The oath's flame before the wall: a piece of its own, for it burns by day too."""
    s, w = Soup(), Soup()
    at = (0, 0, 0)
    spin(s, [(1.3, -0.5), (1.3, 0.3), (0.5, 0.5), (0.36, 1.1), (1.0, 1.55), (1.05, 1.75), (0.85, 1.75), (0.8, 1.6), (0.01, 1.55)], 14, PALE, at)
    for dx, dy, h, r in ((0, 0, 1.7, 0.42), (0.28, 0.1, 1.0, 0.26), (-0.25, -0.12, 1.15, 0.28)):
        spin(w, [(0.001, 1.6), (r, 1.95), (r * 0.6, 1.7 + h * 0.6), (0.001, 1.65 + h)], 7, WARM, (dx, dy, 0))
    put("cd-oath", s)
    put("cd-oath-glass", w)


def yard(s):
    """What one trains with: posts to strike, racks of wooden swords, benches under the trees. Kerbs round both lawns."""
    for sg in (-1, 1):
        x0, x1 = sorted((sg * 5.2, sg * 26.6))
        for a, b, c, d in ((x0, x1, -17.2, -16.9), (x0, x1, 1.9, 2.2), (x0, x0 + 0.3, -17, 2), (x1 - 0.3, x1, -17, 2)):
            brick(s, I, a, b, c, d, -0.5, 0.22, PALE)
        for i in range(4):
            x, y = sg * 24.6, -14 + i * 4.4
            spin(s, [(0.22, -0.4), (0.2, 2.1)], 8, WOOD, (x, y, 0))
            spin(s, [(0.34, 0.9), (0.37, 1.3), (0.34, 1.75)], 9, (*srgb(0xC9AE7C), 0.0), (x, y, 0))
            brick(s, turned(0, x, y), -0.85, 0.85, -0.08, 0.08, 1.42, 1.58, WOOD)
            brick(s, turned(0, x - sg * 0.02, y), -0.16, 0.16, -0.16, 0.16, 2.0, 2.4, (*srgb(0xD9C08E), 0.0))
        T = turned(0, sg * 14, 3.6)
        for z in (0.45, 1.35):
            brick(s, T, -2.6, 2.6, -0.08, 0.08, z, z + 0.12, WOOD)
        for x in (-2.6, 0, 2.6):
            brick(s, T, x - 0.08, x + 0.08, -0.35, 0.35, 0, 1.6, WOOD)
        for i in range(11):
            x = -2.3 + i * 0.46
            brick(s, T, x - 0.04, x + 0.04, -0.17, -0.1, 0.15, 1.55, (*srgb(0xCFA66B), 0.0))
            brick(s, T, x - 0.15, x + 0.15, -0.19, -0.08, 1.2, 1.27, (*srgb(0x8F6238), 0.0))
        for y in (-18.4, -22.5):
            brick(s, turned(0, sg * 20, y), -1.3, 1.3, -0.25, 0.25, 0.4, 0.52, WOOD)
            for x in (-1, 1):
                brick(s, turned(0, sg * 20 + x, y), -0.09, 0.09, -0.2, 0.2, -0.2, 0.4, PALE)


def make():
    global LITE, lancet
    # Pine green is the school's own colour (the pupils wear it): its banners are not the realm's blue.
    blue, fine, cc.SLATE_P = cc.SLATE_P, lancet, PINE
    for tag in ("", "-lite"):
        LITE = bool(tag)
        lancet = far_lancet if LITE else fine
        s, w = Soup(), Soup()
        for part in (hall, clock_tower, wings, gatehouse, oath_wall):
            part(s, w)
        if not LITE:
            yard(s)
        put(f"cd-academy{tag}", s)
        put(f"cd-academy{tag}-glass", w)
    LITE, lancet, cc.SLATE_P = False, fine, blue
    flame()
