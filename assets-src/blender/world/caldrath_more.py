"""Three more houses of Caldrath (#265): blender -b -P caldrath_more.py -- <raw.glb> [preview.png]

The smith's house, the noble house behind its garden wall and the village house, after the approved sheet. Conventions
and helpers are caldrath.py's: fronts face -y, the street at z = 0, the house's middle at x = y = 0. The coals of the
forge go with the panes (`*-glass`), so they glow.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import numpy as np
from mathutils import Vector

import caldrath as cd
import caldrath_bloom as bloom
from caldrath import IRON, LEAD, PINK, PLASTER, POT, QUOIN, RED, SILL, SLATE, STONE, TIMBER, TIMBER_L, WARM, WHITE, bar, box, put, quad, shade, spin, srgb, stick, timber, turned
from kit import Soup

ARGS = cd.ARGS
DARK_STONE = (*srgb(0x8E7F6C), 0.0)
SOOT = (*srgb(0x3A302C), 0.0)
COAL = (*srgb(0xF0701C), 0.0)
COAL_HOT = (*srgb(0xFFB43C), 0.0)
STEEL = (*srgb(0x55565F), 0.0)
GILT = (*srgb(0xE9B955), 0.0)
SOIL = (*srgb(0x6A4A33), 0.0)
LEAF = (*srgb(0x4F8236), 0.0)
LEAF_D = (*srgb(0x35602C), 0.0)
LOG = (*srgb(0x8A5C39), 0.0)
LOG_END = (*srgb(0xD3A770), 0.0)


def both(s, w, q, g, m):
    s.merge(q, m)
    w.merge(g, m)


def gable_at(s, w, deg, x, y, half, z0, rise, window=True, seed=0):
    """A framed gable looking `deg` round from the street, its foot's middle at (x, y)."""
    q, g = Soup(), Soup()
    cd.gable(q, g, half, z0, rise - 0.1, 0, window=window, seed=seed)
    both(s, w, q, g, turned(deg, x, y))


def along_y(s, y0, y1, half, z, rise, cx=0.0, **kw):
    """A roof whose ridge runs from the street back."""
    r = Soup()
    cd.roof(r, y0, y1, half, z, rise, **kw)
    s.merge(r, turned(90, cx, 0))


def cushion(s, x, y, z, r, col, tall=1.0, sides=6):
    spin(s, [(0.01, -0.3 * r * tall), (r, 0.25 * r * tall), (0.65 * r, 0.82 * r * tall), (0.01, r * tall)], sides, col, (x, y, z))


def window_at(s, w, deg, x, y, z, wide, tall, **kw):
    q, g = Soup(), Soup()
    cd.pane(q, g, 0, 0, z, wide, tall, **kw)
    both(s, w, q, g, turned(deg, x, y))


# ---------------------------------------------------------------- the smith


def anvil(s, x, y):
    spin(s, [(0.34, 0), (0.3, 0.5), (0.001, 0.5)], 10, TIMBER, (x, y, 0.08), smooth_=False)
    z = 0.58
    box(s, x - 0.28, x + 0.28, y - 0.18, y + 0.18, z, z + 0.1, STEEL, 0.02)
    box(s, x - 0.14, x + 0.14, y - 0.11, y + 0.11, z + 0.09, z + 0.27, STEEL, 0.02)
    box(s, x - 0.3, x + 0.42, y - 0.17, y + 0.17, z + 0.26, z + 0.44, STEEL, 0.03)
    horn = Soup()
    spin(horn, [(0.13, 0), (0.09, 0.22), (0.001, 0.46)], 8, STEEL)
    m = np.array([[0, 0, -1, x - 0.28], [0, 1, 0, y], [1, 0, 0, z + 0.34], [0, 0, 0, 1.0]])
    s.merge(horn, m)


def forge(s, w, x, back):
    """The hearth against the back wall, coals in its bed, a hood up into the ceiling."""
    y0 = back - 1.15
    box(s, x - 0.85, x + 0.85, y0, back + 0.05, 0.06, 0.82, DARK_STONE, 0.07)
    for a, b, c, d in ((-0.85, 0.85, 0.0, 0.2), (-0.85, -0.65, 0.2, 1.15), (0.65, 0.85, 0.2, 1.15)):
        box(s, x + a, x + b, y0 + c, y0 + d, 0.8, 0.98, QUOIN, 0.04)
    for sx in (-1, 1):
        box(s, x + sx * 0.6, x + sx * 0.85, back - 0.3, back + 0.05, 0.97, 1.9, DARK_STONE, 0.04)
    box(s, x - 0.6, x + 0.6, back - 0.09, back + 0.02, 0.8, 1.85, SOOT, 0.01)
    rnd = np.random.default_rng(4)
    for i in range(22):
        px, py = x + rnd.uniform(-0.55, 0.55), y0 + rnd.uniform(0.25, 0.85)
        cushion(w, px, py, 0.84, rnd.uniform(0.07, 0.13), COAL_HOT if i % 3 == 0 else COAL, 0.9, 5)
    for i, (dx, h) in enumerate(((-0.2, 0.55), (0.04, 0.8), (0.26, 0.45))):
        spin(w, [(0.001, 0), (0.12, 0.14), (0.05, h * 0.6), (0.001, h)], 5, COAL_HOT if i == 1 else COAL, (x + dx, back - 0.35, 0.86), smooth_=False)
    spin(s, [(1.22, 1.85), (1.24, 2.02), (0.55, 2.95), (0.5, 3.1)], 4, DARK_STONE, (x, back - 0.55, 0), smooth_=False, turn=math.pi / 4)
    box(s, x - 0.92, x + 0.92, back - 1.45, back + 0.03, 1.8, 1.95, TIMBER, 0.03)


