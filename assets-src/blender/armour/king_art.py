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

    def limb(self, pts, wide, base=0.3, tall=0.7, scales=False, gold=0.0, n=90, **k):
        p = run(pts, n)
        wide = np.asarray(wide, float)
        self.see(p, wide.max() + 4 * k.get("shadow", 1.3))
        d, t, long = self.along(p)
        w = np.maximum(curve(np.linspace(0, 1, len(wide)), wide)(t), 0.05)
        m = np.clip((w - np.abs(d)) * self.k + 0.5, 0, 1)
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
        a.limb(f[::4], [bone * 1.05, bone * 0.9, bone * 0.65, bone * 0.15], 0.35, 0.45, n=40, dark=0.45)
    a.limb([root, *arm, wrist], [bone * 2.1, bone * 1.5, bone * 1.25], 0.35, 0.55, n=40)
    # The claw at the wrist.
    o = w - np.asarray(arm[-1], float)
    o /= np.linalg.norm(o)
    a.limb([w - o * bone, w + o * bone * 2.2, w + o * bone * 4 + np.array([0, -bone * 1.5])], [bone * 1.2, bone * 0.7, 0.1], 0.35, 0.5, n=20)


def leg(a, pts, wide, claw):
    a.limb(pts, wide, 0.35, 0.6, scales=1, n=40)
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
        spikes(a, p, g, 4, 9.5 if s > 0 else 5.5, s, 0.14 if s > 0 else 0.5)
    a.limb(spine, wide, 0.25, 0.75, scales=1, n=150, shadow=2.4, dark=0.75)
    leg(a, [(12, 448), (-4, 466), (-20, 462), (-30, 472)], [6.5, 4.8, 3.4, 3], 12)
    leg(a, [(-8, 516), (8, 530), (0, 544), (10, 552)], [6, 4.6, 3, 2.6], 10)
    # The end of the tail: a flame.
    a.limb([(31, 592), (44, 598), (58, 590)], [2.6, 3, 0.1], 0.3, 0.5, n=24)
    a.limb([(31, 594), (36, 606), (50, 612)], [2.4, 2.8, 0.1], 0.3, 0.5, n=24)
    a.limb([(30, 592), (24, 606), (8, 612)], [2.4, 2.8, 0.1], 0.3, 0.5, n=24)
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
    spikes(a, p, g, 5, 7.5, 1, 0.1)
    a.limb(spine, wide, 0.25, 0.75, scales=-1, n=150, shadow=1.6, dark=0.75)
    leg(a, [(-44, 226), (-30, 224), (-20, 232), (-14, 228)], [4.6, 3.4, 2.3, 1.9], 7)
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
    long *= 1.25
    o, n = np.array([np.sin(g), -np.cos(g)]), np.array([np.cos(g), np.sin(g)]) * np.sign(bow)
    b = abs(bow) * long
    p = np.array([x, y], float)
    a.limb([p, p + o * long * 0.45 - n * b * 0.35, p + o * long * 0.85 + n * b * 0.1, p + o * long * 0.95 + n * b * 0.9], [w * 0.4, w, w * 0.7, 0.15], 0.25, 0.75, gold=1, n=26, shadow=0.9, dark=0.45)


def fleur(a, x, y, s):
    """A flower of leaves on a stem, growing up from x, y; `s` its size."""
    for side in (-1, 1):
        for h, t, l, w in ((0.0, 84, 0.46, 0.026), (0.1, 58, 0.44, 0.032), (0.3, 72, 0.34, 0.028), (0.36, 40, 0.34, 0.03), (0.54, 62, 0.22, 0.024), (0.6, 28, 0.24, 0.024)):
            leaf(a, x + side * 0.02 * s, y - h * s, side * t, l * s, w * s, side * -0.45)
    a.limb([(x, y + 0.05 * s), (x, y - 0.3 * s), (x, y - 0.62 * s), (x, y - 1.0 * s)], [0.016 * s, 0.022 * s, 0.034 * s, 0.1], 0.35, 0.65, gold=1, n=30, shadow=0.9)
    for h, r in ((0.52, 0.036), (0.3, 0.03)):
        a.limb([(x, y - h * s - 0.01), (x, y - h * s + 0.01)], [r * s, r * s], 0.5, 0.5, gold=1, n=3)


