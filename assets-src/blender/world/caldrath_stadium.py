"""The capital's stadium and the stalls of its square (#275): the white dragon lies round the field.

`cd-stadium`: a field of sand 96 x 56 m in two tiers of seats. The dragon's head and shoulders stand over the east gate, its
wings are the roofs over the upper tiers (cloth between fingers of stone), its tail rises over the west gate. The long side
with the royal box looks to -y, the castle. z = 0 is the street, the sand lies at 0.32, the ways through the gates at 0.3.
`cd-armoury`, `cd-feast`, `cd-regalia`: where knights buy, eat and choose a keepsake; 9 x 6 m, one stands before them at -y.
Each has a `-lite` for the distance; `-glass` holds panes and lamps. By itself:
blender -b -P caldrath_stadium.py -- <out prefix> [piece ...]
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np

import caldrath_castle as cc
import caldrath_dragon as dr
from caldrath_academy import BRICKS, I, IRON, both, far_lancet, roof
from caldrath_castle import CRIMSON, FLOOR, GOLD, IVORY, PALE, SLATE, STONE, STONE_S, WARM, WOOD, banner, brick, crest, drum, horn, moulding, pointed, put, quad, spin, srgb, tint, turned, wall
import caldrath_statues as st
from kit import Soup

SAND = (*srgb(0xDCC08C), 0.0)
PLANK = (*srgb(0xB07F50), 0.0)
PLANK_D = (*srgb(0x8B5F3A), 0.0)
CREAM = (*srgb(0xF6EBD2), 0.0)
RED = (*srgb(0xB02236), 0.0)
STEEL = (*srgb(0xC6CCD6), 0.0)
STEEL_D = (*srgb(0x8C94A4), 0.0)
COPPER = (*srgb(0xC9743F), 0.0)
SHADE = (*srgb(0xB9A98E), 0.0)
BONE = np.array(srgb(0xFBF4E4))
# The guests' own colours: a tournament is not only Caldrath's.
GUESTS = [(*srgb(c), 0.0) for c in (0x35538F, 0x2F6B4B, 0x6A4590, 0xC58C2E, 0x2E8A94, 0xD8D4CC)]

A, B = 48.0, 28.0
HALF = 6.0  # of the way through a gate, between the stands
DEEP, RISE = 1.4, 0.72
LOW = 2.6  # the first row
WALK, WALK_D = LOW + 8 * RISE, 0.5 + 8 * DEEP
UP, UP_D = WALK + 1.44, WALK_D + 2.8
TOP, TOP_D = UP + 8 * RISE, UP_D + 8 * DEEP
OUT = 31.3  # the outer wall's face; buttresses and horns stand before it


def ring(sy, m, i, d, z=0.0):
    """A point of one half of the ring: i runs from the east gate (0) to the west gate (2 m), d is the way out from the sand."""
    sx, u = (1, i / m) if i <= m else (-1, (2 * m - i) / m)
    a0 = math.asin(HALF / (B + d))
    a = a0 + u * (math.pi / 2 - a0)
    return np.array([sx * (A + d) * math.cos(a), sy * (B + d) * math.sin(a), z])


def frame(sy, m, i, d, j=None):
    """At a point of the ring (or between i and j): x along the ring, -y outward."""
    e = 1e-3 if j is None else 0
    a, b = ring(sy, m, max(0, i - e), d), ring(sy, m, min(2 * m, (i if j is None else j) + e), d)
    t = b - a
    o = np.array([-t[1], t[0]])
    c = (a + b) / 2
    if o @ c[:2] < 0:
        o = -o
    return turned(math.degrees(math.atan2(o[0], -o[1])), c[0], c[1]), float(np.linalg.norm(t))


def tube(s, pts, n, per=3, col=BONE):
    """A round limb through (x, y, z, radius[, height])."""
    p = dr.spline([q if len(q) == 5 else (*q, q[3]) for q in pts], per)
    d = p[1, :3] - p[0, :3]
    _, u, w = dr.frames(p[:, :3], np.eye(3)[int(np.argmin(np.abs(d)))])
    a = np.arange(n) * math.tau / n
    k = np.maximum(p[:, 3:], 0.004)
    dr.skin(s, p[:, None, :3] + np.cos(a)[None, :, None] * u[:, None] * k[:, None, :1] + np.sin(a)[None, :, None] * w[:, None] * k[:, None, 1:], np.array(col[:3]))


def beam(s, M, x0, x1, y0, y1, z0, z1, col):
    """A block one also sees from below."""
    brick(s, M, x0, x1, y0, y1, z0, z1, col)
    q = Soup()
    quad(q, (x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), tint(col, 0.8), (0, 0, -1))
    s.merge(q, M)


def ledge(s, h, y0, y1, z0, z1, col):
    """A band along a wall that faces -y: front, top, underside."""
    quad(s, (-h, y0, z0), (h, y0, z0), (h, y0, z1), (-h, y0, z1), col, (0, -1, 0))
    quad(s, (-h, y0, z1), (h, y0, z1), (h, y1, z1), (-h, y1, z1), tint(col, 1.04), (0, 0, 1))
    quad(s, (-h, y0, z0), (h, y0, z0), (h, y1, z0), (-h, y1, z0), tint(col, 0.8), (0, 0, -1))


def shield(s, M, x, y, z, w, h, lite=False):
    """The realm's arms, gold round crimson, on a wall that faces -y."""
    q = Soup()
    for k, c, o in ((1.0, GOLD, 0.0), (0.88, CRIMSON, 0.05)):
        a, b = w / 2 * k, h / 2 * k
        p = [(-a, b), (0, b * 1.12), (a, b), (a * 0.98, -b * 0.1), (a * 0.66, -b * 0.62), (0, -b * 1.1), (-a * 0.66, -b * 0.62), (-a * 0.98, -b * 0.1)]
        q.add(np.array([(x + u, y - o, z + v) for u, v in p]), [[0, 1, 7], [1, 2, 3], [1, 3, 7], [7, 3, 4], [7, 4, 6], [6, 4, 5]], c, n=np.tile([0, -1.0, 0], (8, 1)))
    if not lite:
        crest(q, I, x, y - 0.1, z + h * 0.01, min(h * 0.82, w * 1.02))
    else:
        q.add(np.array([(x - w * 0.24, y - 0.1, z - h * 0.05), (x, y - 0.1, z - h * 0.3), (x + w * 0.26, y - 0.1, z + h * 0.1), (x, y - 0.1, z + h * 0.33)]), [[0, 1, 2, 3]], IVORY, n=np.tile([0, -1.0, 0], (4, 1)))
    s.merge(q, M)


def pane(s, w, cx, y, foot, hw, tall, lights=2):
    """A pointed window in a pale frame with a sill, for a wall that faces -y."""
    rise = hw * 1.7
    spring = foot + tall - rise
    p = pointed(cx, hw, spring, rise, 3)
    v = np.concatenate([[(cx, y, foot + tall * 0.4)], [(cx - hw, y, foot)], [(a, y, b) for a, b in p], [(cx + hw, y, foot)]])
    m = len(v)
    w.add(v, [[0, i, i + 1] for i in range(1, m - 1)] + [[0, m - 1, 1]], cc.leaded(v, cx, foot, hw, tall), n=np.tile([0, -1.0, 0], (m, 1)))
    moulding(s, cx, hw, foot, spring, rise, y, 0.3, 0.36, PALE, 3)
    brick(s, I, cx - 0.05, cx + 0.05, y - 0.14, y, foot, spring + rise * 0.5, PALE)
    brick(s, I, cx - hw - 0.45, cx + hw + 0.45, y - 0.55, y, foot - 0.35, foot, PALE)


def bay(s, h, z0, z1, deep, hw, foot, spring, rise, n=3):
    """One bay of an arcade, its face y = 0: the wall round a pointed opening, the opening's depth, a pale band about it."""
    f, dark = (0, -1, 0), tint(BRICKS, 0.86)
    q = lambda a, b, c, d, col, k: quad(s, a, b, c, d, col, k)
    for g in (-1, 1):
        q((g * hw, 0, z0), (g * h, 0, z0), (g * h, 0, z1), (g * hw, 0, z1), BRICKS, f)
        q((g * hw, 0, foot), (g * hw, deep, foot), (g * hw, deep, spring), (g * hw, 0, spring), dark, (-g, 0, 0))
    if foot > z0:
        q((-hw, 0, z0), (hw, 0, z0), (hw, 0, foot), (-hw, 0, foot), BRICKS, f)
        q((-hw, 0, foot), (hw, 0, foot), (hw, deep, foot), (-hw, deep, foot), PALE, (0, 0, 1))
    p = pointed(0, hw, spring, rise, n)
    o = pointed(0, hw + 0.34, spring, rise + 0.5, n)
    for a, b, c, d in zip(p, p[1:], o, o[1:]):
        q((a[0], 0, a[1]), (b[0], 0, b[1]), (b[0], 0, z1), (a[0], 0, z1), BRICKS, f)
        q((a[0], 0, a[1]), (b[0], 0, b[1]), (b[0], deep, b[1]), (a[0], deep, a[1]), dark, (b[1] - a[1], 0, a[0] - b[0]))
        q((a[0], -0.18, a[1]), (b[0], -0.18, b[1]), (d[0], -0.18, d[1]), (c[0], -0.18, c[1]), PALE, f)
        if z0 < 0:
            q((c[0], -0.18, c[1]), (d[0], -0.18, d[1]), (d[0], 0, d[1]), (c[0], 0, c[1]), PALE, (c[1] - d[1], 0, d[0] - c[0]))
    for g in (-1, 1) if z0 < 0 else ():
        a, b, z = g * (hw - 0.04), g * (hw + 0.42), spring - 0.32
        q((a, -0.24, z), (b, -0.24, z), (b, -0.24, spring), (a, -0.24, spring), PALE, f)
        q((a, -0.24, z), (a, 0.4, z), (a, 0.4, spring), (a, -0.24, spring), PALE, (-g, 0, 0))
        q((a, -0.24, z), (b, -0.24, z), (b, 0.1, z), (a, 0.1, z), tint(PALE, 0.8), (0, 0, -1))


# ---------------------------------------------------------------- the stands


