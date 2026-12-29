"""What one sees from the Bell Tree out to sea (#240): called by highbell.py with its helpers.

A garden on a natural arch, a causeway over the inlet's mouth, spires in the
surf, pale ledged cliffs, isles for the horizon, and broken arches and columns
for the land. Names ending in -rock wear the weathered stone of the coast
(src/world/anime/weathered.ts), the others Highbell's masonry.
"""
import math

import numpy as np

import houses
from build import lathe
from cove import bluff, boulder
from kit import Soup, srgb

PALE_ROCK = (srgb(0x5E6272), srgb(0xA7A29E), srgb(0xE6DED0))
GREY_ROCK = (srgb(0x555B6C), srgb(0x8F8E92), srgb(0xCBC6BE))


def cypress(H, s, x, y, z, h, seed):
    """A dark flame of a tree, ragged with leaves."""
    rnd = np.random.default_rng(seed)
    t = Soup()
    r = h * 0.1
    lathe(t, [(0.08, 0), (0.1, h * 0.08), (r * 0.8, h * 0.12), (r, h * 0.3), (r * 0.8, h * 0.6), (r * 0.4, h * 0.85), (0.01, h)], 9, srgb(0x2C5434), (x, y, z), wob=0.2, seed=seed)
    H.mark(t, 0.0)
    s.merge(t)
    leaves = Soup()
    for _ in range(int(26 + h * 5)):
        u = rnd.uniform(0.1, 0.97)
        a = rnd.uniform(0, math.tau)
        k = r * (1 - abs(u - 0.32) * 1.25) * 1.08
        q = np.array([x + math.cos(a) * k, y + math.sin(a) * k, z + u * h])
        houses.leaf(leaves, q, np.array([math.cos(a), math.sin(a), 0.5]) + rnd.normal(size=3) * 0.3, r * rnd.uniform(0.35, 0.6), srgb([0x376B3A, 0x4C7E3C, 0x274C34][rnd.integers(3)]), rnd.uniform(0, 6))
    leaves.c = [np.concatenate([c[:, :3], np.zeros((len(c), 1), np.float32)], 1) for c in leaves.c]
    s.merge(leaves)


def garden(H, put):
    """The arch in the rock (along x, 34 m) and the terrace somebody built on it."""
    r = Soup()
    bluff(r, 211, 7.6, 6.4, 17, (-13.5, 0, -4), 104, 60, PALE_ROCK)
    bluff(r, 217, 6.2, 5.6, 16.5, (12.5, 0.5, -4), 100, 60, PALE_ROCK)
    bluff(r, 223, 21.5, 6.6, 6.2, (-0.5, 0, 9.2), 150, 46, PALE_ROCK)
    for i, (x, y, k) in enumerate(((-22, -6, 2.2), (-7, -7, 1.6), (6, 7, 1.9), (19, -5, 2.4), (21, 4, 1.4))):
        boulder(r, 300 + i, (k * 1.3, k, k * 0.8), (x, y, -1.5), PALE_ROCK, 4)
    put("hb-garden-rock", r)
    s = Soup()
    box = H.box
    top = 16.6
    box(s, -20.5, 19.5, -6.2, 6.2, top - 1.4, top, H.STONE, 0.08)
    H.bands(s, -20.5, 19.5, -6.2, 6.2, top, 0.55, 0.16)
    # A rail, gone in places.
    rnd = np.random.default_rng(4)
    for y in (-6.1, 6.1):
        for i in range(26):
            x = -20 + i * 1.55
            if rnd.random() < 0.24:
                continue
            H.spin(s, [(0.2, top + 0.4), (0.12, top + 0.6), (0.24, top + 0.95), (0.12, top + 1.3)], 7, H.PALE, (x, y, 0))
        for x0, x1 in ((-20.4, -11), (-9.4, 3.2), (6, 19.4)):
            box(s, x0, x1, y - 0.28, y + 0.28, top + 1.3, top + 1.55, H.PALE, 0.04)
    for x in (-20.2, -10.2, 4.6, 19.2):
        for y in (-6.0, 6.0):
            box(s, x - 0.45, x + 0.45, y - 0.45, y + 0.45, top, top + 1.9, H.STONE, 0.05)
    # The gate that is left of a temple, and columns broken at different heights.
    t = Soup()
    H.arch_wall(t, -3.6, 3.6, 0, 7.6, -0.9, 0.9, [(0, 2.1, 3.7)], H.STONE, 16)
    for y in (-0.9, 0.9):
        g = -1 if y < 0 else 1
        H.arc(t, 0, 3.7, 2.1, 2.7, min(y, y + g * 0.14), max(y, y + g * 0.14), H.PALE, n=16)
    H.bands(t, -3.6, 3.6, -0.9, 0.9, 7.6, 0.4)
    s.merge(t, np.array([[1, 0, 0, 1.5], [0, 1, 0, 1.0], [0, 0, 1, top], [0, 0, 0, 1.0]]))
    for x, y, h in ((-15.5, 3.4, 5.2), (-15.5, -3.4, 3.1), (-11, 3.4, 5.2), (-11, -3.4, 1.6), (9.5, 3.4, 4.4), (13.5, 3.4, 2.2), (13.5, -3.4, 5.2)):
        H.column(s, x, y, top, top + h, 0.42)
    box(s, -16.2, -10.3, 2.8, 4.0, top + 5.2, top + 5.9, H.STONE, 0.06)
    for x, y, h, k in ((-18, 0.5, 6.4, 1), (-7.6, -3.2, 7.6, 2), (-6, 4, 5.6, 3), (7, -3.6, 8.2, 4), (11.2, 0, 6.6, 5), (17, 2.6, 7.2, 6), (17.6, -3.4, 5.2, 7)):
        cypress(H, s, x, y, top, h, k)
    H.greens(s, [(-13, 0, top + 0.6), (-3, -4.6, top + 0.5), (5, 4.4, top + 0.6), (15.4, 0.4, top + 0.5), (-19, -4.6, top + 0.4)], 1.3, 5)
    H.greens(s, [(-17, -6.7, top - 1.6), (-6, -6.8, top - 1.4), (2.5, -6.8, top - 1.9), (12, -6.7, top - 1.5), (-10, 6.8, top - 1.6), (8, 6.8, top - 1.6)], 1.1, 9)
    for x, w, h, k in ((-18, 2.2, 5, 1), (-8.5, 2.6, 7, 2), (0.5, 1.8, 4, 3), (10.5, 2.4, 6, 4), (16.5, 1.8, 5, 5)):
        H.ivy(s, x, -6.55, top - h - 0.4, w, h, 40 + k)
    put("hb-garden", s)


