"""What stands round the academy's quadrangle (#272); called by caldrath_academy.py.

`cd-campus`: on the left of the school the training hall one walks into, the drill ground and the lists; on its right the
library, refectory and dormitory, an indoor riding hall one walks into, the stables; the park's pond and its open-air class.
Same frame as the academy: the front looks to -y.
"""
import math

import numpy as np

import caldrath_academy as ac
import caldrath_castle as cc
from caldrath_academy import BRICKS, I, IRON, PINE, both, brick, dormer, roof, turret
from caldrath_castle import FLOOR, GOLD, IVORY, PALE, SLATE, SLATE_P, STONE, STONE_S, WARM, WOOD, banner, moulding, pointed, put, quad, shade, spin, srgb, tint, turned, wall
from kit import Soup

SAND = (*srgb(0xDCC08C), 0.0)
PLANK = (*srgb(0xA9794C), 0.0)
PLANK_D = (*srgb(0x8B5F3A), 0.0)
STRAW = (*srgb(0xC9AE7C), 0.0)
SWORD = (*srgb(0xCFA66B), 0.0)
BLUE = (*srgb(0x35538F), 0.0)
CREAM = (*srgb(0xF1E6CC), 0.0)
HOUSES = [BLUE, (*srgb(0xA33A35), 0.0), (*srgb(0x6A4590), 0.0), (*srgb(0xC58C2E), 0.0), PINE]


# What the game lays round these pieces, in this frame: walks (from, to, half width), round places (x, y, radius), trees, people.
PATHS = [
    ((0, -62), (0, -15), 5.0), ((0, 18), (0, 44), 5.0),
    ((-46, -32.5), (46, -32.5), 2.8), ((-46, 39.3), (46, 39.3), 4.2),
    ((-45.5, -33), (-45.5, 42), 2.9), ((45.5, -33), (45.5, 42), 2.9),
    ((-74, 3.5), (-16, 3.5), 2.8), ((16, 3.5), (74, 3.5), 2.8),
    ((12, 9), (19, 14), 3.0), ((4, 22), (16, 21), 2.4), ((-4, 22), (-20, 18), 2.0),
    ((-70, -43), (-70, 79), 3.0), ((70, -43), (70, 79), 3.0),
    ((-113, 6.0), (-70, 6.0), 3.6),
    ((70, -7), (113, -7), 2.6), ((97, -43), (97, -7), 3.0),
    ((70, 38.5), (113, 38.5), 2.4), ((103.8, 38.5), (103.8, 73), 2.1),
]
ROUNDS = [(0, 1.5, 17.6), (95, 17, 20.0), (29, 20.5, 14.2)]
TREES = [
    *((sg * x, y, k) for sg in (-1, 1) for x, y, k in ((13, -24, "a"), (27, -25, "b"), (38, -20, "a"), (25, -11, "a"), (37, -5, "b"), (14, 48.5, "c"), (24, 47.5, "c"), (37, 47.5, "c"), (75, -20, "a"), (74, 32 if sg > 0 else 24, "a"), (73.8, 62, "b"))),
    (-11, 31, "b"), (-41, 9.5, "b"), (-41, 32, "a"), (10, 32, "b"), (-6.2, 3.2, "c"),
]
PEOPLE = [(1.5, -20), (-3, -24), (-28.2, 16.2), (-32, 25), (-28, 26), (-25, 24), (25, 16), (21, 18), (6, 40), (-9, 39), (45, -9), (-46, 14), (95, -3), (97, -22)]


def post(s, x, y):
    """A straw man to strike."""
    spin(s, [(0.2, -0.4), (0.18, 2.1)], 7, WOOD, (x, y, 0))
    spin(s, [(0.33, 0.9), (0.37, 1.3), (0.33, 1.75)], 8, STRAW, (x, y, 0))
    brick(s, turned(0, x, y), -0.85, 0.85, -0.08, 0.08, 1.42, 1.58, WOOD)
    spin(s, [(0.02, 1.95), (0.2, 2.05), (0.2, 2.35), (0.02, 2.45)], 7, STRAW, (x, y, 0))


