"""Armour 3, black steel with gold lines, white dragons on the shoulders, a half cape and a red sash (#295), after the owner's sheet
(private, aurelith-notes).

  blender -b -P assets-src/blender/armour/sash.py -- <out stem> [size]      (scripts/assets/build-armour.ts does this and packs it)

The body under it, the hands and the shoes are armour 1's (grey.py); gold, thread and the grown dragon come from suit 2 (plume.py).
The sheet's figure has a shorter trunk and longer legs than that body: its rows were brought to ours first (crown 32, chin 140, belt 336,
knee 572, sole 830), so the numbers here are armour 1's pixels: `d` from the middle (the wearer's left is above nought), `y` down, `s` in
the side view.
"""
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import numpy as np

import forge as fo
import grey as g
import plume as pl
from forge import PX, Suit, Tube, X, Y, Z, crease, curve, far_from, fold, mix, ridge, rings, smooth_line, step
from grey import around, drawn, front, side
from plume import gold_line, golden, thread

suit = Suit("sash")
BODY = {**pl.GREY, **{p.name: p for p in pl.suit.pieces}}
ARMS, LEGS, HIPS = g.ARMS, g.LEGS, g.HIPS
BROWN = (70, 46, 36)
SILVER = (196, 196, 208)


def black(c, seed, k=1.0):
    """Steel blued almost black: as worn as the bright one, only darker, its edges and scratches too."""
    fo.steel(c, (116, 117, 134), seed, 0.27)
    c.col = c.col * (np.array((0.5, 0.505, 0.62)) * k)


def silver(c, seed):
    fo.steel(c, SILVER, seed, 0.34)


leather = lambda c, seed: fo.leather(c, seed, BROWN)


def add(*a, gold=True, **k):
    """A plate of this suit: black steel, its rims and rivets gold."""
    plain = k.get("mat", "steel") == "steel"
    if plain and not k.get("paint"):
        k["paint"] = black
    p = suit.add(*a, **k)
    p.gilt = gold and plain
    return p


def take(*names, gold=True, paint=black, **change):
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
worn = lambda c, k=0.0006, f=16, s=3: c.__setattr__("H", c.H + k * (fo.fbm(c.su * f, c.sv * f, s, 2) - 0.5))


def raster(rings_, k=600):
    """Rings of points, in heads, as a picture."""
    from PIL import Image, ImageDraw

    im = Image.new("L", (int(1.4 * k), int(1.4 * k)), 0)
    dr = ImageDraw.Draw(im)
    for ring in rings_:
        for i, r in enumerate(ring):
            dr.polygon([((x + 0.7) * k, (0.7 - y) * k) for x, y in r], fill=0 if i else 255)
    return np.asarray(im, float) / 255


CREST = raster(g.CREST)
CREST_SOFT = fo.blur(CREST.astype(np.float32), 9)


def crest(x, y, tall, soft=False):
    """The country's sign at x, y metres from its middle."""
    a = CREST_SOFT if soft else CREST
    k = a.shape[0] / 1.4 / tall
    i, j = np.clip(x * k + a.shape[1] / 2, 0, a.shape[1] - 1.01), np.clip(a.shape[0] / 2 - y * k, 0, a.shape[0] - 1.01)
    i0, j0 = i.astype(int), j.astype(int)
    fx, fy = i - i0, j - j0
    return (a[j0, i0] * (1 - fx) + a[j0, i0 + 1] * fx) * (1 - fy) + (a[j0 + 1, i0] * (1 - fx) + a[j0 + 1, i0 + 1] * fx) * fy


# ================================================================ the trunk

THIN = (0.0036, 0.0022)
FRONT = ([(44, 157), (31, 164), (19, 177), (10, 194), (5, 214), (2.5, 238)], [(64, 224), (52, 237), (39, 246), (27, 260), (17, 278), (10, 296), (5.5, 318)], [(60, 264), (51, 271), (39, 280), (29, 292), (21, 306), (18, 318)], [(62, 297), (48, 298), (38, 302), (31, 312)])


def breast(c):
    for pts in FRONT:
        gold_line(c, far_from(*front(c), smooth_line(pts)) * PX, *THIN)
    for pts in ([(50, 211), (36, 215), (21, 226), (10, 244), (5, 262)], [(62, 214), (47, 231), (35, 245)], [(47, 180), (36, 192), (24, 204)]):
        ridge(c, drawn(c, pts), 0.0028, 0.0011)
    d, y = front(c)
    gold_line(c, d * PX, 0.0038, 0.0026)
    pl.emblem(c, np.where(c.P[..., 0] > 0, (c.P[..., 0] - X(37)) * 1.16, 9), c.P[..., 2] - Z(206), 0.128)
    c.H += 0.0008 * c.mark["enamel"]
    worn(c)


def paint_breast(c, seed):
    black(c, seed)
    k = c.mark["enamel"]
    c.col, c.rough, c.metal = mix(c.col, np.array((226, 228, 238.0)) * (0.45 + 0.55 * c.ao[..., None]), k), c.rough * (1 - k) + 0.45 * k, c.metal * (1 - k)


take("breast", paint=paint_breast, relief=breast)


def backplate(c):
    for pts in ([(46, 155), (31, 166), (18, 185), (9, 206), (4, 234)], [(62, 222), (48, 238), (32, 252), (19, 272), (11, 302)], [(56, 297), (40, 298), (29, 302), (22, 314)]):
        gold_line(c, far_from(*front(c), smooth_line(pts)) * PX, *THIN)
    for pts in ([(52, 178), (40, 196), (30, 214), (12, 240)], [(30, 314), (34, 290), (48, 270)]):
        ridge(c, drawn(c, pts), 0.0028, 0.001)
    gold_line(c, np.abs(c.P[..., 0]), 0.0038, 0.0026)
    worn(c, s=4)


take("back", relief=backplate)
take("yoke", "throat", "neck-mail")


def gorget(c):
    gold_line(c, np.abs(c.P[..., 0]), 0.0036, 0.0022)
    fold(c, (c.v - 0.46) * 0.055, 0.0032, 0.0012)


take("gorget", relief=gorget)

# ================================================================ the helmet

SKULL = Tube([(25, 0, 1, 1106, 1110), (27, 0, 9, 1094, 1122), (31, 0, 16, 1084, 1132), (37, 0, 22, 1075, 1140), (45, 0, 27.5, 1067, 1146), (54, 0, 31.5, 1059.5, 1149), (63, 0, 34, 1053, 1150), (74, 0, 35, 1049, 1149), (86, 0, 35, 1052, 1148), (100, 0, 34, 1058, 1147), (114, 0, 33.5, 1064, 1146)], mid=1098, calm=0)


