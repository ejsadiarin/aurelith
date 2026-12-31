"""Blossoms and leaves of Caldrath (#274) as sprays: small pictures from the painted atlas that turn to the eye.

A soup collects them in `bloom`; merging carries them along. `put` writes them as a piece of its own, `cd-x-bloom`:
one triangle a spray, a right angle at its middle, the long leg as long as the spray is wide (half), the short one
telling its kind (`SHORT`). `src/world/kingdom/bloom.ts` opens them. Alpha: how much lamplight falls on them by night.
"""
import math

import numpy as np

from kit import Soup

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
