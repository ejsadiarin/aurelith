"""The Faceless Blade (#161), the body the game moves: blender -b -P blade.py -- <raw.glb>

The figure of the concept (`blade_concept.py`) at rest: a man's size, arms
hanging a little out, the bones unturned. Its cloth hangs on chains the game
swings: hems, tails, sleeves, scarf, hair, rope. UV.x is what a surface is
(KIND), UV.y how near its torn edge (cloth), how hard its edge (steel).
"""
import math
import os
import sys

sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "world")]
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

import figure
import kit
import stone
from court import Solids
from figure import BONES, bone, curve, nearness, put, tube, write
from kit import fbm, noise, ridged, smooth, srgb

OUT = sys.argv[sys.argv.index("--") + 1]
KIND = dict(robe=0.04, hakama=0.12, wrap=0.2, scarf=0.28, paper=0.36, straw=0.44, rope=0.52, glove=0.6, steel=0.68, lacquer=0.76, iron=0.84, hair=0.92)
figure.KIND.update(KIND)
C = {k: np.array(srgb(v)) for k, v in dict(robe=0x262C3A, robe2=0x12151E, tunic=0x2A303E, indigo=0x141824, under=0x74767A, hakama=0x34373F, hakama2=0x181A20, scarf=0x982C25, scarf2=0x450F0E, wrap=0x9A978C, wrap2=0x4C4A44, glove=0x26262B, rope=0xA8905E, rope2=0x5E4B2C, straw=0xB2925A, straw2=0x57431F, paper=0xEDE8DB, hair=0x0B0C11, dark=0x08090C, iron=0x3A3B40, gold=0x9A7438, lacquer=0x0B0C13, steel=0xB9C2CA, steel2=0x6A747E, ray=0xC9C2AE).items()}
P = lambda *a: np.array(a, float)
PI = math.pi
grid = stone.grid_faces
unit = lambda v: np.asarray(v, float) / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)

# ------------------------------------------------------------------ bones

bone("root", None, (0, 0, 0))
bone("pelvis", "root", (0, 0.0, 0.98), (0, 0.0, 1.05), 0.15)
bone("spine_01", "pelvis", (0, 0.005, 1.09), (0, 0.01, 1.17), 0.13)
bone("spine_02", "spine_01", (0, 0.01, 1.2), (0, 0.01, 1.3), 0.15)
bone("spine_03", "spine_02", (0, 0.01, 1.33), (0, 0.0, 1.5), 0.18)
bone("neck_01", "spine_03", (0, -0.005, 1.555), (0, -0.015, 1.63), 0.07)
bone("Head", "neck_01", (0, -0.015, 1.65), (0, -0.02, 1.78), 0.1)
bone("hat", "Head", (0, -0.008, 1.83))
SH = {}
for s, x in (("l", 1), ("r", -1)):
    bone(f"clavicle_{s}", "spine_03", (x * 0.03, 0.0, 1.5), (x * 0.15, 0.0, 1.5), 0.09)
    bone(f"upperarm_{s}", f"clavicle_{s}", (x * 0.18, 0.005, 1.49), (x * 0.33, 0.02, 1.26), 0.07)
    bone(f"lowerarm_{s}", f"upperarm_{s}", (x * 0.345, 0.02, 1.245), (x * 0.45, -0.04, 1.05), 0.055)
    bone(f"hand_{s}", f"lowerarm_{s}", (x * 0.465, -0.05, 1.005), (x * 0.49, -0.065, 0.93), 0.045)
    bone(f"thigh_{s}", "pelvis", (x * 0.095, 0.0, 0.93), (x * 0.11, -0.01, 0.55), 0.11)
    bone(f"calf_{s}", f"thigh_{s}", (x * 0.112, -0.012, 0.51), (x * 0.118, 0.012, 0.13), 0.08)
    bone(f"foot_{s}", f"calf_{s}", (x * 0.12, 0.015, 0.095), (x * 0.123, -0.07, 0.05), 0.05)
    bone(f"ball_{s}", f"foot_{s}", (x * 0.124, -0.12, 0.035), (x * 0.126, -0.19, 0.03), 0.04)
GRIP_R = P(-0.492, -0.068, 0.915)
GRIP_L = P(0.492, -0.068, 0.915)
bone("sword", "hand_r", GRIP_R)
bone("saya", "hand_l", GRIP_L)
# Cloth. Every chain hangs from where it is sewn on.
FOUR = dict(f=(0.0, -1), o=(1, 0), b=(0, 1), i=(-1, 0))
for s, x in (("l", 1), ("r", -1)):
    for d, (ox, oy) in FOUR.items():
        for k in range(3):
            r = (0.135, 0.17, 0.2)[k]
            z = (0.52, 0.36, 0.2)[k]
            c = P(x * 0.125, 0.0, z)
            n = (0.17, 0.2, 0.225)[k]
            a = c + P(ox * x * r * (0.62 if d == "i" else 1), oy * r, 0)
            bone(f"hem_{s}{d}{k}", f"calf_{s}" if k == 0 else f"hem_{s}{d}{k-1}", a, P(x * 0.125, 0, z - 0.16) + P(ox * x * n * (0.62 if d == "i" else 1), oy * n, 0), 0.1)
    for d, (ox, oy) in dict(f=(0.35, -0.9), b=(0.35, 0.95), u=(-0.55, 0.15)).items():
        for k in range(3):
            z = 1.19 - 0.115 * k
            c = P(x * (0.375 + 0.045 * k), 0.0 - 0.02 * k, z)
            a = c + P(ox * x, oy, 0) * (0.085 + 0.02 * k)
            e = P(x * (0.42 + 0.045 * k), -0.02 - 0.02 * k, z - 0.115) + P(ox * x, oy, 0) * (0.105 + 0.02 * k)
            bone(f"slv_{s}{d}{k}", f"lowerarm_{s}" if k == 0 else f"slv_{s}{d}{k-1}", a, e, 0.07)
# Tails of the robe under the sash: (angle from the front to its left, length).
TAILS = {"a": (-0.62, 0.52), "c": (0.62, 0.6), "e": (1.75, 0.72), "g": (2.72, 0.86), "h": (-2.72, 0.9), "j": (-1.75, 0.7)}
for q, (a, L) in TAILS.items():
    for k in range(4):
        r0, r1 = 0.165 + 0.035 * k, 0.165 + 0.035 * (k + 1)
        bone(f"tail_{q}{k}", "pelvis" if k == 0 else f"tail_{q}{k-1}", (r0 * math.sin(a), -r0 * 0.86 * math.cos(a), 1.04 - L * k / 4), (r1 * math.sin(a), -r1 * 0.86 * math.cos(a), 1.04 - L * (k + 1) / 4), 0.1)
SCARF = {"m": (P(-0.07, 0.09, 1.56), 9, 0.185, 0.0), "n": (P(0.03, 0.1, 1.55), 7, 0.17, 0.35)}
for q, (a, n, L, sw) in SCARF.items():
    d = unit(P(-0.25 + sw * 1.4, 1, -0.75))
    for k in range(n):
        bone(f"scarf_{q}{k}", "spine_03" if k == 0 else f"scarf_{q}{k-1}", a + d * L * k, a + d * L * (k + 1), 0.1)
for k in range(5):
    bone(f"hair_{k}", "Head" if k == 0 else f"hair_{k-1}", P(0, 0.085, 1.675) + P(0, 0.3, -1) * 0.1 * k, P(0, 0.085, 1.675) + P(0, 0.3, -1) * 0.1 * (k + 1), 0.06)
KNOT = P(0.055, -0.158, 1.085)
for k in range(4):
    bone(f"cord_{k}", "pelvis" if k == 0 else f"cord_{k-1}", KNOT + P(0.004 * k, -0.016 - 0.003 * k, -0.02 - 0.085 * k), KNOT + P(0.004 * (k + 1), -0.019 - 0.003 * k, -0.02 - 0.085 * (k + 1)), 0.05)
