"""The Hollow Warden (#152): blender -b -P warden.py -- <raw.glb>

A knight grown into a monster round the sun it swallowed. About eight metres,
hunched; ribs torn open on a burning core, one arm still a knight's, the other
a claw; the swords of the champions it killed in its back, their helms in its
shoulder. Metres, z up, facing -y (its right is -x). Bones rest unturned, so
the game's own mover (src/visuals/boss) can point them freely.

Vertex colour is the broad paint. UV.x says what a surface is (KIND), UV.y how
hot it burns inside; the game's shader (src/visuals/boss/wardenMaterial.ts)
draws the wear, the cracks and the fire.
"""
import json
import math
import os
import struct
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "world"))
import numpy as np
from mathutils import Vector

import kit
import stone
from court import Solids
from kit import fbm, noise, ridged, smooth, srgb

OUT = sys.argv[sys.argv.index("--") + 1]
KIND = dict(hide=0.05, cloth=0.25, plate=0.38, steel=0.48, gold=0.6, bone=0.75, hair=0.88, ember=0.98)
C = {k: np.array(srgb(v)) for k, v in dict(hide=0x3A2E2E, hide2=0x18121A, steel=0x34323A, steel2=0x141317, gold=0x7E5A2C, bone=0xC4B092, bone2=0x5C4A3C, cloth=0x54141A, cloth2=0x140609, hair=0x2A0E0C, ember=0xFF7A24, iron=0x2B282C, edge=0x9A9298).items()}

# ------------------------------------------------------------------ bones

BONES = {}


def bone(name, parent, at, end=None, r=0.4):
    BONES[name] = dict(parent=parent, at=np.array(at, float), end=np.array(end if end is not None else at, float), r=r)


bone("root", None, (0, 0, 0))
bone("pelvis", "root", (0, 0.1, 3.9), (0, 0.1, 4.2), 0.8)
bone("spine_01", "pelvis", (0, 0.12, 4.45), (0, 0.12, 5.0), 0.72)
bone("spine_02", "spine_01", (0, 0.12, 5.1), (0, 0.08, 5.7), 0.85)
bone("spine_03", "spine_02", (0, 0.06, 5.8), (0, 0.02, 6.7), 1.1)
bone("neck_01", "spine_03", (0, -0.25, 6.95), (0, -0.6, 7.25), 0.36)
bone("Head", "neck_01", (0, -0.62, 7.3), (0, -0.85, 7.7), 0.42)
bone("jaw", "Head", (0, -0.72, 7.2), (0, -1.1, 7.02), 0.2)
for s, x in (("l", 1), ("r", -1)):
    big = 1.12 if s == "l" else 1.0
    bone(f"clavicle_{s}", "spine_03", (x * 0.45, 0.02, 6.72), (x * 1.3, 0.05, 6.72), 0.5)
    bone(f"pauldron_{s}", f"clavicle_{s}", (x * 1.3, 0.05, 6.72))
    bone(f"upperarm_{s}", f"clavicle_{s}", (x * 1.5, 0.05, 6.55), (x * 2.2, 0.18, 4.95), 0.5 * big)
    bone(f"lowerarm_{s}", f"upperarm_{s}", (x * 2.25, 0.2, 4.85), (x * 2.6, -0.3, 3.35), 0.42 * big)
    bone(f"hand_{s}", f"lowerarm_{s}", (x * 2.65, -0.36, 3.15), (x * 2.72, -0.5, 2.7), 0.32 * big)
    bone(f"thigh_{s}", "pelvis", (x * 0.62, 0.1, 3.75), (x * 0.86, -0.12, 2.15), 0.56)
    bone(f"calf_{s}", f"thigh_{s}", (x * 0.88, -0.14, 2.05), (x * 0.92, 0.16, 0.55), 0.42)
    bone(f"foot_{s}", f"calf_{s}", (x * 0.92, 0.18, 0.42), (x * 0.95, -0.45, 0.2), 0.3)
    bone(f"ball_{s}", f"foot_{s}", (x * 0.95, -0.55, 0.16), (x * 0.96, -0.95, 0.12), 0.22)
bone("sword", "hand_r", (-2.72, -0.55, 2.72))
FINGERS = []
for i, (dx, dy) in enumerate(((0.12, -0.3), (0.16, -0.08), (0.12, 0.16))):
    a = np.array((2.76 + dx * 0.5, -0.52 + dy, 2.62))
    b = a + np.array((dx * 0.9, dy * 0.35 - 0.06, -0.55))
    c = b + np.array((-0.1, -0.12 + dy * 0.1, -0.72))
    bone(f"claw_{i}1", "hand_l", a, b, 0.12)
    bone(f"claw_{i}2", f"claw_{i}1", b, c, 0.1)
    FINGERS.append((a, b, c))
a, b, c = np.array((2.5, -0.72, 2.85)), np.array((2.3, -1.0, 2.45)), np.array((2.32, -1.12, 1.9))
bone("claw_31", "hand_l", a, b, 0.12)
bone("claw_32", "claw_31", b, c, 0.1)
FINGERS.append((a, b, c))
CAPE_X = {"l": 0.95, "c": 0.0, "r": -0.95}
for s, x in CAPE_X.items():
    p = "spine_03"
    for k in range(5):
        z, y = 6.75 - k * 1.25, 0.95 + 0.16 * k
        bone(f"cape_{s}{k}", p, (x * (1 + 0.09 * k), y, z), (x * (1 + 0.09 * (k + 1)), y + 0.16, z - 1.25), 0.5)
        p = f"cape_{s}{k}"
for k in range(4):
    bone(f"loin_{k}", "pelvis" if k == 0 else f"loin_{k-1}", (0, -0.72 - 0.05 * k, 3.95 - 0.85 * k), (0, -0.77 - 0.05 * k, 3.1 - 0.85 * k), 0.4)
for k in range(3):
    bone(f"mane_{k}", "Head" if k == 0 else f"mane_{k-1}", (0, -0.2 + 0.42 * k, 7.65 - 0.38 * k), (0, 0.22 + 0.42 * k, 7.27 - 0.38 * k), 0.4)
NAMES = list(BONES)

# ------------------------------------------------------------------ parts

PARTS = []


def put(v, f, n, col, kind, heat=0.0, w=None):
    """w: a bone's name (rigid) or (indices Nx4, weights Nx4)."""
    v = np.asarray(v, float)
    N = len(v)
    col = np.broadcast_to(np.asarray(col, float), (N, 3))
    kind = np.broadcast_to(np.asarray(KIND[kind] if isinstance(kind, str) else kind, float), (N,))
    heat = np.broadcast_to(np.asarray(heat, float), (N,))
    if isinstance(w, str):
        j = np.zeros((N, 4), np.uint8)
        j[:, 0] = NAMES.index(w)
        ww = np.zeros((N, 4), np.float32)
        ww[:, 0] = 1
    else:
        j, ww = w
    f = np.asarray(f, np.int64)
    if f.shape[1] == 4:
        f = np.concatenate([f[:, [0, 1, 2]], f[:, [0, 2, 3]]])
    PARTS.append((v, f, stone.normals(v, f) if n is None else n, col, kind, heat, j, ww))
    return len(f)


def nearness(v, names, sharp=5.0):
    """Weights by how near a point lies to each bone, in the bone's own thickness."""
    d = []
    for name in names:
        b = BONES[name]
        a, e = b["at"], b["end"]
        ab = e - a
        t = np.clip(((v - a) @ ab) / max(ab @ ab, 1e-9), 0, 1)
        d.append(np.linalg.norm(v - (a + t[:, None] * ab), axis=1) / b["r"])
    d = np.maximum(np.stack(d, 1), 0.05)
    w = d ** -sharp
    top = np.argsort(-w, axis=1)[:, :4]
    if top.shape[1] < 4:
        top = np.pad(top, ((0, 0), (0, 4 - top.shape[1])))
        ww = np.take_along_axis(w, top, 1)
        ww[:, len(names):] = 0
    else:
        ww = np.take_along_axis(w, top, 1)
    ww = ww / ww.sum(1, keepdims=True)
    ids = np.array([NAMES.index(n) for n in names], np.uint8)[top]
    ids[ww == 0] = 0
    return ids, ww.astype(np.float32)


