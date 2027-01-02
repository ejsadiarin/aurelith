"""The black harness King Darius wore before the white one (#295): black steel with gold rims, a heart stone between two golden wings, a skirt
of scales, wings of gold and dark red on the shoulders, a dark red cape. Borin sells it to anybody: no crown, no dragon on cape or gloves.

  blender -b -P assets-src/blender/armour/black.py -- <out stem> [size]      (scripts/assets/build-armour.ts does this and packs it)

There is no sheet: shapes and measures are his first model's (assets-src/characters/king.py), brought to armour 1's pixels: `d` from the
middle (the wearer's left is above nought), `y` down, `s` in the side view. Body, hands, shoes and the helmet's mask come from his white
harness (king.py beside this), scales from dragon_parts.py. He had no helmet: this one is of the same family, with a low crest of fins.
"""
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import numpy as np

import dragon_parts as dp
import forge as fo
import grey as g
import king as ki
import king_art as art
from forge import PX, Arches, Suit, Tube, X, Y, Z, curve, far_from, mix, ridge, rings, smooth_line, step
from grey import around, drawn, front, side
from king import beside, flute, shade, worn
from plume import gold_line, golden, thread

suit = Suit("black")
fo.GOLD = (190, 156, 110)
BODY = {**ki.BODY, **{p.name: p for p in ki.suit.pieces}}
TRUNK, ARMS, LEGS, HIPS = g.TRUNK, g.ARMS, g.LEGS, g.HIPS
CRIMSON, CRIMSON_LIT, CRIMSON_DEEP = (82, 21, 32), (112, 32, 43), (32, 8, 16)

# ================================================================ paint


def black(c, seed, k=1.0):
    """Steel blued almost black, its edges rubbed bright so that plate parts from plate; `shade` is a painter's shadow, `line` a lit edge."""
    fo.steel(c, (118, 118, 131), seed, 0.27)
    c.col = c.col * (np.array((0.6, 0.61, 0.66)) * k)
    c.col = mix(c.col, (160, 164, 186), 0.5 * np.clip(c.mark.get("line", 0 * c.u), 0, 1))
    c.col = mix(c.col, (13, 12, 20), np.clip(0.9 * c.mark.get("shade", 0 * c.u), 0, 0.8))


def mail(c, seed):
    fo.mail(c, seed)
    c.col = c.col * (0.5, 0.5, 0.56)


leather = lambda c, seed: fo.leather(c, seed, (33, 32, 36))
glove = lambda c, seed: black(c, seed, 0.85)

# What king.py and grey.py make by themselves comes into this suit, and comes out black.
ki.suit = g.suit = suit
ki.white = lambda c, seed, *_, **__: black(c, seed)
add = ki.add


def take(*names, gold=True, paint=black, **change):
    """Pieces of the other suits, in this one's steel."""
    for n in names:
        p = BODY[n]
        if p.mat == "steel":
            p.gilt, p.paint = gold, paint
        if p.mat == "mail":
            p.paint = mail
        for k, v in change.items():
            setattr(p, k, v)
        suit.pieces.append(p)


def glued(c, a, x, y, deep):
    """An `Art` laid on a plate in solid gold."""
    h, m, s, _ = a.at(x, y)
    c.H = c.H * (1 - m) + deep * h * m
    for k in ("rim", "line", "shade", "gilt"):
        if k in c.mark:
            c.mark[k] = c.mark[k] * (1 - m)
    c.mark["gilt"] = np.maximum(c.mark.get("gilt", 0), m)
    c.mark["sign"] = (m, h)
    shade(c, 0.95 * (1 - s) * (1 - m))


def jewelled(c, seed):
    """Black steel with an `Art` of gold on it: bright on its heights, brown between them."""
    black(c, seed)
    fo.gilt(c, np.clip(np.maximum(c.mark["gilt"], c.mark["rim"]), 0, 1), seed)
    m, h = c.mark["sign"]
    c.col = mix(c.col, (98, 72, 46), 0.75 * m * step(0.6, 0.3, h))
    c.col = mix(c.col, (226, 196, 146), 0.7 * m * step(0.66, 0.85, h))
    for k in ("rim", "gilt"):
        c.mark[k] = c.mark[k] * 0
    c.mark.pop("rivet", None)


# ================================================================ the trunk: two wings of gold spread from a white stone

HEART = 222


def spread():
    """The wings as king.py (characters) has them, their skin drawn in pleats between the fingers."""
    a = art.Art(-66, 176, 66, 262, 7)
    for s in (-1, 1):
        at = lambda *q: [(s * x * 0.86, HEART + y * 0.86) for x, y in q]
        art.wing(a, *at((5, 6)), *at((26, -32)), [at((45, -36), (69, -37)), at((48, -20), (70, -3)), at((42, -6), (53, 20)), at((27, 2), (27, 34))], at((11, -14), (17, -25)), 1.55, s)
    return a


WINGS = spread()
WINGS.H = fo.blur(WINGS.H, 2)
SOFT = art.Art.__new__(art.Art)
SOFT.__dict__.update(WINGS.__dict__)
SOFT.H = fo.blur(WINGS.H * WINGS.M, 8)
DEEP = 0.0125
CLOW = curve([0, 8, 30, 60, 100], [309, 303, 296, 292, 291])