def dome(u, v):
    a = 180 * u
    y = 25 + (108 - 25) * v
    return SKULL.at(a, y, -0.02 * step(104, 86, a) * step(68, 80, y))


ANTLER = ([(3, 66), (10, 57), (18, 52), (25, 46), (27, 37)], [(12, 55.5), (10, 48), (5, 42)], [(18, 52), (23, 56), (30, 55)], [(5, 42), (9, 37), (8, 32)])


def skull(c):
    s, y = side(c)
    d = np.abs(c.P[..., 0]) / PX
    fore = s < 1094
    for pts in ANTLER:
        gold_line(c, np.where(fore, far_from(d, y, smooth_line(pts)) * PX, 1), 0.0022, 0.0015)
    ridge(c, np.where(~fore, c.P[..., 0], 1), 0.002, 0.0008)
    c.mark["black"] = step(1100, 1094, s) * step(66, 69, y)
    worn(c, 0.0007, 14, 6)


def dark_skull(c, seed):
    black(c, seed)
    k = c.mark["black"]
    c.col, c.rough, c.metal = mix(c.col, (3, 3, 5), k), c.rough * (1 - k) + 0.9 * k, c.metal * (1 - k)
    c.ao = c.ao * (1 - k)


add("skull", "head", dome, [0, 0.07, 0.15, 0.24, 0.34, 0.45, 0.6, 0.75, 0.88, 1], [0, 0.03, 0.08, 0.15, 0.24, 0.35, 0.46, 0.55, 0.66, 0.82, 1], relief=skull, twin=True, paint=dark_skull, lip=False, dense=1.15)

VISOR = Tube([(44, 0, 30, 1062, 1120, 0.1), (56, 0, 35, 1053.5, 1120, 0.14), (66, 0, 37.5, 1048.5, 1120, 0.16), (76, 0, 37.5, 1046, 1120, 0.18), (86, 0, 36, 1046, 1120, 0.19), (98, 0, 33.5, 1049.5, 1120, 0.2), (110, 0, 30.5, 1052.5, 1120, 0.2), (124, 0, 27, 1055.5, 1120, 0.2), (142, 0, 22, 1059, 1120, 0.2)], mid=1098, calm=2)
SIGHT = curve([0, 25, 50, 75, 110], [76, 71.5, 66.5, 61, 56])
LIPS = curve([0, 25, 50, 75, 110], [84.5, 80, 74.5, 69, 64])
CHIN = curve([0, 12, 30, 50, 70, 104], [141, 133, 121, 113, 108.5, 101])


def brow(c):
    c.mark["gilt"] = step(0.52, 0.6, c.v)
    gold_line(c, np.abs(c.P[..., 0]), 0.003, 0.0012)


add("brow", "head", VISOR.band(0, 104, lambda a: SIGHT(a) - 10, SIGHT, lambda u, v, a: -0.008 + 0.0135 * v**0.7), [0, 0.12, 0.28, 0.44, 0.58, 0.74, 0.88, 1], [0, 0.5, 1], rim=("v1",), relief=brow, twin=True, dense=1.2, bead=(0.0075, 0.003))


def glow(c, seed):
    """The eyes: white within, blue about it; light of their own comes with the suit's own material."""
    q = np.abs(c.v - 0.5) * 2
    k = np.clip(1 - c.u**3, 0, 1)
    col = mix((28, 96, 255), (222, 244, 255), np.clip(1.25 - 1.5 * q, 0, 1) * k)
    c.col, c.rough, c.metal = mix(col, (16, 60, 200), step(0.8, 1, c.u)), np.full(c.u.shape, 0.3), np.zeros(c.u.shape)
    c.ao = np.ones(c.u.shape)


add("glow-eyes", "head", VISOR.band(0, 62, lambda a: SIGHT(a) - 1 + 4.2 * (a / 62) ** 4, lambda a: LIPS(a) + 1 - 4.2 * (a / 62) ** 4, -0.0035), [0, 0.2, 0.45, 0.7, 0.88, 1], [0, 0.5, 1], paint=glow, gold=False, twin=True, lip=False, dense=0.9, open_=1)
BREATHS = [((8, 93), (6.5, 119), 1.75), ((19, 87), (14.5, 112), 1.7)]


def bevor(c):
    d, y = front(c)
    gold_line(c, d * PX, 0.0034, 0.0022)
    gold_line(c, far_from(d, y, smooth_line([(31, 74), (26.5, 82), (22, 95), (18.5, 110), (16.5, 124)])) * PX, 0.0024, 0.0017)
    hole = np.zeros(d.shape)
    for a, b, r in BREATHS:
        q = far_from(d, y, [a, b]) * PX
        r = r * PX
        hole = np.maximum(hole, step(r, r * 0.78, q))
        c.H += 0.0011 * np.exp(-(((q - r * 1.35) / 0.0016) ** 2))
    c.H -= 0.004 * hole
    c.mark["hole"] = hole
    worn(c, 0.0005, 16, 9)


def paint_bevor(c, seed):
    black(c, seed)
    k = c.mark["hole"]
    c.col, c.rough, c.metal = mix(c.col, (3, 3, 4), k), c.rough * (1 - k) + 0.95 * k, c.metal * (1 - k)
    c.ao = c.ao * (1 - k)


add("bevor", "head", VISOR.band(0, lambda v: 110 - 20 * v, LIPS, CHIN, 0.005), [0, 0.1, 0.22, 0.35, 0.5, 0.65, 0.82, 1], [0, 0.3, 0.65, 1], rim=("v0", "v1", "u1"), relief=bevor, twin=True, dense=1.4, bead=(0.0058, 0.0026), paint=paint_bevor, rivets=[(0.9, 0.8, 0.0036, 0.002)])

