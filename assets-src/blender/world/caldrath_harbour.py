"""The harbour town of Caldrath (#279): blender -b --python-exit-code 1 -P caldrath_harbour.py -- <raw.glb> [preview prefix]

`cd-lighthouse` (caldrath_lighthouse.py), boats and fish (caldrath_boats.py), and here piers, quays, three waterfront houses, a
fish stand, drying nets, a treadwheel crane, cargo. Metres, z up, fronts to -y, z = 0 what one stands on; the sea lies at `SEA`
below a pier's deck, and weed and wet stone follow it. Vertex alpha says the material (highbell.py), in `-glass` pieces it is
what shopLight.ts reads. Every piece has a `-lite`: far off, and what one walks against. HARBOUR=a,b builds only those and
exports nothing; LOOK=eye,near only those pictures; NEAR=1 leaves out the pictures of the light versions.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import numpy as np

import caldrath as cd

sys.modules["caldrath"] = cd
import caldrath_bloom as bloom
import caldrath_boats as bo
import caldrath_castle as cc
import caldrath_city as city
import caldrath_lighthouse as light
import caldrath_shops as sh
import highbell as hb
import kit
from caldrath import IRON, QUOIN, SILL, SLATE, STONE, TIMBER, TIMBER_L, quad, shade, spin, srgb, stick, turned
from caldrath_boats import OAK, OAK_D, ROPE, ROPE_D, c, coil, k_, lying, net, rope
from caldrath_castle import IVORY, brick
from highbell import box, put
from kit import Soup, noise, smooth

ARGS = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
ONLY = [n for n in os.environ.get("HARBOUR", "").split(",") if n]
I = np.eye(4)
SEA = -2.2
unit = light.unit
QUAY = (*srgb(0xD2C4A8), 1.0)
COPING = (*srgb(0xCDBFA5), 0.0)
DECK = (*srgb(0xBDAF95), 0.75)
WET = np.array(srgb(0x3A4138))
SLIME = np.array(srgb(0x3F4F22))
GREYED = c(0x9A8468)
TARRED = c(0x5A4636)


# ---------------------------------------------------------------- stone in water


def soaked(col, p, seed=0):
    """What the tide does to stone at a height: dark where it splashes, green in the band it leaves twice a day, black below."""
    p = np.array(p, float)
    z = p[2] + 0.28 * noise(p[None] * [0.55, 0.55, 0.0] + seed, 1.0, seed)[0]
    k = np.array(col[:3]) * (1 + 0.1 * noise(p[None], 0.5, seed + 2)[0])
    damp, green, deep = float(smooth(SEA + 1.25 - z, 0, 0.7)), float(smooth(SEA + 0.75 - z, 0, 0.35)), float(smooth(SEA - 0.2 - z, 0, 1.2))
    k = k * (1 - 0.45 * damp)
    k = k * (1 - 0.72 * green) + SLIME * 0.72 * green
    k = k * (1 - 0.75 * deep) + WET * 0.45 * deep
    return (*np.clip(k, 0, 1), col[3])


def worn(s, M, x0, x1, y0, y1, z0, z1, col, rnd):
    """A kerb stone in the frame M: its edge toward -y is trodden round and catches the light, a corner may be gone."""
    q = Soup()
    b = rnd.uniform(0.035, 0.07)
    chip = [0.0, 0.0, 0.0]
    if rnd.random() < 0.3:
        chip[rnd.choice([0, 2])] = rnd.uniform(0.08, 0.17)
    rows = [[(x, y0, z0), (x, y0, z1 - b - h), (x, y0 + b * 0.35, z1 - b * 0.35 - h * 0.7), (x, y0 + b * 1.2 + h, z1), (x, y1, z1)] for x, h in zip((x0, (x0 + x1) / 2, x1), chip)]
    for r0, r1 in zip(rows, rows[1:]):
        for i, (n, k) in enumerate((((0, -1, 0), 0.88), ((0, -1, 0.45), 1.2), ((0, -0.6, 1), 1.16), ((0, 0, 1), 1.0))):
            quad(q, r0[i], r1[i], r1[i + 1], r0[i + 1], k_(col, k), n)
    for r, sg in ((rows[0], -1), (rows[2], 1)):
        q.add(np.array(r + [(r[0][0], y1, z0)]), [[0, 1, 2], [0, 2, 3], [0, 3, 4], [0, 4, 5]], k_(col, 0.5), n=np.tile([float(sg), 0, 0], (6, 1)))
    s.merge(q, M)


def seawall(s, a, b, out, lite, seed=0, foot=-8.0, batter=0.07, top=-0.28, furnish=True):
    """A battered wall from a to b (x, y), its coping, stones that stand proud, weed at the waterline. `out`: the sea's side."""
    a, b, out = np.array([*a, 0.0]), np.array([*b, 0.0]), np.array([*out, 0.0], float)
    long = np.linalg.norm(b - a)
    d = (b - a) / long
    n = max(1, round(long / (4.0 if lite else 1.2)))
    zs = [top, SEA + 0.9, SEA - 0.3, foot] if lite else [top, -0.8, SEA + 1.05, SEA + 0.72, SEA + 0.45, SEA + 0.1, SEA - 0.5, SEA - 0.9, foot]
    at = lambda u, z, o=0.0: a + d * u + out * ((top - z) * batter + o) + [0, 0, z]
    N = unit(out + [0, 0, batter])
    for i in range(n):
        for z1, z0 in zip(zs, zs[1:]):
            p = [at(long * i / n, z0), at(long * (i + 1) / n, z0), at(long * (i + 1) / n, z1), at(long * i / n, z1)]
            s.add(np.array(p), [[0, 1, 2, 3]], np.array([soaked(QUAY, q, seed) for q in p]), n=np.tile(N, (4, 1)))
    if lite:
        q = [at(0, top, 0.1), at(long, top, 0.1), at(long, top, 0.1) - [0, 0, top], at(0, top, 0.1) - [0, 0, top]]
        quad(s, *q, COPING, out)
        quad(s, q[3], q[2], q[2] - out * 0.62, q[3] - out * 0.62, COPING, (0, 0, 1))
        return
    rnd = np.random.default_rng(seed)
    # Coping: long stones, no two alike.
    M = np.array([[d[0], -out[0], 0, a[0]], [d[1], -out[1], 0, a[1]], [0, 0, 1, 0], [0, 0, 0, 1.0]])
    u = 0.0
    while u < long - 0.05:
        w = min(rnd.uniform(0.75, 1.5), long - u)
        if long - u - w < 0.45:
            w = long - u
        worn(s, M, u + 0.008, u + w - 0.008, -0.11 + rnd.uniform(-0.03, 0.03), 0.52, top, 0.02 + rnd.uniform(-0.018, 0.012), k_(COPING, rnd.uniform(0.86, 1.06)), rnd)
        u += w
    if not furnish:
        return
    up = np.array([0, 0, 1.0])
    for _ in range(int(long * 1.1)):
        u, z = rnd.uniform(0.5, long - 0.5), round(rnd.uniform(SEA - 0.4, -0.75) / 0.44) * 0.44
        w, o, e, k = rnd.uniform(0.3, 0.5), rnd.uniform(0.025, 0.07), 0.05, rnd.uniform(0.84, 1.08)
        q = [at(u - w, z), at(u + w, z), at(u + w, z + 0.42), at(u - w, z + 0.42)]
        f = [at(u - w + e, z + e, o), at(u + w - e, z + e, o), at(u + w - e, z + 0.42 - e, o), at(u - w + e, z + 0.42 - e, o)]
        quad(s, *f, (*soaked(k_(QUAY, k), f[0], seed)[:3], 0.0), out)
        for i, nn in enumerate((-up, d, up, -d)):
            j = (i + 1) % 4
            quad(s, f[i], f[j], q[j], q[i], (*soaked(k_(QUAY, k * (1.12 if i == 2 else 0.86)), f[i], seed)[:3], 0.0), nn + out * 0.5)
    # Weed hangs in tufts from what the tide wets, thick here and thin there; barnacles over it.
    for _ in range(int(long * 7)):
        u = rnd.uniform(0.1, long - 0.1)
        if noise(np.array([[u * 0.7 + seed, 0, 0]]), 1.0, 5)[0] < rnd.uniform(-0.6, 0.35):
            continue
        z, tall, w, sway = SEA + rnd.uniform(-0.1, 0.72), rnd.uniform(0.25, 0.7), rnd.uniform(0.05, 0.12), rnd.uniform(-0.12, 0.12)
        col = srgb(bo.WEED[rnd.integers(4)])
        p = [at(u - w, z, 0.015), at(u + w, z, 0.015), at(u + w * 0.8 + sway * 0.5, z - tall * 0.55, 0.075), at(u - w * 0.8 + sway * 0.5, z - tall * 0.55, 0.075), at(u + sway, z - tall, 0.04)]
        s.add(np.array(p), [[0, 1, 2], [0, 2, 3], [3, 2, 4]], np.array([(*shade(col, k), 0.0) for k in (0.7, 0.7, 1.15, 1.0, 1.35)]), n=unit(np.array([out + up * 0.6, out + up * 0.6, out, out, out - up * 0.3])))
    for _ in range(int(long * 3)):
        u, z, r = rnd.uniform(0.1, long - 0.1), SEA + rnd.uniform(0.35, 0.95), rnd.uniform(0.02, 0.045)
        ring = [at(u, z) + d * math.cos(k) * r + up * math.sin(k) * r for k in np.arange(5) * math.tau / 5]
        s.add(np.array([at(u, z + 0.01, r * 0.9), *ring]), [[0, 1 + i, 1 + (i + 1) % 5] for i in range(5)], np.array([c(0x5A5A50)] + [c(0xB9B4A2)] * 5), n=np.tile(out, (6, 1)))


def pillar(s, x, y, lite, r=0.42):
    """A stout round corner of stone from the sea bed to the coping: where two walls meet at an angle it closes the joint."""
    n = 5 if lite else 8
    zs = [-8.0, SEA - 0.5, SEA + 0.1, SEA + 0.45, SEA + 0.72, SEA + 1.05, -0.3]
    for z0, z1 in zip(zs, zs[1:]):
        spin(s, [(r * (1.0 - 0.055 * z0), z0), (r * (1.0 - 0.055 * z1), z1)], n, (*soaked(k_(QUAY, 0.96), (x, y, (max(z0, SEA - 0.9) + z1) / 2), 3)[:3], 0.0), (x, y, 0))
    spin(s, [(r * 1.28, -0.3), (r * 1.3, -0.02), (r * 1.18, 0.05), (0.001, 0.06)], n, k_(COPING, 0.97), (x, y, 0), smooth_=False)


def floor(s, x0, x1, y0, y1, lite, seed=0, z=0.02):
    """Laid slabs with great soft stains on them."""
    nx, ny = (1, 1) if lite else (max(1, round((x1 - x0) / 0.9)), max(1, round((y1 - y0) / 0.9)))
    xs, ys = np.linspace(x0, x1, nx + 1), np.linspace(y0, y1, ny + 1)
    v = np.array([(x, y, z) for y in ys for x in xs])
    t = np.ones(len(v)) if lite else 1 + 0.13 * noise(v, 0.45, seed) + 0.07 * noise(v, 1.3, seed + 1)
    f = [[j * (nx + 1) + i, j * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i] for j in range(ny) for i in range(nx)]
    s.add(v, f, np.concatenate([np.array(DECK[:3]) * t[:, None], np.full((len(v), 1), DECK[3])], 1), n=np.tile([0, 0, 1.0], (len(v), 1)))


def fender(s, x, y, out, lite, low=SEA - 2.0, r=0.15):
    """An oak pile against the wall, bleached above, black and green below, bands of iron."""
    o = np.array([*out, 0.0])
    if lite:
        stick(s, (x, y, 0.3), (x + o[0] * 0.3, y + o[1] * 0.3, low), 0.26, 0.26, OAK_D)
        return
    at = lambda z: (x + o[0] * (0.05 - z * 0.07), y + o[1] * (0.05 - z * 0.07))
    n = 7
    sh.tube(s, [(*at(z), z) for z in (0.32, -0.6, SEA + 0.95, SEA + 0.35, low)], [r * 0.94, r, r * 1.02, r * 1.03, r], n, OAK)
    s.c[-1] = np.repeat(np.array([c(0x9A8568), c(0x7A6248), c(0x4C4030), c(0x33401F), c(0x1E241C)], np.float32), n, 0)
    spin(s, [(r * 0.94, 0.32), (r * 0.6, 0.38), (0.001, 0.385)], n, c(0xB09C7C), (*at(0.32), 0))
    for z in (0.14, SEA + 1.3):
        spin(s, [(r * 1.05, z), (r * 1.1, z + 0.015), (r * 1.1, z + 0.075), (r * 1.05, z + 0.09)], n, c(0x4A3A34), (*at(z), 0))


