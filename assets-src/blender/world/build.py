"""Things people made: roofs, houses, shrines, towers, bridges, lanterns. And mushrooms and crystals."""
import math

import numpy as np

import kit
from kit import Soup, fbm, noise, place, smooth, srgb
from plants import cards, curve, tube, unit
from stone import grid_faces, normals

WOOD = srgb(0x6B4436)
WOOD_DARK = srgb(0x4A2E2C)
WOOD_PALE = srgb(0xA97C55)
PLASTER = srgb(0xF6E6CF)
STONE = srgb(0xB9B4BC)
STONE_PALE = srgb(0xE4DDD4)
RED = srgb(0xD9382B)
RED_DEEP = srgb(0xA3242A)
INK = srgb(0x2E3048)
TEAL = srgb(0x1F7E88)
TILE_RED = srgb(0xC2543A)
TILE_BLUE = srgb(0x3A67B8)
GOLD = srgb(0xF2B63C)


# 1 = for pictures; 0 = the fewest cuts that still show every tile (the game).
DETAIL = 1.0


def shade(c, k):
    return tuple(x * k for x in c)


def turnm(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1.0]])


def block(soup, at, size, col, turn=0.0, bevel=0.03, tilt=None, wob=0.0, seed=0, taper=1.0, light=0.12):
    """A box with worn arrises; `at` is its centre. Edges are painted lighter, the foot darker."""
    s = np.array(size) / 2
    b = min(bevel, s.min() * 0.45)
    v, n = [], []
    for ax in range(3):
        for sg in (-1, 1):
            o = [k for k in range(3) if k != ax]
            for p, q in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                c = np.zeros(3)
                c[ax] = sg * s[ax]
                c[o[0]] = p * (s[o[0]] - b)
                c[o[1]] = q * (s[o[1]] - b)
                v.append(c)
                m = np.zeros(3)
                m[ax] = sg
                n.append(m)
    v, n = np.array(v), np.array(n)
    f = []
    for k in range(6):
        i = k * 4
        ax, sg = k // 2, 1 if k % 2 else -1
        flip = (sg > 0) != (ax == 1)
        f.append([i, i + 1, i + 2, i + 3] if flip else [i + 3, i + 2, i + 1, i])

    def corner(ax, sg, sx, sy, sz):
        o = [k for k in range(3) if k != ax]
        sig = (sx, sy, sz)
        p, q = sig[o[0]], sig[o[1]]
        return (ax * 2 + (1 if sg > 0 else 0)) * 4 + {(-1, -1): 0, (1, -1): 1, (1, 1): 2, (-1, 1): 3}[(p, q)]

    for a in range(3):  # strips along axis a between the two faces that meet there
        o = [k for k in range(3) if k != a]
        for p in (-1, 1):
            for q in (-1, 1):
                sg = [0, 0, 0]
                sg[o[0]], sg[o[1]] = p, q
                lo, hi = sg[:], sg[:]
                lo[a], hi[a] = -1, 1
                quad = [corner(o[0], p, *lo), corner(o[0], p, *hi), corner(o[1], q, *hi), corner(o[1], q, *lo)]
                e1, e2 = v[quad[1]] - v[quad[0]], v[quad[3]] - v[quad[0]]
                f.append(quad if np.dot(np.cross(e1, e2), np.array(sg)) > 0 else quad[::-1])
    tri = []
    for sx in (-1, 1):
        for sy in (-1, 1):
            for sz in (-1, 1):
                t = [corner(0, sx, sx, sy, sz), corner(1, sy, sx, sy, sz), corner(2, sz, sx, sy, sz)]
                tri.append(t if np.dot(np.cross(v[t[1]] - v[t[0]], v[t[2]] - v[t[0]]), (sx, sy, sz)) > 0 else t[::-1])
    k = v[:, 2] / size[2] + 0.5
    v = v * np.stack([1 + (taper - 1) * k, 1 + (taper - 1) * k, np.ones(24)], 1)
    if wob:
        v = v + wob * np.stack([noise(np.array(at) + v * 1.7, 1.0, seed + i) for i in range(3)], 1)
    c = np.array(col)[None] * (0.88 + 0.16 * k + light * (noise(np.array(at) * 3.1 + n, 1.0, seed)))[:, None]
    R = turnm(turn)
    if tilt is not None:
        ax, ay = tilt
        cx, sx, cy, sy = math.cos(ax), math.sin(ax), math.cos(ay), math.sin(ay)
        R = R @ np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]]) @ np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    # Soft arris: normals lean outward a little so the bevel catches light.
    n = unit(n + 0.12 * unit(v / np.maximum(s, 1e-3)))
    V, N = v @ R.T + np.array(at), n @ R.T
    soup.add(V, np.array(f), c, n=N)
    soup.add(V, np.array(tri), c, n=N)


def beam(soup, a, b, thick, col, bevel=0.02):
    """A squared timber from a to b."""
    a, b = np.array(a, np.float64), np.array(b, np.float64)
    d = b - a
    ln = np.linalg.norm(d)
    turn = math.atan2(d[1], d[0])
    pitch = math.asin(d[2] / ln)
    t = thick if isinstance(thick, tuple) else (thick, thick)
    s2 = Soup()
    block(s2, (0, 0, 0), (ln, t[0], t[1]), col, bevel=bevel)
    cp, sp = math.cos(pitch), math.sin(pitch)
    M = np.eye(4)
    M[:3, :3] = turnm(turn) @ np.array([[cp, 0, -sp], [0, 1, 0], [sp, 0, cp]])
    M[:3, 3] = (a + b) / 2
    soup.merge(s2, M)


def lathe(soup, prof, sides, col, at=(0, 0, 0), smooth_=True, wob=0.0, seed=0, turn=0.0, squash=1.0):
    """Profile [(radius, z[, colour])] spun round z."""
    a = np.linspace(0, math.tau, sides, endpoint=False) + turn
    pr = np.array([(p[0], p[1]) for p in prof], np.float64)
    cols = np.array([p[2] if len(p) > 2 else col for p in prof], np.float64)
    rr = pr[:, 0][:, None] * (1 + wob * noise(np.stack([np.cos(a), np.sin(a), a * 0], 1) * 1.7, 1.0, seed))[None]
    v = np.stack([np.cos(a)[None] * rr, np.sin(a)[None] * rr * squash, np.repeat(pr[:, 1][:, None], sides, 1)], -1).reshape(-1, 3)
    f = grid_faces(sides, len(prof), True)
    c = np.repeat(cols, sides, 0)
    if smooth_:
        soup.add(v + np.array(at), f, c, n=normals(v, f))
    else:
        q = v[f].reshape(-1, 3)
        n = unit(np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 3]] - v[f[:, 0]]) + np.cross(v[f[:, 2]] - v[f[:, 1]], v[f[:, 0]] - v[f[:, 1]]) * 1e-6)
        bad = np.linalg.norm(n, axis=1) < 0.5
        n[bad] = (0, 0, 1)
        soup.add(q + np.array(at), np.arange(len(q)).reshape(-1, 4), c[f].reshape(-1, 3), n=np.repeat(n, 4, 0))


