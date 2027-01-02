"""The royal hall of Caldrath (#265, #282): blender -b -P caldrath_hall.py -- <raw.glb>. In the castle's own frame (caldrath_castle.py).

Through two great doors one walks up a nave as high as the castle's roof: columns with dragons wound round them, a gallery, a vault of night blue between ribs of
ivory; aisles run beside it under the castle's buttresses. Many steps up stands the throne; behind it the roof ends, and in a court open to the sky, on a round bed
of dark stone, lies the white dragon (caldrath_dragon.py): over its walls it climbs out to fly. Off the aisles two rooms: the Hall of the Ten (x > 0) and the council's
library. No lamp may be added to the game, so the light is kept in the colours: braziers and candles warm, daylight from the windows, cool under the roof.
`cd-royal` all one sees · `-crown` what of it is seen from the city: over the court's walls, before the gate · `-solid` what holds a body, never drawn · `-leaf` the left leaf of the gate, its hinge at 0 · `-fire` where it burns: a triangle a flame (foot,
tip, side) · `-lid` casts the roofs' shade, never seen · `-pane` the windows · `-shaft` the sun's beams. Drawn by src/world/kingdom/RoyalHall.ts.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import numpy as np
from mathutils.bvhtree import BVHTree

import caldrath_castle as cc
import kit
from caldrath_castle import ARGS, EAVE, FLOOR, RISE, SKY, STONE, WARM, Y0, Y1, banner, brick, moulding, pointed, tint, turned, wall
from build import shade
from highbell import box, put, quad, spin
from kit import Soup, srgb

IN = 15.9  # from the middle to the nave's wall
DEEP = 2.5  # how thick that wall is: behind it the aisles
AISLE = 25.6  # from the middle to the aisle's outer wall
FRONT, BACK = -23.6, Y1 - 1.75
AISLE0 = -21.4  # there the aisles begin, behind the gate's drums
DOOR = FRONT + 0.35  # the gate's leaves hang here
BAYS = [-20.5, -13.0, -5.5, 2.0, 9.5, 17.0, 24.5]
MIDS = [(a + b) / 2 for a, b in zip(BAYS, BAYS[1:])] + [27.6]
ROOM = -9.25  # the bay whose aisles open into the two rooms
KINGS = ((IN + DEEP + AISLE) / 2, BACK - 1.9)  # where the two stone kings stand
UP = 1.8  # the dais under the throne's own steps (THRONE_UP in src/world/kingdom/hall.ts)
BED = (0.0, 15.2, 13.6, 0.9)  # x, y, radius, height
SPRING, CROWN = 21.5, 42.5  # the vault
# Vertex alpha names the matter (src/world/anime/royal.ts draws it).
MARBLE, METAL, VELVET, WOOD, ENAMEL, IRONS = 0.355, 0.315, 0.275, 0.235, 0.195, 0.155
PALE = (*srgb(0xEDE3D2), MARBLE)
IVORY = (*srgb(0xF6EEDF), MARBLE)
ROSE = (*srgb(0x8F6A62), MARBLE)
DEEPBLUE = (*srgb(0x5F7098), MARBLE)
MIDNIGHT = (*srgb(0x26335C), MARBLE)
GOLD = (*srgb(0xE3AE42), METAL)
IRON = (*srgb(0x4A4038), IRONS)
CRIMSON = (*srgb(0x8E1526), VELVET)
LACQUER = (*srgb(0x7C1220), ENAMEL)
NIGHT = (*srgb(0x2B4478), ENAMEL)
OAK = srgb(0x5B3826)
PLANK = (*OAK, WOOD)
BEDSTONE = (*srgb(0x4A526A), 0.75)
BLACK = (*srgb(0x23232B), IRONS)
roof = lambda x: 49.0 - 1.15 * abs(x)

# x, y, z of the foot, how strong, how far, how big the flame is (m)
FIRES = (
    [(sg * 8.4, -11.2, 2.1, 1.4, 9.0, 1.9) for sg in (-1, 1)]
    + [(sg * 5.6, -2.3, UP + 2.1, 1.15, 7.5, 1.6) for sg in (-1, 1)]
    + [(sg * 13.0, 27.0, 2.1, 1.2, 8.0, 1.9) for sg in (-1, 1)]
    + [(0, -10.0, 24.6, 1.0, 13.0, 0.0)]
    # In the aisles a bowl on the wall between two windows.
    + [(sg * (AISLE - 0.75), y, 4.35, 0.85, 5.6, 0.75) for sg in (-1, 1) for y in (-13.0, -5.5, 2.0, 9.5, 17.0, 24.5)]
    # In the rooms: the hearth, a crown of candles.
    + [(-42.3, ROOM, 0.35, 1.3, 7.0, 1.3), (-35.5, ROOM, 5.6, 0.9, 7.5, 0.0), (35.5, ROOM, 5.6, 0.9, 7.5, 0.0)]
    + [(41.3, ROOM + o, 1.75, 0.8, 5.0, 0.9) for o in (-3.4, 3.4)]
)
# Candles and other small flames, set while the things under them are built.
CANDLES = []


def limb(s, pts, radii, col, n=10, flat=1.0, side=None):
    """A round, smooth arm along `pts`; `flat` < 1 presses it, its broad side along `side`."""
    p = np.array(pts, float)
    r = np.broadcast_to(np.asarray(radii, float), (len(p),))
    d = np.gradient(p, axis=0)
    d /= np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-9)
    u = np.array(side if side is not None else (0.0, 1.0, 0.0) if abs(d[0][1]) < 0.8 else (1.0, 0.0, 0.0), float)
    v, nn = [], []
    a = np.arange(n) * math.tau / n
    for q, t, k in zip(p, d, r):
        u = u - t * np.dot(u, t)
        u /= max(np.linalg.norm(u), 1e-9)
        w = np.cross(t, u)
        v.append(q + (np.cos(a)[:, None] * u + np.sin(a)[:, None] * w * flat) * k)
        m = np.cos(a)[:, None] * u + np.sin(a)[:, None] * w / flat
        nn.append(m / np.linalg.norm(m, axis=1, keepdims=True))
    f = [[i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j] for i in range(len(p) - 1) for j in range(n)]
    s.add(np.concatenate(v), f, col, n=np.concatenate(nn))
    for q, t, k, o in ((p[0], -d[0], r[0], 0), (p[-1], d[-1], r[-1], len(p) - 1)):
        if k > 0.012:
            s.add(np.concatenate([[q], v[o]]), [[0, 1 + j, 1 + (j + 1) % n] for j in range(n)], col, n=np.tile(t, (n + 1, 1)))


def horn(s, base, lean, tall, r, col, bend=0.45, n=6):
    """A claw, smooth and round, rings of growth at its foot: from `base` up, bending over toward `lean` (x, y)."""
    lean = np.array([*lean, 0.0])
    big = r > 0.3
    t = np.linspace(0, 1, 18 if big else 6 if r < 0.08 else 8)
    p = np.array(base, float) + np.array([0, 0, tall]) * (np.sin(t * 1.35) / math.sin(1.35))[:, None] + lean * tall * bend * (t * t)[:, None]
    k = r * (1 - t) ** 0.8 + 0.012
    if big:
        k = k * (1 + 0.05 * np.clip(1 - t * 1.7, 0, 1) * np.where(np.arange(len(t)) % 2, 1, -1))
    limb(s, p, k, col, 12 if big else 6 if r < 0.08 else 8)


def crest(s, M, x, y, z, tall, col=IVORY):
    """The dragon's head as a relief: its face stands off the ground on edges of its own."""
    q = Soup()
    cc.crest(q, np.eye(4), x, y, z, tall, col)
    out = 0.035 * tall
    for v, f in cc.CREST:
        edges = {}
        for a in f:
            for i, j in zip(a, [*a[1:], a[0]]):
                edges[(min(i, j), max(i, j))] = 0 if (min(i, j), max(i, j)) in edges else (i, j, sum(v[k] for k in a) / len(a))
        for e in edges.values():
            if not e:
                continue
            p0, p1 = v[e[0]] * tall, v[e[1]] * tall
            o = np.array([p1[1] - p0[1], -(p1[0] - p0[0])])
            o *= 1 if np.dot(o, p0 - np.array(e[2]) * tall) > 0 else -1
            ln = np.linalg.norm(o)
            if ln > 1e-7:
                quad(q, (x + p0[0], y, z + p0[1]), (x + p1[0], y, z + p1[1]), (x + p1[0], y + out, z + p1[1]), (x + p0[0], y + out, z + p0[1]), tint(col, 0.85), (o[0] / ln, 0, o[1] / ln))
    s.merge(q, M)


def pillow(s, at, u, v, out, col, nu=26, nv=26, tufts=(0, 0), shape=None):
    """A stuffed cushion over the parallelogram `at` ± u ± v, as thick as `out`; `tufts` (a, b) buttons pull it in, creases run between them."""
    at, u, v, out = (np.array(q, float) for q in (at, u, v, out))
    a, b = np.linspace(-1, 1, nu + 1), np.linspace(-1, 1, nv + 1)
    A, B = np.meshgrid(a, b)
    h = np.clip(1 - np.abs(A) ** 7, 0, 1) ** 0.42 * np.clip(1 - np.abs(B) ** 7, 0, 1) ** 0.42
    spots = []
    if tufts[0]:
        p, q = (A + 1) / 2 * tufts[0], (B + 1) / 2 * tufts[1]
        i, j = p + q, p - q
        crease = np.minimum(np.abs(i - np.round(i)), np.abs(j - np.round(j)))
        deep = np.hypot(i - np.round(i), j - np.round(j))
        h = h * (1 - 0.3 * np.exp(-(crease / 0.09) ** 2) - 0.4 * np.exp(-(deep / 0.16) ** 2))
        for m in range(-9, 22):
            for k in range(-20, 20):
                x, y = (m + k) / 2 / tufts[0] * 2 - 1, (m - k) / 2 / tufts[1] * 2 - 1
                if abs(x) < 0.9 and abs(y) < 0.9:
                    spots.append((x, y))
    top = (lambda q, w: (q, w)) if shape is None else shape
    X, Y = top(A, B)
    p = at + X[..., None] * u + Y[..., None] * v + h[..., None] * out
    du, dv = np.gradient(p, axis=1), np.gradient(p, axis=0)
    nrm = np.cross(du, dv)
    nrm /= np.maximum(np.linalg.norm(nrm, axis=2, keepdims=True), 1e-9)
    if (nrm @ out).mean() < 0:
        nrm = -nrm
    w = nu + 1
    s.add(p.reshape(-1, 3), [[j * w + i, j * w + i + 1, (j + 1) * w + i + 1, (j + 1) * w + i] for j in range(nv) for i in range(nu)], col, n=nrm.reshape(-1, 3))
    for x, y in spots:
        X, Y = top(np.array(x), np.array(y))
        c, o = at + X * u + Y * v + out * 0.34, out / np.linalg.norm(out)
        limb(s, [c - o * 0.01, c + o * 0.006, c + o * 0.014, c + o * 0.017], [0.02, 0.02, 0.013, 0.003], GOLD, 8)


def sheet(s, a, u, v, nu, nv, col, n):
    """A flat piece cut fine enough to hold light."""
    a, u, v = np.array(a, float), np.array(u, float), np.array(v, float)
    p = np.array([a + u * i / nu + v * j / nv for j in range(nv + 1) for i in range(nu + 1)])
    f = [[j * (nu + 1) + i, j * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i] for j in range(nv) for i in range(nu)]
    if np.dot(np.cross(u, v), n) < 0:
        f = [q[::-1] for q in f]
    s.add(p, f, col, n=np.tile(np.array(n, float), (len(p), 1)))


def screen(s, y0, y1, hw, spring, rise, col, n=14, gold=True):
    """A wall across the hall up to the roof, open under a pointed arch."""
    p = pointed(0, hw, spring, rise, n)
    for y, sg in ((y0, -1), (y1, 1)):
        for g in (-1, 1):
            for za, zb in ((0, 10), (10, 20), (20, None)):
                a, b = (zb if zb else roof(IN + 1)), (zb if zb else roof(hw))
                quad(s, (g * (IN + 1), y, za), (g * hw, y, za), (g * hw, y, b), (g * (IN + 1), y, a), col, (0, sg, 0))
        for (ax, az), (bx, bz) in zip(p, p[1:]):
            quad(s, (ax, y, az), (bx, y, bz), (bx, y, max(bz, roof(bx))), (ax, y, max(az, roof(ax))), col, (0, sg, 0))
    for (ax, az), (bx, bz) in zip(p, p[1:]):
        d = np.array([bz - az, 0, -(bx - ax)])
        quad(s, (ax, y0, az), (bx, y0, bz), (bx, y1, bz), (ax, y1, az), tint(col, 0.94), d / np.linalg.norm(d))
    for g in (-1, 1):
        for za, zb in ((0, spring / 2), (spring / 2, spring)):
            quad(s, (g * hw, y0, za), (g * hw, y1, za), (g * hw, y1, zb), (g * hw, y0, zb), tint(col, 0.94), (-g, 0, 0))
    for y, deg in ((y0, 0), (-y1, 180)):
        q = Soup()
        moulding(q, 0, hw, 0, spring, rise, y, 0.34, 0.14, PALE, n)
        if gold:
            moulding(q, 0, hw + 0.5, 0, spring, rise, y, 0.13, 0.1, GOLD, n)
        s.merge(q, turned(deg))


def rise(x):
    """How high the vault stands over a point beside the middle."""
    hw, up = IN - 0.3, CROWN - SPRING
    R = (hw * hw + up * up) / (2 * hw)
    return SPRING + math.sqrt(max(0.0, R * R - (min(abs(x), hw) + R - hw) ** 2))


def lunette(y, m, half=3.75, up=8.2):
    """The same across it, over the middle `m` of a bay."""
    R = (half * half + up * up) / (2 * half)
    return SPRING + math.sqrt(max(0.0, R * R - (min(abs(y - m), half) + R - half) ** 2))


def sides(s, panes, part):
    """`part` builds a wall along x with its face to -y at 0 and its glass; here it stands on both sides, seen from the nave."""
    for sg in (-1, 1):
        q, g = Soup(), Soup()
        # Along the wall: from the gate on the left, toward it on the right.
        part(q, g, sg, lambda y: y if sg < 0 else -y)
        M = turned(90 if sg < 0 else -90, 0, 0)
        s.merge(q, M)
        panes.merge(g, M)


def nave_wall(q, g, sg, to):
    """Arcade, gallery, windows: one bay beside the other."""
    e0, e1 = sorted((to(FRONT), to(BACK)))
    y = IN
    out = lambda o: y - o
    mids = [to(m) for m in MIDS[:-1]] + [to(28.35)]
    hws = [2.45] * (len(MIDS) - 1) + [1.2]
    wall(q, e0, e1, 0, 15.2, y, y + DEEP, [(m, hw, 0, 9.4, 4.6 if hw > 2 else 2.6) for m, hw in zip(mids, hws)], STONE, n=9, reveal=PALE)
    I = np.eye(4)
    for m, hw in zip(mids, hws):
        for deg in (0, 180):
            t = Soup()
            yy = y if deg == 0 else -(y + DEEP)
            u = m if deg == 0 else -m
            r = 4.6 if hw > 2 else 2.6
            moulding(t, u, hw, 0, 9.4, r, yy, 0.34, 0.26, PALE, 9)
            moulding(t, u, hw + 0.34, 0, 9.4, r, yy, 0.12, 0.32, GOLD, 9)
            q.merge(t, turned(deg))
    # The gallery: a dark walk behind small arches, its parapet carved with scales.
    wall(q, e0, e1, 15.2, 19.7, y, y + 0.55, [(m + o, 0.78, 16.5, 17.9, 1.15) for m in mids[:-1] for o in (-2.0, 0, 2.0)], STONE, back=False, n=5, reveal=PALE)
    sheet(q, (e0, y + 1.9, 15.2), (e1 - e0, 0, 0), (0, 0, 4.5), 24, 2, tint((*STONE[:3], 0.0), 0.55), (0, -1, 0))
    sheet(q, (e0, y + 0.5, 16.5), (e1 - e0, 0, 0), (0, 1.4, 0), 24, 1, tint((*STONE[:3], 0.0), 0.6), (0, 0, 1))
    for m in mids[:-1]:
        for o in (-3.0, -1.0, 1.0, 3.0):
            spin(q, [(0.2, 16.5), (0.2, 16.62), (0.13, 16.72), (0.12, 17.75), (0.2, 17.95), (0.21, 18.05)], 9, PALE, (m + o, y - 0.12, 0))
        for i in range(11):
            for j in range(2):
                cx, top = m - 3.1 + (i + 0.5 * j) * 0.6, 16.42 - 0.46 * j
                if cx > m + 3.15:
                    continue
                f, w = y - 0.03, 0.29
                v = np.array([(cx - w, f, top), (cx + w, f, top), (cx + w, f - 0.06, top - 0.36), (cx, f - 0.1, top - 0.68), (cx - w, f - 0.06, top - 0.36), (cx, f - 0.17, top - 0.2)])
                for a, b in ((0, 4), (4, 3), (3, 2), (2, 1)):
                    tri = v[[a, b, 5]]
                    nn = np.cross(tri[1] - tri[0], tri[2] - tri[0])
                    q.add(tri, [[0, 1, 2]], PALE, n=np.tile(nn / np.linalg.norm(nn) * (-1 if nn[1] > 0 else 1), (3, 1)))
    for z0, z1, o, col in ((14.95, 15.3, 0.3, PALE), (15.3, 15.46, 0.36, GOLD), (16.44, 16.6, 0.3, PALE), (19.6, 20.0, 0.32, PALE), (20.0, 20.14, 0.38, GOLD)):
        brick(q, I, e0, e1, out(o), y + 0.4, z0, z1, col)
    wall(q, e0, e1, 19.7, 30.9, y, y + 1.0, [(m, 1.85, 20.6, 24.2, 3.7) for m in mids[:-1]], STONE, back=False, n=8, reveal=PALE)
    for i, m in enumerate(mids[:-1]):
        window(q, g, m, i, y, 1.85, 20.6, 24.2, 3.7, 6, 9)