def bollard(s, x, y, lite, tied=None, deg=0.0, kind=0):
    """What a ship is tied to: an oak post with rope worn into it, or a stone one like a dragon's tooth."""
    if kind:
        prof = [(0.3, -0.05), (0.3, 0.1), (0.21, 0.2), (0.19, 0.5), (0.27, 0.66), (0.26, 0.78), (0.14, 0.86), (0.001, 0.88)]
        spin(s, [prof[0], prof[3], prof[5], prof[7]] if lite else prof, 6 if lite else 11, k_(COPING, 1.04), (x, y, 0))
    else:
        prof = [(0.2, -0.05, k_(OAK_D, 0.8)), (0.19, 0.3, OAK_D), (0.165, 0.42, k_(OAK, 1.2)), (0.165, 0.6, k_(OAK, 1.25)), (0.2, 0.72, OAK), (0.2, 0.92, OAK), (0.15, 1.0, k_(OAK, 1.2)), (0.001, 1.01, k_(OAK, 0.9))]
        spin(s, [prof[0], prof[-2], prof[-1]] if lite else prof, 6 if lite else 9, OAK, (x, y, 0))
        if not lite:
            spin(s, [(0.21, 0.8), (0.215, 0.82), (0.215, 0.87), (0.21, 0.89)], 9, IRON, (x, y, 0))
    if lite:
        return
    r, z = (0.215, 0.34) if kind else (0.185, 0.44)
    line = [(x + math.cos(t) * r, y + math.sin(t) * r, z + 0.0045 * i) for i, t in enumerate(np.linspace(0, math.tau * 2.6, 26) + math.radians(deg))]
    if tied is not None:
        e, f = np.array(line[-1]), np.array(tied, float)
        line += [tuple(e + (f - e) * t - np.array([0, 0, 0.12]) * math.sin(math.pi * t)) for t in np.linspace(0.12, 1, 7)]
    sh.tube(s, line, 0.028, 4, ROPE)


def iron_ring(s, M, r=0.13):
    q = Soup()
    box(q, -0.07, 0.07, -0.03, 0.02, -0.06, 0.12, c(0x4A3830), 0.015)
    sh.tube(q, [(math.cos(t) * r, -0.06 - 0.04 * math.sin(t), -r + 0.02 + math.sin(t) * r) for t in np.linspace(0, math.tau, 12)], 0.02, 5, c(0x5A4238))
    # Rust runs down from it.
    quad(q, (-0.05, -0.012, -0.06), (0.05, -0.012, -0.06), (0.02, -0.03, -0.75), (-0.03, -0.03, -0.75), c(0x8A6A4A), (0, -1, 0))
    s.merge(q, M)


def ladder(s, M, lite, low=SEA - 0.7):
    """Two irons and their rungs, down into the water; the frame's face looks to -y."""
    q = Soup()
    for sg in (-1, 1):
        pts = [(sg * 0.24, 0.35, 0.05), (sg * 0.24, 0.3, 0.55), (sg * 0.24, 0.0, 0.62), (sg * 0.24, -0.16, 0.3), (sg * 0.24, -0.2, -0.3), (sg * 0.24, -0.2 + low * 0.07, low)]
        if lite:
            stick(q, pts[3], pts[-1], 0.06, 0.06, IRON)
        else:
            sh.tube(q, pts, 0.03, 5, c(0x4B3E3A))
    for z in () if lite else np.arange(-0.2, low, -0.3):
        sh.tube(q, [(-0.24, -0.2 + z * 0.07, z), (0.24, -0.2 + z * 0.07, z)], 0.022, 4, c(0x6A5548) if z > SEA + 0.5 else c(0x3A4028))
    s.merge(q, M)


# ---------------------------------------------------------------- piers


def pot_(s, M):
    """A lobster pot: half a barrel of withies on a board."""
    q = Soup()
    box(q, -0.42, 0.42, -0.24, 0.24, 0, 0.04, OAK_D, 0.01)
    for x in (-0.4, -0.13, 0.13, 0.4):
        sh.tube(q, [(x, math.cos(t) * 0.23, 0.04 + math.sin(t) * 0.36) for t in np.linspace(0, math.pi, 9)], 0.016, 4, OAK)
    for t in np.linspace(0.12, math.pi - 0.12, 8):
        y, z = math.cos(t) * 0.225, 0.04 + math.sin(t) * 0.35
        stick(q, (-0.41, y, z), (0.41, y, z), 0.022, 0.016, k_(OAK, 0.8 + 0.3 * math.sin(t * 7)))
    s.merge(q, M)


def pier(lite):
    """Twelve metres (y from -6 to 6), six wide. Turned by half a circle every second time, no two neighbours look alike."""
    s = Soup()
    seawall(s, (-3, 6), (-3, -6), (-1, 0), lite, 11)
    seawall(s, (3, -6), (3, 6), (1, 0), lite, 23)
    floor(s, -2.5, 2.5, -6, 6, lite, 4)
    for x, y in ((-3.02, 4.6), (-3.02, 0.4), (3.02, 3.2), (3.02, -2.2)):
        fender(s, x, y, (math.copysign(1, x), 0), lite)
    bollard(s, -2.3, -2.4, lite, (-3.35, -4.4, -0.35), 200)
    bollard(s, 2.32, 0.9, lite, None, 40)
    bollard(s, 2.3, -4.7, lite, None, 0, 1)
    ladder(s, turned(90, 3.0, 5.0), lite)
    if lite:
        return s, None, None, None
    for sg, y, z in ((-1, 2.5, -0.95), (-1, -3.6, -1.05), (1, 0.9, -0.95), (1, -4.7, -1.0)):
        iron_ring(s, turned(90 * sg, sg * (3.0 - (z + 0.28) * 0.07 + 0.01), y, z))
    rope(s, [(-3.35, -4.4, -0.35), (-3.16, -4.1, -0.75), (-3.13, -3.62, -1.08)], 0.028)
    coil(s, 1.75, 1.75, 0.02, 0.33, 3, deg=60)
    coil(s, -1.95, 5.0, 0.02, 0.26, 2, deg=200, col=ROPE_D)
    pot_(s, turned(24, -2.0, 1.3, 0.02))
    pot_(s, turned(-8, -1.95, 1.95, 0.02))
    return s, None, None, None


def harbour_lamp(s, w, x, y, lite, tall=4.3):
    """A stone foot, an iron post that bends like a dragon's neck, small spines on it, the lantern at its end."""
    spin(s, [(0.5, 0), (0.24, 0.95)] if lite else [(0.5, -0.05), (0.5, 0.3), (0.4, 0.4), (0.3, 0.85), (0.24, 0.95)], 5 if lite else 8, QUOIN, (x, y, 0), smooth_=False)
    sh.tube(s, [(x, y, 0.9), (x, y, tall * 0.75), (x, y - 0.12, tall * 0.95), (x, y - 0.5, tall), (x, y - 0.86, tall - 0.2)], [0.1, 0.075, 0.07, 0.06, 0.035], 5 if lite else 8, IRON)
    if not lite:
        for z in (1.0, tall * 0.5, tall * 0.74):
            spin(s, [(0.085, z), (0.13, z + 0.03), (0.13, z + 0.08), (0.08, z + 0.12)], 8, IRON, (x, y, 0))
        for i, (yy, z) in enumerate(((-0.02, 0.86), (-0.16, 0.985), (-0.36, 1.0), (-0.56, 0.99))):
            cc.horn(s, (x, y + yy, tall * z), (0, 0.9), 0.3 - 0.03 * i, 0.05, IVORY, 0.7, 3)
        stick(s, (x, y - 0.82, tall - 0.2), (x, y - 0.82, tall - 0.32), 0.03, 0.03, IRON)
    bo.lantern(s, w, x, y - 0.82, tall - 1.12, 1.75, lite)


def pier_end(lite):
    """The pier's head: it widens to nine metres, a lamp at its tip on two steps one can sit on."""
    s, g = Soup(), Soup()
    line = [(-3, 6), (-3, 1.4), (-4.5, -0.1), (-4.5, -4.2), (-2.7, -6), (2.7, -6), (4.5, -4.2), (4.5, -0.1), (3, 1.4), (3, 6)]
    for i, (a, b) in enumerate(zip(line, line[1:])):
        d = unit(np.array(b, float) - np.array(a, float))
        # The line runs so that the sea lies on its right hand.
        seawall(s, a, b, (d[1], -d[0]), lite, 31 + i)
    for x, y in line[1:-1]:
        pillar(s, x * 0.955, -2.3 + (y + 2.3) * 0.955, lite)
    floor(s, -2.5, 2.5, 1.25, 6, lite, 9)
    ring = [(-2.55, 1.25), (-4.0, -0.3), (-4.0, -4.0), (-2.5, -5.5), (2.5, -5.5), (4.0, -4.0), (4.0, -0.3), (2.55, 1.25)]
    v = np.array([(0, -2.3, 0.02)] + [(x * k, -2.3 + (y + 2.3) * k, 0.02) for k in (0.5, 1.0) for x, y in ring])
    col = np.concatenate([np.array(DECK[:3]) * (1 + 0.16 * noise(v, 0.45, 3))[:, None], np.full((len(v), 1), 0.75)], 1)
    for f in ([[0, 1 + i, 1 + (i + 1) % 8] for i in range(8)], [[1 + i, 9 + i, 9 + (i + 1) % 8, 1 + (i + 1) % 8] for i in range(8)]):
        s.add(v, f, col, n=np.tile([0, 0, 1.0], (len(v), 1)))
    for r, z0, z1 in ((1.45, 0, 0.2), (1.0, 0.2, 0.42)):
        spin(s, [(r, z0), (r, z1), (r - 0.5, z1)] if lite else [(r, z0), (r, z1 - 0.05), (r - 0.05, z1), (r - 0.5, z1 + 0.005)], 8, k_(COPING, 0.98), (0, -4.1, 0), smooth_=False, turn=math.pi / 8)
    q, w = Soup(), Soup()
    harbour_lamp(q, w, 0, 0, lite, 4.6)
    s.merge(q, turned(0, 0, -4.1, 0.4))
    g.merge(w, turned(0, 0, -4.1, 0.4))
    for x, y in ((-4.52, -1.4), (-4.52, -3.4), (4.52, -1.4), (4.52, -3.4), (-1.6, -6.02), (1.6, -6.02)):
        fender(s, x, y, (math.copysign(1, x), 0) if abs(x) > 4 else (0, -1), lite)
    bollard(s, -3.7, -2.3, lite, None, 30, 1)
    bollard(s, 3.7, -2.3, lite, None, 150, 1)
    bollard(s, -2.3, 4.2, lite, None, 80)
    ladder(s, turned(90, 3.0, 4.2), lite)
    if not lite:
        coil(s, -2.6, -4.0, 0.02, 0.36, 3, deg=120)
        coil(s, 2.9, -0.4, 0.02, 0.28, 2, deg=20, col=ROPE_D)
        bo.basket(s, 2.6, -4.3, 0.02, 0.28, 0.3)
    return s, g, None, None