for k in range(3):
    bone(f"tass_{k}", "sword" if k == 0 else f"tass_{k-1}", GRIP_R + P(0, 0.33, -0.005 - 0.06 * k), GRIP_R + P(0, 0.33, -0.065 - 0.06 * k), 0.03)
    bone(f"lace_{k}", "saya" if k == 0 else f"lace_{k-1}", GRIP_L + P(0.022, -0.08, -0.01 - 0.075 * k), GRIP_L + P(0.022, -0.08, -0.085 - 0.075 * k), 0.03)
ORDER = figure.names()


class Weights:
    """Any number of bones a point while it is made up; the four strongest in the end."""

    def __init__(self, n):
        self.w = np.zeros((n, len(ORDER)))

    def add(self, name, w):
        self.w[:, ORDER.index(name)] += w
        return self

    def near(self, v, names, k=1.0, sharp=5.0):
        ids, ww = nearness(v, names, sharp)
        np.add.at(self.w, (np.arange(len(v))[:, None], ids), ww * np.broadcast_to(np.asarray(k, float), (len(v),))[:, None])
        return self

    def chain(self, names, depth, k=1.0):
        """`depth` in joints from the sewn-on end: 0 the parent's, 0.5 the middle of the first joint."""
        k = np.broadcast_to(np.asarray(k, float), depth.shape)
        d = np.clip(depth - 0.5, 0, len(names) - 1)
        i = np.minimum(d.astype(int), len(names) - 1)
        f = d - i
        cols = np.array([ORDER.index(n) for n in names])
        rows = np.arange(len(depth))
        np.add.at(self.w, (rows, cols[i]), k * (1 - f))
        np.add.at(self.w, (rows, cols[np.minimum(i + 1, len(names) - 1)]), k * f)
        return self

    def done(self):
        top = np.argsort(-self.w, axis=1)[:, :4]
        ww = np.take_along_axis(self.w, top, 1)
        ww /= np.maximum(ww.sum(1), 1e-9)[:, None]
        top = np.where(ww > 0, top, 0)
        return top.astype(np.uint8), ww.astype(np.float32)


def ring(angle, dirs):
    """How much each direction (angles) has of a place round a ring: the two it lies between."""
    names = sorted(dirs, key=lambda d: dirs[d])
    a = np.array([dirs[d] for d in names])
    out = {d: np.zeros_like(angle) for d in names}
    g = (angle - a[0]) % math.tau
    s = np.append((a - a[0]) % math.tau, math.tau)
    for i in range(len(names)):
        t = (g - s[i]) / (s[i + 1] - s[i])
        m = (t >= 0) & (t < 1)
        out[names[i]][m] += 1 - t[m]
        out[names[(i + 1) % len(names)]][m] += t[m]
    return out


def skin(s, voxel, tris, wear, col, kind, names, sharp=5.0):
    v, f = s.melt(1.0, voxel, tris, wear or (lambda v, n: v))
    n = stone.normals(v, f)
    put(v, f, n, col(v) if callable(col) else col, kind, 0, names if isinstance(names, str) else nearness(v, names, sharp))
    return v, f


def shade(v, a, b, scale=9.0, seed=1):
    t = np.clip(0.5 + 0.7 * fbm(v * scale, 1.0, 4, seed), 0, 1)[:, None]
    return b + (a - b) * t


def surface(v, f, col, kind, heat, w):
    """A sheet: its normals from its own faces (the shader lights both sides)."""
    v = v.reshape(-1, 3)
    put(v, f, stone.normals(v, np.concatenate([f[:, [0, 1, 2]], f[:, [0, 2, 3]]]) if f.shape[1] == 4 else f), col, kind, heat, w)


# ------------------------------------------------------------------ the trunk


class Skin:
    def __init__(self, v, f):
        self.t = BVHTree.FromPolygons([tuple(p) for p in v], [tuple(int(i) for i in q) for q in f])

    def lay(self, q, off):
        flat = q.reshape(-1, 3)
        off = np.broadcast_to(off, q.shape[:-1]).ravel()
        out = np.empty_like(flat)
        for i, a in enumerate(flat):
            c, n, _i, _d = self.t.find_nearest(Vector(a))
            out[i] = np.array(c) + np.array(n) * off[i]
        return out.reshape(q.shape)


TRUNK = ["pelvis", "spine_01", "spine_02", "spine_03", "neck_01", "clavicle_l", "clavicle_r"]


def band(on, path, width, off, col, kind, k=70, m=9, folds=0.0, seed=0, puff=0.004, names=TRUNK):
    """A folded strip of cloth lying on the skin along a path."""
    c = on.lay(curve(*path, k=k), 0.02)
    T = unit(np.gradient(c, axis=0))
    near = on.lay(c, 0.0)
    side = unit(np.cross(T, unit(c - near)))
    u = np.linspace(-1, 1, m)
    q = c[:, None] + side[:, None] * (u[None, :, None] * width * 0.5)
    L = np.linspace(0, 1, k)[:, None]
    # Its rims come down to the skin, so it reads as thick.
    h = off * (1 - 0.75 * np.abs(u[None]) ** 6) + puff * (1 - u[None] ** 4) + folds * ridged(np.stack([u[None] * width * 9 + L * 0, L * 0.9 + u[None] * 0.3, L * 0 + u[None] * 0 + seed], -1), 2.2, 3, seed)
    for _ in range(3):
        q = on.lay(q, h)
        q[1:-1] = (q[:-2] + q[1:-1] * 2 + q[2:]) / 4
    v = q.reshape(-1, 3)
    f = grid(m, k, False)
    n = stone.normals(v, f)
    if ((v - on.lay(v, 0.0)) * n).sum() < 0:
        f = f[:, ::-1]
    surface(v, f, shade(v, col, col * 0.55, 14.0, seed), kind, 0, nearness(v, names))


def torso():
    s = Solids()
    s.ball((0, 0, 0.98), (0.16, 0.125, 0.12))
    s.limb((0, 0, 1.0), (0, 0.0, 1.12), 0.13, 0.12)
    s.ball((0, 0.0, 1.13), (0.16, 0.125, 0.12))
    s.ball((0, 0.0, 1.22), (0.165, 0.125, 0.13))
    s.ball((0, 0.0, 1.34), (0.18, 0.13, 0.18))
    s.ball((0, -0.045, 1.4), (0.13, 0.09, 0.1))
    s.limb((0, 0.0, 1.46), (0, -0.005, 1.56), 0.11, 0.062)
    s.limb((0, 0, 1.55), (0, -0.015, 1.68), 0.055, 0.055)
    for x in (-1, 1):
        s.limb((0, 0.0, 1.45), (x * 0.18, 0.005, 1.49), 0.1, 0.078)
        s.limb((x * 0.18, 0.005, 1.485), (x * 0.26, 0.012, 1.36), 0.07, 0.06)
    kept = []

    def folds(v, n):
        kept.append(v.copy())
        x = np.abs(v[:, 0])
        a = x * 0.8 + (v[:, 2] - 1.1) * 0.6
        b = -x * 0.6 + (v[:, 2] - 1.1) * 0.8
        h = ridged(np.stack([a, b * 0.22, v[:, 1] * 0.7], 1), 7.0, 3, 3)
        return v + n * (0.017 * (h - 0.55) + 0.005 * fbm(v, 14.0, 3, 2))[:, None]

    v, f = skin(s, 0.0075, 15000, folds, lambda v: shade(v, C["tunic"], C["robe2"], 9.0, 2), "robe", TRUNK + ["upperarm_l", "upperarm_r"])
    v0 = kept[0]
    from mathutils.kdtree import KDTree

    t = KDTree(len(v0))
    for i, a in enumerate(v0):
        t.insert(a, i)
    t.balance()
    return Skin(np.array([v0[t.find(a)[1]] for a in v]), f)


