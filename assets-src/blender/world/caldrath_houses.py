"""Four more common houses of Caldrath (#274), one for each lot of the old four, so that no street repeats itself.

`cd-common-e` (lot of a): three slim storeys, its gable to the street, an oriel. `-f` (lot of c): a stone guild house with
twin arches and a round corner turret. `-g` (lot of d): a long house under wide eaves with a gallery. `-h` (lot of b): two
parts, one gable forward, lattice windows. Everything goes through `cd.`, so that `lite()` can leave the small things out.
"""
import math

import numpy as np

import caldrath as cd
import caldrath_bloom as bloom
from build import shade
from kit import Soup

IDENTITY = np.eye(4)
_full = cd.put
light = lambda: cd.put is not _full


def write(name, s, w, warm=None):
    cd.put(name, s)
    if not light():
        bloom.put(f"{name}-bloom", cd.put, s)
    cd.put(f"{name}-glass", w)
    if warm is not None:
        cd.put(f"{name}-warm", warm)


def arched(s, w, x, y, z, wide, tall, stone=True, twin=False, lattice=False, flowers=None, seed=0):
    """A round-headed window in a dressed frame; `twin`: two lights under one arch; `lattice`: small diamonds of lead."""
    hw = wide / 2
    if twin:
        for sg in (-1, 1):
            arched(s, w, x + sg * wide * 0.27, y, z, wide * 0.46, tall * 0.86, stone, lattice=lattice)
        if not light():
            cd.arc(s, x, z + tall - hw, hw * 1.02, hw * 1.02 + 0.2, y - 0.14, y, cd.QUOIN, n=10)
            cd.box(s, x - 0.07, x + 0.07, y - 0.12, y, z, z + tall * 0.66, cd.QUOIN, 0.03)
            cd.spin(s, [(0.001, -0.13), (0.13, 0), (0.001, 0.13)], 8, cd.QUOIN, (x, y - 0.02, z + tall * 0.92))
        cd.box(s, x - hw - 0.3, x + hw + 0.3, y - 0.24, y, z - 0.15, z, cd.SILL, 0.035)
        if flowers is not None and not light():
            cd.box(s, x - hw, x + hw, y - 0.42, y - 0.16, z - 0.32, z - 0.05, cd.TIMBER_L, 0.02)
            cd.blooms(s, x - hw + 0.03, x + hw - 0.03, y - 0.3, z + 0.02, flowers, 330 + seed)
        return
    spring = z + tall - hw
    n = 4 if light() else 9
    a = np.linspace(0, math.pi, n + 1)
    v = np.concatenate([[(x, y - 0.02, z + tall * 0.4), (x - hw, y - 0.02, z), (x + hw, y - 0.02, z)], np.stack([x + hw * np.cos(a), np.full(n + 1, y - 0.02), spring + hw * np.sin(a)], 1)])
    own = (x * 0.37 + z * 0.61 + y * 0.13 + 7.3) % 1.0
    k = np.stack([(v[:, 0] - x) / wide + 0.5, (v[:, 2] - z) / tall, np.full(len(v), own), np.full(len(v), cd.ROOM)], 1)
    m = len(v)
    w.add(v, [[0, 1, 2]] + [[0, i, i + 1] for i in range(2, m - 1)] + [[0, m - 1, 1]], k, n=np.tile([0, -1.0, 0], (m, 1)))
    rim = cd.QUOIN if stone else cd.TIMBER
    if light():
        cd.bar(s, x - hw - 0.14, x - hw, y - 0.08, y, z, spring, rim)
        cd.bar(s, x + hw, x + hw + 0.14, y - 0.08, y, z, spring, rim)
        return
    cd.arc(s, x, spring, hw, hw + 0.16, y - 0.12, y + 0.02, rim, n=8)
    for sg in (-1, 1):
        for i in range(max(2, int((spring - z) / 0.3))):
            h = (spring - z) / max(2, int((spring - z) / 0.3))
            out = 0.2 if i % 2 else 0.14
            q = x + sg * hw
            cd.box(s, min(q, q + sg * out), max(q, q + sg * out), y - 0.12, y + 0.02, z + h * i + 0.008, z + h * (i + 1) - 0.008, (*shade(rim[:3], 0.93 + 0.05 * (i % 3)), 0.0), 0.02)
    cd.box(s, x - hw - 0.24, x + hw + 0.24, y - 0.2, y, z - 0.13, z, cd.SILL if stone else cd.TIMBER_L, 0.03)
    if lattice:
        g = 0.2
        for d in (-1, 1):
            for i in range(-12, 13):
                p = []
                for t in np.linspace(0, tall, 13):
                    q = i * g + d * t * 0.72
                    top = spring - z if abs(q) > hw else spring - z + math.sqrt(max(0.0, hw * hw - q * q))
                    if abs(q) <= hw and t <= top:
                        p.append((x + q, y - 0.04, z + t))
                if len(p) > 1:
                    cd.stick(s, p[0], p[-1], 0.014, 0.014, cd.IRON)
    else:
        cd.bar(s, x - 0.025, x + 0.025, y - 0.06, y, z, z + tall - 0.02, cd.TIMBER)
        for i in range(1, 3):
            cd.bar(s, x - hw, x + hw, y - 0.05, y, z + (spring - z) * i / 2 - 0.02, z + (spring - z) * i / 2 + 0.02, cd.TIMBER)
    if flowers is not None:
        cd.box(s, x - hw, x + hw, y - 0.42, y - 0.16, z - 0.32, z - 0.05, cd.TIMBER_L, 0.02)
        cd.blooms(s, x - hw + 0.03, x + hw - 0.03, y - 0.3, z + 0.02, flowers, 330 + seed)


