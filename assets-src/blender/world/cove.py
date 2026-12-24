"""The Fallen Halo's cove (#153): blender -b -P cove.py -- <raw.glb>

A ring of the old sun's machinery, broken and half drowned in a bay under
bedded sandstone. Vertex colour carries the broad paint; what is close (cracks,
beds, pits, rust, wet) is drawn by the game's shader (src/world/anime/weathered.ts).
Colour alpha: how much a surface is metal.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import numpy as np

import kit
import stone
from kit import Soup, fbm, noise, place, ridged, smooth, srgb

OUT = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else ""
SAND = (srgb(0x7A4632), srgb(0xBC7C55), srgb(0xE9C39A))
GREY = (srgb(0x4C4A4C), srgb(0x87817A), srgb(0xC4BBAC))
IVORY, DARK, GOLD = np.array(srgb(0xD9CDB4)), np.array(srgb(0x2C2B2C)), np.array(srgb(0xB98A3E))
total = 0


def put(name, soup, turn=None):
    global total
    if name.endswith("-glow"):
        # Aether: what is left of the old sun's light.
        soup.c = [np.concatenate([np.broadcast_to(np.array(srgb(0x58F2DC)) * 1.5, (len(c), 3)), np.ones((len(c), 1))], 1).astype(np.float32) for c in soup.c]
    if turn is not None:
        soup = Soup().merge(soup, turn)
    place(soup.mesh(name), name=name)
    total += soup.tris()
    print(f"{name:14s} {soup.tris()}")


def rot(ax, a):
    c, s = math.cos(a), math.sin(a)
    m = np.eye(4)
    i, j = {"x": (1, 2), "y": (2, 0), "z": (0, 1)}[ax]
    m[i, i], m[i, j], m[j, i], m[j, j] = c, -s, s, c
    return m


# ------------------------------------------------------------------ stone


def bluff(soup, seed, rx, ry, h, at, nu=122, nv=68, pal=SAND, lean=0.0):
    """A block of bedded sandstone: hard beds jut, soft ones are eaten back, joints split it top to foot."""
    rnd = np.random.default_rng(seed)
    a = np.linspace(0, math.tau, nu, endpoint=False)
    side = int(nv * 0.78)
    t = np.concatenate([np.linspace(0, 1, side), np.ones(nv - side)])
    q = np.concatenate([np.zeros(side), np.linspace(0, 1, nv - side + 1)[1:]])
    A, T = np.meshgrid(a, t)
    Q = np.meshgrid(a, q)[1]
    d = np.stack([np.cos(A), np.sin(A)], -1)
    m = 8
    pn = np.linspace(0, math.tau, m, endpoint=False) + rnd.uniform(-0.3, 0.3, m)
    pd = rnd.uniform(0.78, 1.06, m)
    k = np.cos(A[..., None] - pn)
    r = np.where(k > 0.1, pd / np.maximum(k, 0.1), 9)
    r = -0.05 * np.log(np.exp(-np.minimum(r, 4) / 0.05).sum(-1))
    size = (rx + ry) / 2
    p3 = np.stack([d[..., 0] * rx, d[..., 1] * ry, T * h], -1)
    r = r * (1 + 0.1 * fbm(p3 / size * 1.6, 1.0, 5, seed))
    # Beds of uneven thickness, tilted a little, each with its own hardness.
    z = T * h + 0.35 * noise(p3 / size * 1.2, 1.0, seed + 5) + 0.035 * p3[..., 0]
    edges = np.concatenate([[-2.0], np.cumsum(rnd.uniform(0.55, 2.1, int(h * 1.3))) - 1.0, [h + 6]])
    bed = np.clip(np.searchsorted(edges, z) - 1, 0, len(edges) - 2)
    lo, hi = edges[bed], edges[bed + 1]
    fr = (z - lo) / (hi - lo)
    hard = np.random.default_rng(seed + 77).uniform(0, 1, len(edges))[bed]
    out = (hard - 0.5) * 1.25 + 0.35 * np.sin(fr * math.pi) ** 0.6 - 0.75 * np.exp(-((fr / 0.09) ** 2))
    out = out * (0.55 + 0.6 * noise(p3 / size * 2.4 + 9, 1.0, seed + 21) + 0.35)
    # Upright joints.
    joint = np.exp(-((np.abs(np.sin(A * 4.5 + 2.2 * noise(p3 / size * 1.1, 1.0, seed + 30))) / 0.1) ** 2))
    out = out - joint * 1.9 - 0.95 * ridged(p3 / size * np.array([3.2, 3.2, 0.7]), 1.0, 4, seed + 9)
    close = np.cos(Q * math.pi / 2) ** 0.6
    # Scree: wider at the foot.
    foot = 1 + 0.16 * np.exp(-T * h / 1.6)
    R = (r * foot * (1 - 0.13 * T)) * close
    x = d[..., 0] * (rx * R + out * close * 0.8) + lean * T * h
    y = d[..., 1] * (ry * R + out * close * 0.8)
    zz = T * h - 1.5 * (1 - T) ** 6 + np.sin(Q * math.pi / 2) * size * 0.07 + 0.35 * fbm(p3 / size * 3, 1.0, 4, seed + 2) * (T > 0.985)
    v = np.stack([x, y, zz], -1).reshape(-1, 3)
    f = stone.grid_faces(nu, nv, True)
    n = stone.normals(v, f)
    n[-nu:] = (0, 0, 1)
    c = stone.paint(v, f, n, pal, seed, None, wear=5)
    # Every bed its own colour: iron red, cream, rose.
    tone = np.random.default_rng(seed + 5).uniform(0, 1, len(edges))[bed].ravel()[:, None]
    c = c * (np.array([0.86, 0.72, 0.66]) + (np.array([1.16, 1.12, 1.06]) - np.array([0.86, 0.72, 0.66])) * tone)
    soup.add(v + np.array(at), f, np.concatenate([c, np.zeros((len(c), 1))], 1), n=n)


def boulder(soup, seed, size, at, pal=GREY, level=5):
    s = Soup()
    stone.rock(s, seed, size, (0, 0, 0), seed * 1.7, pal, level, 13, 0.1, None, rough=0.1)
    c = s.c[0].copy()
    c[:, 3] = 0
    s.c[0] = c
    soup.merge(s, np.array([[1, 0, 0, at[0]], [0, 1, 0, at[1]], [0, 0, 1, at[2]], [0, 0, 0, 1.0]]))


# ------------------------------------------------------------------ the ring


def sweep(soup, prof, a0, a1, R, col, metal, steps=6, seed=0, worn=0.12, closed=True):
    """A closed outline (r out from R, y along the axis) carried round part of the ring (XZ plane), its ends capped."""
    P = np.array(prof, np.float64)
    m = len(P)
    th = np.linspace(a0, a1, steps + 1)
    rr = R + P[:, 0]
    v = np.stack([np.cos(th)[:, None] * rr, np.broadcast_to(P[:, 1], (len(th), m)), np.sin(th)[:, None] * rr], -1)
    # Flat faces: every side of the outline has its own corners.
    V, F, N = [], [], []
    base = 0
    for j in range(m):
        k = (j + 1) % m
        q = np.stack([v[:, j], v[:, k]], 1).reshape(-1, 3)
        i = np.arange(steps)
        f = np.stack([2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2], 1)
        V.append(q)
        F.append(f + base)
        base += len(q)
    for end, flip in ((0, True), (-1, False)):
        ring = v[end]
        mid = ring.mean(0)
        q = np.concatenate([ring, mid[None]])
        i = np.arange(m)
        f = np.stack([i, (i + 1) % m, np.full(m, m)], 1)
        V.append(q)
        F.append(np.concatenate([f, f[:, 2:]], 1)[:, :4] + base)
        base += len(q)
    V, F = np.concatenate(V), np.concatenate(F)
    n = np.zeros_like(V)
    fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    cen = np.array([math.cos((a0 + a1) / 2) * (R + P[:, 0].mean()), P[:, 1].mean(), math.sin((a0 + a1) / 2) * (R + P[:, 0].mean())])
    bad = (fn * (V[F].mean(1) - cen)).sum(1) < 0
    tri = F[:, 2] == F[:, 3]
    F[bad & ~tri] = F[bad & ~tri][:, ::-1]
    F[bad & tri] = F[bad & tri][:, [1, 0, 2, 3]]
    fn[bad] *= -1
    for c_ in range(4):
        np.add.at(n, F[:, c_], fn)
    n = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    w = 1 + worn * (fbm(V * 0.9, 1.0, 4, seed) * 1.6)
    c = np.array(col)[None] * w[:, None]
    a = np.concatenate([c, np.full((len(c), 1), metal)], 1)
    if (~tri).any():
        soup.add(V, F[~tri], a, n=n)
    if tri.any():
        soup.add(V, F[tri][:, :3], a, n=n)


def bevel(r0, r1, y0, y1, b):
    return [(r0 + b, y0), (r1 - b, y0), (r1, y0 + b), (r1, y1 - b), (r1 - b, y1), (r0 + b, y1), (r0, y1 - b), (r0, y0 + b)]


def halo_arc(R, a0, a1, seed, missing=(), bare=()):
    """One run of the ring: a dark frame, ivory plates on it, gold rails, a channel of light on both faces."""
    body, light = Soup(), Soup()
    rnd = np.random.default_rng(seed)
    step = math.tau / 44
    n = int(round((a1 - a0) / step))
    for i in range(n):
        s0, s1 = a0 + i * step, a0 + (i + 1) * step
        g = step * 0.012
        near_end = min(i, n - 1 - i)
        # The frame: two dark girders and a rib between them, always there.
        for r0, r1 in ((-1.15, -0.8), (0.85, 1.2)):
            sweep(body, bevel(r0, r1, -0.5, 0.5, 0.06), s0, s1, R, DARK, 0.75, 4, seed + i)
        sweep(body, bevel(-0.9, 0.95, -0.42, 0.42, 0.05), s0, s0 + step * 0.12, R, DARK * 1.3, 0.75, 1, seed + i)
        if i in bare or near_end == 0 or (near_end == 1 and rnd.random() < 0.5):
            for _ in range(3):
                q = rnd.uniform(-0.6, 0.7)
                sweep(body, bevel(q - 0.07, q + 0.07, -0.07 + rnd.uniform(-0.3, 0.3), 0.07 + 0.0, 0.02), s0, s1, R, GOLD * 0.6, 0.9, 4, seed + i)
            continue
        # Plates on both faces, inner and outer, parted by the channel.
        for side in (-1, 1):
            for r0, r1, th in ((-1.45, -0.32, 0.34), (0.18, 1.62, 0.4)):
                if rnd.random() < 0.07:
                    continue
                lift = rnd.uniform(0, 0.05) + (0.16 if rnd.random() < 0.06 else 0)
                y0, y1 = 0.44 + lift, 0.44 + th + lift
                y = (y0, y1) if side > 0 else (-y1, -y0)
                sweep(body, bevel(r0, r1, y[0], y[1], 0.11), s0 + g, s1 - g, R, IVORY * rnd.uniform(0.86, 1.06), 0.12, 5, seed + i * 7 + side)
            # Rails either side of the light, and the light itself.
            for r0, r1 in ((-0.3, -0.2), (0.06, 0.16)):
                y = (0.46, 0.86) if side > 0 else (-0.86, -0.46)
                sweep(body, bevel(r0, r1, y[0], y[1], 0.02), s0, s1, R, GOLD, 1.0, 4, seed + i)
            if i not in missing:
                y = (0.45, 0.62) if side > 0 else (-0.62, -0.45)
                sweep(light, bevel(-0.17, 0.03, y[0], y[1], 0.02), s0 + step * 0.06, s1 - step * 0.06, R, (1, 1, 1), 0, 4, seed, 0)
        # Outer crown: a fin on every segment, a spire on every fourth.
        tall = 2.7 if i % 4 == 0 else 0.75
        mid = (s0 + s1) / 2
        w = 0.34 if i % 4 == 0 else 0.22
        for lay, (h0, h1, k) in enumerate(((1.55, 1.55 + tall * 0.55, 1.0), (1.5 + tall * 0.55, 1.55 + tall, 0.45))):
            sweep(body, bevel(h0, h1, -0.3 * k, 0.3 * k, 0.05), mid - w / R * k, mid + w / R * k, R, GOLD if i % 4 == 0 and lay else IVORY * 0.9, 1.0 if i % 4 == 0 and lay else 0.12, 1, seed + i)
        # Inner teeth, fine as a clock's.
        for j in range(3):
            c = s0 + (j + 0.5) / 3 * step
            sweep(body, bevel(-1.95, -1.4, -0.16, 0.16, 0.04), c - 0.1 / R, c + 0.1 / R, R, GOLD * 0.9, 1.0, 1, seed + j)
    return body, light


def halo():
    R = 13.0
    # A gap at the upper right; the light has died in places.
    b, g = halo_arc(R, math.radians(62), math.radians(62 + 278), 3, missing={3, 4, 9, 15, 16, 17, 25, 29}, bare={12, 13, 27})
    # The inner ring, thinner, slipped off its axis.
    b2, g2 = Soup(), Soup()
    r = 8.6
    for i in range(40):
        if i in (3, 4, 5, 6, 7, 21):
            continue
        s0, s1 = i / 40 * math.tau, (i + 0.94) / 40 * math.tau
        sweep(b2, bevel(-0.34, 0.34, -0.3, 0.3, 0.07), s0, s1, r, IVORY * 0.92 if i % 5 else GOLD, 0.12 if i % 5 else 1.0, 3, i)
        if i % 5 == 0:
            sweep(b2, bevel(0.3, 1.3, -0.12, 0.12, 0.04), (s0 + s1) / 2 - 0.02, (s0 + s1) / 2 + 0.02, r, GOLD, 1.0, 1, i)
        if i % 5 and i % 3:
            for sd in (-1, 1):
                sweep(g2, bevel(-0.05, 0.05, 0.29 * sd - 0.03, 0.29 * sd + 0.03, 0.01), s0, s1, r, (1, 1, 1), 0, 3, i, 0)
    tip = rot("z", 0.42) @ rot("x", 0.16)
    tip[:3, 3] = (0.5, 0.35, -1.6)
    b.merge(b2, tip)
    g.merge(g2, tip)
    # Leaning back into the bay, sunk by a third.
    lie = rot("x", math.radians(-17)) @ rot("y", math.radians(9))
    lie[2, 3] = R * 0.52
    put("halo", b, lie)
    put("halo-glow", g, lie)
    # The piece that broke off, flat on the sand.
    b, g = halo_arc(R, math.radians(-30), math.radians(36), 8, missing={2}, bare={5})
    lie = rot("z", 0.4) @ rot("x", math.radians(81)) @ np.array([[1, 0, 0, -R], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1.0]])
    lie[2, 3] += 0.25
    put("halo-shard", b, lie)
    put("halo-shard-glow", g, lie)


# ------------------------------------------------------------------ under water


def coral(seed, col):
    """A brain-and-branch clump."""
    s = Soup()
    rnd = np.random.default_rng(seed)
    for i in range(9):
        a, r = rnd.uniform(0, math.tau), rnd.uniform(0, 0.55)
        at = np.array([math.cos(a) * r, math.sin(a) * r, 0])
        for b in range(4):
            lean = np.array([math.cos(a + b * 1.6), math.sin(a + b * 1.6), 0]) * rnd.uniform(0.1, 0.5) + np.array([0, 0, 1])
            h = rnd.uniform(0.35, 0.8)
            t = np.linspace(0, 1, 5)
            path = at + t[:, None] * lean * h + 0.05 * np.stack([np.sin(t * 6 + b), np.cos(t * 5 + i), t * 0], 1)
            rad = 0.075 * (1.1 - 0.55 * t)
            th = np.linspace(0, math.tau, 6, endpoint=False)
            v = (path[:, None] + np.stack([np.cos(th), np.sin(th), th * 0], 1)[None] * rad[:, None, None]).reshape(-1, 3)
            v = np.concatenate([v, (path[-1] + np.array([0, 0, 0.05]))[None]])
            f = stone.grid_faces(6, 5, True)
            cap = np.stack([24 + np.arange(6), 24 + (np.arange(6) + 1) % 6, np.full(6, 30)], 1)
            c = np.array(col) * (0.45 + 0.75 * np.clip(v[:, 2] / 0.8, 0, 1))[:, None]
            n = stone.normals(v, np.concatenate([np.concatenate([f[:, :3], f[:, [0, 2, 3]]]), cap]))
            s.add(v, f, c, n=n)
            s.add(v, cap, c, n=n)
    return s


def grass(seed, lo, hi):
    """Ribbons of sea grass; the shader sways them by their height."""
    s = Soup()
    rnd = np.random.default_rng(seed)
    for i in range(34):
        a, r, h, w = rnd.uniform(0, math.tau), 0.75 * math.sqrt(rnd.random()), rnd.uniform(0.55, 1.5), rnd.uniform(0.035, 0.07)
        yaw = rnd.uniform(0, math.pi)
        t = np.linspace(0, 1, 7)
        lean = rnd.uniform(-0.35, 0.35, 2)
        c0 = np.stack([math.cos(a) * r + lean[0] * t**2 * h, math.sin(a) * r + lean[1] * t**2 * h, t * h], 1)
        side = np.array([math.cos(yaw), math.sin(yaw), 0]) * w * (1 - t**3)[:, None]
        v = np.stack([c0 - side, c0 + side], 1).reshape(-1, 3)
        j = np.arange(6)
        f = np.stack([2 * j, 2 * j + 1, 2 * j + 3, 2 * j + 2], 1)
        c = np.array(lo) + (np.array(hi) - np.array(lo)) * np.repeat(t, 2)[:, None]
        n = np.broadcast_to(np.array([math.sin(yaw) * 0.5, -math.cos(yaw) * 0.5, 0.8]), v.shape)
        s.add(v, f, c, n=n)
    return s


def main():
    kit.fresh(kit.Mood())
    halo()
    # The headland, from the wood to the sea: x along the coast, −y out to sea.
    s = Soup()
    for seed, rx, ry, h, x, y, lean in ((11, 13, 11, 15.5, 4, 26, 0), (23, 11, 12, 18.0, -2, 9, 0.02), (37, 10, 10, 13.5, 3, -9, 0), (41, 7.5, 7, 10.0, 0, -23, -0.03), (59, 5, 4.5, 6.2, 5, -34, 0)):
        bluff(s, seed, rx, ry, h, (x, y, -1.2), lean=lean)
    put("headland", s)
    # The sea arch: two legs and a lintel of the same beds.
    s = Soup()
    bluff(s, 71, 4.2, 3.8, 12.5, (-8.5, 0, -2.5), 110, 64)
    bluff(s, 73, 3.4, 3.2, 12.0, (8.5, 1.0, -2.5), 110, 64)
    bluff(s, 79, 12.5, 3.3, 4.2, (0, 0.4, 8.2), 130, 44)
    put("sea-arch", s)
    s = Soup()
    bluff(s, 83, 3.0, 2.7, 10.5, (0, 0, -2.0), 96, 60)
    put("sea-stack", s)
    for i, (sz, sd) in enumerate((((2.3, 1.8, 1.5), 3), ((1.45, 1.7, 0.72), 19), ((0.95, 0.72, 0.4), 33))):
        s = Soup()
        boulder(s, sd, sz, (0, 0, 0), GREY if i != 1 else SAND, 5 if i == 0 else 4)
        put(f"cove-rock-{'abc'[i]}", s)
    for i, col in enumerate((0xE58A6E, 0xD9B36A, 0xA86FC0)):
        put(f"coral-{'abc'[i]}", coral(5 + i, srgb(col)))
    put("seagrass-a", grass(2, srgb(0x0E4A3A), srgb(0x5FC48A)))
    put("seagrass-b", grass(9, srgb(0x0B3F63), srgb(0x4FC3E8)))
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_yup=True, export_normals=True, export_texcoords=False, export_materials="NONE", export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_animations=False, export_extras=True, export_lights=False)
    print("cove", total, "triangles")


if __name__ == "__main__":
    main()