def rot(e):
    cx, sx, cy, sy, cz, sz = math.cos(e[0]), math.sin(e[0]), math.cos(e[1]), math.sin(e[1]), math.cos(e[2]), math.sin(e[2])
    return np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]]) @ np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]]) @ np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])


def shell(c, r, az, el, bone_, thick=0.07, turn=(0, 0, 0), flare=0.0, nu=40, nv=22, seed=1, scallop=0.0, motif=None, col="steel", gild=0.1, dent=0.02, w=None):
    """A forged plate: a stretch of an ellipsoid, rim rolled and gilded, dented, its edge nicked. az from -y toward +x."""
    U, V = np.meshgrid(np.linspace(0, 1, nu), np.linspace(0, 1, nv))
    A = az[0] + (az[1] - az[0]) * U
    low = np.abs(np.sin(U * math.pi * max(scallop, 0) * 1.0)) if scallop else 0
    E = el[0] + (el[1] - el[0]) * V
    if scallop:
        E = el[0] + (el[1] - el[0]) * (V + (1 - V) * 0.22 * low)
    d = np.stack([np.cos(E) * np.sin(A), -np.cos(E) * np.cos(A), np.sin(E)], -1)
    nr = d / np.array(r)
    nr /= np.linalg.norm(nr, axis=-1, keepdims=True)
    p = d * np.array(r)
    p = p + nr * (flare * (1 - V) ** 2.2)[..., None]
    edge = np.minimum(np.minimum(U, 1 - U) * nu / 40, np.minimum(V, 1 - V) * 0.6)
    rim = 1 - smooth(edge, gild * 0.42, gild * 0.6)
    line = np.exp(-(((edge - gild * 1.15) / 0.012) ** 2))
    h = 0.035 * rim - 0.018 * line
    q = p * 1.3 + seed * 3.1
    h = h + dent * fbm(q, 1.0, 3, seed) * 2 - 0.05 * np.clip(ridged(q * 0.8, 1.0, 3, seed + 4) - 0.74, 0, 1) * 3
    gold = rim.copy()
    if motif is not None:
        m = motif(U, V)
        h = h + 0.03 * m
        gold = np.maximum(gold, m)
    outer = p + nr * h[..., None]
    # Nicks along the rim.
    nick = np.clip(ridged(np.stack([U * 9, V * 6, U * 0 + seed], -1), 1.0, 2, seed + 9) - 0.6, 0, 1) * rim * 0.22
    outer = outer - nr * nick[..., None] * 0.4
    inner = p - nr * thick
    R = rot(turn)
    c = np.array(c)
    f = stone.grid_faces(nu, nv, False)
    v = outer.reshape(-1, 3)
    n = stone.normals(v, f)
    if (n * nr.reshape(-1, 3)).sum() < 0:
        f = f[:, ::-1]
        n = -n
    tone = np.clip(0.55 + 0.5 * fbm(q * 1.6, 1.0, 4, seed + 1), 0, 1)[..., None]
    base = C[col + "2"] + (C[col] - C[col + "2"]) * tone
    g = np.clip(gold, 0, 1)[..., None]
    sign = (motif(U, V) if motif is not None else U * 0)[..., None]
    colr = (base * (1 - sign) + C["gold"] * (0.6 + 0.5 * tone) * sign).reshape(-1, 3)
    # The shader draws the rim and its engraving from how far in a point lies.
    kind = np.where(sign[..., 0].ravel() > 0.5, KIND["gold"], KIND["plate"])
    inward = np.where(kind == KIND["plate"], np.clip(edge.ravel() / (gild * 3.0), 0, 1), 0.0)
    weight = lambda k: w(k) if callable(w) else bone_
    vo = v @ R.T + c
    put(vo, f, n @ R.T, colr, kind, inward, weight(vo))
    vi = inner.reshape(-1, 3) @ R.T + c
    iu, iv = np.unique(np.r_[0 : nu : 4, nu - 1]), np.unique(np.r_[0 : nv : 4, nv - 1])
    pick = (iv[:, None] * nu + iu[None]).ravel()
    fi = stone.grid_faces(len(iu), len(iv), False)
    if (n * nr.reshape(-1, 3)).sum() * (stone.normals(v, stone.grid_faces(nu, nv, False)) * nr.reshape(-1, 3)).sum() > 0:
        fi = fi[:, ::-1]
    put(vi[pick], fi, -(nr.reshape(-1, 3)[pick] @ R.T), C["steel2"] * 0.6, "steel", 0, weight(vi[pick]))
    # Its thickness.
    ring = np.concatenate([np.arange(nu), np.arange(1, nv) * nu + nu - 1, (nv - 1) * nu + np.arange(nu - 2, -1, -1), np.arange(nv - 2, 0, -1) * nu])
    m_ = len(ring)
    vs = np.concatenate([vo[ring], vi[ring]])
    i = np.arange(m_)
    fs = np.stack([i, (i + 1) % m_, (i + 1) % m_ + m_, i + m_], 1)
    ns = stone.normals(vs, fs)
    mid = vo.mean(0)
    if ((vs - mid) * ns).sum() < 0:
        fs = fs[:, ::-1]
        ns = -ns
    put(vs, fs, ns, C["gold"] * 0.7, "gold", 0, weight(vs))


def tube(path, rad, col, kind, w, sides=9, heat=0.0, tip=True, flat=1.0, seed=0, rough=0.0):
    """A tapering tube along a path (horns, ribs, claws, wrappings)."""
    P = np.asarray(path, float)
    k = len(P)
    rad = np.broadcast_to(np.asarray(rad, float), (k,))
    T = np.gradient(P, axis=0)
    T /= np.maximum(np.linalg.norm(T, axis=1, keepdims=True), 1e-9)
    up = np.array([0.13, 0.21, 0.97])
    X = np.cross(np.broadcast_to(up, T.shape), T)
    X /= np.maximum(np.linalg.norm(X, axis=1, keepdims=True), 1e-9)
    Y = np.cross(T, X)
    a = np.linspace(0, math.tau, sides, endpoint=False)
    v = P[:, None] + (np.cos(a)[None, :, None] * X[:, None] + np.sin(a)[None, :, None] * Y[:, None] * flat) * rad[:, None, None]
    if rough:
        v = v + (fbm(v * 6, 1.0, 3, seed) * rough)[..., None] * (v - P[:, None]) / np.maximum(rad[:, None, None], 0.02)
    v = np.concatenate([v.reshape(-1, 3), P[:1], P[-1:] + T[-1:] * rad[-1] * (1 if tip else 0)])
    f = stone.grid_faces(sides, k, True)
    i = np.arange(sides)
    e = np.concatenate([np.stack([(i + 1) % sides, i, np.full(sides, k * sides)], 1), np.stack([(k - 1) * sides + i, (k - 1) * sides + (i + 1) % sides, np.full(sides, k * sides + 1)], 1)])
    f3 = np.concatenate([f[:, [0, 1, 2]], f[:, [0, 2, 3]], e])
    n = stone.normals(v, f3)
    cen = np.concatenate([np.repeat(P, sides, 0), P[:1] - T[:1], P[-1:] - T[-1:]])
    if ((v - cen) * n).sum() < 0:
        f3, n = f3[:, ::-1], -n
    if callable(col):
        col = col(v)
    put(v, f3, n, col, kind, heat(v) if callable(heat) else heat, w(v) if callable(w) else w)


