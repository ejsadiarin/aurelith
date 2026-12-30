"""Highbell as the gateway to Caldrath (#264): called by highbell.py, for the same file.

The great bridge (`hb-span` one bay of 20 m, `hb-mast` on its piers, `hb-end` the dragons at both ends), the gatehouse one
pays toll at (`hb-barbican`, `hb-toll`), the arch with the bell halfway over (`hb-bellarch`); behind Highbell's front the hall
through the rock (`hb-hall`, its light lies in the colours as in caldrath_hall.py), its roof and west front (`hb-westgate`)
and the wall round the terrace with the first view (`hb-terrace`). White stone, blue bands and gold are Highbell's; the red
cloth, the crest and the dragons are what waits behind it. Every `-lite` is drawn from afar and is what one walks against.
Bridge pieces: z = 0 is the deck. Hall: x across, y from its east end (0) westward, z = 0 the court's level.
"""
import math
import sys

import numpy as np

h = sys.modules["highbell"]
import caldrath_castle as cc
import caldrath_stadium as cs
from build import shade
from caldrath_castle import CRIMSON, IVORY, banner, battlement, brick, horn, tint, turned
from highbell import BLUE, DARK, GOLD, IRON, PALE, SLAB, STONE, STONE_D, WOOD, arc, arch_wall, bands, box, column, diamond, quad, rotunda, spin, star, window
from kit import Soup, srgb

I = np.eye(4)
WARM = (1.0, 0.8, 0.5, 0.0)
NIGHT = (*srgb(0x2A3A9A), 0.0)
CREAM = (*srgb(0xF6EBD2), 0.0)
LONG = 99.0


def floor_(y):
    """How high the hall's floor lies `y` metres in: the land's own slope (`kingdomGround` in plan.ts)."""
    t = min(1.0, max(0.0, (y - 15) / 78))
    return 10 * t * t * (3 - 2 * t)


def both(s, make):
    """The same on the front and on the back."""
    q = Soup()
    make(q)
    s.merge(q)
    s.merge(q, turned(180))


def archivolt(s, r, spring, y, k=1.0, n=28):
    """Highbell's sign, as round the great fan: pale, gold, blue, gold, pale. Its front stands before the wall at y."""
    at = r
    for wide, out, c in ((0.3, 0.3, PALE), (0.16, 0.4, GOLD), (0.95, 0.3, BLUE), (0.16, 0.4, GOLD), (0.38, 0.26, PALE)):
        arc(s, 0, spring, at, at + wide * k, y - out * k, y, c, n=n)
        at += wide * k
    m = round(11 * r / 7)
    mid = r + 0.935 * k
    for i in range(m):
        a = math.pi * (i + 0.5) / m
        x, z, d = math.cos(a) * mid, spring + math.sin(a) * mid, 0.27 * k
        v = np.array([(x - d, y - 0.34 * k, z), (x, y - 0.34 * k, z - d), (x + d, y - 0.34 * k, z), (x, y - 0.34 * k, z + d)])
        s.add(v, [[0, 1, 2, 3]], PALE, n=np.tile([0, -1.0, 0], (4, 1)))
    return at


def arms(s, y, z, k=1.0, lite=False):
    """The Dragonheart's shield between two wings of gold."""
    for sg in (-1, 1):
        for i in range(5):
            a = math.radians(8 + i * 17)
            ln = (5.4 - i * 0.55) * k
            foot = np.array([sg * 1.2 * k, y - 0.1 - i * 0.05, z - 0.7 * k + i * 0.34 * k])
            d = np.array([sg * math.cos(a), 0, math.sin(a)])
            n = np.array([-d[2] * sg, 0, d[0] * sg])
            v = np.array([foot, foot + d * ln * 0.55 - n * 0.42 * k, foot + d * ln, foot + d * ln * 0.55 + n * 0.32 * k])
            s.add(v, [[0, 1, 2], [0, 2, 3]], tint(GOLD, 0.86 + 0.07 * i), n=np.tile([0, -1.0, 0], (4, 1)))
    cs.shield(s, I, 0, y - 0.45, z, 3.5 * k, 4.2 * k, lite)


def cloth(s, x, y, z, wide, long, lite):
    if lite:
        for k, c, o in ((1.0, GOLD, 0.0), (0.84, CRIMSON, 0.05)):
            quad(s, (x - wide / 2 * k, y - o, z - long * k), (x + wide / 2 * k, y - o, z - long * k), (x + wide / 2 * k, y - o, z), (x - wide / 2 * k, y - o, z), c, (0, -1, 0))
    else:
        banner(s, turned(0, x, y), 0, z, wide, long)


# ---------------------------------------------------------------- the bridge


def span():
    for tag in ("", "-lite"):
        lite = bool(tag)
        s = Soup()
        W = 10.7
        arch_wall(s, -10, 10, -14, -0.35, -W, W, [(0, 7.4, -8.2)], STONE_D, 8 if lite else 18, False)
        quad(s, (-10, -W, 0), (10, -W, 0), (10, W, 0), (-10, W, 0), SLAB, (0, 0, 1))
        for deg in (0, 180):
            q = Soup()
            y = -W
            if lite:
                arc(q, 0, -8.2, 7.4, 8.3, y - 0.2, y, PALE, n=8)
                brick(q, I, -10, 10, y - 0.4, y + 0.1, -1.0, -0.1, PALE)
                brick(q, I, -10, 10, y - 0.2, y + 0.55, -0.1, 1.24, STONE)
                spin(q, [(3.1, -14), (3.1, -3.4), (0.9, -1.2)], 6, STONE, (-10, y, 0), smooth_=False)
            else:
                arc(q, 0, -8.2, 7.4, 8.1, y - 0.22, y, PALE, n=18)
                arc(q, 0, -8.2, 8.1, 8.24, y - 0.28, y, GOLD, n=18)
                box(q, -10, 10, y - 0.45, y + 0.1, -0.6, -0.1, PALE, 0.04)
                box(q, -10, 10, y - 0.25, y, -1.15, -0.6, BLUE, 0.02)
                box(q, -10, 10, y - 0.32, y, -1.27, -1.15, GOLD, 0.02)
                # The parapet: a blue foot, balusters, a broad rail, a stout post between any two groups.
                box(q, -10, 10, y - 0.12, y + 0.6, -0.1, 0.24, BLUE, 0.02)
                box(q, -10, 10, y - 0.18, y + 0.66, 0.98, 1.24, PALE, 0.06)
                for i in range(4):
                    for j in range(5):
                        spin(q, [(0.17, 0.24), (0.11, 0.4), (0.19, 0.62), (0.1, 0.98)], 6, PALE, (-10 + i * 5 + 0.98 + j * 0.76, y + 0.24, 0))
                    if i:
                        box(q, -10 + i * 5 - 0.42, -10 + i * 5 + 0.42, y - 0.26, y + 0.74, -0.1, 1.42, STONE, 0.05)
                        box(q, -10 + i * 5 - 0.5, -10 + i * 5 + 0.5, y - 0.34, y + 0.82, 1.42, 1.6, PALE, 0.05)
                # The pier's breakwater, its cap of blue and gold.
                spin(q, [(3.2, -14), (3.1, -6), (3.1, -3.6)], 6, STONE, (-10, y, 0), smooth_=False)
                spin(q, [(3.12, -3.6), (3.4, -3.5), (3.4, -3.1), (3.1, -3.0)], 6, PALE, (-10, y, 0), smooth_=False)
                spin(q, [(3.1, -3.0), (1.0, -1.3)], 6, (*h.TILE[:3], 0.0), (-10, y, 0), smooth_=False)
                for sx in (-1, 1):
                    t = Soup()
                    diamond(t, sx * 8.55, y, -2.6, 0.62)
                    q.merge(t)
                # Inlay along the way: gold, blue, gold.
                for r0, r1, c in ((1.5, 1.6, GOLD), (1.6, 2.15, BLUE), (2.15, 2.25, GOLD)):
                    quad(q, (-10, y + r0, 0.012), (10, y + r0, 0.012), (10, y + r1, 0.012), (-10, y + r1, 0.012), c, (0, 0, 1))
            s.merge(q, turned(deg))
        h.put("hb-span" + tag, s)


