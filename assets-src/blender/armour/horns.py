"""Armour 4, dark steel with pale gold rims, white dragons for shoulders, horns and a skirt of white scales (#295), after the owner's
sheet (private, aurelith-notes).

  blender -b -P assets-src/blender/armour/horns.py -- <out stem> [size]      (scripts/assets/build-armour.ts does this and packs it)

Body, hands and shoes are armour 1's (grey.py); shoulders and skirt come from dragon_parts.py. Numbers are pixels of the sheet, brought
to armour 1's scale. The sign on breast and buckle is the country's crest.
"""
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import numpy as np
from PIL import Image, ImageDraw

import dragon_parts as dp
import forge as fo
import grey as g
from forge import PX, Suit, Tube, X, Y, Z, crease, curve, far_from, fold, mix, ridge, rings, smooth_line, step
from grey import around, drawn, front, line, side

suit = Suit("horns")
GREY = {p.name: p for p in g.suit.pieces}
STEEL = (88, 89, 100)
DARK = (74, 75, 86)
BROWN = (66, 46, 40)
golden = dp.golden
steel = lambda c, seed: fo.steel(c, STEEL, seed)
dark = lambda c, seed: fo.steel(c, DARK, seed, 0.38)
leather = lambda c, seed: fo.leather(c, seed, BROWN)
BEAD = (0.0062, 0.0027)


def mail(c, seed):
    fo.mail(c, seed)
    c.col = c.col * (0.84, 0.83, 0.9)


def add(*a, gold=True, **k):
    """A plate of this suit: dark steel, its rims and rivets gold."""
    if k.get("mat", "steel") == "steel":
        k.setdefault("paint", steel)
        k.setdefault("bead", BEAD)
    if k.get("mat") == "mail":
        k.setdefault("paint", mail)
    if k.get("mat") == "leather":
        k.setdefault("paint", leather)
    p = suit.add(*a, **k)
    p.gilt = gold and k.get("mat", "steel") == "steel"
    return p


def take(*names, gold=True, paint=steel, **change):
    """Pieces of armour 1, in this suit's steel."""
    for n in names:
        p = GREY[n]
        p.gilt = gold and p.mat == "steel"
        if p.mat == "steel":
            p.paint = paint
        if p.mat == "mail":
            p.paint = mail
        if p.mat == "leather":
            p.paint = leather
        if p.mat == "brass":
            p.paint = golden
        for k, v in change.items():
            setattr(p, k, v)
        suit.pieces.append(p)


def gold_line(c, d, w=0.0038, h=0.002):
    """A band of gold laid over a plate, d metres from it."""
    c.H += h * np.sqrt(np.clip(1 - (d / w) ** 2, 0, 1)) - 0.0005 * np.exp(-(((d - w * 1.25) / 0.0013) ** 2))
    c.mark["gilt"] = np.maximum(c.mark.get("gilt", 0), step(w * 1.1, w * 0.85, d))


def inside(c, pts, view=front, soft=0.7):
    """How far inside a polygon of a view, in pixels (below nought outside)."""
    x, y = view(c)
    d = far_from(x, y, [*pts, pts[0]])
    odd = np.zeros(x.shape, bool)
    for (ax, ay), (bx, by) in zip(pts, [*pts[1:], pts[0]]):
        if ay != by:
            odd ^= ((ay > y) != (by > y)) & (x < (bx - ax) * (y - ay) / (by - ay) + ax)
    return np.where(odd, d, -d)


def gold_star(c, pts, view=side, high=0.006):
    """A boss of gold, its faces running up to a ridge."""
    d = inside(c, pts, view)
    k = step(-0.6, 0.5, d)
    c.H += k * 0.0016 + high * np.clip(d / 9, 0, 1)
    c.mark["gilt"] = np.maximum(c.mark.get("gilt", 0), k)


def crest(x, y, tall, k=8000):
    """The country's dragon, 0 to 1; x, y metres from its middle (y up)."""
    n = int(tall * 1.3 * k)
    im = Image.new("L", (n, n), 0)
    dr = ImageDraw.Draw(im)
    for ring in g.CREST:
        for i, r in enumerate(ring):
            dr.polygon([(n / 2 + a * tall * k, n / 2 - b * tall * k) for a, b in r], fill=0 if i else 255)
    a = fo.blur(np.asarray(im, np.float32) / 255, 3)
    i, j = x * k + n / 2, n / 2 - y * k
    ok = (i > 1) & (j > 1) & (i < n - 2) & (j < n - 2)
    m = np.zeros(x.shape)
    m[ok] = a[j[ok].astype(int), i[ok].astype(int)]
    return m


def blackened(c, k):
    c.col, c.rough, c.metal = mix(c.col, (6, 6, 9), k), c.rough * (1 - k) + 0.9 * k, c.metal * (1 - k)
    c.ao = c.ao * (1 - k)


# ================================================================ the trunk


def breast(c):
    d, y = front(c)
    gold_line(c, np.where(y > 190, d, 9) * PX, 0.0032)
    gold_line(c, drawn(c, [(0, 262), (7, 257), (15, 244), (25, 228), (35, 217), (57, 209), (68, 199)]), 0.0034)
    gold_line(c, drawn(c, [(9, 314), (11, 294), (20, 272), (31, 252), (46, 238), (58, 232), (69, 216)]), 0.0036)
    gold_line(c, drawn(c, [(46, 238), (56, 251), (67, 266)]), 0.003)
    for pts in ([(0, 221), (20, 206), (40, 191), (62, 178)], [(20, 314), (24, 290), (35, 268), (50, 252)], [(33, 314), (37, 295), (47, 277), (60, 264)]):
        ridge(c, drawn(c, pts), 0.0026, 0.001)
    x = np.where(c.P[..., 0] > 0, (c.P[..., 0] - X(38.5)) * 1.14, 9)
    m = crest(x, c.P[..., 2] - Z(188), 0.078)
    c.mark["enamel"] = m
    c.H += 0.0007 * m + 0.0006 * (fo.fbm(c.su * 16, c.sv * 16, 3, 2) - 0.5)