def curve(*pts, k=14):
    """Catmull-Rom through the points."""
    p = np.array(pts, float)
    p = np.concatenate([[2 * p[0] - p[1]], p, [2 * p[-1] - p[-2]]])
    out = []
    n = len(p) - 3
    for t in np.linspace(0, n - 1e-6, k):
        i = int(t)
        t -= i
        a, b, c, d = p[i : i + 4]
        out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return np.array(out)


# ------------------------------------------------------------------ flesh


def body():
    s = Solids()
    # The trunk: a barrel hung on a bent spine, shoulders like a yoke.
    s.ball((0, 0.1, 3.95), (0.86, 0.66, 0.55))
    s.limb((0, 0.12, 4.2), (0, 0.14, 5.1), 0.68, 0.74, 24)
    s.ball((0, 0.02, 5.95), (1.32, 0.96, 1.1), (0.16, 0, 0))
    s.ball((0, 0.42, 6.35), (1.35, 0.66, 0.82), (0.25, 0, 0))
    for x in (-1, 1):
        s.ball((x * 0.62, -0.42, 6.28), (0.62, 0.48, 0.5), (0.1, 0, x * 0.2))
        s.limb((x * 0.25, 0.1, 7.0), (x * 1.35, 0.1, 6.68), 0.34, 0.46)
        s.ball((x * 0.75, 0.55, 5.6), (0.5, 0.42, 0.95), (0, x * 0.18, 0))
        # Belly bands.
        for k in range(3):
            s.ball((x * 0.28, -0.5, 5.02 - 0.34 * k), (0.27, 0.2, 0.17))
        g = 1.14 if x > 0 else 1.0
        S, E, W = (np.array(BONES[f"{b}_{'l' if x > 0 else 'r'}"]["at"]) for b in ("upperarm", "lowerarm", "hand"))
        s.ball(S, (0.62 * g, 0.6 * g, 0.62 * g))
        s.limb(S, S + (E - S) * 0.45, 0.5 * g, 0.5 * g)
        s.limb(S + (E - S) * 0.45, E, 0.48 * g, 0.36 * g)
        s.ball(S + (E - S) * 0.45 + np.array((0, -0.2, 0)), (0.36 * g, 0.36 * g, 0.6 * g))
        s.limb(E, E + (W - E) * 0.35, 0.36 * g, 0.44 * g)
        s.limb(E + (W - E) * 0.35, W, 0.44 * g, 0.24 * g)
        H, K, A = (np.array(BONES[f"{b}_{'l' if x > 0 else 'r'}"]["at"]) for b in ("thigh", "calf", "foot"))
        s.limb(H, H + (K - H) * 0.4, 0.6, 0.58)
        s.limb(H + (K - H) * 0.4, K, 0.58, 0.38)
        s.limb(K, K + (A - K) * 0.35 + np.array((0, 0.12, 0)), 0.36, 0.42)
        s.limb(K + (A - K) * 0.35 + np.array((0, 0.12, 0)), A, 0.4, 0.22)
        s.ball(A + np.array((0, -0.2, -0.12)), (0.3, 0.52, 0.26))
        s.ball(A + np.array((x * 0.03, -0.75, -0.25)), (0.31, 0.38, 0.17))
        s.ball(A + np.array((0, 0.2, -0.2)), (0.22, 0.22, 0.2))
    s.limb((0, 0.0, 6.8), (0, -0.55, 7.25), 0.46, 0.34)
    # Hands: a fist for the sword, a palm for the claw.
    s.ball((-2.72, -0.5, 2.78), (0.27, 0.36, 0.33))
    for k in range(4):
        y = -0.24 - k * 0.17
        for a0 in range(5):
            t = a0 / 4 * 3.6 - 0.5
            s.ball((-2.72 + 0.27 * math.cos(t), y, 2.72 + 0.27 * math.sin(t)), (0.105, 0.1, 0.105))
    s.limb((-2.5, -0.3, 2.95), (-2.48, -0.78, 2.86), 0.13, 0.1)
    s.ball((2.72, -0.5, 2.85), (0.34, 0.42, 0.38))
    for a, b, c in FINGERS:
        s.limb(a, b, 0.16, 0.115)
        s.ball(b, (0.135, 0.135, 0.135))
        s.limb(b, b + (c - b) * 0.55, 0.11, 0.085)

    def wear(v, n):
        # Drawn sinew along the limbs, knots of scar between.
        q = v * np.array([2.3, 2.3, 0.62])
        h = 0.055 * (ridged(q, 1.0, 4, 3) - 0.45) + 0.05 * fbm(v * 1.7, 1.0, 4, 9)
        v = v + n * h[:, None]
        # The breast torn open.
        dx, dz = v[:, 0] / 0.6, (v[:, 2] - 5.72) / 0.8
        k = np.clip(1.25 - np.sqrt(dx * dx + dz * dz) + 0.16 * noise(v * 3, 1.0, 4), 0, 1)
        front = v[:, 1] < 0
        v[:, 1] = np.where(front, v[:, 1] + (0.02 - v[:, 1]) * np.clip(k * 2.6, 0, 1), v[:, 1])
        return v

    v, f = s.melt(1.0, 0.045, 30000, wear)
    n = stone.normals(v, f)
    t = np.clip(0.4 + 0.5 * fbm(v * 1.9, 1.0, 5, 21) + 2.0 * stone.convexity(v, f, n), 0, 1)[:, None]
    col = C["hide2"] + (C["hide"] - C["hide2"]) * t
    core = np.exp(-(((v[:, 0] / 0.9) ** 2) + ((v[:, 2] - 5.75) / 1.1) ** 2)) * (v[:, 1] < 0.1)
    left = smooth(v[:, 0], 1.2, 2.3) * smooth(6.6 - v[:, 2], 0, 2.4)
    heat = np.clip(0.95 * core + 0.75 * left + 0.24 * smooth(fbm(v * 0.8, 1.0, 3, 40), 0.05, 0.4), 0, 1)
    names = [b for b in NAMES if BONES[b]["r"] and not b.startswith(("cape", "loin", "mane", "root", "sword", "pauldron", "jaw"))]
    j, w = nearness(v, names)
    put(v, f, n, col, "hide", heat, (j, w))


def claws():
    for i, (a, b, c) in enumerate(FINGERS):
        d = (c - b) / np.linalg.norm(c - b)
        p = curve(b + d * 0.32, c, c + d * 0.34 + np.array((0, -0.08, 0)), c + d * 0.62 + np.array((0, -0.24, 0.0)), k=12)
        tube(p, np.linspace(0.105, 0.008, 12), lambda v: C["bone2"] * 0.5 + (C["steel2"] - C["bone2"] * 0.5) * smooth(-v[:, 2], -2.2, -1.2)[:, None], "bone", f"claw_{i}2", 10, heat=lambda v: 0.5 * smooth(v[:, 2], 1.7, 2.2), flat=0.75)
    for x, s in ((1, "l"), (-1, "r")):
        for k in range(3):
            tx = 0.95 + (k - 1) * 0.2
            p = curve((x * tx, -0.95, 0.2), (x * tx, -1.25, 0.22), (x * tx, -1.42, 0.02), k=8)
            tube(p, np.linspace(0.11, 0.012, 8), C["steel"] * 0.6, "steel", f"ball_{s}", 8)


