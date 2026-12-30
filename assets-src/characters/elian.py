"""Elian out of his model sheets (#155): python3 assets-src/characters/elian.py <folder of sheets> <out.vrm> [sheet.png]

The sheets are pictures 1536 × 1024 (01 base layer, 02 inner outfit without skirts, 03 whole outfit and heads, 05 the clothes alone, 06 the whole
outfit once more, refined: the last word on colours and trims) and 04, five large heads. All tables count in pixels of sheet 06: `row` down its
front view, `off` from the body's middle (+ his left), `z` across its side view. Everything is drawn by formula; nothing is copied from a sheet.

The base body is the CC0 Base_Male.vrm; ELIAN_BASE says where, if it is not in .cache/assets-src. BARE=1 leaves out skirts and cape, to compare
with sheet 02; CAPE=0 the cape alone, for sheet 06's back.
"""
import math
import os
import sys

import numpy as np
from PIL import Image

import hand

from kit import RGB, ARM, DOLL, Base, Model, P, Rig, Weights, at, bare_body, blur, calm, curve, cut_along, ease, extent, forms, finer, cut_folds, elf_ears, grid_uv, inside, into_stance, line, mixed, near, normals, outward, pen, quads, relief, round_ear, rounded, rounder, sample, smooth, swell, tress, to_line, unit

SEA = "--seaside" in sys.argv  # dressed for the beach; its colours: lagoon (the first), ivory, coral, midnight
if SEA:
    DYE = (sys.argv[sys.argv.index("--seaside") + 1 :] or ["lagoon"])[0]
    sys.argv = sys.argv[: sys.argv.index("--seaside")]
BASE = "--base" in sys.argv  # the creator's base body (#155): barefoot, in plain underwear, as tall as every created hero
if BASE:
    sys.argv.remove("--base")
    SEA, DYE = True, "lagoon"
WEAR = None  # what the creator's bodies wear (outfits.py): traveller, mage, fighter
if "--wear" in sys.argv:
    WEAR = sys.argv.pop(sys.argv.index("--wear") + 1)
    sys.argv.remove("--wear")
OWN = WEAR == "own"  # his own clothes over the base body (#262), in his own shoes
EARS = "round"
if "--ears" in sys.argv:  # round (his) or elf
    EARS = sys.argv.pop(sys.argv.index("--ears") + 1)
    sys.argv.remove("--ears")
HAIR_CUT = os.environ.get("CUT", "a")
if "--hair" in sys.argv:  # a (his, swept), tied, back, messy, buzz, samurai
    HAIR_CUT = sys.argv.pop(sys.argv.index("--hair") + 1)
    sys.argv.remove("--hair")
OUT = sys.argv[2]
SOLE, TALL, CZ = (1004.0, 1.9375, 610.0) if OWN else (996.0, 1.9375, 610.0) if BASE else (1004.0, 1.96, 610.0)  # the base is 1.90 m barefoot
S = TALL / 981
Y = lambda r: (SOLE - np.asarray(r, float)) * S
X = lambda o: -np.asarray(o, float) * S
Z = lambda z: (np.asarray(z, float) - CZ) * S
row, off, zed = (lambda p: SOLE - p[..., 1] / S), (lambda p: -p[..., 0] / S), (lambda p: p[..., 2] / S + CZ)
XYZ = lambda o, r, z: np.stack(np.broadcast_arrays(X(o), Y(r), Z(z)), -1)
# Sheet 04, the large heads, in our pixels: from the front, from his left side, from behind.
H4 = 2.84
f4 = lambda *q: [((x - 229) / H4, 166 + (y - 496) / H4) for x, y in q]
s4 = lambda *q: [(546 + (x - 948) / 2.8, 166 + (y - 483) / 2.76) for x, y in q]
b4 = lambda *q: [(-(x - 1524) / H4, 166 + (y - 496) / H4) for x, y in q]

JACKET, JACKET_LIT, JACKET_LOW, SLEEVE, SLEEVE_LOW, COLLAR, INK = RGB(0x293C60, 0x30446D, 0x213050, 0x212F4E, 0x19233C, 0x213050, 0x0D101C)
COAT, COAT_LOW, LINING, LINING_LOW, TRIM, TRIM_LOW = RGB(0x223152, 0x1B2642, 0x52648F, 0x3B4B76, 0xE6EBF7, 0xBCC6E4)
TROUSER, TROUSER_LIT, TROUSER_LOW, SHOE, SHOE_LIT, SHOE_LOW, BLACK, BLACK_LIT = RGB(0x232733, 0x2C3140, 0x171A24, 0x24252F, 0x383A47, 0x17171F, 0x24252F, 0x33353F)
STRAP, STRAP_LIT, STRAP_LOW, STEEL, STEEL_LIT, STEEL_LOW = RGB(0x4C3C38, 0x604F47, 0x35292A, 0x5C6FA0, 0x7787B6, 0x465586)
SILVER, SILVER_LIT, SILVER_LOW = RGB(0xC8CCD8, 0xF4F6FC, 0x8F96AC)
SKIN, SKIN_LOW, NECK, ROSE, OUTLINE = RGB(0xFFEEE2, 0xEBBFB2, 0xDFA99C, 0xDC9F95, 0x2A1518)
# Black with blue in its light; what lies underneath is his eyes' blue, seen only at the nape and when the hair lifts.
HAIR, HAIR_LIT, HAIR_LOW, GLOSS, STRAND, UNDER = RGB(0x1A1D29, 0x2A3148, 0x10121A, 0x5A6A94, 0x050507, 0x24407F)
if not BASE:  # #248: his own black, as drawn; the creator turns its colours from the tones above
    HAIR, HAIR_LIT, HAIR_LOW, GLOSS, UNDER = RGB(0x1A1C26, 0x262A38, 0x101219, 0x525A74, 0x1C2A50)
COAT_LIT, COAT_DEEP = RGB(0x2A3C64, 0x162039)

if SEA:
    SHIRT, SHIRT_LOW, FOAM, SUN, SHORTS, SHORTS_LOW, CORD = RGB(*dict(
        lagoon=(0x2C7F9C, 0x1D5C78, 0xF4F1EA, 0xF0C070, 0x28344F, 0x1A2237, 0xF1EDE4), ivory=(0xF3EAD8, 0xD3C3A4, 0x3F9DB0, 0xE3A94E, 0x2C5F7C, 0x1D445C, 0xF1EDE4),
        coral=(0xC9483F, 0x8F2C30, 0xF8EAD6, 0xF6C65A, 0x3A3440, 0x25212B, 0xF3E6D4), midnight=(0x23233A, 0x121222, 0xB9A6E8, 0xF2D68A, 0x4A4E66, 0x33364A, 0xD8DAEA))[DYE])

# ---------------------------------------------------------------- measured
#        row   half width, front, back: the trunk
TRUNK = [[140, 25.4, 588, 640], [160, 25.4, 587, 639], [170, 26, 586, 640], [178, 29.5, 584, 643], [185, 42, 581, 648], [191, 62, 578, 654], [199, 86, 574, 660], [208, 94, 569, 664], [222, 92, 561.5, 668], [240, 87.5, 552.5, 670.5], [258, 83, 546.5, 669.5], [272, 80, 544.5, 666.5], [285, 78, 544.5, 662], [296, 76, 546, 657.5], [312, 71.5, 547.5, 651.5], [330, 66.5, 548.5, 646], [345, 62.8, 549, 643.5], [358, 62.6, 549.5, 643], [371, 64.2, 549.5, 644.5], [387, 66.5, 549, 647.5], [402, 69.5, 547.5, 651], [418, 73.5, 545, 655], [434, 77.5, 543, 658], [450, 80.5, 542, 659.5], [468, 83, 541.5, 659.5], [488, 86, 544.5, 656.5], [508, 88, 549, 651]]
#        row   middle, half width, front, back: a leg in its trousers
LEGS = [[470, 44, 41, 541.5, 659.5], [488, 45, 42.2, 544.5, 656.5], [508, 46.5, 41.5, 549, 651], [527, 47, 41, 553.5, 648.5], [548, 47.7, 39.6, 558, 648], [568, 48.2, 38, 562.5, 647.5], [589, 48.8, 36, 564.5, 647], [609, 49.3, 34, 569, 646], [629, 49.9, 32, 573.5, 645], [649, 50.4, 30.2, 577.5, 644.4], [670, 51.2, 28.6, 582, 645], [690, 52.4, 28.2, 586, 648], [710, 53.9, 29, 589.6, 652.6], [730, 55.4, 30, 593.4, 656.6], [751, 56.9, 30.3, 597, 659.4], [771, 58.2, 29.7, 599, 660], [792, 59.3, 28.7, 600, 658.6], [812, 60.2, 27.6, 601, 656.4], [832, 60.8, 26.7, 602, 654], [852, 61.2, 26, 602.6, 652.6], [873, 61.7, 25.4, 602.6, 652], [893, 62.4, 24.6, 603, 651.6], [905, 62.8, 24.2, 603, 651.4]]
#        row   middle (off), half width, front, back: the end of a trouser leg, falling on the shoe
HEM_ = [[872, 61.7, 25.6, 602.4, 652.2], [890, 62.3, 24.9, 602.6, 652], [904, 62.8, 24.4, 602, 652], [913, 63.4, 25.4, 598.5, 652.6], [921, 63.6, 26.4, 596.5, 654], [928, 63.4, 25.4, 599.5, 653.6], [934, 63.6, 25, 599, 652.4], [942, 64.6, 26.2, 594, 653.6], [950, 65.2, 27, 590.5, 655], [957, 65.4, 27, 589.5, 655.4]]
#        along the arm (0 shoulder, 1 elbow, 2 wrist), half width from the front, from the side
SLEEVES = [[0.0, 27, 32], [0.3, 27, 31.5], [0.6, 26.4, 30.6], [0.8, 24.8, 28.6], [0.92, 25.4, 27.6], [1.0, 24.4, 28.2], [1.1, 25.2, 29], [1.25, 25, 28.4], [1.45, 21, 22.5], [1.7, 14.5, 15.5], [1.9, 11.6, 13], [2.0, 11.2, 12.8]]
#        row   front edge (off, z), outermost (off, z), back edge (off, z): the skirts of the coat
COATS = [[404, 24, 546.5, 69, 601, 0.8, 652], [411, 24.6, 543.8, 72.5, 602, 0.8, 655.5], [431, 26, 539.8, 81.5, 604, 0.8, 661], [451, 27.6, 537, 88, 606, 0.8, 663.5], [471, 29.2, 535.8, 92.6, 608, 0.8, 665], [511, 32.6, 537.8, 101, 612, 0.8, 667.5], [540, 35.2, 541.8, 107, 615, 0.9, 670.5], [571, 38, 548.5, 113.6, 618, 1.6, 674.5], [611, 41.6, 552, 121.6, 622, 3, 681], [671, 45.8, 555.5, 133.2, 627, 5.2, 689.5], [711, 48.6, 557.5, 141, 631, 6.6, 695], [771, 52.4, 560, 151, 636, 9, 703], [831, 56, 562.5, 159.5, 640, 11.4, 711.5], [853, 57.4, 563.5, 162, 642, 12.2, 714.5]]
HEM = 852.0
#        row   half width, middle (z), edge (z): the cape, over the skirts
CAPE = [[185, 31, 653.5, 643], [196, 33.4, 660.5, 650], [212, 36, 670.5, 666], [230, 39, 676, 673.5], [250, 42.5, 677, 675], [300, 51, 675.5, 669], [340, 58.5, 674, 662], [380, 66.5, 672, 655], [430, 78, 671.5, 651], [480, 90, 673, 648.5], [540, 101, 678.5, 651], [600, 110.5, 686.5, 657], [660, 118, 695.5, 664], [716, 124.5, 704, 670.5], [760, 129.5, 710.5, 676]]
CAPE_HEM = [(-140, 754), (-131, 749), (-100, 733), (-66, 729), (-32, 727), (0, 722), (31, 727), (66, 728), (100, 733), (127, 748), (140, 752)]
CAPE_SLITS = [[(24, 520), (31.5, 790), (72, 790)], [(-33, 647), (-32, 790), (-88, 790)]]
#        row   half width, front, back: the hair as one mass, without the locks that leave it
SHELL = [[26.4, 0.5, 594, 597], [27.5, 10, 584, 607], [30.2, 20, 575, 617.5], [35.4, 32, 566, 628.5], [43.5, 43, 557, 640], [52.5, 50, 549.6, 649], [62, 53, 544.4, 658], [76, 55.2, 539, 662.6], [88, 55.4, 536.8, 664.6], [98, 54.4, 536.4, 663], [108, 52, 537, 659.6], [118, 49, 539, 656], [128, 45, 545, 651.4], [138, 36.5, 555, 646.4], [148, 32, 568, 642.6], [158, 28.6, 580, 640], [168, 26.5, 588, 639]]
if HAIR_CUT == "buzz":  # close to the skull all round, and round itself: its top is an arch, not a roof
    _arch = lambda r_: max(1 - max((90 - r_) / 63.0, 0) ** 2.25, 0) ** (1 / 2.25)
    SHELL = [[r_, max(49.4 * _arch(r_), 0.4), 600 - 52 * _arch(r_), 600 + 58.8 * _arch(r_)] for r_ in (27, 27.3, 28, 29.4, 31.5, 34.5, 38.5, 44, 51, 60, 70, 80, 90)]
    SHELL += [[100, 48.6, 548, 657.6], [110, 47, 548, 654.4], [120, 44.6, 549, 650], [130, 40, 552, 645.6], [138, 34.6, 560, 642], [148, 30, 572, 638], [158, 27, 583, 636], [168, 25, 590, 635]]

# ---------------------------------------------------------------- the body and its bones

base = Base(os.environ.get("ELIAN_BASE") or ".cache/assets-src/vrm/x/base_male/Base_Male.vrm")
HEAD = 1.019 * TALL / 1.96
CHIN = 166.4
CHIN_WAS = 1.4975
posed = {
    "Bip_C_Hips": P(0, Y(443), Z(606)), "Bip_C_Spine": P(0, Y(388), Z(602)), "Bip_C_Chest": P(0, Y(343), Z(601)), "Bip_C_UpperChest": P(0, Y(290), Z(605)),
    "Bip_C_Neck": P(0, Y(186), Z(617)), "Bip_C_Head": P(0, Y(CHIN) + (base.was("Bip_C_Head")[1] - CHIN_WAS) * HEAD, Z(607.4)),
}
ELBOW, WRIST = (125, 350, 652), (159.5, 476, 636)
ANKLE = (62.8, 938, 629)
SPLAY = math.radians(21)
for s, x in (("L", 1), ("R", -1)):
    m = lambda o, r, z: XYZ(x * o, r, z)
    posed |= {f"Bip_{s}_{n}": m(*q) for n, q in dict(Shoulder=(14, 204, 618), UpperArm=(90, 217, 638), LowerArm=ELBOW, Hand=WRIST, UpperLeg=(43.5, 465, 609), LowerLeg=(52.4, 692, 617), Foot=ANKLE, ToeBase=(62.8, 982, 566)).items()}
if BASE:  # his bare feet are hers, larger and a little broader (written by seraphine.py --base)
    BARE_FOOT = np.load(os.path.join(os.path.dirname(os.path.abspath(__file__)), "foot.npz"))
    FOOT_BY = P(1.24, 1.12, 1.15)
    for s, x in (("L", 1), ("R", -1)):
        posed[f"Bip_{s}_ToeBase"] = posed[f"Bip_{s}_Foot"] + BARE_FOOT["toe"] * FOOT_BY * P(x, 1, 1)
rig = Rig(base, posed, 1.0 * TALL / 1.96, curl=0.16, head=HEAD, splay=SPLAY, thumb=-0.25)
model = Model(rig)
put, chart = model.put, model.chart
BONES = rig.BONES
# A grown man's head is smaller against his shoulders than the sheets have it: everything that hangs on the head shrinks toward its joint.
SMALL = 0.94
grow = lambda p: rig.POSED["Bip_C_Head"] + (p - rig.POSED["Bip_C_Head"]) * SMALL
rig.BEND["Bip_C_Head"] = np.eye(3) / SMALL
for _s in "LR":
    rig.TPOSE[f"Adj_{_s}_FaceEye"], rig.BEND[f"Adj_{_s}_FaceEye"] = grow(rig.POSED[f"Adj_{_s}_FaceEye"]), np.eye(3) / SMALL
SHADE = dict(cloth=(0.77, 0.77, 0.76), skin=(0.95, 0.80, 0.77), hair=(0.82, 0.82, 0.84))


#        row   half width, front, back: his own trunk under it; row  middle, half width, front, back: a bare leg; along the arm: from the front, from the side
TRUNK_OWN = [[140, 24.4, 589, 639], [160, 24.4, 588, 638], [170, 25, 587, 639], [178, 28, 585, 642], [185, 39, 583, 646], [191, 59, 580, 652], [199, 82, 576, 657], [208, 90, 571, 660], [222, 88, 564, 663.5], [240, 83.5, 555.5, 665.5], [258, 79, 550, 664.5], [272, 75.5, 549, 661], [285, 73, 550, 656.5], [296, 71, 551.5, 652], [312, 66.5, 553.5, 646], [330, 61.5, 555, 641], [345, 58.5, 555.5, 638.5], [358, 58, 555.5, 638.5], [371, 59.4, 555, 640], [387, 61.5, 554.5, 643], [402, 64.5, 553, 646], [418, 68.5, 550.5, 650], [434, 72.5, 548.5, 653], [450, 75.5, 547.5, 654.5], [468, 78, 547, 654.5], [488, 80, 550, 651.5], [508, 81, 554, 646]]
LEGS_OWN = [[470, 42, 36, 547, 654], [488, 42.6, 36.6, 550, 651], [508, 43.6, 36.4, 554, 646], [548, 45.4, 34.4, 562, 643], [589, 47, 31.2, 569, 641], [629, 48.6, 27.8, 577, 639.5], [665, 50.2, 25, 584, 639], [700, 52.2, 23.6, 589.4, 640.4], [735, 54.6, 23.5, 594, 644.4], [770, 57, 23.2, 598.6, 647.8], [805, 59.2, 21.4, 603, 647.4], [840, 60.8, 18.6, 606.6, 644], [870, 61.8, 16, 608.8, 640.8], [895, 62.5, 14.4, 609.8, 639.2], [905, 62.8, 14, 609.8, 639]]
ARMS_OWN = [[0.0, 24.5, 28], [0.3, 23.5, 26.5], [0.6, 20.5, 23.5], [0.8, 18, 20.5], [1.0, 16.6, 18.4], [1.2, 17.4, 18.6], [1.45, 15.4, 16.4], [1.7, 12.4, 13.4], [1.9, 10.6, 12.2], [2.0, 10.8, 12.6]]


if BASE:  # a trained man: broad thighs and calves, arms with a clear upper and lower part
    TRUNK_OWN = [[r, w * float(np.interp(r, [190, 215, 260, 300, 340, 420, 450, 468, 488, 508], [1, 1.02, 1.045, 1.03, 1.0, 1.0, 1.01, 1.025, 1.043, 1.064])), f, b] for r, w, f, b in TRUNK_OWN]  # as wide as the thighs where they meet
    LEGS_OWN = [[470, 43, 38, 545, 657], [488, 44, 39.4, 547, 655], [508, 45.6, 40.6, 549.5, 651.5], [530, 47, 41, 553, 648.5], [548, 48, 40.2, 556, 647.5], [589, 49.4, 37, 562, 646.5], [629, 50, 33.6, 570, 644.5], [655, 50.6, 29, 578, 642], [675, 51.4, 26.6, 582.5, 642], [700, 53, 27.2, 587, 646.5], [735, 55.6, 30.4, 591, 655.5], [765, 57.4, 30.2, 595.4, 658.4], [800, 59.4, 26, 601.5, 653.5], [835, 60.8, 19.8, 605.5, 646.5], [865, 61.8, 16.2, 608, 641.4], [895, 62.5, 14.4, 609.8, 639.2], [905, 62.8, 14, 609.8, 639]]
    ARMS_OWN = [[0.0, 26, 29], [0.2, 26.5, 30], [0.38, 24, 28], [0.58, 24.4, 29], [0.75, 21.6, 25.4], [0.9, 18, 20.6], [1.0, 17.4, 18.8], [1.2, 20.2, 20.6], [1.4, 18, 18.4], [1.65, 13.6, 14.6], [1.9, 10.8, 12.4], [2.0, 10.8, 12.6]]


def body(own=False):
    """His body as his clothes shape it, or (`own`) as it is without them: the same points and triangles, so one fits into the other."""
    TRUNK, LEGS, SLEEVES = (TRUNK_OWN, LEGS_OWN, ARMS_OWN) if own else (globals()["TRUNK"], globals()["LEGS"], globals()["SLEEVES"])
    v, uv, w0, f = bare_body(rig, (0, 2))
    v, f, (uv, w0) = finer(v, f, [uv, w0])
    along = np.full(len(v), -1.0)
    for s, sg in (("L", -1), ("R", 1)):  # sleeves as wide as they are drawn, before the arms bend
        sh, el, wr = (base.was(f"Bip_{s}_{n}") for n in ("UpperArm", "LowerArm", "Hand"))
        t = np.where(v[:, 0] * sg < el[0] * sg, (v[:, 0] - sh[0]) / (el[0] - sh[0]), 1 + (v[:, 0] - el[0]) / (wr[0] - el[0]))
        mine = (v[:, 0] * sg > 0) & (w0[:, [i for i, n in enumerate(BONES) if n.startswith(f"Bip_{s}") and any(q in n for q in ARM)]].sum(1) > 0.02)
        along[mine] = t[mine]
        rows = np.linspace(0.2, 1.98, 38)
        c, r = [], []
        for q in rows:
            m = mine & (np.abs(t - q) < 0.05)
            c.append((v[m, 1:].min(0) + v[m, 1:].max(0)) / 2); r.append(np.ptp(v[m, 1:], axis=0) / 2)
        c, r = np.array(c), np.array(r)
        want = curve(SLEEVES, t) * S
        k = (smooth(t, 0.12, 0.42) * (1 - smooth(t, 1.9, 2.02)) * mine)[:, None]
        cc = np.stack([np.interp(t, rows, c[:, i]) for i in (0, 1)], 1)
        rr = np.stack([np.interp(t, rows, r[:, i]) for i in (0, 1)], 1)
        # A sleeve is a round: the muscles of the base body are not drawn through the cloth.
        d = (v[:, 1:] - cc) / rr
        d = d + (unit(d) - d) * (smooth(t, 0.3, 0.5) * (1 - smooth(t, 1.5, 1.8)))[:, None]
        v[:, 1:] += ((cc + ((v[:, 1:] - cc) / rr if own else d) * want) - v[:, 1:]) * k
    v = into_stance(rig, v, w0)
    arm = w0[:, [i for i, n in enumerate(BONES) if any(q in n for q in ARM)]].sum(1)
    r, trunk = row(v), arm < 0.35
    x, z = v[:, 0] / S, zed(v)
    ex, ez = extent(trunk, np.abs(x), r, 146, 508), extent(trunk, z, r, 146, 508)
    t, e_x, e_z = curve(TRUNK, r), at(ex, r), at(ez, r)
    tx = x * t[:, 0] / np.maximum(e_x[:, 1], 0.4)
    tz = t[:, 1] + (z - e_z[:, 0]) / np.maximum(e_z[:, 1] - e_z[:, 0], 0.4) * (t[:, 2] - t[:, 1])
    mid, deep = (t[:, 1] + t[:, 2]) / 2, (t[:, 2] - t[:, 1]) / 2
    a_ = np.arctan2(tx / np.maximum(t[:, 0], 0.4), -(tz - mid) / np.maximum(deep, 0.4))
    e_ = 2 / 2.5
    rx, rz = t[:, 0] * np.sign(np.sin(a_)) * np.abs(np.sin(a_)) ** e_, mid - deep * np.sign(np.cos(a_)) * np.abs(np.cos(a_)) ** e_
    round_ = (smooth(r, 300, 335) * (1 - smooth(r, 420, 455)) * (not own) + (1 - smooth(r, 172, 182))) * trunk
    tx, tz = tx + (rx - tx) * round_, tz + (rz - tz) * round_
    lx, lz = tx.copy(), tz.copy()
    for s in (-1, 1):
        m = trunk & (np.sign(x) == s) & (r > 470)
        mm = m & (r > 482)
        a, b = extent(mm, x * s, r, 484, 930), extent(mm, z, r, 484, 930)
        l, a, b = curve(LEGS, r[m]), at(a, r[m]), at(b, r[m])
        lx[m] = s * (l[:, 0] + ((x[m] * s - a[:, 0]) / (a[:, 1] - a[:, 0]) * 2 - 1) * l[:, 1])
        lz[m] = l[:, 2] + (z[m] - b[:, 0]) / (b[:, 1] - b[:, 0]) * (l[:, 3] - l[:, 2])
    l = curve(LEGS, np.maximum(r, 470))
    m_, d_, sg_ = (l[:, 2] + l[:, 3]) / 2, (l[:, 3] - l[:, 2]) / 2, np.sign(x)
    b_ = np.arctan2((lx * sg_ - l[:, 0]) / l[:, 1], -(lz - m_) / d_)
    ro_ = smooth(r, 512, 560) * (trunk & (r > 470)) * (0.9 if own else 1)
    qx, qz = sg_ * (l[:, 0] + l[:, 1] * np.sign(np.sin(b_)) * np.abs(np.sin(b_)) ** 0.92), m_ - d_ * np.sign(np.cos(b_)) * np.abs(np.cos(b_)) ** 0.92
    lx, lz = lx + (qx - lx) * ro_, lz + (qz - lz) * ro_
    leg = smooth(r, 490, 510)
    k = (1 - smooth(arm, 0.02, 0.5)) * smooth(r, 143, 152)
    v[:, 0] += ((tx + (lx - tx) * leg) - x) * S * k
    v[:, 2] += ((tz + (lz - tz) * leg) - z) * S * k
    # A jacket lies over collarbones and muscles: chest and shoulders are quiet surfaces.
    _k, i = np.unique(np.round(v * 2e4).astype(np.int64), axis=0, return_inverse=True)
    i = i.ravel()
    m = np.zeros((i.max() + 1, 3))
    m[i] = v
    e = np.unique(np.sort(i[np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])], 1), axis=0)
    r = row(m)
    am = np.zeros(len(m))
    am[i] = along
    soft = (0.6 * smooth(r, 150, 164) * (1 - smooth(r, 330, 380)) * (1 - smooth(am, 0.6, 1.0)))[:, None]
    deg = np.bincount(e.ravel(), minlength=len(m))[:, None]
    for step in range(4 if own else 24):  # smoothed without shrinking
        q = np.zeros_like(m)
        np.add.at(q, e[:, 0], m[e[:, 1]])
        np.add.at(q, e[:, 1], m[e[:, 0]])
        m = m + (q / np.maximum(deg, 1) - m) * soft * (1.0 if step % 2 == 0 else -1.04)
    if BASE:  # neck and shoulders are one clean line
        r = row(m)
        soft = (smooth(r, 156, 166) * (1 - smooth(r, 200, 218)) * (1 - smooth(np.abs(off(m)), 50, 72)))[:, None]
        for _ in range(26):
            q = np.zeros_like(m)
            np.add.at(q, e[:, 0], m[e[:, 1]])
            np.add.at(q, e[:, 1], m[e[:, 0]])
            m = m + (q / np.maximum(deg, 1) - m) * soft * 0.6
    v = m[i]
    if SEA:
        if BASE and own:
            n, r, a = calm(v, f, 12), row(v), np.abs(off(v))
            v0, k_ = v, smooth(arm, 0.2, 0.6)[:, None]
            lean, d = a - np.interp(r, [217, 350, 476], [90, 125, 159.5]), a - curve(LEGS_OWN, np.maximum(r, 470))[:, 0]
            v = swell(v0, n, np.where(r > 500, d, a), r, [
                (36, 240, 26, 20, 3.2, -1), (0, 246, 6, 26, -2.4, -1),  # chest
                (0, 335, 3.5, 50, -1.4, -1), (13, 330, 8, 46, 1.2, -1), (28, 335, 4.5, 46, -1.2, -1),  # belly
                (0, 300, 6, 90, -3.4, 1), (13, 362, 8, 44, 2.4, 1), (16, 222, 11, 24, 1.8, 1), (44, 234, 17, 18, 3.2, 1), (56, 284, 17, 32, 3.4, 1), (30, 300, 8, 30, -1.4, 1),  # back
                (14, 585, 12, 40, 2.2, -1), (-15, 632, 9, 20, 3.0, -1), (15, 636, 8, 20, 1.6, -1), (0, 676, 10, 10, 1.6, -1), (0, 600, 16, 40, 1.8, 1),  # thigh, knee
                (-10, 740, 9, 28, 2.4, 1), (10, 732, 9, 26, 2.0, 1)], S)
            # The base body has a pad round the navel, a centimetre proud: one plane from the belly to the hips.
            v = ease(v, f, smooth(r, 345, 365) * (1 - smooth(r, 446, 470)) * smooth(a, 40, 18) * smooth(zed(v), 596, 580) * (1 - k_[:, 0]), 24)
            v0 = np.where(k_ > 0, v0, v)
            v = v * (1 - k_) + k_ * swell(v0, n, lean, r, [(3, 238, 20, 22, 2.6, 0), (-5, 306, 11, 22, 2.8, -1), (6, 292, 11, 28, 2.8, 1), (9, 378, 9, 24, 1.8, 0)], S)
            # No step where the hips begin, none where the thigh leaves them.
            bend = smooth(r, 372, 392) * (1 - smooth(r, 418, 440)) + smooth(r, 512, 528) * (1 - smooth(r, 552, 572))
            v = ease(v, f, bend * (arm < 0.05), 16)
            v = ease(v, f, smooth(a, 56, 66) * (1 - smooth(a, 92, 102)) * smooth(r, 205, 222) * (1 - smooth(r, 268, 290)) * smooth(zed(v), 634, 644), 10)  # behind the armpit
        if BASE and own and not WEAR:
            v = hand.shaped("elian", v, f, uv)
        n = calm(v, f, 6 if own else 20)
        return dict(v=v, f=f, n=n, uv=uv, w0=w0, arm=arm, along=along)
    keep = (row(v[f]).min(1) < 877) & (row(v[f]).max(1) > 146)
    f = f[keep]
    n = calm(v, f, 20)
    c = along[f].mean(1)
    flesh = (c > 1.72) | (row(v[f]).mean(1) < 184) & (c < 0) & (np.abs(off(v[f])).mean(1) < np.where(row(v[f]).mean(1) < 171, 60, 27))
    full = Weights(rig, len(v))
    full.w[:, : w0.shape[1]] = w0
    ww = full.done()
    throat = flesh & (c < 0)
    put("skin", v, f[flesh & ~throat], uv, "bare", ww, "skin", n=n, extra=dict(arm=along), keep=2700)
    q = np.unique(f[throat])
    print("neck: off", np.abs(off(v[q])).max(), "row", row(v[q]).min(), row(v[q]).max(), "z", zed(v[q]).min(), zed(v[q]).max())
    a_ = np.arctan2(off(v), 613 - zed(v))
    chart("neck", 900, 420, throat_)
    put("neck", v, f[throat & (row(v[f]).min(1) > 169)], np.stack([np.clip(0.5 + a_ / math.tau * 0.99, 0, 1), np.clip((row(v) - 140) / 50, 0, 1)], 1), "neck", ww, "skin", n=unit(np.stack([v[:, 0] * 1.0, np.full(len(v), 0.016), v[:, 2] - Z(613)], 1)))
    # The clothes' charts are the plain views from before and behind: a straight trim stays straight however few triangles are left of the body.
    # Toward the sides they are rolled out a little, or a strap would smear there; the sleeves lie beside the legs.
    ahead, sleeve = n[f][..., 2].mean(1) < 0, c > 0.12
    r, o, z = row(v), off(v), zed(v)
    soft_ = lambda x: 6 * np.log1p(np.exp(np.clip(x / 6, -30, 30)))
    lean = np.abs(o) - np.interp(r, [217, 350, 476], [90, 125, 159.5])
    for part, on, side, drop, z0, z1 in (("", ~sleeve, 1.0, 0, 585, 628), ("arms", sleeve, np.tanh(lean / 4), 340, 634, 646)):
        for name, on2, deep in (("before", ahead, soft_(z - z0)), ("behind", ~ahead, soft_(z1 - z))):
            u = o + (np.sign(o) if drop else np.tanh(o / 14)) * (0.55 * side * deep + (66 if drop else 0))
            plain = np.stack([np.clip((u + 240) / 480, 0, 1), np.clip((r + drop - 140) / 765, 0, 1)], 1)
            put(name + part, v, f[~flesh & on & on2], plain, name, ww, "cloth", n=n, extra=dict(arm=along))
    return v, w0, arm, dict(f=f, n=n, uv=uv, along=along)