def paint_breast(c, seed):
    steel(c, seed)
    k = c.mark["enamel"]
    c.col, c.rough, c.metal = mix(c.col, np.array((232, 231, 236.0)) * (0.45 + 0.55 * c.ao[..., None]), k), c.rough * (1 - k) + 0.5 * k, c.metal * (1 - k)


take("breast", paint=paint_breast, relief=breast, dense=1.35, rivets=(), P=g.TRUNK.band(lambda v: -g.ARM(158 + v * 160), lambda v: g.ARM(158 + v * 160), lambda a: 157 + 13 * np.exp(-((a / 22) ** 2)), g.WAIST, 0.004))


def backplate(c):
    d, y = front(c)
    gold_line(c, np.where((y > 180) & (y < 276), d, 9) * PX, 0.0032)
    gold_line(c, drawn(c, [(0, 276), (11, 261), (22, 244), (35, 225), (46, 213), (50, 204)]), 0.0036)
    gold_line(c, drawn(c, [(11, 259), (20, 257), (35, 263), (43, 254), (52, 241), (64, 228)]), 0.0034)
    gold_line(c, drawn(c, [(60, 268), (51, 240), (52, 205), (50, 172)]), 0.003)
    for pts in ([(10, 308), (12, 285), (20, 268)], [(36, 308), (35, 290), (42, 272)]):
        ridge(c, drawn(c, pts), 0.0024, 0.0009)
    c.H += 0.0006 * (fo.fbm(c.su * 16, c.sv * 16, 4, 2) - 0.5)


take("back", relief=backplate, open_=0.5)
take("yoke", open_=0.6)
add("throat", "neck", Tube([(100, 0, 26, 1078, 1126), (122, 0, 26, 1080, 1128), (150, 0, 29, 1082, 1134)], mid=1104).band(0, 180, 100, 150), 6, 1, mat="mail", relief=rings, lip=False, dense=0.5, twin=True)

# The throat: a standing collar, the gorget under it with a long point on the breast and between the shoulders.
COLLAR = Tube([(112, 0, 39, 1071, 1149.5, 0.05), (122, 0, 38.5, 1070, 1148.5, 0.05), (134, 0, 40.5, 1068, 1147, 0.05), (147, 0, 46, 1064, 1148, 0.05), (160, 0, 49, 1066, 1149, 0.05), (174, 0, 52, 1066, 1149, 0.05)], mid=1106, back_wedge=0.03)
take("collar", relief=None, bead=(0.0075, 0.003), P=COLLAR.band(0, 180, g.TOP, lambda a: g.LOW(a) + 10, lambda u, v, a: 0.002 - 0.010 * step(0.35, 0.8, v)))
GORGET = Tube([(134, 0, 41.5, 1067, 1147, 0.05), (143, 0, 47, 1065, 1148, 0.05), (150, 0, 53, 1063, 1150, 0.05), (158, 0, 59, 1061, 1152, 0.05), (165, 0, 63, 1056, 1154, 0.05), (182, 0, 70.5, 1045, 1156, 0.05), (200, 0, 73, 1034, 1156, 0.05)], mid=1092, back_wedge=0.03)
GLOW = around([(0, 199), (4, 190), (9, 179), (15, 168), (28, 163), (45, 155), (60, 151), (90, 149), (120, 150), (143, 153), (160, 163), (171, 176), (180, 188), (189, 176), (200, 163), (217, 153), (240, 150), (270, 149), (300, 151), (315, 155), (332, 163), (345, 168), (351, 179), (356, 190)])


GTOP = around([(0, 165), (20, 158), (45, 149), (70, 143.5), (90, 141), (135, 138), (180, 138), (225, 138), (270, 141), (290, 143.5), (315, 149), (340, 158)])


def gorget(c):
    d, y = front(c)
    ridge(c, d * PX, 0.0024, 0.0013)
    s, _ = side(c)
    gold_line(c, np.where(s > 1100, drawn(c, [(0, 157), (10, 149), (23, 143), (37, 137)]), 1), 0.0028, 0.0016)
    fold(c, np.where(s > 1100, (y - 125 - 0.6 * (22 - d).clip(0)) * PX, 1), 0.003, 0.0012)


add("gorget", "upperChest", GORGET.band(0, 180, GTOP, GLOW, lambda u, v, a: 0.0085 - 0.0015 * (1 - v)), [0, 0.022, 0.05, 0.083, 0.15, 0.25, 0.37, 0.5, 0.65, 0.79, 0.89, 0.95, 1], [0, 0.5, 1], rim=("v1",), relief=gorget, twin=True, bead=(0.0062, 0.0027), rivets=[(0.26, 0.6, 0.0034, 0.0016), (0.79, 0.6, 0.0034, 0.0016)])


def shoulder_strap(u, v):
    """Over the shoulder from breast to back, what carries the dragons."""
    p = BRACE(v)
    return np.stack([X(p[..., 0] + (2 * u - 1) * 8), Y(p[..., 2]), Z(p[..., 1] + (2 * u - 1) * p[..., 3])], -1)


BRACE = curve(np.linspace(0, 1, 7), [(56, 172, 1050, 1), (56, 156, 1062, 3), (56, 143, 1080, 5), (57, 138, 1104, 6), (57, 142, 1130, 5), (56, 155, 1150, 3), (56, 176, 1158, 1)])
add("brace", "upperChest/shoulder", shoulder_strap, [0, 0.5, 1], [0, 0.15, 0.3, 0.42, 0.55, 0.68, 0.83, 1], mat="leather", relief=g.strap, lip=0.005, out=(0, 0, 1))


