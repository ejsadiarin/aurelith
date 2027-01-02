"""Caldrath's royal castle (#265): blender -b -P caldrath_castle.py -- <raw.glb> [preview.png]

A fortress a dragon lives in (owner, 2026-12-30: "more like a castle", it had looked like a cathedral). From the approved
painting: a long hall on the hill's top under three great arches like a back, a deep gate with warm light far inside, a
landing before it. Round them a castle: drum towers beside the gate, a keep with an open roost, battlements, and two
walls that climb from tower to tower like folded wings. Real size: x = y = 0 is the hill's middle, z = 0 its top (62 m round); the front faces -y.
Surfaces by vertex alpha as in highbell.py; drawn with the `castle` stone.

Do not put this file's whole result into the game yet: public/assets/world/caldrath-castle.glb still holds the royal hall one walks
into (`cd-royal*`), which is made by caldrath_hall.py now and not read from a file of its own so far (#282). Until it is, bring over
single pieces: scripts/assets/replace-pieces.ts <raw.glb> public/assets/world/caldrath-castle.glb 'cd-standard-*'
"""
import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import numpy as np
from mathutils import Vector
from mathutils.geometry import tessellate_polygon

import highbell as hb
import kit
from build import shade
from highbell import box, put, quad, spin
from kit import Soup, srgb

ARGS = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
STONE = (*srgb(0xEFE2C8), 1.0)
STONE_S = (*srgb(0xD9CBB0), 1.0)
PALE = (*srgb(0xF6ECD8), 0.0)
SLATE = (*srgb(0x43609C), 0.25)
GOLD = (*srgb(0xE3AE42), 0.0)
FLOOR = (*srgb(0xD8CCB4), 0.75)
WARM = (*srgb(0xFFB45C), 0.0)
# Alpha 0.5: leaded panes.
SKYGLASS = (*srgb(0x4E6C9C), 0.5)
WOOD = (*srgb(0x5E3B26), 0.0)
# The dragon that lives here is white: so are the castle's horns and claws.
IVORY = (*srgb(0xFFFBF2), 0.0)
IRON = (*srgb(0x4A4038), 0.0)
SLATE_P = (*srgb(0x35538F), 0.0)
CRIMSON = (*srgb(0x9C1B2C), 0.0)


def turned(deg, x=0.0, y=0.0, z=0.0):
    a = math.radians(deg)
    c, q = math.cos(a), math.sin(a)
    return np.array([[c, -q, 0, x], [q, c, 0, y], [0, 0, 1, z], [0, 0, 0, 1.0]])


def tint(col, k):
    return (*shade(col[:3], k), col[3])


def pointed(cx, hw, spring, rise, n=9):
    """The line of a pointed arch from its left foot over the tip to its right foot."""
    R = (hw * hw + rise * rise) / (2 * hw)
    end = math.atan2(rise, R - hw)
    a = np.linspace(0, end, n + 1)
    left = np.stack([cx - hw + R - R * np.cos(a), spring + R * np.sin(a)], 1)
    right = left[::-1][1:] * np.array([-1, 1]) + np.array([2 * cx, 0])
    return np.concatenate([left, right])


def wall(s, x0, x1, z0, z1, y0, y1, holes, col, back=True, n=9, reveal=None):
    """A wall between y0 (front) and y1 with pointed holes [(middle, half width, foot, spring, rise)]."""
    def both(xa, xb, za, zb, zt=z1):
        quad(s, (xa, y0, za), (xb, y0, zb), (xb, y0, zt), (xa, y0, zt), col, (0, -1, 0))
        if back:
            quad(s, (xa, y1, za), (xb, y1, zb), (xb, y1, zt), (xa, y1, zt), col, (0, 1, 0))

    x = x0
    rc = reveal or tint(col, 0.86)
    for cx, hw, foot, spring, rise in sorted(holes):
        if cx - hw > x + 1e-4:
            both(x, cx - hw, z0, z0)
        if foot > z0 + 1e-4:
            both(cx - hw, cx + hw, z0, z0, foot)
            quad(s, (cx - hw, y0, foot), (cx + hw, y0, foot), (cx + hw, y1, foot), (cx - hw, y1, foot), rc, (0, 0, 1))
        p = pointed(cx, hw, spring, rise, n)
        for (ax, az), (bx, bz) in zip(p, p[1:]):
            both(ax, bx, az, bz)
            d = np.array([bz - az, 0, -(bx - ax)])
            quad(s, (ax, y0, az), (bx, y0, bz), (bx, y1, bz), (ax, y1, az), rc, d / np.linalg.norm(d))
        for sg in (-1, 1):
            q = cx + sg * hw
            quad(s, (q, y0, foot), (q, y1, foot), (q, y1, spring), (q, y0, spring), rc, (-sg, 0, 0))
        x = cx + hw
    if x1 > x + 1e-4:
        both(x, x1, z0, z0)
    quad(s, (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1), col, (0, 0, 1))
    for q, sg in ((x0, -1), (x1, 1)):
        quad(s, (q, y0, z0), (q, y1, z0), (q, y1, z1), (q, y0, z1), col, (sg, 0, 0))


def moulding(s, cx, hw, foot, spring, rise, y, wide, out, col, n=9):
    """A band that runs up one jamb, round a pointed arch and down the other, standing `out` before the wall."""
    a = pointed(cx, hw, spring, rise, n)
    R = (hw * hw + rise * rise) / (2 * hw)
    b = pointed(cx, hw + wide, spring, math.sqrt(max(0.01, (R + wide) ** 2 - (R - hw) ** 2)), n)
    a = np.concatenate([[(cx - hw, foot)], a, [(cx + hw, foot)]])
    b = np.concatenate([[(cx - hw - wide, foot)], b, [(cx + hw + wide, foot)]])
    for (p0, p1, q0, q1) in zip(a, a[1:], b, b[1:]):
        quad(s, (p0[0], y - out, p0[1]), (p1[0], y - out, p1[1]), (q1[0], y - out, q1[1]), (q0[0], y - out, q0[1]), col, (0, -1, 0))
        for (u, v), sg in (((p0, p1), -1), ((q0, q1), 1)):
            d = np.array([-(v[1] - u[1]), 0, v[0] - u[0]]) * sg
            ln = np.linalg.norm(d)
            if ln > 1e-6:
                quad(s, (u[0], y - out, u[1]), (v[0], y - out, v[1]), (v[0], y, v[1]), (u[0], y, u[1]), tint(col, 0.9), d / ln)


def leaded(v, cx, foot, hw, tall, seed=0.0):
    """Colours of a window's glass: how far across and up it a point lies, the window's own number, 0.5 for `leadedPane` (shopLight.ts)."""
    v = np.asarray(v, float)
    own = (cx * 0.37 + foot * 0.61 + v[0][1] * 0.13 + tall * 0.29 + seed) % 1.0
    return np.stack([np.clip((v[:, 0] - cx) / hw / 2 + 0.5, 0, 1), np.clip((v[:, 2] - foot) / tall, 0, 1), np.full(len(v), own), np.full(len(v), SKYGLASS[3])], 1)


def lancet(s, w, cx, y, foot, hw, tall, lights=2):
    """A tall pointed window with glass, a stone post between its lights and a small eye above them."""
    rise = hw * 1.7
    spring = foot + tall - rise
    p = pointed(cx, hw, spring, rise, 7)
    v = np.concatenate([[(cx - hw, y, foot)], [(q[0], y, q[1]) for q in p], [(cx + hw, y, foot)]])
    c = np.array([(cx, y, foot + tall * 0.4)])
    v = np.concatenate([c, v])
    m = len(v)
    w.add(v, [[0, i, i + 1] for i in range(1, m - 1)] + [[0, m - 1, 1]], leaded(v, cx, foot, hw, tall), n=np.tile([0, -1.0, 0], (m, 1)))
    moulding(s, cx, hw, foot, spring, rise, y, 0.42, 0.5, PALE, 7)
    if lights > 1:
        box(s, cx - 0.13, cx + 0.13, y - 0.22, y + 0.05, foot, spring + rise * 0.25, PALE, 0.03)
        k = hw / 2 - 0.05
        for sg in (-1, 1):
            moulding(s, cx + sg * hw / 2, k - 0.12, foot, spring - 0.4, k * 1.5, y, 0.14, 0.2, PALE, 5)
    for z in np.arange(foot + 1.6, spring, 1.6):
        box(s, cx - hw, cx + hw, y - 0.1, y, z - 0.05, z + 0.05, PALE, 0.01)
    box(s, cx - hw - 0.6, cx + hw + 0.6, y - 0.75, y, foot - 0.4, foot, PALE, 0.06)


