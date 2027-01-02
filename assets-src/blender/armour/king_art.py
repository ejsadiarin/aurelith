"""The king's ornament (#295): the country's dragon grown a body and wings, and gold scrolls, drawn by formula into small pictures of
height, cover and shade that king.py lays on breast, cape and tabard. The head is crest.json's. All numbers are pixels of the suit's
sheet, x to the right as one looks at it, y down.

  python3 assets-src/blender/armour/king_art.py <out dir>      what the drawings look like alone
"""
import json
import os
import sys

import numpy as np
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import forge as fo
from forge import curve, step

CREST = json.load(open(os.path.join(HERE, "..", "world", "crest.json")))


def run(pts, n=90):
    """A smooth way through points, evenly walked (Catmull and Rom)."""
    p = np.asarray(pts, float)
    if len(p) == 2:
        return p[0] + (p[1] - p[0]) * np.linspace(0, 1, n)[:, None]
    q = np.concatenate([2 * p[:1] - p[1:2], p, 2 * p[-1:] - p[-2:-1]])
    t = np.linspace(0, 1, 12, endpoint=False)[:, None]
    out = [0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t**2 + (3 * b - a - 3 * c + d) * t**3) for a, b, c, d in zip(q[:-3], q[1:-2], q[2:-1], q[3:])]
    out = np.concatenate([*out, p[-1:]])
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(out, axis=0), axis=1))])
    g = np.linspace(0, s[-1], n)
    return np.stack([np.interp(g, s, out[:, i]) for i in range(2)], 1)


