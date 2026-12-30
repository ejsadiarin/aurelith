"""The royal hall of Caldrath (#265): called by caldrath_castle.py, in the castle's own frame.

One walks in through two doors made for a dragon, up a red carpet to the throne; behind it the roof ends, and in a court open to
the sky, on a round bed of dark stone, lies the white dragon (caldrath_dragon.py): over its walls it climbs out to fly. No lamp may be added to the
game, so the light is kept in the colours: braziers and candles warm, daylight at the gate, cool under the roof.
`cd-royal` stone and all that is solid · `-ember` flames · `-pane` the windows · `-shaft` the sun's beams · `-veil` the glow that
hides the hall from outside. Drawn by src/world/kingdom/RoyalHall.ts.
"""
import math

import numpy as np

from caldrath_castle import EAVE, FLOOR, GOLD, IRON, IVORY, PALE, RISE, SKY, STONE, WARM, Y0, Y1, banner, brick, crest, horn, moulding, pointed, tint, turned, wall
from build import shade
from highbell import box, put, quad, spin
from kit import Soup, srgb

IN = 15.9  # from the middle to the wall's face
FRONT, BACK = -23.6, Y1 - 1.75
BAYS = [-20.5, -13.0, -5.5, 2.0, 9.5, 17.0, 24.5]
BED = (0.0, 15.2, 13.6, 0.9)  # x, y, radius, height
CRIMSON = (*srgb(0x8E1526), 0.0)
CRIMSON_D = (*srgb(0x6B0F1E), 0.0)
NIGHT = (*srgb(0x2C437F), 0.0)
OAK = srgb(0x5B3826)
BEDSTONE = (*srgb(0x59617A), 0.75)
roof = lambda x: 49.0 - 1.15 * abs(x)

# x, y, z, how strong, how far
FIRES = [(sg * 8.6, y, 3.2, 1.25, 7.5) for sg in (-1, 1) for y in (-13.0, -1.6)] + [(0, -10.0, 18.5, 0.9, 10.0)] + [(sg * 13.0, 27.0, 3.6, 1.2, 8.0) for sg in (-1, 1)]


def sheet(s, a, u, v, nu, nv, col, n):
    """A flat piece cut fine enough to hold light."""
    a, u, v = np.array(a, float), np.array(u, float), np.array(v, float)
    p = np.array([a + u * i / nu + v * j / nv for j in range(nv + 1) for i in range(nu + 1)])
    f = [[j * (nu + 1) + i, j * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i] for j in range(nv) for i in range(nu)]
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


