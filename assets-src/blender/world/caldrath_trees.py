"""Caldrath's trees (#274): each kind has a habit of its own. Called by caldrath_city.py.

a round town tree, b broad and low, c cherry whose bare boughs reach far out with blossom along them, d straight and tall,
e arches over the street (it leans to -y), f a great old oak, g young and slim, h white cherry, its boughs hanging.
`-lite` from 70 m: stem and larger sprays.
"""
import math

import numpy as np

import caldrath as cd
import caldrath_bloom as bloom
import caldrath_city as city
from build import shade
from kit import Soup, srgb

TAU = math.tau
UP = np.array([0, 0, 1.0])


def wander(rnd, a, d, long, n, rise, sway=0.16, droop=0.0):
    """The points of a bough from a along d: it wavers, climbs by `rise`, and bends down toward its end by `droop`."""
    p, d = np.array(a, float), np.array(d, float)
    d /= np.linalg.norm(d)
    pts = [p]
    for i in range(n):
        t = (i + 1) / n
        d = d + rnd.normal(size=3) * sway * (0.5, 0.5, 0.35)[0] + UP * (rise - droop * t * t) / n
        d /= np.linalg.norm(d)
        p = p + d * long / n
        pts.append(p)
    return pts


def sprays(s, pts, many, seed, cols, size, kind, r, tag, mid, shell=False):
    """Leaves or blossoms close round these points (x, y, z, own reach), light above and outside, deep below and within."""
    rnd = np.random.default_rng(seed)
    pts = np.array(pts, float)
    low, high = pts[:, 2].min() - r, pts[:, 2].max() + r
    share = np.cumsum(pts[:, 3] ** 2) / (pts[:, 3] ** 2).sum()
    far = max(1e-3, np.linalg.norm((pts[:, :3] - mid)[:, :2], axis=1).max())
    for i in range(many):
        q = pts[int(np.searchsorted(share, rnd.random()))]
        o = rnd.normal(size=3)
        o /= np.linalg.norm(o)
        k = q[3] * (rnd.uniform(0.75, 1.15) if shell else rnd.random() ** 0.5 * 1.1)
        p = q[:3] + o * k * (1, 1, 0.8)
        up = (p[2] - low) / (high - low)
        out = np.linalg.norm((p - mid)[:2]) / far
        tone = np.clip(0.02 + 0.46 * up + 0.24 * out + 0.27 * o[2] + rnd.normal() * 0.12, 0, 0.999) * (len(cols) - 1)
        a, b = np.array(srgb(cols[int(tone)])), np.array(srgb(cols[min(len(cols) - 1, int(tone) + 1)]))
        n = o * 0.5 + UP * 0.5 + (p - mid) / max(0.4, np.linalg.norm(p - mid)) * 0.5
        edge = kind == bloom.LEAF and rnd.random() < 0.2
        bloom.spray(s, p, n, size * rnd.uniform(0.65, 1.25), (*(a + (b - a) * (tone % 1)), 0.0), bloom.TWIG if edge else kind)


