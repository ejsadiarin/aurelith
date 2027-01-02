"""What lies on Caldrath's counters, for eyes that stand over it (#296): bread, cakes, rolls of cloth, gowns, cut stones.

The shops' own (caldrath_shops.py) are made to be seen through a pane. These take their place inside (`caldrath_rooms.py`), with
the same arguments. Vertex alpha says what they are to the room's material (roomLook.ts): CLOTH, CRUST, GLAZE.
"""
import math

import numpy as np

from build import shade
from caldrath_shops import GILT, at, raw_spin, tube
from kit import Soup, srgb

CLOTH, CRUST, GLAZE = 7 / 255, 9 / 255, 10 / 255
TAU = math.tau


def rgb(h):
    return np.array(srgb(h))


def skin(s, rows, cols, place, paint, a, m=None, closed=True):
    """A skin over `place(u, v)`, u round and v up, each 0 to 1; `paint(u, v)` its colour."""
    n = cols if closed else cols + 1
    uv = [(i / cols, j / rows) for j in range(rows + 1) for i in range(n)]
    v = np.array([place(u, w) for u, w in uv])
    c = np.array([(*np.clip(paint(u, w), 0, 1), a) for u, w in uv])
    f = [[j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i] for j in range(rows) for i in range(cols)]
    k = np.zeros_like(v)
    for q in f:
        k[q] += np.cross(v[q[2]] - v[q[0]], v[q[3]] - v[q[1]])
    k /= np.maximum(np.linalg.norm(k, axis=1, keepdims=True), 1e-9)
    q = Soup()
    q.add(v, f, c, n=k)
    s.merge(q, m)


SEED = [0]


def loaf(s, x, y, z, k=1.0, col=(0xC98A44, 0xE2AE62), long=1.7, a=0.0, deg=0.0, far=False):
    """Baked on the stone: flat below, risen uneven, the crust darkest at its edges; where the knife went it tore open, pale crumb between raised lips."""
    SEED[0] += 1
    rnd = np.random.default_rng(SEED[0])
    p = rnd.uniform(0, TAU, 6)
    dark, pale, crumb = rgb(col[0]) * 0.72, rgb(col[1]), rgb(0xF4DFB2)
    m = at(x, y, z, deg)

    def crust(px, py, h):
        b = math.atan2(py, px)
        r = 1 + 0.045 * math.sin(2 * b + p[0]) + 0.03 * math.sin(3 * b + p[1])
        return np.array([px * r * 0.125 * long, py * r * 0.125, 0.15 * h * (1 + 0.05 * math.sin(3 * px + p[2]))]) * k

    def place(u, v):
        b, e = u * TAU, math.pi * (0.08 + 0.92 * v)
        q = max(0.0, math.sin(e)) ** 0.8 if v < 1 else 0.0
        return crust(math.cos(b) * q, math.sin(b) * q, max(0.0, 0.5 - 0.53 * math.cos(e)) ** 0.8)

    def paint(u, v):
        t = min(1, v * 1.25) * (0.86 + 0.2 * math.sin(4 * u * TAU + 5 * v + p[3]))
        return dark + (pale - dark) * max(0, min(1, t))

    skin(s, *((6, 14) if far else (9, 20)), place, paint, CRUST, m)

    # The cuts lie on the crust as leaves of their own: a grid this coarse cannot hold them.
    n = 3 if long > 1.4 else 2
    lean = rnd.uniform(0.3, 0.5)
    for i in range(n):
        if long > 1.15:
            mid, way, size = np.array([(i - (n - 1) / 2) * 1.05 / n, 0.0]), np.array([lean, 1.0]), 0.62
        else:
            mid, way, size = np.zeros(2), np.array([(1.0, 0.25), (-0.25, 1.0)][i]), 0.6
        way = way / np.linalg.norm(way)
        side = np.array([way[1], -way[0]])
        ACROSS = (-1, -0.72, -0.4, 0.4, 0.72, 1)

        def leaf(u, v, mid=mid, way=way, side=side, size=size):
            w, l = ACROSS[round(u * 5)], 2 * v - 1
            q = mid + way * l * size + side * w * 0.15 * max(0.0, 1 - l * l) ** 0.6 / (long if long > 1.15 else 1)
            h = (0.5 + 0.53 * math.sqrt(max(0.0, 1 - min(1.0, float(q @ q)) ** 1.25))) ** 0.8
            up = -0.003 if abs(w) > 0.9 else 0.0105 if abs(w) > 0.5 else 0.0035
            return crust(q[0], q[1], h) + np.array([0, 0, up * (1 - l * l) ** 0.5 if abs(l) < 1 else -0.003]) * k

        def torn(u, v):
            w = abs(ACROSS[round(u * 5)])
            return dark if w > 0.9 else pale * 1.08 if w > 0.5 else crumb * (0.9 + 0.1 * math.sin(v * 21 + p[4]))

        skin(s, 4 if far else 7, 5, leaf, torn, CRUST, m, closed=False)


