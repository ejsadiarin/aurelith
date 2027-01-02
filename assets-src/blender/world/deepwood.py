"""The magical forest (#299): blender -b -P deepwood.py -- <raw.glb>

Solid pieces. Vertex alpha names what a face is made of (`grown.ts` reads it): 1 bark of the giants, 0.85 bark of firs, 0.7 bare dead wood, 0.55 rock:
there red is how much light reaches it, green moss (0.5: as it falls), blue its tone; 0.4 a mushroom's cap, 0.25 its flesh and ribs, 0.1 what glows:
there the colour itself. Texture coordinates are metres along the piece; where there are none, the picture is laid on from its three sides.
Leaves are pieces `<name>-leaf`: uv in the atlas of deepwood_cards.py, colour = light, sway, own number.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np

import crag
import kit
from deepwood_cards import CELLS
from kit import Soup, fbm, noise, place, ridged, smooth

OUT = sys.argv[sys.argv.index("--") + 1]
BARK, FIR, DEAD, ROCK, CAP, FLESH, GLOW = 1.0, 0.85, 0.7, 0.55, 0.4, 0.25, 0.1
UP = np.array([0, 0, 1.0])
TAU = math.tau


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def put(name, soup):
    place(soup.mesh(name), name=name)
    print(f"{name:16s} {soup.tris()}")


def sheet(soup, P, color, uv=None, flip=False, wrap=False):
    """A grid of points [rows, columns, 3] as one smooth skin. `wrap`: the last column lies on the first."""
    R, C = P.shape[:2]
    Q = np.concatenate([P[:, -2:-1], P, P[:, 1:2]], 1) if wrap else P
    du = np.gradient(Q, axis=1)[:, 1:-1] if wrap else np.gradient(P, axis=1)
    dv = np.gradient(P, axis=0)
    n = unit(np.cross(du, dv))
    if flip:
        n = -n
    i = np.arange(R * C).reshape(R, C)
    q = np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4)
    if flip:
        q = q[:, ::-1]
    soup.add(P.reshape(-1, 3), q, np.broadcast_to(color, (R, C, 4)).reshape(-1, 4), None if uv is None else uv.reshape(-1, 2), n.reshape(-1, 3))


def paint(shape, light, moss, tone, what):
    c = np.zeros(shape + (4,), np.float32)
    c[..., 0], c[..., 1], c[..., 2], c[..., 3] = light, moss, tone, what
    return np.clip(c, 0, 1)


def limb(soup, pts, radii, sides, what, seed=0, lump=0.1, moss=0.5, light=1.0, grow=None, turn=0.0):
    """A root or branch along `pts`, its bark's grain along it."""
    pts, radii = np.asarray(pts, float), np.asarray(radii, float)
    n = len(pts)
    tan = unit(np.gradient(pts, axis=0))
    ref = UP if abs(tan[0][2]) < 0.8 else np.array([1.0, 0, 0])
    u = unit(np.cross(tan[0], ref))
    a = np.linspace(0, TAU, sides + 1)
    P = np.zeros((n, sides + 1, 3))
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))])
    for i in range(n):
        u = unit(u - tan[i] * np.dot(u, tan[i]))
        w = np.cross(tan[i], u)
        d = np.cos(a)[:, None] * u + np.sin(a)[:, None] * w
        k = np.stack([np.cos(a) * 1.3, np.sin(a) * 1.3, np.full(sides + 1, run[i] * 0.5)], 1)
        P[i] = pts[i] + d * (radii[i] * (1 + lump * noise(k, 1.0, seed) + lump * 0.7 * noise(k * np.array([2.4, 2.4, 0.5]), 1.0, seed + 3)))[:, None]
    reps = max(1, round(TAU * radii.mean() / 1.9))
    uv = np.stack(np.broadcast_arrays(a[None, :] / TAU * reps * 1.9, run[:, None]), -1)
    tone = 0.5 + 0.25 * noise(P, 0.5, seed + 7)
    sheet(soup, P, paint((n, sides + 1), light, moss, tone, what), uv, wrap=True)


def bow(a, b, bend, n):
    a, b, bend = (np.asarray(q, float) for q in (a, b, bend))
    t = np.linspace(0, 1, n)[:, None]
    return (1 - t) ** 2 * a + 2 * t * (1 - t) * (a + bend) + t * t * b