def stands(s, w, m, lite):
    flights = [m * k // 4 for k in (1, 3, 5, 7)]
    for sy in (-1, 1):
        P = lambda i, d, z: ring(sy, m, i, d, z)
        up = (0, 0, 1)
        for i in range(2 * m):
            j = i + 1
            F, _ = frame(sy, m, i, 10, j)
            o = -(F[:3, :3] @ [0, -1.0, 0])
            strip = lambda a, b, za, zb, col, n: quad(s, P(i, a, za), P(j, a, za), P(j, b, zb), P(i, b, zb), col, n)
            s.add(np.array([(0, 0, 0.32), P(i, 0, 0.32), P(j, 0, 0.32)]), [[0, 1, 2]], SAND, n=np.tile([0, 0, 1.0], (3, 1)))
            # The royal box stands where the seats of the middle would be.
            royal = sy < 0 and i in (m - 1, m)
            noble = sy < 0 and abs(i + 0.5 - m) < m * 0.32
            strip(0, 0, -1.2, LOW, STONE, o)
            if lite:
                if not royal:
                    for k in range(4):
                        a, b = 0.5 + 2 * k * DEEP, 0.5 + (2 * k + 2) * DEEP
                        strip(a, b, LOW + (2 * k + 0.5) * RISE, LOW + (2 * k + 2.5) * RISE, tint(PLANK, 1.05) if k % 2 else tint(PALE, 0.86), up)
                for k in range(4):
                    a, b = UP_D + 2 * k * DEEP, UP_D + (2 * k + 2) * DEEP
                    strip(a, b, UP + (2 * k + 0.5) * RISE, UP + (2 * k + 2.5) * RISE, tint(PALE, 0.8 if k % 2 else 0.92), up)
            else:
                rows = [] if royal else [(0.5 + k * DEEP, LOW + k * RISE, k) for k in range(8)]
                rows += [(UP_D + k * DEEP, UP + k * RISE, k + 8) for k in range(8)]
                for d, z, k in rows:
                    # The front of a row is the seat of those behind their own feet: a board, a cushion, or bare stone.
                    c = RED if noble and k < 8 and k else PLANK if k < 8 else (*srgb(0xCDA377), 0.0)
                    strip(d, d + 0.62, z, z, c if k % 8 else FLOOR, up)
                    strip(d + 0.62, d + DEEP, z, z, FLOOR, up)
                    strip(d + DEEP, d + DEEP, z, z + RISE, tint(STONE, 0.9), o)
            strip(0, 0.5, LOW, LOW, PALE, up)
            strip(WALK_D, UP_D, WALK, WALK, FLOOR, up)
            strip(UP_D, UP_D, WALK, UP, tint(STONE, 0.94), o)
            strip(TOP_D, OUT - 0.4, TOP, TOP, FLOOR, up)
            if not lite and not royal:
                # A crimson band with a gold edge along the walk.
                strip(UP_D - 0.03, UP_D - 0.03, WALK + 0.66, WALK + 1.3, CRIMSON, o)
                strip(UP_D - 0.06, UP_D - 0.06, WALK + 1.24, WALK + 1.42, GOLD, o)
        # The parapet over the sand; at two flights of each half one comes up from the field.
        cut = 0.0 if lite else 1.25
        for i in range(2 * m):
            if sy < 0 and i in (m - 1, m):
                continue
            wide = frame(sy, m, i, 0, i + 1)[1]
            a = i + (cut / wide if i in (flights[0], flights[3]) else 0)
            b = i + 1 - (cut / wide if i + 1 in (flights[0], flights[3]) else 0)
            for d, n in ((0.0, 1), (0.5, -1)):
                F, _ = frame(sy, m, i, d, i + 1)
                quad(s, P(a, d, LOW), P(b, d, LOW), P(b, d, LOW + 0.95), P(a, d, LOW + 0.95), STONE, F[:3, :3] @ [0, float(n), 0])
            F, long = frame(sy, m, a, -0.08, b)
            brick(s, F, -long / 2, long / 2, -0.66, 0.0, LOW + 0.95, LOW + 1.12, PALE)
            if lite:
                continue
            for e, t in ((a, 1), (b, -1)):
                if e % 1:
                    M, _ = frame(sy, m, e, 0.25)
                    brick(s, M, -0.3, 0.3, -0.36, 0.36, -1, LOW + 1.5, PALE)
                    spin(s, [(0.34, LOW + 1.5), (0.3, LOW + 1.8), (0.001, LOW + 2.2)], 8, GOLD, tuple(M[:3, 3]))
            if i % 2 == 0:
                M, _ = frame(sy, m, i + 0.5, -0.02)
                shield(s, M @ turned(180), 0, -0.05, 1.75, 1.15, 1.45, lite=True)
            if i % 4 == 2 and not (sy < 0 and abs(i - m) < 3):
                # Pennons of the houses and lands that ride today.
                x, y, _ = P(i, 0.25, 0)
                spin(s, [(0.09, LOW + 1.1), (0.06, LOW + 5.4)], 5, WOOD, (x, y, 0))
                spin(s, [(0.05, LOW + 5.35), (0.16, LOW + 5.55), (0.001, LOW + 5.95)], 5, GOLD, (x, y, 0))
                c = GUESTS[(i // 4 + (3 if sy > 0 else 0)) % 6]
                M, _ = frame(sy, m, i, 0.25)
                q = Soup()
                for g in (-1, 1):
                    v = np.array([(0.05, g * 0.02, LOW + 5.3), (0.9, g * 0.02 + 0.14, LOW + 5.16), (1.9, g * 0.02 - 0.05, LOW + 4.75), (0.9, g * 0.02 + 0.14, LOW + 4.36), (0.05, g * 0.02, LOW + 4.2)])
                    q.add(v, [[0, 1, 3, 4], [1, 2, 2, 3]], c, n=np.tile([0, float(g), 0], (5, 1)))
                s.merge(q, M)
        if not lite:
            for i in flights:
                def stair(d, d1, z, z1):
                    F = frame(sy, m, i, d)[0]
                    v = lambda x, y, z_: (F @ [x, -y, z_, 1])[:3]
                    k = d1 - d
                    quad(s, v(-1.15, 0, z), v(1.15, 0, z), v(1.15, 0, z1), v(-1.15, 0, z1), PALE, F[:3, :3] @ [0, 1.0, 0])
                    quad(s, v(-1.15, 0, z1), v(1.15, 0, z1), v(1.15, k, z1), v(-1.15, k, z1), tint(PALE, 1.06), up)
                    for x in (-1.15, 1.15):
                        quad(s, v(x, 0, z), v(x, k, z), v(x, k, z1), v(x, 0, z1), PALE, F[:3, :3] @ [x, 0, 0])

                for z0, d0 in ((LOW, 0.5), (UP, UP_D)):
                    for k in range(8):
                        d, z = d0 + k * DEEP, z0 + k * RISE
                        stair(d + 0.7, d + DEEP, z - 0.1, z + 0.4)
                        F = frame(sy, m, i, d)[0]
                        quad(s, *[(F @ [x, y, z + 0.04, 1])[:3] for x, y in ((-1.15, 0), (1.15, 0), (1.15, -0.72), (-1.15, -0.72))], PALE, up)
                for k in range(3):
                    stair(UP_D - 1.05 + 0.35 * k, UP_D, WALK - 0.1, WALK + 0.37 * (k + 1))
            for i, g in ((flights[0], 1), (flights[3], -1)):
                # From the sand along the podium up to the first row.
                M, _ = frame(sy, m, i, 0)
                t = 1 if (M[:3, :3] @ [1.0, 0, 0])[0] * g < 0 else -1
                brick(s, M, -1.15, 1.15, -0.45, 1.75, -1, LOW + 0.03, PALE)
                for k in range(6):
                    brick(s, M, *sorted((t * (1.15 + 0.52 * k), t * (1.15 + 0.52 * (k + 1)))), -0.45, 1.75, -1, LOW - 0.327 * (k + 1), PALE)
        outer_wall(s, w, sy, m, lite)
        # The stands' ends along the ways in, stepped like the rows.
        for i in (0, 2 * m):
            g = 1 if i == 0 else -1
            rows = [(0.0, 0.5, LOW)] + [(0.5 + k * DEEP, 0.5 + (k + 1) * DEEP, LOW + k * RISE) for k in range(8)] + [(WALK_D, UP_D, WALK)] + [(UP_D + k * DEEP, UP_D + (k + 1) * DEEP, UP + k * RISE) for k in range(8)] + [(TOP_D, OUT, TOP)]
            if lite:
                rows = [(0, WALK_D, LOW + 2.5), (WALK_D, UP_D + 5, UP), (UP_D + 5, OUT, TOP)]
            for a, b, z in rows:
                x0, x1 = sorted((P(i, a, 0)[0], P(i, b, 0)[0]))
                y0, y1 = sorted((sy * HALF, sy * (HALF + 0.55)))
                brick(s, I, x0, x1, y0, y1, -1, z + 0.95, BRICKS)
                if not lite:
                    brick(s, I, x0 - 0.05, x1 + 0.05, y0 - 0.07, y1 + 0.07, z + 0.95, z + 1.1, PALE)


def outer_wall(s, w, sy, m, lite):
    """Two storeys of pointed arches between buttresses, a crown with ivory horns."""
    mid, top = 8.4, TOP + 1.2
    for i in range(2 * m):
        if sy < 0 and i in (m - 1, m) and not lite:
            # The royal front stands here.
            quad(s, *[(frame(sy, m, i, OUT, i + 1)[0] @ [x, 0.02, z, 1])[:3] for x, z in ((-4, 8), (4, 8), (4, TOP + 1.2), (-4, TOP + 1.2))], BRICKS, (0, -1, 0))
            quad(s, *[(frame(sy, m, i, OUT, i + 1)[0] @ [x, 0.9, z, 1])[:3] for x, z in ((-4, TOP), (4, TOP), (4, TOP + 1.2), (-4, TOP + 1.2))], BRICKS, (0, 1, 0))
            continue
        T, wide = frame(sy, m, i, OUT, i + 1)
        h = wide / 2
        if i in (0, 2 * m - 1) and not lite:
            # Behind the drum towers of the gates.
            continue
        q, g = Soup(), Soup()
        if lite:
            quad(q, (-h, 0, -4), (h, 0, -4), (h, 0, top), (-h, 0, top), BRICKS, (0, -1, 0))
            quad(q, (h, 0.9, TOP), (-h, 0.9, TOP), (-h, 0.9, top), (h, 0.9, top), BRICKS, (0, 1, 0))
            quad(q, (-h, 0, top), (h, 0, top), (h, 0.9, top), (-h, 0.9, top), PALE, (0, 0, 1))
            for k in (-1, 1):
                for foot, sp, r in ((0, 4.6, 2.5), (9.6, 12.4, 2.1)):
                    x, a = k * h / 2, h / 2 - 0.75
                    v = np.array([(x - a, -0.06, foot), (x + a, -0.06, foot), (x + a, -0.06, sp), (x, -0.06, sp + r), (x - a, -0.06, sp)])
                    q.add(v, [[0, 1, 2], [0, 2, 4], [4, 2, 3]], tint(SHADE, 0.72), n=np.tile([0, -1.0, 0], (5, 1)))
            quad(q, (-h, -0.3, mid - 0.4), (h, -0.3, mid - 0.4), (h, -0.3, mid + 0.4), (-h, -0.3, mid + 0.4), PALE, (0, -1, 0))
            quad(q, (-h, -0.3, TOP - 0.3), (h, -0.3, TOP - 0.3), (h, -0.3, TOP + 0.3), (-h, -0.3, TOP + 0.3), GOLD, (0, -1, 0))
        else:
            hw = h - 0.95
            bay(q, h, -4, mid, 1.0, hw, -4, 4.3, 2.7)
            quad(q, (-h, 3.0, -1), (h, 3.0, -1), (h, 3.0, mid), (-h, 3.0, mid), tint(SHADE, 0.86), (0, -1, 0))
            quad(q, (-h, 1.0, 0.1), (h, 1.0, 0.1), (h, 3.0, 0.1), (-h, 3.0, 0.1), FLOOR, (0, 0, 1))
            quad(q, (-h, 1.0, mid), (h, 1.0, mid), (h, 3.0, mid), (-h, 3.0, mid), tint(SHADE, 0.7), (0, 0, -1))
            bay(q, h, mid, TOP, 0.9, hw - 0.25, 9.6, 12.0, 2.3)
            quad(q, (-h, 1.3, mid), (h, 1.3, mid), (h, 1.3, TOP), (-h, 1.3, TOP), tint(SHADE, 0.96), (0, -1, 0))
            p = [(-0.7, 10.3), (0.7, 10.3), (0.7, 12.0), (0, 13.4), (-0.7, 12.0)]
            quad(q, (-1.0, 1.27, 10.0), (1.0, 1.27, 10.0), (1.0, 1.27, 12.3), (-1.0, 1.27, 12.3), PALE, (0, -1, 0))
            q.add(np.array([(-1.0, 1.27, 12.3), (1.0, 1.27, 12.3), (0, 1.27, 14.1)]), [[0, 1, 2]], PALE, n=np.tile([0, -1.0, 0], (3, 1)))
            g.add(np.array([(x, 1.24, z) for x, z in p]), [[0, 1, 2], [0, 2, 4], [4, 2, 3]], cc.leaded([(x, 1.24, z) for x, z in p], 0, 10.3, 0.7, 3.1), n=np.tile([0, -1.0, 0], (5, 1)))
            ledge(q, h + 0.02, -0.34, 0, mid - 0.35, mid + 0.25, PALE)
            quad(q, (-h, -0.37, mid - 0.2), (h, -0.37, mid - 0.2), (h, -0.37, mid + 0.08), (-h, -0.37, mid + 0.08), GOLD, (0, -1, 0))
            ledge(q, h + 0.03, -0.4, 0, TOP - 0.5, TOP + 0.1, PALE)
            ledge(q, h + 0.02, -0.2, 0.5, TOP + 0.1, top, STONE)
            quad(q, (-h, 0.5, TOP), (h, 0.5, TOP), (h, 0.5, top), (-h, 0.5, top), STONE, (0, 1, 0))
            for x in (-h * 0.5, h * 0.5):
                brick(q, I, x - 0.7, x + 0.7, -0.25, 0.5, top, top + 1.1, PALE)
        both(s, w, q, g, T)
        if i in (0, 1, 2 * m - 1) or (lite and sy < 0 and i == m):
            continue
        T, _ = frame(sy, m, i, OUT)
        if lite:
            brick(s, T, -0.7, 0.7, -1.3, 0.3, -4, TOP - 1, STONE)
        else:
            brick(s, T, -0.72, 0.72, -1.8, 0.3, -4, mid - 0.8, STONE)
            for k, (z0, z1, d0, d1) in enumerate(((mid - 0.8, mid + 0.5, 1.8, 1.0), (TOP - 2.2, TOP - 1.0, 1.0, 0.36))):
                quad(s, *[(T @ [x, -d, z, 1])[:3] for x, d, z in ((-0.72, d0, z0), (0.72, d0, z0), (0.72, d1, z1), (-0.72, d1, z1))], PALE, T[:3, :3] @ [0, -0.7, 0.7])
                for x in (-0.72, 0.72):
                    v = np.array([(T @ [x, -d, z, 1])[:3] for d, z in ((d0, z0), (0, z0), (0, z1), (d1, z1))])
                    quad(s, *v, STONE, T[:3, :3] @ [x, 0, 0])
            brick(s, T, -0.72, 0.72, -1.0, 0.3, mid + 0.5, TOP - 2.2, STONE)
        if i % 2 == (0 if not lite else i % 2) and not (sy < 0 and abs(i - m) < 2 and not lite):
            brick(s, T, -0.6, 0.6, -0.55, 0.6, TOP, top + 0.7, PALE)
            horn(s, (T @ [0, -0.1, top + 0.4, 1])[:3], (T[:3, :3] @ [0, -1.0, 0])[:2], 4.6, 0.55, IVORY, 0.42, 4 if not lite else 3)
        elif not lite:
            brick(s, T, -0.45, 0.45, -0.45, 0.6, TOP, top + 1.3, PALE)
            spin(s, [(0.42, top + 1.3), (0.5, top + 1.7), (0.001, top + 2.9)], 6, GOLD, tuple((T @ [0, 0.05, 0, 1])[:3]))
        if not lite and i % 8 == 4 and i not in (0, m):
            banner(s, T, 0, TOP - 2.3, 1.7, 3.0, y=-1.06)


# ---------------------------------------------------------------- the dragon


def sail(a, v):
    """The wing's surface over the north stand: a in degrees round the ring from the east, v from the crown of the wall (0) to its edge high over the seats (1)."""
    t = math.radians(a)
    d = OUT - 0.3 - 22.5 * v ** 1.15
    high = float(np.interp(a, [12, 26, 40, 55, 72, 95, 125, 158], [25, 30, 36.5, 40.5, 38.5, 35, 30.5, 26]))
    low = 20.4
    return np.array([(A + d) * math.cos(t), (B + d) * math.sin(t), low + (high - low) * math.sin(min(1, v) * math.pi / 2) ** 0.85])


WRIST = 53.0
TIPS = (59.0, 80.0, 104.0, 130.0, 157.0)


def finger(k, t):
    """Point t (0 at the wrist, 1 at the tip on the wall) of a finger; -1 is the arm."""
    if k < 0:
        return sail(WRIST + (17 - WRIST) * t, 1 - 0.92 * t ** 1.5 + 0.1 * math.sin(math.pi * min(1, t * 1.6)) * (t < 0.625))
    e = (1.35, 1.6, 2.0, 2.7, 4.2)[k]
    return sail(WRIST + (TIPS[k] - WRIST) * t, 1 - t ** e * (1 if k < 4 else 0.9))


def wings(s, lite):
    for g in (1, -1):
        turn = np.array([1.0, g, 1.0])
        n = 5 if lite else 7
        for k in range(5):
            r = 1.0 - 0.07 * k if k < 4 else 1.05
            ts = np.linspace(0, 1, 6 if lite else 13)
            pts = [(*(finger(k, t) * turn), r * (1 - 0.62 * t)) for t in ts]
            tube(s, pts, n, 1)
            tip = finger(k, 1.0) * turn
            o = np.array([tip[0] / 79 ** 2, tip[1] / 59 ** 2])
            o = o / np.linalg.norm(o)
            # The claw that grips the wall's crown, on a pier of its own.
            horn(s, tip - [0, 0, 0.3], o, 3.4, 0.62, IVORY, 1.35, 3 if lite else 5)
            if k < 4:
                foot = (tip[0] + o[0] * 0.9, tip[1] + o[1] * 0.9, 0)
                spin(s, [(1.75, -4), (1.6, 1.2), (1.3, 1.6), (1.3, 18.6), (1.75, 19.2), (1.75, 20.0), (0.001, 20.7)], 6 if lite else 10, STONE, foot)
                if not lite:
                    for z in (8.4, 17.6):
                        spin(s, [(1.28, z - 0.3), (1.52, z), (1.28, z + 0.3)], 10, GOLD, foot)
            if not lite:
                for t in (0.3, 0.7):
                    a, b = finger(k, t) * turn, finger(k, t + 0.012) * turn
                    q = (b - a) / np.linalg.norm(b - a)
                    rr = r * (1 - 0.62 * t) + 0.1
                    tube(s, [(*(a - q * 0.3), rr), (*(a + q * 0.3), rr * 0.99)], 8, 1, GOLD)
        # The arm: from the breast over the gate to the shoulder, the elbow, the wrist.
        arm = [(66.0, 0.0, 19.0, 3.2), (66.5, 9.0, 20.0, 3.1), (67.5, 15.5, 21.5, 3.0)] + [(*finger(-1, t), r) for t, r in ((0.82, 2.5), (0.6, 2.0), (0.35, 1.7), (0.15, 1.45), (0, 1.5))]
        tube(s, [(x, y * g, z, r) for x, y, z, r in arm], 6 if lite else 10, 1 if lite else 3)
        wr = finger(0, 0) * turn
        dr.skin(s, [[wr + np.array([math.cos(b) * math.cos(a), math.sin(b) * math.cos(a), math.sin(a)]) * 1.9 for b in np.arange(8) * math.pi / 4] for a in np.linspace(-1.45, 1.45, 5)], BONE, ends=False)
        horn(s, wr + [0, 0, 1.0], (0.8, 0.5 * g), 6.2, 1.15, IVORY, 0.4, 4 if lite else 7)
        horn(s, wr + [1.2, 0, 0.6], (1.0, 0.1 * g), 3.0, 0.7, IVORY, 0.8, 3 if lite else 5)
        for t, r in ((0.35, 1.6), (0.62, 1.8), (0.86, 2.0)):
            a = finger(-1, t) * turn
            horn(s, a + [0, 0, r * 0.7], (0.7, 0.6 * g), 2.8, 0.6, IVORY, 0.6, 3 if lite else 5)
        # Cloth, a panel between any two fingers, hanging in bows to a gold rope.
        for k in range(-1, 4):
            m, nq = (7, 4) if lite else (11, 8)
            sag = (0.2, 0.2, 0.19, 0.19, 0.2)[k + 1]
            col = np.array((CREAM if k % 2 == 0 else RED)[:3])
            rows, cols = np.zeros((m, nq, 3)), np.zeros((m, nq, 3))
            for i, t in enumerate(np.linspace(0.015, 1, m)):
                for j, q in enumerate(np.linspace(0, 1, nq)):
                    bow = 4 * q * (1 - q)
                    tt = t * (1 - sag * bow)
                    a, b = finger(k, tt), finger(k + 1, tt)
                    p = a + (b - a) * q
                    # Between two fingers the straight line cuts the ring's curve: back out to the surface, less the bow.
                    mid = np.array([p[0] / (A + 22) ** 2, p[1] / (B + 22) ** 2, 0])
                    mid = mid / np.linalg.norm(mid) * 0.75 + [0, 0, 0.66]
                    p = p + mid * np.linalg.norm(b - a) * 0.055 * bow
                    rows[i, j] = p * turn
                    cols[i, j] = col * (0.8 + 0.2 * bow ** 0.6) * (0.9 + 0.12 * t)
            nn = np.cross(np.gradient(rows, axis=1), np.gradient(rows, axis=0))
            nn /= np.maximum(np.linalg.norm(nn, axis=2, keepdims=True), 1e-9)
            if (nn[..., 2]).sum() < 0:
                nn = -nn
            # Triangles, so that both sheets fold along the same lines and never cross.
            f = [t for i in range(m - 1) for j in range(nq - 1) for c in [i * nq + j] for t in ([c, c + 1, c + nq + 1], [c, c + nq + 1, c + nq])]
            for o, dim in ((1, 1.0), (-1, 0.86)):
                s.add((rows + nn * 0.05 * o).reshape(-1, 3), f, np.concatenate([cols.reshape(-1, 3) * dim, np.zeros((m * nq, 1))], 1), n=(nn * o).reshape(-1, 3))
            if not lite:
                tube(s, [(*p, 0.2) for p in rows[-1]], 4, 1, GOLD)


def dragon(s, w, lite):
    """The neck and head over the east gate, the tail over the west gate."""
    neck = [(58.4, 0, 17.8, 0.4, 0.3), (59.6, 0, 17.9, 2.2, 1.8), (62.5, 0, 18.5, 3.6, 3.1), (67.0, 0, 21.0, 4.0, 4.0), (70.6, 0, 25.0, 3.3, 3.5), (71.0, 0, 29.0, 2.5, 2.8), (70.0, 0, 32.6, 2.2, 2.4), (71.2, 0, 35.2, 2.2, 2.2), (73.4, 0, 35.4, 2.2, 1.9)]
    tube(s, neck, 7 if lite else 12, 1 if lite else 3)
    kept = dr.SKULL, dr.FORE, dr.SIDE, dr.OVER, dr.BIG
    fore = np.array([0.95, 0, -0.31])
    dr.SKULL, dr.FORE, dr.SIDE, dr.BIG = np.array([73.0, 0, 35.2]), fore / np.linalg.norm(fore), np.array([0, 1.0, 0]), 2.95
    dr.OVER = np.cross(dr.FORE, dr.SIDE)
    at = dr.at
    q = Soup()
    for g in (-1, 1):
        k = dr.BIG
        dr.limb(q, [(*at(-0.45, g * 0.52, 0.42), 0.2 * k), (*at(0.2, g * 0.64, 0.5), 0.27 * k), (*at(0.75, g * 0.62, 0.42), 0.24 * k), (*at(1.25, g * 0.47, 0.24), 0.17 * k), (*at(2.0, g * 0.27, 0.16), 0.1 * k)], 10)
        dr.limb(q, [(*at(-0.5, g * 0.55, -0.25), 0.3 * k), (*at(0.1, g * 0.66, -0.25), 0.36 * k), (*at(0.8, g * 0.52, -0.2), 0.22 * k)], 10)
        dr.limb(q, [(*at(2.35, g * 0.2, 0.12), 0.1 * k), (*at(2.68, g * 0.22, 0.12), 0.16 * k), (*at(2.92, g * 0.18, 0.0), 0.09 * k)], 10)
    head = dr.spline([(-0.9, 0.55, 0.55, 0.55), (-0.3, 0.7, 0.6, 0.56), (0.3, 0.72, 0.56, 0.42), (0.9, 0.56, 0.42, 0.34), (1.5, 0.43, 0.3, 0.31), (2.1, 0.36, 0.23, 0.3), (2.6, 0.34, 0.22, 0.3), (2.9, 0.25, 0.15, 0.3), (3.08, 0.12, 0.05, 0.26)], 4)
    dr.skin(q, [dr.section(*h) for h in head], BONE)
    v, n, f = dr.one_skin(q, 0.2, 420 if lite else 1420)
    s.add(v, f, (*BONE, 0.0), n=n)
    # The jaw hangs open: a gate's guardian.
    rows = []
    for f_, wd, hi, lo in dr.spline([(-0.4, 0.5, -0.2, 0.8), (0.4, 0.6, -0.42, 0.95), (1.2, 0.45, -0.72, 1.12), (2.0, 0.34, -0.98, 1.3), (2.6, 0.2, -1.12, 1.36)], 2 if lite else 3):
        rows.append([at(f_, wd * math.cos(t), (-lo + hi) / 2 + (hi + lo) / 2 * math.sin(t)) for t in np.arange(8 if lite else 12) * math.tau / (8 if lite else 12)])
    dr.skin(s, rows, BONE * 0.97)
    spike = lambda p, r, n=6: dr.spike(s, p, r * dr.BIG, 4 if lite else n)
    for g in (-1, 1):
        spike([at(0.1, g * 0.34, 0.2), at(-0.7, g * 0.58, 0.86), at(-1.9, g * 0.92, 1.35), at(-3.0, g * 1.12, 1.5), at(-3.7, g * 1.1, 2.0)], 0.25, 8)
        spike([at(-0.1, g * 0.5, 0.12), at(-1.0, g * 0.95, 0.36), at(-1.8, g * 1.2, 0.5), at(-2.3, g * 1.28, 0.85)], 0.17, 8)
        a = np.arange(10) * math.tau / 10
        e = at(0.98, g * 0.6, 0.17)
        out = dr.SIDE * g * 0.86 + dr.FORE * 0.42 + dr.OVER * 0.12
        out /= np.linalg.norm(out)
        x = np.cross(dr.OVER, out)
        x /= np.linalg.norm(x)
        y = np.cross(out, x)
        for hw, hh, o, c, into in ((0.26, 0.16, 0.0, dr.DARK, s), (0.2, 0.11, 0.03, np.array(srgb(0xFFB52E)), w)):
            v = np.array([e + (out * o + x * math.cos(t) * hw + y * math.sin(t) * hh) * dr.BIG for t in a])
            into.add(np.concatenate([[e + out * (o + 0.035) * dr.BIG], v]), [[0, 1 + j, 1 + (j + 1) % 10] for j in range(10)], (*c, 0.0), n=np.tile(out, (11, 1)))
        if not lite:
            for f_, q_, z, k in ((-0.55, 0.78, -0.08, 1.25), (-0.4, 0.82, -0.36, 1.05), (-0.2, 0.7, -0.62, 0.8)):
                spike([at(f_ + 0.25, g * (q_ - 0.34), z), at(f_ - 0.45 * k, g * (q_ + 0.22 * k), z - 0.03), at(f_ - 1.0 * k, g * (q_ + 0.3 * k), z + 0.1 * k)], 0.12)
            def fang(a, b, r):
                x = np.cross(b - a, dr.SIDE)
                x, y = x / np.linalg.norm(x) * r, dr.SIDE * r
                e = [x, y, -x, -y]
                for i in range(4):
                    s.add(np.array([a + e[i], a + e[(i + 1) % 4], b]), [[0, 1, 2]], (*BONE, 0.0), n=np.tile((e[i] + e[(i + 1) % 4]) / r / 1.42, (3, 1)))

            for f_, wd, k in ((1.2, 0.44, 0.2), (1.65, 0.38, 0.22), (2.1, 0.34, 0.2), (2.6, 0.3, 0.42)):
                fang(at(f_, g * wd * 0.9, -0.22), at(f_ - 0.05, g * wd * 0.92, -0.26 - k * 1.3), 0.07 * dr.BIG)
            for f_, wd, z in ((1.5, 0.38, -0.8), (2.0, 0.31, -0.95), (2.4, 0.22, -1.08)):
                fang(at(f_, g * wd * 0.95, z - 0.02), at(f_ - 0.04, g * wd, z + 0.36), 0.06 * dr.BIG)
    spike([at(2.55, 0, 0.08), at(2.45, 0, 0.4), at(2.15, 0, 0.62)], 0.13)
    dr.SKULL, dr.FORE, dr.SIDE, dr.OVER, dr.BIG = kept
    # Plates down the throat, spines down the neck.
    p = dr.spline(neck[2:], 5)
    t, u, up = dr.frames(p[:, :3], (0, 1.0, 0))
    if up[8][0] > 0:
        up = -up
    if not lite:
        for i in range(8, len(p) - 5, 2):
            r = []
            for k, o in ((0, 0.05), (1, 0.18), (2, 0.34), (2.02, 0.0)):
                j = min(len(p) - 1, i + int(k))
                c = p[j, :3] + t[j] * (k - int(k))
                r.append([c + u[j] * math.sin(b) * (p[j, 3] + o) - up[j] * math.cos(b) * (p[j, 4] + o) for b in np.linspace(-0.95, 0.95, 7)])
            r = np.array(r)
            nn = np.cross(np.gradient(r, axis=1), np.gradient(r, axis=0))
            nn /= np.maximum(np.linalg.norm(nn, axis=2, keepdims=True), 1e-9)
            if (nn * (r - p[i, :3])).sum() < 0:
                nn = -nn
            s.add(r.reshape(-1, 3), [[a * 7 + b, a * 7 + b + 1, a * 7 + b + 8, a * 7 + b + 7] for a in range(3) for b in range(6)], tint((*srgb(0xEAD9B4), 0.0), 1.0), n=nn.reshape(-1, 3))
    for i in range(3, len(p) - 4, 6 if lite else 3):
        foot = p[i, :3] + up[i] * (p[i, 4] - 0.2)
        dr.spike(s, [foot, foot + up[i] * 1.5 - t[i] * 0.5, foot + up[i] * 2.1 - t[i] * 1.9], 0.55, 4 if lite else 5, flat=0.6)
    tail = [(-68.6, 0, 19.0, 0.3), (-69.2, 0, 19.3, 1.7), (-71.6, 0, 21.0, 2.5), (-75.5, 1.5, 24.5, 1.9), (-78.5, 3.5, 29.0, 1.35), (-78.0, 3.0, 34.0, 0.9), (-80.5, 0.0, 37.6, 0.55), (-84.5, -1.5, 38.2, 0.25)]
    tube(s, tail, 6 if lite else 10, 2 if lite else 3)
    p = dr.spline(tail, 4)
    t = np.gradient(p[:, :3], axis=0)
    t /= np.linalg.norm(t, axis=1, keepdims=True)
    for i in range(2, len(p) - 1, 5 if lite else 3):
        o = np.array([1.0, 0, 0.5]) - t[i] * (t[i] @ [1.0, 0, 0.5])
        o /= max(0.3, np.linalg.norm(o))
        foot = p[i, :3] + o * p[i, 3] * 0.8
        dr.spike(s, [foot, foot + o * 0.9 + t[i] * 0.4, foot + o * 1.2 + t[i] * 1.3], 0.2 + p[i, 3] * 0.14, 4 if lite else 5, flat=0.6)
    e = np.array(tail[-1][:3])
    for q_ in ((-2.8, -0.6, -0.4), (-1.6, 1.6, 0.8), (-1.4, -2.0, 0.6), (0.2, 0.2, 2.0)):
        dr.spike(s, [e + [1.2, 0.3, 0], e + np.array(q_) * 0.5, e + np.array(q_)], 0.5, 4 if lite else 5, flat=0.6)


def gate(s, w, sx, lite):
    """Nine metres wide, twelve high, between two drum towers; two tusks stand before it."""
    x0, x1, top = 70.0, 78.0, 19.4
    T = turned(90 * sx)
    h = 17.0 if sx > 0 else 19.0
    cone = 8.0 if sx > 0 else 10.0
    q = Soup()
    n = 4 if lite else 6
    wall(q, -6.3, 6.3, -1, top, -x1, -x0, [(0, 4.55, -1, 6.6, 5.6)], BRICKS, n=n)
    for deg, y in ((0, -x1), (180, x0)):
        t, lamps = Soup(), Soup()
        if not lite:
            for hw, wide, out, c in ((4.55, 0.34, 0.25, PALE), (4.89, 0.2, 0.45, GOLD), (5.09, 0.5, 0.62, PALE)):
                moulding(t, 0, hw, 0.3, 6.6, 5.6 + (hw - 4.55) * 1.6, y, wide, out, c, n)
            ledge(t, 6.3, y - 0.5, y, 18.6, top, PALE)
            ledge(t, 6.3, y - 0.56, y, 18.3, 18.6, GOLD)
            for x in (-4.4, 4.4):
                spin(lamps, [(0.001, 9.2), (0.42, 9.6), (0.34, 10.5), (0.001, 10.6)], 6, WARM, (x, y - 1.0, 0), smooth_=False)
                spin(t, [(0.5, 10.5), (0.05, 11.2)], 6, GOLD, (x, y - 1.0, 0), smooth_=False)
                brick(t, I, x - 0.08, x + 0.08, y - 1.05, y, 11.1, 11.3, IRON)
        if sx < 0 or y < 0:
            # Inside the east gate the breast hangs over this place.
            shield(t, I, 0, y - 0.68, 15.7, 4.6, 5.4, lite)
        if y < 0 or sx < 0:
            for k in range(5 if not lite else 3):
                u = (k - (2 if not lite else 1)) * (2.7 if not lite else 5.0)
                brick(t, I, u - 0.7, u + 0.7, y - 0.4, y + 0.9, top, top + 1.5, PALE)
                if sx < 0 and abs(u) > 2:
                    horn(t, (u, y + 0.2, top + 1.3), (u * 0.05, -1), 3.4, 0.5, IVORY, 0.4, 3 if lite else 5)
        q.merge(t, turned(deg))
        w.merge(lamps, T @ turned(deg))
    s.merge(q, T)
    # The way: paved from the sand to the street, one low step at its mouth.
    inner = ring(1, 16, 0, 0)[0]
    a, b = sorted((sx * inner, sx * 81.0))
    quad(s, (a, -HALF, 0.3), (b, -HALF, 0.3), (b, HALF, 0.3), (a, HALF, 0.3), FLOOR, (0, 0, 1))
    quad(s, (sx * 81.0, -HALF, -1), (sx * 81.0, HALF, -1), (sx * 81.0, HALF, 0.3), (sx * 81.0, -HALF, 0.3), PALE, (sx, 0, 0))
    for k in (-1, 1):
        y = k * 10.6
        if lite:
            spin(s, [(5.6, -4), (4.9, 6), (4.8, h - 2.4), (5.8, h - 0.4), (5.8, h + 3)], 10, STONE, (sx * 74.6, y, 0))
            spin(s, [(5.2, h + 3), (3, h + 3 + cone * 0.36), (0.1, h + 3 + cone)], 8, SLATE, (sx * 74.6, y, 0), smooth_=False)
            spin(s, [(0.4, h + 2.5 + cone), (0.4, h + 4 + cone), (0.001, h + 7 + cone)], 4, GOLD, (sx * 74.6, y, 0))
        else:
            drum(s, w, sx * 74.6, y, 4.95, h, cone, slits=((10.0, 25 * k * sx),), face=90 * sx)
        for deg in (-60, 60, 180) if lite else (-55, 0, 55, 180):
            t = math.radians(deg)
            o = np.array([math.cos(t) * sx, math.sin(t)])
            horn(s, (sx * 74.6 + o[0] * 5.4, y + o[1] * 5.4, h + 1.0), o, 3.6, 0.55, IVORY, 0.3, 3 if lite else 4)
        # The tusks.
        horn(s, (sx * 79.6, k * 6.0, -0.5), (-sx * 0.05, -k * 0.55), 13.0, 0.95, IVORY, 0.42, 4 if lite else 9)
        spin(s, [(1.35, -1), (1.3, 0.9), (1.0, 1.2)], 8, GOLD if not lite else PALE, (sx * 79.6, k * 6.05, 0))
        if not lite:
            banner(s, turned(90 * sx, sx * 74.6, y) @ turned(-14 * k * sx), 0, 14.4 if sx > 0 else 16.2, 2.6, 7.0, y=-5.35)


def royal(s, w, lite):
    """The royal box: a loggia of gold and blue over the sand, and its front to the castle."""
    T = turned(180, 0, -B)
    P = lambda x, y, z: tuple((T @ [x, y, z, 1])[:3])
    f, hw, back = WALK, 8.2, WALK_D
    eave = f + 7.2
    brick(s, T, -hw, hw, 0.2 - 0.6, back + 0.1, -1.2, f + 0.03, STONE)
    beam(s, T, -hw - 0.3, hw + 0.3, -0.9, back, f - 0.75, f - 0.1, PALE)
    quad(s, P(-hw, -0.4, f + 0.06), P(hw, -0.4, f + 0.06), P(hw, back, f + 0.06), P(-hw, back, f + 0.06), FLOOR, (0, 0, 1))
    n = 6 if lite else 9
    posts = [(x, y) for x in ((-7.6, 7.6) if lite else (-7.6, -4.2, 4.2, 7.6)) for y in (0.1, 11.0)] + ([] if lite else [(x, y) for x in (-7.6, 7.6) for y in (3.8, 7.4)])
    for x, y in posts:
        spin(s, [(0.62, f), (0.62, f + 0.35), (0.42, f + 0.6), (0.36, eave - 1.0), (0.62, eave - 0.45), (0.62, eave)], n, PALE, P(x, y, 0))
        if not lite:
            spin(s, [(0.4, eave - 1.35), (0.5, eave - 1.2), (0.4, eave - 1.05)], n, GOLD, P(x, y, 0))
    beam(s, T, -hw - 0.2, hw + 0.2, -0.5, 11.6, eave, eave + 0.9, PALE)
    beam(s, T, -hw - 0.35, hw + 0.35, -0.65, 11.75, eave + 0.9, eave + 1.2, GOLD)
    quad(s, P(-hw, -0.4, eave - 0.03), P(hw, -0.4, eave - 0.03), P(hw, 11.5, eave - 0.03), P(-hw, 11.5, eave - 0.03), (*srgb(0x35538F), 0.0), (0, 0, -1))
    roof(s, T @ turned(90), -0.4, 11.4, hw - 0.4, eave + 1.7, 6.6)
    shield(s, T, 0, -0.75, eave + 4.0, 3.9, 4.6, lite)
    for x in (-hw, hw):
        for y in (-0.2, 11.0):
            horn(s, P(x, y, eave + 1.0), (T[:3, :3] @ [np.sign(x), -0.4 if y < 0 else 0.4, 0])[:2], 4.2, 0.5, IVORY, 0.5, 3 if lite else 6)
    if not lite:
        for k in range(5):
            horn(s, P(0, 1.6 + k * 2.1, eave + 8.2), (0, -1), 1.9, 0.32, IVORY, 0.7, 3)
    # Three thrones under a canopy of crimson, the king's between two wings.
    brick(s, T, -5.2, 5.2, 10.2, 10.6, f, eave, BRICKS)
    quad(s, P(-4.9, 10.14, f), P(4.9, 10.14, f), P(4.9, 10.14, eave - 0.4), P(-4.9, 10.14, eave - 0.4), CRIMSON, (0, 1, 0))
    if lite:
        brick(s, T, -4, 4, 8.6, 9.6, f, f + 2.4, GOLD)
    else:
        for x in (-4.9, 4.9):
            brick(s, T, x - 0.12, x + 0.12, 10.05, 10.2, f, eave - 0.4, GOLD)
        crest(s, T, 0, 10.08, f + 4.9, 3.6, GOLD)
        brick(s, T, -5.0, 5.0, 6.8, 10.2, f, f + 0.3, PALE)
        brick(s, T, -4.6, 4.6, 7.4, 10.2, f + 0.3, f + 0.6, PALE)
        quad(s, P(-1.1, -0.3, f + 0.1), P(1.1, -0.3, f + 0.1), P(1.1, 6.8, f + 0.1), P(-1.1, 6.8, f + 0.1), RED, (0, 0, 1))
        for x, k in ((0, 1.35), (-3.0, 1.0), (3.0, 1.0)):
            z = f + 0.6
            brick(s, T, x - 0.62 * k, x + 0.62 * k, 8.3, 9.5, z, z + 0.55 * k, GOLD)
            brick(s, T, x - 0.5 * k, x + 0.5 * k, 8.26, 9.4, z + 0.55 * k, z + 0.68 * k, RED)
            brick(s, T, x - 0.62 * k, x + 0.62 * k, 9.3, 9.6, z, z + 2.0 * k, GOLD)
            quad(s, *[P(x + a * k, 9.27, z + b * k) for a, b in ((-0.48, 0.7), (0.48, 0.7), (0.48, 1.85), (-0.48, 1.85))], RED, (0, 1, 0))
            for g in (-1, 1):
                brick(s, T, x + g * 0.62 * k - 0.11, x + g * 0.62 * k + 0.11, 8.3, 9.5, z, z + 1.0 * k, GOLD)
                horn(s, P(x + g * 0.5 * k, 9.45, z + 1.95 * k), (-g, 0), 1.1 * k, 0.15, IVORY, 0.35, 5)
        # A balustrade, banners down to the sand.
        for k in range(19):
            x = -7.0 + k * 14 / 18
            spin(s, [(0.15, f), (0.08, f + 0.35), (0.14, f + 0.85)], 4, PALE, P(x, -0.15, 0))
        brick(s, T, -7.6, 7.6, -0.35, 0.05, f + 0.85, f + 1.05, GOLD)
        for x in (-5.4, 5.4):
            banner(s, T, x, f - 0.9, 2.4, 4.4, y=-0.46)
        for x in (-7.6, -4.2, 4.2, 7.6):
            spin(w, [(0.001, eave - 2.6), (0.26, eave - 2.3), (0.2, eave - 1.7), (0.001, eave - 1.6)], 6, WARM, P(x * 0.93, -0.75, 0), smooth_=False)
    shield(s, T, 0, -0.5, f - 4.0, 4.6, 5.4, lite)
    # The front to the castle: a gable between two slim towers.
    T = turned(0, 0, -(B + OUT))
    q, g = Soup(), Soup()
    y = -1.6
    brick(q, I, -7.4, 7.4, y, 1.2, -4, 19.0, BRICKS)
    for sg, yy in ((-1, y), (1, 1.2)):
        q.add(np.array([(-7.4, yy, 19.0), (7.4, yy, 19.0), (0, yy, 25.6)]), [[0, 1, 2]], BRICKS, n=np.tile([0, float(sg), 0], (3, 1)))
    for sg in (-1, 1):
        quad(q, (sg * 8.0, y - 0.35, 18.7), (0, y - 0.35, 26.0), (0, 1.5, 26.0), (sg * 8.0, 1.5, 18.7), PALE, (sg * 7, 0, 7))
        quad(q, (sg * 8.0, y - 0.35, 18.7), (0, y - 0.35, 26.0), (0, y - 0.35, 25.2), (sg * 8.0, y - 0.35, 17.9), GOLD, (0, -1, 0))
        quad(q, (sg * 8.0, y - 0.35, 17.9), (0, y - 0.35, 25.2), (0, y, 25.2), (sg * 8.0, y, 17.9), PALE, (-sg, 0, -1))
        at = (sg * 7.6, y + 0.7, 0)
        spin(q, [(1.7, -4), (1.6, 1.0), (1.25, 1.4), (1.25, 19.4), (1.7, 20), (1.7, 20.8)], 6 if lite else 12, STONE, at)
        horn(q, (at[0], at[1], 20.6), (sg, -0.2), 5.0, 1.1, IVORY, 0.35, 3 if lite else 7)
        if not lite:
            for z in (8.4, 18.2):
                spin(q, [(1.27, z - 0.3), (1.5, z - 0.15), (1.5, z + 0.15), (1.27, z + 0.3)], 12, GOLD, at)
    horn(q, (0, 0, 25.6), (0, -1), 3.4, 0.6, IVORY, 0.4, 3 if lite else 6)
    p = np.concatenate([[(-2.6, 0)], pointed(0, 2.6, 4.4, 3.2, 3 if lite else 7), [(2.6, 0)]])
    v = np.concatenate([[(0, y - 0.04, 3)], [(a, y - 0.04, b) for a, b in p]])
    q.add(v, [[0, k, k + 1] for k in range(1, len(v) - 1)], WOOD, n=np.tile([0, -1.0, 0], (len(v), 1)))
    shield(q, I, 0, y - 0.12, 14.0, 7.0, 8.6, lite)
    if not lite:
        for a, wd, o, c in ((2.6, 0.4, 0.35, PALE), (3.0, 0.2, 0.5, GOLD), (3.2, 0.5, 0.65, PALE)):
            moulding(q, 0, a, 0, 4.4, 3.2 + (a - 2.6) * 1.4, y, wd, o, c, 7)
        for x in (-1.3, 0, 1.3):
            brick(q, I, x - 0.05, x + 0.05, y - 0.1, y, 0, 6.2, GOLD)
        for sg in (-1, 1):
            banner(q, I, sg * 5.0, 8.0, 1.9, 5.6, y=y - 0.15)
            cc.lancet(q, g, sg * 5.0, y - 0.02, 11.2, 0.6, 5.0, lights=1)
    both(s, w, q, g, T)


def tilt(s, lite):
    """The rail between the lances, hung with cloth, a gold dragon's horn at either end."""
    n = 6 if lite else 28
    for i in range(n):
        x = -28 + i * 56 / n
        for k in (-1, 1):
            quad(s, (x, k * 0.12, 0.35), (x + 56 / n, k * 0.12, 0.35), (x + 56 / n, k * 0.12, 1.5), (x, k * 0.12, 1.5), RED if i % 2 else CREAM, (0, k, 0))
    brick(s, I, -28.2, 28.2, -0.2, 0.2, 1.47, 1.66, GOLD)
    for k in (-1, 1):
        spin(s, [(0.55, 0.2), (0.5, 1.7), (0.7, 1.9), (0.3, 2.1)], 8, PALE, (k * 28.6, 0, 0), smooth_=False)
        horn(s, (k * 28.6, 0, 2.0), (k, 0), 1.6, 0.32, IVORY, 0.5, 4)


def stadium():
    for tag in ("", "-lite"):
        lite = bool(tag)
        s, w = Soup(), Soup()
        last = [0]

        def say(what):
            if not lite:
                print(f"  {what:10s} {s.tris() - last[0]}")
            last[0] = s.tris()

        m = 8 if lite else 16
        kept = cc.lancet
        cc.lancet = far_lancet if lite else pane
        # The chord across a gate's mouth closes the sand.
        for sx in (-1, 1):
            a = ring(1, m, 0, 0)[0] * sx
            s.add(np.array([(0, 0, 0.32), (a, -HALF, 0.32), (a, HALF, 0.32)]), [[0, 1, 2]], SAND, n=np.tile([0, 0, 1.0], (3, 1)))
        stands(s, w, m, lite)
        say("stands")
        for sx in (-1, 1):
            gate(s, w, sx, lite)
        say("gates")
        wings(s, lite)
        say("wings")
        dragon(s, w, lite)
        say("dragon")
        royal(s, w, lite)
        say("royal")
        tilt(s, lite)
        cc.lancet = kept
        v = s.verts()
        print("stadium", tag, np.round(v.min(0), 1), np.round(v.max(0), 1), "above 20 m", np.round(np.abs(v[v[:, 2] > 20]).max(0), 1), "below", np.round(np.abs(v[v[:, 2] <= 20]).max(0), 1))
        put(f"cd-stadium{tag}", s)
        put(f"cd-stadium{tag}-glass", w)


# ---------------------------------------------------------------- the square's stalls


def turn_x(deg):
    c, q = math.cos(math.radians(deg)), math.sin(math.radians(deg))
    return np.array([[1.0, 0, 0, 0], [0, c, -q, 0], [0, q, c, 0], [0, 0, 0, 1]])


def turn_y(deg):
    c, q = math.cos(math.radians(deg)), math.sin(math.radians(deg))
    return np.array([[c, 0, q, 0], [0, 1.0, 0, 0], [-q, 0, c, 0], [0, 0, 0, 1]])


def size(x, y=None, z=None):
    return np.diag([x, y or x, z or y or x, 1.0])


def lantern(s, w, x, y, z, k=1.0):
    spin(w, [(0.05 * k, z), (0.13 * k, z + 0.05 * k), (0.11 * k, z + 0.3 * k), (0.04 * k, z + 0.31 * k)], 6, WARM, (x, y, 0), smooth_=False)
    spin(s, [(0.001, z + 0.3 * k), (0.17 * k, z + 0.29 * k), (0.03 * k, z + 0.46 * k), (0.02 * k, z + 0.75 * k)], 6, GOLD, (x, y, 0), smooth_=False)
    spin(s, [(0.001, z - 0.08 * k), (0.12 * k, z - 0.01 * k), (0.1 * k, z + 0.03 * k)], 6, GOLD, (x, y, 0), smooth_=False)


def feathers(s, root, tips, thick, face, n=8):
    """A small dragon's wing in ivory."""
    kept, st.SKIN = st.SKIN, tuple(BONE)
    st.wing(s, np.array(root, float), [np.array(t, float) for t in tips], n, thick, np.array(face, float), 0.17)
    st.SKIN = kept


def awning(s, x0, x1, y0, z0, y1, z1, n, cols, drop=0.24):
    """Striped cloth from (y0, z0) down to (y1, z1) with a scalloped, gold-edged hem."""
    f = np.array([0, z1 - z0, y1 - y0]) * (1 if y1 > y0 else -1)
    f = np.array([0, -(z0 - z1), abs(y1 - y0)])
    f = f / np.linalg.norm(f)
    for i in range(n):
        a, b = x0 + (x1 - x0) * i / n, x0 + (x1 - x0) * (i + 1) / n
        c = cols[i % len(cols)]
        for g, d in ((1, 1.0), (-1, 0.75)):
            o = f * 0.02 * g
            quad(s, (a, y0, z0) + o, (b, y0, z0) + o, (b, y1, z1) + o, (a, y1, z1) + o, tint(c, d), f * g)
        t = np.linspace(0, math.pi, 5)
        for g in (-1, 1):
            for col, k, o in ((GOLD, 1.0, 0.0), (c, 0.76, 0.012)):
                v = [((a + b) / 2 - (b - a) / 2 * k * math.cos(u), y1 + g * (0.012 + o), z1 - drop * k * math.sin(u) - 0.02) for u in t]
                s.add(np.array(v), [[0, 1, 2], [0, 2, 3], [0, 3, 4]], tint(col, 1.0 if g < 0 else 0.8), n=np.tile([0, float(g), 0], (5, 1)))
    beam(s, I, x0, x1, y1 - 0.045, y1 + 0.045, z1 - 0.045, z1 + 0.045, GOLD)


def gable_roof(s, x0, x1, y0, y1, z, rise, col=SLATE):
    """Slates over a stall, ridge along x, boards beneath, gold along every edge."""
    c = (y0 + y1) / 2
    for y, g in ((y0, -1), (y1, 1)):
        k = np.array([0, g * rise, abs(y - c)])
        k = k / np.linalg.norm(k)
        quad(s, (x0, y, z), (x1, y, z), (x1, c, z + rise), (x0, c, z + rise), col, k)
        quad(s, *[np.array(p) - k * 0.09 for p in ((x0, y, z), (x1, y, z), (x1, c, z + rise), (x0, c, z + rise))], PLANK_D, -k)
        beam(s, I, x0 - 0.05, x1 + 0.05, y - 0.07, y + 0.07, z - 0.14, z + 0.04, GOLD)
        for x, h in ((x0, -1), (x1, 1)):
            a, b = np.array([x, y, z]), np.array([x, c, z + rise])
            o = np.array([h * 0.07, 0, 0])
            u = k * 0.05
            quad(s, a + o + u, b + o + u, b + o - k * 0.2, a + o - k * 0.2, GOLD, (h, 0, 0))
            quad(s, a - o + u, b - o + u, b - o - k * 0.2, a - o - k * 0.2, GOLD, (-h, 0, 0))
            quad(s, a + o + u, b + o + u, b - o + u, a - o + u, GOLD, k)
    brick(s, I, x0, x1, c - 0.07, c + 0.07, z + rise - 0.06, z + rise + 0.08, GOLD)


def post(s, x, y, z, r=0.13, foot=0.18, n=10):
    """A turned column with gold at its foot and head."""
    spin(s, [(r * 1.7, foot), (r * 1.7, foot + 0.14), (r * 1.1, foot + 0.24), (r, z - 0.3), (r * 1.1, z - 0.26), (r * 1.8, z - 0.06), (r * 1.8, z)], n, PALE, (x, y, 0))
    for a, b, k in ((foot + 0.2, foot + 0.3, 1.32), (z - 0.4, z - 0.3, 1.3)):
        spin(s, [(r, a), (r * k, (a + b) / 2), (r, b)], n, GOLD, (x, y, 0))


def sword(s, M, long=1.15, hilt=GOLD):
    """A longsword, pommel up at the origin's height, its point at z = -long; the flat of the blade looks to -y."""
    q = Soup()
    for gx in (-1, 1):
        for gy in (-1, 1):
            quad(q, (0, gy * 0.014, 0), (gx * 0.035, 0, 0), (gx * 0.026, 0, -long * 0.9), (0, gy * 0.01, -long * 0.9), STEEL if gx * gy > 0 else tint(STEEL, 1.12), (gx * 0.35, gy, 0))
            q.add(np.array([(0, gy * 0.01, -long * 0.9), (gx * 0.026, 0, -long * 0.9), (0, 0, -long)]), [[0, 1, 2]], STEEL, n=np.tile([gx * 0.35, gy * 0.93, 0.0], (3, 1)))
    brick(q, I, -0.15, 0.15, -0.025, 0.025, -0.01, 0.04, hilt)
    brick(q, I, -0.018, 0.018, -0.018, 0.018, 0.04, 0.26, CRIMSON)
    spin(q, [(0.001, 0.25), (0.036, 0.285), (0.001, 0.325)], 6, hilt)
    s.merge(q, M)


def spear(s, x, y, foot, top, lean=0.0, kind=0):
    M = turned(0, x, y, foot) @ turn_y(lean)
    q = Soup()
    long = top - foot
    spin(q, [(0.022, 0), (0.02, long - 0.35)], 5, WOOD)
    spin(q, [(0.035, long - 0.42), (0.035, long - 0.32)], 6, GOLD)
    for g in (-1, 1):
        for h in (-1, 1):
            q.add(np.array([(0, h * 0.02, long - 0.34), (g * 0.06, 0, long - 0.22), (0, 0, long)]), [[0, 1, 2]], STEEL if g * h > 0 else tint(STEEL, 1.12), n=np.tile([g * 0.4, float(h), 0], (3, 1)))
            if kind and g > 0:
                q.add(np.array([(0.02, h * 0.012, long - 0.62), (0.26, 0, long - 0.74), (0.24, 0, long - 0.42), (0.02, h * 0.012, long - 0.46)]), [[0, 1, 2, 3]], STEEL, n=np.tile([0, float(h), 0], (4, 1)))
    s.merge(q, M)


def knight(s, x, y, z, turn=0.0):
    """A suit of armour on its stand, a longsword under its hands."""
    q = Soup()
    spin(q, [(0.42, -0.2), (0.42, 0.06), (0.36, 0.1), (0.001, 0.1)], 8, PALE, smooth_=False)
    for g in (-1, 1):
        tube(q, [(g * 0.12, 0, 0.12, 0.085), (g * 0.13, 0, 0.5, 0.075), (g * 0.13, -0.01, 0.58, 0.095), (g * 0.13, 0, 0.7, 0.1), (g * 0.11, 0, 1.0, 0.115)], 8, 2, STEEL)
        brick(q, I, g * 0.14 - 0.07, g * 0.14 + 0.07, -0.26, 0.08, 0.1, 0.19, STEEL_D)
        for k, r in enumerate((0.19, 0.165)):
            spin(q, [(r, 0), (r * 0.94, 0.07), (r * 0.6, 0.15), (0.001, 0.18)], 9, STEEL if k == 0 else GOLD, (g * (0.33 + 0.03 * k), 0, 1.5 - 0.085 * k + 0.1 * (1 - k)))
        tube(q, [(g * 0.37, 0, 1.52, 0.075), (g * 0.41, -0.03, 1.24, 0.07), (g * 0.28, -0.24, 1.1, 0.06), (g * 0.05, -0.34, 1.12, 0.06)], 7, 3, STEEL)
        tube(q, [(g * 0.1, 0.0, 2.02, 0.045), (g * 0.24, 0.03, 2.13, 0.035), (g * 0.3, 0.06, 2.3, 0.02), (g * 0.27, 0.05, 2.42, 0.005)], 6, 2, BONE)
    body = Soup()
    spin(body, [(0.33, 0.86), (0.3, 0.98), (0.235, 1.1)], 12, STEEL_D)
    spin(body, [(0.24, 1.08), (0.25, 1.12), (0.25, 1.15), (0.24, 1.18)], 12, GOLD)
    spin(body, [(0.235, 1.15), (0.3, 1.36), (0.31, 1.5), (0.2, 1.63), (0.1, 1.68)], 12, STEEL)
    q.merge(body, size(1.0, 0.74, 1.0))
    spin(q, [(0.11, 1.64), (0.15, 1.72), (0.16, 1.88), (0.14, 2.0), (0.07, 2.09), (0.001, 2.11)], 10, STEEL)
    spin(q, [(0.12, 1.66), (0.18, 1.68), (0.12, 1.71)], 10, GOLD)
    brick(q, I, -0.1, 0.1, -0.172, -0.1, 1.87, 1.9, IRON)
    quad(q, (-0.13, -0.262, 0.62), (0.13, -0.262, 0.62), (0.11, -0.262, 1.36), (-0.11, -0.262, 1.36), CRIMSON, (0, -1, 0))
    crest(q, I, 0, -0.275, 1.0, 0.27, GOLD)
    sword(q, turned(0, 0, -0.4, 1.16), 1.05)
    s.merge(q, turned(turn, x, y, z))


def armoury(s, w, lite):
    """The armourer's: a stone back, slate and gold over it, a dragon's wings for a gable. One buys standing."""
    n = 5 if lite else 10
    brick(s, I, -4.4, 4.4, -2.55, 2.75, -0.8, 0.18, PALE)
    brick(s, I, -4.1, 4.1, 2.2, 2.6, 0.18, 3.2, BRICKS)
    for g in (-1, 1):
        brick(s, I, *sorted((g * 3.8, g * 4.1)), -0.5, 2.2, 0.18, 3.2, BRICKS)
        x = g * 4.17
        s.add(np.array([(g * 4.1, -2.3, 3.2), (g * 4.1, 2.6, 3.2), (g * 4.1, 0.15, 5.4)]), [[0, 1, 2]], BRICKS, n=np.tile([float(g), 0, 0], (3, 1)))
        s.add(np.array([(g * 4.0, -2.3, 3.2), (g * 4.0, 2.6, 3.2), (g * 4.0, 0.15, 5.4)]), [[0, 1, 2]], tint(BRICKS, 0.8), n=np.tile([-float(g), 0, 0], (3, 1)))
        if lite:
            brick(s, I, g * 3.95 - 0.15, g * 3.95 + 0.15, -2.35, -2.05, 0.18, 3.2, PALE)
        else:
            post(s, g * 3.95, -2.2, 3.2, 0.15)
            shield(s, turned(90 * g, g * 4.1, 1.0), 0, -0.02, 1.9, 1.2, 1.5)
        horn(s, (x, 0.15, 5.4), (g, 0), 1.3, 0.16, IVORY, 0.25, 1 if lite else 5)
        # The wings over the counter.
        feathers(s, (g * 0.5, -2.42, 3.75), [(g * 1.15, -2.36, 6.3), (g * 2.35, -2.36, 5.85), (g * 3.15, -2.36, 4.95), (g * 3.3, -2.4, 4.0)], 0.085, (g * 0.15, -1, 0), 4 if lite else 10)
    beam(s, I, -4.25, 4.25, -2.36, -2.04, 3.2, 3.5, PALE)
    brick(s, I, -4.3, 4.3, -2.41, -2.0, 3.42, 3.52, GOLD)
    gable_roof(s, -4.4, 4.4, -2.62, 2.92, 3.25, 2.45)
    # The field of the gable: a pointed stone with the arms.
    brick(s, I, -0.85, 0.85, -2.46, -1.9, 3.5, 4.3, STONE)
    for y, g in ((-2.46, -1), (-1.9, 1)):
        s.add(np.array([(-0.85, y, 4.3), (0.85, y, 4.3), (0, y, 5.5)]), [[0, 1, 2]], STONE, n=np.tile([0, float(g), 0], (3, 1)))
    for g in (-1, 1):
        quad(s, (g * 0.97, -2.54, 4.2), (0, -2.54, 5.62), (0, -1.85, 5.62), (g * 0.97, -1.85, 4.2), GOLD, (g, 0, 0.7))
        quad(s, (g * 0.97, -2.54, 4.2), (0, -2.54, 5.62), (0, -2.54, 5.44), (g * 0.85, -2.54, 4.2), GOLD, (0, -1, 0))
    shield(s, I, 0, -2.56, 4.35, 1.15, 1.35, lite)
    awning(s, -3.9, 3.9, -2.42, 3.2, -2.93, 2.72, 5 if lite else 13, (CRIMSON, RED))
    # The counter; at its left the suit of armour has its place.
    brick(s, I, -2.2, 3.7, -2.0, -1.35, 0.18, 1.02, STONE)
    brick(s, I, -2.32, 3.82, -2.12, -1.25, 1.02, 1.12, WOOD)
    brick(s, I, -2.24, 3.74, -2.04, -1.3, 0.3, 0.38, GOLD)
    if lite:
        brick(s, I, -3.3, -2.8, -2.2, -1.8, 0.3, 2.2, STEEL)
        for x in np.arange(-3, 3.2, 2.0):
            brick(s, I, x - 0.05, x + 0.05, 2.1, 2.19, 0.9, 2.5, STEEL)
        return
    for x in (-1.2, 0.75, 2.7):
        shield(s, I, x, -2.04, 0.64, 0.4, 0.4, lite=True)
    knight(s, -3.1, -1.85, 0.3, 6)
    quad(s, (-1.9, -2.09, 1.135), (1.5, -2.09, 1.135), (1.5, -1.3, 1.135), (-1.9, -1.3, 1.135), CRIMSON, (0, 0, 1))
    quad(s, (-1.9, -2.15, 0.86), (1.5, -2.15, 0.86), (1.5, -2.15, 1.135), (-1.9, -2.15, 1.135), CRIMSON, (0, -1, 0))
    quad(s, (-1.9, -2.15, 1.135), (1.5, -2.15, 1.135), (1.5, -2.09, 1.135), (-1.9, -2.09, 1.135), CRIMSON, (0, 0, 1))
    beam(s, I, -1.9, 1.5, -2.17, -2.12, 0.83, 0.88, GOLD)
    for i, (x, long) in enumerate(((-1.6, 1.15), (-1.55, 1.0), (0.1, 0.5), (0.1, 0.42))):
        sword(s, turned(0, x + 0.0, -1.92 + 0.27 * (i % 2) + 0.06 * (i // 2), 1.165) @ turn_y(90) @ turned(90) @ np.diag([1, 1, -1.0, 1]) @ np.diag([1, 1, -1.0, 1]) @ turn_x(180), long, GOLD if i % 2 else STEEL_D)
    # Two helms with ivory horns, a pair of small shields.
    for x, c in ((2.0, STEEL), (2.9, GOLD)):
        spin(s, [(0.17, 1.13), (0.19, 1.3), (0.17, 1.42), (0.09, 1.52), (0.001, 1.54)], 10, c, (x, -1.66, 0))
        brick(s, I, x - 0.11, x + 0.11, -1.87, -1.7, 1.31, 1.335, IRON)
        for g in (-1, 1):
            tube(s, [(x + g * 0.15, -1.66, 1.42, 0.05), (x + g * 0.3, -1.66, 1.5, 0.036), (x + g * 0.34, -1.68, 1.68, 0.006)], 5, 2, BONE)
    # The wall behind: swords in a row, the arms of the guild between them, halberds and spears in their racks.
    brick(s, I, -3.6, 3.6, 2.08, 2.2, 0.9, 1.02, WOOD)
    brick(s, I, -3.6, 3.6, 2.08, 2.2, 2.3, 2.42, WOOD)
    for i, x in enumerate((-3.4, -3.05, -2.7, -2.35, -2.0, 2.0, 2.35, 2.7, 3.05, 3.4)):
        sword(s, turned(0, x, 2.04, 2.42), 1.25 + 0.1 * (i % 2), GOLD if i % 2 else STEEL_D)
    for x, k, c in ((-1.05, 1.0, 0), (0, 1.35, 1), (1.05, 1.0, 0)):
        if c:
            shield(s, I, x, 2.05, 1.95, 1.0, 1.25)
        else:
            shield(s, I, x, 2.05, 1.8, 0.75, 0.9, lite=True)
    for g in (-1, 1):
        for i in range(4):
            spear(s, g * 3.62, -0.2 + i * 0.5, 0.18, 2.9 + 0.12 * (i % 2), 0, i % 2)
        brick(s, I, *sorted((g * 3.54, g * 3.8)), -0.4, 1.6, 1.2, 1.3, WOOD)
        lantern(s, w, g * 2.0, -2.2, 2.35, 1.1)
    # An anvil beside the glow of a brazier.
    spin(s, [(0.24, 0.18), (0.2, 0.62)], 7, WOOD, (-1.0, 0.3, 0), smooth_=False)
    for a, b, c, d, e, f in ((-0.14, 0.14, -0.1, 0.1, 0.62, 0.72), (-0.09, 0.09, -0.07, 0.07, 0.72, 0.84), (-0.34, 0.24, -0.12, 0.12, 0.84, 0.98)):
        brick(s, turned(0, -1.0, 0.3), a, b, c, d, e, f, IRON)
    spin(s, [(0.12, 0.18), (0.08, 0.7), (0.42, 0.95), (0.44, 1.05), (0.36, 1.03), (0.001, 0.98)], 10, COPPER, (1.4, 0.6, 0))
    spin(w, [(0.34, 1.04), (0.2, 1.12), (0.001, 1.15)], 7, (*srgb(0xFF7A2A), 0.0), (1.4, 0.6, 0), smooth_=False)


def feast(s, w, lite):
    """The feast: an oval pavilion on eight columns, a whole ox on the spit under a roof of cloth, slate and gold."""
    wide = 1.5
    S = size(wide, 1.0, 1.0)
    e = [(math.cos(math.radians(22.5 + 45 * k)), math.sin(math.radians(22.5 + 45 * k))) for k in range(9)]
    p = lambda k, r, z: np.array([e[k][0] * r * wide, e[k][1] * r, z])
    q = Soup()
    spin(q, [(2.95, -0.8), (2.95, 0.1), (2.85, 0.18), (0.001, 0.18)], 8, PALE, turn=math.pi / 8, smooth_=False)
    # The upper roof: an open lantern for the smoke, slates, a gold spire.
    z = 4.55
    spin(q, [(1.3, z), (1.42, z + 0.06), (1.42, z + 0.2), (1.2, z + 0.24)], 8, GOLD, turn=math.pi / 8, smooth_=False)
    spin(q, [(1.5, z + 0.98), (1.62, z + 1.04), (1.62, z + 1.16), (1.45, z + 1.2)], 8, GOLD, turn=math.pi / 8, smooth_=False)
    spin(q, [(1.56, z + 1.16), (1.0, z + 1.75), (0.42, z + 2.25), (0.1, z + 2.9)], 8, SLATE, turn=math.pi / 8, smooth_=False)
    if lite:
        spin(q, [(1.1, z + 0.2), (1.1, z + 1.0)], 5, tint(CRIMSON, 0.6), turn=math.pi / 8, smooth_=False)
    spin(q, [(0.001, z + 1.02), (1.5, z + 1.0)], 8, tint(CRIMSON, 0.8), turn=math.pi / 8, smooth_=False)
    q.c[-1][:] = tint(CRIMSON, 0.8)
    q.n[-1][:] = (0, 0, -1)
    s.merge(q, S)
    spin(s, [(0.12, z + 2.8), (0.22, z + 3.0), (0.07, z + 3.15), (0.001, z + 3.75)], 6 if lite else 8, GOLD)
    for k in range(8):
        a, b = p(k, 1.22, 0), p(k, 2.5, 0)
        if not lite:
            spin(s, [(0.07, z + 0.2), (0.06, z + 1.0)], 6, PALE, tuple(a))
            post(s, b[0], b[1], 3.15, 0.125, n=8)
        else:
            brick(s, turned(0, b[0], b[1]), -0.12, 0.12, -0.12, 0.12, 0.18, 3.1, PALE)
        o = np.array([e[k][0], e[k][1]])
        c = p(k, 2.72, 3.12)
        horn(s, c, o, 0.95, 0.12, IVORY, 0.12, 1 if lite else 4)
        if not lite:
            horn(s, p(k, 1.5, z + 1.1), o, 0.7, 0.1, IVORY, 0.3, 3)
        # Cloth in stripes with a scalloped hem.
        many = 1 if lite else 3
        for i in range(many):
            f = lambda r, t, z_: p(k, r, z_) + (p(k + 1, r, z_) - p(k, r, z_)) * t
            t0, t1 = i / many, (i + 1) / many
            col = (RED, CREAM)[(i + (k if many == 1 else 0)) % 2]
            n_ = np.array([(e[k][0] + e[k + 1][0]) / wide, e[k][1] + e[k + 1][1], 2.2])
            for g, d in ((1, 1.0), (-1, 0.78)):
                h = np.array([0, 0, 0.02 * g])
                quad(s, f(2.86, t0, 3.02) + h, f(2.86, t1, 3.02) + h, f(2.0, t1, 3.72) + h, f(2.0, t0, 3.72) + h, tint(col, d), n_ * g)
                quad(s, f(2.0, t0, 3.72) + h, f(2.0, t1, 3.72) + h, f(1.32, t1, 4.6) + h, f(1.32, t0, 4.6) + h, tint(col, d), (n_ * [1.6, 1.6, 0.8]) * g)
            if not lite:
                out = n_ * [1, 1, 0] / np.linalg.norm(n_[:2])
                for g in (-1, 1):
                    for c_, kk, oo in ((GOLD, 1.0, 0.0), (col, 0.74, 0.012)):
                        m = (t0 + t1) / 2
                        v = [f(2.86, m - (t1 - t0) / 2 * kk * math.cos(u), 3.0 - 0.28 * kk * math.sin(u)) + out * g * (0.012 + oo) for u in np.linspace(0, math.pi, 5)]
                        s.add(np.array(v), [[0, 1, 2], [0, 2, 3], [0, 3, 4]], tint(c_, 1 if g > 0 else 0.8), n=np.tile(out * g, (5, 1)))
        m = (p(k, 2.87, 0) + p(k + 1, 2.87, 0)) / 2
        face = math.degrees(math.atan2(e[k][0] + e[k + 1][0], -(e[k][1] + e[k + 1][1]) * wide))
        lm = np.linalg.norm(p(k, 2.87, 0) - p(k + 1, 2.87, 0)) / 2
        if not lite:
            beam(s, turned(face, m[0], m[1]), -lm, lm, -0.05, 0.05, 2.98, 3.09, GOLD)
        # The table runs round it, open at the back where the cooks go in.
        if k == 1:
            continue
        m = (p(k, 2.42, 0) + p(k + 1, 2.42, 0)) / 2
        lm = np.linalg.norm(p(k, 2.42, 0) - p(k + 1, 2.42, 0)) / 2
        # Neighbours differ in height by a finger: their tops overlap at the columns.
        up = 0.03 * ((k + 1) % 2)
        T = turned(face, m[0], m[1], up)
        if lite:
            brick(s, T, -lm, lm, -0.1, 0.45, 0.1, 1.07, CRIMSON if k % 2 else CREAM)
            continue
        brick(s, T, -lm, lm, -0.02, 0.4, 0.1, 0.98, STONE)
        brick(s, T, -lm, lm, -0.14, 0.52, 0.98, 1.07, WOOD)
        if not lite:
            quad(s, *[(T @ [x, -0.16, zz, 1])[:3] for x, zz in ((-lm * 0.8, 0.5), (lm * 0.8, 0.5), (lm * 0.8, 1.0), (-lm * 0.8, 1.0))], CRIMSON if k % 2 else CREAM, T[:3, :3] @ [0, -1.0, 0])
            quad(s, *[(T @ [x, -0.18, zz, 1])[:3] for x, zz in ((-lm * 0.8, 0.47), (lm * 0.8, 0.47), (lm * 0.8, 0.55), (-lm * 0.8, 0.55))], GOLD, T[:3, :3] @ [0, -1.0, 0])
    shield(s, I, 0, -2.94, 3.5, 1.0, 1.15, lite)
    roast, glaze = srgb(0x9A4E22), srgb(0xBF6D2E)
    # The fire and the great roast.
    fire = Soup()
    spin(fire, [(0.95, 0.18), (0.95, 0.56), (0.74, 0.6), (0.7, 0.34), (0.001, 0.34)], 7 if lite else 12, STONE_S, smooth_=False)
    s.merge(fire, size(1.5, 0.85, 1))
    spin(w, [(0.6, 0.36), (0.4, 0.52), (0.001, 0.6)], 7, (*srgb(0xFF7A2A), 0.0), smooth_=False)
    if lite:
        tube(s, [(-0.8, 0, 1.5, 0.25), (0, 0, 1.55, 0.45), (0.9, 0, 1.5, 0.2)], 6, 1, roast)
        for x, c in ((-1.0, COPPER), (0.0, GOLD), (1.1, RED)):
            brick(s, I, x - 0.3, x + 0.3, -2.3, -2.0, 1.07, 1.3, c)
        return
    tube(s, [(-1.05, 0, 1.46, 0.1), (-0.95, 0, 1.47, 0.3), (-0.5, 0, 1.5, 0.43), (0.1, 0, 1.5, 0.41), (0.62, 0, 1.52, 0.38), (0.95, 0, 1.56, 0.24), (1.2, 0, 1.6, 0.2), (1.42, 0, 1.55, 0.12)], 10, 2, glaze)
    for x in (-0.72, 0.66):
        for g in (-1, 1):
            tube(s, [(x, g * 0.22, 1.42, 0.2), (x + 0.1, g * 0.34, 1.16, 0.14), (x + 0.3, g * 0.26, 1.02, 0.065), (x + 0.44, g * 0.25, 1.04, 0.05)], 6, 2, roast)
    for x in (-0.6, -0.1, 0.4):
        tube(s, [(x - 0.02, 0, 1.5, 0.45), (x + 0.03, 0, 1.5, 0.45)], 11, 1, roast)
    brick(s, I, -1.75, 1.8, -0.03, 0.03, 1.47, 1.53, IRON)
    for g in (-1, 1):
        for h in (-1, 1):
            tube(s, [(g * 1.62, h * 0.34, 0.18, 0.045), (g * 1.62, -h * 0.05, 1.62, 0.035)], 5, 1, IRON)
    brick(s, I, 1.8, 1.84, -0.03, 0.03, 1.2, 1.53, IRON)
    brick(s, I, 1.84, 2.02, -0.03, 0.03, 1.18, 1.24, WOOD)
    for g in (-1, 1):
        tube(s, [(g * 0.75, -0.2, 0.42, 0.09), (-g * 0.2, 0.25, 0.5, 0.08)], 6, 1, WOOD)
    # On the table: loaves, a wheel of cheese, fruit in silver, pies, gold cups.
    crust = (*srgb(0xD39A4E), 0.0)

    def heap(x, y, z, r, many, cols, seed, base=GOLD):
        rnd = np.random.default_rng(seed)
        spin(s, [(r * 0.45, z), (r * 0.3, z + 0.05), (r, z + 0.12), (r * 1.05, z + 0.15), (0.001, z + 0.1)], 9, base, (x, y, 0))
        for i in range(many):
            t, d = i * 2.4, r * 0.8 * math.sqrt((many - i) / many)
            k = rnd.uniform(0.055, 0.07)
            zz = z + 0.15 + 0.2 * i / many
            spin(s, [(0.001, zz - k), (k * 0.9, zz - k * 0.45), (k * 0.9, zz + k * 0.45), (0.001, zz + k)], 6, cols[i % len(cols)], (x + math.cos(t) * d, y + math.sin(t) * d, 0))

    red, green, orange = (*srgb(0xC22F33), 0.0), (*srgb(0x8FB040), 0.0), (*srgb(0xEE9A35), 0.0)
    heap(-0.75, -2.08, 1.07, 0.26, 8, (red, green, orange), 1)
    heap(2.35, -1.5, 1.07, 0.24, 7, (orange, red), 2, STEEL)
    for x, y, t, k in ((0.35, -2.0, 20, 1.0), (0.75, -2.12, -15, 1.05), (-2.75, -1.25, 50, 1.0), (-2.5, -1.45, 30, 0.95)):
        q = Soup()
        spin(q, [(0.001, 0), (0.1, 0.01), (0.12, 0.06), (0.08, 0.13), (0.001, 0.15)], 7, crust)
        s.merge(q, turned(t, x, y, 1.07 + (0.12 if k < 0.93 else 0)) @ size(2.1 * k, k, k))
    spin(s, [(0.24, 1.07), (0.25, 1.12), (0.24, 1.25), (0.001, 1.26)], 12, (*srgb(0xF0C35A), 0.0), (-1.75, -1.85, 0), smooth_=False)
    for x, y in ((1.35, -2.0), (1.62, -1.86)):
        spin(s, [(0.15, 1.07), (0.2, 1.15), (0.17, 1.2), (0.001, 1.23)], 10, crust, (x, y, 0))
    for x, y in ((-0.2, -2.15), (0.0, -2.0), (1.95, -1.75)):
        spin(s, [(0.055, 1.07), (0.02, 1.1), (0.02, 1.17), (0.07, 1.23), (0.07, 1.31), (0.001, 1.25)], 6, GOLD, (x, y, 0))
    # Copper overhead, hams, barrels behind.
    for g in (-1, 1):
        x = g * 2.35
        beam(s, turned(0, x, 0), -0.03, 0.03, -1.5, 1.5, 2.72, 2.79, IRON)
        for i, y in enumerate((-0.85, -0.2, 0.45)):
            k = 1.0 - 0.13 * i
            spin(s, [(0.001, 2.0), (0.17 * k, 2.03), (0.21 * k, 2.15), (0.16 * k, 2.3), (0.18 * k, 2.33), (0.001, 2.31)], 7, COPPER, (x, y, 0))
            brick(s, turned(0, x, y), -0.012, 0.012, -0.012, 0.012, 2.3, 2.72, IRON)
        spin(s, [(0.001, 1.95), (0.12, 2.05), (0.13, 2.2), (0.03, 2.45), (0.02, 2.72)], 7, (*glaze, 0.0), (x, -1.3, 0))
        for x_, y_ in ((g * 2.3, 1.05), (g * 1.62, 1.62)):
            spin(s, [(0.24, 0.18), (0.32, 0.5), (0.32, 0.72), (0.24, 1.04), (0.001, 1.02)], 9, PLANK_D, (x_, y_, 0))
            for zz, r in ((0.3, 0.285), (0.88, 0.295)):
                spin(s, [(r - 0.01, zz), (r + 0.03, zz + 0.04), (r - 0.01, zz + 0.08)], 9, GOLD, (x_, y_, 0))
    for k in (4, 5, 6, 7):
        a = p(k, 2.7, 0)
        lantern(s, w, a[0], a[1], 2.1, 1.1)


def drake(s, M, col, n=5, spread=1.0):
    """A small sitting dragon, one high, its wings up; it looks to -y."""
    q = Soup()
    c = np.array(col[:3])
    tube(q, [(0.34, 0.12, 0.03, 0.012), (0.28, 0.36, 0.05, 0.035), (0.06, 0.36, 0.1, 0.08), (0, 0.16, 0.24, 0.14), (0, 0.0, 0.42, 0.12), (0, -0.03, 0.6, 0.06), (0, 0.0, 0.76, 0.05), (0, -0.05, 0.86, 0.065), (0, -0.16, 0.84, 0.045), (0, -0.26, 0.8, 0.025)], n + 1, 1 if n < 7 else 3, c)
    for g in (-1, 1):
        if n == 3:
            for a, b in (((0.42, 1.2), (0.76, 0.86)), ((0.76, 0.86), (0.62, 0.4))):
                for h in (-1, 1):
                    q.add(np.array([(g * 0.07, 0.08 + h * 0.01, 0.5), (g * a[0] * spread, 0.2 + h * 0.01, a[1]), (g * b[0] * spread, 0.2 + h * 0.01, b[1])]), [[0, 1, 2]], (*c, 0.0), n=np.tile([0, float(h), 0], (3, 1)))
            continue
        tube(q, [(g * 0.09, -0.03, 0.36, 0.05), (g * 0.11, -0.12, 0.18, 0.035), (g * 0.11, -0.15, 0.0, 0.045)], n, 1, c)
        tube(q, [(g * 0.03, -0.02, 0.9, 0.022), (g * 0.07, 0.1, 0.98, 0.016), (g * 0.08, 0.2, 1.06, 0.003)], max(4, n - 1), 1, BONE if c[2] < 0.6 else np.array(GOLD[:3]))
        root = np.array([g * 0.07, 0.08, 0.5])
        tips = [np.array(t) for t in ((g * 0.42 * spread, 0.2, 1.2), (g * 0.74 * spread, 0.26, 1.0), (g * 0.82 * spread, 0.26, 0.68), (g * 0.62 * spread, 0.22, 0.4))]
        if n > 6:
            kept, st.SKIN = st.SKIN, tuple(c)
            st.wing(q, root, tips, n, 0.026, np.array([0, -1.0, 0]), 0.17)
            st.SKIN = kept
            continue
        for a, b in zip(tips, tips[1:]):
            m = (a + b) / 2 + (root - (a + b) / 2) * 0.2
            for h in (-1, 1):
                q.add(np.array([root, a, m, b]) + [0, h * 0.008, 0], [[0, 1, 2], [0, 2, 3]], (*c * (0.92 if h < 0 else 0.8), 0.0), n=np.tile([0, float(h), 0], (4, 1)))
        for a in tips:
            quad(q, root + [0, -0.02, 0.03], a + [0, -0.012, 0.0], a + [0, -0.012, -0.012], root + [0, -0.02, -0.03], (*c, 0.0), (0, -1, 0))
    s.merge(q, M)


def regalia(s, w, lite):
    """Keepsakes: under a vault of striped cloth with a dragon on its ridge, small dragons, helms, shields, scarves and flags."""
    brick(s, I, -4.1, 4.1, -2.3, 2.3, -0.8, 0.18, PALE)
    n = 5 if lite else 9
    # The vault: ridge along x; stripes run over it.
    t = np.linspace(0.0, math.pi, 5 if lite else 11)
    prof = [(-math.cos(a) * 2.45, 2.95 + 1.55 * math.sin(a) ** 0.8) for a in t]
    many = 5 if lite else 11
    for i in range(many):
        a, b = -4.0 + 8.0 * i / many, -4.0 + 8.0 * (i + 1) / many
        c = RED if i % 2 == 0 else CREAM
        for (y0, z0), (y1, z1) in zip(prof, prof[1:]):
            k = np.array([0, -(z1 - z0), y1 - y0])
            k = k / np.linalg.norm(k)
            for g, d in ((1, 1.0), (-1, 0.78)):
                o = k * 0.02 * g
                quad(s, (a, y0, z0) + o, (b, y0, z0) + o, (b, y1, z1) + o, (a, y1, z1) + o, tint(c, d), k * g)
    awning(s, -4.0, 4.0, -2.42, 3.02, -2.5, 2.9, many, (RED, CREAM), 0.3)
    for g in (-1, 1):
        x = g * 4.0
        for (y0, z0), (y1, z1) in zip(prof, prof[1:]):
            k = np.array([0, -(z1 - z0), y1 - y0])
            k = k / np.linalg.norm(k)
            a, b = np.array([x, y0, z0]), np.array([x, y1, z1])
            quad(s, a + k * 0.1, b + k * 0.1, b - k * 0.1, a - k * 0.1, GOLD, (g, 0, 0)) if lite else None
            if not lite:
                o = np.array([g * 0.08, 0, 0])
                quad(s, a + o + k * 0.1, b + o + k * 0.1, b + o - k * 0.1, a + o - k * 0.1, GOLD, (g, 0, 0))
                quad(s, a + o + k * 0.1, b + o + k * 0.1, b - o + k * 0.1, a - o + k * 0.1, GOLD, k)
        for sg, dim in ((g, 1.0), (-g, 0.8)):
            v = np.array([(x - g * 0.06 + sg * 0.02, 0, 3.0)] + [(x - g * 0.06 + sg * 0.02, y, z) for y, z in prof])
            s.add(v, [[0, i, i + 1] for i in range(1, len(v) - 1)], tint(CREAM, dim), n=np.tile([float(sg), 0, 0], (len(v), 1)))
        beam(s, turned(0, x - g * 0.06, 0), -0.08, 0.08, -2.4, 2.4, 2.88, 3.02, GOLD)
        shield(s, turned(90 * g, x, 0), 0, -0.05, 3.65, 0.95, 1.1, lite)
        for y in (-2.1, 2.1):
            if lite:
                brick(s, turned(0, g * 3.85, y), -0.11, 0.11, -0.11, 0.11, 0.18, 2.95, PALE)
            else:
                post(s, g * 3.85, y, 2.95, 0.13, n=8)
            horn(s, (g * 3.95, y * 1.1, 2.98), (g, 0), 1.0, 0.14, IVORY, 0.35, 1 if lite else 4)
    for i in range(0 if lite else 6):
        x = (-3.2 + i * 3.2) if lite else (-3.4 + i * 1.0 + (1.8 if i > 2 else 0.0))
        horn(s, (x, 0, 4.48), (0, 1), 0.62, 0.11, IVORY, 0.4, 3)
    drake(s, turned(0, 0, 0.0, 4.48) @ size(1.75), IVORY, 3 if lite else 8, 1.35)
    # The hanging behind: crimson with the gold sign.
    brick(s, I, -3.75, 3.75, 2.0, 2.12, 0.18, 2.95, CRIMSON)
    if not lite:
        crest(s, I, 0, 1.97, 2.32, 1.0, GOLD)
        brick(s, I, -3.75, 3.75, 1.96, 2.0, 0.6, 0.68, GOLD)
    # Three steps of goods.
    steps = ((-1.95, 0.92), (-1.45, 1.24), (-0.95, 1.56))
    for k, (y, z) in enumerate(steps):
        brick(s, I, -2.75, 2.75, y, y + 0.5, 0.18, z, (WOOD, PLANK_D, WOOD)[k])
        if not lite:
            quad(s, (-2.76, y - 0.015, z - 0.2), (2.76, y - 0.015, z - 0.2), (2.76, y - 0.015, z + 0.015), (-2.76, y - 0.015, z + 0.015), CRIMSON, (0, -1, 0))
            quad(s, (-2.76, y - 0.015, z + 0.015), (2.76, y - 0.015, z + 0.015), (2.76, y + 0.5, z + 0.015), (-2.76, y + 0.5, z + 0.015), CRIMSON, (0, 0, 1))
            quad(s, (-2.76, y - 0.03, z - 0.24), (2.76, y - 0.03, z - 0.24), (2.76, y - 0.03, z - 0.18), (-2.76, y - 0.03, z - 0.18), GOLD, (0, -1, 0))
    if lite:
        for i in range(4):
            brick(s, I, -2.1 + i * 1.2, -1.7 + i * 1.2, -1.5, -1.2, 1.24, 1.6, (IVORY, GOLD, STEEL, RED)[i])
        for g in (-1, 1):
            brick(s, I, g * 3.3 - 0.35, g * 3.3 + 0.35, -1.9, -1.8, 0.9, 2.4, CREAM if g > 0 else RED)
        return
    for i in range(3):
        shield(s, I, (-2.05, 0.0, 2.05)[i], -1.98, 0.42, 0.36, 0.38, lite=True)
    kinds = (IVORY, RED, GOLD, IVORY, (*srgb(0x35538F), 0.0), GOLD)
    for i, c in enumerate(kinds):
        drake(s, turned((-14, 10, -4, 8, -10, 14)[i], -2.3 + i * 0.92, -1.7, 0.935) @ size(0.4 if i % 2 else 0.46), c, 4)
    for i in range(5):
        x = -2.2 + i * 1.1
        spin(s, [(0.13, 1.255), (0.145, 1.38), (0.13, 1.47), (0.07, 1.55), (0.001, 1.565)], 7, (STEEL, GOLD, STEEL, COPPER, STEEL)[i], (x, -1.2, 0))
        brick(s, I, x - 0.08, x + 0.08, -1.36, -1.22, 1.39, 1.41, IRON)
        for g in (-1, 1):
            tube(s, [(x + g * 0.11, -1.2, 1.46, 0.04), (x + g * 0.23, -1.2, 1.53, 0.028), (x + g * 0.25, -1.21, 1.68, 0.005)], 4, 1, BONE)
    # Wooden shields for small knights, leaning.
    for i in range(5):
        x = -2.2 + i * 1.1
        T = turned(0, x, -0.72, 1.88) @ turn_x(-14)
        q = Soup()
        spin(q, [(0.001, 0), (0.3, 0.0), (0.32, 0.03), (0.32, 0.06), (0.001, 0.09)], 12, PLANK, smooth_=False)
        s.merge(q, T @ turn_x(90) @ np.diag([1, 1, 1.0, 1]))
        if i in (0, 4):
            crest(s, T, 0, -0.11, 0, 0.42, IVORY if i else CRIMSON)
        else:
            for a in (0, 90):
                brick(s, T @ turn_y(a), -0.045, 0.045, -0.115, -0.05, -0.27, 0.27, (RED, CREAM, RED)[i - 1])
    for g in (-1, 1):
        # Scarves over a rail, a basket of little flags, a banner on its pole.
        x = g * 3.32
        brick(s, turned(0, x, -1.2), -0.025, 0.025, -0.9, 0.9, 2.28, 2.34, GOLD)
        for i in range(6):
            y = -1.95 + i * 0.3
            c = (CRIMSON, CREAM)[i % 2]
            for h in (-1, 1):
                o = h * 0.05
                low = 1.25 + 0.16 * ((i * 5) % 3)
                quad(s, (x + o, y - 0.11, 2.35), (x + o, y + 0.11, 2.35), (x + o * 1.4, y + 0.12, low), (x + o * 1.4, y - 0.12, low), c, (h, 0, 0))
                quad(s, (x + o * 1.65, y - 0.12, low + 0.12), (x + o * 1.65, y + 0.12, low + 0.12), (x + o * 1.65, y + 0.12, low + 0.2), (x + o * 1.65, y - 0.12, low + 0.2), (CREAM, CRIMSON)[i % 2], (h, 0, 0))
            for e in (-1, 1):
                quad(s, (x - 0.05, y + e * 0.11, 2.35), (x + 0.05, y + e * 0.11, 2.35), (x + 0.07, y + e * 0.12, low), (x - 0.07, y + e * 0.12, low), tint(c, 0.9), (0, e, 0))
            quad(s, (x - 0.05, y - 0.11, 2.35), (x + 0.05, y - 0.11, 2.35), (x + 0.05, y + 0.11, 2.35), (x - 0.05, y + 0.11, 2.35), c, (0, 0, 1))
        bx = g * 3.2
        spin(s, [(0.2, 0.18), (0.27, 0.62), (0.22, 0.6), (0.001, 0.5)], 9, PLANK, (bx, -2.05, 0))
        for i in range(4):
            t = i * 1.57
            a = np.array([bx + 0.1 * math.cos(t), -2.05 + 0.1 * math.sin(t), 0.5])
            b = np.array([bx + 0.24 * math.cos(t), -2.05 + 0.2 * math.sin(t), 1.12 + 0.08 * (i % 2)])
            tube(s, [(*a, 0.012), (*b, 0.01)], 4, 1, PLANK_D)
            for h in (-1, 1):
                v = np.array([b, b + [g * -0.26, h * 0.004, -0.06], b + [0, 0, -0.16]]) + [0, h * 0.004, 0]
                s.add(v, [[0, 1, 2]], (CRIMSON, CREAM)[i % 2], n=np.tile([0, float(h), 0], (3, 1)))
        lantern(s, w, g * 1.9, -2.3, 2.15, 1.1)


def stall(name, build_):
    for tag in ("", "-lite"):
        s, w = Soup(), Soup()
        build_(s, w, bool(tag))
        if not w.v:
            spin(w, [(0.001, 2.2), (0.12, 2.35), (0.001, 2.5)], 4, WARM, (0, -2.2, 0), smooth_=False)
        v = s.verts()
        print(name + tag, np.round(v.min(0), 2), np.round(v.max(0), 2))
        put(f"cd-{name}{tag}", s)
        put(f"cd-{name}{tag}-glass", w)


PIECES = {"stadium": stadium, "armoury": lambda: stall("armoury", armoury), "feast": lambda: stall("feast", feast), "regalia": lambda: stall("regalia", regalia)}


def make():
    for f in PIECES.values():
        f()


# ---------------------------------------------------------------- pictures


VIEWS = {
    "stadium": [
        ("air", (70, -150, 95), (0, 2, 8), 32), ("top", (0, -30, 210), (0, 0, 0), 30), ("street", (30, -118, 3.0), (8, 0, 17), 24), ("gate", (112, -22, 2.0), (70, 0, 17), 22),
        ("sand", (-26, 6, 2.0), (40, -14, 16), 20), ("royal", (0, -34, 10.2), (10, 40, 16), 18), ("box", (6, 8, 2.0), (0, -34, 13), 30), ("west", (-120, -40, 6), (-60, 0, 16), 24), ("seat", (-39, 39.3, 13.8), (30, -10, 12), 18),
    ],
    **{k: [("eye", (-3.0, -11.5, 1.7), (0, 0, 3.0), 28), ("near", (1.6, -4.6, 1.7), (-0.4, 0, 1.6), 20), ("side", (9.5, -7.0, 3.4), (0, 0, 2.4), 32)] for k in ("armoury", "feast", "regalia")},
}


def look(path, names, only=()):
    import bpy
    from mathutils import Vector

    scene = bpy.context.scene
    for ob in scene.objects:
        if ob.type == "LIGHT":
            ob.data.color, ob.data.energy = (1, 0.93, 0.82), 3.4
            ob.rotation_euler = (math.radians(46), 0, math.radians(38))
    mats = {}
    for glow in (False, True):
        mat = mats[glow] = bpy.data.materials.new("m")
        mat.use_nodes = True
        t = mat.node_tree
        a = t.nodes.new("ShaderNodeAttribute")
        a.attribute_name = "Col"
        b = t.nodes["Principled BSDF"]
        t.links.new(a.outputs[0], b.inputs[0])
        b.inputs["Roughness"].default_value = 0.8
        if glow:
            t.links.new(a.outputs[0], b.inputs["Emission Color"])
            b.inputs["Emission Strength"].default_value = 0.8
    for o in scene.objects:
        if o.type == "MESH":
            o.data.materials.clear()
            o.data.materials.append(mats[o.name.endswith("glass")])
    if os.environ.get("BACKS"):
        # Faces seen from behind in magenta: the game does not draw them.
        for mat in mats.values():
            t = mat.node_tree
            geo, mix, red = t.nodes.new("ShaderNodeNewGeometry"), t.nodes.new("ShaderNodeMixShader"), t.nodes.new("ShaderNodeEmission")
            red.inputs[0].default_value = (1, 0, 1, 1)
            t.links.new(geo.outputs["Backfacing"], mix.inputs[0])
            t.links.new(t.nodes["Principled BSDF"].outputs[0], mix.inputs[1])
            t.links.new(red.outputs[0], mix.inputs[2])
            t.links.new(mix.outputs[0], t.nodes["Material Output"].inputs[0])
    sky = scene.world.node_tree.nodes["Background"]
    sky.inputs[0].default_value = (0.36, 0.5, 0.78, 1)
    sky.inputs[1].default_value = 0.85
    bpy.ops.mesh.primitive_plane_add(size=900, location=(0, 0, -0.02))
    g = bpy.data.materials.new("g")
    g.use_nodes = True
    g.node_tree.nodes["Principled BSDF"].inputs[0].default_value = (0.42, 0.34, 0.24, 1)
    bpy.context.object.data.materials.append(g)
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 10
    scene.cycles.use_denoising = True
    scene.view_settings.view_transform = "Standard"
    scene.render.resolution_x, scene.render.resolution_y = 900, 560
    scene.render.image_settings.file_format = "JPEG"
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.clip_end = 2000
    scene.collection.objects.link(cam)
    scene.camera = cam
    for name in names:
        piece, lite = name.replace("-lite", ""), name.endswith("-lite")
        for o in scene.objects:
            if o.name.startswith("cd-"):
                o.hide_render = o.name.replace("-glass", "") != f"cd-{name}"
        for tag, eye, to, lens in VIEWS[piece]:
            if only and tag not in only:
                continue
            cam.location = eye
            cam.rotation_euler = (Vector(to) - Vector(eye)).to_track_quat("-Z", "Y").to_euler()
            cam.data.lens = lens
            scene.render.filepath = f"{path}-{name}-{tag}.jpg"
            bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    import kit

    args = sys.argv[sys.argv.index("--") + 1 :]
    names = [a for a in args[1:] if a.replace("-lite", "") in PIECES] or list(PIECES)
    kit.fresh(kit.Mood())
    for k in dict.fromkeys(n.replace("-lite", "") for n in names):
        PIECES[k]()
    look(args[0], names, [a for a in args[1:] if a.replace("-lite", "") not in PIECES])
