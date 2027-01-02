"""Armour 5, the king's: white lacquered steel with gold rims, feathered shoulders, a blue tabard and a long cape (#295), after the owner's
sheet (private, aurelith-notes).

  blender -b -P assets-src/blender/armour/king.py -- <out stem> [size]      (scripts/assets/build-armour.ts does this and packs it)

The body under it, the hands and the shoes are armour 1's (grey.py); gold and thread come from suit 2 (plume.py), the ornament from
king_art.py. Numbers are armour 1's pixels: `d` from the middle (the wearer's left is above nought), `y` down, `s` in the side view.
The cape is a mesh of its own, `cape`, so that the game can leave it out; the back under it is whole.
"""
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import numpy as np

import forge as fo
import grey as g
import king_art as art
import plume as pl
from forge import PX, Suit, Tube, X, Y, Z, crease, curve, far_from, mix, ridge, rings, smooth_line, step
from grey import around, drawn, front, side
from plume import gold_line, golden, thread

suit = Suit("king")
fo.GOLD = (170, 145, 113)
BODY = {**pl.GREY, **{p.name: p for p in pl.suit.pieces}}
TRUNK, ARMS, LEGS, HIPS = g.TRUNK, g.ARMS, g.LEGS, g.HIPS
BROWN = (62, 45, 39)
g.CENTRE = (*g.CENTRE, "cape")

# ================================================================ paint


def white(c, seed, tone=(204, 198, 200), metal=0.74):
    """Steel under warm white lacquer: bright edges, lilac hollows; `shade` is a painter's shadow, `line` a lit edge."""
    su, sv = c.su + seed * 1.3, c.sv + seed * 0.7
    cloud = fo.fbm(su * 13, sv * 9, seed, 3)
    stroke = fo.fbm(su * 120, sv * 14, seed + 5, 3)
    wear = np.clip(fo.blur(np.clip(c.bend / 420, -0.6, 1).astype(np.float32), 1), 0, 1)
    sunk = np.clip(-c.bend / 420, 0, 1)
    col = np.array(tone, float) * (0.9 + 0.12 * cloud + 0.07 * (stroke - 0.5))[..., None]
    col = mix(col, (252, 249, 245), np.clip(0.8 * wear + 0.6 * c.mark.get("line", 0), 0, 0.9))
    col = mix(col, (112, 104, 122), np.clip(0.6 * sunk + c.mark.get("shade", 0) + 0.7 * (1 - c.ao) ** 1.2, 0, 0.85))
    col = mix(col, (52, 46, 60), np.clip(((1 - c.ao) - 0.5) * 1.3, 0, 0.8))
    c.col, c.rough, c.metal = col, np.clip(0.3 + 0.12 * (cloud - 0.5) + 0.25 * (1 - c.ao), 0.2, 0.8), np.full(c.u.shape, metal)


def enamel(c, k, h, s, g=0.0, tone=(236, 229, 222), deep=(112, 92, 92)):
    """White carving where `k` says: `h` its height, `s` how open it lies, `g` what of it is gold; brown in its depths and round its edge."""
    col = np.array(tone, float) * (0.93 + 0.1 * fo.fbm(c.su * 90, c.sv * 90, 5, 3))[..., None]
    gold = mix(np.array(fo.GOLD, float), (240, 214, 170), np.clip(c.bend / 700, 0, 1))
    col = mix(col, gold, np.clip(g, 0, 1))
    col = mix(col, (255, 252, 247), 0.8 * np.clip(c.bend / 700, 0, 1) * (1 - 0.5 * np.clip(g, 0, 1)))
    brim = step(0.98, 0.55, fo.blur(k.astype(np.float32), max(1, 0.0016 / c.texel)))
    col = mix(col, deep, np.clip(0.75 * np.clip(-c.bend / 700, 0, 1) + 0.6 * (1 - c.ao) + 0.95 * (1 - s) + 0.42 * step(0.8, 0.05, h), 0, 0.88))
    col = mix(col, (146, 104, 66), 0.8 * brim)
    c.col, c.rough, c.metal = mix(c.col, col, k), c.rough * (1 - k) + 0.5 * k, c.metal * (1 - k)


leather = lambda c, seed: fo.leather(c, seed, BROWN)
grey_steel = lambda c, seed: fo.steel(c, (150, 146, 154), seed, 0.34)
shaded = lambda c, seed: white(c, seed, (184, 179, 186), 0.86)
glove = lambda c, seed: fo.steel(c, (118, 114, 122), seed, 0.38)


def add(*a, gold=True, **k):
    """A plate of this suit: white, its rims and rivets gold."""
    plain = k.get("mat", "steel") == "steel"
    if plain and not k.get("paint"):
        k["paint"] = white
    p = suit.add(*a, **k)
    p.gilt = gold and plain
    return p


def take(*names, gold=True, paint=white, **change):
    """Pieces of armours 1 and 2, in this suit's steel."""
    for n in names:
        p = BODY[n]
        if p.mat == "steel":
            p.gilt, p.paint = gold, paint
        for k, v in change.items():
            setattr(p, k, v)
        suit.pieces.append(p)


# What grey.py makes by itself (straps, buckles) comes into this suit.
g.suit = suit
g.add = lambda *a, **k: suit.add(*a, **k)
worn = lambda c, k=0.0005, f=14, s=3: c.__setattr__("H", c.H + k * (fo.fbm(c.su * f, c.sv * f, s, 2) - 0.5))


def shade(c, k):
    c.mark["shade"] = np.maximum(c.mark.get("shade", 0), k)


def flute(c, d, w=0.0026, h=0.0015):
    """A hollow line with a lit lip beside it, as a feather or a petal has them; `d` with its side, metres."""
    # It ends where the rim begins.
    d = np.where(c.mark["rim"] > 0.05, 9.0, d)
    c.H += h * (np.exp(-(((d - w * 1.5) / w) ** 2)) - np.exp(-((d / w) ** 2)))
    # A painter's shadow falls away from the line on its far side.
    shade(c, np.maximum(0.62 * np.exp(-((d / (w * 1.1)) ** 2)), 0.3 * np.exp(-np.abs(d) / 0.011) * (d < 0)))
    c.mark["line"] = np.maximum(c.mark.get("line", 0), 0.9 * np.exp(-(((d - w * 1.7) / (w * 0.8)) ** 2)))


def beside(x, y, pts):
    """Distance from a smooth line through points, with its side; it fades toward both ends."""
    p = smooth_line(pts, 20)
    best, sign = np.full(x.shape, 1e9), np.ones(x.shape)
    for a, b in zip(p[:-1], p[1:]):
        e = b - a
        t = np.clip(((x - a[0]) * e[0] + (y - a[1]) * e[1]) / (e @ e), 0, 1)
        dx, dy = x - a[0] - e[0] * t, y - a[1] - e[1] * t
        d = np.hypot(dx, dy)
        on = d < best
        best, sign = np.where(on, d, best), np.where(on, np.sign(e[0] * dy - e[1] * dx), sign)
    return best * sign


def on_chart(c, pts):
    """The same for points given as (u, v) of the plate."""
    w, h = float(np.median(c.su[:, -1])), float(np.median(c.sv[-1]))
    return beside(c.u * w, c.v * h, [(u * w, v * h) for u, v in pts])


def gem_shape(at, half, tall, deep, out=(0, -1, 0)):
    """A stone with a point above and below, its table raised. v from the rim to the middle."""
    lift = curve([0, 0.5, 0.56, 1], [0, 0.8, 0.9, 1])
    far = curve([0, 0.5, 0.56, 1], [1, 0.5, 0.44, 0])

    def P(u, v):
        a = u * 2 * np.pi
        k = far(v)
        z = np.cos(a)
        x = np.sign(np.sin(a)) * (1 - np.abs(z) ** 1.5) ** 0.85
        return np.stack([X(at[0] + half * x * k), Y(at[1]) - lift(v) * deep, Z(at[2]) + z * tall * PX * k], -1)

    return P


def stone(c, seed):
    """Facets, each with its own light."""
    k = np.floor(c.u * 8).astype(int) % 8
    outer = np.array([(150, 208, 255), (30, 96, 220), (18, 58, 170), (70, 150, 250), (120, 190, 255), (24, 84, 205), (52, 128, 240), (196, 230, 255)], float)
    inner = np.array([(224, 242, 255), (88, 168, 255), (36, 104, 226), (22, 72, 190), (44, 120, 236), (20, 66, 184), (98, 176, 255), (240, 250, 255)], float)
    col = np.where((c.v > 0.53)[..., None], inner[k], outer[k])
    f = np.abs(c.u * 8 - np.round(c.u * 8))
    col = mix(col, (214, 236, 255), 0.6 * np.maximum(step(0.05, 0.01, f), step(0.03, 0.005, np.abs(c.v - 0.53))))
    c.col, c.rough, c.metal = col, np.full(c.u.shape, 0.2), np.zeros(c.u.shape)
    c.ao = np.ones(c.u.shape)