def aisle_wall(q, g, sg, to):
    """The outer wall of an aisle: a tall window to a bay, a bench of stone under it; in one bay the way to a room."""
    e0, e1 = sorted((to(AISLE0), to(BACK)))
    y = AISLE
    mids = [to(m) for m in MIDS]
    door = to(ROOM)
    holes = [(m, 1.3, 4.6, 9.0, 2.8) for m in mids[:-1] if m != door] + [(door, 1.7, 0.05, 3.4, 2.0)]
    wall(q, e0, e1, 0, 14.6, y, y + 1.0, holes, STONE, back=False, n=7, reveal=PALE)
    for i, m in enumerate(mids[:-1]):
        if m != door:
            window(q, g, m, i + 3, y, 1.3, 4.6, 9.0, 2.8, 4, 9)
    I = np.eye(4)
    for a, b in ((e0, door - 2.4), (door + 2.4, e1)):
        brick(q, I, a, b, y - 0.62, y + 0.4, 0, 0.5, PALE)
        brick(q, I, a, b, y - 0.68, y + 0.4, 0.5, 0.6, IVORY)
        brick(q, I, a, b, y - 0.16, y + 0.4, 3.5, 3.74, PALE)
    # The door's own frame, over it a shield.
    moulding(q, door, 1.7, 0, 3.4, 2.0, y, 0.45, 0.4, PALE, 7)
    moulding(q, door, 2.15, 0, 3.4, 2.0, y, 0.14, 0.46, GOLD, 7)
    disc(q, door, y - 0.02, 8.6, 0.0, 1.35, 0.16, NIGHT if sg < 0 else BLACK, 32)
    disc(q, door, y - 0.02, 8.6, 1.35, 1.6, 0.3, GOLD, 32)
    crest(q, I, door, y - 0.2, 8.6, 2.1)
    # Half shafts between the bays carry the aisle's arches; on them a bowl of fire.
    for b in BAYS[1:]:
        spin(q, [(0.62, 0), (0.62, 0.9), (0.46, 1.1), (0.42, 9.3), (0.55, 9.5), (0.72, 10.2), (0.72, 10.45)], 12, PALE, (to(b), y + 0.1, 0))
        spin(q, [(0.02, 3.72), (0.1, 3.75), (0.16, 3.95), (0.36, 4.1), (0.44, 4.35), (0.46, 4.42), (0.4, 4.42), (0.3, 4.3)], 14, GOLD, (to(b), y - 0.75, 0))
        limb(q, [(to(b), y - 0.3, 3.3), (to(b), y - 0.62, 3.45), (to(b), y - 0.75, 3.8)], [0.09, 0.08, 0.05], IRON, 8)


def aisle_vault(s):
    """A pointed barrel of night blue over each aisle, an arch at every column."""
    n = 10
    mid, hw = (IN + DEEP + AISLE) / 2, (AISLE - IN - DEEP) / 2
    p = pointed(0, hw, 10.4, 4.0, n)
    for sg in (-1, 1):
        ys = np.linspace(AISLE0, BACK, 20)
        for a, b in zip(ys, ys[1:]):
            for (ax, az), (bx, bz) in zip(p, p[1:]):
                d = np.array([bz - az, 0, -(bx - ax)])
                quad(s, (sg * mid + ax, a, az), (sg * mid + bx, a, bz), (sg * mid + bx, b, bz), (sg * mid + ax, b, az), tint(NIGHT, 0.72), d / np.linalg.norm(d))
        rnd = np.random.default_rng(31)
        for _ in range(150):
            i, t, y, k = rnd.integers(len(p) - 1), rnd.uniform(0.15, 0.85), rnd.uniform(AISLE0 + 0.5, BACK - 0.5), rnd.uniform(0.05, 0.13)
            (ax, az), (bx, bz) = p[i], p[i + 1]
            e = np.array([bx - ax, 0, bz - az])
            e /= np.linalg.norm(e)
            n_ = np.array([bz - az, 0, -(bx - ax)])
            n_ /= np.linalg.norm(n_)
            c = np.array([sg * mid + ax + (bx - ax) * t, y, az + (bz - az) * t]) + n_ * 0.03
            s.add([c] + [c + (e * math.cos(a) + np.array([0, 1.0, 0]) * math.sin(a)) * k * q for a, q in zip(np.arange(8) * math.tau / 8, (1, 0.34) * 4)], [[0, 1 + j, 1 + (j + 1) % 8] for j in range(8)], GOLD, n=np.tile(n_, (9, 1)))
        for y in BAYS[1:]:
            q = Soup()
            moulding(q, 0, hw - 0.42, 10.0, 10.4, 3.6, 0, 0.46, 0.9, PALE, 9)
            moulding(q, 0, hw - 0.5, 10.0, 10.4, 3.5, -0.3, 0.1, 0.3, GOLD, 9)
            s.merge(q, turned(0, sg * mid, y + 0.45))
        # Its ends: a blind arch.
        for y, deg in ((AISLE0, 180), (BACK, 0)):
            q = Soup()
            wall(q, -hw, hw, 0, 14.6, 0, 0.8, [(0, 1.6, 0.6, 6.4, 2.8)], STONE, back=False, n=7, reveal=PALE)
            sheet(q, (-1.7, 0.5, 0.5), (3.4, 0, 0), (0, 0, 8.9), 3, 6, tint(LACQUER, 0.9), (0, -1, 0))
            crest(q, np.eye(4), 0, 0.42, 5.0, 2.4)
            s.merge(q, turned(deg, sg * mid, y))


def vault(s):
    """Night blue with stars of gold, a cross of ribs over every bay, a boss where they meet."""
    rnd = np.random.default_rng(12)
    xs = np.linspace(-IN, IN, 33)
    spans = [(FRONT, BAYS[0], None)] + [(a, b, (a + b) / 2) for a, b in zip(BAYS[:3], BAYS[1:4])] + [(BAYS[3], SKY - 0.2, None)]
    for y0, y1, m in spans:
        h = (lambda x, y: rise(x)) if m is None else (lambda x, y, m=m: max(rise(x), lunette(y, m)))
        ys = np.linspace(y0, y1, 3 if m is None else 13)
        v = np.array([(x, y, h(x, y)) for y in ys for x in xs])
        w = len(xs)
        g = v.reshape(len(ys), w, 3)
        e = 0.02
        nn = []
        for x, y, _ in v:
            dx = (h(min(x + e, IN), y) - h(max(x - e, -IN), y)) / (2 * e)
            dy = 0 if m is None else (h(x, min(y + e, y1)) - h(x, max(y - e, y0))) / (2 * e)
            k = np.array([dx, dy, -1.0])
            nn.append(k / np.linalg.norm(k))
        s.add(v, [[j * w + i, (j + 1) * w + i, (j + 1) * w + i + 1, j * w + i + 1] for j in range(len(ys) - 1) for i in range(w - 1)], NIGHT, n=np.array(nn))
        for _ in range(26 if m is None else 110):
            x, y, r = rnd.uniform(-14.5, 14.5), rnd.uniform(y0 + 0.4, y1 - 0.4), rnd.uniform(0.12, 0.3)
            if m is not None and abs(rise(x) - lunette(y, m)) < 0.9:
                continue
            dx, dy = (h(x + e, y) - h(x - e, y)) / (2 * e), (h(x, y + e) - h(x, y - e)) / (2 * e)
            k = np.array([dx, dy, -1.0])
            k /= np.linalg.norm(k)
            u = np.cross(k, (0, 1.0, 0))
            u /= np.linalg.norm(u)
            t = np.cross(k, u)
            c = np.array([x, y, h(x, y)]) + k * 0.07
            pts = [c + (u * math.cos(a) + t * math.sin(a)) * r * q for a, q in zip(np.arange(8) * math.tau / 8, (1, 0.34) * 4)]
            s.add([c] + pts, [[0, 1 + j, 1 + (j + 1) % 8] for j in range(8)], GOLD, n=np.tile(k, (9, 1)))
    # Ribs across, and the ridge.
    for y in BAYS[:4]:
        p = [(x, y, rise(x) - 0.25) for x in np.linspace(-IN + 0.35, IN - 0.35, 41)]
        limb(s, p, 0.42, IVORY, 8, side=(0, 1.0, 0))
        limb(s, [(x * 0.985, y, z - 0.4) for x, _, z in p], 0.11, GOLD, 5, side=(0, 1.0, 0))
    limb(s, [(0, y, CROWN - 0.2) for y in np.linspace(FRONT, SKY - 0.6, 24)], 0.3, GOLD, 8, side=(1.0, 0, 0))
    for m in MIDS[:3]:
        for a in (-1, 1):
            for b in (-1, 1):
                pts = []
                for t in np.linspace(0, 1, 26):
                    y = m + b * 3.75 * (1 - t)
                    z = lunette(y, m)
                    # Where the barrel stands as high.
                    lo, hi = 0.0, IN - 0.3
                    for _ in range(26):
                        c = (lo + hi) / 2
                        lo, hi = (c, hi) if rise(c) > z else (lo, c)
                    pts.append((a * lo, y, z - 0.18))
                limb(s, pts, 0.24, IVORY, 7, side=(0, 1.0, 0.3))
        # The bays' own ribs end in the wall; the ridge carries a boss.
        spin(s, [(0.001, CROWN - 1.0), (0.5, CROWN - 0.95), (0.95, CROWN - 0.7), (1.05, CROWN - 0.45), (0.8, CROWN - 0.2)], 18, GOLD, (0, m, 0))


def coil(s, y, sg, turns=3.1, up=1):
    """A dragon of ivory wound round a column, its head at the top turned to the nave."""
    c = np.array([sg * (IN - 0.35), y, 0.0])
    n = 120
    t = np.linspace(0, 1, n)
    # Its head comes round to the middle of the hall and to the gate.
    end = math.pi if sg > 0 else 0.0
    end += 0.75 * sg
    a = end + sg * (1 - t) * turns * math.tau
    r = 1.2 + 0.32 * np.sin(np.clip(t, 0, 1) * math.pi) ** 0.5
    z = 3.4 + 12.2 * t + 0.4 * np.sin(t * 9)
    p = np.stack([c[0] + np.cos(a) * r, c[1] + np.sin(a) * r, z], 1)
    # The neck leaves the stone.
    o = np.array([math.cos(end), math.sin(end), 0])
    neck = [p[-1] + o * k + np.array([0, 0, h]) for k, h in ((0.22, 0.3), (0.62, 0.62), (1.05, 0.72), (1.4, 0.55))]
    line = np.concatenate([p, neck])
    k = np.concatenate([np.interp(t, [0, 0.12, 0.5, 0.8, 1], [0.03, 0.15, 0.4, 0.42, 0.3]), [0.28, 0.26, 0.25, 0.24]])
    limb(s, line, k, IVORY, 11)
    # Spines along its back, away from the column.
    for i in range(8, n, 5):
        q = np.array([math.cos(a[i]), math.sin(a[i]), 0.35])
        horn(s, p[i] + q * k[i] * 0.8, tuple(-np.array([-math.sin(a[i]), math.cos(a[i])]) * sg), 0.34 + k[i] * 0.55, 0.075 + k[i] * 0.1, GOLD, bend=0.9)
    # Head: skull, jaw, horns.
    h = neck[-1]
    side = np.array([-o[1], o[0], 0])
    limb(s, [h - o * 0.1, h + o * 0.25 + [0, 0, 0.08], h + o * 0.62 - [0, 0, 0.02], h + o * 1.0 - [0, 0, 0.16], h + o * 1.18 - [0, 0, 0.24]], [0.27, 0.34, 0.25, 0.17, 0.05], IVORY, 11)
    limb(s, [h + o * 0.12 - [0, 0, 0.2], h + o * 0.55 - [0, 0, 0.4], h + o * 0.98 - [0, 0, 0.5]], [0.17, 0.13, 0.03], IVORY, 9)
    for e in (-1, 1):
        limb(s, [h + side * e * 0.18 + [0, 0, 0.2], h + side * e * 0.34 - o * 0.4 + [0, 0, 0.5], h + side * e * 0.36 - o * 0.95 + [0, 0, 0.62], h + side * e * 0.28 - o * 1.4 + [0, 0, 0.95]], [0.1, 0.085, 0.05, 0.008], GOLD, 8)
        limb(s, [h + side * e * 0.24 + o * 0.42 + [0, 0, 0.14], h + side * e * 0.29 + o * 0.46 + [0, 0, 0.14]], [0.06, 0.03], LACQUER, 8)
    # Two claws hold on.
    for i in (int(n * 0.55), int(n * 0.86)):
        q = np.array([math.cos(a[i]), math.sin(a[i]), 0])
        f = np.array([-math.sin(a[i]), math.cos(a[i]), 0]) * sg
        foot = c + q * 1.18 + [0, 0, z[i] - 0.95]
        limb(s, [p[i] - q * 0.05, p[i] + q * 0.12 + f * 0.35 - [0, 0, 0.45], foot + q * 0.12 + f * 0.3], [0.2, 0.15, 0.1], IVORY, 8)
        for d in (-0.5, 0, 0.5):
            g = foot + q * 0.12 + f * 0.3
            limb(s, [g, g + f * d * 0.3 + q * 0.07 - [0, 0, 0.2], g + f * d * 0.46 - q * 0.02 - [0, 0, 0.42]], [0.07, 0.055, 0.01], GOLD, 6)


def columns(s, d):
    """The giants that carry the vault: blue marble on a plinth of ivory, a crown of claws; dragons climb the four in the middle."""
    for y in BAYS[:4]:
        for sg in (-1, 1):
            x = sg * (IN - 0.35)
            box(s, x - 1.75, x + 1.75, y - 1.75, y + 1.75, 0, 0.5, ROSE, 0.05)
            box(s, x - 1.55, x + 1.55, y - 1.55, y + 1.55, 0.5, 2.1, PALE, 0.06)
            box(s, x - 1.68, x + 1.68, y - 1.68, y + 1.68, 2.1, 2.32, IVORY, 0.05)
            for zz in (0.62, 1.92):
                box(d, x - 1.57, x + 1.57, y - 1.57, y + 1.57, zz, zz + 0.06, GOLD, 0.01)
            crest(d, turned(90 if sg < 0 else -90, x - sg * 1.56, y), 0, 0, 1.3, 1.0)
            crest(d, turned(0, x, y - 1.56), 0, 0, 1.3, 1.0)
            spin(s, [(1.45, 2.32), (1.5, 2.45), (1.42, 2.6), (1.2, 2.72), (1.32, 2.86), (1.3, 3.0), (1.16, 3.1)], 26, GOLD, (x, y, 0))
            spin(s, [(1.16, 3.1), (1.14, 6.0), (1.1, 12.0), (1.04, 18.6)], 26, DEEPBLUE, (x, y, 0))
            spin(s, [(1.04, 18.6), (1.2, 18.7), (1.2, 18.85), (1.06, 18.95), (1.12, 19.5), (1.5, 20.6), (1.72, 21.0), (1.72, 21.2)], 26, GOLD, (x, y, 0))
            box(s, x - 1.7, x + 1.7, y - 1.7, y + 1.7, 21.2, 21.6, IVORY, 0.06)
            for k in range(10):
                a = (k + 0.5) * math.tau / 10
                o = np.array([math.cos(a), math.sin(a)])
                if o[0] * sg < 0.75:
                    horn(d, (x + o[0] * 1.06, y + o[1] * 1.06, 19.0), tuple(o), 1.95, 0.2, IVORY, bend=0.42)
            if y in (-13.0, -5.5):
                coil(d, y, sg)
            else:
                for zz in (7.0, 13.0):
                    spin(d, [(1.1, zz), (1.24, zz + 0.05), (1.24, zz + 0.3), (1.1, zz + 0.35)], 26, GOLD, (x, y, 0))