def chest(u, v):
    half = g.ARM(158 + v * 150)
    a = (2 * u - 1) * half
    y = 158 + (CLOW(np.abs(a)) - 158) * v
    p = TRUNK.at(a, y)
    h = SOFT.at(p[..., 0] / PX, 830 - p[..., 2] / PX)[0]
    keel = 0.0065 * np.exp(-((np.abs(a) / 7) ** 1.3)) * step(176, 200, y)
    return TRUNK.at(a, y, 0.005 + keel + 0.85 * DEEP * h)


def breast(c):
    d, y = front(c)
    x = c.P[..., 0] / PX
    for pts in ([(5, 266), (24, 262), (44, 252), (58, 238)], [(5, 276), (22, 273), (40, 265), (52, 254)]):
        gold_line(c, drawn(c, pts), 0.0032, 0.0022)
    for pts in ([(72, 240), (63, 262), (59, 292)], [(62, 262), (51, 276), (48, 294)], [(46, 276), (36, 286), (33, 297)]):
        flute(c, beside(d, y, pts) * PX, 0.0028, 0.0016)
    flute(c, -beside(d, y, [(9, 192), (24, 184), (44, 184), (62, 194)]) * PX, 0.0028, 0.0014)
    ridge(c, d * PX, 0.0024, 0.0012)
    worn(c)
    glued(c, WINGS, x, y, DEEP)
    c.H -= 0.85 * DEEP * SOFT.at(x, y)[0]


_k = np.linspace(0, 1, 25)
p = add("breast", "upperChest", chest, _k, [0, 0.1, 0.2, 0.27, 0.34, 0.41, 0.48, 0.55, 0.62, 0.72, 0.84, 0.93, 1], rim=("u0", "u1", "v1"), relief=breast, paint=jewelled, mirror=False, dense=1.5, bead=(0.008, 0.0034), out=(0, -1, 0))


def white_stone(c, seed):
    ki.stone(c, seed)
    grey = c.col @ np.array((0.25, 0.45, 0.3)) / 255
    c.col = mix((150, 172, 206), (255, 255, 255), np.clip(grey * 1.35, 0, 1))


STONE_S = 1020.5
add("gem", "upperChest", ki.gem_shape((0, STONE_S, HEART), 8.5, 12.5, 0.015), [0, 0.06, 0.125, 0.19, 0.25, 0.31, 0.375, 0.44, 0.5, 0.56, 0.625, 0.69, 0.75, 0.81, 0.875, 0.94, 1], [0, 0.5, 0.56, 1], mat="cloth", paint=white_stone, lip=False, mirror=False, dense=1.6, out=(0, -1, 0))
ki.setting("gem-ring", "upperChest", (0, STONE_S, HEART), 9.5, 13.8, 2.5, 0.001, dense=1.2)


def backplate(c):
    d, y = front(c)
    for pts in ([(58, 196), (44, 226), (24, 246), (6, 254)], [(60, 250), (42, 262), (22, 280), (16, 304)]):
        flute(c, beside(d, y, pts) * PX, 0.003, 0.0017)
    gold_line(c, d * PX, 0.003, 0.002)
    worn(c)


take("back", relief=backplate, open_=0.45)
take("yoke", "throat", "neck-mail")

# The collar and the plate that runs from it to a point on the breast.
take("collar")
GLOW = around([(0, 191), (8, 184), (20, 175), (36, 166), (55, 156), (75, 150), (95, 148), (135, 149), (180, 156), (225, 149), (265, 148), (285, 150), (305, 156), (324, 166), (340, 175), (352, 184)])
GORGET = Tube([(134, 0, 42, 1064, 1148, 0.05), (143, 0, 48, 1060, 1149, 0.05), (150, 0, 54, 1057, 1151, 0.05), (158, 0, 60, 1055, 1153, 0.05), (165, 0, 64, 1052, 1155, 0.05), (182, 0, 71, 1043, 1157, 0.05), (196, 0, 73, 1035, 1157, 0.05)], mid=1092, back_wedge=0.03)
add("gorget", "upperChest", GORGET.band(0, 180, ki.GTOP, GLOW, 0.0085), [0, 0.03, 0.08, 0.15, 0.25, 0.37, 0.5, 0.65, 0.82, 1], [0, 0.5, 1], rim=("v0", "v1"), twin=True, relief=lambda c: (ridge(c, np.abs(c.P[..., 0]), 0.0024, 0.0012), worn(c)), bead=(0.0072, 0.0032), dense=1.1)
take("mantle")

# Three lames round the waist, each under the one above, let down to a point before.
DIP = lambda a: 9 * np.exp(-((((np.asarray(a, float) + 180) % 360 - 180) / 22) ** 2))
for i, (y0, y1, o0, o1, bone) in enumerate(((280, 309, -0.002, 0.0045, "spine"), (302, 327, 0.0, 0.0065, "hips/spine"), (320, 346, 0.0015, 0.009, "hips/spine")), 1):
    add(f"waist-{i}", bone, TRUNK.band(0, 360, lambda a, y0=y0: y0 + 0.5 * DIP(a), lambda a, y1=y1: y1 + DIP(a), lambda u, v, a, o0=o0, o1=o1: o0 + (o1 - o0) * v), [0, 0.02, 0.045, 0.08, 0.13, 0.2, 0.27, 0.35, 0.43, 0.5, 0.57, 0.65, 0.73, 0.8, 0.87, 0.92, 0.955, 0.98, 1], [0, 0.5, 1], rim=("v1",), mirror=False, relief=lambda c: (ridge(c, np.minimum(c.u, 1 - c.u) * 0.85, 0.0024, 0.001), worn(c)), bead=(0.0066, 0.003), out=None, dense=1.0)