class Art:
    """Layers of relief over an empty ground: `H` height 0 to 1, `M` what is covered, `S` how open to light, `G` how much of it is gold."""

    def __init__(self, x0, y0, x1, y1, k=3.0):
        self.x0, self.y0, self.k = x0, y0, k
        self.w, self.h = int((x1 - x0) * k), int((y1 - y0) * k)
        self.X, self.Y = np.meshgrid((np.arange(self.w) + 0.5) / k + x0, (np.arange(self.h) + 0.5) / k + y0)
        self.H, self.M, self.S, self.G = (np.full((self.h, self.w), v, np.float32) for v in (0, 0, 1, 0))

    def lay(self, m, h, gold=0.0, shadow=1.3, dark=0.6):
        """`m` covers what is there and throws a soft shade on it."""
        # `m` and `h` are as large as the window that `see` opened.
        q = self.win
        near = np.clip(fo.blur(m.astype(np.float32), shadow * self.k) * 1.7, 0, 1)
        self.S[q] = self.S[q] * (1 - dark * near * (1 - m)) * (1 - m) + m
        self.H[q] = self.H[q] * (1 - m) + h * m
        self.G[q] = self.G[q] * (1 - m) + gold * m
        self.M[q] = np.maximum(self.M[q], m)

    def see(self, pts, room):
        """Work goes on only round these points."""
        p = (np.asarray(pts, float) - [self.x0, self.y0]) * self.k
        room = (room + 1) * self.k
        (a, b), (c, d) = np.maximum(p.min(0) - room, 0).astype(int), np.maximum(p.max(0) + room, 2).astype(int)
        a, b = min(a, self.w - 2), min(b, self.h - 2)
        self.win = np.s_[b:d, a:c]
        self.x, self.y = self.X[self.win], self.Y[self.win]

    def along(self, p):
        """Of every pixel: the nearest place on a line, as (distance with its side, share of the way, length of the way)."""
        best, side, at = np.full(self.x.shape, 1e9), np.zeros(self.x.shape), np.zeros(self.x.shape)
        n = len(p) - 1
        for i, (a, b) in enumerate(zip(p[:-1], p[1:])):
            e = b - a
            t = np.clip(((self.x - a[0]) * e[0] + (self.y - a[1]) * e[1]) / max(e @ e, 1e-9), 0, 1)
            x, y = self.x - a[0] - e[0] * t, self.y - a[1] - e[1] * t
            d = np.hypot(x, y)
            on = d < best
            best = np.where(on, d, best)
            side = np.where(on, np.sign(e[0] * y - e[1] * x), side)
            at = np.where(on, (i + t) / n, at)
        return best * side, at, np.linalg.norm(np.diff(p, axis=0), axis=1).sum()

    def limb(self, pts, wide, base=0.3, tall=0.7, scales=False, gold=0.0, n=90, melt=0.0, **k):
        p = run(pts, n)
        wide = np.asarray(wide, float)
        self.see(p, wide.max() + 4 * k.get("shadow", 1.3))
        d, t, long = self.along(p)
        w = np.maximum(curve(np.linspace(0, 1, len(wide)), wide)(t), 0.05)
        m = np.clip((w - np.abs(d)) * self.k + 0.5, 0, 1)
        if melt:
            # A limb grows out of the body it starts in.
            m = m * step(0, melt, t)
        x = np.clip(d / w, -1, 1)
        h = base + tall * np.sqrt(1 - x * x)
        if scales:
            # Rows of scales that lie over each other toward the tail; plates on the belly.
            pitch = np.maximum(w * 0.34, 1.0)
            r = t * long / float(np.median(np.maximum(wide.mean() * 0.34, 1.0)))
            row = np.floor(r)
            f = r - row
            a = np.arcsin(x) / np.pi * 6 + 0.5 * (row % 2)
            c = np.abs((a % 1) - 0.5) * 2
            lip = (f + 0.55 * c**2) % 1
            scale = 0.15 * lip - 0.2 * np.exp(-(((lip - 0.02) / 0.1) ** 2))
            belly = step(0.42, 0.56, x * (scales))
            b = (t * long / (wide.mean() * 0.42)) % 1
            h = h + scale * (1 - belly) + belly * (0.12 * b - 0.22 * np.exp(-((b / 0.13) ** 2)) - 0.05) - 0.16 * np.exp(-(((x * scales - 0.45) / 0.07) ** 2))
        self.lay(m, h, gold, **k)
        return p

    def shape(self, rings, h, soft=1.0, gold=0.0, **k):
        """Polygons, the first filled and the others cut out, rounded toward their edges."""
        ss = 3
        self.see([q for r in rings for q in r], 4 * max(k.get("shadow", 1.3), soft))
        h0, w0 = self.x.shape
        x0, y0 = self.x[0, 0] - 0.5 / self.k, self.y[0, 0] - 0.5 / self.k
        h = h[self.win] if np.ndim(h) else h
        im = Image.new("L", (w0 * ss, h0 * ss), 0)
        dr = ImageDraw.Draw(im)
        for i, r in enumerate(rings):
            dr.polygon([((x - x0) * self.k * ss, (y - y0) * self.k * ss) for x, y in r], fill=0 if i else 255)
        m = np.asarray(im.resize((w0, h0), Image.BOX), np.float32) / 255
        round_ = np.clip(fo.blur(m, soft * self.k) * 2 - 1, 0, 1) ** 0.6
        self.lay(m, h * (0.35 + 0.65 * round_), gold, **k)
        return m, round_

    def at(self, x, y):
        """H, M, S, G at places, nought outside."""
        i, j = (np.asarray(x) - self.x0) * self.k - 0.5, (np.asarray(y) - self.y0) * self.k - 0.5
        ok = (i >= 0) & (j >= 0) & (i < self.w - 1) & (j < self.h - 1)
        i, j = np.clip(i, 0, self.w - 1.001), np.clip(j, 0, self.h - 1.001)
        a, b = i.astype(int), j.astype(int)
        u, v = i - a, j - b
        out = []
        for f, empty in ((self.H, 0), (self.M, 0), (self.S, 1), (self.G, 0)):
            q = (f[b, a] * (1 - u) + f[b, a + 1] * u) * (1 - v) + (f[b + 1, a] * (1 - u) + f[b + 1, a + 1] * u) * v
            out.append(np.where(ok, q, empty))
        return out