def furnace():
    """The swallowed sun, and the ribs that hold it."""
    s = Solids()
    s.ball((0, -0.32, 5.72), (0.44, 0.4, 0.46))
    v, f = s.melt(1.0, 0.05, 1600, lambda v, n: v + n * (0.09 * fbm(v * 3, 1.0, 3, 2))[:, None])
    put(v, f, None, C["ember"], "ember", 1.0, "spine_03")
    rnd = np.random.default_rng(4)
    for x in (-1, 1):
        for k in range(5):
            z = 6.38 - k * 0.3
            reach = [0.5, 0.2, 0.32, 0.12, 0.42][k] if x > 0 else [0.3, 0.42, 0.14, 0.3, 0.2][k]
            w = 0.95 - 0.06 * abs(k - 1.5)
            p = curve((x * w, 0.05, z + 0.12), (x * w * 1.0, -0.55, z + 0.02), (x * w * 0.72, -1.0, z - 0.1), (x * max(reach, 0.1), -1.14 + 0.1 * rnd.random(), z - 0.2 - 0.1 * rnd.random()), k=16)
            tube(p, np.linspace(0.11, 0.035, 16), lambda v: C["bone2"] + (C["bone"] - C["bone2"]) * np.clip(0.5 + fbm(v * 4, 1.0, 3, k), 0, 1)[:, None], "bone", "spine_03", 9, heat=lambda v: 0.4 * np.exp(-(v[:, 0] / 0.5) ** 2), rough=0.02, seed=k)


# ------------------------------------------------------------------ armour


def sunburst(U, V):
    x, y = (U - 0.5) * 2, (V - 0.42) * 1.5
    r, a = np.hypot(x, y), np.arctan2(y, x)
    ring = np.exp(-(((r - 0.27) / 0.035) ** 2))
    ray = smooth(np.cos(a * 11), 0.45, 0.8) * smooth(r, 0.31, 0.36) * (1 - smooth(r, 0.42 + 0.16 * (np.cos(a * 5.5) > 0), 0.56 + 0.16 * (np.cos(a * 5.5) > 0)))
    return np.clip(ring + ray, 0, 1)


def armour():
    PI = math.pi
    for x, s in ((1, "l"), (-1, "r")):
        # Breastplates, burst outward from the middle.
        a = (0.34, 1.55) if x > 0 else (-1.55, -0.38)
        shell((0, 0.02, 6.02), (1.42, 1.12, 1.22), a, (-0.72, 0.62), "spine_03", 0.08, (0.12, 0, 0), seed=3 + x, flare=0.1, nu=44, nv=34, dent=0.03)
        # Belly lames.
        for k in range(3):
            a = (0.25 + 0.05 * k, 1.75) if x > 0 else (-1.75, -0.3 - 0.04 * k)
            shell((0, 0.12, 4.95 - 0.3 * k), (0.98 + 0.03 * k, 0.86, 0.6), a, (-0.36, 0.3), "spine_01" if k else "spine_02", 0.05, seed=10 + k + x, flare=0.07, nv=14, gild=0.07)
        # Tassets: three tiers, scalloped.
        for k in range(3):
            for m, (a0, a1) in enumerate(((0.42, 1.25), (1.3, 2.2))):
                r = 1.02 + 0.1 * k
                aa = (a0, a1) if x > 0 else (-a1, -a0)
                shell((0, 0.1, 3.98 - 0.42 * k), (r, r * 0.9, 0.95), aa, (-0.42, 0.12), "pelvis", 0.055, seed=20 + k * 3 + m + x, flare=0.13, nu=26, nv=16, scallop=2, gild=0.1, w=(lambda s: lambda v: nearness(v, ["pelvis", f"thigh_{s}"], 3.0))(s))
        # Vambrace and couter. The claw arm has burst out of its own.
        E, W = BONES[f"lowerarm_{s}"]["at"], BONES[f"hand_{s}"]["at"]
        t = (E - W) / np.linalg.norm(E - W)
        lean = (math.asin(np.clip(-t[1], -1, 1)), math.asin(np.clip(t[0], -1, 1)), 0)
        if s == "r":
            for k in range(4):
                c = W + (E - W) * (0.2 + 0.2 * k)
                shell(c, (0.4 + 0.05 * k, 0.42 + 0.05 * k, 0.42), (-PI * 0.98, PI * 0.98), (-0.42, 0.42), "lowerarm_r", 0.05, lean, seed=40 + k, flare=0.08, nu=44, nv=14, gild=0.09)
            shell(W + np.array((-0.05, 0, -0.18)), (0.4, 0.46, 0.4), (-2.6, 0.4), (-0.5, 0.7), "hand_r", 0.05, seed=47, flare=0.05, nu=30, nv=16)
        else:
            shell(W + (E - W) * 0.72, (0.58, 0.6, 0.6), (0.3, 2.9), (-0.6, 0.6), "lowerarm_l", 0.06, lean, seed=44, flare=0.1, nu=34, nv=20)
        shell(E, (0.56, 0.6, 0.55), (-2.4, 2.4), (-0.55, 0.75), f"lowerarm_{s}", 0.05, (0.3, 0, PI), seed=50 + x, flare=0.08, nv=18)
        tube(curve(E + np.array((0, 0.45, 0.1)), E + np.array((x * 0.12, 0.85, 0.3)), E + np.array((x * 0.2, 1.15, 0.72)), k=10), np.linspace(0.16, 0.012, 10), C["steel"], "steel", f"lowerarm_{s}", 8)
        # Pauldrons: great lames over the shoulder, each jutting past the last.
        S = np.array((x * 1.62, 0.06, 6.62))
        for k in range(4):
            r = 1.02 - 0.05 * k if s == "r" else 0.9 - 0.04 * k
            shell(S + np.array((x * (0.05 + 0.08 * k), 0, 0.14 - 0.3 * k)), (r * 0.92, r * 1.08, r * 0.82), (-2.5, 2.5) if x > 0 else (-2.5, 2.5), (-0.1 - 0.06 * k, 1.35 if k == 0 else 0.62), f"pauldron_{s}", 0.07, (0, x * (0.5 + 0.1 * k), x * PI / 2), seed=60 + k + 5 * x, flare=0.2, nu=60, nv=26, gild=0.09, scallop=3 if k else 0, motif=sunburst if (k == 0 and s == "r") else None, dent=0.03)
        for k in range(3):
            b = S + np.array((x * (0.35 + 0.2 * k), -0.35 + 0.35 * k, 0.72 - 0.16 * k))
            tube(curve(b, b + np.array((x * 0.3, 0.05, 0.42)), b + np.array((x * 0.4, 0.2, 1.0 - 0.2 * k)), k=10), np.linspace(0.17, 0.012, 10), lambda v: C["bone2"] + (C["bone"] - C["bone2"]) * smooth(v[:, 2], 7.2, 8.2)[:, None], "bone", f"pauldron_{s}", 9, rough=0.02)
        # Legs: cuisse, knee, greave, sabaton.
        H, K, A = (BONES[f"{b}_{s}"]["at"] for b in ("thigh", "calf", "foot"))
        for k in range(2):
            shell(H + (K - H) * (0.42 + 0.28 * k), (0.68 - 0.1 * k, 0.72 - 0.1 * k, 0.6), (-1.7, 1.7), (-0.6, 0.55), f"thigh_{s}", 0.05, (0.1, x * -0.1, x * 0.35), seed=70 + k + x, flare=0.08, nv=18)
        shell(K + np.array((0, -0.08, 0.02)), (0.5, 0.56, 0.52), (-1.8, 1.8), (-0.75, 0.85), f"calf_{s}", 0.06, (0.05, 0, x * 0.15), seed=76 + x, flare=0.06, motif=lambda U, V: np.exp(-(((U - 0.5) / 0.05) ** 2)) * 0.9)
        tube(curve(K + np.array((0, -0.58, 0.05)), K + np.array((0, -0.88, 0.22)), K + np.array((0, -1.02, 0.6)), k=9), np.linspace(0.15, 0.01, 9), C["steel"], "steel", f"calf_{s}", 8)
        shell(K + (A - K) * 0.5 + np.array((0, 0.02, 0)), (0.52, 0.56, 1.0), (-1.9, 1.9), (-0.72, 0.62), f"calf_{s}", 0.055, (0.2, 0, x * 0.12), seed=80 + x, flare=0.08, nv=30, motif=lambda U, V: np.exp(-(((U - 0.5) / 0.03) ** 2)) * 0.9)
        for k in range(3):
            shell(A + np.array((x * 0.02, -0.14 - 0.26 * k, -0.18)), (0.38, 0.4, 0.36 - 0.04 * k), (-PI * 0.95, PI * 0.95), (0.02, 1.2), f"foot_{s}" if k < 2 else f"ball_{s}", 0.04, (0.15 * k, 0, 0), seed=84 + k + x, flare=0.05, nu=34, nv=14)
    # Gorget and the belt's buckle.
    shell((0, -0.12, 6.86), (0.86, 0.86, 0.6), (-3.0, 3.0), (-0.1, 0.72), "spine_03", 0.06, (0.22, 0, 0), seed=90, flare=0.1, nu=64, nv=20, scallop=4)
    shell((0, 0.1, 4.18), (1.0, 0.86, 0.6), (-3.05, 3.05), (-0.22, 0.22), "pelvis", 0.06, seed=92, flare=0.02, nu=70, nv=10, gild=0.18)
    shell((0, 0.0, 4.05), (0.52, 0.92, 0.5), (-1.0, 1.0), (-0.7, 0.7), "pelvis", 0.07, seed=93, nu=30, nv=26, motif=sunburst)