_pen = pen


def seaside():
    """An open shirt over his own skin, shorts, canvas shoes: cut out of the shape his clothes have, laid over the shape he has."""
    own, worn = body(True), body()
    f, along, arm, w0, uv = own["f"], own["along"], own["arm"], own["w0"], own["uv"]
    full = Weights(rig, len(along))
    full.w[:, : w0.shape[1]] = w0
    ww = full.done()

    # ---- skin
    v, n = own["v"], own["n"]
    r, o, z = row(v), off(v), zed(v)

    def bare(q):
        r, o, z, t, nz = row(q.p), off(q.p), zed(q.p), q.arm, q.n[:, 2]
        a, fr = np.abs(o), 1 - smooth(nz, -0.1, 0.2)
        body_ = fr * (t < 0.2)
        low = lambda c, k: mixed(c, SKIN_LOW, k * (0.5 if BASE else 1))  # the base: a trained body told quietly, not drawn on
        pen = (lambda pts, x, y, w, soft: _pen(pts, x, y, w + 1.4, soft + 2.2)) if BASE else _pen
        c = np.repeat(SKIN[None], len(r), 0)
        c = low(c, 0.42 * smooth(q.n[:, 1], 0.0, -0.55) * (t > 0))  # the arm's underside
        bare_ = c
        # Chest and belly as a few clean shapes, quiet ones.
        c = low(c, 0.7 * body_ * pen([(18, 197), (40, 192), (66, 196)], a, r, 1.0, 0.5))  # collarbones
        c = low(c, 0.62 * body_ * smooth(inside(rounded([(3, 272), (22, 279), (44, 273), (60, 256), (66, 240), (64, 262), (47, 281), (22, 285), (3, 279)], True), a, r), -3.2 if BASE else -0.4, 2.4 if BASE else 0.4))  # under the chest
        c = low(c, 0.6 * body_ * pen([(0, 222), (0.4, 246), (0, 272)], o, r, 0.7, 0.5))
        c = low(c, 0.55 * body_ * pen([(0, 284), (0.4, 330), (0, 372)], o, r, 0.8, 0.5))
        for l in ([(3, 303), (14, 306), (25, 301)], [(3, 326), (14, 329), (24, 325)], [(3, 350), (13, 352), (22, 349)]):
            c = low(c, 0.45 * body_ * pen(l, a, r, 0.6, 0.5))
        c = low(c, 0.5 * body_ * pen([(30, 290), (29, 330), (24, 372), (14, 398)], a, r, 1.2, 0.6))
        if BASE:  # nothing drawn: every muscle a rounded form in a light from above
            # The chest: two broad plates whose lower edge climbs to the armpit.
            dark_, lit2 = relief(a, r + 0.011 * np.maximum(a - 14, 0) ** 2 + 0.02 * np.maximum(10 - a, 0) ** 2, [(36, 248, 33, 33, 1.0, 3.2)], 0.12)
            dark, lit_ = relief(a, r, [
                (15, 303, 14, 11, 0.5, 2.6), (14.5, 327, 13.5, 11, 0.48, 2.6), (13, 351, 12.5, 11, 0.4, 2.6), (9, 388, 13, 26, 0.3, 2.4),  # the belly
                (43, 318, 13, 40, 0.3, 2.4), (62, 268, 12, 22, 0.3, 2.2)])  # its sides, the ribs' muscle
            c = mixed(bare_, SKIN_LOW, np.clip(1.15 * dark + 1.5 * dark_, 0, 0.95) * body_)
            c = mixed(c, SKIN_LOW * [0.95, 0.88, 0.87], 0.42 * np.clip(dark - 0.25, 0, 1) * body_)  # deepest where two forms meet
            c = mixed(c, np.array([255.0, 246, 238]), 0.7 * np.maximum(lit_, lit2) * body_)
            c = low(c, 0.7 * body_ * pen([(18, 197), (40, 192), (66, 196)], a, r, 1.0, 0.5))
        c = low(c, 0.6 * body_ * smooth(a - np.interp(r, [285, 312, 345, 372, 400], [74, 58, 46, 48, 54] if BASE else [58, 52, 45, 47, 53]), -7 if BASE else -0.5, 9 if BASE else 0.5) * smooth(r, 280, 300) * ((1 - smooth(r, 385, 440)) if BASE else 1))  # the flank turns away
        c = mixed(c, SKIN_LOW * 0.72, 0.9 * body_ * pen([(-0.3, 374), (0.3, 378), (0, 382)], o, r, 1.0, 0.4))  # navel
        back = smooth(nz, 0.1, 0.3) * (t < 0.2)
        c = low(c, 0.55 * back * pen([(0, 210), (0.6, 300), (0, 392)], o, r, 1.1, 0.6))
        # Shoulder, upper arm, elbow.
        lean = a - np.interp(r, [217, 350, 476], [90, 125, 159.5])
        c = low(c, 0.5 * (not BASE) * (t > 0.2) * pen([(-14, 280), (0, 292), (14, 284)], lean, r, 0.9, 0.5) * smooth(np.abs(nz), 0.2, 0.4))
        c = low(c, 0.4 * np.exp(-(((t - 0.99) / 0.05) ** 2)) * smooth(nz, 0, 0.6))
        c = low(c, 0.5 * (1 - smooth(np.abs(t - 1.35), 0.24, 0.3)) * smooth(lean, 7, 7.8) * (nz < 0.4) * (not BASE))
        # Knee and shin.
        d = a - np.interp(r, [640, 690, 760], [49, 51.6, 56.5])
        c = low(c, 0.5 * fr * pen([(-13, 672), (0, 665), (12, 672)], d, r, 0.9, 0.5) * (r > 600))
        c = low(c, 0.6 * fr * pen([(-11, 698), (0, 707), (11, 699)], d, r, 1.2, 0.5) * (r > 600))
        c = low(c, 0.5 * fr * smooth(d - 9, -0.4, 0.4) * smooth(r, 716, 740) * (1 - smooth(r, 820, 850)) * (not BASE))
        c = low(c, 0.45 * smooth(nz, 0.3, 0.8) * np.exp(-(((r - 690) / 8) ** 2)))
        if BASE:
            up, leg = t > 0.05, (r > 500) & (t < 0)
            rear = smooth(nz, 0.0, 0.3)
            d = a - np.interp(r, *np.array(LEGS_OWN)[:, :2].T)
            say = lambda c, x, k, *shapes: forms(c, x, r, shapes, SKIN_LOW, 0.42 * k, 5.5)  # soft: they are roundings, not marks
            # The arm: biceps before, the triceps' horseshoe behind, the forearm's long muscle.
            dark, lit_ = relief(lean, r, [(1, 246, 21, 32, 0.6, 2.4), (-3, 306, 13, 34, 0.5, 2.4), (7, 372, 9, 34, 0.4, 2.2), (-6, 380, 8, 38, 0.3, 2.2)], 0.6)  # shoulder, biceps, forearm
            c = mixed(c, SKIN_LOW, np.clip(0.55 * dark, 0, 0.7) * up * fr)
            c = mixed(c, np.array([255.0, 246, 238]), 0.45 * lit_ * up * fr)
            dark, _l = relief(a, r, [(33, 462, 33, 42, 0.9, 2.6)], 0.35)  # the seat, two rounds
            c = mixed(c, SKIN_LOW, np.clip(0.8 * dark, 0, 0.8) * rear * (t < 0.1) * smooth(r, 405, 440))
            c = mixed(c, SKIN_LOW * [0.95, 0.88, 0.87], 0.5 * rear * (t < 0.1) * _pen([(x_, 503 - 0.0105 * (x_ - 24) ** 2) for x_ in range(6, 66, 4)], a, r, 2.0, 1.8))  # the fold under it, kept
            c = say(c, lean, 0.8 * up * rear, [(-13, 284), (-11, 312), (-1, 330), (10, 312), (13, 280), (7, 304), (0, 315), (-6, 304)], [(2, 358), (0, 392), (2, 434), (-3, 392)])
            # The thigh: its middle muscle, the drop within above the knee, the outer one; the calf's edge.
            c = say(c, d, 0.7 * leg * fr, [(-6, 566), (-9, 606), (-4, 650), (-5, 606)], [(44, 540), (20, 556), (20, 606), (11, 660), (22, 648), (32, 622), (44, 590)], [(-30, 616), (-24, 642), (-10, 663), (-15, 645), (-20, 626)],
                    [(-28, 716), (-20, 750), (-11, 820), (-16, 752), (-21, 716)], [(26, 686), (16, 716), (15, 750), (13, 795), (5, 868), (20, 850), (32, 800), (42, 730)])
            # Behind: the thigh's two halves, the shade under the calf's two heads.
            c = say(c, d, 0.65 * leg * rear, [(1, 566), (2.4, 620), (0, 668), (-2.4, 620)], [(0, 706), (1.8, 742), (0, 776), (-1.8, 742)], [(-28, 758), (-12, 790), (0, 776), (11, 785), (28, 748), (18, 806), (0, 832), (-18, 814)])
            # The back: its furrow, shoulder blades, the edge of the broad muscle.
            c = say(c, o, 0.65 * back, [(-1, 214), (1, 214), (3.4, 300), (1, 396), (-1, 396), (-3.4, 300)])
            c = say(c, a, 0.6 * back,
                    [(17, 256), (10, 280), (2.5, 312), (5, 280), (11, 258)],  # the trapezius ends in a point
                    [(25, 214), (28, 236), (42, 252), (72, 247), (50, 267), (28, 256), (21, 236)],  # round the shoulder blade
                    [(74, 262), (64, 296), (44, 334), (19, 384), (47, 352), (66, 332), (90, 300)])  # the lat's edge, down to the spine
            return c
        c = low(c, 0.6 * smooth(r, 616, 612) * smooth(r, 480, 500))  # the shorts' shade
        # A cord round his neck, a band round his left wrist.
        cord = to_line([(23, 186), (20, 206), (13, 228), (2.5, 247)], a, r)
        c = mixed(c, STRAP_LOW, (1 - smooth(cord, 0.55, 0.95)) * body_ * (r < 249))
        band = np.abs(t - 1.8) * 130
        for at_, k in ((-2.4, STRAP), (2.4, SHIRT)):
            c = mixed(c, INK, (1 - smooth(np.abs((t - 1.8) * 130 - at_), 2.2, 2.6)) * (o > 0) * 0.8)
            c = mixed(c, k, (1 - smooth(np.abs((t - 1.8) * 130 - at_), 1.6, 2.0)) * (o > 0))
        return c

    keep = (row(v[f]).max(1) < (917 if BASE else 1e9)) & (row(v[f]).min(1) < 925) & (row(v[f]).max(1) > 146)
    throat = (r[f].mean(1) < 184) & (along[f].mean(1) < 0) & (np.abs(o)[f].mean(1) < np.where(r[f].mean(1) < 171, 60, 27))
    hidden = (r[f].min(1) > 424) & (r[f].max(1) < 590) & (arm[f].max(1) < 0.1)
    if BASE:
        hidden = (r[f].min(1) > 424) & (r[f].max(1) < 545) & (arm[f].max(1) < 0.1)
    # In the armpit there is no room for two layers: only the shirt is there.
    hidden |= (not BASE) & (r[f].min(1) > 206) & (r[f].max(1) < 306) & (np.abs(o)[f].min(1) > 64) & (along[f].max(1) < 0.36)
    if WEAR:
        import outfits

        hidden = outfits.hidden("his " + WEAR, r, along)[f].all(1)
        keep &= row(v[f]).max(1) < 560
    if BASE and not WEAR:
        bare = hand.painted("elian", bare)
    model.forms = lambda q: bare(q) / SKIN
    chart("body", *([1100 if WEAR else 1500] * 2), bare)
    put("bare", v, f[keep & ~throat & ~hidden], uv, "body", ww, "skin", n=n, extra=dict(arm=along), keep=False)
    a_ = np.arctan2(o, 613 - z)
    chart("neck", 900, 420, throat_)
    if BASE:  # the neck is seen all round: triangles across its nape get points of their own, or they smear over the throat's paint
        fn = f[throat & (r[f].min(1) > 161)]
        wide = np.ptp(a_[fn], axis=1) > math.pi
        far = np.unique(fn[wide][a_[fn[wide]] < 0])
        again = np.arange(len(v))
        again[far] = len(v) + np.arange(len(far))
        fn = np.concatenate([fn[~wide], np.where(a_[fn[wide]] < 0, again[fn[wide]], fn[wide])])
        ix = np.concatenate([np.arange(len(v)), far])
        turn_ = np.concatenate([a_, a_[far] + math.tau])
        nw = Weights(rig, len(ix))
        nw.w[:, : w0.shape[1]] = w0[ix]
        put("neck", v[ix], fn, np.stack([np.clip(0.5 + turn_ / math.tau * 0.88, 0, 1), np.clip((r[ix] - 140) / 50, 0, 1)], 1), "neck", nw.done(), "skin", n=unit(np.stack([v[ix, 0], np.full(len(ix), 0.016), v[ix, 2] - Z(613)], 1)))
    else:
        put("neck", v, f[throat & (r[f].min(1) > 174)], np.stack([np.clip(0.5 + a_ / math.tau * 0.99, 0, 1), np.clip((r - 140) / 50, 0, 1)], 1), "neck", ww, "skin", n=unit(np.stack([v[:, 0], np.full(len(v), 0.016), v[:, 2] - Z(613)], 1)))

    if WEAR:  # cloth lies on the shape his jacket and trousers have, not on every muscle
        outfits.wear(WEAR, sys.modules[__name__], worn["v"], w0, arm, worn, own)
        return own["v"], w0, arm
    if BASE:
        trunks(own, w0)
        hand.clothes("elian", sys.modules[__name__], own["v"], w0)
        return own["v"], w0, arm

    # ---- the shirt: it hangs from chest and shoulders, wider than he is
    v, n = worn["v"].copy(), worn["n"]
    r, o, z = row(v), off(v), zed(v)
    on_trunk = (1 - smooth(arm, 0.02, 0.4))
    mid = np.interp(r, [190, 260, 340, 450], [617, 607, 599, 600])
    ang = np.arctan2(o, -(z - mid))
    half = np.interp(r, [186, 222, 258, 300, 345, 400, 452], [0, 90, 86.5, 85, 84, 86.5, 92])
    ahead, behind_ = np.interp(r, [186, 240, 300, 345, 400, 452], [999, 551, 543.5, 540, 537, 533]), np.interp(r, [186, 240, 300, 345, 400, 452], [0, 671.5, 666, 662, 664, 668])
    dz = np.where(np.cos(ang) > 0, mid - ahead, behind_ - mid)
    e = 0.82
    hx, hz = half * np.sign(np.sin(ang)) * np.abs(np.sin(ang)) ** e, mid - dz * np.sign(np.cos(ang)) * np.abs(np.cos(ang)) ** e
    k = smooth(r, 236, 300) * on_trunk
    fold = 1.6 * np.sin(ang * 7 + 0.6) * smooth(r, 300, 440) * on_trunk
    v[:, 0] += (X(hx + fold * np.sin(ang)) - v[:, 0]) * k
    v[:, 2] += (Z(hz - fold * np.cos(ang)) - v[:, 2]) * k
    v = v + n * (0.0035 * (1 - k))[:, None]
    # A sleeve stands off the arm more the further down it goes.
    v = v + n * (0.006 * smooth(along, 0.25, 0.66))[:, None]
    r, o, z = row(v), off(v), zed(v)
    n = calm(v, f, 14)
    # The sleeve ends square to the arm as it hangs, not where the base body's rows run.
    sh_, el_ = XYZ(90, 217, 638), XYZ(*ELBOW)
    flat = np.stack([-np.abs(v[:, 0]), v[:, 1], v[:, 2]], 1)
    along = along + ((flat - sh_) @ (el_ - sh_) / ((el_ - sh_) @ (el_ - sh_)) - along) * smooth(along, 0.3, 0.45) * (along < 0.95)
    gap = np.interp(r, [186, 200, 225, 262, 300, 345, 400, 452], [24, 27, 27, 24.5, 24, 26, 32, 43])
    front = smooth(z, 606, 598)
    end = 446 + 5 * np.cos(ang * 2)
    g = np.minimum(np.where(front > 0.5, (np.abs(o) - gap), 40), (end - r))
    g = np.minimum(g, r - np.interp(np.abs(o), [0, 26, 34, 60, 96], [190, 190, 187, 187, 196]))
    g = np.where(along > 0.05, np.minimum((0.62 - along) * 150, 40), g)
    ext = np.concatenate([n, np.clip(g, -30, 40)[:, None], along[:, None], w0, ang[:, None]], 1)
    on = f[(r[f].max(1) < 470) & (along[f].max(1) < 0.9)]
    sv, sw, sf = cut_along(v, ext, on, g)
    sn, sg_, sa, sw0, sang = unit(sw[:, :3]), sw[:, 3], sw[:, 4], sw[:, 5:-1], sw[:, -1]
    m_ = Weights(rig, len(sv))
    m_.w[:, : sw0.shape[1]] = sw0
    # Its lower half swings on six chains.
    r_, trunk_ = row(sv), (sa < 0.05)
    free = smooth(r_, 318, 392) * trunk_
    base_w = m_.w.copy()
    cols = [math.radians(a) for a in (28, 90, 152, 208, 270, 332)]
    HX = lambda a, r0: (np.interp(r0, [345, 400, 452], [84, 86.5, 92]) * math.sin(a), 600 - (63 if math.cos(a) > 0 else 65) * math.cos(a))
    hang = Weights(rig, len(sv))
    for i, a in enumerate(cols):
        names = rig.chain(f"CoatShirt{i}_", [XYZ(HX(a, r0)[0], r0, HX(a, r0)[1]) for r0 in (318, 362, 406, 446)], "Bip_C_Spine")
        d_ = np.abs((sang - a + math.pi) % math.tau - math.pi) / math.radians(60)
        rig.column(names, "Bip_C_Spine", np.interp(r_, [310, 340, 384, 426], [0, 1, 2, 3]), hang, np.clip(1 - d_, 0, 1) * (free > 0) + 1e-9)
    hw = hang.w / np.maximum(hang.w.sum(1, keepdims=True), 1e-9)
    if hw.shape[1] > base_w.shape[1]:
        base_w = np.concatenate([base_w, np.zeros((len(sv), hw.shape[1] - base_w.shape[1]))], 1)
    hang.w = base_w / np.maximum(base_w.sum(1, keepdims=True), 1e-9) * (1 - free)[:, None] + hw * free[:, None]
    shirt_w = hang.done()

    def linen(q):
        r, o, t, nz = row(q.p), off(q.p), q.arm, q.n[:, 2]
        a, x = np.abs(o), np.arctan2(o, 600 - zed(q.p)) * 60  # from the place itself: a corner's angle, averaged across a triangle, makes zigzags
        c = np.repeat(SHIRT[None], len(r), 0) * lit(q, 0.12)[:, None]
        body_ = t < 0.05
        # Folds that fall from the chest and climb from the hem.
        c = cut_folds(c, np.abs(x), r, [[(34, 236), (52, 250), (58, 300), (55, 380), (50, 310)], [(86, 452), (106, 452), (100, 390), (92, 320), (88, 390)], [(140, 452), (164, 452), (157, 380), (147, 300), (143, 380)], [(120, 240), (138, 248), (132, 300), (127, 350), (124, 290)]], mixed(SHIRT, SHIRT_LOW, 0.62), 0.85 * body_)
        lean = a - np.interp(r, [217, 350, 476], [90, 125, 159.5])
        c = cut_folds(c, lean, r, [[(-26, 268), (-8, 280), (6, 304), (-6, 300), (-22, 288)], [(26, 262), (16, 276), (12, 300), (22, 288)]], mixed(SHIRT, SHIRT_LOW, 0.62), 0.85 * (t > 0.05))
        # The sea along the hem: two rows of waves with a crest of foam.
        for base_, high, tone, k in ((422, 8, SHIRT_LOW, 1.0), (434, 7, mixed(SHIRT_LOW, FOAM, 0.16), 1.0)):
            u = x / 26.93 + base_ * 0.31  # fourteen waves round him
            s_ = u - np.floor(u)
            crest = base_ - high * (0.5 - 0.5 * np.cos(math.tau * s_ ** 1.7))
            w_ = smooth(r - crest, -0.3, 0.3) * body_
            c = mixed(c, tone, w_ * k)
            c = mixed(c, FOAM, (1 - smooth(np.abs(r - crest - 0.9), 0.9, 1.3)) * body_)
        # Seams, borders.
        c = mixed(c, INK, 0.55 * line(a - np.interp(r, [196, 226, 246, 268, 292], [97, 93, 90.5, 85.5, 78.5]), 0.4) * (r > 200) * (r < 280) * (np.abs(nz) > 0.15) * (t < 0.12))
        cuff = np.where(t > 0.05, (0.62 - t) * 150, 40)
        c = mixed(c, FOAM, (1 - smooth(np.abs(cuff - 6.5), 0.9, 1.2)))
        edge = np.where(body_ & (r < 440), q.g, 40)
        c = mixed(c, mixed(SHIRT, SHIRT_LOW, 0.5), (1 - smooth(np.abs(edge - 7.5), 0.3, 0.6)) * 0.9)
        for r0 in (252, 296, 340, 384):  # buttons on his left, holes on his right
            c = mixed(c, SHIRT_LOW, (1 - smooth(np.hypot(edge - 3.8, r - r0), 2.0, 2.4)) * (o > 0))
            c = mixed(c, FOAM, (1 - smooth(np.hypot(edge - 3.8, r - r0), 1.4, 1.8)) * (o > 0))
        return mixed(c, INK, (1 - smooth(q.g, 0.2, 0.8)) * 0.85)

    # Charts: the plain views from before and behind, sleeves beside them.
    r_, o_, z_ = row(sv), off(sv), zed(sv)
    lean = np.abs(o_) - np.interp(r_, [217, 350, 476], [90, 125, 159.5])
    fa = np.where(np.abs(sang[sf]).max(1) - np.abs(sang[sf]).min(1) < 9, 0, 0)
    ahead_ = sn[sf][..., 2].mean(1) < 0
    sleeve = sa[sf].mean(1) > 0.05
    for part, sel, side in (("", ~sleeve, 0), ("arms", sleeve, 1)):
        for name, sel2, deep in (("shirtfront", ahead_, z_ - 590), ("shirtback", ~ahead_, 636 - z_)):
            roll = np.maximum(deep, 0) * (0.5 if not side else 0) + (0 if not side else 6 * np.log1p(np.exp(np.clip((z_ - 634 if name == "shirtfront" else 646 - z_) / 6, -30, 30))) * 0.55 * np.tanh(lean / 4) + 78)
            chart(name + part, 1150 if not side else 760, 1020 if not side else 560, linen) if name + part not in model.charts else None
            u_ = o_ + np.sign(o_) * roll
            uv_ = np.stack([np.clip((u_ + (150 if not side else 260)) / (300 if not side else 520), 0, 1), np.clip((r_ - 180) / (280 if not side else 150), 0, 1)], 1)
            put(name + part, sv, sf[sel & sel2], uv_, name + part, shirt_w, "cloth", n=sn, extra=dict(arm=sa, ang=sang, g=np.minimum(sg_, 40)), keep=False)
    chart("shirtin", 64, 64, lambda q: np.repeat(mixed(SHIRT, SHIRT_LOW, 0.55)[None], len(q.uv), 0))
    put("shirtin", sv - sn * (0.0003 + 0.0016 * smooth(sg_, 0, 4))[:, None], sf[:, ::-1], np.stack([np.clip((o_ + 200) / 400, 0, 1), np.clip((r_ - 180) / 280, 0, 1)], 1), "shirtin", shirt_w, "liner", n=-sn)

    # ---- the shorts
    v, n = worn["v"].copy(), worn["n"]
    r, o, z = row(v), off(v), zed(v)
    l_ = np.interp(r, *np.array(LEGS)[:, :2].T)
    flare = smooth(r, 500, 612)
    out_ = unit(np.stack([o - np.sign(o) * l_, np.zeros_like(o), z - np.interp(r, np.array(LEGS)[:, 0], np.array(LEGS)[:, 3:].mean(1))], 1))
    v = v + n * 0.002 + np.stack([-out_[:, 0], 0 * o, out_[:, 2]], 1) * (flare * 5.5 * S)[:, None]
    r, o, z = row(v), off(v), zed(v)
    g = np.minimum(r - (402 - 5 * smooth(z, 600, 650)), 612 + 4 * np.cos((np.abs(o) - 48) / 14) - r)
    ext = np.concatenate([calm(v, f, 10), np.clip(g, -30, 60)[:, None], w0], 1)
    on = f[(r[f].min(1) > 390) & (r[f].max(1) < 630) & (arm[f].max(1) < 0.2)]
    hv, hw_, hf = cut_along(v, ext, on, g)
    hn, hg = unit(hw_[:, :3]), hw_[:, 3]

    def swim(q):
        r, o, z, nz = row(q.p), off(q.p), zed(q.p), q.n[:, 2]
        a, fr = np.abs(o), 1 - smooth(nz, -0.05, 0.2)
        d = a - np.interp(r, *np.array(LEGS)[:, :2].T)
        c = np.repeat(SHORTS[None], len(r), 0) * lit(q, 0.12)[:, None]
        c = cut_folds(c, a, r, [[(3, 500), (22, 506), (44, 526), (24, 516), (6, 512)], [(5, 508), (18, 530), (30, 566), (16, 545)], [(62, 470), (76, 500), (74, 560), (68, 520)], [(40, 616), (54, 616), (50, 580), (44, 545), (42, 580)]], SHORTS_LOW, 0.85 * fr)
        c = cut_folds(c, a, r, [[(3, 490), (28, 506), (62, 500), (30, 516), (6, 506)], [(34, 616), (50, 616), (45, 570), (40, 540), (36, 580)]], SHORTS_LOW, 0.85 * (1 - fr))
        side = np.arctan2(np.abs(nz), np.abs(q.n[:, 0]))
        stripe = np.abs(z - np.interp(r, [402, 500, 612], [600, 602, 606])) * (np.abs(q.n[:, 0]) > 0.45) + 60 * (np.abs(q.n[:, 0]) <= 0.45)
        c = mixed(c, FOAM, 1 - smooth(np.abs(stripe - 3.6), 1.1, 1.5))
        c = mixed(c, FOAM, 1 - smooth(np.abs(q.g - np.where(r > 500, 7, 99)), 0.9, 1.2))
        c = mixed(c, SHORTS_LOW, 0.8 * smooth(13 - q.g, -0.3, 0.3) * (r < 440))  # the waistband
        c = mixed(c, INK, 0.7 * (1 - smooth(np.abs(q.g - 13), 0.3, 0.6)) * (r < 440))
        c = mixed(c, INK, line(o, 0.4) * (r > 416) * (r < 512) * 0.8)
        for sg in (1, -1):  # a cord tied in front
            for l in ([(sg * 1, 409), (sg * 9, 402.5), (sg * 12, 410), (sg * 2, 411)], [(sg * 1, 411), (sg * 4, 424), (sg * 6, 440)]):
                k = to_line(l, o, r)
                c = mixed(c, INK, (1 - smooth(k, 1.5, 1.9)) * fr * 0.7)
                c = mixed(c, CORD, (1 - smooth(k, 0.9, 1.25)) * fr)
        return mixed(c, INK, (1 - smooth(q.g, 0.2, 0.8)) * 0.85)

    hm = Weights(rig, len(hv))
    hm.w[:, : w0.shape[1]] = hw_[:, 4:]
    hm = hm.done()
    r_, o_, z_ = row(hv), off(hv), zed(hv)
    for name, sel, deep in (("shortsfront", hn[hf][..., 2].mean(1) < 0, z_ - 590), ("shortsback", hn[hf][..., 2].mean(1) >= 0, 622 - z_)):
        chart(name, 900, 840, swim)
        put(name, hv, hf[sel], np.stack([np.clip((o_ + np.sign(o_) * 0.5 * np.maximum(deep, 0) * smooth(np.abs(o_), 30, 60) + 125) / 250, 0, 1), np.clip((r_ - 392) / 233, 0, 1)], 1), name, hm, "cloth", n=hn, extra=dict(g=hg))
    chart("shortsin", 32, 32, lambda q: np.repeat(SHORTS_LOW[None] * 0.8, len(q.uv), 0))
    low = hf[r_[hf].min(1) > 560]
    put("shortsin", hv - hn * (0.0004 + 0.002 * smooth(hg, 0, 5))[:, None], low[:, ::-1], np.stack([np.clip((o_ + 125) / 250, 0, 1), np.clip((r_ - 392) / 233, 0, 1)], 1), "shortsin", hm, "liner", n=-hn)
    return own["v"], w0, arm