def panel(soup, surf, nu, nv, col, thick=0.08, tiles=None, relief=0.035, seed=0, vary=0.16, moss=None, under=None):
    """A sheet surf(u, v) → xyz (arrays), with rows of rounded tiles and an underside.

    tiles = (across, down). v runs from the ridge to the eave."""
    us, vs = np.linspace(0, 1, nu), np.linspace(0, 1, nv)
    if DETAIL < 0.5 and tiles:  # crown and joint of each tile, top and lip of each row
        us = np.linspace(0, 1, tiles[0] * 2 + 1)
        vs = np.unique(np.concatenate([[0.0], (np.arange(tiles[1])[:, None] + np.array([0.03, 0.97])).ravel() / tiles[1], [1.0]]))
        nu, nv = len(us), len(vs)
    U, V = np.meshgrid(us, vs)
    P = np.stack(surf(U, V), -1)
    f = grid_faces(nu, nv)
    n = normals(P.reshape(-1, 3), f).reshape(P.shape)
    if n[..., 2].mean() < 0:
        n = -n
        f = f[:, ::-1]
    c = np.broadcast_to(np.array(col), P.shape).copy()
    Q = P + n * thick
    if tiles:
        tu, tv = tiles
        row = V * tv
        k = np.floor(np.minimum(row, tv - 1e-3))
        fr = row - k
        w = U * tu + 0.5 * (k % 2)
        q = w - np.floor(w)
        lift = relief * (fr ** 1.2) * 1.0 + relief * 0.7 * np.sin(q * math.pi) ** 0.7
        Q = Q + n * lift[..., None]
        h = kit._hash(np.floor(w).astype(np.int64), k.astype(np.int64), np.zeros_like(k).astype(np.int64), seed)
        t = (1 + (h - 0.5) * 2 * vary) * (0.72 + 0.4 * smooth(fr, 0.0, 0.5)) * (0.86 + 0.2 * np.sin(q * math.pi))
        c = c * t[..., None]
    if moss is not None:
        m = smooth(fbm(P.reshape(-1, 3), 0.9, 3, seed + 3).reshape(U.shape) + V * 0.35, 0.25, 0.6)[..., None]
        c = c * (1 - m) + np.array(moss) * m
    v = Q.reshape(-1, 3)
    nn = normals(v, f)
    soup.add(v, f, c.reshape(-1, 3), n=nn)
    lo = P.reshape(-1, 3)
    if DETAIL < 0.5 and tiles:
        cu, cv = np.meshgrid(np.linspace(0, 1, 11), np.linspace(0, 1, 6))
        cp = np.stack(surf(cu, cv), -1).reshape(-1, 3)
        cf = grid_faces(11, 6)
        cn = normals(cp, cf)
        flip = cn[:, 2].mean() > 0
        soup.add(cp, cf[:, ::-1] if flip else cf, under or shade(WOOD_DARK, 0.9), n=-cn if flip else cn)
    else:
        soup.add(lo, f[:, ::-1], under or shade(WOOD_DARK, 0.9), n=-n.reshape(-1, 3))
    # Rim
    idx = np.arange(nu * nv).reshape(nv, nu)
    loop = np.concatenate([idx[0], idx[1:, -1], idx[-1, ::-1][1:], idx[::-1, 0][1:-1]])
    m = len(loop)
    a = np.arange(m)
    rv = np.concatenate([v[loop], lo[loop]])
    cen = lo.mean(0)
    rn = unit((lo[loop] - cen) * np.array([1, 1, 0.2]))
    soup.add(rv, np.stack([a, (a + 1) % m, m + (a + 1) % m, m + a], 1), np.tile(np.array(col) * 0.6, (2 * m, 1)), n=np.concatenate([rn, rn]))


# ---------------------------------------------------------------- small things


def flagstones(soup, pts, height, col=STONE_PALE, size=0.6, seed=1, moss=None):
    """Hand-cut paving: each stone a rounded polygon set into the ground."""
    rnd = np.random.default_rng(seed)
    for i, (x, y) in enumerate(pts):
        k = rnd.integers(5, 7)
        pa = np.arange(k) * math.tau / k + rnd.uniform(-0.3, 0.3, k)
        pd = size * rnd.uniform(0.92, 1.14) * rnd.uniform(0.82, 1.0, k)
        # Straight cuts, softened corners.
        aa = np.linspace(0, math.tau, 22, endpoint=False)
        cs = np.cos(aa[:, None] - pa)
        rr = np.where(cs > 0.2, pd / np.maximum(cs, 0.2), 9.0).min(1)
        rr = 0.7 * rr + 0.15 * np.roll(rr, 1) + 0.15 * np.roll(rr, -1)
        z = float(height(np.array([x]), np.array([y]))[0])
        c = np.array(col) * rnd.uniform(0.84, 1.08) * np.array([1, rnd.uniform(0.97, 1.0), rnd.uniform(0.95, 1.04)])
        rings = [(1.0, -0.12, 0.6), (1.0, 0.035, 0.72), (0.93, 0.07, 1.06), (0.0, 0.075, 1.0)]
        v = np.concatenate([np.stack([x + np.cos(aa) * rr * q, y + np.sin(aa) * rr * q, np.full(22, z + h)], 1) for q, h, _ in rings])
        f = grid_faces(22, 4, True)
        soup.add(v, f, np.repeat(np.array([c * t for _, _, t in rings]), 22, 0), n=normals(v, f))


