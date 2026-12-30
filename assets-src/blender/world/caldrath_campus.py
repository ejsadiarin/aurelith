"""What stands round the academy's quadrangle (#272), and the capital's stadium (#275): called by caldrath_academy.py.

`cd-campus`: the training hall, a building one walks into, with the drill ground before it on one side of the school;
library, dormitory and stables on the other; the park's pond. Same frame as the academy: the front looks to -y.
`cd-stadium`: an oval of nine rows round a field of sand, its long side to the castle, the royal box in the middle of it.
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


def training_hall(s, w):
    """Thirty metres by fifty under open timber: four wide doors, a sprung floor with a ring, a gallery to watch from."""
    x0, x1, y0, y1, eave, rise = -92.0, -62.0, 12.0, 62.0, 9.0, 9.5
    cx, cy, half = (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2
    long = y1 - y0
    # Walls: front and back with a great door, the sides with open arches that let the morning in.
    for deg, y, wide, holes in ((0, -long / 2, 2 * half, [(0, 3.4, -4, 3.4, 3.4), (-9.6, 1.5, 1.4, 3.6, 2.2), (9.6, 1.5, 1.4, 3.6, 2.2)]), (180, -long / 2, 2 * half, [(0, 3.4, -4, 3.4, 3.4), (-9.6, 1.5, 1.4, 3.6, 2.2), (9.6, 1.5, 1.4, 3.6, 2.2)]), (90, -half, long, [(u, 2.1, -4 if abs(u) < 1 else 1.0, 3.6, 2.8) for u in (-20, -13.3, -6.7, 0, 6.7, 13.3, 20)]), (-90, -half, long, [(u, 2.1, -4 if abs(u) < 1 else 1.0, 3.6, 2.8) for u in (-20, -13.3, -6.7, 0, 6.7, 13.3, 20)])):
        q = Soup()
        wall(q, -wide / 2, wide / 2, -4, eave, y, y + 0.9, holes, BRICKS, n=6)
        for cx_, hw, foot, spring, r in holes:
            moulding(q, cx_, hw, max(foot, 0), spring, r, y, 0.3, 0.2, PALE, 6)
        brick(q, I, -wide / 2 - 0.3, wide / 2 + 0.3, y - 0.3, y + 1.1, eave - 0.6, eave, PALE)
        if not ac.LITE:
            for u in np.linspace(-wide / 2, wide / 2, 9 if wide > 40 else 5):
                brick(q, I, u - 0.5, u + 0.5, y - 1.1, y + 0.1, -4, 6.6, STONE)
        s.merge(q, turned(deg, cx, cy))
    R = turned(90, cx, cy)
    roof(s, R, -long / 2 - 0.6, long / 2 + 0.6, half, eave, rise)
    # Seen from inside: boards under the slates and seven timber frames.
    for sg in (-1, 1):
        quad(s, (cx + sg * (half + 0.6), y0, eave - 0.6), (cx + sg * (half + 0.6), y1, eave - 0.6), (cx, y1, eave + rise - 0.25), (cx, y0, eave + rise - 0.25), PLANK_D, (-sg * rise, 0, -half))
    for y, k in ((y0 + 0.9, 1), (y1 - 0.9, -1)):
        s.add(np.array([(x0, y, eave - 0.4), (x1, y, eave - 0.4), (cx, y, eave + rise - 0.2)]), [[0, 1, 2]], tint(BRICKS, 0.8), n=np.tile([0, float(k), 0], (3, 1)))
    quad(s, (x0, y0, 0.16), (x1, y0, 0.16), (x1, y1, 0.16), (x0, y1, 0.16), PLANK, (0, 0, 1))
    if ac.LITE:
        return
    for i in range(1, 8):
        y = y0 + i * long / 8
        brick(s, I, x0 + 0.9, x1 - 0.9, y - 0.2, y + 0.2, eave - 0.4, eave + 0.1, WOOD)
        brick(s, I, cx - 0.2, cx + 0.2, y - 0.2, y + 0.2, eave, eave + rise - 0.4, WOOD)
        for sg in (-1, 1):
            cc.brick(s, turned(0, cx + sg * (half - 1.15), y), -0.22, 0.22, -0.22, 0.22, 0, eave, WOOD)
            for (xa, za), (xb, zb) in (((half - 1.0, eave - 2.6), (half - 4.2, eave - 0.3)), ((half - 0.6, eave + 0.3), (0.2, eave + rise - 0.7)), ((half * 0.5, eave + 0.1), (0.2, eave + rise * 0.55))):
                for k in (-1, 1):
                    quad(s, (cx + sg * xa, y + k * 0.16, za), (cx + sg * xb, y + k * 0.16, zb), (cx + sg * xb, y + k * 0.16, zb + 0.4), (cx + sg * xa, y + k * 0.16, za + 0.4), WOOD, (0, k, 0))
                quad(s, (cx + sg * xa, y - 0.16, za), (cx + sg * xb, y - 0.16, zb), (cx + sg * xb, y + 0.16, zb), (cx + sg * xa, y + 0.16, za), WOOD, (0, 0, -1))
        if i % 2:
            spin(w, [(0.001, eave - 1.9), (0.3, eave - 1.6), (0.24, eave - 1.0), (0.001, eave - 0.9)], 6, WARM, (cx, y, 0), smooth_=False)
            brick(s, turned(0, cx, y), -0.03, 0.03, -0.03, 0.03, eave - 1.0, eave, IRON)
    # Boards of the floor, the ring, mats.
    for x in np.arange(x0 + 2, x1 - 0.5, 1.5):
        quad(s, (x - 0.03, y0 + 1, 0.175), (x + 0.03, y0 + 1, 0.175), (x + 0.03, y1 - 1, 0.175), (x - 0.03, y1 - 1, 0.175), PLANK_D, (0, 0, 1))
    a = np.linspace(0, math.tau, 41)
    for r0, r1, c in ((6.7, 7.1, CREAM), (1.4, 1.6, CREAM)):
        for p, q in zip(a, a[1:]):
            quad(s, *[(cx + math.cos(t) * r, cy + math.sin(t) * r, 0.19) for t, r in ((p, r0), (q, r0), (q, r1), (p, r1))], c, (0, 0, 1))
    for sg in (-1, 1):
        for i in range(3):
            post(s, cx + sg * 8.5, y0 + 6 + i * 3.4)
            y = y1 - 6 - i * 3.6
            brick(s, turned(0, cx + sg * 8.2, y), -1.9, 1.9, -1.2, 1.2, 0.1, 0.3, PINE)
        rack(s, turned(90, cx + sg * 12.6, cy + 6.7 * sg))
        rack(s, turned(90, cx + sg * 12.6, cy - 13.3 * sg))
        for y in (y0 + 1.05, ):
            banner(s, turned(0, cx + sg * 6.2, y0 - 0.32), 0, 7.6, 1.7, 4.4)
    # The gallery over the back door.
    brick(s, I, x0 + 0.9, x1 - 0.9, y1 - 4.4, y1 - 0.9, 5.0, 5.3, PLANK_D)
    for x in np.arange(x0 + 2, x1 - 1, 0.55):
        brick(s, turned(0, x, y1 - 4.3), -0.06, 0.06, -0.06, 0.06, 5.3, 6.2, WOOD)
    brick(s, I, x0 + 0.9, x1 - 0.9, y1 - 4.42, y1 - 4.18, 6.2, 6.34, WOOD)
    for x in (cx - 8, cx + 8):
        brick(s, turned(0, x, y1 - 4.2), -0.18, 0.18, -0.18, 0.18, 0, 5.0, WOOD)


def drill_ground(s):
    x0, x1, y0, y1 = -92.0, -60.0, -36.0, 6.0
    quad(s, (x0, y0, 0.2), (x1, y0, 0.2), (x1, y1, 0.2), (x0, y1, 0.2), SAND, (0, 0, 1))
    for a, b, c, d in ((x0, x1, y0 - 0.3, y0), (x0, x1, y1, y1 + 0.3), (x0 - 0.3, x0, y0, y1), (x1, x1 + 0.3, y0, y1)):
        brick(s, I, a, b, c, d, -0.8, 0.32, PALE)
    if ac.LITE:
        return
    for i in range(6):
        post(s, x0 + 4 + i * 4.8, y1 - 3)
    for i in range(3):
        target(s, x0 + 5 + i * 3, y0 + 3.5 + 0.01 * i)
    rack(s, turned(0, x1 - 6, y0 + 2.2))
    rack(s, turned(0, x1 - 13, y0 + 2.2))
    for i in range(3):
        brick(s, turned(0, x1 - 1.4 + i * 0.0, y0 + 12 + i * 8), -0.4, 0.4, -3.2, 3.2, 0.45, 0.6, WOOD)


def range_(s, w, x0, x1, y0, y1, eave, rise, bays, doors=False):
    """A plain long house, its front to -x or +x by the caller's frame; ridge along y."""
    cx, cy, half, long = (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, y1 - y0
    brick(s, I, x0, x1, y0, y1, -5, eave, BRICKS)
    brick(s, I, x0 - 0.35, x1 + 0.35, y0 - 0.35, y1 + 0.35, -5, 0.9, STONE_S)
    for deg in (90, -90):
        q, g = Soup(), Soup()
        for i in range(bays):
            u = -long / 2 + (i + 0.5) * long / bays
            if doors:
                p = np.concatenate([[(u - 1.1, 0)], pointed(u, 1.1, 2.0, 1.1, 4), [(u + 1.1, 0)]])
                v = np.concatenate([[(u, -half - 0.37, 1.2)], [(a, -half - 0.37, b) for a, b in p]])
                q.add(v, [[0, k, k + 1] for k in range(1, len(v) - 1)], WOOD, n=np.tile([0, -1.0, 0], (len(v), 1)))
                moulding(q, u, 1.1, 0, 2.0, 1.1, -half - 0.02, 0.24, 0.5, PALE, 4)
            else:
                ac.lancet(q, g, u, -half - 0.02, 1.7, 0.7, 2.9, lights=1)
            if eave > 7:
                ac.lancet(q, g, u, -half - 0.02, 5.6, 0.6, 2.4, lights=1)
        if eave > 7:
            brick(q, I, -long / 2, long / 2, -half - 0.22, -half + 0.1, 4.8, 5.2, PALE)
        both(s, w, q, g, turned(deg, cx, cy))
    R = turned(90, cx, cy)
    roof(s, R, -long / 2 - 0.3, long / 2 + 0.3, half, eave, rise)
    for deg in (90, -90):
        for u in np.linspace(-long / 2 + 5, long / 2 - 5, max(2, bays // 2)):
            dormer(s, w, turned(deg, cx, cy), u, half, eave, rise)


def library(s, w):
    """Eight sides, two storeys of tall windows, a dome of slates with a lantern: where the light burns longest."""
    x, y, r = 76.0, 24.0, 12.5
    side = r * math.tan(math.pi / 8)
    for i in range(8):
        q, g = Soup(), Soup()
        brick(q, I, -side, side, -r, -r + 1.2, -5, 13.0, BRICKS)
        brick(q, I, -side, side, -r - 0.35, -r + 0.2, -5, 0.9, STONE_S)
        for z in (6.4, 12.6):
            brick(q, I, -side - 0.1, side + 0.1, -r - 0.3, -r + 0.2, z, z + 0.5, PALE)
        if i == 2 or i == 6:
            p = np.concatenate([[(-1.3, 0)], pointed(0, 1.3, 2.7, 1.7, 5), [(1.3, 0)]])
            v = np.concatenate([[(0, -r - 0.38, 1.5)], [(a, -r - 0.38, b) for a, b in p]])
            q.add(v, [[0, k, k + 1] for k in range(1, len(v) - 1)], WOOD, n=np.tile([0, -1.0, 0], (len(v), 1)))
            moulding(q, 0, 1.3, 0, 2.7, 1.7, -r - 0.02, 0.4, 0.6, PALE, 6)
        else:
            ac.lancet(q, g, 0, -r - 0.02, 1.6, 1.3, 4.4)
        ac.lancet(q, g, 0, -r - 0.02, 7.4, 1.5, 4.8)
        both(s, w, q, g, turned(45 * i, x, y))
        a = math.radians(45 * i + 22.5)
        R = r / math.cos(math.pi / 8)
        spin(s, [(0.7, -4), (0.6, 13.4), (0.85, 13.6), (0.1, 16.2)], 8, PALE, (x + math.cos(a) * R, y + math.sin(a) * R, 0), smooth_=False)
    spin(s, [(11.0, 12.7), (14.6, 13.0), (14.6, 13.5), (11.0, 13.7)], 16, PALE, (x, y, 0), smooth_=False)
    a = np.linspace(0, math.pi / 2 * 0.93, 8)
    spin(s, [((r + 0.9) * math.cos(t) / math.cos(math.pi / 8) * 0.95, 13.0 + 9.5 * math.sin(t)) for t in a], 16, SLATE, (x, y, 0))
    spin(s, [(2.2, 21.8), (2.4, 22.2), (2.4, 22.8), (1.9, 22.8)], 8, PALE, (x, y, 0), smooth_=False)
    spin(w, [(1.6, 22.8), (1.6, 26)], 8, WARM, (x, y, 0), smooth_=False)
    for i in range(8):
        t = i * math.tau / 8
        spin(s, [(0.2, 22.8), (0.16, 26)], 6, PALE, (x + math.cos(t) * 1.95, y + math.sin(t) * 1.95, 0))
    spin(s, [(2.6, 25.9), (1.5, 27.6), (0.1, 30)], 8, SLATE, (x, y, 0), smooth_=False)
    spin(s, [(0.2, 29.6), (0.35, 30.2), (0.001, 32)], 8, GOLD, (x, y, 0))


def park(s):
    """The pond in the middle: a rim one can sit on, a small island with room for one tree."""
    spin(s, [(9.9, -1.2), (9.9, 0.45), (9.7, 0.55), (9.0, 0.55), (8.9, 0.4), (8.9, -0.3), (0.01, -0.3)], 36, PALE, (0, 2, 0), smooth_=False)
    spin(s, [(2.9, -0.3), (2.5, 0.45), (1.4, 0.75), (0.01, 0.8)], 12, (*srgb(0x6E9A45), 0.0), (0, 2, 0))
    if ac.LITE:
        return
    rnd = np.random.default_rng(6)
    for i in range(16):
        # Lily pads, a few in flower.
        a, r = rnd.uniform(0, math.tau), rnd.uniform(4.2, 8.0)
        k = rnd.uniform(0.3, 0.55)
        at = (math.cos(a) * r, 2 + math.sin(a) * r, 0)
        spin(s, [(k, 0.33), (0.01, 0.345)], 8, (*srgb([0x4F8236, 0x67983E][i % 2]), 0.0), at)
        if i % 4 == 0:
            spin(s, [(0.02, 0.34), (0.2, 0.5), (0.02, 0.46)], 6, (*srgb(0xF3B9CB), 0.0), at, smooth_=False)
    for i in range(12):
        # Benches round the pond and along the walks, a hedge behind each.
        a = math.radians(30 * i + 15)
        x, y = math.cos(a) * 15.6, 2 + math.sin(a) * 15.6
        T = turned(math.degrees(a) - 90 + 180, x, y)
        if i % 3 == 1:
            continue
        brick(s, T, -1.2, 1.2, -0.26, 0.26, 0.42, 0.54, WOOD)
        for u in (-0.9, 0.9):
            brick(s, T, u - 0.09, u + 0.09, -0.2, 0.2, -0.3, 0.42, PALE)


def campus_wall(s):
    """A low wall round it all, higher at its pillars; one looks over it."""
    pts = [(-52, -44), (-95, -44), (-95, 76), (95, 76), (95, -44), (52, -44)]
    for (xa, ya), (xb, yb) in zip(pts, pts[1:]):
        long = math.hypot(xb - xa, yb - ya)
        T = turned(math.degrees(math.atan2(yb - ya, xb - xa)), (xa + xb) / 2, (ya + yb) / 2)
        brick(s, T, -long / 2, long / 2, -0.3, 0.3, -4, 1.7, STONE)
        brick(s, T, -long / 2, long / 2, -0.42, 0.42, 1.7, 1.95, PALE)
        n = max(2, round(long / 9))
        for i in range(n + 1):
            u = -long / 2 + i * long / n
            brick(s, T, u - 0.55, u + 0.55, -0.55, 0.55, -4, 2.4, STONE)
            spin(s, [(0.8, 2.4), (0.1, 3.1)], 4, PALE, tuple((T @ [u, 0, 0, 1])[:3]), smooth_=False, turn=math.pi / 4)


def campus():
    for tag in ("", "-lite"):
        with ac.level(tag):
            s, w = Soup(), Soup()
            training_hall(s, w)
            drill_ground(s)
            library(s, w)
            range_(s, w, 66.0, 86.0, -36.0, 2.0, 9.6, 7.0, 7)
            range_(s, w, 60.0, 72.0, 46.0, 71.0, 5.4, 5.0, 5, doors=True)
            range_(s, w, 80.0, 91.0, 46.0, 71.0, 5.4, 5.0, 5, doors=True)
            turret(s, w, 76.0, -37.0, 3.2, 14.0, 8.0)
            park(s)
            campus_wall(s)
            put(f"cd-campus{tag}", s)
            put(f"cd-campus{tag}-glass", w)


# ---------------------------------------------------------------- the stadium


def stadium():
    A, B, ROWS, DEEP, RISE = 38.0, 23.0, 9, 1.55, 0.72
    for tag, n in (("", 72), ("-lite", 36)):
        s, w = Soup(), Soup()
        fine = not tag
        step = math.tau / n
        at = lambda i, d, z: np.array([math.cos(i * step) * (A + d), math.sin(i * step) * (B + d), z])
        out = lambda i: np.array([math.cos((i + 0.5) * step) / A, math.sin((i + 0.5) * step) / B, 0])
        gate = lambda i: abs(math.sin((i + 0.5) * step)) * B < 4.6
        # The royal box takes the middle of the side that looks to the castle; its guests face away from it.
        box_ = lambda i: math.sin((i + 0.5) * step) < 0 and abs(math.cos((i + 0.5) * step)) * A < 6.2
        for i in range(n):
            j = i + 1
            s.add(np.array([(0, 0, 0.32), at(i, 0, 0.32), at(j, 0, 0.32)]), [[0, 1, 2]], SAND, n=np.tile([0, 0, 1.0], (3, 1)))
            if gate(i):
                quad(s, at(i, 0, 0.32), at(j, 0, 0.32), at(j, 22, 0.3), at(i, 22, 0.3), SAND, (0, 0, 1))
                continue
            o = -out(i)
            base = 2.4
            quad(s, at(i, 0, -2), at(j, 0, -2), at(j, 0, base + 0.5), at(i, 0, base + 0.5), STONE, o)
            quad(s, at(i, 0, base + 0.5), at(j, 0, base + 0.5), at(j, 0.5, base + 0.5), at(i, 0.5, base + 0.5), PALE, (0, 0, 1))
            quad(s, at(i, 0.5, base + 0.5), at(j, 0.5, base + 0.5), at(j, 0.5, base - 0.4), at(i, 0.5, base - 0.4), PALE, -o)
            for k in range(ROWS):
                d, z = 0.5 + k * DEEP, base - 0.4 + k * RISE
                if fine:
                    quad(s, at(i, d, z), at(j, d, z), at(j, d + DEEP, z), at(i, d + DEEP, z), PLANK if k % 2 else tint(PALE, 0.95), (0, 0, 1))
                    quad(s, at(i, d + DEEP, z), at(j, d + DEEP, z), at(j, d + DEEP, z + RISE), at(i, d + DEEP, z + RISE), tint(STONE, 0.92), o)
            top_d, top = 0.5 + ROWS * DEEP, base - 0.4 + ROWS * RISE
            if not fine:
                quad(s, at(i, 0.5, base - 0.4), at(j, 0.5, base - 0.4), at(j, top_d, top), at(i, top_d, top), tint(PALE, 0.92), (0, 0, 1))
            quad(s, at(i, top_d, top), at(j, top_d, top), at(j, top_d + 3.4, top), at(i, top_d + 3.4, top), FLOOR, (0, 0, 1))
            # Outside: an arch in every bay, a cornice, a parapet.
            a, b = at(i, top_d + 3.4, 0), at(j, top_d + 3.4, 0)
            wide = np.linalg.norm(b - a)
            face = math.degrees(math.atan2(-o[0], o[1]))
            T = turned(face, *((a + b) / 2)[:2])
            q = Soup()
            if fine:
                hw = wide / 2 - 0.62
                wall(q, -wide / 2, wide / 2, -4, top, 0, 1.0, [(0, hw, -4, 3.4, 2.0)], BRICKS, back=False, n=5)
                moulding(q, 0, hw, 0, 3.4, 2.0, 0, 0.24, 0.16, PALE, 5)
                quad(q, (-wide / 2, 2.6, -1), (wide / 2, 2.6, -1), (wide / 2, 2.6, top), (-wide / 2, 2.6, top), tint(STONE, 0.6), (0, -1, 0))
                brick(q, I, -wide / 2 - 0.02, wide / 2 + 0.02, -0.35, 0.3, top - 0.7, top + 0.1, PALE)
                brick(q, I, -wide / 2 - 0.02, wide / 2 + 0.02, -0.1, 0.35, top, top + 1.1, STONE)
                if i % 2 == 0:
                    brick(q, I, -0.55, 0.55, -0.12, 0.4, top + 1.1, top + 2.0, PALE)
            else:
                quad(q, (-wide / 2, 0, -4), (wide / 2, 0, -4), (wide / 2, 0, top + 1.1), (-wide / 2, 0, top + 1.1), BRICKS, (0, -1, 0))
                quad(q, (-wide / 2 + 1.2, -0.03, 0), (wide / 2 - 1.2, -0.03, 0), (wide / 2 - 1.2, -0.03, 4.8), (-wide / 2 + 1.2, -0.03, 4.8), tint(STONE_S, 0.6), (0, -1, 0))
                brick(q, I, -wide / 2, wide / 2, -0.35, 0.3, top - 0.7, top + 0.1, PALE)
            s.merge(q, T)
            if box_(i):
                continue
            # Sails over the upper rows, blue and cream in turn, on masts with pennants.
            hi, lo = top + 5.6, top + 3.4
            c = BLUE if (i // (3 if fine else 2)) % 2 else CREAM
            p = [at(i, top_d + 2.9, hi), at(j, top_d + 2.9, hi), at(j, top_d - 5.6, lo), at(i, top_d - 5.6, lo)]
            quad(s, *p, c, (0, 0, 1))
            quad(s, *[v - [0, 0, 0.06] for v in p], tint(c, 0.72), (0, 0, -1))
            if i % 3 == 0:
                m, f = at(i, top_d + 2.9, 0), at(i, top_d - 5.6, 0)
                spin(s, [(0.2, top), (0.13, hi + 3.6)], 6, WOOD, (m[0], m[1], 0))
                spin(s, [(0.13, hi + 3.5), (0.28, hi + 3.8), (0.001, hi + 4.5)], 6, GOLD, (m[0], m[1], 0))
                if fine:
                    spin(s, [(0.11, base + 1.5), (0.09, lo)], 5, WOOD, (f[0], f[1], 0))
                t = turned(face + 90, m[0], m[1])
                col = HOUSES[(i // 3) % 5]
                q = Soup()
                for sg in (-1, 1):
                    q.add(np.array([(0.12, sg * 0.03, hi + 3.3), (2.5, sg * 0.03, hi + 2.7), (0.12, sg * 0.03, hi + 1.9)]), [[0, 1, 2]], col, n=np.tile([0, float(sg), 0], (3, 1)))
                s.merge(q, t)
            if fine and i % 6 == 3:
                old, cc.SLATE_P = cc.SLATE_P, HOUSES[(i // 6) % 5]
                banner(s, T, 0, top - 0.9, 1.5, 3.6, y=-0.4)
                cc.SLATE_P = old
        top = 2.0 + ROWS * RISE
        # Both gates: two towers and an arch, through which the parade comes in.
        for sg in (-1, 1):
            T = turned(90 * sg, sg * (A + 14.6), 0)
            for k in (-1, 1):
                turret(s, w, sg * (A + 15.0), k * 7.6, 3.3, 16.0, 9.0, face=90 * sg)
            q = Soup()
            wall(q, -5.4, 5.4, 0, 12.0, -3.0, 3.0, [(0, 4.2, 0, 4.4, 4.6)], BRICKS, n=6)
            for deg in (0, 180):
                t = Soup()
                moulding(t, 0, 4.2, 0, 4.4, 4.6, -3.0, 0.5, 0.3, PALE, 6)
                cc.battlement(t, turned(0, 0, -3.0), 10.8, 12.0, out=0.6, deep=2.9, k=0.7)
                q.merge(t, turned(deg))
            s.merge(q, T)
            for k in (-1, 1):
                brick(s, I, *sorted((sg * A, sg * (A + 16))), *sorted((k * 4.5, k * 5.3)), -2, top + 1.0, STONE)
        # The royal box: a stone front, four columns, a blue roof, three seats, the wing over them.
        T = turned(180, 0, -(B + 9.0))
        brick(s, T, -7.0, 7.0, -7.4, 8.8, -4, top - 1.6, STONE)
        brick(s, T, -7.3, 7.3, -7.7, 8.9, top - 1.6, top - 1.0, PALE)
        for x in (-6.6, 6.6):
            for y in (-6.9, 0.8, 8.2):
                spin(s, [(0.6, top - 1.0), (0.45, top - 0.5), (0.4, top + 5.0), (0.65, top + 5.5)], 10, PALE, tuple((T @ [x, y, 0, 1])[:3]))
        roof(s, T @ turned(90), -7.6, 9.0, 7.0, top + 6.2, 5.0)
        quad(s, *[(T @ [x, y, top + 5.6, 1])[:3] for x, y in ((-7, -7.4), (7, -7.4), (7, 8.8), (-7, 8.8))], BLUE, (0, 0, -1))
        brick(s, T, -7.0, 7.0, 8.4, 8.8, top - 1.0, top + 5.6, tint(BRICKS, 0.9))
        for x, k in ((0, 1.35), (-2.6, 1.0), (2.6, 1.0)):
            brick(s, T, x - 0.8 * k, x + 0.8 * k, 3.4, 4.8, top - 1.0, top - 0.2, GOLD)
            brick(s, T, x - 0.8 * k, x + 0.8 * k, 4.5, 4.9, top - 1.0, top + 1.6 * k, BLUE)
        if fine:
            banner(s, T, -4.4, top - 2.0, 2.0, 3.6, y=-7.75)
            banner(s, T, 4.4, top - 2.0, 2.0, 3.6, y=-7.75)
            banner(s, T, 0, top - 2.0, 3.0, 4.2, y=-7.75)
            for i in range(23):
                x = -6.4 + i * 12.8 / 22
                spin(s, [(0.14, top - 1.0), (0.08, top - 0.6), (0.13, top - 0.1)], 6, PALE, tuple((T @ [x, -7.2, 0, 1])[:3]))
            brick(s, T, -6.6, 6.6, -7.4, -7.0, top - 0.1, top + 0.1, PALE)
            # The tilt: a cloth-hung rail down the field, for the lances.
            for i in range(20):
                x = -20 + i * 2
                c = BLUE if i % 2 else CREAM
                for k in (-1, 1):
                    quad(s, (x, k * 0.12, 0.35), (x + 2, k * 0.12, 0.35), (x + 2, k * 0.12, 1.55), (x, k * 0.12, 1.55), c, (0, k, 0))
            brick(s, I, -20.2, 20.2, -0.18, 0.18, 1.5, 1.68, WOOD)
        put(f"cd-stadium{tag}", s)
        put(f"cd-stadium{tag}-glass", w)


def tents():
    """Round pavilions of the noble houses, four metres to the wall: striped, a ring of scallops, a gold ball."""
    for name, col in zip("abc", (HOUSES[1], HOUSES[2], HOUSES[3])):
        s = Soup()
        n = 16
        for i in range(n):
            a, b = i * math.tau / n, (i + 1) * math.tau / n
            c = col if i % 2 else CREAM
            p = lambda t, r, z: (math.cos(t) * r, math.sin(t) * r, z)
            o = np.array([math.cos((a + b) / 2), math.sin((a + b) / 2), 0])
            if i not in (11, 12):
                quad(s, p(a, 3.6, -0.6), p(b, 3.6, -0.6), p(b, 3.4, 2.7), p(a, 3.4, 2.7), c, o)
                quad(s, p(a, 3.55, -0.6), p(b, 3.55, -0.6), p(b, 3.35, 2.7), p(a, 3.35, 2.7), tint(c, 0.7), -o)
            for (r0, z0), (r1, z1) in (((3.9, 2.6), (2.0, 3.9)), ((2.0, 3.9), (0.12, 6.2))):
                quad(s, p(a, r0, z0), p(b, r0, z0), p(b, r1, z1), p(a, r1, z1), c, o + [0, 0, 0.8])
            m = (a + b) / 2
            s.add(np.array([p(a, 3.92, 2.62), p(b, 3.92, 2.62), p(m, 3.98, 2.05)]), [[0, 1, 2]], tint(c, 0.92), n=np.tile(o, (3, 1)))
        spin(s, [(0.1, 6.0), (0.3, 6.35), (0.05, 6.7), (0.04, 8.0)], 7, GOLD)
        for sg in (-1, 1):
            s.add(np.array([(0.04, sg * 0.02, 7.95), (1.9, sg * 0.02, 7.5), (0.04, sg * 0.02, 6.95)]), [[0, 1, 2]], col, n=np.tile([0, float(sg), 0], (3, 1)))
        put(f"cd-tent-{name}", s)


def make():
    old, cc.SLATE_P = cc.SLATE_P, PINE
    campus()
    cc.SLATE_P = old
    stadium()
    tents()
