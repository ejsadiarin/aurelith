"""What stands about in Emberwick's street and yards, and the small things hung in trees.

STREET wears the village's breakable props (carts, stalls, crates, …): same footprint and facing as
prefabs.ts, whose closed parts they still break into. YARD is scenery for Places.ts.
Metres; the front looks along -y; the origin is on the ground (or at the hook for what hangs).
"""
import math

import numpy as np

import build as B
import plants
from build import GOLD, INK, STONE_PALE, WOOD, WOOD_DARK, WOOD_PALE, barrel, beam, block, lathe, pumpkin, shade, turnm
from houses import BLOOM, CREAM, IVY, blooms, ivy, leaf, wood_pile
from kit import Soup, noise, srgb
from plants import tube, unit
from stone import grid_faces, normals

RED, TEAL, GOLDEN = srgb(0xD9503C), srgb(0x2F8C8C), srgb(0xEDA93A)
APPLE = (srgb(0xD93A34), srgb(0xE8632E), srgb(0xF0B23A))
SOIL = srgb(0x7A5244)
HAY = srgb(0xE9BE62)


def ball(s, c, r, col, level=1, squash=1.0):
    v, f = plants.ico(level)
    k = 0.8 + 0.28 * (v[:, 2:3] * 0.5 + 0.5)
    s.add(v * np.array([r, r, r * squash]) + np.array(c), f, np.array(col) * k, n=v)