def shell(s, panes):
    long = BACK - FRONT
    # Floor: from the gate's sill to the far wall; worn slabs.
    sheet(s, (-15.2, -35.6, 0.05), (30.4, 0, 0), (0, 12, 0), 12, 8, FLOOR, (0, 0, 1))
    sheet(s, (-IN - 1, FRONT, 0.05), (2 * IN + 2, 0, 0), (0, long, 0), 22, 36, FLOOR, (0, 0, 1))
    for sg in (-1, 1):
        q, g = Soup(), Soup()
        # Below a row of blind arches, above them the windows, one to a bay.
        mids = [(a + b) / 2 for a, b in zip([-28.0] + BAYS, BAYS + [32.0])][1:]
        at = [m * (1 if sg < 0 else -1) for m in mids]
        e0, e1 = (FRONT, BACK) if sg < 0 else (-BACK, -FRONT)
        wall(q, e0, e1, 0, 9.4, 0, 0.6, [(m + o, 0.92, 0.9, 5.2, 1.7) for m in at for o in (-2.1, 0, 2.1)], STONE, back=False, n=5)
        sheet(q, (e0, 0.6, 0.9), (e1 - e0, 0, 0), (0, 0, 6.6), 30, 2, tint((*STONE[:3], 0.0), 0.7), (0, -1, 0))
        for m in at:
            for o in (-3.15, -1.05, 1.05, 3.15):
                spin(q, [(0.26, 0.9), (0.15, 1.2), (0.14, 4.6), (0.27, 5.1), (0.27, 5.25)], 7, PALE, (m + o, -0.1, 0))
        brick(q, np.eye(4), e0, e1, -0.35, 0.6, 0, 0.9, PALE)
        brick(q, np.eye(4), e0, e1, -0.3, 0.6, 9.4, 9.9, PALE)
        brick(q, np.eye(4), e0, e1, -0.36, 0.6, 9.9, 10.08, GOLD)
        wall(q, e0, e1, 10.0, 30.9, 0, 1.0, [(m, 1.75, 12.2, 21.6, 4.2) for m in at], STONE, back=False, n=8, reveal=PALE)
        for i, m in enumerate(at):
            window(q, g, m, i)
        brick(q, np.eye(4), e0, e1, -0.45, 0.6, 28.6, 29.2, PALE)
        M = turned(90 if sg < 0 else -90, sg * IN, 0)
        s.merge(q, M)
        panes.merge(g, M)
    # The roof: boards of night blue with gold stars, gilded rafters.
    rnd = np.random.default_rng(12)
    for sg in (-1, 1):
        k = np.array([-sg * 1.15, 0, -1.0]) / math.hypot(1.15, 1)
        w = IN + 1.0
        sheet(s, (0, FRONT, roof(0)), (sg * w, 0, -1.15 * w), (0, SKY - FRONT, 0), 6, 9, NIGHT, k)
        along = np.array([sg, 0, -1.15]) / math.hypot(1.15, 1)
        for y in np.arange(FRONT + 1.5, SKY - 0.5, 1.875):
            a = np.array([0, y, roof(0)]) + k * 0.05
            b = a + along * w * math.hypot(1.15, 1)
            for o, nn in ((-0.14, (0, -1, 0)), (0.14, (0, 1, 0))):
                o_ = np.array([0, o, 0])
                quad(s, a + o_, b + o_, b + o_ + k * 0.45, a + o_ + k * 0.45, (*shade(OAK, 0.9), 0.0), nn)
            quad(s, a + [0, -0.14, 0] + k * 0.45, b + [0, -0.14, 0] + k * 0.45, b + [0, 0.14, 0] + k * 0.45, a + [0, 0.14, 0] + k * 0.45, GOLD, k)
        for _ in range(90):
            d, y, r = rnd.uniform(1, 22), rnd.uniform(FRONT + 1, SKY - 1.5), rnd.uniform(0.13, 0.32)
            c = np.array([0, y, roof(0)]) + along * d + k * 0.06
            v = [c + along * r * math.cos(t) * m + np.array([0, r * math.sin(t) * m, 0]) for t, m in zip(np.arange(8) * math.tau / 8, (1, 0.35) * 4)]
            s.add([c] + v, [[0, 1 + j, 1 + (j + 1) % 8] for j in range(8)], (*srgb(0xFFE3A0), 0.0), n=np.tile(k, (9, 1)))
    brick(s, turned(0, 0, 0), -0.5, 0.5, FRONT, SKY, roof(0) - 1.0, roof(0), GOLD)
    # The ribs: three great ones, slimmer ones between.
    for i, y in enumerate(BAYS):
        if y > SKY:
            court_pier(s, y)
            continue
        big = i in (0, 3)
        screen(s, y - (1.3 if big else 0.5), y + (1.3 if big else 0.5), 13.9 if big else 14.6, 17.5, 26.2 if big else 26.6, STONE if big else PALE)
        if big:
            for sg in (-1, 1):
                box(s, sg * 15.0 - 1.7, sg * 15.0 + 1.7, y - 1.8, y + 1.8, 0, 2.6, STONE, 0.12)
                box(s, sg * 15.0 - 1.5, sg * 15.0 + 1.5, y - 1.6, y + 1.6, 17.0, 17.8, GOLD, 0.1)
                horn(s, (sg * 13.7, y, 18.0), (-sg, 0), 4.6, 0.62, IVORY, bend=0.5)
        else:
            for sg in (-1, 1):
                banner(s, turned(-90 if sg > 0 else 90, sg * 14.5, y), 0, 16.6, 2.5, 7.4)
    # The gate from inside.
    screen(s, FRONT - 0.6, FRONT, 10.8, 18.5, 19.3, STONE, gold=True)