def court_pier(s, y):
    """Round the court no arch closes: a bundle of shafts, on it a rib of ivory that bends inward."""
    for sg in (-1, 1):
        box(s, sg * 15.5 - 0.7, sg * 15.5 + 0.7, y - 0.75, y + 0.75, 0, 1.6, PALE, 0.08)
        for dx, dy, r in ((-0.35, 0, 0.42), (0.1, -0.5, 0.3), (0.1, 0.5, 0.3)):
            spin(s, [(r, 1.6), (r * 0.9, 2.0), (r * 0.85, 29.6), (r * 1.3, 30.4)], 9, PALE, (sg * (15.5 + dx), y + dy, 0))
        box(s, sg * 15.5 - 1.0, sg * 15.5 + 1.0, y - 1.05, y + 1.05, 30.3, 31.3, PALE, 0.1)
        box(s, sg * 15.5 - 1.1, sg * 15.5 + 1.1, y - 1.15, y + 1.15, 31.3, 31.6, GOLD, 0.06)
        horn(s, (sg * 15.6, y, 31.4), (-sg, 0), 11.5, 0.95, IVORY, bend=0.42, n=9)
        banner(s, turned(-90 if sg > 0 else 90, sg * 14.55, y), 0, 14.2, 2.5, 7.4)


def shell(s, d, panes):
    long = BACK - FRONT
    # Floor: from the gate's sill to the far wall; worn slabs. In them, along the columns, a band of dark stone between lines of gold.
    sheet(s, (-15.2, -35.6, 0.05), (30.4, 0, 0), (0, 12, 0), 12, 8, FLOOR, (0, 0, 1))
    sheet(s, (-IN - DEEP, FRONT, 0.05), (2 * (IN + DEEP), 0, 0), (0, long, 0), 24, 36, FLOOR, (0, 0, 1))
    for sg in (-1, 1):
        sheet(s, (sg * (IN + DEEP), AISLE0, 0.05), (sg * (AISLE + 1 - IN - DEEP), 0, 0), (0, BACK - AISLE0, 0), 6, 30, FLOOR, (0, 0, 1))
        for x, w, col in ((11.6, 1.5, BEDSTONE), (11.35, 0.12, GOLD), (13.2, 0.12, GOLD)):
            sheet(s, (sg * x, FRONT + 1, 0.075), (sg * w, 0, 0), (0, SKY - FRONT - 1, 0), 1, 20, col, (0, 0, 1))
        # Between carpet and band a star in every bay.
        for m in MIDS[:3]:
            star(s, sg * 6.9, m, 2.5)
    sides(s, panes, nave_wall)
    sides(s, panes, aisle_wall)
    aisle_vault(s)
    vault(s)
    columns(s, d)
    # The great arch before the court: here the roof ends.
    y = 2.0
    screen(s, y - 1.3, y + 1.3, 14.2, 17.5, 25.4, STONE)
    for sg in (-1, 1):
        box(s, sg * 15.3 - 1.4, sg * 15.3 + 1.4, y - 1.8, y + 1.8, 17.0, 17.8, GOLD, 0.1)
        horn(d, (sg * 13.9, y, 18.0), (-sg, 0), 4.6, 0.62, IVORY, bend=0.5)
    for y in BAYS[4:]:
        court_pier(s, y)
    # Banners as long as a house is high hang free from the ribs, their face to whoever comes in.
    for y, z in ((-13.0, 32.4), (-5.5, 31.4)):
        for sg in (-1, 1):
            for deg, o in ((0, -0.05), (180, 0.05)):
                banner(d, turned(deg, sg * 10.4, y + o), 0, z, 3.6, 12.5)
            for e in (-1.5, 1.5):
                x = sg * 10.4 + e
                limb(d, [(x, y, z), (x, y, rise(x) - 0.5)], 0.035, IRON, 4)
    # The gate from inside.
    screen(s, FRONT - 0.6, FRONT, 10.8, 18.5, 19.3, STONE, gold=True)
    # Two of the old kings stand at the far ends of the aisles and look down them.
    for sg in (-1, 1):
        q = Soup()
        guardian(q, 0, 0)
        d.merge(q, turned(180, sg * KINGS[0], KINGS[1]))


def star(s, x, y, r):
    """Let into the floor: eight points of dark stone and gold in a ring."""
    n = 40
    for r0, r1, col in ((r - 0.16, r, GOLD), (r - 0.62, r - 0.16, BEDSTONE), (r - 0.7, r - 0.62, GOLD)):
        for i in range(n):
            a, b = i * math.tau / n, (i + 1) * math.tau / n
            quad(s, *[(x + math.cos(t) * q, y + math.sin(t) * q, 0.075) for q, t in ((r0, a), (r1, a), (r1, b), (r0, b))], col, (0, 0, 1))
    for i in range(8):
        a = i * math.tau / 8 + math.pi / 2
        far = (r - 0.78) * (1.0 if i % 2 == 0 else 0.62)
        for sd, col in ((-1, BEDSTONE), (1, GOLD if i % 2 == 0 else ROSE)):
            b = a + sd * math.pi / 8
            v = [(x, y, 0.08), (x + math.cos(a) * far, y + math.sin(a) * far, 0.08), (x + math.cos(b) * far * 0.36, y + math.sin(b) * far * 0.36, 0.08)]
            s.add(v, [[0, 1, 2]] if sd > 0 else [[0, 2, 1]], col, n=np.tile([0, 0, 1.0], (3, 1)))


def guardian(s, x, y):
    """A king of old in armour, four metres and a half, both hands on his sword, wings of stone behind his shoulders."""
    z0 = 1.5
    box(s, x - 1.1, x + 1.1, y - 1.1, y + 1.1, 0, z0 - 0.2, PALE, 0.06)
    box(s, x - 1.2, x + 1.2, y - 1.2, y + 1.2, z0 - 0.2, z0, IVORY, 0.05)
    crest(s, turned(180, x, y + 1.12), 0, 0, 0.72, 0.85, GOLD)
    at = lambda *p: (x + p[0], y - p[1], z0 + p[2])
    c = tint(PALE, 0.96)
    for e in (-1, 1):
        limb(s, [at(e * 0.3, -0.38, 0.1), at(e * 0.3, -0.2, 0.12), at(e * 0.3, 0.0, 0.3), at(e * 0.31, 0.0, 1.2), at(e * 0.27, 0.0, 1.35), at(e * 0.26, 0, 2.3)], [0.12, 0.17, 0.2, 0.22, 0.2, 0.3], c, 10)
        limb(s, [at(e * 0.72, 0, 3.72), at(e * 0.86, -0.1, 3.1), at(e * 0.8, -0.35, 2.72), at(e * 0.4, -0.6, 2.6), at(0.0, -0.66, 2.5)], [0.24, 0.2, 0.18, 0.16, 0.14], c, 10)
        spin(s, [(0.001, z0 + 4.1), (0.24, z0 + 4.02), (0.42, z0 + 3.8), (0.46, z0 + 3.55), (0.4, z0 + 3.5)], 12, c, at(e * 0.66, 0, 0)[:2] + (0,))
        for k in range(5):
            a = math.radians(12 + 17 * k)
            ln = 2.5 - 0.22 * k
            f = np.array(at(e * 0.3, 0.42 + 0.05 * k, 3.2 + 0.12 * k))
            dd, nn = np.array([e * math.sin(a), 0, math.cos(a)]), np.array([e * math.cos(a), 0, -math.sin(a)])
            limb(s, [f, f + dd * ln * 0.5 + nn * 0.22, f + dd * ln], [0.1, 0.16, 0.02], c, 7, flat=0.45, side=nn)
    limb(s, [at(0, 0, 2.1), at(0, 0, 2.5), at(0, -0.03, 3.0), at(0, -0.04, 3.55), at(0, 0, 3.85), at(0, 0, 4.0)], [0.5, 0.42, 0.52, 0.6, 0.4, 0.17], c, 14, flat=0.72, side=(1.0, 0, 0))
    # Mantle, helmet with a crown, sword.
    limb(s, [at(0, 0.36, 3.8), at(0, 0.5, 2.6), at(0, 0.6, 1.2), at(0, 0.66, 0.05)], [0.55, 0.74, 0.88, 0.98], tint(c, 0.92), 12, flat=0.2, side=(1.0, 0, 0))
    limb(s, [at(0, 0, 3.95), at(0, -0.03, 4.1), at(0, -0.03, 4.35), at(0, 0, 4.58), at(0, 0, 4.68)], [0.2, 0.27, 0.29, 0.2, 0.02], c, 12)
    spin(s, [(0.3, z0 + 4.36), (0.33, z0 + 4.38), (0.33, z0 + 4.5), (0.3, z0 + 4.52)], 14, GOLD, at(0, 0, 0)[:2] + (0,))
    for k in range(7):
        a = k * math.tau / 7
        horn(s, (x + math.cos(a) * 0.31, y + math.sin(a) * 0.31, z0 + 4.5), (math.cos(a), math.sin(a)), 0.34, 0.05, GOLD, bend=0.25)
    for a, b, w, h, col in ((0.05, 2.35, 0.09, 0.03, PALE), (2.35, 2.45, 0.42, 0.06, GOLD), (2.45, 2.95, 0.045, 0.045, GOLD)):
        box(s, x - w, x + w, y + 0.74 - h, y + 0.74 + h, z0 + a, z0 + b, col, 0.01)


def window(q, g, m, i, y, hw, foot, spring, up, nx, nz, deep=0.92):
    """Coloured glass in a wall whose face is at `y`: a rising flame of panes, red and gold in blue, a stone post in the middle."""
    p = pointed(m, hw, spring, up, 10)
    top = lambda x: float(np.interp(x, p[:, 0], p[:, 1]))
    cols = [srgb(0x9FC4F2), srgb(0xC9E0FA), srgb(0xF6D98C), srgb(0xD5455A), srgb(0x5C8BE0)]
    for a in range(nx):
        x0, x1 = m - hw + 2 * hw * a / nx, m - hw + 2 * hw * (a + 1) / nx
        for b in range(nz):
            z0 = foot + (spring + up - foot) * b / nz
            z1 = foot + (spring + up - foot) * (b + 1) / nz
            t0, t1 = top(x0), top(x1)
            if z0 >= max(t0, t1):
                continue
            u, v = abs(a - (nx - 1) / 2) / (nx / 2), b / nz
            tall_ = 0.5 + 0.16 * math.sin(i * 2.1)
            kind = 2 if v < tall_ - u * 0.42 else 3 if v < tall_ + 0.2 - u * 0.34 else 4 if (a * 3 + b * 5 + i) % 5 == 0 else (a + b + i) % 2
            quad(g, (x0 + 0.03, y + deep, min(z0 + 0.03, t0)), (x1 - 0.03, y + deep, min(z0 + 0.03, t1)), (x1 - 0.03, y + deep, min(z1 - 0.03, t1)), (x0 + 0.03, y + deep, min(z1 - 0.03, t0)), (*cols[kind], 0.0), (0, -1, 0))
    sheet(q, (m - hw, y + deep + 0.05 if deep > 0 else y + 0.01, foot), (2 * hw, 0, 0), (0, 0, spring + up - foot), 1, 1, (*srgb(0x3A3130), 0.0), (0, -1, 0))
    brick(q, np.eye(4), m - 0.12, m + 0.12, y + deep - 0.3, y + deep + 0.03, foot, spring + up * 0.4, PALE)
    for sg in (-1, 1):
        moulding(q, m + sg * hw / 2, hw / 2 - 0.12, foot, spring - 0.8, 1.5, y + deep - 0.02, 0.12, 0.2, PALE, 5)
    moulding(q, m, hw, foot, spring, up, y, 0.32, 0.22, PALE, 8)
    brick(q, np.eye(4), m - hw - 0.5, m + hw + 0.5, y - 0.4, y + max(deep, 0) + 0.03, foot - 0.4, foot, PALE)


def far_wall(s, panes):
    """Behind the dragon, which is white: marble dark as the night between piers of ivory, two tall windows, and the halo of the sun in gold with the country's crest."""
    y = BACK
    for x0 in np.arange(-IN - 1, IN + 1, 2.25):
        x1 = min(x0 + 2.25, IN + 1)
        for j in range(8):
            crown = lambda x: 31.2 + max(0.0, 9.5 - 0.8 * abs(x))
            f = lambda x, t, o=0.0: (x, y + o, crown(x) * t / 8)
            quad(s, f(x0, j), f(x1, j), f(x1, j + 1), f(x0, j + 1), MIDNIGHT, (0, -1, 0))
            if j > 5:
                quad(s, f(x0, j, 1.4), f(x1, j, 1.4), f(x1, j + 1, 1.4), f(x0, j + 1, 1.4), STONE, (0, 1, 0))
        quad(s, f(x0, 8, -0.3), f(x1, 8, -0.3), f(x1, 8, 1.6), f(x0, 8, 1.6), PALE, (0, 0, 1))
        for o, nn in ((-0.3, -1), (1.6, 1)):
            a, b = np.array(f(x0, 8, o)), np.array(f(x1, 8, o))
            quad(s, a - [0, 0, 0.7], b - [0, 0, 0.7], b, a, PALE, (0, nn, 0))
    I = np.eye(4)
    gable = lambda x: 31.2 + max(0.0, 9.5 - 0.8 * abs(x))
    for x in (-15.2, -8.9, 8.9, 15.2):
        box(s, x - 0.62, x + 0.62, y - 0.75, y + 0.1, 0, 1.9, PALE, 0.06)
        box(s, x - 0.45, x + 0.45, y - 0.55, y + 0.1, 1.9, gable(x) - 2.0, PALE, 0.06)
        for z in (1.9, 15.6, gable(x) - 2.6):
            box(s, x - 0.56, x + 0.56, y - 0.66, y + 0.1, z, z + 0.3, GOLD, 0.04)
        box(s, x - 0.75, x + 0.75, y - 0.85, y + 0.1, gable(x) - 2.0, gable(x) - 1.5, IVORY, 0.05)
    for a, b in ((-15.0, -9.0), (-8.8, 8.8), (9.0, 15.0)):
        brick(s, I, a, b, y - 0.3, y + 0.1, 12.6, 13.1, PALE)
        brick(s, I, a, b, y - 0.36, y + 0.1, 13.1, 13.28, GOLD)
    for sg in (-1, 1):
        window(s, panes, sg * 12.05, 7, y - 0.02, 1.9, 14.6, 24.6, 4.4, 6, 12, -0.03)
        moulding(s, sg * 12.05, 2.25, 14.6, 24.6, 4.6, y, 0.14, 0.34, GOLD, 9)
        # Its edge under the gable, in ivory and gold.
        for o, w, col in ((1.5, 0.45, IVORY), (2.05, 0.16, GOLD)):
            p = [(0.0, gable(0) - o), (sg * 11.9, gable(11.9) - o), (sg * 15.9, gable(15.9) - o)]
            for (ax, az), (bx, bz) in zip(p, p[1:]):
                quad(s, (ax, y - 0.32, az), (bx, y - 0.32, bz), (bx, y - 0.32, bz + w), (ax, y - 0.32, az + w), col, (0, -1, 0))
                quad(s, (ax, y - 0.32, az), (bx, y - 0.32, bz), (bx, y, bz), (ax, y, az), tint(col, 0.7), (0, 0, -1))
    # Stars of gold in the night, denser toward the sun.
    rnd = np.random.default_rng(5)
    for _ in range(170):
        x, z, k = rnd.uniform(-8.2, 8.2), rnd.uniform(14, 36), rnd.uniform(0.07, 0.2)
        if z > gable(x) - 3 or np.hypot(x, z - 24.5) < 8.4:
            continue
        v = [(x, y - 0.03, z)] + [(x + math.cos(a) * k * q, y - 0.03, z + math.sin(a) * k * q) for a, q in zip(np.arange(8) * math.tau / 8, (1, 0.3) * 4)]
        s.add(v, [[0, 1 + j, 1 + (j + 1) % 8] for j in range(8)], GOLD, n=np.tile([0, -1.0, 0], (9, 1)))
    cx, cz = 0.0, 24.5
    front = lambda r, a, o: (cx + r * math.cos(a), y - o, cz + r * math.sin(a))
    n = 48
    for r0, r1, o, col in ((0.0, 6.4, 0.25, LACQUER), (6.4, 7.5, 0.6, GOLD), (7.75, 8.0, 0.4, PALE)):
        for i in range(n):
            a, b = i * math.tau / n, (i + 1) * math.tau / n
            quad(s, front(r0 + 1e-3, a, o), front(r1, a, o), front(r1, b, o), front(r0 + 1e-3, b, o), col, (0, -1, 0))
            quad(s, front(r1, a, o), front(r1, b, o), front(r1, b, 0), front(r1, a, 0), tint(col, 0.8), (math.cos(a), 0, math.sin(a)))
    for i in range(24):
        a = (i + 0.5) * math.tau / 24
        far = 12.2 if i % 2 else 10.0
        w = 0.085
        v = np.array([front(8.3, a - w, 0.3), front(far, a, 0.12), front(8.3, a + w, 0.3), front(8.6, a, 0.62)])
        s.add(v, [[0, 1, 3], [1, 2, 3]], tint(GOLD, 1.0 if i % 2 else 0.85), n=np.tile([0, -1.0, 0], (4, 1)))
    crest(s, np.eye(4), cx, y - 0.42, cz, 9.6)
    for x, k in ((0, 7.0), (-5.2, 5.4), (5.2, 5.4), (-10.4, 4.2), (10.4, 4.2)):
        horn(s, (x, y + 0.6, 31.0 + max(0.0, 9.5 - 0.8 * abs(x))), (0, -1), k, 0.7, IVORY, bend=0.35)
    # Two wings of stone rise from the floor round the bed.
    for sg in (-1, 1):
        for k in range(6):
            horn(s, (sg * (6.2 + 1.55 * k), y - 0.7, 0.0), (sg, 0), 17.5 - 2.0 * k, 0.95 - 0.07 * k, PALE if k % 2 else IVORY, bend=0.2 + 0.03 * k, n=8)


