"""The Sunbearer: the colossus on the horizon of the Halo Fields (#232).

A veiled mourner as tall as a range, grown into rock: the dead sun in the lap,
the broken Halo behind the head, water running off the knees.
blender -b -P bearer.py -- <raw.glb> [--fine 330] [--tris 60000] [--look <dir>]

Sculpted as smooth distance shapes on a grid (front = -y, one unit = floor to
crown), meshed, thinned, and painted from the shapes themselves. Colour code
for the game's shader: r = stone tone with its creases, g = open to the sky,
b = green growth. Pieces: bearer, bearer-sun, bearer-falls.
"""
import math
import os
import sys
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import numpy as np

import build
import kit
from kit import Soup, fbm, noise, place, ridged, smooth

ARGS = sys.argv[sys.argv.index("--") + 1 :]


def arg(name, default):
    return type(default)(ARGS[ARGS.index(name) + 1]) if name in ARGS else default


LO = np.array([-0.86, -0.62, -0.06])
HI = np.array([0.86, 0.5, 1.3])

# --- shapes: p is (..., 3) float32 -------------------------------------------


def V(*a):
    return np.array(a, np.float32)


def ball(p, c, r):
    return np.sqrt(((p - V(*c)) ** 2).sum(-1)) - r


def egg(p, c, r):
    r = V(*r)
    q = p - V(*c)
    k = np.sqrt(((q / r) ** 2).sum(-1))
    return k * (k - 1) / np.maximum(np.sqrt(((q / (r * r)) ** 2).sum(-1)), 1e-6)


def limb(p, a, b, ra, rb):
    a, b = V(*a), V(*b)
    ab = b - a
    t = np.clip(((p - a) @ ab) / (ab @ ab), 0, 1)
    return np.sqrt(((p - a - t[..., None] * ab) ** 2).sum(-1)) - (ra + (rb - ra) * t)


