"""What a character built from model sheets needs, whoever it is: the CC0 base body, bones, weights, shapes, and the paint.

  - Paint is baked: every part has its own unwrapped chart, and a function gives the colour of each point of the body
    (its place, its normal, its chart), so a seam runs on round the body and stays crisp however small the drawing was.
  - Edges (a fringe, the tips of hair, a cut-out) are cut into the mesh (`cut_along`), never into the picture.

Space: VRM 0 (it looks to -z, its left is -x, y up), metres. Parts are made in the drawing's stance; `write` takes them back to the T pose.
"""
import io
import json
import math
import multiprocessing
import os
import re
import struct
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

P = lambda *a: np.array(a, float)
# --part face | hair | body (last on the line): only that part of a creator's hero (#155); the game joins one of each (src/visuals/vrm/join.ts)
PART = sys.argv.pop(sys.argv.index("--part") + 1) if "--part" in sys.argv else None
if PART:
    sys.argv.remove("--part")
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
FINGERS = ("Index", "Middle", "Ring", "Little", "Thumb")
ARM = ("Arm", "Hand", *FINGERS)


def smooth(x, a, b):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def at(table, y):
    t = np.array(table, float)
    return np.stack([np.interp(y, t[:, 0], t[:, i]) for i in range(1, t.shape[1])], -1)


def curve(table, y):
    """Like `at`, without corners (Catmull-Rom through the rows)."""
    t = np.array(table, float)
    y = np.clip(np.asarray(y, float), t[0, 0], t[-1, 0])
    i = np.clip(np.searchsorted(t[:, 0], y, "right") - 1, 0, len(t) - 2)
    h = t[i + 1, 0] - t[i, 0]
    u = ((y - t[i, 0]) / h)[..., None]
    d = np.gradient(t[:, 1:], t[:, 0], axis=0)
    a, b, da, db = t[i, 1:], t[i + 1, 1:], d[i] * h[..., None], d[i + 1] * h[..., None]
    return (2 * u**3 - 3 * u**2 + 1) * a + (u**3 - 2 * u**2 + u) * da + (-2 * u**3 + 3 * u**2) * b + (u**3 - u**2) * db


def turn(a, b):
    """The least turn that takes direction a to b."""
    a, b = unit(a), unit(b)
    v, c = np.cross(a, b), a @ b
    K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + K + K @ K / (1 + c)


def about(axis, a):
    x, y, z = unit(np.asarray(axis, float))
    K = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return np.eye(3) + math.sin(a) * K + (1 - math.cos(a)) * K @ K


# ---------------------------------------------------------------- the base body's file


class Base:
    TYPES = {5121: "u1", 5123: "<u2", 5125: "<u4", 5126: "<f4"}
    WIDE = dict(SCALAR=1, VEC2=2, VEC3=3, VEC4=4, MAT4=16)

    def __init__(self, path):
        b = open(path, "rb").read()
        n = struct.unpack("<I", b[12:16])[0]
        self.J, self.BIN = json.loads(b[20 : 20 + n]), b[28 + n :]
        assert self.J["extensions"]["VRM"]["meta"]["licenseName"] == "CC0"
        self.node = {n["name"]: i for i, n in enumerate(self.J["nodes"])}
        self.up = {c: i for i, d in enumerate(self.J["nodes"]) for c in d.get("children", [])}
        self.world = {}
        for r in self.J["scenes"][0]["nodes"]:
            self._walk(r, np.zeros(3))

    def _walk(self, i, p):
        self.world[i] = p + np.array(self.J["nodes"][i].get("translation", [0, 0, 0]), float)
        for c in self.J["nodes"][i].get("children", []):
            self._walk(c, self.world[i])

    def acc(self, i):
        a = self.J["accessors"][i]
        v = self.J["bufferViews"][a["bufferView"]]
        w = self.WIDE[a["type"]]
        return np.frombuffer(self.BIN, self.TYPES[a["componentType"]], a["count"] * w, v.get("byteOffset", 0) + a.get("byteOffset", 0)).reshape(-1, w).copy()

    def was(self, name):
        return self.world[self.node["J_" + name]]

    def mesh(self, name):
        m = next(m for m in self.J["meshes"] if m["name"].startswith(name))
        node = next(n for n in self.J["nodes"] if n.get("mesh") == self.J["meshes"].index(m))
        return m, [self.J["nodes"][j]["name"][2:] for j in self.J["skins"][node["skin"]]["joints"]]

    def material(self, prim):
        return self.J["materials"][prim["material"]]["name"]

    def image(self, prim):
        img = self.J["images"][self.J["textures"][self.J["materials"][prim["material"]]["pbrMetallicRoughness"]["baseColorTexture"]["index"]]["source"]]
        v = self.J["bufferViews"][img["bufferView"]]
        o = v.get("byteOffset", 0)
        return Image.open(io.BytesIO(self.BIN[o : o + v["byteLength"]])).convert("RGBA")


# ---------------------------------------------------------------- bones and weights


class Rig:
    """TPOSE: the joints at rest; POSED: in the drawing's stance; BEND: the turn each bone has there."""

    def __init__(self, base, posed, hand, curl=0.2, head=1.0, splay=None, thumb=0.75):
        """`posed`: the joints as drawn; arms and fingers follow from them. `hand`, `head`: their size against the base body's.
        `splay`: his legs stand apart in the drawing, the toes this far (radians) outward; at rest they hang straight.
        `thumb`: how far it stands off the hand's own plane there (less than 0: toward the palm)."""
        self.base, self.hand = base, hand
        self.POSED, self.TPOSE, self.BEND, self.PARENT = dict(posed), {}, {}, {}
        for n in ("Hips", "Spine", "Chest", "UpperChest", "Neck", "Head"):
            self.TPOSE[f"Bip_C_{n}"] = posed[f"Bip_C_{n}"]
        for s, x in (("L", -1), ("R", 1)):
            for n in ("Shoulder", "UpperLeg", "LowerLeg", "Foot", "ToeBase"):
                self.TPOSE[f"Bip_{s}_{n}"] = posed[f"Bip_{s}_{n}"]
            a, e, h = (posed[f"Bip_{s}_{n}"] for n in ("UpperArm", "LowerArm", "Hand"))
            out = P(x, 0, 0)
            self.TPOSE[f"Bip_{s}_UpperArm"] = a
            self.TPOSE[f"Bip_{s}_LowerArm"] = a + out * np.linalg.norm(e - a)
            self.TPOSE[f"Bip_{s}_Hand"] = self.TPOSE[f"Bip_{s}_LowerArm"] + out * np.linalg.norm(h - e)
            self.BEND[f"Bip_{s}_UpperArm"] = turn(out, e - a)
            self.BEND[f"Bip_{s}_LowerArm"] = turn(out, h - e)
            self.BEND[f"Bip_{s}_Hand"] = turn(out, P(x * 0.12, -1, 0.02))
            for f in FINGERS:
                for k in (1, 2, 3):
                    n, up = f"Bip_{s}_{f}{k}", f"Bip_{s}_Hand" if k == 1 else f"Bip_{s}_{f}{k-1}"
                    self.TPOSE[n] = self.TPOSE[f"Bip_{s}_Hand"] + (base.was(n) - base.was(f"Bip_{s}_Hand")) * hand
                    self.BEND[n] = self.BEND[up] @ (about(P(1, 0, 0), thumb if k == 1 else 0.0) @ about(P(0, 0, x), 0.12 if k == 1 else 0.0) if f == "Thumb" else about(P(0, 0, x), -curl))
                    self.POSED[n] = self.POSED[up] + self.BEND[up] @ (self.TPOSE[n] - self.TPOSE[up])
        if splay is not None:
            for s, x in (("L", -1), ("R", 1)):
                hip, knee, ankle, toe = (f"Bip_{s}_{n}" for n in ("UpperLeg", "LowerLeg", "Foot", "ToeBase"))
                for a, c in ((hip, knee), (knee, ankle)):
                    d = posed[c] - posed[a]
                    down = P(0, -math.hypot(d[0], d[1]), d[2])
                    self.TPOSE[c], self.BEND[a] = self.TPOSE[a] + down, turn(down, d)
                self.BEND[ankle] = self.BEND[toe] = about(P(0, 1, 0), -x * splay)
                self.TPOSE[toe] = self.TPOSE[ankle] + posed[toe] - posed[ankle]
                self.POSED[toe] = posed[ankle] + self.BEND[ankle] @ (posed[toe] - posed[ankle])
        self.BONES = list(self.TPOSE)
        for n in self.BONES:
            self.BEND.setdefault(n, np.eye(3))
            self.PARENT[n] = None if n == "Bip_C_Hips" else base.J["nodes"][base.up[base.node["J_" + n]]]["name"][2:]
        self.head = lambda q: posed["Bip_C_Head"] + (np.asarray(q) - base.was("Bip_C_Head")) * head
        for s in "LR":
            n = f"Adj_{s}_FaceEye"
            self.TPOSE[n] = self.POSED[n] = self.head(base.was(n))
            self.BEND[n], self.PARENT[n] = np.eye(3), "Bip_C_Head"
            self.BONES.append(n)
        self.NAMES = list(self.BONES)  # chains are added

    def chain(self, prefix, pts, parent):
        out = []
        for k, p in enumerate(pts):
            n = f"Sec_{prefix}{k}"
            self.NAMES.append(n)
            self.TPOSE[n] = self.POSED[n] = np.asarray(p, float)
            self.BEND[n], self.PARENT[n] = np.eye(3), parent if k == 0 else out[-1]
            out.append(n)
        return out

    def column(self, names, first, d, w=None, k=1.0):
        """Weights down a chain: `d` 0 at `first` (what holds the chain), 1 its first joint free, and on."""
        w = Weights(self, len(d)) if w is None else w
        d = np.clip(d, 0, len(names) - 1e-6)
        j = d.astype(int)
        for q in range(len(names) + 1):
            w.w[:, self.NAMES.index(first if q == 0 else names[q - 1])] += k * (np.where(j == q, 1 - (d - j), 0) + np.where(j + 1 == q, d - j, 0))
        return w


