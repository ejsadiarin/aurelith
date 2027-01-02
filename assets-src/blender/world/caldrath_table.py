"""What stands on Caldrath's tables and shelves (#296): mugs, plates, a roast, stew, cheese, bottles, casks; cups, pots, tarts;
flower pots and what grows in them; rugs.

Like `caldrath_fare.py` for eyes that stand over it; `caldrath_rooms.py` sets it down. Vertex alpha says what a thing is to the
room's material (`SURFACE`, roomLook.ts): besides fare's own there are ROASTED, CLAY and RUG here.
"""
import math

import numpy as np

import caldrath_bloom as bloom
import caldrath_goods as goods
from build import shade
from caldrath_fare import CLOTH, CRUST, GLAZE, TAU, rgb, skin
from caldrath_shops import GILT, IRON, at, extrude, raw_box, raw_spin, raw_stick, tube
from highbell import quad
from kit import Soup, srgb

GX, GY, GZ, METAL = 1 / 255, 2 / 255, 3 / 255, 4 / 255
RUG, ROASTED, CLAY = 11 / 255, 12 / 255, 13 / 255
OAK, HONEY, DARK, PALE = 0x6B4429, 0x94633A, 0x4B2E1E, 0xB98A58
PEWTER, IRONS = 0x8C95A4, 0x474A53


def col(h, a=0.0, k=1.0):
    return (*shade(srgb(h), k), a)


def turned(s, prof, sides, paint, a, m=None, wave=None):
    """A turned thing whose radius may go in and out by `wave(u, v)`; `paint(u, v)` or one colour."""
    n = len(prof) - 1

    def place(u, v):
        r, z = prof[round(v * n)][:2]
        r *= 1 + (wave(u, v) if wave else 0)
        return np.array([math.cos(u * TAU) * r, math.sin(u * TAU) * r, z])

    skin(s, n, sides, place, paint if callable(paint) else lambda u, v: np.array(paint[:3]), a, m)


def painted(s, prof, n, cols, a, m=None):
    """A turned thing in bands: each stretch of its line has a colour of its own, sharp against the next, its roundness unbroken."""
    p = np.array([q[:2] for q in prof], float)
    d = np.gradient(p, axis=0)
    out = np.stack([d[:, 1], -d[:, 0]], 1)
    out /= np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-9)
    t = np.arange(n) * TAU / n
    ring = lambda k: np.stack([np.cos(t) * p[k, 0], np.sin(t) * p[k, 0], np.full(n, p[k, 1])], 1)
    look = lambda k: np.stack([np.cos(t) * out[k, 0], np.sin(t) * out[k, 0], np.full(n, out[k, 1])], 1)
    i = np.arange(n)
    f = np.stack([i, (i + 1) % n, n + (i + 1) % n, n + i], 1)
    q = Soup()
    for k, c in enumerate(cols):
        q.add(np.concatenate([ring(k), ring(k + 1)]), f, (*np.clip(c, 0, 1), a), n=np.concatenate([look(k), look(k + 1)]))
    s.merge(q, m)


FAR = [False]


def sides(n):
    """How many sides a turned thing gets: fewer while `FAR`, for what stands on a shelf behind a counter."""
    return max(8, round(n * 0.66)) if FAR[0] else n


def shelved(build, *a, **k):
    """`build` as it is seen from across a counter."""
    FAR[0] = True
    try:
        build(*a, **k)
    finally:
        FAR[0] = False


def along(s, pts, r, n, c, m=None):
    """A tube through few points, without corners."""
    if FAR[0]:
        return tube(s, pts, r, 4, c, m)
    p = np.array(pts, float)
    r = np.full(len(p), r) if np.isscalar(r) else np.array(r, float)
    q = np.column_stack([p, r])
    q = np.vstack([2 * q[0] - q[1], q, 2 * q[-1] - q[-2]])
    out = [0.5 * (2 * b + (d - a) * t + (2 * a - 5 * b + 4 * d - e) * t * t + (3 * b - a - 3 * d + e) * t ** 3) for a, b, d, e in zip(q, q[1:], q[2:], q[3:]) for t in (0, 0.5)] + [q[-2]]
    tube(s, [x[:3] for x in out], [max(0.0015, x[3]) for x in out], n, c, m)


# ---------------------------------------------------------------- to drink from


def mug(s, x, y, z, deg=0.0, k=1.0, foam=True):
    """Staves of oak in two hoops, a bent handle, a thick lip; the head runs over on one side."""
    q = Soup()
    pale, dark = rgb(HONEY), rgb(OAK)
    wall = [(0.0545, 0), (0.0595, 0.045), (0.0575, 0.09), (0.0535, 0.126), (0.0485, 0.128), (0.0465, 0.1)]
    n = sides(16) // 2 * 2
    stave = lambda u, v: -0.028 if round(u * n) % 2 else 0.0
    turned(q, wall, n, lambda u, v: (dark if round(u * n) % 2 else pale * (0.9 + 0.2 * math.sin(u * 23))) * (1.15 if 0.6 < v < 0.9 else 1.0), GZ, None, stave)
    for z_, e in ((0.016, 0.0588), (0.097, 0.0575)):
        raw_spin(q, [(e + 0.001, z_ - 0.008), (e + 0.003, z_), (e + 0.001, z_ + 0.008)], n, col(IRONS, METAL))
    along(q, [(0.05, 0, 0.1), (0.082, 0, 0.108), (0.1, 0, 0.078), (0.09, 0, 0.038), (0.055, 0, 0.026)], [0.011, 0.0095, 0.0085, 0.0095, 0.011], 5, col(OAK, GZ))
    if foam:
        rnd = np.random.default_rng(int(abs(x * 91 + y * 53 + deg)) + 3)
        p = rnd.uniform(0, TAU, 3)
        lump = lambda u, v: 0.06 * math.sin(3 * u * TAU + p[0]) + 0.05 * math.sin(5 * u * TAU + p[1])
        turned(q, [(0.046, 0.108), (0.051, 0.129), (0.055, 0.137), (0.046, 0.15), (0.001, 0.155)], 11, lambda u, v: rgb(0xFFF1D8) * (0.86 + 0.14 * v + 0.05 * math.sin(7 * u * TAU + p[2])), 0.0, None, lump)
        # What ran over.
        raw_spin(q, [(0.001, -0.03), (0.007, -0.022), (0.009, 0.0), (0.001, 0.02)], 6, col(0xFFF1D8), (-0.0585, 0.008, 0.118))
    else:
        raw_spin(q, [(0.047, 0.03), (0.001, 0.03)], 8, col(DARK, GZ, 0.5))
    s.merge(q, at(x, y, z, deg, k))


def tankard(s, x, y, z, deg=0.0, k=1.0):
    """Turned pewter with a lid and a thumb rest."""
    q = Soup()
    raw_spin(q, [(0.056, 0), (0.058, 0.008), (0.05, 0.016), (0.0475, 0.03), (0.0475, 0.062), (0.0505, 0.066), (0.045, 0.118), (0.05, 0.128), (0.04, 0.142), (0.01, 0.152), (0.012, 0.166), (0.001, 0.172)], sides(14), col(PEWTER, METAL))
    along(q, [(0.044, 0, 0.114), (0.078, 0, 0.118), (0.09, 0, 0.075), (0.07, 0, 0.032), (0.047, 0, 0.03)], [0.007, 0.007, 0.0065, 0.006, 0.008], 6, col(PEWTER, METAL))
    along(q, [(0.046, 0, 0.132), (0.062, 0, 0.14), (0.068, 0, 0.16)], [0.006, 0.006, 0.008], 5, col(PEWTER, METAL))
    s.merge(q, at(x, y, z, deg, k))