def frame(name, bone, P, u, v, wide, tall, share, r=0.0026):
    """A buckle upon any surface P(u, v), looking along its own normal."""
    at = lambda a, b: P(np.array([[a]], float), np.array([[b]], float))[0, 0]
    e = 0.01
    p, du, dv = at(u, v), fo.unit(at(u + e, v) - at(u - e, v)), fo.unit(at(u, v + e) - at(u, v - e))
    n = fo.unit(np.cross(du, dv))
    if n @ (p - np.array([0, Y(1100), p[2] - 0.1])) < 0:
        n = -n
    o = g.Tube.__new__(g.Tube)
    o.at = lambda a, t, out=0.0: p + du * (np.asarray(a, float) * 0.001) + dv * (np.asarray(t, float) * 0.001) + n * out
    o.c = lambda t: p - n
    g.buckle(name, o, bone, 0.0, 0.0, wide, tall, 0.003, r=r)


# Buckles go where this suit's pieces are, and share armour 1's chart.
g.suit = suit
g.add = lambda *a, **k: add(*a, **{**k, **({"paint": golden} if k.get("mat") == "brass" else {})})
take("buckle", "tongue")
frame("brace-buckle", "upperChest/shoulder", shoulder_strap, 0.5, 0.14, 0.038, 0.03, "buckle")
frame("brace-buckle-back", "upperChest/shoulder", shoulder_strap, 0.5, 0.86, 0.038, 0.03, "buckle")

# ================================================================ the helmet

SKULL = Tube([(36.5, 0, 1, 1086, 1094), (38.5, 0, 6, 1073, 1106), (43, 0, 13, 1063, 1115), (49, 0, 20, 1056, 1123), (56, 0, 26.5, 1050.5, 1129), (64, 0, 32, 1046, 1133.5), (74, 0, 36, 1042, 1137), (84, 0, 37, 1040, 1138), (97, 0, 35, 1041, 1136.5), (110, 0, 33, 1046, 1135), (122, 0, 31.5, 1052, 1134)], mid=1094, calm=0)
BROW = around([(0, 83), (16, 79), (33, 75), (66, 70.5), (92, 70.5), (110, 73), (140, 75), (180, 75), (220, 75), (250, 73), (268, 70.5), (294, 70.5), (327, 75), (344, 79)])


def skull(c):
    s, y = side(c)
    d = np.abs(c.P[..., 0]) / PX
    fore = s < 1092
    gold_line(c, d * PX + 9 * (s > 1096), 0.0034, 0.0026)
    gold_line(c, np.where(fore, far_from(d, y, smooth_line([(0, 77), (6, 68), (14, 62.5), (21, 57), (25, 50), (24, 43)])) * PX, 1), 0.0028, 0.0016)
    gold_line(c, np.where(fore, far_from(d, y, smooth_line([(21, 57), (28, 62), (35, 69)])) * PX, 1), 0.0024, 0.0014)
    ridge(c, np.where(fore, far_from(d, y, smooth_line([(0, 50), (3, 60), (6, 68)])) * PX, 1), 0.0022, 0.0012)
    ridge(c, np.where(s > 1092, d, 9) * PX, 0.0024, 0.0012)
    c.H += 0.0006 * (fo.fbm(c.su * 14, c.sv * 14, 6, 2) - 0.5)


add("skull", "head", SKULL.band(0, 180, 36.5, BROW, lambda u, v, a: 0.0035 * v), 12, [0, 0.03, 0.09, 0.18, 0.3, 0.45, 0.62, 0.8, 1], rim=("v1",), relief=skull, twin=True, dense=1.35)
for i, (t0, t1, n) in enumerate(((73, 91, 8), (88, 106, 8), (103, 120, 8)), 1):
    add(f"nape-{i}", "head", SKULL.band(72, 180, lambda a, t=t0: t + 0 * a, lambda a, t=t1: t + 1.5 * np.cos(np.radians(a)), lambda u, v, a, i=i: -0.006 + 0.0075 * v + 0.0 * i), 7, [0, 0.5, 1], rim=("v1",), gold=False, twin=True, paint=dark, relief=lambda c: ridge(c, np.abs(c.P[..., 0]), 0.0022, 0.001), dense=0.8)

VISOR = Tube([(66, 0, 37, 1042, 1136, 0.13), (78, 0, 38.5, 1040, 1136, 0.15), (92, 0, 37.5, 1040.5, 1136, 0.17), (105, 0, 35.5, 1042.5, 1136, 0.18), (118, 0, 32, 1045.5, 1134, 0.18), (128, 0, 28, 1048, 1130, 0.18), (138, 0, 24, 1051, 1126, 0.18)], mid=1094, calm=2)
LIPS = curve([0, 16, 33, 56, 74, 104], [93, 89.5, 84.5, 78.5, 72.5, 73])
SIGHT = lambda a: BROW(a)
CHIN = lambda a: 135.5 - 19 * np.sin(np.radians(np.clip(a, 0, 90))) ** 0.95


def slit(c, seed):
    c.col = mix((7, 9, 16), (16, 60, 150), np.exp(-((c.u - 0.42) / 0.24) ** 2) * np.exp(-((c.v - 0.5) / 0.3) ** 2))
    c.rough, c.metal, c.ao = np.full(c.u.shape, 0.9), np.zeros(c.u.shape), np.ones(c.u.shape)


add("slit", "head", VISOR.band(0, 100, lambda a: SIGHT(a) - 3, lambda a: LIPS(a) + 3, -0.006), 7, 1, gold=False, lip=False, twin=True, paint=slit, dense=0.5)


def eye(u, v):
    a = 6 + 42 * u
    y = (SIGHT(a) + LIPS(a)) / 2 + 0.8 + (2 * v - 1) * 3.6 * np.clip(np.sin(np.pi * np.clip(0.1 + 0.86 * u, 0, 1)), 0, 1) ** 0.55
    return VISOR.at(a, y, -0.0035)


