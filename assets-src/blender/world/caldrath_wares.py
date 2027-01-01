"""What Borin sells (#291): blades, polearms, shields and harnesses, each a piece of its own.

Weapons point up (+z), their flat to -y, the guard at 0. Shields hang on a wall that faces -y, their middle at 0. Harnesses stand on
their feet and look to -y. `caldrath_rooms.py` sets them into the shop; by itself, for looking at them:
blender -b -P caldrath_wares.py -- <sheet.png>
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np

import caldrath as cd
import caldrath_castle as castle
from build import shade
from caldrath_shops import GILT, IVORY, at, c, disc, extrude, raw_box, raw_spin, raw_stick, tube
from kit import Soup, srgb

quad = cd.hb.quad
GZ = 3 / 255
WOODS = [(*srgb(h), GZ) for h in (0x4B2E1E, 0x6B4429, 0x94633A)]
BRIGHT, PLAIN, DARK, BLACK = (0xD6DDE5, 0xB2BBC7, 0x6A7280, 0x2B2D34)
GOLD, BRONZE, WHITE = 0xE0B252, 0xA9733C, 0xF1EADB
CRIMSON, AZURE, GREY = 0x9C2F3C, 0x2F4A86, 0x6E7480
LEATHER = (0x5B2A2A, 0x2C3A63, 0x3C4A2C, 0x2A2320, 0x6B4429)


def lit(h, k=1.0):
    return (*shade(srgb(h), k), 0.0)


def loft(s, rows, col, ends=True):
    """A skin over rings of as many points each; its colour may change from ring to ring."""
    v = np.array([p for ring in rows for p in ring], float)
    n, m = len(rows[0]), len(rows)
    mid = np.repeat(np.array([np.mean(ring, 0) for ring in rows]), n, 0)
    f = [[i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j] for i in range(m - 1) for j in range(n)]
    nn = np.zeros_like(v)
    for a, b, d, e in f:
        k = np.cross(v[d] - v[a], v[e] - v[b])
        k = k if k @ ((v[a] + v[d]) / 2 - (mid[a] + mid[d]) / 2) >= 0 else -k
        for i in (a, b, d, e):
            nn[i] += k
    nn /= np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-9)
    cols = np.array([col] * len(v) if np.ndim(col) == 1 else [x for x in col for _ in range(n)], float)
    s.add(v, f, cols, n=nn)
    if ends:
        for ring, k, cc in ((rows[0], 1, cols[0]), (rows[-1], -2, cols[-1])):
            away = np.mean(ring, 0) - np.mean(rows[1 if k == 1 else k], 0)
            s.add(np.array(ring, float), [[0, i, i + 1] for i in range(1, n - 1)], tuple(cc), n=np.tile(away / max(1e-9, np.linalg.norm(away)), (n, 1)))


def bent(pts, radii, n=4):
    """The same line without its corners."""
    p = np.array([(*a, b) for a, b in zip(pts, radii)], float)
    p = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    out = [0.5 * (2 * b + (d - a) * t + (2 * a - 5 * b + 4 * d - e) * t * t + (3 * b - a - 3 * d + e) * t ** 3) for a, b, d, e in zip(p, p[1:], p[2:], p[3:]) for t in np.arange(n) / n]
    out.append(p[-2])
    return [tuple(x[:3]) for x in out], [max(0.002, x[3]) for x in out]


def spike(q, base, lean, tall, r, col, bend=0.5, n=4):
    """A claw: up from `base`, bending over toward `lean` (x, y)."""
    l = np.array([*lean, 0.0])
    t = np.linspace(0, 1, n + 2)
    tube(q, [np.array(base, float) + np.array([0, 0, tall]) * math.sin(u * 1.35) / math.sin(1.35) + l * abs(tall) * bend * u * u for u in t], [max(0.002, max(r, 0.012) * (1 - u) ** 0.8) for u in t], 6, col)


# ---------------------------------------------------------------- blades


def steel(q, rows, col=BRIGHT, thick=0.012, fuller=0.0, edge=0.3, one=False):
    """A blade through rows of (z, half width, x of its middle): bevels to both edges (or `one`), a dark groove as wide as `fuller` of it."""
    rows = [(*r, 0.0) if len(r) == 2 else r for r in rows]
    for sg in (-1, 1):
        for (z0, w0, x0), (z1, w1, x1) in zip(rows, rows[1:]):
            t0, t1 = thick * min(1, w0 / 0.02), thick * min(1, w1 / 0.02)
            cuts = [(-1, 0), (-1 + edge * 2, 1), (-fuller, 1), (fuller, 1), (1 - edge * 2, 1), (1, 0)] if not one else [(-1, 0), (-0.25, 1), (-0.1, 1), (0.55, 1), (0.9, 1), (1, 0.8)]
            for i, ((a, ta), (b, tb)) in enumerate(zip(cuts, cuts[1:])):
                if b - a < 1e-4:
                    continue
                k = (1.16, 1.0, 0.5 if fuller and not one else 0.97, 0.94, 0.8)[i]
                n = np.array([(tb - ta) * -1.1, sg * 1.0, 0.0])
                quad(q, (x0 + a * w0, sg * t0 * ta, z0), (x0 + b * w0, sg * t0 * tb, z0), (x1 + b * w1, sg * t1 * tb, z1), (x1 + a * w1, sg * t1 * ta, z1), lit(col, k), n / np.linalg.norm(n))


def grip(q, z0, z1, col, r=0.017, wire=GOLD):
    """Leather round the tang, drawn in by a cord that winds up it."""
    n = 9
    prof = []
    for i in range(n):
        u = i / (n - 1)
        prof.append((r * (0.86 + 0.2 * math.sin(math.pi * u)) * (1.0 if i % 2 else 0.9), z0 + (z1 - z0) * u))
    raw_spin(q, prof, 8, lit(col))
    if wire:
        turns = max(3, int((z1 - z0) / 0.045))
        tube(q, [(math.cos(t) * r * 1.02, math.sin(t) * r * 1.02, z0 + (z1 - z0) * (0.06 + 0.88 * t / (turns * math.tau))) for t in np.linspace(0, turns * math.tau, turns * 7)], 0.0024, 3, lit(wire))


def pommel(q, z, kind=0, col=GOLD, gem=None):
    if kind == 0:
        raw_spin(q, [(0.012, z + 0.012), (0.026, z), (0.03, z - 0.018), (0.022, z - 0.036), (0.008, z - 0.044), (0.001, z - 0.052)], 9, lit(col))
    elif kind == 1:
        e = Soup()
        extrude(e, disc(0.034, 14), np.eye(4), 0.022, lit(col))
        extrude(e, disc(0.022, 12), np.eye(4), 0.03, lit(gem or CRIMSON))
        q.merge(e, at(0, 0, z - 0.03))
    else:
        # A claw round a stone.
        raw_spin(q, [(0.001, z - 0.002), (0.021, z - 0.022), (0.001, z - 0.046)], 8, lit(gem or 0x6FB6D8))
        for i in range(4):
            a = i * math.tau / 4 + 0.4
            tube(q, [(math.cos(a) * 0.011, math.sin(a) * 0.011, z + 0.008), (math.cos(a) * 0.027, math.sin(a) * 0.027, z - 0.02), (math.cos(a) * 0.013, math.sin(a) * 0.013, z - 0.05)], [0.007, 0.006, 0.002], 4, lit(col))


def wing(q, sg, long, tall, col, feathers=4, z=0.0):
    """A dragon's wing as one half of a guard: an arm that reaches out, fingers hanging from it, skin between them."""
    arm = [(sg * long * u, 0, z + tall * (0.9 * u ** 1.6)) for u in np.linspace(0, 1, 6)]
    tube(q, arm, [0.014, 0.013, 0.012, 0.01, 0.008, 0.003], 6, lit(col))
    out = [(sg * 0.01, z - 0.012)]
    for i in range(feathers):
        u = 0.28 + 0.72 * i / (feathers - 1)
        x, zz = sg * long * u, z + tall * 0.9 * u ** 1.6
        tip = (x + sg * 0.02, zz - 0.05 - 0.035 * (1 - u))
        tube(q, [(x, 0, zz), (x + sg * 0.014, 0, zz - 0.03), (tip[0], 0, tip[1])], [0.006, 0.005, 0.0015], 4, lit(col))
        out += [((out[-1][0] + tip[0]) / 2, max(out[-1][1], tip[1]) + 0.012), tip]
    out += [(p[0], p[2]) for p in reversed(arm)]
    extrude(q, out, np.eye(4), 0.006, lit(col, 0.72))