def helm_of_the_dead(at, turn, size, w, seed):
    """What is left of a champion: a helm grown into the shoulder, still looking out."""
    s = Solids()
    s.ball((0, 0, 0), (0.3, 0.36, 0.4))
    s.cone((0, -0.12, 0.06), (0, -0.24, -0.4), 0.3, 0.15, 6, math.pi / 6)
    s.box((0, -0.32, 0.12), (0.56, 0.14, 0.07), (0.3, 0, 0))
    s.box((0, -0.36, -0.1), (0.06, 0.1, 0.5), (0.2, 0, 0))
    for k in range(5):
        t = k / 4
        s.cone((0, -0.2 + 0.45 * t, 0.32), (0, -0.16 + 0.62 * t, 0.66 - 0.4 * t * t), 0.07, 0.03, 6)
    v, f = s.melt(1.0, 0.026, 2600, lambda v, n: v + n * (0.02 * fbm(v * 6, 1.0, 3, seed) - 0.1 * np.clip(ridged(v * 2 + seed, 1.0, 2, seed) - 0.7, 0, 1))[:, None])
    slit = (v[:, 1] < -0.2) & (np.abs(v[:, 2] - 0.04) < 0.045) & (np.abs(v[:, 0]) < 0.23) & (np.abs(v[:, 0]) > 0.03)
    n = stone.normals(v, f)
    t = np.clip(0.5 + 0.5 * fbm(v * 5, 1.0, 3, seed) + 1.6 * stone.convexity(v, f, n), 0, 1)[:, None]
    col = C["steel2"] + (C["edge"] * 0.7 - C["steel2"]) * t
    col[slit] = C["ember"]
    R = rot(turn) * size
    put(v @ R.T + np.array(at), f, n @ rot(turn).T, col, np.where(slit, KIND["ember"], KIND["steel"]), np.where(slit, 0.8, 0.0), w)


def lost_sword(at, to, width, w, seed, guard=True):
    """A champion's sword, driven in and never drawn out."""
    a, b = np.array(at, float), np.array(to, float)
    d = b - a
    L = np.linalg.norm(d)
    d /= L
    side = np.cross(d, (0.2, 1, 0.1))
    side /= np.linalg.norm(side)
    nrm = np.cross(d, side)
    rows = []
    zs = np.linspace(0, 1, 22)
    rnd = np.random.default_rng(seed)
    for t in zs:
        k = width * (1 - 0.12 * t) * (1 - 0.35 * (rnd.random() < 0.12))
        rows.append([a + d * L * t + side * x * k + nrm * y * width * 0.18 for x, y in ((-1, 0), (-0.3, 1), (0.3, 1), (1, 0), (0.3, -1), (-0.3, -1))])
    v = np.array(rows).reshape(-1, 3)
    f = stone.grid_faces(6, len(zs), True)
    n = stone.normals(v, f)
    if ((v - (a + b) / 2) * n).sum() < 0:
        f, n = f[:, ::-1], -n
    put(v, f, n, C["iron"] + (C["edge"] * 0.6 - C["iron"]) * np.clip(0.4 + fbm(v * 5, 1.0, 3, seed), 0, 1)[:, None], "steel", 0, w)
    if guard:
        tube([b - side * width * 3.4, b, b + side * width * 3.4], [width * 0.4, width * 0.55, width * 0.4], C["gold"] * 0.8, "gold", w, 8)
        tube([b, b + d * width * 5.5], [width * 0.4, width * 0.34], C["cloth2"] * 2, "cloth", w, 8)
        tube([b + d * width * 5.4, b + d * width * 6.4], [width * 0.6, width * 0.45], C["gold"], "gold", w, 8)


def relics():
    helm_of_the_dead((1.95, -0.75, 6.95), (0.1, 0, 0.35), 0.86, "pauldron_l", 1)
    helm_of_the_dead((2.42, -0.2, 6.75), (0.25, 0.2, 1.25), 0.8, "pauldron_l", 2)
    helm_of_the_dead((1.9, 0.0, 7.35), (-0.35, 0.1, 0.1), 0.74, "pauldron_l", 3)
    helm_of_the_dead((2.15, 0.62, 6.9), (0.1, 0, 2.3), 0.76, "pauldron_l", 5)
    for i, (a, b, w) in enumerate((((-0.35, 0.7, 6.0), (-1.35, 1.7, 9.3), 0.15), ((0.25, 0.8, 5.9), (0.35, 2.2, 9.6), 0.17), ((0.65, 0.7, 6.1), (1.75, 1.9, 8.8), 0.13), ((-0.75, 0.6, 5.7), (-2.4, 1.6, 8.0), 0.12), ((0.1, 0.8, 5.2), (0.9, 2.5, 7.7), 0.12))):
        lost_sword(a, b, w, "spine_03", 30 + i)


# ------------------------------------------------------------------ the head