def boughs(name, seed, cols, stem, r0, limbs, clouds, leaves, size, kind, twigs=(), core=0.0, lite_=(70, 0.85)):
    """Writes one tree. `limbs`: (points, thick, thin); `twigs` the same, near only; `clouds`: (x, y, z, reach) the leaves gather round."""
    clouds = np.array(clouds, float)
    mid = np.average(clouds[:, :3], axis=0, weights=clouds[:, 3])
    for tag in ("", "-lite"):
        s = Soup()
        city.limb(s, stem, r0, limbs[0][1] * 1.05 if limbs else r0 * 0.4, 5 if tag else 9)
        if not tag:
            # Roots that grip the ground.
            for k in range(6):
                a = seed + k * TAU / 6 + 0.3 * math.sin(k * 5)
                c, q = math.cos(a), math.sin(a)
                city.limb(s, [(c * r0 * 0.4, q * r0 * 0.4, r0 * 1.7), (c * r0 * 1.15, q * r0 * 1.15, r0 * 0.4), (c * r0 * 2.3, q * r0 * 2.3, -0.12)], r0 * 0.5, r0 * 0.15, 5)
        for pts, a, b in limbs:
            city.limb(s, pts[::2] if tag and len(pts) > 4 else pts, a, b, 3 if tag else 6)
        if not tag:
            for pts, a, b in twigs:
                city.limb(s, pts, a, b, 4)
        if core:
            for i, (x, y, z, r) in enumerate(clouds):
                k = r * core
                if k < 0.27 or (tag and i % 2 and len(clouds) > 24):
                    continue
                city._spin(s, [(0.01, -0.8 * k), (0.72 * k, -0.45 * k), (k, 0.05 * k), (0.7 * k, 0.58 * k), (0.01, 0.84 * k)], 5 if tag else 7, (*shade(srgb(cols[1]), 0.78)[:3], 0.0), (x, y, z))
        sprays(s, clouds, lite_[0] if tag else leaves, seed + 5, cols, size * lite_[1] / 0.42 if tag else size, kind, 0.4, tag, mid, shell=core > 0)
        city.put(name + tag, s)
        bloom.put(f"{name}{tag}-bloom", city.put, s)


def straight(name, seed, cols, tall=12.5, wide=1.35):
    """A lime grown up between houses: one stem to the top, short boughs all the way, a slim crown that swells and tapers."""
    rnd = np.random.default_rng(seed)
    stem = [(0, 0, -0.6), (0, 0, 0.1), (0.05, 0.03, tall * 0.3), (-0.05, 0.06, tall * 0.6), (0.03, 0, tall * 0.9)]
    limbs, clouds = [], []
    for k in range(15):
        t = k / 14
        z = tall * (0.22 + 0.68 * t)
        a = k * 2.39996 + seed
        r = wide * math.sin(math.pi * (0.2 + 0.72 * t)) ** 0.8 * rnd.uniform(0.8, 1.15)
        end = np.array([math.cos(a) * r * 0.72, math.sin(a) * r * 0.72, z + 0.55 * r])
        limbs.append(([np.array([0, 0, z - 0.3 * r]), end * (0.5, 0.5, 1) - (0, 0, 0.2 * r), end], 0.09 - 0.05 * t, 0.025))
        clouds.append((*end, 0.42 + 0.44 * r))
    clouds.append((0, 0, tall * 0.96, 0.5))
    boughs(name, seed, cols, stem, 0.24, limbs, clouds, 620, 0.42, bloom.LEAF, core=0.66, lite_=(95, 0.85))


def arch(name, seed, cols, tall=8.2, over=4.4):
    """It grew toward the light over the street: the stem bows, its boughs run out in a long arch to -y and hang at the end."""
    rnd = np.random.default_rng(seed)
    stem = [(0, 0.1, -0.6), (0, 0.05, 0.1), (0.08, 0.22, tall * 0.22), (0.02, 0.1, tall * 0.42), (0, -0.35, tall * 0.6)]
    top = np.array(stem[-1])
    limbs, twigs, clouds = [], [], []
    for x, k, r in ((0.0, 1.0, 0.15), (1.1, 0.86, 0.12), (-1.2, 0.9, 0.12), (2.0, 0.5, 0.09), (-1.9, 0.46, 0.09), (0.5, -0.5, 0.09), (-0.6, -0.42, 0.08)):
        n = 7
        pts = [top + np.array([x * t ** 1.1 * 1.05, -over * k * t, (tall * 0.4) * math.sin(math.pi * min(1.0, 0.72 * t + 0.02)) * (1.02 if k > 0 else 0.8)]) + rnd.normal(size=3) * 0.07 * (t > 0) for t in np.linspace(0, 1, n)]
        limbs.append((pts, r, 0.025))
        for i in range(2, n):
            clouds.append((*(pts[i] + (0, 0, 0.12)), 0.62 + 0.16 * math.sin(i * 2 + x)))
            for sg in (-1, 1):
                end = pts[i] + np.array([sg * rnd.uniform(0.5, 0.9), rnd.normal() * 0.25, rnd.uniform(-0.25, 0.35)])
                twigs.append(([pts[i], (pts[i] + end) / 2 + (0, 0, 0.1), end], 0.03, 0.01))
                clouds.append((*end, 0.46))
    boughs(name, seed, cols, stem, 0.3, limbs, clouds, 640, 0.42, bloom.LEAF, twigs, core=0.5, lite_=(100, 0.85))


