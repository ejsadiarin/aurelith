"""The white dragon of Caldrath (#265): blender -b -P caldrath_dragon.py -- <raw.glb> [preview prefix]

Modelled as it rests: like a lion, awake, neck raised, wings half folded, the tail laid round one side. About 21 x 12 x 10 m; it
looks to -y, z = 0 is the floor under it. Head after the Dragonheart crest (Astra's crests-v3): two long horns, a mane of spines, a
small horn on the nose. Flesh is one skin (voxel remesh), horns, claws, belly plates and wing skin are laid on it.
Vertex alpha is how strongly the scales show (src/world/kingdom/WhiteDragon.ts draws them), 0 = smooth. The parts' own shade is
kept in the colours. `BONES` is its skeleton; how it sleeps and flies is in WhiteDragon.ts. `cd-dragon-lids` are its shut eyes.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

from build import shade
from highbell import put
from kit import Soup, srgb

PEARL = np.array(srgb(0xFBF6EC))
CREAM = np.array(srgb(0xF3E2C4))
HORN = np.array(srgb(0xEAD9B4))
TIP = np.array(srgb(0x9C7F55))
SKIN_A = np.array(srgb(0xF1E4DA))
SKIN_B = np.array(srgb(0xD9B7A6))
DARK = np.array(srgb(0x2B211E))


def spline(pts, per=8):
    """Catmull-Rom through rows of numbers."""
    p = np.array(pts, float)
    p = np.concatenate([[2 * p[0] - p[1]], p, [2 * p[-1] - p[-2]]])
    out = []
    for a, b, c, d in zip(p, p[1:], p[2:], p[3:]):
        for t in np.arange(per) / per:
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return np.array(out + [p[-2]])


def frames(line, side=(1.0, 0, 0)):
    """Tangent, side and up at every point, turning as little as possible on the way."""
    t = np.gradient(line, axis=0)
    t /= np.linalg.norm(t, axis=1, keepdims=True)
    u = np.array(side, float)
    us = []
    for k in t:
        u = u - k * (u @ k)
        u /= np.linalg.norm(u)
        us.append(u)
    us = np.array(us)
    return t, us, np.cross(us, t)


def skin(s, rows, col, ends=True, alpha=0.0):
    """Closed rings joined to one smooth skin."""
    rows = np.array(rows, float)
    m, n = rows.shape[:2]
    k = np.cross(np.roll(rows, -1, 1) - np.roll(rows, 1, 1), np.gradient(rows, axis=0))
    k /= np.maximum(np.linalg.norm(k, axis=2, keepdims=True), 1e-9)
    if (k * (rows - rows.mean(1, keepdims=True))).sum() < 0:
        k = -k
    f = [[i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j] for i in range(m - 1) for j in range(n)]
    col = np.asarray(col, float)
    c = np.repeat(col[:, None], n, 1).reshape(-1, 3) if col.ndim == 2 else np.tile(col, (m * n, 1))
    s.add(rows.reshape(-1, 3), f, np.concatenate([c, np.full((m * n, 1), alpha)], 1), n=k.reshape(-1, 3))
    if ends:
        for i, sg in ((0, -1), (-1, 1)):
            ax = (rows[-1].mean(0) - rows[0].mean(0)) * sg
            v = np.concatenate([[rows[i].mean(0)], rows[i]])
            s.add(v, [[0, 1 + j, 1 + (j + 1) % n] for j in range(n)], (*c[0 if i == 0 else -1], alpha), n=np.tile(ax / max(1e-9, np.linalg.norm(ax)), (n + 1, 1)))


def limb(s, pts, n=16, per=5, col=PEARL):
    """A round or flat limb: x, y, z, half width, half height."""
    p = spline([q if len(q) == 5 else (*q, q[3]) for q in pts], per)
    _, u, w = frames(p[:, :3])
    a = np.arange(n) * math.tau / n
    r = np.maximum(p[:, 3:], 0.01)
    skin(s, p[:, None, :3] + np.cos(a)[None, :, None] * u[:, None] * r[:, None, :1] + np.sin(a)[None, :, None] * w[:, None] * r[:, None, 1:], col)


def spike(s, pts, r, n=7, flat=1.0, rings=0):
    """A horn through points, thick at the foot, its tip darker; `rings` grooves run round it."""
    line = spline(pts, 7 if rings else 4)
    m = len(line)
    t = np.linspace(0, 1, m)
    _, u, w = frames(line, (0.31, 0.2, 0.9))
    k = r * (1 - t) ** 0.75 + 0.008
    if rings:
        k = k * (1 + 0.07 * np.cos(t * rings * math.tau) * (1 - t))
    a = np.arange(n) * math.tau / n
    rows = line[:, None] + np.cos(a)[None, :, None] * u[:, None] * k[:, None, None] + np.sin(a)[None, :, None] * w[:, None] * k[:, None, None] * flat
    skin(s, rows, HORN + (TIP - HORN) * (t[:, None] ** 2.2) * 0.8, ends=False)


# x, y, z, half width, half height: from the tail's tip to the back of the skull.
SPINE = [
    (6.6, -4.6, 0.22, 0.05, 0.05), (8.6, -2.2, 0.28, 0.2, 0.18), (9.6, 1.2, 0.42, 0.36, 0.33), (9.2, 4.8, 0.6, 0.54, 0.5), (7.4, 8.0, 0.8, 0.76, 0.7), (4.6, 9.9, 1.05, 1.05, 0.95),
    (1.8, 9.6, 1.45, 1.4, 1.3), (0.3, 7.4, 1.95, 1.85, 1.7), (0, 4.6, 2.2, 2.05, 1.95), (0, 1.6, 2.5, 2.2, 2.2), (0, -1.2, 3.0, 2.15, 2.35),
    (0, -3.0, 3.95, 1.6, 1.85), (0, -4.0, 5.2, 1.14, 1.35), (0, -4.35, 6.6, 0.88, 1.04), (-0.1, -4.3, 7.9, 0.76, 0.88), (-0.3, -4.75, 8.95, 0.7, 0.78), (-0.5, -5.8, 9.5, 0.68, 0.7),
]
FORE = np.array([-0.16, -0.94, -0.3])
FORE = FORE / np.linalg.norm(FORE)
SIDE = np.cross([0, 0, 1.0], FORE)
SIDE /= np.linalg.norm(SIDE)
OVER = np.cross(FORE, SIDE)
SKULL = np.array([-0.52, -5.9, 9.45])
BIG = 1.26


def at(f, q, u):
    """A point of the head: forward, to the side, up."""
    return SKULL + FORE * f * BIG + SIDE * q * BIG + OVER * u * BIG


def section(f, w, top, low, n=28, boxy=0.8):
    a = np.arange(n) * math.tau / n
    c, k = np.cos(a), np.sin(a)
    c, k = np.sign(c) * np.abs(c) ** boxy, np.sign(k) * np.abs(k) ** boxy
    return np.array([at(f, w * x, top * y if y > 0 else low * y) for x, y in zip(c, k)])


def toes(s, g, x, y):
    for i in range(4):
        o = (i - 1.5) * 0.34
        limb(s, [(g * x + o * 0.7, y + 0.3, 0.45, 0.2), (g * x + o * 1.1, y - 0.35, 0.52, 0.21), (g * x + o * 1.4, y - 0.85, 0.26, 0.19)], 10, 4)


def hind_foot(g):
    """Shin and foot are a skin of their own: at rest they lie under the thigh and against the elbow, and must come away from both."""
    s = Soup()
    limb(s, [(g * 2.86, 3.5, 1.25, 0.5, 0.55), (g * 2.86, 4.4, 1.15, 0.56, 0.62), (g * 2.85, 5.4, 1.0, 0.5, 0.52), (g * 2.85, 6.3, 0.92, 0.42, 0.46)], 16)
    limb(s, [(g * 2.8, 6.4, 0.9, 0.5, 0.6), (g * 3.2, 5.0, 0.6, 0.45, 0.45), (g * 3.4, 3.2, 0.5, 0.5, 0.4), (g * 3.4, 2.2, 0.42, 0.66, 0.36), (g * 3.4, 1.6, 0.34, 0.5, 0.26)], 16)
    toes(s, g, 3.4, 1.9)
    return s


def flesh():
    """Everything soft, still in separate pieces."""
    s = Soup()
    limb(s, SPINE, 28, 6)
    for g in (-1, 1):
        # Forelegs lie before it, the hind legs are drawn up beside the belly.
        limb(s, [(g * 1.3, -1.9, 3.7, 0.9, 1.1), (g * 2.0, -1.2, 2.6, 0.95, 1.2), (g * 2.65, 0.3, 1.25, 0.68, 0.8), (g * 2.75, -1.6, 0.85, 0.56, 0.6), (g * 2.65, -3.5, 0.66, 0.46, 0.46), (g * 2.65, -4.4, 0.5, 0.62, 0.42), (g * 2.65, -5.0, 0.38, 0.5, 0.3)], 18)
        limb(s, [(g * 1.0, 6.9, 2.5, 0.9, 1.0), (g * 2.0, 6.2, 2.2, 1.05, 1.7), (g * 2.7, 4.6, 1.75, 0.95, 1.55), (g * 3.0, 3.2, 1.2, 0.7, 0.9)], 18)
        toes(s, g, 2.65, -4.7)
        # The wing's arm.
        limb(s, [(g * 1.1, -1.0, 4.4, 0.75), (g * 2.0, 0.1, 5.2, 0.6), (g * 3.3, 1.7, 5.9, 0.4), (g * 3.75, 0.6, 6.9, 0.34), (g * 4.3, -1.4, 8.4, 0.3)], 14)
        # Brow, cheek and the swelling round the nostril.
        limb(s, [(*at(-0.45, g * 0.52, 0.42), 0.2), (*at(0.2, g * 0.64, 0.5), 0.27), (*at(0.75, g * 0.62, 0.42), 0.24), (*at(1.25, g * 0.47, 0.24), 0.17), (*at(2.0, g * 0.27, 0.16), 0.1)], 10)
        limb(s, [(*at(-0.3, g * 0.66, 0.0), 0.2), (*at(0.5, g * 0.66, -0.06), 0.2), (*at(1.2, g * 0.5, -0.06), 0.16), (*at(2.0, g * 0.36, -0.08), 0.1)], 10)
        limb(s, [(*at(-0.5, g * 0.55, -0.25), 0.3), (*at(0.1, g * 0.66, -0.25), 0.36), (*at(0.8, g * 0.52, -0.2), 0.22)], 10)
        limb(s, [(*at(2.35, g * 0.2, 0.12), 0.1), (*at(2.68, g * 0.22, 0.12), 0.16), (*at(2.92, g * 0.18, 0.0), 0.09)], 10)
    head = [(-0.9, 0.55, 0.55, 0.55), (-0.3, 0.7, 0.6, 0.56), (0.3, 0.72, 0.56, 0.42), (0.9, 0.56, 0.42, 0.34), (1.5, 0.43, 0.3, 0.31), (2.1, 0.36, 0.23, 0.3), (2.6, 0.34, 0.22, 0.3), (2.9, 0.25, 0.15, 0.3), (3.08, 0.12, 0.05, 0.26)]
    head = spline(head, 4)
    skin(s, [section(*h) for h in head], PEARL)
    return s


def jaw(s):
    rows = spline([(-0.5, 0.5, -0.1, 0.78), (0.3, 0.62, -0.14, 0.76), (1.0, 0.5, -0.16, 0.62), (1.7, 0.38, -0.16, 0.54), (2.4, 0.335, -0.16, 0.54), (2.78, 0.24, -0.16, 0.54), (2.92, 0.08, -0.22, 0.44)], 4)
    n = 20
    a = np.arange(n) * math.tau / n
    out = []
    for f, w, hi, lo in rows:
        out.append([at(f, w * math.cos(t), (hi - lo) / 2 + (hi + lo) / 2 * math.sin(t)) for t in a])
    skin(s, out, PEARL * 0.97, alpha=0.35)
    # The mouth is shut: a dark line, and a few teeth over it.
    for g in (-1, 1):
        line = [at(f, g * w, -0.33 + z) for f, w, z in ((0.05, 0.635, 0.1), (0.5, 0.605, 0.0), (1.0, 0.505, -0.03), (1.5, 0.415, 0.0), (2.0, 0.36, 0.0), (2.5, 0.332, -0.02), (2.8, 0.24, 0.0), (2.94, 0.06, 0.01))]
        limb(s, [(*p, 0.028) for p in line], 6, 4, DARK)
        for f, w, k in ((1.35, 0.44, 0.1), (1.75, 0.395, 0.12), (2.15, 0.365, 0.1), (2.55, 0.34, 0.19)):
            spike(s, [at(f, g * (w - 0.03), -0.27), at(f, g * (w + 0.015), -0.3 - k * 0.6), at(f - 0.03, g * (w + 0.0), -0.3 - k * 1.3)], 0.05, 6)


def hard(s, skull, eyes, lids, claws):
    line = spline(SPINE, 6)
    _, u, w = frames(line[:, :3])
    if w[60][2] < 0:
        w = -w
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line[:, :3], axis=0), axis=1))])
    whole = run[-1]

    def on(d):
        pick = lambda a: np.array([np.interp(d, run, a[:, i]) for i in range(a.shape[1])])
        t = pick(np.gradient(line[:, :3], axis=0))
        return pick(line), t / np.linalg.norm(t), pick(u), pick(w)

    # Belly plates from the throat to the root of the tail, each lapping over the next.
    d = whole * 0.32
    while d < whole - 0.5:
        step = 0.42 if d > whole * 0.62 else 0.6
        rows, cols = [], []
        for k, o in ((0.0, 0.015), (0.55, 0.05), (1.0, 0.1), (1.02, -0.05)):
            p, t, q, r = on(d + step * k)
            a = np.linspace(-1.0, 1.0, 13)
            rows.append([p[:3] + q * math.sin(b) * (p[3] + o * math.cos(b * 1.3)) - r * math.cos(b) * (p[4] + o * math.cos(b * 1.3)) for b in a])
            cols.append(np.array([CREAM * (0.98 - 0.12 * abs(b) ** 2) * (0.72 if k > 1 else 0.9 + 0.12 * k) for b in a]))
        rows = np.array(rows)
        nn = np.cross(np.gradient(rows, axis=1), np.gradient(rows, axis=0))
        nn /= np.maximum(np.linalg.norm(nn, axis=2, keepdims=True), 1e-9)
        mid = on(d)[0][:3]
        if (nn * (rows - mid)).sum() < 0:
            nn = -nn
        m, n = rows.shape[:2]
        f = [[i * n + j, i * n + j + 1, (i + 1) * n + j + 1, (i + 1) * n + j] for i in range(m - 1) for j in range(n - 1)]
        s.add(rows.reshape(-1, 3), f, np.concatenate([np.array(cols).reshape(-1, 3), np.zeros((m * n, 1))], 1), n=nn.reshape(-1, 3))
        d += step
    # Spines along the back: a mane on the neck, tall on the shoulders, small on the tail.
    d = whole * 0.03
    while d < whole - 0.25:
        k = d / whole
        p, t, q, r = on(d)
        tall = np.interp(k, [0, 0.15, 0.45, 0.62, 0.75, 0.9, 1], [0.4, 0.75, 1.15, 1.55, 1.35, 1.15, 0.85])
        foot = p[:3] + r * (p[4] - 0.12)
        spike(s, [foot, foot + r * tall * 0.55 - t * tall * 0.22, foot + r * tall * 0.85 - t * tall * 0.85], 0.15 * tall + 0.05, 7, flat=0.6)
        if k > 0.76:
            for g in (-1, 1):
                b = 0.52 * g
                o = q * math.sin(b) + r * math.cos(b)
                foot = p[:3] + q * math.sin(b) * (p[3] - 0.08) + r * math.cos(b) * (p[4] - 0.08)
                spike(s, [foot, foot + o * tall * 0.35 - t * tall * 0.3, foot + o * tall * 0.5 - t * tall * 0.85], 0.1, 6)
        d += tall * 0.78 + 0.12
    for g in (-1, 1):
        # The two long horns, the lower pair, the jaw's spikes.
        spike(skull, [at(0.1, g * 0.34, 0.2), at(-0.7, g * 0.58, 0.86), at(-1.9, g * 0.92, 1.35), at(-3.0, g * 1.12, 1.35), at(-3.9, g * 1.1, 1.75)], 0.27, 12, rings=13)
        spike(skull, [at(-0.1, g * 0.5, 0.12), at(-1.0, g * 0.95, 0.36), at(-1.8, g * 1.2, 0.34), at(-2.5, g * 1.28, 0.62)], 0.17, 9, rings=8)
        for f, q, z, k in ((-0.55, 0.78, -0.08, 1.25), (-0.4, 0.82, -0.36, 1.05), (-0.2, 0.7, -0.62, 0.8), (0.35, 0.6, -0.68, 0.5)):
            spike(skull, [at(f + 0.25, g * (q - 0.34), z), at(f - 0.45 * k, g * (q + 0.22 * k), z - 0.03), at(f - 1.0 * k, g * (q + 0.3 * k), z + 0.1 * k)], 0.12 * k ** 0.5, 7)
        spike(skull, [at(0.55, g * 0.56, 0.45), at(0.3, g * 0.68, 0.82), at(-0.05, g * 0.72, 0.98)], 0.1, 7)
        spike(skull, [at(2.5, g * 0.12, -0.4), at(2.35, g * 0.15, -0.72), at(2.0, g * 0.17, -0.92)], 0.08, 6)
        # The eye: gold, a slit in it, under the brow.
        e = at(0.98, g * 0.555, 0.17)
        out = SIDE * g * 0.86 + FORE * 0.42 + OVER * 0.12
        out /= np.linalg.norm(out)
        x = np.cross(OVER, out)
        x /= np.linalg.norm(x)
        y = np.cross(out, x)
        a = np.arange(14) * math.tau / 14
        for rr, (hw, hh), o, c, into in ((0, (0.26, 0.16), 0.03, DARK, skull), (0, (0.21, 0.115), 0.06, np.array(srgb(0xFFB52E)), eyes), (0, (0.035, 0.105), 0.075, DARK * 0.3, eyes)):
            ring = np.array([e + out * o + x * math.cos(t) * hw + y * math.sin(t) * hh * (1 if math.sin(t) < 0 else 0.8) for t in a])
            into.add(np.concatenate([[e + out * (o + 0.035)], ring]), [[0, 1 + j, 1 + (j + 1) % 14] for j in range(14)], (*c, 0.0), n=np.tile(out, (15, 1)))
        for y0, y1, k_ in ((-0.19, 0.0, 0.93), (0.0, 0.17, 1.0)):
            q = lambda u, v: e + out * (0.115 - 0.5 * u * u) + x * u + y * v * math.sqrt(max(0.0, 1 - (u / 0.29) ** 2))
            for u0, u1 in zip(np.linspace(-0.28, 0.28, 9), np.linspace(-0.28, 0.28, 9)[1:]):
                lids.add([q(u0, y0), q(u1, y0), q(u1, y1), q(u0, y1)], [[0, 1, 2, 3]], (*PEARL * k_, 0.0), n=np.tile(out, (4, 1)))
        n_ = at(2.8, g * 0.175, 0.07)
        v = np.array([n_ + (FORE * 0.55 + SIDE * g) * 0.06 + FORE * math.cos(t) * 0.1 + OVER * math.sin(t) * 0.05 for t in a[::2]])
        skull.add(np.concatenate([[v.mean(0)], v]), [[0, 1 + j, 1 + (j + 1) % 7] for j in range(7)], (*DARK, 0.0), n=np.tile(SIDE * g, (8, 1)))
        # Claws.
        for y, x_ in ((-4.7, 2.65), (1.9, 3.4)):
            for i in range(4):
                o = (i - 1.5) * 0.34
                x0 = g * x_ + o * 1.4
                spike(claws[y > 0, g], [(x0, y - 0.8, 0.36), (x0 + o * 0.12, y - 1.2, 0.36), (x0 + o * 0.16, y - 1.55, 0.05)], 0.13, 8)
    spike(skull, [at(2.55, 0, 0.08), at(2.45, 0, 0.4), at(2.15, 0, 0.62)], 0.13, 8)
    # Shields down the bridge of the nose.
    for i, f in enumerate((0.55, 0.95, 1.32, 1.66, 1.97)):
        z = float(np.interp(f, [0.3, 0.9, 1.5, 2.1], [0.56, 0.42, 0.3, 0.23]))
        k = 1.0 - 0.13 * i
        spike(skull, [at(f + 0.1, 0, z - 0.1), at(f - 0.1 * k, 0, z + 0.08), at(f - 0.42 * k, 0, z + 0.17 * k + 0.05)], 0.17 * k, 8, flat=0.5)
    # The tail ends in a blade.
    for k, (dx, dy, dz) in enumerate(((-1.5, -1.0, 0.12), (-0.9, -1.4, 0.5), (-1.2, -0.3, 0.55), (-0.3, -0.9, 0.75))):
        spike(s, [(6.9, -4.3, 0.22), (6.9 + dx * 0.5, -4.3 + dy * 0.5, 0.25 + dz * 0.4), (6.9 + dx, -4.3 + dy, 0.2 + dz)], 0.15, 7)


def wing(parts, g):
    """Half folded: four long fingers from the wrist back along the flank, skin between them hanging in bows."""
    wrist = np.array([4.3, -1.4, 8.4])
    tips = np.array([(4.3, 7.6, 7.4), (5.5, 8.6, 5.2), (5.8, 7.6, 3.1), (5.0, 5.6, 1.6)])
    bulge = np.array([(0.5, 0.2, 1.5), (0.9, 0.2, 1.2), (1.1, 0, 0.8), (1.0, -0.4, 0.3)])
    turn = np.array([g, 1, 1.0])
    line = lambda i, t: wrist + (tips[i] - wrist) * t + bulge[i] * 4 * t * (1 - t) * 0.62
    side = 'L' if g > 0 else 'R'
    for i in range(4):
        s = Soup()
        pts = [(*(line(i, t) * turn), 0.17 * (1 - t) ** 0.7 + 0.03) for t in np.linspace(0, 1, 7)]
        limb(s, pts, 8, 3, PEARL * 0.98)
        parts.append((s, only(f'f{i + 1}{side}')))
    elbow, root = np.array([3.3, 1.7, 5.9]), np.array([1.7, 5.4, 3.7])
    sheets = [(lambda t, i=i: line(i, t), lambda t, i=i: line(i + 1, t), 0.16) for i in range(3)]
    # From the last finger to the elbow and the flank; and the small sail before the arm.
    sheets.append((lambda t: line(3, t), lambda t: elbow + (root - elbow) * t + np.array([0.5, 0, 0.3]) * 4 * t * (1 - t) * 0.5 if t > 0 else wrist, 0.12))
    sheets.append((lambda t: wrist + (np.array([1.3, -1.9, 4.6]) - wrist) * t, lambda t: wrist + (elbow - wrist) * min(1, t * 2) if t < 0.5 else elbow + (np.array([1.3, -0.4, 4.8]) - elbow) * (t * 2 - 1), 0.1))
    f = lambda i: only(f'f{i}{side}')
    near = near_bones([f'arm{side}', f'fore{side}', 'chest', 'spine', 'hips'])
    ties = [(f(1), f(2)), (f(2), f(3)), (f(3), f(4)), (f(4), near), (near, near)]
    for (a, b, sag), (ta, tb) in zip(sheets, ties):
        m, n = 15, 9
        rows = np.zeros((m, n, 3))
        cols = np.zeros((m, n, 3))
        ends = np.zeros((2, m, n, 3))
        mixed = np.tile(np.linspace(0, 1, n), (m, 1))
        for i, t in enumerate(np.linspace(0, 1, m)):
            for j, q in enumerate(np.linspace(0, 1, n)):
                bow = 4 * q * (1 - q)
                tt = t * (1 - sag * bow)
                pa, pb = a(tt), b(tt)
                p = pa + (pb - pa) * q
                ends[0, i, j], ends[1, i, j] = pa * turn, pb * turn
                hang = np.linalg.norm(pb - pa) * 0.13 * bow
                rows[i, j] = (p + np.array([-0.9, 0, -0.35]) * hang) * turn
                cols[i, j] = SKIN_A + (SKIN_B - SKIN_A) * min(1, (0.25 + 0.75 * bow) * (0.15 + 0.85 * t))
        k = np.cross(np.gradient(rows, axis=1), np.gradient(rows, axis=0))
        k /= np.maximum(np.linalg.norm(k, axis=2, keepdims=True), 1e-9)
        if (k[:, :, 0] * g).sum() < 0:
            k = -k
        face = [[i * n + j, i * n + j + 1, (i + 1) * n + j + 1, (i + 1) * n + j] for i in range(m - 1) for j in range(n - 1)]
        tie = ta(ends[0].reshape(-1, 3)) * (1 - mixed.reshape(-1, 1)) + tb(ends[1].reshape(-1, 3)) * mixed.reshape(-1, 1)
        for o, dim in ((1, 1.0), (-1, 0.82)):
            s = Soup()
            s.add((rows + k * 0.03 * o).reshape(-1, 3), face, np.concatenate([cols.reshape(-1, 3) * dim, np.zeros((m * n, 1))], 1), n=(k * o).reshape(-1, 3))
            parts.append((s, lambda v, tie=tie: tie))
    w = wrist * turn
    s = Soup()
    spike(s, [w + [0, 0.1, 0], w + [g * 0.1, -0.35, 0.6], w + [g * 0.05, -0.2, 1.35]], 0.2, 8)
    parts.append((s, only(f'fore{side}')))


# ---------------------------------------------------------------- the skeleton

J = [np.array(q[:3], float) for q in SPINE]
# name: (parent, joint, end, thickness)
BONES = {"hips": (None, J[8], J[7], 2.0), "spine": ("hips", J[8], J[9], 2.2), "chest": ("spine", J[9], J[10], 2.3), "breast": ("chest", J[10], J[11], 2.1)}
for i, (k, t) in enumerate(zip(range(7, 0, -1), (1.6, 1.3, 1.0, 0.75, 0.55, 0.42, 0.3))):
    BONES[f"tail{i + 1}"] = (f"tail{i}" if i else "hips", J[k], J[k - 1], t)
for i, (k, t) in enumerate(zip(range(11, 16), (1.55, 1.15, 0.95, 0.85, 0.8))):
    BONES[f"neck{i + 1}"] = (f"neck{i}" if i else "breast", J[k], J[k + 1], t)
BONES["head"] = ("neck5", J[16], at(3.0, 0, -0.1), 0.85)
for g, side in ((1, "L"), (-1, "R")):
    m = np.array([g, 1, 1.0])
    BONES[f"arm{side}"] = ("breast", np.array([1.1, -1.0, 4.4]) * m, np.array([3.3, 1.7, 5.9]) * m, 0.62)
    BONES[f"fore{side}"] = (f"arm{side}", np.array([3.3, 1.7, 5.9]) * m, np.array([4.3, -1.4, 8.4]) * m, 0.4)
    for i, tip in enumerate(((4.3, 7.6, 7.4), (5.5, 8.6, 5.2), (5.8, 7.6, 3.1), (5.0, 5.6, 1.6))):
        BONES[f"f{i + 1}{side}"] = (f"fore{side}", np.array([4.3, -1.4, 8.4]) * m, np.array(tip) * m, 0.15)
    BONES[f"legF{side}"] = ("breast", np.array([1.5, -1.8, 3.3]) * m, np.array([2.65, 0.3, 1.25]) * m, 1.0)
    BONES[f"shinF{side}"] = (f"legF{side}", np.array([2.65, 0.3, 1.25]) * m, np.array([2.65, -3.5, 0.66]) * m, 0.62)
    BONES[f"pawF{side}"] = (f"shinF{side}", np.array([2.65, -3.5, 0.66]) * m, np.array([2.65, -5.6, 0.36]) * m, 0.62)
    BONES[f"legB{side}"] = ("hips", np.array([1.2, 6.6, 2.4]) * m, np.array([2.9, 3.6, 1.3]) * m, 1.15)
    BONES[f"shinB{side}"] = (f"legB{side}", np.array([2.9, 3.6, 1.3]) * m, np.array([2.9, 6.2, 0.85]) * m, 0.6)
    BONES[f"pawB{side}"] = (f"shinB{side}", np.array([2.9, 6.2, 0.85]) * m, np.array([3.4, 2.7, 0.44]) * m, 0.56)
    BONES[f"toeB{side}"] = (f"pawB{side}", np.array([3.4, 2.7, 0.44]) * m, np.array([3.4, 0.6, 0.3]) * m, 0.6)
NAMES = list(BONES)


def only(name):
    """All of it hangs on one bone."""
    def tie(v):
        w = np.zeros((len(v), len(NAMES)))
        w[:, NAMES.index(name)] = 1
        return w
    return tie


def near_bones(names, sharp=7.0):
    """Each point follows the bones it lies next to, measured in the limb's own thickness."""
    def tie(v):
        w = np.zeros((len(v), len(NAMES)))
        for name in names:
            _, a, b, thick = BONES[name]
            t = np.clip(((v - a) @ (b - a)) / ((b - a) @ (b - a)), 0, 1)
            # The thin end of the tail lies beside the paws: its blade must not hang on them.
            d = np.linalg.norm(v - a - t[:, None] * (b - a), axis=1) / (max(thick, 0.75) if name.startswith("tail") else thick)
            w[:, NAMES.index(name)] = 1 / np.maximum(d, 0.15) ** sharp
        low = np.sort(w, axis=1)[:, -4][:, None]
        w = np.where(w >= low, w, 0)
        w = w / w.sum(1, keepdims=True)
        w = np.where(w > 0.03, w, 0)
        return w / w.sum(1, keepdims=True)
    return tie