def trunks(own, w0):
    """What a hero wears before anything is chosen: plain fitted shorts to the middle of the thigh, dark, with a broad pale band."""
    CLOTH, CLOTH_LOW, BAND, BAND_LOW, SEAM = RGB(0x3B4760, 0x2A3449, 0xE4E8F0, 0xBCC4D4, 0x1A2130)
    v, f, arm = own["v"], own["f"], own["arm"]
    r, a, z = row(v), np.abs(off(v)), zed(v)
    back = smooth(z, 600, 612)
    # Plain cloth spans from thigh to thigh: it does not follow what lies between them.
    rows = np.arange(452, 530, 6.0)
    edge = np.array([z[(np.abs(r - q) < 9) & (a > 22) & (a < 42) & (back < 0.6) & (arm < 0.1)].min() for q in rows])
    k = smooth(r, 440, 458) * smooth(a, 30, 22) * (1 - smooth(back, 0.4, 0.6)) * (1 - smooth(r, 520, 545))
    n = calm(v, f, 10)
    n = unit(n + (unit(np.stack([v[:, 0] * 3.0, np.full(len(v), -0.1), np.full(len(v), -1.0)], 1)) - n) * k[:, None])
    v = v - P(0, 0, 1) * ((z - np.interp(r, rows, edge)) * k * S)[:, None] + own["n"] * (0 if DOLL else 0.0036)
    v = ease(v, f, smooth(r, 456, 474) * smooth(a, 32, 20) * (1 - smooth(r, 524, 545)) * (1 - 0.6 * back), 14)
    g = np.minimum(np.minimum(r - (406 - 3 * back), 566 + 3 * np.cos((a - 48) / 14) - r), (0.3 - own["along"]) * 400)
    v, w, f = cut_along(v, np.concatenate([n, np.clip(g, -30, 60)[:, None], w0], 1), f, g)

    def cloth(q):
        r, o, nz = row(q.p), off(q.p), q.n[:, 2]
        a, fr = np.abs(o), 1 - smooth(nz, -0.05, 0.2)
        c = np.repeat(CLOTH[None], len(r), 0) * lit(q, 0.1)[:, None]
        c = cut_folds(c, a, r, [[(4, 508), (20, 512), (40, 528), (22, 520), (6, 516)], [(66, 474), (78, 500), (77, 540), (71, 510)]], CLOTH_LOW, 0.8 * fr)
        c = cut_folds(c, a, r, [[(4, 494), (28, 508), (60, 503), (32, 517), (6, 508)]], CLOTH_LOW, 0.8 * (1 - fr))
        c = mixed(c, SEAM, 0.8 * line(a - np.interp(r, [420, 470, 520], [26, 22, 6]), 0.35) * fr * (r > 420) * (r < 512))
        c = mixed(c, SEAM, 0.7 * line(np.abs(nz), 0.03, 0.03) * (a > 50))
        c = mixed(c, SEAM, 0.6 * line(q.g - 5, 0.35) * (r > 500))
        band = 14 - q.g
        c = np.where(((r < 440) & (band > 0))[:, None], mixed(BAND, BAND_LOW, 0.8 * line(band - 3.5, 0.8) + 0.5 * smooth(np.abs(q.n[:, 0]), 0.75, 0.85)), c)
        return mixed(c, SEAM, 0.8 * line(band, 0.4) * (r < 440))

    ww = Weights(rig, len(v))
    ww.w[:, : w0.shape[1]] = w[:, 4:]
    ww = ww.done()
    n, g, r, o, z = unit(w[:, :3]), w[:, 3], row(v), off(v), zed(v)
    ahead = n[f][..., 2].mean(1) < 0
    for name, sel, deep in (("trunksfront", ahead, z - 590), ("trunksback", ~ahead, 622 - z)):
        chart(name, 900, 700, cloth)
        inked = (r[f].mean(1) < 462) | (np.abs(o)[f].mean(1) > 22) | (r[f].mean(1) > 535)  # no ink where the cloth folds in
        for part, on, mat in ((name, inked, "cloth"), (name + "in", ~inked, "liner")):
            put(part, v, f[sel & on], np.stack([np.clip((o + np.sign(o) * 0.5 * np.maximum(deep, 0) * smooth(np.abs(o), 30, 60) + 125) / 250, 0, 1), np.clip((r - 400) / 175, 0, 1)], 1), name, ww, mat, n=n, extra=dict(g=g))


def feet(bv):
    """His bare feet, out of hers: set on his ankles, turned out with them, and led over into his own shins."""
    def skin(q):
        o, r, z = q.px.T
        c = np.repeat(SKIN[None], len(r), 0)
        c = mixed(c, SKIN_LOW, 0.12 * smooth(z, 578, 562) * (r > 925))
        c = mixed(c, SKIN_LOW, 0.4 * smooth(z, 650, 662) * (r > 930))
        c = mixed(c, SKIN_LOW, 0.5 * np.exp(-((np.hypot((z - 632) / 7, (r - 926) / 8) - 1) ** 2) / 0.12) * smooth(r, 924, 932) * smooth(np.abs(q.n[:, 0]), 0.6, 0.9))
        for l in ([(30, 948), (33, 930), (36, 915)], [(44, 952), (42, 935), (40, 918)]):  # the instep's tendons
            c = mixed(c, SKIN_LOW, 0.3 * pen(l, np.abs(o), r, 0.7, 0.5) * (z < 610))
        return mixed(c, SKIN_LOW, 0.5 * smooth(q.n[:, 1], -0.2, -0.7) * (r > 930))

    def toe(q):
        y, a = q.uv[:, 1], (q.uv[:, 0] - 0.5) * math.tau
        c = mixed(np.repeat(SKIN[None], len(y), 0), SKIN_LOW, 0.12 + 0.4 * smooth(y, 0.45, 1.0))
        return mixed(c, SKIN_LOW, 0.6 * smooth(np.abs(a), 1.25, 1.9) * smooth(y, 0.25, 0.6))

    def nail(q):
        d = np.hypot(q.uv[:, 0] * 2 - 1, q.uv[:, 1] * 2 - 1)
        return mixed(mixed(np.array([248.0, 208, 196]), np.array([253.0, 226, 214]), smooth(q.uv[:, 1], 0.8, 0.2)), np.array([204.0, 142, 128]), smooth(d, 0.84, 0.93))

    shin_ = {}
    for s, x in (("L", 1), ("R", -1)):  # the round his shin ends in
        m = bv[(row(bv) > 897) & (row(bv) < 906) & (off(bv) * x > 0)]
        lo, hi = m.min(0), m.max(0)
        shin_[s] = ((lo + hi) / 2 - rig.POSED[f"Bip_{s}_Foot"], (hi - lo) / 2 / S)
        print("shin", s, shin_[s], row(bv[off(bv) * x > 0]).max())
    chart("foot", 700, 700, skin); chart("toe", 224, 224, toe); chart("nail", 96, 96, nail)
    for s, x in (("L", 1), ("R", -1)):
        ankle, bend = rig.POSED[f"Bip_{s}_Foot"], rig.BEND[f"Bip_{s}_Foot"]
        for i, kind in enumerate(BARE_FOOT["charts"]):
            v, n, uv, f, px = (BARE_FOOT[f"{k}{i}"].astype(float if k != "f" else int) for k in ("v", "n", "uv", "f", "px"))
            v, n = v * FOOT_BY * P(x, 1, 1), unit(n / FOOT_BY * P(x, 1, 1))
            if x < 0:
                f = f[:, ::-1]
            r = ANKLE[1] - v[:, 1] / S
            if kind == "body":
                f = f[r[f].min(1) > 890]
                # Above the ankle it becomes the round of his shin, and ends just within it.
                mid, half = shin_[s][0] * P(1, 0, 1), shin_[s][1]
                d = (v - mid) / S
                an = np.arctan2(d[:, 0] / half[0], d[:, 2] / half[2])
                shin = np.interp(r, [890, 914, 920], [0.96, 0.985, 1.0])
                to = mid + np.stack([half[0] * shin * np.sin(an), d[:, 1], half[2] * shin * np.cos(an)], 1) * S
                k = (1 - smooth(r, 914, 938))[:, None]
                v = v + (to - v) * k
                n = unit(n + (unit(np.stack([np.sin(an), 0 * an, np.cos(an)], 1)) - n) * k)
                uv = (uv - uv[np.unique(f)].min(0)) / np.ptp(uv[np.unique(f)], axis=0)
            turned = smooth(r, 912, 942)[:, None]
            p = ankle + v + (v @ bend.T - v) * turned
            leg, tip = smooth(r, 922, 950), smooth(-px[:, 2], -590, -574) * (px[:, 1] > 930)
            put(f"foot{i}{s}", p, f, uv, {"body": "foot"}.get(str(kind), str(kind)), Weights(rig, len(p)).add(f"Bip_{s}_LowerLeg", 1 - leg + 1e-6).add(f"Bip_{s}_Foot", leg * (1 - tip) + 1e-6).add(f"Bip_{s}_ToeBase", leg * tip + 1e-6).done(),
                "nail" if kind == "nail" else "skin", n=unit(n + (n @ bend.T - n) * turned), extra=dict(px=px), keep=True if kind != "body" else 900)


def pendant(bv, bw, arm):
    """The hollow sun on its cord."""
    a = np.linspace(0, math.tau, 33)
    skin = zed(bv[(np.abs(off(bv)) < 4) & (np.abs(row(bv) - 255) < 6) & (arm < 0.05)]).min()
    v = np.stack([XYZ(k * np.sin(a), 255 - k * np.cos(a), skin + 1.0 - h) for k, h in ((0.01, 2.6), (4.6, 2.6), (6.4, 2.0), (7.4, 1.4), (7.6, 0.2))])
    p = v.reshape(-1, 3)

    def disc(q):
        x, y = off(q.p), row(q.p) - 255
        c = mixed(SUN, np.array([255.0, 240, 206]), 0.7 * smooth(-(x * 0.5 + y), 0.6, 1.2))
        c = halo(c, x, y, 3.4, SUN * 0.5, SUN * 0.7)
        return mixed(c, INK, smooth(np.hypot(x, y), 6.6, 7.0))

    chart("pendant", 160, 160, disc)
    put("pendant", p, outward(p, quads(33, 5), P(0, Y(255), Z(skin + 20))), np.stack([off(p) / 16 + 0.5, (row(p) - 255) / 16 + 0.5], 1), "pendant", near(rig, np.repeat(XYZ(0, 250, skin)[None], len(p), 0), bv, bw, 8, arm < 0.05).done(), "metal", keep=True)


def throat_(q):
    """The neck: light behind, the jaw's shade before it with one clean slanting edge, one thin line for the muscle."""
    r, z, o = row(q.p), zed(q.p), off(q.p)
    c = mixed(np.repeat(SKIN[None], len(r), 0), NECK, smooth(np.interp(r, [126, 138, 150, 172, 185], [627, 622, 615, 600, 590]) - z, -0.4, 0.4))
    if SEA:  # no collar: the jaw's shade ends on his throat, in one clean slant
        c = mixed(c, SKIN, smooth(r - (172 - 0.12 * np.abs(o)), -0.5, 0.5))
    return mixed(c, NECK * 0.8, (0.8 if not SEA else 0.0) * line(z - (630 - (r - 138) * 0.62), 0.3) * smooth(np.abs(o), 8, 14))


STRAP_W = 6.1  # half a strap, px: they are painted, for a layer of their own would sink into a jacket of fewer triangles


def harness(p, t):
    """How far a point lies from the middle of each strap, px: over the shoulders, round the chest, round each arm."""
    r, o, z = row(p), np.abs(off(p)), zed(p)
    behind = smooth(z, 606, 616)
    ahead_ = to_line([(63, 180), (61, 192), (36.8, 260), (35.6, 304)], o, r)
    back_ = to_line([(63, 180), (60.5, 192), (39.4, 257), (42.6, 306)], o, r)
    over = np.where(r > 306, 20, ahead_ * (1 - behind) + back_ * behind) + 400 * (t > 0.18)
    chest = r - (309.6 - 9.6 * np.clip(o / 77, 0, 1)) * (1 - behind) - (307 - 3.0 * np.clip(o / 77, 0, 1) ** 2) * behind + 400 * ((r < 285) | (t > 0.0) & (o > 84))
    a, b = (np.array(posed[n]) for n in ("Bip_L_UpperArm", "Bip_L_LowerArm"))
    d = unit(b - a)
    band = np.where((t > 0.3) & (t < 1.0), ((np.stack([-np.abs(p[:, 0]), p[:, 1], p[:, 2]], 1) - a) @ d) / S - 86, 20)
    return over, chest, band


# ---------------------------------------------------------------- the paint


def lit(q, amount=0.1):
    """A little of a painter's light from above and before."""
    return 1 + amount * (0.55 * q.n[:, 1] - 0.45 * q.n[:, 2] - 0.25)


def white(c, d, half, ink=0.5):
    """A band of white cloth about d = 0, its lower side in a cool shade, thin ink along both edges."""
    c = mixed(c, INK, line(d, half + ink) * 0.9)
    return mixed(c, mixed(TRIM, TRIM_LOW, smooth(d / half, 0.45, 0.9) * 0.55), line(d, half))


def halo(c, x, y, big, tone, dark):
    """The sign he carries: a hollow sun, its ring open above, with short rays."""
    k, a = np.hypot(x, y), np.arctan2(x, -y)
    ring = np.minimum(line(k - big, big * 0.13), smooth(np.abs(a) * k, big * 0.3, big * 0.3 + 0.3))
    n = np.round(a / (math.pi / 4))
    ray = smooth((1 - np.abs((k - big * 1.52) / (big * 0.3))) * big * 0.13 - np.abs(a - n * math.pi / 4) * k, -0.15, 0.2) * (n != 0)
    c = mixed(c, dark, 0.55 * np.maximum(line(k - big, big * 0.13 + 0.5) * (np.abs(a) * k > big * 0.3), 0))
    return mixed(c, tone, np.maximum(ring, ray))


def leather(c, d, half):
    c = mixed(c, INK, line(d, half + 0.7) * 0.95)
    s = mixed(mixed(STRAP, STRAP_LIT, 0.6 * line(d + half * 0.72, 0.5, 0.4)), STRAP_LOW, 0.6 * smooth(d / half, 0.45, 0.8))
    return mixed(c, s, line(d, half))


