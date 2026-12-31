"""What Caldrath sells (#274): fruit, vegetables, bread, meat, cloth and flowers one knows by their shape, not by their colour.

Everything is drawn into a soup at a place `at` with a size of its own, the size of the real thing in metres. Used by the
market's stalls (caldrath_city.py), the open shops in the houses (`shopfront`, caldrath.py) and the crates beside them.
"""
import math

import numpy as np

import caldrath_bloom as bloom
from build import shade
from highbell import quad, spin
from kit import Soup, srgb

TAU = math.tau


def col(h, k=1.0):
    return (*shade(srgb(h), k), 0.0)


def pose(x=0.0, y=0.0, z=0.0, turn=0.0, tip=0.0, roll=0.0, k=1.0):
    """Stands at x, y, z; tipped over by `tip` (about x), then `roll` (about y), then turned (about z)."""
    ct, st, cp, sp, cr, sr = math.cos(turn), math.sin(turn), math.cos(tip), math.sin(tip), math.cos(roll), math.sin(roll)
    Z = np.array([[ct, -st, 0], [st, ct, 0], [0, 0, 1.0]])
    X = np.array([[1, 0, 0], [0, cp, -sp], [0, sp, cp]])
    Y = np.array([[cr, 0, sr], [0, 1, 0], [-sr, 0, cr]])
    M = np.eye(4)
    M[:3, :3] = Z @ Y @ X * k
    M[:3, 3] = (x, y, z)
    return M


def body(s, rings, sides, paint, bend=None, rib=0.0, ribs=0):
    """A turned body of (radius, height) whose colour is painted: `paint(u, t)` for the way round and up (0 to 1). `rib`: how deep it is furrowed."""
    m = len(rings)
    a = np.arange(sides + 1) / sides
    v, c = [], []
    for i, (r, z) in enumerate(rings):
        t = i / (m - 1)
        k = r * (1 + rib * (np.abs(np.cos(a * math.pi * (ribs or 1))) - 0.6)) if rib else np.full(sides + 1, r)
        p = np.stack([np.cos(a * TAU) * k, np.sin(a * TAU) * k, np.full(sides + 1, z)], 1)
        if bend:
            p = p + np.array(bend(t))
        v.append(p)
        c += [(*np.clip(paint(u, t), 0, 1)[:3], 0.0) for u in a]
    v = np.array(v)
    du, dv = np.gradient(v, axis=1), np.gradient(v, axis=0)
    du[:, 0] = du[:, -1] = (v[:, 1] - v[:, -2]) / 2
    n = np.cross(du, dv)
    ln = np.linalg.norm(n, axis=2, keepdims=True)
    mid = v[:, :-1].mean(1, keepdims=True)
    out = v - v[:, :-1].reshape(-1, 3).mean(0)
    n = np.where(ln > 1e-9, n / np.maximum(ln, 1e-9), out / np.maximum(np.linalg.norm(out, axis=2, keepdims=True), 1e-9))
    if (n * (v - mid)).sum() < 0:
        n = -n
    w = sides + 1
    f = [[i * w + j, i * w + j + 1, (i + 1) * w + j + 1, (i + 1) * w + j] for i in range(m - 1) for j in range(sides)]
    s.add(v.reshape(-1, 3), f, np.array(c), n=n.reshape(-1, 3))


def two(a, b, f):
    """Paint from one colour to another by `f(u, t)`."""
    a, b = np.array(srgb(a)), np.array(srgb(b))
    return lambda u, t: a + (b - a) * min(1.0, max(0.0, f(u, t)))


def leaf(s, p, d, long, wide, c, droop=0.25):
    """One folded leaf from p along d."""
    p, d = np.array(p, float), np.array(d, float)
    d /= np.linalg.norm(d)
    side = np.cross(d, [0, 0, 1.0])
    side = np.array([1.0, 0, 0]) if np.linalg.norm(side) < 1e-3 else side / np.linalg.norm(side)
    up = np.cross(side, d)
    mid, tip = p + d * long * 0.5 + up * long * 0.12, p + d * long - up * long * droop
    for sg in (-1, 1):
        e = mid + side * wide * 0.5 * sg + up * wide * 0.16
        n = up - side * sg * 0.4
        s.add(np.array([p, e, tip, mid]), [[0, 1, 2], [0, 2, 3]], (*shade(c[:3], 1.08 if sg > 0 else 0.86), 0.0), n=np.tile(n / np.linalg.norm(n), (4, 1)))


# ---------------------------------------------------------------- fruit


