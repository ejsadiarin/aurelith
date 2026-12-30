"""Caldrath's royal castle (#265): blender -b -P caldrath_castle.py -- <raw.glb> [preview.png]

After the approved painting: a long hall on the hill's top, three great pointed arches one behind the other over it like
a back, a gate a dragon walks through with warm light far inside, a landing before it, a tall tower behind, low ranges
to both sides. Real size: x = y = 0 is the hill's middle, z = 0 its top (62 m round); the front faces -y.
Surfaces by vertex alpha as in highbell.py; drawn with the `castle` stone.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import numpy as np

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
SKYGLASS = (*srgb(0x4E6C9C), 0.0)
WOOD = (*srgb(0x5E3B26), 0.0)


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


def lancet(s, w, cx, y, foot, hw, tall, glass=SKYGLASS, lights=2):
    """A tall pointed window with glass, a stone post between its lights and a small eye above them."""
    rise = hw * 1.7
    spring = foot + tall - rise
    p = pointed(cx, hw, spring, rise, 7)
    v = np.concatenate([[(cx - hw, y, foot)], [(q[0], y, q[1]) for q in p], [(cx + hw, y, foot)]])
    c = np.array([(cx, y, foot + tall * 0.4)])
    v = np.concatenate([c, v])
    m = len(v)
    w.add(v, [[0, i, i + 1] for i in range(1, m - 1)] + [[0, m - 1, 1]], glass, n=np.tile([0, -1.0, 0], (m, 1)))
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


def hall():
    s, w = Soup(), Soup()
    # Side walls bay by bay, a buttress with a pinnacle between any two.
    bays = 8
    step = (Y1 - Y0 - 8) / bays
    for deg, sg in ((90, 1), (-90, -1)):
        q, g = Soup(), Soup()
        long = Y1 - Y0
        box(q, -long / 2, long / 2, 0, 1.6, -4, EAVE, STONE, 0.05)
        box(q, -long / 2, long / 2, -0.5, 0.2, -4, 2.2, STONE_S, 0.12)
        for z, h, o in ((8.6, 0.5, 0.35), (EAVE - 1.7, 0.7, 0.5)):
            box(q, -long / 2, long / 2, -o, 0.2, z, z + h, PALE, 0.08)
        box(q, -long / 2, long / 2, -0.42, 0.2, EAVE - 1.0, EAVE - 0.62, GOLD, 0.05)
        for i in range(bays):
            u = -long / 2 + 8 + (i + 0.5) * step if sg > 0 else long / 2 - 8 - (i + 0.5) * step
            lancet(q, g, u, -0.02, 10.6, 1.75, 14.6)
            lancet(q, g, u - 1.25, -0.02, 3.4, 0.6, 4.4, lights=1)
            lancet(q, g, u + 1.25, -0.02, 3.4, 0.6, 4.4, lights=1)
        for i in range(bays + 1):
            u = -long / 2 + 8 + i * step if sg > 0 else long / 2 - 8 - i * step
            box(q, u - 0.75, u + 0.75, -2.7, 0.2, -4, 9.4, STONE, 0.1)
            box(q, u - 0.68, u + 0.68, -1.7, 0.2, 9.4, 20.5, STONE, 0.1)
            quad(q, (u - 0.75, -2.7, 9.4), (u + 0.75, -2.7, 9.4), (u + 0.75, -1.6, 10.9), (u - 0.75, -1.6, 10.9), PALE, (0, -0.8, 0.6))
            quad(q, (u - 0.68, -1.7, 20.5), (u + 0.68, -1.7, 20.5), (u + 0.68, 0, 22.6), (u - 0.68, 0, 22.6), PALE, (0, -0.8, 0.6))
            pinnacle(q, u, -0.35, EAVE - 0.9, 0.62, 8.5)
        M = turned(deg, sg * (HW + 1.6), (Y0 + Y1) / 2)
        s.merge(q, M)
        w.merge(g, M)
    slope(s, 0, 0, Y0 + 5.5, Y1, HW + 0.8, EAVE, RISE)
    # The back: a plain gable.
    box(s, -HW - 1.6, HW + 1.6, Y1 - 1.6, Y1, -4, EAVE, STONE, 0.05)
    v = np.array([(-HW - 1.6, Y1, EAVE), (HW + 1.6, Y1, EAVE), (0, Y1, EAVE + RISE + 0.6)])
    s.add(v, [[1, 0, 2]], STONE, n=np.tile([0, 1.0, 0], (3, 1)))
    put("cd-hall", s)
    put("cd-hall-glass", w)


def front():
    """The gate: five orders of a pointed arch, one inside the other, a tunnel into the hall, warm light at its end."""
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
    # The tunnel: ribs, darker and darker, then the warm end.
    t0, t1 = y + 0.9 + orders * 1.5, y + 40.0
    p = np.concatenate([[(-gate_hw, 0)], pointed(0, gate_hw, spring, rise, 14), [(gate_hw, 0)]])
    parts = 8
    for j in range(parts):
        a0, a1 = t0 + (t1 - t0) * j / parts, t0 + (t1 - t0) * (j + 1) / parts
        k = 0.72 * (0.74 ** j) + 0.1
        for a, b in zip(p, p[1:]):
            n = np.array([b[1] - a[1], 0, -(b[0] - a[0])])
            quad(s, (a[0], a0, a[1]), (b[0], a0, b[1]), (b[0], a1, b[1]), (a[0], a1, a[1]), (*shade(srgb(0xCDB591), k), 0.0), n / np.linalg.norm(n))
        moulding(s, 0, gate_hw - 0.75, 0, spring, rise - 1.3, a0, 0.7, 0.5, (*shade(srgb(0xE4CFA8), k * 1.25), 0.0), 14)
        quad(s, (-gate_hw, a0, 0.02), (gate_hw, a0, 0.02), (gate_hw, a1, 0.02), (-gate_hw, a1, 0.02), (*shade(srgb(0xC9B795), k * 1.1), 0.0), (0, 0, 1))
    # Its far wall is dark; low in it burns the light one follows.
    v = np.array([(q[0], t1 - 0.05, q[1]) for q in p])
    c = np.array([shade(srgb(0x54331E), 1.0 - 0.62 * min(1, q[1] / 26)) for q in p])
    m = len(v)
    v = np.concatenate([[(0, t1 - 0.05, 9.0)], v])
    c = np.concatenate([[shade(srgb(0x8A5228), 0.8)], c])
    s.add(v, [[0, i, i + 1] for i in range(1, m)] + [[0, m, 1]], np.concatenate([c, np.zeros((m + 1, 1))], 1), n=np.tile([0, -1.0, 0], (m + 1, 1)))
    q = np.concatenate([[(-3.4, 0)], pointed(0, 3.4, 5.4, 5.6, 8), [(3.4, 0)]])
    v = np.concatenate([[(0, t1 - 0.3, 3.0)], [(a[0], t1 - 0.3, a[1]) for a in q]])
    m = len(v)
    w.add(v, [[0, i, i + 1] for i in range(1, m - 1)] + [[0, m - 1, 1]], WARM, n=np.tile([0, -1.0, 0], (m, 1)))
    # The gable over the gate, its gold edge, a rose in it.
    peak = top + 21.5
    v = np.array([(-half - 0.6, y - 0.05, top), (half + 0.6, y - 0.05, top), (0, y - 0.05, peak)])
    s.add(v, [[0, 1, 2]], STONE, n=np.tile([0, -1.0, 0], (3, 1)))
    s.add(v + np.array([0, 5.6, 0]), [[1, 0, 2]], STONE, n=np.tile([0, 1.0, 0], (3, 1)))
    for sg in (-1, 1):
        a, b = np.array([sg * (half + 0.9), top - 0.6]), np.array([0, peak + 1.0])
        d = (b - a) / np.linalg.norm(b - a)
        n = np.array([d[1], -d[0]]) * sg
        for (o0, o1, c, yy) in ((-1.5, -0.1, PALE, -0.75), (-0.1, 0.45, GOLD, -0.9)):
            pts = [a + n * o0, b + n * o0, b + n * o1, a + n * o1]
            quad(s, *[(p_[0], y + yy, p_[1]) for p_ in pts], c, (0, -1, 0))
            for (u, v_), k in (((pts[3], pts[2]), 1), ((pts[0], pts[1]), -1)):
                quad(s, (u[0], y + yy, u[1]), (v_[0], y + yy, v_[1]), (v_[0], y + (5.6 if k > 0 else 0), v_[1]), (u[0], y + (5.6 if k > 0 else 0), u[1]), SLATE if k > 0 and c is GOLD else c, (n[0] * k, 0, n[1] * k))
        for i in range(1, 9):
            c_ = a + (b - a) * i / 9 + n * 0.4
            spin(s, [(0.3, 0), (0.14, 0.45), (0.38, 0.8), (0.001, 1.5)], 4, GOLD, (c_[0], y - 0.4, c_[1]), smooth_=False)
    zc, r0 = top + 7.6, 4.2
    for k, (ra, rb, c, o) in enumerate(((r0, r0 + 0.8, PALE, 0.45), (r0 + 0.8, r0 + 1.1, GOLD, 0.55))):
        hb.arc(s, 0, zc, ra, rb, y - o, y, c, 0, math.tau, 40)
    a = np.linspace(0, math.tau, 40, endpoint=False)
    v = np.concatenate([[(0, y - 0.12, zc)], np.stack([np.cos(a) * r0, np.full(40, y - 0.12), zc + np.sin(a) * r0], 1)])
    w.add(v, [[0, 1 + i, 1 + (i + 1) % 40] for i in range(40)], SKYGLASS, n=np.tile([0, -1.0, 0], (41, 1)))
    for i in range(12):
        t = i * math.tau / 12
        q0, q1 = (math.cos(t) * 1.1, zc + math.sin(t) * 1.1), (math.cos(t) * r0, zc + math.sin(t) * r0)
        d = np.array([-math.sin(t), math.cos(t)]) * 0.12
        quad(s, (q0[0] - d[0], y - 0.3, q0[1] - d[1]), (q1[0] - d[0], y - 0.3, q1[1] - d[1]), (q1[0] + d[0], y - 0.3, q1[1] + d[1]), (q0[0] + d[0], y - 0.3, q0[1] + d[1]), PALE, (0, -1, 0))
        hb.arc(s, math.cos(t + 0.26) * 3.45, zc + math.sin(t + 0.26) * 3.45, 0.72, 0.88, y - 0.3, y - 0.12, PALE, 0, math.tau, 12)
    hb.arc(s, 0, zc, 0.9, 1.2, y - 0.34, y - 0.12, GOLD, 0, math.tau, 20)
    spin(s, [(0.5, 0), (0.25, 0.8), (0.7, 1.4), (0.2, 2.1), (0.45, 2.8), (0.12, 3.4), (0.001, 7.5)], 10, GOLD, (0, y + 1.5, peak + 0.6))
    # Two turrets hold the gable; a smaller window arch beside the gate on each.
    for sg in (-1, 1):
        x = sg * (half + 1.6)
        spin(s, [(4.2, -4), (4.2, 2.4), (3.6, 3.0), (3.6, top + 3)], 8, STONE, (x, y + 1.6, 0), smooth_=False, turn=math.pi / 8)
        for z in (14.0, 28.0, top + 2.2):
            spin(s, [(3.65, z), (4.05, z + 0.2), (4.05, z + 0.8), (3.65, z + 1.0)], 8, PALE, (x, y + 1.6, 0), smooth_=False, turn=math.pi / 8)
        spin(s, [(3.7, top + 1.2), (3.92, top + 1.3), (3.92, top + 1.75), (3.7, top + 1.85)], 8, GOLD, (x, y + 1.6, 0), smooth_=False, turn=math.pi / 8)
        for z in (5.0, 17.5, 31.5):
            q, g = Soup(), Soup()
            lancet(q, g, 0, 0, z, 0.72, 6.6, lights=1)
            s.merge(q, turned(0, x, y + 1.6 - 3.36))
            w.merge(g, turned(0, x, y + 1.6 - 3.36))
        spin(s, [(3.9, top + 3.2), (0.12, top + 19)], 8, SLATE, (x, y + 1.6, 0), smooth_=False, turn=math.pi / 8)
        spin(s, [(0.4, top + 18), (0.16, top + 18.7), (0.42, top + 19.3), (0.001, top + 22.5)], 8, GOLD, (x, y + 1.6, 0))
        for i in range(8):
            t = math.pi / 8 + i * math.pi / 4
            pinnacle(s, x + math.cos(t) * 3.75, y + 1.6 + math.sin(t) * 3.75, top + 2.8, 0.3, 4.2)
    # The door for people, beside a gate for a dragon: two metres and a half high.
    dx = half + 7.4
    box(s, half + 4.4, half + 10.6, y + 1.2, y + 9, -4, 8.2, STONE, 0.08)
    box(s, half + 4.2, half + 10.8, y + 1.0, y + 9.2, 8.2, 8.8, PALE, 0.08)
    q = np.concatenate([[(dx - 0.75, 0)], pointed(dx, 0.75, 1.6, 1.1, 6), [(dx + 0.75, 0)]])
    v = np.concatenate([[(dx, y + 1.14, 1.2)], [(a_[0], y + 1.14, a_[1]) for a_ in q]])
    s.add(v, [[0, i, i + 1] for i in range(1, len(v) - 1)], WOOD, n=np.tile([0, -1.0, 0], (len(v), 1)))
    moulding(s, dx, 0.75, 0, 1.6, 1.1, y + 1.2, 0.35, 0.3, PALE, 6)
    put("cd-gate", s)
    put("cd-gate-glass", w)


def ribs():
    s = Soup()
    for y, top in ((-20.0, 93.0), (2.0, 108.0), (23.0, 90.0)):
        rib(s, y, HW + 13.0, 30.0, top, 5.6, 5.2)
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
    """The tower behind the hall, first to be seen from afar: a fluted shaft, two galleries, a lantern, a gold spire."""
    s, w = Soup(), Soup()
    at = (0, 44.0, 0)
    spin(s, [(11.5, -4), (11.5, 6), (9.6, 7.5), (9.4, 26), (8.4, 27.5)], 16, STONE, at, smooth_=False)
    spin(s, [(8.2, 26), (7.4, 96)], 32, STONE, at)
    for i in range(16):
        a = (i + 0.5) * math.tau / 16
        for z0, z1, r in ((28.5, 60.5, 8.05), (64.5, 94, 7.6)):
            q = Soup()
            spin(q, [(0.55, z0), (0.62, z0 + 1), (0.5, z0 + 1.6), (0.46, z1 - 1.6), (0.62, z1 - 0.6), (0.66, z1)], 6, PALE, (0, 0, 0))
            s.merge(q, turned(0, at[0] + math.cos(a) * r, at[1] + math.sin(a) * r))
    for z, r in ((26.5, 9.6), (61, 9.2), (94, 10.2)):
        spin(s, [(r - 1.8, z - 1.6), (r, z), (r, z + 0.9), (r - 0.5, z + 1.0), (0.01, z + 1.0)], 32, PALE, at)
        spin(s, [(r + 0.03, z + 0.2), (r + 0.1, z + 0.25), (r + 0.1, z + 0.6), (r + 0.03, z + 0.65)], 32, GOLD, at)
        if z > 30:
            for i in range(28):
                a = i * math.tau / 28
                spin(s, [(0.2, z + 1), (0.12, z + 1.3), (0.2, z + 1.8), (0.1, z + 2.2)], 6, PALE, (at[0] + math.cos(a) * (r - 0.45), at[1] + math.sin(a) * (r - 0.45), 0))
            spin(s, [(r - 0.75, z + 2.2), (r - 0.15, z + 2.2), (r - 0.15, z + 2.5), (r - 0.75, z + 2.5), (r - 0.75, z + 2.2)], 32, PALE, at)
    # The lantern: twelve columns round a warm heart.
    spin(w, [(4.4, 95.5), (4.4, 108)], 16, WARM, at)
    for i in range(12):
        a = (i + 0.5) * math.tau / 12
        spin(s, [(0.95, 95), (0.95, 96), (0.66, 96.5), (0.58, 106.5), (0.95, 107.6), (0.95, 108.4)], 10, PALE, (at[0] + math.cos(a) * 6.5, at[1] + math.sin(a) * 6.5, 0))
    spin(s, [(5.0, 108.2), (8.2, 108.4), (8.2, 109.6), (7.4, 110)], 32, PALE, at)
    spin(s, [(8.25, 108.8), (8.35, 108.85), (8.35, 109.3), (8.25, 109.35)], 32, GOLD, at)
    spin(s, [(7.9, 109.8), (5.2, 118), (2.6, 132), (0.16, 150)], 16, GOLD, at, smooth_=False)
    spin(s, [(0.5, 148), (0.2, 150), (0.75, 151.4), (0.2, 152.8), (0.001, 160)], 10, GOLD, at)
    for i in range(6):
        for z in (36, 48, 72, 84):
            q, g = Soup(), Soup()
            lancet(q, g, 0, 0, z, 0.7, 5.2, lights=1)
            r = 8.2 - 0.8 * (z - 26) / 70 + 0.05
            a = i * 60
            M = turned(a, at[0] + math.sin(math.radians(a)) * r, at[1] - math.cos(math.radians(a)) * r)
            s.merge(q, M)
            w.merge(g, M)
    put("cd-tower", s)
    put("cd-tower-glass", w)


def ranges():
    """The low ranges that lie along the hill's rim on both sides: living quarters over an arcade."""
    s, w = Soup(), Soup()
    for sg in (-1, 1):
        for i, (a, long, tall) in enumerate(((62, 19, 13.5), (39, 19, 11.5), (16, 19, 9.5))):
            t = math.radians(a)
            x, y = sg * math.cos(t) * 48, math.sin(t) * 48
            q, g = Soup(), Soup()
            d = 5.0
            n = 5
            wall(q, -long / 2, long / 2, -4, tall * 0.5, -d, -d + 0.8, [((k - 2) * long / n, 1.25, 0, tall * 0.5 - 3.3, 1.9) for k in range(n)], STONE, back=False)
            box(q, -long / 2, long / 2, -d + 3.0, d, -4, tall * 0.5, tint(STONE, 0.8), 0.05)
            box(q, -long / 2, long / 2, -d, d, tall * 0.5, tall, STONE, 0.06)
            box(q, -long / 2 - 0.2, long / 2 + 0.2, -d - 0.3, d + 0.3, tall * 0.5 - 0.2, tall * 0.5 + 0.35, PALE, 0.08)
            box(q, -long / 2 - 0.2, long / 2 + 0.2, -d - 0.4, d + 0.4, tall - 0.4, tall + 0.1, GOLD, 0.06)
            for k in range(n):
                lancet(q, g, (k - 2) * long / n, -d - 0.02, tall * 0.5 + 1.0, 0.8, tall * 0.5 - 2.0, lights=1)
            r = Soup()
            slope(r, 0, 0, -long / 2 - 0.4, long / 2 + 0.4, d, tall, 6.2, 0.8)
            q.merge(r, turned(90))
            for e in (-1, 1):
                v = np.array([(e * long / 2, -d, tall), (e * long / 2, d, tall), (e * long / 2, 0, tall + 6.2)])
                q.add(v, [[0, 1, 2]] if e > 0 else [[1, 0, 2]], STONE, n=np.tile([float(e), 0, 0], (3, 1)))
            # Fronts look into the court before the hall's side.
            M = turned(-sg * 90 + sg * a, x, y)
            s.merge(q, M)
            w.merge(g, M)
        # A small round tower ends the row.
        x, y = sg * 49.5, -4.0
        spin(s, [(4.0, -4), (3.7, 0), (3.6, 15)], 16, STONE, (x, y, 0))
        spin(s, [(3.6, 14), (4.2, 15), (4.2, 15.9), (3.4, 16)], 16, PALE, (x, y, 0))
        spin(s, [(4.5, 15.7), (0.1, 26)], 16, SLATE, (x, y, 0))
        spin(s, [(0.3, 25.4), (0.4, 26.4), (0.001, 29)], 8, GOLD, (x, y, 0))
    put("cd-ranges", s)
    put("cd-ranges-glass", w)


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
    for make in (hall, front, ribs, tower, ranges, landing, rampart, cypress, shrubs, crags):
        make()
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(filepath=ARGS[0], export_format="GLB", use_selection=True, export_yup=True, export_normals=True, export_texcoords=False, export_materials="NONE", export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_animations=False, export_extras=True, export_lights=False)
    print("castle", hb.total, "triangles")


if __name__ == "__main__":
    main()