def mast():
    """On every pier: a mast with the country's colours to both sides of the way, a lantern on its arm over the road (+y)."""
    for tag in ("", "-lite"):
        lite = bool(tag)
        s, g = Soup(), Soup()
        if lite:
            brick(s, I, -0.95, 0.95, -0.95, 0.95, -0.4, 1.9, STONE)
            spin(s, [(0.15, 1.9), (0.12, 10.2)], 5, GOLD)
        else:
            box(s, -0.95, 0.95, -0.95, 0.95, -0.4, 1.7, STONE, 0.07)
            box(s, -1.0, 1.0, -1.0, 1.0, 0.9, 1.2, BLUE, 0.02)
            box(s, -1.12, 1.12, -1.12, 1.12, 1.7, 1.95, PALE, 0.06)
            spin(s, [(0.5, 1.95), (0.46, 2.1), (0.22, 2.5), (0.2, 2.7), (0.14, 2.8), (0.12, 9.6), (0.2, 9.7), (0.2, 9.85), (0.1, 9.95)], 8, GOLD)
            for sg in (-1, 1):
                horn(s, (0, 0, 9.8), (0, sg), 1.5, 0.15, IVORY, bend=0.55, n=5)
            brick(s, I, -0.08, 0.08, -1.05, 2.15, 9.0, 9.16, GOLD)
            for y in (-1.05, 2.15):
                spin(s, [(0.001, 8.9), (0.15, 9.08), (0.001, 9.28)], 6, GOLD, (0, y, 0))
        for deg in (90, -90):
            q = Soup()
            cloth(q, 0, -0.09, 8.95, 1.75, 4.6, lite)
            s.merge(q, turned(deg))
        y = 1.85
        if not lite:
            brick(s, I, -0.03, 0.03, y - 0.03, y + 0.03, 8.55, 9.0, IRON)
            spin(s, [(0.5, 8.1), (0.2, 8.45), (0.05, 8.6)], 6, h.TILE, (0, y, 0), smooth_=False)
            spin(s, [(0.42, 8.06), (0.46, 8.1), (0.46, 8.16), (0.4, 8.2)], 6, GOLD, (0, y, 0), smooth_=False)
            spin(s, [(0.001, 6.95), (0.22, 7.15), (0.3, 7.25), (0.3, 7.32)], 6, GOLD, (0, y, 0), smooth_=False)
        spin(g, [(0.24, 7.3), (0.4, 7.7), (0.36, 8.1)], 6, WARM, (0, y, 0), smooth_=False)
        h.put("hb-mast" + tag, s)
        h.put(f"hb-mast{tag}-glow", g)


def end():
    """A white dragon on a plinth at each corner of the bridge; it looks at whoever comes."""
    for tag in ("", "-lite"):
        lite = bool(tag)
        s = Soup()
        if lite:
            brick(s, I, -1.7, 1.7, -1.7, 1.7, -9, 3.5, STONE)
        else:
            box(s, -1.7, 1.7, -1.7, 1.7, -9, 3.0, STONE, 0.1)
            box(s, -1.85, 1.85, -1.85, 1.85, -0.3, 0.35, PALE, 0.08)
            box(s, -1.76, 1.76, -1.76, 1.76, 2.2, 2.7, BLUE, 0.02)
            box(s, -1.8, 1.8, -1.8, 1.8, 2.7, 2.84, GOLD, 0.02)
            box(s, -2.0, 2.0, -2.0, 2.0, 3.0, 3.5, PALE, 0.1)
            cs.shield(s, I, 0, -1.74, 1.25, 1.35, 1.6)
        cs.drake(s, turned(0, 0, 0.2, 3.5) @ np.diag([4.6, 4.6, 4.6, 1.0]), IVORY, 3 if lite else 7)
        h.put("hb-end" + tag, s)


def cupola():
    """What crowns the gateway's four towers: a lantern of columns under a blue dome (`CUPOLA` in HighbellScene places it)."""
    s = Soup()
    rotunda(s, (0, 0, 0.6), 3.3, 3.56, 3.4, 8, 1.1)
    h.put("hb-cupola", s)


def drum(s, x, r, top, lite, face=0.0):
    """A round tower in Highbell's dress: blue bands, arched windows. Its crown is `cupola`; from afar one is built in."""
    n = 12 if lite else 26
    spin(s, [(r * 1.18, -14), (r * 1.05, 1.5), (r, 3.5), (r * 0.97, top - 1.6), (r * 1.14, top - 0.4), (r * 1.14, top + 0.5), (0.1, top + 0.5)], n, STONE, (x, 0, 0))
    for z in (3.4, top * 0.52, top - 2.6):
        spin(s, [(r * 0.98, z), (r * 1.045, z + 0.08), (r * 1.045, z + 0.62), (r * 0.98, z + 0.7)], n, BLUE, (x, 0, 0))
    if lite:
        spin(s, [(r * 0.62, top + 0.5), (r * 0.62, top + r * 0.95)], 8, tint(PALE, 0.8), (x, 0, 0))
        spin(s, [(r * 0.86, top + r * 0.95), (r * 0.78, top + r * 1.3), (r * 0.45, top + r * 1.65), (0.1, top + r * 1.85), (0.001, top + r * 2.4)], 10, (*h.TILE[:3], 0.0), (x, 0, 0))
        return
    spin(s, [(r * 1.15, top - 0.2), (r * 1.18, top - 0.15), (r * 1.18, top + 0.15), (r * 1.15, top + 0.2)], n, GOLD, (x, 0, 0))
    for z, deg, tall in ((top * 0.2, -38, 2.8), (top * 0.2, 38, 2.8), (top * 0.66, -52, 3.0), (top * 0.66, 52, 3.0), (top * 0.2, 180, 2.8), (top * 0.66, 180, 3.0)):
        q = Soup()
        window(q, 0, 0, z, 1.05, tall)
        s.merge(q, turned(face + deg, x, 0) @ turned(0, 0, -r * 0.985))