def wheel(s, x, y, z, r, lean, turn=0.0):
    t = Soup()
    n = 14
    a = [i * math.tau / n for i in range(n + 1)]
    for rr, k, col in ((r, 0.11, TIMBER_L), (r + 0.055, 0.045, IRON)):
        for p, q in zip(a, a[1:]):
            stick(t, (rr * math.cos(p), 0, rr * math.sin(p)), (rr * math.cos(q), 0, rr * math.sin(q)), 0.09, k, col)
    for i in range(8):
        p = i * math.tau / 8
        stick(t, (0, 0, 0), (r * math.cos(p), 0, r * math.sin(p)), 0.06, 0.06, TIMBER)
    stick(t, (0, -0.1, 0), (0, 0.08, 0), 0.22, 0.22, TIMBER_L)
    c, q = math.cos(lean), math.sin(lean)
    tip = np.array([[1, 0, 0, 0], [0, c, -q, 0], [0, q, c, 0], [0, 0, 0, 1.0]])
    s.merge(t, turned(turn, x, y, z) @ tip)


def smith_sign(s, x, y, z):
    """A swallow-tailed board on an iron arm, an anvil on both faces."""
    timber(s, (x, y, z), (x, y - 1.15, z), 0.07, IRON)
    stick(s, (x, y, z - 0.5), (x, y - 0.7, z), 0.05, 0.05, IRON)
    v = np.array([(x, y - 0.3, z - 0.08), (x, y - 1.1, z - 0.08), (x, y - 1.1, z - 1.3), (x, y - 0.7, z - 1.04), (x, y - 0.3, z - 1.3)])
    for sg in (-1, 1):
        s.add(v + np.array([sg * 0.02, 0, 0]), [[0, 1, 3], [1, 2, 3], [0, 3, 4]], cd.AWNING, n=np.tile([float(sg), 0, 0], (5, 1)))
        a, b = x + sg * 0.025, x + sg * 0.055
        for y0, y1, z0, z1 in ((-0.98, -0.46, -0.5, -0.36), (-0.82, -0.62, -0.68, -0.5), (-0.92, -0.52, -0.8, -0.68), (-0.46, -0.36, -0.47, -0.4)):
            box(s, a, b, y + y0, y + y1, z + z0, z + z1, GILT, 0.008)