def pinnacle(s, x, y, z, r, tall):
    """A slim gold-tipped spire on a square foot."""
    box(s, x - r, x + r, y - r, y + r, z, z + tall * 0.3, STONE, 0.06)
    box(s, x - r * 1.25, x + r * 1.25, y - r * 1.25, y + r * 1.25, z + tall * 0.3, z + tall * 0.35, PALE, 0.04)
    spin(s, [(r * 1.3, z + tall * 0.35), (0.09, z + tall * 0.92)], 4, STONE, (x, y, 0), smooth_=False, turn=math.pi / 4)
    spin(s, [(0.1, z + tall * 0.9), (r * 0.42, z + tall * 0.94), (0.08, z + tall * 0.99), (0.001, z + tall * 1.12)], 8, GOLD, (x, y, 0))


def slope(s, x0, x1, y0, y1, half, z, rise, over=1.2):
    """A steep slate roof, its ridge along y at x = 0 of the given half width; gold crest and gold verges."""
    m = 10
    ys = np.linspace(y0, y1, m + 1)
    e = half + over
    ze = z - rise * over / half * 0.55
    for sg in (-1, 1):
        k = np.array([sg * rise, 0, half])
        k = k / np.linalg.norm(k)
        for a, b in zip(ys, ys[1:]):
            quad(s, (sg * e, a, ze), (sg * e, b, ze), (0, b, z + rise), (0, a, z + rise), SLATE, k)
        box(s, sg * e - 0.25, sg * e + 0.25, y0, y1, ze - 0.45, ze + 0.06, GOLD, 0.05)
    n = int((y1 - y0) / 1.5)
    box(s, -0.32, 0.32, y0, y1, z + rise - 0.25, z + rise + 0.18, GOLD, 0.05)
    for i in range(n):
        y = y0 + (i + 0.5) * (y1 - y0) / n
        spin(s, [(0.22, z + rise + 0.1), (0.1, z + rise + 0.5), (0.26, z + rise + 0.8), (0.001, z + rise + 1.35)], 4, GOLD, (0, y, 0), smooth_=False)


def rib(s, y, hw, spring, top, deep=5.0, thick=4.4):
    """One great arch across the hall: two hewn piers that lean in, voussoirs, a gold line on each edge."""
    rise = top - spring
    n = 16
    inner = pointed(0, hw - thick / 2, spring, rise - thick * 0.75, n)
    outer = pointed(0, hw + thick / 2, spring, rise + thick * 0.55, n)
    y0, y1 = y - deep / 2, y + deep / 2
    for i, (a, b, c, d) in enumerate(zip(inner, inner[1:], outer, outer[1:])):
        col = tint((*STONE[:3], 0.0), 0.95 + 0.07 * ((i * 5) % 3) / 2)
        # A joint between any two stones.
        g = 0.018
        a, b = a + (b - a) * g, b + (a - b) * g
        c, d = c + (d - c) * g, d + (c - d) * g
        for yy, sg in ((y0, -1), (y1, 1)):
            quad(s, (a[0], yy, a[1]), (b[0], yy, b[1]), (d[0], yy, d[1]), (c[0], yy, c[1]), col, (0, sg, 0))
        for (u, v), sg in (((a, b), 1), ((c, d), -1)):
            k = np.array([v[1] - u[1], 0, -(v[0] - u[0])]) * sg
            quad(s, (u[0], y0, u[1]), (v[0], y0, v[1]), (v[0], y1, v[1]), (u[0], y1, u[1]), tint(col, 1.04 if sg < 0 else 0.86), k / np.linalg.norm(k))
        for yy, sg in ((y0, -1), (y1, 1)):
            e, f = c + (a - c) * 0.1, d + (b - d) * 0.1
            e2, f2 = c + (a - c) * 0.17, d + (b - d) * 0.17
            quad(s, (e[0], yy + sg * 0.06, e[1]), (f[0], yy + sg * 0.06, f[1]), (f2[0], yy + sg * 0.06, f2[1]), (e2[0], yy + sg * 0.06, e2[1]), GOLD, (0, sg, 0))
    # A dark joint line lies behind the gaps.
    for (a, b, c, d) in zip(inner, inner[1:], outer, outer[1:]):
        for yy, sg in ((y0 + 0.12, -1), (y1 - 0.12, 1)):
            quad(s, (a[0], yy, a[1]), (b[0], yy, b[1]), (d[0], yy, d[1]), (c[0], yy, c[1]), tint(PALE, 0.55), (0, sg, 0))
    for sg in (-1, 1):
        x = sg * hw
        w = thick / 2
        # Stepped pier: broad at the foot, set back twice.
        for k, (z0, z1, more) in enumerate(((-4, 9.5, 3.2), (9.5, 19, 1.7), (19, spring, 0.35))):
            box(s, x - w - (0.2 if sg > 0 else more), x + w + (more if sg > 0 else 0.2), y0 - more * 0.45, y1 + more * 0.45, z0, z1, STONE, 0.14)
            if k < 2:
                box(s, x - w - (0.4 if sg > 0 else more + 0.25), x + w + (more + 0.25 if sg > 0 else 0.4), y0 - more * 0.45 - 0.25, y1 + more * 0.45 + 0.25, z1 - 0.1, z1 + 0.5, PALE, 0.12)
        box(s, x - w - 0.7, x + w + 0.7, y0 - 0.7, y1 + 0.7, spring - 0.9, spring, PALE, 0.15)
        box(s, x - w - 0.45, x + w + 0.45, y0 - 0.45, y1 + 0.45, spring - 1.5, spring - 0.9, GOLD, 0.08)


HW, Y0, Y1, EAVE, RISE = 17.0, -36.0, 32.0, 29.0, 21.0
# Here the hall's roof ends and the dragon's court begins.
SKY = 3.4


# ---------------------------------------------------------------- what makes it a castle


def brick(s, M, x0, x1, y0, y1, z0, z1, col):
    """A plain block in the frame M, open below."""
    q = Soup()
    for a, b, n in (((x0, y0), (x1, y0), (0, -1, 0)), ((x1, y1), (x0, y1), (0, 1, 0)), ((x0, y1), (x0, y0), (-1, 0, 0)), ((x1, y0), (x1, y1), (1, 0, 0))):
        quad(q, (*a, z0), (*b, z0), (*b, z1), (*a, z1), col, n)
    quad(q, (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1), tint(col, 1.06), (0, 0, 1))
    s.merge(q, M)


def battlement(s, M, long, z, out=0.9, deep=1.0, k=1.0):
    """A parapet that hangs out on corbels, merlons on it; it stands along x, its face to -y."""
    brick(s, M, -long / 2, long / 2, -out, deep, z - 0.2, z + 1.2 * k, PALE)
    n = max(1, round(long / (3.0 * k)))
    for i in range(n):
        x = -long / 2 + (i + 0.5) * long / n
        brick(s, M, x - 0.85 * k, x + 0.85 * k, -out, -out + 0.85 * k, z + 1.2 * k, z + 3.0 * k, STONE)
        brick(s, M, x - 0.98 * k, x + 0.98 * k, -out - 0.12, -out + 0.97 * k, z + 3.0 * k, z + 3.3 * k, PALE)
    for i in range(n * 2):
        x = -long / 2 + (i + 0.5) * long / n / 2
        brick(s, M, x - 0.32 * k, x + 0.32 * k, -out + 0.06, 0.3, z - 1.5 * k, z - 0.2, tint(STONE, 0.86))


