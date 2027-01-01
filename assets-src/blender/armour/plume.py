"""Armour 2, steel with pale gold rims, a blue plume and tabard (#295), after the owner's sheet (private, aurelith-notes).

  blender -b -P assets-src/blender/armour/plume.py -- <out stem> [size]      (scripts/assets/build-armour.ts does this and packs it)

The body under it, the hands and the shoes are armour 1's (grey.py): both sheets show one figure. Numbers are pixels of that sheet;
this suit's own was brought to the same scale first (1 / 0.957 about its soles). The dragon is the country's crest grown a body.
"""
import json
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import numpy as np

import forge as fo
import grey as g
from forge import PX, Arches, Suit, Tube, X, Y, Z, crease, curve, far_from, fold, mix, ridge, rings, smooth_line, step
from grey import around, drawn, front, line, side

suit = Suit("plume")
GREY = {p.name: p for p in g.suit.pieces}
STEEL = (122, 125, 144)
BROWN = (78, 50, 38)


def golden(c, seed):
    """Gold through and through."""
    c.rough, c.metal = np.zeros(c.u.shape), np.ones(c.u.shape)
    c.col = np.zeros((*c.u.shape, 3))
    fo.gilt(c, np.ones(c.u.shape), seed)


steel = lambda c, seed: fo.steel(c, STEEL, seed)


def add(*a, gold=True, **k):
    """A plate of this suit: bluish steel, its rims and rivets gold."""
    if k.get("mat", "steel") == "steel" and not k.get("paint"):
        k["paint"] = steel
    p = suit.add(*a, **k)
    p.gilt = gold and k.get("mat", "steel") == "steel"
    return p


def take(*names, gold=True, paint=steel, **change):
    """Pieces of armour 1, in this suit's steel."""
    for n in names:
        p = GREY[n]
        p.gilt = gold and p.mat == "steel"
        if p.mat == "steel" and paint:
            p.paint = paint
        for k, v in change.items():
            setattr(p, k, v)
        suit.pieces.append(p)


def gold_line(c, d, w=0.0052, h=0.0027):
    """A band of gold laid over a plate, d metres from it."""
    c.H += h * np.sqrt(np.clip(1 - (d / w) ** 2, 0, 1)) - 0.0006 * np.exp(-(((d - w * 1.25) / 0.0014) ** 2))
    c.mark["gilt"] = np.maximum(c.mark.get("gilt", 0), step(w * 1.1, w * 0.85, d))


# ================================================================ the dragon

SPINE = curve([0, 0.12, 0.26, 0.4, 0.55, 0.7, 0.85, 1], [(-0.2, -0.06), (-0.17, -0.34), (-0.02, -0.6), (0.06, -0.82), (-0.02, -1.06), (-0.17, -1.27), (-0.19, -1.5), (-0.04, -1.7)])
GIRTH = curve([0, 0.12, 0.3, 0.55, 0.8, 1], [0.085, 0.09, 0.078, 0.055, 0.03, 0.002])
K = 1000  # texels to one head


def dragon():
    """White on black, 1.2 heads wide and 2.4 tall; its middle is the picture's."""
    from PIL import Image, ImageDraw

    im = Image.new("L", (int(1.2 * K), int(2.4 * K)), 0)
    dr = ImageDraw.Draw(im)
    at = lambda x, y: ((x + 0.6) * K, (0.56 - y) * K)
    t = np.linspace(0, 1, 90)
    p, w = SPINE(t), GIRTH(t)
    n = np.gradient(p, axis=0)
    n = np.stack([n[:, 1], -n[:, 0]], 1) / np.linalg.norm(n, axis=1, keepdims=True)
    a, b = p + n * w[:, None], p - n * w[:, None]
    dr.polygon([at(*q) for q in [*a, *b[::-1]]], fill=255)
    for i in range(9, 84, 6):
        # Spikes along its back, swept toward the tail.
        size = 0.03 + 1.25 * w[i]
        for q, s in ((b, -1), (a, 1)) if 20 < i < 50 else ((b, -1),):
            root, next_ = q[i - 3], q[min(89, i + 2)]
            tip = q[i] + n[i] * s * size * (0.75 if s < 0 else 0.45) + (p[min(89, i + 5)] - p[i]) * 1.5
            dr.polygon([at(*root), at(*tip), at(*next_)], fill=255)
    for ring in g.CREST:
        for i, r in enumerate(ring):
            dr.polygon([at(x, y) for x, y in r], fill=0 if i else 255)
    return np.asarray(im, float) / 255


DRAGON = dragon()


def emblem(c, x, y, tall):
    """The dragon on a piece: x, y metres from its middle (y up), `tall` metres high."""
    h, w = DRAGON.shape
    k = h / tall
    i, j = x * k + w / 2, h / 2 - y * k
    m = np.zeros(x.shape)
    ok = (i > 3) & (j > 3) & (i < w - 4) & (j < h - 4)
    r = max(1, int(k * c.texel / 3))
    for o in (-r, 0, r):
        for p in (-r, 0, r):
            m[ok] += DRAGON[np.clip(j[ok].astype(int) + o, 0, h - 1), np.clip(i[ok].astype(int) + p, 0, w - 1)] / 9
    c.mark["enamel"] = m