def setting(name, bone, at, half, tall, r, deep=0.0, **k):
    """The ring of gold round a stone."""

    def P(u, v):
        a, b = u * 2 * np.pi, v * 2 * np.pi
        z = np.cos(a)
        x = np.sign(np.sin(a)) * (1 - np.abs(z) ** 1.5) ** 0.85
        q = r * np.cos(b)
        return np.stack([X(at[0] + x * (half + q)), Y(at[1]) - deep - np.sin(b) * r * PX * 1.2, Z(at[2]) + z * (tall + q * 1.2) * PX], -1)

    p = add(name, bone, P, 16, 6, mat="brass", paint=golden, lip=False, mirror=False, **k)
    U, V = np.array([[0.1]]), np.array([[0.25]])
    n = np.cross(P(U + 0.01, V) - P(U, V), P(U, V + 0.01) - P(U, V))[0, 0]
    p.turn = 1.0 if n[1] < 0 else -1.0
    return p


# ================================================================ the trunk

DRAGON = art.breast_dragon()
SOFT = art.Art.__new__(art.Art)
SOFT.__dict__.update(DRAGON.__dict__)
SOFT.H = fo.blur(DRAGON.H * DRAGON.M, 9)
HALO = art.Art.__new__(art.Art)
HALO.__dict__.update(DRAGON.__dict__)
HALO.H = fo.blur(DRAGON.M, 7)
DEEP = 0.0165

LOW = curve([0, 6, 13, 30, 53, 75, 100], [331, 325, 315, 305, 299, 297, 297])


def chest(u, v):
    lo = g.ARM(158 + v * 160)
    a = (2 * u - 1) * lo
    y = 158 + (LOW(np.abs(a)) - 158) * v
    p = TRUNK.at(a, y)
    h = SOFT.at(p[..., 0] / PX, 830 - p[..., 2] / PX)[0]
    return TRUNK.at(a, y, 0.004 + DEEP * 0.85 * h)


def breast(c):
    x, y = c.P[..., 0] / PX, 830 - c.P[..., 2] / PX
    h, m, s, q = DRAGON.at(x, y)
    free = 1 - m
    d = np.abs(x)
    for pts in ([(52, 300), (52, 284), (57, 268), (64, 254)], [(41, 303), (41, 284), (46, 264), (56, 246)], [(30, 307), (31, 288), (36, 268), (46, 248)], [(19, 313), (21, 292), (26, 274), (36, 258)], [(9, 320), (11, 304), (14, 290), (20, 276)]):
        flute(c, beside(d, y, pts) * PX, 0.0026, 0.0016)
    for pts in ([(66, 262), (58, 264), (52, 252), (42, 244)], [(0, 326), (0, 296)]):
        gold_line(c, far_from(d, y, smooth_line(pts)) * PX, 0.0036, 0.0022)
    c.H *= free
    c.mark = {k: q * free if k != "rim" else q for k, q in c.mark.items()}
    c.H += DEEP * h - DEEP * 0.85 * SOFT.at(x, y)[0]
    c.mark["rim"] = c.mark["rim"] * free
    c.mark["enamel"] = (m, h, s, q)
    # It lies on a ground of gold that shows as a seam all round it.
    near = HALO.at(x, y)[0]
    c.mark["gilt"] = np.maximum(c.mark.get("gilt", 0), step(0.1, 0.22, near) * free)
    c.H -= 0.0016 * step(0.06, 0.2, near) * free
    shade(c, np.maximum(0.95 * (1 - s), 0.5 * step(0.0, 0.12, near)) * free)


def paint_breast(c, seed):
    white(c, seed)
    fo.gilt(c, c.mark["gilt"] * (1 - c.mark["enamel"][0]), seed)
    c.col = mix(c.col, (70, 46, 34), np.clip(1.3 * (1 - c.mark["enamel"][2]), 0, 0.85) * c.mark["gilt"] * (1 - c.mark["enamel"][0]))
    enamel(c, *c.mark["enamel"])


_k = np.linspace(0, 1, 25)
add("breast", "upperChest", chest, _k, [0, 0.06, 0.12, 0.18, 0.24, 0.3, 0.36, 0.42, 0.48, 0.54, 0.6, 0.66, 0.72, 0.78, 0.84, 0.92, 1], rim=("u0", "u1", "v1"), relief=breast, paint=paint_breast, mirror=False, dense=1.55, bead=(0.0085, 0.0034), out=(0, -1, 0))
add("gem", "upperChest", gem_shape((0.5, 1022.5, 234), 10.5, 15.5, 0.0185), [0, 0.06, 0.125, 0.19, 0.25, 0.31, 0.375, 0.44, 0.5, 0.56, 0.625, 0.69, 0.75, 0.81, 0.875, 0.94, 1], [0, 0.5, 0.56, 1], mat="cloth", paint=stone, lip=False, mirror=False, dense=1.6, out=(0, -1, 0))
setting("gem-ring", "upperChest", (0.5, 1022.5, 234), 11.5, 17, 2.6, 0.001, dense=1.2)


def backplate(c):
    d, y = front(c)
    for pts in ([(20, 306), (20, 284), (26, 262)], [(34, 303), (35, 282), (42, 260)]):
        flute(c, beside(d, y, pts) * PX)
    gold_line(c, d * PX, 0.003, 0.002)
    worn(c)


take("back", relief=backplate, open_=0.45)
BODY["back"].open = 0.6
take("yoke", "throat")
add("neck-mail", "neck", Tube([(104, 0, 27, 1074, 1136), (124, 0, 28.5, 1070, 1140), (140, 0, 34, 1066, 1144), (160, 0, 40, 1066, 1147)], mid=1106).band(0, 180, 106, lambda a: 158 - 14 * a / 180), 8, [0, 0.5, 1], mat="mail", relief=rings, lip=False, dense=0.6, twin=True)
BODY["sleeve"].open = BODY["yoke"].open = 0.6
add("waist-mail", "hips/spine", TRUNK.band(0, 180, 292, 344, -0.003), 9, [0, 0.5, 1], mat="mail", relief=rings, lip=False, twin=True, dense=0.7)

CY = [182, 240, 300, 360, 420, 500, 580, 660, 730, 810]
"""The cape's plan at heights CY: the seam between blue and white behind, the white's outer fold, its front edge, and the middle of the back."""
SEAM = curve(CY, [(47, 1147), (55, 1155), (63, 1166), (72, 1174), (83, 1190), (97, 1206), (110, 1225), (123, 1247), (135, 1270), (147, 1294)])
FOLD_ = curve(CY, [(66, 1146), (84, 1154), (102, 1161), (113, 1165), (126, 1169), (146, 1175), (167, 1183), (189, 1192), (208, 1200), (229, 1208)])
FRONT_ = curve(CY, [(56, 1144), (72, 1149), (80, 1153), (87, 1153), (94, 1153), (102, 1154), (110, 1155), (118, 1156), (124, 1158), (130, 1160)])
MIDDLE = curve(CY, [1154, 1157, 1164, 1173, 1185, 1201, 1219, 1240, 1262, 1285])


# A plate over the shoulder blades; the cape comes out from under it.
MLOW = curve([0, 12, 28, 46, 52], [249, 242, 226, 204, 196])


def mantle(u, v):
    a = (2 * u - 1) * 50
    y = 150 + (MLOW(np.abs(a)) - 150) * v
    p = TRUNK.at(180 + a, y, 0.012)
    # Over the cape where it starts.
    k = np.clip(np.abs(p[..., 0]) / PX / SEAM(y)[..., 0], 0, 1)
    cape = Y(MIDDLE(y) + (SEAM(y)[..., 1] - MIDDLE(y)) * k**2.4 + 5) * step(168, 190, y) + p[..., 1] * (1 - step(168, 190, y))
    p[..., 1] = np.maximum(p[..., 1], cape)
    return p


def mantle_relief(c):
    d, y = front(c)
    gold_line(c, np.abs(c.edge["v1"] - 0.0165), 0.0026, 0.0018)
    for pts in ([(53, 166), (40, 172), (26, 186), (12, 206), (0, 224)], [(24, 158), (16, 170), (0, 182)]):
        gold_line(c, far_from(d, y, smooth_line(pts)) * PX, 0.0032, 0.002)
    flute(c, beside(d, y, [(50, 184), (36, 196), (22, 212), (8, 232)]) * PX)
    worn(c)


add("mantle", "upperChest", mantle, [0, 0.1, 0.22, 0.36, 0.5, 0.64, 0.78, 0.9, 1], [0, 0.25, 0.5, 0.75, 1], rim=("u0", "u1", "v1"), relief=mantle_relief, mirror=False, bead=(0.009, 0.0036), out=(0, 1, 0), lip=0.012)