def trunk(name, R, H, flare, ribs, seed, sides, rows, what=BARK, roots=True, top=0.5, lite=False):
    """A giant: buttresses run up out of its roots and fade, deep furrows between them, a little twist and bend."""
    s = Soup()
    a = np.linspace(0, TAU, sides + 1)
    # Rows close together where the roots spread.
    z = -0.6 + (H + 0.6) * np.linspace(0, 1, rows) ** 1.7
    A, Z = np.meshgrid(a, z)
    twist = A + Z * 0.02 + 0.25 * np.sin(Z * 0.09 + seed)
    low = np.exp(-np.maximum(Z, 0) / (R * 1.05))
    wob = noise(np.stack([np.cos(A) * 1.1, np.sin(A) * 1.1, Z * 0.05], -1), 1.0, seed)
    rib = np.abs(np.cos(twist * ribs / 2 + 0.9 * wob)) ** 0.75
    fur = np.abs(np.cos(twist * ribs * 1.5 + 2.1 * wob + 1.0)) ** 0.6
    r = R * (1 - (1 - top) * np.clip(Z / H, 0, 1)) * (1 + 0.1 * wob + 0.1 * (rib - 0.6) + 0.045 * (fur - 0.6))
    r = r + R * flare * low ** 1.5 * (0.35 + 0.95 * rib ** 1.6) + R * 0.18 * low * fur
    bx, by = 0.35 * np.sin(Z * 0.13 + seed), 0.3 * np.sin(Z * 0.1 + seed * 2)
    P = np.stack([np.cos(A) * r + bx, np.sin(A) * r + by, Z], -1)
    light = 0.5 + 0.5 * smooth(rib * 0.6 + fur * 0.4, 0.12, 0.72)
    light = light * (0.62 + 0.38 * smooth(Z, -0.2, 2.2))
    moss = np.clip(0.62 - Z * 0.035 + 0.25 * noise(P, 0.35, seed + 2) + 0.25 * np.sin(A + 0.6), 0, 1)
    tone = 0.5 + 0.3 * noise(P * np.array([1, 1, 0.25]), 0.5, seed + 4)
    reps = max(2, round(TAU * R / 1.9))
    uv = np.stack([A / TAU * reps * 1.9, Z], -1)
    sheet(s, P, paint(A.shape, light, moss, tone, what), uv, wrap=True)
    if roots:
        rnd = np.random.default_rng(seed)
        for i in range(ribs):
            b = (i * TAU + 0.0) / ribs + rnd.uniform(-0.12, 0.12)
            d0, far = R * (1 + flare * 0.75), R * rnd.uniform(2.5, 3.7)
            way = np.array([math.cos(b), math.sin(b), 0])
            side = np.array([-math.sin(b), math.cos(b), 0]) * rnd.uniform(-1, 1)
            n = 5 if lite else 12
            q = np.linspace(0, 1, n)[:, None]
            pts = way * (d0 * 0.7 + (far - d0 * 0.7) * q) + side * q ** 2 * R * 0.9 + side * np.sin(q * 7 + i) * 0.14 * R
            pts[:, 2] = (R * 0.42 * (1 - q[:, 0]) ** 1.8 - 0.06 - R * 0.34 * q[:, 0] ** 2.5) + 0.05 * np.sin(q[:, 0] * 11 + i) * R * (1 - q[:, 0])
            limb(s, pts, R * (0.3 * (1 - q[:, 0]) ** 0.9 + 0.05), 6 if lite else 11, what, seed + 20 + i, 0.16, 0.62, 0.86)
    return s


# ---------------------------------------------------------------- leaves

def card(soup, at, way, face, long, wide, cell, light=(0.5, 1.0), sway=(0.0, 1.0), own=0.5, curl=0.0, rows=3, normal=None, lift=0.0, hangs=False):
    """One card out of the atlas, from `at` along `way`, its broad side to `face`; `curl`: how far its tip sinks (share of its length)."""
    at, way, face = np.asarray(at, float), unit(np.asarray(way, float)), np.asarray(face, float)
    face = unit(face - way * np.dot(face, way))
    side = np.cross(way, face)
    i = CELLS.index(cell)
    r, c = divmod(i, 4)
    t = np.linspace(0, 1, rows)
    P = np.zeros((rows, 2, 3))
    uv = np.zeros((rows, 2, 2))
    col = np.zeros((rows, 2, 4))
    for k, q in enumerate(t):
        mid = at + way * long * q - UP * curl * long * q ** 2 + face * lift * math.sin(q * math.pi) * long
        for j, s in enumerate((-0.5, 0.5)):
            P[k, j] = mid + side * wide * s
            uv[k, j] = ((c + s + 0.5) / 4, 1 - (r + (q if hangs else 1 - q)) / 4)
            col[k, j] = (light[0] + (light[1] - light[0]) * q, sway[0] + (sway[1] - sway[0]) * q, own, 1)
    idx = np.arange(rows * 2).reshape(rows, 2)
    f = np.stack([idx[:-1, 0], idx[:-1, 1], idx[1:, 1], idx[1:, 0]], -1)
    n = np.broadcast_to(unit(np.asarray(face if normal is None else normal, float)), (rows * 2, 3))
    soup.add(P.reshape(-1, 3), f, np.clip(col.reshape(-1, 4), 0, 1), uv.reshape(-1, 2), n)


def fans(soup, R, lo, hi, count, long, seed, top=0.5, H=34.0, low_scale=1.0):
    """A conifer's hanging boughs round a stem of radius R: longest below, each with a second fan crossing it."""
    rnd = np.random.default_rng(seed)
    for i in range(count):
        q = (i + rnd.random()) / count
        z = lo + (hi - lo) * q
        b = i * 2.39996 + rnd.uniform(-0.3, 0.3)
        way = np.array([math.cos(b), math.sin(b), 0])
        r = R * (1 - (1 - top) * min(1, z / H)) * 0.8
        l = long * (1 - 0.62 * q ** 1.15) * rnd.uniform(0.75, 1.15) * (low_scale + (1 - low_scale) * min(1, q * 4))
        d = way + UP * rnd.uniform(-0.16, 0.2) * (1 - q) + UP * 0.34 * q
        light = (0.1 + 0.28 * q, 0.5 + 0.5 * q)
        nor = unit(way * 0.7 + UP * 0.75)
        for k, tilt in enumerate((rnd.uniform(-0.3, 0.3), rnd.uniform(0.8, 1.15) * (1 if rnd.random() < 0.5 else -1))):
            side = np.cross(UP, way)
            face = UP * math.cos(tilt) + side * math.sin(tilt)
            card(soup, way * r * 0.7 + UP * z, d, face, l * (1 if k == 0 else 0.86), l * 0.86, "fir" if (i + k) % 3 else "fir2", light, (0.1, 1), rnd.random(), 0.3 + 0.16 * rnd.random(), 4, nor)