def head():
    c = np.array((0, -0.82, 7.62))
    s = Solids()
    s.ball((0, 0.12, 0.1), (0.42, 0.5, 0.46))
    s.ball((0, -0.12, 0.02), (0.37, 0.4, 0.4))
    # Brow, cheekbones, the long upper face.
    s.limb((-0.33, -0.33, 0.2), (0, -0.52, -0.01), 0.1, 0.085)
    s.limb((0.33, -0.33, 0.2), (0, -0.52, -0.01), 0.1, 0.085)
    for x in (-1, 1):
        s.limb((x * 0.33, -0.22, -0.08), (x * 0.18, -0.46, -0.2), 0.1, 0.08)
    s.limb((0, -0.4, 0.0), (0, -0.5, -0.26), 0.13, 0.12)
    s.box((0, -0.4, -0.3), (0.38, 0.26, 0.1), (0.1, 0, 0))
    s.limb((0, 0.35, 0.0), (0, 0.5, -0.35), 0.3, 0.32)

    def wear(v, n):
        for x in (-1, 1):
            e = np.array((x * 0.175, -0.45, -0.045))
            d = np.linalg.norm((v - e) / np.array((0.12, 0.3, 0.07)), axis=1)
            v[:, 1] += np.clip(1.25 - d, 0, 1) * 0.28
        d = np.linalg.norm((v - np.array((0, -0.6, -0.19))) / np.array((0.055, 0.2, 0.085)), axis=1)
        v[:, 1] += np.clip(1.15 - d, 0, 1) * 0.16
        return v + n * (0.018 * fbm(v * 6, 1.0, 4, 5) - 0.05 * np.clip(ridged(v * 2.4, 1.0, 3, 8) - 0.72, 0, 1))[:, None]

    v, f = s.melt(1.0, 0.02, 9000, wear)
    n = stone.normals(v, f)
    t = np.clip(0.35 + 0.45 * fbm(v * 4, 1.0, 4, 6) + 1.8 * stone.convexity(v, f, n), 0, 1)[:, None]
    socket = sum(np.exp(-np.linalg.norm((v - np.array((x * 0.175, -0.42, -0.045))) / np.array((0.12, 0.2, 0.1)), axis=1) ** 2 * 1.4) for x in (-1, 1))
    # Long and gaunt, drawn in under the cheekbones; scorched black from the mouth up.
    v[:, 2] = np.where(v[:, 2] < 0.05, 0.05 + (v[:, 2] - 0.05) * 1.16, v[:, 2])
    v[:, 0] *= 1 - 0.24 * smooth(-v[:, 2], -0.05, 0.3)
    n = stone.normals(v, f)
    soot = smooth(-v[:, 2] + 0.12 * fbm(v * 5, 1.0, 3, 14), -0.02, 0.34) * 0.72 + 0.5 * smooth(fbm(v * 3, 1.0, 4, 15), 0.05, 0.4)
    col = (C["bone2"] * 0.42 + (C["bone"] * 0.5 - C["bone2"] * 0.42) * t) * (1 - 0.9 * np.clip(socket * 1.25, 0, 1))[:, None] * (1 - 0.62 * np.clip(soot, 0, 1))[:, None]
    put(v + c, f, n, col, "bone", np.clip(socket * 0.35, 0, 1), "Head")
    for x in (-1, 1):
        s = Solids()
        s.ball((x * 0.17, -0.33, -0.045), (0.066, 0.05, 0.026), (0, x * -0.45, 0))
        v, f = s.melt(1.0, 0.014, 260, lambda v, n: v)
        put(v + c, f, None, C["ember"], "ember", 0.62, "Head")
    # Upper teeth, and the jaw with its own.
    rnd = np.random.default_rng(8)
    for k in range(9):
        a = (k / 8 - 0.5) * 2.0
        b = c + np.array((math.sin(a) * 0.19, -0.33 - math.cos(a) * 0.17, -0.34))
        L = 0.13 + 0.09 * rnd.random() + (0.1 if k in (1, 7) else 0)
        tube(curve(b, b + np.array((0, -0.02, -L * 0.6)), b + np.array((0, 0.01, -L)), k=5), np.linspace(0.032, 0.005, 5), C["bone"], "bone", "Head", 6)
        b = c + np.array((math.sin(a) * 0.175, -0.27 - math.cos(a) * 0.16, -0.56))
        tube(curve(b, b + np.array((0, -0.02, L * 0.5)), b + np.array((0, 0.0, L * 0.85)), k=5), np.linspace(0.03, 0.005, 5), C["bone"], "bone", "jaw", 6)
    s = Solids()
    for x in (-1, 1):
        s.limb((x * 0.32, 0.05, -0.18), (x * 0.27, -0.12, -0.5), 0.085, 0.085)
        s.limb((x * 0.27, -0.12, -0.5), (0, -0.44, -0.6), 0.085, 0.1)
    v, f = s.melt(1.0, 0.024, 2200, lambda v, n: v + n * (0.016 * fbm(v * 7, 1.0, 3, 2))[:, None])
    put(v + c, f, None, C["bone2"] * 0.9, "bone", 0.15, "jaw")
    s = Solids()
    s.ball((0, -0.2, -0.42), (0.17, 0.2, 0.09))
    v, f = s.melt(1.0, 0.03, 300, lambda v, n: v)
    put(v + c, f, None, C["ember"], "ember", 0.8, "Head")
    # The helm it wore, burst: a crown of spikes on a broken band.
    shell(c + np.array((0, 0.08, 0.14)), (0.5, 0.58, 0.55), (-2.9, 2.9), (0.02, 0.6), "Head", 0.05, (-0.12, 0, 0), seed=95, flare=0.03, nu=60, nv=18, scallop=4, gild=0.12)
    for k in range(9):
        a = (k / 8 - 0.5) * 4.6
        b = c + np.array((math.sin(a) * 0.46, 0.08 - math.cos(a) * 0.53, 0.38))
        L = (0.55, 0.4)[k % 2] * (0.45 if k in (2, 7) else 1)
        o = np.array((math.sin(a), -math.cos(a), 0))
        tube(curve(b, b + o * 0.08 + np.array((0, 0, L * 0.5)), b + o * 0.03 + np.array((0, 0.05, L)), k=6), np.linspace(0.06, 0.008 if k not in (2, 7) else 0.04, 6), C["gold"] * 0.75, "gold", "Head", 6)
    # Antlers: one whole, one broken.
    horn = lambda v: C["bone2"] * 0.55 + (C["bone"] - C["bone2"] * 0.55) * smooth(np.linalg.norm(v - c, axis=1), 0.7, 2.6)[:, None]
    for x in (-1, 1):
        o = lambda *p: c + np.array((x * p[0], p[1], p[2]))
        main = [o(0.32, 0.1, 0.32), o(0.75, 0.28, 0.6), o(1.12, 0.36, 1.15), o(1.18, 0.3, 1.85), o(0.95, 0.12, 2.5)]
        if x < 0:
            main = main[:3] + [o(1.2, 0.36, 1.45)]
        k = 22
        P = curve(*main, k=k)
        tube(P, np.linspace(0.15, 0.02 if x > 0 else 0.085, k), horn, "bone", "Head", 10, rough=0.03, seed=3)
        tines = [(6, (0.1, -0.5, 0.45), 0.09), (10, (0.62, -0.05, 0.45), 0.085), (14, (-0.3, -0.42, 0.55), 0.07), (17, (0.5, 0.1, 0.5), 0.06)]
        for at, d, r in tines[: 4 if x > 0 else 2]:
            b = P[at]
            d = np.array((x * d[0], d[1], d[2]))
            tube(curve(b, b + d * 0.55 + np.array((0, 0, -0.04)), b + d + np.array((0, 0, 0.16)), k=9), np.linspace(r, 0.01, 9), horn, "bone", "Head", 8, rough=0.02)


def mane():
    """Hair like a burnt lion's, off the skull and down between the shoulders."""
    rnd = np.random.default_rng(12)
    c = np.array((0, -0.82, 7.62))
    names = ["Head", "neck_01", "mane_0", "mane_1", "mane_2"]
    for i in range(150):
        a = rnd.uniform(-2.0, 2.0)
        z = rnd.uniform(-0.35, 0.42)
        r = math.sqrt(max(0.05, 1 - (z / 0.6) ** 2))
        b = c + np.array((math.sin(a) * 0.42 * r, 0.12 + abs(math.cos(a * 0.75)) * 0.44 * r, z))
        L = rnd.uniform(0.9, 2.1) * (1 - 0.22 * abs(a) / 2)
        o = np.array((math.sin(a) * 0.55, 0.85, 0.35 + 0.4 * z))
        g = np.array((0, 0.12, -1.0))
        t = np.linspace(0, 1, 9)
        wig = rnd.uniform(-0.12, 0.12, 2)
        P = b + o * (L * 0.55 * (1 - (1 - t) ** 1.8))[:, None] + g * (L * 0.72 * t ** 1.9)[:, None] + np.stack([wig[0] * np.sin(t * 5), t * 0, wig[1] * np.sin(t * 4)], 1)
        wd = rnd.uniform(0.045, 0.085) * (np.sin(np.pi * np.clip(t * 0.86 + 0.14, 0, 1)) ** 0.7 + 0.03)
        tone = rnd.uniform(0.7, 1.5)
        tube(P, wd, C["hair"] * tone, "hair", lambda v: nearness(v, names, 4.0), 5, heat=lambda v, b=b, L=L: smooth(np.linalg.norm(v - b, axis=1), L * 0.35, L * 1.1), flat=0.35)