def court_pier(s, y):
    """Round the court no arch closes: a bundle of shafts, on it a rib of ivory that bends inward."""
    for sg in (-1, 1):
        box(s, sg * 15.5 - 0.7, sg * 15.5 + 0.7, y - 0.75, y + 0.75, 0, 1.6, PALE, 0.08)
        for dx, dy, r in ((-0.35, 0, 0.42), (0.1, -0.5, 0.3), (0.1, 0.5, 0.3)):
            spin(s, [(r, 1.6), (r * 0.9, 2.0), (r * 0.85, 29.6), (r * 1.3, 30.4)], 9, PALE, (sg * (15.5 + dx), y + dy, 0))
        box(s, sg * 15.5 - 1.0, sg * 15.5 + 1.0, y - 1.05, y + 1.05, 30.3, 31.3, PALE, 0.1)
        box(s, sg * 15.5 - 1.1, sg * 15.5 + 1.1, y - 1.15, y + 1.15, 31.3, 31.6, GOLD, 0.06)
        horn(s, (sg * 15.6, y, 31.4), (-sg, 0), 11.5, 0.95, IVORY, bend=0.42, n=9)
        banner(s, turned(-90 if sg > 0 else 90, sg * 14.55, y), 0, 16.6, 2.5, 7.4)


def window(q, g, m, i):
    """Coloured glass: a rising flame of panes, red and gold in blue, a stone post in the middle."""
    hw, foot, spring, rise = 1.75, 12.2, 21.6, 4.2
    p = pointed(m, hw, spring, rise, 10)
    top = lambda x: float(np.interp(x, p[:, 0], p[:, 1]))
    cols = [srgb(0x9FC4F2), srgb(0xC9E0FA), srgb(0xF6D98C), srgb(0xD5455A), srgb(0x5C8BE0)]
    nx, nz = 6, 12
    for a in range(nx):
        x0, x1 = m - hw + 2 * hw * a / nx, m - hw + 2 * hw * (a + 1) / nx
        for b in range(nz):
            z0 = foot + (spring + rise - foot) * b / nz
            z1 = foot + (spring + rise - foot) * (b + 1) / nz
            t0, t1 = top(x0), top(x1)
            if z0 >= max(t0, t1):
                continue
            u, v = abs(a - 2.5) / 3, b / nz
            tall_ = 0.5 + 0.16 * math.sin(i * 2.1)
            kind = 2 if v < tall_ - u * 0.42 else 3 if v < tall_ + 0.2 - u * 0.34 else 4 if (a * 3 + b * 5 + i) % 5 == 0 else (a + b + i) % 2
            quad(g, (x0 + 0.03, 0.92, min(z0 + 0.03, t0)), (x1 - 0.03, 0.92, min(z0 + 0.03, t1)), (x1 - 0.03, 0.92, min(z1 - 0.03, t1)), (x0 + 0.03, 0.92, min(z1 - 0.03, t0)), (*cols[kind], 0.0), (0, -1, 0))
    sheet(q, (m - hw, 0.97, foot), (2 * hw, 0, 0), (0, 0, 9.4), 1, 1, (*srgb(0x3A3130), 0.0), (0, -1, 0))
    brick(q, np.eye(4), m - 0.14, m + 0.14, 0.62, 0.95, foot, spring + 1.6, PALE)
    for sg in (-1, 1):
        moulding(q, m + sg * hw / 2, hw / 2 - 0.12, foot, spring - 0.8, 1.6, 0.9, 0.12, 0.2, PALE, 5)
    moulding(q, m, hw, foot, spring, rise, 0.0, 0.36, 0.22, PALE, 8)
    brick(q, np.eye(4), m - hw - 0.5, m + hw + 0.5, -0.4, 0.95, foot - 0.4, foot, PALE)