def drum(s, w, x, y, r, top, cone=0.0, slits=(), face=0.0, foot=-6.0):
    """A round tower: a leaning foot, slits, a crown on corbels with merlons, perhaps a steep roof set back in it."""
    at = (x, y, 0)
    spin(s, [(r * 1.24, foot), (r * 1.06, 3.5), (r, 6.0), (r * 0.965, top - 2.4)], 24, STONE, at)
    spin(s, [(r * 1.05, 5.6), (r * 1.09, 5.9), (r * 1.09, 6.5), (r * 1.0, 6.8)], 24, PALE, at)
    c = r * 1.17
    spin(s, [(r * 0.96, top - 2.6), (c, top - 0.4), (c, top + 1.3), (c - 0.9, top + 1.3), (c - 0.9, top + 0.3), (0.01, top + 0.3)], 24, PALE, at, smooth_=False)
    spin(s, [(c + 0.02, top + 0.1), (c + 0.12, top + 0.15), (c + 0.12, top + 0.5), (c + 0.02, top + 0.55)], 24, GOLD, at)
    n = max(8, round(math.tau * c / 2.9))
    for i in range(n):
        M = turned(face + 360 * (i + 0.5) / n, x, y)
        brick(s, M, -0.8, 0.8, -c - 0.02, -c + 0.88, top + 1.3, top + 3.1, STONE)
        brick(s, M, -0.94, 0.94, -c - 0.14, -c + 1.0, top + 3.1, top + 3.4, PALE)
    if cone:
        spin(s, [(r * 0.86, top), (r * 0.86, top + 3.6)], 16, STONE, at)
        spin(s, [(r * 1.06, top + 3.2), (r * 0.62, top + 3.2 + cone * 0.36), (0.12, top + 3.2 + cone)], 16, SLATE, at, smooth_=False)
        spin(s, [(0.42, top + 2.5 + cone), (0.16, top + 3.3 + cone), (0.44, top + 4 + cone), (0.001, top + 7 + cone)], 8, GOLD, at)
    for z, deg in slits:
        q, g = Soup(), Soup()
        lancet(q, g, 0, 0, z, 0.55, 4.6, lights=1)
        M = turned(face + deg, x, y) @ turned(0, 0, -r * 0.985)
        s.merge(q, M)
        w.merge(g, M)


def horn(s, base, lean, tall, r, col, bend=0.45, n=6):
    """A claw of stone: from `base` up, bending over toward `lean` (x, y)."""
    lean = np.array([*lean, 0.0])
    row = lambda t: np.array(base, float) + np.array([0, 0, tall]) * math.sin(t * 1.35) / math.sin(1.35) + lean * tall * bend * (t * t)
    ring = []
    for i in range(n + 1):
        t = i / n
        a = np.arange(6) * math.tau / 6
        k = r * (1 - t) ** 0.8 + 0.03
        ring.append(row(t) + np.stack([np.cos(a) * k, np.sin(a) * k, np.zeros(6)], 1))
    for lo, hi in zip(ring, ring[1:]):
        for j in range(6):
            k = (j + 1) % 6
            o = lo[j] + lo[k] - 2 * lo.mean(0)
            quad(s, lo[j], lo[k], hi[k], hi[j], col, o)


def crest(s, M, x, y, z, tall, col=IVORY):
    """The country's sign, the Dragonheart's white dragon (Astra's sheet crests-v3, traced in crest.json), on a wall that faces -y."""
    if not CREST:
        for ring in json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "crest.json"))):
            v = [p for r in ring for p in r]
            CREST.append((np.array(v), tessellate_polygon([[Vector((*p, 0)) for p in r] for r in ring])))
    q = Soup()
    for v, f in CREST:
        q.add(np.stack([x + v[:, 0] * tall, np.full(len(v), y), z + v[:, 1] * tall], 1), f, col, n=np.tile([0, -1.0, 0], (len(v), 1)))
    s.merge(q, M)


CREST = []


def banner(s, M, x, z, wide, long, y=0.0):
    """A long red cloth with a gold hem and the white dragon on it, hung on a wall that faces -y."""
    q = Soup()
    f = (0, -1, 0)
    cloth = lambda c: (*c[:3], 0.02)  # masonry.ts lets it stir in the wind
    for k, c, o in ((1.0, GOLD, 0.0), (0.84, CRIMSON, 0.04)):
        h = wide / 2 * k
        low = z - long + (1 - k) * 2
        # In rows of about a metre, so that it can bend.
        n = max(2, round((z - low) / 0.8))
        v = np.array([p for i in range(n + 1) for p in ((x - h, y - o, z + (low - z) * i / n), (x + h, y - o, z + (low - z) * i / n))] + [(x, y - o, low - wide * 0.55 * k)])
        tri = [t for i in range(0, 2 * n, 2) for t in ([i, i + 2, i + 1], [i + 2, i + 3, i + 1])] + [[2 * n, 2 * n + 2, 2 * n + 1]]
        q.add(v, tri, cloth(c), n=np.tile([0, -1.0, 0], (len(v), 1)))
    crest(q, np.eye(4), x, y - 0.17, z - long * 0.46, min(wide * 0.92, long * 0.6), cloth(IVORY))
    brick(q, np.eye(4), x - wide * 0.6, x + wide * 0.6, y - 0.22, y + 0.3, z - 0.1, z + 0.2, GOLD)
    s.merge(q, M)


# ---------------------------------------------------------------- the city's walls