# The neck behind: two lames that flare out.
E1 = around([(70, 99), (85, 90), (105, 81), (130, 76), (155, 80), (180, 88), (205, 80), (230, 76), (255, 81), (275, 90), (290, 99)])
E2 = around([(64, 122), (85, 114), (110, 109), (135, 108), (160, 113), (180, 121), (200, 113), (225, 108), (250, 109), (275, 114), (296, 122)])
NAPE1 = Tube([(50, 0, 34, 1060, 1149), (66, 0, 35, 1060, 1151), (78, 0, 36, 1060, 1154), (90, 0, 37.5, 1060, 1160), (100, 0, 38, 1060, 1162)], mid=1104, back_wedge=0.03)
NAPE2 = Tube([(70, 0, 34.5, 1062, 1149), (90, 0, 35, 1062, 1152), (102, 0, 36.5, 1062, 1158), (112, 0, 39, 1060, 1166), (123, 0, 42, 1058, 1174)], mid=1104, back_wedge=0.03)
for name, tube, e, top, lo in (("nape-1", NAPE1, E1, 52, 74), ("nape-2", NAPE2, E2, 74, 66)):
    add(name, "head", tube.band(lo, 180, top, e, 0.002), [0, 0.13, 0.28, 0.45, 0.63, 0.82, 1], [0, 0.4, 0.75, 1], rim=("v1",), relief=lambda c: ridge(c, np.abs(c.P[..., 0]), 0.0024, 0.0011), bead=(0.006, 0.0027))
    # The seam lies behind this time: it is where the chart ends, not where it begins.


def blade(name, T, L, thick, paint, n=9, root=0.0, knots=None, **k):
    """A wing of the helmet: a lens between an upper and a lower edge, both (d, s, y) from root to tip."""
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
        out = np.where(out[..., :1] < 0, -out, out)
        s = np.sin(a)
        return (p + q) / 2 + up / 2 * np.cos(a)[..., None] + out * (np.sign(s) * np.abs(s) ** 1.25 * fat(v) * PX)[..., None]

    return add(name, "head", P, [0, 0.1, 0.25, 0.4, 0.5, 0.6, 0.75, 0.9, 1], n if knots is None else knots, paint=paint, lip=False, **k)


def pale(c, seed):
    """Bone-white steel, darker where it lies in the shade of its own fold."""
    fo.steel(c, (205, 202, 206), seed, 0.4)
    c.metal = c.metal * 0.45


def fin(c):
    ridge(c, (np.abs(c.u - 0.25) - 0.0) * 0.07 * (1.1 - c.v), 0.0022, 0.0016)
    c.H += 0.0012 * (fo.fbm(c.u * 9, c.v * 3, 5, 2) - 0.5)


UP_T = [(7, 1064, 54), (13, 1071, 34), (18, 1084, 18), (19, 1101, 6), (17, 1120, -1), (13.5, 1139, -6)]
UP_L = [(9, 1063, 57), (19, 1079, 45), (25, 1093, 35), (26, 1106, 25), (21, 1119, 12), (13.5, 1139.3, -5.6)]
blade("crest-wing", UP_T, UP_L, [1.2, 2.6, 2.8, 2.2, 1.3, 0.1], pale, relief=fin, dense=1.1, gold=False)
WING_T = [(36, 1086, 46), (33, 1100, 31), (31, 1121, 20), (32, 1144, 20), (37, 1168, 27), (42, 1187, 34), (45, 1204, 38)]
WING_L = [(40, 1090, 56), (43, 1106, 60), (46, 1124, 59), (47, 1142, 59), (47, 1160, 54), (46, 1182, 46), (45, 1204.2, 38.6)]
blade("wing", WING_T, WING_L, [3, 5, 5.5, 5, 3.6, 2.0, 0.1], pale, relief=fin, dense=1.1, gold=False)


def cup(u, v):
    """The dark shell the wing grows from."""
    a = (u - 0.5) * 2
    t = 0.02 + 0.56 * v
    w = curve([0, 0.12, 0.5, 0.85, 1], [0.55, 0.92, 0.86, 0.6, 0.4])(v)
    k = np.linspace(0, 1, 7)
    q = curve(k, np.array(WING_T, float))(t), curve(k, np.array(WING_L, float))(t)
    m = (q[0] + q[1]) / 2 + (q[1] - q[0]) / 2 * (a * w + 0.06)[..., None]
    lift = 2.4 + 4.6 * np.sqrt(np.clip(1 - a**2 * 0.8, 0, 1)) * curve([0, 0.2, 0.6, 1], [0.55, 1, 0.85, 0.5])(v)
    return np.stack([X(m[..., 0] + lift), Y(m[..., 1]), Z(m[..., 2] - 0.35 * lift)], -1)


add("wing-cup", "head", cup, [0, 0.12, 0.3, 0.5, 0.7, 0.88, 1], [0, 0.12, 0.3, 0.5, 0.75, 1], rim=("u0", "u1", "v0", "v1"), relief=lambda c: ridge(c, (c.u - 0.5) * 0.05, 0.0024, 0.0008), out=(1, 0, 0.4), bead=(0.0056, 0.0026))
add("pivot", "head", g.disc((X(44.5), Y(1101), Z(50)), 8.5 * PX, [(0, 0.0095), (0.3, 0.009), (0.55, 0.0068), (0.72, 0.0062), (0.84, 0.0078), (0.94, 0.0066), (1, -0.004)]), 14, [0, 0.06, 0.16, 0.3, 0.45, 0.7, 1], relief=lambda c: c.mark.__setitem__("gilt", step(0.34, 0.3, c.v)), lip=False, out=(1, 0, 0), dense=1.1)

COMB_O = [(1044.5, 79), (1050, 66), (1058, 52), (1066, 38), (1075, 25), (1086, 12)]
COMB_I = [(1052, 79), (1058, 66), (1065, 53), (1074, 41), (1084, 31), (1086.5, 13)]


def comb(u, v):
    k = np.linspace(0, 1, 6)
    o, i = curve(k, COMB_O)(u), curve(k, COMB_I)(u)
    q = i + (o - i) * v[..., None]
    d = curve([0, 0.15, 0.6, 1], [2.2, 3.6, 3.4, 0.1])(u) * (1 - v) ** 0.9 + 0.02
    return np.stack([X(d), Y(q[..., 0]), Z(q[..., 1])], -1)


def pale_gold(c, seed):
    golden(c, seed)
    c.col = mix(c.col, (238, 214, 176), 0.42)


add("comb", "head", comb, 9, [0, 0.5, 0.85, 1], lip=False, out=(1, 0, 0.3), mat="brass", paint=pale_gold)

# ================================================================ arms

take("sleeve")
for y, name in ((252, "arm-strap"), (277, "arm-strap-2")):
    g.band_of(ARMS, name, "upperArm", -190, 170, lambda a, y=y: y + 2 * np.cos(np.radians(a)), 10, 0.0062, 10, paint=leather)
    g.buckle(name + "-buckle", ARMS, "upperArm", -22, y + 7, 0.026, 0.028, 0.0092)