def far_wall(s, ember):
    """Behind the dragon: the halo of the sun in gold, before it the crest of the country."""
    y = BACK
    for x0 in np.arange(-IN - 1, IN + 1, 2.25):
        x1 = min(x0 + 2.25, IN + 1)
        for j in range(8):
            crown = lambda x: 31.2 + max(0.0, 9.5 - 0.8 * abs(x))
            f = lambda x, t, o=0.0: (x, y + o, crown(x) * t / 8)
            quad(s, f(x0, j), f(x1, j), f(x1, j + 1), f(x0, j + 1), STONE, (0, -1, 0))
            if j > 5:
                quad(s, f(x0, j, 1.4), f(x1, j, 1.4), f(x1, j + 1, 1.4), f(x0, j + 1, 1.4), STONE, (0, 1, 0))
        quad(s, f(x0, 8, -0.3), f(x1, 8, -0.3), f(x1, 8, 1.6), f(x0, 8, 1.6), PALE, (0, 0, 1))
        for o, nn in ((-0.3, -1), (1.6, 1)):
            a, b = np.array(f(x0, 8, o)), np.array(f(x1, 8, o))
            quad(s, a - [0, 0, 0.7], b - [0, 0, 0.7], b, a, PALE, (0, nn, 0))
    cx, cz = 0.0, 24.5
    front = lambda r, a, o: (cx + r * math.cos(a), y - o, cz + r * math.sin(a))
    n = 48
    for r0, r1, o, col in ((0.0, 6.4, 0.25, CRIMSON), (6.4, 7.5, 0.6, GOLD), (7.75, 8.0, 0.4, PALE)):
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
    """White stone and gold on three steps; its back is a pair of folded wings."""
    y = 0.3
    for k in range(3):
        box(s, -4.2 + 0.55 * k, 4.2 - 0.55 * k, y - 3.0 + 0.55 * k, y + 1.4, 0.3 * k, 0.3 * (k + 1), PALE, 0.05)
    box(s, -1.55, 1.55, y - 2.92 + 1.1, y + 0.9, 0.9, 0.93, CRIMSON, 0.0)
    z = 0.92
    box(s, -1.05, 1.05, y - 0.75, y + 0.6, z, z + 0.42, PALE, 0.05)
    box(s, -0.8, 0.8, y - 0.78, y + 0.3, z + 0.4, z + 0.56, CRIMSON, 0.07)
    box(s, -0.85, 0.85, y + 0.28, y + 0.62, z + 0.4, z + 2.7, PALE, 0.06)
    box(s, -0.62, 0.62, y + 0.2, y + 0.32, z + 0.6, z + 2.35, CRIMSON, 0.05)
    for sg in (-1, 1):
        box(s, sg * 0.95 - 0.14, sg * 0.95 + 0.14, y - 0.75, y + 0.5, z + 0.4, z + 0.98, PALE, 0.05)
        box(s, sg * 0.95 - 0.17, sg * 0.95 + 0.17, y - 0.82, y + 0.5, z + 0.96, z + 1.06, GOLD, 0.04)
        horn(s, (sg * 0.95, y - 0.78, z + 1.0), (0, -1), 0.5, 0.1, IVORY, bend=0.7)
        for k in range(5):
            horn(s, (sg * (0.55 + 0.2 * k), y + 0.5, z + 1.5 - 0.12 * k), (sg, 0.1), 3.6 - 0.5 * k, 0.15, IVORY if k % 2 == 0 else GOLD, bend=0.16 + 0.12 * k, n=7)
    crest(s, np.eye(4), 0, y + 0.26, z + 3.1, 0.9, GOLD)
    spin(s, [(0.62, z + 2.45), (0.66, z + 2.7), (0.4, z + 2.85), (0.001, z + 2.9)], 16, GOLD, (0, y + 0.45, 0))


