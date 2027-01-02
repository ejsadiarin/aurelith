"""Armour 1, plain grey plate with the white dragon on the breast (#295), after the owner's sheet (private, aurelith-notes).

  blender -b -P assets-src/blender/armour/grey.py -- <out stem> [size]      (scripts/assets/build-armour.ts does this and packs it)

It stands as the sheet's figure does, over the base body of 1.90 m (assets-src/characters, `--base`). Numbers in the tables are
pixels of the sheet: `d` from the middle, `y` down, `s` in the side view. `BONES` in the written JSON says what each piece follows.
"""
import json
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import numpy as np

import bind
import forge as fo
from forge import PX, Arches, Suit, Tube, X, Y, Z, crease, curve, far_from, fold, mix, quilt, ridge, rings, smooth_line, step

suit = Suit("grey")
add = suit.add
CREST = json.load(open(os.path.join(HERE, "..", "world", "crest.json")))


def around(pairs):
    """Heights by the angle, all round."""
    q = sorted(pairs)
    q = [(q[-1][0] - 360, q[-1][1]), *q, (q[0][0] + 360, q[0][1])]
    f = curve([a for a, _ in q], [b for _, b in q])
    return lambda a: f((np.asarray(a, float) + 180) % 360 - 180 if min(p[0] for p in pairs) < 0 else np.asarray(a, float) % 360)


def line(*pairs):
    return curve([a for a, _ in pairs], [b for _, b in pairs])


def front(c):
    """The front view's own pixels at each texel."""
    return np.abs(c.P[..., 0]) / PX, 830 - c.P[..., 2] / PX


def side(c):
    return c.P[..., 1] / PX + 1096, 830 - c.P[..., 2] / PX


def drawn(c, pts, view=front, behind=None):
    x, y = view(c)
    # It runs out into the plate at its upper end.
    gone = 1 - np.clip(np.hypot(x - pts[-1][0], y - pts[-1][1]) / 16, 0, 1)
    return (far_from(x, y, smooth_line(pts)) + 2.6 * gone**1.5) * PX


# ================================================================ the trunk

TRUNK = Tube(
    [
        (134, 0, 35, 1066, 1146, 0.02),
        (143, 0, 40, 1069, 1147, 0.02),
        (150, 0, 49, 1070, 1148, 0.03),
        (158, 0, 58, 1066, 1151, 0.04),
        (165, 0, 63, 1060, 1153, 0.045),
        (180, 0, 70, 1048, 1155, 0.05),
        (195, 0, 73, 1037, 1155, 0.05),
        (219, 0, 73, 1028, 1151, 0.05),
        (241, 0, 69.5, 1026, 1143, 0.05),
        (262, 0, 64, 1027, 1135, 0.05),
        (281, 0, 60.5, 1029, 1129, 0.05),
        (298, 0, 58, 1032, 1125, 0.05),
        (308, 0, 59, 1032, 1125, 0.05),
        (314, 0, 61.5, 1029, 1129, 0.05),
        (330, 0, 64, 1030, 1131, 0.05),
        (345, 0, 69, 1030, 1135, 0.05),
    ],
    mid=1092,
    back_wedge=0.03,
)

# Where the breastplate ends toward the arm, as an angle, down its height.
ARM = line((158, 46), (172, 47.5), (185, 49), (200, 54), (215, 61), (230, 71), (242, 84), (252, 96), (262, 100), (330, 100))
ARM_B = line((158, 47), (172, 49), (185, 51), (200, 55), (215, 61), (230, 69), (242, 77), (252, 81), (262, 81), (330, 81))

CREST_AT, CREST_TALL = (35.5, 217), 0.096


def crest(c):
    """The country's dragon on the wearer's left breast, in white enamel: traced in crest.json."""
    from PIL import Image, ImageDraw

    k = 8000  # to a metre
    n = int(CREST_TALL * 1.3 * k)
    im = Image.new("L", (n, n), 0)
    dr = ImageDraw.Draw(im)
    for ring in CREST:
        for i, r in enumerate(ring):
            dr.polygon([(n / 2 + x * CREST_TALL * k, n / 2 - y * CREST_TALL * k) for x, y in r], fill=0 if i else 255)
    a = np.asarray(im, float) / 255
    d, y = c.P[..., 0] / PX, 830 - c.P[..., 2] / PX
    # Along the plate, not as the front view foreshortens it.
    i = (d - CREST_AT[0]) * PX * 1.14 * k + n / 2
    j = (y - CREST_AT[1]) * PX * k + n / 2
    ok = (i > 1) & (j > 1) & (i < n - 2) & (j < n - 2) & (c.P[..., 0] > 0)
    m = np.zeros(d.shape)
    i0, j0 = i[ok].astype(int), j[ok].astype(int)
    for o in range(4):
        for p in range(4):
            m[ok] += a[np.clip(j0 + o - 2, 0, n - 1), np.clip(i0 + p - 2, 0, n - 1)] / 16
    c.mark["enamel"] = m
    c.H += 0.0007 * m


FLUTES = ([(36, 309), (40, 290), (44, 272), (51, 254), (62, 236), (70, 226)], [(19, 314), (21.5, 290), (26, 270), (34, 246), (46, 224), (58, 208)], [(0, 264), (9, 250), (22, 234), (38, 219)])


def breast(c):
    for i, pts in enumerate(FLUTES):
        ridge(c, drawn(c, pts), 0.0026, 0.0011 if i < 2 else 0.0003)
    d, y = front(c)
    ridge(c, d * PX, 0.0022, 0.0009)
    crest(c)
    c.H += 0.0006 * (fo.fbm(c.su * 16, c.sv * 16, 3, 2) - 0.5)


def paint_breast(c, seed):
    fo.steel(c, seed=seed)
    m = c.mark["enamel"]
    white = np.array((226, 224, 226.0)) * (0.9 + 0.14 * fo.fbm(c.su * 90, c.sv * 90, 5, 3))[..., None]
    gone = step(0.63, 0.75, fo.fbm(c.su * 150, c.sv * 150, 8, 3))
    k = m * (1 - 0.8 * gone)
    c.col, c.rough, c.metal = mix(c.col, white * (0.45 + 0.55 * c.ao[..., None]), k), c.rough * (1 - k) + 0.5 * k, c.metal * (1 - k)


WAIST = lambda a: 311 + 17 * np.maximum(0, 1 - np.abs(a) / 62) ** 1.25
add("breast", "upperChest", TRUNK.band(lambda v: -ARM(158 + v * 160), lambda v: ARM(158 + v * 160), 158, WAIST, 0.004),
    [0, 0.09, 0.2, 0.31, 0.41, 0.5, 0.59, 0.69, 0.8, 0.91, 1], [0, 0.13, 0.27, 0.4, 0.53, 0.66, 0.78, 0.89, 0.95, 1], relief=breast, rim=("u0", "u1", "v1"), mirror=False, paint=paint_breast, dense=1.25, rivets=[(0.045, 0.93), (0.955, 0.93)])


def backplate(c):
    for pts in ([(27, 306), (29, 285), (33, 264), (43, 244), (58, 233), (70, 228)],):
        ridge(c, drawn(c, pts), 0.0026, 0.001)
    ridge(c, np.abs(c.P[..., 0]), 0.0022, 0.0009)
    c.H += 0.0006 * (fo.fbm(c.su * 16, c.sv * 16, 4, 2) - 0.5)




def back(u, v):
    half = ARM_B(158 + v * 152)
    return TRUNK.at(180 - half + 2 * half * u, 156 + 155 * v, 0.002)


add("back", "upperChest", back, [0, 0.1, 0.21, 0.32, 0.42, 0.5, 0.58, 0.68, 0.79, 0.9, 1], [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.88, 0.95, 1], relief=backplate, rim=("u0", "u1", "v1"), mirror=False, dense=1.05)

# ---------------------------------------------------------------- the throat