def eye_glow(c, seed):
    r = np.maximum(np.abs(2 * c.v - 1), np.abs(2 * c.u - 1) ** 5)
    c.col = mix((214, 246, 255), (52, 150, 255), step(0.35, 1, r))
    c.rough, c.metal, c.ao = np.full(c.u.shape, 0.3), np.zeros(c.u.shape), np.ones(c.u.shape)


add("glow-eye", "head", eye, [0, 0.12, 0.35, 0.6, 0.85, 1], [0, 0.5, 1], gold=False, lip=False, paint=eye_glow, out=(0.3, -1, 0), dense=1.2)
BREATHS = [((10.5, 98), (7, 122), 1.55), ((19, 96), (15.2, 117), 1.6), ((26.5, 97), (23, 114), 1.5)]


def bevor(c):
    d, y = front(c)
    gold_line(c, d * PX, 0.0032, 0.0022)
    gold_line(c, far_from(d, y, smooth_line([(31, 82), (25.5, 93), (20.5, 105), (18.5, 115), (17.5, 128)])) * PX, 0.0026, 0.0016)
    hole = np.zeros(d.shape)
    for a, b, r in BREATHS:
        q = far_from(d, y, [a, b]) * PX
        r = r * PX * (1.1 - 0.35 * np.abs((y - (a[1] + b[1]) / 2) / 14))
        hole = np.maximum(hole, step(r, r * 0.75, q))
    c.H -= 0.004 * hole
    c.mark["hole"] = hole
    c.mark["gilt"] = c.mark["gilt"] * (1 - hole)
    c.H += 0.0005 * (fo.fbm(c.su * 16, c.sv * 16, 9, 2) - 0.5)


def paint_bevor(c, seed):
    steel(c, seed)
    blackened(c, c.mark["hole"])


add("bevor", "head", VISOR.band(0, curve([0, 0.18, 0.34, 0.5, 1], [106, 99, 88, 85, 86]), LIPS, CHIN, 0.0045), [0, 0.12, 0.26, 0.4, 0.54, 0.68, 0.84, 1], [0, 0.2, 0.45, 0.72, 1], rim=("v0", "u1"), relief=bevor, twin=True, dense=1.5, paint=paint_bevor)


# The horns: from the temple up and back, down again, and their points turned up.
HORN = [(28, 61, 1086), (35, 57, 1099), (42, 50, 1113), (48, 46.5, 1128), (53, 50, 1143), (56, 58, 1156), (56.5, 64, 1168), (53.5, 62, 1180), (50, 57, 1191), (46, 48, 1201)]
_h = curve(np.linspace(0, 1, len(HORN)), HORN)
THICK = curve([0, 0.06, 0.3, 0.55, 0.78, 0.9, 1], [12.5, 12, 10.8, 9.6, 7.2, 4.2, 0.1])
RINGS = 15


def horn(u, v):
    p = _h(v)
    e = 0.03
    t = _h(np.minimum(v + e, 1)) - _h(np.maximum(v - e, 0))
    P = lambda q: np.stack([X(q[..., 0]), Y(q[..., 2]), Z(q[..., 1])], -1)
    t = fo.unit(np.stack([t[..., 0], t[..., 2], -t[..., 1]], -1))
    o = fo.unit(np.array([1.0, 0, 0]) - t * t[..., :1])
    f = np.cross(t, o)
    a = u * 2 * np.pi
    r = THICK(v) * PX * (1 + 0.06 * np.cos(2 * a))
    return P(p) + (o * np.cos(a)[..., None] + f * np.sin(a)[..., None]) * r[..., None]


def horn_relief(c):
    """Rings, each rising out of the one before."""
    q = c.v**0.9 * RINGS + 0.1 * np.sin(c.u * 4 * np.pi)
    w = q - np.floor(q)
    k = step(1.0, 0.8, c.v)
    c.H += 0.0034 * k * (w**1.5 - step(0.92, 1.0, w) * w**1.5)
    c.mark["line"] = 0.9 * k * np.exp(-(((w - 0.86) / 0.07) ** 2))
    c.mark["shade"] = k * np.exp(-np.minimum(w, 1 - w) / 0.07)
    c.H += 0.0008 * (fo.fbm(c.u * 24, c.v * 9, 3, 3) - 0.5)


def horny(c, seed):
    cloud = fo.fbm(c.su * 30, c.sv * 24, seed, 3)
    grain = fo.fbm(c.u * 50, c.v * 10, seed + 3, 3)
    col = mix(np.array((74, 66, 70.0)), (50, 44, 50), c.v) * (0.72 + 0.35 * cloud + 0.3 * (grain - 0.3))[..., None]
    col = mix(col, (150, 122, 92), 0.6 * c.mark["line"])
    col = mix(col, (18, 15, 19), np.clip(0.75 * c.mark["shade"] + (1 - c.ao), 0, 0.85))
    c.col, c.rough, c.metal = col, 0.5 + 0.2 * (cloud - 0.5), np.zeros(c.u.shape)


add("horn", "head", horn, 10, [0, 0.08, 0.17, 0.26, 0.35, 0.44, 0.53, 0.61, 0.69, 0.77, 0.85, 0.93, 1], gold=False, lip=False, relief=horn_relief, paint=horny, dense=1.1, open_=0.5)

# ================================================================ shoulders and arms

dp.shoulder(suit)
take("sleeve", open_=0.6)
ARMS = g.ARMS
for name, y, tall, lean in (("arm-strap-1", 240, 12, 4), ("arm-strap-2", 262, 11, 6)):
    g.band_of(ARMS, name, "upperArm", 0, 360, lambda a, y=y, lean=lean: y - lean * np.sin(np.radians(a)), tall, 0.005, 12, dense=0.8)

CTOP = around([(-90, 312), (-45, 309), (0, 302), (45, 288), (72, 278), (90, 274), (108, 278), (135, 288), (180, 303), (225, 310)])
CLOW = around([(-90, 331), (-45, 331), (0, 333), (45, 338), (75, 348), (90, 352), (110, 345), (135, 338), (180, 333), (225, 331)])