def fires(s, e):
    for x, y, z, _, _ in FIRES:
        if x == 0:
            continue
        # A bowl on three claws.
        for k in range(3):
            a = k * math.tau / 3 + 0.4
            o = np.array([math.cos(a), math.sin(a)])
            horn(s, (x + o[0] * 0.95, y + o[1] * 0.95, 0.0), tuple(-o), 1.9, 0.16, IRON, bend=0.38, n=5)
        spin(s, [(0.12, 1.5), (0.5, 1.6), (0.95, 2.05), (1.05, 2.35), (0.9, 2.35), (0.7, 2.1)], 14, GOLD, (x, y, 0))
        flame(e, x, y, 2.1, 1.7, 0.62)
    # A crown of candles over the carpet, on four chains.
    y, z = -10.0, 18.0
    for r, zz in ((4.4, z), (2.7, z + 1.7)):
        n = 40
        for i in range(n):
            a, b = i * math.tau / n, (i + 1) * math.tau / n
            for r0, r1, z0, z1, nn in ((r, r, zz, zz + 0.4, 1), (r - 0.3, r - 0.3, zz, zz + 0.4, -1), (r - 0.3, r, zz, zz, 0), (r - 0.3, r, zz + 0.4, zz + 0.4, 0)):
                P = lambda q, t, h: (math.cos(t) * q, y + math.sin(t) * q, h)
                quad(s, P(r0, a, z0), P(r0, b, z0), P(r1, b, z1), P(r1, a, z1), GOLD, (math.cos(a) * nn, math.sin(a) * nn, 0) if nn else (0, 0, -1 if zz == z0 else 1))
        for i in range(round(r * 4)):
            a = i * math.tau / round(r * 4)
            cx, cy = math.cos(a) * (r - 0.15), y + math.sin(a) * (r - 0.15)
            spin(s, [(0.13, zz + 0.35), (0.11, zz + 0.95)], 6, IVORY, (cx, cy, 0))
            flame(e, cx, cy, zz + 0.93, 0.42, 0.1)
    for i in range(4):
        a = (i + 0.5) * math.tau / 4
        p, q = np.array([math.cos(a) * 4.25, y + math.sin(a) * 4.25, z + 0.3]), np.array([math.cos(a) * 1.2, y + math.sin(a) * 1.2, roof(1.2)])
        for o, nn in (((0.05, 0, 0), (0, 1, 0)), ((0, 0.05, 0), (1, 0, 0))):
            o = np.array(o)
            for f in (1, -1):
                quad(s, p - o, p + o, q + o, q - o, IRON, np.array(nn) * f)


def flame(e, x, y, z, tall, r):
    if tall < 1:
        spin(e, [(r * 0.5, z), (r, z + tall * 0.3), (r * 0.5, z + tall * 0.65), (0.001, z + tall)], 6, (*srgb(0xFFD98A), 0.0), (x, y, 0))
        return
    for ring, many, c0, c1 in ((0.72, 9, 0xFF9A35, 0xE8481C), (0.42, 7, 0xFFC658, 0xFF7A24), (0.1, 5, 0xFFF3C4, 0xFFBE4C)):
        for i in range(many):
            a = i * math.tau / many + ring * 5
            h = tall * (0.62 + 0.38 * ((i * 5 + round(ring * 10)) % 7) / 6) * (1.2 - 0.62 * ring)
            foot = np.array([x + math.cos(a) * r * ring, y + math.sin(a) * r * ring, z - 0.05])
            pts = []
            for t in np.linspace(0, 1, 6):
                b = a + t * 1.3
                q = r * ring * (1 + 0.5 * math.sin(t * 2.6)) * (1 - 0.75 * t)
                pts.append((np.array([x + math.cos(b) * q, y + math.sin(b) * q, z - 0.05 + h * t]), r * 0.34 * math.sin(math.pi * min(1, 0.22 + 0.78 * t)) ** 0.8 * (1 - 0.35 * t) + 0.004, t))
            for (p0, r0, t0), (p1, r1, t1) in zip(pts, pts[1:]):
                for j in range(5):
                    u, v = j * math.tau / 5, (j + 1) * math.tau / 5
                    d = lambda g: np.array([math.cos(g), math.sin(g), 0])
                    cc_ = [np.array(srgb(c0)) * (1 - t) + np.array(srgb(c1)) * t for t in (t0, t0, t1, t1)]
                    e.add([p0 + d(u) * r0, p0 + d(v) * r0, p1 + d(v) * r1, p1 + d(u) * r1], [[0, 1, 2, 3]], np.array([(*k, 0.0) for k in cc_]), n=np.tile(d((u + v) / 2), (4, 1)))


