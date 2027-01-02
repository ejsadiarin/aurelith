"""Rooms behind Caldrath's doors (#286, #278): blender -b -P caldrath_rooms.py -- <raw.glb> <rooms.json> [preview stem]

The tavern's hall, the café, and what lies behind the market's four small shops and the smith's counter. Each room is drawn in
its house's own frame (caldrath.py, caldrath_shops.py: the front looks along -y), a hand inside the walls that stand there; the
game cuts the doorway out of the house itself (`cutting.ts`) and hangs the door in it. `rooms.json` tells the game what it must
know beside the picture: what is solid, where one sits and stands, where a lamp burns. Run this after anything has moved.

Pieces: `cd-room-<name>`; `-glow` flames (vertex alpha 0.5, they flicker) and lamp glass; `-pane` windows, lit by the time of
day; `-bloom` plants. What a face is, by vertex alpha, as in masonry.ts; and three of this script's own: wood with its grain
along x (1/255), along y (2/255), upright (3/255); metal (4/255) and leather (6/255), told by their colours (`stuffs`, caldrath.py); cloth (7/255), crust (9/255)
and what is glazed (10/255) in caldrath_fare.py; and hewn stone underfoot (8/255).
"""
import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import tessellate_polygon

import caldrath as cd
import caldrath_bloom as bloom
import caldrath_castle as castle
import caldrath_fare as fare
import caldrath_shops as sh
import caldrath_wares as ware
from build import shade
from caldrath_shops import GILT, IRON, IVORY, STEEL, STEEL_D, at, bouquet, c, extrude, raw_box, raw_spin, raw_stick, tube
from caldrath_wares import loft
from kit import Soup, srgb

ARGS = cd.ARGS
hb = cd.hb
quad = hb.quad

def finer(s, prof, sides, col, at=(0, 0, 0), smooth_=True, turn=0.0):
    """The shops' wares were made to be seen through a pane: here one stands over them."""
    raw_spin(s, prof, max(sides, 13) if smooth_ else 12 if sides == 7 else sides, col, at, smooth_, turn)


sh.raw_spin = finer
for name in ("loaf", "cake", "bolt", "gown", "gem"):
    setattr(sh, name, getattr(fare, name))
GX, GY, GZ = 1 / 255, 2 / 255, 3 / 255


def wood(h, grain=GX, k=1.0):
    return (*shade(srgb(h), k), grain)


DARK, OAK, HONEY, PALE = 0x4B2E1E, 0x6B4429, 0x94633A, 0xB98A58
PLASTER = (*srgb(0xEBD9B4), 0.06)
STONE = (*srgb(0xCDBB9C), 1.0)
HEARTH = (*srgb(0xA8967E), 1.0)
CREAM, LINEN = c(0xF3E8D2), c(0xE9DFC8)
CRIMSON = c(0x9C2F3C)
FLAME = [srgb(h) for h in (0xFF7A18, 0xFFA235, 0xFFD778)]
LAMP = (1.0, 0.72, 0.36, 1.0)

ROOMS = {}


def shared(ask, items, hands=6):
    """`ask` of every item, in order, by a few processes at once (forked: they see what is here, nothing is copied to them)."""
    pipes = []
    for h in range(hands):
        r, w = os.pipe()
        pid = os.fork()
        if pid == 0:
            try:
                os.close(r)
                with os.fdopen(w, "wb") as out:
                    out.write(np.array([ask(i) for i in items[h::hands]], dtype=float).tobytes())
            finally:
                os._exit(0)
        os.close(w)
        pipes.append((pid, r))
    got = np.zeros(len(items))
    for h, (pid, r) in enumerate(pipes):
        with os.fdopen(r, "rb") as back:
            part = np.frombuffer(back.read(), dtype=float)
        os.waitpid(pid, 0)
        got[h::hands] = part  # Fewer than asked for raises: a hand that died is never taken for light.
    return got


def nooks(s, rays=28, reach=0.55):
    """The shade where things meet: how much of the near room each corner sees, laid into its colour. Faces longer than a step keep theirs."""
    v = s.verts()
    f = [tuple(map(int, face)) for part in s.f for face in np.atleast_2d(part)]
    long, n = np.zeros(len(v)), np.zeros((len(v), 3))
    for face in f:
        p = v[list(face)]
        e = np.linalg.norm(p - np.roll(p, 1, 0), axis=1).max()
        m = np.cross(p[1] - p[0], p[2] - p[0])
        for i in face:
            long[i] = max(long[i], e)
            n[i] += m
    given = np.concatenate(s.n)
    has = ~np.isnan(given[:, 0])
    n[has] = given[has]
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    tree = BVHTree.FromPolygons(v.tolist(), f)
    k = np.arange(rays) + 0.5
    up, a = np.sqrt(1 - k / rays * 0.96), k * 2.399963
    side = np.sqrt(1 - up * up)
    ball = np.stack([np.cos(a) * side, np.sin(a) * side, up], 1)
    col = np.concatenate(s.c)
    spots = np.nonzero((long < 0.75) & (np.linalg.norm(n, axis=1) > 0.5))[0]
    keys = [(*np.round(v[i], 3), *np.round(n[i], 1)) for i in spots]
    first = {}
    for i, key in zip(spots, keys):
        first.setdefault(key, i)

    def seen(i):
        m = n[i]
        t = np.cross(m, (0, 0, 1) if abs(m[2]) < 0.9 else (1, 0, 0))
        t /= np.linalg.norm(t)
        at_, shut = Vector(v[i] + m * 0.006), 0.0
        for w in ball @ np.stack([t, np.cross(m, t), m]):
            hit = tree.ray_cast(at_, Vector(w), reach)[3]
            if hit is not None:
                shut += 1 - hit / reach
        return 1 - 0.78 * min(1.0, 1.35 * shut / rays) ** 0.85

    known = dict(zip(first, shared(seen, list(first.values()))))
    for i, key in zip(spots, keys):
        col[i, :3] *= known[key]
    s.c, s.n, s.v, s.uv = [col], [given], [v], [np.concatenate(s.uv)]


class Room:
    """One room: its three pictures, and what the game must know of it."""

    def __init__(self, name, x0, x1, y0, y1, z0, z1):
        self.name, self.box = name, (x0, x1, y0, y1, z0, z1)
        self.s, self.g, self.p = Soup(), Soup(), Soup()
        self.solids, self.ramps, self.seats, self.spots, self.lamps = [], [], [], {}, []

    # The model's front is -y; in the game it is +z.
    def solid(self, x0, x1, y0, y1, z0, z1):
        self.solids.append([round(v, 3) for v in (min(x0, x1), min(z0, z1), -max(y0, y1), max(x0, x1), max(z0, z1), -min(y0, y1))])

    def ramp(self, x0, x1, y0, z0, y1, z1, thick=0.25):
        """A slope one walks up: its top from (y0, z0) to (y1, z1)."""
        self.ramps.append([round(v, 3) for v in (x0, x1, -y0, z0, -y1, z1, thick)])

    def seat(self, x, y, z, dx, dy):
        self.seats.append([round(x, 2), round(z, 2), round(-y, 2), round(math.atan2(dx, -dy), 2)])

    def spot(self, kind, x, y, dx, dy, z=None):
        """Where somebody of the house stands."""
        self.spots.setdefault(kind, []).append([round(x, 2), round(self.box[4] if z is None else z, 2), round(-y, 2), round(math.atan2(dx, -dy), 2)])

    def lamp(self, x, y, z, reach, power, col=(1.0, 0.66, 0.36), fire=0):
        self.lamps.append([round(v, 3) for v in (x, z, -y, reach, *[k * power for k in col], fire)])

    def done(self):
        n = f"cd-room-{self.name}"
        cd.stuffs(self.s, cd.HIDES)
        nooks(self.s)
        hb.put(n, self.s)
        for tag, q in (("glow", self.g), ("pane", self.p)):
            if q.v:
                hb.put(f"{n}-{tag}", q)
        bloom.put(f"{n}-bloom", hb.put, self.s, self.g)
        x0, x1, y0, y1, z0, z1 = self.box
        ROOMS[self.name] = {"box": [x0, z0, -y1, x1, z1, -y0], "solids": self.solids, "ramps": self.ramps, "seats": self.seats, "spots": self.spots, "lamps": self.lamps}


def turn(deg, x=0.0, y=0.0, z=0.0):
    return at(x, y, z, deg)


# ---------------------------------------------------------------- floors, walls, windows


def planks(s, x0, x1, y0, y1, z, col, wide=0.24, seed=1, along="y"):
    """Boards of uneven length and tone over a dark bed; the joints are real gaps."""
    rnd = np.random.default_rng(seed)
    quad(s, (x0, y0, z - 0.015), (x1, y0, z - 0.015), (x1, y1, z - 0.015), (x0, y1, z - 0.015), c(0x1D1410), (0, 0, 1))
    a0, a1, b0, b1 = (x0, x1, y0, y1) if along == "y" else (y0, y1, x0, x1)
    n = max(1, round((a1 - a0) / wide))
    for i in range(n):
        u0, u1 = a0 + (a1 - a0) * i / n + 0.004, a0 + (a1 - a0) * (i + 1) / n - 0.004
        v = b0 - rnd.uniform(0, 1.8)
        while v < b1:
            e = v + rnd.uniform(1.5, 3.1)
            p, q = max(v, b0) + 0.003, min(e, b1) - 0.003
            v = e
            if q - p < 0.05:
                continue
            k, h = rnd.uniform(0.74, 1.12), rnd.uniform(-0.004, 0.003)
            tone = (*(np.array(srgb(col)) * k * (1, rnd.uniform(0.95, 1.02), rnd.uniform(0.86, 1.02))), GY if along == "y" else GX)
            # In short lengths, so that the shade of what stands on them has somewhere to lie (`nooks`).
            m = max(1, round((q - p) / 0.32))
            for a, b in zip(np.linspace(p, q, m + 1), np.linspace(p, q, m + 1)[1:]):
                r = [(u0, a), (u1, a), (u1, b), (u0, b)] if along == "y" else [(a, u0), (b, u0), (b, u1), (a, u1)]
                quad(s, *[(*w, z + h) for w in r], tone, (0, 0, 1))


def tiles(s, x0, x1, y0, y1, z, a, b, size=0.46):
    """A chequered floor, laid by hand."""
    rnd = np.random.default_rng(7)
    quad(s, (x0, y0, z - 0.012), (x1, y0, z - 0.012), (x1, y1, z - 0.012), (x0, y1, z - 0.012), c(0x6B5B4A), (0, 0, 1))
    nx, ny = round((x1 - x0) / size), round((y1 - y0) / size)
    dx, dy = (x1 - x0) / nx, (y1 - y0) / ny
    for i in range(nx):
        for j in range(ny):
            col = shade(srgb(a if (i + j) % 2 else b), rnd.uniform(0.9, 1.06))
            px, py = x0 + i * dx + 0.006, y0 + j * dy + 0.006
            quad(s, (px, py, z), (px + dx - 0.012, py, z), (px + dx - 0.012, py + dy - 0.012, z), (px, py + dy - 0.012, z), (*col, 0.0), (0, 0, 1))


def sheet(s, outline, holes, place, col, n):
    """A flat wall with holes in it: `outline` and `holes` in its own (a, z)."""
    rings = [[Vector((a, b, 0)) for a, b in r] for r in (outline, *holes)]
    tri = tessellate_polygon(rings)
    v = np.array([place(p[0], p[1]) for r in rings for p in r], float)
    s.add(v, [list(t) for t in tri], col, n=np.tile(np.array(n, float), (len(v), 1)))


def rect(a0, a1, z0, z1):
    return [(a0, z0), (a1, z0), (a1, z1), (a0, z1)]


def arch(cx, hw, z0, spring, rise=None, n=8):
    """A doorway's line: round-headed, or pointed with a `rise`."""
    if rise:
        top = [tuple(p) for p in castle.pointed(cx, hw, spring, rise, n)][::-1]
    else:
        top = [(cx + hw * math.cos(t), spring + hw * math.sin(t)) for t in np.linspace(0, math.pi, n * 2 + 1)]
    return [(cx - hw, z0), (cx + hw, z0), *top]


def panelled(r, side, a0, a1, z0, z1, gaps=(), col=OAK, high=1.05, plaster=PLASTER, posts=1.6, holes=(), brace=False):
    """One inner wall: boards with a rail below, plaster between timbers above. `side`: n(orth, y1), s(outh, y0), w, e."""
    s = r.s
    x0, x1, y0, y1, *_ = r.box
    place, n = {
        "n": (lambda a, z, o=0.0: (a, y1 - o, z), (0, -1, 0)),
        "s": (lambda a, z, o=0.0: (a, y0 + o, z), (0, 1, 0)),
        "w": (lambda a, z, o=0.0: (x0 + o, a, z), (1, 0, 0)),
        "e": (lambda a, z, o=0.0: (x1 - o, a, z), (-1, 0, 0)),
    }[side]
    sheet(s, rect(a0, a1, z0, z1), holes, place, plaster, n)
    free = lambda a, b: all(b <= g0 + 0.01 or a >= g1 - 0.01 for g0, g1 in gaps)

    def bar(p, q, w, t, col_, o):
        raw_stick(s, place(p[0], p[1], o), place(q[0], q[1], o), t if abs(p[1] - q[1]) > abs(p[0] - q[0]) or side in "ns" else t, w, col_)

    # Boards.
    m = max(1, round((a1 - a0) / 0.3))
    rnd = np.random.default_rng(int(abs(a0 * 31 + z0 * 7)) + ord(side))
    for i in range(m):
        a, b = a0 + (a1 - a0) * i / m, a0 + (a1 - a0) * (i + 1) / m
        if not free(a, b):
            continue
        k = rnd.uniform(0.82, 1.1)
        v = [place(a + 0.008, z0, 0.03), place(b - 0.008, z0, 0.03), place(b - 0.008, z0 + high, 0.03), place(a + 0.008, z0 + high, 0.03)]
        quad(s, *v, wood(col, GZ, k), n)
    spans, a = [], a0
    for g0, g1 in sorted(gaps):
        spans.append((a, g0))
        a = g1
    spans.append((a, a1))
    for a, b in spans:
        if b - a < 0.08:
            continue
        # Dark between the boards.
        quad(s, place(a, z0, 0.014), place(b, z0, 0.014), place(b, z0 + high, 0.014), place(a, z0 + high, 0.014), wood(col, GZ, 0.3), n)
        flat = GX if side in "ns" else GY
        for z, w, t in ((z0 + 0.09, 0.18, 0.09), (z0 + high, 0.09, 0.13)):
            p, q = place(a, z, t / 2), place(b, z, t / 2)
            box_between(s, p, q, t, w, wood(DARK if z < z0 + 0.2 else HONEY, flat), side)
    for z in (z1 - 0.12,):
        box_between(s, place(a0, z, 0.08), place(a1, z, 0.08), 0.16, 0.24, wood(DARK, GX if side in "ns" else GY), side)
    k = max(1, round((a1 - a0) / posts))
    for i in range(k + 1):
        a = a0 + (a1 - a0) * i / k
        a = min(max(a, a0 + 0.09), a1 - 0.09)
        if not free(a - 0.1, a + 0.1):
            continue
        p, q = place(a, z0 + high + 0.04, 0.05), place(a, z1 - 0.2, 0.05)
        upright(s, p, q, 0.18, 0.1, wood(DARK, GZ), side)
    if brace:
        for i in range(k):
            a, b = a0 + (a1 - a0) * i / k, a0 + (a1 - a0) * (i + 1) / k
            if i % 2 == 0 and free(a, b):
                raw_stick(s, place(a + 0.12, z0 + high + 0.15, 0.04), place(b - 0.12, z1 - 0.35, 0.04), 0.08, 0.13, wood(OAK, GZ))


def box_between(s, p, q, thick, tall, col, side):
    """A straight rail along a wall."""
    p, q = np.array(p), np.array(q)
    lo, hi = np.minimum(p, q), np.maximum(p, q)
    if side in "ns":
        raw_box(s, lo[0], hi[0], p[1] - thick / 2, p[1] + thick / 2, p[2] - tall / 2, p[2] + tall / 2, col, 0.012)
    else:
        raw_box(s, p[0] - thick / 2, p[0] + thick / 2, lo[1], hi[1], p[2] - tall / 2, p[2] + tall / 2, col, 0.012)


def upright(s, p, q, wide, thick, col, side):
    if side in "ns":
        raw_box(s, p[0] - wide / 2, p[0] + wide / 2, p[1] - thick / 2, p[1] + thick / 2, p[2], q[2], col, 0.012)
    else:
        raw_box(s, p[0] - thick / 2, p[0] + thick / 2, p[1] - wide / 2, p[1] + wide / 2, p[2], q[2], col, 0.012)


def casement(r, side, a, z0, wide, tall, drapes=None, sill=True, bars=(2, 3), deep=0.14):
    """A window seen from the room: leaded panes with the sky behind them, a deep sill, curtains. Its hole: `rect(a - wide / 2, …)`."""
    s, p = r.s, r.p
    q, g = Soup(), Soup()
    h = wide / 2
    quad(g, (-h, deep, 0), (h, deep, 0), (h, deep, tall), (-h, deep, tall), (1, 1, 1, 1), (0, -1, 0))
    for sg in (-1, 1):
        quad(q, (sg * h, 0, 0), (sg * h, deep, 0), (sg * h, deep, tall), (sg * h, 0, tall), wood(OAK, GZ), (-sg, 0, 0))
        raw_box(q, sg * h - 0.05 + sg * 0.05, sg * h + 0.05 + sg * 0.05, -0.05, 0.02, -0.06, tall + 0.08, wood(HONEY, GZ), 0.012)
    quad(q, (-h, 0, tall), (h, 0, tall), (h, deep, tall), (-h, deep, tall), wood(DARK), (0, 0, -1))
    quad(q, (-h, 0, 0), (h, 0, 0), (h, deep, 0), (-h, deep, 0), wood(HONEY), (0, 0, 1))
    raw_box(q, -h - 0.1, h + 0.1, -0.06, 0.02, tall, tall + 0.12, wood(HONEY), 0.012)
    for i in range(1, bars[0] + 1):
        x = -h + wide * i / (bars[0] + 1)
        raw_stick(q, (x, deep - 0.02, 0), (x, deep - 0.02, tall), 0.035, 0.035, wood(DARK, GZ))
    for i in range(1, bars[1] + 1):
        z = tall * i / (bars[1] + 1)
        raw_stick(q, (-h, deep - 0.02, z), (h, deep - 0.02, z), 0.035, 0.03, wood(DARK))
    if sill:
        raw_box(q, -h - 0.16, h + 0.16, -0.17, 0.02, -0.07, 0.0, wood(HONEY), 0.02)
    if drapes is not None:
        col = c(drapes)
        raw_stick(q, (-h - 0.28, -0.1, tall + 0.2), (h + 0.28, -0.1, tall + 0.2), 0.03, 0.03, GILT)
        for sg in (-1, 1):
            # Folds: a sheet that swings in and out, gathered by a band a third up.
            n, rows = 9, 7
            v = []
            for k in range(rows + 1):
                t = k / rows
                z = tall + 0.18 - (tall + 0.42) * t
                gather = 1 - 0.5 * math.exp(-((t - 0.62) / 0.2) ** 2)
                for i in range(n + 1):
                    u = i / n
                    v.append((sg * (h + 0.3 - 0.42 * u * gather - 0.04 * (1 - gather)), -0.1 - 0.035 * math.cos(u * math.pi * 6) * gather, z))
            f = [[k * (n + 1) + i, k * (n + 1) + i + 1, (k + 1) * (n + 1) + i + 1, (k + 1) * (n + 1) + i] for k in range(rows) for i in range(n)]
            nn = [(sg * 0.5 * math.sin((i % (n + 1)) / n * math.pi * 6), -1, 0) for i in range(len(v))]
            tones = np.array([[*shade(col[:3], 0.8 + 0.22 * (0.5 + 0.5 * math.cos((i % (n + 1)) / n * math.pi * 6))), 0.0] for i in range(len(v))])
            q.add(np.array(v), f, tones, n=np.array(nn, float))
            raw_box(q, sg * (h + 0.19) - 0.1, sg * (h + 0.19) + 0.1, -0.16, -0.05, tall * 0.3, tall * 0.3 + 0.05, GILT, 0)
    x0, x1, y0, y1, *_ = r.box
    m = {"n": turn(0, a, y1, z0), "s": turn(180, a, y0, z0), "w": turn(90, x0, a, z0), "e": turn(-90, x1, a, z0)}[side]
    s.merge(q, m)
    p.merge(g, m)
    # By day it lights the room as a lamp would.
    o = m @ np.array([0, -0.5, tall * 0.55, 1.0])
    r.lamps.append([round(v, 3) for v in (o[0], o[2], -o[1], 4.6, 0.52 * wide, 0.62 * wide, 0.74 * wide, 2)])


def doorway(r, line, y0, y1, col):
    """The front wall's thickness round the door, from the house's face (y0) to the room (y1)."""
    pts = line[1:] + line[:1]
    mid = np.mean(np.array(line), 0)
    for (a, za), (b, zb) in zip(pts, pts[1:]):
        o = np.array([-(zb - za), 0, b - a])
        m = np.array([mid[0] - (a + b) / 2, 0, mid[1] - (za + zb) / 2])
        quad(r.s, (a, y0, za), (b, y0, zb), (b, y1, zb), (a, y1, za), col, o if o @ m > 0 else -o)


def shell(r, col, high=1.05, plaster=PLASTER, front=(), front_gaps=(), sides=("n", "w", "e"), wall_holes=None, posts=1.6, brace=False, ceiling=OAK, base=OAK):
    x0, x1, y0, y1, z0, z1 = r.box
    wall_holes = wall_holes or {}
    for side in sides:
        a0, a1 = (x0, x1) if side == "n" else (y0, y1)
        panelled(r, side, a0, a1, z0, z1, high=high, plaster=plaster, posts=posts, brace=brace, holes=wall_holes.get(side, ()), col=base, gaps=wall_holes.get(side + "-gaps", ()))
    panelled(r, "s", x0, x1, z0, z1, high=high, plaster=plaster, posts=posts, holes=front, gaps=front_gaps, col=base)
    # The ceiling: boards and beams.
    quad(r.s, (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1), wood(ceiling, GX, 0.8), (0, 0, -1))
    n = round((x1 - x0) / 1.35)
    for i in range(n):
        x = x0 + (x1 - x0) * (i + 0.5) / n
        raw_box(r.s, x - 0.1, x + 0.1, y0, y1, z1 - 0.2, z1 + 0.01, wood(DARK, GY), 0.02)
    t = 0.25
    r.solid(x0 - t, x0, y0 - t, y1 + t, z0 - 0.4, z1)
    r.solid(x1, x1 + t, y0 - t, y1 + t, z0 - 0.4, z1)
    r.solid(x0, x1, y1, y1 + t, z0 - 0.4, z1)
    r.solid(x0, x1, y0, y1, z0 - 0.4, z0)
    r.solid(x0, x1, y0, y1, z1, z1 + 0.2)


