"""What one sees from the Bell Tree out to sea (#240): called by highbell.py with its helpers.

A garden on a natural arch, a causeway over the inlet's mouth, spires in the
surf, pale cliffs and isles for the horizon. Names ending in -rock wear the weathered stone of the coast
(src/world/anime/weathered.ts), the others Highbell's masonry.
"""
import math

import numpy as np

import houses
from build import lathe
from cove import boulder
from crag import crag, cut, join, skin
from kit import Soup, fbm, smooth, srgb

PALE_ROCK = (srgb(0x80849A), srgb(0xBDB7B2), srgb(0xF0E8DA))
BLUFF_ROCK = (srgb(0x66648C), srgb(0xA9A3B4), srgb(0xEFE4D4))
GREY_ROCK = (srgb(0x6A7084), srgb(0x9FA09E), srgb(0xD2CEC2))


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
    legs = [
        crag(211, (-14, 0, -4), 6.6, 6.2, 19.4, top=1.2, slope=(-0.05, 0.1), waist=0.22),
        crag(217, (13, 0.4, -4), 6.0, 5.8, 19.4, top=1.2, slope=(-0.05, 0.1), waist=0.26),
        crag(223, (-0.5, 0, 6.5), 20.6, 6.6, 9.0, top=1.4, slope=(-0.32, -0.02), m=10),
        crag(224, (-20, -2, -4), 4.6, 5.0, 10, top=0.3, slope=(0.1, 0.4)),
        crag(225, (19, 2, -4), 4.6, 5.0, 8, top=0.3, slope=(0.1, 0.4)),
    ]
    hole = lambda p: (np.sqrt(((p[:, 0] + 0.6) / 6.6) ** 2 + ((p[:, 2] - 2.4) / 8.6) ** 2) - 1) * 6.4
    skin(r, cut(join(legs, 1.0), hole, 1.2), (-28, -11, -4), (27, 11, 17.5), 0.62, PALE_ROCK, 21, flutes=0.6, rough=0.42, grain=4.5)
    for i, (x, y, k) in enumerate(((-22, -6, 2.2), (-7, -7, 1.6), (6, 7, 1.9), (19, -5, 2.4), (21, 4, 1.4))):
        boulder(r, 300 + i, (k * 1.3, k, k * 0.8), (x, y, -1.5), PALE_ROCK, 4)
    put("hb-garden-rock", r)
    s = Soup()
    box = H.box
    top = 16.6
    box(s, -20.5, 19.5, -6.2, 6.2, top - 1.4, top, H.STONE, 0.08)
    H.bands(s, -20.5, 19.5, -6.2, 6.2, top, 0.55, 0.16)
    # A rail all round.
    rnd = np.random.default_rng(4)
    for y in (-6.1, 6.1):
        for i in range(26):
            x = -20 + i * 1.55
            H.spin(s, [(0.2, top + 0.4), (0.12, top + 0.6), (0.24, top + 0.95), (0.12, top + 1.3)], 7, H.PALE, (x, y, 0))
        for x0, x1 in ((-20.4, 19.4),):
            box(s, x0, x1, y - 0.28, y + 0.28, top + 1.3, top + 1.55, H.PALE, 0.04)
    for x in (-20.2, -10.2, 4.6, 19.2):
        for y in (-6.0, 6.0):
            box(s, x - 0.45, x + 0.45, y - 0.45, y + 0.45, top, top + 1.9, H.STONE, 0.05)
    # The gate that is left of a temple, and two pairs of columns under their beams.
    t = Soup()
    H.arch_wall(t, -3.6, 3.6, 0, 7.6, -0.9, 0.9, [(0, 2.1, 3.7)], H.STONE, 16)
    for y in (-0.9, 0.9):
        g = -1 if y < 0 else 1
        H.arc(t, 0, 3.7, 2.1, 2.7, min(y, y + g * 0.14), max(y, y + g * 0.14), H.PALE, n=16)
    H.bands(t, -3.6, 3.6, -0.9, 0.9, 7.6, 0.4)
    s.merge(t, np.array([[1, 0, 0, 1.5], [0, 1, 0, 1.0], [0, 0, 1, top], [0, 0, 0, 1.0]]))
    for x, y, h in ((-15.5, 3.4, 5.2), (-11, 3.4, 5.2), (9.5, 3.4, 5.2), (14, 3.4, 5.2)):
        H.column(s, x, y, top, top + h, 0.42)
    box(s, -16.2, -10.3, 2.8, 4.0, top + 5.2, top + 5.9, H.STONE, 0.06)
    box(s, 8.8, 14.7, 2.8, 4.0, top + 5.2, top + 5.9, H.STONE, 0.06)
    for x, y, h, k in ((-18, 0.5, 6.4, 1), (-7.6, -3.2, 7.6, 2), (-6, 4, 5.6, 3), (7, -3.6, 8.2, 4), (11.2, 0, 6.6, 5), (17, 2.6, 7.2, 6), (17.6, -3.4, 5.2, 7)):
        cypress(H, s, x, y, top, h, k)
    # Broad crowns between them, on bent stems.
    for i, (x, y, h, k) in enumerate(((-12.6, 0.6, 4.6, 2.3), (-3.4, -2.6, 5.4, 2.6), (6.2, 2.6, 4.8, 2.4), (13.4, 1.4, 5.2, 2.6), (18, -1.6, 3.8, 1.8))):
        lathe(s, [(0.34, -0.1), (0.22, h * 0.4), (0.18, h)], 7, srgb(0x6B5446), (x, y, top), wob=0.12, seed=70 + i)
        H.greens(s, [(x, y, top + h), (x + k * 0.7, y + 0.5, top + h - 0.5), (x - k * 0.7, y - 0.4, top + h - 0.3)], k * 0.75, 60 + i)
    H.greens(s, [(-13, 0, top + 0.6), (-3, -4.6, top + 0.5), (5, 4.4, top + 0.6), (15.4, 0.4, top + 0.5), (-19, -4.6, top + 0.4)], 1.3, 5)
    H.greens(s, [(-17, -6.7, top - 1.6), (-6, -6.8, top - 1.4), (2.5, -6.8, top - 1.9), (12, -6.7, top - 1.5), (-10, 6.8, top - 1.6), (8, 6.8, top - 1.6)], 1.1, 9)
    for x, w, h, k in ((-18, 2.2, 5, 1), (-8.5, 2.6, 7, 2), (0.5, 1.8, 4, 3), (10.5, 2.4, 6, 4), (16.5, 1.8, 5, 5)):
        H.ivy(s, x, -6.55, top - h - 0.4, w, h, 40 + k)
    put("hb-garden", s)


