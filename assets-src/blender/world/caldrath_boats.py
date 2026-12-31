"""Fishing boats and what they bring home (#279): called by caldrath_harbour.py.

`boat`: clinker built, every strake laps over the next. Origin at the waterline, bow to -y; the boards one stands on lie above the
water, so the hull stays dry. Then fish, flatfish, crabs, lobsters, eels, shells, nets, ropes: known by their shapes.
"""
import math

import numpy as np

import caldrath as cd
import caldrath_lighthouse as light
import caldrath_shops as sh
from caldrath import IRON, TIMBER, TIMBER_L, quad, shade, spin, srgb, stick, turned
from kit import Soup, fbm, noise, smooth

unit = light.unit
c = lambda h, a=0.0: (*srgb(h), a)
OAK, OAK_D, TAR = c(0x8A6242), c(0x5E4029), c(0x3E3129)
GREY = c(0x9C8E7C)
ROPE, ROPE_D = c(0xC2A671), c(0x8F7548)
CANVAS, CANVAS_D = c(0xE9DDC0), c(0xCFBE98)
CORK = c(0xC98B4E)
NET = c(0x6A5A3C)
WEED = [0x34401F, 0x4A5626, 0x5E6A2C, 0x2A3320]
k_ = lambda col, k: (*shade(col[:3], k), col[3])


# ---------------------------------------------------------------- rope, cork, basket


def rope(s, pts, r=0.022, lite=False, col=ROPE, sag=0.0, many=8):
    """Between two points it hangs through by `sag`."""
    if lite and r < 0.05:
        return
    p = np.array(pts, float)
    if len(p) == 2:
        t = np.linspace(0, 1, many)[:, None]
        p = p[0] + (p[1] - p[0]) * t - np.array([0, 0, sag]) * 4 * t * (1 - t)
    sh.tube(s, p, r, 4, col)


def coil(s, x, y, z, r=0.34, turns=3, lite=False, th=0.045, col=ROPE, deg=0.0):
    """A rope laid down in rounds, its end lying loose."""
    if lite:
        spin(s, [(r + th, 0), (r + th, th * 1.8 * turns), (r - th * 2, th * 1.8 * turns), (r - th * 2, 0.02)], 8, col, (x, y, z))
        return
    a = np.linspace(0, math.tau * turns, 13 * turns)
    k = a / math.tau
    p = np.stack([x + np.cos(a) * (r - 0.03 * np.sin(k * 5)), y + np.sin(a) * (r - 0.03 * np.cos(k * 4)), z + th + np.floor(k) * th * 1.5 + 0.01 * np.sin(a * 3)], 1)
    e = np.radians(deg) + math.tau * 0.02
    p = np.concatenate([[(x + math.cos(e - 0.9) * (r + 0.55), y + math.sin(e - 0.9) * (r + 0.55), z + th), (x + math.cos(e - 0.5) * (r + 0.22), y + math.sin(e - 0.5) * (r + 0.22), z + th)], p])
    sh.tube(s, p, th, 5, col)
    a = np.linspace(0, math.tau, 12)
    sh.tube(s, np.stack([x + np.cos(a) * (r - th * 1.9), y + np.sin(a) * (r - th * 1.9), np.full(12, z + th)], 1), th, 4, k_(col, 0.8))


def basket(s, x, y, z, r=0.26, h=0.26, col=c(0xA87C44), lite=False):
    """Withies: rings that bulge in turn, a rolled rim, dark inside."""
    if lite:
        spin(s, [(r * 0.8, 0), (r, h), (r * 0.8, h * 0.8), (0.001, h * 0.7)], 6, col, (x, y, z))
        return
    prof = [(r * 0.76, 0)]
    for i in range(4):
        t = (i + 0.5) / 4
        prof += [(r * (0.78 + 0.2 * t) + 0.012, h * t, k_(col, 1.08)), (r * (0.8 + 0.2 * t) - 0.006, h * (t + 0.125), k_(col, 0.66))]
    prof += [(r + 0.022, h, k_(col, 1.15)), (r + 0.005, h + 0.03, k_(col, 1.2)), (r - 0.03, h, col), (r * 0.8, h * 0.45, k_(col, 0.4)), (0.001, h * 0.45, k_(col, 0.35))]
    spin(s, prof, 11, col, (x, y, z))


def net(s, at, nu, nv, col=NET, w=0.02, jitter=0.02, seed=0):
    """A net over a surface `at(u, v)`, u and v from 0 to 1: knots in a lattice of diamonds, seen from both sides."""
    rnd = np.random.default_rng(seed)
    p = {}
    for i in range(nu * 2 + 1):
        for j in range(nv * 2 + 1):
            if (i + j) % 2 == 0:
                p[i, j] = np.array(at(i / nu / 2, j / nv / 2), float) + rnd.normal(0, jitter, 3)
    V, F, N, C = [], [], [], []
    for (i, j), a in p.items():
        for di in (-1, 1):
            b = p.get((i + di, j + 1))
            if b is None:
                continue
            d = unit(b - a)
            e = unit(np.cross(d, [0.15, 1.0, 0.1])) * w / 2
            n = unit(np.cross(d, e))
            for sg in (-1, 1):
                m = len(V)
                V += [a - e, a + e, b + e, b - e]
                F.append([m, m + 1, m + 2, m + 3])
                N += [n * sg] * 4
                C += [k_(col, 0.85 + 0.3 * ((i * 7 + j * 3) % 5) / 5)] * 4
    s.add(np.array(V), F, np.array(C), n=np.array(N))


def net_heap(s, x, y, z, rx, ry, h, seed, lite=False, col=NET):
    """A wet net thrown down: a soft mound in folds, meshes over it, corks along its rope."""
    n, m = (7, 3) if lite else (18, 6)
    a = np.arange(n) * math.tau / n
    rows = []
    for t in np.linspace(0, 1, m):
        k = math.cos(t * math.pi / 2) ** 0.7
        p = np.stack([np.cos(a), np.sin(a), np.full(n, t)], 1)
        f = 1 + 0.2 * noise(p * 2.2 + seed, 1.0, seed) + 0.07 * np.sin(a * 9 + t * 5) * (not lite)
        rows.append(np.stack([x + np.cos(a) * rx * k * f, y + np.sin(a) * ry * k * f, z + h * math.sin(t * math.pi / 2) * (1 + 0.25 * noise(p * 2.0, 1.0, seed + 3))], 1))
    import caldrath_dragon as dr
    tone = np.array([0.55, 0.7, 0.85, 1.0, 1.1, 1.1])[np.linspace(0, 5, m).astype(int)][:, None]
    dr.skin(s, rows, np.array(col[:3]) * tone, ends=False)
    if lite:
        return
    at = lambda u, v: (lambda t, b: (x + math.cos(b) * rx * 1.04 * math.cos(t) ** 0.7 * (1 + 0.1 * math.sin(b * 5)), y + math.sin(b) * ry * 1.04 * math.cos(t) ** 0.7 * (1 + 0.1 * math.sin(b * 5)), z + 0.02 + h * 1.1 * math.sin(t)))(v * 1.4, u * math.tau)
    net(s, at, 9, 3, k_(col, 1.6), 0.014, 0.03, seed)
    rnd = np.random.default_rng(seed)
    b = rnd.uniform(0, 6)
    line = []
    for i in range(12):
        t = 0.15 + 0.9 * i / 11
        b += 0.5
        line.append(np.array(at(b / math.tau, t / 1.4)) + [0, 0, 0.03])
    rope(s, line, 0.014)
    for p in line[::2]:
        q = Soup()
        spin(q, [(0.02, -0.035), (0.055, -0.03), (0.06, 0.0), (0.055, 0.03), (0.02, 0.035)], 7, CORK)
        s.merge(q, turned(rnd.uniform(0, 180), *p) @ np.array([[1, 0, 0, 0], [0, 0, -1, 0], [0, 1, 0, 0.02], [0, 0, 0, 1.0]]))