def join(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


def cut(a, b, k):
    return -join(-a, b, k)


def tilt_x(p, c, deg):
    """Into a frame at c, bowed forward by deg."""
    t = math.radians(deg)
    q = p - V(*c)
    y, z = q[..., 1], q[..., 2]
    return np.stack([q[..., 0], math.cos(t) * y - math.sin(t) * z, math.sin(t) * y + math.cos(t) * z], -1)


HEAD = (0.0, -0.075, 0.83)
SUN = (0.0, -0.235, 0.515, 0.088)
RING = (0.0, 0.12, 0.9, 0.315)
BIG = 1.16  # the head, a little larger than life


def head(p):
    q = tilt_x(p, HEAD, -24) / BIG
    s = q.copy()
    s[..., 0] = np.abs(s[..., 0])
    f = egg(q, (0, 0, 0.012), (0.05, 0.058, 0.064))
    f = join(f, egg(q, (0, -0.018, -0.035), (0.034, 0.038, 0.044)), 0.02)  # jaw
    f = join(f, egg(s, (0.024, -0.042, -0.012), (0.014, 0.012, 0.016)), 0.014)  # cheeks
    f = join(f, limb(s, (0.0, -0.058, 0.02), (0.034, -0.047, 0.016), 0.006, 0.005), 0.01)  # brow
    f = cut(f, egg(s, (0.02, -0.064, 0.004), (0.013, 0.009, 0.007)), 0.009)
    f = join(f, egg(s, (0.02, -0.051, 0.0025), (0.012, 0.006, 0.0055)), 0.003)  # closed lids
    f = join(f, limb(q, (0, -0.058, 0.014), (0, -0.074, -0.014), 0.0042, 0.0072), 0.007)  # nose
    f = join(f, egg(q, (0, -0.057, -0.034), (0.013, 0.007, 0.0045)), 0.004)  # mouth
    f = join(f, ball(q, (0, -0.048, -0.062), 0.012), 0.012)  # chin
    # The veil: a shell round the head, open at the face, falling to the shoulders.
    v = egg(q, (0, 0.012, 0.012), (0.073, 0.078, 0.084))
    v = np.maximum(v, -egg(q, (0, -0.075, -0.018), (0.05, 0.075, 0.075)))
    return f * BIG, v * BIG


def cloth(p):
    s = p.copy()
    s[..., 0] = np.abs(s[..., 0])
    b = limb(p, (0, 0.03, 0.38), (0, -0.005, 0.63), 0.15, 0.105)
    b = join(b, limb(s, (0.0, -0.005, 0.7), (0.135, 0.0, 0.665), 0.06, 0.058), 0.07)
    b = join(b, limb(p, (0, -0.01, 0.7), (0, -0.05, 0.8), 0.05, 0.045), 0.04)
    # Arms round the sun, sleeves hanging from them.
    b = join(b, limb(s, (0.145, 0.0, 0.66), (0.205, -0.07, 0.5), 0.055, 0.05), 0.035)
    b = join(b, limb(s, (0.205, -0.075, 0.49), (0.105, -0.215, 0.452), 0.052, 0.036), 0.03)
    b = join(b, limb(s, (0.2, -0.09, 0.45), (0.13, -0.2, 0.41), 0.05, 0.035), 0.035)
    # Lap and shins, the skirt stretched between the knees.
    b = join(b, limb(s, (0.07, 0.0, 0.37), (0.125, -0.25, 0.365), 0.095, 0.075), 0.05)
    b = join(b, limb(s, (0.0, -0.05, 0.345), (0.0, -0.25, 0.325), 0.08, 0.06), 0.06)
    b = join(b, limb(s, (0.125, -0.26, 0.355), (0.14, -0.3, 0.06), 0.07, 0.1), 0.045)
    b = join(b, limb(s, (0.0, -0.235, 0.32), (0.0, -0.27, 0.05), 0.055, 0.1), 0.06)
    # The mantle down the back.
    b = join(b, limb(s, (0.07, 0.06, 0.68), (0.17, 0.12, 0.2), 0.07, 0.14), 0.07)
    return b


def veil_fall(p):
    s = p.copy()
    s[..., 0] = np.abs(s[..., 0])
    v = limb(s, (0.052, -0.03, 0.83), (0.105, -0.045, 0.66), 0.028, 0.042)
    return join(v, limb(s, (0.02, 0.02, 0.85), (0.09, 0.05, 0.62), 0.055, 0.07), 0.05)


def hands(p):
    s = p.copy()
    s[..., 0] = np.abs(s[..., 0])
    h = join(limb(s, (0.115, -0.21, 0.455), (0.062, -0.245, 0.438), 0.026, 0.024), egg(s, (0.045, -0.255, 0.432), (0.036, 0.034, 0.017)), 0.02)
    for i, (x, y) in enumerate(((0.012, -0.318), (0.034, -0.327), (0.055, -0.323), (0.073, -0.31))):
        root = (0.02 + i * 0.016, -0.282, 0.43)
        h = join(h, limb(s, root, (x, y, 0.45), 0.0095, 0.008), 0.006)
        h = join(h, limb(s, (x, y, 0.45), (x * 0.95, y - 0.002, 0.478), 0.008, 0.006), 0.004)
    return join(h, limb(s, (0.085, -0.245, 0.45), (0.094, -0.262, 0.5), 0.011, 0.008), 0.008)


def halo(p):
    """The broken ring: a flat band with rays, a piece gone from it, the splinters adrift."""
    q = p - V(*RING[:3])
    a = np.arctan2(q[..., 0], q[..., 2])
    r = np.sqrt(q[..., 0] ** 2 + q[..., 2] ** 2)
    R = RING[3]

    def band(rad, half, thick):
        d = np.stack([np.abs(r - rad) - half, np.abs(q[..., 1]) - thick], -1)
        return np.minimum(d.max(-1), 0) + np.sqrt((np.maximum(d, 0) ** 2).sum(-1)) - 0.002

    d = np.minimum(band(R, 0.017, 0.014), band(R - 0.043, 0.006, 0.009))
    step = math.tau / 24
    local = (a + step / 2) % step - step / 2
    long = 0.034 + 0.05 * (np.floor((a + step / 2) / step) % 4 == 0)
    ray = np.maximum(np.abs(local) * r - 0.011 * np.clip(1.15 - (r - R) / (long + 0.02), 0, 1), np.maximum(R - r - 0.043, np.maximum(r - R - long, np.abs(q[..., 1]) - 0.009)))
    d = np.minimum(d, ray)
    # Gone between 28 and 82 degrees, with ragged ends.
    rag = 0.05 * np.sin(r * 190) + 0.05 * np.sin(q[..., 1] * 260 + 1)
    gone = np.minimum(a - 0.49 - rag, 1.43 - a + rag) * r
    d = np.maximum(d, gone)
    for ang, out, w in ((0.62, 0.02, 0.075), (0.93, 0.055, 0.1), (1.24, 0.03, 0.06)):
        c = V(math.sin(ang) * (R + out), -0.01, math.cos(ang) * (R + out)) - V(math.sin(ang), 0, math.cos(ang)) * R
        q2 = q - c
        r2 = np.sqrt(q2[..., 0] ** 2 + q2[..., 2] ** 2)
        a2 = np.arctan2(q2[..., 0], q2[..., 2]) - ang
        piece = np.maximum(np.maximum(np.abs(r2 - R) - 0.014, np.abs(q2[..., 1]) - 0.013), (np.abs(a2) - w - rag * 0.5) * R)
        d = np.minimum(d, piece)
    return d


def crag(p, x, y, z0, z1, r0, r1, lean=(0, 0)):
    """A spur of rock: a leaning, tapering column."""
    z = p[..., 2]
    t = np.clip((z - z0) / (z1 - z0), 0, 1.0)
    d = np.sqrt((p[..., 0] - x - lean[0] * t) ** 2 + (p[..., 1] - y - lean[1] * t) ** 2) - (r0 + (r1 - r0) * t ** 0.8)
    return np.maximum(d * 0.85, z - z1)


def mountain(p):
    z = p[..., 2]
    # The seat: broad at the foot, a ledge under the lap.
    k = np.clip(z / 0.36, 0, 1)
    d = (np.sqrt((p[..., 0] / 1.35) ** 2 + ((p[..., 1] - 0.08) / 0.95) ** 2) - (0.52 - 0.32 * k ** 0.5)) * 0.62
    d = np.maximum(d, z - 0.37)
    for c in (
        # behind the left shoulder, highest; then the flanks; then the foot
        (0.27, 0.14, 0.0, 0.84, 0.25, 0.02, (0.04, 0.02)), (0.36, 0.1, 0.0, 0.62, 0.22, 0.02, (0.05, 0.0)), (0.47, 0.03, 0.0, 0.44, 0.2, 0.02, (0.05, -0.02)),
        (0.62, 0.0, 0.0, 0.26, 0.19, 0.02, (0.04, -0.02)), (0.2, 0.2, 0.0, 0.7, 0.24, 0.05, (0.0, 0.0)),
        (-0.3, 0.15, 0.0, 0.6, 0.22, 0.02, (-0.03, 0.0)), (-0.44, 0.06, 0.0, 0.38, 0.2, 0.02, (-0.04, -0.02)), (-0.6, 0.03, 0.0, 0.24, 0.18, 0.02, (-0.03, -0.02)),
        (-0.34, -0.26, 0.0, 0.2, 0.17, 0.02, (-0.02, 0)), (0.36, -0.28, 0.0, 0.24, 0.18, 0.02, (0.02, 0)), (0.04, -0.42, -0.06, 0.1, 0.2, 0.03, (0, 0)), (-0.16, -0.4, -0.06, 0.13, 0.13, 0.02, (0, 0)),
    ):
        d = join(d, crag(p, *c), 0.035)
    return d


def carve(p, step=300_000):
    """`shape` over many points, on several cores (numpy lets go of the lock)."""
    with ThreadPoolExecutor(8) as pool:
        got = list(pool.map(shape, [p[i : i + step] for i in range(0, len(p), step)]))
    return np.concatenate([d for d, _ in got]), np.concatenate([k for _, k in got])


def shape(p):
    """The whole figure at points p, displaced: rock, cloth folds, wear."""
    out = np.empty(len(p), np.float32)
    kind = np.empty((len(p), 2), np.float32)
    for i in range(0, len(p), 2_000_000):
        q = p[i : i + 2_000_000]
        x, y, z = q.T
        w = noise(q, 5.0, 3)[:, None] * V(0.5, 0.5, 0.0)
        # Folds hang from what holds them: the shoulders, the arms, the knees.
        slant = np.abs(x) * smooth(z, 0.42, 0.6) * 0.9
        hang = np.stack([x * 15 + slant * 9 + 2.2 * np.sin(z * 5 + x * 6), y * 7, z * 1.0], -1) + w
        big = 1 - np.abs(noise(hang, 1.0, 11)) * 2.4
        small = 1 - np.abs(noise(hang * V(2.1, 2.0, 1.5), 1.0, 12)) * 2.2
        folds = 0.72 * np.clip(big, -0.6, 1) + 0.28 * np.clip(small, -0.6, 1)
        sag = z * 30 + 60 * x * x + 0.8 * noise(q, 6.0, 18)
        swag = 0.5 + 0.5 * np.cos(sag)
        lap = smooth(z, 0.12, 0.2) * smooth(z, 0.4, 0.36) * smooth(np.abs(x), 0.1, 0.05) * smooth(y, -0.18, -0.24)
        fold = folds * (1 - lap) + swag * lap
        c = cloth(q)
        c = c - (fold - 0.35) * (0.034 + 0.02 * smooth(z, 0.42, 0.12)) * smooth(z, 0.86, 0.72)
        v = veil_fall(q) - (1 - np.abs(noise(q * V(30, 22, 2.4) + w, 1.0, 5)) * 2.2 - 0.3) * 0.011
        face, hood = head(q)
        hood = hood - (1 - np.abs(noise(q * V(26, 26, 7) + w, 1.0, 6)) * 2.2 - 0.3) * 0.005
        c = join(c, v, 0.018)
        c = join(c, hood, 0.012)
        body = np.minimum(np.minimum(c, hands(q)), face)
        # Weather: beds, cracks, broken faces.
        fine = fbm(q, 24.0, 4, 21)
        body = body - fine * 0.006 * smooth(z, 0.9, 0.7) + 0.006 * smooth(ridged(q + 3, 7.0, 3, 31), 0.8, 0.97) * smooth(z, 0.8, 0.6)
        m = mountain(q)
        up = ridged(q * V(10, 10, 2.2) + w * 2, 1.0, 4, 41) - 0.5
        blocks = np.abs(noise(q * V(13, 13, 5) + w * 3, 1.0, 42)) - 0.25
        m = m - up * 0.075 - blocks * 0.05 - fine * 0.01
        # It has grown over the figure: vines of stone on the left arm and the hem.
        over = smooth(noise(q, 6.5, 47) + 0.5 * smooth(z, 0.3, 0.05) + 0.42 * smooth(x, 0.08, 0.24), 0.42, 0.75) * smooth(z, 0.72, 0.6)
        body = body - over * (0.012 + 0.03 * np.clip(ridged(q, 9.0, 3, 48) - 0.4, 0, 1))
        d = join(body, m, 0.02)
        ring = halo(q) - fbm(q, 22.0, 2, 61) * 0.0025 + 0.004 * smooth(ridged(q, 16.0, 2, 63), 0.82, 0.96)
        out[i : i + len(q)] = np.minimum(d, ring)
        kind[i : i + len(q), 0] = smooth(m - body, -0.01, 0.02) * (1 - 0.8 * over)  # 1 = cloth, 0 = crag
        kind[i : i + len(q), 1] = ring < d
    return out, kind


# --- grid → mesh --------------------------------------------------------------


def sculpt(fine):
    cell = float((HI - LO)[2] / fine)
    n = np.ceil((HI - LO) / cell).astype(int) + 1
    # Coarse first: only cells near the surface are worked out in full.
    coarse = 4
    m = (n + coarse - 1) // coarse + 1
    g = np.stack(np.meshgrid(*[np.arange(k) for k in m], indexing="ij"), -1).reshape(-1, 3)
    d, _ = carve((LO + g * cell * coarse).astype(np.float32))
    d = d.reshape(m)
    full = np.repeat(np.repeat(np.repeat(d, coarse, 0), coarse, 1), coarse, 2)[: n[0], : n[1], : n[2]].copy()
    near = np.abs(d) < cell * coarse * 2.6
    near = np.repeat(np.repeat(np.repeat(near, coarse, 0), coarse, 1), coarse, 2)[: n[0], : n[1], : n[2]]
    idx = np.argwhere(near)
    full[near] = carve((LO + idx * cell).astype(np.float32))[0]
    # Closed at the borders of the grid.
    for ax in range(3):
        for e in (0, -1):
            s = [slice(None)] * 3
            s[ax] = e
            full[tuple(s)] = np.maximum(full[tuple(s)], cell * 0.5)
    print("grid", n, "worked", len(idx))
    return full, cell


def nets(d, cell):
    """Surface nets: one point per cell the surface crosses."""
    inside = d < 0
    n = np.array(d.shape) - 1
    corners = [(i, j, k) for i in (0, 1) for j in (0, 1) for k in (0, 1)]
    count = sum(inside[i : n[0] + i, j : n[1] + j, k : n[2] + k].astype(np.int8) for i, j, k in corners)
    cells = np.argwhere((count > 0) & (count < 8))
    ident = np.full(n, -1, np.int64)
    ident[tuple(cells.T)] = np.arange(len(cells))
    at = np.zeros((len(cells), 3))
    hits = np.zeros(len(cells))
    val = {c: d[cells[:, 0] + c[0], cells[:, 1] + c[1], cells[:, 2] + c[2]] for c in corners}
    for a in corners:
        for ax in range(3):
            if a[ax]:
                continue
            b = tuple(1 if i == ax else a[i] for i in range(3))
            va, vb = val[a], val[b]
            on = (va < 0) != (vb < 0)
            t = np.where(on, va / np.where(on, va - vb, 1), 0)
            q = np.array(a)[None] + t[:, None] * np.eye(3)[ax]
            at += q * on[:, None]
            hits += on
    v = LO + (cells + at / hits[:, None]) * cell
    quads = []
    for ax in range(3):
        u, w = [(1, 2), (2, 0), (0, 1)][ax]
        s0 = [slice(1, n[i]) for i in range(3)]
        s0[ax] = slice(0, n[ax])
        s1 = list(s0)
        s1[ax] = slice(1, n[ax] + 1)
        A, B = inside[tuple(s0)], inside[tuple(s1)]
        for on, flip in ((A & ~B, False), (~A & B, True)):
            e = np.argwhere(on) + np.array([0 if i == ax else 1 for i in range(3)])
            du, dw = np.eye(3, dtype=int)[u], np.eye(3, dtype=int)[w]
            ring = [e - du - dw, e - dw, e, e - du]
            q = np.stack([ident[tuple(c.T)] for c in ring], 1)
            quads.append(q[:, ::-1] if flip else q)
    return whole(v, np.concatenate(quads))


def whole(v, f, least=400):
    """Without the crumbs: parts of fewer than `least` points go."""
    part = np.arange(len(v))
    e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 3]]])
    while True:
        low = part.copy()
        np.minimum.at(low, e[:, 0], part[e[:, 1]])
        np.minimum.at(low, e[:, 1], part[e[:, 0]])
        low = low[low]
        if (low == part).all():
            break
        part = low
    keep = np.bincount(part, minlength=len(v))[part] >= least
    to = np.cumsum(keep) - 1
    return v[keep], to[f[keep[f].all(1)]]