def oath(q):
    """The knight's longsword: a dragon's wings for a guard."""
    steel(q, [(0.02, 0.027), (0.5, 0.024), (0.84, 0.02), (0.94, 0.012), (0.99, 0.001)], BRIGHT, 0.011, 0.2)
    for sg in (-1, 1):
        wing(q, sg, 0.15, 0.045, GOLD)
    raw_box(q, -0.03, 0.03, -0.02, 0.02, -0.014, 0.03, lit(GOLD), 0.006)
    castle.crest(q, np.eye(4), 0, -0.023, 0.008, 0.05, lit(WHITE))
    grip(q, -0.2, -0.014, LEATHER[0])
    pommel(q, -0.2, 2, GOLD, 0xC4384A)


def greatsword(q):
    """Two hands long: a blunt stretch under the lugs for the second grip."""
    steel(q, [(0.02, 0.022), (0.22, 0.022)], DARK, 0.013, 0.0)
    for sg in (-1, 1):
        extrude(q, [(sg * 0.015, 0.2), (sg * 0.075, 0.27), (sg * 0.03, 0.262), (sg * 0.02, 0.3)], np.eye(4), 0.014, lit(PLAIN))
        tube(q, [(0, 0, 0), (sg * 0.1, 0, 0.004), (sg * 0.18, 0, 0.03), (sg * 0.2, 0, 0.012), (sg * 0.185, 0, 0.0)], [0.016, 0.013, 0.011, 0.008, 0.003], 7, lit(DARK))
        tube(q, [(sg * math.cos(t) * 0.05, -0.012 - math.sin(t) * 0.04, 0) for t in np.linspace(0, math.pi / 2, 5)], 0.006, 5, lit(DARK))
    steel(q, [(0.22, 0.033), (0.8, 0.028), (1.24, 0.022), (1.36, 0.012), (1.42, 0.001)], PLAIN, 0.013, 0.24)
    grip(q, -0.38, -0.01, LEATHER[3], 0.018, BRONZE)
    raw_spin(q, [(0.02, -0.2), (0.024, -0.19), (0.02, -0.18)], 8, lit(BRONZE))
    pommel(q, -0.38, 0, DARK)


def sabre(q):
    bow = lambda z: 0.10 * (z / 0.92) ** 2
    steel(q, [(z, w, bow(z)) for z, w in ((0.015, 0.018), (0.3, 0.018), (0.6, 0.02), (0.76, 0.022), (0.86, 0.015), (0.93, 0.001))], BRIGHT, 0.009, one=True)
    tube(q, [(0.05, 0, 0.005), (0.07, 0, -0.03), (0.062, 0, -0.1), (0.02, 0, -0.155)], [0.005, 0.009, 0.009, 0.005], 6, lit(GOLD))
    tube(q, [(0.06, 0, 0.004), (0, 0, 0), (-0.06, 0, -0.006), (-0.075, 0, 0.008)], [0.006, 0.013, 0.009, 0.005], 6, lit(GOLD))
    grip(q, -0.14, -0.005, LEATHER[1], 0.015)
    spike(q, (0.0, 0, -0.14), (1, 0), -0.05, 0.015, lit(GOLD), 0.5, 3)


def eastern(q):
    """The eastern sword, as the Blade school wears it: one edge, a wave along it, a round guard."""
    bow = lambda z: -0.055 * (z / 0.78) ** 2
    rows = [(z, w, bow(z)) for z, w in ((0.012, 0.0165), (0.2, 0.016), (0.4, 0.0155), (0.6, 0.015), (0.72, 0.014), (0.78, 0.002))]
    steel(q, rows, BRIGHT, 0.007, one=True)
    for sg in (-1, 1):
        for i in range(22):
            z = 0.03 + i * 0.031
            w = 0.0045 + 0.003 * math.sin(i * 1.9)
            x = bow(z) - 0.0155
            quad(q, (x, sg * 0.0024, z), (x + w, sg * 0.0068, z), (x + w, sg * 0.0068, z + 0.031), (x, sg * 0.0024, z + 0.031), lit(0xF6F8FA), (-0.3, sg * 0.95, 0))
    raw_spin(q, [(0.001, -0.004), (0.04, -0.004), (0.043, 0.0), (0.04, 0.005), (0.001, 0.005)], 14, lit(BLACK))
    raw_spin(q, [(0.018, 0.004), (0.02, 0.018), (0.015, 0.03)], 8, lit(GOLD))
    raw_spin(q, [(0.015, -0.24), (0.0165, -0.12), (0.0155, -0.005)], 8, lit(WHITE))
    for sg in (-1, 1):
        tube(q, [(math.cos(t) * 0.0175, math.sin(t) * 0.0175, -0.235 + 0.228 * (t - (0 if sg > 0 else math.pi)) / (5 * math.tau) * 1.0) if sg > 0 else (math.cos(-t) * 0.0175, math.sin(-t) * 0.0175, -0.235 + 0.228 * (t - math.pi) / (5 * math.tau)) for t in np.linspace(0 if sg > 0 else math.pi, 5 * math.tau + (0 if sg > 0 else math.pi), 40)], 0.0034, 3, lit(0x2C3A63))
    raw_spin(q, [(0.017, -0.238), (0.018, -0.25), (0.001, -0.256)], 8, lit(GOLD))


