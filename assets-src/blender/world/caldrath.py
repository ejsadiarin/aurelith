"""Caldrath, the kingdom of knights (#265): blender -b -P caldrath.py -- <raw.glb> [preview.png]

The capital's houses after the approved sheet: worn pale stone below, timber and plaster above, steep blue-grey roofs.
Fronts face -y, z up, the house's middle at x = y = 0, the street at z = 0; walls go 3 m down for sloping ground.
Vertex colour alpha names the surface for src/world/anime/masonry.ts (see highbell.py). Parts: `cd-*` the house,
`cd-*-glass` its panes.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import numpy as np

import caldrath_bloom as bloom
import caldrath_goods as goods
import highbell as hb
import kit
from build import beam as raw_beam, shade
from highbell import arc, arch_wall, box, mark, quad, spin
from kit import Soup, srgb

ARGS = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
STONE = (*srgb(0xE3D3B4), 1.0)
QUOIN = (*srgb(0xF0E4CB), 0.0)
SILL = (*srgb(0xE9DCC2), 0.0)
# 0.06: plaster, which each house wears in a colour of its own (masonry.ts).
PLASTER = (*srgb(0xF1E3C6), 0.06)
TIMBER = (*srgb(0x6E452B), 0.0)
TIMBER_L = (*srgb(0x85573A), 0.0)
SLATE = (*srgb(0x5B7096), 0.25)
RIDGE = (*srgb(0x47587A), 0.0)
LEAD = (*srgb(0x55617A), 0.0)
DOOR = (*srgb(0x7B4A2A), 0.0)
IRON = (*srgb(0x3C3A40), 0.0)
WARM = (*srgb(0xFFC978), 0.0)
BRASS = (*srgb(0xD9A441), 0.0)
# The alpha that tells a pane with a room behind it.
ROOM = 0.3
AWNING = (*srgb(0x9C2F3C), 0.0)
AWNING_L = (*srgb(0xD9B98A), 0.0)
POT = (*srgb(0xB4683F), 0.0)
RED = srgb(0xD2453C)
WHITE = srgb(0xF6F0E4)
PINK = srgb(0xE58AA0)

METALS = (0x3C3A40, 0xD9A441, 0xE2AC47, 0xAEB8C6, 0x6C7686, 0xD6DDE5, 0xB2BBC7, 0x6A7280, 0x2B2D34, 0xE0B252, 0xA9733C, 0x6E7480, 0x474A53, 0xC3CAD2, 0xE6ECF4, 0x8C95A4, 0xC9D0DA, 0x59606C, 0x8F9CB0, 0x343943, 0x3A3F4A, 0xDDE3EA)
PAINTS = set()  # what a front's carved wood is painted with: wood all the same
HIDES = (0x5B2A2A, 0x2C3A63, 0x3C4A2C, 0x2A2320)
WOODS = (0x4A2F22, 0x6B4530, 0x6E452B, 0x85573A, 0x6B4429, 0x94633A, 0x4B2E1E, 0xB98A58, 0x8A6A4A)


def stuffs(s, hides=()):
    """Paint that has a metal's, a hide's or a wood's colour is one, however much lighter or darker: the builders need not say so
    (alpha 4/255, 6/255; wood 1/255 to 3/255, its grain along the longest edge)."""
    if not s.v:
        return
    col, v = np.concatenate(s.c).copy(), s.verts()
    plain = col[:, 3] < 1e-6
    rgb = lambda h: h if isinstance(h, tuple) else srgb(h)
    way = col[:, :3] / np.maximum(np.linalg.norm(col[:, :3], axis=1, keepdims=True), 1e-6)
    like = lambda h: plain & (np.abs(way - np.array(rgb(h)) / np.linalg.norm(rgb(h))).max(1) < 0.0035)
    grain, long = np.full(len(v), 3 / 255), np.zeros(len(v))
    for part in s.f:
        f = np.atleast_2d(part)
        for a, b in zip(f.T, np.roll(f, -1, 1).T):
            d = np.abs(v[b] - v[a])
            k, n = d.max(1), (np.array([1, 2, 3]) / 255)[d.argmax(1)]
            for i in (*f.T,):
                more = k > long[i]
                long[i[more]], grain[i[more]] = k[more], n[more]
    for h in (*WOODS, *PAINTS):
        m = like(h)
        col[m, 3] = grain[m]
    for names, tag in ((METALS, 4 / 255), (hides, 6 / 255)):
        for h in names:
            col[like(h), 3] = tag
    s.c = [col.astype(np.float32)]


def put(name, s):
    """A piece of its own in the file; its wood and metal marked as such (panes and coals are neither)."""
    if not name.endswith(("-glass", "-bloom", "-warm", "-water", "-block")):
        stuffs(s)
    return hb.put(name, s)


_near = put


def turned(deg, x=0.0, y=0.0, z=0.0):
    a = math.radians(deg)
    c, q = math.cos(a), math.sin(a)
    return np.array([[c, -q, 0, x], [q, c, 0, y], [0, 0, 1, z], [0, 0, 0, 1.0]])


def stick(s, a, b, wide, tall, col):
    """A plain squared bar from a to b, five faces' worth of triangles: for what is thin. Its long edges are drawn by tone."""
    a, b = np.array(a, float), np.array(b, float)
    d = b - a
    ln = np.linalg.norm(d)
    d = d / ln
    side = np.cross(d, [0, 0, 1.0])
    side = np.array([1.0, 0, 0]) if np.linalg.norm(side) < 1e-3 else side / np.linalg.norm(side)
    up = np.cross(side, d)
    for n, k, u, v in ((side, wide, up, tall), (-side, wide, up, tall), (up, tall, side, wide), (-up, tall, side, wide)):
        c = n * k / 2
        e = u * v / 2
        quad(s, a + c - e, b + c - e, b + c + e, a + c + e, (*shade(col[:3], 1.0 + 0.1 * n[2]), col[3]), n)
    for p, sg in ((a, -1), (b, 1)):
        e, g = side * wide / 2, up * tall / 2
        quad(s, p - e - g, p + e - g, p + e + g, p - e + g, col, d * sg)


def timber(s, a, b, t=0.22, col=TIMBER, depth=None):
    if t < 0.215:
        return stick(s, a, b, depth or t, t, col)
    q = Soup()
    raw_beam(q, a, b, (depth or t, t), col[:3], bevel=0.025)
    mark(q, 0.0)
    s.merge(q)


def bar(s, x0, x1, y0, y1, z0, z1, col, _bevel=0):
    """An upright box without worn edges."""
    c = ((x0 + x1) / 2, (y0 + y1) / 2)
    stick(s, (*c, min(z0, z1)), (*c, max(z0, z1)), abs(x1 - x0), abs(y1 - y0), col)


def blooms(s, x0, x1, y, z, colour, seed, k=1.0, a=0.12):
    """A full box of flowers, in sprays (caldrath_bloom.py)."""
    bloom.tuft(s, x0, x1, y, z, colour, seed, k, a)


def ivy(s, x, y, z, w, h, seed):
    bloom.climber(s, x, y, z, w, h, seed)


def room(w, x0, x1, y, z0, z1):
    """A pane one looks through: across and up in red and green, blue its own number. `paneRoom` (shopLight.ts) paints what is behind."""
    n = (x0 * 0.37 + z0 * 0.61 + y * 0.13 + 7.3) % 1.0
    w.add(np.array([(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)]), [[0, 1, 2, 3]], np.array([(0, 0, n, ROOM), (1, 0, n, ROOM), (1, 1, n, ROOM), (0, 1, n, ROOM)]), n=np.tile([0, -1.0, 0], (4, 1)))


def pane(s, w, x, y, z, wide, tall, bars=(1, 2), flowers=None, seed=0, sill=True, stone=False):
    """A window: a deep frame, warm glass behind it, bars, a sill, perhaps a flower box. y is the wall's face."""
    hw = wide / 2
    rim = QUOIN if stone else TIMBER
    r = 0.16 if stone else 0.12
    for sx in (-1, 1):
        bar(s, x + sx * hw, x + sx * (hw + r), y - 0.09, y + 0.05, z, z + tall, rim)
    bar(s, x - hw - r, x + hw + r, y - 0.1, y + 0.05, z + tall, z + tall + r * 1.25, rim)
    room(w, x - hw, x + hw, y - 0.02, z, z + tall)
    for i in range(1, bars[0] + 1):
        q = x - hw + wide * i / (bars[0] + 1)
        bar(s, q - 0.03, q + 0.03, y - 0.06, y, z, z + tall, TIMBER)
    for i in range(1, bars[1] + 1):
        q = z + tall * i / (bars[1] + 1)
        bar(s, x - hw, x + hw, y - 0.05, y, q - 0.025, q + 0.025, TIMBER)
    if sill:
        box(s, x - hw - r - 0.08, x + hw + r + 0.08, y - 0.2, y, z - 0.14, z, SILL if stone else TIMBER_L, 0.03)
    if flowers is not None:
        box(s, x - hw, x + hw, y - 0.42, y - 0.14, z - 0.32, z - 0.06, TIMBER_L, 0.02)
        blooms(s, x - hw + 0.02, x + hw - 0.02, y - 0.3, z + 0.02, flowers, 300 + seed)