def cup(u, v, a):
    y = CTOP(a) + (CLOW(a) - CTOP(a)) * v
    k = np.exp(-(((a - 95) / 62) ** 2))
    return 0.0085 + 0.0062 * v + 0.02 * k * np.exp(-(((y - 311) / 20) ** 2)) + 0.007 * k * (1 - v) + 0.01 * np.exp(-(((a - 150) / 26) ** 2)) * np.exp(-(((y - 315) / 12) ** 2))


def couter(c):
    s, y = side(c)
    out = c.P[..., 0] > X(114)
    for pts in ([(1109, 289), (1114, 304), (1125, 311), (1114, 318), (1099, 351), (1101, 318), (1080, 309), (1102, 305)], [(1131, 301), (1134, 311), (1143, 318), (1134, 322), (1126, 338), (1126, 321), (1117, 316), (1127, 311)]):
        x = inside(c, pts, side)
        k = step(-0.6, 0.5, x) * out
        c.H += k * 0.0018 + 0.0065 * np.clip(x / 7, 0, 1) * out
        c.mark["gilt"] = np.maximum(c.mark.get("gilt", 0), k)
    ridge(c, np.where(out & (y < 300), (s - 1111) * PX, 1), 0.0024, 0.0013)
    fold(c, (y - (320 - 0 * s)) * PX * ~out - 1.0 * out, 0.003, 0.001)


add("couter", "lowerArm/upperArm", ARMS.band(-90, 270, CTOP, CLOW, cup), [0, 0.1, 0.2, 0.3, 0.38, 0.44, 0.5, 0.56, 0.62, 0.7, 0.8, 0.9, 1], [0, 0.2, 0.42, 0.62, 0.82, 1], rim=("v0",), relief=couter, dense=1.25)


def vambrace(c):
    ridge(c, (c.u - 0.62) * 0.16, 0.0026, 0.0013)


take("vambrace-inner", paint=dark)
take("vambrace", relief=vambrace, rivets=(), P=ARMS.band(g.INNER_EDGE, lambda v: 190 - 6 * v, lambda a: 318 + 0 * a, 386, lambda u, v, a: 0.0105 + 0.004 * v**2))
GREY["cuff"].rim = ("v1", "u0", "u1")
GREY["cuff"].P = ARMS.band(-14, 200, lambda a: 377 - 4 * np.cos(np.radians((a - 90) * 2)), lambda a: 403 + 5 * np.sin(np.radians(a)), lambda u, v, a: 0.0185 + 0.0095 * v**1.6 * np.clip(np.sin(np.radians(a)) + 0.4, 0.35, 1))
take("cuff", "vambrace-strap", "vambrace-buckle", "vambrace-buckle-tongue", "wrist-strap") if "vambrace-buckle" in GREY else take("cuff", "vambrace-strap", "wrist-strap")
take("vambrace-buckle-2", "vambrace-buckle-2-tongue", "wrist-buckle", "wrist-buckle-tongue")
GLOVE = lambda c, seed: fo.steel(c, (74, 73, 84), seed, 0.4)
take("palm", paint=GLOVE, gold=False)
take("wrist-lame", "backhand")
take(*(n for n in GREY if n.split("-")[0] in ("index", "middle", "ring", "little", "thumb")), gold=False, paint=GLOVE)

# ================================================================ the waist

WAIST = Tube([(278, 0, 61, 1029, 1128), (292, 0, 60, 1031, 1126), (303, 0, 62, 1031, 1128), (318, 0, 67, 1030, 1131), (335, 0, 74, 1029, 1138), (352, 0, 82, 1028, 1146)], mid=1090, box=0.92)
add("waist", "hips/spine", WAIST.band(lambda v: 31 - 9 * v, 180, lambda a: 286 + 6 * step(100, 180, a), 308, 0.0065), [0, 0.1, 0.25, 0.4, 0.55, 0.7, 0.85, 1], [0, 1], rim=("v0", "u0"), twin=False, relief=None)
BELT = around([(0, 303), (90, 300), (180, 304), (270, 300)])
g.band_of(WAIST, "belt", "hips/spine", 0, 180, BELT, 20, 0.0165, 18, twin=True, rivets=[(0.2, 0.5, 0.0028, 0.0014), (0.24, 0.5, 0.0028, 0.0014), (0.42, 0.5, 0.0028, 0.0014), (0.46, 0.5, 0.0028, 0.0014), (0.62, 0.5, 0.0028, 0.0014), (0.66, 0.5, 0.0028, 0.0014)])
g.band_of(WAIST, "belt-low", "hips/spine", 38, 178, lambda a: 318 + 9 * np.sin(np.radians((a - 38) * 180 / 140)), 13, 0.0255, 12)
for a in (47, 135):
    add(f"keeper-{a}", "hips/spine", WAIST.band(a - 6, a + 6, 297, 329, 0.0205), 2, 2, mat="leather", relief=g.strap, lip=0.004, share=None if a == 47 else "keeper-47", dense=1.1, out=(math.sin(math.radians(a)), -math.cos(math.radians(a)), 0))
g.buckle("belt-buckle-side", WAIST, "hips/spine", 62, 312, 0.03, 0.048, 0.0185, r=0.0032)
g.buckle("belt-buckle-back", WAIST, "hips/spine", 180, 314, 0.05, 0.05, 0.0185, r=0.0036)
for q in suit.pieces[-2:]:
    q.mirror = False

ROUND = [(0, 0.0095), (0.55, 0.0095), (0.74, 0.0085), (0.78, 0.0125), (0.88, 0.0135), (0.95, 0.0125), (1, 0.0)]


