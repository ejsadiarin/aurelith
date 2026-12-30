"""Caldrath's stone knights (#265), after Astra's sheet 03 A: called by caldrath_castle.py.

`cd-knight`: the road's sentry, both hands on a sword, point down. `cd-giant-l` / `-r`: the two at the city's gate, heads
bowed, wings of a dragon on their helmets, hands on a shield shaped like a folded wing. Ten units from the street to the
crown of the head, the plinth's top at 2.2; they look to -y. The game makes them 7 to 46 m tall.
"""
import math

import numpy as np

import caldrath_castle as cc
from caldrath_castle import brick, moulding, put, quad, shade, spin, srgb, turned
from kit import Soup

SKIN = srgb(0xE9DEC9)
DEEP = srgb(0xC9BCA4)
DARK = (*srgb(0x2A2522), 0.0)
GILT = srgb(0xD9AE55)
UP = 2.2


def skin(s, rows, col, closed=True, shut=True, two=False):
    """A skin over rows of points (rows × around × 3), smooth."""
    rows = np.array(rows, float)
    m, n = rows.shape[:2]
    du = np.roll(rows, -1, 1) - np.roll(rows, 1, 1) if closed else np.gradient(rows, axis=1)
    dv = np.gradient(rows, axis=0)
    k = np.cross(du, dv)
    ln = np.linalg.norm(k, axis=2, keepdims=True)
    k = np.where(ln > 1e-9, k / np.maximum(ln, 1e-9), [0, 0, 1.0])
    if closed:
        out = rows - rows.mean(1, keepdims=True)
        if (k * out).sum() < 0:
            k = -k
    if two and (k * (rows - [0, 0.2, 0]) * [1, 1, 0]).sum() < 0:
        # An open sheet looks away from the body; its lining lies inside.
        k = -k
    f = []
    for i in range(m - 1):
        for j in range(n if closed else n - 1):
            a, b = i * n + j, i * n + (j + 1) % n
            f.append([a, b, b + n, a + n])
    c = np.array(col) if np.ndim(col) > 1 else np.tile(col, (m * n, 1))
    c = np.concatenate([c.reshape(-1, 3), np.zeros((m * n, 1))], 1)
    s.add(rows.reshape(-1, 3), f, c, n=k.reshape(-1, 3))
    if two:
        s.add(rows.reshape(-1, 3) - k.reshape(-1, 3) * 0.08, f, c * [0.8, 0.8, 0.8, 1], n=-k.reshape(-1, 3))
    if closed and shut:
        for row, sg in ((0, -1), (-1, 1)):
            axis = rows[-1].mean(0) - rows[0].mean(0)
            axis = axis / max(np.linalg.norm(axis), 1e-9) * sg
            v = np.concatenate([rows[row].mean(0)[None], rows[row]])
            s.add(v, [[0, 1 + j, 1 + (j + 1) % n] for j in range(n)], (*np.array(c[0][:3]), 0.0), n=np.tile(axis, (n + 1, 1)))


def ring(cx, cy, z, rx, ry, n, bend=lambda a: 1.0):
    a = np.arange(n) * math.tau / n - math.pi / 2
    k = np.array([bend(t) for t in a])
    return np.stack([cx + np.cos(a) * rx * k, cy + np.sin(a) * ry * k, np.full(n, z)], 1)


def limb(s, pts, n, col=SKIN):
    """A round limb through points (x, y, z, radius)."""
    pts = np.array(pts, float)
    d = np.gradient(pts[:, :3], axis=0)
    rows = []
    for p, t in zip(pts, d):
        t = t / np.linalg.norm(t)
        u = np.cross(t, [0, 1.0, 0.02])
        u /= np.linalg.norm(u)
        w = np.cross(t, u)
        a = np.arange(n) * math.tau / n
        rows.append(p[:3] + p[3] * (np.cos(a)[:, None] * u + np.sin(a)[:, None] * w))
    skin(s, rows, col)