# ---------------------------------------------------------------- fish


def lying(x, y, z, deg=0.0, pitch=0.0, roll=0.0, k=1.0):
    """A frame whose x is the fish's nose; `roll` lays it on its side."""
    p, r = math.radians(pitch), math.radians(roll)
    P = np.array([[math.cos(p), 0, -math.sin(p)], [0, 1, 0], [math.sin(p), 0, math.cos(p)]])
    Q = np.array([[1, 0, 0], [0, math.cos(r), -math.sin(r)], [0, math.sin(r), math.cos(r)]])
    M = turned(deg, x, y, z)
    M[:3, :3] = M[:3, :3] @ P @ Q * k
    return M


def fin(s, pts, col, y=0.0):
    v = np.array([(x, y, z) for x, z in pts])
    f = [[0, i, i + 1] for i in range(1, len(v) - 1)]
    for sg in (-1, 1):
        s.add(v + [0, 0.002 * sg, 0], f, np.array([k_(col, 1.0 if i == 0 else 0.72) for i in range(len(v))]), n=np.tile([0, float(sg), 0], (len(v), 1)))


FISH = {
    # back, side, belly, how high, how wide, how forked its tail
    "mackerel": (0x24505C, 0x6E9AA0, 0xE8EEE6, 0.105, 0.075, 0.6),
    "bream": (0xA84A40, 0xDC8672, 0xF4DCCB, 0.2, 0.075, 0.35),
    "silver": (0x55707E, 0xB4C6CC, 0xF2F5F0, 0.14, 0.07, 0.45),
    "cod": (0x6A5A36, 0xA08E5C, 0xEDE4CC, 0.125, 0.1, 0.05),
    "tuna": (0x1F3352, 0x6C86A2, 0xDDE3E2, 0.15, 0.125, 1.0),
    "sword": (0x2B3A52, 0x7288A0, 0xE2E6E4, 0.11, 0.1, 1.0),
}


def fish(s, M, long, kind="silver", lite=False):
    """`long` metres from nose to tail; its nose along x, its back up (z)."""
    back, side, belly, hh, ww, fork = FISH[kind]
    q = Soup()
    n = 4 if lite else 8
    ts = [0, 0.3, 0.8, 1] if lite else [0, 0.05, 0.16, 0.34, 0.56, 0.78, 0.9]
    a = np.arange(n) * math.tau / n + (math.pi / n if n == 8 else 0)
    rows, cols = [], []
    for t in ts:
        f = {0: 0.12}.get(t, math.sin(math.pi * min(1, t ** 0.62)) ** 0.75 if t < 0.95 else 0.14)
        f = max(f, 0.17 if t > 0.7 else 0.1)
        rows.append(np.stack([np.full(n, 0.5 - t), np.cos(a) * ww * f, np.sin(a) * hh * f * (1.08 if t < 0.4 else 1)], 1))
        for b in a:
            u = math.sin(b)
            col = srgb(back) if u > 0.6 else srgb(side) if u > -0.25 else srgb(belly)
            if kind == "mackerel" and u > 0.2 and round(t * 20) % 2:
                col = shade(col, 0.6)
            if t < 0.2:
                col = shade(col, 0.86)
            cols.append((*col, 0.0))
    import caldrath_dragon as dr
    dr.skin(q, rows, np.array(srgb(side)), ends=False)
    q.c[-1] = np.array(cols, np.float32)
    dark = c(back)
    fin(q, [(-0.36, 0.0), (-0.5 - 0.04 * fork, hh * (0.62 + 0.5 * fork)), (-0.44 + 0.02, 0.0), (-0.5 - 0.04 * fork, -hh * (0.62 + 0.5 * fork))][:: 1] if fork > 0.3 else [(-0.36, 0.0), (-0.5, hh * 0.7), (-0.5, -hh * 0.7)], k_(dark, 1.25))
    if not lite:
        fin(q, [(0.14, hh * 0.85), (0.02, hh * 1.5), (-0.18, hh * 0.78)] if fork > 0.3 else [(0.2, hh * 0.9), (0.1, hh * 1.5), (-0.1, hh * 1.3), (-0.26, hh * 0.72)], k_(dark, 1.1))
        fin(q, [(-0.12, -hh * 0.7), (-0.22, -hh * 1.25), (-0.28, -hh * 0.45)], k_(c(side), 0.9))
        for sg in (-1, 1):
            # Gill, eye, breast fin.
            v = np.array([(0.24, sg * ww * 0.93, -hh * 0.1), (0.1, sg * ww * 1.35, -hh * 0.45), (0.13, sg * ww * 0.98, -hh * 0.55)])
            q.add(v, [[0, 1, 2]], k_(c(side), 0.75), n=np.tile([0, float(sg), 0], (3, 1)))
            for r, o, h in ((0.026, 0.0, 0xF2E6B0), (0.014, 0.004, 0x14161A)):
                e = np.array([(0.37 + math.cos(b) * r * (0.35 / max(0.35, long)) ** 0.3, sg * (ww * 0.7 + o), hh * 0.22 + math.sin(b) * r * (0.35 / max(0.35, long)) ** 0.3) for b in np.arange(6) * math.tau / 6])
                q.add(e, [[0, i, i + 1] for i in range(1, 5)], c(h), n=np.tile([0, float(sg), 0], (6, 1)))
    if kind == "sword":
        spin_ = Soup()
        spin(spin_, [(0.022, 0), (0.014, 0.25), (0.001, 0.46)], 3 if lite else 4, k_(dark, 1.1))
        q.merge(spin_, np.array([[0, 0, 1, 0.46], [0, 1, 0, 0], [-0.7, 0, 0, 0.0], [0, 0, 0, 1.0]]))
        fin(q, [(0.22, hh * 0.8), (0.1, hh * 2.3), (0.04, hh * 0.9)], dark)
    s.merge(q, M @ np.diag([long, long, long, 1.0]))


