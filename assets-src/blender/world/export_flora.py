"""What grows, for the game: blender -b -P export_flora.py → public/assets/world/flora.bin

Every plant and rock with three levels of detail, from the same generators as
the pictures. A level is solid triangles (wood, the dark inside of the crown,
stone, mushroom) plus leaves. Format: src/world/scatter/kitFormat.ts.

Paint bytes: shade (0 light … 255 dark), ramp, sway, 255.
"""
import json
import math
import os
import struct
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np

import build
import kit
import plants
import shore
import stone
from kit import Soup
from plants import Crown, UP, unit

FOLIAGE, GLOW, BARK, SKIN, STONE = 0, 64, 128, 192, 255
GREY = ((0, 0, 0), (1, 1, 1))
BLOCKS = {"pos": [], "paint": [], "leaf": [], "leafn": []}
ASSETS = []
verts = leaves = 0


def triangles(soup):
    """Unindexed triangles (y up) and per-corner brightness."""
    v, c = soup.verts(), np.concatenate(soup.c)
    f = np.concatenate([q if q.shape[1] == 3 else np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]) for q in soup.f])
    p = v[f]
    area = np.linalg.norm(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]), axis=1)
    f = f[area > 1e-9]
    p = v[f.ravel()]
    return np.stack([p[:, 0], p[:, 2], -p[:, 1]], 1).astype(np.float32), np.clip(c[f.ravel()][:, :3].mean(1), 0, 1)


def solid(parts):
    """parts: (soup, ramp, sway 0–1 function of height or None, shade override)."""
    P, A = [], []
    for soup, ramp, sway, flat in parts:
        p, light = triangles(soup)
        a = np.zeros((len(p), 4), np.uint8)
        a[:, 0] = np.uint8((1 - light) * 255) if flat is None else int(flat * 255)
        a[:, 1] = ramp
        a[:, 2] = 0 if sway is None else np.uint8(np.clip(sway(p[:, 1]), 0, 1) * 255)
        a[:, 3] = 255
        P.append(p)
        A.append(a)
    return np.concatenate(P), np.concatenate(A)