# ================================================================ the trunk

HEART = [(17, 168), (11, 182), (8.5, 198), (11, 214), (19, 232), (33, 250), (48, 265), (60, 277)]
INNER = [(36, 171), (27, 181), (23, 198), (27, 220), (39, 242), (56, 262)]


def breast(c):
    gold_line(c, drawn(c, HEART))
    crease(c, drawn(c, INNER), 0.0016, 0.0009)
    for pts in ([(26, 311), (28, 295), (35, 279), (47, 268)], [(13, 312), (14, 285), (18, 262), (22, 246)], [(19.5, 312), (21.5, 285), (28, 262)], [(7, 312), (7.5, 280), (10, 250), (11, 232)]):
        ridge(c, drawn(c, pts), 0.0024, 0.0009)
    d, y = front(c)
    ridge(c, d * PX, 0.0024, 0.0013)
    emblem(c, np.where(c.P[..., 0] > 0, (c.P[..., 0] - X(38)) * 1.16, 9), c.P[..., 2] - Z(211), 0.132)
    c.H += 0.0008 * c.mark["enamel"] + 0.0006 * (fo.fbm(c.su * 16, c.sv * 16, 3, 2) - 0.5)


def paint_breast(c, seed):
    steel(c, seed)
    k = c.mark["enamel"]
    c.col, c.rough, c.metal = mix(c.col, np.array((232, 231, 236.0)) * (0.45 + 0.55 * c.ao[..., None]), k), c.rough * (1 - k) + 0.5 * k, c.metal * (1 - k)


take("breast", paint=paint_breast, relief=breast, dense=1.35)


def backplate(c):
    gold_line(c, drawn(c, [(27, 158), (30, 172), (27, 190), (30, 206), (41, 228), (54, 246), (66, 259)]))
    for pts in ([(23, 300), (26, 282), (36, 268), (52, 262)], [(16, 304), (17, 270), (21, 238), (25, 218)], [(9, 304), (9, 260), (12, 215)]):
        ridge(c, drawn(c, pts), 0.0024, 0.0009)
    ridge(c, np.abs(c.P[..., 0]), 0.0024, 0.0013)
    c.H += 0.0006 * (fo.fbm(c.su * 16, c.sv * 16, 4, 2) - 0.5)


take("back", relief=backplate, open_=0.45)
GREY["back"].open = 0.8
GREY["sleeve"].open = GREY["yoke"].open = 0.7
take("yoke", "throat")

# The throat: a flared lame at the neck, mail, and the gorget.
NECK = Tube([(102, 0, 33.5, 1073, 1138), (114, 0, 34, 1072, 1141), (126, 0, 38, 1069, 1147), (138, 0, 41, 1066, 1150)], mid=1106, back_wedge=0.02)
NTOP = around([(0, 117), (60, 112), (90, 109), (180, 104), (270, 109), (300, 112)])
NLOW = around([(0, 136), (30, 132), (60, 126), (90, 123), (135, 123), (180, 126), (225, 123), (270, 123), (300, 126), (330, 132)])
add("neck-lame", "neck", NECK.band(0, 180, NTOP, NLOW, 0.001), [0, 0.12, 0.25, 0.42, 0.6, 0.8, 1], [0, 0.5, 1], rim=("v1",), relief=g.keel, twin=True, rivets=[(0.3, 0.5, 0.003, 0.0014), (0.62, 0.5, 0.003, 0.0014)])
add("neck-mail", "neck", g.COLLAR.band(0, 180, 114, lambda a: 156 - 12 * a / 180, -0.004), 8, [0, 0.5, 1], mat="mail", relief=rings, lip=False, dense=0.6, twin=True)
GORGET = Tube([(122, 0, 35.5, 1069, 1145, 0.05), (134, 0, 37.5, 1067, 1147, 0.05), (143, 0, 42.5, 1065, 1148.5, 0.05), (150, 0, 50.5, 1063, 1150, 0.05), (158, 0, 58, 1060, 1152, 0.05), (165, 0, 63, 1055, 1154, 0.05), (182, 0, 70.5, 1044, 1156, 0.05)], mid=1092, back_wedge=0.03)
GTOP = around([(0, 146), (30, 140), (60, 134), (90, 131), (135, 128), (180, 127), (225, 128), (270, 131), (300, 134), (330, 140)])
GLOW = around([(0, 172), (20, 168), (40, 160), (60, 152), (80, 148), (100, 148), (130, 152), (155, 162), (180, 170), (205, 162), (230, 152), (260, 148), (280, 148), (300, 152), (320, 160), (340, 168)])