# The elbow and the forearm: one long plate with a point that stands off behind the elbow.
WT = curve([-12, 15, 45, 75, 97, 120, 150, 180, 200], [332, 328, 316, 297, 284, 292, 306, 320, 330])
WB = curve([-12, 15, 45, 70, 90, 115, 150, 180, 200], [337, 335, 340, 360, 352, 338, 335, 341, 346])
STAR = [(1120, 311), (1102, 319), (1110, 358), (1124, 331)]


def wing_out(u, v, a):
    k = np.exp(-(((a - 97) / 52) ** 2))
    return 0.0115 + 0.026 * k * (1 - v) ** 1.1 + 0.006 * np.exp(-(((v - 0.5) / 0.35) ** 2))


def elbow(c):
    s, y = side(c)
    # A star of gold, and the arches that run from it.
    d = far_from(s, y, [(1111, 305), (1111, 357)])
    w = curve([300, 311, 320, 335, 358], [0.1, 1.5, 7.5, 3.6, 0.3])(y)
    star = step(0.8, -0.8, d - w)
    c.H += 0.0045 * np.clip(1 - d / np.maximum(w, 0.3), 0, 1) * star
    c.mark["gilt"] = np.maximum(c.mark.get("gilt", 0), star)
    for pts in ([(1118, 322), (1130, 324), (1142, 330), (1150, 342)], [(1104, 322), (1096, 322), (1088, 328)]):
        gold_line(c, far_from(s, y, smooth_line(pts)) * PX, 0.0034, 0.0022)
    ridge(c, far_from(s, y, [(1124, 287), (1113, 312)]) * PX, 0.0026, 0.0014)


add("couter", "lowerArm/upperArm", ARMS.band(-12, 200, WT, WB, wing_out), [0, 0.1, 0.22, 0.34, 0.44, 0.515, 0.59, 0.7, 0.82, 0.92, 1], [0, 0.2, 0.45, 0.7, 1], rim=("v0", "v1", "u0", "u1"), relief=elbow, dense=1.25, bead=(0.0066, 0.003))


def vambrace(c):
    s, y = side(c)
    gold_line(c, far_from(s, y, smooth_line([(1109, 356), (1106, 368), (1099, 384)])) * PX, 0.003, 0.002)
    ridge(c, (c.u - 0.5) * 0.16, 0.0026, 0.0011)
    worn(c)


take("vambrace-inner")
take("vambrace", relief=vambrace)
take("cuff")
for name, y, tall in (("vambrace-strap", 343, 9.5), ("wrist-strap", 385, 7.5)):
    g.band_of(ARMS, name, "lowerArm", -190, 2, lambda a, y=y: y + 0 * a, tall, 0.0055, 6, paint=leather)
    g.buckle(name + "-buckle", ARMS, "lowerArm", -28, y + tall / 2, 0.024, 0.025, 0.0085)
GLOVE = lambda c, seed: black(c, seed, 0.85)
take("palm", paint=GLOVE, gold=False)
take("wrist-lame", "backhand")


def joint(c):
    gold_line(c, np.abs(c.v - 0.11) * c.sv[-1:], 0.0019, 0.0012)


take(*(n for n in pl.GREY if n.split("-")[0] in ("index", "middle", "ring", "little", "thumb")), relief=joint)

# ================================================================ the waist: sash, belt, buckle

RED = (104, 22, 32)
ROUND = lambda *q: around(list(q))
S_TOP = ROUND((-170, 325), (-120, 319), (-90, 313), (-45, 311), (0, 314), (45, 319), (90, 326), (135, 330))
S_LOW = ROUND((-170, 373), (-120, 366), (-90, 357), (-45, 353), (0, 358), (45, 366), (90, 379), (135, 380))


def creased(c, x, y):
    """Folds that run along x, a few of them deep."""
    w = y + 0.35 * (fo.fbm(x * 4, y * 2, 21, 2) - 0.5)
    c.H += 0.004 * (np.abs(np.sin(w * 9.2 + 1.1 * np.sin(x * 7))) ** 0.55 - 0.7) + 0.0026 * (fo.fbm(x * 6, y * 16, 22, 3) - 0.5)


def dyed(c, seed, tone=RED, lit=(150, 44, 54), deep=(34, 4, 12), gold=(206, 158, 88)):
    """Woven cloth with its folds, and gold or coloured thread where `thread` laid it."""
    weave = fo.fbm(c.su * 700, c.sv * 700, seed, 2)
    cloud = fo.fbm(c.su * 18, c.sv * 9, seed, 3)
    col = np.array(tone, float) * (0.76 + 0.34 * cloud + 0.14 * (weave - 0.5))[..., None]
    soft = fo.blur(c.bend.astype(np.float32), 3)
    col = mix(col, lit, 0.7 * np.clip(soft / 70, 0, 1))
    col = mix(col, deep, np.clip((1 - c.ao) ** 1.2 + 0.5 * np.clip(-soft / 90, 0, 1), 0, 0.85))
    k = np.clip(c.mark.get("thread", 0 * c.u), 0, 1)
    twist = 0.84 + 0.3 * fo.fbm(c.su * 420, c.sv * 420, seed + 9, 2)
    col = mix(col, np.array(gold, float) * (twist * (0.55 + 0.45 * c.ao))[..., None], k)
    c.col, c.rough, c.metal = col, 0.82 - 0.3 * k, 0.45 * k


def sash_out(u, v, a):
    roll = np.sin(np.pi * np.clip(0.06 + 0.9 * v, 0, 1)) ** 0.5
    return 0.003 + 0.0105 * roll + 0.0022 * np.sin(v * 13 + 1.3 * np.sin(np.radians(a * 2)))


add("sash", "hips/spine", HIPS.band(0, 360, S_TOP, S_LOW, sash_out), 30, [0, 0.12, 0.3, 0.5, 0.7, 0.88, 1], mat="cloth", relief=lambda c: creased(c, c.u * 6.28, c.v), paint=dyed, lip=False, mirror=False, dense=1.0)
B_TOP = ROUND((-170, 327), (-90, 322), (-45, 324), (0, 327), (45, 334), (90, 338), (135, 336))


def belt(c):
    g.strap(c)
    c.mark["rim"] = step(0.0032, 0.002, np.minimum(c.edge["v0"], c.edge["v1"]))