def city_walls():
    """Fifteen metres of the city's wall, its tower, the two gatehouses, a bridge over the moat. Outward is -y, z = 0 the street."""
    for tag in ("", "-lite"):
        s, w = Soup(), Soup()
        long, top = 15.8, 17.0
        I = np.eye(4)
        brick(s, I, -long / 2, long / 2, -2.2, 2.2, -7, top, STONE)
        brick(s, I, -long / 2, long / 2, -2.9, 2.4, -7, 2.6, STONE_S)
        if tag:
            brick(s, I, -long / 2, long / 2, -2.9, 2.2, top, top + 1.2, PALE)
            for i in range(5):
                x = -long / 2 + (i + 0.5) * long / 5
                brick(s, I, x - 0.85, x + 0.85, -2.9, -2.1, top + 1.2, top + 3.2, STONE)
        else:
            quad(s, (-long / 2, -2.9, 2.6), (long / 2, -2.9, 2.6), (long / 2, -2.2, 3.6), (-long / 2, -2.2, 3.6), PALE, (0, -0.8, 0.6))
            brick(s, I, -long / 2, long / 2, -2.4, 2.3, top * 0.62, top * 0.62 + 0.45, PALE)
            brick(s, I, -1.0, 1.0, -3.6, -2.0, -7, top - 3.4, STONE)
            quad(s, (-1.0, -3.6, top - 3.4), (1.0, -3.6, top - 3.4), (1.0, -2.2, top - 1.6), (-1.0, -2.2, top - 1.6), PALE, (0, -0.7, 0.7))
            battlement(s, turned(0, 0, -2.0), long, top, out=0.95, deep=4.2)
            brick(s, I, -long / 2, long / 2, 1.8, 2.2, top + 1.2, top + 2.1, PALE)
            for x in (-4.4, 4.4):
                brick(s, I, x - 0.16, x + 0.16, -2.24, -2.0, 5.5, 8.3, IRON)
        put("cd-wall" + tag, s)
        s, w = Soup(), Soup()
        if tag:
            spin(s, [(5.6, -7), (4.9, 3), (4.6, 21)], 10, STONE)
            spin(s, [(5.4, 20.6), (5.4, 25)], 10, STONE, smooth_=False)
            spin(s, [(4.9, 26), (0.1, 38)], 10, SLATE, smooth_=False)
        else:
            drum(s, w, 0, 0, 4.7, 22, cone=12, slits=((6, 0), (13, 0), (13, 60), (13, -60)), foot=-7)
            put("cd-walltower-glass", w)
        put("cd-walltower" + tag, s)
    for name, top, high, cone in (("cd-citygate", 23.0, 32.0, 19.0), ("cd-ringgate", 16.5, 22.0, 13.0)):
        s, w = Soup(), Soup()
        spring, rise, hw = top * 0.36, top * 0.36, 7.4
        wall(s, -10, 10, -6, top, -4.6, 4.6, [(0, hw, -6, spring, rise)], STONE, n=10)
        for y, turn in ((-4.6, 0), (-4.6, 180)):
            q = Soup()
            moulding(q, 0, hw, 0, spring, rise, y, 0.9, 0.4, PALE, 10)
            moulding(q, 0, hw + 0.9, 0, spring, rise, y, 0.25, 0.46, GOLD, 10)
            brick(q, np.eye(4), -10, 10, y - 0.3, y + 0.1, top - 1.9, top - 1.4, PALE)
            battlement(q, turned(0, 0, y), 20, top, out=1.0, deep=4.6)
            s.merge(q, turned(turn))
        line = pointed(0, hw, spring, rise, 16)
        low = spring + rise * 0.55
        for u in np.arange(-6.3, 6.4, 1.26):
            up = float(np.interp(u, line[:, 0], line[:, 1])) + 0.2
            if up > low + 0.6:
                brick(s, np.eye(4), u - 0.17, u + 0.17, -0.17, 0.17, low, up, IRON)
                spin(s, [(0.001, low - 1.0), (0.27, low)], 4, IRON, (u, 0, 0), smooth_=False)
        r_ = float(np.interp(low + 1.4, line[:17, 1], -line[:17, 0]))
        brick(s, np.eye(4), -r_, r_, -0.13, 0.13, low + 1.2, low + 1.5, IRON)
        for sg in (-1, 1):
            drum(s, w, sg * 14.6, 0, 5.7, high, cone=cone, slits=((high * 0.62, 0), (high * 0.62, 180), (high * 0.3, sg * 50)), foot=-7)
            banner(s, turned(0, sg * 14.6, -5.85), 0, high * 0.58, 3.0, high * 0.32)
            horn(s, (sg * 8.0, -4.4, top + 0.6), (sg * 0.35, -1), 6.0, 0.85, IVORY)
        put(name, s)
        put(f"{name}-glass", w)
    # The moat's bridge: 24 m from ring to ring, two pointed arches; z = 0 is its deck.
    s, panes = Soup(), Soup()
    q = Soup()
    for y0, y1, n in ((-10.4, -9.4, 0), (9.4, 10.4, 0)):
        wall(q, -12, 12, -9, -0.5, y0, y1, [(-5.4, 4.1, -9, -5.0, 3.6), (5.4, 4.1, -9, -5.0, 3.6)], STONE, n=8)
    for cx in (-5.4, 5.4):
        p = np.concatenate([[(cx - 4.1, -9)], pointed(cx, 4.1, -5.0, 3.6, 8), [(cx + 4.1, -9)]])
        for a, b in zip(p, p[1:]):
            n = np.array([b[1] - a[1], 0, -(b[0] - a[0])])
            quad(q, (a[0], -9.4, a[1]), (b[0], -9.4, b[1]), (b[0], 9.4, b[1]), (a[0], 9.4, a[1]), tint((*STONE[:3], 0.0), 0.7), n / np.linalg.norm(n))
        for deg in (0, 180):
            m = Soup()
            moulding(m, cx, 4.1, -9, -5.0, 3.6, -10.4, 0.7, 0.18, PALE, 8)
            q.merge(m, turned(deg))
    for deg in (0, 180):
        m = Soup()
        spin(m, [(1.6, -9), (1.6, -3.4), (0.9, -2.2)], 6, STONE, (0, -10.4, 0), smooth_=False)
        brick(m, np.eye(4), -12.4, 12.4, -10.75, -9.3, -0.55, 0.12, PALE)
        for i in range(24):
            spin(m, [(0.2, 0.12), (0.1, 0.35), (0.21, 0.62), (0.09, 0.9), (0.16, 1.0)], 6, PALE, (-11.5 + i, -10.0, 0))
        brick(m, np.eye(4), -12.4, 12.4, -10.25, -9.75, 1.0, 1.25, PALE)
        for x in (-12, 0, 12):
            brick(m, np.eye(4), x - 0.6, x + 0.6, -10.65, -9.45, -0.4, 1.7, PALE)
            # A lantern on every pier: its light lies on the water by night.
            spin(m, [(0.34, 1.7), (0.42, 1.8), (0.3, 1.94)], 6, IVORY, (x, -10.05, 0), smooth_=False)
            for k in range(6):
                a = math.tau * k / 6
                c_, s_ = math.cos(a), math.sin(a)
                brick(m, np.eye(4), x + c_ * 0.35 - 0.035, x + c_ * 0.35 + 0.035, -10.05 + s_ * 0.35 - 0.035, -10.05 + s_ * 0.35 + 0.035, 1.92, 2.72, IRON)
            spin(m, [(0.5, 2.7), (0.42, 2.82), (0.14, 3.1), (0.07, 3.2)], 6, IRON, (x, -10.05, 0), smooth_=False)
            spin(m, [(0.001, 3.16), (0.09, 3.28), (0.001, 3.46)], 6, GOLD, (x, -10.05, 0))
            one = Soup()
            spin(one, [(0.27, 1.94), (0.33, 2.7)], 6, WARM, (x, -10.05, 0), smooth_=False)
            panes.merge(one, turned(90) @ turned(deg))
        q.merge(m, turned(deg))
    quad(q, (-12.4, -9.4, 0.1), (12.4, -9.4, 0.1), (12.4, 9.4, 0.1), (-12.4, 9.4, 0.1), FLOOR, (0, 0, 1))
    s.merge(q, turned(90))
    put("cd-bridge", s)
    put("cd-bridge-glass", panes)


def wings():
    """The two walls that hold the court: from the gate's drums they climb to the keep, tower by tower, like folded wings."""
    s, w = Soup(), Soup()
    joints = ((35.5, -29.0, 0, 22), (50.0, -9.0, 5.0, 27), (51.0, 15.0, 5.4, 34), (39.0, 36.5, 5.8, 42), (13.0, 49.0, 0, 50))
    for sg in (-1, 1):
        for (xa, ya, ra, za), (xb, yb, rb, zb) in zip(joints, joints[1:]):
            a, b = np.array([sg * xa, ya]), np.array([sg * xb, yb])
            d = b - a
            long = np.linalg.norm(d)
            # The face looks out over the hill.
            out = np.array([d[1], -d[0]]) / long
            if out @ (a + b) < 0:
                out = -out
            deg = math.degrees(math.atan2(out[0], -out[1]))
            steps = 3
            for i in range(steps):
                mid = a + d * (i + 0.5) / steps
                z = za - 7 + (zb - za) * (i + 0.5) / steps
                M = turned(deg, *mid)
                piece = long / steps + 0.1
                brick(s, M, -piece / 2, piece / 2, -1.3, 1.3, -6, z, STONE)
                brick(s, M, -piece / 2, piece / 2, -1.9, 1.3, -6, 3.0, STONE_S)
                brick(s, M, -piece / 2, piece / 2, -1.5, 1.4, z * 0.55, z * 0.55 + 0.5, PALE)
                battlement(s, M, piece, z, out=1.9, deep=1.7)
                q, g = Soup(), Soup()
                lancet(q, g, 0, -1.32, z * 0.55 + 2.0, 0.5, 4.2, lights=1)
                s.merge(q, M)
                w.merge(g, M)
        for i, (x, y, r, top) in enumerate(joints[1:4]):
            face = math.degrees(math.atan2(sg * x, -y))
            drum(s, w, sg * x, y, r, top, cone=(17, 19, 22)[i], slits=((9, 0), (17, 40), (top - 8, -20)), face=face)
            # The wing's claw at each joint.
            o = np.array([sg * x, y]) / math.hypot(x, y)
            horn(s, (*(np.array([sg * x, y]) + o * r * 0.9), top - 4), o, 9.5, 1.15, IVORY)
    put("cd-ranges", s)
    put("cd-ranges-glass", w)


def turret():
    """A small watchtower for the wall along the carriage road: the castle's tail runs down the hill in them."""
    s = Soup()
    w = Soup()
    drum(s, w, 0, 0, 2.7, 9.5, cone=8.5, slits=((4.0, 0),), foot=-9)
    horn(s, (0, -2.5, 7.0), (0, -1), 4.6, 0.6, IVORY)
    put("cd-turret", s)
    put("cd-turret-glass", w)


# The hall's bays as its inside has them (caldrath_hall.py): between these the windows, on these the buttresses; the aisles beside it, and the one bay that opens into a room.
BAYS = [-20.5, -13.0, -5.5, 2.0, 9.5, 17.0, 24.5]
AISLE, ASIDE, ROOM = 27.7, -22.9, -9.25


