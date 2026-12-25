"""The Faceless Blade (#161), the body the game moves: blender -b -P blade.py -- <raw.glb>

The figure of the concept picture itself: `blade_concept.py` is run with its
joints at rest (arms a little out, no wind), its cloth falls again, and what
comes out is thinned to what a game can carry, with the fine work baked into
one sheet (<raw>-color, -normal, -orm.png). Hat, hair, sword and scabbard are
made here, for the game's shader. Bones rest unturned; the cloth hangs on
chains the game swings. UV.x is what a surface is (KIND), UV.y how hard its
edge (steel), UV1 its place on the sheet.
"""
import math
import os
import sys

sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "world")]
import numpy as np
from mathutils import Matrix
import bpy
import figure
import kit
import stone
from figure import BONES, bone, curve, nearness, put, tube, write
from kit import fbm, noise, ridged, smooth, srgb

OUT = sys.argv[sys.argv.index("--") + 1]
KIND = dict(robe=0.04, hakama=0.12, wrap=0.2, scarf=0.28, paper=0.36, straw=0.44, rope=0.52, glove=0.6, steel=0.68, lacquer=0.76, iron=0.84, hair=0.92, baked=1.0)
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
        m = (t >= 0) & ((t < 1) | (i == len(names) - 1))
        out[names[i]][m] += 1 - t[m]
        out[names[(i + 1) % len(names)]][m] += t[m]
    return out


def surface(v, f, col, kind, heat, w):
    """A sheet: its normals from its own faces (the shader lights both sides)."""
    v = v.reshape(-1, 3)
    put(v, f, stone.normals(v, np.concatenate([f[:, [0, 1, 2]], f[:, [0, 2, 3]]]) if f.shape[1] == 4 else f), col, kind, heat, w)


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


# ------------------------------------------------------------------ the head


def hair():
    """Black, tied low; loose locks from under the brim, past the mask."""
    c = P(0, -0.018, 1.725)
    r = np.random.default_rng(3)
    chain = [f"hair_{k}" for k in range(5)]
    root = P(0, 0.085, 1.675)
    ax = unit(P(0, 0.3, -1))
    for i in range(240):
        o = r.normal(0, 1, 3)
        L = r.uniform(0.34, 0.58)
        t = np.linspace(0, 1, 13)[:, None]
        p = root + o * 0.011 * (1 + 2.0 * t * (1 - 0.3 * t)) + ax * L * t + P(0, 0.05, 0) * np.sin(t * 3) * L * 0.5 + r.normal(0, 1, 3) * 0.014 * t ** 2
        w = lambda v: Weights(len(v)).chain(chain, np.clip((v - root) @ ax / 0.104, 0, 5)).done()
        tube(p, 0.0036 * (1 - 0.8 * t[:, 0] ** 2), C["hair"] * r.uniform(0.7, 1.6), "hair", w, 4, flat=0.45)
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



# ------------------------------------------------------------------ the figure of the picture, at rest

HERE = os.path.dirname(os.path.abspath(__file__))