def craft():
    s, w = Soup(), Soup()
    x0, x1, d = -4.4, 3.4, 4.25
    cx, half = (x0 + x1) / 2, (x1 - x0) / 2
    h1, z1, rise = 3.15, 4.15, 4.5
    back = -d + 3.1
    box(s, x0 - 0.12, x1 + 0.12, -d - 0.12, d + 0.12, -6, 0.08, STONE, 0.07)
    # The stone storey round its one deep bay: two piers, the house behind.
    box(s, x0, x1, back, d, 0.06, h1, STONE, 0.04)
    pl, pr = x0 + 1.0, x1 - 0.85
    box(s, x0, pl, -d, back, 0.06, h1, STONE, 0.05)
    box(s, pr, x1, -d, back, 0.06, h1, STONE, 0.05)
    for x, sx in ((x0, -1), (x1, 1)):
        for y, sy in ((-d, -1), (d, 1)):
            cd.quoins(s, x, y, 0.1, h1 - 0.02, sx, sy)
    box(s, pl - 0.02, pr + 0.02, back - 0.04, back + 0.01, 0.07, h1, (*srgb(0x9A7C5C), 0.0), 0.005)
    box(s, pl + 0.01, pr - 0.01, -d, back - 0.05, 0.05, 0.095, DARK_STONE, 0.005)
    # Ceiling and the low framed wall over it.
    box(s, x0 + 0.02, x1 - 0.02, -d + 0.04, d - 0.02, h1, z1, PLASTER, 0.02)
    for x in np.arange(pl + 0.6, pr - 0.3, 0.85):
        timber(s, (x, -d + 0.1, h1 - 0.08), (x, back, h1 - 0.08), 0.16)
    # The great lintel, its posts and braces.
    box(s, x0 - 0.06, x1 + 0.06, -d - 0.14, -d + 0.3, h1 - 0.14, h1 + 0.3, TIMBER, 0.05)
    for x, sg in ((pl + 0.14, 1), (pr - 0.14, -1)):
        timber(s, (x, -d + 0.08, 0.08), (x, -d + 0.08, h1 - 0.1), 0.28)
        timber(s, (x + sg * 0.05, -d + 0.04, h1 - 1.15), (x + sg * 1.05, -d + 0.04, h1 - 0.12), 0.22, TIMBER_L)
        box(s, x - 0.22, x + 0.22, -d - 0.14, -d + 0.28, 0.07, 0.3, QUOIN, 0.04)
    # Upper walls and both gables.
    for deg, ox, oy, long in ((0, cx, -d + 0.04, 2 * half), (180, cx, d - 0.02, 2 * half), (90, x1 - 0.02, 0, 2 * d), (-90, x0 + 0.02, 0, 2 * d)):
        q = Soup()
        cd.framed(q, long, h1 + 0.02, z1, [-long * 0.25, 0, long * 0.25])
        s.merge(q, turned(deg, ox, oy))
    gable_at(s, w, 0, cx, -d + 0.04, half, z1, rise, seed=3)
    gable_at(s, w, 180, cx, d - 0.02, half, z1, rise, seed=4)
    along_y(s, -d, d, half, z1, rise, cx=cx)
    for deg, x, y in ((-90, x0, 0.9), (-90, x0, -2.2), (180, -2.4, d), (180, 1.2, d), (90, x1, 2.0)):
        window_at(s, w, deg, x, y, 1.05, 0.9, 1.15, bars=(1, 1), stone=True)
    # The chimney up the outside wall.
    cy = -d + 1.6
    box(s, x1 - 0.06, x1 + 1.3, cy - 0.95, cy + 0.95, -3, 0.45, STONE, 0.07)
    box(s, x1 - 0.05, x1 + 1.2, cy - 0.85, cy + 0.85, 0.4, 2.9, STONE, 0.06)
    box(s, x1 - 0.05, x1 + 1.26, cy - 0.91, cy + 0.91, 2.86, 3.06, QUOIN, 0.04)
    spin(s, [(1.15, 3.04), (0.9, 3.75)], 4, STONE, (x1 + 0.52, cy, 0), smooth_=False, turn=math.pi / 4)
    top = z1 + rise + 1.2
    cd.chimney(s, x1 + 0.56, cy, 3.5, top, 1.15, 1.25)
    for z in (5.2, 7.0):
        box(s, x1 - 0.06, x1 + 1.19, cy - 0.69, cy + 0.69, z, z + 0.14, QUOIN, 0.03)
    # Inside.
    back_face = back - 0.04
    forge(s, w, pl + 1.15, back_face)
    anvil(s, 0.0, -d + 0.75)
    bx0, bx1 = pr - 2.0, pr - 0.12
    box(s, bx0, bx1, back_face - 0.75, back_face + 0.02, 0.82, 0.94, TIMBER_L, 0.02)
    box(s, bx0 + 0.08, bx1 - 0.08, back_face - 0.6, back_face - 0.05, 0.3, 0.36, TIMBER, 0.01)
    for x in (bx0 + 0.1, bx1 - 0.1):
        for y in (back_face - 0.65, back_face - 0.1):
            bar(s, x - 0.05, x + 0.05, y - 0.05, y + 0.05, 0.07, 0.84, TIMBER)
    box(s, bx0 + 0.2, bx0 + 0.55, back_face - 0.55, back_face - 0.3, 0.93, 1.08, STEEL, 0.02)
    spin(s, [(0.12, 0), (0.16, 0.24), (0.001, 0.24)], 9, POT, (bx1 - 0.35, back_face - 0.4, 0.93))
    for z in (2.15, 2.75):
        box(s, -0.55, pr - 0.15, back_face - 0.07, back_face + 0.01, z, z + 0.09, TIMBER, 0.01)
    y = back_face - 0.1
    for i, x in enumerate(np.linspace(-0.35, pr - 0.35, 8)):
        z = 2.18
        ln = (0.55, 0.75, 0.45, 0.68)[i % 4]
        if i % 3 == 2:  # tongs
            for sx in (-1, 1):
                stick(s, (x + sx * 0.02, y, z), (x + sx * 0.11, y, z - ln), 0.04, 0.04, IRON)
        else:
            stick(s, (x, y, z), (x, y, z - ln), 0.05, 0.05, TIMBER_L)
            box(s, x - 0.13, x + 0.13, y - 0.05, y + 0.05, z - ln - 0.09, z - ln + 0.04, STEEL, 0.01)
    for x in (-0.1, 0.7, 1.45):
        wheel(s, x, back_face - 0.08, 2.5, 0.16, 0.0) if x > 1 else box(s, x - 0.25, x + 0.25, y - 0.04, y + 0.04, 2.45, 2.56, STEEL, 0.01)
    # Out in the street.
    smith_sign(s, x0 + 0.3, -d, h1 + 0.95)
    wheel(s, x1 + 0.45, cy - 1.22, 0.74, 0.66, -0.2)
    cd.barrel(s, x0 + 0.35, -d - 0.5)
    cd.barrel(s, pr + 0.4, -d - 0.45, 0.9)
    cd.pot(s, x0 - 0.35, -d - 0.35, 0.8, 11, RED)
    cd.pot(s, x1 + 1.05, cy - 1.3, 0.75, 12, WHITE)
    cd.ivy(s, x0 + 0.45, -d - 0.06, 0, 0.55, 3.0, 61)
    put("cd-craft", s)
    bloom.put("cd-craft-bloom", put, s)
    put("cd-craft-glass", w)