def leafy(soup, centre, radius, count, size, cell, seed, squash=0.7, bottom=-0.35):
    """A bush or a crown's cloud: cards all over a ball, pointing out and up."""
    rnd = np.random.default_rng(seed)
    c = np.asarray(centre, float)
    for i in range(count):
        zz = 1 - 2 * (i + 0.5) / count
        if zz < bottom:
            continue
        b = i * 2.39996
        d = unit(np.array([math.cos(b) * math.sqrt(1 - zz * zz), math.sin(b) * math.sqrt(1 - zz * zz), zz]) + rnd.normal(size=3) * 0.16)
        s = size * rnd.uniform(0.75, 1.25)
        deep = rnd.uniform(0.35, 0.95)
        p = c + d * np.array([radius, radius, radius * squash]) * deep - d * s * 0.45
        way = unit(d * np.array([1, 1, 0.5]) + UP * 0.35 + rnd.normal(size=3) * 0.25)
        face = unit(UP * 0.7 + d * 0.5 + rnd.normal(size=3) * 0.35)
        light = np.clip(0.12 + 0.55 * (zz * 0.5 + 0.5) + 0.4 * (deep - 0.5), 0, 1)
        card(soup, p, way, face, s, s, cell, (light * 0.7, min(1, light + 0.25)), (0.2, 0.9), rnd.random(), 0.12, 3, unit(d + UP * 0.35))


def fern(soup, at, size, seed, n=9):
    rnd = np.random.default_rng(seed)
    for i in range(n):
        b = i * TAU / n + rnd.uniform(-0.25, 0.25)
        way = np.array([math.cos(b), math.sin(b), rnd.uniform(0.75, 1.5)])
        l = size * rnd.uniform(0.8, 1.15)
        card(soup, np.asarray(at, float) - UP * 0.03, way, UP - way * 0.2, l, l * 0.62, "fern", (0.25, 1.0), (0, 1), rnd.random(), rnd.uniform(0.34, 0.6), 5, unit(UP + way * 0.25))


def standing(soup, at, size, cell, n, seed, spread=0.1, lean=0.14, wide=1.0):
    """Plants that stand up, as crossed cards round one foot."""
    rnd = np.random.default_rng(seed)
    for i in range(n):
        b = i * math.pi / n + rnd.uniform(-0.2, 0.2)
        face = np.array([math.cos(b), math.sin(b), 0.12])
        s = size * rnd.uniform(0.85, 1.12)
        off = rnd.normal(size=3) * spread * np.array([1, 1, 0])
        card(soup, np.asarray(at, float) + off - UP * 0.03, UP + rnd.normal(size=3) * lean * np.array([1, 1, 0]), face, s, s * wide, cell, (0.3, 1.0), (0, 1), rnd.random(), 0.0, 3, unit(UP + face * 0.25))


# ---------------------------------------------------------------- mushrooms

APRICOT = np.array([[0.4, 0.06, 0.016], [0.74, 0.15, 0.028], [0.93, 0.29, 0.06], [1.0, 0.56, 0.24]])


def ramp(cols, t):
    t = np.clip(t, 0, 1) * (len(cols) - 1)
    i = np.minimum(t.astype(int), len(cols) - 2)
    f = (t - i)[..., None]
    return cols[i] * (1 - f) + cols[i + 1] * f


def shelf(soup, at, yaw, size, seed, span=2.15, rise=0.22, cols=APRICOT, full=False, na=40, ns=10, tilt=0.0, droop=0.0):
    """
    A shelf as broad as a room: it leaves the trunk on a narrow foot and opens like a fan, its rim thin and in waves;
    grooves run from the foot over its top, ribs hang under it. `full`: all round, on a stalk.
    """
    rnd = np.random.default_rng(seed)
    a = np.linspace(-math.pi, math.pi, na + 1) if full else np.linspace(-span / 2, span / 2, na + 1)
    s = np.linspace(0, 1, ns) ** 0.85
    A, S = np.meshgrid(a, s)
    ph = rnd.uniform(0, 9, 4)
    k = 1 if full else 1.0
    wave = 0.55 * np.sin(A * 3 * k + ph[0]) + 0.3 * np.sin(A * 7 + ph[1]) + 0.18 * np.sin(A * 13 + ph[2])
    if full:
        edge = 1 + 0.07 * np.sin(A * 3 + ph[0]) + 0.04 * np.sin(A * 7 + ph[1])
    else:
        u = A / (span / 2)
        # Two or three lobes grown together, a notch between them.
        lobes = np.abs(np.cos(u * rnd.uniform(1.3, 2.3) * 1.57 + rnd.uniform(-0.5, 0.5))) ** 0.5
        edge = (1 - 0.34 * np.abs(u) ** 3) * (0.74 + 0.3 * lobes + 0.05 * np.sin(A * 9 + ph[1]) + 0.03 * np.sin(A * 17 + ph[2]))
    groove = np.abs(np.sin(A * (19 if full else 15) + 1.3 * np.sin(A * 3 + ph[3])))
    foot = 0.1
    rad = size * (foot + (edge - foot) * S)
    up = size * (rise * S ** 0.62 - 0.1 * S ** 3.2 + 0.07 * wave * S ** 2.6) + size * 0.014 * (groove - 0.5) * smooth(S, 0.1, 0.5) * (1 - S ** 6)
    thick = size * (0.15 * (1 - S) ** 1.5 + 0.02 + 0.026 * (1 - S ** 8))
    rib = np.abs(np.sin(A * (46 if full else 34)))
    # Old ones hang at the rim.
    up = up - size * droop * S ** 2.4
    down = up - thick - size * 0.02 * rib * smooth(S, 0.05, 0.3) * (1 - S ** 5)
    lean = np.array([-math.sin(yaw), math.cos(yaw)])

    def M(z):
        x, y = np.cos(A + yaw) * rad, np.sin(A + yaw) * rad
        return np.stack([x + at[0], y + at[1], z + (x * lean[0] + y * lean[1]) * tilt + at[2]], -1)
    top = M(up)
    t = np.clip(0.1 + 0.62 * S ** 1.15 + 0.12 * (groove - 0.5) * (1 - S) + 0.09 * noise(top, 2.2 / size, seed) + 0.32 * S ** 9, 0, 1)
    # Rings where it grew.
    t = t - 0.1 * np.exp(-((S - 0.62 - 0.03 * wave) / 0.03) ** 2) - 0.07 * np.exp(-((S - 0.82 - 0.02 * wave) / 0.02) ** 2)
    c = np.concatenate([ramp(cols, t), np.full(A.shape + (1,), CAP)], -1)
    uv = np.stack([A * 3.0, S], -1)
    sheet(soup, top, c, uv)
    under = np.array([[0.2, 0.045, 0.02], [0.55, 0.17, 0.07], [0.86, 0.42, 0.2], [0.97, 0.66, 0.4]])
    pale = ramp(under, 0.08 + 0.82 * S ** 1.1 + 0.26 * (rib - 0.55))
    sheet(soup, M(down), np.concatenate([pale, np.full(A.shape + (1,), FLESH)], -1), uv, flip=True)
    # The thin rim between them.
    lip = np.stack([M(up)[-1], M(down)[-1]])
    sheet(soup, lip[::-1], np.append(cols[3], CAP), None, flip=False)
    if not full:
        for j in (0, -1):
            sheet(soup, np.stack([M(up)[:, j], M(down)[:, j]]), np.append(cols[2], CAP), None, flip=j == 0)