def flatfish(s, M, long, col=0x7A6040, lite=False):
    """A plaice: a flat oval with a frill, rust spots, both eyes on one side."""
    q = Soup()
    n = 8 if lite else 18
    a = np.arange(n) * math.tau / n
    r = 1 + 0.05 * np.cos(a * 9) * (not lite)
    rim = np.stack([0.4 * np.cos(a) * r + 0.06, 0.27 * np.sin(a) * r, np.full(n, 0.004)], 1)
    inner = np.stack([0.31 * np.cos(a) + 0.07, 0.17 * np.sin(a), np.full(n, 0.03)], 1)
    top = np.concatenate([[(0.05, 0, 0.045)], inner, rim])
    f = [[0, 1 + i, 1 + (i + 1) % n] for i in range(n)]
    e = [[1 + i, 1 + n + i, 1 + n + (i + 1) % n, 1 + (i + 1) % n] for i in range(n)]
    col = c(col)
    cc_ = np.array([col] + [k_(col, 1.0 + 0.2 * noise(np.array([[i * 1.7, 0, 0]]))[0]) for i in range(n)] + [k_(col, 1.45)] * n)
    N = np.concatenate([[(0, 0, 1.0)], unit(inner * [1, 1, 0] + [0, 0, 0.4]), unit(rim * [1, 1, 0] + [0, 0, 0.7])])
    q.add(top, f, cc_, n=N)
    q.add(top, e, cc_, n=N)
    v = np.array([(-0.3, 0.03, 0.02), (-0.3, -0.03, 0.02), (-0.48, -0.1, 0.004), (-0.51, 0, 0.004), (-0.48, 0.1, 0.004)])
    q.add(v, [[0, 1, 2], [0, 2, 3], [0, 3, 4]], k_(col, 1.2), n=np.tile([0, 0, 1.0], (5, 1)))
    if not lite:
        rnd = np.random.default_rng(int(long * 1000))
        for i in range(8):
            x, y = 0.05 + rnd.uniform(-0.25, 0.2), rnd.uniform(-0.12, 0.12)
            d = np.array([x, y, 0.043 - (x * x + y * y) * 0.25])
            quad(q, d + (0.022, 0, 0), d + (0, 0.022, 0), d - (0.022, 0, 0), d - (0, 0.022, 0), c(0xD0642C), (0, 0, 1))
        for y in (-0.01, 0.06):
            spin(q, [(0.022, 0.03), (0.018, 0.052), (0.001, 0.058)], 6, c(0xE8D9A0), (0.31, y, 0))
            spin(q, [(0.01, 0.056), (0.001, 0.063)], 4, c(0x15130F), (0.315, y, 0))
    s.merge(q, M @ np.diag([long, long, long, 1.0]))


def claw(q, M, k, col, lite=False):
    """A pincer: a thick finger and a thin one that close on each other."""
    p = Soup()
    n = 3 if lite else 5
    sh.tube(p, [(0, 0, 0), (0.05, 0.02, 0.0), (0.13, 0.025, 0.0), (0.2, -0.01, 0.0)], [0.022, 0.05, 0.034, 0.004], n, col)
    sh.tube(p, [(0.06, -0.03, 0), (0.13, -0.05, 0), (0.185, -0.025, 0)], [0.02, 0.016, 0.003], n, k_(col, 1.15))
    q.merge(p, M @ np.diag([k, k, k * 0.8, 1]))


def crab(s, M, wide, col=0xC8502A, lite=False):
    """Broad shell with a toothed rim, eight bent legs, two raised claws. It looks along x."""
    q = Soup()
    col = c(col)
    n = 8 if lite else 14
    a = np.arange(n) * math.tau / n
    k = 1 + 0.06 * (np.arange(n) % 2) * (not lite)
    ring = lambda x, y, z: np.stack([np.cos(a) * x * k + 0.02 * np.abs(np.sin(a)), np.sin(a) * y * k, np.full(n, z)], 1)
    import caldrath_dragon as dr
    dr.skin(q, [ring(0.2, 0.34, 0.06), ring(0.28, 0.48, 0.12), ring(0.23, 0.38, 0.21), ring(0.1, 0.18, 0.25)], np.array(col[:3]) * np.array([[1.5], [0.85], [1.05], [1.15]]))
    for sg in (-1, 1):
        for i in range(2 if lite else 4):
            u = -0.16 + i * 0.1 * (3 if lite else 1)
            pts = [(u, sg * 0.36, 0.13), (u - 0.05 + i * 0.03, sg * 0.66, 0.26), (u - 0.1 + i * 0.05, sg * 0.86, 0.01)]
            sh.tube(q, pts, [0.05, 0.036, 0.008], 3, k_(col, 0.95 + 0.1 * (i % 2)))
        sh.tube(q, [(0.16, sg * 0.34, 0.13), (0.34, sg * 0.5, 0.18)], [0.05, 0.05], 4, col)
        claw(q, lying(0.33, sg * 0.5, 0.18, -sg * 40, 6) @ np.diag([1, -sg, 1, 1.0]), 1.9, col, lite)
        if not lite:
            sh.tube(q, [(0.24, sg * 0.1, 0.16), (0.32, sg * 0.12, 0.22)], [0.014, 0.022], 4, c(0x1C1512))
    s.merge(q, M @ np.diag([wide, wide, wide, 1.0]))


def lobster(s, M, long, col=0x2E4A6E, lite=False):
    """Its shield, six rings of tail, a fan, two great claws before it, feelers laid back. It looks along x."""
    q = Soup()
    col = c(col)
    prof, x = [(0.5, 0.004), (0.44, 0.035), (0.3, 0.062), (0.12, 0.064), (0.08, 0.05)], 0.08
    for i in range(3 if lite else 6):
        w = 0.058 - 0.0035 * i * (2 if lite else 1)
        prof += [(x - 0.004, w), (x - 0.05 * (2 if lite else 1), w * 0.9), (x - 0.055 * (2 if lite else 1), w * 0.74)]
        x -= 0.055 * (2 if lite else 1)
    n = 5 if lite else 8
    a = np.arange(n) * math.tau / n
    import caldrath_dragon as dr
    rows = [np.stack([np.full(n, px), np.cos(a) * r * 1.1, np.sin(a) * r * 0.85 + 0.05 + 0.03 * math.sin((0.5 - px) * 3)], 1) for px, r in prof]
    dr.skin(q, rows, np.array(col[:3]) * np.array([[0.9 + 0.35 * (i % 3 == 0)] for i in range(len(rows))]))
    for i in range(3 if lite else 5):
        b = (i - (1 if lite else 2)) * (0.6 if lite else 0.42)
        d = np.array([-math.cos(b), math.sin(b), 0])
        e = np.array([d[1], -d[0], 0]) * 0.03
        p = np.array([x, 0, 0.05])
        s_ = np.array([p, p + d * 0.08 + e, p + d * 0.13, p + d * 0.08 - e])
        q.add(s_ + [0, 0, 0.006], [[0, 1, 2, 3]], k_(col, 1.3), n=np.tile([0, 0, 1.0], (4, 1)))
    for sg in (-1, 1):
        sh.tube(q, [(0.38, sg * 0.05, 0.05), (0.46, sg * 0.14, 0.05), (0.56, sg * 0.13, 0.05)], [0.016, 0.02, 0.022], 4, col)
        claw(q, lying(0.55, sg * 0.13, 0.05, -sg * 8) @ np.diag([1, sg, 1, 1.0]), 1.35 if sg > 0 else 1.1, k_(col, 1.1), lite)
        if lite:
            continue
        for i in range(4):
            u = 0.34 - i * 0.075
            sh.tube(q, [(u, sg * 0.05, 0.05), (u - 0.02, sg * 0.14, 0.08), (u - 0.05, sg * 0.2, 0.004)], [0.012, 0.009, 0.003], 3, k_(col, 0.9))
        sh.tube(q, [(0.49, sg * 0.015, 0.07), (0.5, sg * 0.09, 0.16), (0.25, sg * 0.2, 0.2), (-0.1, sg * 0.24, 0.1)], [0.006, 0.005, 0.004, 0.002], 3, c(0xB4562E))
    s.merge(q, M @ np.diag([long, long, long, 1.0]))