# The collar stands open before the throat, a broad plate lies round it with a star on its front.
COLLAR = Tube([(112, 0, 38, 1070, 1149.5, 0.05), (122, 0, 38, 1068, 1149, 0.05), (134, 0, 40, 1065, 1149, 0.05), (147, 0, 45, 1062, 1149, 0.05), (160, 0, 49, 1062, 1150, 0.05), (174, 0, 52, 1062, 1150, 0.05)], mid=1106, back_wedge=0.03)
CTOP = around([(0, 152), (14, 146), (32, 137), (55, 129), (90, 123), (135, 121), (180, 121), (225, 121), (270, 123), (305, 129), (328, 137), (346, 146)])
GORGET = Tube([(134, 0, 42, 1064, 1148, 0.05), (143, 0, 48, 1060, 1149, 0.05), (150, 0, 54, 1057, 1151, 0.05), (158, 0, 60, 1055, 1153, 0.05), (165, 0, 64, 1052, 1155, 0.05), (182, 0, 71, 1043, 1157, 0.05)], mid=1092, back_wedge=0.03)
GTOP = around([(0, 158), (20, 153), (45, 145), (70, 140), (90, 138), (135, 136), (180, 136), (225, 136), (270, 138), (290, 140), (315, 145), (340, 153)])
GLOW = around([(0, 176), (10, 172), (25, 167), (45, 159), (62, 151), (90, 147), (135, 149), (180, 156), (225, 149), (270, 147), (298, 151), (315, 159), (335, 167), (350, 172)])
add("collar", "neck", COLLAR.band(0, 180, CTOP, lambda a: GTOP(a) + 6, 0.0035), [0, 0.06, 0.14, 0.25, 0.42, 0.6, 0.8, 1], [0, 0.5, 1], rim=("v0",), twin=True, bead=(0.0065, 0.0028))
add("gorget", "upperChest", GORGET.band(0, 180, GTOP, GLOW, 0.0085), [0, 0.03, 0.08, 0.15, 0.25, 0.37, 0.5, 0.65, 0.82, 1], [0, 0.5, 1], rim=("v0", "v1"), twin=True, relief=lambda c: flute(c, (c.v - 0.55) * 0.045, 0.002, 0.0009), bead=(0.0068, 0.003))

STAR = curve([148, 152, 156, 160, 164, 168, 174, 180], [0.2, 2.4, 5, 10, 7, 4.6, 2.2, 0.15])


def star(u, v):
    y = 148 + 32 * v
    k = 2 * u - 1
    w = STAR(y)
    s = np.interp(y, [148, 156, 166, 176, 186], [1055, 1051, 1046, 1041, 1036])
    return np.stack([X(k * w), Y(s - 2.5 - 3.0 * (1 - np.abs(k)) * np.clip(w / 6, 0, 1) + 1.5 * np.abs(k)), Z(y)], -1)


def star_relief(c):
    d, y = front(c)
    gold_line(c, far_from(d, y, [(0, 154), (4.5, 160), (0, 166), (0, 177)]) * PX, 0.0018, 0.0014)
    c.mark["pale"] = step(0.8, -0.4, far_from(d, y, [(0, 158), (0, 162)]) - 1.8)


add("star", "upperChest", star, [0, 0.25, 0.5, 0.75, 1], [0, 0.1, 0.2, 0.29, 0.37, 0.48, 0.65, 0.82, 1], mat="brass", relief=star_relief, paint=lambda c, seed: (golden(c, seed), c.__setattr__("col", mix(c.col, (190, 222, 255), c.mark["pale"])), c.__setattr__("metal", c.metal * (1 - c.mark["pale"]))), lip=0.005, mirror=False, out=(0, -1, 0), dense=1.5)

# ================================================================ the helmet

SKULL = Tube([(40, 0, 1, 1104, 1108), (41.5, 0, 9, 1094, 1119), (45, 0, 16, 1085, 1126), (51, 0, 23, 1075, 1132.5), (59, 0, 28.5, 1066, 1138), (69, 0, 32.5, 1060, 1142), (80, 0, 34.5, 1057, 1143), (92, 0, 34.5, 1058, 1141.5), (103, 0, 33.5, 1062, 1139), (111, 0, 34, 1064, 1140), (119, 0, 36.5, 1064, 1146)], mid=1098, calm=0)


def dome(u, v):
    """The skull; what lies behind the visor draws in, so that it never comes through."""
    a = 180 * u
    y = 40 + (118 - 40 - 6 * np.exp(-(((a - 90) / 40) ** 2))) * v
    return SKULL.at(a, y, -0.02 * step(100, 80, a) * step(70, 80, y))


def skull(c):
    s, y = side(c)
    gold_line(c, np.where(s > 1090, far_from(s, y, smooth_line([(1099, 96), (1098, 106), (1101, 118)])) * PX, 1), 0.0026, 0.0018)
    gold_line(c, np.where(s > 1100, far_from(s, y, smooth_line([(1113, 80), (1126, 84), (1145, 85)])) * PX, 1), 0.0026, 0.0018)
    gold_line(c, np.where(s > 1112, np.abs(c.P[..., 0]), 1), 0.0028, 0.0018)
    flute(c, np.where(s > 1094, beside(s, y, [(1099, 66), (1108, 56), (1124, 60), (1136, 72)]) * PX, 1), 0.002, 0.0011)
    flute(c, np.where(s > 1094, beside(s, y, [(1112, 108), (1122, 102), (1142, 103)]) * PX, 1), 0.002, 0.0011)
    c.mark["black"] = step(1096, 1090, s) * step(76, 79, y)
    worn(c, 0.0006, 14, 6)


def paint_skull(c, seed):
    white(c, seed)
    k = c.mark["black"]
    c.col, c.rough, c.metal = mix(c.col, (4, 4, 6), k), c.rough * (1 - k) + 0.9 * k, c.metal * (1 - k)
    c.ao = c.ao * (1 - k)


add("skull", "head", dome, [0, 0.07, 0.15, 0.24, 0.34, 0.45, 0.58, 0.72, 0.86, 1], [0, 0.02, 0.06, 0.13, 0.23, 0.36, 0.48, 0.6, 0.75, 0.9, 1], rim=("v1",), relief=skull, twin=True, paint=paint_skull, dense=1.2, bead=(0.0055, 0.0024))

VISOR = Tube([(56, 0, 29, 1065, 1120, 0.14), (66, 0, 33, 1060.5, 1120, 0.18), (76, 0, 35, 1056.5, 1120, 0.2), (88, 0, 34, 1053, 1120, 0.22), (98, 0, 32.5, 1054.5, 1120, 0.22), (110, 0, 30.5, 1057.5, 1120, 0.22), (124, 0, 28.5, 1060, 1120, 0.22), (143, 0, 25, 1062, 1120, 0.22)], mid=1098, calm=2)
SIGHT = curve([0, 25, 50, 75, 100], [89.5, 86, 81.5, 77, 73.5])
LIPS = curve([0, 25, 50, 75, 104], [98, 94.5, 90, 86, 83])
CHIN = curve([0, 12, 30, 50, 75, 104], [141, 137, 130.5, 124.5, 119.5, 116])
add("brow", "head", VISOR.band(0, 98, lambda a: SIGHT(a) - 13, SIGHT, lambda u, v, a: -0.005 + 0.0105 * v**0.8), [0, 0.12, 0.28, 0.44, 0.58, 0.74, 0.88, 1], [0, 0.5, 1], rim=("v1",), twin=True, dense=1.2, bead=(0.006, 0.0026), gold=False)
BREATHS = [((10.5, 101), (9.5, 128), 1.35), ((17.5, 98), (15, 123), 1.35), ((24, 94.5), (20.5, 119), 1.3)]


def bevor(c):
    d, y = front(c)
    hole = step(3.9, 3.0, d)
    c.H += 0.0016 * np.exp(-(((d - 5.6) / 1.5) ** 2))
    for a, b, r in BREATHS:
        q = far_from(d, y, [a, b])
        hole = np.maximum(hole, step(r, r * 0.75, q))
        c.H += 0.0009 * np.exp(-(((q - r * 1.5) / 0.8) ** 2))
    c.H -= 0.004 * hole
    c.mark["hole"] = hole


def paint_bevor(c, seed):
    white(c, seed, (196, 191, 196), 0.8)
    k = c.mark["hole"]
    c.col, c.rough, c.metal = mix(c.col, (4, 4, 6), k), c.rough * (1 - k) + 0.95 * k, c.metal * (1 - k)
    c.ao = c.ao * (1 - k)


add("bevor", "head", VISOR.band(0, lambda v: 104 - 6 * v, LIPS, CHIN, 0.005), [0, 0.05, 0.1, 0.2, 0.34, 0.5, 0.66, 0.84, 1], [0, 0.3, 0.65, 1], rim=("v0", "v1", "u1"), relief=bevor, twin=True, dense=1.5, bead=(0.0052, 0.0024), paint=paint_bevor, gold=False)
add("pivot", "head", g.disc((X(36), Y(1104), Z(82)), 10.5 * PX, [(0, 0.012), (0.2, 0.011), (0.3, 0.0065), (0.62, 0.0068), (0.74, 0.0105), (0.9, 0.0085), (1, -0.002)]), 14, [0, 0.1, 0.18, 0.27, 0.38, 0.7, 0.8, 1], relief=lambda c: c.mark.__setitem__("gilt", np.maximum(step(0.42, 0.36, c.v), step(0.68, 0.74, c.v))), lip=False, out=(1, 0, 0), dense=1.2)