def boss(u, v):
    a, k = u * 2 * np.pi, 1 - v
    h = curve([q[0] for q in ROUND], [q[1] for q in ROUND])(k)
    return np.stack([np.sin(a) * k * X(17.5), Y(1030) - 0.0175 - h, Z(313) + np.cos(a) * k * 17.5 * PX], -1)


def boss_relief(c):
    m = crest(c.P[..., 0], c.P[..., 2] - Z(313.5), 0.062)
    c.H += 0.0028 * m
    c.mark["ground"] = (1 - m) * step(0.24, 0.28, c.v)


def paint_boss(c, seed):
    golden(c, seed)
    c.col = mix(c.col, (52, 36, 28), 0.72 * c.mark["ground"])


add("boss", "hips/spine", boss, 20, [0, 0.05, 0.12, 0.22, 0.26, 0.6, 1], gold=False, lip=False, mirror=False, relief=boss_relief, paint=paint_boss, out=(0, -1, 0), dense=1.6)

dp.skirt(suit, hem=curve([0, 0.15, 0.35, 0.55, 0.72, 0.84, 0.93, 1], [397, 406, 418, 436, 457, 464, 443, 410]), cols=3)

# ---------------------------------------------------------------- cloth

BLUE = (26, 44, 76)


def woven(c, seed):
    weave = fo.fbm(c.su * 700, c.sv * 700, seed, 2)
    cloud = fo.fbm(c.su * 18, c.sv * 9, seed, 3)
    col = np.array(BLUE, float) * (0.74 + 0.34 * cloud + 0.14 * (weave - 0.5))[..., None]
    col = mix(col, (52, 78, 122), 0.5 * np.clip(c.bend / 60, 0, 1))
    col = mix(col, (9, 13, 28), np.clip((1 - c.ao) ** 1.2, 0, 0.85))
    k = np.clip(c.mark.get("thread", 0 * c.u), 0, 1)
    twist = 0.86 + 0.26 * fo.fbm(c.su * 420, c.sv * 420, seed + 9, 2)
    col = mix(col, np.array((186, 148, 98), float) * (twist * (0.6 + 0.4 * c.ao))[..., None], k)
    c.col, c.rough, c.metal = col, 0.84 - 0.34 * k, 0.55 * k


def thread(c, k, h=0.0011):
    c.mark["thread"] = np.maximum(c.mark.get("thread", 0), k)
    c.H += h * k


def border(c, sides, wide=0.0075, line_=0.0165, thin=0.0024):
    e = np.minimum.reduce([c.edge[s] for s in sides])
    thread(c, step(wide, wide - 0.0012, e))
    thread(c, step(thin / 2 + 0.0006, thin / 2 - 0.0006, np.abs(e - line_)))


def tabard(name, at, half, y0, y1, tip, turn):
    """A cloth from under the apron, its end a point; `at` its line in the side view."""
    wide, fall = curve([0, 1], half), curve(np.linspace(0, 1, len(at)), at)

    def P(u, v):
        q = np.abs(2 * u - 1)
        y = y0 + (y1 - y0) * v + (tip - y1) * (1 - q) * v**3
        s = fall(v) + turn * wide(v) * 0.34 * q**2.2 + 1.3 * np.sin(q * 5.2 + 1.2 * v) * v
        return np.stack([X((2 * u - 1) * wide(v)), Y(s), Z(y)], -1)

    def relief(c):
        border(c, ("u0", "u1", "v1"))
        x, y = np.abs(c.P[..., 0]) / PX, 830 - c.P[..., 2] / PX
        z = tip - y
        # A blade of gold that stands on the point, leaves and curls on either side.
        for pts, w in (([(0, 9), (0, 82)], 1.5), ([(0, 12), (5, 22), (2.5, 34), (0, 46)], 1.0), ([(1, 24), (8, 27), (13, 33), (12, 38), (8.5, 37.5), (9, 34.5)], 1.0), ([(2, 36), (8, 44), (7, 52), (3, 56), (0, 66)], 1.0), ([(9, 27), (17, 32), (23, 41), (26, 50)], 0.9), ([(4, 20), (9, 17), (11, 12.5)], 0.9)):
            d = far_from(x, z, smooth_line(pts))
            thread(c, step(0.78 * w + 0.3, 0.78 * w - 0.3, d * np.where(z > 60, 1 + (z - 60) / 26, 1)))

    add(name, "hips", P, [0, 0.12, 0.25, 0.38, 0.5, 0.62, 0.75, 0.88, 1], [0, 0.15, 0.32, 0.5, 0.68, 0.84, 1], mat="cloth", relief=relief, paint=woven, mirror=False, out=(0, -turn, 0), lip=0.004, dense=1.0, open_=0.5)


tabard("tabard", [1037, 1032, 1028, 1024, 1021, 1020, 1019], (33, 34), 355, 531, 570, 1)
tabard("tabard-back", [1146, 1158, 1164, 1168, 1171, 1174], (36, 48), 370, 585, 637, -1)


def sheet_of(rows):
    """A hanging panel by its two edges: rows (v, (d, y, s) inner, (d, y, s) outer)."""
    f = curve([r[0] for r in rows], [[*r[1], *r[2]] for r in rows])

    def P(u, v, bow=3.0):
        q = f(v)
        p = q[..., :3] * (1 - u[..., None]) + q[..., 3:] * u[..., None]
        k = np.sin(np.pi * u)
        return np.stack([X(p[..., 0] + 0.5 * bow * k), Y(p[..., 2] + bow * k), Z(p[..., 1])], -1)

    return P