def eel(s, pts, r, lite=False, col=0x3F4630):
    p = np.array(pts, float)
    m = len(p)
    rad = [r * min(1, 0.5 + i * 0.7) * (1 - (i / (m - 1)) ** 3 * 0.93) for i in range(m)]
    sh.tube(s, p, rad, 4 if lite else 7, c(col))


def scallop(s, M, k, col, lite=False):
    """A fan of ribs from its hinge."""
    q = Soup()
    n = 4 if lite else 10
    a = np.linspace(-1.15, 1.15, n + 1)
    e = np.stack([np.cos(a) * (1 + 0.03 * (np.arange(n + 1) % 2)), np.sin(a), np.full(n + 1, 0.05)], 1)
    m = np.stack([np.cos(a) * 0.55, np.sin(a) * 0.55, 0.3 + 0.05 * (np.arange(n + 1) % 2)], 1)
    v = np.concatenate([[(-0.08, 0, 0.08)], m, e])
    N = np.concatenate([[(-0.4, 0, 1.0)], m * [0.5, 0.5, 0] + [0, 0, 1.0], e * [1, 1, 0] + [0, 0, 0.6]])
    col = c(col)
    cs = np.array([k_(col, 0.8)] + [k_(col, 1.12 if i % 2 else 0.88) for i in range(n + 1)] + [k_(col, 1.25 if i % 2 else 1.0) for i in range(n + 1)])
    q.add(v, [[0, 1 + i, 2 + i] for i in range(n)], cs, n=unit(N))
    q.add(v, [[1 + i, 2 + n + i, 3 + n + i, 2 + i] for i in range(n)], cs, n=unit(N))
    quad(q, (-0.16, -0.24, 0.05), (0.05, -0.2, 0.08), (0.05, 0.2, 0.08), (-0.16, 0.24, 0.05), k_(col, 0.95), (0, 0, 1))
    s.merge(q, M @ np.diag([k, k, k, 1.0]))


def mussel(s, M, k, lite=False):
    q = Soup()
    sh.tube(q, [(-0.5, 0, 0.12), (-0.25, 0, 0.14), (0.15, 0, 0.16), (0.5, 0, 0.12)], [0.03, 0.17, 0.25, 0.06], 3 if lite else 6, c(0x23283F))
    s.merge(q, M @ np.diag([k, k, k * 0.7, 1.0]))


def octopus(s, x, y, z, k, lite=False, col=0xB0607A):
    """Hung up by its head: a bag, two eyes, eight arms that curl at their ends."""
    col = c(col)
    n = 5 if lite else 9
    spin(s, [(0.001, 0.0), (0.1 * k, -0.04 * k), (0.15 * k, -0.2 * k), (0.12 * k, -0.33 * k), (0.09 * k, -0.4 * k), (0.12 * k, -0.47 * k), (0.02 * k, -0.52 * k)], n, col, (x, y, z))
    for i in range(4 if lite else 8):
        a = i * math.tau / (4 if lite else 8) + 0.2
        long = 0.62 + 0.16 * ((i * 5) % 3)
        p = []
        for t in np.linspace(0, 1, 4 if lite else 9):
            r = 0.09 + 0.05 * math.sin(t * 5 + i) + 0.09 * max(0, t - 0.7) / 0.3 * math.cos(t * 14)
            p.append((x + math.cos(a + t * 0.5) * r * k, y + math.sin(a + t * 0.5) * r * k, z - (0.46 + long * min(t, 0.85) - 0.12 * max(0, t - 0.85) / 0.15) * k))
        sh.tube(s, p, [0.042 * k * (1 - 0.88 * t) for t in np.linspace(0, 1, len(p))], 3 if lite else 5, k_(col, 0.9 + 0.2 * (i % 2)))
    if not lite:
        for sg in (-1, 1):
            q = Soup()
            spin(q, [(0.035, 0), (0.03, 0.015), (0.001, 0.02)], 7, c(0xF0DFA8))
            spin(q, [(0.02, 0.018), (0.001, 0.026)], 5, c(0x1A1416))
            s.merge(q, np.array([[k, 0, 0, x + sg * 0.05 * k], [0, 0, -k, y - 0.1 * k], [0, k, 0, z - 0.36 * k], [0, 0, 0, 1.0]]))


# ---------------------------------------------------------------- boats


class Hull:
    """Lines of a clinker boat: t from the bow (0) to the transom (1), z the height."""

    def __init__(s, long, beam, side, deep, floor):
        s.long, s.beam, s.side, s.deep, s.floor = long, beam, side, deep, floor

    def y(s, t):
        return (t - 0.5) * s.long

    def half(s, t):
        return s.beam / 2 * (math.sin(math.pi / 2 * min(1, t / 0.56)) ** 0.72 if t < 0.56 else 1 - 0.42 * ((t - 0.56) / 0.44) ** 2) + 0.03

    def sheer(s, t):
        return s.side * (1 + (0.8 * ((0.55 - t) / 0.55) ** 2.2 if t < 0.55 else 0.3 * ((t - 0.55) / 0.45) ** 2))

    def keel(s, t):
        return -s.deep * (1 - max(0, (0.2 - t) / 0.2) ** 2 * 0.8 - max(0, (t - 0.72) / 0.28) ** 2 * 0.55)

    def point(s, t, q, out=0.0):
        """`q` from the gunwale (0) to the keel (1)."""
        f = q * math.pi / 2
        hs, hk = s.sheer(t), s.keel(t)
        full = 0.62 if 0.15 < t else 0.62 + (0.15 - t) * 3
        x = s.half(t) * math.cos(f) ** full
        z = hk + (hs - hk) * (1 - math.sin(f) ** 1.2)
        rake = 0.0 if t > 0.2 else (0.2 - t) * 1.6 * (s.sheer(t) - z) * 0.55
        return np.array([x + out, s.y(t) + rake, z - out * 0.35])

    def wide(s, t, z):
        hs, hk = s.sheer(t), s.keel(t)
        f = math.asin(min(1.0, max(0.0, 1 - (z - hk) / (hs - hk))) ** (1 / 1.2))
        full = 0.62 if 0.15 < t else 0.62 + (0.15 - t) * 3
        return max(0.0, s.half(t) * math.cos(f) ** full)