def doors(s):
    """Two leaves of oak for a dragon, ajar; in one a door for people."""
    hw, spring, rise = 10.8, 18.5, 19.3
    line = pointed(0, hw, spring, rise, 24)
    tall = lambda x: float(np.interp(x, line[:25, 0], line[:25, 1])) - 0.25
    for sg in (-1, 1):
        q = Soup()
        n = 12
        for i in range(n):
            a, b = -hw + 0.1 + (hw - 0.1) * i / n, -hw + 0.1 + (hw - 0.1) * (i + 1) / n
            c = (*shade(OAK, (0.92, 1.08, 1.0)[i % 3]), 0.0)
            for y, nn in ((-0.3, -1), (0.3, 1)):
                cuts = [0.12, 8, 16]
                for z0, z1 in zip(cuts, cuts[1:] + [None]):
                    za, zb = (z1, z1) if z1 else (tall(a), tall(b))
                    quad(q, (a + 0.03, y, z0), (b - 0.03, y, z0), (b - 0.03, y, zb), (a + 0.03, y, za), c, (0, nn, 0))
                quad(q, (a - 0.16, y * 0.92, 0.12), (a + 0.16, y * 0.92, 0.12), (a + 0.16, y * 0.92, tall(a) - 0.1), (a - 0.16, y * 0.92, tall(a - 0.16) - 0.1), (*shade(OAK, 0.35), 0.0), (0, nn, 0))
            quad(q, (a, -0.3, tall(a)), (b, -0.3, tall(b)), (b, 0.3, tall(b)), (a, 0.3, tall(a)), IRON, (0, 0, 1))
        quad(q, (0, -0.3, 0.12), (0, 0.3, 0.12), (0, 0.3, tall(0)), (0, -0.3, tall(0)), GOLD, (1, 0, 0))
        for y in (-0.38, 0.38):
            for z in (3.6, 10.5, 17.5, 24.5):
                x0 = float(np.interp(z + 0.7, line[:25, 1], line[:25, 0])) + 0.15 if z > spring - 1 else -hw + 0.1
                brick(q, np.eye(4), x0, -0.1, min(y, y * 0.7), max(y, y * 0.7), z, z + 0.7, GOLD)
                for x in np.arange(-0.9, x0 + 0.4, -1.8):
                    horn(q, (x, y, z + 0.3), (0, 1 if y > 0 else -1), 0.5, 0.2, IVORY, bend=1.5, n=3)
        carving(q, tall)
        if sg > 0:
            # Two metres and a half: the door people use when the great ones are shut.
            for y in (-0.5, 0.5):
                brick(q, np.eye(4), -3.16, -1.34, min(y, 0), max(y, 0), 0.12, 2.78, GOLD)
            for y in (-0.33, 0.33):
                brick(q, np.eye(4), -3.0, -1.5, min(y * 1.6, 0), max(y * 1.6, 0), 0.12, 2.62, IRON)
                brick(q, np.eye(4), -2.88, -1.62, min(y * 1.7, 0), max(y * 1.7, 0), 0.14, 2.48, (*shade(OAK, 1.3), 0.0))
        # The left leaf's hinge is at -hw; the right one is its mirror.
        a = math.radians(56)
        M = np.eye(4)
        M[:3, :3] = [[math.cos(a), -math.sin(a), 0], [math.sin(a), math.cos(a), 0], [0, 0, 1]]
        M = turned(0, -hw + 0.1, FRONT + 0.35) @ M @ turned(0, hw - 0.1, 0)
        if sg > 0:
            M = np.diag([-1.0, 1, 1, 1]) @ M
        s.merge(q, M)


