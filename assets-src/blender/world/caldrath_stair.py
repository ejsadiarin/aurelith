"""The people's stair up to Caldrath's castle (#265): called by caldrath_castle.py, in the castle's own frame.

The King's Road runs straight onto the landing, and the landing is the dragon's. So two thirds up people turn off it: past two
small dragons, up two flights on a viaduct of pointed arches, onto the hill's top beside the landing, and along a marked way to
the step at the gate. On the other side carriages arrive. `cd-wallstair` · `-lite`: from afar, and what one walks on (slopes
instead of steps) · `-glass`: its lanterns. `STAIR` in src/world/kingdom/plan.ts keeps the plants off it.
"""
import math

import numpy as np

import caldrath_stadium as cs
from caldrath_castle import FLOOR, GOLD, IVORY, PALE, STONE, STONE_S, WARM, brick, horn, moulding, put, quad, spin, tint, turned, wall
from kit import Soup

I = np.eye(4)
P0, P1 = np.array([14.0, -96.0]), np.array([26.0, -58.5])
LONG = float(np.linalg.norm(P1 - P0))
D = (P1 - P0) / LONG
M = turned(math.degrees(math.atan2(D[1], D[0])), *P0)
LOW = -13.2
# Along it: level, a flight, a rest, a flight, level.
CUTS = [(0.0, LOW), (2.0, LOW), (18.2, LOW / 2), (20.6, LOW / 2), (36.8, 0.05), (45.5, 0.05)]
W, OUT = 2.6, 3.1
level = lambda u: float(np.interp(u, [c[0] for c in CUTS], [c[1] for c in CUTS]))
ramp = lambda y: -(-y - 62) * 34 / 92 - 0.03


def skew(s, a, b, half, z0, z1, col, foot=None):
    """A bar from a to b (x, y, z), `half` wide to each side, between two heights over that line; its foot may lie level."""
    a, b = np.array(a, float), np.array(b, float)
    d = b[:2] - a[:2]
    n = np.array([-d[1], d[0]]) / max(np.linalg.norm(d), 1e-6)
    p = lambda e, sg, z: (*(e[:2] + n * sg * half), z)
    za, zb = (foot, foot) if foot is not None else (a[2] + z0, b[2] + z0)
    ta, tb = a[2] + z1, b[2] + z1
    for sg in (-1, 1):
        quad(s, p(a, sg, za), p(b, sg, zb), p(b, sg, tb), p(a, sg, ta), col, (*(n * sg), 0))
    quad(s, p(a, -1, ta), p(b, -1, tb), p(b, 1, tb), p(a, 1, ta), tint(col, 1.04), (0, 0, 1))
    e = d / max(np.linalg.norm(d), 1e-6)
    quad(s, p(a, -1, za), p(a, 1, za), p(a, 1, ta), p(a, -1, ta), col, (*-e, 0))
    quad(s, p(b, -1, zb), p(b, 1, zb), p(b, 1, tb), p(b, -1, tb), col, (*e, 0))


def fence(s, a, b, lite, foot=None, posts=(True, True)):
    """A balustrade on the line from a to b; with `foot` it stands on a wall down to there."""
    a, b = np.array(a, float), np.array(b, float)
    long = np.linalg.norm(b[:2] - a[:2])
    if foot is not None:
        skew(s, a, b, 0.42, 0, 0.12, STONE, foot)
    if lite:
        skew(s, a, b, 0.24, -0.1, 1.12, PALE)
        return
    skew(s, a, b, 0.4, -0.25, 0.2, PALE)
    skew(s, a, b, 0.43, -0.42, -0.25, GOLD)
    skew(s, a, b, 0.27, 0.94, 1.16, PALE)
    n = max(1, round(long / 0.62))
    for i in range(n):
        x, y, z = a + (b - a) * (i + 0.5) / n
        spin(s, [(0.17, z + 0.15), (0.1, z + 0.36), (0.19, z + 0.6), (0.1, z + 0.98)], 6, PALE, (x, y, 0))
    for p, there in zip((a, b), posts):
        if there:
            post(s, p)