def concept():
    """The concept's own functions, told to stand straight. Every change to them is here."""
    path = os.path.join(HERE, "blade_concept.py")
    src = open(path).read()
    src = src[: src.index("def hash_(a, s):")] + "\n" + src[src.index("class Night(K.Sky):") : src.index('if not K.reuse("blade"):')]

    def sub(a, b, n=1):
        nonlocal src
        assert src.count(a) == n, (a, src.count(a))
        src = src.replace(a, b)

    # It looks straight ahead, its feet too.
    sub('R = limb(J["neck"], J["waist"], P(0.35, -1, 0))', 'R = limb(J["neck"], J["waist"], P(0, -1, 0))')
    sub('(("R", unit(P(-0.35, -1, 0))), ("L", unit(P(1, -0.45, 0))))', '(("R", unit(P(0, -1, 0))), ("L", unit(P(0, -1, 0))))')
    sub("d = unit(P(0.25, -1, 0))", "d = unit(P(0, -1, 0))")
    # The scabbard is held with the thumb to its mouth.
    sub('("L", SAYA, 0.021, -1)', '("L", -SAYA, 0.021, -1)')
    # No wind in the ropes and charms.
    sub("pts = curve(k, k + P(dx * 0.6, -0.03, -0.05), k + P(dx - 0.05, -0.035, -L * 0.55), k + P(dx - 0.13, -0.02, -L), k=200)", "pts = curve(k, k + P(dx * 0.5, -0.02, -0.05), k + P(dx * 0.8, -0.026, -L * 0.55), k + P(dx * 0.9, -0.03, -L), k=200)")
    sub("d = unit(P(-0.45, 0, -1) + r.normal(0, 0.22, 3))", "d = unit(P(0, 0, -1) + r.normal(0, 0.22, 3))")
    sub("drop = b + P(-0.012, -0.006, -0.05)", "drop = b + P(0, 0, -0.05)")
    sub("P(-1, 0, 0) * (lift * S ** 1.5 * L)[..., None]", "R @ P(math.sin(a), -math.cos(a), 0) * (0.25 * lift * S ** 1.5 * L)[..., None]")
    # Hat, hair and weapons are the game's own.
    i, j = src.index("    hat(c + R @ P(0.0, 0.012, 0.088)"), src.index("def strands(paths")
    src = src[:i] + "\n\n" + src[j:]
    g = {"__file__": path, "__name__": "blade_concept"}
    argv, sys.argv = sys.argv, ["blade"]
    exec(compile(src, path, "exec"), g)
    sys.argv = argv
    laid_out(g)
    g["J"].update(
        pelvis=P(0, 0, 0.98), waist=P(0, 0, 1.12), chest=P(0, 0, 1.34), neck=P(0, -0.005, 1.55), head=P(0, -0.018, 1.715),
        **{f"{n}{q}": P(x * a, b, c) for q, x in (("R", -1), ("L", 1)) for n, a, b, c in (("sh", 0.18, 0.005, 1.485), ("el", 0.345, 0.02, 1.245), ("ha", 0.492, -0.068, 0.915), ("hip", 0.085, 0, 0.92), ("kn", 0.112, -0.012, 0.51), ("an", 0.12, 0.015, 0.12))},
    )
    g["FACE"], g["BLADE"], g["SAYA"] = unit(P(0, -1, 0)), P(0, -1, 0), P(0, 1, 0)
    return g