def rig(meshes):
    """The armature, and every mesh tied to it. `meshes`: [(object, weights)]."""
    arm = bpy.data.objects.new("dragon", bpy.data.armatures.new("dragon"))
    bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    for name, (parent, a, b, _) in BONES.items():
        e = arm.data.edit_bones.new(name)
        e.head, e.tail = a, b
        if parent:
            e.parent = arm.data.edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    for ob, w in meshes:
        for i, name in enumerate(NAMES):
            who = np.nonzero(w[:, i] > 0.004)[0]
            if len(who):
                group = ob.vertex_groups.new(name=name)
                for k in who:
                    group.add([int(k)], float(w[k, i]), "REPLACE")
        mod = ob.modifiers.new("rig", "ARMATURE")
        mod.object = arm
        ob.parent = arm


def one_skin(s, voxel=0.075, keep=30000):
    """The soft pieces become one skin."""
    ob = bpy.data.objects.new("flesh", s.mesh("flesh"))
    bpy.context.scene.collection.objects.link(ob)
    me = ob.data
    for name in [a.name for a in me.color_attributes]:
        me.color_attributes.remove(me.color_attributes[name])
    r = ob.modifiers.new("r", "REMESH")
    r.mode, r.voxel_size = "VOXEL", voxel
    q = ob.modifiers.new("s", "SMOOTH")
    q.factor, q.iterations = 0.5, 5
    d = ob.modifiers.new("d", "DECIMATE")
    dg = bpy.context.evaluated_depsgraph_get()
    d.show_viewport = False
    dg.update()
    faces = len(ob.evaluated_get(dg).data.polygons) * 2
    d.show_viewport = True
    d.ratio = min(1.0, keep / faces)
    dg.update()
    got = ob.evaluated_get(dg).to_mesh()
    got.calc_loop_triangles()
    v = np.empty(len(got.vertices) * 3, np.float32)
    n = np.empty(len(got.vertices) * 3, np.float32)
    f = np.empty(len(got.loop_triangles) * 3, np.int32)
    got.vertices.foreach_get("co", v)
    got.vertices.foreach_get("normal", n)
    got.loop_triangles.foreach_get("vertices", f)
    ob.evaluated_get(dg).to_mesh_clear()
    bpy.data.objects.remove(ob)
    return v.reshape(-1, 3), n.reshape(-1, 3), f.reshape(-1, 3)