def lantern_stone(at=(0, 0, 0), h=2.2, lit=True, snow=None):
    """Japanese stone lantern. Returns (stone soup, glow soup)."""
    s, g = Soup(), Soup()
    k = h / 2.2
    x, y, z = at
    c = STONE_PALE
    block(s, (x, y, z + 0.1 * k), (0.9 * k, 0.9 * k, 0.26 * k), c, bevel=0.05)
    block(s, (x, y, z + 0.29 * k), (0.62 * k, 0.62 * k, 0.16 * k), c, bevel=0.04)
    lathe(s, [(0.21 * k, 0.36 * k), (0.165 * k, 0.7 * k), (0.165 * k, 0.95 * k), (0.22 * k, 1.18 * k)], 12, c, at)
    lathe(s, [(0.22 * k, 1.16 * k), (0.44 * k, 1.27 * k), (0.46 * k, 1.36 * k), (0.0, 1.38 * k)], 6, c, at, False)
    for i in range(6):
        a = i * math.tau / 6
        block(s, (x + math.cos(a) * 0.29 * k, y + math.sin(a) * 0.29 * k, z + 1.52 * k), (0.07 * k, 0.07 * k, 0.36 * k), c, a, 0.015)
    lathe(g, [(0.23 * k, 1.38 * k), (0.23 * k, 1.68 * k)], 12, (1, 1, 1), at)
    # Hipped cap with swept corners.
    ring = 48
    a = np.linspace(0, math.tau, ring, endpoint=False)
    hx = 1 / np.maximum(np.cos((a % (math.tau / 6)) - math.pi / 6), 0.5)
    prof = [(0.0, 2.02), (0.1, 1.98), (0.22, 1.86), (0.42, 1.75), (0.6, 1.70), (0.6, 1.64), (0.3, 1.66)]
    v = np.concatenate([np.stack([x + np.cos(a) * r * k * hx * 0.95, y + np.sin(a) * r * k * hx * 0.95, z + k * (q + 0.12 * (r / 0.6) ** 3 * ((hx - 1) / 0.155))], 1) for r, q in prof])
    f = grid_faces(ring, len(prof), True)
    n = normals(v, f)
    s.add(v, f, np.repeat([np.array(c) * t for t in (1.05, 1.0, 1.0, 0.98, 1.0, 0.7, 0.55)], ring, 0), n=n)
    lathe(s, [(0.09 * k, 1.98 * k), (0.12 * k, 2.06 * k), (0.07 * k, 2.12 * k), (0.11 * k, 2.2 * k), (0.0, 2.34 * k)], 10, c, at)
    return s, g


def torii(h=6.0, w=5.2, at=(0, 0, 0), turn=0.0, col=RED):
    s = Soup()
    r = h * 0.042
    for sx in (-1, 1):
        x = sx * w / 2
        lathe(s, [(r * 1.9, -0.3), (r * 1.9, 0.5), (r * 1.6, 0.62), (0, 0.62)], 18, INK, (x * 1.045, 0, 0))
        tube(s, [(x * 1.045, 0, 0.4), (x * 1.02, 0, h * 0.5), (x * 0.985, 0, h * 0.93)], [r * 1.18, r * 1.06, r], (shade(col, 0.82), col), 18, lump=0)
        block(s, (x * 0.99, 0, h * 0.9), (r * 2.9, r * 2.9, r * 0.9), INK, bevel=0.03)
    block(s, (0, 0, h * 0.755), (w * 1.24, r * 1.35, r * 2.2), col, bevel=0.03)
    block(s, (0, 0, h * 0.845), (r * 2.4, r * 1.2, h * 0.14), INK, bevel=0.02)
    block(s, (0, -r * 0.2, h * 0.845), (r * 1.8, r * 1.3, h * 0.115), GOLD, bevel=0.02)

    def bow(z0, th, dep, reach, c):
        def surf(u, v):
            t = u * 2 - 1
            return t * w * reach, (v - 0.5) * dep, z0 + h * 0.055 * np.abs(t) ** 2.6

        panel(s, surf, 60, 5, c, th, under=shade(c, 0.6))

    bow(h * 0.915, r * 1.5, r * 2.6, 0.72, col)
    bow(h * 0.915 + r * 1.5, r * 0.95, r * 3.9, 0.76, INK)
    out = Soup()
    M = np.eye(4)
    M[:3, :3] = turnm(turn)
    M[:3, 3] = at
    out.merge(s, M)
    # Straw rope with paper streamers.
    rope = Soup()
    p = np.array([(x, -r * 1.6, h * 0.735 - 0.35 * (1 - (x / (w * 0.42)) ** 2)) for x in np.linspace(-w * 0.42, w * 0.42, 22)])
    tube(rope, p, 0.075 + 0.05 * np.cos(np.linspace(-1.4, 1.4, 22)), (srgb(0xC9A25E), srgb(0xF3DDA0)), 9, lump=0.25, seed=3)
    for i in (4, 8, 13, 17):
        for q in range(3):
            block(rope, p[i] + np.array([0.05 * (q % 2), -0.06, -0.2 - q * 0.17]), (0.15, 0.012, 0.17), srgb(0xFFFFFF), bevel=0.002, tilt=(0.1, 0.3 if q % 2 else -0.3))
    out.merge(rope, M)
    return out


def shimenawa_shrine(at=(0, 0, 0), turn=0.0, w=8.0, d=6.0):
    """A small hall on a stone base, deep curved tiled roof. Returns (soup, glow)."""
    s, g = Soup(), Soup()
    block(s, (0, 0, 0.4), (w + 2.4, d + 2.4, 0.9), STONE_PALE, bevel=0.08)
    for i in range(4):
        block(s, (0, -(d / 2 + 1.35 + 0.32 * i), 0.7 - 0.22 * i), (3.2, 0.5, 0.24), STONE_PALE, bevel=0.04)
    block(s, (0, 0, 1.0), (w + 1.0, d + 1.0, 0.18), WOOD, bevel=0.03)
    H = 3.4
    for x in np.linspace(-w / 2, w / 2, 5):
        for y in (-d / 2, d / 2):
            tube(s, [(x, y, 1.0), (x, y, 1.0 + H)], [0.16, 0.16], (shade(RED, 0.85), RED), 14, lump=0)
            block(s, (x, y, 1.0 + H), (0.55, 0.55, 0.16), GOLD, bevel=0.03)
    block(s, (0, 0.6, 1.0 + H / 2), (w - 0.5, d - 1.6, H), PLASTER, bevel=0.02)
    for x in np.linspace(-w / 2 + w / 8, w / 2 - w / 8, 4):
        block(g, (x, -d / 2 + 1.36, 1.0 + H * 0.45), (w / 4 - 0.5, 0.04, H * 0.66), (1, 1, 1), bevel=0.0)
        for q in np.linspace(-1, 1, 5):
            block(s, (x + q * (w / 8 - 0.27), -d / 2 + 1.32, 1.0 + H * 0.45), (0.05, 0.05, H * 0.68), WOOD_DARK, bevel=0.008)
        for q in np.linspace(0.12, 0.78, 5):
            block(s, (x, -d / 2 + 1.31, 1.0 + H * q), (w / 4 - 0.45, 0.05, 0.05), WOOD_DARK, bevel=0.008)
    for z in (0.93, 1.02):
        for y in (-d / 2, d / 2):
            block(s, (0, y, 1.0 + H * z), (w + 0.7, 0.2, 0.2), RED, bevel=0.03)
        for x in (-w / 2, w / 2):
            block(s, (x, 0, 1.0 + H * z), (0.2, d + 0.7, 0.2), RED, bevel=0.03)
    roof_hip(s, (0, 0, 1.0 + H * 1.05), w + 3.6, d + 3.6, 3.0, TEAL, tiles=(34, 13), ridge=w * 0.42)
    M = np.eye(4)
    M[:3, :3] = turnm(turn)
    M[:3, 3] = at
    return Soup().merge(s, M), Soup().merge(g, M)