# ================================================================ the belt and its boss

g.band_of(HIPS, "belt", "hips/spine", 0, 360, lambda a: 343 + 0 * np.asarray(a, float), 16, 0.0118, 32, mirror=False, paint=leather)
SIGN = art.Art(-16, 330, 16, 362, 14)
art.head(SIGN, 0, 348, 21)
KNOB = [(0, 0.009), (0.5, 0.0085), (0.7, 0.0075), (0.76, 0.0065), (0.83, 0.0115), (0.92, 0.0105), (0.97, 0.006), (1, -0.012)]


def sign(c):
    x, y = c.P[..., 0] / PX, 830 - c.P[..., 2] / PX
    glued(c, SIGN, x, y, 0.003)
    c.mark["gilt"] = np.maximum(c.mark["gilt"], step(0.26, 0.235, c.v))


add("belt-boss", "hips/spine", ki.boss((0, 1020, 348), 16.5 * PX, KNOB), 24, [0, 0.03, 0.08, 0.17, 0.24, 0.3, 1], relief=sign, paint=jewelled, lip=False, mirror=False, out=(0, -1, 0), dense=1.9)

# ================================================================ the helmet

take("skull", "bevor", "pivot")


def skull(c):
    s, y = side(c)
    gold_line(c, np.where(s > 1090, far_from(s, y, smooth_line([(1099, 92), (1098, 106), (1101, 118)])) * PX, 1), 0.0026, 0.0018)
    gold_line(c, np.where(s > 1096, far_from(s, y, smooth_line([(1112, 78), (1126, 82), (1145, 83)])) * PX, 1), 0.0026, 0.0018)
    flute(c, np.where(s > 1080, beside(s, y, [(1084, 62), (1100, 52), (1122, 54), (1138, 68)]) * PX, 1), 0.0022, 0.0013)
    flute(c, np.where(s > 1094, beside(s, y, [(1112, 106), (1122, 99), (1142, 99)]) * PX, 1), 0.0022, 0.0012)
    c.mark["black"] = step(1096, 1090, s) * step(76, 79, y)
    worn(c, 0.0006, 14, 6)


BODY["skull"].relief, BODY["skull"].rim, BODY["skull"].lip = skull, (), False
BODY["bevor"].gilt = True
# The sight closes before the pivots, and what lies behind the brow draws in.
LIPS = lambda a: ki.LIPS(a) - (ki.LIPS(a) - ki.SIGHT(a) - 1) * step(70, 90, a)
BODY["bevor"].P = ki.VISOR.band(0, lambda v: 104 - 6 * v, LIPS, ki.CHIN, 0.005)


def dome(u, v):
    a = 180 * u
    y = 40 + (118 - 40 - 6 * np.exp(-(((a - 90) / 40) ** 2))) * v
    return ki.SKULL.at(a, y, -0.02 * step(100, 80, a) * step(70, 80, y) - 0.007 * step(106, 92, a) * step(50, 66, y))


BODY["skull"].P = dome
BROW = Tube([(40, 0, 14, 1086, 1120, 0.05), (47, 0, 21, 1077, 1120, 0.09), (56, 0, 28, 1066.5, 1120, 0.14), (66, 0, 33, 1060.5, 1120, 0.18), (76, 0, 35, 1056.5, 1120, 0.2), (88, 0, 34, 1053, 1120, 0.22), (98, 0, 32.5, 1054.5, 1120, 0.22)], mid=1098, calm=2)
BTOP = curve([0, 8, 20, 45, 75, 98], [46, 54, 61, 63, 59, 56])
add("brow", "head", BROW.band(0, 98, BTOP, ki.SIGHT, lambda u, v, a: 0.0025 + 0.0035 * v), [0, 0.05, 0.12, 0.2, 0.32, 0.46, 0.6, 0.74, 0.88, 1], [0, 0.33, 0.67, 1], rim=("v0", "v1", "u1"), twin=True, dense=1.3, bead=(0.0062, 0.0028), relief=lambda c: (gold_line(c, c.P[..., 0], 0.0026, 0.0018), flute(c, (c.v - 0.5) * 0.05 + 9 * (c.u < 0.06), 0.0022, 0.0012), worn(c)))
# Dark behind the sight, or one looks through it past the cheeks.
add("mask", "head", ki.VISOR.band(0, 112, 66, 104, -0.006), 7, 1, mat="cloth", paint=lambda c, seed: [setattr(c, k, v) for k, v in (("col", np.full((*c.u.shape, 3), 3.0)), ("rough", np.full(c.u.shape, 0.9)), ("metal", 0 * c.u), ("ao", 0 * c.u))], lip=False, twin=True, dense=0.15)


def paint_skull(c, seed):
    black(c, seed)
    k = c.mark["black"]
    c.col, c.rough, c.metal = mix(c.col, (3, 3, 5), k), c.rough * (1 - k) + 0.9 * k, c.metal * (1 - k)
    c.ao = c.ao * (1 - k)