# ---------------------------------------------------------------- the dragon


def wing(a, root, wrist, fingers, arm, bone=1.6, seed=0):
    """`fingers`: lines from the wrist to their tips, the foremost first; skin hangs between them in bows."""
    lines = [run([wrist, *f], 40) for f in fingers]
    edge = list(lines[0])
    tips = [f[-1] for f in lines] + [np.asarray(root, float)]
    for p, q in zip(tips[:-1], tips[1:]):
        m = (p + q) / 2
        m = m + (np.asarray(wrist) - m) * 0.3
        t = np.linspace(0, 1, 16)[1:, None]
        edge += list(p * (1 - t) ** 2 + 2 * m * t * (1 - t) + q * t * t)
    ring = [tuple(q) for q in edge]
    w = np.asarray(wrist, float)
    a.see([(a.x0, a.y0), (a.x0 + a.w / a.k, a.y0 + a.h / a.k)], 0)
    ang = np.arctan2(a.Y - w[1], a.X - w[0])
    far = np.hypot(a.X - w[0], a.Y - w[1])
    # Skin: hollow between the bones, drawn into fine pleats that run from the wrist.
    near = np.full(a.X.shape, 1e9)
    for f in lines:
        near = np.minimum(near, np.abs(a.along(f[::3])[0]))
    hollow = np.clip(near / (0.12 * far + 2), 0, 1)
    pleat = np.sin(ang * 46 + 2.5 * np.sin(far * 0.05 + seed)) * step(6, 26, far) * hollow
    a.shape([ring], 0.5 - 0.3 * hollow + 0.045 * pleat, 1.2, shadow=2.2)
    for f in lines:
        a.limb(f[::4], [bone * 1.05, bone * 0.9, bone * 0.65, bone * 0.15], 0.35, 0.45, n=40, dark=0.6, gold=0.55)
    a.limb([root, *arm, wrist], [bone * 2.1, bone * 1.5, bone * 1.25], 0.35, 0.55, n=40, gold=0.25)
    # The claw at the wrist.
    o = w - np.asarray(arm[-1], float)
    o /= np.linalg.norm(o)
    a.limb([w - o * bone, w + o * bone * 2.2, w + o * bone * 4 + np.array([0, -bone * 1.5])], [bone * 1.2, bone * 0.7, 0.1], 0.35, 0.5, n=20)


def leg(a, pts, wide, claw):
    a.limb(pts, wide, 0.35, 0.6, scales=1, n=40, melt=0.3)
    p, q = np.asarray(pts[-1], float), np.asarray(pts[-2], float)
    o = (p - q) / np.linalg.norm(p - q)
    for turn in (-0.95, -0.25, 0.5):
        c, s = np.cos(turn), np.sin(turn)
        d = np.array([o[0] * c - o[1] * s, o[0] * s + o[1] * c])
        e = np.array([-d[1], d[0]]) * 0.35 * np.sign(turn + 0.01)
        a.limb([p - o * claw * 0.1, p + d * claw * 0.6, p + d * claw + e * claw], [wide[-1] * 0.62, wide[-1] * 0.5, 0.08], 0.4, 0.5, n=18)


