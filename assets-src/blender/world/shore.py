"""What stands at the sea (#136): palms, a pier, boats, a lighthouse, what the tide leaves."""
import math

import numpy as np

import build
import plants
from build import GOLD, STONE, STONE_PALE, WOOD, WOOD_DARK, WOOD_PALE, beam, block, lathe, shade
from kit import Soup, srgb
from plants import unit

WHITE = srgb(0xFFF8EC)
RED = srgb(0xE0503E)
BLUE = srgb(0x3E8FC0)
LEAF = srgb(0x3FA64A)
UP = np.array([0, 0, 1.0])


def fan(soup, v, f, c):
    """Thin things, seen from both sides."""
    f = np.asarray(f)
    soup.add(np.asarray(v, float), f, c)
    soup.add(np.asarray(v, float), f[:, ::-1], c)


def palm(height, seed, level, lean=1.6, grey=None):
    """(trunk, fronds, nuts). `grey`: brightness only, for the flora kit."""
    rnd = np.random.default_rng(seed)
    n = (12, 6, 4)[level]
    t = np.linspace(0, 1, n)
    a = rnd.uniform(0, math.tau)
    bend = lean * (t ** 1.7)
    pts = np.stack([np.cos(a) * bend, np.sin(a) * bend, -0.4 + (height + 0.4) * t], 1)
    trunk, fronds, nuts = Soup(), Soup(), Soup()
    ring = 1 + (0.1 * (np.arange(n) % 2) if level == 0 else 0)
    plants.tube(trunk, pts, (0.27 - 0.13 * t + 0.16 * np.exp(-t * 9)) * ring, grey or (WOOD_DARK, WOOD_PALE), (9, 6, 4)[level], lump=0.05, seed=seed, tip=False)
    top = pts[-1]
    count = (13, 11, 7)[level]
    segs = (11, 5, 3)[level]
    for i in range(count):
        az = i * 2.399 + rnd.uniform(-0.2, 0.2)
        young = i / count
        length = height * rnd.uniform(0.44, 0.54) * (1 - 0.25 * young)
        rise = 0.25 + 1.0 * young
        out = np.array([math.cos(az), math.sin(az), 0])
        side = np.array([-out[1], out[0], 0])
        q = np.linspace(0, 1, segs + 1)
        rib = top + out * (q * (1 - 0.18 * q))[:, None] * length + UP * (rise * q - (0.55 + rise * 0.75) * q ** 2.1)[:, None] * length
        wide = length * (0.21 if level < 2 else 0.24) * (np.sin(np.clip(q * 0.94 + 0.07, 0, 1) * math.pi) ** 0.6)
        light = 0.42 + 0.4 * young
        v, f, c = [], [], []
        for s in (-1, 1):
            for k in range(segs):
                p0, p1 = rib[k], rib[k + 1]
                along = p1 - p0
                if level == 0:
                    # Leaflets: long, pointed, hanging a little, swept to the tip.
                    for h in (0.0, 0.5):
                        b0, b1 = p0 + along * h, p0 + along * (h + 0.42)
                        w = wide[k] * (1 - h) + wide[k + 1] * h
                        tip = b1 + side * s * w + along * 0.9 - UP * w * 0.42
                        j = len(v)
                        v += [b0, b1, tip]
                        f.append([j, j + 1, j + 2])
                        c += [light * 0.7, light * 0.8, min(1, light * 1.5)]
                else:
                    j = len(v)
                    drop = UP * 0.4
                    v += [p0, p1, p1 + (side * s - drop) * wide[k + 1], p0 + (side * s - drop) * wide[k]]
                    f += [[j, j + 1, j + 2], [j, j + 2, j + 3]]
                    c += [light * 0.7, light * 0.7, light * 1.35, light * 1.35]
        c = np.array(c)[:, None]
        fan(fronds, v, f, c * np.ones(3) if grey else c * 1.3 * np.array(LEAF))
    if level == 0:
        for i in range(4):
            az = i * 1.7 + seed
            lathe(nuts, [(0, -0.15), (0.12, -0.08), (0.14, 0.03), (0, 0.15)], 6, (0.35, 0.35, 0.35) if grey else WOOD, top + np.array([math.cos(az) * 0.2, math.sin(az) * 0.2, -0.22]), True)
    return trunk, fronds, nuts


