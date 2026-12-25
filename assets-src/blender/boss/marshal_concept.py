"""The Oathbound Marshal, a concept picture (#161): blender -b -P marshal_concept.py -- [--view wide|close|lance] [--scale 0.5] [--samples 24] [--regrade] [--reuse]

A giant knight commander who held a bridge until his whole army had died. He
wears their banners as his cloak, has chained himself to the bridge, and leans
on what is left of his lance. About nine metres, looking to -y.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import concept as K
import numpy as np
from concept import PI, Solids, banner, curve, disc, bar, drape, fbm, hang, lathe, limb, link, plate, put, ridged, rot, sheet, smooth, tube, unit
from kit import srgb

VIEW = K.arg("view", "wide")
S = 4.6  # him over a man
P = lambda *a: np.array(a, float)
K.fresh()

# ---------------------------------------------------------------- what things are made of

PLATE = K.steel("plate", 0x55575B, 0x86602C, (0.32, 0.6), scale=2.4, rust=0.4)
OLD = K.steel("old", 0x3A3A3E, 0x8A6430, (0.35, 0.65), scale=1.0, rust=0.6)
MAIL = K.mail("mail", 2.6)
HIDE = K.leather("belt", 0x33231A, 2.5)
WOOD = K.wood("pole", 0x46341F, 1.5)
STONE = K.stone_mat("bridge", 0.8, 0.0, moss_amount=0.45, tint=(0.62, 0.6, 0.6))
CLIFF = K.stone_mat("cliff", 14.0, 0.0, moss_amount=0.55)
EYES = K.glow("eyes", 0x8FC8FF, 9)


def oath(x, y, cy=0.95, s=1.0):
    """His army's sign: a sun rising over a bridge of three arches."""
    x, y = x / s, (y - cy) / s
    r, a = np.hypot(x, y), np.arctan2(-y, x)
    up = 1 - smooth(y, -0.012, 0.0)
    sun = disc(x, y, 0.13) * up
    ray = smooth(np.cos(a * 14), 0.1, 0.4) * smooth(r, 0.155, 0.165) * (1 - smooth(r, 0.25 + 0.05 * (np.cos(a * 7) > 0), 0.26 + 0.05 * (np.cos(a * 7) > 0))) * up
    deck = bar(x, y - 0.045, 0.34, 0.02)
    wall = bar(x, y - 0.15, 0.3, 0.09)
    for c in (-0.2, 0.0, 0.2):
        wall = wall * (1 - np.maximum(disc(x - c, y - 0.17, 0.075), bar(x - c, y - 0.22, 0.075, 0.05)))
    return np.clip(sun + ray + deck + wall, 0, 1)


def lances(x, y):
    u, v = (x + (y - 1.0)) * 0.707, (x - (y - 1.0)) * 0.707
    return np.clip(bar(u, v, 0.022, 0.42) + bar(u, v, 0.42, 0.022) + disc(x, y - 1.0, 0.1) + bar(u, np.abs(v) - 0.4, 0.05, 0.05) + bar(np.abs(u) - 0.4, v, 0.05, 0.05), 0, 1)


def tower(x, y):
    t = y - 1.05
    body = bar(x, t, 0.15, 0.32) + bar(x, t + 0.36, 0.2, 0.06) + (bar(np.abs(x) - 0.15, t + 0.45, 0.045, 0.05) + bar(x, t + 0.45, 0.045, 0.05))
    return np.clip(body, 0, 1) * (1 - np.maximum(bar(x, t - 0.24, 0.05, 0.1), disc(x, t - 0.14, 0.05)))


def stars(x, y):
    out = 0
    for cx, cy, s in ((0, 0.7, 1.0), (-0.2, 1.2, 0.7), (0.2, 1.2, 0.7)):
        a, r = np.arctan2(x - cx, cy - y), np.hypot(x - cx, y - cy)
        k = np.abs(((a / math.tau * 8) % 1) - 0.5) * 2
        out = out + (1 - smooth(r / s, 0.05 + 0.15 * k ** 2.2, 0.06 + 0.15 * k ** 2.2))
    return np.clip(out, 0, 1)


BLUE, BONE, WINE, MOSS, INK, GOLD = 0x1C2F55, 0xB9AB8C, 0x5A1A1E, 0x2F3E2C, 0x1B1D26, 0xB98B3E
FLAGS = [
    K.cloth("b0", banner("b0", BLUE, 0xC9B27A, lambda x, y: oath(x, y, 1.5), 3.6, seed=1, torn=0.16), scale=2.5),
    K.cloth("b1", banner("b1", BONE, 0x24304E, lances, 3.6, seed=2, torn=0.22), scale=2.5),
    K.cloth("b2", banner("b2", WINE, 0xC3A468, tower, 3.6, seed=3, torn=0.2), scale=2.5),
    K.cloth("b3", banner("b3", BLUE, 0xC9BE9E, stars, 3.6, seed=4, torn=0.25, second=BONE), scale=2.5),
    K.cloth("b4", banner("b4", MOSS, 0xB9A060, lances, 3.6, seed=5, torn=0.2), scale=2.5),
]
SMALL = [
    K.cloth("f0", banner("f0", BLUE, 0xC9B27A, lambda x, y: oath(x, y, 0.8), 1.9, seed=11, torn=0.3, holes=0.9, sides=0.06), through=0.5),
    K.cloth("f1", banner("f1", WINE, 0xC3A468, lambda x, y: tower(x, y + 0.25), 1.9, seed=12, torn=0.35, holes=0.9, sides=0.06), through=0.5),
    K.cloth("f2", banner("f2", BONE, 0x24304E, lambda x, y: lances(x, y + 0.2), 1.9, seed=13, torn=0.3, holes=0.9, sides=0.06), through=0.5),
]
TABARD = K.cloth("tabard", banner("tabard", BLUE, 0xC9B27A, lambda x, y: oath(x, y, 0.75, 1.15), 2.6, seed=21, torn=0.14, fade=0.3), scale=2.5)

# ---------------------------------------------------------------- how he stands

J = dict(
    pelvis=P(0.05, 0.05, 4.25), waist=P(0.05, 0.02, 5.0), chest=P(-0.06, -0.2, 6.2), neck=P(-0.05, -0.5, 7.35), head=P(-0.02, -0.98, 7.82),
    shR=P(-1.66, -0.15, 7.1), elR=P(-2.95, -0.1, 5.85), haR=P(-3.05, -1.6, 5.45),
    shL=P(1.55, -0.05, 6.8), elL=P(2.6, 0.35, 5.15), haL=P(2.95, -0.55, 3.8),
    hipR=P(-0.6, 0.05, 4.0), knR=P(-1.15, -0.1, 2.25), anR=P(-1.6, 0.75, 0.52),
    hipL=P(0.68, 0.0, 4.0), knL=P(1.2, -1.15, 2.4), anL=P(1.4, -1.35, 0.48),
)
FRONT = {"R": unit(P(-0.25, -1, 0)), "L": unit(P(0.4, -1, 0))}