def dress(on):
    n = P(0, 0, 1.56)

    def flap(x, off, w, col, inn, k, m, folds, puff, short=6):
        path = [n + P(-x * 0.01, 0.1, 0.012), n + P(x * 0.06, 0.045, 0.0), n + P(x * (0.078 + inn), -0.05, -0.035), P(x * (0.05 + inn), -0.2, 1.42), P(x * (-0.03 + inn), -0.2, 1.28), P(x * (-0.1 + inn), -0.17, 1.13)][:short]
        band(on, path, w, off, col, "robe", 60, m, folds, k, puff)

    flap(-1, 0.007, 0.05, C["under"], -0.028, 0, 8, 0.002, 0.004, 4)
    flap(1, 0.011, 0.05, C["under"], -0.028, 1, 8, 0.002, 0.004, 4)
    flap(-1, 0.012, 0.17, C["tunic"], 0.075, 4, 22, 0.018, 0.0)
    flap(-1, 0.024, 0.044, C["indigo"], 0.0, 2, 8, 0.002, 0.005)
    flap(1, 0.02, 0.17, C["tunic"], 0.075, 5, 22, 0.018, 0.0)
    flap(1, 0.032, 0.046, C["indigo"], 0.0, 3, 8, 0.002, 0.005)
    w0 = P(0, 0, 1.09)
    for i in range(4):
        z = -0.055 + 0.036 * i
        a = np.linspace(0, math.tau, 14)
        tilt = (0.016, -0.02, 0.012, -0.013)[i]
        band(on, [w0 + P(0.24 * math.sin(t), -0.24 * math.cos(t), z + tilt * math.sin(t + i)) for t in a], 0.052, 0.03 + 0.004 * (i % 2), C["under"] * 0.8 if i == 1 else C["indigo"], "robe", 90, 8, 0.007, 11 + i, names=["pelvis", "spine_01", "spine_02"])
    # A rope of straw over it, its knot, its ends.
    for i, z in enumerate((-0.02, 0.006)):
        a = np.linspace(0, math.tau, 160)
        p = on.lay(np.stack([0.24 * np.sin(a), -0.24 * np.cos(a), w0[2] + z + 0.012 * np.sin(a + 1)], 1), 0.05)
        p = np.stack([np.convolve(np.concatenate([p[-11:-1, c], p[:, c], p[1:11, c]]), np.ones(21) / 21, "valid") for c in range(3)], 1)
        rope(p, 0.0115, ["pelvis", "spine_01"], i)
    for i in range(3):
        a = np.linspace(0, math.tau, 30)
        X, Y = P(math.cos(i * 1.1), -0.2, math.sin(i * 1.1)), P(-math.sin(i * 1.1) * 0.7, -0.75, math.cos(i * 1.1) * 0.7)
        rope(KNOT + X * (np.cos(a) * 0.027)[:, None] + Y * (np.sin(a) * 0.02)[:, None], 0.0105, "pelvis", i)
    chain = [f"cord_{k}" for k in range(4)]
    r = np.random.default_rng(3)
    for i, (dx, L) in enumerate(((-0.02, 0.34), (0.028, 0.27))):
        pts = curve(KNOT, KNOT + P(dx * 0.6, -0.02, -0.05), KNOT + P(dx, -0.026, -L * 0.55), KNOT + P(dx * 1.2 + 0.01, -0.03, -L), k=44)
        w = lambda v: Weights(len(v)).chain(chain, (KNOT[2] - v[:, 2]) / 0.085).done()
        rope(pts, 0.0105, w, i)
        for _ in range(16):
            d = unit(P(0, 0, -1) + r.normal(0, 0.24, 3))
            tube([pts[-1] - d * 0.01, pts[-1] + d * 0.035, pts[-1] + d * r.uniform(0.05, 0.08)], [0.0022, 0.0018, 0.0006], C["rope"] * 0.9, "rope", w, 4)
    # Paper charms on threads.
    r = np.random.default_rng(9)
    for i, a in enumerate((-1.25, -0.85, -0.35, 0.95, 1.4)):
        b = on.lay(w0 + P(0.25 * math.sin(a), -0.25 * math.cos(a), -0.03), 0.066)
        L, W = r.uniform(0.11, 0.16), 0.036
        U, S = np.meshgrid(np.linspace(-0.5, 0.5, 4), np.linspace(0, 1, 9))
        side, o = P(math.cos(a), math.sin(a), 0), P(math.sin(a), -math.cos(a), 0)
        v = b + P(0, 0, -0.045) + side * (U * W)[..., None] + o * (0.03 * S + 0.008 * np.sin(S * 5 + i))[..., None] + P(0, 0, -1) * (S * L)[..., None]
        ink = ((np.abs(U) < 0.3) & (np.arange(9)[:, None] % 2 == 1)).ravel()
        q = "a" if a < 0 else "c"
        w = lambda v: Weights(len(v)).chain([f"tail_{q}{k}" for k in range(4)], 0.6 + (1.04 - v[:, 2]) / 0.14).done()
        surface(v, grid(4, 9, False), C["paper"] * 0.75 * np.where(ink, 0.45, 1.0)[:, None], "wrap", 0, w(v.reshape(-1, 3)))
        tube([b, b + P(0, 0, -0.045)], 0.0018, C["scarf"], "rope", w, 4)


def rope(p, r, w, seed=0):
    """Laid rope: three strands that turn round each other are in the paint and in the shape."""
    if isinstance(w, list):
        names = w
        w = lambda v: nearness(v, names)
    n = 10
    p = np.asarray(p, float)
    T = unit(np.gradient(p, axis=0))
    X = unit(np.cross(T, P(0.21, 0.13, 0.97)))
    Y = np.cross(T, X)
    L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
    a = np.linspace(0, math.tau, n, endpoint=False)
    tw = np.cos(3 * (a[None] + L[:, None] * 62 + seed))
    v = p[:, None] + (np.cos(a)[None, :, None] * X[:, None] + np.sin(a)[None, :, None] * Y[:, None]) * (r * (1 + 0.16 * tw))[..., None]
    v = v.reshape(-1, 3)
    f = grid(n, len(p), True)
    if ((v - np.repeat(p, n, 0)) * stone.normals(v, f)).sum() < 0:
        f = f[:, ::-1]
    col = C["rope2"] + (C["rope"] - C["rope2"]) * np.clip(0.62 + 0.45 * tw.ravel(), 0, 1.1)[:, None]
    surface(v, f, col, "rope", 0, w(v) if callable(w) else w)


# ------------------------------------------------------------------ limbs


def lathe_between(a, b, ra, rb, shape, col, kind, names, nz=60, na=24, seed=0):
    a, b = np.array(a, float), np.array(b, float)
    L = np.linalg.norm(b - a)
    T = unit(b - a)
    X = unit(np.cross(T, P(0, 1, 0.1)))
    Y = np.cross(T, X)
    t, z = np.meshgrid(np.linspace(0, math.tau, na, endpoint=False), np.linspace(0, 1, nz))
    r, tone = shape(t, z, ra + (rb - ra) * z, L)
    v = a + T * (z * L)[..., None] + X * (np.cos(t) * r)[..., None] + Y * (np.sin(t) * r)[..., None]
    v = v.reshape(-1, 3)
    f = grid(na, nz, True)
    cen = a + T * (z.ravel() * L)[:, None]
    if ((v - cen) * stone.normals(v, f)).sum() < 0:
        f = f[:, ::-1]
    surface(v, f, col(v, tone.ravel()) if callable(col) else col, kind, 0, names if isinstance(names, str) else nearness(v, names))