def bed(s):
    x, y, r, h = BED
    for k in range(3):
        rr, z0, z1 = r + 1.0 - 0.5 * k, h * k / 3, h * (k + 1) / 3
        spin(s, [(rr, z0), (rr, z1 - 0.06), (rr - 0.06, z1), (rr - 0.6, z1)], 56, PALE, (x, y, 0), smooth_=False)
    n, m = 56, 9
    a = np.arange(n) * math.tau / n
    rad = np.linspace(0.02, r - 0.05, m)
    v = np.concatenate([np.stack([x + np.cos(a) * q, y + np.sin(a) * q, np.full(n, h + 0.01)], 1) for q in rad])
    s.add(v, [[i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j] for i in range(m - 1) for j in range(n)], BEDSTONE, n=np.tile([0, 0, 1.0], (len(v), 1)))
    for q0, q1 in ((r - 0.75, r - 0.5), (r - 1.5, r - 1.4)):
        for i in range(n):
            b, c = a[i], a[(i + 1) % n]
            p = lambda q, t: (x + math.cos(t) * q, y + math.sin(t) * q, h + 0.03)
            quad(s, p(q0, b), p(q1, b), p(q1, c), p(q0, c), GOLD, (0, 0, 1))


def throne(s):
    """A king's seat on three steps, made for a man: marble and chased gold, velvet, arms that end in scrolls and stand on claws, behind it two
    dragon's wings unfolding. The game sits him on it (KingBody.ts): seat 1.48 high, arms at x ±0.56 to 0.84, their tops 1.98."""
    y = 0.3
    for k in range(3):
        x1, ya, z0, z1 = 4.2 - 0.55 * k, y - 3.0 + 0.55 * k, 0.3 * k, 0.3 * (k + 1)
        box(s, -x1, x1, ya, y + 1.4, z0, z1 - 0.08, PALE, 0.02)
        box(s, -x1 - 0.05, x1 + 0.05, ya - 0.05, y + 1.4, z1 - 0.09, z1, IVORY, 0.035)
        box(s, -x1 - 0.02, x1 + 0.02, ya - 0.02, y + 1.38, z1 - 0.125, z1 - 0.09, GOLD, 0.008)
        # The carpet climbs with the steps.
        for x, w, col, up in ((-1.3, 2.6, CRIMSON, 0.012), (-1.28, 0.13, GOLD, 0.03), (1.15, 0.13, GOLD, 0.03), (-1.07, 0.04, GOLD, 0.03), (1.03, 0.04, GOLD, 0.03)):
            sheet(s, (x, ya - 0.05 - up, z0), (w, 0, 0), (0, 0, z1 - z0 + up), 4 if w > 1 else 1, 2, col, (0, -1, 0))
            sheet(s, (x, ya - 0.05 - up, z1 + up), (w, 0, 0), (0, 0.56 if k < 2 else 2.72, 0), 4 if w > 1 else 1, 2 if k < 2 else 6, col, (0, 0, 1))
    z = 0.92
    # The foot, in mouldings, and a band of dragon scales under the seat.
    for grow, z0, z1, col, bev in ((0.05, 0.0, 0.07, ROSE, 0.015), (0.02, 0.07, 0.1, GOLD, 0.01), (-0.02, 0.1, 0.36, PALE, 0.01), (0.02, 0.36, 0.385, GOLD, 0.01), (0.05, 0.385, 0.44, PALE, 0.02)):
        box(s, -0.8 - grow, 0.8 + grow, y - 0.76 - grow, y + 0.6 + grow, z + z0, z + z1, col, bev)
    for j in range(3):
        for i in range(12 + j % 2):
            cx, top = (i - (11 + j % 2) / 2) * 0.118, z + 0.36 - 0.075 * j
            if abs(cx) > 0.7:
                continue
            f, w = y - 0.74, 0.06
            v = np.array([(cx - w, f, top), (cx + w, f, top), (cx + w, f - 0.012, top - 0.06), (cx, f - 0.02, top - 0.125), (cx - w, f - 0.012, top - 0.06), (cx, f - 0.034, top - 0.04)])
            for a, b in ((0, 4), (4, 3), (3, 2), (2, 1)):
                tri = v[[a, b, 5]]
                nn = np.cross(tri[1] - tri[0], tri[2] - tri[0])
                s.add(tri, [[0, 1, 2]], GOLD if j == 1 else IVORY, n=np.tile(nn / np.linalg.norm(nn) * (-1 if nn[1] > 0 else 1), (3, 1)))
    # The seat.
    pillow(s, (0, y - 0.24, z + 0.42), (0.57, 0, 0), (0, 0.53, 0), (0, 0, 0.15), CRIMSON, 30, 30)
    limb(s, [(-0.56, y - 0.765, z + 0.455), (0.56, y - 0.765, z + 0.455)], 0.022, GOLD, 8)
    for sg in (-1, 1):
        limb(s, [(sg * 0.5, y - 0.76, z + 0.45), (sg * 0.5, y - 0.79, z + 0.4), (sg * 0.5, y - 0.79, z + 0.25)], [0.028, 0.02, 0.035], GOLD, 8)
    # The back: a pointed arch, cushioned, framed in gold and marble.
    hw, spring, rise = 0.5, 1.5, 0.52
    line = pointed(0, hw + 0.13, z + spring, rise + 0.15, 12)
    foot = z + 0.4
    for (ax, az), (bx, bz) in zip(line, line[1:]):
        for yy, nn in ((y + 0.33, -1), (y + 0.55, 1)):
            quad(s, (ax, yy, foot), (bx, yy, foot), (bx, yy, bz), (ax, yy, az), PALE, (0, nn, 0))
        d = np.array([-(bz - az), 0, bx - ax])
        quad(s, (ax, y + 0.33, az), (bx, y + 0.33, bz), (bx, y + 0.55, bz), (ax, y + 0.55, az), PALE, d / np.linalg.norm(d))
    for sg in (-1, 1):
        x = sg * (hw + 0.13)
        quad(s, (x, y + 0.33, foot), (x, y + 0.55, foot), (x, y + 0.55, z + spring), (x, y + 0.33, z + spring), PALE, (sg, 0, 0))
    inner = pointed(0, 1.0, 0.0, 1.0, 40)
    crown = lambda x: np.interp(x, inner[:, 0], inner[:, 1])
    low, mid = z + 0.56, z + spring
    # In its own measures: x in half widths, y from the seat (-1) to the line of the arch.
    arch = lambda a, b: (a, (b + 1) / 2 * (mid - low + rise * crown(a)))
    pillow(s, (0, y + 0.33, low), (hw - 0.03, 0, 0), (0, 0, 1.0), (0, -0.11, 0), CRIMSON, 44, 64, (2.5, 4.5), arch)
    path = lambda w, dz: np.concatenate([[(-w, low - 0.1)], pointed(0, w, z + spring, rise + dz, 14), [(w, low - 0.1)]])
    for w, dz, yy, r, col in ((hw + 0.0, 0.0, y + 0.29, 0.03, GOLD), (hw + 0.075, 0.08, y + 0.3, 0.05, IVORY), (hw + 0.14, 0.16, y + 0.33, 0.034, GOLD)):
        limb(s, [(a, yy, b) for a, b in path(w, dz)], r, col, 10)
    top = z + spring + rise + 0.12
    # Little claws climb the arch.
    out = pointed(0, hw + 0.15, z + spring, rise + 0.17, 6)
    for (ax, az), (bx, bz) in zip(out, out[1:]):
        cx, cz = (ax + bx) / 2, (az + bz) / 2
        if abs(cx) > 0.12:
            horn(s, (cx, y + 0.36, cz), (math.copysign(1, cx), 0), 0.2, 0.04, GOLD, bend=0.55)
    # Over the tip the sign of the house before a small sun.
    disc(s, 0, y + 0.4, top + 0.33, 0.0, 0.27, 0.05, LACQUER, 40)
    disc(s, 0, y + 0.4, top + 0.33, 0.27, 0.32, 0.09, GOLD, 40)
    for i in range(20):
        a = (i + 0.5) * math.tau / 20
        far = 0.5 if i % 2 else 0.42
        v = np.array([(math.cos(a + w) * q, y + 0.38 - o, top + 0.33 + math.sin(a + w) * q) for w, q, o in ((-0.13, 0.33, 0), (0, far, 0.01), (0.13, 0.33, 0), (0, 0.35, 0.05))])
        s.add(v, [[0, 1, 3], [1, 2, 3]], GOLD, n=np.tile([0, -1.0, 0], (4, 1)))
    crest(s, np.eye(4), 0, y + 0.32, top + 0.33, 0.46, IVORY)
    for sg in (-1, 1):
        x = sg * 0.7
        # An arm: a marble side with a sunk panel, a padded rest, a scroll before it, a claw on a ball under it.
        box(s, x - 0.075, x + 0.075, y - 0.58, y + 0.5, z + 0.42, z + 0.94, PALE, 0.02)
        for sd in (-1, 1):
            for a, b in (((y - 0.5, z + 0.5), (y + 0.24, z + 0.5)), ((y + 0.24, z + 0.5), (y + 0.24, z + 0.86)), ((y + 0.24, z + 0.86), (y - 0.5, z + 0.86)), ((y - 0.5, z + 0.86), (y - 0.5, z + 0.5))):
                limb(s, [(x + sd * 0.078, *a), (x + sd * 0.078, *b)], 0.013, GOLD, 6)
        spiral = [(y - 0.66 - 0.115 * math.sin(t) * (1 - t / 9.5), z + 0.865 + 0.115 * math.cos(t) * (1 - t / 9.5)) for t in np.linspace(0, 7.6, 30)]
        way = [(y + 0.48, z + 0.98), (y + 0.2, z + 0.985), (y - 0.2, z + 0.985), (y - 0.5, z + 0.982), *spiral]
        limb(s, [(x, *q) for q in way], [0.07, 0.07, 0.066, 0.06] + list(np.linspace(0.057, 0.022, 30)), GOLD, 12, side=(1.0, 0, 0))
        for sd in (-1, 1):
            limb(s, [(x + sd * 0.05, y - 0.66, z + 0.865), (x + sd * 0.1, y - 0.66, z + 0.865), (x + sd * 0.115, y - 0.66, z + 0.865)], [0.045, 0.04, 0.01], IVORY, 12)
        pillow(s, (x, y - 0.1, z + 1.0), (0.085, 0, 0), (0, 0.34, 0), (0, 0, 0.06), CRIMSON, 10, 22)
        leg = [(y - 0.6, z + 0.86), (y - 0.7, z + 0.7), (y - 0.7, z + 0.5), (y - 0.62, z + 0.32), (y - 0.66, z + 0.16), (y - 0.76, z + 0.1)]
        t = np.linspace(0, 1, 6)
        fine = np.linspace(0, 1, 18)
        limb(s, [(x, float(np.interp(k, t, [q[0] for q in leg])), float(np.interp(k, t, [q[1] for q in leg]))) for k in fine], np.interp(fine, [0, 0.3, 0.65, 0.85, 1], [0.045, 0.066, 0.042, 0.046, 0.055]), GOLD, 12)
        spin(s, [(0.001, z), (0.06, z + 0.015), (0.09, z + 0.06), (0.09, z + 0.09), (0.06, z + 0.135), (0.001, z + 0.15)], 14, IVORY, (x, y - 0.82, 0))
        for a in (-0.75, 0.0, 0.75):
            d = np.array([math.sin(a), -math.cos(a)])
            limb(s, [(x + d[0] * q, y - 0.76 + d[1] * q, z + h) for q, h in ((0.0, 0.13), (0.07, 0.17), (0.13, 0.14), (0.165, 0.07), (0.165, 0.005))], [0.035, 0.036, 0.03, 0.02, 0.004], GOLD, 8)
        # A wing: from the shoulder up to the wrist, five fingers, a skin of marble between them.
        shoulder, wrist = np.array([sg * 0.6, y + 0.52, z + 0.95]), np.array([sg * 0.92, y + 0.6, z + 1.72])
        q = np.linspace(0, 1, 12)[:, None]
        limb(s, shoulder * (1 - q) ** 2 + (shoulder * 0.5 + wrist * 0.5 + [sg * 0.26, 0.02, -0.12]) * 2 * q * (1 - q) + wrist * q * q, np.interp(q[:, 0], [0, 0.25, 0.7, 1], [0.1, 0.075, 0.055, 0.075]), GOLD, 12)
        limb(s, [wrist, wrist + [-sg * 0.02, -0.1, 0.12], wrist + [-sg * 0.03, -0.13, 0.3]], [0.06, 0.045, 0.006], IVORY, 10)
        fingers = []
        for turn, long, sweep in ((6, 2.05, 0.34), (27, 1.95, 0.36), (49, 1.7, 0.34), (73, 1.4, 0.3), (100, 1.08, 0.24)):
            a = math.radians(turn)
            q = np.linspace(0, 1, 15)
            bow = sweep * np.sin(q * math.pi * 0.92)
            d, side_ = np.array([sg * math.sin(a), 0, math.cos(a)]), np.array([-sg * math.cos(a), 0, math.sin(a)])
            fingers.append(wrist + d * (q * long)[:, None] - side_ * 0 + np.array([sg * 0.55, 0, 0.35]) * bow[:, None] * 0.5 + np.array([0, -0.32, 0]) * (q ** 2)[:, None])
        for f, k in zip(fingers, (1.0, 0.92, 0.85, 0.78, 0.7)):
            limb(s, f, 0.05 * k * (1 - np.linspace(0, 1, 15)) ** 0.6 + 0.008, GOLD, 9)
        for f, g in zip(fingers, fingers[1:]):
            m = 9
            grid = []
            for q in range(15):
                row = []
                for i in range(m + 1):
                    w = i / m
                    # The hem hangs in a bow between two tips.
                    at_ = q * (1 - 0.3 * math.sin(math.pi * w) * (q / 14) ** 2)
                    lo = min(13, int(at_))
                    p = lambda c: c[lo] + (c[lo + 1] - c[lo]) * (at_ - lo)
                    row.append(p(f) * (1 - w) + p(g) * w + np.array([0, 0.1 * math.sin(math.pi * w) * (q / 14) ** 0.7, 0]))
                grid.append(row)
            v = np.array(grid)
            nn = np.cross(np.gradient(v, axis=0), np.gradient(v, axis=1))
            nn /= np.maximum(np.linalg.norm(nn, axis=2, keepdims=True), 1e-9)
            nn *= -np.sign(nn[8, 4, 1])
            w = m + 1
            face = [[j * w + i, j * w + i + 1, (j + 1) * w + i + 1, (j + 1) * w + i] for j in range(14) for i in range(m)]
            for o, sd in ((-0.006, 1), (0.006, -1)):
                s.add(v.reshape(-1, 3) + [0, o, 0], face, IVORY, n=(nn * sd).reshape(-1, 3))