def spikes(a, p, girth, every, size, side, start=0.1, end=0.96):
    """Blades along the back, swept toward the tail."""
    n = len(p)
    g = np.gradient(p, axis=0)
    g /= np.linalg.norm(g, axis=1, keepdims=True)
    nrm = np.stack([g[:, 1], -g[:, 0]], 1) * side
    for i in range(int(n * start), int(n * end), every):
        w = girth(i / (n - 1))
        r = size * (0.35 + 0.65 * w / girth(0.35))
        a0, a1 = p[max(0, i - 3)] + nrm[max(0, i - 3)] * w * 0.72, p[min(n - 1, i + 3)] + nrm[min(n - 1, i + 3)] * w * 0.72
        tip = p[i] + nrm[i] * (w + r * 0.62) + g[i] * r * 1.15
        mid = p[i] + nrm[i] * (w + r * 0.42) + g[i] * r * 0.15
        a.shape([[tuple(a0), tuple(mid), tuple(tip), tuple((a1 + tip) / 2 - nrm[i] * r * 0.1), tuple(a1)]], 0.62, 0.5, shadow=0.8, dark=0.45)


def mane(a, p, girth, start, end, count, long, side, wide=1.5):
    """Long locks that stream from the neck."""
    n = len(p)
    g = np.gradient(p, axis=0)
    g /= np.linalg.norm(g, axis=1, keepdims=True)
    nrm = np.stack([g[:, 1], -g[:, 0]], 1) * side
    for j, i in enumerate(np.linspace(start * (n - 1), end * (n - 1), count).astype(int)):
        r = long * (0.75 + 0.45 * ((j * 7) % 5) / 4) * (1 - 0.35 * j / count)
        w = girth(i / (n - 1))
        q = p[i] + nrm[i] * w * 0.35
        a.limb([q, q + nrm[i] * r * 0.42 + g[i] * r * 0.28, q + nrm[i] * r * 0.66 + g[i] * r * 0.72, q + nrm[i] * r * 0.98 + g[i] * r * 1.0], [wide, wide * 1.15, wide * 0.7, 0.1], 0.35, 0.6, n=22, shadow=0.9, dark=0.65, gold=0.12)


def tuft(a, at, way, long, wide, spread=(-0.9, -0.5, -0.15, 0.2, 0.6, 1.0)):
    """The end of a tail: locks that fan out. `way` in radians."""
    for j, turn in enumerate(spread):
        o = np.array([np.cos(way + turn), np.sin(way + turn)])
        e = np.array([np.cos(way + turn * 1.9), np.sin(way + turn * 1.9)])
        r = long * (1 - 0.25 * abs(turn)) * (0.85 + 0.3 * (j % 2))
        p = np.asarray(at, float)
        a.limb([p - o * wide, p + o * r * 0.5, p + o * r * 0.75 + e * r * 0.35], [wide * 0.8, wide * 1.1, 0.1], 0.35, 0.6, n=22, shadow=0.9, dark=0.65, gold=0.12)


def head(a, x, y, size, h=1.0):
    """The crest itself, with the lines a carver would cut into it."""
    for ring in CREST[::-1]:
        m, r = a.shape([[(x + px * size, y - py * size) for px, py in q] for q in ring], h * 1.12, 0.045 * size, shadow=0.028 * size, dark=0.75)
    a.see([(x - size * 0.45, y - size * 0.55), (x + size * 0.45, y + size * 0.55)], 0)
    win = a.win
    X_, Y_ = (a.x - x) / size, (y - a.y) / size
    on = (np.abs(X_) < 0.4) & (np.abs(Y_) < 0.52)

    def cut(pts, w, deep):
        d = np.abs(a.along(run([(x + px * size, y - py * size) for px, py in pts], 24))[0]) / size
        a.H[win] -= deep * np.exp(-((d / w) ** 2)) * on * a.M[win]
        a.S[win] *= 1 - 0.55 * np.exp(-((d / (w * 0.8)) ** 2)) * on

    cut([(0.1, 0.26), (0.18, 0.235), (0.24, 0.205)], 0.009, 0.2)  # the brow
    cut([(0.05, 0.13), (0.12, 0.15), (0.24, 0.14), (0.33, 0.135)], 0.008, 0.16)  # the lip
    cut([(0.33, 0.165), (0.345, 0.15), (0.34, 0.14)], 0.009, 0.25)  # the nostril
    cut([(0.02, 0.06), (0.08, 0.02), (0.2, -0.04)], 0.008, 0.14)  # the jaw
    for q in ([(-0.02, 0.33), (-0.1, 0.36), (-0.2, 0.42)], [(0.02, 0.24), (-0.14, 0.25), (-0.28, 0.315)], [(-0.1, 0.15), (-0.2, 0.13), (-0.28, 0.1)], [(-0.15, 0.06), (-0.25, -0.02), (-0.33, -0.09)], [(-0.18, -0.06), (-0.24, -0.16), (-0.27, -0.25)], [(-0.13, -0.05), (-0.2, -0.2), (-0.17, -0.33)], [(-0.08, -0.2), (-0.06, -0.32), (0.0, -0.44)], [(-0.05, 0.11), (-0.12, 0.08), (-0.17, 0.05)]):
        cut(q, 0.008, 0.16)