def pier(length=52.0):
    """Runs out along −y; the deck at 0, its posts deep in the sand. (solid, glow, lamp points)"""
    s, g, pts = Soup(), Soup(), []
    rnd = np.random.default_rng(4)
    w = 2.7
    n = int(length / 0.34)
    for i in range(n):
        y = -(i + 0.5) * length / n
        block(s, (rnd.uniform(-0.05, 0.05), y, -0.05 + rnd.uniform(-0.012, 0.012)), (w + rnd.uniform(-0.1, 0.16), length / n * 0.9, 0.09), shade(WOOD_PALE, rnd.uniform(0.82, 1.18)), rnd.uniform(-0.012, 0.012), 0.012, seed=i)
    # The head of it, wide enough to sit and fish.
    hy = -length - 3.0
    for i in range(18):
        block(s, (0, hy + 3.0 - (i + 0.5) * 6.4 / 18, -0.05), (7.4 + rnd.uniform(-0.1, 0.16), 0.32, 0.09), shade(WOOD_PALE, rnd.uniform(0.82, 1.18)), 0, 0.012, seed=200 + i)
    for x in (-1.0, 1.0):
        beam(s, (x, 0, -0.2), (x, -length, -0.2), (0.16, 0.2), WOOD)
    for x in (-3.2, 0.0, 3.2):
        beam(s, (x, hy + 3.0, -0.2), (x, hy - 3.2, -0.2), (0.18, 0.2), WOOD)
    k = int(length / 5.2)
    post = lambda x, y, up: lathe(s, [(0.17, -5.2), (0.16, up - 0.06), (0.12, up), (0, up + 0.01)], 8, shade(WOOD, rnd.uniform(0.85, 1.1)), (x, y, 0), True)
    for i in range(k + 1):
        y = -i * length / k
        for x in (-1.32, 1.32):
            post(x, y, 0.95)
            # Rope between them.
            if i < k:
                p = np.array([(x, y - q * length / k, 0.86 - 0.3 * math.sin(q * math.pi)) for q in np.linspace(0, 1, 6)])
                plants.tube(s, p, np.full(6, 0.026), (srgb(0xB39A70), srgb(0xE8D5A8)), 4, lump=0, tip=False)
    for x, y in ((-3.5, 3.0), (3.5, 3.0), (-3.5, -3.1), (3.5, -3.1), (0, -3.1)):
        post(x, hy + y, 0.95)
    lamps = [(-1.32, -0.02), (1.32, -length / k * 5), (-3.5, hy - 3.1), (3.5, hy - 3.1)]
    for x, y in lamps:
        lathe(s, [(0.06, 0.9), (0.05, 2.2)], 6, WOOD_DARK, (x, y, 0), False)
        lathe(s, [(0.2, 2.62), (0.03, 2.84), (0, 2.86)], 6, WOOD_DARK, (x, y, 0), False)
        lathe(s, [(0.0, 2.17), (0.15, 2.18), (0.15, 2.22), (0, 2.23)], 6, WOOD_DARK, (x, y, 0), False)
        lathe(g, [(0.12, 2.22), (0.15, 2.42), (0.12, 2.62)], 6, WHITE, (x, y, 0), False)
        pts.append((x, y, 2.42))
    # Barrels, a crate and a coil at the end.
    for x, y, r in ((2.7, hy - 2.2, 0.34), (2.1, hy - 2.5, 0.3)):
        lathe(s, [(r * 0.8, 0), (r, 0.36), (r * 0.8, 0.78), (0, 0.76)], 10, WOOD, (x, y, 0), True)
        for z in (0.2, 0.56):
            lathe(s, [(r * 0.99, z - 0.03), (r * 1.03, z), (r * 0.99, z + 0.03)], 10, STONE, (x, y, 0), False)
    block(s, (-2.7, hy - 2.1, 0.3), (0.7, 0.62, 0.6), WOOD_PALE, 0.3, 0.03)
    for i in range(4):
        r = 0.3 - i * 0.02
        lathe(s, [(r, i * 0.07), (r + 0.05, i * 0.07 + 0.035), (r, i * 0.07 + 0.07), (r - 0.08, i * 0.07 + 0.05)], 12, srgb(0xE3CFA0), (-1.8, hy - 2.5, 0), True)
    return s, g, pts