def suit(q):
    r, o, z, nz, t = row(q.p), off(q.p), zed(q.p), q.n[:, 2], q.arm
    a = np.abs(o)
    fr = 1 - smooth(nz, -0.05, 0.2)
    be = 1 - fr
    body_ = t < 0
    # The jacket: a light middle panel, darker sides; behind, a yoke over a dark back.
    c = np.repeat(JACKET[None], len(r), 0)
    side = a - np.interp(r, [240, 290, 312, 340, 385], [70, 60, 55, 52, 54])
    c = mixed(c, JACKET_LOW, smooth(a - 39.8, -0.3, 0.3) * (r > 305) * 0.45 * fr)
    c = mixed(c, JACKET_LOW * 0.92, smooth(side, -0.5, 0.5) * smooth(r, 252, 286) * 0.85 * (t < 0.3))
    for l, w_ in (([(82, 236), (74, 262), (62, 284)], 3.0), ([(70, 252), (63, 268), (58, 290)], 1.6), ([(74, 226), (76, 240), (73, 252)], 0.9)):
        c = mixed(c, JACKET_LOW * 0.9, 0.7 * fr * pen(l, a, r, w_, 0.7))
    c = mixed(c, JACKET_LIT, 0.55 * fr * pen([(12, 222), (24, 216), (46, 221)], a, r, 2.6, 1.4))
    # A soft shade under the chest, the breast's own form.
    c = mixed(c, JACKET_LOW, 0.4 * fr * pen([(9, 296), (30, 292), (66, 268)], a, r, 2.4, 1.2))
    c = cut_folds(c, a, r, [[(92, 250), (74, 268), (56, 296), (72, 288), (88, 282)], [(72, 318), (56, 330), (47, 350), (60, 344), (70, 346)], [(68, 362), (54, 368), (43, 383), (58, 380), (70, 383)]], JACKET_LOW * 0.88, 0.85 * fr * (t < 0.3))
    back = mixed(np.repeat(JACKET_LOW[None], len(r), 0), JACKET, 0.35 * smooth(a, 50, 62))
    yoke = np.interp(a, [0, 41, 50, 64, 92], [214, 214, 205, 216, 226]) - r
    back = mixed(back, JACKET * 1.03, smooth(yoke, -0.3, 0.3))
    back = mixed(back, INK, line(yoke, 0.4) * 0.6 * (a < 60))
    back = mixed(back, INK, line(o, 0.38) * (r > 214) * 0.55)
    stripe = np.where(r > 318, 3.6 - np.abs(a - np.interp(r, [318, 330, 385], [48, 42, 42.4])), -5)
    back = mixed(back, JACKET_LIT, smooth(stripe, -0.4, 0.4))
    back = mixed(back, INK, line(a - np.interp(r, [318, 330, 385], [44, 38, 38.4]), 0.35) * (r > 318) * 0.6)
    for l, w_ in (([(20, 232), (30, 250), (34, 280)], 1.6), ([(78, 236), (70, 262), (60, 292)], 2.4), ([(30, 346), (18, 352), (6, 354)], 1.0)):
        back = mixed(back, SLEEVE_LOW, 0.55 * pen(l, a, r, w_, 0.8))
    c = mixed(c, back, be)
    # Seams of the front.
    yoke_f = r - (197 + np.maximum(a - 24, 0) * 0.31)
    c = mixed(c, JACKET_LIT * 0.98, 0.35 * smooth(-yoke_f, -0.3, 0.3) * fr * (r < 230))
    c = mixed(c, INK, line(yoke_f, 0.34) * fr * (a > 20) * (a < 92) * 0.7)
    c = mixed(c, INK, line(a - np.interp(r, [312, 340, 385], [41, 39, 39.6]), 0.4) * (r > 314) * fr * 0.85)
    c = mixed(c, JACKET_LOW * 0.9, line(r - 352.5 - 0.4 * np.sin(o * 0.2), 1.3, 0.6) * (a < 39.4) * fr * 0.7)
    for l in ([(39, 330), (30, 334), (22, 333)], [(62, 356), (54, 361), (46, 360)], [(64, 344), (56, 340), (49, 341)], [(60, 372), (50, 370), (43, 374)]):
        c = mixed(c, JACKET_LOW * 0.86, 0.75 * fr * pen(l, a, r, 0.75, 0.35))
    c = mixed(c, INK, line(a - np.interp(r, [196, 226, 246, 268, 292], [97, 93, 90.5, 85.5, 78.5]), 0.42) * (r > 200) * (r < 292) * 0.8 * (np.abs(nz) > 0.15))
    # The front edges, white, either side of the closure.
    z_ = fr * (r > 176) * (r < 392) * (t < 0)
    c = mixed(c, INK * 1.5 + 14, line(o, 3.6) * z_)
    c = mixed(c, INK, line(o, 0.5) * z_)
    c = c + (white(c, a - 5.6, 2.2) - c) * z_[:, None]
    c = c * lit(q)[:, None]
    # Sleeves.
    sl = np.repeat(SLEEVE[None], len(r), 0) * lit(q, 0.14)[:, None]
    inner = -q.n[:, 0] * -np.sign(o)  # -1 toward the body
    sl = mixed(sl, SLEEVE_LOW, 0.9 * smooth(-inner + 0.08 * np.sin(r * 0.13), 0.42, 0.5))
    lean = a - np.interp(r, [217, 350, 476], [90, 125, 159.5])  # across the arm, from its middle
    for l, w_ in (([(-24, 334), (-6, 328), (8, 322)], 1.0), ([(-16, 349), (0, 357), (14, 351)], 2.6), ([(20, 340), (6, 346), (-4, 344)], 0.9), ([(-20, 368), (-8, 372), (6, 370)], 0.9), ([(-6, 316), (6, 321), (16, 318)], 0.7)):
        sl = mixed(sl, SLEEVE_LOW * 0.92, 0.9 * pen(l, lean, r, w_, 0.35) * smooth(np.abs(nz), 0.2, 0.42))
    for l, w_ in (([(676, 330), (656, 334), (636, 346)], 1.2), ([(660, 354), (644, 353), (630, 362)], 1.8), ([(676, 372), (660, 376), (646, 372)], 0.9)):
        sl = mixed(sl, SLEEVE_LOW * 0.92, 0.9 * pen(l, z, r, w_, 0.35) * smooth(inner, 0.6, 0.8))
    sl = cut_folds(sl, lean, r, [[(-27, 322), (-8, 334), (13, 331), (2, 342), (-12, 344), (-26, 338)], [(26, 344), (10, 352), (-8, 350), (4, 361), (20, 362)], [(-28, 356), (-12, 366), (2, 367), (-8, 378), (-26, 376)]], SLEEVE_LOW * 0.86, 0.9 * smooth(np.abs(nz), 0.2, 0.42))
    armhole = a - np.interp(r, [196, 226, 246, 268, 292, 300], [97, 93, 90.5, 85.5, 78.5, 76])
    on = np.where(r < 296, smooth(armhole, -0.2, 0.2) * (t > -0.6), (t > 0) * 1.0)
    c = mixed(c, sl, on)
    # The harness over it, and the shade it throws.
    for d in harness(q.p, t):
        c = mixed(c, INK, 0.35 * line(d - 5.5, 2.6, 1.0))
    over, chest, band = harness(q.p, t)
    c = np.where((np.abs(over) < 9)[:, None] & (r > 186)[:, None], leather(c, over, STRAP_W - 0.3), c)
    c = np.where((np.abs(band) < 9)[:, None], leather(c, band, STRAP_W - 0.3), c)
    c = np.where(((np.abs(chest) < 9) & (t < 0.3))[:, None], leather(c, chest, STRAP_W - 0.3), c)
    c = mixed(c, INK, line(o, 0.35) * (np.abs(chest) < STRAP_W) * fr * 0.8)
    # Trousers: a fly, folds that run from the crotch, a crease, folds at the knee.
    l_ = np.interp(r, *np.array(LEGS)[:, :2].T)
    d = a - l_
    legs = mixed(TROUSER, TROUSER_LIT, 0.55 * smooth(q.n[:, 1] * 0.3 - nz * 0.5 + q.n[:, 0] * -np.sign(o) * 0.55, 0.42, 0.5) * smooth(r, 520, 620))
    legs = mixed(legs, TROUSER_LOW, 0.55 * smooth(-d, 14, 15.5) * smooth(r, 512, 600))
    for l, w_ in (([(3, 505), (20, 512), (38, 528)], 2.2), ([(4, 498), (24, 496), (46, 488)], 1.6), ([(6, 515), (18, 532), (26, 556)], 1.8), ([(10, 480), (26, 474), (40, 462)], 0.9)):
        legs = mixed(legs, TROUSER_LOW, 0.85 * fr * pen(l, a, r, w_, 0.5))
    for l, w_ in (([(2, 500), (24, 510), (56, 504)], 1.8), ([(6, 470), (30, 480), (60, 474)], 1.0)):
        legs = mixed(legs, TROUSER_LOW, 0.85 * be * pen(l, a, r, w_, 0.5))
    for l, w_ in (([(-26, 676), (-8, 690), (4, 712)], 2.2), ([(-24, 700), (-10, 712), (-4, 736)], 2.6), ([(24, 668), (10, 682), (2, 700)], 1.6), ([(-22, 716), (-15, 742), (-13, 776)], 1.9), ([(16, 724), (10, 756), (12, 790)], 1.1), ([(-20, 640), (-12, 654), (-2, 662)], 1.1), ([(16, 868), (8, 880), (-4, 900)], 1.3)):
        legs = mixed(legs, TROUSER_LOW, 0.85 * fr * pen(l, d, r, w_, 0.45))
    for l, w_ in (([(-22, 672), (0, 684), (22, 676)], 2.0), ([(-20, 692), (0, 700), (20, 696)], 1.4), ([(14, 706), (8, 740), (10, 780)], 1.8), ([(-16, 640), (-2, 652), (16, 650)], 1.1)):
        legs = mixed(legs, TROUSER_LOW, 0.85 * be * pen(l, d, r, w_, 0.45))
    for l, w_ in (([(588, 664), (606, 676), (628, 690)], 1.6), ([(646, 662), (630, 676), (612, 684)], 1.3), ([(650, 700), (636, 720), (620, 730)], 1.2)):
        legs = mixed(legs, TROUSER_LOW, 0.8 * smooth(np.abs(q.n[:, 0]), 0.6, 0.8) * pen(l, z, r, w_, 0.45))
    legs = mixed(legs, INK, line(o, 0.42) * (r < 510) * 0.9)
    legs = mixed(legs, INK, line(o - np.interp(r, [410, 480, 500, 506], [9, 9, 6, 1]), 0.3) * (r < 506) * fr * 0.7)
    legs = legs * lit(q, 0.1)[:, None]
    c = np.where(((r > 396) & (t < 0))[:, None], legs, c)
    # Skin: the neck in the collar's opening, the hands.
    flesh = mixed(SKIN, NECK, smooth(r, 206, 200))
    jaw = r - (155 + 0.40 * np.abs(a - 2)) - np.where(o > 0, 0, 0)
    neck = mixed(mixed(SKIN, NECK, 0.12), NECK, smooth(np.interp(r, [138, 150, 172, 185], [622, 615, 600, 590]) - z, -0.5, 0.5))
    neck = mixed(neck, NECK * 0.82, 0.8 * line(z - (616 - (r - 140) * 0.5), 0.35) * smooth(np.abs(q.n[:, 0]), 0.4, 0.8))
    hand = mixed(np.repeat(SKIN[None], len(r), 0), SKIN_LOW, 0.5 * smooth(q.n[:, 1], 0.05, -0.45))
    hand = mixed(hand, SKIN_LOW, 0.75 * (1 - smooth(t, 1.93, 1.99)))  # the cuff's shade
    bare = (t > 1.72) | (r < 186) & (t < 0) & (a < np.where(r < 172, 60, 27))
    return np.where(bare[:, None], np.where((t > 1)[:, None], hand, neck), c)


# #248: a highlight on every lock made a string of beads: on some only.
GLOSSY = {"f_mid", "f_b", "f_e", "topL", "sideR", "rearL", "tailR", "templeR", "behindL"}


def lock_paint(seed, gloss=True, dark=0.0, under=0.0):
    """One large lock: a shaded side with one clean border, two long lines, ink where it borders the next, gloss where the head turns to the light."""
    rnd = np.random.default_rng(seed)
    lines = [(at_ + rnd.uniform(-0.08, 0.08), rnd.uniform(0.2, 0.38), rnd.uniform(0.8, 0.96)) for at_ in (-0.12,)]

    long_, shift = rnd.uniform(4, 11, 3), rnd.uniform(-2.5, 2.5)

    def paint(q):
        v, x = q.uv[:, 1], 2 * q.uv[:, 0] - 1
        r, back = row(q.p), smooth(zed(q.p), 600, 640)
        c = mixed(HAIR, HAIR_LOW, np.maximum(0.7 * smooth(r + 26 * back, 90, 150), dark))
        c = mixed(c, HAIR_LIT, 0.9 * smooth(-x + 0.3 * v, 0.28, 0.32) * smooth(v, 0.2, 0.4) * (1 - smooth(r, 96, 124)))
        c = mixed(c, HAIR_LOW, 0.8 * smooth(x - 0.5 + 0.35 * v, -0.02, 0.02) * smooth(v, 0.12, 0.3))
        if gloss:  # one patch on its lit half, ending in three tongues
            a = np.abs(np.arctan2(off(q.p), -(zed(q.p) - 600)))
            mid = np.interp(a, [0, 0.8, 1.6, 2.3, math.pi], [58, 55, 52, 50, 55]) + shift
            u = np.clip((x + 0.74) / 0.84, 0, 1)
            k = np.minimum(np.floor(u * 3), 2).astype(int)
            tooth = 1 - np.abs(2 * (u * 3 - k) - 1) ** 1.5
            arch = np.sin(u * math.pi) ** 0.6
            on = smooth(np.minimum(r - (mid - 4.5 * arch), mid + (1 + long_[k] * tooth) * arch - r), -0.3, 0.3) * (u > 0) * (u < 1)
            c = mixed(c, mixed(GLOSS, HAIR_LIT, 0.25), on * 0.9)
        for at_, a, b in lines:
            t = np.clip((v - a) / (b - a), 0, 1)
            w = 0.045 * np.clip(4 * t * (1 - t), 0, 1) ** 0.6
            c = mixed(c, STRAND, (1 - smooth(np.abs(x - at_ * (1 - 0.5 * v)), w, w + 0.035)) * (w > 0.004) * 0.7)
        c = mixed(c, STRAND, smooth(np.abs(x), 0.93, 0.97) * 0.95 * smooth(v, 0.1, 0.25))
        return mixed(c, UNDER, smooth(-x, 0.985, 0.995) * under)  # the strip its underside samples

    return paint


# ---------------------------------------------------------------- hair

TEMPLE = (556, 558, 562.5, 566, 572.5, 579, 587, 602)  # the face's own z at those distances from the middle, about the eyes' height
within = lambda polys, x, y: np.max([inside(p, x, y) for p in polys], 0)


def scalp(a, r, lift=0.0):
    """The hair's surface at an angle round the head (degrees, 0 ahead, + his left) and a row: off, row, z; `lift` px off it."""
    a = np.radians(np.asarray(a, float))
    h = curve(SHELL, r)
    m, d = (h[..., 1] + h[..., 2]) / 2, (h[..., 2] - h[..., 1]) / 2
    return np.stack(np.broadcast_arrays((h[..., 0] + lift) * np.sign(np.sin(a)) * np.abs(np.sin(a)) ** 0.94, np.asarray(r, float), m - (d + lift) * np.cos(a)), -1)


# His hair is a few large locks that all grow from the whorl (owner: "make him more cleaner"). name: broadest half width, px; where along it is broadest;
# then its middle line, as (angle, row, px off the head) or, before the face, as (off, row, z) behind "at".
CUT = HAIR_CUT
if CUT == "a":  # fuller at the sides, as drawn
    SHELL = [[r_, o_ + 3.5 * float(smooth(r_, 34, 56) * (1 - smooth(r_, 112, 138))), a_, b_ + 1.5 * float(smooth(r_, 34, 56))] for r_, o_, a_, b_ in SHELL]
LOCKS = {}


def both(name, wide, peak, pts, other=None):
    """A lock on either side; `other` changes the second a little, so he is no mirror image."""
    LOCKS[name + "L"] = (wide, peak, "round", pts)
    LOCKS[name + "R"] = (wide, peak, "round", [(-a, r + (other or 0) * smooth(r, 40, 60), l) for a, r, l in pts])


def at_(name, wide, *pts, peak=0.5):
    LOCKS[name] = (wide, peak, "at", list(pts))


# Sides and back: short at the ear, everything runs backward and down.
both("ear", 11, 0.55, [(56, 27.2, -1), (62, 48, 1), (72, 72, 1.5), (81, 94, 1.5), (87, 116, 0)], 2)
both("over", 15, 0.58, [(84, 27.2, -1), (88, 50, 1), (97, 74, 2), (108, 94, 3), (119, 116, 7)], -2)
both("behind", 16, 0.62, [(112, 27.2, -1), (118, 54, 1), (127, 84, 1), (136, 114, 4), (142, 138, 12)], 3)
both("nape", 16, 0.66, [(142, 27.2, -1), (145, 56, 1), (150, 92, 1), (155, 130, 4), (159, 160, 13)], -3)
LOCKS["back"] = (17, 0.66, "round", [(180, 27.2, -1), (180, 56, 1), (179, 92, 1), (180, 130, 3), (182, 167, 8)])
both("top", 14, 0.6, [(62, 27.2, -1), (74, 39, 2), (87, 50, 5), (99, 60, 8), (109, 71, 14)], 3)
both("side", 15, 0.6, [(100, 27.2, -1), (110, 48, 3), (121, 66, 5), (131, 83, 9), (139, 99, 16)], -4)
both("rear", 15, 0.6, [(134, 27.2, -1), (143, 50, 3), (152, 72, 5), (159, 91, 10), (163, 107, 19)], 5)
LOCKS["crest"] = (15, 0.6, "round", [(178, 27.2, -1), (174, 42, 3), (170, 56, 6), (167, 69, 11), (165, 79, 20)])
if CUT == "a":  # #248: as sheet 04 draws it: a fringe in many points, locks before the ears, tips that flick out in two rows, a nape that ends in a point
    LOCKS.clear()
    at_("f_mid", 13, (3, 30, 588), (-3, 43, 560), (-6, 57, 546), (-4, 75, 539.5), (2, 96, 540.5), (10, 122, 549), peak=0.6)
    at_("f_a", 12.5, (8, 30, 588), (13, 42, 561), (17, 56, 548), (19, 73, 543.5), (18, 91, 546), (11, 109, 550), peak=0.6)
    at_("f_in", 9, (6, 30, 589), (7, 43, 563), (7, 57, 550), (8, 72, 545), (9, 86, 546), (13, 99, 549), peak=0.62)
    at_("f_b", 13, (12, 30, 588), (25, 41, 566), (35, 55, 556.5), (40, 72, 557.5), (41, 89, 563), (31, 106, 563), peak=0.58)
    at_("f_c", 12, (16, 29, 590), (36, 39, 575), (50, 53, 570), (56, 72, 573), (56, 94, 577), (51, 118, 579), peak=0.58)
    at_("f_d", 12, (-1, 30, 588), (-12, 42, 562), (-21, 56, 550), (-26, 72, 547), (-24, 92, 549), (-14, 112, 551), peak=0.58)
    at_("f_e", 12.5, (-4, 29.5, 588), (-23, 40, 566), (-36, 54, 557), (-42, 72, 558), (-41, 89, 562), (-32, 107, 563), peak=0.58)
    at_("f_f", 12, (-8, 29, 590), (-33, 38, 575), (-48, 53, 570), (-55, 71, 573), (-56, 93, 577), (-50, 116, 579), peak=0.58)
    at_("f_g", 4.5, (-9, 36, 574), (-27, 51, 553), (-33, 68, 549), (-30, 87, 551), (-20, 104, 552))
    at_("f_h", 4.5, (11, 36, 572), (30, 52, 556), (34, 69, 552), (28, 88, 553), (17, 104, 554))
    for sg, k_ in ((1, "L"), (-1, "R")):
        at_("ear" + k_, 8, (sg * 28, 29, 594), (sg * 48, 46, 581), (sg * 57, 68, 577), (sg * 58, 96, 579), (sg * 53, 128 + 2 * sg, 580))
    both("temple", 14, 0.6, [(58, 27.2, -1), (66, 48, 2), (74, 70, 3), (81, 92, 3), (87, 114, 5)], -3)
    # What lies close.
    both("over", 13, 0.58, [(84, 27.2, -1), (88, 50, 1), (94, 72, 2), (100, 90, 4), (106, 108, 8)], -3)
    both("behind", 16, 0.7, [(108, 27.2, -1), (113, 54, 1), (118, 84, 2), (123, 116, 2), (128, 146, 6)], 4)
    both("hind", 14, 0.7, [(126, 27.2, -1), (131, 56, 1), (136, 90, 1), (141, 126, 2), (146, 154, 5)], -3)
    both("nape", 13, 0.66, [(142, 27.2, -1), (146, 56, 1), (151, 92, 1), (156, 128, 2), (160, 156, 7)], -4)
    both("napeb", 9, 0.68, [(158, 40, 0), (161, 72, 1), (165, 106, 2), (168, 138, 2.5), (170, 163, 5)], 3)
    LOCKS["back"] = (13, 0.68, "round", [(180, 27.2, -1), (180, 56, 1), (180, 92, 2), (180, 132, 3), (180, 168, 4)])
    # Tips that stand off: an upper row and a lower one.
    both("top", 11, 0.56, [(62, 27.2, -1), (73, 37, 3), (83, 47, 6), (91, 57, 10), (98, 65, 18)], 4)
    both("side", 11, 0.58, [(80, 28, -1), (88, 48, 2), (94, 66, 5), (98, 82, 8), (102, 95, 16)], -5)
    both("rear", 12, 0.58, [(106, 27.2, -1), (115, 44, 3), (124, 60, 6), (132, 73, 10), (139, 83, 18)], 5)
    both("low", 11, 0.6, [(124, 32, 0), (131, 60, 3), (138, 84, 5), (145, 101, 9), (151, 114, 17)], -5)
    both("tail", 12, 0.58, [(148, 27.2, -1), (155, 46, 3), (161, 64, 6), (166, 79, 10), (170, 91, 18)], 6)
    LOCKS["crest"] = (12, 0.6, "round", [(178, 27.2, -1), (174, 40, 3), (170, 53, 6), (167, 64, 11), (164, 73, 20)])
elif CUT == "messy":  # short, every tip its own way
    for n_ in ("top", "side", "rear", "ear", "over", "behind", "nape"):
        del LOCKS[n_ + "L"], LOCKS[n_ + "R"]
    del LOCKS["back"], LOCKS["crest"]
    both("ear", 10, 0.55, [(56, 27.2, -1), (62, 48, 1), (70, 70, 2), (77, 88, 3), (80, 106, 5)], 4)
    both("over", 13, 0.58, [(84, 27.2, -1), (88, 50, 1), (96, 72, 3), (107, 90, 6), (120, 106, 13)], -5)
    both("behind", 14, 0.6, [(112, 27.2, -1), (118, 54, 1), (126, 82, 2), (134, 107, 6), (143, 125, 15)], 4)
    both("nape", 13, 0.62, [(142, 27.2, -1), (146, 56, 1), (152, 90, 1), (158, 122, 4), (166, 144, 12)], -5)
    LOCKS["back"] = (15, 0.62, "round", [(180, 27.2, -1), (181, 56, 1), (183, 90, 1), (180, 122, 3), (175, 148, 9)])
    both("top", 12, 0.56, [(58, 27.2, -1), (70, 35, 5), (80, 43, 10), (90, 49, 16), (100, 53, 25)], 6)
    both("side", 13, 0.58, [(92, 27.2, -1), (102, 45, 5), (112, 60, 9), (121, 73, 15), (128, 83, 25)], -7)
    both("rear", 13, 0.58, [(126, 27.2, -1), (136, 47, 5), (146, 64, 9), (154, 79, 15), (160, 90, 25)], 8)
    both("low", 13, 0.6, [(150, 40, 0), (155, 64, 4), (160, 84, 8), (167, 101, 14), (172, 112, 23)], -7)
    LOCKS["crest"] = (12, 0.56, "round", [(170, 27.2, -1), (174, 38, 5), (180, 48, 10), (186, 56, 17), (191, 61, 27)])
    at_("f_a", 11.5, (9, 30, 588), (4, 41, 563), (-5, 54, 547), (-14, 67, 541.5), (-19, 82, 543), (-17, 98, 548))
    at_("f_b", 12, (6, 29.5, 588), (-10, 39, 565), (-25, 51, 552), (-36, 65, 553), (-43, 81, 563), (-49, 97, 577))
    at_("f_c", 10.5, (12, 31, 587), (12, 43, 560), (10, 56, 545.5), (5, 69, 540.5), (1, 82, 542), (4, 100, 547))
    at_("f_d", 11, (14, 30, 588), (22, 40, 565), (28, 52, 553), (31, 65, 551), (30, 79, 554), (22, 94, 553))
    at_("f_e", 12, (16, 29, 590), (33, 39, 573), (45, 52, 566), (51, 67, 574), (54, 83, 588), (59, 98, 602))
    at_("f_f", 5, (12, 34, 580), (20, 46, 558), (26, 59, 549), (33, 72, 549), (37, 86, 556), (43, 98, 563))
    at_("up_a", 8.5, (4, 36, 582), (-2, 27, 592), (-12, 23, 604), (-24, 22.5, 617), (-36, 27, 628))
elif CUT == "tied":  # combed back and tied at the back of the head; two strands left out before the face
    LOCKS.clear()
    knot = (91, 667)
    for sg, k_ in ((1, "L"), (-1, "R")):
        at_("up0" + k_, 11, (sg * 4, 66, 556), (sg * 6, 47, 551), (sg * 8, 32, 571), (sg * 9, 27, 602), (sg * 8, 38, 638), (sg * 5, 62, 660), (sg * 1, *knot), peak=0.42)
        at_("up1" + k_, 12, (sg * 17, 68, 557), (sg * 21, 48, 556), (sg * 25, 34, 577), (sg * 27, 31, 606), (sg * 23, 44, 639), (sg * 13, 67, 660), (sg * 2, *knot), peak=0.42)
        at_("up2" + k_, 13, (sg * 31, 74, 561), (sg * 38, 55, 566), (sg * 42, 43, 588), (sg * 43, 43, 613), (sg * 36, 56, 641), (sg * 20, 75, 660), (sg * 3, *knot), peak=0.42)
        at_("up3" + k_, 14, (sg * 42, 82, 569), (sg * 49, 67, 583), (sg * 53, 61, 603), (sg * 52, 65, 626), (sg * 42, 76, 648), (sg * 22, 86, 662), (sg * 3, *knot), peak=0.42)
        at_("up4" + k_, 14, (sg * 48, 93, 585), (sg * 53, 84, 598), (sg * 55.5, 83, 616), (sg * 52, 88, 636), (sg * 41, 93, 652), (sg * 21, 94, 663), (sg * 3, *knot), peak=0.45)
        at_("up5" + k_, 13, (sg * 47, 113, 625), (sg * 47, 108, 637), (sg * 41, 107, 649), (sg * 27, 103, 660), (sg * 4, 95, 667), peak=0.45)
        at_("up6" + k_, 12, (sg * 24, 148, 642), (sg * 25, 133, 650), (sg * 21, 117, 659), (sg * 12, 104, 665), (sg * 2, 95, 668), peak=0.45)
    at_("f_long", 6.5, (12, 34, 580), (22, 46, 557), (32, 60, 550), (39, 80, 552), (41, 104, 557), (38, 130, 560), (34, 150, 562))
    at_("f_thin", 4.5, (8, 35, 578), (-4, 46, 555), (-18, 58, 546), (-29, 74, 545), (-34, 94, 549), (-33, 114, 553))
elif CUT == "buzz":  # cropped in layers: short sharp tufts over a close cap, faded at the sides
    LOCKS.clear()
    rnd_ = np.random.default_rng(12)
    # row where a layer ends, how many tufts, how long, how far its tips stand off, how wide
    for j_, (r_, n_, long_, up__, wide_) in enumerate([(97, 17, 21, 1.0, 6.4), (87, 18, 24, 2.0, 6.2), (77, 17, 25, 2.8, 6.4), (67, 16, 25, 3.6, 6.4), (57, 14, 24, 4.2, 6.4), (48, 12, 21, 4.8, 6.2), (40, 8, 17, 5.0, 6.0)]):
        for i_ in range(n_):
            a_ = -180 + 360 * (i_ + 0.5 * (j_ % 2) + rnd_.uniform(-0.3, 0.3)) / n_
            end_ = r_ + rnd_.uniform(-3.5, 3.5)
            if abs(a_) < 84 or end_ > 88 and abs(a_) < 100:
                continue
            side_ = rnd_.uniform(-7, 7) + 6 * math.copysign(1, a_) * (abs(a_) < 150)
            start_ = max(end_ - long_ * rnd_.uniform(0.85, 1.1), 27.4)
            at__ = [(a_ + side_ * t_**1.4, start_ + (end_ - start_) * t_, -0.9 + (up__ * rnd_.uniform(0.7, 1.25) + 0.9) * t_**1.5) for t_ in (0, 0.33, 0.66, 1.0)]
            LOCKS[f"crop{j_}_{i_}"] = (wide_ * rnd_.uniform(0.8, 1.2), 0.3, "round", at__)
    # Before the ears it is swept up and back from a bare, sharp hairline: nothing hangs on the brow (owner).
    for j_, (up__, n_, long_, stand_) in enumerate([(-0.5, 13, 19, 4.2), (9, 12, 18, 5.0), (18, 10, 16, 5.6), (26, 8, 13, 5.6)]):
        for i_ in range(n_):
            a_ = -58 + 116 * (i_ + 0.5 + rnd_.uniform(-0.22, 0.22)) / n_
            start_ = float(np.interp(abs(a_), [0, 27, 36, 50, 62, 80], [62, 62, 74, 78.5, 84, 90])) - up__
            if start_ < 33:
                continue
            end_ = max(start_ - long_ * rnd_.uniform(0.85, 1.15), 27.6)
            back_ = math.copysign(9 + 26 * float(smooth(abs(a_), 25, 75)), a_ + 5)  # the sides run backward more than up
            end_ += 9 * float(smooth(abs(a_), 35, 75))
            stand__ = stand_ * (1 - 0.72 * float(smooth(abs(a_), 26, 50)))  # tight at the sides
            at__ = [(a_ + back_ * t_, start_ + (end_ - start_) * t_, -0.8 + (stand__ * rnd_.uniform(0.75, 1.2) + 0.8) * t_**1.3) for t_ in (0, 0.33, 0.66, 1.0)]
            LOCKS[f"swept{j_}_{i_}"] = (5.6 * rnd_.uniform(0.8, 1.2), 0.32, "round", at__)