def oriel(s, w, x, y, z, wide, tall, out=0.85, flowers=None):
    """A bay let out of the wall on a swept foot, glass on three sides, a slate cap."""
    hw, k = wide / 2, 0.42
    pts = [(x - hw, y), (x - hw + k, y - out), (x + hw - k, y - out), (x + hw, y)]
    for (ax, ay), (bx, by) in zip(pts, pts[1:]):
        long = math.hypot(bx - ax, by - ay)
        M = cd.turned(math.degrees(math.atan2(by - ay, bx - ax)), (ax + bx) / 2, (ay + by) / 2)
        q, g = Soup(), Soup()
        cd.box(q, -long / 2, long / 2, -0.04, 0.12, z, z + tall * 0.3, cd.TIMBER_L, 0.02)
        for i in range(max(1, round(long / 0.5))):
            n = max(1, round(long / 0.5))
            a, b = -long / 2 + long * i / n + 0.07, -long / 2 + long * (i + 1) / n - 0.07
            if not light():
                cd.quad(q, (a, -0.05, z + 0.08), (b, -0.05, z + 0.08), (b, -0.05, z + tall * 0.3 - 0.08), (a, -0.05, z + tall * 0.3 - 0.08), (*shade(cd.TIMBER[:3], 0.8), 0.0), (0, -1, 0))
        cd.room(g, -long / 2 + 0.05, long / 2 - 0.05, 0.0, z + tall * 0.3, z + tall)
        for e in (-long / 2 + 0.05, long / 2 - 0.05):
            cd.stick(q, (e, 0, z), (e, 0, z + tall), 0.13, 0.13, cd.TIMBER)
        for i in range(1, max(2, round(long / 0.45))):
            e = -long / 2 + long * i / max(2, round(long / 0.45))
            cd.bar(q, e - 0.022, e + 0.022, -0.05, 0, z + tall * 0.3, z + tall, cd.TIMBER)
        for t in (0.53, 0.76):
            cd.bar(q, -long / 2, long / 2, -0.045, 0, z + tall * t - 0.02, z + tall * t + 0.02, cd.TIMBER)
        cd.box(q, -long / 2 - 0.06, long / 2 + 0.06, -0.1, 0.08, z + tall, z + tall + 0.14, cd.TIMBER_L, 0.02)
        s.merge(q, M)
        w.merge(g, M)
    mid = np.array([x, y + 0.02, z + tall + 0.95])
    foot = np.array([x, y, z - 0.95])
    grown = [(px + (0.16 if px > x else -0.16), py - (0.16 if py < y else 0)) for px, py in pts]
    for (ax, ay), (bx, by) in zip(grown, grown[1:]):
        v = np.array([(ax, ay, z + tall + 0.1), (bx, by, z + tall + 0.1), mid])
        n = np.cross(v[1] - v[0], v[2] - v[0])
        s.add(v, [[0, 1, 2]], cd.SLATE, n=np.tile(n / np.linalg.norm(n) * np.sign(n[2]), (3, 1)))
    rows = 1 if light() else 4
    for (ax, ay), (bx, by) in zip(pts, pts[1:]):
        for i in range(rows):
            t0, t1 = i / rows, (i + 1) / rows
            e = lambda t: math.sin(t * math.pi / 2) ** 1.4
            p = [np.array([px, py, z]) + (foot - np.array([px, py, z])) * np.array([1 - (1 - t) ** 1.5] * 2 + [t]) for t in (t0, t1) for px, py in ((ax, ay), (bx, by))]
            cd.quad(s, p[0], p[1], p[3], p[2], (*shade(cd.TIMBER_L[:3], 1.06 if i % 2 else 0.84), 0.0), ((ax + bx) / 2 - x, (ay + by) / 2 - y - 0.3, -0.7))
    if flowers is not None and not light():
        cd.box(s, x - hw + k + 0.05, x + hw - k - 0.05, y - out - 0.3, y - out - 0.06, z + tall * 0.3 - 0.24, z + tall * 0.3 - 0.02, cd.TIMBER, 0.02)
        cd.blooms(s, x - hw + k + 0.08, x + hw - k - 0.08, y - out - 0.2, z + tall * 0.3 + 0.04, flowers, 350)