def oak(name, seed, cols, tall=12.5, wide=6.2):
    """Older than the houses: a thick, short stem, boughs like trees of their own, a crown of many domes with sky between them."""
    rnd = np.random.default_rng(seed)
    stem = [(0, 0, -0.8), (0, 0, 0.1), (0.15, 0.05, 1.3), (0.05, 0.2, 2.7), (0.1, 0.1, 3.5)]
    fork = np.array(stem[-1])
    limbs, twigs, clouds = [], [], []
    for k in range(8):
        a = k * TAU / 8 + 0.35 * math.sin(k * 3 + seed)
        high = k % 2
        d = np.array([math.cos(a), math.sin(a), 0.42 + 0.75 * high])
        pts = wander(rnd, fork - (0, 0, 0.5 * (1 - high)), d, wide * (0.95 if not high else 1.05), 6, 0.55, 0.2)
        limbs.append((pts, 0.28 - 0.05 * high, 0.05))
        for i, r in ((3, 0.95), (4, 1.25), (6, 1.35)):
            clouds.append((*(pts[i] + np.array([0, 0, 0.35 * r])), r * rnd.uniform(0.85, 1.15)))
        for i in (2, 3, 4, 5):
            end = pts[i] + rnd.normal(size=3) * (0.9, 0.9, 0.3) + (0, 0, 0.8)
            twigs.append(([pts[i], (pts[i] + end) / 2 + rnd.normal(size=3) * 0.12, end], 0.08, 0.02))
    for x, y, z, r in ((0.2, 0.3, tall - 2.2, 1.9), (-1.5, 0.9, tall - 3.0, 1.5), (1.6, -0.8, tall - 3.1, 1.6)):
        clouds.append((x, y, z, r))
        limbs.append(([fork, (fork + (x, y, z)) / 2 + rnd.normal(size=3) * 0.2, np.array([x, y, z])], 0.24, 0.06))
    boughs(name, seed, cols, stem, 0.62, limbs, clouds, 1150, 0.56, bloom.LEAF, twigs, core=0.74, lite_=(150, 1.0))


def young(name, seed, cols, tall=4.6):
    """Planted some years ago, still tied to its stake."""
    rnd = np.random.default_rng(seed)
    stem = [(0, 0, -0.4), (0, 0, 0.1), (0.05, 0.02, tall * 0.35), (0.0, 0.05, tall * 0.75)]
    limbs, clouds = [], []
    for k in range(8):
        a, t = k * 2.39996, k / 7
        z = tall * (0.42 + 0.38 * t)
        end = np.array([math.cos(a) * (0.75 - 0.4 * t), math.sin(a) * (0.75 - 0.4 * t), z + 0.45])
        limbs.append(([np.array([0, 0.03, z - 0.15]), end * (0.55, 0.55, 1) - (0, 0, 0.12), end], 0.035, 0.012))
        clouds.append((*end, 0.42 + 0.1 * rnd.random()))
    clouds.append((0, 0, tall * 0.95, 0.36))
    boughs(name, seed, cols, stem, 0.085, limbs, clouds, 230, 0.3, bloom.LEAF, core=0.55, lite_=(42, 0.62))