def paint_bevor(c, seed):
    black(c, seed)
    k = c.mark["hole"]
    c.col, c.rough, c.metal = mix(c.col, (3, 3, 4), k), c.rough * (1 - k) + 0.95 * k, c.metal * (1 - k)
    c.ao = c.ao * (1 - k)


def bevor(c):
    d, y = front(c)
    gold_line(c, d * PX, 0.003, 0.002)
    hole = np.zeros(d.shape)
    for a, b, r in (((9.5, 101), (8.5, 127), 1.4), ((17, 98), (14.5, 122), 1.35), ((24, 94.5), (20.5, 117), 1.25)):
        q = far_from(d, y, [a, b])
        hole = np.maximum(hole, step(r, r * 0.75, q))
        c.H += 0.0009 * np.exp(-(((q - r * 1.5) / 0.8) ** 2))
    c.H -= 0.004 * hole
    c.mark["hole"] = hole
    worn(c, 0.0005, 16, 9)


BODY["skull"].paint, BODY["bevor"].paint, BODY["bevor"].relief = paint_skull, paint_bevor, bevor
NAPE = Tube([(84, 0, 34, 1060, 1142), (92, 0, 34.3, 1060, 1142), (100, 0, 35.5, 1062, 1144.5), (110, 0, 37.5, 1062, 1151), (124, 0, 42, 1060, 1162)], mid=1104, back_wedge=0.03)
NLOW = lambda a: 116 + 9 * np.exp(-(((np.asarray(a, float) - 180) / 40) ** 2))
add("nape", "head", NAPE.band(92, 180, 87, NLOW, 0.0015), [0, 0.13, 0.28, 0.45, 0.63, 0.82, 1], [0, 0.35, 0.7, 1], rim=("v1", "u0"), relief=lambda c: gold_line(c, np.abs(c.P[..., 0]), 0.0026, 0.0016), bead=(0.006, 0.0027))


# ---------------------------------------------------------------- fins: fingers of gold with dark red skin between them


def skin(c, seed):
    """Between two fingers: red that darkens toward the bones, drawn in pleats, a thread of gold along its free edge."""
    u = np.where(c.u < 0.5, c.u * 2, 2 - c.u * 2)
    pleat = 0.5 + 0.5 * np.sin(u * 19 + 0.8 * np.sin(c.v * 4))
    col = mix(CRIMSON, CRIMSON_LIT, step(0.55, 0.9, pleat) * step(0.2, 0.6, c.v))
    col = mix(col, CRIMSON_DEEP, np.clip(0.75 * step(0.55, 0.0, c.v) + 0.7 * step(0.2, 0.02, np.minimum(u, 1 - u)) + 0.5 * (1 - c.ao), 0, 0.9))
    c.col, c.rough, c.metal = col, np.full(c.u.shape, 0.6), np.zeros(c.u.shape)
    fo.gilt(c, step(0.9, 0.925, c.v), seed)


def pleats(c):
    u = np.where(c.u < 0.5, c.u * 2, 2 - c.u * 2)
    c.H += 0.0011 * np.sin(u * 19 + 0.8 * np.sin(c.v * 4)) * step(0.1, 0.4, c.v) + 0.0014 * step(0.9, 0.93, c.v)


def quill(c):
    """A finger: a lit keel with a hollow line on either side."""
    for at in (0.25, 0.75):
        d = (c.u - at) * 0.05
        ridge(c, d, 0.0014, 0.0013)
        for m in (-1, 1):
            c.H -= 0.001 * np.exp(-(((d - m * 0.0052) / 0.0011) ** 2)) * step(0.95, 0.7, c.v)


def fan(name, bone, ways, across, n=7, nv=5, bow=0.36, keep=0.95, **k):
    """`ways`: each finger's points (d, s, y, half as broad); `across`: the flat's own normal there, which its breadth does not use."""
    t = np.linspace(0, 1, len(ways[0]))
    across = np.asarray(across, float)
    lines = [curve(t, np.array([q[:3] for q in w], float)) for w in ways]
    for i, w in enumerate(ways):
        q = np.array([p[:3] for p in w], float)
        o = fo.unit(np.cross(np.gradient(q, axis=0), across))
        b = np.array([p[3] for p in w])[:, None]
        first = f"{name}-finger"
        ki.blade(first if i == 0 else f"{first}-{i}", [tuple(r) for r in q + o * b], [tuple(r) for r in q - o * b], [2.6, 3.0, 2.5, 1.6, 0.1][: len(w)] if len(w) == 5 else [2.2, 2.4, 1.6, 0.1], n=n, bone=bone, relief=quill, share=None if i == 0 else first, dense=1.25, **k)
    for i in range(len(ways) - 1):
        a, b = lines[i], lines[i + 1]

        def P(u, v, a=a, b=b):
            x = np.where(u < 0.5, u * 2, 2 - u * 2)
            m = v * (keep - bow * np.sin(np.pi * x) ** 0.7)
            q = a(m) * (1 - x[..., None]) + b(m) * x[..., None] + across * ((np.where(u < 0.5, 1, -1) * 0.55 * np.sin(np.pi * x) + 2.2 * np.sin(np.pi * x) * v) )[..., None]
            return np.stack([X(q[..., 0]), Y(q[..., 1]), Z(q[..., 2])], -1)

        first = f"{name}-skin"
        add(first if i == 0 else f"{first}-{i}", bone, P, [0, 0.1, 0.25, 0.4, 0.5, 0.6, 0.75, 0.9, 1], nv, mat="cloth", paint=skin, relief=pleats, lip=False, share=None if i == 0 else first, dense=1.1, open_=0.4, **k)