def herring(s, x0, x1, y, z0, z1, step=0.42):
    """Close studs with a herringbone of short timbers between them."""
    n = max(1, round((x1 - x0) / 0.8))
    for i in range(n + 1):
        x = x0 + (x1 - x0) * i / n
        cd.timber(s, (x, y - 0.05, z0), (x, y - 0.05, z1), 0.17, depth=0.16)
        if i < n and not light():
            m = max(2, round((z1 - z0) / step))
            for k in range(m):
                a, b = z0 + (z1 - z0) * k / m, z0 + (z1 - z0) * (k + 1) / m
                e = (x1 - x0) / n
                cd.stick(s, (x, y - 0.03, a if i % 2 else b), (x + e, y - 0.03, b if i % 2 else a), 0.07, 0.09, cd.TIMBER_L)


def tall_e():
    s, w = Soup(), Soup()
    wide, deep, h1, h2, h3, rise = 7.0, 7.6, 3.1, 2.7, 2.35, 4.3
    x, y, jet = wide / 2, deep / 2, 0.4
    f = -y + jet
    cd.base(s, -x, x, f, y, h1)
    cd.door(s, w, 1.55, f)
    cd.lantern(s, w, 0.42, f, 1.75)
    cd.hood(s, 1.55, f, 2.55, 1.8, 0.85)
    arched(s, w, -1.55, f, 1.0, 1.9, 1.6, twin=True, flowers=cd.PINK, seed=1)
    z1, z2 = h1 + h2, h1 + h2 + h3
    cd.sides(s, w, wide, deep, h1, z1, jet, 5)
    q = Soup()
    cd.sides(q, w, wide, deep, z1, z2, 0.02, 6)
    s.merge(q)
    # First floor: the bay in the middle, a slit of a window on both sides; above it three in a row.
    oriel(s, w, 0, -y, h1 + 0.5, 2.7, 1.95, flowers=cd.RED)
    for sg in (-1, 1):
        cd.pane(s, w, sg * 2.45, -y, h1 + 0.95, 0.6, 1.2, (0, 2), seed=3)
        herring(s, min(sg * 1.55, sg * 1.95), max(sg * 1.55, sg * 1.95), -y, h1 + 0.2, z1 - 0.2)
    for i in (-1, 0, 1):
        cd.pane(s, w, i * 2.05, -y, z1 + 0.7, 1.0, 1.15, (1, 1), seed=7 + i)
        cd.shutters(s, i * 2.05, -y, z1 + 0.7, 1.0, 1.15, 5 + i)
    cd.framed(s, wide, h1, z1, [-2.0, 2.0], (-2.45, 0, 2.45), y=-y)
    cd.framed(s, wide, z1, z2, [-1.02, 1.02], (-2.05, 0, 2.05), y=-y)
    cd.frieze(s, -x, x, -y - 0.02, h1 - 0.24, 0.2)
    cd.frieze(s, -x, x, -y - 0.02, z1 - 0.12, 0.16)
    r, g = Soup(), Soup()
    cd.roof(r, -y, y, x, z2, rise, eave=0.5, verge=0.55)
    s.merge(r, cd.turned(90))
    for deg in (0, 180):
        q, g = Soup(), Soup()
        cd.gable(q, g, x, z2, rise, 0, seed=2)
        M = cd.turned(deg, 0, -y if deg == 0 else y)
        s.merge(q, M)
        w.merge(g, M)
    # The beam of a hoist over the attic.
    cd.timber(s, (0, -y + 0.2, z2 + rise * 0.72), (0, -y - 1.25, z2 + rise * 0.72), 0.16)
    if not light():
        cd.stick(s, (0, -y - 1.1, z2 + rise * 0.72), (0, -y - 1.1, z2 + rise * 0.72 - 0.7), 0.025, 0.025, cd.POT)
        cd.spin(s, [(0.001, -0.02), (0.1, 0), (0.1, 0.05), (0.001, 0.07)], 9, cd.IRON, (0, -y - 1.1, z2 + rise * 0.72 - 0.16))
    cd.chimney(s, -x + 1.1, y * 0.4, z2, z2 + rise + 0.9)
    cd.ivy(s, x - 0.3, f - 0.05, 0, 0.6, 3.6, 171)
    cd.pot(s, 2.75, f - 0.35, 0.9, 61, cd.WHITE)
    cd.barrel(s, -3.1, f - 0.4, 0.85)
    write("cd-common-e", s, w)