def apple(s, M, rnd, green=False):
    """Broad shoulders, a dimple with a stalk, one cheek red, and a leaf now and then."""
    q = Soup()
    r = 0.043
    a, b = (0x9DBB3C, 0xC7CF55) if green else (0xD8B045, 0xBE2A22)
    turn = rnd.random()
    body(q, [(0.012, -0.034), (0.03, -0.036), (0.041, -0.012), (r, 0.012), (0.034, 0.034), (0.016, 0.038), (0.003, 0.025)], 8, two(a, b, lambda u, t: 0.72 + 0.5 * math.cos((u - turn) * TAU) - 0.7 * (t > 0.95)))
    quad(q, (-0.003, 0, 0.026), (0.003, 0, 0.026), (0.008, 0.004, 0.058), (0.003, 0.004, 0.058), col(0x5A3B22), (0, -1, 0.2))
    if rnd.random() < 0.4:
        leaf(q, (0.004, 0, 0.045), (1, 0.4, 0.35), 0.05, 0.026, col(0x5B8A36))
    s.merge(q, M)


def pear(s, M, rnd):
    q = Soup()
    body(q, [(0.012, -0.045), (0.036, -0.04), (0.045, -0.012), (0.038, 0.016), (0.023, 0.04), (0.017, 0.058), (0.004, 0.066)], 8, two(0x86A02E, 0xCF9226, lambda u, t: 0.5 + 0.5 * math.cos(u * TAU)))
    quad(q, (-0.003, 0, 0.062), (0.003, 0, 0.062), (0.014, 0, 0.09), (0.009, 0, 0.09), col(0x5A3B22), (0, -1, 0))
    s.merge(q, M)


def mango(s, M, rnd):
    """Long and flat like a kidney with a beak at one end, green running into gold and red."""
    q = Soup()
    paint = lambda u, t: np.array(srgb(0x6E9438)) * (1 - t) + np.array(srgb(0xEFA52E)) * t + np.array([0.4, -0.08, -0.05]) * max(0.0, math.cos((u - 0.2) * TAU)) * math.sin(math.pi * t)
    body(q, [(0.004, -0.075), (0.03, -0.062), (0.044, -0.03), (0.047, 0.005), (0.04, 0.04), (0.024, 0.062), (0.003, 0.07)], 9, paint, bend=lambda t: (0.026 * math.sin(math.pi * t) - 0.012 * (t < 0.1), 0, 0))
    for v in q.v:
        v[:, 1] *= 0.74
    s.merge(q, M)


def orange(s, M, rnd, lemon=False):
    q = Soup()
    if lemon:
        body(q, [(0.004, -0.05), (0.012, -0.042), (0.03, -0.024), (0.034, 0), (0.029, 0.024), (0.012, 0.041), (0.005, 0.05)], 8, two(0xE7C62E, 0xF2DA55, lambda u, t: t))
    else:
        body(q, [(0.004, -0.04), (0.028, -0.03), (0.041, 0), (0.028, 0.03), (0.005, 0.037)], 8, two(0xE27A1C, 0xF29A35, lambda u, t: t))
        for i in range(5):
            leaf(q, (0, 0, 0.037), (math.cos(i * 1.257), math.sin(i * 1.257), 0.1), 0.012, 0.008, col(0x4D7A33), 0)
    s.merge(q, M)


def grapes(s, M, rnd, c=0x5E2F6E):
    """A bunch: broad at the shoulders, one berry at its tip, bloom on the berries, a stalk and a leaf."""
    q = Soup()
    n = 19
    for i in range(n):
        t = i / (n - 1)
        r = 0.052 * (1 - t) ** 0.7
        a = i * 2.39996
        k = 0.0185 * rnd.uniform(0.9, 1.1)
        p = (math.cos(a) * r, math.sin(a) * r * 0.75, 0.055 - 0.16 * t)
        tone = rnd.uniform(0.75, 1.25)
        spin(q, [(0.001, -k), (k * 0.86, -k * 0.5), (k * 0.86, k * 0.5), (0.001, k)], 5, col(c, tone), p)
    quad(q, (-0.004, 0, 0.05), (0.004, 0, 0.05), (0.004, 0, 0.1), (-0.004, 0, 0.1), col(0x6D5130), (0, -1, 0))
    for d in ((1, -0.3, 0.2), (-0.8, -0.5, 0.3)):
        leaf(q, (0, 0, 0.075), d, 0.085, 0.075, col(0x6B9440))
    s.merge(q, M)


