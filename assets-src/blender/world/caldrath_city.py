"""What fills Caldrath (#265): the light versions of every house, two more common houses, trees and market stalls.

`caldrath.py` calls `make()`. A house comes three times: `cd-x` near, `cd-x-lite` from across the square (the same
script with its small things left out: flat timbers, no flowers, no worn edges) and `cd-x-block` far off (walls, roof,
a line of timber). Solid is the light one.
"""
import math

import numpy as np

import caldrath as cd
import caldrath_bloom as bloom
import caldrath_more as more
from caldrath import AWNING_L, PLASTER, POT, QUOIN, SLATE, STONE, TIMBER, TIMBER_L, box, put, quad, shade, spin, srgb
from kit import Soup

NOTHING = lambda *a, **k: None
_stick, _spin, _put = cd.stick, cd.spin, cd.put


def flat(s, a, b, wide, tall, col):
    """A timber in a wall: only the face one sees. What stands out of the wall is left out."""
    a, b = np.array(a, float), np.array(b, float)
    if abs(a[1] - b[1]) > 0.08:
        return
    d = b - a
    ln = np.linalg.norm(d)
    if ln < 0.5 or min(wide, tall) < 0.06:
        return
    e = np.cross(d / ln, [0, 1.0, 0]) * tall / 2
    o = np.array([0, -max(0.05, wide / 2), 0])
    quad(s, a - e + o, b - e + o, b + e + o, a + e + o, (*col[:3], 0.0), (0, -1, 0))


def plain_box(s, x0, x1, y0, y1, z0, z1, col, bevel=0.0):
    if sorted((abs(x1 - x0), abs(y1 - y0), abs(z1 - z0)))[1] < 0.5:
        return
    _stick(s, ((x0 + x1) / 2, (y0 + y1) / 2, min(z0, z1)), ((x0 + x1) / 2, (y0 + y1) / 2, max(z0, z1)), abs(x1 - x0), abs(y1 - y0), col)


def plain_spin(s, prof, sides, col, at=(0, 0, 0), smooth_=True, turn=0.0):
    if max(p[0] for p in prof) > 0.6:
        _spin(s, prof, min(sides, 8), col, at, smooth_, turn)


def plain_bar(s, x0, x1, y0, y1, z0, z1, col, _bevel=0):
    if abs(x1 - x0) > 0.08 and abs(z1 - z0) > 0.08:
        y = min(y0, y1)
        quad(s, (x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1), col, (0, -1, 0))


def plain_roof(s, x0, x1, half, z, rise, eave=0.55, verge=0.45, finial=(True, True), cy=0.0):
    k, kick, t = eave / half, 0.3, 0.2
    x0, x1 = x0 - verge, x1 + verge
    prof = [(half + eave + 0.12, z - rise * k * 0.62), (half - kick * half * 0.5, z + rise * kick * 0.5), (0.0, z + rise)]
    for sg in (-1, 1):
        for (ya, za), (yb, zb) in zip(prof, prof[1:]):
            n = np.array([0, sg * (zb - za), abs(ya - yb)])
            quad(s, (x0, cy + sg * ya, za), (x1, cy + sg * ya, za), (x1, cy + sg * yb, zb), (x0, cy + sg * yb, zb), SLATE, n)
            for x, e in ((x0, -1), (x1, 1)):
                quad(s, (x, cy + sg * ya, za), (x, cy + sg * yb, zb), (x, cy + sg * yb, zb - t * 1.6), (x, cy + sg * ya, za - t * 1.6), TIMBER_L, (e, 0, 0))
        (ya, za), (yb, zb) = prof[0], prof[1]
        quad(s, (x0, cy + sg * ya, za - t), (x1, cy + sg * ya, za - t), (x1, cy + sg * yb, zb - t), (x0, cy + sg * yb, zb - t), TIMBER, (0, 0, -1))
    # The ridge, dark against the slates.
    for sg in (-1, 1):
        quad(s, (x0, cy + sg * 0.17, z + rise - 0.02), (x1, cy + sg * 0.17, z + rise - 0.02), (x1, cy, z + rise + 0.13), (x0, cy, z + rise + 0.13), cd.RIDGE, (0, sg, 1.0))