def wraps(a, b, ra, rb, names, seed, turns=9):
    def shape(t, z, r, L):
        k = (z * turns + t / math.tau + 0.1 * np.sin(t * 2 + seed + z * 9)) % 1
        q = np.stack([np.sin(t) * 0.05, np.cos(t) * 0.05, z * L], -1)
        return r + 0.0055 * k ** 0.7 * (1 - smooth(k, 0.9, 1.0)) + 0.003 * fbm(q, 40.0, 3, seed) + 0.007 * np.sin(z * PI), 0.35 + 0.75 * k ** 0.6 * (1 - smooth(k, 0.88, 1.0)) + 0.3 * fbm(q, 25.0, 3, seed + 3)

    lathe_between(a, b, ra, rb, shape, lambda v, k: C["wrap2"] + (C["wrap"] - C["wrap2"]) * np.clip(k, 0, 1.1)[:, None], "wrap", names, int(turns * 9), 22, seed)


def hand(at, elbow, r, name, flip, seed):
    """A gloved hand closed round a bar that points forward (the thumb's side)."""
    Z = P(0, -1, 0)
    Y = -unit(np.asarray(elbow) - at)
    Y = unit(Y - Z * (Y @ Z))
    X = np.cross(Y, Z) * flip
    W = lambda x, y, z: at + X * x + Y * y + Z * z
    rg = lambda a, rad, z: W(math.cos(a) * rad, math.sin(a) * rad, z)
    q = Solids()
    knuckles = []
    for k in range(4):
        z = (1.5 - k) * 0.0222
        s = (1.0, 1.06, 1.02, 0.88)[k]
        sl = 0.004 * (k - 1.5)
        j = [rg(-0.35 + sl, r + 0.0255, z * 0.95), rg(0.75, r + 0.024 * s, z), rg(1.95, r + 0.0125, z - 0.001), rg(2.85, r + 0.0095, z - 0.002)]
        for i, (ra, rb) in enumerate(((0.0112, 0.0106), (0.0104, 0.0094), (0.0094, 0.0084))):
            q.limb(j[i], j[i + 1], ra * s, rb * s, 14)
        q.ball(j[1], (0.0118 * s,) * 3)
        knuckles.append(j[0])
    wrist = W(0.02, -0.092, -0.006)
    for k, kn in enumerate(knuckles):
        q.limb(kn, W(0.024, -0.075, 0.012 - 0.012 * k), 0.0135, 0.016, 14)
    q.limb(W(0.02, -0.03, -0.02), W(0.02, -0.08, -0.008), 0.02, 0.022)
    q.limb(W(0.018, -0.07, -0.002), wrist, 0.025, 0.025)
    q.limb(W(0.012, -0.06, 0.018), W(0.0, -r - 0.018, 0.036), 0.019, 0.015)
    t = [W(0.002, -r - 0.018, 0.036), rg(-2.2, r + 0.016, 0.045), rg(-3.0, r + 0.0125, 0.043), rg(-3.75, r + 0.0125, 0.039)]
    for i, (ra, rb) in enumerate(((0.0145, 0.0125), (0.0125, 0.0112), (0.0112, 0.0095))):
        q.limb(t[i], t[i + 1], ra, rb, 14)
    skin(q, 0.0026, 9000, lambda v, n: v + n * (0.0014 * ridged(v, 50.0, 2, seed))[:, None], lambda v: shade(v, C["glove"] * 1.5, C["glove"] * 0.6, 40.0, seed), "glove", name)
    # A guard of cloth over the back of the hand.
    U, V = np.meshgrid(np.linspace(-1, 1, 9), np.linspace(0, 1, 12))
    v = W(0, 0, 0) + X * (0.041 + r * 0.55 + 0.006 * (1 - U ** 2) - 0.012 * U ** 2 - 0.004 * V + 0.0012 * np.sin(U * 9 + V * 7))[..., None] + Y * (-0.002 - 0.095 * V + 0.012 * (1 - np.abs(U)) * (1 - V))[..., None] + Z * (U * (0.04 - 0.006 * V))[..., None]
    f = grid(9, 12, False)
    if (stone.normals(v.reshape(-1, 3), f) @ X).sum() < 0:
        f = f[:, ::-1]
    surface(v, f, shade(v.reshape(-1, 3), C["tunic"], C["robe2"], 30.0, seed), "robe", 0, name)
    return wrist


def arms():
    for s, x, g, r in (("r", -1, GRIP_R, 0.0165), ("l", 1, GRIP_L, 0.021)):
        E = BONES[f"lowerarm_{s}"]["at"]
        w = hand(g, E, r, f"hand_{s}", 1 if s == "r" else -1, 3 if s == "r" else 5)
        d = unit(E - w)
        wraps(E - d * 0.0, w - d * 0.012, 0.05, 0.031, [f"lowerarm_{s}", f"hand_{s}"], 2 if s == "r" else 7, 9)
        a = np.linspace(0, math.tau * 3, 40)
        F1 = unit(np.cross(d, P(0, 1, 0)))
        F2 = np.cross(d, F1)
        tube(w + d * 0.02 + F1 * (0.036 * np.cos(a))[:, None] + F2 * (0.036 * np.sin(a))[:, None] + d * (a / a[-1] * 0.018)[:, None], 0.0028, C["scarf"], "rope", f"lowerarm_{s}", 5)
        q = Solids()
        q.limb(BONES[f"upperarm_{s}"]["at"], E, 0.062, 0.052)
        skin(q, 0.012, 900, None, C["indigo"], "robe", [f"upperarm_{s}", f"lowerarm_{s}", f"clavicle_{s}"])


def legs():
    for s, x in (("l", 1), ("r", -1)):
        a = BONES[f"foot_{s}"]["at"]
        K = BONES[f"calf_{s}"]["at"]
        g = lambda f, o, z: P(a[0] + x * -o, a[1] - f, z)
        q = Solids()
        q.limb(a + P(0, 0, 0.03), g(-0.035, 0, 0.055), 0.045, 0.04)
        q.limb(a, g(0.08, 0.0, 0.05), 0.045, 0.036)
        q.limb(g(0.06, 0.012, 0.045), g(0.125, 0.018, 0.036), 0.034, 0.028)
        q.limb(g(0.05, -0.018, 0.04), g(0.12, -0.02, 0.033), 0.033, 0.027)
        q.limb(g(0.12, 0.026, 0.034), g(0.19, 0.03, 0.03), 0.021, 0.017)
        for o, L in ((0.0, 0.18), (-0.016, 0.17), (-0.032, 0.155)):
            q.limb(g(0.11, o - 0.006, 0.032), g(L, o - 0.008, 0.028), 0.019, 0.015)
        F = [f"foot_{s}", f"ball_{s}"]
        skin(q, 0.005, 2600, lambda v, n: v + n * (0.003 * ridged(v, 20.0, 3, 3))[:, None], lambda v: shade(v, C["tunic"], C["robe2"], 20.0, 3), "robe", F)
        for i in range(24):
            f = -0.07 + 0.012 * i
            w = 0.042 - 0.008 * smooth(-f, 0.0, 0.07) - 0.02 * smooth(f, 0.15, 0.2)
            t = np.linspace(-1, 1, 6)
            tube(np.array([g(f, u * w - 0.002, 0.008) for u in t]), 0.0076, C["straw"] * (0.75 + 0.2 * (i % 2)), "rope", lambda v: nearness(v, F), 5)
        for p in ([g(0.135, 0.008, 0.02), g(0.12, 0.006, 0.07), g(0.05, 0.035, 0.075), g(-0.02, 0.05, 0.06)], [g(0.135, 0.008, 0.02), g(0.12, 0.004, 0.07), g(0.05, -0.04, 0.075), g(-0.02, -0.05, 0.06)]):
            tube(curve(*p, k=12), 0.006, C["rope"], "rope", lambda v: nearness(v, F), 6)
        t = np.linspace(0, math.tau * 2, 30)
        tube(np.stack([a[0] + 0.05 * np.cos(t), a[1] + 0.05 * np.sin(t), 0.11 + 0.03 * t / t[-1]], 1), 0.0055, C["rope"], "rope", f"foot_{s}", 6)
        wraps(K + P(0, 0.01, -0.02), a + P(0, 0, 0.02), 0.064, 0.044, [f"calf_{s}", f"foot_{s}"], 21, 10)
        q = Solids()
        q.limb(BONES[f"thigh_{s}"]["at"], K, 0.095, 0.065)
        skin(q, 0.016, 700, None, C["hakama2"], "hakama", ["pelvis", f"thigh_{s}", f"calf_{s}"])