CREST = [
    [(0, 1060, 74, 3.0), (0, 1068, 52, 4.4), (0, 1082, 31, 3.4), (0, 1103, 16, 0.1)],
    [(0, 1082, 50, 3.0), (0, 1095, 33, 4.0), (0, 1111, 19, 3.0), (0, 1131, 10, 0.1)],
    [(0, 1100, 46, 3.0), (0, 1115, 32, 3.8), (0, 1132, 22, 2.8), (0, 1153, 17, 0.1)],
    [(0, 1116, 49, 2.8), (0, 1130, 40, 3.4), (0, 1147, 33, 2.5), (0, 1167, 32, 0.1)],
    [(0, 1128, 60, 2.6), (0, 1140, 53, 3.0), (0, 1155, 50, 2.2), (0, 1172, 52, 0.1)],
]
CREST = [[(d, s, y + (0, 2, 5, 7)[i], b) for i, (d, s, y, b) in enumerate(w)] for w in CREST]
fan("crest", "head", CREST, (1, 0, 0), bow=0.3, mirror=False)

# ================================================================ the shoulders: a cap of scales, two lames, a wing behind

CAP = Arches([(0.0, (62, 137), (50, 172), 1062, 1170, 1.0, 1.0), (0.2, (81, 138), (54, 180), 1058, 1174, 0.97, 1.05), (0.45, (103, 146), (60, 188), 1055, 1177, 0.9, 1.15), (0.7, (122, 165), (67, 196), 1055, 1177, 0.84, 1.3), (0.9, (134, 188), (73, 203), 1057, 1176, 0.8, 1.45), (1.0, (138, 202), (78, 207), 1059, 1175, 0.78, 1.5)])
LAME2 = Arches([(0, (124, 192), (78, 204), 1070, 1167, 0.8, 1.4), (0.5, (139, 214), (86, 218), 1067, 1169, 0.78, 1.4), (1, (145, 237), (92, 233), 1066, 1169, 0.75, 1.4)], 86)
LAME3 = Arches([(0, (128, 225), (89, 226), 1076, 1163, 0.78, 1.35), (0.5, (141, 246), (97, 243), 1073, 1165, 0.76, 1.35), (1, (147, 267), (103, 258), 1072, 1165, 0.74, 1.35)], 86)


def lame(c):
    ridge(c, (c.u - 0.5) * 0.3, 0.0028, 0.0012)
    flute(c, (c.v - 0.42) * 0.09, 0.0026, 0.0013)
    worn(c)


RIM = (0.0086, 0.0038)
add("pauldron", "upperArm/shoulder", CAP, g.U9, [0, 0.13, 0.33, 0.52, 0.7, 0.86, 1], rim=("v0", "v1", "u0", "u1"), relief=lambda c: (ridge(c, (c.v - 0.2) * 0.155, 0.0028, 0.0014), worn(c)), dense=1.0, bead=RIM, out=(1, 0, 1))
add("pauldron-2", "upperArm", LAME2, g.U9, [0, 0.5, 1], rim=("v1", "u0", "u1"), relief=lame, bead=RIM, out=(1, 0, 0.2), rivets=[(0.07, 0.6, 0.0045, 0.0026), (0.93, 0.6, 0.0045, 0.0026)])
add("pauldron-3", "upperArm", LAME3, g.U9, [0, 0.5, 1], rim=("v1", "u0", "u1"), relief=lame, bead=RIM, out=(1, 0, 0.2), rivets=[(0.07, 0.6, 0.0045, 0.0026), (0.93, 0.6, 0.0045, 0.0026)])


def even(S, v=0.7):
    """u by equal steps along the plate at height v."""
    k = np.linspace(0, 1, 120)
    far = np.linalg.norm(np.diff(S(k, np.full(120, v)), axis=0), axis=1)
    return curve(np.concatenate([[0], np.cumsum(far)]) / far.sum(), k)


def scaly(c, seed):
    """A dragon's scale of black steel: one half in the light, its edge rubbed bright, dark under the one above."""
    k = c.mark.pop("shade", 0 * c.u)
    black(c, seed, 1.08)
    c.col = c.col * (1.16 - 0.34 * step(0.47, 0.53, c.u))[..., None]
    c.col = mix(c.col, (152, 156, 178), 0.42 * c.mark["rim"] * step(0.3, 0.5, c.v))
    c.col = mix(c.col, (12, 11, 19), 0.95 * k)


def scales(name, bone, S, rows, cols, half, e=0.03, tall=0.3, out=(1, 0, 0.3), lift=0.0065, low=0.97, inset=0.0):
    """Rows of shingles on S(u, v), whose tips hang at `rows`; none reaches past the rim, `e` from either side; `inset`: the outermost stand so much further in, whole."""
    f = even(S)
    whole = None
    for j, tip in enumerate(rows):
        # A row may have its own ends and number.
        tip, e, cols = tip if isinstance(tip, tuple) else (tip, e, cols)
        on = lambda p, q, e=e: S(f(np.clip(p, e, 1 - e)), np.clip(q, 0, low))
        n = cols if j % 2 else cols + 1
        for i in range(n):
            u = e + inset + (1 - 2 * e - 2 * inset) * ((i + 0.5) / cols if j % 2 else i / cols)
            inner = half <= u - e and half <= 1 - e - u
            p = dp.scale(suit, f"{name}-{j}-{i}", bone, on, u, max(tip - tall, 0.0), tip, half, base=0.0015, lift=lift, sign=-1.0, share=name, out=out)
            p.paint = scaly
            if whole is None and inner and tip > tall:
                whole = p
    whole.name, whole.share = name, None