TOP = around([(0, 147), (30, 139), (60, 130), (90, 124.5), (135, 119.5), (180, 118), (225, 119.5), (270, 124.5), (300, 130), (330, 139)])
LOW = around([(0, 161), (30, 154), (60, 146.5), (90, 142), (135, 138.5), (180, 138), (225, 138.5), (270, 142), (300, 146.5), (330, 154)])
COLLAR = Tube([(112, 0, 37.5, 1071, 1149.5, 0.05), (119, 0, 36.5, 1071, 1148, 0.05), (128, 0, 35, 1071, 1145, 0.05), (140, 0, 35.5, 1069, 1146, 0.05), (150, 0, 38, 1067, 1148, 0.05), (163, 0, 42, 1063, 1150, 0.05), (174, 0, 47, 1061, 1151, 0.05)], mid=1106, back_wedge=0.03)


add("yoke", "upperChest", TRUNK.band(0, 180, lambda a: LOW(a) + 7, 262, -0.005), 8, [0, 0.12, 0.3, 0.5, 0.75, 1], mat="mail", relief=rings, lip=False, dense=0.6, twin=True)


def keel(c):
    ridge(c, np.abs(c.P[..., 0]), 0.0022, 0.0009)


add("collar", "neck", COLLAR.band(0, 180, TOP, lambda a: LOW(a) + 10, 0.002), [0, 0.12, 0.25, 0.42, 0.6, 0.8, 1], [0, 0.5, 1], rim=("v0",), relief=keel, twin=True, bead=(0.0075, 0.003))
GORGET = Tube([(134, 0, 36, 1067, 1146, 0.05), (143, 0, 41.5, 1066, 1148, 0.05), (150, 0, 50, 1064, 1150, 0.05), (158, 0, 58, 1062, 1152, 0.05), (165, 0, 63, 1058, 1154, 0.05), (182, 0, 70.5, 1047, 1156, 0.05)], mid=1092, back_wedge=0.03)
GLOW = around([(0, 182), (20, 177), (40, 166), (60, 156), (80, 151), (100, 149), (130, 153), (155, 161), (180, 165), (205, 161), (230, 153), (260, 149), (280, 151), (300, 156), (320, 166), (340, 177)])
add("gorget", "upperChest", GORGET.band(0, 180, LOW, GLOW, lambda u, v, a: 0.0085 - 0.003 * (1 - v)), [0, 0.06, 0.13, 0.21, 0.3, 0.39, 0.49, 0.62, 0.76, 0.88, 1], [0, 0.5, 1], rim=("v1", "v0"), relief=keel, twin=True, bead=(0.0075, 0.003), rivets=[(0.02, 0.72), (0.21, 0.68), (0.3, 0.66), (0.8, 0.68), (0.985, 0.72)])
THROAT = Tube([(100, 0, 27, 1076, 1134), (122, 0, 27, 1080, 1134), (150, 0, 29, 1082, 1136)], mid=1106)
add("throat", "neck", THROAT.band(0, 180, 100, 150), 6, 1, mat="mail", relief=rings, lip=False, dense=0.5, twin=True)

# ================================================================ the helmet

SKULL = Tube(
    [(33.6, 0, 1, 1093, 1097), (35, 0, 7.5, 1084, 1107), (38.5, 0, 14.5, 1075, 1117), (44, 0, 21.5, 1067, 1127), (52, 0, 28, 1060, 1136.5), (62, 0, 32, 1056, 1143), (74, 0, 35, 1055, 1146.5), (86, 0, 36, 1056, 1146.5), (97, 0, 36, 1058, 1145), (105, 0, 35.5, 1060, 1143.5), (110, 0, 35.5, 1060, 1143.5), (116, 0, 36.6, 1060, 1145.5)],
    mid=1098,
    calm=0,
)
NAPE = around([(0, 100), (80, 110), (110, 113), (180, 114), (250, 113), (280, 110)])


def skull(c):
    s, y = side(c)
    d = np.abs(c.P[..., 0]) / PX
    back = s > 1100
    ridge(c, np.where(back & (y > 62), c.P[..., 0], 1), 0.002, 0.0007)
    ridge(c, np.where(back, far_from(d, y, smooth_line([(0, 89.5), (14, 91), (26, 96), (34, 103)])) * PX, 1), 0.0018, 0.0007)
    c.mark["black"] = step(1092, 1086, s) * step(70, 73, y)
    c.H += 0.0007 * (fo.fbm(c.su * 14, c.sv * 14, 6, 2) - 0.5)


def paint_skull(c, seed):
    fo.steel(c, seed=seed)
    k = c.mark["black"]
    c.col, c.rough, c.metal = mix(c.col, (5, 5, 6), k), c.rough * (1 - k) + 0.9 * k, c.metal * (1 - k)
    c.ao = c.ao * (1 - k)


add("skull", "head", SKULL.band(0, 180, 33.6, NAPE), 12, [0, 0.015, 0.045, 0.09, 0.15, 0.22, 0.31, 0.42, 0.58, 0.74, 0.88, 0.95, 1], rim=("v1",), relief=skull, twin=True, paint=paint_skull, dense=1.1, bead=(0.0075, 0.003), rivets=[(0.6, 0.945)])

VISOR = Tube(
    [(50, 0, 30, 1060, 1120, 0.13), (58, 0, 33.5, 1054.5, 1120, 0.14), (70, 0, 36.4, 1047.5, 1120, 0.15), (86, 0, 37, 1042, 1120, 0.16), (97, 0, 36.6, 1041.5, 1120, 0.16), (110, 0, 35.8, 1046, 1120, 0.16), (125, 0, 34, 1054.5, 1120, 0.16), (143, 0, 31, 1063.5, 1120, 0.16)],
    mid=1098,
)
BROW = lambda a: 57.5 + 12 * (1 - np.exp(-np.abs(a) / 19))
SIGHT = curve([0, 25, 50, 62, 98], [83, 82.3, 80, 77.5, 73.5])
LIPS = curve([0, 25, 44, 53, 62, 98], [92, 89.5, 85.5, 81.5, 77.5, 73.5])
CHIN = lambda a: 142 - 28 * (0.62 * np.sin(np.radians(np.clip(a, 0, 90))) + 0.38 * (1 - np.cos(np.radians(np.clip(a, 0, 90)))))
BREATHS = [((8, 102), (8, 126), 1.9), ((19, 98), (16.2, 121), 1.8), ((27.5, 95.5), (24.5, 116), 1.6)]


def brow(c):
    ridge(c, np.abs(c.P[..., 0]), 0.0024, 0.001)
    c.H += 0.0005 * (fo.fbm(c.su * 16, c.sv * 16, 9, 2) - 0.5)


add("brow", "head", VISOR.band(0, 92, BROW, lambda a: SIGHT(a) + 0.0, 0.0035), [0, 0.12, 0.28, 0.44, 0.54, 0.64, 0.82, 1], 2, rim=("v0", "v1"), relief=brow, twin=True, dense=1.3, bead=(0.006, 0.0026))


def bevor(c):
    ridge(c, np.abs(c.P[..., 0]), 0.0024, 0.001)
    d, y = front(c)
    hole = np.zeros(d.shape)
    for (a, b, r) in BREATHS:
        q = far_from(d, y, [a, b]) * PX
        r = r * PX * (1.08 - 0.25 * step(a[1], b[1], y))
        hole = np.maximum(hole, step(r, r * 0.78, q))
        c.H += 0.0013 * np.exp(-(((q - r * 1.35) / 0.0017) ** 2))
    c.H -= 0.004 * hole
    c.mark["hole"] = hole
    c.H += 0.0005 * (fo.fbm(c.su * 16, c.sv * 16, 9, 2) - 0.5)


def paint_bevor(c, seed):
    fo.steel(c, seed=seed)
    k = c.mark["hole"]
    c.col, c.rough, c.metal = mix(c.col, (4, 4, 5), k), c.rough * (1 - k) + 0.95 * k, c.metal * (1 - k)
    c.ao = c.ao * (1 - k)


add("bevor", "head", VISOR.band(0, lambda v: 91 - 4 * v, LIPS, CHIN, 0.005), [0, 0.12, 0.28, 0.44, 0.54, 0.64, 0.82, 1], [0, 0.3, 0.65, 1], rim=("v0", "v1", "u1"), relief=bevor, twin=True, dense=1.35, bead=(0.0068, 0.0028), paint=paint_bevor, rivets=[(0.93, 0.8)])