def barbican():
    """The gate at the bridge's near end, where the toll is paid."""
    for tag in ("", "-lite"):
        lite = bool(tag)
        s = Soup()
        r, spring, top, deep = 7.0, 6.2, 20.6, 2.7
        arch_wall(s, -10, 10, -10, top, -deep, deep, [(0, r, spring)], STONE, 10 if lite else 26)

        def face(q):
            y = -deep
            if lite:
                arc(q, 0, spring, r, r + 1.9, y - 0.25, y, BLUE, n=10)
                brick(q, I, -10, 10, y - 0.4, y + 0.2, top - 0.6, top + 1.1, PALE)
                for i in range(6):
                    brick(q, I, -9.2 + i * 3.35, -7.5 + i * 3.35, y - 0.4, y + 0.4, top + 1.1, top + 2.8, STONE)
            else:
                out = archivolt(q, r, spring, y)
                for sg in (-1, 1):
                    a, b = sorted((sg * r, sg * out))
                    box(q, a, b, y - 0.36, y, 0, spring, STONE, 0.05)
                    box(q, a - 0.08, b + 0.08, y - 0.46, y, spring - 0.9, spring - 0.12, BLUE, 0.03)
                    box(q, a - 0.12, b + 0.12, y - 0.54, y, -0.2, 0.75, PALE, 0.06)
                    horn(q, (sg * 8.9, y + 0.3, top + 0.8), (sg * 0.3, -1), 4.6, 0.62, IVORY)
                bands(q, -9.7, 9.7, y, y + 0.4, top - 1.7, 0.4)
                battlement(q, turned(0, 0, y), 17.0, top, out=0.7, deep=deep, k=0.8)
            arms(q, y, 16.6 + 0.35, 0.82, lite)
            for sg in (-1, 1):
                cloth(q, sg * 13.5, -4.7, 15.4, 2.7, 8.6, lite)

        both(s, face)
        for sg in (-1, 1):
            drum(s, sg * 13.5, 4.35, 25.0 if sg < 0 else 28.0, lite)
        if not lite:
            # The portcullis, drawn up: its points look like teeth.
            for u in np.arange(-6.0, 6.1, 1.2):
                up = spring + math.sqrt(r * r - u * u) + 0.1
                low = 10.6 + 0.35 * abs(u) / 6
                if up > low + 0.5:
                    brick(s, I, u - 0.15, u + 0.15, -0.15, 0.15, low, up, IRON)
                    spin(s, [(0.001, low - 0.9), (0.25, low)], 4, IRON, (u, 0, 0), smooth_=False)
            a = math.sqrt(r * r - (11.6 - spring) ** 2)
            brick(s, I, -a, a, -0.11, 0.11, 11.45, 11.75, IRON)
        h.put("hb-barbican" + tag, s)


def bellarch():
    """Halfway over the water: one arch like the three on Caldrath's castle, and in it the bell the place is named for."""
    for tag in ("", "-lite"):
        lite = bool(tag)
        s = Soup()
        hw, spring, top, thick, deep, n = 13.5, 14.5, 33.5, 3.0, 3.4, 7 if lite else 14
        rise = top - spring
        inner = cc.pointed(0, hw - thick / 2, spring, rise - thick * 0.75, n)
        outer = cc.pointed(0, hw + thick / 2, spring, rise + thick * 0.55, n)
        y0, y1 = -deep / 2, deep / 2
        for i, (a, b, c, d) in enumerate(zip(inner, inner[1:], outer, outer[1:])):
            col = tint((*STONE[:3], 0.0), 1.02 + 0.07 * ((i * 5) % 3) / 2)
            for y, sg in ((y0, -1), (y1, 1)):
                quad(s, (a[0], y, a[1]), (b[0], y, b[1]), (d[0], y, d[1]), (c[0], y, c[1]), col, (0, sg, 0))
                if not lite:
                    for t0, t1, cl in ((0.06, 0.12, GOLD), (0.16, 0.4, BLUE), (0.44, 0.5, GOLD), (0.9, 0.96, GOLD)):
                        e, f, e2, f2 = c + (a - c) * t0, d + (b - d) * t0, c + (a - c) * t1, d + (b - d) * t1
                        yy = y + sg * 0.05
                        quad(s, (e[0], yy, e[1]), (f[0], yy, f[1]), (f2[0], yy, f2[1]), (e2[0], yy, e2[1]), cl, (0, sg, 0))
            for (u, v), sg in (((a, b), 1), ((c, d), -1)):
                k = np.array([v[1] - u[1], 0, -(v[0] - u[0])]) * sg
                quad(s, (u[0], y0, u[1]), (v[0], y0, v[1]), (v[0], y1, v[1]), (u[0], y1, u[1]), tint(col, 1.03 if sg < 0 else 0.88), k / np.linalg.norm(k))
        for sg in (-1, 1):
            x = sg * hw
            if lite:
                brick(s, I, x - 1.9, x + 1.9, -2.1, 2.1, 1.0, spring, STONE)
            else:
                box(s, x - 1.95, x + 1.95, -2.2, 2.2, 1.0, 6.0, STONE, 0.12)
                box(s, x - 2.1, x + 2.1, -2.35, 2.35, 6.0, 6.35, PALE, 0.08)
                box(s, x - 1.7, x + 1.7, -1.9, 1.9, 6.35, spring - 0.8, STONE, 0.12)
                box(s, x - 1.78, x + 1.78, -1.98, 1.98, 12.4, 12.95, BLUE, 0.02)
                box(s, x - 1.95, x + 1.95, -2.15, 2.15, spring - 0.8, spring - 0.35, GOLD, 0.05)
                box(s, x - 2.1, x + 2.1, -2.3, 2.3, spring - 0.35, spring, PALE, 0.08)
                horn(s, (sg * (hw - 2.4), 0, 24.6), (sg, 0), 5.2, 0.75, IVORY, bend=0.55)
                for deg in (0, 180):
                    q = Soup()
                    banner(q, turned(0, -x if deg else x, -1.95), 0, 12.0, 2.1, 5.0)
                    diamond(q, -x if deg else x, -2.2, 3.6, 0.8)
                    s.merge(q, turned(deg))
            # Its foot is a bastion out of the sea.
            spin(s, [(5.2, -14), (4.6, -2.0), (4.6, -0.6), (5.0, -0.2), (5.0, 1.0), (0.1, 1.0)], 8 if lite else 16, STONE, (x, 0, 0))
            if not lite:
                spin(s, [(4.62, -1.7), (4.75, -1.65), (4.75, -1.1), (4.62, -1.05)], 16, BLUE, (x, 0, 0))
        horn(s, (0, 0, top + 0.9), (0, -1), 6.6, 1.15, IVORY, bend=0.45, n=4 if lite else 8)
        # What the bell hangs from.
        brick(s, I, -4.6, 4.6, -0.45, 0.45, 25.6, 26.5, WOOD if lite else (*shade(WOOD[:3], 0.8), 0.0))
        if not lite:
            for x in (-4.0, 0, 4.0):
                brick(s, I, x - 0.25, x + 0.25, -0.52, 0.52, 25.52, 26.58, GOLD)
        h.put("hb-bellarch" + tag, s)