def melon(s, M, rnd, cut=False):
    """Striped dark on light; cut open it shows red flesh, a pale rind and its seeds."""
    q = Soup()
    dark, light = np.array(srgb(0x2F5B2C)), np.array(srgb(0x8DB05A))
    if not cut:
        body(q, [(0.01, -0.12), (0.075, -0.1), (0.118, -0.045), (0.125, 0.01), (0.105, 0.065), (0.06, 0.1), (0.01, 0.112)], 20, lambda u, t: dark if int(u * 20 + 0.5) % 2 else light)
    else:
        n = 14
        rim = [(math.cos(math.pi * (1 + i / n)) * 0.125, math.sin(math.pi * (1 + i / n)) * 0.115) for i in range(n + 1)]
        for y, sg in ((-0.028, -1), (0.028, 1)):
            for r0, r1, c in ((0.0, 0.8, 0xD8443C), (0.8, 0.89, 0xE9E2B4), (0.89, 1.0, 0x3C6B32)):
                for (a, b), (d, e) in zip(rim, rim[1:]):
                    quad(q, (a * r0, y, b * r0), (d * r0, y, e * r0), (d * r1, y, e * r1), (a * r1, y, b * r1), col(c), (0, sg, 0))
            for i in range(7):
                a = math.pi * (1.14 + 0.72 * i / 6)
                x, z = math.cos(a) * 0.066, math.sin(a) * 0.066
                quad(q, (x - 0.004, y + sg * 0.001, z), (x, y + sg * 0.001, z - 0.008), (x + 0.004, y + sg * 0.001, z), (x, y + sg * 0.001, z + 0.006), col(0x2A1A14), (0, sg, 0))
        for i, ((a, b), (d, e)) in enumerate(zip(rim, rim[1:])):
            quad(q, (a, -0.028, b), (d, -0.028, e), (d, 0.028, e), (a, 0.028, b), (*(dark if i % 2 else light), 0.0), (a, 0, b))
        quad(q, (-0.125, -0.028, 0), (0.125, -0.028, 0), (0.125, 0.028, 0), (-0.125, 0.028, 0), col(0xDE5148), (0, 0, 1))
    s.merge(q, M)


def pumpkin(s, M, rnd, k=1.0):
    q = Soup()
    a, b = np.array(srgb(0xD9771F)), np.array(srgb(0xF0A23A))
    body(q, [(0.02, -0.075), (0.095, -0.066), (0.135, -0.02), (0.135, 0.025), (0.09, 0.066), (0.03, 0.062), (0.012, 0.05)], 24, lambda u, t: a + (b - a) * (0.5 + 0.5 * math.cos(u * TAU * 8)) * (0.4 + 0.6 * t), rib=0.16, ribs=8)
    spin(q, [(0.022, 0.05), (0.013, 0.075), (0.017, 0.105), (0.001, 0.108)], 5, col(0x7A7A3E))
    s.merge(q, M @ np.diag([k, k, k, 1.0]))


def carrots(s, M, rnd, c=0xE07A24):
    """A bunch tied under its green."""
    q = Soup()
    for i in range(6):
        x = (i - 2.5) * 0.026
        z = 0.018 * (i % 2)
        body(q, [(0.002, 0), (0.009, 0.05), (0.016, 0.12), (0.019, 0.16), (0.006, 0.17)], 6, two(c, c, lambda u, t: 0) if i % 2 else two(c, 0xF09A45, lambda u, t: t), bend=lambda t, x=x, z=z: (x * (1.5 - 0.9 * t), z, 0))
    for i in range(9):
        a = i * 2.4
        leaf(q, (0.02 * math.cos(a), 0.012 * math.sin(a), 0.165), (0.34 * math.cos(a), 0.3 * math.sin(a), 1), rnd.uniform(0.1, 0.16), 0.03, col((0x4F8A35, 0x6AA544)[i % 2]), 0.1)
    s.merge(q, M @ pose(tip=-math.pi / 2))


def cabbage(s, M, rnd):
    q = Soup()
    spin(q, [(0.02, -0.07), (0.07, -0.04), (0.082, 0.005), (0.06, 0.055), (0.001, 0.075)], 9, col(0xA9C77A))
    for i in range(11):
        a = i * 2.39996
        up = -0.2 + 1.1 * i / 10
        d = np.array([math.cos(a), math.sin(a), up])
        d /= np.linalg.norm(d)
        side = np.cross(d, [0, 0, 1.0])
        side /= np.linalg.norm(side)
        t = np.cross(side, d)
        c = d * 0.075
        # A cupped leaf: pale rib, wavy pale rim standing off.
        pts = [c - t * 0.06, c + side * 0.06 - t * 0.02 + d * 0.012, c + side * 0.05 + t * 0.045 + d * 0.028, c + t * 0.07 + d * 0.014, c - side * 0.05 + t * 0.045 + d * 0.028, c - side * 0.06 - t * 0.02 + d * 0.012, c + d * 0.012]
        k = np.array([col(0xD6E3B0), col(0x86B05A), col(0x9CC06A), col(0xB4D080), col(0x9CC06A), col(0x7BA550), col(0xCFE0A6)])
        q.add(np.array(pts), [[6, 0, 1], [6, 1, 2], [6, 2, 3], [6, 3, 4], [6, 4, 5], [6, 5, 0]], k, n=np.tile(d, (7, 1)))
    s.merge(q, M)