OUTER = [(1050.5, 62), (1063.5, 41.5), (1080, 29), (1100, 24.3), (1122, 29), (1138, 45), (1146.5, 66)]
INNER = [(1060, 66), (1074, 52), (1087, 43), (1101, 39.5), (1115, 43), (1128, 53), (1140, 69)]
_o, _i = curve(np.linspace(0, 1, 7), OUTER), curve(np.linspace(0, 1, 7), INNER)


def comb(u, v):
    o, i = _o(u), _i(u)
    q = i + (o - i) * v[..., None]
    thick = 0.3 * (1 - u) + np.sin(np.pi * np.clip(u * 0.94 + 0.03, 0, 1)) ** 0.5 * (0.7 + 0.3 * u)
    d = (7.4 * (1 - v) ** 0.95 + 0.9 * np.sqrt(1 - v)) * thick + 0.02
    return np.stack([X(d), Y(q[..., 0]), Z(q[..., 1])], -1)


add("comb", "head", comb, 18, [0, 0.35, 0.75, 0.95, 1], relief=lambda c: fold(c, (c.v - 0.86) * 0.019, 0.004, 0.0008), lip=False, out=(1, 0, 0.3))


def disc(at, r, prof, tilt=0.0):
    """A round boss that faces outward."""
    hx = curve([p[0] for p in prof], [p[1] for p in prof])

    def P(u, v):
        a = u * 2 * np.pi
        return np.stack([at[0] + hx(1 - v) + tilt * np.cos(a) * r * (1 - v), at[1] + np.sin(a) * r * (1 - v), at[2] + np.cos(a) * r * (1 - v)], -1)

    return P


add("pivot", "head", disc((X(38.6), Y(1102), Z(77)), 11.3 * PX, [(0, 0.0115), (0.17, 0.0105), (0.27, 0.006), (0.4, 0.005), (0.7, 0.0052), (0.8, 0.0075), (0.92, 0.0068), (1, 0.0)]), 16, [0, 0.1, 0.2, 0.34, 0.72, 0.82, 1], lip=False, out=(1, 0, 0), dense=1.2)

# ================================================================ shoulders

CAP = Arches(
    [
        (0.0, (60, 133.5), (47, 181), 1060, 1174, 1.0, 1.0),
        (0.13, (67, 140), (50, 187), 1059, 1175, 1.0, 1.05),
        (0.36, (90, 145), (56, 193), 1060, 1175, 0.92, 1.15),
        (0.6, (105, 154), (62, 198), 1062, 1174, 0.85, 1.3),
        (0.82, (118, 166), (68, 201), 1064, 1172, 0.8, 1.45),
        (1.0, (128, 180), (75, 203), 1066, 1170, 0.78, 1.5),
    ]
)
LAME2 = Arches([(0, (108, 172), (70, 197), 1073, 1165, 0.8, 1.45), (0.5, (124, 188), (78, 206), 1072, 1167, 0.78, 1.4), (1, (133, 211), (85, 217), 1073, 1167, 0.75, 1.4)], 85)
LAME3 = Arches([(0, (118, 202), (84, 212), 1082, 1159, 0.8, 1.3), (0.5, (128, 220), (91, 225), 1082, 1159, 0.77, 1.3), (1, (135, 242), (97, 241), 1084, 1158, 0.74, 1.3)], 86)


def cap(c):
    ridge(c, (c.v - 0.34) * 0.155 * np.clip(np.cos((c.u - 0.5) * 2.3), 0.35, 1), 0.0032, 0.0019)
    c.H += 0.0007 * (fo.fbm(c.su * 14, c.sv * 14, 11, 2) - 0.5)


U11 = [0, 0.05, 0.11, 0.18, 0.26, 0.34, 0.42, 0.5, 0.58, 0.66, 0.74, 0.82, 0.89, 0.95, 1]
U9 = [0, 0.06, 0.14, 0.23, 0.32, 0.41, 0.5, 0.59, 0.68, 0.77, 0.86, 0.94, 1]
add("pauldron", "upperArm/shoulder", CAP, U11, [0, 0.13, 0.33, 0.52, 0.7, 0.86, 1], rim=("v0", "v1", "u0", "u1"), relief=cap, dense=1.15, bead=(0.0085, 0.0034), out=(1, 0, 1), rivets=[(0.07, 0.56, 0.0058, 0.003), (0.93, 0.56, 0.0058, 0.003), (0.05, 0.22, 0.0035, 0.0015)])
add("pauldron-2", "upperArm", LAME2, U9, [0, 0.5, 1], rim=("v1", "u0", "u1"), dense=1.0, bead=(0.008, 0.0032), out=(1, 0, 0.2), rivets=[(0.07, 0.7), (0.93, 0.7)])
add("pauldron-3", "upperArm", LAME3, U9, [0, 0.5, 1], rim=("v1", "u0", "u1"), dense=1.0, bead=(0.008, 0.0032), out=(1, 0, 0.2), rivets=[(0.08, 0.72), (0.92, 0.72)])

# ================================================================ arms

ARMS = Tube(
    [(165, 74, 24, 1096, 1144), (200, 85, 27, 1094, 1149), (230, 94, 26, 1095, 1150), (262, 105, 22, 1097, 1148), (288, 114, 19, 1101, 1147), (304, 119, 21, 1092, 1139), (322, 125.5, 23, 1082, 1129), (345, 131, 21.5, 1078, 1121), (370, 138, 15.5, 1074, 1108), (388, 143, 13, 1071, 1100), (402, 146, 12, 1069, 1096), (412, 147, 12, 1066, 1095)]
)
add("sleeve", "upperArm>lowerArm", ARMS.band(0, 360, 168, 321), 10, [0, 0.25, 0.5, 0.65, 0.78, 0.9, 1], mat="mail", relief=rings, lip=False, dense=0.8, open_=0.5)
add("rerebrace", "upperArm", ARMS.band(-12, 190, 222, lambda a: 266 + 4 * np.sin(np.radians(a)), 0.0065), 8, [0, 1], rim=("u0", "u1", "v1"), rivets=[(0.07, 0.85), (0.93, 0.85)])


def strap(c):
    c.H += 0.0006 * step(0.0026, 0.0012, c.any) + 0.0004 * (fo.fbm(c.su * 120, c.sv * 120, 2, 3) - 0.5)
    e = np.minimum(c.edge["v0"], c.edge["v1"])
    dash = step(-0.2, 0.3, np.cos(c.su / 0.0052 * np.pi * 2))
    c.mark["stitch"] = np.exp(-(((e - 0.0052) / 0.0007) ** 2)) * dash
    c.H -= 0.0005 * np.exp(-(((e - 0.0052) / 0.0012) ** 2)) * (1 - dash)
    c.mark["rim"] = step(0.0026, 0.0008, e)


def band_of(tube, name, bone, a0, a1, top, tall, out, n, **k):
    top = fo.fn(top)
    add(name, bone, tube.band(a0, a1, top, lambda a: top(a) + tall, out), n, 1, mat="leather", relief=strap, lip=0.003, **k)