def cherry(name, seed, cols, tall=5.6, reach=4.3, hang=0.0, pale=False):
    """Few strong boughs that leave a low, leaning stem and reach far out, each its own way; one sees their lines, for the blossom
    sits along them in clouds with sky between. `hang`: how far their ends fall."""
    rnd = np.random.default_rng(seed)
    lean = np.array([0.35 * math.cos(seed), 0.35 * math.sin(seed), 0])
    stem = [np.array([0, 0, -0.5]), np.array([0, 0, 0.08]), lean * 0.7 + (0, 0, 0.75), lean * 0.5 + (0, 0, 1.35), lean * 1.3 + (0, 0, 1.95)]
    fork = stem[-1]
    limbs, twigs, clouds = [], [], []
    n = 7
    for k in range(n):
        a = seed + k * TAU / n + rnd.normal() * 0.16
        long = reach * (1.0, 0.72, 0.9, 0.62, 1.06, 0.78, 0.84)[k]
        rise = (0.75, 1.5, 0.95, 1.9, 0.65, 1.35, 1.15)[k]
        d = np.array([math.cos(a), math.sin(a), 0.5 + 0.22 * rise])
        pts = wander(rnd, fork - (0, 0, 0.12 * (k % 3)), d, long, 8, 0.45 * (tall / 5.6), 0.24, 1.0 + hang * 1.8)
        limbs.append((pts, 0.15 - 0.012 * (k % 3), 0.028))
        for i in range(3, 9):
            t = i / 8
            clouds.append((*(pts[i] + np.array([0, 0, 0.1])), 0.34 + 0.34 * math.sin(math.pi * (0.25 + 0.6 * t))))
            if i < 8:
                for sg in (-1, 1):
                    along = pts[i + 1] - pts[i]
                    side = np.cross(along, UP)
                    side /= max(1e-6, np.linalg.norm(side))
                    end = pts[i] + side * sg * rnd.uniform(0.55, 1.15) + along * 0.7 + UP * (rnd.uniform(0.05, 0.6) - hang * 0.9)
                    knee = (pts[i] + end) / 2 + UP * (0.14 + 0.3 * hang)
                    twigs.append(([pts[i], knee, end], 0.038, 0.01))
                    clouds.append((*knee, 0.26))
                    clouds.append((*end, 0.42))
                    if hang:
                        # Strings of blossom that fall straight down.
                        drop = rnd.uniform(0.5, 1.25) * hang
                        twigs.append(([end, end - UP * drop * 0.5, end - UP * drop], 0.012, 0.005))
                        clouds += [(*(end - UP * drop * q), 0.2) for q in (0.45, 0.75, 1.0)]
    boughs(name, seed, cols, stem, 0.27, limbs, clouds, 760, 0.3, bloom.BLOSSOM, twigs, lite_=(120, 0.6))


def make():
    old = city.tree
    old("cd-tree-a", 21, [0x234A26, 0x336629, 0x4C8232, 0x76A544], 7.8, 2.6)
    old("cd-tree-b", 22, [0x2A4F27, 0x406E2D, 0x638C38, 0x93B250], 6.6, 2.25, 0.3, 0.85)
    cherry("cd-tree-c", 23, [0xB96A90, 0xDB8FB0, 0xF3B9CB, 0xFFE4E8])
    straight("cd-tree-d", 24, [0x1F4527, 0x2F622C, 0x4A7F35, 0x7BA64B])
    arch("cd-tree-e", 25, [0x274E27, 0x3B6E2B, 0x5D8E36, 0x92B64E])
    oak("cd-tree-f", 26, [0x1E4022, 0x2E5C27, 0x47782F, 0x789F42])
    young("cd-tree-g", 27, [0x3A6A2E, 0x558A36, 0x7AA845, 0xA9C766])
    cherry("cd-tree-h", 28, [0xB9A3B8, 0xDCCBD6, 0xF4EAEC, 0xFFFFFF], 6.2, 3.7, 0.55)