def roof_hip(s, at, w, d, rise, col, tiles=(26, 10), ridge=1.0, lift=0.55, moss=None, trim=GOLD, sweep=1.75):
    """A hipped roof that sags to the eaves and turns up at its corners."""
    at = np.array(at, np.float64)

    def height(v, corner):
        return rise * (1 - v) ** sweep + lift * corner ** 4 * v ** 3

    for side in range(4):
        across, down = (w, d) if side % 2 == 0 else (d, w)
        rd = ridge if side % 2 == 0 else 0.02
        a = side * math.pi / 2 - math.pi / 2
        R = turnm(a + math.pi / 2)

        def surf(u, v):
            t = u * 2 - 1
            half = rd / 2 + (across / 2 - rd / 2) * v
            inner = 0.0 if side % 2 == 0 else ridge / 2
            x = t * half
            y = -(inner + (down / 2 - inner) * v)
            z = height(v, np.abs(t))
            q = np.stack([x, y, z], -1) @ R.T + at
            return q[..., 0], q[..., 1], q[..., 2]

        panel(s, surf, max(24, tiles[0] * 5), tiles[1] * 5 + 1, col, 0.1, tiles, 0.05, seed=side, moss=moss)
        # Hip ridges and eave trim.
        v = np.linspace(0, 1, 18)
        for t in (1.0,):
            p = np.stack(surf(np.full(18, 1.0), v), -1) + np.array([0, 0, 0.16])
            tube(s, p, np.linspace(0.13, 0.17, 18), (shade(col, 0.6), shade(col, 0.85)), 8, lump=0)
            tip = p[-1]
            tube(s, [tip, tip + unit(p[-1] - p[-2]) * 0.25 + np.array([0, 0, 0.12]), tip + unit(p[-1] - p[-2]) * 0.35 + np.array([0, 0, 0.4])], [0.15, 0.1, 0.03], (trim, trim), 8, lump=0)
        u = np.linspace(0, 1, 26)
        p = np.stack(surf(u, np.full(26, 1.0)), -1) + np.array([0, 0, 0.02])
        tube(s, p, np.full(26, 0.07), (shade(trim, 0.85), trim), 6, lump=0)
    tube(s, [at + np.array([-ridge / 2 - 0.2, 0, rise + 0.25]), at + np.array([0, 0, rise + 0.16]), at + np.array([ridge / 2 + 0.2, 0, rise + 0.25])], [0.2, 0.2, 0.2], (shade(col, 0.6), shade(col, 0.9)), 10, lump=0)


def pagoda(at=(0, 0, 0), tiers=3, w=6.0, turn=0.0, col=TEAL, floor=3.0):
    """Open pavilion tiers, red posts, swept roofs, lanterns at the corners. Returns (soup, glow, lamp points)."""
    s, g, pts = Soup(), Soup(), []
    block(s, (0, 0, 0.1), (w * 1.35, w * 1.35, 0.9), STONE_PALE, bevel=0.08)
    z = 0.55
    for t in range(tiers):
        q = w * (1 - 0.17 * t)
        H = floor * (1 - 0.08 * t)
        block(s, (0, 0, z + 0.08), (q * 1.12, q * 1.12, 0.2), WOOD, bevel=0.03)
        for i in range(4):
            a = i * math.pi / 2
            R = turnm(a)
            for x in (-0.5, -0.17, 0.17, 0.5):
                p = R @ np.array([x * q, -q / 2, 0])
                tube(s, [(p[0], p[1], z), (p[0], p[1], z + H)], [0.13, 0.13], (shade(RED, 0.8), RED), 10, lump=0)
            for h_, th in ((H - 0.12, 0.26), (0.95, 0.09), (0.5, 0.06)):
                p = R @ np.array([0, -q / 2, 0])
                block(s, (p[0], p[1], z + h_), (q, 0.11, th), RED, a, 0.02)
            for x in np.linspace(-0.45, 0.45, 13):
                p = R @ np.array([x * q, -q / 2, 0])
                block(s, (p[0], p[1], z + 0.55), (0.05, 0.05, 0.75), RED_DEEP, a, 0.008)
        block(s, (0, 0, z + H * 0.5), (q * 0.6, q * 0.6, H), shade(PLASTER, 0.95), bevel=0.02)
        for i in range(4):
            R = turnm(i * math.pi / 2)
            p = R @ np.array([0, -q * 0.305, 0])
            block(g, (p[0], p[1], z + H * 0.46), (q * 0.3, 0.03, H * 0.62), (1, 1, 1), i * math.pi / 2, 0.0)
        z += H
        ro = q * 1.72
        rise = 1.5 if t < tiers - 1 else 2.9
        roof_hip(s, (0, 0, z - 0.05), ro, ro, rise, col, tiles=(22, 8), ridge=0.05 if t == tiers - 1 else q * 0.55, lift=0.8, sweep=1.7)
        for sx in (-1, 1):
            for sy in (-1, 1):
                p = (sx * ro * 0.485, sy * ro * 0.485, z + 0.35)
                lathe(g, [(0.0, -0.2), (0.15, -0.14), (0.2, 0), (0.15, 0.14), (0, 0.2)], 10, (1, 1, 1), p)
                pts.append(p)
        z += rise * 0.42
    z += rise * 0.6
    lathe(s, [(0.28, 0), (0.36, 0.2), (0.16, 0.42), (0.28, 0.62), (0.14, 0.8), (0.2, 0.95), (0.06, 1.2), (0.0, 2.3)], 14, GOLD, (0, 0, z))
    M = np.eye(4)
    M[:3, :3] = turnm(turn)
    M[:3, 3] = at
    pts = [tuple((M @ np.array([*p, 1]))[:3]) for p in pts]
    return Soup().merge(s, M), Soup().merge(g, M), pts