add("belt", "hips/spine", HIPS.band(0, 360, B_TOP, lambda a: B_TOP(a) + 17, 0.0175), 30, 1, mat="leather", relief=belt, paint=leather, lip=0.004, mirror=False, dense=1.1, rivets=[(q, 0.5, 0.0052, 0.003) for q in (0.09, 0.16, 0.87, 0.93, 0.8)])


def boss(at, r, prof):
    """A round plate that faces forward."""
    h = curve([p[0] for p in prof], [p[1] for p in prof])

    def P(u, v):
        a, k = u * 2 * np.pi, 1 - v
        return np.stack([X(at[0]) + np.sin(a) * r * k, Y(at[1]) - h(k), Z(at[2]) + np.cos(a) * r * k], -1)

    return P


BX, BS, BYY, BR = 1.5, 1023.5, 336, 19.5 * PX


def buckle(c):
    x, z = c.P[..., 0] - X(BX), c.P[..., 2] - Z(BYY)
    q = np.hypot(x, z) / BR
    k = crest(x + 0.0006, z, 0.058)
    c.H += 0.0052 * crest(x + 0.0006, z, 0.058, True) * step(0.84, 0.76, q)
    c.mark["sign"] = np.maximum(k, step(0.76, 0.79, q))


def paint_buckle(c, seed):
    black(c, seed, 0.6)
    fo.gilt(c, np.clip(c.mark["sign"], 0, 1), seed)


add("buckle-great", "hips/spine", boss((BX, BS, BYY), BR, [(0, 0.0055), (0.5, 0.005), (0.74, 0.0042), (0.8, 0.0085), (0.88, 0.0105), (0.95, 0.0085), (1, -0.007)]), 22, [0, 0.03, 0.05, 0.12, 0.2, 0.26, 1], relief=buckle, paint=paint_buckle, lip=False, mirror=False, out=(0, -1, 0), dense=1.7, gold=False)


def frog(u, v):
    """The belt's end on the right hip, run through a loop and hanging."""
    y = 316 + 54 * v
    w = 5.2 * np.clip((1 - v) / 0.2, 0, 1) ** 0.75 + 0.02
    return HIPS.at(-52 + (2 * u - 1) * w - 3 * v, y, 0.0225 + 0.003 * np.sin(v * np.pi))


add("frog", "hips/spine", frog, 2, [0, 0.3, 0.6, 0.8, 0.92, 1], mat="leather", relief=belt, paint=leather, mirror=False, lip=0.004, rivets=[(0.5, 0.72, 0.004, 0.002)])
g.buckle("frog-buckle", HIPS, "hips/spine", -52, 334, 0.04, 0.056, 0.024, r=0.0034)
g.buckle("frog-loop", HIPS, "hips/spine", -51, 314, 0.04, 0.03, 0.014, r=0.003)
for p in suit.pieces[-4:]:
    p.mirror = False


def knot(u, v):
    a, b = u * 2 * np.pi, v * np.pi
    r = 1 + 0.07 * np.sin(3 * a + 1)
    return np.stack([X(64 + 12.5 * np.sin(b) ** 0.8 * np.sin(a) * r), Y(1039 - 11 * np.sin(b) ** 0.8 * np.cos(a)), Z(362 - 18.5 * np.cos(b) + 3 * np.sin(a) * np.sin(b))], -1)


def knot_lines(c):
    d, y = front(c)
    c.H += 0.005 * (np.abs(np.sin(c.u * 19 + 3 * c.v)) ** 0.6 - 0.6) * np.sin(np.pi * c.v) * (c.P[..., 0] > 0)
    for pts in ([(63, 350), (68, 357), (64, 363), (69, 368), (62, 374)], [(58, 356), (64, 363), (59, 370)]):
        thread(c, step(0.0028, 0.0016, far_from(d, y, smooth_line(pts)) * PX) * (c.P[..., 1] < Y(1036)))


add("knot", "hips", knot, 12, [0, 0.1, 0.25, 0.42, 0.58, 0.75, 0.9, 1], mat="cloth", relief=knot_lines, paint=dyed, lip=False, mirror=False, dense=1.3)


def sheet(name, bone, rows, hem, paint, relief, nu, nv, ripple=None, **k):
    """A cloth hung over lines across it: each of `rows` is (v, points (d, s, y) from u = 0 to 1); `ripple(u, v)` in pixels along its normal."""
    f = []
    for v, pts, *at in rows:
        q = np.array(pts, float)
        f.append((v, curve(at[0] if at else np.linspace(0, 1, len(q)), np.stack([X(q[:, 0]), Y(q[:, 1]), Z(q[:, 2])], 1))))
    vs = np.array([q[0] for q in f])

    def flat(u, v):
        p = np.stack([h(u) for _, h in f])  # rows, then the shape of u
        m = np.zeros_like(p)
        d = np.diff(p, axis=0) / np.diff(vs).reshape(-1, *([1] * (p.ndim - 1)))
        m[0], m[-1] = d[0], d[-1]
        m[1:-1] = (d[:-1] + d[1:]) / 2
        i = np.clip(np.searchsorted(vs, v, side="right") - 1, 0, len(vs) - 2)
        h = (vs[i + 1] - vs[i])[..., None]
        t = (v - vs[i])[..., None] / h
        g_ = lambda a, j: np.take_along_axis(a, j[None, ..., None], 0)[0]
        return (2 * t**3 - 3 * t**2 + 1) * g_(p, i) + (t**3 - 2 * t**2 + t) * h * g_(m, i) + (3 * t**2 - 2 * t**3) * g_(p, i + 1) + (t**3 - t**2) * h * g_(m, i + 1)

    def P(u, v):
        p = flat(u, v)
        if ripple is None:
            return p
        e = 4e-3
        n = fo.unit(np.cross(flat(np.minimum(u + e, 1), v) - flat(np.maximum(u - e, 0), v), flat(u, np.minimum(v + e, 1)) - flat(u, np.maximum(v - e, 0))))
        return p + n * (ripple(u, v) * PX)[..., None]

    return add(name, bone, P, nu, nv, mat="cloth", relief=relief, paint=paint, lip=hem, **k)


def lines(c, x, y, pts, w=0.0018, sign=1):
    """Thread along polylines in metres; `x` is folded where the picture is even."""
    for q in pts:
        thread(c, step(w * 1.25, w * 0.7, far_from(x, y, smooth_line(q) if len(q) > 2 else q)), 0.0009)