def quay(lite, steps=False):
    """Twelve metres of waterfront: its wall at y = 0 looks to -y, three metres of floor behind it. `steps`: a stair let into it."""
    s = Soup()
    if not steps:
        seawall(s, (-6, 0), (6, 0), (0, -1), lite, 51)
        floor(s, -6, 6, 0.5, 3, lite, 14)
        for x in (-4.4, -0.4, 3.8):
            fender(s, x, -0.02, (0, -1), lite)
        bollard(s, -2.4, 0.95, lite, (-1.5, -0.2, -0.3), -80)
        bollard(s, 2.2, 0.95, lite, None, 90, 1)
        if not lite:
            rope(s, [(-1.5, -0.2, -0.3), (-1.3, -0.26, -0.8), (-1.28, -0.2, -1.05)], 0.028)
            for x, z in ((-1.28, -1.0), (2.2, -0.95), (5.0, -1.0)):
                iron_ring(s, turned(0, x, (z + 0.28) * 0.07 - 0.01, z))
            coil(s, 3.4, 1.2, 0.02, 0.34, 3, deg=10)
            coil(s, -5.0, 0.95, 0.02, 0.26, 2, deg=100, col=ROPE_D)
        return s, None, None, None
    # The stair goes down along the wall from the left; its bay is 1.7 m deep, a landing just over the water.
    x0, x1, deep, low, run, m = -3.4, 3.6, 1.7, SEA + 0.35, 5.2, 11
    for a, b, k in ((-6, x0, 61), (x1, 6, 62)):
        seawall(s, (a, 0), (b, 0), (0, -1), lite, k)
        floor(s, a, b, 0.5, deep + 0.5, lite, k)
    seawall(s, (x0, deep), (x1, deep), (0, -1), lite, 63, foot=-3.2, batter=0.0, furnish=False)
    floor(s, -6, 6, deep + 0.5, 3, lite, 14)
    for x in (x0 - 0.12, x1 + 0.12):
        pillar(s, x, 0.24, lite, 0.34)
    # The bay's upper end, down to the first treads.
    quad(s, (x0, 0, -8), (x0, 0, 0), (x0, deep, 0), (x0, deep, -8), soaked(k_(QUAY, 0.9), (x0, 0, -0.9), 3), (1, 0, 0))
    rnd = np.random.default_rng(5)
    if lite:
        quad(s, (x0, 0, 0), (x0, deep, 0), (x0 + run, deep, low), (x0 + run, 0, low), k_(COPING, 0.9), (0.4, 0, 1))
    for i in range(0 if lite else m):
        a, b, z = x0 + run * i / m, x0 + run * (i + 1) / m, low * (i + 1) / m
        for y0, y1, dip in ((0.0, 0.62, 0.0), (0.62, 1.14, 0.03), (1.14, deep, 0.0)):
            col = soaked(k_(COPING, rnd.uniform(0.88, 1.04)), (a, y0, z - 0.3), 3)
            h = z - dip
            quad(s, (a, y0, h), (a, y1, h), (b - 0.03, y1, h), (b - 0.03, y0, h), col, (0, 0, 1))
            quad(s, (b - 0.03, y0, h), (b - 0.03, y1, h), (b, y1, h - 0.03), (b, y0, h - 0.03), k_(col, 1.25), (1, 0, 1))
            quad(s, (b, y0, h - 0.03), (b, y1, h - 0.03), (b, y1, z + low / m - 0.04), (b, y0, z + low / m - 0.04), k_(col, 0.7), (1, 0, 0))
    # Under the stair and the landing: the wall's own face.
    xs = np.linspace(x0, x1, 4 if lite else 10)
    top = lambda x: max(low, low * (x - x0) / run + low / m) - 0.02 if x > x0 else -0.02
    for a, b in zip(xs, xs[1:]):
        for z1, z0 in ((None, SEA - 0.1), (SEA - 0.1, SEA - 0.7), (SEA - 0.7, -8.0)):
            y = -0.5 if z0 == -8.0 else 0.0
            p = [(a, y, z0), (b, y, z0), (b, 0, top(b) if z1 is None else z1), (a, 0, top(a) if z1 is None else z1)]
            s.add(np.array(p), [[0, 1, 2, 3]], np.array([soaked(QUAY, q, 9) for q in p]), n=np.tile([0, -1.0, 0], (4, 1)))
    quad(s, (x0 + run, 0, low), (x1, 0, low), (x1, deep, low), (x0 + run, deep, low), soaked(k_(COPING, 0.95), (2, 0, SEA + 0.75), 3), (0, 0, 1))
    quad(s, (x1, 0, -3), (x1, deep, -3), (x1, deep, 0), (x1, 0, 0), soaked(k_(QUAY, 0.85), (x1, 0, -0.9), 3), (-1, 0, 0))
    for x in (-5.2, 4.2):
        fender(s, x, -0.02, (0, -1), lite)
    bollard(s, 4.6, 1.0, lite, None, 100, 1)
    bollard(s, -4.6, 1.0, lite, None, 30)
    if not lite:
        # A rope along the wall to hold on to, through iron rings.
        for i in range(1, 5):
            iron_ring(s, turned(0, x0 + 0.2 + run * i / 4, deep - 0.02, low * i / 4 + 0.88), 0.09)
        pts = [(x0 + 0.2 + run * i / 4, deep - 0.09, low * i / 4 + 0.75) for i in range(1, 5)]
        for a, b in zip(pts, pts[1:]):
            rope(s, [a, b], 0.026, sag=0.1, many=6)
    return s, None, None, None


# ---------------------------------------------------------------- houses


small = lambda: cd.quoins is city.NOTHING


def boards(s, x0, x1, y, z0, z1, col, seed, wide=0.24, over=None):
    """Upright boards on a wall that faces -y, each its own tone and length; `over(x)`: how high they reach there."""
    rnd = np.random.default_rng(seed)
    n = max(1, round((x1 - x0) / (1.5 if small() else wide)))
    for i in range(n):
        a, b = x0 + (x1 - x0) * i / n, x0 + (x1 - x0) * (i + 1) / n
        ta, tb = (max(over(t), z0 + 0.02) if over else z1 for t in (a, b))
        k, drop, o = rnd.uniform(0.8, 1.14), rnd.uniform(0, 0.09), rnd.uniform(0.0, 0.025)
        p = [(a + 0.008, y - o, z0 - drop), (b - 0.008, y - o, z0 - drop), (b - 0.008, y - o, tb), (a + 0.008, y - o, ta)]
        s.add(np.array(p), [[0, 1, 2, 3]], np.array([k_(col, k * t) for t in (0.72, 0.72, 1.06, 1.06)]), n=np.tile([0, -1.0, 0], (4, 1)))
        if not small():
            quad(s, (b - 0.008, y - o, z0 - drop), (b + 0.008, y + 0.02, z0), (b + 0.008, y + 0.02, tb), (b - 0.008, y - o, tb), k_(col, 0.35), (0.4, -1, 0))


def along_y(s, build, x=0.0):
    """What is built along x, turned so that it runs along y."""
    r = Soup()
    build(r)
    s.merge(r, turned(90, x))


def tilt(deg):
    a = math.radians(deg)
    return np.array([[1, 0, 0, 0], [0, math.cos(a), -math.sin(a), 0], [0, math.sin(a), math.cos(a), 0], [0, 0, 0, 1.0]])


def loft():
    """A net loft: a boat's bay below, tarred boards above, loading doors one over the other under a hoist beam in the gable."""
    s, w, h = Soup(), Soup(), Soup()
    x, y, h1, z1, rise = 4.1, 4.6, 3.5, 6.5, 4.9
    f, mid, hw = -y, -0.95, 1.7
    cd.box(s, -x - 0.12, x + 0.12, -y - 0.12, y + 0.12, -6, 0.0, STONE, 0.07)
    cd.arch_wall(s, -x, x, 0, h1, f, f + 0.6, [(mid, hw, 1.45)], STONE)
    for sg in (-1, 1):
        quad(s, (sg * x, f, 0), (sg * x, y, 0), (sg * x, y, h1), (sg * x, f, h1), STONE, (sg, 0, 0))
        for yy, sy in ((-y, -1), (y, 1)):
            cd.quoins(s, sg * x, yy, 0.02, h1 - 0.02, sg, sy)
    quad(s, (-x, y, 0), (x, y, 0), (x, y, h1), (-x, y, h1), STONE, (0, 1, 0))
    # The room one looks into, in its own lamplight.
    dark, a, b, back = c(0x6A5238), mid - hw - 0.15, mid + hw + 0.2, f + 2.6
    quad(h, (a, back, 0), (b, back, 0), (b, back, h1), (a, back, h1), dark, (0, -1, 0))
    quad(h, (a, f + 0.02, 0.03), (b, f + 0.02, 0.03), (b, back, 0.03), (a, back, 0.03), c(0x7C6A52), (0, 0, 1))
    quad(h, (a, f + 0.6, h1 - 0.1), (b, f + 0.6, h1 - 0.1), (b, back, h1 - 0.1), (a, back, h1 - 0.1), k_(dark, 0.6), (0, 0, -1))
    for xx, sg in ((a, 1), (b, -1)):
        quad(h, (xx, f + 0.6, 0), (xx, back, 0), (xx, back, h1), (xx, f + 0.6, h1), k_(dark, 0.85), (sg, 0, 0))
    if not small():
        for i in range(12):
            xx = a + (b - a) * (i + 0.5) / 12
            quad(h, (xx - 0.01, back - 0.01, 0), (xx + 0.01, back - 0.01, 0), (xx + 0.01, back - 0.01, h1), (xx - 0.01, back - 0.01, h1), k_(dark, 0.4), (0, -1, 0))
        net(h, lambda u, v: (-2.6 + 2.3 * u, f + 2.5 - 0.1 * math.sin(u * 9), 2.9 - 1.6 * v - 0.35 * math.sin(math.pi * u)), 9, 5, bo.NET, 0.022, 0.02, 3)
        bo.net_heap(h, 0.25, f + 2.0, 0.03, 0.5, 0.42, 0.6, 5, False, c(0x5E6A52))
        for i in range(3):
            pot_(h, turned(6 * i, -2.25, f + 1.9, 0.03 + 0.4 * i))
        coil(h, -1.1, f + 1.9, 0.03, 0.36, 3, deg=-60)
        cask(h, turned(0, -0.5, f + 2.15), 0.95)
        # Leaves of the great door, folded back.
        for sg in (-1, 1):
            q = Soup()
            tall = lambda t: 1.45 + 1.62 * math.sqrt(max(0, 1 - (1 - t / hw) ** 2))
            for i in range(6):
                t0, t1 = 1.6 * i / 6, 1.6 * (i + 1) / 6
                v = np.array([(t0 + 0.01, 0, 0.04), (t1 - 0.01, 0, 0.04), (t1 - 0.01, 0, tall(t1)), (t0 + 0.01, 0, tall(t0))])
                for e in (-1, 1):
                    q.add(v + [0, 0.035 * e, 0], [[0, 1, 2, 3]], k_(c(0x3F6B6B), 0.85 + 0.25 * ((i * 5) % 4) / 3), n=np.tile([0, float(e), 0], (4, 1)))
            for z in (0.5, 1.7):
                for e in (-1, 1):
                    quad(q, (0.02, 0.05 * e, z), (1.5, 0.05 * e, z), (1.5, 0.05 * e, z + 0.1), (0.02, 0.05 * e, z + 0.1), IRON, (0, e, 0))
            s.merge(q, turned(-105 if sg < 0 else -75, mid + sg * (hw + 0.02), f - 0.04))
        bo.lantern(s, w, mid, f - 0.12, 2.42, 1.2)
        stick(s, (mid, f + 0.02, 3.02), (mid, f - 0.16, 3.02), 0.04, 0.04, IRON)
    for i in range(9):
        key = i == 4
        cd.arc(s, mid, 1.45, hw, hw + (0.36 if key else 0.28), f - (0.14 if key else 0.09), f + 0.02, k_(QUOIN, 0.9 + 0.05 * ((i * 7) % 3)), math.pi * i / 9 + 0.015, math.pi * (i + 1) / 9 - 0.015, 2)
    cd.door(s, w, 2.45, f, 1.05, 2.1)
    cd.lantern(s, w, 1.55, f, 1.75)
    # Upper walls: tarred boards on beams.
    cd.box(s, -x, x, -y, y, h1, z1, k_(TARRED, 0.8), 0.02)
    peak = lambda t: z1 + rise * (1 - abs(t) / x) - 0.12
    for deg, long, off in ((0, 2 * x, y), (180, 2 * x, y), (90, 2 * y, x), (-90, 2 * y, x)):
        q, g = Soup(), Soup()
        if off == y:
            q.add(np.array([(-x, 0, z1 - 0.05), (x, 0, z1 - 0.05), (0, 0, z1 + rise - 0.1)]), [[0, 1, 2]], k_(TARRED, 0.6), n=np.tile([0, -1.0, 0], (3, 1)))
        boards(q, -long / 2, long / 2, -0.05, h1 + 0.12, z1, TARRED, 200 + deg, over=peak if off == y else None)
        for e in (-1, 1) if deg else ():
            cd.pane(q, g, e * long * 0.25, -0.08, h1 + 1.0, 0.8, 1.1, (1, 1))
        a = math.radians(deg)
        M = turned(deg, math.sin(a) * off, -math.cos(a) * off)
        s.merge(q, M)
        w.merge(g, M)
    for z in (h1 + 0.1, z1):
        cd.timber(s, (-x - 0.05, f - 0.16, z), (x + 0.05, f - 0.16, z), 0.26, depth=0.22)
    for i in range(7):
        q = -x + 0.25 + (2 * x - 0.5) * i / 6
        cd.timber(s, (q, f - 0.32, h1 - 0.12), (q, f + 0.3, h1 - 0.12), 0.18)
    # Loading doors: the lower stand open before a dim room, the upper are shut.
    teal = c(0x3F6B6B)
    for z0, tall, wide, open_ in ((h1 + 0.35, 2.1, 1.7, True), (z1 + 0.4, 1.75, 1.4, False)):
        cd.room(w, -wide / 2, wide / 2, f - 0.12, z0, z0 + tall)
        for sg in (-1, 1):
            cd.timber(s, (sg * (wide / 2 + 0.1), f - 0.16, z0 - 0.1), (sg * (wide / 2 + 0.1), f - 0.16, z0 + tall + 0.15), 0.22, depth=0.2)
            a, b = sorted((sg * (wide / 2 + 0.24), sg * (wide + 0.24))) if open_ else sorted((0.02 * sg, sg * wide / 2))
            boards(s, a, b, f - 0.24, z0, z0 + tall, teal, 9, 0.21)
            for z in (z0 + 0.25, z0 + tall - 0.4):
                cd.bar(s, a + 0.02, b - 0.02, f - 0.3, f - 0.25, z, z + 0.09, IRON)
        cd.timber(s, (-wide / 2 - 0.25, f - 0.17, z0 + tall + 0.16), (wide / 2 + 0.25, f - 0.17, z0 + tall + 0.16), 0.22, depth=0.2)
        cd.box(s, -wide / 2 - 0.2, wide / 2 + 0.2, f - 0.5, f, z0 - 0.16, z0 - 0.04, k_(GREYED, 0.9), 0.02)
    cd.pane(s, w, -2.95, f - 0.1, h1 + 1.0, 0.6, 1.0, (1, 1))
    # The hoist: a beam out of the gable, a wheel, a rope, a load of nets.
    top = z1 + rise
    along_y(s, lambda r: cd.roof(r, -y, y, x, z1, rise))
    zb = top - 1.35
    stick(s, (0, f + 0.6, zb), (0, f - 1.7, zb), 0.24, 0.3, k_(TIMBER, 1.1))
    if small():
        rope(s, [(0.0, f - 1.5, zb), (0.0, f - 1.5, h1 + 1.9)], 0.05, True)
    else:
        cd.timber(s, (0, f - 0.1, zb - 0.85), (0, f - 1.0, zb - 0.12), 0.15, TIMBER_L)
        q = Soup()
        spin(q, [(0.001, -0.05), (0.2, -0.05), (0.23, -0.07), (0.23, 0.07), (0.2, 0.05), (0.001, 0.05)], 12, k_(OAK, 0.9))
        s.merge(q, np.array([[0, 0, 1, 0], [0, 1, 0, f - 1.3], [-1, 0, 0, zb - 0.4], [0, 0, 0, 1.0]]))
        rope(s, [(0.0, f - 1.53, zb - 0.4), (0.0, f - 1.53, h1 + 2.1)], 0.025)
        bo.net_heap(s, 0, f - 1.53, h1 + 1.15, 0.42, 0.42, 0.75, 6, False, c(0x7A6040))
        spin(s, [(0.001, h1 + 0.88), (0.3, h1 + 0.98), (0.42, h1 + 1.2)], 10, c(0x5A4830), (0, f - 1.53, 0))
        for a in range(4):
            rope(s, [(0.38 * math.cos(a * 1.57), f - 1.53 + 0.38 * math.sin(a * 1.57), h1 + 1.3), (0, f - 1.53, h1 + 2.1)], 0.018)
        cask(s, turned(0, 3.6, f - 0.5), 0.9)
        bo.anchor(s, turned(10, -3.5, f - 0.42) @ tilt(-14), 1.0)
    cc.horn(s, (0, f - 0.4, top + 0.05), (0, -0.9), 1.3, 0.17, IVORY, 0.6, 2 if small() else 5)
    cd.put("cd-harbour-a", s)
    cd.put("cd-harbour-a-warm", h)
    cd.put("cd-harbour-a-glass", w)