def onion(s, M, rnd, c=0xC0703A):
    q = Soup()
    body(q, [(0.004, -0.032), (0.025, -0.026), (0.037, -0.004), (0.03, 0.018), (0.011, 0.034), (0.005, 0.055), (0.001, 0.062)], 8, two(c, 0xE0B070, lambda u, t: 0.25 + 0.4 * (int(u * 8) % 2) + 0.4 * t))
    s.merge(q, M)


# ---------------------------------------------------------------- bread, cheese, meat


def batard(s, M, rnd, k=1.0):
    """A long loaf, scored three times, pale where it burst open, flour on its back."""
    q = Soup()
    crust, burst = np.array(srgb(0xB5702E)), np.array(srgb(0xEBC788))
    paint = lambda u, t: crust * (0.8 + 0.5 * math.sin(math.pi * t)) if not (0.13 < u < 0.37 and 0.18 < t < 0.85 and int(t * 11) % 3 == 1) else burst
    body(q, [(0.004, -0.15), (0.032, -0.135), (0.05, -0.1), (0.059, -0.06), (0.062, -0.02), (0.062, 0.02), (0.059, 0.06), (0.05, 0.1), (0.032, 0.135), (0.004, 0.15)], 10, paint)
    for v in q.v:
        v[:, 1] = np.maximum(v[:, 1] * 0.85, -0.036)
    # Its own y is up.
    s.merge(q, M @ np.array([[0, 0, k, 0], [k, 0, 0, 0], [0, k, 0, 0.036 * k], [0, 0, 0, 1.0]]))


def boule(s, M, rnd):
    """A round loaf with a cross cut into it."""
    q = Soup()
    crust, burst = np.array(srgb(0xA9642A)), np.array(srgb(0xE9C184))
    body(q, [(0.05, 0), (0.092, 0.018), (0.095, 0.045), (0.075, 0.075), (0.045, 0.09), (0.002, 0.096)], 16, lambda u, t: burst if t > 0.55 and int(u * 16 + 0.5) % 4 == 0 else crust * (0.75 + 0.45 * t))
    s.merge(q, M)


def pretzel(s, M, rnd):
    q = Soup()
    # Two ends pressed on a bow, crossed and twisted once: half of it, then its mirror.
    half = [(0, -0.052), (0.03, -0.05), (0.058, -0.03), (0.07, 0.002), (0.062, 0.032), (0.038, 0.045), (0.016, 0.034), (0.002, 0.01), (-0.014, -0.012), (-0.03, -0.03), (-0.038, -0.044)]
    p = [np.array([x, 0.007 * (k > 6) * (1 if k % 2 else -0.4) - 0.006 * (k > 8), z]) for k, (x, z) in enumerate(half)]
    p = [q * (-1, 1, 1) + (0, -0.008 * (k < 5), 0) for k, q in enumerate(reversed(p))] + p[1:]
    n = len(p) - 1
    for i in range(n):
        a, b = p[i], p[i + 1]
        d = (b - a) / np.linalg.norm(b - a)
        u = np.cross(d, [0, 1.0, 0])
        for ang in range(4):
            x, y = [math.cos((ang + e) * math.pi / 2) * u + math.sin((ang + e) * math.pi / 2) * np.array([0, 1.0, 0]) for e in (0, 1)]
            quad(q, a + x * 0.013, b + x * 0.013, b + y * 0.013, a + y * 0.013, col(0x9A5522, 1.15 if ang in (0, 3) else 0.9), x + y)
    s.merge(q, M)


def wheel(s, M, rnd, cut=True, c=0xE5B844):
    """A cheese with a waxed rind; a wedge is gone, holes in its yellow flesh."""
    q = Soup()
    n, r, h = 18, 0.115, 0.075
    gap = 3 if cut else 0
    a = [i * TAU / n for i in range(n + 1)]
    for i in range(gap, n):
        p, e = [np.array([math.cos(t) * r, math.sin(t) * r, 0]) for t in (a[i], a[i + 1])]
        up = np.array([0, 0, h])
        quad(q, p, e, e + up, p + up, col(c, 0.72), p)
        q.add(np.array([up, p + up, e + up]), [[0, 1, 2]], col(c, 0.92), n=np.tile([0, 0, 1.0], (3, 1)))
    if cut:
        for t, sg in ((a[0], 1), (a[gap], -1)):
            d = np.array([math.cos(t), math.sin(t), 0])
            m = np.array([-math.sin(t), math.cos(t), 0]) * sg
            quad(q, (0, 0, 0), d * r, d * r + (0, 0, h), (0, 0, h), col(0xF6DC86), m)
            for u, v, k in ((0.3, 0.5, 0.012), (0.62, 0.3, 0.009), (0.7, 0.7, 0.013)):
                c0 = d * r * u + np.array([0, 0, h * v]) + m * 0.001
                quad(q, c0 - d * k, c0 - (0, 0, k), c0 + d * k, c0 + (0, 0, k), col(0xC9973A), m)
    s.merge(q, M)