# ------------------------------------------------------------------ cloth


def cloth(name, chains, top, width, length, seed, back, nu=44, nv=64):
    U, V = np.meshgrid(np.linspace(-1, 1, nu), np.linspace(0, 1, nv))
    # Ragged: every strip of it ends where it was torn.
    rnd = np.random.default_rng(seed)
    end = 0.8 + 0.2 * noise(np.stack([U * 5, U * 0, U * 0 + seed], -1), 1.0, seed) + 0.09 * noise(np.stack([U * 17, U * 0, U * 0 + seed], -1), 1.0, seed + 1)
    T = V * np.clip(end, 0.35, 1)
    fold = np.sin(U * 9 + 1.7 * np.sin(T * 3 + seed)) * (0.05 + 0.13 * T) + 0.05 * np.sin(U * 23 + T * 5) * T
    x = U * width * (1 + 0.34 * T)
    y = top[1] + back * (0.1 * T + 0.62 * T * length / 5) + fold * back - 0.28 * back * (U * U) * (1 - 0.4 * T)
    z = top[2] - T * length - 0.16 * U * U * (1 - T)
    v = np.stack([x, y, z], -1).reshape(-1, 3)
    f = stone.grid_faces(nu, nv, False)
    q = np.stack([U * 4, T * 5, U * 0], -1).reshape(-1, 3)
    hole = (ridged(q * 0.9 + seed, 1.0, 3, seed) > 0.9 - 0.22 * V.ravel()) & (V.ravel() > 0.35)
    f = f[~hole[f].any(1)]
    n = stone.normals(v, f)
    t = np.clip(0.55 + 0.5 * fbm(q * 1.4, 1.0, 4, seed) - 0.5 * T.ravel() + fold.ravel() * 1.6, 0, 1)[:, None]
    col = C["cloth2"] + (C["cloth"] - C["cloth2"]) * t
    trim = ((np.abs(np.abs(U) - 0.9) < 0.035) & (V < 0.8)).ravel()
    col[trim] = C["gold"] * 0.6
    burn = smooth(V.ravel(), 0.86, 1.0)
    w = nearness(v, chains, 4.0)
    for side in (1, -1):
        put(v + n * side * 0.012, f[:, :: side], n * side, col, np.where(trim, KIND["gold"], KIND["cloth"]), burn * 0.9, w)


def fabric():
    cloth("cape", [f"cape_{s}{k}" for s in "lcr" for k in range(5)], (0, 0.98, 6.95), 1.55, 6.1, 5, 1.0, 64, 84)
    cloth("loin", [f"loin_{k}" for k in range(4)], (0, -0.82, 4.05), 0.42, 3.1, 9, -0.35, 22, 50)


# ------------------------------------------------------------------ the sword


def sword():
    """Nobody forged it: the blades of everyone it killed, run together, and a spine down the back of them."""
    g = BONES["sword"]["at"]
    to = lambda p: np.stack([g[0] + p[..., 2], g[1] - p[..., 0], g[2] - p[..., 1]], -1)  # along, edge (down), across
    k = 150
    s = np.linspace(0.95, 7.3, k)
    u = (s - s[0]) / (s[-1] - s[0])
    base = 0.46 + 0.2 * np.sin(np.clip(u * 1.15, 0, 1) * math.pi) + 0.1 * smooth(u, 0.6, 0.85)
    tipc = 1 - smooth(u, 0.86, 1.0) ** 1.5
    edge = base * tipc
    # Teeth and bites along the cutting edge; the back steps from blade to blade.
    saw = (1 - (u * 13 % 1)) ** 1.6
    edge = edge + (0.17 * saw * (0.4 + noise(np.stack([np.floor(u * 13), u * 0, u * 0], -1) * 3.7, 1.0, 5) ** 2 * 2.0)) * tipc
    edge -= 0.2 * np.clip(ridged(np.stack([u * 9, u * 0, u * 0], -1), 1.0, 2, 6) - 0.66, 0, 1) * 2
    back = (0.3 + 0.1 * noise(np.stack([np.floor(u * 8), u * 0, u * 0 + 4], -1) * 2.3, 1.0, 7)) * (1 - smooth(u, 0.8, 1.0) * 0.9)
    prof = np.array([(-1, 0.25), (-0.82, 0.8), (-0.42, 1.0), (-0.3, 0.55), (-0.12, 0.55), (0.0, 1.0), (0.42, 0.75), (0.8, 0.32), (1, 0.02)])
    rows = []
    for side in (1, -1):
        for a, b in prof if side > 0 else prof[::-1][1:-1]:
            rows.append((a, b * side))
    rows = np.array(rows)
    m = len(rows)
    th = 0.15 * (1 - 0.45 * u)
    Y = np.where(rows[:, 0][None] > 0, rows[:, 0][None] * edge[:, None], rows[:, 0][None] * back[:, None])
    Z = rows[:, 1][None] * th[:, None]
    p = np.stack([np.broadcast_to(s[:, None], Y.shape), Y, Z], -1)
    p = p + (0.02 * fbm(p * 2.4, 1.0, 4, 8))[..., None] * np.array((0, 0.6, 1.0)) * np.sign(Z + 1e-6)[..., None]
    v = to(p).reshape(-1, 3)
    f = stone.grid_faces(m, k, True)
    n = stone.normals(v, f)
    cen = to(np.stack([np.repeat(s, m), np.zeros(k * m), np.zeros(k * m)], -1))
    if ((v - cen) * n).sum() < 0:
        f, n = f[:, ::-1], -n
    a = rows[:, 0]
    groove = np.broadcast_to(((a > -0.31) & (a < -0.11)).astype(float), (k, m)).ravel()
    sharp = np.broadcast_to(smooth(a, 0.5, 0.95), (k, m)).ravel()[:, None]
    t = np.clip(0.4 + 0.6 * fbm(v * 1.8, 1.0, 5, 3), 0, 1)[:, None]
    col = C["steel2"] * 0.8 + (C["iron"] * 1.5 - C["steel2"] * 0.8) * t
    col = col + (C["edge"] * 0.75 - col) * sharp * (0.5 + 0.5 * t)
    put(v, f, n, col, "steel", np.clip(groove + 0.3 * smooth(np.repeat(u, m), 0.3, 1.0) * (1 - sharp[:, 0]), 0, 1), "sword")
    # Broken blades that never quite melted in.
    rnd = np.random.default_rng(16)
    for i in range(11):
        at = rnd.uniform(1.5, 6.2)
        side = 1 if i % 3 else -1
        a0 = to(np.array((at, -0.18 * side if side > 0 else 0.4, rnd.uniform(-0.05, 0.05))))
        L = rnd.uniform(0.55, 1.15)
        d = np.array((rnd.uniform(0.35, 0.9), -side * rnd.uniform(0.7, 1.0), rnd.uniform(-0.28, 0.28)))
        d /= np.linalg.norm(d)
        a1 = to(np.array((at, -0.18 * side if side > 0 else 0.4, 0.0)) + d * L)
        q = np.linspace(0, 1, 9)
        P = a0 + (a1 - a0) * q[:, None]
        tube(P, 0.12 * (1 - 0.85 * q ** 2.5), C["iron"] * 1.3, "steel", "sword", 4, heat=0.0, flat=0.24)
    # The spine along its back.
    for i in range(19):
        at = 1.1 + i * 0.3
        uu = (at - s[0]) / (s[-1] - s[0])
        y = -np.interp(uu, u, back) - 0.02
        r = 0.125 * (1 - 0.45 * uu)
        c0 = to(np.array((at, y, 0.0)))
        q = np.linspace(-1, 1, 5)
        tube(to(np.stack([at + q * 0.12, np.full(5, y), q * 0], -1)), r * (1 - 0.35 * q * q), lambda v: C["bone2"] + (C["bone"] - C["bone2"]) * np.clip(0.6 + fbm(v * 6, 1.0, 2, i), 0, 1)[:, None], "bone", "sword", 8, tip=False)
        for sd in (-1, 0, 1):
            tip = to(np.array((at - 0.12, y - (0.3 if sd == 0 else 0.1) * (1.1 - 0.5 * uu), sd * 0.22 * (1.1 - 0.5 * uu))))
            tube(np.array([c0, (c0 + tip) / 2, tip]), np.array((0.05, 0.035, 0.008)) * (1.2 - 0.5 * uu), C["bone2"] * 1.3, "bone", "sword", 6)
    # Guard: two great claws round a helm; the grip; a broken sun for a pommel.
    for sd in (-1, 1):
        P = curve((0.86, 0.1 * sd, 0), (0.8, 0.55 * sd, 0), (1.05, 0.98 * sd, 0), (1.62, 1.12 * sd, 0), k=14)
        tube(to(P), np.linspace(0.18, 0.015, 14), C["steel"], "steel", "sword", 9, rough=0.02)
        P = curve((0.9, 0.15 * sd, 0.05), (1.1, 0.5 * sd, 0.1), (1.6, 0.6 * sd, 0.06), k=10)
        tube(to(P), np.linspace(0.11, 0.012, 10), C["bone"] * 0.8, "bone", "sword", 8)
    tube(to(np.array([(-1.5, 0, 0), (0.9, 0, 0)])), [0.115, 0.13], C["cloth2"] * 1.6, "cloth", "sword", 12)
    a = np.linspace(0, math.tau * 11, 150)
    tube(to(np.stack([-1.4 + 2.2 * a / a[-1], np.cos(a) * 0.125, np.sin(a) * 0.125], -1)), 0.022, C["gold"] * 0.6, "gold", "sword", 5)
    a = np.linspace(0.6, 5.7, 26)
    tube(to(np.stack([-1.78 - np.cos(a) * 0.28, np.sin(a) * 0.28, a * 0], -1)), 0.06, C["gold"], "gold", "sword", 8)
    for q in np.linspace(0.9, 5.4, 7):
        d = np.array((-math.cos(q), math.sin(q), 0))
        o = np.array((-1.78, 0, 0))
        tube(to(np.array([o + d * 0.3, o + d * 0.52])), [0.045, 0.006], C["gold"], "gold", "sword", 5)
    helm_of_the_dead(to(np.array((1.05, 0.0, 0.16))), (math.pi / 2 * 0, math.pi / 2, 0), 0.62, "sword", 21)
    helm_of_the_dead(to(np.array((1.05, 0.0, -0.16))), (0, -math.pi / 2, 0), 0.62, "sword", 22)