def plain_arches(s, x0, x1, z0, z1, y0, y1, holes, col, n=14, ends=True):
    cd.hb.arch_wall(s, x0, x1, z0, z1, y0, y1, holes, col, 4, ends)


LITE = dict(
    stick=flat, box=plain_box, spin=plain_spin, bar=plain_bar, roof=plain_roof, arch_wall=plain_arches,
    timber=lambda s, a, b, t=0.22, col=TIMBER, depth=None: flat(s, a, b, depth or t, t, col),
    put=lambda name, *s: _put(f"{name[:-6]}-lite-glass" if name.endswith("-glass") else f"{name[:-5]}-lite-warm" if name.endswith("-warm") else f"{name}-lite", *s),
    **{k: NOTHING for k in ("blooms", "ivy", "arc", "quoins", "lantern", "pot", "barrel", "bench", "table", "sign", "smith_sign", "anvil", "wheel", "hydrangea", "urn", "balcony")},
)


def lite(make):
    """Runs a house's script again with its small things left out."""
    kept = [(m, k, getattr(m, k)) for m in (cd, more) for k in LITE if hasattr(m, k)]
    for m, k, _ in kept:
        setattr(m, k, LITE[k])
    try:
        make()
    finally:
        for m, k, v in kept:
            setattr(m, k, v)


def block(name, x0, x1, y0, y1, h, z1, rise, across=False, more_=None):
    """Far off: stone, plaster, a line of timber where they meet, the roof. `across`: the gable looks to the street."""
    s = Soup()
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    plain_box(s, x0, x1, y0, y1, -6, h, STONE)
    plain_box(s, x0 - 0.06, x1 + 0.06, y0 - 0.06, y1 + 0.06, h, h + 0.35, (*srgb(0x7E5A40), 0.0))
    plain_box(s, x0, x1, y0, y1, h + 0.35, z1, (*shade(PLASTER[:3], 0.88), PLASTER[3]))
    q = Soup()
    a, half = ((y1 - y0) / 2, (x1 - x0) / 2) if across else ((x1 - x0) / 2, (y1 - y0) / 2)
    for sg in (-1, 1):
        quad(q, (-a - 0.4, sg * (half + 0.6), z1 - 0.3), (a + 0.4, sg * (half + 0.6), z1 - 0.3), (a + 0.4, 0, z1 + rise), (-a - 0.4, 0, z1 + rise), SLATE, (0, sg * rise, half))
        q.add(np.array([(sg * a, -half, z1), (sg * a, half, z1), (sg * a, 0, z1 + rise)]), [[0, 1, 2]], PLASTER, n=np.tile([float(sg), 0, 0], (3, 1)))
    s.merge(q, cd.turned(90 if across else 0, cx, cy))
    if more_:
        more_(s)
    put(f"{name}-block", s)


# ---------------------------------------------------------------- trees


def crown(s, lumps, leaves, seed, cols, size, kind, twigs=0):
    """Sprays (caldrath_bloom.py) round the lumps, shaded as one crown: light where the sky sees them, deep underneath and between the lumps.
    `twigs`: how many more stand out of it, so that its edge is ragged."""
    rnd = np.random.default_rng(seed)
    at = np.array([l[:3] for l in lumps])
    rs = np.array([l[3] for l in lumps])
    mid = np.average(at, axis=0, weights=rs)
    low, high = (at[:, 2] - rs).min(), (at[:, 2] + rs).max()
    share = np.cumsum(rs ** 2) / (rs ** 2).sum()
    made = 0
    while made < leaves + twigs:
        i = int(np.searchsorted(share, rnd.random()))
        o = rnd.normal(size=3)
        o[2] = o[2] * 0.9 + 0.18
        o /= np.linalg.norm(o)
        edge = made >= leaves
        p = at[i] + o * np.array([1, 1, 0.86]) * rs[i] * (rnd.uniform(1.12, 1.5) if edge else rnd.uniform(0.82, 1.24))
        # Inside another lump nobody sees it.
        d = np.linalg.norm((p - at) / np.array([1, 1, 0.86]), axis=1) / rs
        if (np.delete(d, i) < (1.05 if edge else 0.86)).any():
            continue
        made += 1
        up = (p[2] - low) / (high - low)
        # Where two lumps meet lies shade.
        near = np.sort(d)[1] if len(d) > 1 else 2.0
        tone = np.clip(0.04 + 0.74 * up + 0.24 * o[2] + 0.3 * (min(near, 1.5) - 1.15) + rnd.normal() * 0.11, 0, 0.999) * (len(cols) - 1)
        a, b = srgb(cols[int(tone)]), srgb(cols[min(len(cols) - 1, int(tone) + 1)])
        col = np.array(a[:3]) * (1 - tone % 1) + np.array(b[:3]) * (tone % 1)
        n = (p - mid) / np.linalg.norm(p - mid) * 0.75 + o * 0.35 + np.array([0, 0, 0.3])
        bloom.spray(s, p, n, size * rnd.uniform(0.75, 1.2) if edge else size * rnd.uniform(0.6, 1.25), (*col, 0.0), bloom.TWIG if edge and kind == bloom.LEAF else kind)