def buckle(name, tube, bone, a, t, wide, tall, out, roll=0.0, r=0.0026):
    """A frame of brass with its tongue, set on a strap at an angle of the limb. All of them are one chart."""
    p = tube.at(a, np.array(float(t)), out)
    du = fo.unit(tube.at(a + 2, np.array(float(t)), out) - tube.at(a - 2, np.array(float(t)), out))
    dv = fo.unit(tube.at(a, np.array(t + 1.0), out) - tube.at(a, np.array(t - 1.0), out))
    n = fo.unit(np.cross(dv, du))
    if n @ (p - tube.c(np.array(float(t)))) < 0:
        n = -n
    cr, sr = math.cos(math.radians(roll)), math.sin(math.radians(roll))
    du, dv = du * cr + dv * sr, dv * cr - du * sr

    def frame(u, v):
        s = u * 8
        k = np.floor(s).astype(int) % 8
        q = np.array([(-1, -0.7), (-0.7, -1), (0.7, -1), (1, -0.7), (1, 0.7), (0.7, 1), (-0.7, 1), (-1, 0.7), (-1, -0.7)], float) * [wide / 2, tall / 2]
        f = (s - np.floor(s))[..., None]
        m = q[k] * (1 - f) + q[k + 1] * f
        away = fo.unit(m / [wide, tall])
        b = v * 2 * np.pi
        m = m + away * (np.cos(b) * r)[..., None]
        return p + m[..., :1] * du + m[..., 1:] * dv + n * (np.sin(b) * r + r * 0.6)[..., None]

    def tongue(u, v):
        x = (u - 0.5) * wide * 1.02
        b = v * np.pi
        return p + x[..., None] * du + (np.cos(b) * 0.0017)[..., None] * dv + n * (np.sin(b) * 0.002 + 0.002 + 0.0016 * step(0.3, 0.0, np.abs(u - 0.9)))[..., None]

    first = not any(q.name == "buckle" for q in suit.pieces)
    pf = add("buckle" if first else name, bone, frame, 8, 4, mat="brass", lip=False, dense=1.4, share=None if first else "buckle")
    # A ring turns about its own middle: which way is out has to be said at one place.
    U, V = np.array([[0.05]]), np.array([[0.25]])
    nn = np.cross(frame(U + 0.01, V) - frame(U, V), frame(U, V + 0.01) - frame(U, V))[0, 0]
    pf.turn = 1.0 if nn @ n > 0 else -1.0
    add("tongue" if first else name + "-tongue", bone, tongue, 1, 2, mat="brass", lip=False, dense=1.2, share=None if first else "tongue", out=tuple(n))


band_of(ARMS, "arm-strap", "upperArm", -190, 10, lambda a: 239 + 0 * a, 9, 0.004, 6)
add("arm-ring", "upperArm", ARMS.band(-175, 5, 262, 271, 0.0035), 6, 1, rim=("v0", "v1"), paint=lambda c, seed: fo.steel(c, (112, 108, 112), seed), bead=(0.005, 0.002))

# The elbow: a cop with a point, wide behind, drawn out to a wing before.
CT = curve([28, 60, 90, 130, 180, 230, 275], [287.5, 278, 271, 267.5, 268, 270, 273])
CB = curve([28, 60, 90, 130, 180, 230, 275], [297.5, 310, 322, 332, 330, 326, 321])
CW = curve([28, 90, 150, 200, 275], [0.35, 0.8, 1.0, 0.85, 0.5])


def elbow(u, v, a):
    w = CW(a)
    shape = np.minimum(v, 1 - v) * 2
    body = np.clip((shape - 0.24) / 0.76, 0, 1)
    return 0.0095 + 0.004 * w * step(0, 0.25, shape) + 0.024 * w * body**0.85 * (0.55 + 0.45 * np.exp(-(((a - 150) / 60) ** 2)))


def couter(c):
    shape = np.minimum(c.v, 1 - c.v) * 2
    fold(c, (shape - 0.25) * 0.065, 0.004, 0.0012)
    ridge(c, (c.v - 0.5) * 0.13, 0.0022, 0.0008)
    crease(c, (c.u - 0.49) * 0.24, 0.002, -0.0006)


add("couter", "lowerArm/upperArm", ARMS.band(28, 275, CT, CB, elbow), [0, 0.1, 0.22, 0.35, 0.49, 0.62, 0.75, 0.88, 1], [0, 0.125, 0.3, 0.5, 0.7, 0.875, 1], rim=("v0", "v1", "u1"), relief=couter, dense=1.0, bead=(0.007, 0.003), rivets=[(0.16, 0.34, 0.0036, 0.0018), (0.16, 0.66, 0.0036, 0.0018)])

band_of(ARMS, "elbow-strap", "lowerArm/upperArm", 268, 392, lambda a: 287 + 9 * np.sin(np.radians((a - 268) * 1.45)), 10.5, 0.0045, 7)

INNER_EDGE = curve([0, 0.3, 0.7, 1], [-22, -4, 6, 2])
add("vambrace-inner", "lowerArm", ARMS.band(-182, 12, lambda a: 316 + 4 * np.cos(np.radians(a)), 388, 0.0022), 9, [0, 0.4, 0.75, 1], rim=("v0",), bead=(0.005, 0.0016), paint=lambda c, seed: fo.steel(c, (122, 118, 122), seed), open_=0.6)
add("vambrace", "lowerArm", ARMS.band(INNER_EDGE, lambda v: 190 - 6 * v, lambda a: 304 + 10 * np.abs(np.sin(np.radians((a - 20) * 0.5))), 386, 0.0072), [0, 0.1, 0.24, 0.4, 0.57, 0.74, 0.9, 1], [0, 0.3, 0.6, 1], rim=("u0", "u1", "v0"), relief=lambda c: ridge(c, (c.u - 0.72) * 0.16, 0.003, 0.0013), rivets=[(0.93, 0.12)])
add("cuff", "lowerArm", ARMS.band(-8, 196, lambda a: 379 - 3 * np.cos(np.radians((a - 90) * 2)), lambda a: 405 + 3 * np.sin(np.radians(a)), lambda u, v, a: 0.0105 + 0.0095 * v**1.8 * np.clip(np.sin(np.radians(a)) + 0.35, 0.3, 1)), [0, 0.1, 0.26, 0.42, 0.58, 0.75, 0.9, 1], [0, 0.5, 1], rim=("u0", "u1", "v0", "v1"), rivets=[(0.07, 0.4), (0.93, 0.4)], bead=(0.0065, 0.0028))
band_of(ARMS, "vambrace-strap", "lowerArm", -190, 8, lambda a: 341 + 0 * a, 9.5, 0.0055, 6)
buckle("vambrace-buckle", ARMS, "lowerArm", -28, 346, 0.026, 0.027, 0.0085)
buckle("vambrace-buckle-2", ARMS, "lowerArm", 207, 346, 0.026, 0.027, 0.0085)
band_of(ARMS, "wrist-strap", "lowerArm", -185, 0, lambda a: 387 + 0 * a, 7.5, 0.0045, 5)
buckle("wrist-buckle", ARMS, "lowerArm", -35, 391, 0.02, 0.021, 0.0075)

# ---------------------------------------------------------------- hands

GREY_D = lambda c, seed: fo.steel(c, (104, 100, 104), seed, 0.42)
PALM = Tube([(398, 146, 12, 1068, 1095), (410, 147.5, 11.5, 1063, 1094), (425, 149.5, 12, 1056, 1093), (438, 151.5, 11.5, 1052, 1092), (446, 152.5, 9.5, 1051, 1091), (451, 153, 4, 1054, 1088)])
add("palm", "hand", PALM.band(0, 360, 398, 451), 10, [0, 0.35, 0.7, 0.9, 1], lip=False, paint=GREY_D, dense=0.9, relief=lambda c: [crease(c, drawn(c, q, side), 0.002, 0.0012) for q in ([(1064, 415), (1070, 432), (1066, 448)], [(1076, 412), (1080, 448)])])
add("wrist-lame", "hand", PALM.band(0, 180, 402, 414, 0.0072), 6, 1, rim=("v1", "u0", "u1"), bead=(0.005, 0.0024))
KNUCKLES = (1057, 1067.5, 1078, 1088)


def backhand(c):
    s, y = side(c)
    for k in KNUCKLES:
        c.H += 0.0035 * np.exp(-(((s - k) / 3.3) ** 2)) * step(426, 441, y)
    for k in (1062, 1072.5, 1083):
        crease(c, np.hypot((s - k) * PX, np.maximum(0, 432 - y) * PX), 0.0015, 0.001)
    fold(c, (437.5 - y) * PX * -1, 0.004, 0.0009)


add("backhand", "hand", PALM.band(-4, 184, 411, lambda a: 446 + 1.5 * np.sin(np.radians(a)), 0.0065), [0, 0.12, 0.28, 0.42, 0.58, 0.72, 0.88, 1], [0, 0.5, 0.85, 1], rim=("u0", "u1", "v1"), relief=backhand, bead=(0.0045, 0.002), dense=1.15)


