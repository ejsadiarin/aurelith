"""The lighthouse of Caldrath's harbour (#279): called by caldrath_harbour.py.

A white stone dragon coiled round a tapering tower on a buttressed rock: hind feet and hands in the masonry, wings half
folded round its flanks, the neck over the crown, the light burning in its open mouth. It looks out to sea (-y); the door
and its stair are on the land side (+y). z = 0 is the ground there, 34 m to the tips of its horns; the rock goes down to -8.
The dragon's scales are stones of their own, so that it holds up from its foot; `weather` lays shade, streaks, worn
edges and lichen into the colours.
"""
import math

import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

import caldrath_castle as cc
import caldrath_dragon as dr
from caldrath_castle import PALE, brick, quad, shade, spin, srgb, tint, turned
from kit import Soup, fbm, noise, smooth

WHITE = np.array(srgb(0xF1E7D5))
CARVED = (*srgb(0xE9DDC6), 1.0)
CARVED_D = (*srgb(0xCDBFA6), 1.0)
ROCK = (*srgb(0xA39B90), 0.0)
WET = np.array(srgb(0x3F4540))
MOSS = np.array(srgb(0x5F6E36))
LICHEN = np.array(srgb(0xC9A65A))
WOOD = (*srgb(0x4F3423), 0.0)
IRON = (*srgb(0x38343A), 0.0)
BRONZE = (*srgb(0x8A6A3A), 0.0)
FIRE = (*srgb(0xFFB04A), 0.0)
FIRE_H = (*srgb(0xFFE6A8), 0.0)
I = np.eye(4)
LITE = False
unit = lambda v: np.asarray(v, float) / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)

# The tower: its foot's platform, its crown, its radius on the way.
DECK, CROWN = 2.4, 24.0
wide = lambda z: np.interp(z, [DECK, 8, 16, CROWN], [4.6, 4.0, 3.4, 3.15])
polar = lambda a, d, z: np.array([math.cos(math.radians(a)) * d, math.sin(math.radians(a)) * d, z])


# ---------------------------------------------------------------- what time does


def weather(s, seed=0, rays=22, reach=5.0, wet=None, streak=1.0, old=1.0, shadow=(0.36, 0.30, 0.25)):
    """Shade that parts take from each other, rain's streaks, lichen, moss low down, all in the colours; `wet`: the water's height."""
    v, n, c = s.verts().astype(float), np.concatenate(s.n).astype(float), np.concatenate(s.c).astype(float)
    tri = [t for f in s.f for t in (f.tolist() if f.shape[1] == 3 else np.concatenate([f[:, :3], f[:, [0, 2, 3]]]).tolist())]
    tree = BVHTree.FromPolygons(v.tolist(), tri)
    if LITE:
        rays = 14
    i = np.arange(rays) + 0.5
    z = np.sqrt(1 - i / rays)
    a = i * 2.39996
    disc = np.stack([np.cos(a) * np.sqrt(i / rays), np.sin(a) * np.sqrt(i / rays), z], 1)
    key = np.round(np.concatenate([v * 50, n * 8], 1)).astype(np.int64)
    _, one, back = np.unique(key, axis=0, return_index=True, return_inverse=True)
    back = back.ravel()
    got = np.zeros(len(one))
    for j, k in enumerate(one):
        w = n[k]
        x = unit(np.cross(w, [1.0, 0, 0] if abs(w[0]) < 0.8 else [0, 1.0, 0]))
        o = Vector(v[k] + w * 0.04)
        for q in disc @ np.array([x, np.cross(w, x), w]):
            if tree.ray_cast(o, Vector(q), reach)[0] is None:
                got[j] += 1.0 if q[2] > 0 else 0.7
    k = np.clip(got[back] / rays * 1.15, 0, 1)
    c[:, :3] *= np.array(shadow) * (1 - k[:, None]) + k[:, None]
    # Rain runs down from what stands out; under a ledge it stays pale.
    run = noise(v * [1.5, 1.5, 0.13], 1.0, seed + 3) * 0.6 + noise(v * [4.0, 4.0, 0.3], 1.0, seed + 4) * 0.4
    m = smooth(run, 0.05, 0.5) * smooth(0.75 - np.abs(n[:, 2]), 0, 0.35) * 0.6 * streak
    c[:, :3] *= 1 - m[:, None] * (1 - np.array([0.58, 0.62, 0.66]))
    c[:, :3] *= (1 + 0.13 * fbm(v, 0.55, 3, seed))[:, None]
    m = smooth(fbm(v, 0.9, 4, seed + 9), 0.16, 0.42) * smooth(n[:, 2], -0.35, 0.5) * 0.42 * old
    c[:, :3] = c[:, :3] * (1 - m[:, None]) + LICHEN * (c[:, :3].mean(1) * 0.95 * m)[:, None]
    m = smooth(fbm(v, 1.3, 3, seed + 12) + smooth(5.0 - v[:, 2], 0, 6) * 0.6 + (1 - k) * 0.35, 0.42, 0.8) * smooth(n[:, 2], -0.1, 0.6) * smooth(7 - v[:, 2], 0, 4) * 0.75 * old
    c[:, :3] = c[:, :3] * (1 - m[:, None]) + MOSS * (0.8 * m)[:, None]
    if wet is not None:
        m = smooth(wet + 0.9 + 0.35 * noise(v, 0.8, seed + 20) - v[:, 2], 0, 0.7)
        c[:, :3] = c[:, :3] * (1 - 0.8 * m[:, None]) + WET * (0.8 * m * (0.8 + 0.3 * noise(v, 2.0, 5)))[:, None]
    c = np.clip(c, 0, 0.97)
    s.c = np.split(c, np.cumsum([len(q) for q in s.c])[:-1])


def carved(q, base=1.0):
    """What `caldrath_dragon` paints as horn and skin becomes stone: only its darker and lighter places stay."""
    for i, c in enumerate(q.c):
        k = c[:, :3].mean(1, keepdims=True) / dr.HORN.mean()
        q.c[i] = np.concatenate([WHITE * np.clip(k, 0.2, 1.15) ** 0.55 * base, np.zeros((len(c), 1))], 1)
    return q