def hull(s, H, paint, lite, trim=0xE9DDC0, seed=0):
    rnd = np.random.default_rng(seed)
    ts = np.linspace(0, 1, 7 if lite else 17) ** 0.92
    k = 3 if lite else 7
    paint, trim = c(paint), c(trim)
    lap = 0.0 if lite else 0.032
    for g in (-1, 1):
        flip = np.array([g, 1, 1.0])
        for j in range(k):
            q0, q1 = j / k, (j + 1) / k
            tone = rnd.uniform(0.86, 1.1)
            base = paint if q0 < 0.27 else trim if q0 < 0.3 and not lite else OAK_D
            top = [H.point(t, q0) for t in ts]
            low = [H.point(t, q1, lap * min(1, t * 8)) for t in ts]
            for i in range(len(ts) - 1):
                p = [v * flip for v in (top[i], top[i + 1], low[i + 1], low[i])]
                o = unit(np.array([g, 0, -0.45 * q1]))
                cs = []
                for v in p:
                    # Worn paint, a pale line of salt, weed under the water.
                    w = noise(v[None] * [2, 1.2, 5], 1.0, seed + j)[0]
                    m = np.array(k_(base, tone * (1 + 0.14 * w))[:3])
                    if base is paint and w > 0.28 and not lite:
                        m = m * 0.45 + np.array(OAK[:3]) * 0.55
                    z = v[2]
                    salt = math.exp(-((z - 0.12) / 0.05) ** 2) * 0.35
                    m = m * (1 - salt) + np.array(srgb(0xB9B2A0)) * salt
                    if z < 0.06:
                        m = m * 0.35 + np.array(srgb(0x33422A)) * 0.4
                    cs.append((*m, 0.0))
                n = unit(np.cross(p[1] - p[0], p[3] - p[0]))
                n = n if n @ o > 0 else -n
                s.add(np.array(p), [[0, 1, 2, 3]], np.array(cs), n=np.tile(unit(n + [0, 0, 0.1]), (4, 1)))
                if lap and j < k - 1:
                    a, b = low[i] * flip, low[i + 1] * flip
                    c0, c1 = H.point(ts[i], q1) * flip, H.point(ts[i + 1], q1) * flip
                    quad(s, a, b, c1, c0, k_(base, 0.4), (0, 0, -1))
        # Inside, down to the boards one stands on.
        rows = [[(g * max(0.0, H.wide(t, z) - 0.045), H.y(t) + (0 if t > 0.2 else (0.2 - t) * 1.6 * (H.sheer(t) - z) * 0.55) + (0.04 if t < 0.1 else 0), z) for z in np.linspace(H.sheer(t) - 0.02, H.floor, 2 if lite else 4)] for t in ts[1:]]
        for a, b in zip(rows, rows[1:]):
            for i in range(len(a) - 1):
                quad(s, a[i], b[i], b[i + 1], a[i + 1], k_(OAK, (1.0 if i % 2 else 0.86) * (0.92 - 0.12 * i)), (-g, 0, 0.2))
    # Boards.
    tt = np.linspace(ts[1], 1, 4 if lite else 9)
    n = 1 if lite else 5
    for a, b in zip(tt, tt[1:]):
        for j in range(n):
            u0, u1 = -1 + 2 * j / n, -1 + 2 * (j + 1) / n
            wa, wb = H.wide(a, H.floor), H.wide(b, H.floor)
            gap = 0.0 if lite else 0.012
            quad(s, (u0 * wa + gap, H.y(a), H.floor), (u1 * wa - gap, H.y(a), H.floor), (u1 * wb - gap, H.y(b), H.floor), (u0 * wb + gap, H.y(b), H.floor), k_(GREY, 0.72 + 0.12 * ((j * 3) % 4) / 3), (0, 0, 1))
        if not lite:
            quad(s, (-H.wide(a, H.floor), H.y(a), H.floor - 0.03), (H.wide(a, H.floor), H.y(a), H.floor - 0.03), (H.wide(b, H.floor), H.y(b), H.floor - 0.03), (-H.wide(b, H.floor), H.y(b), H.floor - 0.03), k_(TAR, 0.5), (0, 0, 1))
    # Transom, its boards and its name in brass.
    zs = np.linspace(H.sheer(1), H.keel(1), 3 if lite else 6)
    for z0, z1 in zip(zs, zs[1:]):
        for y, sg in ((H.y(1), 1), (H.y(1) - 0.05, -1)):
            if sg < 0 and z1 < H.floor - 0.15:
                continue
            w0, w1 = H.wide(1, z0), H.wide(1, z1)
            col = paint if z0 > H.sheer(1) * 0.62 else OAK_D
            col = k_(col, 0.95) if z0 > 0.08 else c(0x2A3322)
            quad(s, (-w0, y, z0), (w0, y, z0), (w1, y, z1), (-w1, y, z1), k_(col, 1.0 if sg > 0 else 0.8), (0, sg, 0))
    # The rail runs round the top.
    w, h = 0.055, 0.06
    line = [H.point(t, 0) for t in ts]
    for g in (-1, 1):
        for a, b in zip(line, line[1:]):
            A, B = a * [g, 1, 1], b * [g, 1, 1]
            o = np.array([g * w, 0, 0])
            top_, dn = np.array([0, 0, h]), np.array([0, 0, -0.03])
            quad(s, A - o * 1.4 + top_, B - o * 1.4 + top_, B + o + top_, A + o + top_, k_(OAK, 1.18), (0, 0, 1))
            quad(s, A + o + top_, B + o + top_, B + o + dn, A + o + dn, k_(OAK, 0.95), (g, 0, 0))
            quad(s, A - o * 1.4 + top_, B - o * 1.4 + top_, B - o * 1.4 + dn, A - o * 1.4 + dn, k_(OAK, 0.7), (-g, 0, 0))
    e = H.sheer(1)
    stick(s, (-H.half(1) - 0.05, H.y(1) - 0.02, e + 0.02), (H.half(1) + 0.05, H.y(1) - 0.02, e + 0.02), 0.13, 0.09, k_(OAK, 1.1))
    # The stem: a curved post that ends in a dragon's beak with two small horns.
    b0 = H.sheer(0)
    foot = H.point(0.0, 1.0)
    p = [(0, foot[1] + 0.25, foot[2] - 0.05), (0, H.y(0) + 0.32, b0 * 0.25), (0, H.y(0) + 0.02, b0 * 0.75), (0, H.y(0) - 0.09, b0 + 0.12), (0, H.y(0) - 0.12, b0 + 0.34), (0, H.y(0) - 0.32, b0 + 0.46)]
    sh.tube(s, p, [0.07, 0.085, 0.09, 0.085, 0.08, 0.02], 4 if lite else 6, k_(OAK_D, 0.95))
    if not lite:
        for g in (-1, 1):
            sh.tube(s, [(g * 0.03, H.y(0) - 0.12, b0 + 0.36), (g * 0.09, H.y(0) + 0.04, b0 + 0.5), (g * 0.1, H.y(0) + 0.2, b0 + 0.52)], [0.035, 0.024, 0.004], 5, c(0xF2EAD8))
        # Ribs, thwarts on their knees.
        for t in np.linspace(0.2, 0.93, 6 if H.long < 7 else 9):
            for g in (-1, 1):
                q = [(g * (H.wide(t, z) - 0.07), H.y(t), z) for z in np.linspace(H.sheer(t) - 0.03, H.floor, 4)]
                for a, b in zip(q, q[1:]):
                    stick(s, a, b, 0.06, 0.06, k_(OAK, 0.8))
    # The rudder with its tiller.
    y = H.y(1) + 0.05
    z = H.sheer(1)
    v = [(y, z + 0.12), (y + 0.16, z + 0.12), (y + 0.24, 0.1), (y + 0.42, -H.deep * 0.95), (y, -H.deep * 0.95)]
    for sg in (-1, 1):
        s.add(np.array([(sg * 0.03, a, b) for a, b in v]), [[0, 1, 2], [0, 2, 4], [4, 2, 3]], np.array([OAK_D, OAK_D, k_(OAK_D, 0.8), c(0x2A3322), c(0x2A3322)]), n=np.tile([float(sg), 0, 0], (5, 1)))
    for (a, b), (d, e) in zip(v, v[1:] + v[:1]):
        quad(s, (-0.03, a, b), (0.03, a, b), (0.03, d, e), (-0.03, d, e), k_(OAK_D, 0.9), (0, a - y - 0.12, b - z / 2))
    stick(s, (0, y + 0.1, z + 0.14), (0.05, y - 0.95, z + 0.26), 0.05, 0.05, OAK)