def front_solid(r, line, y0):
    """The front wall with its door left open."""
    x0, x1, ry, _, z0, z1 = r.box
    a, b, top = min(p[0] for p in line), max(p[0] for p in line), max(p[1] for p in line)
    r.solid(x0, a, y0, ry, z0 - 0.4, z1)
    r.solid(b, x1, y0, ry, z0 - 0.4, z1)
    r.solid(a, b, y0, ry, top, z1)
    r.solid(a, b, y0, ry, z0 - 0.4, z0)


# ---------------------------------------------------------------- what stands about


def flame(g, x, y, z, k=1.0, seed=0):
    """A candle's or a log's flame: three skins, the inner brightest."""
    for i, (w, h, col) in enumerate(((1.0, 1.0, FLAME[0]), (0.68, 0.74, FLAME[1]), (0.4, 0.5, FLAME[2]))):
        lean = 0.05 * k * math.sin(seed * 2.3)
        tube(g, [(x, y - 0.004 * i, z), (x + lean * 0.3, y - 0.012 * i * k, z + 0.3 * h * k), (x + lean * 0.7, y - 0.008 * i * k, z + 0.66 * h * k), (x + lean, y, z + h * k)], [0.13 * w * k, 0.2 * w * k, 0.11 * w * k, 0.003], 7, (*col, 0.45 if k < 0.2 else 0.55))


def candle(r, x, y, z, k=1.0, dish=True):
    if dish:
        raw_spin(r.s, [(0.075 * k, 0), (0.09 * k, 0.012), (0.03 * k, 0.014)], 9, c(0xB88A3E), (x, y, z))
    raw_spin(r.s, [(0.026 * k, 0.01), (0.024 * k, 0.15 * k), (0.001, 0.155 * k)], 7, CREAM, (x, y, z))
    flame(r.g, x, y, z + 0.15 * k, 0.085 * k, x * 7 + y)


def mug(s, x, y, z, deg=0.0, k=1.0, foam=True):
    q = Soup()
    raw_spin(q, [(0.052, 0), (0.058, 0.03), (0.053, 0.125), (0.047, 0.125), (0.046, 0.105), (0.001, 0.105)], 9, wood(HONEY, GZ))
    for z_ in (0.022, 0.1):
        raw_spin(q, [(0.06, z_), (0.059, z_ + 0.013)], 9, STEEL_D)
    tube(q, [(0.05, 0, 0.1), (0.092, 0, 0.095), (0.094, 0, 0.04), (0.054, 0, 0.03)], 0.009, 5, wood(OAK, GZ))
    if foam:
        raw_spin(q, [(0.05, 0.112), (0.056, 0.13), (0.035, 0.146), (0.001, 0.142)], 8, c(0xFFF3DC))
    s.merge(q, at(x, y, z, deg, k))


def plate(s, x, y, z, k=1.0, col=0xD9CDB6):
    raw_spin(s, [(0.07 * k, 0), (0.135 * k, 0.018 * k), (0.13 * k, 0.022 * k), (0.08 * k, 0.008 * k), (0.001, 0.007)], 12, c(col), (x, y, z))


def roast(s, x, y, z, deg=0.0, k=1.0):
    """The great roast on its bone, on a board with herbs."""
    q = Soup()
    raw_box(q, -0.34, 0.34, -0.17, 0.17, 0, 0.03, wood(HONEY), 0.012)
    meat = Soup()
    prof = [(0.001, -0.2), (0.075, -0.18), (0.125, -0.1), (0.14, 0.0), (0.12, 0.1), (0.07, 0.18), (0.028, 0.22)]
    tones = (0x7A3516, 0x8E4420, 0xA7552A, 0x9A4B22, 0xB0602E, 0x8A3F1C, 0x6E3014)
    raw_spin(meat, [(a, b, srgb(t)) for (a, b), t in zip(prof, tones)], 12, c(0x8E4420))
    raw_spin(meat, [(0.026, 0.19), (0.02, 0.3), (0.034, 0.33), (0.04, 0.36), (0.02, 0.385), (0.001, 0.38)], 7, c(0xF3E6CC))
    for i in range(5):
        a = i * 1.25
        raw_spin(meat, [(0.143 - 0.01 * abs(i - 2), -0.1 + i * 0.05), (0.146 - 0.01 * abs(i - 2), -0.085 + i * 0.05)], 12, c(0x5A2410))
    lay = np.array([[0, 0, 1, 0], [0, 1, 0, 0], [-1, 0, 0, 0.145], [0, 0, 0, 1.0]])
    q.merge(meat, lay)
    for i in range(9):
        b = i * 0.7
        raw_spin(q, [(0.001, -0.03), (0.034, 0), (0.001, 0.036)], 6, c((0xC9803A, 0xD9A24E, 0x9B4A2C)[i % 3]), (math.cos(b) * 0.24, math.sin(b) * 0.12, 0.055))
    for i in range(6):
        b = i * 1.05 + 0.4
        bloom.spray(q, np.array([math.cos(b) * 0.27, math.sin(b) * 0.13, 0.05]), (0, 0, 1), 0.05, (*srgb(0x4E7A34), 0.2), bloom.LEAF)
    s.merge(q, at(x, y, z, deg, k))


def cheese(s, x, y, z, k=1.0):
    raw_spin(s, [(0.13 * k, 0), (0.135 * k, 0.05 * k), (0.125 * k, 0.09 * k), (0.001, 0.092 * k)], 14, c(0xE3B34C), (x, y, z))
    q = Soup()
    extrude(q, [(0, 0), (0.12, 0), (0.1, 0.075), (0, 0.075)], np.eye(4), 0.07, c(0xF2CF72))
    s.merge(q, at(x + 0.2 * k, y - 0.06, z, 25, k))


def bottle(s, x, y, z, col=0x3E6B4A, k=1.0, kind=0):
    prof = [[(0.042, 0), (0.045, 0.16), (0.016, 0.22), (0.016, 0.29), (0.02, 0.3), (0.001, 0.3)], [(0.06, 0), (0.075, 0.08), (0.05, 0.16), (0.018, 0.2), (0.02, 0.26), (0.001, 0.26)], [(0.05, 0), (0.05, 0.13), (0.03, 0.17), (0.034, 0.2), (0.001, 0.2)]][kind % 3]
    raw_spin(s, [(a * k, b * k) for a, b in prof], 8, c(col), (x, y, z))


def lying(s, x, y, z, r=0.42, long=0.95, deg=0.0, tap=True):
    """A cask on its side, its head to -y, with a brass tap."""
    q = Soup()
    raw_spin(q, [(0.001, 0.03), (r * 0.8, 0.03), (r * 0.82, 0), (r * 0.95, long * 0.25), (r, long * 0.5), (r * 0.95, long * 0.75), (r * 0.82, long), (0.001, long - 0.03)], 14, wood(HONEY, GY))
    for t in (0.08, 0.28, 0.72, 0.92):
        k = 0.82 + 0.18 * math.sin(math.pi * t)
        raw_spin(q, [(r * k + 0.012, long * t - 0.025), (r * k + 0.014, long * t + 0.025)], 14, IRON)
    m = np.array([[1, 0, 0, 0], [0, 0, 1, 0], [0, -1, 0, 0], [0, 0, 0, 1.0]])
    s.merge(q, at(x, y, z, deg) @ m)
    if tap:
        t = Soup()
        raw_stick(t, (0, 0.02, -r * 0.45), (0, -0.12, -r * 0.45), 0.035, 0.035, GILT)
        raw_stick(t, (0, -0.1, -r * 0.45), (0, -0.1, -r * 0.45 - 0.08), 0.028, 0.028, GILT)
        raw_stick(t, (-0.045, -0.07, -r * 0.45 + 0.05), (0.045, -0.07, -r * 0.45 + 0.05), 0.02, 0.02, GILT)
        s.merge(t, at(x, y, z, deg))


def cask(r, x, y, k=1.0, z=0.0):
    q = Soup()
    raw_spin(q, [(0.27, 0), (0.33, 0.2), (0.355, 0.42), (0.33, 0.64), (0.27, 0.84), (0.245, 0.84), (0.245, 0.8), (0.001, 0.8)], 14, wood(HONEY, GZ))
    for t in (0.06, 0.24, 0.58, 0.76):
        e = 0.27 + 0.09 * math.sin(math.pi * t / 0.84)
        raw_spin(q, [(e + 0.008, t), (e + 0.012, t + 0.05)], 14, IRON)
    r.s.merge(q, at(x, y, z, x * 40, k))
    r.solid(x - 0.3 * k, x + 0.3 * k, y - 0.3 * k, y + 0.3 * k, z, z + 0.84 * k)


def trestle(r, x, y, long, wide=0.86, deg=90.0, seed=1, z=None):
    """A long table of three thick boards on carved ends, a bench to each side; returns its frame. `deg` 90: along y."""
    z = r.box[4] if z is None else z
    q = Soup()
    rnd = np.random.default_rng(seed)
    h = long / 2
    for i in range(3):
        a = -wide / 2 + wide * i / 3
        raw_box(q, -h - rnd.uniform(0, 0.04), h + rnd.uniform(0, 0.04), a + 0.004, a + wide / 3 - 0.004, 0.7, 0.775, wood(HONEY, GX, rnd.uniform(0.86, 1.08)), 0.014)
    for sg in (-1, 1):
        px = sg * (h - 0.42)
        raw_box(q, px - 0.05, px + 0.05, -wide * 0.4, wide * 0.4, 0.62, 0.7, wood(OAK, GY), 0.015)
        extrude(q, [(-0.16, 0.08), (0.16, 0.08), (0.09, 0.3), (0.13, 0.46), (0.27, 0.62), (-0.27, 0.62), (-0.13, 0.46), (-0.09, 0.3)], at(px, 0, 0, 90), 0.08, wood(OAK, GZ))
        raw_box(q, px - 0.07, px + 0.07, -wide * 0.42, wide * 0.42, 0, 0.09, wood(DARK, GY), 0.02)
    raw_stick(q, (-h + 0.42, 0, 0.3), (h - 0.42, 0, 0.3), 0.06, 0.12, wood(OAK))
    for sg in (-1, 1):
        o = sg * (wide / 2 + 0.33)
        raw_box(q, -h + 0.1, h - 0.1, o - 0.15, o + 0.15, 0.42, 0.475, wood(HONEY, GX, 0.9), 0.014)
        for e in (-1, 1):
            raw_box(q, e * (h - 0.5) - 0.04, e * (h - 0.5) + 0.04, o - 0.12, o + 0.12, 0, 0.42, wood(OAK, GZ), 0.012)
    m = at(x, y, z, deg)
    r.s.merge(q, m)
    k = abs(math.sin(math.radians(deg))) > 0.7
    dx, dy = (wide / 2, h) if k else (h, wide / 2)
    r.solid(x - dx, x + dx, y - dy, y + dy, z, z + 0.78)
    for sg in (-1, 1):
        o = m @ np.array([0, sg * (wide / 2 + 0.33), 0, 1.0])
        bx, by = (0.15, h - 0.1) if k else (h - 0.1, 0.15)
        r.solid(o[0] - bx, o[0] + bx, o[1] - by, o[1] + by, z, z + 0.47)
        n = max(1, int((long - 0.5) / 0.78))
        for i in range(n):
            p = m @ np.array([(i - (n - 1) / 2) * 0.8, sg * (wide / 2 + 0.31), 0, 1.0])
            d = m[:3, :3] @ np.array([0, -sg, 0])
            r.seat(p[0], p[1], z + 0.475, d[0], d[1])
    return m


def stool(r, x, y, dx, dy, z=None, high=0.47, seat=True):
    z = r.box[4] if z is None else z
    q = Soup()
    raw_spin(q, [(0.17, high - 0.045), (0.185, high - 0.02), (0.175, high), (0.001, high)], 11, wood(HONEY, GX))
    for i in range(3):
        a = i * math.tau / 3 + x
        raw_stick(q, (math.cos(a) * 0.17, math.sin(a) * 0.17, 0), (math.cos(a) * 0.1, math.sin(a) * 0.1, high - 0.03), 0.045, 0.045, wood(OAK, GZ))
    if high > 0.6:
        raw_spin(q, [(0.155, 0.26), (0.17, 0.275), (0.155, 0.29)], 11, STEEL_D)
    r.s.merge(q, at(x, y, z))
    if seat:
        r.seat(x, y, z + high, dx, dy)
        r.solid(x - 0.15, x + 0.15, y - 0.15, y + 0.15, z, z + high)


def chair(r, x, y, dx, dy, col=0x3E4FA0, z=None):
    """A bentwood chair with a cushion, looking (dx, dy)."""
    z = r.box[4] if z is None else z
    q = Soup()
    raw_spin(q, [(0.19, 0.42), (0.205, 0.44), (0.19, 0.455)], 12, wood(HONEY, GX))
    raw_spin(q, [(0.17, 0.455), (0.18, 0.475), (0.14, 0.5), (0.001, 0.505)], 12, c(col))
    for a in (0.7, 2.44, 3.85, 5.57):
        raw_stick(q, (math.cos(a) * 0.2, math.sin(a) * 0.2, 0), (math.cos(a) * 0.15, math.sin(a) * 0.15, 0.43), 0.034, 0.034, wood(OAK, GZ))
    tube(q, [(-0.17, 0.12, 0.42), (-0.19, 0.17, 0.7), (-0.13, 0.2, 0.9), (0, 0.21, 0.95), (0.13, 0.2, 0.9), (0.19, 0.17, 0.7), (0.17, 0.12, 0.42)], 0.018, 6, wood(OAK, GZ))
    tube(q, [(-0.09, 0.155, 0.44), (-0.1, 0.18, 0.68), (0, 0.195, 0.8), (0.1, 0.18, 0.68), (0.09, 0.155, 0.44)], 0.012, 5, wood(OAK, GZ))
    r.s.merge(q, at(x, y, z, math.degrees(math.atan2(dy, dx)) + 90))
    r.seat(x, y, z + 0.48, dx, dy)
    r.solid(x - 0.16, x + 0.16, y - 0.16, y + 0.16, z, z + 0.5)


def round_table(r, x, y, k=0.42, cloth=None, z=None):
    z = r.box[4] if z is None else z
    raw_spin(r.s, [(0.24, 0), (0.22, 0.04), (0.05, 0.08), (0.045, 0.4), (0.07, 0.5), (0.05, 0.68), (0.14, 0.72)], 10, wood(OAK, GZ), (x, y, z))
    raw_spin(r.s, [(k * 0.96, 0.72), (k, 0.735), (k, 0.75), (k * 0.97, 0.765), (0.001, 0.765)], 18, wood(HONEY, GX), (x, y, z))
    if cloth is not None:
        raw_spin(r.s, [(0.001, 0.772), (k * 0.99, 0.771), (k * 1.03, 0.74), (k * 1.02, 0.6), (k * 1.08, 0.54)], 18, c(cloth), (x, y, z), turn=x)
        raw_spin(r.s, [(k * 1.075, 0.535), (k * 1.06, 0.57)], 18, GILT, (x, y, z), turn=x)
    r.solid(x - k * 0.85, x + k * 0.85, y - k * 0.85, y + k * 0.85, z, z + 0.77)
    return z + 0.772


def shelf(s, x0, x1, y, z, deep=0.28, col=HONEY):
    """A board on two iron brackets on a wall that faces -y."""
    raw_box(s, x0, x1, y - deep, y, z, z + 0.04, wood(col), 0.01)
    for x in (x0 + 0.12, x1 - 0.12):
        raw_stick(s, (x, y - 0.02, z - 0.2), (x, y - deep + 0.04, z), 0.025, 0.03, IRON)


def pennant(s, x, y, z, wide, long, col):
    """A small banner on a rod before a beam, the white dragon on it."""
    h = wide / 2
    raw_stick(s, (x - h - 0.08, y - 0.03, z), (x + h + 0.08, y - 0.03, z), 0.035, 0.035, GILT)
    for k, cc, o in ((1.0, GILT, 0.0), (0.86, c(col), 0.008)):
        w, low = h * k, z - long + (1 - k) * 0.5
        extrude(s, [(-w, z - 0.02), (-w, low + 0.24), (0, low), (w, low + 0.24), (w, z - 0.02)], at(x, y - 0.03 - o), 0.006, cc, back=False)
    castle.crest(s, np.eye(4), x, y - 0.05, z - long * 0.42, wide * 0.62, IVORY)


def wheel_lamp(r, x, y, z, top, k=0.62, n=8, power=1.0):
    """A cart's wheel on chains, a candle on every spoke."""
    s = r.s
    p = [(math.cos(i * math.tau / 16) * k, math.sin(i * math.tau / 16) * k) for i in range(17)]
    for (a, b), (d, e) in zip(p, p[1:]):
        raw_stick(s, (x + a, y + b, z), (x + d, y + e, z), 0.08, 0.1, wood(OAK))
    for i in range(4):
        a = i * math.pi / 4
        raw_stick(s, (x - math.cos(a) * k, y - math.sin(a) * k, z), (x + math.cos(a) * k, y + math.sin(a) * k, z), 0.05, 0.05, wood(DARK))
    raw_spin(s, [(0.1, -0.07), (0.12, 0), (0.09, 0.09), (0.03, 0.12)], 9, IRON, (x, y, z))
    for i in range(4):
        a = i * math.pi / 2 + 0.4
        raw_stick(s, (x + math.cos(a) * k * 0.97, y + math.sin(a) * k * 0.97, z + 0.04), (x, y, z + 0.8), 0.016, 0.016, IRON)
    raw_stick(s, (x, y, z + 0.78), (x, y, top), 0.022, 0.022, IRON)
    for i in range(n):
        a = i * math.tau / n + 0.2
        candle(r, x + math.cos(a) * k, y + math.sin(a) * k, z + 0.05, 1.05)
    r.lamp(x, y, z - 0.15, 6.4, 1.15 * power, fire=1)


def lantern(r, x, y, z, top, col=(1.0, 0.72, 0.36), k=1.0, power=0.7):
    """A glass lamp on a chain."""
    s = r.s
    raw_stick(s, (x, y, z + 0.3 * k), (x, y, top), 0.014, 0.014, IRON)
    raw_spin(s, [(0.001, 0.34 * k), (0.03 * k, 0.3 * k), (0.12 * k, 0.21 * k), (0.115 * k, 0.19 * k)], 8, c(0x8A6330), (x, y, z), smooth_=False)
    raw_spin(r.g, [(0.105 * k, 0.19 * k), (0.115 * k, 0.09 * k), (0.07 * k, 0.0)], 8, (*col, 1.0), (x, y, z))
    raw_spin(s, [(0.08 * k, 0.01 * k), (0.07 * k, -0.03 * k), (0.001, -0.07 * k)], 8, c(0x8A6330), (x, y, z), smooth_=False)
    r.lamp(x, y, z, 5.0, power, tuple(np.array(col) * (1, 0.86, 0.85)), 0)


def hearth(r, side, a, wide=2.3, deep=0.95, top=6.2):
    """A great stone fireplace in a wall, a dragon's horns on its mantel, logs burning, a kettle over them."""
    q, g = Soup(), Soup()
    z = r.box[4]
    h = wide / 2
    for sg in (-1, 1):
        raw_box(q, sg * h, sg * (h - 0.42), -deep, 0, 0, 1.5, HEARTH, 0.04)
        raw_box(q, sg * (h + 0.05), sg * (h - 0.5), -deep - 0.05, 0, 0, 0.16, c(0x8E7E6A), 0.03)
        castle.horn(q, (sg * (h - 0.2), -deep + 0.12, 1.78), (sg, -0.35), 0.8, 0.12, IVORY, 0.55, 6)
    # A low arch of wedge stones.
    n = 9
    for i in range(n):
        t0, t1 = math.pi * i / n, math.pi * (i + 1) / n
        w = h - 0.42
        f = lambda t, k: (math.cos(t) * w * k, 1.02 + math.sin(t) * 0.42 * k)
        p = [f(t0 + 0.012, 1.0), f(t1 - 0.012, 1.0), (f(t1 - 0.012, 1.0)[0] * 1.12, 1.52), (f(t0 + 0.012, 1.0)[0] * 1.12, 1.52)]
        extrude(q, p, at(0, -deep + 0.14), 0.34, (*shade(HEARTH[:3], 0.86 + 0.09 * (i % 3)), 0.0))
    raw_box(q, -h - 0.12, h + 0.12, -deep - 0.14, 0, 1.5, 1.72, wood(OAK), 0.04)
    raw_box(q, -h - 0.06, h + 0.06, -deep - 0.06, 0, 1.72, 1.79, wood(HONEY), 0.02)
    # The hood narrows into the wall.
    v = [(-h, -deep, 1.79), (h, -deep, 1.79), (h * 0.62, -0.42, top - z), (-h * 0.62, -0.42, top - z)]
    quad(q, *v, HEARTH, (0, -1, 0.2))
    for sg in (-1, 1):
        quad(q, (sg * h, -deep, 1.79), (sg * h, 0, 1.79), (sg * h * 0.62, 0, top - z), (sg * h * 0.62, -0.42, top - z), HEARTH, (sg, 0, 0.2))
    # Inside: soot, a bed of embers, logs, fire.
    w = h - 0.42
    black = c(0x2A1D18)
    quad(q, (-w, -0.04, 0), (w, -0.04, 0), (w, -0.04, 1.5), (-w, -0.04, 1.5), black, (0, -1, 0))
    quad(q, (-w, -deep, 1.49), (w, -deep, 1.49), (w, 0, 1.49), (-w, 0, 1.49), black, (0, 0, -1))
    raw_box(q, -w, w, -deep, 0, 0, 0.1, c(0x6E5F52), 0.02)
    raw_box(q, -h - 0.1, h + 0.1, -deep - 0.5, -deep, -0.02, 0.07, c(0x9A8A76), 0.03)
    rnd = np.random.default_rng(5)
    for i in range(26):
        e = rnd.uniform(0.025, 0.06)
        raw_spin(g if i % 2 else q, [(0.001, -e * 0.5), (e, 0), (0.001, e * 0.6)], 5, (1.0, rnd.uniform(0.18, 0.4), 0.05, 0.5) if i % 2 else c(0x3A2A24), (rnd.uniform(-0.5, 0.5), -0.42 + rnd.uniform(-0.2, 0.22), 0.13), smooth_=False)
    for i, (x0, y0, z0, x1, y1, z1) in enumerate(((-0.48, -0.5, 0.17, 0.44, -0.36, 0.2), (-0.4, -0.26, 0.19, 0.5, -0.42, 0.18), (-0.3, -0.42, 0.33, 0.34, -0.34, 0.3))):
        tube(q, [(x0, y0, z0), ((x0 + x1) / 2, (y0 + y1) / 2 + 0.02, (z0 + z1) / 2 + 0.01), (x1, y1, z1)], [0.075, 0.085, 0.07], 8, wood(DARK, GX, 0.8))
    for i, (fx, k) in enumerate(((-0.34, 0.5), (-0.14, 0.78), (0.08, 0.9), (0.28, 0.66), (0.0, 0.55), (0.42, 0.4), (-0.45, 0.36))):
        flame(g, fx, -0.4 + 0.07 * (i % 3 - 1), 0.24, k, i)
    raw_stick(q, (-0.62, -0.42, 1.15), (0.62, -0.42, 1.15), 0.03, 0.03, IRON)
    raw_stick(q, (0.22, -0.42, 1.15), (0.22, -0.42, 0.98), 0.014, 0.014, IRON)
    raw_spin(q, [(0.1, 0.66), (0.17, 0.72), (0.18, 0.84), (0.13, 0.92), (0.15, 0.94), (0.001, 0.93)], 11, c(0x2E2A2C), (0.22, -0.42, 0))
    for i, x in enumerate((-0.85, -0.5, 0.62, 0.9)):
        raw_spin(q, [(0.05, 0), (0.07, 0.1), (0.03, 0.2), (0.045, 0.24), (0.001, 0.22)], 9, c((0x4F7F8C, 0xB4683F, 0x8A8F98, 0xD9A441)[i]), (x, -deep * 0.6, 1.79))
    x0, x1, y0, y1, *_ = r.box
    m = {"w": turn(90, x0, a, z), "n": turn(0, a, y1, z), "e": turn(-90, x1, a, z)}[side]
    r.s.merge(q, m)
    r.g.merge(g, m)
    for (px, py, pz, reach, power) in ((0, -0.62, 0.55, 6.6, 1.75), (0, -deep - 0.7, 0.6, 3.6, 0.6)):
        o = m @ np.array([px, py, pz, 1.0])
        r.lamp(o[0], o[1], o[2], reach, power, (1.0, 0.47, 0.17), 1)
    p = [m @ np.array([sx * (h + 0.05), sy, 0, 1.0]) for sx in (-1, 1) for sy in (0, -deep - 0.05)]
    xs, ys = [v[0] for v in p], [v[1] for v in p]
    r.solid(min(xs), max(xs), min(ys), max(ys), z, z + 2.4)
    return m