def cape_scrolls(k=2.4):
    """The right half of the blue field's gold, as one sees it from behind; the left mirrors it."""
    a = Art(-8, 236, 150, 812, k)
    # From the collar down to the dragon.
    vine(a, [(44, 222), (38, 250), (26, 276), (8, 296), (0, 318)], 1.9)
    vine(a, [(28, 238), (20, 262), (8, 280), (0, 292)], 1.5)
    curl(a, [(0, 322), (6, 306), (18, 300)], 1, 4, 1.6)
    leaf(a, 26, 276, 40, 14, 1.9, 0.5)
    leaf(a, 36, 254, 62, 12, 1.7, 0.5)
    leaf(a, 0, 330, 24, 16, 2.0, -0.5)
    a.limb([(0, 334), (0, 300), (0, 272)], [0.4, 2.2, 0.2], 0.3, 0.7, gold=1, n=24)
    # A wreath under its tail.
    vine(a, [(0, 690), (10, 664), (34, 644), (54, 626), (58, 606), (54, 594)], 2.3)
    leaf(a, 24, 652, 62, 18, 2.2, -0.5)
    leaf(a, 46, 634, 84, 17, 2.2, -0.5)
    leaf(a, 57, 612, 30, 17, 2.0, -0.5)
    leaf(a, 46, 634, -28, 18, 2.0, 0.5)
    curl(a, [(0, 668), (6, 640), (18, 626)], 1, 6, 1.9)
    fleur(a, 0, 684, 62)
    # The flower in the middle of the hem.
    vine(a, [(0, 792), (22, 776), (48, 756), (66, 750)], 2.6)
    curl(a, [(40, 762), (58, 744), (74, 738)], 1, 6, 2.3)
    leaf(a, 20, 778, 34, 24, 2.8, 0.5)
    leaf(a, 34, 768, 94, 22, 2.4, 0.4)
    leaf(a, 50, 756, 28, 20, 2.4, 0.5)
    fleur(a, 0, 790, 100)
    # Flames at the corners.
    vine(a, [(66, 776), (88, 774), (104, 758), (106, 736), (98, 716), (92, 696), (95, 672)], 2.8)
    curl(a, [(106, 738), (98, 716), (82, 710), (70, 712)], -1, 6, 2.4)
    curl(a, [(104, 760), (92, 750), (84, 756)], -1, 6, 2.0)
    leaf(a, 96, 712, -26, 24, 2.7, -0.5)
    leaf(a, 93, 694, 24, 20, 2.3, 0.5)
    leaf(a, 105, 738, 26, 26, 2.8, 0.5)
    leaf(a, 104, 756, 52, 22, 2.5, 0.5)
    leaf(a, 84, 774, 74, 20, 2.3, -0.4)
    leaf(a, 76, 774, -60, 20, 2.3, 0.4)
    return a


def panel_scrolls(k=2.4):
    """The white panel's: x from its golden edge, y down the cape."""
    a = Art(0, 440, 92, 792, k)
    vine(a, [(20, 752), (36, 736), (50, 712), (52, 686), (40, 664), (24, 656)], 2.2)
    curl(a, [(52, 690), (40, 662), (22, 660), (15, 674)], -1, 8, 1.9)
    vine(a, [(46, 668), (30, 642), (20, 618), (14, 594), (16, 574)], 2.0)
    curl(a, [(16, 600), (13, 578), (20, 564)], 1, 6, 1.7)
    vine(a, [(14, 592), (18, 560), (11, 536), (15, 512), (9, 488), (8, 462)], 1.5)
    curl(a, [(16, 548), (11, 532), (17, 520)], 1, 4, 1.4)
    curl(a, [(32, 738), (34, 716), (28, 700)], -1, 6, 1.9)
    vine(a, [(20, 752), (44, 746), (62, 752), (76, 768)], 2.2)
    curl(a, [(44, 746), (62, 742), (72, 730)], -1, 7, 1.9)
    curl(a, [(26, 744), (16, 730), (14, 716)], 1, 5, 1.7)
    for q in ((48, 716, 40, 22, 2.3, 0.5), (52, 690, 24, 24, 2.3, 0.5), (36, 656, 52, 20, 2.0, 0.5), (26, 634, -34, 18, 1.9, -0.5), (22, 622, 46, 20, 2.0, 0.5), (16, 590, 52, 15, 1.7, 0.5), (14, 556, -30, 13, 1.5, -0.5), (13, 522, 44, 13, 1.5, 0.5), (11, 496, -28, 11, 1.3, -0.5), (9, 476, 30, 12, 1.3, 0.5), (62, 752, 60, 18, 2.1, 0.5), (56, 748, 128, 16, 2.0, -0.5), (40, 732, -42, 17, 1.9, -0.5)):
        leaf(a, *q)
    return a


def tabard_scrolls(k=5.0):
    a = Art(-22, 430, 22, 575, k)
    fleur(a, 0, 552, 66)
    for s in (-1, 1):
        curl(a, [(0, 530), (s * 5, 516), (s * 12, 510)], -s, 4, 1.3)
        curl(a, [(0, 548), (s * 5, 534), (s * 11, 532)], s, 3, 1.1)
    return a


if __name__ == "__main__":
    for name, a, ground in (("cape", cape_dragon(), (36, 48, 112)), ("breast", breast_dragon(), (150, 150, 165)), ("scrolls", cape_scrolls(), (36, 48, 112)), ("panel", panel_scrolls(), (222, 214, 206)), ("tabard", tabard_scrolls(), (36, 48, 112))):
        gy, gx = np.gradient(fo.blur(a.H, 1), 1 / a.k)
        lit = np.clip(0.72 - 0.35 * gx * 1.2 - 0.5 * gy * 1.2, 0.15, 1.25) * (0.35 + 0.65 * a.S)
        col = np.array([226, 220, 208.0]) * (1 - a.G[..., None]) + np.array([214, 170, 104.0]) * a.G[..., None]
        m = a.M[..., None]
        im = (np.array(ground, float) * (1 - m) * (0.4 + 0.6 * a.S[..., None]) + col * m * lit[..., None])
        Image.fromarray(np.clip(im, 0, 255).astype(np.uint8)).save(os.path.join(sys.argv[1], f"art-{name}.png"))