def toll():
    """Where the toll is paid: a desk under striped cloth, a chest, a book; one stands before it at -y."""
    s = Soup()
    box(s, -3.0, 3.0, -2.6, 1.9, -0.8, 0.02, PALE, 0.06)
    quad(s, (-2.85, -2.45, 0.03), (2.85, -2.45, 0.03), (2.85, 1.75, 0.03), (-2.85, 1.75, 0.03), SLAB, (0, 0, 1))
    for x in (-2.0, 2.0):
        for y in (-1.3, 1.3):
            spin(s, [(0.16, -0.4), (0.1, 0.2), (0.08, 2.9), (0.14, 3.0), (0.001, 3.3)], 7, GOLD, (x, y, 0))
    n = 8
    for i in range(n):
        x0, x1 = -2.3 + 4.6 * i / n, -2.3 + 4.6 * (i + 1) / n
        c = CRIMSON if i % 2 else CREAM
        for sg in (-1, 1):
            a, b = (sg * 1.6, 2.75), (0, 3.9)
            quad(s, (x0, a[0], a[1]), (x1, a[0], a[1]), (x1, b[0], b[1]), (x0, b[0], b[1]), c, (0, sg * 0.6, 0.8))
            quad(s, (x0, a[0], a[1] - 0.03), (x1, a[0], a[1] - 0.03), (x1, b[0], b[1] - 0.03), (x0, b[0], b[1] - 0.03), tint(c, 0.6), (0, -sg * 0.6, -0.8))
            for k in (1, -1):
                quad(s, (x0, a[0] + sg * k * 0.01, a[1]), (x1, a[0] + sg * k * 0.01, a[1]), ((x0 + x1) / 2 + 0.03, a[0] + sg * k * 0.01, a[1] - 0.42), ((x0 + x1) / 2 - 0.03, a[0] + sg * k * 0.01, a[1] - 0.42), c, (0, sg * k, 0))
    box(s, -2.3, 2.3, -0.06, 0.06, 3.86, 3.98, GOLD, 0.02)
    box(s, -1.7, 1.7, -1.0, -0.25, -0.2, 0.98, WOOD, 0.04)
    box(s, -1.85, 1.85, -1.1, -0.15, 0.98, 1.1, (*srgb(0xA9743F), 0.0), 0.03)
    cs.shield(s, I, 0, -1.04, 0.55, 0.62, 0.74)
    for x in (-1.15, 1.15):
        brick(s, I, x - 0.06, x + 0.06, -1.03, -0.2, 0, 0.98, GOLD)
    # The book, the scales, a chest with its lid up.
    for sg in (-1, 1):
        quad(s, (-0.75, -0.95, 1.13), (-0.75 + sg * 0.34, -0.95, 1.17), (-0.75 + sg * 0.34, -0.45, 1.17), (-0.75, -0.45, 1.13), CREAM, (0, 0, 1))
    spin(s, [(0.14, 1.1), (0.03, 1.16), (0.03, 1.6), (0.001, 1.66)], 7, GOLD, (0.55, -0.6, 0))
    brick(s, I, 0.28, 0.82, -0.62, -0.58, 1.54, 1.58, GOLD)
    for x in (0.3, 0.8):
        spin(s, [(0.02, 1.25), (0.13, 1.33), (0.001, 1.54)], 7, GOLD, (x, -0.6, 0))
    for i, x in enumerate((1.2, 1.36, 1.5)):
        spin(s, [(0.075, 1.1), (0.075, 1.16 + 0.05 * i), (0.001, 1.16 + 0.05 * i)], 7, GOLD, (x, -0.7, 0))
    box(s, -1.6, -0.6, 0.45, 1.05, -0.2, 0.5, WOOD, 0.04)
    box(s, -1.62, -0.58, 0.95, 1.1, 0.5, 0.95, WOOD, 0.04)
    for x in (-1.45, -0.75):
        brick(s, I, x - 0.05, x + 0.05, 0.43, 1.07, -0.2, 0.52, GOLD)
    quad(s, (-1.5, 0.52, 0.51), (-0.7, 0.52, 0.51), (-0.7, 0.95, 0.51), (-1.5, 0.95, 0.51), GOLD, (0, 0, 1))
    h.put("hb-toll", s)


# ---------------------------------------------------------------- the hall through the rock

BAY = 9.9
W, NICHE, PIER = 6.7, 8.05, 6.1
SPRING = 17.6
# The bays whose vault opens to the sky; over the others stands Highbell's keep, or they lie by the ends.
OPEN = (1, 2, 5, 6, 7)
KNIGHTS, CLOTHS, WINDOWS = (1, 3, 5, 7), (0, 2, 4, 6), (8, 9)


def cut(s, step):
    """Large faces in pieces no longer than `step`, so that they can hold light."""
    out = Soup()
    v, c, n = s.verts(), np.concatenate(s.c), np.concatenate(s.n)
    for f in s.f:
        if f.shape[1] != 4:
            out.add(v[f].reshape(-1, 3), np.arange(f.size).reshape(f.shape), c[f].reshape(-1, 4), n=n[f].reshape(-1, 3))
            continue
        for q in f:
            p = v[q].astype(float)
            nu = max(1, math.ceil(max(np.linalg.norm(p[1] - p[0]), np.linalg.norm(p[2] - p[3])) / step))
            nv = max(1, math.ceil(max(np.linalg.norm(p[3] - p[0]), np.linalg.norm(p[2] - p[1])) / step))
            if nu * nv == 1:
                out.add(p, [[0, 1, 2, 3]], c[q], n=n[q])
                continue
            u, w = np.meshgrid(np.linspace(0, 1, nu + 1), np.linspace(0, 1, nv + 1))
            u, w = u.ravel()[:, None], w.ravel()[:, None]
            mix = lambda a: a[0] * (1 - u) * (1 - w) + a[1] * u * (1 - w) + a[2] * u * w + a[3] * (1 - u) * w
            i, j = np.meshgrid(np.arange(nu), np.arange(nv))
            k = (j * (nu + 1) + i).ravel()
            out.add(mix(p), np.stack([k, k + 1, k + nu + 2, k + nu + 1], 1), mix(c[q].astype(float)), n=mix(n[q].astype(float)))
    return out