def guild_f():
    s, w = Soup(), Soup()
    wide, deep, h1, h2, rise = 8.0, 8.4, 3.4, 3.0, 5.2
    x, y = wide / 2, deep / 2
    top = h1 + h2
    cd.base(s, -x, x, -y, y, h1)
    cd.box(s, -x, x, -y, y, h1, top, cd.STONE, 0.04)
    for sx in (-1, 1):
        for sy in (-1, 1):
            cd.quoins(s, sx * x, sy * y, h1 + 0.2, top - 0.05, sx, sy)
    cd.box(s, -x - 0.12, x + 0.12, -y - 0.12, y + 0.12, h1 - 0.02, h1 + 0.2, cd.QUOIN, 0.04)
    cd.box(s, -x - 0.18, x + 0.18, -y - 0.18, y + 0.18, top - 0.1, top + 0.16, cd.QUOIN, 0.05)
    # Corbels under the cornice.
    for i in range(12):
        q = -x + 0.3 + (wide - 0.6) * i / 11
        cd.box(s, q - 0.09, q + 0.09, -y - 0.16, -y, top - 0.36, top - 0.1, cd.QUOIN, 0.03)
    cd.door(s, w, -1.9, -y, 1.35, 2.5)
    cd.lantern(s, w, -0.75, -y, 1.95)
    cd.lantern(s, w, -3.05, -y, 1.95)
    arched(s, w, 1.35, -y, 1.0, 2.1, 1.8, twin=True, lattice=True)
    for i, q in enumerate((-2.35, 0.1)):
        arched(s, w, q, -y, h1 + 0.75, 1.75, 1.75, twin=True, flowers=(cd.WHITE, cd.RED)[i], seed=11 + i)
    for deg, off in ((90, x), (-90, x), (180, y)):
        q, g = Soup(), Soup()
        for u in (-1.9, 1.9):
            arched(q, g, u, 0, h1 + 0.85, 0.85, 1.6)
            if deg != 180:
                arched(q, g, u, 0, 1.15, 0.7, 1.3)
        a = math.radians(deg)
        M = cd.turned(deg, math.sin(a) * off, -math.cos(a) * off)
        s.merge(q, M)
        w.merge(g, M)
    cd.roof(s, -x, x, y, top + 0.1, rise, eave=0.35, verge=0.1, finial=(True, True))
    # Stepped gables of stone on both ends.
    for sg in (-1, 1):
        n = 6
        for i in range(n):
            z0, half = top + (rise + 0.5) * i / n, (y + 0.12) * (1 - (i + 0.15) / n)
            cd.box(s, min(sg * (x - 0.05), sg * (x + 0.38)), max(sg * (x - 0.05), sg * (x + 0.38)), -half, half, z0, top + (rise + 0.5) * (i + 1) / n + 0.02, cd.STONE, 0.03)
            for e in (-1, 1):
                cd.box(s, min(sg * (x - 0.1), sg * (x + 0.44)), max(sg * (x - 0.1), sg * (x + 0.44)), e * half - 0.4, e * half + 0.05 * e + 0.3 * (e < 0), top + (rise + 0.5) * (i + 1) / n, top + (rise + 0.5) * (i + 1) / n + 0.12, cd.QUOIN, 0.03)
    # The turret at the corner: it grows out of the wall on rings, looks along the street, wears a tall cap.
    cx, cy, r = x - 0.15, -y + 0.15, 1.2
    m = 8 if light() else 16
    ring = lambda prof, col, sm=True: cd.city_spin(s, prof, m, col, (cx, cy, 0), sm)
    ring([(0.12, h1 - 1.0), (0.42, h1 - 0.6), (0.5, h1 - 0.55), (0.85, h1 - 0.2), (0.93, h1 - 0.15), (r + 0.08, h1 + 0.2)], cd.QUOIN)
    ring([(r, h1 + 0.2), (r, top + 1.1)], cd.STONE)
    for z in (h1 + 0.24, top + 0.0, top + 1.02):
        ring([(r, z), (r + 0.1, z + 0.04), (r + 0.1, z + 0.14), (r, z + 0.18)], cd.QUOIN)
    ring([(r + 0.38, top + 0.98), (r + 0.1, top + 1.9), (0.04, top + 5.1)], cd.SLATE)
    if not light():
        cd.spin(s, [(0.12, 0), (0.06, 0.14), (0.13, 0.28), (0.05, 0.45), (0.001, 1.2)], 8, cd.BRASS, (cx, cy, top + 5.0))
    for deg in (-28, 22, 72):
        q, g = Soup(), Soup()
        arched(q, g, 0, -r - 0.0, h1 + 0.9, 0.62, 1.55, lattice=True)
        s.merge(q, cd.turned(deg, cx, cy))
        w.merge(g, cd.turned(deg, cx, cy))
    cd.dormer(s, w, -1.4, -y + 0.5, top + 0.6, 0.72, 1.2, 1.0, y * 0.7, seed=9)
    cd.chimney(s, -x + 1.3, y * 0.35, top, top + rise + 1.4, 1.1, 0.8)
    cd.ivy(s, -3.72, -y - 0.03, 0, 0.45, 5.9, 181)
    cd.pot(s, 3.0, -y - 0.45, 1.0, 63, cd.RED)
    if not light():
        cd.sign(s, -x + 0.15, -y, h1 + 1.9)
    write("cd-common-f", s, w)