def gorget(c):
    g.keel(c)
    fold(c, (c.v - 0.46) * 0.055, 0.0032, 0.0012)


add("gorget", "upperChest", GORGET.band(0, 180, GTOP, GLOW, lambda u, v, a: 0.0085 - 0.003 * (1 - v)), [0, 0.06, 0.13, 0.21, 0.3, 0.39, 0.49, 0.62, 0.76, 0.88, 1], [0, 0.5, 1], rim=("v1", "v0"), relief=gorget, twin=True, bead=(0.0085, 0.0034), rivets=[(0.02, 0.8, 0.005, 0.003), (0.2, 0.25), (0.28, 0.66), (0.8, 0.25), (0.985, 0.8)])

# ================================================================ the helmet


def skull(c):
    s, y = side(c)
    d = np.abs(c.P[..., 0]) / PX
    fore = s < 1097
    gold_line(c, np.where(fore, far_from(d, y, smooth_line([(0, 36), (10, 42), (22, 51), (31, 61), (37, 71)])) * PX, 1), 0.0026, 0.0016)
    ridge(c, np.where(fore & (y > 36), c.P[..., 0], 1), 0.0024, 0.0013)
    ridge(c, np.where(~fore, c.P[..., 0], 1), 0.002, 0.0008)
    fold(c, np.where(~fore, (y - 74) * PX, -1), 0.003, 0.0011)
    c.mark["black"] = step(1092, 1086, s) * step(67, 70, y)
    c.H += 0.0007 * (fo.fbm(c.su * 14, c.sv * 14, 6, 2) - 0.5)


def dark_skull(c, seed):
    steel(c, seed)
    k = c.mark["black"]
    c.col, c.rough, c.metal = mix(c.col, (5, 5, 6), k), c.rough * (1 - k) + 0.9 * k, c.metal * (1 - k)
    c.ao = c.ao * (1 - k)


def dome(u, v):
    """The skull; what lies behind the visor draws in, so that it never comes through."""
    a = 180 * u
    y = 33.6 + (g.NAPE(a) - 33.6) * v
    return g.SKULL.at(a, y, -0.02 * step(100, 84, a) * step(68, 80, y))


take("skull", paint=dark_skull, relief=skull, rivets=[(0.66, 0.92)], P=dome)

VISOR = Tube([(58, 0, 34, 1054, 1120, 0.12), (66, 0, 36.6, 1047, 1120, 0.14), (74, 0, 37.5, 1039, 1120, 0.15), (84, 0, 36.8, 1039.5, 1120, 0.16), (96, 0, 34.5, 1045, 1120, 0.17), (108, 0, 31.5, 1051, 1120, 0.17), (120, 0, 28.5, 1056.5, 1120, 0.17), (134, 0, 26, 1062, 1120, 0.17)], mid=1098, calm=2)
SIGHT = curve([0, 25, 50, 70, 98], [78, 76.5, 73.5, 71, 70])
LIPS = curve([0, 25, 50, 70, 98], [85, 83.5, 79.5, 74, 72])
CHIN = lambda a: 131 - 21 * np.sin(np.radians(np.clip(a, 0, 90))) ** 1.15
add("brow", "head", VISOR.band(0, 94, lambda a: SIGHT(a) - 9 + 2 * np.abs(a) / 94, SIGHT, lambda u, v, a: -0.008 + 0.0135 * v**0.7), [0, 0.12, 0.28, 0.44, 0.58, 0.74, 0.88, 1], [0, 0.5, 1], rim=("v1",), relief=lambda c: (c.mark.__setitem__('gilt', step(0.25, 0.4, c.v)), ridge(c, c.P[..., 0], 0.0024, 0.0008)), twin=True, dense=1.2, bead=(0.007, 0.003))
BREATHS = [((8.5, 91), (7.5, 116), 1.7), ((16.5, 90), (13.5, 114), 1.6), ((23.5, 88.5), (19.5, 111), 1.45), ((29.5, 87.5), (25, 107), 1.25)]


def bevor(c):
    ridge(c, np.abs(c.P[..., 0]), 0.0024, 0.0012)
    d, y = front(c)
    hole = np.zeros(d.shape)
    for a, b, r in BREATHS:
        q = far_from(d, y, [a, b]) * PX
        r = r * PX
        hole = np.maximum(hole, step(r, r * 0.78, q))
        c.H += 0.0011 * np.exp(-(((q - r * 1.35) / 0.0016) ** 2))
    c.H -= 0.004 * hole
    c.mark["hole"] = hole
    c.H += 0.0005 * (fo.fbm(c.su * 16, c.sv * 16, 9, 2) - 0.5)


def paint_bevor(c, seed):
    steel(c, seed)
    k = c.mark["hole"]
    c.col, c.rough, c.metal = mix(c.col, (4, 4, 5), k), c.rough * (1 - k) + 0.95 * k, c.metal * (1 - k)
    c.ao = c.ao * (1 - k)