def stepped(s, half, z0, rise, y, steps, col):
    """A gable of dressed stone that climbs in steps, a coping on each."""
    w, h = half / (steps + 0.4), rise / steps
    for i in range(steps):
        a = half - i * w
        cd.box(s, -a, a, y - 0.22, y + 0.22, z0 + i * h - (0.3 if i == 0 else 0.0), z0 + (i + 1) * h, col, 0.03)
        for e in (-1, 1):
            cd.box(s, *sorted((e * (a + 0.07), e * (a - w - 0.02))), y - 0.3, y + 0.3, z0 + (i + 1) * h, z0 + (i + 1) * h + 0.13, k_(QUOIN, 1.04), 0.03)


def merchant():
    """A narrow merchant's house: stone to its stepped gable, three storeys of tall shuttered windows, a carved bay over the door."""
    s, w = Soup(), Soup()
    x, y, h1, h2, h3, rise = 3.0, 5.0, 3.5, 3.1, 2.7, 4.6
    f, top = -y, h1 + h2 + h3
    cd.box(s, -x - 0.12, x + 0.12, -y - 0.12, y + 0.12, -6, 0.5, STONE, 0.07)
    cd.box(s, -x, x, -y, y, 0.4, h1, STONE, 0.04)
    cd.box(s, -x, x, -y, y, h1, top, (*srgb(0xEADBC0), 0.06), 0.03)
    for sx in (-1, 1):
        for sy in (-1, 1):
            cd.quoins(s, sx * x, sy * y, 0.5, top - 0.02, sx, sy)
    for z in (h1, h1 + h2):
        cd.box(s, -x - 0.12, x + 0.12, f - 0.14, f + 0.1, z - 0.12, z + 0.12, SILL, 0.03)
    cd.box(s, 0.35, 2.55, f - 0.95, f, -0.3, 0.16, SILL, 0.05)
    q, g = Soup(), Soup()
    cd.door(q, g, 1.45, f, 1.2, 2.35, steps=False)
    s.merge(q, turned(0, 0, 0, 0.16))
    cd.pane(s, w, -1.2, f, 1.0, 1.7, 1.5, (2, 2), stone=True, flowers=cd.WHITE, seed=5)
    cd.lantern(s, w, 0.4, f, 2.1)
    # A bay of oak on carved brackets.
    bw, bd, z0, z1 = 1.0, 0.85, h1 + 0.45, h1 + h2 + 0.1
    cd.box(s, -bw, bw, f - bd, f, z0, z0 + 0.75, TIMBER, 0.03)
    cd.box(s, -bw - 0.05, bw + 0.05, f - bd - 0.06, f, z0 + 0.75, z0 + 0.86, TIMBER_L, 0.02)
    cd.box(s, -bw - 0.08, bw + 0.08, f - bd - 0.08, f, z1 - 0.3, z1, TIMBER, 0.03)
    for i in range(3):
        a = -bw + 0.05 + i * (2 * bw - 0.1) / 3
        cd.room(w, a, a + (2 * bw - 0.1) / 3, f - bd + 0.02, z0 + 0.86, z1 - 0.3)
    for i in range(4):
        a = -bw + 0.05 + i * (2 * bw - 0.1) / 3
        cd.timber(s, (a, f - bd, z0 + 0.8), (a, f - bd, z1 - 0.25), 0.11)
    cd.bar(s, -bw, bw, f - bd - 0.03, f - bd + 0.02, z0 + 1.72, z0 + 1.78, TIMBER)
    for sg in (-1, 1):
        g = Soup()
        cd.room(g, -bd / 2 + 0.05, bd / 2 - 0.05, 0, z0 + 0.86, z1 - 0.3)
        w.merge(g, turned(90 * sg, sg * bw, f - bd / 2))
        if not small():
            p = [(f, z0 - 0.95), (f - 0.2, z0 - 0.62), (f - 0.5, z0 - 0.3), (f - bd + 0.08, z0 - 0.02)]
            for (ya, za), (yb, zb) in zip(p, p[1:]):
                stick(s, (sg * 0.72, ya, za), (sg * 0.72, yb, zb), 0.17, 0.2, TIMBER_L)
        s.add(np.array([(sg * (bw + 0.18), f - bd - 0.2, z1), (sg * (bw - 0.1), f, z1 + 0.62), (sg * (bw + 0.1), f, z1)]), [[0, 1, 2]], SLATE, n=np.tile(unit([sg, -0.2, 0.4]), (3, 1)))
    quad(s, (-bw - 0.18, f - bd - 0.2, z1), (bw + 0.18, f - bd - 0.2, z1), (bw - 0.1, f, z1 + 0.62), (-bw + 0.1, f, z1 + 0.62), SLATE, (0, -0.6, 0.8))
    if not small():
        # The white dragon in the bay's breast, on green.
        yy = f - bd - 0.012
        quad(s, (-0.62, yy, z0 + 0.1), (0.62, yy, z0 + 0.1), (0.62, yy, z0 + 0.66), (-0.62, yy, z0 + 0.66), c(0x2F5A43), (0, -1, 0))
        cc.crest(s, I, 0, yy - 0.01, z0 + 0.38, 0.5)
        for sg in (-1, 1):
            cd.bar(s, sg * 0.64 - 0.03, sg * 0.64 + 0.03, f - bd - 0.04, f - bd, z0 + 0.07, z0 + 0.7, cd.BRASS)
    for i, (wx, zz, ww, tt) in enumerate(((-2.02, h1 + 0.85, 0.72, 1.55), (2.02, h1 + 0.85, 0.72, 1.55), (-1.75, h1 + h2 + 0.6, 0.78, 1.45), (0.0, h1 + h2 + 0.95, 0.78, 1.2), (1.75, h1 + h2 + 0.6, 0.78, 1.45))):
        cd.pane(s, w, wx, f, zz, ww, tt, (1, 2), stone=True, flowers=cd.RED if i < 2 else None, seed=20 + i)
        if i != 3:
            cd.shutters(s, wx, f, zz, ww, tt, 0, stone=True)
    # The gable in steps, a round window, a horn on its top; the same behind.
    stone_ = (*srgb(0xDCCBAA), 1.0)
    for yy in (f + 0.1, y - 0.1):
        stepped(s, x + 0.1, top, rise + 0.35, yy, 5, stone_)
    cd.pane(s, w, 0, f - 0.12, top + 0.75, 0.8, 1.3, (1, 2), stone=True)
    if not small():
        cd.arc(s, 0, top + 3.0, 0.32, 0.46, f - 0.24, f - 0.1, QUOIN, 0, math.tau, 14)
        ring = np.array([(math.cos(t) * 0.33, f - 0.13, top + 3.0 + math.sin(t) * 0.33) for t in np.arange(12) * math.tau / 12])
        s.add(ring, [[0, i, i + 1] for i in range(1, 11)], c(0x26303F), n=np.tile([0, -1.0, 0], (12, 1)))
        for z in (h1 + h2 - 0.45, top - 0.45):
            for xx in (-2.62, 2.62):
                stick(s, (xx, f - 0.03, z - 0.3), (xx, f - 0.03, z + 0.3), 0.06, 0.06, IRON)
                stick(s, (xx - 0.14, f - 0.04, z - 0.1), (xx + 0.14, f - 0.04, z + 0.1), 0.06, 0.06, IRON)
        for xx, yy, d in ((-2.3, f - 0.55, 8), (-1.55, f - 0.5, -12)):
            chest(s, turned(d, xx, yy), 0.62, 0.46, 0.42)
    cc.horn(s, (0, f + 0.1, top + rise + 0.45), (0, -0.8), 1.25, 0.16, IVORY, 0.55, 2 if small() else 5)
    along_y(s, lambda r: cd.roof(r, -y + 0.35, y - 0.35, x, top - 0.05, rise - 0.3, eave=0.4, verge=0.0, finial=(False, False)))
    cd.chimney(s, x - 0.7, 1.4, top, top + rise + 0.9, 0.8, 0.8)
    for sx in (-1, 1):
        for yy, z in ((-1.8, h1 + 0.9), (1.8, h1 + 0.9), (0, h1 + h2 + 0.7)):
            q, g = Soup(), Soup()
            cd.pane(q, g, 0, 0, z, 0.7, 1.3, (1, 2), stone=True)
            M = turned(90 * sx, sx * x, yy)
            s.merge(q, M)
            w.merge(g, M)
    cd.sign(s, -x + 0.12, f, h1 + 1.0)
    cd.ivy(s, x - 0.35, f - 0.04, 0.1, 0.6, 5.4, 91)
    cd.pot(s, 2.3, f - 0.45, 0.85, 3, cd.PINK)
    cd.put("cd-harbour-b", s)
    bloom.put("cd-harbour-b-bloom", cd.put, s)
    cd.put("cd-harbour-b-glass", w)