def flame(q):
    """The waved blade, the hardest of all to forge: his showpiece."""
    rows = []
    for i in range(27):
        u = i / 26
        w = 0.03 * (1 - 0.42 * u) * (1 if u < 0.94 else (1 - u) / 0.06 + 0.02)
        rows.append((0.03 + 1.05 * u, w, 0.011 * math.sin(u * math.pi * 7) * min(1, u * 6)))
    steel(q, rows, BRIGHT, 0.011, 0.14)
    for sg in (-1, 1):
        tube(q, [(0, 0, 0.0), (sg * 0.06, 0, 0.02), (sg * 0.12, 0, -0.004), (sg * 0.155, 0, 0.03)], [0.016, 0.012, 0.01, 0.002], 7, lit(GOLD))
    extrude(q, disc(0.026, 12), at(0, 0, 0.005), 0.046, lit(0xC4384A))
    grip(q, -0.24, -0.012, LEATHER[0])
    pommel(q, -0.24, 1, GOLD, 0xC4384A)


def dagger(q, kind=0):
    if kind == 0:
        steel(q, [(0.01, 0.018), (0.16, 0.013), (0.29, 0.001)], BRIGHT, 0.009, 0.0, 0.5)
        tube(q, [(-0.06, 0, 0.018), (0, 0, 0), (0.06, 0, 0.018)], [0.003, 0.011, 0.003], 6, lit(GOLD))
    else:
        steel(q, [(0.01, 0.02, 0.0), (0.12, 0.022, 0.006), (0.2, 0.014, 0.02), (0.27, 0.001, 0.04)], PLAIN, 0.008, one=True)
        raw_box(q, -0.035, 0.035, -0.012, 0.012, -0.008, 0.01, lit(BRONZE), 0)
    grip(q, -0.11, -0.005, LEATHER[3 if kind else 1], 0.013)
    pommel(q, -0.11, 0, BRONZE if kind else GOLD)


# ---------------------------------------------------------------- on poles


def pole(q, z0, z1, r=0.016, col=1):
    raw_spin(q, [(r * 0.94, z0), (r, (z0 + z1) / 2), (r * 0.9, z1)], 8, WOODS[col])
    raw_spin(q, [(0.001, z0 - 0.07), (r * 1.15, z0), (r * 1.1, z0 + 0.06)], 8, lit(DARK))


def bit(q, pts, rim, col=PLAIN, t=0.022):
    """An axe's cheek: `pts` its outline from the eye to the edge and back, `rim` how many of them are the edge, ground bright."""
    extrude(q, pts, np.eye(4), t, lit(col, 0.9))
    e = pts[rim[0]:rim[1]]
    for sg in (-1, 1):
        for a, b in zip(e, e[1:]):
            cx = 0.84
            quad(q, (a[0], 0, a[1]), (b[0], 0, b[1]), (b[0] * cx, sg * (t / 2 + 0.001), b[1] * 0.93 + 0.0), (a[0] * cx, sg * (t / 2 + 0.001), a[1] * 0.93), lit(0xE6ECF2), (0.25, sg, 0))


def edge(r, x, a0, a1, n=9, squash=1.0):
    return [(x + math.cos(a) * r, math.sin(a) * r * squash) for a in np.linspace(a0, a1, n)]


def axe(q):
    """The great axe: two beards, and between them a dragon's head that bites the haft."""
    pole(q, -1.0, 0.16, 0.018, 0)
    for z in (-0.72, -0.5):
        grip(q, z, z + 0.16, LEATHER[0], 0.021, BRONZE)
    for sg in (-1, 1):
        arc_ = edge(0.2, 0.06, -1.05, 1.05)
        pts = [(0.014, 0.05), (0.014, -0.05), (0.07, -0.05), *arc_, (0.07, 0.06)]
        b = Soup()
        bit(b, pts, (3, 12), PLAIN)
        for k in (0.35, 0.0, -0.35):
            quad(b, (0.07, -0.0125, k * 0.16 - 0.006), (0.19, -0.0125, k * 0.34 - 0.003), (0.19, -0.0125, k * 0.34 + 0.003), (0.07, -0.0125, k * 0.16 + 0.006), lit(GOLD), (0, -1, 0))
        q.merge(b, np.diag([sg, 1, 1, 1.0]))
    raw_spin(q, [(0.03, -0.1), (0.036, -0.06), (0.036, 0.06), (0.03, 0.1)], 8, lit(DARK))
    steel(q, [(0.14, 0.02), (0.22, 0.016), (0.36, 0.001)], BRIGHT, 0.014, 0, 0.5)
    for z in (-0.1, 0.1):
        raw_spin(q, [(0.03, z - 0.01), (0.039, z), (0.03, z + 0.01)], 8, lit(GOLD))


def halberd(q):
    pole(q, -1.55, 0.1)
    b = Soup()
    bit(b, [(0.012, 0.09), (0.012, -0.09), (0.09, -0.07), (0.2, -0.17), (0.235, -0.08), (0.24, 0.02), (0.22, 0.12), (0.19, 0.17), (0.09, 0.07)], (3, 8), PLAIN, 0.018)
    q.merge(b)
    steel(q, [(0.08, 0.017), (0.2, 0.022), (0.5, 0.001)], BRIGHT, 0.014, 0, 0.5)
    extrude(q, [(-0.012, 0.07), (-0.1, 0.035), (-0.2, -0.05), (-0.1, -0.005), (-0.012, -0.06)], np.eye(4), 0.018, lit(PLAIN))
    raw_spin(q, [(0.024, -0.13), (0.028, 0), (0.022, 0.11)], 8, lit(DARK))
    for sg in (-1, 1):
        raw_box(q, sg * 0.016 - 0.004, sg * 0.016 + 0.004, -0.004, 0.004, -0.46, -0.1, lit(DARK), 0)
    raw_spin(q, [(0.022, -0.2), (0.05, -0.27), (0.03, -0.33), (0.018, -0.2)], 9, lit(AZURE))


def wingspear(q):
    """The Dragonheart guard's spear: wings below its leaf."""
    pole(q, -1.5, 0.02, 0.016, 2)
    steel(q, [(0.08, 0.012), (0.17, 0.034), (0.28, 0.029), (0.44, 0.001)], BRIGHT, 0.014, 0.0, 0.5)
    raw_spin(q, [(0.022, -0.12), (0.019, 0.02), (0.012, 0.1)], 8, lit(GOLD))
    for sg in (-1, 1):
        wing(q, sg, 0.12, 0.08, GOLD, 3)
    for k in (-0.18, -0.24):
        raw_spin(q, [(0.018, k - 0.015), (0.027, k), (0.018, k + 0.015)], 8, lit(CRIMSON))