def thwart(s, H, t, lite):
    z = H.sheer(t) - 0.24
    w = H.wide(t, z) - 0.05
    y = H.y(t)
    if lite:
        quad(s, (-w, y - 0.14, z), (w, y - 0.14, z), (w, y + 0.14, z), (-w, y + 0.14, z), OAK, (0, 0, 1))
        return
    cd.hb.box(s, -w, w, y - 0.14, y + 0.14, z - 0.05, z, k_(OAK, 1.05), 0.015)
    for g in (-1, 1):
        stick(s, (g * (w - 0.02), y, z), (g * (w - 0.26), y, z - 0.2), 0.05, 0.05, OAK_D)


def oar(s, a, b, lite):
    if lite:
        return
    a, b = np.array(a, float), np.array(b, float)
    d = b - a
    sh.tube(s, [a, a + d * 0.08, a + d * 0.1, a + d * 0.72], [0.018, 0.02, 0.028, 0.024], 5, k_(OAK, 1.15))
    e = np.array([0.075, 0, 0])
    p0, p1, p2 = a + d * 0.7, a + d * 0.78, b
    for sg in (-1, 1):
        o = np.array([0, 0, 0.012 * sg])
        s.add(np.array([p0, p1 - e, p2 - e, p2 + e, p1 + e]) + o, [[0, 1, 4], [1, 2, 3, 3][:3], [1, 3, 4]], k_(OAK, 1.2 if sg > 0 else 0.8), n=np.tile([0, 0, float(sg)], (5, 1)))


def mast(s, H, t, high, lite, yard=None, furled=True):
    """Mast, stays, and a yard hoisted aslant with its sail rolled to it."""
    y, z0 = H.y(t), H.floor
    sh.tube(s, [(0, y, z0), (0, y + 0.02, high * 0.6), (0, y + 0.06, high)], [0.085, 0.07, 0.04], 5 if lite else 8, k_(OAK, 1.05))
    if not lite:
        spin(s, [(0.07, 0), (0.08, 0.05), (0.05, 0.09), (0.001, 0.12)], 7, IRON, (0, y + 0.06, high))
        for z in (high * 0.62, high - 0.3):
            spin(s, [(0.085, 0), (0.09, 0.03), (0.085, 0.06)], 8, IRON, (0, y + 0.03, z))
    top = (0, y + 0.05, high - 0.22)
    for g in (-1, 1):
        e = H.point(t + 0.1, 0)
        rope(s, [(g * e[0], e[1], e[2] + 0.05), top], 0.016, lite, ROPE_D)
    rope(s, [(0, H.y(0) + 0.05, H.sheer(0) + 0.1), top], 0.016, lite, ROPE_D)
    if yard and furled:
        a, b = np.array(yard[0], float), np.array(yard[1], float)
        sh.tube(s, [a, (a + b) / 2, b], [0.03, 0.05, 0.028], 4 if lite else 6, OAK)
        n = 5 if lite else 15
        p, r = [], []
        for i in range(n):
            u = i / (n - 1)
            p.append(a + (b - a) * (0.04 + 0.92 * u) + np.array([0.02 * math.sin(i * 2.1), 0, -0.13 - 0.03 * math.sin(i * 1.7)]))
            r.append((0.15 if i % 3 else 0.1) * (0.55 + 0.45 * math.sin(math.pi * min(1, 0.12 + u * 0.85))) + 0.015)
        sh.tube(s, p, r, 5 if lite else 8, CANVAS)
        if not lite:
            for i in range(0, n, 3):
                q = Soup()
                ang = np.linspace(0, math.tau, 9)
                d = unit(b - a)
                e1 = unit(np.cross(d, [0, 0.2, 1.0]))
                e2 = np.cross(d, e1)
                m = p[i] + [0, 0, 0.05]
                sh.tube(s, [m + (e1 * math.cos(k) + e2 * math.sin(k)) * 0.135 for k in ang], 0.014, 3, ROPE_D)


def lantern(s, w, x, y, z, k=1.0, lite=False):
    """A ship's lantern on a bent iron."""
    if not lite:
        spin(s, [(0.09 * k, 0.0), (0.1 * k, 0.03 * k), (0.06 * k, 0.04 * k)], 6, IRON, (x, y, z), smooth_=False)
        spin(s, [(0.11 * k, 0.3 * k), (0.07 * k, 0.37 * k), (0.03 * k, 0.42 * k), (0.02 * k, 0.47 * k), (0.001, 0.48 * k)], 6, IRON, (x, y, z), smooth_=False)
        for i in range(6):
            a = i * math.tau / 6
            stick(s, (x + math.cos(a) * 0.085 * k, y + math.sin(a) * 0.085 * k, z + 0.03 * k), (x + math.cos(a) * 0.1 * k, y + math.sin(a) * 0.1 * k, z + 0.31 * k), 0.012, 0.012, IRON)
    spin(w, [(0.075 * k, 0.035 * k), (0.09 * k, 0.3 * k), (0.001, 0.31 * k)], 5 if lite else 6, cd.WARM, (x, y, z), smooth_=False)