def blade(name, T, L, thick, paint=golden, n=7, bone="head", **k):
    """A leaf of metal: a lens between an upper and a lower edge, both (d, s, y) from root to tip."""
    t = np.linspace(0, 1, len(T))
    at = lambda q: np.stack([X([p[0] for p in q]), Y([p[1] for p in q]), Z([p[2] for p in q])], 1)
    top, low, fat = curve(t, at(T)), curve(t, at(L)), curve(np.linspace(0, 1, len(thick)), thick)

    def P(u, v):
        a = u * 2 * np.pi
        p, q = top(v), low(v)
        e = 2e-3
        along = fo.unit((top(np.minimum(v + e, 1)) + low(np.minimum(v + e, 1))) - (top(np.maximum(v - e, 0)) + low(np.maximum(v - e, 0))))
        up = p - q
        out = fo.unit(np.cross(along, up))
        out = np.where(out[..., 1:2] > 0, -out, out)
        return (p + q) / 2 + up / 2 * np.cos(a)[..., None] + out * (np.sin(a) * fat(v) * PX)[..., None]

    return add(name, bone, P, [0, 0.14, 0.25, 0.36, 0.5, 0.75, 1], n, paint=paint, mat="brass", lip=False, relief=k.pop("relief", lambda c: ridge(c, (c.u - 0.25) * 0.03, 0.0016, 0.0012)), **k)


# The crown: a spear on the brow with leaves beside it, and a low ring round the plume.
SPEAR = curve([11, 20, 30, 40, 48, 55, 63, 72, 82, 93], [0.2, 2.2, 3.8, 5.6, 8.5, 10.5, 8, 5.6, 3.6, 0.3])
SLINE = curve([11, 20, 32, 44, 55, 66, 76, 86, 93], [1080, 1077, 1071.5, 1065.5, 1060.5, 1056.5, 1054, 1051.5, 1049.5])


def spear(u, v):
    y = 11 + 82 * v
    k = 2 * u - 1
    w = SPEAR(y)
    return np.stack([X(k * w), Y(SLINE(y) - 3.2 * (1 - np.abs(k)) * np.clip(w / 5, 0, 1) + 0.35 * w * np.abs(k) ** 1.5), Z(y)], -1)


def spear_relief(c):
    d, y = front(c)
    ridge(c, d * PX + 9 * (np.abs(y - 56) < 8), 0.0018, 0.0014)
    gold_line(c, far_from(d, y, [(0, 44), (5.2, 54), (0, 68)]) * PX, 0.0017, 0.0016)
    c.mark["pale"] = step(0.5, -0.5, far_from(d, y, [(0, 51), (0, 60)]) - 2.6)


add("crown-spear", "head", spear, [0, 0.25, 0.5, 0.75, 1], [0, 0.12, 0.24, 0.35, 0.45, 0.54, 0.63, 0.74, 0.86, 1], mat="brass", relief=spear_relief, paint=lambda c, seed: (golden(c, seed), c.__setattr__("col", mix(c.col, (168, 206, 250), c.mark["pale"])), c.__setattr__("metal", c.metal * (1 - c.mark["pale"]))), lip=0.006, mirror=False, out=(0, -1, 0), dense=1.7)
blade("crown-leaf", [(3, 1059, 56), (12, 1061, 50), (20, 1066, 46), (28, 1075, 39)], [(3, 1055, 72), (11, 1060, 62), (20, 1067, 54), (28.2, 1075.2, 39.5)], [1.5, 2.6, 2.2, 0.1], dense=1.3)
blade("crown-leaf-2", [(2, 1056, 74), (8, 1058, 69), (14, 1061, 65), (22, 1067, 57)], [(2, 1053, 86), (7, 1057, 79), (13, 1062, 71), (22.2, 1067.2, 57.5)], [1.2, 2.2, 1.9, 0.1], share="crown-leaf", n=5)
blade("crown-leaf-3", [(4, 1065, 46), (8, 1068, 42), (12, 1071, 38), (15, 1075, 31)], [(4, 1063, 56), (9, 1066, 50), (13, 1070, 44), (15.2, 1075.2, 31.5)], [1.2, 2, 1.7, 0.1], share="crown-leaf", n=5)
RING = curve([0, 0.2, 0.34, 0.5, 0.66, 0.8, 0.9, 1], [[19.5, 51], [19.5, 47], [17, 44.5], [14.5, 43], [14, 39], [16, 36], [14.5, 34.5], [10, 37]])


def ring(u, v):
    a, q = u * 2 * np.pi, RING(v)
    lift = 2.2 * np.maximum(0, np.cos(a * 6)) ** 2 * np.clip((v - 0.55) * 4, 0, 1)
    return np.stack([X(np.sin(a) * q[..., 0]), Y(1109 - np.cos(a) * q[..., 0] * 0.92), Z(q[..., 1] - lift + 0.12 * q[..., 0] * -np.cos(a) * (v < 0.4) * 0.5)], -1)


add("plume-ring", "head", ring, 18, [0, 0.2, 0.34, 0.5, 0.66, 0.8, 0.9, 1], mat="brass", paint=golden, lip=False, mirror=False, dense=1.2, relief=lambda c: c.__setattr__("H", c.H + 0.0016 * np.abs(np.sin(c.u * np.pi * 12)) * step(0.35, 0.45, c.v) * step(0.9, 0.7, c.v)))

HORN = curve(np.linspace(0, 1, 9), [(28, 1085, 64), (35, 1085, 55), (37.5, 1085.5, 42), (34.5, 1087, 28), (28, 1090, 14), (23.5, 1095, 1), (23, 1102, -9), (26, 1113, -16), (32, 1133, -21)])
THICK = curve(np.linspace(0, 1, 9), [8.6, 8.8, 8, 6.9, 5.5, 4.1, 3, 1.9, 0.1])


def horn(u, v):
    a = u * 2 * np.pi
    e = 0.02
    p = HORN(v)
    t = fo.unit(HORN(np.minimum(v + e, 1)) - HORN(np.maximum(v - e, 0)))
    o = fo.unit(np.cross(t, np.broadcast_to([0, 1.0, 0], t.shape)))
    f = np.cross(t, o)
    q = p + (o * np.cos(a)[..., None] + f * np.sin(a)[..., None]) * THICK(v)[..., None]
    return np.stack([X(q[..., 0]), Y(q[..., 1]), Z(q[..., 2])], -1)


def bone_white(c, seed):
    grain = fo.fbm(c.u * 60, c.v * 3, seed, 3)
    band = 0.5 + 0.5 * np.sin(c.v * 120 + 2 * np.sin(c.u * 6.28))
    col = mix((232, 228, 222), (184, 168, 148), np.clip(step(0.45, 0.0, c.v) * (0.55 + 0.25 * band) + 0.25 * (grain - 0.5), 0, 1))
    col = mix(col, (112, 84, 62), np.clip(0.8 * step(0.1, 0.0, c.v) + 0.6 * (1 - c.ao) ** 1.2, 0, 0.8))
    c.col, c.rough, c.metal = col, np.full(c.u.shape, 0.42), np.zeros(c.u.shape)


add("horn", "head", horn, 9, [0, 0.08, 0.18, 0.28, 0.38, 0.48, 0.58, 0.68, 0.78, 0.88, 0.95, 1], mat="cloth", paint=bone_white, relief=lambda c: c.__setattr__("H", 0.0008 * np.sin(c.v * 120 + 2 * np.sin(c.u * 6.28)) * step(0.5, 0.15, c.v)), lip=False, dense=1.0)


def socket(u, v):
    """Gold round the horn's root."""
    q = curve([0, 0.35, 0.7, 1], [7.5, 9.6, 9.9, 8.2])(v)
    t = 0.1 * v
    a = u * 2 * np.pi
    p = HORN(t)
    d = fo.unit(HORN(t + 0.02) - HORN(np.maximum(t - 0.02, 0)))
    o = fo.unit(np.cross(d, np.broadcast_to([0, 1.0, 0], d.shape)))
    q = p + (o * np.cos(a)[..., None] + np.cross(d, o) * np.sin(a)[..., None]) * q[..., None]
    return np.stack([X(q[..., 0]), Y(q[..., 1]), Z(q[..., 2])], -1)


add("horn-socket", "head", socket, 10, [0, 0.35, 0.7, 1], mat="brass", paint=golden, lip=False, dense=0.9)

# The horse's tail.
TAIL = np.linspace(0, 1, 13)
BACKS = curve(TAIL, [(1101, 38), (1106, 18), (1131, 9), (1162, 17), (1181, 42), (1189, 78), (1194, 118), (1204, 162), (1213, 206), (1214, 250), (1217, 288), (1210, 322), (1202, 350)])
UNDERS = curve(TAIL, [(1117, 41), (1121, 36), (1132, 38), (1144, 52), (1151, 78), (1155, 110), (1161, 146), (1170, 186), (1178, 226), (1184, 262), (1191, 296), (1196, 324), (1200, 348)])
WIDE = curve(TAIL, [7, 15, 21, 22, 21, 20, 20, 19, 17, 15, 12, 10, 7])