BARK = (*srgb(0x6A4C38), 0.0)


def limb(s, pts, r0, r1, sides):
    """A stem or a branch through these points, thinner toward its end."""
    pts = np.array(pts, float)
    rings = []
    for i, p in enumerate(pts):
        d = pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]
        d /= np.linalg.norm(d)
        u = np.cross(d, [0.0, 1.0, 0.13])
        u /= np.linalg.norm(u)
        v = np.cross(d, u)
        r = r0 + (r1 - r0) * i / (len(pts) - 1)
        a = np.linspace(0, math.tau, sides, endpoint=False)
        rings.append((p + np.outer(np.cos(a), u) * r + np.outer(np.sin(a), v) * r, np.outer(np.cos(a), u) + np.outer(np.sin(a), v)))
    k = np.arange(sides)
    f = np.concatenate([np.stack([i * sides + k, i * sides + (k + 1) % sides, (i + 1) * sides + (k + 1) % sides, (i + 1) * sides + k], 1) for i in range(len(pts) - 1)])
    s.add(np.concatenate([r[0] for r in rings]), f, BARK, n=np.concatenate([r[1] for r in rings]))


def tree(name, seed, cols, tall=7.4, wide=2.5, lean=0.25, flat_=1.0):
    """A town tree: a stem that bends and forks, on every branch a cloud of leaves of its own size, sky between them, twigs at the edge."""
    rnd = np.random.default_rng(seed)
    mid = tall - wide * 1.05
    fork = mid - wide * 0.72
    bend = np.array([lean * math.cos(seed), lean * math.sin(seed), 0])
    top = np.array([*(bend[:2] * 1.5), mid + wide * 0.5 * flat_])
    lumps = [(*top, wide * 0.5)]
    turn = rnd.random() * 6
    for k in range(9):
        a = turn + k * 2.39996
        # Low ones reach far, high ones stay close; no two alike.
        high = k / 8
        far = wide * (0.86 - 0.5 * high) * rnd.uniform(0.82, 1.15)
        lumps.append((bend[0] + math.cos(a) * far, bend[1] + math.sin(a) * far, mid + wide * flat_ * (-0.42 + 0.8 * high) + rnd.uniform(-0.18, 0.18), wide * rnd.uniform(0.27, 0.43)))
    for tag in ("", "-lite"):
        s = Soup()
        sides = 4 if tag else 8
        stem = [(0, 0, -0.6), (0, 0, 0.05), bend * 0.25 + (0, 0, 0.7), bend * 0.8 + (0, 0, fork * 0.62), bend + (0, 0, fork)]
        limb(s, stem[1:] if tag else stem, 0.2 if tag else 0.27, 0.13, sides)
        if not tag:
            for k in range(5):
                a = turn + k * 1.2566
                limb(s, [(math.cos(a) * 0.12, math.sin(a) * 0.12, 0.42), (math.cos(a) * 0.3, math.sin(a) * 0.3, 0.08), (math.cos(a) * 0.52, math.sin(a) * 0.52, -0.1)], 0.13, 0.05, 5)
            for x, y, z, r in lumps:
                end = np.array([x, y, z - r * 0.1])
                foot = bend + (0, 0, fork - 0.12)
                knee = foot * 0.45 + end * 0.55 + np.array([0, 0, -0.18 * wide * 0.5])
                limb(s, [foot, knee, end], 0.1, 0.035, 5)
        # The shade inside, seen between the leaves.
        for x, y, z, r in lumps:
            k = r * (0.9 if tag else 0.7)
            deep = shade(srgb(cols[1]), 0.9 if tag else 0.8)
            _spin(s, [(0.01, -0.8 * k), (0.72 * k, -0.45 * k), (k, 0.05 * k), (0.7 * k, 0.58 * k), (0.01, 0.84 * k)], 5 if tag else 7, (*deep[:3], 0.0), (x, y, z))
        blossom = name.endswith("-c")
        crown(s, lumps, 70 if tag else 500, seed, cols, 0.8 if tag else 0.42, bloom.BLOSSOM if blossom else bloom.LEAF, 34 if tag else 130)
        put(name + tag, s)
        bloom.put(f"{name}{tag}-bloom", put, s)