def gallery_g():
    s, w, h = Soup(), Soup(), Soup()
    wide, deep, h1, h2, rise = 10.4, 8.2, 3.1, 2.9, 4.2
    x, y = wide / 2, deep / 2
    f, top = -y + 1.0, h1 + h2
    cd.base(s, -x, x, f, y, h1)
    cd.door(s, w, 0.2, f, 1.25, 2.3)
    cd.lantern(s, w, -0.95, f, 1.8)
    cd.shopfront(s, w, h, 1.5, x - 0.35, f, "fruit", 7)
    for q in (-3.9, -2.1):
        cd.pane(s, w, q, f, 1.0, 1.05, 1.35, (1, 2), stone=True, flowers=cd.RED, seed=71)
    # Upper floor set back behind the gallery.
    cd.box(s, -x, x, f, y, h1, top, cd.PLASTER, 0.03)
    for q in (-3.9, -1.5, 3.7):
        cd.pane(s, w, q, f, h1 + 0.8, 1.15, 1.45, (2, 2))
        cd.shutters(s, q, f, h1 + 0.8, 1.15, 1.45, 3)
    arched(s, w, 1.1, f, h1 + 0.12, 1.0, 2.2, stone=False)
    herring(s, -x + 0.1, x - 0.1, f, h1 + 0.1, h1 + 0.75)
    for q in (-5.05, -2.7, -0.3, 2.3, 5.05):
        cd.timber(s, (q, f - 0.05, h1), (q, f - 0.05, top), 0.22, depth=0.18)
    for deg in (90, -90, 180):
        q, g = Soup(), Soup()
        long, off = (deep - 1.0, x) if deg != 180 else (wide, y)
        for u in (-1.6, 1.6):
            cd.pane(q, g, u, 0, h1 + 0.85, 0.85, 1.25, (1, 2))
        cd.framed(q, long, h1, top, [-2.2, -1.0, 1.0, 2.2], (-1.6, 1.6))
        a = math.radians(deg)
        M = cd.turned(deg, math.sin(a) * off, -math.cos(a) * off + (0.5 if deg != 180 else 0))
        s.merge(q, M)
        w.merge(g, M)
    # The gallery: a floor on beams, turned posts up to the eaves, a carved rail, washing and flowers on it.
    out = -y - 0.02
    cd.box(s, -x, x, out, f, h1 - 0.02, h1 + 0.13, cd.TIMBER_L, 0.03)
    for i in range(9):
        q = -x + 0.2 + (wide - 0.4) * i / 8
        cd.timber(s, (q, out - 0.1, h1 - 0.12), (q, f, h1 - 0.12), 0.18)
        if i % 2 == 0:
            cd.stick(s, (q, out, h1 + 0.1), (q, out, top - 0.1), 0.15, 0.15, cd.TIMBER)
            cd.timber(s, (q, out + 0.12, h1 - 0.2), (q, f, h1 - 0.95), 0.14, cd.TIMBER_L)
            for sg in (-1, 1):
                if abs(q + sg * 0.5) < x:
                    cd.timber(s, (q, out, top - 0.65), (q + sg * 0.5, out, top - 0.15), 0.1, cd.TIMBER_L)
    cd.box(s, -x, x, out - 0.06, out + 0.06, h1 + 0.98, h1 + 1.08, cd.TIMBER, 0.02)
    cd.box(s, -x, x, out - 0.09, out + 0.09, top - 0.16, top + 0.04, cd.TIMBER, 0.02)
    if light():
        cd.quad(s, (-x, out, h1 + 0.2), (x, out, h1 + 0.2), (x, out, h1 + 0.95), (-x, out, h1 + 0.95), (*shade(cd.TIMBER[:3], 0.8), 0.0), (0, -1, 0))
    else:
        for i in range(34):
            q = -x + 0.15 + (wide - 0.3) * i / 33
            cd.spin(s, [(0.03, 0), (0.05, 0.16), (0.025, 0.3), (0.05, 0.5), (0.03, 0.7), (0.03, 0.86)], 5, cd.TIMBER_L, (q, out, h1 + 0.13))
        for a, b, c in ((-4.6, -3.2, cd.RED), (-2.0, -0.6, cd.WHITE), (3.0, 4.6, cd.PINK)):
            cd.box(s, a, b, out - 0.34, out - 0.08, h1 + 0.72, h1 + 0.96, cd.TIMBER_L, 0.02)
            cd.blooms(s, a + 0.04, b - 0.04, out - 0.22, h1 + 1.02, c, int(a * 10) + 90)
        for i, c in enumerate((0xE7DCC8, 0x4C6F8C, 0xC75D7C)):
            a = 0.4 + i * 0.62
            cd.quad(s, (a, out - 0.075, h1 + 0.42), (a + 0.5, out - 0.075, h1 + 0.45), (a + 0.5, out - 0.075, h1 + 1.1), (a, out - 0.075, h1 + 1.1), (*cd.srgb(c), 0.0), (0, -1, 0.1))
    cd.roof(s, -x, x, y, top, rise, eave=0.75, verge=0.6)
    for deg in (90, -90):
        q, g = Soup(), Soup()
        cd.gable(q, g, y, top, rise, 0, seed=4)
        M = cd.turned(deg, math.copysign(x, deg), 0)
        s.merge(q, M)
        w.merge(g, M)
    cd.dormer(s, w, -2.9, -y + 0.75, top + 0.75, 0.95, 1.25, 1.25, y * 0.7, seed=5)
    cd.dormer(s, w, 2.9, -y + 0.75, top + 0.75, 0.95, 1.25, 1.25, y * 0.7, seed=6)
    cd.chimney(s, 0.6, 1.0, top + 1.5, top + rise + 1.2, 1.2, 0.8)
    cd.pot(s, -1.1, f - 0.4, 0.95, 65, cd.PINK)
    cd.bench(s, -3.0, f - 0.4, 2.0)
    write("cd-common-g", s, w, h)


