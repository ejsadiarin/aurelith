"""Emberwick's houses. They stand whatever hits them (the healing world), so they are free to be
curved, overgrown and full of small things: no closed parts, no slicing.

Each returns (solid soup, lit soup, extras). Metres; the front looks along -y; the origin is the
middle of the footprint on the ground. `chimneys` and `lamps` are flat lists of x, y, z.
"""
import math

import numpy as np

import build as B
import kit
from build import GOLD, INK, PLASTER, STONE, STONE_PALE, WOOD, WOOD_DARK, WOOD_PALE, beam, block, gable, house_body, lathe, panel, shade, turnm, window
from kit import Soup, noise, srgb
from plants import tube, unit

TILE = srgb(0xB24E3C)
TILE_WARM = srgb(0xC8643E)
TILE_TEAL = srgb(0x2F7F86)
TILE_PLUM = srgb(0x7E4A6E)
THATCH = srgb(0xD8A95A)
CREAM = srgb(0xF8EAD2)
ROSE = srgb(0xF1D3C2)
SHUTTER = (srgb(0x4E8C84), srgb(0xB5533F), srgb(0x5E77A8))
IVY = (srgb(0x4F8A3C), srgb(0x7FAE46), srgb(0xC98A34), srgb(0xD5532C))
BLOOM = (srgb(0xFFF1EC), srgb(0xFF8FAE), srgb(0xFFC861), srgb(0xE24C4C), srgb(0xC79BFF))


def leaf(s, p, n, size, col, spin):
    """A folded leaf lying on a surface that looks along n."""
    n = unit(np.array(n, float))
    a = np.cross(n, [0, 0, 1.0])
    a = unit(a) if np.linalg.norm(a) > 1e-3 else np.array([1.0, 0, 0])
    b = np.cross(n, a)
    u, w = a * math.cos(spin) + b * math.sin(spin), b * math.cos(spin) - a * math.sin(spin)
    p = np.array(p, float)
    v = np.array([p - w * size, p + u * size * 0.62 + n * size * 0.28, p + w * size, p - u * size * 0.62 + n * size * 0.28])
    c = np.array([np.array(col) * k for k in (0.7, 1.0, 1.18, 0.86)])
    f = np.array([[0, 1, 2], [0, 2, 3]])
    m = np.cross(v[1] - v[0], v[2] - v[0])
    if m @ n < 0:
        f = f[:, ::-1]
    s.add(v, f, c, n=np.tile(unit(n + np.array([0, 0, 0.35])), (4, 1)))


def ivy(s, at, right, n, w, h, seed, thick=1.0, autumn=0.4):
    thick = thick * 1.9
    """Ivy climbing a wall from its foot: `at` = foot centre on the wall face."""
    rnd = np.random.default_rng(seed)
    at, right, n = np.array(at, float), unit(np.array(right, float)), unit(np.array(n, float))
    stems = max(3, int(w * 2.2))
    for q in range(stems):
        x = (rnd.random() - 0.5) * w
        top = h * rnd.uniform(0.45, 1.0) * (1 - 0.5 * abs(x / w * 2) ** 2)
        z, pts = 0.0, []
        while z < top:
            pts.append(at + right * x + np.array([0, 0, z]) + n * 0.03)
            z += 0.2
            x += rnd.normal() * 0.09
        if len(pts) < 3:
            continue
        tube(s, np.array(pts[::2] + [pts[-1]]), np.full(len(pts[::2]) + 1, 0.016), (shade(WOOD_DARK, 0.8), WOOD), 3, lump=0, tip=False)
        for p in pts:
            for _ in range(int(3 * thick)):
                k = IVY[rnd.integers(2, 4)] if rnd.random() < autumn else IVY[rnd.integers(0, 2)]
                leaf(s, p + right * rnd.normal() * 0.13 + np.array([0, 0, rnd.normal() * 0.1]) + n * rnd.uniform(0.02, 0.1), n + rnd.normal(size=3) * 0.3, rnd.uniform(0.09, 0.16), k, rnd.uniform(0, 6))