def door(s, w, x, y, wide=1.15, tall=2.15, steps=True):
    """A round-headed door in a stone frame, planks and iron, a step before it."""
    hw = wide / 2
    spring = tall - hw
    n = 10
    a = np.linspace(0, math.pi, n + 1)
    v = np.concatenate([[(x - hw, y - 0.03, 0), (x + hw, y - 0.03, 0)], np.stack([x + hw * np.cos(a), np.full(n + 1, y - 0.03), spring + hw * np.sin(a)], 1)])
    if put is not _near:
        # Seen from afar.
        s.add(v, [[0, 1, 2]] + [[0, 2 + i, 3 + i] for i in range(n)], (*DOOR[:3], 3 / 255), n=np.tile([0, -1.0, 0], (len(v), 1)))
    else:
        s.add(v, [[0, 1, 2]] + [[0, 2 + i, 3 + i] for i in range(n)], (*shade(DOOR[:3], 0.16), 3 / 255), n=np.tile([0, -1.0, 0], (len(v), 1)))
        rnd = np.random.default_rng(int(abs(x * 31 + tall * 100)) + 5)
        k = np.cumsum(rnd.uniform(0.8, 1.25, max(5, round(wide / 0.2))))
        k = x - hw + wide * np.concatenate([[0], k / k[-1]])
        up = lambda q: spring + math.sqrt(max(0, hw * hw - (q - x) ** 2))
        for p, q in zip(k, k[1:]):
            p, q = p + 0.006, q - 0.006
            at, tone = y - 0.055 - rnd.uniform(0, 0.008), (*shade(DOOR[:3], rnd.uniform(0.72, 1.14)), 3 / 255)
            line = [(p, 0.03), (q, 0.03), *[(u, up(u) - 0.012) for u in np.linspace(q, p, 4)]]
            s.add([(a, at, b) for a, b in line], [[0, i, i + 1] for i in range(1, 5)], tone, n=np.tile([0, -1.0, 0], (6, 1)))
            for u, sg in ((p, -1), (q, 1)):
                quad(s, (u, at, 0.03), (u, y - 0.03, 0.03), (u, y - 0.03, up(u) - 0.012), (u, at, up(u) - 0.012), (*shade(tone[:3], 0.6), 3 / 255), (sg, 0, 0))
        for z in (0.42, 1.38):
            e = x + hw * 0.6
            box(s, x - hw + 0.02, e, y - 0.082, y - 0.05, z, z + 0.075, IRON, 0.008)
            for sg in (-1, 1):
                stick(s, (e - 0.02, y - 0.072, z + 0.037), (e + hw * 0.16, y - 0.072, z + 0.037 + sg * 0.08), 0.026, 0.02, IRON)
            for u in np.linspace(x - hw + 0.08, e - 0.06, 5):
                box(s, u - 0.016, u + 0.016, y - 0.1, y - 0.07, z + 0.022, z + 0.054, IRON, 0.008)
        hx = x + hw * 0.72
        box(s, hx - 0.05, hx + 0.05, y - 0.075, y - 0.05, 0.88, 1.12, IRON, 0.008)
        ring = [(hx + math.cos(a) * 0.06, y - 0.1, 0.99 + math.sin(a) * 0.06) for a in np.linspace(0, math.tau, 11)]
        for p, q in zip(ring, ring[1:]):
            stick(s, p, q, 0.018, 0.018, BRASS)
    # Voussoirs, each stone a little different.
    m = 9
    for i in range(m):
        b0, b1 = math.pi * i / m + 0.015, math.pi * (i + 1) / m - 0.015
        out = 0.36 if i == m // 2 else 0.29
        arc(s, x, spring, hw, hw + out, y - (0.17 if i == m // 2 else 0.12), y + 0.02, (*shade(QUOIN[:3], 0.92 + 0.1 * ((i * 7) % 3) / 2), 0.0), b0, b1, 2)
    for sx in (-1, 1):
        z = 0.0
        k = 0
        while z < spring - 0.05:
            h = min(0.42, spring - z)
            box(s, x + sx * hw, x + sx * (hw + (0.36 if k % 2 else 0.25)), y - 0.12, y + 0.02, z + 0.01, z + h - 0.01, (*shade(QUOIN[:3], 0.93 + 0.05 * (k % 3)), 0.0), 0.025)
            z += h
            k += 1
    if steps:
        box(s, x - hw - 0.35, x + hw + 0.35, y - 0.75, y, -0.3, 0.09, SILL, 0.05)


def lamp_panes(w, x, y, r0, z0, r1, z1, n=6, turn=0.0):
    """The glass of a lantern, side by side: across and up in red and green, so that `lampPane` (shopLight.ts) can set a candle behind it. Alpha 0.15."""
    for i in range(n):
        a, b = turn + i * math.tau / n, turn + (i + 1) * math.tau / n
        v = np.array([(x + math.cos(t) * r, y + math.sin(t) * r, z) for t, r, z in ((a, r0, z0), (b, r0, z0), (b, r1, z1), (a, r1, z1))])
        m = (a + b) / 2
        own = (i * 0.37 + z0 * 0.61) % 1.0
        w.add(v, [[0, 1, 2, 3]], np.array([(0, 0, own, 0.15), (1, 0, own, 0.15), (1, 1, own, 0.15), (0, 1, own, 0.15)]), n=np.tile([math.cos(m), math.sin(m), -0.1], (4, 1)))


def lantern(s, w, x, y, z):
    c = y - 0.42
    # The arm with its scroll and the plate on the wall.
    bar(s, x - 0.06, x + 0.06, y - 0.03, y, z + 0.28, z + 0.62, IRON)
    timber(s, (x, y, z + 0.56), (x, c, z + 0.56), 0.035, IRON)
    p = [(y - 0.03, z + 0.32), (y - 0.13, z + 0.36), (y - 0.24, z + 0.46), (y - 0.3, z + 0.54)]
    for (y0, z0), (y1, z1) in zip(p, p[1:]):
        stick(s, (x, y0, z0), (x, y1, z1), 0.022, 0.022, IRON)
    spin(s, [(0.001, 0.56), (0.022, 0.53), (0.012, 0.49)], 6, BRASS, (x, c, z))
    # Cap in two tiers, brass between, a cage of six ribs, a drop below.
    spin(s, [(0.012, 0.5), (0.05, 0.47), (0.06, 0.42)], 6, IRON, (x, c, z), smooth_=False)
    spin(s, [(0.06, 0.42), (0.075, 0.405), (0.06, 0.39)], 6, BRASS, (x, c, z), smooth_=False)
    spin(s, [(0.06, 0.39), (0.17, 0.31), (0.165, 0.29), (0.12, 0.29)], 6, IRON, (x, c, z), smooth_=False)
    lamp_panes(w, x, c, 0.085, z + 0.03, 0.12, z + 0.29)
    for i in range(6):
        a = i * math.tau / 6
        stick(s, (x + math.cos(a) * 0.088, c + math.sin(a) * 0.088, z + 0.02), (x + math.cos(a) * 0.123, c + math.sin(a) * 0.123, z + 0.3), 0.014, 0.014, IRON)
    spin(s, [(0.092, 0.035), (0.1, 0.015), (0.085, -0.01), (0.04, -0.03), (0.018, -0.06), (0.001, -0.075)], 6, IRON, (x, c, z), smooth_=False)


def quoins(s, x, y, z0, z1, sx, sy):
    """Dressed corner stones, long and short in turn."""
    z, k = z0, 0
    while z < z1 - 0.1:
        h = min(0.46, z1 - z)
        a, b = (0.62, 0.36) if k % 2 else (0.36, 0.62)
        c = (*shade(QUOIN[:3], 0.9 + 0.06 * ((k * 5) % 3)), 0.0)
        box(s, x + sx * 0.05, x - sx * a, y + sy * 0.05, y - sy * b, z + 0.012, z + h - 0.012, c, 0.035)
        z += h
        k += 1


def base(s, x0, x1, y0, y1, h):
    """The stone storey: a battered plinth, the wall, corner stones, a string course."""
    box(s, x0 - 0.12, x1 + 0.12, y0 - 0.12, y1 + 0.12, -6, 0.45, STONE, 0.07)
    box(s, x0, x1, y0, y1, 0.4, h, STONE, 0.04)
    for x, sx in ((x0, -1), (x1, 1)):
        for y, sy in ((y0, -1), (y1, 1)):
            quoins(s, x, y, 0.45, h - 0.02, sx, sy)


def framed(s, wide, z0, z1, posts, holes=(), braces=True, y=0.0):
    """One framed wall in its own plane, facing -y: sill, head, posts; braces where no window stands. The plaster is behind."""
    d = y - 0.05
    timber(s, (-wide / 2, d, z0 + 0.13), (wide / 2, d, z0 + 0.13), 0.26, depth=0.2)
    timber(s, (-wide / 2, d, z1 - 0.12), (wide / 2, d, z1 - 0.12), 0.24, depth=0.2)
    xs = sorted([-wide / 2 + 0.12, wide / 2 - 0.12, *posts])
    for x in xs:
        timber(s, (x, d, z0 + 0.1), (x, d, z1 - 0.1), 0.22, depth=0.18)
    for i, (a, b) in enumerate(zip(xs, xs[1:])):
        if any(a - 0.05 < h < b + 0.05 for h in holes):
            continue
        mid = (z0 + z1) / 2
        if braces and b - a > 0.8:
            # A swept brace, foot out.
            lo, hi = (a + 0.1, b - 0.1) if i % 2 else (b - 0.1, a + 0.1)
            timber(s, (lo, d + 0.02, z0 + 0.25), (hi, d + 0.02, z1 - 0.22), 0.17, TIMBER_L, 0.14)
        else:
            timber(s, (a, d + 0.02, mid), (b, d + 0.02, mid), 0.15, TIMBER_L, 0.14)


def gable(s, w, half, z0, rise, y, window=True, seed=0):
    """A framed gable facing -y over a wall of 2 * half: plaster, king post, collar, braces."""
    v = np.array([(-half, y, z0), (half, y, z0), (0, y, z0 + rise)])
    s.add(v, [[0, 1, 2]], PLASTER, n=np.tile([0, -1.0, 0], (3, 1)))
    d = y - 0.05
    for sx in (-1, 1):
        timber(s, (sx * half * 0.98, d, z0 + 0.06), (0, d, z0 + rise - 0.1), 0.2, depth=0.16)
    timber(s, (-half * 0.92, d, z0 + 0.12), (half * 0.92, d, z0 + 0.12), 0.24, depth=0.2)
    c = 0.5
    timber(s, (-half * (1 - c), d, z0 + rise * c), (half * (1 - c), d, z0 + rise * c), 0.18, depth=0.16)
    timber(s, (0, d, z0 + rise * c), (0, d, z0 + rise - 0.15), 0.17, depth=0.15)
    if window and half > 1.6:
        pane(s, w, 0, y, z0 + rise * 0.14, min(0.9, half * 0.34), rise * 0.3, (1, 1), sill=True)
        for sx in (-1, 1):
            timber(s, (sx * half * 0.3, d, z0 + 0.2), (sx * half * 0.3, d, z0 + rise * c), 0.16, depth=0.14)
            timber(s, (sx * half * 0.36, d + 0.02, z0 + rise * 0.42), (sx * half * 0.72, d + 0.02, z0 + 0.22), 0.14, TIMBER_L, 0.13)
    else:
        timber(s, (0, d, z0 + 0.2), (0, d, z0 + rise * c), 0.16, depth=0.14)
        for sx in (-1, 1):
            timber(s, (sx * half * 0.07, d + 0.02, z0 + rise * 0.4), (sx * half * 0.5, d + 0.02, z0 + 0.2), 0.13, TIMBER_L, 0.13)


def roof(s, x0, x1, half, z, rise, eave=0.55, verge=0.45, finial=(True, True), cy=0.0):
    """A steep roof, its ridge along x, that kicks out at the eaves; slates by the shader, boards along the verge."""
    k = eave / half
    kick = 0.3
    x0, x1 = x0 - verge, x1 + verge
    prof = [(half + eave + 0.12, z - rise * k * 0.62), (half - kick * half * 0.5, z + rise * kick * 0.5), (0.0, z + rise)]
    t = 0.2
    for sg in (-1, 1):
        for (ya, za), (yb, zb) in zip(prof, prof[1:]):
            n = np.array([0, sg * (zb - za), abs(ya - yb)])
            n = n / np.linalg.norm(n)
            # In lengths, with a breath of sag: no roof here is drawn with a ruler.
            m = 6
            xs = np.linspace(x0, x1, m + 1)
            sag = -0.07 * np.sin(np.linspace(0, math.pi, m + 1)) * (1 if (x1 - x0) > 5 else 0.4)
            for i in range(m):
                p = [(xs[i], cy + sg * ya, za + sag[i]), (xs[i + 1], cy + sg * ya, za + sag[i + 1]), (xs[i + 1], cy + sg * yb, zb + sag[i + 1]), (xs[i], cy + sg * yb, zb + sag[i])]
                quad(s, *p, SLATE, n)
            for x, e in ((x0, -1), (x1, 1)):
                quad(s, (x, cy + sg * ya, za), (x, cy + sg * yb, zb), (x, cy + sg * yb, zb - t), (x, cy + sg * ya, za - t), TIMBER_L, (e, 0, 0))
            quad(s, (x0, cy + sg * ya, za - t), (x1, cy + sg * ya, za - t), (x1, cy + sg * yb, zb - t), (x0, cy + sg * yb, zb - t), TIMBER, -n)
            for x in (x0 + 0.05, x1 - 0.05):
                timber(s, (x, cy + sg * ya, za - 0.02), (x, cy + sg * yb, zb - 0.02), 0.2, TIMBER_L, 0.1)
        ya, za = prof[0]
        quad(s, (x0, cy + sg * ya, za), (x1, cy + sg * ya, za), (x1, cy + sg * ya, za - t), (x0, cy + sg * ya, za - t), RIDGE, (0, sg, 0))
        # Rafter feet under the eaves.
        for x in np.arange(x0 + 0.4, x1 - 0.2, 0.95):
            timber(s, (x, cy + sg * (half - 0.1), z - 0.12), (x, cy + sg * (ya - 0.08), za - t - 0.04), 0.13, TIMBER)
    n = max(3, int((x1 - x0) / 0.55))
    for i in range(n):
        a = x0 + (x1 - x0) * i / n
        stick(s, (a, cy, z + rise + 0.02), (a + (x1 - x0) / n + 0.03, cy, z + rise + 0.05), 0.32, 0.2, (*shade(RIDGE[:3], 0.92 + 0.14 * ((i * 3) % 4) / 3), 0.0))
    for on, x in zip(finial, (x0 + 0.1, x1 - 0.1)):
        if on:
            spin(s, [(0.12, 0), (0.07, 0.12), (0.12, 0.22), (0.05, 0.34), (0.1, 0.5), (0.03, 0.62), (0.001, 1.15)], 8, LEAD, (x, cy, z + rise + 0.05))


def dormer(s, w, x, y, z, half, tall, rise, depth, seed=0, flowers=None):
    """A small gabled house on the roof's front slope: its face at y, its back in the roof."""
    q, g = Soup(), Soup()
    box(q, -half, half, 0, depth, -0.6, tall, PLASTER, 0.02)
    framed(q, half * 2, -0.05, tall, [], holes=(0.0,))
    pane(q, g, 0, -0.01, 0.32, half * 1.05, tall - 0.62, (1, 2), flowers=flowers, seed=seed)
    gable(q, g, half, tall - 0.1, rise, -0.01, window=False)
    r = Soup()
    roof(r, 0, depth, half, tall - 0.05, rise, eave=0.26, verge=0.28, finial=(True, False))
    q.merge(r, turned(90))
    M = turned(0, x, y, z)
    s.merge(q, M)
    w.merge(g, M)


def chimney(s, x, y, z0, z1, a=0.9, b=0.75):
    box(s, x - a / 2, x + a / 2, y - b / 2, y + b / 2, z0, z1, STONE, 0.05)
    box(s, x - a / 2 - 0.1, x + a / 2 + 0.1, y - b / 2 - 0.1, y + b / 2 + 0.1, z1 - 0.32, z1 - 0.12, QUOIN, 0.04)
    box(s, x - a / 2 - 0.05, x + a / 2 + 0.05, y - b / 2 - 0.05, y + b / 2 + 0.05, z1 - 0.12, z1 + 0.05, QUOIN, 0.03)
    for sx in (-1, 1):
        spin(s, [(0.15, 0), (0.17, 0.05), (0.13, 0.42), (0.16, 0.46), (0.1, 0.47), (0.09, 0.2)], 10, POT, (x + sx * a * 0.24, y, z1 + 0.05))


def pot(s, x, y, k=1.0, seed=0, flower=None):
    spin(s, [(0.19 * k, 0), (0.3 * k, 0.42 * k), (0.34 * k, 0.44 * k), (0.34 * k, 0.52 * k), (0.26 * k, 0.52 * k)], 12, POT, (x, y, 0))
    blooms(s, x - 0.28 * k, x + 0.28 * k, y, 0.66 * k, flower or WHITE, 500 + seed, 1.5 * k)


def barrel(s, x, y, k=1.0):
    spin(s, [(0.27 * k, 0), (0.35 * k, 0.4 * k), (0.27 * k, 0.8 * k), (0.24 * k, 0.8 * k), (0.24 * k, 0.76 * k), (0.001, 0.76 * k)], 14, TIMBER_L, (x, y, 0))
    for z in (0.14, 0.6):
        spin(s, [(0.3 * k + 0.02, z * k), (0.32 * k + 0.02, (z + 0.06) * k)], 14, IRON, (x, y, 0))


def bench(s, x, y, long=1.5):
    box(s, x - long / 2, x + long / 2, y - 0.2, y + 0.2, 0.42, 0.5, TIMBER_L, 0.02)
    for sx in (-1, 1):
        box(s, x + sx * long * 0.38 - 0.05, x + sx * long * 0.38 + 0.05, y - 0.17, y + 0.17, 0, 0.42, TIMBER, 0.02)


def sides(s, w, wide, deep, z0, z1, jet, seed, posts=2):
    """The framed upper storey: plaster box, timbers on all four sides, brackets where it leans out."""
    x, y = wide / 2, deep / 2
    box(s, -x, x, -y, y, z0, z1, PLASTER, 0.03)
    for deg, long, off in ((90, deep, x), (-90, deep, x), (180, wide, y)):
        q, g = Soup(), Soup()
        holes = (0.0,) if deg != 180 else (-long * 0.25, long * 0.25)
        for h in holes:
            pane(q, g, h, -0.0, z0 + 0.85, 0.85, 1.25, (1, 2))
        framed(q, long, z0, z1, [h + e * 0.62 for h in holes for e in (-1, 1)], holes)
        a = math.radians(deg)
        M = turned(deg, math.sin(a) * off, -math.cos(a) * off)
        s.merge(q, M)
        w.merge(g, M)
    for i in range(max(2, int(wide / 1.3)) + 1):
        n = max(2, int(wide / 1.3))
        q = -x + 0.2 + (wide - 0.4) * i / n
        timber(s, (q, -y + 0.05, z0 - 0.05), (q, -y + jet + 0.5, z0 - 0.05), 0.2)
        timber(s, (q, -y + 0.14, z0 - 0.12), (q, -y + jet - 0.02, z0 - 0.62), 0.15, TIMBER_L)


# What a house paints its shutters with.
SHUTTERS = [0x4C6F8C, 0x5F7F56, 0x9A4A3E, 0x3F7672]


def shutters(s, x, y, z, wide, tall, seed, stone=False):
    """Two leaves folded back beside a window: a painted board, a darker field in it, three slats."""
    col = srgb(SHUTTERS[seed % 4])
    long, r = wide * (0.36 if wide > 1.3 else 0.44), 0.18 if stone else 0.14
    for sx in (-1, 1):
        a, b = sorted((x + sx * (wide / 2 + r), x + sx * (wide / 2 + r + long)))
        bar(s, a, b, y - 0.12, y - 0.05, z - 0.02, z + tall + 0.02, (*col, 0.0))
        for i in range(2):
            z0, z1 = z + 0.08 + i * tall / 2, z + (i + 1) * tall / 2 - 0.06
            quad(s, (a + 0.06, y - 0.124, z0), (b - 0.06, y - 0.124, z0), (b - 0.06, y - 0.124, z1), (a + 0.06, y - 0.124, z1), (*shade(col, 0.66), 0.0), (0, -1, 0))
            for k in range(1, 4):
                q = z0 + (z1 - z0) * k / 4
                quad(s, (a + 0.06, y - 0.15, q - 0.035), (b - 0.06, y - 0.15, q - 0.035), (b - 0.06, y - 0.126, q + 0.035), (a + 0.06, y - 0.126, q + 0.035), (*shade(col, 1.08), 0.0), (0, -0.8, 0.6))


def frieze(s, x0, x1, y, z, tall=0.3):
    """A carved board under a storey that leans out: a cornice, a row of raised diamonds, a line of brass."""
    bar(s, x0, x1, y - 0.1, y + 0.1, z, z + tall, TIMBER)
    bar(s, x0 - 0.05, x1 + 0.05, y - 0.19, y + 0.1, z + tall, z + tall + 0.09, TIMBER_L)
    bar(s, x0 - 0.02, x1 + 0.02, y - 0.135, y, z - 0.05, z, BRASS)
    n = max(3, round((x1 - x0) / 0.5))
    h, w_ = tall * 0.36, (x1 - x0) / n * 0.36
    for i in range(n):
        x = x0 + (x1 - x0) * (i + 0.5) / n
        c = z + tall / 2
        ring = [(x - w_, y - 0.1, c), (x, y - 0.1, c - h), (x + w_, y - 0.1, c), (x, y - 0.1, c + h)]
        for k, (p, q) in enumerate(zip(ring, ring[1:] + ring[:1])):
            v = np.array([p, q, (x, y - 0.17, c)])
            s.add(v, [[0, 1, 2]], (*shade(TIMBER_L[:3], (0.72, 0.8, 1.25, 1.15)[k]), 0.0), n=np.tile([(-0.5, -0.8, -0.4), (0.5, -0.8, -0.4), (0.5, -0.8, 0.4), (-0.5, -0.8, 0.4)][k], (3, 1)))


def hood(s, x, y, z, wide, out=0.95):
    """A small slate roof over a door on two swept brackets."""
    hw = wide / 2
    quad(s, (x - hw, y - out, z), (x + hw, y - out, z), (x + hw - 0.12, y, z + 0.62), (x - hw + 0.12, y, z + 0.62), SLATE, (0, -0.55, 0.83))
    quad(s, (x - hw, y - out, z - 0.09), (x + hw, y - out, z - 0.09), (x + hw - 0.12, y, z + 0.5), (x - hw + 0.12, y, z + 0.5), TIMBER, (0, 0.55, -0.83))
    bar(s, x - hw - 0.03, x + hw + 0.03, y - out - 0.05, y - out + 0.03, z - 0.13, z + 0.03, TIMBER_L)
    for sx in (-1, 1):
        q = x + sx * (hw - 0.16)
        v = np.array([(x + sx * hw, y - out, z), (x + sx * (hw - 0.12), y, z + 0.62), (x + sx * (hw - 0.12), y, z + 0.5), (x + sx * hw, y - out, z - 0.09)])
        s.add(v, [[0, 1, 2, 3]], TIMBER_L, n=np.tile([float(sx), 0, 0], (4, 1)))
        p = [(y - 0.03, z - 0.75), (y - 0.16, z - 0.42), (y - 0.45, z - 0.16), (y - out + 0.1, z - 0.06)]
        for (y0, z0), (y1, z1) in zip(p, p[1:]):
            stick(s, (q, y0, z0), (q, y1, z1), 0.11, 0.13, TIMBER)


def heap(s, x, y, z, rx, ry, r, cols, n, rnd):
    """Fruit, loaves, balls of wool: round things lying in a heap."""
    for i in range(n):
        a, k = i * 2.39996, math.sqrt((i + 0.5) / n)
        q = r * rnd.uniform(0.85, 1.15)
        spin(s, [(0.001, -q), (0.72 * q, -0.68 * q), (q, 0), (0.7 * q, 0.7 * q), (0.001, 0.94 * q)], 8, (*shade(srgb(cols[rnd.integers(len(cols))]), rnd.uniform(0.85, 1.12)), 0.0), (x + math.cos(a) * k * rx, y + math.sin(a) * k * ry, z + q * 0.8 + (1 - k) * r * 1.5))


def jar(s, x, y, z, k, col, band):
    """A thrown pot: belly, neck, lip, a painted band."""
    spin(s, [(0.09 * k, 0), (0.17 * k, 0.13 * k), (0.165 * k, 0.2 * k)], 9, (*srgb(col), 0.0), (x, y, z))
    spin(s, [(0.165 * k, 0.2 * k), (0.14 * k, 0.27 * k)], 9, (*srgb(band), 0.0), (x, y, z))
    spin(s, [(0.14 * k, 0.27 * k), (0.07 * k, 0.35 * k), (0.095 * k, 0.42 * k), (0.06 * k, 0.42 * k), (0.05 * k, 0.33 * k)], 9, (*srgb(col), 0.0), (x, y, z))


FRUIT = ((0xD8452F, 0xC23A2C), (0xE8912E, 0xF0A83C), (0x8FB23A, 0xA8C24A), (0x7A3C6E, 0x8E4A80), (0xE9C24A, 0xDFAE3A))
CLOTHS = (0x4C6F8C, 0x9A4A3E, 0x5F7F56, 0xC79A4A, 0x7C5A86, 0xD9CDB4)


def shopfront(s, w, h, x0, x1, f, trade, seed):
    """An open shop let out of a house's wall (#274): panelled counter, turned columns, lit shelves, a painted board over it. `h`: what stands in its lamplight."""
    rnd = np.random.default_rng(600 + seed)
    paint = srgb({"fruit": 0x35604F, "ware": 0x7A3540}[trade])
    col, dark, light = (*paint, 0.0), (*shade(paint, 0.62), 0.0), (*shade(paint, 1.3), 0.0)
    out, top = f - 0.75, 2.3
    long = x1 - x0
    # The counter with its panels, on a stone foot.
    box(s, x0 - 0.06, x1 + 0.06, out - 0.06, f, -0.3, 0.14, SILL, 0.03)
    box(s, x0, x1, out, f, 0.14, 0.8, col, 0.02)
    n = max(3, round(long / 0.85))
    for i in range(n):
        a, b = x0 + long * i / n + 0.09, x0 + long * (i + 1) / n - 0.09
        quad(s, (a, out - 0.006, 0.24), (b, out - 0.006, 0.24), (b, out - 0.006, 0.7), (a, out - 0.006, 0.7), dark, (0, -1, 0))
        bar(s, a + 0.07, b - 0.07, out - 0.04, out, 0.31, 0.63, light)
    box(s, x0 - 0.05, x1 + 0.05, out - 0.14, f, 0.8, 0.88, TIMBER_L, 0.02)
    # The room behind: boards, two shelves, a ceiling.
    inner = (*srgb(0x9A6B42), 0.0)
    quad(h, (x0, f - 0.02, 0.88), (x1, f - 0.02, 0.88), (x1, f - 0.02, top), (x0, f - 0.02, top), inner, (0, -1, 0))
    for i in range(1, round(long / 0.3)):
        q = x0 + long * i / round(long / 0.3)
        bar(h, q - 0.01, q + 0.01, f - 0.03, f - 0.02, 0.88, top, (*shade(inner[:3], 0.6), 0.0))
    for z in (1.36, 1.82):
        bar(h, x0, x1, f - 0.34, f - 0.02, z - 0.04, z, TIMBER_L)
    # Columns: at both ends and between, on the counter, a carved head, brass at the neck.
    m = 2 if long < 4.8 else 3
    for i in range(m + 1):
        x = x0 + 0.09 + (long - 0.18) * i / m
        spin(s, [(0.1, 0.88), (0.1, 0.96), (0.06, 1.02), (0.085, 1.3), (0.06, 1.95), (0.075, 2.0)], 8, light, (x, out + 0.07, 0))
        spin(s, [(0.075, 2.0), (0.085, 2.03), (0.075, 2.06)], 8, BRASS, (x, out + 0.07, 0))
        box(s, x - 0.12, x + 0.12, out - 0.04, out + 0.19, 2.06, top, col, 0.02)
        # Swept heads on both sides carry the board like a flat arch.
        for sx in (-1, 1):
            if x0 < x + sx * 0.3 < x1:
                stick(s, (x + sx * 0.06, out + 0.06, 2.02), (x + sx * 0.4, out + 0.06, top - 0.03), 0.09, 0.09, light)
    for x, sx in ((x0, -1), (x1, 1)):
        quad(s, (x, out + 0.15, 0.88), (x, f, 0.88), (x, f, top), (x, out + 0.15, top), col, (sx, 0, 0))
    # The board: painted, brass above and below, a sign in the middle.
    bar(s, x0 - 0.04, x1 + 0.04, out - 0.05, f, top, top + 0.27, col)
    for z in (top + 0.02, top + 0.22):
        bar(s, x0 - 0.05, x1 + 0.05, out - 0.075, out, z, z + 0.03, BRASS)
    bar(s, x0 - 0.12, x1 + 0.12, out - 0.16, f, top + 0.27, top + 0.33, TIMBER_L)
    mid = (x0 + x1) / 2
    for i in range(-4, 5):
        k = 0.055 if i else 0.09
        c = np.array([mid + i * 0.24, out - 0.05, top + 0.135])
        s.add(np.array([c + (-k, 0, 0), c + (0, -0.03, -k), c + (k, 0, 0), c + (0, -0.03, k)]), [[0, 1, 2, 3]], BRASS, n=np.tile([0, -1.0, 0], (4, 1)))
    # Two small lamps under the board.
    for i in range(m):
        x = x0 + long * (i + 0.5) / m
        bar(s, x - 0.008, x + 0.008, out + 0.3, out + 0.316, 2.12, top, IRON)
        spin(w, [(0.001, 1.92), (0.075, 1.98), (0.08, 2.06), (0.03, 2.13)], 7, WARM, (x, out + 0.31, 0))
    # What is sold.
    P = goods.pose
    if trade == "fruit":
        for i in range(m * 2):
            x = x0 + 0.42 + (long - 0.84) * i / (m * 2 - 1)
            goods.basket(h, x, out + 0.27, 0.88, 0.19)
            make, r, k, kw = ((goods.apple, 0.05, 11, {}), (goods.batard, 0.05, 0, {}), (goods.pear, 0.05, 9, {}), (goods.mango, 0.055, 8, {}), (goods.orange, 0.046, 11, {}))[i % 5]
            if k:
                goods.pile(h, make, x, out + 0.27, 0.98, 0.12, 0.12, r, k, rnd, lie=0.0 if i % 5 in (0, 4) else 1.2, **kw)
            else:
                for q_ in range(5):
                    goods.batard(h, P(x + 0.03 * (q_ - 2), out + 0.27, 1.06, 0.3 * q_, 0, math.pi / 2 - 0.12 * (q_ - 2)), rnd)
        for z in (1.36, 1.82):
            x, k = x0 + 0.3, int(z * 10)
            while x < x1 - 0.25:
                what = (k * 7 + 3) % 5
                if what == 0:
                    goods.wheel(h, P(x, f - 0.17, z, 3.8), rnd, True, (0xE5B844, 0xC9502F)[k % 2])
                elif what == 1:
                    goods.boule(h, P(x, f - 0.17, z, k, k=1.15), rnd)
                elif what == 2:
                    goods.batard(h, P(x, f - 0.17, z + 0.005, 0.2, k=1.05), rnd)
                    goods.batard(h, P(x + 0.02, f - 0.15, z + 0.085, -0.15), rnd)
                elif what == 3:
                    jar(h, x, f - 0.18, z, 0.75, (0xB4683F, 0x4C7C94)[k % 2], 0xE9C65C)
                else:
                    goods.pie(h, P(x, f - 0.17, z + 0.02, 0, 0.35, k=1.2), rnd)
                x += rnd.uniform(0.34, 0.42)
                k += 1
        for i in range(m * 3):
            x = x0 + 0.3 + (long - 0.6) * i / (m * 3 - 1)
            (goods.ham if i % 3 == 1 else goods.sausages)(h, P(x, f - 0.42, top - 0.02, i, k=0.8 if i % 3 == 1 else 0.75), rnd)
    else:
        for i in range(m * 2):
            x = x0 + 0.4 + (long - 0.8) * i / (m * 2 - 1)
            if i % 2:
                z = 0.88
                for k in range(4):
                    z += goods.folded(h, x + 0.01 * k, out + 0.1, z, i + k, 0.42)
            else:
                jar(h, x, out + 0.26, 0.88, 1.15, (0x4C7C94, 0xB4683F, 0xE6DCC8)[i // 2 % 3], (0xE6DCC8, 0xE9C65C, 0x4C6F8C)[i // 2 % 3])
        for z in (1.36, 1.82):
            x, k = x0 + 0.28, int(z * 10)
            while x < x1 - 0.22:
                if k % 4 == 1:
                    q = Soup()
                    spin(q, [(0.001, 0), (0.09, 0.005), (0.1, 0.012), (0.15, 0.03), (0.17, 0.035)], 14, (*srgb((0x4C7C94, 0xE6DCC8)[k % 2]), 0.0))
                    spin(q, [(0.115, 0.022), (0.135, 0.03)], 14, (*srgb(0xE9C65C), 0.0))
                    h.merge(q, np.array([[1, 0, 0, x], [0, 0.26, -0.966, f - 0.05], [0, 0.966, 0.26, z + 0.17], [0, 0, 0, 1.0]]))
                elif k % 4 == 3:
                    for q_ in range(3):
                        goods.bolt(h, P(x - 0.1 + 0.1 * q_ + 0.05 * (q_ == 2) - 0.05 * (q_ == 2), f - 0.3, z + 0.055 + 0.085 * (q_ == 2), tip=-math.pi / 2, k=0.52), k + q_, 0.5)
                else:
                    jar(h, x, f - 0.18, z, rnd.uniform(0.7, 0.92), (0xB4683F, 0x4C7C94, 0xE6DCC8, 0x5F7F56)[rnd.integers(4)], (0xE9C65C, 0xF0E6D0)[rnd.integers(2)])
                x += rnd.uniform(0.32, 0.42)
                k += 1
        for i in range(m * 2):
            goods.draped(h, x0 + 0.45 + (long - 0.9) * i / (m * 2 - 1), f - 0.4, top - 0.02, top - 0.4 - 0.08 * (i % 2), i, 0.34)
    # On the street before it: crates that lean toward whoever walks by.
    for i, x in enumerate((x0 + 0.55, x0 + 1.35) if trade == "fruit" else (x1 - 0.6,)):
        q = Soup()
        for a, b, c, d in ((-0.36, 0.36, -0.28, -0.25), (-0.36, 0.36, 0.25, 0.28), (-0.36, -0.33, -0.28, 0.28), (0.33, 0.36, -0.28, 0.28)):
            bar(q, a, b, c, d, 0, 0.2, (*shade(TIMBER_L[:3], 0.5), 0.0))
        quad(q, (-0.35, -0.27, 0.05), (0.35, -0.27, 0.05), (0.35, 0.27, 0.05), (-0.35, 0.27, 0.05), TIMBER, (0, 0, 1))
        if trade == "fruit":
            goods.pile(q, (goods.mango, goods.apple)[i % 2], 0, 0, 0.06, 0.25, 0.17, 0.05, 17, rnd, lie=1.2 * (i % 2 == 0))
        else:
            for k in range(5):
                goods.bolt(q, goods.pose(-0.24 + 0.12 * k, -0.2, 0.12, tip=-math.pi / 2, k=0.6), k, 0.62)
        a = math.radians(24)
        h.merge(q, np.array([[1, 0, 0, x], [0, math.cos(a), -math.sin(a), out - 0.42], [0, math.sin(a), math.cos(a), 0.36], [0, 0, 0, 1.0]]))
        bar(h, x - 0.32, x + 0.32, out - 0.6, out - 0.2, 0, 0.26, (*shade(TIMBER[:3], 0.45), 0.0))


def common(name, wide, deep, h1, h2, rise, seed, cross=True, shop=None):
    """The common house on its narrow lot: a shop's width, a door, one great window over the street."""
    s, w = Soup(), Soup()
    x, y = wide / 2, deep / 2
    jet = 0.4
    base(s, -x, x, -y + jet, y, h1)
    f = -y + jet
    side = -1 if seed % 2 else 1
    dx = side * wide * 0.23
    door(s, w, dx, f)
    lantern(s, w, dx - side * 1.15, f, 1.75)
    bay = sorted((side * (wide * 0.23 - 1.8), -side * (x - 0.5)))
    if shop:
        h = Soup()
        shopfront(s, w, h, *bay, f, shop, seed)
        put(f"{name}-warm", h)
    else:
        pane(s, w, -side * wide * 0.24, f, 1.05, 1.15, 1.2, (1, 2), flowers=RED if seed % 3 else PINK, seed=seed, stone=True)
    for sx in (-1, 1):
        q, g = Soup(), Soup()
        pane(q, g, 0.3, 0, 1.15, 0.8, 1.1, (1, 1), stone=True)
        M = turned(90 * sx, sx * x, 0)
        s.merge(q, M)
        w.merge(g, M)
    z1 = h1 + h2
    sides(s, w, wide, deep, h1, z1, jet, seed)
    big = side * -wide * 0.18
    small = side * wide * 0.27
    pane(s, w, big, -y, h1 + 0.8, 1.7, 1.45, (2, 2), flowers=RED if seed % 2 else WHITE, seed=seed + 1)
    pane(s, w, small, -y, h1 + 0.95, 0.8, 1.2, (1, 2), seed=seed + 2)
    # What makes it somebody's house: painted shutters, a carved board under the storey, a roof over the door, a trade's sign.
    shutters(s, small, -y, h1 + 0.95, 0.8, 1.2, seed)
    if not shop:
        shutters(s, -side * wide * 0.24, f, 1.05, 1.15, 1.2, seed, stone=True)
    # Low enough for its carving, high enough for the beams' ends under it.
    frieze(s, -x, x, -y - 0.02, h1 - 0.24, 0.2)
    for i in range(round(wide / 1.3) + 1):
        q = -x + 0.2 + (wide - 0.4) * i / round(wide / 1.3)
        if shop and bay[0] - 0.2 < q < bay[1] + 0.2:
            continue
        stick(s, (q, -y - 0.06, h1 - 0.36), (q, f, h1 - 0.36), 0.2, 0.2, TIMBER_L)
        stick(s, (q, -y + 0.04, h1 - 0.46), (q, f, h1 - 0.86), 0.15, 0.15, TIMBER)
    hood(s, dx, f, 2.68 if h1 > 3.2 else 2.5, 1.95, 0.92)
    if seed % 2 == 0 or shop:
        sign(s, side * -(x - 0.12), -y, h1 + 2.0)
    q = Soup()
    framed(q, wide, h1, z1, [big - 1.1, big + 1.1, small - 0.6, small + 0.6], (big, small))
    s.merge(q, turned(0, 0, -y))
    roof(s, -x, x, y, z1, rise)
    for deg in (90, -90):
        q, g = Soup(), Soup()
        gable(q, g, y, z1, rise, 0, seed=seed)
        M = turned(deg, math.copysign(x, deg), 0)
        s.merge(q, M)
        w.merge(g, M)
    if cross:
        dormer(s, w, big, -y - 0.02, z1 - 0.1, 1.15, 1.55, 1.5, y * 0.95, seed=seed)
    else:
        for e in (-1, 1):
            dormer(s, w, e * wide * 0.24, -y + 0.5, z1 + 0.55, 0.72, 1.2, 1.0, y * 0.7, seed=seed)
    chimney(s, -side * (x - 0.75), y * 0.3, z1, z1 + rise + 1.3)
    ivy(s, side * (x - 0.35), f - 0.05, 0, 0.7, h1 + h2 * 0.5, 70 + seed)
    pot(s, dx + side * 0.95, f - 0.35, 0.9, seed, RED)
    if not shop:
        bench(s, -side * wide * 0.24, f - 0.4)
    put(name, s)
    bloom.put(f"{name}-bloom", put, s)
    put(f"{name}-glass", w)


def awning(s, x0, x1, y, z, out, seed=0):
    """Striped cloth on two irons, its lip cut in scallops."""
    n = max(4, int((x1 - x0) / 0.42))
    for i in range(n):
        a, b = x0 + (x1 - x0) * i / n, x0 + (x1 - x0) * (i + 1) / n
        c = AWNING if i % 2 == 0 else AWNING_L
        quad(s, (a, y, z), (b, y, z), (b, y - out, z - 0.75), (a, y - out, z - 0.75), c, (0, -0.6, 0.8))
        quad(s, (a, y, z - 0.03), (b, y, z - 0.03), (b, y - out, z - 0.78), (a, y - out, z - 0.78), (*shade(c[:3], 0.7), 0.0), (0, 0.6, -0.8))
        v = np.array([(a, y - out, z - 0.75), (b, y - out, z - 0.75), (b, y - out, z - 0.95), ((a + b) / 2, y - out, z - 1.06), (a, y - out, z - 0.95)])
        for sg in (1, -1):
            f = [[0, 4, 3], [0, 3, 1], [1, 3, 2]]
            s.add(v - np.array([0, 0.004 * sg, 0]), f, c, n=np.tile([0, -1.0 * sg, 0], (5, 1)))
    for x in (x0 + 0.1, x1 - 0.1):
        timber(s, (x, y, z - 1.1), (x, y - out + 0.05, z - 0.78), 0.05, IRON)


def table(s, x, y, seed):
    spin(s, [(0.09, 0), (0.07, 0.7), (0.5, 0.72), (0.5, 0.79), (0.001, 0.79)], 14, TIMBER_L, (x, y, 0))
    for i in range(3):
        a = seed + i * math.tau / 3
        spin(s, [(0.17, 0), (0.15, 0.42), (0.2, 0.43), (0.2, 0.49), (0.001, 0.49)], 10, TIMBER, (x + math.cos(a) * 0.85, y + math.sin(a) * 0.85, 0))
    for i in range(2):
        a = seed * 2 + i * 2.6
        spin(s, [(0.055, 0.79), (0.055, 0.95), (0.001, 0.95)], 8, AWNING_L, (x + math.cos(a) * 0.25, y + math.sin(a) * 0.25, 0))


def sign(s, x, y, z, seed=0):
    """A swallow-tailed board on an iron arm: a mug, or whatever the house sells."""
    timber(s, (x, y, z), (x, y - 1.15, z), 0.07, IRON)
    timber(s, (x, y, z - 0.4), (x, y - 0.6, z), 0.05, IRON)
    v = [(x, y - 0.3, z - 0.08), (x, y - 1.05, z - 0.08), (x, y - 1.05, z - 1.25), (x, y - 0.67, z - 1.0), (x, y - 0.3, z - 1.25)]
    for sg in (-1, 1):
        s.add(np.array(v) + np.array([sg * 0.02, 0, 0]), [[0, 1, 3], [1, 2, 3], [0, 3, 4]], AWNING, n=np.tile([float(sg), 0, 0], (5, 1)))
        box(s, x + sg * 0.03, x + sg * 0.05, y - 0.85, y - 0.55, z - 0.72, z - 0.36, (*srgb(0xE9B955), 0.0), 0.01)
        box(s, x + sg * 0.03, x + sg * 0.05, y - 0.52, y - 0.44, z - 0.65, z - 0.43, (*srgb(0xE9B955), 0.0), 0.01)


def tavern():
    """Three storeys and a corner of arches: one watches the march from the balcony."""
    s, w = Soup(), Soup()
    wide, deep, h1, h2, h3, rise = 11.5, 9.0, 3.5, 3.0, 2.9, 5.0
    x, y, jet = wide / 2, deep / 2, 0.4
    base(s, -x, x, -y + jet, y, h1)
    f = -y + jet
    door(s, w, 0.2, f, 1.5, 2.6)
    for q in (-4.2, -2.2, 2.6, 4.5):
        pane(s, w, q, f, 0.85, 1.35, 1.75, (1, 2), stone=True)
    lantern(s, w, -0.95, f, 2.0)
    lantern(s, w, 1.35, f, 2.0)
    for z0, z1, jt in ((h1, h1 + h2, jet), (h1 + h2, h1 + h2 + h3, 0.0)):
        if jt:
            sides(s, w, wide, deep, z0, z1, jt, 1)
        else:
            q = Soup()
            sides(q, w, wide, deep, z0, z1, 0.02, 2)
            s.merge(q)
        holes = (-4.0, -1.35, 1.35, 4.0)
        for i, h in enumerate(holes):
            pane(s, w, h, -y, z0 + 0.8, 1.15, 1.35, (1, 2), flowers=(RED, WHITE)[i % 2] if jt or i % 3 == 0 else None, seed=20 + i + int(z0))
        q = Soup()
        framed(q, wide, z0, z1, [h + e * 0.85 for h in holes for e in (-1, 1)], holes)
        s.merge(q, turned(0, 0, -y))
    top = h1 + h2 + h3
    roof(s, -x, x, y, top, rise)
    for deg in (90, -90):
        q, g = Soup(), Soup()
        gable(q, g, y, top, rise, 0)
        M = turned(deg, math.copysign(x, deg), 0)
        s.merge(q, M)
        w.merge(g, M)
    for e in (-3.4, 0, 3.4):
        dormer(s, w, e, -y + 0.35, top + 0.35, 0.85, 1.35, 1.2, y * 0.75, seed=int(e * 3) + 30)
    chimney(s, -x + 1.0, 0.9, top, top + rise + 1.2, 1.2, 0.9)
    chimney(s, x - 2.2, 1.2, top, top + rise + 0.9)
    # The corner: arches below, a balcony with arches above, a roof of its own.
    cx, r = x + 1.9, 1.95
    cy = -y + 2.0
    for deg in (0, 90, 180):
        q = Soup()
        arch_wall(q, -r, r, 0, h1, -0.22, 0.22, [(0, 1.05, 1.75)], STONE, 12)
        arch_wall(q, -r, r, h1 + 0.35, h1 + h2 + 0.3, -0.18, 0.18, [(0, 1.25, h1 + 1.55)], STONE, 12)
        for hw, sp, yy in ((1.05, 1.75, -0.22), (1.25, h1 + 1.55, -0.18)):
            arc(q, 0, sp, hw, hw + 0.26, yy - 0.08, yy, QUOIN, n=14)
        for i in range(7):
            k = -1.08 + i * 0.36
            spin(q, [(0.09, 0), (0.05, 0.1), (0.1, 0.32), (0.05, 0.62), (0.09, 0.7)], 8, QUOIN, (k, -0.1, h1 + 0.38))
        box(q, -1.35, 1.35, -0.24, 0.04, h1 + 1.06, h1 + 1.2, SILL, 0.03)
        a = math.radians(deg)
        s.merge(q, turned(deg, cx + math.sin(a) * (r - 0.2), cy - math.cos(a) * (r - 0.2)))
    for sx in (-1, 1):
        for sy in (-1, 1):
            box(s, cx + sx * r - 0.32, cx + sx * r + 0.32, cy + sy * r - 0.32, cy + sy * r + 0.32, -3, h1 + h2 + 0.3, STONE, 0.06)
            box(s, cx + sx * r - 0.4, cx + sx * r + 0.4, cy + sy * r - 0.4, cy + sy * r + 0.4, h1 - 0.05, h1 + 0.35, QUOIN, 0.05)
    box(s, cx - r - 0.12, cx + r + 0.12, cy - r - 0.12, cy + r + 0.12, h1, h1 + 0.34, SILL, 0.05)
    box(s, cx - r - 0.2, cx + r + 0.2, cy - r - 0.2, cy + r + 0.2, h1 + h2 + 0.28, h1 + h2 + 0.55, TIMBER, 0.04)
    z = h1 + h2 + 0.5
    spin(s, [(r * 1.86, z - 0.15), (r * 1.3, z + 0.9), (0.02, z + 4.1)], 4, SLATE, (cx, cy, 0), smooth_=False, turn=math.pi / 4)
    spin(s, [(0.14, 0), (0.07, 0.15), (0.13, 0.28), (0.05, 0.45), (0.1, 0.62), (0.001, 1.5)], 8, LEAD, (cx, cy, z + 4.0))
    lantern(s, w, cx, cy - r + 0.35, h1 - 0.95)
    # Before the door.
    awning(s, -x + 0.5, -0.95, f, 3.15, 1.9)
    awning(s, 1.45, x - 0.3, f, 3.15, 1.9)
    for i, (a, b) in enumerate(((-4.4, -1.5), (-2.4, -2.0), (2.5, -1.6), (4.6, -2.0))):
        table(s, a, f + b, i * 1.3)
    frieze(s, -x, x, -y - 0.02, h1 - 0.02 - 0.3)
    frieze(s, -x, x, -y - 0.02, h1 + h2 - 0.14, 0.26)
    sign(s, -x + 0.15, -y, h1 + 2.4)
    sign(s, x - 0.1, -y, h1 + 2.4)
    barrel(s, -x - 0.45, f + 0.5)
    barrel(s, -x - 0.5, f + 1.3, 0.9)
    ivy(s, x - 0.5, f - 0.05, 0, 0.6, 5.5, 90)
    for i, a in enumerate((-0.95, 1.4)):
        pot(s, a, f - 0.5, 1.1, 40 + i, WHITE)
    put("cd-tavern", s)
    bloom.put("cd-tavern-bloom", put, s)
    put("cd-tavern-glass", w)


def street():
    """Six metres of the King's Way, 22 m from wall to wall: a crowned roadway of slabs (their bond is `ways.ts`) and a gutter each side, a raised pavement."""
    s = Soup()
    rnd = np.random.default_rng(7)
    L = 3.0
    prof = [(-6.6, 0.02), (-4.0, 0.1), (0.0, 0.16), (4.0, 0.1), (6.6, 0.02)]
    for (xa, za), (xb, zb) in zip(prof, prof[1:]):
        quad(s, (xa, -L, za), (xb, -L, zb), (xb, L, zb), (xa, L, za), (*srgb(0xB3A58C), 0.75), (0, 0, 1))
    for sg in (-1, 1):
        # The gutter: a run of hollowed stones below the kerb.
        for i in range(6):
            a = -L + i
            g = rnd.uniform(0.86, 1.04)
            box(s, sg * 6.6, sg * 7.05, a + 0.012, a + 0.988, -0.4, -0.02, (*shade(srgb(0x8C8374), g), 0.0), 0.04)
            lift = rnd.uniform(-0.012, 0.012)
            box(s, sg * 7.05, sg * 7.4, a + 0.014, a + 0.986, -0.4, 0.2 + lift, (*shade(srgb(0xD2C5AC), rnd.uniform(0.9, 1.05)), 0.0), 0.045)
        quad(s, (sg * 7.4, -L, 0.19), (sg * 11.2, -L, 0.22), (sg * 11.2, L, 0.22), (sg * 7.4, L, 0.19), (*srgb(0xBFB094), 0.75), (0, 0, 1))
    put("cd-street", s)


def lamp():
    """A street lamp of the capital: a stone foot, an iron post, a slate cap."""
    s, w = Soup(), Soup()
    spin(s, [(0.42, -0.3), (0.42, 0.24), (0.4, 0.28), (0.34, 0.3), (0.33, 0.36), (0.26, 0.4), (0.25, 0.62), (0.27, 0.66), (0.2, 0.7)], 8, QUOIN, smooth_=False)
    # Fluted at its foot, rings of brass, a slim shaft.
    spin(s, [(0.15, 0.7), (0.15, 0.76), (0.1, 0.8), (0.085, 1.0), (0.12, 1.08), (0.065, 1.2), (0.05, 2.9), (0.075, 2.98), (0.12, 3.06), (0.06, 3.14), (0.2, 3.3), (0.2, 3.33)], 12, IRON)
    for i in range(8):
        a = (i + 0.5) * math.tau / 8
        stick(s, (math.cos(a) * 0.115, math.sin(a) * 0.115, 0.78), (math.cos(a) * 0.075, math.sin(a) * 0.075, 1.04), 0.022, 0.022, IRON)
    for z, r in ((1.12, 0.1), (3.0, 0.105), (3.3, 0.21)):
        spin(s, [(r * 0.8, z - 0.02), (r, z), (r * 0.8, z + 0.02)], 12, BRASS)
    lamp_panes(w, 0, 0, 0.17, 3.33, 0.25, 3.84)
    for i in range(6):
        a = i * math.tau / 6
        stick(s, (math.cos(a) * 0.175, math.sin(a) * 0.175, 3.32), (math.cos(a) * 0.257, math.sin(a) * 0.257, 3.86), 0.026, 0.026, IRON)
        b = a + math.tau / 12
        # A small horn at every corner of the cap: the country's sign.
        stick(s, (math.cos(a) * 0.36, math.sin(a) * 0.36, 3.87), (math.cos(a) * 0.43, math.sin(a) * 0.43, 3.97), 0.03, 0.03, IRON)
    spin(s, [(0.27, 3.82), (0.38, 3.85), (0.37, 3.9), (0.2, 4.08), (0.13, 4.13)], 6, RIDGE, smooth_=False)
    spin(s, [(0.13, 4.13), (0.13, 4.19), (0.07, 4.3)], 6, BRASS, smooth_=False)
    spin(s, [(0.07, 4.3), (0.09, 4.38), (0.02, 4.46), (0.001, 4.66)], 6, RIDGE, smooth_=False)
    # Scrolls that carry the baskets.
    for sx in (-1, 1):
        p = [(0.05, 2.2), (0.16, 2.22), (0.29, 2.33), (0.37, 2.5)]
        for (x0, z0), (x1, z1) in zip(p, p[1:]):
            stick(s, (sx * x0, 0, z0), (sx * x1, 0, z1), 0.025, 0.025, IRON)
        for k in range(3):
            a = k * math.tau / 3
            stick(s, (sx * 0.48, 0, 2.54), (sx * 0.48 + math.cos(a) * 0.25, math.sin(a) * 0.25, 2.2), 0.008, 0.008, IRON)
    stick(s, (-0.55, 0, 2.55), (0.55, 0, 2.55), 0.04, 0.04, IRON)
    for sx in (-1, 1):
        spin(s, [(0.001, 1.98), (0.2, 2.02), (0.27, 2.2), (0.001, 2.2)], 10, IRON, (sx * 0.48, 0, 0))
        blooms(s, sx * 0.48 - 0.2, sx * 0.48 + 0.2, 0.05, 2.24, PINK, 900 + sx, 1.25, 0.24)
    put("cd-lamp", s)
    bloom.put("cd-lamp-bloom", put, s)
    put("cd-lamp-glass", w)


def preview(path):
    sun = bpy.data.lights.new("sun", "SUN")
    sun.energy = 3.6
    sun.color = (1, 0.94, 0.84)
    lo = bpy.data.objects.new("sun", sun)
    lo.rotation_euler = (0.8, 0.25, -0.7)
    sc = bpy.context.scene
    sc.collection.objects.link(lo)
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
        for o in bpy.data.objects:
            if o.type == "MESH" and o.name.endswith("-glass") == glass:
                o.data.materials.append(mat)
    x = 0
    for o in [o for o in bpy.data.objects if o.type == "MESH" and not o.name.endswith("-glass")]:
        lo_, hi = min(c[0] for c in o.bound_box), max(c[0] for c in o.bound_box)
        o.location.x = x - lo_
        g = bpy.data.objects.get(o.name + "-glass")
        if g:
            g.location.x = o.location.x
        x += hi - lo_ + 0.4
    sc.world.use_nodes = True
    sc.world.node_tree.nodes["Background"].inputs[0].default_value = (0.45, 0.55, 0.75, 1)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    sc.collection.objects.link(cam)
    cam.data.lens = 35
    cam.location = (x * 0.42, -x * 1.05, 7.5)
    cam.rotation_euler = (math.radians(87), 0, math.radians(-4))
    sc.camera = cam
    sc.render.engine = "BLENDER_EEVEE"
    sc.render.resolution_x, sc.render.resolution_y = 1800, 900
    sc.view_settings.view_transform = "Standard"
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


def main():
    kit.fresh(kit.Mood())
    common("cd-common-a", 7.0, 7.6, 3.1, 2.9, 4.6, 1)
    common("cd-common-b", 9.0, 8.0, 3.0, 2.8, 4.8, 2, cross=False, shop="fruit")
    tavern()
    street()
    lamp()
    # caldrath_more.py builds on this file: it must find this very module, not a second copy.
    sys.modules["caldrath"] = sys.modules[__name__]
    import caldrath_city
    import caldrath_more

    caldrath_more.make()
    caldrath_city.make()
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(filepath=ARGS[0], export_format="GLB", use_selection=True, export_yup=True, export_normals=True, export_texcoords=False, export_materials="NONE", export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_animations=False, export_extras=True, export_lights=False)
    print("caldrath", hb.total, "triangles")
    if len(ARGS) > 1:
        preview(ARGS[1])


if __name__ == "__main__":
    main()