def cape_dragon(k=2.6):
    """Flying up the king's back: both wings spread, its tail a long S."""
    a = Art(-104, 318, 104, 618, k)
    wing(a, (16, 452), (42, 350), [[(66, 368), (84, 420), (88, 482), (70, 552)], [(54, 392), (68, 440), (66, 508)], [(44, 400), (48, 440), (40, 486)]], [(18, 420), (28, 384)], 2.0)
    wing(a, (-20, 470), (-62, 408), [[(-80, 424), (-93, 468), (-92, 520), (-72, 578)], [(-72, 440), (-76, 484), (-68, 530)], [(-60, 440), (-56, 474), (-44, 506)]], [(-36, 448), (-54, 434)], 1.9, 2)
    spine = [(-17, 372), (-27, 388), (-28, 406), (-14, 426), (10, 444), (27, 466), (24, 494), (0, 512), (-26, 522), (-42, 540), (-36, 562), (-10, 568), (16, 570), (32, 582), (30, 602)]
    wide = [7.5, 9, 10.5, 12.5, 13.5, 13.5, 12.5, 11.5, 10.5, 9.5, 8, 6.5, 5, 3, 0.3]
    p, g = run(spine, 120), curve(np.linspace(0, 1, len(wide)), wide)
    leg(a, [(-4, 510), (-22, 498), (-40, 506), (-52, 498)], [6, 4.6, 3.2, 2.8], 11)
    leg(a, [(20, 446), (40, 452), (50, 470), (44, 482)], [5.5, 4.2, 3, 2.6], 10)
    for s in (1, -1):
        spikes(a, p, g, 4, 9.5 if s > 0 else 5.5, s, 0.3 if s > 0 else 0.5)
    a.limb(spine, wide, 0.25, 0.75, scales=1, n=150, shadow=2.4, dark=0.75)
    leg(a, [(12, 448), (-4, 466), (-20, 462), (-30, 472)], [6.5, 4.8, 3.4, 3], 12)
    leg(a, [(-8, 516), (8, 530), (0, 544), (10, 552)], [6, 4.6, 3, 2.6], 10)
    mane(a, p, g, 0.0, 0.3, 13, 23, -1)
    tuft(a, (30, 592), 1.2, 24, 2.4)
    head(a, -2, 372, 84)
    return a