def floors(s, x0, x1, up, y0, y1, col, step=3.3):
    """A strip of floor that climbs with the land."""
    ys = np.linspace(y0, y1, max(1, round((y1 - y0) / step)) + 1)
    for a, b in zip(ys, ys[1:]):
        n = np.array([0, -(floor_(b) - floor_(a)), b - a])
        quad(s, (x0, a, floor_(a) + up), (x1, a, floor_(a) + up), (x1, b, floor_(b) + up), (x0, b, floor_(b) + up), col, n / np.linalg.norm(n))


def skirt(s, sg, x0, x1, z0, z1, y0, y1, col):
    """A low step along a side wall, climbing with the floor: its top and the face to the hall."""
    floors(s, *sorted((sg * x0, sg * x1)), z1, y0, y1, col)
    ys = np.linspace(y0, y1, max(1, round((y1 - y0) / 3.3)) + 1)
    for a, b in zip(ys, ys[1:]):
        quad(s, (sg * x0, a, floor_(a) + z0), (sg * x0, b, floor_(b) + z0), (sg * x0, b, floor_(b) + z1), (sg * x0, a, floor_(a) + z1), tint(col, 0.94), (-sg, 0, 0))


def side(q, lo, i, flip):
    """One side wall of bay i in its own frame: x along the hall, its face at y = 0 looking to -y, y grows into the rock."""
    y0, y1 = i * BAY, (i + 1) * BAY
    mid = (y0 + y1) / 2
    x0, x1, m = (y0, y1, mid) if flip else (-y1, -y0, -mid)
    f = floor_(mid)
    n = 5 if lo else 12
    if i in KNIGHTS:
        foot, spring, hw = f + 0.95, f + 5.0, 1.95
        spring = min(spring, 13.6)
        window_wall(q, x0, x1, SPRING, m, hw, foot, spring, NICHE - W, n)
        back = NICHE - W
        quad(q, (m - hw, back, foot), (m + hw, back, foot), (m + hw, back, spring + hw), (m - hw, back, spring + hw), tint(STONE, 0.86), (0, -1, 0))
        if not lo:
            arc(q, m, spring, hw, hw + 0.3, -0.14, 0, PALE, n=12)
            arc(q, m, spring, hw + 0.3, hw + 0.42, -0.18, 0, GOLD, n=12)
            if spring + hw < 14.4:
                star(q, (m, -0.05, spring + hw + 1.0), 0.55, GOLD)
    elif i in WINDOWS:
        foot, spring, hw = f + 1.3, 13.4, 2.3
        window_wall(q, x0, x1, SPRING, m, hw, foot, spring, 2.3, n)
        # A rail in the opening: one looks out over the land, one does not fall out.
        brick(q, I, m - hw, m + hw, 0.9, 1.3, foot, foot + 0.16, PALE)
        brick(q, I, m - hw, m + hw, 0.85, 1.35, foot + 0.86, foot + 1.02, PALE)
        if not lo:
            for k in range(8):
                spin(q, [(0.13, foot + 0.16), (0.08, foot + 0.3), (0.14, foot + 0.5), (0.08, foot + 0.86)], 6, PALE, (m - hw + 0.3 + k * 0.572, 1.1, 0))
            arc(q, m, spring, hw, hw + 0.34, -0.16, 0, PALE, n=12)
            arc(q, m, spring, hw + 0.34, hw + 0.48, -0.2, 0, GOLD, n=12)
            brick(q, I, m - hw - 0.5, m + hw + 0.5, -0.3, 0, foot - 0.3, foot, PALE)
    else:
        quad(q, (x0, 0, -1), (x1, 0, -1), (x1, 0, SPRING), (x0, 0, SPRING), STONE, (0, -1, 0))
        if not lo:
            z = 15.6
            banner(q, turned(0, m, -0.12), 0, z, 3.0, min(8.6, z - f - 3.9))
    if not lo:
        # The cornice the vault stands on.
        for z0, z1, o, c in ((16.5, 16.62, 0.22, GOLD), (16.62, 17.2, 0.16, BLUE), (17.2, 17.32, 0.22, GOLD), (17.32, SPRING, 0.34, PALE)):
            brick(q, I, x0, x1, -o, 0, z0, z1, c)


def window_wall(s, x0, x1, top, m, hw, foot, spring, deep, n):
    """A wall with one round-headed opening, `deep` through."""
    q = lambda xa, xb, za, zb, zt: quad(s, (xa, 0, za), (xb, 0, zb), (xb, 0, zt), (xa, 0, zt), STONE, (0, -1, 0))
    q(x0, m - hw, -1, -1, top)
    q(m + hw, x1, -1, -1, top)
    q(m - hw, m + hw, -1, -1, foot)
    a = np.linspace(math.pi, 0, n + 1)
    px, pz = m + hw * np.cos(a), spring + hw * np.sin(a)
    rc = tint(PALE, 0.95)
    for i in range(n):
        q(px[i], px[i + 1], pz[i], pz[i + 1], top)
        k = np.array([-(math.cos(a[i]) + math.cos(a[i + 1])), 0, -(math.sin(a[i]) + math.sin(a[i + 1]))])
        quad(s, (px[i], 0, pz[i]), (px[i + 1], 0, pz[i + 1]), (px[i + 1], deep, pz[i + 1]), (px[i], deep, pz[i]), rc, k / np.linalg.norm(k))
    quad(s, (m - hw, 0, foot), (m + hw, 0, foot), (m + hw, deep, foot), (m - hw, deep, foot), rc, (0, 0, 1))
    for sg in (-1, 1):
        x = m + sg * hw
        quad(s, (x, 0, foot), (x, deep, foot), (x, deep, spring), (x, 0, spring), rc, (-sg, 0, 0))