def stack(seed, sizes, R=1.5, lite=False):
    """Shelves over each other on a trunk of radius R that stands at the origin; they look toward +x. Each tier is one to three of them, grown into each other."""
    s = Soup()
    rnd = np.random.default_rng(seed)
    z = 0.0
    for i, k in enumerate(sizes):
        main = rnd.uniform(-0.5, 0.5)
        young = 1 - k / max(sizes)
        for j in range(1 + (rnd.random() < 0.75) + (rnd.random() < 0.35)):
            b = main + (0, 0.72, -0.8)[j] * rnd.uniform(0.85, 1.15)
            q = k * (1, rnd.uniform(0.5, 0.78), rnd.uniform(0.34, 0.6))[j]
            d = R - q * 0.06
            at = (math.cos(b) * d, math.sin(b) * d, z + (0, rnd.uniform(-0.3, 0.3), rnd.uniform(-0.45, 0.1))[j] * k)
            shelf(s, at, b + rnd.uniform(-0.2, 0.2), q, seed * 100 + i * 7 + j, rnd.uniform(1.9, 2.7), rnd.uniform(0.1, 0.2) + 0.12 * young, tilt=rnd.uniform(-0.14, 0.14), droop=rnd.uniform(0.0, 0.14) * (1 - young), na=(14 if lite else 40) if j == 0 else (9 if lite else 26), ns=5 if lite else 10)
        z += k * rnd.uniform(0.2, 0.52) + 0.2
    return s


def lathe(soup, prof, sides, color, at=(0, 0, 0), flip=False, bump=None):
    a = np.linspace(0, TAU, sides + 1)
    prof = np.asarray(prof, float)
    r, z = prof[:, 0][:, None], prof[:, 1][:, None]
    A = np.broadcast_to(a, (len(prof), sides + 1))
    k = 1 if bump is None else bump(A, np.linspace(0, 1, len(prof))[:, None])
    P = np.stack([np.cos(A) * r * k, np.sin(A) * r * k, np.broadcast_to(z, A.shape)], -1) + np.asarray(at, float)
    sheet(soup, P, color(A, np.linspace(0, 1, len(prof))[:, None] * np.ones_like(A)) if callable(color) else np.asarray(color), None, flip, wrap=True)


def toadstool(soup, at, size, seed, red=True, sides=24, tilt=0.12, flat=0.5, spots=True):
    """Round caps: orange ones on dead wood, red ones with pale warts in the grass. `size`: the cap's radius."""
    rnd = np.random.default_rng(seed)
    one = Soup()
    h = size * rnd.uniform(1.7, 2.6)
    flesh = np.array([0.93, 0.78, 0.56, FLESH])
    t = np.linspace(0, 1, 7)
    lean = rnd.normal(size=2) * tilt * h
    pts = np.stack([lean[0] * t ** 2, lean[1] * t ** 2, -0.06 + h * t], 1)
    a = np.linspace(0, TAU, 11)
    rr = size * (0.2 + 0.13 * (1 - t) ** 3 + 0.03 * np.sin(t * 9))
    P = np.stack([pts[:, None, 0] + np.cos(a) * rr[:, None], pts[:, None, 1] + np.sin(a) * rr[:, None], np.broadcast_to(pts[:, None, 2], (7, 11))], -1)
    sheet(one, P, flesh, None, wrap=True)
    at2 = (lean[0], lean[1], h)
    q = np.linspace(0, 1, 9)
    dome = np.stack([size * np.sin(q * math.pi / 2) ** 0.9, size * flat * 1.1 * np.cos(q * math.pi / 2) + size * 0.02], 1)
    deep, lit, rim = (np.array(v) for v in (((0.5, 0.035, 0.015), (0.86, 0.13, 0.03), (1.0, 0.5, 0.2)) if red else ((0.62, 0.13, 0.02), (0.96, 0.33, 0.05), (1.0, 0.72, 0.4))))

    def cap(A, T):
        c = deep + (lit - deep) * smooth(T, 0.0, 0.75)[..., None]
        c = c + (rim - c) * smooth(T, 0.8, 1.02)[..., None] * 0.75
        return np.concatenate([c, np.full(A.shape + (1,), CAP)], -1)
    lathe(one, dome[::-1], sides, lambda A, T: cap(A, 1 - T), at2)
    under = np.stack([size * np.linspace(0.16, 1, 5), size * (0.02 - 0.16 * np.sin(np.linspace(0, 1, 5) * math.pi) * 0 + np.array([-0.1, -0.14, -0.12, -0.06, 0.0]))], 1)
    lathe(one, under, sides * 2, lambda A, T: np.concatenate([flesh[:3] * (0.72 + 0.28 * (np.sin(A * sides) * 0.5 + 0.5))[..., None], np.full(A.shape + (1,), FLESH)], -1), at2, flip=True)
    if spots and red:
        for i in range(15):
            e, b = rnd.uniform(0.12, 0.92) ** 0.8 * math.pi / 2, i * 2.4
            c = np.array([size * math.sin(e) ** 0.9 * math.cos(b), size * math.sin(e) ** 0.9 * math.sin(b), size * flat * 1.1 * math.cos(e) + size * 0.03]) + np.array(at2)
            kit_ico(one, c, size * rnd.uniform(0.045, 0.1), (0.96, 0.88, 0.72, FLESH))
    M = np.eye(4)
    M[:3, 3] = at
    soup.merge(one, M)