def jug(s, x, y, z, deg=0.0, k=1.0, c=0x8A6A4A, glaze=0x4A5F7A):
    """Stoneware: bare clay below, above it the glaze that ran down and stopped; a pinched lip, a strap of a handle."""
    q = Soup()
    prof = [(0.05, 0), (0.054, 0.006), (0.07, 0.05), (0.078, 0.095), (0.07, 0.14), (0.046, 0.175), (0.038, 0.195), (0.04, 0.218), (0.046, 0.23), (0.04, 0.23), (0.034, 0.21)]
    pinch = lambda u, v: 0.4 * max(0.0, math.cos(u * TAU)) ** 8 if v > 0.75 else 0
    bare, coat = [p for p in prof[:4]], prof[2:]
    n = sides(16)
    turned(q, bare, n, rgb(c), CLAY)
    run = lambda u: 0.012 * math.sin(u * TAU * 4) + 0.01 * math.sin(u * TAU * 7 + 2)

    def over(u, v):
        i = round(v * (len(coat) - 1))
        r, h = coat[i]
        r *= 1 + (pinch(u, 1) if i >= len(coat) - 4 else 0)
        return np.array([math.cos(u * TAU) * (r + 0.002), math.sin(u * TAU) * (r + 0.002), h + (run(u) - 0.01 if i == 0 else 0)])

    skin(q, len(coat) - 1, n, over, lambda u, v: rgb(glaze) * (0.6 + 0.5 * v if v < 0.3 else 1.0), GLAZE)
    along(q, [(-0.038, 0, 0.212), (-0.085, 0, 0.2), (-0.1, 0, 0.14), (-0.074, 0, 0.09)], [0.009, 0.009, 0.0085, 0.01], 6, col(glaze, GLAZE, 0.9))
    s.merge(q, at(x, y, z, deg, k))


GLASS = (((0.04, 0), (0.0455, 0.004), (0.046, 0.15), (0.041, 0.178), (0.02, 0.212), (0.0155, 0.23), (0.0155, 0.276), (0.0195, 0.28), (0.0195, 0.292), (0.0145, 0.294)),
         ((0.055, 0), (0.066, 0.01), (0.077, 0.06), (0.07, 0.11), (0.042, 0.155), (0.02, 0.182), (0.0165, 0.24), (0.021, 0.244), (0.021, 0.254), (0.016, 0.256)),
         ((0.046, 0), (0.051, 0.006), (0.051, 0.118), (0.044, 0.142), (0.028, 0.155), (0.028, 0.18), (0.033, 0.184), (0.033, 0.194), (0.028, 0.196)))


def bottle(s, x, y, z, c=0x3E6B4A, k=1.0, kind=0, label=True):
    """Blown glass, darkest where the drink stands in it and bright at the shoulder; a cork, wax run down from it, a label put on askew."""
    kind %= 3
    prof, q = GLASS[kind], Soup()
    n = len(prof) - 1
    full = {0: 3, 1: 3, 2: 3}[kind]
    turned(q, prof, sides(12), lambda u, v: rgb(c) * (0.5 if v * n < full + 0.5 else 1.3 if v * n < full + 1.5 else 0.95) * (1 + 0.16 * math.cos(u * TAU * 2 + x * 9)), GLAZE)
    r, top = prof[-1]
    raw_spin(q, [(r, top - 0.004), (r * 0.94, top + 0.016), (0.001, top + 0.017)], 8, col(0xB98A58, CRUST))
    if label and kind != 1:
        z0, z1, rr = (0.045, 0.118, 0.0468) if kind == 0 else (0.03, 0.095, 0.0518)
        f = lambda u, v: np.array([math.cos((u - 0.5) * 2.0 - math.pi / 2) * rr, math.sin((u - 0.5) * 2.0 - math.pi / 2) * rr, z0 + (z1 - z0) * v + 0.006 * (u - 0.5)])
        skin(q, 3, 4, f, lambda u, v: rgb(0xE8D8B0) * (0.55 if 0.25 < v < 0.45 and 0.1 < u < 0.9 else 1.0), 0.0, None, False)
    elif kind == 0 or k > 1:
        raw_spin(q, [(r * 1.2, top - 0.02), (r * 1.34, top - 0.004), (r * 1.2, top + 0.014), (0.001, top + 0.02)], 8, col(0x8E2430, GLAZE))
    s.merge(q, at(x, y, z, x * 31 % 50 - 25, k))


# ---------------------------------------------------------------- to eat from


def plate(s, x, y, z, k=1.0, c=0xD9CDB6):
    """Fired clay under a pale glaze, a brown line at its rim; not one of them quite round."""
    a, b = rgb(c), rgb(0x8A5A34)
    prof = [(0.074, 0), (0.108, 0.012), (0.138, 0.024), (0.1315, 0.0255), (0.124, 0.0225), (0.106, 0.0165), (0.086, 0.009), (0.001, 0.008)]
    painted(s, [(r * k, h * k) for r, h in prof], 17, (a * 0.8, a * 0.8, b, b * 1.2, a, a * 0.94, a), GLAZE, at(x, y, z, x * 77 % 360) @ np.diag([1.012, 0.99, 1, 1]))


def board(q, x0, x1, y0, y1, h=0.026, grip=0.0):
    """Two planks of beech in one, a groove for the juice, its edges worn; `grip` metres of a handle at its end (+x)."""
    m = (y0 + y1) / 2
    raw_box(q, x0, x1, y0, m - 0.0008, 0, h, col(PALE, GX, 0.94), 0.008)
    raw_box(q, x0, x1, m + 0.0008, y1, 0, h, col(PALE, GX), 0.008)
    e = 0.022
    for a, b in (((x0 + e, y0 + e), (x1 - e, y0 + e)), ((x0 + e, y1 - e), (x1 - e, y1 - e)), ((x0 + e, y0 + e), (x0 + e, y1 - e)), ((x1 - e, y0 + e), (x1 - e, y1 - e))):
        w = 0.004
        quad(q, (min(a[0], b[0]) - w, min(a[1], b[1]) - w, h + 0.0012), (max(a[0], b[0]) + w, min(a[1], b[1]) - w, h + 0.0012), (max(a[0], b[0]) + w, max(a[1], b[1]) + w, h + 0.0012), (min(a[0], b[0]) - w, max(a[1], b[1]) + w, h + 0.0012), col(DARK, GX if a[1] == b[1] else GY), (0, 0, 1))
    if grip:
        raw_box(q, x1, x1 + grip, m - 0.025, m + 0.025, 0.003, h - 0.003, col(PALE, GX), 0.006)


def knife(q, x, y, z, deg, long=0.2):
    k = Soup()
    v = np.array([(0, -0.011, 0.002), (0, 0.011, 0.002), (long * 0.8, 0.011, 0.002), (long, -0.006, 0.002), (long * 0.8, -0.011, 0.002)])
    k.add(v, [[0, 4, 3], [0, 3, 2], [0, 2, 1]], col(0xD6DDE5, METAL), n=np.tile([0, 0, 1.0], (5, 1)))
    raw_box(k, -0.1, 0.0, -0.009, 0.009, -0.002, 0.011, col(DARK, GX), 0)
    for i in range(3):
        raw_spin(k, [(0.003, 0.011), (0.001, 0.0125)], 5, GILT, (-0.08 + 0.03 * i, 0, 0))
    q.merge(k, at(x, y, z, deg))


def sprig(q, x, y, z, deg, long=0.11, c=0x5E7A42):
    """Rosemary: needles in pairs up a twig."""
    k = Soup()
    raw_stick(k, (0, 0, 0.003), (long, 0, 0.012), 0.003, 0.003, col(0x6B4E2E, CRUST))
    for i in range(9):
        u = (i + 1) / 10
        for sg in (-1, 1):
            p = np.array([long * u, 0, 0.004 + 0.008 * u])
            e = p + np.array([0.014, sg * 0.02 * (1 - 0.5 * u), 0.008])
            k.add(np.array([p, p + (0.007, sg * 0.003, 0.001), e]), [[0, 1, 2]], col(c, 0.0, 0.85 + 0.35 * (i % 2)), n=np.tile([0, 0, 1.0], (3, 1)))
    q.merge(k, at(x, y, z, deg))