def bridge(at, length, width, rise, turn=0.0, col=RED):
    """An arched red footbridge."""
    s = Soup()
    n = max(9, int(length / 0.34))
    z = lambda t: rise * (1 - (2 * t - 1) ** 2)
    for i in range(n):
        t = (i + 0.5) / n
        sl = math.atan(-4 * rise * (2 * t - 1) / length)
        block(s, ((t - 0.5) * length, 0, z(t)), (length / n * 0.93, width, 0.1), WOOD_PALE, bevel=0.015, tilt=(0, -sl), seed=i)
    for sy in (-1, 1):
        y = sy * width / 2
        p = np.array([((t - 0.5) * length * 1.04, y, z(t) - 0.14) for t in np.linspace(0, 1, 24)])
        tube(s, p, np.full(24, 0.15), (shade(col, 0.75), col), 8, lump=0)
        tube(s, p + np.array([0, 0, 1.08]), np.full(24, 0.075), (shade(col, 0.85), col), 8, lump=0)
        tube(s, p + np.array([0, 0, 0.68]), np.full(24, 0.045), (shade(col, 0.8), col), 6, lump=0)
        for t in np.linspace(0, 1, 7):
            q = ((t - 0.5) * length * 1.02, y, z(t))
            end = t in (0, 1)
            tube(s, [(q[0], y, q[2] - 0.5), (q[0], y, q[2] + (1.35 if end else 1.05))], [0.1 if end else 0.075] * 2, (shade(col, 0.8), col), 10, lump=0)
            lathe(s, [(0.1, 0), (0.13, 0.07), (0.05, 0.16), (0.1, 0.24), (0, 0.36)], 10, GOLD if end else col, (q[0], y, q[2] + (1.33 if end else 1.03)))
    M = np.eye(4)
    M[:3, :3] = turnm(turn)
    M[:3, 3] = at
    return Soup().merge(s, M)


def window(s, g, at, w, h, turn=0.0, box=None, frame=WOOD_DARK, arch=False):
    """Glowing panes behind a cross, sill and flower box. `at` = centre on the wall face, looking along -y before `turn`."""
    R = turnm(turn)
    P = lambda x, y, z: tuple(np.array(at) + R @ np.array([x, y, z]))
    block(g, P(0, -0.03, 0), (w, 0.03, h), (1, 1, 1), turn, 0)
    for sx in (-1, 1):
        block(s, P(sx * w / 2, -0.07, 0), (0.13, 0.18, h + 0.2), frame, turn, 0.02)
    block(s, P(0, -0.08, h / 2 + 0.06), (w + 0.34, 0.24, 0.15), frame, turn, 0.02)
    block(s, P(0, -0.12, -h / 2 - 0.06), (w + 0.4, 0.34, 0.13), frame, turn, 0.02)
    block(s, P(0, -0.07, 0), (0.07, 0.1, h), frame, turn, 0.01)
    for z in ((-0.17, 0.17) if h > 1.1 else (0.0,)):
        block(s, P(0, -0.07, z * h), (w, 0.1, 0.06), frame, turn, 0.01)
    if box is not None:
        block(s, P(0, -0.32, -h / 2 - 0.28), (w + 0.2, 0.36, 0.3), WOOD_PALE, turn, 0.03)
        rnd = np.random.default_rng(int(abs(at[0] * 31 + at[2] * 17)) + 1)
        for _ in range(int(w * 26)):
            box.append((P(rnd.uniform(-w / 2, w / 2), -0.32 + rnd.uniform(-0.16, 0.16), -h / 2 - 0.02 + rnd.uniform(-0.08, 0.16))))


def gable(s, at, w, d, rise, col, over=0.55, tiles=(22, 11), turn=0.0, sag=0.12, moss=None, thick=0.12):
    """Pitched roof: ridge along y (depth), eaves at ±w/2; shingles, barge boards, ridge cap."""
    R = turnm(turn)
    at = np.array(at, np.float64)
    W, D = w / 2 + over, d / 2 + over
    k = rise / (w / 2)
    for sx in (-1, 1):

        def surf(u, v):
            y = (u * 2 - 1) * D
            x = sx * W * v
            z = rise - W * v * k * (1 - 0.0) + 0.22 * over * v ** 6 - sag * np.sin(u * math.pi) * (1 - v)
            q = np.stack([x, y, z], -1) @ R.T + at
            return q[..., 0], q[..., 1], q[..., 2]

        panel(s, surf, tiles[0] * 5, tiles[1] * 5 + 1, col, thick, tiles, 0.05, seed=int(sx + 3), vary=0.2, moss=moss)
        for u in (0.0, 1.0):
            a = np.array([float(c) for c in surf(np.array(u), np.array(0.0))])
            b = np.array([float(c) for c in surf(np.array(u), np.array(1.0))])
            beam(s, a + np.array([0, 0, -0.03]), b + np.array([0, 0, -0.03]), (0.12, 0.26), WOOD_DARK)
    u = np.linspace(0, 1, 14)
    p = np.stack([0 * u, (u * 2 - 1) * (D + 0.08), rise + thick + 0.07 - sag * np.sin(u * math.pi)], -1) @ R.T + at
    tube(s, p, np.full(14, 0.13), (shade(col, 0.55), shade(col, 0.8)), 8, lump=0.05)


def house_body(s, at, w, d, h, turn=0.0, rise=0.0, post=0.2, foot=0.45, plaster=PLASTER, studs=True):
    """Plaster walls in a timber frame on a stone foot, with gable triangles at ±d/2 (front = -y)."""
    R = turnm(turn)
    at = np.array(at, np.float64)
    P = lambda x, y, z: at + R @ np.array([x, y, z])
    block(s, P(0, 0, foot / 2 - 0.2), (w + 0.24, d + 0.24, foot + 0.4), STONE, turn, 0.07, wob=0.03)
    block(s, P(0, 0, foot + (h - foot) / 2), (w, d, h - foot), plaster, turn, 0.01)
    if rise:
        for sy in (-1, 1):
            y = sy * d / 2
            v = np.array([P(-w / 2, y, h), P(w / 2, y, h), P(0, y, h + rise)])
            n = R @ np.array([0, sy, 0])
            s.add(v, [[0, 1, 2]] if sy < 0 else [[1, 0, 2]], plaster, n=np.tile(n, (3, 1)))
            for sx in (-1, 1):
                beam(s, P(sx * w / 2, y * 1.01, h), P(0, y * 1.01, h + rise), (0.14, post), WOOD_DARK)
            beam(s, P(-w / 2, y * 1.01, h), P(w / 2, y * 1.01, h), (0.16, post * 1.1), WOOD_DARK)
    for sx in (-1, 1):
        for sy in (-1, 1):
            block(s, P(sx * (w / 2 - 0.05), sy * (d / 2 - 0.05), foot + (h - foot) / 2), (post * 1.25, post * 1.25, h - foot), WOOD_DARK, turn, 0.025)
    for z in (foot + 0.1, h - 0.1):
        for sy in (-1, 1):
            block(s, P(0, sy * d / 2, z), (w, 0.14, post), WOOD_DARK, turn, 0.02)
        for sx in (-1, 1):
            block(s, P(sx * w / 2, 0, z), (0.14, d, post), WOOD_DARK, turn, 0.02)
    return P