def dais(s, d):
    """Twelve steps on three sides up to the throne's own; the carpet climbs them."""
    n, h, run = 12, UP / 12, 0.42
    x1, y0, y1 = 6.9, -3.35, 2.4
    for k in range(n):
        o = (n - 1 - k) * run
        z0, z1 = h * k, h * (k + 1)
        for a, b, c, e, nn in (((-x1 - o, y0 - o), (x1 + o, y0 - o), 14, 0, (0, -1, 0)), ((x1 + o, y0 - o), (x1 + o, y1), 8, 0, (1, 0, 0)), ((-x1 - o, y0 - o), (-x1 - o, y1), 8, 0, (-1, 0, 0))):
            sheet(s, (*a, z0), (b[0] - a[0], b[1] - a[1], 0), (0, 0, h), c, 1, PALE, nn)
        # Each tread a frame round the next.
        i = o - run if k < n - 1 else o
        if k < n - 1:
            sheet(s, (-x1 - o, y0 - o, z1), (2 * (x1 + o), 0, 0), (0, run, 0), 18, 1, IVORY, (0, 0, 1))
            for sg in (-1, 1):
                sheet(s, (sg * (x1 + o), y0 - o, z1), (-sg * run, 0, 0), (0, y1 - y0 + o, 0), 1, 8, IVORY, (0, 0, 1))
        else:
            sheet(s, (-x1, y0, z1), (2 * x1, 0, 0), (0, y1 - y0, 0), 12, 6, IVORY, (0, 0, 1))
        if k in (0, n - 1):
            for a, b in (((-x1 - o - 0.01, y0 - o - 0.02), (x1 + o + 0.01, y0 - o - 0.02)),):
                brick(d, np.eye(4), a[0], b[0], a[1], a[1] + 0.05, z1 - 0.055, z1 + 0.004, GOLD)
        for x, w, col, up in ((-2.3, 4.6, CRIMSON, 0.012), (-2.09, 0.18, GOLD, 0.025), (1.91, 0.18, GOLD, 0.025)):
            sheet(d, (x, y0 - o - up, z0), (w, 0, 0), (0, 0, h + up), 4 if w > 1 else 1, 1, col, (0, -1, 0))
            sheet(d, (x, y0 - o - up, z1 + up), (w, 0, 0), (0, run + 0.02 if k < n - 1 else 0.7, 0), 4 if w > 1 else 1, 1, col, (0, 0, 1))
    # Its back toward the dragon's bed.
    X = x1 + (n - 1) * run
    sheet(s, (-X, y1, 0), (2 * X, 0, 0), (0, 0, 0.15), 1, 1, PALE, (0, 1, 0))
    for k in range(1, n):
        x = x1 + (n - 1 - k) * run
        sheet(s, (-x, y1, h * k), (2 * x, 0, 0), (0, 0, h), 10, 1, PALE, (0, 1, 0))
    # Two dragons of ivory lie on the cheeks of the stair and look down the hall.
    for sg in (-1, 1):
        watcher(d, sg * 8.9, -6.6, sg)


def watcher(s, x, y, sg):
    """A dragon on a block beside the stair: chest up, wings half raised, the tail round its feet."""
    box(s, x - 0.95, x + 0.95, y - 1.5, y + 1.9, 0, 1.75, PALE, 0.06)
    box(s, x - 1.05, x + 1.05, y - 1.6, y + 2.0, 1.75, 1.92, GOLD, 0.03)
    z = 1.92
    P = lambda *q: (x + q[0], y + q[1], z + q[2])
    limb(s, [P(0, 1.5, 0.35), P(0, 1.0, 0.6), P(0, 0.2, 0.82), P(0, -0.5, 1.1), P(0, -0.85, 1.6), P(-sg * 0.05, -0.8, 2.15), P(-sg * 0.1, -0.95, 2.6), P(-sg * 0.12, -1.3, 2.75)], [0.3, 0.5, 0.52, 0.5, 0.38, 0.27, 0.22, 0.2], IVORY, 13)
    h = np.array(P(-sg * 0.12, -1.3, 2.75))
    limb(s, [h + [0, 0.1, 0], h + [0, -0.2, 0.08], h + [0, -0.6, 0.0], h + [0, -0.95, -0.12], h + [0, -1.08, -0.2]], [0.22, 0.28, 0.2, 0.14, 0.04], IVORY, 11)
    limb(s, [h + [0, -0.05, -0.16], h + [0, -0.5, -0.27], h + [0, -0.88, -0.34]], [0.14, 0.1, 0.03], IVORY, 8)
    for e in (-1, 1):
        limb(s, [h + [e * 0.14, 0, 0.16], h + [e * 0.28, 0.4, 0.4], h + [e * 0.26, 0.9, 0.5], h + [e * 0.18, 1.25, 0.8]], [0.09, 0.07, 0.045, 0.006], GOLD, 8)
        limb(s, [h + [e * 0.19, -0.32, 0.12], h + [e * 0.23, -0.35, 0.12]], [0.05, 0.02], LACQUER, 8)
        limb(s, [P(e * 0.38, -0.5, 1.0), P(e * 0.5, -0.75, 0.55), P(e * 0.45, -0.95, 0.12), P(e * 0.45, -1.3, 0.08)], [0.26, 0.17, 0.13, 0.1], IVORY, 10)
        limb(s, [P(e * 0.42, 1.0, 0.6), P(e * 0.72, 0.6, 0.5), P(e * 0.62, 0.95, 0.12), P(e * 0.62, 0.35, 0.09)], [0.36, 0.3, 0.14, 0.1], IVORY, 10)
        for fx, fy in ((0.45, -1.3), (0.62, 0.35)):
            for k in (-0.1, 0, 0.1):
                limb(s, [P(e * fx + k, fy, 0.1), P(e * fx + k * 1.4, fy - 0.16, 0.12), P(e * fx + k * 1.6, fy - 0.3, 0.01)], [0.05, 0.045, 0.006], GOLD, 6)
        # Wing: arm, four fingers, skin between.
        a, w = np.array(P(e * 0.32, 0.0, 1.3)), np.array(P(e * 0.95, 0.75, 2.6))
        limb(s, [a, (a + w) / 2 + [e * 0.18, 0.1, 0], w], [0.14, 0.1, 0.07], IVORY, 9)
        tips = [np.array(P(e * q[0], q[1], q[2])) for q in ((1.15, 2.1, 3.9), (1.35, 2.6, 2.9), (1.25, 2.55, 1.9), (0.8, 1.9, 1.1))]
        t = np.linspace(0, 1, 9)
        fs = [w * (1 - t[:, None]) + q * t[:, None] + np.array([e * 0.3, 0, 0.12]) * np.sin(t * math.pi)[:, None] for q in tips]
        for f in fs:
            limb(s, f, 0.05 * (1 - t) ** 0.6 + 0.008, GOLD, 6)
        for f, g in zip(fs, fs[1:]):
            m = 5
            v = np.array([[f[r] * (1 - c / m) + g[r] * c / m - (np.array([0, 0.3, 0]) * math.sin(math.pi * c / m) * t[r] ** 2) for c in range(m + 1)] for r in range(9)])
            nn = np.cross(np.gradient(v, axis=0), np.gradient(v, axis=1))
            nn /= np.maximum(np.linalg.norm(nn, axis=2, keepdims=True), 1e-9)
            face = [[r * (m + 1) + c, r * (m + 1) + c + 1, (r + 1) * (m + 1) + c + 1, (r + 1) * (m + 1) + c] for r in range(8) for c in range(m)]
            for sd in (-1, 1):
                k = nn * sd
                # Its faces wind the way its normals point.
                way = np.dot(np.cross(v[4, 2] - v[4, 1], v[5, 2] - v[4, 1]), k[4, 1])
                s.add(v.reshape(-1, 3) + k.reshape(-1, 3) * 0.008, face if way > 0 else [q_[::-1] for q_ in face], IVORY, n=k.reshape(-1, 3))
    tail = [P(0, 1.5, 0.35), P(sg * 0.35, 1.75, 0.25), P(sg * 0.8, 1.45, 0.16), P(sg * 0.92, 0.6, 0.14), P(sg * 0.85, -0.4, 0.12), P(sg * 0.6, -1.0, 0.1)]
    t = np.linspace(0, 1, 6)
    u = np.linspace(0, 1, 22)
    limb(s, np.stack([np.interp(u, t, [q[i] for q in tail]) for i in range(3)], 1), np.interp(u, [0, 1], [0.28, 0.03]), IVORY, 9)
    for i, (yy, zz) in enumerate(((1.1, 1.05), (0.7, 1.22), (0.3, 1.34), (-0.1, 1.45), (-0.42, 1.68), (-0.5, 2.05), (-0.62, 2.42))):
        horn(s, P(0, yy, zz - 0.05), (0, 1), 0.36, 0.09, GOLD, bend=0.7)


def brazier(s, x, y, z, k=1.0):
    """A bowl on three claws."""
    for i in range(3):
        a = i * math.tau / 3 + 0.4
        o = np.array([math.cos(a), math.sin(a)])
        horn(s, (x + o[0] * 0.95 * k, y + o[1] * 0.95 * k, z), tuple(-o), 1.9 * k, 0.16 * k, IRON, bend=0.38, n=5)
    at = (x, y, z)
    spin(s, [(r * k, h * k) for r, h in ((0.02, 1.36), (0.1, 1.4), (0.12, 1.5), (0.34, 1.53), (0.58, 1.64), (0.8, 1.84), (0.93, 2.04), (0.95, 2.1), (1.0, 2.12), (1.0, 2.17), (0.96, 2.2), (0.99, 2.28), (1.07, 2.33), (1.07, 2.38), (0.98, 2.4), (0.88, 2.34), (0.7, 2.1), (0.001, 2.02))], 30, GOLD, at)
    # Embers lie in it.
    rnd = np.random.default_rng(int(abs(x * 7 + y * 3)))
    for _ in range(16):
        a, r = rnd.uniform(0, math.tau), rnd.uniform(0, 0.66) * k
        box(s, x + math.cos(a) * r - 0.13 * k, x + math.cos(a) * r + 0.13 * k, y + math.sin(a) * r - 0.1 * k, y + math.sin(a) * r + 0.1 * k, z + 2.0 * k, z + rnd.uniform(2.12, 2.24) * k, (*srgb(0x2A1C18), IRONS), 0.03)
    for i in range(12):
        a = i * math.tau / 12
        horn(s, (x + math.cos(a) * 0.72 * k, y + math.sin(a) * 0.72 * k, z + 1.74 * k), (math.cos(a), math.sin(a)), 0.42 * k, 0.07 * k, IRON, bend=0.62, n=5)
    spin(s, [(1.45 * k, 0.0), (1.45 * k, 0.1), (1.4 * k, 0.14), (1.28 * k, 0.14), (1.25 * k, 0.2), (0.0, 0.2)], 28, ROSE, at)


def crown(s, x, y, z, rings, top, k=1.0):
    """Candles in rings of gold on four chains."""
    for r, zz in rings:
        n = max(24, round(r * 16))
        for i in range(n):
            a, b = i * math.tau / n, (i + 1) * math.tau / n
            for r0, r1, z0, z1, nn in ((r, r, zz, zz + 0.4 * k, 1), (r - 0.3 * k, r - 0.3 * k, zz, zz + 0.4 * k, -1), (r - 0.3 * k, r, zz, zz, 0), (r - 0.3 * k, r, zz + 0.4 * k, zz + 0.4 * k, 0)):
                P = lambda q, t, h: (x + math.cos(t) * q, y + math.sin(t) * q, h)
                quad(s, P(r0, a, z0), P(r0, b, z0), P(r1, b, z1), P(r1, a, z1), GOLD, (math.cos(a) * nn, math.sin(a) * nn, 0) if nn else (0, 0, -1 if zz == z0 else 1))
        for i in range(round(r * 5 / k)):
            a = i * math.tau / round(r * 5 / k)
            horn(s, (x + math.cos(a) * r, y + math.sin(a) * r, zz + 0.1 * k), (math.cos(a), math.sin(a)), 0.5 * k, 0.06 * k, GOLD, bend=0.5, n=5)
        for i in range(round(r * 4 / k)):
            a = i * math.tau / round(r * 4 / k)
            cx, cy = x + math.cos(a) * (r - 0.15 * k), y + math.sin(a) * (r - 0.15 * k)
            spin(s, [(0.13 * k, zz + 0.35 * k), (0.11 * k, zz + 0.95 * k), (0.001, zz + 0.97 * k)], 6, IVORY, (cx, cy, 0))
            CANDLES.append((cx, cy, zz + 0.95 * k, 0.5 * k))
    r0, z0 = rings[0]
    for i in range(4):
        a = (i + 0.5) * math.tau / 4
        p, q = np.array([x + math.cos(a) * (r0 - 0.15), y + math.sin(a) * (r0 - 0.15), z0 + 0.3]), np.array([x + math.cos(a) * 0.5, y + math.sin(a) * 0.5, top])
        for o, nn in (((0.05, 0, 0), (0, 1, 0)), ((0, 0.05, 0), (1, 0, 0))):
            o = np.array(o) * k
            for f in (1, -1):
                quad(s, p - o, p + o, q + o, q - o, IRON, np.array(nn) * f)


def fires(d):
    for x, y, z, _, _, big in FIRES:
        if big > 1.4:
            brazier(d, x, y, z - 2.1)
    crown(d, 0, -9.25, 0, ((5.2, 24.0), (3.4, 25.9), (1.7, 27.6)), CROWN - 0.6)


def rooms(s, d, panes):
    """Beside the aisles, in the castle's yard (its walls: `annex` in caldrath_castle.py): 14 m by 11.6, a pointed barrel over oak ribs."""
    x0, x1, y0, y1 = AISLE + 2.6, 42.8, ROOM - 5.7, ROOM + 5.7
    long, wide = x1 - x0, y1 - y0
    for sg in (-1, 1):
        q, g = Soup(), Soup()
        before = len(CANDLES)
        sheet(q, (AISLE - 0.1, ROOM - 1.7, 0.055), (2.8, 0, 0), (0, 3.4, 0), 3, 3, FLOOR, (0, 0, 1))
        sheet(q, (x0, y0, 0.05), (long, 0, 0), (0, wide, 0), 14, 11, FLOOR, (0, 0, 1))
        # The way in: a short arched passage.
        p = np.concatenate([[(-1.7, 0)], pointed(0, 1.7, 3.4, 2.0, 7), [(1.7, 0)]])
        for (a, az), (b, bz) in zip(p, p[1:]):
            nn = np.array([0, bz - az, -(b - a)])
            quad(q, (AISLE + 0.9, ROOM + a, az), (AISLE + 0.9, ROOM + b, bz), (x0, ROOM + b, bz), (x0, ROOM + a, az), PALE, nn / np.linalg.norm(nn))
        t = Soup()
        wall(t, -wide / 2, wide / 2, 0, 10.6, 0, 0.4, [(0, 1.7, 0, 3.4, 2.0)], STONE, back=False, n=7)
        moulding(t, 0, 1.7, 0, 3.4, 2.0, 0, 0.4, 0.3, PALE, 7)
        q.merge(t, turned(90, x0, ROOM))
        for deg, y in ((0, y1), (180, y0)):
            t, tg = Soup(), Soup()
            wall(t, -long / 2, long / 2, 0, 5.6, 0, 0.5, [], STONE, back=False)
            brick(t, np.eye(4), -long / 2, long / 2, -0.12, 0.2, 5.3, 5.55, PALE)
            brick(t, np.eye(4), -long / 2, long / 2, -0.16, 0.2, 5.55, 5.65, GOLD)
            q.merge(t, turned(deg, (x0 + x1) / 2, y))
        # The far wall with one great window.
        t, tg = Soup(), Soup()
        wall(t, -wide / 2, wide / 2, 0, 10.6, 0, 1.0, [(0, 1.5, 4.7, 6.7, 2.6)], STONE, back=False, n=8, reveal=PALE)
        window(t, tg, 0, 5, 0, 1.5, 4.7, 6.7, 2.6, 4, 6)
        q.merge(t, turned(-90, x1, ROOM))
        g.merge(tg, turned(-90, x1, ROOM))
        p = pointed(0, wide / 2, 5.6, 4.7, 9)
        for (a, az), (b, bz) in zip(p, p[1:]):
            nn = np.array([0, bz - az, -(b - a)])
            quad(q, (x0, ROOM + a, az), (x0, ROOM + b, bz), (x1, ROOM + b, bz), (x1, ROOM + a, az), NIGHT if sg > 0 else tint(PLANK, 1.25), nn / np.linalg.norm(nn))
        for u in np.linspace(x0 + 0.5, x1 - 0.5, 5):
            t = Soup()
            moulding(t, 0, wide / 2 - 0.42, 5.3, 5.6, 4.35, 0, 0.42, 0.5, PLANK, 9)
            q.merge(t, turned(90, u - 0.25, ROOM))
        if sg > 0:
            hall_of_ten(q, x0, x1, y0, y1)
        else:
            library(q, x0, x1, y0, y1)
        crown(q, 35.5, ROOM, 0, ((1.7, 5.0),), 10.0, 0.62)
        if sg < 0:
            # Built on the right, moved to the left.
            CANDLES[before:] = [(-c[0], *c[1:]) for c in CANDLES[before:]]
            q, g = flipped(q), flipped(g)
        d.merge(q)
        panes.merge(g)


def flipped(q):
    """Mirrored to the other side, its faces turned back round."""
    t = Soup()
    v, c, n = q.verts().copy(), np.concatenate(q.c), np.concatenate(q.n).copy()
    v[:, 0] *= -1
    n[:, 0] *= -1
    t.v, t.c, t.n, t.uv, t.count = [v], [c], [n], [np.concatenate(q.uv)], len(v)
    t.f = [f[:, ::-1] for f in q.f]
    return t