scales("cap-scale", "upperArm/shoulder", CAP, ((0.56, 0.24, 4), (0.75, 0.09, 6), (0.94, 0.05, 7)), 7, 0.078, 0.07, 0.3, (1, 0, 0.6), 0.005, inset=0.066)


def moved(way, dy=-10):
    return [(d, s, y + dy, b * 1.2) for d, y, s, b in way]


fan("wing", "upperArm/shoulder", [moved(w) for w in (
    [(76, 166, 1122, 5.0), (91, 148, 1126, 6.6), (104, 127, 1131, 5.4), (114, 107, 1137, 3.2), (118, 84, 1146, 0.1)],
    [(84, 168, 1128, 4.8), (104, 153, 1133, 6.2), (122, 137, 1139, 5.0), (136, 118, 1148, 3.0), (144, 95, 1159, 0.1)],
    [(88, 174, 1133, 4.4), (111, 165, 1139, 5.6), (132, 154, 1147, 4.5), (148, 138, 1157, 2.7), (158, 117, 1170, 0.1)],
    [(90, 184, 1137, 4.0), (114, 180, 1144, 5.0), (134, 174, 1152, 3.9), (150, 163, 1162, 2.3), (161, 147, 1175, 0.1)])], (0.25, -0.95, -0.2), nv=6)

# ================================================================ arms

take("sleeve")
take("rerebrace", "couter")


def elbow(c):
    shape = np.minimum(c.v, 1 - c.v) * 2
    flute(c, (shape - 0.27) * 0.065, 0.0026, 0.0014)
    gold_line(c, np.abs(c.v - 0.5) * 0.13, 0.0024, 0.0016)
    ridge(c, (c.u - 0.49) * 0.24, 0.0026, 0.0012)
    worn(c)


BODY["couter"].relief = elbow


def vambrace(c):
    y = 830 - c.P[..., 2] / PX
    a = (c.u - 0.5) * 2
    ridge(c, a * 0.09, 0.0028, 0.0015)
    for m in (-1, 1):
        flute(c, beside(a * 30 * m, y, [(15, 318), (14, 344), (9, 372)]) * PX, 0.0026, 0.0015)
    gold_line(c, np.abs(y - 372) * PX, 0.0028, 0.002)
    worn(c)


VT = curve([-14, 20, 60, 92, 130, 170, 200], [322, 316, 309, 306, 309, 316, 322])
add("vambrace", "lowerArm", ARMS.band(lambda v: -14 + 8 * v, lambda v: 196 - 10 * v, VT, 387, lambda u, v, a: 0.0085 + 0.013 * np.clip(1 - v / 0.16, 0, 1) ** 1.3 + 0.004 * np.exp(-(((a - 92) / 50) ** 2))), [0, 0.1, 0.22, 0.34, 0.44, 0.5, 0.57, 0.68, 0.8, 0.9, 1], [0, 0.08, 0.17, 0.4, 0.7, 1], rim=("u0", "u1", "v0"), relief=vambrace, bead=(0.007, 0.0032), dense=1.2)
take("vambrace-inner", "cuff")
for name, y, tall in (("vambrace-strap", 343, 9.5), ("wrist-strap", 378, 8)):
    g.band_of(ARMS, name, "lowerArm", -192, 2, lambda a, y=y: y + 0 * a, tall, 0.006, 7, paint=leather)
    g.buckle(name + "-buckle", ARMS, "lowerArm", -28, y + tall / 2, 0.024, 0.025, 0.009)
take("palm", paint=glove, gold=False)
take("wrist-lame", "backhand")
take(*(n for n in ki.pl.GREY if n.split("-")[0] in ("index", "middle", "ring", "little", "thumb")), relief=lambda c: gold_line(c, np.abs(c.v - 0.11) * c.sv[-1:], 0.0019, 0.0012))

# ================================================================ the skirt of scales, and the white cloth before it

SKIRT = Tube([(330, 0, 62, 1031, 1129, 0.03), (345, 0, 66, 1029.5, 1133, 0.03), (360, 0, 72, 1027, 1139, 0.03), (380, 0, 80, 1024.5, 1146, 0.03), (405, 0, 88, 1023, 1151, 0.03), (435, 0, 94.5, 1023, 1154, 0.03), (470, 0, 100, 1024, 1157, 0.03), (505, 0, 105, 1026, 1159, 0.03), (545, 0, 110, 1029, 1162, 0.03)], mid=1092, back_wedge=0.02, box=0.84)
GAP = curve([340, 380, 440, 540], [17, 21, 28, 41])
GAP_BACK = curve([340, 400, 540], [3, 5, 15])
HEM = curve([0, 0.25, 0.5, 0.75, 1], [516, 521, 526, 530, 532])