tail = sheet_of([(0, (66, 392, 1147), (88, 402, 1126)), (0.35, (88, 480, 1160), (110, 470, 1142)), (0.7, (108, 560, 1169), (134, 545, 1152)), (0.9, (120, 606, 1174), (145, 598, 1160)), (1, (129, 637, 1177), (131, 634, 1175))])
add("tail", "hips/upperLeg", tail, [0, 0.25, 0.5, 0.75, 1], [0, 0.25, 0.5, 0.72, 0.9, 1], mat="cloth", relief=lambda c: border(c, ("u0", "u1")), paint=woven, out=(0.5, 1, 0), lip=0.004, dense=0.8, open_=0.5)
strip = sheet_of([(0, (50, 385, 1156), (74, 392, 1150)), (0.5, (62, 475, 1160), (88, 480, 1158)), (0.88, (71, 540, 1163), (100, 556, 1163)), (1, (73, 549, 1163), (104, 570, 1165))])
add("strip", "hips/upperLeg", strip, [0, 0.5, 1], [0, 0.35, 0.7, 1], rim=("u0", "u1", "v1"), relief=lambda c: ridge(c, (c.u - 0.55) * 0.06, 0.003, 0.0013), out=(0, 1, 0), lip=0.005, rivets=[(0.3, 0.9, 0.003, 0.0016)], dense=0.9)
add("tail-lining", "hips/upperLeg", lambda u, v: tail(u, v) - [0, 0.008, 0], [0, 0.5, 1], [0, 0.5, 0.9, 1], mat="cloth", relief=lambda c: border(c, ("u0", "u1")), paint=woven, out=(0.2, -1, 0), lip=False, dense=0.7, open_=0.5)
lining = sheet_of([(0, (0, 380, 1140), (74, 395, 1140)), (0.4, (0, 470, 1148), (92, 482, 1151)), (0.8, (0, 565, 1157), (112, 564, 1161)), (1, (0, 604, 1160), (121, 606, 1167))])


def ragged(u, v):
    p = lining(u, v)
    p[..., 2] -= 44 * PX * np.exp(-(((u - 0.24) / 0.09) ** 2)) * v**4
    return p


add("lining", "hips/upperLeg", ragged, [0, 0.12, 0.24, 0.36, 0.55, 0.78, 1], [0, 0.35, 0.7, 0.9, 1], mat="cloth", paint=lambda c, seed: fo.cloth(c, seed, (26, 32, 50)), out=(0, -1, 0), lip=False, twin=True, dense=0.4, open_=0.5)

# ================================================================ legs

LEGS = g.LEGS
add("seat", "hips", g.SEAT.band(0, 180, 322, 437), [0, 0.15, 0.3, 0.5, 0.7, 0.85, 1], [0, 0.4, 0.7, 0.85, 0.95, 1], mat="mail", relief=rings, lip=False, open_=0.5, twin=True, dense=0.6)
add("chausses", "upperLeg", LEGS.band(0, 360, 386, 548, -0.001), 10, [0, 0.25, 0.5, 0.75, 1], mat="mail", relief=rings, lip=False, open_=0.7, dense=0.75)
take("knee-mail", "ankle-mail", open_=0.6)


def chevron(y0, fall, wide=62.0, p=1.0):
    return lambda a: y0 + fall * (np.abs(a) / wide).clip(0, 1.5) ** p


def thigh(c):
    g.thigh(c)
    y = 830 - c.P[..., 2] / PX
    a = np.degrees(np.arctan2(c.P[..., 0] - c.mid[..., 0], -(c.P[..., 1] - c.mid[..., 1])))
    ridge(c, np.abs(a - 62) * 0.0011, 0.0022, 0.001)


for i, (top, low, out) in enumerate(((lambda a: np.interp(a, [-90, -45, -10, 30, 60, 100], [468, 463, 452, 434, 424, 420]), chevron(486, 24), 0.0045), (chevron(450, 12, 40, 1.0), chevron(518, 28), 0.0068), (chevron(480, 30), 564, 0.0085)), 1):
    f = fo.fn(top)
    add(f"cuisse-{i}", "upperLeg", LEGS.band(-96, 104, f, low, lambda u, v, a, o=out: o + 0.002 * (1 - v)), [0, 0.1, 0.24, 0.37, 0.48, 0.59, 0.72, 0.86, 1], [0, 0.5, 1], rim=("u0", "u1", "v0"), relief=g.with_mid(LEGS, thigh), dense=0.95)
for name, y in (("thigh-strap-1", 447), ("thigh-strap-2", 488)):
    g.band_of(LEGS, name, "upperLeg", 88, 285, lambda a, y=y: y + 4 * np.sin(np.radians(a - 88)), 12, 0.0115, 9, dense=0.8)
    g.buckle(name + "-buckle", LEGS, "upperLeg", 112, y + 7.5, 0.036, 0.036, 0.0155)

KT = curve([0, 20, 45, 70, 98], [519, 528, 543, 554, 562])
KB = curve([0, 14, 30, 50, 74, 98], [631, 615, 602, 593, 588, 580])


def knee(u, v):
    a = (2 * u - 1) * 98
    b = np.abs(a)
    top, low = KT(b), KB(b)
    y = top + (low - top) * v
    k = np.exp(-(((y - 565) / 30) ** 2)) * np.clip(1 - (b / 90) ** 1.7, 0, 1)
    return LEGS.at(a, y, 0.0125 + 0.019 * k + 0.004 * np.exp(-((b / 10) ** 1.2)) + 0.008 * step(70, 98, b) * np.exp(-(((y - 571) / 14) ** 2)))


def cop(c):
    a = np.abs(2 * c.u - 1) * 98
    ridge(c, a * 0.0011, 0.0026, 0.0015)
    c.H += 0.0005 * (fo.fbm(c.su * 16, c.sv * 16, 9, 2) - 0.5)


add("poleyn", "lowerLeg/upperLeg", knee, [0, 0.1, 0.22, 0.34, 0.43, 0.5, 0.57, 0.66, 0.78, 0.9, 1], [0, 0.18, 0.36, 0.52, 0.7, 0.85, 1], rim=("u0", "u1", "v0", "v1"), relief=cop, dense=1.15, bead=(0.0075, 0.003))