def mace(q):
    pole(q, -0.55, 0.0, 0.014, 0)
    grip(q, -0.55, -0.36, LEATHER[2], 0.018, BRONZE)
    raw_spin(q, [(0.02, -0.05), (0.03, 0.02), (0.03, 0.1), (0.014, 0.15), (0.001, 0.2)], 9, lit(DARK))
    for i in range(7):
        f = Soup()
        extrude(f, [(0.022, -0.02), (0.062, 0.012), (0.078, 0.052), (0.058, 0.09), (0.022, 0.12)], np.eye(4), 0.008, lit(PLAIN))
        q.merge(f, at(deg=i * 360 / 7 + 12))
    raw_spin(q, [(0.022, -0.04), (0.031, -0.028), (0.022, -0.016)], 9, lit(GOLD))


# ---------------------------------------------------------------- shields


def bulge(q, outline, col, high, rings=4, y=-0.02, hub=(0, 0)):
    """A shield's face that swells toward whoever stands before it."""
    p = np.array(outline, float)
    hub = np.array(hub, float)
    n = len(p)
    v, nn = [], []
    for k in range(rings + 1):
        u = k / rings
        for a in p:
            e = hub + (a - hub) * u
            v.append((e[0], y - high * (1 - u * u), e[1]))
            d = (a - hub) * u * 2 * high / max(1e-6, (a - hub) @ (a - hub))
            w = np.array([d[0], -1.0, d[1]])
            nn.append(w / np.linalg.norm(w))
    f = [[k * n + j, k * n + (j + 1) % n, (k + 1) * n + (j + 1) % n, (k + 1) * n + j] for k in range(rings) for j in range(n)]
    q.add(np.array(v), f, col, n=np.array(nn))


def rim(q, outline, col, r=0.018, y=-0.02):
    tube(q, [(x, y, z) for x, z in (*outline, outline[0])], r, 6, lit(col))


def smooth(pts, n=5):
    """A closed line through the points, rounded."""
    p = np.array(pts, float)
    out = []
    for i in range(len(p)):
        a, b, d, e = p[i - 1], p[i], p[(i + 1) % len(p)], p[(i + 2) % len(p)]
        for t in np.arange(n) / n:
            out.append(0.5 * (2 * b + (d - a) * t + (2 * a - 5 * b + 4 * d - e) * t * t + (3 * b - a - 3 * d + e) * t ** 3))
    return [tuple(x) for x in out]


def kite(q, field=CRIMSON, trim=GOLD, half=None):
    o = smooth([(-0.3, 0.42), (0, 0.47), (0.3, 0.42), (0.31, 0.12), (0.17, -0.3), (0, -0.56), (-0.17, -0.3), (-0.31, 0.12)])
    extrude(q, o, at(0, -0.006), 0.012, WOODS[0])
    bulge(q, o, lit(field), 0.075)
    if half is not None:
        bulge(q, [(min(0.0, x), z) for x, z in o], lit(half), 0.078)
    rim(q, o, trim)
    castle.crest(q, np.eye(4), 0, -0.108, 0.04, 0.5, lit(WHITE))
    for x, z in o[::4]:
        raw_spin(q, [(0.001, -0.012), (0.011, 0), (0.001, 0.012)], 6, lit(trim, 1.1), (x * 0.9, -0.044, z * 0.9))


def round_shield(q):
    o = disc(0.36, 28)
    extrude(q, o, at(0, -0.006), 0.012, WOODS[0])
    bulge(q, o, lit(PLAIN), 0.07, 5)
    rim(q, o, BRONZE, 0.02)
    # Scales in rings, as the country counts its knights.
    for k, (r, m) in enumerate(((0.285, 20), (0.21, 15), (0.14, 10))):
        y = -0.024 - 0.07 * (1 - (r / 0.36) ** 2)
        for i in range(m):
            a = (i + 0.5 * (k % 2)) * math.tau / m
            w = math.pi * r / m * 1.02
            e = Soup()
            extrude(e, [(-w, 0.035), (w, 0.035), (w * 0.95, -0.01), (0, -0.05), (-w * 0.95, -0.01)], np.eye(4), 0.005, lit((BRIGHT, PLAIN)[i % 2], (0.9, 1.0, 1.08)[k]), back=False)
            t = a + math.pi / 2
            m4 = np.eye(4)
            m4[:3, :3] = [[math.cos(t), 0, -math.sin(t)], [0, 1, 0], [math.sin(t), 0, math.cos(t)]]
            m4[:3, 3] = (math.cos(a) * r, y - 0.004 * k, math.sin(a) * r)
            q.merge(e, m4)
    b = Soup()
    raw_spin(b, [(0.1, 0), (0.098, 0.02), (0.07, 0.055), (0.03, 0.075), (0.001, 0.13)], 14, lit(GOLD))
    q.merge(b, np.array([[1, 0, 0, 0], [0, 0, -1, -0.085], [0, 1, 0, 0], [0, 0, 0, 1.0]]))


def tower(q):
    o = smooth([(-0.3, 0.5), (0, 0.58), (0.3, 0.5), (0.32, 0.0), (0.28, -0.48), (0, -0.56), (-0.28, -0.48), (-0.32, 0.0)])
    extrude(q, o, at(0, -0.006), 0.012, WOODS[0])
    bulge(q, o, lit(AZURE), 0.085)
    rim(q, o, BRIGHT, 0.02)
    for sg in (-1, 1):
        extrude(q, [(sg * 0.02, 0.5), (sg * 0.055, 0.5), (sg * 0.055, -0.5), (sg * 0.02, -0.5)], at(0, -0.108), 0.006, lit(PLAIN), back=False)
    castle.crest(q, np.eye(4), 0, -0.122, 0.06, 0.44, lit(GOLD))


# ---------------------------------------------------------------- harnesses


def oval(w, d, z, n=18, ridge=0.0, y=0.0):
    """A ring round the body; `ridge` draws its front out into an edge."""
    out = []
    for i in range(n):
        a = i * math.tau / n
        x, yy = math.sin(a) * w, -math.cos(a) * d
        out.append((x, y + yy - ridge * max(0, math.cos(a)) ** 6, z))
    return out


def shell(q, at_, r, tall, col, trim, lean=0.0, sg=1, flat=0.95):
    """One lame of a pauldron: a cap of steel over the shoulder with a keel, its rim rolled."""
    e = Soup()
    n = 14
    rows = []
    for k, h in ((1.0, 0.0), (1.02, 0.22), (0.9, 0.55), (0.62, 0.85), (0.2, 1.0)):
        rows.append([(math.cos(a) * r * k * (1.12 if abs(math.sin(a)) < 0.2 and math.cos(a) * sg > 0 else 1.0), math.sin(a) * r * k, tall * h) for a in np.arange(n) * math.tau / n])
    loft(e, rows, [tuple(np.array(col) * f) for f in (0.72, 0.95, 1.06, 1.14, 1.18)])
    ring = [(p[0] * 1.015, p[1] * 1.015, 0.002) for p in rows[0]]
    tube(e, [*ring, ring[0]], 0.0055, 5, lit(trim))
    a = math.radians(lean) * sg
    m = np.eye(4)
    m[:3, :3] = np.array([[math.cos(a), 0, math.sin(a)], [0, flat, 0], [-math.sin(a), 0, math.cos(a)]])
    m[:3, 3] = at_
    q.merge(e, m)