def breast_dragon(k=7.0):
    """Coiled round the king's stone."""
    a = Art(-74, 158, 76, 304, k)
    wing(a, (-16, 246), (26, 180), [[(48, 190), (62, 214), (69, 246)], [(42, 202), (50, 224), (51, 250)], [(33, 204), (35, 226), (30, 250)]], [(-2, 232), (10, 206), (16, 190)], 1.5)
    spine = [(-20, 194), (-36, 202), (-47, 218), (-44, 236), (-26, 250), (-4, 260), (12, 271), (13, 285), (2, 292), (-8, 287)]
    wide = [5.5, 6.5, 7.5, 8, 7.8, 7, 5.6, 4, 2.4, 0.3]
    p, g = run(spine, 120), curve(np.linspace(0, 1, len(wide)), wide)
    leg(a, [(-36, 244), (-46, 252), (-40, 262), (-46, 268)], [4.4, 3.2, 2.2, 1.9], 7.5)
    leg(a, [(-6, 259), (10, 252), (22, 258), (29, 252)], [4, 3, 2.1, 1.8], 7)
    spikes(a, p, g, 5, 7.5, 1, 0.3)
    a.limb(spine, wide, 0.25, 0.75, scales=-1, n=150, shadow=1.6, dark=0.75)
    leg(a, [(-44, 226), (-30, 224), (-20, 232), (-14, 228)], [4.6, 3.4, 2.3, 1.9], 7)
    mane(a, p, g, 0.0, 0.4, 14, 14, -1, 1.15)
    tuft(a, (-7, 288), 3.5, 11, 1.2, (-0.8, -0.35, 0.1, 0.6))
    head(a, -9, 195, 66)
    return a


# ---------------------------------------------------------------- gold scrolls


def vine(a, pts, w=1.6, end=0.25, **k):
    """A stroke of gold that swells and runs out."""
    a.limb(pts, [w * 0.55, w, w * 0.9, w * 0.55, end], 0.3, 0.7, gold=1, n=46, shadow=0.9, dark=0.4, **k)


def curl(a, pts, turn=1, size=6, w=1.6):
    """A stroke that ends rolled up: `turn` which way, `size` how wide the roll is."""
    p, q = np.asarray(pts[-1], float), np.asarray(pts[-2], float)
    o = np.arctan2(*(p - q)[::-1])
    c = p + size * np.array([np.cos(o + turn * np.pi / 2), np.sin(o + turn * np.pi / 2)])
    t = np.linspace(0, 1, 9)[1:]
    ang, r = o - turn * np.pi / 2 + turn * t * 4.6, size * (1 - 0.72 * t)
    vine(a, [*pts, *[(c[0] + b * np.cos(g), c[1] + b * np.sin(g)) for g, b in zip(ang, r)]], w, w * 0.6)


def leaf(a, x, y, turn, long, w, bow=0.25):
    """An acanthus leaf: fat near its root, its tip bent over. `turn` in degrees, 0 up."""
    g = np.radians(turn)
    o, n = np.array([np.sin(g), -np.cos(g)]), np.array([np.cos(g), np.sin(g)]) * np.sign(bow)
    b = abs(bow) * long
    p = np.array([x, y], float)
    a.limb([p, p + o * long * 0.45 - n * b * 0.35, p + o * long * 0.85 + n * b * 0.1, p + o * long * 0.95 + n * b * 0.9], [w * 0.4, w, w * 0.7, 0.15], 0.25, 0.75, gold=1, n=26, shadow=0.9, dark=0.45)


def spiral(a, p, o, side, r, w, turns=1.12):
    """A tendril that leaves a stem at p, in whose direction o it starts, and rolls up on that side."""
    p, o = np.asarray(p, float), np.asarray(o, float)
    n = np.array([-o[1], o[0]]) * side
    c = p + o * r * 0.55 + n * r * 0.95
    q = p - c
    far, at = np.hypot(*q), np.arctan2(q[1], q[0])
    way = 1.0 if (-np.sin(at) * o[0] + np.cos(at) * o[1]) > 0 else -1.0
    t = np.linspace(0, 1, 16)
    ang, rr = at + way * t * 2 * np.pi * turns, far * (1 - t) ** 0.75 * 0.86 + far * 0.14
    a.limb(np.stack([c[0] + rr * np.cos(ang), c[1] + rr * np.sin(ang)], 1), [w * 0.9, w, w * 0.85, w * 0.7, w * 0.8], 0.3, 0.7, gold=1, n=54, shadow=0.9, dark=0.4)
    # A leaf on its back, where it turns away.
    k = 4
    e = np.array([np.cos(ang[k]), np.sin(ang[k])])
    f = np.array([-np.sin(ang[k]), np.cos(ang[k])]) * way
    b = c + rr[k] * e
    a.limb([b - f * r * 0.25, b + f * r * 0.3 + e * r * 0.22, b + f * r * 0.55 + e * r * 0.75], [w * 0.5, w * 1.15, 0.1], 0.3, 0.7, gold=1, n=18, shadow=0.8, dark=0.4)