def rug(s, x, y, z, long, wide, deg, a, b, d):
    """A woven rug: a border, a field, a row of diamonds, fringes."""
    q = Soup()
    h, w = long / 2, wide / 2
    for k, (e, col) in enumerate(((0.0, a), (0.09, b), (0.13, a), (0.24, d))):
        quad(q, (-h + e, -w + e, 0.006 + k * 0.002), (h - e, -w + e, 0.006 + k * 0.002), (h - e, w - e, 0.006 + k * 0.002), (-h + e, w - e, 0.006 + k * 0.002), c(col), (0, 0, 1))
    n = max(1, round(long / 0.6))
    for i in range(n):
        px = -h + 0.24 + (long - 0.48) * (i + 0.5) / n
        for k, col in ((0.2, b), (0.11, a)):
            v = np.array([(px - k, 0, 0.015 - k * 0.01), (px, -k * 1.5, 0.015 - k * 0.01), (px + k, 0, 0.015 - k * 0.01), (px, k * 1.5, 0.015 - k * 0.01)])
            q.add(v, [[0, 1, 2, 3]], c(col), n=np.tile([0, 0, 1.0], (4, 1)))
    for sg in (-1, 1):
        for i in range(int(wide / 0.07)):
            yy = -w + 0.035 + i * 0.07
            quad(q, (sg * h, yy - 0.012, 0.005), (sg * (h + 0.08), yy - 0.012, 0.004), (sg * (h + 0.08), yy + 0.012, 0.004), (sg * h, yy + 0.012, 0.005), c(0xE4D5B4), (0, 0, 1))
    s.merge(q, at(x, y, z, deg))


def picture(s, m, wide, tall, sky, land, hill):
    """A small painting in a gilt frame on a wall that faces -y."""
    q = Soup()
    raw_box(q, -wide / 2 - 0.05, wide / 2 + 0.05, -0.05, 0, -tall / 2 - 0.05, tall / 2 + 0.05, GILT, 0.015)
    f = -0.053
    quad(q, (-wide / 2, f, -tall / 2), (wide / 2, f, -tall / 2), (wide / 2, f, tall / 2), (-wide / 2, f, tall / 2), c(sky), (0, -1, 0))
    ridge = [(-wide / 2, -tall * 0.05), (-wide * 0.2, tall * 0.18), (0, tall * 0.02), (wide * 0.22, tall * 0.26), (wide / 2, tall * 0.02), (wide / 2, -tall / 2), (-wide / 2, -tall / 2)]
    extrude(q, ridge, at(0, f - 0.003), 0.001, c(hill), back=False)
    extrude(q, [(-wide / 2, -tall * 0.2), (0, -tall * 0.12), (wide / 2, -tall * 0.24), (wide / 2, -tall / 2), (-wide / 2, -tall / 2)], at(0, f - 0.006), 0.001, c(land), back=False)
    s.merge(q, m)


def hold(name, build):
    """Something for a hand: its grip at the middle, upright."""
    q = Soup()
    build(q)
    hb.put(f"cd-hold-{name}", q)


# ---------------------------------------------------------------- the tavern


