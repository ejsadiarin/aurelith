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


def crown(s, lumps, leaves, seed, cols, size, kind):
    """Sprays (caldrath_bloom.py) round the lumps, shaded as one crown: light where the sky sees them, deep underneath and between the lumps."""
    rnd = np.random.default_rng(seed)
    at = np.array([l[:3] for l in lumps])
    rs = np.array([l[3] for l in lumps])
    mid = np.average(at, axis=0, weights=rs)
    low, high = (at[:, 2] - rs).min(), (at[:, 2] + rs).max()
    share = np.cumsum(rs ** 2) / (rs ** 2).sum()
    made = 0
    while made < leaves:
        i = int(np.searchsorted(share, rnd.random()))
        o = rnd.normal(size=3)
        o[2] = o[2] * 0.9 + 0.18
        o /= np.linalg.norm(o)
        p = at[i] + o * np.array([1, 1, 0.86]) * rs[i] * rnd.uniform(0.86, 1.2)
        # Inside another lump nobody sees it.
        d = np.linalg.norm((p - at) / np.array([1, 1, 0.86]), axis=1) / rs
        if (np.delete(d, i) < 0.86).any():
            continue
        made += 1
        up = (p[2] - low) / (high - low)
        # Where two lumps meet lies shade.
        near = np.sort(d)[1] if len(d) > 1 else 2.0
        tone = np.clip(0.08 + 0.78 * up + 0.22 * o[2] + 0.28 * (min(near, 1.5) - 1.15) + rnd.normal() * 0.09, 0, 0.999) * (len(cols) - 1)
        a, b = srgb(cols[int(tone)]), srgb(cols[min(len(cols) - 1, int(tone) + 1)])
        col = np.array(a[:3]) * (1 - tone % 1) + np.array(b[:3]) * (tone % 1)
        n = (p - mid) / np.linalg.norm(p - mid) * 0.75 + o * 0.35 + np.array([0, 0, 0.3])
        bloom.spray(s, p, n, size * rnd.uniform(0.65, 1.25), (*col, 0.0), kind)


def tree(name, seed, cols, tall=7.4, wide=2.5):
    """A town tree: a stem that forks into its crown, the crown in loose clouds, no two the same size."""
    rnd = np.random.default_rng(seed)
    mid = tall - wide * 1.15
    lumps = [(rnd.uniform(-0.2, 0.2), rnd.uniform(-0.2, 0.2), mid + wide * 0.42, wide * 0.66)]
    for k, a in enumerate(np.arange(6) * 1.047 + rnd.random()):
        far = wide * rnd.uniform(0.5, 0.66)
        lumps.append((math.cos(a) * far, math.sin(a) * far, mid - 0.45 + (0.55 if k % 2 else -0.15) + rnd.uniform(-0.2, 0.2), wide * rnd.uniform(0.42, 0.56)))
    for tag in ("", "-lite"):
        s = Soup()
        fork = mid - wide * 0.62
        _spin(s, [(0.34, -0.6), (0.23, 0.12), (0.17, 0.9), (0.15, fork)], 5 if tag else 8, TIMBER_L)
        if not tag:
            for x, y, z, r in lumps[1:]:
                _stick(s, (0, 0, fork - 0.25), (x * 0.72, y * 0.72, z - r * 0.2), 0.12, 0.12, TIMBER_L)
        # The shade inside, seen between the leaves.
        for x, y, z, r in lumps:
            k = r * (0.93 if tag else 0.84)
            deep = shade(srgb(cols[1 if tag else 0]), 0.95 if tag else 0.8)
            _spin(s, [(0.01, -0.8 * k), (0.72 * k, -0.45 * k), (k, 0.05 * k), (0.7 * k, 0.58 * k), (0.01, 0.84 * k)], 5 if tag else 7, (*deep[:3], 0.0), (x, y, z))
        crown(s, lumps, 60 if tag else 420, seed, cols, 0.85 if tag else 0.42, bloom.BLOSSOM if name.endswith("-c") else bloom.LEAF)
        put(name + tag, s)
        bloom.put(f"{name}{tag}-bloom", put, s)


# ---------------------------------------------------------------- the market