def flesh():
    s = Solids()
    s.limb(J["pelvis"], J["waist"], 0.82, 0.74)
    s.ball(J["pelvis"], (0.95, 0.72, 0.6))
    s.ball(J["chest"] + P(0, 0.12, 0), (1.35, 0.95, 1.15))
    s.limb(J["chest"] + P(0, 0.1, 0.4), J["neck"], 0.8, 0.42)
    s.limb(J["neck"], J["head"], 0.42, 0.36)
    for q in "RL":
        s.limb(J["chest"] + P(0, 0.1, 0.65), J["sh" + q], 0.62, 0.58)
        s.limb(J["sh" + q], J["el" + q], 0.52, 0.4)
        s.limb(J["el" + q], J["ha" + q], 0.4, 0.27)
        s.limb(J["hip" + q], J["kn" + q], 0.6, 0.42)
        s.limb(J["kn" + q], J["an" + q], 0.42, 0.28)
    K.melted(s, 0.055, 60000, lambda v, n: v + n * (0.03 * ridged(v * (0.6, 0.6, 1.6), 1.0, 3, 4))[:, None], MAIL, "mail")


def ribbing(U, V):
    return smooth(np.cos((U - 0.5) * math.tau * 7), 0.75, 0.95) * smooth(V, 0.12, 0.2) * (1 - smooth(V, 0.8, 0.9))


def crest(U, V):
    return oath((U - 0.5) * 1.5, (1 - V) * 1.5, 0.72, 1.35)


def cuirass():
    R = rot(0.2)
    plate(J["chest"] + P(0, 0.0, 0.0), (1.5, 1.22, 1.34), (-1.62, 1.62), (-0.78, 0.66), PLATE, R, thick=0.09, flare=0.1, roll=0.06, gild=0.12, nu=200, nv=130, seed=3, keel=0.1, motif=crest, relief=0.035, dent=0.014, rivets=0)
    plate(J["chest"] + P(0, 0.12, 0.0), (1.5, 1.1, 1.34), (PI - 1.6, PI + 1.6), (-0.78, 0.7), PLATE, R, thick=0.09, flare=0.1, roll=0.06, gild=0.12, nu=90, nv=60, seed=4)
    # The belly closes with lames, each under the last.
    for k in range(4):
        plate(P(0.0, 0.02 + 0.02 * k, 5.3 - 0.24 * k), (1.0 + 0.06 * k, 0.86 + 0.05 * k, 0.6), (-PI, PI), (-0.42, 0.22), PLATE, None, thick=0.06, flare=0.09, roll=0.035, gild=0.075, nu=150, nv=22, seed=10 + k, point=0.35, rivets=30)
    # Belt, buckle, a ring of keys he never gave up.
    plate(P(0.04, 0.05, 4.42), (1.27, 1.06, 0.7), (-PI, PI), (-0.2, 0.2), HIDE, None, thick=0.06, roll=0.02, gild=0.05, nu=140, nv=16, seed=19)
    K.studs([P(0.04 + 1.33 * math.sin(a), 0.05 - 1.12 * math.cos(a), 4.42) for a in np.linspace(-PI, PI, 34)], 0.055, PLATE)
    plate(P(0.04, -0.98, 4.42), (0.36, 0.2, 0.36), (-1.4, 1.4), (-1.3, 1.3), PLATE, None, thick=0.05, roll=0.05, gild=0.09, nu=70, nv=60, motif=lambda U, V: oath((U - 0.5) * 1.1, (1 - V) * 1.1, 0.5, 1.1), seed=20)
    # Faulds and tassets, hung in tiers.
    for k in range(3):
        plate(P(0.04, 0.06, 4.28 - 0.3 * k), (1.32 + 0.09 * k, 1.12 + 0.08 * k, 0.75), (0.5, math.tau - 0.5), (-0.45, 0.05), PLATE, None, thick=0.055, flare=0.12, roll=0.035, gild=0.08, nu=150, nv=24, seed=24 + k, scallop=7, rivets=26)
    for q, x in (("R", -1), ("L", 1)):
        for k in range(3):
            f = unit(P(x * 0.55, -1, 0))
            c = J["hip" + q] + (J["kn" + q] - J["hip" + q]) * (0.2 + 0.2 * k)
            plate(c, (0.86 - 0.05 * k, 0.9 - 0.05 * k, 0.75), (-1.15, 1.15), (-0.5, 0.35), PLATE, limb(J["hip" + q], J["kn" + q], f), thick=0.06, flare=0.12, roll=0.04, gild=0.09, nu=80, nv=34, seed=30 + k + x, point=0.3, motif=ribbing if k == 2 else None, rivets=9)
    # Gorget: three rising collars.
    for k in range(3):
        plate(J["neck"] + P(0, 0.06 - 0.05 * k, -0.22 + 0.17 * k), (1.02 - 0.17 * k, 0.95 - 0.16 * k, 0.55), (-PI, PI), (-0.25, 0.42), PLATE, rot(0.2), thick=0.055, flare=0.12, roll=0.04, gild=0.08, nu=130, nv=26, seed=40 + k, rivets=24 if k == 0 else 0)


def arms():
    for q, x in (("R", -1), ("L", 1)):
        s_, e, h, f = J["sh" + q], J["el" + q], J["ha" + q], FRONT[q]
        R = limb(s_, e, f)
        # Pauldron: five great lames; the right one carries his sign and a haute-piece.
        out = unit(P(x, -0.35, 0))
        for k in range(3):
            big = (1.12 if q == 'R' else 1.0) - 0.09 * k
            c = s_ + P(x * (0.05 + 0.16 * k), -0.02, 0.2 - 0.4 * k)
            Rp = limb(P(0, 0, 0), P(x * 0.55 - x * 0.05 * k, 0, -1), out)
            plate(c, (1.08 * big, 0.98 * big, 0.95 * big), (-1.95, 1.95), (-0.3 if k == 0 else -0.32, 1.5 if k == 0 else 0.5), PLATE, Rp, thick=0.08, flare=0.24, roll=0.05, gild=0.085, nu=150, nv=70 if k == 0 else 34, seed=50 + 7 * k + x, scallop=0 if k == 0 else 2, dent=0.014, rivets=0 if k else 18, motif=(lambda U, V: crest(U * 1.8 - 0.4, V * 1.5 - 0.1)) if k == 0 else None, relief=0.03)
        # The wall by the neck that turns a lance aside.
        plate(s_ + P(-x * 0.42, 0.05, 0.42), (0.22, 0.85, 0.85), (x * PI / 2 - 1.3, x * PI / 2 + 1.3), (0.1, 1.35), PLATE, rot(0, x * -0.12, 0), thick=0.06, roll=0.05, gild=0.09, nu=80, nv=40, seed=70 + x)
        for k in range(2):
            plate(s_ + (e - s_) * (0.55 + 0.2 * k), (0.58 - 0.03 * k, 0.6 - 0.03 * k, 0.6), (-PI, PI), (-0.35, 0.35), PLATE, R, flare=0.06, roll=0.035, gild=0.07, nu=100, nv=26, seed=74 + k + x)
        # Couter with its wing.
        Rf = limb(e, h, f)
        plate(e, (0.55, 0.6, 0.55), (-2.5, 2.5), (-0.7, 0.9), PLATE, limb(s_, e, -f), thick=0.05, flare=0.05, roll=0.04, gild=0.08, nu=90, nv=50, seed=80 + x, keel=0.08)
        plate(e + out * 0.42, (0.16, 0.62, 0.62), (x * PI / 2 - 1.5, x * PI / 2 + 1.5), (-1.3, 1.3), PLATE, limb(s_, e, f), thick=0.05, roll=0.05, gild=0.08, nu=80, nv=60, seed=82 + x, motif=lambda U, V: smooth(np.cos(np.arctan2(V - 0.5, U - 0.5) * 12), 0.4, 0.8) * smooth(np.hypot(U - 0.5, V - 0.5), 0.12, 0.16) * (1 - smooth(np.hypot(U - 0.5, V - 0.5), 0.3, 0.34)))
        # Vambrace, flaring to the elbow, then the gauntlet's bell.
        lathe([(0.3, 0.0), (0.33, 0.1), (0.36, 0.35), (0.45, 0.75), (0.51, 1.05), (0.55, 1.12), (0.5, 1.12), (0.4, 0.8)], PLATE, h + (e - h) * 0.16, Rf, sides=80, smoothing=50, squash=1.05, dent=0.012, seed=int(84 + x), gild=lambda a, z: smooth(z, 1.0, 1.05) , shape=lambda a, z, r: r * (1 + 0.05 * np.exp(-(a / 0.12) ** 2)))
        for k in range(3):
            plate(h + (e - h) * (0.06 + 0.1 * k), (0.42 + 0.03 * k, 0.45 + 0.03 * k, 0.32), (-PI, PI), (-0.5, 0.3), PLATE, Rf, flare=0.09, roll=0.03, gild=0.06, nu=90, nv=22, seed=88 + k + x, rivets=16)