def paint(v, n):
    """Pearl, warmer below, a breath of blue on the back, darker round eyes and nostrils."""
    down = np.clip(-n[:, 2] * 0.5 + 0.35, 0, 1)[:, None]
    c = PEARL + (CREAM - PEARL) * down * 0.7
    back = np.clip(n[:, 2], 0, 1)[:, None]
    c = c * (1 + (np.array([1.0, 1.0, 1.0]) - 1) * back)
    face = np.linalg.norm(v - at(0.9, 0, 0), axis=1)
    a = np.where(face < 1.2, 0.45, np.interp(face, [1.2, 3.2], [0.45, 1.0]))
    return np.concatenate([c, a[:, None]], 1)


def own_shade(s, rays=28):
    """What the parts take from each other's light, kept in the colours; shade is a cool colour, not a darkness."""
    v, n, c = s.verts(), np.concatenate(s.n), np.concatenate(s.c)
    tri = [t for f in s.f for t in (f.tolist() if f.shape[1] == 3 else np.concatenate([f[:, :3], f[:, [0, 2, 3]]]).tolist())]
    tree = BVHTree.FromPolygons(v.tolist(), tri)
    i = np.arange(rays) + 0.5
    z = np.sqrt(1 - i / rays)
    a = i * 2.39996
    disc = np.stack([np.cos(a) * np.sqrt(i / rays), np.sin(a) * np.sqrt(i / rays), z], 1)
    out = np.zeros(len(v))
    for k in range(len(v)):
        w = n[k]
        h = np.array([1.0, 0, 0]) if abs(w[0]) < 0.8 else np.array([0, 1.0, 0])
        x = np.cross(w, h)
        x /= max(np.linalg.norm(x), 1e-9)
        d = disc @ np.array([x, np.cross(w, x), w])
        o = Vector(v[k] + w * 0.05)
        open_ = 0.0
        for q in d:
            if tree.ray_cast(o, Vector(q), 7.0)[0] is None:
                # The floor gives back a little.
                open_ += 1.0 if q[2] > 0 else 0.45
        out[k] = open_ / rays
    k = np.clip(out * 1.12, 0, 1)[:, None]
    c[:, :3] *= np.array([0.46, 0.42, 0.42]) * (1 - k) + k
    s.c = np.split(c, np.cumsum([len(q) for q in s.c])[:-1])