def thin(v, f, tris):
    me = bpy.data.meshes.new("raw")
    me.from_pydata(v.tolist(), [], f.tolist())
    ob = bpy.data.objects.new("raw", me)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    mod = ob.modifiers.new("d", "DECIMATE")
    mod.ratio = min(1.0, tris / (len(f) * 2))
    got = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    got.calc_loop_triangles()
    vv = np.empty(len(got.vertices) * 3, np.float32)
    got.vertices.foreach_get("co", vv)
    ff = np.empty(len(got.loop_triangles) * 3, np.int32)
    got.loop_triangles.foreach_get("vertices", ff)
    ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh_clear()
    bpy.data.objects.remove(ob)
    return vv.reshape(-1, 3).astype(np.float64), ff.reshape(-1, 3)


def sample(d, cell, p):
    q = np.clip((p - LO) / cell, 0, np.array(d.shape) - 1.001)
    i = q.astype(int)
    t = q - i
    r = 0
    for c in ((a, b, e) for a in (0, 1) for b in (0, 1) for e in (0, 1)):
        w = np.prod([t[:, k] if c[k] else 1 - t[:, k] for k in range(3)], 0)
        r = r + w * d[i[:, 0] + c[0], i[:, 1] + c[1], i[:, 2] + c[2]]
    return r