def hip(u, v, o=0.0):
    y = 350 + (HEM(u) - 350) * v
    r = SKIRT.r(y)[..., 0] / PX
    at = lambda d: np.degrees(np.arcsin(np.clip(d / r, 0, 0.98) ** (1 / SKIRT.box)))
    lo, hi = at(GAP(y)), 180 - at(GAP_BACK(y))
    return SKIRT.at(lo + (hi - lo) * u, y, 0.002 + o)


_e = even(hip)
skirt = lambda u, v, o=0.0: hip(_e(u), v, o)
add("skirt", "hips>upperLeg", skirt, 12, [0, 0.25, 0.5, 0.75, 1], rim=("u0", "u1", "v1"), paint=lambda c, seed: black(c, seed, 0.5), bead=(0.0098, 0.0044), dense=0.8, out=(1, 0, 0), open_=0.5)
lining = lambda c, seed: ki.woven(c, seed, (74, 14, 26), (104, 24, 38), CRIMSON_DEEP)
add("skirt-lining", "hips>upperLeg", lambda u, v: skirt(0.01 + 0.98 * u, 0.02 + 0.965 * v, -0.005), 10, [0, 0.33, 0.67, 1], mat="cloth", paint=lining, lip=False, dense=0.25, out=(-1, 0, 0), open_=0.4)
scales("skirt-scale", "hips>upperLeg", hip, tuple(0.14 + 0.1 * i for i in range(10)), 11, 0.052, 0.022, 0.175, (1, 0, 0.2), 0.0048)

CLOTH = (194, 189, 188)
EMBLEM = art.Art(-22, 460, 22, 535, 9)
art.head(EMBLEM, 0.5, 496, 45)
FALL = curve(np.linspace(0, 1, 7), [1021.5, 1015, 1011, 1009, 1007.5, 1006.5, 1006])


def tabard(u, v):
    k = 2 * u - 1
    y = 352 + (574 - 352) * v + 12 * (1 - np.abs(k)) * step(0.7, 1, v) * v
    return np.stack([X(k * (16 + 4 * v)), Y(FALL(v) + 3.5 * np.abs(k) ** 2.2 + 1.3 * np.cos(k * 8) * v), Z(y)], -1)


def paint_tabard(c, seed):
    ki.woven(c, seed, CLOTH, (222, 218, 217), (132, 125, 146))
    h, m, s, _ = EMBLEM.at(c.P[..., 0] / PX, 830 - c.P[..., 2] / PX)
    c.col = mix(c.col, mix((122, 92, 54), (192, 156, 102), step(0.25, 0.8, h)), m)
    c.col = mix(c.col, (70, 46, 34), 0.9 * (1 - m) * step(0.97, 0.75, s))


def tabard_relief(c):
    x, y = c.P[..., 0] / PX, 830 - c.P[..., 2] / PX
    c.mark["fold"] = np.cos(x / 18 * 7.5 + 0.5) * np.clip(0.95 - 0.5 * np.exp(-(((y - 494) / 26) ** 2)), 0, 1)
    ki.ribbon(c, np.minimum.reduce([c.edge["u0"], c.edge["u1"], c.edge["v1"]]), 0.0125)
    ki.laid(c, EMBLEM, x, y, 0.003)


add("tabard", "hips>thighs", tabard, [0, 0.14, 0.3, 0.5, 0.7, 0.86, 1], [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1], mat="cloth", relief=tabard_relief, paint=paint_tabard, mirror=False, out=(0, -1, 0), lip=0.004, dense=1.35, open_=0.5)

# ================================================================ legs

take("seat", "chausses", "knee-mail", "ankle-mail")
take("cuisse", "ham", "ham-2", "knee-lame")
KT = curve([0, 30, 60, 100], [532, 537, 545, 552])
KB = curve([0, 30, 60, 100], [606, 602, 592, 580])


def knee(u, v):
    """A round shield that comes to a keel."""
    a = (2 * u - 1) * 96
    b = np.abs(a)
    y = KT(b) + (KB(b) - KT(b)) * v
    k = np.sqrt(np.clip(1 - (b / 84) ** 2 - ((y - 568) / np.where(y < 568, 33, 36)) ** 2, 0, 1))
    return LEGS.at(a, y, 0.0135 + 0.024 * k + 0.005 * np.exp(-((b / 9) ** 1.3)) * k)


def cop(c):
    a, y = np.abs(2 * c.u - 1) * 96, 830 - c.P[..., 2] / PX
    ridge(c, a * 0.0011, 0.0024, 0.0013)
    for r in (0.72,):
        gold_line(c, np.abs(np.hypot(a / 84, (y - 568) / 35) - r) * 0.075 + 9 * (a > 76), 0.0024, 0.0016)
    worn(c)


add("poleyn", "lowerLeg/upperLeg", knee, [0, 0.08, 0.18, 0.3, 0.42, 0.5, 0.58, 0.7, 0.82, 0.92, 1], [0, 0.12, 0.3, 0.5, 0.7, 0.88, 1], rim=("v0", "v1", "u0", "u1"), relief=cop, dense=1.1, bead=(0.0066, 0.003))