def cake(s, x, y, z, k, cols, a=0.0):
    """Tiers under icing that ran down and set, piped rosettes, berries with a shine; on a glazed foot."""
    SEED[0] += 1
    rnd = np.random.default_rng(SEED[0])
    raw_spin(s, [(0.13 * k, 0), (0.12 * k, 0.012 * k), (0.035 * k, 0.03 * k), (0.03 * k, 0.11 * k), (0.06 * k, 0.14 * k), (0.27 * k, 0.155 * k), (0.28 * k, 0.168 * k), (0.001, 0.168 * k)], 26, (*rgb(0xF3E6CC), GLAZE), (x, y, z))
    zz = z + 0.17 * k
    tiers = (0.22, 0.15, 0.08)[: len(cols)]
    for i, r in enumerate(tiers):
        r, hh = r * k, 0.15 * k
        body, cream = rgb(cols[i]), rgb(0xFFF4E2)
        raw_spin(s, [(r, 0, body * 0.86), (r * 1.005, hh * 0.3, body), (r, hh * 0.9, body)], 28, (*body, CRUST), (x, y, zz))
        p, n = rnd.uniform(0, TAU, 3), max(7, round(r / k * 60))
        drip = lambda u: 0.5 + 0.5 * math.sin(u * TAU * n + p[0]) * (0.65 + 0.35 * math.sin(u * TAU * 3 + p[1]))
        prof = ((0.0, 1.0), (0.012, 1.0), (0.03, 0.8), (0.034, 0.35), (0.0, 0.02), (-1, 0.0))

        def place(u, v, r=r, hh=hh, drip=drip):
            j = v * (len(prof) - 1)
            o = np.array(prof[min(int(j + 1e-6), len(prof) - 1)])
            q = r * (1 + o[0] * (1.4 if o[0] > 0 else 1)) if o[0] > -1 else 0.0005
            return np.array([math.cos(u * TAU) * q, math.sin(u * TAU) * q, hh * (1.04 - o[1] * (0.16 + 0.44 * drip(u)))])

        skin(s, len(prof) - 1, n * 5, place, lambda u, v, c=cream: c * (0.86 + 0.14 * v), GLAZE, at(x, y, zz))
        top = zz + hh * 1.03
        last = i == len(tiers) - 1
        edge = r * 0.86 if not last else r * 0.62
        m = max(5, round(edge / k * 62))
        for j in range(m):
            b = j * TAU / m
            o = (x + math.cos(b) * edge, y + math.sin(b) * edge, top)
            if j % 3 == 0 and not last:
                berry(s, *o, 0.024 * k)
            else:
                raw_spin(s, [(0.023 * k, 0), (0.0145 * k, 0.014 * k), (0.016 * k, 0.019 * k), (0.001, 0.035 * k)], 7, (*cream, GLAZE), o, turn=j)
        if last:
            berry(s, x, y, top, 0.036 * k)
        zz += hh