def meat(q, u0=0.0, seed=1):
    """A joint that lies along x: browned all round, its fat scored in lozenges that opened in the heat, string drawn in round it, cut open at -x."""
    rnd = np.random.default_rng(seed)
    p = rnd.uniform(0, TAU, 5)
    brown, dark, fat = rgb(0x9A4E22), rgb(0x54230F), rgb(0xD08A45)
    X = (-0.17, -0.166, -0.13, -0.075, -0.01, 0.055, 0.11, 0.155, 0.19, 0.22)
    R = (0.104, 0.116, 0.131, 0.139, 0.138, 0.128, 0.106, 0.075, 0.044, 0.026)
    n = len(X) - 1
    fine = lambda v: (np.interp(v * n, range(n + 1), X), np.interp(v * n, range(n + 1), R))
    ties = (-0.1, -0.035, 0.03, 0.09)
    score = lambda u, x: max(abs(math.sin(u * 21 + x * 34)), 0) ** 0.35 * max(abs(math.sin(u * 21 - x * 34)), 0) ** 0.35

    def place(u, v):
        x, r = fine(v)
        up = math.sin(u * TAU)
        r *= 1 + 0.05 * math.sin(2 * u * TAU + p[0]) + 0.03 * math.sin(3 * u * TAU + 9 * x + p[1]) + 0.022 * (score(u, x) - 0.6) * (up > -0.2)
        r *= 1 - 0.07 * max(math.exp(-(((x - t) / 0.011) ** 2)) for t in ties)
        return np.array([x, math.cos(u * TAU) * r * 1.04, max(up * r * 0.92, -0.088) + 0.088])

    def paint(u, v):
        x, _ = fine(v)
        up = 0.5 + 0.5 * math.sin(u * TAU)
        t = score(u, x)
        c = dark + (brown - dark) * min(1, 0.25 + 1.1 * t)
        return (c + (fat - c) * 0.55 * up * max(0, t - 0.62) * 2.2) * (0.72 + 0.34 * up)

    skin(q, 21, 26, place, paint, ROASTED)
    for t in ties:
        v = np.interp(t, X, np.arange(n + 1)) / n
        tube(q, [place(i / 14, v) * (1, 1.014, 1) + (0, 0, 0.002 if i < 7 else -0.001) for i in range(15)], 0.0034, 3, col(0xE2CDA0, CLOTH))
    # Where the knife went through: rosy in the middle, grey to the rim, a seam of fat, the bone.
    face(q, -0.1705, [place(i / 26, 0) for i in range(26)])
    turned(q, [(0.02, 0.2), (0.015, 0.28), (0.026, 0.32), (0.022, 0.346), (0.001, 0.34)], 9, lambda u, v: rgb(0xF1E2C2) * (0.72 if v < 0.15 else 1.0), GLAZE, np.array([[0, 0, 1, 0], [0, 1, 0, 0], [-1, 0, 0, 0.088], [0, 0, 0, 1.0]]), lambda u, v: 0.14 * math.cos(2 * u * TAU) * v)


def face(q, x, ring, sg=-1, m=None):
    """A cut through the joint: `ring` its rim."""
    r = np.array(ring, float)
    mid = r.mean(0)
    n = len(r)
    tones = ((1.0, 0x5E2A12), (0.94, 0x8E5232), (0.74, 0xA8694C), (0.45, 0xB8705E), (0.2, 0xBE786A))
    v, c = [], []
    for k, t in tones:
        for i, p in enumerate(r):
            e = mid + (p - mid) * k
            v.append((x, e[1], e[2]))
            c.append((*(rgb(t) * (1 + 0.08 * math.sin(i * 2.1 + k * 9))), ROASTED))
    f = [[j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i] for j in range(len(tones) - 1) for i in range(n)]
    k = Soup()
    k.add(np.array(v), f, np.array(c), n=np.tile([float(sg), 0, 0], (len(v), 1)))
    b = (x + sg * 0.0015, mid[1] + 0.008, mid[2] - 0.004)
    k.add(np.array([b, *[(b[0], b[1] + math.cos(i * TAU / 10) * 0.024, b[2] + math.sin(i * TAU / 10) * 0.021) for i in range(10)]]), [[0, 1 + i, 1 + (i + 1) % 10] for i in range(10)], np.array([col(0xB4705A, ROASTED)] + [col(0xF1E2C2, GLAZE)] * 10), n=np.tile([float(sg), 0, 0], (11, 1)))
    q.merge(k, m)


def slice_(q, x, y, z, deg, k=1.0):
    """A slice of the joint, lying: rosy, its rim brown."""
    e = Soup()
    ring = [(0, math.cos(t) * 0.1 * (1 + 0.06 * math.sin(3 * t)), math.sin(t) * 0.085) for t in np.linspace(0, TAU, 15, endpoint=False)]
    face(e, 0.011, ring, 1)
    for (_, a, b), (_, c, d) in zip(ring, ring[1:] + ring[:1]):
        quad(e, (0, a, b), (0, c, d), (0.011, c, d), (0.011, a, b), col(0x6A2E14, ROASTED), (0, a, b))
    lay = np.array([[0, 0, -1, 0], [0, 1, 0, 0], [1, 0, 0, 0], [0, 0, 0, 1.0]])
    q.merge(e, at(x, y, z, deg, k) @ lay)


def potato(q, x, y, z, r, seed):
    """Roasted in its skin: gold, with brown where it lay on the iron."""
    rnd = np.random.default_rng(seed)
    p = rnd.uniform(0, TAU, 3)
    f = lambda u, v: np.array([math.cos(u * TAU) * 1.25, math.sin(u * TAU), 0]) * r * math.sin(math.pi * v) ** 0.8 * (1 + 0.1 * math.sin(2 * u * TAU + p[0])) + np.array([0, 0, r * 0.82 * (1 - math.cos(math.pi * v))])
    skin(q, 5, 7, f, lambda u, v: rgb(0xD9A04A) * (0.62 + 0.5 * v) * (1 + 0.16 * math.sin(3 * u * TAU + 5 * v + p[1])), ROASTED, at(x, y, z, p[2] * 57))


def roast(s, x, y, z, deg=0.0, k=1.0):
    """The great roast, carved at one end: slices before it, potatoes and onions from the same pan, rosemary, the knife."""
    q = Soup()
    board(q, -0.4, 0.36, -0.2, 0.2, 0.028, 0.1)
    j = Soup()
    meat(j, seed=int(abs(deg)))
    q.merge(j, at(0.03, 0.02, 0.029))
    slice_(q, -0.24, -0.01, 0.032, 12, 0.96)
    slice_(q, -0.285, 0.01, 0.046, -14, 0.9)
    for i, (px, py, r) in enumerate(((-0.1, -0.155, 0.03), (-0.03, -0.165, 0.026), (0.05, -0.15, 0.031), (0.13, -0.135, 0.027), (0.02, 0.172, 0.028), (0.1, 0.165, 0.031), (0.19, 0.13, 0.026), (-0.07, 0.17, 0.027))):
        potato(q, px, py, 0.028, r, i + 5)
    for i, (px, py) in enumerate(((0.19, -0.1), (-0.13, 0.155), (0.0, -0.12))):
        # Half an onion, its rings dark at the edges.
        raw_spin(q, [(0.018, 0), (0.03, 0.01), (0.031, 0.02, rgb(0x8A4A20)), (0.023, 0.0205, rgb(0xE9C98A)), (0.018, 0.02, rgb(0x9A6230)), (0.012, 0.021, rgb(0xF0DCA8)), (0.001, 0.021, rgb(0xB88448))], 10, col(0xB4703A, GLAZE), (px, py, 0.028))
    for i, (px, py, d) in enumerate(((0.16, -0.17, 20), (-0.17, 0.12, 150), (0.24, 0.05, 70), (-0.15, -0.16, -160))):
        sprig(q, px, py, 0.03, d)
    sprig(q, -0.03, 0.0, 0.248, 25, 0.13)
    sprig(q, 0.0, 0.03, 0.246, -20, 0.12)
    knife(q, -0.21, -0.165, 0.032, 168, 0.17)
    s.merge(q, at(x, y, z, deg, k))


def stew(s, x, y, z, k=1.0, seed=0):
    """A turned bowl, thick brown stew with what swims in it, a spoon."""
    rnd = np.random.default_rng(seed + 40)
    q = Soup()
    raw_spin(q, [(0.045, 0), (0.05, 0.006), (0.078, 0.028), (0.099, 0.064), (0.093, 0.067), (0.086, 0.052)], 16, col(0x85573A, GX))
    turned(q, [(0.0875, 0.053), (0.045, 0.057), (0.001, 0.0575)], 12, lambda u, v: rgb(0x8E4A1E) * (0.8 + 0.3 * v + 0.14 * math.sin(4 * u * TAU + v * 7)), GLAZE)
    for i in range(8):
        a, r = i * 2.4, 0.068 * math.sqrt((i + 0.6) / 8)
        px, py, e = math.cos(a) * r, math.sin(a) * r, rnd.uniform(0.011, 0.016)
        kind = i % 4
        if kind == 1:
            raw_spin(q, [(e, 0), (e, 0.006), (0.001, 0.0075)], 8, col(0xE2792A, GLAZE), (px, py, 0.055))
        elif kind == 3:
            for j in range(3):
                raw_spin(q, [(0.0062, 0.0), (0.001, 0.006)], 5, col(0x7FA23E, GLAZE), (px + 0.011 * math.cos(j * 2.1), py + 0.011 * math.sin(j * 2.1), 0.059))
        else:
            raw_box(q, px - e, px + e, py - e * 0.8, py + e * 0.8, 0.05, 0.065 + 0.004 * (i % 2), col((0x7A3A1C, 0, 0xE6C274)[kind], ROASTED), 0)
    along(q, [(0.02, 0.0, 0.062), (0.06, 0.01, 0.075), (0.15, 0.03, 0.1)], [0.006, 0.0045, 0.006], 5, col(PALE, GX))
    s.merge(q, at(x, y, z, seed * 67, k))