# ------------------------------------------------------------------ cloth


def hakama():
    """Pleated trousers: rings from the sash down, a saw of knife pleats that deepens to the hem."""
    nu, nv = 120, 44
    for s, x in (("l", 1), ("r", -1)):
        S = np.linspace(0, 1, nv)
        A, SS = np.meshgrid(np.linspace(0, math.tau, nu, endpoint=False), S)
        top, low = 1.07, 0.055
        z = top + (low - top) * S
        cx = x * np.interp(S, [0, 0.14, 0.5, 1], [0.04, 0.085, 0.12, 0.135])
        rx = np.interp(S, [0, 0.12, 0.45, 0.8, 1], [0.105, 0.125, 0.155, 0.205, 0.235])
        ry = np.interp(S, [0, 0.12, 0.45, 0.8, 1], [0.128, 0.15, 0.165, 0.205, 0.235])
        pl = (A / math.tau * 15) % 1
        pl = np.where(pl < 0.78, pl / 0.78, (1 - pl) / 0.22) - 0.5
        amp = (0.012 + 0.03 * SS) * smooth(SS, -0.05, 0.08)
        soft = 0.016 * np.sin(A * 3 + SS * 4 + x) * SS + 0.012 * fbm(np.stack([np.sin(A), np.cos(A), SS * 2.2], -1), 2.2, 3, 5 if x > 0 else 9) * SS
        rr = pl * amp + soft
        X = (rx[:, None] + rr) * np.sin(A)
        # Between the legs there is no room for all of it.
        inner = X * x < 0
        X = np.where(inner, (rx * np.interp(S, [0, 0.2, 0.6, 1], [0.35, 0.6, 0.72, 0.8]))[:, None] * np.sin(A) + 1.25 * rr * np.sin(A), X)
        X = np.where(inner & (np.abs(np.sin(A)) > 0.5), X - x * 0.02 * np.sin(A * 9 + SS * 3) * smooth(SS, 0.1, 0.5), X)
        v = np.stack([cx[:, None] + X, -(ry[:, None] + rr) * np.cos(A), z[:, None] + 0 * A], -1).reshape(-1, 3)
        a = np.arctan2(np.sin(A) * x, np.cos(A)).ravel()  # 0 front, + outward
        zz = v[:, 2]
        up = smooth(zz, 0.42, 0.6)
        w = Weights(len(v)).near(v, ["pelvis", f"thigh_{s}"], up, 4.0)
        hip = smooth(zz, 0.86, 1.0)
        w.w *= (1 - hip)[:, None]
        w.add("pelvis", hip)
        for d, k in ring(a, dict(f=0.0, o=PI / 2, b=PI, i=-PI / 2)).items():
            w.chain([f"hem_{s}{d}{j}" for j in range(3)], np.clip((0.56 - zz) / 0.16, 0, 3), (1 - up) * (1 - hip) * k)
        t = np.clip(0.55 + 0.5 * fbm(v, 5.0, 3, 2) + 0.55 * pl.ravel() * (0.4 + 0.6 * SS.ravel()), 0, 1.2)[:, None]
        col = C["hakama2"] + (C["hakama"] - C["hakama2"]) * t
        col = col * (1 - 0.6 * inner.ravel() * smooth(np.abs(np.sin(A)).ravel(), 0.3, 0.9))[:, None]
        surface(v, grid(nu, nv, True)[:, ::-1], col, "hakama", 0.75 * smooth(SS.ravel(), 0.9, 1.0), w.done())


def sleeves():
    """Wide, open below the elbow, cut short and frayed; the pocket hangs."""
    nu, nv = 64, 34
    for s, x in (("l", 1), ("r", -1)):
        S = np.linspace(0, 1, nv)
        c = curve(P(x * 0.085, 0, 1.485), P(x * 0.18, 0.005, 1.475), P(x * 0.265, 0.012, 1.37), P(x * 0.345, 0.018, 1.23), P(x * 0.405, 0.0, 1.08), P(x * 0.44, -0.015, 0.93), k=nv)
        T = unit(np.gradient(c, axis=0))
        X = unit(np.cross(P(0, -1, 0), T)) * x  # outward
        Y = np.cross(T, X)
        Y *= np.sign(Y[:, 1])[:, None]  # to the back
        A, SS = np.meshgrid(np.linspace(0, math.tau, nu, endpoint=False), S)
        r = np.interp(S, [0, 0.12, 0.45, 0.75, 1], [0.078, 0.078, 0.092, 0.125, 0.145])[:, None]
        fold = 0.011 * np.sin(A * 7 + SS * 5 + x) * smooth(SS, 0.15, 0.7) + 0.02 * ridged(np.stack([np.sin(A) * 0.35, np.cos(A) * 0.35, SS * 0.9], -1), 3.0, 3, 6) * smooth(SS, 0.0, 0.3) - 0.008
        back = 1 + 0.38 * np.clip(np.cos(A), 0, 1) * smooth(SS, 0.3, 1.0)
        v = c[:, None] + X[:, None] * (np.sin(A) * (r * 0.86 + fold))[..., None] + Y[:, None] * (np.cos(A) * (r * back + fold))[..., None]
        v = v.reshape(-1, 3)
        up = 1 - smooth(SS.ravel(), 0.5, 0.68)
        w = Weights(len(v)).near(v, [f"clavicle_{s}", f"upperarm_{s}", f"lowerarm_{s}", "spine_03"], up, 5.0)
        a = A.ravel()  # 0 back, + outward
        dirs = dict(b=0.35, f=PI - 0.35, u=-PI / 2)
        for d, k in ring(a, dirs).items():
            w.chain([f"slv_{s}{d}{j}" for j in range(3)], np.clip((SS.ravel() - 0.56) / 0.147, 0, 3), (1 - up) * k)
        t = np.clip(0.5 + 0.5 * fbm(v, 7.0, 3, 2) + 14 * fold.ravel(), 0, 1.2)[:, None]
        col = C["robe2"] + (C["robe"] - C["robe2"]) * t
        f = grid(nu, nv, True)
        cen = np.repeat(c, nu, 0)
        if ((v - cen) * stone.normals(v, f)).sum() < 0:
            f = f[:, ::-1]
        surface(v, f, col, "robe", smooth(SS.ravel(), 0.76, 1.0), w.done())


def tails():
    nu, nv = 26, 34
    for i, (q, (a0, L)) in enumerate(TAILS.items()):
        half = 0.44 if abs(a0) < 1 else 0.5
        U, S = np.meshgrid(np.linspace(-1, 1, nu), np.linspace(0, 1, nv))
        a = a0 + half * U * (1 + 0.12 * S)
        r = 0.168 + 0.14 * S * 1.0 + 0.02 * np.sin(U * 6 + i * 2 + S * 2) * smooth(S, 0.03, 0.4) + 0.01 * np.sin(U * 13 + i) * S
        v = np.stack([r * np.sin(a), -r * 0.86 * np.cos(a), 1.055 - L * S - 0.03 * U * U * S], -1).reshape(-1, 3)
        w = Weights(len(v)).chain([f"tail_{q}{k}" for k in range(4)], S.ravel() * 4 + 0.25, 1.0)
        pin = 1 - smooth(S.ravel(), 0.02, 0.2)
        w.w *= (1 - pin)[:, None]
        w.add("pelvis", pin)
        t = np.clip(0.45 + 0.5 * fbm(v, 6.0, 3, i) + 0.35 * np.sin(U * 6 + i * 2 + S * 2).ravel(), 0, 1.2)[:, None]
        col = C["robe2"] + (C["robe"] - C["robe2"]) * t
        f = grid(nu, nv, False)
        if (stone.normals(v, f) * v * P(1, 1, 0)).sum() < 0:
            f = f[:, ::-1]
        torn = np.maximum(smooth(S.ravel(), 0.55, 1.0), 0.8 * smooth(np.abs(U.ravel()), 0.86, 1.0) * smooth(S.ravel(), 0.1, 0.5))
        surface(v, f, col, "robe", torn, w.done())