def hull(s, length, wide, deep, col, trim):
    """An open boat along x, floating at 0."""
    m, k = 15, 7
    t = np.linspace(-1, 1, m)
    v = []
    for q in t:
        w = wide / 2 * (1 - abs(q) ** (2.6 if q > 0 else 4.0)) ** 0.8 + 0.02
        keel = -deep * 0.45 * (1 - abs(q) ** 3) 
        top = deep * 0.55 + 0.28 * deep * abs(q) ** 2.4
        for j in range(k):
            a = -math.pi / 2 + (j / (k - 1) - 0.5) * math.pi
            v.append((q * length / 2 * (1 + 0.05 * (math.sin(a) + 1)), math.cos(a) * w, keel + (top - keel) * (1 + math.sin(a)) ** 0.8))
    f = [[i * k + j, i * k + j + 1, (i + 1) * k + j + 1, (i + 1) * k + j] for i in range(m - 1) for j in range(k - 1)]
    v = np.array(v)
    c = np.where((v[:, 2] > deep * 0.36)[:, None], np.array(trim), np.array(col))
    s.add(v, np.array(f), c)
    s.add(v * np.array([0.97, 0.93, 1]) + np.array([0, 0, 0.03]), np.array(f)[:, ::-1], np.broadcast_to(np.array(WOOD_PALE), v.shape))
    for x in (-0.24, 0.1, 0.36):
        block(s, (x * length, 0, deep * 0.32), (0.28, wide * 0.84, 0.05), WOOD_PALE, 0, 0.015)


def sailboat():
    s = Soup()
    hull(s, 5.6, 1.9, 1.0, WHITE, BLUE)
    lathe(s, [(0.075, 0.0), (0.05, 6.4), (0, 6.45)], 7, WOOD_PALE, (0.5, 0, 0), True)
    beam(s, (0.5, 0, 1.25), (-2.5, 0.34, 1.35), 0.08, WOOD_PALE)
    # Two sails, bellied by the wind.
    for (a, b, c), belly, col in ((((0.44, 0, 1.4), (-2.4, 0.33, 1.45), (0.46, 0, 6.2)), 0.42, WHITE), (((2.7, 0, 0.8), (0.75, 0.3, 1.1), (0.55, 0, 5.6)), 0.3, srgb(0xFF9A7A))):
        a, b, c = map(np.array, (a, b, c))
        n, v, f, idx = 6, [], [], {}
        for i in range(n + 1):
            for j in range(n + 1 - i):
                u, w = i / n, j / n
                idx[i, j] = len(v)
                v.append(a * (1 - u - w) + b * u + c * w + np.array([0, belly * 6 * u * (1 - u - w) + belly * 3 * u * w, 0]))
        for i in range(n):
            for j in range(n - i):
                f.append([idx[i, j], idx[i + 1, j], idx[i, j + 1]])
                if i + j < n - 1:
                    f.append([idx[i + 1, j], idx[i + 1, j + 1], idx[i, j + 1]])
        fan(s, v, f, np.broadcast_to(np.array(col), (len(v), 3)))
    return s


def rowboat():
    s = Soup()
    hull(s, 3.7, 1.35, 0.72, srgb(0x4FA39A), WHITE)
    for y in (-0.5, 0.5):
        beam(s, (-0.9, y, 0.45), (1.2, y * 1.25, 0.52), 0.05, WOOD_PALE)
    return s