def phalanx(name, bone, a, b, r0, r1, share, tip=False):
    """A shell of steel round one joint of a finger, its near end wider."""
    a, b = (np.array([X(p[0]), Y(p[2]), Z(p[1])]) for p in (a, b))
    ax = fo.unit(b - a)
    o = fo.unit(np.array([1.0, 0, 0]) - ax * ax[0])
    f = np.cross(ax, o)
    f = -f if f[1] > 0 else f
    rows = [(0, 1.16), (0.1, 1.2), (0.2, 1.0), (0.85, 0.94), (1, 0.98)] if not tip else [(0, 1.14), (0.12, 1.18), (0.24, 1.0), (0.72, 0.88), (0.92, 0.55), (1, 0.12)]
    rr = curve([q[0] for q in rows], [q[1] for q in rows])

    def P(u, v):
        q = u * 2 * np.pi
        r = (r0 + (r1 - r0) * v) * PX * rr(v)
        s, k = np.sin(q), np.cos(q)
        sq = 1 + 0.1 * np.abs(np.sin(2 * q))
        return a + (b - a) * v[..., None] + (o * s[..., None] + f * k[..., None]) * (r * sq)[..., None]

    add(name, bone, P, 8, [0, 0.12, 0.24, 1] if not tip else [0, 0.12, 0.24, 0.72, 0.93, 1], lip=False, dense=1.15, share=share, open_=0.8, relief=lambda c: ridge(c, (c.v - 0.1) * 0.04, 0.0022, 0.001))


FINGERS = [("index", (1057, 1054.5, 1053, 1054), 0.95), ("middle", (1067.5, 1066.5, 1066, 1067), 1.06), ("ring", (1078, 1078.5, 1079, 1080), 1.0), ("little", (1088, 1090, 1091, 1091.5), 0.82)]
for name, s, k in FINGERS:
    line_ = [(155, 444.5), (152, 444.5 + 20 * k), (144, 444.5 + 34.5 * k), (134, 444.5 + 45 * k)]
    p = [(d, y, q) for (d, y), q in zip(line_, s)]
    for i, (r0, r1) in enumerate(((5.0, 4.6), (4.5, 4.1), (4.0, 3.2))):
        phalanx(f"{name}-{i + 1}", f"{name}{('Proximal', 'Intermediate', 'Distal')[i]}", p[i], p[i + 1], r0 * (0.9 if name == "little" else 1), r1 * (0.9 if name == "little" else 1), None if name == "middle" else f"middle-{i + 1}", i == 2)
phalanx("thumb-1", "thumbMetacarpal", (143, 411, 1063), (133.5, 430, 1054), 8, 7, None)
phalanx("thumb-2", "thumbProximal", (134.5, 430, 1054), (131, 447, 1051), 5.4, 4.8, "middle-1")
phalanx("thumb-3", "thumbDistal", (131, 447, 1051), (131.5, 462, 1052), 4.8, 3.6, "middle-3", True)

# ================================================================ hips

HIPS = Tube(
    [(300, 0, 56, 1034, 1124, 0.03), (314, 0, 60, 1033, 1127, 0.03), (328, 0, 63, 1032, 1129, 0.03), (340, 0, 65.5, 1030, 1132, 0.03), (355, 0, 71, 1028, 1138, 0.03), (372, 0, 78.5, 1027, 1143, 0.03), (390, 0, 86, 1024, 1148, 0.03), (410, 0, 92.5, 1021, 1147, 0.03), (435, 0, 94, 1021, 1144, 0.03), (461, 0, 94, 1023, 1143, 0.03), (485, 0, 92.5, 1027, 1140, 0.03), (512, 0, 90, 1033, 1135, 0.03)],
    mid=1088,
    back_wedge=0.02,
    box=0.8,
)
BELT = around([(0, 327), (25, 322.5), (60, 315), (90, 311.5), (135, 311), (180, 311), (225, 311), (270, 311.5), (300, 315), (335, 322.5)])
band_of(HIPS, "belt", "hips/spine", 0, 360, BELT, 18, lambda u, v, a: 0.0075 + 0.0115 * v, 32, mirror=False, dense=1.1)
add("keeper", "hips/spine", HIPS.band(-38, -33.5, lambda a: BELT(a) - 1.2, lambda a: BELT(a) + 19.2, 0.0205), 1, 1, mat="leather", relief=strap, mirror=False, lip=0.004)


def diamond(u, v):
    """The buckle: a frame of gold stood on its point, a pyramid of dark leather in it."""
    a = u * 2 * np.pi
    r = 1 / (np.abs(np.cos(a)) + np.abs(np.sin(a)))
    k = 1 - v
    h = curve([0, 0.56, 0.6, 0.66, 0.8, 0.94, 1], [0.0075, 0.0025, 0.002, 0.006, 0.0085, 0.005, -0.002])(k)
    return np.stack([np.sin(a) * r * k * X(13), Y(1030) - 0.017 - h, Z(337) + np.cos(a) * r * k * 14.5 * PX], -1)


def paint_diamond(c, seed):
    fo.leather(c, seed, (62, 46, 42))
    col, rough, metal = c.col, c.rough, c.metal
    fo.brass(c, seed)
    k = step(0.57, 0.6, 1 - c.v)
    c.col, c.rough, c.metal = mix(col, c.col, k), rough * (1 - k) + c.rough * k, c.metal * k


add("buckle-great", "hips/spine", diamond, 8, [0, 0.06, 0.2, 0.34, 0.42, 1], lip=False, mirror=False, paint=paint_diamond, out=(0, -1, 0), dense=1.5)


def skirt(i, name, inner, outer, top, d0, d1, back, out):
    """One lame of the skirt, from beside the front tongue round the hip to the back plate."""
    yi, yo = inner, outer
    s0 = d0 / 85

    def edge(a):
        s = np.clip((np.abs(np.sin(np.radians(a))) ** 0.8 - s0) / (1 - s0), 0, 1)
        # Run to a point at the hip, as the side view has them.
        return yi + (yo - yi) * (0.55 * s**0.92 + 0.45 * (1 - np.abs(a - 90) / 74).clip(0) ** 1.1)

    lo = lambda v: np.degrees(np.arcsin(np.clip((d0 + (d1 - d0) * v) / 88, 0, 1) ** 1.25))
    hi = lambda v: 180 - np.degrees(np.arcsin(np.clip((back + (d1 - d0) * v) / 88, 0, 1) ** 1.25))
    # The first lies under the belt, which dips in front.
    P = HIPS.band(lo, hi, (lambda a: top + (edge(a) - yi) * 0.72) if i else (lambda a: BELT(a) + 8), edge, lambda u, v, a: out + 0.004 * v)

    def relief(c):
        x = np.degrees(np.arctan2(c.P[..., 0] / 94, -(c.P[..., 1] / PX + 8) / 62))
        for k in (40, 140):
            ridge(c, (x - k) * 0.0036, 0.0026, 0.0009)
        c.H += 0.0006 * (fo.fbm(c.su * 15, c.sv * 15, 20 + i, 2) - 0.5)

    add(name, ("hips", "hips>upperLeg", "hips>upperLeg", "hips>upperLeg")[i], P, [0, 0.06, 0.13, 0.2, 0.28, 0.36, 0.43, 0.5, 0.57, 0.64, 0.72, 0.8, 0.87, 0.94, 1], [0, 1] if i == 0 else [0, 0.55, 1], rim=("v1", "u0", "u1"), relief=relief, bead=(0.0078, 0.0032), rivets=[(0.02, 0.72), (0.98, 0.72)] if i else [(0.03, 0.6), (0.97, 0.6)])


skirt(0, "tasset-1", 350, 381, 322, 27, 28, 24, 0.0088)
skirt(1, "tasset-2", 361, 418, 332, 28, 31, 24, 0.0066)
skirt(2, "tasset-3", 406, 463, 350, 30.5, 34, 26, 0.0044)
skirt(3, "tasset-4", 454, 509, 394, 33, 44, 30, 0.0022)