def carving(q, tall):
    """What is carved on a leaf, the same on both faces: mouldings, an arcade, the crest in enamel, a rising sun, tracery in the tip."""
    dark, warm = (*shade(OAK, 0.62), 0.0), (*shade(OAK, 1.28), 0.0)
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
        disc(t, m * cx, y, cz, 0.0, 2.3, 0.12, CRIMSON, 28)
        disc(t, m * cx, y, cz, 2.3, 2.58, 0.24, GOLD, 28)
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
        disc(t, m * cx, y, cz, 0.0, 1.2, 0.1, CRIMSON, 16, math.pi)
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
    y0, y1 = -27.0, -2.7
    sheet(s, (-2.3, y0, 0.085), (4.6, 0, 0), (0, y1 - y0, 0), 4, 20, CRIMSON, (0, 0, 1))
    for sg in (-1, 1):
        sheet(s, (sg * 2.0 - 0.09, y0, 0.1), (0.18, 0, 0), (0, y1 - y0, 0), 1, 16, GOLD, (0, 0, 1))
        for i in range(14):
            y = y0 + 1 + i * 1.72
            v = [(sg * 1.55 + dx, y + dy, 0.1) for dx, dy in ((0.16, 0), (0, 0.34), (-0.16, 0), (0, -0.34))]
            quad(s, *v, GOLD, (0, 0, 1))
    sheet(s, (-2.3, y0 - 0.12, 0.09), (4.6, 0, 0), (0, 0.22, 0), 1, 1, GOLD, (0, 0, 1))


def light(s):
    """What the fires, the gate and the windows give, multiplied into the colours."""
    p, n = s.verts().astype(float), np.concatenate(s.n).astype(float)
    hush = (0.25 + 0.07 * n[:, 2]) * (1 - 0.35 * np.clip((p[:, 2] - 22) / 26, 0, 1))
    got = hush[:, None] * np.array([0.82, 0.88, 1.08])
    for x, y, z, k, far in FIRES:
        d = np.array([x, y, z]) - p
        ln = np.linalg.norm(d, axis=1)
        face = np.clip((n * d).sum(1) / np.maximum(ln, 1e-3), 0, 1) * 0.75 + 0.25
        got += (k * face / (1 + (ln / far) ** 2.4))[:, None] * np.array([1.0, 0.7, 0.4]) * 0.72
    gate = np.exp(-np.clip(p[:, 1] + 30, 0, None) / 8.0) * np.exp(-np.clip(np.abs(p[:, 0]) - 9, 0, None) / 4)
    got += gate[:, None] * np.array([0.75, 0.8, 0.88]) * 0.7
    # Daylight from the windows lies on the opposite wall and on the bed.
    got += (0.17 * np.exp(-((p[:, 2] - 15) / 11) ** 2))[:, None] * np.array([0.9, 0.95, 1.05])
    # In the court the sky itself lights the stone.
    sky = np.clip((p[:, 1] - SKY + 1) / 5, 0, 1)
    got = got * (1 - sky[:, None] * 0.25) + sky[:, None] * np.array([0.42, 0.42, 0.42])
    c = np.concatenate(s.c).astype(float)
    c[:, :3] = np.clip(c[:, :3] * got, 0, 1)
    s.c = np.split(c.astype(np.float32), np.cumsum([len(q) for q in s.c])[:-1])