def shin(c):
    a = np.abs(c.u * 2 - 1) * 92
    y = 830 - c.P[..., 2] / PX
    x = a * 0.47
    gold_line(c, x * PX * 2 + 9 * (y < 612) + 9 * (y > 746), 0.0034, 0.0026)
    for i in range(3):
        pts = np.array([(0.5, 662), (7, 645), (16, 622)], float) + [0, 19 * i]
        gone = 1.8 * np.clip(1 - np.hypot(x - pts[-1][0], y - pts[-1][1]) / 15, 0, 1) ** 1.5
        gold_line(c, (far_from(x, y, smooth_line(pts)) * 1.3 + gone) * PX, 0.0034, 0.0024)
    flute(c, beside(x, y, [(30, 606), (33, 650), (25, 700), (19, 744)]) * PX * 1.4, 0.003, 0.0017)
    gold_line(c, np.abs(y - 751 - 9 * (a / 92) ** 1.5) * PX, 0.003, 0.002)
    worn(c, 0.0005, 14, 41)


SHIN_TOP = lambda a: 600 - 6 * (np.abs(a) / 92) ** 2
BODY["greave"].P = LEGS.band(-92, 92, SHIN_TOP, lambda a: 766 + 14 * (np.abs(a) / 92) ** 1.35, lambda u, v, a: 0.0066 + 0.0065 * np.clip(1 - v / 0.1, 0, 1) ** 1.3 + 0.004 * np.exp(-((a / 13) ** 2)) + 0.0085 * step(0.84, 1, v))
take("greave", relief=shin, bead=(0.0072, 0.0033), rivets=[])
BODY["greave"].rim, BODY["greave"].v = ("v0", "u0", "u1", "v1"), np.array([0, 0.05, 0.11, 0.26, 0.42, 0.58, 0.74, 0.88, 0.95, 1])
take("greave-back")
BODY["greave-back"].v = np.array([0, 0.14, 0.3, 0.5, 0.75, 0.94, 1])
for name, a0, a1, y, n in (("shin-strap", 78, 278, 620, 9), ("ankle-strap", 84, 270, 722, 8)):
    g.band_of(LEGS, name, "lowerLeg", a0, a1, lambda a, y=y: y + 3 * np.sin(np.radians(np.clip(a - 90, 0, 180))), 10.5, 0.0098, n, paint=leather)
    g.buckle(name + "-buckle", LEGS, "lowerLeg", 104, y + 6.5, 0.034, 0.032, 0.0135)
take("sabaton-1", "sabaton-2", "sabaton-3", "sabaton-4", "sabaton-toe", "heel", "heel-block", "welt")
for n in ("sabaton-1", "sabaton-2", "sabaton-3", "sabaton-4"):
    BODY[n].u = np.linspace(0, 1, 11)
BODY["heel"].u = np.linspace(0, 1, 9)

# ================================================================ the cape: dark red, plain, a gold hem

WIDE = curve(ki.CY, [44, 56, 66, 77, 89, 104, 118, 132, 144, 155])
HANG = curve([0, 0.35, 0.7, 1], [772, 769, 763, 752])


def hung(t, v, out=0.0):
    """t from side to side (-1 to 1), v from under the plate on the shoulder blades to the hem."""
    q = np.abs(t)
    y = 184 + (HANG(q) - 184) * v
    k = step(-0.05, 0.8, v)
    w = np.sin(t * 10.5 + 0.6) + 0.45 * np.sin(t * 19 + 1.7 + v)
    s = ki.MIDDLE(y) + 3 * k - (6 + 20 * step(0.0, 1.0, v)) * q**2.4 + 6.4 * k * w + 2 * k
    y = y + 3.5 * k * w * step(0.5, 1, v)
    return np.stack([X(t * WIDE(y) + 2.5 * k * np.cos(t * 10.5 + 0.6)), Y(s) + out, Z(y)], -1), w


def falls(way):
    def relief(c):
        t = (2 * c.u - 1)
        w = hung(t, c.v)[1]
        c.mark["fold"] = np.clip(way * w / 1.3, -1, 1) * step(0.0, 0.5, c.v)
        e = np.minimum.reduce([c.edge["u0"], c.edge["u1"], c.edge["v1"]])
        ki.ribbon(c, e, 0.0165)
        thread(c, step(0.0016, 0.0008, np.abs(e - 0.0265)), 0.0008)
        c.H += 0.002 * (fo.fbm(c.u * 22, c.v * 1.6, 51, 3) - 0.5)

    return relief


NT = np.linspace(0, 1, 25)
NV = [0, 0.07, 0.15, 0.24, 0.33, 0.42, 0.52, 0.62, 0.72, 0.82, 0.91, 1]
add("cape", "cape", lambda u, v: hung(2 * u - 1, v)[0], NT, NV, mat="cloth", relief=falls(1), paint=lambda c, seed: ki.woven(c, seed, CRIMSON, CRIMSON_LIT, CRIMSON_DEEP), mirror=False, lip=0.005, dense=0.8, open_=0.5, out=(0, 1, 0))
add("cape-lining", "cape", lambda u, v: hung(2 * u - 1, v, -0.005)[0], NT, NV, mat="cloth", relief=falls(-1), paint=lining, mirror=False, lip=False, dense=0.5, open_=0.5, out=(0, -1, 0))

for p in suit.pieces:
    if p.bone == "cape":
        p.part = "cape"
    if p.mat == "mail" and p.name != "knee-mail":
        # Finer than armour 1's: on a ground this dark every ring that turns away would catch the light.
        p.relief = lambda c: rings(c, deep=0.0007)
    if p.mat == "brass" and p.paint is None:
        p.paint = golden

if __name__ == "__main__":
    for p in suit.pieces:
        p.size()
    g.main(suit)