def kit_ico(soup, c, r, col):
    import plants
    v, f = plants.ico(0)
    soup.add(np.asarray(c) + np.asarray(v) * r * np.array([1, 1, 0.6]), f, np.asarray(col, np.float32), None, unit(np.asarray(v)))


def lamp(soup, at, h, size, seed):
    """A thin stalk and a flat cap that shines: its light runs down the stalk."""
    rnd = np.random.default_rng(seed)
    lean = rnd.normal(size=2) * 0.16 * h
    t = np.linspace(0, 1, 5)
    a = np.linspace(0, TAU, 6)
    rr = size * (0.1 + 0.05 * (1 - t))
    P = np.stack([at[0] + lean[0] * t[:, None] ** 2 + np.cos(a) * rr[:, None], at[1] + lean[1] * t[:, None] ** 2 + np.sin(a) * rr[:, None], at[2] - 0.03 + np.broadcast_to(h * t[:, None], (5, 6))], -1)
    c = np.zeros((5, 6, 4))
    c[..., :3] = np.array([0.5, 0.25, 0.05]) + (np.array([1.0, 0.72, 0.28]) - np.array([0.5, 0.25, 0.05])) * t[:, None, None] ** 2
    c[..., 3] = GLOW
    sheet(soup, P, c, None, wrap=True)
    top = (at[0] + lean[0], at[1] + lean[1], at[2] + h)
    lathe(soup, [(size, 0.0), (size * 0.92, size * 0.14), (size * 0.6, size * 0.25), (0.001, size * 0.3)], 12, lambda A, T: np.concatenate([np.array([1.0, 0.62, 0.17]) + (np.array([0.94, 0.45, 0.08]) - np.array([1.0, 0.62, 0.17])) * T[..., None], np.full(A.shape + (1,), GLOW)], -1), top)
    lathe(soup, [(size * 0.1, -size * 0.08), (size * 0.6, -size * 0.06), (size, 0.0)], 12, np.array([1.0, 0.84, 0.45, GLOW]), top, flip=True)


# ---------------------------------------------------------------- rock, the gate tree