add("bevor", "head", VISOR.band(0, lambda v: 92 - 5 * v, LIPS, CHIN, 0.005), [0, 0.12, 0.28, 0.44, 0.58, 0.72, 0.86, 1], [0, 0.3, 0.65, 1], rim=("v0", "v1", "u1"), relief=bevor, twin=True, dense=1.4, bead=(0.0058, 0.0026), paint=paint_bevor)
add("pivot", "head", g.disc((X(37.5), Y(1103.5), Z(72)), 9.5 * PX, [(0, 0.0125), (0.2, 0.0115), (0.32, 0.007), (0.45, 0.006), (0.68, 0.0062), (0.8, 0.0088), (0.92, 0.0078), (1, 0.0)]), 14, [0, 0.1, 0.2, 0.34, 0.72, 0.82, 1], mat="brass", paint=golden, lip=False, out=(1, 0, 0), dense=1.1)

# The plume and what holds it.
CUP = curve([0, 0.06, 0.14, 0.2, 0.3, 0.6, 0.72, 0.8, 0.88, 1], [[15, 38], [15.5, 35], [14.5, 32], [11, 30], [10.3, 28], [10, 20], [12.5, 17.5], [12.8, 15.5], [11.5, 14], [7, 15]])


def cup(u, v):
    a, q = u * 2 * np.pi, CUP(v)
    # Cut low behind, where the hair leaves it, with a point before.
    lift = np.cos(a) * np.clip((v - 0.5) * 2, 0, 1)
    return np.stack([X(np.sin(a) * q[..., 0]), Y(1095 - np.cos(a) * q[..., 0] * 1.05), Z(q[..., 1] - 4.5 * lift - 4 * np.exp(-((np.cos(a) - 1) / 0.06) ** 2) * (v > 0.6) + 0.04 * (q[..., 1] < 99) * (np.cos(a) * 0))], -1)


add("plume-cup", "head", cup, 14, [0, 0.06, 0.14, 0.2, 0.3, 0.6, 0.72, 0.8, 0.88, 1], mat="brass", paint=golden, lip=False, mirror=False, dense=1.3, out=None)
TOPS = [(1087, 16), (1080, 0), (1086, -17), (1107, -29), (1147, -24), (1186, 2), (1214, 44), (1228, 92), (1212, 146)]
LOWS = [(1101, 20), (1108, 17), (1117, 21), (1129, 29), (1144, 39), (1160, 53), (1177, 74), (1190, 98), (1195, 126)]
_t = np.linspace(0, 1, 9)
TOP_, LOW_ = curve(_t, TOPS), curve(_t, LOWS)
SPREAD = curve([0, 0.12, 0.3, 0.6, 1], [7, 26, 31, 27, 17])
BLUE = (15, 20, 60)


def hair(c, seed):
    """Strands from root to tip, lit on their backs."""
    x = c.su * 1
    strand = fo.fbm(c.u * 34 + seed, c.v * 2.2, seed, 3)
    fine = fo.fbm(c.u * 130 + seed, c.v * 3.5, seed + 7, 2)
    lit = np.clip(0.42 + 1.5 * (strand - 0.38) + 0.4 * (fine - 0.5), 0, 1)
    col = mix((14, 19, 62), (62, 84, 190), lit)
    c.col = mix(col, (7, 9, 30), np.clip((1 - c.ao) ** 1.5 * 0.8, 0, 0.7))
    c.rough, c.metal = np.full(x.shape, 0.5), np.zeros(x.shape)


def combed(c):
    c.H += 0.0032 * (fo.fbm(c.u * 34 + 3, c.v * 2.2, 3, 2) - 0.5)


def lock(name, w, l, size, end, share=None, start=0.0):
    """A lock of the plume: w from its under side (0) to its back (1), l across (-1 to 1)."""

    def P(u, v):
        t = start + (end - start) * v
        q = LOW_(t) + (TOP_(t) - LOW_(t)) * np.expand_dims(w + 0.05 * np.sin(5 * t + 9 * w), -1)
        a = u * 2 * np.pi
        r = 1.3 * size * np.clip(np.sin(np.pi * np.clip(0.16 + 0.84 * v, 0, 1)), 0, 1) ** 0.62 * (1 - 0.45 * v)
        d = l * SPREAD(t) + 9 * t**1.2 + r * 0.8 * np.sin(a)
        # Round the curve's own normal.
        e = 0.01
        m = lambda k: LOW_(k) + (TOP_(k) - LOW_(k)) * w
        g_ = fo.unit(m(np.minimum(t + e, 1)) - m(np.maximum(t - e, 0)))
        s, y = q[..., 0] - g_[..., 1] * r * np.cos(a), q[..., 1] + g_[..., 0] * r * np.cos(a)
        return np.stack([X(d), Y(s), Z(y)], -1)

    add(name, "head", P, 6, [0, 0.06, 0.13, 0.21, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1], mat="cloth", paint=hair, relief=combed, lip=False, mirror=False, share=share, dense=0.9, open_=0.55)