def blooms(s, pts, seed=1, r=0.065):
    """Flowers and greens over window boxes."""
    rnd = np.random.default_rng(seed)
    for i, p in enumerate(pts):
        p = np.array(p, float)
        leaf(s, p - np.array([0, 0.02, 0.05]), (rnd.normal() * 0.4, -0.7, 0.6), 0.1, IVY[i % 2], rnd.uniform(0, 6))
        if i % 3 == 0:
            leaf(s, p + np.array([0, -0.12, -0.12]), (0, -1, 0.1), 0.1, IVY[(i // 3) % 2], 1.5)
        if i % 2:
            continue
        c = np.array(BLOOM[(seed + i // 6) % 5])
        n = unit(np.array([rnd.normal() * 0.35, -0.6, 0.8]))
        a = unit(np.cross(n, [0, 0, 1.0]))
        b = np.cross(n, a)
        e = np.linspace(0, math.tau, 6)[:-1]
        ring = p + r * (np.cos(e)[:, None] * a + np.sin(e)[:, None] * b)
        v = np.concatenate([[p + n * 0.03], ring])
        f = np.array([[0, 1 + k, 1 + (k + 1) % 5] for k in range(5)])
        if np.cross(v[1] - v[0], v[2] - v[0]) @ n < 0:
            f = f[:, ::-1]
        s.add(v, f, np.concatenate([[np.array(srgb(0xFFC23A))], np.tile(c, (5, 1))]), n=np.tile(n, (6, 1)))


def stones(s, P, w, h, y, seed, col=STONE_PALE, share=0.45, z0=0.1):
    """Cut stones showing through a wall's face (`P` maps wall x, out, z)."""
    rnd = np.random.default_rng(seed)
    z, row = z0, 0
    while z < h - 0.12:
        rh = rnd.uniform(0.24, 0.34)
        x = -w / 2 + (0.0 if row % 2 else -0.2)
        while x < w / 2:
            l = rnd.uniform(0.34, 0.72)
            a, b = max(x, -w / 2), min(x + l, w / 2)
            edge = a <= -w / 2 + 0.01 or b >= w / 2 - 0.01
            if b - a > 0.16 and (edge or rnd.random() < share):
                p, t = P((a + b) / 2, y, z + rh / 2)
                block(s, p, (b - a - 0.035, 0.1, rh - 0.035), shade(col, rnd.uniform(0.74, 1.04)), t, 0.03, seed=int(rnd.integers(1000)))
            x += l
        z += rh
        row += 1


def face(at, turn):
    """Wall coordinates → world: x along the wall, `out` from the house middle, z up."""
    R = turnm(turn)
    at = np.array(at, float)
    return lambda x, out, z: (at + R @ np.array([x, -out, z]), turn)


def pane(s, g, F, x, out, z, w, h, box=None, shutters=None, frame=WOOD_DARK):
    p, t = F(x, out, z)
    mine = [] if box is not None else None
    window(s, g, p, w, h, t, mine, frame)
    if box is not None:
        # Flowers are made for a wall that looks along -y; turn them with theirs.
        if abs(t) < 1e-6:
            box.extend(mine)
    if shutters is not None:
        for q in (-1, 1):
            c, _ = F(x + q * (w * 0.72 + 0.12), out + 0.05, z)
            block(s, c, (w * 0.42, 0.06, h + 0.1), shutters, t, 0.02)
            for k in range(4):
                c, _ = F(x + q * (w * 0.72 + 0.12), out + 0.09, z + (k - 1.5) * h * 0.22)
                block(s, c, (w * 0.34, 0.03, h * 0.1), shade(shutters, 0.82), t, 0.01)


def door(s, g, F, x, out, z, col=srgb(0x8A4632), w=1.05, h=2.05, arch=True, step=True):
    c, t = F(x, out + 0.02, z + h / 2)
    for k in range(4):
        q, _ = F(x + (k - 1.5) * w / 4, out + 0.03, z + h / 2)
        block(s, q, (w / 4 - 0.015, 0.09, h), shade(col, 0.92 + 0.1 * (k % 2)), t, 0.015)
    for k in (0.24, 0.76):
        q, _ = F(x, out + 0.09, z + h * k)
        block(s, q, (w, 0.03, 0.09), INK, t, 0.01)
    q, _ = F(x + w * 0.32, out + 0.13, z + h * 0.48)
    lathe(s, [(0, -0.05), (0.05, 0), (0, 0.05)], 7, GOLD, q)
    q, _ = F(x, out + 0.1, z + h * 0.74)
    block(g, q, (0.34, 0.04, 0.34), (1, 1, 1), t, 0)
    for sx in (-1, 1):
        q, _ = F(x + sx * (w / 2 + 0.09), out + 0.06, z + h / 2 + 0.05)
        block(s, q, (0.17, 0.24, h + 0.12), WOOD_DARK, t, 0.03)
    q, _ = F(x, out + 0.08, z + h + 0.12)
    block(s, q, (w + 0.5, 0.3, 0.2), WOOD_DARK, t, 0.04)
    if step:
        for k in range(2):
            q, _ = F(x, out + 0.42 - k * 0.2, z - 0.3 + k * 0.15)
            block(s, q, (w + 0.8 - k * 0.3, 0.9 - k * 0.3, 0.2), STONE_PALE, t, 0.05, wob=0.02, seed=k)


def porch(s, F, x, out, z, w, col, reach=1.1, posts=False):
    """A shingled little roof on braces over a door."""

    def surf(u, v):
        p = [F(0, 0, 0)[0], F(1, 0, 0)[0] - F(0, 0, 0)[0], F(0, 1, 0)[0] - F(0, 0, 0)[0]]
        xx, oo = x + (u - 0.5) * w, out - 0.05 + v * reach
        zz = z + 0.62 - v * 0.5 - 0.16 * v * v + 0.1 * v ** 5
        q = p[0] + xx[..., None] * p[1] + oo[..., None] * p[2]
        return q[..., 0], q[..., 1], q[..., 2] + zz

    panel(s, surf, 40, 26, col, 0.07, (int(w * 4.4), 5), 0.045, vary=0.2)
    for q in (-1, 1):
        a, _ = F(x + q * (w / 2 - 0.12), out, z - 0.55)
        b, _ = F(x + q * (w / 2 - 0.12), out + reach * 0.8, z + 0.08)
        if posts:
            c, _ = F(x + q * (w / 2 - 0.12), out + reach * 0.86, -0.1)
            beam(s, c, (b[0], b[1], b[2]), 0.13, WOOD_DARK)
        beam(s, a, b, 0.09, WOOD_DARK)


def chimney(s, x, y, z0, z1, size=0.8, seed=1):
    rnd = np.random.default_rng(seed)
    z, k = z0, 0
    while z < z1:
        h = 0.3
        block(s, (x, y, z + h / 2), (size * (1.0 + 0.04 * (k % 2)), size * (1.0 + 0.04 * ((k + 1) % 2)), h - 0.02), shade(STONE, rnd.uniform(0.8, 1.08)), 0, 0.04, wob=0.02, seed=k)
        z += h
        k += 1
    block(s, (x, y, z1 + 0.08), (size * 1.28, size * 1.28, 0.18), STONE_PALE, 0, 0.05)
    for q in (-0.18, 0.18):
        lathe(s, [(0.12, 0), (0.15, 0.3), (0.12, 0.34), (0.09, 0.34)], 9, TILE_WARM, (x + q * size, y, z1 + 0.16))
    return [x, y, z1 + 0.55]


def dormer(s, g, x, y, z, w, h, depth, col, turn=0.0, walls=CREAM):
    """A window with a little roof of its own, looking along -y before `turn`."""
    R = turnm(turn)
    at = np.array([x, y, z])
    c = at + R @ np.array([0, depth / 2, 0])
    house_body(s, c, w, depth, h, turn, w * 0.55, 0.12, 0.05, walls)
    gable(s, c + np.array([0, 0, h]), w, depth + 0.2, w * 0.55, col, 0.22, (max(5, int(w * 4.4)), 4), turn, 0.03, thick=0.08)
    F = face(at, turn)
    pane(s, g, F, 0, 0.0, h * 0.55, w * 0.56, h * 0.62)


def wood_pile(s, x, y, w=1.5, h=0.8, turn=0.0, seed=1):
    rnd = np.random.default_rng(seed)
    R = turnm(turn)
    rows = int(h / 0.17)
    for q in range(rows):
        for k in range(int(w / 0.19) - q % 2):
            c = np.array([x, y, 0.1 + q * 0.165]) + R @ np.array([-w / 2 + 0.1 + k * 0.19 + 0.095 * (q % 2), 0, 0])
            d = R @ np.array([0, 0.34 + rnd.uniform(-0.04, 0.04), 0])
            r = rnd.uniform(0.075, 0.095)
            tube(s, np.array([c - d, c + d]), [r, r], (shade(WOOD, 0.8), WOOD_PALE), 6, lump=0.03, tip=False)
            for e in (-1, 1):
                a = np.linspace(0, math.tau, 7)[:-1]
                v = np.concatenate([[c + d * e * 1.005], c + d * e + r * (np.cos(a)[:, None] * (R @ np.array([1.0, 0, 0])) + np.sin(a)[:, None] * np.array([0, 0, 1.0]))])
                f = np.array([[0, 1 + i, 1 + (i + 1) % 6] for i in range(6)])
                if np.cross(v[1] - v[0], v[2] - v[0]) @ (d * e) < 0:
                    f = f[:, ::-1]
                s.add(v, f, srgb(0xE2B884), n=np.tile(unit(d * e), (7, 1)))


def eave_lights(s, g, a, b, sag, n):
    c, d, pts = B.string_lights(a, b, sag, n, 0.06)
    s.merge(c)
    g.merge(d)
    return pts


def tail(s, g, box, chimneys, lamps, seed=1):
    if box:
        blooms(s, box, seed)
    return s, g, dict(chimneys=[float(v) for p in chimneys for v in p], lamps=[float(v) for p in lamps for v in p])


def cottage_a():
    """Timber and plaster: a hall across, a tall gabled front wing, dormer and porch."""
    s, g, box = Soup(), Soup(), []
    house_body(s, (0.5, 0.5, 0), 4.2, 6.4, 2.7, math.pi / 2, 2.5)
    gable(s, (0.5, 0.5, 2.7), 4.2, 6.4, 2.5, TILE, 0.55, (26, 11), math.pi / 2, 0.2)
    house_body(s, (-1.25, -1.0, 0), 3.1, 3.4, 2.95, 0, 2.75)
    gable(s, (-1.25, -0.4, 2.95), 3.1, 4.6, 2.75, shade(TILE, 1.06), 0.5, (18, 11), 0, 0.12)
    A = face((-1.25, -1.0, 0), 0)
    H = face((0.5, 0.5, 0), 0)
    pane(s, g, A, 0, 1.72, 1.7, 1.55, 1.25, box, None)
    pane(s, g, A, 0, 1.72, 3.75, 0.8, 0.95, box, None)
    for q in (-1, 1):
        a, _ = A(q * 1.4, 1.72, 2.85)
        b, _ = A(q * 0.62, 1.72, 4.1)
        beam(s, a, b, (0.08, 0.13), WOOD_DARK)
    door(s, g, H, 1.05, 2.1, 0.35)
    porch(s, H, 1.05, 2.1, 2.55, 1.9, TILE_WARM)
    pane(s, g, H, 2.45, 2.1, 1.6, 0.8, 1.05, box, SHUTTER[0])
    L, R_, K = face((0.5, 0.5, 0), -math.pi / 2), face((0.5, 0.5, 0), math.pi / 2), face((0.5, 0.5, 0), math.pi)
    pane(s, g, R_, 0, 3.2, 1.6, 1.0, 1.1, None, SHUTTER[0])
    pane(s, g, R_, 0, 3.2, 3.7, 0.7, 0.8)
    pane(s, g, L, -0.6, 3.2, 1.6, 0.8, 1.0)
    for x in (-1.6, 1.2):
        pane(s, g, K, x, 2.1, 1.6, 0.9, 1.05, None, SHUTTER[0])
    dormer(s, g, 1.9, -0.95, 3.15, 1.15, 1.0, 1.6, shade(TILE, 1.08))
    c = chimney(s, 2.6, 1.3, 2.4, 5.8)
    ivy(s, (3.72, 1.6, 0), (0, 1, 0), (1, 0, 0), 1.9, 3.4, 3)
    ivy(s, (-2.6, -2.74, 0), (1, 0, 0), (0, -1, 0), 0.8, 2.9, 4)
    B.barrel(s, (3.3, -2.1, 0), 0.36, 0.85)
    B.pumpkin(s, (-0.1, -3.3, 0), 0.3, srgb(0xF2791D), 1)
    B.pumpkin(s, (0.35, -3.1, 0), 0.2, srgb(0xF7A031), 2)
    wood_pile(s, 1.6, 3.0, 1.9, 0.9, 0, 2)
    pts = eave_lights(s, g, (-2.95, -2.95, 2.75), (0.5, -2.95, 2.75), 0.35, 7)
    return tail(s, g, box, [c], [(-1.25, -3.3, 1.7), (1.5, -2.6, 2.1), pts[3]], 1)


def cottage_b():
    """Stone below, plaster above, teal roofs, a round stair turret with a pointed hat."""
    s, g, box = Soup(), Soup(), []
    house_body(s, (0.2, 0.2, 0), 4.6, 5.4, 2.6, math.pi / 2, 2.9, plaster=ROSE)
    gable(s, (0.2, 0.2, 2.6), 4.6, 5.4, 2.9, TILE_TEAL, 0.55, (23, 12), math.pi / 2, 0.22)
    F, K = face((0.2, 0.2, 0), 0), face((0.2, 0.2, 0), math.pi)
    L, R_ = face((0.2, 0.2, 0), -math.pi / 2), face((0.2, 0.2, 0), math.pi / 2)
    for f, w, y, sd in ((F, 5.4, 2.32, 1), (K, 5.4, 2.32, 2), (L, 4.6, 2.72, 3), (R_, 4.6, 2.72, 4)):
        stones(s, f, w, 1.35, y, sd, share=0.75, z0=0.2)
    # Turret at the front corner.
    tx, ty = -2.35, -1.9
    lathe(s, [(1.36, -0.3), (1.32, 0.5), (1.2, 0.62), (1.18, 3.7), (1.32, 3.85), (1.32, 4.05)], 16, CREAM, (tx, ty, 0), wob=0.015)
    for z in (0.62, 2.3, 3.72):
        lathe(s, [(1.22, z), (1.27, z + 0.08), (1.22, z + 0.16)], 16, WOOD_DARK, (tx, ty, 0))
    T = lambda a: face((tx, ty, 0), a)
    rnd = np.random.default_rng(4)
    for i in range(34):
        a, z = rnd.uniform(0, math.tau), rnd.uniform(0.7, 1.9)
        p, t = T(a)(0, 1.19, z)
        block(s, p, (rnd.uniform(0.24, 0.42), 0.09, 0.24), shade(STONE_PALE, rnd.uniform(0.75, 1.0)), t, 0.03, seed=i)

    def hat(u, v):
        a = u * math.tau
        q = 1.72 * (v ** 0.9) * (1 + 0.1 * v ** 8)
        return np.cos(a) * q + tx, np.sin(a) * q + ty, 3.95 + 2.9 * (1 - v) ** 1.2

    panel(s, hat, 80, 40, shade(TILE_TEAL, 1.08), 0.08, (22, 11), 0.05, seed=4, vary=0.18)
    lathe(s, [(0.09, 6.8), (0.13, 6.95), (0.04, 7.1), (0.02, 7.7), (0, 7.8)], 8, GOLD, (tx, ty, 0))
    for a, z in ((-0.35, 1.7), (-0.35, 3.05), (-1.6, 3.05), (0.7, 3.05)):
        pane(s, g, T(a), 0, 1.2, z, 0.55, 0.85)
    door(s, g, F, 0.5, 2.32, 0.35, srgb(0x2F6F78))
    porch(s, F, 0.5, 2.32, 2.5, 1.9, shade(TILE_TEAL, 1.1))
    pane(s, g, F, 1.95, 2.32, 1.65, 0.95, 1.05, box, SHUTTER[1])
    pane(s, g, R_, 0.0, 2.72, 1.7, 1.2, 1.1, None, SHUTTER[1])
    pane(s, g, R_, 0.0, 2.72, 3.6, 0.75, 0.9)
    pane(s, g, L, -0.9, 2.72, 1.7, 0.9, 1.05)
    for x in (-1.4, 1.2):
        pane(s, g, K, x, 2.32, 1.65, 0.9, 1.05, None, SHUTTER[1])
    dormer(s, g, 1.5, -1.45, 3.1, 1.1, 0.95, 1.5, shade(TILE_TEAL, 1.12))
    c = chimney(s, 2.0, 1.2, 2.6, 6.1, 0.75, 3)
    ivy(s, (tx - 0.3, ty - 1.22, 0), (1, 0, 0.0), (-0.25, -1, 0), 1.3, 3.5, 7, 1.0, 0.65)
    ivy(s, (2.93, -1.4, 0), (0, 1, 0), (1, 0, 0), 1.2, 2.6, 8, 1.0, 0.65)
    B.barrel(s, (2.6, -2.75, 0), 0.36, 0.85)
    B.pumpkin(s, (1.55, -2.9, 0), 0.26, srgb(0xF7A031), 3)
    return tail(s, g, box, [c], [(0.9, -3.0, 2.1), (tx, ty - 1.9, 3.0), (2.2, -2.9, 1.6)], 2)


def cottage_c():
    """Long and low under thick thatch that bends over its windows."""
    s, g, box = Soup(), Soup(), []
    house_body(s, (0, 0.2, 0), 4.2, 7.6, 2.35, math.pi / 2, 0, plaster=CREAM)
    F, K = face((0, 0.2, 0), 0), face((0, 0.2, 0), math.pi)
    L, R_ = face((0, 0.2, 0), -math.pi / 2), face((0, 0.2, 0), math.pi / 2)
    stones(s, L, 4.2, 2.2, 3.82, 5, share=0.5, z0=0.2)
    stones(s, R_, 4.2, 2.2, 3.82, 6, share=0.5, z0=0.2)
    brows = (-2.3, 1.9)

    def thatch(side):
        def surf(u, v):
            # Hipped ends: the ridge is shorter than the eaves.
            half = 3.8 * (0.62 + 0.38 * v) + 0.62 * v
            x = (u * 2 - 1) * half
            out = 2.75 * v
            z = 5.15 - 3.05 * v ** 1.12 + 0.12 * np.sin(u * math.pi * 2.0) * (1 - v)
            for b in brows:
                z = z + 0.62 * np.exp(-((x - b) / 0.72) ** 2) * np.clip((v - 0.35) / 0.65, 0, 1) ** 1.4 * (1 if side < 0 else 0)
            return x, 0.2 + side * out, z

        return surf

    def hip(side):
        def surf(u, v):
            w = 2.75 * v
            y = (u * 2 - 1) * w * 1.0
            x = side * (3.8 * 0.62 + (3.8 * 0.38 + 0.62) * v)
            return x + 0 * u, 0.2 + y, 5.15 - 3.05 * v ** 1.12

        return surf

    def straw(surf, nu, nv, seed):
        U, V = np.meshgrid(np.linspace(0, 1, nu), np.linspace(0, 1, nv))
        P = np.stack(surf(U, V), -1)
        f = B.grid_faces(nu, nv)
        n = B.normals(P.reshape(-1, 3), f).reshape(P.shape)
        if n[..., 2].mean() < 0:
            n, f = -n, f[:, ::-1]
        lump = 0.05 * noise(np.stack([U * 34, V * 5], -1).reshape(-1, 2), 1.0, seed).reshape(U.shape)
        course = np.abs(((V * 5) % 1) - 0.0)
        Q = P + n * (0.34 + lump + 0.05 * course)[..., None]
        t = 0.86 + 0.3 * noise(np.stack([U * 60, V * 3.2], -1).reshape(-1, 2), 1.0, seed + 1).reshape(U.shape) + 0.12 * course
        c = np.array(THATCH) * t[..., None]
        nn = B.normals(Q.reshape(-1, 3), f)
        s.add(Q.reshape(-1, 3), f, c.reshape(-1, 3), n=nn)
        # The thick cut edge at the eaves and its underside.
        a, b = Q[-1], P[-1] - n[-1] * 0.06
        k = np.arange(nu - 1)
        v = np.concatenate([a, b, P[-3]])
        q = np.stack([k, k + 1, nu + k + 1, nu + k], 1)
        r = np.stack([nu + k, nu + k + 1, 2 * nu + k + 1, 2 * nu + k], 1)
        cen = np.array([0, 0.2, 2.5])
        for ff, want in ((q, None), (r, np.array([0, 0, -1.0]))):
            m = np.cross(v[ff[:, 1]] - v[ff[:, 0]], v[ff[:, 2]] - v[ff[:, 0]])
            aim = want if want is not None else (v[ff[:, 0]] - cen) * np.array([1, 1, 0])
            if (m * aim).sum() < 0:
                ff = ff[:, ::-1]
            s.add(v, ff, np.array(THATCH) * (0.62 if want is None else 0.42), n=B.normals(v, ff))

    straw(thatch(-1), 58, 14, 1)
    straw(thatch(1), 40, 12, 2)
    straw(hip(-1), 26, 12, 3)
    straw(hip(1), 26, 12, 4)
    # Rolls down the four corners, where the sheets meet.
    v = np.linspace(0, 1, 9)
    for sx in (-1, 1):
        for sy in (-1, 1):
            tube(s, np.stack([sx * (3.8 * (0.62 + 0.38 * v) + 0.62 * v + 0.12), 0.2 + sy * (2.75 * v + 0.1), 5.15 - 3.05 * v ** 1.12 + 0.2], 1), np.linspace(0.3, 0.36, 9), (shade(THATCH, 0.62), shade(THATCH, 0.98)), 9, lump=0.1)
    # Ridge roll, bound down.
    u = np.linspace(-1, 1, 13)
    tube(s, np.stack([u * 2.55, 0.2 + 0 * u, 5.5 + 0.06 * np.cos(u * 6)], 1), np.full(13, 0.2), (shade(THATCH, 0.55), shade(THATCH, 0.85)), 8, lump=0.12)
    door(s, g, F, -0.2, 2.12, 0.35, srgb(0x5E77A8))
    for x in brows:
        pane(s, g, F, x, 2.12, 1.55, 1.15, 1.05, box, SHUTTER[2])
    for x in (-2.4, 0.2, 2.5):
        pane(s, g, K, x, 2.12, 1.5, 0.9, 0.95)
    pane(s, g, L, 0, 3.86, 1.5, 0.9, 0.95)
    pane(s, g, R_, 0, 3.86, 1.5, 0.9, 0.95)
    c = chimney(s, 3.0, 0.9, 1.0, 5.9, 0.95, 5)
    ivy(s, (3.55, -1.94, 0), (1, 0, 0), (0, -1, 0), 0.7, 2.2, 11, 1.0, 0.3)
    ivy(s, (-3.88, 0.9, 0), (0, 1, 0), (-1, 0, 0), 1.6, 2.2, 12, 1.0, 0.3)
    # A bench by the door, pumpkins, a barrel.
    for x in (0.8, 1.35):
        block(s, (x, -2.45, 0.2), (0.1, 0.34, 0.42), WOOD, 0, 0.02)
    block(s, (1.08, -2.45, 0.44), (1.0, 0.42, 0.07), WOOD_PALE, 0, 0.02)
    B.pumpkin(s, (1.05, -2.45, 0.46), 0.17, srgb(0xF7A031), 6)
    B.barrel(s, (-3.4, -2.45, 0), 0.38, 0.9)
    wood_pile(s, -3.95 - 0.3, -0.9, 1.6, 0.95, math.pi / 2, 7)
    return tail(s, g, box, [c], [(-0.2, -2.9, 2.0), (-2.3, -2.9, 1.5), (1.9, -2.9, 1.5)], 3)


def inn():
    """Two storeys, three gables, a balcony on posts, a sign and lights along the eaves."""
    s, g, box = Soup(), Soup(), []
    B.block(s, (0, 0, 0.1), (9.7, 7.0, 0.7), STONE, 0, 0.08)
    block(s, (0, 0, 1.6), (9.1, 6.4, 2.7), srgb(0xD8C6B0), 0, 0.03)
    F, K = face((0, 0, 0), 0), face((0, 0, 0), math.pi)
    L, R_ = face((0, 0, 0), -math.pi / 2), face((0, 0, 0), math.pi / 2)
    for f, w, y, sd in ((F, 9.1, 3.22, 1), (K, 9.1, 3.22, 2), (L, 6.4, 4.57, 3), (R_, 6.4, 4.57, 4)):
        stones(s, f, w, 2.95, y, sd, share=0.62, z0=0.45)
    # The jettied floor above.
    block(s, (0, -0.1, 3.05), (9.9, 7.3, 0.26), WOOD_DARK, 0, 0.05)
    for x in np.linspace(-4.6, 4.6, 12):
        block(s, (x, -3.65, 2.98), (0.16, 0.5, 0.2), WOOD, 0, 0.03)
    house_body(s, (0, -0.1, 3.15), 6.9, 9.5, 2.45, math.pi / 2, 3.2, foot=0.06)
    gable(s, (0, -0.1, 5.6), 6.9, 9.5, 3.2, TILE_PLUM, 0.65, (38, 15), math.pi / 2, 0.25)
    for x in (-2.85, 2.85):
        house_body(s, (x, -2.2, 3.15), 2.9, 3.4, 2.55, 0, 2.4, foot=0.06)
        gable(s, (x, -1.6, 5.7), 2.9, 4.8, 2.4, shade(TILE_PLUM, 1.1), 0.42, (16, 9), 0, 0.1)
        U = face((x, -2.2, 0), 0)
        pane(s, g, U, 0, 1.72, 4.45, 1.25, 1.15, box, None)
        pane(s, g, U, 0, 1.72, 6.45, 0.7, 0.8)
        for q in (-1, 1):
            a, _ = U(q * 1.35, 1.72, 5.6)
            b, _ = U(q * 0.55, 1.72, 7.0)
            beam(s, a, b, (0.08, 0.13), WOOD_DARK)
            for zz in (3.35, 5.0):
                a, _ = U(q * 1.4, 1.72, zz)
                b, _ = U(q * 0.95, 1.72, zz + 0.55)
                beam(s, a, b, (0.07, 0.11), WOOD_DARK)
    dormer(s, g, 0, -2.4, 6.25, 1.3, 1.1, 2.0, shade(TILE_PLUM, 1.12))
    # Balcony between the wings, over the door.
    U = face((0, -0.1, 0), 0)
    block(s, (0, -4.05, 3.1), (2.7, 1.3, 0.14), WOOD_PALE, 0, 0.03)
    for x in np.linspace(-1.25, 1.25, 9):
        block(s, (x, -4.62, 3.62), (0.07, 0.07, 0.9), WOOD, 0, 0.01)
    block(s, (0, -4.62, 4.1), (2.7, 0.14, 0.1), WOOD_DARK, 0, 0.03)
    for x in (-1.25, 1.25):
        beam(s, (x, -4.5, -0.1), (x, -4.5, 3.1), 0.16, WOOD_DARK)
    box.extend([(x, -4.72 + 0.1 * math.sin(i * 3), 4.18 + 0.05 * math.cos(i * 5)) for i, x in enumerate(np.linspace(-1.2, 1.2, 26))])
    door(s, g, face((0, -0.1, 0), 0), 0, 3.4, 3.15, srgb(0x7E4A3A), 1.0, 1.95, step=False)
    door(s, g, F, 0, 3.22, 0.42, srgb(0x9A5236), 1.35, 2.2)
    for x in (-2.9, 2.9):
        pane(s, g, F, x, 3.24, 1.75, 1.7, 1.3, box, SHUTTER[1])
    for x in (-3.0, 0.0, 3.0):
        pane(s, g, K, x, 3.24, 1.75, 1.1, 1.15, None, SHUTTER[1])
        pane(s, g, K, x, 3.36, 4.45, 1.0, 1.1)
    for f in (L, R_):
        for x in (-1.5, 1.5):
            pane(s, g, f, x, 4.59, 1.75, 1.0, 1.15, None, SHUTTER[1])
            pane(s, g, f, x, 4.77, 4.45, 0.95, 1.1)
        pane(s, g, f, 0, 4.77, 6.7, 0.9, 1.0)
    # The sign: a gold sun on a bracket, with its own lamp.
    beam(s, (1.75, -3.3, 2.75), (1.75, -4.55, 2.75), 0.09, INK)
    block(s, (1.75, -4.1, 2.2), (0.09, 0.95, 0.75), WOOD_DARK, 0, 0.04)
    for sx in (-1, 1):
        lathe_side(s, (1.75 + sx * 0.06, -4.1, 2.2), 0.25, GOLD, sx)
    c1 = chimney(s, -3.6, 1.4, 5.0, 9.4, 1.0, 6)
    c2 = chimney(s, 3.5, 1.2, 5.0, 8.9, 0.9, 7)
    ivy(s, (-4.7, -1.0, 0), (0, 1, 0), (-1, 0, 0), 2.6, 3.0, 21, 1.0, 0.5)
    ivy(s, (4.2, -3.34, 0), (1, 0, 0), (0, -1, 0), 0.9, 2.9, 22, 1.2, 0.5)
    ivy(s, (-1.7, -3.34, 0), (1, 0, 0), (0, -1, 0), 0.6, 2.8, 23, 1.0, 0.5)
    for x, y, r in ((-4.2, -4.0, 0.42), (-3.4, -4.15, 0.36)):
        B.barrel(s, (x, y, 0), r, 1.0)
    B.pumpkin(s, (-1.3, -4.9, 0), 0.32, srgb(0xF2791D), 8)
    B.pumpkin(s, (1.35, -4.95, 0), 0.26, srgb(0xF7A031), 9)
    # Two tables outside.
    for x in (3.0, 4.6):
        lathe(s, [(0.28, 0), (0.08, 0.06), (0.07, 0.68), (0.5, 0.7), (0.52, 0.76), (0, 0.77)], 12, WOOD_PALE, (x, -4.9, 0))
        for q in range(3):
            a = q * 2.1 + x
            lathe(s, [(0.13, 0), (0.17, 0.42), (0.18, 0.46), (0, 0.47)], 9, WOOD, (x + math.cos(a) * 0.78, -4.9 + math.sin(a) * 0.78, 0))
    p = eave_lights(s, g, (-4.9, -4.2, 5.7), (-1.35, -4.6, 4.3), 0.3, 8) + eave_lights(s, g, (1.35, -4.6, 4.3), (4.9, -4.2, 5.7), 0.3, 8)
    return tail(s, g, box, [c1, c2], [(0, -4.4, 2.3), (-2.9, -4.0, 1.7), (2.9, -4.0, 1.7), (0, -4.6, 4.6), p[3], p[11]], 4)


def lathe_side(s, at, r, col, sx):
    """A disc with eight rays, looking along ±x."""
    e = np.linspace(0, math.tau, 17)[:-1]
    k = np.where(np.arange(16) % 2, 0.62, 1.0) * r
    v = np.concatenate([[(sx * 0.05, 0, 0)], np.stack([0 * e, np.cos(e) * k, np.sin(e) * k], 1)]) + np.array(at)
    f = np.array([[0, 1 + i, 1 + (i + 1) % 16] for i in range(16)])
    if np.cross(v[1] - v[0], v[2] - v[0])[0] * sx < 0:
        f = f[:, ::-1]
    s.add(v, f, col, n=np.tile([sx, 0, 0.2], (17, 1)))


def chapel():
    """Pale stone, a steep nave, a bell tower with a slender spire, coloured glass."""
    s, g, box = Soup(), Soup(), []
    wall = srgb(0xEFE4D6)
    block(s, (0, 1.2, 0.1), (6.0, 10.2, 0.7), STONE, 0, 0.08)
    block(s, (0, 1.2, 2.35), (5.2, 9.4, 4.2), wall, 0, 0.03)
    for sy in (1,):
        v = np.array([(-2.6, 5.9, 4.4), (2.6, 5.9, 4.4), (0, 5.9, 8.0)])
        s.add(v, [[1, 0, 2]], wall, n=np.tile([0, 1.0, 0], (3, 1)))
    gable(s, (0, 1.4, 4.4), 5.2, 9.2, 3.6, TILE_TEAL, 0.5, (30, 13), 0, 0.1)
    # Buttresses and tall lit windows between them.
    for sx, t in ((-1, -math.pi / 2), (1, math.pi / 2)):
        F = face((0, 1.2, 0), t)
        stones(s, F, 9.4, 4.3, 2.62, 30 + sx, STONE_PALE, 0.22, 0.45)
        for x in (-4.5, -1.55, 1.55, 4.5):
            p, _ = F(x, 2.85, 1.6)
            block(s, p, (0.55, 0.6, 3.0), STONE_PALE, t, 0.06, taper=0.86)
            p, _ = F(x, 2.75, 3.3)
            block(s, p, (0.5, 0.4, 0.6), STONE_PALE, t, 0.08, taper=0.6)
        for x in (-3.0, 0, 3.0):
            pane(s, g, F, x, 2.62, 2.3, 0.85, 2.1, None, None, shade(STONE_PALE, 0.72))
    # Bell tower over the door.
    F = face((0, -3.4, 0), 0)
    block(s, (0, -3.4, 0.1), (3.9, 3.9, 0.8), STONE, 0, 0.08)
    block(s, (0, -3.4, 4.0), (3.2, 3.2, 7.6), wall, 0, 0.04)
    for q in range(4):
        stones(s, face((0, -3.4, 0), q * math.pi / 2), 3.2, 7.6, 1.62, 40 + q, STONE_PALE, 0.2, 0.5)
    block(s, (0, -3.4, 7.9), (3.7, 3.7, 0.3), STONE_PALE, 0, 0.07)
    for sx in (-1, 1):
        for sy in (-1, 1):
            block(s, (sx * 1.4, -3.4 + sy * 1.4, 9.1), (0.42, 0.42, 2.2), STONE_PALE, 0, 0.05)
    block(s, (0, -3.4, 10.3), (3.6, 3.6, 0.28), STONE_PALE, 0, 0.07)
    lathe(s, [(0.0, 9.9), (0.12, 9.85), (0.24, 9.6), (0.3, 9.2), (0.46, 8.85), (0.42, 8.8), (0, 9.0)], 14, GOLD, (0, -3.4, 0))
    beam(s, (-1.4, -3.4, 10.0), (1.4, -3.4, 10.0), 0.16, WOOD_DARK)

    def spire(u, v):
        a = u * math.tau
        q = 2.35 * (v ** 0.95) * (1 + 0.16 * v ** 7)
        # Square at the eaves, round at the tip.
        k = 1 / np.maximum(np.abs(np.cos(a)), np.abs(np.sin(a)))
        q = q * (1 + (np.minimum(k, 1.25) - 1) * v)
        return np.cos(a) * q, np.sin(a) * q - 3.4, 10.4 + 5.6 * (1 - v) ** 1.25

    panel(s, spire, 90, 60, shade(TILE_TEAL, 1.06), 0.09, (24, 18), 0.055, seed=9, vary=0.16)
    lathe(s, [(0.12, 15.85), (0.18, 16.1), (0.06, 16.3), (0.03, 17.2), (0, 17.3)], 9, GOLD, (0, -3.4, 0))
    door(s, g, F, 0, 1.62, 0.5, srgb(0x3F6E7E), 1.4, 2.4)
    pane(s, g, F, 0, 1.62, 4.9, 1.0, 1.7, box, None, shade(STONE_PALE, 0.72))
    ivy(s, (1.0, -5.04, 0), (1, 0, 0), (0, -1, 0), 0.7, 5.5, 31, 1.2, 0.35)
    ivy(s, (-2.66, 3.8, 0), (0, 1, 0), (-1, 0, 0), 2.2, 4.0, 32, 1.0, 0.35)
    return tail(s, g, box, [], [(0, -5.6, 2.6), (-3.4, 1.2, 2.3), (3.4, 1.2, 2.3), (0, -3.4, 9.0)], 5)


def tower():
    """The watchtower: tapering stone, a timber gallery that lights the road, a steep hat."""
    s, g, box = Soup(), Soup(), []
    H = 12.6
    for k in range(4):
        z0, z1 = H * k / 4, H * (k + 1) / 4
        w0, w1 = 4.5 - 0.22 * k, 4.5 - 0.22 * (k + 1)
        block(s, (0, 0, (z0 + z1) / 2), (w0, w0, z1 - z0 + 0.02), srgb(0xD9C9B2), 0, 0.03, taper=w1 / w0)
        for q in range(4):
            F = face((0, 0, z0), q * math.pi / 2)
            stones(s, F, (w0 + w1) / 2, z1 - z0, (w0 + w1) / 4 + 0.03, 50 + k * 4 + q, STONE_PALE, 0.36, 0.05)
        if k:
            block(s, (0, 0, z0), (w0 + 0.2, w0 + 0.2, 0.2), STONE_PALE, 0, 0.05)
    block(s, (0, 0, 0.1), (5.3, 5.3, 0.9), STONE, 0, 0.1)
    F = face((0, 0, 0), 0)
    door(s, g, F, 0, 2.27, 0.5, srgb(0x7E4A3A), 1.2, 2.2)
    porch(s, F, 0, 2.27, 2.85, 2.0, TILE_WARM)
    for q, z in ((0, 5.0), (1, 4.0), (2, 6.4), (3, 7.6), (0, 9.2), (1, 9.8), (2, 10.4)):
        pane(s, g, face((0, 0, 0), q * math.pi / 2), 0.2 * (q - 1), 2.24 - z * 0.026, z, 0.6, 1.1, None, None, shade(STONE_PALE, 0.7))
    # Gallery.
    for q in range(4):
        F = face((0, 0, H), q * math.pi / 2)
        for x in (-1.5, 0, 1.5):
            a, _ = F(x, 1.8, -1.2)
            b, _ = F(x, 2.75, 0.0)
            beam(s, a, b, 0.17, WOOD_DARK)
        for x in np.linspace(-2.6, 2.6, 14):
            p, t = F(x, 2.72, 0.62)
            block(s, p, (0.08, 0.08, 0.9), WOOD, t, 0.01)
        for z in (0.22, 1.08):
            p, t = F(0, 2.72, z)
            block(s, p, (5.6, 0.13, 0.12), WOOD_DARK, t, 0.02)
        p, t = F(0, 1.35, 1.35)
        block(g, p, (1.7, 0.05, 1.3), (1, 1, 1), t, 0)
        for x in (-0.9, -0.3, 0.3, 0.9):
            p, t = F(x, 1.4, 1.35)
            block(s, p, (0.08, 0.08, 1.4), WOOD_DARK, t, 0.01)
    block(s, (0, 0, H + 0.02), (5.7, 5.7, 0.2), WOOD_PALE, 0, 0.04)
    block(s, (0, 0, H + 1.35), (2.66, 2.66, 2.5), CREAM, 0, 0.03)
    for sx in (-1, 1):
        for sy in (-1, 1):
            block(s, (sx * 2.6, sy * 2.6, H + 1.35), (0.2, 0.2, 2.6), WOOD_DARK, 0, 0.03)

    def hat(u, v):
        a = u * math.tau
        k = 1 / np.maximum(np.abs(np.cos(a)), np.abs(np.sin(a)))
        q = 3.15 * v ** 0.92 * (1 + 0.12 * v ** 7) * (1 + (np.minimum(k, 1.32) - 1) * v)
        return np.cos(a) * q, np.sin(a) * q, H + 2.6 + 4.4 * (1 - v) ** 1.3

    panel(s, hat, 90, 60, TILE, 0.09, (30, 15), 0.055, seed=12, vary=0.2)
    lathe(s, [(0.12, H + 6.8), (0.18, H + 7.05), (0.05, H + 7.25), (0.03, H + 8.7), (0, H + 8.8)], 8, GOLD, (0, 0, 0))
    v = np.array([(0, 0, H + 8.6), (1.3, 0.15, H + 8.3), (0.85, 0.05, H + 8.05), (1.25, -0.1, H + 7.75), (0, 0, H + 7.7)])
    for f in ([[0, 1, 2], [0, 2, 4], [2, 3, 4]], [[2, 1, 0], [4, 2, 0], [4, 3, 2]]):
        s.add(v, f, srgb(0xD9382B), n=np.tile([0, -1.0 if f[0][0] == 0 else 1.0, 0.2], (5, 1)))
    ivy(s, (-1.4, -2.3, 0), (1, 0, 0), (0, -1, 0), 1.2, 6.5, 41, 1.2, 0.5)
    ivy(s, (2.28, 0.4, 0), (0, 1, 0), (1, 0, 0), 2.0, 5.0, 42, 1.0, 0.5)
    return tail(s, g, box, [], [(0, -3.2, 2.6), (0, -2.6, H + 1.3), (0, 2.6, H + 1.3), (2.6, 0, H + 1.3), (-2.6, 0, H + 1.3)], 6)


def windmill():
    """A plastered mill on a stone foot with a gallery and a shingled cap; the sails are the game's."""
    s, g, box = Soup(), Soup(), []
    lathe(s, [(3.1, -0.3), (3.0, 1.0), (2.85, 1.15), (2.7, 1.15)], 20, STONE, (0, 0, 0), wob=0.02)
    lathe(s, [(2.62, 1.1), (2.42, 3.2), (2.15, 5.6), (1.92, 8.0)], 20, CREAM, (0, 0, 0))
    rnd = np.random.default_rng(6)
    for i in range(70):
        a, z = rnd.uniform(0, math.tau), rnd.uniform(0.05, 2.3) ** 1.0
        r = 3.0 if z < 1.0 else 2.66 - (z - 1.1) * 0.09
        p, t = face((0, 0, 0), a)(0, r, z)
        block(s, p, (rnd.uniform(0.3, 0.6), 0.1, 0.27), shade(STONE_PALE, rnd.uniform(0.74, 1.02)), t, 0.03, seed=i)
    for k in range(10):
        a = k * math.tau / 10 + 0.31
        p0, _ = face((0, 0, 0), a)(0, 2.5, 1.2)
        p1, _ = face((0, 0, 0), a)(0, 1.96, 7.9)
        beam(s, p0, p1, 0.16, WOOD_DARK)
    for z, r in ((3.3, 2.44), (7.85, 1.97)):
        lathe(s, [(r, z - 0.1), (r + 0.09, z), (r, z + 0.1)], 20, WOOD_DARK)
    # Gallery.
    lathe(s, [(2.2, 3.36), (3.35, 3.4), (3.35, 3.52), (2.2, 3.52)], 20, WOOD_PALE)
    for k in range(20):
        a = k * math.tau / 20
        d = np.array([math.cos(a), math.sin(a), 0])
        beam(s, d * 3.25 + np.array([0, 0, 3.5]), d * 3.25 + np.array([0, 0, 4.35]), 0.07, WOOD)
        if k % 2:
            beam(s, d * 2.45 + np.array([0, 0, 2.4]), d * 3.2 + np.array([0, 0, 3.4]), 0.1, WOOD_DARK)
    lathe(s, [(3.2, 4.33), (3.31, 4.33), (3.31, 4.43), (3.2, 4.43)], 20, WOOD_DARK)
    F = face((0, 0, 0), 0)
    door(s, g, F, 0, 2.98, 0.2, srgb(0x9A5236), 1.15, 2.1)
    porch(s, F, 0, 2.7, 2.5, 1.9, TILE_WARM)
    for a, z, r in ((0, 5.4, 2.18), (1.5, 2.3, 2.5), (1.7, 6.2, 2.08), (3.1, 4.9, 2.24), (4.6, 2.3, 2.5), (4.5, 6.4, 2.06)):
        pane(s, g, face((0, 0, 0), a), 0, r + 0.02, z, 0.7, 0.95)

    def cap(u, v):
        a = u * math.tau
        q = 2.35 * np.sin(np.clip(v, 0, 1) * math.pi / 2) ** 0.85 * (1 + 0.08 * v ** 8)
        return np.cos(a) * q, np.sin(a) * q * (1 + 0.12 * (np.sin(a) < 0)), 7.95 + 2.7 * np.cos(np.clip(v, 0, 1) * math.pi / 2) ** 0.8

    panel(s, cap, 80, 50, TILE_WARM, 0.09, (28, 11), 0.055, seed=14, vary=0.22)
    block(s, (0, -2.1, 8.5), (0.75, 1.5, 0.75), WOOD_DARK, 0, 0.06)
    lathe(s, [(0.09, 10.6), (0.13, 10.75), (0.03, 10.9), (0.02, 11.5), (0, 11.6)], 8, GOLD)
    ivy(s, (-0.2, 2.65, 1.0), (1, 0, 0), (0, 1, 0.05), 1.7, 3.0, 51)
    for i in range(4):
        x, y = 1.9 + 0.55 * (i % 2), -2.9 - 0.4 * (i // 2)
        lathe(s, [(0.24, 0), (0.33, 0.15), (0.31, 0.45), (0.14, 0.6), (0.2, 0.72), (0, 0.66)], 9, srgb(0xE6D3AE), (x, y, 0), wob=0.08, seed=i)
    return tail(s, g, box, [], [(0, -3.6, 2.2), (0, -3.0, 5.4)], 7)


def well():
    s, g, box = Soup(), Soup(), []
    rnd = np.random.default_rng(2)
    lathe(s, [(0.82, 0.8), (0.82, 0.1), (0, 0.1)], 16, shade(INK, 0.8))
    for q in range(4):
        for k in range(12):
            a = (k + 0.5 * (q % 2)) * math.tau / 12
            block(s, (math.cos(a) * 0.98, math.sin(a) * 0.98, 0.02 + q * 0.235), (0.34, 0.5, 0.225), shade(STONE_PALE, rnd.uniform(0.72, 1.03)), a, 0.04, seed=k + q * 12)
    lathe(s, [(0.78, 0.92), (0.8, 1.04), (1.22, 1.04), (1.24, 0.92)], 18, STONE_PALE, wob=0.02)
    for x in (-1.0, 1.0):
        block(s, (x, 0, 1.5), (0.18, 0.18, 2.4), WOOD_DARK, 0, 0.03)
        for y in (-1, 1):
            beam(s, (x, 0, 2.2), (x, y * 0.5, 2.6), 0.08, WOOD_DARK)
    gable(s, (0, 0, 2.6), 1.9, 2.3, 0.85, TILE, 0.28, (12, 5), math.pi / 2, 0.06, thick=0.07)
    tube(s, [(-1.05, 0, 2.05), (1.05, 0, 2.05)], [0.09, 0.09], (WOOD, WOOD_PALE), 9, tip=False)
    tube(s, [(0.2, 0, 2.05), (0.2, 0, 1.5)], [0.02, 0.02], (WOOD_PALE, WOOD_PALE), 4, tip=False)
    lathe(s, [(0.12, 1.18), (0.17, 1.46), (0.15, 1.46), (0.1, 1.2)], 10, WOOD_PALE, (0.2, 0, 0))
    a, b, c = B.lamp_post((0, 0, 0), 0.3)
    lathe(g, [(0, 2.28), (0.09, 2.34), (0.09, 2.5), (0, 2.55)], 6, (1, 1, 1), (-0.6, -0.1, 0))
    ivy(s, (0.3, -1.24, 0), (1, 0, 0), (0, -1, 0), 1.0, 1.0, 61, 1.2, 0.5)
    B.pumpkin(s, (1.4, -0.5, 0), 0.24, srgb(0xF2791D), 4)
    return tail(s, g, box, [], [(-0.6, -0.1, 2.3)], 8)


HOUSES = {"cottage-0": cottage_a, "cottage-1": cottage_b, "cottage-2": cottage_c, "inn-0": inn, "chapel-0": chapel, "tower-0": tower, "windmill-0": windmill, "well-0": well}