def berry(s, x, y, z, r):
    raw_spin(s, [(0.001, 0), (r * 0.72, r * 0.35), (r, r * 0.95), (r * 0.86, r * 1.5), (r * 0.35, r * 1.85), (0.001, r * 1.9)], 8, (*rgb(0xB01C2E), GLAZE), (x, y, z))
    raw_spin(s, [(r * 0.62, r * 1.78), (r * 0.2, r * 1.94), (0.001, r * 2.05)], 5, (*rgb(0x4E8A36), CRUST), (x, y, z), smooth_=False)


def bolt(s, m, long, r, col, a=0.0, far=False):
    """A roll seen from its end: the layers wound round a core of wood, none quite as tight as the next."""
    SEED[0] += 1
    rnd = np.random.default_rng(SEED[0])
    r *= rnd.uniform(0.9, 1.03)
    c, q, n, p = rgb(col), Soup(), 12, rnd.uniform(0, TAU)
    round_ = lambda u, k: r * k * (1 + 0.035 * math.sin(2 * u * TAU + p))
    skin(q, 1, n, lambda u, v: np.array([math.cos(u * TAU) * round_(u, 1), math.sin(u * TAU) * round_(u, 1), 0.006 + v * long]), lambda u, v: c * (0.88 + 0.16 * math.sin(u * TAU + p)), CLOTH)
    rings = (1.0, 0.95, 0.76, 0.73, 0.5, 0.47, 0.27)
    depth = (0.006, 0.0, 0.002, 0.012, 0.002, 0.013, 0.005)
    if far:
        rings, depth = (1.0, 0.6, 0.27), (0.004, 0.0, 0.008)
    at_ = lambda v: min(len(rings) - 1, round(v * (len(rings) - 1)))
    skin(q, len(rings) - 1, n, lambda u, v: np.array([math.cos(-u * TAU) * round_(-u, rings[at_(v)]), math.sin(-u * TAU) * round_(-u, rings[at_(v)]), depth[at_(v)]]), lambda u, v: c * (1.1 if at_(v) % 2 == 0 else 0.5), CLOTH)
    raw_spin(q, [(0.001, -0.012), (r * 0.2, -0.012), (r * 0.28, 0.008)], 6, (*rgb(0xA9793F), 3 / 255))
    s.merge(q, np.array(m) @ np.array([[1, 0, 0, 0], [0, 0, 1, 0], [0, -1, 0, 0], [0, 0, 0, 1.0]]))