def hair(c, seed):
    strand = fo.fbm(c.u * 30 + seed, c.v * 2.4, seed, 3)
    fine = fo.fbm(c.u * 120 + seed, c.v * 4, seed + 7, 2)
    lit = np.clip(0.5 + 1.7 * (strand - 0.42) + 0.5 * (fine - 0.5), 0, 1)
    col = mix((158, 142, 142), (244, 238, 233), lit)
    c.col = mix(col, (104, 90, 98), np.clip((1 - c.ao) ** 1.3 * 0.35, 0, 0.4))
    c.rough, c.metal = np.full(c.u.shape, 0.55), np.zeros(c.u.shape)


def lock(name, w, l, size, end, share):
    """A lock: w from the tail's under side (0) to its back (1), l across (-1 to 1)."""
    line = lambda k: UNDERS(k) + (BACKS(k) - UNDERS(k)) * (w + 0.1 * np.sin(9 * k + 9 * w + 3 * l))[..., None]

    def P(u, v):
        t = end * v
        a = u * 2 * np.pi
        r = 1.3 * size * np.clip(np.sin(np.pi * np.clip(0.2 + 0.8 * v, 0, 1)), 0, 1) ** 0.6
        e = 0.01
        q = line(t)
        n = fo.unit(line(np.minimum(t + e, 1)) - line(np.maximum(t - e, 0)))
        d = l * WIDE(t) + 7 * np.sin(15 * t + 0.9 * l + 0.8 * w) * t + r * 0.85 * np.sin(a)
        return np.stack([X(d), Y(q[..., 0] - n[..., 1] * r * np.cos(a)), Z(q[..., 1] + n[..., 0] * r * np.cos(a))], -1)

    add(name, "head", P, 6, [0, 0.05, 0.1, 0.16, 0.23, 0.3, 0.38, 0.46, 0.55, 0.64, 0.73, 0.82, 0.91, 1], mat="cloth", paint=hair, relief=lambda c: c.__setattr__("H", c.H + 0.003 * (fo.fbm(c.u * 30 + 3, c.v * 2.4, 3, 2) - 0.5)), lip=False, mirror=False, share=share, dense=0.75, open_=0.55)


LOCKS = [(0.5, 0.0, 15, 0.86), (0.9, 0.0, 10, 1.0), (0.84, -0.6, 10, 0.95), (0.84, 0.6, 10, 0.84), (0.55, -0.92, 10, 0.79), (0.55, 0.92, 10, 0.94), (0.28, -0.72, 10, 0.74), (0.28, 0.72, 10, 0.87), (0.1, -0.25, 9, 0.9), (0.12, 0.35, 9, 0.97), (0.98, 0.35, 6, 0.84), (1.0, -0.4, 6, 0.9), (0.7, 0.4, 11, 0.99), (0.34, 0.05, 12, 1.0), (0.7, -0.45, 11, 0.97)]
for i, (w, l, size, end) in enumerate(LOCKS):
    lock(f"lock-{i}", w, l, size, end, None if i < 3 else f"lock-{i % 3}")

# ================================================================ the shoulders: feathers that fan out from a boss before and behind

FEATHERS = [
    ([(49, 174, 1059), (49, 157, 1070), (52, 141, 1092), (60, 124, 1124)], [(52, 141, 1146), (49, 157, 1160), (49, 174, 1167)]),
    ([(56, 170, 1056), (62, 154, 1067), (71, 138, 1090), (84, 120, 1126)], [(71, 138, 1149), (62, 154, 1164), (56, 170, 1169)]),
    ([(60, 173, 1055), (77, 157, 1065), (98, 144, 1090), (125, 141, 1134)], [(98, 144, 1154), (77, 157, 1168), (60, 173, 1170)]),
    ([(64, 177, 1055), (90, 169, 1064), (122, 164, 1090), (154, 175, 1146)], [(124, 165, 1166), (90, 169, 1171), (64, 177, 1171)]),
    ([(66, 183, 1056), (98, 190, 1065), (132, 202, 1091), (165, 218, 1155)], [(134, 204, 1169), (98, 190, 1172), (66, 183, 1170)]),
    ([(72, 191, 1060), (97, 210, 1069), (125, 228, 1092), (153, 251, 1153)], [(127, 230, 1167), (97, 210, 1169), (72, 191, 1167)]),
    ([(84, 202, 1068), (96, 234, 1076), (116, 249, 1096), (142, 270, 1146)], [(116, 249, 1156), (96, 234, 1161), (84, 202, 1161)]),
]


def edge_of(i):
    a, b = FEATHERS[i]
    fa, fb = curve([0, 0.2, 0.52, 1], a), curve([0, 0.48, 0.8, 1], [a[-1], *b])
    return lambda u: np.where(u[..., None] < 0.5, fa(u * 2), fb(u * 2 - 1))


HEART = np.array([64, 186, 1112.0])


def feather(i):
    """The plate between edge i and edge i + 1, its root drawn in under the one above."""
    up, low = edge_of(i), edge_of(i + 1)

    def P(u, v):
        tip = np.exp(-(((u - 0.5) / 0.1) ** 2))
        p, q = up(u), low(u)
        if i:
            p = HEART + (p - HEART) * (0.9 - (0.12 if i < 3 else 0.075) * tip)[..., None]
        m = p + (q - p) * v[..., None]
        o = fo.unit(m - HEART)
        swell = (5.5 if i else 2.5) * np.sin(np.pi * v**0.8) * np.sin(np.pi * np.clip(u, 0.0, 1)) ** 0.6
        m = m + o * (swell * (1 - tip) + (-7, -3, -1, 0, 0, 0)[i] * tip * np.sin(np.pi * v**0.8))[..., None]
        return np.stack([X(m[..., 0]), Y(m[..., 2]), Z(m[..., 1])], -1)

    return P


def quills(c):
    """Lines that run from the boss along the plate and out over its edge."""
    for u0, lean in ((0.13, 0.12), (0.24, 0.13), (0.35, 0.11)):
        for m in (1, -1):
            at = lambda u: u if m > 0 else 1 - u
            d = on_chart(c, [(at(u0), 0.1), (at(u0 + lean * 0.35), 0.5), (at(u0 + lean), 1.02)])
            flute(c, d * m, 0.0026, 0.0015)
    shade(c, 0.45 * step(0.42, 0.08, c.v))
    worn(c)


for i in range(6):
    add(f"feather-{i + 1}", "upperArm/shoulder" if i < 4 else "upperArm", feather(i), [0, 0.06, 0.14, 0.23, 0.32, 0.4, 0.46, 0.5, 0.54, 0.6, 0.68, 0.77, 0.86, 0.94, 1], [0, 0.3, 0.65, 1], rim=("v0", "v1") if i == 0 else ("v1",), relief=quills if i else (lambda c: worn(c)), bead=(0.0088, 0.0038), out=(1, 0, 1 if i < 4 else 0.2), dense=1.05)


def boss(at, r, prof, way=-1):
    """A round plate that faces forward (-1) or back (1)."""
    h = curve([p[0] for p in prof], [p[1] for p in prof])

    def P(u, v):
        a, k = u * 2 * np.pi, 1 - v
        return np.stack([X(at[0]) + np.sin(a) * r * k + 0.25 * h(k) * 0, Y(at[1]) + way * h(k), Z(at[2]) + np.cos(a) * r * k], -1)

    return P


KNOB = [(0, 0.0125), (0.35, 0.0115), (0.6, 0.0075), (0.66, 0.0065), (0.78, 0.0095), (0.92, 0.0075), (1, -0.006)]
gilded = lambda c: c.mark.__setitem__("gilt", step(0.38, 0.33, c.v))
add("boss", "upperArm/shoulder", boss((60, 1055, 178), 10 * PX, KNOB), 14, [0, 0.08, 0.2, 0.34, 0.42, 0.65, 1], relief=gilded, lip=False, out=(0, -1, 0), dense=1.2)
add("boss-back", "upperArm/shoulder", boss((60, 1169, 178), 10 * PX, KNOB, 1), 14, [0, 0.08, 0.2, 0.34, 0.42, 0.65, 1], relief=gilded, lip=False, out=(0, 1, 0), share="boss")

# ================================================================ arms

take("sleeve")
take("rerebrace", rim=("u0", "u1", "v0", "v1"), paint=grey_steel)
take("couter")


def elbow(c):
    shape = np.minimum(c.v, 1 - c.v) * 2
    flute(c, (shape - 0.27) * 0.065, 0.0026, 0.0012)
    ridge(c, (c.v - 0.5) * 0.13, 0.0026, 0.0012)
    ridge(c, (c.u - 0.49) * 0.24, 0.0026, 0.0012)


BODY["couter"].relief, BODY["couter"].open = elbow, 0.6
VT = curve([-14, 10, 40, 70, 92, 115, 145, 175, 196], [330, 320, 307, 296, 289, 298, 311, 322, 330])