def boat_a(lite):
    """Six metres: oars, a net, a basket of the morning's fish."""
    s, g = Soup(), Soup()
    H = Hull(6.0, 2.0, 0.62, 0.36, 0.15)
    hull(s, H, 0x2F6E78, lite, seed=1)
    for t in (0.34, 0.58, 0.8):
        thwart(s, H, t, lite)
    mast(s, H, 0.32, 3.6, lite, ((-0.12, -2.75, 2.0), (0.14, 1.75, 2.62)))
    oar(s, (0.42, 2.3, 0.6), (0.5, -1.6, 0.62), lite)
    oar(s, (0.56, 2.2, 0.62), (0.66, -1.3, 0.64), lite)
    net_heap(s, -0.1, 1.15, 0.15, 0.55, 0.42, 0.42, 4, lite, c(0x6B4A34))
    basket(s, -0.42, -0.25, 0.15, 0.24, 0.24, lite=lite)
    if not lite:
        for i in range(6):
            fish(s, lying(-0.42 + 0.05 * (i % 3 - 1), -0.25 + 0.05 * (i % 2), 0.32 + 0.025 * i, i * 50, 10, 70), 0.34, ("silver", "mackerel")[i % 2])
        coil(s, 0.05, -1.9, 0.27, 0.2, 2, th=0.03)
    rope(s, [(0.0, -2.9, 0.98), (0.3, -2.3, 0.5), (0.05, -1.95, 0.32)], 0.025, lite)
    light.LITE = lite
    light.weather(s, 3, reach=1.1, old=0, streak=0.35)
    light.LITE = False
    return s, g, None, None


def deck_b(s, g, H, lite):
    """What both great boats carry."""
    for t in (0.44, 0.72, 0.88):
        thwart(s, H, t, lite)
    # A small deck over the bow, planked, with a hatch.
    ts = np.linspace(0.05, 0.25, 3 if lite else 5)
    for a, b in zip(ts, ts[1:]):
        za, zb = H.sheer(a) - 0.04, H.sheer(b) - 0.04
        quad(s, (-H.half(a), H.y(a), za), (H.half(a), H.y(a), za), (H.half(b), H.y(b), zb), (-H.half(b), H.y(b), zb), k_(GREY, 0.95), (0, 0, 1))
        for u in (-0.6, -0.3, 0.0, 0.3, 0.6) if not lite else ():
            quad(s, (u * H.half(a) - 0.008, H.y(a), za + 0.004), (u * H.half(a) + 0.008, H.y(a), za + 0.004), (u * H.half(b) + 0.008, H.y(b), zb + 0.004), (u * H.half(b) - 0.008, H.y(b), zb + 0.004), k_(TAR, 0.8), (0, 0, 1))
    z, w, y = H.sheer(0.25) - 0.04, H.half(0.25), H.y(0.25)
    quad(s, (-w + 0.06, y, z), (w - 0.06, y, z), (H.wide(0.25, H.floor), y, H.floor), (-H.wide(0.25, H.floor), y, H.floor), k_(OAK_D, 0.7), (0, 1, 0))
    if not lite:
        stick(s, (-w, y, z), (w, y, z), 0.1, 0.09, OAK)
        cd.hb.box(s, -0.24, 0.24, H.y(0.16) - 0.2, H.y(0.16) + 0.2, H.sheer(0.17) - 0.05, H.sheer(0.17) + 0.09, OAK, 0.02)
        coil(s, 0.42, H.y(0.21), H.sheer(0.22) - 0.04, 0.2, 3, th=0.032)
        # The anchor lies over the bow.
        a = np.array([-0.62, H.y(0.17), H.sheer(0.17) + 0.06])
        anchor(s, turned(200, *a) @ np.array([[1, 0, 0, 0], [0, 0, 1, 0], [0, -1, 0, 0], [0, 0, 0, 1.0]]), 0.75)


def anchor(s, M, k=1.0, lite=False):
    """Standing on its arms, 1.3 tall: ring, stock of wood, shank, two flukes."""
    q = Soup()
    n = 4 if lite else 6
    iron = c(0x4A403C)
    sh.tube(q, [(0, 0, 0.06), (0, 0, 1.18)], [0.055, 0.04], n, iron)
    a = np.linspace(-1.15, 1.15, 4 if lite else 9)
    sh.tube(q, [(math.sin(t) * 0.42, 0, 0.45 - math.cos(t) * 0.42) for t in a], [0.02 + 0.045 * math.cos(t) for t in a], n, iron)
    for sg in (-1, 1):
        t = 1.02 * sg
        p, d = np.array([math.sin(t) * 0.42, 0, 0.45 - math.cos(t) * 0.42]), np.array([math.cos(t), 0, math.sin(t)]) * sg
        for f in (-1, 1):
            v = np.array([p - d * 0.13 + [0, 0.1, 0], p + d * 0.12, p - d * 0.13 - [0, 0.1, 0]]) + np.array([-sg * 0.03, 0, 0.02]) * (1 + 0.3 * f)
            n_ = unit(np.cross(d, [0, 1.0, 0])) * f
            q.add(v, [[0, 1, 2]], iron, n=np.tile(n_, (3, 1)))
    stick(q, (0, -0.42, 1.02), (0, 0.42, 1.02), 0.09, 0.09, OAK_D)
    if not lite:
        b = np.linspace(0, math.tau, 11)
        sh.tube(q, [(0.0, math.cos(t) * 0.1, 1.28 + math.sin(t) * 0.1) for t in b], 0.018, 4, iron)
    s.merge(q, M @ np.diag([k, k, k, 1.0]))


GREAT = dict(long=9.0, beam=2.9, side=0.92, deep=0.6, floor=0.24)