def shafts():
    """Beams from the windows of one side, and the bright patch each lays on the floor. Colour is how much light: black is none."""
    s = Soup()
    mids = [(a + b) / 2 for a, b in zip(BAYS, BAYS[1:] + [32.0])]
    for i, m in enumerate(mids[:3]):
        k = (0.5, 0.75, 0.6, 1.0, 1.0, 0.8, 0.35)[i]
        run = np.array([-16.5, -2.2, 0.0])
        for o in (-1.1, 0.0, 1.1):
            a0, a1 = np.array([15.6, m + o, 13.0]), np.array([15.6, m + o, 24.0])
            b0, b1 = np.array([5.5, m + o - 1.4, 0.15]), np.array([-3.0, m + o - 2.4, 0.15])
            for t0, t1 in zip(np.linspace(0, 1, 7), np.linspace(0, 1, 7)[1:]):
                v, c = [], []
                for t, (p, q) in ((t0, (a0, b0)), (t0, (a1, b1)), (t1, (a1, b1)), (t1, (a0, b0))):
                    v.append(p + (q - p) * t)
                    c.append((*(np.array([1.0, 0.86, 0.62]) * 0.15 * k * (1 - t) ** 0.7), 1.0))
                mid = np.mean(v, 0)
                # Soft at both rims: a middle line carries the light.
                e = [(v[0] + v[1]) / 2, (v[3] + v[2]) / 2]
                ce = [np.array(c[0]), np.array(c[2])]
                black = np.array([0, 0, 0, 1.0])
                s.add([v[0], e[0], e[1], v[3]], [[0, 1, 2, 3]], np.array([black, ce[0], ce[1], black]), n=np.tile([0, 1.0, 0], (4, 1)))
                s.add([e[0], v[1], v[2], e[1]], [[0, 1, 2, 3]], np.array([ce[0], black, black, ce[1]]), n=np.tile([0, 1.0, 0], (4, 1)))
        n = 18
        c0 = np.array([1.2, m - 1.9, 0.13])
        a = np.arange(n) * math.tau / n
        rim = np.stack([np.cos(a) * 4.6, np.sin(a) * 1.9, np.zeros(n)], 1) + c0
        z = BED[3] if (c0[0] - BED[0]) ** 2 + (c0[1] - BED[1]) ** 2 < BED[2] ** 2 else 0
        rim[:, 2] += z
        c0[2] += z
        s.add(np.concatenate([[c0], rim]), [[0, 1 + j, 1 + (j + 1) % n] for j in range(n)], np.concatenate([[(0.5 * k, 0.4 * k, 0.25 * k, 1)], np.tile([0, 0, 0, 1.0], (n, 1))]), n=np.tile([0, 0, 1.0], (n + 1, 1)))
    put("cd-royal-shaft", s)


def veil():
    """A warm glow in the gate: from outside one sees light, not what lies in it."""
    s = Soup()
    p = np.concatenate([[(-10.7, 0.1)], pointed(0, 10.7, 18.5, 19.1, 12), [(10.7, 0.1)]])
    c = np.array([0.0, 5.0])
    # Round the foot as well, so that the glow has no edge there.
    p = np.concatenate([p, [(x, 0.1) for x in (5.0, 0.0, -5.0)], p[:1]])
    for r0, r1 in ((0.0, 0.2), (0.2, 0.45), (0.45, 0.7), (0.7, 1.0)):
        for a, b in zip(p, p[1:]):
            v, col = [], []
            for q, r in ((a, r0), (b, r0), (b, r1), (a, r1)):
                w = c + (q - c) * r
                v.append((w[0], -26.6, w[1]))
                h = math.exp(-((w[0] / 6.5) ** 2 + ((w[1] - 4) / 11) ** 2))
                col.append((*(np.array(srgb(0x3A2114)) * (1 - h) + np.array(srgb(0xFFB660)) * h), 1.0))
            s.add(v, [[0, 1, 2, 3]], np.array(col), n=np.tile([0, -1.0, 0], (4, 1)))
    put("cd-royal-veil", s)


def make():
    s, ember, panes = Soup(), Soup(), Soup()
    shell(s, panes)
    far_wall(s, ember)
    bed(s)
    throne(s)
    fires(s, ember)
    doors(s)
    carpet(s)
    light(s)
    put("cd-royal", s)
    put("cd-royal-ember", ember)
    put("cd-royal-pane", panes)
    shafts()
    veil()