def make():
    parts, eyes, lids, skull, trunk = [], Soup(), Soup(), Soup(), Soup()
    claws = {(hind, g): Soup() for hind in (False, True) for g in (-1, 1)}
    jaw(skull)
    hard(trunk, skull, eyes, lids, claws)
    loose = near_bones([k for k in NAMES if (k[0] != "f" or k[:4] == "fore") and k[:-1] not in ("shinB", "pawB", "toeB")])
    parts = [(trunk, loose), (skull, only("head"))]
    # Each foot follows its own leg only, whatever it lies against at rest.
    foot = {g: near_bones([k + "RL"[g > 0] for k in ("shinB", "pawB", "toeB")]) for g in (-1, 1)}
    for soft, keep, tie in ((flesh(), 27400, loose), (hind_foot(-1), 1700, foot[-1]), (hind_foot(1), 1700, foot[1])):
        v, n, f = one_skin(soft, keep=keep)
        body = Soup()
        body.add(v, f, paint(v, n), n=n)
        parts.append((body, tie))
    for (hind, g), piece in claws.items():
        parts.append((piece, only(("toeB" if hind else "pawF") + "RL"[g > 0])))
    for g in (-1, 1):
        wing(parts, g)
    s = Soup()
    for piece, _ in parts:
        s.merge(piece)
    own_shade(s)
    v = s.verts()
    print("dragon", np.round(v.min(0), 1), np.round(v.max(0), 1))
    ties = [np.concatenate([tie(piece.verts().astype(float)) for piece, tie in parts]), only("head")(eyes.verts()), only("head")(lids.verts())]
    names = ["cd-dragon", "cd-dragon-eyes", "cd-dragon-lids"]
    for name, piece in zip(names, (s, eyes, lids)):
        put(name, piece)
    rig([(bpy.data.objects[name], w) for name, w in zip(names, ties)])