def stall(name, cloth, goods, seed):
    """Three metres of market: four posts, a striped cloth, a counter and what is sold on it. One buys from -y."""
    rnd = np.random.default_rng(seed)
    for tag in ("", "-lite"):
        s = Soup()
        n = 7 if not tag else 5
        for i in range(n):
            a, b = -1.75 + 3.5 * i / n, -1.75 + 3.5 * (i + 1) / n
            c = cloth if i % 2 == 0 else AWNING_L
            for y0, z0, y1, z1, nn in ((-1.55, 2.2, 0.1, 2.95, (0, -0.5, 1)), (1.35, 2.3, 0.1, 2.95, (0, 0.5, 1))):
                quad(s, (a, y0, z0), (b, y0, z0), (b, y1, z1), (a, y1, z1), c, nn)
                quad(s, (a, y0, z0 - 0.03), (b, y0, z0 - 0.03), (b, y1, z1 - 0.03), (a, y1, z1 - 0.03), (*shade(c[:3], 0.7), 0.0), (0, 0, -1))
            v = np.array([(a, -1.56, 2.2), (b, -1.56, 2.2), (b, -1.56, 1.98), ((a + b) / 2, -1.56, 1.86), (a, -1.56, 1.98)])
            s.add(v, [[0, 4, 3], [0, 3, 1], [1, 3, 2]], c, n=np.tile([0, -1.0, 0], (5, 1)))
        for x in (-1.6, 1.6):
            for y, z in ((-1.4, 2.25), (1.2, 2.35)):
                _stick(s, (x, y, 0), (x, y, z), 0.1, 0.1, TIMBER)
        _stick(s, (-1.55, -0.55, 0.45), (1.55, -0.55, 0.45), 0.9, 0.86, TIMBER_L)
        if not tag:
            _stick(s, (-1.7, -0.55, 0.92), (1.7, -0.55, 0.92), 1.1, 0.07, TIMBER)
            for i in range(4):
                x = -1.2 + i * 0.8
                for a, b, c, d in ((-0.36, 0.36, -0.98, -0.94), (-0.36, 0.36, -0.2, -0.16), (-0.36, -0.32, -0.98, -0.16), (0.32, 0.36, -0.98, -0.16)):
                    _stick(s, (x + (a + b) / 2, (c + d) / 2, 0.95), (x + (a + b) / 2, (c + d) / 2, 1.12), b - a, d - c, TIMBER_L)
                col = goods[i % len(goods)]
                for _ in range(9):
                    r = rnd.uniform(0.09, 0.13)
                    _spin(s, [(0.01, -r), (r, 0), (0.01, r)], 6, (*shade(srgb(col), rnd.uniform(0.85, 1.15)), 0.0), (x + rnd.uniform(-0.24, 0.24), -0.57 + rnd.uniform(-0.28, 0.28), 1.08 + rnd.uniform(0, 0.08)))
            cd.barrel(s, -1.95, -0.7, 0.9)
            box(s, 1.8, 2.5, -0.9, -0.2, 0, 0.6, TIMBER_L, 0.03)
            _spin(s, [(0.3, 0), (0.38, 0.35), (0.2, 0.62), (0.001, 0.66)], 8, (*srgb(0xC9B184), 0.0), (2.1, 0.45, 0))
        put(name + tag, s)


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
    tree("cd-tree-a", 21, [0x234A26, 0x336629, 0x4C8232, 0x76A544])
    tree("cd-tree-b", 22, [0x2A4F27, 0x406E2D, 0x638C38, 0x93B250], 6.4, 2.2)
    tree("cd-tree-c", 23, [0xCB86A4, 0xE6A3BB, 0xF6C6D1, 0xFFEBEA], 6.0, 2.3)
    stall("cd-stall-a", (*srgb(0x9C2F3C), 0.0), [0xC9402F, 0xE2A336, 0x7BA23F, 0xD86F35], 1)
    stall("cd-stall-b", (*srgb(0x35598F), 0.0), [0xD9B27A, 0xB98248, 0xE8D2A0, 0xC79A5C], 2)
    stall("cd-stall-c", (*srgb(0xC68A2E), 0.0), [0x7E4F9A, 0xE7DCC8, 0x4F86A8, 0xC75D7C], 3)