def chair(s, x, y, deg, col):
    """High-backed, of dark oak, a cushion on it; it looks along -y before it is turned."""
    q = Soup()
    for a in (-0.27, 0.27):
        box(q, a - 0.035, a + 0.035, -0.28, -0.21, 0, 0.46, PLANK, 0.008)
        box(q, a - 0.04, a + 0.04, 0.22, 0.3, 0, 1.55, PLANK, 0.008)
        horn(q, (a, 0.26, 1.54), (0, 0.2), 0.16, 0.045, GOLD, bend=0.2)
        box(q, a - 0.035, a + 0.035, -0.28, 0.26, 0.68, 0.74, PLANK, 0.01)
        box(q, a - 0.03, a + 0.03, -0.27, -0.21, 0.46, 0.7, PLANK, 0.006)
    box(q, -0.31, 0.31, -0.31, 0.3, 0.42, 0.48, PLANK, 0.01)
    box(q, -0.27, 0.27, -0.28, 0.2, 0.48, 0.55, col, 0.03)
    box(q, -0.24, 0.24, 0.23, 0.28, 0.62, 1.42, col, 0.02)
    s.merge(q, turned(deg, x, y))


def hall_of_ten(s, x0, x1, y0, y1):
    """Where the ten Black Knights sit: a round table with ten places, along the walls ten suits on their stones, each under its number of scales."""
    cx = (x0 + x1) / 2
    spin(s, [(0.9, 0.05), (0.9, 0.16), (0.55, 0.24), (0.42, 0.5), (0.5, 0.68), (1.9, 0.72), (2.15, 0.76)], 32, PLANK, (cx, ROOM, 0))
    spin(s, [(2.15, 0.76), (2.18, 0.8), (2.15, 0.85), (1.7, 0.86)], 40, PLANK, (cx, ROOM, 0))
    spin(s, [(1.7, 0.86), (1.62, 0.865), (1.6, 0.86)], 40, GOLD, (cx, ROOM, 0))
    spin(s, [(1.6, 0.86), (0.001, 0.86)], 40, BLACK, (cx, ROOM, 0))
    q = Soup()
    crest(q, np.eye(4), 0, 0, 0, 1.7)
    s.merge(q, np.array([[1.0, 0, 0, cx], [0, 0, 1.0, ROOM], [0, -1.0, 0, 0.865], [0, 0, 0, 1]]))
    for i in range(10):
        a = (i + 0.5) * math.tau / 10
        chair(s, cx + math.cos(a) * 2.75, ROOM + math.sin(a) * 2.75, math.degrees(a) - 90, CRIMSON)
        # A gauntlet's place: a small plate of gold with a candle.
        spin(s, [(0.13, 0.86), (0.16, 0.89), (0.02, 0.875)], 12, GOLD, (cx + math.cos(a) * 1.9, ROOM + math.sin(a) * 1.9, 0))
    for i in range(10):
        side = -1 if i < 5 else 1
        u = x0 + 1.9 + (i % 5) * (x1 - x0 - 3.2) / 4.4
        y = y1 - 0.85 if side > 0 else y0 + 0.85
        q = Soup()
        suit(q, i)
        s.merge(q, turned(0 if side > 0 else 180, u, y))
    for o in (-3.4, 3.4):
        spin(s, [(0.42, 0.05), (0.42, 0.16), (0.14, 0.3), (0.1, 1.3), (0.2, 1.42), (0.42, 1.62), (0.46, 1.74), (0.4, 1.76), (0.2, 1.66)], 18, IRON, (41.3, ROOM + o, 0))
    # Under the window their law: a sword point down, five scales over it.
    q = Soup()
    disc(q, 0, 0, 3.0, 0.0, 1.15, 0.1, BLACK, 36)
    disc(q, 0, 0, 3.0, 1.15, 1.32, 0.18, GOLD, 36)
    crest(q, np.eye(4), 0, -0.13, 3.0, 1.75)
    s.merge(q, turned(-90, x1, ROOM))
    sheet(s, (x0 + 0.2, ROOM - 1.3, 0.07), (x1 - x0 - 1.0, 0, 0), (0, 2.6, 0), 10, 3, CRIMSON, (0, 0, 1))
    for sd in (-1, 1):
        sheet(s, (x0 + 0.2, ROOM + sd * 1.15 - 0.06, 0.085), (x1 - x0 - 1.0, 0, 0), (0, 0.12, 0), 8, 1, GOLD, (0, 0, 1))


def suit(s, i):
    """Black armour on a stand, no two alike: other horns, another blade. It looks along -y; behind it a niche of gold and enamel."""
    rnd = np.random.default_rng(100 + i)
    box(s, -0.72, 0.72, -0.6, 0.6, 0.05, 0.42, PALE, 0.04)
    box(s, -0.77, 0.77, -0.65, 0.62, 0.42, 0.5, GOLD, 0.02)
    # Its place on the wall.
    v = [(-0.85, 0.8, 0.5), (0.85, 0.8, 0.5)]
    p = pointed(0, 0.85, 2.7, 1.1, 6)
    for (a, az), (b, bz) in zip(p, p[1:]):
        quad(s, (a, 0.8, 0.5), (b, 0.8, 0.5), (b, 0.8, bz), (a, 0.8, az), LACQUER, (0, -1, 0))
    moulding(s, 0, 0.85, 0.5, 2.7, 1.1, 0.8, 0.14, 0.12, GOLD, 6)
    z = 0.5
    P = lambda x, y, h: (x, y, z + h)
    B = (*shade(srgb(0x565B6C), rnd.uniform(0.85, 1.15)), IRONS)
    T = GOLD if i % 3 == 0 else (*srgb(0x9AA0AE), IRONS) if i % 3 == 1 else (*srgb(0x8E1A22), IRONS)
    for e in (-1, 1):
        limb(s, [P(e * 0.13, -0.24, 0.05), P(e * 0.13, -0.1, 0.07), P(e * 0.13, 0.0, 0.14), P(e * 0.135, 0.0, 0.46), P(e * 0.12, -0.03, 0.52), P(e * 0.12, 0, 0.6), P(e * 0.11, 0, 0.98)], [0.05, 0.07, 0.075, 0.1, 0.09, 0.09, 0.13], B, 9)
        limb(s, [P(e * 0.12, -0.09, 0.44), P(e * 0.12, -0.13, 0.53), P(e * 0.12, -0.1, 0.62)], [0.03, 0.07, 0.02], T, 7)
        spin(s, [(0.02, z + 1.66), (0.12, z + 1.63), (0.17, z + 1.52), (0.18, z + 1.42), (0.15, z + 1.4)], 11, B, (e * 0.3, 0, 0))
        spin(s, [(0.185, z + 1.42), (0.19, z + 1.4), (0.17, z + 1.38)], 11, T, (e * 0.3, 0, 0))
        horn(s, P(e * 0.36, 0, 1.58), (e, 0.2), 0.16 + 0.18 * rnd.random(), 0.045, T, bend=0.7)
        limb(s, [P(e * 0.31, 0, 1.45), P(e * 0.36, -0.03, 1.18), P(e * 0.3, -0.18, 1.02), P(e * 0.06, -0.32, 0.98)], [0.085, 0.075, 0.07, 0.06], B, 9)
    limb(s, [P(0, 0, 0.86), P(0, 0, 1.02), P(0, -0.01, 1.2), P(0, -0.02, 1.42), P(0, 0, 1.55), P(0, 0, 1.6)], [0.2, 0.165, 0.2, 0.24, 0.17, 0.08], B, 13, flat=0.72, side=(1.0, 0, 0))
    for e, h in ((-1, 0.93), (0, 0.9), (1, 0.93)):
        limb(s, [P(e * 0.13, -0.12, h + 0.06), P(e * 0.15, -0.17, h - 0.08), P(e * 0.16, -0.17, h - 0.2)], [0.08, 0.09, 0.03], B, 7, flat=0.5, side=(1.0, 0, 0))
    quad(s, P(-0.05, -0.21, 1.3), P(0.05, -0.21, 1.3), P(0.0, -0.2, 1.16), P(0, -0.2, 1.16), T, (0, -1, 0))
    # Mantle.
    limb(s, [P(0, 0.12, 1.52), P(0, 0.2, 1.1), P(0, 0.26, 0.5), P(0, 0.3, 0.03)], [0.26, 0.33, 0.4, 0.46], (*srgb(0x5A1018), VELVET) if i % 2 else (*srgb(0x1D2540), VELVET), 12, flat=0.24, side=(1.0, 0, 0))
    # Helmet: a slit, a beak, horns of its own.
    limb(s, [P(0, 0, 1.57), P(0, -0.02, 1.64), P(0, -0.02, 1.76), P(0, 0, 1.88), P(0, 0.01, 1.92)], [0.085, 0.125, 0.135, 0.09, 0.01], B, 12)
    limb(s, [P(0, -0.1, 1.76), P(0, -0.19, 1.7), P(0, -0.12, 1.6)], [0.05, 0.035, 0.03], B, 7)
    box(s, -0.085, 0.085, -0.165, -0.12, z + 1.735, z + 1.755, T, 0.002)
    k = i % 5
    for e in (-1, 1):
        base = P(e * 0.1, 0.0, 1.8)
        if k == 0:
            horn(s, base, (e, 0.3), 0.42, 0.045, T, bend=0.5)
        elif k == 1:
            limb(s, [base, P(e * 0.24, 0.02, 1.9), P(e * 0.3, -0.1, 2.08), P(e * 0.22, -0.2, 2.2)], [0.045, 0.045, 0.03, 0.004], T, 7)
        elif k == 2:
            limb(s, [base, P(e * 0.16, 0.2, 1.9), P(e * 0.14, 0.42, 1.92)], [0.04, 0.03, 0.004], T, 7)
        elif k == 3:
            horn(s, P(e * 0.06, 0.02, 1.88), (e * 0.4, 0.6), 0.3, 0.04, T, bend=0.6)
    if k == 4:
        for q in range(5):
            horn(s, P(0, -0.08 + q * 0.055, 1.9 - 0.02 * abs(q - 1)), (0, 1), 0.2 + 0.05 * q, 0.03, T, bend=0.6)
    # The blade, its point on the stone.
    wide = (0.045, 0.06, 0.035, 0.085, 0.05)[k]
    box(s, -wide, wide, -0.35, -0.33, z + 0.02, z + 0.86, (*srgb(0xA9AEBB), IRONS), 0.004)
    box(s, -0.17 - 0.03 * k, 0.17 + 0.03 * k, -0.365, -0.315, z + 0.86, z + 0.91, T, 0.01)
    box(s, -0.02, 0.02, -0.36, -0.32, z + 0.91, z + 1.13, (*srgb(0x2A1D1A), WOOD), 0.006)
    spin(s, [(0.001, z + 1.12), (0.04, z + 1.15), (0.001, z + 1.2)], 8, T, (0, -0.34, 0))


def library(s, x0, x1, y0, y1):
    """The council's room: books to the ceiling, a long table with the country laid out on it, a hearth under the window."""
    rnd = np.random.default_rng(77)
    leather = [(*srgb(c), WOOD) for c in (0x6E2A22, 0x2F4466, 0x3E5A3C, 0x8A6A33, 0x54304E, 0x9A8058, 0x2B2B33)]
    for deg, y in ((0, y1), (180, y0)):
        n = 4
        w = (x1 - x0 - 1.4) / n
        for b in range(n):
            q = Soup()
            for e in (-1, 1):
                box(q, e * (w / 2 - 0.08) - 0.08, e * (w / 2 - 0.08) + 0.08, -0.55, 0, 0.05, 4.7, PLANK, 0.012)
            box(q, -w / 2, w / 2, -0.62, 0, 4.7, 4.92, PLANK, 0.03)
            box(q, -w / 2, w / 2, -0.66, 0, 4.92, 5.0, GOLD, 0.01)
            sheet(q, (-w / 2, -0.06, 0.05), (w, 0, 0), (0, 0, 4.7), 2, 4, tint(PLANK, 0.45), (0, -1, 0))
            for z in np.arange(0.12, 4.6, 0.64):
                box(q, -w / 2 + 0.1, w / 2 - 0.1, -0.5, -0.04, z - 0.05, z, PLANK, 0.006)
                x = -w / 2 + 0.2
                while x < w / 2 - 0.3:
                    if rnd.random() < 0.07:
                        x += rnd.uniform(0.12, 0.4)
                        continue
                    t, h = rnd.uniform(0.045, 0.11), rnd.uniform(0.32, 0.53)
                    c = tint(leather[rnd.integers(7)], rnd.uniform(0.75, 1.25))
                    o = -0.42 + rnd.uniform(-0.02, 0.05)
                    brick(q, np.eye(4), x, x + t * 0.94, o, -0.1, z, z + h, c)
                    if rnd.random() < 0.55:
                        for zz in (0.16, 0.8):
                            quad(q, (x, o - 0.004, z + h * zz), (x + t * 0.94, o - 0.004, z + h * zz), (x + t * 0.94, o - 0.004, z + h * zz + 0.022), (x, o - 0.004, z + h * zz + 0.022), GOLD, (0, -1, 0))
                    x += t
            s.merge(q, turned(deg, x0 + 0.5 + (b + 0.5) * w if deg == 0 else x0 + 0.5 + (b + 0.5) * w, y))
    # A ladder against them.
    for e in (-0.22, 0.22):
        limb(s, [(x0 + 4.2 + e, y1 - 1.45, 0.05), (x0 + 4.2 + e, y1 - 0.62, 4.6)], 0.035, PLANK, 6)
    for k in range(11):
        t = (k + 0.6) / 11.5
        limb(s, [(x0 + 3.98, y1 - 1.45 + 0.83 * t, 0.05 + 4.55 * t), (x0 + 4.42, y1 - 1.45 + 0.83 * t, 0.05 + 4.55 * t)], 0.022, PLANK, 5)
    # The table: on it the land in relief, its rivers and its one white city.
    cx = (x0 + x1) / 2 - 0.4
    for a in (-2.1, 2.1):
        for b in (-0.75, 0.75):
            spin(s, [(0.11, 0.05), (0.13, 0.12), (0.07, 0.2), (0.12, 0.45), (0.08, 0.7), (0.13, 0.8)], 10, PLANK, (cx + a, ROOM + b, 0))
    box(s, cx - 2.5, cx + 2.5, ROOM - 1.1, ROOM + 1.1, 0.8, 0.92, PLANK, 0.02)
    n, m = 34, 16
    X, Y = np.meshgrid(np.linspace(-2.2, 2.2, n), np.linspace(-0.9, 0.9, m))
    hill = 0.02 + 0.14 * np.exp(-(((X + 1.5) / 0.5) ** 2 + ((Y - 0.4) / 0.5) ** 2)) + 0.18 * np.exp(-(((X - 1.7) / 0.35) ** 2 + ((Y + 0.1) / 0.8) ** 2)) + 0.03 * np.sin(X * 5 + Y * 3) * np.cos(Y * 6)
    hill = np.maximum(hill, 0.0) + 0.1 * np.exp(-((X / 0.35) ** 2 + ((Y + 0.05) / 0.35) ** 2))
    river = np.abs(Y - 0.35 * np.sin(X * 1.6) - 0.25) < 0.08
    c = np.where(river[..., None], np.array(srgb(0x4C7FB8)), np.where((hill > 0.12)[..., None], np.array(srgb(0xB8AE94)), np.array(srgb(0x6F8A4B))))
    v = np.stack([X + cx, Y + ROOM, 0.925 + hill], -1)
    nn = np.cross(np.gradient(v, axis=1), np.gradient(v, axis=0))
    nn /= np.linalg.norm(nn, axis=2, keepdims=True)
    s.add(v.reshape(-1, 3), [[j * n + i, j * n + i + 1, (j + 1) * n + i + 1, (j + 1) * n + i] for j in range(m - 1) for i in range(n - 1)], np.concatenate([c.reshape(-1, 3), np.full((n * m, 1), ENAMEL)], 1), n=nn.reshape(-1, 3))
    for r, h in ((0.05, 0.2), (0.025, 0.32)):
        spin(s, [(r, 1.0), (r, 1.0 + h), (0.001, 1.08 + h)], 8, IVORY, (cx + r * 2 - 0.1, ROOM - 0.05, 0))
    for i in range(12):
        a = i * math.tau / 12
        spin(s, [(0.014, 0.98), (0.014, 1.1), (0.001, 1.14)], 5, GOLD, (cx + math.cos(a) * 0.27, ROOM - 0.05 + math.sin(a) * 0.27, 0))
    for i, (u, v_) in enumerate(((-1.2, -0.5), (0.8, 0.5), (1.1, -0.55), (-0.6, 0.62))):
        limb(s, [(cx + u, ROOM + v_, 0.95), (cx + u, ROOM + v_, 1.2)], 0.008, IRON, 4)
        quad(s, (cx + u, ROOM + v_, 1.2), (cx + u, ROOM + v_, 1.12), (cx + u + 0.12, ROOM + v_, 1.14), (cx + u + 0.12, ROOM + v_, 1.18), (CRIMSON, NIGHT)[i % 2], (0, -1, 0))
        quad(s, (cx + u, ROOM + v_ + 0.002, 1.2), (cx + u, ROOM + v_ + 0.002, 1.12), (cx + u + 0.12, ROOM + v_ + 0.002, 1.14), (cx + u + 0.12, ROOM + v_ + 0.002, 1.18), (CRIMSON, NIGHT)[i % 2], (0, 1, 0))
    for a in (-1.6, 0.0, 1.6):
        for sd in (-1, 1):
            chair(s, cx + a, ROOM + sd * 1.65, 0 if sd > 0 else 180, NIGHT[:3] + (VELVET,))
    # The hearth: a mantel on two claws, over it a dragon's head.
    q = Soup()
    wall(q, -1.9, 1.9, 0.05, 3.4, -0.9, 0, [(0, 1.15, 0.05, 1.3, 0.9)], PALE, back=False, n=7, reveal=tint(PALE, 0.5))
    quad(q, (-1.2, -0.06, 0.05), (1.2, -0.06, 0.05), (1.2, -0.06, 2.3), (-1.2, -0.06, 2.3), (*srgb(0x2A211E), IRONS), (0, -1, 0))
    moulding(q, 0, 1.15, 0.05, 1.3, 0.9, -0.9, 0.16, 0.1, GOLD, 7)
    box(q, -2.1, 2.1, -1.15, 0, 3.4, 3.62, IVORY, 0.04)
    box(q, -2.0, 2.0, -1.05, 0, 3.3, 3.4, GOLD, 0.01)
    for e in (-1, 1):
        limb(q, [(e * 1.6, -0.95, 0.1), (e * 1.62, -1.1, 0.5), (e * 1.6, -0.98, 1.6), (e * 1.62, -1.02, 2.8), (e * 1.6, -1.05, 3.3)], [0.2, 0.15, 0.11, 0.15, 0.2], IVORY, 11)
    crest(q, np.eye(4), 0, -0.92, 2.78, 0.95)
    for k, (a, b) in enumerate(((-0.55, 0.2), (0.5, 0.12), (0.0, 0.34))):
        limb(q, [(a - 0.5, -0.45 + 0.1 * k, 0.16 + b * 0.5), (a + 0.5, -0.5 + 0.06 * k, 0.2 + b * 0.4)], 0.1, (*srgb(0x3A2419), WOOD), 8)
    s.merge(q, turned(-90, x1, ROOM))
    # A globe of the sky, a reading desk.
    gx, gy = x0 + 1.5, y0 + 1.7
    spin(s, [(0.35, 0.05), (0.3, 0.12), (0.06, 0.2), (0.05, 0.6)], 14, PLANK, (gx, gy, 0))
    spin(s, [(0.48 * math.cos(a), 1.12 + 0.48 * math.sin(a)) for a in np.linspace(-math.pi / 2, math.pi / 2, 13)], 24, NIGHT, (gx, gy, 0))
    limb(s, [(gx + 0.56 * math.cos(a), gy, 1.12 + 0.56 * math.sin(a)) for a in np.linspace(-2.2, 1.6, 20)], 0.02, GOLD, 6, side=(0, 1.0, 0))
    spin(s, [(0.6, 1.1), (0.64, 1.1), (0.64, 1.14), (0.6, 1.14), (0.6, 1.1)], 28, GOLD, (gx, gy, 0))
    sheet(s, (x0 + 1.0, ROOM - 2.6, 0.07), (x1 - x0 - 3.2, 0, 0), (0, 5.2, 0), 9, 5, (*srgb(0x2C3F6E), VELVET), (0, 0, 1))
    for sd in (-1, 1):
        sheet(s, (x0 + 1.0, ROOM + sd * 2.42 - 0.07, 0.082), (x1 - x0 - 3.2, 0, 0), (0, 0.14, 0), 8, 1, GOLD, (0, 0, 1))


