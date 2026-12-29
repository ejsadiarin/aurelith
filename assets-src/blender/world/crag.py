"""Hewn rock as one solid (#240): planes cut a body, bodies grow together, holes are taken out, one skin is laid over it.

A field is a function of points (n, 3) → metres (below 0: inside). `skin` meshes
it with surface nets at an even cell size, so arches and overhangs are possible
and no seams show where two bodies meet.
"""
import math

import numpy as np

import stone
from kit import fbm, noise, ridged


def smax(a, b, k):
    h = np.clip(0.5 + 0.5 * (a - b) / k, 0, 1)
    return b + (a - b) * h + k * h * (1 - h)


def smin(a, b, k):
    return -smax(-a, -b, k)


def crag(seed, at, rx, ry, h, top=0.3, slope=(0.03, 0.16), m=8, lean=(0.0, 0.0), soft=0.05, crown=(0.7, 1.7), waist=0.0):
    """One hewn body standing at `at`: steep planes all round, slanting ones that close it. top: 0 a point, 1 a table."""
    rnd = np.random.default_rng(seed)
    r = (rx + ry) / 2
    walls = [(a, rnd.uniform(*slope), r * rnd.uniform(0.86, 1.08)) for a in np.linspace(0, math.tau, m, endpoint=False) + rnd.uniform(-0.3, 0.3, m)]
    n = max(4, m - 3)
    for a in np.linspace(0, math.tau, n, endpoint=False) + rnd.uniform(0, 6) + rnd.uniform(-0.4, 0.4, n):
        s = rnd.uniform(*crown)
        walls.append((a, s, s * h * rnd.uniform(0.94, 1.1) + r * top))
    tilt = rnd.uniform(-0.12, 0.12, 2)
    k = soft * r + min(0.05, 0.03 * r)

    def f(p):
        z = p[:, 2] - at[2]
        x = (p[:, 0] - at[0] - lean[0] * z) * r / rx
        y = (p[:, 1] - at[1] - lean[1] * z) * r / ry
        out = z - h + tilt[0] * x + tilt[1] * y
        for a, s, d in walls:
            pinch = waist * r * np.exp(-(((z - h * 0.45) / (h * 0.24)) ** 2)) if waist else 0
            out = smax(out, (x * math.cos(a) + y * math.sin(a) + s * z - d + pinch) / math.sqrt(1 + s * s), k)
        return out

    return f


def join(fields, k=0.6):
    def f(p):
        out = fields[0](p)
        for g in fields[1:]:
            out = smin(out, g(p), k)
        return out

    return f


def cut(field, hole, k=0.6):
    return lambda p: smax(field(p), -hole(p), k)


def nets(F, lo, cell):
    """Surface nets: one vertex in every cell the surface runs through, one quad for every edge it crosses."""
    S = F < 0
    nx, ny, nz = F.shape
    count = np.zeros((nx - 1, ny - 1, nz - 1), np.float64)
    pos = np.zeros((nx - 1, ny - 1, nz - 1, 3))
    grid = np.stack(np.meshgrid(np.arange(nx), np.arange(ny), np.arange(nz), indexing="ij"), -1).astype(np.float64)
    quads = []
    for ax in range(3):
        a = [slice(None)] * 3
        b = [slice(None)] * 3
        a[ax], b[ax] = slice(0, -1), slice(1, None)
        fa, fb = F[tuple(a)], F[tuple(b)]
        hit = S[tuple(a)] != S[tuple(b)]
        i = np.argwhere(hit)
        t = fa[hit] / (fa[hit] - fb[hit])
        q = grid[tuple(a)][hit]
        q[:, ax] += t
        u, w = (ax + 1) % 3, (ax + 2) % 3
        ring = []
        inside = np.ones(len(i), bool)
        for du, dw in ((0, 0), (-1, 0), (-1, -1), (0, -1)):
            c = i.copy()
            c[:, u] += du
            c[:, w] += dw
            ok = np.all((c >= 0) & (c < np.array(count.shape)), 1)
            np.add.at(count, tuple(c[ok].T), 1)
            np.add.at(pos, tuple(c[ok].T), q[ok])
            inside &= ok
            ring.append(c)
        ring = np.stack(ring, 1)[inside]
        out = S[tuple(a)][hit][inside]
        ring[~out] = ring[~out][:, ::-1]
        quads.append(ring)
    used = count > 0
    index = np.full(count.shape, -1)
    index[used] = np.arange(used.sum())
    v = pos[used] / count[used][:, None] * cell + lo
    f = np.concatenate(quads)
    return v, index[f[..., 0], f[..., 1], f[..., 2]]


def skin(soup, field, lo, hi, cell, pal, seed=0, flutes=0.5, rough=0.35, grain=4.0, wear=4.0):
    """Mesh `field` in the box lo…hi; flutes and rough in metres, grain: how wide a flute is."""
    lo = np.array(lo, np.float64)
    n = np.ceil((np.array(hi) - lo) / cell).astype(int) + 1
    p = np.stack(np.meshgrid(*[lo[i] + np.arange(n[i]) * cell for i in range(3)], indexing="ij"), -1).reshape(-1, 3)
    F = field(p).astype(np.float64)
    near = np.abs(F) < 2.5 * (flutes + rough) + 2 * cell
    q = p[near]
    # Broad hollows, upright clefts worn by rain, and shoulders where a slab came off.
    d = rough * 1.6 * fbm(q / grain * 0.45, 1.0, 3, seed)
    d = d + flutes * ridged(q / grain * np.array([1.0, 1.0, 0.2]), 1.0, 3, seed + 9) ** 2 * 1.1
    slab = noise(q / grain * np.array([0.8, 0.8, 0.42]) + 0.5 * noise(q / grain, 1.0, seed + 3)[:, None], 1.0, seed + 5)
    d = d + rough * np.clip(slab * 7, -1, 1) * 0.75
    chip = noise(q / grain * np.array([2.1, 2.1, 1.0]) + 0.4 * slab[:, None], 1.0, seed + 6)
    d = d + rough * np.clip(chip * 6, -1, 1) * 0.3
    F[near] += d
    v, f = nets(F.reshape(n), lo, cell)
    nrm = stone.normals(v, f)
    c = stone.paint(v, f, nrm, pal, seed, None, wear=wear)
    soup.add(v, f, np.concatenate([c, np.zeros((len(c), 1))], 1), n=nrm)
    return soup