def fist(at, R, grip, seed, flip=1):
    """A closed gauntlet round a bar along local z of `grip`: four rows of finger plates, a thumb."""
    s = Solids()
    for k in range(4):
        z = 0.27 - 0.18 * k
        pts = [at + R @ P(flip * (grip + 0.03) * math.cos(t), -(grip + 0.03) * math.sin(t), z) for t in (-0.7, 0.35, 1.25, 2.2, 3.0)]
        for j, (p, q_) in enumerate(zip(pts, pts[1:])):
            s.cone(p, q_ + (q_ - p) * 0.12, 0.105 - 0.008 * j, 0.088 - 0.008 * j, 10)
        s.ball(at + R @ P(flip * (grip + 0.05), -0.02, z), (0.14, 0.14, 0.11))
    s.limb(at + R @ P(flip * grip * 0.9, 0.2, 0.3), at + R @ P(-flip * grip * 0.6, -grip * 0.8, 0.36), 0.12, 0.09)
    s.box(at + R @ P(flip * (grip + 0.1), 0.12, 0.0), (0.24, 0.42, 0.72), Vec(R))
    K.melted(s, 0.022, 26000, lambda v, n: v + n * (0.006 * fbm(v * 5, 1.0, 3, seed))[:, None], PLATE, "fist", mask=lambda v, n: np.stack([v[:, 0] * 0, v[:, 0] * 0 + 0.2, v[:, 0] * 0], 1))
    K.studs([at + R @ P(flip * (grip + 0.19), -0.06, 0.27 - 0.18 * k) for k in range(4)], 0.065, PLATE)


def Vec(R):
    from mathutils import Matrix

    e = Matrix(R).to_euler()
    return (e.x, e.y, e.z)


def legs():
    for q, x in (("R", -1), ("L", 1)):
        h, k_, a, f = J["hip" + q], J["kn" + q], J["an" + q], unit(P(x * 0.3, -1, 0))
        plate(h + (k_ - h) * 0.68, (0.6, 0.64, 0.95), (-2.2, 2.2), (-0.6, 0.6), PLATE, limb(h, k_, f), flare=0.06, roll=0.04, gild=0.08, nu=90, nv=50, seed=100 + x, keel=0.05)
        for j, dz in enumerate((0.3, -0.3)):
            plate(k_ + P(0, 0, dz), (0.56, 0.6, 0.4), (-1.9, 1.9), (-0.5, 0.5), PLATE, limb(k_ + P(0, 0, 1), k_, f), flare=0.04, roll=0.035, gild=0.07, nu=80, nv=26, seed=104 + j + x, rivets=9)
        plate(k_ + f * 0.06, (0.58, 0.66, 0.5), (-1.7, 1.7), (-0.95, 1.05), PLATE, limb(k_ + P(0, 0, 1), k_, f), thick=0.06, roll=0.05, gild=0.08, nu=100, nv=60, seed=106 + x, keel=0.14)
        plate(k_ + P(x * 0.5, 0.05, 0), (0.16, 0.55, 0.5), (x * PI / 2 - 1.5, x * PI / 2 + 1.5), (-1.3, 1.3), PLATE, None, roll=0.045, gild=0.07, nu=70, nv=50, seed=108 + x)
        R = limb(k_, a, f)
        L = np.linalg.norm(k_ - a)
        lathe([(0.34, 0.08), (0.35, 0.18), (0.38, 0.4), (0.5, 0.95), (0.54, 1.25), (0.5, 1.5), (0.52, L - 0.2), (0.44, L - 0.2)], PLATE, a, R, sides=90, smoothing=60, squash=1.1, dent=0.014, seed=int(110 + x), shape=lambda a_, z, r: r * (1 + 0.1 * np.exp(-np.abs(a_) / 0.14)), gild=lambda a_, z: (np.abs(np.abs(a_) - 0.42) < 0.05) * 0.9 + smooth(z, L - 0.36, L - 0.32) + (z < 0.2))
        # Sabaton: lames down to a blunt toe.
        for j in range(6):
            t = j / 5
            c = a + f * (0.02 + 0.92 * t) + P(0, 0, -0.16 - 0.2 * t)
            plate(c, (0.4 - 0.05 * t, 0.36, 0.44 - 0.14 * t), (-PI, PI), (0.0, 1.45), PLATE, limb(P(0, 0, 0), P(0, 0, -1) + f * 0.35, f), thick=0.04, flare=0.03, roll=0.03, gild=0.06, nu=80, nv=24, seed=114 + j + x)
        s = Solids()
        s.ball(a + P(0, 0, -0.2), (0.34, 0.42, 0.3))
        s.limb(a + P(0, 0.2, -0.3), a + f * 1.0 + P(0, 0, -0.36), 0.24, 0.18)
        K.melted(s, 0.05, 4000, None, MAIL, "sole")