def ball(s, x, y, z, rx, ry, rz, n, col=SKIN):
    skin(s, [ring(x, y, z + math.sin(t) * rz, max(0.01, math.cos(t)) * rx, max(0.01, math.cos(t)) * ry, n) for t in np.linspace(-1.5, 1.5, max(4, n // 2))], col)


def helm(s, n, winged):
    """The head about its own middle: a closed helm that comes to an edge in front, a slit for the eyes, a crest."""
    edge = lambda a: 1.0 + 0.2 * max(0.0, math.cos(a + math.pi / 2)) ** 6
    prof = ((-0.62, 0.33, 0.36), (-0.42, 0.43, 0.5), (-0.1, 0.48, 0.56), (0.18, 0.485, 0.57), (0.42, 0.42, 0.5), (0.6, 0.27, 0.34), (0.69, 0.05, 0.08))
    skin(s, [ring(0, 0, z, rx, ry, n * 2, edge) for z, rx, ry in prof], SKIN)
    for sg in (-1, 1):
        # One unbroken slit a side under a heavy brow, and the edge of the visor below it.
        p = lambda t, z, o: np.array([sg * math.sin(t) * 0.485 * o, -math.cos(t) * 0.57 * o * edge(-math.pi / 2 + t), z])
        line = np.linspace(0.02, 1.12, 9)
        for t0, t1 in zip(line, line[1:]):
            z0, z1 = 0.0 + 0.16 * t0, 0.0 + 0.16 * t1
            quad(s, p(t0, z0, 1.07), p(t1, z1, 1.07), p(t1, z1 + 0.13, 1.07), p(t0, z0 + 0.15, 1.07), DARK, (sg * math.sin(t0), -math.cos(t0), 0))
            for a, b, o0, o1, k in ((0.13, 0.2, 1.08, 1.2, 0.8), (0.2, 0.3, 1.2, 1.14, 1.12), (0.3, 0.46, 1.14, 0.98, 1.05), (-0.07, 0.0, 1.15, 1.07, 1.1), (-0.2, -0.07, 1.0, 1.15, 0.9)):
                quad(s, p(t0, z0 + a, o0), p(t1, z1 + a, o0), p(t1, z1 + b, o1), p(t0, z0 + b, o1), (*shade(SKIN, k), 0.0), (sg * math.sin(t0), -math.cos(t0), 0.2))
        for k in range(4):
            a = 0.3 + 0.17 * k
            quad(s, p(a, -0.42, 1.03), p(a + 0.06, -0.42, 1.03), p(a + 0.06, -0.26, 1.06), p(a, -0.26, 1.06), DARK, (sg * math.sin(a), -math.cos(a), 0))
    # The crest runs from the brow to the neck.
    a = np.linspace(-0.55, 2.4, 9)
    top = np.array([(0, -math.cos(t + math.pi / 2) * -0.0 - math.cos(t) * 0.0 + math.sin(t) * 0.62, 0.05 + math.cos(t) * 0.72) for t in a])
    low = top * [1, 0.84, 0.84]
    for sg in (-1, 1):
        for i in range(8):
            quad(s, low[i] + [sg * 0.07, 0, 0], low[i + 1] + [sg * 0.07, 0, 0], top[i + 1], top[i], (*shade(SKIN, 0.95), 0.0), (sg, 0, 0))
    if winged:
        for sg in (-1, 1):
            # Swept back along the head and up, as a dragon holds them before it folds them.
            root = np.array([sg * 0.45, -0.3, 0.16])
            tips = [np.array(q) * [sg, 1, 1] for q in ((0.78, 0.55, 1.5), (0.98, 1.25, 1.2), (0.98, 1.5, 0.66), (0.8, 1.25, 0.12), (0.56, 0.72, -0.2))]
            wing(s, root, tips, n, 0.1, np.array([sg, -0.3, 0.1]), 0.13)


def wing(s, root, tips, n, thick, face, hollow=0.2):
    """A dragon's wing: fingers from one root, skin hung between them in bows."""
    for i, t in enumerate(tips):
        mid = (root + t) / 2 + np.array(face) * 0.05
        limb(s, [(*root, thick * 1.5), (*mid, thick * 1.1), (*t, thick * 0.35)], max(5, n // 2), shade(SKIN, 1.03))
        if i == 0:
            continue
        p = tips[i - 1]
        steps = 6
        hem = []
        for j in range(steps + 1):
            u = j / steps
            q = p + (t - p) * u
            hem.append(q + (root - q) * hollow * 4 * u * (1 - u))
        for j in range(steps):
            for sg in (-1, 1):
                v = np.array([root, hem[j], hem[j + 1]]) + np.array(face) * 0.012 * sg
                s.add(v, [[0, 1, 2]], (*shade(SKIN, 0.9 if sg > 0 else 0.8), 0.0), n=np.tile(np.array(face) * sg / np.linalg.norm(face), (3, 1)))


def cape(s, n, wide, seed):
    """From the shoulders to the plinth in deep folds, open in front."""
    rows, cols = [], []
    many = n * 6 + 1
    for i, t in enumerate(np.linspace(0, 1, 9 if n > 8 else 5)):
        open_ = 0.95 - 0.28 * t
        a = np.linspace(open_, math.tau - open_, many)
        fold = np.sign(np.cos(a * 11 + seed)) * np.abs(np.cos(a * 11 + seed)) ** 0.7 * 0.55 + np.cos(a * 7 + seed * 2.3 + t * 0.7) * 0.45
        k = 1 + (0.05 + 0.12 * t) * fold
        rx, ry = 1.42 + (wide - 1.42) * t ** 1.3, 0.72 + (wide * 0.78 - 0.72) * t
        z = 6.42 - 6.3 * t + 0.16 * t * np.cos(a * 5 + seed)
        # Over the shoulders it lies on them.
        z = z - (0.35 * np.abs(np.sin(a)) if i == 0 else 0)
        rows.append(np.stack([np.sin(a) * rx * k, -np.cos(a) * ry * k + 0.1 + 0.25 * t, np.broadcast_to(z, a.shape)], 1))
        cols.append(np.array([shade(SKIN, 0.86 + 0.14 * f) for f in fold]))
    skin(s, rows, np.array(cols), closed=False, two=True)


def figure(giant, n):
    s = Soup()
    # Legs in plate, a fall of cloth over the thighs.
    for sg in (-1, 1):
        x = sg * 0.46
        limb(s, [(x, 0, 0.0, 0.3), (x, 0, 0.35, 0.23), (x, 0.06, 1.2, 0.33), (x, -0.02, 1.95, 0.27), (x * 0.92, -0.05, 2.3, 0.33), (x * 0.8, 0, 3.6, 0.45)], n)
        limb(s, [(x, 0.2, 0.17, 0.2), (x * 1.05, -0.3, 0.17, 0.23), (x * 1.12, -0.72, 0.08, 0.09)], n)
        ball(s, x, -0.17, 2.1, 0.27, 0.24, 0.3, n, shade(SKIN, 1.04))
    folds = lambda t: lambda a: 1 + 0.05 * t * math.cos(a * 9)
    skin(s, [ring(0, 0, 4.55, 0.74, 0.54, n * 2), ring(0, 0, 4.1, 0.85, 0.62, n * 2, folds(0.5)), ring(0, 0, 3.4, 0.98, 0.72, n * 2, folds(1.2)), ring(0, 0, 2.7, 1.06, 0.8, n * 2, folds(2.0))], shade(SKIN, 0.93))
    keel = lambda a: 1.0 + 0.1 * max(0.0, math.cos(a + math.pi / 2)) ** 5
    skin(s, [ring(0, 0, z, rx, ry, n * 2, keel) for z, rx, ry in ((4.4, 0.7, 0.5), (4.75, 0.74, 0.55), (5.3, 0.98, 0.7), (5.8, 1.12, 0.76), (6.2, 1.0, 0.62), (6.5, 0.5, 0.44), (6.75, 0.34, 0.34))], SKIN)
    skin(s, [ring(0, 0, z, 0.79, 0.6, n * 2) for z in (4.42, 4.62)], shade(SKIN, 1.06))
    # Arms to what the hands rest on.
    hand = (0.5, -1.36, 5.02) if giant else (0.17, -1.02, 4.72)
    for sg in (-1, 1):
        ball(s, sg * 1.22, 0, 6.02, 0.52, 0.5, 0.46, n, shade(SKIN, 1.03))
        ball(s, sg * 1.33, -0.02, 5.72, 0.44, 0.44, 0.34, n, shade(SKIN, 0.95))
        elbow = (1.62, -0.45, 4.95)
        limb(s, [(sg * 1.25, 0, 5.95, 0.33), (sg * 1.5, -0.2, 5.4, 0.29), (sg * elbow[0], elbow[1], elbow[2], 0.27), (sg * (elbow[0] + hand[0]) / 2, (elbow[1] + hand[1]) / 2 - 0.04, (elbow[2] + hand[2]) / 2, 0.29), (sg * (hand[0] + 0.24), hand[1] + 0.1, hand[2], 0.2)], n)
        ball(s, sg * elbow[0], elbow[1] + 0.03, elbow[2], 0.31, 0.31, 0.31, n, shade(SKIN, 1.05))
        z = hand[2] + (0.1 if sg > 0 and not giant else 0)
        ball(s, sg * hand[0], hand[1], z, 0.3, 0.25, 0.2, n)
        for k in range(4):
            x = sg * (hand[0] - 0.17 + 0.115 * k)
            limb(s, [(x, hand[1] - 0.12, z + 0.08, 0.075), (x, hand[1] - 0.27, z - 0.02, 0.07), (x, hand[1] - 0.26, z - 0.2, 0.05)], 5)
    cape(s, n, 2.45 if giant else 1.95, 1.3)
    # The mantle over the shoulders, two round clasps.
    drape = lambda a: 1 + 0.055 * math.cos(a * 9)
    skin(s, [ring(0, 0.04, 6.72, 0.42, 0.42, n * 2), ring(0, 0.04, 6.56, 0.8, 0.6, n * 2, drape), ring(0, 0.05, 6.3, 1.32, 0.78, n * 2, drape), ring(0, 0.05, 6.02, 1.56, 0.86, n * 2, drape)], shade(SKIN, 0.97), shut=False)
    for sg in (-1, 1):
        ball(s, sg * 0.62, -0.68, 6.2, 0.2, 0.14, 0.2, n, GILT)
    # Edges of the plates: collar, belt, breast, knees.
    for z, rx, ry in ((4.62, 0.82, 0.63), (4.42, 0.82, 0.63)):
        skin(s, [ring(0, 0, z + d, rx + o, ry + o, n * 2) for d, o in ((-0.05, 0), (0, 0.05), (0.05, 0))], shade(SKIN, 1.1))
    for sg in (-1, 1):
        limb(s, [(sg * 0.05, -0.78, 5.0, 0.03), (sg * 0.5, -0.7, 5.12, 0.045), (sg * 0.88, -0.42, 5.4, 0.03)], 5, shade(SKIN, 1.1))
        for z, r in ((1.45, 0.335), (1.75, 0.31), (0.42, 0.26)):
            limb(s, [(sg * 0.46, 0.05, z - 0.03, r), (sg * 0.46, 0.05, z, r + 0.045), (sg * 0.46, 0.05, z + 0.03, r)], n, shade(SKIN, 1.08))
    # The head, bowed.
    q = Soup()
    helm(q, n, giant)
    a = math.radians(21 if giant else 9)
    c, k = math.cos(a), math.sin(a)
    big = 1.2 if giant else 1.08
    M = np.array([[1, 0, 0, 0], [0, c, -k, -0.2 if giant else -0.06], [0, k, c, 7.24], [0, 0, 0, 1.0]])
    M[:3, :3] *= big
    s.merge(q, M)
    if giant:
        shield(s, n)
    else:
        sword(s, n)
    return s


def sword(s, n):
    y = -1.06
    ball(s, 0, y, 5.12, 0.15, 0.15, 0.15, n, GILT)
    limb(s, [(0, y, 5.05, 0.08), (0, y, 4.1, 0.09)], max(5, n // 2))
    limb(s, [(-0.82, y, 3.9, 0.07), (-0.4, y, 4.02, 0.11), (0, y, 4.05, 0.17), (0.4, y, 4.02, 0.11), (0.82, y, 3.9, 0.07)], max(5, n // 2), GILT)
    v = lambda x, d, z: (x, y + d, z)
    for sx in (-1, 1):
        for sy in (-1, 1):
            quad(s, v(0, sy * 0.09, 4.0), v(sx * 0.21, 0, 4.0), v(sx * 0.16, 0, 0.5), v(0, sy * 0.08, 0.5), (*shade(SKIN, 1.02), 0.0), (sx * 0.4, sy, 0))
            s.add(np.array([v(0, sy * 0.08, 0.5), v(sx * 0.16, 0, 0.5), v(0, 0, 0.0)]), [[0, 1, 2]], (*SKIN, 0.0), n=np.tile([sx * 0.37, sy * 0.93, 0], (3, 1)))


def shield(s, n):
    """A folded wing as tall as a man's chest: the arm along the top and down the outer side, fingers fanning to a bowed hem."""
    place = lambda u, v: np.array([u, -1.5 - 0.16 * (1 - (u / 1.9) ** 2) - 0.05 * (5 - v) * 0.6, v])
    root = (1.55, 4.75)
    tips = [(-1.75, 5.2), (-1.72, 3.55), (-1.05, 2.0), (0.62, 0.05)]
    face = (*shade(SKIN, 0.96), 0.0)
    for i in range(1, 4):
        p, t = np.array(tips[i - 1]), np.array(tips[i])
        hem = []
        for u in np.linspace(0, 1, 8):
            q = p + (t - p) * u
            hem.append(q + (np.array(root) - q) * 0.17 * 4 * u * (1 - u))
        for (a, b) in zip(hem, hem[1:]):
            r = np.array(root)
            for e0, e1 in zip(np.linspace(0, 1, 5), np.linspace(0, 1, 5)[1:]):
                pts = [place(*(r + (a - r) * e0)), place(*(r + (a - r) * e1)), place(*(r + (b - r) * e1)), place(*(r + (b - r) * e0))]
                quad(s, *pts, face, (0, -1, 0))
                quad(s, *[p_ + [0, 0.22, 0] for p_ in pts], (*shade(SKIN, 0.75), 0.0), (0, 1, 0))
            e, f = place(*a), place(*b)
            quad(s, e, f, f + [0, 0.22, 0], e + [0, 0.22, 0], (*shade(SKIN, 0.88), 0.0), (-0.7, 0, -0.7))
    # The outer side bows out from the root to the tip.
    side = [np.array(root) * (1 - u) + np.array(tips[3]) * u + np.array([0.75 * 4 * u * (1 - u) * 0.6, 0]) for u in np.linspace(0, 1, 9)]
    for a, b in zip(side, side[1:]):
        r = np.array(root) * 0.45 + np.array(tips[3]) * 0.55
        pts = np.array([place(*r), place(*a), place(*b)])
        s.add(pts, [[0, 1, 2]], face, n=np.tile([0, -1.0, 0], (3, 1)))
        s.add(pts + [0, 0.22, 0], [[0, 2, 1]], (*shade(SKIN, 0.75), 0.0), n=np.tile([0, 1.0, 0], (3, 1)))
    limb(s, [(*place(*p), 0.12 - 0.008 * i) for i, p in enumerate(side)], max(6, n // 2), shade(SKIN, 1.05))
    for i, t in enumerate(tips[:3]):
        line = [np.array(root) + (np.array(t) - np.array(root)) * u + np.array([0, 0.22 * math.sin(math.pi * u)]) for u in np.linspace(0, 1, 6)]
        limb(s, [(*place(*p), (0.15 if i == 0 else 0.1) * (1 - 0.6 * k / 5)) for k, p in enumerate(line)], max(6, n // 2), shade(SKIN, 1.05))
    ball(s, *place(*root), 0.24, 0.2, 0.24, n, shade(SKIN, 1.08))


def plinth(s, lite):
    r = 2.3
    spin(s, [(r * 1.06, -2.5), (r * 1.06, 0.28), (r * 0.97, 0.42), (r * 0.94, 1.72), (r * 1.04, 1.88), (r * 1.04, UP), (0.01, UP)], 8, cc.STONE, smooth_=False, turn=math.pi / 8)
    if lite:
        return
    y = -r * 0.955 * math.cos(math.pi / 8)
    for k in range(8):
        q = Soup()
        for x in (-0.4, 0.4):
            moulding(q, x, 0.31, 0.5, 0.85, 0.62, y, 0.08, 0.05, cc.PALE, 4)
        s.merge(q, turned(45 * k))


def carve(s):
    """Light can't reach into folds and under arms: worked out once, kept in the colours."""
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree

    v, k, f = s.verts(), np.concatenate(s.n), []
    for q in s.f:
        f += [list(map(int, t)) for t in q]
    tree = BVHTree.FromPolygons([tuple(map(float, p)) for p in v], f)
    rnd = np.random.default_rng(3)
    rays = rnd.normal(size=(40, 3))
    rays /= np.linalg.norm(rays, axis=1, keepdims=True)
    seen = {}
    lit = np.empty(len(v))
    for i, (p, n) in enumerate(zip(v, k)):
        key = (*np.round(p, 2), *np.round(n, 1))
        if key not in seen:
            d = rays * np.sign(rays @ n)[:, None] + n * 0.35 + [0, 0, 0.25]
            at = Vector(p + n * 0.045)
            seen[key] = np.mean([tree.ray_cast(at, Vector(q), 2.2)[0] is None for q in d])
        lit[i] = seen[key]
    at = 0
    for c in s.c:
        k_ = lit[at : at + len(c)]
        at += len(c)
        # Warm in the depths, so that a shadow is stone and not dirt.
        c[:, :3] = c[:, :3] * (np.array([0.42, 0.36, 0.34]) + (1.04 - np.array([0.42, 0.36, 0.34])) * np.clip(k_ * 1.12, 0, 1)[:, None] ** 0.9)


def make():
    for name, giant in (("cd-knight", False), ("cd-giant", True)):
        for tag, n in (("", 14 if giant else 10), ("-lite", 6)):
            if giant and tag:
                continue
            up = np.eye(4)
            up[2, 3] = UP
            for hand, mirror in (("-l", 1), ("-r", -1)) if giant else (("", 1),):
                s = Soup()
                plinth(s, bool(tag))
                s.merge(figure(giant, n), up)
                s.c = [np.array(c, np.float32) for c in s.c]
                carve(s)
                if mirror < 0:
                    s.v = [v * [-1, 1, 1] for v in s.v]
                    s.n = [k * [-1, 1, 1] for k in s.n]
                put(name + hand + tag, s)