def pair_h():
    s, w = Soup(), Soup()
    wide, deep, h1, h2, rise = 9.0, 8.0, 3.0, 2.8, 4.4
    x, y, jet = wide / 2, deep / 2, 0.4
    f, top = -y + jet, h1 + h2
    cut = 0.6
    cd.base(s, -x, x, f, y, h1)
    # The right part steps forward one storey higher, gable to the street; the left lies along it.
    cd.box(s, -x, cut, f, y, h1, top, cd.PLASTER, 0.03)
    q = Soup()
    a, b = cut, x
    mid, half = (a + b) / 2, (b - a) / 2
    high = top + 0.75
    cd.box(s, a, b, -y, y, h1, high, cd.PLASTER, 0.03)
    cd.framed(q, half * 2, h1, high, [-1.05, 1.05], (0.0,))
    s.merge(q, cd.turned(0, mid, -y))
    arched(s, w, mid, -y, h1 + 0.75, 1.8, 2.0, stone=False, twin=True, lattice=True, flowers=cd.PINK, seed=21)
    q = Soup()
    cd.framed(q, x + cut, h1, top, [-1.35, 0.0, 1.35], (-1.95, 0.65))
    s.merge(q, cd.turned(0, (cut - x) / 2, f))
    for u in (-3.9, -1.3):
        cd.pane(s, w, u, f, h1 + 0.85, 1.1, 1.3, (2, 3), flowers=cd.WHITE if u < -2 else None, seed=22)
        cd.shutters(s, u, f, h1 + 0.85, 1.1, 1.3, 2)
    cd.door(s, w, -2.4, f, 1.2, 2.25)
    cd.hood(s, -2.4, f, 2.5, 1.9, 0.8)
    cd.lantern(s, w, -1.2, f, 1.75)
    arched(s, w, 0.0, f, 1.05, 0.8, 1.45, lattice=True)
    arched(s, w, 2.55, f, 0.95, 2.3, 1.75, twin=True, lattice=True, flowers=cd.RED, seed=23)
    for i in range(6):
        u = a + 0.15 + (b - a - 0.3) * i / 5
        cd.timber(s, (u, -y - 0.05, h1 - 0.05), (u, f, h1 - 0.05), 0.19)
        cd.timber(s, (u, -y + 0.05, h1 - 0.12), (u, f, h1 - 0.62), 0.14, cd.TIMBER_L)
    cd.frieze(s, a, b, -y - 0.02, h1 - 0.16, 0.2)
    for deg in (90, -90, 180):
        q, g = Soup(), Soup()
        hz = high if deg == 90 else top
        long, off = (deep, x) if deg != 180 else (wide, y)
        for u in (-1.7, 1.7):
            cd.pane(q, g, u, 0, h1 + 0.85, 0.85, 1.25, (1, 2))
        cd.framed(q, long, h1, hz, [-2.3, -1.1, 1.1, 2.3], (-1.7, 1.7))
        t = math.radians(deg)
        M = cd.turned(deg, math.sin(t) * off, -math.cos(t) * off)
        s.merge(q, M)
        w.merge(g, M)
    cd.roof(s, -x, cut + 1.0, y - 0.2, top, rise * 0.92, finial=(True, False), cy=0.2)
    r = Soup()
    cd.roof(r, -y, y, half, high, 3.6, eave=0.4, verge=0.5)
    s.merge(r, cd.turned(90, mid, 0))
    for deg, hx, hy, hz, hh, rr in ((0, mid, -y, high, half, 3.6), (180, mid, y, high, half, 3.6), (-90, -x, 0.2, top, y - 0.2, rise * 0.92)):
        q, g = Soup(), Soup()
        cd.gable(q, g, hh, hz, rr, 0, seed=6, window=deg != 0)
        if deg == 0:
            arched(q, g, 0, 0, hz + 0.5, 0.75, 1.2, stone=False)
        M = cd.turned(deg, hx, hy)
        s.merge(q, M)
        w.merge(g, M)
    cd.dormer(s, w, -2.2, f + 0.3, top + 0.45, 0.8, 1.2, 1.05, y * 0.7, seed=8)
    cd.chimney(s, -3.3, 1.4, top + 1.0, top + rise + 0.9)
    cd.ivy(s, -x + 0.35, f - 0.05, 0, 0.7, 2.7, 191)
    cd.pot(s, -3.45, f - 0.4, 0.9, 67, cd.WHITE)
    cd.bench(s, 0.4, f - 0.42, 1.3)
    write("cd-common-h", s, w)