def tongue(u, v):
    y = 337 + 101 * v
    w = 20.5 * (1 - np.clip((y - 372) / 66, 0, 1) ** 2.1) ** 0.95 + 0.05
    d = (2 * u - 1) * w
    s = 1029 - 4.5 * step(330, 400, y) + 3.5 * (np.abs(d) / 20) ** 1.3 + 0.006 * (y - 400).clip(0) ** 1.6
    return np.stack([X(d), Y(s), Z(y)], -1)


add("tongue-plate", "hips", tongue, [0, 0.2, 0.5, 0.8, 1], [0, 0.25, 0.5, 0.7, 0.85, 0.95, 1], rim=("u0", "u1"), relief=lambda c: (ridge(c, np.abs(c.P[..., 0]), 0.0022, 0.0011), ridge(c, c.rim - 0.0125, 0.0014, 0.0005)), mirror=False, out=(0, -1, 0), bead=(0.0062, 0.0028))


def rump(u, v):
    a = 180 + (2 * u - 1) * 20
    y0 = 326
    y1 = 384 + 12 * (1 - np.abs(2 * u - 1))
    return HIPS.at(a, y0 + (y1 - y0) * v, 0.004)


add("rump", "hips", rump, [0, 0.25, 0.5, 0.75, 1], [0, 0.5, 1], rim=("v1",), relief=lambda c: ridge(c, np.abs(c.P[..., 0]), 0.0022, 0.0011), mirror=False)
add("rump-2", "hips", lambda u, v: HIPS.at(180 + (2 * u - 1) * 34, 322 + (9 + 6 * (1 - np.abs(2 * u - 1))) * v, 0.0095), [0, 0.5, 1], 1, rim=("v1",), mirror=False, dense=0.9)

# ---------------------------------------------------------------- cloth under it

SEAT = Tube([(322, 0, 56, 1038, 1122), (350, 0, 66, 1037, 1131), (385, 0, 76, 1036, 1136), (408, 0, 74, 1040, 1136), (422, 0, 60, 1048, 1130), (432, 0, 38, 1060, 1120), (437, 0, 12, 1076, 1104)], mid=1088)
add("seat", "hips", SEAT.band(0, 180, 322, 437), [0, 0.15, 0.3, 0.5, 0.7, 0.85, 1], [0, 0.4, 0.7, 0.85, 0.95, 1], mat="cloth", relief=lambda c: quilt(c, flat=True), lip=False, open_=0.5, twin=True, dense=0.75)
LEGS = Tube(
    [
        (385, 39, 33, 1050, 1124),
        (405, 42, 40, 1040, 1136),
        (430, 43, 41.5, 1037, 1137),
        (444, 46, 40, 1037, 1137),
        (465, 48.5, 37.5, 1038, 1130),
        (490, 50, 33, 1042, 1123),
        (520, 51.5, 28.5, 1048, 1122),
        (545, 55, 24.5, 1053, 1122),
        (562, 59, 22.5, 1056, 1123),
        (580, 61.5, 22, 1058, 1126),
        (598, 63, 23, 1064, 1133),
        (612, 64, 25, 1071, 1139),
        (630, 65.5, 27.5, 1077, 1144),
        (648, 67, 27.5, 1081, 1145),
        (668, 68.5, 24, 1084, 1142),
        (690, 70, 19, 1086, 1137),
        (712, 71, 15.5, 1087, 1131),
        (735, 73, 14.5, 1084, 1128),
        (750, 74, 15, 1082, 1129),
        (765, 75, 17, 1078, 1132),
        (785, 76, 18, 1074, 1136),
        (802, 77, 17, 1070, 1134),
    ],
    mid=curve([405, 545, 600, 650, 735, 802], [1087, 1087.5, 1096, 1111, 1106, 1103]),
)
add("breeches", "upperLeg", LEGS.band(0, 360, 386, 548, -0.001), 10, [0, 0.25, 0.5, 0.75, 1], mat="cloth", relief=quilt, lip=False, open_=0.5, dense=0.75)


def knee_mail(c):
    rings(c)
    c.H += 0.004 * np.sin(c.sv / 0.019 * np.pi) ** 2


add("knee-mail", "upperLeg>lowerLeg", LEGS.band(0, 360, 532, 606, -0.001), 10, [0, 0.35, 0.65, 1], mat="mail", relief=knee_mail, lip=False, dense=0.8)
add("ankle-mail", "lowerLeg>foot", LEGS.band(0, 360, 738, 781, -0.003), 8, [0, 0.5, 1], mat="mail", relief=rings, lip=False, dense=0.5)

# ================================================================ legs

SLANT = around([(-90, 497), (-60, 484), (-25, 463), (0, 456), (90, 452), (180, 456), (205, 463), (240, 484)])


def thigh(c):
    ridge(c, np.abs(((np.degrees(np.arctan2(c.P[..., 0] - c.mid[..., 0], -(c.P[..., 1] - c.mid[..., 1]))) + 180) % 360) - 180) * 0.0011, 0.0024, 0.0011)
    c.H += 0.0006 * (fo.fbm(c.su * 14, c.sv * 14, 31, 2) - 0.5)


def with_mid(tube, f):
    """Gives the relief the limb's own middle at each texel."""

    def relief(c):
        y = 830 - c.P[..., 2] / PX
        c.mid = tube.c(y)
        f(c)

    return relief


add("cuisse", "upperLeg", LEGS.band(-104, 100, SLANT, lambda a: 546 + 2 * np.cos(np.radians(a)), 0.0065), [0, 0.1, 0.24, 0.38, 0.51, 0.65, 0.8, 0.92, 1], [0, 0.35, 0.7, 1], rim=("u0", "u1", "v0"), relief=with_mid(LEGS, thigh))


def thigh_back(c):
    ridge(c, np.abs(c.P[..., 0] - c.mid[..., 0]), 0.0024, 0.0011)


add("cuisse-back", "upperLeg", LEGS.band(136, 262, SLANT, lambda a: 536 + 15 * (np.abs(a - 190) / 66) ** 1.6, 0.0055), [0, 0.18, 0.4, 0.6, 0.82, 1], [0, 0.4, 1], rim=("u0", "u1", "v0", "v1"), relief=with_mid(LEGS, thigh_back))
GARTER = around([(-90, 484), (-60, 470), (-25, 449), (10, 446), (60, 462), (95, 474), (140, 478), (165, 462), (200, 449), (240, 470)])
band_of(LEGS, "garter", "upperLeg", 0, 360, GARTER, 11.5, 0.0095, 16)

# The knee.
KT = curve([0, 30, 60, 95], [528.5, 534.5, 541, 549])
KB = curve([0, 20, 45, 70, 95], [625, 612, 598, 590, 589])
KC, KH = 572, 66.0


def knee(u, v):
    a = (2 * u - 1) * 95
    b = np.abs(a)
    top, low = KT(b), KB(b)
    m = np.clip(0.44 + 0.0 * b, 0, 1)
    mid = KC - 2 + 3 * (b / 95) ** 2
    y = np.where(v < m, top + (mid - top) * v / m, mid + (low - mid) * (v - m) / (1 - m))
    ct, cb = 541.5 + 23 * (b / KH) ** 1.7, 606 - 27 * (b / KH) ** 1.35
    s = np.where(y < mid, (mid - y) / np.maximum(mid - ct, 0.5), (y - mid) / np.maximum(cb - mid, 0.5))
    k = np.clip(1 - s, 0, 1) ** 0.95 * np.clip(1 - (b / KH) ** 1.5, 0, 1)
    fan = step(70, 95, a) * np.exp(-(((y - 570) / 26) ** 2))
    return LEGS.at(a, y, 0.0105 + 0.0255 * k + 0.014 * fan)


def cop(c):
    a = np.abs(2 * c.u - 1) * 95
    y = 830 - c.P[..., 2] / PX
    ct, cb = 541.5 + 23 * (a / KH).clip(0, 1) ** 1.7, 606 - 27 * (a / KH).clip(0, 1) ** 1.35
    d = np.minimum(np.minimum(y - ct, cb - y), (KH - a) * 0.42) * PX
    fold(c, d, 0.004, 0.0022)
    c.H += 0.0005 * np.exp(-((a * 0.0009 / 0.0018) ** 2)) * (d > 0)