def roast(s, M, rnd, k=1.0):
    """The big meat: a joint on its bone, dark and shining, paler where it was cut."""
    q = Soup()
    paint = lambda u, t: np.array(srgb(0x7E3B1C)) * (0.85 + 0.45 * math.sin(math.pi * t)) * (1.16 if int(u * 10 + t * 4) % 3 == 0 else 0.95)
    body(q, [(0.045, -0.1), (0.075, -0.085), (0.092, -0.03), (0.082, 0.03), (0.05, 0.085), (0.024, 0.12), (0.016, 0.125)], 10, paint)
    spin(q, [(0.001, -0.101), (0.03, -0.1), (0.048, -0.099)], 10, col(0xD08A6A))
    spin(q, [(0.001, -0.103), (0.012, -0.102)], 6, col(0xF1E4C8))
    spin(q, [(0.012, 0.1), (0.011, 0.18), (0.021, 0.19), (0.019, 0.212), (0.001, 0.215)], 6, col(0xF1E7D0))
    s.merge(q, M @ np.diag([k, k, k, 1.0]))


def sausages(s, M, rnd, n=5):
    """A string of them, hung in a bow."""
    q = Soup()
    for i in range(n):
        t = (i + 0.5) / n
        x = (t - 0.5) * 0.3
        z = -0.17 * math.sin(math.pi * t)
        slope = -0.17 * math.pi * math.cos(math.pi * t) / 0.3
        spin_ = Soup()
        body(spin_, [(0.003, -0.05), (0.016, -0.04), (0.02, 0), (0.016, 0.04), (0.003, 0.05)], 6, two(0x7F3423, 0xA85038, lambda u, t: 0.5 + 0.5 * math.cos(u * TAU)))
        q.merge(spin_, pose(x, 0, z, roll=math.pi / 2 - math.atan(slope)))
    s.merge(q, M)


def ham(s, M, rnd):
    """Hangs by its shank in a net of cord."""
    q = Soup()
    paint = lambda u, t: np.array(srgb(0xB05A3A)) * (1.0 if (int(u * 10) + int(t * 7)) % 2 else 0.8)
    body(q, [(0.01, -0.3), (0.06, -0.28), (0.09, -0.22), (0.085, -0.15), (0.055, -0.08), (0.028, -0.03), (0.018, 0)], 10, paint)
    s.merge(q, M)


def eggs(s, M, rnd):
    q = Soup()
    spin(q, [(0.08, 0), (0.13, 0.05), (0.122, 0.055), (0.07, 0.02), (0.001, 0.02)], 10, col(0xB98A52))
    for i in range(9):
        a, d = i * 2.4, 0.075 * math.sqrt(i / 9)
        body(q, [(0.003, -0.026), (0.018, -0.014), (0.02, 0.0), (0.014, 0.018), (0.002, 0.028)], 6, two(0xEFE2CC, 0xD9B48C, lambda u, t, i=i: i % 3 == 0), bend=lambda t, a=a, d=d: (math.cos(a) * d, math.sin(a) * d, 0.05 + 0.02 * (d < 0.03)))
    s.merge(q, M)


def pie(s, M, rnd):
    """Lattice of dough over dark fruit, a pinched rim."""
    q = Soup()
    spin(q, [(0.075, 0), (0.1, 0.03)], 14, col(0x8E9AA3))
    spin(q, [(0.088, 0.032), (0.001, 0.036)], 14, col(0x7A2432))
    n = 20
    for i in range(n):
        a, b = i * TAU / n, (i + 1) * TAU / n
        k = 0.106 if i % 2 else 0.1
        quad(q, (math.cos(a) * 0.084, math.sin(a) * 0.084, 0.044), (math.cos(b) * 0.084, math.sin(b) * 0.084, 0.044), (math.cos(b) * k, math.sin(b) * k, 0.032), (math.cos(a) * k, math.sin(a) * k, 0.032), col(0xD69A4C, 1.1 if i % 2 else 0.9), (math.cos(a), math.sin(a), 1.5))
    for i in range(-2, 3):
        o, h = i * 0.034, math.sqrt(0.088 ** 2 - (i * 0.034) ** 2)
        quad(q, (o - 0.007, -h, 0.04), (o + 0.007, -h, 0.04), (o + 0.007, h, 0.04), (o - 0.007, h, 0.04), col(0xDDA456), (0, 0, 1))
        quad(q, (-h, o - 0.007, 0.043), (h, o - 0.007, 0.043), (h, o + 0.007, 0.043), (-h, o + 0.007, 0.043), col(0xE6B266), (0, 0, 1))
    s.merge(q, M)