def add(id_, kind, levels, spray=0):
    global verts, leaves
    lods, height, radius = [], 0, 0
    for i, (P, A, L) in enumerate(levels):
        lod = dict(start=verts, count=len(P), leafStart=leaves, leafCount=0 if L is None else len(L[0]))
        BLOCKS["pos"].append(P)
        BLOCKS["paint"].append(A)
        verts += len(P)
        if i == 0:
            height, radius = float(P[:, 1].max()), float(np.hypot(P[:, 0], P[:, 2]).max())
        if L is not None:
            at, nor, size, tone, turn, face = L
            n = len(at)
            y = lambda q: np.stack([q[:, 0], q[:, 2], -q[:, 1]], 1)
            BLOCKS["leaf"].append(np.concatenate([y(at), np.asarray(size)[:, None], np.asarray(turn)[:, None], y(face[0]), y(face[1])], 1).astype(np.float32))
            BLOCKS["leafn"].append(np.concatenate([np.int8(np.round(y(nor) * 127)), np.int8(np.round(np.clip(tone, 0, 1) * 127))[:, None]], 1))
            leaves += n
            if i == 0:
                height = max(height, float(at[:, 2].max()))
        lods.append(lod)
    ASSETS.append(dict(id=id_, kind=kind, height=round(height, 3), radius=round(radius, 3), spray=spray, lods=lods))
    print(id_, [(l["count"] // 3, l["leafCount"]) for l in lods])


def core(crown, level, k):
    s = Soup()
    for c, r in crown.lobes:
        plants.bpy_ico(s, c, r * k, level)
    return s


def crown_leaves(crown, count, size, rnd, up=0.0):
    at, nor, t, depth = crown.points(40.0)
    keep = rnd.permutation(np.nonzero(depth > 0.5)[0])[:count]
    n = len(keep)
    none = np.zeros((n, 3))
    # Far off, one soft fall of light over the whole crown: single pale cards read as scales.
    z = at[keep][:, 2]
    tone = 0.45 * t[keep] + 0.12 + 0.38 * (z - z.min()) / max(np.ptp(z), 1e-3)
    return at[keep], nor[keep], size * rnd.uniform(0.78, 1.24, n), tone, rnd.random(n), (none, none)


def boughs(crown, count, size, rnd, flat=0.55):
    """
    #240: leafy twigs grown out of the crown's lobes, each a card lying along its own way: more reach than the lobe
    has (a ragged rim), most of them tilted to the light, some crossed by a second so that they have body from the side.
    """
    at, nor, size_, tone, turn, U, V = [], [], [], [], [], [], []
    lobes = crown.lobes
    area = np.array([(r[0] * r[1] + 2 * r[0] * r[2]) for _, r in lobes])
    lo = min(c[2] - r[2] for c, r in lobes)
    hi = max(c[2] + r[2] for c, r in lobes)
    for k, (c, r) in enumerate(lobes):
        n = max(5, int(round(count * area[k] / area.sum())))
        d = plants.fib(n, rnd)
        d = unit(d + rnd.normal(size=d.shape) * 0.16)
        own = rnd.uniform(-0.1, 0.1)
        for q in d:
            if q[2] < -0.45 and rnd.random() < 0.6:
                continue
            # How far out it ends; every eighth reaches past the rest.
            reach = 0.42 + 0.6 * rnd.random() ** 0.6 if rnd.random() > 0.15 else rnd.uniform(1.05, 1.28)
            p = c + q * r * reach
            if any(j != k and np.linalg.norm((p - c2) / r2) < 0.6 for j, (c2, r2) in enumerate(lobes)):
                continue
            s = size * rnd.uniform(0.72, 1.25)
            level = np.array([q[0], q[1], 0]) / max(math.hypot(q[0], q[1]), 0.25)
            way = unit(level * 0.85 + q * 0.5 + UP * rnd.uniform(-0.3, 0.3) + rnd.normal(size=3) * 0.24)
            face = unit(UP * flat + q * (1 - flat) + rnd.normal(size=3) * 0.34)
            face = unit(face - way * np.dot(face, way))
            side = np.cross(way, face)
            t = np.clip(0.16 + 0.5 * smooth1(q[2], -0.5, 0.8) + 0.2 * (p[2] - lo) / max(hi - lo, 1e-3) + 0.34 * (reach - 0.8) + own + rnd.normal() * 0.1, 0, 1)
            light = unit(q * 0.55 + UP * 0.3 + (face if face[2] > 0 else -face) * 0.45)
            for cross in ((0,) if rnd.random() > 0.42 else (0, 1)):
                b = side if not cross else unit(side * 0.35 + face * 0.94)
                at.append(p - way * s * 0.55 * cross * 0.4)
                size_.append(s * (0.82 if cross else 1))
                nor.append(light)
                tone.append(t * (0.86 if cross else 1))
                turn.append(rnd.random())
                U.append(b)
                V.append(way)
    return tuple(map(np.array, (at, nor, size_, tone, turn))) + ((np.array(U), np.array(V)),)


def both(a, b):
    return tuple(np.concatenate([p, q]) for p, q in zip(a[:5], b[:5])) + (tuple(np.concatenate([p, q]) for p, q in zip(a[5], b[5])),)


def bent(id_, height, reach, seed, count, size, thick):
    """
    #240: a tree the sea wind has laid over (toward +x): its stem leaves the ground slanting, creeps sideways and climbs
    again; crooked limbs carry level shelves of leaves, each a step above the last, most of them on the lee side.
    """
    rnd = np.random.default_rng(seed)
    t = np.linspace(0, 1, 13)
    wob = rnd.uniform(0, 6)
    stem = np.stack([reach * (0.1 * t + 0.72 * t ** 1.35), 0.34 * np.sin(t * 4.4 + wob) * reach * 0.22 * t, -0.35 + height * (0.86 * t - 0.2 * np.sin(t * math.pi) * t)], 1)
    limbs, lobes = [], []
    for i in range(8):
        u = 0.4 + 0.6 * i / 7
        a = rnd.uniform(-0.5, 0.5) + (0.0, 1.25, -1.2, 2.6, 0.55, -0.7, 1.9, -2.2)[i]
        start = np.array([np.interp(u, t, stem[:, k]) for k in range(3)])
        far = reach * rnd.uniform(0.42, 0.68) * (1.12 if abs(a) < 1.3 else 0.66)
        way = np.array([math.cos(a), math.sin(a), 0])
        end = start + way * far + UP * height * rnd.uniform(0.05, 0.17)
        q = np.linspace(0, 1, 7)[:, None]
        path = start + (end - start) * q + UP * (np.sin(q * math.pi) * height * rnd.uniform(-0.03, 0.05))
        path[1:-1] += rnd.normal(size=(5, 3)) * thick * np.array([0.42, 0.42, 0.3])
        limbs.append((path, thick * (0.62 - 0.3 * u)))
        side = np.cross(UP, way)
        for k in range(4):
            r = reach * rnd.uniform(0.2, 0.3)
            c = end - way * far * (0.05, 0.36, 0.1, -0.16)[k] + side * r * (0, 0.7, -0.8, 0.2)[k] * rnd.uniform(0.7, 1.2) + UP * (0.05 * height * rnd.uniform(-0.5, 0.6) + r * 0.12)
            lobes.append((c, (r, r, r * 0.34)))
    sway = lambda y: (np.maximum(y, 0) / height) ** 1.5 * 0.5
    levels = []
    for rings, sides, k, n, s in ((1, 11, 0, int(count * 2.2), size), (2, 6, 0.5, int(count * 1.3), size * 1.18), (3, 4, 0.55, int(count * 0.5), size * 1.55)):
        wood = Soup()
        pts = stem[::rings]
        w = np.linspace(thick * 1.15, thick * 0.42, len(pts))
        plants.tube(wood, pts, w, GREY, sides, flare=0.9, lump=0.16, seed=seed, tip=False)
        for i, (path, r) in enumerate(limbs):
            path = path[::rings]
            plants.tube(wood, path, np.linspace(r, r * 0.25, len(path)), GREY, max(3, sides - 4), lump=0.12, seed=seed + i, tip=False)
            if rings == 1:
                for c, rr in lobes[i * 4:i * 4 + 4]:
                    plants.tube(wood, plants.curve(path[-3], c - UP * rr[2] * 0.3, (c - path[-3]) * 0.4, 4), np.linspace(r * 0.32, r * 0.1, 4), GREY, 4, lump=0.0, seed=seed + i, tip=False)
        crown = Crown(lobes, (0, 0, 0), seed)
        P, A = solid([(wood, BARK, sway, None)] + ([(core(crown, 0, k), FOLIAGE, sway, 0.92)] if k else []))
        own = boughs(crown, n, s, np.random.default_rng(seed + 5), 0.74 if rings < 3 else 0.35)
        levels.append((P, A, own if rings < 3 else both(own, crown_leaves(crown, n // 3, s * 0.9, np.random.default_rng(seed + 6)))))
    add(id_, "tree", levels)


def smooth1(x, a, b):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def tree(id_, shape, height, spread, seed, count, size, **kw):
    rnd = np.random.default_rng(seed)
    sway = lambda y: (np.maximum(y, 0) / height) ** 1.5 * 0.55
    levels = []
    for coarse, twigs, lv, k, n, s in ((0.8, 2, 0, 0.26, int(count * 2.3), size * 1.0), (0.46, 0, 0, 0.42, int(count * 1.35), size * 1.18), (0.3, 0, 0, 0.55, int(count * 0.52), size * 1.55)):
        wood, crown = plants.tree_parts(shape, height, spread, seed, bark=GREY, coarse=coarse, twigs=twigs, **kw)
        # Near by one looks in between the twigs: nothing solid there. The cut model is the middle level.
        P, A = solid([(wood, BARK, sway, None)] + ([] if coarse > 0.7 else [(core(crown, lv, k), FOLIAGE, sway, 0.92)]))
        # Far off too it is made of twigs (#240); only what fills the gaps between them turns to the eye.
        own = boughs(crown, n, s, np.random.default_rng(seed + 5), 0.55 if coarse > 0.4 else 0.3)
        levels.append((P, A, own if coarse > 0.4 else both(own, crown_leaves(crown, n // 3, s * 0.9, np.random.default_rng(seed + 6)))))
    add(id_, "tree", levels)


def elder(id_, seed=17):
    """The great golden tree of the valley: twisted strands for a trunk, roots over the knoll, a crown of heaped clouds."""
    H, R = 27.0, 15.0
    rnd = np.random.default_rng(seed)
    lob = []
    for n, dist, z, r, turn in ((9, 0.72, 0.52, 0.27, 0.0), (8, 0.5, 0.66, 0.31, 0.35), (5, 0.26, 0.82, 0.3, 0.1)):
        for i in range(n):
            a = turn + i * math.tau / n + rnd.uniform(-0.16, 0.16)
            d = R * dist * rnd.uniform(0.9, 1.1)
            q = R * r * rnd.uniform(0.86, 1.14)
            lob.append(((math.cos(a) * d, math.sin(a) * d, H * (z + rnd.uniform(-0.03, 0.03))), (q, q, q * 0.62)))
    lob.append(((0.4, 0.2, H * 0.91), (R * 0.26, R * 0.26, R * 0.17)))
    sway = lambda y: (np.maximum(y - 6, 0) / H) ** 1.5 * 0.5
    levels = []
    for sides, rings, twigs, lv, k, count, size in ((11, 22, 4, 0, 0.26, 5600, 1.2), (7, 11, 1, 0, 0.42, 2300, 1.7), (5, 6, 0, 0, 0.7, 800, 2.2)):
        rnd = np.random.default_rng(seed + 1)
        wood = Soup()
        strands = 5
        t = np.linspace(0, 1, rings)
        for s in range(strands):
            a0 = s * math.tau / strands
            turn = a0 + t * 2.3
            wide = 1.25 * (1 - t) ** 1.6 + 0.62 - 0.12 * t
            bend = np.stack([np.sin(t * 3.1) * 1.1, np.sin(t * 2.2 + 1) * 0.7 - 0.59, np.zeros(rings)], 1)
            pts = np.stack([np.cos(turn) * wide, np.sin(turn) * wide, -0.6 + t * 11.4], 1) + bend
            plants.tube(wood, pts, 1.12 - 0.42 * t + 0.35 * (1 - t) ** 4, GREY, sides, lump=0.16, seed=seed + s, tip=False)
        top = np.array([math.sin(3.1) * 1.1, math.sin(3.2) * 0.7 - 0.59, 10.2])
        # Roots run out over the knoll and dive.
        for i in range(11):
            a = i * math.tau / 11 + rnd.uniform(-0.2, 0.2)
            far = rnd.uniform(4.2, 7.4)
            q = np.linspace(0, 1, max(4, rings // 2))
            wind = a + np.sin(q * 5 + i) * 0.13
            d = 1.2 + q * far
            z = 1.5 * (1 - q) ** 2.4 - 0.1 - 1.05 * q ** 2.2 + 0.16 * np.sin(q * 7 + i) * (1 - q)
            plants.tube(wood, np.stack([np.cos(wind) * d, np.sin(wind) * d, z], 1), 0.62 * (1 - q) ** 0.8 + 0.1, GREY, max(5, sides - 3), lump=0.14, seed=seed + 40 + i, tip=False)
        for i, (c, r) in enumerate(lob):
            c, r = np.array(c), np.array(r)
            low = c[2] < H * 0.6
            start = top + np.array([0, 0, -rnd.uniform(0.6, 3.4) if low else rnd.uniform(-0.6, 0.2)])
            out = c - start
            n = max(4, rings // 2)
            path = plants.curve(start, c - np.array([0, 0, r[2] * 0.15]), np.array([out[0] * 0.42, out[1] * 0.42, out[2] * 0.3 + 0.5]), n)
            path[1:-1] += rnd.normal(size=(n - 2, 3)) * 0.2
            w = 0.62 if low else 0.5
            plants.tube(wood, path, np.linspace(w, 0.13, n), GREY, max(4, sides - 4), lump=0.12, seed=seed + 60 + i, tip=False)
            for j in range(twigs):
                tip = c + unit(rnd.normal(size=3) + UP * 0.2) * r * 0.8
                b = path[n // 2 + j % (n // 2)]
                plants.tube(wood, plants.curve(b, tip, (tip - b) * 0.4, 5), np.linspace(0.17, 0.04, 5), GREY, 4, lump=0, seed=seed + j)
        crown = Crown(lob, (0, 0, 0), seed)
        P, A = solid([(wood, BARK, sway, None)] + ([] if sides > 8 else [(core(crown, lv, k), FOLIAGE, sway, 0.92)]))
        levels.append((P, A, (boughs if sides > 5 else crown_leaves)(crown, count, size, np.random.default_rng(seed + 5))))
    add(id_, "tree", levels)


def bush(id_, radius, seed, count, size):
    rnd = np.random.default_rng(seed)
    lob = [((0, 0, radius * 0.5), (radius * 0.72, radius * 0.72, radius * 0.54))]
    for i in range(5):
        a = i * math.tau / 5 + rnd.uniform(-0.4, 0.4)
        r = radius * rnd.uniform(0.36, 0.52)
        lob.append(((math.cos(a) * radius * 0.58, math.sin(a) * radius * 0.58, r * 0.62), (r, r, r * 0.7)))
    levels = []
    for lv, k, n, s in ((0, 0.4, int(count * 1.3), size * 1.2), (0, 0.5, int(count * 0.6), size * 1.65), (0, 0.8, int(count * 0.2), size * 2.0)):
        crown = Crown(lob, (0, 0, 0), seed)
        P, A = solid([(core(crown, lv, k), FOLIAGE, lambda y: y * 0.12, 0.92)])
        levels.append((P, A, (boughs(crown, n, s, np.random.default_rng(seed + 5), 0.4) if k < 0.8 else crown_leaves(crown, n, s, np.random.default_rng(seed + 5)))))
    add(id_, "bush", levels)


def conifer(id_, height, spread, seed, tiers):
    levels = []
    for lod, (step, sides) in enumerate(((1, 7), (2, 5), (3, 4))):
        rnd = np.random.default_rng(seed)
        wood = Soup()
        plants.tube(wood, [(0, 0, -0.3), (0.05, 0, height * 0.5), (0, 0, height * 0.84)], [height * 0.026, height * 0.013, 0.015], GREY, sides, flare=0.8, seed=seed)
        inner = Soup()
        m = 9 if lod == 0 else 7
        ang = np.linspace(0, math.tau, m, endpoint=False)
        rows = 7 if lod < 2 else 4
        rings = [(height * (0.12 + 0.76 * q / (rows - 1)), spread * (0.34, 0.38, 0.42)[lod] * (1 - q / (rows - 1)) ** 1.35 + 0.01) for q in range(rows)]
        v = np.concatenate([np.stack([np.cos(ang) * r, np.sin(ang) * r, np.full(m, z)], 1) for z, r in rings])
        k = np.arange(m)
        inner.add(v, np.concatenate([np.stack([q * m + k, q * m + (k + 1) % m, (q + 1) * m + (k + 1) % m, (q + 1) * m + k], 1) for q in range(rows - 1)]), (0, 0, 0))
        at, nor, size, tone, turn, U, V = [], [], [], [], [], [], []
        T = max((6, 7, 9)[lod], tiers // step)
        for t in range(T):
            u = t / (T - 1)
            z = height * (0.12 + 0.86 * u ** 0.92)
            reach = spread * (1 - u) ** 0.82 * rnd.uniform(0.9, 1.08) + 0.2
            n = max(4, int((11 * (1 - u) + 4) / (1, 1.25, 1.7)[lod]))
            for b in range(n):
                a = b * math.tau / n + t * 0.7 + rnd.uniform(-0.16, 0.16)
                out = np.array([math.cos(a), math.sin(a), 0])
                tilt = rnd.uniform(0.7, 1.05) * (1 - u * 0.45)
                steps = max(1, int(round(reach / (1.5, 2.0, 3.0)[lod])))
                for q in range(steps):
                    d = reach * (q + 0.6) / steps
                    s = reach / steps * (0.74, 0.86, 0.9)[lod] + 0.14
                    p = out * d + np.array([0, 0, z - d * tilt - 0.1 * d * d / max(reach, 0.1)])
                    way = unit(out + np.array([0, 0, -tilt]))
                    f = unit(np.cross(np.cross(way, UP), way) + rnd.normal(size=3) * 0.22)
                    side = np.cross(way, f)
                    at.append(p); size.append(s); turn.append(rnd.random())
                    nor.append(unit(out * 0.75 + UP * 0.55))
                    tone.append(np.clip(0.1 + 0.62 * (d / reach) + 0.28 * u + rnd.normal() * 0.07, 0, 1))
                    U.append(side); V.append(way)
        P, A = solid([(wood, BARK, None, None), (inner, FOLIAGE, None, (0.95, 0.88, 0.78)[lod])])
        levels.append((P, A, tuple(map(np.array, (at, nor, size, tone, turn))) + ((np.array(U), np.array(V)),)))
    add(id_, "tree", levels, 3)


def rock(id_, seed, size, **kw):
    levels = []
    for lv in (4, 3, 2):
        s = Soup()
        stone.rock(s, seed, size, (0, 0, size[2] * 0.42), pal=((0, 0, 0), (0.5, 0.5, 0.5), (1, 1, 1)), moss=None, level=lv, **kw)
        P, A = solid([(s, STONE, None, None)])
        levels.append((P, A, None))
    add(id_, "rock", levels)


def glowcap(id_, kind, r, h, seed, lean, spots, lods=True):
    levels = []
    for q in range(3):
        s, g = Soup(), Soup()
        build.mushroom(s, g, (0, 0, 0), r, h, ((0.12, 0.12, 0.12), (1, 1, 1)), (1, 1, 1), seed, lean, 0.62, spots)
        cap = Soup()
        cap.v, cap.f, cap.c, cap.uv, cap.n, cap.count = s.v[:1], s.f[:1], s.c[:1], s.uv[:1], s.n[:1], len(s.v[0])
        stem = Soup()
        for v, f, c, uv, n in zip(s.v[1:], s.f[1:], s.c[1:], s.uv[1:], s.n[1:]):
            stem.v.append(v); stem.c.append(c); stem.uv.append(uv); stem.n.append(n)
        off = len(s.v[0])
        stem.f = [f - off for f in s.f[1:]]
        thin = [(1, 1), (2, 2), (4, 3)][q] if kind == "tree" else [(3, 2), (4, 3), (6, 4)][q]
        parts = [(coarser(cap, 72, 18, *thin), SKIN, None, None), (glow(g, thin[0], q), GLOW, None, None), (stem, BARK, None, None)]
        P, A = solid(parts)
        levels.append((P, A, None))
    levels[1] = levels[2]
    levels[2] = toadstool_level(r, h, lean, 14, 5)
    add(id_, kind, levels)


def toadstool(id_, kind, r, h, seed, lean, big=False):
    """The small (and far) mushrooms: a lathe cap, a glowing underside, a stem."""
    levels = []
    for sides, rows in (((14, 5), (9, 3), (6, 2)) if not big else ((22, 7), (14, 5), (9, 3))):
        levels.append(toadstool_level(r, h, lean, sides, rows))
    add(id_, kind, levels)


def toadstool_level(r, h, lean, sides, rows):
    cap, gill, stem = Soup(), Soup(), Soup()
    top = (lean[0], lean[1], h)
    prof = []
    for q in range(rows + 1):
        t = q / rows
        k = 0.12 + 0.88 * t * t
        prof.append((r * math.sin(t * math.pi / 2) ** 0.86 + 1e-4, r * 0.62 * math.cos(t * math.pi / 2) ** 0.9 - r * 0.1 * t ** 6, (k, k, k)))
    build.lathe(cap, prof, sides, (1, 1, 1), top)
    build.lathe(gill, [(r * 0.99, -r * 0.1, (0.35,) * 3), (r * 0.55, r * 0.02, (0.6,) * 3), (r * 0.12, r * 0.08, (1, 1, 1))], sides, (1, 1, 1), top)
    pts = plants.curve((0, 0, -0.08), (top[0], top[1], top[2] + r * 0.05), (lean[0] * -0.35, lean[1] * -0.35, h * 0.5), 4 if rows < 6 else 7)
    n = len(pts)
    plants.tube(stem, pts, r * (0.16 if r < 1 else 0.125) * np.linspace(1.6, 0.9, n), ((0.55,) * 3, (1, 1, 1)), max(5, sides // 2), lump=0.04, tip=False)
    # The profiles run from the crown down: turned, the cap looks up and its gills down.
    cap.f, gill.f = [f[:, ::-1] for f in cap.f], [f[:, ::-1] for f in gill.f]
    dots = Soup()
    if rows >= 5:
        rnd = np.random.default_rng(int(r * 1000))
        for i in range(7):
            an, t = i * 2.4 + rnd.uniform(-0.3, 0.3), (0.16, 0.5, 0.74, 0.42, 0.84, 0.62, 0.8)[i]
            sr = rnd.uniform(0.07, 0.14)
            e = np.linspace(0, math.tau, 7)[:-1]
            pa, pt = an + np.cos(e) * sr / max(0.3, math.sin(t * math.pi / 2)), np.clip(t + np.sin(e) * sr * 0.7, 0.02, 0.97)
            R, z = r * 1.03 * np.sin(pt * math.pi / 2) ** 0.86, r * 0.64 * np.cos(pt * math.pi / 2) ** 0.9 - r * 0.1 * pt ** 6 + r * 0.02
            p = np.stack([np.cos(pa) * R, np.sin(pa) * R, z], 1)
            p = np.concatenate([p, [p.mean(0) + np.array([0, 0, 0.015 * r])]]) + np.array(top)
            k = np.arange(6)
            f = np.stack([k, (k + 1) % 6, np.full(6, 6)], 1)
            if stone.normals(p, f)[:, 2].mean() < 0:
                f = f[:, ::-1]
            dots.add(p, f, (0.5, 0.5, 0.5))
    parts = [(cap, SKIN, None, None), (gill, GLOW, None, None), (stem, BARK, None, None)]
    P, A = solid(parts + ([(dots, GLOW, None, None)] if dots.v else []))
    return P, A, None


def coarser(soup, nu, nv, su, sv):
    """Every su-th column and sv-th row of a wrapped grid."""
    v, c = soup.verts().reshape(nv, nu, 3), np.concatenate(soup.c).reshape(nv, nu, 4)
    rows = sorted(set(list(range(0, nv, sv)) + [nv - 1]))
    v, c = v[rows][:, ::su], c[rows][:, ::su]
    f = stone.grid_faces(v.shape[1], len(rows), True)[:, ::-1]
    n = stone.normals(v.reshape(-1, 3), f)
    if (n[:, 2]).mean() < 0:
        f = f[:, ::-1]
    return Soup().add(v.reshape(-1, 3), f, c.reshape(-1, 4))


def glow(g, su, q):
    v, c = g.v[0].reshape(7, 144, 3), g.c[0].reshape(7, 144, 4)
    step = max(1, su // 2)
    rows = [0, 2, 4, 6] if q else [0, 1, 2, 4, 6]
    v, c = v[rows][:, ::step], c[rows][:, ::step]
    f = stone.grid_faces(v.shape[1], len(rows), True)
    if stone.normals(v.reshape(-1, 3), f)[:, 2].mean() > 0:  # gills look down
        f = f[:, ::-1]
    out = Soup().add(v.reshape(-1, 3), f, np.clip(c.reshape(-1, 4) * 0.72, 0, 1))
    if q < 2:
        for k in range(1, len(g.v)):
            face = g.f[k] - sum(len(x) for x in g.v[:k])
            if stone.normals(g.v[k], face)[:, 2].mean() < 0:  # spots look up
                face = face[:, ::-1]
            out.add(g.v[k], face, g.c[k])
    return out


def palm(id_, height, seed, lean):
    sway = lambda y: (np.maximum(y, 0) / height) ** 1.8 * 0.6
    levels = []
    for level in range(3):
        trunk, fronds, nuts = shore.palm(height, seed, level, lean, GREY)
        P, A = solid([(trunk, BARK, sway, None), (fronds, SKIN, sway, None)] + ([(nuts, BARK, sway, None)] if nuts.v else []))
        levels.append((P, A, None))
    add(id_, "tree", levels)


def main():
    kit.fresh(kit.Mood())
    tree("cloud-a", "cloud", 8.4, 5.0, 11, 820, 0.62, lean=(1.2, -0.3), trunk=0.42, split=0.38)
    tree("cloud-b", "cloud", 7.4, 4.5, 23, 760, 0.58, lean=(-0.8, 0.2), trunk=0.36, split=0.38)
    tree("cloud-c", "cloud", 9.4, 5.4, 47, 860, 0.66, lean=(0.3, 0.6), trunk=0.44, split=0.42)
    tree("round-a", "round", 8.0, 4.2, 31, 620, 0.62, trunk=0.32)
    tree("round-b", "round", 9.6, 4.3, 53, 660, 0.64, trunk=0.36, lean=(0.5, 0.2))
    tree("layers-a", "layers", 6.4, 3.6, 3, 520, 0.5, lean=(1.4, 0), trunk=0.3)
    tree("layers-b", "layers", 5.4, 3.3, 8, 480, 0.48, lean=(-1.2, 0.3), trunk=0.28)
    tree("giant-a", "cloud", 17.0, 8.6, 71, 900, 1.15, trunk=1.15, split=0.55, lean=(0.8, 0.4))
    tree("giant-b", "round", 19.0, 8.0, 83, 900, 1.2, trunk=1.3, split=0.6, lean=(-0.6, 0.5))
    elder("elder-a")
    tree("oak-a", "oak", 21.0, 13.5, 131, 2100, 1.0, trunk=1.35, split=0.42, lean=(0.8, 0.3))
    tree("oak-b", "oak", 18.0, 12.0, 139, 1800, 0.95, trunk=1.2, split=0.4, lean=(-0.9, 0.5))
    tree("umbrella-a", "umbrella", 13.5, 4.4, 91, 560, 0.55, trunk=0.36, split=0.86, lean=(0.5, 0.2))
    tree("umbrella-b", "umbrella", 11.0, 3.9, 97, 500, 0.52, trunk=0.32, split=0.84, lean=(-0.7, 0.3))
    tree("birch-a", "birch", 11.5, 3.0, 101, 520, 0.48, trunk=0.2, split=0.9, lean=(0.4, 0.0))
    tree("birch-b", "birch", 9.4, 2.7, 107, 440, 0.46, trunk=0.17, split=0.9, lean=(-0.4, 0.3))
    tree("parasol-a", "parasol", 8.2, 5.6, 151, 760, 0.5, trunk=0.34, split=0.5, lean=(1.9, 0.4))
    tree("parasol-b", "parasol", 7.0, 5.0, 157, 680, 0.48, trunk=0.3, split=0.46, lean=(-1.4, 0.9))
    tree("parasol-c", "parasol", 9.6, 6.6, 163, 900, 0.54, trunk=0.42, split=0.52, lean=(0.9, -1.2))
    bent("bent-a", 6.6, 6.4, 171, 640, 0.5, 0.42)
    bent("bent-b", 5.4, 6.0, 179, 580, 0.48, 0.38)
    bent("bent-c", 7.8, 6.8, 187, 720, 0.52, 0.46)
    conifer("pine-a", 11.5, 3.1, 5, 15)
    conifer("pine-b", 8.6, 2.5, 9, 12)
    conifer("pine-c", 14.0, 3.4, 13, 17)
    palm("palm-a", 7.6, 2, 1.9)
    palm("palm-b", 6.2, 5, 2.6)
    palm("palm-c", 9.2, 8, 1.4)
    for i, (r, seed) in enumerate(((0.8, 4), (0.95, 9), (0.7, 14))):
        bush(f"bush-{'abc'[i]}", r, seed, 170, 0.27)
    for i, (seed, size) in enumerate(((61, (1.0, 0.8, 0.7)), (64, (0.85, 0.95, 0.95)), (67, (1.25, 0.8, 0.55)), (72, (0.7, 0.65, 1.15)), (77, (1.0, 1.0, 0.6)))):
        rock(f"boulder-{'abcde'[i]}", seed, size)
    glowcap("glowtree-a", "tree", 2.6, 5.2, 2, (0.5, 0.1), 12)
    glowcap("glowtree-b", "tree", 2.0, 4.4, 5, (-0.4, 0.2), 10)
    glowcap("glowtree-c", "tree", 3.1, 6.6, 9, (0.3, -0.4), 13)
    for i, (r, h) in enumerate(((0.3, 0.62), (0.2, 0.5), (0.42, 0.75))):
        toadstool(f"glowcap-{'abc'[i]}", "bush", r, h, 20 + i, (0.05, 0.03))
    header = json.dumps(dict(version=3, vertices=verts, leaves=leaves, assets=ASSETS), separators=(",", ":")).encode()
    header += b" " * (-(len(header) + 4) % 4)
    pos = np.concatenate(BLOCKS["pos"])
    leaf = np.concatenate(BLOCKS["leaf"])
    out = os.path.join(kit.ROOT, "public", "assets", "world", "flora.bin")
    with open(out, "wb") as f:
        f.write(struct.pack("<I", len(header)) + header)
        f.write(pos.astype("<f4").tobytes())
        f.write(np.concatenate(BLOCKS["paint"]).tobytes())
        f.write(leaf.astype("<f2").tobytes())
        f.write(np.concatenate(BLOCKS["leafn"]).tobytes())
    print("flora.bin", verts // 3, "triangles", leaves, "leaves", os.path.getsize(out) // 1024, "KB")


main()