class Weights:
    """Weights while a part is made: any bones, the four strongest in the end."""

    def __init__(self, rig, n):
        self.rig, self.w = rig, np.zeros((n, 320), np.float32)

    def add(self, name, k):
        self.w[:, self.rig.NAMES.index(name)] += k
        return self

    def done(self):
        w = self.w[:, : len(self.rig.NAMES)]
        top = np.argsort(-w, 1)[:, :4]
        ww = np.take_along_axis(w, top, 1)
        ww /= np.maximum(ww.sum(1, keepdims=True), 1e-9)
        return np.where(ww > 0, top, 0), ww


def near(rig, v, bv, bw, k=6, only=None):
    """The body's weights at the nearest points of it."""
    pick = np.arange(len(bv)) if only is None else np.nonzero(only)[0]
    out = Weights(rig, len(v))
    for i in range(0, len(v), 1500):
        d = ((v[i : i + 1500, None] - bv[pick][None]) ** 2).sum(-1)
        ix = np.argpartition(d, k, 1)[:, :k]
        w = 1 / (np.take_along_axis(d, ix, 1) + 1e-6)
        w /= w.sum(1, keepdims=True)
        out.w[i : i + 1500, : bw.shape[1]] = (bw[pick][ix] * w[..., None]).sum(1)
    return out


# ---------------------------------------------------------------- shapes


def normals(v, f):
    n = np.zeros_like(v)
    q = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    for i in range(3):
        np.add.at(n, f[:, i], q)
    # Points in one place share their normal.
    _k, inv = np.unique(np.round(v * 2e4).astype(np.int64), axis=0, return_inverse=True)
    inv = inv.ravel()
    m = np.zeros((inv.max() + 1, 3))
    np.add.at(m, inv, n)
    return unit(m[inv])


def calm(v, f, times):
    """Normals without the small unevenness of the surface: what a painter's two tones want."""
    n = normals(v, f)
    _k, i = np.unique(np.round(v * 2e4).astype(np.int64), axis=0, return_inverse=True)
    i = i.ravel()
    m = np.zeros((i.max() + 1, 3))
    m[i] = n
    e = i[np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])]
    for _ in range(times):
        q = m.copy() * 2
        np.add.at(q, e[:, 0], m[e[:, 1]])
        np.add.at(q, e[:, 1], m[e[:, 0]])
        m = unit(q)
    return m[i]


def ease(v, f, soft, times):
    """Points drawn toward the middle of their neighbours, as strongly as `soft` says for each: creases go, the rest stays."""
    _k, i = np.unique(np.round(v * 2e4).astype(np.int64), axis=0, return_inverse=True)
    i = i.ravel()
    m, k = np.zeros((i.max() + 1, 3)), np.zeros(i.max() + 1)
    m[i], k[i] = v, soft
    e = np.unique(np.sort(i[np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])], 1), axis=0)
    deg = np.bincount(e.ravel(), minlength=len(m))[:, None]
    for _ in range(times):
        q = np.zeros_like(m)
        np.add.at(q, e[:, 0], m[e[:, 1]])
        np.add.at(q, e[:, 1], m[e[:, 0]])
        m = m + (q / np.maximum(deg, 1) - m) * k[:, None] * 0.6
    return m[i]


def swell(v, n, x, r, muscles, unit_):
    """Points pushed out along their normals: `muscles` = [(x, row, half breadth, half height, how far, side)], a soft hill each; side -1: before, 1: behind, 0: all round."""
    h = np.zeros(len(v))
    for cx, cr, bx, br, far, side in muscles:
        k = np.exp(-(((x - cx) / bx) ** 2) - ((r - cr) / br) ** 2)
        h += far * k * (smooth(n[:, 2] * side, 0.0, 0.5) if side else 1)
    return v + n * (h * unit_)[:, None]


def quads(nu, nv, closed=False):
    i, j = np.meshgrid(np.arange(nu if closed else nu - 1), np.arange(nv - 1))
    a, b = j * nu + i, j * nu + (i + 1) % nu
    c, d = a + nu, b + nu
    q = np.stack([a, b, d, c], -1).reshape(-1, 4)
    return np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])


def outward(v, f, centre):
    """Faces turned to look away from `centre` (a point, or one for every face)."""
    q = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    return f[:, ::-1] if (q * (v[f].mean(1) - centre)).sum() < 0 else f


def grid_uv(nu, nv):
    u, v = np.meshgrid(np.linspace(0, 1, nu), np.linspace(0, 1, nv))
    return np.stack([u.ravel(), v.ravel()], 1)


def finer(v, f, extras):
    """Every triangle in four."""
    e = np.sort(np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]), 1)
    u, ei = np.unique(e, axis=0, return_inverse=True)
    ei = ei.ravel().reshape(3, -1).T + len(v)
    mix = lambda x: np.concatenate([x, (x[u[:, 0]] + x[u[:, 1]]) / 2])
    f = np.concatenate([np.stack([f[:, 0], ei[:, 0], ei[:, 2]], 1), np.stack([f[:, 1], ei[:, 1], ei[:, 0]], 1), np.stack([f[:, 2], ei[:, 2], ei[:, 1]], 1), ei])
    return mix(v), f, [mix(x) for x in extras]