elif CUT == "samurai":  # all of it drawn up tight to a knot high on the crown, two strands fallen out at the brow
    LOCKS.clear()
    KNOT = np.array([0.0, 42, 641])
    mid_ = np.array([0.0, 88, 600])
    skin_ = np.concatenate([scalp(np.arange(-180, 180, 4.0), np.full(90, r_)) for r_ in np.arange(28, 160, 2.0)]) - mid_
    far_ = np.linalg.norm(skin_, axis=1)
    for i_, (o_, r_, z_, w_) in enumerate([(5, 66, 556, 9.5), (16, 67, 557, 10), (27, 72, 560, 10), (37, 76, 565, 10.5), (45, 84, 577, 11), (49.5, 91, 594, 11.5), (50, 99, 612, 12), (48.5, 109, 628, 12), (42, 122, 642, 12), (30, 134, 648, 11.5), (11, 139, 650, 11)]):
        for sg, k_ in ((1, "L"), (-1, "R")):
            a_, b_ = np.array([sg * o_, r_, z_]) - mid_, KNOT + [sg * 1.5, 0, 0] - mid_
            if EARS == "elf" and 594 <= z_ <= 628:
                a_[1] -= 7
            la, lb = np.linalg.norm(a_), np.linalg.norm(b_)
            w = math.acos(np.clip(a_ @ b_ / la / lb, -1, 1))
            way_ = []
            for t_ in np.linspace(0, 1, 7):
                d_ = (math.sin((1 - t_) * w) * a_ / la + math.sin(t_ * w) * b_ / lb) / math.sin(w)
                on_ = far_[np.argmax(skin_ @ d_ / far_)] + 0.6
                k = float(smooth(t_, 0, 0.3))
                way_.append(tuple(mid_ + d_ * (la * (1 - k) + on_ * k)))
            at_(f"up{i_}{k_}", w_, *way_, peak=0.4)
    at_("f_a", 5, (7, 65, 556), (10, 56, 548), (17, 63, 543), (23, 75, 545), (26, 88, 549), (25, 99, 553))
    at_("f_b", 4, (-5, 65, 556), (-9, 57, 549), (-15, 65, 544.5), (-18, 78, 546), (-16, 91, 549))
elif CUT == "back":  # thrown back from the forehead, all of it
    for k_, o_ in enumerate((-33, -20, -7, 7, 20, 33)):
        e_ = 5 * math.sin(k_ * 2.4)
        d_ = (abs(o_) / 33) ** 2  # the skull falls away to the sides
        at_(f"up{k_}", 11.5, (o_ * 0.96, 70 + 4 * d_, 557 + 7 * d_), (o_ * 1.04, 53 + 5 * d_, 550 + 11 * d_), (o_ * 1.1, 37.5 + 10 * d_, 562 + 10 * d_), (o_ * 1.12 + 1, 28.5 + 14 * d_, 585 + 3 * d_), (o_ * 1.14 + 1, 28 + 15 * d_, 612), (o_ * 1.16 + 2, 37 + 14 * d_, 638 + e_), (o_ * 1.16 + 3, 52 + 12 * d_, 654 + e_), peak=0.45)
    for sg, k_ in ((1, "L"), (-1, "R")):
        at_("tmp" + k_, 12, (sg * 41, 81, 567), (sg * 47, 66, 565), (sg * 51, 55, 576), (sg * 54, 55, 598), (sg * 58, 66, 621))
        at_("tmq" + k_, 11, (sg * 47, 92, 580), (sg * 52, 78, 582), (sg * 55, 70, 596), (sg * 56.5, 74, 616), (sg * 60, 87, 634))
else:  # thrown back from the forehead, a few strands fallen forward
    for k_, o_ in enumerate((-31, -18, -4, 11, 26)):
        at_(f"f_up{k_}", 11.5, (o_, 72, 556 + abs(o_) * 0.2), (o_ * 1.08, 58, 545 + abs(o_) * 0.25), (o_ * 1.14, 43, 550 + abs(o_) * 0.25), (o_ * 1.12, 30, 572), (o_ * 1.05, 24, 598), (o_ * 1.1 + 3, 27, 626))
    at_("f_mid", 7, (-2, 60, 556), (-6, 52, 543), (-13, 62, 535.5), (-17, 80, 538), (-14, 98, 543), (-6, 115, 549))
    at_("f_strand", 5, (3, 60, 556), (8, 53, 543), (15, 63, 537), (20, 78, 540), (21, 92, 545), (17, 104, 550))
    for sg, k_ in ((1, "L"), (-1, "R")):
        at_("f_back" + k_, 13, (sg * 40, 80, 566), (sg * 46, 66, 562), (sg * 50, 56, 572), (sg * 54, 58, 594), (sg * 60, 72, 616))
if CUT in "ab":
    at_("crownL", 11, (4, 38, 580), (14, 27.5, 590), (29, 25.5, 605), (45, 34, 622))


# A head with a crown to it: the hair stands higher over the brow than the sheets have it, and lies closer at the sides (the shell).
up_ = lambda r: r + (0 if CUT == "buzz" else -6.5) * (1 - smooth(r, 26, 74))
tall = lambda c: np.stack([c[:, 0], up_(c[:, 1]), c[:, 2]], 1)


def spine(name, nv=17):
    """A lock's middle line in metres, how broad it is there, and which way is out."""
    wide, peak, kind, pts = LOCKS[name]
    q = np.array(pts, float) if kind == "at" else np.stack([scalp(*p) for p in pts])
    s_ = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))])
    t = np.linspace(0, 1, nv) ** 0.95
    c = curve(np.concatenate([s_[:, None], q], 1), t * s_[-1])
    p = XYZ(*tall(c).T)
    out = unit(p - XYZ(0, np.clip(c[:, 1] + 8, 74, 118), 602))
    w = wide * np.where(t < peak, 0.14 + 0.86 * np.sin(np.clip(t / peak, 0, 1) * math.pi / 2), 1 - (np.clip(t - peak, 0, 1) / (1 - peak)) ** 1.45)
    T = unit(np.gradient(p, axis=0))
    N = unit(out - T * (out * T).sum(1, keepdims=True))
    return p, np.maximum(w, 0.1) * S, T, N, np.cross(T, N), t, s_[-1]


def outline(name):
    """The lock's edge as polygons: from the front (off, row) and from the side (z, row)."""
    p, w, _, _, B, _, _ = spine(name, 30)
    e = np.concatenate([p + B * w[:, None], (p - B * w[:, None])[::-1]])
    return list(zip(off(e), row(e))), list(zip(zed(e), row(e)))


FRINGE = [outline(k)[0] for k in LOCKS if k.startswith("f_")] + [[(-60, 40), (60, 40), (50, 92), (38, 78), (22, 69), (0, 67), (-22, 69), (-38, 78), (-50, 92)]]
SIDES = [outline(k)[1] for k in ("earL", "overL", "up4L", "tmqL") if k in LOCKS][:2]
if CUT == "buzz":  # nothing hangs: no shade on brow or temple
    FRINGE = SIDES = [[(-1, -99), (1, -99), (0, -98)]]


def crown(q):
    r = row(q.p)
    if CUT == "buzz":  # cropped: the sides closer than the top, one soft light, short pricks of hair
        a = np.abs((q.uv[:, 0] - 0.5) * math.tau / 0.98)
        top_ = np.interp(a, [0, 0.7, 1.2, 2.2, math.pi], [99, 84, 72, 78, 88])
        c = mixed(mixed(HAIR, HAIR_LIT, 0.55), HAIR, smooth(top_ - r, -5, 5))
        c = mixed(c, HAIR_LOW, 0.6 * smooth(a, 1.9, 2.5) * smooth(r, 84, 112))
        turn_ = (q.uv[:, 0] - 0.5) * math.tau / 0.98
        for at_a, at_r, long_, high in ((0.75, 47, 0.62, 4.6), (-0.95, 49, 0.3, 3.2), (2.5, 46, 0.4, 3.6)):
            u = (turn_ - at_a) / long_
            c = mixed(c, mixed(HAIR_LIT, GLOSS, 0.4), 0.42 * smooth(1 - u**2 - ((r - at_r - 2.5 * u**2) / high / 1.5) ** 2, 0, 0.55))
        u, w = a * 46, r / 2.6
        k = np.floor(w)
        x = u + 0.5 * (k % 2) + 0.31 * np.sin(k * 7.1)
        prick = (np.abs(x - np.floor(x) - 0.5) < 0.09) * (np.abs(w - k - 0.5) < 0.3) 
        some = np.sin(np.floor(x) * 12.99 + k * 78.2)
        c = mixed(c, STRAND, prick * (some > 0) * 0.6 * smooth(r, 34, 44))
        return mixed(c, mixed(HAIR_LIT, GLOSS, 0.35), prick * (some < -0.35) * 0.6 * smooth(r, 34, 44))
    c = mixed(HAIR, HAIR_LOW, 0.55 + 0.45 * smooth(r, 60, 100))
    return mixed(c, STRAND, (1 - smooth(q.edge, 0.15, 0.55)) * 0.9)


def hair():
    # What the locks lie on: a smooth dark cap that ends well above their points.
    rows = np.concatenate([[26.45, 26.7, 27.2, 28, 29.2, 31, 33.4, 36.5, 40, 44], np.arange(48, 156, 3.0)])
    a = np.radians(np.linspace(-180, 180, 241))
    A, R = np.meshgrid(a, rows)
    t = curve(SHELL, rows)
    m, d = (t[:, 1] + t[:, 2]) / 2, (t[:, 2] - t[:, 1]) / 2
    v = XYZ((t[:, 0, None] - 1) * np.sign(np.sin(A)) * np.abs(np.sin(A)) ** 0.94, up_(R) + 0.8, m[:, None] - (d[:, None] - 1) * np.cos(A)).reshape(-1, 3)
    f = quads(len(a), len(rows))
    f = outward(v, f, np.stack([np.zeros(len(f)), v[f][..., 1].mean(1) - 0.02, Z(np.interp(row(v[f].mean(1)), rows, m))], 1))
    ang, r = np.degrees(np.abs(A)).ravel(), R.ravel()
    uv = np.stack([A.ravel() / math.tau * 0.98 + 0.5, np.interp(r, [26.4, 167], [0, 1])], 1)
    edge = np.interp(ang, [0, 12, 24, 31, 38, 48, 80, 100, 112, 124, 180], [66, 66, 70, 78, 88, 97, 103, 104, 106, 116, 141])
    if CUT in ("tied", "back"):  # a hairline that is seen: fine points where the hair leaves the brow
        edge = np.interp(ang, [0, 10, 20, 30, 40, 50, 60, 80, 100, 112, 124, 180], [66, 63.5, 64, 70, 80, 89, 95, 101, 106, 114, 128, 141]) + 4.5 * np.abs(2 * (ang / 7.3 % 1) - 1) ** 1.4 * smooth(ang, 66, 50) - 1.5
    elif CUT == "samurai":
        edge = np.interp(ang, [0, 10, 20, 30, 40, 50, 60, 80, 100, 112, 124, 180], [67, 65, 65.5, 71, 81, 90, 96, 102, 107, 116, 131, 146]) + 1.4 * np.abs(2 * (ang / 3.1 % 1) - 1) ** 1.4 * smooth(ang, 66, 50) + 1.2
        if EARS == "elf":  # clear of the long ear
            edge -= 7 * smooth(ang, 70, 84) * smooth(ang, 124, 108)
    elif CUT == "buzz":  # a clean line: brow, a corner at the temple, down before the ear and round behind it
        edge = np.interp(ang, [0, 27, 31, 36.5, 51, 57, 64, 70, 84, 96], [62.5, 63, 67, 77.5, 80.5, 87, 101, 104, 103.5, 103.5])
        edge = np.where(ang > 96, curve([[90, 103.5], [96, 103.5], [107, 111], [121, 125], [142, 136.5], [162, 140], [180, 141]], np.maximum(ang, 90))[:, 0], edge)
    edge = edge + 0 * (1 - np.abs(2 * ((ang / 10.5) % 1) - 1)) * smooth(ang, 56, 64)  # it ends in points too
    g = np.minimum(edge - r, 6)
    n = normals(v, f)
    v, w_, f = cut_along(v, np.concatenate([uv, n, g[:, None]], 1), f, g)
    uv, n, rim = w_[:, :2], unit(w_[:, 2:5]), w_[:, 5]
    # Its front lies back on the forehead, behind the fringe.
    o, r, z = np.abs(off(v)), row(v), zed(v)
    brow_ = np.interp(o, [0, 16, 22, 28, 34, 38, 41, 46], TEMPLE) - 2.5 - 7 * (1 - smooth(r, 72, 97)) * smooth(o, 18, 32)
    v[:, 2] += np.maximum(brow_ - z, 0) * smooth(r, 52, 66) * (z < 604) * S
    n = unit(normals(v, f) * 0.5 + n * 0.5)
    head = lambda k: Weights(rig, k).add("Bip_C_Head", 1.0).done()
    chart("crown", 700, 420, crown)
    put("crown", v, f, uv, "crown", head(len(v)), "hair", n=n, extra=dict(edge=rim))
    chart("inside", 64, 64, lambda q: np.repeat(HAIR_LOW[None] * 0.8, len(q.uv), 0))
    put("inside", v - n * 0.0012, f[:, ::-1], uv, "inside", head(len(v)), "under" if BASE else "liner", n=-n, keep=700)

    def lay(name, hold=None, thick=0.2, gloss=True, geo=None, keep=170, nv=17):
        """A lock as a leaf that wraps the head: its middle stands up, its edges lie down on what is under it."""
        p, w, T, N, B, t, long_ = geo or spine(name, nv)
        nv, x = len(p), np.linspace(-1, 1, 9)
        low_ = float(name.startswith(('nape', 'behind', 'back', 'over')))
        round_ = 52 * S
        rise = w[:, None] * thick * (1 - np.abs(x[None]) ** 2.2) - (w[:, None] * x[None]) ** 2 / (2 * round_)
        over = p[:, None] + B[:, None] * (w[:, None] * x)[..., None] + N[:, None] * rise[..., None]
        y = np.linspace(1, -1, 5)
        low = -(w[:, None] * y[None]) ** 2 / (2 * round_) - w[:, None] * 0.05 * (1 - y[None] ** 2)
        under = p[:, None] + B[:, None] * (w[:, None] * y)[..., None] + N[:, None] * low[..., None]
        v = np.concatenate([over.reshape(-1, 3), under.reshape(-1, 3)])
        f = np.concatenate([quads(9, nv), quads(5, nv) + 9 * nv])
        f = outward(v, f, np.concatenate([np.repeat((p - N * w[:, None] * 0.02)[:, None], 9, 1).reshape(-1, 3), np.repeat((p + N * w[:, None] * 0.3)[:, None], 5, 1).reshape(-1, 3)])[f].mean(1))
        g = grid_uv(9, nv)  # toward its point a lock samples the middle of its chart only, or its neighbours shimmer through
        g[:, 0] = 0.5 + (g[:, 0] - 0.5) * np.clip(np.repeat(w / w.max(), 9) / 0.3, 0.06, 1)
        uv = np.concatenate([g, np.stack([np.full(5 * nv, 0.001 if low_ else 0.04), np.repeat(np.linspace(0, 1, nv), 5)], 1)])
        chart(f"lock_{name}", int(np.clip(w.max() / S * 9, 60, 200)), int(np.clip(long_ * 3.4, 80, 460)), lock_paint(sum(map(ord, name)), gloss, under=low_))
        n = unit(normals(v, f) * 0.4 + np.concatenate([np.repeat(N, 9, 0), np.repeat(N, 5, 0)]) * 0.6)
        put(f"lock_{name}", v, f, uv, f"lock_{name}", head(len(v)) if hold is None else hold(np.concatenate([t.repeat(9), t.repeat(5)]), v), "hair", n=n, keep=keep)

    if CUT == "samurai":  # a full tail that stands off the crown and falls behind
        lifted = lambda o, r, z: XYZ(o, up_(np.asarray(r, float)), z)
        joints = rig.chain("LongHair_T_", [lifted(0, r_, z_) for r_, z_ in ((44, 688), (74, 703), (108, 706), (142, 699))], "Bip_C_Head")
        swings = lambda _t, v: rig.column(joints, "Bip_C_Head", np.interp(np.where(zed(v) < 676, 20, row(v)), [40, 66, 96, 130], np.arange(4)), Weights(rig, len(v)), np.ones(len(v))).done()
        a_, b_ = np.meshgrid(np.linspace(0, math.tau, 25), np.linspace(0, math.tau, 9))
        way = unit(P(0, 0.62, 0.78))
        c = np.cos(a_)[..., None] * P(1, 0, 0) + np.sin(a_)[..., None] * np.cross(way, P(1, 0, 0))
        cen = lifted(0, 39, 645)
        v = (cen + (c * (7.4 + 1.6 * np.cos(b_))[..., None] + way * (4.2 * np.sin(b_))[..., None]) * S).reshape(-1, 3)
        chart("band", 96, 32, lambda q: np.repeat(STRAP[None], len(q.uv), 0))
        put("band", v, outward(v, quads(25, 9), (cen + c * 7.4 * S).reshape(-1, 3)[quads(25, 9)].mean(1)), grid_uv(25, 9), "band", head(len(v)), "cloth")
        for i, pts in enumerate(([(0, 44, 639, 5, 5), (0, 34, 651, 7.5, 7), (0, 28, 666, 11, 9), (0, 33, 684, 14.5, 10.5), (0, 56, 700, 17, 11), (0, 92, 706, 17, 10.5), (0, 128, 702, 13.5, 8.5), (-1, 158, 694, 7.5, 5), (-2, 182, 687, 0.3, 0.3)],
                                 [(4, 40, 644, 2, 2), (9, 27, 662, 5, 4), (14, 34, 686, 7, 5), (17, 64, 703, 7.6, 5), (17.5, 100, 706, 6.6, 4.4), (17, 132, 699, 4, 3), (20, 156, 694, 0.3, 0.3)],
                                 [(-4, 40, 644, 2, 2), (-9, 27, 663, 5, 4), (-14, 36, 688, 7, 5), (-17, 68, 704, 7.6, 5), (-17, 106, 706, 6.6, 4.4), (-14.5, 142, 699, 4, 3), (-16, 168, 692, 0.3, 0.3)],
                                 [(0, 36, 648, 2, 2), (1, 21, 664, 5.5, 3.6), (3, 24, 686, 8, 4.4), (5, 50, 708, 8.6, 4.6), (4, 90, 716, 7.6, 4.2), (2, 130, 711, 5, 3), (5, 164, 703, 0.3, 0.3)],
                                 [(0, 40, 646, 2, 2), (-3, 22, 666, 4, 3), (-7, 28, 690, 5.4, 3.6), (-9, 58, 710, 5.6, 3.6), (-8, 92, 717, 4.4, 3), (-11, 120, 718, 0.3, 0.3)])):
            v, f, uv, t = tress(lifted, pts, (0, 90, 640), 12, 34)
            chart(f"tail{i}", 170, 420, lock_paint(70 + i, gloss=False))
            put(f"tail{i}", v, f, uv, f"tail{i}", swings(t, v), "hair")
    if CUT == "tied":  # the tail swings from its band
        joints = rig.chain("LongHair_T_", [XYZ(0, r_, z_) for r_, z_ in ((100, 684), (130, 690), (165, 686), (200, 680))], "Bip_C_Head")
        swings = lambda _t, v: rig.column(joints, "Bip_C_Head", np.interp(row(v), [98, 118, 150, 185], np.arange(4)), Weights(rig, len(v)), np.ones(len(v))).done()
        a_, b_ = np.meshgrid(np.linspace(0, math.tau, 21), np.linspace(0, math.tau, 8))
        c = np.cos(a_)[..., None] * P(1, 0, 0) + np.sin(a_)[..., None] * unit(P(0, 1, 0.25))
        way = unit(P(0, -0.25, 1))
        cen = XYZ(0, 93.5, 671.5)
        v = (cen + (c * (6.4 + 1.5 * np.cos(b_))[..., None] + way * (3.0 * np.sin(b_))[..., None]) * S).reshape(-1, 3)
        chart("band", 96, 32, lambda q: np.repeat(STRAP[None], len(q.uv), 0))
        put("band", v, outward(v, quads(21, 8), (cen + c * 6.4 * S).reshape(-1, 3)[quads(21, 8)].mean(1)), grid_uv(21, 8), "band", head(len(v)), "cloth")
        for i, pts in enumerate(([(0, 92, 668, 4, 4), (0, 95, 682, 7, 5.6), (0, 112, 693, 9.4, 6.6), (1, 146, 692, 9.6, 6.2), (0, 182, 685, 7.6, 5), (-1, 214, 678, 4.4, 3.2), (-3, 240, 672, 0.3, 0.3)],
                                 [(3, 92, 668, 2, 2), (6, 99, 684, 4.6, 3.6), (9.5, 122, 692, 5.6, 4.2), (10, 154, 688, 5, 3.6), (8, 184, 681, 2.8, 2.2), (9, 208, 676, 0.3, 0.3)],
                                 [(-3, 92, 668, 2, 2), (-6, 98, 684, 4.6, 3.6), (-9, 120, 693, 5.6, 4.2), (-9.5, 148, 690, 5, 3.6), (-9, 174, 684, 2.8, 2.2), (-11, 194, 680, 0.3, 0.3)],
                                 [(0, 95, 670, 2, 2), (1, 105, 688, 4.6, 3), (2, 132, 697, 5.4, 3.4), (3, 168, 692, 4.4, 2.8), (2, 200, 684, 2.4, 1.8), (4, 224, 678, 0.3, 0.3)])):
            v, f, uv, t = tress(XYZ, pts, (0, float(np.mean([q[1] for q in pts])), 640), 10, 30)
            chart(f"tail{i}", 150, 420, lock_paint(70 + i, gloss=False))
            put(f"tail{i}", v, f, uv, f"tail{i}", swings(t, v), "hair")
    for name in LOCKS:
        if CUT == "buzz":
            lay(name, thick=0.26, nv=8, keep=60, gloss=sum(map(ord, name)) % 5 == 0)
            continue
        lay(name, gloss=CUT != "a" or name in GLOSSY, thick=0.08 if CUT in ("tied", "back", "samurai") and name.startswith(("up", "tm")) else 0.2)


# ---------------------------------------------------------------- collar, belt, skirts, cape, shoulders, cuffs, shoes


def rings(table, rows, nu, sign=1, square=1.0):
    t = curve(table, np.asarray(rows, float))
    if t.shape[1] == 3:
        t = np.concatenate([np.zeros((len(t), 1)), t], 1)
    a = np.linspace(0, math.tau, nu + 1)
    e = 1 / np.broadcast_to(square, (len(t),))[:, None]
    sx, cz = np.sign(np.sin(a)) * np.abs(np.sin(a)) ** e, np.sign(np.cos(a)) * np.abs(np.cos(a)) ** e
    m, h = (t[:, 2] + t[:, 3]) / 2, (t[:, 3] - t[:, 2]) / 2
    return XYZ(sign * (t[:, 0, None] + t[:, 1, None] * sx), np.asarray(rows, float)[:, None], m[:, None] - h[:, None] * cz)


def around(name, v, chart_, w, mat="cloth", extra=None, cen=None, n=None, keep=False):
    nv, nu = v.shape[:2]
    cen = np.repeat(v[:, :-1].mean(1), nu, 0) if cen is None else cen
    p = v.reshape(-1, 3)
    f = outward(p, quads(nu, nv), cen[quads(nu, nv)].mean(1))
    put(name, p, f, grid_uv(nu, nv), chart_, w(p), mat, n=n, extra=extra, keep=keep)


def collars(bv, bw, arm):
    hold = lambda p: (lambda w, k: (w.add("Bip_C_Neck", k), w)[1])(near(rig, p, bv, bw, 8, (arm < 0.05) & (row(bv) > 186)), 0.35 * smooth(row(p), 186, 160)).done()

    def stand(name, open_, top, low, half, front, back, thick, paint, mat="cloth", prof=None, folded=False):
        """A collar that stands: open in front by `open_` px, its upper and lower edge rows by the turn round the neck."""
        prof = prof or [(0.0, 0.0), (0.25, 0.0), (0.5, 0.0), (0.75, 0.0), (0.97, 0.0), (1.0, -0.4), (1.0, -thick + 0.4), (0.97, -thick), (0.6, -thick), (0.0, -thick)]
        a0 = math.asin(open_ / half(1.0))
        a = np.linspace(a0, math.tau - a0, 61)
        turn_ = np.degrees(np.minimum(a, math.tau - a))
        thin = np.minimum(1, np.minimum(a - a0, math.tau - a0 - a) / 0.05)
        v, h_ = [], []
        for h, d in prof:
            r = np.interp(turn_, *top) * h + np.interp(turn_, *low) * (1 - h)
            w, m, dp = half(h) + d * thin, (front(h) + back(h)) / 2, (back(h) - front(h)) / 2 + d * thin
            v.append(XYZ(w * np.sin(a), r, m - dp * np.cos(a))); h_.append(r)
        v = np.stack(v)
        nv, nu = v.shape[:2]
        p = v.reshape(-1, 3)
        f = quads(nu, nv)
        cen = np.repeat(P(0, 0, Z((front(0.5) + back(0.5)) / 2))[None], len(f), 0)
        q = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]])
        outer = f.min(1) >= nu * 5 if folded else f.max(1) < nu * 5  # folded down, it is the later rows that show
        c_ = p[f].mean(1) - cen
        c_[:, 1] = 0
        if (q[outer] * c_[outer]).sum() < 0:
            f = f[:, ::-1]
        edge = np.minimum(a - a0, math.tau - a0 - a) * half(1.0)
        extra = dict(h=np.repeat([x for x, _ in prof], nu), inn=np.repeat([float(i < 3 if folded else i > 5) for i in range(nv)], nu), e=np.tile(edge, nv), high=np.tile(np.interp(turn_, *low) - np.interp(turn_, *top), nv))
        chart(name, 760, 150, paint)
        put(name, p, f, grid_uv(nu, nv), name, hold(p), mat, extra=extra)

    def outer(q):
        c = mixed(COLLAR, COLLAR * 1.18, smooth(-q.n[:, 0] * 0.6 - q.n[:, 2], 0.4, 0.55) * 0.6)
        c = mixed(c, COLLAR * 0.7, q.inn * 0.8)
        c = mixed(c, INK, line(q.e - 2.4, 0.3) * 0.5 * (1 - q.inn))
        return mixed(c, INK, (1 - smooth(np.minimum(q.e, np.minimum(q.h, 1.02 - q.h) * q.high), 0.2, 0.7)) * 0.9)

    def inner(q):
        c = np.repeat(JACKET[None] * 0.97, len(q.h), 0)
        c = mixed(c, JACKET_LOW, 0.7 * smooth(q.e, 15, 16.5))
        d = np.minimum((1.0 - q.h) * q.high, q.e)
        c = mixed(c, INK, line(d - 5.8, 0.55))
        c = mixed(c, mixed(TRIM, TRIM_LOW, 0.7 * smooth(q.e, 12, 13)), 1 - smooth(d, 5.1, 5.5))
        return mixed(c, TRIM_LOW * 0.85, q.inn * 0.9)

    if BASE and not OWN:
        pass
    elif SEA and not OWN:  # an open collar, folded down
        def soft(q):
            c = np.repeat(SHIRT[None], len(q.h), 0) * lit(q, 0.12)[:, None]
            c = mixed(c, SHIRT_LOW, 0.7 * smooth(q.inn, 0.4, 0.6))
            return mixed(c, INK, (1 - smooth(np.minimum(q.e, 40), 0.2, 0.8)) * 0.85)

        stand("shirtcollar", 21, ([0, 40, 90, 180], [188, 184, 172, 166]), ([0, 32, 50, 90, 180], [214, 207, 198, 191, 189]), lambda h: 35 + 3 * (1 - h), lambda h: 577 + 2 * h, lambda h: 652 - 3 * h, 2.0, soft,
              prof=[(0.0, -1.5), (0.5, -0.6), (0.85, 0.0), (1.0, 0.8), (1.02, 1.8), (0.9, 2.9), (0.5, 4.2), (0.05, 5.6), (-0.25, 6.6), (-0.24, 5.6)], folded=True)
    else:
        stand("collar", 20.8, ([0, 35, 60, 90, 180], [156.5, 156.5, 158, 158.5, 154.5]), ([0, 35, 60, 90, 180], [197, 196, 188, 184, 186]), lambda h: 36 - 0.4 * h, lambda h: 580.5 + 0.5 * h, lambda h: 651 - 2 * h, 2.6, outer)
        stand("stand", 2.6, ([0, 20, 60, 180], [170, 169.5, 166, 160]), ([0, 40, 60, 180], [201, 198, 192, 186]), lambda h: 31 - 2.2 * h, lambda h: 575.5 + 3.5 * h, lambda h: 645 - 1.5 * h, 1.6, inner)
        # In the collar's slit one saw the ragged border between neck and jacket: a clean piece of throat before it.
        a_, r2 = np.meshgrid(np.linspace(-0.2, 0.2, 9), np.linspace(168, 186, 7))
        t_ = curve(TRUNK, r2.ravel()).reshape(*r2.shape, 3)
        v = XYZ(t_[..., 0] * np.sin(a_), r2, (t_[..., 1] + t_[..., 2]) / 2 - ((t_[..., 2] - t_[..., 1]) / 2 + 1.2) * np.cos(a_)).reshape(-1, 3)
        chart("throat", 32, 32, lambda q: np.repeat(NECK[None], len(q.uv), 0))
        put("throat", v, outward(v, quads(9, 7), P(0, Y(175), Z(613))), grid_uv(9, 7), "throat", hold(v), "skin", n=unit(v - P(0, 1, 0) * v[:, 1:2] - P(0, 0, Z(613)) + P(0, 0.016, 0)), keep=True)
    # The neck runs on up behind the jaw and under the hair.
    if BASE:  # as round as his own neck where the two meet
        m = bv[(np.abs(row(bv) - 165) < 4) & (np.abs(off(bv)) < 40) & (arm < 0.1)]
        meet = [np.abs(off(m)).max(), zed(m).min(), zed(m).max()]
        print("neck meets", meet)
    ro = np.linspace(112, 170 if BASE else 184 if SEA else 174, 16)
    low_ = [[162, 22.6, 589.4, 636.8], [170, 24.4, 586.2, 639.8], [176, 24.8, 585.2, 641.6], [184, 22, 589, 640]] if SEA and not BASE else [[162, *meet], [166, meet[0] - 0.3, meet[1] + 0.3, meet[2] - 0.3], [170, meet[0] - 2, meet[1] + 2, meet[2] - 2], [184, 18, 596, 632]] if BASE else [[162, 22.4, 590, 636.4], [174, 22.4, 588.5, 636.4]]  # no collar hides where it meets the chest
    v = rings([[112, 32, 596, 648], [122, 30.6, 598, 645.5], [132, 28.6, 600, 642.5], [142, 26, 599, 639.6], [152, 23.8, 594, 637.4], *low_], ro, 48)

    chart("nape", 900, 340, throat_)
    around("nape", v, "nape", lambda p: Weights(rig, len(p)).add("Bip_C_Head", 1 - smooth(row(p), 138, 168)).add("Bip_C_Neck", smooth(row(p), 138, 168) + 1e-6).done(), "skin", n=unit(np.stack([v.reshape(-1, 3)[:, 0], np.full(v.reshape(-1, 3).shape[0], 0.016), v.reshape(-1, 3)[:, 2] - Z(616)], 1)), keep=900)