# ---------------------------------------------------------------- the noble house


def urn(s, x, y, z):
    spin(s, [(0.14, 0), (0.07, 0.1), (0.24, 0.3), (0.27, 0.45), (0.17, 0.5), (0.2, 0.56), (0.001, 0.74)], 8, QUOIN, (x, y, z))


def pillar(s, x, y, tall):
    bar(s, x - 0.34, x + 0.34, y - 0.34, y + 0.34, -3, 0.35, STONE)
    box(s, x - 0.28, x + 0.28, y - 0.28, y + 0.28, 0.3, tall, STONE, 0.04)
    box(s, x - 0.37, x + 0.37, y - 0.37, y + 0.37, tall, tall + 0.16, QUOIN, 0.04)
    urn(s, x, y, tall + 0.15)


def wall(s, a, b, tall=1.35):
    """A low garden wall between two points that share x or y."""
    (xa, ya), (xb, yb) = a, b
    for t, z0, z1, col in ((0.2, -3, tall, STONE), (0.26, tall - 0.02, tall + 0.14, QUOIN)):
        (bar if z0 < 0 else box)(s, min(xa, xb) - (t if xa == xb else 0), max(xa, xb) + (t if xa == xb else 0), min(ya, yb) - (t if ya == yb else 0), max(ya, yb) + (t if ya == yb else 0), z0, z1, col)


def cypress(s, x, y, tall, seed):
    r = tall * 0.115
    spin(s, [(0.09, 0), (0.09, 0.5)], 6, TIMBER, (x, y, 0))
    prof = [(0.01, 0.3), (0.7 * r, 0.14 * tall), (r, 0.32 * tall), (0.9 * r, 0.55 * tall), (0.6 * r, 0.77 * tall), (0.01, tall)]
    spin(s, prof, 9, LEAF_D, (x, y, 0), turn=seed)
    rnd = np.random.default_rng(seed)
    for i in range(22):
        k = rnd.uniform(0.1, 0.85)
        rr = np.interp(k * tall, [p[1] for p in prof], [p[0] for p in prof])
        a = rnd.uniform(0, math.tau)
        p = np.array([x + math.cos(a) * rr, y + math.sin(a) * rr, k * tall])
        cd.hb.houses.leaf(s, p, (math.cos(a), math.sin(a), 1.4), rnd.uniform(0.14, 0.22), (*srgb(0x46742F), 0.0), rnd.uniform(0, 6))


def hydrangea(s, x, y, z, r, seed):
    """A round bush to the ground with white heads standing on it."""
    rnd = np.random.default_rng(seed)
    cushion(s, x, y, 0.0, r * 1.05, LEAF, z / r, 7)
    cushion(s, x, y, z - 0.35, r, LEAF, 1.0, 7)
    for i in range(64):
        # Leaves all over it, white heads of three blossoms where the sky sees it.
        a, e = i * 2.39996, math.asin(0.05 + 0.93 * ((i * 0.618) % 1))
        o = np.array([math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e)])
        p = np.array([x, y, z - 0.3]) + o * [r * 1.02, r * 1.02, r * 0.85]
        if i % 5 == 0:
            for _ in range(3):
                bloom.spray(s, p + o * 0.06 + rnd.normal(size=3) * 0.045, o + [0, 0, 0.4], rnd.uniform(0.11, 0.15), (*shade(WHITE, rnd.uniform(0.82, 1.0)), 0.06))
        else:
            bloom.spray(s, p - [0, 0, 0.35 * (i % 4 == 1)], o + [0, 0, 0.3], rnd.uniform(0.17, 0.25), (*srgb(bloom.GREENS[i % 3]), 0.04), bloom.LEAF)


def tower(s, w, x, y, r, tall):
    """The round stair tower, twelve-sided, under a tall slate cone."""
    turn = math.pi / 12
    ring = lambda prof, col: spin(s, prof, 12, col, (x, y, 0), smooth_=False, turn=turn)
    ring([(r + 0.15, -3), (r + 0.15, 0.45), (r, 0.55), (r, tall)], STONE)
    for z, o in ((3.55, 0.12), (6.75, 0.12), (tall - 0.3, 0.24)):
        ring([(r, z - 0.06), (r + o, z), (r + o, z + 0.2), (r, z + 0.26)], QUOIN)
    ap = r * math.cos(math.pi / 12)
    for deg, z, h in ((-30, 1.3, 1.0), (30, 2.3, 1.0), (0, 4.4, 1.2), (60, 5.2, 1.2), (-30, 7.7, 1.45), (30, 7.7, 1.45), (90, 7.7, 1.45)):
        a = math.radians(deg)
        q, g = Soup(), Soup()
        cd.pane(q, g, 0, 0, z, 0.4, h, (0, 1), stone=True)
        both(s, w, q, g, turned(deg, x + math.sin(a) * ap, y - math.cos(a) * ap))
    spin(s, [(r + 0.5, tall - 0.12), (r + 0.02, tall + 0.55), (0.6 * r, tall + 1.9), (0.02, tall + 4.0)], 12, SLATE, (x, y, 0), smooth_=False, turn=turn)
    ring([(r + 0.5, tall - 0.12), (r, tall - 0.14)], TIMBER)
    spin(s, [(0.16, 0), (0.07, 0.18), (0.14, 0.32), (0.05, 0.5), (0.11, 0.68), (0.001, 1.6)], 8, LEAD, (x, y, tall + 3.85))