def cottage():
    """A fisher's cottage: thick limewashed walls under a roof that comes down to the door's head, a rack of drying fish beside it."""
    s, w = Soup(), Soup()
    x0, x1, y, h, rise = -4.2, 3.0, 2.9, 2.55, 4.2
    f = -y
    cd.box(s, x0 - 0.16, x1 + 0.16, -y - 0.16, y + 0.16, -6, 0.62, STONE, 0.1)
    cd.box(s, x0, x1, -y, y, 0.5, h + 0.1, (*srgb(0xEFE6D2), 0.06), 0.09)
    # A lean-to for the nets against its right side.
    a, b = x1 + 2.05, x1 - 0.1
    cd.box(s, b, x1 + 1.75, -y + 0.9, y - 0.4, -6, 1.75, STONE, 0.06)
    quad(s, (b, f + 0.6, 3.0), (a, f + 0.6, 1.68), (a, y - 0.1, 1.68), (b, y - 0.1, 3.0), SLATE, (0.52, 0, 0.85))
    quad(s, (b, f + 0.6, 2.86), (a, f + 0.6, 1.54), (a, f + 0.6, 1.68), (b, f + 0.6, 3.0), TIMBER_L, (0, -1, 0))
    quad(s, (a, f + 0.6, 1.54), (a, y - 0.1, 1.54), (a, y - 0.1, 1.68), (a, f + 0.6, 1.68), TIMBER_L, (1, 0, 0))
    boards(s, x1 + 0.05, x1 + 1.7, f + 0.86, 0.1, 1.75, GREYED, 4, over=lambda t: 2.9 - (t - x1 + 0.1) * 0.62)
    cd.door(s, w, -0.75, f, 1.05, 2.05)
    cd.lantern(s, w, -1.75, f, 1.55)
    for i, xx in enumerate((-2.95, 1.35)):
        cd.pane(s, w, xx, f, 1.0, 0.95, 0.95, (1, 1), flowers=(cd.RED, cd.PINK)[i], seed=60 + i, stone=True)
        cd.shutters(s, xx, f, 1.0, 0.95, 0.95, 0, stone=True)
    q, g = Soup(), Soup()
    cd.pane(q, g, 1.6, 0, 1.0, 0.8, 0.95, (1, 1), stone=True)
    s.merge(q, turned(-90, x0))
    w.merge(g, turned(-90, x0))
    # The roof sweeps low; a gable of boards at each end, one broad dormer.
    cd.roof(s, x0, x1, y, h, rise, eave=0.75, verge=0.5, finial=(False, False))
    for deg, xx in ((90, x1), (-90, x0)):
        q, g = Soup(), Soup()
        q.add(np.array([(-y, 0, h), (y, 0, h), (0, 0, h + rise)]), [[0, 1, 2]], k_(GREYED, 0.7), n=np.tile([0, -1.0, 0], (3, 1)))
        boards(q, -y, y, -0.05, h, h + rise, GREYED, 7, 0.26, over=lambda u: h + rise * (1 - abs(u) / y) - 0.03)
        cd.pane(q, g, 0, -0.08, h + 1.0, 0.75, 1.0, (1, 1))
        s.merge(q, turned(deg, xx))
        w.merge(g, turned(deg, xx))
    cd.dormer(s, w, -2.1, -y + 0.62, h + 0.62, 0.8, 1.15, 0.95, 1.9, seed=8)
    # A stout chimney of field stone at the left end.
    cd.box(s, x0 - 0.95, x0 + 0.02, 0.2, 1.7, -4, 3.2, STONE, 0.08)
    cd.box(s, x0 - 0.8, x0 - 0.02, 0.4, 1.5, 3.1, h + rise + 0.7, STONE, 0.07)
    cd.box(s, x0 - 0.9, x0 + 0.08, 0.3, 1.6, h + rise + 0.7, h + rise + 0.88, QUOIN, 0.04)
    for yy in (0.7, 1.2):
        cd.spin(s, [(0.15, 0), (0.17, 0.05), (0.13, 0.42), (0.1, 0.43), (0.09, 0.2)], 9, cd.POT, (x0 - 0.4, yy, h + rise + 0.88))
    if not small():
        for i in range(5):
            a, b = -1.25 + i / 5, -1.25 + (i + 1) / 5
            quad(s, (a + 0.012, f - 0.055, 0.04), (b - 0.012, f - 0.055, 0.04), (b - 0.012, f - 0.055, 1.5), (a + 0.012, f - 0.055, 1.5), k_(c(0x3E6D8A), 0.85 + 0.09 * ((i * 3) % 4)), (0, -1, 0))
        for e, xx in ((-1, x0 - 0.5), (1, x1 + 0.5)):
            cc.horn(s, (xx, 0, h + rise + 0.05), (e * 0.8, 0), 0.95, 0.13, IVORY, 0.6, 4)
        # On the wall: a net on pegs, floats, crossed oars.
        net(s, lambda u, v: (-0.05 + 0.85 * u, f - 0.07 - 0.05 * math.sin(u * 8), 2.32 - 1.0 * v * (0.75 + 0.25 * math.sin(math.pi * u))), 5, 5, c(0x7A6848), 0.017, 0.012, 2)
        for i in range(4):
            spin(s, [(0.001, -0.07), (0.055, -0.04), (0.07, 0), (0.055, 0.04), (0.001, 0.07)], 8, (bo.CORK, c(0x4F8A86), c(0xB4483A))[i % 3], (i * 0.22, f - 0.14, 1.42 - 0.16 * math.sin(i * 1.2)))
        for a, b in (((2.3, f - 0.3, 0.02), (2.85, f - 0.1, 2.4)), ((2.85, f - 0.36, 0.02), (2.4, f - 0.16, 2.35))):
            a, b = np.array(a), np.array(b)
            d = b - a
            sh.tube(s, [a, b], [0.028, 0.024], 5, k_(OAK, 1.1))
            q = np.array([a + d * 0.72, a + d * 0.76 + [-0.09, 0, 0], b + [-0.09, 0, 0], b + [0.09, 0, 0], a + d * 0.76 + [0.09, 0, 0]]) + [0, -0.03, 0]
            s.add(q, [[0, 1, 4], [1, 2, 3], [1, 3, 4]], k_(OAK, 1.15), n=np.tile([0, -1.0, 0], (5, 1)))
        cd.bench(s, 1.35, f - 0.42, 1.3)
        cask(s, turned(0, -3.95, f - 0.5), 0.85)
        pot_(s, turned(12, 3.7, f + 0.3))
        pot_(s, turned(-6, 3.75, f + 0.33, 0.4))
    # Split cod and herring on poles, on the left of the house.
    racks(s, turned(90, x0 - 2.5, -0.6), 3.4, small(), 12)
    cd.put("cd-harbour-c", s)
    bloom.put("cd-harbour-c-bloom", cd.put, s)
    cd.put("cd-harbour-c-glass", w)


def racks(s, M, long, lite, seed):
    """Poles on crossed legs, fish tied over them by their tails, the wind has turned some of them."""
    rnd = np.random.default_rng(seed)
    q = Soup()
    for x in (-long / 2, long / 2):
        for sg in (-1, 1):
            stick(q, (x, sg * 0.62, 0), (x, -sg * 0.1, 2.15), 0.08, 0.08, GREYED)
        stick(q, (x, -0.42, 1.0), (x, 0.42, 1.0), 0.06, 0.06, GREYED)
    for y, z in ((0.0, 1.95), (-0.36, 1.05), (0.36, 1.05)):
        stick(q, (-long / 2 - 0.25, y, z), (long / 2 + 0.25, y, z), 0.06, 0.06, k_(GREYED, 1.1))
        if lite:
            for sg in (-1, 1):
                quad(q, (-long / 2 + 0.2, y + 0.03 * sg, z - 0.45), (long / 2 - 0.2, y + 0.03 * sg, z - 0.45), (long / 2 - 0.2, y, z), (-long / 2 + 0.2, y, z), c(0xB9A27A), (0, sg, 0))
            continue
        x = -long / 2 + 0.2
        while x < long / 2 - 0.15:
            if rnd.random() < 0.92:
                split(q, turned(rnd.uniform(-25, 25), x, y, z), rnd.uniform(0.38, 0.52), rnd)
            x += rnd.uniform(0.17, 0.24)
    s.merge(q, M)


def split(s, M, long, rnd):
    """A dried fish: opened flat, hung by its tail, the spine still showing."""
    col = c([0xC9AC78, 0xB8966A, 0xD6C094][rnd.integers(3)])
    w, tw = long * 0.26, rnd.uniform(-0.05, 0.05)
    v = np.array([(0, 0, 0.03), (-w * 0.35, 0, 0.05), (w * 0.35, 0, 0.05), (-w * 0.25, 0, -0.08), (w * 0.25, 0, -0.08), (-w * 0.95 + tw, 0.02, -long * 0.6), (w * 0.95 + tw, 0.02, -long * 0.6), (-w * 0.5 + tw, 0, -long), (w * 0.5 + tw, 0, -long), (tw * 0.6, -0.035, -long * 0.5), (tw, -0.02, -long)])
    f = [[0, 1, 3], [0, 3, 4], [0, 4, 2], [3, 5, 9], [3, 9, 4], [4, 9, 6], [5, 7, 10], [5, 10, 9], [9, 10, 8], [9, 8, 6]]
    cs = np.array([k_(col, t) for t in (0.6, 0.7, 0.7, 0.75, 0.75, 1.1, 1.1, 0.95, 0.95, 0.62, 0.55)])
    q = Soup()
    for sg in (-1, 1):
        q.add(v + [0, 0.012 * (sg > 0), 0], f, cs * ([1, 1, 1, 1] if sg < 0 else [0.8, 0.8, 0.8, 1]), n=unit(np.array([(0.25 * np.sign(p[0]), sg, 0.1) for p in v])))
    s.merge(q, M)


