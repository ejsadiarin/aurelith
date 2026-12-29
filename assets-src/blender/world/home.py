"""The first house one can walk into (#236): blender -b -P home.py -- <raw.glb>

Hollow, with real openings; what stands in it is part of the model. Metres; the front looks along
-y; the origin is the middle of the footprint on the ground. The game's own numbers for the same
house (walls, seats, hinge) are in src/world/village/home.ts: change both.
Objects: `home`, `home-glow` (lit panes), `home-door` (origin at its hinge), `home-fire` (origin on the hearth).
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import numpy as np

import build
import kit
from build import GOLD, INK, STONE, STONE_PALE, WOOD, WOOD_DARK, WOOD_PALE, beam, block, gable, lathe, shade
from houses import CREAM, IVY, TILE, TILE_WARM, blooms, chimney, face, ivy, leaf, stones
from kit import Soup, noise, place, srgb
from plants import tube
from street import ball, cloth

build.DETAIL = 0.0
args = sys.argv[sys.argv.index("--") + 1 :]

W, D, T = 7.6, 6.2, 0.24
FLOOR, CEIL, H = 0.36, 3.3, 3.45
DOOR = (0.2, 1.3, 2.3)
TEAL = srgb(0x3E8C8A)
ROSE = srgb(0xC9596A)
LINEN = srgb(0xF6EBD8)
HONEY = srgb(0xC98F55)
OCHRE = srgb(0xFFD79A)
BOOKS = (srgb(0x9C3D3A), srgb(0x2F6F78), srgb(0xD8A24A), srgb(0x5B4B86), srgb(0x5F8A4C), srgb(0xE6D3B0))


def slab(s, F, x, out, z, col):
    """A plain piece of wall between two x, two depths and two heights; its colour runs on over the next."""
    p = np.array([F(a, b, c)[0] for c in z for b in out for a in x])
    cen = p.mean(0)
    for q in ((0, 1, 3, 2), (4, 5, 7, 6), (0, 1, 5, 4), (2, 3, 7, 6), (0, 2, 6, 4), (1, 3, 7, 5)):
        v = p[list(q)]
        n = np.cross(v[1] - v[0], v[2] - v[0])
        n /= np.linalg.norm(n)
        f = [0, 1, 2, 3]
        if n @ (v.mean(0) - cen) < 0:
            n, f = -n, f[::-1]
        # Towards the room the plaster is ochre-washed: it takes the lamps' light.
        if n @ (F(0, 1, 0)[0] - F(0, 0, 0)[0]) < -0.5:
            col_ = OCHRE
        else:
            col_ = col
        k = 0.9 + 0.035 * v[:, 2] + 0.07 * noise(v * 0.9, 1.0, 3)
        s.add(v, [f], np.array(col_) * k[:, None], n=np.tile(n, (4, 1)))


def wall(s, F, w, d, holes, col=CREAM):
    """A wall w long whose face stands d from the middle, with holes (x, w, z0, z1) in it."""
    out, x = (d - T, d), -w / 2
    for cx, cw, z0, z1 in sorted(holes):
        slab(s, F, (x, cx - cw / 2), out, (0, H), col)
        slab(s, F, (cx - cw / 2, cx + cw / 2), out, (0, z0), col)
        slab(s, F, (cx - cw / 2, cx + cw / 2), out, (z1, H), col)
        x = cx + cw / 2
    slab(s, F, (x, w / 2), out, (0, H), col)


def window(s, F, d, hole, box=None, shutters=None, drapes=ROSE):
    """The frame in a hole, open to the light: bars, sills, curtains; shutters and flowers outside."""
    x, w, z0, z1 = hole
    t = F(0, 0, 0)[1]
    at = lambda a, o, z: F(a, o, z)[0]
    mid, h = (z0 + z1) / 2, z1 - z0
    for q in (-1, 1):
        block(s, at(x + q * w / 2, d - T / 2, mid), (0.12, T + 0.14, h + 0.12), WOOD_DARK, t, 0.02)
    block(s, at(x, d - T / 2, z1 + 0.02), (w + 0.3, T + 0.18, 0.13), WOOD_DARK, t, 0.02)
    block(s, at(x, d - T / 2, z0 - 0.03), (w + 0.34, T + 0.34, 0.09), WOOD, t, 0.02)
    block(s, at(x, d - T / 2, mid), (0.055, 0.07, h), WOOD, t, 0.01)
    block(s, at(x, d - T / 2, z0 + h * 0.62), (w, 0.07, 0.05), WOOD, t, 0.01)
    beam(s, at(x - w / 2 - 0.3, d - T - 0.1, z1 + 0.14), at(x + w / 2 + 0.3, d - T - 0.1, z1 + 0.14), 0.045, WOOD_DARK, 0.01)
    for q in (-1, 1):

        def surf(u, v, q=q):
            wide = 0.36 - 0.12 * np.sin(np.clip(v, 0, 1) * math.pi) * (v < 0.7)
            a = x + q * (w / 2 + 0.2 - u * wide)
            o = d - T - 0.1 - 0.035 * np.sin(u * 15.0)
            p = np.array(at(0, 0, 0)), np.array(at(1, 0, 0)), np.array(at(0, 1, 0))
            g = p[0] + a[..., None] * (p[1] - p[0]) + o[..., None] * (p[2] - p[0])
            return g[..., 0], g[..., 1], z1 + 0.13 - v * (h + 0.3)

        cloth(s, surf, 11, 7, lambda u, v: np.array(drapes)[None] * (0.86 + 0.2 * np.sin(u * 15.0) ** 2)[:, None])
    if shutters is not None:
        for q in (-1, 1):
            block(s, at(x + q * (w / 2 + 0.32), d + 0.05, mid), (0.44, 0.06, h + 0.12), shutters, t, 0.02)
            for k in range(4):
                block(s, at(x + q * (w / 2 + 0.32), d + 0.09, mid + (k - 1.5) * h * 0.22), (0.35, 0.03, h * 0.1), shade(shutters, 0.82), t, 0.01)
    if box is not None:
        block(s, at(x, d + 0.24, z0 - 0.2), (w + 0.1, 0.34, 0.28), WOOD_PALE, t, 0.03)
        rnd = np.random.default_rng(int(abs(x) * 10) + 3)
        for _ in range(int(w * 24)):
            box.append(tuple(at(x + rnd.uniform(-w / 2, w / 2), d + 0.24 + rnd.uniform(-0.14, 0.16), z0 - 0.02 + rnd.uniform(-0.06, 0.14))))


def shell(s, g, box):
    faces = {"front": (face((0, 0, 0), 0), W, D / 2), "back": (face((0, 0, 0), math.pi), W, D / 2), "right": (face((0, 0, 0), math.pi / 2), D - 2 * T, W / 2), "left": (face((0, 0, 0), -math.pi / 2), D - 2 * T, W / 2)}
    F, _, d = faces["front"]
    # The walls' own x runs with the wall: mirrored for the back.
    holes = {"front": [(DOOR[0], DOOR[1], FLOOR, FLOOR + DOOR[2]), (-2.25, 1.5, 1.3, 2.5), (2.4, 1.4, 1.3, 2.5)], "back": [(-1.15, 1.7, 1.75, 2.72)], "right": [], "left": [(0.75, 1.1, 1.35, 2.5)]}
    for name, (f, w, dd) in faces.items():
        wall(s, f, w, dd, holes[name])
    window(s, F, d, holes["front"][1], box, TEAL)
    window(s, F, d, holes["front"][2], box, TEAL)
    window(s, faces["back"][0], d, holes["back"][0], None, TEAL)
    window(s, faces["left"][0], W / 2, holes["left"][0], None, TEAL)
    # Foot, frame and stones outside.
    for f, w, dd in faces.values():
        p, t = f(0, dd + 0.02, 0.0)
        block(s, p, (w + (0.3 if w == W else 0.5), 0.16, 0.62), STONE, t, 0.05, wob=0.02)
    for sx in (-1, 1):
        for sy in (-1, 1):
            block(s, (sx * (W / 2 - 0.04), sy * (D / 2 - 0.04), H / 2 + 0.15), (0.27, 0.27, H - 0.3), WOOD_DARK, 0, 0.03)
    for name, (f, w, dd) in faces.items():
        length = W if w == W else D
        for z in (H - 0.1,):
            p, t = f(0, dd, z)
            block(s, p, (length, 0.16, 0.24), WOOD_DARK, t, 0.02)
        lows = [(-w / 2, w / 2)]
        if name == "front":
            lows = [(-w / 2, DOOR[0] - DOOR[1] / 2 - 0.2), (DOOR[0] + DOOR[1] / 2 + 0.2, w / 2)]
        for a, b in lows:
            p, t = f((a + b) / 2, dd + 0.01, 1.02)
            block(s, p, (b - a, 0.13, 0.15), WOOD_DARK, t, 0.02)
            stones(s, lambda x, o, z, f=f, m=(a + b) / 2: f(x + m, o, z), b - a, 0.95, dd + 0.01, len(name) + int(b * 7), share=0.8, z0=0.28)
    for x in (-3.35, -1.15, 1.35, 3.45):
        beam(s, F(x, d + 0.01, 1.05)[0], F(x, d + 0.01, H - 0.15)[0], (0.09, 0.16), WOOD_DARK)
    for f, w, dd in (faces["left"], faces["right"], faces["back"]):
        for q in (-1, 1):
            a, b = f(q * (w / 2 - 0.1), dd + 0.01, 1.1)[0], f(q * (w / 2 - 0.85), dd + 0.01, H - 0.2)[0]
            beam(s, a, b, (0.08, 0.13), WOOD_DARK)
    rise = 2.85
    for sx in (-1, 1):
        x = sx * W / 2
        v = np.array([(x, -D / 2, H), (x, D / 2, H), (x, 0, H + rise)])
        s.add(v, [[0, 1, 2]] if sx > 0 else [[1, 0, 2]], CREAM, n=np.tile([sx, 0, 0.0], (3, 1)))
        for sy in (-1, 1):
            beam(s, (x * 1.01, sy * D / 2, H), (x * 1.01, 0, H + rise), (0.14, 0.2), WOOD_DARK)
        beam(s, (x * 1.01, 0, H), (x * 1.01, 0, H + rise), (0.12, 0.16), WOOD_DARK)
    gable(s, (0, 0, H), D, W, rise, TILE, 0.6, (28, 12), math.pi / 2, 0.16)
    # A little roof over the door on two braces, a lantern under it.
    x = DOOR[0]
    build.panel(s, lambda u, v: (x + (u - 0.5) * 2.2, -D / 2 + 0.03 - v * 1.15, 3.32 - v * 0.42 - 0.12 * v * v), 40, 26, TILE_WARM, 0.07, (10, 5), 0.045, vary=0.2)
    for q in (-1, 1):
        beam(s, (x + q * 0.92, -D / 2, 2.35), (x + q * 0.92, -D / 2 - 0.95, 2.86), 0.1, WOOD_DARK)
        block(s, (x + q * (DOOR[1] / 2 + 0.09), -D / 2 + T / 2, FLOOR + DOOR[2] / 2), (0.18, T + 0.16, DOOR[2] + 0.1), WOOD_DARK, 0, 0.03)
    block(s, (x, -D / 2 + T / 2, FLOOR + DOOR[2] + 0.08), (DOOR[1] + 0.5, T + 0.2, 0.18), WOOD_DARK, 0, 0.03)
    lx, ly, lz = 1.3, -D / 2 - 0.42, 2.38
    beam(s, (lx, -D / 2, lz + 0.36), (lx, ly, lz + 0.36), 0.05, INK)
    lathe(s, [(0.0, 0.32), (0.13, 0.2), (0.1, 0.18)], 6, INK, (lx, ly, lz))
    lathe(g, [(0.07, -0.14), (0.09, 0.16)], 6, (1, 1, 1), (lx, ly, lz))
    lathe(s, [(0.0, -0.2), (0.1, -0.18), (0.1, -0.13), (0, -0.13)], 6, INK, (lx, ly, lz))
    # Two broad steps, slabs before them.
    block(s, (x, -D / 2 - 0.3, 0.12), (2.0, 0.75, 0.26), STONE_PALE, 0, 0.05, wob=0.02, seed=1)
    block(s, (x, -D / 2 - 0.62, -0.02), (2.5, 1.1, 0.22), STONE_PALE, 0, 0.05, wob=0.02, seed=2)
    c = chimney(s, W / 2 + 0.34, -0.5, 0.0, 6.9, 0.95, 5)
    ivy(s, (-W / 2 - 0.05, 1.7, 0), (0, 1, 0), (-1, 0, 0), 1.6, 3.0, 12)
    ivy(s, (3.55, -D / 2 - 0.06, 0), (1, 0, 0), (0, -1, 0), 0.5, 3.0, 13)
    build.barrel(s, (-3.35, -D / 2 - 0.55, 0), 0.38, 0.9)
    for bx in (-2.75, -1.65):
        block(s, (bx, -D / 2 - 0.55, 0.2), (0.12, 0.36, 0.44), WOOD, 0, 0.02)
    block(s, (-2.2, -D / 2 - 0.55, 0.45), (1.5, 0.44, 0.08), WOOD_PALE, 0, 0.02)
    build.pumpkin(s, (-2.55, -D / 2 - 0.55, 0.48), 0.16, srgb(0xF7A031), 6)
    return c


def bones(s):
    """Boards, wainscot, beams."""
    rnd = np.random.default_rng(8)
    iw, idp = W - 2 * T, D - 2 * T
    n = 17
    for k in range(n):
        y = -idp / 2 + (k + 0.5) * idp / n
        cut = rnd.uniform(-1.8, 1.8)
        for a, b in ((-iw / 2, cut), (cut, iw / 2)):
            block(s, ((a + b) / 2, y, FLOOR - 0.06), (b - a - 0.012, idp / n - 0.012, 0.12), shade(HONEY, rnd.uniform(0.76, 1.02)), 0, 0.008, seed=k)
    block(s, (0, 0, 0.12), (iw, idp, 0.24), shade(WOOD_DARK, 0.6), 0, 0)
    block(s, (DOOR[0], -D / 2 + T / 2, FLOOR - 0.06), (DOOR[1], T + 0.1, 0.13), WOOD, 0, 0.02)
    # The ceiling: boards over beams.
    for k in range(12):
        x = -iw / 2 + (k + 0.5) * iw / 12
        block(s, (x, 0, CEIL + 0.05), (iw / 12 - 0.01, idp, 0.1), shade(WOOD_PALE, rnd.uniform(0.84, 1.0)), 0, 0.006, seed=k)
    for x in (-2.6, -0.9, 0.9, 2.6):
        block(s, (x, 0, CEIL - 0.09), (0.18, idp, 0.2), WOOD, 0, 0.03, seed=int(x * 3))
    # Panelling up to the hip, with a rail, where nothing opens.
    f, b = face((0, 0, 0), 0), face((0, 0, 0), math.pi)
    l, r = face((0, 0, 0), -math.pi / 2), face((0, 0, 0), math.pi / 2)
    runs = [(f, D / 2 - T, -iw / 2, DOOR[0] - DOOR[1] / 2 - 0.18), (f, D / 2 - T, DOOR[0] + DOOR[1] / 2 + 0.18, iw / 2), (b, D / 2 - T, -iw / 2, iw / 2), (l, W / 2 - T, -idp / 2, idp / 2), (r, W / 2 - T, -idp / 2, idp / 2)]
    for F, d, a, e in runs:
        m = max(2, round((e - a) / 0.34))
        p, t = F((a + e) / 2, d - 0.005, FLOOR + 0.42)
        block(s, p, (e - a, 0.04, 0.84), shade(WOOD_DARK, 0.7), t, 0)
        for k in range(m):
            p, t = F(a + (k + 0.5) * (e - a) / m, d - 0.02, FLOOR + 0.42)
            block(s, p, ((e - a) / m - 0.014, 0.05, 0.84), shade(WOOD_PALE, rnd.uniform(0.86, 1.0)), t, 0.012, seed=k)
        p, t = F((a + e) / 2, d - 0.04, FLOOR + 0.87)
        block(s, p, (e - a, 0.1, 0.07), WOOD, t, 0.015)
        p, t = F((a + e) / 2, d - 0.035, FLOOR + 0.06)
        block(s, p, (e - a, 0.09, 0.12), WOOD, t, 0.015)


def hearth(s, g):
    x, y, z = W / 2 - T, -0.5, FLOOR
    rnd = np.random.default_rng(4)
    for q in (-1, 1):
        for k in range(5):
            block(s, (x - 0.3, y + q * 0.72, z + 0.11 + k * 0.215), (0.6, 0.42 + 0.05 * (k % 2), 0.205), shade(STONE, rnd.uniform(0.82, 1.1)), 0, 0.035, wob=0.015, seed=k + 9 * q)
    block(s, (x - 0.32, y, z + 1.2), (0.72, 2.05, 0.2), WOOD, 0, 0.04, wob=0.01)
    block(s, (x - 0.24, y, z + 2.1), (0.48, 1.6, 1.65), OCHRE, 0, 0.03)
    block(s, (x - 0.02, y, z + 0.55), (0.05, 1.1, 1.1), shade(INK, 0.7), 0, 0)
    block(s, (x - 0.42, y, z + 0.03), (0.98, 1.95, 0.09), STONE_PALE, 0, 0.03)
    for q in (-1, 1):
        tube(s, np.array([(x - 0.42, y + q * 0.3, z + 0.17), (x - 0.16, y - q * 0.28, z + 0.2)]), [0.07, 0.06], (shade(WOOD_DARK, 0.5), WOOD), 7, lump=0.05, tip=False)
    tube(s, np.array([(x - 0.3, y - 0.36, z + 0.3), (x - 0.26, y + 0.34, z + 0.29)]), [0.065, 0.06], (shade(WOOD_DARK, 0.5), WOOD), 7, lump=0.05, tip=False)
    # On the mantel: a clock, a jug, candles.
    m = z + 1.3
    block(s, (x - 0.34, y, m + 0.17), (0.16, 0.3, 0.34), WOOD_DARK, 0, 0.04)
    block(s, (x - 0.43, y, m + 0.19), (0.02, 0.19, 0.19), LINEN, 0, 0.005)
    lathe(s, [(0.0, 0), (0.08, 0), (0.11, 0.1), (0.05, 0.2), (0.07, 0.26), (0, 0.24)], 10, TEAL, (x - 0.36, y + 0.42, m))
    for q, h in ((-0.42, 0.18), (-0.56, 0.12), (0.72, 0.15)):
        lathe(s, [(0.05, 0), (0.05, 0.02), (0.028, 0.02), (0.028, h), (0, h)], 7, LINEN, (x - 0.38, y + q, m))
        lathe(g, [(0, h), (0.016, h + 0.03), (0, h + 0.085)], 5, (1, 1, 1), (x - 0.38, y + q, m))
    # Logs beside it.
    for k in range(7):
        tube(s, np.array([(x - 0.5, y - 1.18 - 0.14 * (k % 3) - 0.07 * (k // 3 % 2), z + 0.08 + 0.13 * (k // 3)), (x - 0.06, y - 1.18 - 0.14 * (k % 3) - 0.07 * (k // 3 % 2), z + 0.08 + 0.13 * (k // 3))]), [0.068, 0.068], (shade(WOOD, 0.8), WOOD_PALE), 7, lump=0.03, tip=True)


def flames():
    g = Soup()
    for i, (x, y, r, h) in enumerate(((0, 0, 0.15, 0.52), (0.04, 0.19, 0.1, 0.36), (-0.04, -0.2, 0.11, 0.4), (-0.09, 0.08, 0.08, 0.27), (-0.08, -0.09, 0.07, 0.23))):
        lathe(g, [(0, 0), (r * 0.9, h * 0.12), (r, h * 0.28), (r * 0.6, h * 0.6), (r * 0.18, h * 0.88), (0, h)], 7, (1, 1, 1), (x, y, 0), turn=i)
    return g


def quilt(s, cx, cy, z, w, d, cols):
    """Patchwork over the foot of the bed: soft squares that hang down on the open side."""
    nx, ny = 6, 5
    for i in range(nx):
        for j in range(ny):
            col = cols[(i * 2 + j * 3) % len(cols)]

            def surf(u, v, i=i, j=j):
                a, b = (i + u) / nx, (j + v) / ny
                x = cx - w / 2 + a * w
                y = cy + d / 2 - b * (d + 0.34)
                over = np.maximum(0, (cy - d / 2 + 0.05) - y)
                zz = z + 0.035 + 0.02 * np.sin(u * math.pi) * np.sin(v * math.pi) + 0.012 * np.sin(x * 7 + y * 5) - over * 1.0
                return x, np.maximum(y, cy - d / 2 - 0.045 - 0.02 * np.sin(x * 9)), zz

            cloth(s, surf, 4, 4, lambda u, v, col=col: np.array(col)[None] * (0.88 + 0.16 * (np.sin(u * math.pi) * np.sin(v * math.pi)))[:, None])


def pillow(s, at, size, col, turn=0.0, lean=0.0):
    a, b, h = np.array(size) / 2
    u, v = np.meshgrid(np.linspace(0, math.tau, 15), np.linspace(-1, 1, 9) * math.pi / 2)
    e = lambda t: np.sign(t) * np.abs(t) ** 0.55
    x, y, z = e(np.cos(u)) * e(np.cos(v)) * a, e(np.sin(u)) * e(np.cos(v)) * b, np.sin(v) * h * (0.55 + 0.45 * np.cos(v))
    p = np.stack([x, y, z], -1).reshape(-1, 3)
    c, q = math.cos(lean), math.sin(lean)
    R = build.turnm(turn) @ np.array([[1, 0, 0], [0, c, -q], [0, q, c]])
    p = p @ R.T
    f = build.grid_faces(15, 9)
    n = build.normals(p, f)
    if (n * p).sum() < 0:
        f, n = f[:, ::-1], -n
    s.add(p + np.array(at), f, np.array(col) * (0.92 + 0.1 * n[:, 2:3]), n=n)


def furniture(s, g):
    z = FLOOR
    # The bed, its head to the left wall, along the back one.
    bx, by, bw, bd = -2.32, 2.1, 2.4, 1.45
    block(s, (bx - bw / 2 + 0.06, by, z + 0.6), (0.12, bd + 0.1, 1.2), WOOD, 0, 0.04)
    block(s, (bx - bw / 2 + 0.06, by, z + 1.23), (0.18, bd + 0.2, 0.1), WOOD_DARK, 0, 0.03)
    block(s, (bx + bw / 2 - 0.05, by, z + 0.31), (0.1, bd + 0.1, 0.62), WOOD, 0, 0.04)
    block(s, (bx, by, z + 0.2), (bw - 0.1, bd, 0.3), WOOD_PALE, 0, 0.03)
    block(s, (bx, by, z + 0.44), (bw - 0.2, bd - 0.04, 0.24), LINEN, 0, 0.07)
    pillow(s, (bx - 0.84, by, z + 0.6), (0.46, 0.95, 0.2), LINEN)
    quilt(s, bx + 0.33, by, z + 0.56, 1.62, bd, (TEAL, LINEN, ROSE, srgb(0xE3B25A), shade(TEAL, 1.25), srgb(0xE8C9B4)))
    # A stool with a candle beside it.
    lathe(s, [(0.2, 0), (0.15, 0.05), (0.13, 0.42), (0.23, 0.44), (0.23, 0.5), (0, 0.5)], 11, WOOD, (-3.22, 0.98, z))
    lathe(s, [(0.09, 0.5), (0.1, 0.53), (0.03, 0.53), (0.03, 0.7), (0, 0.7)], 9, LINEN, (-3.22, 0.98, z))
    lathe(g, [(0, 0.7), (0.02, 0.735), (0, 0.8)], 6, (1, 1, 1), (-3.22, 0.98, z))
    # The couch under the back window.
    cx, cy = 1.15, 2.36
    for q in (-1, 1):
        block(s, (cx + q * 1.02, cy - 0.02, z + 0.34), (0.2, 0.86, 0.68), WOOD, 0, 0.05)
        block(s, (cx + q * 1.02, cy - 0.02, z + 0.7), (0.26, 0.9, 0.08), WOOD_DARK, 0, 0.03)
    block(s, (cx, cy, z + 0.17), (1.86, 0.78, 0.22), WOOD, 0, 0.03)
    block(s, (cx, cy + 0.37, z + 0.62), (1.86, 0.14, 0.72), WOOD, 0, 0.04)
    for q in (-1, 1):
        block(s, (cx + q * 0.46, cy - 0.05, z + 0.36), (0.9, 0.74, 0.19), TEAL, 0, 0.07, seed=q + 2)
        block(s, (cx + q * 0.46, cy + 0.24, z + 0.68), (0.88, 0.17, 0.5), shade(TEAL, 1.08), 0, 0.07, tilt=(-0.12, 0), seed=q + 5)
    pillow(s, (cx - 0.74, cy + 0.06, z + 0.62), (0.4, 0.4, 0.17), ROSE, 0.2, 1.2)
    pillow(s, (cx + 0.74, cy + 0.06, z + 0.62), (0.4, 0.4, 0.17), srgb(0xE3B25A), -0.25, 1.2)
    # A braided rug before it.
    for k, col in enumerate((ROSE, LINEN, TEAL, LINEN, ROSE, srgb(0xE3B25A))):
        r = 1.0 - k * 0.16
        a = np.linspace(0, math.tau, 41)
        lathe(s, [(1.25 * r, 0.0), (1.25 * r, 0.018 + k * 0.004), (1.25 * (r - 0.05), 0.024 + k * 0.004), (0, 0.024 + k * 0.004)], 40, col, (1.15, 0.55, z), squash=0.72)
    # The table under the front window, two stools, supper on it.
    tx, ty = -2.35, -1.95
    block(s, (tx, ty, z + 0.74), (1.5, 0.82, 0.07), HONEY, 0, 0.03)
    for q in (-1, 1):
        for r in (-1, 1):
            block(s, (tx + q * 0.62, ty + r * 0.3, z + 0.36), (0.09, 0.09, 0.72), WOOD, 0, 0.02)
        lathe(s, [(0.17, 0), (0.12, 0.05), (0.11, 0.4), (0.2, 0.42), (0.2, 0.47), (0, 0.47)], 10, WOOD, (tx + q * 0.45, ty + 0.72, z))
    top = z + 0.775
    lathe(s, [(0.0, 0.0), (0.2, 0.0), (0.24, 0.03), (0, 0.03)], 12, WOOD, (tx - 0.1, ty, top))
    ball(s, (tx - 0.16, ty, top + 0.09), 0.11, srgb(0xD69A55), 2, 0.7)
    ball(s, (tx + 0.02, ty + 0.05, top + 0.08), 0.09, srgb(0xC98842), 2, 0.7)
    for q, col in ((-0.55, TEAL), (0.4, ROSE)):
        lathe(s, [(0.05, 0), (0.055, 0.1), (0.045, 0.1), (0.04, 0.03), (0, 0.03)], 9, col, (tx + q, ty + 0.18, top))
    lathe(s, [(0.06, 0), (0.09, 0.08), (0.05, 0.17), (0.065, 0.2), (0, 0.16)], 10, LINEN, (tx + 0.52, ty - 0.12, top))
    blooms(s, [(tx + 0.52 + 0.1 * math.cos(q * 2.4) * math.sqrt(q / 12), ty - 0.12 + 0.1 * math.sin(q * 2.4) * math.sqrt(q / 12), top + 0.3 + 0.06 * (q % 3)) for q in range(12)], 3, 0.045)
    # The dresser on the right wall by the front: plates, jars, books.
    dx, dy = W / 2 - T - 0.24, -2.22
    block(s, (dx, dy, z + 0.42), (0.46, 1.05, 0.84), WOOD, 0, 0.03)
    block(s, (dx - 0.02, dy, z + 0.87), (0.54, 1.12, 0.06), WOOD_PALE, 0, 0.02)
    for q in (-1, 1):
        block(s, (dx - 0.24, dy + q * 0.25, z + 0.42), (0.03, 0.44, 0.66), shade(WOOD_PALE, 0.95), 0, 0.02)
        ball(s, (dx - 0.27, dy + q * 0.07, z + 0.46), 0.022, GOLD)
        block(s, (dx + 0.06, dy + q * 0.5, z + 1.45), (0.3, 0.05, 1.12), WOOD, 0, 0.015)
    rnd = np.random.default_rng(12)
    for k, h in enumerate((1.3, 1.68, 2.0)):
        block(s, (dx + 0.06, dy, z + h), (0.32, 1.0, 0.04), WOOD_PALE, 0, 0.01)
        y = dy - 0.44
        while k < 2 and y < dy + 0.4:
            if (k + int((y + 9) * 4)) % 3 == 0:
                lathe(s, [(0.05, 0), (0.065, 0.07), (0.045, 0.14), (0.05, 0.16), (0, 0.16)], 8, BOOKS[rnd.integers(0, 6)], (dx + 0.03, y + 0.05, z + h + 0.02))
                y += 0.15
            else:
                t, hh = rnd.uniform(0.035, 0.06), rnd.uniform(0.19, 0.26)
                block(s, (dx + 0.05, y + t / 2, z + h + 0.02 + hh / 2), (0.19, t, hh), BOOKS[rnd.integers(0, 6)], 0, 0.006)
                y += t + 0.004
    for q in (-0.3, 0.05, 0.36):
        lathe(s, [(0.07, 0), (0.1, 0.09), (0.07, 0.17), (0.075, 0.2), (0, 0.2)], 9, (TEAL, srgb(0xD8A24A), ROSE)[int(q * 3 + 1)], (dx, dy + q, z + 0.9))
    # A lamp from the middle beam, herbs drying beside it.
    lx, ly = -0.2, 0.1
    beam(s, (lx, ly, 2.86), (lx, ly, CEIL), 0.02, INK, 0.003)
    lathe(s, [(0.02, 0.32), (0.2, 0.2), (0.22, 0.17), (0.18, 0.18)], 10, INK, (lx, ly, 2.56))
    lathe(g, [(0.0, 0.0), (0.1, 0.03), (0.13, 0.1), (0.1, 0.19)], 10, (1, 1, 1), (lx, ly, 2.56))
    for i, (x, y) in enumerate(((-0.9, -1.5), (-0.9, 1.5), (0.9, -1.7), (2.6, 1.1), (2.6, 1.5))):
        for _ in range(16):
            leaf(s, (x + rnd.normal() * 0.05, y + rnd.normal() * 0.05, CEIL - 0.28 - rnd.uniform(0, 0.3)), rnd.normal(size=3) + np.array([0, 0, -0.6]), 0.07, IVY[(i + 1) % 2] if i % 2 else srgb(0xB79BD6), rnd.uniform(0, 6))
    # A picture over the bed; a plant by the couch.
    block(s, (-1.9, D / 2 - T - 0.03, z + 1.75), (1.0, 0.05, 0.7), WOOD_DARK, 0, 0.02)
    block(s, (-1.9, D / 2 - T - 0.06, z + 1.9), (0.86, 0.02, 0.26), srgb(0xF2C48A), 0, 0)
    block(s, (-1.9, D / 2 - T - 0.06, z + 1.63), (0.86, 0.02, 0.3), srgb(0x7FA65A), 0, 0)
    py = D / 2 - T - 0.075
    for q, w, h, col in ((-2.08, 0.42, 0.24, srgb(0x8C86C0)), (-1.72, 0.5, 0.17, srgb(0xA79ACB))):
        s.add([(q - w / 2, py, z + 1.77), (q + w / 2, py, z + 1.77), (q, py, z + 1.77 + h)], [[0, 1, 2]], col, n=np.tile([0, -1.0, 0], (3, 1)))
    lathe_disc = [(-1.62 + 0.07 * math.cos(a), py + 0.004, z + 1.94 + 0.07 * math.sin(a)) for a in np.linspace(0, math.tau, 13)[:-1]]
    s.add(lathe_disc, [[0, i, i + 1] for i in range(1, 11)], srgb(0xFFF6D8), n=np.tile([0, -1.0, 0], (12, 1)))
    lathe(s, [(0.13, 0), (0.2, 0.3), (0.17, 0.3), (0, 0.27)], 11, srgb(0xC8744E), (2.98, 2.42, z))
    for _ in range(70):
        a, r = rnd.uniform(0, math.tau), rnd.uniform(0.02, 0.27)
        leaf(s, (2.98 + math.cos(a) * r, 2.42 + math.sin(a) * r, z + 0.36 + rnd.uniform(0, 0.62)), (math.cos(a), math.sin(a), 0.5), 0.1, IVY[rnd.integers(0, 2)], rnd.uniform(0, 6))


def leaf_door():
    s = Soup()
    w, h, col = DOOR[1] - 0.03, DOOR[2] - 0.03, srgb(0x2F6F78)
    for k in range(5):
        block(s, ((k + 0.5) * w / 5, 0, h / 2), (w / 5 - 0.012, 0.08, h), shade(col, 0.92 + 0.12 * (k % 2)), 0, 0.012, seed=k)
    for q in (-1, 1):
        for z in (0.24, 0.8):
            block(s, (w / 2, q * 0.05, h * z), (w - 0.06, 0.03, 0.1), INK, 0, 0.008)
        ball(s, (w - 0.13, q * 0.1, h * 0.46), 0.045, GOLD, 2)
        block(s, (w / 2, q * 0.05, h * 0.92), (w - 0.06, 0.03, 0.12), shade(col, 0.75), 0, 0.01)
    return s


def main():
    kit.fresh(kit.Mood())
    s, g, box = Soup(), Soup(), []
    smoke = shell(s, g, box)
    blooms(s, box, 2)
    bones(s)
    hearth(s, g)
    furniture(s, g)
    lit = lambda soup, c: [np.concatenate([np.broadcast_to(np.array(c), (len(q), 3)), np.ones((len(q), 1))], 1).astype(np.float32) for q in soup.c]
    g.c = lit(g, np.array(srgb(0xFFB64E)) * 1.15)
    f = flames()
    f.c = [np.concatenate([np.array(srgb(0xFF7A26)) * 1.5 + (np.array(srgb(0xFFD070)) * 1.3 - np.array(srgb(0xFF7A26)) * 1.5) * np.clip(1 - v[:, 2:3] * 2.2, 0, 1), np.ones((len(v), 1))], 1).astype(np.float32) for v in f.v]
    ob = place(s.mesh("home"), name="home")
    ob["chimneys"] = [float(v) for v in smoke]
    door = leaf_door()
    for name, soup in (("home-glow", g), ("home-door", door), ("home-fire", f)):
        place(soup.mesh(name), name=name)
    print("home", s.tris() + g.tris() + door.tris() + f.tris(), "triangles")
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(filepath=args[0], export_format="GLB", use_selection=True, export_yup=True, export_normals=True, export_texcoords=False, export_materials="NONE", export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_animations=False, export_extras=True, export_lights=False)


main()