def post(s, p):
    T = turned(math.degrees(math.atan2(D[1], D[0])), p[0], p[1], p[2])
    brick(s, T, -0.46, 0.46, -0.46, 0.46, -0.45, 1.36, STONE)
    brick(s, T, -0.56, 0.56, -0.56, 0.56, 1.36, 1.54, PALE)


def lantern(s, w, p):
    """On a post: a light in gold under a steep cap."""
    x, y, z = p[0], p[1], p[2] + 1.54
    spin(s, [(0.3, z), (0.34, z + 0.1), (0.12, z + 0.3), (0.1, z + 0.9), (0.2, z + 1.05), (0.24, z + 1.14)], 6, GOLD, (x, y, 0), smooth_=False)
    spin(w, [(0.18, z + 1.14), (0.27, z + 1.7)], 6, WARM, (x, y, 0), smooth_=False)
    spin(s, [(0.34, z + 1.68), (0.36, z + 1.74), (0.12, z + 2.02), (0.001, z + 2.4)], 6, GOLD, (x, y, 0), smooth_=False)


def at(u, side):
    x, y, _, _ = M @ np.array([u, side, 0, 1.0])
    return np.array([x, y, level(u)])


def stair(lite):
    s, w, q = Soup(), Soup(), Soup()
    # The steps; one walks on a slope through their middles.
    for (ua, za), (ub, zb) in zip(CUTS, CUTS[1:]):
        if za == zb or lite:
            quad(q, (ua, -OUT, za), (ub, -OUT, zb), (ub, OUT, zb), (ua, OUT, za), FLOOR if za == zb else (*FLOOR[:3], 0.0), (0, 0, 1))
            continue
        n = 40
        for i in range(n):
            u0, u1 = ua + (ub - ua) * i / n, ua + (ub - ua) * (i + 1) / n
            z0, z1 = za + (zb - za) * i / n, za + (zb - za) * (i + 1) / n
            c = tint((*FLOOR[:3], 0.0), 1.06 + 0.05 * ((i * 7) % 3 - 1))
            quad(q, (u0, -W, z0), (u0, W, z0), (u0, W, z1), (u0, -W, z1), tint(c, 0.8), (-1, 0, 0))
            quad(q, (u0, -W, z1), (u1, -W, z1), (u1, W, z1), (u0, W, z1), c, (0, 0, 1))
        for sg in (-1, 1):
            a, b = sorted((sg * W, sg * OUT))
            quad(q, (ua, a, za + 0.1), (ub, a, zb + 0.1), (ub, b, zb + 0.1), (ua, b, za + 0.1), PALE, (0, 0, 1))
    # What carries it: three pointed arches, taller toward the valley, and the solid end in the hill.
    foot, bay = -38.0, 11.6
    for k in range(3):
        u0, u1 = 2.0 + k * bay, 2.0 + (k + 1) * bay
        z = level(u0) - 0.3
        wall(q, u0, u1, foot, z, -OUT, OUT, [((u0 + u1) / 2, 4.1, foot, z - 6.4, 5.4)], STONE, n=4 if lite else 9)
        us = [u0] + [c[0] for c in CUTS if u0 < c[0] < u1] + [u1]
        for a, b in zip(us, us[1:]):
            for sg in (-1, 1):
                quad(q, (a, sg * OUT, z), (b, sg * OUT, z), (b, sg * OUT, level(b)), (a, sg * OUT, level(a)), STONE, (0, sg, 0))
        if not lite:
            for deg in (0, 180):
                t = Soup()
                m = (u0 + u1) / 2
                moulding(t, -m if deg else m, 4.1, foot, z - 6.4, 5.4, -OUT, 0.55, 0.2, PALE, 9)
                moulding(t, -m if deg else m, 4.65, foot, z - 6.4, 5.7, -OUT, 0.16, 0.24, GOLD, 9)
                q.merge(t, turned(deg))
            for sg in (-1, 1):
                a, b = sorted((sg * OUT, sg * (OUT + 0.8)))
                brick(q, I, u0 - 0.85, u0 + 0.85, a, b, foot, z - 2.6, STONE_S)
                quad(q, (u0 - 0.85, sg * (OUT + 0.8), z - 2.6), (u0 + 0.85, sg * (OUT + 0.8), z - 2.6), (u0 + 0.85, sg * OUT, z - 0.9), (u0 - 0.85, sg * OUT, z - 0.9), PALE, (0, sg * 0.8, 0.5))
    brick(q, I, -0.2, 2.0, -OUT, OUT, foot, LOW - 0.02, STONE)
    brick(q, I, 2.0 + 3 * bay, 41.5, -OUT, OUT, foot, -0.02, STONE)
    s.merge(q, M)
    for sg in (-1, 1):
        ends = [CUTS[0][0], *[c[0] for c in CUTS[1:5]], 40.0 if sg < 0 else 39.6]
        for i, (a, b) in enumerate(zip(ends, ends[1:])):
            n = 2 if i in (1, 3) else 1
            for j in range(n):
                fence(s, at(a + (b - a) * j / n, sg * (OUT - 0.3)), at(a + (b - a) * (j + 1) / n, sg * (OUT - 0.3)), lite, posts=(False, True))
        if not lite:
            for u in (ends[1], ends[3], ends[4]):
                lantern(s, w, at(u, sg * (OUT - 0.3)))
    foot_of(s, lite)
    top(s, lite)
    return s, w