def scarf():
    n = P(0, -0.005, 1.555)
    for i, (z, rx, ry, h, th, tx, ty) in enumerate(((-0.022, 0.115, 0.11, 0.036, 0.03, 0.1, -0.1), (0.018, 0.098, 0.1, 0.036, 0.028, -0.1, 0.16), (0.05, 0.086, 0.094, 0.026, 0.024, 0.1, -0.06))):
        nu, nv = 84, 22
        A, B = np.meshgrid(np.linspace(0, math.tau, nu, endpoint=False), np.linspace(0, math.tau, nv, endpoint=False))
        q = np.stack([np.cos(A) * 0.25, np.sin(A) * 0.25, np.sin(B) * 0.7 + i], -1)
        cr = ridged(q, 1.9, 4, 3 + i) - 0.4
        k = 1 + 0.55 * cr + 0.12 * np.sin(B * 6 + A * 3 + 3 * fbm(q, 1.2, 2, i))
        wob = 0.35 * np.sin(A * 2 + i) + 0.2 * np.sin(A * 3 + 2 * i)
        rr = np.cos(B) * th * k
        zz = np.sin(B + wob * 0.4) * h * k + z + tx * rx * np.sin(A) + ty * ry * np.cos(A)
        v = (np.stack([(rx + rr) * np.sin(A), -(ry + rr) * np.cos(A), zz], -1) + n + P(0, -0.012, 0) * i).reshape(-1, 3)
        f = np.concatenate([grid(nu, nv, True), np.stack([(nv - 1) * nu + np.arange(nu), (nv - 1) * nu + (np.arange(nu) + 1) % nu, (np.arange(nu) + 1) % nu, np.arange(nu)], 1)])
        mid = (np.stack([rx * np.sin(A), -ry * np.cos(A), z + 0 * A], -1) + n).reshape(-1, 3)
        if ((v - mid) * stone.normals(v, f)).sum() < 0:
            f = f[:, ::-1]
        t = np.clip(0.6 + 1.1 * cr, 0, 1.15).ravel()[:, None]
        surface(v, f, C["scarf2"] + (C["scarf"] - C["scarf2"]) * t, "scarf", 0, nearness(v, ["spine_03", "neck_01"], 3.0))
    # The two long ends.
    for q, (a0, m, L, sw) in SCARF.items():
        d = unit(P(-0.25 + sw * 1.4, 1, -0.75))
        side = unit(np.cross(d, P(0, 0, 1)))
        up = np.cross(side, d)
        nu, nv = 22, m * 9
        U, S = np.meshgrid(np.linspace(-1, 1, nu), np.linspace(0, 1, nv))
        wd = (0.05 + (0.165 if q == "m" else 0.1) * smooth(S, 0, 0.45)) * (1 - 0.12 * smooth(S, 0.8, 1))
        wave = 0.03 * np.sin(U * 5 + S * 4 + sw * 9) * (1.1 - 0.5 * S) + 0.012 * np.sin(U * 11 + S * 9)
        v = (a0 + d * (S * L * m)[..., None] + side * (U * wd)[..., None] + up * (wave * smooth(S, 0, 0.12))[..., None]).reshape(-1, 3)
        w = Weights(len(v)).chain([f"scarf_{q}{k}" for k in range(m)], S.ravel() * m, 1.0)
        pin = 1 - smooth(S.ravel(), 0.0, 0.06)
        w.w *= (1 - pin)[:, None]
        w.add("spine_03", pin)
        t = np.clip(0.55 + 0.4 * fbm(v, 5.0, 3, 4) + 8 * wave.ravel(), 0, 1.15)[:, None]
        torn = np.maximum(smooth(S.ravel(), 0.6, 1.0), 0.9 * smooth(np.abs(U.ravel()), 0.8, 1.0) * smooth(S.ravel(), 0.12, 0.5))
        surface(v, grid(nu, nv, False), C["scarf2"] + (C["scarf"] - C["scarf2"]) * t, "scarf", torn, w.done())


# ------------------------------------------------------------------ the head


def head():
    c = P(0, -0.018, 1.725)
    s = Solids()
    s.ball(c + P(0, 0.012, 0.02), (0.082, 0.098, 0.108))
    s.limb(c + P(0, -0.012, -0.05), c + P(0, -0.02, -0.08), 0.066, 0.055)
    skin(s, 0.007, 3000, lambda v, n: v + n * (0.006 * ridged((v - c) * (1, 1, 0.35), 16.0, 3, 6))[:, None], C["dark"], "robe", ["neck_01", "Head"])
    # The mask: an egg of stiff paper, creased, a hint of brow and nose under it. Its ink is the shader's.
    nu, nv = 44, 60
    U, V = np.meshgrid(np.linspace(-1, 1, nu), np.linspace(0, 1, nv))
    zz = 0.118 - 0.245 * V
    half = 1.12 * np.where(V < 0.42, np.sqrt(np.clip(1 - ((0.42 - V) / 0.47) ** 2, 0, 1)), np.clip(1 - ((V - 0.42) / 0.6) ** 2.3, 0, 1) ** 0.62)
    half = np.maximum(half, 0.02)
    A = U * half * (1 + 0.02 * noise(np.stack([V, U * 0, U * 0], -1), 14.0, 3))
    rx, ry = 0.087 * (1 - 0.18 * smooth(V, 0.45, 1.0)), 0.112
    d = np.stack([np.sin(A) * rx, -np.cos(A) * ry, zz], -1)
    x = d[..., 0] / 0.087
    nose = 0.017 * np.exp(-((x / 0.17) ** 2)) * smooth(V, 0.36, 0.62) * (1 - smooth(V, 0.63, 0.7))
    brow = 0.006 * np.exp(-(((V - 0.36) / 0.05) ** 2)) * (1 - smooth(np.abs(x), 0.55, 0.9)) - 0.006 * np.exp(-(((V - 0.46) / 0.05) ** 2)) * np.exp(-(((np.abs(x) - 0.42) / 0.2) ** 2))
    chin = 0.006 * np.exp(-(((V - 0.9) / 0.07) ** 2)) * np.exp(-((x / 0.35) ** 2))
    d[..., 1] -= nose + brow + chin + 0.004
    d[..., 1] += 0.012 * smooth(np.abs(U), 0.8, 1.0) * fbm(np.stack([V, np.sign(U), U * 0], -1), 6.0, 2, 8)
    v = (c + d).reshape(-1, 3)
    f = grid(nu, nv, False)
    if (stone.normals(v, f)[:, 1]).sum() > 0:
        f = f[:, ::-1]
    surface(v, f, C["paper"], "paper", 0, "Head")
    for q in (-1, 1):
        b = c + P(q * 0.083, -0.03, 0.035)
        tube(curve(b, c + P(q * 0.095, 0.02, 0.04), c + P(q * 0.07, 0.09, 0.035), c + P(0, 0.115, 0.03), k=14), 0.0028, C["scarf"], "rope", "Head", 5)
    hat()
    # Black hair, tied low.
    r = np.random.default_rng(3)
    chain = [f"hair_{k}" for k in range(5)]
    root = P(0, 0.085, 1.675)
    ax = unit(P(0, 0.3, -1))
    for i in range(110):
        o = r.normal(0, 1, 3)
        L = r.uniform(0.34, 0.58)
        t = np.linspace(0, 1, 13)[:, None]
        p = root + o * 0.011 * (1 + 2.0 * t * (1 - 0.3 * t)) + ax * L * t + P(0, 0.05, 0) * np.sin(t * 3) * L * 0.5 + r.normal(0, 1, 3) * 0.014 * t ** 2
        w = lambda v: Weights(len(v)).chain(chain, np.clip((v - root) @ ax / 0.104, 0, 5)).done()
        tube(p, 0.0062 * (1 - 0.8 * t[:, 0] ** 2), C["hair"] * r.uniform(0.7, 1.6), "hair", w, 4, flat=0.45)
    for i in range(16):  # loose locks from under the brim, past the mask
        q = r.choice([-1, 1])
        b = c + P(q * r.uniform(0.07, 0.09), r.uniform(-0.05, 0.03), 0.05)
        L = r.uniform(0.14, 0.26)
        t = np.linspace(0, 1, 9)[:, None]
        tube(b + P(q * 0.12, 0, -1) * L * t + r.normal(0, 1, 3) * 0.012 * t, 0.0026 * (1 - 0.8 * t[:, 0] ** 2), C["hair"], "hair", "Head", 4, flat=0.5)
    a = np.linspace(0, math.tau * 3, 30)
    tube(root + ax * 0.012 + np.stack([0.018 * np.cos(a), 0.018 * np.sin(a), (a / a[-1] - 0.5) * 0.02], 1), 0.0032, C["scarf"], "rope", "Head", 5)