# ---------------------------------------------------------------- holding them


def basket(s, x, y, z, r, h=0.13, c=0xB08048):
    """Woven: two tones by turns in rows that are offset, a rolled rim."""
    n, rows = 14, 3
    for j in range(rows):
        r0, r1 = r * (0.74 + 0.26 * j / rows), r * (0.74 + 0.26 * (j + 1) / rows)
        z0, z1 = z + h * j / rows, z + h * (j + 1) / rows
        for i in range(n):
            a, b = i * TAU / n, (i + 1) * TAU / n
            quad(s, (x + math.cos(a) * r0, y + math.sin(a) * r0, z0), (x + math.cos(b) * r0, y + math.sin(b) * r0, z0), (x + math.cos(b) * r1, y + math.sin(b) * r1, z1), (x + math.cos(a) * r1, y + math.sin(a) * r1, z1), col(c, 1.14 if (i + j) % 2 else 0.74), (math.cos(a), math.sin(a), -0.2))
    spin(s, [(r, h - 0.012), (r * 1.07, h + 0.004), (r, h + 0.02), (r * 0.92, h + 0.004), (r * 0.8, h * 0.5), (0.001, h * 0.45)], n, col(c, 0.9), (x, y, z))


def pile(s, make, x, y, z, rx, ry, r, n, rnd, lie=0.0, **kw):
    """`n` of one kind in a heap, each turned its own way. `r`: about its radius. `lie`: how far they are tipped over."""
    for i in range(n):
        a, k = i * 2.39996 + 0.4, math.sqrt((i + 0.5) / n)
        make(s, pose(x + math.cos(a) * k * rx, y + math.sin(a) * k * ry, z + r * 0.85 + (1 - k) * r * 1.7, rnd.uniform(0, TAU), lie + rnd.normal() * 0.35, rnd.normal() * 0.3, rnd.uniform(0.92, 1.1)), rnd, **kw)


def label(s, x, y, z, wide=0.13):
    """A slate with chalk on a little stake."""
    quad(s, (x - wide / 2, y, z), (x + wide / 2, y, z), (x + wide / 2, y + 0.02, z + 0.08), (x - wide / 2, y + 0.02, z + 0.08), col(0x33383C), (0, -1, 0.25))
    for k, w in ((0.055, 0.7), (0.03, 0.45)):
        quad(s, (x - wide / 2 * w, y - 0.003 + k * 0.25, z + k), (x + wide / 2 * w, y - 0.003 + k * 0.25, z + k), (x + wide / 2 * w, y - 0.003 + k * 0.25, z + k + 0.008), (x - wide / 2 * w, y - 0.003 + k * 0.25, z + k + 0.008), col(0xE8E6DC), (0, -1, 0.25))


# ---------------------------------------------------------------- cloth