add("poleyn", "lowerLeg/upperLeg", knee, [0, 0.07, 0.18, 0.3, 0.4, 0.5, 0.6, 0.7, 0.82, 0.93, 1], [0, 0.09, 0.17, 0.3, 0.44, 0.58, 0.72, 0.82, 0.91, 1], rim=("u0", "u1", "v0", "v1"), relief=cop, dense=1.15, bead=(0.0072, 0.003), rivets=[(0.1, 0.8), (0.9, 0.8)])
band_of(LEGS, "knee-strap", "upperLeg", 78, 168, lambda a: 538 + 0 * a, 11, 0.0085, 4)
buckle("knee-buckle", LEGS, "upperLeg", 104, 543.5, 0.034, 0.034, 0.0125)
band_of(LEGS, "knee-strap-in", "upperLeg", 205, 285, lambda a: 538 + 0 * a, 11, 0.0085, 4)
buckle("knee-buckle-in", LEGS, "upperLeg", 262, 543.5, 0.034, 0.034, 0.0125)
band_of(LEGS, "calf-strap", "lowerLeg", 80, 280, lambda a: 575 + 5 * np.cos(np.radians(a - 180)) * -1 + 3, 10.5, 0.0055, 8)
buckle("calf-buckle-in", LEGS, "lowerLeg", 272, 583, 0.032, 0.032, 0.0105)

# The shin, front and back.
ARCH = lambda a: 625 + 39 * np.exp(-a / 17.0)


def shin(c):
    a = (c.u * 2 - 1) * 92
    y = 830 - c.P[..., 2] / PX
    fold(c, (ARCH(np.abs(a)) - y) * PX * np.clip(0.35 + np.abs(a) / 40, 0.35, 1), 0.0045, 0.0015)
    ridge(c, np.abs(a) * 0.0011 + 0.02 * (1 - step(638, 660, y)), 0.0026, 0.0013)
    fold(c, (y - (741 + 9 * (np.abs(a) / 92) ** 1.5)) * PX, 0.0045, 0.0013)
    c.H += 0.0006 * (fo.fbm(c.su * 14, c.sv * 14, 41, 2) - 0.5)


add("greave", "lowerLeg", LEGS.band(-92, 92, 596, lambda a: 754 + 24 * (np.abs(a) / 92) ** 1.35, lambda u, v, a: 0.0062 + 0.0055 * step(0.9, 1, v)), [0, 0.09, 0.22, 0.36, 0.5, 0.64, 0.78, 0.91, 1], [0, 0.12, 0.26, 0.42, 0.58, 0.74, 0.88, 0.95, 1], rim=("u0", "u1", "v1"), relief=shin, bead=(0.0068, 0.0029), rivets=[(0.955, 0.12), (0.955, 0.32), (0.955, 0.93)])


def calf(c):
    a = (c.u * 2 - 1) * 92
    y = 830 - c.P[..., 2] / PX
    fold(c, (630 + 9 * (np.abs(a) / 92) ** 2 - y) * PX, 0.0045, 0.0015)
    ridge(c, a * 0.0011, 0.0026, 0.0011)


add("greave-back", "lowerLeg", lambda u, v: LEGS.at(180 + (2 * u - 1) * 92, (597 - 8 * np.abs(2 * u - 1) ** 2) + ((778 + 9 * np.abs(2 * u - 1) ** 1.5) - (597 - 8 * np.abs(2 * u - 1) ** 2)) * v, 0.0035 + 0.006 * step(0.9, 1, v)), [0, 0.1, 0.25, 0.4, 0.5, 0.6, 0.75, 0.9, 1], [0, 0.12, 0.26, 0.42, 0.58, 0.74, 0.88, 0.95, 1], rim=("v0", "v1", "u0", "u1"), relief=calf, bead=(0.0068, 0.0029))
band_of(LEGS, "shin-strap", "lowerLeg", 82, 150, lambda a: 630.5 + 0 * a, 11, 0.0075, 3)
buckle("shin-buckle", LEGS, "lowerLeg", 98, 636, 0.034, 0.034, 0.0115)
band_of(LEGS, "shin-strap-in", "lowerLeg", 236, 278, lambda a: 630.5 + 0 * a, 11, 0.0075, 2)
buckle("shin-buckle-in", LEGS, "lowerLeg", 264, 636, 0.034, 0.034, 0.0115)
band_of(LEGS, "ankle-strap", "lowerLeg", 80, 286, lambda a: 735 + 0 * a, 11, 0.0085, 8)
buckle("ankle-buckle", LEGS, "lowerLeg", 108, 740.5, 0.032, 0.032, 0.0125)

# ================================================================ feet

SHOE = [(0, 74, 18.5, 1124, 776), (0.15, 74.5, 19, 1106, 768), (0.3, 77, 19.5, 1090, 765), (0.42, 79, 20, 1078, 771), (0.54, 82, 21.5, 1064, 784), (0.66, 85.5, 23, 1049, 795.5), (0.78, 89, 22.5, 1034, 805), (0.88, 92, 18.5, 1020, 812.5), (0.95, 95, 11.5, 1008.5, 818.5), (1, 97, 2, 1000, 824.5)]
FOOT = curve([q[0] for q in SHOE], [q[1:] for q in SHOE])
BASE = 823.5


def foot(a, t, out=0.0):
    """Along the shoe t from the ankle to the toe, over it a from side to side (0 the instep)."""
    a = np.radians(a)
    q = FOOT(t)
    s, k = np.sin(a), np.cos(a)
    over = np.maximum(k, 0)
    h = (BASE - q[..., 3]) * (over - 0.13 * np.abs(np.sin(2 * a)) * step(0.35, 0.8, t) * (over > 0))
    d = q[..., 0] + q[..., 1] * s * (1 - 0.0 * over)
    drop = np.maximum(-k, 0) * 5
    p = np.stack([X(d), Y(q[..., 2]), Z(BASE - h + drop)], -1)
    n = fo.unit(np.stack([s, -0.25 * np.ones_like(s) * step(0.3, 1, t), np.maximum(k, 0)], -1))
    # Toward the sole every lame lies close.
    return p + n * (np.broadcast_to(out, s.shape) * (0.25 + 0.75 * step(-0.1, 0.5, k)))[..., None]


def lame(name, bone, t0, t1, lean0, lean1, out, n=12, **k):
    """Hoops over the instep; each lies upon the next toward the toe."""

    def P(u, v):
        a = (2 * u - 1) * 96
        b = (np.abs(a) / 96) ** 1.15
        lo, hi = t0 + lean0 * b, t1 + lean1 * b
        return foot(a, lo + (hi - lo) * v, out + 0.0006 * v)

    add(name, bone, P, n, k.pop("nv", [0, 0.5, 1]), rim=k.pop("rim", ("v1",)), bead=(0.0062, 0.0028), out=(0, -0.4, 1), **k)


def toe(c):
    ridge(c, (c.u - 0.5) * 0.12 * np.clip(1.1 - c.v, 0.15, 1), 0.0022, 0.0013)


lame("sabaton-1", "foot", 0.26, 0.47, -0.2, -0.24, 0.0082, rivets=[(0.05, 0.6), (0.95, 0.6)])
lame("sabaton-2", "foot", 0.43, 0.585, -0.24, -0.2, 0.0062)
lame("sabaton-3", "foot", 0.545, 0.685, -0.2, -0.17, 0.0043)
lame("sabaton-4", "foot>toes", 0.65, 0.785, -0.17, -0.09, 0.0026)
lame("sabaton-toe", "toes", 0.745, 1.0, -0.1, 0.0, 0.001, nv=[0, 0.3, 0.55, 0.75, 0.9, 1], rim=(), relief=toe, n=10)
HEEL = Tube([(778, 75, 16.5, 1088, 1130), (788, 75, 18.5, 1086, 1134), (800, 75, 19.5, 1084, 1139), (812, 75, 19.5, 1084, 1141), (822, 75, 19, 1084, 1140.5)], mid=1108)
add("heel", "foot", HEEL.band(lambda v: 88 - 8 * v, lambda v: 272 + 8 * v, lambda a: 786 - 3 * np.cos(np.radians(a - 180)), 821, 0.0052), 10, [0, 0.35, 0.7, 1], rim=("u0", "u1", "v0"), relief=lambda c: ridge(c, c.P[..., 0] - X(75), 0.0024, 0.001))
BLOCK = Tube([(816, 75, 19.5, 1107, 1141.5), (829.5, 75, 19, 1107, 1141)], mid=1124)