def vambrace(c):
    s, y = side(c)
    for pts in ([(1112, 292), (1106, 312), (1100, 330), (1098, 350)], [(1128, 322), (1114, 325), (1103, 334), (1098, 348)], [(1086, 311), (1094, 314), (1099, 326)], [(1098, 350), (1092, 366), (1082, 380)]):
        gold_line(c, far_from(s, y, smooth_line(pts)) * PX, 0.0026, 0.0018)
    flute(c, beside(s, y, [(1090, 322), (1086, 345), (1076, 376)]) * PX)
    flute(c, beside(s, y, [(1118, 336), (1108, 358), (1096, 380)]) * PX)
    worn(c)


add("vambrace", "lowerArm", ARMS.band(lambda v: -14 + 8 * v, lambda v: 196 - 10 * v, VT, 387, lambda u, v, a: 0.0085 + (0.005 + 0.012 * (1 - v) ** 1.5) * np.exp(-(((a - 92) / 50) ** 2))), [0, 0.1, 0.22, 0.34, 0.44, 0.5, 0.57, 0.68, 0.8, 0.9, 1], [0, 0.15, 0.35, 0.65, 1], rim=("u0", "u1", "v0"), relief=vambrace, bead=(0.007, 0.0032), dense=1.2)
take("vambrace-inner", paint=grey_steel)
take("cuff")
for name, y, tall in (("vambrace-strap", 343, 9.5), ("wrist-strap", 380, 8)):
    g.band_of(ARMS, name, "lowerArm", -192, 2, lambda a, y=y: y + 0 * a, tall, 0.006, 7, paint=leather)
    g.buckle(name + "-buckle", ARMS, "lowerArm", -28, y + tall / 2, 0.024, 0.025, 0.009)
take("palm", paint=glove, gold=False)
take("wrist-lame", "backhand")
BODY["backhand"].paint = BODY["wrist-lame"].paint = lambda c, seed: white(c, seed, (206, 201, 203), 0.7)
take(*(n for n in pl.GREY if n.split("-")[0] in ("index", "middle", "ring", "little", "thumb")), paint=grey_steel, gold=False)

# ================================================================ hips

BELT = around([(0, 340), (15, 332), (35, 318), (55, 308), (75, 303.5), (90, 303), (135, 304), (180, 304), (225, 304), (270, 303), (285, 303.5), (305, 308), (325, 318), (345, 332)])
g.band_of(HIPS, "belt", "hips/spine", 0, 360, lambda a: BELT(a) + 13 + 5 * np.sin(np.radians(a)) ** 2, 11, 0.0135, 32, mirror=False, paint=leather)


def girdle(c):
    x = (c.su / 0.0155) % 1 - 0.5
    y = (c.sv - c.sv[-1:] / 2) / 0.0155
    d = np.abs(x) * 0.9 + np.abs(y) * 1.25
    on = step(0.3, 0.25, d)
    c.H += 0.0022 * np.clip(1 - d / 0.3, 0, 1)
    dot = step(0.085, 0.06, np.hypot(np.abs(x) - 0.5, y))
    c.H += 0.0012 * dot
    c.mark["gilt"] = np.maximum(c.mark.get("gilt", 0), np.maximum(on, dot))


add("girdle", "hips/spine", HIPS.band(0, 360, BELT, lambda a: BELT(a) + 16.5, lambda u, v, a: 0.0145 + 0.004 * v), 34, [0, 0.5, 1], rim=("v0", "v1"), relief=girdle, mirror=False, open_=0.72, bead=(0.0068, 0.003), dense=1.15)
CLASP = curve([326, 333, 340, 348, 354, 358, 363, 368, 378], [5, 13, 15, 10.5, 9.5, 4.5, 6.5, 3.5, 0.2])


def clasp(u, v):
    y = 326 + 52 * v
    k = 2 * u - 1
    w = CLASP(y)
    return np.stack([X(k * w), Y(1018.5 - 2.5 * v - 3.5 * (1 - np.abs(k) ** 1.5) * np.clip(w / 8, 0, 1) + 0.25 * w * np.abs(k) ** 2), Z(y)], -1)


CARVED = art.Art(-18, 314, 18, 388, 9)
art.fleur(CARVED, 0, 369, 42, 1.0)


def clasp_relief(c):
    """A flower that grows down from the belt."""
    d, y = front(c)
    h, m, s, _ = CARVED.at(c.P[..., 0] / PX, 702 - y - 2)
    c.mark["deep"] = (1 - m) * step(1.3, 2.3, c.any / PX)
    c.H += 0.004 * h * m + 0.003 * (1 - step(1.3, 2.3, c.any / PX)) * (1 - m)


add("clasp", "hips/spine", clasp, [0, 0.2, 0.5, 0.8, 1], [0, 0.14, 0.27, 0.42, 0.54, 0.62, 0.71, 0.81, 1], mat="brass", relief=clasp_relief, paint=lambda c, seed: (golden(c, seed), c.__setattr__("col", mix(c.col, (60, 38, 30), 0.8 * c.mark["deep"]))), lip=0.006, mirror=False, out=(0, -1, 0), dense=1.6)

LOW1 = curve([14, 22, 28, 40, 60, 78, 92, 112, 130, 146, 164], [330, 341, 353, 364, 374, 384, 376, 384, 400, 380, 356])
LOW2 = curve([14, 19, 26, 40, 60, 80, 92, 108, 128, 146, 166], [350, 372, 388, 400, 411, 425, 414, 420, 438, 414, 386])
LOW3 = curve([14, 19, 30, 45, 63, 76, 88, 108, 127, 142, 152, 166], [392, 420, 436, 454, 487, 462, 440, 458, 490, 458, 430, 416])


def petals(i, low, top, lo, hi, out, tips, bone="hips>upperLeg"):
    def relief(c):
        a = lo + (hi - lo) * c.u
        for t in tips:
            # Folds that gather at the belt and run out toward each point.
            for k in (-39, -26, -13, 0, 13, 26):
                x = a - (t - 10 + k * (0.35 + 0.65 * c.v)) - 10 * c.v
                flute(c, x * 0.0036 * np.where(np.abs(k) > 20, 1, 1) + 9 * (c.v > 0.96), 0.0028, 0.0015)
        shade(c, 0.5 * step(0.5, 0.1, c.v) * (i > 1))
        worn(c, 0.0005, 15, 20 + i)

    add(f"petal-{i}", bone, HIPS.band(lo, hi, top, low, lambda u, v, a: out + 0.0055 * v + 0.008 * v**2 * sum(np.exp(-(((a - t) / 12) ** 2)) for t in tips)), np.interp(np.linspace(0, 4, 21), [0, 1, 2, 3, 4], [0, (tips[0] - lo) / (hi - lo), (sum(tips) / 2 - lo) / (hi - lo), (tips[1] - lo) / (hi - lo), 1]), [0, 0.35, 0.7, 1], rim=("v1", "u0", "u1"), relief=relief, bead=(0.0078, 0.0034), open_=0.6)


petals(3, LOW3, lambda a: LOW2(a) - 22, 18.5, 164, 0.002, (63, 127))
petals(2, LOW2, lambda a: np.maximum(LOW1(a) - 18, BELT(a) + 9), 18.5, 164, 0.0055, (80, 128))
petals(1, LOW1, lambda a: BELT(a) + 10, 21, 164, 0.009, (78, 130), "hips")


def leaf(u, v):
    """A small petal beside the tabard."""
    y = 334 + 44 * v
    a0, a1 = 9 + 5 * v**2, 27 - 9 * np.clip(v - 0.45, 0, 1) ** 1.3
    return HIPS.at(a0 + (a1 - a0) * u, y - 18 * np.abs(2 * u - 1) ** 1.4 * v**2, 0.0095 + 0.003 * v)


add("leaf", "hips", leaf, [0, 0.25, 0.5, 0.75, 1], [0, 0.3, 0.6, 0.85, 1], rim=("u0", "u1", "v1"), relief=lambda c: flute(c, (c.u - 0.5) * 0.045, 0.0024, 0.0013), bead=(0.006, 0.0028), out=(0.3, -1, 0))


def rump(k):
    def P(u, v):
        a = (2 * u - 1) * (20 + 6 * v)
        y0, y1 = (316, 372) if k else (362, 430)
        return HIPS.at(180 + a, y0 + (y1 + 22 * (1 - np.abs(2 * u - 1)) - y0) * v, (0.011 if k else 0.006) + 0.004 * v)

    return P


for k in (0, 1):
    add(f"rump-{k + 1}", "hips", rump(k), [0, 0.25, 0.5, 0.75, 1], [0, 0.5, 1], rim=("v1", "u0", "u1"), relief=lambda c: [flute(c, (c.u - q) * 0.1, 0.0026, 0.0014) for q in (0.3, 0.5, 0.7)], mirror=False, out=(0, 1, 0), open_=0.8)

take("seat")

# ================================================================ blue cloth

BLUE = (48, 56, 94)
CREAM = (214, 205, 198)