# A spear between two scrolls, in metres from its foot, y up.
SPEAR = [[(0, -0.016), (0, 0.082)], [(0, 0.05), (0.0095, 0.034), (0, 0.016)], [(0, 0.024), (0.021, 0.006), (0.0, -0.012)], [(0.021, 0.006), (0.03, 0.014), (0.027, 0.024)], [(0.0, 0.0), (0.013, -0.004), (0.03, 0.002), (0.04, 0.012)]]
COAT = lambda c: None


def end(name, rows, foot, big, ripple, **k):
    """One end of the sash; the gold stands over its hem at `foot` (u), as large as `big`."""

    def relief(c):
        c.H += 0.0024 * (fo.fbm(c.u * 7 + 3, c.v * 1.4, 31, 3) - 0.5)
        e = np.minimum.reduce([c.edge["v1"], c.edge["u0"] + 0.1 * step(0.8, 0.5, c.v), c.edge["u1"] + 0.1 * step(0.8, 0.5, c.v)])
        thread(c, step(0.0048, 0.0036, e))
        thread(c, step(0.0016, 0.0008, np.abs(e - 0.0085)))
        x = c.su - c.su[:, [int(foot * (c.w - 1))]]
        lines(c, np.abs(x) / big, (c.edge["v1"] - 0.034 * big) / big, SPEAR, 0.0017 / big)

    sheet(name, "hips>upperLeg", rows, 0.004, dyed, relief, k.pop("nu", 6), k.pop("nv", 8), ripple, mirror=False, out=k.pop("out", (0.35, -1, 0)), open_=0.45, **k)


end("sash-end-2", [(0, [(66, 1034, 372), (72, 1040, 372), (80, 1054, 376)]), (0.3, [(67, 1019, 415), (80, 1022, 418), (97, 1046, 424)]), (0.7, [(73, 1017, 470), (91, 1024, 482), (112, 1052, 494)]), (1, [(77, 1021, 506), (96, 1030, 522), (113, 1056, 541)])], 0.5, 0.95, lambda u, v: 2.6 * np.sin(u * 11 + 0.8) * np.clip(0.35 + v, 0, 1), nu=8)
end("sash-end-1", [(0, [(56, 1031, 370), (62, 1030, 372), (69, 1034, 372)]), (0.35, [(54, 1016, 410), (62, 1012, 414), (71, 1016, 414)]), (0.75, [(52, 1014, 455), (62, 1009, 470), (74, 1014, 460)]), (1, [(51.5, 1016, 470), (62.5, 1010, 499), (75, 1016, 474)])], 0.46, 0.8, lambda u, v: 1.6 * np.sin(u * 8) * np.clip(0.3 + v, 0, 1), out=(0, -1, 0))
end("sash-end-3", [(0, [(74, 1050, 374), (82, 1066, 378), (86, 1086, 382)]), (0.28, [(88, 1052, 430), (102, 1076, 436), (103, 1112, 440)]), (0.65, [(101, 1064, 506), (118, 1096, 520), (117, 1142, 524)]), (1, [(108, 1078, 566), (132, 1112, 596), (124, 1170, 626)])], 0.5, 0.95, lambda u, v: 3.2 * np.sin(u * 10 + 2) * np.clip(0.25 + v, 0, 1), nu=8, nv=9, out=(1, -0.3, 0))

# ================================================================ blue cloth

NAVY = (34, 42, 76)
blue = lambda c, seed: dyed(c, seed, NAVY, (58, 70, 118), (8, 10, 26), (188, 142, 84))


def panel(name, at, half, y0, y1, tip, turn, orn=True, hem=(0.0095, 0.0145), **k):
    """A narrow cloth, its end a point; `at` its line in the side view."""
    fall = curve(np.linspace(0, 1, len(at)), at)

    def P(u, v):
        q = np.abs(2 * u - 1)
        w = half[0] + (half[1] - half[0]) * v
        y = y0 + (y1 - y0) * v + (tip - y1) * (1 - q) * v**3
        return np.stack([X((2 * u - 1) * w), Y(fall(v) + turn * (w * 0.24 * q**2) + turn * 1.1 * np.sin(q * 5 + v) * v), Z(y)], -1)

    def relief(c):
        e = np.minimum.reduce([c.edge["u0"], c.edge["u1"], c.edge["v1"]])
        thread(c, step(hem[0], hem[0] - 0.0012, e))
        if hem[1]:
            thread(c, step(0.0016, 0.0008, np.abs(e - hem[1] - 0.001)))
        if orn:
            x, z = np.abs(c.P[..., 0]), c.P[..., 2] - Z(tip - 33)
            lines(c, x, z, [[(0, -0.055), (0, 0.108)], [(0, 0.078), (0.0115, 0.051), (0, 0.026)], [(0, 0.03), (0.007, 0.006), (0, -0.03)], [(0, 0.004), (0.016, 0.012), (0.028, 0.002), (0.037, 0.008)], [(0.008, 0.008), (0.014, -0.01), (0.011, -0.03)], [(0.014, -0.01), (0.022, -0.006)]], 0.0019)
        c.H += 0.0016 * (fo.fbm(c.u * 6, c.v * 1.5, 41, 2) - 0.5)

    add(name, "hips", P, k.pop("nu", [0, 0.25, 0.5, 0.75, 1]), k.pop("nv", [0, 0.3, 0.6, 0.85, 1]), mat="cloth", relief=relief, paint=blue, mirror=False, out=(0, -turn, 0), lip=0.004, open_=0.5, **k)


panel("tabard", [1031, 1028, 1027, 1028, 1031, 1034], (24, 25.5), 372, 545, 588, 1)
panel("tabard-back", [1146, 1156, 1162, 1166, 1169], (25, 26.5), 372, 553, 598, -1)
panel("coat-back", [1140, 1150, 1156, 1160, 1162], (27, 30), 390, 592, 634, -1, orn=False, hem=(0.003, None), dense=0.6)


def tail(c):
    e = np.minimum.reduce([c.edge["u0"], c.edge["u1"], c.edge["v1"]])
    thread(c, step(0.0062, 0.005, e))
    thread(c, step(0.0016, 0.0008, np.abs(e - 0.0115)))
    c.H += 0.002 * (fo.fbm(c.u * 6, c.v * 1.5, 43, 2) - 0.5)