def leaf():
    """The left leaf of the gate, of oak for a dragon, its hinge at 0; the right one is its mirror."""
    hw, spring, up = 10.8, 18.5, 19.3
    line = pointed(0, hw, spring, up, 24)
    tall = lambda x: float(np.interp(x, line[:25, 0], line[:25, 1])) - 0.25
    q = Soup()
    n = 12
    for i in range(n):
        a, b = -hw + 0.1 + (hw - 0.1) * i / n, -hw + 0.1 + (hw - 0.1) * (i + 1) / n
        c = (*shade(OAK, (0.92, 1.08, 1.0)[i % 3]), WOOD)
        for y, nn in ((-0.3, -1), (0.3, 1)):
            cuts = [0.12, 8, 16]
            for z0, z1 in zip(cuts, cuts[1:] + [None]):
                za, zb = (z1, z1) if z1 else (tall(a), tall(b))
                quad(q, (a + 0.03, y, z0), (b - 0.03, y, z0), (b - 0.03, y, zb), (a + 0.03, y, za), c, (0, nn, 0))
            quad(q, (a - 0.16, y * 0.92, 0.12), (a + 0.16, y * 0.92, 0.12), (a + 0.16, y * 0.92, tall(a) - 0.1), (a - 0.16, y * 0.92, tall(a - 0.16) - 0.1), (*shade(OAK, 0.35), WOOD), (0, nn, 0))
        quad(q, (a, -0.3, tall(a)), (b, -0.3, tall(b)), (b, 0.3, tall(b)), (a, 0.3, tall(a)), IRON, (0, 0, 1))
    quad(q, (0, -0.3, 0.12), (0, 0.3, 0.12), (0, 0.3, tall(0)), (0, -0.3, tall(0)), GOLD, (1, 0, 0))
    # Shut, the seam is covered: a strip of gold on the left leaf alone would show double on both, so each carries its half.
    for y in (-0.36, 0.36):
        brick(q, np.eye(4), -0.22, 0.0, min(y, y * 0.7), max(y, y * 0.7), 0.12, tall(0) - 0.5, GOLD)
    for y in (-0.38, 0.38):
        for z in (3.6, 10.5, 17.5, 24.5):
            x0 = float(np.interp(z + 0.7, line[:25, 1], line[:25, 0])) + 0.15 if z > spring - 1 else -hw + 0.1
            brick(q, np.eye(4), x0, -0.1, min(y, y * 0.7), max(y, y * 0.7), z, z + 0.7, GOLD)
            for x in np.arange(-0.9, x0 + 0.4, -1.8):
                horn(q, (x, y, z + 0.3), (0, 1 if y > 0 else -1), 0.5, 0.2, IVORY, bend=1.5, n=3)
    carving(q, tall)
    # Daylight from the landing on one face, the hall's fires on the other.
    s = Soup()
    s.merge(finer(q, 1.5, 2.5), turned(0, hw - 0.1, 0))
    p, nn = s.verts().astype(float), np.concatenate(s.n).astype(float)
    c = np.concatenate(s.c).astype(float)
    out = np.clip(-nn[:, 1:2], 0, 1)
    k = 0.52 + 0.2 * np.exp(-p[:, 2:3] / 14)
    c[:, :3] = np.clip(c[:, :3] * (out * np.array([0.92, 0.95, 1.02]) * k * 1.25 + (1 - out) * np.array([1.08, 0.86, 0.66]) * k), 0, 1)
    s.c = np.split(c.astype(np.float32), np.cumsum([len(x) for x in s.c])[:-1])
    put("cd-royal-leaf", s)


def carving(q, tall):
    """What is carved on a leaf, the same on both faces: mouldings, an arcade, the crest in enamel, a rising sun, tracery in the tip."""
    dark, warm = (*shade(OAK, 0.62), WOOD), (*shade(OAK, 1.28), WOOD)
    for deg in (0, 180):
        t = Soup()
        m = -1 if deg else 1
        y = -0.3
        bar = lambda x0, x1, z0, z1, out, col: brick(t, np.eye(4), *sorted((m * x0, m * x1)), y - out, y, z0, z1, col)
        fields = ((0.4, 3.4), (4.5, 10.3), (11.4, 17.3), (18.4, 24.3), (25.4, None))
        for z0, z1 in fields:
            # A sunk field in a raised frame, a gold line inside it.
            left = (lambda z: -9.9) if (z1 or 99) < 18.4 else (lambda z: max(-9.9, float(np.interp(z, EDGE[1], EDGE[0])) + 0.85))
            if z1:
                a, b = max(left(z0), left(z1)), -0.75
                quad(t, *[(m * x, y - 0.02, z) for x, z in ((a, z0), (b, z0), (b, z1), (a, z1))], dark, (0, -1, 0))
                for o, w, out, col in ((0.0, 0.3, 0.16, warm), (0.42, 0.09, 0.1, GOLD)):
                    for x0, x1, za, zb in ((a + o, b - o, z0 + o, z0 + o + w), (a + o, b - o, z1 - o - w, z1 - o), (a + o, a + o + w, z0 + o, z1 - o), (b - o - w, b - o, z0 + o, z1 - o)):
                        bar(x0, x1, za, zb, out, col)
        # Low down an arcade of ivory, where people walk past it.
        for i in range(6):
            cx = -9.1 + (i + 0.5) * 1.262
            moulding(t, m * cx, 0.4, 0.95, 1.9, 0.75, y - 0.02, 0.1, 0.12, PALE, 5)
        # Over it two wings unfold from the ring one pulls at.
        cx, cz = -5.32, 5.6
        for sg in (-1, 1):
            for k in range(6):
                a = math.radians(6 + 15 * k)
                ln = 3.95 - 0.2 * k if k < 4 else 4.0
                d, n = np.array([sg * math.cos(a), 0, math.sin(a)]), np.array([-sg * math.sin(a), 0, math.cos(a)])
                foot = np.array([cx + sg * 0.5, y - 0.08 - 0.03 * k, cz + 0.1 * k])
                v = np.array([foot, foot + d * ln * 0.6 - n * 0.34, foot + d * ln, foot + d * ln * 0.6 + n * 0.26]) * np.array([m, 1, 1])
                t.add(v, [[0, 1, 2], [0, 2, 3]], tint(GOLD if k % 2 else PALE, 0.95), n=np.tile([0, -1.0, 0], (4, 1)))
        disc(t, m * cx, y, cz, 0.0, 0.62, 0.42, GOLD, 14)
        disc(t, m * cx, y - 0.3, cz - 0.75, 0.62, 0.8, 0.2, IRON, 20)
        # The country's sign, white on red enamel, in a ring of gold.
        cz = 14.35
        disc(t, m * cx, y, cz, 0.0, 2.3, 0.12, LACQUER, 40)
        disc(t, m * cx, y, cz, 2.3, 2.58, 0.24, GOLD, 40)
        for i in range(16):
            a = (i + 0.5) * math.tau / 16
            far = 3.5 if abs(math.cos(a)) > 0.8 else 2.72
            v = np.array([(m * (cx + math.cos(a + w) * r), y - 0.1, cz + math.sin(a + w) * r) for w, r in ((-0.09, 2.62), (0, far), (0.09, 2.62))])
            t.add(v, [[0, 1, 2]], GOLD, n=np.tile([0, -1.0, 0], (3, 1)))
        crest(t, np.eye(4), m * cx, y - 0.17, cz, 3.5)
        # The sun coming up, as over the throne.
        cx, cz = -4.75, 19.1
        for i in range(9):
            a = math.pi * (i + 0.5) / 9
            far = 4.1 - (0.7 if i % 2 else 0)
            v = np.array([(m * (cx + math.cos(a + w) * r), y - 0.1, cz + math.sin(a + w) * r) for w, r in ((-0.1, 1.75), (0, far), (0.1, 1.75))])
            t.add(v, [[0, 1, 2]], tint(GOLD, 0.9 if i % 2 else 1.0), n=np.tile([0, -1.0, 0], (3, 1)))
        disc(t, m * cx, y, cz, 0.0, 1.2, 0.1, LACQUER, 24, math.pi)
        disc(t, m * cx, y, cz, 1.2, 1.5, 0.2, GOLD, 16, math.pi)
        # In the tip slim shafts run up into the arch.
        for x in (-1.0, -2.2, -3.4, -4.6, -5.8):
            up = tall(x) - 0.75
            if up > 26.4:
                bar(x - 0.09, x + 0.09, 25.5, up, 0.12, PALE if round(x * 5) % 2 else GOLD)
        # Knuckles of the hinges, and spearheads where the straps end.
        for z in (3.95, 10.85, 17.85):
            spin(t, [(0.001, z - 0.95), (0.42, z - 0.8), (0.42, z - 0.28), (0.34, z - 0.24), (0.34, z + 0.24), (0.42, z + 0.28), (0.42, z + 0.8), (0.001, z + 0.95)], 10, GOLD, (m * -10.55, y - 0.18, 0))
            for x in np.arange(-9.6, -0.4, 1.8):
                disc(t, m * x, y - 0.08, z, 0.0, 0.14, 0.08, PALE, 6)
        q.merge(t, turned(deg))


# The leaf's outer edge: the arch's own line, as x over height.
EDGE = (lambda p: (p[:25, 0], p[:25, 1]))(pointed(0, 10.8, 18.5, 19.3, 24))


def disc(s, x, y, z, r0, r1, out, col, n=24, span=math.tau):
    """A round plate or ring lying on a wall that faces -y, `out` thick."""
    a = np.linspace(0, span, n + 1)
    p = lambda r, t, o: (x + r * math.cos(t), y - o, z + r * math.sin(t))
    for b, c in zip(a, a[1:]):
        quad(s, p(r0 + 1e-3, b, out), p(r1, b, out), p(r1, c, out), p(r0 + 1e-3, c, out), col, (0, -1, 0))
        quad(s, p(r1, b, 0), p(r1, c, 0), p(r1, c, out), p(r1, b, out), tint(col, 0.8), (math.cos((b + c) / 2), 0, math.sin((b + c) / 2)))
        if r0 > 0.05:
            quad(s, p(r0, b, 0), p(r0, c, 0), p(r0, c, out), p(r0, b, out), tint(col, 0.75), (-math.cos((b + c) / 2), 0, -math.sin((b + c) / 2)))


def carpet(s):
    y0, y1 = -27.0, -7.98
    sheet(s, (-2.3, y0, 0.085), (4.6, 0, 0), (0, y1 - y0, 0), 4, 20, CRIMSON, (0, 0, 1))
    for sg in (-1, 1):
        sheet(s, (sg * 2.0 - 0.09, y0, 0.1), (0.18, 0, 0), (0, y1 - y0, 0), 1, 16, GOLD, (0, 0, 1))
        for i in range(11):
            y = y0 + 1 + i * 1.72
            v = [(sg * 1.55 + dx, y + dy, 0.1) for dx, dy in ((0.16, 0), (0, 0.34), (-0.16, 0), (0, -0.34))]
            quad(s, *v, GOLD, (0, 0, 1))
    sheet(s, (-2.3, y0 - 0.12, 0.09), (4.6, 0, 0), (0, 0.22, 0), 1, 1, GOLD, (0, 0, 1))


def finer(s, near=1.5, high=2.8):
    """Broad quads cut into pieces of about `near` metres, high over the floor `high`: the light is kept at the corners."""
    v, c, n = s.verts().astype(float), np.concatenate(s.c).astype(float), np.concatenate(s.n).astype(float)
    t = Soup()
    for f in s.f:
        if f.shape[1] != 4:
            t.add(v[f].reshape(-1, 3), np.arange(f.size).reshape(f.shape), c[f].reshape(-1, 4), n=n[f].reshape(-1, 3))
            continue
        q = v[f]
        step = np.where(q[:, :, 2].min(1) > 13, high, near)
        far = lambda a, b: np.linalg.norm(q[:, a] - q[:, b], axis=1)
        nu = np.clip(np.ceil(np.maximum(far(0, 1), far(3, 2)) / step), 1, 40).astype(int)
        nv = np.clip(np.ceil(np.maximum(far(0, 3), far(1, 2)) / step), 1, 40).astype(int)
        for a, b in {(int(x), int(y)) for x, y in zip(nu, nv)}:
            g = f[(nu == a) & (nv == b)]
            i, j = np.meshgrid(np.linspace(0, 1, a + 1), np.linspace(0, 1, b + 1))
            w = np.stack([(1 - i) * (1 - j), i * (1 - j), i * j, (1 - i) * j], -1).reshape(-1, 4)
            face = np.array([[y * (a + 1) + x, y * (a + 1) + x + 1, (y + 1) * (a + 1) + x + 1, (y + 1) * (a + 1) + x] for y in range(b) for x in range(a)])
            m = len(w)
            put_ = lambda k: np.einsum("pk,fkd->fpd", w, k[g]).reshape(-1, k.shape[1])
            t.add(put_(v), (face[None] + np.arange(len(g))[:, None, None] * m).reshape(-1, 4), put_(c), n=put_(n))
    return t