def woven(c, seed, tone=BLUE, lit=(74, 84, 132), deep=(18, 20, 42)):
    """Cloth with its folds, gold thread where `thread` laid it, and white carving for the dragon."""
    weave = fo.fbm(c.su * 700, c.sv * 700, seed, 2)
    cloud = fo.fbm(c.su * 16, c.sv * 6, seed, 3)
    col = np.array(tone, float) * (0.86 + 0.2 * cloud + 0.1 * (weave - 0.5))[..., None]
    w = c.mark.get("fold", 0 * c.u)
    col = mix(col, lit, 0.55 * step(0.1, 0.9, w))
    col = mix(col, deep, np.clip(0.6 * step(0.0, -0.9, w) + 0.8 * (1 - c.ao) ** 1.2 + 0.6 * c.mark.get("shade", 0 * c.u), 0, 0.88))
    k = np.clip(c.mark.get("thread", 0 * c.u), 0, 1)
    gold = np.array((186, 160, 122), float) * (0.86 + 0.26 * fo.fbm(c.su * 300, c.sv * 300, seed + 9, 2))[..., None]
    gold = mix(gold, (244, 216, 166), 0.8 * np.clip(c.bend / 700, 0, 1))
    gold = mix(gold, (98, 62, 34), np.clip(0.8 * np.clip(-c.bend / 700, 0, 1) + 0.5 * (1 - c.ao), 0, 0.8))
    c.col, c.rough, c.metal = mix(col, gold, k), 0.82 - 0.34 * k, 0.5 * k
    if "enamel" in c.mark:
        enamel(c, *c.mark["enamel"])


cream = lambda c, seed: woven(c, seed, CREAM, (246, 239, 231), (146, 130, 132))


def ribbon(c, e, wide=0.0165):
    """A woven band of gold along an edge: two cords and a row of knots between them."""
    thread(c, step(wide, wide - 0.001, e), 0.001)
    for at in (wide * 0.14, wide * 0.86):
        c.H += 0.0012 * np.exp(-(((e - at) / (wide * 0.1)) ** 2))
    on = step(wide * 0.3, wide * 0.36, e) * step(wide * 0.7, wide * 0.64, e)
    c.H += 0.0012 * on * (0.5 + 0.5 * np.sin((c.su + c.sv) / 0.0042 * np.pi)) - 0.0008 * on


def laid(c, a, x, y, h=0.0028):
    """An `Art` of gold thread on the cloth."""
    q = a.at(x, y)
    c.H += h * q[0] * q[1]
    c.mark["thread"] = np.maximum(c.mark.get("thread", 0), q[1])
    shade(c, 0.5 * (1 - q[2]) * (1 - q[1]))


SCROLLS, PANEL, TABARD = art.cape_scrolls(), art.panel_scrolls(), art.tabard_scrolls()
FALL = curve(np.linspace(0, 1, 7), [1020.5, 1015, 1011.5, 1009, 1006.5, 1004.5, 1003])


def tabard(u, v):
    k = 2 * u - 1
    w = 24 + 4.5 * v
    y = 346 + (533 - 346) * v + 43 * (1 - np.abs(k)) * step(0.55, 1, v) * v
    return np.stack([X(k * w + 0.5), Y(FALL(v) + 5.5 * np.abs(k) ** 2.2 + 1.5 * np.cos(k * 8) * v), Z(y)], -1)


def tabard_relief(c):
    x, y = c.P[..., 0] / PX - 0.5, 830 - c.P[..., 2] / PX
    c.mark["fold"] = np.cos(x / 24 * 8.5) * step(545, 380, y)
    ribbon(c, np.minimum.reduce([c.edge["u0"], c.edge["u1"], c.edge["v1"]]), 0.0155)
    thread(c, step(0.9, 0.4, np.abs(x)) * step(470, 440, y), 0.0008)
    laid(c, TABARD, x, y)


add("tabard", "hips>thighs", tabard, [0, 0.14, 0.3, 0.5, 0.7, 0.86, 1], [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1], mat="cloth", relief=tabard_relief, paint=woven, mirror=False, out=(0, -1, 0), lip=0.004, dense=1.35, open_=0.5)

# ================================================================ legs

take("chausses")
BODY["chausses"].P, BODY["chausses"].v = LEGS.band(0, 360, 386, 556, -0.001), np.array([0, 0.25, 0.5, 0.75, 1])
BODY["chausses"].dense = 0.6
take("knee-mail", "ankle-mail")
CREW = around([(-100, 520), (-70, 502), (-42, 488), (-15, 466), (12, 450), (40, 458), (70, 476), (96, 490), (130, 500), (200, 510)])


def about(c, tube=LEGS):
    """Pixels from the limb's middle, and the row."""
    y = 830 - c.P[..., 2] / PX
    return c.P[..., 0] / PX - tube.c(y)[..., 0] / PX, y


def thigh(c):
    x, y = about(c)
    for pts in ([(-17, 484), (-17, 506), (-10, 532)], [(-5, 466), (-4, 500), (-1, 528)], [(11, 462), (10, 496), (7, 528)], [(23, 472), (21, 500), (15, 530)]):
        flute(c, np.where(c.P[..., 1] < Y(1092), beside(x, y, pts) * PX, 1), 0.0028, 0.0016)
    worn(c, 0.0005, 14, 31)


add("cuisse", "upperLeg", LEGS.band(-100, 96, CREW, 548, 0.0065), [0, 0.08, 0.17, 0.27, 0.36, 0.45, 0.53, 0.61, 0.7, 0.79, 0.88, 0.94, 1], [0, 0.35, 0.7, 1], rim=("u0", "u1", "v0"), relief=thigh, bead=(0.0064, 0.0029), dense=1.1, paint=shaded)
for name, y, bone in (("ham", 534, "upperLeg"), ("ham-2", 574, "lowerLeg")):
    add(name, bone, LEGS.band(84, 272, lambda a, y=y: y + 4 * np.cos(np.radians(a - 180)), lambda a, y=y: y + 17 + 3 * np.cos(np.radians(a - 180)), 0.0085), 8, [0, 0.5, 1], rim=("v0", "v1"), share=None if name == "ham" else "ham", paint=shaded, bead=(0.0048, 0.0022))

KT2 = curve([0, 12, 30, 55, 80, 100], [514, 522, 532, 541, 546, 548])
add("knee-lame", "upperLeg", LEGS.band(-98, 98, lambda a: KT2(np.abs(a)), lambda a: 548 + 16 * (np.abs(a) / 98), lambda u, v, a: 0.0115 + 0.01 * v * np.exp(-((a / 55) ** 2))), [0, 0.12, 0.26, 0.38, 0.46, 0.5, 0.54, 0.62, 0.74, 0.88, 1], [0, 1], rim=("v0", "u0", "u1"), bead=(0.0068, 0.0031), relief=lambda c: ridge(c, (c.u - 0.5) * 0.17, 0.0024, 0.0011))
KB3 = curve([0, 10, 28, 50, 75, 100], [628, 618, 604, 594, 586, 582])


def under(c):
    b, y = np.abs(2 * c.u - 1) * 100, 830 - c.P[..., 2] / PX
    gold_line(c, np.abs(y - KB3(b) + 13 - 5 * b / 100) * PX, 0.0028, 0.002)


add("knee-under", "lowerLeg", LEGS.band(-100, 100, lambda a: 566 + 4 * (np.abs(a) / 100), lambda a: KB3(np.abs(a)), lambda u, v, a: 0.0145 - 0.005 * v + 0.012 * step(74, 98, np.abs(a)) * (1 - v)), [0, 0.1, 0.22, 0.34, 0.43, 0.5, 0.57, 0.66, 0.78, 0.9, 1], [0, 0.4, 0.75, 1], rim=("v1", "u0", "u1"), relief=under, bead=(0.0064, 0.003), open_=0.65, paint=shaded)


def knee(u, v):
    """A pyramid of four faces."""
    a = (2 * u - 1) * 88
    b = np.abs(a) / 88
    top, low = 534 + 24 * b, 606 - 34 * b
    mid = 567 - 1.5 * b
    y = np.where(v < 0.46, top + (mid - top) * v / 0.46, mid + (low - mid) * (v - 0.46) / 0.54)
    k = np.clip(1 - b - np.abs(y - 567) / np.where(y < 567, 36, 42), 0, 1)
    return LEGS.at(a, y, 0.0165 + 0.041 * k)


def cop(c):
    a, y = (2 * c.u - 1) * 88, 830 - c.P[..., 2] / PX
    ridge(c, a * 0.0011, 0.0022, 0.001)
    ridge(c, (y - 567) * PX, 0.0022, 0.001)


add("poleyn", "lowerLeg/upperLeg", knee, [0, 0.1, 0.25, 0.38, 0.5, 0.62, 0.75, 0.9, 1], [0, 0.14, 0.3, 0.46, 0.64, 0.82, 1], rim=("v0", "v1"), relief=cop, bead=(0.0055, 0.0026), dense=1.1, paint=lambda c, seed: white(c, seed, (192, 187, 192), 0.85))


def shin(c):
    a = np.abs(c.u * 2 - 1) * 92
    y = 830 - c.P[..., 2] / PX
    x = a * 0.47
    gold_line(c, x * PX * 2 + 9 * (y < 622) + 9 * (y > 738), 0.0032, 0.0024)
    for pts in ([(23, 606), (26, 630), (14, 680), (9, 730)], [(36, 612), (40, 650), (28, 690), (22, 736)]):
        flute(c, beside(x, y, pts) * PX * 1.4, 0.003, 0.0016)
    gold_line(c, np.abs(y - (742 + 26 * (a / 92) ** 1.1)) * PX, 0.0034, 0.0024)
    worn(c, 0.0005, 14, 41)