def rack(s, M, long=5.2):
    for z in (0.45, 1.35):
        brick(s, M, -long / 2, long / 2, -0.08, 0.08, z, z + 0.12, WOOD)
    for x in (-long / 2, long / 2):
        brick(s, M, x - 0.08, x + 0.08, -0.35, 0.35, 0, 1.6, WOOD)
    for i in range(int(long / 0.46)):
        x = -long / 2 + 0.3 + i * 0.46
        brick(s, M, x - 0.04, x + 0.04, -0.17, -0.1, 0.15, 1.55, SWORD)
        brick(s, M, x - 0.15, x + 0.15, -0.19, -0.08, 1.2, 1.27, PLANK_D)


def target(s, x, y):
    for k in (-1, 1):
        quad(s, (x + k * 0.6, y + 0.1, 0), (x + k * 0.72, y + 0.1, 0), (x + k * 0.12, y + 0.02, 2.0), (x, y + 0.02, 2.0), WOOD, (0, -1, 0))
    for r, c, o in ((0.78, CREAM, 0), (0.56, (*srgb(0x35538F), 0.0), 0.02), (0.34, (*srgb(0xB23A35), 0.0), 0.04), (0.14, GOLD, 0.06)):
        a = np.linspace(0, math.tau, 18, endpoint=False)
        v = np.concatenate([[(x, y - o, 1.3)], np.stack([x + np.cos(a) * r, np.full(18, y - o), 1.3 + np.sin(a) * r], 1)])
        s.add(v, [[0, 1 + i, 1 + (i + 1) % 18] for i in range(18)], c, n=np.tile([0, -1.0, 0], (19, 1)))