def pattern(kind, a, b):
    """What is woven or printed on it: `u` across, `v` along, in metres."""
    a, b = np.array(srgb(a)), np.array(srgb(b))
    return {
        "plain": lambda i, j: a * (1.04 if j % 2 else 0.95),
        "stripe": lambda i, j: b if i % 3 == 0 else a,
        "check": lambda i, j: a * (1.0 if (i // 2 + j // 2) % 2 else 0.68) + (b * 0.32 if (i // 2 + j // 2) % 2 == 0 else 0),
        "dot": lambda i, j: b if i % 3 == 1 and j % 3 == 1 else a,
        "border": lambda i, j: b if j in (1, 3) else a,
    }[kind]


KINDS = ("stripe", "border", "check", "plain", "dot")
DYES = ((0x7E4F9A, 0xE7C76A), (0xE7DCC8, 0xA63B3B), (0x3F7FA6, 0xF0E6D0), (0xC75D7C, 0xF6DCE2), (0x4F7F56, 0xE7DCC8), (0xB0402F, 0xE9B955))


def bolt(s, M, i, long=0.66):
    """A roll seen from its end: the wound layers, a wooden core, the last turn of cloth hanging open with its pattern."""
    q = Soup()
    paint = pattern(KINDS[i % 5], *DYES[i % 6])
    base = np.array(srgb(DYES[i % 6][0]))
    n, r = 14, 0.1
    for j in range(8):
        for k in range(n):
            a, b = k * TAU / n, (k + 1) * TAU / n
            z0, z1 = long * j / 8, long * (j + 1) / 8
            quad(q, (math.cos(a) * r, math.sin(a) * r, z0), (math.cos(b) * r, math.sin(b) * r, z0), (math.cos(b) * r, math.sin(b) * r, z1), (math.cos(a) * r, math.sin(a) * r, z1), (*np.clip(paint(j, k), 0, 1), 0.0), (math.cos(a), math.sin(a), 0))
    for k, (r0, r1) in enumerate(((0.1, 0.082), (0.082, 0.064), (0.064, 0.046), (0.046, 0.028))):
        spin(q, [(r0, 0.004 * (k % 2)), (r1, 0.004 * (k % 2))], n, (*np.clip(base * (0.62 if k % 2 else 1.08), 0, 1), 0.0))
    spin(q, [(0.028, -0.02), (0.02, -0.025), (0.001, -0.025)], 8, col(0xA9793F))
    s.merge(q, M)


def folded(s, x, y, z, i, wide=0.36, deep=0.3):
    """A folded length: soft rounded edge in front showing its layers, the pattern on top."""
    paint = pattern(KINDS[i % 5], *DYES[i % 6])
    h, m = 0.062, 6
    for j in range(3):
        z0 = z + h * j / 3
        c = np.array(srgb(DYES[i % 6][0])) * (0.82 + 0.13 * j)
        for (a0, b0, a1, b1, k) in ((0.0, 0.0, -0.012, 0.35, 0.8), (-0.012, 0.35, -0.004, 0.92, 1.1)):
            quad(s, (x - wide / 2, y + a0, z0 + b0 * h / 3), (x + wide / 2, y + a0, z0 + b0 * h / 3), (x + wide / 2, y + a1, z0 + b1 * h / 3), (x - wide / 2, y + a1, z0 + b1 * h / 3), (*np.clip(c * k, 0, 1), 0.0), (0, -1, 0.2 if k > 1 else -0.4))
    for sg in (-1, 1):
        quad(s, (x + sg * wide / 2, y, z), (x + sg * wide / 2, y + deep, z), (x + sg * wide / 2, y + deep, z + h), (x + sg * wide / 2, y, z + h), (*np.clip(np.array(srgb(DYES[i % 6][0])) * 0.7, 0, 1), 0.0), (sg, 0, 0))
    for a in range(m):
        for b in range(4):
            quad(s, (x - wide / 2 + wide * a / m, y + deep * b / 4, z + h), (x - wide / 2 + wide * (a + 1) / m, y + deep * b / 4, z + h), (x - wide / 2 + wide * (a + 1) / m, y + deep * (b + 1) / 4, z + h), (x - wide / 2 + wide * a / m, y + deep * (b + 1) / 4, z + h), (*np.clip(paint(a, b), 0, 1), 0.0), (0, 0, 1))
    return h


def draped(s, x, y, z1, z0, i, wide=0.46):
    """A length over a beam: folds that deepen downward, pattern, a hem in the other colour, a fringe."""
    paint = pattern(KINDS[i % 5], *DYES[i % 6])
    n, m = 12, 8
    p = lambda a, b: np.array([x - wide / 2 + wide * a / n * (1 - 0.1 * b / m), y + 0.034 * (0.35 + b / m) * math.cos(a * math.pi / 1.5 + i), z1 + (z0 - z1) * b / m])
    for a in range(n):
        lit = 1.0 + 0.24 * math.sin(a * math.pi / 1.5 + i)
        for b in range(m):
            c = np.array(srgb(DYES[i % 6][1])) if b == m - 1 else paint(a, b)
            for sg in (-1, 1):
                quad(s, p(a, b), p(a + 1, b), p(a + 1, b + 1), p(a, b + 1), (*np.clip(c * lit * (1 if sg < 0 else 0.8), 0, 1), 0.0), (0.3 * math.sin(a * math.pi / 1.5 + i), sg, 0))
        e = (p(a, m) + p(a + 1, m)) / 2
        s.add(np.array([p(a, m), p(a + 1, m), e - (0, 0, 0.04)]), [[0, 1, 2]], (*np.clip(np.array(srgb(DYES[i % 6][1])) * 0.85, 0, 1), 0.0), n=np.tile([0, -1.0, 0], (3, 1)))


# ---------------------------------------------------------------- flowers


def stalk(s, p, q, c=0x5C8A3E, w=0.006, a=0.0):
    p, q = np.array(p, float), np.array(q, float)
    quad(s, p - (w, 0, 0), p + (w, 0, 0), q + (w * 0.7, 0, 0), q - (w * 0.7, 0, 0), (*col(c)[:3], a), (0, -1, 0.3))


def flower(s, kind, p, d, k, c, a=0.0):
    """One blossom at p looking along d: tulip, daisy, sunflower, rose, bell. `a`: its alpha (caldrath_shops.py: lamplight on wares)."""
    d = np.array(d, float) / np.linalg.norm(d)
    u = np.cross(d, [0.13, 0.31, 0.94])
    u /= np.linalg.norm(u)
    w = np.cross(d, u)
    c = np.array(c[:3])
    at = lambda ang, r, h: np.array(p) + (math.cos(ang) * u + math.sin(ang) * w) * r * k + d * h * k
    tone = lambda t: (*np.clip(c * t, 0, 1), a)
    if kind == "tulip":
        for i in range(6):
            b, r = i * TAU / 6, 0.9 if i % 2 else 1.0
            v = np.array([at(b, 0.05, 0), at(b - 0.6, 0.42 * r, 0.5), at(b, 0.5 * r, 0.62), at(b + 0.6, 0.42 * r, 0.5), at(b, 0.3 * r, 1.25)])
            s.add(v, [[0, 1, 2], [0, 2, 3], [1, 4, 2], [2, 4, 3]], np.array([tone(0.6), tone(0.88), tone(1.12), tone(0.8), tone(1.25)]), n=np.tile((at(b, 1, 0.4) - np.array(p)) / k, (5, 1)))
    elif kind in ("daisy", "sunflower"):
        n, hub = (10, 0.26) if kind == "daisy" else (13, 0.42)
        for i in range(n):
            b = i * TAU / n
            v = np.array([at(b, hub * 0.6, 0.02), at(b - 0.2, 0.7, 0.1), at(b, 1.0, 0.0 if i % 2 else 0.1), at(b + 0.2, 0.7, 0.1)])
            s.add(v, [[0, 1, 2], [0, 2, 3]], np.array([tone(0.7), tone(1.0), tone(1.1 if i % 2 else 0.95), tone(0.92)]), n=np.tile(d + (at(b, 1, 0) - np.array(p)) / k * 0.25, (4, 1)))
        h = np.array(srgb(0xE9B02E if kind == "daisy" else 0x5A3719))
        ring = [at(i * TAU / 7, hub, 0.08) for i in range(7)]
        s.add(np.array([at(0, 0, 0.2), *ring]), [[0, 1 + i, 1 + (i + 1) % 7] for i in range(7)], np.array([(*np.clip(h * 1.25, 0, 1), a)] + [(*h, a)] * 7), n=np.tile(d, (8, 1)))
    elif kind == "rose":
        for ring_, (r, h, n) in enumerate(((0.62, 0.35, 5), (0.44, 0.55, 5), (0.24, 0.68, 3))):
            for i in range(n):
                b = (i + 0.5 * ring_) * TAU / n
                e = TAU / n * 0.62
                v = np.array([at(b, r * 0.35, 0), at(b - e, r * 0.95, h * 0.7), at(b, r * 1.12, h * 1.02), at(b + e, r * 0.95, h * 0.7)])
                s.add(v, [[0, 1, 2], [0, 2, 3]], np.array([tone(0.5), tone(0.82 + 0.1 * ring_), tone(1.2), tone(0.9)]), n=np.tile(d * 0.7 + (at(b, 1, 0) - np.array(p)) / k * 0.7, (4, 1)))
    else:
        # Lavender and larkspur: small bells round a spike.
        for i in range(13):
            t = i / 12
            b = i * 2.4
            r = 0.34 * (1 - 0.75 * t)
            q = np.array(p) + d * k * 2.6 * t
            o = (math.cos(b) * u + math.sin(b) * w)
            side = np.cross(d, o)
            v = np.array([q, q + (o * r - side * r * 0.5) * k, q + (o * r * 1.35 + d * 0.12) * k, q + (o * r + side * r * 0.5) * k])
            s.add(v, [[0, 1, 2], [0, 2, 3]], np.array([tone(0.6), tone(0.9), tone(1.2), tone(1.0)]), n=np.tile(o + d * 0.4, (4, 1)))


def posy(s, x, y, z, kind, c, seed, n=9, r=0.14, tall=0.24, k=0.055, a=0.0, greens=True, glow=None):
    """Cut flowers of one kind standing in something: stalks that spread, each blossom its own height and look."""
    rnd = np.random.default_rng(seed)
    for i in range(n):
        b, e = i * 2.39996, math.sqrt((i + 0.5) / n)
        foot = np.array([x + math.cos(b) * e * r * 0.4, y + math.sin(b) * e * r * 0.4, z])
        head = np.array([x + math.cos(b) * e * r, y + math.sin(b) * e * r, z + tall * (1.12 - 0.35 * e) * rnd.uniform(0.9, 1.1)])
        stalk(s, foot, head, a=a)
        d = (math.cos(b) * e * 0.8, math.sin(b) * e * 0.8 - 0.35, 0.9)
        flower(s, kind, head, d, k * rnd.uniform(0.85, 1.15), np.array(c[:3]) * rnd.uniform(0.82, 1.12), a)
        if greens:
            bloom.spray(s, foot + (head - foot) * 0.5, d, r * 0.5, (*np.array(srgb(bloom.GREENS[i % 3])), (a if glow is None else glow) * 0.8), bloom.LEAF)