def helm():
    c = J["head"]
    R = rot(0.16, 0, 0.06)
    # A sugarloaf great helm, drawn to a keel in front, taller behind.
    def shape(a, z, r):
        return r * (1 + 0.2 * np.exp(-np.abs(a) / 0.2) * smooth(z, -0.75, -0.2) * (1 - smooth(z, 0.35, 0.8)) - 0.03 * smooth(np.abs(a), 1.2, 1.7))

    def gild(a, z):
        cross = (np.abs(a) < 0.085) * (z > -0.6) + (np.abs(z - 0.12) < 0.05) * (np.abs(a) < 1.5) + (np.abs(z + 0.02) < 0.035) * (np.abs(a) < 1.5)
        return np.clip(cross + (z < -0.62) + (np.abs(z - 0.42) < 0.035), 0, 1)

    lathe([(0.5, -0.72), (0.53, -0.7), (0.52, -0.62), (0.5, -0.3), (0.51, 0.02), (0.52, 0.13), (0.5, 0.4), (0.43, 0.62), (0.3, 0.8), (0.12, 0.92), (0.02, 0.95)], PLATE, c, R, sides=220, smoothing=150, squash=1.14, shape=shape, gild=gild, dent=0.016, seed=7)
    at = lambda a, z, r=0.0: c + R @ P((0.52 + r) * math.sin(a), -(0.52 + r) * 1.14 * math.cos(a) * (1 + 0.2 * math.exp(-abs(a) / 0.2)), z)
    # The sight: black slits with the oath still burning behind them.
    dark = K.plain("dark", 0x020203, 1.0)
    for x in (-1, 1):
        for mat, dz, r, off in ((dark, 0.042, 0.004, 0.005), (EYES, 0.007, 0.0, 0.012)):
            aa = np.linspace(0.16, 0.86, 16) if mat is dark else np.linspace(0.34, 0.6, 9)
            top = [at(x * t, 0.05 + dz * (1 - 0.3 * (t > 0.8)), off) for t in aa]
            low = [at(x * t, 0.05 - dz, off) for t in aa]
            n = len(aa)
            put(np.array(top + low), np.array([[i, i + 1, i + 1 + n, i + n] for i in range(n - 1)]), mat, "slit")
        holes = [at(x * (0.26 + 0.13 * i), -0.2 - 0.1 * j, 0.0) for j in range(4) for i in range(5 - j)]
        K.studs(holes, 0.02, dark, 0)
    # Ribs over the skull, and a crown of lance heads broken off in it.
    for a in (0.0, 1.57, -1.57, PI):
        pts = [c + R @ P(r * math.sin(a), -r * 1.14 * math.cos(a), z) for r, z in ((0.55, 0.13), (0.53, 0.4), (0.46, 0.62), (0.33, 0.8), (0.14, 0.94))]
        tube(curve(*pts, k=20), 0.035, PLATE, 10, gilded=1)
    rnd = np.random.default_rng(5)
    for i in range(11):
        a = (i - 5) / 5 * 2.3
        b = c + R @ P(0.5 * math.sin(a), -0.57 * math.cos(a), 0.42)
        L = (0.62 if i % 2 else 0.4) * (1 + 0.25 * rnd.random()) * (0.55 if i in (3, 8) else 1)
        d = unit(R @ P(math.sin(a) * 0.36, -math.cos(a) * 0.3, 1))
        tube([b - d * 0.1, b + d * L * 0.4, b + d * L * 0.5, b + d * L], [0.05, 0.042, 0.075, 0.004 if i not in (3, 8) else 0.05], PLATE, 6, flat=0.45, gilded=0.8, seed=i)


def lance():
    """The great lance, planted; the last third of it is gone."""
    g = J["haR"] + P(0.02, -0.28, 0)
    lean = unit(P(-0.13, 0.03, 1))
    R = limb(lean, P(0, 0, 0), P(0.2, -1, 0))
    base = g - lean * g[2]
    z = lambda t: base + lean * t
    lathe([(0.02, -0.25), (0.2, 0.15), (0.26, 0.5), (0.2, 0.75), (0.14, 0.95), (0.17, 1.05), (0.12, 1.2)], PLATE, z(0), R, sides=48, smoothing=40, gild=lambda a, h: (np.abs(h - 1.05) < 0.08), dent=0.01)
    tube([z(1.1), z(3), z(5.4)], [0.135, 0.15, 0.17], WOOD, 24)
    for t in np.arange(3.9, 5.6, 0.11):
        a = np.linspace(0, math.tau, 24)
        tube([z(t) + R @ P(0.185 * math.cos(u), 0.185 * math.sin(u), 0.045 * u / PI) for u in a], 0.035, HIDE, 6)
    # Vamplate: a bell of steel before the hand.
    lathe([(0.2, 5.62), (0.6, 5.6), (1.1, 5.68), (1.16, 5.74), (1.1, 5.8), (0.68, 6.02), (0.4, 6.35), (0.33, 6.7)], PLATE, z(0), R, sides=160, smoothing=80, dent=0.012, seed=4, gild=lambda a, h: (h < 5.76) + smooth(np.cos(a * 12), 0.75, 0.9) * (h < 6.3) * 0.95, shape=lambda a, h, r: r * (1 + 0.03 * np.cos(a * 12)))
    # The cone, eight flutes, bands of old gold, then the break.
    top = 11.9

    def flute(a, h, r):
        r = r * (1 - 0.2 * (1 - np.abs(np.sin(a * 4 + (h - 7) * 0.55)) ** 0.6))
        return r

    lathe([(0.36, 6.6), (0.76, 6.92), (0.78, 7.1), (0.72, 7.5), (0.56, 9.0), (0.4, 10.6), (0.29, top)], PLATE, z(0), R, sides=200, smoothing=200, shape=flute, dent=0.008, seed=9, gild=lambda a, h: (np.abs(h - 7.0) < 0.09) * 1.0 + (np.abs(h - 9.9) < 0.09))
    for b, r in ((7.0, 0.77), (9.9, 0.46)):
        lathe([(r - 0.03, b - 0.1), (r + 0.03, b - 0.08), (r + 0.045, b), (r + 0.03, b + 0.08), (r - 0.03, b + 0.1)], PLATE, z(0), R, sides=80, gild=lambda a, h: h * 0 + 1)
    # Steel torn open like bark, the wood in splinters.
    rnd = np.random.default_rng(8)
    for i in range(9):
        a = i / 9 * math.tau + 0.2
        d = P(math.cos(a), math.sin(a), 0)
        L = 0.5 + 0.9 * rnd.random() * (1.4 if i in (2, 3) else 0.8)
        b = P(0, 0, top - 0.12) + d * 0.27
        pts = [b, b + P(0, 0, L * 0.4) + d * 0.04, b + P(0, 0, L * 0.75) + d * (0.12 + 0.15 * rnd.random()), b + P(0, 0, L) + d * (0.3 + 0.35 * rnd.random())]
        tube([z(0) + R @ p for p in curve(*pts, k=10)], np.linspace(0.12, 0.008, 10), PLATE, 8, flat=0.3, seed=i)
    for i in range(16):
        a, r = rnd.uniform(0, math.tau), rnd.uniform(0, 0.19)
        b = P(r * math.cos(a), r * math.sin(a), top - 0.3)
        tube([z(0) + R @ b, z(0) + R @ (b + P(rnd.normal(0, 0.05), rnd.normal(0, 0.05), rnd.uniform(0.6, 1.9)))], [0.05, 0.004], WOOD, 5, tone=2.0, seed=i)
    fist(g + lean * 0.0, limb(lean, P(0, 0, 0), P(0.75, -1, 0)), 0.24, 3, -1)
    # A pennon tied under the bands.
    return z(10.75), z(8.9)


def chain(a, b, sag, r=0.1, link_=0.34):
    a, b = np.array(a, float), np.array(b, float)
    n = 60
    t = np.linspace(0, 1, n)
    p = a + (b - a) * t[:, None] - P(0, 0, 1) * (sag * 4 * t * (1 - t))[:, None]
    p[:, 2] = np.maximum(p[:, 2], 0.12)
    L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
    for i, l in enumerate(np.arange(0, L[-1], link_ * 1.35)):
        c = P(*[np.interp(l, L, p[:, k]) for k in range(3)])
        d = unit(P(*[np.interp(min(l + 0.1, L[-1]), L, p[:, k]) for k in range(3)]) - c + 1e-6)
        X = unit(np.cross(d, P(0.3, 0.8, 0.1) if i % 2 else P(0.8, -0.3, 0.2)))
        u = np.linspace(0, math.tau, 19)
        tube(c + d * (np.cos(u) * link_)[:, None] + X * (np.sin(u) * link_ * 0.55)[:, None], r * 0.75, OLD, 8, seed=i, rough=0.01)