sheet("coat-tail", "hips>upperLeg", [(0, [(64, 1142, 408), (76, 1134, 410), (87, 1120, 412)]), (0.4, [(74, 1156, 482), (89, 1146, 488), (101, 1128, 492)]), (0.8, [(86, 1166, 556), (102, 1156, 572), (115, 1136, 582)]), (1, [(95, 1170, 594), (109, 1162, 622), (121, 1140, 642)])], 0.004, blue, tail, 4, 6, lambda u, v: 2 * np.sin(u * 7) * v, out=(0.4, 1, 0), dense=0.85, open_=0.5)

# ================================================================ legs

take("seat", "chausses", "knee-mail", "ankle-mail")
CREW = around([(-100, 494), (-60, 472), (-30, 452), (0, 434), (30, 452), (60, 466), (95, 476), (180, 480), (225, 485)])


def about(c, tube=LEGS):
    """Pixels from the limb's middle, and the row."""
    y = 830 - c.P[..., 2] / PX
    return c.P[..., 0] / PX - tube.c(y)[..., 0] / PX, y


def thigh(c):
    x, y = about(c)
    for y0, lean in ((478, 1.25), (514, 0.95)):
        gold_line(c, np.abs(y - y0 - lean * np.abs(x)) / math.hypot(1, lean) * PX, 0.0034, 0.0022)
    gold_line(c, np.abs(x) * PX + 9 * (c.P[..., 1] > Y(1080)), 0.0026, 0.0018)
    worn(c, 0.0006, 14, 31)


add("cuisse", "upperLeg", LEGS.band(-104, 88, CREW, lambda a: 546 + 2 * np.cos(np.radians(a)), 0.0065), [0, 0.1, 0.24, 0.38, 0.54, 0.68, 0.82, 0.93, 1], [0, 0.35, 0.7, 1], rim=("u0", "u1", "v0"), relief=thigh, bead=(0.0058, 0.0026), dense=1.1, rivets=[(0.94, 0.52, 0.0036, 0.002), (0.94, 0.92, 0.0036, 0.002)])


def thigh_back(c):
    x, y = about(c)
    gold_line(c, np.abs(y - 484 - 1.3 * np.abs(x)) / 1.64 * PX, 0.003, 0.002)
    gold_line(c, np.abs(x) * PX + 9 * (y > 486), 0.0026, 0.0018)
    ridge(c, np.abs(x) * PX, 0.0026, 0.0011)


add("cuisse-back", "upperLeg", LEGS.band(90, 255, 462, lambda a: 532 + 8 * (np.abs(a - 180) / 82) ** 1.6, 0.0052), [0, 0.18, 0.4, 0.55, 0.7, 0.85, 1], [0, 0.4, 1], rim=("v0", "v1"), relief=thigh_back, bead=(0.005, 0.0022))
for name, y in (("garter", 452), ("garter-2", 496)):
    g.band_of(LEGS, name, "upperLeg", 74, 258, lambda a, y=y: y + 7 * np.sin(np.radians(np.clip(a - 80, 0, 180) / 2)), 11, 0.0105, 8, paint=leather)
    g.buckle(name + "-buckle", LEGS, "upperLeg", 104, y + 7, 0.036, 0.034, 0.0145)

WIDE = (0.0088, 0.0036)
take("knee-lame")
KT = curve([0, 25, 55, 80, 104], [537, 543, 549, 550, 549])
KB = curve([0, 12, 32, 58, 82, 104], [634, 620, 603, 590, 583, 568])


def knee(u, v):
    a = (2 * u - 1) * 104
    b = np.abs(a)
    y = KT(b) + (KB(b) - KT(b)) * v
    k = np.exp(-(((y - 562) / np.where(y < 562, 18, 30)) ** 2)) * np.clip(1 - (b / 80) ** 1.7, 0, 1)
    fan = step(72, 102, b) * np.exp(-(((y - 560) / 14) ** 2))
    return LEGS.at(a, y, 0.012 + 0.019 * k + 0.014 * fan)


def cop(c):
    a = np.abs(2 * c.u - 1) * 104
    y = 830 - c.P[..., 2] / PX
    ridge(c, a * 0.0011, 0.0024, 0.0012)
    ridge(c, np.abs(y - 561 + 0.1 * a) * PX + 9 * (a < 50), 0.0026, 0.0014)


add("poleyn", "lowerLeg/upperLeg", knee, [0, 0.08, 0.18, 0.3, 0.42, 0.5, 0.58, 0.7, 0.82, 0.92, 1], [0, 0.13, 0.27, 0.42, 0.6, 0.8, 1], rim=("u0", "u1", "v0", "v1"), relief=cop, dense=1.1, bead=(0.0072, 0.0032))

# A beast's head of gold on the knee: horns beside the brow, cheeks that end in claws, the snout drawn down to a thorn.
GT = curve([0, 10, 20, 30, 38, 46], [543, 551, 557, 556, 549, 563])
GB = curve([0, 4, 9, 15, 24, 32, 39, 46], [629, 612, 596, 585, 579, 583, 592, 566])


def beast(u, v):
    a = (2 * u - 1) * 46
    b = np.abs(a)
    y = GT(b) + (GB(b) - GT(b)) * v
    k = np.exp(-(((y - 563) / np.where(y < 563, 17, 32)) ** 2))
    return LEGS.at(a, y, 0.0165 + 0.0245 * k * np.clip(1 - (b / 62) ** 1.8, 0, 1) + 0.0055 * np.exp(-((b / 7) ** 1.3)) * k)


def beast_lines(c):
    a = np.abs(2 * c.u - 1) * 46
    y = 830 - c.P[..., 2] / PX
    ridge(c, a * 0.0011, 0.002, 0.0016)
    for pts in ([(3, 566), (14, 561), (26, 563), (38, 555)], [(4, 585), (13, 575), (25, 572), (40, 582)], [(8, 600), (14, 580), (22, 574)]):
        d = far_from(a * 0.62, y, smooth_line([(p * 0.62, q) for p, q in pts])) * PX
        c.H += 0.0018 * np.exp(-((d / 0.0026) ** 2)) - 0.0016 * np.exp(-(((d - 0.005) / 0.002) ** 2))


add("knee-beast", "lowerLeg/upperLeg", beast, [0, 0.08, 0.16, 0.25, 0.34, 0.42, 0.47, 0.5, 0.53, 0.58, 0.66, 0.75, 0.84, 0.92, 1], [0, 0.18, 0.38, 0.6, 0.82, 1], rim=("v0", "v1"), relief=beast_lines, mat="brass", paint=golden, bead=(0.0038, 0.0018), dense=1.3)
g.band_of(LEGS, "knee-strap", "upperLeg", 92, 268, lambda a: 551 + 0 * a, 11, 0.0075, 7, paint=leather)