def hall():
    """A nave with aisles under the flying buttresses of the great arches; on each side a chapter house in the yard."""
    s, w = Soup(), Soup()
    mids = [(a + b) / 2 for a, b in zip(BAYS, BAYS[1:])] + [28.2]
    long, mid = Y1 - Y0, (Y0 + Y1) / 2
    side = AISLE - HW - 1.6
    for deg, sg in ((90, 1), (-90, -1)):
        q, g = Soup(), Soup()
        to = lambda y: (y - mid) * sg
        span = lambda a, b: sorted((to(a), to(b)))
        # The nave: whole beside the gate, above the aisles a row of high windows.
        box(q, *span(Y0, ASIDE), 0, 1.6, -4, 19.4, STONE, 0.05)
        box(q, -long / 2, long / 2, 0, 1.6, 19.3, EAVE, STONE, 0.05)
        box(q, -long / 2 + 0.5, long / 2 - 0.5, -0.5, 0.2, EAVE - 1.7, EAVE - 1.0, PALE, 0.08)
        box(q, -long / 2 + 0.5, long / 2 - 0.5, -0.42, 0.2, EAVE - 1.0, EAVE - 0.62, GOLD, 0.05)
        for m in mids[:-1]:
            lancet(q, g, to(m), -0.02, 20.7, 1.25, 6.2, lights=2)
        for b in BAYS:
            u = to(b)
            box(q, u - 0.62, u + 0.62, -1.1, 0.2, 19.0, 25.4, STONE, 0.1)
            quad(q, (u - 0.62, -1.1, 25.4), (u + 0.62, -1.1, 25.4), (u + 0.62, 0, 27.0), (u - 0.62, 0, 27.0), PALE, (0, -0.8, 0.6))
        battlement(q, np.eye(4), long, EAVE - 0.2, out=1.5, deep=1.6)
        # The aisle: windows between buttresses, over it a roof that leans on the nave.
        e0, e1 = span(ASIDE, Y1)
        door = to(ROOM)
        wall(q, e0, e1, -4, 15.2, -side, -side + 1.0, [(door, 2.3, 0, 3.6, 2.6)], STONE, n=6)
        for a, b in ((e0, door - 6.4), (door + 6.4, e1)):
            box(q, a, b, -side - 0.4, -side + 0.2, -4, 2.2, STONE_S, 0.1)
            box(q, a, b, -side - 0.25, -side + 0.2, 4.0, 4.4, PALE, 0.06)
        box(q, e0, e1, -side - 0.45, -side + 0.2, 14.5, 15.2, PALE, 0.08)
        box(q, e0, e1, -side - 0.36, -side + 0.2, 14.1, 14.4, GOLD, 0.04)
        for m in mids[:-1]:
            if m != ROOM:
                lancet(q, g, to(m), -side - 0.02, 5.2, 1.0, 8.0, lights=1)
        for b in BAYS[1:3] + BAYS[4:]:
            u = to(b)
            box(q, u - 0.7, u + 0.7, -side - 1.5, -side + 0.2, -4, 11.8, STONE, 0.1)
            quad(q, (u - 0.7, -side - 1.5, 11.8), (u + 0.7, -side - 1.5, 11.8), (u + 0.7, -side, 14.0), (u - 0.7, -side, 14.0), PALE, (0, -0.8, 0.6))
            pinnacle(q, u, -side - 0.75, 11.6, 0.42, 6.4)
        n = 12
        us = np.linspace(e0, e1, n + 1)
        for a, b in zip(us, us[1:]):
            quad(q, (a, -side - 0.8, 15.1), (b, -side - 0.8, 15.1), (b, 0.05, 19.7), (a, 0.05, 19.7), SLATE, (0, -0.45, 0.9))
        box(q, e0, e1, -side - 1.0, -side - 0.6, 14.85, 15.2, GOLD, 0.05)
        box(q, e0, e1, -0.35, 0.1, 19.6, 20.1, PALE, 0.06)
        for u, k in ((e0, -1), (e1, 1)):
            quad(q, (u, -side - 0.7, -4), (u, 0, -4), (u, 0, 19.75), (u, -side - 0.7, 15.15), STONE, (k, 0, 0))
        # The chapter house: a low hall with a steep roof, its gable to the castle's wall.
        a0, a1, deep, eave, ridge = door - 6.3, door + 6.3, -side - 15.7, 7.4, 12.2
        for u, k in ((a0, -1), (a1, 1)):
            quad(q, (u, deep, -4), (u, -side, -4), (u, -side, eave), (u, deep, eave), STONE, (k, 0, 0))
            box(q, *sorted((u, u + k * 0.35)), deep - 0.3, -side, -4, 1.6, STONE_S, 0.08)
            box(q, *sorted((u - k * 0.1, u + k * 0.4)), deep - 0.4, -side, eave - 0.5, eave, PALE, 0.06)
            for i in range(4):
                v = deep + 1.0 + i * 4.4
                box(q, *sorted((u, u + k * 0.95)), v - 0.4, v + 0.4, -4, 5.6, STONE, 0.08)
        quad(q, (a0, deep, -4), (a1, deep, -4), (a1, deep, eave), (a0, deep, eave), STONE, (0, -1, 0))
        q.add([(a0, deep, eave), (a1, deep, eave), (door, deep, ridge)], [[0, 1, 2]], STONE, n=np.tile([0, -1.0, 0], (3, 1)))
        lancet(q, g, door, deep - 0.02, 3.4, 1.2, 5.6, lights=2)
        for k in (-1, 1):
            quad(q, (door + k * 6.9, deep - 0.6, eave - 0.35), (door + k * 6.9, -side, eave - 0.35), (door, -side, ridge + 0.1), (door, deep - 0.6, ridge + 0.1), SLATE, (k * 0.6, 0, 0.8))
        box(q, door - 0.22, door + 0.22, deep - 0.6, -side, ridge - 0.15, ridge + 0.25, GOLD, 0.05)
        M = turned(deg, sg * (HW + 1.6), mid)
        s.merge(q, M)
        w.merge(g, M)
    # The roof ends over the throne: behind it lies the dragon's court, open to the sky (owner, 2026-12-31).
    slope(s, 0, 0, Y0 + 5.5, SKY, HW + 0.8, EAVE, RISE)
    for sg in (-1, 1):
        for i in range(8):
            a, b = [sg * (HW + 1.6) * k / 8 for k in (i, i + 1)]
            up = lambda x: EAVE + RISE - RISE * abs(x) / (HW + 0.8) + 0.12
            quad(s, (a, SKY, up(a) - 1.9), (b, SKY, up(b) - 1.9), (b, SKY, up(b)), (a, SKY, up(a)), PALE, (0, 1, 0))
            quad(s, (a, SKY + 0.05, up(a) - 1.1), (b, SKY + 0.05, up(b) - 1.1), (b, SKY + 0.05, up(b) - 0.8), (a, SKY + 0.05, up(a) - 0.8), GOLD, (0, 1, 0))
    # A dragon's back: spines along the ridge, tallest in the middle.
    for i in range(7):
        k = i / 6
        horn(s, (0, Y0 + 9 + k * (SKY - Y0 - 10), EAVE + RISE - 0.6), (0, 1), 3.2 + 4.6 * k, 0.85, IVORY, bend=0.6, n=4)
    # The back: a wall with a walk on it.
    box(s, -HW - 1.6, HW + 1.6, Y1 - 1.6, Y1, -4, EAVE, STONE, 0.05)
    put("cd-hall", s)
    put("cd-hall-glass", w)