def cheese(s, x, y, z, k=1.0, c=0xDDAA44, deg=25):
    """A wheel ripened in its cellar: a rind with the cloth's print, a wedge cut out of it and lying beside; holes within."""
    R, H, n, gap = 0.135, 0.085, 26, 4
    rind, flesh = rgb(c) * 0.78, rgb(0xF4D888)
    prof = ((0.93, 0), (1, 0.1), (1.015, 0.5), (1, 0.9), (0.93, 1), (0.5, 1.01), (0.0, 1.012))

    def part(q, i0, i1):
        m = len(prof)
        a = np.arange(i0, i1 + 1) * TAU / n
        v = np.array([(math.cos(t) * r * R, math.sin(t) * r * R, h * H) for r, h in prof for t in a])
        w = len(a)
        nn = np.array([(math.cos(t) * max(0, 1 - (h > 0.95)), math.sin(t) * max(0, 1 - (h > 0.95)), -0.6 if h < 0.05 else 0.7 if j == 4 else 1.0 if h > 1 else 0.0) for j, (r, h) in enumerate(prof) for t in a])
        nn /= np.linalg.norm(nn, axis=1, keepdims=True)
        cc = np.array([(*(rind * (0.84 + 0.2 * (i % 2) * (r > 0.9) + 0.14 * (h > 0.95))), CRUST) for r, h in prof for i in range(w)])
        q.add(v, [[j * w + i, j * w + i + 1, (j + 1) * w + i + 1, (j + 1) * w + i] for j in range(m - 1) for i in range(w - 1)], cc, n=nn)
        for t, sg in ((a[0], -1), (a[-1], 1)):
            d, o = np.array([math.cos(t), math.sin(t), 0]), np.array([-math.sin(t), math.cos(t), 0]) * sg
            pts = [d * 0, *[d * r * R + (0, 0, h * H) for r, h in prof]]
            q.add(np.array(pts), [[0, i, i + 1] for i in range(1, len(prof))], np.array([(*flesh, GLAZE)] + [(*(flesh * 0.88), GLAZE)] * len(prof)), n=np.tile(o, (len(pts), 1)))
            # The paler line under the rind, and holes.
            for u, h, e in ((0.28, 0.55, 0.011), (0.52, 0.3, 0.008), (0.62, 0.7, 0.013), (0.8, 0.42, 0.007), (0.42, 0.8, 0.006)):
                mid = d * R * u + (0, 0, h * H) + o * 0.0009
                ring = [mid + d * math.cos(b) * e + np.array([0, 0, math.sin(b) * e * 0.85]) for b in np.linspace(0, TAU, 8, endpoint=False)]
                q.add(np.array([mid, *ring]), [[0, 1 + i, 1 + (i + 1) % 8] for i in range(8)], np.array([col(0xA87428)] + [col(0xD9AE56)] * 8), n=np.tile(o + d * 0.3, (9, 1)))

    q = Soup()
    part(q, gap, n)
    w = Soup()
    part(w, 0, gap)
    q.merge(w, at(0.085, -0.055, 0, -38))
    s.merge(q, at(x, y, z, deg, k))


def wedge(s, x, y, z, k=1.0, deg=0.0):
    """Cheese on a plate: a thick piece and a few crumbs of it."""
    q = Soup()
    flesh = col(0xF2D27C, GLAZE)
    extrude(q, [(0, 0), (0.1, 0), (0.095, 0.055), (0.002, 0.05)], np.eye(4), 0.05, flesh, (*shade(flesh[:3], 0.9), GLAZE))
    quad(q, (0.1, -0.0255, 0), (0.1, 0.0255, 0), (0.0952, 0.0255, 0.0552), (0.0952, -0.0255, 0.0552), col(0xA8762E, CRUST), (1, 0, 0.1))
    for u, h, e in ((0.03, 0.03, 0.008), (0.06, 0.018, 0.006), (0.075, 0.04, 0.009)):
        q.add(np.array([(u, -0.0256, h), *[(u + math.cos(b) * e, -0.0256, h + math.sin(b) * e) for b in np.linspace(0, TAU, 8, endpoint=False)]]), [[0, 1 + i, 1 + (i + 1) % 8] for i in range(8)], np.array([col(0xA87428)] + [col(0xD9AE56)] * 8), n=np.tile([0.2, -1.0, 0], (9, 1)))
    for i in range(4):
        e = 0.005
        raw_box(q, -0.02 - 0.012 * i, -0.02 - 0.012 * i + e, 0.02 * math.sin(i * 2), 0.02 * math.sin(i * 2) + e, 0, e, flesh, 0)
    s.merge(q, at(x, y, z, deg, k))


def fruit(s, x, y, z, k=1.0, seed=0):
    """A turned bowl full of apples and pears, grapes over its rim."""
    rnd = np.random.default_rng(seed)
    q = Soup()
    raw_spin(q, [(0.07, 0), (0.075, 0.01), (0.05, 0.022), (0.1, 0.045), (0.145, 0.082), (0.15, 0.092), (0.142, 0.093), (0.1, 0.06), (0.001, 0.05)], 22, col(0x6E452B, GX))
    f = Soup()
    for i, (px, py, pz) in enumerate(((0.07, 0.02, 0.105), (-0.03, 0.075, 0.105), (-0.07, -0.02, 0.105), (0.02, -0.07, 0.105), (0.0, 0.01, 0.155))):
        if i == 2:
            goods.pear(f, goods.pose(px, py, pz, 1.0, 1.1, 0.4), rnd)
        else:
            goods.apple(f, goods.pose(px, py, pz, i * 2.0, 0.25, 0.2 * (i % 2)), rnd, i == 3)
    goods.grapes(f, goods.pose(0.095, -0.075, 0.105, 0.6, -0.9, 0.35), rnd)
    f.c = [np.concatenate([c[:, :3], np.full((len(c), 1), GLAZE, np.float32)], 1) for c in f.c]
    q.merge(f)
    s.merge(q, at(x, y, z, seed * 50, k))