def barrel(s, at, r=0.42, h=1.0, col=WOOD_PALE, water=False):
    lathe(s, [(r * 0.8, 0), (r * 0.95, h * 0.25), (r, h * 0.5), (r * 0.95, h * 0.75), (r * 0.82, h), (r * 0.72, h), (r * 0.7, h * 0.9), (0, h * 0.9)], 20, col, at, wob=0.02)
    for z in (0.14, 0.32, 0.68, 0.86):
        q = r * (0.8 + 0.2 * math.sin(z * math.pi)) * 1.035
        lathe(s, [(q, h * z - 0.03), (q * 1.02, h * z), (q, h * z + 0.03)], 20, srgb(0x6E7284), at)


def pumpkin(s, at, r=0.35, col=srgb(0xF07A1E), seed=1):
    nu, nv = 48, 16
    a = np.linspace(0, math.tau, nu, endpoint=False)
    t = np.linspace(0.02, math.pi - 0.02, nv)
    A, T = np.meshgrid(a, t)
    rib = 1 - 0.13 * np.abs(np.cos(A * 5 + seed)) ** 3
    rr = r * np.sin(T) ** 0.8 * rib
    z = r * 0.72 * np.cos(T) - 0.16 * r * np.exp(-(np.sin(T) / 0.35) ** 2) * np.sign(np.cos(T))
    v = np.stack([np.cos(A) * rr, np.sin(A) * rr, z + r * 0.66], -1).reshape(-1, 3)
    f = grid_faces(nu, nv, True)[:, ::-1]
    n = normals(v, f)
    if (n * (v - v.mean(0))).sum() < 0:
        n, f = -n, f[:, ::-1]
    c = np.array(col) * (0.78 + 0.32 * ((rib - 0.87) / 0.13)).reshape(-1, 1)
    s.add(v + np.array(at), f, c, n=n)
    tube(s, np.array([(0, 0, r * 1.15), (0.02, 0, r * 1.45), (r * 0.25, 0, r * 1.62)]) + np.array(at), [r * 0.15, r * 0.09, r * 0.1], (srgb(0x4F6A2E), srgb(0x86934A)), 7, lump=0.1)


def fence(s, pts, height, h=0.95, col=WOOD):
    pts = np.array(pts, np.float64)
    zs = height(pts[:, 0], pts[:, 1])
    for i, (x, y) in enumerate(pts):
        block(s, (x, y, zs[i] + h / 2 - 0.1), (0.15, 0.15, h + 0.2), col, i * 0.4, 0.03, wob=0.03, seed=i)
        if i:
            for q in (0.42, 0.8):
                beam(s, (pts[i - 1][0], pts[i - 1][1], zs[i - 1] + h * q), (x, y, zs[i] + h * q + 0.03 * math.sin(i * 7)), (0.05, 0.12), shade(col, 1.12))


def lamp_post(at, h=3.0, turn=0.0):
    s, g = Soup(), Soup()
    x, y, z = at
    d = np.array([math.cos(turn), math.sin(turn), 0])
    tube(s, [(x, y, z - 0.2), (x, y, z + h)], [0.09, 0.065], (WOOD_DARK, WOOD), 9)
    top = np.array([x, y, z + h])
    tube(s, [top, top + d * 0.35 + np.array([0, 0, 0.18]), top + d * 0.72 + np.array([0, 0, 0.05])], [0.05, 0.045, 0.035], (WOOD_DARK, WOOD), 7)
    c = top + d * 0.72 + np.array([0, 0, -0.42])
    for q in range(6):
        a = q * math.tau / 6
        p = np.array([math.cos(a), math.sin(a), 0])
        beam(s, c + p * 0.13 + np.array([0, 0, -0.2]), c + p * 0.18 + np.array([0, 0, 0.2]), 0.025, INK, 0.004)
    lathe(s, [(0.27, 0.2), (0.25, 0.25), (0.08, 0.38), (0.0, 0.44)], 6, INK, c, False)
    lathe(s, [(0.0, -0.26), (0.17, -0.24), (0.17, -0.19), (0, -0.19)], 6, INK, c, False)
    lathe(g, [(0.115, -0.19), (0.16, 0.2)], 6, (1, 1, 1), c)
    return s, g, tuple(c)


def string_lights(a, b, sag=0.7, n=11, r=0.075):
    """Returns (cord soup, glow soup, points)."""
    a, b = np.array(a, np.float64), np.array(b, np.float64)
    t = np.linspace(0, 1, 28)
    p = a + (b - a) * t[:, None]
    p[:, 2] -= sag * 4 * t * (1 - t)
    s, g, pts = Soup(), Soup(), []
    tube(s, p, np.full(28, 0.014), (WOOD_DARK, WOOD_DARK), 5, lump=0, tip=False)
    for i in range(n):
        u = (i + 0.5) / n
        q = a + (b - a) * u
        q[2] -= sag * 4 * u * (1 - u) + 0.1
        lathe(g, [(0, -r * 1.3), (r * 0.8, -r * 0.7), (r, 0), (r * 0.6, r * 0.8), (0, r)], 9, (1, 1, 1), q)
        pts.append(tuple(q))
    return s, g, pts