def spike(s, pts, r, n=7, flat=1.0, rings=0, base=1.0):
    q = Soup()
    if LITE or not rings:
        p, k = np.array([pts[0], pts[len(pts) // 2], pts[-1]], float), 3 if LITE else min(n, 6)
        t = unit(p[2] - p[0])
        u = unit(np.cross(t, [0.31, 0.2, 0.9]))
        w = np.cross(t, u)
        a = np.arange(k) * math.tau / k
        ring = lambda at, d: at + (np.cos(a)[:, None] * u + np.sin(a)[:, None] * w * flat) * d
        tone = dr.HORN * np.array([[0.88], [1.02], [0.8]])
        dr.skin(q, [ring(p[0], r), ring(p[1], r * 0.62), ring(p[2], 0.012)] if LITE else [ring(p[0], r), ring(p[0] * 0.3 + p[1] * 0.7 + (p[1] - (p[0] + p[2]) / 2) * 0.12, r * 0.74), ring(p[1] * 0.55 + p[2] * 0.45 + (p[1] - (p[0] + p[2]) / 2) * 0.2, r * 0.42), ring(p[2], 0.012)], tone if LITE else dr.HORN * np.array([[0.86], [1.0], [1.04], [0.8]]), ends=False)
    else:
        dr.spike(q, pts, r, n, flat, rings)
    s.merge(carved(q, base))


def limb(s, pts, n=12, per=3, base=1.0, scaled=(), seed=0):
    """A carved limb; `scaled`: from and to where along it (0 to 1) it wears scales."""
    q = Soup()
    dr.limb(q, pts if not LITE else pts[::2] if len(pts) > 4 else pts, 6 if LITE else n, 1 if LITE else per, dr.HORN)
    s.merge(carved(q, base * (1.0 if LITE or not scaled else 0.9)))
    if scaled and not LITE:
        p = dr.spline([k if len(k) == 5 else (*k, k[3]) for k in pts], 10)
        t, u, w = dr.frames(p[:, :3])
        scales(s, p[:, :3], t, u, w, p[:, 3], math.pi * 2, *scaled, 0.62, seed)


# ---------------------------------------------------------------- the dragon's body


def scales(s, P, T, U, W, R, round_, s0, s1, size, seed, lift=0.16):
    """Lapped stones round a body, each with a ridge, its tip toward the tail (against T), raised and pale at the rim."""
    rnd = np.random.default_rng(seed)
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    at = lambda d, a: np.array([np.interp(d, run, a[:, i]) for i in range(3)])
    d, row = run[-1] * s0, 0
    V, F, C, N = [], [], [], []
    while d < run[-1] * s1:
        r = float(np.interp(d, run, R))
        a = float(np.clip(r * size, 0.2, 0.78))
        many = max(4, round(round_ * r / (a * 0.9)))
        p, t, u, w = at(d, P), unit(at(d, T)), unit(at(d, U)), unit(at(d, W))
        for j in range(many):
            b = (j + 0.5 * (row % 2) + 0.5) / many * round_ - round_ / 2 + rnd.normal() * 0.03
            if abs(b) > round_ / 2 and round_ < 6:
                continue
            o = u * math.cos(b) + w * math.sin(b)
            e = np.cross(t, o)
            k = a * rnd.uniform(0.92, 1.1)
            h = k * lift * rnd.uniform(0.7, 1.35)
            # A few have broken off or lost their tip.
            luck = rnd.random()
            if luck < 0.025:
                continue
            long = k * (1.35 if luck > 0.09 else 0.85)
            foot = p + o * r
            pts = [foot + t * k * 0.25 + o * 0.01, foot - e * k * 0.52 - o * k * 0.05, foot + e * k * 0.52 - o * k * 0.05, foot - t * long * 0.62 - e * k * 0.36 + o * h * 0.7, foot - t * long * 0.62 + e * k * 0.36 + o * h * 0.7, foot - t * long + o * h]
            i = len(V) * 6
            V.append(pts)
            F += [[i, i + 1, i + 3], [i, i + 3, i + 5], [i, i + 5, i + 4], [i, i + 4, i + 2]]
            g = rnd.uniform(0.86, 1.03)
            C.append([[*(WHITE * g * q), 0.0] for q in (0.66, 0.74, 0.74, 1.0, 1.0, 1.08)])
            N.append([o + t * 0.35, o - e * 0.75, o + e * 0.75, o - e * 0.6 - t * 0.2, o + e * 0.6 - t * 0.2, o - t * 0.45])
        d += a * 0.8
        row += 1
    s.add(np.array(V).reshape(-1, 3), F, np.array(C).reshape(-1, 4), n=unit(np.array(N).reshape(-1, 3)))


# Angle round the tower (90 the land side), height, the body's radius: from the tail's tip to the shoulders.
COIL = [
    (-648, 2.72, 0.07), (-610, 2.85, 0.24), (-560, 3.3, 0.42), (-505, 4.3, 0.6), (-450, 5.6, 0.8), (-395, 7.0, 0.98), (-340, 8.2, 1.16), (-285, 9.3, 1.32), (-230, 10.4, 1.48), (-175, 11.5, 1.62),
    (-120, 12.7, 1.76), (-70, 13.9, 1.88), (-20, 15.2, 1.98), (25, 16.4, 2.08), (58, 18.0, 2.2), (78, 20.0, 2.25), (88, 22.2, 2.2), (90, 24.2, 1.95),
]
# The neck, free over the crown: a bow back, then out over the sea.
NECK = [(-0.2, 6.3, 26.2, 1.62), (-0.55, 6.6, 28.2, 1.42), (-0.75, 5.9, 30.2, 1.3), (-0.6, 4.2, 31.7, 1.24), (-0.25, 2.2, 32.4, 1.2), (0, 0.6, 32.4, 1.16)]
HEAD, BIG = np.array([0.0, 0.1, 32.2]), 2.0


def spine_line():
    c = []
    for a, z, r in COIL:
        c.append((*polar(a, wide(z) + r * 0.72, z), r))
    p = np.array([(a, z, r) for a, z, r in COIL], float)
    fine = dr.spline(p, 4 if LITE else 7)
    pts = [(*polar(a, wide(z) + r * 0.72, z), r) for a, z, r in fine]
    neck = dr.spline(np.array([pts[-1], *NECK]), 2 if LITE else 6)[1:]
    line = np.concatenate([np.array(pts), neck])
    for _ in range(1 if LITE else 4):
        line[1:-1] = (line[:-2] + line[1:-1] * 2 + line[2:]) / 4
    P, R = line[:, :3], line[:, 3]
    m = len(pts)
    out = np.concatenate([[(math.cos(math.radians(a)), math.sin(math.radians(a)), 0.25) for a, *_ in fine], [np.array([0, 1.0, 0.25]) * (1 - q) + np.array([0, 0.25, 1.0]) * q for q in np.linspace(0, 1, len(neck)) ** 0.7]])
    T = unit(np.gradient(P, axis=0))
    U = unit(out - T * (out * T).sum(1, keepdims=True))
    return P, T, U, np.cross(T, U), R, m


def body(s):
    P, T, U, W, R, m = spine_line()
    n = 7 if LITE else 14
    a = np.arange(n) * math.tau / n
    rows = P[:, None] + (np.cos(a)[None, :, None] * U[:, None] + np.sin(a)[None, :, None] * W[:, None]) * R[:, None, None]
    step = 1 if LITE else 1
    dr.skin(s, rows[::step], WHITE * (0.92 if LITE else 0.7), ends=True)
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    whole = run[-1]
    if not LITE:
        scales(s, P, T, U, W, R, math.radians(250), 0.012, 0.985, 0.52, 5)
    at = lambda d, q: np.array([np.interp(d, run, q[:, i]) for i in range(3)])
    # The throat's plates, from between the arms to the jaw.
    d = run[m - 1] - 1.2
    while d < whole - 0.25:
        if LITE:
            break
        rows = []
        for k, o in ((0.0, -0.02), (0.6, 0.07), (1.0, 0.12), (1.02, -0.08)):
            e = d + 0.62 * k
            p, t, u, w, r = at(e, P), unit(at(e, T)), unit(at(e, U)), unit(at(e, W)), float(np.interp(e, run, R))
            rows.append([p - u * math.cos(b) * (r + o) + w * math.sin(b) * (r + o * 0.6) for b in np.linspace(-0.92, 0.92, 8)])
        rows = np.array(rows)
        k = unit(np.cross(np.gradient(rows, axis=1), np.gradient(rows, axis=0)))
        if (k * (rows - at(d, P))).sum() < 0:
            k = -k
        f = [[i * 8 + j, i * 8 + j + 1, i * 8 + j + 9, i * 8 + j + 8] for i in range(3) for j in range(7)]
        c = np.repeat(np.array([0.7, 0.95, 1.03, 0.45]), 8)[:, None] * WHITE
        s.add(rows.reshape(-1, 3), f, np.concatenate([c, np.zeros((32, 1))], 1), n=k.reshape(-1, 3))
        d += 0.62
    # The back's plates: small on the tail, a tall comb on the shoulders, a mane on the neck.
    d = whole * 0.05
    while d < whole - 0.5:
        k = d / whole
        p, t, u, r = at(d, P), unit(at(d, T)), at(d, U), float(np.interp(d, run, R))
        up = u + np.array([0, 0, 0.45 if d < run[m - 1] - 5 else 0.0])
        up = unit(up - t * (up @ t))
        h = float(np.interp(k, [0, 0.3, 0.62, 0.8, 0.9, 1], [0.45, 1.0, 1.6, 2.0, 1.7, 1.25]))
        foot = p + up * (r - 0.12)
        spike(s, [foot, foot + up * h * 0.55 - t * h * 0.25, foot + up * h * 0.9 - t * h * 0.95], 0.2 * h + 0.06, 6, flat=0.45)
        if k > 0.84 and not LITE:
            for g in (-1, 1):
                o = unit(u * 0.8 + unit(at(d, W)) * 0.62 * g)
                foot = p + o * (r - 0.1)
                spike(s, [foot, foot + o * h * 0.3 - t * h * 0.35, foot + o * h * 0.5 - t * h * 0.95], 0.17, 5)
        d += (h * 0.62 + 0.2) * (2.2 if LITE else 1)


def foot(s, at, toward, out, k=1.0, many=4):
    """A paw that has hold of the stone: toes spread along `toward`, claws that go in. `out`: away from the wall."""
    at, toward, out = np.array(at, float), unit(toward), unit(out)
    side = np.cross(toward, out)
    for i in range(many):
        o = (i - (many - 1) / 2) / 1.5
        d = unit(toward + side * o * 0.62)
        a = at + side * o * 0.38 * k
        tip = a + d * 1.05 * k
        limb(s, [(*(a + out * 0.1 * k), 0.3 * k), (*(a + d * 0.55 * k + out * 0.32 * k), 0.27 * k), (*(tip + out * 0.05 * k), 0.19 * k)], 6, 2)
        spike(s, [tip + out * 0.1 * k - d * 0.1 * k, tip + d * 0.34 * k + out * 0.16 * k, tip + d * 0.62 * k - out * 0.34 * k], 0.17 * k, 6, base=1.05)


def legs(s):
    # Hind legs: thighs along the body, feet flat against the tower, one reaching down on each side.
    for (a0, z0), (a1, z1, d1), (a2, z2, d2), (a3, z3), turn in (((52, 18.2), (118, 18.6, 3.0), (134, 15.2, 1.5), (140, 13.2), -8), ((24, 16.9), (-24, 19.4, 2.8), (-50, 18.0, 1.4), (-58, 16.4), 6)):
        hip = polar(a0, wide(z0) + 1.9, z0)
        knee, heel, toe = polar(a1, wide(z1) + d1, z1), polar(a2, wide(z2) + d2, z2), polar(a3, wide(z3) + 0.32, z3)
        limb(s, [(*hip, 1.45, 1.55), (*((hip * 0.55 + knee * 0.45) + polar((a0 + a1) / 2, 0.75, 0.25)), 1.35, 1.5), (*knee, 0.88, 0.9), (*((knee + heel) / 2 + polar(a2, 0.1, 0)), 0.6, 0.62), (*heel, 0.44, 0.46), (*toe, 0.46, 0.4)], 12, 3, scaled=(0.12, 0.8), seed=31 + a1)
        spike(s, [knee, knee + polar(a1, 0.5, 0.45), knee + polar(a1, 0.75, 1.25)], 0.3, 6)
        o = polar(a3, 1, 0)
        foot(s, toe, np.array([0, 0, -1.0]) + polar(a3 + 90, 0.06 * turn, 0), o, 1.05)
    # The arms come round the crown from behind and hold its parapet.
    for g in (-1, 1):
        limb(s, [(g * 1.1, 5.8, 23.0, 1.35), (g * 2.9, 6.1, 23.1, 1.3), (g * 5.4, 5.2, 22.6, 0.9), (g * 6.1, 3.3, 23.4, 0.72), (g * 5.6, 1.0, 25.0, 0.56), (g * 4.9, -0.1, 25.85, 0.5)], 12, 3, scaled=(0.2, 0.86), seed=40 + g)
        spike(s, [(g * 5.6, 5.3, 22.6), (g * 6.2, 6.1, 22.6), (g * 6.7, 7.0, 23.2)], 0.28, 6)
        foot(s, (g * 4.6, -0.4, 25.8), (-g * 0.3, -1.0, -0.12), (0, 0, 1.0), 1.15)


def wing(s, g):
    """Half folded: the wrist stands over the shoulder, the fingers fall round the tower's flank, skin in bows between them."""
    turn = np.array([g, 1, 1.0])
    root, elbow, wrist = np.array([1.6, 7.0, 22.6]), np.array([5.6, 8.6, 23.6]), np.array([8.6, 6.0, 30.4])
    tips = np.array([(9.6, -0.6, 14.4), (10.4, 2.6, 11.0), (9.2, 6.0, 9.4), (6.6, 8.2, 10.6), (4.0, 8.8, 13.6)])
    bulge = np.array([(1.0, -1.2, 1.2), (1.5, 0.2, 0.8), (1.4, 1.2, 0.5), (1.0, 1.7, 0.2), (0.6, 1.6, 0.2)])
    line = lambda i, t: wrist + (tips[i] - wrist) * t + bulge[i] * 2.6 * t * (1 - t)
    limb(s, [(*(root * turn), 1.1), (*((root + elbow) / 2 * turn + [0, 0.1, -0.1]), 0.88), (*(elbow * turn), 0.68), (*((elbow + wrist) / 2 * turn + [g * 0.35, 0.3, 0]), 0.56), (*(wrist * turn), 0.5)], 10, 3, scaled=(0.1, 0.9), seed=50 + g)
    # The wrist's claw and its knuckle: the highest points beside the head.
    spike(s, [wrist * turn, (wrist + [0.5, -0.25, 1.3]) * turn, (wrist + [0.55, -1.0, 2.5]) * turn], 0.36, 8, rings=0)
    for i in range(5):
        limb(s, [(*(line(i, t) * turn), 0.36 * (1 - t) ** 0.75 + 0.06) for t in np.linspace(0, 1, 6 if not LITE else 3)], 6, 1)
        e = line(i, 1.0) * turn
        d = unit(e - line(i, 0.94) * turn)
        spike(s, [e - d * 0.25, e + d * 0.35, e + d * 0.8], 0.11, 5)
    flank = np.array([2.2, 6.9, 17.2])
    sheets = [(lambda t, i=i: line(i, t), lambda t, i=i: line(i + 1, t), 0.15) for i in range(4)]
    sheets.append((lambda t: line(4, t), lambda t: elbow + (flank - elbow) * t if t > 0.0 else wrist, 0.14))
    sheets.append((lambda t: wrist + (np.array([2.0, 5.4, 25.0]) - wrist) * t, lambda t: wrist + (elbow - wrist) * min(1, t * 2) if t < 0.5 else elbow + (root - elbow) * (t * 2 - 1), 0.12))
    for k, (a, b, sag) in enumerate(sheets):
        m, n = (4, 3) if LITE else (9, 7)
        rows = np.zeros((m, n, 3))
        tone = np.zeros((m, n))
        for i, t in enumerate(np.linspace(0, 1, m)):
            for j, q in enumerate(np.linspace(0, 1, n)):
                bow = 4 * q * (1 - q)
                tt = t * (1 - sag * bow)
                p = a(tt) * (1 - q) + b(tt) * q
                # It hangs inward between the bones, in faint folds.
                p = p - np.array([0.75, 0.25, 0]) * bow * 0.6 * math.sin(math.pi * min(1, t * 0.9 + 0.1)) + np.array([0.09, 0.05, 0]) * math.sin(q * 19) * t
                rows[i, j] = p * turn
                tone[i, j] = 0.86 + 0.1 * abs(2 * q - 1) + 0.05 * math.sin(q * 19) - 0.05 * t
        # The rim is chipped, here and there torn off.
        if not LITE:
            rnd = np.random.default_rng(60 + k + g)
            rows[-1] += (rows[-2] - rows[-1]) * (rnd.random((n, 1)) ** 2 * 0.7) * np.array([0, *[1] * (n - 2), 0])[:, None]
        nn = unit(np.cross(np.gradient(rows, axis=1), np.gradient(rows, axis=0)))
        out = rows - np.array([0, 2.5, 0]) * [1, 1, 0]
        if (nn * out * [1, 1, 0]).sum() < 0:
            nn = -nn
        f = [[i * n + j, i * n + j + 1, (i + 1) * n + j + 1, (i + 1) * n + j] for i in range(m - 1) for j in range(n - 1)]
        for sg, dark in ((1, 1.0), (-1, 0.8)):
            c = np.concatenate([(WHITE * dark * tone[..., None]).reshape(-1, 3), np.zeros((m * n, 1))], 1)
            s.add((rows + nn * 0.06 * sg).reshape(-1, 3), f, c, n=(nn * sg).reshape(-1, 3))
        # What closes the rim: the skin has a stone's thickness.
        for (p0, p1, n0, n1) in zip(rows[-1], rows[-1][1:], nn[-1], nn[-1][1:]):
            if not LITE:
                quad(s, p0 + n0 * 0.06, p1 + n1 * 0.06, p1 - n1 * 0.06, p0 - n0 * 0.06, (*WHITE * 0.95, 0.0), rows[-1][n // 2] - rows[-2][n // 2])


# ---------------------------------------------------------------- the head


def head(s, h, g_):
    """In its own frame: f forward (-y), q to the side, u up; then set on the neck, a little bowed."""
    dr.FORE, dr.SIDE, dr.OVER = np.array([0, -1.0, 0]), np.array([1.0, 0, 0]), np.array([0, 0, 1.0])
    dr.SKULL, dr.BIG = np.zeros(3), 1.0
    at = dr.at
    q, warm, lamp = Soup(), Soup(), Soup()
    # The upper head: one skin of skull, brows, cheeks and nostrils.
    soft = Soup()
    for g in (-1, 1):
        dr.limb(soft, [(*at(-0.45, g * 0.52, 0.42), 0.2), (*at(0.2, g * 0.66, 0.52), 0.29), (*at(0.75, g * 0.65, 0.44), 0.27), (*at(1.25, g * 0.49, 0.26), 0.18), (*at(2.0, g * 0.28, 0.18), 0.11)], 10)
        dr.limb(soft, [(*at(-0.5, g * 0.58, -0.05), 0.3), (*at(0.2, g * 0.68, -0.06), 0.28), (*at(1.0, g * 0.55, -0.08), 0.18), (*at(2.0, g * 0.38, -0.08), 0.11), (*at(2.8, g * 0.27, -0.12), 0.08)], 10)
        dr.limb(soft, [(*at(2.35, g * 0.2, 0.14), 0.1), (*at(2.68, g * 0.24, 0.16), 0.18), (*at(2.94, g * 0.2, 0.0), 0.1)], 10)
        dr.limb(soft, [(*at(-0.75, g * 0.5, -0.2), 0.3), (*at(-0.15, g * 0.6, -0.45), 0.36), (*at(0.45, g * 0.56, -0.62), 0.22)], 10)
    prof = dr.spline([(-1.0, 0.55, 0.55, 0.6), (-0.3, 0.7, 0.62, 0.5), (0.3, 0.72, 0.58, 0.24), (0.9, 0.57, 0.44, 0.2), (1.5, 0.44, 0.32, 0.18), (2.1, 0.37, 0.25, 0.17), (2.6, 0.36, 0.25, 0.19), (2.92, 0.27, 0.17, 0.22), (3.1, 0.12, 0.06, 0.2)], 4)
    dr.skin(soft, [dr.section(*k) for k in prof], dr.PEARL)
    v, n, f = dr.one_skin(soft, voxel=0.055, keep=620 if LITE else 3600)
    tone = 0.93 + 0.09 * np.clip(n[:, 2], 0, 1) - 0.1 * np.clip(-n[:, 2], 0, 1)
    q.add(v, f, np.concatenate([WHITE * tone[:, None], np.zeros((len(v), 1))], 1), n=n)
    bone = v
    # The jaw, thirty degrees open round its hinge: a trough with a tongue in it.
    low = Soup()
    lowwarm = Soup()
    rows = dr.spline([(-0.55, 0.42, 0.02, 0.42), (0.2, 0.6, -0.04, 0.5), (0.9, 0.5, -0.05, 0.42), (1.6, 0.39, -0.04, 0.35), (2.3, 0.33, -0.02, 0.33), (2.72, 0.25, 0.02, 0.32), (2.9, 0.09, 0.02, 0.26)], 1 if LITE else 2)
    k = 5 if LITE else 10
    a = np.linspace(0, math.pi, k)
    for deep, c, into, sg in ((1.0, WHITE * 0.95, low, 1), (0.72, WHITE * 0.7, lowwarm, -1)):
        r = np.array([[at(f_, w * (1 if sg > 0 else 0.76) * math.cos(t), z - d * deep * math.sin(t) ** 0.8 + (0 if sg > 0 else -0.01)) for t in a] for f_, w, z, d in rows])
        nn = unit(np.cross(np.gradient(r, axis=1), np.gradient(r, axis=0)))
        if nn[len(r) // 2, k // 2, 2] * sg > 0:
            nn = -nn
        m = len(r)
        fc = [[i * k + j, i * k + j + 1, (i + 1) * k + j + 1, (i + 1) * k + j] for i in range(m - 1) for j in range(k - 1)]
        into.add(r.reshape(-1, 3), fc, (*c, 0.0), n=nn.reshape(-1, 3))
        if sg > 0:
            outer = r
        else:
            for e in (0, -1):
                for i in range(m - 1):
                    quad(low, outer[i, e], outer[i + 1, e], r[i + 1, e], r[i, e], (*WHITE * 1.02, 0.0), (0, 0, 1))
            quad(low, outer[-1, 0], outer[-1, -1], r[-1, -1], r[-1, 0], (*WHITE, 0.0), (0, 0, 1))
    if not LITE:
        dr.limb(lowwarm, [(*at(0.1, 0, -0.3), 0.26, 0.1), (*at(1.0, 0.02, -0.2), 0.25, 0.09), (*at(1.8, 0.05, -0.12), 0.18, 0.07), (*at(2.35, 0.1, 0.02), 0.09, 0.045), (*at(2.7, 0.14, 0.2), 0.03, 0.02)], 9, 4, WHITE * 0.75)
    for g in (-1, 1):
        for f_, w, h_ in ((2.62, 0.25, 0.42), (2.25, 0.32, 0.2), (1.9, 0.345, 0.24), (1.55, 0.375, 0.18), (1.2, 0.43, 0.22))[: 1 if LITE else 5]:
            spike(low, [at(f_, g * w * 0.95, -0.06), at(f_ + 0.03, g * w * 1.02, h_ * 0.6), at(f_ - 0.04, g * w * 0.96, h_ * 1.1)], 0.075 + h_ * 0.09, 6)
        # Spikes under the chin and at the jaw's angle.
        spike(low, [at(2.5, g * 0.13, -0.26), at(2.3, g * 0.16, -0.6), at(1.85, g * 0.18, -0.85)], 0.1, 6)
        spike(low, [at(0.35, g * 0.5, -0.32), at(-0.2, g * 0.72, -0.62), at(-0.85, g * 0.82, -0.72)], 0.16, 7)
    # The lowered jaw takes its frame from the hinge.
    b = math.radians(31)
    c_, s_ = math.cos(b), math.sin(b)
    hinge = np.array([0, 0.25, -0.28])
    J = np.eye(4)
    J[:3, :3] = np.array([[1, 0, 0], [0, c_, s_ * -1], [0, s_, c_]])
    J[:3, 3] = hinge
    low_, warm_ = Soup(), Soup()
    low_.merge(low, J)
    warm_.merge(lowwarm, J)
    q.merge(low_)
    warm.merge(warm_)
    # Cheeks of skin between the jaws.
    for g in (-1, 1):
        for sg in (-1, 1) if not LITE else ():
            p = [at(0.15, g * 0.62, -0.2), at(1.02, g * 0.5, -0.2), at(0.62, g * 0.5, -0.5), (J @ [g * 0.5, -0.85, -0.05, 1])[:3], (J @ [g * 0.58, -0.1, -0.05, 1])[:3]]
            q.add(np.array(p) + np.array([g * 0.015 * sg, 0, 0]), [[0, 1, 2], [0, 2, 4], [4, 2, 3]], (*WHITE * (0.75 if sg > 0 else 0.6), 0.0), n=np.tile([float(g * sg), 0, 0], (5, 1)))
        # Teeth of the upper jaw, the great fang in front.
        for f_, w, h_ in ((2.78, 0.21, 0.36), (2.5, 0.31, 0.62), (2.1, 0.335, 0.26), (1.8, 0.36, 0.34), (1.5, 0.4, 0.26), (1.2, 0.46, 0.3), (0.95, 0.52, 0.22))[: 2 if LITE else 7]:
            spike(q, [at(f_, g * w * 0.94, -0.1), at(f_ + 0.04, g * w * 1.03, -0.14 - h_ * 0.6), at(f_ - 0.05, g * w * 0.98, -0.16 - h_)], 0.07 + h_ * 0.1, 6)
        # Horns: two long ones that sweep back and up, a lower pair, a fan of spikes behind the cheek.
        spike(q, [at(0.15, g * 0.36, 0.25), at(-0.75, g * 0.72, 0.95), at(-1.9, g * 1.2, 1.35), at(-2.9, g * 1.55, 1.55), at(-3.7, g * 1.55, 2.25)], 0.33, 8, rings=13)
        spike(q, [at(-0.15, g * 0.55, 0.1), at(-1.0, g * 1.1, 0.3), at(-1.8, g * 1.5, 0.28), at(-2.5, g * 1.6, 0.65)], 0.21, 7)
        for f_, w, z, k_ in ((-0.5, 0.75, -0.2, 1.25), (-0.4, 0.8, -0.5, 1.1), (-0.15, 0.7, -0.78, 0.8))[: 1 if LITE else 3]:
            spike(q, [at(f_ + 0.25, g * (w - 0.34), z), at(f_ - 0.45 * k_, g * (w + 0.3 * k_), z - 0.03), at(f_ - 1.1 * k_, g * (w + 0.42 * k_), z + 0.1 * k_)], 0.15 * k_ ** 0.5, 7)
        spike(q, [at(0.6, g * 0.56, 0.5), at(0.3, g * 0.74, 0.92), at(-0.12, g * 0.8, 1.15)], 0.13, 7)
        if LITE:
            continue
        # Eyes: hollows cut deep under the brow, gilded once.
        e, out = at(0.99, g * 0.6, 0.16), unit(np.array([g * 0.86, -0.45, 0.1]))
        x = unit(np.cross([0, 0, 1.0], out))
        y = np.cross(out, x)
        t_ = np.arange(12) * math.tau / 12
        for (hw, hh), o, c in (((0.28, 0.16), 0.05, WHITE * 0.22), ((0.19, 0.105), 0.085, np.array(srgb(0xC9963A))), ((0.04, 0.1), 0.105, WHITE * 0.08)):
            ring = np.array([e + out * o + x * math.cos(t) * hw + y * math.sin(t) * hh * (1 if math.sin(t) < 0 else 0.75) for t in t_])
            q.add(np.concatenate([[e + out * (o + 0.03)], ring]), [[0, 1 + j, 1 + (j + 1) % 12] for j in range(12)], (*c, 0.0), n=np.tile(out, (13, 1)))
        dr.limb(q, [(*(e + out * 0.05 - x * 0.36 * g + y * 0.02), 0.05), (*(e + out * 0.16 + y * 0.17), 0.09), (*(e + out * 0.05 + x * 0.36 * g + y * 0.12), 0.05)], 7, 4, WHITE)
        n_ = at(2.86, g * 0.21, 0.1)
        v = np.array([n_ + unit([g, -0.75, 0.3]) * 0.03 + np.array([0, -1, 0]) * math.cos(t) * 0.1 + np.array([0, 0, 1]) * math.sin(t) * 0.055 for t in t_[::2]])
        q.add(np.concatenate([[v.mean(0)], v]), [[0, 1 + j, 1 + (j + 1) % 6] for j in range(6)], (*WHITE * 0.12, 0.0), n=np.tile(unit([g, -0.6, 0.3]), (7, 1)))
    spike(q, [at(2.55, 0, 0.12), at(2.48, 0, 0.5), at(2.1, 0, 0.82)], 0.17, 8)
    for i, f_ in enumerate((0.5, 0.95, 1.36, 1.72, 2.04)):
        z = float(np.interp(f_, [0.3, 0.9, 1.5, 2.1], [0.58, 0.44, 0.32, 0.25]))
        k = 1.0 - 0.12 * i
        spike(q, [at(f_ + 0.12, 0, z - 0.1), at(f_ - 0.1 * k, 0, z + 0.12), at(f_ - 0.5 * k, 0, z + 0.26 * k + 0.05)], 0.21 * k, 7, flat=0.5)
    # Scales on crown and cheeks.
    if not LITE:
        rnd = np.random.default_rng(8)
        up = np.where((n[:, 2] > 0.25) & (bone[:, 1] > -1.9) & (bone[:, 1] < 0.9))[0]
        rnd.shuffle(up)
        put_ = []
        for i in up:
            if all(np.linalg.norm(bone[i] - p) > 0.15 for p in put_):
                put_.append(bone[i])
                o, b_ = n[i], unit(np.array([bone[i][0] * 0.25, 1.0, 0.0]))
                b_ = unit(b_ - o * (b_ @ o))
                e = np.cross(o, b_)
                k = 0.115
                p = bone[i] + o * 0.004
                w_ = [p - b_ * k, p - e * k * 0.75, p + e * k * 0.75, p + b_ * k * 1.15 + o * 0.035, p + o * 0.045]
                q.add(np.array(w_), [[0, 1, 4], [0, 4, 2], [1, 3, 4], [2, 4, 3]], np.array([[*(WHITE * g), 0.0] for g in (0.7, 0.85, 0.85, 1.06, 1.0)]), n=unit(np.array([o - b_ * 0.4, o - e * 0.7, o + e * 0.7, o + b_ * 0.4, o])))
            if len(put_) > 150:
                break
    # The light: a fire on the tongue, tall flames that lean out of the mouth, a hot heart.
    fire(lamp, at(1.35, 0, -0.95), 1.0)
    # The palate glows with it.
    for sg in (1,):
        r = [[at(f_, w * u, -0.235 + 0.05 * (1 - u * u)) for u in np.linspace(-1, 1, 3 if LITE else 7)] for f_, w in ((0.2, 0.5), (0.8, 0.46), (1.4, 0.36), (2.0, 0.3), (2.6, 0.25))]
        from caldrath_way import smooth as sheet
        sheet(warm, r, (*WHITE * 0.72, 0.0), (0, 0, -1))
    # On the neck, bowed a little toward the ships.
    b = math.radians(7)
    M = np.eye(4)
    M[:3, :3] = np.array([[1, 0, 0], [0, math.cos(b), -math.sin(b)], [0, math.sin(b), math.cos(b)]]) * BIG
    M[:3, 3] = HEAD
    s.merge(q, M)
    h.merge(warm, M)
    g_.merge(lamp, M)
    return M


def fire(w, at, k):
    """Flames as closed drops, one in the other."""
    at = np.array(at, float)
    n = 5 if LITE else 9
    drops = [((0, 0, 0), 0.4, 1.0, (0.0, -0.1), FIRE_H)]
    if not LITE:
        drops += [((0.2, 0.1, 0.02), 0.2, 0.72, (0.1, 0.05), FIRE), ((-0.2, 0.05, 0.02), 0.22, 0.8, (-0.1, -0.1), FIRE), ((0.03, -0.27, 0.0), 0.2, 0.6, (0.05, -0.2), FIRE), ((0.0, 0.3, 0.0), 0.2, 0.6, (0.0, 0.1), FIRE)]
    for (x, y, z), r, h, (lx, ly), c in drops:
        rows = []
        for t in np.linspace(0, 1, 5 if LITE else 9):
            q = r * math.sin(math.pi * min(1, t * 0.86 + 0.1)) ** 0.8 * (1 - t) ** 0.35 + 0.004
            a = np.arange(n) * math.tau / n + t * 1.4
            rows.append(np.stack([at[0] + (x + lx * t * t + np.cos(a) * q) * k, at[1] + (y + ly * t * t + np.sin(a) * q) * k, np.full(n, at[2] + (z + (t - 0.12) * h) * k)], 1))
        dr.skin(w, rows, np.array(c[:3]), ends=False)


# ---------------------------------------------------------------- tower and rock


def tower(s, g):
    n = 14 if LITE else 32
    # Courses close enough to take the dragon's shade.
    zs = np.linspace(DECK, CROWN, 7 if LITE else 32)
    q = Soup()
    spin(q, [(float(wide(z)), float(z)) for z in zs], n, CARVED)
    s.merge(q)
    for z, out, h in ((DECK, 0.42, 0.55), (8.0, 0.2, 0.35), (16.4, 0.18, 0.32)):
        r = float(wide(z)) + out
        spin(s, [(r - out - 0.02, z - 0.1), (r - 0.03, z), (r, z + 0.05), (r, z + h - 0.06), (r - 0.06, z + h), (r - out - 0.05, z + h + 0.12)], n, PALE)
    # The crown: corbels, a walk, a parapet the dragon has its hands on. Merlons at the front only, some of them gone.
    r = float(wide(CROWN))
    c = 4.7
    if not LITE:
        for i in range(20):
            a = i * 18 + 9
            q = Soup()
            for k, (o, z0, z1) in enumerate(((0.45, CROWN -1.60, CROWN -1.10), (0.9, CROWN -1.10, CROWN -0.60), (1.35, CROWN -0.60, CROWN -0.10))):
                brick(q, I, -0.24, 0.24, -r - o, -r + 0.2, z0, z1, (*srgb(0xDCCFB6), 0.0))
                quad(q, (-0.24, -r - o, z0), (0.24, -r - o, z0), (0.24, -r, z0), (-0.24, -r, z0), (*srgb(0x9A8E7A), 0.0), (0, 0, -1))
            s.merge(q, turned(a))
    spin(s, [(r, CROWN -1.00 if LITE else CROWN -0.30), (c, CROWN -0.15), (c, CROWN +1.15), (c - 0.05, CROWN +1.22), (c - 0.55, CROWN +1.22), (c - 0.6, CROWN +1.15), (c - 0.6, CROWN +0.30), (0.01, CROWN +0.30)], n, CARVED, smooth_=False)
    spin(s, [(c, CROWN -0.20), (c + 0.13, CROWN -0.15), (c + 0.13, CROWN +0.10), (c, CROWN +0.16)], n, PALE, smooth_=False)
    rnd = np.random.default_rng(3)
    for i in range(16):
        a = i * 22.5 + 11.25
        near = abs((a - 180 + 180) % 360 - 180)
        if 60 < near < 130 or i in (1, 13):
            continue
        q, h = Soup(), rnd.uniform(0.75, 1.0) if i != 14 else 0.45
        cc.box(q, -0.55, 0.55, -c - 0.02, -c + 0.58, CROWN +1.15, CROWN +1.22 + h, CARVED, 0.06) if not LITE else brick(q, I, -0.55, 0.55, -c, -c + 0.56, CROWN +1.15, CROWN +1.22 + h, CARVED)
        if h > 0.7 and not LITE:
            cc.box(q, -0.64, 0.64, -c - 0.1, -c + 0.66, CROWN +1.22 + h, CROWN +1.42 + h, PALE, 0.05)
        s.merge(q, turned(a))
    # Windows up the stair, where no coil lies over them.
    for a, z, hw, tall in ((-90, 8.0, 0.42, 2.0), (-90, 17.4, 0.5, 2.9), (0, 7.6, 0.36, 1.9), (180, 11.6, 0.36, 1.9), (195, 19.2, 0.4, 2.0), (-20, 20.4, 0.4, 2.0)):
        q, w = Soup(), Soup()
        r0 = float(wide(z + tall / 2)) + 0.03
        import caldrath_academy as ac
        (ac.far_lancet if LITE else ac.near_lancet)(q, w, 0, 0, z, hw, tall, lights=1)
        M = turned(a + 90) @ turned(0, 0, -r0)
        s.merge(q, M)
        g.merge(w, M)
    # Stones that stand a little out of the wall, and some that have gone.
    for i in range(0 if LITE else 55):
        z = round(rnd.uniform(3.4, 22.0) / 0.44) * 0.44
        a = rnd.uniform(0, 360)
        w, h, o = rnd.uniform(0.6, 0.98), 0.43, rnd.uniform(0.02, 0.055)
        q = Soup()
        r0 = float(wide(z))
        quad_box(q, w / 2, h, r0, o, (*np.array(CARVED[:3]) * rnd.uniform(0.82, 1.04), 0.0))
        s.merge(q, turned(a, 0, 0, z))


def quad_box(s, hw, h, r, o, col):
    """One block's face standing `o` out of a round wall, its arrises broken."""
    b = min(0.05, o)
    f = -r - o
    v = [(-hw + b, f, b), (hw - b, f, b), (hw - b, f, h - b), (-hw + b, f, h - b)]
    e = [(-hw, -r + 0.05, 0), (hw, -r + 0.05, 0), (hw, -r + 0.05, h), (-hw, -r + 0.05, h)]
    quad(s, *v, col, (0, -1, 0))
    for i, n in enumerate(((0, -0.5, -1), (1, -0.5, 0), (0, -0.5, 1), (-1, -0.5, 0))):
        j = (i + 1) % 4
        quad(s, v[i], v[j], e[j], e[i], (*np.array(col[:3]) * (1.12 if i == 2 else 0.9), 0.0), n)


STAIR = [(0.0, 13.2), (DECK, 8.6)]


def door(s, g):
    """On the land side: a pointed door under the country's crest, a stair up to it with worn treads."""
    import caldrath_academy as ac
    q, w = Soup(), Soup()
    r = float(wide(3.6))
    y = -r - 0.62
    n = 3 if LITE else 8
    # A small porch set against the round.
    cc.wall(q, -1.75, 1.75, DECK - 0.1, DECK + 4.7, y, -r + 0.6, [(0, 0.85, DECK - 0.1, DECK + 1.7, 1.35)], CARVED, back=False, n=n)
    p = cc.pointed(0, 0.85, DECK + 1.7, 1.35, n)
    v = np.concatenate([[(0, y + 0.5, DECK + 1.0)], [(-0.85, y + 0.5, DECK)], [(a, y + 0.5, b) for a, b in p], [(0.85, y + 0.5, DECK)]])
    q.add(v, [[0, k, k + 1] for k in range(1, len(v) - 1)], WOOD, n=np.tile([0, -1.0, 0], (len(v), 1)))
    if not LITE:
        for x in (-0.55, -0.28, 0.0, 0.28, 0.55):
            brick(q, I, x - 0.012, x + 0.012, y + 0.46, y + 0.5, DECK, DECK + 2.9 - abs(x) * 0.9, (*np.array(WOOD[:3]) * 0.5, 0.0))
        for z in (DECK + 0.5, DECK + 1.6):
            brick(q, I, -0.8, 0.8, y + 0.43, y + 0.5, z, z + 0.09, IRON)
        spin(q, [(0.001, -0.02), (0.09, 0), (0.001, 0.02)], 8, BRONZE, (0.5, y + 0.4, DECK + 1.15))
        for k, c, wd, o in ((0.0, PALE, 0.28, 0.16), (0.28, cc.GOLD, 0.06, 0.12)):
            cc.moulding(q, 0, 0.85 + k, DECK, DECK + 1.7, 1.35 + k * 1.3, y, wd, o, c, n)
        for sg in (-1, 1):
            cc.horn(q, (sg * 1.6, y - 0.05, DECK + 4.55), (sg * 0.7, -0.5), 1.5, 0.24, cc.IVORY, 0.55, 5)
            ln = Soup()
            from caldrath_way import lamp
            lamp(ln, w, sg * 1.42, y - 0.42, DECK + 2.0, 0.8)
            q.merge(ln)
            brick(q, I, sg * 1.42 - 0.12, sg * 1.42 + 0.12, y - 0.62, y, DECK + 1.86, DECK + 2.0, PALE)
    # A little roof of slabs.
    for sg in (-1, 1):
        quad(q, (0, y - 0.25, DECK + 5.7), (sg * 2.0, y - 0.25, DECK + 4.55), (sg * 2.0, -r + 0.9, DECK + 4.55), (0, -r + 0.9, DECK + 5.7), PALE, (sg * 0.5, 0, 1))
        quad(q, (0, y - 0.25, DECK + 5.7), (sg * 2.0, y - 0.25, DECK + 4.55), (sg * 2.0, y - 0.25, DECK + 4.3), (0, y - 0.25, DECK + 5.4), PALE, (0, -1, 0))
    q.add(np.array([(-1.75, y, DECK + 4.6), (1.75, y, DECK + 4.6), (0, y, DECK + 5.6)]), [[0, 1, 2]], CARVED, n=np.tile([0, -1.0, 0], (3, 1)))
    cc.crest(q, I, 0, y - 0.02, DECK + 4.05, 1.15, (*srgb(0xB08A48), 0.0)) if not LITE else None
    # The stair. Each tread hollowed in its middle by feet.
    (z0, y0), (z1, y1) = STAIR
    m = 14
    if LITE:
        quad(q, (-1.5, -y0, z0), (1.5, -y0, z0), (1.5, -y1, z1), (-1.5, -y1, z1), (*CARVED_D[:3], 0.0), (0, -1, 2))
    else:
        for i in range(m):
            ya, yb, z = -y0 + (y0 - y1) * i / m, -y0 + (y0 - y1) * (i + 1) / m, z1 * (i + 1) / m
            dip = [0.0, 0.0, 0.035, 0.05, 0.035, 0.0, 0.0]
            xs = [-1.5, -1.0, -0.5, 0, 0.5, 1.0, 1.5]
            for (xa, da), (xb, db) in zip(zip(xs, dip), list(zip(xs, dip))[1:]):
                c = (*np.array(CARVED_D[:3]) * (1.08 - 0.1 * (abs(xa + xb) > 2.5)), 0.0)
                quad(q, (xa, ya - 0.02, z - da - 0.03), (xb, ya - 0.02, z - db - 0.03), (xb, ya + 0.03, z - db), (xa, ya + 0.03, z - da), (*np.array(c[:3]) * 1.12, 0.0), (0, -1, 1))
                quad(q, (xa, ya + 0.03, z - da), (xb, ya + 0.03, z - db), (xb, yb, z - db), (xa, yb, z - da), c, (0, 0, 1))
                quad(q, (xa, ya - 0.02, z - da - 0.03), (xb, ya - 0.02, z - db - 0.03), (xb, ya - 0.02, z - z1 / m - 0.06), (xa, ya - 0.02, z - z1 / m - 0.06), (*np.array(c[:3]) * 0.78, 0.0), (0, -1, 0))
    for sg in (-1, 1):
        x0, x1 = sorted((sg * 1.5, sg * 2.05))
        a, b = np.array([0, -y0 - 0.3, z0 + 0.55]), np.array([0, -y1, z1 + 0.65])
        for x, k in ((x0, -1), (x1, 1)):
            quad(q, (x, a[1], -2.5), (x, b[1], -2.5), (x, b[1], b[2]), (x, a[1], a[2]), CARVED, (k, 0, 0))
        quad(q, (x0, a[1], a[2]), (x1, a[1], a[2]), (x1, b[1], b[2]), (x0, b[1], b[2]), PALE, (0, -0.4, 1))
        quad(q, (x0, a[1], -2.5), (x1, a[1], -2.5), (x1, a[1], a[2]), (x0, a[1], a[2]), CARVED, (0, -1, 0))
        # A post at its foot, a claw of stone curled on it.
        cc.box(q, x0 - 0.12, x1 + 0.12, -y0 - 0.95, -y0 - 0.2, -2.5, 1.0, CARVED, 0.06)
        cc.box(q, x0 - 0.2, x1 + 0.2, -y0 - 1.03, -y0 - 0.12, 1.0, 1.16, PALE, 0.05)
        cc.horn(q, ((x0 + x1) / 2, -y0 - 0.5, 1.12), (0, -1), 1.15, 0.24, cc.IVORY, 0.5, 2 if LITE else 6)
    s.merge(q, turned(180))
    g.merge(w, turned(180))


def rock(s, lite):
    """What it stands on: a stump of layered rock, broken into ledges, a paved round on its top, eight buttresses."""
    n = 18 if lite else 50
    rnd = np.random.default_rng(12)
    a = (np.arange(n) + rnd.uniform(-0.25, 0.25, n)) * math.tau / n
    a = np.where(np.abs(np.mod(a - math.pi / 2 + math.pi, math.tau) - math.pi) < 0.2, np.arange(n) * math.tau / n, a)
    land = np.clip(np.sin(a) - 0.95, 0, 1) * 40
    land = np.clip(land, 0, 1)
    beds = [-8, -4.8, -2.3, -0.7, 1.15, 2.1] if not lite else [-8, -3.4, 0.2, 2.1]
    rows = []
    for l, (z0, z1) in enumerate(zip(beds, beds[1:])):
        # Each bed is broken into blocks of its own, some of which have slipped out.
        own, i = np.zeros(n), 0
        while i < n:
            w = 2 if lite else rnd.integers(2, 6)
            own[i : i + w] = rnd.uniform(-0.75, 0.55)
            if not lite:
                own[i] -= rnd.uniform(0.3, 0.9)
            i += w
        for z, back in ((z0 + 0.04, 0.25), (z0 + (z1 - z0) * 0.3, 0.0), (z0 + (z1 - z0) * 0.86, 0.02), (z1, 0.3)) if not lite else ((z0, 0.0), (z1 - 0.1, 0.3)):
            r = float(np.interp(z, [-8, -3, 0, 1.4, 2.1], [12.6, 10.9, 9.2, 8.2, 7.4]))
            d = np.stack([np.cos(a) * 5, np.sin(a) * 5, np.full(n, z * 0.3)], 1)
            k = r + (own + fbm(d, 0.42, 3, 7) * 1.4) * np.interp(z, [-8, 0.5, 2.1], [1.25, 0.8, 0.1]) - back + noise(d * 3, 1.0, l) * 0.16
            k = k * (1 - land) + (r - 0.5) * land
            h = z + (noise(d * 1.2, 1.0, 14 + l) * 0.28 if -7 < z < 1.9 else 0)
            rows.append(np.stack([np.cos(a) * k, np.sin(a) * k, np.broadcast_to(h, n)], 1))
    rows = np.array(rows)
    m = len(rows)
    f = np.array([[i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j] for i in range(m - 1) for j in range(n)])
    v = rows.reshape(-1, 3)
    # Hewn, not soft: every face its own tilt.
    q = np.concatenate([v[f[:, [0, 1, 2]]], v[f[:, [0, 2, 3]]]]).reshape(-1, 3)
    nn = np.cross(q[1::3] - q[0::3], q[2::3] - q[0::3])
    nn = unit(np.where((nn * (q[0::3] * [1, 1, 0] + [0, 0, 2.0])).sum(1, keepdims=True) < 0, -nn, nn))
    soft = unit(q * [1, 1, 0] + [0, 0, 2.5])
    c = np.array(ROCK[:3]) * (1 + 0.16 * noise(q[0::3], 0.7, 4)[:, None] + 0.14 * np.sin(q[0::3][:, 2:3] * 3.2 + 2 * noise(q[0::3], 0.3, 6)[:, None]))
    s.add(q, np.arange(len(q)).reshape(-1, 3), np.concatenate([np.repeat(c, 3, 0), np.zeros((len(q), 1))], 1), n=unit(np.repeat(nn, 3, 0) * 0.85 + soft * 0.15))
    spin(s, [(7.6, 1.9), (7.45, 2.25), (7.35, DECK - 0.02), (4.0, DECK)], n if lite else 36, (*srgb(0xCFC2AA), 0.75))
    # Buttresses, dragon's claws on them; the stair's side stays free.
    for i in range(8):
        d = i * 45 + 22.5 - 90
        q = Soup()
        for z0, z1, o0, o1 in ((-3, 3.4, 3.0, 2.55), (3.4, 6.4, 2.0, 0.35)) if i % 2 == 0 or lite else ((-3, 3.0, 2.5, 2.2), (3.0, 5.2, 1.7, 0.3)):
            r = 4.2
            w0, w1 = 0.62, 0.5
            b = [(-w0, -r - o0, z0), (w0, -r - o0, z0), (w1, -r - o1, z1), (-w1, -r - o1, z1)]
            quad(q, *b, CARVED, (0, -1, 0.3))
            for sg in (-1, 1):
                quad(q, (sg * w0, -r - o0, z0), (sg * w0, -r + 0.6, z0), (sg * w1, -r + 0.6, z1), (sg * w1, -r - o1, z1), CARVED, (sg, 0, 0))
            quad(q, (-w1, -r - o1, z1), (w1, -r - o1, z1), (w1, -r + 0.6, z1 + 0.5), (-w1, -r + 0.6, z1 + 0.5), PALE, (0, -0.4, 1))
            if not lite:
                cc.box(q, -w1 - 0.09, w1 + 0.09, -r - o1 - 0.1, -r + 0.3, z1 - 0.06, z1 + 0.14, PALE, 0.04)
        if i % 2 == 0:
            cc.horn(q, (0, -r - 2.3, 3.4), (0, -1), 1.5, 0.26, cc.IVORY, 0.42, 2 if lite else 6)
        s.merge(q, turned(d + 90))


# ---------------------------------------------------------------- all of it


def make(lite):
    """Stone, glass, warm stone."""
    global LITE
    import caldrath_academy as ac
    LITE = ac.LITE = lite
    s, g, h = Soup(), Soup(), Soup()
    parts = {}
    for name, build in (("rock", lambda: rock(s, lite)), ("tower", lambda: tower(s, g)), ("door", lambda: door(s, g)), ("body", lambda: body(s)), ("legs", lambda: legs(s)), ("wings", lambda: (wing(s, -1), wing(s, 1))), ("head", lambda: head(s, h, g))):
        before = s.tris() if s.f else 0
        build()
        parts[name] = s.tris() - before
    print("  lighthouse" + ("-lite" if lite else ""), parts)
    weather(s, 11, wet=-2.6)
    LITE = ac.LITE = False
    return s, g, None, h


def block():
    """From across the bay: rock, tower, a coil, two wings, a head."""
    s = Soup()
    spin(s, [(12, -8), (9, 0), (7.3, DECK), (4.7, DECK), (3.2, CROWN - 1), (4.7, CROWN), (4.7, CROWN + 1.2), (0.1, CROWN + 1.2)], 8, (*srgb(0xD6CBB6), 0.0), smooth_=False)
    global LITE
    LITE = True
    P, _, U, W, r_, _ = spine_line()
    LITE = False
    a = np.arange(5) * math.tau / 5
    rows = P[:, None] + (np.cos(a)[None, :, None] * U[:, None] + np.sin(a)[None, :, None] * W[:, None]) * r_[:, None, None]
    dr.skin(s, rows[4::2], WHITE * 0.88)
    rows = []
    for (y, w, z0, z1) in ((0.9, 1.0, -1.0, 1.0), (-1.4, 1.4, -0.5, 1.1), (-6.0, 0.65, -0.1, 0.4)):
        ring = np.array([(-w, y, z0), (w, y, z0), (w, y, z1), (-w, y, z1)]) + HEAD
        rows.append(ring)
    dr.skin(s, rows, WHITE * 0.95)
    dr.skin(s, [r * [0.9, 1, 0] + [0, 0, HEAD[2] - d] + np.array([[0, 0, -0.4], [0, 0, -0.4], [0, 0, 0.2], [0, 0, 0.2]]) for r, d in zip(rows, (0.9, 1.4, 3.0))], WHITE * 0.85)
    for sg in (-1, 1):
        dr.skin(s, [np.array([(sg * x + a * k, y + b * k, z) for a, b in ((-1, -1), (1, -1), (0, 1))]) for x, y, z, k in ((0.7, 0.2, 33.0, 0.5), (2.2, 3.6, 35.0, 0.35), (3.0, 7.2, 36.8, 0.02))], WHITE)
        for sd in (0.06, -0.06):
            for t in ([(8.6, 6.0, 31.5), (9.8, -0.6, 14.4), (10.8, 2.6, 11.0)], [(8.6, 6.0, 31.5), (10.8, 2.6, 11.0), (9.4, 6.0, 9.4)], [(8.6, 6.0, 31.5), (9.4, 6.0, 9.4), (4.6, 8.6, 11.6)], [(8.6, 6.0, 31.5), (4.6, 8.6, 11.6), (1.8, 6.8, 22.6)]):
                v = np.array(t) * [sg, 1, 1]
                n = unit(np.cross(v[1] - v[0], v[2] - v[0]))
                n = n if (n * [sg, 0.6, 0]).sum() > 0 else -n
                s.add(v + n * sd, [[0, 1, 2]], (*WHITE * (0.93 if sd > 0 else 0.75), 0.0), n=np.tile(n * np.sign(sd), (3, 1)))
    return s