def balcony(s, x0, x1, y0, y1, z):
    box(s, x0, x1, y0, y1, z - 0.22, z, SILL, 0.05)
    for x in (x0 + 0.28, x1 - 0.28):
        box(s, x - 0.14, x + 0.14, y0 + 0.35, y1, z - 0.5, z - 0.2, QUOIN, 0.05)
        box(s, x - 0.13, x + 0.13, y0 + 0.75, y1, z - 0.82, z - 0.48, QUOIN, 0.05)
    n = 7
    for i in range(n):
        x = x0 + 0.3 + (x1 - x0 - 0.6) * i / (n - 1)
        spin(s, [(0.09, 0), (0.05, 0.1), (0.1, 0.3), (0.05, 0.56), (0.08, 0.66)], 7, QUOIN, (x, y0 + 0.14, z))
    box(s, x0, x1, y0 + 0.01, y0 + 0.27, z + 0.65, z + 0.8, SILL, 0.04)
    for x in (x0 + 0.11, x1 - 0.11):
        box(s, x - 0.12, x + 0.12, y0 + 0.02, y0 + 0.26, z, z + 0.67, QUOIN, 0.03)
        stick(s, (x, y0 + 0.2, z + 0.73), (x, y1, z + 0.73), 0.16, 0.12, SILL)