def tower(at=(0, 0, 0), h=22.0, r=4.0, roof=TILE_BLUE, seed=1):
    """A round castle tower of coursed stone with a tall pointed roof and a stair turret."""
    s, g = Soup(), Soup()
    at = np.array(at, np.float64)

    def drum(c, r, z0, z1, flare=0.0):
        rows = int((z1 - z0) / 0.62)
        nu = 132 if DETAIL > 0.5 else 54
        a = np.linspace(0, math.tau, nu, endpoint=False)
        zz = np.linspace(z0, z1, rows * (4 if DETAIL > 0.5 else 2) + 1)
        A, Z = np.meshgrid(a, zz)
        row = (Z - z0) / 0.62
        k = np.floor(np.minimum(row, rows - 1e-3))
        fr = row - k
        w = A / math.tau * 18 + 0.5 * (k % 2)
        q = w - np.floor(w)
        joint = np.minimum(smooth(q, 0, 0.07), smooth(1 - q, 0, 0.07)) * np.minimum(smooth(fr, 0, 0.18), smooth(1 - fr, 0, 0.18))
        hsh = kit._hash(np.floor(w).astype(np.int64) % 18, k.astype(np.int64), k.astype(np.int64) * 0, seed)
        rr = r * (1 + flare * (1 - (Z - z0) / (z1 - z0)) ** 3) + 0.09 * joint * (0.5 + hsh)
        v = np.stack([np.cos(A) * rr, np.sin(A) * rr, Z], -1).reshape(-1, 3)
        f = grid_faces(nu, len(zz), True)
        c0 = np.array(STONE_PALE) * (0.66 + 0.24 * joint + 0.24 * (hsh - 0.5))[..., None]
        s.add(v + np.array([c[0], c[1], 0]) + at, f, c0.reshape(-1, 3), n=normals(v, f))

    def cone(c, r, z, rise, col):
        def ring(u, v):
            a = u * math.tau
            q = r * (v ** 0.92) * (1 + 0.12 * v ** 8)
            return np.cos(a) * q + c[0] + at[0], np.sin(a) * q + c[1] + at[1], z + rise * (1 - v) ** 1.18 + at[2]

        panel(s, ring, 190, 111, col, 0.1, (38, 22), 0.07, seed=seed + 5, vary=0.14)
        lathe(s, [(0.14, z + rise - 0.1), (0.2, z + rise + 0.2), (0.08, z + rise + 0.45), (0.03, z + rise + 1.6), (0, z + rise + 1.9)], 10, GOLD, (at[0] + c[0], at[1] + c[1], at[2]))

    drum((0, 0), r, -2, h, 0.16)
    lathe(s, [(r * 1.02, h - 1.6), (r * 1.2, h - 0.8), (r * 1.2, h + 0.3), (r * 1.1, h + 0.3)], 40, STONE_PALE, at)
    for i in range(16):
        a = i * math.tau / 16
        block(s, at + np.array([math.cos(a) * r * 1.13, math.sin(a) * r * 1.13, h + 0.7]), (0.36, r * 0.27, 1.0), STONE_PALE, a, 0.06)
        block(s, at + np.array([math.cos(a) * r * 1.1, math.sin(a) * r * 1.1, h - 1.5]), (0.5, r * 0.12, 0.8), shade(STONE_PALE, 0.85), a, 0.05)
    drum((0, 0), r * 0.86, h, h + 3.6)
    cone((0, 0), r * 1.24, h + 3.5, r * 3.1, roof)
    tc = (r * 0.95, -r * 0.55)
    drum(tc, r * 0.36, h * 0.42, h * 0.86)
    lathe(s, [(0.05, h * 0.3), (r * 0.36, h * 0.43)], 24, shade(STONE_PALE, 0.85), at + np.array([*tc, 0]))
    cone(tc, r * 0.52, h * 0.85, r * 1.5, roof)
    for a, z in ((-1.9, 0.3), (-1.25, 0.55), (-2.3, 0.72), (-1.6, 1.07), (-0.9, 1.07), (-2.3, 1.07), (0.0, 1.07)):
        q = r * (0.87 if z > 1 else 1.03)
        p = at + np.array([math.cos(a) * q, math.sin(a) * q, h * z])
        window(s, g, p, 0.8, 1.7, a + math.pi / 2, frame=shade(STONE_PALE, 0.7))
    return s, g


def mushroom(s, g, at, r=1.0, h=2.2, col=(srgb(0x1E4FD8), srgb(0x3FA6FF)), glow=srgb(0x7FF4FF), seed=1, lean=(0.0, 0.0), dome=0.62, spots=9):
    """Cap (painted, `s`), gills and spots (glow colour in `g`), a tapered stem with a skirt."""
    rnd = np.random.default_rng(seed)
    nu, nv = 72, 18
    a = np.linspace(0, math.tau, nu, endpoint=False)
    t = np.linspace(0, 1, nv)
    A, T = np.meshgrid(a, t)
    rr = r * np.sin(T * math.pi / 2) ** 0.86 * (1 + 0.035 * np.sin(A * 3 + seed) + 0.02 * np.sin(A * 7 + seed * 2) * T)
    z = r * dome * np.cos(T * math.pi / 2) ** 0.9 - r * 0.1 * T ** 6
    top = np.array([at[0] + lean[0], at[1] + lean[1], at[2] + h])
    tilt = np.array([lean[0], lean[1], 0]) / max(h, 0.1) * 0.5
    v = np.stack([np.cos(A) * rr, np.sin(A) * rr, z], -1).reshape(-1, 3)
    v[:, 2] -= v[:, 0] * tilt[0] + v[:, 1] * tilt[1]
    f = grid_faces(nu, nv, True)[:, ::-1]
    n = normals(v, f)
    n[:nu] = (0, 0, 1)
    if n[nu * 5 : nu * 6, 2].mean() < 0:
        n, f = -n, f[:, ::-1]
    c0, c1 = np.array(col[0]), np.array(col[1])
    k = np.clip(T ** 2 * 1.0 + 0.12 * fbm(v / r * 3, 1, 3, seed).reshape(T.shape), 0, 1)
    c = (c0 + (c1 - c0) * k[..., None]).reshape(-1, 3)
    s.add(v + top, f, np.concatenate([c, (T.reshape(-1, 1)) ** 3], 1), n=n)
    # Gills: a fan of folds from rim to stem.
    m = 144
    b = np.linspace(0, math.tau, m, endpoint=False)
    q = np.linspace(0, 1, 7)
    B, Q = np.meshgrid(b, q)
    gr = r * (0.985 - 0.86 * Q) * (1 + 0.035 * np.sin(B * 3 + seed))
    fold = (np.arange(m) % 2)[None] * 1.0
    gz = -r * 0.1 + r * 0.2 * np.sin(Q * math.pi * 0.5) - fold * r * 0.055 * np.sin(np.clip(Q * 1.2, 0, 1) * math.pi) - 0.012 * r
    w = np.stack([np.cos(B) * gr, np.sin(B) * gr, gz], -1).reshape(-1, 3)
    w[:, 2] -= w[:, 0] * tilt[0] + w[:, 1] * tilt[1]
    ff = grid_faces(m, 7, True)
    br = (0.42 + 0.9 * Q ** 1.5) * (0.72 + 0.42 * fold)
    g.add(w + top, ff, np.array(glow)[None] * br.reshape(-1, 1), n=np.tile([0, 0, -1.0], (len(w), 1)))
    for i in range(spots):
        an, tt = i * 2.4 + rnd.uniform(-0.3, 0.3), rnd.uniform(0.12, 0.92) ** 0.7
        sr = r * rnd.uniform(0.045, 0.115)
        e = np.linspace(0, math.tau, 14, endpoint=False)
        pa, pt = an + np.cos(e) * sr / (r * max(0.25, math.sin(tt * math.pi / 2))), np.clip(tt + np.sin(e) * sr / r * 0.72, 0.02, 1)
        R2 = r * np.sin(pt * math.pi / 2) ** 0.86 * 1.012 * (1 + 0.035 * np.sin(pa * 3 + seed) + 0.02 * np.sin(pa * 7 + seed * 2) * pt)
        zz = r * dome * np.cos(pt * math.pi / 2) ** 0.9 - r * 0.1 * pt ** 6 + 0.012 * r
        p = np.stack([np.cos(pa) * R2, np.sin(pa) * R2, zz], 1)
        p[:, 2] -= p[:, 0] * tilt[0] + p[:, 1] * tilt[1]
        p = np.concatenate([p, [p.mean(0) + np.array([0, 0, 0.02 * r])]])
        idx = np.arange(14)
        g.add(p + top, np.stack([idx, (idx + 1) % 14, np.full(14, 14)], 1), np.array(glow) * 0.5 + 0.35, n=np.tile([0, 0, 1.0], (15, 1)))
    # Stem
    p0 = np.array(at, np.float64) - np.array([0, 0, 0.1])
    p = curve(p0, top + np.array([0, 0, r * 0.06]), (lean[0] * -0.35 + rnd.uniform(-0.1, 0.1) * r, lean[1] * -0.35, h * 0.5), 12)
    rad = r * (0.17 if r < 1 else 0.125) * (1 + 0.7 * np.exp(-np.linspace(0, 6, 12))) * np.linspace(1.05, 0.85, 12)
    pale = np.array(glow) * 0.25 + np.array(srgb(0xBFD0F2)) * 0.6
    tube(s, p, rad, (pale * 0.62, pale), 18, lump=0.05, seed=seed, tip=False)
    i = 8
    sk = np.array([p[i][0], p[i][1], p[i][2]])
    lathe(s, [(rad[i] * 1.02, r * 0.1), (rad[i] * 1.5, r * 0.04), (rad[i] * 2.0, -r * 0.09), (rad[i] * 1.9, -r * 0.1), (rad[i] * 1.0, 0.0)], 26, tuple(pale), sk, wob=0.12, seed=seed)