def belt(bv, bw, arm):
    hold = lambda p: near(rig, p, bv, bw, 8, arm < 0.05).done()
    tab = [[380, 70, 546.5, 650], [384, 71.5, 545.6, 651.5], [397, 73.8, 544, 655], [411, 77, 542.4, 659.5]]
    prof = [(382.6, -3), (383.2, 0.6), (385, 1.8), (397, 2.2), (408.4, 1.8), (410.2, 0.6), (410.6, -3)]
    v = rings(tab, [r for r, _ in prof], 64, square=1.3)
    o = unit((v - P(0, 0, Z(600))) * P(1, 0, 1))
    v = v + o * np.array([k for _, k in prof])[:, None, None] * S

    def paint(q):
        r = np.interp(q.uv[:, 1] * (len(prof) - 1), np.arange(len(prof)), [r for r, _ in prof])
        c = np.repeat(BLACK[None], len(r), 0) * lit(q, 0.14)[:, None]
        c = mixed(c, BLACK_LIT, line(r - 385.6, 0.7) * 0.7)
        c = mixed(c, SHOE_LOW, smooth(r, 402, 403) * 0.6)
        a = np.abs(off(q.p))
        c = mixed(c, INK, line(a - 48, 0.5) * (q.n[:, 2] < 0.1) * 0.8)
        return mixed(c, INK, smooth(np.abs(r - 396.7), 12.6, 13.2) * 0.8)

    chart("belt", 1100, 110, paint)
    around("belt", v, "belt", hold)
    prof3 = [(0.01, 7.4), (8, 7.0), (12.6, 6.0), (14.0, 5.2), (14.8, 5.6), (16.6, 5.2), (17.2, 3.6), (17.4, -2)]
    a = np.linspace(0, math.tau, 41)
    v = np.stack([XYZ(k * np.sin(a), 397 - k * np.cos(a) * 0.96, 544.5 - h) for k, h in prof3])
    p = v.reshape(-1, 3)

    def disc(q):
        x, y = off(q.p), row(q.p) - 397
        k = np.hypot(x, y)
        c = mixed(SILVER, SILVER_LIT, smooth(-(x * 0.5 + y), 1.0, 1.8) * 0.7)
        c = mixed(c, SILVER_LOW, smooth(x * 0.35 + y, 8.2, 9.0) * 0.55)
        c = mixed(c, SILVER_LIT, (1 - smooth(np.hypot((x + 5) / 3.4, (y + 6) / 1.8), 0.85, 1.1)))
        c = halo(c, x, y, 6.0, SILVER_LOW * 0.62, SILVER_LOW)
        c = mixed(c, SILVER_LOW * 0.8, line(k - 13.9, 0.35) * 0.8)
        return mixed(c, INK, smooth(k, 16.4, 17.0))

    chart("buckle", 260, 260, disc)
    put("buckle", p, outward(p, quads(41, len(prof3)), P(0, Y(397), Z(566))), np.stack([off(p) / 36 + 0.5, (row(p) - 397) / 36 + 0.5], 1), "buckle", near(rig, np.repeat(XYZ(0, 397, 545)[None], len(p), 0), bv, bw, 8, arm < 0.05).done(), "metal")


def hem_white(c, d, wide, gap, thin, dark):
    """The coat's border: a broad white band at the edge, a dark gap, a thin white line. d: px from the edge."""
    c = mixed(c, INK, line(d - (wide + gap + thin / 2), thin / 2 + 0.45) * 0.55)
    c = mixed(c, TRIM, line(d - (wide + gap + thin / 2), thin / 2))
    c = mixed(c, INK, line(d - wide, 0.55) * 0.75)
    return mixed(c, TRIM, 1 - smooth(d, wide - 0.35, wide + 0.35))


# The coat's folds: across (0 the front edge, 200 the back one), row. From the hem up, and from the belt down between them.
COAT_FOLDS = [[(20, 860), (52, 860), (43, 730), (34, 590), (29, 486), (26, 610), (23, 740)], [(76, 860), (122, 860), (112, 760), (106, 640), (97, 520), (91, 436), (90, 560), (83, 700)], [(148, 860), (178, 860), (169, 730), (160, 600), (150, 470), (147, 600), (147, 740)],
              [(36, 408), (54, 408), (48, 470), (45, 560), (41, 480)], [(118, 408), (142, 408), (133, 480), (127, 600), (122, 480)], [(172, 408), (190, 408), (183, 480), (180, 580), (176, 480)]]
COAT_DEEPS = [[(24, 860), (36, 860), (33, 760), (29, 640), (26, 750)], [(84, 860), (103, 860), (98, 760), (93, 620), (88, 740)], [(153, 860), (165, 860), (160, 760), (153, 640), (152, 750)]]
COAT_LIGHTS = [[(54, 860), (72, 860), (70, 740), (60, 560), (56, 720)], [(125, 860), (143, 860), (139, 720), (130, 540), (125, 700)], [(60, 408), (84, 408), (80, 500), (74, 590), (66, 500)]]


def skirts():
    # Few triangles, but the very same ones outside and in, or the lining shows through at a run.
    NU, NV = 25, 21
    k_, r_ = np.meshgrid(np.linspace(0, 1, NU), np.concatenate([np.linspace(404, 470, 5), np.linspace(494, HEM, NV - 5)]))

    def surface(k, r):
        xf, zf, xs, zs, xb, zb = curve(COATS, r).T
        m = 0.46
        a, b = np.clip(k / m, 0, 1) * math.pi / 2, np.clip((k - m) / (1 - m), 0, 1) * math.pi / 2
        e = 0.78 + 0.14 * np.maximum(smooth(r, 520, 680), 1 - smooth(r, 410, 440))
        x = np.where(k < m, xf + (xs - xf) * np.sin(a) ** e, xb + (xs - xb) * np.cos(b) ** e)
        z = np.where(k < m, zs - (zs - zf) * np.cos(a) ** e, zs + (zb - zs) * np.sin(b) ** e)
        slant = 0.42 * (k < m) * smooth(r, 580, 700)  # the front turns its corner on a slant
        x, z = x + (xf + (xs - xf) * k / m - x) * slant, z + (zf + (zs - zf) * k / m - z) * slant
        d = 1.7 * smooth(r, 480, 820) * np.sin(k * math.tau * 3.5 + 0.8)
        return x + d * np.sin(np.pi * k), z - d * np.cos(np.pi * k), r - 11.5 * np.sin(np.pi * np.clip(k * 1.04, 0, 1)) ** 0.8 * smooth(r, 560, HEM)

    cols = np.linspace(0.03, 0.97, 5)
    down = tuple(470 + (HEM - 470) * k for k in (0, 0.25, 0.5, 0.75, 0.98))
    KNOTS, HOLD = [408, 450, 500] + [470 + (HEM - 470) * k for k in (0.375, 0.625, 0.87)], [0, 1, 2, 3, 4, 5]

    def border(c, q, dark):
        c = np.where((q.back < 14)[:, None], mixed(mixed(c, INK, line(q.back - q.slit, 0.55) * (q.slit > 0.8) * 0.75), TRIM, (1 - smooth(q.back - q.slit, -0.35, 0.35)) * (q.slit > 0.3)), c)
        h = HEM - q.r
        # Both borders meet at the corner: lines cross, bands join.
        thin = np.maximum(line(h - 22.6, 1.7), line(q.front - 11.6, 1.5))
        c = mixed(c, INK, np.maximum(line(h - 22.6, 2.2), line(q.front - 11.6, 2.0)) * 0.6)
        c = mixed(c, TRIM, thin)
        wide = np.minimum(h - 12.8, q.front - 7.2)
        c = mixed(c, INK, line(wide, 0.6) * 0.8)
        return mixed(c, TRIM, 1 - smooth(wide, -0.35, 0.35))

    def paint(q):
        k, r = q.uv[:, 0], q.r
        c = np.repeat(COAT[None], len(k), 0)
        w = k * 200
        c = cut_folds(c, w, r, COAT_LIGHTS, COAT_LIT, 0.85)
        c = cut_folds(c, w, r, COAT_FOLDS, COAT_LOW * 0.96)
        c = cut_folds(c, w, r, COAT_DEEPS, COAT_DEEP)
        c = mixed(c, COAT_LOW * 0.75, 1 - smooth(r, 413, 416))  # the belt's shade
        c = mixed(c, INK, line(q.back, 0.5) * (r < 545) * 0.8)
        c = border(c, q, COAT)
        c = mixed(c, TRIM_LOW, 0.55 * (c.min(1) > 180) * smooth(np.max([inside(f, k * 200, np.minimum(r, 846)) for f in COAT_FOLDS], 0), -0.35, 0.35))
        return c

    def lining(q):
        c = mixed(LINING, LINING_LOW, smooth(q.r, 640, 430) * 0.8)
        c = mixed(c, LINING_LOW, 0.5 * smooth(np.sin(q.uv[:, 0] * 22 + 0.6), 0.2, 0.5))
        h = HEM - q.r
        c = mixed(c, LINING_LOW * 0.8, line(h - 17, 4.0) * 0.8)
        return mixed(c, mixed(LINING, TRIM, 0.45), 1 - smooth(np.minimum(h - 12, q.front - 7), -0.4, 0.4))

    chart("coat", 1150, 1080, paint)
    chart("lining", 260, 460, lining)
    ends = {}
    for s, sg in (("L", 1), ("R", -1)):
        x, z, r = surface(k_.ravel(), r_.ravel())
        v = XYZ(sg * x, r, z)
        f = outward(v, quads(NU, NV), np.stack([np.zeros(2 * (NU - 1) * (NV - 1)), v[quads(NU, NV)][..., 1].mean(1), np.full(2 * (NU - 1) * (NV - 1), Z(610))], 1))
        n = normals(v, f)
        run = np.concatenate([np.zeros((NV, 1)), np.cumsum(np.linalg.norm(np.diff(v.reshape(NV, NU, 3), axis=1), axis=-1), 1)], 1) / S
        extra = dict(r=r_.ravel(), front=run.ravel(), back=(run[:, -1:] - run).ravel(), slit=np.interp(r_.ravel(), [540, 600, HEM], [0, 3.6, 8.5]))
        names = []
        for i, q in enumerate(cols):
            pts = [surface(np.array([q]), np.array([float(ro)])) for ro in down]
            # Each hangs from a bone at the hip that the game slides aside when he raises the thigh (OpenCoat.ts).
            flap = rig.chain(f"Flap_{s}{i}_", [XYZ(sg * a[0], c[0], b[0]) for a, b, c in [surface(np.array([q]), np.array([436.0]))]], "Bip_C_Hips")
            names.append(flap + rig.chain(f"Coat_{s}{i}_", [XYZ(sg * a[0], c[0], b[0]) for a, b, c in pts], flap[0]))
        ends[s] = names
        w = Weights(rig, len(v))
        d, g = np.interp(r_.ravel(), KNOTS, HOLD), np.interp(k_.ravel(), cols, np.arange(5))
        for i in range(5):
            rig.column(names[i], "Bip_C_Hips", d, w, np.clip(1 - np.abs(g - i), 0, 1))
        ww = w.done()
        uv = np.stack([k_.ravel(), (r_.ravel() - 404) / (HEM - 404)], 1)
        put("coat" + s, v, f, uv, "coat", ww, n=n, extra=extra, keep=True)
        deep = 0.0004 + 0.0026 * smooth(np.minimum(np.minimum(extra["front"], extra["back"]), HEM - r_.ravel()), 0, 4)
        put("lining" + s, v - n * deep[:, None], f[:, ::-1], uv, "lining", ww, "liner", n=-n, extra=extra, keep=True)

    # From the side the sheets show the far skirt's front before the near one's, whichever side one stands on: cloth that only its inside shows.
    def inner(q):
        u = q.uv[:, 0]
        c = mixed(COAT_LOW, LINING, smooth(u, 0.42, 0.44) * smooth(q.r, 640, 650))
        c = mixed(c, LINING_LOW, 0.4 * smooth(np.sin(q.r * 0.02 + u * 5), 0.5, 0.8))
        h = HEM - q.r
        c = mixed(c, mixed(LINING, TRIM, 0.45), np.maximum(1 - smooth(h - 12, -0.4, 0.4), smooth(q.w * (1 - u) - 6, 0.4, -0.4)))
        return mixed(c, mixed(LINING, TRIM, 0.45), line(h - 21, 1.4) * (u > 0.4))

    chart("inner", 160, 460, inner)
    ro, u = np.linspace(414, HEM, 24), np.linspace(0, 1, 5)
    x, z, _ = surface(np.zeros(len(ro)), ro)
    ahead = np.interp(ro, [414, 500, 700, 853], [1.5, 9, 31, 47])
    for s, sg in (("L", 1), ("R", -1)):
        v = XYZ(sg * (x[:, None] - 1.0 * u), ro[:, None], z[:, None] + 1.5 - (ahead + 1.5)[:, None] * u).reshape(-1, 3)
        f = quads(len(u), len(ro))
        inward = np.cross(v[f[0, 1]] - v[f[0, 0]], v[f[0, 2]] - v[f[0, 0]])[0] * sg > 0
        w = rig.column(ends[s][0], "Bip_C_Hips", np.interp(row(v), KNOTS, HOLD))
        put("inner" + s, v, f if inward else f[:, ::-1], grid_uv(len(u), len(ro)), "inner", w.done(), "liner", n=np.repeat(P(sg, 0, 0)[None], len(v), 0), extra=dict(r=row(v), w=np.repeat(ahead + 1.5, len(u))), keep=60)


# The cape's: across (-100 to 100, + his left), row.
CAPE_FOLDS = [[(-88, 770), (-62, 770), (-66, 640), (-72, 480), (-79, 350), (-80, 520), (-84, 660)], [(-44, 770), (-12, 770), (-20, 640), (-27, 470), (-32, 300), (-36, 480), (-41, 640)], [(8, 770), (30, 770), (27, 650), (20, 500), (13, 390), (10, 540)], [(48, 770), (80, 770), (76, 640), (69, 480), (60, 330), (54, 500), (50, 640)],
              [(-64, 184), (-40, 184), (-48, 280), (-54, 400), (-58, 290)], [(-6, 184), (20, 184), (10, 290), (2, 440), (-2, 300)], [(62, 184), (86, 184), (84, 280), (82, 420), (74, 290)]]
CAPE_DEEPS = [[(-82, 770), (-71, 770), (-74, 640), (-78, 500), (-80, 640)], [(-38, 770), (-23, 770), (-28, 620), (-32, 460), (-36, 610)], [(55, 770), (69, 770), (66, 640), (61, 490), (57, 630)]]
CAPE_LIGHTS = [[(-60, 770), (-47, 770), (-46, 640), (-52, 460), (-59, 620)], [(-9, 770), (5, 770), (4, 640), (-4, 480), (-10, 630)], [(33, 770), (46, 770), (45, 640), (38, 470), (33, 620)]]


def cape(bv, bw, arm):
    NU, NV = 25, 31
    u_, r_ = np.meshgrid(np.linspace(-1, 1, NU), np.concatenate([np.linspace(185, 240, 6), np.linspace(262, 500, 9), np.linspace(520, 700, 7), np.linspace(712, 760, 9)]))

    def surface(u, r):
        w, zm, ze = curve(CAPE, r).T
        d = 2.0 * smooth(r, 230, 420) * np.sin(u * math.pi * 3.6 + 0.4)
        return u * w, zm - (zm - ze) * np.abs(u) ** 2.3 + d * (1 - 0.4 * u * u), r

    x, z, r = surface(u_.ravel(), r_.ravel())
    hem = np.interp(x, *np.array(CAPE_HEM, float).T) - r
    slit = -np.max([inside(p, x, r) for p in CAPE_SLITS], 0)
    side = curve(CAPE, r)[:, 0] - np.abs(x)
    v = XYZ(x, r, z)
    f = quads(NU, NV)
    f = outward(v, f, np.repeat(P(0, Y(450), Z(560))[None], len(f), 0))
    n = normals(v, f)
    e = np.stack([u_.ravel(), r, hem, slit, side, *n.T, x], 1)
    # The hem, then one slit after the other: each cut is a clean line.
    v, e, f = cut_along(v, e, f, np.interp(e[:, 8], *np.array(CAPE_HEM, float).T) - e[:, 1])
    for s_ in CAPE_SLITS:
        v, e, f = cut_along(v, e, f, np.clip(-inside(s_, e[:, 8], e[:, 1]), -40, 40))
    u, r, hem, slit, side, n, x = e[:, 0], e[:, 1], e[:, 2], e[:, 3], e[:, 4], unit(e[:, 5:8]), e[:, 8]
    cols, down = np.linspace(-0.95, 0.95, 5), (232, 316, 400, 484, 568, 650, 722)
    knots = (212, 262, 346, 430, 514, 598, 680)
    names = [rig.chain(f"CoatCape{i}_", [XYZ(*(lambda a, b, c: (a[0], c[0], b[0]))(*surface(np.array([q]), np.array([float(ro)])))) for ro in down], "Bip_C_UpperChest") for i, q in enumerate(cols)]
    w = Weights(rig, len(v))
    d, g_ = np.interp(r, knots, np.arange(7)), np.interp(u, cols, np.arange(5))
    for i in range(5):
        rig.column(names[i], "Bip_C_UpperChest", d, w, np.clip(1 - np.abs(g_ - i), 0, 1))
    k = smooth(r, 200, 222)[:, None]
    w.w = near(rig, v, bv, bw, 10, arm < 0.05).w * (1 - k) + w.w * k
    ww = w.done()

    def paint(q):
        u, r = q.u, q.r
        c = np.repeat(COAT[None] * 1.04, len(u), 0)
        c = cut_folds(c, u * 100, r, CAPE_LIGHTS, COAT_LIT, 0.85)
        c = cut_folds(c, u * 100, r, CAPE_FOLDS, COAT_LOW * 0.96)
        c = cut_folds(c, u * 100, r, CAPE_DEEPS, COAT_DEEP)
        c = mixed(c, COAT_LOW * 0.8, 0.8 * (1 - smooth(r, 188, 192)))
        # White down both sides and round the tails; one side of each slit has it broad.
        on = smooth(r, 192, 198)
        gap = -np.max([inside(p, q.x, r) for p in CAPE_SLITS], 0)
        c = mixed(c, TRIM, line(q.side - 7.4, 1.2) * on)
        c = mixed(c, TRIM, line(q.hem - 23, 1.9) * (gap > 2.4) * (q.side > 5))
        broad = np.minimum(np.minimum(q.hem - 14.5, q.side - 3.2), np.where((q.x < 24.5 + 7.5 * (r - 520) / 270) & (q.x > 0) | (q.x < -20) & (q.x > -33.2), gap - 3.8, 9))
        broad = np.where(r < 194, 9, broad)
        c = mixed(c, INK, line(broad, 0.6) * 0.8)
        c = mixed(c, TRIM, 1 - smooth(broad, -0.35, 0.35))
        return mixed(c, TRIM_LOW, 0.5 * (c.min(1) > 180) * smooth(np.max([inside(f, u * 100, r) for f in CAPE_FOLDS], 0), -0.35, 0.35))

    def lining(q):
        c = mixed(LINING, LINING_LOW, smooth(q.r, 640, 460) * 0.6)
        c = mixed(c, LINING_LOW, 0.55 * smooth(np.sin(q.u * 13 + 0.6), 0.3, 0.6))
        c = mixed(c, COAT, line(q.hem - 19, 3.6) * 0.9)
        return mixed(c, mixed(LINING, TRIM, 0.55), 1 - smooth(q.hem - 15, -0.4, 0.4))

    chart("cape", 760, 1180, paint)
    chart("capeinside", 240, 460, lining)
    uv = np.stack([(u + 1) / 2, (r - 185) / 575], 1)
    extra = dict(u=u, r=r, hem=hem, slit=slit, side=side, x=x)
    put("cape", v, f, uv, "cape", ww, n=n, extra=extra, keep=True)
    put("capeinside", v - n * (0.0004 + 0.0022 * smooth(np.minimum(np.minimum(hem, slit), side), 0, 4))[:, None], f[:, ::-1], uv, "capeinside", ww, "liner", n=-n, extra=extra, keep=True)


def shoulders():
    """The steel over each shoulder: part of a round, cut where the sheets cut it."""
    C, R = np.array([92.5, 245.0, 638.0]), np.array([52.0, 58.0, 44.0])
    a, b = np.meshgrid(np.linspace(-0.35, math.pi + 0.35, 49), np.linspace(-math.pi, math.pi, 97))
    inward = [[180, 82], [188, 84], [205, 88.5], [220, 92.5], [232, 96.5], [241, 101], [247, 105], [252, 112], [262, 124], [276, 142]]
    low = [[592, 246], [598, 249], [604, 250.5], [612, 255], [630, 267], [648, 277], [660, 268], [673, 259], [684, 254]]

    def made(shrunk):
        # Poles before and behind, so the outer edge runs smoothly.
        n = np.stack([np.cos(b), -np.sin(b), np.zeros_like(b)], -1) * np.sin(a)[..., None] + np.stack([np.zeros_like(a), np.zeros_like(a), -np.cos(a)], -1)
        return (C + n * (R - shrunk)).reshape(-1, 3)

    p = made(0.0)
    d_in = p[:, 0] - np.interp(p[:, 1], *np.array(inward).T)
    d_low = np.interp(p[:, 2], *np.array(low).T) - p[:, 1]
    g = np.minimum(d_in * 0.93, d_low * 0.85)
    q = made(2.0)
    f = quads(49, 97)

    def paint(q):
        o, r, z = np.abs(off(q.p)), row(q.p), zed(q.p)
        c = mixed(STEEL, STEEL_LIT, 0.55 * smooth((-(r - 222) * 0.6 + (o - 118) * 0.5), 14, 16) * (r < 232))
        shade = r - (252 - 0.35 * (o - 100) + 6 * np.cos((z - 640) / 26))
        c = mixed(c, STEEL_LOW, 0.8 * smooth(shade, -0.4, 0.4))
        c = mixed(c, STEEL_LOW * 0.8, line(q.edge - 4.0, 0.35) * 0.8)
        c = mixed(c, STEEL_LIT, 0.7 * (1 - smooth(q.edge, 2.8, 3.4)))
        c = halo(c, z - 638, r - 226, 9.0, SILVER_LIT * 0.97, STEEL_LOW * 0.7)
        for rz, rr in ((610, 236), (666, 238)):  # rivets
            k = np.hypot(z - rz, r - rr)
            c = mixed(c, INK, (1 - smooth(k, 3.0, 3.5)) * 0.8)
            c = mixed(c, mixed(STEEL_LIT, SILVER_LIT, smooth(-(z - rz) - (r - rr), 0.4, 1.4)), 1 - smooth(k, 2.3, 2.7))
        return mixed(c, INK, (1 - smooth(q.edge, 0.15, 0.7)) * 0.85)

    chart("steel", 620, 420, paint)
    chart("steelin", 48, 48, lambda q: np.repeat(STEEL_LOW[None] * 0.72, len(q.uv), 0))
    uv0 = np.stack([(b.ravel() + math.pi) / math.tau, (a.ravel() + 0.35) / (math.pi + 0.7)], 1)
    out_ = p - C
    for s, sg in (("L", 1), ("R", -1)):
        side = lambda t: XYZ(sg * t[:, 0], t[:, 1], t[:, 2])
        nn = unit(out_ / R**2) * P(-sg, -1, 1)
        for name, pts, way in (("steel", p, 1), ("steelin", q, -1)):
            vv, w_, ff = cut_along(side(pts), np.concatenate([uv0, nn, np.clip(g, -9, 9)[:, None]], 1), f, np.clip(g, -9, 9))
            ff = outward(vv, ff, side(C[None])[0])
            put(name + s, vv, ff if way > 0 else ff[:, ::-1], w_[:, :2], name, Weights(rig, len(vv)).add(f"Bip_{s}_UpperArm", 0.55).add(f"Bip_{s}_Shoulder", 0.45).done(), "steel" if way > 0 else "liner", n=unit(w_[:, 2:5]) * way, extra=dict(edge=w_[:, 5]))