def paint(d, cell, v):
    g = np.stack([sample(d, cell, v + e * cell * 0.9) - sample(d, cell, v - e * cell * 0.9) for e in np.eye(3)], 1)
    n = g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)
    # How open a point lies, near and far: creases go dark by themselves.
    ao = np.ones(len(v))
    for h, w in ((2.5 * cell, 0.5), (0.03, 0.55), (0.08, 0.45)):
        ao *= 1 - w * np.clip(1 - sample(d, cell, v + n * h) / h, 0, 1)
    # Open to the sky: the way up, a little to the south-west where the sun stands.
    sky = np.ones(len(v))
    up = V(-0.3, -0.3, 1.0) / math.sqrt(1.18)
    for h in np.linspace(0.02, 0.5, 22):
        sky = np.minimum(sky, np.clip(0.5 + sample(d, cell, v + n * cell * 2 + up * h) / (h * 0.28), 0, 1))
    _, kind = carve(v.astype(np.float32))
    robe, ring = kind[:, 0], kind[:, 1]
    tone = 0.46 + 0.3 * robe + 0.16 * fbm(v, 11.0, 4, 71) + 0.1 * np.sin(v[:, 2] * 150 + 4 * noise(v, 6, 72)) * (1 - robe)
    tone = np.where(ring > 0.5, 0.74 + 0.1 * fbm(v, 20.0, 2, 73), tone)
    streak = smooth(ridged(v * V(26, 26, 2.2), 1.0, 2, 77), 0.62, 0.9) * (1 - n[:, 2]).clip(0, 1)
    tone = np.clip(tone - streak * 0.16, 0.05, 1) * (0.25 + 0.75 * ao)
    green = smooth(n[:, 2] + 0.35 * fbm(v, 13.0, 3, 81) - 0.45 * robe * smooth(v[:, 2], 0.3, 0.5), 0.42, 0.7) * smooth(v[:, 2], 0.86, 0.7) * (ring < 0.5)
    return n, np.stack([tone, sky, green], 1)