def crystal(s, at, h=1.6, r=0.22, tilt=(0.0, 0.0), turn=0.0, lo=srgb(0x0E62D8), hi=srgb(0xC9FBFF), seed=1):
    """A six-sided prism with an uneven point, each face its own tone, bright at the tip."""
    rnd = np.random.default_rng(seed)
    a = np.arange(6) * math.tau / 6 + turn
    k = rnd.uniform(0.85, 1.15, 6)
    base = np.stack([np.cos(a) * r * 0.78 * k, np.sin(a) * r * 0.78 * k, np.full(6, -0.15 * h)], 1)
    neck = np.stack([np.cos(a) * r * k, np.sin(a) * r * k, h * (0.72 + rnd.uniform(-0.05, 0.05, 6))], 1)
    tip = np.array([rnd.uniform(-0.2, 0.2) * r, rnd.uniform(-0.2, 0.2) * r, h])
    cx, sx, cy, sy = math.cos(tilt[0]), math.sin(tilt[0]), math.cos(tilt[1]), math.sin(tilt[1])
    R = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]]) @ np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    lo, hi = np.array(lo), np.array(hi)
    for i in range(6):
        j = (i + 1) % 6
        t = 0.75 + 0.5 * rnd.random()
        q = np.array([base[i], base[j], neck[j], neck[i]])
        n = unit(np.cross(q[1] - q[0], q[3] - q[0]))
        c = np.array([lo * 0.8, lo * 0.8, lo + (hi - lo) * 0.62, lo + (hi - lo) * 0.62]) * t
        s.add(q @ R.T + np.array(at), [[0, 1, 2, 3]], np.concatenate([c, [[0], [0], [0.7], [0.7]]], 1), n=np.tile(n @ R.T, (4, 1)))
        q = np.array([neck[i], neck[j], tip])
        n = unit(np.cross(q[1] - q[0], q[2] - q[0]))
        c = np.array([lo + (hi - lo) * 0.7, lo + (hi - lo) * 0.7, hi]) * (0.85 + 0.4 * rnd.random())
        s.add(q @ R.T + np.array(at), [[0, 1, 2]], np.concatenate([c, [[0.7], [0.7], [1]]], 1), n=np.tile(n @ R.T, (3, 1)))


def crystals(s, at, size=1.0, seed=1, n=9, **kw):
    rnd = np.random.default_rng(seed)
    crystal(s, at, 2.6 * size, 0.34 * size, (rnd.uniform(-0.08, 0.08), rnd.uniform(-0.08, 0.08)), seed=seed, **kw)
    for i in range(n):
        a = i * math.tau / n + rnd.uniform(-0.3, 0.3)
        d = size * rnd.uniform(0.3, 0.7)
        t = rnd.uniform(0.25, 0.85)
        crystal(s, (at[0] + math.cos(a) * d, at[1] + math.sin(a) * d, at[2]), size * rnd.uniform(0.7, 1.9) * (1 - 0.35 * t), size * rnd.uniform(0.13, 0.24), (-math.sin(a) * t, math.cos(a) * t), a, seed=seed * 31 + i, **kw)


def crystal_material(power=0.55):
    """Lit from inside: glow by height, a sharp rim, a hard glint."""

    def build(g, out):
        c = g.attr("Col")
        h = g.attr("Col", "Alpha")
        n = g.geo("Normal")
        f = 1.0 - g.dot(n, g.geo("Incoming")).abs()
        p = g.geo("Position")
        veins = g.noise(g.vec("MULTIPLY", p, (2.0, 2.0, 0.7)), 1.6, 3.0, 1.5).step(0.5, 0.62) * 0.16
        col = kit.lit(g, c, edge=(0.05, 0.3), ao=0.3, spec=0.5, gloss=40.0)
        col = g.add(col, g.scale(c, (h * 0.8 + 0.25 + veins) * power))
        col = g.add(col, g.scale((0.75, 0.95, 1.0), f.step(0.55, 1.0) * 0.45))
        kit.surface(g, out, col)

    return kit.material("crystal", build)


def cap_material():
    """Mushroom skin: glossy, lit through at the rim."""

    def build(g, out):
        c = g.attr("Col")
        t = g.attr("Col", "Alpha")
        n = g.geo("Normal")
        f = 1.0 - g.dot(n, g.geo("Incoming")).abs()
        col = kit.lit(g, c, edge=(0.0, 0.5), ao=0.35, spec=0.55, gloss=22.0)
        col = g.add(col, g.scale(c, t * 0.25 * f + f.step(0.55, 1.0) * 0.8))
        kit.surface(g, out, col)

    return kit.material("cap", build)


def glow_material(name="glow", color=None, power=1.6, use_col=False):
    """Lit panes and lamps: hot in the middle of the height, warm at the edges."""
    base = srgb(color or 0xFFC766)

    def build(g, out):
        col = g.attr("Col") if use_col else base
        n = g.noise(g.geo("Position"), 1.1, 3.0)
        if not use_col:  # a warm room behind the pane: honey below, paler round the lamp
            col = g.mix(g.mul(col, (1.0, 0.62, 0.4)), g.mul(col, (1.0, 1.06, 1.25)), n.step(0.3, 0.66))
        kit.surface(g, out, g.scale(col, (n * 0.5 + 0.75) * power))

    return kit.material(name, build)