def gown(s, x, y, z, k, col, col2, a=0.0, wide=0.36):
    """A dress on its stand: the skirt falls in folds from a gathered waist, a bodice laced in front, puffed sleeves, a hem of the other colour."""
    A, B, o = rgb(col), rgb(col2), at(x, y, z)
    folds = lambda u, v: math.cos(u * TAU * 13 + 1.1 * math.sin(u * TAU * 3 + x))
    skirt = lambda t: 0.125 + (wide - 0.125) * t ** 0.72

    def place(u, v):
        t = 1 - v
        r = skirt(t) + 0.03 * (0.25 + t) * folds(u, v) * (0.4 + 0.6 * t)
        return np.array([math.cos(u * TAU) * r, math.sin(u * TAU) * r, 0.1 + 0.85 * v + 0.012 * folds(u, v) * t])

    skin(s, 9, 78, place, lambda u, v: (B if v < 0.1 else A) * (0.78 + 0.26 * folds(u, v)) * (0.9 + 0.1 * v), CLOTH, o)
    rows = [(0.94, 0.124, 0.108), (1.0, 0.124, 0.106), (1.1, 0.146, 0.116), (1.2, 0.166, 0.13), (1.28, 0.164, 0.12), (1.35, 0.13, 0.095), (1.385, 0.075, 0.07)]
    lerp = lambda v: [np.interp(v * (len(rows) - 1), range(len(rows)), [q[i] for q in rows]) for i in range(3)]

    def chest(u, v):
        h, ry, rx = lerp(v)  # the shoulders lie along y: she faces +x
        return np.array([math.cos(u * TAU) * rx, math.sin(u * TAU) * ry, h])

    skin(s, 9, 26, chest, lambda u, v: A * (0.95 + 0.1 * math.sin(u * TAU * 9)), CLOTH, o)
    raw_spin(s, [(0.13, 0.925), (0.137, 0.945), (0.13, 0.965)], 26, (*B, CLOTH), (x, y, z))
    # The side it shows the room is +x: laces, a collar, the stand's neck of turned wood.
    for sg in (-1, 1):
        tube(s, [chest(sg * (0.05 - 0.012 * v), v) * (1.03, 1.03, 1) for v in np.linspace(0.05, 0.82, 7)], 0.005, 5, (*B, CLOTH), o)
    for i in range(6):
        v0, v1 = 0.1 + 0.11 * i, 0.19 + 0.11 * i
        for sg in (-1, 1):
            tube(s, [chest(-sg * 0.045, v0) * (1.045, 1.04, 1), chest(0, (v0 + v1) / 2) * (1.06, 1, 1), chest(sg * 0.045, v1) * (1.045, 1.04, 1)], 0.003, 4, (*B, CLOTH), o)
    raw_spin(s, [(0.1, 1.365), (0.112, 1.382), (0.085, 1.41)], 22, (*B, CLOTH), (x, y, z))
    raw_spin(s, [(0.045, 1.38), (0.04, 1.45), (0.052, 1.47), (0.04, 1.5), (0.02, 1.52), (0.026, 1.545), (0.001, 1.56)], 12, (*rgb(0x6B4429), 3 / 255), (x, y, z))
    raw_spin(s, [(0.16, 0), (0.15, 0.03), (0.03, 0.05), (0.026, 0.4)], 12, (*rgb(0x4B2E1E), 3 / 255), (x, y, z))
    # Sleeves set into the bodice at the shoulder: a full puff that hangs, gathered into a band above the elbow.
    path = np.array([(0.088, 1.272), (0.128, 1.292), (0.168, 1.288), (0.205, 1.262), (0.229, 1.222), (0.24, 1.182), (0.243, 1.166), (0.245, 1.15), (0.24, 1.15)])
    wide_ = (0.056, 0.07, 0.083, 0.09, 0.084, 0.062, 0.05, 0.051, 0.03)
    way = np.gradient(path, axis=0)
    way /= np.linalg.norm(way, axis=1, keepdims=True)
    for sg in (-1, 1):
        def sleeve(u, v, sg=sg):
            j = round(v * (len(path) - 1))
            r = wide_[j] * (1 + 0.06 * math.cos(u * TAU * 10) * (1 if 1 < j < 6 else 0.25))
            e = math.cos(u * TAU) * r
            return np.array([math.sin(u * TAU) * r, sg * (path[j, 0] + way[j, 1] * e), path[j, 1] - way[j, 0] * e])

        skin(s, len(path) - 1, 20, sleeve if sg < 0 else (lambda u, v, f=sleeve: f(-u, v)), lambda u, v: (B if 0.7 < v < 0.95 else A * (0.55 if v > 0.95 else 1.0)) * (0.86 + 0.2 * math.cos(u * TAU * 10)), CLOTH, o)


def gem(s, x, y, z, r, col, a=0.0, tall=1.0, sides=8):
    """Cut: table, crown, girdle, pavilion; every facet throws its own light."""
    q = Soup()
    raw_spin(q, [(0.001, 0), (r * 0.94, 0.86 * r * tall), (r, 0.98 * r * tall), (0.8 * r, 1.22 * r * tall), (0.55 * r, 1.38 * r * tall), (0.001, 1.38 * r * tall)], sides, (*rgb(col), GLAZE), smooth_=False)
    k = 0
    for i, cc in enumerate(q.c):
        cc = cc.copy()
        for j in range(0, len(cc), 4):
            cc[j : j + 4, :3] = np.minimum(1, cc[j : j + 4, :3] * (0.5, 1.4, 0.85, 1.9, 0.68, 1.2, 1.0)[k % 7])
            k += 1
        q.c[i] = cc
    s.merge(q, at(x, y, z, 20))