def falls():
    """Sheets of water: colour r = down the fall (0–1), g = across, b = its own seed."""
    s = Soup()
    for i, (x, y, w, z0, z1, out) in enumerate(((0.0, -0.31, 0.05, 0.345, 0.0, 0.085), (-0.075, -0.33, 0.016, 0.3, 0.02, 0.07), (0.215, -0.17, 0.02, 0.4, 0.05, 0.13), (-0.235, -0.15, 0.028, 0.4, 0.04, 0.15), (0.36, -0.13, 0.014, 0.25, 0.0, 0.08))):
        nz, nx = 14, 5
        t = np.repeat(np.linspace(0, 1, nz), nx)
        u = np.tile(np.linspace(-1, 1, nx), nz)
        wide = w * (0.75 + 0.7 * t)
        v = np.stack([x + u * wide, y - out * np.sqrt(t) + 0.012 * u * u, z0 + (z1 - z0) * t], 1)
        q = np.arange(nz - 1)[:, None] * nx + np.arange(nx - 1)
        q = q.ravel()
        f = np.stack([q, q + nx, q + nx + 1, q + 1], 1)
        s.add(v, f, np.stack([t, u * 0.5 + 0.5, np.full(len(t), i / 8)], 1), n=np.tile(V(0, -1, 0), (len(v), 1)))
    return s


