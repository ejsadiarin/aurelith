"""What the bosses' bodies share (#152, #161): bones that rest unturned, parts with
weights, tapering tubes, and one raw GLB out. Metres, z up, facing -y (its
right is -x). A body sets `KIND` (UV.x: what a surface is) and names its bones,
then `put`s its parts and `write`s.
"""
import json
import math
import os
import struct
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "..", "world")]
import numpy as np

import stone
from kit import fbm

KIND = {}

# ------------------------------------------------------------------ bones

BONES = {}


def bone(name, parent, at, end=None, r=0.4):
    BONES[name] = dict(parent=parent, at=np.array(at, float), end=np.array(end if end is not None else at, float), r=r)

# ------------------------------------------------------------------ parts

PARTS = []


def names():
    return list(BONES)


def put(v, f, n, col, kind, heat=0.0, w=None, atlas=None):
    """w: a bone's name (rigid) or (indices Nx4, weights Nx4). atlas (N, 2): where its baked picture is."""
    v = np.asarray(v, float)
    N = len(v)
    col = np.broadcast_to(np.asarray(col, float), (N, 3))
    kind = np.broadcast_to(np.asarray(KIND[kind] if isinstance(kind, str) else kind, float), (N,))
    heat = np.broadcast_to(np.asarray(heat, float), (N,))
    if isinstance(w, str):
        j = np.zeros((N, 4), np.uint8)
        j[:, 0] = names().index(w)
        ww = np.zeros((N, 4), np.float32)
        ww[:, 0] = 1
    else:
        j, ww = w
    f = np.asarray(f, np.int64)
    if f.shape[1] == 4:
        f = np.concatenate([f[:, [0, 1, 2]], f[:, [0, 2, 3]]])
    PARTS.append((v, f, stone.normals(v, f) if n is None else n, col, kind, heat, j, ww, np.zeros((N, 2)) if atlas is None else atlas))
    return len(f)


def nearness(v, near, sharp=5.0):
    """Weights by how near a point lies to each bone, in the bone's own thickness."""
    d = []
    for name in near:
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
        ww[:, len(near):] = 0
    else:
        ww = np.take_along_axis(w, top, 1)
    ww = ww / ww.sum(1, keepdims=True)
    ids = np.array([names().index(n) for n in near], np.uint8)[top]
    ids[ww == 0] = 0
    return ids, ww.astype(np.float32)


def rot(e):
    cx, sx, cy, sy, cz, sz = math.cos(e[0]), math.sin(e[0]), math.cos(e[1]), math.sin(e[1]), math.cos(e[2]), math.sin(e[2])
    return np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]]) @ np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]]) @ np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])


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


# ------------------------------------------------------------------ out


def write(path, name):
    ORDER = names()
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
    for who, b in BONES.items():
        p = at[who] - (at[b["parent"]] if b["parent"] else 0)
        kids = [ORDER.index(k) for k, o in BONES.items() if o["parent"] == who]
        nodes.append({"name": who, "translation": [float(x) for x in p], **({"children": kids} if kids else {})})
    ibm = np.tile(np.eye(4, dtype=np.float32), (len(ORDER), 1, 1))
    for i, who in enumerate(ORDER):
        ibm[i, 3, :3] = -at[who]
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
    baked = np.concatenate([p[8] for p in PARTS]).astype(np.float32)
    if baked.any():
        attr["TEXCOORD_1"] = add(baked, 5126, "VEC2", 34962)
    idx = add(f.ravel(), 5125, "SCALAR", 34963)
    m = add(ibm, 5126, "MAT4")
    nodes.append({"name": name, "mesh": 0, "skin": 0})
    doc = {
        "asset": {"version": "2.0", "generator": f"aurelith {name}.py"}, "scene": 0, "scenes": [{"nodes": [0, len(nodes) - 1]}], "nodes": nodes,
        "meshes": [{"name": name, "primitives": [{"attributes": attr, "indices": idx, "material": 0}]}], "materials": [{"name": name, "doubleSided": False}],
        "skins": [{"inverseBindMatrices": m, "joints": list(range(len(ORDER))), "skeleton": 0}],
        "accessors": acc, "bufferViews": views, "buffers": [{"byteLength": sum(len(b) for b in blobs)}],
    }
    js = json.dumps(doc).encode()
    js += b" " * (-len(js) % 4)
    data = b"".join(blobs)
    with open(path, "wb") as out:
        out.write(struct.pack("<III", 0x46546C67, 2, 20 + len(js) + 8 + len(data)))
        out.write(struct.pack("<II", len(js), 0x4E4F534A) + js + struct.pack("<II", len(data), 0x004E4942) + data)
    print(f"{name} {len(v)} vertices {len(f)} triangles {len(ORDER)} bones")
