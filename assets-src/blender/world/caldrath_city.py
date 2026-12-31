"""What fills Caldrath (#265): the light versions of every house, two more common houses, trees and market stalls.

`caldrath.py` calls `make()`. A house comes three times: `cd-x` near, `cd-x-lite` from across the square (the same
script with its small things left out: flat timbers, no flowers, no worn edges) and `cd-x-block` far off (walls, roof,
a line of timber). Solid is the light one.
"""
import math

import numpy as np

import caldrath as cd
import caldrath_bloom as bloom
import caldrath_goods as goods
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


def blob(s, v, c, square=False):
    """A ware from across the square: its size and its mean colour, eight triangles round or five faces square."""
    lo, hi = v.min(0), v.max(0)
    m, h = (lo + hi) / 2, (hi - lo) / 2
    if square:
        for ax, sg in ((1, -1), (0, -1), (0, 1), (2, 1)):
            a, b = [i for i in range(3) if i != ax]
            p = [m + [0 if i == ax else (x if i == a else y) * h[i] for i in range(3)] + [sg * h[i] if i == ax else 0 for i in range(3)] for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
            quad(s, *p, (*c[:3], 0.0), [sg if i == ax else 0 for i in range(3)])
        return
    tips = np.array([(1, 0, 0), (0, 1, 0), (-1, 0, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)], float)
    s.add(m + tips * h * 1.1, [[i, (i + 1) % 4, 4] for i in range(4)] + [[(i + 1) % 4, i, 5] for i in range(4)], (*c[:3], 0.0), n=tips)


class PlainGoods:
    """caldrath_goods for the light versions: everything sold as one `blob`, a heap as a single one."""

    pose = staticmethod(goods.pose)

    def __getattr__(self, name):
        real, square = getattr(goods, name), name in ("folded", "bolt", "draped")

        def plain(s, *a, **k):
            q = Soup()
            # What a heap is made of comes in as a light version itself.
            back = real(q, *(getattr(x, "real", x) for x in a), **k)
            blob(s, q.verts(), np.concatenate(q.c).mean(0), square)
            return back

        plain.real = real
        return plain


LITE = dict(
    goods=PlainGoods(), jar=lambda s, x, y, z, k, col, band: blob(s, np.array([[x - 0.15 * k, y - 0.15 * k, z], [x + 0.15 * k, y + 0.15 * k, z + 0.4 * k]]), srgb(col)),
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


# 0.075: bark (masonry.ts).
BARK = (*srgb(0x76604E), 0.075)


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
                c = srgb(GOODS[trade][i])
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
        # An open sack or a tub of what is sold.
        _spin(s, [(0.24, 0), (0.33, 0.14), (0.31, 0.38), (0.25, 0.52), (0.29, 0.58), (0.24, 0.57), (0.22, 0.48), (0.001, 0.46)], 11, (*srgb(0xCDB68A), 0.0), (2.1, 0.4, 0))
        more_ = {"fruit": (goods.apple, 0.05, 0), "greens": (goods.onion, 0.045, 0.5), "bread": (goods.boule, 0.07, 0.4), "meat": (goods.onion, 0.045, 0.5)}.get(trade)
        if more_:
            goods.pile(h, more_[0], 2.1, 0.4, 0.45, 0.17, 0.17, more_[1], 13 if more_[1] < 0.06 else 6, rnd, lie=more_[2])
        elif trade == "cloth":
            for k in range(4):
                goods.bolt(h, goods.pose(2.1 + 0.1 * math.cos(k * 1.6), 0.4 + 0.1 * math.sin(k * 1.6), 0.3, k, 0.1 * math.sin(k), 0.1 * math.cos(k), 0.9), k, 0.8)
        else:
            goods.posy(h, 2.1, 0.4, 0.45, "sunflower", srgb(0xF2B82A), 760, 9, 0.24, 0.6, 0.1)
        put(name, s)
        bloom.put(f"{name}-bloom", put, h)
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


# What the stalls sell; the first colour of each is the light version's.
GOODS = {
    "fruit": (0xC9402F, 0xE2A336, 0x7BA23F, 0x6E3F72),
    "greens": (0xD9771F, 0x86B05A, 0xE07A24, 0x2F5B2C),
    "bread": (0xC98F4A, 0xA8713A, 0xD69A4C, 0x9A5522),
    "meat": (0x7E3B1C, 0xE5B844, 0xB05A3A, 0xEFE2CC),
    "cloth": (0x7E4F9A, 0xE7DCC8, 0x3F7FA6, 0xC75D7C),
    "flowers": (0xE8709A, 0xF2C230, 0x8A6FE0, 0xF6F0E4),
}


def wares(s, h, trade, rnd):
    """Two rows on the counter, the back one raised; more hangs from the beam above. Each thing has its own shape (caldrath_goods.py)."""
    cd.bar(h, -1.6, 1.6, -0.5, -0.12, 0.93, 1.12, (*shade(TIMBER_L[:3], 0.55), 0.0))
    P = goods.pose
    tilt = math.radians(17)
    front = [(-1.2 + i * 0.8, P(-1.2 + i * 0.8, -0.78, 1.0, tip=tilt)) for i in range(4)]

    def crates(fill):
        for i, (x, M) in enumerate(front):
            q = Soup()
            crate(q, 0.7, 0.44, 0.15)
            fill(q, i)
            h.merge(q, M)
            goods.label(h, x + 0.2, -1.05, 1.0)

    if trade == "fruit":
        def fill(q, i):
            make, r, n, kw = ((goods.apple, 0.05, 19, {}), (goods.mango, 0.055, 14, {}), (goods.pear, 0.05, 15, {}), (goods.orange, 0.046, 20, {}))[i]
            goods.pile(q, make, 0, 0, 0.07, 0.27, 0.15, r, n, rnd, lie=0.0 if i in (0, 3) else 1.35, **kw)
        crates(fill)
        for x, k in ((-1.15, 0), (-0.75, 1), (0.7, 2)):
            goods.basket(h, x, -0.31, 1.12, 0.17)
            if k == 1:
                goods.pile(h, goods.orange, x, -0.31, 1.22, 0.11, 0.11, 0.04, 11, rnd, lie=1.2, lemon=True)
            else:
                goods.pile(h, goods.apple, x, -0.31, 1.22, 0.11, 0.11, 0.046, 10, rnd, green=k == 2)
        goods.melon(h, P(-0.3, -0.3, 1.24, 0.4), rnd)
        goods.melon(h, P(-0.02, -0.28, 1.24, 1.2, 0.3), rnd)
        goods.melon(h, P(0.28, -0.36, 1.245, 0.15), rnd, cut=True)
        for i in range(5):
            goods.grapes(h, P(1.02 + 0.13 * i, -0.34 + 0.05 * (i % 2), 1.19 + 0.03 * (i % 2), i * 1.3, 1.25), rnd, (0x5E2F6E, 0x9DB84A)[i % 2])
        for x, c in ((-1.3, 0x5E2F6E), (-0.42, 0x9DB84A), (0.42, 0x5E2F6E), (1.3, 0x9DB84A)):
            cd.bar(s, x - 0.005, x + 0.005, -1.42, -1.41, 1.98, 2.14, (*srgb(0xBFA878), 0.0))
            for k in range(2):
                goods.grapes(h, P(x + 0.05 * (k * 2 - 1), -1.415, 1.92 - 0.06 * k, k * 2), rnd, c)
    elif trade == "greens":
        def fill(q, i):
            if i == 0:
                for a, b in ((-0.2, 0.02), (0.06, -0.06), (0.22, 0.08)):
                    goods.cabbage(q, P(a, b, 0.13, a * 9, k=1.15), rnd)
            elif i == 1:
                for k in range(4):
                    goods.carrots(q, P(-0.24 + k * 0.16, 0.13, 0.1 + 0.02 * (k % 2), math.pi, k=1.25), rnd)
            elif i == 2:
                goods.pile(q, goods.onion, 0, 0, 0.07, 0.27, 0.15, 0.045, 18, rnd, lie=0.5)
            else:
                for k in range(4):
                    goods.carrots(q, P(-0.24 + k * 0.16, 0.13, 0.1 + 0.02 * (k % 2), math.pi, k=1.2), rnd, c=0xF0E6D2)
        crates(fill)
        for x, k, y in ((-1.3, 1.1, -0.3), (-0.98, 0.8, -0.38), (-0.68, 0.95, -0.27), (1.28, 1.05, -0.3)):
            goods.pumpkin(h, P(x, y, 1.12 + 0.075 * k, x * 3), rnd, k)
        for x in (-0.3, 0.02):
            goods.melon(h, P(x, -0.3, 1.24, x * 5), rnd)
        for x in (0.42, 0.68, 0.94):
            goods.cabbage(h, P(x, -0.3, 1.2, x * 7, k=1.15), rnd)
        for i, x in enumerate((-1.42, -1.1, -0.45, 0.45, 1.1, 1.42)):
            cd.bar(s, x - 0.006, x + 0.006, -1.42, -1.408, 1.9, 2.14, (*srgb(0xBFA878), 0.0))
            for k in range(6):
                goods.onion(h, P(x + 0.036 * (-1) ** k, -1.415 + 0.02 * (k % 3 - 1), 1.93 - k * 0.05, k, 0, 0.5 * (-1) ** k, 0.95), rnd, (0xC0703A, 0xEFE6D2)[i % 2])
    elif trade == "bread":
        def fill(q, i):
            if i in (0, 2):
                for k in range(6):
                    goods.batard(q, P(-0.27 + (k % 5) * 0.135 + (0.07 if k > 4 else 0), 0, 0.07 + 0.085 * (k > 4), math.pi / 2 + rnd.normal() * 0.08, k=1.1), rnd)
            elif i == 1:
                for k in range(8):
                    goods.boule(q, P(-0.24 + (k % 4) * 0.16, -0.09 + 0.17 * (k // 4), 0.07, k, k=0.82), rnd)
            else:
                for k in range(9):
                    goods.pretzel(q, P(-0.24 + (k % 5) * 0.12, -0.06 + 0.1 * (k // 5), 0.11 + 0.012 * k, rnd.normal() * 0.3, -1.15, k=1.05), rnd)
        crates(fill)
        for x in (-1.25, -0.95):
            goods.pie(h, P(x, -0.31, 1.12, k=1.3), rnd)
        for i in range(3):
            goods.boule(h, P(-0.55 + 0.24 * i, -0.3, 1.12, i, k=1.2), rnd)
        goods.boule(h, P(-0.43, -0.3, 1.22, 1, k=1.1), rnd)
        # Long ones stand in a tall basket.
        goods.basket(h, 0.42, -0.3, 1.12, 0.15, 0.24)
        for i in range(8):
            a = i * 2.4
            goods.batard(h, P(0.42 + 0.075 * math.cos(a), -0.3 + 0.06 * math.sin(a), 1.4, 0, 0.12 * math.sin(a), math.pi / 2 + 0.14 * math.cos(a), 1.25), rnd)
        goods.eggs(h, P(0.85, -0.3, 1.12, k=1.25), rnd)
        goods.pie(h, P(1.2, -0.31, 1.12, k=1.35), rnd)
        cd.bar(s, -1.5, -1.0, -1.43, -1.4, 1.98, 2.0, TIMBER)
        for i in range(8):
            x = -1.45 + i * 0.41
            if abs(abs(x) - 0.85) > 0.12:
                cd.bar(s, x - 0.004, x + 0.004, -1.42, -1.412, 1.95, 2.14, (*srgb(0xBFA878), 0.0))
                goods.pretzel(h, P(x, -1.42, 1.88, 0, 0, 0, 1.25), rnd)
    elif trade == "meat":
        def fill(q, i):
            if i == 0:
                for k in range(4):
                    goods.roast(q, P(-0.23 + k * 0.15, -0.02 + 0.05 * (k % 2), 0.13, 0.35 * (k % 2), -1.35, k=0.95), rnd)
            elif i == 1:
                for k in range(3):
                    goods.wheel(q, P(-0.2 + k * 0.2, 0, 0.04, 3.6 + k, 0.0, k=0.85), rnd, True, (0xE5B844, 0xC9502F, 0xE8DFC6)[k])
            elif i == 2:
                for k in range(3):
                    goods.sausages(q, P(0, -0.12 + 0.12 * k, 0.12, 0, 1.45, k=1.7), rnd)
            else:
                goods.eggs(q, P(-0.17, 0, 0.03, k=1.15), rnd)
                goods.eggs(q, P(0.17, 0, 0.03, 1, k=1.15), rnd)
        crates(fill)
        # The great joint in the middle on its board.
        cd.bar(h, -0.32, 0.32, -0.46, -0.16, 1.12, 1.15, TIMBER_L)
        goods.roast(h, P(-0.05, -0.3, 1.27, 0, 0, math.pi / 2, 1.35), rnd, 1.05)
        for i, x in enumerate((-1.25, -0.8)):
            for k in range(3 - i):
                goods.wheel(h, P(x, -0.31, 1.12 + 0.085 * k, 3.9 + k, k=1.12), rnd, k == 2 - i, (0xE5B844, 0xC9502F)[i])
        for x in (0.7, 1.2):
            goods.ham(h, P(x, -0.26, 1.24, x, -1.45, k=0.95), rnd)
        for i, x in enumerate((-1.4, -1.08, -0.45, 0.0, 0.45, 1.08, 1.4)):
            cd.bar(s, x - 0.006, x + 0.006, -1.42, -1.408, 2.0 if i % 2 else 1.84, 2.14, cd.IRON)
            if i % 2:
                goods.sausages(h, P(x, -1.415, 2.02, 0, 0, 0, 0.9), rnd)
            else:
                goods.ham(h, P(x, -1.415, 1.86, i, k=0.95), rnd)
    elif trade == "cloth":
        for i in range(8):
            # Rolls that lie side by side, their ends to the buyer, the next row in the gaps.
            goods.bolt(h, P(-1.36 + i * 0.39, -0.98 + 0.03 * (i % 3), 1.04, tip=-math.pi / 2), i, 0.44)
        for i in range(7):
            goods.bolt(h, P(-1.165 + i * 0.39, -0.95, 1.2, tip=-math.pi / 2), i + 3, 0.4)
        for i in range(6):
            z = 1.12
            for k in range(3 + i % 2):
                z += goods.folded(h, -1.3 + i * 0.52 + 0.01 * k, -0.47, z, i + k * 2, 0.4)
        for i in range(6):
            goods.draped(h, -1.4 + i * 0.56, 1.2, 2.2, 1.42 - 0.16 * (i % 2), i, 0.5)
    else:
        kinds = ("tulip", "daisy", "rose", "sunflower", "spike", "tulip", "rose", "daisy")
        cols = (0xE2475A, 0xF6F0E4, 0xE8709A, 0xF2B82A, 0x8A6FE0, 0xF0A23A, 0xF3E6D8, 0xE9A6C8)
        for i in range(6):
            x = -1.32 + i * 0.53
            _spin(h, [(0.09, 0.0), (0.13, 0.2), (0.135, 0.21), (0.11, 0.2), (0.001, 0.17)], 10, (*srgb((0x8FA0A8, 0xB4683F)[i % 2]), 0.0), (x, -0.78, 0.94))
            goods.posy(h, x, -0.78, 1.1, kinds[i], srgb(cols[i]), 700 + i, 11, 0.17, 0.26, 0.062 if kinds[i] != "sunflower" else 0.085, 0.0)
            _spin(h, [(0.08, 0.0), (0.12, 0.2), (0.125, 0.21), (0.1, 0.2), (0.001, 0.17)], 10, (*srgb((0xC98A54, 0x7FA0C0)[i % 2]), 0.0), (x + 0.2 * (i < 5), -0.3, 1.12))
            goods.posy(h, x + 0.2 * (i < 5), -0.3, 1.28, kinds[(i + 3) % 8], srgb(cols[(i + 3) % 8]), 720 + i, 11, 0.17, 0.34, 0.062, 0.0)
        for i, x in enumerate((-1.35, -0.45, 0.45, 1.35)):
            # Bunches hung upside down to dry.
            cd.bar(s, x - 0.005, x + 0.005, -1.42, -1.41, 2.0, 2.14, (*srgb(0xBFA878), 0.0))
            q = Soup()
            goods.posy(q, 0, 0, 0, kinds[4 if i % 2 else 2], srgb((0xB08CC8, 0xD9899A)[i % 2]), 740 + i, 8, 0.09, 0.2, 0.04, 0.0, False)
            h.merge(q, P(x, -1.415, 2.03, tip=math.pi))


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
    import caldrath_houses
    import caldrath_trees

    caldrath_houses.make()

    caldrath_trees.make()
    stall("cd-stall-a", (*srgb(0x9C2F3C), 0.0), "fruit", 1)
    stall("cd-stall-b", (*srgb(0x35598F), 0.0), "bread", 2)
    stall("cd-stall-c", (*srgb(0xC68A2E), 0.0), "cloth", 3)
    stall("cd-stall-d", (*srgb(0x4B7A45), 0.0), "greens", 4)
    stall("cd-stall-e", (*srgb(0xA5512C), 0.0), "meat", 5)
    stall("cd-stall-f", (*srgb(0x9A4F86), 0.0), "flowers", 6)