def cuffs():
    top, end = np.array([140.0, 393, 652.5]), np.array([158.0, 463.5, 638.5])
    d = unit(end - top)
    e1 = unit(np.cross(d, [0, 0, 1.0]))
    e2 = np.cross(d, e1)
    L = np.linalg.norm(end - top)
    prof = [(0.12, -7.0, 1), (0.02, -3.4, 1), (0.0, -0.7, 1), (0.004, 0.0, 0), (0.09, 0.0, 0), (0.5, 0.0, 0), (0.91, 0.2, 0), (0.997, 0.4, 0), (1.0, -0.4, 1), (0.99, -2.6, 1), (0.88, -4.5, 1)]
    a = np.linspace(0, math.tau, 41)

    def paint(q):
        h = np.interp(q.uv[:, 1] * (len(prof) - 1), np.arange(len(prof)), [x for x, *_ in prof]) * L
        x = q.uv[:, 0]
        c = np.repeat(BLACK[None], len(h), 0) * lit(q, 0.16)[:, None]
        c = mixed(c, BLACK_LIT, 0.55 * line((x - 0.32) * 200 + 0.05 * h, 2.4, 0.5))
        c = mixed(c, SHOE_LOW, 0.6 * smooth(np.sin(x * math.tau + 0.4), 0.62, 0.68))
        e = np.minimum(h - 7.2, L - 6.8 - h)
        c = mixed(c, INK, line(e, 0.6) * 0.9)
        c = mixed(c, mixed(TRIM, TRIM_LOW, 0.8 * smooth(np.sin(x * math.tau + 0.4), 0.5, 0.56)), 1 - smooth(e, -0.35, 0.35))
        return mixed(c, mixed(TRIM_LOW, LINING, 0.5), smooth(q.inn, 0.35, 0.65))

    chart("cuff", 620, 300, paint)
    for s, sg in (("L", 1), ("R", -1)):
        pts = []
        for h, x, _ in prof:
            c = top + d * h * L
            ra, rb = 31.8 + (26 - 31.8) * h + x, 36 + (29.5 - 36) * h + x
            pts.append(c + (np.cos(a)[:, None] * e1 * ra + np.sin(a)[:, None] * e2 * rb))
        q = np.stack(pts)
        v = XYZ(sg * q[..., 0], q[..., 1], q[..., 2])
        nv, nu = v.shape[:2]
        p = v.reshape(-1, 3)
        f = quads(nu, nv)
        cen = np.stack([XYZ(sg * c[0], c[1], c[2]) for c in (top + d * h * L for h, *_ in prof)])
        mid = f.min(1) // nu == 5
        t = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]])
        if (t[mid] * (p[f[mid]].mean(1) - cen[5])).sum() < 0:
            f = f[:, ::-1]
        put("cuff" + s, p, f, grid_uv(nu, nv), "cuff", Weights(rig, len(p)).add(f"Bip_{s}_LowerArm", 1.0).done(), "cloth", extra=dict(inn=np.repeat([float(i) for *_, i in prof], nu)))


def shoes():
    #        row   half width, front, back: the upper, toes straight ahead
    UPPER = [[922, 15.5, 606, 650], [936, 17.5, 601, 652], [946, 18.6, 593, 653], [954, 19.6, 580, 653.6], [961, 20.6, 565, 654], [967, 21.4, 551, 654], [972, 22, 540, 654], [977, 22.5, 530.5, 654], [983, 22.9, 523, 654], [989, 23.1, 519.4, 654], [994, 23.2, 518.4, 654], [997, 23.2, 518.4, 654]]
    ro = np.array([924, 932, 940, 947, 953, 958, 963, 967, 971, 975, 979, 983, 987, 991, 995, 997])
    foot = lambda p, s: rig.POSED[f"Bip_{s}_Foot"] + (p - rig.POSED[f"Bip_{s}_Foot"]) @ rig.BEND[f"Bip_{s}_Foot"].T

    def upper(q):
        o, r, z = q.o - ANKLE[0], q.r, q.z
        c = np.repeat(SHOE[None], len(r), 0) * lit(q, 0.14)[:, None]
        c = mixed(c, SHOE_LIT, 0.8 * pen([(-13, 975), (0, 968.5), (13, 975)], o, r, 1.5, 0.6) * (z < 560))
        c = mixed(c, SHOE_LOW, 0.8 * smooth(r, 984, 987))
        cap = z - (552 + 0.045 * o * o)  # the toe's seam runs back along both sides
        c = mixed(c, INK, line(cap, 0.6) * (r < 984) * 0.8)
        strap = z - np.interp(r, [946, 975], [581, 591])  # the strap across
        c = mixed(c, SHOE_LIT * 0.86, line(strap, 6.0, 0.4) * (r < 976) * 0.8)
        c = mixed(c, INK, line(np.abs(strap) - 6.3, 0.5) * (r < 977) * 0.85)
        c = mixed(c, INK, line(r - np.interp(z, [600, 625, 655], [976, 962, 958]), 0.45) * (z > 600) * 0.7)
        return mixed(c, INK, line(o, 0.4) * (z > 648) * (r > 958) * 0.7)

    BEACH = SEA and not OWN
    if BEACH:  # canvas on a rope sole, cut low
        def upper(q):
            o, r, z = q.o - ANKLE[0], q.r, q.z
            c = np.repeat(CORD[None], len(r), 0) * lit(q, 0.14)[:, None]
            c = mixed(c, CORD * 0.8, 0.8 * smooth(r, 984, 987))
            c = mixed(c, SHIRT, smooth(z - (560 + 0.03 * o * o), -0.4, 0.4) * smooth(z, 636, 635))
            c = mixed(c, SHIRT_LOW, 0.7 * line(z - (560 + 0.03 * o * o), 0.5))
            c = mixed(c, SHIRT_LOW, 0.7 * line(z - 635.5, 0.5))
            return mixed(c, INK, 0.8 * (1 - smooth(r - np.interp(z, [560, 585, 610, 655], [957, 962, 960, 953]), 0.3, 1.0)))

    chart("shoe", 640, 300, upper)
    chart("sole", 128, 128, (lambda q: mixed(np.array([214.0, 186, 140]), np.array([170.0, 138, 96]), smooth(np.sin(q.uv[:, 0] * 260 + q.uv[:, 1] * 9), 0.1, 0.5) * 0.8)) if BEACH else lambda q: mixed(SHOE_LOW * 1.15, SHOE_LIT, 0.7 * smooth(np.abs(q.n[:, 1]), 0.75, 0.25) * smooth(q.uv[:, 1], 0.62, 0.35)))
    # Trouser legs that fall on them.
    hro = np.array([874, 882, 890, 898, 905, 910, 915, 920, 925, 930, 934, 939, 944, 949, 953, 957])

    def legging(q):
        r, z, d, nz = q.r, q.z, q.d, q.n[:, 2]
        fr = 1 - smooth(nz, -0.05, 0.2)
        c = mixed(TROUSER, TROUSER_LIT, 0.45 * smooth(q.n[:, 1] * 0.3 - nz * 0.5 + q.w * 0.55, 0.42, 0.5))
        for l, w_ in (([(14, 880), (2, 890), (-8, 908)], 1.2), ([(-22, 912), (0, 921), (18, 914)], 2.0), ([(-18, 930), (4, 925), (22, 932)], 1.6), ([(-10, 941), (6, 938), (20, 943)], 0.9)):
            c = mixed(c, TROUSER_LOW, 0.85 * fr * pen(l, d, r, w_, 0.4))
        for l, w_ in (([(606, 918), (622, 926), (640, 924)], 1.9), ([(626, 904), (638, 914), (648, 918)], 1.1), ([(600, 938), (620, 936), (642, 944)], 1.3)):
            c = mixed(c, TROUSER_LOW, 0.85 * smooth(np.abs(q.n[:, 0]), 0.6, 0.8) * pen(l, z, r, w_, 0.4))
        for l, w_ in (([(-20, 922), (0, 930), (20, 922)], 1.6), ([(-16, 940), (2, 936), (18, 942)], 1.0)):
            c = mixed(c, TROUSER_LOW, 0.85 * smooth(nz, 0.3, 0.5) * pen(l, d, r, w_, 0.4))
        return mixed(mixed(c, TROUSER_LOW * 0.7, q.inn), INK, line(r - 954.6, 0.3) * 0.7) * lit(q, 0.1)[:, None]

    chart("legging", 640, 260, legging)
    for s, sg in (("L", 1), ("R", -1)):
        held = lambda st, straight: (lambda leg, toe: Weights(rig, len(st)).add(f"Bip_{s}_LowerLeg", 1 - leg).add(f"Bip_{s}_Foot", leg - toe).add(f"Bip_{s}_ToeBase", toe).done())(smooth(straight[:, 1], 926, 950), smooth(-straight[:, 2], -580, -562) * smooth(straight[:, 1], 944, 966))
        x0 = ANKLE[0]

        def loaf(name, o_, r_, z_, chart_, extra=None, mat="cloth", keep=False):
            """A ring-built piece of the shoe, made straight ahead and then turned out with the foot."""
            nv, nu = o_.shape
            st = np.stack([o_.ravel(), r_.ravel(), z_.ravel()], 1)
            p = XYZ(sg * st[:, 0], st[:, 1], st[:, 2])
            f = outward(p, quads(nu, nv), np.repeat(p.reshape(nv, nu, 3)[:, :-1].mean(1), nu, 0)[quads(nu, nv)].mean(1))
            n = normals(p, f) @ rig.BEND[f"Bip_{s}_Foot"].T
            put(name + s, foot(p, s), f, grid_uv(nu, nv), chart_, held(p, st), mat, n=n, extra=dict(o=st[:, 0], r=st[:, 1], z=st[:, 2]), keep=keep)

        a = np.linspace(0, math.tau, 37)
        t = curve(UPPER, ro)
        e = 1 / np.interp(ro, [940, 985], [1.0, 1.22])[:, None]
        sx, cz = np.sign(np.sin(a)) * np.abs(np.sin(a)) ** e, np.sign(np.cos(a)) * np.abs(np.cos(a)) ** e
        z = (t[:, 1] + t[:, 2])[:, None] / 2 - (t[:, 2] - t[:, 1])[:, None] / 2 * cz
        waist = lambda z: 1 - 0.17 * smooth(z, 575, 612) + 0.05 * smooth(z, 622, 645)
        if BEACH:  # its rim: low over the instep and round the heel
            top_ = np.interp(z, [560, 585, 610, 655], [957, 962, 960, 953])
            ro_ = np.maximum(ro[:, None], top_)
        loaf("shoe", x0 + t[:, 0, None] * sx * waist(z), ro_ if BEACH else np.repeat(ro[:, None], 37, 1), z, "shoe")
        for name, rows_, z0, z1, half in (("welt", (991, 991.4, 998, 998.6), 516.6, 655.6, 24.4), ("sole", (998, 998.4, 1003.4, 1004), 516.8, 594, 24.2), ("heel", (985, 985.6, 1003.4, 1004), 606, 654.8, 20.4)):
            if BEACH:  # one flat rope sole from toe to heel
                if name == "heel":
                    continue
                z1, rows_ = 655.4, (991, 991.4, 1003.4, 1004) if name == "welt" else rows_
            sq = 1 / 1.35
            sx, cz = np.sign(np.sin(a)) * np.abs(np.sin(a)) ** sq, np.sign(np.cos(a)) * np.abs(np.cos(a)) ** (sq if name != "heel" else 0.5)
            rr = np.array([rows_[0], rows_[1], rows_[2], rows_[3], rows_[3]])
            k = np.array([0.97, 1, 1, 0.97, 0.02])[:, None]
            z = (z0 + z1) / 2 - (z1 - z0) / 2 * cz * k
            loaf(name, x0 + half * sx * k * (waist(z) if name != "heel" else 1), np.repeat(rr[:, None], 37, 1), z, "sole")
        if BEACH:  # the base body has no feet: from the shin down his ankle is ours, into the shoe
            ar = np.array([893, 899, 905, 912, 919, 926, 933, 940, 947, 954, 962, 970])
            v = rings([[893, 62.4, 14.2, 610.1, 638.9], [905, 62.8, 13.8, 609.8, 639], [915, 62.8, 13.7, 608.6, 640], [925, 62.8, 14.2, 606.4, 641.6], [935, 62.8, 15, 603, 644], [945, 62.8, 15.6, 597, 646.6], [955, 62.8, 16, 590, 648.4], [970, 62.8, 16.4, 578, 649]], ar, 32, sg)

            z0_ = zed(v).ravel()

            def ankle(q):
                bone = np.exp(-(((q.r - 932) / 7) ** 2) - ((q.z - 624) / 6) ** 2)
                return mixed(np.repeat(SKIN[None], len(q.r), 0), SKIN_LOW, np.maximum(0.5 * smooth(bone, 0.35, 0.5) * smooth(q.z, 624, 627), 0.75 * smooth(q.r, 944, 949)))

            chart("ankle", 300, 200, ankle)
            rp = np.repeat(ar.astype(float), 33)
            v = v + (foot(v.reshape(-1, 3), s).reshape(v.shape) - v) * smooth(ar, 912, 942)[:, None, None]  # it turns out with the foot
            around("ankle" + s, v, "ankle", lambda p: Weights(rig, len(p)).add(f"Bip_{s}_LowerLeg", 1 - smooth(rp, 922, 950) + 1e-6).add(f"Bip_{s}_Foot", smooth(rp, 922, 950) + 1e-6).done(), "skin", extra=dict(r=rp, z=z0_))
            continue
        v = rings(HEM_, hro, 32, sg)
        # It is cut on a slant: long behind, short over the instep; and it turns in at its edge.
        zz = zed(v)
        k = smooth(hro, 925, 957)[:, None]
        rr = np.repeat(hro[:, None], 33, 1) + k * (np.interp(zz, [590, 622, 655], [-10, -3, 6]))
        v[..., 1] = Y(rr)
        c = v[:, :-1].mean(1)
        lip = c[-1] + (v[-1] - c[-1]) * 0.9 + P(0, 0.0006, 0)
        up = c[-4] + (v[-4] - c[-4]) * 0.86
        v2 = np.concatenate([v, lip[None], up[None]])
        p = v2.reshape(-1, 3)
        nv = len(v2)
        rows_ = np.concatenate([np.repeat(hro, 33), np.full(33, 957.0), np.full(33, 942.0)])
        f = quads(33, nv)
        cen = np.repeat(v2[:, :-1].mean(1), 33, 0)
        body_ = f.max(1) < 33 * len(hro)
        q = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]])
        if (q[body_] * (p[f[body_]].mean(1) - cen[f[body_]].mean(1))).sum() < 0:
            f = f[:, ::-1]
        w = lambda r: Weights(rig, len(p)).add(f"Bip_{s}_LowerLeg", 1 - 0.3 * smooth(r, 925, 960)).add(f"Bip_{s}_Foot", 0.3 * smooth(r, 925, 960) + 1e-6).done()
        mid_ = np.interp(row(p), np.array(HEM_)[:, 0], np.array(HEM_)[:, 1])
        put("legging" + s, p, f, grid_uv(33, nv), "legging", w(row(p)), "cloth", extra=dict(r=rows_, z=zed(p), d=np.abs(off(p)) - mid_, w=unit(p - cen)[:, 0] * -sg, inn=np.repeat([0.0] * len(hro) + [0.6, 1.0], 33)))


# ---------------------------------------------------------------- the face

FACEW = [[50, 43], [68, 43], [84, 42.6], [98, 41.4], [108, 40.2], [118, 38.9], [123, 37.9], [128.7, 35.9], [135.7, 33.4], [140, 31.8], [145, 27], [150, 21.6], [155, 16.2], [159, 11.9], [162, 8.6], [164.6, 5.4], [166.4, 2]]  # #248: a corner, then one straight line to a narrow chin (owner: a sharper jaw)
#        row   the profile's edge in the side view, z
PROFILE = [[84, 555], [96, 554.2], [103, 556.6], [108, 557.4], [113, 556], [119, 553], [125, 549.4], [131, 545.6], [132.8, 545.6], [136, 549], [140, 553.2], [144, 553.6], [147.4, 556.8], [151, 557.8], [155, 560.8], [158, 561.4], [161, 561.2], [163.6, 561], [165.4, 562], [166.3, 565]]  # the chin further back since #248
# #248: his nose nearer to sheet 04 from the side: a straight bridge, a crisp tip that points a little up, room between it and the lip.
PROFILE = sorted([q for q in PROFILE if not 108 < q[0] < 144] + [[113, 556.4], [118, 553.8], [123, 550.4], [127, 546.8], [129.4, 544.9], [131, 545.3], [133.8, 549.2], [136.6, 552.2], [140, 554]])
#      the jaw's edge from the chin to the lobe, in the side view: (z, row): a corner under the ear, then up
JAW = [[564, 166.3], [570, 165.7], [582, 161], [594, 156], [600.5, 152.6], [604.6, 144.5], [607, 134.5], [608.4, 130]]
#      its lowest edge as one curve, from under the chin back to the corner: (z, row). A step here reads as a chipped chin from the side.
UNDERSIDE = [[560.5, 162.1], [562.5, 164.1], [564.3, 165.3], [566.5, 166.0], [569, 166.1], [572, 165.5], [576, 164.0], [580, 162.0], [586, 159.5], [592, 157.0], [597, 154.8], [600, 153.0], [602, 150.2]]
EYE = (20.8, 110.4)  # off, row; the drawing's lie at 113, the first model's at 107.6 (#248)
EYES = 1.04
IRIS = (5.3 * EYES, 4.5 * EYES)
eye_ = lambda *q: np.array([((x - 291) / H4, (y - 342) / H4 * 0.8) for x, y in q]) * EYES  # traced on sheet 04, his left eye; narrower, as a man's