def foot_of(s, lite):
    """Where one turns off the great way: a level place that leans over into the road's slope."""
    y0, y1, x0, x1 = -101.6, -94.8, 7.7, 10.4
    n = 4 if lite else 8
    for i in range(n):
        a, b = y0 + (y1 - y0) * i / n, y0 + (y1 - y0) * (i + 1) / n
        for ka, kb in ((0, 0.5), (0.5, 1)):
            f = lambda y, k: (x0 + (x1 - x0) * k, y, ramp(y) + (LOW - ramp(y)) * k * k * (3 - 2 * k))
            quad(s, f(a, ka), f(a, kb), f(b, kb), f(b, ka), FLOOR, (0, 0, 1))
    left, right = at(0, OUT), at(0, -OUT)
    v = [(x1, y0, LOW), (17.0, y0, LOW), (right[0], right[1], LOW), (left[0], left[1], LOW), (x1, y1, LOW)]
    s.add(np.array(v), [[0, 1, 2], [0, 2, 3], [0, 3, 4]], FLOOR, n=np.tile([0, 0, 1.0], (5, 1)))
    # Its walls down the hill, and a balustrade on them.
    deep = -40.0
    for a, b, nn in (((6.8, y0), (17.0, y0), (0, -1, 0)), ((17.0, y0), tuple(right[:2]), (1, 0, 0)), ((left[0], left[1]), (6.8, y1), (0, 1, 0))):
        low = lambda p: min(LOW, ramp(p[1])) if p[0] < 8 else LOW
        quad(s, (*a, deep), (*b, deep), (*b, low(b)), (*a, low(a)), STONE, nn)
    fence(s, (9.6, y0 + 0.3, LOW), (16.7, y0 + 0.3, LOW), lite, posts=(False, True))
    fence(s, (16.7, y0 + 0.3, LOW), (right[0] - 0.3, right[1] + 0.1, LOW), lite, posts=(False, False))
    fence(s, (left[0] + 0.3, left[1] - 0.1, LOW), (9.6, y1 - 0.3, LOW), lite, posts=(False, False))
    # Two dragons sit where one leaves the road.
    for x, y in ((8.9, y0 + 0.3), (8.9, y1 - 0.3)):
        z = ramp(y) - 0.2
        brick(s, turned(0, x, y), -0.95, 0.95, -0.95, 0.95, z - 1.5, z + 2.0, STONE)
        if not lite:
            brick(s, turned(0, x, y), -1.0, 1.0, -1.0, 1.0, z + 1.5, z + 1.62, GOLD)
            brick(s, turned(0, x, y), -1.12, 1.12, -1.12, 1.12, z + 2.0, z + 2.25, PALE)
        cs.drake(s, turned(-60, x, y, z + (2.0 if lite else 2.25)) @ np.diag([2.7, 2.7, 2.7, 1.0]), tint(IVORY, 0.9), 3 if lite else 7)