def rinceau(a, stem, at, size, w, side=1):
    """A stem that swings from side to side, a rolled tendril in every bend and a leaf across from it."""
    p = run(stem, 160)
    g = np.gradient(p, axis=0)
    g /= np.linalg.norm(g, axis=1, keepdims=True)
    for i, (t, r) in enumerate(zip(at, size)):
        j = int(t * 159)
        k = side * (1 if i % 2 == 0 else -1)
        m = w * (0.55 + 0.45 * r / max(size))
        spiral(a, p[j], g[j], k, r, m * 0.8)
        n = np.array([-g[j][1], g[j][0]]) * -k
        q = p[min(159, j + 4)]
        a.limb([q, q + g[j] * r * 0.55 + n * r * 0.35, q + g[j] * r * 0.8 + n * r * 1.05], [m * 0.5, m * 1.2, 0.1], 0.3, 0.7, gold=1, n=18, shadow=0.8, dark=0.4)
    a.limb(stem, [w * 0.7, w, w * 0.9, w * 0.7, w * 0.45, 0.15], 0.3, 0.7, gold=1, n=90, shadow=0.9, dark=0.4)


def fleur(a, x, y, s, wide=1.0):
    """A flower growing up from x, y, `s` its size: pairs of rolled leaves that get smaller, a flame between each two, a spear on top."""
    for h, r, lean in ((0.64, 0.06, 0.5), (0.46, 0.1, 0.62), (0.26, 0.135, 0.75), (0.04, 0.16, 0.95)):
        for side in (-1, 1):
            o = np.array([side * np.sin(lean) * wide, -np.cos(lean)])
            o /= np.linalg.norm(o)
            q = np.array([x, y - h * s])
            # A flame that rises past the roll.
            f = lambda k, l: tuple(q + np.array([side * k * wide, -l]) * s)
            a.limb([q, f(r * 0.9, r * 1.25), f(r * 1.25, r * 2.0), f(r * 2.0, r * 2.35)], [0.008 * s, 0.1 * r * s + 0.012 * s, 0.05 * r * s + 0.008 * s, 0.1], 0.3, 0.7, gold=1, n=26, shadow=0.9, dark=0.5)
            e = q + o * r * s * 0.95
            a.limb([q, e], [0.012 * s, 0.026 * s], 0.3, 0.7, gold=1, n=8, shadow=0.7, dark=0.4)
            spiral(a, e, o, side, r * s * 0.82, 0.02 * s, 0.9)
    a.limb([(x, y + 0.06 * s), (x, y - 0.3 * s), (x, y - 0.62 * s), (x, y - 0.8 * s), (x, y - 1.05 * s)], [0.014 * s, 0.022 * s, 0.024 * s, 0.036 * s, 0.1], 0.35, 0.65, gold=1, n=40, shadow=0.9)
    for h, r in ((0.6, 0.034), (0.2, 0.036)):
        a.limb([(x, y - h * s - 0.01), (x, y - h * s + 0.01)], [r * s, r * s], 0.5, 0.5, gold=1, n=3)