LOCKS = [
    # w, across, thickness, where it ends
    (0.5, 0.0, 15, 0.9), (0.95, 0.0, 9, 1.0), (0.86, -0.62, 9, 0.97), (0.86, 0.62, 9, 0.96), (0.62, -0.95, 9.5, 0.93), (0.62, 0.95, 9.5, 0.98), (0.34, -0.8, 9, 0.88), (0.34, 0.8, 9, 0.93),
    (0.12, -0.35, 8, 0.9), (0.12, 0.4, 8, 0.97), (0.98, -0.35, 6, 0.8), (0.99, 0.4, 6, 0.87), (0.72, 0.3, 10, 1.0), (0.3, 0.1, 10, 1.0), (0.78, -1.0, 5.5, 0.7), (0.74, 1.08, 5.5, 0.8),
]
for i, (w, l, size, end) in enumerate(LOCKS):
    lock(f"lock-{i}", w, l, size, end, None if i < 3 else f"lock-{i % 3}")

# ================================================================ shoulders and arms

CAP = Arches([(0.0, (74, 130), (54, 164), 1069, 1164, 1.0, 1.0), (0.13, (82, 131), (57, 168), 1067, 1167, 1.0, 1.05), (0.36, (101, 136), (62, 173), 1066, 1170, 0.9, 1.1), (0.6, (118, 148), (66, 175), 1066, 1171, 0.82, 1.25), (0.82, (130, 165), (70, 176), 1067, 1171, 0.78, 1.4), (1.0, (136, 185), (74, 175), 1068, 1171, 0.76, 1.5)])
LAME2 = Arches([(0, (124, 176), (69, 178), 1071, 1167, 0.78, 1.45), (0.5, (133, 195), (73, 187), 1069, 1169, 0.76, 1.4), (1, (139, 212), (78, 196), 1068, 1169, 0.74, 1.4)], 85)
LAME3 = Arches([(0, (126, 203), (77, 199), 1076, 1163, 0.78, 1.4), (0.5, (133, 220), (82, 209), 1074, 1165, 0.75, 1.35), (1, (138, 236), (87, 218), 1073, 1164, 0.73, 1.35)], 86)
LAME4 = Arches([(0, (121, 227), (85, 221), 1083, 1157, 0.78, 1.3), (0.5, (128, 243), (90, 231), 1082, 1159, 0.75, 1.3), (1, (132, 258), (96, 240), 1082, 1157, 0.73, 1.3)], 86)


def cap(c):
    ridge(c, (c.v - 0.3) * 0.155 * np.clip(np.cos((c.u - 0.5) * 2.3), 0.35, 1), 0.0028, 0.0014)
    c.H += 0.0007 * (fo.fbm(c.su * 14, c.sv * 14, 11, 2) - 0.5)


WIDE = (0.0095, 0.0038)
add("pauldron", "upperArm/shoulder", CAP, g.U11, [0, 0.13, 0.33, 0.52, 0.7, 0.86, 1], rim=("v0", "v1", "u0", "u1"), relief=cap, dense=1.1, bead=WIDE, out=(1, 0, 1), rivets=[(0.07, 0.62, 0.006, 0.0032), (0.93, 0.62, 0.006, 0.0032), (0.5, 0.88, 0.004, 0.0022)])
for i, hoop in enumerate((LAME2, LAME3, LAME4), 2):
    add(f"pauldron-{i}", "upperArm", hoop, g.U9, [0, 0.5, 1], rim=("v1", "u0", "u1"), dense=1.0, bead=WIDE, out=(1, 0, 0.2), rivets=[(0.08, 0.55, 0.0045, 0.0026), (0.92, 0.55, 0.0045, 0.0026), (0.5, 0.62, 0.004, 0.0022)])
leather = lambda c, seed: fo.leather(c, seed, BROWN)
take("sleeve", "rerebrace", "couter")
take("arm-strap")
GREY["arm-strap"].paint = leather


def vambrace(c):
    a = np.abs(c.u - 0.5) * 2
    ridge(c, (c.v - 0.1 - 0.16 * a**1.5) * 0.19, 0.0022, 0.0012)
    ridge(c, (c.u - 0.62) * 0.16, 0.0026, 0.0012)


take("vambrace-inner", "cuff")
take("vambrace", relief=vambrace)
GLOVE = lambda c, seed: fo.steel(c, (100, 102, 116), seed, 0.4)
take("palm", paint=GLOVE, gold=False)
take("wrist-lame", "backhand")
take(*(n for n in GREY if n.split("-")[0] in ("index", "middle", "ring", "little", "thumb")), gold=False)

# ================================================================ hips