class Skin:
    """A body of steel, ring over ring (height, half width, half depth, keel), that knows where its face is: what lies on it lies on it."""

    def __init__(self, rows, n=20, x=0.0):
        self.rows, self.n, self.x = np.array(rows, float), n, x

    def at(self, a, z, out=0.0):
        """At an angle from the front (radians, + to its left), `out` metres off the steel."""
        r = self.rows
        w, d, k = (np.interp(z, r[:, 0], r[:, i]) for i in (1, 2, 3))
        return (self.x + math.sin(a) * (w + out), -math.cos(a) * (d + out) - k * max(0, math.cos(a)) ** 6, z)

    def lay(self, q, cols):
        loft(q, [[self.at(i * math.tau / self.n, z) for i in range(self.n)] for z in self.rows[:, 0]], cols)

    def seam(self, q, pts, col, r=0.004, out=0.002):
        tube(q, [self.at(a, z, out) for a, z in pts], r, 5, lit(col))

    def patch(self, q, pts, col, out=0.002, k=8):
        """A strip on it between two lines of (angle, height)."""
        lo, hi = pts
        for i in range(k):
            u0, u1 = i / k, (i + 1) / k
            f = lambda line, u: (np.interp(u, np.linspace(0, 1, len(line)), [p[0] for p in line]), np.interp(u, np.linspace(0, 1, len(line)), [p[1] for p in line]))
            a = f(lo, (u0 + u1) / 2)[0]
            quad(q, self.at(*f(lo, u0), out), self.at(*f(lo, u1), out), self.at(*f(hi, u1), out), self.at(*f(hi, u0), out), lit(col) if np.isscalar(col) else col, (math.sin(a), -math.cos(a), 0.05))


def helm(q, kind, col, trim):
    """0 a knight's visored helm, 1 with a plume in his colours, 2 the dragon's head of the white harness."""
    skull = Skin([(0, 0.07, 0.085, 0), (0.035, 0.082, 0.1, 0.008), (0.09, 0.094, 0.112, 0.034), (0.15, 0.1, 0.118, 0.03), (0.2, 0.097, 0.114, 0.012), (0.24, 0.078, 0.094, 0.002), (0.264, 0.042, 0.052, 0), (0.272, 0.004, 0.006, 0)], 20)
    skull.lay(q, [lit(col, k) for k in (0.55, 0.72, 0.9, 0.98, 1.06, 1.14, 1.18, 1.2)])
    black = lit(0x0E0F13)
    # The visor: its own plate over the face, a slit, breaths; it turns on two rivets.
    skull.patch(q, ([(-1.25, 0.045), (0, 0.03), (1.25, 0.045)], [(-1.45, 0.178), (0, 0.168), (1.45, 0.178)]), lit(col, 1.05), 0.009, 20)
    skull.patch(q, ([(-0.95, 0.137), (0, 0.128), (0.95, 0.137)], [(-0.98, 0.153), (0, 0.143), (0.98, 0.153)]), black, 0.0115, 10)
    skull.seam(q, [(a, 0.18 - 0.01 * math.cos(a)) for a in np.linspace(-1.5, 1.5, 13)], trim, 0.0045, 0.01)
    skull.seam(q, [(a, 0.045 - 0.014 * math.cos(a)) for a in np.linspace(-1.25, 1.25, 11)], trim, 0.0035, 0.01)
    for sg in (-1, 1):
        for i in range(5):
            a = sg * (0.2 + 0.14 * i)
            skull.patch(q, ([(a - 0.028, 0.068), (a + 0.028, 0.068)], [(a - 0.028, 0.108 - 0.004 * i), (a + 0.028, 0.108 - 0.004 * i)]), black, 0.0115, 1)
        raw_spin(q, [(0.001, -0.011), (0.014, 0), (0.001, 0.011)], 8, lit(trim), (sg * 0.106, 0.0, 0.162))
    tube(q, [(0, *np.array(skull.at(0 if y < 0 else math.pi, z, 0.003))[1:]) for y, z in ((-1, 0.185), (-1, 0.215), (-1, 0.245), (-1, 0.268), (1, 0.262), (1, 0.235), (1, 0.18), (1, 0.1), (1, 0.03))], [0.004, 0.008, 0.01, 0.011, 0.011, 0.01, 0.008, 0.006, 0.003], 6, lit(trim))
    # The neck's guard, two lames that flare.
    for k in range(2):
        loft(q, [oval(0.078 + 0.012 * k, 0.094 + 0.014 * k, 0.012 - 0.026 * k, 16, 0.006), oval(0.092 + 0.014 * k, 0.11 + 0.016 * k, -0.018 - 0.026 * k, 16, 0.008)], [lit(col, 0.95), lit(col, 0.7)], False)
    if kind == 1:
        rnd = np.random.default_rng(3)
        for i in range(26):
            y = -0.055 + 0.0062 * i
            x = rnd.uniform(-0.012, 0.012)
            tube(q, [(x, y, 0.262 - 0.2 * max(0, y) ** 1.0), (x * 2.2, y + 0.025, 0.36 - 0.1 * max(0, y)), (x * 3.0, y + 0.11, 0.37 - 0.5 * max(0, y)), (x * 2.5, y + 0.17, 0.27 - 0.9 * max(0, y))], [0.007, 0.016, 0.014, 0.002], 5, lit(AZURE, rnd.uniform(0.7, 1.25)))
    if kind == 2:
        for sg in (-1, 1):
            tube(q, *bent([(sg * 0.07, -0.01, 0.215), (sg * 0.11, 0.03, 0.265), (sg * 0.145, 0.1, 0.3), (sg * 0.155, 0.18, 0.325), (sg * 0.14, 0.25, 0.375), (sg * 0.12, 0.285, 0.43)], [0.024, 0.022, 0.019, 0.015, 0.009, 0.002]), 9, lit(0xCDB88E))
            tube(q, *bent([(sg * 0.09, 0.02, 0.15), (sg * 0.135, 0.07, 0.16), (sg * 0.15, 0.14, 0.185), (sg * 0.145, 0.19, 0.22)], [0.016, 0.014, 0.009, 0.002], 3), 8, lit(0xCDB88E, 0.9))
            # Brows that frown over the slit.
            tube(q, [skull.at(0.05 * sg, 0.166, 0.01), skull.at(0.4 * sg, 0.18, 0.018), skull.at(0.85 * sg, 0.2, 0.02), skull.at(1.2 * sg, 0.222, 0.014)], [0.005, 0.012, 0.012, 0.002], 6, lit(col, 1.08))
        for i, (y, z) in enumerate(((-0.07, 0.262), (-0.025, 0.274), (0.025, 0.272), (0.07, 0.25), (0.1, 0.21))):
            spike(q, (0, y, z), (0, 1), 0.05 - 0.004 * i, 0.011, lit(0xCDB88E), 0.9, 3)