def solid(field, lo, hi, cell, what, seed, moss=0.5):
    """Skin of a field (< 0 inside). Light from how open a place lies, moss as it falls."""
    lo = np.array(lo, float)
    n = np.ceil((np.array(hi) - lo) / cell).astype(int) + 1
    p = np.stack(np.meshgrid(*[lo[i] + np.arange(n[i]) * cell for i in range(3)], indexing="ij"), -1).reshape(-1, 3)
    F = np.concatenate([field(q) for q in np.array_split(p, max(1, len(p) // 400000))]).astype(np.float64)
    v, f = crag.nets(F.reshape(n), lo, cell)
    e = cell * 0.5
    g = np.stack([field(v + np.eye(3)[i] * e) - field(v - np.eye(3)[i] * e) for i in range(3)], 1)
    nor = unit(g)
    # How far one sees from there: a few steps outward.
    open_ = np.zeros(len(v))
    for d, w in ((0.5, 0.4), (1.3, 0.35), (2.8, 0.25)):
        open_ += w * np.clip(field(v + unit(nor + UP * 0.25) * d) / d, 0, 1)
    c = paint((len(v),), 0.3 + 0.7 * open_ ** 0.8, moss, 0.5 + 0.3 * noise(v, 0.3, seed + 4), what)
    s = Soup()
    a, b, d = v[f[:, 0]], v[f[:, 1]], v[f[:, 2]]
    face = np.cross(b - a, d - a)
    turn = (face * nor[f[:, 0]]).sum(1) < 0
    f = np.where(turn[:, None], f[:, ::-1], f)
    s.add(v, f, c, None, nor)
    return s


def hewn(p, seed, grain, deep):
    """Broken faces: beds, upright clefts, blocks that stand out or lack."""
    q = p / grain
    w = q + 0.35 * np.stack([noise(q, 1.0, seed + i) for i in range(3)], 1)
    block = noise(w * np.array([1.0, 1.0, 0.72]), 1.0, seed + 5)
    d = deep * 0.55 * np.clip(block * 5, -1, 1)
    small = noise(w * np.array([2.6, 2.6, 2.2]), 1.0, seed + 6)
    d += deep * 0.2 * np.clip(small * 5, -1, 1)
    d += deep * 0.5 * ridged(w * np.array([1.0, 1.0, 0.28]), 0.9, 2, seed + 9) ** 2
    return d + deep * 0.12 * fbm(p, 1.3, 3, seed + 11)


def cliff(seed, wide=17.0, high=19.0, ledges=3):
    """A piece of wall, `wide` along x, its face toward -y; it leans back and steps back."""
    rnd = np.random.default_rng(seed)
    steps = sorted(rnd.uniform(0.2, 0.9, ledges) * high)
    outs = rnd.uniform(0.7, 1.9, ledges)

    def field(p):
        x, y, z = p[:, 0], p[:, 1], p[:, 2]
        back = 0.1 * z
        for st, o in zip(steps, outs):
            back = back + o * smooth(z - st - 1.2 * noise(np.stack([x * 0.13, x * 0 + st], 1), 1.0, seed), -0.25, 0.25)
        bulge = 2.4 * noise(np.stack([x * 0.11, z * 0.07], 1), 1.0, seed + 1)
        face = (back + bulge) - y
        top = z - high + 2.2 * np.abs(noise(np.stack([x * 0.16, y * 0.1], 1), 1.0, seed + 2))
        end = np.abs(x) - wide / 2 + 1.2 * noise(np.stack([z * 0.2, y * 0.2], 1), 1.0, seed + 3)
        f = crag.smax(crag.smax(face, top, 1.0), end, 1.4)
        f = crag.smax(f, y - 7.0, 1.0)
        return f + hewn(p, seed, 3.1, 1.15)
    return solid(field, (-wide / 2 - 2, -5.5, -2.0), (wide / 2 + 2, 8.0, high + 2.0), 0.5, ROCK, seed)


def boulder(seed, r=(1.6, 1.3, 1.1)):
    r = np.array(r)

    def field(p):
        q = p / r
        d = (np.linalg.norm(q, axis=1) - 1) * r.min()
        for i in range(7):
            rnd = np.random.default_rng(seed * 31 + i)
            n = unit(rnd.normal(size=3))
            d = crag.smax(d, p @ n - r.min() * rnd.uniform(0.72, 1.0), 0.12)
        return d + hewn(p, seed, 1.5, 0.2)
    return solid(field, -r - 0.5, r + 0.5, 0.13, ROCK, seed, 0.66)


def gate_tree(seed=4):
    """The giant one walks through: two roots as thick as houses part under it, an arch of wood between them, 12 m long."""
    R = 6.2
    rnd = np.random.default_rng(seed)
    legs = []
    for i in range(13):
        b = i * TAU / 13 + 0.2 + rnd.uniform(-0.1, 0.1)
        # None across the way (±y).
        if abs(math.cos(b)) < 0.42:
            continue
        way = np.array([math.cos(b), math.sin(b), 0])
        side = np.array([-math.sin(b), math.cos(b), 0]) * rnd.uniform(-1, 1)
        q = np.linspace(0, 1, 9)[:, None]
        pts = way * (R * 0.55 + R * 1.3 * q) + side * q ** 2 * 2.6
        pts[:, 2] = 5.0 * (1 - q[:, 0]) ** 2.2 - 0.9 * q[:, 0]
        legs.append((pts, 1.9 * (1 - q[:, 0]) ** 0.8 + 0.4))

    def tube(p, pts, rad):
        out = np.full(len(p), 1e9)
        for a, b, ra, rb in zip(pts[:-1], pts[1:], rad[:-1], rad[1:]):
            d = b - a
            t = np.clip(((p - a) @ d) / (d @ d), 0, 1)
            out = np.minimum(out, np.linalg.norm(p - a - t[:, None] * d, axis=1) - (ra + (rb - ra) * t))
        return out

    def field(p):
        x, y, z = p[:, 0], p[:, 1], p[:, 2]
        a = np.arctan2(y, x)
        w = noise(np.stack([np.cos(a) * 1.4, np.sin(a) * 1.4, z * 0.06], 1), 1.0, seed)
        r = np.hypot(x, y)
        R_ = R * (1 - 0.02 * z) + 2.6 * np.exp(-np.maximum(z, 0) / 3.4) * (0.5 + 0.9 * np.abs(np.cos(a * 4 + w * 2)) ** 1.5)
        d = r - R_ - 0.42 * (np.abs(np.cos(a * 11 + 3 * w)) ** 0.7 - 0.6) - 0.2 * (np.abs(np.cos(a * 27 + 5 * w)) ** 0.7 - 0.6) - 0.6 * w
        for pts, rad in legs:
            d = crag.smin(d, tube(p, pts, rad) - 0.12 * np.abs(np.cos(a * 30 + z)), 0.9)
        # The way through: pointed above, winding a little, its walls ribbed along the grain.
        mid = 0.75 * np.sin(y * 0.24 + 0.4)
        h = 6.1 + 0.05 * y
        half = 2.65 * np.clip(1 - (np.maximum(z, 0) / h) ** 2.3, 0, 1) ** 0.62 + 0.25
        grain = 0.24 * (np.abs(np.cos(z * 0.5 + 6.5 * np.arctan2(z, x - mid) + 2 * noise(p, 0.25, seed + 8))) - 0.5)
        hole = np.maximum(np.abs(x - mid) - half - grain, z - h) * 0.8
        return crag.smax(d, -hole, 0.5)
    s = solid(field, (-16, -14, -1.5), (16, 14, 11.5), 0.33, BARK, seed, 0.56)
    # Within it is nearly dark.
    for v, c in zip(s.v, s.c):
        deep = np.clip(1.4 - np.abs(v[:, 1]) / 7.0, 0, 1) * (np.abs(v[:, 0]) < 4.2)
        c[:, 0] *= 1 - 0.72 * deep
        c[:, 1] -= 0.2 * deep
    up = Soup()
    a = np.linspace(0, TAU, 89)
    z = np.linspace(9.6, 46, 22)
    A, Z = np.meshgrid(a, z)
    w = noise(np.stack([np.cos(A) * 1.4, np.sin(A) * 1.4, Z * 0.06], -1), 1.0, seed)
    r = R * (1 - 0.02 * Z + 0.00008 * Z * Z) + 2.6 * np.exp(-Z / 3.4) * 0.9 + 0.42 * (np.abs(np.cos(A * 11 + 3 * w)) ** 0.7 - 0.6) + 0.2 * (np.abs(np.cos(A * 27 + 5 * w)) ** 0.7 - 0.6) + 0.6 * w
    P = np.stack([np.cos(A) * r, np.sin(A) * r, Z], -1)
    sheet(up, P, paint(A.shape, 0.9, 0.4, 0.5 + 0.3 * noise(P * np.array([1, 1, 0.25]), 0.3, seed + 4), BARK), None, wrap=True)
    s.merge(up)
    return s


def log(seed=3, L=9.0, R=0.72):
    """A trunk that fell long ago: hollow at one end, bark gone in places, green on top."""
    s = Soup()
    sides, rows = 30, 44
    a = np.linspace(0, TAU, sides + 1)
    x = np.linspace(-L / 2, L / 2, rows)
    A, X = np.meshgrid(a, x)
    w = noise(np.stack([np.cos(A) * 1.2, np.sin(A) * 1.2, X * 0.4], -1), 1.0, seed)
    r = R * (1 - 0.035 * (X + L / 2)) * (1 + 0.1 * w + 0.05 * (np.abs(np.cos(A * 6 + w * 2)) - 0.5))
    jag = 0.5 * np.abs(np.sin(A * 5 + 1)) + 0.35 * np.abs(np.sin(A * 11))
    X2 = X + np.where(X > L / 2 - 0.05, jag * 0.8, 0) - np.where(X < -L / 2 + 0.05, jag * 0.55, 0)
    zc = R * 0.62 + 0.12 * np.sin(X * 0.5)
    P = np.stack([X2, np.cos(A) * r, np.sin(A) * r + zc], -1)
    bare = smooth(noise(P * np.array([0.5, 1, 1]), 0.9, seed + 2), 0.12, 0.3)
    c = paint(A.shape, 0.55 + 0.45 * smooth(np.sin(A), -0.9, 0.3), np.clip(0.55 + 0.4 * np.sin(A) + 0.2 * w, 0, 1) * (1 - 0.5 * bare), 0.5 + 0.3 * w, DEAD)
    uv = np.stack([A / TAU * 3.8, X], -1)
    sheet(s, P, c, uv, wrap=True)
    inner = P.copy()
    inner[:, :, 1] *= 0.76
    inner[:, :, 2] = (inner[:, :, 2] - zc) * 0.76 + zc
    sheet(s, inner, paint(A.shape, 0.16, 0.1, 0.3, DEAD), uv, flip=True, wrap=True)
    for j, k in ((-1, False), (0, True)):
        sheet(s, np.stack([P[j], inner[j]]), paint((2, sides + 1), 0.8, 0.1, 0.9, DEAD), None, flip=k, wrap=True)
    for i, (px, b, l) in enumerate(((-2.2, 1.0, 1.1), (1.1, 2.2, 0.8), (2.8, 0.7, 0.55))):
        st = np.array([px, math.cos(b) * R * 0.7, math.sin(b) * R * 0.7 + R * 0.62])
        limb(s, bow(st, st + np.array([0.35, math.cos(b), math.sin(b)]) * l, (0.1, 0, 0.1), 6), np.linspace(0.17, 0.07, 6), 8, DEAD, seed + i)
    return s


def main():
    kit.fresh(kit.Mood())
    for tag, seed, R, H, fl, ribs in (("a", 3, 1.55, 36.0, 0.95, 7), ("b", 8, 1.2, 33.0, 0.8, 6)):
        put(f"dw-giant-{tag}", trunk(f"g{tag}", R, H, fl, ribs, seed, 84, 46))
        put(f"dw-giant-{tag}-lite", trunk(f"g{tag}", R, H, fl, ribs, seed, 22, 12, lite=True))
        leaf = Soup()
        fans(leaf, R, 11.0, H - 1, 62, 7.2, seed, H=H)
        put(f"dw-giant-{tag}-leaf", leaf)
        leaf = Soup()
        fans(leaf, R, 11.0, H - 1, 30, 8.6, seed, H=H)
        put(f"dw-giant-{tag}-lite-leaf", leaf)
    for tag, seed, H in (("a", 5, 15.0), ("b", 12, 11.0)):
        put(f"dw-fir-{tag}", trunk("f", 0.27, H, 0.5, 5, seed, 12, 9, FIR, roots=False, top=0.15))
        leaf = Soup()
        fans(leaf, 0.27, 1.3, H - 0.3, 64, 3.5 if tag == "a" else 2.9, seed, 0.15, H, 0.75)
        for k in range(3):
            card(leaf, (0, 0, H - 1.3), UP, (math.cos(k * 2.1), math.sin(k * 2.1), 0), 1.9, 1.0, "fir", (0.6, 1), (0.3, 1), 0.5)
        put(f"dw-fir-{tag}-leaf", leaf)
    # A small maple, its stem forked low, its leaves in flat clouds.
    for tag, seed in (("a", 2), ("b", 6)):
        rnd = np.random.default_rng(seed)
        wood, leaf = Soup(), Soup()
        H = 6.4
        stem = bow((0, 0, -0.3), (0.5, 0.25, H * 0.5), (0.35, -0.2, H * 0.25), 9)
        limb(wood, stem, np.linspace(0.19, 0.11, 9), 9, FIR, seed, 0.14)
        for i in range(9):
            b = i * 2.4 + rnd.uniform(-0.3, 0.3)
            start = stem[3 + i % 6]
            far = rnd.uniform(1.4, 2.7)
            end = start + np.array([math.cos(b) * far, math.sin(b) * far, rnd.uniform(0.9, 2.7)])
            limb(wood, bow(start, end, (math.cos(b) * far * 0.6, math.sin(b) * far * 0.6, 0.2), 6), np.linspace(0.08, 0.025, 6), 6, FIR, seed + i)
            leafy(leaf, end, rnd.uniform(0.95, 1.4), 24, 1.15, "maple", seed * 7 + i, 0.42, -0.5)
        put(f"dw-maple-{tag}", wood)
        put(f"dw-maple-{tag}-leaf", leaf)
    for tag, cell, seed in (("a", "twig2", 3), ("b", "twig", 4), ("c", "sprig", 5)):
        leaf = Soup()
        leafy(leaf, (0, 0, 0.45), 1.05, 64, 0.95, cell, seed, 0.72, -0.25)
        put(f"dw-shrub-{tag}-leaf", leaf)
    leaf = Soup()
    fern(leaf, (0, 0, 0), 1.05, 2, 10)
    put("dw-fern-leaf", leaf)
    leaf = Soup()
    fern(leaf, (0, 0, 0), 1.35, 9, 13)
    put("dw-fern-b-leaf", leaf)
    for name, cell, size, n in (("plume", "plume", 1.05, 3), ("plume-b", "plume2", 0.95, 3), ("lupin", "lupin", 0.9, 3), ("seed", "seed", 1.05, 3), ("sedge", "sedge", 0.85, 3), ("daisy", "daisy", 0.5, 3)):
        leaf = Soup()
        standing(leaf, (0, 0, 0), size, cell, n, len(name))
        put(f"dw-{name}-leaf", leaf)
    leaf = Soup()
    for i in range(3):
        b = i * math.pi / 3
        card(leaf, (0, 0, 0), -UP + np.array([0.001, 0, 0]), (math.cos(b), math.sin(b), 0), 4.2, 2.6, "vine", (1.0, 0.5), (0, 1), i / 3, 0, 5, hangs=True)
    put("dw-vine-leaf", leaf)
    leaf = Soup()
    rnd = np.random.default_rng(4)
    for i in range(7):
        p = np.array([rnd.uniform(-1.1, 1.1), -0.05 - 0.05 * i, rnd.uniform(-1.3, 1.3)])
        card(leaf, p - UP * 0.9, UP + np.array([rnd.uniform(-0.3, 0.3), 0, 0]), (rnd.uniform(-0.2, 0.2), -1, 0.15), 1.9, 1.9, "ivy", (0.5, 1), (0.1, 0.3), rnd.random(), 0, 2)
    put("dw-ivy-leaf", leaf)
    for tag, seed, sizes, R in (("a", 1, (2.1, 3.3, 2.6, 1.3), 1.7), ("b", 2, (2.9, 1.5, 2.0), 1.5), ("c", 3, (1.6, 0.9), 1.3)):
        put(f"dw-shelf-{tag}", stack(seed, sizes, R=R))
        put(f"dw-shelf-{tag}-lite", stack(seed, sizes, R=R, lite=True))
    s = Soup()
    stem = bow((0, 0, -0.3), (0.3, 0.1, 3.6), (-0.15, 0.1, 1.6), 9)
    limb(s, stem, np.linspace(0.16, 0.1, 9), 10, FIR, 5, 0.1, 0.3)
    shelf(s, (0.3, 0.1, 3.45), 0.3, 1.75, 41, full=True, rise=0.3, na=60)
    shelf(s, (0.12, 0.05, 2.5), 1.4, 1.35, 42, full=True, rise=0.26, na=52)
    put("dw-parasol", s)
    for tag, seed, red, n in (("a", 1, True, 5), ("b", 2, False, 6), ("a-lite", 1, True, 5), ("b-lite", 2, False, 6)):
        s = Soup()
        rnd = np.random.default_rng(seed)
        for i in range(n):
            b, d = i * 2.4, 0.16 + 0.24 * i ** 0.6 if i else 0
            toadstool(s, (math.cos(b) * d, math.sin(b) * d, 0), (0.3, 0.2, 0.15, 0.1, 0.13, 0.08)[i], seed * 10 + i, red, 8 if 'lite' in tag else 22 if i < 2 else 14, flat=0.55 if red else 0.8, spots='lite' not in tag)
        put(f"dw-toad-{tag}", s)
    s = Soup()
    toadstool(s, (0, 0, 0), 1.25, 77, False, 40, 0.05, 0.42)
    toadstool(s, (1.3, 0.6, 0), 0.6, 78, False, 28, 0.08, 0.6)
    put("dw-toad-big", s)
    for tag, seed in (("a", 1), ("b", 2)):
        s = Soup()
        rnd = np.random.default_rng(seed)
        for i in range(8):
            b, d = i * 2.4, 0.13 + 0.2 * i ** 0.7
            lamp(s, (math.cos(b) * d, math.sin(b) * d, 0), rnd.uniform(0.16, 0.42), rnd.uniform(0.045, 0.1), seed * 20 + i)
        put(f"dw-lamp-{tag}", s)
    put("dw-log", log())
    for tag, seed in (("a", 2), ("b", 5), ("c", 9)):
        put(f"dw-cliff-{tag}", cliff(seed, ledges=3 if tag != "c" else 2))
    for tag, seed, r in (("a", 1, (1.7, 1.35, 1.05)), ("b", 2, (1.1, 1.3, 1.25)), ("c", 3, (0.7, 0.6, 0.45))):
        put(f"dw-rock-{tag}", boulder(seed, r))
    put("dw-gate", gate_tree())
    leaf = Soup()
    fans(leaf, 4.6, 16.0, 45, 54, 11.0, 6, 0.6, 46)
    put("dw-gate-leaf", leaf)
    import bpy
    bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_yup=True, export_apply=True, export_materials="NONE", export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_animations=False, export_normals=True, export_texcoords=True)


main()