def rounder(v, f, most=0.14):
    """Every triangle of `f` in four, the new points on the curve its corners' normals ask for (the edge of a PN triangle), not on the
    straight edge: what was a polygon against the sky is round. Returns points, triangles, and a function that takes other values along."""
    n = normals(v, f)
    e = np.sort(np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]), 1)
    u, ei = np.unique(e, axis=0, return_inverse=True)
    ei = ei.ravel().reshape(3, -1).T + len(v)
    a, b = u.T
    d = v[b] - v[a]
    dot = lambda x, y: (x * y).sum(-1, keepdims=True)
    lift = (dot(d, n[b]) * n[b] - dot(d, n[a]) * n[a]) / 8
    far = np.linalg.norm(lift, axis=1, keepdims=True)
    lift *= np.minimum(1, most * np.linalg.norm(d, axis=1, keepdims=True) / np.maximum(far, 1e-9))
    along = lambda x: np.concatenate([x, (x[..., a, :] + x[..., b, :]) / 2], -2)
    out = along(v)
    out[len(v):] += lift
    f = np.concatenate([np.stack([f[:, 0], ei[:, 0], ei[:, 2]], 1), np.stack([f[:, 1], ei[:, 1], ei[:, 0]], 1), np.stack([f[:, 2], ei[:, 2], ei[:, 1]], 1), ei])
    return out, f, along


def cut_along(v, w, f, g):
    """Points `v` (with `w` going along) and triangles, cut where `g`, a value for every point, passes zero: what is above it stays."""
    g = np.where(np.abs(g) < 1e-4, 1e-4, g)
    on = g > 0
    n = on[f].sum(1)
    mixed = (n == 1) | (n == 2)
    m, lone = f[mixed], n[mixed] == 1
    k = np.argmax(on[m] == lone[:, None], 1)  # the corner that is alone on its side
    a, b, c = (np.take_along_axis(m, ((k + i) % 3)[:, None], 1)[:, 0] for i in range(3))
    e = np.sort(np.concatenate([np.stack([a, b], 1), np.stack([a, c], 1)]), 1)
    u, ix = np.unique(e, axis=0, return_inverse=True)
    ix = ix.ravel() + len(v)
    t = (g[u[:, 0]] / (g[u[:, 0]] - g[u[:, 1]]))[:, None]
    p, q = ix[: len(m)], ix[len(m) :]
    f2 = np.concatenate([f[n == 3], np.stack([a, p, q], 1)[lone], np.stack([p, b, c], 1)[~lone], np.stack([p, c, q], 1)[~lone]])
    mix = lambda x: np.concatenate([x, x[u[:, 0]] * (1 - t) + x[u[:, 1]] * t])
    v, w = mix(v), mix(w)
    used, inv = np.unique(f2, return_inverse=True)
    return v[used], w[used], inv.reshape(-1, 3)


def inside(poly, x, y):
    """How far within a closed outline a point lies (negative: outside)."""
    q = np.array(poly, float)
    r = np.roll(q, -1, 0)
    d, odd = np.full(x.shape, 1e9), np.zeros(x.shape, bool)
    for (ax, ay), (bx, by) in zip(q, r):
        t = np.clip(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / max((bx - ax) ** 2 + (by - ay) ** 2, 1e-9), 0, 1)
        d = np.minimum(d, np.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)))
        odd ^= ((ay > y) != (by > y)) & (x < (bx - ax) * (y - ay) / (by - ay if by != ay else 1e-9) + ax)
    return np.where(odd, d, -d)


def cut_folds(c, x, y, shapes, tone, k=0.9, soft=0.35):
    """Folds as a painter cuts them: a few broad shapes with hard edges that run out in a point, never parallel stripes."""
    return mixed(c, tone, k * smooth(np.max([inside(q, x, y) for q in shapes], 0), -soft, soft))


def forms(c, x, y, shapes, tone, k=0.8, soft=0.5):
    """Flat shade that tells a body's forms: a few shapes with round outlines (Catmull-Rom through their points), never thin lines."""
    for pts in shapes:
        p = np.array(pts, float)
        a, b, d, e = np.roll(p, 1, 0), p, np.roll(p, -1, 0), np.roll(p, -2, 0)
        t = np.linspace(0, 1, 7)[:-1, None, None]
        q = 0.5 * (2 * b + (d - a) * t + (2 * a - 5 * b + 4 * d - e) * t**2 + (3 * b - a - 3 * d + e) * t**3)
        q = q.transpose(1, 0, 2).reshape(-1, 2)
        near_ = (x > q[:, 0].min() - 2) & (x < q[:, 0].max() + 2) & (y > q[:, 1].min() - 2) & (y < q[:, 1].max() + 2)
        on = np.zeros(len(x))
        if near_.any():
            on[near_] = smooth(inside(q, x[near_], y[near_]), -soft, soft)
        c = mixed(c, tone, on * k)
    return c


def relief(x, y, hills, side=0.3):
    """How a light from above falls on rounded forms: (shade, light), each 0..1. No outlines, only sides turned to it or away.
    A hill: middle x, y, half width, half height, how far it stands out, and how square it is (2 round, 4 a plate)."""
    up = np.zeros(len(x))
    for cx, cy, rx, ry, high, p in hills:
        u, v = (x - cx) / rx, (y - cy) / ry
        h = high * np.exp(-(np.abs(u) ** p + np.abs(v) ** p))
        up += -h * p * np.abs(v) ** (p - 1) * np.sign(v) * 10 / ry - side * h * p * np.abs(u) ** (p - 1) * np.abs(np.sign(u)) * 10 / rx
    return np.clip(-up, 0, 1.6) / (1 + np.clip(-up, 0, 1.6)) * 1.6, np.clip(up, 0, 1)


def to_line(pts, x, y):
    """How far a point lies from a line of points."""
    d = np.full(x.shape, 1e9)
    for (ax, ay), (bx, by) in zip(pts[:-1], pts[1:]):
        t = np.clip(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / max((bx - ax) ** 2 + (by - ay) ** 2, 1e-9), 0, 1)
        d = np.minimum(d, np.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)))
    return d


def pen(pts, x, y, w, soft=0.25):
    """A stroke of a pen along a bent line, pointed at both ends: 1 on it, 0 beside it."""
    q = np.array(pts, float)
    if len(q) == 3:
        t = np.linspace(0, 1, 9)[:, None]
        q = (1 - t) ** 2 * q[0] + 2 * t * (1 - t) * (2 * q[1] - (q[0] + q[2]) / 2) + t**2 * q[2]
    n, d = len(q) - 1, np.full(x.shape, 1e9)
    for i, ((ax, ay), (bx, by)) in enumerate(zip(q[:-1], q[1:])):
        t = np.clip(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / max((bx - ax) ** 2 + (by - ay) ** 2, 1e-9), 0, 1)
        u = (i + t) / n
        d = np.minimum(d, np.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)) - w * np.clip(4 * u * (1 - u), 0, 1) ** 0.7)
    return 1 - smooth(d, -soft, soft)


RGB = lambda *h: [np.array([c >> 16 & 255, c >> 8 & 255, c & 255], float) for c in h]
mixed = lambda a, b, k: a + (b - a) * np.asarray(k)[..., None]
line = lambda d, half, soft=0.35: 1 - smooth(np.abs(d), half - soft, half + soft)
wiggle = lambda x, seed: np.sin(x * 1.7 + seed) * 0.6 + np.sin(x * 3.9 + seed * 2.3) * 0.4


# ---------------------------------------------------------------- the base body, fitted