def causeway(H, put):
    """Fifteen metres of low road over the water (along x, its deck at z = 0), on a foot of rock; and where it broke off."""
    r = Soup()
    for i, (x, k) in enumerate(((-6, 2.4), (-1.6, 1.8), (2.6, 2.5), (6.6, 1.9))):
        boulder(r, 340 + i, (k * 1.25, 3.4, 2.1), (x, 0.2 * (-1) ** i, -3.6), PALE_ROCK, 4)
    put("hb-causeway-rock", r)
    s = Soup()
    H.arch_wall(s, -7.5, 7.5, -7, -0.2, -2.3, 2.3, [(-4.9, 1.45, -3.1), (0, 1.45, -3.1), (4.9, 1.45, -3.1)], H.STONE, 10, False)
    H.quad(s, (-7.5, -2.5, 0), (7.5, -2.5, 0), (7.5, 2.5, 0), (-7.5, 2.5, 0), H.SLAB, (0, 0, 1))
    for y in (-1, 1):
        H.box(s, -7.5, 7.5, min(y * 2.2, y * 2.65), max(y * 2.2, y * 2.65), -0.45, 0.16, H.PALE, 0.05)
        for i in range(5):
            x = -6 + i * 3
            H.box(s, x - 0.16, x + 0.16, y * 2.4 - 0.16, y * 2.4 + 0.16, 0.1, 1.35, H.WOOD, 0.03)
    put("hb-causeway", s)


def spires(put):
    r = Soup()
    for i, (x, y, rx, h, lean) in enumerate(((0, 0, 4.6, 36, 0.02), (8.6, 2.5, 3.2, 22, -0.03), (-8, 1.5, 3.4, 25, 0.05), (4.4, -6.5, 2.4, 13, 0.02), (-12.5, -4, 2.4, 12, 0.0), (14, -3, 2.0, 9, 0.03))):
        # Narrow toward the top: two storeys, the upper one slimmer.
        bluff(r, 401 + i * 7, rx, rx * 0.86, h * 0.62, (x, y, -4), 64, 50, PALE_ROCK, lean)
        bluff(r, 402 + i * 7, rx * 0.66, rx * 0.58, h * 0.58, (x + lean * h * 0.6, y, h * 0.62 - 5.6), 56, 46, PALE_ROCK, lean)
        if h > 20:
            bluff(r, 403 + i * 7, rx * 0.36, rx * 0.33, h * 0.24, (x + lean * h, y, h * 1.12 - 5.4), 40, 30, PALE_ROCK, lean)
    put("hb-spires-rock", r)


def cliff(put):
    """A headland of pale ledges, 80 m along x, grass on every step."""
    r = Soup()
    for i, (x, y, rx, ry, h) in enumerate(((0, 0, 26, 17, 20), (-21, 3, 17, 13, 13), (22, 2, 18, 13, 14), (-4, 4, 17, 11, 29), (8, 5, 9, 7, 37), (-34, -1, 9, 8, 7), (36, -2, 10, 8, 8), (9, -13, 11, 6, 9), (-14, -12, 10, 6, 8))):
        bluff(r, 501 + i * 5, rx, ry, h, (x, y, -3), 96 if rx > 12 else 70, 52 if rx > 12 else 42, PALE_ROCK if i % 3 else GREY_ROCK)
    put("hb-cliff-rock", r)