def causeway(H, put):
    """Fifteen metres of low road over the water (along x, its deck at z = 0), on a foot of rock; and where it broke off."""
    r = Soup()
    for i, (x, k) in enumerate(((-6, 2.4), (-1.6, 1.8), (2.6, 2.5), (6.6, 1.9))):
        boulder(r, 340 + i, (k * 1.25, 3.3, 1.7), (x, 0.2 * (-1) ** i, -4.3), PALE_ROCK, 4)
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
    """Hewn fingers of pale rock, leaning on each other."""
    r = Soup()
    f = [crag(401 + i * 7, (x, y, -5), rx, rx * 0.84, h + 5, top=top, slope=(0.03, 0.13), m=7, lean=(lean, 0.01), crown=(1.2, 3.2)) for i, (x, y, rx, h, lean, top) in enumerate((
        (0, 0, 6.0, 37, 0.01, 0.16), (-2.6, 3.4, 4.8, 28, -0.03, 0.2), (8.4, 2.5, 4.2, 23, -0.04, 0.2), (-8.6, 1.0, 4.4, 26, 0.05, 0.2), (4.6, -5.4, 3.6, 14, 0.02, 0.3), (-13.6, -3, 3.4, 12, 0.04, 0.3), (15.5, -2, 3.0, 9, -0.03, 0.3), (0, 0, 13, 3.4, 0, 0.7)))]
    skin(r, join(f, 0.9), (-20, -14, -4), (22, 13, 39), 0.72, PALE_ROCK, 40, flutes=0.75, rough=0.5, grain=5.0)
    put("hb-spires-rock", r)


def cliff(put):
    """A headland of pale slabs, 90 m along x, that lean on a grassy back; one finger stands out of it."""
    r = Soup()
    f = [crag(501 + i * 5, (x, y, -5), rx, ry, h + 5, top=top, slope=slope, m=8, crown=(0.35, 1.1)) for i, (x, y, rx, ry, h, top, slope) in enumerate((
        (0, 3, 27, 16, 15, 0.7, (0.2, 0.7)), (-20, 2, 18, 13, 17, 0.12, (0.25, 0.8)), (22, 4, 19, 13, 13, 0.6, (0.2, 0.7)), (-5, 4, 16, 11, 25, 0.1, (0.2, 0.7)),
        (10, 7, 7.5, 6.4, 38, 0.2, (0.05, 0.16)), (16, 5, 6, 5, 25, 0.2, (0.05, 0.2)), (-37, -1, 11, 8, 8, 0.2, (0.3, 0.9)), (39, 0, 12, 9, 7, 0.3, (0.3, 0.9)), (9, -13, 13, 8, 9, 0.2, (0.3, 0.9)), (-13, -11, 12, 7, 11, 0.1, (0.3, 0.9))))]
    skin(r, join(f, 1.6), (-54, -26, -4), (56, 26, 42), 1.15, PALE_ROCK, 50, flutes=1.0, rough=0.8, grain=9.0)
    put("hb-cliff-rock", r)