def block(u, v):
    a = (u * 360 - 180) % 360
    r = np.radians(a)
    k = 1 / np.maximum(np.abs(np.cos(r)) ** 4 + np.abs(np.sin(r)) ** 4, 1e-9) ** 0.25
    q = 816 + 13.5 * v
    return np.stack([X(75 + 21 * np.sin(r) * k * 0.97), Y(1124.5 - 18.5 * np.cos(r) * k), Z(q)], -1)


add("heel-block", "foot", block, 12, 1, lip=False, relief=lambda c: (fold(c, (0.2 - c.v) * 0.03, 0.003, 0.0012), fold(c, (c.v - 0.82) * 0.03, 0.003, 0.0012)), dense=0.9)


def welt(u, v):
    """The sole's edge, round the front of the shoe."""
    k = 2 * u - 1
    t = 0.13 + 0.87 * (1 - np.abs(k) ** 1.5)
    q = FOOT(t)
    w = np.where(t > 0.999, 0, q[..., 1])
    f = np.sign(k) * step(0, 0.06, np.abs(k))
    g = np.sin(v * np.pi) * 0.9
    return np.stack([X(q[..., 0] + f * (w + 2.9 + g)), Y(q[..., 2] - (1 - np.abs(f)) * (2.0 + g)), Z(818.5 + 10.5 * v - 4.5 * v * step(0.5, 0.2, t))], -1)


add("welt", "foot>toes", welt, [0, 0.12, 0.24, 0.34, 0.42, 0.47, 0.5, 0.53, 0.58, 0.66, 0.76, 0.88, 1], [0, 0.5, 1], lip=False, out=None)


# ================================================================ occlusion, and out


def occlude(s, own, N):
    import bpy

    bpy.ops.wm.read_factory_settings(use_empty=True)
    V, F, T, VO, FO = [], [], [], [], []
    nv = no = 0
    for p in own:
        x, y, w, h = p.rect
        c = p.c
        st = max(2, round(0.0026 / max(c.texel, 1e-5)))
        iu = np.unique(np.append(np.arange(0, c.w, st), c.w - 1))
        iv = np.unique(np.append(np.arange(0, c.h, st), c.h - 1))
        g = c.ph[np.ix_(iv, iu)]
        U, W = np.meshgrid((iu + 0.5), (iv + 0.5))
        # To the very edge of the chart.
        U, W = np.where(U < 1, 0, np.where(U > c.w - 1, c.w, U)), np.where(W < 1, 0, np.where(W > c.h - 1, c.h, W))
        uv = np.stack([x + W, y + U], -1) if p.flip else np.stack([x + U, y + W], -1)
        k = np.arange(len(iu) * len(iv)).reshape(len(iv), len(iu))
        f = np.stack([k[:-1, :-1], k[:-1, 1:], k[1:, 1:], k[1:, :-1]], -1).reshape(-1, 4)
        f = f if p.turn > 0 else f[:, ::-1]
        V.append(g.reshape(-1, 3))
        T.append(uv.reshape(-1, 2) / N)
        F.append(f + nv)
        nv += len(V[-1])
        if p.mirror:
            VO.append(g.reshape(-1, 3) * [-1, 1, 1])
            FO.append(f[:, ::-1] + no)
            no += len(VO[-1])
    for p, mirrored, v, n, t, f in s.parts(N):
        if p.share:
            VO.append(v)
            FO.append(np.concatenate([f, f[:, 2:]], 1) + no)
            no += len(v)

    def body(name, v, f, uv=None):
        me = bpy.data.meshes.new(name)
        v, f = np.concatenate(v), np.concatenate(f)
        if uv is None:
            me.from_pydata(v.tolist(), [], [list(dict.fromkeys(q)) for q in f.tolist()])
        else:
            me.from_pydata(v.tolist(), [], f.tolist())
            l = me.uv_layers.new(name="uv")
            loops = np.empty(len(me.loops), np.int32)
            me.loops.foreach_get("vertex_index", loops)
            q = np.concatenate(uv)[loops]
            l.data.foreach_set("uv", np.stack([q[:, 0], 1 - q[:, 1]], 1).astype(np.float32).ravel())
        me.polygons.foreach_set("use_smooth", np.ones(len(me.polygons), bool))
        o = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(o)
        return o

    o = body("plates", V, F, T)
    body("others", VO, FO)
    print("occlusion on", sum(map(len, F)), "quads")
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.samples = int(os.environ.get("RAYS", "24"))
    sc.cycles.use_denoising = False
    sc.world = bpy.data.worlds.new("w")
    sc.world.light_settings.distance = 0.16
    im = bpy.data.images.new("ao", N, N, float_buffer=True)
    mat = bpy.data.materials.new("m")
    mat.use_nodes = True
    node = mat.node_tree.nodes.new("ShaderNodeTexImage")
    node.image = im
    mat.node_tree.nodes.active = node
    o.data.materials.append(mat)
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.bake(type="AO", margin=3, use_clear=True)
    a = np.empty(N * N * 4, np.float32)
    im.pixels.foreach_get(a)
    a = a.reshape(N, N, 4)[::-1, :, 0].copy()
    for p in own:
        x, y, w, h = p.rect
        a[y : y + h, x : x + w] = fo.blur(a[y : y + h, x : x + w], max(1, N // 1400))
    return a


def main(suit=suit):
    from PIL import Image

    args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else sys.argv[1:]
    stem, N = args[0], int(args[1]) if len(args) > 1 else 1024
    flat = "--no-rays" in args
    col, nor, orm = suit.forge(N, (lambda s, own, n: np.ones((n, n), np.float32)) if flat else occlude)
    for tag, im in (("color", col), ("normal", nor), ("orm", orm)):
        Image.fromarray((np.clip(im, 0, 1) * 255 + 0.5).astype(np.uint8)).save(f"{stem}-{tag}.png")
    made, table, tris = {}, [], {}
    for p, mirrored, v, n, t, f in suit.parts(N):
        # Tips and poles leave triangles of no size behind.
        q = v[f]
        f = f[np.linalg.norm(np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]), axis=1) > 1e-10]
        mine = made.setdefault(p.part, [])
        k = sum(len(q[0]) for q in mine)
        table.append(dict(name=p.name + ("-r" if mirrored else ""), bone=p.bone if not p.mirror else sided(p.bone, "right" if mirrored else "left"), vertices=[k, k + len(v)], triangles=len(f)))
        mine.append((v, n, t, f + k, *bind.weights(table[-1]["bone"], v)))
        tris[p.name] = tris.get(p.name, 0) + len(f)
    whole = {part: [np.concatenate(q) for q in zip(*mine)] for part, mine in made.items()}
    fo.glb(stem + ".glb", *whole["armour"][:4], bones=whole["armour"][4:], more=[(part, *q[:4], q[4:]) for part, q in whole.items() if part != "armour"])
    k = sum(len(q[0]) for q in whole.values())
    with open(stem + "-bones.json", "w") as o:
        json.dump(table, o, indent=0)
    for part, q in whole.items() if len(whole) > 1 else ():
        print(part, len(q[3]), "triangles")
    print(sum(tris.values()), "triangles", k, "vertices;", ", ".join(f"{a} {b}" for a, b in sorted(tris.items(), key=lambda q: -q[1])[:24]))


CENTRE = ("hips", "spine", "chest", "upperChest", "neck", "head")
SIDED = lambda b, s: b if b in CENTRE else s + b[0].upper() + b[1:]


def sided(bone, s):
    """`a>b` runs from one bone into the next, `a/b` is rigid on a and follows b by half."""
    for q in (">", "/"):
        if q in bone:
            return q.join(SIDED(b, s) for b in bone.split(q))
    return SIDED(bone, s)


if __name__ == "__main__":
    main()