take("belt")
GREY["belt"].paint = leather
g.suit.pieces, kept = [], g.suit.pieces
g.add = lambda *a, **k: (suit.pieces.append(g.fo.Piece(*a, **k)), suit.pieces[-1])[1]
g.suit = suit
g.buckle("belt-buckle", g.HIPS, "hips/spine", 1.5, 334, 0.072, 0.058, 0.021, r=0.0042)
g.buckle("back-buckle", g.HIPS, "hips/spine", 180, 320, 0.03, 0.044, 0.02)
suit.pieces[-1].mirror = suit.pieces[-2].mirror = suit.pieces[-3].mirror = suit.pieces[-4].mirror = False


def tail(u, v):
    """The belt's end, hanging."""
    y = 332 + 74 * v
    w = 5.6 * np.clip((1 - v) / 0.1, 0, 1) ** 0.8 + 0.02
    return np.stack([X(27 + 1.5 * v + (2 * u - 1) * w), Y(1020.5 - 2 * v - 1.5 * np.sin(v * 3.1)), Z(y)], -1)


def tail_relief(c):
    g.strap(c)
    c.mark["rivet"] = step(0.87, 0.89, c.v) * 1.0
    for v in (0.12, 0.3, 0.45, 0.6):
        d = np.hypot((c.u - 0.5) * 0.026, (c.v - v) * 0.172)
        c.H -= 0.002 * step(0.0026, 0.0018, d)


add("belt-tail", "hips", tail, [0, 0.5, 1], [0, 0.2, 0.45, 0.7, 0.88, 0.94, 1], mat="leather", relief=tail_relief, paint=leather, mirror=False, out=(0, -1, 0), lip=0.004)

HIPS = g.HIPS
EDGE1 = curve([20, 30, 60, 90, 130, 160], [332, 335, 345, 351, 347, 338])
EDGE2 = curve([20, 30, 45, 62, 90, 118, 140, 160], [358, 367, 376, 386, 404, 396, 381, 362])
EDGE3 = lambda a: np.interp(a, [20, 36, 47, 61, 75, 90, 110, 131, 142, 152, 162], [400, 424, 446, 465, 452, 446, 468, 490, 466, 434, 408])


def tasset(i, edge, top, lo, hi, out, bone, **k):
    def relief(c):
        x = np.degrees(np.arctan2(c.P[..., 0] / 94, -(c.P[..., 1] / PX + 8) / 62))
        for q in (58, 126):
            ridge(c, (x - q) * 0.0036, 0.0026, 0.0009)
        c.H += 0.0006 * (fo.fbm(c.su * 15, c.sv * 15, 20 + i, 2) - 0.5)

    add(f"tasset-{i}", bone, HIPS.band(lo, hi, top, edge, lambda u, v, a: out + 0.004 * v), [0, 0.05, 0.11, 0.155, 0.21, 0.27, 0.34, 0.41, 0.48, 0.56, 0.64, 0.73, 0.82, 0.92, 1], [0, 1] if i == 1 else [0, 0.35, 0.7, 1], rim=("v1", "u0", "u1"), relief=relief, **k)


tasset(1, EDGE1, lambda a: g.BELT(a) + 8, 24, 160, 0.0088, "hips", gold=False, bead=(0.006, 0.0026))
tasset(2, EDGE2, 334, lambda v: 21 + 6 * v, lambda v: 162 - 6 * v, 0.0062, "hips>upperLeg", bead=WIDE, rivets=[(0.05, 0.75), (0.95, 0.75)])
tasset(3, EDGE3, lambda a: EDGE2(a) - 12, lambda v: 24 + 13 * v, lambda v: 160 - 9 * v, 0.003, "hips>upperLeg", bead=WIDE, rivets=[(0.05, 0.72), (0.95, 0.72)])

# ---------------------------------------------------------------- cloth


def woven(c, seed):
    weave = fo.fbm(c.su * 700, c.sv * 700, seed, 2)
    cloud = fo.fbm(c.su * 18, c.sv * 9, seed, 3)
    col = np.array(BLUE, float) * (0.7 + 0.34 * cloud + 0.14 * (weave - 0.5))[..., None]
    col = mix(col, (34, 46, 112), 0.5 * np.clip(c.bend / 60, 0, 1))
    col = mix(col, (8, 10, 34), np.clip((1 - c.ao) ** 1.2, 0, 0.85))
    k = np.clip(c.mark.get("thread", 0 * c.u), 0, 1)
    twist = 0.84 + 0.3 * fo.fbm(c.su * 420, c.sv * 420, seed + 9, 2)
    gold = np.array((176, 136, 90), float) * (twist * (0.6 + 0.4 * c.ao))[..., None]
    col = mix(col, gold, k)
    e = c.mark.get("enamel", 0 * c.u)
    scale = 0.62 + 0.55 * fo.fbm(c.su * 330, c.sv * 330, seed + 3, 2)
    col = mix(col, np.array((214, 215, 224.0)) * (scale * (0.6 + 0.4 * c.ao))[..., None], e)
    c.col, c.rough, c.metal = col, 0.84 - 0.34 * k - 0.2 * e, 0.55 * k