def top(s, lite):
    """On the hill: the bastion closed on both sides of the stair, and the way to the gate."""
    l, r = at(39.6, OUT - 0.3), at(40.0, -OUT + 0.3)
    fence(s, (16.9, -60.1, 0.0), (l[0], l[1], 0.0), lite, foot=-16.0, posts=(True, False))
    fence(s, (r[0], r[1], 0.0), (32.5, -53.2, 0.0), lite, foot=-16.0, posts=(False, True))
    # Where the great way meets the landing's edge a broad sill leads over it.
    line = ((-63.0, -0.36), (-62.0, 0.03), (-60.35, 0.32))
    for (ya, za), (yb, zb) in zip(line, line[1:]):
        quad(s, (-8.6, ya, za), (8.6, ya, za), (8.6, yb, zb), (-8.6, yb, zb), (*PALE[:3], 0.75), (0, -0.27, 1))
        for sg in (-1, 1):
            quad(s, (sg * 8.6, ya, -0.9), (sg * 8.6, yb, -0.9), (sg * 8.6, yb, zb), (sg * 8.6, ya, za), PALE, (sg, 0, 0))
    # Up onto the landing's end, right before the gate.
    for i, (x, z) in enumerate(((19.0, 0.12), (18.2, 0.24))):
        if not lite:
            brick(s, I, 16.5, x, -43.4 - i * -0.3, -38.0 - i * 0.3, -0.4, z + 0.02, PALE)
    quad(s, (16.4, -43.4, 0.31), (19.6, -43.4, -0.04), (19.6, -38.0, -0.04), (16.4, -38.0, 0.31), PALE, (0.1, 0, 1)) if lite else None
    if lite:
        return
    way = [at(45.4, 0)[:2], np.array([24.6, -48.0]), np.array([22.8, -42.9]), np.array([19.2, -40.7])]
    # Mitred: at a bend both pieces end on the same line.
    dirs = [(b - a) / np.linalg.norm(b - a) for a, b in zip(way, way[1:])]
    ends = []
    for i in range(len(way)):
        d = dirs[max(0, i - 1)] + dirs[min(i, len(dirs) - 1)]
        n = np.array([-d[1], d[0]]) / np.linalg.norm(d)
        k = dirs[min(i, len(dirs) - 1)]
        ends.append(n / (n @ np.array([-k[1], k[0]])))
    for (a, na), (b, nb) in zip(zip(way, ends), zip(way[1:], ends[1:])):
        for t0, t1, c, z in ((-1.5, 1.5, (*PALE[:3], 0.75), 0.07), (-1.72, -1.5, GOLD, 0.075), (1.5, 1.72, GOLD, 0.075)):
            quad(s, (*(a + na * t0), z), (*(b + nb * t0), z), (*(b + nb * t1), z), (*(a + na * t1), z), c, (0, 0, 1))
    # Claws of ivory with a golden chain: beyond them is the dragon's place.
    ys = np.linspace(-58.6, -44.6, 6)
    for i, y in enumerate(ys):
        spin(s, [(0.3, -0.1), (0.3, 0.2), (0.18, 0.3)], 8, GOLD, (17.5, y, 0))
        horn(s, (17.5, y, 0.25), (-1, 0), 1.25, 0.15, IVORY, bend=0.3, n=4)
        if i:
            a, b = ys[i - 1], y
            pts = [(17.4, a + (b - a) * t, 0.98 - 0.42 * math.sin(math.pi * t)) for t in np.linspace(0, 1, 7)]
            for p, e in zip(pts, pts[1:]):
                skew(s, p, e, 0.03, -0.03, 0.03, GOLD)


def make():
    for tag in ("", "-lite"):
        s, w = stair(bool(tag))
        put("cd-wallstair" + tag, s)
        if not tag:
            put("cd-wallstair-glass", w)