# ------------------------------------------------------------------ out


def write(path):
    v = np.concatenate([p[0] for p in PARTS]).astype(np.float32)
    n = np.concatenate([p[2] for p in PARTS]).astype(np.float32)
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    col = np.clip(np.concatenate([p[3] for p in PARTS]), 0, 1).astype(np.float32)
    uv = np.stack([np.concatenate([p[4] for p in PARTS]), np.clip(np.concatenate([p[5] for p in PARTS]), 0, 1)], 1).astype(np.float32)
    j = np.concatenate([p[6] for p in PARTS]).astype(np.uint8)
    w = np.concatenate([p[7] for p in PARTS]).astype(np.float32)
    base, f = 0, []
    for p in PARTS:
        f.append(p[1] + base)
        base += len(p[0])
    f = np.concatenate(f).astype(np.uint32)
    yup = lambda a: np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1).astype(np.float32)
    v, n = yup(v), yup(n)
    at = {k: np.array((b["at"][0], b["at"][2], -b["at"][1])) for k, b in BONES.items()}
    nodes = []
    for name, b in BONES.items():
        p = at[name] - (at[b["parent"]] if b["parent"] else 0)
        kids = [NAMES.index(k) for k, o in BONES.items() if o["parent"] == name]
        nodes.append({"name": name, "translation": [float(x) for x in p], **({"children": kids} if kids else {})})
    ibm = np.tile(np.eye(4, dtype=np.float32), (len(NAMES), 1, 1))
    for i, name in enumerate(NAMES):
        ibm[i, 3, :3] = -at[name]
    blobs, views, acc = [], [], []

    def add(a, comp, kind, target=None, minmax=False, norm=False):
        raw = a.tobytes()
        off = sum(len(b) for b in blobs)
        blobs.append(raw + b"\0" * (-len(raw) % 4))
        views.append({"buffer": 0, "byteOffset": off, "byteLength": len(raw), **({"target": target} if target else {})})
        d = {"bufferView": len(views) - 1, "componentType": comp, "count": len(a) if a.ndim > 1 else a.size, "type": kind}
        if minmax:
            d["min"], d["max"] = [float(x) for x in a.min(0)], [float(x) for x in a.max(0)]
        acc.append(d)
        return len(acc) - 1

    attr = {
        "POSITION": add(v, 5126, "VEC3", 34962, True), "NORMAL": add(n, 5126, "VEC3", 34962), "COLOR_0": add(col, 5126, "VEC3", 34962),
        "TEXCOORD_0": add(uv, 5126, "VEC2", 34962), "JOINTS_0": add(j, 5121, "VEC4", 34962), "WEIGHTS_0": add(w, 5126, "VEC4", 34962),
    }
    idx = add(f.ravel(), 5125, "SCALAR", 34963)
    m = add(ibm, 5126, "MAT4")
    nodes.append({"name": "warden", "mesh": 0, "skin": 0})
    doc = {
        "asset": {"version": "2.0", "generator": "aurelith warden.py"}, "scene": 0, "scenes": [{"nodes": [0, len(nodes) - 1]}], "nodes": nodes,
        "meshes": [{"name": "warden", "primitives": [{"attributes": attr, "indices": idx, "material": 0}]}], "materials": [{"name": "warden", "doubleSided": False}],
        "skins": [{"inverseBindMatrices": m, "joints": list(range(len(NAMES))), "skeleton": 0}],
        "accessors": acc, "bufferViews": views, "buffers": [{"byteLength": sum(len(b) for b in blobs)}],
    }
    js = json.dumps(doc).encode()
    js += b" " * (-len(js) % 4)
    data = b"".join(blobs)
    with open(path, "wb") as out:
        out.write(struct.pack("<III", 0x46546C67, 2, 20 + len(js) + 8 + len(data)))
        out.write(struct.pack("<II", len(js), 0x4E4F534A) + js + struct.pack("<II", len(data), 0x004E4942) + data)
    print(f"warden {len(v)} vertices {len(f)} triangles {len(NAMES)} bones")


kit.fresh(kit.Mood())
for part in (body, claws, furnace, armour, relics, head, mane, fabric, sword):
    before = sum(len(p[1]) for p in PARTS)
    part()
    print(part.__name__, sum(len(p[1]) for p in PARTS) - before)
write(OUT)