def front():
    """The gate: five orders of a pointed arch, one inside the other, and a short passage into the hall (caldrath_hall.py, a file of its own)."""
    s, w = Soup(), Soup()
    gate_hw, spring, rise = 10.8, 18.5, 19.3
    y = Y0
    half = HW + 4.6
    top = 39.5
    wall(s, -half, half, -4, top, y, y + 4, [(0, gate_hw + 4.4, -4, spring, rise + 5.2)], STONE, n=14)
    orders = 5
    for i in range(orders):
        k = orders - 1 - i
        hw = gate_hw + 4.4 * k / orders
        r = rise + 5.2 * k / orders
        d = y + 0.9 + i * 1.5
        nxt = gate_hw + 4.4 * (k + 1) / orders
        ring_in, ring_out = pointed(0, hw, spring, r, 14), pointed(0, nxt, spring, rise + 5.2 * (k + 1) / orders, 14)
        ring_in = np.concatenate([[(-hw, 0)], ring_in, [(hw, 0)]])
        ring_out = np.concatenate([[(-nxt, 0)], ring_out, [(nxt, 0)]])
        c = tint(PALE if i % 2 == 0 else (*STONE[:3], 0.0), 1.0 - 0.07 * i)
        for a, b, e, f in zip(ring_in, ring_in[1:], ring_out, ring_out[1:]):
            quad(s, (a[0], d, a[1]), (b[0], d, b[1]), (f[0], d, f[1]), (e[0], d, e[1]), c, (0, -1, 0))
            n = np.array([b[1] - a[1], 0, -(b[0] - a[0])])
            quad(s, (a[0], d, a[1]), (b[0], d, b[1]), (b[0], d + 1.5, b[1]), (a[0], d + 1.5, a[1]), tint(c, 0.82), n / np.linalg.norm(n))
        if i in (0, 2):
            moulding(s, 0, hw + 0.02, 0, spring, r, d, 0.24, 0.12, GOLD, 14)
        # A slim shaft in each corner of the jamb.
        for sg in (-1, 1):
            spin(s, [(0.42, 0), (0.42, 0.8), (0.27, 1.1), (0.25, spring - 1.0), (0.42, spring - 0.4), (0.46, spring)], 10, tint(PALE, 1.0 - 0.05 * i), (sg * (hw + 0.38), d - 0.12, 0))
    # The passage.
    t0, t1 = y + 0.9 + orders * 1.5, y + 11.9
    p = np.concatenate([[(-gate_hw, 0)], pointed(0, gate_hw, spring, rise, 14), [(gate_hw, 0)]])
    parts = 2
    for j in range(parts):
        a0, a1 = t0 + (t1 - t0) * j / parts, t0 + (t1 - t0) * (j + 1) / parts
        k = 0.7 - 0.12 * j
        for a, b in zip(p, p[1:]):
            n = np.array([b[1] - a[1], 0, -(b[0] - a[0])])
            quad(s, (a[0], a0, a[1]), (b[0], a0, b[1]), (b[0], a1, b[1]), (a[0], a1, a[1]), (*shade(srgb(0xCDB591), k), 0.0), n / np.linalg.norm(n))
        moulding(s, 0, gate_hw - 0.75, 0, spring, rise - 1.3, a0, 0.7, 0.5, (*shade(srgb(0xE4CFA8), k * 1.25), 0.0), 14)
    # A portcullis hangs in it, drawn up: its points look like teeth.
    line = pointed(0, gate_hw, spring, rise, 24)
    for u in np.arange(-9.6, 9.7, 1.6):
        roofed = float(np.interp(u, line[:, 0], line[:, 1])) + 0.4
        low = 25.5 + 2.2 * abs(u) / 9.6
        if roofed > low + 1:
            brick(s, turned(0, u, t0 - 0.4), -0.27, 0.27, -0.27, 0.27, low, roofed, IRON)
            spin(s, [(0.001, low - 1.7), (0.42, low)], 4, IRON, (u, t0 - 0.4, 0), smooth_=False)
    for z in (28.5, 31.5, 34.5):
        r_ = float(np.interp(z, line[:25, 1], -line[:25, 0]))
        brick(s, turned(0, 0, t0 - 0.4), -r_, r_, -0.2, 0.2, z, z + 0.4, IRON)
    # Over the gate a fighting gallery, and on it the brow: two great horns and a shield between folded wings.
    brick(s, np.eye(4), -half, half, y + 3.9, y + 11, top + 4.2, top + 6, STONE)
    brick(s, np.eye(4), -half, half, y + 0.02, y + 4, top, top + 6, STONE)
    battlement(s, turned(0, 0, y), 2 * half, top + 6, out=1.5, deep=11, k=1.15)
    box(s, -half, half, y - 0.35, y + 0.2, top + 1.0, top + 1.6, PALE, 0.08)
    box(s, -half, half, y - 0.45, y + 0.2, top + 1.6, top + 1.95, GOLD, 0.05)
    for sg in (-1, 1):
        horn(s, (sg * 11.5, y + 5, top + 7), (sg * 0.8, -0.5), 19, 2.3, IVORY, bend=0.5, n=9)
        # The wing: five feathers of gold, each longer than the last.
        for k in range(5):
            a = math.radians(14 + k * 17)
            ln = 9.5 - k * 1.0
            foot = np.array([sg * 2.2, 0, top - 0.6 + k * 0.55])
            d = np.array([sg * math.cos(a), 0, math.sin(a)])
            n = np.array([-d[2] * sg, 0, d[0] * sg])
            yy = np.array([0, y - 0.62 - k * 0.07, 0])
            v = np.array([foot, foot + d * ln * 0.55 - n * 0.75, foot + d * ln, foot + d * ln * 0.55 + n * 0.55]) + yy
            s.add(v, [[0, 1, 2], [0, 2, 3]], tint(GOLD, 0.86 + 0.07 * k), n=np.tile([0, -1.0, 0], (4, 1)))
    v = np.array([(-2.6, 0, 3.4), (2.6, 0, 3.4), (2.6, 0, -0.2), (0, 0, -4.4), (-2.6, 0, -0.2)])
    for k, c, o in ((1.0, GOLD, 1.0), (0.84, CRIMSON, 1.08)):
        s.add(v * k + np.array([0, y - o, top + 0.9]), [[0, 4, 1], [4, 2, 1], [4, 3, 2]], c, n=np.tile([0, -1.0, 0], (5, 1)))
    crest(s, np.eye(4), 0, y - 1.14, top + 1.1, 4.6)
    # Two drum towers hold the gate, not twins.
    drum(s, w, -(half + 6.2), y + 5.5, 7.8, 53, cone=0, slits=((40, 0), (20, -45), (32, -45)))
    drum(s, w, half + 6.2, y + 5.5, 7.8, 60, cone=27, slits=((40, 0), (49, 0), (20, 45), (32, 45)))
    for sg in (-1, 1):
        banner(s, turned(0, sg * (half + 6.2), y + 5.5 - 7.95), 0, 36.5, 4.6, 17)
    # The door for people, beside a gate for a dragon: two metres and a half high.
    dx = half + 7.4
    y -= 5.0
    box(s, dx - 2.4, dx + 2.4, y + 1.2, y + 9, -4, 4.6, STONE, 0.08)
    battlement(s, turned(0, dx, y + 1.2), 4.8, 4.8, out=0.3, deep=5, k=0.5)
    q = np.concatenate([[(dx - 0.75, 0)], pointed(dx, 0.75, 1.6, 1.1, 6), [(dx + 0.75, 0)]])
    v = np.concatenate([[(dx, y + 1.14, 1.2)], [(a_[0], y + 1.14, a_[1]) for a_ in q]])
    s.add(v, [[0, i, i + 1] for i in range(1, len(v) - 1)] + [[0, len(v) - 1, 1]], WOOD, n=np.tile([0, -1.0, 0], (len(v), 1)))
    moulding(s, dx, 0.75, 0, 1.6, 1.1, y + 1.2, 0.35, 0.3, PALE, 6)
    put("cd-gate", s)
    put("cd-gate-glass", w)


def ribs():
    s = Soup()
    for y, top in ((-20.0, 93.0), (2.0, 108.0), (23.0, 90.0)):
        rib(s, y, HW + 13.0, 30.0, top, 5.6, 5.2)
        horn(s, (0, y, top + 1.0), (0, 1), 10.5, 1.9, IVORY, bend=0.65)
        for sg in (-1, 1):
            horn(s, (sg * 16.5, y, top - 23.5), (sg * 0.55, 0.8), 7.5, 1.4, IVORY, bend=0.6)
        # A flying half arch ties each pier to the hall's wall.
        for sg in (-1, 1):
            a = np.linspace(0, math.pi / 2, 7)
            p = [(HW + 1.2 + 9.6 * math.sin(t), 25.5 - 8.5 * (1 - math.cos(t))) for t in a]
            for (xa, za), (xb, zb) in zip(p, p[1:]):
                for yy, k in ((y - 0.9, -1), (y + 0.9, 1)):
                    quad(s, (sg * xa, yy, za), (sg * xb, yy, zb), (sg * xb, yy, 27.4), (sg * xa, yy, 27.4), STONE, (0, k, 0))
                quad(s, (sg * xa, y - 0.9, za), (sg * xb, y - 0.9, zb), (sg * xb, y + 0.9, zb), (sg * xa, y + 0.9, za), tint(STONE, 0.8), (0, 0, -1))
            box(s, *sorted((sg * (HW + 1.2), sg * (HW + 10.8))), y - 1.1, y + 1.1, 27.3, 27.9, PALE, 0.06)
    put("cd-ribs", s)


