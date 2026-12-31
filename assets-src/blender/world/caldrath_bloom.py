"""Blossoms and leaves of Caldrath (#274) as sprays: small pictures from the painted atlas that turn to the eye.

A soup collects them in `bloom`; merging carries them along. `put` writes them as a piece of its own, `cd-x-bloom`:
one triangle a spray, a right angle at its middle, the long leg as long as the spray is wide (half), the short one
telling its kind (`SHORT`). `src/world/kingdom/bloom.ts` opens them. Alpha: how much lamplight falls on them by night.
"""
import math

import numpy as np

from kit import Soup, srgb

# A twig is a sprig with its stem, for the ragged edge of a crown.
LEAF, BLOSSOM, TWIG = 0, 1, 2
SHORT = (0.75, 0.45, 0.25)
_merge = Soup.merge


def merge(self, other, matrix=None, tint=None):
    for p, n, size, col, kind in getattr(other, "bloom", ()):
        if matrix is not None:
            M = np.array(matrix, float)
            p, n = M[:3, :3] @ p + M[:3, 3], np.linalg.inv(M[:3, :3]).T @ n
            size = size * np.linalg.norm(M[:3, 0])
        spray(self, p, n, size, col, kind)
    return _merge(self, other, matrix, tint)


Soup.merge = merge


def spray(s, p, n, size, col, kind=BLOSSOM):
    """`size`: from its middle to its edge; `col` with alpha; `n`: where it takes its light from."""
    if not hasattr(s, "bloom"):
        s.bloom = []
    n = np.array(n, float)
    s.bloom.append((np.array(p, float), n / max(1e-6, np.linalg.norm(n)), size, tuple(min(1.0, k) for k in col[:3]) + (col[3] if len(col) > 3 else 0.0,), kind))


GREENS = (0x2F5626, 0x3E6B2E, 0x55893A, 0x6C9A44)


def tuft(s, x0, x1, y, z, colour, seed, k=1.0, a=0.12):
    """A full box or pot of flowers: leaves in a low cushion, blossoms over them, a few hanging over its front (-y)."""
    rnd = np.random.default_rng(seed)
    wide = x1 - x0
    leaves, many = max(5, round(wide * 7)), max(7, round(wide * 12))
    for i in range(leaves + many):
        c = i - leaves
        u = ((i if c < 0 else c) + rnd.random()) / (leaves if c < 0 else many)
        e, over = rnd.uniform(-1, 1), c >= 0 and rnd.random() < 0.22
        dome = 1 - 0.55 * abs(2 * u - 1) ** 2
        p = (x0 + wide * u, y + (0.05 + 0.1 * e if c < 0 else -0.05 + 0.14 * e) * k - (0.13 * k if over else 0), z + k * (rnd.uniform(-0.1, 0.0) if over else dome * (0.03 if c < 0 else 0.17) * (1.25 - 0.5 * abs(e)) + rnd.uniform(0, 0.05)))
        n = ((u - 0.5) * 0.9 + rnd.normal() * 0.2, -0.75 + 0.4 * e, 0.9)
        if c < 0:
            g = np.array(srgb(GREENS[rnd.integers(3)])) * rnd.uniform(0.85, 1.15)
            spray(s, p, n, k * rnd.uniform(0.13, 0.18), (*g, a * 0.6), LEAF)
        else:
            t = np.array(colour[:3]) * rnd.uniform(0.62, 1.12)
            if rnd.random() < 0.25:
                t = t * 0.55 + 0.38
            spray(s, p, n, k * rnd.uniform(0.1, 0.145), (*t, a))


def climber(s, x, y, z, w, h, seed, a=0.1):
    """Ivy up a wall that faces -y: full at its foot, in two or three tongues above, its young leaves at the rim pale."""
    rnd = np.random.default_rng(seed)
    size = min(0.24, 0.13 + 0.05 * w)
    tongues = [(rnd.uniform(-0.3, 0.3), rnd.uniform(0.62, 1.0), rnd.uniform(0, 6)) for _ in range(3)]
    tongues[0] = (tongues[0][0], 1.0, tongues[0][2])
    for _ in range(max(16, round(w * h / size ** 2 * 1.15))):
        at, top, turn = tongues[rnd.integers(3)]
        t = rnd.random() ** 1.25 * top
        half = w * (0.5 - 0.36 * t / top)
        e = np.clip(rnd.normal() * 0.5, -1.1, 1.1)
        px = x + w * at * t + 0.16 * w * np.sin(t * 5 + turn) + half * e
        out = 0.05 + 0.13 * (1 - abs(e) * 0.7) * rnd.random()
        tone = np.clip(0.45 + 0.35 * abs(e) + 0.4 * (t / top - 0.5) + out + rnd.normal() * 0.18, 0, 0.99) * 3
        c0, c1 = np.array(srgb(GREENS[int(tone)])), np.array(srgb(GREENS[int(tone) + 1]))
        spray(s, (px, y - out, z + h * t + 0.05), (e * 0.7 + rnd.normal() * 0.3, -1, 0.55 + rnd.normal() * 0.25), size * rnd.uniform(0.7, 1.15) * (1 - 0.3 * t / top), (*(c0 + (c1 - c0) * (tone % 1)), a), LEAF)


def put(name, write, *soups):
    """All sprays of these soups as one piece, with `write(name, soup)`."""
    q = Soup()
    for s in soups:
        for p, n, size, col, kind in getattr(s, "bloom", ()):
            u = np.cross(n, [0.31, 0.9, 0.17])
            u /= np.linalg.norm(u)
            w = np.cross(n, u)
            q.add(np.array([p, p + u * size, p + w * size * SHORT[kind]]), [[0, 1, 2]], col, n=np.tile(n, (3, 1)))
    if q.v:
        write(name, q)