def harness(s, x, y, z, deg=0.0, kind=0):
    """A whole suit on its stand: 0 grey plate, the first rank's and dignified for that; 1 blue, with a plume; 2 the white dragon, his masterpiece."""
    q = Soup()
    col, trim, cloth = ((0x8C95A4, 0xC9D0DA, 0x59606C), (0x8F9CB0, GOLD, AZURE), (0xD9CFBB, GOLD, CRIMSON))[kind]
    st = lambda k=1.0: lit(col, k)
    mail = lit(0x2C3038)
    raw_spin(q, [(0.34, 0), (0.34, 0.05), (0.31, 0.07), (0.3, 0.1), (0.001, 0.1)], 18, WOODS[0])
    raw_spin(q, [(0.312, 0.064), (0.32, 0.074), (0.306, 0.084)], 18, lit(trim))
    if kind in (0, 1):
        # #295: these suits are models of their own, set on their plinths by src/world/kingdom/armourStand.ts.
        s.merge(q, at(x, y, z, deg))
        return
    b = Soup()
    for sg in (-1, 1):
        # The shoe: lames that run to a point.
        cx = sg * 0.11
        toe = []
        for i in range(8):
            u = i / 7
            w, h = 0.047 * math.cos(u * 1.2) + 0.002, 0.082 * (1 - u) ** 0.8 + 0.022
            toe.append([(cx + sg * 0.02 * u + math.cos(t) * w, 0.045 - 0.235 * u, max(0.0, math.sin(t)) * h) for t in np.linspace(-0.15, math.pi + 0.15, 9)])
        loft(b, toe, [st(0.7 + 0.22 * (i % 2)) for i in range(8)])
        # Greave, with its calf behind and its keel before.
        leg = Skin([(0.05, 0.043, 0.05, 0.004), (0.1, 0.044, 0.052, 0.008), (0.2, 0.053, 0.063, 0.014), (0.29, 0.06, 0.07, 0.016), (0.37, 0.054, 0.062, 0.014), (0.42, 0.05, 0.056, 0.006)], 14, cx)
        leg.lay(b, [st(k) for k in (0.6, 0.78, 0.95, 1.02, 0.98, 0.7)])
        leg.seam(b, [(a, 0.066) for a in np.linspace(-2.6, 2.6, 13)], trim, 0.004)
        for a in (-1.5, 1.5):
            leg.seam(b, [(a, zz) for zz in np.linspace(0.07, 0.4, 6)], 0x3A3F4A, 0.0025, 0.0)
        loft(b, [[(p[0] + cx, p[1], p[2]) for p in oval(0.05, 0.054, zz, 12)] for zz in (0.4, 0.52)], mail, False)
        thigh = Skin([(0.5, 0.058, 0.064, 0.008), (0.56, 0.066, 0.074, 0.012), (0.68, 0.079, 0.088, 0.014), (0.8, 0.088, 0.094, 0.008)], 14, sg * 0.104)
        thigh.lay(b, [st(k) for k in (0.65, 0.9, 1.0, 0.72)])
        thigh.seam(b, [(a, 0.515 + 0.02 * math.cos(a)) for a in np.linspace(-2.2, 2.2, 11)], trim, 0.004)
        # The knee: a cop with a keel, a lame above and below, a wing outside.
        for k, zz in enumerate((0.505, 0.405)):
            loft(b, [[(p[0] + cx, p[1] - 0.006, p[2]) for p in oval(0.062, 0.068, zz + d, 14, 0.01)] for d in (-0.024, 0.024)], [st(0.7), st(0.98)], False)
        cop = Skin([(0.412, 0.05, 0.058, 0.01), (0.43, 0.064, 0.072, 0.022), (0.455, 0.069, 0.078, 0.032), (0.48, 0.064, 0.072, 0.022), (0.498, 0.05, 0.058, 0.01)], 14, cx)
        cop.lay(b, [st(k) for k in (0.75, 0.98, 1.12, 1.05, 0.9)])
        fan = Soup()
        extrude(fan, [(0.03, 0.0), (-0.01, 0.055), (-0.055, 0.05), (-0.035, 0.018), (-0.062, 0.0), (-0.035, -0.018), (-0.055, -0.05), (-0.01, -0.055)], np.eye(4), 0.008, lit(trim, 0.92))
        b.merge(fan, at(cx + sg * 0.072, 0.012, 0.455, 90 * sg))
    loft(b, [oval(0.17, 0.13, 0.76), oval(0.13, 0.1, 0.95)], mail, False)
    # The breast: wide above, drawn in at the waist, a keel down it; a second plate rises from the belt to a point.
    trunk = Skin([(0.965, 0.142, 0.112, 0.006), (1.0, 0.137, 0.11, 0.008), (1.08, 0.152, 0.124, 0.016), (1.18, 0.178, 0.142, 0.026), (1.27, 0.192, 0.146, 0.026), (1.35, 0.186, 0.132, 0.014), (1.405, 0.15, 0.108, 0.004), (1.43, 0.1, 0.088, 0)], 24)
    trunk.lay(b, [st(k) for k in (0.62, 0.78, 0.9, 1.0, 1.08, 1.1, 1.0, 0.8)])
    trunk.patch(b, ([(-1.15, 0.985), (1.15, 0.985)], [(-1.15, 1.05), (-0.5, 1.09), (0, 1.2), (0.5, 1.09), (1.15, 1.05)]), st(0.9), 0.009, 24)
    trunk.seam(b, [(-1.15, 1.05), (-0.8, 1.064), (-0.5, 1.09), (-0.25, 1.14), (0, 1.2), (0.25, 1.14), (0.5, 1.09), (0.8, 1.064), (1.15, 1.05)], trim, 0.0045, 0.01)
    for sg in (-1, 1):
        # Round the arm, and along the neck.
        trunk.seam(b, [(sg * a, zz) for a, zz in ((1.5, 1.1), (1.28, 1.17), (1.1, 1.25), (1.02, 1.33), (1.05, 1.39))], trim, 0.005, 0.003)
        trunk.seam(b, [(sg * 1.55, zz) for zz in np.linspace(0.98, 1.12, 4)], 0x3A3F4A, 0.003, 0.0)
    trunk.seam(b, [(a, 1.385 - 0.02 * math.cos(a)) for a in np.linspace(-0.95, 0.95, 11)], trim, 0.006, 0.004)
    # Lames over the hips, each over the next.
    for i in range(4):
        w = 0.144 + 0.015 * i
        zz = 0.95 - 0.036 * i
        loft(b, [oval(w + 0.016, w * 0.8 + 0.014, zz - 0.03, 22, 0.006), oval(w + 0.002, w * 0.8, zz + 0.016, 22, 0.006)], [st(0.72), st(1.04)], False)
        o = oval(w + 0.017, w * 0.8 + 0.015, zz - 0.03, 22, 0.006)
        tube(b, [*o, o[0]], 0.0036, 4, lit(trim, 0.92))
    # A tasset on each thigh, turned outward with it.
    for sg in (-1, 1):
        t = Soup()
        o = smooth([(-0.07, 0.09), (0.0, 0.1), (0.07, 0.09), (0.078, -0.01), (0.045, -0.1), (0.0, -0.145), (-0.045, -0.1), (-0.078, -0.01)], 3)
        bulge(t, o, st(0.98), 0.028, 3, 0)
        rim(t, o, trim, 0.005, 0)
        tube(t, [(0, -0.029 * (1 - (zz / 0.15) ** 2) - 0.001, zz) for zz in np.linspace(-0.13, 0.09, 7)], 0.0035, 4, lit(trim))
        b.merge(t, at(sg * 0.125, -0.158, 0.735, sg * 32))
    o = oval(0.15, 0.124, 0.985, 22)
    tube(b, [*o, o[0]], 0.013, 6, lit(0x2A2320))
    extrude(b, disc(0.03, 14), at(0, -0.14, 0.985), 0.02, lit(GOLD))
    extrude(b, disc(0.019, 12), at(0, -0.151, 0.985), 0.006, lit(0x2A2320), back=False)
    # The cloth of his rank, hanging free before the thighs.
    n = 10
    low = lambda px: 0.44 + 0.9 * abs(px)
    for i in range(n):
        x0, x1 = -0.06 + 0.12 * i / n, -0.06 + 0.12 * (i + 1) / n
        y0, y1 = (-0.198 - 0.011 * (k % 2) for k in (i, i + 1))
        d = lit(cloth, 1.05 if i % 2 else 0.74)
        nn = ((y1 - y0) * 50, -1, 0)
        quad(b, (x0 * 0.85, y0 + 0.052, 0.968), (x1 * 0.85, y1 + 0.052, 0.968), (x1, y1, 0.8), (x0, y0, 0.8), d, nn)
        quad(b, (x0, y0, 0.8), (x1, y1, 0.8), (x1, y1, low(x1)), (x0, y0, low(x0)), d, nn)
        quad(b, (x0, y0 - 0.002, low(x0) + 0.016), (x1, y1 - 0.002, low(x1) + 0.016), (x1, y1 - 0.002, low(x1)), (x0, y0 - 0.002, low(x0)), lit(trim), nn)
    castle.crest(b, np.eye(4), 0, -0.213, 0.64, 0.085, lit(WHITE if kind == 0 else GOLD))
    # The gorget.
    loft(b, [oval(0.128, 0.106, 1.398, 18, 0.01), oval(0.096, 0.09, 1.44, 18, 0.008), oval(0.082, 0.084, 1.49, 18)], [st(0.72), st(1.0), st(1.08)], False)
    for sg in (-1, 1):
        # Mail in the joints, plates between: upper arm, elbow with its wing, forearm.
        tube(b, [(sg * 0.222, 0.0, 1.36), (sg * 0.252, 0.008, 1.23), (sg * 0.268, 0.0, 1.13), (sg * 0.262, -0.035, 1.02), (sg * 0.238, -0.08, 0.9)], [0.044, 0.04, 0.036, 0.034, 0.028], 9, mail)
        tube(b, [(sg * 0.246, 0.007, 1.27), (sg * 0.258, 0.006, 1.215), (sg * 0.265, 0.002, 1.165)], [0.049, 0.05, 0.045], 12, st(0.96))
        tube(b, [(sg * 0.268, -0.01, 1.085), (sg * 0.262, -0.035, 1.02), (sg * 0.248, -0.062, 0.945)], [0.044, 0.049, 0.039], 12, st(0.96))
        raw_spin(b, [(0.03, -0.045), (0.05, -0.022), (0.056, 0), (0.05, 0.022), (0.03, 0.045)], 12, st(1.1), (sg * 0.27, 0.002, 1.122))
        fan = Soup()
        extrude(fan, [(0.03, 0.03), (-0.035, 0.045), (-0.02, 0.0), (-0.035, -0.045), (0.03, -0.03), (0.05, 0)], np.eye(4), 0.007, lit(trim, 0.92))
        b.merge(fan, at(sg * 0.33, -0.01, 1.122, 90 * sg))
        # The gauntlet: a flared cuff, a fist of plates that rests upon the thigh.
        g = Soup()
        raw_spin(g, [(0.034, -0.01), (0.039, 0.035), (0.052, 0.085), (0.056, 0.1)], 12, st(1.02))
        raw_spin(g, [(0.053, 0.093), (0.06, 0.101), (0.052, 0.108)], 12, lit(trim))
        loft(g, [[(px * 0.03, -0.006 + py * 0.02, zz) for px, py in ((-1, -0.6), (-0.6, -1), (0.6, -1), (1, -0.6), (1, 0.6), (0.6, 1), (-0.6, 1), (-1, 0.6))] for zz in (0.0, -0.04, -0.075)], [st(0.8), st(1.0), st(0.9)])
        for i in range(4):
            fx = -0.0235 + 0.0157 * i
            tube(g, [(fx, -0.016, -0.066), (fx, -0.022, -0.098), (fx, -0.008, -0.126), (fx, 0.012, -0.134)], [0.0085, 0.0085, 0.0075, 0.006], 6, st(0.82 + 0.16 * (i % 2)))
        tube(g, [(-sg * 0.028, -0.02, -0.02), (-sg * 0.043, -0.03, -0.055), (-sg * 0.034, -0.032, -0.09)], [0.01, 0.0095, 0.007], 6, st(0.95))
        b.merge(g, at(sg * 0.236, -0.083, 0.865, -12 * sg))
        # The shoulder: the great cap above, three lames down the arm.
        for i in range(3, -1, -1):
            shell(b, (sg * (0.236 + 0.011 * i), 0.0, 1.335 - 0.044 * i), (0.112, 0.094, 0.084, 0.074)[i], (0.1, 0.07, 0.06, 0.05)[i], st(1.0 - 0.05 * i), trim, 20 + 5 * i, sg)
        if kind == 2:
            for i in range(3):
                spike(b, (sg * (0.215 + 0.045 * i), 0.0, 1.435 - 0.022 * i), (sg * 0.8, 0.6), 0.1 - 0.02 * i, 0.017, lit(0xCDB88E), 0.8, 4)
    if kind < 2:
        castle.crest(b, np.eye(4), 0, trunk.at(0, 1.275)[1] - 0.006, 1.285, 0.11, lit(GOLD if kind else 0x343943))
    else:
        # Scales over the breast, each row under the one above, gold at their rims; they thin out toward the arms.
        for j in range(8):
            zz = 1.135 + 0.0295 * j
            for i in range(-5, 6):
                a = (i + 0.5 * (j % 2)) * 0.175
                if abs(a) > 0.96 - 0.02 * abs(j - 2) or zz < 1.2 - 0.14 * abs(a) ** 0.8:
                    continue
                px, py, pz = trunk.at(a, zz, 0.004)
                e = Soup()
                for k, cc, o in ((1.0, lit(GOLD, 0.9), 0.0), (0.8, lit(0xF1EADB, 0.9 + 0.1 * ((i + j) % 2)), 0.003)):
                    extrude(e, [(-0.0165 * k, 0.018), (0.0165 * k, 0.018), (0.0165 * k, -0.004), (0.009 * k, -0.017 * k), (0, -0.024 * k), (-0.009 * k, -0.017 * k), (-0.0165 * k, -0.004)], at(0, -o), 0.003, cc, back=False)
                b.merge(e, at(px, py, pz, math.degrees(a)))
        extrude(b, disc(0.024, 12), at(0, trunk.at(0, 1.37)[1] - 0.012, 1.368), 0.016, lit(GOLD))
        extrude(b, disc(0.016, 12), at(0, trunk.at(0, 1.37)[1] - 0.021, 1.368), 0.006, lit(0xC4384A), back=False)
        # The cape, from shoulder to shoulder, in folds to the calf.
        m, rows = 20, 8
        v, cc, nn = [], [], []
        for k in range(rows):
            u = k / (rows - 1)
            for i in range(m + 1):
                a = -1.35 + 2.7 * i / m
                fold = 0.03 * u ** 0.8 * math.cos(i * math.pi)
                r = 0.19 + 0.14 * u
                v.append((math.sin(a) * (r + fold), 0.03 + 0.05 * u + math.cos(a) * (0.1 + 0.12 * u + fold), 1.405 - 1.12 * u))
                cc.append(0.72 if i % 2 else 1.08)
                nn.append((math.sin(a), math.cos(a), 0.1))
        v, nn = np.array(v), np.array(nn)
        f = [[k * (m + 1) + i, k * (m + 1) + i + 1, (k + 1) * (m + 1) + i + 1, (k + 1) * (m + 1) + i] for k in range(rows - 1) for i in range(m)]
        for g, o, k in ((1, 0.003, 1.0), (-1, -0.003, 0.5)):
            b.add(v + nn * o * g, f, np.array([lit(CRIMSON, x * k) for x in cc]), n=nn * g)
        tube(b, [tuple(p) for p in v[-(m + 1):]], 0.006, 4, lit(GOLD))
    h = Soup()
    helm(h, kind, col, trim)
    b.merge(h, at(0, -0.008, 1.452))
    q.merge(b, at(0, 0, 0.1))
    s.merge(q, at(x, y, z, deg))