# ---------------------------------------------------------------- the market


def cloth_roof(s, cloth, tag):
    """The striped cloth: it sags between its beams and falls in soft folds; a hem with scallops all round."""
    n, m = (5, 2) if tag else (14, 5)
    wave = lambda i: 0.0 if tag else 0.028 * math.cos(i * math.pi)
    for y0, z0, y1, z1, front in ((-1.62, 2.2, 0.1, 2.95, True), (1.42, 2.28, 0.1, 2.95, False)):
        def p(i, j):
            t = j / m
            return np.array([-1.85 + 3.7 * i / n, y0 + (y1 - y0) * t, z0 + (z1 - z0) * t - 0.13 * math.sin(math.pi * t) * (not tag) + wave(i) * (1 - t * 0.7)])
        for i in range(n):
            c = cloth if (i if tag else i // 2) % 2 == 0 else AWNING_L
            for j in range(m):
                q = [p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1)]
                nn = (0.14 * (1 if i % 2 else -1) * (not tag), -0.5 if front else 0.5, 1)
                quad(s, *q, c, nn)
                quad(s, *[v - (0, 0, 0.035) for v in q], (*shade(c[:3], 0.62), 0.0), (0, 0, -1))
            a, b = p(i, 0), p(i + 1, 0)
            o = np.array([0, -0.03 if front else 0.03, 0])
            # One round scallop to a stripe.
            za, zb = ((0.24, 0.24) if tag else (0.2, 0.36) if i % 2 == 0 else (0.36, 0.2))
            low = (a * 0.5 + b * 0.5) - (0, 0, 0.36 if tag else 0.325)
            # The hem has a front and a back, and a darker seam where it is sewn on.
            for e, k in ((o, 1.0), (o * 0, 0.6)):
                v = np.array([a, b, b - (0, 0, zb), low, a - (0, 0, za)]) + e
                s.add(v, [[0, 4, 3], [0, 3, 1], [1, 3, 2]], (*shade(c[:3], k), 0.0), n=np.tile(np.sign(o[1]) * np.array([0, 1.0, 0]) * (1 if k == 1.0 else -1), (5, 1)))
            if not tag:
                quad(s, a + o * 1.3, b + o * 1.3, b + o * 1.3 - (0, 0, 0.03), a + o * 1.3 - (0, 0, 0.03), (*shade(c[:3], 0.55), 0.0), (0, np.sign(o[1]), 0))