def thread(c, k, h=0.0011):
    c.mark["thread"] = np.maximum(c.mark.get("thread", 0), k)
    c.H += h * k


def border(c, sides, wide=0.0115, line_=0.0175, thin=0.0042):
    """A broad hem of gold, and a fine line within it."""
    e = np.minimum.reduce([c.edge[s] for s in sides])
    thread(c, step(wide, wide - 0.0012, e))
    thread(c, step(thin / 2 + 0.0006, thin / 2 - 0.0006, np.abs(e - line_ - thin / 2)))


def tabard(name, at, half, y0, y1, tip, turn, mid, tall):
    """A cloth from the belt to below the knee, its end a point; `at` its line in the side view."""
    wide = curve([0, 1], half)
    fall = curve(np.linspace(0, 1, len(at)), at)
    bent = np.radians(26)

    def P(u, v):
        d = (2 * u - 1) * wide(v)
        y = y0 + (y1 - y0) * v + (tip - y1) * (1 - np.abs(2 * u - 1)) * v**3
        q = np.abs(2 * u - 1)
        # It lies round the belly, and falls in two soft folds.
        s = fall(v) + turn * (wide(v) * math.tan(bent) * 0.8 * q**2.2) + 1.6 * np.sin(q * 5.2 + 1.2 * v) * v
        return np.stack([X(d), Y(s), Z(y)], -1)

    def relief(c):
        border(c, ("u0", "u1", "v1"))
        x, z = c.P[..., 0] / PX, 830 - c.P[..., 2] / PX
        a = far_from(np.abs(x), z, [(0, tip - 47), (10.5, tip - 27), (0, tip - 13)]) * PX
        thread(c, step(0.0028, 0.0017, a))
        thread(c, step(0.0017, 0.0008, np.abs(x) * PX) * (z > tip - 43) * (z < tip - 16))
        # As one reads it: behind, the picture is seen from the other side.
        emblem(c, x * PX * -turn * -1, Z(z) - Z(mid), tall)
        c.H += 0.0012 * c.mark["enamel"]

    add(name, "hips", P, [0, 0.12, 0.25, 0.38, 0.5, 0.62, 0.75, 0.88, 1], [0, 0.12, 0.28, 0.45, 0.62, 0.78, 0.9, 1], mat="cloth", relief=relief, paint=woven, mirror=False, out=(0, -turn, 0), lip=0.005, dense=0.95, open_=0.5)


tabard("tabard", [1028, 1023, 1018, 1014, 1011, 1009, 1007], (33, 45), 330, 597, 640, 1, 519, 0.3)
tabard("tabard-back", [1128, 1146, 1156, 1162, 1168, 1173, 1177], (37, 50), 322, 594, 641, -1, 496, 0.34)


def flank(u, v):
    """The coat's side, from under the tassets to the knee."""
    y = 425 + (572 + 13 * (1 - u) - 425) * v
    d = (46 + 16 * v) * (1 - u) + (80 + 33 * v) * u
    s = 1132 + 34 * v - (6 + 7 * v) * u**1.5 + 1.8 * np.sin(u * 5 + v)
    return np.stack([X(d), Y(s), Z(y)], -1)


add("flank", "hips>upperLeg", flank, [0, 0.25, 0.5, 0.75, 1], [0, 0.25, 0.5, 0.75, 1], mat="cloth", relief=lambda c: border(c, ("u0", "u1", "v1"), 0.0095, 0.0155), paint=woven, out=(0.3, 1, 0), lip=0.005, dense=0.7, open_=0.5)

# ---------------------------------------------------------------- mail and legs

LEGS = g.LEGS
add("seat", "hips", g.SEAT.band(0, 180, 322, 437), [0, 0.15, 0.3, 0.5, 0.7, 0.85, 1], [0, 0.4, 0.7, 0.85, 0.95, 1], mat="mail", relief=rings, lip=False, open_=0.5, twin=True, dense=0.7)
add("chausses", "upperLeg", LEGS.band(0, 360, 386, 500, -0.001), 10, [0, 0.33, 0.67, 1], mat="mail", relief=rings, lip=False, open_=0.72, dense=0.75)
take("knee-mail", "ankle-mail")
POINT = around([(-90, 486), (-45, 481), (-20, 474), (0, 466), (20, 474), (45, 481), (90, 486), (180, 482), (225, 485)])


def thigh(c):
    g.thigh(c)
    ridge(c, (c.u - 0.97) * 0.3, 0.002, 0.0008)