def boat_b(lite):
    """Nine metres, moored: the sail rolled to its yard, nets and catch amidships."""
    s, g = Soup(), Soup()
    H = Hull(**GREAT)
    hull(s, H, 0x9A3A34, lite, seed=2)
    deck_b(s, g, H, lite)
    mast(s, H, 0.4, 6.4, lite, ((-0.16, -3.2, 3.1), (0.16, 3.2, 4.7)))
    net_heap(s, 0.25, 0.75, 0.24, 0.75, 0.62, 0.55, 8, lite, c(0x4F5C4A))
    for i, (x, y) in enumerate(((-0.72, 0.4), (-0.78, 1.05), (-0.62, -0.95))):
        basket(s, x, y, 0.24, 0.28, 0.3, lite=lite)
        for k in range(0 if lite else 5):
            if i == 1:
                crab(s, lying(x + 0.09 * (k % 2) - 0.04, y + 0.08 * (k // 2) - 0.08, 0.42 + 0.03 * k, k * 77), 0.24)
            else:
                fish(s, lying(x + 0.05 * (k % 3 - 1), y + 0.04 * (k % 2), 0.44 + 0.03 * k, k * 62 + i * 20, 8, 75), 0.38, ("bream", "", "cod")[i])
    oar(s, (0.85, 3.4, 0.86), (1.02, -1.4, 0.9), lite)
    sh.tube(s, [(0.0, H.y(1) - 0.1, H.sheer(1)), (0.0, H.y(1) - 0.08, 2.2), (0.0, H.y(1) + 0.1, 2.42), (0.0, H.y(1) + 0.24, 2.36)], [0.035, 0.03, 0.022, 0.015], 5, OAK_D if lite else IRON)
    lantern(s, g, 0.0, H.y(1) + 0.24, 1.88, 1.25, lite)
    light.LITE = lite
    light.weather(s, 5, reach=1.4, old=0, streak=0.35)
    light.LITE = False
    return s, g, None, None


def sail(s, y, z0, z1, w0, w1, lite, col=CANVAS):
    """A broad sail before the wind, bellied toward the bow, sewn from strips; the country's white dragon on a crimson field."""
    import caldrath_castle as cc
    def at(u, v):
        # u -1 to 1 across, v 0 to 1 up; the yard hangs a little aslant.
        w = w0 + (w1 - w0) * v
        belly = (1 - u * u) ** 0.8 * math.sin(math.pi * (0.12 + 0.76 * v)) * 1.15
        flap = 0.03 * math.sin(u * 14 + v * 3) * (1 - v)
        return np.array([u * w, y - belly - flap, z0 + (z1 - z0) * v + 0.16 * u * v - 0.35 * (1 - u * u) * (1 - v) * -1.0 + 0.0])

    nu, nv = (4, 4) if lite else (14, 9)
    us, vs = np.linspace(-1, 1, nu + 1), np.linspace(0, 1, nv + 1)
    P = np.array([[at(u, v) for u in us] for v in vs])
    N = unit(np.cross(np.gradient(P, axis=1), np.gradient(P, axis=0)))
    N = N * np.sign(-N[..., 1:2])
    rnd = np.random.default_rng(6)
    tone = rnd.uniform(0.9, 1.05, nu)
    field = lambda u, v: abs(u) < 0.56 and 0.2 < v < 0.86
    for i in range(nv):
        for j in range(nu):
            p, n = [P[i, j], P[i, j + 1], P[i + 1, j + 1], P[i + 1, j]], [N[i, j], N[i, j + 1], N[i + 1, j + 1], N[i + 1, j]]
            red = abs(us[j] + us[j + 1]) / 2 < 0.44
            k = tone[j] * (0.92 + 0.1 * vs[i])
            col_ = k_(c(0x8E2434) if red else col, k)
            for sg in (1, -1):
                s.add(np.array(p) + np.array(n) * 0.012 * sg, [[0, 1, 2, 3]], k_(col_, 1.0 if sg > 0 else 0.9), n=np.array(n) * sg)
    if lite:
        big = 1.55
        for sg in (1, -1):
            quad(s, *[at(u, v) + np.array([0, -0.05 * sg, 0]) for u, v in ((0, 0.28), (0.24, 0.55), (0, 0.82), (-0.24, 0.55))], c(0xF2EAD8), (0, -sg, 0))
        return
    # The dragon follows the cloth, on both sides.
    if not cc.CREST:
        cc.crest(Soup(), np.eye(4), 0, 0, 0, 1)
    tall = (z1 - z0) * 0.6
    for v, f in cc.CREST:
        for sg in (1, -1):
            q = []
            for a, b in v:
                m = 0.53 + b * tall / (z1 - z0)
                q.append(at(a * tall / (w0 + (w1 - w0) * m), m) + np.array([0, -0.035 * sg, 0]))
            s.add(np.array(q), f, c(0xF6F0E2), n=np.tile([0, -1.0 * sg, 0], (len(q), 1)))
    # Seams, two rows of reef points, a rope sewn round the edge.
    for u in us[1:-1][::2]:
        for a, b in zip(vs, vs[1:]):
            for sg in (1, -1):
                quad(s, at(u - 0.004, a) + [0, -0.02 * sg, 0], at(u + 0.004, a) + [0, -0.02 * sg, 0], at(u + 0.004, b) + [0, -0.02 * sg, 0], at(u - 0.004, b) + [0, -0.02 * sg, 0], k_(CANVAS_D, 0.8), (0, -sg, 0))
    for v in (0.12,):
        for u in np.linspace(-0.92, 0.92, 13):
            rope(s, [at(u, v) + [0, -0.03, 0], at(u, v) + [0.02, -0.06, -0.3]], 0.012, False, ROPE, 0, 2)
    for line in ([at(-1, v) for v in vs], [at(1, v) for v in vs], [at(u, 0) for u in us]):
        sh.tube(s, line, 0.022, 4, ROPE_D)


def boat_sail(lite):
    """The same boat out at sea."""
    s, g = Soup(), Soup()
    H = Hull(**GREAT)
    hull(s, H, 0x9A3A34, lite, seed=2)
    deck_b(s, g, H, lite)
    mast(s, H, 0.4, 7.6, lite)
    y = H.y(0.4) - 0.1
    sail(s, y, 2.0, 6.9, 2.35, 1.95, lite)
    sh.tube(s, [(-2.25, y, 6.72), (0, y - 0.02, 6.92), (2.25, y, 7.1)], [0.035, 0.06, 0.035], 5 if lite else 7, OAK)
    for g_ in (-1, 1):
        rope(s, [(g_ * 2.35, y, 2.0 + 0.0), (g_ * 1.1, H.y(0.86), H.sheer(0.86) + 0.05)], 0.02, lite, ROPE, 0.15)
    net_heap(s, 0.2, 0.9, 0.24, 0.7, 0.62, 0.5, 8, lite, c(0x4F5C4A))
    for i, (x, yy) in enumerate(((-0.72, 0.5), (-0.78, 1.15))):
        basket(s, x, yy, 0.24, 0.28, 0.3, lite=lite)
        for k in range(0 if lite else 4):
            fish(s, lying(x + 0.05 * (k % 3 - 1), yy + 0.04 * (k % 2), 0.44 + 0.03 * k, k * 62 + i * 20, 8, 75), 0.38, ("bream", "silver")[i])
    sh.tube(s, [(0.0, H.y(1) - 0.1, H.sheer(1)), (0.0, H.y(1) - 0.08, 2.2), (0.0, H.y(1) + 0.1, 2.42), (0.0, H.y(1) + 0.24, 2.36)], [0.035, 0.03, 0.022, 0.015], 5, OAK_D if lite else IRON)
    lantern(s, g, 0.0, H.y(1) + 0.24, 1.88, 1.25, lite)
    light.LITE = lite
    light.weather(s, 5, reach=1.4, old=0, streak=0.3)
    light.LITE = False
    return s, g, None, None