def noble():
    s, w = Soup(), Soup()
    x0, x1, y0, y1 = -6.5, 6.0, -4.6, 5.0
    cx, cy, wide, deep = (x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0
    half = deep / 2
    h1, z1, rise, jet = 3.6, 6.8, 4.6, 0.25
    cd.base(s, x0, x1, y0 + jet, y1, h1)
    q, g = Soup(), Soup()
    cd.sides(q, g, wide, deep, h1, z1, jet, 5)
    cd.framed(q, wide, h1, z1, [-5.0, -2.0, -1.35, 0.45, 1.1, 4.6], (-0.45,), y=-half)
    both(s, w, q, g, turned(0, cx, cy))
    for deg, x in ((-90, x0), (90, x1)):
        gable_at(s, w, deg, x, cy, half, z1, rise, seed=7)
    cd.roof(s, x0, x1, half, z1, rise, cy=cy)
    # Two cross gables stand out to the street, stone below and framed above.
    f = y0 - 0.9
    for i, bx in enumerate((-4.0, 2.6)):
        hw = 1.9
        # (Only the front corners show: the back ones are inside the house.)
        box(s, bx - hw - 0.12, bx + hw + 0.12, f + jet - 0.12, y0 + 0.4, -3, 0.45, STONE, 0.07)
        box(s, bx - hw, bx + hw, f + jet, y0 + 0.4, 0.4, h1, STONE, 0.04)
        for sx in (-1, 1):
            cd.quoins(s, bx + sx * hw, f + jet, 0.45, h1 - 0.02, sx, -1)
        box(s, bx - hw, bx + hw, f, y0 + 0.3, h1, z1, PLASTER, 0.03)
        for k in range(4):
            x = bx - hw + 0.25 + (2 * hw - 0.5) * k / 3
            timber(s, (x, f + jet + 0.05, h1 - 0.6), (x, f + 0.12, h1 - 0.12), 0.17, TIMBER_L)
        q = Soup()
        cd.framed(q, 2 * hw, h1, z1, [-1.0, 1.0], (0.0,))
        s.merge(q, turned(0, bx, f))
        for deg, x in ((-90, bx - hw), (90, bx + hw)):
            q = Soup()
            cd.framed(q, 0.9, h1, z1, [], braces=False)
            s.merge(q, turned(deg, x, f + 0.45))
        cd.pane(s, w, bx, f, h1 + 0.75, 1.3, 1.6, (1, 2), flowers=RED if i == 0 else None, seed=40 + i)
        cd.pane(s, w, bx, f + jet, 1.0, 1.25, 1.65, (1, 2), stone=True, flowers=WHITE if i else PINK, seed=44 + i)
        gable_at(s, w, 0, bx, f, hw, z1, 2.9, seed=i)
        r = Soup()
        cd.roof(r, 0, 3.7, hw, z1, 2.9, eave=0.34, verge=0.34, finial=(True, False))
        s.merge(r, turned(90, bx, f))
    # The door and the balcony over it.
    dx = -0.7
    cd.door(s, w, dx, y0 + jet, 1.5, 2.55)
    for sx in (-1, 1):
        cd.lantern(s, w, dx + sx * 1.15, y0 + jet, 1.9)
    balcony(s, -2.1, 0.7, y0 - 1.15, y0 + jet, h1 + 0.12)
    cd.pane(s, w, dx + 0.25, y0, h1 + 0.14, 1.1, 2.2, (1, 3), sill=False)
    for i, x in enumerate((-3.6, 2.6)):
        window_at(s, w, 180, x, y1, 1.0, 1.0, 1.5, stone=True, seed=i)
    for x, y in ((x0, -1.6), (x1, 2.2)):
        window_at(s, w, -90 if x < 0 else 90, x, y, 1.0, 1.0, 1.5, stone=True)
    tower(s, w, 6.25, -4.3, 1.55, 10.0)
    cd.chimney(s, -5.0, 1.6, z1 + 1.0, z1 + rise + 1.4, 1.1, 0.85)
    cd.chimney(s, 3.9, 1.8, z1 + 1.0, z1 + rise + 1.0, 0.9, 0.8)
    cd.ivy(s, x0 + 0.1, f + jet - 0.06, 0, 0.4, 2.8, 77)
    # The garden.
    front = -10.6
    for a, b in ((-8.0, -4.8), (-4.8, -1.75), (0.35, 3.4), (3.4, 8.0)):
        wall(s, (a, front), (b, front))
    for x in (-8.0, 8.0):
        wall(s, (x, front), (x, y0))
        pillar(s, x, y0, 1.7)
    for x, tall in ((-8.0, 1.75), (-4.8, 1.75), (-1.75, 2.2), (0.35, 2.2), (3.4, 1.75), (8.0, 1.75)):
        pillar(s, x, front, tall)
    # The gate stands open inward.
    for hinge, sg in ((-1.45, 1), (0.05, -1)):
        q = Soup()
        for k in range(6):
            x = 0.06 + k * 0.13
            top = 1.55 + 0.35 * math.sin(k / 5 * math.pi / 2)
            stick(q, (x, 0, 0.12), (x, 0, top), 0.035, 0.035, IRON)
            spin(q, [(0.04, 0), (0.001, 0.13)], 4, IRON, (x, 0, top), smooth_=False)
        for z in (0.2, 1.05, 1.45):
            stick(q, (0, 0, z), (0.73, 0, z), 0.04, 0.05, IRON)
        s.merge(q, turned(78 if sg > 0 else 102, hinge, front))
    box(s, dx - 0.95, dx + 0.95, front - 0.4, y0 + jet - 0.75, -0.3, 0.05, SILL, 0.02)
    for i, (x, y) in enumerate(((-6.9, -9.6), (-5.7, -9.75), (-3.4, -9.7), (-2.4, -9.6), (2.0, -9.7), (5.4, -9.7), (6.7, -9.6))):
        hydrangea(s, x, y, 1.45 + 0.12 * (i % 3), 0.62, 200 + i)
    for i, (x, y, tall) in enumerate(((-7.25, -5.9, 5.8), (-7.3, -8.2, 4.2), (7.3, -8.6, 4.4), (7.35, -6.6, 3.6))):
        cypress(s, x, y, tall, 30 + i)
    put("cd-noble", s)
    bloom.put("cd-noble-bloom", put, s)
    put("cd-noble-glass", w)


# ---------------------------------------------------------------- the village house


def logs(s, x0, x1, y0, y1, z):
    """Split logs stacked, their ends to the street."""
    rnd = np.random.default_rng(12)
    r = 0.155
    to_y = np.array([[1, 0, 0, 0], [0, 0, 1, y0], [0, -1, 0, 0], [0, 0, 0, 1.0]])
    for row in range(5):
        x = x0 + r + (row % 2) * r
        while x < x1 - r * 0.8:
            k = r * rnd.uniform(0.86, 1.04)
            t = Soup()
            end = rnd.uniform(-0.07, 0.07)
            spin(t, [(k, end), (k, y1 - y0)], 6, LOG, smooth_=False)
            spin(t, [(0.001, end - 0.012), (k, end)], 6, LOG_END, smooth_=False)
            m = to_y.copy()
            m[0, 3], m[2, 3] = x, z + r + row * r * 1.75
            s.merge(t, m)
            x += 2 * r


def fence(s, a, b, seed):
    a, b = np.array([*a, 0.0]), np.array([*b, 0.0])
    ln = np.linalg.norm(b - a)
    n = max(1, round(ln / 0.95))
    rnd = np.random.default_rng(seed)
    for i in range(n + 1):
        p = a + (b - a) * i / n
        stick(s, p + (0, 0, -0.5), p + (0, 0, 0.92 + rnd.uniform(-0.03, 0.04)), 0.12, 0.12, TIMBER_L)
    for z in (0.4, 0.72):
        stick(s, a + (0, 0, z), b + (0, 0, z), 0.06, 0.09, TIMBER)


def bed(s, x0, x1, y0, y1, kind, seed):
    rnd = np.random.default_rng(seed)
    box(s, x0, x1, y0, y1, -0.2, 0.14, SOIL, 0.05)
    for x in np.arange(x0 + 0.27, x1 - 0.1, 0.57):
        for y in np.arange(y0 + 0.24, y1 - 0.1, 0.48):
            px, py = x + rnd.uniform(-0.05, 0.05), y + rnd.uniform(-0.05, 0.05)
            if kind == "stake":
                stick(s, (px, py, 0.1), (px, py, 1.15), 0.04, 0.04, TIMBER_L)
                for k in range(2):
                    cushion(s, px, py, 0.25 + k * 0.38, 0.16 - k * 0.03, LEAF_D if k % 2 else LEAF, 2.0, 5)
                for _ in range(1 + int(px * 7) % 2):
                    a = rnd.uniform(-math.pi, 0)
                    cushion(s, px + math.cos(a) * 0.14, py + math.sin(a) * 0.14, rnd.uniform(0.3, 0.8), 0.06, (*RED, 0.0), 1.2, 4)
            else:
                cushion(s, px, py, 0.14, rnd.uniform(0.17, 0.22), (*shade(LEAF[:3], rnd.uniform(0.9, 1.35)), 0.0), 0.9, 4)


def village():
    s, w = Soup(), Soup()
    x0, x1, d = -4.5, 2.6, 3.5
    cx, wide = (x0 + x1) / 2, x1 - x0
    h1, z1, rise = 2.65, 3.4, 4.3
    cd.base(s, x0, x1, -d, d, h1)
    box(s, x0, x1, -d, d, h1, z1, PLASTER, 0.03)
    for deg, ox, oy, long in ((0, cx, -d, wide), (180, cx, d, wide), (90, x1, 0, 2 * d), (-90, x0, 0, 2 * d)):
        q = Soup()
        cd.framed(q, long, h1, z1, [-long * 0.25, 0, long * 0.25], braces=True)
        s.merge(q, turned(deg, ox, oy))
    for deg, x in ((-90, x0), (90, x1)):
        gable_at(s, w, deg, x, 0, d, z1, rise, seed=9)
    cd.roof(s, x0, x1, d, z1, rise)
    cd.dormer(s, w, 0.45, -d - 0.02, z1 - 0.1, 1.2, 1.55, 1.7, d * 0.95, seed=8, flowers=RED)
    # A small light in the slates.
    zr = lambda dist: z1 + rise * 0.15 + (0.85 * d - dist) * (rise * 0.85) / (0.85 * d)
    for a, b, o, col in ((2.35, 1.75, 0.07, LEAD), (2.27, 1.83, 0.09, WARM)):
        e = 0.0 if o > 0.08 else 0.08
        p = [(-3.0 - e, -a, zr(a) + o), (-2.4 + e, -a, zr(a) + o), (-2.4 + e, -b, zr(b) + o), (-3.0 - e, -b, zr(b) + o)]
        quad(w if o > 0.08 else s, *p, col, (0, -1, 1))
    cd.door(s, w, -2.3, -d, 1.1, 2.15)
    cd.lantern(s, w, -3.35, -d, 1.55)
    cd.pane(s, w, -0.55, -d, 0.95, 0.85, 1.05, (1, 1), stone=True, flowers=RED, seed=50)
    cd.pane(s, w, 1.35, -d, 0.95, 0.85, 1.05, (0, 1), stone=True)
    for deg, x, y in ((-90, x0, -1.1), (-90, x0, 1.5), (180, -1.0, d)):
        window_at(s, w, deg, x, y, 0.95, 0.85, 1.05, bars=(1, 1), stone=True)
    cd.chimney(s, 1.55, 0.7, z1 + 1.5, z1 + rise + 0.9, 0.85, 0.75)
    # The lean-to and its wood.
    sx, za, zb = 4.55, 3.02, 2.2
    ya, yb = -d + 0.15, d - 0.5
    n = np.array([za - zb, 0, sx - x1])
    n = n / np.linalg.norm(n)
    quad(s, (x1, ya, za), (sx + 0.25, ya, zb - 0.1), (sx + 0.25, yb, zb - 0.1), (x1, yb, za), SLATE, n)
    quad(s, (x1, ya, za - 0.12), (sx + 0.25, ya, zb - 0.22), (sx + 0.25, yb, zb - 0.22), (x1, yb, za - 0.12), TIMBER, -n)
    quad(s, (sx + 0.25, ya, zb - 0.1), (sx + 0.25, yb, zb - 0.1), (sx + 0.25, yb, zb - 0.22), (sx + 0.25, ya, zb - 0.22), TIMBER_L, (1, 0, 0))
    for y, sg in ((ya, -1), (yb, 1)):
        quad(s, (x1, y, za), (sx + 0.25, y, zb - 0.1), (sx + 0.25, y, zb - 0.22), (x1, y, za - 0.12), TIMBER_L, (0, sg, 0))
    for y in (ya + 0.14, yb - 0.14):
        timber(s, (sx - 0.05, y, -0.3), (sx - 0.05, y, zb - 0.16), 0.2)
        timber(s, (sx - 0.05, y, zb - 0.75), (sx - 0.65, y, zb + 0.02), 0.14, TIMBER_L)
        box(s, sx - 0.22, sx + 0.12, y - 0.17, y + 0.17, -3, 0.12, STONE, 0.04)
    timber(s, (sx - 0.05, ya + 0.05, zb - 0.18), (sx - 0.05, yb - 0.05, zb - 0.18), 0.16)
    box(s, x1, sx + 0.1, ya + 0.2, yb - 0.2, -3, 0.07, DARK_STONE, 0.04)
    logs(s, x1 + 0.1, sx - 0.25, -d + 0.55, d - 0.9, 0.07)
    # The garden inside its fence, the gate's gap before the door.
    front = -6.6
    for i, (a, b) in enumerate((((x0, front), (-2.95, front)), ((-1.65, front), (sx, front)), ((x0, front), (x0, -d - 0.15)), ((sx, front), (sx, -d - 0.1)))):
        fence(s, a, b, 60 + i)
    box(s, -2.85, -1.75, front - 0.2, -d - 0.7, -0.3, 0.04, SILL, 0.02)
    bed(s, -4.25, -3.05, -6.3, -4.2, "leaf", 1)
    bed(s, -1.45, 1.3, -6.3, -5.35, "leaf", 2)
    bed(s, -1.45, 1.3, -5.05, -4.2, "leaf", 3)
    bed(s, 1.7, 4.3, -6.3, -4.9, "stake", 4)
    cd.pot(s, -1.25, -d - 0.35, 0.8, 21, RED)
    cd.bench(s, 0.45, -d - 0.38, 1.4)
    cd.barrel(s, x1 - 0.15, -d - 0.4, 0.85)
    cd.ivy(s, x0 + 0.4, -d - 0.06, 0, 0.35, 1.8, 88)
    put("cd-village", s)
    bloom.put("cd-village-bloom", put, s)
    put("cd-village-glass", w)


def make():
    craft()
    noble()
    village()


def preview(path):
    """Each house alone from both front quarters, on ground that hides its foundation."""
    sun = bpy.data.lights.new("sun", "SUN")
    sun.energy = 3.4
    sun.color = (1, 0.94, 0.84)
    lo = bpy.data.objects.new("sun", sun)
    lo.rotation_euler = (0.8, 0.25, -0.5)
    sc = bpy.context.scene
    sc.collection.objects.link(lo)
    houses = [o for o in bpy.data.objects if o.type == "MESH"]
    for glass in (False, True):
        mat = bpy.data.materials.new("glass" if glass else "m")
        mat.use_nodes = True
        at = mat.node_tree.nodes.new("ShaderNodeAttribute")
        at.attribute_name = "Col"
        p = mat.node_tree.nodes["Principled BSDF"]
        mat.node_tree.links.new(at.outputs[0], p.inputs["Base Color"])
        p.inputs["Roughness"].default_value = 0.9
        if glass:
            mat.node_tree.links.new(at.outputs[0], p.inputs["Emission Color"])
            p.inputs["Emission Strength"].default_value = 0.6
        for o in houses:
            if o.name.endswith("-glass") == glass:
                o.data.materials.append(mat)
    ground = bpy.data.meshes.new("ground")
    ground.from_pydata([(-80, -80, 0), (80, -80, 0), (80, 80, 0), (-80, 80, 0)], [], [[0, 1, 2, 3]])
    gm = bpy.data.materials.new("g")
    gm.use_nodes = True
    gm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.36, 0.3, 0.2, 1)
    ground.materials.append(gm)
    sc.collection.objects.link(bpy.data.objects.new("ground", ground))
    sc.world.use_nodes = True
    bg = sc.world.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (0.45, 0.55, 0.75, 1)
    bg.inputs[1].default_value = 0.9
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    sc.collection.objects.link(cam)
    cam.data.lens = 50
    sc.camera = cam
    sc.render.engine = "BLENDER_EEVEE"
    sc.render.resolution_x, sc.render.resolution_y = 1100, 900
    sc.view_settings.view_transform = "Standard"
    stem = os.path.splitext(path)[0]
    for name, far, aim in (("craft", 27, (0.2, -0.5, 3.9)), ("noble", 46, (0, -2.5, 5.2)), ("village", 26, (0, -1.2, 2.9))):
        for o in houses:
            o.hide_render = o.name.split(".")[0] not in (f"cd-{name}", f"cd-{name}-glass")
        for tag, deg in (("l", -32), ("r", 34)):
            a = math.radians(deg)
            at = Vector(aim)
            cam.location = at + Vector((math.sin(a) * far, -math.cos(a) * far, far * 0.16))
            cam.rotation_euler = (at - cam.location).to_track_quat("-Z", "Y").to_euler()
            sc.render.filepath = f"{stem}-{name}-{tag}.png"
            bpy.ops.render.render(write_still=True)


def main():
    cd.kit.fresh(cd.kit.Mood())
    make()
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(filepath=ARGS[0], export_format="GLB", use_selection=True, export_yup=True, export_normals=True, export_texcoords=False, export_materials="NONE", export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_animations=False, export_extras=True, export_lights=False)
    print("caldrath more", cd.hb.total, "triangles")
    if len(ARGS) > 1:
        preview(ARGS[1])


if __name__ == "__main__":
    main()