def face():
    mesh, joints = base.mesh("Face")
    one = mesh["primitives"][0]
    v = base.acc(one["attributes"]["POSITION"]).astype(float)
    morph = np.stack([base.acc(t["POSITION"]).astype(float) for t in one["targets"]])
    tri = {}
    for i, p in enumerate(mesh["primitives"]):
        tri[base.material(p).split("_00_", 1)[-1] + str(i)] = base.acc(p["indices"]).reshape(-1, 3).astype(int)
    key = lambda k: next(n for n in tri if k in n)
    skin = sorted((k for k in tri if "SKIN" in k), key=lambda k: -len(tri[k]))
    # The base body's face is coarse: its profile, jaw and ears were seen as straight pieces.
    for k in skin[:2]:  # the face, the ears
        v, tri[k], along = rounder(v, tri[k])
        morph = along(morph)
    q = rig.head(v[np.unique(tri[skin[0]])])
    now = np.array([[k, np.abs(q[np.abs(row(q) - k) < 3, 0]).max() / S] for k in np.arange(54, 166, 4.0)])
    print("face, row: as it was, as drawn", [(int(k), int(h), int(np.interp(k, *np.array(FACEW).T))) for k, h in now[::2]])
    whites = rig.head(v[np.unique(tri[key("EyeWhite")])])
    ew = whites[whites[:, 0] < 0]
    e0 = (ew.min(0) + ew.max(0)) / 2
    print("eye as it was: off", off(e0), "row", row(e0), "half", np.ptp(ew, axis=0) / 2 / S)
    ey, eo = row(e0), off(e0)

    def warp(p):
        p = rig.head(p)
        r = row(p)
        k = np.interp(r, *np.array(FACEW).T) / np.interp(r, now[:, 0], now[:, 1])
        k = 1 + (np.clip(k, 0.74, 1.3) - 1) * smooth(r, 56, 74)
        out = p * np.stack([k, np.ones_like(k), np.ones_like(k)], -1)
        # The eyes where they are drawn: narrower than the base body's, level.
        g = np.exp(-(((np.abs(off(out)) - EYE[0]) / 17) ** 4) - ((r - ey) / 14) ** 4)
        out[..., 1] += g * (-(EYE[1] - ey) + (r - ey) * 0.36) * S
        out[..., 0] += g * -np.sign(off(out)) * (EYE[0] - eo * np.interp(ey, now[:, 0], np.interp(now[:, 0], *np.array(FACEW).T) / now[:, 1])) * S
        a, r = np.abs(off(out)), row(out)
        out[..., 2] += 0.26 * np.maximum(a - 17, 0) * smooth(r, 88, 100) * (1 - smooth(r, 122, 136)) * (1 - smooth(a, 37, 42)) * (zed(out) < 600) * S
        d = np.interp(r, side[:, 0], side[:, 1]) * smooth(r, 80, 92)
        nose = np.exp(-(((r - 129) / 9) ** 2))
        out[..., 2] += d * S * np.exp(-((a / (13 - 7.5 * nose + 13 * smooth(r, 147, 158))) ** 2)) * (out[..., 2] < 0)
        cheek = np.exp(-(((a - 27) / 10.5) ** 2)) * (out[..., 2] < Z(600))
        out[..., 2] += (6.2 * np.exp(-(((r - 141) / 12.5) ** 2)) - 1.7 * np.exp(-(((r - 118.5) / 5.5) ** 2))) * cheek * S
        # The nose's tip up to that row: the base body's lies lower, and depth alone doesn't lift it.
        out[..., 1] += 1.3 * S * np.exp(-((a / 7) ** 2) - ((r - 131.5) / 5.2) ** 2) * (out[..., 2] < 0)
        # The chin stands forward, and from it the jaw's edge climbs straight to the corner under the ear.
        out[..., 2] -= 3.2 * S * smooth(r, 156, 166) * smooth(zed(out), 568, 574) * (1 - smooth(zed(out), 584, 596))
        z = zed(out)
        out[..., 1] += np.maximum(r - np.interp(z, *np.array(JAW).T) - 0.4, 0) * smooth(z, 569, 574) * 0.9 * S
        if low is not None:
            r, z = row(out), zed(out)
            to, was = curve(UNDERSIDE, z)[..., 0], np.interp(z, *low.T)
            out[..., 1] -= (to - was) * smooth(r, was - 17, was) * smooth(z, 559, 561.5) * (1 - smooth(z, 600, 602.5)) * S
        return out

    side, low = np.array([[0, 0], [999, 0]], float), None
    q = warp(v)[np.unique(tri[skin[0]])]
    q = q[np.abs(off(q)) < 2.5]
    rr = np.arange(84, 167, 2.5)
    edge = np.array([zed(q[np.abs(row(q) - k) < 3.2]).min() if (np.abs(row(q) - k) < 3.2).any() else np.nan for k in rr])
    good = np.isfinite(edge)
    print("profile, row: as it was, as drawn", [(int(a), round(float(b)), round(float(np.interp(a, *np.array(PROFILE).T)))) for a, b in zip(rr[good][::4], edge[good][::4])])
    d = np.interp(rr[good], *np.array(PROFILE).T) - edge[good]
    side = np.stack([rr[good], np.convolve(np.pad(d, 1, "edge"), [0.25, 0.5, 0.25], "valid")], 1)
    # Where that edge runs without it: down the middle under the chin, then along the open edge.
    v1, fs = warp(v), tri[skin[0]]
    _q, same = np.unique(np.round(v1 * 2e4).astype(np.int64), axis=0, return_inverse=True)
    e_ = np.concatenate([fs[:, [0, 1]], fs[:, [1, 2]], fs[:, [2, 0]]])
    _u, first, cnt = np.unique(np.sort(same.ravel()[e_], 1), axis=0, return_index=True, return_counts=True)
    edge_, low_ = v1[np.unique(e_[first[cnt == 1]])], v1[np.unique(fs)]
    edge_ = edge_[(row(edge_) > 147) & (zed(edge_) > 577) & (zed(edge_) < 602)]
    low_ = low_[(row(low_) > 158) & (zed(low_) > 558) & (zed(low_) < 577)]
    bins = [low_[(zed(low_) >= a) & (zed(low_) < a + 1.5)] for a in np.arange(558, 577, 1.5)]
    low_ = np.stack([b[np.argmax(row(b))] for b in bins if len(b)])
    low = np.concatenate([np.stack([zed(a), row(a)], 1) for a in (low_, edge_)])
    low = low[np.argsort(low[:, 0])]
    # From the chin's lowest place back it only climbs: a gap between two points read as a dent there cut notches into the jaw (#248).
    deep = int(np.argmax(low[:, 1]))
    low[deep:, 1] = np.maximum.accumulate(low[deep:, 1][::-1])[::-1]
    low[deep:-1, 1] = (low[deep:-1, 1] + np.interp(low[deep:-1, 0] + 1.5, low[:, 0], low[:, 1]) + np.interp(low[deep:-1, 0] - 1.5, low[:, 0], low[:, 1])) / 3
    print("under the chin, as it was", low.round(1).tolist())
    v1 = warp(v)
    m1 = np.stack([warp(v + d) - v1 for d in morph]) * SMALL
    if "DUMP" in os.environ:
        np.savez(os.environ["DUMP"], v=v1, v0=rig.head(v), **{f"f_{k}": x for k, x in tri.items()})
    head = lambda n: Weights(rig, n).add("Bip_C_Head", 1.0).done()

    def piece(name, f, uv, chart_, mat, verts=None, n=None, m=None, **extra):
        used, inv = np.unique(f, return_inverse=True)
        vv = (v1 if verts is None else verts)[used]
        put(name, vv, inv.reshape(-1, 3), uv(vv) if callable(uv) else uv[used], chart_, head(len(used)), mat, None if n is None else n[used], (m1 if m is None else m)[:, used], extra={k: x[used] for k, x in extra.items()})

    # Its chart lies where the game paints the blush (materials.ts): the cheeks at its marks.
    PX, TOP_ = 12.6, 60
    cw, ch = int(100 * PX), int(110 * PX)
    x0, y0 = int(1024 - cw / 2), int(0.4245 * 4096 - (134 - TOP_) * PX)

    def paint(q):
        o, r = off(q.p), row(q.p)
        a = np.abs(o)
        c = np.repeat(SKIN[None], len(o), 0)
        c = mixed(c, SKIN_LOW, 0.16 * smooth(a - curve(FACEW, r)[:, 0], -7, 0) * smooth(r, 96, 112) * (1 - smooth(r, 142, 156)))
        z = zed(q.p)
        ahead = 1 - smooth(z, 564, 572)
        c = mixed(c, SKIN_LOW, 0.95 * smooth(within(FRINGE, o + 1.6, r - 4.2) - 0.8, -0.3, 0.3) * ahead * 0.9)  # the fringe's shade, hard-edged
        c = mixed(c, SKIN_LOW, 0.95 * smooth(within(SIDES, z + 0.4, r - 1.2) - 1.6, -0.35, 0.35) * smooth(z, 584, 590) * 0.75)
        # Nose: a thin line down the bridge, a short dark one beneath; mouth: two strokes, a tint for the lower lip.
        nose, m4 = RGB(0xCF8F85, 0x5A2E30)
        c = mixed(c, nose, 0.75 * pen(f4((228.6, 358), (228.4, 377), (228.8, 396)), o, r, 0.24, 0.2) * smooth(np.abs(r - 122.6), 0.6, 1.6))
        c = mixed(c, m4, 0.9 * pen(f4((228.3, 402), (228.4, 407), (229.2, 413)), o, r, 0.3, 0.2))
        c = mixed(c, np.array([255.0, 247, 240]), 0.75 * np.exp(-((o + 1.6) / 0.9) ** 2 - ((r - 130.6) / 2.2) ** 2))
        w_ = np.minimum(pen(f4((203, 443), (229, 439), (257, 441.5)), o, r, 0.32, 0.2), 1)
        c = mixed(c, mixed(m4, nose, 0.8 * (1 - smooth(a, 0.9, 2.2))), w_ * 0.95)
        c = mixed(c, np.array([240.0, 184, 174]), 0.5 * np.exp(-((o / 2.6) ** 2) - ((r - 150) / 0.9) ** 2))
        # Round the eyes: warm above, the fold of the lid.
        ex, er = a - EYE[0], r - EYE[1]
        c = mixed(c, ROSE, 0.5 * np.exp(-((ex + 1) / 9) ** 2 - ((er + 7.6) / 2.0) ** 2))
        fold = eye_((262, 331), (268, 327.5), (277, 324.4), (290, 322.4), (304, 321.6), (318, 323.6))
        c = mixed(c, RGB(0x7A3B38)[0], 0.9 * pen(fold[[0, 1, 2, 3, 4, 5]], ex, er, 0.34, 0.2))
        return c

    chart("face", cw, ch, paint, at=(x0, y0))
    f = tri[skin[0]]
    n = unit(normals(v1, f) * 0.3 + unit(v1 - XYZ(0, 104, 622)) * 0.7)
    n[:, 1] = np.maximum(n[:, 1], -0.12)  # chin and cheeks are one light tone: the shade begins under the jaw
    n = unit(n)
    # Seen from ahead the temples stand on edge: rolled out a little, or their paint combs into stripes.
    flat = lambda p: off(p) + np.sign(off(p)) * 0.45 * np.maximum(zed(p) - 584, 0) * smooth(np.abs(off(p)), 24, 34) * (1 - smooth(row(p), 114, 126))
    piece("face", f, lambda p: np.stack([0.5 + flat(p) / 100, (row(p) - TOP_) / 110], 1), "face", "face", n=n, under=-calm(v1, f, 1)[:, 1])

    # The jaw's drawn line: a ribbon of ink along the open edge of the face, from the chin's side to under the lobe. It thins out where the drawing lets go of it.
    fj = tri[skin[0]]
    _q, same = np.unique(np.round(v1 * 2e4).astype(np.int64), axis=0, return_inverse=True)
    same = same.ravel()
    e_ = np.concatenate([fj[:, [0, 1]], fj[:, [1, 2]], fj[:, [2, 0]]])
    k_ = np.sort(same[e_], 1)
    _u, first, cnt = np.unique(k_, axis=0, return_index=True, return_counts=True)
    rim = np.unique(e_[first[cnt == 1]])
    _u, first = np.unique(same[rim], return_index=True)
    rim = rim[first]
    chart("jawink", 32, 32, lambda q: np.repeat(RGB(0x2A1518)[0][None], len(q.uv), 0))
    chart("jaw", 32, 32, lambda q: np.repeat(NECK[None] * [1.0, 0.93, 0.92], len(q.uv), 0))
    chart("lobe", 32, 32, lambda q: np.repeat(mixed(SKIN, SKIN_LOW, 0.9)[None], len(q.uv), 0))
    for sg in (1, -1):
        e = rim[(np.sign(off(v1[rim])) == sg) & (row(v1[rim]) > 135) & (zed(v1[rim]) > 566) & (zed(v1[rim]) < 606)]
        e = e[np.argsort(-row(v1[e]) + zed(v1[e]) * 0.6)]
        print("jaw's edge", [(round(float(zed(p))), round(float(row(p))), round(float(off(p)))) for p in v1[e]])
        t0 = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(v1[e], axis=0), axis=1))])
        t = np.linspace(0, t0[-1], 40)
        ix = np.clip(np.searchsorted(t0, t) - 1, 0, len(e) - 2)
        g = ((t - t0[ix]) / np.maximum(t0[ix + 1] - t0[ix], 1e-9))[:, None]
        take = lambda a: a[..., e[ix], :] * (1 - g) + a[..., e[ix + 1], :] * g
        mid, mm = take(v1), take(m1)
        for _ in range(3):
            mid[1:-1] = (mid[:-2] + 2 * mid[1:-1] + mid[2:]) / 4
        T = unit(np.gradient(mid, axis=0))
        o_ = unit(P(sg * -1.0, -0.55, 0.0) - T * (T @ P(sg * -1.0, -0.55, 0.0))[:, None])
        side_ = np.cross(T, o_)
        u = t / t0[-1]
        wide = np.interp(u, [0, 0.1, 0.3, 0.5, 0.62, 0.8, 0.95, 1], [0.05, 0.5, 0.62, 0.6, 0.6, 0.62, 0.5, 0.05]) * S
        vv = np.concatenate([mid + o_ * 0.35 * S + side_ * wide[:, None], mid + o_ * 0.35 * S - side_ * wide[:, None]])
        f2 = np.array([[i, i + 1, i + 40] for i in range(39)] + [[i + 1, i + 41, i + 40] for i in range(39)])
        f2 = np.concatenate([f2, f2[:, ::-1]])
        put(f"jawink{sg}", vv, f2, np.stack([np.tile(np.linspace(0, 1, 40), 2), np.repeat([0.0, 1.0], 40)], 1), "jawink", head(80), "lash", n=np.concatenate([o_, o_]), morph=np.concatenate([mm, mm], 1), keep=True)

        # And behind it the head is closed: seen from behind one looked into the open face, at his teeth.
        e = rim[(np.sign(off(v1[rim])) == sg) & (row(v1[rim]) > 100) & (zed(v1[rim]) > 570) & (zed(v1[rim]) < 625) & (np.abs(off(v1[rim])) > 8) & ((row(v1[rim]) > 134) | (zed(v1[rim]) > 598))]
        e = e[np.argsort(np.arctan2(row(v1[e]) - 112, 640 - zed(v1[e])))]
        k = len(e)
        near_ = v1[e] + P(sg * -0.3 * S, 0, 0)
        close = near_.copy()
        close[:, 0] = X(sg * np.minimum(np.abs(off(near_)) * 0.6, 17))
        close[:, 1] += 2 * S
        close[:, 2] = np.maximum(near_[:, 2] + 6 * S, Z(606))
        # up at the lobe a second one bridges to the ear: hair showed between them
        lobe = near_.copy()
        lobe[:, 0] = X(sg * (np.abs(off(near_)) + 5 * (1 - smooth(row(near_), 128, 134))))
        lobe[:, 2] = near_[:, 2] + (0.2 + 3.8 * (1 - smooth(row(near_), 129, 136))) * S
        f2 = np.array([[i, i + 1, i + k] for i in range(k - 1)] + [[i + 1, i + k + 1, i + k] for i in range(k - 1)])
        for name, far_ in (("jaw", close), ("lobe", lobe)):
            vv = np.concatenate([near_, far_])
            put(f"{name}{sg}", vv, outward(vv, f2, P(sg * 0.02, 1.70, -0.12)), np.stack([np.tile(np.linspace(0, 1, k), 2), np.repeat([0.0, 1.0], k)], 1), name, head(2 * k), "flesh" if BASE else "eye", morph=np.concatenate([m1[:, e], m1[:, e] * 0.5], 1), keep=True)

        # Between cheek and ear one saw the hair behind them as dark specks: skin stands there, seen from ahead only.
        vv = XYZ(sg * np.array([28, 41, 43, 40, 36, 28.0]), np.array([98, 98, 116, 126, 131, 131.0]), 607.0)
        f2 = np.array([[0, i, i + 1] for i in range(1, 5)])
        put(f"gap{sg}", vv, outward(vv, f2, P(0, vv[0, 1], 0.2)), np.stack([np.linspace(0, 1, 6), np.linspace(0, 1, 6) ** 2], 1), "lobe", head(6), "flesh" if BASE else "eye", morph=np.zeros((len(m1), 6, 3)), keep=True)

    # The ears are the base body's; what is hollow in them is drawn, as sheet 04 has it.
    if EARS == "elf":  # hers, on his head: a little shorter, closer to the skull
        elf_ears(rig, put, chart, XYZ, SKIN, SKIN_LOW, OUTLINE, [[0, 38.6, 606, 116.5], [0.11, 43, 611, 116], [0.25, 49, 618, 113.4], [0.45, 57.5, 627.5, 109.2], [0.65, 66.5, 637, 105], [0.85, 76, 646.5, 100.8], [1, 84, 654, 97.6]], 0.94)
    else:
        ear_ = round_ear(SKIN, SKIN_LOW, ROSE)
        ear = lambda q: ear_(row(q.p), zed(q.p))

        f = tri[skin[1]]
        chart("ear", 300, 300, ear)
        v2 = v1.copy()
        on = np.unique(f)
        # Where the side view has them: from the cheek back, round behind, a flat shell that stands off the head.
        e = v2[on]
        o_, r_, z_ = np.abs(off(e)), row(e), zed(e)
        print("ears: off", o_.min(), o_.max(), "row", r_.min(), r_.max(), "z", z_.min(), z_.max())
        u = np.clip((z_ - z_.min()) / np.ptp(z_), 0, 1)
        z_ = z_ + 0.8 * u + 3.6 * smooth(u, 0.15, 0.7)
        r_ = 116 + (r_ - 116) * np.where(r_ < 116, 0.96, 0.9)
        shell = np.polyval(np.polyfit(u, o_, 2), u)
        o_ = np.interp(u, [0, 0.25, 0.6, 1], [38.6, 41, 45, 48.4]) + np.clip(o_ - shell, -4, 4) * 0.45
        o_ = np.where(u < 0.06, np.abs(off(e)), o_)
        v2[on] = XYZ(np.sign(off(e)) * o_, r_, z_)
        uv = lambda p: np.stack([np.clip((zed(p) - 596) / 36, 0, 1), np.clip((row(p) - 98) / 38, 0, 1)], 1)
        used, inv = np.unique(f, return_inverse=True)
        for sg in (1, -1):  # one drawing for both: they are mirror images
            fs = f[np.sign(off(v2[f]).mean(1)) == sg]
            us, inv = np.unique(fs, return_inverse=True)
            nn = unit(normals(v2, f)[us] * 0.6 + unit(v2[us] - XYZ(0, 110, 600)) * 0.4)
            put(f"ear{sg}", v2[us], inv.reshape(-1, 3), uv(v2[us]), "ear", head(len(us)), "skin", n=nn, keep=True)

    chart("white", 64, 128, lambda q: mixed(RGB(0x9A9FB8)[0], RGB(0xF1F3F8)[0], smooth(q.uv[:, 1], 0.22, 0.3)))
    # Its outer corner lies behind the cheek, never through it.
    vw = v1.copy()
    vw[:, 2] += 1.7 * S * smooth(np.abs(off(v1)) - EYE[0], 7.5, 10)
    piece("white", tri[key("EyeWhite")], lambda p: np.stack([np.clip(0.5 + off(p) / 100, 0, 1), np.clip((row(p) - 100) / 24, 0, 1)], 1), "white", "eye", verts=vw)

    def iris(q):
        x, y = (q.uv - 0.5).T * 2.24  # 1 at the rim
        k = np.hypot(x, y)
        night, deep, mid, low, glow = RGB(0x0B0E1C, 0x2B3A8C, 0x3F6FC2, 0x62AEE6, 0xB4E4FA)
        c = mixed(deep, mid, smooth(y + 0.12 * np.cos(x * 5), -0.06, 0.0))
        c = mixed(c, low, smooth(y - 0.16 - 0.08 * np.cos(x * 7.5), -0.05, 0.08))
        c = mixed(c, glow, smooth(y - 0.46 - 0.1 * np.cos(x * 6), -0.03, 0.05) * 0.95)
        c = mixed(c, glow, 0.45 * smooth(np.sin(np.arctan2(y - 0.05, x) * 13), 0.6, 0.9) * smooth(k, 0.45, 0.6) * (y > -0.05) * (y < 0.5))
        c = mixed(c, night, 1 - smooth(np.hypot(x / 0.23, (y + 0.02) / 0.30), 0.92, 1.05))
        c = mixed(c, night, smooth(k, 0.83, 0.88))
        c = mixed(c, night, 0.55 * smooth(y, -0.42, -0.6))
        return np.concatenate([c, 255 * (1 - smooth(k, 0.98, 1.03))[:, None]], 1)

    def spark(q):
        x, y = q.ex * q.sg, q.er
        a = 1 - smooth(np.hypot((x + 3.3 + 0.2 * y) / 1.5, (y + 1.1) / 1.0), 0.85, 1.05)
        b = 0.7 * (1 - smooth(np.hypot((x - 3.0) / 0.6, (y - 2.6) / 0.6), 0.7, 1.1))
        return np.concatenate([np.full((len(x), 3), 255.0), 255 * np.maximum(a, b)[:, None]], 1)

    chart("iris", 320, 320, iris)
    f = tri[key("EyeIris")]
    v2, on = v1.copy(), np.unique(f)
    uv = np.full((len(v), 2), 0.5)
    for sg in (1, -1):
        k = on[np.sign(off(v2[on])) == sg]
        lo, hi = v2[k].min(0), v2[k].max(0)
        u = (v2[k] - (lo + hi) / 2) / ((hi - lo) / 2)
        v2[k, 0], v2[k, 1] = X(sg * EYE[0]) + u[:, 0] * IRIS[0] * 1.12 * S, Y(EYE[1] - 0.45 * EYES) + u[:, 1] * IRIS[1] * 1.12 * S
        uv[k] = np.stack([0.5 - u[:, 0] / 2, 0.5 - u[:, 1] / 2], 1)
    piece("iris", f, uv, "iris", "lash", v2, m=m1 * 0)
    im = np.asarray(base.image(next(p for p in mesh["primitives"] if "FaceMouth" in base.material(p))).resize((256, 256))).astype(np.float32)
    im = np.dstack([np.where(im[..., 3:] < 128, np.array([120.0, 44, 46]), im[..., :3])])
    chart("mouth", 256, 256, lambda q: sample(im, q.uv[:, 0] * 256, q.uv[:, 1] * 256))
    piece("mouth", tri[key("FaceMouth")], base.acc(one["attributes"]["TEXCOORD_0"]).astype(float), "mouth", "eye", v1 + P(0, 0, 0.0005))

    # Lashes and brows: drawn on cards that lie on the lids and go with them. Their charts keep a clear margin, or a neighbour shows as a thin line from afar.
    def card(name, box, step, source, lift, draw, px=16, solo=False):
        (e0, e1), (r0, r1) = box
        gx, gy = np.meshgrid(np.linspace(e0, e1, int((e1 - e0) / step) + 1), np.linspace(r0, r1, int((r1 - r0) / step) + 1))
        for n in (name + "1", name + "-1") if solo else (name,):
            chart(n, int((e1 - e0) * px), int((r1 - r0) * px), draw)
        src = np.unique(np.concatenate([tri[key(k)] for k in source]))
        for sg in (1, -1):
            x, y = X(sg * (EYE[0] + gx.ravel())), Y(EYE[1] + gy.ravel())
            pick = src[np.sign(off(v1[src])) == sg]
            d = (x[:, None] - v1[pick, 0][None]) ** 2 + (y[:, None] - v1[pick, 1][None]) ** 2
            if name == "lash":  # the upper lashes go with the upper lid alone, the lower with the lower
                low = row(v1[pick]) > EYE[1] + 2.6
                d = d + 1e-3 * (low[None] != (gy.ravel() > 2.9)[:, None])
            k = np.exp(-(d - d.min(1, keepdims=True)) / (2 * (1.7 * S) ** 2))
            k /= k.sum(1, keepdims=True)
            vv = np.stack([x, y, k @ v1[pick, 2] - lift], 1)
            f = outward(vv, quads(gx.shape[1], gx.shape[0]), P(x.mean(), y.mean(), 0.05))
            put(name + str(sg), vv, f, grid_uv(gx.shape[1], gx.shape[0]) * 0.92 + 0.04, name + str(sg) if solo else name, head(len(vv)), "lash", morph=np.einsum("nk,mkc->mnc", k, m1[:, pick]), extra=dict(ex=gx.ravel(), er=gy.ravel(), sg=np.full(gx.size, float(sg))))

    def bow(p, n=60):
        t = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p, axis=0).T))])
        return curve(np.concatenate([t[:, None], p], 1), np.linspace(0, t[-1], n))

    up = eye_((258, 346), (264, 339.5), (272, 333), (283, 328.4), (296, 326), (309, 325.4), (320, 327.4), (328, 331), (336, 337))
    lo_ = eye_((258, 346), (267, 341), (275, 336.6), (286, 334), (300, 332.8), (311, 333.8), (318, 337), (320.6, 341.4), (318.4, 346.4), (312, 352.4), (321, 347.6), (327, 341.4), (336, 337))
    lashes = [bow(up).tolist() + bow(lo_)[::-1].tolist()]

    def flick(a, c, tip, w):
        t = np.linspace(0, 1, 9)[:, None]
        m = (1 - t) ** 2 * a + 2 * t * (1 - t) * c + t**2 * tip
        d = unit(np.gradient(m, axis=0))
        n = np.stack([-d[:, 1], d[:, 0]], 1) * w * (1 - t)
        return (m + n).tolist() + (m - n)[::-1].tolist()

    lashes += [flick(*eye_(*q), w) for q, w in ((((274, 331), (268, 333), (262.5, 336.5)), 0.5), (((282, 329), (274, 330), (266, 333.4)), 0.45), (((316, 327), (324, 325.4), (329, 325)), 0.6))]
    under = [eye_((279, 354.4), (288, 355.8), (300, 355.8), (311, 353.4))]

    def lash(q):
        x, y = q.ex, q.er
        d = np.max([inside(p, x, y) for p in lashes], 0)
        a = smooth(d, -0.14, 0.14)
        l = np.min([to_line(np.array(p), x, y) for p in under], 0)
        a2 = (1 - smooth(l, 0.12, 0.34)) * 0.9
        c = mixed(RGB(0x120A0C)[0], RGB(0x4A2620)[0], 0.8 * np.exp(-(((x - 13.5) / 1.6) ** 2) - ((y + 2.4) / 1.0) ** 2))
        return np.concatenate([mixed(RGB(0x3A1E20)[0], c, a > a2), 255 * np.maximum(a, a2)[:, None]], 1)

    card("spark", ((-7, 7), (-5, 5)), 2.0, ("EyeIris",), 0.0016, spark, 18, solo=True)
    card("lash", ((-14, 19), (-9, 9)), 1.5, ("FaceEyeline", "FaceEyelash"), 0.0036, lash, 18)

    top, low = np.array([(-11, -8.6), (-5.5, -10.4), (2.5, -12.6), (8.5, -13.1), (17, -9.6)]), np.array([(-11, -6.6), (-5.5, -8.0), (2.5, -10.0), (8.5, -11.2), (17, -9.4)])  # heavier, lower, straight

    def brow(q):
        x, y = q.ex, q.er
        t_, l_ = curve(top, x)[:, 0], curve(low, x)[:, 0]
        a = smooth(np.minimum(y - t_, l_ - y), -0.16, 0.16) * (x > top[0, 0]) * (1 - smooth(x, 15.4, 16.8))
        return np.concatenate([np.repeat(RGB(0x15141B)[0][None], len(x), 0), 255 * a[:, None]], 1)

    card("brow", ((-14, 19), (-16, -4)), 1.6, ("FaceBrow",), 0.0015, brow, 16)


if __name__ == "__main__":
    if WEAR:
        import outfits
    if SEA:
        bv, bw, arm = seaside()
        face(); hair(); collars(bv, bw, arm)
        if not BASE:
            pendant(bv, bw, arm)
    else:
        bv, bw, arm, bodied = body()
        chart("before", 1210, 1930, suit)
        chart("behind", 1210, 1930, suit)
        chart("bare", 760, 760, suit)
        face()
        hair()
        collars(bv, bw, arm)
        belt(bv, bw, arm)
        shoulders()
        cuffs()
        if "BARE" not in os.environ:
            skirts()
            if os.environ.get("CAPE") != "0":
                cape(bv, bw, arm)
    if not WEAR:
        feet(bv) if BASE else shoes()
    down = lambda a, b, k: [(rig.TPOSE[b] - rig.TPOSE[a]) * t for t in np.linspace(0, 1, k)]
    colliders = [("Bip_C_UpperChest", [P(0, 0.06, 0.012), P(0, -0.04, 0.012)], 0.1), ("Bip_C_Hips", [P(-0.045, -0.01, 0.0), P(0.045, -0.01, 0.0)], 0.105)]
    for s in "LR":
        colliders += [(f"Bip_{s}_UpperLeg", down(f"Bip_{s}_UpperLeg", f"Bip_{s}_LowerLeg", 5), 0.087), (f"Bip_{s}_LowerLeg", down(f"Bip_{s}_LowerLeg", f"Bip_{s}_Foot", 5), 0.066)]
    # What the cape lies on when he stands: rounds along the back of the coat, or it sinks through the cloth and its trim breaks off.
    hips = rig.TPOSE["Bip_C_Hips"]
    for r_ in () if SEA and not OWN else (450, 500, 550, 600, 650, 700):
        k_ = np.interp(r_, [450, 700], [48, 62])
        z_ = np.interp(r_, [451, 511, 571, 611, 671, 711], [663.5, 667.5, 674.5, 681, 689.5, 695])
        colliders.append(("Bip_C_Hips", [XYZ(o_, r_, z_ - 17 - k_ - abs(o_) * 0.1) - hips for o_ in (-52, 0, 52)], k_ * S))
    if WEAR:
        colliders += outfits.colliders(sys.modules[__name__], colliders, True)
    named = lambda n, **k: dict(name=f"Eli_Painted_{n}", **k)
    if SEA and not BASE and DYE != "lagoon":  # another colour of the same clothes: only the picture differs
        Image.fromarray(model.recolour()).save(f"{OUT}.{DYE}.png")
        sys.exit()
    if BASE and not OWN:  # his hair takes any colour
        model.keys = (("hair", "under"), [(0, STRAND), (0.5, HAIR_LOW), (0.7, HAIR), (0.85, HAIR_LIT), (1, GLOSS)], [(0.5, UNDER * 0.8), (0.7, UNDER)])
    key_ = "Keyed_" if BASE and not OWN else ""
    sheet = model.write(OUT, "Elian",
        {k: m for k, m in dict(**(outfits.materials("Eli") if WEAR else {}), face=named("Face_SKIN", shade=(0.985, 0.93, 0.91), outline=True), eye=named("Eye_FACE"), flesh=named("Flesh_FACE"), lash=named(key_ + "Lash_FACE", blend="blend"), cloth=named("CLOTH", shade=SHADE["cloth"], outline=True), steel=named("Steel_CLOTH", shade=(0.74, 0.74, 0.84), outline=True), metal=named("Gold_CLOTH", shade=(0.76, 0.77, 0.84), outline=True), skin=named("Skin_SKIN", shade=SHADE["skin"], outline=True), plain=named("Plain_SKIN", shade=SHADE["skin"]), hair=named(key_ + "HAIR", shade=SHADE["hair"], outline=True), under=named(key_ + "Under_HAIR", shade=(0.80, 0.80, 0.84)), liner=named("Liner_CLOTH", shade=(0.80, 0.80, 0.84)), nail=named("Nail_Liner_CLOTH", shade=(0.80, 0.80, 0.84))).items() if any(q["material"] == k for q in model.parts)},
        # stiffness, gravity, drag, radius, what it lies on
        dict(**(dict(LongHair=(1.1, 0.05, 0.4, 0.015, [0])) if CUT in ("tied", "samurai") else {}), **(dict(Coat_=(1.5, 0.05, 0.36, 0.012, [1, 2, 3, 4, 5]), CoatCape=(1.2, 0.05, 0.36, 0.045, [0, 1, 2, 3, 4, 5, *range(6, len(colliders))])) if OWN else outfits.springs(rig, Coat=(1.2, 0.2, 0.38, 0.012, [2, 3, 4, 5])) if WEAR else {})) if BASE else dict(CoatShirt=(1.1, 0.12, 0.38, 0.03, [0, 1])) if SEA else dict(**({} if "BARE" in os.environ else dict(Coat_=(1.5, 0.05, 0.36, 0.012, [1, 2, 3, 4, 5]), **({} if os.environ.get("CAPE") == "0" else dict(CoatCape=(1.2, 0.05, 0.36, 0.045, [0, 1, 2, 3, 4, 5, *range(6, len(colliders))])))))), colliders)
    # The other colours of the same clothes: only the picture differs, <out>.<dye>.png. Hue, how strong, how light; the borders' own colour.
    if "DYES" in os.environ and (OWN or not SEA):
        import colorsys
        NAVY = {k: globals()[k] for k in "JACKET JACKET_LIT JACKET_LOW SLEEVE SLEEVE_LOW COLLAR COAT COAT_LOW COAT_LIT COAT_DEEP LINING LINING_LOW STEEL STEEL_LIT STEEL_LOW".split()}
        for dye, hue, strong, light, trim, low in (("warrior", 352, 1.12, 1.18, 0xEBD6A6, 0xC9A768), ("ranger", 156, 0.78, 1.0, 0xE9DDB8, 0xBFAE7C)):
            for k, c in NAVY.items():
                _h, s_, v_ = colorsys.rgb_to_hsv(*(c / 255))
                metal = k.startswith("STEEL")
                globals()[k] = np.array(colorsys.hsv_to_rgb(hue / 360, min(s_ * strong * (0.45 if metal else 1), 1), min(v_ * light * (0.92 if metal else 1), 1))) * 255
            TRIM, TRIM_LOW = RGB(trim, low)
            Image.fromarray(model.recolour()).save(f"{OUT}.{dye}.png")
    if len(sys.argv) > 3:
        Image.fromarray(sheet[..., :3]).resize((2048, 2048)).save(sys.argv[3])