def bare_body(rig, parts):
    """The base body's skin (`parts`: which of its pieces): points, chart, weights by the rig's own bones, triangles."""
    base = rig.base
    mesh, joints = base.mesh("Body")
    prims = [p for p in mesh["primitives"] if "Body_00_SKIN" in base.material(p)]
    a = prims[0]["attributes"]
    v, uv, jn, w = (base.acc(a[k]) for k in ("POSITION", "TEXCOORD_0", "JOINTS_0", "WEIGHTS_0"))
    v, uv = v.astype(float), uv.astype(float)
    names = []
    for n in joints:
        while n not in rig.BONES:
            n = base.J["nodes"][base.up[base.node["J_" + n]]]["name"][2:] if "J_" + n in base.node else "Bip_C_Hips"
        names.append(n)
    w0 = np.zeros((len(v), len(rig.BONES)))
    for k in range(4):
        np.add.at(w0, (np.arange(len(v)), np.array([rig.BONES.index(n) for n in names])[jn[:, k].astype(int)]), w[:, k])
    f = np.concatenate([base.acc(prims[i]["indices"]).reshape(-1, 3).astype(int) for i in parts])
    used, inv = np.unique(f, return_inverse=True)
    return v[used], uv[used], w0[used], inv.reshape(-1, 3)


def into_stance(rig, v, w0, foot=None):
    """The base body bent into the drawing's stance, every limb as long as it is drawn. `foot`: a bare foot's size against the base body's."""
    out = np.zeros_like(v)
    after = dict(Shoulder="UpperArm", UpperArm="LowerArm", LowerArm="Hand", UpperLeg="LowerLeg", LowerLeg="Foot", Hips="Spine", Spine="Chest", Chest="UpperChest", UpperChest="Neck", Neck="Head")
    for i, n in enumerate(rig.BONES):
        k = w0[:, i]
        if not k.any():
            continue
        a, last = rig.base.was(n), n.split("_")[-1]
        m = np.eye(3)
        if last in after:
            c = n.replace(last, after[last])
            d0, d1 = rig.base.was(c) - a, rig.TPOSE[c] - rig.TPOSE[n]
            ax = int(np.argmax(np.abs(d0)))
            m[ax, ax] = abs(d1[ax] / d0[ax])
        elif any(q in n for q in ("Hand", *ARM[2:])):
            m = m * rig.hand
        elif foot and last in ("Foot", "ToeBase"):
            m = m * foot
        out += k[:, None] * (rig.POSED[n] + (v - a) @ (rig.BEND[n] @ m).T)
    return out


def extent(mask, x, rr, lo, hi, step=5.5):
    """Row by row, from where to where a part reaches: (row, least, most)."""
    o = []
    for q in np.arange(lo, hi, step):
        m = mask & (np.abs(rr - q) < step * 1.1)
        o.append([q, x[m].min(), x[m].max()] if m.sum() > 6 else [q, np.nan, np.nan])
    o = np.array(o)
    for i in (1, 2):
        g = np.isfinite(o[:, i])
        o[:, i] = np.interp(o[:, 0], o[g, 0], o[g, i])
        o[:, i] = np.convolve(np.pad(o[:, i], 1, "edge"), [0.25, 0.5, 0.25], "valid")
    return o


# ---------------------------------------------------------------- the drawings


def grow(m, r):
    for ax in (0, 1):
        n = m.shape[ax]
        c = np.concatenate([np.zeros_like(np.take(m, [0], ax), np.int32), np.cumsum(m, ax, dtype=np.int32)], ax)
        i = np.arange(n)
        m = np.take(c, np.minimum(i + r + 1, n), ax) > np.take(c, np.maximum(i - r, 0), ax)
    return m


shrink = lambda m, r: ~grow(~m, r)


def spread(rgb, m):
    """Colour where the mask is false, from the nearest colours there are (a pyramid)."""
    n = rgb.shape[2]
    c, w = (rgb * m[..., None]).astype(np.float32), m.astype(np.float32)
    levels = [(c, w)]
    while min(levels[-1][1].shape) > 2:
        c, w = levels[-1]
        h, k = (w.shape[0] + 1) // 2, (w.shape[1] + 1) // 2
        cc, ww = np.zeros((h, k, n), np.float32), np.zeros((h, k), np.float32)
        for i in (0, 1):
            for j in (0, 1):
                a = w[i::2, j::2]
                ww[: a.shape[0], : a.shape[1]] += a
                cc[: a.shape[0], : a.shape[1]] += c[i::2, j::2]
        k_ = np.maximum(ww, 1e-6)
        levels.append((cc / k_[..., None] * np.minimum(ww, 1)[..., None], np.minimum(ww, 1)))
    c, w = levels[-1]
    c = c / np.maximum(w, 1e-6)[..., None]
    for cc, ww in levels[-2::-1]:
        up = np.asarray([np.asarray(Image.fromarray(c[..., i]).resize((ww.shape[1], ww.shape[0]), Image.BILINEAR)) for i in range(n)]).transpose(1, 2, 0)
        c = cc + up * (1 - ww)[..., None]
    return c


def blur(a, r):
    if a.ndim == 3:
        return np.stack([blur(a[..., i], r) for i in range(a.shape[2])], -1)
    return _blur(a.astype(np.float32), r)


def _blur(a, r):
    n = max(int(r * 3), 1)
    k = np.exp(-0.5 * (np.arange(-n, n + 1) / r) ** 2)
    k /= k.sum()
    for ax in (0, 1):
        q = np.pad(a, [(n, n) if i == ax else (0, 0) for i in (0, 1)], "edge")
        a = sum(np.take(q, np.arange(a.shape[ax]) + i, ax) * k[i] for i in range(2 * n + 1))
    return a


def sample(img, x, y):
    """A picture between its pixels, by cubics: no steps when it is enlarged."""
    one = img.ndim == 2
    im = img[..., None] if one else img
    h, w = im.shape[:2]
    x, y = np.clip(x - 0.5, 0, w - 1.001), np.clip(y - 0.5, 0, h - 1.001)
    i, j = np.floor(x).astype(int), np.floor(y).astype(int)
    u, v = x - i, y - j
    # B-splines: smooth, and a little soft.
    ker = lambda t: ((1 - t) ** 3 / 6, (3 * t**3 - 6 * t**2 + 4) / 6, (-3 * t**3 + 3 * t**2 + 3 * t + 1) / 6, t**3 / 6)
    ku, kv = ker(u), ker(v)
    out = 0
    for a in range(4):
        for b in range(4):
            out = out + im[np.clip(j + b - 1, 0, h - 1), np.clip(i + a - 1, 0, w - 1)] * (ku[a] * kv[b])[..., None]
    return out[..., 0] if one else out


# ---------------------------------------------------------------- parts, their charts, the file


# DOLL=1 with --base: the body as one smooth figure like a jointed doll's, nothing worn, no intimate detail: a working model to judge
# proportions by and to lay outfits over (#262). Never packed for the game.
DOLL = "DOLL" in os.environ
DOLL_TONE = np.array([236.0, 214, 203])