def shin(c):
    a = np.abs(c.u * 2 - 1) * 92
    y = 830 - c.P[..., 2] / PX
    gold_line(c, far_from(a * 0.47, y, [(0, 664), (9, 648), (20, 636), (32, 629), (46, 628)]) * PX, 0.0042, 0.0028)
    gold_line(c, a * 0.0011 + 0.02 * (1 - step(655, 662, y)), 0.003, 0.002)
    c.H += 0.0016 * step(648, 640, y + 0.0 * a) * 0
    worn(c, 0.0006, 14, 41)


def calf(c):
    a = np.abs(c.u * 2 - 1) * 92
    y = 830 - c.P[..., 2] / PX
    gold_line(c, far_from(a * 0.47, y, [(0, 656), (9, 645), (20, 637), (32, 635), (46, 639)]) * PX, 0.0038, 0.0025)
    gold_line(c, a * 0.0011, 0.0026, 0.0018)
    gold_line(c, far_from(a * 0.47, y, [(0, 612), (7, 606), (14, 598)]) * PX, 0.002, 0.0014)


take("greave", relief=shin, bead=(0.0074, 0.0033), rivets=[(0.955, 0.24, 0.0042, 0.0022), (0.955, 0.93, 0.0042, 0.0022)])
take("greave-back", relief=calf)
for name, a0, a1, y, n in (("shin-strap", 74, 272, 590, 9), ("calf-strap", 118, 158, 688, 3), ("ankle-strap", 96, 262, 731, 8)):
    g.band_of(LEGS, name, "lowerLeg", a0, a1, lambda a, y=y: y + 3 * np.sin(np.radians(np.clip(a - 90, 0, 180))), 10.5, 0.0098, n, paint=leather)
    g.buckle(name + "-buckle", LEGS, "lowerLeg", 102 if a0 < 110 else 128, y + 6.5, 0.033, 0.032, 0.0135)
take("sabaton-1", "sabaton-2", "sabaton-3", "sabaton-4", "sabaton-toe", "heel", "heel-block", "welt")
BODY["welt"].relief = lambda c: c.mark.__setitem__("gilt", step(0.22, 0.14, c.v))
BODY["heel-block"].relief = lambda c: gold_line(c, np.abs(c.v - 0.12) * 0.031, 0.0022, 0.0014)

# ================================================================ the half cape, over the left shoulder and across the back

AT = [0, 0.11, 0.23, 0.35, 0.46, 0.56, 0.65, 0.73, 0.8, 0.88, 0.95, 1]
CAPE = [
    (0, [(64, 1046, 160), (74, 1045, 156), (88, 1052, 152), (98, 1070, 150), (102, 1095, 149), (98, 1120, 148), (90, 1136, 147), (80, 1146, 147), (72, 1150, 148), (64, 1153, 149), (57, 1154, 151), (50, 1155, 154)], AT),
    (0.3, [(67, 1035, 204), (86, 1028, 191), (109, 1035, 186), (130, 1058, 184), (139, 1093, 184), (135, 1132, 184), (118, 1160, 186), (98, 1172, 190), (82, 1176, 196), (64, 1176, 202), (50, 1173, 206), (41, 1169, 209)], AT),
    (0.66, [(65, 1030, 250), (87, 1021, 234), (115, 1029, 230), (139, 1055, 230), (151, 1094, 228), (148, 1138, 231), (129, 1168, 238), (100, 1181, 250), (79, 1185, 262), (48, 1184, 274), (16, 1178, 282), (-2, 1170, 287)], AT),
    (1, [(63, 1030, 292), (86, 1020, 272), (114, 1030, 270), (141, 1056, 274), (157, 1095, 266), (155, 1140, 271), (133, 1171, 282), (102, 1184, 300), (76, 1188, 322), (30, 1183, 348), (-28, 1170, 367), (-84, 1122, 386)], AT),
]


def falls(u, v):
    """Folds run out from the brooch: narrow at the top, wide at the hem."""
    k = np.clip(0.12 + 1.1 * v, 0, 1)
    w = np.sin(u * 50 + 0.6) + 0.5 * np.sin(u * 31 + 2 + v)
    return k * (2.4 * w + 2.2 * np.exp(-(((u - 0.8) / 0.02) ** 2)))


TOWER = [[(0, 0.0), (0, 0.088)], [(0, 0.06), (0.011, 0.036), (0.004, 0.018)], [(0.004, 0.018), (0.018, 0.024), (0.024, 0.006)], [(0.014, 0.0), (0.021, 0.034)], [(0.024, 0.0), (0.034, 0.021), (0.04, 0.0)], [(0.04, 0.0), (0.052, 0.01), (0.062, 0.0)]]


def cape(c):
    c.H += 0.0022 * (fo.fbm(c.u * 26, c.v * 1.3, 51, 3) - 0.5)
    e = np.minimum(c.edge["v1"], c.edge["u0"])
    lines_ = ((0.0125, 0.0026), (0.0215, 0.0015))
    for at, w in lines_:
        thread(c, step(w * 1.2, w * 0.8, np.abs(e - at)), 0.0006)
    thread(c, step(0.0285, 0.0275, e) * step(0.0235, 0.0245, e) * (fo.fbm(c.su * 130, c.sv * 130, 3, 2) > 0.52), 0.0005)
    for foot, big in ((0.085, 0.95), (0.4, 0.8), (0.68, 1.0), (0.89, 1.0)):
        x = c.su - c.su[:, [int(foot * (c.w - 1))]]
        lines(c, np.abs(x + 0.004 * np.sin(c.edge["v1"] * 90)) / big, (c.edge["v1"] - 0.024) / big, TOWER, 0.0019)


def linen(c, seed):
    dyed(c, seed, (214, 205, 196), (240, 234, 228), (104, 90, 92), (42, 58, 108))
    c.metal = c.metal * 0


sheet("cape", "upperChest", CAPE, 0.004, linen, cape, 30, [0, 0.1, 0.22, 0.36, 0.52, 0.68, 0.84, 1], falls, mirror=False, dense=0.95, open_=0.45, out=(0.5, 0, 0.1))

for q in suit.pieces:
    if q.mat == "brass" and q.paint is None:
        q.paint = golden

if __name__ == "__main__":
    for p in suit.pieces:
        p.size()
    g.main(suit)