add("cuisse", "upperLeg", LEGS.band(-104, 100, POINT, lambda a: 546 + 2 * np.cos(np.radians(a)), 0.0065), [0, 0.1, 0.24, 0.38, 0.51, 0.65, 0.8, 0.92, 1], [0, 0.35, 0.7, 1], rim=("u0", "u1", "v0"), relief=g.with_mid(LEGS, thigh), gold=False, bead=(0.0055, 0.0022))
add("cuisse-back", "upperLeg", LEGS.band(98, 262, 480, lambda a: 532 + 8 * (np.abs(a - 180) / 82) ** 1.6, 0.0052), [0, 0.18, 0.4, 0.6, 0.82, 1], [0, 0.4, 1], rim=("v1",), relief=g.with_mid(LEGS, g.thigh_back))

KT2 = curve([0, 25, 55, 80, 100], [511, 522, 538, 546, 551])
KT = curve([0, 25, 55, 80, 100], [531, 540, 549, 551, 552])
KB = curve([0, 15, 35, 60, 80, 100], [618, 608, 594, 583, 579, 566])
add("knee-lame", "upperLeg", LEGS.band(-98, 98, lambda a: KT2(np.abs(a)), lambda a: KT(np.abs(a)) + 12, lambda u, v, a: 0.0105 + 0.006 * v * np.exp(-((a / 60) ** 2))), [0, 0.1, 0.24, 0.38, 0.5, 0.62, 0.76, 0.9, 1], [0, 1], rim=("v0", "u0", "u1"), bead=WIDE, relief=lambda c: ridge(c, (c.u - 0.5) * 0.17, 0.0024, 0.0011))


def knee(u, v):
    a = (2 * u - 1) * 100
    b = np.abs(a)
    top, low = KT(b), KB(b)
    y = top + (low - top) * v
    k = np.exp(-(((y - 557) / np.where(y < 557, 17, 27)) ** 2)) * np.clip(1 - (b / 78) ** 1.7, 0, 1)
    keel = 0.006 * np.exp(-((b / 9) ** 1.2)) * k
    fan = step(74, 98, b) * np.exp(-(((y - 561) / 16) ** 2))
    return LEGS.at(a, y, 0.0135 + 0.021 * k + keel + 0.011 * fan)


def cop(c):
    a = np.abs(2 * c.u - 1) * 100
    y = 830 - c.P[..., 2] / PX
    ridge(c, a * 0.0011, 0.0024, 0.0012)
    fold(c, (557 - y) * PX * np.clip(1.15 - a / 80, 0, 1), 0.004, 0.0008)
    gold_line(c, np.abs(np.hypot((a - 100) * 0.9, y - 561) - 21) * PX + 9 * (y < 545), 0.0026, 0.0014)


add("poleyn", "lowerLeg/upperLeg", knee, [0, 0.07, 0.16, 0.27, 0.38, 0.46, 0.5, 0.54, 0.62, 0.73, 0.84, 0.93, 1], [0, 0.12, 0.25, 0.38, 0.5, 0.64, 0.8, 1], rim=("u0", "u1", "v0", "v1"), relief=cop, dense=1.15, bead=WIDE, rivets=[(0.035, 0.45, 0.004, 0.002), (0.965, 0.45, 0.004, 0.002)])
for a0, a1, name in ((96, 172, "knee-strap"), (188, 264, "knee-strap-in")):
    g.band_of(LEGS, name, "upperLeg", a0, a1, lambda a: 549 + 0 * a, 9, 0.0075, 4, paint=leather)


def shin(c):
    a = np.abs(c.u * 2 - 1) * 92
    y = 830 - c.P[..., 2] / PX
    ridge(c, far_from(a * 0.47, y, [(0, 637), (9, 618), (17, 604), (34, 592)]) * PX, 0.0026, 0.0014)
    ridge(c, a * 0.0011 + 0.02 * (1 - step(622, 640, y)), 0.0026, 0.0015)
    gold_line(c, np.abs(y - (742 + 31 * (a / 92) ** 1.2)) * PX + 9 * (a > 78), 0.0024, 0.0013)
    c.H += 0.0006 * (fo.fbm(c.su * 14, c.sv * 14, 41, 2) - 0.5)


take("greave", relief=shin, bead=WIDE, rivets=[(0.955, 0.24, 0.004, 0.002), (0.955, 0.9, 0.004, 0.002)])
take("greave-back", gold=False)
GREY["greave-back"].rim = ("v0", "v1")
for name, y in (("shin-strap", 632), ("calf-strap", 673)):
    g.band_of(LEGS, name, "lowerLeg", 84, 278 if y < 650 else 140, lambda a, y=y: y + 4 * np.cos(np.radians(a)) + 4, 9.5, 0.0075, 7, paint=leather)
    g.buckle(name + "-buckle", LEGS, "lowerLeg", 112, y + 7.5, 0.03, 0.03, 0.0115)
take("sabaton-1", "sabaton-2", "sabaton-3", "sabaton-4", "sabaton-toe", "heel", "heel-block", "welt", gold=False)

for q in suit.pieces:
    if q.mat == "brass":
        q.paint = golden

if __name__ == "__main__":
    for p in suit.pieces:
        p.size()
    g.main(suit)