def lighthouse():
    """White, two red bands, a gallery and a lamp that turns: (solid, glow, height of the lamp)."""
    s, g = Soup(), Soup()
    H = 21.0
    r = lambda z: 3.3 - 1.35 * (z / H) ** 0.85
    rows = [0, 0.02, 3.6, 3.61, 7.2, 7.21, 10.8, 10.81, 14.4, 14.41, 17.8, 17.81, H]
    prof = [(r(z), z, RED if 3.61 <= z <= 7.2 or 10.81 <= z <= 14.4 else WHITE) for z in rows[1:]]
    lathe(s, prof, 28, WHITE)
    lathe(s, [(4.7, -2.5), (4.5, 0.35), (4.2, 0.55), (3.2, 0.56)], 24, STONE_PALE, wob=0.02)
    rnd = np.random.default_rng(3)
    for i in range(34):
        a = i * math.tau / 34
        for k, z in enumerate((0.1, -0.5)):
            q = a + k * 0.09
            block(s, (math.cos(q) * 4.55, math.sin(q) * 4.55, z), (0.24, 0.78, 0.52), shade(STONE_PALE, rnd.uniform(0.8, 1.04)), q, 0.05, seed=i + k * 40)
    # Door and windows with lit panes.
    block(s, (3.25, 0, 1.75), (0.5, 1.5, 2.6), STONE_PALE, 0, 0.06)
    block(s, (3.47, 0, 1.65), (0.16, 1.05, 2.15), BLUE, 0, 0.03)
    block(s, (4.2, 0, 0.42), (1.6, 1.9, 0.3), STONE, 0, 0.05)
    for z, a in ((5.6, 0.5), (9.0, 2.4), (12.6, 4.3), (16.0, 0.2)):
        d = np.array([math.cos(a), math.sin(a)])
        block(s, (*(d * (r(z) + 0.02)), z), (0.26, 0.86, 1.25), STONE_PALE, a, 0.04)
        block(g, (*(d * (r(z) + 0.13)), z), (0.1, 0.52, 0.9), WHITE, a, 0.02)
    # Gallery.
    lathe(s, [(1.9, H - 0.5), (2.75, H - 0.05), (2.8, H + 0.16), (1.2, H + 0.18)], 28, STONE_PALE)
    for i in range(16):
        a = i * math.tau / 16
        beam(s, (math.cos(a) * 2.62, math.sin(a) * 2.62, H + 0.1), (math.cos(a) * 2.62, math.sin(a) * 2.62, H + 1.15), 0.07, RED)
    for z in (0.65, 1.12):
        lathe(s, [(2.58, H + z), (2.66, H + z), (2.66, H + z + 0.07), (2.58, H + z + 0.07), (2.58, H + z)], 28, RED, smooth_=False)
    # The lamp room.
    lathe(s, [(1.42, H + 0.15), (1.42, H + 0.8), (1.3, H + 0.82)], 12, WHITE, smooth_=False)
    lathe(g, [(0.0, H + 0.95), (0.62, H + 1.2), (0.72, H + 1.8), (0.62, H + 2.4), (0, H + 2.65)], 12, WHITE)
    for i in range(8):
        a = i * math.tau / 8
        beam(s, (math.cos(a) * 1.36, math.sin(a) * 1.36, H + 0.8), (math.cos(a) * 1.36, math.sin(a) * 1.36, H + 2.8), 0.08, RED)
    lathe(s, [(1.85, H + 2.72), (1.8, H + 2.9), (1.1, H + 3.7), (0.25, H + 4.3), (0.12, H + 4.4), (0.26, H + 4.66), (0, H + 4.95)], 20, RED)
    return s, g, H + 1.8


def scallop(size, col):
    s = Soup()
    n = 13
    v = [(0, 0, 0.02)]
    for i in range(n):
        a = math.radians(-68 + 136 * i / (n - 1))
        q = 1.0 if i % 2 == 0 else 0.93
        v += [(math.sin(a) * 0.55, math.cos(a) * 0.55, 0.2 if i % 2 == 0 else 0.15), (math.sin(a) * q, math.cos(a) * q, 0.03)]
    f = []
    for i in range(n - 1):
        j = 1 + i * 2
        f += [[0, j + 2, j], [j, j + 2, j + 3], [j, j + 3, j + 1]]
    c = np.array([np.array(col) * (0.8 if i == 0 or (i - 1) // 2 % 2 else 1.1) for i in range(len(v))])
    s.add(np.array(v) * size, np.array(f), np.clip(c, 0, 1))
    return s


def starfish(size, col):
    s = Soup()
    v = [(0, 0, 0.26)]
    for i in range(10):
        a = i * math.tau / 10
        r = 1.0 if i % 2 == 0 else 0.36
        v.append((math.cos(a) * r, math.sin(a) * r, 0.03))
    f = [[0, 1 + i, 1 + (i + 1) % 10] for i in range(10)]
    c = np.array([np.array(col) * 1.15] + [np.array(col) * (1.0 if i % 2 else 0.86) for i in range(10)])
    s.add(np.array(v) * size, np.array(f), np.clip(c, 0, 1))
    return s


def driftwood(seed):
    s = Soup()
    rnd = np.random.default_rng(seed)
    t = np.linspace(-1, 1, 9)
    grey = (srgb(0x9A8878), srgb(0xE6DACA))
    plants.tube(s, np.stack([t * 1.7, 0.22 * np.sin(t * 2.4 + seed), 0.13 + 0.09 * np.cos(t * 2)], 1), 0.17 - 0.07 * np.abs(t), grey, 8, lump=0.16, seed=seed)
    for x in rnd.uniform(-1, 1.2, 3):
        d = unit(np.array([rnd.uniform(-0.4, 0.8), rnd.uniform(-1, 1), rnd.uniform(0.3, 0.9)]))
        plants.tube(s, np.array([x, 0, 0.16]) + d * np.linspace(0, rnd.uniform(0.4, 0.8), 4)[:, None], np.array([0.07, 0.055, 0.04, 0.02]), grey, 5, seed=seed + 3)
    return s