class Model:
    def __init__(self, rig, size=4096, lift=1.0):
        """`lift`: how much of the film curve's toe is made good."""
        self.lift = lift
        self.rig, self.size, self.parts, self.charts = rig, size, [], {}
        self.doll, self.forms = set(), None

    def put(self, name, v, f, uv, chart, w, material="cloth", n=None, morph=None, extra=None, keep=False):
        """`uv` 0..1 on the chart; `extra`: more values a point carries for the paint; `keep`: the packer leaves its shape alone."""
        if DOLL and material in ("skin", "cloth", "pale", "liner", "gold", "nail") and not name.startswith(("face", "ear", "band", "tie", "ring")):
            material = "plain" if material == "liner" else "skin"  # plain: skin without ink, where surfaces fold in
            self.doll.add(chart)
        self.parts.append(dict(name=name, v=v, f=f, uv=uv, chart=chart, w=w, material=material, n=normals(v, f) if n is None else n, morph=morph, extra=extra or {}, keep=keep))

    def chart(self, name, w, h, paint, at=None):
        """`paint(q)`: colours (n, 3 or 4) for points with q.p, q.n, q.uv and what else the part carries. The first part put on a chart is the one painted."""
        self.charts[name] = dict(w=w, h=h, paint=paint, at=at)

    def pack(self):
        free = [(0, 0, self.size, self.size)]

        def take(x, y, w, h):
            nonlocal free
            out = []
            for a, b, c, d in free:
                if x >= a + c or x + w <= a or y >= b + d or y + h <= b:
                    out.append((a, b, c, d))
                    continue
                out += [r for r in ((a, b, x - a, d), (x + w, b, a + c - x - w, d), (a, b, c, y - b), (a, y + h, c, b + d - y - h)) if r[2] > 8 and r[3] > 8]
            free = [r for i, r in enumerate(out) if not any(i != j and r[0] >= q[0] and r[1] >= q[1] and r[0] + r[2] <= q[0] + q[2] and r[1] + r[3] <= q[1] + q[3] and (r != q or i > j) for j, q in enumerate(out))]

        for c in sorted(self.charts.values(), key=lambda c: (c["at"] is None, -max(c["w"], c["h"]))):
            if c["at"] is None:
                fit = [r for r in free if r[2] >= c["w"] + 8 and r[3] >= c["h"] + 8]
                assert fit, ("no room", c["w"], c["h"], free)
                r = min(fit, key=lambda r: min(r[2] - c["w"], r[3] - c["h"]))
                c["at"] = (r[0] + 4, r[1] + 4)
            take(c["at"][0] - 4, c["at"][1] - 4, c["w"] + 8, c["h"] + 8)

    def dolled(self, q):
        """The soft forms drawn on the skin (`forms`: colour against plain skin), over one even tone."""
        if self.forms is None:
            return np.repeat(DOLL_TONE[None], len(q.p), 0)
        if not hasattr(q, "arm"):
            q.arm = np.full(len(q.p), -1.0)
        return DOLL_TONE * np.clip(self.forms(q)[:, :3], 0.5, 1.02)

    def _bake(self, name):
        c = self.charts[name]
        done = np.zeros((c["h"], c["w"]), bool)
        img = np.zeros((c["h"], c["w"], 4), np.float32)
        for p in [p for p in self.parts if p["chart"] == name]:
            ids = Image.new("I", (c["w"], c["h"]), 0)
            d = ImageDraw.Draw(ids)
            q = p["uv"] * (c["w"], c["h"])
            for i, t in enumerate(q[p["f"]].reshape(-1, 6).tolist()):
                d.polygon(t, fill=i + 1, outline=i + 1)
            ids = np.asarray(ids)
            ys, xs = np.nonzero((ids > 0) & ~done)
            if not len(ys):
                continue
            f = p["f"][ids[ys, xs] - 1]
            a, b, e = (q[f[:, i]] for i in range(3))
            pt = np.stack([xs + 0.5, ys + 0.5], 1)
            den = (b[:, 0] - a[:, 0]) * (e[:, 1] - a[:, 1]) - (e[:, 0] - a[:, 0]) * (b[:, 1] - a[:, 1])
            den = np.where(np.abs(den) < 1e-9, 1e-9, den)
            k1 = ((pt[:, 0] - a[:, 0]) * (e[:, 1] - a[:, 1]) - (e[:, 0] - a[:, 0]) * (pt[:, 1] - a[:, 1])) / den
            k2 = ((b[:, 0] - a[:, 0]) * (pt[:, 1] - a[:, 1]) - (pt[:, 0] - a[:, 0]) * (b[:, 1] - a[:, 1])) / den
            k = np.clip(np.stack([1 - k1 - k2, k1, k2], 1), -0.5, 1.5)
            k /= k.sum(1, keepdims=True)
            mix = lambda x: (x[f] * (k[..., None] if x.ndim == 2 else k)).sum(1)
            pt = type("Points", (), dict(p=mix(p["v"]), n=unit(mix(p["n"])), uv=mix(p["uv"]), **{n: mix(np.asarray(x, float)) for n, x in p["extra"].items()}))
            for i in range(0, 1 if len(xs) < 400000 else len(xs), 400000):  # in pieces: less memory
                cut = pt if len(xs) < 400000 else type("Points", (), {n: x[i : i + 400000] for n, x in vars(pt).items() if isinstance(x, np.ndarray)})
                at_ = slice(i, i + 400000) if len(xs) >= 400000 else slice(None)
                rgb = self.dolled(cut) if name in self.doll else c["paint"](cut)
                img[ys[at_], xs[at_], :3] = rgb[:, :3]
                img[ys[at_], xs[at_], 3] = rgb[:, 3] if rgb.shape[1] == 4 else 255
            bad = ~np.isfinite(img[ys, xs]).all(1)
            img[ys[bad], xs[bad]] = 0
            done[ys, xs] = ~bad
        return np.clip(np.where(done[..., None], img, spread(img, done)), 0, 255).astype(np.uint8)

    def bake(self):
        """Every chart painted, a few at a time side by side."""
        global _MODEL
        self.pack()
        _MODEL = self
        sheet = np.zeros((self.size, self.size, 4), np.uint8)
        names = sorted(self.charts, key=lambda n: -self.charts[n]["w"] * self.charts[n]["h"])
        with multiprocessing.get_context("fork").Pool(5) as pool:
            for name, img in zip(names, pool.imap(_paint, names)):
                x, y = self.charts[name]["at"]
                if self.keyed(name):
                    img = self.toned(name, img)
                # Its edge runs on into the margin: no dark seam where two ends of a chart meet.
                sheet[y - 4 : y + img.shape[0] + 4, x - 4 : x + img.shape[1] + 4] = np.pad(img, ((4, 4), (4, 4), (0, 0)), "edge")
        return sheet

    keys = None  # (materials, ramp of the hair, ramp of its underside): bake these as tones, and the game gives them their colour (src/visuals/vrm/hair.ts)

    def keyed(self, name):
        return self.keys and (name == "brow" or any(p["chart"] == name and p["material"] in self.keys[0] for p in self.parts))

    def toned(self, name, img):
        """Hair as tones: how light each point is on the way from ink (0) to gloss (1); its underside and the brows in magenta."""
        c, far, at_ = img[..., :3].reshape(-1, 3).astype(np.float32), [], []
        for ramp in self.keys[1:] if name != "brow" else self.keys[1:2]:
            t, q = np.array([k for k, _ in ramp], np.float32), np.array([x for _, x in ramp], np.float32)
            best, tone = np.full(len(c), 1e9, np.float32), np.zeros(len(c), np.float32)
            for i in range(len(t) - 1):
                e = q[i + 1] - q[i]
                k = np.clip((c - q[i]) @ e / max(float(e @ e), 1e-6), 0, 1)
                d = np.linalg.norm(c - q[i] - k[:, None] * e, axis=1)
                tone, best = np.where(d < best, t[i] + k * (t[i + 1] - t[i]), tone), np.minimum(best, d)
            far.append(best); at_.append(tone)
        if name == "brow":
            under, tone = np.ones(len(c), np.float32), np.interp(c.mean(1), [c.mean(1).min(), max(c.mean(1).max(), c.mean(1).min() + 1)], [0.35, 0.7])
            if np.ptp(c.mean(1)) < 4:
                tone[:] = 0.7
        else:
            under = smooth(far[0] / np.maximum(far[0] + far[1], 1e-6), 0.35, 0.65)
            tone = at_[0] * (1 - under) + at_[1] * under
        v = (0.1 + 0.9 * tone) * 255
        out = img.copy()
        out[..., :3] = np.clip(np.stack([v, v * (1 - under), v], 1) + 0.5, 0, 255).reshape(*img.shape[:2], 3)
        return out

    def toe(self, rgb):
        # The game's film curve (Khronos neutral) takes the least of the three channels down, so darks turn garish: the paint
        # is given what the curve will take, and a colour comes out as it was mixed.
        c = rgb / np.float32(255)
        c = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
        low = c.min(-1, keepdims=True)
        c = c + (np.where(low < 0.04, np.sqrt(low / 6.25), low + 0.04) - low) * self.lift
        c = np.clip(c, 0, 1)
        out = (np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055) * 255 + 0.5).astype(np.uint8)
        for name, q in self.charts.items():
            if self.keyed(name):  # tones, not colours
                (x, y), w, h = q["at"], q["w"], q["h"]
                out[y - 4 : y + h + 4, x - 4 : x + w + 4] = rgb[y - 4 : y + h + 4, x - 4 : x + w + 4]
        return out

    def recolour(self):
        return self.toe(self.bake()[..., :3])

    def belongs(self, p):
        """The face with its ears changes with the race, the hair with style and race, all the rest with the clothes."""
        if p["material"] in ("hair", "under") or re.match(r"(tie|band|skull|nape|pin)$", p["name"]):
            return "hair"
        return "face" if re.match(r"(face|white|iris|mouth|spark|lash|brow|jaw|jawink|lobe|gap|ear)(-?\d.*)?$", p["name"]) else "body"

    def only(self, part):
        """Leave the other parts out, with their charts and the chains nothing hangs from, on the smallest sheet that holds the rest."""
        rig = self.rig
        self.parts = [p for p in self.parts if self.belongs(p) == part]
        on = {p["chart"] for p in self.parts}
        self.charts = {k: c for k, c in self.charts.items() if k in on}

        def top(n):
            while rig.PARENT[n] and rig.PARENT[n].startswith("Sec_"):
                n = rig.PARENT[n]
            return n

        was = list(rig.NAMES)
        used = {top(was[i]) for p in self.parts for i in np.unique(p["w"][0][p["w"][1] > 0]) if was[i].startswith("Sec_")}
        rig.NAMES[:] = [n for n in was if not n.startswith("Sec_") or top(n) in used]
        to = np.array([rig.NAMES.index(n) if n in rig.NAMES else 0 for n in was])
        for p in self.parts:
            p["w"] = (to[p["w"][0]], p["w"][1])
        for self.size in (1024, 1536, 2048, 2560, 3072, 3584, 4096):
            for c in self.charts.values():
                c["at"] = None
            try:
                self.pack()
                break
            except AssertionError:
                pass

    def write(self, out, title, materials, springs, colliders):
        """`materials`: key → name, shade, blend (None, 'cut', 'blend'), outline. `springs`: prefix → stiffness, gravity, drag, radius, collider groups."""
        rig, base = self.rig, self.rig.base
        if PART:
            self.only(PART)
        sheet = self.bake()
        order = list(rig.NAMES)
        A = np.stack([rig.BEND[n] for n in order])
        t = np.stack([rig.POSED[n] - rig.BEND[n] @ rig.TPOSE[n] for n in order])
        groups = {}
        for p in self.parts:
            ids, ww = p["w"]
            M, T = (A[ids] * ww[..., None, None]).sum(1), (t[ids] * ww[..., None]).sum(1)
            inv = np.linalg.inv(M)
            c = self.charts[p["chart"]]
            used, ix = np.unique(p["f"], return_inverse=True)
            g = groups.setdefault(p["material"], dict(v=[], n=[], uv=[], j=[], w=[], f=[], m=[], base=0, keep=[]))
            g["v"].append(np.einsum("nij,nj->ni", inv, p["v"] - T)[used])
            g["n"].append(unit(np.einsum("nij,nj->ni", inv, p["n"]))[used])
            g["uv"].append((p["uv"][used] * (c["w"], c["h"]) + c["at"]) / self.size)
            g["j"].append(ids[used]); g["w"].append(ww[used])
            g["f"].append(ix.reshape(-1, 3) + g["base"])
            g["m"].append(p["morph"][:, used] if p["morph"] is not None else None)
            if p["keep"]:  # True: every triangle stays; a number: so many stay, whatever else is given up
                g["keep"].append([g["base"], g["base"] + len(used), *([] if p["keep"] is True else [int(p["keep"])])])
            g["base"] += len(used)
        nodes = [dict(name="Root", children=[1])]
        index = {n: i + 1 for i, n in enumerate(order)}
        for n in order:
            up = rig.PARENT[n]
            nodes.append(dict(name="J_" + n, translation=[float(x) for x in rig.TPOSE[n] - (rig.TPOSE[up] if up else 0)]))
        for n in order:
            if rig.PARENT[n]:
                nodes[index[rig.PARENT[n]]].setdefault("children", []).append(index[n])
        blobs, views, accs = [], [], []

        def blob(raw, **k):
            views.append(dict(buffer=0, byteOffset=sum(map(len, blobs)), byteLength=len(raw), **k))
            blobs.append(raw + b"\0" * (-len(raw) % 4))
            return len(views) - 1

        def add(a, kind, comp, target=None, bounds=False):
            d = dict(bufferView=blob(a.tobytes(), **({"target": target} if target else {})), componentType=comp, count=len(a), type=kind)
            if bounds:
                d["min"], d["max"] = [float(x) for x in a.min(0)], [float(x) for x in a.max(0)]
            accs.append(d)
            return len(accs) - 1

        keys = list(materials)

        def prim(k):
            g = groups[k]
            c = lambda n, ty: np.concatenate(g[n]).astype(ty)
            d = dict(attributes=dict(POSITION=add(c("v", np.float32), "VEC3", 5126, 34962, True), NORMAL=add(c("n", np.float32), "VEC3", 5126, 34962), TEXCOORD_0=add(c("uv", np.float32), "VEC2", 5126, 34962), JOINTS_0=add(c("j", np.uint16), "VEC4", 5123, 34962), WEIGHTS_0=add(c("w", np.float32), "VEC4", 5126, 34962)), indices=add(c("f", np.uint32).reshape(-1, 1), "SCALAR", 5125, 34963), material=keys.index(k))
            if g["keep"]:
                d["extras"] = dict(keep=g["keep"])
            if g["m"][0] is not None:
                d["targets"] = [dict(POSITION=add(q, "VEC3", 5126, 34962, True)) for q in np.concatenate(g["m"], 1).astype(np.float32)]
            print(k, g["base"], "points", sum(map(len, g["f"])), "triangles")
            return d

        faces = [k for k in keys if k in groups and groups[k]["m"][0] is not None]
        meshes = [dict(name="Face", primitives=[prim(k) for k in faces]), dict(name="Body", primitives=[prim(k) for k in keys if k in groups and k not in faces])]
        ibm = np.tile(np.eye(4, dtype=np.float32), (len(order), 1, 1))
        for i, n in enumerate(order):
            ibm[i, 3, :3] = -rig.TPOSE[n]
        skin = dict(inverseBindMatrices=add(ibm.reshape(-1, 16), "MAT4", 5126), joints=[index[n] for n in order], skeleton=1)
        nodes += [dict(name="Face", mesh=0, skin=0), dict(name="Body", mesh=1, skin=0), dict(name="secondary")]
        sheet[..., :3] = self.toe(sheet[..., :3])
        buf = io.BytesIO()
        Image.fromarray(sheet, "RGBA").save(buf, "PNG", compress_level=1)
        picture = blob(buf.getvalue())
        V = base.J["extensions"]["VRM"]
        find = lambda i: index[base.J["nodes"][i]["name"][2:]]
        props = []
        for k in keys:
            m = materials[k]
            q = json.loads(json.dumps(V["materialProperties"][0]))
            blend, cut = m.get("blend") == "blend", m.get("blend") == "cut"
            q["name"] = m["name"]
            q["floatProperties"] |= {"_BlendMode": 2 if blend else 1 if cut else 0, "_SrcBlend": 5 if blend else 1, "_DstBlend": 10 if blend else 0, "_ZWrite": 0 if blend else 1, "_Cutoff": 0.5, "_OutlineWidthMode": 1 if m.get("outline") else 0, "_OutlineWidth": 0.12, "_CullMode": 2}
            q["vectorProperties"] = {"_Color": [1, 1, 1, 1], "_ShadeColor": [*m.get("shade", (1, 1, 1)), 1], "_MainTex": [0, 0, 1, 1], "_ShadeTexture": [0, 0, 1, 1], "_EmissionColor": [0, 0, 0, 0], "_OutlineColor": [0.06, 0.05, 0.09, 1]}
            q["textureProperties"] = {"_MainTex": 0, "_ShadeTexture": 0}
            q["keywordMap"] = {"_ALPHABLEND_ON": True} if blend else {"_ALPHATEST_ON": True} if cut else {}
            q["tagMap"] = {"RenderType": "Transparent" if blend else "TransparentCutout" if cut else "Opaque"}
            q["renderQueue"] = 3000 if blend else 2450 if cut else 2000
            props.append(q)
        shapes = json.loads(json.dumps(V["blendShapeMaster"]))
        for g in shapes["blendShapeGroups"]:
            g["materialValues"] = []
            g["binds"] = [dict(b, mesh=0) for b in g["binds"]]
        groups_ = [dict(node=index[n], colliders=[dict(offset=dict(x=float(p[0]), y=float(p[1]), z=float(-p[2])), radius=r) for p in pts]) for n, pts, r in colliders]
        roots = lambda pre: [index[n] for n in order if n.startswith("Sec_" + pre) and not rig.PARENT[n].startswith("Sec_" + pre)]
        bones = [dict(comment=n, stiffiness=st, gravityPower=gr, gravityDir=dict(x=0, y=-1, z=0), dragForce=dr, center=-1, hitRadius=r, bones=roots(n), colliderGroups=on) for n, (st, gr, dr, r, on) in springs.items() if not PART or roots(n)]
        vrm = dict(exporterVersion="aurelith kit.py", specVersion="0.0", meta=dict(V["meta"], title=title, texture=-1),
            humanoid=dict(V["humanoid"], humanBones=[dict(b, node=find(b["node"])) for b in V["humanoid"]["humanBones"] if base.J["nodes"][b["node"]]["name"][2:] in index]),
            firstPerson=dict(V["firstPerson"], firstPersonBone=index["Bip_C_Head"], meshAnnotations=[]), blendShapeMaster=shapes, materialProperties=props, secondaryAnimation=dict(boneGroups=bones, colliderGroups=groups_))
        doc = dict(asset=dict(version="2.0", generator="aurelith kit.py"), extensionsUsed=["KHR_materials_unlit", "VRM"], scene=0, scenes=[dict(nodes=[0, len(nodes) - 3, len(nodes) - 2, len(nodes) - 1])], nodes=nodes, meshes=meshes, skins=[skin],
            materials=[dict(name=materials[k]["name"], pbrMetallicRoughness=dict(baseColorTexture=dict(index=0), metallicFactor=0, roughnessFactor=0.9), extensions=dict(KHR_materials_unlit={}), **({"alphaMode": "BLEND"} if materials[k].get("blend") == "blend" else {})) for k in keys],
            textures=[dict(source=0, sampler=0)], samplers=[dict(magFilter=9729, minFilter=9987, wrapS=33071, wrapT=33071)], images=[dict(name="sheet", mimeType="image/png", bufferView=picture)],
            accessors=accs, bufferViews=views, buffers=[dict(byteLength=sum(map(len, blobs)))], extensions=dict(VRM=vrm))
        if not faces:  # hair or clothes alone: no face, nothing to express
            doc["meshes"], doc["nodes"][len(nodes) - 3] = meshes[1:], dict(name="Faceless")
            nodes[len(nodes) - 2]["mesh"] = 0
            shapes["blendShapeGroups"] = []
        js = json.dumps(doc).encode()
        js += b" " * (-len(js) % 4)
        data = b"".join(blobs)
        with open(out, "wb") as o:
            o.write(struct.pack("<III", 0x46546C67, 2, 28 + len(js) + len(data)) + struct.pack("<II", len(js), 0x4E4F534A) + js + struct.pack("<II", len(data), 0x004E4942) + data)
        # The turns that put her into the drawing's stance, for pictures beside it (scripts/sheet-look.ts).
        pure = lambda n: rig.BEND[n] / np.cbrt(np.linalg.det(rig.BEND[n]))  # a bone may also grow or shrink what hangs on it
        local = lambda n: (pure(rig.PARENT[n]).T if rig.PARENT[n] else np.eye(3)) @ pure(n)
        with open(out + ".pose.json", "w") as o:
            json.dump({n: local(n).T.ravel().round(6).tolist() for n in order if not np.allclose(local(n), np.eye(3))}, o)
        print("joints", len(order), "file", (len(js) + len(data)) // 1024, "KB")
        return sheet


_MODEL = None


def _paint(name):
    return _MODEL._bake(name)


def tress(XYZ, pts, out, nu=12, nv=44):
    """One lock of hair along any way: `pts` = [(off, row, z, half breadth, half depth)] from its root to its tip, `out` = the point it turns its back on (off, row, z).
    Points, triangles, chart (round it, down it), and how far down each point lies, 0 to 1."""
    q = np.array(pts, float)
    p = XYZ(*q[:, :3].T)
    s_ = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
    t = np.linspace(0, 1, nv)
    c = curve(np.concatenate([s_[:, None], p, q[:, 3:5]], 1), t * s_[-1])
    unit_ = abs(float(XYZ(1.0, 0.0, 0.0)[0] - XYZ(0.0, 0.0, 0.0)[0]))
    p, w, h = c[:, :3], np.maximum(c[:, 3], 0.2) * unit_, np.maximum(c[:, 4], 0.2) * unit_
    T = unit(np.gradient(p, axis=0))
    o = unit(p - XYZ(*out))
    N = unit(o - T * (o * T).sum(1, keepdims=True))
    B = np.cross(T, N)
    b = np.linspace(0, math.tau, nu + 1)
    # Broad and flat, its back a little higher than its belly.
    rise = np.where(np.cos(b) > 0, 1.0, 0.6) * np.cos(b) * (1 - 0.25 * np.sin(b) ** 2)
    v = (p[:, None] + B[:, None] * (w[:, None] * np.sin(b))[..., None] + N[:, None] * (h[:, None] * rise)[..., None]).reshape(-1, 3)
    f = quads(nu + 1, nv)
    return v, outward(v, f, np.repeat(p, nu + 1, 0)[f].mean(1)), grid_uv(nu + 1, nv), np.repeat(t, nu + 1)


# ---------------------------------------------------------------- ears, for every head


def rounded(pts, closed=False):
    """A bent line without its corners."""
    q = np.array(pts, float)
    for _ in range(3):
        a, b = (q, np.roll(q, -1, 0)) if closed else (q[:-1], q[1:])
        m = np.stack([a * 0.75 + b * 0.25, a * 0.25 + b * 0.75], 1).reshape(-1, 2)
        q = m if closed else np.concatenate([q[:1], m, q[-1:]])
    return q


e4 = lambda *q: np.array([(604.1 + (x - 860) / 13.63, 87.5 + y / 13.63) for x, y in q])
EAR_TOP = [[625, 93.7], [629, 90.2], [635, 88], [651, 86.8], [672, 84]]
EAR_LOW = [[625, 117.5], [629, 118.7], [633, 118.4], [640, 114], [651, 106.8], [662, 96.6], [672, 84.6]]
HOLLOW = e4((1205, 335), (1232, 285), (1247, 245), (1238, 205), (1234, 170), (1262, 140), (1330, 112), (1450, 72), (1560, 36), (1690, -14), (1640, 60), (1560, 135), (1480, 205), (1400, 262), (1320, 295), (1250, 315))
SHELL_IN = e4((1205, 335), (1232, 285), (1247, 245), (1238, 205), (1234, 170), (1262, 142), (1310, 140), (1342, 170), (1345, 215), (1322, 255), (1290, 285), (1250, 312))
RIDGE = e4((1330, 118), (1395, 200), (1318, 292))
EAR_LINE = [[0, 42, 622, 107], [0.11, 47, 627, 106.4], [0.25, 54, 634, 103.8], [0.45, 64, 644, 99.6], [0.65, 74, 654, 95.6], [0.85, 85, 664, 91.4], [1, 94, 672, 88.4]]


def elf_ears(rig, put, chart, XYZ, SKIN, SKIN_LOW, OUTLINE, mid=EAR_LINE, big=1.0):
    """Long ears, a blade each, carved and drawn as Seraphine's sheet 04 has them. `mid`: along the ear, (off, z, row) of its middle in the character's own pixels."""
    T = np.linspace(0, 1, 48)
    s_ = np.linspace(-1, 1, 37)
    mid = curve(mid, T)
    high = curve([[0, 13.6], [0.11, 14.2], [0.25, 13], [0.45, 9.9], [0.65, 6.9], [0.85, 3.5], [1, 0.35]], T)[:, 0]

    def own(q):
        """A point of the drawn ear on this one: px along it, px across it."""
        t = np.clip((q[:, 0] - 625) / 47, 0, 1)
        a, b = np.interp(q[:, 0], *np.array(EAR_TOP).T), np.interp(q[:, 0], *np.array(EAR_LOW).T)
        return np.stack([t * 56, (q[:, 1] - (a + b) / 2) / ((b - a) / 2) * np.interp(t, T, high)], 1)

    hollow, shell, ridge = own(HOLLOW), own(SHELL_IN), own(RIDGE)

    def relief(x, y):
        """How deep it is carved, px."""
        d = 1.6 * smooth(inside(hollow, x, y), 0.2, 3.2) + 1.8 * smooth(inside(shell, x, y), 0.2, 3.4)
        return d - 1.3 * pen(ridge, x, y, 1.5, 0.8)

    def blade(sg, back):
        U, V = np.meshgrid(s_, T)
        h = high[:, None]
        cup = (np.abs(U) ** 2.2) * h * 0.34 * (1 - 0.5 * V) - 0.12 * h
        flat = np.where(back, cup - (1 - np.abs(U) ** 4) * np.minimum(h * 0.3 + 2.4 * (1 - V), 5) - 0.5, cup)
        deep = flat if back else flat - relief(V * 56, U * h) * np.minimum(h / 9, 1) * (1 - np.abs(U) ** 6)
        make = lambda d: XYZ(sg * (mid[:, 0, None] + d * 0.66), mid[:, 2, None] + U * h * big, mid[:, 1, None] - d * 0.75).reshape(-1, 3)
        v, f = make(deep), quads(len(s_), len(T))
        f = outward(v, f, v[f].mean(1) + (P(-sg * -0.66, 0, 0.75) if not back else P(sg * -0.66, 0, -0.75)))
        return v, f, make(flat)

    def paint(q):
        s, t = q.uv[:, 1] * 2 - 1, q.uv[:, 0]
        h = np.interp(t, T, high)
        x, y = t * 56, s * h
        rose, warm, deep, core, ink = RGB(0xF9C3BE, 0xF5AEAD, 0xEE9A9C, 0xE3868B, 0x8E3F43)
        c = mixed(SKIN, SKIN_LOW, 0.45 * smooth(s, 0.35, 0.95))
        c = mixed(c, RGB(0xFFFBF8)[0], 0.8 * pen([(9, -h[0] * 0 - 10.2), (22, -9.0), (40, -4.2)], x, y, 0.8, 0.5))  # light on the rolled rim
        a = inside(hollow, x, y)
        on = smooth(a, -0.15, 0.2)
        k = mixed(rose, warm, smooth(-y + 0.05 * x, -1.0, 1.4))
        # Under the rim it is dark, in a wedge that runs out toward the tip.
        top = -y - np.interp(x, hollow[4:10, 0], -hollow[4:10, 1])
        k = mixed(k, deep, smooth(top, -3.4 * (1 - x / 62), -3.4 * (1 - x / 62) + 0.7) * smooth(x, 8, 12))
        k = mixed(k, RGB(0xFBD3CD)[0], pen(ridge, x, y, 1.5, 0.35) * 0.95)
        k = mixed(k, RGB(0xFBD3CD)[0], pen([(18, 2.2), (30, 1.6), (44, -0.6)], x, y, 0.7, 0.4) * 0.6)
        b = inside(shell, x, y)
        k = mixed(k, deep, smooth(b, 0, 0.35))
        k = mixed(k, core, smooth(b, 0.9, 1.4) * smooth(y - 0.4 * x, 2, -3))
        c = mixed(c, k, on)
        # The pen follows the hollow round the shell and out under the rim.
        near_ = to_line(hollow[:10], x, y)
        c = mixed(c, ink, (1 - smooth(near_, 0.12 + 0.12 * (x < 14), 0.42)) * (0.85 - 0.6 * smooth(x, 12, 36)))
        d = np.minimum((1 - np.abs(s)) * h, (1 - t) * 40)
        return mixed(c, OUTLINE, 1 - smooth(d, 0.16, 0.42))

    chart("ear", 900, 380, paint)
    chart("earback", 64, 64, lambda q: mixed(SKIN, SKIN_LOW, 0.3 + 0 * q.uv[:, 0]))
    for sg in (1, -1):
        for back in (False, True):
            v, f, flat = blade(sg, back)
            f = f if ((np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]) @ P(-sg * 0.66, 0, -0.75)).sum() > 0) != back else f[:, ::-1]
            # Its light is the smooth blade's: what is carved is drawn.
            put(f"ear{sg}{back}", v, f, grid_uv(len(s_), len(T))[:, ::-1], "earback" if back else "ear", Weights(rig, len(v)).add("Bip_C_Head", 1.0).done(), "skin", n=normals(flat, f))