def isle(put):
    """Land on the horizon, 340 m wide: long soft backs that end in a pale edge, a few heads of rock."""
    r = Soup()

    def f(p):
        x, y, z = p.T
        q = np.stack([x, y], -1)
        d = np.sqrt((x / 158) ** 2 + (y / 40) ** 2) + 0.24 * fbm(q / 60, 1.0, 4, 71)
        back = 7 + 25 * np.exp(-(((x + 34) / 62) ** 2)) + 13 * np.exp(-(((x - 78) / 34) ** 2)) + 9 * fbm(q / 38, 1.0, 4, 72)
        return (z + 6 - (back + 6) * smooth(d, 1.0, 0.62)) * 0.6

    heads = [crag(601 + i, (x, y, -5), k, k * 0.8, h + 5, top=0.2, slope=(0.1, 0.4)) for i, (x, y, k, h) in enumerate(((-150, 0, 11, 14), (124, -6, 12, 24), (140, 4, 8, 13), (-62, -26, 14, 21)))]
    skin(r, join([f, *heads], 3.0), (-184, -52, -4), (184, 52, 48), 3.6, GREY_ROCK, 60, flutes=1.6, rough=1.8, grain=22.0)
    put("hb-isle-rock", r)


def outcrops(put):
    """The big rocks beside the road, about 1.7 units across: scaled where they stand. One leaning wall with slabs at its foot, one tumble, one low table."""
    kinds = {
        "a": [(0, 0, 1.2, 0.9, 1.6, 0.12, (0.05, 0.4)), (0.95, 0.35, 0.75, 0.62, 0.85, 0.3, (0.1, 0.6)), (-0.95, -0.3, 0.62, 0.55, 0.62, 0.2, (0.2, 0.7)), (0.35, -0.95, 0.46, 0.38, 0.42, 0.3, (0.2, 0.7))],
        "b": [(0, 0, 0.85, 0.75, 1.0, 0.25, (0.1, 0.5)), (0.8, -0.45, 0.45, 0.42, 0.5, 0.2, (0.2, 0.6)), (-0.7, 0.5, 0.4, 0.36, 0.36, 0.2, (0.2, 0.6))],
        "c": [(0, 0, 1.35, 1.0, 0.7, 0.75, (0.1, 0.5)), (-0.4, 0.25, 0.8, 0.6, 1.0, 0.4, (0.1, 0.5)), (1.1, 0.5, 0.4, 0.36, 0.4, 0.2, (0.2, 0.6))],
    }
    for n, (k, bodies) in enumerate(kinds.items()):
        r = Soup()
        f = [crag(701 + n * 20 + i, (x, y, -0.5), rx, ry, h + 0.5, top=top, slope=(slope[0] - 0.12, slope[1]), m=6, soft=0.015, crown=(0.5, 2.2), lean=((0.34, -0.18, 0.2, -0.1)[i], (0.1, 0.16, -0.14, 0)[i])) for i, (x, y, rx, ry, h, top, slope) in enumerate(bodies)]
        skin(r, join(f, 0.05), (-2.2, -2.0, -0.5), (2.2, 2.0, 1.9), 0.075, PALE_ROCK, 80 + n, flutes=0.05, rough=0.05, grain=0.8)
        put(f"hb-outcrop-{k}-rock", r)
    # The cliff that leans over the road (video, second 45): great worn blocks shoulder to shoulder, slabs slid to the foot (+y).
    r = Soup()
    f = [crag(771 + i * 3, (x, y, -0.4), rx, ry, h + 0.4, top=top, slope=slope, m=7, soft=0.07, crown=(0.4, 1.3), lean=(0.02 * (-1) ** i, -0.05)) for i, (x, y, rx, ry, h, top, slope) in enumerate((
        (-0.5, -0.1, 0.78, 0.7, 1.5, 0.45, (0.02, 0.2)), (0.45, -0.15, 0.68, 0.66, 1.28, 0.5, (0.02, 0.22)), (-1.2, -0.05, 0.5, 0.6, 1.05, 0.4, (0.05, 0.3)), (1.1, -0.1, 0.5, 0.52, 0.85, 0.4, (0.1, 0.4)),
        (0.0, -0.6, 1.2, 0.6, 1.1, 0.6, (0.2, 0.6)), (0.05, 0.42, 0.42, 0.3, 0.72, 0.3, (0.1, 0.4)), (-0.72, 0.5, 0.36, 0.26, 0.46, 0.3, (0.1, 0.5)), (0.75, 0.42, 0.34, 0.26, 0.42, 0.3, (0.15, 0.5)), (-0.3, 0.62, 0.2, 0.17, 0.2, 0.3, (0.2, 0.6)), (1.4, 0.3, 0.24, 0.2, 0.24, 0.3, (0.2, 0.6))))]
    skin(r, join(f, 0.025), (-1.95, -1.45, -0.3), (1.95, 1.0, 1.75), 0.05, BLUFF_ROCK, 95, flutes=0.05, rough=0.03, grain=0.6)
    put("hb-outcrop-d-rock", r)


def make(H, put):
    outcrops(put)
    garden(H, put)
    causeway(H, put)
    spires(put)
    cliff(put)
    isle(put)