def isle(put):
    """Land on the horizon, 300 m wide: broad steps, a few heads of rock."""
    r = Soup()
    rnd = np.random.default_rng(77)
    for i in range(11):
        u = (i / 10) * 2 - 1
        h = 34 * (1 - abs(u) ** 1.6) * rnd.uniform(0.6, 1.15) + 7
        k = rnd.uniform(24, 38)
        bluff(r, 601 + i * 3, k, 24, h, (u * 130 + rnd.uniform(-8, 8), rnd.uniform(-12, 12), -4), 44, 26, GREY_ROCK)
    put("hb-isle-rock", r)


def broken(H, put):
    """An arch whose crown has fallen, block by block, its stones in the grass; and three columns with their beam."""
    s = Soup()
    rnd = np.random.default_rng(12)
    for x, h in ((-4.6, 7.2), (4.6, 4.3)):
        z = -1.5
        while z < h:
            d = rnd.uniform(0.7, 1.0)
            jut = rnd.uniform(-0.07, 0.07)
            H.box(s, x - 1.15 + jut, x + 1.15 + jut, -1.1 + jut, 1.1, z, z + d - 0.03, H.STONE, 0.09)
            z += d
        if x < 0:
            H.box(s, x - 1.4, x + 1.4, -1.35, 1.35, 5.4, 5.9, H.BLUE, 0.04)
            H.box(s, x - 1.5, x + 1.5, -1.45, 1.45, 5.9, 6.3, H.PALE, 0.06)
    for i in range(6):
        # Wedge stones, still up on the taller side.
        a0, a1 = math.pi - i * 0.23, math.pi - (i + 1) * 0.23 + 0.012
        v = []
        for y in (-0.95, 0.95):
            for a, r in ((a0, 3.45), (a0, 4.75), (a1, 4.75), (a1, 3.45)):
                v.append((math.cos(a) * r, y, 6.6 + math.sin(a) * r))
        v = np.array(v)
        mid = v.mean(0)
        for q in ((0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)):
            H.quad(s, *[v[j] for j in q], H.STONE if i % 2 else H.STONE_D, v[list(q)].mean(0) - mid)
    for i in range(11):
        a, d = rnd.uniform(0, math.tau), rnd.uniform(1.5, 6.5)
        w = rnd.uniform(0.5, 1.15, 3)
        t = Soup()
        H.box(t, -w[0], w[0], -w[1] * 0.7, w[1] * 0.7, -w[2] * 0.5, w[2] * 0.5, H.STONE, 0.1)
        c, k = math.cos(a * 2), math.sin(a * 2)
        q = rnd.uniform(-0.35, 0.35)
        m = np.array([[c, -k, 0, math.cos(a) * d], [k, c, 0, math.sin(a) * d - 1], [0, 0, 1, 0.12], [0, 0, 0, 1.0]]) @ np.array([[1, 0, 0, 0], [0, math.cos(q), -math.sin(q), 0], [0, math.sin(q), math.cos(q), 0], [0, 0, 0, 1.0]])
        s.merge(t, m)
    H.greens(s, [(-4.6, 0, 8.3), (4.7, 0, 4.9), (-6.2, -1.2, 0.3), (3.2, -1.6, 0.3), (0.4, 1.4, 0.2)], 0.9, 21)
    H.ivy(s, -4.6, -1.2, 2.0, 1.9, 5.4, 22)
    H.ivy(s, 4.6, -1.2, 0.6, 1.8, 3.6, 23)
    put("hb-broken", s)
    s = Soup()
    H.box(s, -7.4, 7.4, -1.7, 1.7, -1.6, 0.35, H.STONE, 0.12)
    H.box(s, -7.0, 7.0, -1.3, 1.3, 0.35, 0.7, H.PALE, 0.08)
    for x, h in ((-5.6, 6.4), (-2.2, 6.4), (1.4, 3.4), (5.2, 1.7)):
        H.column(s, x, 0, 0.7, 0.7 + h, 0.56, 16)
    H.box(s, -6.7, -1.2, -0.8, 0.8, 7.1, 8.0, H.STONE, 0.08)
    H.box(s, -6.9, -1.4, -0.95, 0.95, 8.0, 8.35, H.PALE, 0.06)
    # The fallen one, in drums.
    for i in range(3):
        t = Soup()
        H.spin(t, [(0.001, 0), (0.54, 0), (0.54, 1.5), (0.001, 1.5)], 16, H.PALE)
        s.merge(t, np.array([[0.2, 0, 0.98, 1.6 + i * 1.9], [0, 1, 0, -3.1 - 0.35 * i], [-0.98, 0, 0.2, 0.45], [0, 0, 0, 1.0]]))
    H.greens(s, [(-6.2, -1.6, 0.6), (3.4, -1.7, 0.5), (6.8, 1, 0.6), (-3.8, 0, 8.6)], 0.8, 31)
    H.ivy(s, -5.6, -0.62, 2.2, 1.0, 4.2, 32)
    put("hb-columns", s)


def make(H, put):
    garden(H, put)
    causeway(H, put)
    spires(put)
    cliff(put)
    isle(put)
    broken(H, put)