BODY["greave"].P = LEGS.band(-92, 92, 596, lambda a: 766 + 14 * (np.abs(a) / 92) ** 1.35, lambda u, v, a: 0.0062 + 0.0085 * step(0.84, 1, v))
take("greave", paint=shaded, relief=shin, bead=(0.0068, 0.003), rivets=[])


def calf(c):
    a = (c.u * 2 - 1) * 92
    flute(c, a * 0.0011, 0.003, 0.0014)
    for m in (-1, 1):
        flute(c, beside(a * 0.47 * m, 830 - c.P[..., 2] / PX, [(20, 606), (24, 640), (14, 690), (10, 740)]) * PX * 1.4, 0.003, 0.0014)


take("greave-back", paint=shaded, relief=calf)
for name, a0, a1, y, n in (("shin-strap", 78, 278, 614, 9), ("ankle-strap", 84, 270, 722, 8)):
    g.band_of(LEGS, name, "lowerLeg", a0, a1, lambda a, y=y: y + 3 * np.sin(np.radians(np.clip(a - 90, 0, 180))), 10.5, 0.0098, n, paint=leather)
    g.buckle(name + "-buckle", LEGS, "lowerLeg", 104, y + 6.5, 0.034, 0.032, 0.0135)
take("sabaton-1", "sabaton-2", "sabaton-3", "sabaton-4", "sabaton-toe", "heel", "heel-block", "welt", paint=shaded)
BODY["welt"].paint, BODY["welt"].relief = grey_steel, lambda c: c.mark.__setitem__("gilt", step(0.34, 0.26, c.v))
for n in ("sabaton-2", "sabaton-4"):
    BODY[n].gilt = False
BODY["heel-block"].relief = lambda c: gold_line(c, np.abs(c.v - 0.12) * 0.031, 0.0026, 0.0016)

# ================================================================ the cape



def plan(t, y):
    """Once round: 0 the middle of the back, 1 the seam, 2 the fold, 3 the front edge; (d, s)."""
    a, b, c, m = SEAM(y), FOLD_(y), FRONT_(y), MIDDLE(y)
    k = np.clip(t, 0, 1)
    back = np.stack([a[..., 0] * k, m + (a[..., 1] - m) * k**2.4], -1)
    # The white turns forward round its fold without breaking.
    q = np.clip((t - 1) / 2, 0, 1)
    f = 3 * q * q - 2 * q * q * q
    ctrl = b * 1.5 - (a + c) * 0.25
    turn = a * ((1 - q) ** 2)[..., None] + ctrl * (2 * q * (1 - q))[..., None] + c * (q * q)[..., None]
    sharp = np.where((q < 0.5)[..., None], a + (b - a) * (2 * q)[..., None], b + (c - b) * (2 * q - 1)[..., None])
    side_ = turn * 0.3 + sharp * 0.7
    return np.where((t <= 1)[..., None], back, side_), f


def folds(t, v):
    """How far the cloth stands out from its plan, in pixels: wide falls that grow toward the hem."""
    k = step(-0.05, 0.8, v)
    still = np.exp(-((t / 0.55) ** 2))  # the dragon lies flat
    w = np.sin(t * 9.5 + 0.7) + 0.5 * np.sin(t * 17 + 1.9 + v)
    return k * (4.2 - 3.0 * still) * w


HEM_BLUE = curve([0, 0.1, 0.45, 0.75, 1, 1.5, 2, 2.6, 3], [802, 798, 790, 785, 784, 786, 790, 788, 780])
HEM_WHITE = curve([1, 1.25, 1.6, 2, 2.3, 2.7, 3], [755, 758, 776, 785, 772, 735, 727])


def hung(t, v, hem, out=0.0):
    y = 184 + (hem(t) - 184) * v
    p, _ = plan(t, y)
    e = 0.02
    n = plan(np.minimum(t + e, 3), y)[0] - plan(np.maximum(t - e, 0), y)[0]
    n = fo.unit(np.stack([-n[..., 1], n[..., 0]], -1) + 1e-9)
    p = p + n * (folds(t, v) + out / PX)[..., None]
    return np.stack([X(p[..., 0]), Y(p[..., 1]), Z(y)], -1)


CDRAGON = art.cape_dragon()
NT = np.linspace(0, 1, 13)
NS = [0, 0.12, 0.25, 0.36, 0.44, 0.5, 0.56, 0.64, 0.76, 0.88, 1]
NV = [0, 0.06, 0.13, 0.2, 0.28, 0.36, 0.44, 0.52, 0.6, 0.68, 0.76, 0.84, 0.92, 1]


def cape_back(u, v):
    k = 2 * u - 1
    p = hung(np.abs(k), v, HEM_BLUE)
    return p * np.stack([np.sign(k) + (k == 0), np.ones_like(k), np.ones_like(k)], -1)


def cape_relief(c):
    # As one reads it from behind.
    x, y = -c.P[..., 0] / PX, 830 - c.P[..., 2] / PX
    c.mark["fold"] = np.clip(folds(np.abs(2 * c.u - 1), c.v) / 3, -1, 1)
    ribbon(c, c.edge["v1"], 0.024)
    laid(c, SCROLLS, np.abs(x), y, 0.0036)
    h, m, s, q = CDRAGON.at(x, y)
    k = c.mark["thread"] = c.mark["thread"] * (1 - m)
    c.H = c.H * (1 - m) + 0.009 * h * m
    shade(c, 0.95 * (1 - s) * (1 - m) * (1 - k))
    c.mark["enamel"] = (m, h, s, q * 1.5)


add("cape", "cape", cape_back, np.concatenate([0.5 - NT[:0:-1] / 2, 0.5 + NT / 2]), NV, mat="cloth", relief=cape_relief, paint=woven, mirror=False, lip=False, dense=1.0, open_=0.5, out=(0, 1, 0))


def panel_relief(c):
    t = 1 + 2 * c.u
    y = 830 - c.P[..., 2] / PX
    c.mark["fold"] = np.clip(folds(t, c.v) / 3, -1, 1) * 0.9
    shade(c, 0.35 * np.exp(-(((t - 2.0) / 0.1) ** 2)))
    half = c.su.max(1, keepdims=True)
    near = np.minimum(c.su, half - c.su)
    # The scrolls sit lower on the face that looks back, whose hem hangs lower.
    low = np.where(t < 2, 0, -26)
    laid(c, PANEL, near / PX - 7, y - low, 0.0034)
    ribbon(c, np.minimum.reduce([c.edge["u0"], c.edge["u1"], c.edge["v1"]]), 0.0165)


add("cape-side", "cape", lambda u, v: hung(1 + 2 * u, v, HEM_WHITE, 0.0045), NS, NV, mat="cloth", relief=panel_relief, paint=cream, lip=0.006, dense=0.95, open_=0.5, out=(1, 0.3, 0))


def lining_relief(c):
    c.mark["fold"] = np.clip(-folds(3 * c.u, c.v) / 3, -1, 1)
    ribbon(c, c.edge["v1"], 0.021)


add("cape-lining", "cape", lambda u, v: hung(3 * u, v, HEM_BLUE, -0.0045), np.concatenate([NT / 3, (1 + 2 * np.array(NS[1:])) / 3]), NV, mat="cloth", relief=lining_relief, paint=lambda c, seed: woven(c, seed, (36, 42, 72), (54, 62, 104), (11, 13, 28)), lip=False, dense=0.55, open_=0.5, twin=True, out=(-0.2, -1, 0))


def lapel(u, v):
    """The white turned over at the top, a kite that points to the spine."""
    a = curve([0, 0.45, 1], [(54, 196), (51, 241), (92, 288)])(v)
    b = curve([0, 0.45, 1], [(70, 196), (84, 228), (92.5, 287)])(v)
    p = a + (b - a) * u[..., None]
    s = plan(np.clip(1 + (p[..., 0] - 56) / 40, 0.8, 2), p[..., 1])[0][..., 1]
    return np.stack([X(p[..., 0]), Y(s + 5.5), Z(p[..., 1])], -1)


add("lapel", "cape", lapel, [0, 0.5, 1], [0, 0.2, 0.45, 0.7, 0.9, 1], mat="cloth", relief=lambda c: ribbon(c, np.minimum(c.edge["u0"], c.edge["v1"]), 0.011), paint=cream, lip=0.005, out=(0, 1, 0), dense=0.9)

for p in suit.pieces:
    if p.bone == "cape":
        p.part = "cape"
    if p.mat == "mail" and p.name != "knee-mail":
        p.relief = lambda c: rings(c, deep=0.0009)
    if p.mat == "brass" and p.paint is None:
        p.paint = golden
    if p.name in ("star", "clasp", "crown-spear"):
        p.gilt = True  # its edge too

if __name__ == "__main__":
    for p in suit.pieces:
        p.size()
    g.main(suit)