def tower():
    """The keep behind the hall: a drum as broad as a house row, near its top the dragon's roost, open to the air, and a slim watchtower on its shoulder."""
    s, w = Soup(), Soup()
    x, y, r, top = 0.0, 45.0, 13.0, 84.0
    at = (x, y, 0)
    spin(s, [(r * 1.22, -6), (r * 1.08, 5), (r, 8), (r * 0.97, 56)], 32, STONE, at)
    for z in (22.0, 40.0, 55.0):
        spin(s, [(r * 0.98, z), (r + 0.7, z + 0.3), (r + 0.7, z + 1.0), (r * 0.97, z + 1.3)], 32, PALE, at)
    # The roost: a floor that hangs out, eight piers, pointed openings between them, dark inside and warm at its heart.
    spin(s, [(r, 52.5), (r + 4.2, 57), (r + 4.2, 58.6), (0.01, 58.6)], 32, PALE, at, smooth_=False)
    spin(s, [(r + 4.24, 57.4), (r + 4.36, 57.5), (r + 4.36, 58.0), (r + 4.24, 58.1)], 32, GOLD, at)
    spin(s, [(r * 0.5, 58.6), (r * 0.5, 78)], 16, (*srgb(0x5A4636), 0.0), at)
    spin(w, [(r * 0.52, 59.4), (r * 0.52, 64)], 16, WARM, at)
    for i in range(8):
        q = Soup()
        half = r * math.tan(math.pi / 8)
        wall(q, -half, half, 58.6, 80, -r, -r + 2.4, [(0, half - 1.35, 58.6, 68.5, 7.4)], STONE, n=7)
        moulding(q, 0, half - 1.35, 58.6, 68.5, 7.4, -r, 0.5, 0.35, GOLD if i % 2 == 0 else PALE, 7)
        s.merge(q, turned(i * 45, x, y))
        q = Soup()
        horn(q, (0, -r - 3.7, 58.4), (0, -1), 7.0, 1.2, IVORY, bend=0.4)
        s.merge(q, turned(i * 45 + 22.5, x, y))
    c = r * 1.2
    spin(s, [(r, 78.5), (c, top - 1), (c, top + 1.4), (c - 1.2, top + 1.4), (c - 1.2, top + 0.2), (0.01, top + 0.2)], 32, PALE, at, smooth_=False)
    spin(s, [(c + 0.03, top - 0.6), (c + 0.15, top - 0.5), (c + 0.15, top), (c + 0.03, top + 0.1)], 32, GOLD, at)
    for i in range(26):
        M = turned(360 * i / 26, x, y)
        brick(s, M, -1.05, 1.05, -c - 0.04, -c + 1.1, top + 1.4, top + 3.9, STONE)
        brick(s, M, -1.2, 1.2, -c - 0.18, -c + 1.25, top + 3.9, top + 4.3, PALE)
    # Four claws close over the crown.
    for i in range(4):
        q = Soup()
        horn(q, (0, -c + 1.4, top), (0, 1), 17, 1.9, IVORY, bend=0.32, n=8)
        s.merge(q, turned(45 + 90 * i, x, y))
    # The watchtower, highest of all.
    sx, sy = 3.5, y + 4.0
    spin(s, [(5.6, top), (4.9, top + 6), (4.6, 121)], 20, STONE, (sx, sy, 0))
    drum_top = 122.0
    spin(s, [(4.6, 118.5), (6.2, drum_top), (6.2, drum_top + 1.6), (0.01, drum_top + 1.6)], 20, PALE, (sx, sy, 0), smooth_=False)
    spin(w, [(3.2, drum_top + 1.6), (3.2, drum_top + 8)], 12, WARM, (sx, sy, 0))
    for i in range(10):
        a = (i + 0.5) * math.tau / 10
        spin(s, [(0.6, drum_top + 1.6), (0.42, drum_top + 2.6), (0.42, drum_top + 7.4), (0.7, drum_top + 8.4)], 8, PALE, (sx + math.cos(a) * 4.7, sy + math.sin(a) * 4.7, 0))
        brick(s, turned(36 * i, sx, sy), -0.6, 0.6, -6.2, -5.5, drum_top + 1.6, drum_top + 3.1, STONE)
    spin(s, [(5.2, drum_top + 8.2), (6.4, drum_top + 8.6), (6.4, drum_top + 9.4), (5.6, drum_top + 9.6)], 20, PALE, (sx, sy, 0))
    spin(s, [(6.3, drum_top + 9.3), (3.6, drum_top + 17), (0.14, drum_top + 37)], 14, GOLD, (sx, sy, 0), smooth_=False)
    spin(s, [(0.5, drum_top + 35.5), (0.2, drum_top + 37), (0.7, drum_top + 38.4), (0.001, drum_top + 45)], 10, GOLD, (sx, sy, 0))
    for z, deg, rr in ((12, 180, r), (30, 180, r), (46, 180, r), (30, 130, r), (30, 230, r)):
        q, g = Soup(), Soup()
        lancet(q, g, 0, 0, z, 0.9, 6.4, lights=1)
        M = turned(deg, x, y) @ turned(0, 0, -rr * 0.985)
        s.merge(q, M)
        w.merge(g, M)
    for z in (96, 108):
        for deg in (0, 90, 180, 270):
            q, g = Soup(), Soup()
            lancet(q, g, 0, 0, z, 0.5, 4.4, lights=1)
            M = turned(deg, sx, sy) @ turned(0, 0, -4.72)
            s.merge(q, M)
            w.merge(g, M)
    put("cd-tower", s)
    put("cd-tower-glass", w)


def landing():
    """The shelf a dragon sets down on: great slabs over a corbelled edge that hangs out from the hill."""
    s = Soup()
    x, y0, y1 = 16.2, Y0 - 24.0, Y0 + 1.0
    box(s, -x, x, y0, y1, -2.4, -0.25, PALE, 0.2)
    quad(s, (-x + 0.2, y0 + 0.2, 0.06), (x - 0.2, y0 + 0.2, 0.06), (x - 0.2, y1, 0.06), (-x + 0.2, y1, 0.06), FLOOR, (0, 0, 1))
    box(s, -x - 0.4, x + 0.4, y0 - 0.4, y0 + 0.9, -0.9, 0.3, PALE, 0.15)
    for sg in (-1, 1):
        box(s, sg * x - 0.9, sg * x + 0.4, y0 + 0.9, y1, -0.9, 0.3, PALE, 0.15)
        box(s, sg * (x + 0.2) - 0.3, sg * (x + 0.2) + 0.34, y0, y1, -1.5, -1.0, GOLD, 0.06)
    box(s, -x, x, y0 - 0.44, y0 + 0.2, -1.5, -1.0, GOLD, 0.06)
    box(s, -x + 1.6, x - 1.6, y0 + 2.2, y1, -30, -2.4, STONE, 0.2)
    for i in range(9):
        u = -x + 1.2 + i * (2 * x - 2.4) / 8
        for k, (o, z) in enumerate(((0.3, -3.4), (1.1, -4.6), (1.8, -6.0))):
            box(s, u - 0.7, u + 0.7, y0 + o, y0 + 3.4, z - 0.2, z + 1.15, PALE, 0.12)
        if i % 2 == 0:
            box(s, u - 1.1, u + 1.1, y0 + 0.9, y0 + 3, -30, -6.6, STONE, 0.15)
    put("cd-landing", s)


def rampart():
    """Eight metres of the bastion round the hill's top: a leaning wall on buttresses, a walk with a balustrade."""
    s = Soup()
    half = 4.35
    v = [(-half, -1.9, -15), (half, -1.9, -15), (half, -0.4, 0.2), (-half, -0.4, 0.2)]
    quad(s, *v, STONE, (0, -1, 0.1))
    box(s, -half, half, -0.7, 1.4, -0.6, 0.15, PALE, 0.1)
    box(s, -half, half, -0.55, 0.1, -1.25, -0.85, GOLD, 0.05)
    box(s, -0.95, 0.95, -3.0, 0.4, -15, -4.2, STONE, 0.12)
    quad(s, (-0.95, -3.0, -4.2), (0.95, -3.0, -4.2), (0.95, -0.4, -1.4), (-0.95, -0.4, -1.4), PALE, (0, -0.7, 0.7))
    for sg in (-1, 1):
        quad(s, (sg * 0.95, -3.0, -4.2), (sg * 0.95, -0.4, -4.2), (sg * 0.95, -0.4, -1.4), (sg * 0.95, -0.4, -1.4), STONE_S, (sg, 0, 0))
    for i in range(9):
        spin(s, [(0.2, 0.15), (0.11, 0.35), (0.22, 0.65), (0.1, 1.0), (0.17, 1.15)], 8, PALE, (-half + 0.55 + i * (2 * half - 1.1) / 8, -0.1, 0))
    box(s, -half, half, -0.38, 0.18, 1.15, 1.42, PALE, 0.06)
    box(s, -0.5, 0.5, -0.62, 0.42, 0.1, 1.75, PALE, 0.08)
    spin(s, [(0.3, 1.75), (0.5, 2.0), (0.42, 2.5), (0.12, 2.75), (0.001, 3.1)], 10, PALE, (0, -0.1, 0))
    put("cd-rampart", s)
    # Three metres of the wall beside the carriage road.
    s = Soup()
    box(s, -1.6, 1.6, -0.35, 0.35, -7, 0.95, STONE, 0.08)
    box(s, -1.62, 1.62, -0.48, 0.48, 0.95, 1.2, PALE, 0.06)
    put("cd-parapet", s)