SPLIT = 1.02


def hat():
    """Sedge in three courses, sewn round; the rim frayed; split over the left ear. Fine straw is the shader's."""
    at = BONES["hat"]["at"] - P(0, 0, 0.02)
    rad, high = 0.335, 0.165
    r = np.random.default_rng(7)
    prof = lambda t: (rad * t, high * (1 - t ** 0.92) - 0.012 * np.sin(np.clip(t, 0, 1) * PI) - 0.02 * np.clip(t - 0.85, 0, 1))
    na = 132
    for course, (t0, t1, lift) in enumerate(((0.5, 1.0, 0.0), (0.22, 0.68, 0.007), (0.0, 0.4, 0.013))):
        gap = (0.1, 0.05, 0.0)[course]
        a, T = np.meshgrid(SPLIT + np.linspace(gap, math.tau - gap, na), np.linspace(t0, t1, 12))
        S = (T - t0) / (t1 - t0)
        rr, z = prof(T)
        da = np.minimum(a - SPLIT, math.tau - (a - SPLIT))
        left = (a - SPLIT) < PI
        droop = -0.05 * np.exp(-da / 0.16) * S ** 2 * np.where(left, 1, 0.25) * (course < 2)
        z = z + lift * (1 - 0.5 * S) + droop + 0.004 * np.sin(a * 5 + 1) * T + 0.0025 * noise(np.stack([np.sin(a) * 9, np.cos(a) * 9, T * 3], -1), 1.0, course)
        v = np.stack([rr * np.sin(a), -rr * np.cos(a), z], -1).reshape(-1, 3) + at
        f = grid(na, 12, False)
        if stone.normals(v, f)[:, 2].sum() < 0:
            f = f[:, ::-1]
        t = np.clip(0.7 + 0.5 * fbm(np.stack([np.sin(a) * 6, np.cos(a) * 6, T], -1).reshape(-1, 3), 1.0, 3, course) - 0.45 * (1 - S.ravel()), 0.1, 1.1)[:, None]
        surface(v, f, C["straw2"] + (C["straw"] - C["straw2"]) * t, "straw", smooth(S.ravel(), 0.7, 1.0), "hat")
    # The stalks that stand out of the rim and of each course.
    for course, (t1, n, lift) in enumerate(((1.0, 300, 0.0), (0.68, 110, 0.004), (0.4, 50, 0.01))):
        for i in range(n):
            a = (i + r.uniform(-0.45, 0.45)) / n * math.tau
            da = (a - SPLIT + PI) % math.tau - PI
            if abs(da) < (0.11 if course < 2 else 0):
                continue
            t = np.linspace(t1 - 0.12, t1 + 0.02 + abs(r.normal(0, 0.03)) + (0.08 * r.random() if r.random() < 0.08 else 0), 4)
            rr, z = prof(t)
            dr = -0.05 * math.exp(-abs(da) / 0.16) * (1 if da > 0 else 0.25) * (course < 2)
            z = z + lift + 0.003 + dr * np.linspace(0.7, 1.1, 4) + 0.004 * math.sin(a * 5 + 1) * t + r.normal(0, 0.006) * np.linspace(0, 1, 4) ** 2
            aa = a + r.normal(0, 0.03) * np.linspace(0, 1, 4)
            tube(np.stack([rr * np.sin(aa), -rr * np.cos(aa), z], 1) + at, [0.0024, 0.0026, 0.0022, 0.0008], (C["straw2"] + (C["straw"] - C["straw2"]) * r.uniform(0.3, 1.15)), "rope", "hat", 3)
    for t in (0.2, 0.42, 0.62, 0.82, 0.95):
        a = SPLIT + np.linspace(0.12 if t > 0.5 else 0.0, math.tau - (0.12 if t > 0.5 else 0), 90)
        rr, z = prof(t)
        z = z + (0.0165 if t < 0.4 else 0.0095 if t < 0.68 else 0.0035) + 0.004 * np.sin(a * 5 + 1) * t
        tube(np.stack([rr * np.sin(a), -rr * np.cos(a), z], 1) + at, 0.0016, C["straw2"] * 0.5, "rope", "hat", 4)
    # Below: a lining, ribs of split bamboo, hoops.
    a, t = np.meshgrid(SPLIT + np.linspace(0.12, math.tau - 0.12, 80), np.linspace(0.02, 0.97, 9))
    rr, z = prof(t)
    v = np.stack([rr * np.sin(a), -rr * np.cos(a), z - 0.005 + 0.004 * np.sin(a * 5 + 1) * t], -1).reshape(-1, 3) + at
    f = grid(80, 9, False)
    if stone.normals(v, f)[:, 2].sum() > 0:
        f = f[:, ::-1]
    surface(v, f, C["straw2"] * 0.6, "straw", 0, "hat")
    for i in range(18):
        b = SPLIT + 0.17 + i / 17 * (math.tau - 0.34)
        rr, z = prof(np.linspace(0.05, 0.98, 7))
        tube(np.stack([rr * math.sin(b), -rr * math.cos(b), z - 0.008], 1) + at, 0.0026, C["straw"] * 0.6, "rope", "hat", 4)
    for t, w in ((0.42, 0.003), (0.72, 0.003), (0.965, 0.0045)):
        a = SPLIT + np.linspace(0.12, math.tau - 0.12, 70)
        rr, z = prof(t)
        tube(np.stack([rr * np.sin(a), -rr * np.cos(a), a * 0 + z - 0.009 + 0.004 * np.sin(a * 5 + 1) * t], 1) + at, w, C["straw"] * 0.6, "rope", "hat", 5)
    rr, z = prof(0.0)
    top = P(0, 0, z + 0.014) + at
    for i in range(46):
        d = r.normal(0, 1, 3) * (0.5, 0.5, 0.15)
        s = np.linspace(0, 1, 4)[:, None]
        tube(top + d * 0.012 * (1 + s) + P(0, 0, 0.035) * s + d * 0.02 * s ** 2, [0.002, 0.002, 0.0017, 0.0007], C["straw"] * r.uniform(0.5, 1.1), "rope", "hat", 3)
    a = np.linspace(0, math.tau * 3, 30)
    tube(np.stack([0.014 * np.cos(a), 0.014 * np.sin(a), 0.006 + 0.006 * a / a[-1]], 1) + top, 0.0024, C["scarf"], "rope", "hat", 4)


# ------------------------------------------------------------------ the sword and what it came out of

LONG, CURVE = 1.66, 0.05
bend = lambda z: CURVE * (np.clip(z - 0.075, 0, None) / LONG) ** 1.8