def oathchain():
    h, e = J["haL"], J["elL"]
    R = limb(e, h, FRONT["L"])
    u = np.linspace(0, math.tau * 2.6, 60)
    for i in range(0, 58, 2):
        p = h + R @ P(0.5 * math.cos(u[i]), 0.52 * math.sin(u[i]), 0.35 + 0.55 * i / 58)
        q = h + R @ P(0.5 * math.cos(u[i + 1]), 0.52 * math.sin(u[i + 1]), 0.35 + 0.55 * (i + 1) / 58)
        d = unit(q - p)
        X = unit(np.cross(d, unit(p - h))) if (i // 2) % 2 else unit(p - h - d * ((p - h) @ d))
        w = np.linspace(0, math.tau, 17)
        tube(p + d * (np.cos(w) * 0.19)[:, None] + X * (np.sin(w) * 0.11)[:, None], 0.045, OLD, 7, seed=i)
    chain(h + P(0.2, 0.1, 0.1), (4.6, -2.2, 0.1), 0.9, 0.09, 0.24)
    chain((4.6, -2.2, 0.1), (6.4, 0.6, 0.3), 0.3, 0.09, 0.24)
    u = np.linspace(0, math.tau, 40)
    tube([P(6.4 + 0.45 * math.cos(a), 0.6, 0.45 + 0.45 * math.sin(a)) for a in u], 0.1, OLD, 12)


def cloak(body):
    """Five banners from under the pauldrons, down his back and out over the stones; one falls across his front."""
    parts, mats = [], []
    n = 8
    for i in range(n):
        u = (i - (n - 1) / 2) / ((n - 1) / 2)
        a = u * 1.62 + 0.12
        c = P(1.95 * math.sin(a), 0.1 + 1.2 * math.cos(a), 7.05 - 0.2 * abs(u))
        side = unit(P(math.cos(a), -math.sin(a) * 0.8, 0))
        w = 0.85
        out = unit(P(math.sin(a) * 0.9, math.cos(a), 0))
        top = [c - side * w, c + P(0, 0, 0.07), c + side * w]
        L = 7.6 + 0.9 * ((i * 37) % 5) / 5
        part = sheet(top, lambda U, S, out=out, L=L, i=i: np.stack([out[k] * (0.25 + 0.05 * (i % 2)) * smooth(S, 0, 0.1) + out[k] * S * L * 0.34 + (P(2.2, 0, 0)[k] * S) for k in range(2)] + [-S * L * 0.92], -1) + (np.sin(U * math.tau * 2.5 + i) * 0.13 * smooth(S, 0.02, 0.2))[..., None] * out, 44, 120)
        parts.append(part)
        mats.append(FLAGS[i % 5])
    ground = put(np.array([[-14, -10, 0.02], [14, -10, 0.02], [14, 16, 0.02], [-14, 16, 0.02]]), np.array([[0, 1, 2, 3]]), None, "floor")
    # Tabard between his legs.
    parts.append(sheet([P(-0.55, -1.2, 4.32), P(0.04, -1.3, 4.3), P(0.63, -1.2, 4.32)], lambda U, S: np.stack([(U - 0.5) * S * 0.3, -0.35 * S - 0.1 * smooth(S, 0, 0.2), -S * 3.3], -1), 36, 90, folds=0.06, waves=2.5))
    mats.append(TABARD)
    # One across his breast, from the left shoulder to the right hip, its end hanging free.
    m1, m2 = np.meshgrid(np.linspace(-1, 1, 34), np.linspace(0, 1, 110))
    mid = curve(P(1.05, 0.75, 7.2), P(1.0, -0.35, 7.45), P(0.62, -1.42, 6.75), P(0.05, -1.72, 6.0), P(-0.6, -1.5, 5.1), P(-1.1, -1.15, 4.4), P(-1.5, -1.0, 3.2), P(-1.65, -0.95, 1.9), k=110)
    tan = unit(np.gradient(mid, axis=0))
    out_ = unit(mid - P(0, 0.1, 0) * 1.0 - np.stack([mid[:, 0] * 0, mid[:, 0] * 0, mid[:, 2]], 1))
    side = unit(np.cross(tan, out_))
    v = mid[:, None] + side[:, None] * (m1 * 0.62)[..., None] + out_[:, None] * (0.07 * np.sin(m1 * 9 + m2 * 5))[..., None]
    pin = np.where((m2 < 0.03) | ((np.abs(m2 - 0.56) < 0.02) & (np.abs(m1) < 0.8)), 1.0, 0.0)
    parts.append((v.reshape(-1, 3), K.stone.grid_faces(34, 110, False), np.stack([m1 * 0.5 + 0.5, 1 - m2], -1).reshape(-1, 2), pin.ravel()))
    mats.append(FLAGS[1])
    out = drape(parts, [body, ground], frames=64, wind=(900, 120, 60), gust=260, stiff=6, gap=0.04, tag="cloak")
    K.bpy.data.objects.remove(ground)
    for p, v, m in zip(parts, out, mats):
        hang(p, v, m, "banner")
    # What holds them: a rope of twisted cloth over the shoulders and brooches.
    for x in (-1, 1):
        tube(curve(P(x * 0.55, -0.95, 7.12), P(x * 1.0, -0.55, 7.35), P(x * 1.15, 0.3, 7.35), P(x * 0.7, 1.05, 7.15), P(0, 1.35, 7.05), k=60), 0.17, FLAGS[0 if x < 0 else 2], 24, flutes=5, twist=5, rough=0.04)


def standards(pennon):
    """The broken standards of his companies, carried on his back."""
    rnd = np.random.default_rng(12)
    root = P(0, 1.15, 5.9)
    parts, mats = [], []
    for i, (x, h, lean) in enumerate(((-1.0, 11.6, -0.2), (-0.55, 13.0, -0.1), (0.0, 12.0, 0.03), (0.5, 13.6, 0.14), (0.95, 11.2, 0.27), (1.3, 10.2, 0.42))):
        b = root + P(x * 0.7, 0.05 * i, -0.8)
        d = unit(P(lean * 1.15, 0.12 + 0.03 * (i % 3), 1))
        L = (h - b[2]) / d[2]
        t = b + d * L
        tube([b, b + d * L * 0.5 + P(0.05, 0, 0), t], [0.085, 0.075, 0.06], WOOD, 14, seed=i)
        if i in (1, 3):
            tube([t - d * 0.05, t + d * 0.28, t + d * 0.35, t + d * 1.0], [0.07, 0.055, 0.17, 0.004], OLD, 8, flat=0.3, gilded=0.6)
        else:
            for _ in range(6):
                tube([t - d * 0.3, t + d * rnd.uniform(0.15, 0.7) + rnd.normal(0, 0.05, 3)], [0.045, 0.003], WOOD, 5, tone=1.8)
        if i != 2:
            q = t - d * 0.35
            hgt, wid = 1.9 + 0.35 * (i % 2), 3.3 + 0.6 * (i % 3)
            nu, nv = 30, 56
            U, Sg = np.meshgrid(np.linspace(0, 1, nu), np.linspace(0, 1, nv))
            v = q - d * (U * hgt)[..., None] + P(1, 0.12, 0) * (Sg * wid)[..., None] + P(0, 1, 0) * (0.16 * np.sin(Sg * 9 + i + U))[..., None]
            parts.append((v.reshape(-1, 3), K.stone.grid_faces(nu, nv, False), np.stack([U, 1 - Sg], -1).reshape(-1, 2), ((Sg.ravel() < 1e-6) & ((U.ravel() * 6) % 1 < 0.35)).astype(float)))
            mats.append(SMALL[i % 3])
    a, b = pennon
    nu, nv = 24, 60
    U, Sg = np.meshgrid(np.linspace(0, 1, nu), np.linspace(0, 1, nv))
    v = a + (b - a) * (U * 0.6)[..., None] + P(1, 0.25, 0) * (0.3 + Sg * 3.4)[..., None] + P(0, 1, 0) * (0.2 * np.sin(Sg * 9))[..., None]
    parts.append((v.reshape(-1, 3), K.stone.grid_faces(nu, nv, False), np.stack([U, 1 - Sg], -1).reshape(-1, 2), (Sg.ravel() < 1e-6).astype(float)))
    mats.append(SMALL[0])
    out = drape(parts, frames=46, wind=(1300, 160, 240), gust=320, stiff=4, mass=0.3, tag="flags")
    for p, v, m in zip(parts, out, mats):
        hang(p, v, m, "flag")
    # Straps and a socket plate that carry the poles.
    plate(root + P(0, -0.35, 0.2), (1.3, 0.75, 1.0), (PI - 1.1, PI + 1.1), (-0.6, 0.5), HIDE, None, seed=130)
    # Arrows and a spear that never brought him down.
    for i in range(13):
        s_ = P(*((-1, 1)[i % 2] * rnd.uniform(1.4, 2.2), rnd.uniform(-0.7, 0.3), rnd.uniform(6.9, 7.6)))
        d = unit(P(rnd.uniform(-0.5, 0.5), rnd.uniform(-1.2, -0.3), rnd.uniform(0.3, 1.0)))
        L = rnd.uniform(0.7, 1.1)
        tube([s_ - d * 0.3, s_ + d * L], 0.018, WOOD, 6, tone=1.6)
        for k in range(3):
            X = unit(np.cross(d, P(math.cos(k * 2.1), 0.2, math.sin(k * 2.1))))
            e = s_ + d * L
            put(np.array([e, e - d * 0.26, e - d * 0.3 + X * 0.07, e - d * 0.02 + X * 0.06]), np.array([[0, 1, 2, 3]]), WOOD, "feather", col=np.full((4, 3), 5.0), uv=np.zeros((4, 2)))


# ---------------------------------------------------------------- the bridge

WIDE = 7.6


def deck():
    """Flags worn hollow by an army's feet, rain standing in them."""
    nx, ny = 460, 1500
    x = np.linspace(-WIDE, WIDE, nx)
    y = np.concatenate([np.linspace(-26, 8, 1100), np.linspace(8.1, 110, ny - 1100)])
    X, Y = np.meshgrid(x, y)
    row = np.floor(Y / 1.15)
    shift = kit_hash(row, 0) * 1.7
    wid = 1.5 + 0.5 * kit_hash(row, 3)
    cx = np.floor((X + shift) / wid)
    fx, fy = (X + shift) / wid - cx, Y / 1.15 - row
    e = np.minimum(np.minimum(fx, 1 - fx) * wid, np.minimum(fy, 1 - fy) * 1.15)
    e = e + 0.05 * fbm(np.stack([X, Y], -1), 1.7, 3, 6)
    p = np.stack([X, Y, X * 0], -1)
    joint = 1 - smooth(e, 0.0, 0.09)
    own = kit_hash(row * 31 + cx, 7)
    z = -0.09 * joint + 0.075 * (own - 0.5) + 0.05 * fbm(p, 0.8, 5, 2) - 0.06 * np.clip(ridged(p, 0.35, 4, 8) - 0.72, 0, 1) * 4 - 0.13 * smooth(fbm(p, 0.13, 3, 14), 0.02, 0.3)
    # Where the lance stands the stone has given way.
    r = np.hypot(X + 3.0, Y + 1.75)
    z -= 0.25 * np.exp(-((r / 0.7) ** 2)) - 0.12 * np.exp(-(((r - 1.0) / 0.3) ** 2)) * (0.5 + kit_hash(row * 31 + cx, 9))
    wet = 1 - smooth(z, -0.14, -0.075)
    lo, hi = np.array(srgb(0x3B3A3B)), np.array(srgb(0x8A8278))
    t = np.clip(0.3 + 0.45 * own + 0.6 * fbm(p, 0.9, 5, 3) - 0.6 * joint, 0, 1)[..., None]
    z = np.maximum(z, -0.125)
    v = np.stack([X, Y, z], -1).reshape(-1, 3)
    put(v, K.stone.grid_faces(nx, len(y), False), STONE, "deck", col=(lo + (hi - lo) * t).reshape(-1, 3), mask=np.stack([X * 0, X * 0, wet], -1).reshape(-1, 3), sharp=None)


def kit_hash(a, s):
    a = np.asarray(a, float)
    return np.modf(np.abs(np.sin(a * 127.1 + s * 311.7) * 43758.5453))[0]


def parapets():
    rnd = np.random.default_rng(3)
    small = [K.block((1.45, 0.75, 0.62), i) for i in range(7)]
    cap = [K.block((1.7, 1.05, 0.3), 20 + i) for i in range(4)]
    post = [K.block((1.5, 1.5, 1.5), 30 + i, 0.07) for i in range(3)]
    for m in small + cap + post:
        m.materials.append(STONE)
    for x in (-1, 1):
        broken = (lambda y: 1.0 < y < 7.5 or 19 < y < 23) if x > 0 else (lambda y: -7.5 < y < -3.0 or 10 < y < 13)
        for i in range(74):
            y = -24 + i * 1.5
            lvl = 0 if broken(y) else 3
            if broken(y - 1.6) or broken(y + 1.6):
                lvl = min(lvl, 2) if lvl else (1 if rnd.random() < 0.5 else 0)
            for k in range(lvl):
                link(small[rnd.integers(7)], None, (x * (WIDE - 0.05) + rnd.normal(0, 0.03), y + 0.75 * (k % 2) + rnd.normal(0, 0.02), 0.3 + 0.62 * k), rot(0, 0, PI / 2 + rnd.normal(0, 0.02)))
            if lvl == 3:
                link(cap[rnd.integers(4)], None, (x * (WIDE - 0.05), y, 2.0), rot(0, 0, PI / 2 + rnd.normal(0, 0.015)))
        for y in np.arange(-15, 100, 13.0):
            if broken(y):
                continue
            for k in range(3):
                link(post[k], None, (x * (WIDE + 0.15), y, 0.7 + 1.45 * k), rot(0, 0, rnd.normal(0, 0.02) + PI / 2 * rnd.integers(4)), (1 - 0.05 * k,) * 3)
            # A stone lamp house, a little fire still in a few of them.
            link(cap[0], None, (x * (WIDE + 0.15), y, 4.5), rot(0, 0, 0.0), (1.1, 1.75, 1.0))
            lathe([(0.5, 0), (0.6, 0.12), (0.34, 0.5), (0.22, 1.1), (0.05, 1.6)], STONE, (x * (WIDE + 0.15), y, 4.6), sides=6, tone=0.25)
    # Fallen stones.
    for i in range(46):
        q = rnd.random() < 0.6
        x = rnd.choice([-1, 1]) * rnd.uniform(4.4, 7.0)
        y = rnd.uniform(-9, 26)
        link(small[rnd.integers(7)], None, (x, y, 0.16), rot(rnd.uniform(-0.4, 0.4), rnd.uniform(-0.5, 0.5), rnd.uniform(0, 6)), (rnd.uniform(0.25, 1.0),) * 3)


def gate():
    """The gate he would not let them reach, at the far end."""
    y0 = 62
    def tower_(x, r, h, seed):
        n = 200
        a, z = np.linspace(0, math.tau, n, endpoint=False), np.linspace(-6, h, 260)
        A, Z = np.meshgrid(a, z)
        course = Z / 1.1
        jx = np.abs(((A / math.tau * 22 + 0.5 * (np.floor(course) % 2)) % 1) - 0.5)
        jy = np.abs((course % 1) - 0.5)
        top = 1 + 0.12 * smooth(Z, h - 4.2, h - 3.4)
        q = np.stack([np.cos(A) * r, np.sin(A) * r, Z], -1)
        rr = r * top * (1.12 - 0.12 * smooth(Z, -6, 6)) - 0.12 * np.maximum(smooth(jx, 0.46, 0.5), smooth(jy, 0.45, 0.5)) + 0.35 * fbm(q, 0.25, 5, seed)
        ruin = h - 9 * np.clip(fbm(np.stack([np.cos(A), np.sin(A), A * 0], -1), 0.9, 3, seed + 3) + 0.1, 0, 1) - 1.6 * ((A / math.tau * 14) % 1 > 0.55)
        Z = np.minimum(Z, ruin)
        v = np.stack([x + rr * np.cos(A), y0 + rr * np.sin(A), Z], -1).reshape(-1, 3)
        c = np.array(srgb(0x6B655F)) * (0.7 + 0.5 * fbm(q, 0.5, 4, seed).reshape(-1, 1))
        put(v, K.stone.grid_faces(n, 260, True), CLIFF, "tower", col=c, sharp=None)
    tower_(-13, 6.0, 34, 1)
    tower_(13, 6.0, 27, 2)
    # The wall and its arch.
    pts = [(-9, -4), (-5.6, -4), (-5.6, 9)] + [(-5.6 * math.cos(a), 9 + 7 * math.sin(a)) for a in np.linspace(0, PI, 25)][1:] + [(5.6, -4), (9, -4), (9, 21), (6, 21), (6, 23), (3.5, 23), (3.5, 20), (0.5, 19.5), (-1.5, 21.5), (-3, 23), (-6, 23), (-6, 21.5), (-9, 21.5)]
    n = len(pts)
    v = np.array([(x, y0 - 2, z) for x, z in pts] + [(x, y0 + 3, z) for x, z in pts])
    i = np.arange(n)
    put(v, [i[None], i[::-1][None] + n, np.stack([i, (i + 1) % n, (i + 1) % n + n, i + n], 1)[:, ::-1]], CLIFF, "arch", col=np.tile(np.array(srgb(0x6B655F)) * 0.8, (2 * n, 1)), sharp=30, fix=True)


def gorge():
    """The walls of the gorge, and peaks beyond."""
    for i, (x, y, w, h, seed, turn) in enumerate(((-62, 60, 190, 62, 1, 0.12), (70, 80, 210, 50, 2, -0.15), (-150, 190, 260, 120, 3, 0.5), (160, 230, 300, 105, 4, -0.5), (30, 420, 420, 150, 5, 1.5))):
        nu, nv = 420, 220
        U, V = np.meshgrid(np.linspace(-0.5, 0.5, nu), np.linspace(0, 1, nv))
        q = np.stack([U * w, V * h * 0.55, U * 0 + seed * 31], -1)
        crown = h * (0.62 + 0.5 * fbm(np.stack([U * w, U * 0, U * 0 + seed], -1), 0.022, 5, seed))
        z = -45 + V * (crown + 45)
        depth = (V ** 1.3) * h * 0.42 + 13 * ridged(q * (1, 0.35, 1), 0.035, 6, seed) * (0.4 + V) + 3 * fbm(q, 0.12, 5, seed + 5)
        step = 3.0 * np.abs(((z / 11 + fbm(q, 0.03, 2, seed)) % 1) - 0.5)
        depth = depth - step
        sgn = 1 if x > 0 else -1
        lx, ly = sgn * depth, U * w
        if i == 4:
            sgn = 1
        c, s = math.cos(turn), math.sin(turn)
        v = np.stack([x + c * lx - s * ly, y + s * lx + c * ly, z], -1).reshape(-1, 3)
        t = np.clip(0.45 + 0.8 * fbm(q, 0.09, 5, seed + 7), 0, 1).reshape(-1, 1)
        put(v, K.stone.grid_faces(nu, nv, False), CLIFF, "gorge", col=np.array(srgb(0x3E3B3C)) + (np.array(srgb(0x847B70)) - np.array(srgb(0x3E3B3C))) * t, sharp=None)


def field():
    """What is left of an army: spears, swords and shields where their owners fell."""
    rnd = np.random.default_rng(21)
    keep = lambda x, y: math.hypot(x, y) > 3.4 and not (abs(x + 0.6) < 2.0 + 0.05 * (y + 24) and -27 < y < -2)
    n = 0
    while n < 95:
        x, y = rnd.uniform(-7.0, 7.0), rnd.uniform(-13, 40)
        if abs(x) < 7 * rnd.random() ** 0.5 * 0.7 or not keep(x, y):
            continue
        n += 1
        d = unit(P(rnd.normal(0.08, 0.22), rnd.normal(0, 0.22), 1))
        b = P(x, y, -0.05)
        k = rnd.random()
        if k < 0.62:
            L = rnd.uniform(1.5, 3.2)
            tube([b, b + d * L], [0.026, 0.02], WOOD, 8, seed=n, tone=1.2)
            if rnd.random() < 0.7:
                tube([b + d * L, b + d * (L + 0.1), b + d * (L + 0.16), b + d * (L + 0.42)], [0.03, 0.025, 0.055, 0.003], OLD, 6, flat=0.35)
            if rnd.random() < 0.3:
                U, Sg = np.meshgrid(np.linspace(0, 1, 10), np.linspace(0, 1, 26))
                v = b + d * (L - 0.1 - U * 0.42)[..., None] + P(1, 0.15, 0) * (Sg * 0.85)[..., None] + P(0, 0.09, 0) * np.sin(Sg * 10 + n)[..., None] - P(0, 0, 0.35) * (Sg ** 2)[..., None]
                put(v.reshape(-1, 3), K.stone.grid_faces(10, 26, False), SMALL[n % 3], "pennon", uv=np.stack([U, 1 - Sg], -1).reshape(-1, 2), sharp=None)
        else:
            L = 0.95
            tube([b, b + d * 0.05, b + d * L], [0.03, 0.035, 0.04], OLD, 4, flat=0.2)
            side = unit(np.cross(d, P(rnd.normal(), rnd.normal(), 0)))
            tube([b + d * L - side * 0.17, b + d * L, b + d * L + side * 0.17], 0.02, OLD, 6, gilded=0.7)
            tube([b + d * L, b + d * (L + 0.24)], 0.02, HIDE, 8)
            K.studs([b + d * (L + 0.27)], 0.036, OLD)
    # Shields: curved, painted, propped or flat.
    paint = [K.cloth("s" + str(i), banner("s" + str(i), c, k, lambda x, y: oath(x, y, 0.55, 0.9), 1.45, 256, seed=31 + i, torn=0, holes=0, sides=0), rough=0.5, sheen=0, through=0, weave=0) for i, (c, k) in enumerate(((BLUE, 0xC9B27A), (WINE, 0xC3A468), (BONE, 0x24304E)))]
    U, V = np.meshgrid(np.linspace(-1, 1, 25), np.linspace(0, 1, 34))
    half = 0.36 * np.where(V < 0.45, 1.0, np.sqrt(np.clip(1 - ((V - 0.45) / 0.56) ** 2, 0, 1)))
    sv = np.stack([U * half, 0.1 * U ** 2, (0.5 - V) * 1.1], -1).reshape(-1, 3)
    su = np.stack([U * half / 0.72 + 0.5, 1 - V], -1).reshape(-1, 2)
    shield = [K.mesh("shield", sv, K.stone.grid_faces(25, 34, False), uv=su, sharp=None) for _ in paint]
    for m, p in zip(shield, paint):
        m.materials.append(p)
    for i in range(34):
        x, y = rnd.choice([-1, 1]) * rnd.uniform(2.6, 6.9), rnd.uniform(-13, 30)
        if not keep(x, y):
            continue
        flat = rnd.random() < 0.45
        R = rot(0, 0, rnd.uniform(-1, 1)) @ (rot(-PI / 2 + rnd.normal(0, 0.12), 0, 0) if flat else rot(rnd.uniform(-0.75, -0.3), rnd.uniform(-0.5, 0.5), 0))
        ob = link(shield[i % 3], None, (x, y, 0.09 if flat else 0.42), R)
        md = ob.modifiers.new("t", "SOLIDIFY")
        md.thickness = 0.03
        rim = [P(*sv[k]) for k in list(range(25)) + [j * 25 + 24 for j in range(1, 34)] + [j * 25 for j in range(32, -1, -1)]]
        tube([R @ q + P(x, y, 0.09 if flat else 0.42) for q in rim], 0.018, OLD, 6)
    # Helms.
    for i in range(16):
        x, y = rnd.choice([-1, 1]) * rnd.uniform(2.4, 6.6), rnd.uniform(-14, 18)
        if keep(x, y):
            lathe([(0.13, -0.16), (0.14, -0.05), (0.14, 0.04), (0.1, 0.13), (0.01, 0.17)], OLD, (x, y, 0.12), rot(rnd.uniform(-1.9, 1.9), rnd.uniform(-1, 1), rnd.uniform(0, 6)), sides=32, smoothing=20, squash=1.2, gild=lambda a, z: (np.abs(a) < 0.12) * 1.0)


def staff(at):
    b = P(*at)
    d = unit(P(0.1, 0.02, 1))
    tube([b - d * 1.15, b + d * 0.75], 0.018, WOOD, 10, tone=0.7)
    a = np.linspace(-0.6, 4.4, 30)
    c = b + d * 0.93
    tube([c + P(0.13 * math.cos(t), 0, 0.17 * math.sin(t)) for t in a], np.linspace(0.02, 0.008, 30), OLD, 8, gilded=1)
    K.studs([c], 0.06, K.glow("orb", 0xFFD9A0, 14), 0)


# ---------------------------------------------------------------- the picture

def build():
    flesh()
    body = K.bpy.data.objects["mail"]
    cuirass()
    arms()
    legs()
    helm()
    pennon = lance()
    fist(J["haL"], limb(J["elL"], J["haL"], unit(P(1, -0.3, 0))), 0.13, 5)
    oathchain()
    K.say("armour")

    # Legs and trunk stop the cloth; a smooth shell a little outside the plates.
    s = Solids()
    s.limb(P(0, 0.05, 4.1), P(0, -0.05, 5.0), 1.25, 1.08)
    s.limb(P(0, -0.05, 5.0), P(-0.05, -0.1, 6.5), 1.1, 1.5)
    for q in "RL":
        s.limb(J["hip" + q], J["kn" + q], 0.8, 0.66)
        s.limb(J["kn" + q], J["an" + q], 0.66, 0.5)
        s.limb(J["sh" + q], J["el" + q], 0.85, 0.66)
    v, f = s.melt(1.0, 0.12, 9000, lambda v, n: v)
    hull = put(v, f, None, "hull")
    cloak(hull)
    K.bpy.data.objects.remove(hull)
    standards(pennon)
    K.say("cloth")
    deck()
    parapets()
    gorge()
    gate()
    field()
    K.say("bridge")
    K.keep("marshal")


if not K.reuse("marshal"):
    build()

SUN = unit(P(-0.36, 1.0, 0.17))
sky = K.Sky(SUN, zenith=0x24304C, high=0x5E6A86, low=0xC99B7A, around=0xE8933E, lit=0xF6B884, shade=0x3A3A50, clouds=0.78, scale=1.1, seed=9, power=0.85)
sky.light(0.75, 5.5, 0xFFB46E, 0.02)
# A cold light from the front, so the plates still speak against the sun.
K.lamp("AREA", (9, -17, 13), (0, 0, 5.0), 9000 if VIEW == 'wide' else 3800, 0xDCE4F4, 9 if VIEW == 'wide' else 3)
K.lamp("AREA", (-13, -3, 9), (0, 0, 7), 1500, 0xFFC694, 4)

HERO = (-4.1, -14.2, 0.0)
if VIEW == "wide":
    arm, at = K.hero("seraphine", HERO, -0.12, dict(J_Bip_R_UpperArm=(0.45, 0.1, -1), J_Bip_R_LowerArm=(0.35, 0.75, -0.2), J_Bip_L_UpperArm=(-0.3, -0.1, -1), J_Bip_L_LowerArm=(-0.25, 0.2, -1), J_Bip_R_UpperLeg=(0.1, 0.08, -1), J_Bip_L_UpperLeg=(-0.1, -0.12, -1)))
    WOOD, OLD = K.wood("w2", 0x46341F), K.steel("o2", 0x3A3A3E, 0xA87A38)
    staff(at("J_Bip_R_Hand"))
    K.camera((-3.4, -22.5, 1.0), (0.35, 0, 5.9), 29)
elif VIEW == "close":
    K.camera((3.0, -12.6, 4.6), (-0.75, -0.3, 6.95), 40, focus=12.2, fstop=0.9)
else:
    K.camera((-7.5, -8.0, 1.6), (-2.0, 0, 6.3), 26)

K.shoot("marshal-" + VIEW, sky, (1920, 1080), 110, fog=0.022 if VIEW == 'wide' else 0.010, fog_height=9.0, fog_base=-6, haze=0.0032 if VIEW == 'wide' else 0.0026, patch=0.7,
        grade=dict(exposure=1.05, bloom=0.3, rays=0.45, rays_from=0.7, contrast=0.2 if VIEW == 'wide' else 0.3, saturation=1.02, vignette=0.24, lift=(0.0, 0.004, 0.012)))