def cypress():
    """Slim dark trees of the castle hill: tufts laid round a spindle, tips up."""
    for name, tall, wide, seed in (("cd-cypress-a", 9.0, 1.15, 1), ("cd-cypress-b", 6.6, 1.0, 2)):
        rnd = np.random.default_rng(seed)
        s = Soup()
        spin(s, [(0.2, -0.6), (0.14, 1.2)], 6, WOOD)
        prof = lambda t: wide * (math.sin(math.pi * min(1, t * 1.02 + 0.06) ** 0.72) * 0.86 + 0.05)
        spin(s, [(0.02, 0.6)] + [(prof(t) * 0.82, 0.7 + t * (tall - 0.9)) for t in np.linspace(0.02, 0.96, 8)] + [(0.001, tall - 0.2)], 9, (*srgb(0x2F5B33), 0.0))
        for i in range(120):
            t = rnd.random() ** 0.9
            a = i * 2.39996 + rnd.normal() * 0.2
            r = prof(t) * rnd.uniform(0.84, 1.02)
            z = 0.6 + t * (tall - 1.0)
            k = rnd.uniform(0.3, 0.52) * (1 - 0.35 * t)
            o, side = np.array([math.cos(a), math.sin(a), 0]), np.array([-math.sin(a), math.cos(a), 0])
            p = o * r + np.array([0, 0, z])
            c = np.array([shade(srgb([0x2C5630, 0x3B7040, 0x4C8549][rnd.integers(3)]), m) for m in (0.75, 0.9, 1.3, 0.9)])
            tri = np.array([p - o * 0.12 - np.array([0, 0, k * 0.5]), p + side * k * 0.42 + o * 0.03, p + o * 0.07 + np.array([0, 0, k * 1.5]), p - side * k * 0.42 + o * 0.03])
            n = o + np.array([0, 0, 0.35])
            s.add(tri, [[0, 1, 2], [0, 2, 3]], np.concatenate([c, np.zeros((4, 1))], 1), n=np.tile(n / np.linalg.norm(n), (4, 1)))
        put(name, s)


def shrubs():
    """What clothes the castle's hill: two low bushes, one with white blossom, laid leaf by leaf over a dark heart."""
    for name, wide, tall, count, seed, flower in (("cd-bush-a", 1.7, 1.35, 130, 5, None), ("cd-bush-b", 1.25, 0.95, 110, 6, srgb(0xF4EFE2))):
        rnd = np.random.default_rng(seed)
        s = Soup()
        lumps = [(0, 0, 1.0)] + [(math.cos(a) * 0.62, math.sin(a) * 0.62, rnd.uniform(0.55, 0.8)) for a in np.arange(5) * 1.257 + rnd.random()]
        for lx, ly, k in lumps:
            spin(s, [(0.02, -0.5), (0.5 * wide * k, -0.3), (0.52 * wide * k, 0.3 * tall * k), (0.34 * wide * k, 0.72 * tall * k), (0.001, 0.86 * tall * k)], 7, (*srgb(0x35602C), 0.0), (lx * wide, ly * wide, 0))
        for i in range(count):
            lx, ly, k = lumps[i % len(lumps)]
            a, up = rnd.uniform(0, math.tau), rnd.uniform(-0.05, 1.0)
            o = np.array([math.cos(a) * math.sqrt(1 - up * up), math.sin(a) * math.sqrt(1 - up * up), up])
            p = np.array([lx * wide, ly * wide, 0.12]) + o * np.array([0.56 * wide * k, 0.56 * wide * k, 0.86 * tall * k])
            side = np.cross(o, [0, 0, 1.0]) + rnd.normal(size=3) * 0.25
            side /= np.linalg.norm(side)
            tip = np.cross(side, o) + o * 0.45
            tip /= np.linalg.norm(tip)
            q = rnd.uniform(0.22, 0.38) * wide * 0.8
            white = flower is not None and up > 0.25 and rnd.random() < 0.3
            col = flower if white else srgb([0x3F6F2F, 0x56893A, 0x73A046][min(2, int(rnd.random() * 1.6 + up * 1.3))])
            if white:
                q *= 0.6
            tri = np.array([p - tip * q * 0.6, p + side * q * 0.55, p + tip * q, p - side * q * 0.55])
            c = np.array([shade(col, m) for m in (0.78, 0.95, 1.2, 0.95)])
            n = o + np.array([0, 0, 0.5])
            s.add(tri, [[0, 1, 2], [0, 2, 3]], np.concatenate([c, np.zeros((4, 1))], 1), n=np.tile(n / np.linalg.norm(n), (4, 1)))
        put(name, s)


def crags():
    """Pale rock breaking out of the slope: tall split blocks leaning on each other, faces flat, edges light."""
    for name, count, seed in (("cd-crag-a", 7, 11), ("cd-crag-b", 4, 12)):
        rnd = np.random.default_rng(seed)
        s = Soup()
        for i in range(count):
            x = (i - (count - 1) / 2) * 1.5 + rnd.normal() * 0.3
            tall = rnd.uniform(2.2, 4.6) * (1 - 0.3 * abs(x) / count)
            r = rnd.uniform(1.0, 1.6)
            m = 6
            at = np.sort(rnd.uniform(-0.3, 0.3, m) + np.arange(m) * math.tau / m)
            ring = lambda k, z, lean: np.stack([x + np.cos(at) * r * k + lean, -0.3 + np.sin(at) * r * k * 0.85 + rnd.normal() * 0.1, z + np.cos(at * 2 + i) * 0.22 * (z > 0)], 1)
            lean = rnd.normal() * 0.25
            rows = [ring(1.15, -4.0, 0), ring(1.05, tall * 0.45, lean * 0.4), ring(0.82, tall * 0.86, lean), ring(0.5, tall, lean * 1.2)]
            col = shade(srgb([0xCFC6B4, 0xBDB5A6, 0xDCD2BC][rnd.integers(3)]), 1.0)
            for lo, hi in zip(rows, rows[1:]):
                for j in range(m):
                    k = (j + 1) % m
                    o = np.array([math.cos(at[j] + 0.5), math.sin(at[j] + 0.5), 0.15])
                    quad(s, lo[j], lo[k], hi[k], hi[j], (*shade(col, rnd.uniform(0.86, 1.06)), 0.0), o)
            top = rows[-1]
            mid = top.mean(0) + np.array([0, 0, 0.12])
            for j in range(m):
                v = np.array([top[j], top[(j + 1) % m], mid])
                s.add(v, [[0, 1, 2]], (*shade(col, 1.12), 0.0), n=np.tile([0, 0, 1.0], (3, 1)))
        put(name, s)


def preview(path):
    import caldrath

    caldrath.preview(path)


def main():
    kit.fresh(kit.Mood())
    for make in (hall, front, ribs, tower, wings, turret, landing, rampart, city_walls, cypress, shrubs, crags):
        make()
    # caldrath_statues.py builds on this file: it must find this very module.
    sys.modules["caldrath_castle"] = sys.modules[__name__]
    import caldrath_academy
    import caldrath_stadium
    import caldrath_stair
    import caldrath_statues

    caldrath_statues.make()
    caldrath_academy.make()
    caldrath_stadium.make()
    caldrath_stair.make()
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(filepath=ARGS[0], export_format="GLB", use_selection=True, export_yup=True, export_normals=True, export_texcoords=False, export_materials="NONE", export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_animations=False, export_extras=True, export_lights=False)
    print("castle", hb.total, "triangles")


if __name__ == "__main__":
    main()