def cloth(s, surf, nu, nv, color):
    """A thin sheet seen from both sides; color(u, v) → rgb arrays."""
    if isinstance(color, list):  # stripes: one sheet each, so their edges stay crisp
        m = len(color)
        for q, c in enumerate(color):
            cloth(s, lambda u, v, q=q: surf((q + u) / m, v), max(3, nu // m + 1), nv, lambda u, v, c=c: np.tile(np.array(c), (len(u), 1)))
        return
    U, V = np.meshgrid(np.linspace(0, 1, nu), np.linspace(0, 1, nv))
    p = np.stack(np.broadcast_arrays(*surf(U, V)), -1).reshape(-1, 3)
    f = grid_faces(nu, nv)
    n = normals(p, f)
    c = color(U.ravel(), V.ravel())
    s.add(p + n * 0.006, f, c, n=n)
    s.add(p - n * 0.006, f[:, ::-1], c * 0.84, n=-n)


def striped(col, bands, white=CREAM):
    return [col if q % 2 == 0 else white for q in range(bands)]


def wheel(s, at, r, axis_x=True):
    at = np.array(at, float)
    a = np.linspace(0, math.tau, 21)
    ring = np.stack([np.zeros(21), np.cos(a) * r, np.sin(a) * r], 1) + at
    tube(s, ring, np.full(21, 0.055), (WOOD_DARK, WOOD), 6, lump=0, tip=False)
    for q in range(8):
        d = np.array([0, math.cos(q * math.pi / 4), math.sin(q * math.pi / 4)])
        beam(s, at, at + d * r, 0.05, WOOD_PALE, 0.01)
    tube(s, [at - np.array([0.1, 0, 0]), at + np.array([0.1, 0, 0])], [0.1, 0.1], (WOOD_DARK, WOOD_DARK), 8, lump=0)


def cart():
    s = Soup()
    for q in range(6):
        block(s, ((q - 2.5) * 0.235, 0, 0.86), (0.225, 2.4, 0.07), shade(WOOD_PALE, 0.9 + 0.05 * (q % 3)), 0, 0.015, seed=q)
    for sx in (-1, 1):
        for k in range(3):
            block(s, (sx * (0.72 + k * 0.045), 0, 1.0 + k * 0.17), (0.055, 2.46, 0.14), shade(WOOD_PALE, 1.0 - 0.07 * k), 0, 0.015, tilt=(0, sx * 0.24), seed=k)
        for y in (-1.05, 0, 1.05):
            beam(s, (sx * 0.7, y, 0.84), (sx * 0.9, y, 1.5), 0.07, WOOD_DARK)
        wheel(s, (sx * 0.94, 0.1, 0.62), 0.6)
        tube(s, [(sx * 0.46, -1.1, 0.84), (sx * 0.44, -2.0, 0.76), (sx * 0.4, -2.85, 0.42)], [0.05, 0.045, 0.035], (WOOD_DARK, WOOD), 6, lump=0.05)
    tube(s, [(-0.9, 0.1, 0.62), (0.9, 0.1, 0.62)], [0.05, 0.05], (WOOD_DARK, WOOD_DARK), 6, lump=0)
    for y in (-1.2, 1.2):
        block(s, (0, y, 1.06), (1.4, 0.06, 0.32), WOOD_PALE, 0, 0.02)
    rnd = np.random.default_rng(4)
    v, f = plants.ico(3)
    lump = 1 + 0.16 * noise(v * 2.4, 1.0, 5)
    p = v * np.array([0.72, 1.05, 0.62]) * lump[:, None] + np.array([0, 0.12, 1.12])
    s.add(p, f, np.array(HAY) * (0.78 + 0.34 * (v[:, 2:3] * 0.5 + 0.5)) * (1 + 0.12 * noise(v * 9, 1.0, 8)[:, None]), n=unit(v))
    for i in range(130):
        d = unit(rnd.normal(size=3) * np.array([1, 1, 0.8]) + np.array([0, 0, 0.45]))
        q = d * np.array([0.72, 1.05, 0.62]) * 1.03 + np.array([0, 0.12, 1.12])
        leaf(s, q, d + rnd.normal(size=3) * 0.5, rnd.uniform(0.09, 0.17), shade(HAY, rnd.uniform(0.8, 1.15)), rnd.uniform(0, 6))
    for x, y, r in ((-0.3, -0.88, 0.24), (0.28, -0.92, 0.2), (0.02, -0.72, 0.27)):
        pumpkin(s, (x, y, 0.92 + (0.12 if r > 0.25 else 0)), r, srgb(0xF2791D), int(r * 50))
    return s, Soup(), {}


def tray(s, at, w, d, col, seed, kind="ball", r=0.075):
    """A shallow crate of wares, tipped toward the buyer."""
    rnd = np.random.default_rng(seed)
    at = np.array(at, float)
    block(s, at, (w, d, 0.05), WOOD_PALE, 0, 0.01)
    for sx in (-1, 1):
        block(s, at + np.array([sx * w / 2, 0, 0.06]), (0.03, d, 0.14), WOOD, 0, 0.008)
    for sy in (-1, 1):
        block(s, at + np.array([0, sy * d / 2, 0.06]), (w, 0.03, 0.14), WOOD, 0, 0.008)
    nx, ny = max(2, int(w / (r * 1.9))), max(2, int(d / (r * 1.9)))
    for i in range(nx):
        for j in range(ny):
            c = at + np.array([(i + 0.5) / nx * w - w / 2, (j + 0.5) / ny * d - d / 2, 0.08 + rnd.uniform(0, 0.045)])
            k = shade(col, rnd.uniform(0.85, 1.12))
            if kind == "loaf":
                ball(s, c, r * 1.15, k, 1, 0.62)
            elif kind == "green":
                for q in range(5):
                    leaf(s, c, (math.cos(q * 1.26), math.sin(q * 1.26), 0.9), r * 1.1, shade(k, 0.9 + 0.08 * q), q)
            else:
                ball(s, c, r, k)


def stall(col, wares, seed):
    s, g = Soup(), Soup()
    for x in (-1.2, 1.2):
        block(s, (x, -0.7, 1.12), (0.1, 0.1, 2.24), WOOD, 0, 0.02)
        block(s, (x, 0.7, 1.3), (0.1, 0.1, 2.6), WOOD, 0, 0.02)
        beam(s, (x, -0.78, 2.22), (x, 0.78, 2.58), 0.08, WOOD_DARK)
    for y, z in ((-0.7, 2.22), (0.7, 2.58)):
        beam(s, (-1.35, y, z), (1.35, y, z), 0.08, WOOD_DARK)
    drop = lambda u: 0.05 * np.sin(u * math.pi * 5) ** 2
    cloth(s, lambda u, v: ((u - 0.5) * 2.9, 0.95 - v * 2.0, 2.8 - v * 0.46 - 0.08 * np.sin(v * math.pi) - drop(u) * np.sin(v * math.pi)), 21, 7, striped(col, 10))
    # The valance: scallops along the front.
    cloth(s, lambda u, v: ((u - 0.5) * 2.9, -1.055 - 0.02 * v, 2.345 - v * (0.2 + 0.12 * np.abs(np.sin(u * math.pi * 10)))), 61, 2, striped(shade(col, 0.95), 10))
    for q in range(9):
        block(s, ((q - 4) * 0.275, -0.92, 0.42), (0.262, 0.05, 0.84), shade(WOOD_PALE, 0.86 + 0.09 * ((q * 7) % 3)), 0, 0.015, seed=q)
    for x in (-1.24, 1.24):
        block(s, (x, -0.55, 0.42), (0.05, 0.74, 0.84), WOOD, 0, 0.015)
    block(s, (0, -0.56, 0.88), (2.66, 0.86, 0.07), WOOD_PALE, 0, 0.02)
    for i, (c, kind) in enumerate(wares):
        tray(s, ((i - 1) * 0.84, -0.6, 0.96), 0.74, 0.62, c, seed + i, kind)
    barrel(s, (1.55, 0.35, 0), 0.3, 0.72)
    for i in range(9):
        ball(s, (1.55 + 0.16 * math.cos(i * 2.4) * (i % 3 / 2 + 0.2), 0.35 + 0.16 * math.sin(i * 2.4) * (i % 3 / 2 + 0.2), 0.7 + 0.03 * (i % 2)), 0.085, APPLE[i % 2])
    # Things hung under the canopy.
    for i, x in enumerate((-0.95, -0.55, 0.6, 0.98)):
        tube(s, [(x, -0.68, 2.2), (x, -0.68, 2.0)], [0.01, 0.01], (WOOD_DARK, WOOD_DARK), 3, lump=0, tip=False)
        for q in range(6):
            leaf(s, (x + 0.05 * math.cos(q * 2), -0.68 + 0.05 * math.sin(q * 2), 1.94 - 0.05 * q), (math.cos(q * 2), math.sin(q * 2), 0.1), 0.085, IVY[(q + i) % 4] if i % 2 else BLOOM[(q + i) % 5], q)
    lathe(s, [(0.1, 2.06), (0.02, 2.13)], 6, INK, (0, -0.68, 0), False)
    lathe(g, [(0, 1.8), (0.07, 1.83), (0.085, 2.05), (0, 2.06)], 6, (1, 1, 1), (0, -0.68, 0))
    return s, g, {}


def crate_open(s, at, w, turn, seed, fill):
    rnd = np.random.default_rng(seed)
    M = np.eye(4)
    M[:3, :3] = turnm(turn)
    M[:3, 3] = at
    c = Soup()
    h = w * 0.78
    for sx, sy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        for k in range(4):
            z = h * (k + 0.5) / 4
            size = (0.045, w, h / 4 - 0.03) if sx else (w, 0.045, h / 4 - 0.03)
            block(c, (sx * w / 2, sy * w / 2, z), size, shade(WOOD_PALE, rnd.uniform(0.84, 1.08)), 0, 0.012)
    for sx in (-1, 1):
        for sy in (-1, 1):
            block(c, (sx * (w / 2 + 0.01), sy * (w / 2 + 0.01), h / 2), (0.1, 0.1, h + 0.03), WOOD, 0, 0.015)
    block(c, (0, 0, h * 0.62), (w - 0.04, w - 0.04, 0.05), WOOD_DARK, 0, 0.01)
    if fill == "apple":
        for i in range(26):
            a, r = i * 2.4, w * 0.44 * math.sqrt((i + 0.5) / 26)
            ball(c, (math.cos(a) * r, math.sin(a) * r, h * 0.78 + 0.13 * (1 - r / w * 2) + rnd.uniform(-0.02, 0.02)), 0.1, APPLE[i % 3 if i % 5 == 0 else i % 2])
    else:
        for i in range(34):
            a, r = i * 2.4, w * 0.4 * math.sqrt((i + 0.5) / 34)
            leaf(c, (math.cos(a) * r, math.sin(a) * r, h * 0.86 + rnd.uniform(-0.03, 0.09)), (math.cos(a) * 0.6, math.sin(a) * 0.6, 0.9), 0.15, IVY[i % 2], a)
    s.merge(c, M)


def crate():
    s = Soup()
    crate_open(s, (0, 0, 0), 0.88, 0, 3, "apple")
    crate_open(s, (0.66, 0.42, 0), 0.56, 0.5, 5, "green")
    pumpkin(s, (-0.62, -0.32, 0), 0.23, srgb(0xF7A031), 6)
    return s, Soup(), {}


def barrel_():
    s = Soup()
    barrel(s, (0, 0, 0), 0.44, 1.02)
    lathe(s, [(0.34, 0.9), (0, 0.92)], 14, srgb(0x4F86B8))
    for i in range(3):
        leaf(s, (0.14 * math.cos(i * 2.2), 0.14 * math.sin(i * 2.2), 0.93), (0, 0, 1), 0.07, IVY[2 + i % 2], i)
    return s, Soup(), {}


def post():
    """A street post: a bracket lantern, an autumn banner, a basket of flowers."""
    s, g = Soup(), Soup()
    tube(s, [(0, 0, -0.2), (0.02, 0, 1.4), (0, 0, 2.75)], [0.1, 0.085, 0.065], (WOOD_DARK, WOOD), 8, lump=0.06)
    lathe(s, [(0.09, 2.75), (0.11, 2.8), (0.06, 2.9), (0, 2.95)], 8, GOLD)
    beam(s, (-0.62, 0, 2.55), (0.62, 0, 2.55), 0.06, WOOD_DARK)
    cloth(s, lambda u, v: (-0.52 + u * 0.4, 0.03 * np.sin(v * 5), 2.52 - v * (1.15 - 0.2 * np.abs(u - 0.5) * 2)), 7, 8, lambda u, v: np.where(((v < 0.08) | (np.abs(v - 0.86) < 0.05))[:, None], np.array(GOLDEN), np.array(RED) * (1 - 0.18 * v[:, None])))
    for sg in (-1, 1):
        pts = [(-0.32 + 0.1 * math.cos(q) * (1 if q % 2 else 0.5), sg * 0.02, 1.98 + 0.1 * math.sin(q)) for q in range(6)]
        for q, p in enumerate(pts):
            leaf(s, (-0.32 + 0.06 * math.cos(q * 1.05), sg * 0.035, 2.0 + 0.06 * math.sin(q * 1.05)), (0, sg, 0), 0.075, GOLDEN, q * 1.05)
    lathe(s, [(0.15, 2.46), (0.05, 2.53)], 6, INK, (0.42, 0, 0), False)
    lathe(s, [(0, 2.06), (0.12, 2.08), (0.12, 2.12)], 6, INK, (0.42, 0, 0), False)
    lathe(g, [(0.09, 2.12), (0.125, 2.46)], 6, (1, 1, 1), (0.42, 0, 0))
    lathe(s, [(0.02, 0.98), (0.17, 1.08), (0.2, 1.2), (0, 1.2)], 9, WOOD_PALE, (0, -0.24, 0))
    blooms(s, [(0.16 * math.cos(q * 2.4), -0.26 + 0.15 * math.sin(q * 2.4), 1.25 + 0.03 * (q % 3)) for q in range(16)], 3)
    return s, g, {}


def fence():
    s = Soup()
    for i, x in enumerate((-2.0, 0, 2.0)):
        block(s, (x, 0, 0.52), (0.15, 0.15, 1.14), WOOD, i * 0.4, 0.03, wob=0.03, seed=i)
        lathe(s, [(0.12, 1.08), (0.0, 1.2)], 4, WOOD_DARK, (x, 0, 0), False, turn=0.785 + i * 0.4)
    for z in (0.36, 0.82):
        for q in (-1, 1):
            beam(s, (q * 2.0, 0.05, z + 0.02 * q), (0, 0.05, z), (0.05, 0.11), WOOD_PALE)
    for i in range(13):
        x = -1.82 + i * 0.303
        if abs(x) < 0.09:
            continue
        block(s, (x, -0.04, 0.5 + 0.03 * math.sin(i * 2.6)), (0.15, 0.035, 0.94), shade(WOOD_PALE, 0.92 + 0.12 * ((i * 5) % 3) / 2), 0, 0.012, tilt=(0, 0.03 * math.sin(i * 3.1)), seed=i)
    ivy(s, (-1.4, -0.07, 0), (1, 0, 0), (0, -1, 0), 1.1, 1.1, 5, 0.8, 0.5)
    return s, Soup(), {}


# ------------------------------------------------------------------- scenery


def garden(seed):
    """A kitchen garden, 3.6 × 2.6: beds, cabbages, pumpkins, a wattle edge."""
    s = Soup()
    rnd = np.random.default_rng(seed)
    for q in range(3):
        y = -0.85 + q * 0.85
        nu, nv = 15, 6
        U, V = np.meshgrid(np.linspace(-1.62, 1.62, nu), np.linspace(0, math.pi, nv))
        lump = 1 + 0.22 * noise(np.stack([U.ravel() * 2, V.ravel(), np.full(U.size, q)], 1), 1.3, seed).reshape(U.shape)
        p = np.stack([U, y - np.cos(V) * 0.34 * lump, np.sin(V) * 0.2 * lump - 0.02], -1).reshape(-1, 3)
        f = grid_faces(nu, nv)
        n = normals(p, f)
        if n[:, 2].mean() < 0:
            f, n = f[:, ::-1], -n
        s.add(p, f, np.array(SOIL) * (0.8 + 0.5 * p[:, 2:3] / 0.2), n=n)
        for i in range(6):
            c = np.array([-1.35 + i * 0.54 + rnd.uniform(-0.05, 0.05), y, 0.17])
            if (q + seed) % 3 == 0:  # cabbages
                for k in range(11):
                    a = k * 2.4
                    leaf(s, c + np.array([math.cos(a), math.sin(a), 0]) * 0.03 * (k + 1) ** 0.5 * 1.4, (math.cos(a) * (k / 9), math.sin(a) * (k / 9), 0.9), 0.1 + 0.012 * k, shade(srgb(0x8CC46A), 1.15 - 0.045 * k), a)
            elif (q + seed) % 3 == 1:  # vines with pumpkins
                for k in range(5):
                    a = k * 1.3 + i
                    leaf(s, c + np.array([math.cos(a) * 0.18, math.sin(a) * 0.16, 0.04]), (math.cos(a) * 0.4, math.sin(a) * 0.4, 1), 0.15, IVY[k % 2], a)
                if i % 2 == 0:
                    pumpkin(s, c + np.array([0.1, -0.08, -0.03]), rnd.uniform(0.14, 0.2), APPLE[1], i)
            else:  # tall greens and flowers
                for k in range(7):
                    a = k * 0.9 + i
                    leaf(s, c + np.array([math.cos(a) * 0.05, math.sin(a) * 0.05, 0.12 + 0.03 * k]), (math.cos(a), math.sin(a), 0.35), 0.15, shade(IVY[k % 2], 1.05), 1.57)
                blooms(s, [c + np.array([rnd.normal() * 0.09, rnd.normal() * 0.07, 0.33 + rnd.uniform(0, 0.08)]) for _ in range(4)], seed + i, 0.075)
    ring = [(-1.85, -1.35), (-0.93, -1.38), (0, -1.36), (0.93, -1.38), (1.85, -1.35), (1.88, -0.45), (1.88, 0.45), (1.85, 1.35), (0.93, 1.38), (0, 1.36), (-0.93, 1.38), (-1.85, 1.35), (-1.88, 0.45), (-1.88, -0.45)]
    for i, (x, y) in enumerate(ring):
        tube(s, [(x, y, -0.15), (x, y, 0.46)], [0.035, 0.03], (WOOD_DARK, WOOD), 5, lump=0)
        x2, y2 = ring[(i + 1) % len(ring)]
        if i == 1:
            continue  # the way in
        for k, z in enumerate((0.12, 0.23, 0.34)):
            o = 0.03 * (-1) ** (i + k)
            m = np.array([(x + x2) / 2, (y + y2) / 2, z]) + (np.array([0, o, 0]) if abs(x2 - x) > abs(y2 - y) else np.array([o, 0, 0]))
            tube(s, [(x, y, z), m, (x2, y2, z)], [0.024, 0.026, 0.024], (WOOD, WOOD_PALE), 4, lump=0, tip=False)
    return s


def laundry():
    """The posts and the line; what hangs is `laundry-cloth`, which the wind moves."""
    s, c = Soup(), Soup()
    for x in (-2.1, 2.1):
        tube(s, [(x, 0, -0.2), (x * 1.01, 0, 2.05)], [0.07, 0.055], (WOOD_DARK, WOOD), 7, lump=0.06)
        beam(s, (x, -0.3, 1.94), (x, 0.3, 1.94), 0.06, WOOD_DARK)
    sag = lambda x: 1.98 - 0.16 * (1 - (x / 2.1) ** 2)
    xs = np.linspace(-2.1, 2.1, 15)
    tube(s, np.stack([xs, np.zeros(15), sag(xs)], 1), np.full(15, 0.012), (CREAM, CREAM), 4, lump=0, tip=False)
    for x0, x1, h, col, bands in ((-1.8, -0.85, 1.05, CREAM, 0), (-0.7, -0.15, 0.62, RED, 0), (0.0, 0.62, 0.8, srgb(0x7FA6D8), 5), (0.78, 1.18, 0.5, GOLDEN, 0), (1.3, 1.85, 0.95, srgb(0xF3D3D0), 3)):
        tone = striped(col, bands) if bands else (lambda u, v, k=np.array(col): np.tile(k, (len(u), 1)))
        cloth(c, lambda u, v: (x0 + (x1 - x0) * u, 0.05 * np.sin(u * 9 + x0 * 4) * v, sag(x0 + (x1 - x0) * u) - v * h), 8, 5, tone)
        for x in (x0 + 0.06, x1 - 0.06):
            block(c, (x, 0, sag(x)), (0.025, 0.035, 0.09), WOOD_PALE, 0, 0.004)
    return s, c


def bench():
    s = Soup()
    for x in (-0.7, 0.7):
        block(s, (x, 0, 0.22), (0.12, 0.42, 0.44), STONE_PALE, 0, 0.03)
        beam(s, (x, 0.2, 0.4), (x, 0.3, 0.98), 0.07, WOOD_DARK)
    for y in (-0.14, 0.0, 0.14):
        block(s, (0, y, 0.47), (1.75, 0.13, 0.05), WOOD_PALE, 0, 0.015)
    for z in (0.72, 0.9):
        block(s, (0, 0.25 + (z - 0.72) * 0.18, z), (1.7, 0.04, 0.13), WOOD_PALE, 0, 0.015, tilt=(-0.17, 0))
    for sx in (-1.25, 1.25):
        lathe(s, [(0.2, 0), (0.29, 0.34), (0.25, 0.34), (0.2, 0.28), (0, 0.28)], 11, srgb(0xC8744E), (sx, 0.05, 0))
        blooms(s, [(sx + 0.17 * math.cos(q * 2.4) * math.sqrt(q / 18), 0.05 + 0.17 * math.sin(q * 2.4) * math.sqrt(q / 18), 0.42 + 0.06 * (q % 3)) for q in range(18)], int(sx * 3) + 5, 0.075)
    return s


def hay():
    s = Soup()
    rnd = np.random.default_rng(9)
    for x, y, z, t in ((-0.55, 0, 0.36, 0.1), (0.62, 0.1, 0.36, -0.12), (0.05, 0.05, 1.02, 0.3)):
        block(s, (x, y, z), (1.05, 0.7, 0.66), HAY, t, 0.09, wob=0.05, seed=int(x * 9) + 9)
        for q in (-0.28, 0.28):
            R = turnm(t)
            block(s, np.array([x, y, z]) + R @ np.array([q, 0, 0]), (0.035, 0.725, 0.685), srgb(0xA8713E), t, 0.01)
        for _ in range(26):
            d = unit(rnd.normal(size=3) + np.array([0, -0.4, 0.5]))
            p = np.array([x, y, z]) + turnm(t) @ (np.clip(d * 1.2, -1, 1) * np.array([0.52, 0.35, 0.33]))
            leaf(s, p, d, rnd.uniform(0.06, 0.12), shade(HAY, rnd.uniform(0.85, 1.15)), rnd.uniform(0, 6))
    wood_pile(s, 1.75, 0.1, 0.95, 0.6, 0.2, 4)
    return s


def hanglamp(cord=3.0):
    """A paper lantern on a cord, from its hook down."""
    s, g = Soup(), Soup()
    tube(s, [(0, 0, 0), (0, 0, -cord)], [0.012, 0.012], (WOOD_DARK, WOOD_DARK), 4, lump=0, tip=False)
    z = -cord - 0.3
    lathe(s, [(0.11, z + 0.27), (0.12, z + 0.31), (0.0, z + 0.34)], 10, WOOD_DARK)
    lathe(s, [(0.0, z - 0.32), (0.1, z - 0.3), (0.11, z - 0.26)], 10, WOOD_DARK)
    prof = [(0.1 + 0.17 * math.sin(math.pi * q / 8) ** 0.7 * (1.0 if q % 2 else 0.94), z - 0.27 + 0.54 * q / 8, (1.0, 1.0, 1.0)) for q in range(9)]
    lathe(g, prof, 12, (1, 1, 1))
    tube(s, [(0, 0, z - 0.3), (0, 0, z - 0.62)], [0.02, 0.035], (RED, RED), 5, lump=0)
    return s, g


def rope(r=2.55):
    """The straw rope round a sacred trunk, paper streamers on it."""
    s = Soup()
    a = np.linspace(0, math.tau, 65)
    for k in range(2):  # two strands laid round each other
        t = a * 15 + k * math.pi
        q = r + 0.075 * np.cos(t)
        tube(s, np.stack([np.cos(a) * q, np.sin(a) * q, 0.075 * np.sin(t) + 0.1 * np.sin(a * 2)], 1), np.full(65, 0.13), (srgb(0xB98F4E), srgb(0xF3DDA0)), 7, lump=0.12, seed=k, tip=False)
    for i in range(10):
        b = (i + 0.5) * math.tau / 10
        d = np.array([math.cos(b), math.sin(b), 0])
        side = np.array([-math.sin(b), math.cos(b), 0])
        z = 0.1 * math.sin(b * 2)
        if i % 2:
            for q in range(4):
                p = d * (r + 0.2 + 0.02 * q) + side * (0.08 if q % 2 else -0.04) + np.array([0, 0, z - 0.2 - q * 0.19])
                block(s, p, (0.02, 0.2, 0.2), srgb(0xFFFFFF), b, 0.002, tilt=(0.3 if q % 2 else -0.3, 0))
        else:  # straw tassels
            tube(s, [d * (r + 0.14) + np.array([0, 0, z - 0.05]), d * (r + 0.2) + np.array([0, 0, z - 0.3]), d * (r + 0.22) + np.array([0, 0, z - 0.68])], [0.05, 0.075, 0.13], (srgb(0xC9A25E), srgb(0xF3DDA0)), 7, lump=0.15, tip=False)
    return s


STREET = {
    "cart-0": cart, "crate-0": crate, "barrel-0": barrel_, "lantern-0": post, "fence-0": fence,
    "stall-0": lambda: stall(RED, ((APPLE[0], "ball"), (APPLE[2], "ball"), (srgb(0x7FB24A), "green")), 1),
    "stall-1": lambda: stall(TEAL, ((srgb(0xD99A52), "loaf"), (srgb(0xC47E3C), "loaf"), (srgb(0xEBC27A), "loaf")), 5),
    "stall-2": lambda: stall(GOLDEN, ((srgb(0x7E4A9E), "ball"), (srgb(0x7FB24A), "green"), (APPLE[1], "ball")), 9),
}


def yard():
    """name → (solid, lit or None)."""
    s, c = laundry()
    h, l = hanglamp(3.0)
    h2, l2 = hanglamp(1.2)
    return {"garden-a": (garden(0), None), "garden-b": (garden(1), None), "laundry": (s, None), "laundry-cloth": (c, None), "bench": (bench(), None), "hay": (hay(), None), "hanglamp-a": (h, l), "hanglamp-b": (h2, l2), "rope": (rope(), None)}