def loft(at, z, ring_, e_off, col, kind, heat, w, cap=True):
    """Rings of (edge, flat) along the bar that points forward; edge down."""
    k, m = ring_.shape[:2]
    v = np.stack([at[0] + ring_[..., 1], np.broadcast_to(at[1] - z[:, None], (k, m)), at[2] - ring_[..., 0] + e_off[:, None]], -1).reshape(-1, 3)
    f = grid(m, k, True)
    cen = np.repeat(np.stack([np.full(k, at[0]), at[1] - z, at[2] - ring_[..., 0].mean(1) + e_off], 1), m, 0)
    if ((v - cen) * stone.normals(v, f)).sum() < 0:
        f = f[:, ::-1]
    surface(v, f, col, kind, heat, w)


def round_(at, prof, squash, col, kind, w, sides=28, wob=None):
    a = np.linspace(0, math.tau, sides, endpoint=False)
    r = np.array([p[0] for p in prof])[:, None]
    z = np.array([p[1] for p in prof], float)
    k = r if wob is None else r * wob(a)[None]
    loft(at, z, np.stack([k * np.cos(a)[None], k * np.sin(a)[None] * squash], -1), bend(z) * 0, col, kind, 0, w)


def sword():
    g = GRIP_R
    k = 90
    z = np.linspace(0, LONG, k)
    tip = smooth(z, LONG - 0.055, LONG)
    wid, th = 0.031 - 0.008 * z / LONG, 0.0068 - 0.002 * z / LONG
    prof = [(0.5, 0.0, 1.0), (0.42, 0.13, 1.0), (0.2, 0.33, 0.35), (-0.18, 0.5, 0.0), (-0.44, 0.38, 0.0), (-0.5, 0.0, 0.0), (-0.44, -0.38, 0.0), (-0.18, -0.5, 0.0), (0.2, -0.33, 0.35), (0.42, -0.13, 1.0)]
    # Every ridge is its own strip, so the planes of the blade stay planes.
    for i in range(len(prof)):
        a, b = prof[i], prof[(i + 1) % len(prof)]
        pts, hard = [], []
        for e, n, h in (a, b):
            ee = e * wid
            ee = np.where(e > -0.5, ee + (-0.5 * wid - e * wid) * tip ** 1.6, ee)
            pts.append(np.stack([np.full(k, g[0]) + n * th * (1 - tip * 0.9), g[1] - (z + 0.105), g[2] - ee + bend(z + 0.1)], -1))
            hard.append(np.full(k, h))
        v = np.stack(pts, 1).reshape(-1, 3)
        f = grid(2, k, False)
        nn = stone.normals(v, f)
        cen = np.repeat(np.stack([np.full(k, g[0]), g[1] - (z + 0.105), g[2] + bend(z + 0.1)], -1), 2, 0)
        if ((v - cen) * nn).sum() < 0:
            f = f[:, ::-1]
        surface(v, f, C["steel"], "steel", np.stack(hard, 1).ravel(), "sword")
    G = C["gold"]
    round_(g, [(0.0, 0.092), (0.0135, 0.092), (0.0175, 0.093), (0.017, 0.12), (0.0155, 0.128), (0.0, 0.128)], 0.45, G, "iron", "sword")
    round_(g, [(0.0, 0.083), (0.033, 0.0835), (0.037, 0.0855), (0.037, 0.089), (0.033, 0.091), (0.0, 0.0915)], 1.0, C["iron"], "iron", "sword", 40, lambda a: 1 + 0.05 * np.cos(a * 4))
    r0, z0, z1 = 0.0155, -0.315, 0.082
    zz = np.linspace(z0, z1, 30)
    rr = r0 * (1 + 0.12 * ((zz + 0.11) / 0.2) ** 2)
    round_(g, list(zip(rr, zz)), 0.72, C["ray"], "wrap", "sword", 14)
    a = np.linspace(0, PI * 17, 260)
    zc = z0 + 0.012 + (z1 - z0 - 0.02) * a / a[-1]
    rc = np.interp(zc, zz, rr) + 0.0018
    for ph in (0, PI):
        for sgn in (1, -1):
            tube(np.stack([g[0] + rc * np.cos(sgn * a + ph) * 0.72, g[1] - zc, g[2] + rc * np.sin(sgn * a + ph)], 1), 0.0036, C["hakama"], "hakama", "sword", 4)
    round_(g, [(0.0, z0 - 0.014), (0.012, z0 - 0.014), (0.0175, z0 - 0.012), (0.0195, z0), (0.018, z0 + 0.012), (0.0, z0 + 0.012)], 0.72, G * 0.8, "iron", "sword")
    cord("tass", g + P(0, 0.33, -0.005), 0.06, 0.13)
    # The scabbard: the same curve as the blade that goes into it. It points back; its mouth is 0.16 before the hand.
    g = GRIP_L
    k = 40
    zs = np.linspace(-1.55, 0.16, k)  # along the bar: forward is the mouth
    a = np.linspace(0, math.tau, 18, endpoint=False)
    rad = (0.0205 - 0.003 * smooth(-zs, -0.1, 1.55))[:, None]
    e_off = bend(0.16 + 0.11 - zs)
    loft(g, zs, np.stack([rad * np.cos(a)[None], np.broadcast_to(rad * np.sin(a)[None] * 0.72, (k, 18))], -1), e_off, C["lacquer"], "lacquer", 0, "saya")

    def fitting(z0, z1, r):
        q = np.linspace(z0, z1, 4)
        rad = (r * np.array([0.93, 1, 1, 0.93]))[:, None]
        loft(g, q, np.stack([rad * np.cos(a)[None], rad * np.sin(a)[None] * 0.75], -1), bend(0.27 - q), G, "iron", 0, "saya")

    fitting(0.128, 0.163, 0.0232)
    fitting(-0.12, -0.108, 0.0222)
    fitting(-0.9, -0.888, 0.0212)
    fitting(-1.565, -1.5, 0.0195)
    round_(g, [(0.0, 0.1632), (0.0165, 0.1631)], 0.75, C["dark"], "robe", "saya", 18)
    q = np.linspace(0, math.tau * 7, 90)
    tube(np.stack([g[0] + 0.0165 * np.cos(q), g[1] - (0.06 + 0.05 * q / q[-1]), g[2] + 0.0225 * np.sin(q) + 0.001], 1), 0.0034, C["scarf"], "rope", "saya", 5)
    for dx in (0.0, 0.02):
        cord("lace", g + P(0.022, -0.08 + dx, -0.01), 0.075, 0.18 + dx * 2)


def cord(chain, at, step, L):
    names = [f"{chain}_{k}" for k in range(3)]
    w = lambda v: Weights(len(v)).chain(names, np.clip((at[2] - v[:, 2]) / step, 0, 3)).done()
    r = np.random.default_rng(5)
    rope(at + P(0, 0, -1) * np.linspace(0, L, 16)[:, None] + P(1, 0, 0) * 0.004 * np.sin(np.linspace(0, 6, 16))[:, None], 0.0032, w)
    e = at + P(0, 0, -L)
    for _ in range(18):
        d = unit(P(0, 0, -1) + r.normal(0, 0.14, 3))
        tube(e + d * np.linspace(0, r.uniform(0.045, 0.065), 4)[:, None], [0.0014, 0.0016, 0.0014, 0.0005], C["scarf"], "rope", w, 3)


kit.fresh(kit.Mood())
on = torso()
for part in (lambda: dress(on), arms, legs, hakama, sleeves, tails, scarf, head, sword):
    before = sum(len(p[1]) for p in figure.PARTS)
    part()
    print("part", part.__name__, sum(len(p[1]) for p in figure.PARTS) - before)
# The paint is made for a lit sheet of paper; what is not finite must not reach the game.
for p in figure.PARTS:
    assert np.isfinite(p[0]).all() and np.isfinite(p[2]).all() and np.isfinite(p[7]).all()
write(OUT, "blade")