def sun_ball():
    s = Soup()
    nu, nv = 40, 24
    a = np.linspace(0, math.tau, nu, endpoint=False)
    b = np.linspace(-math.pi / 2, math.pi / 2, nv)
    A, B = np.meshgrid(a, b)
    d = np.stack([np.cos(B) * np.cos(A), np.cos(B) * np.sin(A), np.sin(B)], -1).reshape(-1, 3)
    crack = smooth(ridged(d, 1.7, 3, 5), 0.72, 0.93)
    v = V(*SUN[:3]) + d * SUN[3] * (1 - 0.05 * crack - 0.02 * fbm(d, 4.0, 3, 9))[:, None]
    q = (np.arange(nv - 1)[:, None] * nu + np.arange(nu)).ravel()
    q2 = (np.arange(nv - 1)[:, None] * nu + (np.arange(nu) + 1) % nu).ravel()
    s.add(v, np.stack([q, q2, q2 + nu, q + nu], 1), np.stack([0.25 + 0.12 * fbm(d, 3.0, 3, 2), crack, np.zeros(len(d))], 1), n=d)
    return s


def monument():
    """What stands in the middle of Lastlight: the broken Halo in bronze on three steps, a small sun alight in it (true size, m)."""
    build.DETAIL = 0.0
    s, g = Soup(), Soup()
    pale, grey, bronze, gold = (kit.srgb(c) for c in (0xD8CCB8, 0xA9A3A2, 0x9A6B35, 0xE3B458))
    for r, z0, z1, c in ((4.1, -0.3, 0.26, grey), (3.3, 0.2, 0.52, pale), (2.5, 0.45, 0.8, pale)):
        build.lathe(s, [(r, z0), (r, z1 - 0.05), (r - 0.06, z1), (0.0, z1)], 40, c, smooth_=False)
    build.lathe(s, [(1.05, 0.75), (0.95, 0.95), (0.62, 1.15), (0.5, 1.7), (0.66, 1.95), (0.0, 2.0)], 24, pale, smooth_=False)
    R, cz, n = 2.35, 4.25, 44
    for i in range(n):
        a = (i + 0.5) / n * math.tau
        if math.radians(24) < a < math.radians(78):
            continue
        x, z = math.sin(a), math.cos(a)
        wide = R * math.tau / n
        build.block(s, (x * R, 0, cz + z * R), (wide * 1.03, 0.34, 0.3), bronze, bevel=0.0, tilt=(0, a), wob=0.01, seed=i)
        build.block(s, (x * (R + 0.17), 0, cz + z * (R + 0.17)), (wide * 1.05, 0.2, 0.06), gold, bevel=0.0, tilt=(0, a), seed=i)
        if i % 4 == 0:
            long = 0.62 if i % 8 == 0 else 0.36
            build.block(s, (x * (R + 0.18 + long / 2), 0, cz + z * (R + 0.18 + long / 2)), (0.13, 0.13, long), gold, bevel=0.0, tilt=(0, a), taper=0.35, seed=i)
    build.lathe(g, [(0.0, -0.5), (0.3, -0.4), (0.47, -0.17), (0.47, 0.17), (0.3, 0.4), (0.0, 0.5)], 20, (1.0, 0.72, 0.32), (0, 0, cz))
    return s, g