def shed(s, x0, x1, y0, y1, eave, rise, ends, sides, floor, boards, spine):
    """A wide house of one room under open timber that one walks into. Holes as in `wall`; its ridge runs along y."""
    cx, cy, half, long = (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, y1 - y0
    for deg, y, wide, holes in ((0, -long / 2, 2 * half, ends), (180, -long / 2, 2 * half, ends), (90, -half, long, sides), (-90, -half, long, sides)):
        q = Soup()
        n = 3 if ac.LITE else 6
        # The long walls end a finger's breadth behind the gables'.
        k = 0.03 if deg in (90, -90) else 0.0
        wall(q, -wide / 2 + k, wide / 2 - k, -4, eave - k, y, y + 0.9, holes, BRICKS, n=n)
        for cx_, hw, foot, spring, r in holes:
            moulding(q, cx_, hw, max(foot, 0), spring, r, y, 0.3, 0.2, PALE, n)
        brick(q, I, -wide / 2 - 0.3, wide / 2 + 0.3, y - 0.3, y + 1.1, eave - 0.6, eave, PALE)
        edges = sorted([-wide / 2] + [(a[0] + b[0]) / 2 for a, b in zip(holes, holes[1:])] + [wide / 2])
        for u in edges[1:-1] if deg in (0, 180) else edges:
            ac.buttress(q, u, y, 2.0, eave - 1.2, 0.5, horned=deg in (90, -90))
        s.merge(q, turned(deg, cx, cy))
    roof(s, turned(90, cx, cy), -long / 2 - 0.6, long / 2 + 0.6, half, eave, rise, spine=spine, horns=True, sides=8)
    # Stone ribs lie over the slates, a claw at each foot.
    m = 2 if ac.LITE else max(3, round(long / 12))
    for i in range(m):
        y = y0 + (i + 1) * long / (m + 1)
        for sg in (-1, 1):
            a, b = np.array([cx + sg * (half + 1.0), y, eave - 0.35]), np.array([cx, y, eave + rise + 0.55])
            o, d = np.array([0, 0.55, 0]), np.array([0, 0, 0.7])
            quad(s, a - o, a + o, b + o, b - o, PALE, (sg * rise, 0, half))
            for k in (-1, 1):
                quad(s, a + o * k, b + o * k, b + o * k - d, a + o * k - d, PALE, (0, k, 0))
            quad(s, a - o, a + o, a + o - d, a - o - d, PALE, (sg, 0, 0))
    # Seen from inside: boards under the slates, stone in the gables.
    for sg in (-1, 1):
        quad(s, (cx + sg * (half + 0.6), y0, eave - 0.6), (cx + sg * (half + 0.6), y1, eave - 0.6), (cx, y1, eave + rise - 0.25), (cx, y0, eave + rise - 0.25), boards, (-sg * rise, 0, -half))
    for y, k in ((y0 + 0.9, 1), (y1 - 0.9, -1)):
        s.add(np.array([(x0, y, eave - 0.4), (x1, y, eave - 0.4), (cx, y, eave + rise - 0.2)]), [[0, 1, 2]], tint(BRICKS, 0.8), n=np.tile([0, float(k), 0], (3, 1)))
    quad(s, (x0, y0, 0.16), (x1, y0, 0.16), (x1, y1, 0.16), (x0, y1, 0.16), floor, (0, 0, 1))


def frames(s, x0, x1, y0, y1, eave, rise, n):
    """Timber frames under a shed's roof, ribs of the beast one stands in."""
    cx, half, long = (x0 + x1) / 2, (x1 - x0) / 2, y1 - y0
    for i in range(1, n):
        y = y0 + i * long / n
        brick(s, I, x0 + 0.9, x1 - 0.9, y - 0.22, y + 0.22, eave - 0.4, eave + 0.1, WOOD)
        quad(s, (x0 + 0.9, y - 0.22, eave - 0.4), (x1 - 0.9, y - 0.22, eave - 0.4), (x1 - 0.9, y + 0.22, eave - 0.4), (x0 + 0.9, y + 0.22, eave - 0.4), tint(WOOD, 0.8), (0, 0, -1))
        brick(s, I, cx - 0.2, cx + 0.2, y - 0.2, y + 0.2, eave, eave + rise - 0.4, WOOD)
        for sg in (-1, 1):
            brick(s, turned(0, cx + sg * (half - 1.15), y), -0.25, 0.25, -0.25, 0.25, 0, eave, WOOD)
            for (xa, za), (xb, zb) in (((half - 1.0, eave - 2.9), (half - 4.6, eave - 0.3)), ((half - 0.6, eave + 0.3), (0.2, eave + rise - 0.7)), ((half * 0.5, eave + 0.1), (0.2, eave + rise * 0.55))):
                for k in (-1, 1):
                    quad(s, (cx + sg * xa, y + k * 0.16, za), (cx + sg * xb, y + k * 0.16, zb), (cx + sg * xb, y + k * 0.16, zb + 0.45), (cx + sg * xa, y + k * 0.16, za + 0.45), WOOD, (0, k, 0))
                quad(s, (cx + sg * xa, y - 0.16, za), (cx + sg * xb, y - 0.16, zb), (cx + sg * xb, y + 0.16, zb), (cx + sg * xa, y + 0.16, za), WOOD, (0, 0, -1))


def training_hall(s, w):
    """Thirty-six metres by fifty-eight under open timber: four wide doors, a sprung floor with a ring, a gallery to watch from."""
    x0, x1, y0, y1, eave, rise = -114.0, -78.0, 11.5, 69.5, 10.8, 12.5
    cx, cy, half, long = (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, y1 - y0
    ends = [(-11.6, 1.8, 1.5, 4.4, 2.6), (0, 4.0, -4, 4.0, 4.2), (11.6, 1.8, 1.5, 4.4, 2.6)]
    sides = [(u, 2.4, -4 if u == 0 else 1.0, 4.2, 3.2) for u in (-24.0, -16.0, -8.0, 0, 8.0, 16.0, 24.0)]
    shed(s, x0, x1, y0, y1, eave, rise, ends, sides, PLANK, PLANK_D, 2.4)
    for deg in (0, 180):
        q = Soup()
        cc.crest(q, I, 0, -long / 2 - 0.95, eave + 4.2, 5.2)
        for sg in (-1, 1):
            banner(q, I, sg * 6.4, eave + 6.6, 2.1, 5.4, y=-long / 2 - 0.95)
        s.merge(q, turned(deg, cx, cy))
    if ac.LITE:
        return
    frames(s, x0, x1, y0, y1, eave, rise, 7)
    for i in range(1, 7, 2):
        y = y0 + i * long / 7
        for sg in (-1, 1):
            spin(w, [(0.001, eave - 2.1), (0.36, eave - 1.7), (0.28, eave - 1.0), (0.001, eave - 0.9)], 6, WARM, (cx + sg * 6, y, 0), smooth_=False)
            brick(s, turned(0, cx + sg * 6, y), -0.03, 0.03, -0.03, 0.03, eave - 1.0, eave - 0.3, IRON)
    # Boards of the floor, the ring, mats.
    for x in np.arange(x0 + 2, x1 - 0.5, 1.7):
        quad(s, (x - 0.03, y0 + 1, 0.175), (x + 0.03, y0 + 1, 0.175), (x + 0.03, y1 - 1, 0.175), (x - 0.03, y1 - 1, 0.175), PLANK_D, (0, 0, 1))
    a = np.linspace(0, math.tau, 41)
    for r0, r1, c in ((8.0, 8.5, CREAM), (5.9, 6.0, CREAM)):
        for p, q in zip(a, a[1:]):
            quad(s, *[(cx + math.cos(t) * r, cy + math.sin(t) * r, 0.19) for t, r in ((p, r0), (q, r0), (q, r1), (p, r1))], c, (0, 0, 1))
    cc.crest(s, np.array([[1, 0, 0, cx], [0, 0, 1, cy], [0, 1, 0, 0.19], [0, 0, 0, 1.0]]), 0, 0, 0, 8.6, CREAM)
    for sg in (-1, 1):
        for i in range(4):
            post(s, cx + sg * 10.4, y0 + 6 + i * 3.6)
            y = y1 - 8 - i * 3.8
            brick(s, turned(0, cx + sg * 10.0, y), -2.1, 2.1, -1.3, 1.3, 0.1, 0.3, PINE)
        rack(s, turned(90, cx + sg * 15.6, cy + 8.0 * sg))
        rack(s, turned(90, cx + sg * 15.6, cy - 16.0 * sg))
    # The gallery over the back door.
    brick(s, I, x0 + 0.9, x1 - 0.9, y1 - 5.4, y1 - 0.9, 5.2, 5.5, PLANK_D)
    quad(s, (x0 + 0.9, y1 - 5.4, 5.2), (x1 - 0.9, y1 - 5.4, 5.2), (x1 - 0.9, y1 - 0.9, 5.2), (x0 + 0.9, y1 - 0.9, 5.2), PLANK_D, (0, 0, -1))
    for x in np.arange(x0 + 2, x1 - 1, 0.7):
        brick(s, turned(0, x, y1 - 5.3), -0.06, 0.06, -0.06, 0.06, 5.5, 6.4, WOOD)
    brick(s, I, x0 + 0.9, x1 - 0.9, y1 - 5.42, y1 - 5.18, 6.4, 6.54, WOOD)
    for x in (cx - 9, cx + 9):
        brick(s, turned(0, x, y1 - 5.2), -0.2, 0.2, -0.2, 0.2, 0, 5.2, WOOD)


def riding_hall(s, w):
    """For wet days and first falls: a floor of sand under timber, a kicking board round it, the great doors open."""
    x0, x1, y0, y1, eave, rise = 77.0, 101.0, 42.0, 72.5, 8.6, 9.0
    cx, cy, long = (x0 + x1) / 2, (y0 + y1) / 2, y1 - y0
    ends = [(-7.6, 1.2, 1.6, 3.6, 1.9), (0, 3.4, -4, 3.4, 3.6), (7.6, 1.2, 1.6, 3.6, 1.9)]
    sides = [(u, 2.0, 2.2, 4.2, 2.4) for u in (-11.4, -3.8, 3.8, 11.4)]
    shed(s, x0, x1, y0, y1, eave, rise, ends, sides, SAND, PLANK_D, 1.8)
    for deg in (0, 180):
        q = Soup()
        cc.crest(q, I, 0, -long / 2 - 0.95, eave + 2.8, 3.8)
        s.merge(q, turned(deg, cx, cy))
    if ac.LITE:
        return
    frames(s, x0, x1, y0, y1, eave, rise, 4)
    for sg in (-1, 1):
        brick(s, I, *sorted((cx + sg * 11.1, cx + sg * 10.9)), y0 + 0.9, y1 - 0.9, 0, 1.5, PLANK)
    for i, y in enumerate((y0 + 9, y0 + 16, y0 + 23)):
        # Bars to jump.
        for x in (cx - 2.4, cx + 2.4):
            brick(s, turned(0, x, y), -0.1, 0.1, -0.3, 0.3, 0, 1.5, CREAM)
        for z in (0.55, 0.95):
            for k in range(4):
                brick(s, I, cx - 2.4 + k * 1.2, cx - 1.2 + k * 1.2, y - 0.06, y + 0.06, z, z + 0.12, CREAM if (k + i) % 2 else PINE)


YARD = (-114.0, -76.0, -43.0, 1.0)


def drill_ground(s):
    """Sand for the drill, and beyond a low rail the lists: a tilt for the lances, a stand for those who watch."""
    x0, x1, y0, y1 = YARD
    quad(s, (x0, y0, 0.2), (x1, y0, 0.2), (x1, y1, 0.2), (x0, y1, 0.2), SAND, (0, 0, 1))
    for a, b, c, d in ((x0, x1, y0 - 0.3, y0), (x0, x1, y1, y1 + 0.3), (x0 - 0.3, x0, y0, y1), (x1, x1 + 0.3, y0, y1)):
        brick(s, I, a, b, c, d, -0.8, 0.32, PALE)
    # The tilt, hung with the school's cloth.
    m = 5 if ac.LITE else 16
    long = 32.0
    for i in range(m):
        xa, xb = -111 + i * long / m, -111 + (i + 1) * long / m
        for k in (-1, 1):
            quad(s, (xa, -28 + k * 0.12, 0.45), (xb, -28 + k * 0.12, 0.45), (xb, -28 + k * 0.12, 1.55), (xa, -28 + k * 0.12, 1.55), CREAM if i % 2 else PINE, (0, k, 0))
    brick(s, I, -111.2, -78.8, -28.18, -27.82, 1.5, 1.68, WOOD)
    # The stand along the outer wall, three rows under a striped sail between horns.
    for i in range(3):
        brick(s, I, -108, -82, -42.6, -38.6 - i * 1.2, 0.2 + i * 0.28, 0.48 + i * 0.28, PLANK if i % 2 else PLANK_D)
    n = 4 if ac.LITE else 10
    for i in range(n):
        xa, xb = -109 + i * 28 / n, -109 + (i + 1) * 28 / n
        for z, sg in ((0, 1), (-0.05, -1)):
            c = PINE if i % 2 else CREAM
            quad(s, (xa, -43.0, 5.6 + z), (xb, -43.0, 5.6 + z), (xb, -38.0, 4.5 + z), (xa, -38.0, 4.5 + z), c if sg > 0 else tint(c, 0.75), (0, 0.2 * sg, sg))
    for x in (-109, -99.7, -90.3, -81):
        spin(s, [(0.16, 0), (0.12, 4.6)], 5, WOOD, (x, -38.1, 0))
        spin(s, [(0.2, 0), (0.16, 5.7)], 5, WOOD, (x, -42.9, 0))
        ac.claw(s, (x, -42.9, 5.5), (0, -1), 1.9, 0.24, 0.35)
    if ac.LITE:
        return
    for x in np.linspace(x0 + 2, x1 - 2, 9):
        if abs(x + 95) > 3:
            brick(s, turned(0, x, -19), -0.12, 0.12, -0.12, 0.12, 0, 1.3, WOOD)
    for a, b in ((x0 + 2, -99.5), (-90.5, x1 - 2)):
        for z in (0.6, 1.1):
            brick(s, I, a, b, -19.07, -18.93, z, z + 0.13, WOOD)
    for i in range(7):
        post(s, x0 + 4 + i * 5.0, y1 - 2.5)
    for i in range(3):
        target(s, x0 + 5 + i * 3, -16.5 + 0.01 * i)
    rack(s, turned(0, x1 - 6, -17.4))
    rack(s, turned(0, x1 - 13, -17.4))


def range_(s, w, x0, x1, y0, y1, eave, rise, bays, doors=False, tall=False, spine=1.4):
    """A long house, its ridge along y; `doors`: stables; `tall`: one storey of great windows between buttresses."""
    cx, cy, half, long = (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, y1 - y0
    brick(s, I, x0, x1, y0, y1, -5, eave, BRICKS)
    brick(s, I, x0 - 0.35, x1 + 0.35, y0 - 0.35, y1 + 0.35, -5, 0.9, STONE_S)
    for deg in (90, -90):
        q, g = Soup(), Soup()
        for i in range(bays):
            u = -long / 2 + (i + 0.5) * long / bays
            if doors:
                ac.door(q, u, -half - 0.37, 1.1, 2.0, 1.1, n=3)
                if not ac.LITE:
                    moulding(q, u, 1.1, 0, 2.0, 1.1, -half - 0.02, 0.24, 0.5, PALE, 3)
            elif tall:
                ac.lancet(q, g, u, -half - 0.02, 2.2, 1.25, eave - 3.6)
                if i:
                    ac.buttress(q, u - long / bays / 2, -half, 1.5, eave - 0.9, 0.45)
            else:
                for z, h in ((1.7, 2.9), (5.6, 2.4), (9.0, 2.2)):
                    if z + h < eave:
                        ac.lancet(q, g, u, -half - 0.02, z, 0.68, h, lights=1)
        if eave > 7 and not tall:
            brick(q, I, -long / 2, long / 2, -half - 0.22, -half + 0.1, 4.8, 5.2, PALE)
        both(s, w, q, g, turned(deg, cx, cy))
    # A door in each gable, the dragon over it.
    for deg in (0, 180):
        q, g = Soup(), Soup()
        y = -long / 2
        ac.door(q, 0, y - 0.4, 1.4, 2.6, 1.7)
        moulding(q, 0, 1.4, 0, 2.6, 1.7, y, 0.35, 0.55, PALE, 3 if ac.LITE else 5)
        if not doors:
            ac.lancet(q, g, 0, y - 0.35, eave - 2.2, 0.9, 4.2, lights=1)
            cc.crest(q, I, 0, y - 0.1, 6.4, 2.2)
        both(s, w, q, g, turned(deg, cx, cy))
    roof(s, turned(90, cx, cy), -long / 2 - 0.3, long / 2 + 0.3, half, eave, rise, spine=spine, horns=True)
    for deg in (90, -90):
        for u in np.linspace(-long / 2 + 5, long / 2 - 5, max(2, bays // 2)):
            dormer(s, w, turned(deg, cx, cy), u, half, eave, rise)


LIBRARY = (95.0, 17.0)


def library(s_, w_):
    """Eight sides, two storeys of tall windows, a dome of slates with a lantern: where the light burns longest."""
    s, w = Soup(), Soup()
    r = 12.5
    side = r * math.tan(math.pi / 8)
    for i in range(8):
        q, g = Soup(), Soup()
        quad(q, (-side, -r, -5), (side, -r, -5), (side, -r, 13), (-side, -r, 13), BRICKS, (0, -1, 0))
        brick(q, I, -side, side, -r - 0.35, -r + 0.2, -5, 0.9, STONE_S)
        for z in (6.4, 12.6):
            brick(q, I, -side - 0.1, side + 0.1, -r - 0.3, -r + 0.2, z, z + 0.5, PALE)
        if i == 2 or i == 6:
            ac.door(q, 0, -r - 0.38, 1.3, 2.7, 1.7)
            moulding(q, 0, 1.3, 0, 2.7, 1.7, -r - 0.02, 0.4, 0.6, PALE, 5)
            cc.crest(q, I, 0, -r - 0.1, 9.9, 3.6)
        else:
            ac.lancet(q, g, 0, -r - 0.02, 1.6, 1.3, 4.4)
            ac.lancet(q, g, 0, -r - 0.02, 7.4, 1.5, 4.8)
        both(s, w, q, g, turned(45 * i))
        a = math.radians(45 * i + 22.5)
        R = r / math.cos(math.pi / 8)
        d = np.array([math.cos(a), math.sin(a)])
        spin(s, [(0.7, -4), (0.6, 13.4), (0.85, 13.6), (0.01, 13.9)], 5 if ac.LITE else 8, PALE, (d[0] * R, d[1] * R, 0), smooth_=False)
        ac.claw(s, (d[0] * (R + 0.1), d[1] * (R + 0.1), 13.5), d, 3.6, 0.5, 0.35)
        # Ivory ribs run up the dome like fingers of a closed wing.
        if not ac.LITE:
            e = np.linspace(0, math.pi / 2 * 0.93, 6)
            k = [np.array([*(d * (r + 0.9) * math.cos(t) * 1.035), 13.0 + 9.7 * math.sin(t)]) for t in e]
            o = np.array([-d[1], d[0], 0]) * 0.22
            low = np.array([d[0] * 0.5, d[1] * 0.5, 0.3])
            for p0, p1 in zip(k, k[1:]):
                quad(s, p0 - o, p0 + o, p1 + o, p1 - o, IVORY, np.array([*d, 0.6]))
                for sg in (-1, 1):
                    quad(s, p0 + o * sg, p1 + o * sg, p1 + o * sg - low, p0 + o * sg - low, IVORY, o * sg)
    n = 8 if ac.LITE else 16
    turn = math.pi / 8 if n == 8 else 0.0
    spin(s, [(11.0, 12.7), (14.6, 13.0), (14.6, 13.5), (11.0, 13.7)], n, PALE, smooth_=False, turn=turn)
    a = np.linspace(0, math.pi / 2 * 0.93, 5 if ac.LITE else 8)
    spin(s, [((r + 0.9) * math.cos(t) / math.cos(math.pi / 8) * 0.95, 13.0 + 9.5 * math.sin(t)) for t in a], n, SLATE)
    spin(s, [(2.2, 21.8), (2.4, 22.2), (2.4, 22.8), (1.9, 22.8)], 8, PALE, smooth_=False)
    spin(w, [(1.6, 22.8), (1.6, 26)], 8, WARM, smooth_=False)
    for i in range(8):
        t = i * math.tau / 8
        spin(s, [(0.2, 22.8), (0.16, 26)], 4, PALE, (math.cos(t) * 1.95, math.sin(t) * 1.95, 0))
    spin(s, [(2.6, 25.9), (1.5, 27.6), (0.1, 30)], 8, SLATE, smooth_=False)
    spin(s, [(0.2, 29.6), (0.35, 30.2), (0.001, 32)], 8, GOLD)
    both(s_, w_, s, w, turned(0, *LIBRARY) @ np.diag([1.22, 1.22, 1.22, 1.0]))


POND = (0.0, 1.5, 12.0)
ISLE = (-6.2, 3.2)
CLASS = (-29.0, 19.5)


def park(s):
    """The pond in the middle: a rim one can sit on, a small island with room for one tree; a class held under the open sky."""
    px, py, r = POND
    n = 24 if ac.LITE else 44
    spin(s, [(r + 1, -1.2), (r + 1, 0.45), (r + 0.8, 0.55), (r + 0.1, 0.55), (r, 0.4), (r, -0.3), (0.01, -0.3)], n, PALE, (px, py, 0), smooth_=False)
    spin(s, [(3.7, -0.3), (3.2, 0.45), (1.8, 0.8), (0.01, 0.85)], 12, (*srgb(0x6E9A45), 0.0), (*ISLE, 0))
    # Its island lies beside the line from the gate to the great door, so that a tree there hides neither.
    # Three bows of stone seats and the master's stone: opposite the Oath Wall.
    m = 5 if ac.LITE else 14
    for k, R in enumerate((5.4, 7.6, 9.8)):
        for i in range(m):
            a, b = (math.radians(20 + 182 * j / m) for j in (i, i + 1))
            P = lambda t, q, z: (CLASS[0] + math.cos(t) * q, CLASS[1] + math.sin(t) * q, z)
            z = 0.42 + k * 0.12
            o = np.array([math.cos((a + b) / 2), math.sin((a + b) / 2), 0])
            quad(s, P(a, R, z), P(b, R, z), P(b, R + 0.75, z), P(a, R + 0.75, z), PALE, (0, 0, 1))
            quad(s, P(a, R, -0.5), P(b, R, -0.5), P(b, R, z), P(a, R, z), STONE_S, -o)
            quad(s, P(a, R + 0.75, -0.5), P(b, R + 0.75, -0.5), P(b, R + 0.75, z), P(a, R + 0.75, z), STONE_S, o)
    spin(s, [(0.75, -0.4), (0.6, 0.9), (0.8, 1.0), (0.8, 1.15), (0.01, 1.2)], 8, PALE, (CLASS[0] + 0.8, CLASS[1] - 1.4, 0))
    if ac.LITE:
        return
    rnd = np.random.default_rng(6)
    for i in range(20):
        # Lily pads, a few in flower.
        a, q = rnd.uniform(-2.3, 1.9), rnd.uniform(2.5, r - 1)
        k = rnd.uniform(0.3, 0.6)
        at = (px + math.cos(a) * q, py + math.sin(a) * q, 0)
        spin(s, [(k, 0.33), (0.01, 0.345)], 7, (*srgb([0x4F8236, 0x67983E][i % 2]), 0.0), at)
        if i % 4 == 0:
            spin(s, [(0.02, 0.34), (0.2, 0.5), (0.02, 0.46)], 6, (*srgb(0xF3B9CB), 0.0), at, smooth_=False)
    for deg in (-120, -60, -30, -150, 70, 110, 135, 156):
        # Benches round the pond, clear of the ways that meet there.
        a = math.radians(deg)
        T = turned(deg + 90, px + math.cos(a) * 16.6, py + math.sin(a) * 16.6)
        brick(s, T, -1.2, 1.2, -0.26, 0.26, 0.42, 0.54, WOOD)
        for u in (-0.9, 0.9):
            brick(s, T, u - 0.09, u + 0.09, -0.2, 0.2, -0.3, 0.42, PALE)


def behind(x):
    """How far back the grounds reach: the city's wall curves behind them."""
    return math.sqrt(421.0**2 - x * x) - 333.0


def campus_wall(s):
    """A low wall round it all, bent at the back as the city's wall is, a claw on every other pillar; one looks over it."""
    pts = [(-61, -46.5), (-117, -46.5), *((x, behind(abs(x)) - 1.0) for x in np.linspace(-117, 117, 7 if ac.LITE else 13)), (117, -46.5), (61, -46.5)]
    for (xa, ya), (xb, yb) in zip(pts, pts[1:]):
        long = math.hypot(xb - xa, yb - ya)
        T = turned(math.degrees(math.atan2(yb - ya, xb - xa)), (xa + xb) / 2, (ya + yb) / 2)
        brick(s, T, -long / 2, long / 2, -0.3, 0.3, -4, 1.7, STONE)
        brick(s, T, -long / 2, long / 2, -0.42, 0.42, 1.7, 1.95, PALE)
        n = max(1, round(long / (19 if ac.LITE else 9.7)))
        for i in range(n):
            u = -long / 2 + i * long / n
            brick(s, T, u - 0.55, u + 0.55, -0.55, 0.55, -4, 2.4, STONE)
            at = (T @ [u, 0, 0, 1])[:3]
            spin(s, [(0.85, 2.4), (0.85, 2.6), (0.1, 3.0)], 4, PALE, tuple(at), smooth_=False, turn=math.pi / 4)
            if (i % 2 == 0 or n == 2) and not ac.LITE:
                cc.horn(s, (at[0], at[1], 2.6), tuple(T[:2, :2] @ [0, 1]), 1.8, 0.3, IVORY, 0.25, 2)


def campus():
    for tag in ("", "-lite"):
        with ac.level(tag):
            s, w = Soup(), Soup()
            for name, part in (
                ("training hall", training_hall),
                ("riding hall", riding_hall),
                ("yard", lambda s, w: drill_ground(s)),
                ("library", library),
                ("refectory", lambda s, w: range_(s, w, 77.0, 92.5, -43.0, -11.0, 11.0, 10.0, 6, tall=True, spine=1.7)),
                ("dormitory", lambda s, w: range_(s, w, 101.5, 114.0, -43.0, -11.0, 12.0, 7.5, 7)),
                ("stables", lambda s, w: range_(s, w, 106.5, 115.0, 43.0, 69.5, 5.4, 4.6, 5, doors=True, spine=0.0)),
                ("park", lambda s, w: park(s)),
                ("wall", lambda s, w: campus_wall(s)),
            ):
                n = s.tris() if s.v else 0
                part(s, w)
                print("  ", name, s.tris() - n)
            put(f"cd-campus{tag}", s)
            put(f"cd-campus{tag}-glass", w)


def make():
    with ac.cloth(PINE):
        campus()