def laid_out(g):
    """What the concept turns on a lathe or winds in a ring gets a sheet of its own too, and no face reaches back over the seam."""
    K = g["K"]
    mesh, lathe = K.mesh, K.lathe

    def seamed(name, v, f, uv=None, **kw):
        if name == "scarf" and uv is None:
            i = np.arange(len(v))
            uv = np.stack([(i % 240) / 240, (i // 240) / (len(v) // 240)], 1)
        me = mesh(name, v, f, uv=uv, **kw)
        if uv is None:
            return me
        q, n, at = unwrapped(me, "UV")
        first = np.repeat(at, n)
        for c in (0, 1):
            top = np.repeat(np.maximum.reduceat(q[:, c], at), n)
            low = np.repeat(np.minimum.reduceat(q[:, c], at), n)
            if q[:, c].max() <= 1.0001 and len(first):
                q[:, c] += (top - low > 0.5) & (q[:, c] < 0.5) & (name != "mask")
        me.uv_layers["UV"].data.foreach_set("uv", q.astype(np.float32).ravel())
        return me

    def turned(profile, mat, *a, sides=96, **kw):
        ob = lathe(profile, mat, *a, sides=sides, **kw)
        me = ob.data
        i = np.empty(len(me.loops), np.int32)
        me.loops.foreach_get("vertex_index", i)
        me.uv_layers.new(name="UV")
        q, n, at = np.stack([(i % sides) / sides, (i // sides) / (len(me.vertices) / sides)], 1), *unwrapped(me, "UV")[1:]
        q[:, 0] += (np.repeat(np.maximum.reduceat(q[:, 0], at), n) > 0.5 + np.repeat(np.minimum.reduceat(q[:, 0], at), n)) & (q[:, 0] < 0.5) & (np.repeat(n, n) == 4)
        me.uv_layers["UV"].data.foreach_set("uv", q.astype(np.float32).ravel())
        return ob

    K.mesh, K.lathe, g["lathe"] = seamed, turned, turned


def unwrapped(me, layer):
    """A sheet's places by corner, how many corners each face has, and its first."""
    q = np.empty(len(me.loops) * 2, np.float32)
    me.uv_layers[layer].data.foreach_get("uv", q)
    n = np.empty(len(me.polygons), np.int32)
    me.polygons.foreach_get("loop_total", n)
    at = np.empty(len(me.polygons), np.int32)
    me.polygons.foreach_get("loop_start", at)
    return q.reshape(-1, 2).astype(float), n, at


def garments(g, R):
    """The concept's cloth, let fall in still air."""
    K, J, sm, torn = g["K"], g["J"], g["smooth"], g["torn"]
    s = g["Solids"]()
    s.limb(J["pelvis"], J["chest"], 0.15, 0.17)
    s.limb(J["chest"], J["neck"], 0.17, 0.09)
    s.ball(J["pelvis"], (0.17, 0.145, 0.13))
    for q in "RL":
        s.limb(J["hip" + q], J["kn" + q], 0.098, 0.07)
        s.limb(J["kn" + q], J["an" + q], 0.07, 0.05)
        s.limb(J["sh" + q], J["el" + q], 0.07, 0.052)
        s.limb(J["el" + q], J["ha" + q], 0.052, 0.036)
    v, f = s.melt(1.0, 0.02, 7000, lambda v, n: v)
    put_, grid_ = g["put"], g["grid"]
    hull = put_(v, f, None, "hull")
    ground = put_(P(-6, -4, 0.03, 6, -4, 0.03, 6, 4, 0.03, -6, 4, 0.03).reshape(4, 3), np.array([[0, 1, 2, 3]]), None, "floor")
    # Between the legs a wall of still air: neither leg's cloth goes over to the other. A wall holds on the side it faces only, so each leg has its own.
    wall = lambda x: put_(P(0, -0.6, 0.0, 0, 0.6, 0.0, 0, 0.6, 0.86, 0, -0.6, 0.86).reshape(4, 3), np.array([[0, 1, 2, 3][:: x]]), None, "wall")
    legs = [g["hakama_leg"]("R"), g["hakama_leg"]("L")]
    for p, x in zip(legs, (-1, 1)):
        v = p[0]
        low = sm(1.0 - v[:, 2], 0.05, 0.3)
        v[:, 0] = np.where(v[:, 0] * x < 0.02 * low, x * (0.02 * low + 0.12 * np.abs(v[:, 0]) * low) + (1 - low) * v[:, 0], v[:, 0])
    out = []
    for p, x in zip(legs, (-1, 1)):
        w = wall(x)
        out += g["drape"]([p], [hull, ground, w], frames=30, stiff=7, gap=0.008, mass=0.25, tag="hakama-rest" + "RL"[x > 0])
        bpy.data.objects.remove(w)
    for p, v in zip(legs, out):
        S = 1 - p[2][:, 1]
        t = 0.75 + 0.4 * fbm(v, 5.0, 3, 2)
        g["hang"](p, v, g["HAKAMA"], "hakama", col=np.repeat(t[:, None], 3, 1), mask=np.stack([S * 0, S * 0, 0.8 * sm(S, 0.72, 1.0)], 1))
    sl = [g["sleeve"]("R"), g["sleeve"]("L")]
    out = g["drape"](sl, [hull], frames=30, stiff=4, gap=0.007, mass=0.2, tag="sleeves-rest")
    for p, v in zip(sl, out):
        torn(p, v, g["ROBE"], "sleeve", thick=0.0)
    over = [bpy.data.objects.new("o", o.data) for o in bpy.data.objects if o.name.startswith("hakama")]
    for o in over:
        bpy.context.scene.collection.objects.link(o)
    tl = g["tail"]
    tails = [tl(-0.8, 0.5, 0.6, 1, R, 0.0), tl(0.8, 2.3, 0.72, 2, R, 0.0), tl(2.1, 3.9, 0.95, 3, R, 0.0), tl(3.7, 5.35, 0.88, 5, R, 0.0)]
    out = g["drape"](tails, [hull, *over, ground], frames=24, stiff=4, gap=0.008, mass=0.2, gravity=0.6, tag="tails-rest")
    for p, v in zip(tails, out):
        torn(p, v, g["ROBE"], "tail", thick=0.0)
    for q, (a0, m, L, sw) in SCARF.items():
        d = unit(P(-0.25 + sw * 1.4, 1, -0.75))
        side = unit(np.cross(d, P(0, 0, 1)))
        up = np.cross(side, d)
        nu, nv = 44, m * 18
        U, S = np.meshgrid(np.linspace(-1, 1, nu), np.linspace(0, 1, nv))
        wd = (0.05 + (0.165 if q == "m" else 0.1) * smooth(S, 0, 0.45)) * (1 - 0.12 * smooth(S, 0.8, 1))
        n = np.stack([U * 0.9, S * 1.6, U * 0 + sw * 7], -1)
        wave = 0.026 * np.sin(U * 5 + S * 4 + sw * 9) * (1.1 - 0.5 * S) + 0.03 * (ridged(n, 1.6, 3, 4) - 0.5) + 0.008 * np.sin(U * 13 + S * 9)
        v = (a0 + d * (S * L * m)[..., None] + side * (U * wd)[..., None] + up * (wave * smooth(S, 0, 0.12))[..., None]).reshape(-1, 3)
        torn((v, grid_(nu, nv, False), np.stack([U * 0.5 + 0.5, 1 - S], -1).reshape(-1, 2), None), v, g["REDTORN"], "ribbon-" + q, 0.0)
    for o in (hull, ground, *over):
        bpy.data.objects.remove(o)


# ------------------------------------------------------------------ which bone holds what

TRUNK = ["pelvis", "spine_01", "spine_02", "spine_03", "neck_01", "clavicle_l", "clavicle_r"]


def hold(phase, name, mat, v, uv):
    near = lambda *n, sharp=5.0: Weights(len(v)).near(v, list(n), 1.0, sharp)
    s = "l" if v[:, 0].mean() > 0 else "r"
    x = 1 if s == "l" else -1
    if phase == "torso":
        return near(*TRUNK, "upperarm_l", "upperarm_r")
    if phase == "dress":
        if name.startswith("collar"):
            return near(*TRUNK)
        if name.startswith("sash"):
            return near("pelvis", "spine_01", "spine_02")
        if name.startswith("charm") or (mat == "thread" or mat == "red"):
            q = "a" if v[:, 0].mean() < 0 else "c"
            return Weights(len(v)).chain([f"tail_{q}{k}" for k in range(4)], np.clip(0.6 + (1.04 - v[:, 2]) / 0.14, 0, 4))
        if v[:, 2].min() < 1.0 and v[:, 1].max() < -0.1:
            return Weights(len(v)).chain([f"cord_{k}" for k in range(4)], np.clip((KNOT[2] - 0.02 - v[:, 2]) / 0.085, 0, 4))
        return near("pelvis", "spine_01")
    if phase == "arms":
        if name.startswith("wraps"):
            return near(f"lowerarm_{s}", f"hand_{s}")
        if name.startswith("arm"):
            return near(f"upperarm_{s}", f"lowerarm_{s}", f"clavicle_{s}")
        return Weights(len(v)).add(f"lowerarm_{s}" if mat == "red" else f"hand_{s}", 1.0)
    if phase == "feet":
        return near(f"calf_{s}", f"foot_{s}") if name.startswith("wraps") else near(f"foot_{s}", f"ball_{s}")
    if phase == "head":
        return near("neck_01", "Head") if name.startswith("cowl") else Weights(len(v)).add("Head", 1.0)
    if phase == "neck":
        return near("spine_03", "neck_01", sharp=3.0)
    zz = v[:, 2]
    if name.startswith("hakama"):
        a = uv[:, 0] * math.tau
        a = np.arctan2(np.sin(a) * x, np.cos(a))
        up = smooth(zz, 0.42, 0.6)
        w = near("pelvis", f"thigh_{s}", sharp=4.0)
        hip = smooth(zz, 0.86, 1.0)
        w.w *= (up * (1 - hip))[:, None]
        w.add("pelvis", hip)
        for d, k in ring(a, dict(f=0.0, o=PI / 2, b=PI, i=-PI / 2)).items():
            w.chain([f"hem_{s}{d}{j}" for j in range(3)], np.clip((0.56 - zz) / 0.16, 0, 3), (1 - up) * (1 - hip) * k)
        return w
    if name.startswith("sleeve"):
        S = np.clip((1 - uv[:, 1]) / 0.93, 0, 1)
        A, E, H = (BONES[f"{b}_{s}"]["at"] for b in ("upperarm", "lowerarm", "hand"))
        c = curve(A, E, H, k=60)
        i = np.argmin(((v[:, None] - c[None]) ** 2).sum(-1), 1)
        T = unit(np.gradient(c, axis=0))[i]
        X = unit(np.cross(P(0, -1, 0), T)) * x
        Y = np.cross(T, X)
        Y *= np.where(Y[:, 1:2] < 0, -1, 1)
        d = v - c[i]
        a = np.arctan2((d * X).sum(1), (d * Y).sum(1))
        up = 1 - smooth(S, 0.52, 0.76)
        w = near(f"clavicle_{s}", f"upperarm_{s}", f"lowerarm_{s}", "spine_03")
        w.w *= up[:, None]
        for q, k in ring(a, dict(b=0.35, f=PI - 0.35, u=-PI / 2)).items():
            w.chain([f"slv_{s}{q}{j}" for j in range(3)], np.clip((1.2 - zz) / 0.115, 0, 3), (1 - up) * k)
        return w
    if name.startswith("tail"):
        a = np.arctan2(v[:, 0], -v[:, 1] / 0.86)
        pin = 1 - smooth(1.06 - zz, 0.01, 0.12)
        w = Weights(len(v)).add("pelvis", pin)
        for q, k in ring(a, {q: t[0] for q, t in TAILS.items()}).items():
            w.chain([f"tail_{q}{j}" for j in range(4)], np.clip((1.04 - zz) / (TAILS[q][1] / 4), 0, 4), k * (1 - pin))
        return w
    if name.startswith("ribbon"):
        q = name[7]
        m = SCARF[q][1]
        S = 1 - uv[:, 1]
        pin = 1 - smooth(S, 0.0, 0.06)
        return Weights(len(v)).add("spine_03", pin).chain([f"scarf_{q}{k}" for k in range(m)], S * m, 1 - pin)
    raise KeyError((phase, name))


# ------------------------------------------------------------------ thinned, unwrapped, baked

#      triangles each, by the start of a name
BUDGET = dict(torso=11000, collar=2600, sash=2600, tube=0.34, charm=1.0, finger=1100, palm=2600, thumb=900, wraps=5200, tekko=0.5, arm=900, foot=2600, mask=5200, cowl=2400, scarf=5200, hakama=15000, sleeve=11000, tail=9500, studs=1.0, ribbon=9500)
#      how much of the sheet, against its size
SHARE = dict(mask=2.2, charm=1.5, finger=1.2, palm=1.2, thumb=1.2, wraps=1.1, arm=0.35, cowl=0.4)
SIZE = int(os.environ.get("BLADE_SIZE", 4096))


def gather(g):
    """The concept's objects by the function that made them."""
    out, seen = [], set(bpy.data.objects)

    def step(phase, fn, *a):
        r = fn(*a)
        for o in sorted((o for o in bpy.data.objects if o not in seen and o.type == "MESH"), key=lambda o: o.name):
            out.append((phase, o))
            seen.add(o)
        g["K"].say(phase)
        return r

    g["mats"]()
    seen.update(bpy.data.objects)
    on, R = step("torso", g["torso"])
    step("dress", g["dress"], on, R)
    step("arms", g["arms"])
    step("feet", g["feet"])
    step("head", g["head"])
    step("neck", g["neck_wrap"])
    step("cloth", garments, g, R)
    return out


def real(o, name):
    """An object as a plain mesh where it stands, its modifiers done; of a thick sheet the underside is material 1."""
    for m in [m for m in o.modifiers if m.type == "SOLIDIFY"]:
        if m.thickness < 1e-5:  # two sheets in one place
            o.modifiers.remove(m)
        elif len(o.data.materials) == 1:
            o.data.materials.append(o.data.materials[0])
            m.material_offset = 1
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()), preserve_all_data_layers=True, depsgraph=bpy.context.evaluated_depsgraph_get())
    me.transform(o.matrix_world)
    q = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(q)
    return q


def only(objects, active):
    bpy.context.view_layer.update()
    for o in bpy.context.view_layer.objects:
        if o:
            o.select_set(False)
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = active


def points(me):
    v = np.empty(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get("co", v)
    return v.reshape(-1, 3).astype(float)


def bake_figure():
    g = concept()
    made = gather(g)
    highs, lows = [], []
    for i, (phase, o) in enumerate(made):
        stem = o.name.split(".")[0]
        hi = real(o, f"hi{i}")
        tris = sum(len(p.vertices) - 2 for p in hi.data.polygons)
        want = BUDGET[stem.split("-")[0]]
        lo = real(o, f"lo{i}")
        ratio = want if want <= 1 else min(1.0, want / tris)
        if ratio < 1:
            m = lo.modifiers.new("thin", "DECIMATE")
            m.ratio = ratio
            new = bpy.data.meshes.new_from_object(lo.evaluated_get(bpy.context.evaluated_depsgraph_get()), preserve_all_data_layers=True, depsgraph=bpy.context.evaluated_depsgraph_get())
            lo.modifiers.clear()
            lo.data = new
        lo.data.polygons.foreach_set("use_smooth", np.ones(len(lo.data.polygons), bool))
        if "sharp_edge" in lo.data.attributes:
            lo.data.attributes.remove(lo.data.attributes["sharp_edge"])
        highs.append(hi)
        lows.append((phase, stem, hi.data.materials[0].name if hi.data.materials else "", lo))
        bpy.data.objects.remove(o)
    # One sheet for all of it. What the concept laid out itself keeps that, in metres; the rest is cut up by the way it faces.
    melted_ = []
    for _p, _s, _m, lo in lows:
        me = lo.data
        own = "UV" in me.uv_layers
        a = me.uv_layers.new(name="atlas", do_init=False)
        me.uv_layers.active = a
        a.active_render = True
        if not own:
            melted_.append(lo)
    only(melted_, melted_[0])
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(75), island_margin=0.0, area_weight=0.5)
    bpy.ops.object.mode_set(mode="OBJECT")
    g["K"].say("cut up", len(melted_), "of", len(lows))
    for _p, stem, _m, lo in lows:
        me = lo.data
        q, n, at = unwrapped(me, "atlas" if lo in melted_ else "UV")
        vi = np.empty(len(me.loops), np.int32)
        me.loops.foreach_get("vertex_index", vi)
        c = points(me)[vi]
        nxt = np.arange(len(vi)) + 1
        nxt[at + n - 1] = at
        e, d = c[nxt] - c, q[nxt] - q
        if lo in melted_:
            tri = np.arange(len(at))[n == 3]
            i = at[tri]
            real_ = np.linalg.norm(np.cross(c[i + 1] - c[i], c[i + 2] - c[i]), axis=1).sum()
            flat = np.abs((q[i + 1] - q[i])[:, 0] * (q[i + 2] - q[i])[:, 1] - (q[i + 1] - q[i])[:, 1] * (q[i + 2] - q[i])[:, 0]).sum()
            q *= math.sqrt(real_ / max(flat, 1e-12))
        else:
            # |edge|² = (su du)² + (sv dv)²: how long the sheet is each way.
            A = d ** 2
            L = (e ** 2).sum(1)
            m = L > 1e-12
            su, sv = np.sqrt(np.maximum(np.linalg.lstsq(A[m], L[m], rcond=None)[0], 1e-6))
            q = q * (su, sv)
            under = np.empty(len(me.polygons), np.int32)
            me.polygons.foreach_get("material_index", under)
            under = np.repeat(under == 1, n)
            q[under] = q[under] * 0.3 + (50, 0)
        q *= SHARE.get(stem.split("-")[0], 1.0)
        me.uv_layers["atlas"].data.foreach_set("uv", q.astype(np.float32).ravel())
    g["K"].say("measured")
    only([l[3] for l in lows], lows[0][3])
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(rotate=True, margin=0.0012, margin_method="FRACTION", shape_method="AABB")
    bpy.ops.object.mode_set(mode="OBJECT")
    g["K"].say("unwrapped")
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.device = "CPU"
    s.cycles.use_denoising = False
    b = s.render.bake
    b.use_selected_to_active, b.use_clear, b.margin = True, False, 4
    mats = {m for hi in highs for m in hi.data.materials if m}
    sheets = {}
    for name in ("color", "orm", "normal"):
        im = bpy.data.images.new(name, SIZE, SIZE, alpha=False, float_buffer=False)
        im.colorspace_settings.is_data = name != "color"
        im.generated_color = dict(color=(0.02, 0.022, 0.03, 1), orm=(1, 0.8, 0, 1), normal=(0.5, 0.5, 1, 1))[name]
        sheets[name] = im
    target = bpy.data.materials.new("sheet")
    target.use_nodes = True
    slot = target.node_tree.nodes.new("ShaderNodeTexImage")
    target.node_tree.nodes.active = slot
    for _p, _s, _m, lo in lows:
        lo.data.materials.clear()
        lo.data.materials.append(target)
    outs = {}
    for m in mats:
        t = m.node_tree
        out = next(n for n in t.nodes if n.bl_idname == "ShaderNodeOutputMaterial" and n.inputs[0].links)
        p = next(n for n in t.nodes if n.bl_idname == "ShaderNodeBsdfPrincipled")

        def feed(sock, to):
            if sock.links:
                t.links.new(sock.links[0].from_socket, to)
            elif to.type == "RGBA" and sock.type != "RGBA":
                to.default_value = (sock.default_value,) * 3 + (1,)
            else:
                to.default_value = sock.default_value

        col = t.nodes.new("ShaderNodeEmission")
        feed(p.inputs["Base Color"], col.inputs[0])
        mix = t.nodes.new("ShaderNodeCombineColor")
        feed(p.inputs["Roughness"], mix.inputs[1])
        feed(p.inputs["Metallic"], mix.inputs[2])
        orm = t.nodes.new("ShaderNodeEmission")
        t.links.new(mix.outputs[0], orm.inputs[0])
        outs[m] = (t, out.inputs[0], dict(color=col.outputs[0], orm=orm.outputs[0], normal=p.outputs[0]))
    # Weights go by the parts as they lie.
    joined = []
    for phase, stem, mat, lo in lows:
        me = lo.data
        v = points(me)
        at = np.zeros((len(v), 2))
        if "UV" in me.uv_layers:
            idx = np.empty(len(me.loops), np.int32)
            me.loops.foreach_get("vertex_index", idx)
            q = np.empty(len(me.loops) * 2, np.float32)
            me.uv_layers["UV"].data.foreach_get("uv", q)
            at[idx] = q.reshape(-1, 2)
        w = hold(phase, stem, mat, v, at)
        loose = w.w.sum(1) < 1e-4
        if loose.any():
            print("no bone:", phase, stem, int(loose.sum()), "of", len(v))
            # Its neighbour's bones.
            held = np.nonzero(~loose)[0]
            for i in np.nonzero(loose)[0]:
                w.w[i] = w.w[held[np.argmin(((v[held] - v[i]) ** 2).sum(1))]]
        joined.append((lo, w.done()))

    def copies(apart):
        """All the thin parts as one, each `apart` metres from the last, so no layer sees another's rays."""
        out = []
        for i, l in enumerate(lows):
            c = bpy.data.objects.new("copy", l[3].data.copy())
            c.data.transform(Matrix.Translation((apart * (i % 20), apart * (i // 20), 0)))
            bpy.context.scene.collection.objects.link(c)
            out.append(c)
        only(out, out[0])
        bpy.ops.object.join()
        return out[0]

    for o in bpy.data.objects:
        o.hide_render = True
    # Where one part shades another: all of it in place, once.
    whole = copies(0.0)
    shade_ = bpy.data.images.new("ao", SIZE // 2, SIZE // 2, alpha=False)
    shade_.colorspace_settings.is_data = True
    shade_.generated_color = (1, 1, 1, 1)
    slot.image = shade_
    b.use_selected_to_active = False
    s.cycles.samples = 24
    s.world = bpy.data.worlds.new("w")
    s.world.light_settings.distance = 0.12
    only([whole], whole)
    bpy.ops.object.bake(type="AO", margin=4, use_clear=False)
    bpy.data.objects.remove(whole)
    g["K"].say("shaded")
    STEP = 3.0
    for i, hi in enumerate(highs):
        hi.matrix_world = Matrix.Translation((STEP * (i % 20), STEP * (i // 20), 0)) @ hi.matrix_world
        hi.hide_render = False
    # One object: the baker tries every ray on every object there is, and 250 of them take an hour.
    only(highs, highs[0])
    bpy.ops.object.join()
    highs = [highs[0]]
    g["K"].say("apart")
    whole = copies(STEP)
    b.use_selected_to_active = True
    b.cage_extrusion, b.max_ray_distance = 0.004, 0.016
    for name in ("color", "orm", "normal"):
        slot.image = sheets[name]
        s.cycles.samples = 4
        for t, sock, by in outs.values():
            t.links.new(by[name], sock)
        only([*highs, whole], whole)
        bpy.ops.object.bake(type="NORMAL" if name == "normal" else "EMIT", margin=4, use_clear=False)
        if name == "orm":
            big, small = np.empty(SIZE * SIZE * 4, np.float32), np.empty((SIZE // 2) ** 2 * 4, np.float32)
            sheets[name].pixels.foreach_get(big)
            shade_.pixels.foreach_get(small)
            big = big.reshape(SIZE, SIZE, 4)
            big[..., 0] = small.reshape(SIZE // 2, SIZE // 2, 4)[..., 0].repeat(2, 0).repeat(2, 1)
            sheets[name].pixels.foreach_set(big.ravel())
        sheets[name].filepath_raw = OUT.replace(".glb", f"-{name}.png")
        sheets[name].file_format = "PNG"
        sheets[name].save()
        g["K"].say("baked", name)
    # Into the figure: a vertex for every corner of the sheet it has.
    grown = {}
    for (_p, stem, _m, _l), (lo, (ids, ww)) in zip(lows, joined):
        me = lo.data
        me.calc_loop_triangles()
        tri = np.empty(len(me.loop_triangles) * 3, np.int32)
        me.loop_triangles.foreach_get("loops", tri)
        vi = np.empty(len(me.loops), np.int32)
        me.loops.foreach_get("vertex_index", vi)
        uv = np.empty(len(me.loops) * 2, np.float32)
        me.uv_layers["atlas"].data.foreach_get("uv", uv)
        uv = uv.reshape(-1, 2)
        n = np.empty(len(me.vertices) * 3, np.float32)
        me.vertex_normals.foreach_get("vector", n)
        keys = np.concatenate([vi[:, None], np.round(uv * SIZE * 4).astype(np.int64)], 1)
        _u, one, inv = np.unique(keys, axis=0, return_index=True, return_inverse=True)
        v = points(me)
        k = vi[one]
        was = grown.get(stem, (0, 0, 0))
        grown[stem] = (was[0] + len(me.vertices), was[1] + len(k), was[2] + len(tri) // 3)
        put(v[k], inv.ravel()[tri].reshape(-1, 3), n.reshape(-1, 3)[k], (1, 1, 1), "baked", 0, (ids[k], ww[k]), np.stack([uv[one, 0], 1 - uv[one, 1]], 1))
    print("points, points on the sheet, triangles:", grown)


bake_figure()
kit.fresh(kit.Mood())
for part in (hat, hair, sword):
    part()
for p in figure.PARTS:
    assert np.isfinite(p[0]).all() and np.isfinite(p[2]).all() and np.isfinite(p[7]).all()
    assert (p[7].sum(1) > 0.99).all(), "a point no bone holds"
write(OUT, "blade")