def cape_scrolls(k=3.0):
    """The right half of the blue field's gold, as one sees it from behind; the left mirrors it."""
    a = Art(-8, 236, 150, 812, k)
    # From the collar down to the dragon.
    vine(a, [(44, 226), (40, 250), (28, 276), (10, 298), (0, 322)], 1.6)
    vine(a, [(30, 230), (22, 256), (9, 276), (0, 294)], 1.3)
    spiral(a, (30, 272), (-0.6, 0.8), -1, 7, 1.2)
    spiral(a, (9, 300), (-0.5, 0.85), -1, 6, 1.2)
    leaf(a, 39, 252, 70, 12, 1.4, 0.5)
    leaf(a, 19, 288, 110, 12, 1.4, -0.5)
    a.limb([(0, 334), (0, 300), (0, 272)], [0.3, 1.9, 0.2], 0.3, 0.7, gold=1, n=24)
    # A wreath under its tail.
    vine(a, [(0, 690), (10, 664), (32, 644), (52, 624), (58, 604), (54, 588)], 1.8)
    spiral(a, (26, 650), (0.75, -0.6), -1, 8, 1.3)
    spiral(a, (50, 628), (0.7, -0.7), 1, 7, 1.2)
    leaf(a, 40, 637, -20, 16, 1.6, 0.5)
    leaf(a, 57, 612, 34, 15, 1.5, -0.5)
    fleur(a, 0, 684, 64)
    # The flower in the middle of the hem, and what grows from its foot to both corners.
    rinceau(a, [(0, 790), (16, 774), (36, 764), (56, 768), (78, 770), (98, 758), (106, 736), (98, 714), (96, 690), (102, 664)], (0.1, 0.27, 0.45, 0.6, 0.74, 0.86), (14, 14, 16, 14, 11, 8), 2.2, -1)
    fleur(a, 0, 790, 104)
    return a


def panel_scrolls(k=3.0):
    """The white panel's: x from its golden edge, y down the cape."""
    a = Art(-4, 440, 100, 800, k)
    rinceau(a, [(74, 776), (50, 766), (30, 744), (36, 712), (46, 686), (34, 660), (20, 638), (25, 612), (26, 588), (13, 566), (16, 540), (15, 516), (9, 494), (10, 462)], (0.06, 0.17, 0.29, 0.4, 0.51, 0.61, 0.71, 0.8, 0.88), (15, 17.5, 16, 14.5, 12.5, 10.5, 8.5, 6.6, 5), 2.0, 1)
    return a


def tabard_scrolls(k=6.0):
    a = Art(-22, 430, 22, 575, k)
    fleur(a, 0, 546, 66, 0.72)
    for s in (-1, 1):
        spiral(a, (0, 541), (s * 0.75, -0.65), s, 4.2, 0.8)
    a.limb([(0, 486), (0, 470), (0, 452)], [0.9, 0.7, 0.1], 0.3, 0.7, gold=1, n=12)
    a.limb([(0, 544), (0, 556), (0, 566)], [1.1, 0.8, 0.1], 0.3, 0.7, gold=1, n=12)
    return a


if __name__ == "__main__":
    for name, a, ground in (("cape", cape_dragon(), (36, 48, 112)), ("breast", breast_dragon(), (150, 150, 165)), ("scrolls", cape_scrolls(), (36, 48, 112)), ("panel", panel_scrolls(), (222, 214, 206)), ("tabard", tabard_scrolls(), (36, 48, 112))):
        gy, gx = np.gradient(fo.blur(a.H, 1), 1 / a.k)
        lit = np.clip(0.72 - 0.35 * gx * 1.2 - 0.5 * gy * 1.2, 0.15, 1.25) * (0.35 + 0.65 * a.S)
        col = np.array([226, 220, 208.0]) * (1 - a.G[..., None]) + np.array([214, 170, 104.0]) * a.G[..., None]
        m = a.M[..., None]
        im = (np.array(ground, float) * (1 - m) * (0.4 + 0.6 * a.S[..., None]) + col * m * lit[..., None])
        Image.fromarray(np.clip(im, 0, 255).astype(np.uint8)).save(os.path.join(sys.argv[1], f"art-{name}.png"))