def stall(name, cloth, trade, seed):
    """Three metres of market: a framed stand under a striped cloth, a counter of boards, lit goods in rows. One buys from -y."""
    rnd = np.random.default_rng(seed)
    for tag in ("", "-lite"):
        s, h, w = Soup(), Soup(), Soup()
        cloth_roof(s, cloth, tag)
        for x in (-1.68, 1.68):
            for y, z in ((-1.45, 2.22), (1.25, 2.3)):
                _stick(s, (x, y, 0), (x, y, z), 0.1, 0.1, TIMBER)
        if tag:
            _stick(s, (-1.55, -0.55, 0.45), (1.55, -0.55, 0.45), 0.9, 0.86, TIMBER_L)
            for i in range(4):
                x = -1.2 + i * 0.8
                c = srgb(GOODS[trade][i % len(GOODS[trade])][0])
                quad(h, (x - 0.33, -1.0, 0.95), (x + 0.33, -1.0, 0.95), (x + 0.33, -0.2, 1.16), (x - 0.33, -0.2, 1.16), (*shade(c, 0.9), 0.0), (0, -0.3, 1))
            put(name + tag, s)
            put(f"{name}{tag}-warm", h)
            continue
        # The frame: feet, beams, braces.
        for x in (-1.68, 1.68):
            for y in (-1.45, 1.25):
                _stick(s, (x, y, 0), (x, y, 0.14), 0.2, 0.2, TIMBER)
                _stick(s, (x, y, 1.72), (x - math.copysign(0.42, x), y, 2.16), 0.07, 0.07, TIMBER_L)
            _stick(s, (x, -1.45, 2.2), (x, 0.1, 2.88), 0.08, 0.08, TIMBER)
            _stick(s, (x, 1.25, 2.27), (x, 0.1, 2.88), 0.08, 0.08, TIMBER)
        for y, z in ((-1.45, 2.14), (1.25, 2.2), (0.1, 2.86)):
            _stick(s, (-1.8, y, z), (1.8, y, z), 0.08, 0.09, TIMBER)
        # The counter: boards with gaps, each of its own tone, a rail, a foot; the top three planks with worn ends.
        _stick(s, (-1.5, -0.55, 0.45), (1.5, -0.55, 0.45), 0.8, 0.8, (*shade(TIMBER[:3], 0.4), 0.0))
        for y0, sg in ((-0.96, -1), (-0.14, 1)):
            for i in range(11):
                a, b = -1.53 + 3.06 * i / 11 + 0.012, -1.53 + 3.06 * (i + 1) / 11 - 0.012
                cd.bar(s, a, b, y0 - 0.02, y0 + 0.02, 0.06, 0.86 - 0.012 * (i % 2), (*shade(TIMBER_L[:3], rnd.uniform(0.78, 1.16)), 0.0))
            for z in (0.16, 0.7):
                cd.bar(s, -1.56, 1.56, y0 + sg * 0.02 - 0.02, y0 + sg * 0.02 + 0.02, z, z + 0.08, TIMBER)
        for x in (-1.53, 1.53):
            cd.bar(s, x - 0.02, x + 0.02, -0.96, -0.14, 0.06, 0.86, TIMBER_L)
        for i in range(3):
            y = -1.0 + i * 0.3
            e = rnd.uniform(-0.03, 0.03)
            cd.bar(s, -1.7 + e, 1.7 + e, y, y + 0.285, 0.87, 0.93, (*shade(TIMBER_L[:3], rnd.uniform(0.85, 1.12)), 0.0))
        # A cloth over the counter's front, in folds, its hem in the stall's colour.
        n = 16
        for i in range(n):
            a, b = -0.75 + 1.5 * i / n, -0.75 + 1.5 * (i + 1) / n
            ya, yb = (-1.03 - 0.022 * (1 + math.cos(k * math.pi)) for k in (i, i + 1))
            for z0, z1, c in ((0.95, 0.5, AWNING_L), (0.5, 0.4, cloth)):
                quad(s, (a, ya, z0), (b, yb, z0), (b, yb - 0.02, z1), (a, ya - 0.02, z1), (*shade(c[:3], 1.0 if i % 2 else 0.84), 0.0), (0.25 if i % 2 else -0.25, -1, 0.1))
        quad(s, (-0.75, -1.05, 0.945), (0.75, -1.05, 0.945), (0.75, -0.1, 0.945), (-0.75, -0.1, 0.945), AWNING_L, (0, 0, 1))
        # Two lanterns under the front beam.
        for x in (-0.85, 0.85):
            cd.bar(s, x - 0.008, x + 0.008, -1.22, -1.204, 1.98, 2.3, cd.IRON)
            _spin(s, [(0.001, 2.03), (0.09, 1.97), (0.075, 1.95)], 6, cd.IRON, (x, -1.21, 0))
            _spin(w, [(0.06, 1.95), (0.07, 1.8), (0.001, 1.78)], 6, cd.WARM, (x, -1.21, 0))
        wares(s, h, trade, rnd)
        # Beside it: a barrel, a crate, an open sack.
        cd.barrel(s, -2.05, -0.6, 0.9)
        for z0, turn in ((0.0, 0.1), (0.36, -0.25)):
            q = Soup()
            crate(q, 0.62, 0.5, 0.34)
            s.merge(q, cd.turned(math.degrees(turn), 2.15, -0.5, z0))
        _spin(s, [(0.24, 0), (0.33, 0.14), (0.31, 0.38), (0.25, 0.52), (0.29, 0.58), (0.24, 0.57), (0.22, 0.48)], 11, (*srgb(0xCDB68A), 0.0), (2.1, 0.4, 0))
        cd.heap(s, 2.1, 0.4, 0.42, 0.17, 0.17, 0.06, GOODS[trade][1], 12, rnd)
        put(name, s)
        put(f"{name}-warm", h)
        put(f"{name}-glass", w)