def look(path):
    """Three quick pictures side by side, for the modeller's eye only."""
    scene = bpy.context.scene
    mat = bpy.data.materials.new("m")
    mat.use_nodes = True
    t = mat.node_tree
    a = t.nodes.new("ShaderNodeAttribute")
    a.attribute_name = "Col"
    t.links.new(a.outputs[0], t.nodes["Principled BSDF"].inputs[0])
    t.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.6
    for o in scene.objects:
        if o.type == "MESH":
            o.data.materials.clear()
            o.data.materials.append(mat)
        if o.type == "LIGHT":
            o.data.color, o.data.energy = (1, 0.93, 0.82), 3.2
            o.rotation_euler = (math.radians(48), 0, math.radians(-38))
    scene.world.node_tree.nodes["Background"].inputs[0].default_value = (0.42, 0.5, 0.66, 1)
    scene.world.node_tree.nodes["Background"].inputs[1].default_value = 0.8
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 12
    scene.view_settings.view_transform = "Standard"
    scene.render.resolution_x, scene.render.resolution_y = 900, 640
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    scene.collection.objects.link(cam)
    scene.camera = cam
    for i, (eye, to, lens) in enumerate((((-14, -23, 5.5), (1.2, 0, 5.2), 35), ((-6.5, -14.5, 8.2), (-0.7, -7.3, 9.6), 46), ((8.5, -13.0, 9.0), (-0.7, -7.3, 9.6), 46), ((0, -26, 2.0), (0, 0, 5.6), 34))):
        cam.location = eye
        cam.rotation_euler = (Vector(to) - Vector(eye)).to_track_quat("-Z", "Y").to_euler()
        cam.data.lens = lens
        scene.render.filepath = f"{path}-{i}.png"
        bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    import kit

    ARGS = sys.argv[sys.argv.index("--") + 1 :]
    kit.fresh(kit.Mood())
    make()
    bpy.ops.object.select_all(action="DESELECT")
    for o in bpy.data.objects:
        o.select_set(o.type in ("MESH", "ARMATURE"))
    bpy.ops.export_scene.gltf(filepath=ARGS[0], export_format="GLB", use_selection=True, export_yup=True, export_normals=True, export_texcoords=False, export_materials="NONE", export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_animations=False, export_skins=True, export_lights=False)
    if len(ARGS) > 1:
        look(ARGS[1])