def tavern():
    """Hall with a gallery: hearth to the left, the bar under the gallery, two long tables, the stair along the right wall."""
    r = Room("tavern", -5.45, 5.45, -3.72, 4.2, 0.12, 6.28)
    s = r.s
    x0, x1, y0, y1, z0, z1 = r.box
    line = arch(0.2, 0.75, z0, 1.85)
    low = [rect(q - 0.62, q + 0.62, 0.95, 2.5) for q in (-4.2, -2.2, 2.6)]
    high = [rect(q - 0.52, q + 0.52, 4.35, 5.6) for q in (-4.0, -1.35, 1.35, 4.0)]
    shell(r, OAK, front=[line, *low, *high], front_gaps=((-0.7, 1.1), (-4.86, -3.54), (-2.86, -1.54), (1.94, 3.26)), posts=2.0, brace=True, high=0.8, wall_holes={"w-gaps": ((-0.95, 1.55),)})
    doorway(r, line, -4.105, y0, wood(OAK, GY))
    front_solid(r, line, -4.1)
    planks(s, x0, x1, y0, y1, z0, 0x9A6B42, 0.26, 3)
    for a in (-4.2, -2.2, 2.6):
        casement(r, "s", a, 0.95, 1.24, 1.55, 0x8E3038)
    for a in (-4.0, -1.35, 1.35, 4.0):
        casement(r, "s", a, 4.35, 1.04, 1.25, None)
    hearth(r, "w", 0.3, 2.4, 0.95, z1)
    castle.crest(s, turn(90, x0, 0.3, 0), 0, -0.62, z0 + 3.15, 1.35, IVORY)
    rug(s, -4.0, 0.3, z0, 2.3, 1.5, 90, 0x8C2B34, 0xE2B65A, 0x2F3F6E)
    for sg, a in ((-1, -1.0), (1, 1.62)):
        for k in range(11):
            row = k // 4
            tube(s, [(x0 + 0.05, a + sg * 0.12 + (k % 4) * 0.13 * sg + 0.05 * (row % 2), z0 + 0.08 + row * 0.12), (x0 + 0.52, a + sg * 0.12 + (k % 4) * 0.13 * sg + 0.05 * (row % 2), z0 + 0.08 + row * 0.12)], 0.062, 7, wood((OAK, HONEY, DARK)[k % 3]))
    r.solid(x0, x0 + 0.55, -1.6, -1.05, z0, z0 + 0.5)

    # The gallery on two posts over the bar, its rail of turned balusters.
    gz, gy = 3.16, 2.2
    raw_box(s, x0, x1, gy, y1, gz - 0.16, gz - 0.03, wood(OAK), 0.02)
    planks(s, x0, x1, gy, y1, gz, 0x8A5D38, 0.24, 9, "x")
    raw_box(s, x0, x1, gy - 0.1, gy + 0.12, gz - 0.34, gz + 0.02, wood(DARK), 0.03)
    for i in range(9):
        x = x0 + 0.5 + i * 1.24
        raw_box(s, x - 0.08, x + 0.08, gy, y1, gz - 0.34, gz - 0.14, wood(DARK, GY), 0.02)
    r.solid(x0, x1, gy - 0.05, y1, gz - 0.2, gz)
    for x in (-2.35, 0.55, 4.15):
        raw_box(s, x - 0.13, x + 0.13, gy - 0.02, gy + 0.24, z0, gz - 0.3, wood(OAK, GZ), 0.03)
        raw_box(s, x - 0.18, x + 0.18, gy - 0.07, gy + 0.29, z0, z0 + 0.32, wood(DARK, GZ), 0.03)
        for sg in (-1, 1):
            tube(s, [(x + sg * (0.1 + 0.72 * t ** 1.7), gy + 0.11, gz - 1.0 + 0.72 * math.sin(t * math.pi / 2)) for t in np.linspace(0, 1, 6)], [0.07, 0.075, 0.07, 0.065, 0.055, 0.045], 6, IVORY)
        r.solid(x - 0.15, x + 0.15, gy - 0.04, gy + 0.26, z0, gz - 0.3)
    rail_to = 4.22
    n = 40
    for i in range(n + 1):
        x = x0 + 0.08 + (rail_to - x0 - 0.08) * i / n
        if i % 8 == 0:
            raw_box(s, x - 0.06, x + 0.06, gy - 0.04, gy + 0.08, gz, gz + 1.08, wood(DARK, GZ), 0.015)
            raw_spin(s, [(0.06, 0), (0.075, 0.05), (0.001, 0.13)], 7, wood(HONEY, GZ), (x, gy + 0.02, gz + 1.08))
        else:
            raw_spin(s, [(0.026, 0), (0.045, 0.16), (0.02, 0.34), (0.036, 0.62), (0.024, 0.94)], 6, wood(HONEY, GZ), (x, gy + 0.02, gz + 0.02))
    raw_box(s, x0, rail_to + 0.06, gy - 0.05, gy + 0.09, gz + 0.94, gz + 1.02, wood(HONEY), 0.02)
    r.solid(x0, rail_to + 0.06, gy - 0.04, gy + 0.08, gz, gz + 1.05)
    # Banners hang from the rail.
    for x, col in ((-3.9, 0x9C2F3C), (-0.9, 0x2F4A86), (2.35, 0x9C2F3C)):
        if col == 0x9C2F3C:
            pennant(s, x, gy - 0.13, gz + 0.02, 0.78, 1.0, col)
        else:
            sh.shield(s, at(x, gy - 0.13, gz - 0.12), 0.8, c(col))

    # The stair along the right wall.
    sx, sy0, sy1 = 4.3, -2.75, gy
    steps = 15
    for i in range(steps):
        t0, t1 = i / steps, (i + 1) / steps
        ya, yb, zz = sy0 + (sy1 - sy0) * t0, sy0 + (sy1 - sy0) * t1, z0 + (gz - z0) * t1
        raw_box(s, sx, x1, ya - 0.03, yb + 0.01, zz - 0.055, zz, wood(HONEY, GX, 0.9 + 0.06 * (i % 3)), 0.01)
        quad(s, (sx, ya, zz - 0.055 - (gz - z0) / steps), (x1, ya, zz - 0.055 - (gz - z0) / steps), (x1, ya, zz - 0.05), (sx, ya, zz - 0.05), wood(OAK), (0, -1, 0))
        if i % 2 == 0:
            raw_spin(s, [(0.024, 0), (0.04, 0.16), (0.02, 0.36), (0.034, 0.62), (0.022, 0.9)], 6, wood(HONEY, GZ), (sx + 0.06, (ya + yb) / 2, zz))
    raw_stick(s, (sx + 0.03, sy0, z0 + 0.02), (sx + 0.03, sy1, gz - 0.02), 0.07, 0.3, wood(DARK, GY))
    raw_stick(s, (sx + 0.06, sy0 + 0.05, z0 + 1.1), (sx + 0.06, sy1 + 0.05, gz + 1.02), 0.09, 0.08, wood(HONEY, GY))
    raw_box(s, sx - 0.03, sx + 0.15, sy0 - 0.04, sy0 + 0.14, z0, z0 + 1.2, wood(DARK, GZ), 0.02)
    raw_spin(s, [(0.07, 0), (0.1, 0.07), (0.07, 0.15), (0.001, 0.18)], 8, wood(HONEY, GZ), (sx + 0.06, sy0 + 0.05, z0 + 1.2))
    # Boarded in below, with a cupboard's door.
    v = [(sx + 0.04, sy0, z0), (sx + 0.04, sy1, z0), (sx + 0.04, sy1, gz - 0.1), (sx + 0.04, sy0 + 0.05, z0 + 0.05)]
    quad(s, *v, wood(OAK, GZ, 0.9), (-1, 0, 0))
    raw_box(s, sx, sx + 0.05, 0.55, 1.35, z0 + 0.05, z0 + 1.7, wood(HONEY, GZ), 0.02)
    raw_spin(s, [(0.001, 0), (0.03, 0.012), (0.001, 0.05)], 7, GILT, (sx - 0.02, 0.68, z0 + 0.9))
    r.ramp(sx, x1, sy0 - 0.1, z0, sy1 + 0.02, gz)
    r.solid(sx - 0.03, sx + 0.1, sy0 + 1.3, sy1, z0, z0 + 1.0)
    r.solid(sx - 0.03, sx + 0.1, sy0 + 3.0, sy1, z0, gz)

    # The bar: an L of oak with a brass rail, casks on a rack behind it, bottles over them.
    bx0, bx1, by = -1.75, 3.55, 1.35
    raw_box(s, bx0, bx1, by, by + 0.5, z0, z0 + 1.0, wood(OAK, GZ), 0.02)
    raw_box(s, bx0 - 0.1, bx1 + 0.1, by - 0.14, by + 0.56, z0 + 1.0, z0 + 1.075, wood(HONEY), 0.025)
    for i in range(8):
        a, b = bx0 + (bx1 - bx0) * i / 8 + 0.06, bx0 + (bx1 - bx0) * (i + 1) / 8 - 0.06
        raw_box(s, a, b, by - 0.03, by + 0.01, z0 + 0.2, z0 + 0.88, wood(HONEY, GZ, 0.88), 0.015)
        hb.diamond(s, (a + b) / 2, by - 0.035, z0 + 0.54, 0.13, GILT, wood(OAK, GZ))
    tube(s, [(bx0, by - 0.16, z0 + 0.17), (bx1, by - 0.16, z0 + 0.17)], 0.022, 6, GILT)
    for i in range(5):
        raw_stick(s, (bx0 + 0.2 + i * 1.22, by, z0 + 0.17), (bx0 + 0.2 + i * 1.22, by - 0.17, z0 + 0.17), 0.025, 0.025, GILT)
    r.solid(bx0 - 0.08, bx1 + 0.08, by - 0.08, by + 0.54, z0, z0 + 1.3)
    for i, x in enumerate((-1.25, -0.4, 0.45, 1.3, 2.15, 3.0)):
        stool(r, x, by - 0.52, 0, 1, high=0.76)
    for i, x in enumerate((-1.2, 0.5, 1.35)):
        mug(s, x, by + 0.02, z0 + 1.075, 40 * i)
    plate(s, 2.2, by + 0.12, z0 + 1.075, 1.2)
    cheese(s, 2.2, by + 0.12, z0 + 1.09, 0.8)
    candle(r, 3.3, by + 0.3, z0 + 1.075, 1.4)
    candle(r, -0.45, by + 0.36, z0 + 1.075, 1.4)
    # A small cask with a tap on the counter.
    lying(s, 2.75, by + 0.12, z0 + 1.32, 0.2, 0.42)
    raw_box(s, 2.58, 2.92, by + 0.18, by + 0.48, z0 + 1.075, z0 + 1.15, wood(DARK), 0.01)
    # Behind it.
    raw_box(s, -1.7, 3.4, y1 - 0.98, y1 - 0.02, z0 + 0.12, z0 + 0.24, wood(DARK), 0.02)
    for i in range(5):
        lying(s, -1.2 + i * 1.04, y1 - 0.98, z0 + 0.7, 0.44, 0.92)
    raw_box(s, -1.75, 3.45, y1 - 0.42, y1 - 0.02, z0 + 1.24, z0 + 1.3, wood(HONEY), 0.015)
    r.solid(-1.75, 3.45, y1 - 1.0, y1, z0, z0 + 1.3)
    rnd = np.random.default_rng(12)
    for row, zz in enumerate((1.3, 1.78, 2.2)):
        if row:
            shelf(s, -1.7, 3.4, y1, z0 + zz - 0.04, 0.26)
        for i in range(17):
            x = -1.58 + i * 0.3
            pick = rnd.integers(6)
            col = (0x3E6B4A, 0x7A3B2A, 0x4A5F9A, 0xC98A36, 0x6A4C8C, 0x3F7F86)[rnd.integers(6)]
            if pick < 4:
                bottle(s, x, y1 - 0.15, z0 + zz, col, rnd.uniform(0.9, 1.15), pick)
            elif pick == 4:
                mug(s, x, y1 - 0.15, z0 + zz, rnd.uniform(0, 360), 1.0, False)
            else:
                raw_spin(s, [(0.08, 0), (0.09, 0.02), (0.06, 0.16), (0.001, 0.17)], 9, c(0xC9A24E), (x, y1 - 0.15, z0 + zz))
    r.spot("keeper", 1.35, 2.22, 0, -1)
    r.lamp(1.0, 2.5, z0 + 2.2, 4.2, 0.95, fire=1)
    lantern(r, -0.3, 1.9, z0 + 2.2, gz - 0.3, power=0.55)
    lantern(r, 2.4, 1.9, z0 + 2.2, gz - 0.3, power=0.55)

    # Two long tables with what is on them.
    for n_, (tx, ty, long) in enumerate(((-2.35, -1.35, 3.3), (2.35, -1.35, 3.1))):
        trestle(r, tx, ty, long, 0.88, 90, 4 + n_)
        zt = z0 + 0.776
        roast(s, tx + 0.02, ty + (0.35 if n_ else -0.3), zt, 80 + 15 * n_, 1.05)
        for i in range(4):
            for sg in (-1, 1):
                yy = ty + (i - 1.5) * 0.8
                if (i * 3 + n_ + (sg > 0)) % 5 == 4:
                    continue
                plate(s, tx + sg * 0.3, yy, zt, 0.9, (0xD9CDB6, 0xC7B391)[(i + n_) % 2])
                k = (i + n_ * 2 + (sg > 0) * 3) % 4
                if k == 0:
                    sh.loaf(s, tx + sg * 0.3, yy, zt + 0.015, 0.75, a=0.0, deg=30 * i)
                elif k == 1:
                    cheese(s, tx + sg * 0.3 - 0.05, yy, zt + 0.012, 0.45)
                elif k == 2:
                    raw_spin(s, [(0.07, 0.01), (0.095, 0.05), (0.085, 0.052), (0.001, 0.035)], 10, c(0x8A5A34), (tx + sg * 0.3, yy, zt + 0.01))
                    raw_spin(s, [(0.08, 0.047), (0.001, 0.05)], 10, c(0xC26A2C), (tx + sg * 0.3, yy, zt + 0.01))
                if (i + (sg > 0)) % 2 == 0:
                    mug(s, tx + sg * 0.17, yy + 0.2, zt, 90 * i)
        candle(r, tx - 0.03, ty + (-0.62 if n_ else 0.75), zt, 1.5)
        candle(r, tx + 0.05, ty + (1.1 if n_ else -1.2), zt, 1.3)
        bottle(s, tx + 0.06, ty + (-0.95 if n_ else 1.15), zt, 0x3E6B4A, 1.1)
        cheese(s, tx - 0.02, ty + (-0.25 if n_ else 0.35), zt, 0.75)
        wheel_lamp(r, tx, ty, 3.35, z1 - 0.1, 0.66)
    # A quiet corner under the gallery, left of the bar.
    zt = round_table(r, -3.75, 3.15, 0.45)
    candle(r, -3.75, 3.2, zt, 1.4)
    mug(s, -3.6, 2.95, zt, 200)
    for i in range(6):
        raw_box(s, -3.95 + 0.06 * (i % 3), -3.9 + 0.06 * (i % 3), 3.2 + 0.05 * (i // 3), 3.24 + 0.05 * (i // 3), zt, zt + 0.005, c((0xF3E8D2, 0x9C2F3C)[i % 2]), 0)
    for a in (0.5, 2.3, 4.4):
        stool(r, -3.75 + math.cos(a) * 0.78, 3.15 + math.sin(a) * 0.72, -math.cos(a), -math.sin(a))
    r.lamp(-3.75, 3.1, z0 + 1.5, 3.4, 0.7, fire=1)
    # Up on the gallery.
    for i, x in enumerate((-4.1, -0.9, 2.3)):
        zt = round_table(r, x, 3.25, 0.42, z=gz)
        candle(r, x + 0.08, 3.3, zt, 1.3)
        mug(s, x - 0.18, 3.1, zt, 60 * i)
        plate(s, x + 0.2, 3.12, zt, 0.8)
        for sg in (-1, 1):
            stool(r, x + sg * 0.76, 3.25, -sg, 0, z=gz)
        r.lamp(x, 3.2, gz + 1.7, 3.8, 0.75, fire=1)
        lantern(r, x, 3.25, gz + 1.95, z1 - 0.1, power=0.35)
    for i, (x, sky, land, hill) in enumerate(((-2.5, 0x8FB4D8, 0x4E7A3A, 0x7F8FA8), (0.7, 0xF0B878, 0x3E5A3E, 0x6A5A7A), (4.0, 0x6F86B8, 0x5A7A4A, 0xE8ECF2))):
        picture(s, at(x, y1 - 0.02, gz + 1.75), 0.95, 0.62, sky, land, hill)
    # Walls: shields, crossed swords, antlers, the lute.
    for x, col in ((-3.2, 0x2F4A86), (0.0, 0x9C2F3C), (2.67, 0x3C6B4A)):
        sh.shield(s, turn(180, x, y0 + 0.08, 3.55), 0.85, c(col))
    for a, sg in ((-2.6, 1), (-2.6, -1)):
        rr = math.radians(38 * sg)
        k = np.array([[math.cos(rr), 0, math.sin(rr), 0], [0, 1, 0, 0], [-math.sin(rr), 0, math.cos(rr), -0.55], [0, 0, 0, 1.0]])
        sh.sword(s, turn(90, x0 + 0.07, a, z0 + 2.35) @ k, 1.15)
    q = Soup()
    raw_spin(q, [(0.001, 0), (0.12, 0.06), (0.16, 0.2), (0.11, 0.36), (0.035, 0.44)], 10, wood(HONEY, GZ))
    raw_stick(q, (0, -0.02, 0.4), (0, -0.02, 0.85), 0.045, 0.03, wood(DARK, GZ))
    raw_spin(q, [(0.04, 0), (0.001, 0.004)], 9, c(0x20140E), (0, -0.155, 0.2))
    s.merge(q, turn(90, x0 + 0.16, 2.0, z0 + 1.5) @ np.diag([1, 0.6, 1, 1]))
    # By the door: a board of notes, a cask with umbrellas and sticks, hooks with cloaks.
    q = Soup()
    raw_box(q, -0.5, 0.5, -0.05, 0, 0, 0.75, wood(HONEY), 0.02)
    for i in range(8):
        x, zz = -0.36 + 0.24 * (i % 4), 0.44 - 0.33 * (i // 4)
        quad(q, (x - 0.08, -0.054, zz), (x + 0.08, -0.054, zz - 0.02 * (i % 3 - 1)), (x + 0.08, -0.054, zz + 0.2), (x - 0.08, -0.054, zz + 0.2 - 0.02 * (i % 3 - 1)), c((0xF3E8D2, 0xE6D3A8, 0xF6EFE0)[i % 3]), (0, -1, 0))
        raw_stick(q, (x, -0.055, zz + 0.18), (x, -0.07, zz + 0.18), 0.018, 0.018, c(0xB23A3A))
    s.merge(q, turn(-90, x1, -3.2, z0 + 1.25))
    for i, col in enumerate((0x3C5A46, 0x6E3A32, 0x3E4C78)):
        y = -3.45 + 0.42 * i
        raw_stick(s, (x0 + 0.03, y, z0 + 1.85), (x0 + 0.13, y, z0 + 1.88), 0.03, 0.03, IRON)
        raw_spin(s, [(0.02, 1.86), (0.09, 1.78), (0.15, 1.3), (0.2, 0.75), (0.17, 0.74)], 7, c(col), (x0 + 0.14, y, z0), turn=i)
    cask(r, 3.95, 2.75, 1.0, z0)
    cask(r, -5.0, -2.05, 0.95, z0)
    for sg, col in ((0, 0xE6D7B4), (1, 0xD8C39A)):
        raw_spin(s, [(0.2, 0), (0.28, 0.15), (0.25, 0.42), (0.1, 0.54), (0.16, 0.64), (0.001, 0.58)], 10, c(col), (-5.1 + 0.12 * sg, 3.85 - 0.5 * sg, z0))
    # Strings of garlic, onions and herbs from the gallery's beam.
    for i in range(6):
        x = 3.75 if i > 4 else i - 1.4
        for k in range(5):
            raw_spin(s, [(0.001, -0.04), (0.042, 0), (0.001, 0.05)], 6, c((0xEDE3CC, 0xB8622E)[i % 2]), (x + 0.03 * (k % 2), gy + 0.3, gz - 0.42 - 0.075 * k))
    r.spot("serve", 0.2, -2.2, 0, 1)
    r.spot("serve", 0.35, 0.35, 0, -1)
    r.spot("door", 0.2, -2.9, 0, 1)
    r.done()


# ---------------------------------------------------------------- the café


def cafe():
    """A long bright room behind the terrace: the counter with its cakes opposite the door, small tables to both sides, books at one end, a stove at the other."""
    r = Room("cafe", -6.88, 6.88, 4.56, 7.92, 0.34, 4.02)
    s = r.s
    x0, x1, y0, y1, z0, z1 = r.box
    blue, sky = 0x3F4F86, (*srgb(0xEFE4CC), 0.06)
    arches = [arch(cx, hw, z0, sp) for cx, hw, sp in ((-4.7, 1.45, 2.1), (0.0, 1.5, 2.25), (4.7, 1.45, 2.1))]
    shell(r, blue, front=arches, front_gaps=((-6.2, -3.2), (-1.5, 1.5), (3.2, 6.2)), posts=2.3, high=1.15, plaster=sky, base=blue, ceiling=PALE, wall_holes={"w": [rect(5.65, 6.85, 1.35, 3.1)], "e": [rect(5.65, 6.85, 1.35, 3.1)]})
    tiles(s, x0, x1, y0, y1, z0, 0xD8CBB4, 0x8FA0BE)
    for side in "we":
        casement(r, side, 6.25, 1.35, 1.2, 1.75, 0xE3C46A)
    # The cake counters stand in the side arches: their backs, seen from the room.
    for cx in (-4.7, 4.7):
        raw_box(s, cx - 1.45, cx + 1.45, y0 + 0.02, y0 + 0.12, z0, z0 + 0.93, wood(blue, GZ), 0.02)
        raw_box(s, cx - 1.47, cx + 1.47, y0 - 0.1, y0 + 0.2, z0 + 0.92, z0 + 1.0, wood(HONEY), 0.02)
        r.solid(cx - 1.5, cx + 1.5, y0 - 0.3, y0 + 0.16, z0, z0 + 1.0)
    for a, b in ((x0, -6.15), (-3.25, -1.5), (1.5, 3.25), (6.15, x1)):
        r.solid(a, b, y0 - 0.3, y0, z0, z1)
    r.solid(x0, x1, y0 - 0.6, y0, z0 - 0.4, z0)

    # The counter: glass over cakes, a marble top, a dragon boiler that steams.
    cx0, cx1, cy = -1.75, 1.75, 6.35
    raw_box(s, cx0, cx1, cy, cy + 0.55, z0, z0 + 0.62, wood(blue, GZ), 0.025)
    for i in range(6):
        a, b = cx0 + (cx1 - cx0) * i / 6 + 0.05, cx0 + (cx1 - cx0) * (i + 1) / 6 - 0.05
        raw_box(s, a, b, cy - 0.025, cy + 0.01, z0 + 0.12, z0 + 0.54, wood(0x5468A6, GZ), 0.012)
        hb.diamond(s, (a + b) / 2, cy - 0.03, z0 + 0.33, 0.1, GILT, wood(blue, GZ))
    raw_box(s, cx0 - 0.06, cx1 + 0.06, cy - 0.06, cy + 0.6, z0 + 1.05, z0 + 1.1, c(0xF2ECE0), 0.015)
    for x in (cx0, -0.58, 0.58, cx1):
        raw_stick(s, (x, cy, z0 + 0.62), (x, cy, z0 + 1.05), 0.035, 0.035, GILT)
        raw_stick(s, (x, cy + 0.53, z0 + 0.62), (x, cy + 0.53, z0 + 1.05), 0.035, 0.035, GILT)
    raw_box(s, cx0, cx1, cy + 0.5, cy + 0.53, z0 + 0.62, z0 + 1.05, c(0xE8D8B8), 0)
    cakes = (((0xF2B7C4, 0xFBE9D2, 0xF2B7C4), 1.0), ((0x7A4128, 0xF3E3C6), 0.95), ((0xBFD9C0, 0xF7F0DC), 0.95), ((0xF6E7C8, 0xE9A6B4), 1.0), ((0xC9B6E8, 0xF6F0FA), 0.95), ((0xE8B45A, 0xF9E7BC), 0.95))
    for i, (cols, k) in enumerate(cakes):
        sh.cake(s, cx0 + 0.32 + i * 0.57, cy + 0.25, z0 + 0.62, k * 0.9, cols[:2], 0.0)
    r.solid(cx0 - 0.05, cx1 + 0.05, cy - 0.05, cy + 0.6, z0, z0 + 1.45)
    r.lamp(0, cy - 0.35, z0 + 1.6, 3.6, 0.8, (1.0, 0.74, 0.44))
    q = Soup()
    raw_spin(q, [(a, b, srgb(t)) for a, b, t in ((0.17, 0, 0x7E4E2C), (0.2, 0.04, 0xA8703F), (0.08, 0.08, 0x7E4E2C), (0.2, 0.2, 0xA8703F), (0.23, 0.36, 0xD6A268), (0.19, 0.5, 0xE8BE86), (0.1, 0.58, 0xB88150), (0.06, 0.6, 0x7E4E2C), (0.07, 0.66, 0xD6A268), (0.001, 0.72, 0xE8BE86))], 22, c(0xB88150))
    for t in (0.2, 0.33, 0.47):
        e = 0.2 if t < 0.3 else 0.234 if t < 0.4 else 0.206
        raw_spin(q, [(e, t), (e + 0.007, t + 0.012), (e, t + 0.024)], 22, c(0x6E4326))
    tube(q, [(0, -0.2, 0.3), (0, -0.3, 0.32), (0, -0.34, 0.42), (0, -0.42, 0.44)], [0.045, 0.035, 0.03, 0.035], 9, c(0xB88150))
    for sg in (-1, 1):
        castle.horn(q, (sg * 0.06, 0, 0.62), (sg, 0), 0.22, 0.026, IVORY, 0.6, 4)
        tube(q, [(sg * 0.2, 0, 0.3), (sg * 0.32, 0, 0.42), (sg * 0.2, 0, 0.5)], 0.016, 5, c(0x9C6A2A))
    s.merge(q, at(-1.32, cy + 0.27, z0 + 1.1, 0, 1.15))
    for i in range(5):
        sh.cup(s, 0.15 + i * 0.15, cy + 0.38, z0 + 1.1, 1.0)
        raw_spin(s, [(0.05, 0), (0.095, 0.012), (0.001, 0.006)], 10, c(0xF6EEDC), (0.15 + i * 0.15, cy + 0.38, z0 + 1.098))
    raw_spin(s, [(0.16, 0), (0.05, 0.03), (0.04, 0.13), (0.2, 0.16), (0.19, 0.17), (0.001, 0.165)], 14, c(0xF3E6CC), (1.3, cy + 0.27, z0 + 1.1))
    sh.cake(s, 1.3, cy + 0.27, z0 + 1.2, 0.85, (0xF2B7C4, 0xFBE9D2, 0xF2B7C4), 0.0)
    # The wall behind: shelves of cups, tins and jars round a chalk board, the crest.
    for zz in (1.45, 1.95, 2.45):
        for a, b in ((-2.2, -0.75), (0.75, 2.2)):
            shelf(s, a, b, y1, z0 + zz, 0.26)
            rnd = np.random.default_rng(int(zz * 10 + a * 3) % 77)
            for i in range(7):
                x = a + 0.12 + i * 0.2
                k = rnd.integers(5)
                if k < 2:
                    sh.cup(s, x, y1 - 0.13, z0 + zz + 0.04, 1.15)
                elif k == 2:
                    raw_spin(s, [(0.065, 0), (0.065, 0.14), (0.05, 0.15), (0.055, 0.18), (0.001, 0.19)], 9, c((0x7A9CC8, 0xD98A7A, 0x9ABF9A, 0xE2B24A)[rnd.integers(4)]), (x, y1 - 0.13, z0 + zz + 0.04))
                elif k == 3:
                    raw_spin(s, [(0.06, 0), (0.08, 0.06), (0.05, 0.13), (0.02, 0.15), (0.001, 0.17)], 9, c((0xF3E6CC, 0x6E86C8)[rnd.integers(2)]), (x, y1 - 0.13, z0 + zz + 0.04))
                else:
                    bottle(s, x, y1 - 0.13, z0 + zz + 0.04, (0xC98A36, 0x8A4B6A)[rnd.integers(2)], 0.75, 2)
    raw_box(s, -0.6, 0.6, y1 - 0.14, y1, z0 + 1.3, z0 + 2.3, wood(HONEY), 0.02)
    quad(s, (-0.52, y1 - 0.145, z0 + 1.38), (0.52, y1 - 0.145, z0 + 1.38), (0.52, y1 - 0.145, z0 + 2.22), (-0.52, y1 - 0.145, z0 + 2.22), c(0x24312D), (0, -1, 0))
    for i in range(6):
        zz = z0 + 2.06 - i * 0.12
        raw_stick(s, (-0.42, y1 - 0.15, zz), (-0.42 + (0.4, 0.52, 0.34, 0.46, 0.5, 0.3)[i], y1 - 0.15, zz), 0.008, 0.022, c(0xE9DFC8))
        raw_stick(s, (0.26, y1 - 0.15, zz), (0.4, y1 - 0.15, zz), 0.008, 0.022, c(0xF0C070))
    castle.crest(s, np.eye(4), 0, y1 - 0.13, z0 + 2.95, 0.85, GILT)
    raw_box(s, -2.2, 2.2, y1 - 0.42, y1, z0, z0 + 0.88, wood(blue, GZ), 0.02)
    raw_box(s, -2.24, 2.24, y1 - 0.45, y1, z0 + 0.88, z0 + 0.93, c(0xF2ECE0), 0.015)
    r.solid(-2.2, 2.2, y1 - 0.44, y1, z0, z0 + 0.93)
    r.spot("keeper", -0.35, 7.2, 0, -1)
    r.spot("serve", 1.0, 5.6, 0.3, -1)

    # Tables: two to each side, chairs at the ends, a long cushioned bench along the wall.
    k = 0
    for sg in (-1, 1):
        a, b = sorted((sg * 2.75, sg * 5.55))
        raw_box(s, a, b, y1 - 0.5, y1 - 0.02, z0 + 0.12, z0 + 0.4, wood(HONEY, GZ), 0.02)
        n = 4
        for i in range(n):
            p, q_ = a + (b - a) * i / n + 0.012, a + (b - a) * (i + 1) / n - 0.012
            raw_box(s, p, q_, y1 - 0.54, y1 - 0.1, z0 + 0.4, z0 + 0.5, c((0x8E3F62, 0xA24C70)[i % 2]), 0.035)
            raw_box(s, p, q_, y1 - 0.13, y1 - 0.02, z0 + 0.5, z0 + 0.98, c((0xA24C70, 0x8E3F62)[i % 2]), 0.035)
        r.solid(a, b, y1 - 0.52, y1, z0, z0 + 0.48)
        r.solid(a, b, y1 - 0.12, y1, z0, z0 + 1.0)
        for x in (sg * 3.35, sg * 4.85):
            zt = round_table(r, x, 6.6, 0.4, (0xF3EAD6, 0xDDE3F6)[k % 2])
            r.seat(x, y1 - 0.32, z0 + 0.5, 0, -1)
            chair(r, x - 0.32, 5.86, 0.35, 1, 0x3E4FA0)
            sh.cup(s, x - 0.16, 6.42, zt, 1.1)
            sh.cup(s, x + 0.1, 6.78, zt, 1.1)
            if k % 2:
                raw_spin(s, [(0.05, 0), (0.07, 0.08), (0.035, 0.17)], 8, c(0x6E86C8), (x + 0.02, 6.6, zt))
                bouquet(s, x + 0.02, 6.6, zt + 0.24, 0.1, sh.VIOLET, 30 + k, 9)
            else:
                plate(s, x + 0.18, 6.52, zt, 0.75, 0xF6EEDC)
                q = Soup()
                extrude(q, [(0, 0), (0.12, 0), (0.12, 0.07), (0, 0.07)], np.eye(4), 0.07, c(0xF2B7C4))
                s.merge(q, at(x + 0.13, 6.52, zt + 0.012, 30))
                candle(r, x + 0.02, 6.64, zt, 1.0)
            k += 1
        for i, x in enumerate((sg * 3.35, sg * 4.85)):
            lantern(r, x, 6.45, z0 + 2.15, z1 - 0.12, ((1.0, 0.66, 0.36), (1.0, 0.78, 0.5))[i], 1.25, 0.8)
    lantern(r, 0, 5.5, z0 + 2.6, z1 - 0.12, k=1.5, power=0.8)
    # Pictures over the benches.
    for x, col in ((-4.1, (0xBFD4EE, 0x6E9A56, 0x8FA6C8)), (4.1, (0xF6D2A8, 0x7A9A5A, 0xC08A9A))):
        picture(s, at(x, y1 - 0.02, z0 + 1.95), 1.15, 0.7, *col)
    # Books at the left end, a tiled stove at the right.
    rnd = np.random.default_rng(4)
    q = Soup()
    raw_box(q, -0.55, 0.55, -0.34, 0, 0, 2.5, wood(HONEY, GZ), 0.02)
    for lv in range(5):
        zz = 0.16 + lv * 0.46
        quad(q, (-0.49, -0.345, zz), (0.49, -0.345, zz), (0.49, -0.345, zz + 0.4), (-0.49, -0.345, zz + 0.4), wood(DARK, GX, 0.6), (0, -1, 0))
        x = -0.47
        while x < 0.42:
            t = rnd.uniform(0.03, 0.06)
            raw_box(q, x, x + t - 0.004, -0.4, -0.35, zz, zz + rnd.uniform(0.24, 0.36), c((0x9C3D3A, 0x2F6F78, 0xD8A24A, 0x5B4B86, 0x5F8A4C, 0xE6D3B0)[rnd.integers(6)]), 0)
            x += t
    s.merge(q, turn(0, -6.2, y1, z0))
    r.solid(-6.76, -5.64, y1 - 0.42, y1, z0, z0 + 2.5)
    q = Soup()
    raw_box(q, -0.42, 0.42, -0.75, 0, 0, 0.14, c(0x5B6A9A), 0.02)
    raw_box(q, -0.38, 0.38, -0.71, 0, 0.14, 1.75, c(0xE9E2D2), 0.03)
    for i in range(4):
        for j in range(8):
            if 1 <= i <= 2 and j < 3:
                continue
            raw_box(q, -0.36 + i * 0.18 + 0.006, -0.36 + (i + 1) * 0.18 - 0.006, -0.73, -0.7, 0.17 + j * 0.195, 0.17 + (j + 1) * 0.195 - 0.012, c((0x5F78B4, 0xF1EBDC)[(i + j) % 2]), 0.008)
    raw_box(q, -0.45, 0.45, -0.78, 0, 1.75, 1.87, c(0x5B6A9A), 0.02)
    raw_box(q, -0.17, 0.17, -0.735, -0.7, 0.2, 0.7, c(0x3A3638), 0.01)
    g = Soup()
    quad(g, (-0.13, -0.74, 0.26), (0.13, -0.74, 0.26), (0.13, -0.74, 0.62), (-0.13, -0.74, 0.62), (1.0, 0.5, 0.14, 0.5), (0, -1, 0))
    m = turn(0, 6.3, y1, z0)
    s.merge(q, m)
    r.g.merge(g, m)
    r.lamp(6.3, y1 - 1.0, z0 + 0.5, 3.4, 0.9, (1.0, 0.5, 0.2), 1)
    r.solid(5.85, 6.75, y1 - 0.78, y1, z0, z0 + 1.87)
    # An armchair by the books, plants in the corners and hanging.
    for x, y, k in ((-2.35, 4.95, 1.0), (2.35, 4.95, 1.0), (6.45, 5.05, 1.1), (-6.45, 5.05, 1.1)):
        raw_spin(s, [(0.15 * k, 0), (0.22 * k, 0.34 * k), (0.24 * k, 0.36 * k), (0.2 * k, 0.36 * k), (0.001, 0.33 * k)], 11, c(0xB4683F), (x, y, z0))
        for i in range(26):
            b, up = i * 2.4, (i + 0.5) / 26
            o = np.array([math.cos(b) * (0.34 - 0.2 * up), math.sin(b) * (0.34 - 0.2 * up), 0.42 + 0.85 * up])
            bloom.spray(s, np.array([x, y, z0]) + o * k, (math.cos(b), math.sin(b), 0.5), 0.17 * k, (*srgb((0x3E6B2E, 0x55893A, 0x6C9A44)[i % 3]), 0.35), bloom.LEAF)
        r.solid(x - 0.2, x + 0.2, y - 0.2, y + 0.2, z0, z0 + 0.4)
    for x in (-3.0, 3.0):
        for i in range(5):
            sh.raceme(s, x + 0.14 * math.cos(i * 1.3), y1 - 0.3 + 0.1 * math.sin(i * 1.3), z0 + 3.2, 0.5 + 0.1 * (i % 3), 90 + i, a=0.4)
        raw_spin(s, [(0.001, 3.18), (0.16, 3.24), (0.2, 3.38), (0.17, 3.38)], 10, c(0xD9CDB6), (x, y1 - 0.3, z0))
    r.done()


# ---------------------------------------------------------------- the four small shops, and the smith's counter


def small(name, mid, wall, base, floor, x0=-5.2, x1=5.2, y1=7.78, hw=0.71, drapes=None):
    """A room behind a shop's front: its door's niche, two windows in the back wall, the counter across it."""
    r = Room(name, x0, x1, 1.42, y1, 0.34, 3.88)
    z0 = r.box[4]
    line = arch(mid, hw, z0, z0 + 1.72, 0.55, 5)
    back = [] if name == "smith" else [-3.6, 3.6]
    shell(r, base, front=[line], front_gaps=((mid - hw - 0.02, mid + hw + 0.02),), high=1.0, plaster=(*srgb(wall), 0.06), base=base, posts=2.1, wall_holes={"n": [rect(a - 0.6, a + 0.6, 1.55, 2.95) for a in back]})
    doorway(r, line, 0.94, r.box[2], wood(OAK, GY))
    front_solid(r, line, 0.95)
    planks(r.s, x0, x1, 1.42, y1, z0, floor, 0.24, len(name))
    for a in back:
        casement(r, "n", a, 1.55, 1.2, 1.4, drapes)
    rug(r.s, mid, 2.75, z0, 1.5, 1.0, 0, 0x8C2B34, 0xE2B65A, 0x35507E)
    return r


def counter(r, x0, x1, y, col, top=HONEY, high=0.98):
    s, z = r.s, r.box[4]
    raw_box(s, x0, x1, y, y + 0.55, z, z + high, wood(col, GZ), 0.02)
    raw_box(s, x0 - 0.08, x1 + 0.08, y - 0.1, y + 0.62, z + high, z + high + 0.07, wood(top), 0.02)
    n = max(2, round((x1 - x0) / 0.75))
    for i in range(n):
        a, b = x0 + (x1 - x0) * i / n + 0.06, x0 + (x1 - x0) * (i + 1) / n - 0.06
        raw_box(s, a, b, y - 0.025, y + 0.01, z + 0.16, z + high - 0.12, wood(col, GZ, 1.25), 0.014)
    # Higher than its board: what lies on it keeps the camera off, too.
    r.solid(x0 - 0.05, x1 + 0.05, y - 0.05, y + 0.6, z, z + high + 0.4)
    return z + high + 0.07


def lamps3(r, *xs, y=4.4, k=1.25, power=1.05):
    for x in xs:
        lantern(r, x, y, r.box[4] + 2.45, r.box[5] - 0.12, k=k, power=power)


def baker():
    r = small("baker", 0.0, 0xF0DDB4, 0x7A5030, 0xA67A4C, drapes=0xC25A48)
    s, z = r.s, r.box[4]
    top = counter(r, -2.2, 1.9, 5.2, 0x7A5030)
    r.spot("keeper", -0.4, 6.15, 0, -1)
    r.spot("guest", 0.6, 4.45, -0.1, 1)
    r.spot("guest", -1.5, 4.4, 0.2, 1)
    # Loaves in rows, a basket of rolls, a tart, the till.
    for i in range(6):
        sh.loaf(s, -1.9 + i * 0.42, 5.45, top, 1.0, ((0xB97434, 0xE0A458), (0xD49A4E, 0xF3CF8E))[i % 2], 1.35, 0.0, 90)
    sh.basket(s, 1.0, 5.45, top, 0.9, c(0xA9793F))
    for i in range(6):
        sh.loaf(s, 1.0 + 0.13 * math.cos(i), 5.45 + 0.11 * math.sin(i), top + 0.19 + 0.02 * (i % 2), 0.6, (0xD0893A, 0xF0BE70), 1.1, 0.0, i * 40)
    sh.cake(s, 1.62, 5.45, top, 1.1, (0xF6E7C8, 0xE9A6B4), 0.0)
    # Bread to the ceiling behind the counter.
    y1 = r.box[3]
    rnd = np.random.default_rng(3)
    for zz in (0.55, 1.0, 1.45, 1.9, 2.35):
        raw_box(s, -2.6, 2.2, y1 - 0.42, y1 - 0.03, z + zz, z + zz + 0.045, wood(HONEY), 0.01)
        raw_stick(s, (-2.6, y1 - 0.42, z + zz + 0.09), (2.2, y1 - 0.42, z + zz + 0.09), 0.02, 0.03, wood(OAK))
        for i in range(11):
            x = -2.4 + i * 0.43
            k = rnd.integers(4)
            if k < 3:
                sh.loaf(s, x, y1 - 0.22, z + zz + 0.045, 1.15 + 0.2 * (k == 1), ((0xB97434, 0xE0A458), (0xD49A4E, 0xF3CF8E), (0x9A5A2A, 0xC98A44))[k], (1.3, 1.0, 1.65)[k], 0.0, rnd.uniform(-12, 12))
            else:
                tube(s, [(x - 0.03, y1 - 0.34, z + zz + 0.09), (x + 0.02, y1 - 0.08, z + zz + 0.14)], [0.05, 0.04], 6, c(0xD9A050))
    for x in (-2.62, 2.22):
        raw_box(s, x - 0.04, x + 0.04, y1 - 0.44, y1 - 0.02, z, z + 2.6, wood(OAK, GZ), 0.015)
    r.solid(-2.66, 2.26, y1 - 0.45, y1, z, z + 2.6)
    # The oven: a dome of brick with its mouth aglow, the peel beside it.
    q, g = Soup(), Soup()
    brick = (*srgb(0xB07A58), 1.0)
    raw_box(q, -1.15, 1.15, -1.5, 0, 0, 0.85, (*srgb(0xB9A48A), 1.0), 0.04)
    raw_box(q, -1.22, 1.22, -1.58, 0, 0.85, 0.95, c(0xCDBB9C), 0.025)
    raw_spin(q, [(0.98, 0.95), (0.96, 1.3), (0.82, 1.68), (0.52, 1.98), (0.28, 2.1), (0.25, 3.54)], 20, brick, (0, -0.52, 0))
    for i in range(9):
        a0, a1 = math.pi * i / 9, math.pi * (i + 1) / 9
        p = [(math.cos(a) * w, 1.0 + math.sin(a) * w) for a, w in ((a0 + 0.02, 0.36), (a1 - 0.02, 0.36), (a1 - 0.02, 0.54), (a0 + 0.02, 0.54))]
        extrude(q, p, at(0, -1.58), 0.2, (*shade(srgb(0xC58A62), 0.85 + 0.1 * (i % 3)), 0.0))
    extrude(g, [(-0.36, 0.98), (0.36, 0.98), *[(math.cos(a) * 0.36, 1.0 + math.sin(a) * 0.36) for a in np.linspace(0, math.pi, 9)]], at(0, -1.6), 0.004, (1.0, 0.4, 0.09, 0.5), back=False)
    for i, x in enumerate((-0.2, 0.0, 0.18)):
        flame(g, x, -1.61, 1.0, 0.24 - 0.04 * abs(i - 1), i)
    m = turn(-90, r.box[1], 5.6, z)
    s.merge(q, m)
    r.g.merge(g, m)
    o = m @ np.array([0, -2.1, 1.2, 1.0])
    r.lamp(o[0], o[1], o[2], 4.4, 1.35, (1.0, 0.47, 0.17), 1)
    r.solid(r.box[1] - 1.6, r.box[1], 4.4, 6.8, z, z + 2.2)
    raw_stick(s, (3.35, 4.15, z), (3.2, 4.28, z + 2.1), 0.035, 0.035, wood(PALE, GZ))
    raw_box(s, 3.05, 3.4, 4.2, 4.23, z + 1.95, z + 2.4, wood(PALE, GZ), 0.01)
    # The table where dough is kneaded, sacks of flour, a place to sit in the window.
    raw_box(s, -5.05, -4.2, 4.4, 6.4, z + 0.76, z + 0.84, wood(PALE, GY), 0.02)
    for y in (4.55, 6.25):
        raw_box(s, -5.0, -4.25, y - 0.05, y + 0.05, z, z + 0.76, wood(OAK, GZ), 0.02)
    r.solid(-5.05, -4.2, 4.4, 6.4, z, z + 0.84)
    for i, (y, k) in enumerate(((4.75, 1.0), (5.15, 0.85), (5.6, 1.1))):
        raw_spin(s, [(0.15 * k, 0), (0.17 * k, 0.04), (0.1 * k, 0.11 * k), (0.001, 0.125 * k)], 11, c(0xF3E3C2), (-4.6, y, z + 0.84))
    raw_stick(s, (-4.85, 6.0, z + 0.88), (-4.35, 6.1, z + 0.88), 0.07, 0.07, wood(PALE))
    for i, (x, y, k) in enumerate(((-4.75, 7.2, 1.1), (-4.15, 7.35, 1.0), (-4.75, 3.7, 1.0), (-4.85, 3.1, 0.9))):
        raw_spin(s, [(0.24 * k, 0), (0.33 * k, 0.18 * k), (0.3 * k, 0.52 * k), (0.13 * k, 0.66 * k), (0.2 * k, 0.78 * k), (0.001, 0.72 * k)], 10, c((0xE6D7B4, 0xDCC9A0)[i % 2]), (x, y, z))
        r.solid(x - 0.27 * k, x + 0.27 * k, y - 0.27 * k, y + 0.27 * k, z, z + 0.6)
    bench_by_wall(r, 2.9, 1.75, 1.6)
    lamps3(r, -2.6, 1.2)
    r.lamp(-0.2, 6.6, z + 2.0, 3.8, 0.6)
    r.done()


def bench_by_wall(r, x, y, long, cushion=0x8E3038):
    """A bench under the front windows, looking into the room."""
    s, z = r.s, r.box[4]
    raw_box(s, x - long / 2, x + long / 2, y - 0.2, y + 0.24, z + 0.37, z + 0.43, wood(HONEY), 0.015)
    raw_box(s, x - long / 2 + 0.03, x + long / 2 - 0.03, y - 0.18, y + 0.22, z + 0.43, z + 0.5, c(cushion), 0.03)
    for sg in (-1, 1):
        raw_box(s, x + sg * (long / 2 - 0.1) - 0.04, x + sg * (long / 2 - 0.1) + 0.04, y - 0.18, y + 0.2, z, z + 0.37, wood(OAK, GZ), 0.012)
    r.solid(x - long / 2, x + long / 2, y - 0.2, y + 0.24, z, z + 0.48)
    for o in (-0.38, 0.38):
        r.seat(x + o, y + 0.03, z + 0.49, 0, 1)


def florist():
    r = small("flowers", -4.4, 0xDCE4C8, 0x5B7F4A, 0xA88458, drapes=0xE9D7E4)
    s, z = r.s, r.box[4]
    top = counter(r, -1.6, 2.0, 5.5, 0x5B7F4A)
    r.spot("keeper", 0.3, 6.45, 0, -1)
    r.spot("guest", -0.6, 4.75, 0.2, 1)
    r.spot("guest", 3.2, 3.6, 1, 0.3)
    # Buckets on three steps along the right wall and before the front.
    k = 0
    for row, (dx, zz) in enumerate(((1.25, 0.0), (0.8, 0.32), (0.35, 0.64))):
        x = r.box[1] - dx
        if row:
            raw_box(s, x - 0.22, r.box[1], 2.0, 6.4, z + zz - 0.32, z + zz, wood(HONEY, GY, 0.95), 0.02)
        for i in range(8):
            sh.bucket(s, x, 2.3 + i * 0.54 + 0.12 * (row % 2), z + zz, 1.15, k * 7 + row, 0.3, (0x8FA0A8, 0xB4683F, 0x6E86A8)[k % 3])
            k += 1
    r.solid(r.box[1] - 1.42, r.box[1], 2.0, 6.5, z, z + 0.9)
    for i in range(6):
        sh.bucket(s, -2.9 + i * 0.62, 1.85, z, 1.15, i * 13 + 2, 0.3, (0xB4683F, 0x8FA0A8)[i % 2])
    r.solid(-3.15, 0.5, 1.45, 2.1, z, z + 0.6)
    # On the counter: a bouquet half made, ribbon, scissors, wrapping.
    bouquet(s, 0.9, 5.75, top + 0.32, 0.26, sh.ROSE, 3, 20, 0.3)
    raw_spin(s, [(0.08, 0), (0.1, 0.12), (0.07, 0.24)], 9, c(0x7FA8C0), (0.9, 5.75, top))
    for i, col in enumerate((0xD9455A, 0x8A63D8, 0xF6C445)):
        raw_spin(s, [(0.05, 0), (0.05, 0.06), (0.02, 0.06)], 9, c(col), (-0.2 + i * 0.16, 5.95, top))
    raw_box(s, -1.3, -0.6, 5.6, 5.95, top, top + 0.012, c(0xE9DFC8), 0)
    for i in range(7):
        bloom.spray(s, np.array([-1.2 + i * 0.09, 5.78, top + 0.05]), (0, -0.3, 1), 0.07, (*srgb((0xF6F0E4, 0xEE8FB0, 0x8A63D8)[i % 3]), 0.3))
    # Shelves of pots behind, dried bunches from the beams, vines along them.
    y1 = r.box[3]
    for zz in (0.9, 1.45, 2.0, 2.5):
        shelf(s, -2.4, 2.4, y1, z + zz, 0.32)
        for i in range(9):
            x = -2.2 + i * 0.55
            raw_spin(s, [(0.07, 0), (0.1, 0.13), (0.11, 0.14), (0.09, 0.14), (0.001, 0.12)], 9, c((0xB4683F, 0xC98A5A, 0x7F94A8, 0xE4D6BC)[(i + int(zz * 10)) % 4]), (x, y1 - 0.17, z + zz + 0.04))
            for j in range(6):
                b = j * 1.05 + i
                flower = (i + int(zz * 2)) % 3 == 0 and j < 4
                bloom.spray(s, np.array([x + math.cos(b) * 0.06, y1 - 0.17 + math.sin(b) * 0.06, z + zz + 0.23 + 0.035 * (j % 3)]), (math.cos(b) * 0.6, math.sin(b) * 0.6 - 0.3, 0.8), 0.09, (*srgb((0xEE8FB0, 0xF6C445, 0x8A63D8)[i % 3] if flower else (0x3E6B2E, 0x55893A, 0x6C9A44)[j % 3]), 0.3), bloom.BLOSSOM if flower else bloom.LEAF)
    r.solid(-2.4, 2.4, y1 - 0.36, y1, z + 0.6, z + 2.6)
    for i in range(9):
        x = -4.6 + i * 1.12
        y = 4.0 + 0.9 * (i % 2)
        raw_stick(s, (x, y, r.box[5] - 0.18), (x, y, r.box[5] - 0.5), 0.012, 0.012, c(0xD9C39A))
        for j in range(11):
            b = j * 2.4
            o = np.array([math.cos(b) * 0.1 * (j / 11), math.sin(b) * 0.1 * (j / 11), -0.5 - 0.34 * j / 11])
            bloom.spray(s, np.array([x, y, r.box[5]]) + o, (math.cos(b), math.sin(b), -0.5), 0.1, (*shade(srgb((0xB98AC8, 0xD9A0A8, 0xE0C27A, 0x9FB0C8)[i % 4]), 0.85), 0.35))
    sh.vine(s, r.box[0] + 0.1, 1.55, z + 3.1, r.box[1] - 0.1, 1.55, z + 3.1, 21, 46, 0.24, 14)
    sh.vine(s, -5.05, 1.9, z + 2.9, -5.05, 7.6, z + 2.9, 22, 26, 0.22, 8)
    # The work table to the left, a ladder with pots, a place to sit.
    raw_box(s, -5.05, -4.3, 4.6, 6.6, z + 0.78, z + 0.85, wood(PALE, GY), 0.02)
    for y in (4.75, 6.45):
        raw_box(s, -5.0, -4.35, y - 0.05, y + 0.05, z, z + 0.78, wood(OAK, GZ), 0.02)
    r.solid(-5.05, -4.3, 4.6, 6.6, z, z + 0.85)
    for i, y in enumerate((4.9, 5.5, 6.1)):
        raw_spin(s, [(0.11, 0), (0.16, 0.2), (0.17, 0.21), (0.14, 0.21), (0.001, 0.18)], 10, c(0xB4683F), (-4.7, y, z + 0.85))
        bouquet(s, -4.7, y, z + 1.22, 0.22, (sh.VIOLET, sh.SNOW, sh.SUN)[i], 60 + i, 16, 0.3)
    bench_by_wall(r, 1.9, 1.85, 1.6, 0x5B7F4A)
    lamps3(r, -2.4, 1.0)
    r.lamp(3.6, 4.2, z + 2.3, 4.2, 0.8)
    r.lamp(0.2, 6.9, z + 2.1, 3.6, 0.6)
    r.done()


def tailor():
    r = small("tailor", 0.5, 0xE6E0D0, 0x2F6B70, 0x8E6440, drapes=0xC98AA0)
    s, z = r.s, r.box[4]
    y1 = r.box[3]
    top = counter(r, -2.4, 1.2, 5.0, 0x2F6B70)
    r.spot("keeper", -0.8, 5.95, 0, -1)
    r.spot("guest", 0.4, 4.25, -0.2, 1)
    r.spot("guest", -3.5, 3.1, -1, 0.1)
    # On the cutting table: cloth, a tape, scissors, a pincushion.
    for i, col in enumerate((0x9C2F3C, 0x2F4A86, 0xE2C27A)):
        q = Soup()
        raw_spin(q, [(0.001, 0), (0.09, 0.002), (0.09, 0.9), (0.001, 0.902)], 10, c(col))
        s.merge(q, at(-2.1 + 0.05 * i, 5.14 + 0.19 * i, top + 0.09) @ np.array([[0, 0, 1, 0], [0, 1, 0, 0], [-1, 0, 0, 0], [0, 0, 0, 1.0]]))
    quad(s, (-0.9, 5.05, top + 0.006), (0.7, 5.0, top + 0.006), (0.75, 5.5, top + 0.006), (-0.85, 5.52, top + 0.006), c(0x7E4B86), (0, 0, 1))
    tube(s, [(-0.7, 5.2, top + 0.012), (-0.3, 5.35, top + 0.012), (0.1, 5.2, top + 0.012), (0.5, 5.36, top + 0.012)], 0.012, 4, c(0xF2D27A))
    raw_spin(s, [(0.05, 0), (0.07, 0.03), (0.05, 0.065), (0.001, 0.075)], 9, c(0xC23A4A), (0.95, 5.3, top))
    # Bolts of cloth by colour, wall to wall behind.
    cols = (0x9C2F3C, 0xB8503C, 0xD98A3C, 0xE2C27A, 0x7E9A5A, 0x3F7F70, 0x2A7F86, 0x3E62A8, 0x2F3F7E, 0x5B4B96, 0x8E4B8C, 0xC46A8C, 0xE9D7C4)
    for zz in (0.2, 0.62, 1.04, 1.46, 1.88, 2.3):
        raw_box(s, -2.7, 2.7, y1 - 0.55, y1 - 0.03, z + zz - 0.04, z + zz, wood(HONEY), 0.01)
        for i in range(24):
            col = cols[(i // 2 + round(zz * 3)) % 13]
            for j in range(2 if i % 5 else 1):
                sh.bolt(s, at(-2.56 + i * 0.222, y1 - 0.58, z + zz + 0.09 + 0.16 * j), 0.5, 0.088, col)
    for x in (-2.74, 0, 2.74):
        raw_box(s, x - 0.035, x + 0.035, y1 - 0.58, y1 - 0.02, z, z + 2.75, wood(OAK, GZ), 0.012)
    r.solid(-2.78, 2.78, y1 - 0.6, y1, z, z + 2.75)
    # Gowns and coats on stands, on a low stage to the left; a tall mirror; a rail of coats to the right.
    raw_box(s, r.box[0], -4.0, 2.0, 5.6, z, z + 0.16, wood(OAK, GY), 0.02)
    planks(s, r.box[0], -4.02, 2.02, 5.58, z + 0.165, 0xB98A58, 0.2, 5)
    for i, (y, a, b) in enumerate(((2.55, 0x9C2F3C, 0xF2D9A0), (3.45, 0x2F4A86, 0xE8ECF6), (4.35, 0x3F7F70, 0xE2C27A), (5.15, 0x8E4B8C, 0xF3DCE8))):
        sh.gown(s, -4.6, y, z + 0.16, 1.05, a, b, 0.0, 0.34)
    r.solid(r.box[0], -4.0, 2.0, 5.6, z, z + 1.7)
    q = Soup()
    raw_box(q, -0.45, 0.45, -0.05, 0.02, 0.15, 2.15, GILT, 0.02)
    quad(q, (-0.38, -0.055, 0.22), (0.38, -0.055, 0.22), (0.38, -0.055, 2.08), (-0.38, -0.055, 2.08), c(0xA9BFCB), (0, -1, 0))
    quad(q, (-0.3, -0.058, 0.5), (-0.12, -0.058, 0.4), (0.24, -0.058, 1.9), (0.06, -0.058, 2.0), c(0xD6E3E8), (0, -1, 0))
    castle.crest(q, np.eye(4), 0, -0.06, 2.3, 0.4, GILT)
    s.merge(q, turn(-90, r.box[1], 3.1, z))
    for sg in (-1, 1):
        raw_stick(s, (4.6, 5.3 + sg * 1.0, z), (4.6, 5.3 + sg * 1.0, z + 1.75), 0.05, 0.05, wood(OAK, GZ))
    raw_stick(s, (4.6, 4.2, z + 1.72), (4.6, 6.4, z + 1.72), 0.04, 0.04, GILT)
    for i in range(9):
        y = 4.45 + i * 0.21
        raw_spin(s, [(0.05, 1.66), (0.2, 1.56), (0.17, 1.1), (0.21, 0.55), (0.19, 0.54)], 7, c(cols[(i * 5) % 13]), (4.6, y, z), turn=i)
    r.solid(4.4, 4.8, 4.2, 6.4, z, z + 1.7)
    # The sewing corner.
    zt = round_table(r, 3.0, 5.6, 0.36)
    for i in range(6):
        raw_spin(s, [(0.022, 0), (0.022, 0.05)], 6, c(cols[(i * 4) % 13]), (2.85 + 0.09 * (i % 3), 5.55 + 0.1 * (i // 3), zt))
    stool(r, 3.0, 4.95, 0, 1)
    bench_by_wall(r, 3.2, 1.75, 1.6, 0x2F4A86)
    lamps3(r, -2.8, 0.2, 3.0)
    r.lamp(0, 6.7, z + 2.1, 3.8, 0.7)
    r.done()


def jeweller():
    r = small("jeweller", -2.0, 0xD9D2E4, 0x4A3A78, 0x5E3E2C, drapes=0x5A4CC0)
    s, z = r.s, r.box[4]
    y1 = r.box[3]
    velvet, gems = c(0x3A2E78), (0xE04A5A, 0x4AA0F0, 0x5AD08A, 0xF2C24A, 0xC08AF6, 0xF2F6FF)
    r.spot("keeper", -0.2, 6.05, 0, -1)
    r.spot("guest", -0.9, 4.55, 0.1, 1)
    r.spot("guest", 3.1, 4.4, 1, 0.1)

    def case(x0, x1, y0, y1_, seed):
        raw_box(s, x0, x1, y0, y1_, z, z + 0.82, wood(0x4A3A78, GZ), 0.02)
        raw_box(s, x0 - 0.03, x1 + 0.03, y0 - 0.03, y1_ + 0.03, z + 0.82, z + 0.86, GILT, 0.01)
        quad(s, (x0 + 0.02, y0 + 0.02, z + 0.865), (x1 - 0.02, y0 + 0.02, z + 0.865), (x1 - 0.02, y1_ - 0.02, z + 0.865), (x0 + 0.02, y1_ - 0.02, z + 0.865), velvet, (0, 0, 1))
        for x in (x0, x1):
            for y in (y0, y1_):
                raw_stick(s, (x, y, z + 0.86), (x, y, z + 1.08), 0.022, 0.022, GILT)
        for a, b in (((x0, y0), (x1, y0)), ((x0, y1_), (x1, y1_)), ((x0, y0), (x0, y1_)), ((x1, y0), (x1, y1_))):
            raw_stick(s, (*a, z + 1.08), (*b, z + 1.08), 0.024, 0.024, GILT)
        rnd = np.random.default_rng(seed)
        nx, ny = max(1, int((x1 - x0) / 0.24)), max(1, int((y1_ - y0) / 0.2))
        for i in range(nx):
            for j in range(ny):
                x, y = x0 + (x1 - x0) * (i + 0.5) / nx, y0 + (y1_ - y0) * (j + 0.5) / ny
                col = gems[rnd.integers(6)]
                k = rnd.integers(4)
                if k == 0:
                    tube(s, [(x + math.cos(a) * 0.05, y + math.sin(a) * 0.04, z + 0.875) for a in np.linspace(0, math.tau, 13)], 0.008, 4, GILT)
                    sh.gem(s, x, y - 0.045, z + 0.87, 0.02, col, 0.0)
                elif k == 1:
                    raw_spin(s, [(0.035, 0), (0.04, 0.03), (0.036, 0.03)], 9, GILT, (x, y, z + 0.866))
                    sh.gem(s, x, y, z + 0.89, 0.024, col, 0.0)
                else:
                    sh.gem(s, x, y, z + 0.866, rnd.uniform(0.022, 0.036), col, 0.0)
        r.solid(x0, x1, y0, y1_, z, z + 1.08)

    case(-2.3, 2.0, 5.15, 5.7, 1)
    case(r.box[1] - 0.75, r.box[1] - 0.1, 2.3, 6.6, 2)
    case(r.box[0] + 0.1, r.box[0] + 0.75, 4.0, 6.6, 3)
    raw_stick(s, (0.9, 5.42, z + 1.09), (0.9, 5.42, z + 1.5), 0.02, 0.02, GILT)
    raw_stick(s, (0.68, 5.42, z + 1.46), (1.12, 5.42, z + 1.46), 0.018, 0.018, GILT)
    for sg in (-1, 1):
        raw_spin(s, [(0.001, 0), (0.05, 0.02), (0.06, 0.035)], 9, GILT, (0.9 + sg * 0.21, 5.42, z + 1.24))
    # The wall behind: necklaces on velvet, an iron safe, a great crystal in a niche.
    raw_box(s, -2.4, 2.4, y1 - 0.14, y1 - 0.02, z + 1.15, z + 2.75, wood(HONEY), 0.02)
    quad(s, (-2.32, y1 - 0.145, z + 1.22), (2.32, y1 - 0.145, z + 1.22), (2.32, y1 - 0.145, z + 2.68), (-2.32, y1 - 0.145, z + 2.68), velvet, (0, -1, 0))
    for i in range(8):
        for j in range(2):
            x, zz = -2.03 + i * 0.58, z + 2.45 - j * 0.72
            line = [(x + math.cos(a) * 0.15, y1 - 0.16, zz + math.sin(a) * (0.24 if math.sin(a) < 0 else 0.1)) for a in np.linspace(0, math.tau, 17)]
            tube(s, line, 0.009, 4, GILT if (i + j) % 3 else c(0xDDE3EA))
            for a in (-1.2, -1.57, -1.94):
                sh.gem(s, x + math.cos(a) * 0.15, y1 - 0.19, zz + math.sin(a) * 0.24 - 0.03, 0.034 if a == -1.57 else 0.022, gems[(i * 2 + j) % 6], 0.0)
    q = Soup()
    raw_box(q, -0.55, 0.55, -0.7, 0, 0, 1.0, c(0x4A5160), 0.04)
    raw_box(q, -0.46, 0.46, -0.74, -0.7, 0.09, 0.91, c(0x5C6474), 0.02)
    for a in range(4):
        b = a * math.pi / 4
        raw_stick(q, (-math.cos(b) * 0.16, -0.78, 0.5 - math.sin(b) * 0.16), (math.cos(b) * 0.16, -0.78, 0.5 + math.sin(b) * 0.16), 0.025, 0.025, GILT)
    s.merge(q, turn(0, 3.6, y1, z))
    r.solid(3.05, 4.15, y1 - 0.75, y1, z, z + 1.0)
    for i, (h, dx, dy) in enumerate(((0.55, 0, 0), (0.38, 0.14, 0.03), (0.32, -0.13, 0.02), (0.24, 0.05, -0.12), (0.2, -0.09, -0.11))):
        sh.crystal(s, 3.6 + dx, y1 - 0.38 + dy, z + 1.0, 0.085 - 0.01 * i, h, (0xB48CFF, 0x8CC8FF, 0xF6A8D8)[i % 3], (dx * 0.7, dy * 0.7), 0.0)
    r.lamp(3.6, y1 - 0.9, z + 1.6, 2.6, 0.8, (0.62, 0.5, 1.0))
    # The bench where stones are cut, and a sofa.
    zt = round_table(r, 1.9, 6.75, 0.34)
    candle(r, 1.85, 6.8, zt, 1.2)
    sh.gem(s, 2.05, 6.7, zt, 0.04, 0x4AA0F0, 0.0)
    bench_by_wall(r, 1.8, 1.8, 2.0, 0x5A3A8C)
    # A chandelier of cut glass.
    x, y, t = 0.0, 3.9, r.box[5]
    raw_stick(s, (x, y, z + 2.75), (x, y, t), 0.02, 0.02, GILT)
    for k, zz, n in ((0.55, 2.45, 8), (0.3, 2.75, 5)):
        tube(s, [(x + math.cos(a) * k, y + math.sin(a) * k, z + zz) for a in np.linspace(0, math.tau, 21)], 0.02, 5, GILT)
        for i in range(n):
            a = i * math.tau / n
            raw_stick(s, (x, y, z + zz + 0.12), (x + math.cos(a) * k, y + math.sin(a) * k, z + zz), 0.014, 0.014, GILT)
            candle(r, x + math.cos(a) * k, y + math.sin(a) * k, z + zz, 0.9)
            sh.gem(s, x + math.cos(a) * k, y + math.sin(a) * k, z + zz - 0.13, 0.036, (0xF2F6FF, 0xCFE0FF)[i % 2], 0.0, 1.4)
    r.lamp(x, y, z + 2.3, 6.4, 1.3, (1.0, 0.72, 0.46), 1)
    lantern(r, -3.6, 4.4, z + 2.4, t - 0.12, power=0.6)
    lantern(r, 3.5, 4.4, z + 2.4, t - 0.12, power=0.6)
    r.lamp(-0.2, 6.6, z + 2.0, 3.4, 0.7)
    r.done()


def smith():
    """The workshop of the best smith on the continent (#285): the open forge to the left, his shop behind its door to the right of it."""
    r = small("smith", 5.2, 0xD8C7A6, 0x4A2E22, 0x7E5636, 2.12, 7.18, 6.4, 0.62)
    s, z = r.s, r.box[4]
    y1 = r.box[3]
    top = counter(r, 2.5, 4.3, 4.55, 0x4A2E22)
    r.spot("keeper", 3.4, 5.45, 0, -1)
    # On the counter, on red cloth: the knight's sword and two daggers.
    raw_box(s, 2.56, 4.2, 4.6, 5.02, top, top + 0.012, c(0x7A2430), 0)
    flat = lambda x, y, zz: np.array([[0, 0, 1, x], [-1, 0, 0, y], [0, -1, 0, zz], [0, 0, 0, 1.0]])
    ware.put(s, ware.oath, flat(2.82, 4.72, top + 0.03))
    ware.put(s, ware.dagger, flat(2.75, 4.9, top + 0.028))
    ware.put(s, ware.dagger, flat(3.3, 4.91, top + 0.028), 1)
    # The wall behind it: a board of dark oak, and on it what he is proud of; the waved blade in the middle on crimson.
    wy = y1 - 0.02
    raw_box(s, 2.3, 5.12, wy - 0.05, wy, z + 1.12, z + 2.86, wood(PALE, GX, 0.95), 0.02)
    for zz in (z + 1.1, z + 2.84):
        raw_box(s, 2.26, 5.16, wy - 0.09, wy, zz, zz + 0.06, wood(OAK), 0.015)
    extrude(s, [(-0.2, 1.2), (-0.2, -0.2), (0, -0.34), (0.2, -0.2), (0.2, 1.2)], at(3.7, wy - 0.056, z + 1.56), 0.006, c(0x7A2430), back=False)
    for x, build, k in ((2.58, ware.axe, 1.0), (3.06, ware.sabre, 1.0), (3.7, ware.flame, 1.0), (4.3, ware.eastern, 1.0), (4.78, ware.mace, 1.0)):
        low = {ware.axe: 2.3, ware.mace: 2.1}.get(build, 1.62)
        ware.put(s, build, at(x, wy - 0.1, z + low, 0, k))
        for hz in (-0.1, 0.3) if low < 2 else (-0.2, -0.45):
            raw_stick(s, (x - 0.045, wy - 0.05, z + low + hz), (x - 0.045, wy - 0.14, z + low + hz + 0.02), 0.014, 0.014, IRON)
            raw_stick(s, (x + 0.045, wy - 0.05, z + low + hz), (x + 0.045, wy - 0.14, z + low + hz + 0.02), 0.014, 0.014, IRON)
    # Shields on the left wall, each of another make; under them the long arms in their stand.
    for y, build in ((1.75, ware.kite), (2.75, ware.tower), (3.75, lambda q: ware.kite(q, 0x2F4A86, 0xD6DDE5, 0x6E7480))):
        ware.put(s, build, turn(90, r.box[0] + 0.03, y, z + 2.6))
    for zz, e in ((0.06, 0.0), (1.0, 0.0)):
        raw_box(s, r.box[0] + 0.12, r.box[0] + 0.42, 1.55, 3.95, z + zz, z + zz + 0.07, wood(HONEY, GY), 0.015)
    for y in (1.6, 3.9):
        raw_box(s, r.box[0] + 0.17, r.box[0] + 0.37, y - 0.05, y + 0.05, z, z + 1.12, wood(OAK, GZ), 0.015)
        ware.spike(s, (r.box[0] + 0.27, y, z + 1.1), (0, 1 if y > 2 else -1), 0.2, 0.035, IVORY, 0.5, 5)
    # Under two metres all of them, or they would stand before the shields: points down where they are longer.
    for i, (build, low) in enumerate(((ware.greatsword, 1.55), (ware.oath, 1.2), (ware.greatsword, 1.55), (ware.sabre, 1.12), (ware.oath, 1.2), (ware.eastern, 1.0))):
        ware.put(s, build, turn(90, r.box[0] + 0.3, 1.85 + 0.36 * i, 0) @ ware.down(0, 0, z + low))
    r.solid(2.12, 2.62, 1.5, 4.0, z, z + 1.5)
    # The guard's long arms in the corner to the left of the door.
    for x, build, e in ((3.0, ware.halberd, 2), (3.42, ware.wingspear, -1), (3.84, ware.halberd, -2)):
        ware.put(s, build, ware.up(x, 0.98, z + 1.64, 180, 1.0, e))
    raw_box(s, 2.75, 4.1, 0.8, 1.16, z, z + 0.1, wood(DARK), 0.02)
    raw_box(s, 2.75, 4.1, 0.86, 0.93, z + 1.0, z + 1.07, wood(HONEY), 0.015)
    for x in (2.79, 4.06):
        raw_box(s, x - 0.04, x + 0.04, 0.86, 0.94, z, z + 1.05, wood(OAK, GZ), 0.012)
    r.solid(2.72, 4.13, 0.78, 1.2, z, z + 1.3)
    # Three harnesses: grey and blue by the wall, and facing whoever comes in the horned dragon, his masterpiece, on a step of its own.
    for y, kind in ((2.35, 0), (3.75, 1)):
        ware.harness(s, 6.74, y, z, -72, kind)
        r.solid(6.38, 7.12, y - 0.36, y + 0.36, z, z + 2.0)
    raw_box(s, 5.28, 6.42, 5.1, 6.34, z, z + 0.14, (*srgb(0xA39E96), 0.3), 0.03)
    raw_box(s, 5.4, 6.3, 5.2, 6.3, z + 0.14, z + 0.15, c(0x7A2430), 0)
    ware.harness(s, 5.85, 5.74, z + 0.15, 0, 2)
    r.solid(5.28, 6.42, 5.1, 6.4, z, z + 2.1)
    cask(r, 6.82, 5.9, 0.85, z)
    # Where customers stand: before the counter, and before the white dragon.
    r.spot("guest", 3.5, 3.7, 0, 1)
    r.spot("guest", 5.3, 4.15, 0.45, 1)
    lantern(r, 3.6, 3.4, z + 2.45, r.box[5] - 0.12, power=1.0)
    lantern(r, 5.6, 4.6, z + 2.45, r.box[5] - 0.12, power=0.9)
    # Both are one room to the game.
    r.box = (-6.83, 7.18, 0.55, 6.4, z, 4.02)
    forge(r)
    r.done()


FLAG = 8 / 255
SOOT, IRONS, FACE = c(0x241C1A), c(0x474A53), c(0xC3CAD2)
BRICKS = (0x7E5444, 0x8A5E4A, 0x6E4A3E, 0x946A54, 0x78503F, 0x5E4139)


def slab(x0, x1, y, z, bevel=0.05):
    """A ring with its corners taken off: between two x, as deep as `y` to both sides, at a height."""
    e = bevel
    return [(x0 + e, -y, z), (x1 - e, -y, z), (x1, -y + e, z), (x1, y - e, z), (x1 - e, y, z), (x0 + e, y, z), (x0, y - e, z), (x0, -y + e, z)]


def anvil(s, x, y, z0, top, deg):
    """A great anvil that has been struck for a hundred years: its face and the back of its horn are bright, its flanks black; on a stump bound in iron."""
    q = Soup()
    h = 1.0 - z0
    rnd = np.random.default_rng(2)
    n = 18
    wob = rnd.uniform(0.94, 1.05, n)
    ring = lambda rr, zz: [(math.cos(i * math.tau / n) * rr * wob[i], math.sin(i * math.tau / n) * rr * wob[i], zz) for i in range(n)]
    loft(q, [ring(0.47, 0), ring(0.44, 0.08), ring(0.42, h * 0.5), ring(0.425, h - 0.02), ring(0.405, h)], [wood(0x4A3020, GZ), wood(0x5E3F29, GZ), wood(OAK, GZ), wood(0x7A5435, GZ), wood(0x8C6540, GZ)], False)
    q.add(np.array([(0, 0, h), *ring(0.405, h)]), [[0, 1 + i, 1 + (i + 1) % n] for i in range(n)], wood(0x9A7048), n=np.tile([0, 0, 1.0], (n + 1, 1)))
    for k, rr in enumerate((0.13, 0.22, 0.31)):
        raw_spin(q, [(rr, h + 0.002), (rr + 0.012, h + 0.003)], 18, wood(0x5E3F29), (0.01 * k, 0, 0))
    for zz, rr in ((0.13, 0.452), (h - 0.13, 0.437)):
        raw_spin(q, [(rr, zz), (rr + 0.014, zz + 0.008), (rr + 0.014, zz + 0.062), (rr, zz + 0.07)], 18, IRONS)
        for i in range(6):
            a = i * math.tau / 6 + 0.3
            raw_spin(q, [(0.001, -0.02), (0.022, 0), (0.001, 0.02)], 6, c(0x6C7079), (math.cos(a) * (rr + 0.012), math.sin(a) * (rr + 0.012), zz + 0.035))
    t = top - z0
    black, dark, worn = c(0x33363E), c(0x484C56), c(0x7C828C)
    loft(q, [slab(-0.33, 0.37, 0.24, h), slab(-0.33, 0.37, 0.24, h + 0.05), slab(-0.24, 0.29, 0.16, h + 0.11), slab(-0.165, 0.215, 0.115, h + 0.2), slab(-0.19, 0.27, 0.125, h + 0.29), slab(-0.3, 0.45, 0.17, h + 0.39), slab(-0.36, 0.54, 0.205, t - 0.1), slab(-0.36, 0.54, 0.212, t - 0.045)], [worn, dark, black, black, black, dark, dark, dark])
    # The steel face, set on; its rim is chipped here and there. The step before the horn lies lower.
    loft(q, [slab(-0.27, 0.54, 0.213, t - 0.045, 0.02), slab(-0.27, 0.54, 0.213, t - 0.01, 0.02), slab(-0.262, 0.532, 0.205, t, 0.02)], [worn, c(0x9BA2AC), FACE])
    raw_box(q, -0.37, -0.27, -0.19, 0.19, t - 0.05, t - 0.028, worn, 0.01)
    for px, e in ((0.45, 0.026), (0.37, 0.014)):
        quad(q, (px - e, -e, t + 0.001), (px + e, -e, t + 0.001), (px + e, e, t + 0.001), (px - e, e, t + 0.001), c(0x14151A), (0, 0, 1))
    for i in range(9):
        a, px, py = rnd.uniform(0, 3.1), rnd.uniform(-0.2, 0.34), rnd.uniform(-0.15, 0.15)
        d = np.array([math.cos(a), math.sin(a)]) * rnd.uniform(0.02, 0.06)
        k = np.array([-d[1], d[0]]) * 0.05
        quad(q, (px - d[0] - k[0], py - d[1] - k[1], t + 0.0012), (px + d[0] - k[0], py + d[1] - k[1], t + 0.0012), (px + d[0] + k[0], py + d[1] + k[1], t + 0.0012), (px - d[0] + k[0], py - d[1] + k[1], t + 0.0012), c(0x8E959F), (0, 0, 1))
    # The horn: round below, flatter on its back, a little lifted at its point.
    rows, cols = [], []
    for i in range(9):
        u = i / 8
        rr = 0.165 * (1 - u) ** 0.72 + 0.014
        zc = t - 0.05 - rr * 0.82 + 0.035 * u * u
        rows.append([(-0.35 - 0.62 * u, math.cos(a) * rr * 1.05, zc + math.sin(a) * rr * (0.82 if math.sin(a) > 0 else 1.0)) for a in np.arange(12) * math.tau / 12])
        cols.append(c(0x5A5F69))
    loft(q, rows, cols)
    back = [[(p[0], p[1] * 0.72, p[2] + 0.003) for p in ring[1:6]] for ring in rows]
    v = np.array([p for ring in back for p in ring])
    q.add(v, [[i * 5 + j, i * 5 + j + 1, (i + 1) * 5 + j + 1, (i + 1) * 5 + j] for i in range(8) for j in range(4)], c(0xA9B0BA), n=np.array([(0.1, p[1] * 3, 1.0) for p in v]))
    makers_mark(q, at(0.1, -0.128, h + 0.25), 0.075)
    s.merge(q, at(x, y, z0, deg))


def makers_mark(s, m, r):
    """Borin's mark, as on the guard of the swords he gives away (`makers_mark`, weapons/build.py): an anvil under a spark on a dark round, rimmed in gold. It looks to -y."""
    q = Soup()
    extrude(q, sh.disc(r, 26), np.eye(4), 0.012, GILT)
    extrude(q, sh.disc(r * 0.86, 26), at(0, -0.009), 0.004, c(0x2A211F), back=False)
    a = [(-0.62, 0.02), (-0.30, 0.16), (0.52, 0.16), (0.52, 0.0), (0.24, -0.08), (0.17, -0.24), (0.36, -0.40), (0.36, -0.52), (-0.36, -0.52), (-0.36, -0.40), (-0.17, -0.24), (-0.22, -0.06)]
    extrude(q, [(x * r * 0.98, (z - 0.08) * r * 0.98) for x, z in a], at(0, -0.014), 0.004, GILT, back=False)
    star = [(math.cos(i * math.pi / 4) * (0.28 if i % 2 == 0 else 0.1) * r, math.sin(i * math.pi / 4) * (0.28 if i % 2 == 0 else 0.1) * r) for i in range(8)]
    extrude(q, star, at(0, -0.014, 0.44 * r), 0.004, c(0xF08A3C), back=False)
    s.merge(q, m)


def bricks(s, x0, x1, z0, z1, m, seed=1, long=0.25, tall=0.085, deep=0.05, sooty=None):
    """A wall of bricks that looks to -y over dark mortar, no two alike, a few pushed out."""
    rnd = np.random.default_rng(abs(seed))
    q = Soup()
    quad(q, (x0, 0, z0), (x1, 0, z0), (x1, 0, z1), (x0, 0, z1), c(0x3A2C27), (0, -1, 0))
    rows = max(1, round((z1 - z0) / tall))
    h = (z1 - z0) / rows
    for j in range(rows):
        x = x0 - (long / 2 if j % 2 else 0)
        while x < x1 - 0.01:
            a, b = max(x, x0) + 0.006, min(x + long, x1) - 0.006
            x += long
            if b - a < 0.03:
                continue
            out = deep * rnd.uniform(0.25, 0.6)
            col = c(BRICKS[rnd.integers(6)])
            za, zb = z0 + j * h + 0.006, z0 + (j + 1) * h - 0.006
            if sooty:
                col = (*shade(col[:3], max(0.07, 1 - (za - sooty[0]) / (sooty[1] - sooty[0])) if za > sooty[0] else 1.0), 0.0)
            quad(q, (a, -out, za), (b, -out, za), (b, -out, zb), (a, -out, zb), (*shade(col[:3], rnd.uniform(0.82, 1.14)), 0.0), (0, -1, 0))
            for p, e, n in (((a, zb), (b, zb), (0, 0, 1)), ((a, za), (b, za), (0, 0, -1)), ((a, za), (a, zb), (-1, 0, 0)), ((b, za), (b, zb), (1, 0, 0))):
                quad(q, (p[0], -out, p[1]), (e[0], -out, e[1]), (e[0], 0, e[1]), (p[0], 0, p[1]), (*shade(col[:3], 0.9 if n[2] > 0 else 0.6), 0.0), n)
    s.merge(q, m)


def pincers(s, m, long=0.62, jaw=0.1, kind=0):
    """Tongs on their nail, jaws down: two reins, a rivet, jaws round, flat or bent."""
    q = Soup()
    for sg in (-1, 1):
        tube(q, [(sg * 0.035, 0, 0), (sg * 0.042, 0, -long * 0.35), (sg * 0.012, 0, -long * 0.72), (-sg * 0.018, 0, -long * 0.78), (-sg * (0.045 if kind == 0 else 0.03), 0, -long * 0.78 - jaw * 0.55), (-sg * (0.008 if kind != 2 else 0.03), 0, -long * 0.78 - jaw * (1.2 if kind != 2 else 1.0))], [0.009, 0.01, 0.013, 0.016, 0.014, 0.01], 6, c((0x4A4E57, 0x5A5F69, 0x3E4148)[kind]))
    raw_stick(q, (0, -0.02, -long * 0.75), (0, 0.02, -long * 0.75), 0.03, 0.03, c(0x8A909A))
    s.merge(q, m)


def maul(s, m, kind=0, k=1.0):
    """A hammer on the wall, its head up: cross-peen, ball-peen, sledge, a wooden mallet."""
    q = Soup()
    tube(q, [(0, 0, -0.42), (0, 0, -0.2), (0, 0, 0)], [0.017, 0.02, 0.014], 8, wood((0x9A6B42, 0xB98A58, 0x7A5435, 0x94633A)[kind], GZ))
    raw_spin(q, [(0.0205, -0.4), (0.022, -0.31), (0.02, -0.3)], 8, c(0x3E2A20))
    oct_ = lambda x, a, b: [(x, math.cos(i * math.tau / 8 + 0.39) * a, math.sin(i * math.tau / 8 + 0.39) * b) for i in range(8)]
    dark, lit_ = c(0x454952), c(0xB6BDC6)
    if kind == 0:
        loft(q, [oct_(-0.105, 0.034, 0.034), oct_(-0.09, 0.04, 0.04), oct_(-0.04, 0.032, 0.034), oct_(0.03, 0.034, 0.036), oct_(0.1, 0.036, 0.009)], [lit_, dark, dark, dark, lit_])
    elif kind == 1:
        loft(q, [oct_(-0.1, 0.03, 0.03), oct_(-0.085, 0.036, 0.036), oct_(-0.05, 0.022, 0.022), oct_(0.0, 0.03, 0.03), oct_(0.045, 0.018, 0.018), oct_(0.065, 0.033, 0.033), oct_(0.09, 0.035, 0.035), oct_(0.115, 0.014, 0.014)], [lit_, dark, dark, dark, dark, lit_, lit_, lit_])
    elif kind == 2:
        loft(q, [oct_(-0.15, 0.05, 0.05), oct_(-0.13, 0.062, 0.062), oct_(0.0, 0.056, 0.056), oct_(0.13, 0.062, 0.062), oct_(0.15, 0.05, 0.05)], [lit_, dark, dark, dark, lit_])
    else:
        loft(q, [oct_(-0.12, 0.062, 0.062), oct_(-0.1, 0.07, 0.07), oct_(0.1, 0.07, 0.07), oct_(0.12, 0.062, 0.062)], [wood(PALE), wood(HONEY), wood(HONEY), wood(PALE)])
    s.merge(q, np.array(m) @ at(k=k))


def helmet(s, x, y, z, deg=0.0, kind=0, k=1.0):
    """A finished helmet: a skull of steel with a comb, a visor slit, a brass rim; horns, a plume or a plain ridge."""
    q = Soup()
    e = np.eye(4)
    e[1, 1] = 1.18
    b = Soup()
    raw_spin(b, [(0.13, 0, srgb(0x6C7686)), (0.125, 0.04, srgb(0x8B94A1)), (0.142, 0.12, srgb(0xAEB8C6)), (0.135, 0.2, srgb(0xC3CBD5)), (0.095, 0.275, srgb(0xD3DAE2)), (0.001, 0.305, srgb(0xE0E6EC))], 16, STEEL)
    raw_spin(b, [(0.134, -0.004), (0.14, 0.008), (0.133, 0.022)], 16, GILT)
    q.merge(b, e)
    raw_box(q, -0.105, 0.105, -0.172, -0.13, 0.128, 0.15, c(0x17181C), 0.004)
    raw_box(q, -0.012, 0.012, -0.178, -0.14, 0.02, 0.2, GILT, 0.004)
    for i in range(6):
        sg = -1 if i < 3 else 1
        raw_stick(q, (sg * (0.03 + 0.022 * (i % 3)), -0.168, 0.05), (sg * (0.03 + 0.022 * (i % 3)), -0.168, 0.09), 0.008, 0.01, c(0x17181C))
    if kind == 0:
        for sg in (-1, 1):
            castle.horn(q, (sg * 0.11, 0, 0.19), (sg, 0), 0.24, 0.035, IVORY, 0.55, 6)
    elif kind == 1:
        rows = [[(dx, 0.16 * math.cos(t) * 1.18, 0.14 + 0.2 * math.sin(t) + up) for dx, up in ((-0.02, 0), (0.02, 0), (0.014, 0.09), (-0.014, 0.09))] for t in np.linspace(0.5, 2.9, 9)]
        loft(q, rows, CRIMSON)
    else:
        tube(q, [(0, 0.165 * math.cos(t), 0.14 + 0.168 * math.sin(t)) for t in np.linspace(0.3, 2.8, 9)], 0.012, 6, GILT)
    s.merge(q, at(x, y, z, deg, k))


def coals(r, x0, x1, y0, y1, z, many, seed=3, hot=True):
    """A heap of coal; where it is `hot` it glows from white gold in the middle to a dull red at the rim, black lumps among it."""
    rnd = np.random.default_rng(seed)
    cx, cy, w, d = (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2
    for i in range(many):
        a, k = rnd.uniform(0, math.tau), math.sqrt(rnd.random())
        px, py = cx + math.cos(a) * k * w, cy + math.sin(a) * k * d
        e = rnd.uniform(0.035, 0.075)
        zz = z + 0.16 * (1 - k * k) * rnd.uniform(0.6, 1.0)
        glows = hot and k < 0.97 and rnd.random() > 0.2 + 0.45 * k
        heat = max(0.0, 1 - k * 0.95) * rnd.uniform(0.7, 1.1)
        col = (1.0, 0.1 + 0.6 * heat, 0.015 + 0.26 * heat * heat, 0.5) if glows else c((0x241F22, 0x312B2E, 0x1B181B, 0x3B3336)[rnd.integers(4)])
        n = 6
        tw = rnd.uniform(0, 1, 3)
        raw_spin(r.g if glows else r.s, [(0.001, -e * 0.8), (e, -e * 0.25), (e * 0.86, e * 0.4), (0.001, e * 0.75)], n, col, (px, py, zz), smooth_=False, turn=tw[0] * 6)


def forge(r):
    """The open hall: x from the street's left wall to the shop's, his anvil, tub and seat where `FORGE` and `SPOTS` (smithWork.ts) have them."""
    s, g = r.s, r.g
    x0, x1, y0, y1, z, zt = -6.83, 1.84, 0.55, 6.08, r.box[4], r.box[5]
    fx, hearth_y, lip = -2.8, 4.62, z + 0.8
    hall = Room("hall", x0, x1, y0, y1, z, zt)
    hall.s, hall.g, hall.p, hall.solids = r.s, r.g, r.p, r.solids
    # Flags, darker where the fire spits; walls of cut stone with oak posts.
    rnd = np.random.default_rng(11)
    quad(s, (x0, y0 - 0.02, z - 0.012), (x1, y0 - 0.02, z - 0.012), (x1, y1, z - 0.012), (x0, y1, z - 0.012), c(0x2C2724), (0, 0, 1))
    y = y0 - 0.02
    while y < y1 - 0.05:
        d = min(rnd.uniform(0.5, 0.78), y1 - y)
        d = y1 - y if y1 - y - d < 0.3 else d
        x = x0
        while x < x1 - 0.05:
            w = min(rnd.uniform(0.55, 1.05), x1 - x)
            w = x1 - x if x1 - x - w < 0.3 else w
            near = math.exp(-(((x + w / 2 - fx) / 2.2) ** 2 + ((y + d / 2 - hearth_y) / 1.3) ** 2))
            col = np.array(srgb((0x7C7A78, 0x8A8580, 0x6E6E70, 0x918A7E)[rnd.integers(4)])) * rnd.uniform(0.82, 1.08) * (1 - 0.5 * near)
            h = rnd.uniform(-0.005, 0.004)
            quad(s, (x + 0.009, y + 0.009, z + h), (x + w - 0.009, y + 0.009, z + h), (x + w - 0.009, y + d - 0.009, z + h), (x + 0.009, y + d - 0.009, z + h), (*col, FLAG), (0, 0, 1))
            x += w
        y += d
    wall = (*srgb(0xA39E96), 1.0)
    quad(s, (x0, y1, z), (x1, y1, z), (x1, y1, zt), (x0, y1, zt), wall, (0, -1, 0))
    quad(s, (x0, y0, z), (x0, y1, z), (x0, y1, zt), (x0, y0, zt), wall, (1, 0, 0))
    quad(s, (x1, y0, z), (x1, y1, z), (x1, y1, zt), (x1, y0, zt), wall, (-1, 0, 0))
    quad(s, (x0, y0, zt), (x1, y0, zt), (x1, y1, zt), (x0, y1, zt), wood(OAK, GY, 0.55), (0, 0, -1))
    for i in range(8):
        px = x0 + 0.5 + i * (x1 - x0 - 1.0) / 7
        if abs(px - fx) < 0.75:
            raw_box(s, px - 0.11, px + 0.11, y0, 5.2, zt - 0.24, zt, wood(DARK, GY), 0.02)
        else:
            raw_box(s, px - 0.11, px + 0.11, y0, y1, zt - 0.24, zt, wood(DARK, GY), 0.02)
    for px, py in ((x0 + 0.1, y1 - 0.1), (x1 - 0.1, y1 - 0.1), (x0 + 0.1, 3.5), (x1 - 0.1, 3.55)):
        raw_box(s, px - 0.12, px + 0.12, py - 0.12, py + 0.12, z, zt, wood(DARK, GZ), 0.025)
    t = 0.25
    hall.solid(x0 - t, x0, y0, y1 + t, z - 0.4, zt)
    hall.solid(x0, x1, y1, y1 + t, z - 0.4, zt)
    hall.solid(x0, x1, y0, y1, zt, zt + 0.2)
    hall.solid(x0, x1, y0 - 0.1, y1, z - 0.4, z)
    hall.solid(x1, x1 + t, y0, 1.5, z - 0.4, zt)

    # The forge: a hearth of brick on a foot of stone, its bed open to the front, brick cheeks, a hood of beaten iron that narrows to the flue.
    a, b = fx - 1.5, fx + 1.5
    raw_box(s, a - 0.07, b + 0.07, hearth_y - 0.07, y1, z, z + 0.16, (*srgb(0x8A7F70), 1.0), 0.03)
    bricks(s, a, b, z + 0.16, lip - 0.09, at(0, hearth_y), 1)
    for sg, px in ((-90, a), (90, b)):
        bricks(s, -(y1 - hearth_y) / 2, (y1 - hearth_y) / 2, z + 0.16, lip - 0.09, turn(sg, px, (y1 + hearth_y) / 2), 2 + sg)
    # An arched pit for the ash, a red breath in it.
    arch_ = [(-0.42, z + 0.16), (0.42, z + 0.16), *[(math.cos(k) * 0.42, z + 0.3 + math.sin(k) * 0.3) for k in np.linspace(0, math.pi, 9)]]
    extrude(s, arch_, at(fx, hearth_y - 0.045), 0.004, c(0x120D0C), back=False)
    for i in range(9):
        k0, k1 = math.pi * i / 9 + 0.02, math.pi * (i + 1) / 9 - 0.02
        extrude(s, [(math.cos(k) * w * 1.4, z + 0.3 + math.sin(k) * w) for k, w in ((k0, 0.3), (k1, 0.3), (k1, 0.4), (k0, 0.4))], at(fx, hearth_y - 0.05), 0.07, (*shade(srgb(0xB39B7E), 0.85 + 0.1 * (i % 3)), 0.1))
    for i in range(12):
        e = rnd.uniform(0.02, 0.045)
        raw_spin(g if i % 3 == 0 else s, [(0.001, 0), (e, e * 0.4), (0.001, e)], 5, (0.85, 0.16, 0.03, 0.5) if i % 3 == 0 else c(0x2A2322), (fx + rnd.uniform(-0.3, 0.3), hearth_y - 0.09 + rnd.uniform(-0.04, 0.02), z + 0.17), smooth_=False)
    # The kerb: worn stones, lower where the iron goes in.
    n = 8
    for i in range(n):
        u0, u1 = a - 0.06 + (b - a + 0.12) * i / n, a - 0.06 + (b - a + 0.12) * (i + 1) / n
        mid = 2 <= i <= 5
        raw_box(s, u0 + 0.006, u1 - 0.006, hearth_y - 0.09, hearth_y + 0.2, lip - 0.09, lip + (0.0 if mid else 0.07), (*shade(srgb(0xA8967E), rnd.uniform(0.8, 1.05)), 0.1), 0.03)
    for sg in (-1, 1):
        raw_box(s, fx + sg * 1.56, fx + sg * 1.25, hearth_y + 0.2, y1, lip - 0.09, lip + 0.07, (*srgb(0x97866F), 0.1), 0.03)
    quad(s, (a, hearth_y, lip - 0.06), (b, hearth_y, lip - 0.06), (b, y1, lip - 0.06), (a, y1, lip - 0.06), c(0x1D1614), (0, 0, 1))
    coals(r, fx - 1.12, fx + 1.12, hearth_y + 0.22, y1 - 0.2, lip - 0.03, 330)
    quad(g, (fx - 0.75, hearth_y + 0.42, lip - 0.02), (fx + 0.75, hearth_y + 0.42, lip - 0.02), (fx + 0.75, y1 - 0.4, lip - 0.02), (fx - 0.75, y1 - 0.4, lip - 0.02), (0.95, 0.24, 0.04, 0.5), (0, 0, 1))
    for i, (dx, dy, k) in enumerate(((-0.52, 0.72, 0.3), (-0.3, 0.9, 0.46), (-0.08, 0.72, 0.62), (0.14, 0.94, 0.55), (0.34, 0.7, 0.42), (0.56, 0.86, 0.3), (0.02, 1.05, 0.5), (-0.68, 0.96, 0.24), (0.72, 1.02, 0.25), (-0.18, 0.55, 0.26), (0.24, 0.52, 0.24))):
        flame(g, fx + dx, hearth_y + dy, lip + 0.08, k, i)
    # Irons that lie in the heat, their ends already red.
    for dx, turned in ((0.62, 0.12), (0.8, 0.2)):
        raw_stick(s, (fx + dx + turned, hearth_y - 0.45, lip + 0.1), (fx + dx, hearth_y + 0.45, lip + 0.09), 0.03, 0.022, c(0x3E4148))
        raw_stick(g, (fx + dx, hearth_y + 0.45, lip + 0.09), (fx + dx - 0.06, hearth_y + 0.75, lip + 0.1), 0.03, 0.022, (1.0, 0.36, 0.07, 0.5))
    # Firebrick behind, black with soot toward the flue; the two cheeks.
    bricks(s, fx - 1.06, fx + 1.06, lip - 0.05, 2.5, at(0, y1 - 0.02), 5, sooty=(1.25, 2.3))
    for sg in (-1, 1):
        ca, cb = sorted((fx + sg * 1.06, fx + sg * 1.5))
        bricks(s, ca, cb, lip + 0.07, 2.36, at(0, y1 - 0.72), 7 + sg)
        bricks(s, -0.36, 0.36, lip + 0.07, 2.36, turn(-90 * sg, fx + sg * 1.06, y1 - 0.36), 9 + sg)
        bricks(s, -0.36, 0.36, lip + 0.07, 2.36, turn(90 * sg, fx + sg * 1.5, y1 - 0.36), 12 + sg)
    # The hood.
    iron, edge = c(0x4B464A), c(0x6E6A6E)
    ring = lambda w, front, zz: [(fx - w, front, zz), (fx + w, front, zz), (fx + w, y1, zz), (fx - w, y1, zz)]
    levels = [(1.66, hearth_y - 0.02, 2.32), (1.66, hearth_y - 0.02, 2.5), (1.2, hearth_y + 0.42, 3.0), (0.86, hearth_y + 0.7, 3.5), (0.74, hearth_y + 0.78, zt)]
    for (w0, f0, za), (w1, f1, zb) in zip(levels, levels[1:]):
        p, q = ring(w0, f0, za), ring(w1, f1, zb)
        for i, nn in ((0, (0, -1, 0.5)), (1, (1, 0, 0.5)), (3, (-1, 0, 0.5))):
            j = (i + 1) % 4
            # In plates, each beaten a little differently.
            for e in range(4):
                lerp_ = lambda A, B, u: tuple(np.array(A) + (np.array(B) - np.array(A)) * u)
                quad(s, lerp_(p[i], p[j], e / 4), lerp_(p[i], p[j], (e + 1) / 4), lerp_(q[i], q[j], (e + 1) / 4), lerp_(q[i], q[j], e / 4), (*shade(iron[:3], rnd.uniform(0.86, 1.16)), 0.0), nn)
    quad(s, *ring(1.64, hearth_y, 2.33), SOOT, (0, 0, -1))
    for zz in (2.32, 2.48):
        raw_box(s, fx - 1.69, fx + 1.69, hearth_y - 0.06, hearth_y + 0.0, zz, zz + 0.05, edge, 0.012)
        for sg in (-1, 1):
            raw_box(s, fx + sg * 1.64, fx + sg * 1.7, hearth_y - 0.06, y1, zz, zz + 0.05, edge, 0.012)
    for i in range(15):
        raw_spin(s, [(0.02, -0.008), (0.014, 0.012), (0.001, 0.018)], 6, c(0x8A8488), (fx - 1.55 + i * 3.1 / 14, hearth_y - 0.03, 2.425))
    for px, py in ((fx - 1.66, hearth_y + 0.05), (fx + 1.66, hearth_y + 0.05)):
        raw_stick(s, (px, py, lip + 0.05), (px, py, 2.34), 0.07, 0.07, iron)
        raw_box(s, px - 0.07, px + 0.07, py - 0.07, py + 0.07, lip - 0.03, lip + 0.1, edge, 0.01)
        castle.horn(s, (px, py - 0.02, 2.52), (math.copysign(1, px - fx), -0.35), 0.62, 0.085, IVORY, 0.55, 6)
    makers_mark(s, at(fx, hearth_y + 0.17, 2.84) @ np.array([[1, 0, 0, 0], [0, math.cos(-0.72), -math.sin(-0.72), 0], [0, math.sin(-0.72), math.cos(-0.72), 0], [0, 0, 0, 1.0]]), 0.3)
    hall.solid(a, b, hearth_y - 0.05, y1, z, lip + 0.5)
    hall.solid(fx - 1.66, fx + 1.66, hearth_y - 0.02, y1, 2.34, zt)

    # The bellows: two pear-shaped boards, leather in folds between them, the nose into the side of the hearth; a pole to work it by.
    def pear(k, zz, lift=0.0):
        out = []
        for i in range(20):
            e = i * math.tau / 20
            u = math.cos(e)
            w = 0.46 * math.sin(e) * (1 - 0.34 * u) * k
            # The wide end opens, the nose is the hinge.
            out.append((0.72 * u * (k if u < 0 else 1), w, zz + lift * (1 - u) / 2))
        return out

    q = Soup()
    lift = 0.42
    folds = 5
    rows, cols = [], []
    for i in range(folds * 2 + 1):
        u = i / (folds * 2)
        rows.append(pear(1.0 if i % 2 == 0 else 0.86, 0.06 + 0.02 * u, lift * u))
        cols.append(c(0x8A5636 if i % 2 == 0 else 0x4E2C1C))
    loft(q, rows, cols, False)
    for base, up in ((0.0, 0.0), (0.085, lift)):
        rows = [pear(1.06, base, up), pear(1.06, base + 0.05, up)]
        loft(q, rows, wood(HONEY if base else OAK))
    for i in range(20):
        p = pear(1.065, 0.11, lift)[i]
        raw_spin(q, [(0.014, -0.008), (0.001, 0.012)], 6, GILT, p)
    raw_box(q, -0.3, 0.3, -0.05, 0.05, 0.36, 0.42, wood(DARK), 0.01)
    tube(q, [(0.66, 0, 0.07), (0.86, 0, 0.07), (1.12, 0, 0.09)], [0.1, 0.07, 0.045], 10, c(0x6C7079))
    bx, by, bz = -5.42, 5.35, z + 0.72
    s.merge(q, at(bx, by, bz))
    for px in (bx - 0.5, bx + 0.5):
        for sg in (-1, 1):
            raw_box(s, px - 0.05, px + 0.05, by + sg * 0.34 - 0.05, by + sg * 0.34 + 0.05, z, bz, wood(OAK, GZ), 0.012)
        raw_box(s, px - 0.05, px + 0.05, by - 0.42, by + 0.42, bz - 0.09, bz, wood(DARK, GY), 0.012)
    raw_stick(s, (bx - 1.0, by - 0.1, 2.28), (bx + 0.95, by - 0.55, 2.0), 0.06, 0.07, wood(HONEY))
    raw_stick(s, (bx - 0.45, by - 0.22, 2.2), (bx - 0.45, by - 0.1, zt - 0.2), 0.02, 0.02, IRON)
    raw_stick(s, (bx - 0.92, by - 0.1, 2.26), (bx - 0.66, by, bz + 0.5), 0.014, 0.014, IRON)
    raw_spin(s, [(0.001, -0.04), (0.04, 0), (0.001, 0.04)], 8, wood(OAK), (bx + 0.95, by - 0.55, 1.98))
    hall.solid(bx - 0.82, bx + 1.1, by - 0.48, by + 0.48, z, z + 1.35)

    # Coal in a bin of planks, a shovel in it.
    kx, ky = -6.36, 4.2
    for sg in (-1, 1):
        for i in range(3):
            raw_box(s, kx - 0.42, kx + 0.42, ky + sg * 0.44 - 0.025, ky + sg * 0.44 + 0.025, z + 0.02 + i * 0.17, z + 0.18 + i * 0.17, wood(OAK, GX, rnd.uniform(0.7, 1.0)), 0.01)
            raw_box(s, kx + sg * 0.42 - 0.025, kx + sg * 0.42 + 0.025, ky - 0.44, ky + 0.44, z + 0.02 + i * 0.17, z + 0.18 + i * 0.17, wood(OAK, GY, rnd.uniform(0.7, 1.0)), 0.01)
    quad(s, (kx - 0.4, ky - 0.42, z + 0.36), (kx + 0.4, ky - 0.42, z + 0.36), (kx + 0.4, ky + 0.42, z + 0.36), (kx - 0.4, ky + 0.42, z + 0.36), c(0x171416), (0, 0, 1))
    coals(r, kx - 0.4, kx + 0.4, ky - 0.42, ky + 0.42, z + 0.38, 70, 8, False)
    for i in range(7):
        raw_spin(s, [(0.001, -0.03), (0.05, 0), (0.001, 0.045)], 5, c(0x241F22), (kx + 0.55 + rnd.uniform(-0.05, 0.25), ky - 0.2 + rnd.uniform(-0.3, 0.3), z + 0.03), smooth_=False)
    raw_stick(s, (kx + 0.12, ky - 0.1, z + 0.5), (kx - 0.3, ky + 0.2, z + 1.5), 0.032, 0.032, wood(HONEY, GZ))
    hall.solid(kx - 0.45, kx + 0.45, ky - 0.47, ky + 0.47, z, z + 0.6)

    # His anvil.
    anvil(s, -4.35, 2.2, z, 1.566, 24)
    hall.solid(-4.78, -3.9, 1.85, 2.5, z, 1.54)

    # What he stands on to reach it, a step at its back; the quenching tub; the keg he sits on. Their places: `FORGE`.
    deg = math.radians(24)
    ox, oy = -4.35 - 0.56 * math.sin(deg), 2.2 + 0.56 * math.cos(deg)
    q = Soup()
    for i, px in enumerate((-0.31, 0, 0.31)):
        raw_box(q, px - 0.149, px + 0.149, -0.31, 0.47, 0.45, 0.54, wood(HONEY, GY, (0.86, 0.95, 0.8)[i]), 0.014)
    for py in (0.36, -0.2):
        raw_box(q, -0.45, 0.45, py - 0.08, py + 0.08, 0, 0.45, wood(OAK), 0.02)
    for px in (-0.46, 0.46):
        raw_box(q, px - 0.012, px + 0.012, -0.32, 0.48, 0.455, 0.525, IRONS, 0.004)
    raw_box(q, -0.4, 0.4, 0.48, 0.8, 0.2, 0.27, wood(HONEY, GX, 0.85), 0.014)
    for px in (-0.34, 0.34):
        raw_box(q, px - 0.04, px + 0.04, 0.5, 0.78, 0, 0.2, wood(OAK, GZ), 0.012)
    s.merge(q, at(ox, oy, z, 24))

    def staves(px, py, high, rr, belly, top_):
        prof = [(rr * (0.96 + belly * math.sin(math.pi * u)), high * u) for u in np.linspace(0, 1, 7)]
        raw_spin(s, [*prof, (rr * 0.88, high), (rr * 0.88, high - 0.04)], 18, wood(HONEY, GZ, 0.9), (px, py, z))
        for u in (0.12, 0.3, 0.72, 0.88):
            e = rr * (0.96 + belly * math.sin(math.pi * u))
            raw_spin(s, [(e + 0.003, high * u - 0.018), (e + 0.01, high * u), (e + 0.003, high * u + 0.018)], 18, IRONS, (px, py, z))
        raw_spin(s, [(rr * 0.89, high - 0.02), (0.001, high - 0.018)], 18, top_, (px, py, z))

    staves(-5.62, 2.95, 0.84, 0.3, 0.13, c(0x3C6274))
    staves(-1.75, 1.75, 0.46, 0.25, 0.17, wood(OAK))

    # Tools on the left wall: tongs of every kind, hammers by weight, files and chisels below.
    ty0, ty1 = 1.0, 3.3
    raw_box(s, x0, x0 + 0.05, ty0, ty1, 1.35, 2.72, wood(OAK, GY), 0.015)
    for zz in (1.35, 2.0, 2.66):
        raw_box(s, x0 + 0.03, x0 + 0.09, ty0 - 0.05, ty1 + 0.05, zz, zz + 0.07, wood(DARK, GY), 0.012)
    wallm = lambda py, zz: turn(90, x0 + 0.1, py, zz)
    for i in range(9):
        py = ty0 + 0.16 + i * 0.245
        raw_stick(s, (x0 + 0.05, py, 2.6), (x0 + 0.14, py, 2.62), 0.016, 0.016, IRON)
        pincers(s, wallm(py, 2.6), 0.44 + 0.05 * (i % 3), 0.11, i % 3)
    for i in range(8):
        py = ty0 + 0.2 + i * 0.27
        maul(s, wallm(py, 1.9), (0, 1, 2, 0, 3, 1, 0, 2)[i], 0.95 + 0.1 * (i % 2))
        raw_stick(s, (x0 + 0.05, py - 0.035, 1.845), (x0 + 0.15, py - 0.035, 1.845), 0.014, 0.014, IRON)
        raw_stick(s, (x0 + 0.05, py + 0.035, 1.845), (x0 + 0.15, py + 0.035, 1.845), 0.014, 0.014, IRON)

    # The grindstone under them: a wheel of sandstone in its trough, a treadle.
    q = Soup()
    raw_box(q, -0.52, 0.52, -0.17, 0.17, 0.3, 0.44, wood(OAK), 0.02)
    quad(q, (-0.46, -0.13, 0.442), (0.46, -0.13, 0.442), (0.46, 0.13, 0.442), (-0.46, 0.13, 0.442), c(0x4A7488), (0, 0, 1))
    for px in (-0.44, 0.44):
        for sg in (-1, 1):
            raw_stick(q, (px * 1.15, sg * 0.26, 0), (px * 0.8, sg * 0.15, 0.42), 0.07, 0.07, wood(DARK, GZ))
    for sg in (-1, 1):
        raw_stick(q, (0, sg * 0.15, 0.4), (0, sg * 0.15, 0.82), 0.08, 0.06, wood(OAK, GZ))
    wh = Soup()
    raw_spin(wh, [(0.05, -0.065), (0.35, -0.065), (0.37, -0.05), (0.372, 0.0), (0.37, 0.05), (0.35, 0.065), (0.05, 0.065)], 26, (*srgb(0xB9A88C), 0.1))
    raw_spin(wh, [(0.03, -0.24), (0.03, 0.24)], 8, IRON)
    raw_spin(wh, [(0.09, -0.075), (0.09, 0.075)], 10, c(0x5A5F69))
    q.merge(wh, np.array([[1, 0, 0, 0], [0, 0, 1, 0], [0, -1, 0, 0.76], [0, 0, 0, 1.0]]))
    tube(q, [(0, 0.24, 0.76), (0.12, 0.25, 0.76), (0.12, 0.36, 0.76)], 0.016, 6, IRON)
    raw_stick(q, (-0.35, 0.27, 0.06), (0.4, 0.27, 0.14), 0.12, 0.03, wood(HONEY))
    s.merge(q, at(-6.2, 1.35, z, 90))
    hall.solid(-6.55, -5.85, 0.8, 1.9, z, z + 1.14)

    # The bench along the back wall to the right of the fire: a vice, files, a blade half done; over it helmets.
    wx0, wx1, wy = 0.02, 1.78, 5.24
    for i in range(3):
        raw_box(s, wx0, wx1, wy + 0.27 * i + 0.004, wy + 0.27 * (i + 1) - 0.004, z + 0.82, z + 0.91, wood(HONEY, GX, rnd.uniform(0.75, 0.98)), 0.014)
    for px in (wx0 + 0.12, wx1 - 0.12):
        for py in (wy + 0.1, y1 - 0.14):
            raw_box(s, px - 0.06, px + 0.06, py - 0.06, py + 0.06, z, z + 0.82, wood(OAK, GZ), 0.015)
    raw_box(s, wx0 + 0.1, wx1 - 0.1, wy + 0.08, y1 - 0.1, z + 0.24, z + 0.29, wood(OAK), 0.012)
    raw_box(s, wx0 + 0.06, wx1 - 0.06, wy + 0.02, wy + 0.06, z + 0.66, z + 0.82, wood(OAK), 0.012)
    wt = z + 0.91
    for i in range(7):
        raw_stick(s, (wx0 + 0.25, wy + 0.2 + 0.07 * i, z + 0.32), (wx1 - 0.35, wy + 0.22 + 0.07 * i, z + 0.32), 0.045, 0.045, c((0x6A5F5C, 0x5A5F69, 0x77604F)[i % 3]))
    vice = Soup()
    raw_box(vice, -0.06, 0.06, -0.1, 0.16, 0, 0.06, IRONS, 0.01)
    loft(vice, [slab(-0.05, 0.05, 0.05, 0.06, 0.015), slab(-0.04, 0.04, 0.04, 0.15, 0.015), slab(-0.085, 0.085, 0.045, 0.2, 0.015), slab(-0.085, 0.085, 0.03, 0.25, 0.01)], [IRONS, IRONS, c(0x6C7079), c(0xA9B0BA)])
    raw_box(vice, -0.085, 0.085, -0.13, -0.075, 0.12, 0.25, c(0x6C7079), 0.012)
    raw_stick(vice, (0, -0.3, 0.13), (0, 0.05, 0.13), 0.035, 0.035, c(0x8A909A))
    raw_stick(vice, (-0.11, -0.28, 0.13), (0.11, -0.28, 0.13), 0.018, 0.018, c(0x8A909A))
    s.merge(vice, at(wx0 + 0.28, wy + 0.13, wt))
    raw_box(s, 0.7, 1.68, wy + 0.1, wy + 0.42, wt, wt + 0.008, c(0x7A2430), 0)
    ware.put(s, ware.sabre, np.array([[0, 0, 1, 0.9], [-1, 0, 0, wy + 0.25], [0, -1, 0, wt + 0.03], [0, 0, 0, 1.0]]))
    for i in range(5):
        raw_stick(s, (0.5 + i * 0.07, wy + 0.5, wt + 0.012), (0.53 + i * 0.07, wy + 0.72, wt + 0.012), 0.018, 0.014, c(0x8A909A))
        raw_stick(s, (0.487 + i * 0.07, wy + 0.4, wt + 0.014), (0.5 + i * 0.07, wy + 0.5, wt + 0.014), 0.03, 0.03, wood((HONEY, OAK)[i % 2], GY))
    candle(r, 1.62, y1 - 0.2, wt, 1.3)
    for i in range(3):
        tube(s, [(1.15 + i * 0.1 + math.cos(k) * 0.055, wy + 0.62 + math.sin(k) * 0.07, wt + 0.012 + 0.012 * i) for k in np.linspace(math.pi * 0.8, math.pi * 2.2, 9)], 0.012, 5, c(0x6C7079))
    hall.solid(wx0 - 0.04, wx1 + 0.04, wy - 0.04, y1, z, z + 0.95)
    for zz, kinds in ((2.02, (0, 1, 2)), (2.66, (2, 0, 1))):
        raw_box(s, 0.0, 1.7, y1 - 0.36, y1 - 0.02, zz - 0.05, zz, wood(HONEY), 0.014)
        for px in (0.14, 1.56):
            tube(s, [(px, y1 - 0.03, zz - 0.3), (px, y1 - 0.12, zz - 0.12), (px, y1 - 0.32, zz - 0.06)], 0.016, 5, IRON)
        for i, kind in enumerate(kinds):
            helmet(s, 0.3 + i * 0.54, y1 - 0.2, zz, (-8, 4, 10)[i], kind, 1.02)
    # Water beside the fire, tongs on its rim; the bar stock that waits.
    raw_spin(s, [(0.27, 0), (0.33, 0.2), (0.355, 0.42), (0.33, 0.64), (0.27, 0.84), (0.245, 0.84), (0.25, 0.74)], 16, wood(HONEY, GZ, 0.85), (-0.65, 5.3, z))
    for zz in (0.08, 0.26, 0.56, 0.74):
        e = 0.27 + 0.09 * math.sin(math.pi * zz / 0.84)
        raw_spin(s, [(e + 0.006, zz), (e + 0.012, zz + 0.02), (e + 0.008, zz + 0.05)], 16, IRONS, (-0.65, 5.3, z))
    raw_spin(s, [(0.25, 0.74), (0.001, 0.745)], 16, c(0x3E6678), (-0.65, 5.3, z))
    hall.solid(-1.0, -0.3, 4.95, 5.65, z, z + 0.84)
    for i in range(6):
        raw_stick(s, (-0.95 + 0.11 * i, y1 - 0.32 + 0.03 * (i % 2), z), (-1.02 + 0.12 * i, y1 - 0.04, z + 1.75 + 0.12 * (i % 3)), 0.03, 0.03, c((0x6A5F5C, 0x5A5F69)[i % 2]))

    # Finished blades along the right wall: a rack of carved oak, every sword in its notch; two shields over it.
    ry0, ry1 = 1.5, 3.3
    for py in (ry0, ry1):
        raw_box(s, x1 - 0.42, x1 - 0.05, py - 0.05, py + 0.05, z, z + 0.1, wood(DARK), 0.015)
        raw_box(s, x1 - 0.2, x1 - 0.1, py - 0.05, py + 0.05, z, z + 1.5, wood(OAK, GZ), 0.015)
        castle.horn(s, (x1 - 0.15, py, z + 1.48), (0, math.copysign(1, py - 2.4)), 0.26, 0.045, IVORY, 0.5, 5)
    for zz, dx in ((0.18, 0.36), (1.18, 0.24)):
        raw_box(s, x1 - dx - 0.05, x1 - 0.1, ry0, ry1, z + zz, z + zz + 0.07, wood(HONEY, GY), 0.014)
    for i, (build, low) in enumerate(((ware.sabre, 1.14), (ware.oath, 1.2), (ware.eastern, 1.0), (ware.greatsword, 1.62), (ware.oath, 1.2), (ware.flame, 1.28), (ware.sabre, 1.14))):
        m = turn(-90, x1 - 0.3, ry0 + 0.2 + i * 0.235, 0) @ ware.down(0, 0, z + low)
        ware.put(s, build, m)
    hall.solid(x1 - 0.5, x1, ry0 - 0.1, ry1 + 0.1, z, z + 1.5)
    for py, build in ((1.9, ware.round_shield), (2.9, ware.kite)):
        ware.put(s, build, turn(-90, x1 - 0.03, py, 2.66))
    # A shelf with mugs, a small cask under it, by the way to his seat.
    sy0, sy1 = 3.85, 5.0
    raw_box(s, x1 - 0.26, x1 - 0.01, sy0, sy1, 1.78, 1.82, wood(HONEY, GY), 0.012)
    for py in (sy0 + 0.1, sy1 - 0.1):
        tube(s, [(x1 - 0.02, py, 1.56), (x1 - 0.1, py, 1.7), (x1 - 0.23, py, 1.78)], 0.014, 5, IRON)
    for i in range(6):
        mug(s, x1 - 0.14, sy0 + 0.13 + i * 0.18, 1.82, 200 + 25 * i, 1.1, False)
    for i in range(4):
        raw_stick(s, (x1 - 0.1, sy0 + 0.2 + i * 0.24, 1.78), (x1 - 0.1, sy0 + 0.2 + i * 0.24, 1.72), 0.012, 0.012, IRON)
        mug(s, x1 - 0.1, sy0 + 0.2 + i * 0.24, 1.56, 90 + 15 * i, 1.0, False)
    lying(s, x1 - 0.62, 4.4, z + 0.52, 0.24, 0.55, 90)
    for px in (-0.48, -0.16):
        raw_box(s, x1 + px - 0.05, x1 + px + 0.05, 4.18, 4.62, z, z + 0.3, wood(DARK, GY), 0.012)
    hall.solid(x1 - 0.72, x1, 4.12, 4.68, z, z + 0.78)

    # His colours over the bellows, his mark on them.
    px, py = -5.5, y1 - 0.08
    raw_stick(s, (px - 0.72, py - 0.04, 3.72), (px + 0.72, py - 0.04, 3.72), 0.05, 0.05, GILT)
    for sg in (-1, 1):
        raw_spin(s, [(0.001, -0.05), (0.045, 0), (0.001, 0.05)], 8, GILT, (px + sg * 0.74, py - 0.04, 3.72))
    for k, col, o in ((1.0, GILT, 0.0), (0.9, c(0x5A2018), 0.01), (0.78, c(0x7E2C1E), 0.016)):
        w = 0.62 * k
        low = 1.98 + (1 - k) * 0.6
        extrude(s, [(-w, 3.7), (-w, low), (-w * 0.5, low + 0.16), (0, low - 0.04), (w * 0.5, low + 0.16), (w, low), (w, 3.7)], at(px, py - 0.05 - o), 0.006, col, back=False)
    makers_mark(s, at(px, py - 0.08, 2.95), 0.4)

    # From the beams: chains with hooks, a string of horseshoes, lanterns.
    for px, py, long in ((-4.9, 3.6, 1.0), (-0.9, 3.4, 0.8), (-3.9, 1.0, 0.7)):
        for i in range(int(long / 0.07)):
            zz = zt - 0.24 - i * 0.07
            tube(s, [(px + (math.cos(k) * 0.018 if i % 2 else 0), py + (0 if i % 2 else math.cos(k) * 0.018), zz + math.sin(k) * 0.042) for k in np.linspace(0, math.tau, 7)], 0.006, 4, c(0x5A5F69))
        zz = zt - 0.24 - long
        tube(s, [(px, py, zz), (px, py, zz - 0.06), (px + 0.05, py, zz - 0.12), (px + 0.02, py, zz - 0.17), (px - 0.04, py, zz - 0.13)], [0.012, 0.012, 0.014, 0.012, 0.004], 6, c(0x6C7079))
    lantern(r, -0.55, 2.6, 2.95, zt - 0.2, k=1.2, power=0.65)
    lantern(r, -5.6, 2.1, 2.95, zt - 0.2, k=1.2, power=0.6)
    # The fire's light: on the floor before it, up the walls, under the beams; by day the street's comes in at the front.
    r.lamp(fx, hearth_y + 0.25, 1.5, 6.4, 2.1, (1.0, 0.5, 0.21), 1)
    r.lamp(fx, hearth_y - 1.0, 1.0, 4.2, 0.9, (1.0, 0.46, 0.18), 1)
    r.lamp(-4.9, 3.0, 2.3, 3.8, 0.3, (1.0, 0.56, 0.27), 1)
    r.lamp(0.6, 4.3, 2.3, 3.6, 0.55)
    r.lamps.append([-2.6, 2.7, -0.3, 7.0, 1.35, 1.5, 1.68, 2])


def holds():
    hold("mug", lambda q: mug(q, -0.05, 0, -0.062, 0))
    hold("cup", lambda q: (sh.cup(q, 0, 0, -0.04, 1.15), raw_spin(q, [(0.05, 0), (0.095, 0.012), (0.001, 0.006)], 10, c(0xF6EEDC), (0, 0, -0.045))))
    hold("tray", lambda q: (raw_spin(q, [(0.2, 0), (0.22, 0.02), (0.2, 0.015), (0.001, 0.01)], 14, wood(HONEY)), mug(q, 0.07, 0.05, 0.012, 20), mug(q, -0.09, 0.03, 0.012, 200), mug(q, 0.02, -0.1, 0.012, 100)))
    hold("cloth", lambda q: raw_spin(q, [(0.001, -0.16), (0.06, -0.1), (0.05, 0.0), (0.03, 0.04), (0.001, 0.05)], 6, c(0xE9DFC8)))


BUILD = {"tavern": tavern, "cafe": cafe, "baker": baker, "flowers": florist, "tailor": tailor, "jeweller": jeweller, "smith": smith}


def preview(stem):
    """Each room from its door, lit by its own lamps."""
    sc = bpy.context.scene
    for kind in ("", "-glow", "-pane"):
        mat = bpy.data.materials.new("m" + kind)
        mat.use_nodes = True
        a = mat.node_tree.nodes.new("ShaderNodeAttribute")
        a.attribute_name = "Col"
        p = mat.node_tree.nodes["Principled BSDF"]
        mat.node_tree.links.new(a.outputs[0], p.inputs["Base Color"])
        p.inputs["Roughness"].default_value = 0.9
        if kind:
            mat.node_tree.links.new(a.outputs[0], p.inputs["Emission Color"])
            p.inputs["Emission Strength"].default_value = 2.0 if kind == "-glow" else 0.8
        for o in bpy.data.objects:
            if o.type == "MESH" and o.name.startswith("cd-room") and (o.name.endswith(kind) if kind else o.name.count("-") == 2):
                o.data.materials.append(mat)
    sc.world.use_nodes = True
    bg = sc.world.node_tree.nodes["Background"]
    bg.inputs[0].default_value, bg.inputs[1].default_value = (0.5, 0.45, 0.45, 1), 0.5
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.lens = 18
    sc.render.engine = "BLENDER_EEVEE"
    sc.render.resolution_x, sc.render.resolution_y = 1400, 800
    sc.view_settings.view_transform = "Standard"
    for name, room in ROOMS.items():
        for o in bpy.data.objects:
            if o.type == "MESH":
                o.hide_render = not (o.name.startswith(f"cd-room-{name}") and not o.name.endswith("bloom"))
        lights = []
        for x, z, y, reach, a, b, d, _ in room["lamps"]:
            li = bpy.data.lights.new("l", "POINT")
            li.energy = 16 * reach
            li.color = (a / max(a, b, d), b / max(a, b, d), d / max(a, b, d))
            li.shadow_soft_size = 0.2
            o = bpy.data.objects.new("l", li)
            o.location = (x, -y, z)
            sc.collection.objects.link(o)
            lights.append(o)
        bx0, bz0, bya, bx1, bz1, byb = room["box"]
        for i, (px, py, ax, ay) in enumerate((((bx0 + bx1) / 2, -byb + 0.3, (bx0 + bx1) / 2, -bya), (bx1 - 0.4, -bya - 0.4 - (2.6 if name == "tavern" else 0), bx0, -byb), (bx0 + 0.4, -byb + 0.4, bx1, -bya))):
            cam.location = (px, py, bz0 + 2.1)
            aim = Vector((ax, ay, bz0 + (1.6 if name == "tavern" else 1.2)))
            cam.rotation_euler = (aim - cam.location).to_track_quat("-Z", "Y").to_euler()
            sc.render.filepath = f"{stem}-{name}-{i}.png"
            bpy.ops.render.render(write_still=True)
        for o in lights:
            bpy.data.objects.remove(o)


def main():
    cd.kit.fresh(cd.kit.Mood())
    only = os.environ.get("ROOM")
    for name, build in BUILD.items():
        if not only or name in only.split(","):
            build()
    holds()
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(filepath=ARGS[0], export_format="GLB", use_selection=True, export_yup=True, export_normals=True, export_texcoords=False, export_materials="NONE", export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_animations=False, export_extras=True, export_lights=False)
    print("caldrath rooms", hb.total, "triangles")
    if not only:
        with open(ARGS[1], "w") as f:
            f.write("{\n" + ",\n".join(f'  "{k}": {{\n' + ",\n".join(f'    "{a}": {json.dumps(b)}' for a, b in v.items()) + "\n  }" for k, v in ROOMS.items()) + "\n}\n")
    if len(ARGS) > 2:
        preview(ARGS[2])


if __name__ == "__main__":
    main()