def shadows(s):
    """At every corner: how open it lies (rays over its half of the sky, 5 m), and which of the fires it sees."""
    v, n = s.verts().astype(float), np.concatenate(s.n).astype(float)
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    tree = BVHTree.FromPolygons([tuple(p) for p in v], [tuple(f) for g in s.f for f in g.tolist()])
    key, back = np.unique(np.round(np.concatenate([v * 50, n * 6], 1)).astype(np.int64), axis=0, return_inverse=True)
    back = back.ravel()
    first = np.zeros(len(key), int)
    first[back] = np.arange(len(v))
    rays = 20
    k = np.arange(rays) + 0.5
    r, a = np.sqrt(k / rays), k * 2.3999632
    local = np.stack([r * np.cos(a), r * np.sin(a), np.sqrt(1 - r * r)], 1)
    open_, sees = np.zeros(len(key)), np.zeros((len(key), len(FIRES)))
    lamps = np.array([f[:3] for f in FIRES], float) + [0, 0, 0.9]
    cast = tree.ray_cast
    for i, o in enumerate(first):
        m = n[o]
        u = np.cross(m, (0.0, 0.0, 1.0) if abs(m[2]) < 0.9 else (1.0, 0.0, 0.0))
        u /= np.linalg.norm(u)
        d = local @ np.array([u, np.cross(m, u), m])
        at = tuple(v[o] + m * 0.02)
        got = 0.0
        for q in d.tolist():
            hit = cast(at, q, 5.0)[3]
            got += 1.0 if hit is None else (hit / 5.0) ** 0.6
        open_[i] = got / rays
        for j, l in enumerate(lamps):
            w = l - v[o]
            ln = math.sqrt(w @ w)
            if w @ m > 0 and ln < 34 and cast(at, tuple(w / ln), ln - 1.3)[3] is None:
                sees[i, j] = 1.0
    return open_[back], sees[back]


def light(s):
    """What the fires, the gate and the windows give, multiplied into the colours."""
    p, n = s.verts().astype(float), np.concatenate(s.n).astype(float)
    clear, sees = shadows(s)
    kind = np.concatenate(s.c)[:, 3]
    clear = np.where(np.abs(kind - ENAMEL) < 0.01, np.maximum(clear, 0.72), clear)
    hush = (0.26 + 0.08 * n[:, 2]) * (1 - 0.3 * np.clip((p[:, 2] - 24) / 26, 0, 1))
    got = hush[:, None] * np.array([0.82, 0.88, 1.08])
    for i, (x, y, z, k, far, _) in enumerate(FIRES):
        d = np.array([x, y, z + 0.9]) - p
        ln = np.linalg.norm(d, axis=1)
        face = np.clip((n * d).sum(1) / np.maximum(ln, 1e-3), 0, 1) * 0.85 * sees[:, i] + 0.12 * np.exp(-ln / 14)
        got += (k * face / (1 + (ln / far) ** 2.4))[:, None] * np.array([1.0, 0.7, 0.4]) * 0.72
    beside = np.abs(p[:, 0])
    nave = np.clip((IN + 2 - beside) / 3, 0, 1)
    gate = np.exp(-np.clip(p[:, 1] + 30, 0, None) / 8.0) * np.exp(-np.clip(beside - 9, 0, None) / 4)
    got += gate[:, None] * np.array([0.75, 0.8, 0.88]) * 0.45
    # Daylight from the high windows lies on the opposite wall, on the vault over them and in the depth of the nave.
    got += (nave * (0.24 * np.exp(-((p[:, 2] - 22) / 11) ** 2) + 0.05))[:, None] * np.array([0.9, 0.95, 1.05])
    # Between columns and aisles the light changes: that is what makes them deep.
    hidden = np.clip((beside - IN - 0.6) / 2, 0, 1) * (beside < AISLE + 1.2)
    got *= (1 - 0.2 * hidden)[:, None]
    window_ = np.exp(-((p[:, 2] - 7) / 5) ** 2) * hidden
    got += (0.16 * window_)[:, None] * np.array([0.85, 0.95, 1.1])
    # In the court the sky itself lights the stone, and it falls through the great arch onto the throne's back.
    sky = np.clip((p[:, 1] - SKY + 1) / 5, 0, 1) * nave
    got = got * (1 - sky[:, None] * 0.25) + sky[:, None] * np.array([0.42, 0.43, 0.46])
    spill = np.exp(-np.clip(SKY - p[:, 1], 0, None) / 6.0) * (1 - np.clip((p[:, 1] - SKY + 1) / 5, 0, 1)) * nave * np.clip(0.55 + 0.45 * n[:, 1] + 0.3 * n[:, 2], 0, 1)
    got += (0.3 * spill)[:, None] * np.array([0.85, 0.94, 1.1])
    # Corners and hollows are dark, and the dark is warm.
    clear = 0.2 + 0.8 * np.clip(clear, 0, 1)
    got = got * clear[:, None] ** np.array([1.35, 1.55, 1.7])
    c = np.concatenate(s.c).astype(float)
    # A coat of arms lies close behind its beast: that is no hollow.
    c[:, :3] = np.clip(c[:, :3] * got, 0, 1)
    s.c = np.split(c.astype(np.float32), np.cumsum([len(q) for q in s.c])[:-1])


def shafts():
    """Beams from the high windows of one side, and the bright patch each lays on the floor. Colour is how much light: black is none."""
    s = Soup()
    black = np.array([0, 0, 0, 1.0])
    for i, m in enumerate(MIDS[:3]):
        k = (0.8, 1.0, 0.9)[i]
        for o in (-1.15, 0.0, 1.15):
            a0, a1 = np.array([15.4, m + o, 21.0]), np.array([15.4, m + o, 27.0])
            b0, b1 = np.array([1.5, m + o + 1.8, 0.15]), np.array([-6.0, m + o + 2.6, 0.15])
            for t0, t1 in zip(np.linspace(0, 1, 9), np.linspace(0, 1, 9)[1:]):
                v, c = [], []
                for t, (p, q) in ((t0, (a0, b0)), (t0, (a1, b1)), (t1, (a1, b1)), (t1, (a0, b0))):
                    v.append(p + (q - p) * t)
                    c.append((*(np.array([1.0, 0.88, 0.66]) * 0.13 * k * (1 - t) ** 0.6), 1.0))
                # Soft at both rims: a middle line carries the light.
                e = [(v[0] + v[1]) / 2, (v[3] + v[2]) / 2]
                ce = [np.array(c[0]), np.array(c[2])]
                s.add([v[0], e[0], e[1], v[3]], [[0, 1, 2, 3]], np.array([black, ce[0], ce[1], black]), n=np.tile([0, 1.0, 0], (4, 1)))
                s.add([e[0], v[1], v[2], e[1]], [[0, 1, 2, 3]], np.array([ce[0], black, black, ce[1]]), n=np.tile([0, 1.0, 0], (4, 1)))
        n = 18
        if m > -8:
            continue
        c0 = np.array([-2.2, m + 2.2, 0.13])
        a = np.arange(n) * math.tau / n
        rim = np.stack([np.cos(a) * 5.0, np.sin(a) * 1.9, np.zeros(n)], 1) + c0
        s.add(np.concatenate([[c0], rim]), [[0, 1 + j, 1 + (j + 1) % n] for j in range(n)], np.concatenate([[(0.45 * k, 0.36 * k, 0.23 * k, 1)], np.tile([0, 0, 0, 1.0], (n, 1))]), n=np.tile([0, 0, 1.0], (n + 1, 1)))
    put("cd-royal-shaft", s)


def flames():
    """A triangle for each flame: its foot, its tip, a point beside its foot, half as far as it is wide. Read by `flamesAt` in fires.ts."""
    s = Soup()
    for x, y, z, big, wide in [(x, y, z, big, 0.42) for x, y, z, _, _, big in FIRES if big] + [(*c, 0.2) for c in CANDLES]:
        s.add([(x, y, z), (x, y, z + big), (x + big * wide, y, z)], [[0, 1, 2]], (1, 1, 1, 1), n=np.tile([0, -1.0, 0], (3, 1)))
    put("cd-royal-fire", s)


def lid():
    """What keeps the sun out where a roof is: plain sheets between the inside and the castle's own stones, never seen, only casting shade."""
    s = Soup()
    c = (1, 1, 1, 1)
    flat = lambda *p: quad(s, *p, c)
    top, y0, y1 = 17.4, -35.0, SKY - 0.3
    for sg in (-1, 1):
        flat((sg * top, y0, 28.6), (sg * top, y1, 28.6), (0, y1, 48.4), (0, y0, 48.4))
        flat((sg * top, y0, 19.0), (sg * top, y1, 19.0), (sg * top, y1, 28.7), (sg * top, y0, 28.7))
        flat((sg * top, y0, -1), (sg * top, AISLE0, -1), (sg * top, AISLE0, 19.1), (sg * top, y0, 19.1))
        # The arcade, its arches open.
        q = Soup()
        to = lambda y: y if sg < 0 else -y
        e0, e1 = sorted((to(AISLE0), to(BACK)))
        wall(q, e0, e1, 0, 19.1, IN + 1.2, IN + 1.3, [(to(m), 2.45, 0, 9.4, 4.6) for m in MIDS[:-1]], c, back=False, n=5)
        s.merge(q, turned(90 if sg < 0 else -90, 0, 0))
        out, a0, a1 = AISLE + 1.5, AISLE0 - 0.9, BACK + 1.1
        flat((sg * out, a0, 14.9), (sg * out, a1, 14.9), (sg * (top + 0.9), a1, 19.3), (sg * (top + 0.9), a0, 19.3))
        for a, b in ((a0, ROOM - 2.2), (ROOM + 2.2, a1)):
            flat((sg * out, a, -1), (sg * out, b, -1), (sg * out, b, 15), (sg * out, a, 15))
        flat((sg * out, ROOM - 2.3, 5.8), (sg * out, ROOM + 2.3, 5.8), (sg * out, ROOM + 2.3, 15), (sg * out, ROOM - 2.3, 15))
        for y in (a0, a1):
            flat((sg * top, y, -1), (sg * out, y, -1), (sg * out, y, 15), (sg * top, y, 19.4))
        # The room.
        far, half = 43.15, 6.05
        for k in (-1, 1):
            flat((sg * out, ROOM + k * half, -1), (sg * far, ROOM + k * half, -1), (sg * far, ROOM + k * half, 7.1), (sg * out, ROOM + k * half, 7.1))
            flat((sg * out, ROOM + k * (half + 0.3), 7.0), (sg * far, ROOM + k * (half + 0.3), 7.0), (sg * far, ROOM, 11.8), (sg * out, ROOM, 11.8))
        flat((sg * far, ROOM - half, -1), (sg * far, ROOM + half, -1), (sg * far, ROOM + half, 7.1), (sg * far, ROOM - half, 7.1))
        s.add([(sg * far, ROOM - half, 7), (sg * far, ROOM + half, 7), (sg * far, ROOM, 11.8)], [[0, 1, 2]], c, n=np.tile([sg, 0, 0.0], (3, 1)))
    put("cd-royal-lid", s)


def make():
    s, d, panes = Soup(), Soup(), Soup()
    raised = turned(0, 0, 0, UP)
    seat = Soup()
    throne(seat)
    for name, part in (("shell", lambda: shell(s, d, panes)), ("far wall", lambda: far_wall(s, panes)), ("bed", lambda: bed(s)), ("dais", lambda: dais(s, d)), ("throne", lambda: d.merge(seat, raised)), ("fires", lambda: fires(d)), ("rooms", lambda: rooms(s, d, panes)), ("carpet", lambda: carpet(d))):
        was = s.tris() + d.tris() if d.v else s.tris() if s.v else 0
        part()
        print("  royal", name, s.tris() + (d.tris() if d.v else 0) - was)
    # Solid: walls, columns, steps; and boxes for what stands about.
    hard = Soup()
    hard.merge(s)
    blocks(hard)
    put("cd-royal-solid", hard)
    s.merge(d)
    s = finer(s, 1.9, 3.4)
    print("  royal finer", s.tris())
    light(s)
    s, top = parted(s)
    put("cd-royal", s)
    put("cd-royal-crown", top)
    put("cd-royal-pane", panes)
    flames()
    lid()
    shafts()
    leaf()


def parted(s):
    """The hall, and what of its court stands over the castle's walls: gable, claws, the piers' heads; and the sill
    before the gate. That is drawn while the gate is shut, too."""
    v, c, n = s.verts(), np.concatenate(s.c), np.concatenate(s.n)
    low, top = Soup(), Soup()
    for f in s.f:
        up = ((v[f][:, :, 2].max(1) > 26.5) & (v[f][:, :, 1].min(1) > SKY - 0.1)) | (v[f][:, :, 1].mean(1) < DOOR)
        for part, g in ((low, f[~up]), (top, f[up])):
            if len(g):
                used, back = np.unique(g, return_inverse=True)
                part.add(v[used], back.reshape(g.shape), c[used], n=n[used])
    return low, top


def blocks(s):
    """Bodies for what is drawn finer than anybody needs to feel it."""
    I = np.eye(4)
    c = (1, 1, 1, 1)
    b = lambda x0, x1, y0, y1, z0, z1: brick(s, I, x0, x1, y0, y1, z0, z1, c)
    # The throne: seat, arms, back (as `throne` draws them, on the dais).
    y, z = 0.3, UP
    for k in range(3):
        x1, ya = 4.2 - 0.55 * k, y - 3.0 + 0.55 * k
        b(-x1, x1, ya, y + 1.4, z + 0.3 * k, z + 0.3 * (k + 1))
    b(-0.85, 0.85, y - 0.8, y + 0.65, z + 0.9, z + 1.48)
    b(-0.66, 0.66, y + 0.3, y + 0.58, z + 1.4, z + 4.6)
    for sg in (-1, 1):
        b(sg * 0.7 - 0.12, sg * 0.7 + 0.12, y - 0.78, y + 0.5, z + 1.4, z + 1.98)
        b(sg * 8.9 - 1, sg * 8.9 + 1, -8.1, -4.7, 0, 3.4)
        b(sg * KINGS[0] - 1.25, sg * KINGS[0] + 1.25, KINGS[1] - 1.25, KINGS[1] + 1.25, 0, 6)
    for x, yy, zz, _, _, big in FIRES:
        if big > 1.4:
            spin(s, [(1.1, zz - 2.1), (1.1, zz + 0.3), (0.001, zz + 0.3)], 8, c, (x, yy, 0))
    # The rooms.
    x0, x1, y0, y1 = AISLE + 2.6, 42.8, ROOM - 5.7, ROOM + 5.7
    for sg in (-1, 1):
        r = lambda a, e, f, g, h, i: b(*sorted((sg * a, sg * e)), f, g, h, i)
        r(AISLE - 0.2, x1 + 0.5, y0 - 0.5, y1 + 0.5, -0.4, 0.05)
        for a, e in ((y0 - 0.4, y0), (y1, y1 + 0.4)):
            r(x0 - 0.2, x1, a, e, 0, 7)
        r(x1, x1 + 0.4, y0, y1, 0, 10)
        for a, e in ((y0, ROOM - 1.7), (ROOM + 1.7, y1)):
            r(AISLE + 0.9, x0, a, e, 0, 10)
        r(x0, x1, y0, y1, 9.6, 10)
    cx = (x0 + x1) / 2
    spin(s, [(2.18, 0.05), (2.18, 0.86), (0.001, 0.86)], 14, c, (cx, ROOM, 0))
    for i in range(10):
        a = (i + 0.5) * math.tau / 10
        spin(s, [(0.32, 0.05), (0.32, 1.4), (0.001, 1.4)], 6, c, (cx + math.cos(a) * 2.8, ROOM + math.sin(a) * 2.8, 0))
        u = x0 + 1.9 + (i % 5) * (x1 - x0 - 3.2) / 4.4
        yy = y0 + 0.75 if i < 5 else y1 - 0.75
        b(u - 0.75, u + 0.75, yy - 0.75, yy + 0.75, 0, 2.6)
    for yy in (y0 + 0.3, y1 - 0.3):
        b(-x1, -x0 - 0.3, yy - 0.35, yy + 0.35, 0, 5)
    cx -= 0.4
    b(-cx - 2.5, -cx + 2.5, ROOM - 1.1, ROOM + 1.1, 0, 0.92)
    for a in (-1.6, 0.0, 1.6):
        for sd in (-1, 1):
            b(-cx - a - 0.3, -cx - a + 0.3, ROOM + sd * 1.65 - 0.3, ROOM + sd * 1.65 + 0.3, 0, 1.4)
    b(-x1, -x1 + 1.1, ROOM - 2, ROOM + 2, 0, 3.6)
    spin(s, [(0.6, 0.05), (0.6, 1.6), (0.001, 1.6)], 8, c, (-x0 - 1.5, y0 + 1.7, 0))


def main():
    kit.fresh(kit.Mood())
    make()
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(filepath=ARGS[0], export_format="GLB", use_selection=True, export_yup=True, export_normals=True, export_texcoords=False, export_materials="NONE", export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_animations=False, export_extras=True, export_lights=False)


if __name__ == "__main__":
    main()