def knuckles(u, v):
    """The root of three claws, one boss of gold across the knee."""
    a = (2 * u - 1) * 62
    hump = np.exp(-((a / 15) ** 2)) + 0.72 * np.exp(-(((np.abs(a) - 42) / 15) ** 2))
    top, low = 556 - 7 * hump + 5 * (np.abs(a) / 62) ** 3, 572 + 9 * hump - 6 * (np.abs(a) / 62) ** 3
    swell = np.sin(np.pi * np.clip(0.04 + 0.92 * v, 0, 1)) ** 0.7
    return LEGS.at(a, top + (low - top) * v, 0.016 + (0.010 + 0.024 * hump) * swell + 0.006 * hump * v)


def knuckle_relief(c):
    a = np.abs((2 * c.u - 1) * 62)
    for k in (0, 42):
        ridge(c, (a - k) * 0.0011, 0.0024, 0.0016)
    crease(c, (a - 23) * 0.0011, 0.0024, 0.0026)
    fold(c, (0.34 + 0.1 * np.cos(a / 42 * 2 * np.pi) - c.v) * 0.07, 0.003, 0.0012)


add("knuckles", "lowerLeg/upperLeg", knuckles, [0, 0.11, 0.18, 0.26, 0.33, 0.42, 0.5, 0.58, 0.67, 0.74, 0.82, 0.89, 1], [0, 0.18, 0.5, 0.82, 1], gold=False, lip=0.006, mat="brass", paint=golden, relief=knuckle_relief, out=(0, -1, 0), dense=1.4, open_=0.5)


def talon(a, size=1.0):
    """A claw of gold below it, its point hanging free."""
    y = 568 + np.array([-4, 3, 12, 22, 31, 39]) * size
    out = np.array([0.024, 0.034, 0.040, 0.043, 0.043, 0.040]) * (0.35 + 0.65 * size)
    path = curve(np.linspace(0, 1, 6), LEGS.at(np.array([a, a, a, a * 0.98, a * 0.94, a * 0.88]), y, out))
    R = curve([0, 0.2, 0.45, 0.72, 0.9, 1], [8.6, 8.4, 6.6, 4.0, 1.8, 0.05])

    def P(u, v):
        e = 0.03
        t = fo.unit(path(np.minimum(v + e, 1)) - path(np.maximum(v - e, 0)))
        o = np.array([math.cos(math.radians(a)), math.sin(math.radians(a)), 0])
        o = fo.unit(o - t * (t @ o)[..., None])
        f = np.cross(t, o)
        q = u * 2 * np.pi
        r = R(v) * PX * (0.25 + 0.75 * size) * (1 + 0.16 * np.abs(np.cos(q)) ** 3)
        return path(v) + (o * np.sin(q)[..., None] + f * np.cos(q)[..., None]) * r[..., None]

    return P


for i, (a, size) in enumerate(((0, 1.0), (42, 0.66), (-42, 0.66))):
    add("talon" if not i else f"talon-{i}", "lowerLeg/upperLeg", talon(a, size), 8, [0, 0.2, 0.45, 0.72, 1], gold=False, lip=False, mat="brass", paint=golden, relief=lambda c: ridge(c, np.minimum(np.abs(c.u - 0.5), np.minimum(c.u, 1 - c.u)) * 0.1, 0.0024, 0.0013), share="talon" if i else None, dense=1.3, open_=0.55)

CALF = around([(0, 673), (15, 660), (35, 647), (60, 638), (90, 635), (130, 637), (160, 645), (180, 653), (200, 645), (230, 638), (270, 637), (300, 641), (325, 648), (345, 660)])


def flare(c):
    a = np.abs(c.P[..., 0] - c.mid[..., 0])
    ridge(c, a, 0.0026, 0.0015)
    y = 830 - c.P[..., 2] / PX
    gold_line(c, np.abs(y - 599) * PX + 9 * (c.P[..., 1] < c.mid[..., 1] + 0.01), 0.002, 0.0012)
    s, _ = side(c)
    gold_line(c, np.abs(s - (1108 + 0.3 * (y - 600))) * PX + 9 * (y < 602), 0.0022, 0.0012)


add("calf-plate", "lowerLeg", LEGS.band(0, 360, lambda a: 590 - 5 * np.cos(np.radians(a - 180)).clip(0), CALF, lambda u, v, a: 0.0085 + 0.006 * v), [0, 0.04, 0.1, 0.17, 0.25, 0.36, 0.45, 0.5, 0.55, 0.64, 0.75, 0.83, 0.9, 0.96, 1], [0, 0.35, 0.7, 1], rim=("v0", "v1"), relief=g.with_mid(LEGS, flare), dense=1.05)
g.band_of(LEGS, "calf-strap", "lowerLeg", 78, 172, lambda a: 591 + 0 * a, 10, 0.014, 5)
g.buckle("calf-buckle", LEGS, "lowerLeg", 100, 596, 0.032, 0.032, 0.0185)


def shin(c):
    a = np.abs(c.u * 2 - 1) * 92
    gold_line(c, a * 0.0011, 0.0026, 0.0016)
    c.H += 0.0006 * (fo.fbm(c.su * 14, c.sv * 14, 41, 2) - 0.5)


take("greave", relief=shin, bead=(0.0068, 0.0029), rivets=[(0.955, 0.93, 0.004, 0.002)])
take("greave-back", relief=lambda c: ridge(c, (c.u * 2 - 1) * 92 * 0.0011, 0.0026, 0.0013))
GREY["greave-back"].rim = ("v0", "v1")
take("ankle-strap", "ankle-buckle", "ankle-buckle-tongue")
take("sabaton-1", "sabaton-2", "sabaton-3", "sabaton-4", bead=(0.005, 0.0022))
take("sabaton-toe", "heel", "heel-block", "welt", bead=(0.005, 0.0022))

if __name__ == "__main__":
    for p in suit.pieces:
        p.size()
    g.main(suit)