def crate(s, wide, deep, tall, col=TIMBER_L):
    """Slats on four corner posts, open above."""
    x, y = wide / 2, deep / 2
    quad(s, (-x, -y, 0.03), (x, -y, 0.03), (x, y, 0.03), (-x, y, 0.03), (*shade(col[:3], 0.45), 0.0), (0, 0, 1))
    for i in range(3):
        z = tall * (0.04 + 0.33 * i)
        c = (*shade(col[:3], 0.86 + 0.12 * ((i * 2) % 3)), 0.0)
        for sg in (-1, 1):
            cd.bar(s, -x, x, sg * y - 0.012, sg * y + 0.012, z, z + tall * 0.25, c)
            cd.bar(s, sg * x - 0.012, sg * x + 0.012, -y, y, z, z + tall * 0.25, c)
    for sx in (-1, 1):
        for sy in (-1, 1):
            cd.bar(s, sx * (x - 0.02) - 0.022, sx * (x - 0.02) + 0.022, sy * (y - 0.02) - 0.022, sy * (y - 0.02) + 0.022, 0, tall, TIMBER)


# What the three kinds of stall sell; every row one basket's colours.
GOODS = {
    "fruit": ((0xC9402F, 0xB5342A), (0xE2A336, 0xEDB548), (0x7BA23F, 0x93B84E), (0xD86F35, 0xE58440), (0x6E3F72, 0x84508A)),
    "bread": ((0xD9A764, 0xC98F4A), (0xB98248, 0xA8713A), (0xE9C65C, 0xDDB24A), (0xC79A5C, 0xDDB478)),
    "cloth": ((0x7E4F9A, 0x9468B0), (0xE7DCC8, 0xF2EADA), (0x4F86A8, 0x6A9EBC), (0xC75D7C, 0xD67A94)),
}