def vault(s, lo, i):
    """One bay of the barrel: night blue with gold stars, in some a square eye to the sky."""
    y0, y1 = i * BAY, (i + 1) * BAY
    n = 6 if lo else 14
    a = np.linspace(0, math.pi, n + 1)
    rows = [y0, y0 + 3.25, y0 + 6.65, y1]
    mid = (rows[1] + rows[2]) / 2
    skip = {n // 2 - 1, n // 2} if i in OPEN else set()
    at = lambda t, r=W: (r * math.cos(t), SPRING + r * math.sin(t))
    for j in range(n):
        (xa, za), (xb, zb) = at(a[j]), at(a[j + 1])
        k = (a[j] + a[j + 1]) / 2
        nn = (-math.cos(k), 0, -math.sin(k))
        for r, (ya, yb) in enumerate(zip(rows, rows[1:])):
            if r == 1 and j in skip:
                continue
            quad(s, (xa, ya, za), (xb, ya, zb), (xb, yb, zb), (xa, yb, za), PALE if lo else NIGHT, nn)
    if i in OPEN:
        hx = W * math.cos(a[n // 2 - 1])
        z0, z1 = SPRING + W * math.sin(a[n // 2 - 1]) - 0.05, 29.6
        for (xa, ya), (xb, yb), nn in (((-hx, rows[1]), (hx, rows[1]), (0, 1, 0)), ((-hx, rows[2]), (hx, rows[2]), (0, -1, 0)), ((-hx, rows[1]), (-hx, rows[2]), (1, 0, 0)), ((hx, rows[1]), (hx, rows[2]), (-1, 0, 0))):
            quad(s, (xa, ya, z0), (xb, yb, z0), (xb, yb, z1), (xa, ya, z1), PALE, nn)
        if not lo:
            for (x0, x1, ya, yb) in ((-hx - 0.3, hx + 0.3, rows[1] - 0.3, rows[1] + 0.06), (-hx - 0.3, hx + 0.3, rows[2] - 0.06, rows[2] + 0.3), (-hx - 0.3, -hx + 0.06, rows[1], rows[2]), (hx - 0.06, hx + 0.3, rows[1], rows[2])):
                brick(s, I, x0, x1, ya, yb, z0 - 0.12, z0 + 0.5, GOLD)
                quad(s, (x0, ya, z0 - 0.12), (x1, ya, z0 - 0.12), (x1, yb, z0 - 0.12), (x0, yb, z0 - 0.12), GOLD, (0, 0, -1))
        # A star of gold bars closes it: its shadow lies on the floor.
        for t in range(4):
            c, q = math.cos(t * math.pi / 4), math.sin(t * math.pi / 4)
            ln = hx * (1 if t % 2 == 0 else 1.41)
            brick(s, turned(45 * t, 0, mid), -ln, ln, -0.06, 0.06, 28.9, 29.05, GOLD)
            quad(s, *[(x * c - y * q, mid + x * q + y * c, 28.9) for x, y in ((-ln, -0.06), (ln, -0.06), (ln, 0.06), (-ln, 0.06))], GOLD, (0, 0, -1))
    if lo:
        return
    rnd = np.random.default_rng(40 + i)
    for _ in range(44):
        t, y, r = rnd.uniform(0.12, math.pi - 0.12), rnd.uniform(y0 + 1.1, y1 - 1.1), rnd.uniform(0.1, 0.27)
        x, z = at(t, W - 0.07)
        if i in OPEN and abs(x) < 2.1 and abs(y - mid) < 2.3:
            continue
        e, o = np.array([-math.sin(t), 0, math.cos(t)]), np.array([0, 1.0, 0])
        nn = np.array([-math.cos(t), 0, -math.sin(t)])
        for u, w in ((e, o), (o, -e)):
            p = np.array([x, y, z])
            s.add([p + u * r, p + w * r * 0.26, p - u * r, p - w * r * 0.26], [[0, 1, 2, 3]], (*srgb(0xFFE08A), 0.0), n=np.tile(nn, (4, 1)))


LANTERNS = [(sg, i * BAY) for i in range(1, 10, 2) for sg in (-1, 1)]


def rib(s, g, lo, i):
    """The arch between two bays, on piers with a claw of ivory each."""
    y = i * BAY
    f = floor_(y)
    t = 0.75
    for sg in (-1, 1):
        x0, x1 = sorted((sg * PIER, sg * (W + 0.1)))
        if lo:
            brick(s, I, x0, x1, y - t, y + t, f - 1.2, SPRING, STONE)
            continue
        brick(s, I, x0, x1, y - t, y + t, f - 1.2, SPRING, STONE)
        a, b = sorted((sg * (PIER - 0.14), sg * W))
        brick(s, I, a, b, y - t - 0.16, y + t + 0.16, f - 1.2, f + 1.1, PALE)
        brick(s, I, a, b, y - t - 0.1, y + t + 0.1, 15.9, 16.5, BLUE)
        a, b = sorted((sg * (PIER - 0.24), sg * W))
        brick(s, I, a, b, y - t - 0.2, y + t + 0.2, 16.5, 16.75, GOLD)
        brick(s, I, a, b, y - t - 0.2, y + t + 0.2, 16.75, SPRING, PALE)
        horn(s, (sg * (PIER + 0.1), y, SPRING - 0.1), (-sg, 0), 2.7, 0.34, IVORY, bend=0.42, n=6)
        if (sg, y) in LANTERNS:
            z = f + 4.4
            x = sg * (PIER - 0.62)
            brick(s, I, *sorted((x, sg * PIER)), y - 0.05, y + 0.05, z + 1.02, z + 1.14, GOLD)
            spin(s, [(0.34, z + 0.72), (0.1, z + 1.0), (0.04, z + 1.2)], 6, GOLD, (x, y, 0), smooth_=False)
            spin(s, [(0.001, z - 0.3), (0.2, z - 0.05), (0.26, z + 0.02)], 6, GOLD, (x, y, 0), smooth_=False)
            spin(g, [(0.2, z), (0.3, z + 0.35), (0.28, z + 0.74)], 6, WARM, (x, y, 0), smooth_=False)
    n = 8 if lo else 20
    r = PIER
    arc(s, 0, SPRING, r, W + 0.12, y - t, y + t, tint(PALE, 0.97), n=n)
    if not lo:
        for o in (-1, 1):
            a, b = sorted((y + o * t, y + o * (t + 0.05)))
            arc(s, 0, SPRING, r + 0.16, r + 0.42, a, b, BLUE, n=n)
            arc(s, 0, SPRING, r + 0.04, r + 0.12, a, b, GOLD, n=n)


def light(s):
    """What comes in at both ends, through the eyes in the vault and the windows, and from the lanterns: in the colours."""
    p, n = s.verts().astype(float), np.concatenate(s.n).astype(float)
    x, y, z = p.T
    low = np.array([floor_(v) for v in y])
    got = (0.29 + 0.05 * n[:, 2])[:, None] * np.array([0.86, 0.9, 1.08])
    got += (0.5 * np.exp(-np.clip(y, 0, None) / 11))[:, None] * np.array([0.95, 0.98, 1.0])
    got += (0.68 * np.exp(-np.clip(LONG - y, 0, None) / 17))[:, None] * np.array([1.05, 0.98, 0.86])
    for i in OPEN:
        m = i * BAY + 4.95
        d = np.array([0, m, 27.0]) - p
        ln = np.linalg.norm(d, axis=1)
        face = np.clip((n * d).sum(1) / np.maximum(ln, 1e-3), 0, 1)
        # The beam widens on its way down; round it the walls catch what it scatters.
        wide = 2.4 + 0.12 * (27 - z)
        beam = np.exp(-(((x / wide) ** 2 + ((y - m) / wide) ** 2))) * np.clip(n[:, 2], 0, 1) * 0.55
        near = 0.42 * (0.35 + 0.65 * face) / (1 + ((y - m) / 5.5) ** 2) * (0.55 + 0.45 * np.clip((z - low) / 16, 0, 1))
        got += (beam + near)[:, None] * np.array([1.0, 0.95, 0.84])
    for sg, m in LANTERNS:
        d = np.array([sg * 5.5, m, floor_(m) + 4.8]) - p
        ln = np.linalg.norm(d, axis=1)
        face = np.clip((n * d).sum(1) / np.maximum(ln, 1e-3), 0, 1) * 0.7 + 0.3
        got += (0.62 * face / (1 + (ln / 3.0) ** 2.6))[:, None] * np.array([1.0, 0.7, 0.4])
    c = np.concatenate(s.c).astype(float)
    c[:, :3] = np.clip(c[:, :3] * got, 0, 1)
    s.c = np.split(c.astype(np.float32), np.cumsum([len(q) for q in s.c])[:-1])


def hall():
    for tag in ("", "-lite"):
        lo = bool(tag)
        s, g = Soup(), Soup()
        # Through Highbell's front, then up through the rock.
        quad(s, (-12.6, -14.8, 0.012), (12.6, -14.8, 0.012), (12.6, 0, 0.012), (-12.6, 0, 0.012), SLAB, (0, 0, 1))
        floors(s, -NICHE, NICHE, 0.07, 0, LONG + 0.6, SLAB)
        quad(s, (-NICHE, 0, -0.2), (NICHE, 0, -0.2), (NICHE, 0, 0.07), (-NICHE, 0, 0.07), PALE, (0, -1, 0))
        if not lo:
            for sg in (-1, 1):
                for r0, r1, c in ((3.55, 3.65, GOLD), (3.65, 4.15, BLUE), (4.15, 4.25, GOLD)):
                    floors(s, *sorted((sg * r0, sg * r1)), 0.085, 0.6, LONG - 0.6, c)
            for i in range(10):
                y = i * BAY + 4.95
                up = floor_(y) + 0.1
                slope = (floor_(y + 0.5) - floor_(y - 0.5))
                for k, c, o in ((1.5, BLUE, 0.0), (1.2, GOLD, 0.008), (1.02, PALE, 0.016), (0.5, BLUE, 0.024)):
                    v = [(dx * k, y + dy * k, up + o + dy * k * slope) for dx, dy in ((0.72, 0), (0, 1), (-0.72, 0), (0, -1))]
                    quad(s, *v, c, (0, 0, 1))
        for sg in (-1, 1):
            # The step along the wall: guards sit on it when nobody looks.
            skirt(s, sg, W - 0.42, W + 0.02, 0, 0.5, 0, LONG, PALE)
            for i in range(10):
                q = Soup()
                side(q, lo, i, sg < 0)
                s.merge(q, turned(90 if sg < 0 else -90, sg * W, 0))
        for i in range(10):
            vault(s, lo, i)
            if i:
                rib(s, g, lo, i)
        # The wall between Highbell's front and the hall.
        q = Soup()
        arch_wall(q, -14, 14, -1, 27.5, 0, 0.9, [(0, W, SPRING)], STONE, 8 if lo else 24, False)
        if not lo:
            archivolt(q, W, SPRING, 0, 0.8)
        s.merge(q)
        if not lo:
            s = cut(s, 3.4)
        light(s)
        h.put("hb-hall" + tag, s)
        if not lo:
            h.put("hb-hall-glow", g)


def westgate():
    """What one sees of it from outside: a roof to walk on, and to the west the gate through which the capital comes into view."""
    for tag in ("", "-lite"):
        lite = bool(tag)
        s = Soup()
        top, half, end_ = 29.6, 10.6, 97.0
        # The roof, open over the eyes of the vault.
        hx, holes = 1.72, [(i * BAY + 3.25, i * BAY + 6.65) for i in OPEN]
        ys = [0.0] + [v for hole in holes for v in hole] + [end_]
        for k, (a, b) in enumerate(zip(ys, ys[1:])):
            if k % 2:
                for sg in (-1, 1):
                    quad(s, (sg * hx, a, top), (sg * half, a, top), (sg * half, b, top), (sg * hx, b, top), SLAB, (0, 0, 1))
                for x0, x1, y0, y1 in ((-hx - 0.45, hx + 0.45, a - 0.45, a), (-hx - 0.45, hx + 0.45, b, b + 0.45), (-hx - 0.45, -hx, a, b), (hx, hx + 0.45, a, b)):
                    brick(s, I, x0, x1, y0, y1, top, top + 0.8, PALE)
            else:
                quad(s, (-half, a, top), (half, a, top), (half, b, top), (-half, b, top), SLAB, (0, 0, 1))
        for deg, sg in ((90, 1), (-90, -1)):
            q = Soup()
            x0, x1 = (0, end_) if sg > 0 else (-end_, 0)
            w0, w1 = (8 * BAY, end_) if sg > 0 else (-end_, -8 * BAY)
            r0, r1 = (0, 8 * BAY) if sg > 0 else (-8 * BAY, 0)
            quad(q, (r0, 0, 8), (r1, 0, 8), (r1, 0, top), (r0, 0, top), STONE, (0, -1, 0))
            # Where the rock has fallen away the wall is thinner, and has windows.
            holes_ = [(sg * (i * BAY + 4.95), 2.3, floor_(i * BAY + 4.95) + 1.3, 13.4) for i in WINDOWS]
            at = w0
            for m, hw, foot, spring in sorted(holes_):
                f = lambda a, b, za, zb, zt: quad(q, (a, 1.6, za), (b, 1.6, zb), (b, 1.6, zt), (a, 1.6, zt), STONE, (0, -1, 0))
                f(at, m - hw, -8, -8, 21)
                f(m - hw, m + hw, -8, -8, foot)
                a = np.linspace(math.pi, 0, (5 if lite else 12) + 1)
                px, pz = m + hw * np.cos(a), spring + hw * np.sin(a)
                for i in range(len(a) - 1):
                    f(px[i], px[i + 1], pz[i], pz[i + 1], 21)
                if not lite:
                    arc(q, m, spring, hw, hw + 0.4, 1.4, 1.6, PALE, n=12)
                    arc(q, m, spring, hw + 0.4, hw + 0.9, 1.45, 1.6, BLUE, n=12)
                    brick(q, I, m - hw - 0.5, m + hw + 0.5, 1.2, 1.6, foot - 0.35, foot, PALE)
                at = m + hw
            quad(q, (at, 1.6, -8), (w1, 1.6, -8), (w1, 1.6, 21), (at, 1.6, 21), STONE, (0, -1, 0))
            quad(q, (w0, 0, 21), (w1, 0, 21), (w1, 0, top), (w0, 0, top), STONE, (0, -1, 0))
            quad(q, (w0, 0, 21), (w1, 0, 21), (w1, 1.6, 21), (w0, 1.6, 21), tint(STONE, 0.7), (0, 0, -1))
            x = sg * 8 * BAY
            quad(q, (x, 0, -8), (x, 1.6, -8), (x, 1.6, 21), (x, 0, 21), STONE, (sg, 0, 0))
            for i in range(8, 10):
                x = sg * (i * BAY + (0.6 if i == 8 else 0))
                brick(q, I, x - 0.8, x + 0.8, -0.9, 1.7, -8, 12, STONE)
                quad(q, (x - 0.8, -0.9, 12), (x + 0.8, -0.9, 12), (x + 0.8, 1.6, 16), (x - 0.8, 1.6, 16), PALE, (0, -0.8, 0.5))
            if lite:
                brick(q, I, x0, x1, -0.3, 0.4, top - 1.2, top + 1.1, PALE)
            else:
                brick(q, I, x0, x1, -0.16, 0.1, top - 1.6, top - 1.0, BLUE)
                brick(q, I, x0, x1, -0.24, 0.1, top - 1.72, top - 1.6, GOLD)
                brick(q, I, x0, x1, -0.4, 0.5, top - 1.0, top + 0.1, PALE)
                brick(q, I, x0, x1, -0.2, 0.3, top + 0.1, top + 0.95, STONE)
                brick(q, I, x0, x1, -0.3, 0.4, top + 0.95, top + 1.15, PALE)
                for i in range(0, 11):
                    x = sg * min(end_ - 0.6, i * BAY + 0.6)
                    brick(q, I, x - 0.55, x + 0.55, -0.5, 0.6, top + 0.1, top + 1.5, PALE)
            s.merge(q, turned(deg, sg * half, 0))
        # The west front, in a frame of its own: it looks to -y, z = 0 is the terrace.
        q = Soup()
        r, spring, wall_, deep = W, SPRING - 10, 25.0, 4.6
        arch_wall(q, -11.2, 11.2, -12, wall_, 0, deep, [(0, r, spring)], STONE, 10 if lite else 28)
        if lite:
            arc(q, 0, spring, r, r + 2.3, -0.3, 0, BLUE, n=10)
            brick(q, I, -11.2, 11.2, -0.5, 0.3, wall_ - 0.4, wall_ + 1.2, PALE)
        else:
            out = archivolt(q, r, spring, 0, 1.2, 36)
            for sg in (-1, 1):
                a, b = sorted((sg * r, sg * out))
                box(q, a, b, -0.45, 0, 0, spring, STONE, 0.05)
                box(q, a - 0.08, b + 0.08, -0.55, 0, spring - 1.0, spring - 0.15, BLUE, 0.03)
                box(q, a - 0.12, b + 0.12, -0.65, 0, -0.3, 0.9, PALE, 0.06)
                horn(q, (sg * 9.6, 0.4, wall_ + 1.0), (sg * 0.35, -1), 6.4, 0.85, IVORY)
            bands(q, -11.0, 11.0, 0, 0.5, wall_ - 1.9, 0.5)
            for deg in (0, 180):
                battlement(q, turned(deg, 0, deep if deg else 0), 19.0, wall_, out=0.8, deep=deep / 2, k=0.9)
            for u in np.arange(-5.4, 5.5, 1.35):
                up = spring + math.sqrt(r * r - u * u) + 0.1
                low = 11.4 + 0.4 * abs(u) / 6
                if up > low + 0.5:
                    brick(q, turned(0, u, 1.4), -0.16, 0.16, -0.16, 0.16, low, up, IRON)
                    spin(q, [(0.001, low - 1.0), (0.27, low)], 4, IRON, (u, 1.4, 0), smooth_=False)
            a = math.sqrt(r * r - (12.6 - spring) ** 2)
            brick(q, turned(0, 0, 1.4), -a, a, -0.11, 0.11, 12.45, 12.75, IRON)
        arms(q, 0, 20.4, 1.02, lite)
        for sg in (-1, 1):
            t = Soup()
            drum(t, 0, 5.1, 31.0 if sg > 0 else 35.0, lite)
            cloth(t, 0, -5.5, 21.5, 3.2, 12.0, lite)
            q.merge(t, turned(0, sg * 15.6, 2.2))
        s.merge(q, turned(180, 0, LONG + 1.6, 10))
        h.put("hb-westgate" + tag, s)


def terrace():
    """The wall round the first view, 40.4 m across, open to the hall (+x) and to the King's Road (-x)."""
    for tag in ("", "-lite"):
        lite = bool(tag)
        s = Soup()
        R, step = 20.3, math.radians(9)
        for i in range(40):
            a = i * step
            mid = a + step / 2
            x, y = math.cos(mid) * R, math.sin(mid) * R
            if x > 10.5 or (x < 0 and abs(y + 1.5) < 10.2):
                continue
            long = 2 * R * math.sin(step / 2) + 0.05
            M = turned(math.degrees(mid) + 90, x, y)
            if lite:
                brick(s, M, -long / 2, long / 2, -0.35, 0.35, -2.2, 1.15, STONE)
                continue
            brick(s, M, -long / 2, long / 2, -0.4, 0.4, -2.2, 0.12, STONE)
            brick(s, M, -long / 2, long / 2, -0.44, 0.44, 0.12, 0.3, BLUE)
            for k in range(4):
                q = Soup()
                spin(q, [(0.16, 0.3), (0.1, 0.45), (0.18, 0.66), (0.1, 0.96)], 6, PALE)
                s.merge(q, M @ turned(0, -long / 2 + 0.62 + k * 0.66, 0))
            brick(s, M, -long / 2, long / 2, -0.38, 0.38, 0.96, 1.18, PALE)
            for e in (a, a + step):
                P = turned(math.degrees(e) + 90, math.cos(e) * R, math.sin(e) * R)
                brick(s, P, -0.42, 0.42, -0.5, 0.5, -2.2, 1.45, STONE)
                brick(s, P, -0.5, 0.5, -0.58, 0.58, 1.45, 1.62, PALE)
        h.put("hb-terrace" + tag, s)


def make():
    for one in (span, mast, end, cupola, barbican, bellarch, toll, hall, westgate, terrace):
        one()