def chest(s, M, a, b, h, col=OAK, lite=False):
    """A shut crate: boards in a frame, a cross-piece."""
    q = Soup()
    if lite:
        brick(q, I, -a / 2, a / 2, -b / 2, b / 2, 0, h, k_(col, 0.95))
        s.merge(q, M)
        return
    for deg, w, o in ((0, a, b), (180, a, b), (90, b, a), (-90, b, a)):
        p = Soup()
        y = -o / 2 + 0.018
        for i in range(3):
            z0, z1 = h * i / 3 + 0.006, h * (i + 1) / 3 - 0.006
            quad(p, (-w / 2 + 0.02, y, z0), (w / 2 - 0.02, y, z0), (w / 2 - 0.02, y, z1), (-w / 2 + 0.02, y, z1), k_(col, 0.78 + 0.13 * ((i * 2 + abs(deg) // 90) % 3)), (0, -1, 0))
        stick(p, (-w / 2 + 0.06, y - 0.006, 0.05), (w / 2 - 0.06, y - 0.006, h - 0.05), 0.03, 0.07, k_(col, 0.95))
        q.merge(p, turned(deg))
    for i in range(4):
        y0, y1 = -b / 2 + 0.02 + (b - 0.04) * i / 4, -b / 2 + 0.02 + (b - 0.04) * (i + 1) / 4 - 0.012
        quad(q, (-a / 2 + 0.02, y0, h - 0.014), (a / 2 - 0.02, y0, h - 0.014), (a / 2 - 0.02, y1, h - 0.014), (-a / 2 + 0.02, y1, h - 0.014), k_(col, 0.92 + 0.12 * (i % 2)), (0, 0, 1))
    t = 0.05
    for sx in (-1, 1):
        for sy in (-1, 1):
            stick(q, (sx * (a - t) / 2, sy * (b - t) / 2, 0), (sx * (a - t) / 2, sy * (b - t) / 2, h), t, t, k_(col, 1.15))
        for z in (t / 2, h - t / 2):
            stick(q, (sx * (a - t) / 2, -b / 2 + t, z), (sx * (a - t) / 2, b / 2 - t, z), t, t, k_(col, 1.1))
            stick(q, (-a / 2 + t, sx * (b - t) / 2, z), (a / 2 - t, sx * (b - t) / 2, z), t, t, k_(col, 1.1))
    s.merge(q, M)


# ---------------------------------------------------------------- the fish market


ICE = [0xDDEBEE, 0xC6DCE4, 0xEEF6F6]


def ice(s, x0, x1, y0, y1, z, rnd, many=26):
    """Crushed ice in a tray, in lumps with flat faces."""
    quad(s, (x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z), c(0xB4CCD6), (0, 0, 1))
    for _ in range(many):
        x, y, r, a = rnd.uniform(x0 + 0.03, x1 - 0.03), rnd.uniform(y0 + 0.03, y1 - 0.03), rnd.uniform(0.018, 0.04), rnd.uniform(0, 2)
        p = [(x + math.cos(a + k * 2.09) * r, y + math.sin(a + k * 2.09) * r, z) for k in range(3)]
        for i in range(3):
            e = np.array([p[i], p[(i + 1) % 3], (x, y, z + r * 1.1)])
            s.add(e, [[0, 1, 2]], c(ICE[rnd.integers(3)]), n=np.tile(unit(e.mean(0) - [x, y, z - 0.01]), (3, 1)))


DOWN = np.array([[0, 0, 1, 0], [0, 1, 0, 0], [-1, 0, 0, 0], [0, 0, 0, 1.0]])


def fishstall(lite):
    """Four metres of fish: a slanting cloth in sea blue, trays on ice, each kind known by its shape. One buys from -y."""
    s, h, g = Soup(), Soup(), Soup()
    rnd = np.random.default_rng(77)
    blue, white = c(0x2F6F8C), c(0xEFE8D6)
    n, m = (8, 2) if lite else (20, 5)

    def p(i, j):
        u, v = i / n, j / m
        return np.array([-2.15 + 4.3 * u, -1.55 + 3.0 * v, 2.72 - 0.62 * v - 0.12 * math.sin(math.pi * v) * (0.6 + 0.4 * abs(math.sin(math.tau * u))) - 0.04 * (i % 2) * (not lite)])

    for i in range(n):
        col = blue if (i // (1 if lite else 2)) % 2 == 0 else white
        for j in range(m):
            q = [p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1)]
            quad(s, *q, col, (0.12 * (1 if i % 2 else -1) * (not lite), 0.2, 1))
            quad(s, *[v - [0, 0, 0.03] for v in q], k_(col, 0.62), (0, 0, -1))
        for row, sg in ((0, -1), (m, 1)):
            a, b = p(i, row), p(i + 1, row)
            t0, t1 = (0.24, 0.24) if lite else (0.2, 0.3) if i % 2 == 0 else (0.3, 0.2)
            for e in (1, -1):
                o = np.array([0, sg * 0.012 * e, 0])
                quad(s, a + o, b + o, b + o - [0, 0, t1], a + o - [0, 0, t0], k_(col, 1.0 if e > 0 else 0.6), (0, sg * e, 0))
    for x in (-2.0, 2.0):
        for y, z in ((-1.42, 2.62), (1.3, 2.08)):
            stick(s, (x, y, 0), (x, y, z), 0.1, 0.1, TIMBER)
            if not lite:
                stick(s, (x, y, 0), (x, y, 0.16), 0.2, 0.2, TIMBER)
        stick(s, (x, -1.45, 2.62), (x, 1.35, 2.04), 0.08, 0.09, TIMBER)
    for y, z in ((-1.42, 2.6), (1.3, 2.06)):
        stick(s, (-2.12, y, z), (2.12, y, z), 0.08, 0.09, TIMBER)
    # The counter slants toward the street: boards below, the trays on it.
    front, back, zf, zb = -1.12, 0.12, 0.78, 1.16
    if lite:
        stick(s, (-1.85, -0.5, 0.4), (1.85, -0.5, 0.4), 1.1, 0.78, TIMBER_L)
    else:
        for sg, y, z in ((-1, front + 0.1, zf), (1, back - 0.05, zb)):
            for i in range(13):
                a, b = -1.85 + 3.7 * i / 13 + 0.01, -1.85 + 3.7 * (i + 1) / 13 - 0.01
                cd.bar(s, a, b, y - 0.02, y + 0.02, 0.07, z - 0.05, k_(TIMBER_L, rnd.uniform(0.76, 1.12)))
                t = y + sg * 0.024
                quad(s, (a, t, 0.07), (b, t, 0.07), (b, t, rnd.uniform(0.15, 0.32)), (a, t, rnd.uniform(0.15, 0.32)), k_(TIMBER, 0.5), (0, sg, 0))
        for sg in (-1, 1):
            v = np.array([(sg * 1.86, front + 0.1, 0.07), (sg * 1.86, back - 0.05, 0.07), (sg * 1.86, back - 0.05, zb - 0.06), (sg * 1.86, front + 0.1, zf - 0.06)])
            s.add(v, [[0, 1, 2, 3]], k_(TIMBER_L, 0.85), n=np.tile([float(sg), 0, 0], (4, 1)))
        for z in (0.18, 0.66):
            cd.bar(s, -1.9, 1.9, front + 0.05, front + 0.09, z, z + 0.08, TIMBER)
    a = math.atan2(zb - zf, back - front)
    L = np.array([[1, 0, 0, 0], [0, math.cos(a), -math.sin(a), front], [0, math.sin(a), math.cos(a), zf], [0, 0, 0, 1.0]])
    deep = math.hypot(zb - zf, back - front)
    half, wide = deep * 0.31, 0.76
    q = Soup()
    quad(q, (-1.92, -0.03, -0.01), (1.92, -0.03, -0.01), (1.92, deep, -0.01), (-1.92, deep, -0.01), k_(TIMBER, 0.6), (0, 0, 1))
    stick(q, (-1.95, -0.03, 0.01), (1.95, -0.03, 0.01), 0.05, 0.1, TIMBER_L)
    for i in range(5):
        x = -1.52 + wide * i
        t = Soup()
        if lite:
            quad(t, (-0.35, -half, 0.08), (0.35, -half, 0.08), (0.35, half, 0.08), (-0.35, half, 0.08), c(0xC6DCE4), (0, 0, 1))
        else:
            for sg in (-1, 1):
                stick(t, (-0.355, sg * half, 0.06), (0.355, sg * half, 0.06), 0.03, 0.12, k_(OAK, 0.95 + 0.1 * sg))
                stick(t, (sg * 0.355, -half, 0.06), (sg * 0.355, half, 0.06), 0.03, 0.12, k_(OAK, 0.85))
            ice(t, -0.34, 0.34, -half + 0.02, half - 0.02, 0.07, rnd)
        if i == 0:
            k = 4 if lite else 5
            for j in range(k):
                bo.fish(t, lying(-0.26 + 0.52 * j / (k - 1), 0.0, 0.15, -90, 0, 62), 0.6, "bream", lite)
        elif i == 1:
            for j in range(3 if lite else 5):
                bo.flatfish(t, lying(-0.17 + 0.17 * (j % 3) * (1 if j < 3 else 2), -0.14 if j < 3 else 0.12, 0.1 + 0.03 * j, -90 + rnd.uniform(-12, 12), 4), 0.46, (0x7A6040, 0x8C6E46, 0x6A5638)[j % 3], lite)
        elif i == 2:
            for j in range(2 if lite else 4):
                bo.crab(t, lying(-0.16 + 0.33 * (j % 2), -0.18 + 0.33 * (j // 2), 0.09, -90 + rnd.uniform(-20, 20)), 0.27, (0xC8502A, 0xB4452A, 0xD0663A)[j % 3], lite)
        elif i == 3:
            for j in range(2 if lite else 3):
                bo.lobster(t, lying(-0.22 + 0.22 * j, 0.03, 0.1, -90 + rnd.uniform(-7, 7)), 0.62, (0x2B4468, 0xB03A22, 0x2F4E74)[j], lite)
        else:
            k = 3 if lite else 7
            for j in range(k):
                bo.fish(t, lying(0.02 * (j % 2), -0.28 + 0.56 * j / (k - 1), 0.14, 180 * (j % 2), 0, 55), 0.56, "mackerel", lite)
        q.merge(t, turned(0, x, deep * 0.32))
        if lite:
            continue
        # A second row behind them: baskets, a tub, a heap.
        t = Soup()
        ring = lambda j, many, r: (math.cos(j * 2.4) * r * math.sqrt((j + 0.5) / many), math.sin(j * 2.4) * r * math.sqrt((j + 0.5) / many), 1 - math.sqrt((j + 0.5) / many))
        if i == 0:
            bo.basket(t, 0, 0, 0, 0.25, 0.2)
            for j in range(26):
                a, b, k = ring(j, 26, 0.21)
                bo.mussel(t, lying(a, b, 0.2 + 0.07 * k, rnd.uniform(0, 360), rnd.uniform(-30, 30)), 0.105)
        elif i == 1:
            bo.basket(t, 0, 0, 0, 0.26, 0.17)
            for j in range(14):
                a, b, k = ring(j, 14, 0.2)
                bo.scallop(t, lying(a, b, 0.17 + 0.06 * k, rnd.uniform(0, 360), rnd.uniform(-20, 20), rnd.uniform(-20, 20)), rnd.uniform(0.06, 0.08), (0xE0A07A, 0xF0D9C0, 0xC8705A, 0xE6BE9A)[j % 4])
        elif i == 2:
            # A tub of eels, some look over its rim.
            spin(t, [(0.24, 0), (0.29, 0.2), (0.3, 0.22), (0.27, 0.22), (0.25, 0.14), (0.001, 0.14)], 13, k_(OAK_D, 1.1))
            for z in (0.04, 0.15):
                spin(t, [(0.25 + z * 0.25, z), (0.262 + z * 0.25, z + 0.03)], 13, IRON)
            for j in range(6):
                b = j * 1.05
                pts = [(math.cos(b + u * 2.6) * (0.2 - 0.02 * j * u), math.sin(b + u * 2.6) * (0.2 - 0.02 * j * u), 0.17 + 0.018 * j + 0.02 * math.sin(u * 7 + j)) for u in np.linspace(0, 1.6, 9)]
                if j % 2 == 0:
                    e = np.array(pts[0]) * [1, 1, 0]
                    pts = [tuple(e * 1.62 + [0, 0, 0.05]), tuple(e * 1.48 + [0, 0, 0.2]), tuple(e * 1.25 + [0, 0, 0.26])] + pts
                bo.eel(t, pts, 0.03, False, (0x3F4630, 0x2F3830, 0x565A38)[j % 3])
        elif i == 3:
            for j in range(3):
                bo.fish(t, lying(-0.02 + 0.03 * j, -0.12 + 0.12 * j, 0.09 + 0.05 * (j % 2), 180 * (j % 2), 0, 15), 0.72, "cod")
        else:
            bo.basket(t, 0, 0, 0, 0.25, 0.2)
            for j in range(7):
                bo.fish(t, lying(math.cos(j * 2.4) * 0.07, math.sin(j * 2.4) * 0.07, 0.25 + 0.012 * j, j * 51, 24, 60), 0.4, "silver")
        q.merge(t, turned(0, x, deep * 0.83))
    h.merge(q, L)
    # From the front beam hang an octopus and strings of fish; outside a tuna and a swordfish by their tails.
    if not lite:
        for x in (-1.45, -0.72, 0.1, 0.8, 1.5):
            stick(s, (x, -1.36, 2.36), (x, -1.36, 2.58), 0.02, 0.02, IRON)
        bo.octopus(h, 0.1, -1.36, 2.36, 0.62)
        for x, kind in ((-1.45, "silver"), (1.5, "mackerel")):
            for j in range(3):
                b = j * math.tau / 3 + 0.4
                bo.fish(h, turned(math.degrees(b), x + math.cos(b) * 0.05, -1.36 + math.sin(b) * 0.05, 2.16) @ DOWN, 0.42, kind)
        for x in (-0.72, 0.8):
            bo.lantern(s, g, x, -1.36, 2.0, 0.85)
    for x, kind, long in ((-2.3, "tuna", 1.35), (2.3, "sword", 1.5)):
        bo.fish(h, turned(0, x, -1.2, 2.42 - long * 0.5) @ DOWN, long, kind, lite)
        if not lite:
            rope(s, [(x, -1.2, 2.56), (x, -1.2, 2.38)], 0.02)
    stick(s, (-2.45, -1.2, 2.58), (2.45, -1.2, 2.58), 0.07, 0.07, TIMBER)
    # A carved and gilded fish over it all says from afar what is sold.
    q = Soup()
    bo.fish(q, I, 1.5, "bream", lite)
    for i, col in enumerate(q.c):
        q.c[i] = np.concatenate([np.array(srgb(0xD9A441)) * np.clip(col[:, :3].mean(1, keepdims=True) * 1.6, 0.45, 1.15), col[:, 3:]], 1)
    s.merge(q, turned(0, 0, -1.5, 3.05))
    for x in (-0.3, 0.3):
        stick(s, (x, -1.5, 2.6), (x, -1.5, 2.9), 0.04, 0.04, TIMBER)
    if not lite:
        cask(s, turned(0, -2.6, 0.1), 0.95)
        bo.basket(s, 2.6, -0.35, 0, 0.32, 0.32)
        for j in range(9):
            bo.fish(s, lying(2.6 + math.cos(j * 2.4) * 0.1, -0.35 + math.sin(j * 2.4) * 0.1, 0.38 + 0.015 * j, j * 40, 14, 70), 0.44, ("silver", "cod", "bream")[j % 3])
        chest(s, turned(8, 2.6, 0.5), 0.6, 0.5, 0.4)
    return s, g, None, h


def nets(lite):
    """Two rows of poles hung with nets that dry, corks along their upper line, a heap below."""
    s = Soup()
    rnd = np.random.default_rng(9)
    cork = [(0.02, -0.05), (0.055, -0.04), (0.06, 0), (0.055, 0.04), (0.02, 0.05)]
    for r, (y, z, long, col) in enumerate(((-0.75, 2.35, 5.2, c(0x6E4F34)), (0.75, 2.1, 5.2, c(0x4F6058)))):
        xs = np.linspace(-long / 2, long / 2, 4)
        for i, x in enumerate(xs):
            sh.tube(s, [(x, y, -0.05), (x + rnd.uniform(-0.04, 0.04), y, z * 0.5), (x + rnd.uniform(-0.05, 0.05), y, z + 0.18)], [0.06, 0.052, 0.045], 5 if lite else 7, k_(GREYED, rnd.uniform(0.85, 1.1)))
            if i in (0, 3):
                stick(s, (x + math.copysign(0.75, x), y, 0), (x, y, z * 0.8), 0.06, 0.06, k_(GREYED, 0.85))
        stick(s, (-long / 2 - 0.3, y, z), (long / 2 + 0.3, y, z), 0.07, 0.07, k_(GREYED, 1.05))
        for a, b in zip(xs, xs[1:]):
            low = rnd.uniform(0.2, 0.6)
            f = lambda u, v, a=a, b=b, low=low: (a + (b - a) * u, y - 0.12 - 0.1 * math.sin(u * 11 + a) * v, z - 0.05 - 0.16 * math.sin(math.pi * u) * (1 - v) - (z - low) * v * (0.82 + 0.18 * math.sin(math.pi * u + a)))
            if lite:
                for sg in (-1, 1):
                    quad(s, f(0, 0), f(1, 0), f(1, 1), f(0, 1), k_(col, 1.1), (0, sg, 0))
                continue
            net(s, f, 7, 7, k_(col, 1.25), 0.022, 0.012, r)
            line = [f(u, 0) for u in np.linspace(0, 1, 9)]
            rope(s, line, 0.018)
            rope(s, [f(u, 1) for u in np.linspace(0, 1, 7)], 0.014, col=ROPE_D)
            for p in line[1:-1:2]:
                spin(s, cork, 7, (bo.CORK, c(0xB4483A))[r], (p[0], p[1], p[2] - 0.02))
    bo.net_heap(s, 1.5, -0.05, 0, 0.6, 0.45, 0.42, 14, lite, c(0x5A6650))
    bo.basket(s, -1.7, 0.0, 0, 0.3, 0.3, lite=lite)
    if not lite:
        coil(s, 0.1, 0.05, 0.0, 0.3, 2, deg=50)
        for i in range(7):
            spin(s, cork, 7, bo.CORK, (-1.7 + 0.13 * math.cos(i * 2.4), 0.13 * math.sin(i * 2.4), 0.27 + 0.02 * i))
    aged(s, lite, 4, 1.0)
    return s, None, None, None


def aged(s, lite, seed, reach):
    light.LITE = lite
    light.weather(s, seed, reach=reach, old=0, streak=0.25)
    light.LITE = False


def crane(lite):
    """A treadwheel crane: a man walks in its wheel and what hangs from the dragon's beak rises. The jib looks out over the water (-y)."""
    import caldrath_dragon as dr

    s, g = Soup(), Soup()
    rnd = np.random.default_rng(2)
    for z0, z1, r in ((-0.6, 0.22, 2.75), (0.22, 0.5, 2.45)):
        spin(s, [(r, z0), (r, z1), (0.001, z1)] if lite else [(r, z0), (r, z1 - 0.06), (r - 0.06, z1), (0.001, z1)], 8, k_(COPING, 0.98), (0, 0.5, 0), smooth_=False, turn=math.pi / 8)
    beam = (lambda a, b, t, col=TIMBER: stick(s, a, b, t, t, col)) if lite else (lambda a, b, t, col=TIMBER: cd.timber(s, a, b, max(t, 0.22), col))
    beam((0, -0.75, 0.45), (0, -0.75, 7.0), 0.42, k_(TIMBER, 1.1))
    for sx in (-1, 1):
        beam((sx * 1.25, -0.7, 0.45), (sx * 0.95, -0.55, 5.4), 0.28)
        beam((sx * 1.25, 2.6, 0.45), (sx * 0.95, 2.2, 5.4), 0.28)
        beam((sx * 0.95, -0.85, 5.35), (sx * 0.95, 2.5, 5.35), 0.28, k_(TIMBER, 1.05))
        beam((sx * 1.22, -0.8, 2.75), (sx * 1.1, 2.55, 2.75), 0.24)
        beam((sx * 1.28, -0.65, 0.7), (sx * 1.1, 0.7, 2.65), 0.18, TIMBER_L)
        beam((sx * 1.28, 2.55, 0.7), (sx * 1.1, 1.1, 2.65), 0.18, TIMBER_L)
    for y in (-0.62, 2.25):
        beam((-1.2, y, 5.5), (1.2, y, 5.5), 0.28)
    # The wheel: two rims, treads between them, spokes.
    c0, R, hw = np.array([0, 1.5, 2.75]), 2.05, 0.62
    n = 12 if lite else 30
    at = lambda x, r, t: c0 + [x, math.cos(t) * r, math.sin(t) * r]
    gap = 0.0 if lite else 0.02
    for i in range(n):
        t0, t1 = i * math.tau / n, (i + 1) * math.tau / n
        o = np.array([0, math.cos((t0 + t1) / 2), math.sin((t0 + t1) / 2)])
        kk = rnd.uniform(0.82, 1.12)
        for r, sg in ((R, 1), (R - 0.05, -1)):
            quad(s, at(-hw, r, t0 + gap), at(hw, r, t0 + gap), at(hw, r, t1 - gap), at(-hw, r, t1 - gap), k_(GREYED, kk * (1 if sg > 0 else 0.72)), o * sg)
        for sx in (-1, 1):
            r0, r1, x0, x1 = R - 0.24, R + 0.07, sx * (hw - 0.02), sx * (hw + 0.06)
            for x, sg in ((x1, 1), (x0, -1)):
                quad(s, at(x, r0, t0), at(x, r0, t1), at(x, r1, t1), at(x, r1, t0), k_(TIMBER_L, 0.95 + 0.1 * (i % 3 == 0)), (sx * sg, 0, 0))
            quad(s, at(x0, r1, t0), at(x1, r1, t0), at(x1, r1, t1), at(x0, r1, t1), k_(TIMBER_L, 1.15), o)
            quad(s, at(x0, r0, t0), at(x1, r0, t0), at(x1, r0, t1), at(x0, r0, t1), k_(TIMBER_L, 0.7), -o)
        if not lite:
            stick(s, at(-hw + 0.02, R - 0.09, t0), at(hw - 0.02, R - 0.09, t0), 0.05, 0.05, OAK)
    k = 3 if lite else 4
    for sx in (-1, 1):
        for i in range(k):
            t = i * math.pi / k + 0.2
            stick(s, at(sx * (hw + 0.02), R - 0.1, t), at(sx * (hw + 0.02), -R + 0.1, t), 0.08, 0.12, TIMBER)
    axle = np.array([[0, 0, 1, 0], [0, 1, 0, c0[1]], [-1, 0, 0, c0[2]], [0, 0, 0, 1.0]])
    q = Soup()
    spin(q, [(0.13, -1.35), (0.13, -0.62), (0.2, -0.6), (0.2, 0.6), (0.13, 0.62), (0.13, 1.35)], 6 if lite else 10, k_(OAK, 0.85))
    s.merge(q, axle)
    # Slates over it.
    along_y(s, lambda r: (city.plain_roof if lite else cd.roof)(r, -1.35, 3.0, 1.45, 5.75, 1.75, eave=0.35, verge=0.25, finial=(False, False)))
    for yy, sg in ((-1.35, -1), (3.0, 1)):
        s.add(np.array([(-1.4, yy, 5.6), (1.4, yy, 5.6), (0, yy, 7.4)]), [[0, 1, 2]], k_(GREYED, 0.85), n=np.tile([0, float(sg), 0], (3, 1)))
    # The jib, its brace, and at its end a dragon's head of oak with ivory horns.
    A, B = np.array([0, -0.6, 5.75]), np.array([0, -5.6, 8.35])
    beam(A, B, 0.34, k_(TIMBER, 1.15))
    beam((0, -0.85, 3.2), (0, -3.6, 7.2), 0.24, TIMBER_L)
    d = unit(B - A)
    up = np.array([0, -d[2], d[1]])
    up = up if up[2] > 0 else -up
    P = lambda f, x, u: B + d * f + np.array([x, 0, 0]) + up * u
    dr.skin(s, [[P(f, w * x, uu) for x, uu in ((-1, lo), (1, lo), (1, hi * 0.7), (0.6, hi), (-0.6, hi), (-1, hi * 0.7))] for f, w, lo, hi in ((-0.35, 0.2, -0.2, 0.2), (0.0, 0.27, -0.22, 0.34), (0.35, 0.24, -0.08, 0.3), (0.8, 0.17, -0.04, 0.17), (1.05, 0.13, -0.05, 0.13))], np.array(TIMBER_L[:3]) * 1.05)
    dr.skin(s, [[P(f, w * x, uu) for x, uu in ((-1, lo), (1, lo), (1, hi), (-1, hi))] for f, w, lo, hi in ((0.0, 0.2, -0.32, -0.14), (0.4, 0.16, -0.36, -0.2), (0.78, 0.09, -0.34, -0.24))], np.array(TIMBER[:3]) * 1.1)
    for sg in (-1, 1):
        sh.tube(s, [P(0.0, sg * 0.18, 0.26), P(-0.4, sg * 0.3, 0.52), P(-0.95, sg * 0.36, 0.55)], [0.08, 0.055, 0.008], 3 if lite else 6, IVORY)
        if not lite:
            s.add(np.array([P(0.3, sg * 0.262, 0.1), P(0.42, sg * 0.245, 0.16), P(0.3, sg * 0.262, 0.23), P(0.18, sg * 0.272, 0.17)]), [[0, 1, 2, 3]], cd.BRASS, n=np.tile([float(sg), 0, 0], (4, 1)))
    # The rope: from the axle over the jib to its beak, and down to a load in its sling.
    tip = P(0.55, 0, -0.2)
    rope(s, [c0 + [0.25, -0.2, 0.1], (0.25, -1.0, 6.35), tuple(P(-0.2, 0, 0.42)), tuple(tip + [0, 0, 0.2]), tuple(tip - [0, 0, 0.1]), (0, tip[1], 2.44)], 0.05 if lite else 0.035, lite)
    chest(s, turned(20, 0, tip[1], 1.05), 1.0, 0.8, 0.75, lite=lite)
    if not lite:
        sh.tube(s, [(-0.3 + 0.6 * i / 69, c0[1] + math.cos(t) * 0.235, c0[2] + math.sin(t) * 0.235) for i, t in enumerate(np.linspace(0, math.tau * 7, 70))], 0.035, 4, ROPE)
        for sx in (-1, 1):
            for sy in (-1, 1):
                p = (turned(20, 0, tip[1], 0) @ [sx * 0.47, sy * 0.37, 1.8, 1])[:3]
                rope(s, [p, (0, tip[1], 2.44)], 0.022)
                rope(s, [p, p - [0, 0, 0.78]], 0.022)
        stick(s, (1.1, -0.7, 3.56), (1.42, -0.7, 3.56), 0.04, 0.04, IRON)
        coil(s, -1.75, -0.6, 0.5, 0.33, 3, deg=230)
    bo.lantern(s, g, 1.38, -0.7, 3.0, 1.2, lite)
    aged(s, lite, 6, 2.0)
    return s, g, None, None


def sack(s, x, y, z, k=1.0, col=c(0xC9B083), deg=0.0, open_=None, lite=False, flat=False):
    """Flour, salt or grain: it sags on its foot, tied at the neck or rolled open."""
    q = Soup()
    prof = [(0.24, 0), (0.33, 0.1), (0.32, 0.3), (0.24, 0.48)] + ([(0.27, 0.54), (0.23, 0.55), (0.2, 0.47), (0.001, 0.45)] if open_ else [(0.09, 0.57), (0.06, 0.6), (0.12, 0.7), (0.001, 0.69)])
    spin(q, [prof[0], prof[2], prof[4], prof[-1]] if lite else prof, 6 if lite else 12, col)
    if not lite:
        v = q.v[-1]
        a = np.arctan2(v[:, 1], v[:, 0])
        v[:, :2] *= (1 + 0.05 * np.sin(a * 3 + 1) + 0.035 * np.sin(a * 7 + v[:, 2] * 9))[:, None]
        if open_:
            cd.heap(q, 0, 0, 0.44, 0.15, 0.15, 0.05, open_, 14, np.random.default_rng(int(x * 100) % 97))
        else:
            spin(q, [(0.08, 0.575), (0.085, 0.59), (0.08, 0.605)], 7, ROPE_D)
    M = turned(deg, x, y, z) @ np.diag([k, k * 0.86, k, 1.0])
    s.merge(q, M @ np.array([[1, 0, 0, 0], [0, 0.17, -0.98, 0.3], [0, 0.98, 0.17, 0.22], [0, 0, 0, 1.0]]) if flat else M)


def cask(s, M, k=1.0, lite=False):
    """A barrel with its staves drawn, four hoops, a bung."""
    q = Soup()
    n = 7 if lite else 14
    prof = [(0.27, 0), (0.335, 0.2), (0.355, 0.42), (0.335, 0.64), (0.27, 0.84), (0.24, 0.84), (0.24, 0.79), (0.001, 0.79)]
    spin(q, [prof[0], prof[2], prof[4], (0.001, 0.84)] if lite else prof, n, OAK)
    if not lite:
        v, col = q.v[-1], q.c[-1]
        a = np.round(np.arctan2(v[:, 1], v[:, 0]) / math.tau * n).astype(int) % 2
        q.c[-1] = np.concatenate([col[:, :3] * (0.86 + 0.26 * a)[:, None], col[:, 3:]], 1).astype(np.float32)
        for z, r in ((0.05, 0.288), (0.24, 0.345), (0.56, 0.348), (0.75, 0.3)):
            spin(q, [(r - 0.004, z), (r + 0.012, z + 0.008), (r + 0.012 + (0.006 if z < 0.4 else -0.006), z + 0.05), (r - 0.004, z + 0.058)], n, c(0x5A4A42))
        spin(q, [(0.03, 0.79), (0.03, 0.82), (0.001, 0.825)], 6, OAK_D, (0.1, 0, 0))
    s.merge(q, M @ np.diag([k, k, k, 1.0]))


def cargo(lite):
    """What a ship has left on the quay: casks, crates, sacks, coiled rope, an anchor; 3.6 by 2.4 metres."""
    s = Soup()
    lie = np.array([[1, 0, 0, 0], [0, 0, -1, 0], [0, 1, 0, 0.355], [0, 0, 0, 1.0]])
    cask(s, turned(10, -1.35, 0.55), 1.0, lite)
    cask(s, turned(50, -0.62, 0.72), 1.0, lite)
    cask(s, turned(-62, -0.9, -0.35) @ lie, 0.92, lite)
    chest(s, turned(4, 0.35, 0.55), 0.95, 0.75, 0.62, lite=lite)
    chest(s, turned(-14, 0.3, 0.52, 0.62), 0.66, 0.52, 0.46, k_(OAK, 0.85), lite)
    chest(s, turned(82, 1.25, 0.6), 0.8, 0.62, 0.52, k_(OAK, 1.12), lite)
    sack(s, 1.35, -0.2, 0, 1.0, lite=lite, deg=20)
    sack(s, 0.8, -0.3, 0, 0.95, c(0xB89B6C), 120, (0xE8E4DA, 0xF4F0E8), lite)
    sack(s, 1.12, -0.72, 0, 0.92, c(0xD6C39A), 200, (0xC98A3C, 0xB87430), lite)
    sack(s, 1.25, 0.62, 0.52, 0.9, c(0xC2AA7C), 70, lite=lite, flat=True)
    coil(s, 0.15, -0.55, 0, 0.34, 3, lite, 0.05, deg=250)
    if not lite:
        bo.anchor(s, turned(12, -0.35, 0.02) @ tilt(-17), 1.0)
        # An open crate of oranges from over the sea.
        q = Soup()
        city.crate(q, 0.62, 0.46, 0.3, OAK)
        cd.heap(q, 0, 0, 0.18, 0.23, 0.15, 0.06, (0xE8862E, 0xF09A3C, 0xDE7424), 20, np.random.default_rng(3))
        s.merge(q, turned(-8, 0.3, 0.52, 1.08))
        pot_(s, turned(30, -1.5, -0.95))
    aged(s, lite, 7, 1.0)
    return s, None, None, None


# ---------------------------------------------------------------- all of it


def wanted(name):
    return not ONLY or name in ONLY


def pair(name, make_, *args):
    if not wanted(name):
        return
    for tag in ("", "-lite"):
        s, g, _, h = make_(bool(tag), *args)
        put(name + tag, s)
        for tail, q in (("-glass", g), ("-warm", h)):
            if q is not None and q.v:
                put(f"{name}{tag}{tail}", q)


def house(name, build, block):
    if wanted(name):
        build()
        city.lite(build)
        city.block(name, *block, across=name != "cd-harbour-c")


def make():
    pair("cd-lighthouse", light.make)
    if wanted("cd-lighthouse"):
        put("cd-lighthouse-block", light.block())
    pair("cd-pier", pier)
    pair("cd-pier-end", pier_end)
    pair("cd-quay", quay)
    pair("cd-quay-steps", quay, True)
    pair("cd-boat-a", bo.boat_a)
    pair("cd-boat-b", bo.boat_b)
    pair("cd-boat-sail", bo.boat_sail)
    house("cd-harbour-a", loft, (-4.1, 4.1, -4.6, 4.6, 3.5, 6.5, 4.9))
    house("cd-harbour-b", merchant, (-3.0, 3.0, -5.0, 5.0, 3.5, 9.3, 4.7))
    house("cd-harbour-c", cottage, (-4.2, 3.0, -2.9, 2.9, 0.6, 2.6, 4.2))
    pair("cd-fishstall", fishstall)
    pair("cd-nets", nets)
    pair("cd-crane", crane)
    pair("cd-cargo", cargo)


SHOTS = {
    "cd-lighthouse": [("sea", (-16, -52, 6), (0, 0, 16.5), 35, (900, 1000)), ("side", (-54, 0, 10), (0, 0, 16.5), 35, (900, 1000)), ("land", (22, 48, 6), (0, 0, 16.5), 35, (900, 1000)), ("head", (-13, -17, 31), (0, -2, 31.5), 40, (1000, 800)), ("foot", (-9, -13, 4), (0, 0, 10), 24, (900, 900)), ("door", (4.5, 17, 1.7), (0, 4, 5.5), 26, (900, 900)), ("far", (-150, -470, 8), (0, 0, 16), 50, (1100, 800))],
    "cd-pier": [("eye", (-9, -8, 0.6), (0, 0, -1.0), 30, (1100, 800)), ("top", (1.5, -8.5, 1.9), (-0.4, 1, 0), 26, (1100, 800))],
    "cd-pier-end": [("eye", (-9, -13, 1.2), (0, -1, 0.6), 30, (1100, 800))],
    "cd-quay": [("eye", (-5, -9, 0.2), (0, 0, -0.8), 28, (1100, 800))],
    "cd-quay-steps": [("eye", (6, -9, 0.8), (0, 0, -0.9), 28, (1100, 800))],
    "cd-boat-a": [("eye", (-4.8, -4.6, 2.2), (0, 0, 0.7), 32, (1100, 800))],
    "cd-boat-b": [("eye", (-6.5, -7, 3.0), (0, 0, 1.6), 30, (1100, 800)), ("in", (2.6, 5.0, 2.6), (0, -0.5, 0.4), 28, (1100, 800))],
    "cd-boat-sail": [("eye", (-8, -12, 1.8), (0, 0, 3.4), 32, (1100, 800))],
    "cd-harbour-a": [("eye", (-7, -17, 1.8), (0, 0, 5.0), 28, (1100, 800)), ("near", (-2.5, -10.5, 1.7), (-0.4, 0, 2.4), 28, (1100, 800))],
    "cd-harbour-b": [("eye", (-7, -17, 1.8), (0, 0, 6.4), 24, (1100, 800)), ("near", (-2.5, -11, 1.7), (0, 0, 4.0), 30, (1100, 800))],
    "cd-harbour-c": [("eye", (-8, -14, 1.8), (-0.8, 0, 2.6), 28, (1100, 800))],
    "cd-fishstall": [("eye", (-1.6, -5.0, 1.75), (0, 0, 1.3), 27, (1100, 800)), ("near", (0.3, -2.5, 1.75), (0.1, 0, 0.95), 24, (1100, 800))],
    "cd-nets": [("eye", (-2.5, -6, 1.7), (0, 0, 1.0), 30, (1100, 800))],
    "cd-crane": [("eye", (-11, -9, 1.8), (0, -1.5, 4.2), 28, (1100, 800))],
    "cd-cargo": [("eye", (-1.2, -4.0, 1.7), (0, 0, 0.55), 32, (1100, 800))],
}


def preview(stem):
    import caldrath_harbour_look as look

    cam = look.stage()
    look.water((0.02, 0.16, 0.2, 1), 0)
    look.water((0.34, 0.31, 0.25, 1), 0, "ground")
    sea = {"cd-lighthouse": -4.0, "cd-pier": SEA, "cd-pier-end": SEA, "cd-quay": SEA, "cd-quay-steps": SEA, "cd-boat-a": 0.0, "cd-boat-b": 0.0, "cd-boat-sail": 0.0}
    only = [t for t in os.environ.get("LOOK", "").split(",") if t]
    for name, shots in SHOTS.items():
        for what, eye, to, lens, size in shots if wanted(name) else ():
            if only and what not in only:
                continue
            for tag in ("", "-lite", "-block") if what == shots[0][0] and not os.environ.get("NEAR") else ("",):
                if bpy.data.objects.get(name + tag):
                    lv = sea.get(name)
                    look.shot(cam, f"{stem}-{name[3:]}{tag}-{what}.jpg", eye, to, lens, size, [name + tag], 0.0 if lv is None else None, lv)


def main():
    kit.fresh(kit.Mood())
    make()
    if not ONLY:
        bpy.ops.object.select_all(action="SELECT")
        bpy.ops.export_scene.gltf(filepath=ARGS[0], export_format="GLB", use_selection=True, export_yup=True, export_normals=True, export_texcoords=False, export_materials="NONE", export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_animations=False, export_extras=True, export_lights=False)
    for o in bpy.data.objects:
        if o.type == "MESH" and not o.name.split("-")[-1] in ("lite", "glass", "warm", "bloom", "block"):
            b = np.array(o.bound_box)
            print("  size", o.name, np.round(b.min(0), 1).tolist(), np.round(b.max(0), 1).tolist())
    print("harbour", hb.total, "triangles")
    if len(ARGS) > 1:
        preview(ARGS[1])


if __name__ == "__main__":
    main()