def wares(s, h, trade, rnd):
    """Two rows on the counter, the back one raised; more hangs from the beam above."""
    cd.bar(h, -1.6, 1.6, -0.5, -0.12, 0.93, 1.12, (*shade(TIMBER_L[:3], 0.55), 0.0))
    rows = GOODS[trade]
    if trade == "cloth":
        for i in range(9):
            # Rolls that lie side by side, their ends to the buyer.
            q = Soup()
            c = rows[i % 4][i // 4 % 2]
            _spin(q, [(0.001, 0.0), (0.05, 0.002), (0.052, 0.01), (0.105, 0.0), (0.11, 0.02), (0.11, 0.66), (0.001, 0.66)], 10, (*srgb(c), 0.0))
            h.merge(q, np.array([[1, 0, 0, -1.4 + i * 0.35], [0, 0, 1, -0.98 + 0.03 * (i % 3)], [0, -1, 0, 1.05 + 0.1 * (i % 2)], [0, 0, 0, 1.0]]))
        for i in range(6):
            for k in range(4):
                x = -1.3 + i * 0.52
                cd.bar(h, x - 0.19, x + 0.18, -0.46, -0.14, 1.13 + k * 0.065, 1.185 + k * 0.065, (*srgb(rows[(i + k) % 4][k % 2]), 0.0))
        for i in range(5):
            # Lengths of cloth over the beam.
            a = -1.25 + i * 0.62
            c = srgb(rows[(i + 1) % 4][0])
            for k in range(4):
                x0, x1 = a - 0.2 + k * 0.1, a - 0.1 + k * 0.1
                z = 1.62 + 0.09 * (i % 2)
                y = 1.2 - 0.025 * (k % 2)
                for sg in (-1, 1):
                    quad(h, (x0, y, z), (x1, 1.175 + 0.025 * (k % 2), z), (x1, 1.2, 2.2), (x0, 1.2, 2.2), (*shade(c, 1.0 if k % 2 else 0.82), 0.0), (0, sg, 0))
        return
    for i in range(4):
        q = Soup()
        crate(q, 0.7, 0.44, 0.16)
        x = -1.2 + i * 0.8
        if trade == "fruit":
            cd.heap(q, 0, 0, 0.08, 0.27, 0.15, 0.072, rows[i], 17, rnd)
        else:
            for k in range(5):
                loaf(q, -0.24 + k * 0.12, rnd.uniform(-0.03, 0.03), 0.13 + 0.05 * (k % 2), rows[i % 2][k % 2], rnd.uniform(0.15, 0.19), 90)
        a = math.radians(17)
        h.merge(q, np.array([[1, 0, 0, x], [0, math.cos(a), -math.sin(a), -0.78], [0, math.sin(a), math.cos(a), 1.0], [0, 0, 0, 1.0]]))
        # The row behind it.
        if trade == "fruit":
            _spin(h, [(0.19, 0), (0.28, 0.14), (0.26, 0.15), (0.18, 0.04)], 10, (*srgb(0xB98A52), 0.0), (x + 0.1, -0.31, 1.12))
            cd.heap(h, x + 0.1, -0.31, 1.2, 0.19, 0.19, (0.1, 0.075, 0.13, 0.07)[i], rows[(i + 2) % 5], (8, 11, 5, 12)[i], rnd)
        else:
            for k in range(3 - i % 2):
                _spin(h, [(0.17, 0), (0.185, 0.06), (0.17, 0.12), (0.001, 0.125)], 12, (*srgb(rows[2][k % 2]), 0.0), (x + 0.05 * k, -0.31, 1.12 + 0.125 * k))
    for i in range(7):
        # Strings of garlic and onions, or rings of bread, on the front beam.
        x = -1.45 + i * 0.48
        if abs(abs(x) - 0.85) < 0.14:
            continue
        cd.bar(s, x - 0.006, x + 0.006, -1.42, -1.408, 1.9, 2.14, (*srgb(0xBFA878), 0.0))
        for k in range(4):
            c = (0xEFE6D2, 0xC46A3A)[i % 2] if trade == "fruit" else 0xC07F3E
            _spin(h, [(0.004, 0.085), (0.012, 0.05), (0.042, 0.02), (0.05, -0.008), (0.034, -0.038), (0.001, -0.046)] if trade == "fruit" else [(0.03, 0.025), (0.055, 0.0), (0.03, -0.025)], 8, (*shade(srgb(c), 1.0 - 0.07 * (k % 2)), 0.0), (x + (0.034 * (-1) ** k if trade == "fruit" else 0), -1.415, 1.92 - k * 0.066))


def loaf(s, x, y, z, col, long, deg):
    q = Soup()
    _spin(q, [(0.001, -long), (0.055, -long * 0.75), (0.075, 0), (0.055, long * 0.75), (0.001, long)], 7, (*srgb(col), 0.0))
    a = math.radians(deg)
    s.merge(q, np.array([[1, 0, math.cos(a), x], [0, 0, math.sin(a), y], [0, 1, 0, z], [0, 0, 0, 1.0]]) if deg != 90 else np.array([[1, 0, 0, x], [0, 0, 1, y], [0, -1, 0, z], [0, 0, 0, 1.0]]))


def inlay():
    """The country's white dragon let into the middle of the great market, brass round it; its head to the castle (+y)."""
    from caldrath_castle import crest

    s = Soup()
    # 0.7: laid slabs, so that joints, wear and polish run on through it.
    brass, pale = (*srgb(0xC08A3A), 0.7), (*srgb(0xE6E2DA), 0.7)
    # From the wall it was drawn for down onto the floor.
    lay = np.array([[1, 0, 0, 0], [0, 0, 1, 0], [0, -1, 0, 0], [0, 0, 0, 1.0]])
    crest(s, lay, 0, 0, 0, 6.4, pale)
    for r, w in ((4.55, 0.022), (4.85, 0.045), (6.1, 0.022)):
        for i in range(96):
            a, b = i * math.tau / 96, (i + 1) * math.tau / 96
            p = lambda t, k: (math.cos(t) * k, math.sin(t) * k, 0)
            quad(s, p(a, r - w), p(a, r + w), p(b, r + w), p(b, r - w), brass, (0, 0, 1))
    # Scales between the rings.
    for i in range(24):
        a = i * math.tau / 24
        c, n = np.array([math.cos(a), math.sin(a), 0]), np.array([-math.sin(a), math.cos(a), 0])
        for k in (0.0, 1.0):
            # Fine outlines, not filled: brass let in, not paint.
            tip, wing = c * (5.12 + 0.76 * k), 0.2
            for m in (-1, 1):
                a_, b_ = tip, c * 5.5 + n * wing * m
                side = np.cross(b_ - a_, [0, 0, 1.0])
                side = side / np.linalg.norm(side) * 0.016
                quad(s, a_ - side, b_ - side, b_ + side, a_ + side, brass, (0, 0, 1))
    put("cd-inlay", s)


def make():
    inlay()
    houses = (
        lambda: cd.common("cd-common-a", 7.0, 7.6, 3.1, 2.9, 4.6, 1),
        lambda: cd.common("cd-common-b", 9.0, 8.0, 3.0, 2.8, 4.8, 2, cross=False, shop="fruit"),
        lambda: cd.common("cd-common-c", 8.0, 8.4, 3.3, 3.1, 5.6, 4),
        lambda: cd.common("cd-common-d", 10.4, 8.2, 3.1, 2.9, 4.7, 3, cross=False, shop="ware"),
    )
    houses[2]()
    houses[3]()
    for h in (*houses, cd.tavern, more.craft, more.noble, more.village):
        lite(h)
    for n, wide, deep, h1, h2, rise in (("a", 7, 7.6, 3.1, 2.9, 4.6), ("b", 9, 8, 3, 2.8, 4.8), ("c", 8, 8.4, 3.3, 3.1, 5.6), ("d", 10.4, 8.2, 3.1, 2.9, 4.7)):
        block(f"cd-common-{n}", -wide / 2, wide / 2, -deep / 2, deep / 2, h1, h1 + h2, rise)
    block("cd-tavern", -5.75, 5.75, -4.5, 4.5, 3.5, 9.4, 5.0)
    block("cd-craft", -4.4, 3.4, -4.25, 4.25, 3.15, 4.15, 4.5, across=True, more_=lambda s: plain_box(s, 3.4, 4.5, -3.3, -2.0, 0, 9.8, STONE))

    def turret(s):
        _spin(s, [(1.55, -3), (1.55, 10)], 7, STONE, (6.25, -4.3, 0))
        _spin(s, [(2.1, 9.8), (0.05, 15)], 7, SLATE, (6.25, -4.3, 0))
        for x in (-4.0, 2.6):
            plain_box(s, x - 1.9, x + 1.9, -5.4, -4, 0, 6.8, PLASTER)

    block("cd-noble", -6.5, 6.0, -4.6, 5.0, 3.6, 6.8, 4.6, more_=turret)
    tree("cd-tree-a", 21, [0x234A26, 0x336629, 0x4C8232, 0x76A544], 7.8, 2.6)
    tree("cd-tree-b", 22, [0x2A4F27, 0x406E2D, 0x638C38, 0x93B250], 6.6, 2.25, 0.3, 0.85)
    tree("cd-tree-c", 23, [0xCB86A4, 0xE6A3BB, 0xF6C6D1, 0xFFEBEA], 6.2, 2.5, 0.4, 0.75)
    stall("cd-stall-a", (*srgb(0x9C2F3C), 0.0), "fruit", 1)
    stall("cd-stall-b", (*srgb(0x35598F), 0.0), "bread", 2)
    stall("cd-stall-c", (*srgb(0xC68A2E), 0.0), "cloth", 3)