def bread(s, x, y, z, deg=0.0, k=1.0):
    """Half a loaf on its board, two slices cut, crumbs."""
    q = Soup()
    board(q, -0.2, 0.2, -0.1, 0.1, 0.022)
    crust, crumb = rgb(0xB0702E), rgb(0xF2DDB0)
    line = [(math.cos(t) * 0.062, max(-0.03, math.sin(t) * 0.05) + 0.03 + 0.012 * max(0, math.sin(t))) for t in np.linspace(0, TAU, 16, endpoint=False)]

    def cut(x0, x1, m):
        e = Soup()
        n = len(line)
        k = [1.0, 1.0] if x1 - x0 < 0.05 else [1.0, 1.04, 1.0, 0.8, 0.4]
        xs = np.linspace(x0, x1, len(k))
        v = [(a, b * r, (c - 0.02) * (r if c > 0.02 else 1) + 0.02) for a, r in zip(xs, k) for b, c in line]
        v = np.array(v)
        nn = np.array([(0.5 * (i // n > 2), b, c - 0.03) for i, (_, b, c) in enumerate(v)])
        nn /= np.linalg.norm(nn, axis=1, keepdims=True)
        e.add(v, [[j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i] for j in range(len(k) - 1) for i in range(n)], np.array([(*(crust * (0.7 + 0.55 * min(1, c / 0.09))), CRUST) for _, _, c in v]), n=nn)
        for a, sg in ((x0, -1.0), *(((x1, 1.0),) if len(k) == 2 else ())):
            p = [(a, 0, 0.036), *[(a, b * 0.9, (c - 0.036) * 0.88 + 0.036) for b, c in line], *[(a, b, c) for b, c in line]]
            cc = np.array([(*crumb, 0.0)] + [(*(crumb * (0.96 + 0.05 * math.sin(i * 3))), 0.0) for i in range(n)] + [(*crust, CRUST)] * n)
            e.add(np.array(p), [[0, 1 + i, 1 + (i + 1) % n] for i in range(n)], cc[: len(p)], n=np.tile([sg, 0, 0], (len(p), 1)))
            e.add(np.array(p[1:]), [[i, (i + 1) % n, n + (i + 1) % n, n + i] for i in range(n)], cc[1:], n=np.tile([sg, 0, 0], (len(p) - 1, 1)))
        q.merge(e, m)

    cut(0.0, 0.17, at(0, 0, 0.022, 4))
    for i in range(2):
        a = 1.15 + 0.18 * i
        tip = np.array([[math.cos(a), 0, -math.sin(a), 0], [0, 1, 0, 0], [math.sin(a), 0, math.cos(a), 0], [0, 0, 0, 1.0]])
        cut(0, 0.014, at(-0.03 - 0.045 * i, 0.004 * i, 0.024, 3 - 9 * i) @ tip)
    for i in range(7):
        raw_box(q, -0.16 + 0.025 * i, -0.156 + 0.025 * i, -0.08 + 0.008 * (i * 3 % 5), -0.076 + 0.008 * (i * 3 % 5), 0.022, 0.026, (*crumb, 0.0), 0)
    knife(q, 0.12, 0.085, 0.026, 176, 0.19)
    s.merge(q, at(x, y, z, deg, k))


# ---------------------------------------------------------------- casks


def head(q, r, y, c=HONEY, n=6):
    """A cask's head of boards at depth y, looking to -y, its rim the chime."""
    w = 2 * r / n
    for i in range(n):
        a, b = -r + i * w + 0.0015, -r + (i + 1) * w - 0.0015
        cut = lambda x: math.sqrt(max(0.0, r * r - x * x))
        xs = np.linspace(a, b, 3)
        p = [(x, y, -cut(x)) for x in xs] + [(x, y, cut(x)) for x in xs[::-1]]
        q.add(np.array(p), [[0, 1, 4, 5], [1, 2, 3, 4]], col(c, GZ, 0.78 + 0.12 * (i * 5 % 4)), n=np.tile([0, -1.0, 0], (6, 1)))


def barrel(q, r, long, m, sides=20, belly=0.18, c=HONEY):
    """Staves that swell to the middle, in the barrel's own z; hoops of iron, riveted where they close."""
    k = lambda t: 1 - belly + belly * math.sin(math.pi * t)
    ts = (0.0, 0.13, 0.32, 0.5, 0.68, 0.87, 1.0)
    e = Soup()
    prof = [(r * k(0) * 0.9, 0.035), (r * k(0) * 0.93, 0.0), *[(r * k(t), long * t) for t in ts[1:-1]], (r * k(1) * 0.93, long), (r * k(1) * 0.9, long - 0.035)]
    tone = np.random.default_rng(round(long * 100)).uniform(0.78, 1.12, sides)
    turned(e, prof, sides, lambda u, v: rgb(c) * tone[round(u * sides) % sides], GZ, None, lambda u, v: -0.022 if round(u * sides) % 2 else 0.0)
    for t in (0.06, 0.24, 0.76, 0.94):
        h = 0.03 if t in (0.06, 0.94) else 0.024
        a, b = r * k(t - h / long / 2), r * k(t + h / long / 2)
        raw_spin(e, [(a + 0.002, long * t - h * 0.55), (a * 0.5 + b * 0.5 + 0.011, long * t), (b + 0.002, long * t + h * 0.55)], sides, col(IRONS, METAL))
        for g in (-1.35, -1.25):
            raw_spin(e, [(0.001, -0.008), (0.009, 0), (0.001, 0.008)], 4, col(0x6C7686, METAL), (math.cos(g) * (r * k(t) + 0.009), math.sin(g) * (r * k(t) + 0.009), long * t))
    q.merge(e, m)


LAID = np.array([[1, 0, 0, 0], [0, 0, 1, 0], [0, -1, 0, 0], [0, 0, 0, 1.0]])


def lying(s, x, y, z, r=0.42, long=0.95, deg=0.0, tap=True):
    """A cask on its side, its head to -y: boards, a brand burnt into them, a turned tap of brass, a drop of what it holds."""
    q = Soup()
    b = Soup()
    barrel(b, r, long, np.eye(4), 12 if FAR[0] else 20 if r > 0.3 else 16)
    # Its grain runs along y now.
    b.c = [np.concatenate([c[:, :3], np.where(np.abs(c[:, 3:] - GZ) < 1e-4, GY, c[:, 3:])], 1) for c in b.c]
    q.merge(b, LAID)
    hr = r * 0.74
    head(q, hr, 0.03)
    raw_box(q, -hr * 0.97, hr * 0.97, 0.014, 0.03, r * 0.16, r * 0.34, col(OAK, GX), 0)
    for i in range(3):
        a = np.linspace(0, TAU, 13)
        if i < 2:
            tube(q, [(math.cos(t) * r * (0.2 - 0.045 * i), 0.0285, r * 0.52 + math.sin(t) * r * (0.13 - 0.035 * i)) for t in a], 0.0028, 3, col(DARK, GX, 0.5))
    if tap:
        t = Soup()
        raw_spin(t, [(0.03, 0), (0.033, 0.01), (0.019, 0.018), (0.016, 0.07), (0.024, 0.078), (0.024, 0.1), (0.015, 0.108), (0.013, 0.13), (0.001, 0.134)], 10, GILT)
        q.merge(t, np.array([[1, 0, 0, 0], [0, 0, -1, 0.03], [0, 1, 0, -r * 0.42], [0, 0, 0, 1.0]]))
        zz = -r * 0.42
        along(q, [(0, -0.058, zz), (0, -0.095, zz - 0.006), (0, -0.108, zz - 0.045)], [0.011, 0.011, 0.012], 8, GILT)
        raw_spin(q, [(0.009, 0.018), (0.009, 0.05), (0.012, 0.055)], 8, GILT, (0, -0.06, zz))
        along(q, [(-0.034, -0.06, zz + 0.06), (0, -0.06, zz + 0.056), (0.034, -0.06, zz + 0.06)], [0.009, 0.006, 0.009], 6, GILT)
    s.merge(q, at(x, y, z, deg))


def standing(s, x, y, z, k=1.0, deg=0.0, c=HONEY):
    q = Soup()
    barrel(q, 0.355, 0.84, np.eye(4), 20, 0.22, c)
    h = Soup()
    head(h, 0.25, 0, c)
    h.c = [np.concatenate([k_[:, :3], np.full((len(k_), 1), GY, np.float32)], 1) for k_ in h.c]
    q.merge(h, np.array([[1, 0, 0, 0], [0, 0, 1, 0], [0, -1, 0, 0.81], [0, 0, 0, 1.0]]))
    raw_spin(q, [(0.024, 0), (0.021, 0.018), (0.001, 0.02)], 9, col(PALE, GX), (0.06, 0.08, 0.81))
    s.merge(q, at(x, y, z, deg, k))


# ---------------------------------------------------------------- the café's


def cup(s, x, y, z, k=1.0, a=0.0, band=0x3F5FA8, full=True, saucer=True, deg=None):
    """Thin china: a foot, a lip that turns out, a line of gold and a band of colour; coffee with a pale ring; a spoon on its saucer."""
    q = Soup()
    white, blue, gold = rgb(0xF8F2E4), rgb(band), rgb(0xD9A441)
    lift = 0.006 if saucer else 0
    prof = [(0.023, 0), (0.021, 0.009), (0.037, 0.022), (0.0445, 0.04), (0.0455, 0.044), (0.0485, 0.061), (0.0498, 0.0655), (0.0505, 0.0685), (0.044, 0.056)]
    painted(q, [(r, h + lift) for r, h in prof], sides(15), (white * 0.9, white, white, gold, blue, white, gold, white), GLAZE)
    raw_spin(q, [(0.0445, 0.056 + lift, rgb(0xC08A54) if full else white * 0.8), (0.037, 0.0565 + lift, rgb(0x5A2F18) if full else white * 0.75), (0.001, 0.0565 + lift, rgb(0x6E3C1E) if full else white * 0.7)], 12, (*white, GLAZE))
    along(q, [(0.045, 0, 0.058 + lift), (0.068, 0, 0.058 + lift), (0.07, 0, 0.036 + lift), (0.041, 0, 0.026 + lift)], [0.0042, 0.0038, 0.0036, 0.0042], 5, (*white, GLAZE))
    if saucer:
        painted(q, [(0.03, 0), (0.08, 0.0145), (0.0765, 0.0155), (0.064, 0.0125), (0.046, 0.0075), (0.001, 0.007)], sides(16), (white * 0.9, gold, blue, white, white * 0.97), GLAZE)
        raw_spin(q, [(0.001, 0.0), (0.009, 0.002), (0.001, 0.0035)], 7, col(0xD6DDE5, METAL), (-0.052, -0.025, 0.011))
        raw_stick(q, (-0.052, -0.02, 0.013), (-0.035, 0.05, 0.018), 0.0035, 0.0025, col(0xD6DDE5, METAL))
    s.merge(q, at(x, y, z, x * 211 % 90 - 30 if deg is None else deg, k))


def stack(s, x, y, z, n=3, k=1.0, band=0x3F5FA8):
    """Cups put away one in the other."""
    for i in range(n):
        cup(s, x, y, z + i * 0.034 * k, k, 0.0, band, False, False, 20 + 50 * i)


def teapot(s, x, y, z, deg=0.0, k=1.0, c=0x3F5FA8, c2=0xF8F2E4):
    """Round-bellied, its spout a swan's neck, a garland round it, a knob on the lid."""
    q = Soup()
    a, b, gold = rgb(c), rgb(c2), rgb(0xD9A441)
    prof = [(0.05, 0), (0.044, 0.012), (0.072, 0.035), (0.083, 0.06), (0.0845, 0.064), (0.083, 0.086), (0.081, 0.09), (0.054, 0.122), (0.043, 0.129), (0.045, 0.133), (0.014, 0.15), (0.008, 0.154), (0.014, 0.164), (0.001, 0.174)]
    painted(q, prof, sides(18), (gold, a, a, gold, b, gold, a, a, gold, a, a, gold, gold), GLAZE)
    # The garland: a flower, a leaf, a flower.
    if not FAR[0]:
        for i in range(12):
            g = i * TAU / 12
            o = np.array([math.cos(g), math.sin(g), 0])
            q.add(np.array([o * 0.0858 + (0, 0, 0.075), *[o * 0.0848 + np.array([-o[1], o[0], 0]) * math.cos(e) * 0.0075 + np.array([0, 0, 0.075 + math.sin(e) * (0.0075 if i % 2 else 0.004)]) for e in np.linspace(0, TAU, 6, endpoint=False)]]), [[0, 1 + e, 1 + (e + 1) % 6] for e in range(6)], (*(rgb(0xD06A7E) if i % 2 else rgb(0x5F8A4C)), GLAZE), n=np.tile(o, (7, 1)))
    along(q, [(0.066, 0, 0.05), (0.105, 0, 0.062), (0.118, 0, 0.1), (0.14, 0, 0.126)], [0.02, 0.0145, 0.0105, 0.0095], 8, (*a, GLAZE))
    along(q, [(-0.066, 0, 0.108), (-0.108, 0, 0.118), (-0.122, 0, 0.078), (-0.076, 0, 0.042)], [0.008, 0.0075, 0.007, 0.0085], 6, (*a, GLAZE))
    s.merge(q, at(x, y, z, deg, k))


def jar(s, x, y, z, k=1.0, c=0x7A9CC8, within=None):
    """A tin lacquered in one colour with a paper label, or (`within`) a glass full to its shoulder of beans, leaves, sugar."""
    q = Soup()
    if within is None:
        raw_spin(q, [(0.058, 0), (0.06, 0.004), (0.06, 0.118), (0.057, 0.122), (0.061, 0.124), (0.061, 0.15), (0.055, 0.156), (0.001, 0.158)], sides(16), col(c, GLAZE))
        raw_spin(q, [(0.0615, 0.03), (0.0618, 0.034), (0.0618, 0.092), (0.0615, 0.096)], sides(16), col(0xEBDDB8))
        for h in (0.028, 0.1):
            raw_spin(q, [(0.0612, h - 0.003), (0.063, h), (0.0612, h + 0.003)], sides(16), GILT)
        raw_spin(q, [(0.009, 0.157), (0.014, 0.168), (0.001, 0.176)], 8, GILT)
    else:
        turned(q, [(0.05, 0), (0.056, 0.005), (0.058, 0.02), (0.058, 0.1), (0.05, 0.126), (0.044, 0.134), (0.049, 0.139), (0.044, 0.143)], sides(14), lambda u, v: rgb(within) * (0.8 + 0.35 * abs(math.sin(u * 41 + v * 37))) if v < 0.5 else rgb(0xBFD2CF), GLAZE)
        raw_spin(q, [(0.046, 0.138), (0.048, 0.16), (0.042, 0.166), (0.001, 0.167)], 12, col(0xB98A58, CRUST))
        raw_stick(q, (-0.03, -0.0585, 0.06), (0.03, -0.0585, 0.06), 0.034, 0.002, col(0xEBDDB8))
    s.merge(q, at(x, y, z, x * 97 % 40 - 20, k))


def slice_of_cake(s, x, y, z, deg=0.0, k=1.0, c=0xF2B7C4):
    """Three layers and the cream between them, icing that ran down its back, a berry."""
    q = Soup()
    L, W = 0.115, 0.062
    edge = lambda u: (L * u, W * u / 2)
    lay = ((0.0, 0.02, c, CRUST, 1.0), (0.02, 0.026, 0xFFF4E2, GLAZE, 1.02), (0.026, 0.046, c, CRUST, 1.0), (0.046, 0.052, 0xFFF4E2, GLAZE, 1.02), (0.052, 0.07, c, CRUST, 1.0), (0.07, 0.08, 0xFFF4E2, GLAZE, 1.03))
    for z0, z1, h, a, o in lay:
        cc = (*(rgb(h) * (0.92 if a == CRUST else 1.0)), a)
        bx, by = L * o, W * o
        quad(q, (-0.001, 0, z0), (bx, -by / 2, z0), (bx, -by / 2, z1), (-0.001, 0, z1), cc, (-0.3, -1, 0))
        quad(q, (-0.001, 0, z0), (bx, by / 2, z0), (bx, by / 2, z1), (-0.001, 0, z1), cc, (-0.3, 1, 0))
        arc = [(bx * math.cos(t), bx * math.sin(t)) for t in np.linspace(-0.265, 0.265, 5)]
        for (ax, ay), (ex, ey) in zip(arc, arc[1:]):
            quad(q, (ax, ay, z0), (ex, ey, z0), (ex, ey, z1), (ax, ay, z1), (*rgb(0xFFF4E2), GLAZE), (1, 0, 0))
            if z1 == 0.08:
                q.add(np.array([(-0.001, 0, z1), (ax, ay, z1), (ex, ey, z1)]), [[0, 1, 2]], cc, n=np.tile([0, 0, 1.0], (3, 1)))
    from caldrath_fare import berry

    raw_spin(q, [(0.016, 0.08), (0.017, 0.086), (0.009, 0.094), (0.001, 0.097)], 8, (*rgb(0xFFF4E2), GLAZE), (L * 0.78, 0, 0))
    berry(q, L * 0.78, 0, 0.091, 0.012)
    s.merge(q, at(x, y, z, deg, k) @ at(-L * 0.55))


def tart(q, x, y, z, k=1.0, kind=0):
    """A shell of short pastry with a fluted rim: berries, lemon, or plum under a glaze."""
    e = Soup()
    turned(e, [(0.026, 0), (0.038, 0.016), (0.0395, 0.019), (0.034, 0.018)], 18, lambda u, v: rgb(0xD69A4C) * (0.8 + 0.3 * v), CRUST, None, lambda u, v: 0.05 * (round(u * 18) % 2) * v)
    c = (0x8E1E34, 0xF2C63E, 0x5A2A5E)[kind]
    raw_spin(e, [(0.0345, 0.0165), (0.02, 0.019), (0.001, 0.02)], 10, col(c, GLAZE))
    if kind == 0:
        for i in range(4):
            raw_spin(e, [(0.007, 0), (0.0095, 0.007), (0.001, 0.016)], 7, col(0xB01C2E, GLAZE), (0.018 * math.cos(i * 2.1) * (i > 0), 0.018 * math.sin(i * 2.1) * (i > 0), 0.017))
    elif kind == 1:
        raw_spin(e, [(0.014, 0.018), (0.015, 0.024), (0.006, 0.032), (0.001, 0.036)], 7, (*rgb(0xFFF8EA), GLAZE))
    else:
        for i in range(5):
            raw_spin(e, [(0.001, 0), (0.009, 0.002), (0.001, 0.006)], 6, col(0x7A3A72, GLAZE), (0.018 * math.cos(i * 1.257), 0.018 * math.sin(i * 1.257), 0.018))
    q.merge(e, at(x, y, z, kind * 40, k))


def croissant(q, x, y, z, deg=0.0, k=1.0):
    n = 10

    def place(u, v):
        a = (v - 0.5) * 2.5
        r = 0.02 * math.sin(math.pi * min(1, max(0.02, v))) ** 0.6 * (1 + 0.14 * abs(math.sin(v * math.pi * 5.5))) + 0.001
        mid = np.array([math.sin(a) * 0.042, 0.042 - math.cos(a) * 0.042, 0.017])
        o = np.array([math.sin(a), -math.cos(a), 0])
        return mid + o * math.cos(u * TAU) * r + np.array([0, 0, math.sin(u * TAU) * r * 0.85])

    skin(q, n, 6, place, lambda u, v: rgb(0xC67E34) * (0.72 + 0.5 * abs(math.sin(v * math.pi * 5.5))) * (0.86 + 0.2 * math.sin(u * TAU)), CRUST, at(x, y, z, deg, k))


def tiers(s, x, y, z, k=1.0, seed=0):
    """A stand of three plates on a stem of brass, tarts below, croissants over them, macarons on top."""
    q = Soup()
    white = (*rgb(0xF8F2E4), GLAZE)
    raw_spin(q, [(0.05, 0), (0.052, 0.005), (0.018, 0.014), (0.006, 0.022), (0.006, 0.36)], 10, GILT)
    tube(q, [(math.cos(t) * 0.02, 0, 0.382 + math.sin(t) * 0.022) for t in np.linspace(-math.pi / 2, 1.5 * math.pi, 11)], 0.003, 5, GILT)
    for i, (r, h) in enumerate(((0.155, 0.045), (0.12, 0.165), (0.085, 0.275))):
        painted(q, [(r * 0.5, h), (r * 0.9, h + 0.004), (r, h + 0.013), (r * 0.96, h + 0.0135), (r * 0.9, h + 0.009), (0.004, h + 0.007)], 20, [np.array(white[:3]) * 0.9, white[:3], rgb(0xD9A441), white[:3], white[:3]], GLAZE)
        raw_spin(q, [(0.012, h - 0.008), (0.014, h), (0.007, h + 0.016)], 8, GILT)
    for i in range(7):
        a = i * TAU / 7
        tart(q, math.cos(a) * 0.108, math.sin(a) * 0.108, 0.054, 0.98, i % 3)
    for i in range(5):
        a = i * TAU / 5 + 0.3
        croissant(q, math.cos(a) * 0.05, math.sin(a) * 0.05, 0.172, math.degrees(a) + 90, 0.9)
    for i in range(6):
        a = i * TAU / 5
        px, py, h = (math.cos(a) * 0.046, math.sin(a) * 0.046, 0.283) if i < 5 else (0.022, 0.018, 0.305)
        c = rgb((0xE9A6B4, 0xB9D59A, 0xC9B6E8, 0xF2D27C)[(i + seed) % 4])
        raw_spin(q, [(0.017, 0, c * 0.85), (0.0185, 0.008, c), (0.0155, 0.0095, rgb(0xFFF4E2)), (0.0155, 0.0125, rgb(0xFFF4E2)), (0.0185, 0.0135, c), (0.001, 0.0235, c * 1.05)], 10, (*c, 0.0), (px, py, h))
    s.merge(q, at(x, y, z, seed * 31, k))


# ---------------------------------------------------------------- pots and what grows in them


def pot(s, x, y, z, r=0.1, h=0.14, c=0xB4683F, glazed=False, saucer=False, deg=0.0):
    """Thrown on a wheel: a collar with a soft edge, a wall one sees the thickness of, earth in it. Returns the height of the earth."""
    q = Soup()
    a = rgb(c)
    if glazed:
        prof = [(0.62, 0), (0.66, 0.02), (0.9, 0.3), (1.0, 0.62), (0.94, 0.9), (1.0, 0.97), (1.0, 1.0), (0.9, 1.0), (0.86, 0.86)]
    else:
        prof = [(0.66, 0), (0.69, 0.02), (0.88, 0.71), (0.985, 0.73), (1.0, 0.76), (1.03, 0.96), (1.0, 1.0), (0.91, 1.0), (0.87, 0.86)]
    turned(q, [(k * r, e * h) for k, e in prof], sides(18), lambda u, v: a * (0.84 + 0.12 * math.sin(u * TAU + x * 5) + (0.14 if v > 0.45 else 0)), GLAZE if glazed else CLAY)
    turned(q, [(0.875 * r, 0.87 * h), (0.5 * r, 0.9 * h), (0.001, 0.93 * h)], 8, lambda u, v: rgb(0x3A281C) * (0.8 + 0.5 * abs(math.sin(u * 37 + v * 9))), CRUST)
    if saucer:
        raw_spin(q, [(0.72 * r, -0.001), (0.98 * r, 0.014), (1.0 * r, 0.02), (0.94 * r, 0.02), (0.7 * r, 0.006)], sides(18), (*(a * 0.9), GLAZE if glazed else CLAY))
    s.merge(q, at(x, y, z, deg))
    return z + 0.9 * h


def bucket(s, x, y, z, k, seed, a=0.0, metal=None):
    """A pail of beaten zinc (or a crock), beads round it, its bail laid over the rim; in it a kind of its own."""
    import caldrath_shops as sh

    zinc = seed % 3 != 1
    q = Soup()
    if zinc:
        raw_spin(q, [(0.13, 0), (0.15, 0.09), (0.158, 0.097), (0.153, 0.105), (0.184, 0.262), (0.192, 0.269), (0.187, 0.277), (0.198, 0.318), (0.206, 0.326), (0.192, 0.326)], 14, col(0x8C95A4, METAL))
        for sg in (-1, 1):
            raw_box(q, sg * 0.2 - 0.006, sg * 0.2 + 0.006, -0.02, 0.02, 0.28, 0.345, col(0x6C7686, METAL), 0)
        tube(q, [(math.cos(t) * 0.208, -math.sin(t) * 0.2 - 0.006, 0.33 - 0.07 * math.sin(t)) for t in np.linspace(0, math.pi, 8)], 0.005, 4, col(0x6C7686, METAL))
    else:
        pot(q, 0, 0, 0, 0.2, 0.32, 0xB4683F)
    raw_spin(q, [(0.184, 0.27), (0.001, 0.272)], 10, col(0x1E2A22, GLAZE))
    s.merge(q, at(x, y, z, seed * 47 % 120 - 60, k))
    kind, k0, dye = (("tulip", 0.11, (0xD8342E, 0xF2A23A)), ("daisy", 0.105, (0xF6F0E4, 0xE88BB4)), ("rose", 0.115, (0xE0527E, 0xF8DDE4)), ("spike", 0.1, (0x8A5BD8, 0x5C78E0)), ("sunflower", 0.13, (0xF2B82A, 0xF2B82A)))[(seed + seed // 10 * 2) % 5]
    goods.posy(s, x, y, z + 0.27 * k, kind, srgb(dye[seed // 10 % 2]), seed, 7, 0.23 * k, (0.5 if kind != "spike" else 0.36) * k, k0 * k, a, False)
    for i in range(5):
        b = i * TAU / 5 + seed
        d = np.array([math.cos(b), math.sin(b), 0.7])
        bloom.spray(s, np.array([x, y, z + 0.33 * k]) + d * 0.09 * k, d, 0.13 * k, (*srgb(sh.GREENS[i % 3]), a * 0.8), bloom.LEAF)


def blade(s, p, d, out, long, wide, c0, c1, n=5, curl=0.5, a=0.0, both=True):
    """A long leaf that rises along `d` and bends over toward `out`, folded along its middle."""
    p, d, out = (np.array(v, float) for v in (p, d, out))
    side = np.cross(d, out)
    side /= max(1e-6, np.linalg.norm(side))
    v, c, nn = [], [], []
    for i in range(n + 1):
        t = i / n
        mid = p + d * long * (t - 0.35 * curl * t * t) + out * long * curl * t * t
        w = wide * (math.sin(math.pi * min(1, 0.12 + 0.88 * t)) ** 0.7 if i < n else 0.02)
        tip = np.cross(side, d + out * 2 * curl * t)
        tip /= np.linalg.norm(tip)
        for e in (-1, 0, 1):
            v.append(mid + side * e * w / 2 + (tip * -0.12 * wide if e == 0 else 0))
            c.append((*(c0 if e == 0 else c1) * (0.65 + 0.45 * t), a))
            nn.append(tip + side * e * 0.35)
    f = [[i * 3 + k, i * 3 + k + 1, i * 3 + k + 4, i * 3 + k + 3] for i in range(n) for k in (0, 1)]
    nn = np.array(nn)
    for sg in (1, -1) if both else (1,):
        # Of a long one both sides are seen.
        s.add(np.array(v) + nn * 0.0006 * sg, f, np.array(c), n=nn * sg)


def plant(s, x, y, z, kind, k=1.0, seed=0, a=0.3):
    """kind: fern, sword (upright striped leaves), rosette (fat leaves in a whorl), ivy (hangs), herb, and the flowers of `goods.posy`."""
    rnd = np.random.default_rng(seed)
    if kind in ("tulip", "daisy", "rose", "spike"):
        c = {"tulip": (0xD8342E, 0xF2A23A), "daisy": (0xF6F0E4, 0xE88BB4), "rose": (0xE0527E, 0xF8DDE4), "spike": (0x8A5BD8, 0x5C78E0)}[kind][seed % 2]
        goods.posy(s, x, y, z - 0.01, kind, srgb(c), seed, 6, 0.085 * k, 0.15 * k, (0.036 if kind != "spike" else 0.03) * k, 0.0, False)
        for i in range(5):
            b = i * 2.4
            blade(s, (x, y, z), (0.25 * math.cos(b), 0.25 * math.sin(b), 1), (math.cos(b), math.sin(b), 0), 0.13 * k * rnd.uniform(0.8, 1.15), 0.024 * k, rgb(0x6C9A44), rgb(0x3E6B2E), 2)
    elif kind == "sword":
        for i in range(8):
            b = i * 2.4
            r = 0.02 * (i / 8) ** 0.5
            blade(s, (x + math.cos(b) * r, y + math.sin(b) * r, z), (0.16 * math.cos(b), 0.16 * math.sin(b), 1), (math.cos(b), math.sin(b), 0), k * rnd.uniform(0.17, 0.27), 0.034 * k, rgb(0x3E6B3A), rgb(0xB9C46A), 3, 0.12)
    elif kind == "fern":
        for i in range(13):
            b, up = i * 2.4, 0.5 + 0.9 * (1 - i / 13)
            blade(s, (x, y, z), (0.6 * math.cos(b), 0.6 * math.sin(b), up), (math.cos(b), math.sin(b), -0.5), k * rnd.uniform(0.15, 0.2), 0.03 * k, rgb(0x8AB04E), rgb((0x3E6B2E, 0x55893A)[i % 2]), 3, 0.55)
    elif kind == "rosette":
        for i in range(17):
            b, t = i * 2.39996, i / 17
            d = np.array([math.cos(b), math.sin(b), 0.25 + 1.5 * t])
            blade(s, (x, y, z + 0.012 * k), d / np.linalg.norm(d), (0.3 * math.cos(b), 0.3 * math.sin(b), 0.7), k * (0.085 - 0.045 * t), k * (0.036 - 0.014 * t), rgb(0x9CC0A0), rgb((0x6FA08A, 0xC08A9A)[int(t > 0.75)]), 2, 0.3, 0.0, False)
    else:
        for i in range(8 if kind == "ivy" else 7):
            b = i * 2.4
            o = np.array([math.cos(b), math.sin(b), 0.0])
            bloom.spray(s, np.array([x, y, z + 0.05 * k]) + o * 0.05 * k + (0, 0, 0.03 * k * (i % 3)), o + (0, 0, 0.8), 0.075 * k, (*srgb(bloom.GREENS[(i + seed) % 3 + (kind == "herb")]), a), bloom.LEAF)
        if kind == "ivy":
            for j, (ox, long) in enumerate(((-0.07, 0.26), (0.05, 0.34), (0.1, 0.18))):
                for i in range(6):
                    t = (i + 0.5) / 6
                    bloom.spray(s, (x + (ox + 0.012 * math.sin(i * 2 + j)) * k, y - (0.1 + 0.015 * math.cos(i * 2.2)) * k, z + (0.02 - long * t) * k), (0.2 * math.sin(i * 2), -1, 0.4), 0.05 * k * (1.15 - 0.5 * t), (*srgb(bloom.GREENS[(i + j) % 4]), a), bloom.LEAF)


# ---------------------------------------------------------------- rugs


def rug(s, x, y, z, long, wide, deg, kind=0):
    """Knotted wool: its pattern is drawn by the room's material (RUG, roomLook.ts). Red and green say where on the rug one is, blue which
    dyes it has (`kind` 0 to 3) and how much light it gets (`nooks`). It is thick, its edge bound, one corner does not lie flat; fringes of warp."""
    q = Soup()
    h, w, n, m = long / 2, wide / 2, 12, 8
    rnd = np.random.default_rng(round(long * 100) + kind)
    p = rnd.uniform(0, TAU, 2)

    def top(u, v):
        edge = min(u, 1 - u) * long, min(v, 1 - v) * wide
        up = 0.012 + 0.0025 * math.sin(u * 7 + p[0]) * math.sin(v * 5 + p[1])
        up += 0.022 * max(0.0, 1 - math.hypot((1 - u) * long, v * wide) / 0.2) ** 1.6
        wave = 0.006 * math.sin(u * 9 + p[1]) if 0.01 < u < 0.99 else 0
        return np.array([(u - 0.5) * long, (v - 0.5) * wide + wave, up if min(edge) > 1e-6 else 0.007 + 0.6 * max(0, up - 0.0145)])

    us = [0, 0.02, *np.linspace(0.1, 0.9, n - 3), 0.98, 1]
    vs = [0, 0.025, *np.linspace(0.14, 0.86, m - 3), 0.975, 1]
    v = np.array([top(a, b) for b in vs for a in us])
    c = np.array([(a, b, (kind + 0.95) / 4, RUG) for b in vs for a in us])
    k = len(us)
    q.add(v, [[j * k + i, j * k + i + 1, (j + 1) * k + i + 1, (j + 1) * k + i] for j in range(len(vs) - 1) for i in range(k - 1)], c, n=np.tile([0, 0, 1.0], (len(v), 1)))
    for sg in (-1, 1):
        many = int(wide / 0.034)
        for i in range(many):
            yy = -w + wide * (i + 0.5) / many
            if rnd.random() < 0.06:
                continue
            tip = (sg * (h + rnd.uniform(0.05, 0.085)), yy + rnd.uniform(-0.016, 0.016))
            raised = 0.004 + (0.018 if sg > 0 and yy < -w + 0.12 else 0)
            quad(q, (sg * (h - 0.004), yy - 0.008, raised + 0.005), (tip[0], tip[1] - 0.0065, raised), (tip[0], tip[1] + 0.0065, raised), (sg * (h - 0.004), yy + 0.008, raised + 0.005), col(0xE4D5B4, CLOTH, rnd.uniform(0.75, 1.05)), (0, 0, 1))
    s.merge(q, at(x, y, z, deg))


# ---------------------------------------------------------------- iron that holds a board


def bracket(s, x, y, z, deep=0.24, r=0.009):
    """A smith's bracket under a shelf on a wall that faces -y: two arms and a scroll between them."""
    along(s, [(x, y - 0.012, z - deep * 0.85), (x, y - 0.02, z - 0.03), (x, y - deep, z - 0.012)], [r * 0.8, r, r * 0.8], 5, IRON)
    along(s, [(x, y - 0.02, z - deep * 0.72), (x, y - deep * 0.4, z - deep * 0.6), (x, y - deep * 0.78, z - deep * 0.2), (x, y - deep * 0.56, z - deep * 0.16), (x, y - deep * 0.56, z - deep * 0.3)], [r * 0.7, r * 0.9, r * 0.8, r * 0.7, r * 0.5], 5, IRON)