BLADES = {"oath": oath, "greatsword": greatsword, "flame": flame, "sabre": sabre, "eastern": eastern, "axe": axe, "halberd": halberd, "wingspear": wingspear, "mace": mace}


def put(s, build, m, *more):
    q = Soup()
    build(q, *more)
    s.merge(q, m)


def up(x, y, z, deg=0.0, k=1.0, lean=0.0):
    """Upright, its point up; `lean` tips it aside (degrees)."""
    a = math.radians(lean)
    t = np.eye(4)
    t[:3, :3] = [[math.cos(a), 0, math.sin(a)], [0, 1, 0], [-math.sin(a), 0, math.cos(a)]]
    return at(x, y, z, deg, k) @ t


def down(x, y, z, deg=0.0, k=1.0):
    return up(x, y, z, deg, k, 180.0)


def sheet(path):
    import bpy
    from mathutils import Vector
    cd.kit.fresh(cd.kit.Mood())
    s = Soup()
    for i, (name, b) in enumerate(BLADES.items()):
        q = Soup()
        b(q)
        print(f"  {name:10s} {q.tris()}")
        s.merge(q, at(-2.3 + 0.44 * i, 0, 1.7 if name in ("halberd", "wingspear") else 1.15))
    put(s, dagger, at(1.62, 0, 1.3))
    put(s, dagger, at(1.8, 0, 1.3), 1)
    for i, b in enumerate((kite, lambda q: kite(q, AZURE, BRIGHT, GREY), round_shield, tower)):
        q = Soup()
        b(q)
        print("  shield", i, q.tris())
        s.merge(q, at(-1.9 + 0.95 * i, 0, 2.95))
    for i in range(3):
        q = Soup()
        harness(q, 0, 0, 0, (-18, 0, 18)[i], i)
        print("  harness", i, q.tris())
        s.merge(q, at(2.6 + 0.95 * i, 0, 0.75))
    cd.hb.put("wares", s)
    sc = bpy.context.scene
    mat = bpy.data.materials.new("m")
    mat.use_nodes = True
    a = mat.node_tree.nodes.new("ShaderNodeAttribute")
    a.attribute_name = "Col"
    p = mat.node_tree.nodes["Principled BSDF"]
    mat.node_tree.links.new(a.outputs[0], p.inputs["Base Color"])
    p.inputs["Roughness"].default_value = 0.55
    bpy.data.objects["wares"].data.materials.append(mat)
    sc.world.use_nodes = True
    bg = sc.world.node_tree.nodes["Background"]
    bg.inputs[0].default_value, bg.inputs[1].default_value = (0.5, 0.47, 0.45, 1), 0.45
    for at_, power in (((-3, -5, 6), 420), ((7, -3, 3), 160)):
        li = bpy.data.lights.new("l", "AREA")
        li.energy, li.size = power, 2
        o = bpy.data.objects.new("l", li)
        o.location = at_
        o.rotation_euler = (Vector((1, 0, 1.5)) - o.location).to_track_quat("-Z", "Y").to_euler()
        sc.collection.objects.link(o)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    sc.render.engine = "BLENDER_EEVEE"
    sc.view_settings.view_transform = "Standard"
    for tag, size, where, aim, wide in (("weapons", (1800, 1300), (-0.25, -6, 1.95), (-0.25, 0, 1.95), 4.7), ("harness", (1800, 1300), (3.55, -6, 2.0), (3.55, 0, 1.8), 3.3), ("near", (1500, 1300), (4.5, -3.0, 2.6), (4.5, 0, 2.3), 1.15), ("grips", (1800, 900), (-1.2, -4, 1.25), (-1.2, 0, 1.2), 2.6)):
        cam.data.type = "ORTHO"
        cam.data.ortho_scale = wide
        cam.location = where
        cam.rotation_euler = (Vector(aim) - cam.location).to_track_quat("-Z", "Y").to_euler()
        sc.render.resolution_x, sc.render.resolution_y = size
        sc.render.filepath = f"{path}-{tag}.png"
        bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    sheet(cd.ARGS[0])