_side = lambda *q: [(546 + (x - 948) / 2.8, 166 + (y - 483) / 2.76) for x, y in q]
ROUND_HOLLOW = _side((1130, 336), (1134, 322), (1141, 311), (1149, 306), (1157, 314), (1160, 330), (1157, 346), (1149, 360), (1138, 364), (1128, 372), (1127, 360), (1135, 348), (1132, 340))
ROUND_LINES = [_side((1132, 328), (1139, 314), (1147, 307), (1155, 312), (1159, 326)), _side((1131, 331), (1143, 331), (1150, 341), (1150, 354), (1141, 361), (1129, 363), (1125, 371)), _side((1133, 334), (1137, 341), (1134, 350), (1127, 360))]

ROUND_HOLLOW, ROUND_LINES = rounded(ROUND_HOLLOW, True), [rounded(l) for l in ROUND_LINES]


def round_ear(SKIN, SKIN_LOW, ROSE):
    """A human ear's drawing: colours for (row, z) in Elian's pixels, where it lies at z 600 to 625, rows 99 to 131."""
    def paint(r, z):
        c = mixed(np.repeat(SKIN[None], len(r), 0), SKIN_LOW, 0.4 * smooth(r, 126, 131))
        c = mixed(c, ROSE, 0.9 * smooth(inside(ROUND_HOLLOW, z, r), -0.25, 0.25))
        for l in ROUND_LINES:
            c = mixed(c, RGB(0x5A2A2A)[0], pen(l, z, r, 0.34, 0.22) * 0.95)
        return c
    return paint