def look(where):
    """Two quick pictures in plain daylight, to judge the sculpture."""
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.samples = 24
    sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = 900, 1000
    sc.view_settings.view_transform = "Standard"
    m = bpy.data.materials.new("m")
    m.use_nodes = True
    nt = m.node_tree
    at = nt.nodes.new("ShaderNodeVertexColor")
    at.layer_name = "Col"
    sep = nt.nodes.new("ShaderNodeSeparateColor")
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = (0.05, 0.07, 0.14, 1)
    ramp.color_ramp.elements[1].color = (0.8, 0.78, 0.76, 1)
    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.inputs[7].default_value = (0.1, 0.22, 0.06, 1)
    b = nt.nodes["Principled BSDF"]
    b.inputs["Roughness"].default_value = 1
    nt.links.new(at.outputs[0], sep.inputs[0])
    nt.links.new(sep.outputs[0], ramp.inputs[0])
    nt.links.new(ramp.outputs[0], mix.inputs[6])
    nt.links.new(sep.outputs[2], mix.inputs[0])
    nt.links.new(mix.outputs[2], b.inputs["Base Color"])
    for o in sc.objects:
        if o.type == "MESH":
            o.data.materials.clear()
            o.data.materials.append(m)
    sc.world = bpy.data.worlds.new("w")
    sc.world.use_nodes = True
    sc.world.node_tree.nodes["Background"].inputs[0].default_value = (0.25, 0.42, 0.8, 1)
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 3.2
    sc.collection.objects.link(sun)
    from mathutils import Vector

    sun.rotation_euler = Vector((0.58, 0.42, -0.62)).to_track_quat("-Z", "Y").to_euler()
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    for name, eye, to, lens in (("front", (0, -3.6, 0.1), (0, 0, 0.58), 72), ("side", (-2.3, -2.8, 0.12), (0, 0, 0.58), 72), ("face", (-0.25, -1.6, 0.5), (0, -0.1, 0.8), 95)):
        cam.location = eye
        cam.data.lens = lens
        cam.rotation_euler = (Vector(to) - Vector(eye)).to_track_quat("-Z", "Y").to_euler()
        sc.render.filepath = os.path.join(where, f"{name}.png")
        bpy.ops.render.render(write_still=True)


def main():
    kit.fresh(kit.Mood())
    d, cell = sculpt(arg("--fine", 380))
    v, f = nets(d, cell)
    print("raw", len(f) * 2)
    v, f = thin(v, f, arg("--tris", 90000))
    n, c = paint(d, cell, v)
    place(Soup().add(v, f, c, n=n).mesh("bearer"), name="bearer")
    print("bearer", len(f), "triangles")
    if "--look" in ARGS:
        place(sun_ball().mesh("bearer-sun"), name="bearer-sun")
        look(arg("--look", ""))
        return
    place(sun_ball().mesh("bearer-sun"), name="bearer-sun")
    place(falls().mesh("bearer-falls"), name="bearer-falls")
    stone_, sun_ = monument()
    place(stone_.mesh("monument"), name="monument")
    place(sun_.mesh("monument-glow"), name="monument-glow")
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(filepath=ARGS[0], export_format="GLB", use_selection=True, export_yup=True, export_normals=True, export_texcoords=False, export_materials="NONE", export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_animations=False, export_lights=False)


if __name__ == "__main__":
    main()