def make():
    import caldrath_city as city

    cd.city_spin = city._spin
    houses = (tall_e, guild_f, gallery_g, pair_h)
    for h in houses:
        h()
    for h in houses:
        city.lite(h)
    city.block("cd-common-e", -3.5, 3.5, -3.8, 3.8, 3.1, 8.15, 4.3, across=True)
    city.block("cd-common-f", -4, 4, -4.2, 4.2, 3.4, 6.4, 5.2, more_=lambda s: (city._spin(s, [(1.2, 2.6), (1.2, 7.5)], 6, cd.STONE, (3.85, -4.05, 0)), city._spin(s, [(1.55, 7.4), (0.04, 11.5)], 6, cd.SLATE, (3.85, -4.05, 0))))
    city.block("cd-common-g", -5.2, 5.2, -4.1, 4.1, 3.1, 6.0, 4.2)
    city.block("cd-common-h", -4.5, 4.5, -3.8, 4.0, 3.0, 5.9, 4.1, more_=lambda s: gable_block(s))


def gable_block(s):
    """The part of `h` that looks to the street."""
    a, b, z, rise = 0.6, 4.5, 6.55, 3.6
    m = (a + b) / 2
    for sg in (-1, 1):
        q = m + sg * (b - a) / 2
        cd.quad(s, (q + sg * 0.3, -4.4, z - 0.3), (q + sg * 0.3, 4.2, z - 0.3), (m, 4.2, z + rise), (m, -4.4, z + rise), cd.SLATE, (sg * rise, 0, 2))
    cd.quad(s, (a, -4.0, 3.0), (b, -4.0, 3.0), (b, -4.0, z), (a, -4.0, z), cd.PLASTER, (0, -1, 0))
    s.add(np.array([(a, -4.0, z), (b, -4.0, z), (m, -4.0, z + rise)]), [[0, 1, 2]], cd.PLASTER, n=np.tile([0, -1.0, 0], (3, 1)))
